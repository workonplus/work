// PHOTO-더하기 P5(요청 4180번 ①-6): 사진 크게 보기 '그 무렵' 줄의 읽기·열기. 계산은 photo-near-model.mjs, 그리기는 photo-strip.js(near 칸).
// 그날 기록은 날마다 한 번만 읽어 이 화면 메모리에 둔다(같은 날 사진을 넘길 때 다시 읽지 않음, 기기 저장 없음). 줄에 나오는 기록이 저장되면 버리고 다시 읽는다. 자기 작업공간 기록만(RLS 그대로).
// 못 읽은 종류는 빈 목록으로 본다(줄이 비어도 사진 보기는 그대로) — 그날은 기억하지 않아 다음에 볼 때 다시 읽는다. 하루 기록은 있는지만 보고 글은 줄에 쓰지 않는다(잠금은 그 화면이 지킨다).
import {readWeekEvents, readWeekMeetings, readOrgUpdates, eventsOn, ownerScope} from './journal-data.js';
import {readDiaryDay, requestDiaryDay} from './diary-data.js';
import {seoulClock} from './meeting-time.js';
import {openGoogleEvent} from './event-open.js';
import {openReport} from './report-open.js';
import {openPlace} from './place-open.js';
import {nearRows} from './photo-near-model.mjs';

// 줄에 나오는 기록을 바꾸는 저장(kptu:api-saved, 경로만)
const NEAR_PATHS = /\/(app_meetings|app_suborganization_updates|app_record_links|app_notes|basket-files|google-calendar[\w-]*)\b/;
const DAY = /^\d{4}-\d{2}-\d{2}$/, KEEP = 40;
const days = new Map(); // 사람(ownerScope)·날짜 → 읽기
window.addEventListener('kptu:api-saved', e => { if (NEAR_PATHS.test(String(e.detail?.path || ''))) days.clear(); });
window.addEventListener('kptu:calendar-changed', () => days.clear());
export function createPhotoNear(rt = window.KPTURuntime) {
  function read(day) {
    const key = `${ownerScope(rt)} ${day}`;
    if (!days.has(key)) {
      if (days.size >= KEEP) days.delete(days.keys().next().value);
      let missed = false;
      const none = () => { missed = true; return []; };
      const job = Promise.all([
        readWeekEvents(day, rt, {days: 1}).then(list => eventsOn(list, day), none),
        readWeekMeetings(day, rt, {days: 1}).catch(none),
        readOrgUpdates(day, rt, {days: 1}).catch(none),
        readDiaryDay(day, rt).then(row => !!row, () => { missed = true; return false; }),
      ]).then(([events, meetings, updates, diary]) => { if (missed && days.get(key) === job) days.delete(key); return {events, meetings, updates, diary}; });
      days.set(key, job);
    }
    return days.get(key);
  }
  return {
    // 그 사진의 '그 무렵' 줄들. 찍은 날을 모르면 빈 목록.
    async rows(item) {
      const day = String(item?.day || '');
      if (!DAY.test(day)) return [];
      return nearRows(await read(day), {takenAt: item.taken_at, clock: seoulClock});
    },
    // 그 기록으로. 크게 보기는 부르는 쪽(photo-strip.js)이 먼저 닫는다.
    async open(row, item) {
      if (row.kind === 'event') return openGoogleEvent(row.open.id, row.open.calendarId);
      if (row.kind === 'meeting') return openReport(row.open.id);
      if (row.kind === 'org') return openPlace('organization', row.open.id);
      if (row.kind === 'day') { requestDiaryDay(String(item?.day || '')); return window.KPTURouter?.openFrom ? window.KPTURouter.openFrom('diary') : window.KPTURouter?.go?.('diary', {source: 'delegated'}); }
      return null;
    },
  };
}
