import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {duePickRows, monthDayWeek, monthDay} from '../app/task-due.mjs';
import {SHEET_WIDE_QUERY, sheetAt} from '../app/screen-width.mjs';
// TASK-기한창(2026-11-29 사용자 결정 "기한 창 C안"): ⋯ [기한 바꾸기] 목록 줄은 task-due.mjs duePickRows 한 곳, 창 주인은 task-due-pick.js 하나.
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('줄 = 오늘 · 내일 · 모레 · 다음 주 월요일, 줄마다 실제 날짜, 지금 기한 줄에만 ✓', () => {
  const rows = duePickRows('2026-11-29', '2026-11-28'); // 토요일
  assert.deepEqual(rows.map(r => [r.label, r.day, r.date, r.current]), [
    ['오늘', '2026-11-28', '11.28 토', false], ['내일', '2026-11-29', '11.29 일', true],
    ['모레', '2026-11-30', '11.30 월', false], ['다음 주 월요일', '2026-11-30', '11.30 월', false]]);
  // 모레 = 다음 주 월요일인 날은 앞줄 하나만 ✓, 기한 없음이면 ✓ 없음, 일요일의 다음 주 월요일은 내일.
  assert.deepEqual(duePickRows('2026-11-30', '2026-11-28').map(r => r.current), [false, false, true, false]);
  assert.deepEqual(duePickRows('', '2026-11-28').map(r => r.current), [false, false, false, false]);
  assert.equal(duePickRows('', '2026-11-29')[3].day, '2026-11-30');
  assert.equal(duePickRows('', '2026-12-30')[2].day, '2027-01-01');
  assert.equal(monthDayWeek('2026-11-30'), '11.30 월'); assert.equal(monthDay('2026-11-28'), '11.28'); assert.equal(monthDay(''), '');
});

test('⋯ [기한 바꾸기]를 쓰는 곳은 모두 task-due-pick.js 하나(폰 아래 판 bottom-sheet.js · PC ⋯ 메뉴 anchored-menu.js)', () => {
  const pick = read('app/task-due-pick.js');
  assert.match(pick, /from '\.\/bottom-sheet\.js'/);
  assert.match(pick, /from '\.\/anchored-menu\.js'/);
  assert.match(pick, /if \(!sheetWide\(\)\)/);
  assert.doesNotMatch(pick, /isWide/);
  assert.doesNotMatch(pick, /바꾸기<\/button>|data-task-due-cancel|QUICK_DUES/);
  const inline = read('app/task-inline.js');
  assert.match(inline, /import\('\.\/task-due-pick\.js'\)/);
  assert.doesNotMatch(inline, /taskDuePopup|task-due-form|type="date"/);
  // 할 일 화면은 task-inline.js가 내보내는 같은 openTaskDue를 쓴다.
  assert.match(read('app/google-tasks.js'), /openTaskDue\(anchor,\{name:shortName\(task\.title\),value:dueDay\(task\)/);
  // 옛 상자 모양 규칙은 없다.
  assert.doesNotMatch(read('app/ui-standard.css'), /\.task-due-popup/);
});

test('아래 판 부품: 닫는 길 네 가지(바깥·아래로 밀기·뒤로가기·Esc)와 하단바 위 자리', () => {
  const sheet = read('app/bottom-sheet.js'), css = read('app/ui-standard.css');
  assert.match(sheet, /addEventListener\('cancel'/);
  assert.match(sheet, /history\.pushState/);
  assert.match(sheet, /dy >= SWIPE_CLOSE/);
  assert.match(sheet, /event\.target === panel/);
  assert.match(css, /\.bottom-sheet\{ bottom:calc\(var\(--kptu-mobile-tab-height,0px\) \+ var\(--kptu-switch-dock,0px\)/);
});

test('판/메뉴 기준(06:23 사용자 결정): 1100px 미만(폰·접은 폴드·펼친 폴드) = 판, 1100px 이상(PC) = 메뉴, 넓은 판은 --ds-sheet-width로 가운데', () => {
  assert.equal(SHEET_WIDE_QUERY, '(min-width:1100px)');
  for (const w of [344, 412, 690, 707, 884, 1099]) assert.equal(sheetAt(w), true, `${w}px는 판`);
  for (const w of [1100, 1280, 1920]) assert.equal(sheetAt(w), false, `${w}px는 메뉴`);
  assert.match(read('app/bottom-sheet.js'), /import \{SHEET_WIDE_QUERY\} from '\.\/screen-width\.mjs'/);
  assert.match(read('app/theme-tokens.css'), /--ds-sheet-width:480px;/);
  const css = read('app/ui-standard.css');
  assert.match(css, /\.bottom-sheet\{ position:fixed; inset:auto 0 0; margin:0 auto; box-sizing:border-box; width:min\(var\(--ds-sheet-width\),100%\)/);
});
