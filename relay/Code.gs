/**
 * 현장 기록 중계 (구글 계정 없는 사람용)
 * 앱이 보낸 사진·기록을 이 스크립트 주인 계정 권한으로 시트와 드라이브에 저장해요.
 *
 * 설치
 * 1) script.google.com › 새 프로젝트 › 이 코드 전체 붙여넣기
 * 2) 아래 PASSCODE를 팀 비밀번호로 바꾸기 (깃허브에는 올리지 마세요)
 * 3) 배포 › 새 배포 › 유형: 웹 앱
 *    다음 사용자로 실행: 나 / 액세스 권한: 모든 사용자 › 배포 › 권한 허용
 * 4) 나온 웹 앱 URL(…/exec)을 config.js의 relayUrl에 넣기
 * 코드나 비밀번호를 바꾸면: 배포 관리 › 연필 › 버전: 새 버전 › 배포 (URL은 그대로)
 */
const PASSCODE = "여기에-팀-비밀번호";

/* 이 스크립트가 손댈 수 있는 시트·폴더·탭만 허용 */
const SHEETS = {
  "1-dNuUs73ECRwUdg30zS-ysVYlN_h6Col-D0D59p5628": ["기록", "매장", "출장", "출장 계획", "출장 숙소", "출장 경비"],   // 홀세일 답사·출장
  "1M7hnFnq6iIvTcssPmXV14s1TxlEYO_IG-Vfc1ckwMbs": ["사진", "장소", "출장", "출장 계획", "출장 숙소", "출장 경비"]    // 렌즈 오퍼레이션·출장
};
const FOLDERS = [
  "1HdjICqumcuLB_VNpKYUIsr5kL28fybKk",  // 홀세일 사진
  "1sajWGTylcEWlHNctT6ktcuANlOWylMDg"   // 렌즈 사진
];

const VERSION = "2026-12-23 출장";
function doGet() { return out_({ ok: true, result: "현장 기록 중계 작동 중", version: VERSION }); }

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, code: "http", message: "잘못된 요청" }); }
  if (PASSCODE === "여기에-팀-비밀번호" || PASSCODE.length < 6) return out_({ ok: false, code: "auth", message: "중계 스크립트에 팀 비밀번호(6자 이상)를 먼저 설정해 주세요" });
  if (!req || req.pass !== PASSCODE) return out_({ ok: false, code: "auth", message: "비밀번호가 맞지 않아요" });
  const name = String(req.name || "").trim().slice(0, 30);
  if (!name) return out_({ ok: false, code: "auth", message: "이름이 필요해요" });
  try {
    const input = req.input || {};
    switch (req.action) {
      case "ping": return out_({ ok: true, result: { name: name } });
      case "get_values": return out_({ ok: true, result: { values: getValues_(input) } });
      case "append_values": return out_({ ok: true, result: withLock_(() => appendValues_(input)) });
      case "update_values": return out_({ ok: true, result: withLock_(() => updateValues_(input)) });
      case "create_file": return out_({ ok: true, result: createFile_(input) });
      case "download_file_content": return out_({ ok: true, result: downloadFile_(input) });
      case "trash_file": return out_({ ok: true, result: trashFile_(input) });
      default: return out_({ ok: false, code: "http", message: "지원하지 않는 요청" });
    }
  } catch (err) {
    const m = String(err && err.message || err);
    if (/lock|timed out|시간/i.test(m)) return out_({ ok: false, code: "busy", message: "잠시 뒤 다시 시도" });
    if (err && err.code) return out_({ ok: false, code: err.code, message: m });
    return out_({ ok: false, code: "server", message: m.slice(0, 200) });
  }
}

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fail_(code, message) { const e = new Error(message); e.code = code; throw e; }
function withLock_(fn) { const l = LockService.getScriptLock(); l.waitLock(25000); try { return fn(); } finally { l.releaseLock(); } }

/* "기록!A2:K" → 시트와 위치 (허용된 시트·탭만) */
function target_(input) {
  const id = String(input.spreadsheetId || ""), tabs = SHEETS[id];
  if (!tabs) fail_("forbidden", "허용되지 않은 시트");
  const range = String(input.range || ""), k = range.lastIndexOf("!");
  if (k < 1) fail_("http", "범위 형식 오류");
  const tab = range.slice(0, k).replace(/^'(.*)'$/, "$1");
  if (tabs.indexOf(tab) < 0) fail_("forbidden", "허용되지 않은 탭");
  const m = range.slice(k + 1).match(/^([A-Z]+)(\d+)?(?::([A-Z]+)(\d+)?)?$/);
  if (!m) fail_("http", "범위 형식 오류");
  const sh = SpreadsheetApp.openById(id).getSheetByName(tab);
  if (!sh) fail_("notfound", "탭이 없어요: " + tab);
  const col = s => s.split("").reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
  return { sh: sh, r1: +(m[2] || 1), c1: col(m[1]), r2: m[4] ? +m[4] : null, c2: col(m[3] || m[1]) };
}
function getValues_(input) {
  const t = target_(input), last = t.sh.getLastRow(), r2 = Math.min(t.r2 || last, last);
  if (r2 < t.r1) return [];
  const v = t.sh.getRange(t.r1, t.c1, r2 - t.r1 + 1, t.c2 - t.c1 + 1).getDisplayValues();
  const rows = v.map(r => { let n = r.length; while (n && r[n - 1] === "") n--; return r.slice(0, n); });
  while (rows.length && !rows[rows.length - 1].length) rows.pop();
  return rows;
}
function clean_(values) {
  if (!Array.isArray(values) || !values.length) fail_("http", "값이 없어요");
  const w = Math.max.apply(null, values.map(r => r.length));
  return values.map(r => { const x = r.slice(); while (x.length < w) x.push(""); return x.map(v => typeof v === "number" || typeof v === "boolean" ? v : String(v == null ? "" : v)); });
}
function appendValues_(input) {
  const t = target_(input), v = clean_(input.values);
  t.sh.getRange(t.sh.getLastRow() + 1, 1, v.length, v[0].length).setValues(v);
  return {};
}
function updateValues_(input) {
  const t = target_(input), v = clean_(input.values);
  if (t.r1 < 2) fail_("forbidden", "머리글은 바꿀 수 없어요");
  t.sh.getRange(t.r1, t.c1, v.length, v[0].length).setValues(v);
  return {};
}
function createFile_(input) {
  const folder = String(input.parentId || "");
  if (FOLDERS.indexOf(folder) < 0) fail_("forbidden", "허용되지 않은 폴더");
  const mime = /^image\/(jpeg|png|webp)$/.test(input.contentMimeType || "") ? input.contentMimeType : "image/jpeg";
  const title = String(input.title || "photo.jpg").replace(/[\\/:*?"<>|]/g, "_").slice(0, 120);
  const blob = Utilities.newBlob(Utilities.base64Decode(String(input.base64Content || "")), mime, title);
  const f = DriveApp.getFolderById(folder).createFile(blob);
  return { id: f.getId(), viewUrl: f.getUrl() };
}
function ownFile_(id) {
  const f = DriveApp.getFileById(String(id || "")), ps = f.getParents();
  let ok = false; while (ps.hasNext()) if (FOLDERS.indexOf(ps.next().getId()) >= 0) ok = true;
  if (!ok) fail_("forbidden", "허용되지 않은 파일");
  return f;
}
function trashFile_(input) { ownFile_(input.fileId).setTrashed(true); return {}; }
function downloadFile_(input) {
  const f = ownFile_(input.fileId);
  const b = f.getBlob();
  return { content: [{ type: "image", mimeType: b.getContentType() || "image/jpeg", data: Utilities.base64Encode(b.getBytes()) }] };
}
