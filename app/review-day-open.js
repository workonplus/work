// 돌아보기 '그날' 줄을 누르면 원래 기록을 여는 곳. 창으로 열리는 것(일정·회의·사업영역)은 돌아보기 위에, 다른 화면은 뒤로가기 한 번이면 돌아온다.
// 새 여는 길을 만들지 않는다: 일정 = event-open.js, 회의·조직 기록·노트 = memo-open.js, 업데이트 = 정리함, 사업 기록 = 사업영역 관리 창.
import {openOnScreen} from './source-open.js';
import {GONE_LINE} from './memo-model.mjs';
import {notify} from './small-notice.js';

const memo = request => async o => (await import('./memo-open.js')).openSource(request, o.ref);
// 업데이트 화면은 없는 글이면 말없이 목록을 보인다: 넘어가기 전에 아직 있는지 본다(휴지통 것은 RLS가 가린다).
async function updateThere(id, rt) {
  const ws = rt.context.read()?.workspace?.id || '';
  const rows = await rt.api(`/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${encodeURIComponent(ws)}&select=id&limit=1`, {singleFlight:false});
  if (!Array.isArray(rows)) throw new Error('read');
  if (!rows.length) notify(GONE_LINE, {record:false});
  return rows.length > 0;
}
const OPENERS = {
  event: async o => (await import('./event-open.js')).openGoogleEvent(o.ref, o.sub),
  report: memo('meeting'),
  org: memo('org_record'),
  note: memo('note'),
  update: async (o, rt) => { if (!await updateThere(o.ref, rt)) return false; (await import('./basket-note-tasks.js')).requestBasketNoteFrom(o.ref, null, rt); return openOnScreen('basket'); },
  business: async o => { // 사업영역 관리 창(돌아보기 위, 업무일지와 같은 창)
    await window.KPTUViewLoader.load('projects');
    await window.KPTUAreaWindow.open({id:o.sub});
  },
};
Object.assign(OPENERS, {
  call: async o => (await import('./source-open.js')).openCallSource(o.ref),
  telegram: async (o, rt, day) => { const m = await import('./source-open.js'); return o.sub === 'mark' ? m.openTelegramItem(o.ref) : m.openTelegramSource(o.ref, day); },
  mind: async o => (await import('./mind-day.js')).openMindRecord(o.sub, o.ref),
  habit: async o => (await import('./source-open.js')).openHabitDay(o.ref, o.sub),
});
export const openDayRecord = (open, rt = window.KPTURuntime, day = '') => OPENERS[open.kind](open, rt, day);
