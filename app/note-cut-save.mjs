// 이슈 4988번의 1번: 노트 저장이 서버에는 들어갔는데 답만 끊기면(시간 초과·연결 끊김) 부르는 화면은 옛 판을 들고 있어, 다시 저장할 때마다 '그사이 바뀌었어요'로 거절됐다.
// 노트 저장(고치기 화면·새 노트 창·큰 창·업무 자료 노트 창…)이 모두 지나는 basket-data.js saveNoteDoc 한 곳이 거절된 뒤 여기서 가린다:
// 서버의 지금 줄을 읽어 그 글이 답을 못 받은 내 저장(mine)과 같으면 내 저장이 들어간 것 — 그 판을 돌려주어 그 위에 이어 쓰게 한다.
// 다르면(정말 다른 곳에서 고침) null — 지금처럼 거절하고 서버 글을 덮지 않는다. 서식은 cleanDoc 결과끼리 견준다(블록 세대 표시 g가 달라도 같은 글).
import {cleanDoc} from './ed-schema.mjs';
import {sameValue} from './save-guard.mjs';

export const sameSaved = (row, sent) => Object.keys(sent).every(key => key === 'doc' ? sameValue(cleanDoc(row.doc), cleanDoc(sent.doc))
  : key === 'tags' ? sameValue(row.tags ?? [], sent.tags ?? []) : sameValue(row[key], sent[key]));
export async function landedAt({mine, version, read}) {
  let row = null;
  try { row = await read(); } catch { /* 못 읽으면 거절 그대로 */ }
  return row && row.updated_at !== version && mine.some(cut => sameSaved(row, cut.sent)) ? row.updated_at : null;
}
