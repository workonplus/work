// TASK-바로처리통일: the due-date pieces every task line shares (업무일지, 홈 오늘 할 일, 담당조직·프로젝트 상세, 달력 날짜 목록).
// Pure (no DOM), so journal-data.js and its node tests use the same functions as the screens.
import {seoulDateKey, addSeoulDays, formatSeoulTime} from './meeting-time.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
// Google keeps a due date as midnight UTC of that date, so its day is the date part as written.
export const dueDay = task => { const key = String(task?.due || '').slice(0, 10); return DAY.test(key) ? key : ''; };
// S50-35(2026-11-05 사용자 결정): 홈에서 새로 넣는 할 일의 기한 — 고른 날이 있으면 그날, 고르지 않았으면 오늘(한국 날짜).
// 넣자마자 홈 [할 일](그날 기한) 칸에 보이게 한다. 새로 만들 때만 쓴다(이미 있는 할 일을 고칠 때는 그 할 일의 기한을 그대로 둔다).
export const newTaskDue = (picked, today = seoulDateKey(new Date())) => { const key = String(picked || '').slice(0, 10); return DAY.test(key) ? key : today; };
export const todayDueKey = () => seoulDateKey(new Date());
export const tomorrowKey = (today = seoulDateKey(new Date())) => seoulDateKey(addSeoulDays(today, 1));
export const shortDay = day => `${formatSeoulTime(day, {month:'long', day:'numeric'})}(${formatSeoulTime(day, {weekday:'short'})})`;
// [내일로]·[기한 바꾸기]: the due date becomes the given day through the same google-tasks action=update the task editor sends
// (google-tasks.js saveEditor). That action writes title, notes and due together, so the task's own title and notes go with it.
export async function moveTaskToDay(task, day, rt = globalThis.window?.KPTURuntime) {
  if (!task?.id) throw new Error('할 일을 확인할 수 없어요.');
  // S46-30: '' = 기한 없음(수정 창의 [기한 없음]과 같이 due:null을 보낸다).
  if (day !== '' && !DAY.test(String(day || ''))) throw new Error('날짜를 확인할 수 없어요.');
  if (String(task.id).startsWith('new:')) task = await (await import('./task-new.mjs')).savedTask(task); // TASK-넣자마자보임: 방금 넣어 아직 저장 중인 할 일이면 저장이 끝난 뒤 그 번호로 고친다
  if (!task) throw new Error('아직 저장되지 않은 할 일이에요.');
  const data = await rt.api('/functions/v1/google-tasks?action=update', {method:'POST', body:{action:'update', task_id:task.id, task_list_id:task.taskListId || null,
    title:String(task.title || ''), notes:String(task.notes || ''), due:day || null}});
  if (data?.ok !== true || data.task?.id !== task.id || dueDay(data.task) !== day) throw new Error('기한을 바꾸지 못했어요. 다시 시도해 주세요.');
  return data.task;
}
// TASK-내일칸(2026-10-29): 할 일 기한 묶음 하나. 할 일을 기한으로 묶어 보여 주는 곳(할 일 화면 폰 목록·PC 두 칸, 홈 [오늘 할 일])은
// 모두 이 함수로 고른다. 순서: 기한 지남 → 오늘 → 내일 → 일주일 안(모레~7일) → 나중 → 기한 없음. 날짜는 한국 날짜('YYYY-MM-DD')로 비교한다.
export const DUE_GROUPS = Object.freeze([['overdue', '기한 지남'], ['today', '오늘'], ['tomorrow', '내일'], ['week', '일주일 안'], ['later', '나중'], ['undated', '기한 없음']]);
export function dueGroup(day, today = seoulDateKey(new Date())) {
  const key = String(day || '').slice(0, 10);
  if (!DAY.test(key)) return 'undated';
  if (key < today) return 'overdue';
  if (key === today) return 'today';
  if (key === tomorrowKey(today)) return 'tomorrow';
  return key <= seoulDateKey(addSeoulDays(today, 7)) ? 'week' : 'later';
}
// HOME-업무일지홈 C(2026-10-30 사용자 결정): 할 일이 줄로 나오는 곳(홈 할 일 칸, 정리함 챙길 것 줄, 담당조직 할 일 줄 등)의 기한 글자 하나.
// '오늘' / 지난 기한 '지남 10.28' / 그 밖 '11.2 (월)'. 기한이 없으면 ''(화면은 아무것도 쓰지 않는다). 모양(작은 진회색)은 ui-standard.css .task-due-text.
export function dueLabel(day, today = seoulDateKey(new Date())) {
  const key = String(day || '').slice(0, 10);
  if (!DAY.test(key)) return '';
  if (key === today) return '오늘';
  const [, m, d] = key.split('-').map(Number);
  return today && key < today ? `지남 ${m}.${d}` : `${m}.${d} (${formatSeoulTime(key, {weekday:'short'})})`;
}
// LOOK-다섯가지 ①(2026-12-28 사용자 결정): 할 일 한 줄 부품 하나 — [동그라미] 제목… 기한 [⋮]. 할 일·홈·달력 그날 창·조직·사업·회의가 모두 이 이름표(ds-task-*)를 달고,
// 모양은 ui-standard.css .ds-task 한 곳이다. 제목은 한 줄(넘치면 …), 기한은 제목 옆. 끝낸 할 일의 기한은 '지남' 없이 날짜만.
const html = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
export const taskDueText = (day, done = false) => (done ? dueLabel(day, '') : dueLabel(day));
export function taskDueHtml(day, {done = false, attr = '', after = ''} = {}) {
  const text = taskDueText(day, done);
  return text ? `<span class="gt-meta gt-due ds-task-due${!done && String(day).slice(0, 10) < todayDueKey() ? ' is-late' : ''}"${attr ? ' ' + attr : ''}>${html(text)}${after}</span>` : '';
}
// check·open·more = 그 화면의 누르기 속성(글자). check·open이 비면 누르지 않는 칸. tail = 줄 아래 붙는 것(출처·파일·저장 안 됨).
export function taskLineHtml({tag = 'div', cls = '', attrs = '', title, day = '', done = false, check = '', open = '', openCls = '', dueAttr = '', more = '', moreCls = 'icon-btn gt-menu-trigger', moreHtml = '', tail = ''}) {
  const name = html(title || '제목 없음'), box = open ? ['button', ` type="button" ${open}`] : ['div', ''];
  return `<${tag} class="gt-row ds-task ${done ? 'completed' : 'pending'}${cls ? ' ' + cls : ''}" ${attrs}>`
    + (check ? `<button class="gt-check ds-task-check" type="button" ${check} aria-label="${done ? '완료 취소' : '완료'}"></button>` : '<span class="gt-check ds-task-check" aria-hidden="true"></span>')
    + `<${box[0]} class="gt-main ds-task-main${openCls ? ' ' + openCls : ''}"${box[1]} title="${name}"><b class="ds-task-title">${name}</b>${taskDueHtml(day, {done, attr: dueAttr})}</${box[0]}>`
    + (moreHtml || (more ? `<button class="${moreCls} ds-task-more" type="button" ${more} aria-label="할 일 관리: ${name}" aria-expanded="false"><span class="more-dots" aria-hidden="true">⋯</span></button>` : ''))
    + `${tail}</${tag}>`;
}
// S46-30(2026-10-31 사용자 결정): 할 일 기한 빠른 버튼 한 줄 — [오늘][내일][모레][다음주][기한 없음]. [다음주]는 바로 저장하지 않고
// 다음 주 월~일 일곱 날 작은 목록(task-week-pick.js)을 연다. 날짜는 한국 날짜 'YYYY-MM-DD' 그대로 셈한다(기기 시간대와 무관).
const keyDays = (key, n) => { const [y, m, d] = key.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
export const QUICK_DUES = Object.freeze([['0', '오늘'], ['1', '내일'], ['2', '모레'], ['week', '다음주'], ['', '기한 없음']]);
export const quickDueDay = (offset, today = seoulDateKey(new Date())) => keyDays(today, Number(offset) || 0);
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
// '2026-11-04' → '수 11.4'(요일 목록 글자, 고른 뒤 버튼 글자).
export function weekdayLabel(day) {
  const [y, m, d] = String(day || '').slice(0, 10).split('-').map(Number);
  return y && m && d ? `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${m}.${d}` : '';
}
// 다음 주 월~일(오늘이 일요일이면 내일부터 일주일). [{day:'2026-11-02', label:'월 11.2', weekend:false}, …]
export function nextWeekDays(today = seoulDateKey(new Date())) {
  const [y, m, d] = String(today).slice(0, 10).split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const monday = keyDays(String(today).slice(0, 10), ((8 - dow) % 7) || 7);
  return Array.from({length:7}, (_, i) => {
    const day = keyDays(monday, i);
    return {day, label:weekdayLabel(day), weekend:i >= 5};
  });
}
// TASK-기한창(2026-11-29 사용자 결정 "기한 창 C안"): ⋯ [기한 바꾸기] 목록 줄 한 곳(task-due-pick.js가 그린다).
// 줄: 오늘 / 내일 / 모레 / 다음 주 월요일 — 줄마다 실제 날짜 '11.30 월'. current = 지금 기한('' = 없음)과 같은 줄.
// '2026-11-30' → '11.30 월'(줄 오른쪽 흐린 날짜), monthDay → '11.30'(머리 줄 '지금 11.30').
export function monthDayWeek(day) {
  const [y, m, d] = String(day || '').slice(0, 10).split('-').map(Number);
  return y && m && d ? `${m}.${d} ${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}` : '';
}
export function monthDay(day) {
  const [y, m, d] = String(day || '').slice(0, 10).split('-').map(Number);
  return y && m && d ? `${m}.${d}` : '';
}
export function duePickRows(current = '', today = seoulDateKey(new Date())) {
  const now = String(current || '').slice(0, 10), base = String(today).slice(0, 10);
  const rows = [['today', '오늘', keyDays(base, 0)], ['tomorrow', '내일', keyDays(base, 1)], ['after', '모레', keyDays(base, 2)],
    ['monday', '다음 주 월요일', nextWeekDays(base)[0].day]];
  // 같은 날이 두 줄(모레 = 다음 주 월요일)이면 ✓는 앞줄 하나만.
  let marked = false;
  return rows.map(([key, label, day]) => { const current = !marked && !!now && now === day; if (current) marked = true; return {key, label, day, date:monthDayWeek(day), current}; });
}
