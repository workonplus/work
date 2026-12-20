// 요청 #4825(2026-12-20 사용자 결정): 삭제(휴지통으로 옮김) 뒤 [되돌리기] 알림만 5초, 그 밖의 알림은 2초 그대로.
// 시간은 공용 부품(small-notice.js noticeMs) 한 곳이 정하고, 화면은 deleted:true(삭제 알림이라는 뜻)만 준다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {noticeMs, holdUndo, recordUndo, clearUndo} from '../app/small-notice.js';

const APP = new URL('../app/', import.meta.url);
const read = f => readFileSync(new URL(f, APP), 'utf8');

test('삭제 알림(되돌리기 있음) 5초, 그 밖의 알림은 그대로', () => {
  assert.equal(noticeMs({undo: true, deleted: true}), 5000);
  assert.equal(noticeMs({undo: true}), 2000);      // 옮기기·이름 바꾸기
  assert.equal(noticeMs(), 2000);                  // 저장했어요
  assert.equal(noticeMs({deleted: true}), 2000);   // 되돌리기 없는 '영구 삭제했어요'
  assert.equal(noticeMs({error: true}), 5000);
  assert.equal(noticeMs({undo: true, deleted: true, ms: 1000}), 5000);
  assert.equal(noticeMs({undo: true, deleted: true, ms: 6000}), 6000); // 이미 더 긴 곳은 줄이지 않는다
  assert.equal(noticeMs({undo: true, deleted: true, error: true}), 5000);
});

test('되돌리기 기록도 삭제였는지 들고 있다(다시 실행해 또 삭제한 알림도 5초)', () => {
  clearUndo();
  assert.equal(holdUndo({label: '삭제', undo() {}, deleted: true}).deleted, true);
  assert.equal(holdUndo({label: '옮기기', undo() {}}).deleted, false);
  assert.ok(recordUndo({label: '옮기기', undo() {}}) > 0);
  clearUndo();
});

// 알림 부르는 곳을 소스에서 모은다: notify·offerUndoNotice(와 그 별명) 호출의 괄호 안 글.
const CALL = /(?<![\w$])(?:notify|notifySmall|kptuNotify|offerUndoNotice|undo|say)\(/g;
function calls(source) {
  const out = [];
  for (const m of source.matchAll(CALL)) {
    const from = m.index + m[0].length - 1;
    let depth = 0, at = from;
    for (; at < source.length && at < from + 4000; at++) {
      if (source[at] === '(') depth++;
      else if (source[at] === ')' && !--depth) break;
    }
    out.push({name: m[0].slice(0, -1), args: source.slice(from + 1, at)});
  }
  return out;
}
const marked = args => /\bdeleted:/.test(args);
// 되돌리기 함수 앞까지만(글·옵션). 되돌린 뒤 결과 글('…을 삭제했어요')은 보지 않는다.
const head = args => args.split(/\b(?:onUndo|undo) *: *(?:async *)?\(/)[0];

// 화면별 삭제 알림 표: [화면, 파일, 그 알림 호출에 든 글, 개수]
const DELETES = [
  ['교섭 묶음', 'bargaining-cases.js', "'휴지통으로 옮겼어요.'", 1],
  ['노트 폴더', 'basket-notes.js', '폴더를 삭제했어요', 1],
  ['업데이트·노트 글', 'basket-record-delete.js', 'text:moved', 1],
  ['하위 노트·식물·옷', 'basket-record-delete.js', '휴지통으로 옮겼어요', 1],
  ['조직·사업 기록 줄', 'basket-record-delete.js', 'RECORD_LINK_TEXT.done', 1],
  ['담당조직·사업 보고·자료실 폴더·저장한 글 하나', 'trash-actions.js', 'text.moved', 2],
  ['자료·폴더·저장한 글 여럿', 'trash-actions.js', 'movedText(', 2],
  ['담당조직 여럿', 'org-bulk-delete.js', 'orgBulkMovedText', 1],
  ['하루 기록', 'diary.js', 'DIARY_DELETED', 1],
  ['의견', 'feedback-panel.js', 'TEXT.deleted', 1],
  ['첨부 파일', 'file-trash.js', 'text, onUndo', 1],
  ['파일(폰) 파일·폴더', 'files.js', 'label: text, undo', 2],
  ['잊지 말기', 'forget-list.js', 'deleted, text', 1],
  ['습관 기록', 'home-repeat.js', '기록을 삭제했어요', 1],
  ['습관', 'home-repeat.js', '기록을 휴지통으로 옮겼어요', 1],
  ['주간보고 요청 줄', 'journal.js', '요청 줄을 삭제했어요', 1],
  ['식물 기록', 'life-plants.js', "'기록을 휴지통으로 옮겼어요.'", 1],
  ['메모 줄', 'memo-lines.js', "'메모를 삭제했어요'", 1],
  ['메모 타래', 'memo-thread.js', "'메모를 삭제했어요'", 1],
  ['노트 보드', 'note-board.js', '개 삭제했어요', 1],
  ['저장한 글에서 삭제·기사 삭제', 'now-row-acts.js', 'deleted: true', 3],
  ['매체', 'outside-statements.js', '곳 삭제함', 1],
  ['사진 찾는 말(정보 수정)', 'photo-info-edit.js', '찾는 말을 삭제했어요', 1],
  ['사진 찾는 말(크게 보기)', 'photo-strip.js', '찾는 말을 삭제했어요', 1],
  ['사진', 'photos.js', '장을 휴지통으로 옮겼어요', 1],
  ['사업영역', 'project-system-v3.js', 'TRASH_TEXT.MOVED', 1],
  ['저장한 글 폴더', 'reading.js', '폴더를 삭제했어요', 1],
  ['운동 기록', 'repeat-exercise.js', '휴지통으로 옮겼어요', 1],
  ['식사 기록', 'repeat-meal.js', '휴지통으로 옮겼어요', 2],
  ['밑줄', 'text-highlights.js', '밑줄을 삭제했어요', 1],
  ['형광펜', 'text-highlights.js', '형광펜 삭제', 1],
  ['글 메모', 'text-highlights.js', "'메모를 삭제했어요', {", 1],
  ['텔레그램 주소록', 'tg-contacts.js', '휴지통으로 옮겼어요', 1],
  ['주간보고 표', 'weekly-detail-tables.js', '표를 삭제했어요', 1],
  ['주간보고 늘 빼기', 'weekly-detail-tables.js', '늘 빼기에서 삭제했어요', 1],
];
for (const [screen, file, text, count] of DELETES) test(`삭제 알림 5초: ${screen} (${file})`, () => {
  const found = calls(read(file)).filter(c => (/\b(?:onUndo|undo)\b/.test(c.args) || /removalCycle/.test(c.args)) && c.args.includes(text));
  const hit = found.filter(c => marked(c.args) || c.args.startsWith('{deleted,'));
  assert.equal(hit.length, count, `${file} '${text}': deleted를 준 알림 ${hit.length}곳(찾은 알림 ${found.length}곳)`);
});

test('삭제 글 + [되돌리기]인데 deleted를 빠뜨린 알림이 없다(새 화면도)', () => {
  const miss = [];
  for (const file of readdirSync(APP).filter(f => /\.m?js$/.test(f) && f !== 'small-notice.js')) {
    for (const c of calls(read(file))) {
      if (!/\b(?:onUndo|undo)\b/.test(c.args)) continue;
      if (/삭제했|삭제함|휴지통으로 (?:옮겼|보냈)/.test(head(c.args)) && !/기록 방식을/.test(c.args) && !marked(c.args)) miss.push(`${file}: ${c.args.slice(0, 80)}`);
    }
  }
  assert.deepEqual(miss, []);
});

test('옮기기·이름·순서 바꾸기 알림에는 deleted를 주지 않는다', () => {
  const wrong = [];
  for (const file of readdirSync(APP).filter(f => /\.m?js$/.test(f) && f !== 'small-notice.js')) {
    for (const c of calls(read(file))) if (marked(c.args) && /폴더로 옮겼|안으로 옮겼|이름을 바꿨|순서를 바꿨|저장했어요'/.test(head(c.args))) wrong.push(`${file}: ${c.args.slice(0, 80)}`);
  }
  assert.deepEqual(wrong, []);
});
