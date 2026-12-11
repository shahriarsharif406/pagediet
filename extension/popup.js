const $=s=>document.querySelector(s);
const HELP={off:"Page loads normally.",light:"Blocks trackers, ads and third-party fonts.",standard:"Light + third-party scripts/frames/video. Biggest saving, low risk.",max:"Standard + images load only when scrolled to, no media or fonts. For very slow links."};
const kb=b=>b>=1048576?(b/1048576).toFixed(2)+" MB":Math.round(b/1024)+" KB";
const ms=t=>t==null?"–":(t/1000).toFixed(1)+" s";
let tabId;
const send=m=>new Promise(r=>chrome.runtime.sendMessage({...m,tabId},r));
async function render(){
  const s=await send({type:"popup-state"});
  if(!s||!s.supported){$("#main").hidden=true;$("#unsupported").hidden=false;return}
  $("#host").textContent=s.host;
  const cur=s.siteSetting==="default"?s.effective:s.siteSetting;
  document.querySelectorAll("#levels button").forEach(b=>b.classList.toggle("on",b.dataset.l===cur));
  $("#lvlhelp").textContent=HELP[cur]||"Auto: standard on slow/Save-Data connections.";
  $("#def").value=s.defaultLevel;
  if(s.stats) $("#live").textContent=`This load: ${s.stats.requests} requests, ${kb(s.stats.bytes)}, ${s.stats.blocked} blocked.`;
  if(s.receipt) showReceipt(s.receipt);
}
function showReceipt(r){
  $("#receipt").hidden=false;
  const b=r.before,a=r.after;
  $("#b-kb").textContent=kb(b.bytes);$("#b-n").textContent=b.requests+" requests";$("#b-t").textContent="load "+ms(b.timing&&b.timing.load);
  $("#a-kb").textContent=kb(a.bytes);$("#a-n").textContent=a.requests+" requests";$("#a-t").textContent="load "+ms(a.timing&&a.timing.load);
  const d=b.bytes-a.bytes,p=b.bytes?Math.round(d/b.bytes*100):0;
  $("#saved").textContent=d>0?`Saved ${kb(d)} (${p}%) at ${r.level}`:"No saving on this page at "+r.level;
  $("#note").textContent=(b.unknown+a.unknown)?`Sizes from Content-Length; ${b.unknown+a.unknown} responses had none, so totals are a lower bound.`:"";
}
document.querySelectorAll("#levels button").forEach(b=>b.onclick=async()=>{await send({type:"set-level",level:b.dataset.l,reload:true});setTimeout(render,600)});
$("#def").onchange=async e=>{await send({type:"set-default",level:e.target.value});render()};
$("#measure").onclick=async()=>{const btn=$("#measure");btn.disabled=true;btn.textContent="Loading twice… ~15 s";const r=await send({type:"measure"});btn.disabled=false;btn.textContent="Weigh this page: before vs after";if(r&&r.receipt)showReceipt(r.receipt);render()};
document.querySelectorAll("#verdict button").forEach(b=>b.onclick=async()=>{await send({type:"verdict",verdict:b.dataset.v});b.textContent="✓"});
chrome.tabs.query({active:true,currentWindow:true},t=>{tabId=t[0].id;render()});
