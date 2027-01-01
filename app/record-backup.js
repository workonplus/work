// PRIVACY-백업안내(S66-01, 시안 docs/design/mockups/backup-export.html, PR 2677 사용자 확정 11/15·11/16): '내 기록 백업'의 화면 주인 하나.
// ① 내 프로필 '내 기록 백업' 칸(mountRecordBackup): 종류별 체크 → [지금 백업], '매주 자동으로' 스위치(기본 꺼짐).
// ② 백업이 끝나면 한 줄 알림: 칸이 열려 있으면 칸 안에, 자동 백업이면 화면 맨 위 알림 줄(notice-bar.js)에.
// ③ 가입 직후(계정이 만들어진 지 14일 안) 한 번만 띄우는 안내(startRecordBackup): 맨 위 알림 줄 [자동 백업 켜기] [나중에]. 누르면 다시 띄우지 않는다.
// 저장: 스위치·안내 본 것은 서버 화면 기억 record_backup({auto, intro}, view-prefs.js — 기기 저장 없음). 고른 종류는 이 화면 메모리에만(다음엔 다시 전부).
// 백업 파일은 서버 함수 record-backup이 본인 구글 드라이브 '복둥닷컴 백업/날짜' 폴더에만 만든다(서버에 사본 없음). 이 파일이 그 함수를 부르는 유일한 곳이다.
// 요청 5424: 새로 만드는 맨 위 폴더는 '복둥닷컴 백업'. 이미 있는 'WORK ON+ 백업'·'노조+ 백업'은 백업할 때 서버가 이름만 바꾼다(_shared/brand-folders.mjs).
//   화면은 서버가 알려 준 실제 폴더 이름(status folder_name·run root_name)을 쓰고, 모를 때만 기본 이름 '복둥닷컴 백업'.
// S69-42: 서버가 백업할 때 옛 이름('노조+ 백업')을 새 이름으로 바꾸므로 기본 이름도 누구나 새 이름(사용자 화면 포함).
// 종류 목록은 서버가 정한다(요청 3648 B2): 텔레그램·통화는 서버 허용 표에 그 기능이 있는 작업공간에만 오고, default:false인 종류(가족 기록·텔레그램·통화)는
//   처음에 꺼진 채로 보이며 매주 자동 백업에는 넣지 않는다(defaultKinds 한 곳).
// ④ 자동 백업이 멈춘 것 한 줄(stoppedLine): 자동 백업을 켠 사람만. 마지막 성공이 14일을 넘었는데 이번 자동 백업도 안 됐거나, 드라이브 연결이 끊겨(다시 연결해야 풀림) 못 했을 때
//   맨 위 알림 줄(notice-bar.js)에. 새 읽기는 없다 — 아래 자동 백업이 이미 받은 답만 본다(연결이 끊기면 마지막 날짜를 드라이브에서 못 읽어 날짜 없이 바로 알린다). ✕는 이 탭에서만 닫는다.
// 자동 백업: 서버 예약은 기록을 읽을 로그인이 없어(기록은 본인 토큰으로만 읽음) 앱을 연 뒤 2분에 마지막 백업이 7일 넘었으면 한 번 한다(원장 사본과 같은 방식).
import {viewPrefs} from './view-prefs.js';
import {putNotice, removeNotice} from './notice-bar.js';
import {makeLine} from './notice-lines.js';
import {formatSeoulTime, seoulDateKey} from './meeting-time.js';
import {waitHtml, failHtml} from './wait-state.js';
import {groupHtml, switchRow, actionRow, navRow, linkRow, noteHtml} from './settings-list.mjs';
import {APP_NAME} from './brand/brand.mjs';
import {knownFeatures, myFeaturesOrNull} from './my-features.js';
import {dayOk, slimKnown} from './backup-ask-model.mjs';

// 이슈 5561: 전체 기능이 없는 작업공간에는 이 칸 맨 위에 [파일로 받기](record-file-panel.js — 구글 연결 없이 zip 하나)가 따로 있다. 운영자 화면은 그대로다.
const ENDPOINT = '/functions/v1/record-backup';
const AUTO_EVERY_DAYS = 7, START_DELAY_MS = 120000, INTRO_KEY = 'record-backup-intro', DONE_KEY = 'record-backup-done', FOLDER_KEY = 'record-backup-folder', STOPPED_KEY = 'record-backup-stopped';
// 폴더 문제(새로 만들지 않고 멈춘 것): 알림 줄로 알리고 자동 백업을 하지 않는다.
export const FOLDER_PROBLEMS = Object.freeze(['BACKUP_FOLDER_GONE', 'BACKUP_FOLDER_AMBIGUOUS']);
const SAFE_URL = /^https:\/\/drive\.google\.com\/drive\/folders\/[A-Za-z0-9_-]{10,200}$/;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
// 맨 위 폴더 이름: 서버가 알려 준 실제 이름(짧은 글자만), 없으면 기본 이름.
export const DEFAULT_FOLDER = `${APP_NAME} 백업`;
export const folderName = name => typeof name === 'string' && name.trim() && name.length <= 100 ? name.trim() : DEFAULT_FOLDER;
const ERRORS = {
  DRIVE_NOT_CONNECTED: '구글 드라이브를 연결하면 백업할 수 있어요.',
  DRIVE_AUTH_EXPIRED: '구글 드라이브 연결이 끊겼어요. 다시 연결해 주세요.',
  DRIVE_PUBLIC_SHARING_FOUND: `'${DEFAULT_FOLDER}' 폴더가 공유돼 있어 백업하지 않았어요. 드라이브에서 공유를 끈 뒤 다시 해 주세요.`,
  RECORD_READ_LIMIT: '기록이 너무 많아 한 번에 받지 못했어요. 종류를 나눠 백업해 주세요.',
  // DRVFIX(12/15): 서버는 백업 폴더를 못 찾거나 같은 이름이 둘이면 새로 만들지 않고 멈춘다 — 화면 맨 위 알림 줄로도 알린다(folderLine).
  BACKUP_FOLDER_GONE: '백업 폴더를 찾지 못해 이번 백업을 하지 않았어요. 폴더를 휴지통에 넣었다면 되살려 주세요.',
  BACKUP_FOLDER_AMBIGUOUS: '백업 폴더가 둘이라 이번 백업을 하지 않았어요. 드라이브에서 하나만 남겨 주세요.',
  BACKUP_BUSY: '백업이 이미 진행 중이에요. 잠시 뒤 다시 해 주세요.',
};
export const errorText = (code, folder) => code === 'DRIVE_PUBLIC_SHARING_FOUND' && folderName(folder) !== DEFAULT_FOLDER
  ? `'${folderName(folder)}' 폴더가 공유돼 있어 백업하지 않았어요. 드라이브에서 공유를 끈 뒤 다시 해 주세요.`
  : ERRORS[code] || '백업하지 못했어요. 잠시 뒤 다시 해 주세요.';
export const backupPrefs = v => ({auto: v?.auto === true, intro: v?.intro === true, ...(dayOk(v?.later) ? {later: v.later} : {}), ...(dayOk(v?.got) ? {got: v.got} : {})});
// 요청 4954: 실패한 자동 백업은 서버 모델과 같은 날수만큼 쉰다(한 번에 모든 기록을 읽어 양이 크다). 서버도 같은 것을 다시 본다(BACKUP_RESTING).
export const AUTO_RETRY_DAYS = 3;
export function autoResting(triedAt, lastAt, now) {
  const tried = Date.parse(triedAt || ''), last = Date.parse(lastAt || '');
  return Number.isFinite(tried) && !(last >= tried) && now - tried < AUTO_RETRY_DAYS * 86400000;
}
export function autoDue(auto, lastAt, now) {
  if (auto !== true) return false;
  const at = Date.parse(lastAt || '');
  return !Number.isFinite(at) || now - at >= AUTO_EVERY_DAYS * 86400000;
}
// 멈춘 것 알림: 마지막 성공이 이 날수를 넘으면. 한 번도 성공한 적이 없으면(날짜 없음) 며칠째인지 알 수 없어 알리지 않는다.
export const STOPPED_DAYS = 14;
export function stoppedDays(lastAt, now) {
  const at = Date.parse(lastAt || '');
  return Number.isFinite(at) && now - at > STOPPED_DAYS * 86400000 ? Math.floor((now - at) / 86400000) : 0;
}
/** 자동 백업이 이번에 안 됐을 때 맨 위에 보일 한 줄 {text, action, to}. 알릴 것이 없으면 null. */
export function stoppedNotice(code, lastAt, now) {
  if (code === 'DRIVE_AUTH_EXPIRED') return {text: '구글 드라이브 연결이 끊겨 자동 백업이 멈췄어요', action: '다시 연결', to: 'drive'};
  if (code === 'DRIVE_NOT_CONNECTED') return {text: '구글 드라이브를 연결해야 자동 백업이 돼요', action: '연결', to: 'drive'};
  const days = code === 'BACKUP_BUSY' ? 0 : stoppedDays(lastAt, now);
  return days ? {text: `자동 백업이 ${days}일째 안 됐어요`, action: '보기', to: 'backup'} : null;
}
// '가입 직후'만: 로그인 계정이 만들어진 지 JOINED_DAYS 안. 오래 쓴 사람에게는 맨 위 줄을 띄우지 않는다(칸은 내 프로필에 늘 있음).
export const JOINED_DAYS = 14;
export function justJoined(createdAt, now) {
  const at = Date.parse(createdAt || '');
  return Number.isFinite(at) && now - at >= 0 && now - at < JOINED_DAYS * 86400000;
}
// 처음 켜 둘 종류 = 매주 자동 백업이 받는 종류: 서버가 기본 꺼짐(default:false)이라 한 종류와 옛 'personal' 빈 종류는 뺀다.
export const shownKinds = kinds => (Array.isArray(kinds) ? kinds : []).filter(k => k && (k.key !== 'personal' || k.count > 0));
export const defaultKinds = kinds => shownKinds(kinds).filter(k => k.default !== false).map(k => k.key);
export const doneText = r => `내 드라이브 › ${folderName(r.root_name)} › ${r.date} 에 ${Number(r.count).toLocaleString('ko-KR')}건을 받았어요.`;
const when = at => formatSeoulTime(at, {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'});

// 상태 읽기는 GET(화면을 열 때 쓰기 요청을 보내지 않음), 백업만 POST.
const call = (rt, action, body, auto = false) => action === 'run'
  ? rt.api(`${ENDPOINT}?action=run${auto ? '&auto=1' : ''}`, {method: 'POST', body, singleFlight: false, refreshSession: false, timeoutMs: 150000})
  : rt.api(`${ENDPOINT}?action=${action}`, {singleFlight: false, refreshSession: false, timeoutMs: 60000});
const prefs = () => backupPrefs(viewPrefs.get('record_backup'));
const savePrefs = next => viewPrefs.set('record_backup', next, {rejectable: true});

// 이슈 5561: 전체 기능이 없는 작업공간에서 끝까지 받은 날(파일·드라이브 어느 쪽이든). 홈의 '기록 받기' 안내(backup-ask.js)가 이것을 보고 사라진다.
function markGot(rt) {
  if (!slimKnown(knownFeatures(rt))) return;
  savePrefs({...prefs(), got: seoulDateKey(Date.now())});
  void viewPrefs.flush?.();
  window.dispatchEvent(new CustomEvent('kptu:record-got'));
}
const dayText = day => { const [, m, d] = day.split('-'); return `${Number(m)}/${Number(d)}`; };

let running = null; // 한 탭에서 백업은 한 번에 하나(칸·자동·안내가 함께 씀)
function runBackup(rt, kinds, auto = false) {
  if (running) return running;
  running = call(rt, 'run', {kinds}, auto).then(r => { markGot(rt); return r; }).finally(() => { running = null; });
  return running;
}

function doneLine(r) {
  const el = document.createElement('aside');
  el.className = 'kptu-notice-line'; el.dataset.notice = DONE_KEY; el.setAttribute('aria-label', '백업 끝');
  el.innerHTML = `<span role="status">${esc(doneText(r))}</span><a class="kptu-notice-line-action" href="${esc(r.folder_url)}" target="_blank" rel="noopener">드라이브에서 보기</a><button type="button" class="kptu-notice-line-close icon-btn" aria-label="닫기">✕</button>`;
  el.querySelector('button').onclick = () => removeNotice(DONE_KEY);
  putNotice(DONE_KEY, {priority: 70, element: el});
}

function folderLine(code) {
  const el = document.createElement('aside');
  el.className = 'kptu-notice-line'; el.dataset.notice = FOLDER_KEY; el.setAttribute('aria-label', '백업 폴더 알림');
  el.innerHTML = `<span role="alert">${esc(errorText(code))}</span><button type="button" class="kptu-notice-line-close icon-btn" aria-label="닫기">✕</button>`;
  el.querySelector('button').onclick = () => removeNotice(FOLDER_KEY);
  putNotice(FOLDER_KEY, {priority: 75, element: el});
}

// [다시 연결]·[연결](맨 위 줄·백업 장 모두)은 사진·자료실과 같은 드라이브 연결 시작(gdReconnect)으로 바로 간다. 주소를 못 받으면 까닭을 그 자리에 적는다.
const CONNECT_FAILED = '드라이브 연결을 시작하지 못했어요. 잠시 뒤 다시 해 주세요';
const connectDrive = async rt => (await import('./gdrive-photos.js')).gdReconnect(rt);
const LINK_CODES = ['DRIVE_AUTH_EXPIRED', 'DRIVE_NOT_CONNECTED'];
function stoppedLine(rt, code, lastAt, now) {
  const n = stoppedNotice(code, lastAt, now);
  if (!n) return;
  const el = makeLine(STOPPED_KEY, '자동 백업 멈춤 안내', n.action);
  el.querySelector('[role="status"]').textContent = n.text;
  el.querySelector('[data-notice-act]').onclick = async e => {
    if (n.to !== 'drive') { removeNotice(STOPPED_KEY); window.KPTURouter?.go?.('profile', {sub: 'backup'}); return; }
    const button = e.currentTarget;
    button.disabled = true;
    try { await connectDrive(rt); }
    catch { el.querySelector('[role="status"]').textContent = CONNECT_FAILED; }
    button.disabled = false;
  };
  el.querySelector('[data-notice-close]').onclick = () => removeNotice(STOPPED_KEY);
  putNotice(STOPPED_KEY, {priority: 25, element: el});
}

/** ① 내 프로필 '내 기록 백업' 장. host 안을 이 함수만 그린다(공용 설정 줄).
 *  매주 자동 백업 스위치(서버 화면 기억) / '백업할 것' 종류마다 개수 + 스위치(고른 것은 이 화면 메모리 — 저장 칸은 DB 검사가 auto·intro만 받아 없음) /
 *  지금 백업(마지막 시각) / 백업 폴더 열기 ↗ / 이미 있는 것 한 줄. 첫 화면 요약은 마지막 백업 날짜(onSummary). */
export function mountRecordBackup(host, {rt = window.KPTURuntime, onSummary} = {}) {
  let view = host, asked = false; // view: 드라이브 백업을 그리는 칸. 전체 기능이 없는 작업공간에서는 그 위에 [파일로 받기] 칸이 따로 있다.
  let status = null, failed = false, busy = false, picked = null, result = null, error = '', linking = false;
  let expired = false; // 연결했던 드라이브가 끊김(서버 DRIVE_AUTH_EXPIRED) — 종류·날짜를 못 읽어도 다시 연결할 줄은 보인다
  // 첫 화면 요약은 '마지막 11/26'처럼 짧게(서울 날짜).
  const day = at => { const p = new Intl.DateTimeFormat('ko-KR', {timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric'}).formatToParts(new Date(at)); return `${p.find(x => x.type === 'month')?.value}/${p.find(x => x.type === 'day')?.value}`; };
  function summary() {
    const got = prefs().got;
    if (view !== host) { onSummary?.({text: got ? `마지막 ${dayText(got)}` : '아직 없음'}); return; }
    if (!status) { if (expired) onSummary?.({text: '드라이브 다시 연결 필요'}); return; }
    onSummary?.({text: expired ? '드라이브 다시 연결 필요' : !status.connected ? '드라이브 연결 전' : status.last_at ? `마지막 ${day(status.last_at)}` : '아직 없음'});
  }
  function render() {
    const p = prefs();
    const connectRow = () => navRow({label: expired ? '드라이브 다시 연결' : '드라이브 연결', desc: expired ? '연결이 끊겨 백업을 못 해요' : '구글 드라이브를 먼저 연결해 주세요', disabled: linking, attrs: {'data-rb-connect': true}});
    const errorHtml = text => text ? `<p class="sl-status sl-error rb-error" role="alert">${esc(text)}</p>` : '';
    const weeks = status?.keep_weeks || 4;
    const auto = groupHtml([switchRow({label: '매주 자동 백업', desc: `앱을 열 때 · 최근 ${weeks}주만 남겨요`, checked: p.auto, attrs: {'data-rb-auto': true}, ariaLabel: '매주 자동 백업'})]);
    if (!status && expired) { summary(); view.innerHTML = `${auto}${errorHtml(error)}${groupHtml([connectRow()])}`; return; }
    if (!status) { view.innerHTML = failed ? failHtml({retry: 'data-rb-retry'}) : waitHtml({rows: 4}); return; }
    summary();
    const kinds = shownKinds(status.kinds);
    picked ??= new Set(defaultKinds(status.kinds));
    const list = groupHtml(kinds.map(k => switchRow({label: k.label, desc: k.note ? k.note : Number(k.count).toLocaleString('ko-KR'), checked: picked.has(k.key), disabled: busy, attrs: {'data-rb-kind': k.key}})), {title: '백업할 것'});
    const last = status.last_at ? `마지막 ${when(status.last_at)}` : '아직 없음';
    const folderUrl = result?.root_url || status.folder_url;
    const run = status.connected && !expired
      ? actionRow({label: busy ? '백업 중…' : '지금 백업', desc: last, descAttrs: {class: 'rb-last'}, disabled: busy || !picked.size, busy, attrs: {'data-rb-run': true}})
      : connectRow();
    const open = status.connected && SAFE_URL.test(folderUrl || '') ? linkRow({label: '백업 폴더 열기', desc: `내 드라이브 › ${folderName(status.folder_name)}`, href: folderUrl, attrs: {'data-rb-folder': true}}) : '';
    const done = result ? `<p class="sl-status rb-done" role="status">${esc(doneText(result))}</p>` : '';
    const shown = error || (FOLDER_PROBLEMS.includes(status.folder_error) ? errorText(status.folder_error) : '');
    view.innerHTML = `${auto}${list}${done}${errorHtml(shown)}${groupHtml([run, open])}${noteHtml('일정·할 일은 구글에, 업무 자료 파일은 내 드라이브에 이미 있어요')}`;
  }
  host.addEventListener('change', e => {
    const kind = e.target.closest?.('[data-rb-kind]');
    if (kind) { kind.checked ? picked.add(kind.dataset.rbKind) : picked.delete(kind.dataset.rbKind); render(); return; }
    if (e.target.matches?.('[data-rb-auto]')) { savePrefs({...prefs(), auto: e.target.checked, intro: true}); removeNotice(INTRO_KEY); if (!e.target.checked) removeNotice(STOPPED_KEY); }
  });
  host.addEventListener('click', async e => {
    if (e.target.closest?.('[data-rb-retry]')) { void load(); return; }
    if (e.target.closest?.('[data-rb-connect]')) {
      if (linking) return;
      linking = true; error = ''; render();
      try { await connectDrive(rt); } catch { error = CONNECT_FAILED; }
      linking = false; render(); return;
    }
    if (!e.target.closest?.('[data-rb-run]') || busy) return;
    busy = true; error = ''; result = null; render();
    try {
      result = await runBackup(rt, [...picked]);
      status = {...status, last_at: new Date().toISOString(), last_count: result.count, folder_name: result.root_name || status.folder_name, folder_error: null};
      removeNotice(FOLDER_KEY); removeNotice(STOPPED_KEY);
    } catch (err) {
      if (LINK_CODES.includes(err?.message)) { status = {...status, connected: false}; expired = err.message === 'DRIVE_AUTH_EXPIRED'; }
      error = errorText(err?.message, status?.folder_name); if (FOLDER_PROBLEMS.includes(err?.message)) folderLine(err.message);
    } // 서버 오류 코드가 runtime 오류 message로 온다(runtime-client.js responseMessage)
    busy = false; render();
  });
  window.addEventListener('kptu:view-prefs-rejected', () => render());
  // 이슈 5561: 받는 길 둘의 자리를 한 번 나눈다. 기능 목록을 모르면(못 읽음) 지금 모양 그대로.
  function split(features) {
    if (view !== host || !slimKnown(features)) return;
    const file = document.createElement('div'); view = document.createElement('div');
    host.replaceChildren(file, view);
    void import('./record-file-panel.js').then(m => m.mountRecordFile(file, {rt, lastDay: () => prefs().got || '', onDone: () => { markGot(rt); summary(); }}));
  }
  async function load() {
    if (!asked) { const known = knownFeatures(rt); split(known || await myFeaturesOrNull(rt)); asked = true; }
    render();
    try { status = await call(rt, 'status'); failed = expired = false; } catch (err) { failed = true; expired = err?.message === 'DRIVE_AUTH_EXPIRED'; }
    render();
  }
  return {load};
}

/** ③ 첫 안내 + 매주 자동 백업. 로그인된 화면이 뜬 뒤 loader-v2.js가 한 번 부른다. */
export function startRecordBackup({rt = window.KPTURuntime, now = () => Date.now(), delay = START_DELAY_MS} = {}) {
  let introShown = false;
  function intro() {
    if (introShown || prefs().intro || slimKnown(knownFeatures(rt)) || viewPrefs.status?.() !== 'ok' || !justJoined(rt?.session?.read?.()?.user?.created_at, now())) return;
    introShown = true;
    const el = document.createElement('aside');
    el.className = 'kptu-notice-line'; el.dataset.notice = INTRO_KEY; el.setAttribute('aria-label', '내 기록 백업 안내');
    el.innerHTML = `<span role="status">내 기록은 나만 볼 수 있어요. 잃어버리지 않게 백업을 켜 두세요.</span><button type="button" class="kptu-notice-line-action ghost" data-rb-on>자동 백업 켜기</button><button type="button" class="kptu-notice-line-action ghost" data-rb-later>나중에</button>`;
    el.querySelector('[data-rb-on]').onclick = () => { savePrefs({...prefs(), auto: true, intro: true}); removeNotice(INTRO_KEY); };
    el.querySelector('[data-rb-later]').onclick = () => { savePrefs({...prefs(), intro: true}); removeNotice(INTRO_KEY); };
    putNotice(INTRO_KEY, {priority: 60, element: el});
  }
  async function auto() {
    if (!prefs().auto || running) return;
    let last = null;
    try {
      const s = await call(rt, 'status');
      if (!s?.connected) { if (s) stoppedLine(rt, 'DRIVE_NOT_CONNECTED', null, now()); return; }
      last = s.last_at;
      if (FOLDER_PROBLEMS.includes(s.folder_error)) { folderLine(s.folder_error); return; } // 폴더 문제면 자동 백업을 하지 않고 알린다
      if (!autoDue(prefs().auto, s.last_at, now())) return;
      if (autoResting(s.tried_at, s.last_at, now())) { stoppedLine(rt, 'BACKUP_RESTING', last, now()); return; }
      const kinds = defaultKinds(s.kinds);
      if (!kinds.length) return;
      doneLine(await runBackup(rt, kinds, true));
    } catch (err) {
      if (FOLDER_PROBLEMS.includes(err?.message)) folderLine(err.message); // 폴더 문제는 알린다
      else stoppedLine(rt, err?.message, last, now()); // 연결 끊김·14일 넘게 안 된 것만 알린다. 그 밖은 조용히: 다음에 앱을 열 때 다시
    }
  }
  // 시작할 때 기능 목록을 못 읽어 '기록 받기' 안내를 못 넣었으면(view-prefs.js showBackupAsk) 다시 물은 답으로 한 번.
  void myFeaturesOrNull(rt).then(list => { if (slimKnown(list)) return import('./backup-ask.js').then(m => m.mountBackupAsk()); }).catch(() => {});
  if (viewPrefs.status?.() === 'ok') intro(); else window.addEventListener('kptu:view-prefs-ready', intro, {once: true});
  setTimeout(() => { void auto(); }, delay);
}
