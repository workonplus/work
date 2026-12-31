import {waitHtml, emptyHtml, failHtml} from './wait-state.js';
import {createMemoSlots, memoSlotHtml} from './memo-thread.js'; // S69-95: 소식 원문 아래 메모 칸
// 텔레그램 요약 화면(?view=telegram). 이미 만들어 둔 요약의 방·날 하나를 보인다(요청 5420, 2026-12-31 사용자 결정, docs/design/tg-ai-off.md 7절).
// 메뉴가 없고 목록도 없다. 찾기·메모·밑줄·날짜 기록·주요 인물·잊지 말기의 옛 줄을 누르면 source-open.js가 그 방·날로 연다(뒤로가기 한 번 = 누른 자리).
// 이 모듈이 #telegramView의 유일한 renderer다: ← 방 이름 [텔레그램에서 열기], ‹ 날짜 ›(그 방의 요약이 있는 앞뒤 날), 그날 요약, 그날 소식(시각·원문 n·⋯).
// 소식 줄은 눌러 원문을 펼치고 ⋯ 메뉴(고정·복사·요약 수정·조직 연결)만 있다. 새 요약은 더 생기지 않는다. 대화 사본을 앱에 두지 않으므로 요약이 없는 날은 볼 것이 없다.
// 방의 뉴스방·AI 방과 보낸 사람 이름 목록은 내 프로필 › 텔레그램 방·이름(tg-room-settings.js)이 맡는다.
// 읽기: DB 함수 app_feed_room_day_lines + 소유자 읽기 표(feed-data.js), 규칙은 tg-day-model.mjs.
import './enter-save.js';
import {createAnchoredMenu, keepMenus} from './anchored-menu.js';
import {hhmm, dayLabel, telegramLines, roomTone, kstDay} from './feed-model.mjs';
import {readRaw, readOrganizations, setPinned, scopeOf, readRoomDayLines, readRoomDay, readSideDays, readSummaryEdits, editSummary} from './feed-data.js';
import {summaryCopyText} from './summary-copy-model.mjs';
import {copyButtonHtml, copySummary} from './summary-copy.js';
import {copyText} from './copy-text.js';
import {esc, newLinkBox, linkBoxHtml, openOrgPicker, saveLinkBox, orgName} from './feed-link.js';
import {askConfirm} from './small-notice.js';
import {bindSelectZone} from './text-select-bar.js';
import {paintMarks, bindMarks, sourceMarks, markActions, loadHighlights, onHighlights, noteFromSelection, revealMark} from './text-highlights.js';
import {rawRows, cleanName, linkKey, NAME_ERROR_TEXT, SENDER_FAIL_TEXT} from './tg-sender-model.mjs';
import {createSenderStore} from './tg-sender-store.js';
import {setSenderName, mergeSenders} from './tg-sender-data.js';
import {lineOf, rdKey, splitRdKey, daySummary, openTarget, COPY_NOTE,
  SUMEDIT, SUMEDIT_TEXT, editMap, itemTarget, itemSummary, isItemEdited, applyLineEdit, dayEdit, cleanSummaryInput, cleanDayInput, dayPatch, sumEditErrorText, linesToText, rawFoldable, rawMoreKey} from './tg-day-model.mjs';
import {fitAll} from './auto-grow.js'; // UI-줄입력늘어나기

const rt = window.KPTURuntime;
const $ = sel => document.querySelector(sel);
const pc = window.matchMedia('(min-width:761px)');
const MORE = '<span class="more-dots" aria-hidden="true">⋯</span>';

// state.sel: 보고 있는 방·날 {room, day}. state.open: 원문을 펼친 소식 ID. state.dcache: 이번 접속에서 읽은 방·날(메모리만).
let state = fresh(), run = 0, editLayer = null;
function fresh() { return {owner:'', sel:null, orgs:[], mine:new Set(), open:new Set(), more:new Set(), dcache:new Map(), raw:new Map(), link:null, sedit:null, edits:null, se:null, note:'', status:'', busy:false}; }

function install() {
  if ($('#telegramView')) return;
  $('#appView')?.insertAdjacentHTML('beforeend', `<section id="telegramView" class="view-panel feed-view hidden" aria-labelledby="tgTitle"><h2 id="tgTitle" class="a11y-only">텔레그램 요약</h2><div class="feed-list" id="tgDetail"></div></section>`);
}
install();
// S53-5 NEWS-밑줄모으기: 소식 원문([data-tg-raw])에서 글을 고르면(끌기·⋯ [원문 모두 선택]) 하단바 위 공용 줄 [형광펜 여덟 색][메모][⋯](text-select-bar.js).
// 출처 = 방 이름·시각. 저장한 밑줄은 원문을 그린 뒤 칠하고(text-highlights.js paintMarks), 누르면 메모·노트로·복사·지우기.
const tgSource = el => { const r = itemOf(el.closest('[data-tg-di]')?.dataset.tgDi || ''); return r ? {type:'telegram', id:r.id, title:oneLineOf(r.room_label) || '텔레그램', media:'텔레그램', date:r.occurred_at || null, url:''} : null; };
bindSelectZone($('#telegramView'), {zone:'[data-tg-raw]', source:tgSource, onNote:noteFromSelection, marks:markActions});
bindMarks($('#telegramView'));
// 원문 칸마다 그 소식의 밑줄을 칠한다(글자 마디만 감쌈).
function paintTgMarks(box) { for (const el of box?.querySelectorAll('[data-tg-di] [data-tg-raw]') || []) paintMarks(el, sourceMarks('telegram', el.closest('[data-tg-di]').dataset.tgDi)); }
onHighlights(() => { const box = $('#tgDetail'); if (state.sel) { paintTgMarks(box); revealTg(box); } });
// S61-51a: 밑줄 줄에서 연 소식(reveal = 밑줄 id). 원문이 그려지고 밑줄이 칠해지면 그 자리로 한 번 옮기고 잠깐 밝힌다.
// 그 밑줄이 6줄 접힘 안이면 그 줄을 펼친 뒤 옮긴다. 다른 방·날을 열면 잊는다.
let reveal = '';
function revealTg(box) {
  if (!reveal || !box) return;
  const m = box.querySelector(`[data-tg-raw] mark.hl-mark[data-hl-id="${CSS.escape(reveal)}"]`), t = m?.closest('.feed-rt');
  if (!m) return;
  const more = t?.classList.contains('is-fold') && !t.classList.contains('is-more') ? t.nextElementSibling?.dataset?.tgRtMore : '';
  if (more) { state.more.add(more); paintDetail(); return; } // 다시 그리면 이 함수가 다시 불린다
  if (revealMark(m.closest('[data-tg-raw]'), reveal)) reveal = '';
}
const view = () => $('#telegramView');
const itemOf = id => { for (const d of state.dcache.values()) { const r = d.items?.find(x => x.id === id); if (r) return r; } return null; };
const dayOf = (room, day) => state.dcache.get(rdKey(room, day)) || null;
const lineAt = (room, day) => dayOf(room, day)?.line || null;
const selKey = () => (state.sel ? rdKey(state.sel.room, state.sel.day) : '');
const detailOf = () => (state.sel ? dayOf(state.sel.room, state.sel.day) : null);
// TG-요약고치기: edits = 고친 요약(Map) 또는 null(표를 읽지 못함: 고치기 입구를 보이지 않는다). se = 열려 있는 고치기 상자 {kind:'item'|'day', ...}.
const editsOn = () => state.edits instanceof Map;
const sumOf = r => itemSummary(r, state.edits);
const lineView = l => applyLineEdit(l, state.edits);

// ---------- data
// 보낸 사람 이름표(tg-sender-store.js): 사람 줄은 화면을 열 때, 방·날 줄은 펼친 원문의 날만 읽는다.
const names = createSenderStore({rt});
const reloadSenders = () => names.refresh(rt, {keep:true});
// 방·날과 상관없는 재료(고친 요약·조직·사람)는 화면에 들어올 때 한 번.
let baseWait = null;
function readBase() {
  return baseWait ||= (async () => {
    const st = state, [edits, orgs] = await Promise.all([readSummaryEdits(rt).then(editMap).catch(() => null), readOrganizations(rt).catch(() => ({orgs:[], mine:new Set()})), names.refresh(rt)]);
    if (st === state) Object.assign(state, {edits, orgs:orgs.orgs, mine:orgs.mine});
  })();
}
// 지금 보는 날을 새로 읽는다(그사이 다른 곳에서 바뀜).
function reloadDay() { const s = state.sel; if (!s) return Promise.resolve(); state.dcache.delete(rdKey(s.room, s.day)); return loadDay(s.room, s.day); }
// 방·날 하나를 읽어 한 번에 그린다(소식·요약 묶음·방 줄·앞뒤 날을 함께 기다린다 — 단추가 나중에 켜졌다 꺼지지 않게). 못 읽은 날은 다시 열면 다시 읽는다.
function loadDay(room, day) {
  const key = rdKey(room, day), was = state.dcache.get(key);
  if (was?.items) return Promise.resolve();
  if (was?.loading) return was.wait;
  const me = run, box = {loading:true};
  state.dcache.set(key, box);
  return box.wait = (async () => {
    let got;
    try {
      const [d, lines, nb] = await Promise.all([readRoomDay(room, day, rt), readRoomDayLines([[day, day]], rt), readSideDays(room, day, rt), readBase()]);
      got = {...d, nb, line:lineOf(lines.find(r => r?.room_key === room && r.day === day))};
    } catch { got = {error:true}; }
    if (me !== run) return;
    state.dcache.set(key, got);
    if (selKey() === key) paintDetail();
  })();
}

// 읽는 중인 원문은 같은 약속을 돌려준다(⋯ [원문 복사]·[원문 모두 선택]이 다 읽기를 기다림, S52-39). 이 탭 메모리만.
const rawWait = new Map();
// 이름 없는 사람이 있는 원문이면 [이름 붙이기] 상자의 칩 재료를 미리 읽어 둔다(누르면 바로, 칩까지 한 번에 열리게).
function warmChips(at, text) { if (at && text && names.canName(at.room_key, at.day) && rawRows(telegramLines(text), names.index(), at.room_key, at.day, {canName:true}).some(l => l.tag)) void names.ensureRecent(); }
function loadRaw(id) {
  if (state.raw.has(id) && !state.raw.get(id).error) return rawWait.get(id) || Promise.resolve(); // 못 읽은 것은 읽은 것이 아니다 — 다시 펴면 다시 읽는다
  const raws = state.raw;
  raws.set(id, {loading:true});
  const p = (async () => {
    // 그 방·그 날의 이름표를 함께 기다려 한 번에 그린다(A로 보였다가 이름으로 바뀌지 않게).
    const at = itemOf(id), named = names.ensureDay(at?.room_key, at?.day);
    try { const r = await readRaw(id, rt); await named; raws.set(id, {raw_text:r?.raw_text || null}); warmChips(at, r?.raw_text); }
    catch { raws.set(id, {error:true}); }
    rawWait.delete(id);
    if (state.raw === raws && state.open.has(id)) paintDetail();
  })();
  rawWait.set(id, p);
  return p;
}

// ---------- paint (the only renderer of #telegramView)
let tgMenus = [];
const TG_SPOT = {attrs:['data-tg-more'], zones:['#tgDetail']}; // 다시 그려도 열린 ⋯ 메뉴는 같은 줄의 새 칸에 붙는다(공용 keepMenus)
const paintDetail = () => keepMenus(tgMenus, TG_SPOT, paintNow);
const statusHtml = () => esc(state.status);
const labelNow = () => lineAt(state.sel?.room, state.sel?.day)?.room_label || detailOf()?.items?.[0]?.room_label || '';
function paintNow() {
  const box = $('#tgDetail'), sel = state.sel; if (!box) return;
  // 고른 날이 없으면(주소만 열었을 때) 어디서 여는지 한 줄. 화면이 숨어 있는 동안에는 비워 둔다.
  if (!sel) { box.innerHTML = window.KPTURouter?.current === 'telegram' ? emptyHtml('지난 요약은 찾기에서 열어요', {attrs:'data-tg-empty="none"'}) : ''; return; }
  const d = detailOf(), label = labelNow() || (d && !d.loading ? '텔레그램 방' : '');
  const back = pc.matches ? '' : '<button type="button" class="back-text" data-tg-back>‹ 뒤로</button>';
  const dedit = dayEdit(state.edits, sel.room, sel.day), sum = d?.items ? daySummary(d.parts, d.items, {partsKnown:d.parts !== null, edit:dedit}) : null;
  const head = `<div class="feed-detail-head">${back}<span class="feed-detail-name feed-r${roomTone(sel.room)}"><span class="feed-rn">${esc(label)}</span></span>${sum ? openLinkHtml(d.line, sum) : ''}</div>`;
  const step = (to, name, mark) => `<button type="button" class="feed-nav" data-tg-nav="${to}" aria-label="${name}"${d?.nb?.[to] ? '' : ' disabled'}>${mark}</button>`;
  const nav = `<div class="feed-daynav">${step('prev', '이전 요약', '‹')}<span class="feed-navday" data-tg-navday>${esc(dayLabel(sel.day))}</span>${step('next', '다음 요약', '›')}</div>`;
  const note = state.note ? `<p class="feed-notice" role="status" data-tg-note>${esc(state.note)}</p>` : '';
  box.innerHTML = `${head}${nav}${note}<div class="feed-detail" data-tg-detail="${esc(selKey())}">${dayBodyHtml(sel.room, sel.day, d, sum, dedit)}<p class="feed-status" data-tg-detail-status role="status">${statusHtml()}</p></div>`;
  mountTgMemos(box); paintTgMarks(box); fitRawFolds(box); revealTg(box); fitAll(box); // UI-줄입력늘어나기: 한 줄 고치기 칸은 글 전체가 보이게
  window.dispatchEvent(new CustomEvent('kptu:where-item', {detail:{view:'telegram', name:pc.matches ? label || null : null}}));
}
function openLinkHtml(line, summary) {
  const t = openTarget({room_key:state.sel.room, chat_username:line?.chat_username, open_ref:summary?.openRef});
  if (t.kind === 'link') return `<a class="feed-open" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer" data-tg-openlink>텔레그램에서 열기</a>`;
  return '<button type="button" class="feed-open" data-tg-opencopy>텔레그램에서 열기</button>';
}
// 몸통: 요약 상자(고치기·복사) + 그날 소식 줄.
function dayBodyHtml(room, day, d, sum, dedit) {
  if (!d || d.loading) return waitHtml({rows:4});
  if (d.error) return failHtml({retry:'data-tg-retry', text:'이 날의 요약을 불러오지 못했어요'});
  if (sum.kind === 'none') return emptyHtml('요약 없음', {attrs:'data-tg-empty="day"'});
  const key = rdKey(room, day), editing = state.se?.kind === 'day' && state.se.room === room && state.se.day === day;
  const lines = editing ? sumeditHtml(state.se) : `${sum.shown.map(t => `<p class="feed-dl">${esc(t)}</p>`).join('')}${sum.rest.length ? `<details class="feed-sumrest"><summary>더 보기</summary>${sum.rest.map(t => `<p class="feed-dl">${esc(t)}</p>`).join('')}</details>` : ''}`;
  const old = sum.kind === 'titles' && sum.old ? ' <span class="feed-badge" data-tg-old>AI 요약 이전 날</span>' : '', mark = dedit ? ' <span class="feed-edited">수정됨</span>' : '';
  const pen = editsOn() && !editing ? `<button type="button" class="copy-mini" data-tg-sumedit-day="${esc(key)}" data-ctx-read-item="수정" data-ctx-read-icon="edit" aria-label="요약 수정" title="요약 수정"><span aria-hidden="true">✎</span></button>` : '';
  return `<div class="feed-daybox" data-tg-daybox data-ctx-read data-kind="${sum.kind}"><div class="feed-k-row"><p class="feed-k">${day === kstDay() ? '오늘 요약' : '그날 요약'}${old}${mark}</p><span class="feed-k-btns">${pen}${editing ? '' : copyButtonHtml(`data-tg-daycopy="${esc(key)}" data-ctx-read-item="복사" data-ctx-read-icon="copy"`)}</span></div>${lines}</div>`
    + (d.items.length ? `<div class="feed-ditems">${d.items.map(itemHtml).join('')}</div>` : '');
}

// 고치기 상자(그 자리에서 입력으로 바뀜): 아래 오른쪽 [취소][저장 Ctrl+↵], 아래 왼쪽 작은 [AI 원래 요약으로](고친 값이 있을 때만).
function sumeditHtml(se) {
  const dis = se.busy ? ' disabled' : '';
  const head = se.kind === 'day' ? `<textarea rows="1" class="feed-edit-input" data-tg-se-head data-autogrow data-enter-field="single" autocomplete="off" aria-label="목록에 보이는 한 줄" placeholder="목록에 보이는 한 줄 (${SUMEDIT.HEADLINE_MAX}자까지)"${dis}>${esc(se.headline)}</textarea>` : '';
  const rows = se.kind === 'day' ? Math.min(10, Math.max(4, se.value.split('\n').length + 1)) : 3;
  const area = `<textarea data-autogrow class="feed-edit-input feed-se-area" data-tg-se-text rows="${rows}" aria-label="${se.kind === 'day' ? '그날 요약 (한 줄에 요약 한 줄)' : '요약'}" autocomplete="off"${dis}>${esc(se.value)}</textarea>`;
  const orig = se.edited ? `<button type="button" class="feed-text-btn feed-se-orig" data-tg-se-orig${dis}>초안으로 되돌리기</button>` : '';
  return `<div class="feed-se" data-tg-se data-enter-save="[data-tg-se-save]">${head}${area}<div class="feed-se-actions">${orig}<span class="feed-status" role="status">${esc(se.status)}</span><button type="button" class="feed-small" data-tg-se-cancel${dis}>취소</button><button type="button" class="feed-small primary" data-tg-se-save${dis}>저장</button></div></div>`;
}
// S69-95 NOTE-메모넓히기: 펼친 소식 한 건의 원문 아래 메모 칸(노트·저장한 글과 같은 부품, memo-thread.js createMemoSlots — 다시 그려도 같은 칸).
// 원문 제목 사본은 방 이름 · 소식 한 줄. 이 화면은 운영자 기능(서버 허용 표)일 때만 열리고, 메모 표도 넣을 때 같은 검사를 한다(DB 20261125060000).
const tgMemos = createMemoSlots({cls:'tg-memos'});
function mountTgMemos(box) {
  tgMemos.mount(box, key => {
    const id = key.startsWith('telegram:') ? key.slice(9) : '', r = id ? itemOf(id) : null;
    return r ? {type:'telegram', id:r.id, title:[oneLineOf(r.room_label) || '텔레그램', sumOf(r) || r.title || ''].filter(Boolean).join(' · ')} : null;
  });
}
function itemHtml(r) {
  if (state.se?.kind === 'item' && state.se.id === r.id) return `<div class="feed-di is-open" data-tg-di="${esc(r.id)}"><div class="feed-di-row"><span class="feed-at">${esc(hhmm(r.occurred_at))}</span><div class="feed-se-wrap">${sumeditHtml(state.se)}</div></div></div>`;
  const on = state.open.has(r.id);
  const body = on ? `${state.link?.rowId === r.id ? linkBoxHtml(state.link, state.orgs, 'tg') : ''}${rawHtml(r)}${memoSlotHtml('telegram', r.id, 'tg-memo-slot')}` : '';
  return `<div class="feed-di${on ? ' is-open' : ''}" data-tg-di="${esc(r.id)}"><div class="feed-di-row"><span class="feed-at">${esc(hhmm(r.occurred_at))}</span><button type="button" class="feed-dib" data-tg-open="${esc(r.id)}" aria-expanded="${on}"><span class="feed-tx">${esc(sumOf(r) || r.title || '')}</span><span class="feed-ft"><span>원문 ${Number(r.raw_count) || 0}</span>${isItemEdited(r, state.edits) ? '<span class="feed-edited">수정됨</span>' : ''}${r.pinned_at ? '<span class="feed-pin">고정</span>' : ''}${r.organization_id ? `<span>${esc(orgName(state.orgs, r.organization_id) || '')}</span>` : ''}</span></button><button type="button" class="feed-more" data-tg-more="${esc(r.id)}" aria-haspopup="true" aria-expanded="false" aria-label="소식 메뉴">${MORE}</button></div>${body}</div>`;
}
function rawHtml(r) {
  const raw = state.raw.get(r.id);
  if (!raw || raw.loading) return waitHtml({rows:3});
  if (raw.error) return failHtml({retry:'data-tg-raw-retry', text:'원문을 불러오지 못했어요'});
  if (!raw.raw_text) return emptyHtml('원문 없음 · 원본은 Drive');
  const canName = names.canName(r.room_key, r.day), rows = rawRows(telegramLines(raw.raw_text), names.index(), r.room_key, r.day, {canName});
  const editing = state.sedit?.kind === 'raw' && state.sedit.rowId === r.id ? state.sedit.label : '';
  return `<div class="feed-raw${canName ? ' feed-raw-wide' : ''}" data-tg-raw>${rows.map((l, i) => rawLineHtml(l, editing, rawMoreKey(r.id, i))).join('')}</div>`;
}
// 한 줄: 시간 · 말한 사람(이름 > 나 > 수집기 이름 > A) · 글. 이름 없는 라벨의 그 날 첫 줄에만 [이름 붙이기]. 편집 중이면 그 줄 바로 아래에 이름 상자.
// 접기 후보 중 실제로 6줄 안에 다 들어간 글(폴드 펼침 폭, PC 세 칸)은 [더보기]를 감춘다. 그린 직후 같은 그리기 안에서 한 번 잰다.
function fitRawFolds(box) {
  for (const b of box.querySelectorAll('[data-tg-rt-more][aria-expanded="false"]')) {
    const t = b.previousElementSibling;
    if (t && t.scrollHeight <= t.clientHeight + 1) { b.hidden = true; t.classList.remove('is-fold'); }
  }
}
// TG-원문폰배치: 폰(760px 이하)에서는 '시각 · 이름' 작은 한 줄 아래 글이 화면 폭 전체. 긴 글은 6줄로 접고 [더보기](펼친 상태는 state.more, 메모리만). PC는 세 칸 그대로.
function rawLineHtml(l, editing, moreKey) {
  const k = l.shown.kind, cls = `feed-who${k === 'label' ? '' : ' is-named'}${k === 'self' ? ' is-self' : ''}${l.same ? ' is-same' : ''}`;
  const fold = rawFoldable(l.text), more = fold && state.more.has(moreKey);
  const tag = l.tag ? `<button type="button" class="feed-whotag" data-tg-name-open="${esc(l.who)}" aria-label="${esc(l.who)} 이름 붙이기">이름 붙이기</button>` : '';
  const row = `<div class="feed-rm"><span class="feed-at">${esc(l.at)}</span><span class="${cls}" title="${esc(l.shown.text)}">${esc(l.shown.text)}${tag}</span><span class="feed-rt${fold ? ` is-fold${more ? ' is-more' : ''}` : ''}">${esc(l.text)}</span>${fold ? `<button type="button" class="feed-rt-more" data-tg-rt-more="${esc(moreKey)}" aria-expanded="${more}">${more ? '접기' : '펼치기'}</button>` : ''}</div>`;
  return l.tag && editing === l.who ? row + sboxHtml() : row;
}

// ---------- 원문 줄의 [이름 붙이기] (TG-발언자이름). 사람 목록 관리는 내 프로필 › 텔레그램 방·이름(tg-room-settings.js).
function sboxHtml() {
  const e = state.sedit; if (!e) return '';
  const chips = names.chips(e.excludeId);
  const chipHtml = chips.length ? `<div class="feed-chips" role="group" aria-label="이미 있는 사람">${chips.map(c => `<button type="button" class="ds-chip feed-chip" data-tg-sbox-chip="${esc(c.id)}" aria-pressed="${c.id === e.chipId}"${e.busy ? ' disabled' : ''}>${esc(c.text)}</button>`).join('')}</div>` : '';
  const scope = e.keyed ? '<span class="feed-scope">같은 사람의 다른 소식에도 보입니다</span>' : '<span class="feed-scope is-one">이 방 이 날 소식에만 적용돼요</span>';
  return `<div class="feed-sbox" data-tg-sbox data-enter-save="[data-tg-sbox-save]"><p class="feed-sbox-title">${esc(e.title)}</p>${scope}
<input type="text" class="feed-edit-input" data-tg-sbox-input value="${esc(e.value)}" placeholder="${e.allowEmpty ? '비우면 직접 붙인 이름을 삭제해요' : '이름 (40자까지)'}" aria-label="이름" autocomplete="off"${e.busy ? ' disabled' : ''}>${chipHtml}
<div class="feed-link-actions"><span class="feed-status" role="status">${esc(e.status)}</span><button type="button" class="feed-small" data-tg-sbox-cancel${e.busy ? ' disabled' : ''}>취소</button><button type="button" class="feed-small primary" data-tg-sbox-save${e.busy ? ' disabled' : ''}>저장</button></div></div>`;
}
async function startRawEdit(label, id) {
  const r = itemOf(id); if (!r || !names.canName(r.room_key, r.day) || state.busy) return;
  const me = run, sel = state.sel; await names.ensureRecent(); // 칩까지 한 번에(원문을 펼칠 때 미리 읽어 거의 늘 바로)
  if (me !== run || state.busy || state.sel !== sel || !state.open.has(id)) return;
  const sender = names.index()?.byLink.get(linkKey(r.room_key, r.day, label)) || null;
  state.sedit = {kind:'raw', rowId:r.id, room_key:r.room_key, day:r.day, label, title:`${label}에 이름 붙이기`, value:'', chipId:'', keyed:!!sender?.keyed, excludeId:sender?.id || '', allowEmpty:false, status:'', busy:false};
  editLayer ||= window.KPTURouter?.layer?.open('telegram-sender-edit', {close:() => { editLayer = null; if (state.sedit?.kind === 'raw') { state.sedit = null; paintDetail(); } return true; }}) || null;
  paintDetail(); $('#tgDetail [data-tg-sbox-input]')?.focus({preventScroll:false});
}
// 이름 상자를 닫는다(저장하지 않음). 폰의 뒤로가기도 같은 길로 닫힌다.
function endEdit() { state.sedit = null; const l = editLayer; editLayer = null; l?.close(); }
function cancelPanel() { endEdit(); paintDetail(); $('#tgDetail [data-tg-name-open]')?.focus({preventScroll:true}); }

function saveName() {
  const e = state.sedit; if (!e || e.busy || state.busy) return;
  const c = cleanName(e.value), clear = e.allowEmpty && !String(e.value).trim();
  if (!c.ok && !clear) { e.status = NAME_ERROR_TEXT[c.error]; paintDetail(); return; }
  e.busy = true; e.status = ''; paintDetail();
  return guarded(async current => {
    const res = await setSenderName(e.room_key, e.day, e.label, clear ? '' : c.name, rt); if (!current()) return;
    if (!res.ok) { e.busy = false; e.status = SENDER_FAIL_TEXT[res.error] || SENDER_FAIL_TEXT.REFUSED; if (res.error === 'GONE' || res.error === 'UNKNOWN') await reloadSenders(); return; }
    // 이미 있는 사람을 칩으로 골랐고 이번에 새로 생긴 열쇠 없는 사람이면 그 사람에게 합친다(열쇠가 사라질 일이 없는 경우만).
    let note = '';
    if (!clear && e.chipId && res.keyed === false && res.id && res.id !== e.chipId) { const m = await mergeSenders(res.id, e.chipId, rt); if (!current()) return; if (!m.ok) note = ' 같은 사람으로 묶지는 못했어요.'; }
    const ok = await reloadSenders(); if (!current()) return;
    state.sedit = null; const l = editLayer; editLayer = null; l?.close();
    state.status = (clear ? '직접 붙인 이름을 삭제했어요.' : '이름을 붙였어요.') + note + (ok ? '' : ' 목록은 다시 불러오지 못했어요.');
  }).then(() => { if (!state.sedit) $('#tgDetail [data-tg-more]')?.focus({preventScroll:true}); });
}

// ---------- actions
// 주소 키 rday = '방:날짜'(라우터 PLACE_VALUE 모양). 새로고침이 같은 날을 다시 연다.
const pickDay = (room, day) => { const v = `${room}:${day}`; return /^[A-Za-z0-9_.:-]{1,80}$/.test(v) ? v : null; };
const splitPickDay = v => { const s = String(v || ''), at = s.lastIndexOf(':'); return at > 0 ? splitRdKey(`${s.slice(0, at)}|${s.slice(at + 1)}`) : null; };
// 방·날 하나를 연다. item: 열자마자 원문을 펼칠 소식.
function select(room, day, item = '') {
  if (state.link && !dropLink(() => void select(room, day, item))) return Promise.resolve();
  if (state.sedit) endEdit();
  reveal = '';
  Object.assign(state, {sel:{room, day}, status:'', note:'', open:new Set(item ? [item] : []), more:new Set(), link:null, se:null});
  if (state.dcache.get(rdKey(room, day))?.error) state.dcache.delete(rdKey(room, day));
  window.KPTURouter?.setPlace?.('telegram', {rday:pickDay(room, day)});
  const wait = loadDay(room, day);
  paintDetail(); $('#tgDetail [data-tg-back]')?.focus({preventScroll:true});
  return wait.then(() => (item && state.sel?.room === room && state.sel.day === day ? loadRaw(item) : undefined));
}
// ‹ ›: 그 방에서 요약이 있는 앞뒤 날.
function navDay(dir) {
  const day = detailOf()?.nb?.[dir]; if (!day || state.busy) return;
  void select(state.sel.room, day); $(`#tgDetail [data-tg-nav="${dir}"]`)?.focus({preventScroll:true});
}
function goBack() {
  if (state.link && !dropLink(goBack)) return;
  if (history.length > 1) history.back(); else window.KPTURouter?.go?.('home');
}

// 쓰던 요약이 있으면 작은 확인창으로 묻는다. 화면을 멈추지 않으므로 일단 false(닫지 않음)를 돌려주고, [버리기]면 버린 뒤 again()으로 같은 동작을 다시 한다.
function dropLink(again) { const link = state.link, r = itemOf(link?.rowId), changed = link && r && link.summary.trim() !== newLinkBox(r).summary.trim(); if (changed) { void askConfirm(document.activeElement, {text:'쓰던 요약을 저장하지 않을까요?', ok:'저장 안 함', danger:true}).then(ok => { if (!ok || state.link !== link) return; state.link = null; if (again) again(); else paintDetail(); }); return false; } state.link = null; return true; }
const replaceRow = saved => {
  for (const d of state.dcache.values()) if (d.items) d.items = d.items.map(r => r.id === saved.id ? {...r, ...saved} : r);
};
async function guarded(fn) {
  if (state.busy) return; const owner = scopeOf(rt); state.busy = true;
  try { await fn(() => owner === scopeOf(rt)); } finally { state.busy = false; if (owner === scopeOf(rt)) paintDetail(); }
}
const gone = () => { state.status = '이 소식이 그사이 사라졌어요. 다시 불러왔어요.'; return reloadDay(); };
function pin(r) {
  return guarded(async current => {
    try {
      const saved = await setPinned(r.id, !r.pinned_at, rt); if (!current()) return; if (!saved) return void await gone();
      replaceRow(saved);
      state.status = saved.pinned_at ? '고정했어요.' : '고정을 풀었어요.';
    } catch { if (current()) state.status = '저장하지 못했어요. 다시 시도해 주세요.'; }
  });
}
const tgText = r => summaryCopyText({title:r.room_label, meta:[dayLabel(r.day), hhmm(r.occurred_at)].filter(Boolean).join(' '), body:[sumOf(r)]});
const dayText = (key = '') => {
  const k = splitRdKey(key), sel = k ? {room:k.room, day:k.day} : state.sel, d = sel ? dayOf(sel.room, sel.day) : null; if (!d?.items || !sel) return '';
  return summaryCopyText({title:lineAt(sel.room, sel.day)?.room_label || d.items[0]?.room_label || '', meta:dayLabel(sel.day), body:daySummary(d.parts, d.items, {partsKnown:d.parts !== null, edit:dayEdit(state.edits, sel.room, sel.day)}).lines});
};
const say = text => { state.status = text; for (const el of view()?.querySelectorAll('[data-tg-status],[data-tg-detail-status]') || []) el.innerHTML = statusHtml(); };
const copyTg = (text, button = null) => copySummary(text, {say, current:() => state.status, button});
// S52-39 NEWS-원문복사선택(텔레그램 원문): 소식 ⋯ [원문 복사] = 방 이름 / 날짜·시각 / 원문 글 그대로. [원문 모두 선택] = 그 소식 원문을 펼쳐 전체를 선택된 상태로
// (폰은 그 위에 기본 메뉴 복사·공유·검색). 화면 안에서만(서버 저장·전송 없음).
const rawCopyText = (r, raw) => [[oneLineOf(r.room_label), [dayLabel(r.day), hhmm(r.occurred_at)].filter(Boolean).join(' ')].filter(Boolean).join('\n'), String(raw || '').trim()].filter(Boolean).join('\n\n');
async function copyRaw(r) {
  await loadRaw(r.id);
  const raw = state.raw.get(r.id)?.raw_text;
  void copyTg(raw ? rawCopyText(r, raw) : '');
}
async function selectRaw(r) {
  if (!state.open.has(r.id)) { state.open.add(r.id); paintDetail(); }
  await loadRaw(r.id);
  paintDetail();
  const el = $(`#tgDetail [data-tg-di="${CSS.escape(r.id)}"] [data-tg-raw]`), sel = window.getSelection?.();
  if (!el || !sel) return;
  sel.removeAllRanges();
  const range = document.createRange();
  range.selectNodeContents(el);
  sel.addRange(range);
}
function startLink(r) { if (!state.open.has(r.id)) { state.open.add(r.id); void loadRaw(r.id); } state.link = newLinkBox(r); paintDetail(); $('#tgDetail [data-tg-link-pick]')?.focus({preventScroll:true}); }
function saveLink() {
  const r = itemOf(state.link?.rowId), box = state.link; if (!r || !box) return;
  box.busy = true; paintDetail();
  return guarded(async current => {
    try { const res = await saveLinkBox(r, box, rt); if (!current()) return; if (!res.saved) return void await gone(); replaceRow(res.saved); state.link = null; state.status = res.text; window.dispatchEvent(new Event('kptu:basket-links-changed')); }
    catch { if (current()) { box.busy = false; box.status = '연결하지 못했어요. 다시 시도해 주세요.'; } }
  }).then(() => $('#tgDetail [data-tg-more]')?.focus({preventScroll:true}));
}
// [텔레그램에서 열기]가 방 주소로 열 수 없을 때: 방 이름을 복사하고 앱 첫 화면을 열고 안내 한 줄(설계 6.3절).
async function openByCopy() {
  if (!state.sel) return;
  const label = labelNow();
  const ok = label ? await copyText(label) : false;
  state.note = ok ? COPY_NOTE : '방 이름을 복사하지 못했어요. 텔레그램 첫 화면에서 방 이름을 직접 검색해 주세요.';
  window.open('tg://', '_blank', 'noopener');
  paintDetail();
}

// ---------- 요약 고치기: 저장은 서버(app_feed_summary_edit)뿐이고 이 기기에만 남기는 저장은 없다.
function startSumEdit(kind, target) {
  if (!editsOn() || state.busy || state.se?.busy) return;
  if (state.link && !dropLink(() => startSumEdit(kind, target))) return;
  if (kind === 'item') {
    const r = target; if (!r?.id) return;
    state.se = {kind, id:r.id, value:sumOf(r), edited:isItemEdited(r, state.edits), status:''};
  } else {
    const k = splitRdKey(target), sel = k ? {room:k.room, day:k.day} : state.sel, d = sel ? dayOf(sel.room, sel.day) : null; if (!sel || !d?.items) return;
    const e = dayEdit(state.edits, sel.room, sel.day), sum = daySummary(d.parts, d.items, {partsKnown:d.parts !== null, edit:e}), line = lineAt(sel.room, sel.day);
    state.se = {kind, room:sel.room, day:sel.day, value:linesToText(sum.lines), headline:lineView(line || {})?.headline || '', edited:!!e, status:''};
  }
  state.open.delete(state.se.id); paintDetail(); ($('#tgDetail [data-tg-se-text]'))?.focus({preventScroll:true});
}
function cancelSumEdit() { if (!state.se || state.se.busy) return; const was = state.se; state.se = null; paintDetail(); focusAfterSumEdit(was); }
function focusAfterSumEdit(was) { (was.kind === 'day' ? ($(`#tgDetail [data-tg-sumedit-day="${CSS.escape(rdKey(was.room, was.day))}"]`) || $('#tgDetail [data-tg-sumedit-day]')) : $('#tgDetail [data-tg-more]'))?.focus({preventScroll:true}); }
const seArgs = se => (se.kind === 'item' ? {item:se.id} : {room:se.room, day:se.day});
// 서버가 돌려준 그 target의 고친 값 전부로 Map을 바꾸고 다시 그린다(빈 값이면 AI 값으로 돌아간 것).
function applySavedEdit(res) {
  const next = new Map(state.edits), vals = editMap([{target:res.target, vals:res.vals}]).get(res.target);
  if (vals) next.set(res.target, vals); else next.delete(res.target);
  state.edits = next; state.se = null;
}
function saveSumEdit() {
  const se = state.se; if (!se || se.busy || state.busy) return;
  let patch;
  if (se.kind === 'item') {
    const c = cleanSummaryInput(se.value);
    if (!c.ok) { se.status = sumEditErrorText(c.error); paintDetail(); $('#tgDetail [data-tg-se-text]')?.focus({preventScroll:true}); return; }
    const r = itemOf(se.id); patch = c.value === oneLineOf(sumOf(r)) ? {} : {summary:c.value};
  } else {
    const c = cleanDayInput({headline:se.headline, text:se.value});
    if (!c.ok) { se.status = sumEditErrorText(c.error); paintDetail(); (c.error === 'LONG_HEADLINE' ? $('#tgDetail [data-tg-se-head]') : $('#tgDetail [data-tg-se-text]'))?.focus({preventScroll:true}); return; }
    const d = state.dcache.get(rdKey(se.room, se.day)), e = dayEdit(state.edits, se.room, se.day), cur = daySummary(d?.parts, d?.items || [], {partsKnown:d?.parts !== null, edit:e});
    patch = dayPatch({headline:lineView(lineAt(se.room, se.day) || {})?.headline || '', lines:cur.lines}, c);
  }
  if (!Object.keys(patch).length) { const was = se; state.se = null; state.status = SUMEDIT_TEXT.noop; paintDetail(); focusAfterSumEdit(was); return; }
  return runSumEdit(se, patch, SUMEDIT_TEXT.done);
}
function resetSumEdit() {
  const se = state.se; if (!se || se.busy || state.busy) return;
  const e = se.kind === 'item' ? state.edits.get(itemTarget(se.id)) : dayEdit(state.edits, se.room, se.day);
  const keys = Object.keys(e || {}); if (!keys.length) { cancelSumEdit(); return; }
  return runSumEdit(se, {reset:keys}, SUMEDIT_TEXT.reset);
}
function runSumEdit(se, patch, doneText) {
  se.busy = true; se.status = ''; paintDetail();
  return guarded(async current => {
    const res = await editSummary({...seArgs(se), patch}, rt); if (!current()) return;
    if (!res.ok) {
      if (res.error === 'GONE' || res.error === 'UNKNOWN') { state.se = null; state.status = SUMEDIT_TEXT[res.error]; void reloadDay(); return; }
      se.busy = false; se.status = sumEditErrorText(res.error); return;
    }
    applySavedEdit(res); state.status = doneText;
  }).then(() => { paintDetail(); (state.se ? $('#tgDetail [data-tg-se-text]') : (se.kind === 'day' ? $('#tgDetail [data-tg-sumedit-day]') : $('#tgDetail [data-tg-more]')))?.focus({preventScroll:true}); });
}
const oneLineOf = v => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

// 소식 줄 ⋯ 메뉴.
const menu = createAnchoredMenu({id:'tgMenu', className:'feed-menu', label:'소식 메뉴', historyKey:'kptuTelegramMenu',
  key:t => 'item:' + t.dataset.tgMore,
  render:id => {
    const r = itemOf(id.slice(id.indexOf(':') + 1)); if (!r) return '';
    const raw = state.raw.get(r.id), noRaw = raw?.error || (raw && !raw.loading && !raw.raw_text);
    const copy = `${tgText(r) ? '<button type="button" data-tg-act="copy">요약 복사</button>' : ''}${noRaw ? '' : '<button type="button" class="row-act" data-tg-act="rawcopy">원문 복사</button><button type="button" class="row-act" data-tg-act="rawselect">원문 모두 선택</button>'}`;
    return `<button type="button" data-tg-act="pin">${r.pinned_at ? '고정 풀기' : '고정'}</button>${copy}${editsOn() ? '<button type="button" data-tg-act="sumedit">요약 수정</button>' : ''}<button type="button" data-tg-act="link">조직 연결</button>`;
  },
  onAction:(button, active) => {
    const act = button.dataset.tgAct, r = itemOf(active.id.slice(active.id.indexOf(':') + 1)); if (!r) return;
    if (act === 'pin') void pin(r); else if (act === 'copy') void copyTg(tgText(r)); else if (act === 'rawcopy') void copyRaw(r); else if (act === 'rawselect') void selectRaw(r); else if (act === 'link') startLink(r); else if (act === 'sumedit') startSumEdit('item', r);
  }});
tgMenus = [menu];

function toggleItem(id) {
  if (!state.open.has(id)) { state.open.add(id); void loadRaw(id); paintDetail(); return; }
  if (state.link?.rowId === id && !dropLink(() => { if (state.open.has(id)) toggleItem(id); })) return;
  state.open.delete(id); if (state.sedit?.rowId === id) endEdit(); paintDetail();
}
function bind() {
  const root = view(); if (!root || root.dataset.tgBound) return; root.dataset.tgBound = '1';
  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled || !root.contains(b)) return;
    const d = b.dataset, has = name => b.hasAttribute(name);
    if (d.tgNav) navDay(d.tgNav);
    else if (d.tgRtMore) { const k = d.tgRtMore; if (state.more.has(k)) state.more.delete(k); else state.more.add(k); paintDetail(); $(`#tgDetail [data-tg-rt-more="${CSS.escape(k)}"]`)?.focus({preventScroll:true}); }
    else if (d.tgOpen) toggleItem(d.tgOpen);
    else if (d.tgMore) menu.open(b);
    else if (d.tgNameOpen) void startRawEdit(d.tgNameOpen, b.closest('[data-tg-di]')?.dataset.tgDi || '');
    else if (has('data-tg-raw-retry')) { const id = b.closest('[data-tg-di]')?.dataset.tgDi; if (id) { void loadRaw(id); paintDetail(); } }
    else if (has('data-tg-sbox-cancel')) cancelPanel();
    else if (has('data-tg-sbox-save')) void saveName();
    else if (d.tgSboxChip) { const n = state.sedit, c = names.chips(n?.excludeId).find(x => x.id === d.tgSboxChip); if (n && c) { n.value = c.text; n.chipId = c.id; n.status = ''; paintDetail(); $('#tgDetail [data-tg-sbox-input]')?.focus({preventScroll:true}); } }
    else if (has('data-tg-daycopy')) void copyTg(dayText(d.tgDaycopy || ''), b);
    else if (has('data-tg-sumedit-day')) startSumEdit('day', d.tgSumeditDay || '');
    else if (has('data-tg-se-cancel')) cancelSumEdit();
    else if (has('data-tg-se-save')) void saveSumEdit();
    else if (has('data-tg-se-orig')) void resetSumEdit();
    else if (has('data-tg-opencopy')) void openByCopy();
    else if (has('data-tg-back')) goBack();
    else if (has('data-tg-retry')) { const s = state.sel; if (s) void select(s.room, s.day, [...state.open][0] || ''); }
    else if (has('data-tg-link-pick')) { const box = state.link; if (box) void openOrgPicker(b, {orgs:state.orgs, mine:state.mine, selected:box.orgId, onPick:id => { box.orgId = id; paintDetail(); $('#tgDetail [data-tg-link-pick]')?.focus({preventScroll:true}); }}); }
    else if (has('data-tg-link-cancel')) { state.link = null; paintDetail(); }
    else if (has('data-tg-link-save')) void saveLink();
  });
  root.addEventListener('keydown', e => { if (e.key === 'Escape' && e.target.closest?.('[data-tg-sbox],[data-tg-se]') && !e.defaultPrevented) { e.preventDefault(); if (e.target.closest('[data-tg-se]')) cancelSumEdit(); else cancelPanel(); } });
  root.addEventListener('input', e => {
    if (e.target.matches('[data-tg-link-text]') && state.link) state.link.summary = e.target.value;
    if (e.target.matches('[data-tg-se-text]') && state.se) state.se.value = e.target.value;
    if (e.target.matches('[data-tg-se-head]') && state.se) state.se.headline = e.target.value;
    if (e.target.matches('[data-tg-sbox-input]') && state.sedit) { const v = e.target.value, chip = state.sedit.chipId && names.chips(state.sedit.excludeId).find(x => x.id === state.sedit.chipId); state.sedit.value = v; if (!chip || chip.text !== v.trim()) state.sedit.chipId = ''; }
  });
}
bind();

// 읽어 둔 것을 버린다(로그인이 바뀜·화면을 떠남). 다음에 열면 새로 읽는다.
function reset() { run++; baseWait = null; reveal = ''; names.reset(); state = fresh(); }
// 주소에 방·날이 있으면(새로고침·앞으로 가기) 그 날을 연다. 없으면 빈 화면 한 줄.
function openPlace() {
  const at = splitPickDay((window.KPTURouter?.place?.('telegram') || {}).rday);
  if (at) return selKey() === rdKey(at.room, at.day) ? Promise.resolve() : select(at.room, at.day);
  if (!state.sel) paintDetail();
  return Promise.resolve();
}
window.addEventListener('kptu:view-changed', e => {
  if (e.detail?.view === 'telegram') { void loadHighlights().catch(() => {}); void openPlace(); return; } // 원문 밑줄(S53-5)은 읽히면 onHighlights가 칠한다
  if (!state.sel) return;
  editLayer = null; menu.close?.(null, true); reset(); paintDetail();
  window.dispatchEvent(new CustomEvent('kptu:where-item', {detail:{view:'telegram', name:null}}));
});
// 조직을 새로 만들거나 이름을 바꿨다: 조직 선택과 줄 꼬리표의 재료만 다시 읽는다. 쓰던 칸이 열려 있으면 다시 그리지 않는다(통화와 같음).
window.addEventListener('kptu:suborganization-updated', async () => {
  const st = state; if (!st.sel) return;
  const got = await readOrganizations(rt).catch(() => null);
  if (!got || st !== state) return;
  Object.assign(state, {orgs:got.orgs, mine:got.mine});
  if (![state.link, state.sedit, state.se].some(Boolean)) paintDetail();
});
window.addEventListener('kptu:session-changed', () => { editLayer = null; reset(); paintDetail(); });
pc.addEventListener?.('change', () => { if (state.sel) paintDetail(); });
// 다른 화면의 줄이 부르는 하나뿐인 여는 길(source-open.js). highlight: 그 원문의 밑줄 id — 원문·밑줄이 그려지면 그 자리로(revealTg).
async function showDay(room, day, item = '', {highlight = ''} = {}) {
  if (!room || !day) return false;
  const wait = select(room, day, item);
  if (item && highlight) { reveal = highlight; void loadHighlights().catch(() => {}); }
  await wait;
  if (reveal) revealTg($('#tgDetail'));
  return true;
}
window.KPTUTelegramFeed = {show:showDay};
// 새로고침으로 바로 연 날은 다 읽어 그린 뒤 화면이 보인다(view-loader.js screen()이 이 약속을 기다린다).
window.__KPTU_TELEGRAM_READY__ = openPlace();
