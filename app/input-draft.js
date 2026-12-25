// INPUT-쓰던글임시저장(요청 5020번, 2026-12-23 사용자 결정): 쓰던 글을 서버에 잠깐 맡겨 두고, 앱이 꺼졌다 켜지면 이어 쓰게 하는 공용 부품 하나.
// 설계 docs/design/input-resume.md 3절. 규칙(번호·닫힌 열쇠·겹침)은 input-draft-model.mjs, 이 파일은 서버 부르기·창에 붙이기·알림 한 줄이다.
// - 창에 붙이기: watchDraft({look, el, resume}) → {end, stop, touch}. 큰 쓰기 창(ed-window.js)·하루 기록(diary.js)은 스스로 부르고,
//   .modal 창(사업 보고·일정·할 일)은 창이 열리고 닫히는 공용 알림(kptu:dialog-opened·closed)을 듣고 여기서 붙인다.
//   저장은 [저장] 성공이든 닫기든 창이 닫힐 때 지운다(저장이 실패하면 창이 열린 채라 그대로 남는다).
//   묻지 않고 닫히는 길(폰 뒤로가기, 다른 창에 밀림)은 지우지 않고 마지막 글까지 남긴다(leave) → 그 자리에서 한 줄이 뜬다.
//   저장이 도는 중에 닫힌 창(leave의 saving)은 남기되 줄은 미룬다: 저장이 됐으면 지우고, 못 했으면 그때 줄을 띄우고 알린다.
//   어느 저장인지는 창의 주인이 준 그 저장의 끝(약속)으로만 안다 — 경로로 짐작하지 않는다.
//   이어 쓰는 글의 줄은 창이 그 글을 받아 보인 뒤에야 끝난다: 창이 글을 보이지 못하고 닫히면 줄이 다시 나온다.
// - 앱을 열 때 한 번 남은 글 목록(글 본문 없음)을 묻고, 있으면 맨 위 알림 줄(notice-bar.js)에 한 줄. 여러 개면 줄마다 하나(그 줄의 '1/2'로 넘김).
//   목록을 다시 읽는 때는 둘뿐: 줄이 있을 때 앱으로 돌아오면 한 번, 방금 고친 글이 있으면 12초 뒤 한 번(다른 기기에서 쓰는 중이면 줄을 미룬다). 되풀이해 묻지 않는다.
// - 저장은 서버에만 한다. 이 기기에는 아무것도 두지 않는다. 사진·첨부는 맡기지 못한다(이어 쓸 때 그렇다고 말한다).
import {putNotice, removeNotice} from './notice-bar.js';
import {notify, askConfirm} from './small-notice.js';
import {bigWindowOpen} from './big-window-open.js';
import {word} from './brand/brand.mjs';
import {createDraftKeeper, createDropper, takeDraft, oneLine, writtenElsewhere, justWritten} from './input-draft-model.mjs';

const KEY = 'input-draft', PRIORITY = 20, FULL_DROP = 10, CHECK_MS = 12000;
const ICON = '<svg class="kptu-notice-line-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 16l.8-3.4L13.6 3.8l2.6 2.6-8.8 8.8zM12 5.4 14.6 8"/></svg>';
const KINDS = {report: word('사업 보고'), update: '잊지 말기', note: '노트', task: '할 일', event: '일정', diary: '하루 기록'}; // [+ 추가]의 이름과 같다
// 앞 창의 저장이 아직 도는데 큰 쓰기 창을 열었을 때 그 창의 상태 줄에 하는 말. 작은 알림은 큰 창 밑에 깔려 보이지 않는다.
export const PRIOR_SAVING = '앞서 쓴 글은 저장하는 중이에요.';
const PRIOR_FAILED = {refused: '앞서 쓴 글을 저장하지 못했어요. 이 창을 닫으면 이어 쓸 수 있어요.', unknown: '앞서 쓴 글이 저장됐는지 확인하지 못했어요. 이 창을 닫고 목록을 먼저 봐 주세요.'};
const LOST_FILES = '사진·첨부는 되찾지 못했어요. 다시 넣어 주세요.';
const rt = () => window.KPTURuntime;
const uid = () => rt()?.session?.read?.()?.user?.id || '';
const newId = () => crypto.randomUUID();

let mode = 'on', owner = uid(), rows = [], started = false;
const live = new Set();   // 지금 이 화면에서 열려 있는 창들의 임시 저장
const pairs = new Map();  // 답을 못 받은 이어받기: 옛 열쇠 → 새 열쇠(다시 누르면 같은 짝으로)
const kept = new Map();   // 묻지 않고 닫힌 창이 남긴 글: 종류 → {letters, entry, gone} (같은 창을 다시 열면 그 열쇠로 이어 쓴다. gone = 이미 저장됐거나 줄에서 끝낸 글)
const holding = new Set(); // 남겼지만 그 창의 저장이 아직 도는 글: 저장이 끝날 때까지 줄로 알리지 않는다(이어 쓰면 두 번 저장된다)
let read = null, away = new Set(), checkTimer = null, reading = false, edits = 0; // read: 마지막으로 읽은 {now, rows}, away: 다른 곳에서 쓰는 중이라 미룬 줄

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
    if (error?.status === 403) mode = 'off'; // 쓸 수 없는 사람
    if (error?.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status)) throw refusal('draft refused ' + error.status);
    throw error;
  }
  if (uid() !== who) throw refusal('draft owner');
  return answer;
}
async function readRows() {
  const got = await call('list');
  if (!Array.isArray(got?.rows)) { mode = 'off'; throw refusal('draft list'); }
  return {now: got.now, rows: got.rows.filter(r => r?.id && KINDS[r.kind] && !dropper.has(r.id))};
}
const dropper = createDropper({call});

// 열려 있는 큰 쓰기 창에 앞 저장의 끝을 알린다. 됐으면 다른 저장이 더 돌지 않을 때만 지운다.
function tellPrior(result) { if (result === 'saved' && holding.size) return; for (const entry of live) if (!entry.leaving) entry.prior?.(PRIOR_FAILED[result] || ''); }

// ── 창 하나에 붙이기 ──
// look: input-draft-model.mjs와 같음. el: 이 안에서 쓰고 고르면 살펴본다. resume: 이어 쓰는 창이면 takeDraft가 준 것.
// fill(body): 이미 열린 창에서 [이어 쓰기]를 골랐을 때 맡겨 둔 글을 창에 넣는 길(고치던 기록이 있는 창만).
// prior(글): 앞 창의 저장이 끝난 소식을 이 창의 상태 줄에 말하는 길(큰 쓰기 창만). 빈 글 = 끝났으니 '저장하는 중' 말을 지운다.
// say(글): 이 창 자신의 상태 줄. 큰 쓰기 창(ed-window.js)은 화면을 덮어 작은 알림이 그 밑에 깔리므로 창 안에 말한다. 없으면 작은 알림.
// kindOf(): 맡긴 글이 없어도(미리 채운 글 그대로 저장) 이 창이 무엇인지 — 알림 앞에 붙일 이름.
export function watchDraft({look, el, resume = null, fill = null, prior = null, kindOf = null, say = text => notify(text, {error: true})}) {
  let toldFull = false, toldBig = false;
  const askKey = `${KEY}-ask-${newId()}`;
  let leaving = false, settled = false, owned = false, closedKind = null;
  const who = owner;
  const tell = text => leaving ? notify(text, {error: true}) : say(text);
  const keeper = createDraftKeeper({look, call, newId, resume, drop: dropper.drop, on: {
    moved: id => forget(id),
    left: at => { live.delete(entry); edits++; rows = [{id: at.id, kind: at.kind, target: at.target, label: at.body?.label || ''}, ...rows.filter(r => r.id !== at.id)]; paint(); },
    other: (kind, target) => void askOther(kind, target),
    full: () => { if (!toldFull) { toldFull = true; void askFull(); } },
    tooBig: () => { if (!toldBig) { toldBig = true; tell(leaving ? '글이 길어서 쓰던 글로 맡겨 두지 못했어요.' : '글이 길어서 임시로 맡겨 두지 못했어요. [저장]을 눌러 두세요.'); } },
  }});
  // 그 기록에 다른 창에서 쓰던 글이 있다: 덮지 않고 그 자리에서 묻는다. 고를 때까지 이 창의 글은 서버에 없으므로 바로 묻는다.
  async function askOther(kind, target) {
    let row = null;
    try { row = (await readRows()).rows.find(r => r.kind === kind && r.target === target) || null; } catch { /* 아래에서 다시 해 본다 */ }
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
    try { ({rows: list} = await readRows()); } catch { return; }
    if (keeper.ended) return;
    const mine = new Set([...live, ...holding].map(k => k.id)), old = list.filter(r => !mine.has(r.id)).slice(-FULL_DROP);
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
  const off = () => { removeNotice(askKey); for (const type of TYPES) el?.removeEventListener(type, touch, true); };
  const entry = {
    get id() { return keeper.id; }, get leaving() { return leaving; }, prior, touch, push: options => mode === 'on' ? keeper.push(options) : Promise.resolve(),
    say: text => tell(text), shown: () => keeper.shown(),
    end() { off(); live.delete(entry); const done = keeper.end(); paint(); return done; },
    stop() { off(); live.delete(entry); keeper.stop(); paint(); },
    // 묻지 않고 닫힌다: 지금 글까지 서버에 남긴다. 닿을 때까지는 live에 있어 화면이 숨겨질 때 한 번 더 보낸다. letters = 여는 곳이 이 탭 메모리에 함께 둔 글자.
    // saving: 이 창의 저장이 도는 중에 닫힌다. 그 저장을 아는 곳이 돌려받은 것으로 끝을 알린다: drop() 저장됨 · fail(결과) 못 함(줄 + 알림) · keep() 줄만.
    // own(): 부른 쪽이 끝(drop·keep)과 알림을 맡는다(노트: 닫힌 뒤에도 이어 저장한다) — 그 뒤 fail()은 아무것도 하지 않는다.
    leave(letters = null, {saving = false} = {}) {
      off(); leaving = true; closedKind = kindOf?.() || null;
      if (saving) holding.add(entry);
      void keeper.leave();
      if (keeper.leaving && letters !== null) kept.set(keeper.key.kind, {letters, entry, gone: false});
      if (keeper.ended) { live.delete(entry); paint(); }
      return {drop: () => entry.discard(), keep: () => entry.keep(), own: () => { owned = true; holding.add(entry); paint(); },
        fail: result => { if (!owned) entry.failed(result); }};
    },
    // 그 창의 저장이 끝났는데 저장되지 않았다: 미뤄 둔 줄을 띄운다.
    keep(result = 'refused') { if (settled) return; settled = true; holding.delete(entry); if (who === owner) { paint(); tellPrior(result); } },
    failed(result) {
      if (settled || who !== owner || uid() !== owner) return;
      entry.keep(result === 'unknown' ? 'unknown' : 'refused');
      const name = KINDS[keeper.key?.kind || closedKind], left = keeper.leaving && result !== 'unknown' ? ' 쓰던 글은 남겨 두었어요.' : '';
      notify(`${name ? name + ' — ' : ''}${result === 'unknown' ? '저장됐는지 확인하지 못했어요. 목록을 먼저 봐 주세요.' : '저장하지 못했어요.' + left}`, {error: true});
    },
    // 남겼던 글이 뒤늦게 저장됐다: 지운다. 여는 곳이 이 탭 메모리에 둔 같은 글도 다시 꺼내지 않게 표시한다(gone).
    // 그사이 다른 창이 이 열쇠로 이어 쓰고 있으면(hand) 그 창의 글이므로 지우지 않는다.
    discard() {
      if (settled || who !== owner) return;
      settled = true; holding.delete(entry); tellPrior('saved');
      for (const at of kept.values()) if (at.entry === entry) at.gone = true;
      if (!keeper.leaving) { paint(); return; }
      live.delete(entry);
      if (keeper.ended) { forget(keeper.id); void dropper.drop(keeper.id); } else void keeper.end();
      paint();
    },
    hand() { settled = true; live.delete(entry); holding.delete(entry); return keeper.hand(); },
  };
  live.add(entry); paint();
  return entry;
}
// 같은 탭 메모리에 둔 글(letters)로 창을 다시 연다: 그 글이 '쓰던 글'로도 남아 있으면 그 열쇠로 이어 쓴다(글이 둘이 되지 않게).
// 답: {resume} · {gone: true}(이미 저장됐거나, 그 줄에서 이어 썼거나 버림) · {gone: true, saving: true}(그 글의 저장이 아직 도는 중: 빈 창으로 연다 — 같은 글을 또 저장하지 않게) · null(남긴 것이 아님)
export function takeKept(kind, letters) {
  const at = kept.get(kind);
  if (!letters || !at || at.letters !== letters) { if (at?.gone) kept.delete(kind); return null; }
  if (holding.has(at.entry)) return {gone: true, saving: true};
  kept.delete(kind);
  return at.gone ? {gone: true} : {resume: at.entry.hand()};
}
const flushAll = () => { for (const entry of live) void entry.push({hide: true}); dropper.again(); };
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { flushAll(); return; }
  dropper.again();
  if (waitingRows().length) void reread();
});
window.addEventListener('online', () => dropper.again());
window.addEventListener('pagehide', flushAll);
// 사람이 '저장 안 함'을 고르고 화면을 새로 여는 길(version-notice.js): 이미 버리기로 했으니 맡긴 것도 지운다(다시 묻지 않게).
// 화면을 새로 여는 쪽이 지우기가 닿기를 잠깐 기다리게 detail.waits에 넣어 준다.
window.addEventListener('kptu:drafts-discard', e => { for (const entry of [...live]) if (!entry.leaving) { const done = entry.end(); e.detail?.waits?.push(done); } });

// ── .modal 창(사업 보고·일정·할 일): 창의 주인이 draft()로 쓰던 글을, fillDraft(body)로 넣는 길을 준다 ──
// saving(): 지금 이 창에서 누른 [저장]이 아직 기록을 만들지 못했으면 그 저장의 끝('saved'·'refused' 안 됨·'unknown' 모름), 아니면 null.
const MODALS = {
  meetingModal: () => window.KPTUReportEntry,
  eventModal: () => window.KPTUCalendarPlus,
};
const modals = new Map();
let opening = null; // 이어 쓰려고 열고 있는 창 {id, resume, filled}
function modalOpened(modal) {
  const host = MODALS[modal?.id];
  if (!host) return;
  void modals.get(modal.id)?.end();
  const mine = opening?.id === modal.id ? opening : null;
  modals.set(modal.id, watchDraft({el: modal, kindOf: () => modal.id === 'meetingModal' ? 'report' : modal.dataset.mode === 'task' ? 'task' : 'event', resume: mine?.resume || null, look: () => mine && !mine.filled ? undefined : host()?.draft?.()}));
}
window.addEventListener('kptu:dialog-opened', e => modalOpened(e.detail?.modal));
window.addEventListener('kptu:dialog-closed', e => {
  const entry = modals.get(e.detail?.modal?.id);
  if (!entry) return;
  modals.delete(e.detail.modal.id);
  // 저장이 도는 중에 닫혔다(✕·뒤로가기): 그 저장이 끝까지 가므로 남겨 두고 끝을 기다린다. 저장이 되어 스스로 닫는 창은 saving()이 없다.
  // 폰 뒤로가기는 일정·할 일 창을 묻지 않고 닫는다: 버리기로 한 것이 아니므로 남긴다.
  const modal = e.detail.modal, saving = MODALS[modal.id]()?.saving?.();
  if (uid() !== owner) entry.stop();
  else if (saving) { const left = entry.leave(null, {saving: true}); void saving.then(result => result === 'saved' ? left.drop() : left.fail(result)); }
  else if (modal.dataset.kptuHistoryClosing === 'pop') entry.leave(); else void entry.end();
});
for (const id of Object.keys(MODALS)) { const modal = document.getElementById(id); if (modal && !modal.classList.contains('hidden')) modalOpened(modal); }

// ── 이어 쓰기: 창을 [+ 추가]와 같은 길로 열고 글을 넣는다 ──
async function inModal(id, resume, open, fill) {
  opening = {id, resume, filled: false};
  const mine = opening;
  try {
    if (await open() === false || !modals.has(id)) return false;
    opening = null;
    const entry = modals.get(id);
    await fill(resume.body); mine.filled = true; entry.touch(); // 글이 창에 보인 뒤부터 그 글의 주인이다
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
    data.requestDiaryResume(await data.diaryDayOf(resume.target, body.day), resume);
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
const shown = new Map(); // 지금 떠 있는 줄: 이름 → 글(그대로인 줄은 다시 만들지 않는다)
function forget(id) { if (!rows.some(r => r.id === id)) return; edits++; rows = rows.filter(r => r.id !== id); paint(); }
// 줄로 알릴 글: 지금 창에 열려 있는 것과 저장이 아직 도는 것은 뺀다.
function waitingRows() { const mine = new Set([...live, ...holding].map(k => k.id)); return rows.filter(r => !mine.has(r.id)); }
function paint() {
  const list = waitingRows().filter(r => !away.has(r.id)), many = list.length > 1;
  const want = new Map(list.map(row => [`${KEY}-${row.id}`, {row, text: many ? `쓰던 글이 있어요 — ${[KINDS[row.kind], oneLine(row.label, 20)].filter(Boolean).join(' · ')}` : '쓰던 글이 있어요'}]));
  for (const key of [...shown.keys()]) if (!want.has(key)) { removeNotice(key); shown.delete(key); }
  for (const [key, {row, text}] of want) {
    if (shown.get(key) === text) continue;
    shown.set(key, text);
    line(key, text, {
      resume: () => resumeRow(row),
      discard: async () => { await call('drop', {p_id: row.id}); goneKept(row.id); forget(row.id); }});
  }
}
// 사람이 그 줄에서 이어 쓰거나 버렸다: 같은 글을 이 탭 메모리에서 또 꺼내지 않게 표시한다.
function goneKept(id) { for (const at of kept.values()) if (at.entry.id === id) at.gone = true; }
// 목록을 한 번 다시 읽는다: 없어진 글은 치우고, 다른 곳에서 지금 쓰고 있는 글은 미룬다(다음에 앱으로 돌아올 때 다시 본다).
async function reread({again = true} = {}) {
  if (reading) return;
  reading = true; clearTimeout(checkTimer);
  const at = edits, before = read;
  try {
    const got = await readRows();
    if (at !== edits) return; // 읽는 사이 이 화면에서 바뀌었다: 옛 답이다
    away = writtenElsewhere(before, got);
    read = got; rows = got.rows; paint();
    if (again) checkLater();
  } catch { /* 못 읽음: 줄은 그대로, 다음에 돌아올 때 다시 */ }
  finally { reading = false; }
}
// 방금 고친 글이 있으면 조금 뒤 한 번만 더 본다. 그때 화면이 숨겨져 있으면 부르지 않는다(돌아올 때 읽는다).
function checkLater() {
  clearTimeout(checkTimer);
  const list = waitingRows().filter(r => !away.has(r.id));
  if (list.length && justWritten({now: read.now, rows: list})) checkTimer = setTimeout(() => { if (document.visibilityState !== 'hidden' && waitingRows().length) void reread({again: false}); }, CHECK_MS);
}
async function resumeRow(row) {
  if (windowOpen()) { notify('열어 둔 창을 먼저 저장하거나 닫아 주세요.'); return; }
  const to = pairs.get(row.id) || newId();
  pairs.set(row.id, to);
  const got = await takeDraft(call, row.id, to); // 못 받으면 던진다 → 줄은 그대로, 다시 누르면 같은 짝으로
  pairs.delete(row.id); goneKept(row.id);
  if (!got) { forget(row.id); notify('이 글은 다른 곳에서 이어 썼거나 삭제했어요.'); return; }
  // 줄은 새 열쇠로 바꿔 둔다: 창이 열려 있는 동안은 보이지 않고(live), 글을 보이지 못한 채 닫히면 다시 나온다.
  edits++; rows = rows.map(r => r.id === row.id ? {...r, id: to} : r);
  let ok = false;
  try { ok = await openWritten(got); } catch (error) { console.warn('input draft open', error?.name || 'Error'); }
  paint();
  if (ok) { tellFiles(got.body, [...live].find(entry => entry.id === to)); return; }
  // 창을 열지 못했다: 글은 새 열쇠로 그대로 맡겨져 있다.
  notify('쓰던 글을 열지 못했어요. 다시 눌러 주세요.', {error: true});
}

export async function startInputDrafts() {
  if (started) return;
  started = true;
  try { read = await readRows(); } catch { started = mode === 'off'; return; }
  rows = read.rows; paint(); checkLater();
}
window.addEventListener('kptu:session-changed', () => {
  const now = uid();
  if (now === owner) return;
  for (const entry of [...live]) entry.stop();
  modals.clear(); pairs.clear(); kept.clear(); holding.clear(); dropper.clear(); clearTimeout(checkTimer); read = null; away = new Set(); edits++; rows = []; paint();
  owner = now; mode = 'on'; started = false;
  if (now) void startInputDrafts();
});
