// AI 연결 '한 줄 더하기'(web2_work_line_add, 20270110001000)의 앞뒤 일기 행(지어낸 글). 두 시험이 같은 표를 본다:
//   tests/auth-handoff/mcp-claude-write-db.test.mjs — 실제 DB 함수가 before에 line을 더하면 after가 된다.
//   tests/app-e2e/home-ai-day-line.spec.mjs — 그 after 행을 서버가 주면 홈 '오늘 한 일'과 일기 화면에 그 줄이 보인다.
const p = (text, marks) => ({type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text, ...(marks ? {marks} : {})}]});
const doc = content => ({v: 'ed1', g: 2, doc: {type: 'doc', content}});
export const PHOTO = {drive_file_id: 'synthetic-photo-0001', file_name: '가상.jpg', mime_type: 'image/jpeg', size_bytes: 10};
export const DAY_LINE = 'AI가 더한 가상 줄';
export const DAY_LINE_CASES = [
  {name: '일기 없는 날', before: null, after: {raw_text: DAY_LINE, doc: null}, lines: 1},
  {name: '글이 있는 날', before: {raw_text: '아침 가상 글\n\n점심 가상 글\n', doc: null, attachments: []},
    after: {raw_text: `아침 가상 글\n\n점심 가상 글\n${DAY_LINE}`, doc: null}, lines: 3},
  {name: '사진만 있는 날', before: {raw_text: ' ', doc: null, attachments: [PHOTO]}, after: {raw_text: DAY_LINE, doc: null}, lines: 1},
  {name: '서식이 있는 날', before: {raw_text: '가상 첫 문단\n\n굵은 가상 줄', doc: doc([p('가상 첫 문단'), p('굵은 가상 줄', [{type: 'strong'}])]), attachments: []},
    after: {raw_text: `가상 첫 문단\n\n굵은 가상 줄\n\n${DAY_LINE}`, doc: doc([p('가상 첫 문단'), p('굵은 가상 줄', [{type: 'strong'}]), p(DAY_LINE)])}, lines: 3},
];
