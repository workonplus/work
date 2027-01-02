// S48-60 PHOTO-정보고치기(요청함 11/03 00:29, 사용자 결정 E1·E2): 사진 ⋯ [정보 고치기…] 창 하나(고른 사진 모두, 아니면 그 한 장).
// - 고칠 칸은 찍은 날·시각과 위치 둘만(카메라·렌즈는 보기만). 방법 하나를 고른다: 시각 밀기 · 이 날짜로 · 이 장소로 · 위치 지우기.
// - 저장 전 '앞 → 뒤' 미리 보기 표. [저장] = 폰 앱(0.4.15+)이 수정 허락 창 한 번 뒤 파일 EXIF + 사진첩 목록 DATE_TAKEN을 고친다(갤러리 순서도 바뀐다).
// - 고치기 전 값은 서버 표 app_photo_info_edits(작업공간 주인만)에 적고, 알림 [되돌리기]·창 맨 아래 '지난번 고친 n장 [되돌리기]'로 묶음 통째 되돌린다.
//   표가 아직 없으면(DB 적용 전) 고치기는 하고 '이번 화면에서만 되돌릴 수 있어요'.
// - S50-31 ②(사용자 결정 E3 (가)·E4·E5): 원드라이브·구글 드라이브 사진(JPEG)도 같은 창에서 고친다. 서버(Edge photos-meta-read/write)가 원본을
//   메모리로만 받아 정보 칸만 바꾸고 같은 파일의 새 판으로 올린다. 섞어 고르면 저장 때 출처별로 나눠 보낸다(폰 = 앱, 클라우드 = 서버).
//   PC(폰 앱 없음)에서도 클라우드 사진은 고칠 수 있다(폰 사진은 '폰 앱에서만'으로 빠짐). 옛 판은 원드라이브·드라이브 '판 기록'에도 남는다.
// 계산은 photo-info-model.mjs. 폰 사진·EXIF는 서버로 보내지 않는다(서버에는 시각·위치 앞뒤 값만).
import {INFO_MAX, infoRows, cameraLine, planRows, writeItems, undoItems, recordRows, writeErrorText, doneText, takenText, placeText, parsePlace,
  localValue, fromLocalValue, shiftMs, sourceOf, cloudInfo, cloudWhyText, cloudWriteItems, splitBySource, chunked} from './photo-info-model.mjs';
import {notify} from './small-notice.js';
import {chipsOf, chipName, splitWords, planAdd, planRemove, planRestore, planEdit, wordTarget} from './photo-words-model.mjs';
import {readPhotoWords, applyWordOp, addWordsToMany, readCommonWords} from './photo-words.js';
import {waitInlineHtml} from './wait-state.js';
import {dialogLeave} from './sheet-written.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const TABLE = '/rest/v1/app_photo_info_edits';
// 서버 함수(출처별). 한 번 부를 때 읽기 10장·고치기 4장(원본을 받고 올리므로 오래 기다리지 않게 작게).
const CLOUD_FN = {onedrive: '/functions/v1/onedrive-photos', gdrive: '/functions/v1/gdrive-photos'};
const READ_STEP = 10, WRITE_STEP = 4, CLOUD_TIMEOUT_MS = 150000;
const cloudCall = (rt, src, body) => rt.api(CLOUD_FN[src], {method: 'POST', body, singleFlight: false, timeoutMs: CLOUD_TIMEOUT_MS});
let dialog = null, leaving = null, state = null, seq = 0, layer = null;
const $ = sel => dialog.querySelector(sel);

function workspaceOf(rt) { return rt?.context?.read?.()?.workspace?.id || ''; }
const uuid = () => (globalThis.crypto?.randomUUID?.() || 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)));

function ensureDialog() {
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.id = 'photoInfoDialog'; dialog.className = 'photo-info-dialog'; dialog.setAttribute('aria-labelledby', 'photoInfoTitle');
  dialog.innerHTML = `<header class="pi-head"><h2 id="photoInfoTitle">정보 수정 <span data-pi-count></span></h2><button type="button" class="icon-btn" data-pi-close aria-label="닫기">×</button></header>
<div class="pi-body"><section class="pi-words" data-pi-words aria-labelledby="piWordsLab"><h3 class="pi-words-lab" id="piWordsLab">찾는 말</h3><div class="pi-chips" data-pi-chips></div><p class="pi-words-hint" data-pi-words-hint></p></section>
<p class="pi-cam" data-pi-cam></p>
<fieldset class="pi-how" data-pi-how><legend class="sr-only">수정하는 방법</legend>
<label class="pi-opt"><input type="radio" name="piHow" value="shift" checked> 모두 <select data-pi-sign aria-label="앞으로 또는 뒤로"><option value="-1">−</option><option value="1">+</option></select>
<input type="number" inputmode="numeric" min="0" max="87840" value="0" data-pi-h aria-label="시간"> 시간 <input type="number" inputmode="numeric" min="0" max="59" value="0" data-pi-m aria-label="분"> 분 밀기</label>
<label class="pi-opt"><input type="radio" name="piHow" value="date"> 모두 이 날짜로 <input type="datetime-local" data-pi-date aria-label="찍은 날·시각"></label>
<label class="pi-opt"><input type="radio" name="piHow" value="place"> 모두 이 장소로 <input type="text" data-pi-place placeholder="위도, 경도 또는 지도 주소" aria-label="장소(위도, 경도)" autocomplete="off"> <a data-pi-map target="_blank" rel="noopener noreferrer" hidden>지도</a></label>
<label class="pi-opt"><input type="radio" name="piHow" value="clear"> 위치 삭제</label>
</fieldset>
<div class="pi-table-wrap"><table class="pi-table"><thead><tr><th scope="col">사진</th><th scope="col">앞</th><th scope="col">뒤</th></tr></thead><tbody data-pi-rows></tbody></table></div>
<p class="pi-last" data-pi-cloud hidden>원드라이브·구글 드라이브 사진은 파일의 새 판으로 올라가요. 옛 판은 각 서비스의 '판 기록'에도 남아요.</p>
<p class="pi-last" data-pi-last hidden></p></div>
<footer class="pi-foot"><p class="status" data-pi-status role="status" aria-live="polite"></p><button type="button" class="primary" data-pi-save disabled>저장</button></footer>`;
  document.body.append(dialog);
  // 고르거나 적은 값이 있으면 뒤로가기·✕·바깥·Esc 모두 먼저 묻는다(요청 5553번). 찾는 말 칸은 묻지 않는다 — 칸을 떠나면 저장되는 칸이라 닫을 때 저장한다.
  leaving = dialogLeave(dialog, {dirty: howDirty, busy: () => !!state?.saving, close: () => { const input = state && dialog.querySelector('[data-pi-word-input]'); if (input) void finishInput(input); close(); }});
  dialog.addEventListener('cancel', e => { e.preventDefault(); if (wordsEditing()) return; leaving.leave(); });
  dialog.addEventListener('click', e => {
    if (e.target === dialog) return leaving.onBackdrop();
    if (e.target.closest('[data-pi-close]')) return leaving.leave();
    if (wordsClick(e)) return;
    if (e.target.closest('[data-pi-save]')) return void save();
    if (e.target.closest('[data-pi-undo]')) return void undoLast();
  });
  dialog.addEventListener('keydown', wordsKey);
  dialog.addEventListener('compositionend', wordsComposeEnd);
  dialog.addEventListener('focusout', wordsBlur);
  dialog.addEventListener('input', e => {
    if (e.target.closest?.('[data-pi-words]')) return;
    // 칸을 고치면 그 방법을 고른 것으로 본다. 만진 뒤에만 '바꿀 값을 넣어 주세요'를 보인다(S73-146).
    if (state && e.target.closest?.('[data-pi-how]')) state.touched = true;
    const opt = e.target.closest?.('.pi-opt')?.querySelector('input[type=radio]');
    if (opt && e.target !== opt) opt.checked = true;
    paint();
  });
  dialog.addEventListener('change', e => { if (e.target.closest?.('[data-pi-words]')) return; if (state && e.target.closest?.('[data-pi-how]')) state.touched = true; paint(); });
  return dialog;
}
const say = (text, error = false) => { const el = $('[data-pi-status]'); el.textContent = text || ''; el.className = 'status' + (error ? ' error' : ''); };
function close() {
  const l = layer; layer = null; l?.close();
  if (dialog?.open) dialog.close();
  const t = state?.trigger; state = null;
  if (t?.isConnected) t.focus({preventScroll: true});
}
// 고르거나 적은 값이 있나: [저장]하면 바뀔 사진이 있거나, 아직 맞지 않아도 적어 둔 시간·장소. 저절로 채운 날짜·비운 칸은 아니다.
const howDirty = () => !!state && (!!state.plan?.some(r => r.changed) || ['[data-pi-h]', '[data-pi-m]', '[data-pi-place]'].some(sel => !['', '0'].includes($(sel).value.trim())));
function how() {
  const kind = dialog.querySelector('input[name=piHow]:checked')?.value || 'shift';
  if (kind === 'shift') return {kind, ms: shiftMs({sign: Number($('[data-pi-sign]').value), hours: $('[data-pi-h]').value, minutes: $('[data-pi-m]').value})};
  if (kind === 'date') return {kind, ms: fromLocalValue($('[data-pi-date]').value)};
  if (kind === 'place') return {kind, loc: parsePlace($('[data-pi-place]').value)};
  return {kind};
}
const cell = (taken, loc) => `${esc(takenText(taken))}${loc ? `<br><small>${esc(placeText(loc))}</small>` : ''}`;
function paint() {
  if (!state?.rows) return;
  const h = how();
  const map = $('[data-pi-map]');
  if (h.kind === 'place' && h.loc) { map.hidden = false; map.href = `https://www.google.com/maps?q=${h.loc.lat},${h.loc.lon}`; } else map.hidden = true;
  state.plan = planRows(state.rows, h);
  $('[data-pi-rows]').innerHTML = state.plan.map(r => `<tr${r.changed ? ' class="pi-changed"' : ''}><th scope="row">${esc(r.name || '사진')}</th><td>${cell(r.taken, r.loc)}</td><td>${r.can && !r.why ? (r.changed ? cell(r.after.taken, r.after.loc) : '그대로') : `<span class="pi-no">${esc(r.why || '수정 못 함')}</span>`}</td></tr>`).join('');
  const n = state.plan.filter(r => r.changed).length;
  // S73-146: [저장]은 늘 누를 수 있다 — 날짜·장소 바꿀 값이 없으면 닫기만(찾는 말은 칩에서 이미 저장).
  $('[data-pi-save]').disabled = state.saving;
  if (!state.saving) say(n ? `${n}장을 수정해요` : state.touched ? NEED_VALUE : '');
}
const NEED_VALUE = '바꿀 값을 넣어 주세요';

// ---- S73-129 PHOTO-찾는말 ③ '찾는 말' 칩(시안 A, 결정 원문 docs/design/approved/photo-search-index.md) ----
// 한 장: 자동 말(점선 칩 + '자동')·내 말(색 칩), 칩 누르기 = 그 자리 수정(Enter 저장·Esc 취소), × = 삭제(알림 [되돌리기]), [+ 추가].
// 여러 장: '모두에 추가'만(자동 말이 사진마다 달라 삭제·수정은 한 장씩). 칩은 누르는 즉시 서버 저장 — 창 [저장](찍은 날·위치)과 섞지 않는다.
// 저장 자리는 서버 표 app_photo_words(photo-words.js 한 곳). 실패하면 칩을 되돌리고 알림.
const W_FAIL = '찾는 말을 저장하지 못했어요';
const wordsEditing = () => !!dialog?.querySelector('[data-pi-word-input]');
function paintWords() {
  const s = state, box = $('[data-pi-chips]'), hint = $('[data-pi-words-hint]');
  if (!s?.words) return;
  const w = s.words;
  if (w.loading) { box.innerHTML = waitInlineHtml(); hint.textContent = ''; return; }
  if (w.failed) { box.innerHTML = `<span class="pi-no">${esc(w.failed)}</span>`; hint.textContent = ''; return; }
  const input = (id, value = '') => `<input type="text" class="pi-chip-input" data-pi-word-input="${esc(id)}" value="${esc(value)}" maxlength="${id === 'new' ? 200 : 30}" autocomplete="off" enterkeyhint="done" aria-label="${id === 'new' ? (w.many ? '모든 사진에 추가할 찾는 말' : '추가할 찾는 말') : '찾는 말 수정'}">`;
  // 여러 장: 고른 사진 모두에 붙은 말만 보기 칩(누르기·× 없음 — 삭제·수정은 한 장씩, 결정 원문 6절). 방금 넣은 말도 여기 보인다.
  const chips = w.many ? w.common.map(word => `<span class="pi-chip me" data-pi-word-common><span class="pi-chip-word">${esc(word)}</span></span>`).join('') : chipsOf(w.rows).map(r => (w.edit === r.id ? input(r.id, r.word)
    : `<span class="pi-chip ${r.origin === 'auto' ? 'auto' : 'me'}"><button type="button" class="icon-btn pi-chip-word" data-pi-word-edit="${esc(r.id)}" aria-label="${esc(chipName(r))}, 수정">${r.origin === 'auto' ? '<em>자동</em>' : ''}${esc(r.word)}</button><button type="button" class="icon-btn pi-chip-x" data-pi-word-del="${esc(r.id)}" aria-label="${esc(chipName(r))}, 삭제">×</button></span>`)).join('');
  box.innerHTML = chips + (w.edit === 'new' ? input('new') : `<button type="button" class="icon-btn pi-chip-add" data-pi-word-add>+ ${w.many ? '모두에 추가' : '추가'}</button>`);
  hint.textContent = w.many ? `선택한 ${w.items.length}장 모두에 추가해요 · 삭제·수정은 한 장씩`
    : chipsOf(w.rows).some(r => r.origin === 'auto') ? '칩을 누르면 수정 · × 삭제 · 삭제한 자동 말은 다시 붙지 않아요'
      : '아직 자동으로 찾은 말이 없어요 · 칩을 누르면 수정 · × 삭제';
  const el = dialog.querySelector('[data-pi-word-input]');
  if (el && w.focus) { w.focus = false; el.focus(); el.select?.(); }
}
async function loadWords(s, list) {
  const items = list.filter(it => wordTarget(it));
  s.words = {items, many: items.length > 1, rows: [], common: [], loading: items.length > 0, failed: items.length ? '' : '이 사진에는 찾는 말을 붙일 수 없어요', edit: null, busy: false};
  $('[data-pi-words]').hidden = !items.length;
  paintWords();
  if (!items.length) return;
  try {
    if (s.words.many) s.words.common = await readCommonWords(s.rt, items);
    else s.words.rows = await readPhotoWords(s.rt, items[0]);
  }
  catch { s.words.failed = '찾는 말을 불러오지 못했어요'; }
  if (s !== state) return;
  s.words.loading = false;
  paintWords();
}
// 한 장에 걸음들(plan*)을 차례로 서버에 — 끝나면 서버 답으로 줄을 맞춘다. 실패하면 앞 줄로 되돌린다.
// S73-146: 찾는 말 요청은 s.wordJobs에 걸어 둔다 — 창 [저장]은 걸린 요청이 끝난 뒤 닫고, 그사이 실패하면(wordFails) 닫지 않는다.
function track(s, job) {
  s.wordJobs.add(job);
  job.then(ok => { if (!ok) s.wordFails++; }, () => { s.wordFails++; }).finally(() => s.wordJobs.delete(job));
  return job;
}
function runWordOps(ops, opts) { const s = state; return s ? track(s, runWordOpsNow(ops, opts)) : Promise.resolve(false); }
async function runWordOpsNow(ops, {undo = null, saved = true} = {}) {
  const s = state, w = s?.words;
  if (!w || w.many || !ops.length) return false;
  const item = w.items[0], before = w.rows.slice();
  w.busy = true;
  try {
    for (const op of ops) {
      const row = await applyWordOp(s.rt, item, op);
      if (op.op === 'hide') w.rows = w.rows.map(r => (r.id === op.id ? {...r, hidden_at: new Date().toISOString()} : r));
      else if (op.op === 'delete') w.rows = w.rows.filter(r => r.id !== op.id);
      else if (row) w.rows = [...w.rows.filter(r => r.id !== row.id && r.id !== op.id), row]; // 이름을 바꾸면 줄 id도 바뀐다
    }
  } catch {
    w.rows = before;
    w.busy = false;
    if (s === state) paintWords();
    notify(W_FAIL, {error: true});
    return false;
  }
  w.busy = false;
  if (s === state) paintWords();
  if (saved) s.wordsSaved = true; // 창 [저장]으로 닫을 때 '찾는 말을 저장했어요' 한 번(삭제는 제 알림이 있어 빼고)
  undo?.();
  s.onWords?.();
  return true;
}
async function addWords(text) {
  const s = state, w = s?.words;
  const words = splitWords(text);
  if (!w || !words.length) return;
  if (w.many) {
    w.busy = true;
    try { await track(s, addWordsToMany(s.rt, w.items, words).then(() => true)); }
    catch { w.busy = false; notify(W_FAIL, {error: true}); return; }
    w.busy = false;
    // 이제 고른 사진 모두에 있는 말 — 칩으로 보인다(다시 열어도 서버에서 같은 칩).
    for (const word of words) if (!w.common.some(x => x.toLowerCase() === word.toLowerCase())) w.common.push(word);
    if (s === state && !wordsEditing()) paintWords();
    notify(`찾는 말을 ${w.items.length}장에 추가했어요`);
    s.onWords?.();
    return;
  }
  const ops = [];
  let rows = w.rows.slice();
  for (const word of words) {
    const op = planAdd(rows, word);
    if (op.op === 'none') continue;
    ops.push(op);
    rows = op.op === 'revive' ? rows.map(r => (r.id === op.id ? {...r, hidden_at: null, origin: 'me'} : r)) : [...rows, {id: `new:${word}`, word, origin: 'me'}];
  }
  await runWordOps(ops);
}
async function removeWord(id) {
  const w = state?.words, row = w?.rows.find(r => r.id === id);
  if (!row) return;
  const op = planRemove(row);
  const rt = state.rt;
  await runWordOps([op], {saved: false, undo: () => {
    const s = state;
    notify('찾는 말을 삭제했어요', {deleted: true, ms: 6000, undo: async () => {
      if (s !== state || !s.words) { try { await applyWordOp(rt, w.items[0], planRestore(row, op)); s.onWords?.(); } catch { notify(W_FAIL, {error: true}); } return; }
      await runWordOps([planRestore(row, op)], {saved: false});
    }});
  }});
}
async function finishInput(el, {cancel = false} = {}) {
  const w = state?.words;
  if (!w || !el?.isConnected || el.dataset.piDone) return;
  el.dataset.piDone = '1';
  const id = el.dataset.piWordInput, value = el.value;
  w.edit = null;
  if (cancel) { paintWords(); return; }
  if (id === 'new') { paintWords(); await addWords(value); return; }
  const row = w.rows.find(r => r.id === id);
  paintWords();
  if (row) await runWordOps(planEdit(w.rows, row, value));
}
function wordsClick(e) {
  const w = state?.words;
  const t = e.target.closest?.('[data-pi-word-edit],[data-pi-word-del],[data-pi-word-add]');
  if (!t || !w) return false;
  if (w.busy) return true;
  if (t.matches('[data-pi-word-del]')) { void removeWord(t.dataset.piWordDel); return true; }
  w.edit = t.matches('[data-pi-word-add]') ? 'new' : t.dataset.piWordEdit;
  w.focus = true;
  paintWords();
  return true;
}
// S73-133: 한글 자판(삼성 자판 등)은 글자를 짓는 중에 Enter·[완료]를 누르면 keydown이 isComposing(keyCode 229)으로 온다.
// 그때는 버리지 않고 글자 짓기가 끝난 뒤(compositionend) 한 번 처리한다. 짓기 끝과 함께 오는 두 번째 Enter는 한 번으로 본다.
const ENTER_TWICE_MS = 400;
function wordsEnter(el) {
  el.dataset.piEnterAt = String(Date.now());
  if (el.dataset.piWordInput === 'new' && el.value.trim()) {
    // 추가 칸은 열어 둔 채 이어서 넣는다(여러 장도 같게).
    const value = el.value; el.value = '';
    void addWords(value).then(() => { const w = state?.words; if (w && w.edit === 'new') { w.focus = true; paintWords(); } });
    return;
  }
  void finishInput(el);
}
function wordsKey(e) {
  const el = e.target.closest?.('[data-pi-word-input]');
  if (!el) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); void finishInput(el, {cancel: true}); return; }
  if (e.key !== 'Enter') return;
  e.preventDefault();
  if (e.isComposing || e.keyCode === 229) { el.dataset.piEnterWait = '1'; return; }
  if (Date.now() - Number(el.dataset.piEnterAt || 0) < ENTER_TWICE_MS) return;
  wordsEnter(el);
}
function wordsComposeEnd(e) {
  const el = e.target.closest?.('[data-pi-word-input]');
  if (!el || !el.dataset.piEnterWait) return;
  delete el.dataset.piEnterWait;
  // 짓기 끝(compositionend) 때 칸 값은 이미 지은 글자까지 들어 있다 — 바로 처리해야 뒤따르는 진짜 Enter를 한 번으로 묶는다.
  if (el.isConnected && !el.dataset.piDone) wordsEnter(el);
}
function wordsBlur(e) {
  const el = e.target.closest?.('[data-pi-word-input]');
  if (el) setTimeout(() => { if (el.isConnected && dialog.contains(el) && document.activeElement !== el) void finishInput(el); }, 0);
}

// ---- 서버 기록(되돌리기) ----
async function saveRecords(rt, rows) {
  if (!rows.length) return 'none';
  try { await rt.api(TABLE, {method: 'POST', prefer: 'return=minimal', body: rows}); return 'ok'; }
  catch { return 'failed'; }
}
async function lastBatch(rt) {
  const ws = workspaceOf(rt); if (!ws) return null;
  try {
    const rows = await rt.api(`${TABLE}?workspace_id=eq.${encodeURIComponent(ws)}&undone_at=is.null&select=batch_id,item_key,before_taken,after_taken,loc_changed,before_lat,before_lon,created_at&order=created_at.desc&limit=${INFO_MAX}`);
    if (!Array.isArray(rows) || !rows.length) return null;
    const id = rows[0].batch_id;
    return {batchId: id, records: rows.filter(r => r.batch_id === id), at: rows[0].created_at};
  } catch { return null; }
}
async function markUndone(rt, batchId, keys) {
  const ws = workspaceOf(rt); if (!ws || !batchId || !keys.length) return;
  const list = `(${keys.map(k => `"${String(k).replace(/["\\]/g, '')}"`).join(',')})`;
  try { await rt.api(`${TABLE}?workspace_id=eq.${encodeURIComponent(ws)}&batch_id=eq.${encodeURIComponent(batchId)}&item_key=in.${encodeURIComponent(list)}`, {method: 'PATCH', prefer: 'return=minimal', body: {undone_at: new Date().toISOString()}}); }
  catch { /* 기록 표시만 못 함 — 사진은 이미 되돌렸다 */ }
}
// 클라우드 고치기(출처 하나, 여러 번 나눠 부름). 답: {ok, done:[{id, before, after}], failed:[id], error}.
async function cloudWrite(rt, src, items) {
  const done = [], failed = [];
  let error = '';
  for (const part of chunked(items, WRITE_STEP)) {
    try {
      const r = await cloudCall(rt, src, {action: 'photos-meta-write', confirm: true, items: cloudWriteItems(part)});
      for (const d of Array.isArray(r?.done) ? r.done : []) done.push(d);
      const bad = r?.failed && typeof r.failed === 'object' ? r.failed : {};
      for (const o of part) if (!done.some(d => d.id === o.id)) { failed.push(o.id); error ||= cloudWhyText(bad[o.id]); }
    } catch {
      for (const o of part) failed.push(o.id);
      error ||= '서버에 닿지 못했어요';
    }
  }
  return {ok: true, count: done.length, done, failed, error};
}
// 출처별로 나눠 고친다. phone이 없으면(PC) 폰 몫은 못 고친 것으로. 답: {count, failed:[열쇠], phoneError}.
async function writeAll({phone, rt}, items) {
  const parts = splitBySource(items);
  let count = 0, phoneError = '';
  const failed = [];
  if (parts.phone.length) {
    const res = phone?.canMeta?.() ? await phone.metaWrite(parts.phone) : {ok: false, error: 'old'};
    if (!res.ok) { phoneError = writeErrorText(res.error); for (const o of parts.phone) failed.push(`ms:${o.id}`); }
    else { count += res.count ?? (parts.phone.length - res.failed.length); for (const id of res.failed) failed.push(`ms:${id}`); }
  }
  let cloudError = '';
  for (const src of ['onedrive', 'gdrive']) {
    if (!parts[src].length) continue;
    const res = await cloudWrite(rt, src, parts[src]);
    count += res.count;
    cloudError ||= res.error;
    for (const id of res.failed) failed.push(`${src === 'onedrive' ? 'od' : 'gd'}:${id}`);
  }
  return {count, failed, phoneError, cloudError};
}
const doneLine = (res, verb) => doneText({count: res.count, failed: res.failed}, verb) + (res.failed.length && (res.phoneError || res.cloudError) ? ` (${res.phoneError || res.cloudError})` : '');
// 묶음 되돌리기: 앞 값으로 다시 고친다(폰은 같은 허락 창, 클라우드는 또 하나의 새 판). 성공한 것만 되돌린 표시.
export async function undoBatch({phone, rt, batchId, records, onDone}) {
  const items = undoItems(records);
  if (!items.length) return {status: 'ok'};
  const res = await writeAll({phone, rt}, items);
  if (!res.count && res.failed.length) { notify(`되돌리지 못했어요: ${res.phoneError || res.cloudError || '수정하지 못했어요'}`, {error: true}); return {silent: true}; }
  const bad = new Set(res.failed);
  const keyOf = o => (o.src === 'onedrive' ? `od:${o.id}` : o.src === 'gdrive' ? `gd:${o.id}` : `ms:${o.id}`);
  if (batchId) await markUndone(rt, batchId, items.map(keyOf).filter(k => !bad.has(k)));
  onDone?.();
  notify(doneLine(res, '되돌렸어요'), {error: res.failed.length > 0, record: false});
  return {silent: true};
}
async function undoLast() {
  const s = state; if (!s?.last || s.saving) return;
  const {phone, rt, onDone} = s, last = s.last;
  close();
  await undoBatch({phone, rt, batchId: last.batchId, records: last.records, onDone});
}
async function paintLast() {
  const s = state; if (!s) return;
  const last = await lastBatch(s.rt);
  if (s !== state) return;
  s.last = last;
  const el = $('[data-pi-last]');
  if (!last) { el.hidden = true; el.textContent = ''; return; }
  el.hidden = false;
  el.innerHTML = `지난번 수정한 ${last.records.length}장 · <button type="button" class="mini" data-pi-undo>되돌리기</button>`;
}

// S73-146: 날짜·장소 바꿀 값이 없을 때 [저장] = 닫기. 만졌는데 값이 비었으면 안내만. 찾는 말 요청이 걸려 있으면 끝난 뒤, 실패면 닫지 않는다.
async function closeAfterWords(s) {
  const input = dialog.querySelector('[data-pi-word-input]');
  if (input) void finishInput(input); // 칸에 쓰다 만 말도 저장(Enter와 같게)
  const fails = s.wordFails;
  if (s.wordJobs.size) {
    s.saving = true; $('[data-pi-save]').disabled = true;
    while (s.wordJobs.size) await Promise.allSettled([...s.wordJobs]);
    if (s !== state) return false;
    s.saving = false; $('[data-pi-save]').disabled = false;
  }
  return s.wordFails === fails;
}
async function save() {
  const s = state; if (!s || s.saving) return;
  const items = s.plan ? writeItems(s.plan) : [];
  if (!items.length && s.touched && s.rows?.some(r => r.can)) { say(NEED_VALUE); return; }
  if (!await closeAfterWords(s)) return; // 실패 알림은 칩 쪽이 이미 띄웠다(창 위)
  if (!items.length) {
    const saved = s.wordsSaved && !s.words?.many; // 여러 장은 '찾는 말을 n장에 추가했어요'를 이미 띄웠다
    close();
    if (saved) notify('찾는 말을 저장했어요');
    return;
  }
  const hasPhone = items.some(o => !o.src);
  s.saving = true; $('[data-pi-save]').disabled = true; say(hasPhone ? '폰에서 허락을 눌러 주세요…' : '수정하는 중이에요…');
  const res = await writeAll(s, items);
  if (s !== state) return;
  s.saving = false;
  if (!res.count) { say(res.phoneError || res.cloudError || '수정하지 못했어요', true); paint(); return; }
  const batchId = uuid(), plan = s.plan;
  const rows = recordRows(plan, {workspaceId: workspaceOf(s.rt), batchId, failed: res.failed});
  const kept = workspaceOf(s.rt) ? await saveRecords(s.rt, rows) : 'failed';
  const {phone, rt, onDone} = s;
  close();
  onDone?.();
  // 되돌리기: 서버 기록이 있으면 그 묶음, 없으면 이 화면 메모리의 앞 값으로.
  const records = rows;
  notify(doneLine(res) + (kept === 'ok' ? '' : ' · 이번 화면에서만 되돌릴 수 있어요'), {
    label: `사진 정보 수정 ${rows.length}장`, error: res.failed.length > 0, ms: 8000,
    undo: () => undoBatch({phone, rt, batchId: kept === 'ok' ? batchId : '', records, onDone}),
  });
}

// 읽기: 폰(앱 다리)·클라우드(서버, 10장씩). 답: Map(열쇠 → 정보). 폰을 못 읽으면 phoneError.
async function readAll({phone, rt}, list) {
  const info = new Map();
  let phoneError = '';
  const by = {phone: [], onedrive: [], gdrive: []};
  for (const it of list) { const s = sourceOf(it); if (s) by[s.src].push(s); }
  if (by.phone.length && phone?.canMeta?.()) {
    const r = await phone.metaRead(by.phone.map(x => x.id));
    if (r.ok) for (const x of r.items) info.set(`ms:${x.id}`, x);
    else phoneError = r.error === 'none' ? '사진 접근 허용이 없어요' : '사진 정보를 읽지 못했어요';
  }
  for (const src of ['onedrive', 'gdrive']) {
    for (const part of chunked(by[src], READ_STEP)) {
      try {
        const r = await cloudCall(rt, src, {action: 'photos-meta-read', ids: part.map(x => x.id)});
        for (const x of Array.isArray(r?.items) ? r.items : []) { const v = cloudInfo(x); if (v) info.set(`${src === 'onedrive' ? 'od' : 'gd'}:${x.id}`, v); }
      } catch { /* 그 사진들은 '못 찾음'으로 빠진다 */ }
    }
  }
  return {info, phoneError};
}

// trigger: 누른 버튼(닫힌 뒤 초점). items: 고른 사진(화면 항목). phone: phonePhotos(). rt: KPTURuntime. onDone(): 고친 뒤 목록 다시 읽기.
// 고칠 수 있는 출처: 폰(앱 0.4.15+), 원드라이브, 구글 드라이브. 그 밖의 사진만 골랐으면 열지 않는다.
// S73-129: '찾는 말'은 서버 표라 폰 앱이 없어도(PC의 폰 사진도) 연다 — 찍은 날·위치 줄만 '폰 앱에서만'으로 빠진다. onWords(): 찾는 말이 바뀐 뒤(찾기 다시).
export async function openPhotoInfo(trigger, items, {phone, rt = window.KPTURuntime, onDone = null, onWords = null} = {}) {
  const all = (items || []).filter(it => sourceOf(it) || wordTarget(it));
  const canPhone = !!phone?.canMeta?.();
  if (!all.length) { notify('이 사진은 정보를 수정할 수 없어요.'); return; }
  if (all.length > INFO_MAX) notify(`한 번에 ${INFO_MAX}장까지 수정해요. 앞 ${INFO_MAX}장만 열어요.`);
  ensureDialog();
  const list = all.slice(0, INFO_MAX);
  state = {trigger, phone, rt, onDone, onWords, run: ++seq, saving: false, rows: null, plan: null, last: null, words: null,
    touched: false, wordJobs: new Set(), wordFails: 0, wordsSaved: false};
  $('[data-pi-count]').textContent = `${list.length}장`;
  $('[data-pi-cam]').textContent = '';
  $('[data-pi-cloud]').hidden = !list.some(it => it.kind !== 'phone');
  $('[data-pi-rows]').innerHTML = `<tr><td colspan="3">${waitInlineHtml()}</td></tr>`;
  $('[data-pi-h]').value = '0'; $('[data-pi-m]').value = '0'; $('[data-pi-place]').value = '';
  dialog.querySelector('input[name=piHow][value=shift]').checked = true;
  $('[data-pi-save]').disabled = false; say('');
  if (!dialog.open) dialog.showModal();
  if (!layer) layer = window.KPTURouter?.layer?.open('photo-info', {close: o => leaving.byLayer(o, () => { layer = null; })}) || null;
  void paintLast();
  void loadWords(state, list);
  const run = state.run;
  const r = await readAll(state, list.filter(it => sourceOf(it)));
  if (!state || state.run !== run) return;
  state.rows = infoRows(list, r.info, {noPhone: canPhone ? '' : '폰 앱에서만'});
  if (!state.rows.some(x => x.can)) { paint(); say(r.phoneError || (canPhone ? '수정할 수 있는 사진이 없어요' : '찍은 날·위치는 폰 앱에서만 수정해요'), true); return; }
  $('[data-pi-cam]').textContent = cameraLine(state.rows);
  const first = state.rows.find(x => Number.isFinite(x.taken));
  $('[data-pi-date]').value = first ? localValue(first.taken) : '';
  const loc = state.rows.find(x => x.loc)?.loc;
  $('[data-pi-place]').placeholder = loc ? placeText(loc) : '위도, 경도 또는 지도 주소';
  paint();
  if (r.phoneError) say(r.phoneError, true);
}
