// 돌아보기 '그날' 줄을 누르면 원래 기록을 여는 곳. 창으로 열리는 것(일정·회의·사업영역)은 돌아보기 위에, 다른 화면은 뒤로가기 한 번이면 돌아온다.
// 새 여는 길을 만들지 않는다: 일정 = event-open.js, 회의·조직 기록·노트 = memo-open.js, 업데이트 = 정리함, 사업 기록 = 사업영역 관리 창.
import {openOnScreen} from './source-open.js';

const memo = request => async o => (await import('./memo-open.js')).openSource(request, o.ref);
const OPENERS = {
  event: async o => (await import('./event-open.js')).openGoogleEvent(o.ref, o.sub),
  report: memo('meeting'),
  org: memo('org_record'),
  note: memo('note'),
  update: async (o, rt) => { (await import('./basket-note-tasks.js')).requestBasketNoteFrom(o.ref, null, rt); return openOnScreen('basket'); },
  business: async o => { // 사업영역 관리 창(돌아보기 위, 업무일지와 같은 창)
    await window.KPTUViewLoader.load('projects');
    await window.KPTUAreaWindow.open({id:o.sub});
  },
};
export const openDayRecord = (open, rt = window.KPTURuntime) => OPENERS[open.kind](open, rt);
