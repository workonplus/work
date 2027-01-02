// 텔레그램 봇 [열기] 주소를 만드는 곳(표: docs/design/tg-bot-commands.md 11절. 사업 보고만 features/reports.mjs가 스스로 적는다 — 그 파일은 다른 파일을 불러오지 않는다). 기록 하나를 가리키면 앱이 그 기록을 바로 연다.
// 주소에는 번호·날짜만 싣는다(제목·이름·달력 주소 없음). 읽기 권한은 앱 로그인과 RLS가 그대로 본다.
// 'rec' = 그 화면에 있는 기록 하나(app/phone-reopen.js가 연다). org·folder·date는 함께 있으면 옛 폰 앱도 그 조직·폴더·날까지는 연다.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_.-]{1,80}$/; // 구글 할 일·일정 번호(폰 앱이 받는 글자)
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const put = (view, ...pairs) => `?view=${view}${pairs.map(([key, value, shape]) => (shape.test(String(value ?? '')) ? `&${key}=${value}` : '')).join('')}`;

const PATHS = Object.freeze({
  // 노트와 빠른 메모는 한 표에 있고, 앱이 번호로 어느 쪽인지 읽어 연다(app/note-address.js).
  note: (id) => put('basket', ['note', id, UUID]),
  update: (id) => put('basket', ['note', id, UUID]),
  org_record: (id, at) => put('team', ['org', at.org, UUID], ['rec', id, UUID]),
  business_record: (id) => put('reports', ['rec', id, UUID]),
  reading: (id) => put('reading', ['rec', id, UUID]),
  file: (id, at) => put('library', ['folder', at.folder, UUID], ['rec', id, UUID]),
  plant: (id) => put('plants', ['rec', id, UUID]), // 식물 노트 번호
  habit: () => put('habits'), // 습관 줄의 표시(따로 여는 창 없음)
  work: (id, at) => put('home', ['day', at.day, DAY]), // 업무일지 그날
  search: () => put('search'), // 전체 찾기(찾는 말은 주소에 싣지 않는다)
  google_task: (id) => put('tasks', ['task', id, TOKEN]),
  google_event: (id, at) => put('calendar', ['date', at.day, DAY], ['event', id, TOKEN]),
});
/** 기록 종류·번호 → 앱 주소의 물음표 뒤. 모르는 종류는 ''(앱 첫 화면). 번호가 없거나 모양이 다르면 그 화면. */
export const openPath = (kind, id = null, at = {}) => (Object.hasOwn(PATHS, kind) ? PATHS[kind](id, at || {}) : '');
