#!/usr/bin/env python3
"""Writes index.html, setup.html, download.html and pricing.html from shared parts. Run from apps/web: python3 tools/gen.py"""
import re
GH="https://github.com/Proxyy587/belay"
GHI='<svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor" stroke="none"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>'
def ic(d): return f'<svg viewBox="0 0 24 24" aria-hidden="true">{d}</svg>'
I={
 'clip':ic('<rect x="5.2" y="4.8" width="13.6" height="16" rx="2.6"/><rect x="8.8" y="2.8" width="6.4" height="4" rx="1.4"/><path d="M8.6 12h6.8M8.6 15.6h4.4"/>'),
 'timer':ic('<circle cx="12" cy="13.2" r="7.2"/><path d="M12 9.2v4.3l2.8 1.7M9.6 3h4.8"/>'),
 'agent':ic('<rect x="4.4" y="8" width="15.2" height="11" rx="3.4"/><path d="M12 8V4.8"/><circle cx="12" cy="4" r=".9"/><path d="M9.2 13.4v1.2M14.8 13.4v1.2"/>'),
 'drop':ic('<path d="M12 15.5V4M7.6 8.2 12 3.8l4.4 4.4"/><path d="M4.2 14.5v3.3a2.2 2.2 0 0 0 2.2 2.2h11.2a2.2 2.2 0 0 0 2.2-2.2v-3.3"/>'),
 'kbd':ic('<rect x="3" y="6.5" width="18" height="11" rx="2.6"/><path d="M7 10.5h.01M11 10.5h.01M15 10.5h.01M8 14h8"/>'),
 'lock':ic('<rect x="5" y="10.5" width="14" height="9.5" rx="2.6"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>'),
 'power':ic('<path d="M12 3v8M7.2 6.5a7 7 0 1 0 9.6 0"/>'),
 'mac':ic('<rect x="4" y="5" width="16" height="11" rx="2"/><path d="M2.5 19h19"/>'),
 'win':ic('<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>'),
 'lin':ic('<path d="m5 7 5 5-5 5M12 18h7"/>'),
 'code':ic('<path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14"/>'),
 'coffee':ic('<path d="M5 9h11v5.5A4.5 4.5 0 0 1 11.5 19h-2A4.5 4.5 0 0 1 5 14.5Z"/><path d="M16 10h1.6a2.4 2.4 0 0 1 0 4.8H15.6M8.2 3.8c-.8.9.8 1.7 0 2.6M12 3.8c-.8.9.8 1.7 0 2.6"/>'),
 'x':ic('<path d="M7 7l10 10M17 7L7 17"/>'),
 'chev':ic('<path d="m6.5 9.5 5.5 5.5 5.5-5.5"/>'),
 'check':ic('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
 'sun':ic('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>'),
 'shelf':ic('<path d="M3.8 8.4 6 4.6a1.2 1.2 0 0 1 1-.6h10a1.2 1.2 0 0 1 1 .6l2.2 3.8"/><rect x="3.8" y="8.4" width="16.4" height="11.6" rx="2.4"/><path d="M12 11.4v5.2M9.8 14.4 12 16.6l2.2-2.2"/>'),
 'palette':ic('<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 1.8-.9 1.4-1.9-.4-1 .2-2.1 1.4-2.1H17a3.5 3.5 0 0 0 3.5-3.5C20.5 7 16.8 3.5 12 3.5Z"/><circle cx="8" cy="11" r="1"/><circle cx="11" cy="7.6" r="1"/><circle cx="15.4" cy="8.6" r="1"/>'),
}
def clouds(n=3):
    specs=[("210px","8%","95s","0s",".95"),("150px","30%","120s","-40s",".7"),("260px","16%","150s","-90s",".85"),("120px","44%","110s","-20s",".6")]
    return ''.join(f'<img class="cloud" src="assets/cloud.svg" alt="" style="--w:{w};--y:{y};--d:{d};--dl:{dl};--o:{o};--x:{15+i*22}%">' for i,(w,y,d,dl,o) in enumerate(specs[:n]))

NAV_LINKS=[("Features","index.html#features"),("Setup","setup.html"),("Pricing","pricing.html"),("Download","download.html")]
def head(title,desc,path,extra=""):
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{title}</title>
<meta name="description" content="{desc}">
<link rel="icon" href="assets/icon.png"><link rel="apple-touch-icon" href="assets/icon.png">
<link rel="canonical" href="https://isle.example/{path}">
<meta name="theme-color" content="#121212">
<meta property="og:type" content="website"><meta property="og:site_name" content="Isle"><meta property="og:title" content="{title}"><meta property="og:description" content="{desc}">
<meta property="og:image" content="assets/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Isle, a black island at the top of the screen.">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="{title}"><meta name="twitter:image" content="assets/og.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500&family=Instrument+Serif&family=Schibsted+Grotesk:wght@400;500;600&display=swap">
<link rel="stylesheet" href="assets/site.css">{extra}
</head>
<body>
'''
def nav(cur):
    ls=''.join(f'<a href="{h}"{" aria-current=\"page\"" if n==cur else ""}>{n}</a>' for n,h in NAV_LINKS[:3])
    return f'''<div class="announce">Isle is free and open source. <a href="{GH}">Star it on GitHub</a></div>
<nav><div class="wrap"><a class="logo" href="index.html" aria-label="Isle home"><img src="assets/icon.png" alt="">isle</a>
<div class="links">{ls}<a class="ico" href="{GH}" aria-label="Isle on GitHub">{GHI}</a><a class="go" href="download.html">Download</a></div></div></nav>
'''
SPLIT=f'<div class="split"><a class="btn" href="downloads/Isle-mac.zip" download data-mac>Download for Mac</a><button class="btn chev" data-open-dl aria-label="Other downloads" aria-haspopup="dialog">{I["chev"]}</button></div>'
def footer():
    return f'''<div class="wrap"><footer class="site v2">
<div><a class="logo" href="index.html"><img src="assets/icon.png" alt="">isle</a><p>A quiet control surface in the notch. Free, local, no account.</p></div>
<div><h4>Product</h4><ul><li><a href="index.html#features">Features</a></li><li><a href="setup.html">Setup guide</a></li><li><a href="pricing.html">Pricing</a></li><li><a href="index.html#faq">FAQ</a></li></ul></div>
<div><h4>Get it</h4><ul><li><a href="download.html">Download</a></li><li><a href="download.html#windows">Windows</a></li><li><a href="download.html#linux">Linux</a></li></ul></div>
<div><h4>Project</h4><ul><li><a class="fl" href="{GH}"><span class="bi">{GHI}</span>GitHub</a></li><li data-coffee><a class="fl" href="#" data-coffee-link target="_blank" rel="noopener"><span class="bi">{I["coffee"]}</span>Buy me a coffee</a></li></ul></div>
</footer><p class="legal">The demos on this site use sample data. Isle is not affiliated with Apple.</p></div>
'''
def dialogs():
    return f'''<dialog id="dl-dialog" class="dlg" aria-labelledby="dl-title"><div class="dlg-in">
<div class="dlg-head"><h3 id="dl-title">Download Isle</h3><button class="x" data-close aria-label="Close">{I["x"]}</button></div>
<ul class="plats">
<li><span class="pi">{I["mac"]}</span><div><b>macOS</b><span>Apple silicon, 2.6 MB, version 0.1</span></div><a class="btn sm" href="downloads/Isle-mac.zip" download data-mac>Download</a></li>
<li><span class="pi">{I["win"]}</span><div><b>Windows</b><span>Not built yet</span></div><span class="btn sm" aria-disabled="true">Unavailable</span></li>
<li><span class="pi">{I["lin"]}</span><div><b>Linux</b><span>Not built yet</span></div><span class="btn sm" aria-disabled="true">Unavailable</span></li>
<li><span class="pi">{I["code"]}</span><div><b>Source code</b><span>Build it yourself</span></div><a class="btn sm ghost" href="{GH}">GitHub</a></li>
</ul><a class="dlg-all" href="download.html">All downloads, checksums and install steps</a></div></dialog>
<dialog id="coffee-dialog" class="dlg small" aria-labelledby="cf-title"><div class="dlg-in">
<div class="dlg-head"><h3 id="cf-title">Enjoying Isle?</h3><button class="x" data-close aria-label="Close">{I["x"]}</button></div>
<p>Isle is free and made by one person. If it earned a place in your notch, a coffee keeps it going.</p>
<div class="dlg-actions"><a class="btn" href="#" data-coffee-link target="_blank" rel="noopener"><span class="bi">{I["coffee"]}</span>Buy me a coffee</a><button class="btn ghost" data-close>Maybe later</button></div></div></dialog>
'''
def faq(items,pre="q"):
    out=''
    for i,(q,a) in enumerate(items):
        k=f'{pre}{i}'
        out+=f'<div class="qa"><button class="q" id="{k}" aria-expanded="false" aria-controls="a{k}">{q}</button><div class="ans" id="a{k}" role="region" aria-labelledby="{k}"><div><p>{a}</p></div></div></div>'
    return out
def faqgroup(num,title,color,items,pre):
    return f'<div class="faqg rv" style="--c:{color}"><div class="gh"><b>{num}</b><h3>{title}</h3><span>{len(items)} questions</span></div><div>{faq(items,pre)}</div></div>'
def cta_orbit():
    chips=[("5:00","timer"),("hello","dot"),("Copied","clip"),("Agent done","agent"),("Drop","drop"),("24:59","timer"),("Midnight","palette"),("Pinned","clip")]
    rings=[(560,150,0),(860,210,1),(1160,290,2)]
    out='<div class="rings" aria-hidden="true">'
    n=0
    for d,s,ri in rings:
        per=3 if ri<2 else 2
        for k in range(per):
            c=chips[n%len(chips)];n+=1
            inner=f'<u></u>{c[0]}' if c[1]=="dot" else f'{I[c[1]]}{c[0]}'
            dl=-(k/per)*s
            border='' if k else ''
            out+=f'<i style="--d:{d}px;--s:{s}s;animation-delay:{dl:.1f}s;{"" if k==0 else "border-color:transparent"}"><b><span class="chipi" style="animation-delay:{dl:.1f}s">{inner}</span></b></i>'
    return out+'</div>'
SCRIPT_COMMON=r'''
(function(){
  var $=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
  var IDS=%IDS%;
  var send=function(id,m){var f=document.getElementById(id);try{f.contentWindow.postMessage(m,"*")}catch(e){}};
  var TH={midnight:["#000000","#4d9bff"],graphite:["#121315","#7a9bc8"],dusk:["#17120f","#e0905a"],moss:["#0e1411","#6fb58f"],smoke:["#3b4350","#4d9bff"],soft:["#7d7090","#b49bd8"],terminal:["#0a1a0f","#4fc46a"],pixel:["#1c3a8a","#4cc9f0"]};
  var bar=document.getElementById("themes");
  if(bar){
    Object.keys(TH).forEach(function(id){var b=document.createElement("button");b.className="sw";b.dataset.t=id;b.setAttribute("aria-pressed",id==="midnight"?"true":"false");var n=id[0].toUpperCase()+id.slice(1);b.setAttribute("aria-label",n);b.title=n;b.style.setProperty("--sw",TH[id][0]);bar.appendChild(b)});
    bar.addEventListener("click",function(e){var b=e.target.closest(".sw");if(!b)return;var id=b.dataset.t;
      IDS.forEach(function(f){send(f,{isle:"theme",id:id})});
      $(".sw",bar).forEach(function(c){c.setAttribute("aria-pressed",c.dataset.t===id?"true":"false")});
      document.getElementById("tname").textContent=id[0].toUpperCase()+id.slice(1)});
  }
  if("IntersectionObserver" in window){
    var rv=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("in");rv.unobserve(e.target)}})},{rootMargin:"0px 0px -8% 0px"});
    $(".rv").forEach(function(r){rv.observe(r)});
    setTimeout(function(){$(".rv").forEach(function(r){r.classList.add("in")})},6000);
  }else document.documentElement.classList.add("nojs");
  %EXTRA%
})();
'''
def script(ids,extra=""):
    return '<script>'+SCRIPT_COMMON.replace('%IDS%',str(ids).replace("'",'"')).replace('%EXTRA%',extra)+'</script>\n<script src="assets/site.js"></script>\n</body>\n</html>\n'
def emb(id,page,theme="midnight",extra="",lazy=True):
    return f'<iframe id="{id}" title="Isle, {page} page" {"loading=\"lazy\" " if lazy else ""}src="app/index.html?demo&embed&fill&notch&theme={theme}&page={page}{extra}"></iframe>'

# ---------------------------------------------------------------- index
def index():
    h=head("Isle: the notch, finally doing something","Isle turns the notch into a quiet control surface for clipboard, timers, AI agents and files from your phone. Free and open source for Mac.","")
    h+=nav("Features")
    h+=f'''<main id="top">
<header class="hero2"><div class="wrap">
<h1>The notch, finally doing something.</h1>
<p class="lead">Clipboard history, timers, AI agents and files from your phone, in the space at the top of your screen. Free, local, no account.</p>
<div class="cta"><div class="btns">{SPLIT}<a class="btn ghost" href="#how">See how it works</a></div><span class="small">Apple silicon. Windows and Linux are not built yet.</span></div>
<div class="scene s-day" id="hero-scene">{clouds(4)}<iframe id="hero-f" title="Isle, running live" src="app/index.html?demo&embed&fill&intro&notch&theme=midnight"></iframe></div>
<div class="dock"><p class="dock-label">Try a theme</p><div class="sw-row" id="themes" role="group" aria-label="Theme"></div><span class="dock-name" id="tname" aria-live="polite">Midnight</span></div>
</div></header>

<section><div class="wrap"><p class="statement rv">Isle puts your clipboard <span class="tok" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="6" y="5" width="12" height="15" rx="2.5"/><path d="M9 11h6M9 15h4"/></svg>Copied</span> your timers <span class="tok" aria-hidden="true"><i class="ring"></i>24:59</span> and your agents <span class="tok" aria-hidden="true"><span class="dots"><i></i><i></i><i></i></span></span> in the notch, where a glance is enough.</p></div></section>

<section id="features"><div class="wrap">
<div class="sec-head rv"><h2>One island, many jobs.</h2><p class="lead">Each page is small, fast and built for a glance. Open it with a hover, close it with a flick.</p></div>
<div class="fgrid">
<article class="fcard tint-sea rv"><div><h3>Copied once. <i>Still there.</i></h3><p>Everything you copy is kept, searchable and ready to paste. Filter by links, code or colours, and pin what you reuse. Password manager copies are never saved.</p></div>
<div class="scene s-dusk">{clouds(0)}{emb("c1","clipboard")}</div></article>
<article class="fcard tint-clay rv"><div><h3>Set it. <i>Forget it.</i></h3><p>Timers, a stopwatch and alarms. A running timer lives in the closed notch, and the island opens when it rings.</p></div>
<div class="scene s-night">{emb("c2","timer")}</div></article>
<article class="fcard tint-pine rv"><div><h3>Agents work. <i>You watch.</i></h3><p>See which AI coding agent is running and which is waiting on you. Isle reads the process list, never their files.</p></div>
<div class="scene s-dawn">{emb("c3","agents")}</div></article>
<article class="fcard tint-plum rv"><div><h3>Make it yours. <i>Properly.</i></h3><p>Eight themes, then change anything: width, roundness, speed, typeface, and which pages show in what order.</p></div>
<div class="scene s-dunes">{emb("c4","settings")}</div></article>
<article class="fcard wide tint-sea rv"><div><h3>Drop it. <i>Keep going.</i></h3><p>Park a file on the island and drag it out where you need it. Or pair your phone with a code and send files straight to your Mac. Large files wait for your yes.</p></div>
<div class="scene s-day">{clouds(3)}{emb("c5","drop")}</div></article>
</div>
<div class="qlist">
<div class="qitem rv"><span class="qi">{I["shelf"]}</span><h4>A shelf for files in transit</h4><p>Drag to the notch to park, drop anywhere when ready.</p></div>
<div class="qitem rv"><span class="qi">{I["kbd"]}</span><h4>Your own shortcut</h4><p>Show or hide with Control Option Space, or pick another.</p></div>
<div class="qitem rv"><span class="qi">{I["power"]}</span><h4>Out of the Dock</h4><p>No Dock icon, no window. Just the notch and the menu bar.</p></div>
<div class="qitem rv"><span class="qi">{I["lock"]}</span><h4>Local by default</h4><p>No account, no analytics. Your data stays on your Mac.</p></div>
</div></div></section>

<section id="how"><div class="wrap">
<div class="sec-head rv"><h2>Three steps to your island.</h2></div>
<div class="steps3">
<div class="s3 rv" style="--c:var(--sea)"><span class="sn">1</span><h3>Download</h3><p>Grab the zip. It is 2.6 MB, with no installer and no sign-in.</p></div>
<div class="s3 rv" style="--c:var(--clay)"><span class="sn">2</span><h3>Open it</h3><p>Drag Isle to Applications and right-click Open the first time.</p></div>
<div class="s3 rv" style="--c:var(--pine)"><span class="sn">3</span><h3>Hover the notch</h3><p>It opens on hover. Pick a theme and the pages you want.</p></div>
</div><p class="small rv" style="text-align:center;margin-top:24px"><a href="setup.html">Read the full setup guide</a></p></div></section>

<section id="pricing"><div class="wrap">
<div class="sec-head rv"><h2>Free. Really.</h2><p class="lead">Open source on GitHub. No trial, no tiers.</p></div>
<div class="price rv"><div class="pl"><span class="chipi" style="align-self:flex-start"><u></u>Open source</span><div class="big">$0</div><p>Every feature, on every update.</p>{SPLIT}<span class="small">macOS, Apple silicon</span></div>
<div class="pr"><div><h4>On the island</h4><ul><li>Clipboard history</li><li>Timers and alarms</li><li>AI agent status</li><li>File shelf</li></ul></div><div><h4>Make it yours</h4><ul><li>Eight themes</li><li>Reorder pages</li><li>Your own shortcut</li><li>Width, speed, typeface</li></ul></div><div><h4>What you get</h4><ul><li>Every feature</li><li>No account</li><li>Source on GitHub</li><li>Free updates</li></ul></div></div></div></div></section>

<section id="faq"><div class="wrap">
<div class="sec-head rv"><h2>Questions.</h2><p class="lead">Still stuck? Open an issue on <a href="{GH}">GitHub</a>.</p></div>
{faqgroup("01","Using it","var(--sea)",[("What is Isle?","A small app that turns the notch, or a floating pill on a Mac without one, into a quiet control surface for your clipboard, timers, AI agents and files."),("How do I open it?","Hover the notch, or press Control Option Space. Click away or press Escape to close it."),("Does it work without a notch?","Yes. Without a notch the island floats at the top as a small pill and opens the same way."),("Can I choose which pages show?","Yes. In Settings you can switch pages off and drag them into the order you like.")],"a")}
{faqgroup("02","Your Mac","var(--clay)",[("Which Macs are supported?","Apple silicon Macs. Windows and Linux are not built yet."),("Will it slow my Mac down?","No. Isle idles at close to zero and only animates while it is open or something is happening."),("What leaves my Mac?","Nothing. There is no account and no analytics. Isle reads the process list to spot agents, and never their files.")],"b")}
{faqgroup("03","Getting it","var(--pine)",[("Is it really free?","Yes. It is open source and free, with no account."),("Why does macOS warn me?","The app is not notarized yet. Right-click it and choose Open once, and macOS remembers."),("Can I support it?","If you want to, a coffee helps. It is never required.")],"c")}
</div></section>

<section><div class="wrap"><div class="orbit rv">{cta_orbit()}<div class="core"><h2>Put an island on your screen.</h2><p class="lead">Free for Mac. Open source.</p>{SPLIT}</div></div></div></section>
</main>
'''
    h+=footer()+dialogs()
    return h+script(["hero-f","c1","c2","c3","c4","c5"],'''
  var hs=document.getElementById("hero-f");setTimeout(function(){send("hero-f",{isle:"page",id:"home"})},2200);''')

# ---------------------------------------------------------------- setup
STEPS=[
 ("Download","Grab Isle-mac.zip. It is 2.6 MB and needs no sign-in.","Apple silicon Macs. Windows and Linux are not built yet.","day",None),
 ("Open it","Unzip and drag Isle to Applications. The first time, right-click it and choose Open.","macOS asks once because the app is not notarized yet.","dusk",None),
 ("Meet the island","Isle has no Dock icon. Hover the notch to open it, or press the shortcut.","On a Mac without a notch it floats at the top as a small pill.","night","home"),
 ("Make it yours","Pick a theme, switch pages on or off and drag them into your order.","Everything is in Settings, and changes apply live.","dunes","settings"),
 ("Send files from your phone","Pair once with a code. After that, files land in your shelf, and big ones wait for your yes.","Start pairing from the Drop page.","dawn","drop"),
 ("Watch your agents","Start an AI coding agent. Isle shows which are working and which need you.","It reads the process list, never their files.","night","agents"),
]
def setup():
    h=head("Setup: Isle in five minutes","How to install Isle on a Mac and set up themes, pages, phone drops and agents.","setup.html")
    h+=nav("Setup")
    steps=''.join(f'<div class="stp{" on" if i==0 else ""}" data-i="{i}"><span class="dot"><span>{i+1}</span>{I["check"]}</span><h3>{t}</h3><p>{p}</p><p class="note">{n}</p></div>' for i,(t,p,n,_,_) in enumerate(STEPS))
    scenes=''.join(f'<div class="scene s-{s[3]} slide{" on" if i==0 else ""}" data-s="{i}"></div>' for i,s in enumerate(STEPS))
    h+=f'''<main id="top"><div class="wrap">
<header class="hero2" style="padding-bottom:0"><h1 style="max-width:12ch">Isle in five minutes.</h1><p class="lead">Download, open, hover. The rest is optional, and every step is below.</p></header>
<div class="setup"><div class="timeline"><div class="fill" id="fill"></div>{steps}</div>
<div class="stick"><div class="stage2">{scenes}
<iframe id="st-f" title="Isle, running live" style="position:absolute;inset:0;width:100%;height:100%;border:0;background:transparent;color-scheme:normal;z-index:3;opacity:0;transition:opacity .5s" src="app/index.html?demo&embed&fill&notch&theme=midnight&page=home"></iframe>
<div class="tray ov" data-ov="0"><div class="filecard"><span class="fi">ZIP</span><div>Isle-mac.zip<small>2.6 MB</small></div></div></div>
<div class="tray ov" data-ov="1"><div class="ctxmenu"><div>Get Info</div><hr><div class="sel">Open</div><div>Open With</div><hr><div>Move to Trash</div></div></div>
<div class="tray ov" data-ov="2b" style="top:auto;bottom:12%;transform:translateX(-50%)"><div class="keys"><kbd>Control</kbd><kbd>Option</kbd><kbd>Space</kbd></div></div>
</div></div></div>

<section><div class="wrap" style="padding:0"><div class="sec-head rv"><h2>Good to know.</h2></div>
<div class="know"><div class="kc tint-sea rv"><span class="ki">{I["kbd"]}</span><h3>One shortcut</h3><p><kbd>Control</kbd> <kbd>Option</kbd> <kbd>Space</kbd> shows or hides Isle. Change it in Settings.</p></div>
<div class="kc tint-clay rv"><span class="ki">{I["power"]}</span><h3>Out of the Dock</h3><p>No Dock icon and no window. Isle lives in the notch and the menu bar, and you can quit it from there.</p></div>
<div class="kc tint-pine rv"><span class="ki">{I["lock"]}</span><h3>Stays local</h3><p>No account and no analytics. Clipboard history, timers and files stay on your Mac.</p></div></div>
<h2 class="rv" style="margin-top:var(--s6);font-size:clamp(32px,4vw,48px)">Learn each part.</h2>
<div class="links2">
<a class="l2 rv" href="index.html#features"><span class="li">{I["clip"]}</span><div><b>Clipboard history</b><span>Everything you copied, and what to pin.</span></div><em>&rarr;</em></a>
<a class="l2 rv" href="index.html#features"><span class="li">{I["timer"]}</span><div><b>Timers and alarms</b><span>Start one and get back to work.</span></div><em>&rarr;</em></a>
<a class="l2 rv" href="index.html#features"><span class="li">{I["agent"]}</span><div><b>Agents in the island</b><span>See who is working and who is waiting.</span></div><em>&rarr;</em></a>
<a class="l2 rv" href="index.html#features"><span class="li">{I["drop"]}</span><div><b>Files from your phone</b><span>Pair once, then send.</span></div><em>&rarr;</em></a></div>
<div class="two"><div class="check rv"><h3>You are all set when</h3><label><input type="checkbox">The island opens when you hover the notch</label><label><input type="checkbox">Copying text adds it to Clipboard</label><label><input type="checkbox">A timer shows in the closed notch</label></div>
<div class="rv"><h2 style="font-size:clamp(32px,4vw,48px);margin-bottom:18px">Troubleshooting</h2>{faq([("I can't see the island","Check the menu bar for Isle, then press Control Option Space. If you hid it, the same shortcut brings it back."),("macOS says it can't verify the app","The app is not notarized yet. Right-click Isle, choose Open, and confirm once."),("My agent does not show up","The agent has to be running. Isle looks for known agents in the process list, so start one and give it a moment."),("Phone pairing fails","Start pairing again from the Drop page to get a fresh code.")],"t")}<p class="small">Still stuck? <a href="{GH}/issues">Open an issue on GitHub</a>.</p></div></div>
<div class="cta-card rv"><div><h2>Ready when you are.</h2><p>Free for Mac. Open source.</p></div><div class="btns"><a class="btn" href="downloads/Isle-mac.zip" download data-mac>Download for Mac</a><a class="btn ghost" href="download.html">All downloads</a></div></div>
</div></section></main>
'''
    h+=footer()+dialogs()
    extra='''
  var st=$(".stp"),sl=$(".slide"),ov=$(".ov"),fr=document.getElementById("st-f"),fill=document.getElementById("fill");
  var PG=%PG%,cur=-1,tm=0;
  function go(i){
    if(i===cur)return;cur=i;
    st.forEach(function(s,k){s.classList.toggle("on",k===i);s.classList.toggle("done",k<i)});
    sl.forEach(function(s,k){s.classList.toggle("on",k===i)});
    ov.forEach(function(o){var d=o.dataset.ov;o.style.opacity=(d==String(i)||(d==="2b"&&i===2))?1:0;o.style.transition="opacity .5s";o.style.pointerEvents="none"});
    fr.style.opacity=PG[i]?1:0;
    if(PG[i]){clearTimeout(tm);tm=setTimeout(function(){send("st-f",{isle:"page",id:PG[i]})},120)}
    var a=st[0].offsetTop+22,b=st[i].offsetTop+st[i].offsetHeight/2;fill.style.height=Math.max(0,b-a-30)+"px";
  }
  if("IntersectionObserver" in window){var so=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting)go(+e.target.dataset.i)})},{rootMargin:"-45%% 0px -45%% 0px"});st.forEach(function(s){so.observe(s)})}
  go(0);''' .replace('%PG%',str([s[4] for s in STEPS]).replace("None","null").replace("'",'"')).replace('%%','%')
    return h+script(["st-f"],extra)

# ---------------------------------------------------------------- download
def download():
    h=head("Download Isle for Mac","Download Isle for macOS, with install steps and a checksum. Windows and Linux are not built yet.","download.html")
    h+=nav("Download")
    h+=f'''<main id="top"><div class="wrap">
<header class="hero2"><h1 style="max-width:11ch">Get Isle.</h1><p class="lead">Free and open source. Version 0.1, 2.6 MB.</p>
<div class="cta"><div class="btns">{SPLIT}<a class="btn ghost" href="setup.html">Setup guide</a></div><span class="small">Apple silicon Macs.</span></div></header>
<div class="plat3">
<div class="pc tint-sea rv" id="mac"><span class="pi2">{I["mac"]}</span><h3>macOS</h3><p>Apple silicon, with notch and non-notch Macs.</p><span class="state">Available, v0.1</span><a class="btn" href="downloads/Isle-mac.zip" download data-mac>Download</a></div>
<div class="pc tint-clay rv" id="windows"><span class="pi2">{I["win"]}</span><h3>Windows</h3><p>Planned. The app is built with Tauri, so it is possible, but nothing is built yet.</p><span class="state">Not built yet</span><span class="btn" aria-disabled="true">Unavailable</span></div>
<div class="pc tint-pine rv" id="linux"><span class="pi2">{I["lin"]}</span><h3>Linux</h3><p>Planned. Nothing is built yet.</p><span class="state">Not built yet</span><span class="btn" aria-disabled="true">Unavailable</span></div></div>
<div class="dp-grid"><div class="panel rv"><h3>Install on Mac</h3><ol><li>Unzip <b>Isle-mac.zip</b> and drag <b>Isle</b> to Applications.</li><li>The first time, right-click Isle and choose <b>Open</b>. macOS asks once because the app is not notarized yet.</li><li>Isle has no Dock icon. Hover the notch or look in the menu bar.</li><li>Show or hide it with <kbd>Control</kbd> <kbd>Option</kbd> <kbd>Space</kbd>.</li></ol>
<h3 style="margin-top:28px">Check the download</h3><p>The SHA-256 checksum of Isle-mac.zip is:</p><code class="mono">b860a32cf11ddb59e85b0bcec29d00c6efa9dcf76ba4b5549429df3cf5c6b31a</code><code class="mono">shasum -a 256 Isle-mac.zip</code></div>
<div style="display:grid;gap:12px;align-content:start"><div class="panel rv"><h3>What is new</h3><p><b>0.1</b>: the first release. Clipboard, timers, agents, files from your phone, eight themes.</p></div>
<div class="panel rv"><h3>What it touches</h3><p>Your clipboard while it is running, the process list to spot agents, and files you drop on it. No account and no analytics.</p></div>
<div class="panel rv"><h3>Source</h3><p>Read it, build it or open an issue on <a href="{GH}">GitHub</a>.</p></div></div></div>
</div></main>
'''
    h+=footer()+dialogs()
    return h+script([])

# ---------------------------------------------------------------- pricing
def pricing():
    h=head("Pricing: Isle is free","Isle is free and open source. Every feature, no account.","pricing.html")
    h+=nav("Pricing")
    h+=f'''<main id="top"><div class="wrap">
<header class="hero2"><h1 style="max-width:10ch">Free. Really.</h1><p class="lead">Isle is open source. No trial, no tiers, no account.</p></header>
<div class="price rv"><div class="pl"><span class="chipi" style="align-self:flex-start"><u></u>Open source</span><div class="big">$0</div><p>Every feature, every update.</p>{SPLIT}<span class="small">macOS, Apple silicon</span></div>
<div class="pr"><div><h4>On the island</h4><ul><li>Clipboard history</li><li>Timers and alarms</li><li>AI agent status</li><li>File shelf</li><li>Files from your phone</li></ul></div><div><h4>Make it yours</h4><ul><li>Eight themes</li><li>Reorder pages</li><li>Your own shortcut</li><li>Width, speed, typeface</li></ul></div><div><h4>What you get</h4><ul><li>Every feature</li><li>No account</li><li>Source on GitHub</li><li>Free updates</li></ul></div></div></div>
<div class="fgrid"><article class="fcard tint-clay rv" data-coffee><span class="pi2" style="width:52px;height:52px;border-radius:14px;background:rgba(245,245,243,.08);display:grid;place-items:center">{I["coffee"]}</span><div><h3>Want to help?</h3><p>If Isle earned its place in your notch, a coffee keeps it going. It never unlocks anything.</p></div><a class="btn" href="#" data-coffee-link target="_blank" rel="noopener">Buy me a coffee</a></article>
<article class="fcard tint-sea rv"><span class="pi2" style="width:52px;height:52px;border-radius:14px;background:rgba(245,245,243,.08);display:grid;place-items:center">{GHI.replace("<svg","<svg width='22' height='22'")}</span><div><h3>Star or contribute</h3><p>Stars help others find it. Issues and pull requests are welcome.</p></div><a class="btn ghost" href="{GH}">Open GitHub</a></article></div>
<div class="sec-head rv" style="margin-top:var(--s6)"><h2>Pricing questions.</h2></div><div class="rv" style="max-width:760px;margin:var(--s4) auto 0">{faq([("Is anything locked?","No. Every feature is in the free build."),("Will it stay free?","The source is open under its licence, so the version you have stays yours."),("Do I need an account?","No. There is nothing to sign in to.")],"p")}</div>
</div></main>
'''
    h+=footer()+dialogs()
    return h+script([])

for name,fn in [("index.html",index),("setup.html",setup),("download.html",download),("pricing.html",pricing)]:
    open(name,"w").write(fn()); print("wrote",name)
