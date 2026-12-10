{
const DEF={sheet:CFG.sheetId,folder:CFG.folderId,lensSheet:CFG.lensSheetId,lensFolder:CFG.lensFolderId};
const LT="사진";
const PT="기록",ST="매장";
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
let cur=ls.get("fl.cur",null),localPlaces=ls.get("fl.places",[]),customFeat=ls.get("fl.feat",[]);
let zone=ls.get("fl.zone",ZONES[1]),filter="all"; if(!ZONES.includes(zone)) zone=ZONES[1];
let drafts=[],sel=null,queue=[],idbOk=true,pumping=false,retryTimer=null,progress="";
let sv=null,lastShot=null,editing=false;

let tt=0;function toast(m,err){const t=$("toast");t.textContent=m;t.classList.toggle("err",!!err);t.classList.remove("hide");clearTimeout(tt);tt=setTimeout(()=>t.classList.add("hide"),err?7000:2600);}
function why(e){ return whyGoogle(e); }
async function call(server,tool,input,read){
  if(!mcp) throw {code:"not_granted"};
  try{return await mcp.callTool(server,tool,input,read?{cache:false}:undefined);}
  catch(e){ if(read&&e&&e.retryable){await new Promise(r=>setTimeout(r,(e.retryAfterMs||800)+Math.random()*600));return await mcp.callTool(server,tool,input,{cache:false});} throw e; }
}
const vals=r=>(r&&r.payload&&r.payload.values)||[];

/* views */
function show(t){
  for(const v of["home","cam","arch","store","lens","larch"]) $("v-"+v).classList.toggle("hide",t!==v);
  $("tabs").classList.toggle("hide",t==="store"||t==="home");
  const isArch=t==="arch"||t==="larch";
  $("tab-cam").setAttribute("aria-selected",!isArch); $("tab-arch").setAttribute("aria-selected",isArch);
  $("archicon").setAttribute("fill",isArch?"currentColor":"none");
  if(t==="arch"){ render(); if(mcp&&Date.now()-loadedAt>60000) load(); }
  if(t==="cam") drawCam();
  if(t==="lens") drawLens();
  if(t==="larch"){ renderLens(); if(mcp&&Date.now()-lensLoadedAt>60000) loadLens(); }
  if(t==="home") drawHome();
  micGuard();
}
$("tab-cam").onclick=()=>show(mode==="lens"?"lens":"cam"); $("tab-arch").onclick=()=>show(mode==="lens"?"larch":"arch");
document.addEventListener("click",e=>{ if(e.target.closest("[data-home]")){ stopMic(); show("home"); } });
$("v-home").addEventListener("click",e=>{ const b=e.target.closest("[data-mode]"); if(!b) return; mode=b.dataset.mode; ls.set("fl.mode",mode); show(mode==="lens"?"lens":"cam"); });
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
function pending(){ return queue.filter(b=>b.mode!=="lens").flatMap(b=>b.shots.map(s=>({id:s.id,when:s.when,name:b.place.name,address:b.place.address||"",map:b.place.map||"",zone:s.zone,note:s.note,thumb:s.thumb,blob:s.blob,pending:true}))); }
function photosOf(name){ return [...pending(),...rows].filter(p=>p.name===name).sort((a,b)=>b.when.localeCompare(a.when)); }
function places(){
  const m=new Map();
  const add=(p,when)=>{ if(!p||!p.name) return; const o=m.get(p.name)||{name:p.name,address:"",map:"",n:0,last:""};
    if(p.address&&!o.address) o.address=p.address; if(p.map&&!o.map) o.map=p.map; if(when){o.n++; if(when>o.last) o.last=when;} m.set(p.name,o); };
  [...pending(),...rows].forEach(r=>add(r,r.when)); Object.values(storeTab).forEach(s=>add(s)); localPlaces.forEach(p=>add(p)); drafts.forEach(d=>{ if(d.mode!=="lens") add(d.place); }); if(cur) add(cur);
  return [...m.values()].sort((a,b)=>(b.last||"").localeCompare(a.last||""));
}
function setCur(p){ cur={name:p.name.trim(),address:(p.address||"").trim(),map:httpsOnly(p.map)}; ls.set("fl.cur",cur);
  if(!localPlaces.some(x=>x.name===cur.name)){ localPlaces=[cur,...localPlaces].slice(0,40); ls.set("fl.places",localPlaces); }
  sel=null; drawCam(); }

/* camera */
const myDrafts=()=>cur?drafts.filter(d=>d.mode!=="lens"&&d.place&&d.place.name===cur.name):[];
const lensDrafts=()=>drafts.filter(d=>d.mode==="lens");
function drawCam(){
  const ds=myDrafts();
  $("curname").textContent=cur?cur.name:"장소를 정해 주세요";
  $("cursub").textContent=cur?"안경원 답사 진행 중"+(ds.length?` · 올리기 전 ${ds.length}장`:""):""; $("cursub").classList.toggle("hide",!cur);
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
$("zones").onclick=e=>{ const b=e.target.closest("[data-z]"); if(!b) return; zone=b.dataset.z; editing=false; ls.set("fl.zone",zone); drawCam(); };
$("placecard").onclick=()=>openPicker();
$("strip").onclick=async e=>{
  const x=e.target.closest("[data-x]");
  if(x){ const i=drafts.findIndex(d=>d.id===x.dataset.x); if(i>=0){ URL.revokeObjectURL(drafts[i].url); await unsaveDraft(drafts[i].id); if(sel===drafts[i].id) sel=null; drafts.splice(i,1); } drawCam(); return; }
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
function thumbOf(img){for(const[m,q]of[[240,.62],[200,.5],[160,.45]]){const d=canvasOf(img,m).toDataURL("image/jpeg",q);if(d.length<40000)return d;}return "";}
async function addShots(files){
  if(!files||!files.length) return;
  if(!cur){ toast("먼저 장소를 정해 주세요.",true); openPicker(); return; }
  for(const f of[...files]){ if(!f.type.startsWith("image/")) continue;
    try{ const img=await loadImg(f),gps=readGps(await f.slice(0,262144).arrayBuffer())||posNow();
      const blob=await new Promise(r=>canvasOf(img,1600).toBlob(b=>r(b),"image/jpeg",.82));
      const d={id:uid("P"),mode:"ws",when:stampS(new Date()),place:{...cur},zone,note:"",gps,thumb:thumbOf(img),blob,url:URL.createObjectURL(blob)};
      img.src=""; drafts.push(d); await saveDraft(d); sel=d.id;
    }catch(e){ toast(e.message,true); } }
  drawCam();
}
$("vf").onclick=$("shutter").onclick=()=>{ if(!cur){ openPicker(); return; } ls.set("fl.capAt",Date.now()); $("cam").click(); };
$("album").onclick=()=>{ if(!cur){ openPicker(); return; } $("pick").click(); };
$("cam").onchange=e=>{ ls.set("fl.capAt",0); addShots(e.target.files); e.target.value=""; };
$("pick").onchange=e=>{ addShots(e.target.files); e.target.value=""; };

/* upload */
$("upload").onclick=async()=>{
  const ds=myDrafts(); if(!ds.length) return;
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
function openPicker(){ $("p-q").value=""; $("p-paste").value=""; $("p-prev").classList.add("hide"); $("ov-place").classList.remove("hide"); drawPicker(); setTimeout(()=>$("p-q").focus(),60); }
function closePicker(){ $("ov-place").classList.add("hide"); }
function similar(name){ const n=norm(name); if(!n) return null; return places().find(p=>{const m=norm(p.name);return m===n||(n.length>=3&&(m.includes(n)||n.includes(m)));}); }
function drawPicker(){
  const q=$("p-q").value.trim(),n=norm(q),all=places();
  const list=(n?all.filter(p=>norm(p.name+p.address).includes(n)):all).slice(0,8);
  $("p-res").innerHTML=list.map(p=>{ const dn=drafts.filter(d=>d.mode!=="lens"&&d.place&&d.place.name===p.name).length;
    return `<button type="button" data-p="${esc(p.name)}" class="${cur&&cur.name===p.name?"on":""}"><b>${esc(p.name)}</b><span>${esc(p.address||"주소 없음")}${p.n?` · 사진 ${p.n}장`:""}${dn?` · 올리기 전 ${dn}장`:""}</span></button>`; }).join("");
  $("p-gmap").href=q?`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`:"https://www.google.com/maps";
  $("p-gmaptext").textContent=q?`구글 맵에서 '${q.slice(0,20)}' 찾기`:"구글 맵 열기";
  const exact=all.find(p=>p.name===q),sim=!exact&&similar(q);
  $("p-create").disabled=!q||!!exact; $("p-create").textContent=!q?"새 장소 만들기":exact?"이미 있는 장소":`'${q.slice(0,24)}' 만들기`;
  $("p-sim2").classList.toggle("hide",!sim);
  if(sim) $("p-sim2").innerHTML=`<span>비슷한 매장: <b>${esc(sim.name)}</b></span><button class="second" type="button" data-p="${esc(sim.name)}">이 매장 쓰기</button>`;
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
$("p-q").oninput=drawPicker;
$("p-paste").oninput=()=>{
  const p=parseShare($("p-paste").value);
  if(!p.name&&!p.map){$("p-prev").classList.add("hide");return;}
  $("p-prev").classList.remove("hide"); $("p-name").value=p.name; $("p-addr").value=p.address;
  $("p-link").textContent=p.map?"지도 링크: "+p.map:"지도 링크를 찾지 못했어요"; $("p-link").href=p.map||"#"; $("p-link").dataset.u=p.map;
  if(!p.name) $("p-name").focus();
  const sim=similar(p.name); $("p-sim").classList.toggle("hide",!sim||sim.name===p.name);
  if(sim&&sim.name!==p.name) $("p-sim").innerHTML=`<span>비슷한 매장: <b>${esc(sim.name)}</b></span><button class="second" type="button" data-p="${esc(sim.name)}">이 매장 쓰기</button>`;
};
$("p-use").onclick=()=>{ const name=$("p-name").value.trim(); if(!name){toast("장소 이름을 입력해 주세요.",true);$("p-name").focus();return;}
  const ex=places().find(p=>p.name===name); setCur({name,address:$("p-addr").value.trim()||(ex&&ex.address)||"",map:$("p-link").dataset.u||(ex&&ex.map)||""}); closePicker(); };
$("p-create").onclick=()=>{ const q=$("p-q").value.trim(); if(!q) return; setCur({name:q}); closePicker(); };
$("ov-place").addEventListener("click",e=>{ const b=e.target.closest("[data-p]"); if(b){ const p=places().find(x=>x.name===b.dataset.p); if(p){setCur(p);closePicker();} } });
$("p-close").onclick=closePicker;

/* storage */
const DB={db:null,
  open(){ if(this.db) return Promise.resolve(this.db); return new Promise((res,rej)=>{ const r=indexedDB.open("fieldlog",2); r.onupgradeneeded=()=>{ const db=r.result; if(!db.objectStoreNames.contains("outbox")) db.createObjectStore("outbox",{keyPath:"id"}); if(!db.objectStoreNames.contains("drafts")) db.createObjectStore("drafts",{keyPath:"id"}); }; r.onsuccess=()=>{this.db=r.result;res(r.result)}; r.onerror=()=>rej(r.error); }); },
  async run(store,mode,fn){ const db=await this.open(); return new Promise((res,rej)=>{ const t=db.transaction(store,mode),q=fn(t.objectStore(store)); t.oncomplete=()=>res(q&&q.result); t.onerror=()=>rej(t.error); }); }};
async function persist(it){ if(!idbOk) return; try{ await DB.run("outbox","readwrite",s=>s.put(it)); }catch(e){ idbOk=false; } }
async function unpersist(id){ if(!idbOk) return; try{ await DB.run("outbox","readwrite",s=>s.delete(id)); }catch(e){} }
async function saveDraft(d){ if(!idbOk) return; const {url,...rest}=d; try{ await DB.run("drafts","readwrite",s=>s.put(rest)); }catch(e){ idbOk=false; } }
async function unsaveDraft(id){ if(!idbOk) return; try{ await DB.run("drafts","readwrite",s=>s.delete(id)); }catch(e){} }
async function restore(){ await restoreInner(); drawLens(); drawHome(); renderLens(); }
async function restoreInner(){
  try{
    const q=await DB.run("outbox","readonly",s=>s.getAll());
    queue=(q||[]).filter(x=>x&&(x.place||x.mode==="lens")).map(x=>{ if(x.shots) return x;
      const shots=(x.photos||[]).map((blob,i)=>({id:x.id+"_"+(i+1),when:x.when,zone:x.zone||"",note:i===0?(x.memo||x.comment||""):"",gps:x.gps||null,thumb:i===0?(x.thumb||""):"",blob}));
      return {id:x.id,when:x.when,place:x.place,shots,ids:x.ids||[],links:x.links||[],storeOk:false,tried:false,err:"",hold:false}; }).filter(x=>x.shots.length).sort((a,b)=>a.id.localeCompare(b.id));
    const d=await DB.run("drafts","readonly",s=>s.getAll());
    drafts=(d||[]).filter(x=>x&&x.blob&&(x.place||x.mode==="lens")).map(x=>Object.assign(x,{url:URL.createObjectURL(x.blob)})).sort((a,b)=>a.when.localeCompare(b.when));
  }catch(e){ idbOk=false; }
  drawQueue(); drawCam(); render(); pump();
}

/* sending */
function toB64(blob){return new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(String(fr.result).split(",")[1]);fr.readAsDataURL(blob);});}
async function sendBatch(b){
  if(fileArgs===null){ try{ fileArgs=!!(await mcp.listTools()).fileArgs; }catch(e){ fileArgs=false; } }
  if(b.mode==="lens") return sendLens(b);
  for(let i=b.ids.length;i<b.shots.length;i++){
    progress=`사진 ${i+1}/${b.shots.length}`; drawQueue();
    const s=b.shots[i],content=fileArgs?{$file:{data:s.blob,name:`photo${i+1}.jpg`,type:"image/jpeg"}}:await toB64(s.blob);
    const r=await call("Google Drive","create_file",{title:`${b.place.name}_${ZSHORT[s.zone]||"사진"}_${s.when.replace(/[-: ]/g,"")}.jpg`,contentMimeType:"image/jpeg",parentId:cfg.folder,disableConversionToGoogleType:true,base64Content:content});
    const p=r.payload||{}; if(!p.id) throw {code:"tool_error",server:"Google Drive",message:"업로드 결과에 파일 ID가 없어요"};
    b.ids.push(p.id); b.links.push(httpsOnly(p.viewUrl)||`https://drive.google.com/file/d/${p.id}/view`); await persist(b);
  }
  progress="시트에 기록 중"; drawQueue();
  if(!b.storeOk){
    const names=vals(await call("Google Sheets","get_values",{spreadsheetId:cfg.sheet,range:`${ST}!A2:A`},true)).map(c=>c[0]);
    if(!names.includes(b.place.name)) await call("Google Sheets","append_values",{spreadsheetId:cfg.sheet,range:`${ST}!A1`,values:[[safe(b.place.name),safe(b.place.address||""),b.place.map||"","","","",stamp(new Date()),G.email||""]]});
    if(!storeTab[b.place.name]) storeTab[b.place.name]={name:b.place.name,address:b.place.address||"",map:b.place.map||"",grade:"",feats:[],memo:"",r:0};
    b.storeOk=true; await persist(b);
  }
  if(b.tried){ const ids=vals(await call("Google Sheets","get_values",{spreadsheetId:cfg.sheet,range:`${PT}!A2:A`},true)).map(c=>c[0]); if(ids.includes(b.shots[0].id)) return; }
  b.tried=true; await persist(b);
  await call("Google Sheets","append_values",{spreadsheetId:cfg.sheet,range:`${PT}!A1`,values:b.shots.map((s,i)=>[s.id,s.when.slice(0,16),safe(b.place.name),safe(b.place.address||""),b.place.map||"",s.zone,safe(s.note||""),s.gps?s.gps.lat:"",s.gps?s.gps.lng:"",b.links[i],b.ids[i],s.thumb||"",G.email||""])});
}
async function sendLens(b){
  for(let i=b.ids.length;i<b.shots.length;i++){
    progress=`사진 ${i+1}/${b.shots.length}`; drawQueue();
    const s=b.shots[i],content=fileArgs?{$file:{data:s.blob,name:`photo${i+1}.jpg`,type:"image/jpeg"}}:await toB64(s.blob);
    const r=await call("Google Drive","create_file",{title:`렌즈_${s.when.replace(/[-: ]/g,"")}_${i+1}.jpg`,contentMimeType:"image/jpeg",parentId:cfg.lensFolder,disableConversionToGoogleType:true,base64Content:content});
    const p=r.payload||{}; if(!p.id) throw {code:"tool_error",server:"Google Drive",message:"업로드 결과에 파일 ID가 없어요"};
    b.ids.push(p.id); b.links.push(httpsOnly(p.viewUrl)||`https://drive.google.com/file/d/${p.id}/view`); await persist(b);
  }
  progress="시트에 기록 중"; drawQueue();
  if(b.tried){ const ids=vals(await call("Google Sheets","get_values",{spreadsheetId:cfg.lensSheet,range:`${LT}!A2:A`},true)).map(c=>c[0]); if(ids.includes(b.shots[0].id)) return; }
  b.tried=true; await persist(b);
  await call("Google Sheets","append_values",{spreadsheetId:cfg.lensSheet,range:`${LT}!A1`,values:b.shots.map((s,i)=>[s.id,s.when.slice(0,16),b.id,s.gps?s.gps.lat:"",s.gps?s.gps.lng:"",b.links[i],b.ids[i],s.thumb||"",G.email||""])});
}
async function pump(){
  if(pumping||!mcp) return; pumping=true; clearTimeout(retryTimer);
  try{
    while(queue.length){
      const b=queue[0]; if(b.hold) break;
      try{
        await sendBatch(b); queue.shift(); await unpersist(b.id);
        if(b.mode==="lens"){ b.shots.forEach((s,i)=>{ lensRows.unshift({id:s.id,when:s.when.slice(0,16),batch:b.id,link:b.links[i],fileId:b.ids[i],r:-1}); if(s.thumb) thumbs[s.id]=s.thumb; }); lensLoadedAt=0; toast(`렌즈 사진 ${b.shots.length}장 올라감`); renderLens(); drawHome(); continue; }
        b.shots.forEach((s,i)=>{ rows.unshift({id:s.id,when:s.when.slice(0,16),name:b.place.name,address:b.place.address||"",map:b.place.map||"",zone:s.zone,note:s.note,link:b.links[i],fileId:b.ids[i],r:-1}); if(s.thumb) thumbs[s.id]=s.thumb; });
        loadedAt=0; toast(`${b.place.name} 사진 ${b.shots.length}장 올라감`); render(); if(sv) drawStore();
      }catch(e){
        const soft=!!(e&&(e.retryable||["server_unavailable","upstream_error","rate_limited","cancelled","auth","not_granted","network"].includes(e.code)));
        b.err=why(e); b.hold=!soft; await persist(b);
        if(soft) retryTimer=setTimeout(pump,30000); else toast(b.err,true);
        break;
      }
    }
  } finally { pumping=false; progress=""; drawQueue(); drawCam(); drawLens(); drawHome(); }
}
function drawQueue(){ if(typeof drawHome==="function") try{drawHome()}catch(e){}

  const n=queue.reduce((a,b)=>a+b.shots.length,0),bad=queue.find(q=>q.hold);
  const label=!mcp&&!n?(CFG.clientId?"로그인 필요":"설정 필요"):progress?"올리는 중…":n?(bad?`업로드 멈춤 ${n}`:`업로드 대기 ${n}`):"모두 올라감";
  document.querySelectorAll(".qchip").forEach(c=>{ c.querySelector(".qt").textContent=label; c.classList.toggle("busy",!!(n&&!bad)); c.classList.toggle("err",!!bad); });
  $("q-note").textContent=!n?"모두 올라감":idbOk?"":"새로고침하면 대기열이 사라져요. 올라갈 때까지 열어 두세요.";
  $("q-list").innerHTML=queue.map((b,i)=>{ const st=i===0&&progress?progress:b.err?b.err:"대기 중"; const t=okThumb(b.shots[0]&&b.shots[0].thumb);
    return `<div class="qi">${t?`<img src="${t}" alt="">`:`<span class="ph0"></span>`}<div><b>${esc(b.mode==="lens"?"렌즈 오퍼레이션":b.place.name)}</b><p>${esc(b.when)} · 사진 ${b.shots.length}장${b.ids.length?` (${b.ids.length}장 올라감)`:""}</p><div class="st${b.err?" err":""}">${esc(st)}</div><div class="act"><button type="button" data-retry="${esc(b.id)}">다시 시도</button><button type="button" data-del="${esc(b.id)}">지우기</button></div></div></div>`; }).join("");
}
document.addEventListener("click",e=>{ if(e.target.closest("[data-q]")){ drawQueue(); $("ov-queue").classList.remove("hide"); } });
$("q-close").onclick=()=>$("ov-queue").classList.add("hide");
$("q-list").onclick=async e=>{
  const r=e.target.closest("[data-retry]"),d=e.target.closest("[data-del]");
  if(r){ const b=queue.find(q=>q.id===r.dataset.retry); if(b){b.hold=false;b.err="";await persist(b);} drawQueue(); pump(); }
  if(d){ if(d.dataset.sure!=="1"){ d.dataset.sure="1"; d.textContent="한 번 더 누르면 삭제"; return; }
    const i=queue.findIndex(q=>q.id===d.dataset.del); if(i>=0){ if(i===0&&pumping){toast("올리는 중에는 지울 수 없어요.",true);return;} const [b]=queue.splice(i,1); await unpersist(b.id);} drawQueue(); drawCam(); render(); }
};
window.addEventListener("online",()=>pump());
document.addEventListener("visibilitychange",()=>{ if(!document.hidden) pump(); });

/* archive */
async function load(){
  if(!mcp) return;
  try{
    const [pr,sr]=await Promise.all([
      call("Google Sheets","get_values",{spreadsheetId:cfg.sheet,range:`${PT}!A2:K`},true),
      call("Google Sheets","get_values",{spreadsheetId:cfg.sheet,range:`${ST}!A2:G`},true)]);
    rows=vals(pr).map((c,i)=>({id:c[0]||"",when:c[1]||"",name:c[2]||"",address:c[3]||"",map:httpsOnly(c[4]),zone:c[5]||"",note:c[6]||"",lat:c[7]||"",lng:c[8]||"",link:httpsOnly((c[9]||"").split("\n")[0]),fileId:(c[10]||"").split(",")[0],r:i+2})).filter(x=>x.id&&x.name).reverse();
    storeTab={}; vals(sr).forEach((c,i)=>{ if(c[0]) storeTab[c[0]]={name:c[0],address:c[1]||"",map:httpsOnly(c[2]),grade:(c[3]||"").trim().toUpperCase(),feats:(c[4]||"").split(",").map(s=>s.trim()).filter(Boolean),memo:c[5]||"",updated:c[6]||"",r:i+2}; });
    loadedAt=Date.now(); render(); drawCam(); if(sv) drawStore(); loadThumbs();
  }catch(e){ toast(why(e),true); render(); }
}
async function loadThumbs(){
  const need=rows.filter(x=>x.r>0&&!(x.id in thumbs)); if(!need.length) return;
  const rs=need.map(x=>x.r),lo=Math.min(...rs),hi=Math.max(...rs);
  for(let a=lo;a<=hi;a+=30){ const b=Math.min(hi,a+29);
    try{ const [r,r2]=await Promise.all([call("Google Sheets","get_values",{spreadsheetId:cfg.sheet,range:`${PT}!A${a}:A${b}`},true),call("Google Sheets","get_values",{spreadsheetId:cfg.sheet,range:`${PT}!L${a}:L${b}`},true)]);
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
function district(a){ if(!a) return ""; const m=a.match(/(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충청북|충북|충청남|충남|전라북|전북|전라남|전남|경상북|경북|경상남|경남|제주)\S*\s+(\S+?(?:구|시|군))(?=\s|$)/); if(m) return m[1].slice(0,2)+" "+m[2]; return a.split(/\s+/).slice(0,2).join(" "); }
const tOf=p=>okThumb(p.thumb)||thumbs[p.id]||"";
function stores(){
  const m=new Map();
  const get=k=>{ if(!m.has(k)) m.set(k,{name:k,photos:[]}); return m.get(k); };
  [...pending(),...rows].forEach(p=>get(p.name).photos.push(p));
  Object.keys(storeTab).forEach(k=>get(k));
  return [...m.values()].map(s=>{ const t=storeTab[s.name]||{}; s.photos.sort((a,b)=>b.when.localeCompare(a.when));
    s.grade=t.grade||""; s.feats=t.feats||[]; s.memo=t.memo||"";
    s.address=t.address||(s.photos.find(p=>p.address)||{}).address||""; s.map=t.map||(s.photos.find(p=>p.map)||{}).map||"";
    s.last=[s.photos[0]&&s.photos[0].when,t.updated].filter(Boolean).sort().pop()||"";
    s.pending=s.photos.filter(p=>p.pending).length;
    const zc={}; s.photos.forEach(p=>{ if(p.zone) zc[p.zone]=(zc[p.zone]||0)+1; }); s.zc=zc;
    s.thumbs=s.photos.map(tOf).filter(Boolean).slice(0,3); return s; }).sort((a,b)=>b.last.localeCompare(a.last));
}
function render(){
  const all=stores(), cnt=k=>all.filter(s=>s.grade===k).length;
  $("filters").innerHTML=[["all",`전체 ${all.length}`,""],["A","입점 추천 A",""],["B","검토 중 B","b"],["C","보류 C","cc"]].map(([k,t,c])=>`<button class="f ${c}${filter===k?" on":""}" type="button" data-f="${k}" aria-pressed="${filter===k}">${t}${k!=="all"&&cnt(k)?` ${cnt(k)}`:""}</button>`).join("");
  const q=$("q").value.trim().toLowerCase();
  const list=all.filter(s=>(filter==="all"||s.grade===filter)&&(!q||(s.name+" "+s.address+" "+s.feats.join(" ")+" "+s.memo+" "+s.photos.map(p=>p.note).join(" ")).toLowerCase().includes(q)));
  if(!list.length){ $("out").innerHTML=all.length?`<p class="empty">조건에 맞는 매장이 없어요</p>`:`<div class="empty"><p style="margin:0 0 14px">아직 올린 매장이 없어요</p><button class="save" type="button" id="gocam" style="flex:none;padding:0 22px;min-height:42px">촬영하기</button></div>`; return; }
  $("out").innerHTML=list.map(s=>{ const g=gradeOf(s.grade);
    const zl=ZONES.filter(z=>s.zc[z]).map(z=>`${ZSHORT[z]} ${s.zc[z]}`).join(" · ");
    const right=[district(s.address),s.last?rel(s.last):""].filter(Boolean).join(" · ");
    return `<button class="pc" type="button" data-store="${esc(s.name)}"><div class="ph">${g?`<span class="gb g${g[0]}">${g[2]}</span>`:`<span class="gb g0">기록 전</span>`}<h3>${esc(s.name)}</h3><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--mute);flex:none" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></div>
      <div class="pl">${esc(zl||"사진 없음")}${right?` <span>· ${esc(right)}</span>`:""}</div>
      ${s.thumbs.length?`<div class="thumbs">${s.thumbs.map(t=>`<i style="background-image:url('${t}')"></i>`).join("")}</div>`:""}
      ${s.feats.length?`<div class="hts">${s.feats.slice(0,4).map(f=>`<span>#${esc(f.replace(/\s|있음/g,""))}</span>`).join("")}</div>`:""}
      <div class="pf">${s.pending?`<span class="wait">업로드 대기 ${s.pending}</span>`:`<span><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z"/><path d="M9 13.5l2 2 4-4"/></svg>업로드 완료</span>`}<span>사진 ${s.photos.length}장</span></div></button>`; }).join("");
}
$("filters").onclick=e=>{ const b=e.target.closest("[data-f]"); if(!b) return; filter=b.dataset.f; render(); };
$("searchbtn").onclick=()=>{ $("searchbox").classList.toggle("hide"); if(!$("searchbox").classList.contains("hide")) $("q").focus(); };
$("q").oninput=render;
$("reload").onclick=()=>{ thumbs={}; load(); };
$("out").onclick=e=>{ if(e.target.id==="gocam"){ show("cam"); return; } const c=e.target.closest("[data-store]"); if(c) openStore(c.dataset.store); };

/* store: survey record */
function openStore(name){
  const s=stores().find(x=>x.name===name); if(!s) return;
  sv={name,idx:0,grade:s.grade,feats:new Set(s.feats),memo:s.memo,dirty:false};
  $("s-memo").value=s.memo; autosize(); $("s-partial").textContent="";
  show("store"); drawStore(); document.querySelector("#v-store .sbody").scrollTop=0;
}
let blobUrls=[];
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
  $("cnt").classList.toggle("hide",!has); $("cnt").textContent=`${sv.idx+1}/${ps.length}`;
  $("cap").classList.toggle("hide",!(has&&p.note)); if(has) $("cap").textContent=p.note||"";
  $("prev").classList.toggle("hide",ps.length<2); $("next").classList.toggle("hide",ps.length<2);
  $("s-pname").textContent=s.name;
  const map=httpsOnly(s.map); $("s-map").classList.toggle("hide",!map); if(map) $("s-map").href=map;
  $("s-grade").innerHTML=GRADES.map(([k,t])=>`<button type="button" class="${sv.grade===k?"on":""}" data-g="${k}" aria-pressed="${sv.grade===k}">${t}</button>`).join("");
  const feats=[...new Set([...BASE_FEAT,...customFeat,...sv.feats])];
  $("s-feat").innerHTML=feats.map(f=>`<button class="c ft${sv.feats.has(f)?" on":""}" type="button" data-f="${esc(f)}" aria-pressed="${sv.feats.has(f)}">${esc(f)}</button>`).join("")+`<button class="c add" type="button" id="s-newfeat">+ 추가</button>`;
  $("s-pcount").textContent=`사진 ${ps.length}장`;
  $("s-photos").innerHTML=ps.map((x,i)=>{ const t=x.pending?"":tOf(x); return `<button type="button" class="${i===sv.idx?"on":""}" data-i="${i}" aria-label="${esc(x.zone||"")} 사진 ${i+1}" style="${t?`background-image:url('${t}')`:""}">${x.pending?`<u>대기</u>`:""}<i>${esc(ZSHORT[x.zone]||"")}</i></button>`; }).join("");
  ps.forEach((x,i)=>{ if(x.pending&&x.blob){ const b=$("s-photos").children[i]; if(b){ const u=URL.createObjectURL(x.blob); blobUrls.push(u); b.style.backgroundImage=`url('${u}')`; } } });
  $("s-save").disabled=!sv.dirty;
  if(has&&!p.pending&&p.fileId&&!full[p.id]) fetchFull(p);
}
const inflight={};
async function fetchFull(p){
  if(!mcp||inflight[p.id]) return; inflight[p.id]=1;
  try{ const r=await call("Google Drive","download_file_content",{fileId:p.fileId},true);
    let src=""; for(const b of(r&&r.content)||[]){ if(b.type==="image"&&b.data){src=`data:${b.mimeType||"image/jpeg"};base64,${b.data}`;break;} if(b.type==="resource"&&b.resource&&b.resource.blob){src=`data:${b.resource.mimeType||"image/jpeg"};base64,${b.resource.blob}`;break;} }
    if(src&&/^data:image\/(jpeg|png|webp);base64,/.test(src)){ full[p.id]=src; if(sv) drawStore(); }
  }catch(e){} finally{ delete inflight[p.id]; }
}
function step(d){ if(!sv) return; const n=photosOf(sv.name).length; if(n<2) return; sv.idx=(sv.idx+d+n)%n; drawStore(); }
$("prev").onclick=()=>step(-1); $("next").onclick=()=>step(1);
let tx=null; $("shot").addEventListener("touchstart",e=>{tx=e.touches[0].clientX},{passive:true});
$("shot").addEventListener("touchend",e=>{ if(tx==null) return; const dx=e.changedTouches[0].clientX-tx; tx=null; if(Math.abs(dx)>40) step(dx<0?1:-1); });
$("s-photos").onclick=e=>{ const b=e.target.closest("[data-i]"); if(!b) return; sv.idx=+b.dataset.i; drawStore(); };
function dirty(){ sv.dirty=true; $("s-save").disabled=false; }
$("s-grade").onclick=e=>{ const b=e.target.closest("[data-g]"); if(!b||!sv) return; sv.grade=sv.grade===b.dataset.g?"":b.dataset.g; dirty(); drawStore(); };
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
$("s-close").onclick=async()=>{ if(!await leaveStore()) return; sv=null; blobUrls.forEach(u=>URL.revokeObjectURL(u)); blobUrls=[]; show("arch"); };
$("s-more").onclick=$("addphoto").onclick=async()=>{ if(!await leaveStore()) return; const s=stores().find(x=>x.name===sv.name); setCur({name:s.name,address:s.address,map:s.map}); sv=null; show("cam"); };
$("s-save").onclick=async()=>{
  if(!sv) return; if(!mcp){ toast(why({code:"not_granted"}),true); return; }
  await stopMic();
  const s=stores().find(x=>x.name===sv.name)||{address:"",map:""};
  const row=[safe(sv.name),safe(s.address||""),s.map||"",sv.grade,safe([...sv.feats].join(", ")),safe(sv.memo.trim()),stamp(new Date()),G.email||""];
  $("s-save").disabled=true; $("s-save").textContent="저장 중…";
  try{
    const names=vals(await call("Google Sheets","get_values",{spreadsheetId:cfg.sheet,range:`${ST}!A2:A`},true)).map(c=>c[0]);
    const i=names.indexOf(sv.name);
    if(i>=0) await call("Google Sheets","update_values",{spreadsheetId:cfg.sheet,range:`${ST}!A${i+2}:H${i+2}`,values:[row]});
    else await call("Google Sheets","append_values",{spreadsheetId:cfg.sheet,range:`${ST}!A1`,values:[row]});
    storeTab[sv.name]={name:sv.name,address:s.address||"",map:s.map||"",grade:sv.grade,feats:[...sv.feats],memo:sv.memo.trim(),updated:row[6],r:i>=0?i+2:0};
    sv.dirty=false; toast("기록 저장됨"); render();
  }catch(e){ toast(why(e),true); sv.dirty=true; }
  finally{ $("s-save").textContent="기록 저장하기"; if(sv) $("s-save").disabled=!sv.dirty; }
};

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
  const ds=lensDrafts();
  const last=ds[ds.length-1];
  $("lvf").style.backgroundImage=last?`url("${last.url}")`:"";
  $("lalbum").innerHTML=last&&okThumb(last.thumb)?`<img src="${last.thumb}" alt="">`:ALBUM;
  $("lstrip").classList.toggle("hide",!ds.length); $("lvfw").classList.toggle("has-strip",!!ds.length);
  $("lstrip").innerHTML=ds.map((d,i)=>`<div class="lt"><img src="${okThumb(d.thumb)||d.url}" alt="사진 ${i+1}"><button type="button" data-lx="${esc(d.id)}" aria-label="사진 ${i+1} 지우기"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`).join("");
  $("lupload").disabled=!ds.length; $("luptext").textContent=ds.length?`올리기 ${ds.length}`:"올리기";
  const ls2=$("lstrip"); ls2.scrollLeft=ls2.scrollWidth;
}
async function addLens(files){
  if(!files||!files.length) return;
  for(const f of[...files]){ if(f.type&&!f.type.startsWith("image/")) continue;
    try{ const img=await loadImg(f),gps=readGps(await f.slice(0,262144).arrayBuffer())||posNow();
      const blob=await new Promise(r=>canvasOf(img,1600).toBlob(b=>r(b),"image/jpeg",.82));
      const d={id:uid("L"),mode:"lens",when:stampS(new Date()),gps,thumb:thumbOf(img),blob,url:URL.createObjectURL(blob)};
      img.src=""; drafts.push(d); await saveDraft(d);
    }catch(e){ toast(e.message,true); } }
  drawLens();
}
$("lvf").onclick=$("lshutter").onclick=()=>{ ls.set("fl.capAt",Date.now()); $("lcam").click(); };
$("lalbum").onclick=()=>$("lpick").click();
$("lcam").onchange=e=>{ ls.set("fl.capAt",0); const f=[...e.target.files]; e.target.value=""; addLens(f); };
$("lpick").onchange=e=>{ const f=[...e.target.files]; e.target.value=""; addLens(f); };
$("lstrip").onclick=async e=>{ const b=e.target.closest("[data-lx]"); if(!b) return; const i=drafts.findIndex(x=>x.id===b.dataset.lx); if(i>=0){ URL.revokeObjectURL(drafts[i].url); await unsaveDraft(drafts[i].id); drafts.splice(i,1); } drawLens(); };
$("lupload").onclick=async()=>{
  const ds=lensDrafts(); if(!ds.length) return;
  const b={id:uid("B"),mode:"lens",when:stamp(new Date()),shots:ds.map(d=>({id:d.id,when:d.when,gps:d.gps,thumb:d.thumb,blob:d.blob})),ids:[],links:[],tried:false,err:"",hold:false};
  queue.push(b); await persist(b);
  for(const d of ds){ URL.revokeObjectURL(d.url); await unsaveDraft(d.id); }
  drafts=drafts.filter(d=>!ds.includes(d));
  drawLens(); drawQueue(); renderLens();
  toast(`렌즈 사진 ${b.shots.length}장 올리는 중`); pump();
};
async function loadLens(){
  if(!mcp) return;
  try{
    const v=vals(await call("Google Sheets","get_values",{spreadsheetId:cfg.lensSheet,range:`${LT}!A2:G`},true));
    lensRows=v.map((c,i)=>({id:c[0]||"",when:c[1]||"",batch:c[2]||"",link:httpsOnly(c[5]),fileId:c[6]||"",r:i+2})).filter(x=>x.id).reverse();
    lensLoadedAt=Date.now(); lensErr=""; renderLens(); drawHome(); loadLensThumbs();
  }catch(e){ lensErr=why(e); renderLens(); }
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
  const pend=queue.filter(b=>b.mode==="lens").flatMap(b=>b.shots.map(s=>({id:s.id,when:s.when.slice(0,16),thumb:s.thumb,pending:true})));
  const all=[...pend,...lensRows].sort((a,b)=>b.when.localeCompare(a.when));
  if(!all.length){ $("lout").innerHTML=lensErr?`<p class="empty">${esc(lensErr)}</p>`:`<div class="empty"><p style="margin:0 0 14px">아직 올린 사진이 없어요</p><button class="save" type="button" id="golens" style="flex:none;padding:0 22px;min-height:42px">촬영하기</button></div>`; return; }
  const g=new Map(); all.forEach(p=>{ const k=p.when.slice(0,10); if(!g.has(k)) g.set(k,[]); g.get(k).push(p); });
  $("lout").innerHTML=[...g].map(([k,v])=>{ const d=new Date(k+"T00:00"); const label=isNaN(d)?k:`${d.getMonth()+1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`;
    return `<section class="day"><h2>${esc(label)}<small>${v.length}장</small></h2><div class="lgrid">${v.map(p=>{ const t=okThumb(p.thumb)||thumbs[p.id]||""; return `<button type="button" data-lp="${esc(p.id)}" aria-label="${esc(p.when)} 사진" style="${t?`background-image:url('${t}')`:""}">${p.pending?"<u>대기</u>":""}</button>`; }).join("")}</div></section>`; }).join("");
}
$("lout").onclick=e=>{ if(e.target.id==="golens"){ show("lens"); return; } const b=e.target.closest("[data-lp]"); if(!b) return; const p=lensRows.find(x=>x.id===b.dataset.lp); if(p) openPhoto(p,"렌즈 오퍼레이션"); };
$("lreload").onclick=()=>loadLens();
function openPhoto(p,title){
  $("ph-title").textContent=`${title} · ${p.when}`;
  const t=okThumb(p.thumb)||thumbs[p.id]||""; $("ph-img").src=full[p.id]||t; $("ph-img").classList.toggle("hide",!(full[p.id]||t));
  $("ph-msg").textContent=full[p.id]?"":"불러오는 중…";
  $("ph-links").innerHTML=p.link?`<a href="${esc(p.link)}" target="_blank" rel="noopener">드라이브 원본</a>`:"";
  $("ov-photo").classList.remove("hide");
  if(!full[p.id]&&p.fileId&&mcp) call("Google Drive","download_file_content",{fileId:p.fileId},true).then(r=>{ let src=""; for(const b of(r&&r.content)||[]){ if(b.type==="image"&&b.data){src=`data:${b.mimeType||"image/jpeg"};base64,${b.data}`;break;} if(b.type==="resource"&&b.resource&&b.resource.blob){src=`data:${b.resource.mimeType||"image/jpeg"};base64,${b.resource.blob}`;break;} }
    if(src&&/^data:image\/(jpeg|png|webp);base64,/.test(src)){ full[p.id]=src; $("ph-img").src=src; $("ph-img").classList.remove("hide"); $("ph-msg").textContent=""; } else $("ph-msg").textContent=t?"":"미리보기를 못 만들었어요"; }).catch(err=>{ $("ph-msg").textContent=why(err); });
}
$("ph-close").onclick=()=>$("ov-photo").classList.add("hide");

/* overlays */
for(const id of["ov-queue","ov-place","ov-photo"]) $(id).addEventListener("click",e=>{ if(e.target.id===id) $(id).classList.add("hide"); });
document.addEventListener("keydown",e=>{ if(e.key!=="Escape") return; for(const id of["ov-photo","ov-place","ov-queue"]) if(!$(id).classList.contains("hide")){ $(id).classList.add("hide"); return; } if(sv) $("s-close").click(); });

/* config */
function drawCfg(){
  $("sheetlink").href=`https://docs.google.com/spreadsheets/d/${encodeURIComponent(cfg.sheet)}/edit`; $("folderlink").href=`https://drive.google.com/drive/folders/${encodeURIComponent(cfg.folder)}`; }

/* boot */
drawCfg(); drawCam(); render(); drawQueue(); restore(); show(mode==="lens"?"lens":mode==="ws"?"cam":"home");
{ const at=ls.get("fl.capAt",0); ls.set("fl.capAt",0); if(at&&Date.now()-at<5*60000) setTimeout(()=>toast("카메라에서 돌아오는 동안 화면이 새로 열려 방금 찍은 사진이 들어오지 않았어요. 앨범 버튼으로 넣어 주세요.",true),600); }


/* ---------- 깃허브 전용: 로그인 ---------- */
function drawAuth(){
  $("authbar").classList.toggle("hide",signedIn()||!CFG.clientId);
  $("setupbar").classList.toggle("hide",!!CFG.clientId);
  $("acct").textContent=G.email?`${G.email}`:"로그인 안 됨";
  $("logout").classList.toggle("hide",!signedIn());
}
function syncAuth(){ mcp=signedIn()?GOOGLE_BRIDGE:null; drawAuth(); drawQueue(); }
window.onAuthLost=()=>{ mcp=null; setTimeout(()=>{ drawAuth(); drawQueue(); },0); };
document.addEventListener("click",e=>{ if(e.target.closest("[data-login]")) signIn(false); });
$("logout").onclick=()=>{ signOut(); syncAuth(); };

/* ---------- 깃허브 전용: 앱 안 카메라 ---------- */
let stream=null,track=null,live=false,camTried=false,zoomSteps=[],zoomNow=1,pos=null,watching=false;
function watchPos(){ if(watching||!navigator.geolocation) return; watching=true;
  navigator.geolocation.watchPosition(p=>{ pos={lat:+p.coords.latitude.toFixed(6),lng:+p.coords.longitude.toFixed(6),t:Date.now()}; },()=>{},{enableHighAccuracy:false,maximumAge:60000,timeout:20000}); }
function posNow(){ return pos&&Date.now()-pos.t<180000?{lat:pos.lat,lng:pos.lng}:null; }
const camView=()=>!$("v-cam").classList.contains("hide")?"ws":!$("v-lens").classList.contains("hide")?"lens":"";
const vidOf=v=>v==="lens"?$("lvideo"):$("video");
function paintCam(){
  for(const v of["ws","lens"]){ const on=live&&camView()===v; vidOf(v).classList.toggle("hide",!on); $(v==="lens"?"lvf":"vf").querySelector(".pill").classList.toggle("hide",on); }
  drawZoom();
}
async function startCam(){
  const v=camView(); if(!v||document.hidden||!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia)) return;
  if(stream){ const el=vidOf(v); if(el.srcObject!==stream){ el.srcObject=stream; el.play().catch(()=>{}); } paintCam(); return; }
  try{
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1920},height:{ideal:1440}},audio:false});
    if(!camView()||document.hidden){ stopCam(); return; }
    track=stream.getVideoTracks()[0]; live=true; setupZoom();
    const el=vidOf(camView()); el.srcObject=stream; el.play().catch(()=>{}); paintCam();
  }catch(e){ stream=null; live=false; if(!camTried&&e&&e.name==="NotAllowedError") toast("카메라 권한을 허용하면 앱 안에서 바로 찍을 수 있어요.",true); camTried=true; paintCam(); }
}
function stopCam(){ if(stream) stream.getTracks().forEach(t=>t.stop()); stream=null; track=null; live=false; $("video").srcObject=null; $("lvideo").srcObject=null; paintCam(); }
function syncCam(){ if(camView()&&!document.hidden) startCam(); else stopCam(); }
function setupZoom(){ zoomSteps=[];
  try{ const c=track.getCapabilities?track.getCapabilities():{}; if(c.zoom){ zoomSteps=[0.5,1,2].filter(z=>z>=c.zoom.min-0.01&&z<=c.zoom.max+0.01); zoomNow=Math.max(c.zoom.min,Math.min(1,c.zoom.max)); } }catch(e){}
  if(zoomSteps.length<2) zoomSteps=[]; }
function drawZoom(){ const html=zoomSteps.map(z=>`<button type="button" class="${Math.abs(z-zoomNow)<.01?"on":""}" data-zoom="${z}" aria-label="${z}배 줌">${z}×</button>`).join("");
  for(const v of["ws","lens"]){ const el=$(v==="lens"?"lzoom":"zoom"); el.innerHTML=html; el.classList.toggle("hide",!(live&&camView()===v&&zoomSteps.length)); } }
document.addEventListener("click",async e=>{ const b=e.target.closest("[data-zoom]"); if(!b||!track) return; const z=+b.dataset.zoom;
  try{ await track.applyConstraints({advanced:[{zoom:z}]}); zoomNow=z; drawZoom(); }catch(err){} });
document.addEventListener("visibilitychange",()=>{ syncCam(); if(!document.hidden) pump(); });
{ const _show=show; show=function(t){ _show(t); syncCam(); }; }
async function grab(){
  const v=vidOf(camView()),w=v.videoWidth,h=v.videoHeight; if(!w||!h) return null;
  const fl=$(camView()==="lens"?"lflash":"flash"); fl.classList.remove("go"); void fl.offsetWidth; fl.classList.add("go");
  if(navigator.vibrate) navigator.vibrate(15);
  const s=Math.min(1,2000/Math.max(w,h)),c=document.createElement("canvas"); c.width=Math.round(w*s); c.height=Math.round(h*s); c.getContext("2d").drawImage(v,0,0,c.width,c.height);
  const blob=await new Promise(r=>c.toBlob(b=>r(b),"image/jpeg",.9));
  return blob?new File([blob],"shot.jpg",{type:"image/jpeg"}):null;
}
$("vf").onclick=$("shutter").onclick=async()=>{ if(!cur){ openPicker(); return; } watchPos(); if(!live){ $("cam").click(); return; } const f=await grab(); if(f) addShots([f]); };
$("lvf").onclick=$("lshutter").onclick=async()=>{ watchPos(); if(!live){ $("lcam").click(); return; } const f=await grab(); if(f) addLens([f]); };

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
  if(back.startsWith("error:")&&!["error:interaction_required","error:login_required","error:consent_required"].includes(back)) setTimeout(()=>toast("로그인하지 못했어요. 다시 시도해 주세요.",true),300);
  let tried=""; try{ tried=sessionStorage.getItem("fl.silentTried")||""; }catch(e){}
  if(!signedIn()&&CFG.clientId&&G.email&&navigator.onLine&&!back&&!tried) signIn(true);
  syncAuth(); syncCam();
  if(mcp){ if(back==="ok"||!G.email) fetchEmail().then(drawAuth); load(); loadLens(); pump(); }
  if("serviceWorker" in navigator&&location.protocol==="https:") navigator.serviceWorker.register("sw.js").catch(()=>{});
}
}