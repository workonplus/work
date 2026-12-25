// HOME-업무일지홈(2026-10-30 명진 시안 v2): 홈 = 업무일지. 요약 줄 숫자 규칙과 화면 순서·메뉴 정의를 본다(DOM 없음).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.window ??= {KPTURuntime: null, addEventListener() {}};
const {forgetOpenCount} = await import('../app/inbox-count.js');
await import('../app/home-summary.js');
const S = n => Array.from({length: n}, (_, i) => `2026-12-0${(i % 9) + 1}T00:00:00Z`); // 만든 때 목록(가짜)
const read = rel => readFileSync(new URL('../app/' + rel, import.meta.url), 'utf8');

test('HOME-점잊지말기만: 홈 숫자 = 잊지 말기 목록 처리 전 줄 수(공용 forgetOpenCount 한 곳); 모르면 숨김', () => {
  // FORGETWORK(2026-12-14 사용자 결정, 요청 4411): 업무 제안(챙길 것 후보·소식)은 세지 않는다 — 미분류 업데이트 + 가족 제안만.
  assert.equal(forgetOpenCount({updates: S(4)}), 4);
  assert.equal(forgetOpenCount({updates: S(0), family: [{}, {}]}), 2);
  assert.equal(forgetOpenCount({updates: S(1), family: null}), 1);
  assert.equal(forgetOpenCount({updates: S(1), candidates: [{status: 'open'}], news: [{status: 'suggested', kind: 'ask'}]}), 1, '옛 재료를 넘겨도 세지 않는다');
  assert.equal(forgetOpenCount({updates: null}), null);
  assert.equal(forgetOpenCount({}), null);
  // 홈은 소식 고르기(AI)를 부르지 않는다.
  assert.doesNotMatch(read('home-summary.js').replace(/\/\/.*$/gm, ''), /forget-news-data|readNewsForCount|journal_memorable/);
  // 홈과 목록이 같은 함수를 쓴다(옛 forgetCount·readInboxCount 따로 세기 없음).
  assert.match(read('home-summary.js'), /readForgetCount\(rt,/);
  assert.match(read('forget-list.js'), /openCount: \(\) => forgetOpenCount\(/);
  assert.doesNotMatch(read('home-summary.js') + read('forget-list.js') + read('inbox-count.js'), /forgetCount\(|readInboxCount|openTodos|inboxCount\(/);
});

test('홈 순서: 날짜 줄 → [하루] 카드(아래 고정 입력 막대 없음, QUICK-입력정리) → [그날 일정 | 할 일] → 오늘 한 일 → 주간 보고 재료', () => {
  const src = read('journal.js');
  const at = s => { const i = src.indexOf(s); assert.ok(i > 0, s); return i; };
  const order = ['data-journal-days', 'data-journal-day>', 'data-journal-schedule', 'data-journal-tasks', 'data-journal-done-day', 'data-journal-materials'].map(at);
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.doesNotMatch(src, /mountRadar|data-journal-radar/);
  // QUICK-입력정리(2026-11-28 사용자 결정 '홈 막대 통째로 없앰'): 홈에는 빠른 입력 자리·잊지 말기 칩이 없다(부르는 곳째 지움).
  assert.doesNotMatch(src, /home-quick-placeholder|data-home-quick/);
  const summary = read('home-summary.js');
  assert.doesNotMatch(summary, /home-quick|mountQuick|forgetChipHtml|data-home-forget|innerHTML/);
  assert.match(read('index.html'), /<section id="homeView" class="view-panel hidden">\s*(?:<!--[^>]*-->\s*)?<div data-orgbiz-tabs="weekly" hidden><\/div>\s*<div id="journalRoot" class="journal"><\/div>/); // NAV-조직사업합침: 주간 보고 탭 줄 자리
  assert.doesNotMatch(read('index.html'), /id="journalView"|data-view="journal"|data-home-cards/);
});

test('메뉴: [일정] 묶음에 업무일지가 없고, 옛 journal 주소·이동은 홈으로', async () => {
  const menu = await import('../app/menu-model.mjs');
  const cal = menu.itemOf('calendar');
  assert.deepEqual(menu.groupViews('calendar', 'calendar'), ['calendar', 'tasks', 'diary', 'review']); // [생활]이 없는 사람(요청 4182)
  assert.deepEqual(menu.groupViews('calendar'), ['calendar', 'tasks']); // [생활]이 있으면 하루 기록·돌아보기는 그쪽(요청 5219)
  assert.match(read('app-router.js'), /VIEW_ALIAS=\{[^}]*journal:'home'[,}]/);
  // NAV-조직사업합침: 주간 쪽은 [조직·사업] › [주간 보고](weekly, 같은 칸). 옛 ?mode=week는 weekly로 연다.
  assert.match(read('app-router.js'), /home:\['day'\],weekly:\['day'\]/);
  assert.match(read('app-router.js'), /const PANEL_OF=\{weekly:'home'\};/);
  assert.match(read('view-loader.js'), /VIEW_ALIAS=\{[^}]*journal:'home'[,}]/);
  assert.match(read('view-loader.js'), /async function home\(\)\{ await module\('\.\/journal\.js'\)/);
});

test('옛 홈 칸 화면 파일은 없고, 수집 시각·AI 사용량은 내 프로필에서 연다', () => {
  for (const f of ['home-read.js', 'home-read.css', 'home-fill.js', 'home-edit.js', 'home-extra.js', 'home-cards-model.mjs', 'home-dashboard-v2.js']) {
    assert.throws(() => read(f), /ENOENT/, f);
  }
  const prof = read('profile-status.js');
  assert.match(prof, /mountCollectionStatus\(/); assert.match(prof, /mountAiUsageLine\(/);
  assert.match(read('profile-settings.js'), /import\('\.\/profile-status\.js'\)/);
});

test('할 일 줄: 기한은 공용 dueLabel + .task-due-text(진회색, 노란색 아님), 사업 보고 이름은 흐린 글씨', () => {
  const j = read('journal.js');
  assert.match(j, /class="task-due-text" data-journal-task-due/);
  assert.match(j, /class="task-meeting-text" data-journal-task-meeting/);
  assert.doesNotMatch(j, /사업 보고 후속/);
  assert.match(read('inbox-todos.js'), /class=\\"task-due-text\\" data-inbox-todo-due|class="task-due-text" data-inbox-todo-due/);
  assert.match(read('google-tasks.js'), /class="task-due-text" data-gt-linked-due/);
  const css = read('ui-standard.css');
  const rule = css.match(/#appView \.task-due-text,\.modal \.task-due-text\{([^}]*)\}/)?.[1] || '';
  assert.match(rule, /color:var\(--kptu-muted\)/);
  assert.doesNotMatch(rule, /warning|yellow|basket/);
  assert.match(css, /\.task-meeting-text\{[^}]*color:var\(--kptu-faint\)/);
});

