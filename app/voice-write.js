// REC-말로남기기(요청 4213, 설계 docs/design/voice-day-record.md 7절 시안 ②-A, 사용자 결정 2026-12-12 '추천대로' + 앱 홈 [말]):
// '말로 남기기' 창 — 이 파일이 이 창의 유일한 renderer다. 공용 아래 판(bottom-sheet.js: 하단바 위에서 끝남, 바깥·아래로 밀기·뒤로가기·Esc = 닫기).
//   머리 줄 '말로 남기기' + ✕ / 받아 쓴 글(고칠 수 있는 칸) / 상태 한 줄 / [＋말][다듬기] / 넣을 곳 칩 [일기][노트][가족노트][업무노트] + [넣기]. 가족노트는 가족 기능이 있는 계정만(열 때 판정까지 받은 뒤 한 번에 그림).
// - 앱은 녹음하지 않는다(2026-12-09 '녹음은 앱 밖에서만'). 말 → 글은 ① 폰 앱 2판(KPTUVoice/2): 앱 안 받아쓰기를 이어 듣기
//   (다리 'voice:listen:2:<번호>' → on·part·final·off), 1판: 폰 받아쓰기 창(시스템, 'voice:listen' → 'voice:text:…'), ② 브라우저: voice-listen.js(SpeechRecognition).
//   받아쓰기는 폰·브라우저가 하고 이 화면은 글만 받는다. 소리를 쥐는 코드(마이크 열기·녹음기)는 없다.
// - 직접 끌 때까지 듣는다(요청 5457, 사용자 결정 2026-12-30): 말이 끊겨도 이어 듣고, [그만]·[넣기]·창 닫기로만 끝난다. 화면을 벗어나거나(가려짐) 권한·네트워크
//   오류, 글 상한(VOICE_MAX)이면 멈추고 상태 줄로 알린다. 모으는 규칙은 voice-hear.mjs. 듣는 동안 [넣을 곳]은 첫머리 낱말대로 바로 보인다.
// - 넣을 곳은 처음 일기, 그다음은 지난번 넣은 곳(서버 화면 기억 view_prefs.voice_dest — 기기 저장 없음). 말 첫머리 '가족'·'업무'·'기억'·'노트'면 그 곳(voice-model.mjs pickDest).
//   창은 받은 글·넣을 곳을 다 정한 뒤 한 번에 그린다(칩이 나중에 바뀌지 않음).
// - [넣기]: 저장 끝날 때까지 꺼짐(두 번 넣지 않음). 성공 = 창 닫힘 + 공용 알림 '일기에 넣었어요 [되돌리기]'. 실패 = 창 유지·글 그대로 + 같은 줄에 이유와 [다시 시도].
// - 넣지 않은 글이 있는데 닫으면(✕·뒤로가기·바깥) 글은 메모리에만 잠깐 남기고 알림 '넣지 않은 글을 닫았어요 [다시 열기]'(기기에 저장하지 않음).
// - '말하고 바로 넣기'(운전용, 내 프로필 › 계정에서 켬, 기본 꺼짐 — view_prefs.voice_auto): [그만]으로 듣기를 끝내면 3초 뒤 저절로 넣는다. 창 안을 누르면 멈춘다.
// - 폰 앱에서는 창이 닫힐 때 앱에 'voice:done'을 보낸다. 위젯·바로가기로 열었으면 앱이 홈 화면으로 물러난다(알림을 볼 틈을 두고).
// - [다듬기](요청 5457, 설계 12절): 누를 때만 서버 AI(voice-polish.js)를 한 번 부른다. 듣는 중이면 마지막 말까지 받은 뒤 다듬는다. 끝나면 같은 칸의 글이 바뀌고
//   '다듬었어요 [되돌리기]'. 기다리는 동안 글이 바뀌거나 [넣기]·창 닫기면 늦은 답을 버린다. 실패하면 글 그대로 + 한 줄. '말하고 바로 넣기'에서는 돌지 않는다.
//   운영자 기능(full_app)이 있는 계정에만 있고(열 때 판정까지 받아 한 번에 그림), 막는 것은 서버다.
import {partStyles} from './part-styles.js';
import {openBottomSheet} from './bottom-sheet.js';
import {notify} from './small-notice.js';
import {viewPrefs} from './view-prefs.js';
import {FAIL_TEXT, OFFLINE_TEXT, RETRY_LABEL, offline} from './quick-act-core.mjs';
import {fitHeight} from './auto-grow.js';
import {knownFeatures, myFeaturesOrNull} from './my-features.js';
import {canPolish, askPolish, POLISH_LABEL, POLISHING_TEXT, POLISHED_TEXT, POLISH_SAME_TEXT, POLISH_DROP_TEXT, UNDO_LABEL} from './voice-polish.js';
import {DEST_LABEL, TITLE, MISS_TEXT, AGAIN_LABEL, MORE_LABEL, PUT_LABEL, LISTEN_TEXT, READY_TEXT, ENDING_TEXT, STOP_LABEL, RESUME_LABEL, DISCARD_TEXT, REOPEN_LABEL, AUTO_SECONDS, VOICE_MAX,
  destOf, destsFor, savedDest, cleanVoice, pickDest, doneText, bridgeVoice, bridgeVersion, voiceWay} from './voice-model.mjs';
import {newHear, hearPart, hearFinal, hearSettle, hearEdit, hearAny, hearText, overMax, capText, OFF_TEXT, canResume, bridgeHear} from './voice-hear.mjs';
import {listenWeb} from './voice-listen.js';

await partStyles('voice-write');

const BRIDGE = 'KPTUAppShell';
const DONE_WAIT_MS = 2600; // 위젯에서 왔을 때 알림(2초)을 본 뒤 앱이 물러난다.
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const APP_STOP_WAIT_MS = 5000; // [그만] 뒤 폰 앱의 '끝'을 기다리는 상한(앱은 늦어도 1.8초에 답한다 — 앱이 답하지 못할 때만 쓰임)
let cur = null;          // 열린 창 상태
let opening = null;      // 열리고 있는 창(두 번 열지 않게)
let hearSeq = 0;         // 듣기 번호(폰 앱 2판 다리)
let doneTimer = 0;

const bridge = () => { const b = window[BRIDGE]; return b && typeof b.postMessage === 'function' ? b : null; };
const post = message => { try { bridge()?.postMessage(message); } catch { /* 다리가 사라진 화면 */ } };
// 폰 앱에 '창을 닫음'을 알린다. 앱은 위젯·바로가기로 열었을 때만 홈 화면으로 물러나고, 앱 안 [말]이면 무시한다(android-app VoiceRules.DONE).
function sayDone({wait = false} = {}) {
  if (voiceWay() !== 'app') return;
  clearTimeout(doneTimer);
  if (!wait) { post('voice:done'); return; }
  // 알림을 누르면(되돌리기·다시 열기) 앱을 물러나게 하지 않는다.
  const stay = () => { clearTimeout(doneTimer); window.removeEventListener('pointerdown', stay, true); };
  window.addEventListener('pointerdown', stay, true);
  doneTimer = setTimeout(() => { window.removeEventListener('pointerdown', stay, true); post('voice:done'); }, DONE_WAIT_MS);
}

const lastDest = dests => destOf(viewPrefs.get('voice_dest'), dests);
// 이 계정의 기능(가족노트 칩·[다듬기]를 그릴지 — 있는 판정 그대로. 화면 숨김은 보안이 아니고 서버가 따로 막는다). 시작 때 받은 답이 있으면 기다리지 않는다.
const readMine = async () => knownFeatures() || await myFeaturesOrNull(window.KPTURuntime).catch(() => null) || [];
const autoOn = () => viewPrefs.get('voice_auto') === true;

function sheetHtml({text, dest, dests, way, polish}) {
  const chips = dests.map(d => `<button type="button" class="ds-chip" data-vw-dest="${d}" aria-pressed="${d === dest}">${esc(DEST_LABEL[d])}</button>`).join('');
  return `<div class="vw-head"><b class="vw-title" id="vwTitle">${TITLE}</b><button type="button" class="icon-btn vw-close" data-vw-close aria-label="닫기">✕</button></div>`
    + `<label class="a11y-only" for="vwText">받아 쓴 글</label><textarea id="vwText" class="vw-text" data-vw-text data-autogrow="8" rows="3" maxlength="${VOICE_MAX}" autocomplete="off">${esc(text)}</textarea>`
    + '<div class="vw-status" data-vw-status role="status" aria-live="polite" hidden></div>'
    + `<div class="vw-row vw-more-row"${way || polish ? '' : ' hidden'}><button type="button" class="ds-chip vw-more" data-vw-more${way ? '' : ' hidden'}>${MORE_LABEL}</button>`
    + `${polish ? `<button type="button" class="ds-chip vw-polish" data-vw-polish>${POLISH_LABEL}</button>` : ''}</div>`
    + `<div class="vw-row vw-dests"><span class="vw-chips" role="group" aria-label="넣을 곳">${chips}</span><button type="button" class="primary vw-put" data-vw-put>${PUT_LABEL}</button></div>`;
}

function setStatus(s, text = '', action = null) {
  const box = s.status;
  box.replaceChildren();
  box.hidden = !text;
  if (!text) return;
  const span = document.createElement('span'); span.className = 'vw-status-text'; span.textContent = text; box.append(span);
  if (action) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ghost vw-status-act'; b.textContent = action.label;
    b.addEventListener('click', event => { event.stopPropagation(); action.run(); });
    box.append(b);
  }
}
function setDest(s, dest) {
  s.dest = destOf(dest, s.dests);
  for (const chip of s.panel.querySelectorAll('[data-vw-dest]')) chip.setAttribute('aria-pressed', String(chip.dataset.vwDest === s.dest));
}
function stopAuto(s) {
  if (!s?.auto) return;
  clearInterval(s.auto); s.auto = 0;
  setStatus(s);
}
function startAuto(s) {
  stopAuto(s);
  if (!autoOn() || !cleanVoice(s.area.value)) return;
  let left = AUTO_SECONDS;
  const tick = () => setStatus(s, `${left}초 뒤 ${DEST_LABEL[s.dest]}에 넣어요`, {label: STOP_LABEL, run: () => stopAuto(s)});
  tick();
  s.auto = setInterval(() => { left -= 1; if (left > 0) tick(); else { stopAuto(s); void put(s); } }, 1000);
}

// 단추를 누를 수 있는지는 여기 한 곳에서만 정한다.
function syncTools(s) {
  s.more.disabled = !!s.hear;
  if (!s.polishBtn) return;
  s.polishBtn.disabled = s.busy || !!s.polish || !!s.hear?.polish || !cleanVoice(s.area.value);
  if (s.polish || s.hear?.polish) s.polishBtn.setAttribute('aria-busy', 'true'); else s.polishBtn.removeAttribute('aria-busy');
}
// 기다리던 다듬기를 그만둔다(늦게 온 답은 버림). say: 상태 줄에 알릴 글.
function dropPolish(s, say = '') {
  if (s.polish) { s.polish = null; setStatus(s, say); }
  syncTools(s);
}
// [다듬기]: 듣는 중이면 먼저 [그만]과 같이 멈추고, 마지막 말까지 들어온 뒤(offHear) 다듬는다.
async function polish(s) {
  if (s.closed || s.busy || s.polish || s.hear?.polish) return;
  stopAuto(s);
  if (s.hear) { s.hear.polish = true; stopHear(s); syncTools(s); return; }
  const before = s.area.value, clean = cleanVoice(before);
  if (!clean) return;
  const job = s.polish = {};
  setStatus(s, POLISHING_TEXT); syncTools(s);
  const got = await askPolish(clean);
  if (s.closed || s.polish !== job) return;
  s.polish = null;
  if (s.area.value !== before) setStatus(s, POLISH_DROP_TEXT);
  else if (!got.ok) setStatus(s, got.message);
  else if (got.text === clean) setStatus(s, POLISH_SAME_TEXT);
  else {
    setArea(s, got.text); s.area.scrollTop = 0;
    setStatus(s, POLISHED_TEXT, {label: UNDO_LABEL, run: () => { setArea(s, before); setStatus(s); }});
  }
  syncTools(s);
}

// 글 칸에 글을 넣는다: 높이를 맞추고, 끝을 보이고, 사람이 앞쪽에 커서를 두었으면 그 자리를 지킨다.
function setArea(s, text) {
  const area = s.area;
  if (area.value === text) return;
  const at = area.selectionStart, end = area.selectionEnd, mid = document.activeElement === area && end < area.value.length;
  area.value = text;
  fitHeight(area); syncTools(s);
  if (mid) { try { area.setSelectionRange(at, end); } catch { /* 커서를 못 옮기는 칸 */ } } else area.scrollTop = area.scrollHeight;
}
// 듣는 중 글·넣을 곳 그리기(이 창의 듣기 글은 여기서만 그린다). 한글 조합 중에는 건드리지 않고, 끝나면 그동안 들은 말까지 그린다.
function paintHear(s, hear) {
  if (s.composing) return;
  const full = hearText(hear.h), over = overMax(full);
  let text = capText(full);
  if (hear.pick) { const picked = pickDest(text, hear.chosen, s.dests); text = picked.text; setDest(s, picked.dest); }
  setArea(s, text);
  if (over && s.hear === hear) { cutHear(s); offHear(s, hear, 'max'); }
}
const againAct = s => ({label: AGAIN_LABEL, run: () => listen(s)});
// 받아쓰기 시작([＋말]·[다시 말하기]·[이어 말하기]·홈 [말]). 들은 말은 늘 지금 글 끝에 붙는다. 글이 비어 있고 넣을 곳을 직접 고르지 않았으면 첫머리 낱말로 고른다.
function listen(s) {
  if (!s || s.closed || s.busy) return;
  stopAuto(s); dropPolish(s);
  const way = voiceWay();
  if (!way) return;
  if (s.hear) return;
  if ([...s.area.value].length >= VOICE_MAX) { setStatus(s, OFF_TEXT.max); return; }
  if (way === 'app' && bridgeVersion() < 2) { s.appendNext = true; post('voice:listen'); return; }
  const hear = {h: newHear(s.area.value), n: 0, web: null, on: false, stopping: false, timer: 0, chosen: s.dest, pick: !s.area.value.trim() && !s.destTouched};
  s.hear = hear; syncTools(s);
  if (way === 'app') { hear.n = ++hearSeq; statusHear(s, hear); post(`voice:listen:2:${hear.n}`); return; }
  hear.on = true; statusHear(s, hear);
  hear.web = listenWeb({hear: hear.h, onText: () => { if (s.hear === hear) paintHear(s, hear); }, onOff: why => offHear(s, hear, why)});
}
function statusHear(s, hear) {
  setStatus(s, hear.stopping ? ENDING_TEXT : hear.on ? LISTEN_TEXT : READY_TEXT, hear.stopping ? null : {label: STOP_LABEL, run: () => stopHear(s)});
}
// [그만]: 마지막 말까지 받고 끝낸다.
function stopHear(s) {
  const hear = s.hear;
  if (!hear || hear.stopping) return;
  hear.stopping = true; statusHear(s, hear);
  if (hear.web) { hear.web.stop(); return; }
  hear.timer = setTimeout(() => offHear(s, hear, 'stop'), APP_STOP_WAIT_MS);
  post(`voice:stop:${hear.n}`);
}
// 바로 끊는다([넣기]·창 닫기·화면 벗어남·상한): 지금 보이는 글이 그대로 남고, 뒤늦게 온 말은 버린다(듣기 번호가 다름).
function cutHear(s) {
  const hear = s.hear;
  if (!hear) return null;
  s.hear = null; clearTimeout(hear.timer); syncTools(s);
  if (hear.web) hear.web.abort(); else post(`voice:stop:${hear.n}`);
  return hear;
}
// 듣기가 끝난 뒤의 글·상태 줄. why: 'stop'([그만]) · 'cancel' · 'miss' · OFF_TEXT의 까닭.
function offHear(s, hear, why) {
  if (s.closed || (s.hear && s.hear !== hear)) return;
  s.hear = null; clearTimeout(hear.timer); syncTools(s);
  hearSettle(hear.h);
  paintHear(s, hear);
  if (overMax(hearText(hear.h))) why = 'max'; // 마지막 말에서 넘쳐도 조용히 자르지 않고 알린다
  if (why === 'cancel') { setStatus(s); return; }
  if (hear.polish && (why === 'stop' || why === 'miss') && cleanVoice(s.area.value)) { setStatus(s); void polish(s); return; } // [다듬기]로 멈췄다 — 바로 넣기를 세지 않는다
  if (why === 'stop' || why === 'miss') {
    if (!hearAny(hear.h) && !hear.edited) { setStatus(s, MISS_TEXT, againAct(s)); return; }
    setStatus(s);
    startAuto(s);
    return;
  }
  setStatus(s, OFF_TEXT[why] || OFF_TEXT.error, canResume(why) ? {label: RESUME_LABEL, run: () => listen(s)} : null);
  if (why === 'none') s.area.focus({preventScroll: true});
}
// 듣는 동안 사람이 글을 고치거나 넣을 곳을 골랐다: 보이는 글을 바탕으로 굳히고 그 뒤만 붙인다(고친 것을 덮어쓰지 않는다).
function holdText(s) {
  const hear = s.hear;
  if (!hear) return;
  hear.edited ||= hearAny(hear.h); hear.pick = false;
  hearEdit(hear.h, s.area.value);
}

async function put(s) {
  if (s.busy || s.closed) return;
  stopAuto(s); cutHear(s); dropPolish(s);
  const text = cleanVoice(s.area.value);
  if (!text) { setStatus(s, '넣을 글이 없어요'); s.area.focus({preventScroll: true}); return; }
  s.busy = true; s.put.disabled = true; s.put.setAttribute('aria-busy', 'true');
  setStatus(s); syncTools(s);
  const dest = s.dest;
  try {
    const {putVoice} = await import('./voice-put.js');
    const undo = await putVoice(dest, text);
    viewPrefs.set('voice_dest', savedDest(dest), {rejectable: true});
    s.saved = true;
    await s.close();
    notify(doneText(dest), {undo, label: TITLE});
    sayDone({wait: true});
  } catch (error) {
    s.busy = false; s.put.disabled = false; s.put.removeAttribute('aria-busy');
    if (s.closed) return;
    syncTools(s);
    const why = offline() ? OFFLINE_TEXT : (error?.code === 'note_changed' ? String(error.message || FAIL_TEXT) : FAIL_TEXT);
    setStatus(s, why, {label: RETRY_LABEL, run: () => { void put(s); }});
  }
}

/**
 * 창을 연다. text: 받은 글, miss: 못 알아들음, listenNow: 열자마자 듣기, received: 받아쓰기로 받은 글(바로 넣기 대상).
 * dest: 다시 열기 때 그때 고른 곳. 열리고 있으면 그 창을 돌려준다(두 번 열지 않음).
 */
function openSheet(options = {}) {
  opening ||= drawSheet(options).finally(() => { opening = null; });
  return opening;
}
async function drawSheet({text = '', miss = false, listenNow = false, received = false, dest = null, trigger = null} = {}) {
  const [mine] = await Promise.all([readMine(), viewPrefs.load?.().catch?.(() => {})]);
  const way = voiceWay(), dests = destsFor(mine.includes('family')), polishOn = canPolish(mine);
  const picked = dest ? {dest: destOf(dest, dests), text: cleanVoice(text)} : pickDest(text, lastDest(dests), dests);
  const sheet = openBottomSheet({id: 'voiceSheet', className: 'vw-sheet', label: TITLE, html: sheetHtml({text: picked.text, dest: picked.dest, dests, way, polish: polishOn}), trigger,
    onClick: (button) => {
      if (button.matches('[data-vw-close]')) { void s.close(); return; }
      if (button.matches('[data-vw-dest]')) { stopAuto(s); holdText(s); s.destTouched = true; setDest(s, button.dataset.vwDest); return; }
      if (button.matches('[data-vw-more]')) { listen(s); return; }
      if (button.matches('[data-vw-polish]')) { void polish(s); return; }
      if (button.matches('[data-vw-put]')) void put(s);
    },
    onClose: () => {
      s.closed = true; stopAuto(s); cutHear(s);
      document.removeEventListener('visibilitychange', onAway); window.removeEventListener('pagehide', onAway);
      if (cur === s) cur = null;
      if (s.saved) return;
      const left = cleanVoice(s.area.value);
      if (left) {
        const keep = {text: left, dest: s.dest};
        notify(DISCARD_TEXT, {label: TITLE, undoLabel: REOPEN_LABEL, undo: () => { void openSheet(keep); return {silent: true}; }});
        sayDone({wait: true});
      } else sayDone();
    }});
  const panel = sheet.panel;
  const s = {panel, dests, dest: picked.dest, destTouched: !!dest, area: panel.querySelector('[data-vw-text]'), status: panel.querySelector('[data-vw-status]'),
    more: panel.querySelector('[data-vw-more]'), put: panel.querySelector('[data-vw-put]'), polishBtn: panel.querySelector('[data-vw-polish]'), polish: null, busy: false, saved: false, closed: false, auto: 0, hear: null, composing: false, appendNext: false,
    close: () => sheet.close()};
  // 화면이 가려지거나 앱을 벗어나면 듣기를 멈춘다(브라우저). 폰 앱 2판은 앱이 스스로 멈추고 'voice:off:<번호>:away'로 알린다 — 권한 창·시스템 받아쓰기 창에 멈추지 않게.
  const onAway = event => {
    if (event.type !== 'pagehide' && document.visibilityState !== 'hidden') return;
    if (s.hear?.web) offHear(s, cutHear(s), 'away');
  };
  document.addEventListener('visibilitychange', onAway); window.addEventListener('pagehide', onAway);
  panel.setAttribute('aria-labelledby', 'vwTitle');
  cur = s;
  fitHeight(s.area); syncTools(s);
  // 글 칸 안에서 끌면 글 고르기다(판을 아래로 밀어 닫지 않는다). 창 안을 누르거나 글을 고치면 바로 넣기를 멈춘다.
  s.area.addEventListener('pointerdown', event => event.stopPropagation());
  panel.addEventListener('pointerdown', () => stopAuto(s), true);
  s.area.addEventListener('compositionstart', () => { holdText(s); s.composing = true; });
  s.area.addEventListener('compositionend', () => { s.composing = false; if (s.hear) { s.hear.h.base = s.area.value; paintHear(s, s.hear); } });
  s.area.addEventListener('input', () => {
    stopAuto(s); dropPolish(s, POLISH_DROP_TEXT);
    if (!s.hear) return;
    if (s.composing) s.hear.h.base = s.area.value; else holdText(s);
  });
  if (miss) setStatus(s, MISS_TEXT, againAct(s));
  if (listenNow) listen(s);
  else if (received && picked.text) startAuto(s);
  else if (!picked.text && !miss) s.area.focus({preventScroll: true});
  return s;
}

const openNow = () => (cur && !cur.closed ? cur : null);
/** 듣기를 시작한다: 창이 열려 있으면 그 창에서 이어, 아니면 창을 열고 바로. */
async function listenOpen(trigger = null) {
  const s = openNow() || (opening ? await opening : null);
  if (s) listen(s); else await openSheet({listenNow: true, trigger});
}
// 폰 앱 2판이 보낸 듣는 중 글. 지금 듣는 번호가 아니면 버린다(닫힌 창·지난 듣기의 늦은 글).
function receiveHear(v) {
  const s = openNow(), hear = s?.hear;
  if (!hear || hear.web || hear.n !== v.n) return;
  if (v.kind === 'off') { offHear(s, hear, v.why); return; }
  if (!hear.on) { hear.on = true; statusHear(s, hear); }
  if (v.kind === 'on') return;
  (v.kind === 'final' ? hearFinal : hearPart)(hear.h, v.text);
  paintHear(s, hear);
}

/** 폰 앱 다리 글(voice:…)을 받았을 때. 1판 글(text·miss·none)은 창이 열려 있으면 그 창에, 아니면 새로 연다. */
export async function receiveVoice(data) {
  const live = bridgeHear(data);
  if (live) { if (live.kind === 'open') await listenOpen(); else receiveHear(live); return true; }
  const v = typeof data === 'string' ? bridgeVoice(data) : data;
  if (!v) return false;
  const s = openNow() || (opening ? await opening : null);
  if (s) {
    if (v.kind === 'text') {
      const h = hearFinal(newHear(s.appendNext ? s.area.value : ''), v.text), pick = !h.base.trim() && !s.destTouched; s.appendNext = false;
      const full = hearText(h);
      const picked = pick ? pickDest(full, s.dest, s.dests) : {dest: s.dest, text: capText(full)};
      dropPolish(s); setArea(s, picked.text); setDest(s, picked.dest);
      if (overMax(full)) { setStatus(s, OFF_TEXT.max); return true; }
      setStatus(s);
      startAuto(s);
    } else if (v.kind === 'miss') setStatus(s, MISS_TEXT, againAct(s));
    else s.area.focus({preventScroll: true});
    return true;
  }
  await openSheet({text: v.kind === 'text' ? v.text : '', miss: v.kind === 'miss', received: v.kind === 'text'});
  return true;
}

/** 홈 [말] 단추. 폰 앱 1판이면 시스템 받아쓰기 창을 부르고(글이 오면 창이 열림), 폰 앱 2판·브라우저면 창을 열고 바로 듣는다. 받아쓰기가 없으면 아무것도 하지 않는다. */
export async function startVoice({trigger = null} = {}) {
  const way = voiceWay();
  if (!way) return false;
  if (way === 'app' && bridgeVersion() < 2) { post('voice:listen'); return true; }
  await listenOpen(trigger);
  return true;
}

/** 시험·다른 화면용: 지금 창이 열려 있는지. */
export const voiceSheetOpen = () => !!openNow();
