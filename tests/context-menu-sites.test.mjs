import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

// UI-우클릭전수: app/context-menu.js가 우클릭으로 눌러 주는 ⋯ 버튼이 있는 파일의 목록. 새 파일이 ⋯ 버튼을 넣으면 이 시험이
// 실패해서, 그 화면을 tests/app-e2e/context-menu-all.spec.mjs(공통 검사)에서 확인하고 아래 목록에 더하도록 한다.
const KNOWN = [
  'embed-view.js' /* 기록 넣기: 넣은 기록 칸의 ⋯ — 편집기 블록 메뉴(줄 손잡이·꾹 누르기·우클릭과 같은 메뉴, ed-block-menu-model.mjs 'embed'). 읽기 화면에는 ⋯가 없다 */,
  'feedback-panel.js' /* READ-추천 ⑤~⑦ 의견 칸: 의견 줄 ⋯([덧붙이기]·[끄기/켜기]·[삭제], <details>, data-ctx="off" — 옆 칸·아래 판 안 줄이라 우클릭 메뉴 없음) */,
  'bargaining-cases.js' /* BARGAIN ②: 조직 상세 '교섭' 칸 줄 ⋯([열기]·[삭제]) — 공통 우클릭이 그 줄 ⋯을 연다(tests/app-e2e/bargaining-cases.spec.mjs). 한 건 창 머리 ⋯는 창 전체 메뉴 */,
  'basket-link-records.js', 'basket-notes.js', 'basket.js', 'note-calendar-block.js' /* 노트 달력 블록 ⋯ — 편집기 블록 메뉴(손잡이·꾹 누르기·우클릭과 같은 메뉴, note-calendar-block.spec.mjs) */, 'note-boards.js' /* 보드·보드 폴더 줄 ⋯ — 우클릭·꾹 누르기도 같은 메뉴(note-board-list.spec.mjs) */, 'calendar-day-overflow.js', 'calendar-interactions-v2.js' /* 일정 수정 창 머리줄 ⋯(data-ctx="off", 우클릭은 달력 일정의 메뉴가 맡음) */, 'call-feed.js', 'diary-list.js', 'diary.js', 'family-remind.js' /* FAMILY-기억알림: 잊지 말기 맨 위 '가족 · 기억할 것' 줄마다 ⋯([노트에서 보기][과거 기록으로]) — 공통 우클릭이 그 줄 ⋯을 연다(tests/app-e2e/family-remind.spec.mjs) */, 'google-tasks.js', 'inbox-todos.js' /* TODO-내일만 챙길 것 줄 ⋯ */, 'notice-box.mjs' /* UI-잊지말기줄단추: 잊지 말기 한 목록 줄마다 ⋯(공용 줄 부품, 메뉴는 forget-list.js) — 공통 우클릭이 그 줄 ⋯을 연다(tests/app-e2e/forget-row-buttons.spec.mjs) */,
  'library-recent.js' /* 요청 5422: 업무 자료 '최근 올린 파일' 칸 사진의 ⋯ — library-upload.js에서 떼어 낸 같은 줄(같은 자료 메뉴) */,
  'folder-tree-ui.mjs' /* FOLDER-나무새기준: 공용 폴더 나무 줄의 ⋯(노트·자료실·파일·사진이 같은 부품) — 우클릭은 그 화면의 공통 검사가 본다 */, 'list-edit.mjs' /* S51-28 공용 '목록 고치기' 줄의 ⋯(분류 고치기·쟁의 단계 관리) — 우클릭은 공용 context-menu.js가 그 줄의 ⋯를 연다 */, 'journal-hwpx.js' /* WEEKLY-주요일정칸: 한글 파일 상자 투쟁 사업장 줄 ⋯(이번 주 보고에서 빼기) — 공통 우클릭이 그 줄 ⋯을 연다 */, 'journal-weekly.js', 'journal.js', 'ledger-browse.js', 'library-tree.js', 'library-upload.js', 'work-notes-place.js' /* WORKNOTE PR-4 조직·사업영역 상세 자료 칸 노트 줄 ⋯(<details>) — 공용 우클릭이 그 줄 ⋯을 연다(tests/app-e2e/org-detail-work-notes.spec.mjs) */, 'library-notes.js' /* WORKNOTE PR-3 업무 자료 노트 줄 ⋯ — 우클릭은 library-upload.js luOnRowContext가 같은 메뉴(tests/app-e2e/library-notes-in-folders.spec.mjs) */,
  'meeting-columns.js', 'meeting-name-panel.js' /* S53-20 회의명 고르기 작은 창 줄 ⋯(data-ctx="off" — 고르기 창 안이라 우클릭 메뉴 없음) */, 'meeting-round-detail.js', 'note-news-marks.js' /* S62-13 NOTE-News밑줄보관보기: 노트 'News에서' 밑줄 줄 ⋯(now-highlights.js와 같은 밑줄 메뉴 — 공통 우클릭이 그 줄 ⋯을 연다)·보관한 글 줄 ⋯(now-row-acts.js 줄 메뉴, 우클릭은 그 부품이 직접) */, 'now-highlights.js' /* S53-5 News [밑줄] 탭 줄 ⋯(메모·노트로·복사·지우기) — 공통 우클릭이 그 줄 ⋯을 연다 */, 'now-detail.js' /* S52-39 News 글 원문 칸 ⋯([모두 선택]·[복사]·[공유]) — 원문 위 우클릭은 tests/app-e2e/news-copy-select.spec.mjs(884·1440)가 본다 */, 'org-dispute-stage-ui.js', 'news-clipping.js' /* 뉴스 클리핑 머리 줄 ⋯(data-ctx="off", 도구 줄 메뉴라 우클릭 대상 아님) */, 'outside-statements.js' /* 바깥 성명 머리 줄 ⋯(data-ctx="off", 도구 줄 메뉴라 우클릭 대상 아님) */, 'photo-view.js', 'photos.js', 'project-system-v3.js', 'quick-links.js', 'record-files.js' /* S60-14 ORG-기록첨부이름반영: 조직·사업 기록 띠 사진 칸 ⋯([Drive에서 열기][내려받기][이름 수정]) — PC 우클릭은 공통 context-menu.js, 폰 꾹 누르기는 photo-fold.js가 그 칸 ⋯을 연다(tests/app-e2e/record-file-rename.spec.mjs) */, 'row-more.js' /* WEEKLY-화면디자인정리: 주간 정리 화면 줄 끝 ⋯(<details> 하나 + 메뉴 칸 하나) — 공통 우클릭이 그 줄 ⋯을 연다 */,
  'report-views.js' /* S58-10 사업 보고 달력: 보고할 일정 줄(그날 목록·'안 쓴 보고' 목록)의 ⋯([보고할 일정 ✓]·[빼기]) — 공통 우클릭이 그 줄 ⋯을 연다(tests/app-e2e/report-calendar-plan.spec.mjs) */,
  'reading.js' /* S68-09 READ-읽을거리함: 읽을 거리 줄 ⋯([읽음]·[사업에 연결]·[원문 다시 가져오기]·[삭제]) — 공통 우클릭이 그 줄 ⋯을 연다(tests/app-e2e/reading.spec.mjs) */,
  'suborganizations.js', 'task-due.mjs' /* LOOK-다섯가지 ①: 할 일 한 줄 부품(할 일·조직·사업·회의 줄의 ⋮ — 그 줄들은 이미 아래 화면들이 본다) */, 'task-files.js' /* DESIGN-단추정리 ①: 할 일 수정 창 첨부 줄 끝 ⋯([내려받기]·[교체]·[빼기], data-ctx="off" — 창 안 칸이라 우클릭 메뉴 없음) */, 'task-inline.js', 'task-workflow.js', 'telegram-feed.js', 'workplace-detail.js',
  'memo-thread.js' /* MTL1: 글 아래 '메모 n' 칸 메모 줄 꼬리 ⋯(좁은 터치 화면만, [댓글 수정]·[복사]·[댓글 삭제]) — 우클릭·Shift+F10·꾹 누르기는 그 부품이 직접(row-menu.js bindRowMenuInput, tests/app-e2e/memo-row-full-width.spec.mjs) */,
  'photo-pick.js' /* 이슈 5644 사진 고르기 창 머리 ⋯(크기·가져올 곳·이 기기의 파일) — 줄이 아니라 창 하나의 메뉴다. 사진 칸 우클릭은 [크게 보기](tests/app-e2e/photo-pick.spec.mjs) */,
  'note-photos.js' /* NOTE-사진만보기: 사진만 있는 노트 읽기 화면 사진 아래 '이름 · 크기 ⋯'(첨부 ⋯와 같은 메뉴) — PC 우클릭은 공용 context-menu.js가 그 사진의 ⋯을 연다(tests/app-e2e/note-photo-only.spec.mjs) */,
  'files-trash.js' /* PHONE-폴더휴지통: [파일] 이 폰 휴지통 시트 줄 ⋯([원래 자리로 복구]·[영구 삭제] 시트 안 펼침, data-ctx="off" — 맨 위 겹 시트 안 줄이라 우클릭 메뉴 없음, tests/app-e2e/files-phone-app-trash.spec.mjs) */,
  'tg-room-settings.js' /* 요청 5420 내 프로필 › 텔레그램 방·이름의 방·사람 줄 ⋯ — 줄 누르기·우클릭·꾹 누르기가 같은 메뉴(row-menu.js bindRowMenuInput, tests/app-e2e/tg-room-settings.spec.mjs) */,
  'tg-contacts.js' /* TGSEND2 텔레그램 주소록 줄 ⋯([수정]·[삭제]) — 우클릭·꾹 누르기는 공용 row-menu.js bindRowMenuInput이 같은 메뉴를 연다(tests/app-e2e/tg-contacts.spec.mjs) */,
  'life-wardrobe.js' /* LIFE-L2 옷 카드·한 벌·옷장 ⋯ — 카드 우클릭·⋯가 같은 메뉴(life-wardrobe.spec.mjs) */,
  'life-plants.js' /* LIFE-L3 식물 카드·한 그루·기록 줄 ⋯ — 카드·기록 줄 우클릭·⋯가 같은 메뉴(life-plants.spec.mjs) */,
  'memo-lines.js' /* MML1 메모 모아 보기 줄 ⋯([원문에서 보기]·[댓글 수정]·[복사]·[삭제]) — 우클릭·꾹 누르기는 공용 row-menu.js bindRowMenuInput이 같은 메뉴를 연다(tests/app-e2e/note-memo-lines.spec.mjs) */,
  'text-highlights.js' /* 요청 #4324 글 속 메모 줄을 펼치면 끝에 ⋯([댓글 수정]·[댓글 삭제]) — 줄 안 shadow 칸이라 공용 우클릭이 못 보고, 우클릭·Shift+F10·꾹 누르기는 그 줄이 직접 같은 메뉴(row-menu.js bindRowMenuInput, tests/app-e2e/read-highlight-memo.spec.mjs) */,
  'note-trash.js' /* S69-27 노트 휴지통: 지운 노트 줄 ⋯([영구 삭제], <details>) — 줄(role listitem) 우클릭은 공용 context-menu.js가 그 ⋯을 연다(tests/app-e2e/note-folder-tree-read.spec.mjs) */,
  'text-select-bar.js' /* V89-HL2 읽기 형광펜·댓글: 고른 글 줄 ⋯([복사]·[공유]·[노트로]·[삭제], data-ctx="off" — 고른 글 위에 뜨는 도구 줄이라 우클릭 메뉴 없음, tests/app-e2e/read-highlight-memo.spec.mjs) */,
  'review-keep-view.js' /* 요청 4878 돌아보기 수정 모드의 위 줄 ⋯(노트로 보기·확정 취소) — 줄이 아니라 화면 하나의 메뉴라 우클릭할 대상이 없다 */,
  'review-report.js' /* 요청 4878 돌아보기 덩어리·문단·사진·그날 이야기 ⋯ — 우클릭·꾹 누르기도 같은 메뉴(tests/app-e2e/review-report.spec.mjs) */,
  'weekly-own-form-edit.js' /* S62-28 WEEKLY-내양식자유변형 ③: 내 양식 확인 화면 항목 줄 ⋯([위로]·[아래로]·[빼기] 펼침, data-ctx="off" — 양식 고치는 창 안이라 우클릭 메뉴 없음) */
];
const app = join(dirname(fileURLToPath(import.meta.url)), '..', 'app');
const SKIP = new Set(['hwp-lab', 'markdown-lib', 'pdf-lib', 'editor-lib', 'node_modules']);
function walk(dir, base = '', out = []) {
  for (const e of readdirSync(dir, {withFileTypes: true})) {
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(join(dir, e.name), base + e.name + '/', out); }
    else if (e.name.endsWith('.js') || e.name.endsWith('.mjs')) out.push(base + e.name);
  }
  return out;
}
const code = text => text.split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
// A ⋯ that is a button / summary label (">⋯<", "'⋯'", ">⋯</", a MORE constant), not a sentence that mentions ⋯.
const TRIGGER = />\s*[⋯⋮]\s*</;
const TRIGGER_JS = /(?:text:|textContent\s*=|,|=)\s*'[⋯⋮]'|MORE(?:_ICON)?\s*=\s*'<span[^']*>⋯/;

test('⋯ trigger files are all known (new ⋯ screens must join the right-click check)', () => {
  const found = walk(app).filter(f => { const t = code(readFileSync(join(app, f), 'utf8')); return TRIGGER.test(t) || TRIGGER_JS.test(t); }).sort();
  const unknown = found.filter(f => f !== 'context-menu.js' && !KNOWN.includes(f));
  assert.deepEqual(unknown, [], `새 ⋯ 버튼 파일: ${unknown.join(', ')} — tests/app-e2e/context-menu-all.spec.mjs에서 우클릭을 확인하고 KNOWN에 더하세요`);
});

test('data-ctx values are only area or off', () => {
  for (const f of walk(app)) {
    const t = code(readFileSync(join(app, f), 'utf8'));
    for (const m of t.matchAll(/data-ctx['"]?\s*[=:]\s*\\?["']([^"'\\]*)/g)) assert.ok(['area', 'off', 'screen'].includes(m[1]), `${f}: data-ctx="${m[1]}"`);
  }
});
