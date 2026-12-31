// 요청 5543번(설계 docs/design/note-publish.md 6절): 노트 [공유] 창의 '함께 넣기'(형광펜·댓글) 앱 쪽 한 곳 — 노트 화면(basket-notes.js)이 부른다.
// - 무엇이 있나: 이 노트 본문의 형광펜(text-highlights.js 목록)과 이 노트에 단 댓글(memo-store.js 목록). 두 목록의 주인은 그대로다(여기는 읽기만).
// - 보내기(PDF·HTML): 고른 것만 보낼 글 사본 위에 그린다(share-marks.mjs — 링크를 받은 화면과 같은 그리기). 글만 보내기는 댓글만 글 끝에 붙인다(글자에는 색이 없다).
// - 링크: 켬 값은 서버(짝 표)에 있다(note-publish.js setMarks) — 받는 화면에 무엇을 실을지는 서버가 그 값으로만 정한다.
// 기기에 아무것도 저장하지 않는다. 로그에 고른 글·댓글을 남기지 않는다.
import {loadHighlights, sourceMarks} from './text-highlights.js';
import {loadMemos, memosNow} from './memo-store.js';
import {isHighlight, markColor, DEFAULT_COLOR} from './text-highlights-model.mjs';
import {partStyles} from './part-styles.js';
import {SHARE_COMMENTS_TITLE} from './share-marks.mjs';
// 이 부품의 모양 파일(part-styles.js 표 — 형광펜·댓글 그리기 share-marks.css)을 부품이 열리기 전에 붙인다.
await partStyles('note-share-marks');

// 창을 열기 전에 두 목록을 받아 둔다(창이 열릴 때 이미 최종 모양 — 칸이 늦게 켜지며 바뀌지 않게). 못 읽으면 '없음'으로 본다.
export const loadNoteMarks = () => Promise.all([loadHighlights().catch(() => null), loadMemos().catch(() => null)]);
const pensOf = id => sourceMarks('note', id).filter(h => typeof h?.quote === 'string' && h.quote.trim());
const memosOf = id => (memosNow() || []).filter(m => m?.target_type === 'note' && m.target_id === id && typeof m.body === 'string' && m.body.trim())
  .slice().sort((a, b) => (Date.parse(a.created_at || '') || 0) - (Date.parse(b.created_at || '') || 0));
export const noteMarkCounts = id => ({highlights: pensOf(id).length, comments: memosOf(id).length});
// 그릴 값(받는 화면이 서버에서 받는 것과 같은 모양). pick = {highlights, comments} 고른 것만.
export function noteMarksFor(id, pick) {
  const out = {};
  if (pick?.highlights) out.highlights = pensOf(id).map(h => ({q: h.quote, p: h.quote_prefix || '', s: h.quote_suffix || '', c: isHighlight(h) ? markColor(h.mark_color) : DEFAULT_COLOR}));
  if (pick?.comments) out.comments = memosOf(id).map(m => (m.quote ? {body: m.body, q: m.quote} : {body: m.body}));
  return out;
}
// 보낼 글 사본(zone = 노트 글 칸) 위에 고른 것을 그린다. 맨 아래 댓글 묶음은 글 칸 바로 뒤에 붙인다.
export async function paintNoteMarks(zone, id, pick) {
  if (!zone || (!pick?.highlights && !pick?.comments)) return;
  const {paintShareMarks} = await import('./share-marks.mjs');
  const rest = paintShareMarks(zone, noteMarksFor(id, pick));
  if (rest) zone.after(rest);
}
// 글만 보내기: 댓글을 글 끝에 붙일 글자(없으면 ''). 고른 글이 있으면 그 글 한 줄(> …) 아래에 댓글.
export function noteCommentsText(id) {
  const rows = memosOf(id).map(m => [m.quote ? `> ${String(m.quote).replace(/\s+/g, ' ').trim()}` : '', String(m.body).trim()].filter(Boolean).join('\n'));
  return rows.length ? `[${SHARE_COMMENTS_TITLE}]\n${rows.join('\n\n')}` : '';
}
