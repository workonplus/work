import {createNoteDoc} from './basket-data.js';
import {createAnchoredMenu} from './anchored-menu.js';
import {copyText} from './copy-text.js';
import {articleOf, knownArticleId} from './feed-shared.js';
import {notify, askText, askConfirm} from './small-notice.js';
import {FILL, highlightBody, edgesOf, markRanges, spotOf, jumpDelta, noteOf, copyOf, cleanMemo, draftOf, replyNoteOf, MEMO_MAX, MARK_COLORS, MARK_COLOR_NAMES, markColor, markToken, isNewColor, memoQuote, memoSpots, memosUnderMark, isHighlight, isCollected, lastColor, lastStyle, highlightAt, memosOfRow, UNDERLINE, STYLE_NAMES, styleOf, markStyle, isUnderline, otherStyle, markLayers, locate, PART_BODY, markPart, partOf, memoPart} from './text-highlights-model.mjs';
import {loadMemos, memosNow, memoState, onMemos, leaveMemo, removeMemo, restoreMemo} from './memo-store.js';
import {editMemoAsk} from './memo-edit.js';
import {saveColumns, saveAsking, askAndSave} from './save-guard.mjs'; // 앱 점검 03: 고치는 사이 다른 곳에서 바뀐 메모를 덮지 않는다
import {takeBodyMemo, keepBodyMemo, memoToThread, onMemoReveal} from './memo-reveal.js';
import {openRowMenu, bindRowMenuInput} from './row-menu.js';
import {MEMO_TYPES, isAiMemo, AI_MEMO} from './memo-model.mjs';
import {memoBodyHtml, memoPreview} from './memo-body.mjs'; // 요청 4324: 메모 글 서식(줄바꿈·목록·굵게)과 한 줄 미리보기
import {zoneSourceOf} from './text-select-bar.js';
import {partStyles} from './part-styles.js';
import {addConnection} from './link-store.js';
import {moveTies, tiesChanged} from './link-ties.js'; // LINK-서로연결(요청 4325): [노트로 이어 쓰기]·[되돌리기] 때 연결 옮기기
import {countOf, onCounts} from './link-counts.js';
import {memoTies, withMemoTies, runMemoTies, dropMemo, MEMO_TIE_LEFT} from './memo-ties.js';
import {MENU_WORDS} from './menu-words.mjs';
import {swatchHtml} from './color-swatch.mjs';
import {wrapRanges, textAt} from './mark-wrap.mjs';
// S67-41: 이 부품의 모양 파일(part-styles.js 표)을 부품이 열리기 전에 붙인다 — 화면 모양 목록에 없어도 꾸밈 없이 그려지지 않게.
await partStyles('text-highlights');
// S53-5 NEWS-밑줄모으기(시안 docs/design/mockups/news-highlights.html ②·③): 밑줄 저장·읽기·메모·지우기·노트로 + 글 칸 위 노란 밑줄 칠하기.
// - 서버 표 public.app_news_highlights(DB 20261108070000): 자기 작업공간 주인만(RLS), 고치기는 메모만. 기기 저장 없음 — 목록은 이 탭 메모리에만 다시 쓰려고 둔다.
// - 글 칸 주인(now-detail.js·telegram-feed.js)이 자기 칸을 다 그린 뒤 paintMarks(zoneEl, 그 글의 밑줄)을 부른다(칸의 그리기 주인은 그대로 — 글자 마디만 <mark>로 감싼다).
// - 밑줄을 누르면 작은 메뉴(UI-⋯작은메뉴 공용 anchored-menu): 메모 보기 · [메모 고치기] [노트로] [복사] [지우기].
// - [노트로]는 고른 글 + 메모 + 출처(매체·제목·날짜·원래 주소)로 새 노트 하나(app_notes). 글 상세의 [메모] 노트와 섞이지 않게 글 연결 칸은 두지 않는다.
// 바깥 글자는 모두 글자로만 그린다(esc·textContent). 로그에 고른 글·메모를 남기지 않는다.

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const q = v => encodeURIComponent(v);
const rt = () => window.KPTURuntime;
const workspaceOf = () => rt()?.context?.read?.()?.workspace?.id || '';
// S70-16: 모양·색 칸(mark_kind·mark_color, DB 20261125090000)이 생기기 전에도 읽기가 깨지지 않게 열 이름을 적지 않고 모두 읽는다(그 칸이 없으면 모두 밑줄 줄).
export const HL_COLS = '*';
const LIMIT = 500;
const failNote = e => (e?.status ? `저장하지 못했어요 · HTTP ${e.status}` : '저장하지 못했어요 · 잠시 뒤 다시');

let rows = null, scope = '', loading = null;
const listeners = new Set();
const emit = () => { for (const fn of listeners) { try { fn(); } catch { /* 그리는 쪽 오류는 다른 칸에 번지지 않게 */ } } };
export const onHighlights = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const scopeNow = () => { const c = rt()?.context?.read?.(); return `${c?.user?.id || ''}:${c?.workspace?.id || ''}`; };

// NEWS-모두에게열기 ③: 뉴스·사회운동 밑줄의 source_id가 옛 글 id면(옮기기 전에 그은 밑줄) 읽을 때 공용 글 id로 바꿔 이 탭 메모리에만 둔다
// (서버 줄은 그대로 — 고치기는 메모만). 그래서 News 상세·[밑줄] 탭·노트 'News에서'가 모두 같은 공용 id로 밑줄을 찾는다(feed-shared.js 지도).
async function toArticleIds(list) {
  const out = Array.isArray(list) ? list : [];
  for (const type of ['news', 'outside']) {
    const ids = out.filter(h => h?.source_type === type).map(h => h.source_id);
    if (!ids.length) continue;
    let map = null;
    try { map = await articleOf(type, ids); } catch { map = null; }
    if (map) for (const h of out) if (h?.source_type === type && map.has(h.source_id)) h.source_id = map.get(h.source_id);
  }
  return out;
}
const withArticleId = h => (h && (h.source_type === 'news' || h.source_type === 'outside') ? {...h, source_id: knownArticleId(h.source_type, h.source_id)} : h);
// 내 작업공간 밑줄 전부(새 것이 위, 500개까지). force면 다시 읽는다. 못 읽으면 throw(목록 칸이 [다시]).
export function loadHighlights({force = false} = {}) {
  if (scope !== scopeNow()) { rows = null; scope = scopeNow(); loading = null; }
  if (rows && !force) return Promise.resolve(collected());
  if (loading && !force) return loading;
  const w = workspaceOf(), my = scope;
  if (!w) return Promise.resolve([]);
  const p = rt().api(`/rest/v1/app_news_highlights?workspace_id=eq.${q(w)}&select=${HL_COLS}&order=created_at.desc&limit=${LIMIT}`, {singleFlight: false})
    .then(toArticleIds)
    .then(r => { if (my === scope) { rows = r; emit(); } return collected() || []; })
    .finally(() => { if (loading === p) loading = null; });
  loading = p;
  return p;
}
// 모아 보기·밑줄 개수 = 모든 줄(V91-HL4 — 칠하기 = 저장, 형광 줄도 나온다). 글 칸에 칠할 때는 sourceMarks(같은 줄들).
const collected = () => (rows ? rows.filter(isCollected) : rows);
export const highlightsNow = () => collected();
export const sourceHighlights = (type, id) => (rows || []).filter(h => isCollected(h) && h.source_type === type && h.source_id === id);
// HLS1: 글 칸에 칠할 줄 = 그 칸(part — 본문 'body'·'summary' 요약·'implications' 시사점) 줄만. 부르는 곳이 칸을 말하지 않으면 본문
// (본문 글 칸·본문 고치기의 '사라질 밑줄' 셈이 요약·시사점 줄을 섞지 않게). allSourceMarks = 그 글의 모든 칸 줄.
export const allSourceMarks = (type, id) => (rows || []).filter(h => h.source_type === type && h.source_id === id);
export const sourceMarks = (type, id, part = PART_BODY) => allSourceMarks(type, id).filter(h => markPart(h) === part);
// 그 글 그 칸의 메모(고른 글이 있는 것만). 메모의 칸은 그 메모를 덮는 형광 줄의 칸(memoPart).
const partMemos = (type, id, part) => { const all = allSourceMarks(type, id); return (memosNow() || []).filter(m => m.target_type === type && m.target_id === id && m.quote && memoPart(m, all) === part); };
export const highlightById = id => (rows || []).find(h => h.id === id) || null;
// V91-HL4: 목록 줄·[노트로]에 보일 메모 — 옛 밑줄은 그 줄의 memo 칸, 형광 줄은 그 자리에 단 메모(메모 표, memosOfRow)를 쓴 차례로.
export const rowMemos = h => memosOfRow(h, partMemos(h?.source_type, h?.source_id, markPart(h)), sourceMarks(h?.source_type, h?.source_id, markPart(h)));
export const rowMemoText = h => (h?.memo ? String(h.memo) : rowMemos(h).map(m => String(m.body || '').trim()).filter(Boolean).join(' · ') || '');
// 목록(밑줄 줄)이 다시 그려질 때: 밑줄 목록이 바뀌거나 메모 목록이 바뀌면(형광 줄 메모가 줄에 보이므로). 메모는 한 번 읽어 둔다.
export function onHighlightRows(fn) {
  if (!memosAsked) { memosAsked = true; void loadMemos().catch(() => {}); }
  const a = onHighlights(fn), b = onMemos(fn), c = onCounts(fn); // 줄의 '연결 N'
  return () => { a(); b(); c(); };
}
window.addEventListener('kptu:session-changed', () => { rows = null; scope = ''; loading = null; emit(); });

export async function addHighlight(source, quote, edges, memo = null, mark = null) {
  const body = highlightBody(workspaceOf(), source, quote, edges, memo, mark);
  if (!body) throw new Error('shape');
  const saved = await rt().api('/rest/v1/app_news_highlights', {method: 'POST', prefer: 'return=representation', body, singleFlight: false});
  const row = Array.isArray(saved) ? saved[0] : saved;
  if (!row?.id) throw new Error('shape');
  rows = [row, ...(rows || []).filter(h => h.id !== row.id)];
  emit();
  return row;
}
// base = 메모 칸을 열 때의 밑줄 줄. 그 메모가 그사이 다른 곳에서 바뀌었으면 저장하지 않는다(note_changed).
export async function setMemo(id, memo, base = highlightById(id)) {
  let saved;
  try { saved = await saveColumns({api: (p, o) => rt().api(p, o), at: `/rest/v1/app_news_highlights?id=eq.${q(id)}&workspace_id=eq.${q(workspaceOf())}`, base, body: {memo: cleanMemo(memo), updated_at: new Date().toISOString()}}); }
  catch (e) { throw e?.code === 'note_missing' ? Object.assign(new Error('gone'), {code: 'gone'}) : e; }
  const row = withArticleId(saved);
  if (!row?.id) throw Object.assign(new Error('gone'), {code: 'gone'});
  rows = (rows || []).map(h => (h.id === id ? row : h));
  emit();
  return row;
}
export async function removeHighlight(id) {
  await rt().api(`/rest/v1/app_news_highlights?id=eq.${q(id)}&workspace_id=eq.${q(workspaceOf())}`, {method: 'DELETE', singleFlight: false});
  rows = (rows || []).filter(h => h.id !== id);
  emit();
}
// 지운 줄을 되돌릴 때 같은 출처·같은 칸으로 다시 넣는다.
const srcOfRow = h => ({type: h.source_type, id: h.source_id, title: h.source_title, media: h.source_media, date: h.source_date, url: h.source_url, part: markPart(h)});
// 밑줄 여러 개(또는 저장 전 고른 글 하나)를 노트 하나로.
export async function sendToNote(list) {
  const n = noteOf((Array.isArray(list) ? list : []).map(h => (h && !h.memo && isHighlight(h) ? {...h, memo: rowMemoText(h) || null} : h)));
  if (!n) return null;
  return createNoteDoc({title: n.title, raw_text: n.raw_text}, rt());
}
// [노트로 이어 쓰기](요청 4325, 설계 3-1): 밑줄 글·메모를 새 노트 맨 위에 옮기고, 밑줄마다 그 노트에 잇고(origin 'continue'), 그 노트를 연다.
// 밑줄 하나도 여럿도 이 길 하나. 저장 전 고른 글(id 없음)은 이을 것이 없어 노트만 만든다. 연결만 실패하면 사실대로 알리고 노트는 남긴다.
export async function noteWithNotice(list) {
  const items = Array.isArray(list) ? list : [], from = placeNow();
  let note;
  try { note = await sendToNote(items); }
  catch (e) { notify(e?.message && !e?.status ? e.message : '노트를 만들지 못했어요 · 잠시 뒤 다시', {error: true, record: false}); return false; }
  if (!note?.id) return false;
  const saved = items.filter(h => h?.id);
  let failed = 0;
  for (const h of saved) { try { await addConnection({type: 'highlight', ref: h.id}, {type: 'note', ref: note.id}, {origin: 'continue'}); } catch { failed++; } }
  if (failed < saved.length) tiesChanged();
  const text = !saved.length ? '노트를 만들었어요'
    : failed ? `노트를 만들었어요 · 밑줄 ${failed}개는 잇지 못했어요` : '노트를 만들었어요 · 밑줄과 이어 두었어요';
  // [되돌리기] = 만든 노트를 휴지통으로(주인 DELETE → 서버가 휴지통 표시, 노트 [삭제]와 같은 길). 연결 줄은 휴지통 노트를 숨긴다.
  const undo = async () => { await rt().api(`/rest/v1/app_notes?id=eq.${q(note.id)}&workspace_id=eq.${q(workspaceOf())}`, {method: 'DELETE', singleFlight: false}); window.KPTUNoteLinks?.drop?.(note.id); tiesChanged(); };
  openNewNote(note, {stay: placeNow() !== from});
  notify(text, {error: !!failed, record: false, undo});
  return true;
}
// 새 노트 열기: 노트 화면이 이미 읽었으면 목록에 넣고 연다(뒤로 한 번 = 누르던 자리), 아니면 화면을 옮겨 연다.
// stay = 저장하는 사이 사람이 뒤로 가거나 다른 화면으로 옮겼다(2026-12-31 사용자 결정: 보던 화면 그대로) — 노트는 목록에만 넣고 열지 않는다.
const placeNow = () => `${window.KPTURouter?.current || ''} ${window.location.href}`;
export function openNewNote(note, {stay = false} = {}) {
  if (window.KPTUNoteLinks?.show?.(note, {stay}) || stay) return;
  void Promise.resolve().then(() => window.KPTULinkOpen?.({type: 'note', ref: note.id}, {})).catch(() => {});
}
export async function editMemo(h, anchor) {
  let row = null;
  await askAndSave(anchor, {text: h.memo ? '댓글 수정' : '댓글 달기', value: h.memo || '', placeholder: MEMO_HINT, lines: MEMO_ROWS, max: MEMO_MAX, ok: '저장'}, async value => {
    if ((value.trim() || null) === (h.memo || null)) return true;
    try { row = await saveAsking(base => setMemo(h.id, value, base), h, anchor); notify(row.memo ? '댓글을 저장했어요' : '댓글을 삭제했어요', {record: false}); return true; }
    catch (e) {
      notify(e?.code === 'gone' ? '이미 삭제한 밑줄이에요' : e?.fresh ? '저장하지 않았어요. 쓴 글은 입력창에 남아 있어요.' : failNote(e), {error: true, record: false});
      if (e?.code === 'gone' || e?.fresh) void loadHighlights({force: true}).catch(() => {});
      return e?.code === 'gone';
    }
  });
  return row;
}
export async function copyHighlight(h) {
  const ok = await copyText(copyOf(h));
  notify(ok ? '복사했어요' : '복사하지 못했어요. 다시 눌러 주세요.', {error: !ok, record: false});
}
const TIE_LEFT = ' · 연결한 곳에는 지워진 밑줄로 남아요'; // ui-words-ok 설계 3-5 알림 문구
const bringTies = (from, to) => moveTies('highlight', from, to).catch(() => notify('밑줄은 되살렸지만 연결은 되살리지 못했어요', {error: true}));
// 지우기: 작은 확인 → 지움 + [되돌리기](같은 글·메모·출처로 다시 저장).
export async function deleteHighlight(h, anchor) {
  if (!(await askConfirm(anchor, {text: '이 밑줄을 삭제할까요?', note: h.memo ? '댓글도 함께 삭제돼요' : '', ok: '삭제'}))) return false;
  const tied = countOf('highlight', h.id);
  try { await removeHighlight(h.id); }
  catch (e) { notify(failNote(e), {error: true, record: false}); return false; }
  const src = srcOfRow(h);
  notify(`밑줄을 삭제했어요${tied ? TIE_LEFT : ''}`, {deleted: true, label: '밑줄 삭제', undo: async () => {
    const back = await addHighlight(src, h.quote, {prefix: h.quote_prefix || '', suffix: h.quote_suffix || ''}, h.memo);
    await bringTies(h.id, back.id);
  }});
  return true;
}

// V89-HL2: 고른 글 줄의 [밑줄 저장]은 없앴다(결정 G '밑줄 기능 없음'). 지금까지의 밑줄 줄은 그대로 읽고(모아 보기·메뉴) 글 안에서는 형광펜으로 보인다.
// 고른 글 줄의 [노트로]: 저장하지 않고 고른 글 + 출처만 노트로.
export const noteFromSelection = info => noteWithNotice([draftOf(info?.source, info?.quote)]);
// S69-86 BRIEF-밑줄노트: 고른 글 줄의 [답글] — 한 줄 입력창에 메모를 쓰면 고른 글 + 메모 + 출처로 새 노트 하나(밑줄은 저장하지 않음, 글은 복사해 넣는다).
export async function replyFromSelection(info) {
  const draft = draftOf(info?.source, info?.quote);
  if (!draft.quote) return null;
  const anchor = info?.anchor?.isConnected && !info.anchor.closest('[hidden]') ? info.anchor : null;
  const memo = await askText(anchor, {text: '댓글 남기기', placeholder: MEMO_HINT, lines: MEMO_ROWS, max: MEMO_MAX, ok: '노트에 저장'});
  const n = replyNoteOf(draft, memo);
  if (!n) return null;
  try { const row = await createNoteDoc(n, rt()); notify('댓글을 노트에 저장했어요', {record: false}); return row; }
  catch (e) { notify(e?.message && !e?.status ? e.message : '노트에 저장하지 못했어요 · 잠시 뒤 다시', {error: true, record: false}); return null; }
}

// ---------- 형광펜(S70-16) ----------
// 글 안에 칠하는 표시(같은 표, mark_kind 'highlight'). 내 작업공간 주인만(기존 RLS 그대로). 칠하기 = 저장 — 모아 보기에도 나온다(V91-HL4). 메모는 메모 표(결정 G).
// 색 기억 = 가장 최근에 칠하거나 색을 바꾼 형광 줄의 색(서버 줄 — 기기 저장 없음, 다른 기기에서도 같다).
const markFail = e => (e?.status === 400 ? '형광펜을 아직 쓸 수 없어요 · 곧 열려요' : failNote(e));
// HLS1: 요약·시사점 칸 줄은 서버 칸(source_part, DB 20261209230000)이 적용되기 전에는 거절된다 — 깨지지 않고 한 줄 안내만(본문 칠하기는 그대로).
export const PART_REFUSED = '요약·시사점 칸 형광펜은 아직 쓸 수 없어요 · 곧 열려요';
// V89-HL2: 새 세 색(진한 초록·파랑·분홍)은 서버 검사(DB 20261208170000)가 적용되기 전에는 거절된다 — 깨지지 않고 한 줄 안내만.
export const NEW_COLOR_REFUSED = '이 색은 아직 저장되지 않아요 · 옅은 네 색이나 진한 노랑으로 칠해 주세요';
// 요청 5559번: 모양 칸(mark_style, DB 20270206000000)이 아직 없는 서버는 밑줄만 거절한다 — 깨지지 않고 한 줄 안내만(형광펜은 그대로).
export const UNDERLINE_REFUSED = '밑줄은 아직 쓸 수 없어요 · 곧 열려요';
const colorFail = (e, color, part = PART_BODY, style = '') => (e?.status === 400 && style === UNDERLINE ? UNDERLINE_REFUSED : e?.status === 400 && part !== PART_BODY ? PART_REFUSED : e?.status === 400 && isNewColor(color) ? NEW_COLOR_REFUSED : markFail(e));
let usedNow = null; // {color, style} 이 탭에서 막 쓴 색과 모양(칠한 표시를 다 지워도 이어 쓰게). 서버 줄에서 읽은 색이 기본.
window.addEventListener('kptu:session-changed', () => { usedNow = null; });
export const markLastColor = () => usedNow?.color || lastColor(rows);
export const markLastStyle = () => usedNow?.style || lastStyle(rows);
const used = row => { usedNow = {color: markColor(row.mark_color), style: markStyle(row)}; };
export async function saveMark(info, color, {quiet = false, style = ''} = {}) {
  if (!info?.source) { notify(style === UNDERLINE ? '이 글에는 밑줄을 그을 수 없어요' : '이 글은 형광펜을 칠할 수 없어요', {error: true, record: false}); return null; }
  const full = info.zoneEl?.textContent || '';
  let row;
  try { row = await addHighlight(info.source, info.quote, edgesOf(full, info.start, info.end), null, {kind: 'highlight', color: markColor(color), style}); }
  catch (e) { notify(e?.message === 'shape' ? (style === UNDERLINE ? '선택한 글에는 밑줄을 그을 수 없어요' : '선택한 글을 칠할 수 없어요') : colorFail(e, markColor(color), partOf(info.source), style), {error: true, record: false}); return null; }
  used(row);
  const name = STYLE_NAMES[markStyle(row)];
  if (!quiet) notify(`${name} · ${MARK_COLOR_NAMES[markColor(row.mark_color)]}`, {ms: 5000, label: name, undo: async () => { await removeHighlight(row.id); }});
  return row;
}
export const recolorMark = (h, color) => (!h?.id || markColor(h.mark_color) === markColor(color) ? Promise.resolve(h) : changeMark(h, {mark_color: markColor(color)}));
// 칠하기 ↔ 밑줄(요청 5559번): 같은 줄의 모양 칸만 바꾼다(줄 id가 그대로라 댓글·연결·날짜가 끊기지 않는다). 그 자리에 바꿀 모양이 이미 있으면 겹쳐 안 보이게 되므로 바꾸지 않는다.
export async function restyleMark(h, style) {
  const to = styleOf(style);
  if (!h?.id || markStyle(h) === to) return h;
  const zone = zoneOfMark(h), at = zone && locate(zoneText(zone), h);
  if (at && markAt(zone, at.start, at.end, to)) { notify(`이 자리에 이미 ${STYLE_NAMES[to]}이 있어요`, {record: false}); return null; }
  return changeMark(h, {mark_style: to === UNDERLINE ? UNDERLINE : null});
}
async function changeMark(h, change) {
  try {
    const saved = await rt().api(`/rest/v1/app_news_highlights?id=eq.${q(h.id)}&workspace_id=eq.${q(workspaceOf())}`, {method: 'PATCH', prefer: 'return=representation', body: {...change, updated_at: new Date().toISOString()}, singleFlight: false});
    const row = withArticleId(Array.isArray(saved) ? saved[0] : null);
    if (!row?.id) throw Object.assign(new Error('gone'), {code: 'gone'});
    rows = (rows || []).map(x => (x.id === h.id ? row : x));
    used(row);
    emit();
    return row;
  } catch (e) { notify(e?.code === 'gone' ? `이미 삭제한 ${STYLE_NAMES[markStyle(h)]}이에요` : colorFail(e, change.mark_color, PART_BODY, change.mark_style), {error: true, record: false}); return null; }
}
// V90-HL3: 칠한 곳을 지울 때 그 칠에 단 메모(그 자리와 겹치고 다른 칠이 덮지 않은 메모)도 함께 지운다 — 메모만 남지 않게.
// 글 칸은 지금 그 칠이 그려진 칸(memoZones)에서 찾는다. 칸을 못 찾으면(이미 닫힘) 메모는 그대로 둔다(메모 탭에서 따로 지움).
function zoneOfMark(h) {
  const id = String(h?.id || '').replace(/[^0-9a-zA-Z-]/g, '');
  return id ? [...memoZones].find(z => z.isConnected && z.querySelector(`mark[data-hl-kind="highlight"][data-hl-id="${id}"]`)) || null : null;
}
function memosOfMark(h) {
  const zone = zoneOfMark(h);
  const src = zone ? zoneSourceOf(zone) : null;
  // V91-HL4: 글 칸 밖(밑줄 목록 ⋯ [삭제])에서 지우면 그 줄에 붙어 보이던 메모(rowMemos)를 함께 지운다.
  // 요청 5559번: 같은 글에 함께 쓴 다른 모양(칠하기·밑줄)이 아직 그 댓글의 글을 덮고 있으면 댓글은 남는다(글 칸 안에서 지울 때와 같다).
  if (!zone || !src?.id) {
    const twins = sourceMarks(h.source_type, h.source_id, markPart(h)).filter(x => isHighlight(x) && x.id !== h.id && markStyle(x) !== markStyle(h));
    return rowMemos(h).filter(m => !twins.some(x => locate(x.quote, {quote: m.quote})));
  }
  const mine = partMemos(src.type, src.id, markPart(h));
  if (!mine.length) return [];
  const others = sourceMarks(h.source_type, h.source_id, markPart(h)).filter(x => isHighlight(x) && x.id !== h.id);
  return memosUnderMark(zoneText(zone), mine, h, others);
}
// 지우기: 확인 없이 지우고 [되돌리기](5초 — 같은 글·같은 색·같은 모양으로 다시 칠하고, 함께 지운 메모도 되살림).
export async function eraseMark(h) {
  if (!h?.id) return false;
  const memos = memosOfMark(h);
  const tied = countOf('highlight', h.id), memoTied = memos.some(memoTies);
  try { await removeHighlight(h.id); }
  catch (e) { notify(failNote(e), {error: true, record: false}); return false; }
  const gone = [];
  for (const m of memos) { try { if (await removeMemo(m.id)) gone.push(m); } catch { /* 아래에서 알린다 */ } }
  const src = srcOfRow(h);
  const left = memos.length - gone.length; // 서버가 못 지운 메모(알림 한 줄에 함께 알림 — 알림은 한 번에 하나만 보인다)
  const name = STYLE_NAMES[markStyle(h)];
  const text = (gone.length ? `${name}과 댓글을 삭제했어요` : `${name}을 삭제했어요`) + (left ? ` · 댓글 ${left}개는 남았어요 · 댓글 탭에서 삭제해 주세요` : '');
  notify(text + (tied ? TIE_LEFT : memoTied ? MEMO_TIE_LEFT : ''), {deleted: true, label: gone.length ? `${name}·댓글 삭제` : `${name} 삭제`, undo: async () => {
    const back = await addHighlight(src, h.quote, {prefix: h.quote_prefix || '', suffix: h.quote_suffix || ''}, null, {kind: 'highlight', color: h.mark_color, style: markStyle(h)});
    await bringTies(h.id, back.id);
    for (const m of gone) await restoreMemo(m);
  }});
  return true;
}
// 고른 자리 [start, end)가 이미 그 모양(칠하기·밑줄)으로 표시한 곳인가(글 칸에 그려 둔 표시로 찾는다).
export function markAt(zoneEl, start, end, style) {
  if (!zoneEl) return null;
  const ids = new Set([...zoneEl.querySelectorAll('mark.hl-mark[data-hl-kind="highlight"]')].map(m => m.dataset.hlId));
  if (!ids.size) return null;
  const list = (rows || []).filter(h => ids.has(h.id) && markStyle(h) === styleOf(style));
  return highlightAt(markRanges(zoneText(zoneEl), list), list, start, end);
}
// ---------- 메모(V89-HL2 결정 G) ----------
// 고른 글 줄의 [메모]: 한 줄 입력창 → 메모 표(app_memos, 대상 = 그 글, quote = 고른 글 앞 1000자)에 남긴다. 고른 곳이 아직 칠해지지 않았으면
// 마지막 색으로 함께 칠한다(메모는 '칠한 문단 아래 한 줄'). 칠하기가 실패해도 메모는 남는다(메모 탭·문단 아래 한 줄은 고른 글로 자리를 찾는다).
export async function memoFromSelection(info) {
  const src = info?.source, quote = memoQuote(info?.quote);
  if (!src?.id || !MEMO_TYPES.includes(src.type) || !quote) { notify('이 글에는 댓글을 남길 수 없어요', {error: true, record: false}); return null; }
  const anchor = info?.anchor?.isConnected && !info.anchor.closest('[hidden]') ? info.anchor : null;
  const body = cleanMemo(await askText(anchor, {text: '댓글', placeholder: MEMO_HINT, lines: MEMO_ROWS, max: MEMO_MAX, ok: '저장'}));
  if (!body) return null;
  // HLS1: 요약·시사점 칸 메모는 그 칸 형광 줄이 있어야 그 칸 메모로 보인다(memoPart) — 칠하기를 먼저 하고, 못 칠하면 메모도 남기지 않는다(안내는 saveMark가).
  const inPart = partOf(src) !== PART_BODY;
  if (inPart && !info.mark && !(await saveMark(info, markLastColor(), {quiet: true, style: info.style}))) return null;
  let saved;
  try { await loadMemos(); saved = await leaveMemo({type: src.type, id: src.id, title: src.title || null}, body, {quote}); }
  catch (e) { notify(e?.message && !e?.status ? e.message : '댓글을 저장하지 못했어요 · 잠시 뒤 다시', {error: true, record: false}); return null; }
  notify('댓글을 남겼어요', {ms: 5000, label: '댓글', undo: async () => { await removeMemo(saved.id); }});
  if (!inPart && !info.mark && info.zoneEl) void saveMark(info, markLastColor(), {quiet: true, style: info.style});
  return saved;
}
// 고른 글 줄(text-select-bar.js)에 주는 형광펜·메모 묶음. 글 칸 주인은 bindSelectZone(…, {marks: markActions})로 켠다.
export const markActions = Object.freeze({save: saveMark, recolor: recolorMark, erase: eraseMark, lastColor: markLastColor, lastStyle: markLastStyle, find: markAt, memo: memoFromSelection});

// ---------- 글 칸 위에 칠하기 ----------
// 요청 5504번: 예전에 글자로만 그리던 칸을 서식 있는 그림으로 바꾼 화면은 그때의 글자를 함께 알려 준다 — 그때 그은 밑줄·댓글이 지금 칸의 같은 글에 남는다(model locate).
const oldTexts = new WeakMap(); // 글 칸 → {text}
export const keepOldText = (zoneEl, text) => { if (zoneEl) oldTexts.set(zoneEl, {text: String(text ?? '')}); };
const zoneText = zoneEl => (oldTexts.has(zoneEl) ? {text: zoneEl.textContent, was: oldTexts.get(zoneEl)} : zoneEl.textContent);
const SKIP = 'button,textarea,input,select,[contenteditable]';
// zoneEl 안 글자에서 밑줄 자리를 찾아 <mark class="hl-mark">로 감싼다. 먼저 있던 표시는 걷는다(칸 글자는 그대로).
export function paintMarks(zoneEl, list) {
  if (!zoneEl) return;
  for (const l of zoneEl.querySelectorAll('.hl-memo-line')) l.remove();
  for (const m of zoneEl.querySelectorAll('mark.hl-mark')) m.replaceWith(...m.childNodes);
  zoneEl.normalize();
  if (list?.length) paintPens(zoneEl, list);
  paintMemoLines(zoneEl);
  paintTies(zoneEl);
}
// LINK(요청 4325): 이어진 밑줄 끝의 작은 ↔N. 글자는 data-tie(::after)에만 둬 글 칸 글자(textContent)에 섞이지 않는다. 개수는 한 번에 묶어 읽는다.
function paintTies(root) {
  const last = new Map();
  for (const m of root.querySelectorAll('mark.hl-mark')) { delete m.dataset.tie; last.set(m.dataset.hlId, m); }
  for (const [id, m] of last) { const n = countOf('highlight', id); if (n) m.dataset.tie = `↔${n}`; }
}
onCounts(() => paintTies(document));
// HLS1: 글 칸 글자에서 자리를 못 찾는 줄(칸 글이 다시 만들어짐 — 요약 갱신). 부른 칸 주인이 그 칸 아래 한 줄 안내를 그린다.
export const unplaced = (zoneEl, list) => (zoneEl ? (list || []).filter(h => !locate(zoneText(zoneEl), h)) : []);
function paintPens(zoneEl, list) {
  // 자리를 글자 마디에 옮겨 감싸기는 공용(mark-wrap.mjs — 공유 받은 화면과 같은 손질). 여기는 표시 하나의 모양만 정한다.
  // 칠하기 → 밑줄 차례로 켜마다 감싼다(model markLayers): 같은 글자에 둘 다 있으면 밑줄이 안쪽이라 누르면 밑줄 메뉴가 먼저 열린다.
  for (const layer of markLayers(zoneText(zoneEl), list)) wrapRanges(zoneEl, layer, seg => {
    const mark = document.createElement('mark');
    const row = highlightById(seg.id), pen = isHighlight(row), line = isUnderline(row);
    mark.className = pen ? `hl-mark ${line ? 'hl-ul' : 'hl-pen'} hl-c-${markToken(row.mark_color)}` : 'hl-mark';
    mark.dataset.hlId = seg.id;
    if (pen) mark.dataset.hlKind = 'highlight';
    if (line) mark.dataset.hlStyle = UNDERLINE;
    if (seg.first) { mark.tabIndex = 0; mark.setAttribute('role', 'button'); mark.setAttribute('aria-label', pen ? `${STYLE_NAMES[markStyle(row)]} ${MARK_COLOR_NAMES[markColor(row.mark_color)]} — 색 바꾸기·삭제` : '밑줄 — 댓글 보기'); }
    return mark;
  }, SKIP);
}
// V89-HL2 결정 G: 고른 글 메모는 그 문단 아래 한 줄. 글자는 data-memo(::before로 그림)에만 둬 글 칸 글자(textContent — 형광 자리 계산)에 섞이지 않는다.
// 글 칸의 출처는 고른 글 줄에 묶인 칸(zoneSourceOf)에서 안다. 메모 목록이 바뀌면(남기기·지우기) 그린 칸을 다시 그린다.
const memoZones = new Set();
const BLOCK = 'p,li,blockquote,h1,h2,h3,h4,h5,h6,pre,figcaption,dd,dt,td';
let memosAsked = false;
onMemos(() => { for (const z of [...memoZones]) { if (!z.isConnected) memoZones.delete(z); else { for (const l of z.querySelectorAll('.hl-memo-line')) l.remove(); z.normalize(); paintMemoLines(z); } } });
function paintMemoLines(zoneEl) {
  const src = zoneSourceOf(zoneEl);
  if (!src?.id || !MEMO_TYPES.includes(src.type)) { memoZones.delete(zoneEl); return; }
  memoZones.add(zoneEl);
  if (!memosAsked) { memosAsked = true; void loadMemos().catch(() => {}); }
  const mine = partMemos(src.type, src.id, partOf(src));
  const full = mine.length ? zoneEl.textContent : '', pre = mine.length && /^pre/.test(getComputedStyle(zoneEl).whiteSpace || '');
  for (const spot of memoSpots(zoneText(zoneEl), mine)) {
    const end = textAt(zoneEl, Math.max(spot.start, spot.end - 1) + 1);
    if (!end) continue;
    const pen = end.n.parentElement?.closest?.('mark[data-hl-kind="highlight"]'), block = end.n.parentElement?.closest?.(BLOCK);
    const line = document.createElement('span');
    line.className = 'hl-memo-line' + (pen ? ` hl-c-${markToken(highlightById(pen.dataset.hlId)?.mark_color)}` : '');
    line.dataset.memo = spot.body;
    line.dataset.memoHead = aiHead(spot.id) + memoPreview(spot.body); // 접힌 한 줄 = 첫 줄(CSS ::before). 펼치면 전체가 서식대로(openMemoLine)
    line.dataset.memoId = spot.id;
    memoTies(memoById(spot.id)); // 메뉴를 열기 전에 연결 개수를 알아 둔다
    line.tabIndex = 0;
    line.setAttribute('role', 'button');
    line.setAttribute('aria-expanded', 'false');
    line.setAttribute('aria-label', `댓글 펼치기: ${aiHead(spot.id)}${memoPreview(spot.body)}`);
    if (openMemoIds.has(spot.id)) setMemoLineOpen(line, true); // 다시 그려도 펼친 메모는 그대로
    if (block && block !== zoneEl && zoneEl.contains(block)) { block.append(line); continue; }
    // 문단 칸이 없는 글(줄바꿈 그대로인 원문): 그 줄 끝(다음 줄바꿈) 뒤, 없으면 고른 글 끝 뒤.
    const nl = pre ? full.indexOf('\n', spot.end) : -1, at = nl >= 0 ? textAt(zoneEl, nl + 1) : end;
    const r = document.createRange();
    try { r.setStart(at.n, at.o); r.collapse(true); r.insertNode(line); } catch { /* 자리를 못 잡으면 그리지 않는다(메모 탭에 그대로) */ }
  }
  revealBodyMemo(zoneEl, src);
}
// HLJ1(요청 3958번): 메모 모아 보기에서 연 '글 일부에 단 메모'는 본문 속 그 자리(칠한 글 ~ 그 아래 메모 한 줄)로 간다.
// 본문을 그리는 모든 화면(읽을 거리 글·저장한 글·노트·텔레그램 원문)이 칠할 때 이 함수(paintMarks → paintMemoLines)를 거치므로 여기 한 곳에서 한다:
// 메모 목록이 왔고 글 칸이 화면에 보일 때 요청을 꺼내 옮긴다(아직이면 다음 그리기 — 늦게 오는 본문은 글 칸 주인이 그린 뒤, 메모 목록은 onMemos가 다시 칠할 때).
// 그 글이 본문에 없으면(원문이 바뀜) 아래 메모 칸 그 줄로 넘긴다(memo-reveal.js memoToThread).
// 글 칸이 아직 숨은 화면에 있으면(화면을 옮기는 중 — 글 칸은 먼저 그려지고 화면은 뒤에 보임) 보이게 되는 순간(크기가 생김) 한 번 다시 본다.
const waitingShow = new WeakSet();
function whenShown(zoneEl, again) {
  if (waitingShow.has(zoneEl)) return;
  waitingShow.add(zoneEl);
  const ro = new ResizeObserver(() => {
    if (!zoneEl.isConnected) { ro.disconnect(); waitingShow.delete(zoneEl); return; } // 다시 그려진 새 칸이 스스로 다시 본다
    if (!zoneEl.getClientRects().length) return;
    ro.disconnect(); waitingShow.delete(zoneEl); again();
  });
  ro.observe(zoneEl);
}
function revealBodyMemo(zoneEl, src) {
  if (!memoState().loaded || !zoneEl.isConnected) return;
  if (!zoneEl.getClientRects().length) { whenShown(zoneEl, () => { const s = zoneSourceOf(zoneEl); if (s?.id) revealBodyMemo(zoneEl, s); }); return; }
  const id = takeBodyMemo(src.type, src.id);
  if (!id) return;
  const memo = memosNow().find(m => m.id === id);
  // HLS1: 요약·시사점 칸 메모(memoPart)는 그 칸이, 본문 메모는 본문 칸이 맡는다 — 다른 칸이 먼저 꺼내 메모 칸으로 넘기지 않게
  // 요청을 다시 두고 그 칸으로(아직 안 그려졌으면 그 칸이 그릴 때 꺼낸다).
  const want = memo ? memoPart(memo, allSourceMarks(src.type, src.id)) : PART_BODY;
  if (want !== partOf(src)) {
    keepBodyMemo(src.type, src.id, id);
    const right = [...memoZones].find(z => z !== zoneEl && z.isConnected && zoneSourceOf(z)?.type === src.type && zoneSourceOf(z)?.id === src.id && partOf(zoneSourceOf(z)) === want);
    if (right) revealBodyMemo(right, zoneSourceOf(right));
    // A29: 그 칸(요약·시사점)이 아직 없으면(접혀 있음) 글 칸 주인에게 펼쳐 달라고 알린다 — 펼쳐 그려지면 그 칸이 요청을 꺼낸다.
    else zoneEl.dispatchEvent(new CustomEvent('kptu:hl-part-needed', {bubbles: true, detail: {part: want}}));
    return;
  }
  // 요약·시사점 칸은 본문 아래에 있다 — 본문 칸이 아직 안 그려졌으면(본문이 늦게 옴) 지금 옮겨도 늦게 온 본문이 밀어낸다.
  // 요청을 다시 두고 본문 칸이 그릴 때(위 갈래로 이 칸에 넘김) 옮긴다.
  if (partOf(src) !== PART_BODY && ![...memoZones].some(z => z.isConnected && zoneSourceOf(z)?.type === src.type && zoneSourceOf(z)?.id === src.id && partOf(zoneSourceOf(z)) === PART_BODY)) {
    keepBodyMemo(src.type, src.id, id);
    return;
  }
  const line = zoneEl.querySelector(`.hl-memo-line[data-memo-id="${CSS.escape(id)}"]`);
  const spot = line && memo ? memoSpots(zoneText(zoneEl), [memo])[0] : null;
  if (!spot) {
    // 같은 원문의 다른 글 칸(요약·시사점 칸 등)에 그 메모 줄이 있으면 그 칸에서.
    const other = [...memoZones].find(z => z !== zoneEl && z.isConnected && z.querySelector(`.hl-memo-line[data-memo-id="${CSS.escape(id)}"]`) && zoneSourceOf(z)?.id === src.id);
    if (other) { keepBodyMemo(src.type, src.id, id); revealBodyMemo(other, zoneSourceOf(other)); return; }
    // 글 전체 메모·본문에서 못 찾은 메모: 본문(과 글 안 사진)이 자리를 잡은 뒤 아래 메모 칸 그 줄로.
    void imagesReady(zoneEl).then(() => memoToThread(src.type, src.id, id)); return;
  }
  const rectOf = () => {
    const now = zoneEl.querySelector(`.hl-memo-line[data-memo-id="${CSS.escape(id)}"]`), from = textRect(zoneEl, spot.start, spot.end);
    if (!now || !from) return null;
    const to = now.getBoundingClientRect();
    return {top: Math.min(from.top, to.top), height: Math.max(from.bottom, to.bottom) - Math.min(from.top, to.top)};
  };
  void bringIntoBand(zoneEl, rectOf).then(r => {
    if (r === null) { // 기다리는 사이 글 칸이 다시 그려졌다 — 지금 붙어 있는 같은 원문 칸에서 다시
      keepBodyMemo(src.type, src.id, id);
      for (const z of memoZones) if (z.isConnected) { const s = zoneSourceOf(z); if (s?.type === src.type && s.id === src.id) { revealBodyMemo(z, s); break; } }
      return;
    }
    if (!r) { memoToThread(src.type, src.id, id); return; }
    const now = zoneEl.querySelector(`.hl-memo-line[data-memo-id="${CSS.escape(id)}"]`);
    now?.focus?.({preventScroll: true});
    const pen = now ? textAt(zoneEl, Math.max(spot.start, spot.end - 1) + 1)?.n.parentElement?.closest?.('mark.hl-mark') : null;
    const marks = pen ? [...zoneEl.querySelectorAll(`mark.hl-mark[data-hl-id="${CSS.escape(pen.dataset.hlId)}"]`)] : [];
    flash([...marks, now].filter(Boolean));
  });
}
// 본문 메모 요청이 왔을 때 이미 그려져 보이는 같은 원문 글 칸이 있으면(같은 화면 안에서 연 경우) 바로 그 자리로.
onMemoReveal(() => { for (const z of [...memoZones]) { if (!z.isConnected) { memoZones.delete(z); continue; } const s = zoneSourceOf(z); if (s?.id) revealBodyMemo(z, s); } });
// HLM1(요청 3944번, 2026-12-09): 메모 줄 누르기·Enter·Space = 그 메모 고치기(옛 펼침·접힘 대신 — 고치는 칸에 긴 메모 전체가 보인다).
// 우클릭·Shift+F10·폰 꾹 누르기(C6) = 메모 줄 메뉴 [메모 수정]·[메모 삭제](글 전체 메뉴가 아니라 그 메모 하나). 삭제는 메모만 — 칠은 그대로.
// 고치기·달기·지우기는 모두 아래 한 곳(editMemoRow·memoOnRow·removeMemoRow)을 거친다 — 칠한 곳 메뉴·목록 ⋯도 같은 길.
// 요청 4324: 메모 입력 칸은 여러 줄(붙여 넣은 글의 줄바꿈·빈 줄·목록이 그대로 남는다). 저장은 Ctrl+Enter 또는 [저장].
const MEMO_HINT = '생각을 적어요', MEMO_ROWS = 4;
// AI 연결이 단 댓글은 줄 앞에 작은 'AI'(요청 5575번).
const aiHead = id => (isAiMemo(memoById(id)) ? `${AI_MEMO} · ` : '');
const memoById = id => (memosNow() || []).find(m => m.id === id) || null;
async function editMemoRow(m, anchor) {
  if (!m?.id) return null;
  let removed = null;
  const row = await editMemoAsk(m, anchor, {placeholder: MEMO_HINT, lines: MEMO_ROWS, max: MEMO_MAX}, async value => {
    const body = cleanMemo(value);
    if (body) return body;
    removed = await removeMemoRow(m); return {done: true}; // 비우고 저장 = 메모 삭제(옛 밑줄 메모와 같다) — 되돌리기 있음
  });
  return row || removed;
}
const removeMemoRow = m => dropMemo(m);
// 요청 4324(2026-12-13 사용자 "긴 메모를 누르면 메모 전체가 보여야 되는데 지금 수정창이 뜨네"): 메모 줄 누르기·Enter·Space = 그 자리에서 전체 펼침/접기(수정 창 아님 — HLM1 변경).
// 수정은 펼친 메모의 ⋯ 또는 줄 메뉴(우클릭·꾹 누르기)의 [메모 수정]. 펼친 글은 줄 안 shadow 칸에 그려 글 칸 글자(textContent — 칠한 자리 계산)에 섞이지 않는다.
// 펼침 상태는 이 화면 메모리(openMemoIds)만 — 메모 목록이 바뀌어 줄을 다시 그려도 그대로.
const openMemoIds = new Set();
const SHADOW_CSS = ':host{display:block}.ai{display:block;font-size:var(--ds-text-meta,12px);color:var(--kptu-muted)}.b{min-width:0}.b p,.b ul,.b ol{margin:0;white-space:normal;overflow-wrap:anywhere}.b p+p,.b p+ul,.b p+ol,.b ul+p,.b ol+p,.b ul+ul,.b ol+ol,.b ul+ol,.b ol+ul{margin-top:6px}.b ul,.b ol{padding-left:1.3em}.b strong{font-weight:700;color:var(--kptu-ink)}.b a{color:var(--kptu-link,var(--kptu-primary-ink));text-decoration:underline;word-break:break-all}'
  + '.more{float:right;margin:-2px 0 0 6px;min-width:32px;min-height:28px;padding:0 6px;border:0;border-radius:var(--ds-radius-control,8px);background:transparent;color:var(--kptu-muted);font:inherit;cursor:pointer}.more:focus-visible,.b a:focus-visible{outline:2px solid var(--kptu-link,var(--kptu-primary-ink));outline-offset:1px}';
function setMemoLineOpen(line, on) {
  const id = line?.dataset?.memoId, m = memoById(id);
  if (!id || !m) return;
  const root = line.shadowRoot || line.attachShadow({mode: 'open'});
  if (on) {
    root.innerHTML = `<style>${SHADOW_CSS}</style><button type="button" class="more icon-btn" data-hl-memo-more aria-haspopup="true" aria-label="댓글 메뉴"><span class="more-dots" aria-hidden="true">⋯</span></button>${isAiMemo(m) ? `<b class="ai">${AI_MEMO}</b>` : ''}<div class="b">${memoBodyHtml(m.body, esc, {cls: 'memo-th-link', pcls: 'mb'})}</div>`;
    root.querySelectorAll('a').forEach(a => a.removeAttribute('class'));
    openMemoIds.add(id);
  } else { root.replaceChildren(); openMemoIds.delete(id); }
  line.classList.toggle('is-open', on);
  line.setAttribute('aria-expanded', String(on));
  line.setAttribute('aria-label', `${on ? '댓글 접기' : '댓글 펼치기'}: ${aiHead(id)}${memoPreview(m.body)}`);
}
const toggleMemoLine = line => setMemoLineOpen(line, !line.classList.contains('is-open'));
const MEMO_LINE_ITEMS = Object.freeze([{id: 'edit', label: '댓글 수정'}, {id: 'delete', label: '댓글 삭제', last: true}]);
function openMemoLineMenu(line, at, trigger = null) {
  const id = line?.dataset?.memoId;
  if (!memoById(id)) return false;
  return openRowMenu(trigger || line, {key: `memo:${id}`, label: '댓글', items: withMemoTies(MEMO_LINE_ITEMS, memoById(id)), at, row: line,
    run: (act, trigger) => { const m = memoById(id), anchor = trigger?.isConnected ? trigger : null; if (!m) return; if (act === 'edit') void editMemoRow(m, anchor); else if (act === 'delete') void removeMemoRow(m); else runMemoTies(act, m, anchor); }});
}
// 칠 하나에 단 메모(글 칸에 있으면 그 칠 자리, 없으면 목록 줄 메모) 중 가장 나중 것 — 칠한 곳 메뉴 [메모 수정]이 고칠 메모.
const markMemo = h => { const list = memosOfMark(h); return list.length ? list.reduce((a, b) => (String(b.created_at || '') >= String(a.created_at || '') ? b : a)) : null; };
const penMemoButton = h => (MEMO_TYPES.includes(h.source_type) ? `<button type="button" class="row-act" data-hl-menu="pen-memo">${markMemo(h) ? '댓글 수정' : '댓글 달기'}</button>` : '');
// 밑줄을 누르면 작은 메뉴. container 하나에 한 번만 붙인다(글 칸을 다시 그려도 그대로).
// LINK(요청 4325): 모든 밑줄 메뉴에 [연결 N개 보기](있을 때, 맨 위)·[노트로 이어 쓰기]·[연결하기].
const tieView = h => { const n = countOf('highlight', h.id); return n ? `<button type="button" class="row-act" data-hl-menu="ties">연결 ${n}개 보기</button>` : ''; };
const tieActs = `<button type="button" class="row-act" data-hl-menu="note">${MENU_WORDS.noteContinue}</button><button type="button" class="row-act" data-hl-menu="link">${MENU_WORDS.link}</button>`;
const tieTitle = h => String(h.quote || '').replace(/\s+/g, ' ').trim().slice(0, 60);
const openTies = (act, h, anchor) => window.KPTULinkOpen({type: 'ties', act, me: {type: 'highlight', ref: h.id}, title: tieTitle(h), name: '밑줄', text: h.quote, place: h.source_title, newNote: {
  create: title => createNoteDoc({title: String(title || '새 노트').slice(0, 120), raw_text: ''}, rt()),
  open: saved => openNewNote(saved)}}, {trigger: anchor});
const markMenu = createAnchoredMenu({id: 'hlMarkMenu', className: 'topline-add-menu os-menu hl-menu', label: '밑줄 메뉴', historyKey: 'kptuHighlightMenu', key: t => t?.dataset?.hlId || '', boxWidth: 240, actDetached: true,
  render: id => {
    const h = highlightById(id);
    if (!h) return '<p class="hl-menu-memo">이미 삭제한 밑줄이에요</p>';
    if (isHighlight(h) && menuList) {
      // V91-HL4: 밑줄 목록 줄의 ⋯(글 칸 밖) — 형광 줄도 옛 밑줄 줄과 같은 차례: 메모 · [메모 달기] · [원문에서 보기] · [노트로] · [복사] · [삭제].
      const memo = rowMemoText(h);
      return `${tieView(h)}${memo ? `<p class="hl-menu-memo"><span class="hl-menu-k">댓글</span>${esc(memo)}</p>` : ''}${penMemoButton(h)}${menuSource ? '<button type="button" class="row-act" data-hl-menu="source">원문에서 보기</button>' : ''}${tieActs}<button type="button" class="row-act" data-hl-menu="copy">복사</button><button type="button" class="row-act" data-hl-menu="erase">삭제</button>`;
    }
    if (isHighlight(h)) {
      const now = markColor(h.mark_color), style = markStyle(h), to = otherStyle(style), line = style === UNDERLINE, under = highlightById(menuUnder);
      return `${tieView(h)}<div class="hl-menu-dots ui-swatches" role="group" aria-label="${STYLE_NAMES[style]} 색">${MARK_COLORS.map(c => swatchHtml({color: `var(--kptu-hl-${line ? 'ul' : 'mark'}-${markToken(c)})`, label: MARK_COLOR_NAMES[c], on: c === now, shape: line ? 'line' : '', attrs: {'data-hl-menu': 'color', 'data-hl-color': c}})).join('')}</div><button type="button" class="row-act" data-hl-menu="style">${STYLE_NAMES[to]}${to === FILL ? '으로' : '로'} 바꾸기</button>${under ? `<button type="button" class="row-act" data-hl-menu="under">겹친 ${isHighlight(under) ? '형광펜' : '밑줄'} 메뉴</button>` : ''}${penMemoButton(h)}${tieActs}<button type="button" class="row-act" data-hl-menu="copy">복사</button><button type="button" class="row-act" data-hl-menu="erase">삭제</button>`;
    }
    return `${tieView(h)}${h.memo ? `<p class="hl-menu-memo"><span class="hl-menu-k">댓글</span>${esc(h.memo)}</p>` : ''}<button type="button" class="row-act" data-hl-menu="memo">${h.memo ? '댓글 수정' : '댓글 달기'}</button>${menuSource ? '<button type="button" class="row-act" data-hl-menu="source">원문에서 보기</button>' : ''}${tieActs}<button type="button" class="row-act" data-hl-menu="copy">복사</button><button type="button" class="row-act" data-hl-menu="delete">삭제</button>`;
  },
  onAction: (button, active) => {
    const h = highlightById(active.id);
    if (!h) return;
    const a = button.dataset.hlMenu, at = active.trigger?.isConnected ? active.trigger : null;
    if (a === 'color') { void recolorMark(h, button.dataset.hlColor); return; }
    if (a === 'style') { void restyleMark(h, otherStyle(markStyle(h))); return; }
    if (a === 'under') { const under = document.querySelector(`mark.hl-mark[data-hl-id="${CSS.escape(menuUnder)}"][tabindex]`); menuUnder = ''; if (under) markMenu.open(under); return; }
    if (a === 'erase') { void eraseMark(h); return; }
    if (a === 'link') { void openTies('link', h, at).catch(() => notify('연결 창을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false})); return; }
    if (a === 'ties') { void openTies('ties', h, at).catch(() => notify('연결을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false})); return; }
    if (a === 'pen-memo') { const m = markMemo(h); if (m) void editMemoRow(m, at); else void memoOnRow(h, at); return; }
    if (a === 'source') menuSource?.(h); else if (a === 'memo') void editMemo(h, at); else if (a === 'note') void noteWithNotice([h]); else if (a === 'copy') void copyHighlight(h); else if (a === 'delete') void deleteHighlight(h, at);
  }});
// onSource(h): 밑줄 목록이 글 상세 밖(노트 'News에서 › 밑줄')에 있을 때만 [원문에서 보기]를 더한다(그 글 그 자리로). 글 칸 안 밑줄 메뉴는 없음.
// menuList: 밑줄 목록 줄의 ⋯에서 열었나(openMarkMenu) — 글 칸 안 칠한 곳을 눌러 열면(bindMarks) false(색·복사·삭제).
// menuUnder: 누른 글자에 함께 그려진 바깥쪽 표시(밑줄 아래 칠한 형광펜)의 id — 밑줄이 다 덮어도 그 메뉴로 갈 수 있게 한 줄을 둔다.
let menuSource = null, menuList = false, menuUnder = '';
export const openMarkMenu = (trigger, {onSource = null, ...opts} = {}) => { menuSource = typeof onSource === 'function' ? onSource : null; menuList = true; return markMenu.open(trigger, opts); };
// V91-HL4: 목록의 형광 줄에 메모 달기 — 글 칸에서 [메모]와 같은 메모 표(app_memos, 대상 = 그 글, quote = 칠한 글 앞 1000자)라 글 안에서도 그 문단 아래 한 줄로 보인다.
async function memoOnRow(h, anchor) {
  const quote = memoQuote(h?.quote);
  if (!h?.source_id || !MEMO_TYPES.includes(h.source_type) || !quote) { notify('이 밑줄에는 댓글을 남길 수 없어요', {error: true, record: false}); return null; }
  const body = cleanMemo(await askText(anchor, {text: '댓글 달기', placeholder: MEMO_HINT, lines: MEMO_ROWS, max: MEMO_MAX, ok: '저장'}));
  if (!body) return null;
  let saved;
  try { await loadMemos(); saved = await leaveMemo({type: h.source_type, id: h.source_id, title: h.source_title || null}, body, {quote}); }
  catch (e) { notify(e?.message && !e?.status ? e.message : '댓글을 저장하지 못했어요 · 잠시 뒤 다시', {error: true, record: false}); return null; }
  notify('댓글을 남겼어요', {ms: 5000, label: '댓글', undo: async () => { await removeMemo(saved.id); }});
  return saved;
}
const underOf = mark => mark.parentElement?.closest('mark.hl-mark')?.dataset.hlId || '';
export function bindMarks(container) {
  if (!container || container.dataset.hlMarksBound) return;
  container.dataset.hlMarksBound = '1';
  const first = mark => container.querySelector(`mark.hl-mark[data-hl-id="${CSS.escape(mark.dataset.hlId)}"][tabindex]`) || mark;
  container.addEventListener('click', e => {
    const line = e.target.closest?.('.hl-memo-line');
    if (line && container.contains(line)) {
      const hit = e.composedPath?.()[0]; // shadow 칸 안 요소는 e.target이 줄로 바뀐다 — 실제 누른 요소로 본다
      if (hit?.closest?.('a')) return; // 글 속 주소는 링크만 열린다
      const more = hit?.closest?.('[data-hl-memo-more]');
      if (more) openMemoLineMenu(line, null, more); else toggleMemoLine(line);
      return;
    }
    const mark = e.target.closest?.('mark.hl-mark');
    if (!mark || !container.contains(mark)) return;
    // 이슈 4956 ③: 칠한 글이 주소(링크)이면 누름은 링크만 연다 — 밑줄 메뉴와 새 탭이 함께 뜨지 않게. 그 밑줄의 메뉴는 키보드(Enter)·밑줄 목록의 ⋯로 연다.
    const link = e.target.closest?.('a[href]');
    if (link && container.contains(link)) return;
    const sel = window.getSelection?.();
    if (sel && !sel.isCollapsed) return; // 글을 고르는 중이면 메뉴를 열지 않는다
    menuSource = null; menuList = false; menuUnder = underOf(mark);
    markMenu.open(first(mark));
  });
  // 메모 줄 우클릭·Shift+F10·폰 꾹 누르기 = 메모 줄 메뉴(공용 줄 메뉴 길 — 글 전체 우클릭 메뉴보다 먼저 받는다).
  bindRowMenuInput(container, {item: '.hl-memo-line', open: (line, at) => openMemoLineMenu(line, at)});
  container.addEventListener('keydown', e => {
    const line = e.target.closest?.('.hl-memo-line');
    if (line && e.composedPath?.()[0] === line && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleMemoLine(line); return; }
    const mark = e.target.closest?.('mark.hl-mark');
    if (!mark || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    menuSource = null; menuList = false; menuUnder = underOf(mark);
    markMenu.open(first(mark));
  });
}
// HL-밑줄위치로(2026-11-28 사용자 "밑줄 위치로 자동 이동했으면 좋겠어 찾기 어려워서"): 밑줄 줄(노트 › 밑줄·저장한 글 [밑줄]·News [밑줄])에서 글을 열었을 때 그 자리로 가는 공용 길 하나.
// 글 칸의 주인이 본문을 다 그리고 paintMarks까지 마친 뒤 한 번 부른다(늦게 오는 본문은 그 주인이 그린 뒤에 부름 — 여기서 기다리거나 setTimeout으로 다시 시도하지 않는다).
// - 저장한 밑줄 정보(앞뒤 글 포함, markRanges)로 칠한 <mark>를 우선, 없으면 같은 문장을 찾아 가장 가까운 곳(spotOf), 그래도 없으면 false(맨 위 그대로 — final이면 짧은 안내 한 번).
// - 가려지지 않는 자리로: 머리 줄(--kptu-stick-top) 아래·하단바(--kptu-mobile-tab-height) 위 띠 안(jumpDelta). 곧바로 옮기고(부드러운 스크롤은 도중에 끊긴다) 잠깐 밝힌다.
// - 글 안 사진이 아직 안 왔으면 그 사진이 오기를 기다렸다가 한 번 옮긴다(오고 나면 자리가 밀리므로). 기다리는 동안 손가락·키로 스크롤하면 사용자 뜻이 먼저라 옮기지 않는다.
// 답: 'exact'(저장한 자리) | 'near'(같은 문장) | false(못 찾음) | null(기다리는 사이 칸이 다시 그려져 못 옮김 — 새 칸에서 다시). final: 이제 더 기다릴 게 없다(본문·밑줄 목록 모두 도착) — 못 찾으면 안내를 띄운다.
export const REVEAL_GONE = '원문이 바뀌었어요 · 밑줄 자리를 못 찾아 글 맨 위에서 열었어요 · 밑줄은 그대로 있어요';
const probePx = (host, css) => { const p = document.createElement('span'); p.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;height:${css};width:0`; host.append(p); const v = p.getBoundingClientRect().height; p.remove(); return Number.isFinite(v) ? v : 0; };
function scrollerOf(el) {
  for (let n = el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return null;
}
function imagesReady(zoneEl) {
  const pending = [...zoneEl.querySelectorAll('img')].filter(img => !img.complete);
  for (const img of pending) if (img.loading === 'lazy') img.loading = 'eager'; // 늦게 그려지는 사진도 지금 받게(받은 뒤 자리가 밀리지 않게)
  return Promise.all(pending.map(img => new Promise(done => { img.addEventListener('load', done, {once: true}); img.addEventListener('error', done, {once: true}); })));
}
function textRect(zoneEl, start, end) {
  const w = document.createTreeWalker(zoneEl, NodeFilter.SHOW_TEXT);
  let pos = 0, from = null, to = null;
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const len = n.data.length;
    if (!from && start < pos + len) from = {n, o: start - pos};
    if (end <= pos + len) { to = {n, o: Math.max(0, end - pos)}; break; }
    pos += len;
  }
  if (!from || !to) return null;
  const r = document.createRange();
  try { r.setStart(from.n, from.o); r.setEnd(to.n, to.o); } catch { return null; }
  return r.getClientRects()[0] || null;
}
// 글 칸 안 한 자리(rectOf() = {top, height} 지금 화면 좌표)를 가려지지 않는 띠 안으로 옮기는 공용 길(밑줄 자리·메모 자리가 함께 쓴다).
// 글 안 사진이 아직 안 왔으면 오기를 기다렸다가 한 번 옮긴다. 기다리는 동안 사용자가 스크롤하면 옮기지 않는다.
// 답: true(옮겼거나 사용자 뜻대로 둠) | false(자리를 못 잼) | null(기다리는 사이 칸이 다시 그려짐 — 부른 쪽이 새 칸에서 다시).
async function bringIntoBand(zoneEl, rectOf) {
  let moved = true;
  const stop = () => { moved = false; };
  const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
  for (const t of events) window.addEventListener(t, stop, {passive: true, once: true});
  try { await imagesReady(zoneEl); } finally { for (const t of events) window.removeEventListener(t, stop); }
  if (!zoneEl.isConnected) return null;
  const rect = rectOf();
  if (!rect) return false;
  if (moved) {
    const sc = scrollerOf(zoneEl), box = sc?.getBoundingClientRect();
    const top = sc ? box.top : probePx(zoneEl, 'var(--kptu-stick-top,0px)'), bottom = sc ? box.bottom : innerHeight - probePx(zoneEl, 'calc(var(--kptu-mobile-tab-height,0px) + env(safe-area-inset-bottom,0px))');
    const d = jumpDelta({top: rect.top, height: rect.height, bandTop: top + 8, bandBottom: bottom - 8});
    if (d) { if (sc) sc.scrollTop += d; else window.scrollBy({top: d, behavior: 'instant'}); }
  }
  return true;
}
// 잠깐 밝히기: 다른 화면에서 연 기록과 같은 공용 표시(base-ui.css [data-journal-flash], record-flash.js). 끝나면 원래 모양 그대로.
function flash(els) {
  for (const m of els) {
    m.removeAttribute('data-journal-flash'); void m.offsetWidth; m.setAttribute('data-journal-flash', '');
    m.addEventListener('animationend', () => m.removeAttribute('data-journal-flash'), {once: true});
  }
}
export async function revealMark(zoneEl, id, {final = false, gone = REVEAL_GONE} = {}) {
  if (!zoneEl || !id) return false;
  const marks = [...zoneEl.querySelectorAll(`mark.hl-mark[data-hl-id="${CSS.escape(id)}"]`)];
  const row = highlightById(id);
  const spot = marks.length || !row ? null : spotOf(zoneText(zoneEl), row);
  if (!marks.length && !spot) { if (final) notify(gone, {record: false}); return false; }
  const r = await bringIntoBand(zoneEl, () => (marks.length ? marks[0].getClientRects()[0] || marks[0].getBoundingClientRect() : textRect(zoneEl, spot.start, spot.end)));
  if (r === null) return null; // 기다리는 사이 글 칸이 다시 그려졌다 — 부른 쪽이 새 칸에서 다시 부른다
  if (!r) { if (final) notify(gone, {record: false}); return false; }
  marks[0]?.focus?.({preventScroll: true});
  flash(marks); // 한 밑줄이 여러 마디면 모두. 끝나면 노란 밑줄 그대로.
  return marks.length ? 'exact' : 'near';
}
