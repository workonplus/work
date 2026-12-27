import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scan, compare, cssDebt, htmlDebt, KIND_CLASSES} from './button-six-kinds.mjs';
// UI-버튼6가지(2026-11-06 사용자 요청 23:23, 시안 승인): 버튼은 6가지뿐, 모양은 ui-standard.css 한 곳. 재발 방지 시험(App smoke check).
const ui = readFileSync('app/ui-standard.css', 'utf8');
const block = ui.slice(ui.indexOf('/* ===== UI-버튼6가지')); // 다른 규칙의 설명에 이름이 나와도 묶음 머리부터

test('6가지 공용 규칙이 ui-standard.css 한 곳에 있고 값은 토큰만 쓴다', () => {
  assert.ok(ui.indexOf('/* ===== UI-버튼6가지') > 0);
  assert.deepEqual(KIND_CLASSES, ['primary', 'secondary', 'ghost', 'danger', 'row-act', 'ds-chip', 'ds-seg-btn', 'icon-btn', 'ds-doc-icon', 'ds-pick']);
  // ④ 칩(PILL-A 2026-12-14 '칩모양 가', 옛 알약을 바꿈): 선·바탕 없는 글자, 28px, 고른 것은 진한 굵은 글자 + 아래 짧은 줄 — 자세한 검사는 tests/pill-shape.test.mjs
  assert.match(block, /button\.ds-chip\{[^}]*height:var\(--ds-compact-height-sm\)[^}]*border:0;[^}]*border-radius:var\(--ds-chip-radius\);[^}]*background:transparent;/);
  assert.match(block, /button\.ds-chip:is\(\[aria-pressed="true"\],\[aria-checked="true"\]\),button\.ds-chip\.ds-chip-toggle\[aria-expanded="true"\]\{[^}]*color:var\(--kptu-ink\);[^}]*font-weight:var\(--ds-weight-strong\)/);
  // ⑤ 보기 바꾸기(VIEW-탭거르기통일): 붙은 네모 칸, 고른 칸만 사람별 바탕색 — 자세한 검사는 tests/view-tabs-one-look.test.mjs
  assert.match(block, /\.ds-seg button\.ds-seg-btn\{[^}]*border:0;[^}]*border-radius:0;[^}]*box-shadow:inset 0 0 0 var\(--ds-line-width\) var\(--ds-line\);/);
  assert.match(block, /\.ds-seg button\.ds-seg-btn:is\(\[aria-pressed="true"\],\[aria-selected="true"\],\[aria-checked="true"\]\),[^{]*\{ z-index:1; background:var\(--ds-pick-bg\); color:var\(--ds-pick-ink\); \}/);
  // ▾ 거르기 상자: ⑤와 같은 높이·글자·바탕
  assert.match(block, /:is\(button,select\)\.ds-pick\{[^}]*height:var\(--ds-compact-height\);[^}]*background:var\(--ds-pick-chev\)[^}]*var\(--ds-pick-bg\);[^}]*color:var\(--ds-pick-ink\);[^}]*font-size:var\(--ds-compact-text\)/);
  // ⑥ 아이콘: 선·바탕 없음
  assert.match(block, /button\.icon-btn\{[^}]*border-color:transparent;[^}]*background:transparent;/);
  // 누르는 범위 44px(보이는 크기와 상관없이)
  assert.match(block, /:is\(button\.ds-chip,\.ds-seg button\.ds-seg-btn\)::after\{[^}]*height:var\(--kptu-touch-target,44px\)/);
  // 꺼짐은 흐리게만
  assert.match(block, /:disabled\{ opacity:\.5;/);
  // 숫자 값을 새로 정하지 않는다(px·색 글자 없이 토큰만)
  const rules = block.slice(block.indexOf('*/') + 2);
  assert.doesNotMatch(rules.replace(/var\([^)]*\)/g, '').replace(/outline:2px solid/g, ''), /\b\d+px\b|#[0-9a-f]{3,8}\b|rgb\(/i, '초점 테두리(2px, 다른 버튼과 같음) 말고는 숫자 없이 토큰');
});

test('검사기: 화면 CSS의 버튼 높이·모서리·바탕·테두리 선언, 6가지 클래스 없는 버튼을 센다', () => {
  assert.equal(cssDebt('x.css', '#a button{height:40px;color:red;border-radius:12px} .row{height:3px}'), 2);
  assert.equal(cssDebt('ui-standard.css', 'button.ds-chip{height:1px} #homeView button{height:1px}'), 1, '공용 규칙은 세지 않고 화면 id 규칙만');
  assert.equal(cssDebt('x.css', '@media (min-width:1px){ .x .icon-btn{background:none} } @keyframes k{from{height:0}}'), 1);
  assert.equal(htmlDebt('<button class="secondary">a</button><button type="button">b</button><button class="x ds-chip">c</button><button class="mini">d</button>'), 2);
  assert.equal(htmlDebt('<button class="icon-btn gt-menu"></button><button class="${on?\'primary\':\'secondary\'}"></button>'), 0);
});

test('재발 방지: 6가지 밖 버튼·화면별 버튼 모양 선언이 기준표보다 늘지 않는다', () => {
  const baseline = JSON.parse(readFileSync(new URL('./button-six-kinds-baseline.json', import.meta.url), 'utf8'));
  const {grown, reduced} = compare(scan(), baseline);
  if (reduced.length) console.info('UI-버튼6가지 빚이 줄었어요. tests/button-six-kinds-baseline.json 숫자도 줄여 주세요:\n' + reduced.join('\n'));
  assert.deepEqual(grown, [], '새 버튼은 6가지 클래스(primary·secondary·danger·row-act·ds-chip·ds-seg-btn·icon-btn) 중 하나를 쓰고, '
    + '높이·모서리·바탕·테두리는 화면 CSS에 쓰지 말고 app/ui-standard.css "UI-버튼6가지" 규칙에 맡기세요(docs/design-decisions.md UI-버튼6가지).');
});

test('정리한 화면 ③ 홈: 머리 줄은 6가지 부품만(빠른 입력 전환은 없음), 화면 CSS에 그 버튼 모양 규칙 없음', () => {
  const journal = readFileSync('app/journal.js', 'utf8'), quick = readFileSync('app/home-quick.js', 'utf8');
  assert.match(journal, /class="icon-btn" data-journal-prev[^>]*>‹/);
  assert.match(journal, /class="icon-btn" data-journal-next[^>]*>›/);
  assert.match(journal, /class="secondary" data-journal-today>이번 주/);
  // NAV-조직사업합침(2026-11-28): 홈 머리 줄의 [하루|주간 보고] 전환은 없앴다 — 주간 쪽은 [조직·사업] 큰 탭(공용 ⑤, org-biz-tabs.js).
  assert.doesNotMatch(journal, /journal-mode-switch|data-journal-mode=/);
  assert.match(readFileSync('app/org-biz-tabs.js', 'utf8'), /<button type="button" class="ds-seg-btn" data-view="\$\{esc\(tab\.view\)\}" aria-pressed=/);
  // QUICK-입력정리(2026-11-28): 홈 빠른 입력 막대([잊지 말기 ▾ | 할 일])는 지웠다 — 전환 버튼 자체가 없다.
  assert.doesNotMatch(quick, /home-quick-modes|data-quick-mode=/);
  const css = ['journal.css', 'ui-standard.css', 'quick-controls.css'].map(f => readFileSync(`app/${f}`, 'utf8')).join('\n');
  assert.doesNotMatch(css, /\.journal-mode-switch button/, '[하루|주간 정리] 칸 모양은 공용 ⑤');
  assert.doesNotMatch(css, /\.journal-week-nav \.mini/, '‹ › [이번 주] 모양은 공용 ⑥·②');
  assert.doesNotMatch(css, /\.home-quick-modes button[^\n{]*\{[^}]*(border|background|height|border-radius)\s*:/, '[업데이트 ▾][할 일] 모양은 공용 ⑤');
});
