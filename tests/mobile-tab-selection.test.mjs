import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectedMobileTab, mobileTabKey, paintMobileTabs, MENU_SHEET_VIEWS} from '../app/mobile-tab-selection.mjs';

// UI-모바일메뉴순서: 폰 하단바에서 진하게 켜지는 칸은 언제나 하나. 결정 규칙을 한 곳에서 시험한다.
const SCREENS = ['home', 'basket', 'calendar', 'tasks', 'diary', 'projects', 'team', 'meetings', 'library', 'hwp', 'pages', 'ledger', 'calls', 'telegram', 'search', 'settings', null];

test('메뉴 창이 열려 있으면 어느 화면에서든 [메뉴]만', () => {
  for (const view of SCREENS) for (const noteMode of [false, true]) assert.equal(selectedMobileTab({view, noteMode, menuOpen: true}), 'menu', `${view}/${noteMode}`);
});

test('메뉴 창이 닫혀 있으면 지금 화면의 칸 하나', () => {
  // S68-37(명진 11/23): 처음 하단바는 홈·노트·일정·자료실·사진 — 잊지 말기·조직 관리·사업 관리는 [메뉴] 창 화면, 노트는 하단바 [노트] 칸.
  // NAV-파일·읽기합침: 하단바 자료실 자리는 [파일] — 파일·업무 자료(library) 두 화면이 그 칸.
  const expected = {home: 'home', calendar: 'schedule', tasks: 'schedule', diary: 'life', review: 'life', library: 'files', files: 'files'};
  for (const [view, tab] of Object.entries(expected)) assert.equal(selectedMobileTab({view}), tab, view);
  // MENU125: 기본 구성은 6칸이 모두 하단바 칸이라(사진은 [파일] 칸 안, 읽기는 [노트] 칸 안) [메뉴] 창 화면은 없다.
  assert.equal(selectedMobileTab({view: 'photos'}), 'files', '사진 화면은 [파일] 칸');
  assert.equal(selectedMobileTab({view: 'reading'}), 'note', '읽기 화면은 [노트] 칸');
  for (const view of ['team', 'meetings', 'projects']) assert.equal(selectedMobileTab({view}), null, `${view}: 저장된 하단바 칸 밖([조직·사업]은 위 메뉴) — 폰 하단바는 모든 메뉴를 그려 그 칸이 켜진다`);
  // UI-화면정리 C5(S48-30): 하단바에 칸이 없는 화면(메뉴 창으로 들어가는 화면·노트)은 [메뉴]를 칠하지 않는다(위쪽 제목이 지금 메뉴).
  for (const view of MENU_SHEET_VIEWS) assert.equal(selectedMobileTab({view}), null, view);
  assert.equal(selectedMobileTab({view: 'basket', noteMode: true}), 'note', '노트 화면은 하단바 [노트] 칸');
  assert.equal(selectedMobileTab({view: 'basket'}), null, '잊지 말기는 하단바에 칸이 없다(위쪽 제목이 지금 메뉴)');
  for (const view of ['search', 'settings', null]) assert.equal(selectedMobileTab({view}), null, String(view));
});

function button(attrs = {}) {
  const set = new Set(), a = {...attrs.attrs};
  return {id: attrs.id || '', dataset: attrs.dataset || {}, classList: {toggle: (c, on) => on ? set.add(c) : set.delete(c)}, setAttribute: (k, v) => { a[k] = v; }, removeAttribute: k => { delete a[k]; }, a, set};
}
test('NAV-파일·읽기합침: 하위 줄 칸 단추는 칸 이름(data-menu-id)으로 읽는다 — [읽기]가 여는 화면이 달라도 같은 칸', () => {
  // MENU125: [읽기]는 [노트] 안 — 노트 칸 단추(data-basket-kind-nav)가 그 칸 이름이다.
  assert.equal(mobileTabKey(button({dataset: {basketKindNav: 'note', menuId: 'note'}})), 'note');
  assert.equal(mobileTabKey(button({dataset: {view: 'library', menuId: 'files'}})), 'files');
  const layout = {bar: ['home', 'note', 'files'], rest: [], tail: [], hidden: []};
  for (const view of ['outside', 'recs', 'reading', 'arsenal']) assert.equal(selectedMobileTab({view, layout}), 'note', view);
  assert.equal(selectedMobileTab({view: 'library', layout}), 'files');
});
const tabs = () => [button({dataset: {view: 'home'}}), button({dataset: {view: 'basket'}}), button({dataset: {view: 'calendar', mobileScheduleTab: ''}}), button({dataset: {view: 'meetings'}}), button({dataset: {view: 'team'}}), button({id: 'mobileMenuTab'})];
const root = list => ({querySelectorAll: () => list});
const current = list => list.filter(b => b.a['aria-current'] === 'page').map(mobileTabKey);

test('하단바를 그릴 때 aria-current는 항상 한 칸이고 기기에 남지 않는다', () => {
  const list = tabs(), r = root(list);
  for (const view of SCREENS) {
    for (const open of [false, true]) {
      globalThis.window = {KPTUMobileMenu: {isOpen: () => open}};
      paintMobileTabs(r, {view, noteMode: false});
      const marked = current(list);
      assert.ok(marked.length <= 1, `${view}/${open}: ${marked}`);
      if (open) assert.deepEqual(marked, ['menu']);
      assert.equal(list.filter(b => b.set.has('active')).length, marked.length);
    }
  }
  delete globalThis.window;
});

test('일정 칸은 달력·할 일·일기 어디서든(HOME-업무일지홈: 업무일지는 홈) 그 칸으로 읽힌다', () => {
  globalThis.window = {KPTUMobileMenu: {isOpen: () => false}};
  const list = tabs();
  // LIFE-하루기록: 하루 기록·돌아보기는 [생활]이 없는 하단바에서만 [일정] 칸이다.
  globalThis.window.KPTUMenuLayout = {current: () => null, phone: () => ({bar: ['home', 'note', 'calendar', 'files', 'team']})};
  for (const view of ['calendar', 'tasks', 'diary', 'review']) { list[2].dataset.view = view; paintMobileTabs(root(list), {view}); assert.deepEqual(current(list), ['schedule']); }
  delete globalThis.window;
});
