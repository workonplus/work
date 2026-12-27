// 생활 › 옷장·식물의 목록에 줄을 넣고 삭제하는 쓰기(화면 없는 부분). 칸 하나를 고치는 쓰기는 화면이 quickAct를 바로 부른다.
import {quickAct} from './quick-act-core.mjs';

// 화면 바꾸기와 실패 처리를 부르는 쪽이 하는 쓰기를 공용 대기 줄(quickAct)에 올린다: freshRead가 이 쓰기를 기다리고, 먼저 떠난 읽기의 답은 버린다.
// 화면을 먼저 바꾸는 쪽은 바꾼 바로 다음에(기다림 없이) 부른다. 답·오류는 run의 것 그대로. run 안에서 freshRead를 기다리지 않는다(서로 기다리게 된다).
let wrote = 0;
export async function writing(run) {
  let out;
  await quickAct({key: `life-list:${++wrote}`, send: async () => { try { out = {value: await run()}; } catch (error) { out = {error}; } }});
  if ('error' in out) throw out.error;
  return out.value;
}
// 삭제하지 못한 줄(ids)을 제자리로 돌려놓는다. before = 삭제하기 전 목록. 그사이 넣은 줄은 맨 앞에, 고친 줄은 지금 값 그대로 남는다.
export function putBack(now, before, ids) {
  const live = new Map(now.map(n => [n.id, n])), had = new Set(before.map(n => n.id));
  return [...now.filter(n => !had.has(n.id)), ...before.filter(n => live.has(n.id) || ids.includes(n.id)).map(n => live.get(n.id) || n)];
}
