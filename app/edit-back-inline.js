// 목록·창 안에서 그 자리에 열리는 수정 칸(담당조직 정보·'지금' 문단·기록 줄·조직보고 줄·사업 보고 줄, 이슈 4877번): 뒤로가기 한 번 = 수정 칸만 닫힘(창·화면은 그대로), 한 번 더 = 창.
// 쓰던 글이 바뀌었으면 라우터의 공용 물음([닫기]·[머물기])으로 먼저 묻고, 저장하는 중이면 닫지 않는다. 화면 자리는 움직이지 않는다.
// 수정 칸이 여럿 열려 있어도 기록 칸은 하나만 쌓고 나중에 연 것부터 닫는다(칸마다 쌓으면 아래 것이 먼저 닫힐 때 빈 칸이 남아 뒤로가기가 헛돈다).
// editing()·dirty()·busy() = 지금 상태, end() = 저장 없이 닫기(그 화면의 [취소]와 같은 길). 수정 칸을 열고 닫는 곳마다 sync()를 부른다(여러 번 불러도 된다).
import {createEditBack} from './edit-back.js';

const open = [];
const trim = () => { for (let i = open.length; i--;) if (!open[i].editing()) open.splice(i, 1); }; // 창이 바뀌며 사라진 칸
const shared = createEditBack({name: 'inline-edit', close: ({ask} = {}) => {
  trim();
  const top = open.at(-1);
  if (!top) return true;
  if (top.busy() || (top.dirty() && !ask?.(top.text()))) return false;
  top.end();
  if (open.length) queueMicrotask(() => { if (open.length) shared.on(); });
  return true;
}});
if (typeof window !== 'undefined') window.addEventListener('kptu:view-changed', () => { open.length = 0; });
export function createInlineEditBack({editing, dirty, busy = () => false, end, text = () => '수정하던 내용을 저장하지 않고 닫을까요?'}) {
  const me = {editing, dirty, busy, end, text};
  return {sync() {
    trim();
    if (editing() && !open.includes(me)) open.push(me);
    if (open.length) shared.on(); else void shared.off({scroll: false});
  }};
}
