/**
 * 魔方作品展：學生作品雲端（Google Apps Script）
 * 作品存放在老師自己的 Google 雲端硬碟資料夾「魔方作品展-學生作品」。
 * 設定方式請看網站的 guide.html「學生自己上傳作品」一節。
 */

// ====== 老師要修改的設定（改完記得「部署 → 管理部署 → 編輯 → 新版本」） ======
var UPLOAD_CODE = '1234';               // 全班共用的「上傳通關碼」，告訴學生
var ADMIN_PASSWORD = '請改成老師自己的密碼'; // 老師管理用密碼，不要告訴學生
var MAX_MB = 15;                        // 每個檔案大小上限（MB）
var FOLDER_NAME = '魔方作品展-學生作品';
// ==========================================================================

var EXTS = ['glb', 'obj', 'stl'];

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    if (p.action === 'list') return json_({ ok: true, works: listWorks_() });
    if (p.action === 'file') return fileOut_(p.id);
    return json_({ ok: true, message: '魔方作品展雲端運作中' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var isAdmin = !!req.admin && req.admin === ADMIN_PASSWORD;
    if (req.admin && !isAdmin) return json_({ ok: false, error: '老師密碼錯誤' });
    if (req.action === 'adminCheck') return json_({ ok: isAdmin });
    if (req.action === 'upload') return json_(upload_(req, isAdmin));
    if (req.action === 'delete') return json_(remove_(req, isAdmin));
    if (req.action === 'check') return json_(check_(req));
    return json_({ ok: false, error: '不明的動作' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

/* ---------- 動作 ---------- */
function upload_(req, isAdmin) {
  if (!isAdmin && String(req.code || '').trim() !== String(UPLOAD_CODE)) return { ok: false, error: '上傳通關碼錯誤，請問老師' };
  var who = ident_(req);
  if (!who.ok) return who;
  if (!isAdmin && !/^\d{4,8}$/.test(String(req.pin || ''))) return { ok: false, error: 'PIN 碼要 4～8 位數字' };
  var ext = String(req.ext || '').toLowerCase();
  if (EXTS.indexOf(ext) < 0) return { ok: false, error: '只接受 .glb、.obj、.stl 檔' };
  var bytes = Utilities.base64Decode(String(req.data || ''));
  if (!bytes.length) return { ok: false, error: '檔案是空的' };
  if (bytes.length > MAX_MB * 1024 * 1024) return { ok: false, error: '檔案太大，上限 ' + MAX_MB + ' MB' };

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var props = PropertiesService.getScriptProperties();
    var old = read_(props, who.key);
    if (old && !isAdmin && old.pinHash !== hash_(who.key, req.pin)) {
      return { ok: false, error: 'PIN 碼不對。這個座號已經有作品了；忘記 PIN 請找老師刪除後重傳' };
    }
    var title = clean_(req.title, 40) || '我的作品';
    var author = clean_(req.author, 20);
    var blob = Utilities.newBlob(bytes, 'application/octet-stream', who.cls + '-' + who.seat + '-' + title + '.' + ext);
    var file = folder_().createFile(blob);
    if (old && old.fileId) { try { DriveApp.getFileById(old.fileId).setTrashed(true); } catch (e) { /* 舊檔已不在 */ } }
    var entry = {
      cls: who.cls, seat: who.seat, title: title, author: author, ext: ext,
      size: bytes.length, fileId: file.getId(), updated: new Date().toISOString(),
      pinHash: old && isAdmin ? old.pinHash : (isAdmin && !req.pin ? '' : hash_(who.key, req.pin)),
    };
    props.setProperty('w:' + who.key, JSON.stringify(entry));
    return { ok: true, id: who.key, replaced: !!old };
  } finally {
    lock.releaseLock();
  }
}

function remove_(req, isAdmin) {
  var who = ident_(req);
  if (!who.ok) return who;
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var props = PropertiesService.getScriptProperties();
    var old = read_(props, who.key);
    if (!old) return { ok: false, error: '找不到這個座號的作品' };
    if (!isAdmin && old.pinHash !== hash_(who.key, req.pin)) return { ok: false, error: 'PIN 碼不對' };
    try { DriveApp.getFileById(old.fileId).setTrashed(true); } catch (e) { /* 已不在 */ }
    props.deleteProperty('w:' + who.key);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function check_(req) {
  var who = ident_(req);
  if (!who.ok) return who;
  var old = read_(PropertiesService.getScriptProperties(), who.key);
  if (!old) return { ok: true, exists: false };
  return { ok: true, exists: true, pinOk: old.pinHash === hash_(who.key, req.pin), work: publicEntry_(who.key, old) };
}

function listWorks_() {
  var all = PropertiesService.getScriptProperties().getProperties();
  var out = [];
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('w:') !== 0) return;
    try { out.push(publicEntry_(k.slice(2), JSON.parse(all[k]))); } catch (e) { /* 略過壞資料 */ }
  });
  out.sort(function (a, b) {
    return a.cls === b.cls ? (Number(a.seat) - Number(b.seat) || (a.seat < b.seat ? -1 : 1)) : (a.cls < b.cls ? -1 : 1);
  });
  return out;
}

function fileOut_(id) {
  var e = read_(PropertiesService.getScriptProperties(), String(id || ''));
  if (!e) return json_({ ok: false, error: '找不到作品' });
  var bytes = DriveApp.getFileById(e.fileId).getBlob().getBytes();
  return ContentService.createTextOutput(Utilities.base64Encode(bytes)).setMimeType(ContentService.MimeType.TEXT);
}

/* ---------- 小工具 ---------- */
function ident_(req) {
  var cls = clean_(req.cls, 12), seat = clean_(req.seat, 12);
  if (!cls || !seat) return { ok: false, error: '請填班級和座號' };
  if (!/^[0-9A-Za-z一-鿿]+$/.test(cls + seat)) return { ok: false, error: '班級、座號只能用數字、英文或中文' };
  return { ok: true, cls: cls, seat: seat, key: cls + '-' + seat };
}
function clean_(s, n) { return String(s || '').replace(/[\u0000-\u001f<>"'\\/]/g, '').trim().slice(0, n); }
function hash_(key, pin) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'mcar|' + key + '|' + String(pin || ''), Utilities.Charset.UTF_8);
  return Utilities.base64Encode(raw);
}
function read_(props, key) {
  var s = props.getProperty('w:' + key);
  return s ? JSON.parse(s) : null;
}
function publicEntry_(key, e) {
  return { id: key, cls: e.cls, seat: e.seat, title: e.title, author: e.author, ext: e.ext, size: e.size, updated: e.updated };
}
function folder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('folderId');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* 重建 */ } }
  var folder = DriveApp.createFolder(FOLDER_NAME);
  props.setProperty('folderId', folder.getId());
  return folder;
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** 第一次設定時，在編輯器上方選這個函式按「執行」，用來授權存取雲端硬碟 */
function setup() {
  var f = folder_();
  Logger.log('作品資料夾：' + f.getUrl());
}
