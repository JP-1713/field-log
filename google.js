/* 구글 로그인(OAuth 리디렉트)과 시트·드라이브 저장 */
const CFG=Object.assign({clientId:"",sheetId:"",folderId:"",lensSheetId:"",lensFolderId:"",domain:"",relayUrl:"",mapsKey:""},window.FIELDLOG_CONFIG||{});
const SCOPES="openid email https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive";
const G={token:"",exp:0,email:""};
(function(){ try{ const t=JSON.parse(localStorage.getItem("fl.tok")||"null"); if(t&&t.exp>Date.now()){ G.token=t.token; G.exp=t.exp; } G.email=localStorage.getItem("fl.email")||""; }catch(e){} })();
function signedIn(){ return !!G.token&&Date.now()<G.exp; }
/* 접속 방식: "google"(구글 로그인) 또는 "relay"(팀 비밀번호, 구글 계정 없이) */
const AUTH={ get mode(){ try{ return localStorage.getItem("fl.auth")||""; }catch(e){ return ""; } }, set mode(v){ try{ v?localStorage.setItem("fl.auth",v):localStorage.removeItem("fl.auth"); }catch(e){} } };
const RELAY=(()=>{ try{ return JSON.parse(localStorage.getItem("fl.relay")||"null")||{}; }catch(e){ return {}; } })();
const relayOn=()=>!!(CFG.relayUrl&&RELAY.pass&&RELAY.name&&AUTH.mode==="relay");
const connected=()=>AUTH.mode==="relay"?relayOn():signedIn();
const authorName=()=>AUTH.mode==="relay"?(RELAY.name||""):(G.email||"");
/* 홈 화면 앱(설치형)으로 열렸는지 */
function isStandalone(){ try{ return matchMedia("(display-mode: standalone)").matches||navigator.standalone===true; }catch(e){ return false; } }
/* 다른 창(로그인 창)에서 저장된 로그인 정보를 다시 읽기 */
function reloadToken(){ try{ const t=JSON.parse(localStorage.getItem("fl.tok")||"null"); if(t&&t.exp>Date.now()){ G.token=t.token; G.exp=t.exp; } G.email=localStorage.getItem("fl.email")||G.email; }catch(e){} return signedIn(); }
function redirectUri(){ return location.origin+location.pathname; }
function signIn(silent){
  if(!CFG.clientId) return;
  const state=Math.random().toString(36).slice(2)+Date.now().toString(36);
  /* 설치형 앱은 로그인 화면이 별도 창으로 열려서 창마다 따로인 sessionStorage 대신 localStorage에 둬요 */
  try{ localStorage.setItem("fl.state",JSON.stringify({s:state,t:Date.now(),app:isStandalone()})); if(silent) sessionStorage.setItem("fl.silentTried","1"); }catch(e){}
  const p=new URLSearchParams({client_id:CFG.clientId,redirect_uri:redirectUri(),response_type:"token",scope:SCOPES,include_granted_scopes:"true",state});
  p.set("prompt",silent?"none":"select_account");
  if(G.email) p.set("login_hint",G.email);
  if(CFG.domain) p.set("hd",CFG.domain);
  location.assign("https://accounts.google.com/o/oauth2/v2/auth?"+p.toString());
}
function signOut(){ G.token=""; G.exp=0; G.email=""; try{ localStorage.removeItem("fl.tok"); localStorage.removeItem("fl.email"); }catch(e){} relayStop(); AUTH.mode=""; }
/* "ok" | "error:<code>" | "" */
function readRedirect(){
  if(!location.hash||location.hash.length<2) return "";
  const h=new URLSearchParams(location.hash.slice(1));
  if(!h.has("access_token")&&!h.has("error")) return "";
  let want=null; try{ want=JSON.parse(localStorage.getItem("fl.state")||"null"); }catch(e){}
  history.replaceState(null,"",location.pathname+location.search);
  if(!want||h.get("state")!==want.s||Date.now()-want.t>20*60000) return "error:state";
  try{ localStorage.removeItem("fl.state"); }catch(e){}
  if(h.has("error")) return "error:"+h.get("error");
  G.token=h.get("access_token"); G.exp=Date.now()+(Math.max(60,+h.get("expires_in")||3600)-90)*1000;
  try{ localStorage.setItem("fl.tok",JSON.stringify({token:G.token,exp:G.exp})); sessionStorage.removeItem("fl.silentTried"); }catch(e){}
  AUTH.mode="google";
  return want.app&&!isStandalone()?"ok:elsewhere":"ok";
}
/* 통신이 멈춰 있지 않게: 시간 제한 + 화면 꺼졌다 돌아오면 멈춘 요청 끊고 바로 다시 시도 */
const NET={ctl:new Set(),hidAt:0};
function tfetch(url,opts,ms){
  const c=new AbortController(); c.t0=Date.now(); NET.ctl.add(c);
  const t=setTimeout(()=>{c.why="timeout";c.abort();},ms);
  return fetch(url,Object.assign({},opts,{signal:c.signal})).catch(e=>{ throw c.why==="resume"?{code:"network",retryable:true,resume:true}:c.why==="timeout"?{code:"timeout",retryable:true}:{code:"network",retryable:true,message:String(e&&e.message||"")}; }).finally(()=>{clearTimeout(t);NET.ctl.delete(c);});
}
const waitMs=body=>{ const n=body&&(body.size||body.length)||0; return Math.min(900000,45000+n/40); };
function netAbort(){ NET.ctl.forEach(c=>{c.why="resume";c.abort();}); }
document.addEventListener("visibilitychange",()=>{ if(document.hidden){ NET.hidAt=Date.now(); NET.ctl.forEach(c=>c.hid=1); return; }
  const h=NET.hidAt; NET.hidAt=0; if(h&&Date.now()-h>5000) NET.ctl.forEach(c=>{ if(c.hid){c.why="resume";c.abort();} }); });
window.addEventListener("online",()=>NET.ctl.forEach(c=>{ if(Date.now()-c.t0>8000){c.why="resume";c.abort();} }));
async function api(url,opts={}){
  if(!signedIn()) throw {code:"auth"};
  let r;
  r=await tfetch(url,Object.assign({},opts,{headers:Object.assign({},opts.headers||{},{Authorization:"Bearer "+G.token})}),waitMs(opts.body));
  if(r.status===401){ G.token=""; G.exp=0; try{localStorage.removeItem("fl.tok")}catch(e){} throw {code:"auth"}; }
  if(!r.ok){ let m=""; try{ m=((await r.json()).error||{}).message||""; }catch(e){}
    throw {code:r.status===403?"forbidden":r.status===404?"notfound":(r.status===429||r.status>=500)?"server":"http",status:r.status,message:m,retryable:r.status===429||r.status>=500}; }
  return r;
}
async function fetchEmail(){ try{ const j=await (await api("https://openidconnect.googleapis.com/v1/userinfo")).json(); if(j.email){ G.email=j.email; localStorage.setItem("fl.email",j.email); } }catch(e){} }
const SHEETS="https://sheets.googleapis.com/v4/spreadsheets/";
const vurl=(id,range)=>SHEETS+encodeURIComponent(id)+"/values/"+encodeURIComponent(range);
async function sheetGet(id,range){ return (await (await api(vurl(id,range))).json()).values||[]; }
async function sheetAppend(id,range,values){ await api(vurl(id,range)+":append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({values})}); }
async function sheetUpdate(id,range,values){ await api(vurl(id,range)+"?valueInputOption=USER_ENTERED",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({values})}); }
/* 원본 그대로 올리기: 큰 사진도 끊기지 않게 이어 올리기(resumable) 방식, 안 되면 한 번에 올리기 */
async function driveUpload(folder,name,blob,mime){
  mime=mime||blob.type||"image/jpeg";
  const meta={name,mimeType:mime,parents:[folder]};
  const q="supportsAllDrives=true&fields=id,webViewLink";
  try{
    const r=await api("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&"+q,{method:"POST",headers:{"Content-Type":"application/json; charset=UTF-8","X-Upload-Content-Type":mime},body:JSON.stringify(meta)});
    const loc=r.headers.get("Location");
    if(loc&&/^https:\/\/www\.googleapis\.com\//.test(loc)) return await (await api(loc,{method:"PUT",headers:{"Content-Type":mime},body:blob})).json();
  }catch(e){ if(e&&(e.code==="auth"||e.code==="network")) throw e; }
  const b="fl"+Math.random().toString(36).slice(2);
  const body=new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,JSON.stringify(meta),`\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n`,blob,`\r\n--${b}--`]);
  return await (await api("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&"+q,{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+b},body})).json();
}
async function driveGet(id){ return await (await api("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(id)+"?alt=media&supportsAllDrives=true")).blob(); }
const blobToB64=blob=>new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(String(fr.result).split(",")[1]);fr.readAsDataURL(blob);});

/* 앱 코드가 부르는 저장 인터페이스(callTool)를 구글 API로 연결 */
const GOOGLE_BRIDGE={
  async listTools(){ return {fileArgs:true,servers:[]}; },
  async callTool(server,tool,input){
    try{
      if(server==="Google Sheets"&&tool==="get_values") return {payload:{values:await sheetGet(input.spreadsheetId,input.range)}};
      if(server==="Google Sheets"&&tool==="append_values"){ await sheetAppend(input.spreadsheetId,input.range,input.values); return {payload:{}}; }
      if(server==="Google Sheets"&&tool==="update_values"){ await sheetUpdate(input.spreadsheetId,input.range,input.values); return {payload:{}}; }
      if(server==="Google Drive"&&tool==="create_file"){ const c=input.base64Content; const mime=input.contentMimeType||"image/jpeg"; const blob=c&&c.$file?c.$file.data:new Blob([Uint8Array.from(atob(c),x=>x.charCodeAt(0))],{type:mime});
        const f=await driveUpload(input.parentId,input.title,blob,mime); return {payload:{id:f.id,viewUrl:f.webViewLink}}; }
      if(server==="Google Drive"&&tool==="trash_file"){ await api("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(input.fileId)+"?supportsAllDrives=true",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({trashed:true})}); return {payload:{}}; }
      if(server==="Google Drive"&&tool==="download_file_content"){ const b=await driveGet(input.fileId); return {content:[{type:"image",mimeType:b.type||"image/jpeg",data:await blobToB64(b)}]}; }
      throw {code:"http",message:"지원하지 않는 요청: "+tool};
    }catch(e){ if(e&&e.code==="auth"&&window.onAuthLost) window.onAuthLost(); throw e; }
  }
};
function whyGoogle(e){
  switch(e&&e.code){
    case "auth":case "not_granted":return AUTH.mode==="relay"?((e&&e.message)||"팀 비밀번호를 다시 입력해 주세요."):"로그인이 필요해요.";
    case "busy":return "동시에 올리는 사람이 많아요. 자동으로 다시 시도할게요.";
    case "forbidden":return "시트나 사진 폴더 권한이 없어요. 폴더 편집 권한을 요청해 주세요.";
    case "notfound":return "시트나 사진 폴더를 찾을 수 없어요. 권한이 없거나 ID가 달라요.";
    case "network":return e.resume?"다시 올리는 중…":navigator.onLine===false?"인터넷 연결이 없어요. 연결되면 자동으로 올려요.":`구글 연결 실패${e.message?` (${String(e.message).slice(0,60)})`:""}. 자동으로 다시 시도할게요.`;
    case "lost":return (e.message||"사진 파일을 읽지 못했어요")+". 이 묶음은 지우고 다시 찍어 주세요.";
    case "timeout":return "연결이 느려 끊겼어요. 자동으로 다시 올려요.";
    case "server":return "구글이 잠시 응답하지 않아요. 자동으로 다시 시도할게요.";
    default:return "오류: "+String((e&&e.message)||e).slice(0,160);
  }
}

/* ---------- 구글 계정 없이: 팀 비밀번호 + 앱스 스크립트 중계 ---------- */
async function relayCall(action,input){
  const body=JSON.stringify({pass:RELAY.pass,name:RELAY.name,action,input:input||{}});
  const r=await tfetch(CFG.relayUrl,{method:"POST",body},waitMs(body)+30000);
  if(!r.ok) throw {code:"server",status:r.status,retryable:true};
  let j; try{ j=await r.json(); }catch(e){ throw {code:"server",message:"중계 응답을 읽지 못했어요",retryable:true}; }
  if(!j.ok) throw {code:j.code||"http",message:j.message||"",retryable:j.code==="busy"||j.code==="server"};
  return j.result;
}
async function relayStart(name,pass){
  const old={name:RELAY.name,pass:RELAY.pass}; RELAY.name=name; RELAY.pass=pass;
  try{ await relayCall("ping"); }catch(e){ RELAY.name=old.name; RELAY.pass=old.pass; throw e; }
  try{ localStorage.setItem("fl.relay",JSON.stringify({name,pass})); }catch(e){}
  AUTH.mode="relay";
}
function relayStop(){ RELAY.pass=""; try{ localStorage.setItem("fl.relay",JSON.stringify({name:RELAY.name||""})); }catch(e){} }
const RELAY_BRIDGE={
  async listTools(){ return {fileArgs:true,servers:[]}; },
  async callTool(server,tool,input){
    try{
      if(tool==="create_file"){ const c=input.base64Content; const data=c&&c.$file?await blobToB64(c.$file.data):c; return {payload:await relayCall("create_file",Object.assign({},input,{base64Content:data}))}; }
      if(tool==="download_file_content") return await relayCall("download_file_content",input);
      if(tool==="trash_file") return {payload:await relayCall("trash_file",input)};
      if(tool==="get_values"||tool==="append_values"||tool==="update_values") return {payload:await relayCall(tool,input)};
      throw {code:"http",message:"지원하지 않는 요청: "+tool};
    }catch(e){ if(e&&e.code==="auth"&&window.onAuthLost) window.onAuthLost(e); throw e; }
  }
};

/* 구글 지도 장소 검색 (Places API New). config.js 에 mapsKey 가 있을 때만 켜짐 */
if(CFG.mapsKey){
  const PH="https://places.googleapis.com/v1/";
  let sess="";
  const newSess=()=>{ sess=(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random()); };
  async function pcall(url,opts,mask){
    const h=Object.assign({"X-Goog-Api-Key":CFG.mapsKey},mask?{"X-Goog-FieldMask":mask}:{},opts.body?{"Content-Type":"application/json"}:{});
    const r=await tfetch(url,Object.assign({},opts,{headers:h}),15000);
    const j=await r.json().catch(()=>({}));
    if(!r.ok){ const m=(j.error&&j.error.message)||("HTTP "+r.status); throw {code:"maps",message:/referer|referrer/i.test(m)?"이 주소에서 쓸 수 없는 키예요":/quota|exhaust|limit/i.test(m)?"오늘 검색 한도를 다 썼어요":/API key|PERMISSION|disabled|not been used/i.test(m)?"지도 키 설정을 확인해 주세요":m}; }
    return j; }
  window.gPlaces={
    async auto(q,loc){ if(!sess) newSess();
      const body={input:q,languageCode:"ko",sessionToken:sess};
      if(loc&&loc.lat) body.locationBias={circle:{center:{latitude:loc.lat,longitude:loc.lng},radius:50000}};
      const j=await pcall(PH+"places:autocomplete",{method:"POST",body:JSON.stringify(body)});
      return (j.suggestions||[]).map(s=>s.placePrediction).filter(Boolean).slice(0,5).map(p=>({id:p.placeId,main:(p.structuredFormat&&p.structuredFormat.mainText&&p.structuredFormat.mainText.text)||(p.text&&p.text.text)||"",sub:(p.structuredFormat&&p.structuredFormat.secondaryText&&p.structuredFormat.secondaryText.text)||""})); },
    async find(q){ const j=await pcall(PH+"places:searchText",{method:"POST",body:JSON.stringify({textQuery:q,languageCode:"ko",pageSize:1})},"places.id"); return ((j.places||[])[0]||{}).id||""; },
    async findLoc(q){ const j=await pcall(PH+"places:searchText",{method:"POST",body:JSON.stringify({textQuery:q,languageCode:"ko",pageSize:1})},"places.id,places.location");
      const p=(j.places||[])[0]; return p&&p.location?{id:p.id,lat:p.location.latitude,lng:p.location.longitude}:p?{id:p.id}:null; },
    async lodging(lat,lng,r){ const j=await pcall(PH+"places:searchText",{method:"POST",body:JSON.stringify({textQuery:"hotel",includedType:"lodging",languageCode:"ko",pageSize:10,locationBias:{circle:{center:{latitude:lat,longitude:lng},radius:r||2000}}})},"places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.googleMapsUri");
      return (j.places||[]).filter(p=>p.location).map(p=>({pid:p.id,name:(p.displayName&&p.displayName.text)||"",address:(p.formattedAddress||"").replace(/^대한민국\s*/,""),map:p.googleMapsUri||"",lat:p.location.latitude,lng:p.location.longitude,rating:p.rating||0,cnt:p.userRatingCount||0})); },
    async periods(id){ const j=await pcall(PH+"places/"+encodeURIComponent(id),{method:"GET"},"id,regularOpeningHours"); return (j.regularOpeningHours&&j.regularOpeningHours.periods)||null; },
    async hours(id,dow){ const j=await pcall(PH+"places/"+encodeURIComponent(id),{method:"GET"},"id,regularOpeningHours");
      const oh=j.regularOpeningHours; if(!oh||!oh.periods) return "";
      if(oh.periods.length===1&&!oh.periods[0].close) return "24시간";
      const hm=o=>String(o.hour||0).padStart(2,"0")+":"+String(o.minute||0).padStart(2,"0");
      const ps=oh.periods.filter(p=>p.open&&p.open.day===dow);
      return ps.length?ps.map(p=>hm(p.open)+"–"+(p.close?hm(p.close):"24:00")).join(", "):"휴무"; },
    async details(id){ const u=PH+"places/"+encodeURIComponent(id)+"?languageCode=ko"+(sess?"&sessionToken="+encodeURIComponent(sess):"");
      const j=await pcall(u,{method:"GET"},"id,displayName,formattedAddress,googleMapsUri,location"); sess="";
      return {name:(j.displayName&&j.displayName.text)||"",address:(j.formattedAddress||"").replace(/^대한민국\s*/,""),map:j.googleMapsUri||"",lat:j.location&&j.location.latitude,lng:j.location&&j.location.longitude}; }
  };
}

/* 구글 이동시간 (Routes API). 같은 키, API 제한에 Routes API 필요 */
if(CFG.mapsKey){
  const RM={택시:"DRIVE",자차:"DRIVE",대중교통:"TRANSIT",도보:"WALK"};
  window.gRoutes={
    async minutes(a,b,mode){
      const pt=x=>x.id?{placeId:x.id}:{address:x.q};
      const body={origin:pt(a),destination:pt(b),travelMode:RM[mode]||"DRIVE",languageCode:"ko"};
      const r=await tfetch("https://routes.googleapis.com/directions/v2:computeRoutes",{method:"POST",headers:{"X-Goog-Api-Key":CFG.mapsKey,"X-Goog-FieldMask":"routes.duration","Content-Type":"application/json"},body:JSON.stringify(body)},20000);
      const j=await r.json().catch(()=>({}));
      if(!r.ok){ const m=(j.error&&j.error.message)||("HTTP "+r.status); throw {code:"maps",message:/not been used|disabled|PERMISSION|blocked/i.test(m)?"키에 Routes API가 허용돼 있는지 확인해 주세요":m}; }
      const d=((j.routes||[])[0]||{}).duration; if(!d) return 0; return Math.max(1,Math.round(parseInt(d,10)/60)); },
    /* 여러 곳 사이 이동시간 표 (분). 못 구한 칸은 null */
    async matrix(pts,mode){
      const wp=x=>({waypoint:x.id?{placeId:x.id}:{address:x.q}}), tm=RM[mode]||"DRIVE", n=pts.length;
      const M=pts.map(()=>pts.map(()=>null)), per=Math.max(1,Math.floor((tm==="TRANSIT"?100:625)/n));
      for(let o=0;o<n;o+=per){
        const body={origins:pts.slice(o,o+per).map(wp),destinations:pts.map(wp),travelMode:tm};
        const r=await tfetch("https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix",{method:"POST",headers:{"X-Goog-Api-Key":CFG.mapsKey,"X-Goog-FieldMask":"originIndex,destinationIndex,duration,condition","Content-Type":"application/json"},body:JSON.stringify(body)},40000);
        const j=await r.json().catch(()=>null);
        if(!r.ok){ const m=(j&&j.error&&j.error.message)||("HTTP "+r.status); throw {code:"maps",message:/not been used|disabled|PERMISSION|blocked/i.test(m)?"키에 Routes API가 허용돼 있는지 확인해 주세요":m}; }
        (Array.isArray(j)?j:[]).forEach(e=>{ if(e.duration&&e.condition!=="ROUTE_NOT_FOUND") M[o+(e.originIndex||0)][e.destinationIndex||0]=Math.max(0,Math.round(parseInt(e.duration,10)/60)); });
      }
      pts.forEach((_,i)=>M[i][i]=0); return M; },
    /* 출발지 목록 × 도착지 목록 이동시간 (분). 좌표가 있으면 좌표로 조회. 못 구한 칸은 null */
    async cross(O,D,mode){
      const wp=x=>({waypoint:x.lat!=null?{location:{latLng:{latitude:x.lat,longitude:x.lng}}}:x.id?{placeId:x.id}:{address:x.q}}), tm=RM[mode]||"DRIVE";
      const M=O.map(()=>D.map(()=>null)), side=tm==="TRANSIT"?10:25;
      for(let o=0;o<O.length;o+=side) for(let d=0;d<D.length;d+=side){
        const body={origins:O.slice(o,o+side).map(wp),destinations:D.slice(d,d+side).map(wp),travelMode:tm};
        const r=await tfetch("https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix",{method:"POST",headers:{"X-Goog-Api-Key":CFG.mapsKey,"X-Goog-FieldMask":"originIndex,destinationIndex,duration,condition","Content-Type":"application/json"},body:JSON.stringify(body)},40000);
        const j=await r.json().catch(()=>null);
        if(!r.ok){ const m=(j&&j.error&&j.error.message)||("HTTP "+r.status); throw {code:"maps",message:/not been used|disabled|PERMISSION|blocked/i.test(m)?"키에 Routes API가 허용돼 있는지 확인해 주세요":/quota|exhaust|RESOURCE/i.test(m)?"구글 이동시간 조회 한도를 넘었어요":m}; }
        (Array.isArray(j)?j:[]).forEach(e=>{ if(e.duration&&e.condition!=="ROUTE_NOT_FOUND") M[o+(e.originIndex||0)][d+(e.destinationIndex||0)]=Math.max(0,Math.round(parseInt(e.duration,10)/60)); }); }
      return M; }
  };
}
