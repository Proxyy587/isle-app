//! Pictures of the screen on their way to a model. They stay in memory, only the last few, and are never written down
//! (Codex alone reads files, so it gets one that is removed after its answer). The page only knows their names.
use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

/// Four helpers and Isle itself may each be waiting for an answer about one.
const KEPT: usize = 8;
type Kept = (String, Arc<Vec<u8>>);
static ALL: Mutex<(u64, VecDeque<Kept>)> = Mutex::new((0, VecDeque::new()));

pub fn put(jpeg: Vec<u8>) -> String {
    let mut a = ALL.lock().unwrap();
    a.0 += 1;
    let name = format!("p{}", a.0);
    if a.1.len() >= KEPT { a.1.pop_front(); }
    a.1.push_back((name.clone(), Arc::new(jpeg)));
    name
}
pub fn get(name: &str) -> Option<Arc<Vec<u8>>> { ALL.lock().unwrap().1.iter().find(|(n, _)| n == name).map(|(_, j)| j.clone()) }
/// The job is over: nothing of the screen is kept.
pub fn clear() { ALL.lock().unwrap().1.clear(); }

#[cfg(test)]
mod tests {
    #[test]
    fn only_the_last_few_stay() {
        let names: Vec<String> = (0..10u8).map(|i| super::put(vec![i])).collect();
        assert!(super::get(&names[0]).is_none() && super::get(&names[1]).is_none());
        assert_eq!(super::get(&names[9]).unwrap()[0], 9);
    }
}
