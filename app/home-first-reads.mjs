// SPEED117(요청 4488): 홈 [하루](오늘)의 구글 일정·할 일 읽기 주소는 여기 한 곳에서 만든다.
// 업무일지(journal-data.js)가 읽을 때와, 앱 시작(loader-v2.js)이 로그인 확인 직후 미리 보내 둘 때(KPTURuntime.prefetch) 같은 주소를 쓴다.
// 미리 보낸 읽기는 메모리에만 잠깐 있고(runtime-client.js), 업무일지가 같은 주소를 처음 물을 때 한 번 받아 쓴다 — 기기 저장 없음.
// 구글 읽기는 로그인만 확인되면 물을 수 있어서(서버 함수가 작업공간·권한을 다시 본다), 홈 프로그램을 받고 실행할 때까지 기다리지 않는다.
// 일기 줄(잠금 대상)은 미리 읽지 않는다. 화면에 그리는 것은 지금처럼 업무일지가 잠금·작업공간 확인 뒤에 한다.
import {seoulDateKey, addSeoulDays, weekStartKey, VIEW_WEEK_START} from './meeting-time.js';

const encode = encodeURIComponent;
const dayKey = /^\d{4}-\d{2}-\d{2}$/;
const dayStartIso = day => new Date(`${day}T00:00:00+09:00`).toISOString();
const shiftDays = (day, n) => seoulDateKey(addSeoulDays(day, n));

// 구글 캘린더 일정: 첫날(한국 시각 0시)부터 끝날 0시 전까지.
export const eventsPath = (first, end) => `/functions/v1/google-calendar?action=events&timeMin=${encode(dayStartIso(first))}&timeMax=${encode(dayStartIso(end))}`;
export const CALENDAR_STATUS_PATH = '/functions/v1/google-calendar?action=status';
// 캘린더 읽기의 답·오류를 연결 상태(link-state.js → 맨 위 알림 줄)에 알린다. 새 요청은 없다. part: 'status'(캘린더 목록) | 'events'(일정).
// '재인증' = 구글이 토큰 갱신을 거절했거나 열쇠를 안 받음, scope_missing = 권한 칸 빠짐. 그 밖의 실패(통신 오류·사용량 제한)는 아무것도 알리지 않는다.
// 알린 적이 없으면 잘 읽힌 답에는 그 파일도 부르지 않는다(첫 화면 무게 그대로).
let told = false;
export function tellCalendarLink(part, data, error = null) {
  const text = String((error ? error.message : data?.warning) || '');
  const state = /재인증/.test(text) ? 'expired' : error || !data ? '' : data.connected === false ? 'none' : data.scope_missing === true ? 'scope' : data.warning ? '' : 'ok';
  if (!state || (!told && state !== 'expired' && state !== 'scope')) return;
  told = true;
  void import('./link-state.js').then(m => m.reportGoogle('calendar', state, part)).catch(() => {});
}
// 구글 할 일: 끝낸 할 일(최근 days일)과 서버 범위의 할 일 예정을 한 번에.
export const tasksPath = days => `/functions/v1/google-tasks?action=tasks&completed_days=${days}`;
export const HOME_TASK_DAYS = 8; // journal-data.js DONE_TASK_DAYS_MAX와 같음(그쪽이 이 값을 씀)

// 시작 주소가 홈의 오늘 [하루]인지: 화면 이름이 없거나 home·journal이고, 날짜(day)·주간(mode=week)·프로젝트가 없을 때.
// (그 밖의 시작 — 다른 화면·지난 날짜 — 은 미리 읽지 않는다. 틀려도 쓰지 않은 읽기가 15초 뒤 버려질 뿐이다.)
export function startsOnHomeToday(search) {
  const p = new URLSearchParams(search || '');
  const view = p.get('view');
  return (view === null || view === 'home' || view === 'journal') && !p.get('day') && p.get('mode') !== 'week' && !p.get('project');
}
// 홈 오늘 [하루]가 맨 처음 묻는 구글 읽기 셋(그 주 일정·캘린더 목록·할 일). now는 시험용.
export function homeFirstReadPaths(search, now = new Date()) {
  if (!startsOnHomeToday(search)) return [];
  const today = seoulDateKey(now);
  if (!dayKey.test(today)) return [];
  const start = weekStartKey(today, VIEW_WEEK_START);
  return [eventsPath(start, shiftDays(start, 7)), CALENDAR_STATUS_PATH, tasksPath(HOME_TASK_DAYS)];
}
