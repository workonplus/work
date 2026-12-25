// LINK-서로연결 2단계(요청 4325, 설계 5-2·16절): [비슷한 것 찾기]의 순수 계산 — DOM·네트워크 없음. 누를 때만 받는 link-similar.js가 쓴다(첫 화면에 딸려 오지 않게 link-model.mjs와 나눔).
import {linkKey, recordLinkPair, SIMILAR_KINDS} from './link-model.mjs';

// ── 비슷한 것 찾기(설계 5-2·16절) ── 묻고 답하는 종류는 서버 app_ties_similar와 같다. 한 번에 보이는 줄 셋(나머지는 줄이 빠지면 올라온다).
export const SIMILAR_SHOW = 3;
export function similarRows(answer) {
  return (Array.isArray(answer?.rows) ? answer.rows : []).filter(r => SIMILAR_KINDS.includes(r?.type) && r.ref)
    .map(r => ({type: r.type, ref: r.ref, key: linkKey(r), state: 'live', title: String(r.title || '제목 없음'), why: (Array.isArray(r.why) ? r.why : []).map(String).filter(Boolean).slice(0, 2)}));
}
// 까닭 한 줄: '도서관·야간이 겹쳐요'. 마지막 글자에 받침이 있으면 '이', 없으면 '가', 한글이 아니면 '이(가)'.
export function similarWhy(why) {
  const text = (why || []).join('·'), code = text.charCodeAt(text.length - 1) - 0xAC00;
  if (!text) return '';
  return `${text}${code >= 0 && code < 11172 ? (code % 28 ? '이' : '가') : '이(가)'} 겹쳐요`;
}
// [아니요]를 적을 자리: 노트 ↔ 사업 보고·업무 자료는 '관련' ✕와 같은 표(app_note_related_hidden), 그 밖은 연결 표의 거절 줄(설계 11-1).
export function dismissPlace(me, other) {
  const pair = recordLinkPair(me, other);
  return pair ? {table: 'hidden', noteId: pair.noteId, kind: pair.column === 'meeting_id' ? 'meeting' : 'document', targetId: pair.targetId} : {table: 'ties'};
}
