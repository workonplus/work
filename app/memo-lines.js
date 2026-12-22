// MML1(요청 3961, 2026-12-09 사용자 "밑줄은 화면이 예쁜데 메모는 칙칙. 메모를 밑줄처럼."): 메모 모아 보기 줄 한 곳.
// 노트 [메모] 보기(basket-notes.js)·저장한 글 [메모] 탭(reading.js)이 같은 줄을 쓴다. 줄 모양은 밑줄 목록 줄(now-highlights.js highlightRowHtml)과
// 같은 공용 줄 부품 클래스(.nh-row · .nh-open · .nh-q 색 막대 · .nh-meta · ⋯ .nh-more — 모양은 news-mark-rows.css 한 곳, 메모만의 차이는 memo-thread.css).
//  - 색 막대: 형광 줄에 단 메모면 그 형광 색(markOfMemo — memosOfRow의 거꾸로), 글 전체에 단 메모는 기본 톤다운 색(.memo-plain).
//  - 메모 글이 주인공(여러 줄, 밑줄 글과 같은 칸 .nh-q), 인용된 본문은 그 아래 작은 회색 한 줄, 맨 아래 회색 '종류 · 날짜 · 글 제목'(밑줄 줄과 같은 순서).
//  - 줄 누르기(data-memo-open)는 부르는 화면이 그대로 맡는다(원문 그 자리로 — memo-open.js). ⋯·우클릭·꾹 누르기 = 메모 줄 메뉴(memoMenuItems 한 표).
// 원문이 없으면 '원래 기록이 없어요'(누르는 링크만 꺼짐, 메뉴의 수정·복사·삭제는 그대로). 잠긴 줄은 글·제목 대신 '잠김'이고 메뉴 없음.
// 바깥 글자는 모두 esc로만 그린다. 로그에 메모 글·제목을 남기지 않는다.
import {memoLink, memoFeature, memoSource, memoDraft, memoMenuItems, MEMO_LIMITS, GONE_LINE} from './memo-model.mjs';
import {memosNow, memoState, editMemo, removeMemo, restoreMemo} from './memo-store.js';
import {sourceMarks} from './text-highlights.js';
import {markOfMemo, rowColorClass, shortDay} from './text-highlights-model.mjs'; // 날짜 = 밑줄 줄과 같은 'MM/DD'
import {openRowMenu, bindRowMenuInput} from './row-menu.js';
import {notify, askText} from './small-notice.js';
import {copyText} from './copy-text.js';
import {partStyles} from './part-styles.js';
import {memoInlineHtml} from './memo-body.mjs'; // 요청 4324: 줄바꿈 그대로
import {countOf} from './link-counts.js';
import {MENU_WORDS} from './menu-words.mjs';

await partStyles('memo-lines');

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const cut = (v, n) => [...String(v ?? '')].slice(0, n).join('');
const MORE = '<span class="more-dots" aria-hidden="true">⋯</span>';

// 메모가 달린 형광 줄의 색 칸 이름(hl-c-<색>) — 없으면 ''(기본 톤다운 막대).
// marks = 부르는 화면이 이미 받은 내 형광 줄 목록(글을 안 연 홈처럼 sourceMarks 캐시가 빈 곳용). 캐시에 있으면 캐시를 먼저 쓴다.
export const memoColorClass = (m, marks) => { const cached = sourceMarks(m?.target_type, m?.target_id); const h = markOfMemo(m, cached.length ? cached : marks); return h ? rowColorClass(h) : ''; };

// 모아 보기 줄 하나. titleOf(memo) = 지금 원문 제목(모르면 사본), exists(memo) = 원문 있나(true·false·undefined), hidden(memo) = 잠긴 노트(글·제목 가림).
export function memoRowHtml(m, {titleOf = x => x.target_title || '', exists = () => undefined, hidden = () => false} = {}) {
  const locked = hidden(m), link = memoLink(m, exists);
  // S69-95: 운영자 기능(텔레그램)이 잠겨 가린 줄은 누르면 그 자리 잠금 풀기 창(feature-lock.js data-lock-here — 노트 잠금은 부르는 화면이 묻는다).
  const lockHere = locked && memoFeature(m) ? ` data-lock-here="${esc(memoFeature(m))}"` : '';
  const title = locked ? '잠김' : cut(titleOf(m) || m.target_title || '제목 없음', 60);
  const color = locked ? '' : memoColorClass(m);
  const text = `<span class="nh-q memo-line-text">${locked ? '잠김' : memoInlineHtml(cut(m.body, 600), esc)}</span>`;
  const quote = !locked && m.quote ? `<span class="nh-meta memo-line-quote"><q>${esc(cut(m.quote, 120))}</q></span>` : '';
  const meta = `<span class="nh-meta memo-line-meta"><span><b class="nh-src memo-src" data-memo-src="${esc(m.target_type)}">${esc(memoSource(m))}</b></span>`
    + `<span><time class="row-tail" datetime="${esc(m.created_at || '')}">${esc(shortDay(m.created_at))}</time></span>`
    + `<span class="row-tail memo-title"><span class="a11y-only">원문: </span>${esc(title)}</span>`
    + `${link.gone ? `<span class="nh-gone row-tail memo-gone" data-memo-gone>${esc(GONE_LINE)}</span>` : ''}</span>`;
  const ties = locked ? 0 : countOf('memo', m.id);
  const inner = text + quote + (ties ? meta.replace(/<\/span>$/, `<span><b class="nh-ties">연결 ${ties}</b></span></span>`) : meta);
  const cls = `nh-row memo-line${color ? ` nh-pen ${color}` : ' memo-plain'}${link.open ? '' : ' memo-line-off'}`;
  const main = link.open
    ? `<button type="button" class="ghost nh-open memo-line-open" data-memo-open="${esc(m.id)}">${inner}</button>`
    : `<div class="nh-open memo-line-open" aria-disabled="true">${inner}</div>`;
  const more = locked ? '' : `<button type="button" class="icon-btn basket-row-more nh-more" data-memo-more="${esc(m.id)}" aria-haspopup="true" aria-expanded="false" aria-label="메모 메뉴">${MORE}</button>`;
  return `<div class="${cls}" data-memo-line="${esc(m.id)}"${color ? ' data-memo-pen' : ''}${lockHere}>${main}${more}</div>`;
}

// 메모 줄 메뉴: ⋯ 누르기 · PC 우클릭 · 폰 꾹 누르기(공용 row-menu.js). root = 줄들을 담은 칸(다시 그려져도 그대로인 칸).
// openLine(id) = 원문에서 보기(줄 누르기와 같은 길 — 부르는 화면의 것), exists(memo) = 원문 있나.
export function bindMemoLines(root, {openLine, exists = () => undefined} = {}) {
  if (!root) return () => {};
  const memoOf = id => memosNow().find(x => x.id === id) || null;
  function openMenu(row, trigger, at = null) {
    const m = memoOf(row?.dataset?.memoLine);
    if (!m) return;
    const base = memoMenuItems({open: !!memoLink(m, exists).open, edit: !memoState().legacy}), n = countOf('memo', m.id);
    // LINK(요청 4325): [연결 N개 보기](맨 위)·[연결하기](삭제 위).
    const items = [...(n ? [{id: 'ties', label: `연결 ${n}개 보기`}] : []), ...base.slice(0, -1), {id: 'link', label: MENU_WORDS.link}, ...base.slice(-1)];
    openRowMenu(trigger, {key: `memo:${m.id}`, label: '메모', items, at, row, run: id => {
      const now = memoOf(m.id); if (!now) return;
      if (id === 'open') openLine?.(now.id);
      else if (id === 'edit') void edit(now, trigger);
      else if (id === 'copy') void copy(now);
      else if (id === 'delete') void remove(now);
      else if (id === 'link' || id === 'ties') void tieMenu(id, now, trigger).catch(() => notify('연결을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false}));
    }});
  }
  root.addEventListener('click', e => {
    const b = e.target.closest?.('[data-memo-more]');
    if (!b || !root.contains(b)) return;
    e.preventDefault(); e.stopPropagation();
    openMenu(b.closest('[data-memo-line]'), b);
  });
  return bindRowMenuInput(root, {item: '[data-memo-line]', enabled: el => !!el.querySelector('[data-memo-more]'), open: (row, at) => openMenu(row, row, at)});
}

async function tieMenu(act, m, anchor) {
  const me = {type: 'memo', ref: m.id}, title = String(m.body || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const line = await import('./link-line.js');
  if (act === 'link') return void await line.openLinkPickerFor(anchor, {me, title});
  const {openRecordSheet} = await import('./record-sheet.js');
  await line.preloadLinks(me);
  openRecordSheet({row: {raw_text: String(m.body || ''), summary: null}, title: '메모', meta: m.target_title || '', trigger: anchor, history: true, tie: {...me, title}});
}
// 메모 수정: 같은 자리 작은 글 입력창(여러 줄 — 메모는 줄바꿈이 들 수 있다). 고치면 메모 목록이 바뀌어 줄이 저절로 다시 그려진다.
async function edit(m, anchor) {
  const value = await askText(anchor, {text: '메모 수정', value: m.body || '', max: MEMO_LIMITS.body, ok: '저장', lines: 4});
  if (value === null || value === (m.body || '')) return;
  let body;
  try { body = memoDraft(value); } catch (e) { notify(e.message, {error: true, record: false}); return; }
  try { await editMemo(m.id, body); notify('메모를 저장했어요', {record: false}); }
  catch { notify('메모를 수정하지 못했어요. 다시 눌러 주세요.', {error: true, record: false}); }
}
async function copy(m) {
  const ok = await copyText(String(m.body || ''));
  notify(ok ? '복사했어요' : '복사하지 못했어요. 다시 눌러 주세요.', {error: !ok, record: false});
}
// 삭제: 바로 지우고 '메모를 삭제했어요 · [되돌리기]'(원문 아래 메모 칸 ✕와 같은 규칙 — 같은 글로 다시 남김).
async function remove(m) {
  try {
    const was = await removeMemo(m.id);
    if (was) notify('메모를 삭제했어요', {deleted: true, undo: async () => {
      try { await restoreMemo(was); } catch { notify('메모를 되돌리지 못했어요.', {error: true}); }
    }});
  } catch { notify('메모를 삭제하지 못했어요. 다시 눌러 주세요.', {error: true, record: false}); }
}
