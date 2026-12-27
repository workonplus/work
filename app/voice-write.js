// REC-말로남기기(요청 4213, 설계 docs/design/voice-day-record.md 7절 시안 ②-A, 사용자 결정 2026-12-12 '추천대로' + 앱 홈 [말]):
// '말로 남기기' 창 — 이 파일이 이 창의 유일한 renderer다. 공용 아래 판(bottom-sheet.js: 하단바 위에서 끝남, 바깥·아래로 밀기·뒤로가기·Esc = 닫기).
//   머리 줄 '말로 남기기' + ✕ / 받아 쓴 글(고칠 수 있는 칸) / 상태 한 줄 / [＋말] / 넣을 곳 칩 셋 [일기][노트][업무 · 기억할 것] + [넣기].
// - 앱은 녹음하지 않는다(2026-12-09 '녹음은 앱 밖에서만'). 말 → 글은 ① 폰 앱: 폰 받아쓰기 창(시스템, 다리 'voice:listen' → 'voice:text:…'),
//   ② 브라우저: 브라우저 받아쓰기(SpeechRecognition — 받아쓰기는 브라우저가 하고 이 화면은 글만 받는다). 소리를 쥐는 코드(마이크 열기·녹음기)는 없다.
// - 넣을 곳은 처음 일기, 그다음은 지난번 넣은 곳(서버 화면 기억 view_prefs.voice_dest — 기기 저장 없음). 말 첫머리 '기억'·'노트'면 그 곳(voice-model.mjs pickDest).
//   창은 받은 글·넣을 곳을 다 정한 뒤 한 번에 그린다(칩이 나중에 바뀌지 않음).
// - [넣기]: 저장 끝날 때까지 꺼짐(두 번 넣지 않음). 성공 = 창 닫힘 + 공용 알림 '일기에 넣었어요 [되돌리기]'. 실패 = 창 유지·글 그대로 + 같은 줄에 이유와 [다시 시도].
// - 넣지 않은 글이 있는데 닫으면(✕·뒤로가기·바깥) 글은 메모리에만 잠깐 남기고 알림 '넣지 않은 글을 닫았어요 [다시 열기]'(기기에 저장하지 않음).
// - '말하고 바로 넣기'(운전용, 내 프로필 › 계정에서 켬, 기본 꺼짐 — view_prefs.voice_auto): 받은 글이 오면 3초 뒤 저절로 넣는다. 창 안을 누르면 멈춘다.
// - 폰 앱에서는 창이 닫힐 때 앱에 'voice:done'을 보낸다. 위젯·바로가기로 열었으면 앱이 홈 화면으로 물러난다(알림을 볼 틈을 두고).
// - 맞춤법 다듬기 없음(설계 9절 질문 9).
import {partStyles} from './part-styles.js';
import {openBottomSheet} from './bottom-sheet.js';
import {notify} from './small-notice.js';
import {viewPrefs} from './view-prefs.js';
import {FAIL_TEXT, OFFLINE_TEXT, RETRY_LABEL, offline} from './quick-act-core.mjs';
import {DESTS, DEST_LABEL, TITLE, MISS_TEXT, AGAIN_LABEL, MORE_LABEL, PUT_LABEL, LISTEN_TEXT, DISCARD_TEXT, REOPEN_LABEL, AUTO_SECONDS, VOICE_MAX,
  destOf, savedDest, cleanVoice, joinVoice, pickDest, doneText, bridgeVoice, voiceWay} from './voice-model.mjs';

await partStyles('voice-write');

const BRIDGE = 'KPTUAppShell';
const DONE_WAIT_MS = 2600; // 위젯에서 왔을 때 알림(2초)을 본 뒤 앱이 물러난다.
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
let cur = null;          // 열린 창 상태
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

const lastDest = () => destOf(viewPrefs.get('voice_dest'));
const autoOn = () => viewPrefs.get('voice_auto') === true;

function sheetHtml({text, dest, way}) {
  const chips = DESTS.map(d => `<button type="button" class="ds-chip" data-vw-dest="${d}" aria-pressed="${d === dest}">${esc(DEST_LABEL[d])}</button>`).join('');
  return `<div class="vw-head"><b class="vw-title" id="vwTitle">${TITLE}</b><button type="button" class="icon-btn vw-close" data-vw-close aria-label="닫기">✕</button></div>`
    + `<label class="a11y-only" for="vwText">받아 쓴 글</label><textarea id="vwText" class="vw-text" data-vw-text data-autogrow="8" rows="3" maxlength="${VOICE_MAX}" autocomplete="off">${esc(text)}</textarea>`
    + '<div class="vw-status" data-vw-status role="status" aria-live="polite" hidden></div>'
    + `<div class="vw-row vw-more-row"${way ? '' : ' hidden'}><button type="button" class="ds-chip vw-more" data-vw-more>${MORE_LABEL}</button></div>`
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
  s.dest = destOf(dest);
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
  const tick = () => setStatus(s, `${left}초 뒤 ${DEST_LABEL[s.dest]}에 넣어요`, {label: '그만', run: () => stopAuto(s)});
  tick();
  s.auto = setInterval(() => { left -= 1; if (left > 0) tick(); else { stopAuto(s); void put(s); } }, 1000);
}

// 받아쓰기 시작([＋말]·[다시 말하기]·홈 [말]). append: 글 끝에 붙이기.
function listen(s, {append = true} = {}) {
  stopAuto(s);
  const way = voiceWay();
  if (way === 'app') { if (s) s.appendNext = append; post('voice:listen'); return; }
  if (way !== 'web' || !s) return;
  stopWeb(s);
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec;
  try { rec = new Rec(); } catch { setStatus(s, '이 브라우저에서는 받아쓰기를 쓸 수 없어요'); return; }
  rec.lang = 'ko-KR'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
  const base = append ? s.area.value : '';
  let heard = '', failed = '';
  rec.onresult = event => {
    let finals = '', interim = '';
    for (let i = 0; i < event.results.length; i++) {
      const r = event.results[i], t = r[0]?.transcript || '';
      if (r.isFinal) finals += t; else interim += t;
    }
    heard = finals;
    s.area.value = joinVoice(base, finals + interim);
  };
  rec.onerror = event => { failed = event?.error || 'error'; };
  rec.onend = () => {
    if (s.rec !== rec) return;
    s.rec = null; s.more.disabled = false;
    if (s.closed) return;
    s.area.value = joinVoice(base, heard);
    if (failed === 'not-allowed' || failed === 'service-not-allowed') { setStatus(s, '받아쓰기를 허용하지 않아 쓸 수 없어요 · 자판으로 써 주세요'); return; }
    if (!cleanVoice(heard)) { setStatus(s, MISS_TEXT, {label: AGAIN_LABEL, run: () => listen(s, {append})}); return; }
    setStatus(s);
    if (!append) { const picked = pickDest(s.area.value, s.dest); s.area.value = picked.text; setDest(s, picked.dest); }
    startAuto(s);
  };
  s.rec = rec; s.more.disabled = true;
  setStatus(s, LISTEN_TEXT, {label: '그만', run: () => { try { rec.stop(); } catch { /* 이미 끝남 */ } }});
  try { rec.start(); } catch { s.rec = null; s.more.disabled = false; setStatus(s, MISS_TEXT, {label: AGAIN_LABEL, run: () => listen(s, {append})}); }
}
function stopWeb(s) {
  const rec = s?.rec; if (!rec) return;
  s.rec = null;
  try { rec.abort(); } catch { /* 이미 끝남 */ }
  if (s.more) s.more.disabled = false;
}

async function put(s) {
  if (s.busy || s.closed) return;
  stopAuto(s); stopWeb(s);
  const text = cleanVoice(s.area.value);
  if (!text) { setStatus(s, '넣을 글이 없어요'); s.area.focus({preventScroll: true}); return; }
  s.busy = true; s.put.disabled = true; s.put.setAttribute('aria-busy', 'true');
  setStatus(s);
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
    const why = offline() ? OFFLINE_TEXT : (error?.code === 'note_changed' ? String(error.message || FAIL_TEXT) : FAIL_TEXT);
    setStatus(s, why, {label: RETRY_LABEL, run: () => { void put(s); }});
  }
}

/**
 * 창을 연다(이미 열려 있으면 글만 더함). text: 받은 글, miss: 못 알아들음, listen: 열자마자 브라우저 받아쓰기, received: 받아쓰기로 받은 글(바로 넣기 대상).
 * dest: 다시 열기 때 그때 고른 곳.
 */
async function openSheet({text = '', miss = false, listenNow = false, received = false, dest = null, trigger = null} = {}) {
  await viewPrefs.load?.().catch?.(() => {});
  const way = voiceWay();
  const picked = dest ? {dest: destOf(dest), text: cleanVoice(text)} : pickDest(text, lastDest());
  const sheet = openBottomSheet({id: 'voiceSheet', className: 'vw-sheet', label: TITLE, html: sheetHtml({text: picked.text, dest: picked.dest, way}), trigger,
    onClick: (button) => {
      if (button.matches('[data-vw-close]')) { void s.close(); return; }
      if (button.matches('[data-vw-dest]')) { stopAuto(s); setDest(s, button.dataset.vwDest); return; }
      if (button.matches('[data-vw-more]')) { listen(s, {append: true}); return; }
      if (button.matches('[data-vw-put]')) void put(s);
    },
    onClose: () => {
      s.closed = true; stopAuto(s); stopWeb(s);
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
  const s = {panel, dest: picked.dest, area: panel.querySelector('[data-vw-text]'), status: panel.querySelector('[data-vw-status]'),
    more: panel.querySelector('[data-vw-more]'), put: panel.querySelector('[data-vw-put]'), busy: false, saved: false, closed: false, auto: 0, rec: null, appendNext: false,
    close: () => sheet.close()};
  panel.setAttribute('aria-labelledby', 'vwTitle');
  cur = s;
  // 글 칸 안에서 끌면 글 고르기다(판을 아래로 밀어 닫지 않는다). 창 안을 누르거나 글을 고치면 바로 넣기를 멈춘다.
  s.area.addEventListener('pointerdown', event => event.stopPropagation());
  panel.addEventListener('pointerdown', () => stopAuto(s), true);
  s.area.addEventListener('input', () => stopAuto(s));
  if (miss) setStatus(s, MISS_TEXT, {label: AGAIN_LABEL, run: () => listen(s, {append: true})});
  if (listenNow) listen(s, {append: false});
  else if (received && picked.text) startAuto(s);
  else if (!picked.text && !miss) s.area.focus({preventScroll: true});
  return s;
}

/** 폰 앱 다리 글(voice:text·voice:miss·voice:none)을 받았을 때. 창이 열려 있으면 그 창에, 아니면 새로 연다. */
export async function receiveVoice(data) {
  const v = typeof data === 'string' ? bridgeVoice(data) : data;
  if (!v) return false;
  const s = cur && !cur.closed ? cur : null;
  if (s) {
    if (v.kind === 'text') {
      const append = s.appendNext; s.appendNext = false;
      s.area.value = append ? joinVoice(s.area.value, v.text) : v.text;
      setStatus(s);
      if (!append) { const picked = pickDest(s.area.value, s.dest); s.area.value = picked.text; setDest(s, picked.dest); }
      startAuto(s);
    } else if (v.kind === 'miss') setStatus(s, MISS_TEXT, {label: AGAIN_LABEL, run: () => listen(s, {append: true})});
    else s.area.focus({preventScroll: true});
    return true;
  }
  await openSheet({text: v.kind === 'text' ? v.text : '', miss: v.kind === 'miss', received: v.kind === 'text'});
  return true;
}

/** 홈 [말] 단추. 폰 앱이면 받아쓰기 창을 부르고(글이 오면 창이 열림), 브라우저면 창을 열고 바로 듣는다. 받아쓰기가 없으면 아무것도 하지 않는다. */
export async function startVoice({trigger = null} = {}) {
  const way = voiceWay();
  if (way === 'app') { post('voice:listen'); return true; }
  if (way !== 'web') return false;
  if (cur && !cur.closed) { listen(cur, {append: true}); return true; }
  await openSheet({listenNow: true, trigger});
  return true;
}

/** 시험·다른 화면용: 지금 창이 열려 있는지. */
export const voiceSheetOpen = () => !!(cur && !cur.closed);
