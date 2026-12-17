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
def pet(kind, dl=0):
    S = {
'gull': '<svg viewBox="0 0 48 48"><path d="M20 38v6M28 38v6M17 44h6M25 44h6" stroke="#f08c3a" stroke-width="2.4" fill="none" stroke-linecap="round"/><ellipse cx="24" cy="28" rx="15" ry="11" fill="#fff"/><path d="M12 26q12-8 24 2q-8 8-24-2Z" fill="#c9d4e6"/><circle cx="33" cy="17" r="8" fill="#fff"/><path d="M39 16l8 3-8 3Z" fill="#f08c3a"/><circle cx="34" cy="15" r="1.6" fill="#1a2a44"/></svg>',
'crab': '<svg viewBox="0 0 48 48"><path d="M10 34q-6-4-6-12M38 34q6-4 6-12" stroke="#c9432d" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="5" cy="19" r="5" fill="#e2573f"/><circle cx="43" cy="19" r="5" fill="#e2573f"/><path d="M14 40l-4 5M20 41l-2 5M28 41l2 5M34 40l4 5" stroke="#c9432d" stroke-width="2.4" stroke-linecap="round"/><ellipse cx="24" cy="32" rx="16" ry="11" fill="#e2573f"/><path d="M19 22v-5M29 22v-5" stroke="#c9432d" stroke-width="2.4"/><circle cx="19" cy="15" r="3.2" fill="#fff"/><circle cx="29" cy="15" r="3.2" fill="#fff"/><circle cx="19" cy="15" r="1.4" fill="#1a2a44"/><circle cx="29" cy="15" r="1.4" fill="#1a2a44"/></svg>',
'turtle': '<svg viewBox="0 0 48 48"><ellipse cx="12" cy="42" rx="5" ry="3.4" fill="#7fbf94"/><ellipse cx="32" cy="42" rx="5" ry="3.4" fill="#7fbf94"/><circle cx="41" cy="30" r="6" fill="#7fbf94"/><circle cx="43" cy="28.5" r="1.4" fill="#1a2a44"/><path d="M4 40a18 18 0 0 1 36 0Z" fill="#4f9d73"/><path d="M14 40q-1-10 6-14M26 40q1-10-5-14M32 40q4-6 2-11" stroke="#3b7d5a" stroke-width="2" fill="none"/></svg>',
'puffin': '<svg viewBox="0 0 48 48"><path d="M19 38v6M29 38v6M16 44h6M26 44h6" stroke="#f08c3a" stroke-width="2.4" fill="none" stroke-linecap="round"/><ellipse cx="24" cy="27" rx="13" ry="14" fill="#1d2b46"/><ellipse cx="26" cy="30" rx="8" ry="10" fill="#fff"/><circle cx="26" cy="14" r="8" fill="#1d2b46"/><ellipse cx="28" cy="15" rx="4.6" ry="4" fill="#fff"/><path d="M33 12l10 3-10 5Z" fill="#f08c3a"/><path d="M33 17l7-.4-7 3Z" fill="#f5c042"/><circle cx="28" cy="13.4" r="1.4" fill="#1a2a44"/></svg>'}
    return f'<button class="pet" data-pet style="--dl:{dl}s" aria-label="Pet the {kind}">{S[kind]}</button>'


def pets(order=("gull", "crab", "turtle", "puffin")):
    return '<div class="pets">' + ''.join(pet(k, i * .5) for i, k in enumerate(order)) + '</div>'


FLAGS = [("Clipboard", "#9cc2ff"), ("Timers", "#f6c58a"), ("Alarms", "#f2a7b3"), ("Agents", "#9fd8b8"), ("Files from your phone", "#d3b8f0"), ("Shelf", "#f5e0a0"), ("Themes", "#9cc2ff"), ("Shortcuts", "#f6c58a"), ("Pins", "#f2a7b3"), ("Search", "#9fd8b8"), ("Stopwatch", "#d3b8f0"), ("Pairing", "#f5e0a0")]


def rope(rev=False, offset=0):
    items = FLAGS[offset:] + FLAGS[:offset]
    one = ''.join(f'<span class="fl2" style="--fb:{c};--dl:{-(i * .7):.1f}s">{n}</span>' for i, (n, c) in enumerate(items))
    return f'<div class="rope{" rev" if rev else ""}" style="--sp:{70 if rev else 60}s" aria-hidden="true">{one}{one}</div>'


DAY = [("09:00", "Copied once, still there", "Everything you copy is kept, searchable and ready to paste. Pin what you reuse; password manager copies are never saved.", "clipboard", "day"),
       ("11:30", "Set it, forget it", "Timers, a stopwatch and alarms. A running timer sits in the closed notch, and the island opens when it rings.", "timer", "dusk"),
       ("14:00", "Agents work, you watch", "See which AI coding agent is running and which is waiting on you. Isle reads the process list, never their files.", "agents", "night"),
       ("17:45", "Drop it, keep going", "Park a file on the island, or pair your phone and send files straight to your Mac. Big ones wait for your yes.", "drop", "dawn"),
       ("21:00", "Make it yours", "Eight themes, then width, roundness, speed, typeface, and which pages show in what order.", "settings", "dusk")]

HOME_JS = r'''
  $("[data-pet]").forEach(function(p){p.addEventListener("click",function(){p.classList.remove("hop");void p.offsetWidth;p.classList.add("hop")});p.addEventListener("animationend",function(e){if(e.animationName==="hop")p.classList.remove("hop")})});
  setTimeout(function(){send("hero-f",{isle:"page",id:"home"})},2200);
'''


BENTO_CSS = r'''
/* ===== v8: live bento ===== */
.bx{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));grid-auto-rows:minmax(250px,auto);gap:12px;margin-top:var(--s5)}
.bt{position:relative;background:#1a1a1a;border-radius:28px;padding:26px;display:flex;flex-direction:column;gap:6px;overflow:hidden;min-height:250px;isolation:isolate}
.bt h3{font:400 clamp(26px,2.6vw,34px)/1.05 var(--serif)}
.bt h3 i{font-style:normal;color:var(--ink3)}
.bt p{color:var(--ink2);font-size:15px;max-width:30em}
.bt .art{position:relative;flex:1;margin-top:14px;min-height:0}
.bt .glint{position:absolute;z-index:-1;width:260px;height:260px;border-radius:50%;background:var(--g,#4d9bff);opacity:.16;filter:blur(60px);right:-60px;top:-80px}
.b-clip{grid-column:span 3;grid-row:span 2}.b-time{grid-column:span 3}.b-agent{grid-column:span 3}
.b-file{grid-column:span 4}.b-key{grid-column:span 2}.b-theme{grid-column:span 3}.b-local{grid-column:span 3}
@media(max-width:900px){.bx{grid-template-columns:repeat(2,1fr)}.b-clip,.b-file{grid-column:span 2}.b-time,.b-agent,.b-key,.b-theme,.b-local{grid-column:span 1}.b-clip{grid-row:span 1;min-height:380px}}
@media(max-width:620px){.bx{grid-template-columns:1fr}.bx .bt{grid-column:span 1}}
/* clipboard stream */
.cstack{position:absolute;inset:0;display:flex;flex-direction:column;gap:8px;overflow:hidden;mask-image:linear-gradient(#000 70%,transparent)}
.crow{display:flex;align-items:center;gap:12px;background:#262626;border-radius:14px;padding:0 14px;height:48px;flex:none;font-size:15px;max-height:0;opacity:0;overflow:hidden;transition:max-height .5s var(--ease),opacity .5s var(--ease),margin .5s}
.crow.in{max-height:48px;opacity:1}
.crow.out{opacity:0}
.crow .ck{flex:none;width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:rgba(245,245,243,.1)}
.crow .ck svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.crow .ct{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.crow .ct.mono{font-family:"Geist Mono",ui-monospace,monospace;font-size:13px}
.crow em{font-style:normal;color:var(--ink3);font-size:13px}
.crow .pin{width:14px;height:14px;fill:none;stroke:#f5c26b;stroke-width:2;display:none}.crow.pinned .pin{display:block}
/* timer */
.tring{position:absolute;inset:0;display:grid;place-items:center}
.tring svg{width:min(210px,80%);height:auto;overflow:visible}
.tring .trk{fill:none;stroke:rgba(245,245,243,.1);stroke-width:8}
.tring .arc{fill:none;stroke:#f5c26b;stroke-width:8;stroke-linecap:round;transform:rotate(-90deg);transform-origin:50% 50%;transition:stroke .4s}
.tring .dg{position:absolute;font:400 52px var(--serif);letter-spacing:.01em}
.tring.done .arc{stroke:var(--pine)}.tring.done .dg{color:var(--pine)}
.tring.done svg{animation:ping .8s var(--ease)}
@keyframes ping{40%{transform:scale(1.07)}}
/* agents */
.arows{position:absolute;inset:0;display:grid;gap:8px;align-content:center}
.arow{display:grid;grid-template-columns:30px 1fr auto;gap:12px;align-items:center;background:#262626;border-radius:14px;padding:10px 14px}
.arow .av{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font:600 13px var(--font);color:#111}
.arow b{display:block;font-weight:500;font-size:15px}
.arow .bar{display:block;height:4px;border-radius:4px;background:rgba(245,245,243,.1);margin-top:6px;overflow:hidden}
.arow .bar i{display:block;height:100%;width:0;background:currentColor;border-radius:4px}
.arow .chip{font:500 11px "Geist Mono",ui-monospace,monospace;letter-spacing:.06em;text-transform:uppercase;padding:4px 9px;border-radius:999px;background:rgba(245,245,243,.1);color:var(--ink2);transition:background .3s,color .3s}
.arow[data-s=working]{color:#6fa8ff}.arow[data-s=working] .chip{background:rgba(111,168,255,.16);color:#8db8ff}.arow[data-s=working] .bar i{animation:fillbar 3.2s linear infinite}
.arow[data-s=needs]{color:#f5c26b}.arow[data-s=needs] .chip{background:rgba(245,194,107,.2);color:#f5c26b;animation:blink 1s ease-in-out infinite}.arow[data-s=needs] .bar i{width:70%}
.arow[data-s=done]{color:var(--pine)}.arow[data-s=done] .chip{background:rgba(111,194,154,.18);color:var(--pine)}.arow[data-s=done] .bar i{width:100%}
.arow[data-s=idle]{color:var(--ink3)}
@keyframes fillbar{to{width:100%}}@keyframes blink{50%{opacity:.5}}
@media(prefers-reduced-motion:reduce){.arow .chip,.arow[data-s=working] .bar i{animation:none}}
/* phone to island */
.xfer{position:absolute;inset:0}
.xfer svg{width:100%;height:100%;display:block;overflow:visible}
.xfer .pk{offset-path:path("M118 120 C 200 40, 320 40, 420 110");offset-distance:0%;opacity:0}
.xfer[data-s=send] .pk{opacity:1;animation:fly 1.6s var(--ease) forwards}
@keyframes fly{to{offset-distance:100%}}
.xfer .ask,.xfer .ok{opacity:0;transition:opacity .35s}
.xfer[data-s=ask] .ask,.xfer[data-s=ok] .ok{opacity:1}
.xfer[data-s=ask] .allow{animation:blink 1s ease-in-out infinite}
.xfer .pill{transition:transform .5s var(--ease)}
.xfer[data-s=ask] .pill,.xfer[data-s=ok] .pill{transform:scaleY(1.9) scaleX(1.12)}
/* keys */
.kart{position:absolute;inset:0;display:grid;place-items:center;align-content:center;gap:18px}
.kart .keys kbd{animation-duration:3.6s}
.kart .mini{height:34px;border-radius:999px;background:#000;display:flex;align-items:center;justify-content:center;gap:8px;overflow:hidden;width:34px;animation:openclose 3.6s var(--ease) infinite;box-shadow:0 0 0 1px rgba(245,245,243,.12)}
.kart .mini i{flex:none;width:8px;height:8px;border-radius:50%;background:var(--ink)}
.kart .mini i:nth-child(2){background:var(--sea)}.kart .mini i:nth-child(3){background:var(--clay)}
@keyframes openclose{0%,22%{width:34px}32%,80%{width:190px}92%,100%{width:34px}}
@media(prefers-reduced-motion:reduce){.kart .mini{animation:none;width:190px}}
/* themes */
.tpill{position:absolute;left:50%;top:38%;transform:translate(-50%,-50%);height:64px;width:min(86%,300px);border-radius:22px;background:var(--tb,#000);display:flex;align-items:center;justify-content:space-between;padding:0 20px;transition:background .6s var(--ease);box-shadow:0 0 0 1px rgba(245,245,243,.1)}
.tpill b{font:400 26px var(--serif);color:#f5f5f3}.tpill span{width:58px;height:6px;border-radius:6px;background:var(--ta,#4d9bff);transition:background .6s var(--ease)}
.tdots{position:absolute;left:0;right:0;bottom:6px;display:flex;justify-content:center;align-items:center;gap:10px;flex-wrap:wrap}
.tdots i{width:22px;height:22px;border-radius:50%;background:var(--sw);box-shadow:inset 0 0 0 1px rgba(255,255,255,.28);transition:transform .35s var(--ease),box-shadow .35s}
.tdots i.on{transform:scale(1.25);box-shadow:0 0 0 2px #1a1a1a,0 0 0 3.5px #f5f5f3}
.tname{position:absolute;left:0;right:0;bottom:44px;text-align:center;font:400 13px "Geist Mono",ui-monospace,monospace;color:var(--ink3)}
/* local */
.lart{position:absolute;inset:0}
.lart svg{width:100%;height:100%;overflow:visible}
.lart .try{animation:tryout 3.4s var(--ease) infinite;animation-delay:var(--dl)}
@keyframes tryout{0%{transform:translateX(0);opacity:0}10%{opacity:1}55%{transform:translateX(150px);opacity:1}65%{transform:translateX(138px)}100%{transform:translateX(0);opacity:0}}
@media(prefers-reduced-motion:reduce){.lart .try{animation:none;opacity:1}}
.lcount{position:absolute;right:0;bottom:0;font:400 13px "Geist Mono",ui-monospace,monospace;color:var(--ink3)}
'''

BENTO_HTML = r'''
<section id="features"><div class="wrap">
<div class="sec-head rv"><h2>Small things, all moving.</h2><p class="lead">Everything below is running right now.</p></div>
<div class="bx">
<article class="bt b-clip rv"><span class="glint" style="--g:#4d9bff"></span><h3>Copied once. <i>Still there.</i></h3><p>Everything you copy lands here, searchable and ready to paste. Pin what you reuse. Password manager copies are never saved.</p><div class="art"><div class="cstack" id="cstack" aria-hidden="true"></div></div></article>
<article class="bt b-time rv"><span class="glint" style="--g:#f5c26b"></span><h3>Set it. <i>Forget it.</i></h3><p>Timers, a stopwatch and alarms. It sits in the closed notch and opens when it rings.</p><div class="art"><div class="tring" id="tring" aria-hidden="true"><svg viewBox="0 0 120 120"><circle class="trk" cx="60" cy="60" r="50"/><circle class="arc" id="tarc" cx="60" cy="60" r="50" stroke-dasharray="314.16" stroke-dashoffset="0"/></svg><span class="dg" id="tdg">0:08</span></div></div></article>
<article class="bt b-agent rv"><span class="glint" style="--g:#6fc29a"></span><h3>Agents work. <i>You watch.</i></h3><p>Which AI coding agent is running, and which is waiting on you.</p><div class="art"><div class="arows" id="arows" aria-hidden="true"></div></div></article>
<article class="bt b-file rv"><span class="glint" style="--g:#c39be0"></span><h3>From your phone. <i>Straight to the island.</i></h3><p>Pair once with a code. Big files wait for your yes, then land on your shelf.</p><div class="art"><div class="xfer" id="xfer" data-s="send" aria-hidden="true"><svg viewBox="0 0 540 190" preserveAspectRatio="xMidYMid meet"><rect x="40" y="40" width="78" height="130" rx="16" fill="#262626" stroke="rgba(245,245,243,.25)" stroke-width="2"/><rect x="52" y="60" width="54" height="36" rx="6" fill="rgba(245,245,243,.12)"/><rect x="52" y="104" width="38" height="6" rx="3" fill="rgba(245,245,243,.2)"/><path d="M118 120 C 200 40, 320 40, 420 110" fill="none" stroke="rgba(245,245,243,.25)" stroke-width="2" stroke-dasharray="3 8" stroke-linecap="round"/><circle class="pk" r="9" fill="#c39be0"/><g class="pill"><rect x="380" y="86" width="130" height="34" rx="17" fill="#000" stroke="rgba(245,245,243,.18)"/></g><g class="ask"><text x="445" y="76" text-anchor="middle" font-size="11" fill="#f5f5f3" font-family="Schibsted Grotesk,sans-serif">IMG_4021.MOV, 460 MB</text><rect class="allow" x="418" y="106" width="54" height="20" rx="10" fill="#f5f5f3"/><text x="445" y="120" text-anchor="middle" font-size="11" fill="#111" font-family="Schibsted Grotesk,sans-serif" font-weight="600">Allow</text></g><g class="ok"><circle cx="445" cy="103" r="11" fill="#6fc29a"/><path d="m439 103 4 4 8-9" fill="none" stroke="#06121f" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></g></svg></div></div></article>
<article class="bt b-key rv"><span class="glint" style="--g:#e09a6d"></span><h3>One <i>shortcut.</i></h3><p>Show or hide it from anywhere.</p><div class="art"><div class="kart" aria-hidden="true"><div class="keys"><kbd>Control</kbd><kbd>Option</kbd><kbd>Space</kbd></div><div class="mini"><i></i><i></i><i></i></div></div></div></article>
<article class="bt b-theme rv"><span class="glint" style="--g:#c39be0"></span><h3>Make it <i>yours.</i></h3><p>Eight themes, then width, speed, typeface and page order.</p><div class="art"><div class="tpill" id="tpill" aria-hidden="true"><b>1:25</b><span></span></div><div class="tname" id="tn2">Midnight</div><div class="tdots" id="tdots" aria-hidden="true"></div></div></article>
<article class="bt b-local rv"><span class="glint" style="--g:#6fa8ff"></span><h3>Stays <i>on your Mac.</i></h3><p>No account, no analytics. Nothing leaves, so there is nothing to send.</p><div class="art"><div class="lart" aria-hidden="true"><svg viewBox="0 0 300 140" preserveAspectRatio="xMidYMid meet"><rect x="14" y="20" width="132" height="100" rx="16" fill="#262626" stroke="rgba(245,245,243,.2)"/><text x="80" y="108" text-anchor="middle" font-size="11" fill="#9a9a96" font-family="Schibsted Grotesk,sans-serif">your Mac</text><line x1="196" y1="14" x2="196" y2="126" stroke="rgba(245,245,243,.3)" stroke-width="2" stroke-dasharray="4 6"/><g class="try" style="--dl:0s"><circle cx="70" cy="46" r="6" fill="#6fa8ff"/></g><g class="try" style="--dl:-1.1s"><circle cx="70" cy="64" r="6" fill="#f5c26b"/></g><g class="try" style="--dl:-2.2s"><circle cx="70" cy="82" r="6" fill="#6fc29a"/></g></svg><span class="lcount">0 requests sent</span></div></div></article>
</div></div></section>
'''

BENTO_JS = r'''
  /* live bento */
  (function(){
    var svg=function(d){return '<svg viewBox="0 0 24 24">'+d+'</svg>'};
    var IC={link:svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),code:svg('<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>'),text:svg('<path d="M5 7h14M5 12h14M5 17h9"/>'),color:svg('<circle cx="12" cy="12" r="5" fill="#4d9bff" stroke="none"/>')};
    var DATA=[["link","isle.app/launch-notes"],["code","bun run build && bun test"],["color","#4D9BFF"],["text","Lunch at 1? Same place"],["link","github.com/you/repo"],["code","git rebase -i HEAD~3"],["color","#F5C26B"],["text","Flight lands 18:40"]];
    var stack=document.getElementById("cstack"),ci=0,reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
    function addRow(){
      var d=DATA[ci++%DATA.length],r=document.createElement("div");r.className="crow";
      r.innerHTML='<span class="ck">'+IC[d[0]]+'</span><span class="ct'+(d[0]==="code"||d[0]==="color"?" mono":"")+'">'+d[1]+'</span><svg class="pin" viewBox="0 0 24 24"><path d="m14 4 6 6-3 1-3 3 .5 5-9-9 5 .5 3-3Z"/></svg><em>now</em>';
      stack.insertBefore(r,stack.firstChild);void r.offsetWidth;r.classList.add("in");
      var rows=stack.children;
      for(var k=0;k<rows.length;k++){var em=rows[k].lastChild;if(em&&em.tagName==="EM")em.textContent=k===0?"now":(k*2)+"m"}
      if(ci%3===0)setTimeout(function(){r.classList.add("pinned")},900);
      while(rows.length>7)stack.removeChild(rows[rows.length-1]);
    }
    addRow();addRow();addRow();addRow();
    if(!reduce)setInterval(addRow,1900);
    /* timer */
    var ring=document.getElementById("tring"),arc=document.getElementById("tarc"),dg=document.getElementById("tdg"),T=8000,t0=performance.now(),doneUntil=0;
    function tick(now){
      var el=now-t0;
      if(el<T){ring.classList.remove("done");var left=Math.ceil((T-el)/1000);dg.textContent="0:0"+left;arc.style.strokeDashoffset=(314.16*(el/T)).toFixed(1)}
      else if(el<T+1800){ring.classList.add("done");dg.textContent="Done";arc.style.strokeDashoffset=314.16*0}
      else t0=now;
      if(!reduce)requestAnimationFrame(tick)
    }
    if(reduce){dg.textContent="0:05";arc.style.strokeDashoffset=120}else requestAnimationFrame(tick);
    /* agents */
    var AG=[["Claude Code","C","#f5c26b",["working","needs","working","done"]],["Codex","X","#8db8ff",["needs","working","done","idle"]],["Gemini CLI","G","#c39be0",["idle","working","working","done"]]];
    var LB={working:"Working",needs:"Needs you",done:"Done",idle:"Idle"},wrap=document.getElementById("arows"),els=[];
    AG.forEach(function(a,i){var r=document.createElement("div");r.className="arow";r.innerHTML='<span class="av" style="background:'+a[2]+'">'+a[1]+'</span><div><b>'+a[0]+'</b><span class="bar"><i></i></span></div><span class="chip"></span>';wrap.appendChild(r);els.push(r)});
    var st=0;function agents(){els.forEach(function(r,i){var s=AG[i][3][(st+i)%4];r.dataset.s=s;r.querySelector(".chip").textContent=LB[s];var b=r.querySelector(".bar i");b.style.animation="none";void b.offsetWidth;b.style.animation=""});st++}
    agents();if(!reduce)setInterval(agents,3200);
    /* phone to island */
    var xf=document.getElementById("xfer"),seq=[["send",1700],["ask",2000],["ok",1700]],xi=0;
    function xnext(){var s=seq[xi%3];xf.dataset.s=s[0];if(s[0]==="send"){var p=xf.querySelector(".pk");p.style.animation="none";void p.getBoundingClientRect();p.style.animation=""}xi++;if(!reduce)setTimeout(xnext,s[1])}
    xnext();
    /* themes */
    var tp=document.getElementById("tpill"),td=document.getElementById("tdots"),tn=document.getElementById("tn2"),ids=Object.keys(TH),ti=0;
    ids.forEach(function(id){var i=document.createElement("i");i.style.setProperty("--sw",TH[id][0]);td.appendChild(i)});
    function theme(){var id=ids[ti%ids.length];tp.style.setProperty("--tb",TH[id][0]);tp.style.setProperty("--ta",TH[id][1]);tn.textContent=id[0].toUpperCase()+id.slice(1);Array.prototype.forEach.call(td.children,function(c,k){c.classList.toggle("on",k===ti%ids.length)});ti++}
    theme();if(!reduce)setInterval(theme,1600);
  })();
'''


def index():
    h = head("Isle: the notch, finally doing something", "Isle turns the notch into a quiet control surface for clipboard, timers, AI agents and files from your phone. Free and open source for Mac.", "")
    h += nav("Features")
    tabs = ''.join(f'<button class="dt" role="tab" aria-selected="{"true" if i == 0 else "false"}" data-i="{i}"><time>{t}</time><h3>{ti}</h3><p>{d}</p><i></i></button>' for i, (t, ti, d, _, _) in enumerate(DAY))
    slides = ''.join(f'<div class="sl s-{s[4]}{" on" if i == 0 else ""}"></div>' for i, s in enumerate(DAY))
    faqs = faq([("What is Isle?", "A small app that turns the notch, or a floating pill on a Mac without one, into a quiet control surface for your clipboard, timers, AI agents and files."),
                ("How do I open it?", "Hover the notch, or press Control Option Space. Click away or press Escape to close it."),
                ("Does it work without a notch?", "Yes. Without a notch the island floats at the top as a small pill and opens the same way."),
                ("Which Macs are supported?", "Apple silicon Macs. Windows and Linux are not built yet."),
                ("What leaves my Mac?", "Nothing. There is no account and no analytics. Isle reads the process list to spot agents, and never their files."),
                ("Why does macOS warn me?", "The app is not notarized yet. Right-click it, choose Open, and macOS remembers."),
                ("Is it really free?", "Yes. It is open source, with no account and no locked features.")], "a")
    bars = ''.join('<i></i>' for _ in range(16))
    h += f"""<main id="top">
<header class="hero2"><div class="wrap">
<h1>The notch, finally doing something.</h1>
<p class="lead">Clipboard history, timers, AI agents and files from your phone, in the space at the top of your screen. Free, local, no account.</p>
<div class="cta"><div class="btns">{SPLIT}<a class="btn ghost" href="#features">See how it works</a></div><span class="small">Apple silicon. Windows and Linux are not built yet.</span></div>
<div class="scene s-day" id="hero-scene">{clouds(4)}<iframe id="hero-f" title="Isle, running live" src="app/index.html?demo&embed&fill&intro&notch&theme=midnight"></iframe>{pets()}</div>
<div class="dock"><p class="dock-label">Try a theme</p><div class="sw-row" id="themes" role="group" aria-label="Theme"></div><span class="dock-name" id="tname" aria-live="polite">Midnight</span></div>
</div></header>

<div class="flags">{rope(False, 0)}{rope(True, 5)}</div>

{BENTO_HTML}

<section id="pricing"><div class="wrap">
<div class="ticket rv"><div class="tm"><span class="kick">Boarding pass · One way</span><h3>Dock to notch.<br>No fare.</h3>
<div class="route"><div><span>From</span>Your Dock</div><div><span>To</span>Your notch</div><div><span>Class</span>Open source</div></div>{SPLIT}</div>
<div class="stub"><div><span class="kick">Fare</span><div class="fare">$0</div></div><div class="bars" aria-hidden="true">{bars}</div></div></div>
</div></section>

<section id="faq"><div class="wrap"><div class="faqp rv"><h2>Good questions.</h2><div>{faqs}<p class="small" style="margin-top:20px">Something else? <a href="{GH}/issues">Open an issue on GitHub</a>.</p></div></div></div></section>

<section><div class="wrap"><div class="close rv"><h2>Put an island on your screen.</h2><p class="lead">Free for Mac. Open source.</p>{SPLIT}<div class="sand">{pets(("turtle", "puffin", "crab", "gull"))}</div></div></div></section>
</main>
"""
    h += footer() + dialogs()
    return h + script(["hero-f"], HOME_JS + BENTO_JS)


# ---------------------------------------------------------------- setup
STEPS = [
    ("Download", "Grab Isle-mac.zip. It is 2.6 MB and needs no sign-in.", "Apple silicon Macs. Windows and Linux are not built yet.", "day", None),
    ("Open it", "Unzip and drag Isle to Applications. The first time, right-click it and choose Open.", "macOS asks once because the app is not notarized yet.", "dusk", None),
    ("Meet the island", "Isle has no Dock icon. Hover the notch to open it, or press the shortcut.", "On a Mac without a notch it floats at the top as a small pill.", "night", "home"),
    ("Make it yours", "Pick a theme, switch pages on or off and drag them into your order.", "Everything is in Settings, and changes apply live.", "dunes", "settings"),
    ("Send files from your phone", "Pair once with a code. After that, files land in your shelf, and big ones wait for your yes.", "Start pairing from the Drop page.", "dawn", "drop"),
    ("Watch your agents", "Start an AI coding agent. Isle shows which are working and which need you.", "It reads the process list, never their files.", "night", "agents"),
]


def ruled(items):
    return '<div class="small4">' + ''.join(f'<div class="rv"><h4>{t}</h4><p>{d}</p></div>' for t, d in items) + '</div>'


def shore(order=("turtle", "puffin", "crab", "gull")):
    return f'<div class="sand">{pets(order)}</div>'


def setup():
    h = head("Setup: Isle in five minutes", "How to install Isle on a Mac and set up themes, pages, phone drops and agents.", "setup.html")
    h += nav("Setup")
    steps = ''.join(f'<div class="stp{" on" if i == 0 else ""}" data-i="{i}"><span class="dot"></span><span class="kick">Stop {i + 1} of {len(STEPS)}</span><h3>{t}</h3><p>{p}</p><p class="note">{n}</p></div>' for i, (t, p, n, _, _) in enumerate(STEPS))
    scenes = ''.join(f'<div class="scene s-{s[3]} slide{" on" if i == 0 else ""}" data-s="{i}"></div>' for i, s in enumerate(STEPS))
    know = ruled([("One shortcut", "Control Option Space shows or hides Isle. Change it in Settings."), ("Out of the Dock", "No Dock icon and no window. Quit it from the menu bar."), ("Stays local", "No account, no analytics. Everything stays on your Mac."), ("No notch? Fine.", "It floats at the top as a small pill and opens the same way.")])
    learn = ''.join(f'<a class="rl rv" href="index.html#features"><span class="li">{I[k]}</span><div><b>{b}</b><span>{d}</span></div><em>&rarr;</em></a>' for k, b, d in [("clip", "Clipboard history", "Everything you copied, and what to pin."), ("timer", "Timers and alarms", "Start one and get back to work."), ("agent", "Agents in the island", "See who is working and who is waiting."), ("drop", "Files from your phone", "Pair once, then send.")])
    trouble = faq([("I can't see the island", "Check the menu bar for Isle, then press Control Option Space. If you hid it, the same shortcut brings it back."), ("macOS says it can't verify the app", "The app is not notarized yet. Right-click Isle, choose Open, and confirm once."), ("My agent does not show up", "The agent has to be running. Isle looks for known agents in the process list, so start one and give it a moment."), ("Phone pairing fails", "Start pairing again from the Drop page to get a fresh code.")], "t")
    h += f"""<main id="top"><div class="wrap">
<header class="hero2" style="padding-bottom:0"><h1 style="max-width:12ch">Isle in five minutes.</h1><p class="lead">Six stops from download to your first agent. Only the first three are required.</p></header>
<div class="setup"><div class="timeline"><div class="fill" id="fill"></div><div class="tl-pet" id="tlp">{pet("turtle")}</div>{steps}</div>
<div class="stick"><div class="stage2">{scenes}
<iframe id="st-f" title="Isle, running live" style="position:absolute;inset:0;width:100%;height:100%;border:0;background:transparent;color-scheme:normal;z-index:3;opacity:0;transition:opacity .5s" src="app/index.html?demo&embed&fill&notch&theme=midnight&page=home"></iframe>
<div class="tray ov" data-ov="0"><div class="filecard"><span class="fi">ZIP</span><div>Isle-mac.zip<small>2.6 MB</small></div></div></div>
<div class="tray ov" data-ov="1"><div class="ctxmenu"><div>Get Info</div><hr><div class="sel">Open</div><div>Open With</div><hr><div>Move to Trash</div></div></div>
<div class="tray ov" data-ov="2b" style="top:auto;bottom:12%;transform:translateX(-50%)"><div class="keys"><kbd>Control</kbd><kbd>Option</kbd><kbd>Space</kbd></div></div>
</div></div></div>

<section><div class="wrap" style="padding:0"><div class="sec-head rv"><h2>Good to know.</h2></div>{know}
<div class="faqp rv" style="margin-top:var(--s6)"><h2>Learn each part.</h2><div class="rlist">{learn}</div></div>
<div class="faqp rv" style="margin-top:var(--s6)"><h2>If something is off.</h2><div>{trouble}<p class="small" style="margin-top:20px">Still stuck? <a href="{GH}/issues">Open an issue on GitHub</a>.</p></div></div>
<div class="close rv" style="margin-top:var(--s6)"><h2>Ready when you are.</h2><p class="lead">Free for Mac. Open source.</p>{SPLIT}{shore()}</div>
</div></section></main>
"""
    h += footer() + dialogs()
    extra = '''
  $("[data-pet]").forEach(function(p){p.addEventListener("click",function(){p.classList.remove("hop");void p.offsetWidth;p.classList.add("hop")});p.addEventListener("animationend",function(e){if(e.animationName==="hop")p.classList.remove("hop")})});
  var st=$(".stp"),sl=$(".slide"),ov=$(".ov"),fr=document.getElementById("st-f"),fill=document.getElementById("fill"),tlp=document.getElementById("tlp");
  var PG=%PG%,cur=-1,tm=0;
  function go(i){
    if(i===cur)return;cur=i;
    st.forEach(function(s,k){s.classList.toggle("on",k===i);s.classList.toggle("done",k<i)});
    sl.forEach(function(s,k){s.classList.toggle("on",k===i)});
    ov.forEach(function(o){var d=o.dataset.ov;o.style.opacity=(d==String(i)||(d==="2b"&&i===2))?1:0;o.style.transition="opacity .5s";o.style.pointerEvents="none"});
    fr.style.opacity=PG[i]?1:0;
    if(PG[i]){clearTimeout(tm);tm=setTimeout(function(){send("st-f",{isle:"page",id:PG[i]})},120)}
    var mid=st[i].offsetTop+st[i].offsetHeight/2;
    tlp.style.top=(mid-27)+"px";fill.style.height=Math.max(0,mid-st[0].offsetTop-st[0].offsetHeight/2)+"px";
  }
  if("IntersectionObserver" in window){var so=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting)go(+e.target.dataset.i)})},{rootMargin:"-45%% 0px -45%% 0px"});st.forEach(function(s){so.observe(s)})}
  go(0);'''.replace('%PG%', str([s[4] for s in STEPS]).replace("None", "null").replace("'", '"')).replace('%%', '%')
    return h + script(["st-f"], extra)


# ---------------------------------------------------------------- download
def ticket(kick, title, route, fare, bars=True, btn=SPLIT):
    b = ''.join('<i></i>' for _ in range(16))
    r = ''.join(f'<div><span>{k}</span>{v}</div>' for k, v in route)
    return f'<div class="ticket rv"><div class="tm"><span class="kick">{kick}</span><h3>{title}</h3><div class="route">{r}</div>{btn}</div><div class="stub"><div><span class="kick">Fare</span><div class="fare">{fare}</div></div><div class="bars" aria-hidden="true">{b}</div></div></div>'


def download():
    h = head("Download Isle for Mac", "Download Isle for macOS, with install steps and a checksum. Windows and Linux are not built yet.", "download.html")
    h += nav("Download")
    steps = ''.join(f'<li class="rv"><b>{i + 1}</b><div>{t}</div></li>' for i, t in enumerate([
        "Unzip <b>Isle-mac.zip</b> and drag <b>Isle</b> to Applications.",
        "The first time, right-click Isle and choose <b>Open</b>. macOS asks once because the app is not notarized yet.",
        "Isle has no Dock icon. Hover the notch or look in the menu bar.",
        "Show or hide it with <kbd>Control</kbd> <kbd>Option</kbd> <kbd>Space</kbd>."]))
    h += f"""<main id="top"><div class="wrap">
<header class="hero2"><h1 style="max-width:11ch">Get Isle.</h1><p class="lead">Free and open source. Version 0.1, 2.6 MB.</p></header>
<div id="mac">{ticket("Departure · macOS", "Apple silicon.<br>Version 0.1.", [("Size", "2.6 MB"), ("Type", "Zip"), ("Account", "None")], "$0")}</div>
<div class="ports">
<div class="port rv" id="windows"><span class="pi2">{I["win"]}</span><div><h3>Windows</h3><p>Planned. The app is built with Tauri, so it is possible, but nothing is built yet.</p></div><span class="state">Not built yet</span></div>
<div class="port rv" id="linux"><span class="pi2">{I["lin"]}</span><div><h3>Linux</h3><p>Planned. Nothing is built yet.</p></div><span class="state">Not built yet</span></div>
<div class="port rv"><span class="pi2">{I["code"]}</span><div><h3>Source</h3><p>Read it, build it, or open an issue.</p></div><a class="btn ghost sm" href="{GH}">GitHub</a></div></div>
<div class="faqp rv" style="margin-top:var(--s6)"><h2>Install it.</h2><div><ol class="isteps">{steps}</ol></div></div>
<div class="faqp rv"><h2>Check it.</h2><div><p style="color:var(--ink2)">The SHA-256 checksum of Isle-mac.zip is:</p><code class="mono">b860a32cf11ddb59e85b0bcec29d00c6efa9dcf76ba4b5549429df3cf5c6b31a</code><code class="mono">shasum -a 256 Isle-mac.zip</code></div></div>
<div class="faqp rv"><h2>What it touches.</h2><div><p style="color:var(--ink2);max-width:34em">Your clipboard while it is running, the process list to spot agents, and files you drop on it. No account and no analytics. Version 0.1 is the first release: clipboard, timers, agents, files from your phone and eight themes.</p></div></div>
<div class="close rv" style="margin-top:var(--s6)">{shore(("gull", "crab", "turtle", "puffin"))}</div>
</div></main>
"""
    h += footer() + dialogs()
    return h + script([], '''
  $("[data-pet]").forEach(function(p){p.addEventListener("click",function(){p.classList.remove("hop");void p.offsetWidth;p.classList.add("hop")});p.addEventListener("animationend",function(e){if(e.animationName==="hop")p.classList.remove("hop")})});''')


# ---------------------------------------------------------------- pricing
def pricing():
    h = head("Pricing: Isle is free", "Isle is free and open source. Every feature, no account.", "pricing.html")
    h += nav("Pricing")
    inc = ruled([("On the island", "Clipboard history, timers and alarms, AI agent status, a file shelf, files from your phone."), ("Make it yours", "Eight themes, reorderable pages, your own shortcut, width, speed and typeface."), ("What you get", "Every feature, no account, source on GitHub and free updates."), ("What you don't", "No trial, no tiers, no analytics, no locked pages.")])
    faqs = faq([("Is anything locked?", "No. Every feature is in the free build."), ("Will it stay free?", "The source is open under its licence, so the version you have stays yours."), ("Do I need an account?", "No. There is nothing to sign in to.")], "p")
    h += f"""<main id="top"><div class="wrap">
<header class="hero2"><h1 style="max-width:10ch">No fare.</h1><p class="lead">Isle is open source. No trial, no tiers, no account.</p></header>
{ticket("Boarding pass · One way", "Dock to notch.<br>Free forever.", [("From", "Your Dock"), ("To", "Your notch"), ("Class", "Open source")], "$0")}
{inc}
<div class="ports">
<div class="port rv" data-coffee><span class="pi2">{I["coffee"]}</span><div><h3>Want to help?</h3><p>If Isle earned its place in your notch, a coffee keeps it going. It never unlocks anything.</p></div><a class="btn sm" href="#" data-coffee-link target="_blank" rel="noopener">Buy me a coffee</a></div>
<div class="port rv"><span class="pi2">{GHI.replace("<svg", "<svg width='22' height='22'")}</span><div><h3>Star or contribute</h3><p>Stars help others find it. Issues and pull requests are welcome.</p></div><a class="btn ghost sm" href="{GH}">Open GitHub</a></div></div>
<div class="faqp rv" style="margin-top:var(--s6)"><h2>Small print.</h2><div>{faqs}</div></div>
<div class="close rv" style="margin-top:var(--s6)">{shore()}</div>
</div></main>
"""
    h += footer() + dialogs()
    return h + script([], '''
  $("[data-pet]").forEach(function(p){p.addEventListener("click",function(){p.classList.remove("hop");void p.offsetWidth;p.classList.add("hop")});p.addEventListener("animationend",function(e){if(e.animationName==="hop")p.classList.remove("hop")})});''')



for name,fn in [("index.html",index),("setup.html",setup),("download.html",download),("pricing.html",pricing)]:
    open(name,"w").write(fn()); print("wrote",name)
