// LINK-서로연결 둘째 묶음(요청 4325, 설계 10-2): 메모 한 개의 연결 — 메뉴 두 줄([연결 N개 보기]·[연결하기])과 지울 때 안내 한 곳.
// 메모 메뉴가 있는 세 자리(원문 아래 메모 칸·본문 속 메모 줄·메모 모아 보기 줄)가 모두 이것을 쓴다. 글자는 menu-words.mjs.
import {countOf} from './link-counts.js';
import {MENU_WORDS} from './menu-words.mjs';
import {removeMemo, restoreMemo} from './memo-store.js';
import {notify} from './small-notice.js';

// 옛 노트 댓글 줄(legacy)은 끝점이 아니다.
export const memoTies = m => (m?.id && !m.legacy ? countOf('memo', m.id) || 0 : 0);
// 메모 메뉴 항목에 끼우기: [연결 N개 보기]는 맨 위, [연결하기]는 맨 아래 [메모 삭제] 바로 위.
export function withMemoTies(items, m) {
  if (!m?.id || m.legacy) return items;
  const n = memoTies(m);
  return [...(n ? [{id: 'ties', label: `연결 ${n}개 보기`}] : []), ...items.slice(0, -1), {id: 'link', label: MENU_WORDS.link}, items.at(-1)];
}
// 고른 항목이 연결 것이면 하고 true.
export function runMemoTies(act, m, anchor) {
  if (act !== 'link' && act !== 'ties') return false;
  void open(act, m, anchor).catch(() => notify('연결을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false}));
  return true;
}
async function open(act, m, anchor) {
  const me = {type: 'memo', ref: m.id}, title = String(m.body || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (act === 'link') { const {openLinkPickerFor} = await import('./link-line.js'); return void await openLinkPickerFor(anchor, {me, title}); }
  const {openRecordSheet} = await import('./record-sheet.js');
  openRecordSheet({row: {raw_text: String(m.body || ''), summary: null}, title: '메모', meta: m.target_title || '', trigger: anchor, history: true, tie: {...me, title}});
}
// 메모 삭제: 바로 지우고 '메모를 삭제했어요 · [되돌리기]'(같은 글로 다시 남김, 연결도 옮김). 이어진 메모면 반대쪽에 남는다고 함께 알린다. 돌려줌: 지운 메모, 못 지웠으면 null.
export async function dropMemo(m, {onRestored = null} = {}) {
  if (!m?.id) return null;
  const tied = memoTies(m);
  let was;
  try { was = await removeMemo(m.id); }
  catch { notify('메모를 삭제하지 못했어요. 다시 눌러 주세요.', {error: true, record: false}); return null; }
  if (was) notify(`메모를 삭제했어요${tied ? ' · 연결한 곳에는 지워진 메모로 남아요' : ''}`, {deleted: true, label: '메모 삭제', undo: async () => { // ui-words-ok 설계 3-5 알림 문구
    try { await restoreMemo(was); onRestored?.(); } catch { notify('메모를 되돌리지 못했어요.', {error: true}); }
  }});
  return was;
}
