{
const DEF={sheet:CFG.sheetId,folder:CFG.folderId,lensSheet:CFG.lensSheetId,lensFolder:CFG.lensFolderId};
const LT="사진";
const PT="기록",ST="매장",LPT="장소",NOPLACE="장소 미지정";
/* 이름+주소로 구글 맵 검색 링크 만들기 (키·결제 필요 없음) */
const mapSearch=(name,addr)=>`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([name,addr].filter(Boolean).join(" "))}`;
/* 예전에 이름 칸에 '이름, 주소'를 같이 넣은 장소를 이름과 주소로 나누기 (시트 정리와 같은 규칙) */
function fixPlace(p){ if(!p||!p.name||p.address) return p; const m=String(p.name).match(/^([^,]+),\s*(.*\d.*)$/); if(!m) return p;
  return {...p,name:m[1].trim(),address:m[2].trim(),map:p.map||mapSearch(m[1].trim(),m[2].trim())}; }
const who=()=>authorName();
const KEEP_MAX=Infinity;
const ZONES=["외관/상권","진열/VP","입점 후보존","브랜드 구성","가격·프로모션","검안·피팅"];
const ZSHORT={"외관/상권":"외관","진열/VP":"진열","입점 후보존":"입점존","브랜드 구성":"브랜드","가격·프로모션":"가격","검안·피팅":"검안","검안실":"검안","취급 브랜드":"브랜드"};
const GRADES=[["A","추천 A","입점 추천 A"],["B","보통 B","검토 중 B"],["C","보류 C","보류 C"]];
const BASE_FEAT=["프리미엄 무드","조명 우수","여유 매대 있음"];
const $=id=>document.getElementById(id);
const ls={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad=n=>String(n).padStart(2,"0");
const stamp=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const stampS=d=>stamp(d)+":"+pad(d.getSeconds());
const safe=s=>/^[=+\-@']/.test(s)?"'"+s:s;
const norm=s=>String(s||"").toLowerCase().replace(/[\s·.\-_()\[\]]/g,"");
const httpsOnly=u=>/^https:\/\//.test(u||"")?u:"";
const okThumb=t=>/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(t||"")?t:"";
const uid=p=>p+stampS(new Date()).replace(/\D/g,"")+Math.random().toString(36).slice(2,6);
const CHECK=`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
const ALBUM=`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-9 8"/></svg>`;
const gradeOf=k=>GRADES.find(g=>g[0]===k);

let cfg=Object.assign({},DEF);
let mode=ls.get("fl.mode",""),lensRows=[],lensLoadedAt=0,lensErr="";
let mcp=null,dict=null,fileArgs=null,loadedAt=0;
let rows=[],storeTab={},thumbs={},full={};
let curBy={ws:ls.get("fl.cur",null),lens:ls.get("fl.lcur",null)},placesBy={ws:ls.get("fl.places",[]),lens:ls.get("fl.lplaces",[])},customFeat=ls.get("fl.feat",[]),lensTab={};
const isL=()=>mode==="lens", mk=()=>isL()?"lens":"ws";
curBy.ws=fixPlace(curBy.ws); curBy.lens=fixPlace(curBy.lens); placesBy.ws=placesBy.ws.map(fixPlace); placesBy.lens=placesBy.lens.map(fixPlace);
let cur=curBy[mk()],localPlaces=placesBy[mk()];
function useMode(m){ const ch=m!==mode; mode=m; ls.set("fl.mode",m); cur=curBy[mk()]; localPlaces=placesBy[mk()]; if(ch) try{ tripsReset(); }catch(e){} }
let zone=ls.get("fl.zone",ZONES[1]),filter="all"; if(!ZONES.includes(zone)) zone=ZONES[1];
let drafts=[],sel=null,queue=[],idbOk=true,pumping=false,retryTimer=null,retryDelay=30000,progress="";
let sv=null,lastShot=null,editing=false;

let tt=0;function toast(m,err,act){const t=$("toast");t.textContent=m;t.classList.toggle("err",!!err);if(act){const b=document.createElement("button");b.type="button";b.textContent=act.label;b.onclick=()=>{t.classList.add("hide");act.fn();};t.append(b);}t.classList.remove("hide");clearTimeout(tt);tt=setTimeout(()=>t.classList.add("hide"),act?6000:err?7000:2600);}
function why(e){ return whyGoogle(e); }
async function call(server,tool,input,read){
  if(!mcp) throw {code:"not_granted"};
  try{return await mcp.callTool(server,tool,input,read?{cache:false}:undefined);}
  catch(e){ if(read&&e&&e.retryable){await new Promise(r=>setTimeout(r,(e.retryAfterMs||800)+Math.random()*600));return await mcp.callTool(server,tool,input,{cache:false});} throw e; }
}
const vals=r=>(r&&r.payload&&r.payload.values)||[];


/* ---------- 움직임 (휴대폰 '동작 줄이기'를 켜면 모두 생략) ---------- */
const RM=()=>{ try{ return matchMedia("(prefers-reduced-motion: reduce)").matches; }catch(e){ return false; } };
const EO="cubic-bezier(.05,.7,.1,1)", EI="cubic-bezier(.3,0,.8,.15)", ES="cubic-bezier(.2,0,0,1)", SPR="cubic-bezier(.34,1.3,.64,1)";
function anim(el,frames,opt){ if(!el||RM()||!el.animate) return null; try{ return el.animate(frames,opt); }catch(e){ return null; } }
function pop(el,ms){ anim(el,[{transform:"scale(.6)"},{transform:"scale(1.08)",offset:.6},{transform:"scale(1)"}],{duration:ms||260,easing:EO}); }
const shown=el=>{ if(!el) return false; const r=el.getBoundingClientRect(); return r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight; };
/* 찍은 사진이 화면 가운데에서 아래 줄로 날아가 안착 */
function flyNew(ids,lens){
  if(RM()||!ids.length) return;
  const fs=document.querySelector("#fs:not(.hide)"), strip=fs?$("fs-strip"):$(lens?"lstrip":"strip"), box=fs?$("fs-view"):$(lens?"lvfw":"vfw");
  if(!shown(strip)||!shown(box)) return;
  const B=box.getBoundingClientRect();
  ids.forEach((id,k)=>{
    const q=CSS.escape(id), btn=strip.querySelector(lens&&!fs?`[data-lx="${q}"]`:`[data-d="${q}"],[data-fd="${q}"]`); if(!btn) return;
    const t=btn.closest(".tw,.lt")||btn, im=t.querySelector("img"); if(!im) return;
    const r=t.getBoundingClientRect(); if(!r.width) return;
    const g=document.createElement("div"); g.className="flyg"; g.style.cssText=`left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;background-image:url("${im.src}")`;
    document.body.appendChild(g); t.style.opacity="0";
    const sc=Math.min(B.width*.6/r.width,4), dx=B.left+B.width/2-(r.left+r.width/2), dy=B.top+B.height/2-(r.top+r.height/2);
    const a=anim(g,[{transform:`translate(${dx}px,${dy}px) scale(${sc})`,borderRadius:"3px"},{transform:"none",borderRadius:"8px"}],{duration:340,delay:k*50,easing:EO,fill:"backwards"});
    const done=()=>{ g.remove(); t.style.opacity=""; pop(t,240); }; if(a) a.onfinish=done; else done();
  });
  setTimeout(()=>pop($(fs?"fs-uptext":lens?"luptext":"uptext"),200),340);
}
/* 올리기: 아래 줄 사진들이 위쪽 업로드 칩으로 빨려 들어감 */
function sendOff(strip,chip){ return new Promise(res=>{
  if(RM()||!shown(strip)||!shown(chip)){ res(); return; }
  const c=chip.getBoundingClientRect(), ims=[...strip.querySelectorAll("img")].filter(shown).slice(-8); if(!ims.length){ res(); return; }
  let left=ims.length;
  ims.forEach((im,k)=>{ const r=im.getBoundingClientRect(), g=document.createElement("div"); g.className="flyg";
    g.style.cssText=`left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;background-image:url("${im.src}")`; document.body.appendChild(g); im.style.visibility="hidden";
    const a=g.animate([{transform:"none",opacity:1},{transform:`translate(${c.left+c.width/2-(r.left+r.width/2)}px,${c.top+c.height/2-(r.top+r.height/2)}px) scale(.22)`,opacity:.15}],{duration:380,delay:k*40,easing:EI,fill:"both"});
    a.onfinish=()=>{ g.remove(); if(--left===0){ pop(chip,280); res(); } }; });
  setTimeout(res,1200); }); }
/* 선택 표시(주황 알약)가 옆으로 미끄러짐 */
const pillFrom=box=>{ const o=box&&box.querySelector(".on"); return o?{x:o.offsetLeft,w:o.offsetWidth}:null; };
function slidePill(box,o){ const n=box&&box.querySelector(".on"); if(RM()||!o||!n||Math.abs(n.offsetLeft-o.x)<1) return;
  const cs=getComputedStyle(n), p=document.createElement("span"); p.className="pillx";
  p.style.cssText=`left:${n.offsetLeft}px;top:${n.offsetTop}px;width:${n.offsetWidth}px;height:${n.offsetHeight}px;background:${cs.backgroundColor};border-radius:${cs.borderRadius}`;
  box.appendChild(p); box.classList.add("sliding");
  const a=p.animate([{transform:`translateX(${o.x-n.offsetLeft}px) scaleX(${o.w/n.offsetWidth})`},{transform:"none"}],{duration:260,easing:ES});
  a.onfinish=a.oncancel=()=>{ p.remove(); box.classList.remove("sliding"); }; }
/* 줄어들며 사라짐 */
function collapseX(el){ return new Promise(r=>{ if(!el){ r(); return; } const a=anim(el,[{width:el.offsetWidth+"px",opacity:1,transform:"scale(1)"},{width:"0px",opacity:0,transform:"scale(.6)"}],{duration:180,easing:EI,fill:"forwards"}); if(a) a.onfinish=r; else r(); }); }
function collapseY(el){ return new Promise(r=>{ if(!el){ r(); return; } const a=anim(el,[{height:el.offsetHeight+"px",marginBottom:getComputedStyle(el).marginBottom,opacity:1},{height:"0px",marginBottom:"0px",opacity:0}],{duration:220,easing:EI,fill:"forwards"}); if(a) a.onfinish=r; else r(); }); }
function stagger(box){ [...box.querySelectorAll(".swc")].slice(0,8).forEach((el,i)=>anim(el,[{transform:"translateY(18px)",opacity:0},{transform:"none",opacity:1}],{duration:360,delay:i*60,easing:EO,fill:"backwards"})); }
let enterWs=false, enterLens=false, archLoading=false, lensLoading=false;
const SKEL=`<div class="skel" aria-hidden="true"></div><div class="skel" aria-hidden="true"></div><div class="skel" aria-hidden="true"></div><p class="sr">불러오는 중</p>`;

/* views */
function show(t){
  for(const v of["home","cam","arch","store","lens","larch","trips","trip","plan"]) $("v-"+v).classList.toggle("hide",t!==v);
  $("tabs").classList.toggle("hide",t==="store"||t==="home");
  const isArch=t==="arch"||t==="larch", isTrip=t==="trips"||t==="trip"||t==="plan";
  $("tab-trip").classList.remove("hide"); $("tabs").classList.add("three");
  $("tab-cam").setAttribute("aria-selected",!isArch&&!isTrip); $("tab-arch").setAttribute("aria-selected",isArch); $("tab-trip").setAttribute("aria-selected",isTrip);
  if(t==="trips"){ drawTrips(); if(mcp&&Date.now()-tripsAt>60000) loadTrips(); }
  if(t==="trip"){ drawTrip(); const tt=trips.find(x=>x.id===tripOpen); if(tt&&mcp) loadMoney(tt); }
  $("archicon").setAttribute("fill",isArch?"currentColor":"none");
  if(t==="arch") enterWs=true; if(t==="larch") enterLens=true;
  if(t==="arch"){ render(); if(mcp&&Date.now()-loadedAt>60000) load(); }
  if(t==="cam") drawCam();
  if(t==="lens") drawLens();
  if(t==="larch"){ renderLens(); if(mcp&&Date.now()-lensLoadedAt>60000) loadLens(); }
  if(t==="home") drawHome();
  micGuard();
}
$("tab-trip").onclick=()=>show(tripOpen&&trips.some(t=>t.id===tripOpen)?"trip":"trips");
$("tab-cam").onclick=()=>show(mode==="lens"?"lens":"cam"); $("tab-arch").onclick=()=>show(mode==="lens"?"larch":"arch");
document.addEventListener("click",e=>{ if(e.target.closest("[data-home]")){ stopMic(); show("home"); } });
$("v-home").addEventListener("click",e=>{ const b=e.target.closest("[data-mode]"); if(!b) return; useMode(b.dataset.mode); show(mode==="lens"?"lens":"cam"); });
function drawHome(){
  const wsD=drafts.filter(d=>d.mode!=="lens").length, lnD=drafts.filter(d=>d.mode==="lens").length;
  const today=stamp(new Date()).slice(0,10);
  const wsLast=rows[0]?`최근 ${rel(rows[0].when)}`:"";
  const lnToday=lensRows.filter(r=>r.when.startsWith(today)).length;
  const wsQ=queue.filter(q=>q.mode!=="lens").reduce((n,q)=>n+q.shots.length,0), lnQ=queue.filter(q=>q.mode==="lens").reduce((n,q)=>n+q.shots.length,0);
  const ws=[wsD?`올리기 전 ${wsD}장`:"",wsQ?`업로드 대기 ${wsQ}장`:"",wsLast].filter(Boolean).join(" · ");
  const ln=[lnD?`올리기 전 ${lnD}장`:"",lnQ?`업로드 대기 ${lnQ}장`:"",lnToday?`오늘 ${lnToday}장`:""].filter(Boolean).join(" · ");
  $("m-ws").textContent=ws; $("m-ws").classList.toggle("hide",!ws);
  $("m-lens").textContent=ln; $("m-lens").classList.toggle("hide",!ln);
}

/* data views */
function pending(L=isL()){ return queue.filter(b=>(b.mode==="lens")===L).flatMap(b=>b.shots.map(s=>({id:s.id,when:s.when,name:b.place&&b.place.name||NOPLACE,address:b.place&&b.place.address||"",map:b.place&&b.place.map||"",zone:s.zone||"",note:s.note||"",thumb:s.thumb,blob:s.blob,pending:true}))).filter(p=>!goneP.has(pk(L,p.name))); }
/* 되돌리기 시간 동안 숨겨 둔 사진·장소 */
const gone=new Set(), goneP=new Set(), pk=(L,n)=>(L?"l:":"w:")+n;
const rowsOf=(L=isL())=>(L?lensRows:rows).filter(x=>!gone.has(x.id)&&!goneP.has(pk(L,x.name))), tabOf=(L=isL())=>L?lensTab:storeTab;
function photosOf(name,L=isL()){ return [...pending(L),...rowsOf(L)].filter(p=>p.name===name).sort((a,b)=>b.when.localeCompare(a.when)); }
/* 장소 정하기 목록에서 뺀 장소 (기록·사진은 그대로) */
let pHide=new Set(ls.get("fl.phide",[]));
const hideKey=n=>(isL()?"L:":"W:")+n;
const pickList=()=>places().filter(p=>!pHide.has(hideKey(p.name))||(cur&&cur.name===p.name));
function hidePlace(name){ pHide.add(hideKey(name)); ls.set("fl.phide",[...pHide]);
  localPlaces=localPlaces.filter(x=>x.name!==name); placesBy[mk()]=localPlaces; ls.set(isL()?"fl.lplaces":"fl.places",localPlaces); }
function places(){
  const m=new Map();
  const add=(p,when)=>{ if(!p||!p.name) return; const o=m.get(p.name)||{name:p.name,address:"",map:"",n:0,last:""};
    if(p.address&&!o.address) o.address=p.address; if(p.map&&!o.map) o.map=p.map; if(when){o.n++; if(when>o.last) o.last=when;} m.set(p.name,o); };
  [...pending(),...rowsOf()].forEach(r=>{ if(r.name!==NOPLACE) add(r,r.when); }); Object.values(tabOf()).forEach(s=>{ if(!goneP.has(pk(isL(),s.name))) add(s); }); localPlaces.forEach(p=>{ if(!goneP.has(pk(isL(),p.name))) add(p); }); drafts.forEach(d=>{ if((d.mode==="lens")===isL()) add(d.place); }); if(cur) add(cur);
  return [...m.values()].sort((a,b)=>(b.last||"").localeCompare(a.last||""));
}
function setCur(p){ cur={name:p.name.trim(),address:(p.address||"").trim(),map:httpsOnly(p.map)}; curBy[mk()]=cur; ls.set(isL()?"fl.lcur":"fl.cur",cur);
  if(pHide.delete(hideKey(cur.name))) ls.set("fl.phide",[...pHide]);
  if(!localPlaces.some(x=>x.name===cur.name)){ localPlaces=[cur,...localPlaces].slice(0,40); placesBy[mk()]=localPlaces; ls.set(isL()?"fl.lplaces":"fl.places",localPlaces); }
  sel=null; if(isL()) drawLens(); else drawCam(); }

/* camera */
const myDrafts=()=>cur?drafts.filter(d=>d.mode!=="lens"&&d.place&&d.place.name===cur.name):[];
const lensDrafts=()=>drafts.filter(d=>d.mode==="lens"&&(!d.place||(cur&&d.place.name===cur.name)));
function drawCam(){
  const ds=myDrafts();
  $("curname").textContent=cur?cur.name:"장소를 정해 주세요";
  $("cursub").textContent=cur?(cur.address||regionOf(cur.address)||"안경원 답사 진행 중")+(ds.length?` · 올리기 전 ${ds.length}장`:""):""; $("cursub").classList.toggle("hide",!cur);
  $("placecard").classList.toggle("none",!cur);
  const done=new Set([...(cur?photosOf(cur.name):[]),...ds].map(p=>p.zone));
  $("zones").innerHTML=ZONES.map(z=>{ const on=z===zone,d=done.has(z),n=ds.filter(x=>x.zone===z).length; return `<button class="z${on?" on":d?" done":""}" type="button" data-z="${esc(z)}" aria-pressed="${on}">${on||d?CHECK:""}${esc(z)}${n?`<b class="zn">${n}</b>`:""}</button>`; }).join("");
  const zd=ds.filter(d=>d.zone===zone);
  if(sel&&!zd.some(d=>d.id===sel)) sel=null;
  if(!sel&&zd.length) sel=zd[zd.length-1].id;
  const s=ds.find(d=>d.id===sel);
  const lastUp=cur?photosOf(cur.name).find(p=>okThumb(p.thumb)||thumbs[p.id]):null;
  const keep=lastShot&&cur&&lastShot.name===cur.name?lastShot.url:"";
  const bg=s?s.url:(keep||(lastUp?(okThumb(lastUp.thumb)||thumbs[lastUp.id]):""));
  $("vf").style.backgroundImage=bg?`url("${bg}")`:"";
  const al=ds.length?(okThumb(ds[ds.length-1].thumb)||ds[ds.length-1].url):keep?keep:(lastUp?(okThumb(lastUp.thumb)||thumbs[lastUp.id]):"");
  $("album").innerHTML=al?`<img src="${al}" alt="">`:ALBUM;
  if(!s) editing=false;
  $("tray").classList.toggle("hide",!editing); micGuard();
  $("strip").classList.toggle("hide",!zd.length); $("vfw").classList.toggle("has-strip",!!zd.length);
  $("strip").innerHTML=zd.map((d,i)=>`<div class="tw"><button class="tp${d.id===sel&&editing?" on":""}" type="button" aria-pressed="${d.id===sel&&editing}" data-d="${esc(d.id)}" aria-label="${esc(d.zone)} 사진 ${i+1}"><img src="${okThumb(d.thumb)||d.url}" alt="">${d.note?"<u></u>":""}<i>${i+1}</i></button><button class="tdel" type="button" data-x="${esc(d.id)}" aria-label="${esc(d.zone)} 사진 ${i+1} 지우기"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`).join("");
  if(s){ $("n-zone").innerHTML=ZONES.map(z=>`<option${z===s.zone?" selected":""}>${esc(z)}</option>`).join(""); if(document.activeElement!==$("n-text")) $("n-text").value=s.note||""; }
  $("upload").disabled=!ds.length; $("uptext").textContent=ds.length?`올리기 ${ds.length}`:"올리기";
  const st=$("strip"),onS=st.querySelector(".on")||st.lastElementChild; if(onS) st.scrollLeft=onS.offsetLeft-st.clientWidth/2+onS.offsetWidth/2;
}
$("zones").onclick=e=>{ const b=e.target.closest("[data-z]"); if(!b) return; const o=pillFrom($("zones")); zone=b.dataset.z; editing=false; ls.set("fl.zone",zone); drawCam(); slidePill($("zones"),o); };
$("placecard").onclick=()=>openPicker();
$("strip").onclick=async e=>{
  const x=e.target.closest("[data-x]");
  if(x){ await collapseX(x.closest(".tw")); const i=drafts.findIndex(d=>d.id===x.dataset.x); if(i>=0){ URL.revokeObjectURL(drafts[i].url); await unsaveDraft(drafts[i].id,true); if(sel===drafts[i].id) sel=null; drafts.splice(i,1); } drawCam(); return; }
  const b=e.target.closest("[data-d]"); if(!b) return;
  if(editing&&sel===b.dataset.d){ editing=false; } else { sel=b.dataset.d; editing=true; }
  drawCam(); if(editing) setTimeout(()=>$("n-text").focus(),50); };
$("n-done").onclick=()=>{ editing=false; drawCam(); };
["vf","shutter","album"].forEach(id=>$(id).addEventListener("click",()=>{ if(editing){ editing=false; drawCam(); } },true));
$("n-zone").onchange=()=>{ const d=drafts.find(x=>x.id===sel); if(!d) return; d.zone=$("n-zone").value; saveDraft(d); sel=null; toast(`${d.zone}(으)로 옮겼어요`); drawCam(); };
let nt=0; $("n-text").oninput=()=>{ const d=drafts.find(x=>x.id===sel); if(!d) return; d.note=$("n-text").value; clearTimeout(nt); nt=setTimeout(()=>{saveDraft(d); const u=$("strip").querySelector(".on"); if(u&&!!d.note!==!!u.querySelector("u")) drawCam();},400); };

/* photos */
function readGps(buf){
  try{const v=new DataView(buf);if(v.getUint16(0)!==0xFFD8)return null;let o=2;
    while(o+4<v.byteLength){const m=v.getUint16(o),len=v.getUint16(o+2);
      if(m===0xFFE1&&v.getUint32(o+4)===0x45786966){const t=o+10,le=v.getUint16(t)===0x4949,u16=p=>v.getUint16(p,le),u32=p=>v.getUint32(p,le);
        const find=(ifd,tag)=>{const n=u16(ifd);for(let i=0;i<n;i++){const e=ifd+2+i*12;if(u16(e)===tag)return e}return 0};
        const g=find(t+u32(t+4),0x8825);if(!g)return null;const gi=t+u32(g+8);
        const rat=(e,k)=>{const p=t+u32(e+8)+k*8;return u32(p)/u32(p+4)};const dms=e=>rat(e,0)+rat(e,1)/60+rat(e,2)/3600;
        const a=find(gi,2),b=find(gi,4);if(!a||!b)return null;let lat=dms(a),lng=dms(b);
        const ar=find(gi,1),br=find(gi,3);if(ar&&v.getUint8(ar+8)===83)lat=-lat;if(br&&v.getUint8(br+8)===87)lng=-lng;
        if(!isFinite(lat)||!isFinite(lng)||(lat===0&&lng===0))return null;return{lat:+lat.toFixed(6),lng:+lng.toFixed(6)};}
      if((m&0xFF00)!==0xFF00)return null;o+=2+len;}
  }catch(e){}return null;
}
function loadImg(file){return new Promise((res,rej)=>{const u=URL.createObjectURL(file),i=new Image();i.onload=()=>{res(i);URL.revokeObjectURL(u)};i.onerror=()=>{URL.revokeObjectURL(u);rej(new Error("이미지를 읽지 못했어요"))};i.src=u;});}
function canvasOf(img,max){const s=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement("canvas");c.width=Math.round(img.naturalWidth*s);c.height=Math.round(img.naturalHeight*s);c.getContext("2d").drawImage(img,0,0,c.width,c.height);return c;}
function thumbOf(img){for(const[m,q]of[[420,.74],[380,.7],[340,.66],[300,.6],[260,.55],[200,.5],[160,.45]]){const d=canvasOf(img,m).toDataURL("image/jpeg",q);if(d.length<48000)return d;}return "";}
/* 원본 그대로 보관·업로드 (다른 형식이거나 아주 큰 파일만 최대 4096px 고화질로 변환) */
async function origOf(f,img){ if(/^image\/(jpeg|png|webp)$/.test(f.type||"")&&f.size<=KEEP_MAX) return f; return await new Promise(r=>canvasOf(img,4096).toBlob(b=>r(b),"image/jpeg",.92)); }
const mimeOf=b=>/^image\/(jpeg|png|webp)$/.test(b&&b.type||"")?b.type:"image/jpeg";
const extOf=b=>({"image/png":"png","image/webp":"webp"})[mimeOf(b)]||"jpg";
async function addShots(files){
  if(!files||!files.length) return; const fresh=[];
  if(!cur){ toast("먼저 장소를 정해 주세요.",true); openPicker(); return; }
  for(const f of[...files]){ if(!f.type.startsWith("image/")) continue;
    try{ const img=await loadImg(f),gps=readGps(await f.slice(0,262144).arrayBuffer())||posNow();
      const blob=await origOf(f,img);
      const d={id:uid("P"),mode:"ws",when:stampS(new Date()),place:{...cur},zone,note:"",gps,thumb:thumbOf(img),blob,url:URL.createObjectURL(blob)};
      img.src=""; drafts.push(d); await saveDraft(d); sel=d.id; fresh.push(d.id);
    }catch(e){ toast(e.message,true); } }
  drawCam(); flyNew(fresh,false);
}
$("vf").onclick=$("shutter").onclick=()=>{ if(!cur){ openPicker(); return; } ls.set("fl.capAt",Date.now()); $("cam").click(); };
$("album").onclick=()=>{ if(!cur){ openPicker(); return; } $("pick").click(); };
$("cam").onchange=e=>{ ls.set("fl.capAt",0); addShots(e.target.files); e.target.value=""; };
$("pick").onchange=e=>{ addShots(e.target.files); e.target.value=""; };

/* upload */
$("upload").onclick=async()=>{
  const ds=myDrafts(); if(!ds.length) return;
  await sendOff(document.querySelector("#fs:not(.hide) #fs-strip")||$("strip"),document.querySelector("#v-cam .qchip"));
  const d0=drafts.find(x=>x.id===sel); if(d0) d0.note=$("n-text").value;
  const b={id:uid("B"),mode:"ws",when:stamp(new Date()),place:{...cur},shots:ds.map(d=>({id:d.id,when:d.when,zone:d.zone,note:d.note||"",gps:d.gps,thumb:d.thumb,blob:d.blob})),ids:[],links:[],storeOk:false,tried:false,err:"",hold:false};
  queue.push(b); await persist(b);
  if(lastShot) URL.revokeObjectURL(lastShot.url); lastShot={name:cur.name,url:URL.createObjectURL(ds[ds.length-1].blob)};
  for(const d of ds){ URL.revokeObjectURL(d.url); await unsaveDraft(d.id); }
  drafts=drafts.filter(d=>!ds.includes(d)); sel=null;
  drawCam(); drawQueue(); render();
  toast(`${b.place.name} 사진 ${b.shots.length}장 올리는 중`);
  pump();
};

/* place picker */
let pickMap="";
function openPicker(){ $("p-q").value=""; $("p-name").value=""; $("p-addr").value=""; $("p-paste").value=""; $("p-paste").classList.add("hide"); pickMap="";
  $("ov-place").classList.remove("hide"); drawPicker(); drawNew(); setTimeout(()=>$("p-q").focus(),60); }
function closePicker(){ $("ov-place").classList.add("hide"); }
function similar(name){ const n=norm(name); if(!n) return null; return places().find(p=>{const m=norm(p.name);return m===n||(n.length>=3&&(m.includes(n)||n.includes(m)));}); }
function drawPicker(){
  const q=$("p-q").value.trim(),n=norm(q),all=places(),vis=pickList();
  const list=(n?vis.filter(p=>norm(p.name+p.address).includes(n)):vis).slice(0,8);
  $("p-res").innerHTML=list.map(p=>{ const dn=drafts.filter(d=>(d.mode==="lens")===isL()&&d.place&&d.place.name===p.name).length, on=cur&&cur.name===p.name;
    return `<div class="pitem"><button type="button" data-p="${esc(p.name)}" class="${on?"on":""}"><b>${esc(p.name)}</b><span>${esc(p.address||"주소 없음")}${p.n?` · 사진 ${p.n}장`:""}${dn?` · 올리기 전 ${dn}장`:""}</span></button>${on?"":`<button type="button" class="px" data-px="${esc(p.name)}" aria-label="${esc(p.name)} 목록에서 빼기"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`}</div>`; }).join("");
  const exact=all.find(p=>p.name===q);
  $("p-create").classList.toggle("hide",!q||!!exact); $("p-create").disabled=!q||!!exact; $("p-create").textContent=q?`'${q.slice(0,24)}' 이름으로 바로 정하기`:"";
  $("p-empty").classList.toggle("hide",!q||list.length>0);
  gSuggest(q);
}
/* 구글 지도 장소 후보 (깃허브 앱에서 지도 키가 있을 때만) */
let gT=0,gSeq=0;
function gSuggest(q){ const box=$("p-gres"); clearTimeout(gT); const my=++gSeq;
  if(!window.gPlaces||q.length<2){ box.innerHTML=""; return; }
  gT=setTimeout(async()=>{ if(!box.innerHTML) box.innerHTML='<div class="gh">구글 지도 찾는 중…</div>';
    try{ const r=await gPlaces.auto(q,window.flPos||null); if(my!==gSeq) return;
      box.innerHTML='<div class="gh">구글 지도</div>'+(r.length?r.map(x=>`<button type="button" data-g="${esc(x.id)}"><b>${esc(x.main)}</b><span>${esc(x.sub||"")}</span></button>`).join(""):'<div class="gh">결과 없음</div>'); }
    catch(e){ if(my===gSeq) box.innerHTML=`<div class="gh err">구글 지도 검색 안 됨 · ${esc((e&&e.message)||"")}</div>`; } },350); }
$("p-gres").onclick=async e=>{ const b=e.target.closest("[data-g]"); if(!b) return; b.disabled=true;
  try{ const d=await gPlaces.details(b.dataset.g); if(!d.name) throw {message:"이름이 없어요"};
    let name=d.name; const same=places().find(p=>p.name===name);
    if(same&&same.address&&norm(same.address)!==norm(d.address)){ const st=String(d.address).split(",")[0].trim(); name=`${d.name} ${st}`.trim(); }
    $("p-name").value=name; $("p-addr").value=d.address; pickMap=d.map||""; drawNew(); $("p-use").click(); }
  catch(err){ toast("장소 정보를 받지 못했어요"+(err&&err.message?": "+err.message:""),true); b.disabled=false; } };
/* 새 장소: 이름·주소 칸, 구글 맵 찾기 링크, 지역·지도 링크 미리보기 */
function drawNew(){
  const name=$("p-name").value.trim(), addr=$("p-addr").value.trim(), q=[name,addr].filter(Boolean).join(" ");
  $("p-gmap").href=q?mapSearch(name,addr):"https://www.google.com/maps";
  $("p-gmaptext").textContent=q?"구글 맵에서 찾기":"구글 맵 열기";
  const reg=regionOf(addr);
  $("p-meta").innerHTML=name?[reg?`지역 <b>${esc(reg)}</b>`:"",pickMap?"지도 링크 <b>구글 맵 공유</b>":"지도 링크 <b>이름·주소로 자동</b>"].filter(Boolean).join(" · "):"";
  const ex=places().find(p=>p.name===name), sim=!ex&&similar(name);
  $("p-sim").classList.toggle("hide",!(ex||sim));
  if(ex||sim){ const t=ex||sim; $("p-sim").innerHTML=`<span>${ex?"이미 있는 장소":"비슷한 장소"}: <b>${esc(t.name)}</b></span><button class="second" type="button" data-p="${esc(t.name)}">이 장소 쓰기</button>`; }
  $("p-use").disabled=!name;
}
function parseShare(t){
  const lines=String(t).split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const urlM=String(t).match(/https:\/\/[^\s]+/); let url=urlM?urlM[0]:"";
  const text=lines.filter(l=>!/https?:\/\//.test(l)).map(l=>l.replace(/\s*[-–·|]\s*Google\s*(지도|Maps)\s*$/i,"").trim()).filter(Boolean);
  let name=text[0]||"",address=text[1]||"";
  if(!name&&url){ const m=url.match(/\/maps\/place\/([^/@?]+)/)||url.match(/[?&]q(?:uery)?=([^&]+)/); if(m){ try{name=decodeURIComponent(m[1].replace(/\+/g," "));}catch(e){} } }
  if(url&&!/google\.|goo\.gl/.test(url)) url="";
  return {name:name.slice(0,80),address:address.slice(0,160),map:url};
}
function applyShare(t){ const p=parseShare(t); if(!p.name&&!p.map&&!p.address) return false;
  if(p.name) $("p-name").value=p.name; if(p.address) $("p-addr").value=p.address; if(p.map) pickMap=p.map;
  drawNew(); pop($("p-meta"),240); return true; }
$("p-q").oninput=drawPicker;
$("p-name").oninput=$("p-addr").oninput=drawNew;
$("p-paste").oninput=()=>{ if(applyShare($("p-paste").value)){ $("p-paste").classList.add("hide"); toast("구글 맵 정보를 넣었어요"); } };
$("p-pastebtn").onclick=async()=>{
  let t=""; try{ if(navigator.clipboard&&navigator.clipboard.readText) t=await navigator.clipboard.readText(); }catch(e){}
  if(t&&applyShare(t)){ toast("구글 맵 정보를 넣었어요"); return; }
  $("p-paste").classList.remove("hide"); $("p-paste").focus(); };
$("p-use").onclick=()=>{ const name=$("p-name").value.trim(); if(!name){ $("p-name").focus(); return; }
  const addr=$("p-addr").value.trim(), ex=places().find(p=>p.name===name);
  setCur({name,address:addr||(ex&&ex.address)||"",map:pickMap||(ex&&ex.map)||mapSearch(name,addr)}); closePicker(); };
$("p-create").onclick=()=>{ const q=$("p-q").value.trim(); if(!q) return; setCur({name:q,map:mapSearch(q,"")}); closePicker(); };
$("p-tonew").onclick=()=>{ $("p-name").value=$("p-q").value.trim(); drawNew(); $("p-addr").focus(); };
$("p-res").addEventListener("click",e=>{ const x=e.target.closest("[data-px]"); if(!x) return; e.stopPropagation(); const name=x.dataset.px, row=x.closest(".pitem");
  hidePlace(name); const done=()=>drawPicker(); if(row&&typeof collapseY==="function") collapseY(row).then(done,done); else done();
  toast(`'${name.slice(0,20)}' 목록에서 뺐어요 · 기록은 그대로예요`); });
$("ov-place").addEventListener("click",e=>{ const b=e.target.closest("[data-p]"); if(b){ const p=places().find(x=>x.name===b.dataset.p); if(p){setCur(p);closePicker();} } });
$("p-close").onclick=closePicker;

/* storage */
const DB={db:null,
  open(){ if(this.db) return Promise.resolve(this.db); return new Promise((res,rej)=>{ const r=indexedDB.open("fieldlog",3); r.onupgradeneeded=()=>{ const db=r.result; for(const n of ["outbox","drafts","photos"]) if(!db.objectStoreNames.contains(n)) db.createObjectStore(n,{keyPath:"id"}); }; r.onsuccess=()=>{this.db=r.result;res(r.result)}; r.onerror=()=>rej(r.error); }); },
  async tx(stores,fn){ const db=await this.open(); return new Promise((res,rej)=>{ const t=db.transaction(stores,"readwrite"); fn(n=>t.objectStore(n)); t.oncomplete=()=>res(); t.onerror=()=>rej(t.error); t.onabort=()=>rej(t.error); }); },
  async run(store,mode,fn){ const db=await this.open(); return new Promise((res,rej)=>{ const t=db.transaction(store,mode),q=fn(t.objectStore(store)); t.oncomplete=()=>res(q&&q.result); t.onerror=()=>rej(t.error); }); }};
/* 사진 원본은 "photos"에 한 번만 저장하고, 대기열·임시 기록에는 글자 정보만 저장.
   아이폰은 사진이 든 기록을 고쳐 쓰면 같은 기록의 다른 사진을 못 읽게 되는 문제가 있어서(앱을 켤 때마다 1장씩만 올라가던 원인) 이렇게 나눔 */
const phSaved=new Set();
const strip=b=>Object.assign({},b,{shots:b.shots.map(({blob,...r})=>r)});
async function persist(it){ if(!idbOk) return; try{ await DB.tx(["outbox","photos"],st=>{ for(const s of it.shots) if(s.blob&&!phSaved.has(s.id)) st("photos").put({id:s.id,blob:s.blob}); st("outbox").put(strip(it)); }); it.shots.forEach(s=>phSaved.add(s.id)); }catch(e){ idbOk=false; } }
async function unpersist(id,b){ if(!idbOk) return; try{ await DB.tx(["outbox","photos"],st=>{ st("outbox").delete(id); if(b) for(const s of b.shots){ st("photos").delete(s.id); phSaved.delete(s.id); } }); }catch(e){} }
async function saveDraft(d){ if(!idbOk) return; const {url,blob,...rest}=d; try{ await DB.tx(["drafts","photos"],st=>{ if(blob&&!phSaved.has(d.id)) st("photos").put({id:d.id,blob}); st("drafts").put(rest); }); phSaved.add(d.id); }catch(e){ idbOk=false; } }
async function unsaveDraft(id,drop){ if(!idbOk) return; try{ await DB.tx(["drafts","photos"],st=>{ st("drafts").delete(id); if(drop){ st("photos").delete(id); phSaved.delete(id); } }); }catch(e){} }
async function restore(){ await restoreInner(); drawLens(); drawHome(); renderLens(); }
async function restoreInner(){
  try{
    const q=await DB.run("outbox","readonly",s=>s.getAll()), d=await DB.run("drafts","readonly",s=>s.getAll());
    const ph=new Map(((await DB.run("photos","readonly",s=>s.getAll()))||[]).map(x=>[x.id,x.blob]));
    /* 예전 방식(기록 안에 사진)으로 저장된 것 옮기기: 먼저 메모리로 읽은 뒤 photos에 따로 저장 */
    const mem=async b=>{ try{ const buf=await b.arrayBuffer(); return buf.byteLength?new Blob([buf],{type:b.type||"image/jpeg"}):null; }catch(e){ return null; } };
    const oldQ=(q||[]).filter(x=>x&&x.shots&&x.shots.some(s=>s.blob)), oldD=(d||[]).filter(x=>x&&x.blob);
    if(oldQ.length||oldD.length){
      for(const x of oldQ) for(const s of x.shots) if(s.blob&&!ph.has(s.id)){ const m=await mem(s.blob); if(m) ph.set(s.id,m); }
      for(const x of oldD) if(!ph.has(x.id)){ const m=await mem(x.blob); if(m) ph.set(x.id,m); }
      await DB.tx(["outbox","drafts","photos"],st=>{
        for(const x of oldQ){ for(const s of x.shots) if(ph.has(s.id)) st("photos").put({id:s.id,blob:ph.get(s.id)}); st("outbox").put(strip(x)); }
        for(const x of oldD){ if(ph.has(x.id)) st("photos").put({id:x.id,blob:ph.get(x.id)}); const {blob,url,...r}=x; st("drafts").put(r); } });
    }
    ph.forEach((_,k)=>phSaved.add(k));
    (q||[]).forEach(x=>x&&x.shots&&x.shots.forEach(s=>{ s.blob=ph.get(s.id)||s.blob||null; }));
    (d||[]).forEach(x=>{ if(x) x.blob=ph.get(x.id)||x.blob||null; });
    queue=(q||[]).filter(x=>x&&(x.place||x.mode==="lens")).map(x=>{ if(x.shots) return x;
      const shots=(x.photos||[]).map((blob,i)=>({id:x.id+"_"+(i+1),when:x.when,zone:x.zone||"",note:i===0?(x.memo||x.comment||""):"",gps:x.gps||null,thumb:i===0?(x.thumb||""):"",blob}));
      return {id:x.id,when:x.when,place:x.place,shots,ids:x.ids||[],links:x.links||[],storeOk:false,tried:false,err:"",hold:false}; }).filter(x=>x.shots.length).sort((a,b)=>a.id.localeCompare(b.id));
    drafts=(d||[]).filter(x=>x&&x.blob&&(x.place||x.mode==="lens")).map(x=>Object.assign(x,{url:URL.createObjectURL(x.blob)})).sort((a,b)=>a.when.localeCompare(b.when));
  }catch(e){ idbOk=false; }
  drawQueue(); drawCam(); render(); pump();
}

/* sending */
function toB64(blob){return new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(String(fr.result).split(",")[1]);fr.readAsDataURL(blob);});}
/* 폰 저장소(IndexedDB)에 있던 사진을 메모리로 다시 읽어서 올림. 아이폰에서 앱을 다시 연 뒤 저장된 사진을 바로 보내면 실패하는 문제 방지 */
async function fresh(s){ let buf; try{ buf=await s.blob.arrayBuffer(); }catch(e){ throw {code:"lost",message:"폰에 저장된 사진 파일을 읽지 못했어요"}; }
  if(!buf||!buf.byteLength) throw {code:"lost",message:"폰에 저장된 사진 파일이 비어 있어요"}; return new Blob([buf],{type:mimeOf(s.blob)}); }
async function sendBatch(b){
  if(fileArgs===null){ try{ fileArgs=!!(await mcp.listTools()).fileArgs; }catch(e){ fileArgs=false; } }
  if(b.mode==="lens") return sendLens(b);
  for(let i=b.ids.length;i<b.shots.length;i++){
    progress=`사진 ${i+1}/${b.shots.length}`; drawQueue();
    const s=b.shots[i],mt=mimeOf(s.blob),fb=await fresh(s),content=fileArgs?{$file:{data:fb,name:`photo${i+1}.${extOf(s.blob)}`,type:mt}}:await toB64(fb);
    const r=await call("Google Drive","create_file",{title:`${b.place.name}_${ZSHORT[s.zone]||"사진"}_${s.when.replace(/[-: ]/g,"")}.${extOf(s.blob)}`,contentMimeType:mt,parentId:cfg.folder,disableConversionToGoogleType:true,base64Content:content});
    const p=r.payload||{}; if(!p.id) throw {code:"tool_error",server:"Google Drive",message:"업로드 결과에 파일 ID가 없어요"};
    b.ids.push(p.id); b.links.push(httpsOnly(p.viewUrl)||`https://drive.google.com/file/d/${p.id}/view`); await persist(b);
  }
  progress="시트에 기록 중"; drawQueue();
  if(!b.storeOk){
    const names=vals(await call("Google Sheets","get_values",{spreadsheetId:cfg.sheet,range:`${ST}!A2:A`},true)).map(c=>c[0]);
    if(!names.includes(b.place.name)) await call("Google Sheets","append_values",{spreadsheetId:cfg.sheet,range:`${ST}!A1`,values:[[safe(b.place.name),safe(b.place.address||""),safe(regionOf(b.place.address)),b.place.map||"","","","",stamp(new Date()),who()]]});
    if(!storeTab[b.place.name]) storeTab[b.place.name]={name:b.place.name,address:b.place.address||"",map:b.place.map||"",grade:"",feats:[],memo:"",r:0};
    b.storeOk=true; await persist(b);
  }
  if(b.tried){ const ids=vals(await call("Google Sheets","get_values",{spreadsheetId:cfg.sheet,range:`${PT}!A2:A`},true)).map(c=>c[0]); if(ids.includes(b.shots[0].id)) return; }
  b.tried=true; await persist(b);
  await call("Google Sheets","append_values",{spreadsheetId:cfg.sheet,range:`${PT}!A1`,values:b.shots.map((s,i)=>[s.id,s.when.slice(0,16),safe(b.place.name),safe(b.place.address||""),safe(regionOf(b.place.address)),b.place.map||"",s.zone,safe(s.note||""),s.gps?s.gps.lat:"",s.gps?s.gps.lng:"",b.links[i],b.ids[i],s.thumb||"",who()])});
}
async function sendLens(b){
  for(let i=b.ids.length;i<b.shots.length;i++){
    progress=`사진 ${i+1}/${b.shots.length}`; drawQueue();
    const s=b.shots[i],mt=mimeOf(s.blob),fb=await fresh(s),content=fileArgs?{$file:{data:fb,name:`photo${i+1}.${extOf(s.blob)}`,type:mt}}:await toB64(fb);
    const r=await call("Google Drive","create_file",{title:`${b.place?b.place.name:"렌즈"}_${s.when.replace(/[-: ]/g,"")}_${i+1}.${extOf(s.blob)}`,contentMimeType:mt,parentId:cfg.lensFolder,disableConversionToGoogleType:true,base64Content:content});
    const p=r.payload||{}; if(!p.id) throw {code:"tool_error",server:"Google Drive",message:"업로드 결과에 파일 ID가 없어요"};
    b.ids.push(p.id); b.links.push(httpsOnly(p.viewUrl)||`https://drive.google.com/file/d/${p.id}/view`); await persist(b);
  }
  progress="시트에 기록 중"; drawQueue();
  const pl=b.place||{name:"",address:"",map:""};
  if(b.place&&!b.storeOk){
    const names=vals(await call("Google Sheets","get_values",{spreadsheetId:cfg.lensSheet,range:`${LPT}!A2:A`},true)).map(c=>c[0]);
    if(!names.includes(pl.name)) await call("Google Sheets","append_values",{spreadsheetId:cfg.lensSheet,range:`${LPT}!A1`,values:[[safe(pl.name),safe(pl.address||""),safe(regionOf(pl.address)),pl.map||"","",stamp(new Date()),who()]]});
    if(!lensTab[pl.name]) lensTab[pl.name]={name:pl.name,address:pl.address||"",map:pl.map||"",memo:"",r:0};
    b.storeOk=true; await persist(b);
  }
  if(b.tried){ const ids=vals(await call("Google Sheets","get_values",{spreadsheetId:cfg.lensSheet,range:`${LT}!A2:A`},true)).map(c=>c[0]); if(ids.includes(b.shots[0].id)) return; }
  b.tried=true; await persist(b);
  await call("Google Sheets","append_values",{spreadsheetId:cfg.lensSheet,range:`${LT}!A1`,values:b.shots.map((s,i)=>[s.id,s.when.slice(0,16),b.id,s.gps?s.gps.lat:"",s.gps?s.gps.lng:"",b.links[i],b.ids[i],s.thumb||"",who(),safe(pl.name),safe(pl.address||""),safe(regionOf(pl.address)),pl.map||"",safe(s.note||"")])});
}
async function pump(){
  if(pumping||!mcp) return; pumping=true; clearTimeout(retryTimer);
  try{
    while(queue.length){
      const b=queue[0]; if(b.hold) break;
      try{
        await sendBatch(b); queue.shift(); await unpersist(b.id,b); retryDelay=30000;
        if(b.mode==="lens"){ const pl=b.place||{}; b.shots.forEach((s,i)=>{ lensRows.unshift({id:s.id,when:s.when.slice(0,16),batch:b.id,note:s.note||"",name:pl.name||NOPLACE,address:pl.address||"",map:pl.map||"",link:b.links[i],fileId:b.ids[i],r:-1}); if(s.thumb) thumbs[s.id]=s.thumb; }); lensLoadedAt=0; toast(`${pl.name||"렌즈"} 사진 ${b.shots.length}장 올라감`); renderLens(); drawHome(); if(sv&&isL()) drawStore(); continue; }
        b.shots.forEach((s,i)=>{ rows.unshift({id:s.id,when:s.when.slice(0,16),name:b.place.name,address:b.place.address||"",map:b.place.map||"",zone:s.zone,note:s.note,link:b.links[i],fileId:b.ids[i],r:-1}); if(s.thumb) thumbs[s.id]=s.thumb; });
        loadedAt=0; toast(`${b.place.name} 사진 ${b.shots.length}장 올라감`); render(); if(sv) drawStore();
      }catch(e){
        const soft=!!(e&&(e.retryable||["server_unavailable","upstream_error","rate_limited","cancelled","auth","not_granted","network"].includes(e.code)));
        b.err=why(e); b.hold=!soft; await persist(b);
        /* 실패하면 30초→1분→2분→…최대 5분 간격으로 다시 시도, 인터넷이 끊겨 있으면 연결될 때까지 기다림 */
        if(soft){ const now=!!(e&&e.resume); if(navigator.onLine!==false) retryTimer=setTimeout(pump,now?600:retryDelay); if(!now) retryDelay=Math.min(retryDelay*2,300000); } else toast(b.err,true);
        break;
      }
    }
  } finally { pumping=false; progress=""; drawQueue(); drawCam(); drawLens(); drawHome(); }
}
let qPrev={n:0,bad:false};
const QRING=`<svg class="qring" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" stroke-opacity=".25" stroke-width="2"/><circle class="f" cx="8" cy="8" r="7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="44" stroke-dashoffset="44" transform="rotate(-90 8 8)"/></svg>`;
function drawQueue(){ if(typeof drawHome==="function") try{drawHome()}catch(e){}

  const n=queue.reduce((a,b)=>a+b.shots.length,0),bad=queue.find(q=>q.hold);
  const upd=queue.reduce((a,b)=>a+b.ids.length,0), frac=n?upd/n:1;
  const label=!mcp&&!n?(CFG.clientId?"로그인 필요":"설정 필요"):progress?`올리는 중 ${Math.min(upd+1,n)}/${n}`:n?(bad?`업로드 멈춤 ${n}`:`업로드 대기 ${n}`):"모두 올라감";
  const fin=qPrev.n>0&&!n&&!!mcp, broke=!!bad&&!qPrev.bad; qPrev={n,bad:!!bad};
  document.querySelectorAll(".qchip").forEach(c=>{ if(!c.querySelector(".qring")) c.insertAdjacentHTML("afterbegin",QRING);
    c.querySelector(".qt").textContent=label; c.classList.toggle("busy",!!(n&&!bad)); c.classList.toggle("err",!!bad);
    c.querySelector(".qring .f").style.strokeDashoffset=String(44*(1-frac));
    if(fin&&shown(c)){ c.classList.add("done"); pop(c,300); clearTimeout(c._dt); c._dt=setTimeout(()=>c.classList.remove("done"),1800); }
    if(broke) anim(c,[{transform:"none"},{transform:"translateX(-6px)"},{transform:"translateX(5px)"},{transform:"translateX(-3px)"},{transform:"translateX(2px)"},{transform:"none"}],{duration:450,easing:"ease-out"}); });
  $("q-note").textContent=!n?"모두 올라감":idbOk?"":"새로고침하면 대기열이 사라져요. 올라갈 때까지 열어 두세요.";
  $("q-list").innerHTML=queue.map((b,i)=>{ const st=i===0&&progress?progress:b.err?b.err:"대기 중"; const t=okThumb(b.shots[0]&&b.shots[0].thumb);
    return `<div class="qi">${t?`<img src="${t}" alt="">`:`<span class="ph0"></span>`}<div><b>${esc(b.place?b.place.name:"렌즈 오퍼레이션")}</b><p>${esc(b.when)} · 사진 ${b.shots.length}장${b.ids.length?` (${b.ids.length}장 올라감)`:""}</p><div class="st${b.err?" err":""}">${esc(st)}</div><div class="act"><button type="button" data-retry="${esc(b.id)}">다시 시도</button><button type="button" data-del="${esc(b.id)}">지우기</button></div></div></div>`; }).join("");
}
document.addEventListener("click",e=>{ if(e.target.closest("[data-q]")){ drawQueue(); $("ov-queue").classList.remove("hide"); } });
$("q-close").onclick=()=>$("ov-queue").classList.add("hide");
$("q-list").onclick=async e=>{
  const r=e.target.closest("[data-retry]"),d=e.target.closest("[data-del]");
  if(r){ const b=queue.find(q=>q.id===r.dataset.retry); if(b){b.hold=false;b.err="";await persist(b);} drawQueue(); if(pumping&&window.netAbort) netAbort(); else { retryDelay=30000; pump(); } }
  if(d){ if(d.dataset.sure!=="1"){ d.dataset.sure="1"; d.textContent="한 번 더 누르면 삭제"; return; }
    const i=queue.findIndex(q=>q.id===d.dataset.del); if(i>=0){ if(i===0&&pumping){toast("올리는 중에는 지울 수 없어요.",true);return;} const [b]=queue.splice(i,1); await unpersist(b.id,b);} drawQueue(); drawCam(); render(); }
};
window.addEventListener("online",()=>pump());
document.addEventListener("visibilitychange",()=>{ if(!document.hidden) pump(); });

/* archive */
async function load(){
  if(!mcp) return; archLoading=true;
  try{
    const [pr,sr]=await Promise.all([
      call("Google Sheets","get_values",{spreadsheetId:cfg.sheet,range:`${PT}!A2:L`},true),
      call("Google Sheets","get_values",{spreadsheetId:cfg.sheet,range:`${ST}!A2:H`},true)]);
    rows=vals(pr).map((c,i)=>({id:c[0]||"",when:c[1]||"",name:c[2]||"",address:c[3]||"",region:c[4]||"",map:httpsOnly(c[5]),zone:c[6]||"",note:c[7]||"",lat:c[8]||"",lng:c[9]||"",link:httpsOnly((c[10]||"").split("\n")[0]),fileId:(c[11]||"").split(",")[0],r:i+2})).filter(x=>x.id&&x.name).reverse();
    storeTab={}; vals(sr).forEach((c,i)=>{ if(c[0]) storeTab[c[0]]={name:c[0],address:c[1]||"",region:c[2]||"",map:httpsOnly(c[3]),grade:(c[4]||"").trim().toUpperCase(),feats:(c[5]||"").split(",").map(s=>s.trim()).filter(Boolean),memo:c[6]||"",updated:c[7]||"",r:i+2}; });
    loadedAt=Date.now(); render(); drawCam(); if(sv) drawStore(); loadThumbs();
  }catch(e){ toast(why(e),true); } finally{ archLoading=false; render(); }
}
async function loadThumbs(){
  const need=rows.filter(x=>x.r>0&&!(x.id in thumbs)); if(!need.length) return;
  const rs=need.map(x=>x.r),lo=Math.min(...rs),hi=Math.max(...rs);
  for(let a=lo;a<=hi;a+=30){ const b=Math.min(hi,a+29);
    try{ const [r,r2]=await Promise.all([call("Google Sheets","get_values",{spreadsheetId:cfg.sheet,range:`${PT}!A${a}:A${b}`},true),call("Google Sheets","get_values",{spreadsheetId:cfg.sheet,range:`${PT}!M${a}:M${b}`},true)]);
      const iv=vals(r),tv=vals(r2); iv.forEach((c,i)=>{ if(c[0]) thumbs[c[0]]=okThumb((tv[i]||[])[0]); });
      render(); drawCam(); if(sv) drawStore();
    }catch(e){ break; } }
}
function rel(w){
  const d=new Date(String(w).slice(0,16).replace(" ","T")); if(isNaN(d)) return w;
  const t=new Date(); t.setHours(0,0,0,0); const day=new Date(d); day.setHours(0,0,0,0);
  const diff=Math.round((t-day)/86400000), hm=String(w).slice(11,16);
  return diff<=0?`오늘 ${hm}`:diff===1?`어제 ${hm}`:diff<7?`${diff}일 전`:`${d.getMonth()+1}월 ${d.getDate()}일`;
}
/* 주소에서 지역(시·구) 뽑기: "서울특별시 강남구 …" → "서울 강남구", "680 Madison Ave, New York, NY 10065 미국" → "미국 New York" */
function regionOf(a){ a=String(a||"").trim(); if(!a) return "";
  const m=a.match(/(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충청북|충북|충청남|충남|전라북|전북|전라남|전남|경상북|경북|경상남|경남|제주)\S*\s+(\S+?(?:구|시|군))(?=\s|$)/); if(m) return m[1].slice(0,2)+" "+m[2];
  const parts=a.split(",").map(x=>x.trim()).filter(Boolean);
  if(parts.length>=3){ const last=parts[parts.length-1], country=(last.match(/([가-힣]+)\s*$/)||[])[1]||(/\d/.test(last)?"":last);
    const city=parts[parts.length-2].replace(/\b[A-Z]{2}\b/g,"").replace(/\d[\d-]*/g,"").trim()||parts[parts.length-3];
    return [country,city].filter(Boolean).join(" "); }
  return a.split(/\s+/).slice(0,2).join(" "); }
const district=regionOf;
const tOf=p=>okThumb(p.thumb)||thumbs[p.id]||"";
function stores(L=isL()){
  const m=new Map(), tab=tabOf(L);
  const get=k=>{ if(!m.has(k)) m.set(k,{name:k,photos:[]}); return m.get(k); };
  [...pending(L),...rowsOf(L)].forEach(p=>get(p.name).photos.push(p));
  Object.keys(tab).forEach(k=>{ if(!goneP.has(pk(L,k))) get(k); });
  return [...m.values()].map(s=>{ const t=tab[s.name]||{}; s.photos.sort((a,b)=>b.when.localeCompare(a.when));
    s.grade=t.grade||""; s.feats=t.feats||[]; s.memo=t.memo||"";
    s.address=t.address||(s.photos.find(p=>p.address)||{}).address||""; s.map=t.map||(s.photos.find(p=>p.map)||{}).map||"";
    s.last=[s.photos[0]&&s.photos[0].when,t.updated].filter(Boolean).sort().pop()||"";
    s.pending=s.photos.filter(p=>p.pending).length;
    const zc={}; s.photos.forEach(p=>{ if(p.zone) zc[p.zone]=(zc[p.zone]||0)+1; }); s.zc=zc;
    s.thumbs=s.photos.map(tOf).filter(Boolean).slice(0,3); return s; }).sort((a,b)=>b.last.localeCompare(a.last));
}
function render(){
  const all=stores(false), cnt=k=>all.filter(s=>s.grade===k).length;
  $("filters").innerHTML=[["all",`전체 ${all.length}`,""],["A","입점 추천 A",""],["B","검토 중 B","b"],["C","보류 C","cc"]].map(([k,t,c])=>`<button class="f ${c}${filter===k?" on":""}" type="button" data-f="${k}" aria-pressed="${filter===k}">${t}${k!=="all"&&cnt(k)?` ${cnt(k)}`:""}</button>`).join("");
  const q=$("q").value.trim().toLowerCase();
  const list=all.filter(s=>(filter==="all"||s.grade===filter)&&(!q||(s.name+" "+s.address+" "+s.feats.join(" ")+" "+s.memo+" "+s.photos.map(p=>p.note).join(" ")).toLowerCase().includes(q)));
  if(!all.length&&archLoading){ $("out").innerHTML=SKEL; return; }
  if(!list.length){ $("out").innerHTML=all.length?`<p class="empty">조건에 맞는 매장이 없어요</p>`:`<div class="empty"><p style="margin:0 0 14px">아직 올린 매장이 없어요</p><button class="save" type="button" id="gocam" style="flex:none;padding:0 22px;min-height:42px">촬영하기</button></div>`; return; }
  $("out").innerHTML=list.map(s=>{ const g=gradeOf(s.grade);
    const zl=ZONES.filter(z=>s.zc[z]).map(z=>`${ZSHORT[z]} ${s.zc[z]}`).join(" · ");
    const right=[district(s.address),s.last?rel(s.last):""].filter(Boolean).join(" · ");
    return wrapCard(s,`<button class="pc" type="button" data-store="${esc(s.name)}"><div class="ph">${g?`<span class="gb g${g[0]}">${g[2]}</span>`:`<span class="gb g0">기록 전</span>`}<h3>${esc(s.name)}</h3><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--mute);flex:none" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></div>
      <div class="pl">${esc(zl||"사진 없음")}${right?` <span>· ${esc(right)}</span>`:""}</div>
      ${s.thumbs.length?`<div class="thumbs">${s.thumbs.map(t=>`<i style="background-image:url('${t}')"></i>`).join("")}</div>`:""}
      ${s.feats.length?`<div class="hts">${s.feats.slice(0,4).map(f=>`<span>#${esc(f.replace(/\s|있음/g,""))}</span>`).join("")}</div>`:""}
      <div class="pf">${s.pending?`<span class="wait">업로드 대기 ${s.pending}</span>`:`<span><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z"/><path d="M9 13.5l2 2 4-4"/></svg>업로드 완료</span>`}<span>사진 ${s.photos.length}장</span></div></button>`); }).join("");
  if(enterWs){ enterWs=false; stagger($("out")); }
}
$("filters").onclick=e=>{ const b=e.target.closest("[data-f]"); if(!b) return; filter=b.dataset.f; render(); };
$("searchbtn").onclick=()=>{ $("searchbox").classList.toggle("hide"); if(!$("searchbox").classList.contains("hide")) $("q").focus(); };
$("q").oninput=render;
$("reload").onclick=()=>{ thumbs={}; load(); };
$("out").onclick=e=>{ if(e.target.id==="gocam"){ show("cam"); return; } if(cardTap(e,false)) return; const c=e.target.closest("[data-store]"); if(c) openStore(c.dataset.store); };

/* store: survey record */
function openStore(name){
  const s=stores().find(x=>x.name===name); if(!s) return;
  sv={name,idx:0,grade:s.grade,feats:new Set(s.feats),memo:s.memo,dirty:false,lens:isL()}; selPh.on=false; selPh.set.clear(); drawSelPh();
  $("v-store").classList.toggle("lensmode",isL());
  $("s-title").textContent=isL()?"현장 기록":"답사 기록 시트"; $("s-brand").textContent=isL()?"렌즈 보관함":"답사 보관함"; $("s-plabel").textContent=isL()?"장소":"매장";
  $("s-memo").placeholder=isL()?"작업 내용, 특이 사항, 다음 할 일":"입점 매대, 취급 브랜드, 점주 반응";
  $("s-memo").value=s.memo; autosize(); $("s-partial").textContent="";
  show("store"); drawStore(); document.querySelector("#v-store .sbody").scrollTop=0;
  anim(document.querySelector("#v-store .sheet"),[{transform:"translateY(70px)",opacity:.3},{transform:"none",opacity:1}],{duration:340,easing:SPR});
  anim($("shot"),[{opacity:.4,transform:"scale(1.03)"},{opacity:1,transform:"none"}],{duration:300,easing:EO});
}
let blobUrls=[],ptFor="",ptT=0,ptChain=Promise.resolve();
/* 렌즈 보관함: 사진마다 제목. 시트 '사진' 탭 N열에 저장, 아직 안 올라간 사진은 올릴 때 같이 기록 */
function saveTitle(id,v){
  v=v.trim().slice(0,100);
  const job=async()=>{
    const q=queue.find(b=>b.mode==="lens"&&b.shots.some(s=>s.id===id));
    if(q){ q.shots.find(s=>s.id===id).note=v; await persist(q); return; }
    const x=lensRows.find(r=>r.id===id); if(!x||(x.note||"")===v) return;
    if(!(x.r>0)){ const ids=vals(await call("Google Sheets","get_values",{spreadsheetId:cfg.lensSheet,range:`${LT}!A2:A`},true)).map(c=>c[0]); const i=ids.indexOf(id); if(i<0) throw {code:"http",message:"시트에서 이 사진을 찾지 못했어요"}; x.r=i+2; }
    await call("Google Sheets","update_values",{spreadsheetId:cfg.lensSheet,range:`${LT}!N${x.r}`,values:[[safe(v)]]}); x.note=v; };
  const st=$("s-ptst"), mine=()=>ptFor===id;
  if(mine()){ st.classList.remove("err"); st.textContent="저장 중…"; }
  ptChain=ptChain.then(job).then(()=>{ if(mine()){ st.textContent="저장됨"; } const g=document.querySelector(`#s-photos [data-pid="${CSS.escape(id)}"] i`); if(g) g.textContent=v; $("cap").classList.toggle("hide",!v); $("cap").textContent=v; },
    e=>{ if(mine()){ st.textContent="저장 안 됨 · "+why(e); st.classList.add("err"); } });
  return ptChain;
}
$("s-ptitle").oninput=()=>{ const id=$("s-ptitle").dataset.pid; if(!id) return; clearTimeout(ptT); $("s-ptst").classList.remove("err"); $("s-ptst").textContent="";
  ptT=setTimeout(()=>saveTitle(id,$("s-ptitle").value),900); };
$("s-ptitle").onblur=()=>{ const id=$("s-ptitle").dataset.pid; if(!id) return; clearTimeout(ptT); saveTitle(id,$("s-ptitle").value); };
$("s-ptitle").onkeydown=e=>{ if(e.key==="Enter"){ e.preventDefault(); $("s-ptitle").blur(); } };
function drawStore(){
  if(!sv) return;
  const s=stores().find(x=>x.name===sv.name)||{name:sv.name,photos:[],address:"",map:""};
  const ps=s.photos; if(sv.idx>=ps.length) sv.idx=Math.max(0,ps.length-1);
  const p=ps[sv.idx], has=!!p;
  blobUrls.forEach(u=>URL.revokeObjectURL(u)); blobUrls=[];
  const src=x=>{ if(full[x.id]) return full[x.id]; if(x.pending&&x.blob){ const u=URL.createObjectURL(x.blob); blobUrls.push(u); return u; } return tOf(x); };
  $("shotimg").classList.toggle("hide",!has); if(has){ $("shotimg").src=src(p)||""; $("shotimg").alt=`${p.zone||"사진"} 사진`; }
  $("nophoto").classList.toggle("hide",has);
  $("zbadge").classList.toggle("hide",!has||!p.zone); if(has) $("zbadge").textContent=p.zone+(p.pending?" · 업로드 대기":"");
  $("cnt").classList.toggle("hide",!has); $("cnt").textContent=`${sv.idx+1}/${ps.length}`; $("s-expand").classList.toggle("hide",!has);
  $("cap").classList.toggle("hide",!(has&&p.note)); if(has) $("cap").textContent=p.note||"";
  $("prev").classList.toggle("hide",ps.length<2); $("next").classList.toggle("hide",ps.length<2);
  $("s-pname").textContent=s.name;
  const map=httpsOnly(s.map); $("s-map").classList.toggle("hide",!map); if(map) $("s-map").href=map;
  $("s-grade").innerHTML=GRADES.map(([k,t])=>`<button type="button" class="${sv.grade===k?"on":""}" data-g="${k}" aria-pressed="${sv.grade===k}">${t}</button>`).join("");
  const feats=[...new Set([...BASE_FEAT,...customFeat,...sv.feats])];
  $("s-feat").innerHTML=feats.map(f=>`<button class="c ft${sv.feats.has(f)?" on":""}" type="button" data-f="${esc(f)}" aria-pressed="${sv.feats.has(f)}">${esc(f)}</button>`).join("")+`<button class="c add" type="button" id="s-newfeat">+ 추가</button>`;
  $("s-pcount").textContent=`사진 ${ps.length}장`;
  $("s-photos").classList.toggle("selecting",selPh.on);
  $("s-photos").innerHTML=ps.map((x,i)=>{ const t=x.pending?"":tOf(x), ck=selPh.set.has(x.id); return `<button type="button" class="${i===sv.idx&&!selPh.on?"on":""}${ck?" ck":""}${x.pending?" pend":""}" data-i="${i}" data-pid="${esc(x.id)}" aria-pressed="${selPh.on?ck:i===sv.idx}" aria-label="${esc(x.zone||"")} 사진 ${i+1}${x.pending?" 업로드 대기":""}" style="${t?`background-image:url('${t}')`:""}">${x.pending?`<u>대기</u>`:""}<i>${esc(sv.lens?(x.note||""):(ZSHORT[x.zone]||""))}</i><b class="ckm" aria-hidden="true">${CHECK}</b></button>`; }).join("");
  ps.forEach((x,i)=>{ if(x.pending&&x.blob){ const b=$("s-photos").children[i]; if(b){ const u=URL.createObjectURL(x.blob); blobUrls.push(u); b.style.backgroundImage=`url('${u}')`; } } });
  if(sv.lens){ const ti=$("s-ptitle"); ti.disabled=!has; ti.dataset.pid=has?p.id:""; $("s-ptlabel").textContent=has?`사진 제목 · ${sv.idx+1}/${ps.length}`:"사진 제목";
    if(document.activeElement!==ti) ti.value=has?(p.note||""):""; if(ptFor!==(has?p.id:"")){ ptFor=has?p.id:""; $("s-ptst").textContent=""; $("s-ptst").classList.remove("err"); } }
  $("s-save").disabled=!sv.dirty;
  if(has&&!p.pending&&p.fileId&&!full[p.id]) fetchFull(p);
}
const inflight={};
async function fetchFull(p){
  if(!mcp) return; if(inflight[p.id]) return inflight[p.id]; let done; inflight[p.id]=new Promise(r=>done=r);
  try{ const r=await call("Google Drive","download_file_content",{fileId:p.fileId},true);
    let src=""; for(const b of(r&&r.content)||[]){ if(b.type==="image"&&b.data){src=`data:${b.mimeType||"image/jpeg"};base64,${b.data}`;break;} if(b.type==="resource"&&b.resource&&b.resource.blob){src=`data:${b.resource.mimeType||"image/jpeg"};base64,${b.resource.blob}`;break;} }
    if(src&&/^data:image\/(jpeg|png|webp);base64,/.test(src)){ full[p.id]=src; if(sv) drawStore(); }
  }catch(e){} finally{ delete inflight[p.id]; done(); }
}
function step(d){ if(!sv) return; const n=photosOf(sv.name).length; if(n<2) return; sv.idx=(sv.idx+d+n)%n; drawStore(); }
$("prev").onclick=()=>step(-1); $("next").onclick=()=>step(1);
let tx=null; $("shot").addEventListener("touchstart",e=>{tx=e.touches[0].clientX},{passive:true});
$("shot").addEventListener("touchend",e=>{ if(tx==null) return; const dx=e.changedTouches[0].clientX-tx; tx=null; if(Math.abs(dx)>40) step(dx<0?1:-1); });
$("s-photos").onclick=e=>{ const b=e.target.closest("[data-i]"); if(!b) return; if(Date.now()-lpAt<450) return;
  if(selPh.on){ togglePh(b); return; }
  const n=+b.dataset.i; if(n===sv.idx){ openViewer(n,b); return; } sv.idx=n; drawStore(); };
$("s-expand").onclick=e=>{ e.stopPropagation(); if(sv) openViewer(sv.idx,$("shotimg")); };
$("shot").addEventListener("click",e=>{ if(e.target.closest(".nav,.expand")||!sv||$("shotimg").classList.contains("hide")) return; openViewer(sv.idx,$("shotimg")); });
function dirty(){ sv.dirty=true; $("s-save").disabled=false; }
$("s-grade").onclick=e=>{ const b=e.target.closest("[data-g]"); if(!b||!sv) return; const o=pillFrom($("s-grade")); sv.grade=sv.grade===b.dataset.g?"":b.dataset.g; dirty(); drawStore(); slidePill($("s-grade"),o); };
$("s-feat").onclick=e=>{
  const b=e.target.closest("button"); if(!b||!sv) return;
  if(b.id==="s-newfeat"){ b.outerHTML=`<input class="fld" id="s-featin" placeholder="공간 특징" style="width:150px;min-height:30px;padding:4px 12px;border-radius:999px">`; const i=$("s-featin"); i.focus();
    i.onkeydown=ev=>{ if(ev.key==="Enter"){ev.preventDefault();const v=i.value.trim().slice(0,20); if(v){customFeat=[...new Set([...customFeat,v])];ls.set("fl.feat",customFeat);sv.feats.add(v);dirty();} drawStore();} if(ev.key==="Escape") drawStore(); };
    i.onblur=()=>setTimeout(drawStore,150); return; }
  const f=b.dataset.f; sv.feats.has(f)?sv.feats.delete(f):sv.feats.add(f); dirty(); drawStore();
};
function autosize(){ const t=$("s-memo"); t.style.height="auto"; t.style.height=Math.min(200,t.scrollHeight)+"px"; }
$("s-memo").addEventListener("input",()=>{ if(sv){ sv.memo=$("s-memo").value; dirty(); } autosize(); });
/* 저장 안 한 기록이 있으면 나가기 전에 저장 (음성 메모를 말하고 바로 나가도 남도록) */
async function leaveStore(){ if(!sv) return false; await stopMic();
  if(sv&&sv.dirty&&!sv.warned){ await $("s-save").onclick(); if(sv&&sv.dirty){ sv.warned=true; toast("기록을 저장하지 못했어요. 한 번 더 누르면 저장하지 않고 나가요.",true); return false; } }
  return !!sv; }
$("s-close").onclick=async()=>{ if(!await leaveStore()) return; sv=null; blobUrls.forEach(u=>URL.revokeObjectURL(u)); blobUrls=[]; show(isL()?"larch":"arch"); };
$("s-more").onclick=$("addphoto").onclick=async()=>{ if(!await leaveStore()) return; const s=stores().find(x=>x.name===sv.name); if(s.name!==NOPLACE) setCur({name:s.name,address:s.address,map:s.map}); sv=null; show(isL()?"lens":"cam"); };
$("s-save").onclick=async()=>{
  if(!sv) return; if(!mcp){ toast(why({code:"not_granted"}),true); return; }
  await stopMic();
  const s=stores().find(x=>x.name===sv.name)||{address:"",map:""};
  $("s-save").disabled=true; $("s-save").innerHTML=SPIN+"저장 중";
  if(sv.lens){
    const row=[safe(sv.name),safe(s.address||""),safe(regionOf(s.address)),s.map||"",safe(sv.memo.trim()),stamp(new Date()),who()];
    try{
      const names=vals(await call("Google Sheets","get_values",{spreadsheetId:cfg.lensSheet,range:`${LPT}!A2:A`},true)).map(c=>c[0]);
      const i=names.indexOf(sv.name);
      if(i>=0) await call("Google Sheets","update_values",{spreadsheetId:cfg.lensSheet,range:`${LPT}!A${i+2}:G${i+2}`,values:[row]});
      else await call("Google Sheets","append_values",{spreadsheetId:cfg.lensSheet,range:`${LPT}!A1`,values:[row]});
      lensTab[sv.name]={name:sv.name,address:s.address||"",map:s.map||"",memo:sv.memo.trim(),updated:row[5],r:i>=0?i+2:0};
      sv.dirty=false; saved(); renderLens();
    }catch(e){ toast(why(e),true); sv.dirty=true; }
    finally{ if(!savedOn) $("s-save").textContent="기록 저장하기"; if(sv) $("s-save").disabled=!sv.dirty; }
    return;
  }
  const row=[safe(sv.name),safe(s.address||""),safe(regionOf(s.address)),s.map||"",sv.grade,safe([...sv.feats].join(", ")),safe(sv.memo.trim()),stamp(new Date()),who()];
  try{
    const names=vals(await call("Google Sheets","get_values",{spreadsheetId:cfg.sheet,range:`${ST}!A2:A`},true)).map(c=>c[0]);
    const i=names.indexOf(sv.name);
    if(i>=0) await call("Google Sheets","update_values",{spreadsheetId:cfg.sheet,range:`${ST}!A${i+2}:I${i+2}`,values:[row]});
    else await call("Google Sheets","append_values",{spreadsheetId:cfg.sheet,range:`${ST}!A1`,values:[row]});
    storeTab[sv.name]={name:sv.name,address:s.address||"",map:s.map||"",grade:sv.grade,feats:[...sv.feats],memo:sv.memo.trim(),updated:row[7],r:i>=0?i+2:0};
    sv.dirty=false; saved(); render();
  }catch(e){ toast(why(e),true); sv.dirty=true; }
  finally{ if(!savedOn) $("s-save").textContent="기록 저장하기"; if(sv) $("s-save").disabled=!sv.dirty; }
};
const SPIN=`<svg class="spin" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9"/></svg>`;
let savedOn=false;
function saved(){ const b=$("s-save"); savedOn=true; b.classList.add("ok");
  b.innerHTML=`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path class="ckd" d="M5 12.5l4.5 4.5L19 7.5"/></svg>저장됨`;
  clearTimeout(b._t); b._t=setTimeout(()=>{ savedOn=false; b.classList.remove("ok"); b.textContent="기록 저장하기"; },1300); }

/* 음성 메모가 들어갈 곳: 사진 메모 또는 매장 현장 메모 */
const joinSp=(a,b)=>{ a=a||""; b=(b||"").trim(); return !b?a:!a?b:/\s$/.test(a)?a+b:a+" "+b; };
function noteTarget(){ const id=sel, d=()=>drafts.find(x=>x.id===id);
  return { btn:"n-mic", get:()=>(d()||{}).note||"",
    alive:()=>!!d()&&editing&&sel===id&&!$("v-cam").classList.contains("hide"),
    show:v=>{ if(sel===id&&editing) $("n-text").value=v; },
    set:v=>{ const x=d(); if(!x) return; x.note=v.slice(0,500); saveDraft(x); if(sel===id&&editing) $("n-text").value=x.note;
      const u=$("strip").querySelector(".on"); if(u&&!!x.note!==!!u.querySelector("u")) drawCam(); } }; }
function storeTarget(){ const s0=sv;
  return { btn:"s-mic", get:()=>sv===s0?sv.memo:"",
    alive:()=>!!s0&&sv===s0&&!$("v-store").classList.contains("hide"),
    show:v=>{ if(sv===s0){ $("s-memo").value=v; autosize(); } },
    set:v=>{ if(sv!==s0) return; sv.memo=v.slice(0,5000); $("s-memo").value=sv.memo; dirty(); autosize(); } }; }
function micBtns(t){ for(const id of["n-mic","s-mic"]){ const on=!!t&&t.btn===id; $(id).classList.toggle("on",on); $(id).setAttribute("aria-label",on?"음성 메모 멈추기":"음성 메모"); } }
function micGuard(){ const t=micNow(); if(t&&!t.alive()) stopMic(); }
$("n-mic").onclick=()=>{ if(micNow()){ stopMic(); return; } if(sel&&editing) startMic(noteTarget()); };
$("s-mic").onclick=()=>{ if(micNow()){ stopMic(); return; } if(sv) startMic(storeTarget()); };

/* lens operations */
function drawLens(){
  const ds=lensDrafts(), up=cur?lensRows.filter(r=>r.name===cur.name).length:0;
  $("lcurname").textContent=cur?cur.name:"장소를 정해 주세요";
  $("lcursub").textContent=cur?[cur.address,ds.length?`올리기 전 ${ds.length}장`:"",up?`올라간 사진 ${up}장`:""].filter(Boolean).join(" · ")||"렌즈 오퍼레이션 진행 중":""; $("lcursub").classList.toggle("hide",!cur);
  $("lplacecard").classList.toggle("none",!cur);
  const last=ds[ds.length-1];
  $("lvf").style.backgroundImage=last?`url("${last.url}")`:"";
  $("lalbum").innerHTML=last&&okThumb(last.thumb)?`<img src="${last.thumb}" alt="">`:ALBUM;
  $("lstrip").classList.toggle("hide",!ds.length); $("lvfw").classList.toggle("has-strip",!!ds.length);
  $("lstrip").innerHTML=ds.map((d,i)=>`<div class="lt"><img src="${okThumb(d.thumb)||d.url}" alt="사진 ${i+1}"><button type="button" data-lx="${esc(d.id)}" aria-label="사진 ${i+1} 지우기"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`).join("");
  $("lupload").disabled=!ds.length; $("luptext").textContent=ds.length?`올리기 ${ds.length}`:"올리기";
  const ls2=$("lstrip"); ls2.scrollLeft=ls2.scrollWidth;
}
async function addLens(files){
  if(!files||!files.length) return; const fresh=[];
  if(!cur){ toast("먼저 장소를 정해 주세요.",true); openPicker(); return; }
  for(const f of[...files]){ if(f.type&&!f.type.startsWith("image/")) continue;
    try{ const img=await loadImg(f),gps=readGps(await f.slice(0,262144).arrayBuffer())||posNow();
      const blob=await origOf(f,img);
      const d={id:uid("L"),mode:"lens",when:stampS(new Date()),place:{...cur},gps,thumb:thumbOf(img),blob,url:URL.createObjectURL(blob)};
      img.src=""; drafts.push(d); await saveDraft(d); fresh.push(d.id);
    }catch(e){ toast(e.message,true); } }
  drawLens(); flyNew(fresh,true);
}
$("lvf").onclick=$("lshutter").onclick=()=>{ if(!cur){ openPicker(); return; } ls.set("fl.capAt",Date.now()); $("lcam").click(); };
$("lalbum").onclick=()=>{ if(!cur){ openPicker(); return; } $("lpick").click(); };
$("lplacecard").onclick=()=>openPicker();
$("lcam").onchange=e=>{ ls.set("fl.capAt",0); const f=[...e.target.files]; e.target.value=""; addLens(f); };
$("lpick").onchange=e=>{ const f=[...e.target.files]; e.target.value=""; addLens(f); };
$("lstrip").onclick=async e=>{ const b=e.target.closest("[data-lx]"); if(!b) return; await collapseX(b.closest(".lt")); const i=drafts.findIndex(x=>x.id===b.dataset.lx); if(i>=0){ URL.revokeObjectURL(drafts[i].url); await unsaveDraft(drafts[i].id,true); drafts.splice(i,1); } drawLens(); };
$("lupload").onclick=async()=>{
  const ds=lensDrafts(); if(!ds.length) return;
  if(!cur){ openPicker(); return; }
  await sendOff(document.querySelector("#fs:not(.hide) #fs-strip")||$("lstrip"),document.querySelector("#v-lens .qchip"));
  const b={id:uid("B"),mode:"lens",when:stamp(new Date()),place:{...cur},storeOk:false,shots:ds.map(d=>({id:d.id,when:d.when,gps:d.gps,thumb:d.thumb,blob:d.blob})),ids:[],links:[],tried:false,err:"",hold:false};
  queue.push(b); await persist(b);
  for(const d of ds){ URL.revokeObjectURL(d.url); await unsaveDraft(d.id); }
  drafts=drafts.filter(d=>!ds.includes(d));
  drawLens(); drawQueue(); renderLens();
  toast(`${b.place.name} 사진 ${b.shots.length}장 올리는 중`); pump();
};
async function loadLens(){
  if(!mcp) return; lensLoading=true;
  try{
    const [v,pv]=await Promise.all([
      call("Google Sheets","get_values",{spreadsheetId:cfg.lensSheet,range:`${LT}!A2:N`},true).then(vals),
      call("Google Sheets","get_values",{spreadsheetId:cfg.lensSheet,range:`${LPT}!A2:G`},true).then(vals).catch(()=>[])]);
    lensRows=v.map((c,i)=>({id:c[0]||"",when:c[1]||"",batch:c[2]||"",link:httpsOnly(c[5]),fileId:c[6]||"",name:c[9]||NOPLACE,address:c[10]||"",region:c[11]||"",map:httpsOnly(c[12]),note:c[13]||"",r:i+2})).filter(x=>x.id).reverse();
    lensTab={}; pv.forEach((c,i)=>{ if(c[0]) lensTab[c[0]]={name:c[0],address:c[1]||"",region:c[2]||"",map:httpsOnly(c[3]),memo:c[4]||"",updated:c[5]||"",r:i+2}; });
    if(sv&&isL()) drawStore();
    lensLoadedAt=Date.now(); lensErr=""; renderLens(); drawHome(); loadLensThumbs();
  }catch(e){ lensErr=why(e); } finally{ lensLoading=false; renderLens(); }
}
async function loadLensThumbs(){
  const need=lensRows.filter(x=>x.r>0&&!(x.id in thumbs)); if(!need.length) return;
  const rs=need.map(x=>x.r),lo=Math.min(...rs),hi=Math.max(...rs);
  for(let a=lo;a<=hi;a+=40){ const b=Math.min(hi,a+39);
    try{ const [r,r2]=await Promise.all([call("Google Sheets","get_values",{spreadsheetId:cfg.lensSheet,range:`${LT}!A${a}:A${b}`},true),call("Google Sheets","get_values",{spreadsheetId:cfg.lensSheet,range:`${LT}!H${a}:H${b}`},true)]);
      const iv=vals(r),tv=vals(r2); iv.forEach((c,i)=>{ if(c[0]) thumbs[c[0]]=okThumb((tv[i]||[])[0]); }); renderLens();
    }catch(e){ break; } }
}
const DOW=["일","월","화","수","목","금","토"];
function renderLens(){
  const all=stores(true);
  if(!all.length&&lensLoading&&!lensErr){ $("lout").innerHTML=SKEL; return; }
  if(!all.length){ $("lout").innerHTML=lensErr?`<p class="empty">${esc(lensErr)}</p>`:`<div class="empty"><p style="margin:0 0 14px">아직 올린 사진이 없어요</p><button class="save" type="button" id="golens" style="flex:none;padding:0 22px;min-height:42px">촬영하기</button></div>`; return; }
  const q=($("lq").value||"").trim().toLowerCase();
  const list=all.filter(s=>!q||(s.name+" "+s.address+" "+s.memo).toLowerCase().includes(q));
  if(!list.length){ $("lout").innerHTML=`<p class="empty">찾는 장소가 없어요</p>`; return; }
  $("lout").innerHTML=list.map(s=>{ const right=[district(s.address),s.last?rel(s.last):""].filter(Boolean).join(" · ");
    return wrapCard(s,`<button class="pc" type="button" data-lstore="${esc(s.name)}"><div class="ph">${s.memo?`<span class="gb gA">기록 있음</span>`:`<span class="gb g0">기록 전</span>`}<h3>${esc(s.name)}</h3><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--mute);flex:none" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></div>
      <div class="pl">${esc(s.memo?s.memo.replace(/\s+/g," ").slice(0,48):"메모 없음")}${right?` <span>· ${esc(right)}</span>`:""}</div>
      ${s.thumbs.length?`<div class="thumbs">${s.thumbs.map(t=>`<i style="background-image:url('${t}')"></i>`).join("")}</div>`:""}
      <div class="pf">${s.pending?`<span class="wait">업로드 대기 ${s.pending}</span>`:`<span><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z"/><path d="M9 13.5l2 2 4-4"/></svg>업로드 완료</span>`}<span>사진 ${s.photos.length}장</span></div></button>`); }).join("");
  if(enterLens){ enterLens=false; stagger($("lout")); }
}
$("lout").onclick=e=>{ if(e.target.id==="golens"){ show("lens"); return; } if(cardTap(e,true)) return; const c=e.target.closest("[data-lstore]"); if(c) openStore(c.dataset.lstore); };
$("lq").oninput=renderLens;
$("lsearchbtn").onclick=()=>{ $("lsearchbox").classList.toggle("hide"); if(!$("lsearchbox").classList.contains("hide")) $("lq").focus(); };
$("lreload").onclick=()=>loadLens();
/* 전체 화면 사진 보기: 두 손가락 확대, 좌우로 넘기기, 삭제 */
const fv={list:[],i:0,s:1,x:0,y:0,pts:new Map(),start:null,lastTap:0};
function openViewer(i,src){ if(!sv) return; fv.list=photosOf(sv.name); if(!fv.list.length) return; fv.i=Math.max(0,Math.min(i,fv.list.length-1)); $("fv").classList.remove("hide"); drawViewer(); fvFlip(src,1); }
const fvSrc=()=>{ const g=document.querySelector(`#s-photos [data-i="${fv.i}"]`); return shown(g)?g:(sv&&sv.idx===fv.i&&shown($("shotimg"))?$("shotimg"):null); };
function fvFlip(src,dir){ return new Promise(res=>{
  const img=$("fv-img"), box=$("fv"), parts=document.querySelectorAll("#fv .fvtop,#fv .fvbot");
  if(RM()||!src||!shown(src)||img.classList.contains("hide")){ if(dir<0) anim(box,[{opacity:1},{opacity:0}],{duration:160,easing:"linear"}); setTimeout(res,dir<0&&!RM()?150:0); return; }
  const go=()=>{ const f=img.getBoundingClientRect(), r=src.getBoundingClientRect(); if(!f.width||!r.width){ res(); return; }
    const k=Math.max(r.width/f.width,r.height/f.height), ix=Math.max(0,(f.width-r.width/k)/2), iy=Math.max(0,(f.height-r.height/k)/2);
    const small={transform:`translate(${r.left+r.width/2-(f.left+f.width/2)}px,${r.top+r.height/2-(f.top+f.height/2)}px) scale(${k})`,clipPath:`inset(${iy}px ${ix}px round ${8/k}px)`};
    const big={transform:img.style.transform||"none",clipPath:"inset(0px 0px round 0px)"};
    const bg0="rgba(13,13,14,0)", bg1=box.style.backgroundColor||"rgba(13,13,14,1)";
    const a=img.animate(dir>0?[small,big]:[big,small],{duration:dir>0?300:220,easing:dir>0?EO:EI,fill:"forwards"});
    box.animate(dir>0?[{backgroundColor:bg0},{backgroundColor:bg1}]:[{backgroundColor:bg1},{backgroundColor:bg0}],{duration:dir>0?260:200,easing:"linear",fill:"forwards"});
    parts.forEach(el=>el.animate(dir>0?[{opacity:0},{opacity:1}]:[{opacity:1},{opacity:0}],{duration:dir>0?200:110,delay:dir>0?140:0,easing:"linear",fill:"both"}));
    a.onfinish=()=>{ if(dir>0) fvClean(); res(); }; };
  if(img.complete&&img.naturalWidth) go(); else { img.addEventListener("load",go,{once:true}); setTimeout(()=>{ if(!img.naturalWidth) res(); },500); }
}); }
function fvClean(){ [$("fv-img"),$("fv"),...document.querySelectorAll("#fv .fvtop,#fv .fvbot")].forEach(el=>el.getAnimations&&el.getAnimations().forEach(a=>a.cancel())); }
async function closeViewer(animate){ if($("fv").classList.contains("hide")) return; if(animate) await fvFlip(fvSrc(),-1);
  $("fv").classList.add("hide"); fvClean(); $("fv").style.backgroundColor=""; fvRevoke(); $("fv-img").removeAttribute("src"); fv.v=null; fvReset(); }
let fvUrl=""; function fvRevoke(){ if(fvUrl){ URL.revokeObjectURL(fvUrl); fvUrl=""; } }
function fvApply(){ $("fv-img").style.transform=`translate(${fv.x}px,${fv.y}px) scale(${fv.s})`; }
function fvReset(){ fv.s=1; fv.x=0; fv.y=0; fvApply(); }
function drawViewer(){
  const p=fv.list[fv.i]; if(!p){ closeViewer(); return; }
  fvReset(); fvRevoke();
  $("fv-title").textContent=[p.zone,rel(p.when)].filter(Boolean).join(" · ");
  $("fv-cnt").textContent=`${fv.i+1}/${fv.list.length}`;
  $("fv-note").textContent=p.note||""; $("fv-note").classList.toggle("hide",!p.note);
  $("fv-link").classList.toggle("hide",!p.link); if(p.link) $("fv-link").href=p.link;
  const del=$("fv-del"); del.classList.toggle("hide",!!p.pending);
  let src=full[p.id]||"";
  if(!src&&p.pending&&p.blob){ fvUrl=URL.createObjectURL(p.blob); src=fvUrl; }
  const low=tOf(p);
  $("fv-img").src=src||low||""; $("fv-img").classList.toggle("hide",!(src||low));
  $("fv-msg").textContent=src?"":"원본 불러오는 중…";
  $("fv-prev").classList.toggle("hide",fv.i<=0); $("fv-next").classList.toggle("hide",fv.i>=fv.list.length-1);
  if(!src&&!p.pending&&p.fileId){ const id=p.id; fetchFull(p).then(()=>{ if(fv.list[fv.i]&&fv.list[fv.i].id===id&&full[id]&&!$("fv").classList.contains("hide")){ $("fv-img").src=full[id]; $("fv-img").classList.remove("hide"); $("fv-msg").textContent=""; } else if(fv.list[fv.i]&&fv.list[fv.i].id===id) $("fv-msg").textContent=low?"":"사진을 불러오지 못했어요"; }); }
}
function fvGo(d){ const n=fv.i+d; if(n<0||n>=fv.list.length){ fvReset(); return; } fv.i=n; if(sv){ sv.idx=n; drawStore(); } drawViewer(); }
$("fv-close").onclick=()=>closeViewer(true);
$("fv-prev").onclick=()=>fvGo(-1); $("fv-next").onclick=()=>fvGo(1);
{ const st=$("fv-stage");
  st.addEventListener("pointerdown",e=>{ if(e.target.closest("button")) return; st.setPointerCapture(e.pointerId); fv.pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
    fv.start={s:fv.s,x:fv.x,y:fv.y,pts:new Map(fv.pts),t:Date.now()}; });
  st.addEventListener("pointermove",e=>{ if(!fv.pts.has(e.pointerId)||!fv.start) return; fv.pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const a=[...fv.pts.values()], b=[...fv.start.pts.values()];
    if(a.length>=2&&b.length>=2){ const d=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y); fv.s=Math.max(1,Math.min(6,fv.start.s*d(a[0],a[1])/Math.max(10,d(b[0],b[1])))); if(fv.s===1){ fv.x=0; fv.y=0; } fvApply(); }
    else if(a.length===1&&b.length===1){ const dx=a[0].x-b[0].x, dy=a[0].y-b[0].y;
      if(fv.s>1){ fv.x=fv.start.x+dx; fv.y=fv.start.y+dy; fvApply(); return; }
      if(fv.v==null&&Math.hypot(dx,dy)>8) fv.v=Math.abs(dy)>Math.abs(dx)&&dy>0;
      if(fv.v){ const y=Math.max(0,dy), k=Math.max(.7,1-y/1100); $("fv-img").style.transform=`translate(0px,${y}px) scale(${k})`; $("fv").style.backgroundColor=`rgba(13,13,14,${Math.max(0,1-y/420)})`;
        document.querySelectorAll("#fv .fvtop,#fv .fvbot").forEach(el=>el.style.opacity=y>6?"0":""); }
      else { fv.x=dx; fvApply(); } } });
  const up=e=>{ if(!fv.pts.has(e.pointerId)) return; const startPts=fv.start?fv.start.pts:new Map(), b=startPts.get(e.pointerId), wasOne=startPts.size===1;
    fv.pts.delete(e.pointerId);
    if(wasOne&&b&&fv.s===1){ const dx=e.clientX-b.x, dy=e.clientY-b.y;
      if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)){ fvGo(dx<0?1:-1); fv.start=null; return; }
      const vert=fv.v; fv.v=null;
      if(vert&&dy>110){ fv.start=null; closeViewer(true).then(()=>document.querySelectorAll("#fv .fvtop,#fv .fvbot").forEach(el=>el.style.opacity="")); return; }
      if(vert){ const img=$("fv-img"), from=img.style.transform; fvReset(); anim(img,[{transform:from},{transform:"none"}],{duration:260,easing:SPR}); $("fv").style.backgroundColor=""; document.querySelectorAll("#fv .fvtop,#fv .fvbot").forEach(el=>el.style.opacity=""); fv.start=null; return; }
      if(Math.abs(dx)>4){ const img=$("fv-img"), from=img.style.transform; fvReset(); anim(img,[{transform:from},{transform:"none"}],{duration:220,easing:ES}); } else fvReset(); }
    if(fv.s<1.05){ fvReset(); }
    fv.start=fv.pts.size?{s:fv.s,x:fv.x,y:fv.y,pts:new Map(fv.pts),t:Date.now()}:null; };
  st.addEventListener("pointerup",up); st.addEventListener("pointercancel",up);
  st.addEventListener("wheel",e=>{ e.preventDefault(); fv.s=Math.max(1,Math.min(6,fv.s*(e.deltaY<0?1.15:1/1.15))); if(fv.s===1){fv.x=0;fv.y=0;} fvApply(); },{passive:false});
}
/* 보관함에서 사진 지우기: 시트 줄을 비우고 드라이브 원본은 휴지통으로 */
$("fv-del").onclick=()=>{
  const p=fv.list[fv.i]; if(!p||p.pending||!sv) return;
  scheduleDelete({L:!!sv.lens,photos:[p],places:[],label:"사진 1장을 지웠어요"});
  fv.list=photosOf(sv.name); if(fv.i>=fv.list.length) fv.i=fv.list.length-1;
  if(!fv.list.length) closeViewer(); else drawViewer();
};


/* ---------- 보관함 삭제: 장소 통째 / 사진 여러 장, 5초 안에 되돌리기 ---------- */
const TRASH_I=`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>`;
const selP={on:false,L:false,set:new Set()}, selPh={on:false,set:new Set()};
let delJob=null, snackT=0, swipeAt=0, lpAt=0;
const wrapCard=(s,html)=>`<div class="swc${selP.on&&selP.set.has(s.name)?" ck":""}" data-sw="${esc(s.name)}"><button class="swdel" type="button" data-swdel="${esc(s.name)}" tabindex="-1" aria-label="${esc(s.name)} 삭제">${TRASH_I}<span>삭제</span></button>${html}<b class="ckm" aria-hidden="true">${CHECK}</b></div>`;
function refreshAll(){ render(); renderLens(); drawHome(); if(sv){ if(goneP.has(pk(sv.lens,sv.name))){ const L=sv.lens; sv=null; show(L?"larch":"arch"); } else drawStore(); } drawSelBar(); }
function hideSnack(){ const s=$("snack"); s.classList.remove("in"); setTimeout(()=>{ if(!s.classList.contains("in")) s.classList.add("hide"); },200); }
function snack(msg,undo){ const s=$("snack"); $("snack-t").textContent=msg; $("snack-u").classList.toggle("hide",!undo);
  s.classList.remove("hide"); void s.offsetWidth; s.classList.add("in"); clearTimeout(snackT); snackT=setTimeout(hideSnack,undo?5000:2200); }
function scheduleDelete(j){
  if(delJob) commitDelete();
  j.photos=(j.photos||[]).filter(p=>!p.pending); j.places=j.places||[];
  if(!j.photos.length&&!j.places.length) return;
  j.photos.forEach(p=>gone.add(p.id)); j.places.forEach(n=>goneP.add(pk(j.L,n)));
  delJob=j; j.timer=setTimeout(commitDelete,5200);
  if(navigator.vibrate) navigator.vibrate(12);
  refreshAll(); snack(j.label,true);
}
function unhide(j){ j.photos.forEach(p=>gone.delete(p.id)); j.places.forEach(n=>goneP.delete(pk(j.L,n))); }
$("snack-u").onclick=()=>{ const j=delJob; if(!j) return; clearTimeout(j.timer); delJob=null; unhide(j); refreshAll(); snack("되돌렸어요",false); };
async function commitDelete(){ const j=delJob; if(!j) return; delJob=null; clearTimeout(j.timer);
  try{ await doDelete(j); }catch(e){ unhide(j); refreshAll(); toast("지우지 못했어요. "+why(e),true); } }
async function clearRows(sheet,tab,last,width,keys){
  if(!keys.length) return;
  const want=new Set(keys), col=vals(await call("Google Sheets","get_values",{spreadsheetId:sheet,range:`${tab}!A2:A`},true)).map(c=>c[0]), rs=[];
  col.forEach((v,i)=>{ if(want.has(v)) rs.push(i+2); });
  for(let k=0;k<rs.length;){ const a=rs[k]; let b=a; while(k+1<rs.length&&rs[k+1]===b+1){ k++; b++; } k++;
    await call("Google Sheets","update_values",{spreadsheetId:sheet,range:`${tab}!A${a}:${last}${b}`,values:Array.from({length:b-a+1},()=>Array(width).fill(""))}); }
}
async function doDelete(j){
  if(!mcp) throw {code:"not_granted"};
  const L=j.L, sheet=L?cfg.lensSheet:cfg.sheet, arr=L?lensRows:rows;
  const byId=new Map(); j.photos.forEach(p=>byId.set(p.id,p)); arr.filter(x=>j.places.includes(x.name)).forEach(p=>byId.set(p.id,p));
  const all=[...byId.values()];
  await clearRows(sheet,L?LT:PT,L?"N":"N",L?14:14,all.map(p=>p.id));
  if(j.places.length) await clearRows(sheet,L?LPT:ST,L?"G":"I",L?7:9,j.places);
  for(let k=arr.length-1;k>=0;k--) if(byId.has(arr[k].id)) arr.splice(k,1);
  all.forEach(p=>{ delete thumbs[p.id]; delete full[p.id]; });
  if(j.places.length){ const tab=L?lensTab:storeTab, key=L?"lens":"ws";
    j.places.forEach(n=>delete tab[n]);
    placesBy[key]=placesBy[key].filter(p=>!j.places.includes(p.name)); ls.set(L?"fl.lplaces":"fl.places",placesBy[key]); if(mk()===key) localPlaces=placesBy[key]; }
  unhide(j); refreshAll();
  let fail=0; for(const p of all){ if(!p.fileId) continue; try{ await call("Google Drive","trash_file",{fileId:p.fileId}); }catch(e){ fail++; } }
  if(fail) toast(`앱에서는 지웠어요. 드라이브 원본 ${fail}장은 권한이 없어 남아 있어요.`,true);
}
window.addEventListener("pagehide",()=>commitDelete());
document.addEventListener("visibilitychange",()=>{ if(document.hidden) commitDelete(); });
function placeDelete(names,L){
  const busy=names.filter(n=>pending(L).some(p=>p.name===n));
  if(busy.length){ toast(`업로드 중인 사진이 있어서 '${busy[0]}' 장소는 올라간 뒤 지울 수 있어요.`,true); names=names.filter(n=>!busy.includes(n)); }
  if(!names.length) return;
  const n=names.reduce((a,nm)=>a+photosOf(nm,L).length,0);
  scheduleDelete({L,photos:[],places:names,label:names.length===1?`'${names[0]}' 장소와 사진 ${n}장을 지웠어요`:`장소 ${names.length}곳, 사진 ${n}장을 지웠어요`});
}
/* 장소 카드: 왼쪽으로 밀면 삭제 버튼, 길게 누르면 여러 개 선택 */
function cardTap(e,L){
  if(Date.now()-swipeAt<350||Date.now()-lpAt<450) return true;
  const del=e.target.closest("[data-swdel]"); if(del){ const nm=del.dataset.swdel; collapseY(del.closest(".swc")).then(()=>{ placeDelete([nm],L); if(!goneP.has(pk(L,nm))) (L?renderLens:render)(); }); return true; }
  const w=e.target.closest(".swc"); if(!w) return false;
  if(selP.on){ selP.set.has(w.dataset.sw)?selP.set.delete(w.dataset.sw):selP.set.add(w.dataset.sw); w.classList.toggle("ck",selP.set.has(w.dataset.sw)); drawSelBar(); return true; }
  if(w.classList.contains("open")){ w.classList.remove("open"); return true; }
  closeSwipes(); return false;
}
function closeSwipes(except){ document.querySelectorAll(".swc.open").forEach(x=>{ if(x!==except) x.classList.remove("open"); }); }
function setSelP(on,L,first){ selP.on=on; selP.L=!!L; selP.set.clear(); if(first) selP.set.add(first); closeSwipes();
  document.querySelectorAll(".sellist").forEach(x=>x.classList.toggle("selmode",on)); render(); renderLens(); drawSelBar(); }
function drawSelBar(){ const on=selP.on; $("selbar").classList.toggle("hide",!on); if(!on) return;
  const n=selP.set.size; $("sel-count").textContent=n?`${n}곳 선택`:"장소를 고르세요"; $("sel-del").disabled=!n;
  $("selbtn").textContent=$("lselbtn").textContent="취소"; }
$("sel-cancel").onclick=()=>{ setSelP(false); $("selbtn").textContent=$("lselbtn").textContent="선택"; };
$("sel-del").onclick=async()=>{ const names=[...selP.set], L=selP.L, box=$(L?"lout":"out");
  await Promise.all(names.map(n=>collapseY(box.querySelector(`.swc[data-sw="${CSS.escape(n)}"]`))));
  $("sel-cancel").click(); placeDelete(names,L); if(names.some(n=>!goneP.has(pk(L,n)))) (L?renderLens:render)(); };
$("selbtn").onclick=()=>{ if(selP.on) $("sel-cancel").click(); else setSelP(true,false); };
$("lselbtn").onclick=()=>{ if(selP.on) $("sel-cancel").click(); else setSelP(true,true); };
function swipeable(box,L){
  let st=null, lp=0;
  box.addEventListener("pointerdown",e=>{ const w=e.target.closest(".swc"); if(!w||e.target.closest(".swdel")||e.button>0) return;
    st={w,card:w.querySelector(".pc"),x:e.clientX,y:e.clientY,dx:0,drag:false,base:w.classList.contains("open")?-92:0,id:e.pointerId};
    clearTimeout(lp); if(!selP.on) lp=setTimeout(()=>{ if(st&&!st.drag){ lpAt=Date.now(); if(navigator.vibrate) navigator.vibrate(18); setSelP(true,L,w.dataset.sw); st=null; } },480); });
  box.addEventListener("pointermove",e=>{ if(!st||e.pointerId!==st.id) return; const dx=e.clientX-st.x, dy=e.clientY-st.y;
    if(!st.drag){ if(Math.abs(dx)>8||Math.abs(dy)>8) clearTimeout(lp);
      if(selP.on) return;
      if(Math.abs(dx)>10&&Math.abs(dx)>Math.abs(dy)*1.3){ st.drag=true; closeSwipes(st.w); st.w.classList.add("dragging"); try{ st.card.setPointerCapture(e.pointerId); }catch(_){} }
      else if(Math.abs(dy)>10){ st=null; return; } else return; }
    st.dx=dx; const x=Math.max(-128,Math.min(0,st.base+dx)); st.card.style.transform=`translateX(${x}px)`; });
  const end=()=>{ clearTimeout(lp); if(!st) return; const s=st; st=null; if(!s.drag) return;
    s.w.classList.remove("dragging"); s.card.style.transform=""; s.w.classList.toggle("open",s.base+s.dx<-46); swipeAt=Date.now(); };
  box.addEventListener("pointerup",end); box.addEventListener("pointercancel",end);
  box.addEventListener("contextmenu",e=>{ if(e.target.closest(".swc")) e.preventDefault(); });
}
swipeable($("out"),false); swipeable($("lout"),true);
/* 장소 안 사진: 선택해서 여러 장 지우기 */
function drawSelPh(){ const on=selPh.on; $("s-selfoot").classList.toggle("hide",!on); $("s-foot").classList.toggle("hide",on);
  $("s-sel").textContent=on?"취소":"선택"; const n=selPh.set.size; $("s-seldel").disabled=!n; $("s-seldel").textContent=n?`${n}장 삭제`:"사진을 고르세요";
  $("s-selshare").disabled=!n; $("s-selshare").querySelector("span").textContent=n?`${n}장 공유`:"공유"; }
/* 장소 사진 공유: 원본을 받아 둔 뒤 폰 공유 화면(Slack 등)으로 보냄. Slack은 한 번에 10장까지라 10장씩 나눔 */
const SHARE_MAX=10; let shareSt=null;
function shareText(s,ps,L){ const out=[`📍 ${s.name}`]; if(s.address) out.push(s.address); if(s.map) out.push(s.map);
  if(!L){ const g=(GRADES.find(([k])=>k===s.grade)||[])[1]; if(g) out.push(`입점 적합도: ${g}`); if(s.feats&&s.feats.length) out.push(`공간 특징: ${s.feats.join(", ")}`); }
  if(s.memo) out.push(`메모: ${s.memo}`);
  out.push("",`사진 ${ps.length}장`);
  ps.forEach((p,i)=>{ const t=L?(p.note||""):[p.zone,p.note].filter(Boolean).join(" · "); out.push(`${i+1}. ${t?t+" — ":""}${p.when}`); });
  return out.join("\n"); }
const fileName=n=>String(n).replace(/[^\p{L}\p{N} ._-]/gu,"").trim().replace(/\s+/g,"_").slice(0,40)||"photo";
function dataBlob(src){ const m=/^data:([^;]+);base64,(.*)$/.exec(src||""); if(!m) return null; const bin=atob(m[2]), u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i); return new Blob([u],{type:m[1]}); }
async function fileOf(p,i,name){ let blob=null;
  if(p.pending&&p.blob) blob=p.blob;
  else { if(!full[p.id]&&p.fileId) await fetchFull(p); blob=dataBlob(full[p.id]); }
  if(!blob||!blob.size) return null; const type=blob.type||"image/jpeg", ext=(type.split("/")[1]||"jpg").replace("jpeg","jpg");
  return new File([blob],`${fileName(name)}_${String(i+1).padStart(2,"0")}.${ext}`,{type}); }
async function openShare(ps){ if(!sv||!ps.length) return; const L=!!sv.lens;
  const s=stores(L).find(x=>x.name===sv.name)||{name:sv.name,address:"",map:"",memo:"",feats:[],grade:""};
  const st=shareSt={files:new Array(ps.length),state:ps.map(()=>0),done:0,next:0,ps,s};
  $("sh-text").value=shareText(s,ps,L); $("sh-title").textContent=`${s.name} · 사진 ${ps.length}장`;
  $("sh-strip").innerHTML=ps.map((p,i)=>`<span class="wait" data-k="${i}" style="${tOf(p)?`background-image:url('${tOf(p)}')`:""}"></span>`).join("");
  ps.forEach((p,i)=>{ if(p.pending&&p.blob){ const u=URL.createObjectURL(p.blob); blobUrls.push(u); const e=$("sh-strip").children[i]; if(e) e.style.backgroundImage=`url('${u}')`; } });
  $("ov-share").classList.remove("hide"); drawShare();
  let k=0; const worker=async()=>{ while(k<ps.length&&shareSt===st){ const i=k++; let f=null; try{ f=await fileOf(ps[i],i,s.name); }catch(e){} if(shareSt!==st) return;
    st.files[i]=f; st.state[i]=f?1:2; st.done++; const e=$("sh-strip").children[i]; if(e) e.className=f?"":"bad"; drawShare(); } };
  await Promise.all([worker(),worker(),worker()]); }
function drawShare(){ const st=shareSt; if(!st) return; const n=st.ps.length, ready=st.done===n, ok=st.files.filter(Boolean), bad=st.state.filter(x=>x===2).length;
  $("sh-stat").textContent=!ready?`원본 사진 받는 중 ${st.done}/${n}`:bad?`${ok.length}장 준비됨 · ${bad}장은 못 받아 빠짐`:`${ok.length}장 준비됨`;
  const go=$("sh-go"); go.disabled=!ready;
  if(!ready){ go.textContent="준비 중…"; return; }
  if(!ok.length){ go.textContent="글만 공유"; return; }
  if(ok.length<=SHARE_MAX){ go.textContent=st.next?"다시 공유":`공유하기 · ${ok.length}장`; return; }
  const a=st.next>=ok.length?0:st.next, b=Math.min(ok.length,a+SHARE_MAX);
  go.textContent=st.next>=ok.length?"처음부터 다시 공유":`${a+1}–${b}장 공유 (${Math.ceil(b/SHARE_MAX)}/${Math.ceil(ok.length/SHARE_MAX)})`; }
function closeShare(){ shareSt=null; $("ov-share").classList.add("hide"); }
$("sh-close").onclick=closeShare; $("ov-share").addEventListener("click",e=>{ if(e.target===$("ov-share")) closeShare(); });
$("sh-copy").onclick=async()=>{ try{ await navigator.clipboard.writeText($("sh-text").value); toast("글을 복사했어요"); }catch(e){ $("sh-text").select(); toast("글을 길게 눌러 복사해 주세요",true); } };
$("sh-go").onclick=async()=>{ const st=shareSt; if(!st||st.done<st.ps.length) return;
  const ok=st.files.filter(Boolean); if(st.next>=ok.length) st.next=0;
  const part=ok.slice(st.next,st.next+SHARE_MAX), txt=$("sh-text").value;
  const data=!part.length?{text:txt}:st.next===0?{files:part,text:txt}:{files:part,text:`📍 ${st.s.name} (${st.next+1}–${st.next+part.length}/${ok.length})`};
  const can=navigator.share&&(!data.files||(navigator.canShare&&navigator.canShare({files:data.files})));
  if(!can){ try{ await navigator.clipboard.writeText(txt); }catch(e){} toast("이 화면에서는 사진 공유를 못 해요. 폰에 설치한 앱에서 해 주세요. 글은 복사했어요",true); return; }
  try{ await navigator.share(data); if(part.length) st.next+=SHARE_MAX; drawShare(); if(st.next>=ok.length) toast("공유했어요"); }
  catch(e){ if(e&&e.name==="AbortError") return; toast(e&&e.name==="NotAllowedError"?"한 번 더 눌러 주세요":"공유하지 못했어요",true); } };
$("s-share").onclick=()=>{ if(!sv) return; const ps=photosOf(sv.name); if(!ps.length){ toast("공유할 사진이 없어요",true); return; } openShare(ps); };
$("s-selshare").onclick=()=>{ if(!sv) return; const ps=photosOf(sv.name).filter(p=>selPh.set.has(p.id)); openShare(ps); };
function togglePh(b){ if(b.classList.contains("pend")){ toast("업로드 중인 사진은 올라간 뒤 지울 수 있어요."); return; }
  const id=b.dataset.pid; selPh.set.has(id)?selPh.set.delete(id):selPh.set.add(id); b.classList.toggle("ck",selPh.set.has(id)); b.setAttribute("aria-pressed",selPh.set.has(id)); drawSelPh(); }
function setSelPh(on,first){ selPh.on=on; selPh.set.clear(); if(first&&!first.classList.contains("pend")) selPh.set.add(first.dataset.pid); drawStore(); drawSelPh(); }
$("s-sel").onclick=()=>setSelPh(!selPh.on);
$("s-selcancel").onclick=()=>setSelPh(false);
$("s-seldel").onclick=async()=>{ if(!sv) return; const ps=photosOf(sv.name).filter(p=>selPh.set.has(p.id));
  await Promise.all([...$("s-photos").querySelectorAll("button.ck")].map(b=>new Promise(r=>{ const a=anim(b,[{transform:"scale(.93)",opacity:1},{transform:"scale(.4)",opacity:0}],{duration:170,easing:EI,fill:"forwards"}); if(a) a.onfinish=r; else r(); })));
  setSelPh(false);
  scheduleDelete({L:!!sv.lens,photos:ps,places:[],label:`사진 ${ps.length}장을 지웠어요`}); };
$("s-delplace").onclick=()=>{ if(!sv) return; const L=!!sv.lens, name=sv.name; sv.dirty=false; placeDelete([name],L); };
{ let lp=0, sx=0, sy=0; const g=$("s-photos");
  g.addEventListener("pointerdown",e=>{ const b=e.target.closest("[data-i]"); if(!b||selPh.on) return; sx=e.clientX; sy=e.clientY; clearTimeout(lp);
    lp=setTimeout(()=>{ lpAt=Date.now(); if(navigator.vibrate) navigator.vibrate(18); setSelPh(true,b); },480); });
  g.addEventListener("pointermove",e=>{ if(Math.abs(e.clientX-sx)>8||Math.abs(e.clientY-sy)>8) clearTimeout(lp); });
  ["pointerup","pointercancel","pointerleave"].forEach(ev=>g.addEventListener(ev,()=>clearTimeout(lp)));
  g.addEventListener("contextmenu",e=>e.preventDefault()); }

/* overlays */
for(const id of["ov-queue","ov-place"]) $(id).addEventListener("click",e=>{ if(e.target.id===id) $(id).classList.add("hide"); });
document.addEventListener("keydown",e=>{ if(!$("fv").classList.contains("hide")){ if(e.key==="Escape") closeViewer(true); if(e.key==="ArrowRight") fvGo(1); if(e.key==="ArrowLeft") fvGo(-1); return; } if(e.key!=="Escape") return; for(const id of["ov-place","ov-queue"]) if(!$(id).classList.contains("hide")){ $(id).classList.add("hide"); return; } if(sv) $("s-close").click(); });

/* config */
function drawCfg(){
  $("sheetlink").href=`https://docs.google.com/spreadsheets/d/${encodeURIComponent(cfg.sheet)}/edit`; $("folderlink").href=`https://drive.google.com/drive/folders/${encodeURIComponent(cfg.folder)}`; }

/* boot */
drawCfg(); drawCam(); render(); drawQueue(); restore(); show(mode==="lens"?"lens":mode==="ws"?"cam":"home");
{ const at=ls.get("fl.capAt",0); ls.set("fl.capAt",0); if(at&&Date.now()-at<5*60000) setTimeout(()=>toast("카메라에서 돌아오는 동안 화면이 새로 열려 방금 찍은 사진이 들어오지 않았어요. 앨범 버튼으로 넣어 주세요.",true),600); }
/* ---------- 출장 일정: 홀세일 시트 '출장' 탭 ----------
   A 출장 · B 날짜 · C 시간 · D 순서 · E 장소 이름 · F 주소 · G 지도 링크 · H 구분 · I 매장ID · J 완료 · K 출장ID · L 수정일시
   M 체류(분) · N 고정 · O 영업시간 · P 이동수단 · Q 이동시간(분) · R 이동시간 출처 · S 메모 · T 구글 장소ID · U 수정자 */
const TT="출장";
const tk=k=>"fl."+k+"."+mk(), tsh=()=>isL()?cfg.lensSheet:cfg.sheet;
let trips=ls.get(tk("trips"),mk()==="ws"?ls.get("fl.trips",[]):[]), tripsAt=0, tripsErr="", tripsLoading=false, tripOpen=ls.get(tk("tripOpen"),mk()==="ws"?ls.get("fl.tripOpen",""):""), tripDay="", tripSel="";
const todayS=()=>stamp(new Date()).slice(0,10);
const dayLab=d=>{ const x=new Date(d+"T00:00"); return isNaN(x)?(d||"날짜 미정"):`${x.getMonth()+1}/${x.getDate()} (${"일월화수목금토"[x.getDay()]})`; };
const dayLong=d=>{ const x=new Date(d+"T00:00"); return isNaN(x)?(d||"날짜 미정"):`${x.getMonth()+1}월 ${x.getDate()}일 (${"일월화수목금토"[x.getDay()]})`; };
const MODES={택시:"driving",자차:"driving",대중교통:"transit",도보:"walking"};
const isExtra=s=>s.kind==="식사"||s.kind==="숙소";
/* 원본(로드맵이 보낸 목록, '출장' 탭)은 읽기만 하고, 계획은 '출장 계획' 탭에 따로 저장 */
const TP="출장 계획";
async function loadTrips(){
  if(!mcp||tripsLoading) return; tripsLoading=true; if(!trips.length) drawTrips();
  try{
    const [v,p]=await Promise.all([call("Google Sheets","get_values",{spreadsheetId:tsh(),range:`${TT}!A2:M`},true).then(vals),
      call("Google Sheets","get_values",{spreadsheetId:tsh(),range:`'${TP}'!A2:U`},true).then(vals).catch(e=>{ if(e&&/forbidden|notfound/.test(e.code||"")) throw e; return []; })]);
    const m=new Map(), get=(id,title)=>{ if(!m.has(id)) m.set(id,{id,title,src:[],stops:[]}); const t=m.get(id); if(!t.title) t.title=title; return t; };
    v.forEach((c,i)=>{ const title=(c[0]||"").trim(), name=(c[4]||"").trim(); if(!title||!name||c[7]==="숙소"||c[7]==="식사") return; const id=(c[10]||"").trim()||title;
      get(id,title).src.push({r:i+2,d:(c[1]||"").trim(),t:(c[2]||"").trim(),no:parseInt(c[3],10)||0,name,address:(c[5]||"").trim(),map:httpsOnly(c[6]),kind:(c[7]||"").trim(),sid:(c[8]||"").trim(),done:!!(c[9]||"").trim(),region:(c[12]||"").trim()}); });
    p.forEach((c,i)=>{ const id=(c[0]||"").trim(), name=(c[5]||"").trim(); if(!id||!name) return;
      get(id,(c[1]||"").trim()).stops.push({r:i+2,k:id,d:(c[2]||"").trim(),t:(c[3]||"").trim(),no:parseFloat(c[4])||0,name,address:(c[6]||"").trim(),map:httpsOnly(c[7]),kind:(c[8]||"").trim(),sid:(c[9]||"").trim(),done:!!(c[10]||"").trim(),
        stay:parseInt(c[11],10)||0,fixed:/^(y|yes|o|고정|1|true)$/i.test((c[12]||"").trim()),hours:(c[13]||"").trim(),mode:(c[14]||"").trim(),travel:parseInt(c[15],10)||0,src:(c[16]||"").trim(),memo:(c[17]||"").trim(),pid:(c[18]||"").trim()}); });
    trips=[...m.values()]; trips.forEach(t=>{ t.stops.sort(byPlan); t.src.sort((a,b)=>a.d.localeCompare(b.d)||a.no-b.no); });
    tripsAt=Date.now(); tripsErr=""; ls.set(tk("trips"),trips);
  }catch(e){ const m=String(e&&e.message||""), relay=typeof AUTH!=="undefined"&&AUTH.mode==="relay";
    tripsErr=relay&&/허용되지 않은 (탭|시트)/.test(m)?"중계 스크립트가 예전 버전이에요 · 관리자가 새 Code.gs로 다시 배포해야 해요"
      :relay&&/탭이 없어요/.test(m)?`${isL()?"렌즈":"홀세일"} 시트에 출장 탭이 없어요`
      :e&&e.code==="forbidden"?`${isL()?"렌즈 오퍼레이션":"홀세일 답사"} 시트를 볼 권한이 없어요 · 시트 주인에게 편집 권한을 요청하세요`
      :e&&e.code==="notfound"?`${isL()?"렌즈":"홀세일"} 시트나 출장 탭을 찾을 수 없어요`:why(e); }
  tripsLoading=false;
  if(!$("v-trips").classList.contains("hide")) drawTrips();
  if(!$("v-trip").classList.contains("hide")) drawTrip();
}
const byPlan=(a,b)=>a.d.localeCompare(b.d)||a.no-b.no||a.t.localeCompare(b.t)||a.r-b.r;
const planned=t=>t.stops.length>0;
function planRow(s,t){ return [t.id,safe(t.title||""),s.d||"",s.t||"",String(s.no||""),safe(s.name),safe(s.address||""),s.map||"",s.kind||"",s.sid||"",s.done?"완료":"",s.stay?String(s.stay):"",s.fixed?"Y":"",safe(s.hours||""),s.mode||"",s.travel?String(s.travel):"",s.src||"",safe(s.memo||""),s.pid||"",safe(who()),stamp(new Date())]; }
const tripOfStop=s=>trips.find(t=>t.stops.includes(s))||curTrip();
async function putRow(s){ await call("Google Sheets","update_values",{spreadsheetId:tsh(),range:`'${TP}'!A${s.r}:U${s.r}`,values:[planRow(s,tripOfStop(s))]}); }
async function clearRow(r){ await call("Google Sheets","update_values",{spreadsheetId:tsh(),range:`'${TP}'!A${r}:U${r}`,values:[Array(21).fill("")]}); }
async function addRows(t,list){ if(list.length) await call("Google Sheets","append_values",{spreadsheetId:tsh(),range:`'${TP}'!A:U`,values:list.map(x=>planRow(x,t))}); }
const spanOf=t=>{ const ds=(planned(t)?t.stops:t.src).map(s=>s.d).filter(Boolean).sort(); return [ds[0]||"",ds[ds.length-1]||""]; };
function tripState(t){ const [a,b]=spanOf(t), now=todayS(); return !a?"up":b<now?"past":a>now?"up":"now"; }
const realStops=t=>planned(t)?t.stops.filter(s=>!isExtra(s)):t.src;
function photoCount(name){ const s=stores(false).find(x=>x.name===name); return s?s.n:0; }
function nextStop(t){ const now=todayS(); return t.stops.find(s=>!isExtra(s)&&!s.done&&(!s.d||s.d>=now)); }
function tripCard(t){ if(!planned(t)){ const [a,b]=spanOf(t), n=t.src.length;
    return `<button class="trow need" type="button" data-trip="${esc(t.id)}"><svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true" style="flex:none"><circle cx="12" cy="12" r="11" fill="#c9c6bf"/><path d="M17.5 7.2c.6-.6.6-1.4.1-1.8-.5-.4-1.2-.4-1.8.2l-2.6 2.6-6.1-1.7-1.1 1.1 5 2.8-2.4 2.4-1.9-.3-.8.8 2.4 1.3 1.3 2.4.8-.8-.3-1.9 2.4-2.4 2.8 5 1.1-1.1-1.7-6.1z" fill="#fff"/></svg><span class="tx"><b>${esc(t.title)}</b><span>받아온 매장 ${n}곳${a?` · ${esc(a===b?dayLab(a):dayLab(a)+" – "+dayLab(b))}`:""}</span></span><span class="tneed">계획 생성 필요</span></button>`; }
  const st=tripState(t), rs=realStops(t), done=rs.filter(s=>s.done).length, [a,b]=spanOf(t);
  const days=a&&b?Math.round((new Date(b+"T00:00")-new Date(a+"T00:00"))/864e5)+1:0;
  const dayNo=st==="now"?Math.round((new Date(todayS()+"T00:00")-new Date(a+"T00:00"))/864e5)+1:0;
  const pics=rs.reduce((n,s)=>n+photoCount(s.name),0);
  const range=a?(a===b?dayLong(a):`${dayLong(a)} – ${dayLong(b)}`):"날짜 미정";
  if(st!=="now") return `<button class="trow${st==="past"?" past":""}" type="button" data-trip="${esc(t.id)}"><svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true" style="flex:none"><circle cx="12" cy="12" r="11" fill="${st==="past"?"#c9c6bf":"#ff5b14"}"/><path d="M17.5 7.2c.6-.6.6-1.4.1-1.8-.5-.4-1.2-.4-1.8.2l-2.6 2.6-6.1-1.7-1.1 1.1 5 2.8-2.4 2.4-1.9-.3-.8.8 2.4 1.3 1.3 2.4.8-.8-.3-1.9 2.4-2.4 2.8 5 1.1-1.1-1.7-6.1z" fill="#fff"/></svg><span class="tx"><b>${esc(t.title)}</b><span>${esc(range)} · 방문 ${rs.length}곳${st==="past"?` · ${done}곳 완료`:""}${pics?` · 사진 ${pics}장`:""}</span></span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" style="color:var(--mute)"><path d="M9 6l6 6-6 6"/></svg></button>`;
  const nx=nextStop(t);
  return `<button class="tcard" type="button" data-trip="${esc(t.id)}"><span class="tt"><span><b>${esc(t.title)}</b><span class="when">${esc(range)}${days?` · ${days}일`:""}</span></span><span class="tbadge">오늘 ${dayNo}일차</span></span>
    <span><span class="tbar"><i style="width:${rs.length?Math.round(done/rs.length*100):0}%"></i></span><span class="tmeta"><span>방문 ${rs.length}곳 중 ${done}곳 완료</span><span>${pics?`사진 ${pics}장`:""}</span></span></span>
    ${nx?`<span class="tnext"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true" style="color:var(--accink);flex:none"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg><span><b>다음 · ${esc([nx.d!==todayS()?dayLab(nx.d):"",nx.t].filter(Boolean).join(" "))} ${esc(nx.name)}</b><span>${esc(nx.address||"주소 없음")}</span></span></span>`:""}</button>`; }
function drawTrips(){
  const box=$("trips-out");
  if(!mcp){ box.innerHTML=`<div class="empty">로그인하면 출장 일정을 불러와요</div>`; return; }
  if(!trips.length){ box.innerHTML=tripsLoading?SKEL:tripsErr?`<div class="empty">불러오지 못했어요 · ${esc(tripsErr)}</div>`:`<div class="empty">출장 일정이 없어요</div><p class="tnote">홀세일 시트의 '출장' 탭에 있는 일정이 여기에 보여요.</p>`; return; }
  const H=new Set(ls.get(tk("thide"),[])), vis=trips.filter(t=>!H.has(t.id)), nh=trips.length-vis.length;
  const by={need:[],now:[],up:[],past:[]}; vis.forEach(t=>by[planned(t)?tripState(t):"need"].push(t));
  by.now.sort((a,b)=>spanOf(a)[0].localeCompare(spanOf(b)[0])); by.up.sort((a,b)=>(spanOf(a)[0]||"9").localeCompare(spanOf(b)[0]||"9")); by.past.sort((a,b)=>spanOf(b)[1].localeCompare(spanOf(a)[1]));
  box.innerHTML=[["need","받아온 출장 · 계획 필요"],["now","진행 중"],["up","다가오는 출장"],["past","지난 출장"]].filter(([k])=>by[k].length).map(([k,l])=>`<div class="tsec">${l}</div>`+by[k].map(t=>swrap(t.id,tripCard(t),"tw")).join("")).join("")+(nh?`<button type="button" class="tunhide" id="trips-unhide">지운 받아온 출장 ${nh}개 다시 보기</button>`:"")+(tripsErr?`<p class="tnote">새로 불러오지 못했어요 · ${esc(tripsErr)}</p>`:"");
}
$("trips-out").onclick=e=>{ if(e.target.closest("#trips-unhide")){ ls.set(tk("thide"),[]); drawTrips(); return; } const b=e.target.closest("[data-trip]"); if(!b) return; const t=trips.find(x=>x.id===b.dataset.trip); if(!t) return;
  if(!planned(t)){ openPlanner(t); return; } tripOpen=t.id; ls.set(tk("tripOpen"),tripOpen); tripDay=""; tripSel=""; show("trip"); };
$("trips-reload").onclick=()=>{ tripsAt=0; loadTrips(); };
$("trip-back").onclick=()=>{ tripOpen=""; ls.set(tk("tripOpen"),""); show("trips"); };
function curOf(list){ return list.find(s=>!isExtra(s)&&!s.done); }
function drawTrip(){
  const t=trips.find(x=>x.id===tripOpen); if(!t){ show("trips"); return; }
  const days=[...new Set(t.stops.map(s=>s.d))].sort(), now=todayS();
  if(!days.includes(tripDay)) tripDay=days.includes(now)?now:(days.find(d=>d>now)||days[0]||"");
  $("trip-title").textContent=t.title;
  const rs=realStops(t), done=rs.filter(s=>s.done).length;
  $("trip-sum").textContent=`방문 ${rs.length}곳 중 ${done}곳 완료`;
  $("trip-days").innerHTML=days.length>1?days.map(d=>`<button type="button" role="tab" data-day="${esc(d)}" aria-selected="${d===tripDay}">${esc(dayLab(d))}${d===now?" · 오늘":""}</button>`).join(""):"";
  $("trip-days").classList.toggle("hide",days.length<2);
  const list=t.stops.filter(s=>s.d===tripDay), cur=curOf(list), P=planDay(list);
  const focus=list.find(s=>String(s.r)===tripSel)||cur;
  const drift=P.filter((o,i)=>o.shift&&!list[i].done).length;
  $("trip-out").innerHTML=(drift?`<div class="tfix"><span>예상 도착과 다른 곳 ${drift}곳 · 약속 아닌 곳 시간을 맞출까요?</span><button type="button" id="trip-retime">시간 맞추기</button></div>`:"")+list.map((s,i)=>{
    const o=P[i]||{}, lt=[[s.mode,s.travel?s.travel+"분":""].filter(Boolean).join(" "),s.src].filter(Boolean).join(" · ");
    const lw=o.late?` · 도착 ${thm(o.arr)}${s.fixed?` · 약속에 ${o.late}분 늦음`:` · ${o.late}분 늦어짐`}`:"";
    const leg=i&&(lt||lw)?`<div class="leg${o.late&&s.fixed?" bad":""}"><i></i>${esc((lt||"이동")+lw)}</div>`:"";
    const n=isExtra(s)?0:photoCount(s.name), closed=/휴무|closed/i.test(s.hours), hw=o.hw||"";
    const sub=isExtra(s)?[s.address,s.stay?s.stay+"분":""]:[s.fixed?"고정":"",s.stay?`체류 ${s.stay}분`:"",s.hours?`영업 ${s.hours}`:"",n?`사진 ${n}장`:""];
    const icon=isExtra(s)?(s.kind==="숙소"?`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7v9H3z"/><path d="M10 20v-5h4v5"/></svg>`:`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 2-2 6 0 8v10"/></svg>`)
      :s.done?`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`:String(rs.indexOf(s)+1);
    const head=`${esc(s.t?s.t+" · ":"")}${esc(s.name)}`;
    if(s!==focus||isExtra(s)) return leg+swrap(s.r,`<button class="stp${isExtra(s)?" extra":""}" type="button" data-stop="${s.r}"><span class="dot${s.done?" ok":""}">${icon}</span><span class="tx"><b>${head}</b><span class="sub">${esc(sub.filter(Boolean).join(" · ")||s.address||"")}</span>${!s.done&&(closed||hw)?`<span class="warn">${esc(closed?"이날 휴무":hw)}</span>`:""}</span></button>`);
    const dest=encodeURIComponent([s.name,s.address].filter(Boolean).join(" "));
    const dir=`https://www.google.com/maps/dir/?api=1&destination=${dest}${MODES[s.mode]?"&travelmode="+MODES[s.mode]:""}`;
    return leg+swrap(s.r,`<div class="stp cur" data-r="${s.r}"><div class="row1"><span class="dot${s.done?" ok":""}">${icon}</span><span class="tx"><span class="lab">${s.done?"완료":s===cur&&tripDay===now?"지금 여기":s===cur?"다음 방문":"선택한 방문지"}</span><b>${head}</b><span class="addr">${esc(s.address||"주소 없음")}</span><span class="sub">${esc(sub.filter(Boolean).join(" · "))}</span></span></div>
      ${hw&&!closed?`<div class="twarn"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/></svg>${esc(hw)}</div>`:""}
      ${closed?`<div class="twarn"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/></svg>이날 휴무예요</div>`:""}
      ${s.memo?`<div class="tmemo">${esc(s.memo)}</div>`:""}
      <div class="tacts"><a href="${esc(dir)}" target="_blank" rel="noopener"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l18-8-8 18-2-8z"/></svg>길찾기</a>
      <button class="go" type="button" data-shoot="${s.r}"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>촬영</button>
      <button type="button" class="${s.done?"on":""}" data-done="${s.r}" aria-pressed="${s.done}">${s.done?"완료됨":"완료"}</button></div>
      <button class="second" type="button" data-edit="${s.r}">수정 · 순서 · 체류</button></div>`,"cw");
  }).join("")+(list.length?"":`<div class="empty">이 날짜에 일정이 없어요</div>`)
    +`<div class="tdayacts"><button type="button" id="trip-add">+ 방문지 추가</button><button type="button" id="trip-fill"${window.gRoutes&&!fillBusy?"":" disabled"}>${fillBusy?esc(fillBusy):"구글로 시간 채우기"}</button>${t.src.length?`<button type="button" id="trip-replan" style="grid-column:1/-1">받아온 목록으로 계획 다시 만들기</button>`:""}<button type="button" class="dark" id="trip-opt" style="grid-column:1/-1"${window.gRoutes&&list.some(s=>!s.done&&!isExtra(s))?"":" disabled"}>남은 순서 다시 계산</button></div>`+moneyHtml(t)
    +(window.gRoutes?"":`<p class="tnote">구글 지도 키가 있어야 이동시간·영업시간을 자동으로 채울 수 있어요.</p>`)+(tripsErr?`<p class="tnote">새로 불러오지 못했어요 · ${esc(tripsErr)}</p>`:"");
}
/* 시간 계산: 앞 장소 시작 + 체류 + 이동 = 예상 도착 */
const tmin=t=>{ const m=/^(\d{1,2}):(\d{2})/.exec(t||""); return m?+m[1]*60+ +m[2]:null; };
const thm=n=>String(Math.floor(n/60)%24).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
function hoursOf(h){ const m=/(\d{1,2}):(\d{2})\s*[-–~]\s*(\d{1,2}):(\d{2})/.exec(h||""); if(!m) return null; const o=+m[1]*60+ +m[2]; let c=+m[3]*60+ +m[4]; if(c<=o) c+=1440; return {o,c}; }
function planDay(list){
  const out=[]; let prevEnd=null;
  list.forEach((s,i)=>{ const st=tmin(s.t), o={};
    if(i&&prevEnd!=null){ o.arr=prevEnd+(s.travel||0); if(st!=null&&o.arr>st+2) o.late=o.arr-st; }
    const start=st!=null?Math.max(st,o.arr||0):(o.arr??null);
    const H=hoursOf(s.hours);
    if(H&&start!=null&&!isExtra(s)){ if(start<H.o) o.hw=`${thm(H.o)}에 문 열어요`; else if(start+(s.stay||0)>H.c) o.hw=`${thm(H.c%1440)}에 문 닫아요`; }
    if(i&&!s.fixed&&o.arr!=null&&st!=null){ let want=o.arr; if(H&&!isExtra(s)&&want<H.o) want=H.o; if(Math.abs(want-st)>=5) o.shift=want; }
    else if(i&&!s.fixed&&o.arr!=null&&st==null) o.shift=o.arr;
    out.push(o); if(start!=null) prevEnd=start+(s.stay||0); });
  return out; }
const curTrip=()=>trips.find(x=>x.id===tripOpen);
const dayList=()=>{ const t=curTrip(); return t?t.stops.filter(s=>s.d===tripDay):[]; };
async function saveStop(s){ await putRow(s); }
let fillBusy="";
/* 구글로 채우기: 장소ID → 영업시간(그 요일) → 구간 이동시간. 직접 고친 이동시간은 그대로 둠 */
async function fillDay(){
  const list=dayList(), t=curTrip(), R=rules(t); if(!list.length||!window.gRoutes||!window.gPlaces||fillBusy) return;
  const dow=new Date(tripDay+"T00:00").getDay(); let err=""; const changed=new Set();
  try{
    let n=0;
    for(const s of list){ fillBusy=`장소 조회 중 ${++n}/${list.length}`; drawTrip();
      if(realLoc(s)&&!s.pid){ try{ s.pid=await gPlaces.find(locOf(s).q); if(s.pid) changed.add(s); }catch(e){ err=e.message||why(e); } }
      if(realLoc(s)&&!isExtra(s)&&!s.hours&&s.pid){ try{ const h=await gPlaces.hours(s.pid,isNaN(dow)?new Date().getDay():dow); if(h){ s.hours=h; changed.add(s); } }catch(e){} } }
    fillBusy="이동시간 조회 중…"; drawTrip();
    const pts=list.filter(realLoc), {C,Mo}=await costMatrix(pts.map(locOf),R);
    let prev=-1; list.forEach(s=>{ const k=pts.indexOf(s);
      if(k>=0&&prev>=0&&s.src!=="직접"){ const v=C[prev][k], m=Mo[prev][k]; if(v!=null&&(v!==s.travel||m!==s.mode||s.src!=="구글")){ s.travel=v; s.mode=m; s.src="구글"; changed.add(s); } }
      if(k>=0) prev=k; });
  }catch(e){ err=e.message||why(e); }
  fillBusy="저장 중…"; drawTrip();
  for(const s of changed){ try{ await putRow(s); }catch(e){ err=why(e); } }
  fillBusy=""; ls.set(tk("trips"),trips); drawTrip();
  toast(err?`일부를 채우지 못했어요 · ${err}`:`구글로 ${changed.size}곳을 채웠어요`,!!err);
}
async function retimeDay(){
  const list=dayList(), P=planDay(list), todo=[];
  list.forEach((s,i)=>{ if(P[i]&&P[i].shift!=null&&!s.fixed&&!s.done){ s.t=thm(P[i].shift); todo.push(s); } });
  /* 한 번 바꾸면 뒤 장소 도착도 바뀌므로 다시 계산해서 끝까지 맞춤 */
  for(let k=0;k<list.length;k++){ const Q=planDay(list); let moved=false; list.forEach((s,i)=>{ if(Q[i]&&Q[i].shift!=null&&!s.fixed&&!s.done){ s.t=thm(Q[i].shift); if(!todo.includes(s)) todo.push(s); moved=true; } }); if(!moved) break; }
  drawTrip();
  try{ for(const s of todo) await putRow(s); toast(`${todo.length}곳 시간을 맞췄어요`); }
  catch(e){ toast("시간을 저장하지 못했어요 · "+why(e),true); }
  ls.set(tk("trips"),trips);
}
/* 방문지 수정 */
const STAYS=[0,10,15,20,30,40,45,60,90,120,180];
const TMODES=["택시","대중교통","자차","도보"];
let edS=null, edMode="";
function openStop(r){ const s=stopOf(r); if(!s) return; edS=s; edMode=s.mode||"";
  $("st-title").textContent=s.name; $("st-addr").textContent=s.address||"주소 없음";
  $("st-time").value=/^\d{1,2}:\d{2}$/.test(s.t)?s.t.padStart(5,"0"):"";
  const sv=s.stay||0; $("st-stay").innerHTML=[...new Set([...STAYS,sv])].sort((a,b)=>a-b).map(m=>`<option value="${m}"${m===sv?" selected":""}>${m?m+"분":"정하지 않음"}</option>`).join("");
  $("st-fixed").checked=!!s.fixed; $("st-travel").value=s.travel||""; $("st-hours").value=s.hours||""; $("st-memo").value=s.memo||"";
  const idx=dayList().indexOf(s); $("st-legwrap").classList.toggle("hide",idx<=0);
  $("st-up").disabled=idx<=0; $("st-down").disabled=idx<0||idx>=dayList().length-1;
  drawStopMode(); $("st-src").textContent=s.src?`지금 값: ${s.src}`:"";
  $("st-requery").classList.toggle("hide",!window.gRoutes);
  $("ov-stop").classList.remove("hide"); }
function drawStopMode(){ $("st-mode").innerHTML=TMODES.map(m=>`<button type="button" class="${m===edMode?"on":""}" data-m="${m}" aria-pressed="${m===edMode}">${m}</button>`).join(""); }
$("st-mode").onclick=e=>{ const b=e.target.closest("[data-m]"); if(!b) return; edMode=b.dataset.m; drawStopMode(); };
const closeStop=()=>{ $("ov-stop").classList.add("hide"); edS=null; };
$("st-close").onclick=closeStop; $("ov-stop").addEventListener("click",e=>{ if(e.target===$("ov-stop")) closeStop(); });
$("st-requery").onclick=async()=>{ const s=edS, list=dayList(), i=list.indexOf(s); if(!s||i<=0||!window.gRoutes) return;
  let p=null; for(let k=i-1;k>=0;k--){ if(!isExtra(list[k])||/\d/.test(list[k].address||"")){ p=list[k]; break; } } if(!p){ toast("앞 장소 주소가 없어요",true); return; }
  $("st-requery").disabled=true; $("st-src").textContent="조회 중…";
  try{ const m=await gRoutes.minutes(locOf(p),locOf(s),edMode||rules(curTrip()).car); $("st-travel").value=m; $("st-src").textContent="구글 조회값"; $("st-travel").dataset.g="1"; }
  catch(e){ $("st-src").textContent=e.message||why(e); }
  $("st-requery").disabled=false; };
$("st-travel").oninput=()=>{ $("st-travel").dataset.g=""; $("st-src").textContent="직접 입력"; };
$("st-save").onclick=async()=>{ const s=edS; if(!s) return;
  const t=$("st-time").value, tv=parseInt($("st-travel").value,10)||0, timeChanged=(t||"")!==(s.t||"");
  if(tv!==s.travel) s.src=$("st-travel").dataset.g?"구글":"직접";
  Object.assign(s,{t,stay:+$("st-stay").value||0,fixed:$("st-fixed").checked,mode:edMode,travel:tv,hours:$("st-hours").value.trim(),memo:$("st-memo").value.trim()});
  closeStop(); drawTrip();
  try{ await putRow(s); ls.set(tk("trips"),trips); toast("저장했어요"); }catch(e){ toast("저장하지 못했어요 · "+why(e),true); } };
async function moveStop(dir){ const s=edS, list=dayList(), i=list.indexOf(s), o=list[i+dir]; if(!s||!o) return;
  [s.no,o.no]=[o.no,s.no]; if(!s.fixed&&!o.fixed) [s.t,o.t]=[o.t,s.t]; else { const f=s.fixed?o:s; f.t=""; }
  const t=curTrip(); t.stops.sort((a,b)=>a.d.localeCompare(b.d)||a.no-b.no||a.r-b.r);
  const nl=dayList(), stale=new Set([s,o,nl[nl.indexOf(s)+1],nl[nl.indexOf(o)+1]].filter(Boolean));
  stale.forEach(x=>{ if(x.src!=="직접"){ x.travel=0; x.src=""; } });
  closeStop(); drawTrip();
  try{ for(const x of new Set([s,o,...stale])) await putRow(x);
    toast(window.gRoutes?"순서를 바꿨어요 · 구글로 시간 채우기로 이동시간을 다시 계산하세요":"순서를 바꿨어요"); }
  catch(e){ toast("순서를 저장하지 못했어요 · "+why(e),true); }
  ls.set(tk("trips"),trips); }
$("st-up").onclick=()=>moveStop(-1); $("st-down").onclick=()=>moveStop(1);
$("st-del").onclick=async()=>{ const s=edS; if(!s) return; const t=curTrip();
  closeStop(); t.stops=t.stops.filter(x=>x!==s); drawTrip();
  try{ await clearRow(s.r); ls.set(tk("trips"),trips); toast(`${s.name} 일정에서 뺐어요`); }
  catch(e){ t.stops.push(s); t.stops.sort((a,b)=>a.d.localeCompare(b.d)||a.no-b.no||a.r-b.r); drawTrip(); toast("빼지 못했어요 · "+why(e),true); } };
/* 방문지 추가: 구글 검색 또는 직접 입력, 그 날짜 맨 뒤 */
let adPick=null, adT=0, adSeq=0;
function openAdd(){ adPick=null; ["ad-q","ad-name","ad-addr"].forEach(k=>$(k).value=""); $("ad-gres").innerHTML=""; $("ad-kind").value="";
  $("ad-stay").innerHTML=STAYS.filter(Boolean).map(m=>`<option value="${m}"${m===30?" selected":""}>${m}분</option>`).join("");
  $("ad-save").disabled=true; $("ad-q").classList.toggle("hide",!window.gPlaces); $("ov-add").classList.remove("hide"); setTimeout(()=>$(window.gPlaces?"ad-q":"ad-name").focus(),60); }
const closeAdd=()=>$("ov-add").classList.add("hide");
$("ad-close").onclick=closeAdd; $("ov-add").addEventListener("click",e=>{ if(e.target===$("ov-add")) closeAdd(); });
$("ad-name").oninput=()=>{ $("ad-save").disabled=!$("ad-name").value.trim(); adPick=null; };
$("ad-q").oninput=()=>{ const q=$("ad-q").value.trim(), box=$("ad-gres"); clearTimeout(adT); const my=++adSeq; if(q.length<2){ box.innerHTML=""; return; }
  adT=setTimeout(async()=>{ try{ const r=await gPlaces.auto(q,window.flPos||null); if(my!==adSeq) return;
    box.innerHTML='<div class="gh">구글 지도</div>'+(r.length?r.map(x=>`<button type="button" data-g="${esc(x.id)}"><b>${esc(x.main)}</b><span>${esc(x.sub||"")}</span></button>`).join(""):'<div class="gh">결과 없음</div>'); }
    catch(e){ if(my===adSeq) box.innerHTML=`<div class="gh err">구글 지도 검색 안 됨 · ${esc((e&&e.message)||"")}</div>`; } },350); };
$("ad-gres").onclick=async e=>{ const b=e.target.closest("[data-g]"); if(!b) return; b.disabled=true;
  try{ const d=await gPlaces.details(b.dataset.g); adPick={id:b.dataset.g,map:d.map}; $("ad-name").value=d.name; $("ad-addr").value=d.address; $("ad-save").disabled=!d.name; $("ad-gres").innerHTML=""; }
  catch(err){ toast("장소 정보를 받지 못했어요",true); b.disabled=false; } };
$("ad-save").onclick=async()=>{ const t=curTrip(), name=$("ad-name").value.trim(); if(!t||!name) return;
  const addr=$("ad-addr").value.trim(), list=dayList(), last=list[list.length-1], stay=+$("ad-stay").value||30;
  const lt=last&&tmin(last.t), tm=lt!=null?thm(lt+(last.stay||0)+30):"";
  const no=Math.max(0,...t.stops.map(s=>s.no))+1;
  const row={d:tripDay,t:tm,no,name,address:addr,map:adPick&&adPick.map||mapSearch(name,addr),kind:$("ad-kind").value,stay,mode:last?rules(t).car:"",src:last?"기본값":"",pid:adPick&&adPick.id||""};
  $("ad-save").disabled=true;
  try{ await addRows(t,[row]); closeAdd(); toast(`${name} 추가했어요`); tripsAt=0; await loadTrips(); }
  catch(e){ $("ad-save").disabled=false; toast("추가하지 못했어요 · "+why(e),true); } };
/* ---------- 3단계: 순서 계산 ---------- */
let optRes=null;
function openOpt(){ optRes=null; $("op-out").innerHTML=""; $("op-apply").classList.add("hide"); $("op-run").disabled=!window.gRoutes;
  const m=(dayList().find(s=>s.mode&&s.src==="구글")||dayList().find(s=>s.mode)||{}).mode; if(m) $("op-mode").value=m;
  $("ov-opt").classList.remove("hide"); }
const closeOpt=()=>$("ov-opt").classList.add("hide");
$("op-close").onclick=closeOpt; $("ov-opt").addEventListener("click",e=>{ if(e.target===$("ov-opt")) closeOpt(); });
const realLoc=s=>!!s&&(!isExtra(s)||/\d/.test(s.address||""));
function splitDay(list,lunchOn){
  /* 이미 끝난 곳과 첫 숙소(출발)는 그대로 두고, 남은 곳만 다시 배치 */
  const head=list.filter((s,k)=>s.done||(k===0&&s.kind==="숙소"));
  const rest=list.filter(s=>!head.includes(s)); const tail=rest.length&&rest[rest.length-1].kind==="숙소"?rest[rest.length-1]:null;
  const body=rest.filter(s=>s!==tail); const meals=body.filter(s=>s.kind==="식사");
  return {head,tail,move:lunchOn?body.filter(s=>s.kind!=="식사"):body,meals:lunchOn?meals:[]}; }
function simOrder(order,ctx){
  const {M,idx,start,originI,hotelI,buf,lunchOn,back}=ctx; let t=start,at=originI,travel=0,late=0,closed=0,over=0,lunch=!lunchOn; const rows=[];
  const tryLunch=()=>{ if(!lunch&&t>=690&&t<=810){ rows.push({lunch:true,t,at}); t+=45; lunch=true; } };
  for(const s of order){ tryLunch(); const j=idx.get(s); const tr=at<0||j<0?(at<0?0:30):(M[at][j]??30), need=tr?tr+buf:0, arrive=t+need;
    const H=hoursOf(s.hours), st=s.fixed?tmin(s.t):null; let beg=arrive;
    if(st!=null){ beg=Math.max(arrive,st); if(arrive>st) late+=arrive-st; } else if(H&&beg<H.o) beg=H.o;
    if(/휴무|closed/i.test(s.hours)) closed++; else if(H&&beg+(s.stay||0)>H.c) over+=beg+(s.stay||0)-H.c;
    rows.push({s,t:beg,travel:tr,a:at,b:j}); travel+=tr; t=beg+(s.stay||0); if(j>=0) at=j; }
  if(!lunch&&t<=810&&t>=600){ rows.push({lunch:true,t:Math.max(t,690),at}); t=Math.max(t,690)+45; lunch=true; }
  if(back&&hotelI>=0&&at>=0){ const tr=M[at][hotelI]??30; rows.push({back:true,t:t+tr,travel:tr,a:at,b:hotelI}); travel+=tr; t+=tr; }
  return {rows,travel,late,closed,over,end:t,noLunch:lunchOn&&!lunch,score:closed*5000+late*1000+over*300+travel+t*0.3+(lunchOn&&!lunch?100:0)}; }
function bestOrder(move,ctx){
  let best=simOrder(move,ctx); const n=move.length;
  if(n<=7){ const a=move.slice(), c=Array(n).fill(0); let i=0; while(i<n){ if(c[i]<i){ const j=i%2?c[i]:0; [a[j],a[i]]=[a[i],a[j]]; const r=simOrder(a,ctx); if(r.score<best.score) best=r; c[i]++; i=0; } else { c[i]=0; i++; } } }
  else { let ord=move.slice(), imp=true, g=0; while(imp&&g++<40){ imp=false; for(let i=0;i<n-1;i++) for(let j=i+1;j<n;j++){ const cand=ord.slice(0,i).concat(ord.slice(i,j+1).reverse(),ord.slice(j+1)); const r=simOrder(cand,ctx); if(r.score<best.score){ best=r; ord=cand; imp=true; } } } }
  return best; }
/* 이동 규칙: 걷기 n분 이내 도보 → 대중교통(버스·지하철)이 택시보다 빠르거나 같으면 대중교통 → 아니면 택시 */
const RDEF={walkMax:20,transit:true,tol:0,car:"택시",start:"10:00",end:"19:00",stay:30,lunch:true,buf:5};
const rules=t=>Object.assign({},RDEF,ls.get("fl.rules",{}),t?ls.get("fl.rules."+t.id,{}):{});
function pickMode(w,tr,dr,R){ if(w!=null&&R.walkMax>0&&w<=R.walkMax) return ["도보",w];
  if(R.transit&&tr!=null&&(dr==null||tr<=dr+(R.tol||0))) return ["대중교통",tr];
  if(dr!=null) return [R.car,dr]; if(tr!=null) return ["대중교통",tr]; if(w!=null) return ["도보",w]; return [R.car,30]; }
async function costMatrix(pts,R,single){
  const n=pts.length; if(n<2) return {C:[[0]],Mo:[[""]]};
  if(single){ const M=await gRoutes.matrix(pts,single); return {C:M,Mo:M.map(r=>r.map(()=>single))}; }
  const [W,T,D]=await Promise.all([R.walkMax>0?gRoutes.matrix(pts,"도보").catch(()=>null):null,R.transit?gRoutes.matrix(pts,"대중교통").catch(()=>null):null,gRoutes.matrix(pts,R.car)]);
  const C=[],Mo=[]; for(let i=0;i<n;i++){ C.push([]); Mo.push([]); for(let j=0;j<n;j++){ const [m,v]=i===j?["",0]:pickMode(W&&W[i][j],T&&T[i][j],D[i][j],R); C[i].push(v); Mo[i].push(m); } }
  return {C,Mo}; }
const locOf=s=>({id:s.pid,q:[s.name,s.address].filter(Boolean).join(" ")});
$("op-run").onclick=async()=>{
  const t=curTrip(), R=rules(t), list=dayList(), lunchOn=$("op-lunch").checked, back=$("op-back").checked, sel=$("op-mode").value, buf=+$("op-buf").value||0;
  const {head,tail,move,meals}=splitDay(list,lunchOn); if(!move.length){ $("op-out").innerHTML='<p class="opsum">순서를 바꿀 방문지가 없어요</p>'; return; }
  const last=head[head.length-1], hotel=tail||list.find(s=>s.kind==="숙소"&&realLoc(s))||null;
  const lt=last&&tmin(last.t), start=lt!=null?lt+(last.stay||0):(tmin(move.find(s=>s.t)?.t)??(tmin(R.start)||600));
  $("op-run").disabled=true; $("op-out").innerHTML='<p class="opsum">구글 지도로 장소와 이동시간을 조회하는 중…</p>';
  try{
    const pts=[], idx=new Map(); const add=s=>{ if(!realLoc(s)) return -1; const k=pts.length; pts.push(s); return k; };
    const originI=last&&realLoc(last)?add(last):-1; move.forEach(s=>idx.set(s,add(s))); const hotelI=hotel&&realLoc(hotel)?(hotel===last?originI:add(hotel)):-1;
    for(const s of pts){ if(!s.pid){ try{ s.pid=await gPlaces.find(locOf(s).q); }catch(e){} } }
    const dow=new Date(tripDay+"T00:00").getDay();
    for(const s of move){ if(!s.hours&&s.pid&&!isExtra(s)){ try{ s.hours=await gPlaces.hours(s.pid,dow)||""; }catch(e){} } }
    const {C,Mo}=await costMatrix(pts.map(locOf),R,sel==="규칙"?"":sel);
    const ctx={M:C,idx,start,originI,hotelI,buf,lunchOn,back};
    const now=simOrder(move,ctx), best=bestOrder(move,ctx);
    optRes={best,Mo,head,tail,meals,hotel,lunchOn};
    const lastName=r=>r.at>=0&&pts[r.at]?pts[r.at].name:"";
    const mv=r=>r.travel?`<div class="r mv">${esc(r.a>=0&&r.b>=0?Mo[r.a][r.b]:R.car)} ${r.travel}분</div>`:"";
    $("op-out").innerHTML=`<div class="opl">`+best.rows.map(r=>{
      if(r.lunch) return `<div class="r"><b>${thm(r.t)}</b><span>점심<em>${esc(lastName(r)?lastName(r)+" 인근":"")} · 45분</em></span></div>`;
      if(r.back) return mv(r)+`<div class="r"><b>${thm(r.t)}</b><span>숙소 복귀<em>${esc(hotel?hotel.name:"")}</em></span></div>`;
      const s=r.s, st=s.fixed?tmin(s.t):null, H=hoursOf(s.hours);
      const warn=st!=null&&r.t>st?`약속보다 ${r.t-st}분 늦음`:/휴무|closed/i.test(s.hours)?"이날 휴무":H&&r.t+(s.stay||0)>H.c?`${thm(H.c%1440)} 폐점 넘김`:"";
      return mv(r)+`<div class="r"><b>${thm(r.t)}</b><span>${esc(s.name)}<em>${[s.fixed?"고정":"",s.stay?`체류 ${s.stay}분`:"",s.hours?`영업 ${esc(s.hours)}`:""].filter(Boolean).join(" · ")}${warn?` · <span class="bad">${esc(warn)}</span>`:""}</em></span></div>`; }).join("")+`</div>`
      +`<p class="opsum">이동 합계 ${best.travel}분 · ${thm(best.end)}에 끝${best.travel<now.travel?` · 지금 순서보다 이동 ${now.travel-best.travel}분 짧음`:" · 지금 순서가 가장 짧아요"}${best.noLunch?" · 점심 넣을 틈 없음":""}${pts.length<move.length+1?" · 주소 없는 곳은 이동 30분으로 계산":""}</p>`;
    $("op-apply").classList.remove("hide");
  }catch(e){ $("op-out").innerHTML=`<p class="opsum" style="color:#b42318">계산하지 못했어요 · ${esc(e.message||why(e))}</p>`; }
  $("op-run").disabled=false; };
$("op-apply").onclick=async()=>{ const P=optRes; if(!P) return; const t=curTrip(); $("op-apply").disabled=true;
  try{
    const all=dayList(); let no=Math.min(...all.map(s=>s.no).filter(n=>n>0),1e9); if(no===1e9) no=1;
    const touch=new Set(), add=[];
    for(const s of P.head){ if(s.no!==no){ s.no=no; touch.add(s); } no++; }
    let prev=P.head[P.head.length-1]||null;
    for(const r of P.best.rows){
      const md=r.a>=0&&r.b>=0?P.Mo[r.a][r.b]:"";
      if(r.s){ const s=r.s; s.no=no++; if(!s.fixed||!s.t) s.t=thm(r.t); if(prev){ s.travel=r.travel; s.mode=md||s.mode; s.src="구글"; } touch.add(s); prev=s; }
      else if(r.lunch){ const near=(prev?prev.name:"")+" 인근"; const m=P.meals.shift();
        if(m){ Object.assign(m,{t:thm(r.t),no:no++,stay:45,travel:0,src:"",address:near}); touch.add(m); }
        else add.push({d:tripDay,t:thm(r.t),no:no++,name:"점심",address:near,kind:"식사",stay:45}); }
      else if(r.back){ if(P.tail){ Object.assign(P.tail,{t:thm(r.t),travel:r.travel,mode:md,src:"구글",no:no++}); touch.add(P.tail); }
        else if(P.hotel){ const h=P.hotel; add.push({d:tripDay,t:thm(r.t),no:no++,name:h.name,address:h.address,map:h.map,kind:"숙소",mode:md,travel:r.travel,src:"구글",memo:"숙소 복귀",pid:h.pid}); } } }
    if(P.tail&&!P.best.rows.some(r=>r.back)){ P.tail.no=no++; touch.add(P.tail); }
    for(const s of touch) await putRow(s);
    for(const m of P.meals) await clearRow(m.r);
    await addRows(t,add);
    closeOpt(); toast("새 순서로 바꿨어요"); tripsAt=0; await loadTrips();
  }catch(e){ toast("반영하지 못했어요 · "+why(e),true); }
  $("op-apply").disabled=false; };
/* ---------- 출장 만들기 ---------- */
let ntHotel=null, ntT=0, ntSeq=0;
$("trips-new").onclick=()=>{ ntHotel=null; ["nt-name","nt-hq"].forEach(k=>$(k).value=""); $("nt-gres").innerHTML=""; $("nt-haddr").textContent="";
  const d=todayS(); $("nt-from").value=d; $("nt-to").value=d; $("nt-save").disabled=true; $("ov-trip").classList.remove("hide"); setTimeout(()=>$("nt-name").focus(),60); };
const closeNt=()=>$("ov-trip").classList.add("hide");
$("nt-close").onclick=closeNt; $("ov-trip").addEventListener("click",e=>{ if(e.target===$("ov-trip")) closeNt(); });
$("nt-name").oninput=()=>{ $("nt-save").disabled=!$("nt-name").value.trim(); };
$("nt-from").onchange=()=>{ if($("nt-to").value<$("nt-from").value) $("nt-to").value=$("nt-from").value; };
$("nt-hq").oninput=()=>{ ntHotel=null; $("nt-haddr").textContent=""; const q=$("nt-hq").value.trim(), box=$("nt-gres"); clearTimeout(ntT); const my=++ntSeq;
  if(!window.gPlaces||q.length<2){ box.innerHTML=""; return; }
  ntT=setTimeout(async()=>{ try{ const r=await gPlaces.auto(q,null); if(my!==ntSeq) return; box.innerHTML=r.map(x=>`<button type="button" data-g="${esc(x.id)}"><b>${esc(x.main)}</b><span>${esc(x.sub||"")}</span></button>`).join(""); }catch(e){ if(my===ntSeq) box.innerHTML=""; } },350); };
$("nt-gres").onclick=async e=>{ const b=e.target.closest("[data-g]"); if(!b) return;
  try{ const d=await gPlaces.details(b.dataset.g); ntHotel={name:d.name,address:d.address,map:d.map,pid:b.dataset.g}; $("nt-hq").value=d.name; $("nt-haddr").textContent=d.address; $("nt-gres").innerHTML=""; }catch(err){ toast("숙소 정보를 받지 못했어요",true); } };
$("nt-save").onclick=async()=>{ const name=$("nt-name").value.trim(); let a=$("nt-from").value, b=$("nt-to").value||a; if(!name||!a) return; if(b<a) [a,b]=[b,a];
  const days=[]; for(let d=new Date(a+"T00:00");days.length<21;d.setDate(d.getDate()+1)){ const s=stamp(d).slice(0,10); days.push(s); if(s>=b) break; }
  const h=ntHotel||{name:$("nt-hq").value.trim()||"숙소",address:"",map:"",pid:""}, id="trip-"+Date.now().toString(36), mode=$("nt-mode").value, st=$("nt-start").value||"09:00";
  const T={id,title:name}, rows=days.map((d,k)=>({d,t:st,no:k*100,name:h.name,address:h.address,map:h.map,kind:"숙소",memo:"출발",pid:h.pid}));
  $("nt-save").disabled=true;
  try{ await addRows(T,rows); ls.set("fl.rules."+id,{car:mode==="자차"?"자차":"택시",transit:mode!=="자차"});
    if(h.name&&h.name!=="숙소") call("Google Sheets","append_values",{spreadsheetId:tsh(),range:`'${HT}'!A:I`,values:[[id,safe(h.name),safe(h.address),a,b,"","","",safe(who())]]}).catch(()=>{});
    closeNt(); tripsAt=0; await loadTrips(); tripOpen=id; ls.set(tk("tripOpen"),id); tripDay=""; show("trip"); toast(`${name} 만들었어요 · + 방문지 추가로 장소를 넣으세요`); }
  catch(e){ $("nt-save").disabled=false; toast("만들지 못했어요 · "+why(e),true); } };
/* ---------- 받아온 목록으로 계획 만들기 ---------- */
let PL=null;
const dateRange=(a,b)=>{ const out=[]; for(let d=new Date(a+"T00:00");out.length<21;d.setDate(d.getDate()+1)){ const x=stamp(d).slice(0,10); out.push(x); if(x>=b) break; } return out; };
function openPlanner(t){
  const ds=t.src.map(x=>x.d).filter(Boolean).sort(), old=t.stops.filter(s=>s.kind==="숙소");
  const from=ds[0]||(t.stops[0]&&t.stops[0].d)||todayS(), to=ds[ds.length-1]||(t.stops.length?t.stops[t.stops.length-1].d:"")||from;
  const R=rules(t), prevStay=new Map(t.stops.filter(s=>s.sid||s.name).map(s=>[s.sid||s.name,s.stay]));
  PL={t,from,to,same:true,hotels:{},R,res:null,busy:"",
    stores:t.src.map(x=>({...x,on:true,stay:prevStay.get(x.sid||x.name)||R.stay}))};
  if(old.length){ const h=old[0]; PL.hotels.all={name:h.name,address:h.address,map:h.map,pid:h.pid};
    old.forEach(h=>{ PL.hotels[h.d]={name:h.name,address:h.address,map:h.map,pid:h.pid}; }); PL.same=new Set(old.map(h=>h.name)).size<=1; }
  else { const sv=ls.get("fl.hotel."+t.id,null); if(sv) PL.hotels.all=sv; }
  $("plan-title").textContent=t.title; show("plan"); drawPlanner(); }
const hotelFor=d=>{ if(PL.same) return PL.hotels.all||null; const days=dateRange(PL.from,PL.to); let h=null; for(const x of days){ if(PL.hotels[x]) h=PL.hotels[x]; if(x===d) break; } return h||PL.hotels.all||null; };
function hpick(key,label){ const v=PL.hotels[key]; return `<div class="hp" data-hp="${esc(key)}">${label?`<b style="font-size:13px">${esc(label)}</b>`:""}<input class="fld" data-hq placeholder="${key==="all"?"숙소 검색 또는 입력":"앞 날짜와 같음 (바꾸려면 검색)"}" value="${esc(v?v.name:"")}" autocomplete="off"><div class="res gres" data-hres></div>${v&&v.address?`<div class="staddr">${esc(v.address)}</div>`:""}</div>`; }
function drawPlanner(){ if(!PL) return; const R=PL.R, days=dateRange(PL.from,PL.to), on=PL.stores.filter(x=>x.on).length;
  const stays=[15,20,30,40,45,60,90];
  $("plan-out").innerHTML=`
  <div class="pcard"><h3>방문할 매장 <small>${on}/${PL.stores.length}곳 · 로드맵에서 받아온 목록</small></h3>
    ${PL.stores.map((x,i)=>`<label class="pst"><input type="checkbox" data-on="${i}" ${x.on?"checked":""}><span class="tx">${esc(x.name)}<small>${esc([x.kind,x.address].filter(Boolean).join(" · "))}</small></span><select data-stay="${i}" aria-label="체류">${[...new Set([...stays,x.stay])].sort((a,b)=>a-b).map(m=>`<option value="${m}"${m===x.stay?" selected":""}>${m}분</option>`).join("")}</select></label>`).join("")}</div>
  ${roughHtml()}
  <div class="pcard"><h3>기간 <small>${days.length}일</small></h3>
    <div class="g2"><label class="lab">시작일<input class="fld" type="date" id="pl-from" value="${esc(PL.from)}"></label><label class="lab">종료일<input class="fld" type="date" id="pl-to" value="${esc(PL.to)}"></label></div>
    <div class="g2"><label class="lab">하루 시작<input class="fld" type="time" id="pl-start" value="${esc(R.start)}"></label><label class="lab">하루 끝 (숙소 도착)<input class="fld" type="time" id="pl-end" value="${esc(R.end)}"></label></div>
    <label class="chkrow"><span>점심 넣기 (11:30–13:30 사이 45분)</span><input type="checkbox" id="pl-lunch" ${R.lunch?"checked":""}></label></div>
  <div class="pcard"><h3>숙소</h3>
    <div class="seg seg2" role="group" aria-label="숙소 방식"><button type="button" data-same="1" class="${PL.same?"on":""}" aria-pressed="${PL.same}">전 기간 같은 숙소</button><button type="button" data-same="0" class="${PL.same?"":"on"}" aria-pressed="${!PL.same}">날짜별로 다르게</button></div>
    ${PL.same?hpick("all",""):days.map((d,i)=>`<div class="hpday">${hpick(i?d:"all",dayLong(d)+(i===days.length-1&&days.length>1?" · 마지막 날":""))}</div>`).join("")}</div>
  <div class="pcard"><h3>이동 규칙</h3>
    <div class="rule">걸어서 <input type="number" id="pl-walk" min="0" max="60" value="${R.walkMax}" inputmode="numeric"> 분 이내면 도보</div>
    <label class="chkrow"><span>버스·지하철 쓰기</span><input type="checkbox" id="pl-transit" ${R.transit?"checked":""}></label>
    <div class="rule">버스·지하철이 택시보다 <input type="number" id="pl-tol" min="0" max="60" value="${R.tol}" inputmode="numeric"> 분 늦어도 버스·지하철</div>
    <div class="rule">나머지는 <select id="pl-car"><option${R.car==="택시"?" selected":""}>택시</option><option${R.car==="자차"?" selected":""}>자차</option></select> · 이동 여유 <select id="pl-buf">${[0,5,10,15].map(m=>`<option value="${m}"${m===R.buf?" selected":""}>${m}분</option>`).join("")}</select></div>
    <p class="tnote" style="padding:0">구간마다 구글 지도로 도보·버스/지하철·택시를 모두 조회해서 규칙대로 고름</p></div>
  <button class="primary" id="pl-run" type="button" ${on&&window.gRoutes&&!PL.busy?"":"disabled"} style="width:100%;min-height:50px">${PL.busy?esc(PL.busy):"계획 만들기"}</button>
  ${window.gRoutes?"":`<p class="tnote">구글 지도 키가 있어야 계획을 만들 수 있어요.</p>`}
  <div id="pl-res">${PL.res?planPreview(PL.res):""}</div>`;
  if(PL.rough&&PL.rough.days&&!PL.rough.busy) drawRoughMap(); }
function readPlanner(){ const R=PL.R; const g=id=>$(id);
  if(g("pl-from")){ PL.from=g("pl-from").value||PL.from; PL.to=g("pl-to").value||PL.from; if(PL.to<PL.from) PL.to=PL.from;
    Object.assign(R,{start:g("pl-start").value||R.start,end:g("pl-end").value||R.end,lunch:g("pl-lunch").checked,walkMax:Math.max(0,+g("pl-walk").value||0),transit:g("pl-transit").checked,tol:Math.max(0,+g("pl-tol").value||0),car:g("pl-car").value,buf:+g("pl-buf").value||0}); } }
let plT=0,plSeq=0;
$("plan-out").addEventListener("change",e=>{ const el=e.target;
  const re=()=>{ if(PL.rough&&PL.rough.days&&!PL.rough.busy){ const D=PL.rough.D; (async()=>{ for(const x of PL.stores) if(x.on) await locate(x); roughCalc(D); })(); } };
  if(el.dataset.on!=null){ PL.stores[+el.dataset.on].on=el.checked; PL.res=null; PL.groups=null; readPlanner(); drawPlanner(); if(PL.rough&&PL.rough.days){ PL.rough.D=0; (async()=>{ for(const x of PL.stores) if(x.on) await locate(x); roughCalc(0); })(); } return; }
  if(el.dataset.stay!=null){ PL.stores[+el.dataset.stay].stay=+el.value; PL.res=null; re(); return; }
  if(el.id&&el.id.startsWith("pl-")){ readPlanner(); PL.res=null; if(el.id==="pl-from"||el.id==="pl-to") drawPlanner(); else re(); } });
$("plan-out").addEventListener("input",e=>{ const el=e.target; if(el.dataset.hq==null) return; const box=el.parentNode.querySelector("[data-hres]"), key=el.closest("[data-hp]").dataset.hp, q=el.value.trim();
  PL.hotels[key]=q?{name:q,address:"",map:"",pid:""}:null; PL.res=null; clearTimeout(plT); const my=++plSeq;
  if(!window.gPlaces||q.length<2){ box.innerHTML=""; return; }
  plT=setTimeout(async()=>{ try{ const r=await gPlaces.auto(q,null); if(my!==plSeq) return; box.innerHTML=r.map(x=>`<button type="button" data-g="${esc(x.id)}"><b>${esc(x.main)}</b><span>${esc(x.sub||"")}</span></button>`).join(""); }catch(err){ if(my===plSeq) box.innerHTML=""; } },350); });
$("plan-out").addEventListener("click",async e=>{
  const sm=e.target.closest("[data-same]"); if(sm){ readPlanner(); PL.same=sm.dataset.same==="1"; PL.res=null; drawPlanner(); return; }
  const g=e.target.closest("[data-hres] [data-g]"); if(g){ const key=g.closest("[data-hp]").dataset.hp;
    try{ const d=await gPlaces.details(g.dataset.g); PL.hotels[key]={name:d.name,address:d.address,map:d.map,pid:g.dataset.g}; readPlanner(); PL.res=null; drawPlanner(); }catch(err){ toast("숙소 정보를 받지 못했어요",true); } return; }
  if(e.target.closest("#rg-run")){ roughRun(); return; }
  const rd=e.target.closest("[data-rgd]"); if(rd&&PL.rough){ readPlanner(); roughCalc(PL.rough.D+(+rd.dataset.rgd)); return; }
  const rh=e.target.closest("[data-rgh]"); if(rh&&PL.rough&&!PL.rough.busy){ const r=PL.rough, [k,i]=rh.dataset.rgh.split(":").map(Number); r.groups[k].sel=i; PL.groups=null;
    const h=r.groups[k].cands[i], pts=PL.stores.filter(x=>x.on&&x.lat!=null);
    if(h&&RG&&!RG.has(gk(h)+"|"+gk(pts[0]||h))){ r.busy="숙소 이동시간 조회 중…"; drawPlanner(); await ensureLegs([h],pts); await ensureLegs(pts,[h]); if(PL&&PL.rough===r) r.busy=""; }
    if(PL&&PL.rough===r){ roughDays(); drawPlanner(); } return; }
  const rf=e.target.closest("[data-rgf]"); if(rf&&PL.rough){ PL.rough.focus=+rf.dataset.rgf; drawPlanner(); return; }
  if(e.target.closest("#rg-apply")){ applyRough(); return; }
  if(e.target.closest("#pl-run")){ readPlanner(); genPlan(); return; }
  if(e.target.closest("#pl-save")){ savePlan(); return; } });
$("plan-back").onclick=()=>{ PL=null; if(rmap){ try{ rmap.remove(); }catch(_){} rmap=null; } show("trips"); };
function hoursFromPeriods(ps,dow){ if(!ps) return ""; if(ps.length===1&&!ps[0].close) return "24시간";
  const hm=o=>String(o.hour||0).padStart(2,"0")+":"+String(o.minute||0).padStart(2,"0"); const x=ps.filter(p=>p.open&&p.open.day===dow);
  return x.length?x.map(p=>hm(p.open)+"–"+(p.close?hm(p.close):"24:00")).join(", "):"휴무"; }
async function genPlan(){
  const R=PL.R, days=dateRange(PL.from,PL.to), stores=PL.stores.filter(x=>x.on);
  ls.set("fl.rules."+PL.t.id,R); ls.set("fl.rules",{walkMax:R.walkMax,transit:R.transit,tol:R.tol,car:R.car,start:R.start,end:R.end,lunch:R.lunch,buf:R.buf}); if(PL.hotels.all) ls.set("fl.hotel."+PL.t.id,PL.hotels.all);
  const step=m=>{ PL.busy=m; drawPlanner(); };
  try{
    const hotels=[...new Set(days.map(hotelFor).filter(h=>h&&h.name))];
    step("장소 찾는 중…");
    for(const x of [...hotels,...stores]){ if(!x.pid){ try{ x.pid=await gPlaces.find(locOf(x).q); }catch(e){} } }
    step("영업시간 조회 중…");
    for(const x of stores){ if(x.pid&&x.periods===undefined){ try{ x.periods=await gPlaces.periods(x.pid); }catch(e){ x.periods=null; } } }
    step("이동시간 조회 중 (도보·버스/지하철·택시)…");
    const pts=[...hotels,...stores], {C,Mo}=await legMatrix(pts,R), I=x=>pts.indexOf(x);
    const S=tmin(R.start)??600, E=tmin(R.end)??1140, left=new Set(stores), out=[];
    const G=PL.groups&&PL.groupsFor===days.join()?PL.groups:null;
    days.forEach((d,di)=>{ const h=hotelFor(d), hi=h&&h.name?I(h):-1, dow=new Date(d+"T00:00").getDay(), cap=Math.ceil(left.size/(days.length-di));
      const mine=G?G[di].filter(x=>left.has(x)):[]; mine.forEach(x=>left.delete(x)); let t=S, cur=hi, lunch=!R.lunch;
      while(!G&&mine.length<cap&&left.size){ if(!lunch&&t>=690){ t+=45; lunch=true; }
        let best=null,bs=1e9;
        for(const x of left){ const j=I(x), tr=cur<0?0:(C[cur][j]??30), arr=t+(tr?tr+R.buf:0), H=hoursOf(hoursFromPeriods(x.periods,dow));
          if(x.periods&&hoursFromPeriods(x.periods,dow)==="휴무") continue;
          const beg=H?Math.max(arr,H.o):arr, fin=beg+x.stay; if(H&&fin>H.c) continue;
          const back=hi>=0?(C[j][hi]??30):0; if(fin+back>E) continue;
          const sc=tr+(beg-arr)*0.5; if(sc<bs){ bs=sc; best={x,fin}; } }
        if(!best) break; mine.push(best.x); left.delete(best.x); t=best.fin; cur=I(best.x); }
      const copies=mine.map(x=>({...x,hours:hoursFromPeriods(x.periods,dow),fixed:false,t:""})), idx=new Map(copies.map((c,k)=>[c,I(mine[k])]));
      const ctx={M:C,idx,start:S,originI:hi,hotelI:hi,buf:R.buf,lunchOn:R.lunch,back:hi>=0};
      const best=copies.length?bestOrder(copies,ctx):{rows:[],travel:0,end:S};
      out.push({d,h,hi,rows:best.rows,travel:best.travel,end:best.end}); });
    PL.res={days:out,left:[...left],Mo,pts}; PL.busy="";
  }catch(e){ PL.busy=""; PL.res=null; toast("계획을 만들지 못했어요 · "+(e.message||why(e)),true); }
  drawPlanner(); }
function planPreview(P){ const R=PL.R;
  return P.days.map(D=>`<div class="pcard pday"><h3>${esc(dayLong(D.d))} <small>${D.rows.filter(r=>r.s).length}곳 · 이동 ${D.travel}분${D.rows.length?` · ${thm(D.end)} 숙소 도착`:""}</small></h3><div class="opl">
    ${D.h&&D.h.name?`<div class="r"><b>${esc(R.start)}</b><span>${esc(D.h.name)}<em>숙소 출발</em></span></div>`:""}
    ${D.rows.map(r=>{ const mv=r.travel?`<div class="r mv">${esc(r.a>=0&&r.b>=0?P.Mo[r.a][r.b]:R.car)} ${r.travel}분</div>`:"";
      if(r.lunch) return `<div class="r"><b>${thm(r.t)}</b><span>점심<em>45분</em></span></div>`;
      if(r.back) return mv+`<div class="r"><b>${thm(r.t)}</b><span>숙소 복귀<em>${esc(D.h?D.h.name:"")}</em></span></div>`;
      return mv+`<div class="r"><b>${thm(r.t)}</b><span>${esc(r.s.name)}<em>체류 ${r.s.stay}분${r.s.hours?` · 영업 ${esc(r.s.hours)}`:""}</em></span></div>`; }).join("")||'<p class="opsum">이날은 넣을 곳이 없어요</p>'}</div></div>`).join("")
    +(P.left.length?`<div class="pwarn">기간 안에 못 넣은 곳 ${P.left.length}곳: ${P.left.map(x=>esc(x.name)).join(", ")} · 기간을 늘리거나 하루 끝 시간을 늦춰 보세요</div>`:"")
    +`<button class="primary" id="pl-save" type="button" style="width:100%;min-height:50px;margin:12px 0 20px">이 계획으로 저장</button>`; }
async function savePlan(){ const P=PL.res, t=PL.t, R=PL.R; if(!P) return; const btn=$("pl-save"); btn.disabled=true; btn.textContent="저장 중…";
  try{
    const doneBy=new Set([...t.stops,...t.src].filter(s=>s.done).map(s=>s.sid||s.name)), rows=[]; let no=1;
    P.days.forEach(D=>{ const h=D.h&&D.h.name?D.h:null;
      if(h) rows.push({d:D.d,t:R.start,no:no++,name:h.name,address:h.address,map:h.map,kind:"숙소",memo:"출발",pid:h.pid});
      let prev=h;
      D.rows.forEach(r=>{ const md=r.a>=0&&r.b>=0?P.Mo[r.a][r.b]:"";
        if(r.s){ const x=r.s; rows.push({d:D.d,t:thm(r.t),no:no++,name:x.name,address:x.address,map:x.map,kind:x.kind,sid:x.sid,done:doneBy.has(x.sid||x.name),stay:x.stay,hours:x.hours,mode:prev?md:"",travel:prev?r.travel:0,src:prev?"구글":"",pid:x.pid}); prev=x; }
        else if(r.lunch) rows.push({d:D.d,t:thm(r.t),no:no++,name:"점심",address:prev?prev.name+" 인근":"",kind:"식사",stay:45});
        else if(r.back&&h) rows.push({d:D.d,t:thm(r.t),no:no++,name:h.name,address:h.address,map:h.map,kind:"숙소",mode:md,travel:r.travel,src:"구글",memo:"숙소 복귀",pid:h.pid}); }); });
    const old=t.stops.map(s=>s.r).sort((a,b)=>a-b), T={id:t.id,title:t.title}, put=[], add=[];
    rows.forEach((x,k)=>{ if(k<old.length) put.push([old[k],x]); else add.push(x); });
    for(const [r,x] of put) await call("Google Sheets","update_values",{spreadsheetId:tsh(),range:`'${TP}'!A${r}:U${r}`,values:[planRow(x,T)]});
    for(const r of old.slice(rows.length)) await clearRow(r);
    await addRows(T,add);
    const hs=[...new Set(P.days.map(D=>D.h).filter(h=>h&&h.name))];
    if(hs.length) call("Google Sheets","append_values",{spreadsheetId:tsh(),range:`'${HT}'!A:I`,values:hs.map(h=>{ const ds=P.days.filter(D=>D.h===h).map(D=>D.d); return [t.id,safe(h.name),safe(h.address||""),ds[0],ds[ds.length-1],"","","",safe(who())]; })}).catch(()=>{});
    toast("계획을 저장했어요"); tripsAt=0; await loadTrips(); tripOpen=t.id; ls.set(tk("tripOpen"),t.id); tripDay=""; tripSel=""; PL=null; show("trip");
  }catch(e){ btn.disabled=false; btn.textContent="이 계획으로 저장"; toast("저장하지 못했어요 · "+why(e),true); } }
/* ---------- 대략 짜보기: 며칠·숙소 추천 + 동선 지도 (추정치, 이동시간은 직선거리로 계산) ---------- */
const DCOL=["#ff5b14","#2f6fed","#12a36b","#9b51e0","#d99a00","#e5484d","#0aa5b7","#7a6a58","#d6336c","#4c6ef5"];
const BED_I=`<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-8v6"/><circle cx="6.5" cy="11.5" r="1.6"/></svg>`;
const hav=(a,b)=>{ const r=Math.PI/180, dl=(b.lat-a.lat)*r, dg=(b.lng-a.lng)*r, x=Math.sin(dl/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dg/2)**2; return 12742*Math.asin(Math.sqrt(x)); };
function estLeg(a,b,R){ if(!a||!b||a.lat==null||b.lat==null) return [R.car,25]; const d=hav(a,b); if(d<0.05) return ["도보",1];
  const w=Math.round(d*1.3/4.8*60), tr=d<0.8?null:Math.round(12+d*1.3/26*60), dr=Math.round(5+d*1.35/20*60);
  return pickMode(w,tr,dr,R); }
let RG=null; const gk=x=>x.pid||locOf(x).q;
function legT(a,b,R){ const g=RG&&a&&b&&(a.pid||a.name)&&(b.pid||b.name)?RG.get(gk(a)+"|"+gk(b)):null;
  if(g&&(g.w!=null||g.t!=null||g.d!=null)){ if(gk(a)===gk(b)) return ["도보",0]; const r=pickMode(g.w,g.t,g.d,R); r.g=1; return r; } return estLeg(a,b,R); }
async function ensureLegs(A,B){ if(!window.gRoutes||!RG) return true; A=A.filter(x=>x&&(x.pid||x.name)); B=B.filter(x=>x&&(x.pid||x.name)); if(!A.length||!B.length) return true;
  const O=A.filter(a=>B.some(b=>!RG.has(gk(a)+"|"+gk(b)))); if(!O.length) return true;
  const P=x=>({id:x.pid,q:locOf(x).q,lat:x.lat,lng:x.lng});
  try{ const [W,T,D]=await Promise.all(["도보","대중교통","택시"].map(m=>gRoutes.cross(O.map(P),B.map(P),m).catch(e=>m==="택시"?Promise.reject(e):null)));
    O.forEach((a,i)=>B.forEach((b,j)=>{ RG.set(gk(a)+"|"+gk(b),{w:W?W[i][j]:null,t:T?T[i][j]:null,d:D[i][j]}); })); return true; }
  catch(e){ legErr=(e&&e.message)||"구글 이동시간을 받지 못했어요"; if(PL&&PL.rough) PL.rough.gerr=legErr; return false; } }
let legErr="";
async function legMatrix(pts,R){ RG=RG||new Map(); if(!await ensureLegs(pts,pts)) throw {message:legErr};
  const C=[],Mo=[]; pts.forEach((a,i)=>{ C.push([]); Mo.push([]); pts.forEach((b,j)=>{ if(i===j){ C[i].push(0); Mo[i].push(""); return; } const g=RG.get(gk(a)+"|"+gk(b))||{}; const [m,v]=pickMode(g.w,g.t,g.d,R); C[i].push(v); Mo[i].push(m); }); }); return {C,Mo}; }
const mid=ps=>{ const q=ps.filter(p=>p&&p.lat!=null); return q.length?{lat:q.reduce((a,p)=>a+p.lat,0)/q.length,lng:q.reduce((a,p)=>a+p.lng,0)/q.length}:null; };
async function locate(x){ if(x.lat!=null) return; const q=locOf(x).q, C=ls.get("fl.loc",{}), c=C[q];
  if(c&&Date.now()-c.at<25*864e5){ x.pid=x.pid||c.id; x.lat=c.lat; x.lng=c.lng; return; }
  try{ const r=await gPlaces.findLoc(q); if(!r) return; x.pid=x.pid||r.id;
    if(r.lat!=null){ x.lat=r.lat; x.lng=r.lng; const D=ls.get("fl.loc",{}); D[q]={id:r.id,lat:r.lat,lng:r.lng,at:Date.now()}; const ks=Object.keys(D); if(ks.length>500) delete D[ks[0]]; ls.set("fl.loc",D); } }catch(e){} }
function dayEst(list,h,R){ const S=tmin(R.start)??600; let t=S, at=h, travel=0, lunch=!R.lunch; const rows=[];
  for(const s of list){ if(!lunch&&t>=690){ rows.push({lunch:true,t}); t+=45; lunch=true; }
    const L=at?legT(at,s,R):["",0], [m,v]=L; t+=at?v+R.buf:0; travel+=at?v:0; rows.push({s,t,mode:m,tr:at?v:0,g:!!L.g}); t+=s.stay||R.stay; at=s; }
  if(!lunch&&t>=600&&t<=810){ rows.push({lunch:true,t:Math.max(t,690)}); t=Math.max(t,690)+45; }
  if(h&&at&&at!==h){ const L=legT(at,h,R), [m,v]=L; travel+=v; t+=v; rows.push({back:true,t,mode:m,tr:v,g:!!L.g}); }
  return {rows,travel,end:t,dur:t-S}; }
function twoOpt(o,c,closed){ let best=o.slice(), imp=true, g=0; const n=best.length, A=i=>i<0?-1:best[i];
  while(imp&&g++<60){ imp=false;
    for(let i=closed?0:1;i<n-1;i++) for(let j=i+1;j<n;j++){ const a=closed?(i?best[i-1]:-1):best[i-1], b=best[i], cc=best[j], d=j+1<n?best[j+1]:(closed?-1:null);
      const old=c(a,b)+(d===null?0:c(cc,d)), nw=c(a,cc)+(d===null?0:c(b,d)); if(nw<old-0.01){ best=best.slice(0,i).concat(best.slice(i,j+1).reverse(),best.slice(j+1)); imp=true; } } }
  return best; }
function openTour(pts,R){ const n=pts.length; if(n<3) return pts.slice(); const K=pts.map(a=>pts.map(b=>a===b?0:legT(a,b,R)[1])), c=(i,j)=>K[i][j];
  const m=mid(pts); let st=0,bd=-1; pts.forEach((p,i)=>{ const d=hav(p,m); if(d>bd){ bd=d; st=i; } });
  const left=new Set(pts.keys()); left.delete(st); const o=[st]; let at=st; while(left.size){ let b=-1,bv=1e9; for(const k of left) if(K[at][k]<bv){ bv=K[at][k]; b=k; } o.push(b); left.delete(b); at=b; }
  return twoOpt(o,c,false).map(i=>pts[i]); }
function loopOrder(list,h,R){ if(list.length<2||!h) return list.slice(); const P=[...list], c=(i,j)=>legT(i<0?h:P[i],j<0?h:P[j],R)[1];
  const left=new Set(P.keys()), o=[]; let at=-1; while(left.size){ let b=-1,bv=1e9; for(const k of left){ const v=c(at,k); if(v<bv){ bv=v; b=k; } } o.push(b); left.delete(b); at=b; }
  return twoOpt(o,c,true).map(i=>P[i]); }
function rankHotels(xs,c){ const seen=new Set(); return xs.filter(x=>!seen.has(x.pid)&&seen.add(x.pid)).map(x=>({...x,dist:hav(x,c)}))
  .map(x=>({...x,sc:(x.cnt>=30?x.rating:3.6)-0.45*x.dist})).sort((a,b)=>b.sc-a.sc).slice(0,3); }
async function roughRun(){ readPlanner(); const stores=PL.stores.filter(x=>x.on); if(!stores.length||!window.gPlaces) return;
  PL.rough={busy:"매장 위치 찾는 중…",D:0,focus:-1,gerr:"",cache:(PL.rough&&PL.rough.cache)||{}}; PL.groups=null; drawPlanner();
  let k=0; const q=stores.slice(); await Promise.all([0,1,2,3].map(async()=>{ while(q.length){ const x=q.shift(); await locate(x); k++; if(PL&&PL.rough){ PL.rough.busy=`매장 위치 찾는 중… ${k}/${stores.length}`; drawPlanner(); } } }));
  if(!PL||!PL.rough) return; RG=RG||new Map(); PL.rough.busy="구글로 이동시간 조회 중 (도보·버스/지하철·택시)…"; drawPlanner();
  const on=PL.stores.filter(x=>x.on&&x.lat!=null); await ensureLegs(on,on);
  if(PL&&PL.rough) await roughCalc(0); }
async function roughCalc(D){ const r=PL&&PL.rough; if(!r) return; const R=PL.R, stores=PL.stores.filter(x=>x.on), pts=stores.filter(x=>x.lat!=null);
  r.miss=stores.filter(x=>x.lat==null); r.err=""; await ensureLegs(pts,pts);
  if(!pts.length){ r.busy=""; r.err="매장 위치를 찾지 못했어요"; drawPlanner(); return; }
  const C=mid(pts), S=tmin(R.start)??600, cap=(tmin(R.end)??1140)-S, T=openTour(pts,R).concat(r.miss), n=T.length;
  const W=[]; for(let i=0;i<n;i++){ W.push([]); for(let j=i+1;j<=n;j++) W[i][j]=dayEst(T.slice(i,j),C,R).dur; }
  let minD=0; for(let i=0;i<n;){ let j=i+1; while(j<n&&W[i][j+1]<=cap) j++; minD++; i=j; }
  D=Math.max(1,Math.min(D||minD,n,14));
  const f=Array.from({length:D+1},()=>Array(n+1).fill(Infinity)), cut=Array.from({length:D+1},()=>Array(n+1).fill(0)); f[0][0]=0;
  for(let k=1;k<=D;k++) for(let j=k;j<=n;j++) for(let i=k-1;i<j;i++){ const v=Math.max(f[k-1][i],W[i][j]); if(v<f[k][j]){ f[k][j]=v; cut[k][j]=i; } }
  const parts=[]; for(let k=D,j=n;k>0;k--){ const i=cut[k][j]; parts.unshift(T.slice(i,j)); j=i; }
  const cen=parts.map(p=>mid(p)||C), far=cen.some(c=>hav(c,C)>12), groups=[];
  if(!far) groups.push({days:parts.map((_,i)=>i)}); else cen.forEach((c,i)=>{ const g=groups[groups.length-1]; if(g&&hav(g.c0,c)<6) g.days.push(i); else groups.push({days:[i],c0:c}); });
  const prevSel=new Set((r.groups||[]).map(g=>g.cands&&g.cands[g.sel]&&g.cands[g.sel].pid).filter(Boolean));
  for(const g of groups){ g.c=mid(g.days.flatMap(i=>parts[i]))||C; const key=g.c.lat.toFixed(2)+","+g.c.lng.toFixed(2); let cands=r.cache[key];
    if(!cands){ r.busy="숙소 찾는 중…"; drawPlanner();
      try{ let x=await gPlaces.lodging(g.c.lat,g.c.lng,1500); if(x.length<3) x=x.concat(await gPlaces.lodging(g.c.lat,g.c.lng,6000)); cands=rankHotels(x,g.c); }catch(e){ cands=[]; r.herr=e&&e.message||"숙소를 찾지 못했어요"; }
      r.cache[key]=cands; }
    g.cands=cands; const k=cands.findIndex(c=>prevSel.has(c.pid)); g.sel=k<0?0:k; }
  if(!PL||PL.rough!==r) return;
  const hs=groups.map(g=>g.cands[g.sel]).filter(Boolean); if(hs.length){ r.busy="숙소 이동시간 조회 중…"; drawPlanner(); await ensureLegs(hs,pts); await ensureLegs(pts,hs); }
  if(!PL||PL.rough!==r) return;
  Object.assign(r,{groups,D,minD,cap,parts,busy:""}); if(r.focus>=D) r.focus=-1; roughDays(); drawPlanner(); }
function roughDays(){ const r=PL.rough, R=PL.R;
  r.days=r.parts.map((p,di)=>{ const g=r.groups.find(g=>g.days.includes(di)), h=(g&&g.cands[g.sel])||null, hl=h||(g&&g.c)||null, list=loopOrder(p,hl,R); return {list,h,est:dayEst(list,hl,R)}; }); }
const gll=p=>p.lat!=null?`${p.lat.toFixed(6)},${p.lng.toFixed(6)}`:locOf(p).q;
function gdir(D){ const ps=D.list.slice(0,9); if(!ps.length) return ""; const h=D.h, o=h||ps[0], d=h||ps[ps.length-1], wp=h?ps:ps.slice(1,-1);
  return "https://www.google.com/maps/dir/?api=1&origin="+encodeURIComponent(gll(o))+"&destination="+encodeURIComponent(gll(d))+(wp.length?"&waypoints="+encodeURIComponent(wp.map(gll).join("|")):""); }
function roughHtml(){ const r=PL.rough, on=PL.stores.filter(x=>x.on).length;
  if(!r) return `<div class="pcard rough"><h3>대략 짜보기</h3><button class="second" id="rg-run" type="button" ${on&&window.gPlaces?"":"disabled"} style="width:100%;min-height:46px">며칠 걸릴지 · 숙소 추천받기</button></div>`;
  if(r.busy) return `<div class="pcard rough"><h3>대략 짜보기</h3><p class="opsum" role="status">${esc(r.busy)}</p></div>`;
  if(r.err||!r.days) return `<div class="pcard rough"><h3>대략 짜보기</h3><p class="opsum">${esc(r.err||"")}</p><button class="second" id="rg-run" type="button" style="width:100%">다시 시도</button></div>`;
  const nS=r.days.reduce((a,D)=>a+D.list.length,0), avgT=Math.round(r.days.reduce((a,D)=>a+D.est.travel,0)/r.D), over=r.days.map((D,i)=>D.est.dur>r.cap?i+1:0).filter(Boolean);
  const tag=r.D===r.minD?"추천":r.D<r.minD?`빠듯함 · 추천 ${r.minD}일`:`여유 · 추천 ${r.minD}일`;
  const gl=g=>r.groups.length===1?"숙소":g.days.length===1?`${g.days[0]+1}일차 숙소`:`${g.days[0]+1}–${g.days[g.days.length-1]+1}일차 숙소`;
  const days=r.focus<0?r.days.map((D,i)=>[D,i]):[[r.days[r.focus],r.focus]];
  return `<div class="pcard rough"><h3>대략 짜보기 <small>${r.gerr?"직선거리 추정":"구글 이동시간"}</small></h3>${r.gerr?`<div class="pwarn">${esc(r.gerr)} · 직선거리로 추정했어요</div>`:""}
    <div class="rgd"><button type="button" data-rgd="-1" aria-label="하루 줄이기" ${r.D<=1?"disabled":""}>−</button><div><b>${r.D}일</b><small>${esc(tag)} · 하루 ${(nS/r.D).toFixed(1).replace(/\.0$/,"")}곳 · 이동 약 ${avgT}분</small></div><button type="button" data-rgd="1" aria-label="하루 늘리기" ${r.D>=Math.min(14,nS)?"disabled":""}>+</button></div>
    ${over.length?`<div class="pwarn">${over.join(", ")}일차가 하루 끝 시간(${esc(PL.R.end)})을 넘겨요</div>`:""}
    ${r.miss&&r.miss.length?`<div class="pwarn">위치를 못 찾은 곳 ${r.miss.length}곳: ${r.miss.map(x=>esc(x.name)).join(", ")}</div>`:""}
    ${r.groups.map((g,k)=>`<div class="rgh"><b>${esc(gl(g))}</b>${g.cands.length?g.cands.map((c,i)=>`<button type="button" class="rgo${i===g.sel?" on":""}" data-rgh="${k}:${i}" aria-pressed="${i===g.sel}"><span><b>${esc(c.name)}</b><small>${esc(c.address)}</small></span><i>${c.rating?`★${c.rating.toFixed(1)}${c.cnt?` (${c.cnt.toLocaleString("ko-KR")})`:""}<br>`:""}${c.dist<1?Math.round(c.dist*1000)+"m":c.dist.toFixed(1)+"km"}</i></button>`).join(""):`<p class="opsum">${esc(r.herr||"근처 숙소를 찾지 못했어요 · 아래 숙소 칸에서 직접 고르세요")}</p>`}</div>`).join("")}
    <div class="gattr">숙소 정보 Google 지도</div>
    <div class="rgchips" role="group" aria-label="날짜별 동선"><button type="button" data-rgf="-1" class="${r.focus<0?"on":""}">전체</button>${r.days.map((D,i)=>`<button type="button" data-rgf="${i}" class="${r.focus===i?"on":""}"><span class="dot" style="background:${DCOL[i%DCOL.length]}"></span>${i+1}일차</button>`).join("")}</div>
    <div class="rmap" id="rough-map" aria-label="동선 지도"></div>
    ${days.map(([D,i])=>`<div class="rgday"><h4><span class="dot" style="background:${DCOL[i%DCOL.length]}"></span>${i+1}일차 <small>${D.list.length}곳 · 이동 약 ${D.est.travel}분 · ${thm(D.est.end)} 숙소 도착</small></h4>
      <div class="opl">${D.est.rows.map(x=>x.lunch?`<div class="r"><b>${thm(x.t)}</b><span>점심<em>45분</em></span></div>`:x.back?`<div class="r"><b>${thm(x.t)}</b><span>숙소 복귀<em>${esc(x.mode)} ${x.g?"":"약 "}${x.tr}분</em></span></div>`:`<div class="r"><b>${thm(x.t)}</b><span>${esc(x.s.name)}<em>${x.tr?`${esc(x.mode)} ${x.g?"":"약 "}${x.tr}분 · `:""}체류 ${x.s.stay}분</em></span></div>`).join("")}</div>
      ${gdir(D)?`<a class="rglink" href="${esc(gdir(D))}" target="_blank" rel="noopener">구글 지도로 이날 동선 열기${D.list.length>9?" (앞 9곳)":""}</a>`:""}</div>`).join("")}
    <button class="primary" id="rg-apply" type="button" style="width:100%;min-height:50px">${esc(dayLong(PL.from||todayS()))}부터 ${r.D}일로 계획 만들기</button></div>`; }
let leafP=null, rmap=null;
const leaf=()=>leafP||(leafP=new Promise((ok,no)=>{ const B="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/";
  const l=document.createElement("link"); l.rel="stylesheet"; l.href=B+"leaflet.css"; l.integrity="sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H"; l.crossOrigin="anonymous"; document.head.append(l);
  const sc=document.createElement("script"); sc.src=B+"leaflet.js"; sc.integrity="sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH"; sc.crossOrigin="anonymous";
  sc.onload=()=>window.L?ok(window.L):no(new Error("leaflet")); sc.onerror=()=>{ leafP=null; sc.remove(); l.remove(); no(new Error("leaflet")); }; document.head.append(sc); }));
async function drawRoughMap(){ const el=$("rough-map"); if(!el||!PL||!PL.rough||!PL.rough.days) return; let L;
  try{ L=await leaf(); }catch(e){ el.innerHTML='<p class="opsum" style="padding:14px">지도를 불러오지 못했어요</p>'; return; }
  if(!el.isConnected) return; if(rmap){ try{ rmap.remove(); }catch(_){} rmap=null; }
  const r=PL.rough, all=[]; rmap=L.map(el,{zoomControl:false,scrollWheelZoom:false,zoomSnap:0.25});
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(rmap);
  r.days.forEach((D,di)=>{ const on=r.focus<0||r.focus===di, col=DCOL[di%DCOL.length], h=D.h, path=[];
    if(h&&h.lat!=null) path.push([h.lat,h.lng]);
    D.list.forEach((s,k)=>{ if(s.lat==null) return; path.push([s.lat,s.lng]); if(on) all.push([s.lat,s.lng]);
      L.marker([s.lat,s.lng],{icon:L.divIcon({className:"rpin",html:`<span style="background:${col};opacity:${on?1:.35}">${k+1}</span>`,iconSize:[26,26],iconAnchor:[13,13]}),zIndexOffset:on?500:0,keyboard:false}).addTo(rmap).bindTooltip(`${di+1}일차 ${k+1}. ${esc(s.name)}`); });
    if(h&&h.lat!=null) path.push([h.lat,h.lng]);
    if(path.length>1) L.polyline(path,{color:col,weight:on?4:2,opacity:on?.9:.3,dashArray:on?null:"4 6"}).addTo(rmap); });
  r.groups.forEach(g=>{ const c=g.cands[g.sel]; if(!c||c.lat==null) return; const on=r.focus<0||g.days.includes(r.focus); if(on) all.push([c.lat,c.lng]);
    L.marker([c.lat,c.lng],{icon:L.divIcon({className:"rpin",html:`<span class="h">${BED_I}</span>`,iconSize:[28,28],iconAnchor:[14,14]}),zIndexOffset:1000,keyboard:false}).addTo(rmap).bindTooltip(esc(c.name)); });
  const fit=()=>{ if(!rmap) return; rmap.invalidateSize(false); if(all.length) rmap.fitBounds(all,{padding:[30,30],maxZoom:15,animate:false}); else rmap.setView([37.5665,126.978],11); };
  fit(); requestAnimationFrame(()=>setTimeout(fit,60)); }
function applyRough(){ readPlanner(); const r=PL.rough; if(!r||!r.days) return; const from=PL.from||todayS(), days=[];
  for(let i=0;i<r.D;i++){ const d=new Date(from+"T00:00"); d.setDate(d.getDate()+i); days.push(stamp(d).slice(0,10)); }
  PL.from=from; PL.to=days[days.length-1]; PL.hotels={};
  const H=g=>{ const c=g.cands[g.sel]; return c?{name:c.name,address:c.address,map:c.map,pid:c.pid}:null; };
  if(r.groups.length===1){ PL.same=true; PL.hotels.all=H(r.groups[0]); }
  else { PL.same=false; r.groups.forEach(g=>{ const h=H(g); g.days.forEach(di=>{ PL.hotels[di?days[di]:"all"]=h; }); }); }
  PL.groups=r.days.map(D=>D.list); PL.groupsFor=days.join(); PL.res=null;
  genPlan().then(()=>{ const el=$("pl-res"); if(el&&PL&&PL.res) el.scrollIntoView({behavior:"smooth",block:"start"}); }); }
/* ---------- 숙소 · 경비 ---------- */
const HT="출장 숙소", CT="출장 경비";
let money={};
const tidOf=t=>t.id;
async function loadMoney(t){ const id=tidOf(t);
  try{ const [h,c]=await Promise.all([call("Google Sheets","get_values",{spreadsheetId:tsh(),range:`'${HT}'!A2:I`},true).then(vals),call("Google Sheets","get_values",{spreadsheetId:tsh(),range:`'${CT}'!A2:G`},true).then(vals)]);
    money[id]={hotels:h.map((x,i)=>({r:i+2,v:x})).filter(x=>(x.v[0]||"")===id),costs:c.map((x,i)=>({r:i+2,v:x})).filter(x=>(x.v[0]||"")===id),err:""}; }
  catch(e){ money[id]={hotels:[],costs:[],err:why(e)}; }
  if(!$("v-trip").classList.contains("hide")&&tripOpen===t.id) drawTrip(); }
const num=v=>Number(String(v??"").replace(/[^\d.-]/g,""))||0;
const won=n=>n.toLocaleString("ko-KR");
function moneyHtml(t){ const m=money[tidOf(t)]; if(!m) return `<div class="msec">숙소 · 경비</div><div class="skel" aria-hidden="true"></div>`;
  const H=m.hotels.map((x,i)=>`<button class="mrow" type="button" data-money="h" data-i="${i}"><span><b>${esc(x.v[1]||"숙소")}</b><small>${esc([x.v[3]&&x.v[4]?`${x.v[3]} → ${x.v[4]}`:"",x.v[5],x.v[7]].filter(Boolean).join(" · ")||x.v[2]||"")}</small></span><span class="amt">${x.v[6]?esc(won(num(x.v[6]))):""}</span></button>`).join("");
  let ta=0,th=0,te=0; const C=m.costs.map((x,i)=>{ const a=num(x.v[2]),h=num(x.v[3]),e=num(x.v[4]); ta+=a;th+=h;te+=e;
    return `<button class="mrow" type="button" data-money="c" data-i="${i}"><span><b>${esc(x.v[1]||"이름 없음")}</b><small>항공 ${won(a)} · 숙박 ${won(h)} · 기타 ${won(e)}${x.v[5]?" · "+esc(x.v[5]):""}</small></span><span class="amt">${won(a+h+e)}</span></button>`; }).join("");
  return `<div class="msec"><span>숙소</span><button type="button" data-money="h" data-i="">+ 숙소</button></div>${H||'<p class="tnote" style="padding:0 4px">숙소가 없어요</p>'}
    <div class="msec"><span>경비</span><button type="button" data-money="c" data-i="">+ 경비</button></div>${C||'<p class="tnote" style="padding:0 4px">경비가 없어요</p>'}
    ${m.costs.length?`<div class="mtot"><span>합계 (항공 ${won(ta)} · 숙박 ${won(th)} · 기타 ${won(te)})</span><span>${won(ta+th+te)}원</span></div>`:""}${m.err?`<p class="tnote">불러오지 못했어요 · ${esc(m.err)}</p>`:""}`; }
const MF={h:{title:"숙소",tab:HT,last:"I",f:[["숙소","text",1],["주소","text",2],["체크인","date",3],["체크아웃","date",4],["투숙","text",5],["금액","text",6],["메모","text",7]]},
          c:{title:"경비",tab:CT,last:"G",f:[["이름","text",1],["항공","text",2],["숙박","text",3],["기타","text",4],["메모","text",5]]}};
let moEd=null;
function openMoney(k,i){ const t=curTrip(); if(!t) return; const m=money[tidOf(t)]||{hotels:[],costs:[]}, list=k==="h"?m.hotels:m.costs, x=i===""?null:list[+i], D=MF[k];
  moEd={k,x,t}; $("mo-title").textContent=(x?"":"새 ")+D.title; $("mo-del").classList.toggle("hide",!x);
  $("mo-fields").innerHTML=D.f.map(([l,ty,c])=>`<label class="lab">${l}<input class="fld" data-c="${c}" type="${ty}" ${["항공","숙박","기타","금액"].includes(l)?'inputmode="numeric"':""} value="${esc(x?x.v[c]||"":"")}"></label>`).join("");
  $("ov-money").classList.remove("hide"); }
const closeMo=()=>$("ov-money").classList.add("hide");
$("mo-close").onclick=closeMo; $("ov-money").addEventListener("click",e=>{ if(e.target===$("ov-money")) closeMo(); });
$("mo-save").onclick=async()=>{ const E=moEd; if(!E) return; const D=MF[E.k], n=D.k==="c"?7:(E.k==="h"?9:7);
  const row=Array(E.k==="h"?9:7).fill(""); row[0]=tidOf(E.t); $("mo-fields").querySelectorAll("[data-c]").forEach(el=>row[+el.dataset.c]=safe(el.value.trim())); row[row.length-1]=safe(who());
  $("mo-save").disabled=true;
  try{ if(E.x) await call("Google Sheets","update_values",{spreadsheetId:tsh(),range:`'${D.tab}'!A${E.x.r}:${D.last}${E.x.r}`,values:[row]});
    else await call("Google Sheets","append_values",{spreadsheetId:tsh(),range:`'${D.tab}'!A:${D.last}`,values:[row]});
    closeMo(); await loadMoney(E.t); toast("저장했어요"); }
  catch(e){ toast("저장하지 못했어요 · "+why(e),true); }
  $("mo-save").disabled=false; };
$("mo-del").onclick=async()=>{ const E=moEd; if(!E||!E.x) return; const D=MF[E.k];
  try{ await call("Google Sheets","update_values",{spreadsheetId:tsh(),range:`'${D.tab}'!A${E.x.r}:${D.last}${E.x.r}`,values:[Array(E.k==="h"?9:7).fill("")]}); closeMo(); await loadMoney(E.t); toast("삭제했어요"); }
  catch(e){ toast("삭제하지 못했어요 · "+why(e),true); } };
/* ---------- 일정표 이미지 → 공유 (Slack 등) ---------- */
function tripImage(t,day){
  const list=t.stops.filter(s=>s.d===day), W=1080, pad=64, c=document.createElement("canvas"), x=c.getContext("2d"), F='"Apple SD Gothic Neo","Noto Sans KR",system-ui,sans-serif';
  const H=260+list.length*118+list.filter((s,i)=>i&&(s.mode||s.travel)).length*44+80; c.width=W; c.height=H;
  x.fillStyle="#f4f3f0"; x.fillRect(0,0,W,H); x.fillStyle="#ff5b14"; x.fillRect(pad,pad+6,18,18);
  const fit=(s,w)=>{ s=String(s||""); if(x.measureText(s).width<=w) return s; while(s.length&&x.measureText(s+"…").width>w) s=s.slice(0,-1); return s+"…"; };
  x.fillStyle="#17181b"; x.font=`800 54px ${F}`; x.fillText(fit(t.title,W-pad*2-40),pad+34,pad+30);
  x.font=`500 32px ${F}`; x.fillStyle="#6e7076"; x.fillText(dayLong(day)+` · 방문 ${list.filter(s=>!isExtra(s)).length}곳`,pad,pad+100);
  let y=pad+150;
  list.forEach((s,i)=>{
    if(i&&(s.mode||s.travel)){ x.fillStyle="#dcdad5"; x.fillRect(pad+26,y,4,32); x.fillStyle="#6e7076"; x.font=`500 26px ${F}`; x.fillText([s.mode,s.travel?s.travel+"분":""].filter(Boolean).join(" "),pad+50,y+26); y+=44; }
    x.fillStyle=isExtra(s)?"#e8e7e4":"#ffffff"; const r=20,h=104; x.beginPath(); x.roundRect?x.roundRect(pad,y,W-pad*2,h,r):x.rect(pad,y,W-pad*2,h); x.fill();
    x.fillStyle=s.done?"#17181b":"#ff5b14"; x.font=`800 34px ${F}`; x.fillText(s.t||"--:--",pad+28,y+48);
    x.fillStyle="#17181b"; x.font=`700 34px ${F}`; x.fillText(fit(s.name,W-pad*2-200),pad+160,y+48);
    x.fillStyle="#6e7076"; x.font=`500 25px ${F}`; x.fillText(fit([s.fixed?"고정":"",s.stay?`체류 ${s.stay}분`:"",s.hours?`영업 ${s.hours}`:"",s.address].filter(Boolean).join(" · "),W-pad*2-200),pad+160,y+84);
    y+=h+14; });
  return c; }
$("trip-img").onclick=async()=>{ const t=curTrip(); if(!t) return; const c=tripImage(t,tripDay);
  const blob=await new Promise(r=>c.toBlob(r,"image/png")); if(!blob){ toast("이미지를 만들지 못했어요",true); return; }
  const f=new File([blob],`${fileName(t.title)}_${tripDay}.png`,{type:"image/png"}), text=`${t.title} · ${dayLong(tripDay)}`;
  if(navigator.canShare&&navigator.share&&navigator.canShare({files:[f]})){ try{ await navigator.share({files:[f],text}); }catch(e){ if(e&&e.name!=="AbortError") toast("공유하지 못했어요",true); } return; }
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),4000); toast("일정표 이미지를 저장했어요"); };
$("trip-days").onclick=e=>{ const b=e.target.closest("[data-day]"); if(!b) return; tripDay=b.dataset.day; tripSel=""; drawTrip(); };
function stopOf(r){ const t=trips.find(x=>x.id===tripOpen); return t&&t.stops.find(s=>s.r===+r); }
$("trip-out").addEventListener("click",async e=>{
  if(e.target.closest("#trip-add")){ openAdd(); return; }
  if(e.target.closest("#trip-fill")){ fillDay(); return; }
  if(e.target.closest("#trip-retime")){ retimeDay(); return; }
  if(e.target.closest("#trip-opt")){ openOpt(); return; }
  if(e.target.closest("#trip-replan")){ const t=curTrip(); if(t) openPlanner(t); return; }
  const mo=e.target.closest("[data-money]"); if(mo){ openMoney(mo.dataset.money,mo.dataset.i); return; }
  const ed=e.target.closest("[data-edit]"); if(ed){ openStop(ed.dataset.edit); return; }
  const sb=e.target.closest("[data-stop]"); if(sb){ const s=stopOf(sb.dataset.stop); if(s&&!isExtra(s)){ tripSel=String(s.r); drawTrip(); } else if(s) openStop(s.r); return; }
  const sh=e.target.closest("[data-shoot]"); if(sh){ const s=stopOf(sh.dataset.shoot); if(!s) return;
    setCur({name:s.name,address:s.address,map:s.map||mapSearch(s.name,s.address)}); show(isL()?"lens":"cam"); toast(`${s.name} 촬영`); return; }
  const db=e.target.closest("[data-done]"); if(db){ const s=stopOf(db.dataset.done); if(!s) return; const t=trips.find(x=>x.id===tripOpen);
    const v=!s.done; s.done=v; db.disabled=true; drawTrip();
    try{ await putRow(s);
      ls.set(tk("trips"),trips); if(v){ const nx=curOf(t.stops.filter(x=>x.d===tripDay)); tripSel=nx?String(nx.r):""; toast(`${s.name} 완료`); } }
    catch(err){ s.done=!v; toast("완료 표시를 저장하지 못했어요 · "+why(err),true); }
    drawTrip(); }
});


/* swipe to delete */
const swrap=(k,html,cls="")=>`<div class="tsw ${cls}" data-tsw="${esc(String(k))}"><button class="tswdel" type="button" tabindex="-1" aria-hidden="true"><span>${TRASH_I}<b>삭제</b></span></button><div class="tswc">${html}</div></div>`;
let SW=null, swOpen=null, swJust=0, swEnd=0;
function swClose(){ if(!swOpen) return; const c=swOpen.querySelector(".tswc"); if(c){ c.style.transform=""; c.dataset.x=0; } const w=swOpen; w.classList.remove("open"); swOpen=null; setTimeout(()=>{ if(!w.classList.contains("open")) w.classList.remove("mv"); },240); }
function swBind(box,onDel){
  box.addEventListener("pointerdown",e=>{ const c=e.target.closest(".tswc");
    if(swOpen&&!e.target.closest(".tswdel")&&(!c||swOpen!==c.parentNode)){ swClose(); swJust=Date.now(); }
    if(!c||e.button>0||e.target.closest("input,textarea,select")) return; SW={c,x:e.clientX,y:e.clientY,id:e.pointerId,base:+c.dataset.x||0,h:false,v:0}; });
  box.addEventListener("pointermove",e=>{ if(!SW||e.pointerId!==SW.id) return; const dx=e.clientX-SW.x, dy=e.clientY-SW.y;
    if(!SW.h){ if(Math.abs(dy)>10&&Math.abs(dy)>Math.abs(dx)){ SW=null; return; } if(Math.abs(dx)<10) return; SW.h=true; SW.c.style.transition="none"; SW.c.parentNode.classList.add("mv"); try{ SW.c.setPointerCapture(e.pointerId); }catch(_){} }
    const v=Math.max(-150,Math.min(150,SW.base+dx)); SW.v=v; SW.c.style.transform=`translateX(${v}px)`; SW.c.parentNode.querySelector(".tswdel").classList.toggle("r",v<0); });
  const end=()=>{ if(!SW) return; const s=SW; SW=null; if(!s.h) return; swEnd=Date.now(); s.c.style.transition=""; const w=s.c.parentNode;
    if(Math.abs(s.v)>56){ const x=s.v>0?92:-92; s.c.style.transform=`translateX(${x}px)`; s.c.dataset.x=x; w.classList.add("open"); swOpen=w; }
    else { s.c.style.transform=""; s.c.dataset.x=0; w.classList.remove("open"); if(swOpen===w) swOpen=null; setTimeout(()=>{ if(!w.classList.contains("open")) w.classList.remove("mv"); },240); } };
  box.addEventListener("pointerup",end); box.addEventListener("pointercancel",end);
  box.addEventListener("click",e=>{ if(Date.now()-swJust<600||Date.now()-swEnd<250){ e.preventDefault(); e.stopPropagation(); return; }
    const d=e.target.closest(".tswdel"); if(d){ e.stopPropagation(); const k=d.parentNode.dataset.tsw; swOpen=null; onDel(k); return; }
    if(swOpen){ swClose(); e.preventDefault(); e.stopPropagation(); } },true);
}
async function delStop(r){ const t=trips.find(x=>x.id===tripOpen), s=t&&t.stops.find(x=>x.r===+r); if(!s) return;
  const keep={...s}; t.stops=t.stops.filter(x=>x!==s); if(tripSel===String(s.r)) tripSel="";
  if(t.stops.length) drawTrip(); else show("trips");
  try{ await clearRow(s.r); ls.set(tk("trips"),trips);
    toast(`${s.name} 삭제했어요`,false,{label:"되돌리기",fn:async()=>{ try{ await call("Google Sheets","update_values",{spreadsheetId:tsh(),range:`'${TP}'!A${keep.r}:U${keep.r}`,values:[planRow(keep,t)]}); tripsAt=0; await loadTrips(); if(!$("v-trip").classList.contains("hide")) drawTrip(); toast("되돌렸어요"); }catch(e){ toast(why(e),true); } }}); }
  catch(e){ toast(why(e),true); tripsAt=0; loadTrips(); } }
async function delTrip(id){ const t=trips.find(x=>x.id===id); if(!t) return;
  const rows=t.stops.map(s=>({...s})), src=t.src.length>0;
  if(src){ const H=ls.get(tk("thide"),[]); if(!H.includes(id)) H.push(id); ls.set(tk("thide"),H); }
  else trips=trips.filter(x=>x!==t);
  if(tripOpen===id){ tripOpen=""; ls.set(tk("tripOpen"),""); }
  drawTrips();
  try{ await Promise.all(rows.map(s=>clearRow(s.r))); if(src) t.stops=[]; ls.set(tk("trips"),trips);
    toast(`${t.title} 삭제했어요`,false,{label:"되돌리기",fn:async()=>{ try{ ls.set(tk("thide"),ls.get(tk("thide"),[]).filter(x=>x!==id));
      await Promise.all(rows.map(s=>call("Google Sheets","update_values",{spreadsheetId:tsh(),range:`'${TP}'!A${s.r}:U${s.r}`,values:[planRow(s,t)]})));
      tripsAt=0; await loadTrips(); drawTrips(); toast("되돌렸어요"); }catch(e){ toast(why(e),true); } }}); }
  catch(e){ toast(why(e),true); tripsAt=0; loadTrips(); } }
swBind($("trips-out"),delTrip); swBind($("trip-out"),delStop);
function tripsReset(){ trips=ls.get(tk("trips"),[]); tripOpen=ls.get(tk("tripOpen"),""); tripsAt=0; tripsErr=""; tripDay=""; tripSel=""; if(typeof PL!=="undefined") PL=null; }


/* ---------- 깃허브 전용: 로그인 (구글 계정 또는 팀 비밀번호) ---------- */
function drawAuth(){
  const any=!!(CFG.clientId||CFG.relayUrl);
  $("authbar").classList.toggle("hide",connected()||!any);
  $("a-google").classList.toggle("hide",!CFG.clientId); $("a-relay").classList.toggle("hide",!CFG.relayUrl);
  $("setupbar").classList.toggle("hide",any);
  $("acct").textContent=AUTH.mode==="relay"?(relayOn()?`${RELAY.name} (팀 비밀번호)`:"로그인 안 됨"):(G.email||"로그인 안 됨");
  $("logout").classList.toggle("hide",!connected());
}
function syncAuth(){ mcp=AUTH.mode==="relay"?(relayOn()?RELAY_BRIDGE:null):(signedIn()?GOOGLE_BRIDGE:null); drawAuth(); drawQueue(); }
window.onAuthLost=e=>{ if(AUTH.mode==="relay"){ relayStop(); toast((e&&e.message)||"팀 비밀번호를 다시 입력해 주세요.",true); } mcp=null; setTimeout(()=>{ drawAuth(); drawQueue(); },0); };
document.addEventListener("click",e=>{ if(e.target.closest("[data-login]")) signIn(false);
  if(e.target.closest("[data-relay]")){ $("r-name").value=RELAY.name||""; $("r-pass").value=""; $("r-msg").textContent=""; $("ov-relay").classList.remove("hide"); setTimeout(()=>($("r-name").value?$("r-pass"):$("r-name")).focus(),60); } });
$("r-close").onclick=()=>$("ov-relay").classList.add("hide");
$("ov-relay").addEventListener("click",e=>{ if(e.target.id==="ov-relay") $("ov-relay").classList.add("hide"); });
$("r-go").onclick=async()=>{
  const name=$("r-name").value.trim().slice(0,30), pass=$("r-pass").value;
  if(!name){ $("r-msg").textContent="이름을 입력해 주세요."; $("r-name").focus(); return; }
  if(!pass){ $("r-msg").textContent="팀 비밀번호를 입력해 주세요."; $("r-pass").focus(); return; }
  $("r-go").disabled=true; $("r-go").textContent="확인 중…"; $("r-msg").textContent="";
  try{ await relayStart(name,pass); $("ov-relay").classList.add("hide"); syncAuth(); load(); loadLens(); pump(); toast(`${name}님, 시작했어요`); }
  catch(e){ $("r-msg").textContent=e&&e.code==="auth"?((e.message&&!/비밀번호가 맞지/.test(e.message))?e.message:"비밀번호가 맞지 않아요."):whyGoogle(e); }
  finally{ $("r-go").disabled=false; $("r-go").textContent="시작하기"; }
};
$("r-pass").addEventListener("keydown",e=>{ if(e.key==="Enter") $("r-go").click(); });
$("logout").onclick=()=>{ signOut(); syncAuth(); };

/* ---------- 깃허브 전용: 앱 안 카메라 ---------- */
let stream=null,track=null,live=false,camTried=false,zoomSteps=[],zoomNow=1,pos=null,watching=false,ic=null,icOpt=undefined;
/* 아이폰: iOS 18.4 이상은 앱 안 카메라로 원본 해상도 사진(takePhoto), 그보다 낮으면 기본 카메라 앱 */
const IOS_DEV=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
let NATIVE_CAM=IOS_DEV&&!window.ImageCapture;
var watchId=null;
function stopPos(){ if(watchId!=null&&navigator.geolocation){ navigator.geolocation.clearWatch(watchId); } watchId=null; watching=false; }
function watchPos(){ if(watching||!navigator.geolocation) return; watching=true;
  watchId=navigator.geolocation.watchPosition(p=>{ pos={lat:+p.coords.latitude.toFixed(6),lng:+p.coords.longitude.toFixed(6),t:Date.now()}; window.flPos=pos; },()=>{},{enableHighAccuracy:false,maximumAge:60000,timeout:20000}); }
function posNow(){ return pos&&Date.now()-pos.t<180000?{lat:pos.lat,lng:pos.lng}:null; }
const camView=()=>!$("v-cam").classList.contains("hide")?"ws":!$("v-lens").classList.contains("hide")?"lens":"";
const vidOf=v=>v==="lens"?$("lvideo"):$("video");
function paintCam(){
  for(const v of["ws","lens"]){ const on=live&&camView()===v; vidOf(v).classList.toggle("hide",!on); $(v==="lens"?"lvf":"vf").querySelector(".pill").classList.toggle("hide",on); { const pb=$(v==="lens"?"lvf":"vf").querySelector(".pill b"); if(pb) pb.textContent=idled?"탭해서 카메라 켜기":"탭해서 촬영"; } $(v==="lens"?"lfsbtn":"fsbtn").classList.toggle("hide",!on); }
  drawZoom();
}
async function startCam(){
  const v=camView(); if(NATIVE_CAM||!v||document.hidden||!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia)) return;
  if(stream){ const el=fsOn?$("fsvideo"):vidOf(v); if(el.srcObject!==stream){ el.srcObject=stream; el.play().catch(()=>{}); } paintCam(); fsResume(); fsLayout(); return; }
  try{
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1920},height:{ideal:1440},frameRate:{ideal:30,max:30}},audio:false});
    if(!camView()||document.hidden){ stopCam(); return; }
    track=stream.getVideoTracks()[0]; live=true; setupZoom(); setupStill();
    const el=vidOf(camView()); el.srcObject=stream; el.play().catch(()=>{}); paintCam(); fsResume();
  }catch(e){ stream=null; live=false; if(!camTried&&e&&e.name==="NotAllowedError") toast("카메라 권한을 허용하면 앱 안에서 바로 찍을 수 있어요.",true); camTried=true; paintCam(); }
}
/* 사진 전용 촬영(ImageCapture): 영상 프레임이 아니라 카메라 최대 해상도 사진 */
async function setupStill(){ ic=null; icOpt=undefined; if(!window.ImageCapture||!track) return;
  try{ ic=new ImageCapture(track);
    if(IOS_DEV) return;
    const pc=await Promise.race([ic.getPhotoCapabilities(),new Promise((_,j)=>setTimeout(()=>j(0),2500))]);
    if(pc&&pc.imageWidth&&pc.imageWidth.max&&pc.imageHeight&&pc.imageHeight.max) icOpt={imageWidth:pc.imageWidth.max,imageHeight:pc.imageHeight.max};
  }catch(e){} }
function stopCam(){ ic=null; stopPos(); if(fsOn) closeFs(false); if(stream) stream.getTracks().forEach(t=>t.stop()); stream=null; track=null; live=false; $("video").srcObject=null; $("lvideo").srcObject=null; paintCam(); }
function syncCam(){ if(camView()&&!document.hidden&&!idled) startCam(); else stopCam(); }
/* 배터리: 카메라 화면에서 90초 동안 아무것도 안 누르면 카메라를 잠시 끔, 화면을 누르면 다시 켜짐 */
var idled=false, idleT=0, wokeAt=0;
function poke(){ clearTimeout(idleT); if(idled){ idled=false; wokeAt=Date.now(); syncCam(); }
  idleT=setTimeout(()=>{ if(live&&camView()&&!document.hidden){ idled=true; stopCam(); } },90000); }
["pointerdown","keydown"].forEach(ev=>document.addEventListener(ev,poke,true));
function setupZoom(){ zoomSteps=[];
  try{ const c=track.getCapabilities?track.getCapabilities():{}; if(c.zoom){ zoomSteps=[0.5,1,2].filter(z=>z>=c.zoom.min-0.01&&z<=c.zoom.max+0.01); zoomNow=Math.max(c.zoom.min,Math.min(1,c.zoom.max)); } }catch(e){}
  if(zoomSteps.length<2) zoomSteps=[]; }
function drawZoom(){ const html=zoomSteps.map(z=>`<button type="button" class="${Math.abs(z-zoomNow)<.01?"on":""}" data-zoom="${z}" aria-label="${z}배 줌">${z}×</button>`).join("");
  for(const v of["ws","lens"]){ const el=$(v==="lens"?"lzoom":"zoom"); el.innerHTML=html; el.classList.toggle("hide",!(live&&camView()===v&&zoomSteps.length)); }
  const fz=$("fszoom"); fz.innerHTML=html; fz.classList.toggle("hide",!(fsOn&&live&&zoomSteps.length)); }
document.addEventListener("click",async e=>{ const b=e.target.closest("[data-zoom]"); if(!b||!track) return; const z=+b.dataset.zoom; await shotChain;
  try{ await track.applyConstraints({advanced:[{zoom:z}]}); zoomNow=z; drawZoom(); }catch(err){} });
document.addEventListener("visibilitychange",()=>{ syncCam(); if(!document.hidden) pump(); });
{ const _show=show; show=function(t){ _show(t); syncCam(); }; }
/* 셔터를 빨리 연달아 눌러도 한 장씩 차례로 찍어요 (동시에 찍으면 아이폰에서 실패) */
let shotChain=Promise.resolve(), stillFails=0, stillErrShown=false;
function grab(){ const p=shotChain.then(grabOne,grabOne); shotChain=p.catch(()=>null); return p; }
const withTimeout=(pr,ms)=>Promise.race([pr,new Promise((_,j)=>setTimeout(()=>j(Object.assign(new Error("시간 초과"),{name:"Timeout"})),ms))]);
async function grabOne(){
  const v=fsOn?$("fsvideo"):vidOf(camView()); if(!v) return null; const w=v.videoWidth,h=v.videoHeight; if(!w||!h) return null;
  const fl=$(fsOn?"fsflash":camView()==="lens"?"lflash":"flash"); fl.classList.remove("go"); void fl.offsetWidth; fl.classList.add("go");
  if(navigator.vibrate) navigator.vibrate(15);
  let err=null;
  if(ic){
    /* 아이폰은 해상도를 지정하면 실패하는 경우가 있어 기본값(카메라 최대)으로만 찍어요 */
    const tries=IOS_DEV?[undefined]:(icOpt?[icOpt,undefined]:[undefined]);
    for(const opt of tries){
      try{ const b=await withTimeout(opt?ic.takePhoto(opt):ic.takePhoto(),12000);
        if(v.paused) v.play().catch(()=>{});
        if(b&&b.size>30000){ stillFails=0; return new File([b],"shot.jpg",{type:b.type||"image/jpeg"}); }
        err={name:"SmallPhoto",message:`${b?b.size:0} bytes`};
      }catch(e){ err=e; if(v.paused) v.play().catch(()=>{}); }
    }
    stillFails++;
    const code=err?(err.name||"Error")+(err.message?": "+String(err.message).slice(0,60):""):"";
    if(stillFails>=2&&IOS_DEV){ NATIVE_CAM=true; stopCam(); toast(`앱 안 원본 촬영이 계속 실패해서 기본 카메라로 바꿨어요. 다시 눌러 주세요. (${code})`,true); return null; }
    if(!stillErrShown){ stillErrShown=true; toast(`원본 촬영 실패, 이번 사진은 화면 캡처로 저장했어요. (${code})`,true); }
  }
  const c=document.createElement("canvas"); c.width=w; c.height=h; c.getContext("2d").drawImage(v,0,0,w,h);
  const blob=await new Promise(r=>c.toBlob(b=>r(b),"image/jpeg",.95));
  return blob?new File([blob],"shot.jpg",{type:"image/jpeg"}):null;
}
$("vf").onclick=$("shutter").onclick=async()=>{ if(!cur){ openPicker(); return; } watchPos(); if(!live){ if(idled||Date.now()-wokeAt<1500) return; $("cam").click(); return; } const f=await grab(); if(f) addShots([f]); };
$("lvf").onclick=$("lshutter").onclick=async()=>{ if(!cur){ openPicker(); return; } watchPos(); if(!live){ if(idled||Date.now()-wokeAt<1500) return; $("lcam").click(); return; } const f=await grab(); if(f) addLens([f]); };


/* ---------- 깃허브 전용: 전체 화면 촬영 ---------- */
var fsOn=false, fsBack=false;
const fsLens=()=>camView()==="lens";
/* 미리보기 크기를 화면에 맞춰 직접 계산 (카메라 실제 비율 그대로, 키보드·회전에도 다시 계산) */
function fsLayout(){ if(!fsOn) return; const mid=$("fs-mid"), v=$("fsvideo"), box=$("fs-view");
  const W=mid.clientWidth, H=mid.clientHeight; if(!W||!H) return;
  const ar=(v.videoWidth&&v.videoHeight)?v.videoWidth/v.videoHeight:3/4;
  let w=W, h=W/ar; if(h>H){ h=H; w=H*ar; }
  box.style.width=Math.floor(w)+"px"; box.style.height=Math.floor(h)+"px"; }
function openFs(){ if(!live||!camView()) return;
  if(document.activeElement&&document.activeElement.blur) document.activeElement.blur();   /* 키보드가 열려 있으면 닫기 */
  fsOn=true; ls.set("fl.fs",1); $("fs").classList.remove("hide");
  const nv=vidOf(camView()); if(nv) nv.srcObject=null;   /* 같은 카메라를 두 화면에 동시에 붙이지 않기 */
  const v=$("fsvideo"); v.srcObject=stream; v.play().catch(()=>{});
  if(!(history.state&&history.state.fs)) history.pushState({fs:1},""); drawFs(); drawZoom(); fsLayout(); requestAnimationFrame(fsLayout); setTimeout(fsLayout,300); }
function closeFs(remember){ if(!fsOn) return; fsOn=false; if(remember) ls.set("fl.fs",0); $("fs").classList.add("hide"); $("fsvideo").srcObject=null;
  const nv=camView()&&stream?vidOf(camView()):null; if(nv){ nv.srcObject=stream; nv.play().catch(()=>{}); }
  drawZoom(); if(history.state&&history.state.fs) history.back(); }
["loadedmetadata","resize","playing"].forEach(ev=>$("fsvideo").addEventListener(ev,fsLayout));
window.addEventListener("resize",fsLayout); window.addEventListener("orientationchange",()=>setTimeout(fsLayout,250));
if(window.visualViewport) visualViewport.addEventListener("resize",fsLayout);
function fsResume(){ if(!fsOn&&ls.get("fl.fs",0)&&live&&camView()&&$("ov-place").classList.contains("hide")) openFs(); }
window.addEventListener("popstate",()=>{ if(fsOn) closeFs(true); });
function drawFs(){
  if(!fsOn) return; const L=fsLens();
  $("fs-name").textContent=cur?cur.name:"장소를 정해 주세요";
  const ds=L?lensDrafts():myDrafts(), zd=L?ds:ds.filter(d=>d.zone===zone);
  $("fs-zones").classList.toggle("hide",L);
  if(!L) $("fs-zones").innerHTML=ZONES.map(z=>{ const n=ds.filter(x=>x.zone===z).length; return `<button type="button" class="${z===zone?"on":""}" data-fz="${esc(z)}" aria-pressed="${z===zone}">${esc(ZSHORT[z]||z)}${n?` <b>${n}</b>`:""}</button>`; }).join("");
  $("fs-strip").classList.toggle("hide",!zd.length);
  $("fs-strip").innerHTML=zd.map((d,i)=>`<div class="tw"><button class="tp" type="button" data-fd="${esc(d.id)}" aria-label="사진 ${i+1}${L?"":" 메모 쓰기"}"><img src="${okThumb(d.thumb)||d.url}" alt="">${d.note?"<u></u>":""}<i>${i+1}</i></button><button class="tdel" type="button" data-fx="${esc(d.id)}" aria-label="사진 ${i+1} 지우기"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`).join("");
  const st=$("fs-strip"); st.scrollLeft=st.scrollWidth;
  const last=ds[ds.length-1]; $("fs-album").innerHTML=last?`<img src="${okThumb(last.thumb)||last.url}" alt="">`:ALBUM;
  $("fs-upload").disabled=!ds.length; $("fs-uptext").textContent=ds.length?`올리기 ${ds.length}`:"올리기";
}
{ const _dc=drawCam; drawCam=function(){ _dc(); drawFs(); }; const _dl=drawLens; drawLens=function(){ _dl(); drawFs(); }; }
document.addEventListener("click",e=>{ if(e.target.closest("[data-fs]")){ e.stopPropagation(); openFs(); } },true);
$("fs-close").onclick=()=>closeFs(true);
$("fs-place").onclick=()=>{ fsBack=true; closeFs(false); openPicker(); };
{ const _cp=closePicker; closePicker=function(){ _cp(); if(fsBack){ fsBack=false; if(ls.get("fl.fs",0)) setTimeout(openFs,50); } }; }
$("fs-shutter").onclick=async()=>{ if(!cur){ fsBack=true; closeFs(false); openPicker(); return; } watchPos(); const f=await grab(); if(f) (fsLens()?addLens:addShots)([f]); };
$("fs-album").onclick=()=>{ if(!cur){ fsBack=true; closeFs(false); openPicker(); return; } $(fsLens()?"lpick":"pick").click(); };
$("fs-upload").onclick=()=>$(fsLens()?"lupload":"upload").click();
$("fs-zones").onclick=e=>{ const b=e.target.closest("[data-fz]"); if(!b) return; zone=b.dataset.fz; editing=false; ls.set("fl.zone",zone); drawCam(); };
$("fs-strip").onclick=e=>{ const x=e.target.closest("[data-fx]"); if(x){ const t=fsLens()?$("lstrip").querySelector(`[data-lx="${CSS.escape(x.dataset.fx)}"]`):$("strip").querySelector(`[data-x="${CSS.escape(x.dataset.fx)}"]`); if(t) t.click(); return; }
  const d=e.target.closest("[data-fd]"); if(d&&!fsLens()){ closeFs(false); sel=d.dataset.fd; editing=true; drawCam(); setTimeout(()=>$("n-text").focus(),80); } };

/* ---------- 깃허브 전용: 음성 메모 (말하면 글자로 입력) ---------- */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
const IOS=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
const ANDROID=/Android/i.test(navigator.userAgent);
var rec=null, micT=null, micWant=false, micQuiet=0, micRuns=0;
function micNow(){ return micWant?micT:null; }
/* 안드로이드는 결과가 앞 문장을 반복해서 붙여 보내는 일이 있어 겹치는 부분을 걸러요 */
function addSeg(acc,x){ x=(x||"").trim(); if(!x) return acc; if(!acc) return x;
  const a=acc.replace(/\s/g,""), b=x.replace(/\s/g,"");
  if(b.startsWith(a)) return x; if(a.endsWith(b)) return acc; return acc+" "+x; }
function micOff(){ micWant=false; micBtns(null);
  [$("video"),$("lvideo")].forEach(v=>{ if(v&&v.srcObject&&v.paused) v.play().catch(()=>{}); }); }
function stopMic(){ if(!micWant&&!rec) return; micWant=false; micBtns(null); if(rec){ rec._commit&&rec._commit(); try{rec.stop();}catch(e){} } else micOff(); }
function micFail(code,first){
  const m={
    "not-allowed": first?(IOS?"마이크 권한을 허용해 주세요. 설정 › Safari › 마이크에서 바꿀 수 있어요.":"마이크 권한을 허용해 주세요. 주소창 왼쪽 자물쇠 › 권한에서 바꿀 수 있어요."):"",
    "service-not-allowed": IOS?"아이폰 설정 › 일반 › 키보드에서 받아쓰기를 켜면 음성 메모를 쓸 수 있어요.":"이 브라우저에서는 음성 인식을 쓸 수 없어요. 크롬이나 사파리로 열어 주세요.",
    "audio-capture":"마이크를 찾지 못했어요. 다른 앱이 마이크를 쓰고 있으면 닫아 주세요.",
    "network":"인터넷이 약해서 음성 인식이 멈췄어요. 다시 눌러 주세요.",
    "language-not-supported":"이 기기에서는 한국어 음성 인식을 쓸 수 없어요."}[code];
  if(m) toast(m,true);
}
function listen(first){
  const t=micT; if(!t||!micWant) return;
  const base=t.get(); let said="", heard=false, err="", done=false;
  const r=new SR(); rec=r;
  r._commit=()=>{ if(done) return; done=true; if(said) t.set(joinSp(base,said)); else t.show(t.get()); };   /* 멈출 때 화면에 보이던 글자를 그대로 저장 */ r.lang="ko-KR"; r.interimResults=true; r.maxAlternatives=1;
  r.continuous=!ANDROID;           /* 안드로이드는 한 문장씩 듣고 자동으로 다시 시작 */
  r.onresult=e=>{ if(done) return; let fin="",tmp="";
    for(let i=0;i<e.results.length;i++){ const x=e.results[i][0].transcript; if(e.results[i].isFinal) fin=addSeg(fin,x); else tmp=addSeg(tmp,x); }
    said=addSeg(fin,tmp); if(said){ heard=true; micQuiet=0; } t.show(joinSp(base,said)); };
  r.onerror=e=>{ err=e.error||""; if(err==="no-speech"||err==="aborted") return;
    micWant=false; micFail(err,first); };
  r.onend=()=>{ if(rec===r) rec=null;
    r._commit();
    if(!heard) micQuiet++;
    if(micWant&&micT===t&&t.alive()&&micQuiet<3&&micRuns<60){ micRuns++; setTimeout(()=>{ if(micWant&&micT===t) listen(false); },120); return; }
    if(micWant&&micQuiet>=3) toast("말소리가 들리지 않아 음성 메모를 멈췄어요.");
    micOff(); };
  try{ r.start(); }catch(e){ rec=null; micOff(); if(first) toast("음성 메모를 시작하지 못했어요. 다시 눌러 주세요.",true); }
}
function startMic(t){ if(!SR) return; micT=t; micWant=true; micQuiet=0; micRuns=0; micBtns(t); listen(true); }
if(SR){ $("n-mic").classList.remove("hide"); $("s-mic").classList.remove("hide"); }

/* ---------- 깃허브 전용: 시작 ---------- */
{
  const back=readRedirect();
  if(back.startsWith("error:")&&!["error:interaction_required","error:login_required","error:consent_required"].includes(back)) setTimeout(()=>toast(`로그인하지 못했어요. 다시 시도해 주세요. (${back.slice(6)})`,true),300);
  /* 설치형 앱에서 로그인했는데 로그인 화면이 브라우저 창으로 열린 경우: 앱으로 돌아가라고 안내 */
  if(back==="ok:elsewhere"){ const o=document.createElement("div"); o.className="backapp";
    o.innerHTML=`<div><b>로그인 완료</b><p>이 창을 닫고 홈 화면의 현장 기록 앱으로 돌아가 주세요.</p><button type="button">여기서 계속 쓰기</button></div>`;
    o.querySelector("button").onclick=()=>o.remove(); document.body.appendChild(o); }
  /* 다른 창에서 로그인이 끝나면 이 창도 바로 로그인 상태로 */
  const pickUp=()=>{ if(AUTH.mode==="relay"||signedIn()||!reloadToken()) return; syncAuth(); fetchEmail().then(drawAuth); load(); loadLens(); pump(); toast("로그인됨"); };
  window.addEventListener("storage",e=>{ if(e.key==="fl.tok") pickUp(); });
  document.addEventListener("visibilitychange",()=>{ if(!document.hidden) pickUp(); });
  window.addEventListener("focus",pickUp);
  let tried=""; try{ tried=sessionStorage.getItem("fl.silentTried")||""; }catch(e){}
  if(AUTH.mode!=="relay"&&!signedIn()&&CFG.clientId&&G.email&&navigator.onLine&&!back&&!tried) signIn(true);
  syncAuth(); syncCam();
  if(mcp){ if(AUTH.mode!=="relay"&&(back.startsWith("ok")||!G.email)) fetchEmail().then(drawAuth); load(); loadLens(); pump(); }
  if("serviceWorker" in navigator&&location.protocol==="https:") navigator.serviceWorker.register("sw.js").catch(()=>{});
}
}