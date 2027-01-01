import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TABS, TAB_VIEWS, tabOfView, visibleTabs, stepTab, PC_TAB_MENU_QUERY, TAB_VIEW_OPTIONS, tabViews, hasViewMenu, tabViewOf, tabViewLabel, viewButtonName,
  WEEK_HEAD_ONE_LINE_QUERY, SHORT_TAB_QUERY, tabText, weekNumberShort, TAB_SWIPE} from '../app/org-biz-tabs.mjs';
import {daySpan} from '../app/business-area-model.mjs';
import {itemOf, subsOf, viewOf} from '../app/menu-model.mjs';

// NAV-조직사업합침(2026-11-28 사용자 결정 10:22~10:55): [조직·사업] 메뉴 하나 안의 큰 탭 [조직 관리][사업 관리][주간 보고].
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('큰 탭 셋: 순서·화면 이름·기본 이름, 메뉴 [조직·사업] 묶음과 같은 화면들', () => {
  assert.deepEqual(TABS.map(t => [t.id, t.view, t.text]), [['team', 'team', '조직 관리'], ['meetings', 'meetings', '사업 관리'], ['weekly', 'weekly', '주간 보고']]);
  assert.deepEqual(itemOf('team').group, [...TAB_VIEWS], '메뉴 묶음 = 큰 탭 화면 + 사업영역 관리 창');
  assert.equal(itemOf('team').view, 'team', '메뉴로 들어가면 맨 앞 [조직 관리](마지막 탭 기억 없음)');
  for (const [view, tab] of [['team', 'team'], ['meetings', 'meetings'], ['projects', 'meetings'], ['reports', 'meetings'], ['weekly', 'weekly'], ['home', null], ['', null]]) assert.equal(tabOfView(view), tab, view);
});

test('보일 탭은 목록 하나(visibleTabs): [주간 보고]는 서버 기능 답에 weekly_report가 있을 때만(답 전은 빼지 않음)', () => {
  // OPS-생활주간운영자만(요청 4882번): [주간 보고] 탭은 운영자 기능 키 weekly_report.
  for (const features of [null, undefined, ['weekly_report'], ['calls', 'weekly_report']]) assert.deepEqual(visibleTabs(features).map(t => t.id), ['team', 'meetings', 'weekly'], String(features));
  for (const features of [[], ['calls'], ['life']]) assert.deepEqual(visibleTabs(features).map(t => t.id), ['team', 'meetings'], String(features));
  assert.equal(TABS.find(t => t.id === 'weekly').feature, 'weekly_report');
  assert.ok(TABS.every(t => Object.isFrozen(t)) && Object.isFrozen(TABS));
  // NAV-조직사업하위줄: 기능 키 거르기는 메뉴 뜻(menu-model.mjs subsOf) 한 곳 — PC 왼쪽 메뉴 하위 줄과 같은 규칙.
  assert.match(read('app/org-biz-tabs.mjs'), /const keep = new Set\(subsOf\(ORG_BIZ_MENU_ID, features\)\.map\(s => s\.view\)\);\n  return TABS\.filter\(tab => keep\.has\(tab\.view\)\);/);
  // 그리는 곳은 이 목록만 쓴다(탭을 화면에서 숨기는 길 없음). PC는 그중 켜진 탭의 보기 메뉴 하나만(stripTabs).
  const dom = read('app/org-biz-tabs.js');
  assert.match(dom, /export const stripTabs = \(current, pc = isPc\(\), list = visibleTabs\(features\)\) => \(pc \? list\.filter\(tab => tab\.id === current && hasViewMenu\(tab\.id\)\) : list\);/);
  assert.match(dom, /export function tabsHtml\(current, list = stripTabs\(current\)\)/);
  assert.doesNotMatch(dom, /display\s*=\s*['"]none|style\.display/);
});

test('좌우 밀기는 끔(2027-01-01 사용자 결정): 메뉴 표 tabSwipe가 정하고, 그리는 곳은 그 값이 참일 때만 붙인다', () => {
  assert.equal(itemOf('team').tabSwipe, false);
  assert.equal(TAB_SWIPE, false);
  assert.match(read('app/org-biz-tabs.js'), /if \(TAB_SWIPE\) \{\n(  bindSwipe\([^\n]*\n){3}\}/);
  assert.equal(read('app/org-biz-tabs.js').match(/bindSwipe\(document/g)?.length, 3, '다른 곳에서 붙이지 않는다');
});

test('옆 탭 셈(밀기를 켤 때 쓰는 순수 규칙): 왼쪽 = 다음 탭, 오른쪽 = 앞 탭, 끝에서는 돌지 않는다', () => {
  assert.equal(stepTab('team', 1), 'meetings'); assert.equal(stepTab('meetings', 1), 'weekly'); assert.equal(stepTab('weekly', 1), null);
  assert.equal(stepTab('weekly', -1), 'meetings'); assert.equal(stepTab('team', -1), null);
  assert.equal(stepTab('projects', 1), 'weekly', '사업영역 관리 창(사업 관리 위)에서도 사업 관리 기준');
  assert.equal(stepTab('home', 1), null); assert.equal(stepTab('team', 0), null);
  // 좌우 밀기 판정은 tests/side-swipe-model.test.mjs(공용 side-swipe-model.mjs, V93-SW1).
});

test('자리·주인: 세 칸 맨 위 자리는 index.html에, 그리는 주인은 org-biz-tabs.js 하나, 첫 화면 전에 불러온다', () => {
  const html = read('app/index.html');
  assert.match(html, /<section id="teamView" class="view-panel hidden"><div data-orgbiz-tabs="team"><\/div><\/section>/);
  assert.match(html, /<section id="meetingsView" class="view-panel hidden">\s*<div data-orgbiz-tabs="meetings"><\/div>/);
  assert.match(html, /<div data-orgbiz-tabs="weekly" hidden><\/div>\s*<div id="journalRoot" class="journal"><\/div>/, '주간 보고는 업무일지 칸의 주간 쪽');
  // NAV-파일·읽기합침: 그 뒤에 폰 [파일]·[읽기] 하위 탭 줄 주인(menu-sub-tabs.js)이 같은 묶음으로 붙는다.
  // RTB2: 그 뒤에 [읽기] 아래 막대 주인(read-bar.js)도 같은 묶음으로 붙는다.
  assert.match(read('app/loader-v2.js'), /import\('\.\/team\.js'\),[\s\S]{0,200}import\('\.\/org-biz-tabs\.js'\),[\s\S]{0,200}import\('\.\/menu-sub-tabs\.js'\),[\s\S]{0,200}import\('\.\/read-bar\.js'\)\n  \]\);/);
  const dom = read('app/org-biz-tabs.js');
  assert.match(dom, /if \(slot\) slot\.hidden = view !== 'weekly';/, '업무일지 칸의 탭 줄은 [주간 보고]일 때만');
  assert.match(dom, /window\.addEventListener\('kptu:view-changed', event => placeHome\(event\.detail\?\.view\)\);/);
  // 탭 단추는 data-view: 누르기·처음 받기·주소·뒤로가기는 라우터·loader-v2.js 공용 길(새 이동 길 없음).
  // ORG-탭안보기메뉴: 이 모듈의 누르기 받기는 하나뿐 — PC에서 켜진 탭(보기 메뉴 있는 탭)을 다시 누를 때 메뉴를 여는 것.
  assert.equal(dom.match(/addEventListener\('click'/g)?.length, 1);
  assert.match(dom, /slot\.addEventListener\('click', e => \{\n    const button = e\.target\.closest\?\.\('\[data-orgbiz-menu\]'\);\n    if \(!button \|\| !slot\.contains\(button\) \|\| !isPc\(\)\) return;/);
});

test('라우터: 주간 보고(weekly)는 업무일지 칸을 쓰는 화면, 옛 홈 주간 주소는 weekly로, 홈 주소 칸에 mode 없음', () => {
  const router = read('app/app-router.js');
  assert.match(router, /const PANEL_OF=\{weekly:'home'\};/);
  assert.match(router, /if\(\(!requested\|\|requested==='home'\)&&params\.get\('mode'\)==='week'&&!params\.get\('project'\)&&viewExists\('weekly'\)\)return 'weekly';/);
  assert.match(router, /home:\['day'\],weekly:\['day'\]/);
  assert.match(router, /const RETIRED_PLACE_KEYS=\['mode','goal'\];/);
  const loader = read('app/loader-v2.js');
  assert.match(loader, /const oldWeekly=viewLoader\.normalize\(rawRequested\)==='home'&&params\.get\('mode'\)==='week'&&!params\.get\('project'\);/);
  assert.match(loader, /const staticShellViews=new Set\(\['home','weekly',/);
  const views = read('app/view-loader.js');
  assert.match(views, /const weekly=home;/);
  assert.match(views, /routeStyles\.weekly=routeStyles\.home;/);
  // 업무일지: 머리 줄 [하루|주간 보고] 전환 없음, 들어온 화면이 쪽을 정한다.
  const journal = read('app/journal.js');
  assert.doesNotMatch(journal, /data-journal-mode=|journal-mode-switch|setMode\(/);
  assert.match(journal, /window\.KPTURouter\?\.on\?\.\('weekly', detail => enter\(detail, 'week'\)\);/);
  assert.match(journal, /window\.KPTURouter\?\.setPlace\?\.\(viewOfMode\(\), \{day\}\);/);
});

// ORG-탭안보기메뉴(2026-11-29 사용자 결정 "PC만 이 시안대로"·"B안", docs/design/approved/org-tab-view-menu.md).
test('탭 안 보기 메뉴 표: 조직 관리 [목록|전체 표], 사업 관리 [목록|달력|사진], 주간 보고는 없음(꺾쇠 없음)', () => {
  assert.deepEqual(tabViews('team').map(o => [o.value, o.label]), [['list', '목록'], ['table', '전체 표']]);
  assert.deepEqual(tabViews('meetings').map(o => [o.value, o.label]), [['list', '목록'], ['calendar', '달력'], ['photo', '사진']]);
  assert.deepEqual(tabViews('weekly'), []);
  assert.deepEqual(TABS.map(t => hasViewMenu(t.id)), [true, true, false]);
  assert.ok(Object.isFrozen(TAB_VIEW_OPTIONS) && Object.isFrozen(TAB_VIEW_OPTIONS.team[0]));
  assert.equal(tabViewOf('meetings', 'photo'), 'photo');
  assert.equal(tabViewOf('meetings', 'nope'), 'list', '모르는 값은 맨 앞 목록');
  assert.equal(tabViewOf('team', undefined), 'list');
  assert.equal(tabViewLabel('team', 'table'), '전체 표');
  assert.equal(tabViewLabel('meetings', null), '목록');
  assert.equal(PC_TAB_MENU_QUERY, '(min-width:761px)', 'PC = 앱 틀 넓은 폭(폴드 펼침은 폰 틀 쪽)');
  // 사업 관리 보기 값·글자는 사업 보고 보기 목록(report-views-model.mjs)·서버 칸(view-prefs.js REPORT_VIEWS)과 같다.
  assert.match(read('app/report-views-model.mjs'), /\{value: 'list', label: '목록'\},\n  \{value: 'calendar', label: '달력'\},\n  \{value: 'photo', label: '사진'\}/);
  assert.match(read('app/view-prefs.js'), /export const REPORT_VIEWS = Object\.freeze\(\['list', 'calendar', 'photo'\]\)/);
  // 조직 관리 보기 값은 [목록|전체 표](data-so-view list·table) — 글자·모양 정의는 org-team-seg.mjs 한 곳(org-overview.js가 그린다).
  assert.match(read('app/org-team-seg.mjs'), /data-so-view="list"[^>]*>목록<\/button>[^]*data-so-view="table"[^>]*>전체 표<\/button>/);
});

test('탭 안 보기 메뉴 주인: 상태는 각 화면, 탭은 읽고 그 화면의 바꾸기를 부른다(한 곳·한 길)', () => {
  const dom = read('app/org-biz-tabs.js');
  assert.match(dom, /export function register\(tabId, provider\)/);
  assert.match(dom, /createAnchoredMenu\(\{id: MENU_ID, className: 'orgbiz-view-menu'/, '메뉴는 공용 작은 메뉴 부품');
  assert.match(dom, /role="menuitemradio" aria-checked="\$\{o\.value === now\}"/);
  assert.match(dom, /aria-haspopup="menu" aria-expanded="false"/);
  assert.match(dom, /aria-current="page"/);
  // 보기 이름 자리는 이름들을 겹쳐 가장 긴 폭으로 미리 잡는다(폭 바뀜 없음).
  assert.match(dom, /class="orgbiz-view-size" aria-hidden="true"/);
  const team = read('app/team.js');
  assert.match(team, /registerTabView\('meetings',\{current:\(\)=>reportViewChosen\?reportView:viewPrefs\.get\('report_view'\),choose:v=>selectReportView\(v\)\}\);/);
  assert.match(team, /paintReportFilterChip\(\);refreshTabView\(\)\}/);
  const org = read('app/org-overview.js');
  assert.match(org, /registerTabView\('team', \{current: \(\) => st\?\.view \|\| 'list', choose: v => setView\(v\)\}\);/);
  assert.match(org, /if \(table\) \{ fitOrgColumn\(\); void load\(\); \}\n  refreshTabView\(\);/);
  // PC만: 큰 탭 아래 보기 줄·보기 상자는 PC에서 없고(폰·폴드 그대로), 큰 탭 줄과 화면 첫 줄은 한 줄.
  const css = read('app/ui-standard.css');
  assert.match(css, /@media \(min-width:761px\)\{\n  #appView #teamView > #soTeamSection > #soTeamTabs, #appView #reportViewSelect\{ display:none; \}/);
  assert.match(css, /#appView :is\(#teamView,#meetingsView\):not\(\.hidden\)\{ display:flex; flex-wrap:wrap;/);
});

// WEEKLY-머리한줄(2026-11-29 사용자 결정 A안 · "폴드 펼침도요", docs/design/approved/org-tab-view-menu.md D).
test('주간 보고 머리 한 줄: 폭 기준 한 곳 · 짧은 날짜 꼴 · 좁은 폭 짧은 탭 이름(고친 이름은 그대로)', () => {
  assert.equal(WEEK_HEAD_ONE_LINE_QUERY, '(max-width:884px)', '폰·폴드(폴드 펼침 화면 크기 작게 884px까지), PC 885px~는 그대로');
  assert.equal(SHORT_TAB_QUERY, '(max-width:539px)', '폰 412·폴드 접힘 344는 짧은 이름, 폴드 펼침 673px~는 긴 이름');
  // ② 주차 꼴: 사업 관리 기간 고르기와 같은 ISO 주 번호(해 넘어가는 주 포함).
  assert.equal(weekNumberShort('2026-09-28'), '40주차');
  assert.equal(weekNumberShort('2026-12-28'), '53주차');
  assert.equal(weekNumberShort('2027-01-04'), '1주차');
  assert.equal(weekNumberShort('2025-12-29'), '1주차');
  const [team, biz, weekly] = TABS;
  assert.deepEqual([team, biz, weekly].map(t => tabText(t, t.text, true)), ['조직', '사업', '주간 보고']);
  assert.deepEqual([team, biz, weekly].map(t => tabText(t, t.text, false)), ['조직 관리', '사업 관리', '주간 보고']);
  assert.equal(tabText(team, '거래처 관리', true), '거래처 관리', '사람이 고친 이름은 줄이지 않는다');
  // 그리는 곳: 큰 탭은 짧은 이름일 때 읽기 이름(aria-label)에 긴 이름, 폭이 바뀌면 다시 그린다. 날짜·[이번 주]는 journal.js가 처음 그릴 때 정한다.
  const dom = read('app/org-biz-tabs.js');
  assert.match(dom, /text !== long \? long : ''/); // 짧은 이름을 그릴 때 읽기 이름은 긴 이름(ORGBIZ-보기단추짧게: 읽기 이름은 name 한 곳에서 붙인다)
  assert.match(dom, /\$\{name \? ` aria-label="\$\{esc\(name\)\}"` : ''\}/);
  assert.match(dom, /shortQuery\?\.addEventListener\?\.\('change', \(\) => paint\(\)\);/);
  const journal = read('app/journal.js');
  assert.match(journal, /thisWeekBtn\.hidden = oneLine && start === weekStart\(today\);/);
  // [이번 주] 있음/없음을 정한 뒤에 폭을 잰다(fitTitle → fitWeekHead).
  assert.ok(journal.indexOf('thisWeekBtn.hidden = oneLine') < journal.indexOf('fitTitle();\n  days.replaceChildren'), '[이번 주] 상태를 먼저 정하고 잰다');
  assert.match(journal, /oneLineQuery\?\.addEventListener\?\.\('change', \(\) => \{ if \(mode === 'week'\) renderWeek\(\); \}\);/);
  assert.ok(read('app/journal.css').includes('@media (max-width:884px){\n  #appView #homeView:has(> .journal[data-journal-mode="week"]){ display:flex;'), '자리는 journal.css 한 묶음(폭 기준 = WEEK_HEAD_ONE_LINE_QUERY)');
});

// WEEKLY-머리한줄 ②(검증 '남은 문제': 344 + 큰 글자 + 달이 바뀌는 주 + [이번 주]에서 날짜 '9…' 잘림): 줄이는 차례는 journal.js fitWeekHead 한 곳 —
// 넓은 꼴(날짜 범위 + [이번 주] 글자)부터 재고 → [이번 주] 그림 단추(읽는 이름 '이번 주') → 주차 꼴(읽는 글은 날짜 범위). 말줄임으로 끝나지 않는다.
test('주간 보고 머리 한 줄 ②: 안 들어가면 [이번 주] 그림 단추 → 주차 꼴 차례(폭 계산 한 곳)', () => {
  const journal = read('app/journal.js');
  const at = journal.indexOf('function fitWeekHead(title) {'), body = journal.slice(at, journal.indexOf('\n}', at));
  assert.ok(at > 0, 'fitWeekHead 한 곳');
  const steps = ['setTodayIcon(button, false);', 'title.textContent = titleText.full;', 'if (fits()) return;', 'setTodayIcon(button, true); if (fits()) return;', 'esc(titleText.week)'];
  let from = 0;
  for (const step of steps) { const i = body.indexOf(step, from); assert.ok(i >= from, `차례: ${step}`); from = i; }
  assert.match(journal, /button\.setAttribute\('aria-label', '이번 주'\)/, '그림 단추의 읽는 이름은 이번 주');
  assert.match(body, /<span class="a11y-only">\$\{esc\(titleText\.full\)\}<\/span>/, '주차 꼴이어도 읽는 글은 날짜 범위');
  assert.match(journal, /if \(titleText\.oneLine\) \{ fitWeekHead\(title\); return; \}/, '한 줄 머리 날짜는 fitWeekHead만 그린다');
});

// NAV-조직사업하위줄(사용자 요청 "pc화면에서 조직 사업도 조직 관리 / 사업 관리 / 주간 보고 다른데처럼 트리 메뉴 해줘"):
// 큰 탭 목록의 원본은 메뉴 뜻(menu-model.mjs [조직·사업] 칸의 하위 줄) 하나다. 탭 목록을 따로 적은 표가 다시 생기지 않게 지킨다.
test('NAV-조직사업하위줄: 큰 탭 = [조직·사업] 메뉴 하위 줄(목록 하나) — 순서·이름·짧은 이름·이름 자리·기능 키가 같다', () => {
  const item = itemOf('team');
  assert.equal(item.firstSub, true, '칸을 누르면 첫 하위 줄 [조직 관리]');
  assert.equal(item.ownTabs, true, '폰 큰 탭 줄은 org-biz-tabs.js가 그린다(menu-sub-tabs.js가 같은 줄을 또 그리지 않음)');
  assert.deepEqual(subsOf('team').map(s => [s.view, s.label, s.short || null, s.wordSlot]), [['team', '조직 관리', '조직', 'tab'], ['meetings', '사업 관리', '사업', 'tab'], ['weekly', '주간 보고', null, 'tab']]);
  assert.deepEqual(TABS.map(t => [t.id, t.view, t.text, t.short || null]), subsOf('team').map(s => [s.view, s.view, s.label, s.short || null]));
  assert.equal(viewOf('team', null), 'team'); assert.equal(viewOf('team', []), 'team');
  for (const s of subsOf('team')) assert.ok(s.icon, `${s.view} 줄 그림`);
  // 표가 하나뿐: org-biz-tabs.mjs에 탭 글자를 다시 적지 않는다.
  const model = read('app/org-biz-tabs.mjs');
  assert.doesNotMatch(model, /\{id: 'team', view: 'team', text: '조직 관리'/);
  assert.match(model, /import \{ITEMS, subsOf\} from '\.\/menu-model\.mjs';/);
  // 폰 하위 탭 줄(menu-sub-tabs.js)은 ownTabs 칸을 빼고, PC 왼쪽 메뉴(index.html)는 빈 상자를 topbar-actions.js가 고친 이름 그대로 그린다.
  assert.match(read('app/menu-sub-tabs.js'), /ITEMS\.filter\(item => item\.sub && !item\.ownTabs && !item\.bottomBar\)/); // RTB2: [읽기]는 아래 막대(bottomBar)
  const html = read('app/index.html');
  assert.match(html, /<a class="nav-btn" data-view="team" data-menu-id="team" data-nav-group="team meetings projects weekly" href="\.\/\?view=team">조직·사업<\/a>/);
  assert.match(html, /<div class="nav-sub" role="group" aria-label="조직·사업" data-nav-sub="team"><\/div>/);
  assert.match(read('app/topbar-actions.js'), /const subLabel=s=>s\.wordSlot\?word\(s\.label,s\.wordSlot\):s\.label;/);
});

// ORGBIZ-보기단추짧게(2026-12-01 사용자 결정 시안 '나' "통일감이 중요해"): PC 보기 단추에 보이는 글자는 보기 이름만,
// 읽기 이름은 화면 이름 + 지금 보기(보이는 글자가 읽기 이름 안에 그대로 — 말로 누르기).
test('PC 보기 단추: 보이는 글자는 보기 이름만, 읽기 이름은 화면 이름 + 보기', () => {
  assert.equal(viewButtonName('조직 관리', tabViewLabel('team', 'list')), '조직 관리 보기: 목록');
  assert.equal(viewButtonName('사업 관리', tabViewLabel('meetings', 'calendar')), '사업 관리 보기: 달력');
  for (const [tab, value] of [['team', 'table'], ['meetings', 'photo']]) {
    const label = tabViewLabel(tab, value);
    assert.ok(viewButtonName('가상 이름', label).endsWith(label));
  }
  const src = read('app/org-biz-tabs.js');
  assert.doesNotMatch(src, /orgbiz-name/, 'PC 보기 단추 안에 화면 이름 글자를 그리지 않는다');
  assert.match(src, /viewButtonName\(long, tabViewLabel\(/);
});
