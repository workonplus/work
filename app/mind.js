// MIND-TAB · MIND-한장(결정 docs/design/approved/mind-onepage.md, 고른 안 docs/design/prototypes/mind/ '안 1 한 장'): 생활 › 휴식 칸.
// #mindView 안 한 장의 유일한 주인. 따로 뜨는 겹·아래 창은 없고 모두 그 자리에서 펼친다.
// - 묶음 다섯이 한 줄씩(이름 · 요약 · 펼침 표시): 잠깐 멈춤 / 통제할 수 있는 것과 그렇지 않은 것 / 오늘 마음 / 이렇게 말해보기 / 곁에 둘 말.
//   누른 줄만 펼친다(폰·폴드는 한 번에 하나). 오늘 마음은 늘 열려 있어 바로 적고, 머리 줄을 누르면 지난 날이 나온다. PC는 왼쪽 적는 것 · 오른쪽 읽는 말(처음부터 펼침).
// - 묶음 하나 = 얇은 테두리 한 덩어리 + 한 단계 진한 제목 띠 + 밝은 속(mind.css). 채운 단추는 [멈춤]과 적는 칸의 저장뿐.
// - 줄에는 받은 말·답 글이 없다(시각 · 어디서 · 결과만). 펼쳐야 보인다.
// - 적은 것은 모두 추가·수정·삭제한다. 앱이 넣어 둔 예시(오늘 마음·말해보기)도 같고, 지운 것은 되살아나지 않는다(글이 빈 줄이 서버에 남음).
// - 뒤로가기·Esc: 한 겹씩(수정 칸 → 펼친 기록 → 펼친 묶음). 겹 수는 depth() 하나로 세고 라우터 겹(createBackLayer)은 그 수에 맞춘다.
//   일기·알림에서 기록 하나를 열고 오면(openRecord) 묶음과 기록을 한 겹으로 센다 — 뒤로가기 한 번이면 온 화면.
// - 저장: 누르면 화면에 바로, 서버는 뒤에서(mind-data.js), 실패하면 되돌리고 알림 + 쓰던 칸을 다시 연다. 삭제는 알림 [되돌리기](다시 넣기만 하고, 그사이 새로 적었거나 바뀐 줄은 덮지 않고 알린다). 기기 저장 없음.
// - 없는 것: 남에게 보내기, 진단·성격 판정·점수·연속 날짜·목표·이번 달 횟수, 사용법 안내 글, AI. 고른 뒤 평가하는 말도 하지 않는다.
// - 전체 기능 작업공간 전용: 서버가 거절하면(또는 표가 아직 없으면) 아무것도 그리지 않고 홈으로 돌려보낸다. 메뉴·주소는 menu-model.mjs·view-loader.js가 같은 키로 뺀다.
// - 쓰던 글: 적다가 닫은 글은(뒤로가기·다른 화면) 이 화면이 열려 있는 동안 그대로 두었다가 다시 열면 이어 쓴다. 새로고침하면 사라진다(기기에 남기지 않는다).
import {WORDS, AUDIENCES, PLACES, FIRST, HELPED, OTHERS, WHEN, OUT, CATS, MAX, TITLES, READING, labelOf, dayKey, dayText, timeText, remainText, waiting, pauseRow, newPause, controlRow, moodRow, wordsOf, wordLabel, wordValue, phrasesOf, phraseCount, replyPicks, mineCount, keptIds, ownLines, toggle, NOTICE_TEXT} from './mind-model.mjs';
import {LINE_CATS, lineOf, lineKind, lineFrom, linePool, nextLine} from './mind-lines.mjs';
import {readMind, addRow, editRow, dropRow, unhideRow, mindExists, saveMood, addMood, dropMood, readRemind, saveRemind} from './mind-data.js';
import {createBackLayer} from './select-mode.js';
import {chevHtml} from './fold-chevron.mjs';
import {notify} from './small-notice.js';
import {saveLook, saveAttrs, paintSave} from './save-guard.mjs';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const uid = () => crypto.randomUUID();
const wideMedia = window.matchMedia('(min-width:1100px)');
const base = () => (wideMedia.matches ? [...READING] : []);
const EMPTY = () => ({pauses: [], controls: [], moods: [], texts: []});
// open 펼친 묶음 · past 지난 날 · form 펼친 기록·적는 칸 하나({k, id, d, under, joined}) · words 예시 수정 중({id, v, text}) · drafts 쓰던 글('종류:id' → 칸들)
const S = {rt: null, box: null, state: 'idle', d: EMPTY(), open: base(), past: false, form: null, words: null, more: new Set(), cat: CATS[0][0], line: null,
  mood: {words: [], line: '', dirty: false}, moodBusy: 0, drafts: new Map(), html: new Map(), backs: [], loading: null, remind: false, scope: ''};
const now = () => new Date();
const scopeNow = () => { const c = (S.rt || window.KPTURuntime)?.context?.read?.() || {}; return `${c.user?.id || ''}:${c.workspace?.id || ''}`; };
const fail = error => { console.error('mind', error?.name || 'Error'); notify('저장하지 못했어요', {error: true}); };
const todayMood = () => S.d.moods.find(m => m.day === dayKey(now()));
function fillMood() { const m = todayMood(); S.mood = {words: m ? [...m.words] : [], line: m?.line || '', dirty: false}; }

// ── 저장 중 표시 ── 서버에 쓰는 길은 모두 saving()을 지난다(화면에 먼저 그린 때부터 서버 답을 화면에 맞추거나 되돌린 때까지).
// 다시 읽기(load)가 이것을 보고, 읽는 사이 시작됐거나 가는 중인 저장을 옛 답으로 덮지 않는다. run 안에서 load를 부르지 않는다(서로 기다리게 된다).
const saves = new Set();
let saveCount = 0;
function saving(run) {
  const one = {scope: scopeNow(), done: null};
  saveCount++; saves.add(one);
  const out = (async () => { try { return await run(); } finally { saves.delete(one); } })();
  one.done = out.catch(() => {});
  return out;
}
const savesNow = () => [...saves].filter(one => one.scope === scopeNow()).map(one => one.done);

// ── 읽기 ──
const READ_TRIES = 3; // 저장과 겹쳐 버린 답은 이만큼까지만 다시 읽는다. 그래도 겹치면 화면에 있는 것(저장한 것이 다 들어 있음)을 그대로 둔다.
// 돌려줌: 'ready' | 'missing'(표가 아직 없거나 서버가 거절) | 'failed'
async function load({fresh = false} = {}) {
  if (S.loading) return S.loading;
  if (S.state === 'ready' && !fresh) return 'ready';
  S.loading = (async () => {
    try {
      let got, remind, scope, count, tries = 0;
      // 읽는 사이 사람·작업공간이 바뀌었으면 그 답은 버리고 지금 사람 것을 다시 읽는다.
      // 화면에 이미 그린 것이 있으면 가는 중인 저장이 끝난 뒤 읽고, 읽는 사이 저장이 시작됐으면 그 답도 버린다(더한 줄이 사라지거나 지운 줄이 되살아나지 않게).
      do {
        if (S.state === 'ready') { if (tries++ === READ_TRIES) return 'ready'; await Promise.all(savesNow()); }
        S.scope = scope = scopeNow(); count = saveCount;
        if (S.state === 'ready' && savesNow().length) continue;
        try { [got, remind] = await Promise.all([readMind(S.rt || window.KPTURuntime), readRemind(S.rt || window.KPTURuntime)]); }
        catch (error) { if (scope === scopeNow()) throw error; }
      } while (scope !== scopeNow() || (S.state === 'ready' && (count !== saveCount || savesNow().length)));
      S.remind = remind === true;
      if (!got) { S.state = 'missing'; window.__KPTU_MIND_MISSING__ = true; return 'missing'; }
      S.d = got; S.state = 'ready'; window.__KPTU_MIND_MISSING__ = false;
      if (!S.mood.dirty) fillMood();
      return 'ready';
    } catch (error) { console.error('mind read', error?.name || 'Error'); if (S.state !== 'ready') S.state = 'failed'; return S.state; }
    finally { S.loading = null; }
  })();
  return S.loading;
}

// ── 펼친 것 ── form.k → 그 칸이 놓이는 묶음, 원본 줄, 처음 값
const SEC_OF = {pause: 'pause', review: 'pause', control: 'done', mood: 'mood', phrase: 'practice', own: 'lines'};
const phraseAt = id => { const [tag, key] = String(id).split('/'); return phrasesOf(tag, S.d.texts).find(p => phraseId(tag, p) === id) || (key === 'new' ? {text: '', slot: null, id: ''} : null); };
const phraseId = (tag, p) => `${tag}/${p.slot == null ? p.id : p.slot}`;
const rowOf = (k, id) => !id ? {} : k === 'mood' ? S.d.moods.find(m => m.day === id) : k === 'control' ? S.d.controls.find(x => x.id === id) : k === 'own' ? S.d.texts.find(t => t.id === id) : k === 'phrase' ? phraseAt(id) : S.d.pauses.find(x => x.id === id);
function freshOf(k, id) {
  const r = rowOf(k, id) || {};
  if (k === 'pause') return id ? {said: r.said, fact: r.fact, took: r.took, other: r.other, unfair: r.unfair, reply: r.reply, when: '', place: r.place || '', first: [...(r.first || [])]} : newPause();
  if (k === 'control') return {what: r.what === '—' ? '' : r.what || '', did: [...(r.did || [])], add: '', next: r.next || '', outside: r.outside || ''};
  if (k === 'mood') return {words: [...(r.words || [])], line: r.line || ''};
  if (k === 'own') return {text: r.body || '', source: r.source || ''};
  if (k === 'phrase') return {text: r.text || ''};
  return {edit: false, text: ''};
}
const keyOf = (k, id) => `${k}:${id}`;
const isForm = (k, id) => S.form?.k === k && S.form.id === id;
const draftOf = (k, id) => { const key = keyOf(k, id); if (!S.drafts.has(key)) S.drafts.set(key, freshOf(k, id)); return S.drafts.get(key); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// 고친 것이 없는 초안은 남기지 않는다(그사이 원본이 바뀌면 옛 글이 되살아나지 않게).
function dropClean(f) {
  if (f.k === 'review') { const p = rowOf('review', f.id); f.d.edit = false; if (!f.d.text || f.d.text === (p?.final || p?.reply)) S.drafts.delete(keyOf(f.k, f.id)); return; }
  const key = keyOf(f.k, f.id); if (same({...f.d, det: 0}, {...freshOf(f.k, f.id), det: 0})) S.drafts.delete(key);
}
function leaveForm() { for (let f = S.form; f; f = f.under) dropClean(f); S.form = null; S.words = null; }
function openSec(k) { if (k !== 'mood' && !S.open.includes(k)) S.open = wideMedia.matches ? [...S.open, k] : [k]; }
function openForm(k, id = '', {under = null, joined = false} = {}) {
  if (!under) leaveForm(); else S.words = null;
  openSec(SEC_OF[k]); if (k === 'mood') S.past = true;
  S.form = {k, id, d: draftOf(k, id), under, joined};
}
const depth = () => { const f = S.form; return S.open.filter(k => !base().includes(k)).length + (S.past ? 1 : 0) + (S.words ? 1 : 0) + (f ? (f.joined ? 0 : 1) + (f.under ? 1 : 0) + (f.k === 'review' && f.d.edit ? 1 : 0) : 0); };
// 맨 위 겹 하나를 닫는다. 적던 글은 초안으로 남는다.
function closeTop() {
  const f = S.form;
  if (S.words) { S.words = null; return; }
  if (f?.k === 'review' && f.d.edit) { f.d.edit = false; return; }
  if (f?.under) { dropClean(f); S.form = f.under; return; }
  if (f) { leaveForm(); if (!f.joined) return; if (f.k !== 'mood') { S.open = S.open.filter(k => k !== SEC_OF[f.k]); return; } }
  if (S.past) { S.past = false; return; }
  const at = S.open.findLastIndex(k => !base().includes(k));
  if (at >= 0) S.open = S.open.filter((_, i) => i !== at);
}
// 라우터 겹 수를 펼친 겹 수에 맞춘다(묶음을 바꿔 펼쳐도 수가 같으면 기록을 건드리지 않는다).
function syncBacks() {
  const want = depth();
  while (S.backs.length > want) S.backs.pop().close();
  while (S.backs.length < want) {
    const layer = createBackLayer(`mind-${S.backs.length + 1}`, {onBack: () => { const at = S.backs.indexOf(layer); if (at < 0) return; S.backs.length = at; while (depth() > at) closeTop(); render(); }});
    S.backs.push(layer); layer.open();
  }
}
// 새로고침 제자리(라우터 setPlace): 펼친 묶음과 '지난 날'을 주소(ms)에 적고, 들어올 때 읽어 그대로 펼친다. 적던 칸·펼친 기록은 남기지 않는다.
const writePlace = () => window.KPTURouter?.setPlace?.('mind', {ms: [...S.open.filter(k => !base().includes(k)), ...(S.past ? ['past'] : [])].join('.') || null});
function readPlace() {
  if (depth()) return;
  const at = String(window.KPTURouter?.place?.('mind')?.ms || '').split('.');
  for (const k of at) if (Object.hasOwn(NAME, k)) openSec(k);
  if (at.includes('past')) S.past = true;
}
function reset() { leaveForm(); S.open = base(); S.past = false; S.more.clear(); }
// 다른 화면으로 떠남: 라우터는 떠난 화면의 겹을 이미 잊었다.
function leaveView() { reset(); S.backs.splice(0).forEach(layer => layer.close({fromBack: true})); }

// ── 조각 ──
const chip = (act, key, label, on) => `<button type="button" class="ds-chip" data-mind="${act}" data-v="${esc(key)}" aria-pressed="${!!on}">${esc(label)}</button>`;
const text = (act, v, label, {cls = '', off = false, name = '', attrs = ''} = {}) => `<button type="button" class="row-act mind-act${cls ? ' ' + cls : ''}" data-mind="${act}" data-v="${esc(v)}"${name ? ` aria-label="${esc(name)}"` : ''}${off ? ' disabled' : ''}${attrs}>${label}</button>`;
const chips = (label, list, cls = '') => `<div class="mind-chips${cls}" role="group" aria-label="${label}">${list}</div>`;
const area = (id, bind, value, max, {rows = 2, label = ''} = {}) => `<textarea class="mind-ta" data-autogrow="8" id="${id}" rows="${rows}" maxlength="${max}" data-mind-bind="${bind}"${label ? ` aria-label="${label}"` : ''}>${esc(value)}</textarea>`;
const input = (id, bind, value, max, {label = '', hint = ''} = {}) => `<input class="mind-in" type="text" id="${id}" maxlength="${max}" data-mind-bind="${bind}" value="${esc(value)}"${label ? ` aria-label="${label}"` : ''}${hint ? ` placeholder="${hint}"` : ''} enterkeyhint="done" autocomplete="off">`;
const lab = (id, label) => `<label class="mind-lb" for="${id}">${label}</label>`;
const seg = (act, list, cur, label) => `<span class="ds-seg ds-seg-sm" role="group" aria-label="${label}">${list.map(([k, l]) => `<button type="button" class="ds-seg-btn" data-mind="${act}" data-v="${k}" aria-pressed="${cur === k}">${l}</button>`).join('')}</span>`;
const quote = t => `<div class="mind-quote">${esc(t) || '—'}</div>`;
const rowHead = (act, v, extra = '') => `role="button" tabindex="0" data-mind="${act}" data-v="${esc(v)}"${extra}`;
const more = (key, list, row, keep, n) => { const all = S.more.has(key) || list.length <= n + 1 || list.findIndex(x => keep(x)) >= n; return (all ? list : list.slice(0, n)).map(row).join('') + (all ? '' : `<div class="mind-row" ${rowHead('more', key)}><span class="mind-meta">${list.length - n}개 더</span></div>`); };
// 적는 칸 아래 줄: 공용 창 아래 버튼 줄(.save-row — 삭제는 왼쪽 빨간 글자, 취소 글자, 저장만 채움)
const canSave = f => { const d = f.d, on = v => !!String(v || '').trim(); return f.k === 'pause' ? on(d.said) || on(d.reply) : f.k === 'control' ? on(d.what) || on(d.add) || d.did.length > 0 || on(d.next) || on(d.outside) : f.k === 'mood' ? d.words.length > 0 || on(d.line) : on(d.text); };
const foot = (f, {label = '저장', del = '', lead = ''} = {}) => `<div class="save-row mind-save">${del}${lead}<button type="button" class="secondary" data-mind="cancel">취소</button><button type="button" class="primary" data-mind="save"${canSave(f) ? '' : ' disabled'}>${label}</button></div>`;
const delBtn = (act, v) => `<button type="button" class="danger" data-mind="${act}" data-v="${esc(v)}">삭제</button>`;

// ── 잠깐 멈춤 ──
const pauseHead = p => `${dayText(dayKey(new Date(p.created_at)), now())} ${timeText(p.created_at)}${p.place ? ' · ' + labelOf(PLACES, p.place) : ''}`;
function pauseForm(f) {
  const d = f.d, old = f.id ? rowOf('pause', f.id) : null, open = d.det ?? !!(d.fact || d.took || d.other || d.unfair);
  return `${lab('mindSaid', '받은 말')}${area('mindSaid', 'said', d.said, MAX.said)}
    <div class="mind-line">${text('paste', '', '붙여넣기')}${chips('어디서', PLACES.map(([k, l]) => chip('p-place', k, l, d.place === k)).join(''), ' mind-one mind-end')}</div>
    <div class="mind-line"><span class="mind-meta">먼저</span>${chips('먼저', FIRST.map(([k, l]) => chip('p-first', k, l, d.first.includes(k))).join(''), ' mind-one')}</div>
    <details class="mind-det" data-mind-det${open ? ' open' : ''}><summary>나눠 보기${chevHtml()}</summary>
      ${lab('mindFact', '실제로 한 말')}${input('mindFact', 'fact', d.fact, MAX.box)}
      ${lab('mindTook', '내가 받아들인 뜻')}${input('mindTook', 'took', d.took, MAX.box)}
      ${lab('mindOther', '다른 뜻일 수도')}${input('mindOther', 'other', d.other, MAX.box)}
      ${chips('다른 뜻일 수도', OTHERS.map(t => chip('p-other', t, t, d.other === t)).join('') + chip('p-unfair', '', '정말 부당한 말일 수도', d.unfair))}
      ${d.unfair ? `<div class="mind-list">${replyPicks(S.d.texts).map((p, i) => `<div class="mind-row" ${rowHead('p-line', i)}><span class="mind-tx">${esc(p.text)}</span><span class="mind-meta">답에 넣기</span></div>`).join('')}</div>` : ''}
    </details>
    ${lab('mindReply', '지금 하고 싶은 답')}${area('mindReply', 'reply', d.reply, MAX.reply)}
    ${foot(f, {label: f.id ? '저장' : '넣어 두기', lead: old?.outcome ? '' : `<span class="mind-when"><span class="mind-meta">다시 보기</span>${seg('p-when', WHEN, d.when, '다시 보기')}</span>`})}`;
}
function reviewBox(p, f) {
  const facts = [['실제로 한 말', p.fact], ['받아들인 뜻', p.took], ['다른 뜻일 수도', p.other], ['표시', p.unfair ? '정말 부당한 말일 수도' : '']].filter(r => r[1]);
  const out = seg('r-out', Object.entries(OUT), f.d.edit ? 'edit' : p.outcome || '', '답');
  return `<span class="mind-lb">받은 말</span>${quote(p.said)}${facts.length ? `<dl class="mind-kv">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
    <span class="mind-lb">그때 하고 싶던 답</span>${quote(p.reply)}
    <div class="mind-line mind-gap">${out}</div>
    ${f.d.edit ? `${lab('mindEdit', '수정한 답')}${area('mindEdit', 'text', f.d.text, MAX.reply)}${foot(f)}`
      : `${p.outcome === 'edit' ? `<div class="mind-gap">${quote(p.final)}</div>` : ''}
    ${p.outcome ? `<span class="mind-lb">도움이 된 것</span>${chips('도움이 된 것', HELPED.map(([k, l]) => chip('r-help', k, l, (p.helped || []).includes(k))).join(''))}` : ''}
    <div class="mind-line">${p.outcome && p.outcome !== 'drop' ? text('copy', p.id, '복사') : ''}${text('p-edit', p.id, '수정')}<span class="mind-sp"></span>${text('p-del', p.id, '삭제', {cls: 'mind-del'})}</div>`}`;
}
function pauseBody() {
  const list = [...waiting(S.d.pauses), ...S.d.pauses.filter(p => p.outcome)], f = S.form;
  const row = p => {
    if (isForm('pause', p.id)) return `<div class="mind-form">${pauseForm(f)}</div>`;
    const on = isForm('review', p.id);
    return `<div class="mind-row" data-mind-rec="${p.id}" ${rowHead('review', p.id, ` aria-expanded="${on}"`)}>${p.outcome ? '' : '<span class="mind-dot" aria-hidden="true"></span>'}<span class="mind-tx">${esc(pauseHead(p))}</span><span class="mind-meta">${p.outcome ? OUT[p.outcome] : esc(remainText(p.review_at, now()))}</span></div>${on ? `<div class="mind-form mind-in-row">${reviewBox(p, f)}</div>` : ''}`;
  };
  return `${isForm('pause', '') ? `<div class="mind-form">${pauseForm(f)}</div>` : ''}<div class="mind-list">${more('pause', list, row, p => S.form?.id === p.id, 5)}</div>
    <div class="mind-line mind-last">${text('remind', '', S.remind ? '다시 볼 때 알림 끄기' : '다시 볼 때 알림 켜기', {cls: 'mind-quiet'})}</div>`;
}
// ── 통제할 수 있는 것과 그렇지 않은 것 ──
function controlForm(f) {
  const d = f.d;
  return `${lab('mindWhat', '일')}${input('mindWhat', 'what', d.what, MAX.what)}
    ${lab('mindDid', '통제할 수 있는 것 · 내가 한 것')}${d.did.map((t, i) => `<div class="mind-line mind-did"><span class="mind-tx">${esc(t)}</span><button type="button" class="icon-btn" data-mind="c-did-del" data-v="${i}" aria-label="삭제: ${esc(t)}">✕</button></div>`).join('')}
    <div class="mind-line">${input('mindDid', 'add', d.add, MAX.did)}${text('c-did-add', '', '추가')}</div>
    ${lab('mindNext', '다음에 할 작은 것 하나')}${input('mindNext', 'next', d.next, MAX.next)}
    ${lab('mindOut', '그렇지 않은 것')}${area('mindOut', 'outside', d.outside, MAX.outside)}
    ${foot(f, {del: f.id ? delBtn('c-del', f.id) : ''})}`;
}
function doneBody() {
  const f = S.form, list = S.d.controls;
  const row = c => isForm('control', c.id) ? `<div class="mind-form">${controlForm(f)}</div>`
    : `<div class="mind-row mind-ctrl" data-mind-rec="${c.id}" ${rowHead('c-edit', c.id, ` aria-label="수정: ${esc(c.what === '—' ? dayText(c.day, now()) : c.what)}"`)}><div class="mind-meta">${esc(dayText(c.day, now()))}${c.what && c.what !== '—' ? ' · ' + esc(c.what) : ''}</div><div class="mind-two"><div>${(c.did || []).map(esc).join('<br>') || '—'}${c.next ? `<div><span class="mind-meta">다음</span> ${esc(c.next)}</div>` : ''}</div><div class="mind-dim">${esc(c.outside) || '—'}</div></div></div>`;
  return `${isForm('control', '') ? `<div class="mind-form">${controlForm(f)}</div>` : `<div class="mind-line mind-first">${text('c-new', '', '＋ 일 적기')}</div>`}
    ${list.length ? `${list[0].id === f?.id ? '' : '<div class="mind-two mind-meta mind-cols"><span>통제할 수 있는 것</span><span>그렇지 않은 것</span></div>'}<div class="mind-list">${more('done', list, row, c => f?.id === c.id, 4)}</div>` : ''}`;
}
// ── 오늘 마음 ──
const moodChips = (act, words) => wordsOf(S.d.texts, words).map(w => chip(act, w.v, w.label, words.includes(w.v))).join('');
function wordsBody() {
  const list = wordsOf(S.d.texts), w = S.words;
  return `<div class="mind-chips">${list.map(x => `<span class="mind-wd"><button type="button" class="ds-chip" data-mind="w-edit" data-v="${esc(x.v)}" aria-pressed="${w.v === x.v}" aria-label="수정: ${esc(x.label)}">${esc(x.label)}</button><button type="button" class="icon-btn" data-mind="w-del" data-v="${esc(x.v)}" aria-label="삭제: ${esc(x.label)}">✕</button></span>`).join('')}</div>
    <div class="mind-line">${w.v || list.length < MAX.words ? input('mindWord', 'word', w.text, MAX.word, {label: '예시', hint: w.v ? '수정할 예시' : '새 예시'}) + text('w-save', '', w.v ? '저장' : '추가') : ''}<span class="mind-sp"></span>${text('words', '', '완료', {cls: 'mind-quiet'})}</div>`;
}
// SAVE1: 오늘 마음 [저장] 상태(쓴 것과 저장된 오늘 줄을 견준다).
function moodLook() {
  const m = todayMood(), row = moodRow(S.mood.words, S.mood.line, now()), key = x => JSON.stringify([[...x.words || []].sort(), x.line || '']);
  const same = !!m && !!row && key(m) === key(row);
  return saveLook({changed: !!row && !same, busy: S.moodBusy > 0, saved: same});
}
function moodBody() {
  const m = S.mood, f = S.form, past = S.d.moods.filter(x => x.day !== dayKey(now()));
  const row = x => isForm('mood', x.day) ? `<div class="mind-form"><span class="mind-meta">${esc(dayText(x.day, now()))}</span>${chips('마음 예시', moodChips('md-w', f.d.words))}${input('mindLine', 'line', f.d.line, MAX.line, {label: '한 줄', hint: '한 줄'})}${foot(f, {del: delBtn('md-del', x.day)})}</div>`
    : `<div class="mind-row mind-day" data-mind-rec="${esc(x.day)}" ${rowHead('md-open', x.day)}><span class="mind-meta">${esc(dayText(x.day, now()))}</span><span class="mind-tx">${esc((x.words || []).map(wordLabel).join(' · '))}${x.line ? `<span class="mind-meta">${x.words?.length ? ' — ' : ''}${esc(x.line)}</span>` : ''}</span></div>`;
  return `${S.words ? wordsBody() : `${chips('오늘 마음', moodChips('mood-w', m.words) + `<button type="button" class="ds-chip mind-wedit" data-mind="words" data-v="">예시 수정</button>`)}
    <div class="mind-line">${input('mindMood', 'mood', m.line, MAX.line, {label: '한 줄', hint: '한 줄'})}${text('mood-save', '', '저장', {attrs: saveAttrs(moodLook())})}${todayMood() ? text('mood-del', '', '삭제', {cls: 'mind-del'}) : ''}</div>`}
    ${S.past ? `<div class="mind-list mind-past">${past.length ? more('mood', past, row, x => f?.id === x.day, 5) : emptyHtml('지난 날 없음')}</div>` : ''}`;
}
// ── 이렇게 말해보기 ──
function practiceBody() {
  const f = S.form, list = phrasesOf(S.cat, S.d.texts), form = () => `<div class="mind-form">${area('mindPhrase', 'text', f.d.text, MAX.phrase, {label: '문장'})}${foot(f, {del: f.id.endsWith('/new') ? '' : delBtn('pr-del', f.id)})}</div>`;
  const row = p => { const id = phraseId(S.cat, p); return isForm('phrase', id) ? form() : `<div class="mind-row"><span class="mind-tx" ${rowHead('pr-edit', id)}>${esc(p.text)}${p.mine && p.who ? ' <span class="mind-meta">내 말</span>' : ''}</span><span class="row-acts">${text('pr-copy', id, '복사', {cls: 'mind-quiet'})}</span></div>`; };
  const fresh = `${S.cat}/new`;
  return `${chips('갈래', CATS.map(([k, l]) => chip('pr-cat', k, l, k === S.cat)).join(''), ' mind-one')}
    <div class="mind-list">${list.filter(p => !p.who).map(row).join('')}${isForm('phrase', fresh) ? form() : `<div class="mind-row" ${rowHead('pr-edit', fresh)}><span class="mind-meta">＋ 내 문장</span></div>`}
    ${AUDIENCES.map(([who, label]) => { const some = list.filter(p => p.who === who); return some.length ? `<div class="mind-sub">${label}</div>${some.map(row).join('')}` : ''; }).join('')}</div>`;
}
// ── 곁에 둘 말 ──
function linesBody() {
  const f = S.form, L = (S.line ||= firstLine()), kept = keptIds(S.d.texts), own = ownLines(S.d.texts), n = kept.length + own.length;
  const form = () => `<div class="mind-form">${lab('mindOwnText', '구절')}${area('mindOwnText', 'text', f.d.text, MAX.own)}${lab('mindOwnSrc', '누구 · 어디서')}${input('mindOwnSrc', 'source', f.d.source, MAX.source)}${foot(f, {del: f.id ? delBtn('ln-own-del', f.id) : ''})}</div>`;
  let h = `<div class="mind-line mind-first">${seg('ln-view', [['one', '보기'], ['kept', `담은 말 ${n}`]], L.view, '보기')}<span class="mind-sp"></span>${text('ln-own', '', '＋ 내 구절')}</div>${isForm('own', '') ? form() : ''}`;
  if (L.view === 'one') {
    const l = lineOf(L.cur), on = kept.includes(L.cur);
    h += chips('갈래', LINE_CATS.map(c => chip('ln-cat', c, c, c === L.cat)).join(''), ' mind-one');
    if (l) h += `<p class="mind-say">${esc(l.text)}</p><div class="mind-line mind-from"><span class="mind-meta">${lineFrom(l) ? `<span class="mind-src">${esc(lineFrom(l))}</span> · ` : ''}<span class="mind-kind">${esc(lineKind(l))}</span></span><span class="mind-sp"></span><button type="button" class="row-act mind-act" data-mind="ln-keep" data-v="" aria-pressed="${on}">${on ? '담음 ✓' : '담기'}</button>${text('ln-next', '', '다른 말')}</div>`;
    return h;
  }
  if (!n) return h + (isForm('own', '') ? '' : emptyHtml('아직 담은 말이 없어요.'));
  const gone = id => `<button type="button" class="icon-btn" data-mind="ln-unkeep" data-v="${id}" aria-label="담은 말에서 빼기">✕</button>`;
  return h + `<div class="mind-list">${own.map(m => isForm('own', m.id) ? form() : `<div class="mind-row" ${rowHead('ln-own-edit', m.id)}><span class="mind-tx">${esc(m.body)}<span class="mind-b">내 구절${m.source ? ' · ' + esc(m.source) : ''}</span></span></div>`).join('')}
    ${kept.map(id => { const l = lineOf(id); return l ? `<div class="mind-row"><span class="mind-tx">${esc(l.text)}<span class="mind-b">${esc([lineFrom(l), lineKind(l)].filter(Boolean).join(' · '))}</span></span>${gone(id)}</div>` : ''; }).join('')}</div>`;
}
const firstLine = () => { const first = nextLine('전체'); return {view: 'one', cat: '전체', seen: first.seen, cur: first.id}; };

// ── 한 장 ──
const SUM = {
  pause: () => { const w = waiting(S.d.pauses); return w.length ? `다시 볼 글 ${w.length}개 · ${remainText(w.map(p => p.review_at).sort((a, b) => new Date(a) - new Date(b))[0], now())}` : S.d.pauses.length ? `적은 것 ${S.d.pauses.length}개` : '아직 없음'; },
  done: () => S.d.controls.length ? `적은 일 ${S.d.controls.length}개` : '아직 없음',
  mood: () => { const m = todayMood(); return m ? (m.words || []).map(wordLabel).join(' · ') || m.line : '아직 안 적음'; },
  practice: () => { const n = mineCount(S.d.texts); return `문장 ${phraseCount(S.d.texts)}개${n ? ` · 내 말 ${n}개` : ''}`; },
  lines: () => { const n = keptIds(S.d.texts).length + ownLines(S.d.texts).length; return `글감 ${linePool('전체').length}개${n ? ` · 담은 말 ${n}개` : ''}`; },
};
const BODY = {pause: pauseBody, done: doneBody, mood: moodBody, practice: practiceBody, lines: linesBody};
const NAME = {...Object.fromEntries(Object.entries(TITLES).map(([k, t]) => [k, esc(t)])), done: '<span class="mind-nb">통제할 수 있는 것과</span> <span class="mind-nb">그렇지 않은 것</span>'};
function secHtml(k) {
  const mood = k === 'mood', on = mood ? S.past : S.open.includes(k);
  return `<div class="mind-band"><h3 class="mind-h"><button type="button" class="row-act mind-head" data-mind="${mood ? 'past' : 'sec'}" data-v="${k}" aria-expanded="${on}"><span class="mind-t">${NAME[k]}</span><span class="mind-s">${esc(SUM[k]())}</span>${mood ? '<span class="mind-s mind-s-fix">지난 날</span>' : ''}${chevHtml()}</button></h3>${k === 'pause' ? `<span class="head-btns"><button type="button" class="primary" data-mind="open-pause">멈춤</button></span>` : ''}</div>${mood || on ? `<div class="mind-body">${BODY[k]()}</div>` : ''}`;
}
const frame = () => { const sec = k => `<section class="mind-sec" data-mind-sec="${k}" aria-label="${esc(TITLES[k])}"></section>`; return `<div class="mind mind-page"><div class="mind-col">${Object.keys(TITLES).filter(k => !READING.includes(k)).map(sec).join('')}</div><div class="mind-col">${READING.map(sec).join('')}</div></div>`; };
// 다시 그려도 초점·글 자리·옆으로 민 자리가 그대로. 바뀐 묶음만 갈아 끼운다(적는 중인 다른 칸은 건드리지 않는다).
function paintSec(el, k) {
  const next = secHtml(k);
  if (S.html.get(k) === next && el.childElementCount) return;
  const ae = el.contains(document.activeElement) ? document.activeElement : null, typing = ae?.matches('input,textarea') ? [ae.selectionStart, ae.selectionEnd] : null;
  const at = ae?.id ? `#${ae.id}` : ae?.dataset?.mind ? `[data-mind="${CSS.escape(ae.dataset.mind)}"][data-v="${CSS.escape(ae.dataset.v || '')}"]` : '';
  const slid = [...el.querySelectorAll('.mind-one')].map(x => [x.getAttribute('aria-label'), x.scrollLeft]);
  el.innerHTML = next; S.html.set(k, next);
  for (const [name, x] of slid) { const row = [...el.querySelectorAll('.mind-one')].find(r => r.getAttribute('aria-label') === name); if (row) row.scrollLeft = x; }
  if (!at) return;
  const again = el.querySelector(at) || (ae?.dataset?.mind ? el.querySelector('.mind-head') : null);
  again?.focus({preventScroll: true});
  if (typing && again) try { again.setSelectionRange(...typing); } catch { /* 글 칸이 아님 */ }
}
function render() {
  const box = S.box;
  if (!box) return;
  if (S.state !== 'ready') {
    S.html.clear();
    if (S.state === 'failed') box.innerHTML = `<div class="mind">${failHtml({retry: 'data-mind="retry"'})}</div>`;
    else if (S.state === 'missing') box.replaceChildren();
    else box.innerHTML = `<div class="mind">${waitHtml({rows: 5})}</div>`;
    return;
  }
  // 펼친 기록이 그사이 없어졌으면(지움·다른 기기) 그 칸을 닫는다.
  for (let f = S.form; f; f = f.under) if (f.id && !rowOf(f.k, f.id)) { S.form = f.under && rowOf(f.under.k, f.under.id) ? f.under : null; break; }
  if (!box.querySelector('.mind-page')) { S.html.clear(); box.innerHTML = frame(); }
  for (const el of box.querySelectorAll('[data-mind-sec]')) paintSec(el, el.dataset.mindSec);
  if (window.KPTURouter?.current === 'mind') { syncBacks(); writePlace(); }
}
const synced = k => S.html.set(k, secHtml(k)); // 글 칸에 친 것은 화면이 이미 맞다 — 다음 그리기가 그 칸을 갈지 않게 적어 둔다
// 누른 줄이 화면에서 제자리에 있게(위 묶음이 접혀도 밀려 올라가지 않는다).
function steady(k, change) {
  const top = () => S.box?.querySelector(`[data-mind-sec="${k}"]`)?.getBoundingClientRect().top ?? 0, before = top();
  change(); render();
  const moved = top() - before;
  if (Math.abs(moved) >= 1) window.scrollBy({top: moved, behavior: 'instant'});
}
const focusOn = id => { const el = document.getElementById(id); if (!el) return; el.focus({preventScroll: true}); el.scrollIntoView({block: 'nearest', behavior: 'instant'}); };

// ── 저장(화면에 바로 + 서버 뒤 + 실패하면 되돌림) ──
function commit(apply, server, revert) {
  return saving(async () => {
    const scope = scopeNow();
    apply(); render();
    try { const got = await server(); if (scope === scopeNow()) render(); return got ?? true; }
    catch (error) { if (scope === scopeNow()) { revert(); render(); } fail(error); return false; }
  });
}
const list = name => S.d[name];
const swap = (name, id, row) => { S.d[name] = list(name).map(x => x.id === id ? row : x); };
function addTo(name, row, said = '') {
  return commit(() => { S.d[name] = [row, ...list(name)]; }, async () => { const got = await addRow(name, row, S.rt); swap(name, row.id, got); if (said) notify(said); return got; }, () => { S.d[name] = list(name).filter(x => x.id !== row.id); });
}
function patch(name, id, change, said = '') {
  const old = list(name).find(x => x.id === id);
  if (!old) return Promise.resolve(false);
  return commit(() => swap(name, id, {...old, ...change}), async () => { const got = await editRow(name, id, change, S.rt); swap(name, id, got); if (said) notify(said); return got; }, () => swap(name, id, old));
}
// ── 되돌리기: 지운 것을 다시 넣기만 한다. 그사이 새로 적었거나 다른 기기에서 바뀐 줄은 덮지도 지우지도 않고 알린다. ──
const kept = message => ({status: 'failed', message});
// 다른 기기에서 먼저 바뀜: 서버 것을 다시 읽어 보이고, 공용 알림이 '다른 곳에서 바뀌어 되돌리지 않았어요'라고 말한다.
async function changedElsewhere() { await load({fresh: true}); render(); return {status: 'conflict'}; }
// 같은 예시가 이미 있으면(지운 뒤 새로 더함, 다른 기기 포함) 되돌리지 않는다 — 같은 예시가 둘이 되지 않게.
const hasWord = body => { const v = wordValue(body); return wordsOf(S.d.texts).some(w => w.v === v); };
async function wordTaken(body) { if (hasWord(body)) return true; await load({fresh: true}); render(); return hasWord(body); }
const WORD_TAKEN = '이미 있는 예시예요';
// 줄 삭제: 바로 지우고, 알림 [되돌리기]는 같은 줄을 다시 넣는다(같은 id로 넣기만).
function removeRow(name, id, said = '삭제했어요') {
  const at = list(name).findIndex(x => x.id === id), old = list(name)[at];
  if (!old) return Promise.resolve(false);
  const back = () => { const next = list(name).filter(x => x.id !== id); next.splice(Math.min(at, next.length), 0, old); S.d[name] = next; };
  const undo = async () => {
    if (old.kind === 'word' && await wordTaken(old.body)) return kept(WORD_TAKEN);
    if (old.kind === 'line' && keptIds(S.d.texts).includes(old.line_id)) return kept('이미 담은 말이에요');
    const {workspace_id, ...row} = old;
    try {
      await saving(async () => {
        back(); render();
        try { await addRow(name, row, S.rt); }
        catch (error) { S.d[name] = list(name).filter(x => x.id !== id); render(); throw error; }
      });
    } catch (error) { if (mindExists(error)) return changedElsewhere(); throw error; }
  };
  return commit(() => { S.d[name] = list(name).filter(x => x.id !== id); }, async () => { await dropRow(name, id, S.rt); notify(said, {deleted: true, label: said, undo}); }, back);
}

// 앱이 넣어 둔 예시(오늘 마음·말해보기) 지우기: 그 자리에 글이 빈 줄을 남긴다(다른 기기·다음 판에서도 되살아나지 않게). [되돌리기] = 그 줄이 아직 비어 있을 때만 전대로.
async function hideBuiltin(kind, tag, slot) {
  const old = S.d.texts.find(t => t.kind === kind && (t.tag || null) === tag && t.slot === slot);
  const ok = old ? await patch('texts', old.id, {body: null}) : await addTo('texts', {id: uid(), kind, ...(tag ? {tag} : {}), slot, body: null, created_at: now().toISOString()});
  if (!ok) return;
  const id = old ? old.id : ok.id, body = old ? old.body : null;
  notify('삭제했어요', {deleted: true, label: '삭제했어요', undo: async () => {
    if (kind === 'word' && await wordTaken(body ?? WORDS[slot][1])) return kept(WORD_TAKEN);
    const got = await saving(async () => {
      const row = await unhideRow(id, body, S.rt);
      if (row) { if (old) swap('texts', id, row); else S.d.texts = S.d.texts.filter(t => t.id !== id); render(); }
      return row;
    });
    if (!got) return changedElsewhere();
  }});
}
// 오늘 마음은 날짜가 열쇠라 같은 날 지우기·새 저장·되돌리기가 같은 줄에 닿는다: 서버에는 누른 차례대로 하나씩 보낸다(늦게 닿은 지우기가 새 글을 지우지 않게).
let moodTurn = Promise.resolve();
function inMoodTurn(send) {
  const scope = scopeNow(), run = moodTurn.then(() => { if (scope !== scopeNow()) throw new Error('scope'); return send(); });
  moodTurn = run.catch(() => {});
  return run;
}
const moodOf = day => S.d.moods.find(m => m.day === day) || null;
// 화면 목록에서 그날 하나만 바꾼다(row가 없으면 뺌). 다른 날은 건드리지 않는다.
const setMood = (day, row) => { S.d.moods = [...S.d.moods.filter(m => m.day !== day), ...(row ? [row] : [])].sort((a, b) => String(b.day).localeCompare(String(a.day))); };
// 적은 날 하루 지우기(이 표는 날짜가 열쇠). [되돌리기]는 그날이 아직 비어 있을 때만 다시 넣는다.
async function removeMood(day) {
  const old = moodOf(day), today = day === dayKey(now());
  if (!old) return;
  const put = () => { if (moodOf(day)) return; setMood(day, old); if (day === dayKey(now()) && !S.mood.dirty) fillMood(); };
  const undo = async () => {
    if (moodOf(day)) return kept('그날 새로 적은 것이 있어 되돌리지 않았어요');
    try { await saving(async () => { await inMoodTurn(() => addMood({day, words: old.words, line: old.line}, S.rt)); put(); render(); }); }
    catch (error) { if (mindExists(error)) return changedElsewhere(); throw error; }
  };
  await commit(() => { setMood(day, null); if (today) S.mood = {words: [], line: '', dirty: false}; }, async () => {
    await inMoodTurn(() => dropMood(day, S.rt));
    notify('삭제했어요', {deleted: true, label: '삭제했어요', undo});
  }, put);
}
const pauseChanged = () => window.dispatchEvent(new CustomEvent('kptu:mind-changed'));

// 적는 칸 저장: 칸은 바로 닫고, 실패하면 쓰던 글 그대로 같은 칸을 다시 연다(그사이 다른 칸을 열었으면 초안으로만 남긴다).
async function sendForm(send) {
  const f = S.form, key = keyOf(f.k, f.id), scope = scopeNow(), after = f.k === 'review' ? f : f.under;
  if (f.k !== 'review') S.drafts.delete(key);
  S.form = after;
  const ok = await send();
  if (ok || scope !== scopeNow()) return ok;
  if (f.k === 'review') { if (S.form === f) { f.d.edit = true; render(); } return ok; }
  if (!S.drafts.has(key)) { S.drafts.set(key, f.d); if (S.form === after && (S.past || f.k !== 'mood') && (f.k === 'mood' || S.open.includes(SEC_OF[f.k]))) { S.form = f; render(); } }
  return ok;
}
async function saveNow() {
  const f = S.form;
  if (!f || !canSave(f)) return;
  const d = f.d, stamp = now().toISOString();
  if (f.k === 'pause') {
    const row = pauseRow(d, now());
    if (f.id) {
      if (!WHEN.some(w => w[0] === d.when)) delete row.review_at; // 다시 볼 때를 새로 정하지 않았으면 그대로
      if (await sendForm(() => patch('pauses', f.id, {...row, updated_at: stamp}, '저장했어요'))) pauseChanged();
      return;
    }
    const when = labelOf(WHEN, d.when);
    if (await sendForm(() => addTo('pauses', {id: uid(), ...row, outcome: null, final: '', helped: [], created_at: stamp}, `넣어 뒀어요 · ${when === '내일' ? when : when + ' 뒤'} 다시 보기`))) pauseChanged();
    return;
  }
  if (f.k === 'review') {
    const p = rowOf('review', f.id), final = d.text.trim().slice(0, MAX.reply);
    f.d.edit = false;
    if (await sendForm(() => patch('pauses', p.id, {outcome: 'edit', final, ...(p.outcome ? {} : {helped: [...(p.first || [])]}), updated_at: stamp}, OUT.edit))) { d.text = ''; pauseChanged(); }
    return;
  }
  if (f.k === 'control') {
    const row = controlRow({...d, did: [...d.did, d.add].filter(Boolean)}, now());
    if (!row) return;
    if (!f.id) return void sendForm(() => addTo('controls', {id: uid(), ...row, created_at: stamp}, '적어 뒀어요'));
    const {day, ...change} = row; // 적은 날은 그대로
    return void sendForm(() => patch('controls', f.id, change, '저장했어요'));
  }
  if (f.k === 'mood') {
    const row = moodRow(d.words, d.line, now(), f.id), was = moodOf(f.id);
    if (row) void sendForm(() => commit(() => setMood(row.day, row), async () => { await inMoodTurn(() => saveMood(row, S.rt)); notify('저장했어요'); }, () => { if (moodOf(row.day) === row) setMood(row.day, was); }));
    return;
  }
  if (f.k === 'phrase') {
    const [tag] = f.id.split('/'), p = rowOf('phrase', f.id), body = d.text.trim().slice(0, MAX.phrase);
    return void sendForm(() => p.mine ? patch('texts', p.id, {body}, '내 말로 저장했어요') : addTo('texts', {id: uid(), kind: 'phrase', tag, slot: p.slot ?? null, body, created_at: stamp}, '내 말로 저장했어요'));
  }
  const body = d.text.trim().slice(0, MAX.own), source = d.source.trim().slice(0, MAX.source) || null;
  if (!f.id) S.line.view = 'kept';
  void sendForm(() => f.id ? patch('texts', f.id, {body, source}, '저장했어요') : addTo('texts', {id: uid(), kind: 'own', body, source, created_at: stamp}, '담았어요'));
}
// 오늘 마음 예시 하나 저장(v가 비면 새 예시).
async function saveWord() {
  const w = S.words, body = w.text.trim().slice(0, MAX.word), value = wordValue(body), all = wordsOf(S.d.texts), old = w.v ? all.find(x => x.v === w.v) : null;
  if (!body) return;
  if (value !== w.v && hasWord(body)) { notify(WORD_TAKEN); return; }
  const clean = S.words = {v: '', text: ''};
  if (value === w.v) { render(); return; }
  const ok = old?.id ? await patch('texts', old.id, {body}, '저장했어요') : await addTo('texts', {id: uid(), kind: 'word', slot: old ? old.slot : null, body, created_at: now().toISOString()}, '저장했어요');
  if (!ok) { if (S.words === clean && !clean.text) { S.words = w; render(); } return; }
  // 오늘 고르던 것이면 고친 글로 이어 둔다(저장은 사용자가).
  if (w.v && S.mood.words.includes(w.v)) { S.mood.words = S.mood.words.map(x => x === w.v ? value : x); S.mood.dirty = true; render(); }
}

// ── 동작 ──
function onInput(event) {
  const el = event.target, key = el.dataset?.mindBind, k = el.closest?.('[data-mind-sec]')?.dataset.mindSec;
  if (!key || !k) return;
  if (key === 'mood') { S.mood.line = el.value; S.mood.dirty = true; paintSave(el.closest('.mind-line').querySelector('[data-mind="mood-save"]'), moodLook()); }
  else if (key === 'word') { if (S.words) S.words.text = el.value; }
  else if (S.form) { S.form.d[key] = el.value; const b = el.closest('.mind-form')?.querySelector('[data-mind="save"]'); if (b) b.disabled = !canSave(S.form); }
  synced(k);
}
const ENTER = {add: 'c-did-add', word: 'w-save', mood: 'mood-save', line: 'save', source: 'save'};
function onKey(event) {
  const t = event.target;
  if (event.isComposing) return;
  if ((event.key === 'Enter' || event.key === ' ') && t.matches?.('[role="button"][data-mind]')) { event.preventDefault(); t.click(); return; }
  const act = event.key === 'Enter' && t.matches?.('input') && ENTER[t.dataset.mindBind];
  if (act) { event.preventDefault(); t.closest('.mind-body').querySelector(`[data-mind="${act}"]`)?.click(); }
}
const copy = async t => { try { await navigator.clipboard.writeText(t); notify('복사했어요'); } catch { notify('복사하지 못했어요', {error: true}); } };
async function onClick(event) {
  const b = event.target.closest('[data-mind]');
  if (!b || b.disabled) return;
  const a = b.dataset.mind, v = b.dataset.v || '', f = S.form, d = f?.d, L = S.line;
  const open = (k, id, focus = '') => { steady(SEC_OF[k], () => openForm(k, id)); if (focus) focusOn(focus); };
  switch (a) {
    case 'retry': S.state = 'idle'; render(); await load(); render(); return;
    case 'sec': steady(v, () => { if (S.open.includes(v)) { if (f && SEC_OF[f.k] === v) leaveForm(); S.open = S.open.filter(k => k !== v); } else { if (!wideMedia.matches) leaveForm(); openSec(v); } }); return;
    case 'past': S.past = !S.past; if (!S.past && f?.k === 'mood') leaveForm(); break;
    case 'more': S.more.add(v); break;
    case 'cancel': S.drafts.delete(keyOf(f.k, f.id)); if (f.k === 'review') f.d = draftOf('review', f.id); else S.form = f.under; break;
    case 'save': await saveNow(); return;
    case 'remind': {
      // 알림 켬(서버 설정, 기본 꺼짐). 알림 글은 고정 문장 하나뿐이다.
      try { await saving(async () => { S.remind = await saveRemind(!S.remind, S.rt); }); } catch (error) { fail(error); return; }
      notify(S.remind ? `알림을 켰어요 · ‘${NOTICE_TEXT}’만 보여요` : '알림을 껐어요');
      window.dispatchEvent(new CustomEvent('kptu:mind-remind', {detail: {on: S.remind}}));
      break;
    }
    // 잠깐 멈춤
    case 'open-pause': open('pause', '', 'mindSaid'); return;
    case 'review': if (isForm('review', v)) { leaveForm(); break; } open('review', v); return;
    case 'paste': try { const got = (await navigator.clipboard.readText()).slice(0, MAX.said); if (!got) return; d.said = got; } catch { notify('붙여넣지 못했어요', {error: true}); return; } break;
    case 'p-place': d.place = d.place === v ? '' : v; break;
    case 'p-first': d.first = toggle(d.first, v); break;
    case 'p-other': d.other = d.other === v ? '' : v; d.det = true; break;
    case 'p-unfair': d.unfair = !d.unfair; d.det = true; break;
    case 'p-line': d.reply = replyPicks(S.d.texts)[+v]?.text || d.reply; break;
    case 'p-when': d.when = v; break;
    case 'p-edit': openForm('pause', v, {under: f}); render(); focusOn('mindSaid'); return;
    case 'r-out': {
      const p = rowOf('review', f.id);
      if (v === 'edit') { d.edit = true; d.text ||= p.final || p.reply; render(); focusOn('mindEdit'); return; }
      d.edit = false;
      if (p.outcome === v) break;
      if (await patch('pauses', p.id, {outcome: v, ...(p.outcome ? {} : {helped: [...(p.first || [])]}), updated_at: now().toISOString()}, OUT[v])) pauseChanged();
      return;
    }
    case 'r-help': void patch('pauses', f.id, {helped: toggle(rowOf('review', f.id).helped || [], v)}); return;
    case 'copy': { const p = rowOf('review', v); void copy(p.outcome === 'edit' ? p.final : p.reply); return; }
    case 'p-del': leaveForm(); if (await removeRow('pauses', v)) pauseChanged(); return;
    // 통제할 수 있는 것과 그렇지 않은 것
    case 'c-new': open('control', '', 'mindWhat'); return;
    case 'c-edit': open('control', v); return;
    case 'c-did-add': { const t = d.add.trim().slice(0, MAX.did); if (t && d.did.length < MAX.didCount) { d.did = [...d.did, t]; d.add = ''; } render(); focusOn('mindDid'); return; }
    case 'c-did-del': d.did = d.did.filter((_, i) => i !== +v); break;
    case 'c-del': leaveForm(); void removeRow('controls', v); return;
    // 오늘 마음
    case 'mood-w': S.mood.words = toggle(S.mood.words, v); S.mood.dirty = true; break;
    case 'mood-save': {
      const row = moodRow(S.mood.words, S.mood.line, now());
      if (!row) return;
      const was = moodOf(row.day);
      S.mood.dirty = false; S.moodBusy++;
      await commit(() => setMood(row.day, row), async () => { try { await inMoodTurn(() => saveMood(row, S.rt)); } finally { S.moodBusy--; } notify('적어 뒀어요'); }, () => { if (moodOf(row.day) === row) setMood(row.day, was); S.mood.dirty = true; });
      return;
    }
    case 'mood-del': void removeMood(dayKey(now())); return;
    case 'md-open': open('mood', v); return;
    case 'md-w': d.words = toggle(d.words, v); break;
    case 'md-del': leaveForm(); void removeMood(v); return;
    case 'words': if (S.words) S.words = null; else { leaveForm(); S.words = {v: '', text: ''}; } break;
    case 'w-edit': S.words = S.words.v === v ? {v: '', text: ''} : {v, text: wordLabel(wordsOf(S.d.texts).find(x => x.v === v)?.label)}; render(); focusOn('mindWord'); return;
    case 'w-save': await saveWord(); return;
    case 'w-del': { const w = wordsOf(S.d.texts).find(x => x.v === v); if (!w) return; if (S.words?.v === v) S.words = {v: '', text: ''}; if (w.slot == null) void removeRow('texts', w.id); else void hideBuiltin('word', null, w.slot); return; }
    // 이렇게 말해보기
    case 'pr-cat': if (f?.k === 'phrase') leaveForm(); S.cat = v; break;
    case 'pr-edit': open('phrase', v, 'mindPhrase'); return;
    case 'pr-copy': void copy(phraseAt(v)?.text || ''); return;
    case 'pr-del': { const p = phraseAt(v); leaveForm(); if (p.slot == null) void removeRow('texts', p.id); else void hideBuiltin('phrase', v.split('/')[0], p.slot); return; }
    // 곁에 둘 말
    case 'ln-view': if (f?.k === 'own') leaveForm(); L.view = v; break;
    case 'ln-cat': L.cat = v; if (!linePool(v).includes(L.cur)) { const n = nextLine(v, L.seen, L.cur); L.cur = n.id; L.seen = n.seen; } break;
    case 'ln-next': { const n = nextLine(L.cat, L.seen, L.cur); L.cur = n.id; L.seen = n.seen; break; }
    case 'ln-keep': case 'ln-unkeep': { const id = v ? +v : L.cur, row = S.d.texts.find(t => t.kind === 'line' && t.line_id === id); if (row) void removeRow('texts', row.id, '담은 말에서 뺐어요'); else void addTo('texts', {id: uid(), kind: 'line', line_id: id, created_at: now().toISOString()}); return; }
    case 'ln-own': open('own', '', 'mindOwnText'); return;
    case 'ln-own-edit': open('own', v, 'mindOwnText'); return;
    case 'ln-own-del': leaveForm(); void removeRow('texts', v); return;
    default: return;
  }
  render();
}

// ── 바깥에서 부르는 것 ──
/** 생활 › 휴식 칸에 붙인다(life.js). 돌려줌 {enter}. */
export function mountMind(box, rt = window.KPTURuntime) {
  if (S.box !== box) S.html.clear();
  S.rt = rt; S.box = box;
  if (!box.dataset.mindBound) {
    box.dataset.mindBound = '1';
    box.addEventListener('click', onClick); box.addEventListener('input', onInput); box.addEventListener('keydown', onKey);
    box.addEventListener('toggle', event => { if (event.target.matches?.('[data-mind-det]') && S.form?.k === 'pause') { S.form.d.det = event.target.open; synced('pause'); } }, true);
  }
  return {enter: enterMind};
}
// 표가 없거나 서버가 거절한 작업공간: 이 칸에 머물지 않고 홈으로. 화면 바꾸기가 아직 끝나지 않았으면(라우터가 옮기는 중) 끝났다는 알림
// (kptu:view-changed, 아래)에서 다시 본다.
function leaveIfMissing() { if (S.state === 'missing' && window.KPTURouter?.current === 'mind') window.KPTURouter.go?.('home', {source: 'delegated'}); }
/** 칸에 들어올 때마다: 새로 읽고 그린다. 서버가 거절하거나 표가 없으면 아무것도 그리지 않고 홈으로. */
export async function enterMind() {
  readPlace(); render();
  const state = await load({fresh: S.state === 'ready'});
  render();
  leaveIfMissing();
  return state;
}
const RECORD = {pause: 'review', control: 'control', mood: 'mood'};
/** 기록 하나를 펼쳐 보인다(일기 '이날 마음', 다시 볼 때 알림의 [보기] — 이 화면으로 온 뒤에 부른다). kind: 'pause' | 'control' | 'mood'(id = 날짜).
    받아 둔 것에 없으면 새로 읽고 본다. 없으면 false. 뒤로가기 한 번이면 온 화면(묶음과 기록을 한 겹으로 센다). 오늘 마음은 늘 열려 있어 그 자리로 간다. */
export async function openRecord(kind, id) {
  const k = RECORD[kind], has = () => S.state === 'ready' && !!id && !!rowOf(k, id);
  if (!k) return false;
  if (S.loading) await S.loading;
  if (!has()) await load({fresh: S.state === 'ready'});
  if (!has()) return false;
  const today = k === 'mood' && id === dayKey(now());
  if (!today) openForm(k, id, {joined: true});
  render();
  const el = S.box?.querySelector(today ? '[data-mind-sec="mood"]' : `[data-mind-sec="${SEC_OF[k]}"] .mind-form`), row = el?.previousElementSibling;
  (row?.dataset.mindRec ? row : el)?.scrollIntoView({block: 'start', behavior: 'instant'});
  (today ? el?.querySelector('.mind-head') : row?.dataset.mindRec ? row : null)?.focus({preventScroll: true});
  return true;
}
export const openReview = id => openRecord('pause', id);
// Esc = 맨 위 겹 하나 닫기(확인창이 열려 있으면 그쪽이 먼저 받는다).
window.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || window.KPTURouter?.current !== 'mind' || !depth() || document.querySelector('dialog[open], .kptu-ask')) return;
  event.preventDefault(); closeTop(); render();
});
// 폴드를 펼치거나 창 폭이 바뀌면: 넓어지면 읽는 말 둘을 펼치고, 좁아지면 적던 칸(없으면 마지막에 편 묶음) 하나만 남긴다.
wideMedia.addEventListener('change', () => {
  const mine = S.open.filter(k => !READING.includes(k)), keep = S.form && SEC_OF[S.form.k] !== 'mood' ? SEC_OF[S.form.k] : mine.at(-1);
  S.open = wideMedia.matches ? [...new Set([...READING, ...S.open])] : keep ? [keep] : [];
  render();
});
// 다른 화면으로 가면 펼친 것을 접는다. 로그인한 사람·작업공간이 바뀌면 받은 것을 버린다.
// 뒤 알림은 같은 사람의 로그인 이어 가기(약 1시간마다)에도 온다 — 그때는 쓰던 글·펼친 칸을 그대로 둔다.
window.addEventListener('kptu:view-changed', event => { if (event.detail?.view === 'mind') leaveIfMissing(); else leaveView(); });
window.addEventListener('kptu:session-changed', () => {
  if (S.scope === scopeNow()) return;
  S.scope = scopeNow(); reset(); S.drafts.clear(); S.line = null; S.state = 'idle'; S.d = EMPTY(); fillMood();
  while (S.backs.length) S.backs.pop().close();
  if (S.scope.split(':')[1] && window.KPTURouter?.current === 'mind') void enterMind(); else render();
});
// 화면 불러오기(view-loader mind)가 기다리는 첫 그림 약속: life.js가 만든 자리에 붙고, 자료를 다 받은 뒤 한 번 그린다.
const firstBox = typeof document !== 'undefined' ? document.querySelector('#mindView [data-life-mind]') : null;
window.__KPTU_MIND_READY__ = firstBox ? (mountMind(firstBox), readPlace(), load().then(() => { render(); })) : null;
