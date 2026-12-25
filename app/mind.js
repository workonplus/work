// MIND-TAB(설계 docs/design/mind-tab.md, 결정 docs/design/approved/mind-tab.md, 가상 사이트 docs/design/prototypes/mind-tab/): 생활 › 마음챙김 칸.
// #mindView 안(첫 화면)과 겹(#mindLayer — 잠깐 멈춤·다시 보기·두 칸·오늘 마음 낱말·말해보기·곁에 둘 말·마음챙김 돌아보기·지난 날)의 유일한 주인.
// - 적은 것은 모두 더하고 고치고 지운다(2026-12-25 사용자 결정). 오늘 마음 낱말·말해보기 예시처럼 앱이 넣어 둔 것도 고치거나 지울 수 있고, 지운 것은 되살아나지 않는다(빈 줄이 서버에 남음).
// - 잠깐 멈춤은 이 화면 안에서만 연다(머리 줄에 단추를 두지 않는다).
// - 첫 화면: 잠깐 멈춤(단추 + 다시 볼 글 줄) → 통제할 수 있는 것과 그렇지 않은 것 → 오늘 마음 → 이렇게 말해보기 → 곁에 둘 말 → 마음챙김 돌아보기.
//   다시 볼 글 줄에는 받은 말·답 글이 없다(넣은 때와 남은 때만).
// - 겹은 화면 한 겹: 폰·폴드는 화면 전체(하단바는 남음), PC는 오른쪽 칸. 뒤로가기 한 번에 한 겹(공용 createBackLayer).
// - 저장: 누르면 화면에 바로, 서버는 뒤에서(mind-data.js), 실패하면 되돌리고 알림. 줄 삭제는 알림 [되돌리기](같은 줄을 다시 넣음 — 넣기만 하고, 그사이 새로 적었거나 바뀐 줄은 덮지 않고 알린다). 기기 저장 없음.
// - 없는 것: 남에게 보내기, 진단·성격 판정·점수·연속 날짜·목표, 사용법 안내 글, AI. 고른 뒤 평가하는 말도 하지 않는다(알림은 고른 말 그대로).
// - 전체 기능 작업공간 전용: 서버가 거절하면(또는 표가 아직 없으면) 칸에 아무것도 그리지 않고 홈으로 돌려보낸다. 메뉴·주소는 menu-model.mjs·view-loader.js가 같은 키로 뺀다.
// - 쓰던 글: 서버의 쓰던 글 보관(input-draft)에는 이 칸 종류가 없어 쓰지 않는다(만들지 않음). 대신 적던 잠깐 멈춤·두 칸 글은 겹을 닫아도(뒤로가기·다른 화면)
//   이 화면이 열려 있는 동안 그대로 두었다가 다시 열면 이어 쓴다(말없이 버리지 않음). 새로고침하면 사라진다(기기에 남기지 않는다).
import {WORDS, AUDIENCES, PLACES, FIRST, HELPED, OTHERS, WHEN, OUT, CATS, MAX, TITLES, labelOf, dayKey, dayText, timeText, waiting, waitLine, pauseRow, newPause, controlRow, moodRow, wordsOf, wordLabel, wordValue, phrasesOf, phraseCount, replyPicks, mineCount, keptIds, ownLines, candidates, lookOf, toggle, NOTICE_TEXT} from './mind-model.mjs';
import {LINE_CATS, lineOf, lineKind, lineFrom, linePool, nextLine} from './mind-lines.mjs';
import {readMind, addRow, editRow, dropRow, unhideRow, mindExists, saveMood, addMood, dropMood, readRemind, saveRemind} from './mind-data.js';
import {partStyles} from './part-styles.js';

// 겹이 화면 밖(body)에 서므로 모양 파일을 이 모듈이 스스로 부른다(화면별 모양 목록에 기대지 않는다).
await partStyles('mind');
import {createBackLayer} from './select-mode.js';
import {openBottomSheet} from './bottom-sheet.js';
import {notify} from './small-notice.js';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const uid = () => crypto.randomUUID();
const wide = () => window.matchMedia('(min-width: 1100px)').matches;
// 쓰던 글: 새 잠깐 멈춤·새 두 칸·고쳐 쓰던 답(글 id → 글)·고치던 줄('겹:id' → 칸들). 겹을 닫아도 이 화면이 열려 있는 동안 남는다.
function noDrafts() { return {pause: null, done: null, edits: new Map(), forms: new Map()}; }
const S = {rt: null, box: null, state: 'idle', d: {pauses: [], controls: [], moods: [], texts: []}, layers: [], mood: {words: [], line: '', dirty: false}, loading: null, seq: 0, remind: false, drafts: noDrafts(), scope: ''};
let layerEl = null;
const top = () => S.layers[S.layers.length - 1] || null;
const now = () => new Date();
const scopeNow = () => { const c = (S.rt || window.KPTURuntime)?.context?.read?.() || {}; return `${c.user?.id || ''}:${c.workspace?.id || ''}`; };
const fail = error => { console.error('mind', error?.name || 'Error'); notify('저장하지 못했어요', {error: true}); };

// ── 읽기 ──
// 돌려줌: 'ready' | 'missing'(표가 아직 없거나 서버가 거절) | 'failed'
async function load({fresh = false} = {}) {
  if (S.loading) return S.loading;
  if (S.state === 'ready' && !fresh) return 'ready';
  S.loading = (async () => {
    try {
      let got, remind;
      // 읽는 사이 사람·작업공간이 바뀌었으면 그 답은 버리고 지금 사람 것을 다시 읽는다.
      do {
        S.scope = scopeNow();
        try { [got, remind] = await Promise.all([readMind(S.rt || window.KPTURuntime), readRemind(S.rt || window.KPTURuntime)]); }
        catch (error) { if (S.scope === scopeNow()) throw error; }
      } while (S.scope !== scopeNow());
      S.remind = remind === true;
      if (!got) { S.state = 'missing'; window.__KPTU_MIND_MISSING__ = true; return 'missing'; }
      S.d = got; S.state = 'ready'; window.__KPTU_MIND_MISSING__ = false;
      if (!S.mood.dirty) { const today = got.moods.find(m => m.day === dayKey(now())); S.mood = {words: today ? [...today.words] : [], line: today?.line || '', dirty: false}; }
      return 'ready';
    } catch (error) { console.error('mind read', error?.name || 'Error'); if (S.state !== 'ready') S.state = 'failed'; return S.state; }
    finally { S.loading = null; }
  })();
  return S.loading;
}

// ── 조각 ──
const chip = (act, key, label, on, extra = '') => `<button type="button" class="ds-chip" data-mind="${act}" data-v="${esc(key)}" aria-pressed="${!!on}"${extra}>${esc(label)}</button>`;
const rowBtn = (act, v, a, b, cls = '') => `<div class="mind-row${cls}" role="button" tabindex="0" data-mind="${act}" data-v="${esc(v)}"><span class="mind-tx"><span class="mind-a">${a}</span>${b ? `<span class="mind-b">${b}</span>` : ''}</span><span class="mind-gt" aria-hidden="true">›</span></div>`;
const TWO = '<span class="mind-nb">통제할 수 있는 것과</span> <span class="mind-nb">그렇지 않은 것</span>', TITLE_HTML = {done: TWO, control: TWO};
const titleHtml = t => TITLE_HTML[t] || esc(TITLES[t]);
const moodChips = (act, words) => wordsOf(S.d.texts, words).map(w => chip(act, w.v, w.label, words.includes(w.v))).join('');
const quote = text => `<div class="mind-quote">${esc(text) || '—'}</div>`;

// ── 첫 화면 ──
function homeHtml() {
  const d = S.d, w = waiting(d.pauses), kept = keptIds(d.texts).length + ownLines(d.texts).length, mine = mineCount(d.texts), m = S.mood;
  const saved = !m.dirty && d.moods.some(x => x.day === dayKey(now()));
  return `<div class="mind-box"><div class="mind-hd"><span class="mind-h">잠깐 멈춤</span><span class="mind-r"><button type="button" class="primary" data-mind="open-pause">멈춤</button></span></div>
    ${w.map(p => rowBtn('review', p.id, '다시 볼 글', esc(waitLine(p, now())))).join('')}</div>
  <div class="mind-box">${rowBtn('open', 'done', titleHtml('done'), d.controls.length ? `적은 일 ${d.controls.length}개` : '아직 없음', ' mind-wrap')}</div>
  <div class="mind-box"><div class="mind-hd"><span class="mind-h">오늘 마음</span><span class="mind-n" data-mind-saved>${saved ? '적어 둠' : ''}</span><span class="mind-r"><button type="button" class="row-act" data-mind="open" data-v="words" aria-label="낱말 수정">수정</button><button type="button" class="row-act" data-mind="open" data-v="moods">지난 날</button></span></div>
    <div class="mind-bx mind-bx-top0"><div class="mind-chips" role="group" aria-label="오늘 마음 낱말">${moodChips('mood-w', m.words)}</div>
    <div class="mind-line mind-gap"><input class="mind-in" type="text" data-mind-bind="mood" aria-label="한 줄" placeholder="한 줄" maxlength="${MAX.line}" value="${esc(m.line)}" enterkeyhint="done"><button type="button" class="row-act" data-mind="mood-save"${m.words.length || m.line.trim() ? '' : ' disabled'}>저장</button></div></div></div>
  <div class="mind-box">${rowBtn('open', 'practice', titleHtml('practice'), mine ? `내 말 ${mine}개` : `문장 ${phraseCount(d.texts)}개`)}</div>
  <div class="mind-box">${rowBtn('open', 'lines', titleHtml('lines'), kept ? `담은 말 ${kept}개` : '아직 담은 말 없음')}</div>
  <div class="mind-box">${rowBtn('open', 'look', titleHtml('look'), `이번 달 잠깐 멈춤 ${lookOf(d, now()).count}번`)}</div>
  <div class="mind-foot"><button type="button" class="row-act" data-mind="remind" aria-pressed="${S.remind}">${S.remind ? '알림 끄기' : '알림 켜기'}</button></div>`;
}
function renderHome() {
  const box = S.box;
  if (!box || !box.isConnected) return;
  if (S.state === 'ready') { const keep = box.scrollTop; box.innerHTML = `<div class="mind mind-home">${homeHtml()}</div>`; box.scrollTop = keep; }
  else if (S.state === 'failed') box.innerHTML = `<div class="mind">${failHtml({retry: 'data-mind="retry"'})}</div>`;
  else if (S.state === 'missing') box.replaceChildren();
  else box.innerHTML = `<div class="mind">${waitHtml({rows: 5})}</div>`;
}

// ── 겹 ──
function pauseHtml(L) {
  const d = L.d, lines = replyPicks(S.d.texts), old = L.id ? S.d.pauses.find(x => x.id === L.id) : null;
  const whenSeg = WHEN.map(([k, l]) => `<button type="button" class="ds-seg-btn" data-mind="p-when" data-v="${k}" aria-pressed="${d.when === k}">${l}</button>`).join('');
  return `<div class="mind-box"><div class="mind-bx">
    <label class="mind-lb" for="mindSaid">받은 말</label>
    <textarea class="mind-ta" data-autogrow="8" id="mindSaid" rows="2" maxlength="${MAX.said}" data-mind-bind="said">${esc(d.said)}</textarea>
    <div class="mind-footline mind-tight"><button type="button" class="row-act" data-mind="paste">붙여넣기</button><span class="mind-sp"></span><div class="mind-chips mind-one" role="group" aria-label="어디서">${PLACES.map(([k, l]) => chip('p-place', k, l, d.place === k)).join('')}</div></div>
    <span class="mind-lb">먼저</span>
    <div class="mind-chips" role="group" aria-label="먼저">${FIRST.map(([k, l]) => chip('p-first', k, l, d.first.includes(k))).join('')}</div>
    <label class="mind-lb" for="mindFact">실제로 한 말</label><input class="mind-in" type="text" id="mindFact" maxlength="${MAX.box}" data-mind-bind="fact" value="${esc(d.fact)}">
    <label class="mind-lb" for="mindTook">내가 받아들인 뜻</label><input class="mind-in" type="text" id="mindTook" maxlength="${MAX.box}" data-mind-bind="took" value="${esc(d.took)}">
    <label class="mind-lb" for="mindOther">다른 뜻일 수도</label><input class="mind-in" type="text" id="mindOther" maxlength="${MAX.box}" data-mind-bind="other" value="${esc(d.other)}">
    <div class="mind-chips mind-tight">${OTHERS.map(t => chip('p-other', t, t, false)).join('')}</div>
    <div class="mind-chips mind-tight">${chip('p-unfair', '', '정말 부당한 말일 수도', d.unfair)}</div>
    ${d.unfair ? `<div class="mind-sub">${lines.map((p, i) => `<div class="mind-row mind-wrap mind-flat" role="button" tabindex="0" data-mind="p-line" data-v="${i}"><span class="mind-tx"><span class="mind-a">${esc(p.text)}</span></span><span class="mind-meta">답에 넣기</span></div>`).join('')}</div>` : ''}
    <label class="mind-lb" for="mindReply">지금 하고 싶은 답</label>
    <textarea class="mind-ta" data-autogrow="8" id="mindReply" rows="3" maxlength="${MAX.reply}" data-mind-bind="reply">${esc(d.reply)}</textarea>
    <div class="mind-footline">${old?.outcome ? '' : `<span class="mind-meta">다시 보기</span><span class="ds-seg" role="group" aria-label="다시 보기">${whenSeg}</span>`}<span class="mind-sp"></span><button type="button" class="primary" data-mind="p-save"${d.said.trim() || d.reply.trim() ? '' : ' disabled'}>${L.id ? '저장' : '넣어 두기'}</button></div>
  </div></div>`;
}
function factsHtml(p) {
  const rows = [['실제로 한 말', p.fact], ['받아들인 뜻', p.took], ['다른 뜻일 수도', p.other], ['표시', p.unfair ? '정말 부당한 말일 수도' : '']].filter(r => r[1]);
  return rows.length ? `<dl class="mind-kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : '';
}
// 고르기 전에는 단추 셋, 고른 뒤에는 고른 것에 줄이 그어진 칩 셋(다시 고를 수 있다).
const OUT_BUTTONS = `<div class="mind-footline"><button type="button" class="secondary" data-mind="r-out" data-v="keep">${OUT.keep}</button><button type="button" class="secondary" data-mind="r-edit">${OUT.edit}</button><button type="button" class="secondary" data-mind="r-out" data-v="drop">${OUT.drop}</button></div>`;
const outChips = cur => `<div class="mind-chips" role="group" aria-label="답">${chip('r-out', 'keep', OUT.keep, cur === 'keep')}${chip('r-edit', 'edit', OUT.edit, cur === 'edit')}${chip('r-out', 'drop', OUT.drop, cur === 'drop')}</div>`;
const pauseHead = p => `${dayText(dayKey(new Date(p.created_at)), now())} ${timeText(p.created_at)}${p.place ? ' · ' + labelOf(PLACES, p.place) : ''}`;
function reviewHtml(L) {
  const p = S.d.pauses.find(x => x.id === L.id);
  if (!p) return '';
  let h = `<div class="mind-box"><div class="mind-bx"><span class="mind-lb">받은 말 · ${esc(pauseHead(p))}</span>${quote(p.said)}${factsHtml(p)}
    <div class="mind-footline"><span class="mind-sp"></span><button type="button" class="row-act" data-mind="p-edit">수정</button><button type="button" class="danger" data-mind="p-del">삭제</button></div></div></div><div class="mind-box"><div class="mind-bx">`;
  if (L.edit) {
    h += `<label class="mind-lb" for="mindEdit">답</label><textarea class="mind-ta" data-autogrow="8" id="mindEdit" rows="3" maxlength="${MAX.reply}" data-mind-bind="text">${esc(L.text)}</textarea>
      <div class="mind-footline"><span class="mind-sp"></span><button type="button" class="row-act" data-mind="r-cancel">취소</button><button type="button" class="primary" data-mind="r-edit-save">저장</button></div>`;
  } else if (!p.outcome) {
    h += `<span class="mind-lb">그때 하고 싶던 답</span>${quote(p.reply)}
      ${OUT_BUTTONS}`;
  } else {
    h += `${outChips(p.outcome)}${p.outcome === 'edit' ? `<div class="mind-quote mind-meta mind-below">${esc(p.reply) || '—'}</div>` : ''}${quote(p.outcome === 'edit' ? p.final : p.reply)}
      ${p.outcome !== 'drop' ? '<div class="mind-footline"><button type="button" class="row-act" data-mind="copy">복사</button></div>' : ''}
      <span class="mind-lb">도움이 된 것</span><div class="mind-chips" role="group" aria-label="도움이 된 것">${HELPED.map(([k, l]) => chip('r-help', k, l, (p.helped || []).includes(k))).join('')}</div>`;
  }
  return h + '</div></div>';
}
// 두 칸 적기 칸(새로 적기·고치기 같은 칸)
function controlForm(L) {
  const d = L.d, cand = candidates(null).filter(c => !d.did.includes(c));
  return `<div class="mind-box"><div class="mind-bx"><label class="mind-lb" for="mindWhat">일</label><input class="mind-in" type="text" id="mindWhat" maxlength="${MAX.what}" data-mind-bind="what" value="${esc(d.what)}"></div></div>
  <div class="mind-box"><div class="mind-hd"><span class="mind-h">통제할 수 있는 것</span></div><div class="mind-bx mind-bx-top0">
    <label class="mind-lb" for="mindDid">내가 한 것</label>
    ${d.did.map((t, i) => `<div class="mind-line mind-did"><span class="mind-grow">${esc(t)}</span><button type="button" class="icon-btn" data-mind="c-did-del" data-v="${i}" aria-label="삭제: ${esc(t)}">✕</button></div>`).join('')}
    <div class="mind-line"><input class="mind-in" type="text" id="mindDid" maxlength="${MAX.did}" enterkeyhint="done"><button type="button" class="row-act" data-mind="c-did-add">더하기</button></div>
    ${cand.length ? `<span class="mind-lb">오늘 기록에서</span><div class="mind-chips">${cand.map(c => chip('c-did-cand', c, '＋ ' + c, false)).join('')}</div>` : ''}
    <label class="mind-lb" for="mindNext">다음에 할 작은 것 하나</label><input class="mind-in" type="text" id="mindNext" maxlength="${MAX.next}" data-mind-bind="next" value="${esc(d.next)}">
  </div></div>
  <div class="mind-box mind-sunk"><div class="mind-hd"><label class="mind-h" for="mindOut">그렇지 않은 것</label></div><div class="mind-bx mind-bx-top0">
    <textarea class="mind-ta" data-autogrow="8" id="mindOut" rows="2" maxlength="${MAX.outside}" data-mind-bind="outside">${esc(d.outside)}</textarea>
    <div class="mind-footline"><span class="mind-sp"></span><button type="button" class="primary" data-mind="c-save">저장</button></div></div></div>`;
}
function doneHtml(L) {
  return `${controlForm(L)}
  ${S.d.controls.length ? `<div class="mind-box">${S.d.controls.map(c => `<div class="mind-ctrl"><div class="mind-line"><span class="mind-meta mind-grow" data-mind="c-edit" data-v="${c.id}">${esc(dayText(c.day, now()))}${c.what && c.what !== '—' ? ' · ' + esc(c.what) : ''}</span><button type="button" class="icon-btn" data-mind="c-del" data-v="${c.id}" aria-label="삭제">✕</button></div>
    <div class="mind-two" role="button" tabindex="0" data-mind="c-edit" data-v="${c.id}" aria-label="수정: ${esc(c.what === '—' ? dayText(c.day, now()) : c.what)}"><div><span class="mind-k">통제할 수 있는 것</span>${(c.did || []).map(esc).join('<br>') || '—'}${c.next ? `<span class="mind-k mind-k2">다음에 할 작은 것 하나</span>${esc(c.next)}` : ''}</div><div><span class="mind-k">그렇지 않은 것</span><span class="mind-dim">${esc(c.outside) || '—'}</span></div></div></div>`).join('')}</div>` : ''}`;
}
// 오늘 마음 낱말: 누르면 고치고, ✕로 지운다(기본 낱말도).
function wordsHtml() {
  const list = wordsOf(S.d.texts);
  return `<div class="mind-box">${list.map(w => `<div class="mind-row"><div class="mind-tx" role="button" tabindex="0" data-mind="w-edit" data-v="${esc(w.v)}"><span class="mind-a">${esc(w.label)}</span></div><button type="button" class="icon-btn" data-mind="w-del" data-v="${esc(w.v)}" aria-label="삭제: ${esc(w.label)}">✕</button></div>`).join('')}
  ${list.length < MAX.words ? '<div class="mind-row" role="button" tabindex="0" data-mind="w-edit" data-v=""><span class="mind-tx"><span class="mind-a mind-dim">＋ 낱말</span></span></div>' : ''}</div>`;
}
function practiceHtml(L) {
  const list = phrasesOf(L.cat, S.d.texts);
  const row = p => `<div class="mind-row mind-wrap"><div class="mind-tx" role="button" tabindex="0" data-mind="pr-edit" data-v="${list.indexOf(p)}"><span class="mind-a">${esc(p.text)}</span>${p.mine && p.who ? '<span class="mind-b">내 말</span>' : ''}</div><button type="button" class="row-act" data-mind="pr-copy" data-v="${list.indexOf(p)}">복사</button></div>`;
  return `<div class="mind-chips mind-one mind-under" role="group" aria-label="갈래">${CATS.map(([k, l]) => chip('pr-cat', k, l, k === L.cat)).join('')}</div>
  <div class="mind-box">${list.filter(p => !p.who).map(row).join('')}<div class="mind-row" role="button" tabindex="0" data-mind="pr-edit" data-v="-1"><span class="mind-tx"><span class="mind-a mind-dim">＋ 내 문장</span></span></div></div>
  ${AUDIENCES.map(([who, label]) => { const some = list.filter(p => p.who === who); return some.length ? `<div class="mind-box"><div class="mind-hd"><span class="mind-h">${label}</span></div>${some.map(row).join('')}</div>` : ''; }).join('')}`;
}
function linesHtml(L) {
  const kept = keptIds(S.d.texts), own = ownLines(S.d.texts), n = kept.length + own.length;
  let h = `<div class="mind-line mind-under"><span class="ds-seg" role="group" aria-label="보기"><button type="button" class="ds-seg-btn" data-mind="ln-view" data-v="one" aria-pressed="${L.view === 'one'}">보기</button><button type="button" class="ds-seg-btn" data-mind="ln-view" data-v="kept" aria-pressed="${L.view === 'kept'}">담은 말 ${n}</button></span><span class="mind-sp"></span><button type="button" class="row-act" data-mind="ln-own">＋ 내 구절</button></div>`;
  if (L.view === 'one') {
    const l = lineOf(L.cur), on = kept.includes(L.cur);
    h += `<div class="mind-chips mind-one mind-under" role="group" aria-label="갈래">${LINE_CATS.map(c => chip('ln-cat', c, c, c === L.cat)).join('')}</div>`;
    if (l) h += `<div class="mind-box"><div class="mind-bx mind-say-box"><p class="mind-say">${esc(l.text)}</p>${lineFrom(l) ? `<p class="mind-meta mind-src">${esc(lineFrom(l))}</p>` : ''}<p class="mind-meta mind-kind">${esc(lineKind(l))}</p>
      <div class="mind-footline"><button type="button" class="secondary" data-mind="ln-keep" aria-pressed="${on}">${on ? '담음 ✓' : '담기'}</button><span class="mind-sp"></span><button type="button" class="primary" data-mind="ln-next">다른 말</button></div></div></div>`;
    return h;
  }
  if (!n) return h + `<div class="mind-box mind-box-lone">${emptyHtml('아직 담은 말이 없어요.')}</div>`;
  return h + `<div class="mind-box">${own.map(m => `<div class="mind-row mind-wrap"><div class="mind-tx" role="button" tabindex="0" data-mind="ln-own-edit" data-v="${m.id}"><span class="mind-a">${esc(m.body)}</span><span class="mind-b mind-b-wrap">내 구절${m.source ? ' · ' + esc(m.source) : ''}</span></div><button type="button" class="icon-btn" data-mind="ln-own-del" data-v="${m.id}" aria-label="삭제">✕</button></div>`).join('')}
    ${kept.map(id => { const l = lineOf(id); return l ? `<div class="mind-row mind-wrap"><span class="mind-tx"><span class="mind-a">${esc(l.text)}</span><span class="mind-b mind-b-wrap">${esc([lineFrom(l), lineKind(l)].filter(Boolean).join(' · '))}</span></span><button type="button" class="icon-btn" data-mind="ln-unkeep" data-v="${id}" aria-label="담은 말에서 빼기">✕</button></div>` : ''; }).join('')}</div>`;
}
function barsHtml({title, rows}) {
  const max = Math.max(1, ...rows.map(r => r.n));
  return `<div class="mind-box"><div class="mind-hd"><span class="mind-h">${title}</span></div><div class="mind-bx mind-bx-top0"><div class="mind-cnt">${rows.map(r => `<span class="mind-k">${r.label}</span><span class="mind-bar"><i style="width:${r.n / max * 100}%"></i></span><span class="mind-v">${r.n}번</span>`).join('')}</div></div></div>`;
}
function lookHtml() {
  const k = lookOf(S.d, now());
  if (!k.count && !k.controls && !k.moodDays) return `<div class="mind-box mind-box-lone">${emptyHtml('아직 적은 것이 없어요.')}</div>`;
  return `<div class="mind-box"><div class="mind-bx"><dl class="mind-kv mind-kv0"><dt>이번 달 잠깐 멈춤</dt><dd>${k.count}번</dd><dt class="mind-dtwrap">${titleHtml('done')}</dt><dd>${k.controls}개</dd><dt>오늘 마음 적은 날</dt><dd>${k.moodDays}일</dd></dl></div></div>`
    + (k.count ? k.bars.map(barsHtml).join('') + `<div class="mind-box"><div class="mind-hd"><span class="mind-h">적은 것</span></div>${k.pauses.map(p => rowBtn('review', p.id, esc(pauseHead(p)), p.outcome ? OUT[p.outcome] : '다시 볼 글')).join('')}</div>` : '');
}
function moodsHtml() {
  const list = S.d.moods;
  if (!list.length) return `<div class="mind-box mind-box-lone">${emptyHtml('아직 적은 날이 없어요.')}</div>`;
  return `<div class="mind-box">${list.map(m => `<div class="mind-row mind-wrap mind-topalign" role="button" tabindex="0" data-mind="md-open" data-v="${esc(m.day)}"><span class="mind-meta mind-day">${esc(dayText(m.day, now()))}</span><span class="mind-tx"><span class="mind-a">${esc((m.words || []).map(wordLabel).filter(Boolean).join(' · ')) || '—'}</span>${m.line ? `<span class="mind-b mind-b-wrap">${esc(m.line)}</span>` : ''}</span></div>`).join('')}</div>`;
}
// 지난 날 하루: 고치고 지운다.
function moodHtml(L) {
  const d = L.d;
  return `<div class="mind-box"><div class="mind-bx"><span class="mind-lb">${esc(dayText(L.id, now()))}</span>
    <div class="mind-chips" role="group" aria-label="오늘 마음 낱말">${moodChips('md-w', d.words)}</div>
    <div class="mind-gap"><input class="mind-in" type="text" data-mind-bind="line" aria-label="한 줄" placeholder="한 줄" maxlength="${MAX.line}" value="${esc(d.line)}"></div>
    <div class="mind-footline"><button type="button" class="danger" data-mind="md-del">삭제</button><span class="mind-sp"></span><button type="button" class="primary" data-mind="md-save"${d.words.length || d.line.trim() ? '' : ' disabled'}>저장</button></div></div></div>`;
}
const LAYER_HTML = {pause: pauseHtml, review: reviewHtml, done: doneHtml, control: controlForm, words: wordsHtml, mood: moodHtml, practice: practiceHtml, lines: linesHtml, look: lookHtml, moods: moodsHtml};
function ensureLayer() {
  if (layerEl?.isConnected) return layerEl;
  layerEl = document.createElement('section');
  layerEl.id = 'mindLayer'; layerEl.className = 'mind-layer'; layerEl.hidden = true;
  layerEl.addEventListener('click', onClick); layerEl.addEventListener('input', onInput); layerEl.addEventListener('keydown', onKey);
  document.body.append(layerEl);
  return layerEl;
}
function renderLayer({keepScroll = true} = {}) {
  const L = top(), el = ensureLayer();
  if (!L) { el.hidden = true; el.replaceChildren(); document.body.classList.remove('mind-layer-open'); return; }
  const body = el.querySelector('.mind-layer-body'), keep = keepScroll && body ? body.scrollTop : 0;
  el.hidden = false; el.setAttribute('aria-label', TITLES[L.t]);
  document.body.classList.add('mind-layer-open');
  el.innerHTML = `<header class="mind-layer-head"><button type="button" class="icon-btn mind-back" data-mind="back" aria-label="뒤로">‹</button><h2 class="mind-layer-title">${titleHtml(L.t)}</h2><button type="button" class="icon-btn mind-close" data-mind="back" aria-label="닫기">✕</button></header>
    <div class="mind-layer-body"><div class="mind">${S.state === 'ready' ? LAYER_HTML[L.t](L) : waitHtml({rows: 4})}</div></div>`;
  el.querySelector('.mind-layer-body').scrollTop = keep;
}
const render = () => { renderHome(); renderLayer(); };
function push(L) {
  L.back = createBackLayer(`mind-${L.t}-${++S.seq}`, {onBack: () => { if (top() === L) pop({fromBack: true}); }});
  S.layers.push(L); L.back.open(); renderLayer({keepScroll: false});
  if (L.t === 'pause' && !L.id) layerEl.querySelector('#mindSaid')?.focus({preventScroll: true});
}
function pop({fromBack = false} = {}) {
  const L = S.layers.pop();
  if (!L) return;
  L.back?.close({fromBack});
  renderLayer({keepScroll: false}); renderHome();
}
const closeAll = () => { while (S.layers.length) pop(); };

// ── 저장(화면에 바로 + 서버 뒤 + 실패하면 되돌림) ──
async function commit(apply, server, revert) {
  const scope = scopeNow();
  apply(); render();
  try { const got = await server(); return got ?? true; }
  catch (error) { if (scope === scopeNow()) { revert(); render(); } fail(error); return false; }
}
const list = name => S.d[name];
const swap = (name, id, row) => { S.d[name] = list(name).map(x => x.id === id ? row : x); };
function addTo(name, row, {said = ''} = {}) {
  return commit(() => { S.d[name] = [row, ...list(name)]; }, async () => { const got = await addRow(name, row, S.rt); swap(name, row.id, got); if (said) notify(said); return got; }, () => { S.d[name] = list(name).filter(x => x.id !== row.id); });
}
function patch(name, id, change, {said = ''} = {}) {
  const old = list(name).find(x => x.id === id);
  if (!old) return Promise.resolve(false);
  return commit(() => swap(name, id, {...old, ...change}), async () => { const got = await editRow(name, id, change, S.rt); swap(name, id, got); if (said) notify(said); return got; }, () => swap(name, id, old));
}
// ── 되돌리기: 지운 것을 다시 넣기만 한다. 그사이 새로 적었거나 다른 기기에서 바뀐 줄은 덮지도 지우지도 않고 알린다. ──
const kept = message => ({status: 'failed', message});
// 다른 기기에서 먼저 바뀜: 서버 것을 다시 읽어 보이고, 공용 알림이 '다른 곳에서 바뀌어 되돌리지 않았어요'라고 말한다.
async function changedElsewhere() { await load({fresh: true}); render(); return {status: 'conflict'}; }
// 같은 낱말이 이미 있으면(지운 뒤 새로 더함, 다른 기기 포함) 되돌리지 않는다 — 같은 낱말이 둘이 되지 않게.
const hasWord = body => { const v = wordValue(body); return wordsOf(S.d.texts).some(w => w.v === v); };
async function wordTaken(body) { if (hasWord(body)) return true; await load({fresh: true}); render(); return hasWord(body); }
const WORD_TAKEN = '이미 있는 낱말이에요';
// 줄 삭제: 바로 지우고, 알림 [되돌리기]는 같은 줄을 다시 넣는다(같은 id로 넣기만).
function removeRow(name, id, said = '삭제했어요') {
  const at = list(name).findIndex(x => x.id === id), old = list(name)[at];
  if (!old) return Promise.resolve(false);
  const back = () => { const next = list(name).filter(x => x.id !== id); next.splice(Math.min(at, next.length), 0, old); S.d[name] = next; };
  const undo = async () => {
    if (old.kind === 'word' && await wordTaken(old.body)) return kept(WORD_TAKEN);
    if (old.kind === 'line' && keptIds(S.d.texts).includes(old.line_id)) return kept('이미 담은 말이에요');
    const {workspace_id, ...row} = old;
    back(); render();
    try { await addRow(name, row, S.rt); }
    catch (error) { S.d[name] = list(name).filter(x => x.id !== id); render(); if (mindExists(error)) return changedElsewhere(); throw error; }
  };
  return commit(() => { S.d[name] = list(name).filter(x => x.id !== id); }, async () => { await dropRow(name, id, S.rt); notify(said, {deleted: true, label: said, undo}); }, back);
}

// 앱이 넣어 둔 예시(오늘 마음 낱말·말해보기 문장) 지우기: 그 자리에 글이 빈 줄을 남긴다(다른 기기·다음 판에서도 되살아나지 않게). [되돌리기] = 그 줄이 아직 비어 있을 때만 전대로.
async function hideBuiltin(kind, tag, slot) {
  const old = S.d.texts.find(t => t.kind === kind && (t.tag || null) === tag && t.slot === slot);
  const ok = old ? await patch('texts', old.id, {body: null}) : await addTo('texts', {id: uid(), kind, ...(tag ? {tag} : {}), slot, body: null, created_at: now().toISOString()});
  if (!ok) return;
  const id = old ? old.id : ok.id, body = old ? old.body : null;
  notify('삭제했어요', {deleted: true, label: '삭제했어요', undo: async () => {
    if (kind === 'word' && await wordTaken(body ?? WORDS[slot][1])) return kept(WORD_TAKEN);
    const got = await unhideRow(id, body, S.rt);
    if (!got) return changedElsewhere();
    if (old) swap('texts', id, got); else S.d.texts = S.d.texts.filter(t => t.id !== id);
    render();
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
// 지난 날 하루 지우기(이 표는 날짜가 열쇠). [되돌리기]는 그날이 아직 비어 있을 때만 다시 넣는다.
async function removeMood(day) {
  const old = moodOf(day), idle = () => day === dayKey(now()) && !S.mood.dirty;
  if (!old) return;
  const put = () => { if (moodOf(day)) return; setMood(day, old); if (idle()) S.mood = {words: [...old.words], line: old.line, dirty: false}; };
  const undo = async () => {
    if (moodOf(day)) return kept('그날 새로 적은 것이 있어 되돌리지 않았어요');
    try { await inMoodTurn(() => addMood({day, words: old.words, line: old.line}, S.rt)); }
    catch (error) { if (mindExists(error)) return changedElsewhere(); throw error; }
    put(); render();
  };
  await commit(() => { setMood(day, null); if (idle()) S.mood = {words: [], line: '', dirty: false}; }, async () => {
    await inMoodTurn(() => dropMood(day, S.rt));
    notify('삭제했어요', {deleted: true, label: '삭제했어요', undo});
  }, put);
}

// ── 아래 창 ──
// 저장이 실패하면 쓰던 글(keep)을 담아 같은 창을 다시 연다(쓴 글을 잃지 않게).
function openPhrase(L, i, keep = null) {
  const rows = phrasesOf(L.cat, S.d.texts), p = i >= 0 ? rows[i] : null;
  const sheet = openBottomSheet({id: 'mindPhraseSheet', label: labelOf(CATS, L.cat), html: `<div class="mind mind-sheet"><label class="mind-lb" for="mindPhrase">${esc(labelOf(CATS, L.cat))}</label><textarea class="mind-ta" data-autogrow="8" id="mindPhrase" rows="3" maxlength="${MAX.phrase}">${esc(keep ?? (p?.text || ''))}</textarea>
    <div class="mind-footline">${p ? '<button type="button" class="danger" data-mind-sheet="del">삭제</button>' : ''}<span class="mind-sp"></span><button type="button" class="primary" data-mind-sheet="save">저장</button></div></div>`,
    onClick: button => {
      const act = button.dataset.mindSheet;
      if (act === 'save') {
        const body = sheet.panel.querySelector('#mindPhrase').value.trim().slice(0, MAX.phrase);
        if (!body) return;
        void sheet.close();
        const sent = p?.mine ? patch('texts', p.id, {body}, {said: '내 말로 저장했어요'})
          : addTo('texts', {id: uid(), kind: 'phrase', tag: L.cat, slot: p ? p.slot : null, body, created_at: now().toISOString()}, {said: '내 말로 저장했어요'});
        void sent.then(ok => { if (!ok && top() === L) openPhrase(L, i, body); });
      } else if (act === 'del' && p) { void sheet.close(); if (p.slot == null) void removeRow('texts', p.id); else void hideBuiltin('phrase', L.cat, p.slot); }
    }});
  sheet.panel.querySelector('#mindPhrase')?.focus({preventScroll: true});
}
// 오늘 마음 낱말 하나 쓰기(v가 비면 새 낱말).
function openWord(L, v, keep = null) {
  const w = v ? wordsOf(S.d.texts).find(x => x.v === v) : null;
  const sheet = openBottomSheet({id: 'mindWordSheet', label: '낱말', html: `<div class="mind mind-sheet"><label class="mind-lb" for="mindWord">낱말</label><div class="mind-line"><input class="mind-in" type="text" id="mindWord" maxlength="${MAX.word}" enterkeyhint="done" value="${esc(keep ?? (w?.label || ''))}"><button type="button" class="primary" data-mind-sheet="save">저장</button></div></div>`,
    onClick: button => {
      if (button.dataset.mindSheet !== 'save') return;
      const body = sheet.panel.querySelector('#mindWord').value.trim().slice(0, MAX.word), value = wordValue(body);
      if (!body) return;
      void sheet.close();
      if (value === v) return; // 그대로
      if (hasWord(body)) { notify(WORD_TAKEN); return; }
      const sent = w?.id ? patch('texts', w.id, {body}, {said: '저장했어요'}) : addTo('texts', {id: uid(), kind: 'word', slot: w ? w.slot : null, body, created_at: now().toISOString()}, {said: '저장했어요'});
      void sent.then(ok => {
        if (!ok) { if (top() === L) openWord(L, v, body); return; }
        // 오늘 고르던 낱말이면 고친 글로 이어 둔다(저장은 사용자가).
        if (v && S.mood.words.includes(v)) { S.mood.words = S.mood.words.map(x => x === v ? value : x); S.mood.dirty = true; renderHome(); }
      });
    }});
  const field = sheet.panel.querySelector('#mindWord');
  field?.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); sheet.panel.querySelector('[data-mind-sheet="save"]').click(); } });
  field?.focus({preventScroll: true});
}
function openOwn(L, keep = null, id = '') {
  const sheet = openBottomSheet({id: 'mindOwnSheet', label: '내 구절', html: `<div class="mind mind-sheet"><label class="mind-lb" for="mindOwnText">구절</label><textarea class="mind-ta" data-autogrow="8" id="mindOwnText" rows="3" maxlength="${MAX.own}">${esc(keep?.body || '')}</textarea>
    <label class="mind-lb" for="mindOwnSrc">누구 · 어디서</label><input class="mind-in" type="text" id="mindOwnSrc" maxlength="${MAX.source}" value="${esc(keep?.source || '')}">
    <div class="mind-footline"><span class="mind-sp"></span><button type="button" class="primary" data-mind-sheet="save">저장</button></div></div>`,
    onClick: button => {
      if (button.dataset.mindSheet !== 'save') return;
      const body = sheet.panel.querySelector('#mindOwnText').value.trim().slice(0, MAX.own), source = sheet.panel.querySelector('#mindOwnSrc').value.trim().slice(0, MAX.source);
      if (!body) return;
      void sheet.close(); L.view = 'kept';
      const sent = id ? patch('texts', id, {body, source: source || null}, {said: '저장했어요'}) : addTo('texts', {id: uid(), kind: 'own', body, source: source || null, created_at: now().toISOString()}, {said: '담았어요'});
      void sent.then(ok => { if (!ok && top() === L) openOwn(L, {body, source}, id); });
    }});
  sheet.panel.querySelector('#mindOwnText')?.focus({preventScroll: true});
}
// 고치는 겹 열기·저장: 저장하면 화면에는 바로, 실패하면 고치던 칸 그대로 다시 연다.
const formKey = (t, id) => `${t}:${id}`;
function openForm(t, id, fresh) { const key = formKey(t, id); if (!S.drafts.forms.has(key)) S.drafts.forms.set(key, fresh); push({t, id, d: S.drafts.forms.get(key)}); }
async function saveForm(L, send) {
  const key = formKey(L.t, L.id), draft = L.d, scope = scopeNow(), under = S.layers[S.layers.length - 2] || null;
  S.drafts.forms.delete(key); pop();
  const ok = await send();
  if (!ok && scope === scopeNow() && !S.drafts.forms.has(key)) { S.drafts.forms.set(key, draft); if (top() === under) push({t: L.t, id: L.id, d: draft}); }
  return ok;
}

// ── 동작 ──
function onInput(event) {
  const key = event.target.dataset?.mindBind;
  if (!key) return;
  if (key === 'mood') {
    S.mood.line = event.target.value; S.mood.dirty = true;
    const b = S.box?.querySelector('[data-mind="mood-save"]'), n = S.box?.querySelector('[data-mind-saved]');
    if (b) b.disabled = !(S.mood.words.length || S.mood.line.trim());
    if (n) n.textContent = '';
    return;
  }
  const L = top();
  if (!L) return;
  if (L.t === 'review') { L[key] = event.target.value; if (L.edit) S.drafts.edits.set(L.id, L.text); return; }
  if (L.d) L.d[key] = event.target.value;
  if (L.t === 'mood') { const b = layerEl.querySelector('[data-mind="md-save"]'); if (b) b.disabled = !(L.d.words.length || L.d.line.trim()); }
  if (L.t === 'pause') { const b = layerEl.querySelector('[data-mind="p-save"]'); if (b) b.disabled = !(L.d.said.trim() || L.d.reply.trim()); }
}
function onKey(event) {
  const t = event.target;
  if ((event.key === 'Enter' || event.key === ' ') && t.matches?.('[role="button"][data-mind]')) { event.preventDefault(); t.click(); return; }
  if (event.key === 'Enter' && !event.isComposing && t.id === 'mindDid') { event.preventDefault(); layerEl.querySelector('[data-mind="c-did-add"]')?.click(); }
  if (event.key === 'Enter' && !event.isComposing && t.dataset?.mindBind === 'mood') { event.preventDefault(); S.box?.querySelector('[data-mind="mood-save"]')?.click(); }
}
const copy = async text => { try { await navigator.clipboard.writeText(text); notify('복사했어요'); } catch { notify('복사하지 못했어요', {error: true}); } };
async function onClick(event) {
  const b = event.target.closest('[data-mind]');
  if (!b || b.disabled) return;
  const a = b.dataset.mind, v = b.dataset.v, L = top();
  const pauseOf = () => S.d.pauses.find(x => x.id === L?.id);
  switch (a) {
    case 'retry': S.state = 'idle'; renderHome(); await load(); render(); return;
    case 'back': pop(); return;
    case 'remind': {
      // 알림 켬(서버 설정, 기본 꺼짐). 알림 글은 고정 문장 하나뿐이다.
      const want = !S.remind;
      try { S.remind = await saveRemind(want, S.rt); } catch (error) { fail(error); return; }
      renderHome(); notify(S.remind ? `알림을 켰어요 · ‘${NOTICE_TEXT}’만 보여요` : '알림을 껐어요');
      window.dispatchEvent(new CustomEvent('kptu:mind-remind', {detail: {on: S.remind}}));
      return;
    }
    case 'open-pause': openPause(); return;
    case 'open':
      if (v === 'lines') { const first = nextLine('전체'); push({t: 'lines', cat: '전체', seen: first.seen, cur: first.id, view: 'one'}); }
      else push(v === 'practice' ? {t: v, cat: CATS[0][0]} : v === 'done' ? {t: v, d: (S.drafts.done ||= {what: '', did: [], next: '', outside: ''})} : {t: v});
      return;
    case 'review': push({t: 'review', id: v}); return;
    case 'mood-w': S.mood.words = toggle(S.mood.words, v); S.mood.dirty = true; renderHome(); return;
    case 'mood-save': {
      const row = moodRow(S.mood.words, S.mood.line, now());
      if (!row) return;
      const was = moodOf(row.day);
      S.mood.dirty = false;
      await commit(() => setMood(row.day, row), async () => { await inMoodTurn(() => saveMood(row, S.rt)); notify('적어 뒀어요'); }, () => { if (moodOf(row.day) === row) setMood(row.day, was); S.mood.dirty = true; });
      return;
    }
    case 'paste': try { const text = (await navigator.clipboard.readText()).slice(0, MAX.said); if (text) L.d.said = text; else return; } catch { notify('붙여넣지 못했어요', {error: true}); return; } break;
    case 'p-place': L.d.place = L.d.place === v ? '' : v; break;
    case 'p-first': L.d.first = toggle(L.d.first, v); break;
    case 'p-other': L.d.other = v; break;
    case 'p-unfair': L.d.unfair = !L.d.unfair; break;
    case 'p-line': L.d.reply = replyPicks(S.d.texts)[+v]?.text || L.d.reply; break;
    case 'p-when': L.d.when = v; break;
    case 'p-save': {
      const row = pauseRow(L.d, now());
      if (!row) return;
      if (L.id) {
        const id = L.id;
        if (!WHEN.some(w => w[0] === L.d.when)) delete row.review_at; // 다시 볼 때를 새로 고르지 않았으면 그대로
        await saveForm(L, () => patch('pauses', id, {...row, updated_at: now().toISOString()}, {said: '저장했어요'}));
        window.dispatchEvent(new CustomEvent('kptu:mind-changed'));
        return;
      }
      const whenText = labelOf(WHEN, L.d.when), draft = L.d, scope = scopeNow();
      S.drafts.pause = null;
      pop();
      const ok = await addTo('pauses', {id: uid(), ...row, outcome: null, final: '', helped: [], created_at: now().toISOString()}, {said: `넣어 뒀어요 · ${whenText} 뒤 다시 보기`});
      if (ok) window.dispatchEvent(new CustomEvent('kptu:mind-changed'));
      // 저장 실패: 쓴 글을 버리지 않는다 — 초안을 되살리고, 다른 겹을 열지 않았으면 쓰던 겹을 다시 연다.
      else if (scope === scopeNow() && !S.drafts.pause) { S.drafts.pause = draft; if (!S.layers.length) push({t: 'pause', d: draft}); }
      return;
    }
    case 'p-edit': { const p = pauseOf(); if (p) openForm('pause', p.id, {said: p.said, fact: p.fact, took: p.took, other: p.other, unfair: p.unfair, reply: p.reply, when: '', place: p.place || '', first: [...(p.first || [])]}); return; }
    case 'r-out': { const p = pauseOf(); if (p && p.outcome !== v) { await patch('pauses', p.id, {outcome: v, ...(p.outcome ? {} : {helped: [...(p.first || [])]}), updated_at: now().toISOString()}, {said: OUT[v]}); window.dispatchEvent(new CustomEvent('kptu:mind-changed')); } return; }
    case 'r-edit': { const p = pauseOf(); if (!p) return; L.edit = true; L.text = S.drafts.edits.get(p.id) ?? (p.final || p.reply); break; }
    case 'r-cancel': L.edit = false; S.drafts.edits.delete(L.id); break;
    case 'r-edit-save': {
      const p = pauseOf(); if (!p) return;
      L.edit = false;
      const ok = await patch('pauses', p.id, {outcome: 'edit', final: String(L.text || '').trim().slice(0, MAX.reply), ...(p.outcome ? {} : {helped: [...(p.first || [])]}), updated_at: now().toISOString()}, {said: OUT.edit});
      if (ok) { S.drafts.edits.delete(p.id); window.dispatchEvent(new CustomEvent('kptu:mind-changed')); }
      else if (S.layers.includes(L)) { L.edit = true; render(); } // 저장 실패: 고치던 글(L.text) 그대로 고치는 칸을 다시 연다
      return;
    }
    case 'r-help': { const p = pauseOf(); if (p) void patch('pauses', p.id, {helped: toggle(p.helped || [], v)}); return; }
    case 'copy': { const p = pauseOf(); if (p) void copy(p.outcome === 'edit' ? p.final : p.reply); return; }
    case 'p-del': { const id = L?.id; pop(); await removeRow('pauses', id); window.dispatchEvent(new CustomEvent('kptu:mind-changed')); return; }
    case 'c-did-add': { const el = layerEl.querySelector('#mindDid'), t = el.value.trim().slice(0, MAX.did); if (!t || L.d.did.length >= MAX.didCount) return; L.d.did = [...L.d.did, t]; renderLayer(); layerEl.querySelector('#mindDid')?.focus({preventScroll: true}); return; }
    case 'c-did-cand': if (L.d.did.length < MAX.didCount) L.d.did = [...L.d.did, v]; break;
    case 'c-did-del': L.d.did = L.d.did.filter((_, i) => i !== +v); break;
    case 'c-save': {
      const t = layerEl.querySelector('#mindDid')?.value.trim().slice(0, MAX.did);
      const row = controlRow({...L.d, did: t ? [...L.d.did, t] : L.d.did}, now());
      if (!row) return;
      if (L.id) {
        const {day, ...change} = row, id = L.id; // 적은 날은 그대로
        if (t) L.d.did = [...L.d.did, t].slice(0, MAX.didCount);
        await saveForm(L, () => patch('controls', id, change, {said: '저장했어요'}));
        return;
      }
      const draft = {...L.d, did: t ? [...L.d.did, t] : L.d.did}, blank = {what: '', did: [], next: '', outside: ''}, scope = scopeNow();
      L.d = S.drafts.done = blank;
      const ok = await addTo('controls', {id: uid(), ...row, created_at: now().toISOString()}, {said: '적어 뒀어요'});
      // 저장 실패: 쓴 글을 버리지 않는다 — 그사이 새로 적기 시작하지 않았으면 칸에 되살린다.
      if (!ok && scope === scopeNow() && S.drafts.done === blank && !blank.what && !blank.did.length && !blank.next && !blank.outside) { Object.assign(blank, draft); render(); }
      return;
    }
    case 'c-del': void removeRow('controls', v); return;
    case 'c-edit': { const c = S.d.controls.find(x => x.id === v); if (c) openForm('control', c.id, {what: c.what === '—' ? '' : c.what, did: [...(c.did || [])], next: c.next, outside: c.outside}); return; }
    case 'w-edit': openWord(L, v); return;
    case 'w-del': { const w = wordsOf(S.d.texts).find(x => x.v === v); if (w) { if (w.slot == null) void removeRow('texts', w.id); else void hideBuiltin('word', null, w.slot); } return; }
    case 'md-open': { const m = S.d.moods.find(x => x.day === v); if (m) openForm('mood', v, {words: [...(m.words || [])], line: m.line || ''}); return; }
    case 'md-w': L.d.words = toggle(L.d.words, v); break;
    case 'md-del': { const day = L.id; S.drafts.forms.delete(formKey('mood', day)); pop(); await removeMood(day); return; }
    case 'md-save': {
      const row = moodRow(L.d.words, L.d.line, now(), L.id), was = moodOf(L.id), today = L.id === dayKey(now()), mood = S.mood;
      if (!row) return;
      await saveForm(L, () => commit(() => { setMood(row.day, row); if (today) S.mood = {words: [...row.words], line: row.line, dirty: false}; }, async () => { await inMoodTurn(() => saveMood(row, S.rt)); notify('저장했어요'); }, () => { if (moodOf(row.day) === row) setMood(row.day, was); if (today) S.mood = mood; }));
      return;
    }
    case 'pr-cat': L.cat = v; break;
    case 'pr-edit': openPhrase(L, +v); return;
    case 'pr-copy': void copy(phrasesOf(L.cat, S.d.texts)[+v]?.text || ''); return;
    case 'ln-view': L.view = v; break;
    case 'ln-cat': L.cat = v; if (!linePool(v).includes(L.cur)) { const n = nextLine(v, L.seen, L.cur); L.cur = n.id; L.seen = n.seen; } break;
    case 'ln-next': { const n = nextLine(L.cat, L.seen, L.cur); L.cur = n.id; L.seen = n.seen; break; }
    case 'ln-keep': { const row = S.d.texts.find(t => t.kind === 'line' && t.line_id === L.cur); if (row) void removeRow('texts', row.id, '담은 말에서 뺐어요'); else void addTo('texts', {id: uid(), kind: 'line', line_id: L.cur, created_at: now().toISOString()}); return; }
    case 'ln-unkeep': { const row = S.d.texts.find(t => t.kind === 'line' && t.line_id === +v); if (row) void removeRow('texts', row.id, '담은 말에서 뺐어요'); return; }
    case 'ln-own': openOwn(L); return;
    case 'ln-own-edit': { const m = S.d.texts.find(t => t.id === v); if (m) openOwn(L, {body: m.body, source: m.source || ''}, m.id); return; }
    case 'ln-own-del': void removeRow('texts', v); return;
    default: return;
  }
  renderLayer();
}

// ── 바깥에서 부르는 것 ──
/** 생활 › 마음챙김 칸에 붙인다(life.js). 돌려줌 {enter}. */
export function mountMind(box, rt = window.KPTURuntime) {
  S.rt = rt; S.box = box;
  if (!box.dataset.mindBound) { box.dataset.mindBound = '1'; box.addEventListener('click', onClick); box.addEventListener('input', onInput); box.addEventListener('keydown', onKey); }
  return {enter: enterMind};
}
// 표가 없거나 서버가 거절한 작업공간: 이 칸에 머물지 않고 홈으로. 화면 바꾸기가 아직 끝나지 않았으면(라우터가 옮기는 중) 끝났다는 알림
// (kptu:view-changed, 아래)에서 다시 본다.
function leaveIfMissing() { if (S.state === 'missing' && window.KPTURouter?.current === 'mind') window.KPTURouter.go?.('home', {source: 'delegated'}); }
/** 칸에 들어올 때마다: 새로 읽고 그린다. 서버가 거절하거나 표가 없으면 아무것도 그리지 않고 홈으로. */
export async function enterMind() {
  renderHome();
  const state = await load({fresh: S.state === 'ready'});
  renderHome();
  leaveIfMissing();
  return state;
}
/** 잠깐 멈춤 적기 겹을 연다(첫 화면 [멈춤]). */
async function openPause() {
  if (top()?.t === 'pause') return true;
  if (S.state !== 'ready' && await load() !== 'ready') { if (S.state === 'failed') notify('불러오지 못했어요', {error: true}); return false; }
  push({t: 'pause', d: (S.drafts.pause ||= newPause())});
  return true;
}
/** 다시 볼 글 하나를 연다(다시 볼 때 알림의 [보기] — mind-remind.js가 이 화면으로 온 뒤에 부른다). 받아 둔 것에 없으면 새로 읽고 본다. */
export async function openReview(id) {
  const has = () => S.d.pauses.some(p => p.id === id);
  if (S.state !== 'ready' || !has()) await load({fresh: S.state === 'ready'});
  if (S.state !== 'ready' || !has()) return false;
  push({t: 'review', id});
  return true;
}
// Esc = 맨 위 겹 하나 닫기(아래 창·확인창이 열려 있으면 그쪽이 먼저 받는다).
window.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || !top() || document.querySelector('dialog[open], .kptu-ask')) return;
  event.preventDefault(); pop();
});
// 다른 화면으로 가면 겹을 닫는다(겹은 보던 화면 위의 한 겹이다). 로그인한 사람·작업공간이 바뀌면 받은 것을 버린다.
// 이 알림은 같은 사람의 로그인 이어 가기(약 1시간마다)에도 온다 — 그때는 쓰던 글·열린 겹을 그대로 둔다.
window.addEventListener('kptu:view-changed', event => { if (S.layers.length) closeAll(); if (event.detail?.view === 'mind') leaveIfMissing(); });
window.addEventListener('kptu:session-changed', () => { if (S.scope === scopeNow()) return; S.scope = scopeNow(); S.drafts = noDrafts(); closeAll(); S.state = 'idle'; S.d = {pauses: [], controls: [], moods: [], texts: []}; S.mood = {words: [], line: '', dirty: false}; if (S.scope.split(':')[1] && window.KPTURouter?.current === 'mind') void enterMind(); else renderHome(); });
// 화면 불러오기(view-loader mind)가 기다리는 첫 그림 약속: life.js가 만든 자리에 붙고, 자료를 다 받은 뒤 한 번 그린다.
const firstBox = typeof document !== 'undefined' ? document.querySelector('#mindView [data-life-mind]') : null;
window.__KPTU_MIND_READY__ = firstBox ? (mountMind(firstBox), load().then(() => { renderHome(); })) : null;
