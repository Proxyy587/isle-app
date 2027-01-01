//! Where this computer can be reached, and which other Isles are near. A computer announces a value that changes every day and
//! that only those who already know it can recognise. Its name is announced only while it shows a code.
use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, UdpSocket};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant};

const SERVICE: &str = "_isle-share._tcp.local.";

/// The address used to reach everyone else (no packet is sent).
fn main_ip() -> Option<Ipv4Addr> {
    let s = UdpSocket::bind("0.0.0.0:0").ok()?;
    s.connect("192.0.2.1:9").ok()?;
    match s.local_addr().ok()?.ip() { IpAddr::V4(v) if !v.is_loopback() && !v.is_unspecified() => Some(v), _ => None }
}
/// Networks that only exist inside this computer, or lead somewhere no phone beside it can be.
fn virtual_net(name: &str) -> bool { let n = name.to_ascii_lowercase(); ["lo", "utun", "tun", "tap", "wg", "docker", "veth", "vmnet", "vboxnet", "virbr", "br-", "vethernet", "llw", "awdl", "tailscale", "zt", "ppp", "ipsec", "vmware", "virtualbox", "loopback"].iter().any(|p| n.starts_with(p)) }
/// Every address someone close by could use, best first: cables, Wi-Fi, a hotspot, a Thunderbolt or USB link.
pub fn addresses() -> Vec<Ipv4Addr> {
    let main = main_ip();
    let nets = sysinfo::Networks::new_with_refreshed_list();
    let mut v: Vec<Ipv4Addr> = nets.iter().filter(|(n, _)| !virtual_net(n)).flat_map(|(_, d)| d.ip_networks()).filter_map(|n| match n.addr { IpAddr::V4(a) if !a.is_loopback() && !a.is_unspecified() => Some(a), _ => None }).collect();
    v.sort_by_key(|a| (Some(*a) != main, a.is_link_local(), !a.is_private(), *a));
    v.dedup();
    if v.is_empty() { v.extend(main); }
    v
}

fn day() -> u64 { super::now() / 86_400 }
fn beacon(fp: &str, d: u64) -> String { blake3::hash(format!("isle share|{fp}|{d}").as_bytes()).to_hex()[..16].to_string() }

#[derive(Clone, Debug)]
pub struct Near { pub beacon: String, pub addrs: Vec<SocketAddr>, /** Its name, while it shows a code. */ pub open: Option<String>, pub since: Instant }
impl Near { pub fn is(&self, fp: &str) -> bool { let d = day(); [d, d.saturating_sub(1), d + 1].iter().any(|k| beacon(fp, *k) == self.beacon) } }

#[derive(Default)]
pub struct Net { /** A fixed name on the network, for phones that are to find this computer at whatever address it has. */ pub host: Arc<Mutex<Option<String>>>, near: Arc<Mutex<HashMap<String, Near>>>, say: Mutex<Option<mpsc::Sender<Option<String>>>> }
impl Net {
    pub fn near(&self) -> Vec<Near> { self.near.lock().unwrap().values().cloned().collect() }
    /// Starts or stops saying our name to the network, for the time a code is on the screen.
    pub fn open(&self, name: Option<String>) { if let Some(s) = &*self.say.lock().unwrap() { let _ = s.send(name); } }
    pub fn start(&self, fp: String, port: u16, changed: Arc<dyn Fn() + Send + Sync>) {
        let (say, heard) = mpsc::channel();
        *self.say.lock().unwrap() = Some(say);
        let near = self.near.clone();
        let host = self.host.clone();
        let _ = std::thread::Builder::new().name("isle-near".into()).spawn(move || {
            let Ok(daemon) = mdns_sd::ServiceDaemon::new() else { return };
            let Ok(found) = daemon.browse(SERVICE) else { return };
            // A new random name each start, so an old announcement still in someone's cache is not mistaken for this one.
            let me = format!("isle-{}", super::hex(&super::code::random::<6>()));
            let announce = |open: &Option<String>, host: &Option<String>| {
                let h = beacon(&fp, day());
                let mut props = vec![("h", h.as_str())];
                if let Some(n) = open { props.push(("n", n.as_str())); }
                if let Ok(i) = mdns_sd::ServiceInfo::new(SERVICE, &me, &host.clone().unwrap_or_else(|| format!("{me}.local.")), "", port, &props[..]) { let _ = daemon.register(i.enable_addr_auto()); }
            };
            let (mut open, mut today, mut named) = (None, day(), host.lock().unwrap().clone());
            announce(&open, &named);
            loop {
                match found.recv_timeout(Duration::from_millis(500)) {
                    Ok(mdns_sd::ServiceEvent::ServiceResolved(i)) => {
                        if i.get_fullname().starts_with(&me) { continue; }
                        let Some(h) = i.get_property_val_str("h") else { continue };
                        let mut addrs: Vec<SocketAddr> = i.get_addresses_v4().into_iter().map(|a| SocketAddr::new(IpAddr::V4(*a), i.get_port())).collect();
                        addrs.sort();
                        if addrs.is_empty() { continue; }
                        let n = Near { beacon: h.into(), addrs, open: i.get_property_val_str("n").filter(|n| !n.is_empty()).map(|n| n.chars().take(60).collect()), since: Instant::now() };
                        near.lock().unwrap().insert(i.get_fullname().into(), n);
                        changed();
                    }
                    Ok(mdns_sd::ServiceEvent::ServiceRemoved(_, full)) => { if near.lock().unwrap().remove(&full).is_some() { changed(); } }
                    Ok(_) => {}
                    Err(e) if e.to_string().contains("isconnected") => return,
                    Err(_) => {}
                }
                let mut again = today != day();
                { let h = host.lock().unwrap().clone(); if h != named { named = h; again = true; } }
                loop { match heard.try_recv() { Ok(n) => { again |= n != open; open = n; } Err(mpsc::TryRecvError::Empty) => break, Err(_) => { if let Ok(r) = daemon.shutdown() { let _ = r.recv_timeout(Duration::from_secs(1)); } return; } } }
                if again { today = day(); announce(&open, &named); }
            }
        });
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_beacon_is_known_only_to_those_who_know_the_computer() {
        let n = super::Near { beacon: super::beacon("abc", super::day()), addrs: vec![], open: None, since: std::time::Instant::now() };
        assert!(n.is("abc") && !n.is("abd"));
    }
    #[test]
    fn inner_networks_are_left_out() { for n in ["lo0", "utun3", "docker0", "vEthernet (WSL)"] { assert!(super::virtual_net(n), "{n}"); } for n in ["en0", "bridge0", "wlan0", "eth0", "Wi-Fi", "Ethernet 2", "enp3s0"] { assert!(!super::virtual_net(n), "{n}"); } }
}
