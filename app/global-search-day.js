// 전체 검색의 날짜 찾기(사용 점검 6번): 검색칸에 날짜를 넣었을 때 그날의 일정·할 일·일기·기록을 모은다. 날짜를 넣었을 때만 불러온다(import()).
// 새 표·새 함수·새 저장 없음. 읽기와 줄 만들기는 돌아보기 '그날'과 같은 것 하나(review-day-data.js readDayText → review-day-model.mjs dayRecords:
// 로그인한 본인 권한·기능 잠금·생활 노트 가르기 그대로), 여는 길도 같은 것(review-day-open.js). 할 일은 전체 검색이 이미 받아 둔 목록에서 고른다.
// 일기는 '그날 일기가 있다'는 한 줄만 낸다(글은 싣지 않음 — 낱말 검색에서는 지금처럼 나오지 않는다, docs/design/global-search.md 9절).
import {readDayText} from './review-day-data.js';
import {dayRecords, lineOpens} from './review-day-model.mjs';
import {openDayRecord} from './review-day-open.js';
import {openDiaryDay, openTask} from './source-open.js';
import {dayRows} from './global-search-top-model.mjs';

export async function readDay(day, tasks, rt = window.KPTURuntime) {
  const failed = [], got = await readDayText(day, rt, {failed});
  const records = dayRecords(day, got).map(r => ({...r, opens: lineOpens(r)}));
  return {day, rows: dayRows(day, {records, tasks, diary: !!got.diary}), failed: failed.length > 0};
}
export function openDayRow(row, day, rt = window.KPTURuntime) {
  if (row.open?.kind === 'task') return openTask(row.open.ref, {rt});
  if (row.open?.kind === 'diary') return openDiaryDay(day);
  return row.open ? openDayRecord(row.open, rt, day) : false;
}
