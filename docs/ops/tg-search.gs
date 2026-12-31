/**
 * 텔레그램 찾기 보내기 (요청 #5557, 설계 docs/design/tg-search-d1.md 4절)
 *
 * collector-feed.gs와 **같은 앱 스크립트 프로젝트에 파일 하나로 더한다**(그 파일의 방 고르기·Drive 읽기 함수를 함께 쓴다). 이름은 모두 tgSearch로 시작한다.
 * 하는 일: 드라이브에 모인 텔레그램 글·첨부 이름·문서 속 글자를 찾기 사본(Cloudflare, https://find.bokdoong.com)으로 보낸다. Supabase로는 아무것도 보내지 않는다. AI를 부르지 않는다.
 *   - 매시: 텔레그램 보내기(tgFeed_run)가 방금 읽은 메시지를 그대로 쓴다(Drive를 다시 읽지 않음). 실패해도 그 보내기는 멈추지 않는다.
 *   - 지난 것: tgSearch_back이 방마다 최근 달부터 거꾸로 읽어 보낸다. 다 끝나면 예약을 스스로 지운다. 같은 메시지는 한 번만 들어가므로 다시 돌려도 된다.
 *   - 문서 글자: tgSearch_docs가 아직 안 읽은 문서를 몇 개씩 읽는다(한글은 tg-search-hwp.gs, PDF·워드 등은 구글 문서로 잠깐 바꿔 글자만 읽고 그 임시본을 지운다).
 * 가족 방: 스크립트 속성 TG_FEED_FAMILY_ROOM이 가리키는 방을 정확히 하나 찾았을 때만 보내기를 시작한다(못 찾으면 아무것도 보내지 않음). 받는 쪽도 방 번호로 한 번 더 막는다.
 * 로그에는 개수만 적는다(방 이름·번호·글·파일 이름 없음).
 *
 * 스크립트 속성: TG_SEARCH_SECRET(Cloudflare의 INGEST_SECRET과 같은 값, 32자 이상) · TG_SEARCH_ON('켬'일 때만 보냄) · TG_SEARCH_BUDGET(지난 것 하루 URL 호출 몫, 기본 3000).
 */
var TG_SEARCH_URL = 'https://find.bokdoong.com';
var TG_SEARCH_SECRET_KEY = 'TG_SEARCH_SECRET';
var TG_SEARCH_ON_KEY = 'TG_SEARCH_ON';
var TG_SEARCH_STATE_KEY = 'TG_SEARCH_STATE';      // {back: {방 번호: [끝낸 달]}, fetch: {d, n}, last}
var TG_SEARCH_ROOMS_KEY = 'TG_SEARCH_ROOMS';      // {방 번호: 보낸 가장 큰 메시지 번호}
var TG_SEARCH_TEMP_KEY = 'TG_SEARCH_TEMP';        // 지우지 못한 임시본 번호(다음 실행이 먼저 지운다)
var TG_SEARCH_BUDGET_KEY = 'TG_SEARCH_BUDGET';
var TG_SEARCH_BUDGET_DEFAULT = 3000;
var TG_SEARCH_MAX_MESSAGES = 150;                 // 서버 한 번 상한
var TG_SEARCH_MAX_CHARS = 20000;                  // 한 번에 보내는 글자(무료 Worker의 계산 시간 안)
var TG_SEARCH_MAX_SENDS = 80;                     // 한 번 실행에 보낼 묶음
var TG_SEARCH_DOCS_PER_RUN = 12;
var TG_SEARCH_DOC_BYTES = 20 * 1024 * 1024;
var TG_SEARCH_DOC_CHARS = 12000;
var TG_SEARCH_FILES_FOLDER = 'files';
var TG_SEARCH_TIME_MS = 4.5 * 60 * 1000;
var TG_SEARCH_EXT = {
  photo: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'bmp'],
  doc: ['hwp', 'hwpx', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'odt', 'ods', 'odp', 'csv', 'md'],
  video: ['mp4', 'mov', 'avi', 'mkv', 'webm', 'm4v', '3gp'],
  audio: ['mp3', 'm4a', 'ogg', 'oga', 'opus', 'wav', 'aac', 'flac'],
};
var TG_SEARCH_GOOGLE = {   // 구글이 바꿔 주는 종류 → [임시본 형식, 글자로 내보내는 형식]
  pdf: ['document', 'text/plain'], doc: ['document', 'text/plain'], docx: ['document', 'text/plain'], rtf: ['document', 'text/plain'], odt: ['document', 'text/plain'],
  xls: ['spreadsheet', 'text/csv'], xlsx: ['spreadsheet', 'text/csv'], ods: ['spreadsheet', 'text/csv'], ppt: ['presentation', 'text/plain'], pptx: ['presentation', 'text/plain'], odp: ['presentation', 'text/plain'],
};

// ── 손으로 [실행]하는 함수 ───────────────────────────────────────────────

/** 상태 보기(개수만). 켜기 전에 먼저 실행해 가족 방 확인과 비밀값이 맞는지 본다. 아무것도 보내지 않는다. */
function tgSearch_check() {
  var res = tgSearch_post_('/state', {}), st = tgSearch_loadState_(), months = 0;
  Object.keys(st.back).forEach(function (k) { months += st.back[k].length; });
  var fam = tgFeed_rooms_(['*']).family;
  Logger.log([
    '보내기: ' + (tgSearch_enabled_() ? '켬' : '꺼짐'),
    '가족 방 빼기: ' + (fam === 'ok' ? '확인됨' : '확인 안 됨(' + fam + ') — 이 상태로는 아무것도 보내지 않습니다'),
    '받는 쪽: ' + (res.code === 200 ? '연결됨 · 오늘 쓴 줄 ' + res.json.written + ' · 글자 기다리는 문서 ' + res.json.docs_todo + ' · 가장 오래된 글 ' + (res.json.oldest || '없음') : '연결 안 됨(HTTP ' + res.code + ')'),
    '지난 것: 방 ' + Object.keys(st.back).length + '곳 · 끝낸 달 ' + months + '개 · 마지막 ' + (st.last || '없음'),
    '예약: ' + feedTriggerSummary_(['tgSearch_back', 'tgSearch_docs'], '없음'),
  ].join('\n'));
}
function tgSearch_on() { PropertiesService.getScriptProperties().setProperty(TG_SEARCH_ON_KEY, '켬'); Logger.log('켰습니다. 다음 매시 텔레그램 보내기부터 함께 보냅니다.'); }
/** 끄기: 매시 보내기·지난 것·문서 글자를 모두 멈춘다. */
function tgSearch_off() {
  PropertiesService.getScriptProperties().setProperty(TG_SEARCH_ON_KEY, '끔');
  tgSearch_dropTriggers_(['tgSearch_back', 'tgSearch_docs']);
  Logger.log('껐습니다.');
}
/** 지난 것 넣기를 10분마다, 문서 글자 읽기를 1시간마다 돌린다. */
function tgSearch_install() {
  tgSearch_dropTriggers_(['tgSearch_back', 'tgSearch_docs']);
  ScriptApp.newTrigger('tgSearch_back').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('tgSearch_docs').timeBased().everyHours(1).create();
  Logger.log('지난 것 넣기와 문서 글자 읽기를 예약했습니다.');
}
/** 찾기 사본을 새로 만들었을 때(모두 지운 뒤): 어디까지 보냈는지 잊고 처음부터 다시 보낸다. */
function tgSearch_restart() {
  var p = PropertiesService.getScriptProperties();
  p.deleteProperty(TG_SEARCH_STATE_KEY); p.deleteProperty(TG_SEARCH_ROOMS_KEY);
  Logger.log('처음부터 다시 보냅니다. tgSearch_install을 실행하세요.');
}

// ── 매시 보내기(collector-feed.gs의 tgFeed_runCore_가 부른다) ─────────────

/** 텔레그램 보내기가 방금 읽은 메시지 가운데 아직 안 보낸 것을 보낸다. 어떤 실패도 그 보내기를 멈추지 않는다. */
function tgSearch_collect_(run, room, family, parsedList, days) {
  try {
    if (run.search === undefined) run.search = tgSearch_enabled_() && family === 'ok' ? { rooms: tgSearch_loadRooms_(), added: 0, sends: 0, stop: '' } : null;
    var a = run.search;
    if (!a || a.stop || room.family || !parsedList || !parsedList.length) return;
    var lastId = a.rooms[room.key] || '';
    var fresh = parsedList.filter(function (p) { return p && p.search && tgFeedIdAfter(p.id, lastId); });
    if (!fresh.length) return;
    var win = tgFeedWindowRange(days);
    var att = fresh.some(function (p) { return !!p.search.kind; }) ? tgSearch_files_(run, room, tgFeedMonthsOf(days), win.fromMs - 3600000, Date.now() + 3600000) : {};
    if (!tgSearch_send_(a, room, tgSearchRows(fresh, att || {}), false)) return;
    a.rooms[room.key] = tgFeedMaxId(fresh);
    tgSearch_saveRooms_(a.rooms);
  } catch (e) {
    if (run.search) run.search.stop = '오류';
    Logger.log('텔레그램 찾기 보내기 오류 — 이번에는 멈추고 텔레그램 보내기는 계속합니다.');
  }
}

/** 메시지 묶음을 보낸다. 멈춰야 하면 a.stop을 채우고 false. */
function tgSearch_send_(a, room, rows, back) {
  var parts = tgSearchSplit(rows);
  for (var i = 0; i < parts.length; i++) {
    if (a.sends >= TG_SEARCH_MAX_SENDS) { a.stop = '한 번에 보낼 묶음 상한'; return false; }
    var body = { room: room.key, label: room.label, messages: parts[i] };
    if (back) body.back = true;
    var res = tgSearch_post_('/put', body);
    a.sends++;
    if (res.code === 200) { a.added += (res.json && res.json.added) || 0; continue; }
    if (res.code === 400 || res.code === 403) { Logger.log('받는 쪽이 묶음 하나를 거절해 넘김(HTTP ' + res.code + ')'); continue; }
    a.stop = res.code === 401 ? '비밀값 불일치(401)' : res.code === 409 ? '자리 참' : res.code === 429 ? '오늘 쓸 몫을 다 씀' : '연결 실패(HTTP ' + res.code + ')';
    return false;
  }
  return true;
}

// ── 지난 것 ──────────────────────────────────────────────────────────────

/** 한 번(6분 안): 방마다 최근 달부터 거꾸로 한 달씩. 한 달을 다 보낸 뒤에만 끝낸 달로 적는다. */
function tgSearch_back() {
  if (!tgSearch_enabled_()) { Logger.log('꺼져 있습니다(tgSearch_on 먼저).'); return; }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) { Logger.log('다른 텔레그램 작업이 돌고 있어 이번에는 건너뜁니다.'); return; }
  try {
    var started = Date.now(), found = tgFeed_rooms_(['*']);
    if (found.family !== 'ok') { Logger.log('가족 방을 확인하지 못해 아무것도 보내지 않습니다(' + found.family + ').'); return; }
    var st = tgSearch_loadState_(), today = callFeedKstDay(started);
    if (st.fetch.d !== today) st.fetch = { d: today, n: 0 };
    var run = { state: { fetch: st.fetch }, started: started, readLimit: started + TG_SEARCH_TIME_MS, budget: tgSearch_budget_(), statFiles: 0, statMs: 0, token: '', dirs: null, dirsDirty: false };
    var a = { added: 0, sends: 0, stop: '' }, months = 0, left = false;
    // 달 우선: 모든 방의 최근 달을 먼저 채운다(한 방의 옛 달보다 다른 방의 최근 달이 쓸모 있다).
    var work = [];
    found.rooms.filter(function (r) { return !r.family; }).forEach(function (room) {
      var done = st.back[room.key] || [];
      tgSearch_months_(room).forEach(function (m) { if (done.indexOf(m) < 0) work.push({ room: room, month: m }); });
    });
    work.sort(function (x, y) { return x.month < y.month ? 1 : x.month > y.month ? -1 : 0; });
    for (var i = 0; i < work.length && !a.stop; i++) {
      if (Date.now() > run.readLimit) { a.stop = '시간 제한'; break; }
      if (!tgSearch_month_(run, a, work[i].room, work[i].month)) break;
      (st.back[work[i].room.key] = st.back[work[i].room.key] || []).push(work[i].month);
      months++;
      tgSearch_saveState_(st);
    }
    left = months < work.length;
    tgFeed_saveDirs_(run);
    st.last = new Date().toISOString().slice(0, 16) + ' ' + (left ? a.stop || '이어 함' : '모두 끝');
    tgSearch_saveState_(st);
    if (!left || a.stop === '자리 참') tgSearch_dropTriggers_(['tgSearch_back']);
    Logger.log('지난 것: 달 ' + months + '개 · 새로 ' + a.added + '개 · 오늘 URL 호출 ' + st.fetch.n + ' / ' + run.budget + ' · ' + (left ? '멈춘 까닭: ' + (a.stop || '남은 달 있음') : '모두 끝 — 예약을 지웠습니다'));
  } finally { lock.releaseLock(); }
}

/** 한 방의 한 달. 다 보냈으면 true. 몫·시간이 모자랄 것 같으면 읽기 전에 멈춘다. */
function tgSearch_month_(run, a, room, month) {
  var dirs = tgFeed_dirIds_(run, room, [month + '-15']), ids = [];
  for (var j = 0; j < dirs.length; j++) {
    var lst = tgFeed_listFiles_(run, dirs[j], 0, Date.now() + 3600000);
    if (lst.error) { a.stop = lst.error === 'quota' ? 'URL 호출 하루 한도' : '목록 실패'; return false; }
    ids = ids.concat(lst.files);
  }
  // 큰 달은 나눠 읽는다: 읽은 조각은 바로 보낸다(다시 와도 같은 메시지는 한 번만 들어간다). 하루 몫보다 큰 달도 끝나게 읽은 자리를 기억한다.
  var cache = CacheService.getScriptCache(), key = 'TG_SEARCH_AT_' + room.key + '_' + month, from = Number(cache.get(key)) || 0;
  ids.sort();
  if (from > ids.length) from = 0;
  var att = tgSearch_files_(run, room, [month], 0, Date.now() + 3600000);
  if (att === null) { a.stop = '첨부 목록 실패'; return false; }
  for (; from < ids.length; from += 300) {
    var part = ids.slice(from, from + 300);
    if (run.state.fetch.n + part.length > run.budget) { a.stop = '오늘 URL 호출 몫 도달'; return false; }
    if (Date.now() + 15000 > run.readLimit) { a.stop = '시간 제한'; return false; }
    var parsed = [];
    var got = tgFeed_fetchFiles_(run, part, function (text, fileId) { var p = tgSearch_parse_(text, fileId); if (p) parsed.push(p); });
    if (got.status !== 'ok' || got.unread) { a.stop = got.status === 'quota' ? 'URL 호출 하루 한도' : got.status === 'time' ? '시간 제한' : '파일 못 읽음'; return false; }
    if (!tgSearch_send_(a, room, tgSearchRows(parsed, att), true)) return false;
    cache.put(key, String(from + part.length), 21600);
  }
  cache.remove(key);
  return true;
}
function tgSearch_parse_(text, fileId) {
  try {
    var obj = JSON.parse(String(text).replace(/^\uFEFF/, '')), p = tgFeedParseMessage(obj);
    if (p) p.search = tgSearchExtra(obj, p.id, fileId);
    return p;
  } catch (e) { return null; }
}

// ── 문서 속 글자 ─────────────────────────────────────────────────────────

function tgSearch_docs() {
  if (!tgSearch_enabled_()) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    var started = Date.now();
    tgSearch_cleanTemp_();
    var todo = tgSearch_post_('/docs', { limit: TG_SEARCH_DOCS_PER_RUN });
    if (todo.code !== 200) { Logger.log('문서 목록을 받지 못함(HTTP ' + todo.code + ')'); return; }
    var read = 0, empty = 0;
    for (var i = 0; i < todo.json.items.length && Date.now() - started < TG_SEARCH_TIME_MS; i++) {
      var d = todo.json.items[i], text = '';
      try { text = tgSearch_docText_(d.file, d.ext); } catch (e) { text = ''; }
      var res = tgSearch_post_('/doc', { key: d.key, text: Array.from(String(text || '')).slice(0, TG_SEARCH_DOC_CHARS).join('') });
      if (res.code !== 200) { Logger.log('문서 글자를 보내지 못함(HTTP ' + res.code + ')'); break; }
      if (text) read++; else empty++;
    }
    Logger.log('문서 글자: 읽음 ' + read + '개 · 못 읽음 ' + empty + '개');
  } finally { lock.releaseLock(); }
}
function tgSearch_drive_(path, opt) {
  opt = opt || {};
  opt.headers = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  opt.muteHttpExceptions = true;
  return UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + path, opt);
}
/** 문서 하나의 글자. 못 읽으면 ''. 원본은 고치지 않는다. */
function tgSearch_docText_(fileId, ext) {
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(fileId)) return '';
  var id = encodeURIComponent(fileId);
  var meta = tgSearch_drive_(id + '?fields=size&supportsAllDrives=true');
  if (meta.getResponseCode() !== 200 || Number(JSON.parse(meta.getContentText()).size || 0) > TG_SEARCH_DOC_BYTES) return '';
  if (TG_SEARCH_GOOGLE[ext]) return tgSearch_googleText_(id, TG_SEARCH_GOOGLE[ext]);
  if (['hwp', 'hwpx', 'txt', 'csv', 'md'].indexOf(ext) < 0) return '';
  var got = tgSearch_drive_(id + '?alt=media&supportsAllDrives=true');
  if (got.getResponseCode() !== 200) return '';
  var blob = got.getBlob();
  if (ext === 'hwp') return tgSearchHwp.read(new Uint8Array(blob.getBytes()), TG_SEARCH_DOC_CHARS);
  if (ext === 'hwpx') {
    var out = [], size = 0;
    Utilities.unzip(blob.setContentType('application/zip')).map(function (f) { return { n: Number((/section(\d+)\.xml$/i.exec(f.getName()) || [])[1]), f: f }; })
      .filter(function (x) { return isFinite(x.n) && /^Contents\//i.test(x.f.getName()); }).sort(function (x, y) { return x.n - y.n; })
      .forEach(function (x) { if (size < TG_SEARCH_DOC_CHARS) { var t = tgSearchHwp.xml(x.f.getDataAsString('UTF-8')); size += t.length; out.push(t); } });
    return out.join('\n');
  }
  if (ext === 'txt' || ext === 'csv' || ext === 'md') { var t = blob.getDataAsString('UTF-8'); return t.indexOf('\uFFFD') < 0 ? t : blob.getDataAsString('EUC-KR'); }
  return '';
}
/** 구글 형식으로 잠깐 복사해 글자만 읽고 복사본을 지운다. 지우지 못하면 번호를 적어 두고 다음 실행이 지운다. */
function tgSearch_googleText_(id, how) {
  var made = tgSearch_drive_(id + '/copy?fields=id&supportsAllDrives=true', { method: 'post', contentType: 'application/json', payload: JSON.stringify({ name: '텔레그램 찾기 임시본', mimeType: 'application/vnd.google-apps.' + how[0], parents: ['root'] }) });
  if (made.getResponseCode() !== 200) return '';
  var copy = String(JSON.parse(made.getContentText()).id || '');
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(copy) || copy === decodeURIComponent(id)) return '';
  tgSearch_temp_(function (list) { return list.concat([copy]); });
  try {
    var got = tgSearch_drive_(encodeURIComponent(copy) + '/export?mimeType=' + encodeURIComponent(how[1]));
    return got.getResponseCode() === 200 ? got.getContentText('UTF-8') : '';
  } finally { tgSearch_cleanTemp_(); }
}
function tgSearch_temp_(change) {
  var props = PropertiesService.getScriptProperties(), list = [];
  try { list = JSON.parse(props.getProperty(TG_SEARCH_TEMP_KEY) || '[]'); } catch (e) { list = []; }
  list = change(Array.isArray(list) ? list : []).slice(-50);
  if (list.length) props.setProperty(TG_SEARCH_TEMP_KEY, JSON.stringify(list)); else props.deleteProperty(TG_SEARCH_TEMP_KEY);
}
/** 이 스크립트가 만든 임시본만 지운다(번호는 만들 때 적은 것뿐). */
function tgSearch_cleanTemp_() {
  tgSearch_temp_(function (list) {
    return list.filter(function (copy) { try { var c = tgSearch_drive_(encodeURIComponent(copy) + '?supportsAllDrives=true', { method: 'delete' }).getResponseCode(); return c !== 204 && c !== 200 && c !== 404; } catch (e) { return true; } });
  });
}

// ── Apps Script 도우미 ───────────────────────────────────────────────────

function tgSearch_enabled_() { return PropertiesService.getScriptProperties().getProperty(TG_SEARCH_ON_KEY) === '켬'; }
function tgSearch_budget_() { var n = Number(PropertiesService.getScriptProperties().getProperty(TG_SEARCH_BUDGET_KEY)); return isFinite(n) && n >= 200 ? Math.floor(n) : TG_SEARCH_BUDGET_DEFAULT; }
function tgSearch_dropTriggers_(names) { ScriptApp.getProjectTriggers().forEach(function (t) { if (names.indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); }); }
function tgSearch_post_(path, body) {
  var secret = PropertiesService.getScriptProperties().getProperty(TG_SEARCH_SECRET_KEY) || '';
  if (secret.length < 32) throw new Error('스크립트 속성에 ' + TG_SEARCH_SECRET_KEY + '가 없거나 짧습니다(32자 이상).');
  try {
    var res = UrlFetchApp.fetch(TG_SEARCH_URL + path, { method: 'post', contentType: 'application/json', headers: { 'x-tg-search-secret': secret }, payload: JSON.stringify(body), muteHttpExceptions: true, followRedirects: false });
    var json = null; try { json = JSON.parse(res.getContentText()); } catch (e) { json = null; }
    return { code: json ? res.getResponseCode() : res.getResponseCode() === 200 ? 0 : res.getResponseCode(), json: json };
  } catch (e) { return { code: 0, json: null }; }
}
function tgSearch_readJson_(key) { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(key) || 'null'); } catch (e) { return null; } }
function tgSearch_loadState_() { return tgSearchState(tgSearch_readJson_(TG_SEARCH_STATE_KEY)); }
function tgSearch_saveState_(st) { tgSearch_put_(TG_SEARCH_STATE_KEY, JSON.stringify(tgSearchPack(st))); }
function tgSearch_loadRooms_() { return tgSearchRooms(tgSearch_readJson_(TG_SEARCH_ROOMS_KEY)); }
function tgSearch_saveRooms_(rooms) { tgSearch_put_(TG_SEARCH_ROOMS_KEY, JSON.stringify(rooms)); }
function tgSearch_put_(key, text) {
  if (callFeedBytes(text) > 9000) { Logger.log('보낸 자리가 너무 커서 저장하지 않았습니다(다시 보내도 겹치지 않습니다).'); return; }
  PropertiesService.getScriptProperties().setProperty(key, text);
}
function tgSearch_months_(room) {
  var out = [], mf = callFeed_onlyChild_(room.folder, TG_FEED_MESSAGES_FOLDER), it = mf ? mf.getFolders() : null;
  while (it && it.hasNext()) { var n = it.next().getName(); if (/^\d{4}-\d{2}$/.test(n)) out.push(n); }
  return out;
}
/** 첨부 목록: files/<달>에서 {메시지 번호: {id, md5}}. 실패하면 null. */
function tgSearch_files_(run, room, months, fromMs, toMs) {
  var out = {}, filesFolder = callFeed_onlyChild_(room.folder, TG_SEARCH_FILES_FOLDER);
  if (!filesFolder) return out;
  for (var i = 0; i < months.length; i++) {
    var mf = callFeed_onlyChild_(filesFolder, months[i]), pageToken = '';
    if (!mf) continue;
    var q = "'" + mf.getId() + "' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder' and modifiedTime > '" + new Date(Math.max(0, fromMs)).toISOString() + "' and modifiedTime < '" + new Date(toMs).toISOString() + "'";
    do {
      var resp = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files?q=' + encodeURIComponent(q) + '&fields=' + encodeURIComponent('nextPageToken,files(id,name,md5Checksum)') + '&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true' + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : ''),
        { method: 'get', headers: { Authorization: 'Bearer ' + tgFeed_token_(run) }, muteHttpExceptions: true });
      run.state.fetch.n++;
      if (resp.getResponseCode() !== 200) return null;
      var body = JSON.parse(resp.getContentText());
      (body.files || []).forEach(function (f) { var m = /^(\d{1,15})_/.exec(String(f.name || '')); if (m && !out[Number(m[1])]) out[Number(m[1])] = { id: f.id, md5: f.md5Checksum || '' }; });
      pageToken = body.nextPageToken || '';
    } while (pageToken);
  }
  return out;
}

// ── 순수 함수 (tests/security/tg-search-gas.test.mjs가 시험) ─────────────

/** 메시지 JSON에서 찾기에 더 필요한 것: 첨부 이름·종류, 메시지 파일 번호. */
function tgSearchExtra(obj, id, jsonId) {
  var path = typeof obj.attachment_path === 'string' ? obj.attachment_path : '', orig = typeof obj.original_filename === 'string' ? obj.original_filename : '', type = String(obj.media_type || '').toLowerCase();
  var out = { file: '', kind: '' };
  if (!path && !orig && !type && !obj.attachment_pending) return out;
  var base = path ? path.split('/').pop() : '';
  if (base.indexOf(id + '_') === 0) base = base.slice(String(id).length + 1);
  var ext = String(obj.file_extension || (/\.([A-Za-z0-9]{1,8})$/.exec(orig || base) || ['', ''])[1] || '').toLowerCase().replace(/^\./, '');
  var by = Object.keys(TG_SEARCH_EXT).filter(function (k) { return TG_SEARCH_EXT[k].indexOf(ext) >= 0; })[0];
  out.kind = by === 'doc' ? 'doc' : type === 'photo' || type === 'sticker' ? 'photo' : type === 'video' || type === 'video_note' || type === 'animation' ? 'video' : type === 'voice' || type === 'audio' ? 'audio' : by || 'other';
  var name = orig || (base && !/^attachment(\.|$)/.test(base) ? base : '');
  // 이름 없는 사진·음성은 종류만 보낸다('사진'을 찾을 때 모든 사진이 나오지 않게). 앞뒤 대화에는 보인다.
  out.file = Array.from(callFeedNfc(name).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim()).slice(0, 200).join('');
  return out;
}
/** 읽은 메시지 → 보낼 모양. 시스템 메시지와 글도 첨부도 없는 것은 뺀다. */
function tgSearchRows(parsedList, att) {
  var seen = {}, out = [];
  (parsedList || []).forEach(function (p) {
    var id = p && Number(p.id);
    if (!p || p.service || !p.search || !Number.isSafeInteger(id) || id < 1 || seen[id]) return;
    if (!p.hasText && !p.search.kind) return;
    seen[id] = true;
    var row = { id: id, at: p.at }, who = p.senderSelf === true ? '나' : p.senderName;
    if (who) row.who = Array.from(who).slice(0, 40).join('');
    if (p.hasText) row.text = p.text;
    if (p.search.kind) {
      if (p.search.file) row.file = p.search.file;
      row.kind = p.search.kind;
      var a = att && att[id];
      if (a && /^[A-Za-z0-9_-]{10,200}$/.test(a.id || '')) { row.file_id = a.id; if (row.kind === 'doc' && /^[0-9a-f]{32}$/.test(a.md5 || '')) row.md5 = a.md5; }
    }
    out.push(row);
  });
  return out.sort(function (x, y) { return x.id - y.id; });
}
/** 서버 한 번 상한(150개·2만 자) 안으로 나눈다. */
function tgSearchSplit(rows) {
  var parts = [], cur = [], chars = 0;
  (rows || []).forEach(function (r) {
    var n = (r.text || '').length + (r.file || '').length;
    if (cur.length && (cur.length >= TG_SEARCH_MAX_MESSAGES || chars + n > TG_SEARCH_MAX_CHARS)) { parts.push(cur); cur = []; chars = 0; }
    cur.push(r); chars += n;
  });
  if (cur.length) parts.push(cur);
  return parts;
}
function tgSearchRooms(raw) {
  var out = {};
  if (raw && typeof raw === 'object') Object.keys(raw).forEach(function (k) { if (/^-?\d{1,20}$/.test(k) && /^\d{1,15}$/.test(String(raw[k]))) out[k] = String(raw[k]); });
  return out;
}
/** 끝낸 달은 이어진 구간으로 줄여 적는다(방이 많아도 속성 한 칸 9KB 안): '2610-2701' = 2026년 10월부터 2027년 1월. */
function tgSearchPack(st) {
  var back = {}, no = function (m) { return Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1; }, name = function (n) { return String(Math.floor(n / 12) % 100).padStart(2, '0') + String(n % 12 + 1).padStart(2, '0'); };
  Object.keys(st.back).forEach(function (k) {
    var list = st.back[k].map(no).sort(function (x, y) { return x - y; }), runs = [];
    list.forEach(function (n) { var l = runs[runs.length - 1]; if (l && n <= l[1] + 1) l[1] = n; else runs.push([n, n]); });
    back[k] = runs.map(function (r) { return name(r[0]) + '-' + name(r[1]); }).join(' ');
  });
  return { back: back, fetch: st.fetch, last: st.last };
}
function tgSearchState(raw) {
  var st = { back: {}, fetch: { d: '', n: 0 }, last: '' };
  if (!raw || typeof raw !== 'object') return st;
  Object.keys(raw.back || {}).forEach(function (k) {
    if (!/^-?\d{1,20}$/.test(k) || typeof raw.back[k] !== 'string') return;
    st.back[k] = [];
    raw.back[k].split(' ').forEach(function (r) {
      var m = /^(\d\d)(\d\d)-(\d\d)(\d\d)$/.exec(r); if (!m) return;
      for (var n = Number(m[1]) * 12 + Number(m[2]) - 1, end = Number(m[3]) * 12 + Number(m[4]) - 1; n <= end; n++) st.back[k].push('20' + String(Math.floor(n / 12)).padStart(2, '0') + '-' + String(n % 12 + 1).padStart(2, '0'));
    });
  });
  if (raw.fetch && /^\d{4}-\d{2}-\d{2}$/.test(raw.fetch.d || '') && raw.fetch.n >= 0) st.fetch = { d: raw.fetch.d, n: Math.floor(raw.fetch.n) };
  if (typeof raw.last === 'string') st.last = raw.last.slice(0, 80);
  return st;
}
