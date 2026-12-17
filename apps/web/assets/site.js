/* shared by every page: dialogs, coffee prompt, accordion */
(function(){
  var COFFEE_URL="";                       // set to your Buy Me a Coffee page, e.g. https://buymeacoffee.com/yourname
  var preview=/[?&]coffee\b/.test(location.search);
  if(!COFFEE_URL&&preview)COFFEE_URL="https://buymeacoffee.com/";
  var $=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
  function open(d){if(d&&!d.open){d.showModal();}}
  function close(d){if(d&&d.open)d.close()}
  $("dialog").forEach(function(d){
    d.addEventListener("click",function(e){if(e.target===d)close(d)});   // click on the backdrop
    $("[data-close]",d).forEach(function(b){b.addEventListener("click",function(){close(d)})});
  });
  $("[data-open-dl]").forEach(function(b){b.addEventListener("click",function(){open(document.getElementById("dl-dialog"))})});
  $("[data-coffee-link]").forEach(function(a){if(COFFEE_URL)a.href=COFFEE_URL});
  $("[data-coffee]").forEach(function(el){if(!COFFEE_URL)el.hidden=true});
  var cd=document.getElementById("coffee-dialog");
  function ask(){if(!COFFEE_URL||!cd||cd.open||document.querySelector("dialog[open]"))return;try{if(sessionStorage.getItem("coffee-asked"))return;sessionStorage.setItem("coffee-asked","1")}catch(e){}open(cd)}
  $("[data-mac]").forEach(function(a){a.addEventListener("click",function(){setTimeout(function(){close(document.getElementById("dl-dialog"));setTimeout(ask,900)},400)})});
  if(preview)setTimeout(ask,1200);else setTimeout(ask,60000);          // once a session, after a minute of reading
  /* accordion: height animates through grid rows, so closing is as smooth as opening */
  $(".qa").forEach(function(q){
    var b=$(".q",q)[0];
    b.addEventListener("click",function(){
      var on=q.classList.toggle("open");b.setAttribute("aria-expanded",on?"true":"false");
    });
  });
})();
