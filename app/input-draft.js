// INPUT-쓰던글임시저장(요청 5020번, 2026-12-23 사용자 결정): 쓰던 글을 서버에 잠깐 맡겨 두고, 앱이 꺼졌다 켜지면 이어 쓰게 하는 공용 부품 하나.
// 설계 docs/design/input-resume.md 3절. 규칙(번호·닫힌 열쇠·겹침)은 input-draft-model.mjs, 이 파일은 서버 부르기·창에 붙이기·알림 한 줄이다.
// - 창에 붙이기: watchDraft({look, el, resume}) → {end, stop, touch}. 큰 쓰기 창(ed-window.js)·하루 기록(diary.js)은 스스로 부르고,
//   .modal 창(사업 보고·일정·할 일)은 창이 열리고 닫히는 공용 알림(kptu:dialog-opened·closed)을 듣고 여기서 붙인다.
//   저장은 [저장] 성공이든 닫기든 창이 닫힐 때 지운다(저장이 실패하면 창이 열린 채라 그대로 남는다).
// - 앱을 열 때 한 번 남은 글 목록(글 본문 없음)을 묻고, 있으면 맨 위 알림 줄(notice-bar.js)에 한 줄. 여러 개면 줄마다 하나(그 줄의 '1/2'로 넘김).
// - 저장은 서버에만 한다. 이 기기에는 아무것도 두지 않는다. 사진·첨부는 맡기지 못한다(이어 쓸 때 그렇다고 말한다).
// - 지울 때: 서버에 함수가 아직 없으면(404) 조용히 끈다(mode 'off'). 운영에 20261223190000_input_drafts가 적용된 것을 확인하면 그 가지를 지운다.
import {putNotice, removeNotice} from './notice-bar.js';
import {notify, askConfirm} from './small-notice.js';
import {bigWindowOpen} from './big-window-open.js';
import {word} from './brand/brand.mjs';
import {createDraftKeeper, takeDraft, oneLine} from './input-draft-model.mjs';

const KEY = 'input-draft', PRIORITY = 20, FULL_DROP = 10;
const ICON = '<svg class="kptu-notice-line-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 16l.8-3.4L13.6 3.8l2.6 2.6-8.8 8.8zM12 5.4 14.6 8"/></svg>';
const KINDS = {report: word('사업 보고'), update: '잊지 말기', note: '노트', task: '할 일', event: '일정', diary: '하루 기록'}; // [+ 추가]의 이름과 같다
const LOST_FILES = '사진·첨부는 되찾지 못했어요. 다시 넣어 주세요.';
const rt = () => window.KPTURuntime;
const uid = () => rt()?.session?.read?.()?.user?.id || '';
const newId = () => crypto.randomUUID();

let mode = 'on', owner = uid(), rows = [], started = false;
const live = new Set();   // 지금 이 화면에서 열려 있는 창들의 임시 저장
const pairs = new Map();  // 답을 못 받은 이어받기: 옛 열쇠 → 새 열쇠(다시 누르면 같은 짝으로)

const refusal = message => Object.assign(new Error(message), {refused: true});
async function call(name, params = {}, {keepalive = false} = {}) {
  const who = owner;
  if (mode !== 'on' || !who || uid() !== who) throw refusal('draft off');
  let answer;
  // readOnly: 임시 저장은 '기록이 저장됨'(kptu:api-saved)이 아니다 — 원장 자동 기록 등이 듣지 않게 한다.
  // 목록은 읽기만 하는 함수(stable)라 GET으로 묻는다 — 화면을 열기만 해서는 쓰기 요청이 없다.
  const how = name === 'list' ? {} : {method: 'POST', body: params, readOnly: true, keepalive};
  try { answer = await rt().api('/rest/v1/rpc/app_input_draft_' + name, {...how, singleFlight: false}); }
  catch (error) {
    if (error?.status === 404 || error?.status === 403) mode = 'off'; // 함수가 아직 없음 · 쓸 수 없는 사람
    if (error?.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status)) throw refusal('draft refused ' + error.status);
    throw error;
  }
  if (uid() !== who) throw refusal('draft owner');
  return answer;
}
async function readRows() {
  const got = await call('list');
  if (!Array.isArray(got?.rows)) { mode = 'off'; throw refusal('draft list'); }
  return got.rows.filter(r => r?.id && KINDS[r.kind]);
}

// ── 창 하나에 붙이기 ──
// look: input-draft-model.mjs와 같음. el: 이 안에서 쓰고 고르면 살펴본다. resume: 이어 쓰는 창이면 takeDraft가 준 것.
// fill(body): 이미 열린 창에서 [이어 쓰기]를 골랐을 때 맡겨 둔 글을 창에 넣는 길(고치던 기록이 있는 창만).
// say(글): 이 창 자신의 상태 줄. 큰 쓰기 창(ed-window.js)은 화면을 덮어 작은 알림이 그 밑에 깔리므로 창 안에 말한다. 없으면 작은 알림.
export function watchDraft({look, el, resume = null, fill = null, say = text => notify(text, {error: true})}) {
  let toldFull = false, toldBig = false;
  const askKey = `${KEY}-ask-${newId()}`;
  const keeper = createDraftKeeper({look, call, newId, resume, on: {
    other: (kind, target) => void askOther(kind, target),
    full: () => { if (!toldFull) { toldFull = true; void askFull(); } },
    tooBig: () => { if (!toldBig) { toldBig = true; say('글이 길어서 임시로 맡겨 두지 못했어요. [저장]을 눌러 두세요.'); } },
  }});
  // 그 기록에 다른 창에서 쓰던 글이 있다: 덮지 않고 그 자리에서 묻는다. 고를 때까지 이 창의 글은 서버에 없으므로 바로 묻는다.
  async function askOther(kind, target) {
    let row = null;
    try { row = (await readRows()).find(r => r.kind === kind && r.target === target) || null; } catch { /* 아래에서 다시 해 본다 */ }
    if (keeper.ended) return;
    if (!row) { setTimeout(() => keeper.release(), 3000); return; } // 그사이 없어졌거나 목록을 못 받음: 다시 저장해 본다
    const done = () => { removeNotice(askKey); forget(row.id); };
    line(askKey, `이 ${KINDS[kind]}에 쓰던 글이 따로 있어요`, {priority: 3,
      resume: async () => {
        const got = await takeDraft(call, row.id, keeper.id);
        if (keeper.ended) return;
        done();
        if (got) { fill?.(got.body); keeper.adopt(); tellFiles(got.body, entry); } else keeper.release();
      },
      discard: async () => { await call('drop', {p_id: row.id}); done(); keeper.release(); }});
  }
  async function askFull() {
    let list = [];
    try { list = await readRows(); } catch { return; }
    if (keeper.ended) return;
    const mine = new Set([...live].map(k => k.id)), old = list.filter(r => !mine.has(r.id)).slice(-FULL_DROP);
    if (!old.length) return;
    const yes = await askConfirm(document.activeElement, {text: `맡겨 둔 글이 ${list.length}개로 가득 차 이 글은 맡기지 못했어요.`,
      note: '오래된 글을 삭제하면 이 글을 맡겨 둘 수 있어요.', ok: `오래된 글 ${old.length}개 삭제`, cancel: '그대로 두기', danger: true});
    if (!yes) return;
    await Promise.all(old.map(r => call('drop', {p_id: r.id}).then(() => forget(r.id), () => {})));
    toldFull = false; keeper.again();
  }
  const touch = () => { if (mode === 'on') keeper.touch(); };
  const TYPES = ['input', 'change', 'keyup', 'click', 'paste', 'drop'];
  for (const type of TYPES) el?.addEventListener(type, touch, true);
  const off = () => { live.delete(entry); removeNotice(askKey); for (const type of TYPES) el?.removeEventListener(type, touch, true); };
  const entry = {
    get id() { return keeper.id; }, say, touch, push: options => mode === 'on' ? keeper.push(options) : Promise.resolve(),
    end() { off(); return keeper.end(); }, stop() { off(); keeper.stop(); },
  };
  live.add(entry);
  if (resume) { forget(resume.id); touch(); }
  return entry;
}
const flushAll = () => { for (const entry of live) void entry.push({hide: true}); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAll(); });
window.addEventListener('pagehide', flushAll);
// 사람이 '저장 안 함'을 고르고 화면을 새로 여는 길(version-notice.js): 이미 버리기로 했으니 맡긴 것도 지운다(다시 묻지 않게).
window.addEventListener('kptu:drafts-discard', () => { for (const entry of [...live]) void entry.end(); });

// ── .modal 창(사업 보고·일정·할 일): 창의 주인이 draft()로 쓰던 글을, fillDraft(body)로 넣는 길을 준다 ──
const MODALS = {
  meetingModal: () => window.KPTUReportEntry?.draft?.(),
  eventModal: () => window.KPTUCalendarPlus?.draft?.(),
};
const modals = new Map();
let opening = null; // 이어 쓰려고 열고 있는 창 {id, resume, filled}
function modalOpened(modal) {
  const read = MODALS[modal?.id];
  if (!read) return;
  void modals.get(modal.id)?.end();
  const mine = opening?.id === modal.id ? opening : null;
  modals.set(modal.id, watchDraft({el: modal, resume: mine?.resume || null, look: () => mine && !mine.filled ? undefined : read()}));
}
window.addEventListener('kptu:dialog-opened', e => modalOpened(e.detail?.modal));
window.addEventListener('kptu:dialog-closed', e => {
  const entry = modals.get(e.detail?.modal?.id);
  if (!entry) return;
  modals.delete(e.detail.modal.id);
  if (uid() === owner) void entry.end(); else entry.stop();
});
for (const id of Object.keys(MODALS)) { const modal = document.getElementById(id); if (modal && !modal.classList.contains('hidden')) modalOpened(modal); }

// ── 이어 쓰기: 창을 [+ 추가]와 같은 길로 열고 글을 넣는다 ──
async function inModal(id, resume, open, fill) {
  opening = {id, resume, filled: false};
  const mine = opening;
  try {
    if (await open() === false || !modals.has(id)) return false;
    fill(resume.body); mine.filled = true; modals.get(id)?.touch();
    return true;
  } finally { if (opening === mine) opening = null; }
}
async function openWritten(resume) {
  const {kind, body} = resume;
  if (kind === 'note' || kind === 'update') return !!await window.KPTUQuickWrite?.resume?.(kind, resume);
  if (kind === 'task' || kind === 'event') {
    await window.KPTUDeferredFeatures?.loadView?.('calendar');
    await window.__KPTU_CALENDAR_PLUS_READY__;
    return inModal('eventModal', resume, () => window.KPTUEventCreate.open({}), value => window.KPTUCalendarPlus.fillDraft(kind, value));
  }
  if (kind === 'report') {
    await window.KPTURouter?.go('meetings', {source: 'delegated'});
    await window.KPTUViewLoader?.load?.('meetings');
    return inModal('meetingModal', resume, () => window.KPTUReportEntry.open({kind: body.kind, name: body.title, at: body.at, location: body.location, targets: body.targets, event: body.event}), value => window.KPTUReportEntry.fillDraft(value));
  }
  if (kind === 'diary') {
    const data = await import('./diary-data.js');
    data.requestDiaryResume(body.day, resume);
    if (window.KPTURouter?.current === 'diary') window.KPTUDiary?.enter?.();
    else await window.KPTURouter?.go('diary', {source: 'delegated'});
    return window.KPTURouter?.current === 'diary';
  }
  return false;
}
const windowOpen = () => bigWindowOpen() || !!document.querySelector('.modal:not(.hidden):not([role="region"])') || !!window.KPTUDiary?.editing?.();
const tellFiles = (body, entry) => { if (Number(body?.files) > 0) (entry?.say || (text => notify(text, {error: true})))(LOST_FILES); };

// ── 알림 한 줄 ──
function line(key, text, {priority = PRIORITY, resume, discard}) {
  const el = document.createElement('aside');
  el.className = 'kptu-notice-line'; el.dataset.notice = KEY; el.setAttribute('aria-label', '쓰던 글 알림');
  el.innerHTML = `${ICON}<span role="status"></span>`;
  el.querySelector('[role="status"]').textContent = text;
  // 단추 말은 2026-12-23 사용자 결정 그대로([버리기]는 삭제와 달리 아직 저장하지 않은 글이다 — docs/design/ui-words.md).
  const buttons = [['draftResume', '이어 쓰기', 'kptu-notice-line-action'], ['draftDiscard', '버리기', '']].map(([mark, name, look]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = name; b.className = look; b.dataset[mark] = '';
    return b;
  });
  el.append(...buttons);
  const run = (fn, failed) => async () => {
    if (buttons.some(b => b.disabled)) return;
    for (const b of buttons) b.disabled = true;
    try { await fn(); } catch (error) { console.warn('input draft', error?.name || 'Error'); notify(failed, {error: true}); }
    finally { for (const b of buttons) b.disabled = false; }
  };
  buttons[0].onclick = run(resume, '쓰던 글을 불러오지 못했어요. 다시 눌러 주세요.');
  buttons[1].onclick = run(discard, '삭제하지 못했어요. 다시 눌러 주세요.');
  putNotice(key, {priority, element: el});
}
const shown = new Set();
function forget(id) { if (!rows.some(r => r.id === id)) return; rows = rows.filter(r => r.id !== id); paint(); }
function paint() {
  const mine = new Set([...live].map(k => k.id)), list = rows.filter(r => !mine.has(r.id)), many = list.length > 1;
  for (const key of [...shown]) { removeNotice(key); shown.delete(key); }
  for (const row of list) {
    const key = `${KEY}-${row.id}`, name = [KINDS[row.kind], oneLine(row.label, 20)].filter(Boolean).join(' · ');
    shown.add(key);
    line(key, many ? `쓰던 글이 있어요 — ${name}` : '쓰던 글이 있어요', {
      resume: () => resumeRow(row),
      discard: async () => { await call('drop', {p_id: row.id}); forget(row.id); }});
  }
}
async function resumeRow(row) {
  if (windowOpen()) { notify('열어 둔 창을 먼저 저장하거나 닫아 주세요.'); return; }
  const to = pairs.get(row.id) || newId();
  pairs.set(row.id, to);
  const got = await takeDraft(call, row.id, to); // 못 받으면 던진다 → 줄은 그대로, 다시 누르면 같은 짝으로
  pairs.delete(row.id);
  if (!got) { forget(row.id); notify('이 글은 다른 곳에서 이어 썼거나 삭제했어요.'); return; }
  let ok = false;
  try { ok = await openWritten(got); } catch (error) { console.warn('input draft open', error?.name || 'Error'); }
  if (ok) { forget(row.id); tellFiles(got.body, [...live].find(entry => entry.id === to)); return; }
  // 창을 열지 못했다: 글은 새 열쇠로 그대로 맡겨져 있다.
  rows = rows.map(r => r.id === row.id ? {...r, id: to} : r); paint();
  notify('쓰던 글을 열지 못했어요. 다시 눌러 주세요.', {error: true});
}

export async function startInputDrafts() {
  if (started) return;
  started = true;
  try { rows = await readRows(); } catch { started = mode === 'off'; return; }
  paint();
}
window.addEventListener('kptu:session-changed', () => {
  const now = uid();
  if (now === owner) return;
  for (const entry of [...live]) entry.stop();
  modals.clear(); pairs.clear(); rows = []; paint();
  owner = now; mode = 'on'; started = false;
  if (now) void startInputDrafts();
});
