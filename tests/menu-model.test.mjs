import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ITEMS, BAR_MAX, DEFAULT_BAR, DEFAULT_REST, DEFAULT_TAIL, TAIL_MARK, defaultLayout, normalizeLayout, isDefaultLayout, layoutToPrefs, moveItem, stepItem, pcOrder, pcSplit, pcMoveFor, barItemForView, menuSheetViews, withFeatures, subsOf, navRowsOf, navRowAt, navRowKey, viewOf, viewLabel, iconOfView, PROFILE_VIEWS, profileViews, phoneSplit, groupViews, menuOfView, dayHome, DAY_VIEWS, barItemIn, hideItem, HIDDEN_MARK, showItem} from '../app/menu-model.mjs';
import {dropIndex, dropIndexGrid} from '../app/reorder-drag.js';
import {validValue} from '../app/view-prefs.js';

// MENU-HOME-편집 · MENU-세칸: 메뉴 순서의 결정 규칙을 한 곳에서 시험한다(PC 왼쪽 메뉴·폰 하단바·폰 [메뉴] 창이 모두 이 규칙을 읽는다).
const ALL = () => ITEMS.map(i => i.id).sort();
const flat = l => [...l.bar, ...l.rest, ...l.tail, ...(l.hidden || [])].sort();
// MULTI-하단바기본노트: 11/13까지의 기본 구성을 저장해 둔 사람(사용자처럼 저장값이 있는 계정)의 모양. 옮기기·끌기 규칙 시험의 출발점으로 쓴다.
// NAV-조직사업합침(2026-11-28): 옛 [사업 관리](meetings)·[조직 관리](team) 두 칸은 [조직·사업](team) 한 칸.
// NAV-파일·읽기합침(2026-11-28·11-29): 옛 [자료실]+[파일]은 [파일](files) 한 칸, 옛 [저장한 글]·[읽을 거리]·[아스날]은 [읽기](read) 한 칸,
// 옛 [통화]·[텔레그램 소식] 칸은 메뉴에서 빠진다(내 프로필 메뉴 안). 출발점은 하단바가 가득 찬 지금 이름의 모양이다(아래 칸은 사진 하나).
// NAV-파일안브리핑(2026-11-29): [브리핑 룸] 칸은 [파일] 안 하위 줄이라 메뉴 칸이 아니다.
// NAV-잊지말기메뉴뺌(2026-11-30): [잊지 말기]도 메뉴 칸이 아니라(홈 줄로만) 출발점 하단바의 그 자리는 [노트]다.
// MENU125(2026-12-17): 메뉴는 6칸(홈·노트·일정·생활·파일·조직·사업)이다 — 옛 [읽기]는 [노트] 안, 옛 [사진]은 [파일] 안. 출발점은 하단바에 한 칸 빈 자리가 있는 지금 이름의 모양이다(아래 칸은 생활 하나).
const SAVED_OLD = {bar: ['home', 'note', 'calendar', 'team'], rest: ['files', TAIL_MARK, 'life']};
const oldLayout = () => normalizeLayout(SAVED_OLD);
test('기본 구성은 지금 화면과 같고 모든 항목이 정확히 한 번 나온다(세 칸)', () => {
  const d = defaultLayout();
  // MULTI-하단바기본노트(사용자 11/13 15:24): 잊지 말기는 위 메뉴 맨 앞. S68-37(사용자 11/23 08:01): 처음 하단바는 홈·노트·일정·자료실·사진.
  // NAV-파일·읽기합침: 하단바 자료실 자리는 [파일](하위 업무 자료).
  assert.deepEqual(d.bar, ['home', 'note', 'calendar', 'life', 'files']); // LIFE-L1: [생활]은 일정 바로 뒤
  // S68-09: 저장한 글(지금 [읽기]) 자리는 위 메뉴 맨 앞(NAV-잊지말기메뉴뺌: 그 앞 잊지 말기 칸은 없다). NAV-조직사업합침: [조직·사업](team) 한 칸. 아래 칸은 비었다.
  assert.deepEqual(d.rest, ['team'], 'MENU125: 위 메뉴는 [조직·사업]뿐 — [읽기]는 [노트] 안, [사진]은 [파일] 안(6칸 = 하단바 5 + 1)');
  assert.equal(ITEMS.some(i => i.id === 'basket' || i.view === 'basket'), false, 'NAV-잊지말기메뉴뺌: 잊지 말기 메뉴 칸 없음');
  assert.deepEqual(d.tail, []);
  assert.equal(ITEMS.some(i => i.id === 'projects'), false, '[프로젝트] 메뉴 항목은 없다');
  assert.deepEqual(flat(d), ALL());
  assert.equal(d.bar.length, BAR_MAX);
  assert.ok(isDefaultLayout(d)); assert.equal(layoutToPrefs(d), null);
  assert.equal(ITEMS.some(i => i.id === TAIL_MARK), false, '아래 칸 표시는 메뉴 이름과 겹치지 않는다');
});

test('저장된 값이 이상해도 언제나 올바른 구성으로 읽는다', () => {
  for (const bad of [null, undefined, 5, 'x', [], {}, {bar: 'home'}, {bar: [1, null], rest: {}}, {bar: [], rest: [TAIL_MARK]}]) assert.deepEqual(normalizeLayout(bad), defaultLayout(), JSON.stringify(bad));
  const n = normalizeLayout({bar: ['note', 'zzz', 'note', 'home', 'team'], rest: ['team', 'files', 'files']});
  assert.deepEqual(n.bar, ['home', 'note', 'team'], '홈 맨 앞, 겹침·모르는 이름 제거');
  assert.ok(n.rest.includes('files') && !n.rest.includes('team') && !n.rest.includes('note'));
  assert.deepEqual(flat(n), ALL(), '빠진 항목은 기본 자리 칸 끝에 붙는다');
  const over = normalizeLayout({bar: ['home', 'life', 'calendar', 'note', 'files', 'team'], rest: []});
  assert.equal(over.bar.length, BAR_MAX); assert.deepEqual(over.rest.slice(0, 1), ['team'], '넘친 칸은 위 메뉴 맨 앞');
  const marked = normalizeLayout({bar: ['home'], rest: ['note', TAIL_MARK, 'life', 'note', 'zzz']});
  assert.deepEqual(marked.tail, ['life'], '표시 뒤는 아래 칸, 겹친 이름은 앞 칸이 이긴다');
  assert.equal(marked.rest[0], 'note'); assert.deepEqual(flat(marked), ALL());
});

test('옛 저장값({bar, rest}, 표시 없음)은 지금 화면 그대로 옮겨 담는다(옛 이름은 합쳐진 칸으로, 통화·텔레그램은 빠짐)', () => {
  const old = normalizeLayout({bar: ['home', 'basket', 'calendar', 'reading'], rest: ['team', 'note', 'library', 'hwp', 'ledger', 'photos', 'calls', 'telegram', 'arsenal']});
  // MENU125: 옛 저장한 글 자리 = [노트](노트 안으로). 그래서 하단바에 이미 있는 것으로 읽히는 [노트]를 건너뛰고(NAV-잊지말기홈맨아래: 옛 잊지 말기 자리에는 하단바에 없는 첫 기본 칸) 그 자리에 [생활]이 선다.
  assert.deepEqual(old.bar, ['home', 'life', 'calendar', 'note']);
  assert.deepEqual(old.tail, []);
  assert.deepEqual(old.rest, ['team', 'files'], '옛 자료실 자리 = [파일], 옛 사진은 [파일]로 읽혀 한 칸, 아스날은 [노트] 안');
  const back = normalizeLayout(layoutToPrefs(old));
  assert.deepEqual(back, old, '새 모양으로 저장해도 같은 구성으로 읽는다');
});

test('옮기기: 홈은 고정, 하단바는 5칸까지, 세 칸 사이로 넣고 뺀다', () => {
  const d = oldLayout();
  assert.equal(moveItem(d, 'home', 'rest', 0).reason, 'fixed');
  assert.equal(moveItem(d, 'home', 'tail', 0).reason, 'fixed');
  assert.equal(moveItem(defaultLayout(), 'team', 'bar', 1).reason, 'full', '가득 찬 하단바에는 못 넣는다');
  const out = moveItem(d, 'team', 'rest', 0);
  assert.ok(out.ok); assert.deepEqual(out.layout.bar, ['home', 'note', 'calendar']); assert.equal(out.layout.rest[0], 'team');
  const back = moveItem(out.layout, 'files', 'bar', 0);
  assert.deepEqual(back.layout.bar, ['home', 'files', 'note', 'calendar'], '하단바 0번은 홈 자리라 1부터');
  assert.equal(moveItem(d, 'note', 'bar', 3).layout.bar.join(), 'home,calendar,team,note');
  assert.equal(moveItem(d, 'nope', 'bar', 1).reason, 'unknown');
  assert.equal(moveItem(d, 'note', 'side', 0).reason, 'unknown');
  const files = moveItem(d, 'files', 'tail', 1).layout;
  assert.deepEqual(files.tail, ['life', 'files'], '파일을 아래 칸으로');
  assert.ok(!files.rest.includes('files'));
  const life = moveItem(d, 'life', 'rest', 99).layout;
  assert.equal(life.rest.at(-1), 'life', '생활을 위 메뉴로'); assert.deepEqual(life.tail, []);
  const fromBar = moveItem(d, 'team', 'tail', 0).layout;
  assert.equal(fromBar.tail[0], 'team'); assert.equal(fromBar.bar.includes('team'), false, '하단바에서 아래 칸으로 바로');
  for (const r of [moveItem(d, 'note', 'rest', 99), moveItem(d, 'files', 'rest', -4), moveItem(d, 'life', 'bar', 2)]) assert.deepEqual(flat(r.layout), ALL());
  for (const gone of ['read', 'photos']) assert.equal(moveItem(d, gone, 'rest', 0).reason, 'unknown', `MENU125: 옛 이름 ${gone}으로는 옮기지 않는다`);
});

test('키보드 한 칸 옮기기는 세 칸 경계를 넘나든다', () => {
  let l = oldLayout();
  assert.equal(stepItem(l, 'note', -1).ok, false, '홈 바로 아래는 더 못 올라간다');
  l = stepItem(l, 'team', 1).layout;
  assert.equal(l.rest[0], 'team', '하단바 맨 아래에서 아래로 = 위 메뉴 맨 위');
  l = stepItem(l, 'team', -1).layout;
  assert.equal(l.bar.at(-1), 'team', '위 메뉴 맨 위에서 위로 = 하단바 맨 아래');
  assert.equal(stepItem(defaultLayout(), 'team', -1).reason, 'full', '처음 구성: 위 메뉴 맨 위 [조직·사업]도 가득 찬 하단바로는 못 올라간다');
  const down = stepItem(defaultLayout(), 'team', 1).layout;
  assert.equal(down.tail[0], 'team', '위 메뉴 맨 아래에서 아래로 = 아래 칸 맨 위');
  const up = stepItem(oldLayout(), 'life', -1).layout;
  assert.equal(up.rest.at(-1), 'life', '아래 칸 맨 위에서 위로 = 위 메뉴 맨 아래');
  assert.equal(stepItem(oldLayout(), 'life', 1).ok, false, '아래 칸 맨 아래에서는 더 못 내려간다');
});

test('PC 왼쪽 메뉴: 하단바·위 메뉴가 위, 맨 아래 묶음은 저장된 아래 칸 그대로', () => {
  const l = moveItem(defaultLayout(), 'team', 'rest', 0).layout;
  assert.deepEqual(pcOrder(l), [...l.bar, ...l.rest, ...l.tail]);
  // MULTI-하단바기본노트: 바꾸지 않은 사람도 같은 규칙 — PC 왼쪽 메뉴가 폰 하단바 기본값 순서로 시작한다.
  assert.deepEqual(pcOrder(defaultLayout()), ['home', 'note', 'calendar', 'life', 'files', 'team'], 'MENU125: 처음 구성은 6칸');
  assert.deepEqual(pcOrder(oldLayout()), [...SAVED_OLD.bar, 'files', 'life'], '저장값이 있는 사람은 그 순서 그대로(아래 칸의 [생활]까지)');
  assert.deepEqual(pcSplit(defaultLayout()), {main: pcOrder(defaultLayout()), tail: []}, '처음 구성은 맨 아래 묶음이 없다');
  const lifeTail = moveItem(defaultLayout(), 'life', 'tail', 0).layout;
  assert.deepEqual(pcSplit(lifeTail).tail, ['life'], '어느 메뉴든 맨 아래 묶음에 붙는다');
  assert.deepEqual(pcSplit(oldLayout()).tail, ['life']);
  const empty = moveItem(oldLayout(), 'life', 'rest', 99).layout;
  assert.deepEqual(pcSplit(empty).tail, [], '아래 칸이 비면 맨 아래 묶음도 없다');
  assert.deepEqual(normalizeLayout(layoutToPrefs(empty)).tail, [], '빈 아래 칸도 그대로 저장·복원');
});

test('하단바에서 지금 화면이 어느 칸인지', () => {
  assert.equal(barItemForView(defaultLayout(), 'basket', true), 'note', '처음 구성: 노트 화면은 하단바 [노트] 칸');
  assert.equal(barItemForView(defaultLayout(), 'basket'), null, '잊지 말기는 하단바 칸이 없다(홈 줄로 들어가는 화면)');
  // NAV-파일·읽기합침: [파일] 칸은 파일·업무 자료 화면을 맡는다.
  // MENU125: [파일] 칸은 사진 화면도 맡는다(옛 [사진] 칸은 [파일] 안).
  for (const view of ['files', 'library', 'photos']) assert.equal(barItemForView(defaultLayout(), view), 'files', view);
  const d = oldLayout();
  assert.equal(barItemForView(d, 'tasks'), 'calendar'); assert.equal(barItemForView(d, 'library'), null, '[파일]은 이 저장값에서 위 메뉴'); assert.equal(barItemForView(moveItem(d, 'note', 'rest', 0).layout, 'basket', true), null);
  // MENU125: [노트] 칸은 노트 화면에 더해 읽을 거리·추천·저장한 글·아스날 화면을 맡는다(옛 [읽기] 칸은 [노트] 안).
  for (const view of ['outside', 'recs', 'reading', 'arsenal', 'review']) assert.equal(barItemForView(d, view), 'note', view);
  assert.equal(barItemForView(moveItem(d, 'note', 'rest', 0).layout, 'reading'), null, '[노트]가 하단바에 없으면 읽기 화면도 [메뉴] 칸이 지금 화면');
  // NAV-조직사업합침: [조직·사업] 칸은 큰 탭 세 화면(조직 관리·사업 관리·주간 보고)과 사업영역 관리(projects, 사업 관리 위 창)를 맡는다.
  for (const view of ['team', 'meetings', 'projects', 'weekly']) assert.equal(barItemForView(d, view), 'team', view);
  assert.equal(barItemForView(d, 'home'), 'home', '홈([하루])은 홈 칸');
  assert.equal(barItemForView(d, 'calls'), null, '통화·텔레그램은 메뉴 칸이 없다(내 프로필 줄)');
  const l = moveItem(moveItem(d, 'team', 'rest', 0).layout, 'note', 'bar', 1).layout;
  assert.equal(barItemForView(l, 'basket', true), 'note');
  for (const view of ['team', 'meetings', 'projects', 'weekly']) {
    assert.equal(barItemForView(l, view), null, view);
    assert.ok(menuSheetViews(l).includes(view), `[조직·사업]을 [메뉴] 쪽으로 빼면 ${view}도 [메뉴] 칸 화면`);
  }
  assert.ok(menuSheetViews(l).includes('library') && menuSheetViews(l).includes('files'));
  assert.ok(!menuSheetViews(d).includes('meetings') && !menuSheetViews(d).includes('weekly'));
});

test('저장 값: 바꾸면 {bar, rest(위 메뉴, 표시, 아래 칸)}, 기본으로 돌아오면 null', () => {
  const l = moveItem(defaultLayout(), 'team', 'tail', 0).layout;
  assert.deepEqual(layoutToPrefs(l), {bar: l.bar, rest: [...l.rest, TAIL_MARK, ...l.tail]});
  assert.deepEqual(Object.keys(layoutToPrefs(l)).sort(), ['bar', 'rest'], 'DB 검사가 받는 칸 이름만(새 칸 없음)');
  assert.ok(validValue('menu_layout', layoutToPrefs(l)), '서버 저장 모양 검사를 통과');
  assert.equal(layoutToPrefs(defaultLayout()), null);
  assert.deepEqual(DEFAULT_BAR.length + DEFAULT_REST.length + DEFAULT_TAIL.length, ITEMS.length);
});

test('MULTI-하단바기본노트: 기본값이 바뀌어도 저장값이 있는 사람(11/13까지의 기본 모양 그대로 저장한 사람 포함)은 그대로', () => {
  const saved = oldLayout();
  assert.deepEqual(saved.bar, SAVED_OLD.bar);
  assert.equal(isDefaultLayout(SAVED_OLD), false, '옛 기본 모양 저장값은 이제 처음 구성이 아니다');
  assert.deepEqual(layoutToPrefs(saved), {bar: SAVED_OLD.bar, rest: SAVED_OLD.rest}, '다시 저장해도 같은 구성(처음대로 지워지지 않음)');
  assert.deepEqual(normalizeLayout(null).bar, ['home', 'note', 'calendar', 'life', 'files'], '저장값 없음 = 새 기본');
  // S68-37: 11/13~11/22 기본 모양(홈·노트·일정·조직·사업)을 저장해 둔 사람도 그대로 — 새 기본으로 바뀌지 않고 다시 저장해도 같은 값.
  // NAV-조직사업합침: 그 하단바의 조직·사업 두 칸은 [조직·사업] 한 칸(먼저 나온 조직 자리)이 되고, 하단바 한 칸이 빈다(새 기본으로 바뀌지 않음).
  // NAV-파일·읽기합침: 위 메뉴의 옛 저장한 글·자료실·파일·읽을 거리 칸은 먼저 나온 자리의 [읽기]·[파일], 아래 칸의 통화·텔레그램은 빠지고 아스날은 [읽기]가 이미 있어 빠진다.
  const prev = {bar: ['home', 'note', 'calendar', 'team', 'meetings'], rest: ['basket', 'reading', 'library', 'files', 'brief', 'photos', 'outside', TAIL_MARK, 'calls', 'telegram', 'arsenal']};
  // NAV-파일안브리핑: 옛 [브리핑 룸] 칸은 [파일]이 이미 앞에 있어 빠진다.
  // NAV-잊지말기메뉴뺌: 위 메뉴 맨 앞의 옛 잊지 말기 칸은 빠진다.
  // MENU125: 옛 읽기·저장한 글·읽을 거리 자리는 [노트](하단바에 이미 있어 빠짐), 옛 사진은 [파일] 안이라 [파일] 한 칸.
  const merged = {bar: ['home', 'note', 'calendar', 'team'], rest: ['files', 'life', TAIL_MARK]};
  assert.deepEqual(normalizeLayout(prev).bar, merged.bar); assert.equal(isDefaultLayout(prev), false); assert.deepEqual(layoutToPrefs(prev), merged, 'LIFE-L1: 새 [생활]은 위 메뉴 끝에 붙음');
});

test('끌어 놓을 자리: 가운데 위치 목록과 y로 몇 번째 앞인지', () => {
  assert.equal(dropIndex([], 5), 0);
  assert.equal(dropIndex([10, 30, 50], 0), 0); assert.equal(dropIndex([10, 30, 50], 20), 1); assert.equal(dropIndex([10, 30, 50], 99), 3);
});

test('FILES-클라우드탐색기 ④ → NAV-파일·읽기합침: 옛 [자료실] 칸은 [파일] 칸으로, 둘 다 있으면 먼저 나온 자리 하나', () => {
  const saved = normalizeLayout({bar: ['home', 'basket', 'calendar', 'meetings', 'team'], rest: ['note', 'library', 'hwp', 'ledger', 'photos', 'outside', 'news', TAIL_MARK, 'calls', 'telegram', 'arsenal']});
  assert.deepEqual(saved.bar, ['home', 'note', 'calendar', 'team'], 'NAV-잊지말기홈맨아래: 하단바의 옛 잊지 말기 자리에 다른 기본 칸([노트])');
  assert.deepEqual(saved.rest, ['files', 'life'], '자료실 자리에 [파일](사진·자료 요약은 그 안), 읽을 거리 자리의 [노트]는 하단바에 이미 있어 빠진다');
  assert.deepEqual(saved.tail, [], '통화·텔레그램은 빠지고 아스날은 [노트] 안이라 빠진다');
  const moved = normalizeLayout({bar: ['home', 'library', 'calendar', 'meetings'], rest: ['note', 'basket', 'files', 'hwp', TAIL_MARK, 'calls', 'telegram', 'arsenal']});
  assert.deepEqual(moved.bar, ['home', 'files', 'calendar', 'team'], '하단바 자료실 자리에 [파일](위 메뉴의 파일 칸은 빠짐)');
  assert.ok(!moved.rest.includes('files'));
  assert.deepEqual(moved.rest, ['note', 'life'], '위 메뉴의 [노트]가 먼저라 아래 칸 아스날 자리의 [노트]는 빠진다(먼저 나온 자리)'); assert.deepEqual(moved.tail, []);
  assert.deepEqual(flat(moved), ALL());
});

test('OUTSIDE-글상세·관심환류 ③ → MENU125: 옛 메뉴 id news·outside·reading·arsenal·read는 [노트](note) 칸으로 읽는다(읽기는 노트 안)', () => {
  for (const id of ['news', 'outside', 'reading', 'arsenal', 'library', 'calls', 'telegram', 'read', 'photos']) assert.equal(ITEMS.some(i => i.id === id), false, `${id} 칸은 없다`);
  const once = (l, id) => assert.equal(flat(l).filter(x => x === id).length, 1, `${id} 한 칸`);
  // 뉴스만 하단바에 두었던 사람: 그 자리에 [노트]가 선다(위 메뉴에서 다시 나오지 않음). 옛 잊지 말기 자리에는 하단바에 없는 첫 기본 칸.
  const onlyNews = normalizeLayout({bar: ['home', 'basket', 'news', 'team'], rest: ['note', 'library', 'reading', 'photos', TAIL_MARK, 'calls', 'telegram', 'arsenal']});
  assert.deepEqual(onlyNews.bar, ['home', 'calendar', 'note', 'team']); once(onlyNews, 'note'); assert.deepEqual(flat(onlyNews), ALL());
  // 여럿 있던 사람: 먼저 나온 자리 하나만.
  const both = normalizeLayout({bar: ['home', 'basket', 'calendar', 'meetings'], rest: ['note', 'news', 'library', 'outside', 'reading', TAIL_MARK, 'calls', 'telegram', 'arsenal']});
  once(both, 'note'); assert.deepEqual(both.rest, ['files', 'life']); assert.deepEqual(flat(both), ALL());
  // 아래 칸에 둔 옛 칸: 하단바에 [노트]가 이미 있으면 먼저 나온 하단바 자리.
  const tail = normalizeLayout({bar: ['home', 'basket', 'calendar', 'meetings', 'team'], rest: ['note', 'library', TAIL_MARK, 'news', 'calls']});
  assert.deepEqual(tail.tail, []); once(tail, 'note');
  // 읽기가 아래 칸에만 있던 사람: 그 자리에 [노트](위 메뉴에서 빠진다).
  const tailOnly = normalizeLayout({bar: ['home', 'calendar'], rest: ['library', TAIL_MARK, 'read']});
  assert.deepEqual(tailOnly.tail, ['note']); assert.ok(!tailOnly.rest.includes('note')); assert.deepEqual(flat(tailOnly), ALL());
  // 다시 저장하면 옛 이름 없음.
  const saved = layoutToPrefs(onlyNews);
  for (const old of ['read', 'news', 'outside', 'reading', 'arsenal', 'photos']) assert.ok(![...saved.bar, ...saved.rest].includes(old), old);
  assert.ok(validValue('menu_layout', saved)); assert.deepEqual(normalizeLayout(saved), onlyNews);
});

test('NAV-파일·읽기합침: 통화·텔레그램 칸은 메뉴 구성에서 빠진다(하단바 포함 — 뒤 칸이 당겨 채움), 다시 저장하면 옛 이름 없음', () => {
  const bar = normalizeLayout({bar: ['home', 'calls', 'note', 'telegram', 'calendar'], rest: ['basket', TAIL_MARK, 'arsenal']});
  assert.deepEqual(bar.bar, ['home', 'note', 'calendar'], '하단바에서 통화·텔레그램이 빠지고 뒤 칸이 한 자리씩 당긴다');
  assert.ok(!flat(bar).includes('calls') && !flat(bar).includes('telegram'));
  assert.deepEqual(flat(bar), ALL());
  const hidden = normalizeLayout({bar: ['home', 'note'], rest: ['basket', TAIL_MARK, HIDDEN_MARK, 'calls', 'telegram', 'library']});
  assert.deepEqual(hidden.hidden, ['files'], '숨긴 칸도 같은 규칙');
  const saved = layoutToPrefs(bar);
  for (const old of ['calls', 'telegram', 'library', 'reading', 'outside', 'arsenal']) assert.ok(![...saved.bar, ...saved.rest].includes(old), old);
  assert.ok(validValue('menu_layout', saved)); assert.deepEqual(normalizeLayout(saved), bar);
  for (const old of ['calls', 'telegram', 'library', 'arsenal']) assert.equal(moveItem(defaultLayout(), old, 'rest', 0).reason, 'unknown', `옛 이름 ${old}으로는 옮기지 않는다`);
});

// MENU-숨김(2026-11-03): 메뉴를 숨겨 두기. 숨긴 메뉴는 모델의 네 번째 목록이고, 저장은 rest 안 'hidden' 표시 뒤(DB 검사 변경 없음).

test('MENU-숨김: 숨기기·꺼내기, 홈은 못 숨김, 어느 칸에서든 숨길 수 있다', () => {
  assert.equal(ITEMS.some(i => i.id === HIDDEN_MARK), false, '숨김 표시는 메뉴 이름과 겹치지 않는다');
  assert.deepEqual(defaultLayout().hidden, []);
  assert.equal(hideItem(defaultLayout(), 'home').reason, 'fixed');
  let l = hideItem(oldLayout(), 'files').layout;
  l = hideItem(l, 'note').layout;
  l = hideItem(l, 'team').layout; // 하단바 칸 메뉴도 숨길 수 있다(하단바가 한 칸 줄어듦)
  l = hideItem(l, 'life').layout; // 아래 칸 메뉴도
  assert.deepEqual(l.hidden, ['files', 'note', 'team', 'life']);
  assert.ok(!l.rest.includes('files') && !l.bar.includes('team') && !l.tail.includes('life'));
  assert.deepEqual(flat(l), ALL(), '숨겨도 모든 항목이 정확히 한 번');
  const shown = showItem(l, 'files').layout;
  assert.deepEqual(shown.hidden, ['note', 'team', 'life']); assert.equal(shown.rest.at(-1), 'files', '꺼내면 위 메뉴 맨 끝');
  assert.equal(moveItem(l, 'note', 'hidden', 0).layout.hidden[0], 'note', '숨긴 칸 안에서 순서도 바꾼다');
});

test('MENU-숨김: 저장 모양 {bar, rest[... bottom, ... hidden, ...]}로 왕복하고 서버 검사(validValue)를 통과', () => {
  const l = hideItem(hideItem(defaultLayout(), 'team').layout, 'life').layout;
  const prefs = layoutToPrefs(l);
  assert.deepEqual(Object.keys(prefs).sort(), ['bar', 'rest'], 'DB 검사가 받는 칸 이름만(새 칸 없음)');
  assert.deepEqual(prefs.rest.slice(-3), [HIDDEN_MARK, 'team', 'life']);
  assert.ok(prefs.rest.includes(TAIL_MARK) && prefs.rest.indexOf(TAIL_MARK) < prefs.rest.indexOf(HIDDEN_MARK));
  assert.ok(validValue('menu_layout', prefs));
  assert.deepEqual(normalizeLayout(prefs), l);
  assert.equal(layoutToPrefs(normalizeLayout(layoutToPrefs(l))).rest.filter(x => x === HIDDEN_MARK).length, 1);
  // 숨긴 메뉴가 없으면 표시도 저장하지 않는다.
  const moved = moveItem(defaultLayout(), 'team', 'tail', 0).layout;
  assert.ok(!layoutToPrefs(moved).rest.includes(HIDDEN_MARK));
  // 모든 메뉴를 숨겨도 rest 24개 안(검사 한도).
  let all = defaultLayout();
  for (const item of ITEMS) { const r = hideItem(all, item.id); if (r.ok) all = r.layout; }
  assert.ok(validValue('menu_layout', layoutToPrefs(all)));
  assert.equal(all.hidden.length, ITEMS.length - 1);
});

test('MENU-숨김: 이상한 저장값·옛 저장값·표시를 모르는 옛 화면', () => {
  // 홈·모르는 이름·다른 칸과 겹친 이름은 숨김에서 버린다(앞 칸이 이긴다).
  const n = normalizeLayout({bar: ['home', 'basket'], rest: ['note', TAIL_MARK, 'life', HIDDEN_MARK, 'home', 'zzz', 'team', 'note', 'life']});
  assert.deepEqual(n.hidden, ['team']);
  assert.deepEqual(flat(n), ALL());
  // 표시만 있고 비어 있어도 올바른 구성.
  assert.deepEqual(normalizeLayout({bar: [], rest: [HIDDEN_MARK]}), defaultLayout());
  // 숨김 표시가 없는 옛 저장값은 숨김 없음.
  assert.deepEqual(normalizeLayout({bar: ['home', 'basket'], rest: ['note', TAIL_MARK, 'life']}).hidden, []);
  // 숨긴 메뉴는 새 항목 자리 채우기에서도 빠진 것으로 세지 않는다(숨김 유지).
  const h = normalizeLayout({bar: ['home', 'basket', 'calendar', 'meetings', 'team'], rest: ['note', 'library', 'files', 'outside', TAIL_MARK, 'calls', 'telegram', 'arsenal', HIDDEN_MARK, 'life', 'reading']});
  assert.deepEqual(h.hidden, ['life']); assert.ok(!h.rest.includes('life'));
  assert.ok(h.rest.includes('note') || h.bar.includes('note'), '보이는 옛 읽을 거리 자리가 이기고 숨긴 옛 저장한 글은 버린다');
  assert.deepEqual(flat(h), ALL());
  // 표시를 모르는 옛 화면의 읽기: 'hidden' 이름은 메뉴 이름이 아니라 버리고, 숨긴 메뉴는 아래 칸 뒤에 이어져 그대로 보인다(깨지지 않음).
  const legacyRead = normalizeLayout({bar: ['home', 'basket', 'calendar', 'meetings', 'team'], rest: ['note', TAIL_MARK, 'calls', 'life', 'reading']});
  assert.deepEqual(legacyRead.tail, ['life'], '아래 칸 옛 저장한 글 자리의 [노트]는 위 메뉴에 이미 있어 빠진다');
});

test('MENU-숨김: PC 왼쪽 메뉴는 위 줄·맨 아래 묶음에서 숨긴 메뉴가 빠지고 어디에도 나오지 않는다(접힌 줄 없음)', () => {
  const l = hideItem(hideItem(defaultLayout(), 'team').layout, 'life').layout;
  const s = pcSplit(l);
  assert.equal('hidden' in s, false, 'pcSplit은 숨긴 묶음을 돌려주지 않는다');
  assert.ok(!s.main.includes('team') && !s.main.includes('life') && !s.tail.includes('team'));
  assert.deepEqual([...s.main, ...s.tail, ...l.hidden].sort(), ALL());
  assert.ok(menuSheetViews(l).includes('team'), '숨긴 메뉴 화면도 [메뉴] 칸이 지금 화면(하단바 칸 아님)');
});

// MENU-왼쪽메뉴바로끌기: PC 왼쪽 메뉴에서 끌어 놓은 자리(앞·뒤 이웃) → 어느 칸 몇 번째인지. 저장은 메뉴 편집 창과 같은 moveItem 한 길이다.
const applyPc = (layout, id, slot) => { const to = pcMoveFor(layout, id, slot); return moveItem(layout, id, to.to, to.index); };
const pcMain = l => pcSplit(l).main.filter(x => x !== 'home');
// 처음 모양이 아닌 구성(PC 위 줄이 '하단바 칸 메뉴가 위, 위 메뉴가 그 아래'로 보이는 상태): [사진]을 위 메뉴 맨 앞으로 옮겨 둔 것.
const changed = () => moveItem(oldLayout(), 'life', 'rest', 0).layout; // MENU125: [생활]을 위 메뉴 맨 앞으로(하단바는 한 칸 비어 있다)
test('MENU-왼쪽메뉴바로끌기: 위 메뉴 줄을 같은 칸 안에서 끌면 그 칸 순서만 바뀐다', () => {
  const l = changed(), base = pcMain(l);
  assert.deepEqual(base, ['note', 'calendar', 'team', 'life', 'files']);
  // [파일]을 [생활] 앞으로: 위 메뉴 안에서만 움직인다(하단바 그대로).
  const r = applyPc(l, 'files', {part: 'main', index: base.filter(x => x !== 'files').indexOf('life')});
  assert.ok(r.ok && r.changed);
  assert.deepEqual(r.layout.bar, l.bar);
  assert.deepEqual(r.layout.rest, ['files', 'life']);
  // 하단바 칸 안에서도(홈 아래 첫 줄 앞 = 하단바 칸 맨 앞 자리, 홈은 그대로 맨 앞).
  const b = applyPc(l, 'team', {part: 'main', index: 0});
  assert.deepEqual(b.layout.bar, ['home', 'team', 'note', 'calendar']);
});
test('MENU-왼쪽메뉴바로끌기: 하단바 칸 끝과 위 메뉴 첫 줄 사이는 끌던 줄이 있던 칸에 남고, 칸 사이 깊이 들어갈 때만 칸이 바뀐다', () => {
  const l = changed(), main = pcMain(l); // 앞 4개 하단바(홈 뺀 것), 뒤는 위 메뉴
  // 위 메뉴 첫 줄이던 [생활]을 하단바 끝(팀) 바로 아래로 끌면 그대로 위 메뉴 맨 앞.
  const seq = main.filter(x => x !== 'life');
  const toBoundary = applyPc(l, 'life', {part: 'main', index: seq.indexOf('team') + 1});
  assert.ok(toBoundary.ok); assert.deepEqual(toBoundary.layout.bar, l.bar); assert.equal(toBoundary.changed, false);
  // 하단바 칸이던 [팀]을 같은 경계로 끌면 하단바 칸에 남는다(맨 뒤).
  const stay = applyPc(l, 'team', {part: 'main', index: main.filter(x => x !== 'team').indexOf('life')});
  assert.deepEqual(stay.layout.bar, l.bar); assert.equal(stay.changed, false);
  // 하단바 칸 메뉴들 사이로 끌면 하단바 칸이 되는데, 하단바가 가득 차 있으면 'full'로 거절한다(칸 수 제한 그대로).
  const d = defaultLayout(), dSeq = pcMain(d).filter(x => x !== 'team');
  const full = applyPc(d, 'team', {part: 'main', index: dSeq.indexOf('calendar')});
  assert.equal(full.ok, false); assert.equal(full.reason, 'full');
  // 하단바에 자리가 있으면 들어간다.
  const seqRoom = main.filter(x => x !== 'files');
  const into = applyPc(l, 'files', {part: 'main', index: seqRoom.indexOf('team')});
  assert.ok(into.ok); assert.deepEqual(into.layout.bar, ['home', 'note', 'calendar', 'files', 'team']);
});
test('MENU-왼쪽메뉴바로끌기: 위 줄 맨 끝은 위 메뉴 끝이고, 맨 아래 묶음으로·묶음에서 끌어 옮긴다', () => {
  const l = defaultLayout();
  const seq = pcMain(l).filter(x => x !== 'files');
  const end = applyPc(l, 'files', {part: 'main', index: seq.length});
  assert.deepEqual(end.layout.rest.at(-1), 'files'); assert.deepEqual(end.layout.bar, ['home', 'note', 'calendar', 'life'], '하단바 칸이던 줄을 맨 끝에 놓으면 위 메뉴 끝으로 나온다');
  const toTail = applyPc(l, 'team', {part: 'tail', index: 1});
  assert.deepEqual(toTail.layout.tail, ['team']);
  assert.ok(!toTail.layout.rest.includes('team'));
  // 맨 아래 묶음에서 위 줄로: 끌어 놓은 자리 앞·뒤 이웃이 위 메뉴면 위 메뉴로 들어간다(하단바로 새지 않는다).
  const old = oldLayout();
  const up = applyPc(old, 'life', {part: 'main', index: pcMain(old).indexOf('files')});
  assert.ok(up.ok && up.layout.bar.length === old.bar.length && !up.layout.bar.includes('life'));
  assert.ok(up.layout.rest.includes('life') && !up.layout.tail.includes('life'));
  // 맨 아래 묶음이 비었어도 그 묶음 맨 앞 자리로 들어간다.
  const first = applyPc(l, 'team', {part: 'tail', index: 0});
  assert.deepEqual(first.layout.tail, ['team']);
});
test('MENU-왼쪽메뉴바로끌기: 홈은 위 줄에 없고 옮길 수 없다. 이상한 자리 값도 칸 안으로 맞춘다', () => {
  const l = defaultLayout();
  assert.equal(applyPc(l, 'home', {part: 'main', index: 3}).reason, 'fixed');
  const wild = pcMoveFor(l, 'team', {part: 'main', index: 999});
  assert.ok(moveItem(l, 'team', wild.to, wild.index).ok);
  assert.deepEqual(pcMoveFor(l, 'team', {part: 'tail', index: -5}), {to: 'tail', index: 0});
  assert.deepEqual(pcMoveFor(l, 'team', {part: 'main', index: NaN}).to, 'rest');
});
test('MENU-왼쪽메뉴바로끌기: 끌어 옮긴 결과는 항상 올바른 구성(모든 항목이 정확히 한 번)이다', () => {
  for (const base of [defaultLayout(), changed()]) {
    for (const id of ITEMS.map(i => i.id).filter(x => x !== 'home')) {
      for (const part of ['main', 'tail']) {
        for (let index = 0; index <= 14; index += 2) {
          const r = applyPc(base, id, {part, index});
          const next = r.ok ? r.layout : base;
          assert.deepEqual(flat(next), ALL(), `${id} ${part} ${index}`);
          assert.deepEqual(normalizeLayout(next), next);
          if (r.ok && part === 'tail') assert.equal(pcSplit(next).tail.indexOf(id), Math.min(index, pcSplit(base).tail.filter(x => x !== id).length));
        }
      }
    }
  }
});

test('MENU-왼쪽메뉴바로끌기: 두 칸 격자(폰 [메뉴] 창)의 놓을 자리는 가까운 칸의 앞·뒤로 정한다', () => {
  // 한 줄 150 높이 40, 두 칸(왼쪽 0~100, 오른쪽 110~210), 줄 사이 8: 노트|자료실 / 파일|HWP / 공유 하나.
  const cell = (col, row) => ({left: col * 110, right: col * 110 + 100, top: row * 48, bottom: row * 48 + 40});
  const rects = [cell(0, 0), cell(1, 0), cell(0, 1), cell(1, 1), cell(0, 2)];
  assert.equal(dropIndexGrid([], 5, 5), 0);
  assert.equal(dropIndexGrid(rects, 10, 20), 0, '첫 칸 왼쪽 반 = 그 칸 앞');
  assert.equal(dropIndexGrid(rects, 90, 20), 1, '첫 칸 오른쪽 반 = 그 칸 다음(둘째 칸 앞)');
  assert.equal(dropIndexGrid(rects, 120, 20), 1, '둘째 칸 왼쪽 반 = 둘째 칸 앞');
  assert.equal(dropIndexGrid(rects, 200, 20), 2, '둘째 칸 오른쪽 반 = 다음 줄 첫 칸 앞');
  assert.equal(dropIndexGrid(rects, 120, 70), 3, '둘째 줄 오른쪽 칸 왼쪽 반');
  assert.equal(dropIndexGrid(rects, 190, 120), 5, '마지막 줄 빈 오른쪽 자리 = 맨 끝');
  assert.equal(dropIndexGrid(rects, 40, 500), 5, '모든 칸 아래 = 맨 끝');
  assert.equal(dropIndexGrid(rects, 40, -30), 0, '모든 칸 위 = 맨 앞');
  // 한 칸짜리 세로 목록이면 세로 가운데 기준(dropIndex와 같은 결과).
  const col = [0, 1, 2, 3].map(r => ({left: 0, right: 300, top: r * 44, bottom: r * 44 + 40}));
  for (const y of [-5, 10, 30, 50, 70, 100, 140, 200]) assert.equal(dropIndexGrid(col, 150, y), dropIndex(col.map(r => (r.top + r.bottom) / 2), y), `y=${y}`);
});

// MULTI-처음쓰는사람 ④(docs/design/new-user-start.md 2-1): 원장은 모든 계정 메뉴에서 빠지고, 운영자 기능 메뉴는 서버 기능 답에 따라 목록에서 뺀다.
test('MULTI-처음쓰는사람 ④: 원장은 메뉴 목록에 없고, 저장된 순서의 ledger는 버린다', () => {
  assert.equal(ITEMS.some(i => i.id === 'ledger'), false);
  const saved = normalizeLayout({bar: ['home', 'basket', 'calendar', 'meetings', 'team'], rest: ['note', 'ledger', 'files', TAIL_MARK, 'photos', HIDDEN_MARK, 'ledger']});
  assert.ok(![...saved.bar, ...saved.rest, ...saved.tail, ...saved.hidden].includes('ledger'));
  assert.deepEqual(saved.bar, ['home', 'note', 'calendar', 'team']); assert.equal(saved.rest[0], 'files');
});
test('MULTI-처음쓰는사람 ④ → MENU125: withFeatures — [노트] 안 읽기 운영자 줄(읽을 거리·아스날)·[생활] 칸·[주간 보고] 줄은 서버 답으로 뺀다', () => {
  const d = defaultLayout();
  // OPS-생활주간운영자만(요청 4882번): 운영자 기능 키가 붙은 메뉴 칸은 [생활](life) 하나뿐이다.
  assert.deepEqual(ITEMS.filter(i => i.feature).map(i => [i.id, i.feature]), [['life', 'life']]);
  const before = withFeatures(d, null);
  assert.deepEqual(before.off, []); assert.deepEqual(before.rest, d.rest); assert.deepEqual(before.tail, d.tail);
  assert.deepEqual(before.subs, {note: ['basket', 'outside', 'recs', 'reading', 'arsenal', 'review'], files: ['library', 'files', 'photos'], calendar: ['calendar', 'tasks'], life: ['habits', 'wardrobe', 'plants', 'diary', 'mind', 'occasions', 'study'], team: ['team', 'meetings', 'weekly']}, '답 전(null)에는 빼지 않는다');
  assert.deepEqual(before.views, {note: null, files: 'library', calendar: 'calendar', life: 'habits', team: 'team'}); assert.equal(before.trimmed, false);
  const none = withFeatures(d, []);
  assert.deepEqual(none.off, ['life'], 'OPS-생활주간운영자만: 키 없는 새 계정은 [생활] 칸이 목록에서 빠진다');
  assert.deepEqual({bar: none.bar, rest: none.rest, tail: none.tail, hidden: none.hidden}, {...d, bar: d.bar.filter(id => id !== 'life')}, '[생활]만 빠지고 다른 칸은 같다');
  assert.deepEqual(none.subs, {note: ['basket', 'reading'], files: ['library'], calendar: ['calendar', 'tasks', 'diary'], life: [], team: ['team', 'meetings']}, 'V93-FT1 보강: [파일] 하위 줄은 드라이브·업무 자료 둘 · OPS-생활주간운영자만: [주간 보고] 줄은 weekly_report 키가 있을 때만');
  assert.deepEqual(none.views, {note: null, files: 'library', calendar: 'calendar', life: 'habits', team: 'team'}, '[노트]는 화면 이름이 없는 칸(노트 화면) — 누르면 노트가 열린다');
  assert.equal(none.trimmed, true);
  // MIND-TAB: [휴식] 줄은 전체 기능 키(full_app)가 있는 작업공간에만 — [생활]만 있는 작업공간에서는 목록에서 빠진다(숨김이 아니라 빼기).
  assert.deepEqual(withFeatures(d, ['life']).subs.life, ['habits', 'wardrobe', 'plants', 'diary']);
  assert.deepEqual(withFeatures(d, ['life', 'full_app']).subs.life, ['habits', 'wardrobe', 'plants', 'diary', 'mind', 'occasions', 'study']);
  assert.deepEqual(withFeatures(d, ['full_app']).off, ['life'], '[생활] 칸이 없으면 그 안의 [휴식]도 메뉴에 없다');
  // OCCASIONS: [경조사] 줄은 전체 기능 키(full_app)가 있는 작업공간에만 — [생활]만 있는 작업공간에서는 목록에서 빠진다(숨김이 아니라 빼기).
  assert.deepEqual(withFeatures(d, ['life']).subs.life, ['habits', 'wardrobe', 'plants', 'diary']);
  assert.deepEqual(withFeatures(d, ['life', 'full_app']).subs.life, ['habits', 'wardrobe', 'plants', 'diary', 'mind', 'occasions', 'study']);
  assert.deepEqual(withFeatures(d, ['full_app']).off, ['life'], '[생활] 칸이 없으면 그 안의 [경조사]도 메뉴에 없다');
  const op = withFeatures(d, ['calls', 'telegram', 'files', 'gdrive_photos', 'arsenal', 'outside', 'family', 'life', 'weekly_report', 'full_app']);
  // [생활] 하위 줄 [공부]·[휴식]·[경조사]는 전체 기능 키(full_app)가 있을 때만(숨김이 아니라 빼기).
  assert.deepEqual(op.subs.life, ['habits', 'wardrobe', 'plants', 'diary', 'mind', 'occasions', 'study']);
  const lifeOnly = withFeatures(d, ['life']);
  assert.deepEqual(lifeOnly.subs.life, ['habits', 'wardrobe', 'plants', 'diary']); assert.equal(lifeOnly.trimmed, true);
  assert.deepEqual(withFeatures(d, ['full_app']).off, ['life'], '전체 기능 키만으로 [생활] 칸이 생기지 않는다');
  assert.deepEqual(op.off, []); assert.deepEqual({bar: op.bar, rest: op.rest, tail: op.tail, hidden: op.hidden}, d);
  assert.deepEqual(op.views, {note: null, files: 'library', calendar: 'calendar', life: 'habits', team: 'team'}); assert.equal(op.trimmed, false);
  // 일부만(예: 아스날 키만 있는 계정): 아스날 줄만 남고 읽기 줄은 저장한 글이 먼저.
  assert.deepEqual(withFeatures(d, ['arsenal']).subs.note, ['basket', 'reading', 'arsenal']);
  assert.equal(withFeatures(d, ['arsenal']).views.note, null);
});
test('NAV-파일·읽기합침: 하위 줄·누르면 여는 화면·내 프로필 줄의 뜻은 메뉴 모델 한 곳', () => {
  // V93-FT1 보강(2026-12-09 사용자 결정 "'파일'은 '드라이브'로 바꿔서 넣어 / 파일 / * 드라이브 / * 업무자료"): 하위 줄은 [드라이브|업무 자료], 큰 메뉴 이름은 '파일' 그대로.
  assert.deepEqual(subsOf('files').map(s => [s.view, s.label, s.feature || '']), [['library', '업무 자료', ''], ['files', '드라이브', 'full_app'], ['photos', '사진', 'full_app']], 'V93-FT1: [자료 요약] 줄 없음 · MENU125: [사진]은 [파일] 안');
  // 이용자 기능 줄이기(#5071): 드라이브·사진 줄은 전체 기능(full_app)만. 통화 작업공간은 full_app 줄이 아직 없어도 전체 기능이다(DB보다 화면이 먼저 나가도 안전).
  assert.deepEqual(subsOf('files', []).map(s => s.view), ['library']);
  assert.deepEqual(navRowsOf('files', []).map(r => r.view), ['library']); assert.equal(viewOf('files', []), 'library');
  for (const keys of [['full_app'], ['calls'], ['calls', 'full_app']]) assert.deepEqual(subsOf('files', keys).map(s => s.view), ['library', 'files', 'photos'], keys.join());
  assert.deepEqual(subsOf('files', ['ai_no_cap', 'ai_on', 'outside']).map(s => s.view), ['library'], 'AI 키는 전체 기능이 아니다');
  // 이용자가 메뉴를 고쳐 둔 저장값(옛 [사진]·[자료실] 칸 포함)이 있어도 [파일] 한 칸으로 남고 업무 자료를 연다.
  const mine = withFeatures({bar: ['home', 'photos', 'note'], rest: ['library', 'calendar', 'bottom', 'team', 'hidden', 'files']}, []);
  assert.deepEqual([...mine.bar, ...mine.rest, ...mine.tail, ...mine.hidden].filter(id => id === 'files'), ['files']); assert.equal(mine.views.files, 'library'); assert.deepEqual(mine.subs.files, ['library']);
  const filesItem = ITEMS.find(i => i.id === 'files');
  assert.equal(filesItem.label, '파일', '큰 메뉴 이름은 그대로'); assert.equal(filesItem.firstSub, true, '칸을 누르면 첫 하위 줄 [업무 자료]');
  assert.equal(iconOfView('files'), filesItem.icon, '[드라이브] 줄 그림 = [파일] 칸 그림');
  assert.equal(viewLabel('brief'), ''); assert.equal(iconOfView('brief'), '');
  assert.equal(ITEMS.find(i => i.id === 'files').subDock, 'bottom', 'V93-FT1: 폰 [파일] 하위 탭 줄은 하단바 위'); assert.deepEqual(ITEMS.filter(i => i.subDock).map(i => i.id), ['calendar', 'files', 'life'], '[일정]·[파일]·[생활]은 하단바 위(LIFE-L1), [읽기]는 그대로(칸 맨 위)');
  assert.deepEqual(subsOf('note').map(s => [s.view, s.label, s.feature || '']), [['basket', '노트', ''], ['outside', '읽을 거리', 'outside'], ['recs', '추천', 'outside'], ['reading', '저장한 글', ''], ['arsenal', '아스날', 'arsenal'], ['review', '돌아보기', 'full_app']]);
  assert.deepEqual(subsOf('calendar').map(s => s.label), ['달력', '할 일'], 'LIFE-일기: [일정] 하위 줄도 이 표에서');
  // MENU125b(2026-12-17 03:27 사용자 결정, 안 A): [노트] 보이는 줄 = 아래 막대와 같은 6줄. 앞 넷은 노트 화면(basket)의 보기, 추천·아스날·돌아보기는 '읽을 거리' 줄이 맡는 화면. READ-추천기본: 그 줄을 누르면 추천.
  assert.deepEqual(navRowsOf('note').map(r => [r.id, r.label, r.view, r.views.join(' '), r.tab]), [['note', '노트', 'basket', 'basket', ''], ['board', '보드', 'basket', 'basket', 'board'], ['calendar', '달력', 'basket', 'basket', 'calendar'], ['marks', '밑줄·댓글', 'basket', 'basket', 'marks'], ['feed', '읽을 거리', 'recs', 'outside recs arsenal review', ''], ['saved', '저장한 글', 'reading', 'reading', '']]);
  assert.deepEqual(navRowsOf('note', []).map(r => r.id), ['note', 'board', 'calendar', 'marks', 'saved'], '운영자 기능이 없으면 읽을 거리 줄 없음');
  assert.deepEqual(navRowsOf('note', ['arsenal']).map(r => [r.id, r.view]), [['note', 'basket'], ['board', 'basket'], ['calendar', 'basket'], ['marks', 'basket'], ['feed', 'arsenal'], ['saved', 'reading']]);
  assert.deepEqual(navRowsOf('files').map(r => [r.id, r.view, r.tab]), [['library', 'library', ''], ['files', 'files', ''], ['photos', 'photos', '']], 'rows가 없는 칸은 하위 화면 하나가 줄 하나');
  assert.equal(navRowsOf('note', ['full_app']).find(r => r.id === 'feed').view, 'review', '돌아보기만 있는 사람도 메뉴에서 갈 수 있다');
  for (const v of ['outside', 'recs', 'arsenal', 'review']) assert.equal(navRowAt('note', v), 'feed', `${v} 화면에서 고른 줄 = 읽을 거리`);
  assert.equal(navRowAt('note', 'reading'), 'saved'); assert.equal(navRowAt('note', 'reading', 'unread'), 'saved');
  assert.equal(navRowAt('note', 'basket'), 'note'); assert.equal(navRowAt('note', 'basket', 'board'), 'board'); assert.equal(navRowAt('note', 'basket', 'calendar'), 'calendar'); assert.equal(navRowAt('note', 'basket', 'marks'), 'marks');
  assert.equal(navRowAt('note', 'files'), null); assert.equal(navRowAt('files', 'library'), 'library');
  assert.equal(viewOf('files'), 'library'); assert.deepEqual(subsOf('files').map(s => s.view), ['library', 'files', 'photos'], 'FILETAB: [업무 자료 | 드라이브 | 사진]'); assert.equal(viewOf('note'), null, '[노트]는 화면 이름이 없는 칸'); assert.equal(viewOf('read'), null, 'MENU125: 옛 [읽기] 칸은 없다'); assert.equal(viewOf('nope'), null);
  assert.equal(viewLabel('photos'), '사진'); assert.equal(iconOfView('photos'), ITEMS.find(i => i.id === 'files').sub.find(x => x.view === 'photos').icon); assert.equal(viewLabel('library'), '업무 자료'); assert.equal(viewLabel('reading'), '저장한 글'); assert.equal(viewLabel('outside'), '읽을 거리');
  assert.equal(viewLabel('calls'), '통화'); assert.equal(viewLabel('telegram'), '텔레그램 요약'); assert.equal(viewLabel('files'), '드라이브');
  assert.ok(iconOfView('calls') && iconOfView('telegram') && iconOfView('library'));
  assert.deepEqual(PROFILE_VIEWS.map(v => [v.view, v.feature]), [['calls', 'calls'], ['blog', 'blog']]);
  assert.deepEqual(profileViews(null), [], '서버 답 전에는 내 프로필 소식 줄이 없다');
  assert.deepEqual(profileViews([]), []);
  assert.deepEqual(profileViews(['telegram']), [], '요청 5420: 텔레그램 지난 요약은 입구 줄이 없다');
  assert.deepEqual(profileViews(['calls', 'telegram', 'outside']).map(v => v.view), ['calls']);
  assert.deepEqual(profileViews(['blog']).map(v => v.view), ['blog'], 'BLOG ③: 블로그 줄은 blog 키가 있을 때만');
  assert.equal(viewLabel('blog'), '블로그');
});

// MULTI-하단바기본노트: 메뉴를 한 번도 바꾸지 않은 사람은 index.html의 처음 모양을 그대로 본다(menu-layout.js·topbar-actions.js가 다시 그리지 않음).
// 그래서 처음 모양(폰 하단바·[메뉴] 창·PC 왼쪽 메뉴)이 기본 구성과 같은 순서인지 여기서 묶어 둔다.
test('MULTI-하단바기본노트: index.html 처음 모양 = 기본 구성(폰 하단바·[메뉴] 창·PC 왼쪽 메뉴)', async () => {
  const {readFile} = await import('node:fs/promises');
  const html = await readFile(new URL('../app/index.html', import.meta.url), 'utf8');
  const idOf = tag => /data-basket-kind-nav="note"/.test(tag) ? 'note' : (tag.match(/data-menu-id="([^"]+)"/) || tag.match(/data-view="([^"]+)"/) || [])[1];
  const ids = (block, re) => [...block.matchAll(re)].map(m => idOf(m[0])).filter(Boolean);
  const tabs = html.match(/<nav class="mobile-tabs"[\s\S]*?<\/nav>/)[0];
  const d = defaultLayout();
  // MENU-폰막대(요청 #4123): 폰 하단바 처음 모양 = 숨긴 메뉴 뺀 모든 메뉴(phoneSplit), [메뉴] 창에는 메뉴 줄이 없다.
  assert.deepEqual(ids(tabs, /<button type="button" data-[^>]*>/g), phoneSplit(withFeatures(d, null)).bar);
  assert.deepEqual(phoneSplit(withFeatures(d, null)).bar, [...d.bar, ...d.rest, ...d.tail]);
  const panel = html.match(/<aside class="mobile-menu-panel"[\s\S]*?<\/aside>/)[0];
  assert.doesNotMatch(panel, /<nav aria-label="더 보기">|mobile-menu-sep|data-kptu-logout/, '[메뉴] 창: 메뉴 줄·선·로그아웃 없음');
  const sheet = '';
  // 처음 모양의 칸이 여는 화면 = 답 전(null) 뜻(viewOf) 그대로.
  for (const m of tabs.matchAll(/<button type="button" ([^>]*)>/g)) {
    const id = idOf(m[0]); if (id === 'note') continue;
    assert.equal((m[1].match(/data-view="([^"]+)"/) || [])[1], viewOf(id), id);
  }
  const side = html.match(/<nav id="appNav"[\s\S]*?<\/nav>/)[0];
  // S69-71: '쓰는 법'은 왼쪽 메뉴에 없다(계정 메뉴 '앱 정보' 아래).
  assert.doesNotMatch(side, /nav-help|data-view="help"/);
  const [main, feed] = side.split('sidebar-spacer');
  assert.deepEqual(ids(main, /<a class="nav-btn[^"]*"[^>]*>/g), pcSplit(d).main);
  assert.deepEqual(ids(feed, /<a class="nav-btn[^"]*"[^>]*>/g), pcSplit(d).tail);
  // PC 하위 줄: [파일] 아래 드라이브(머리와 같은 화면이라 data-goto)·업무 자료. RLN1(2026-12-10 사용자 결정, 요청 4014): [읽기] 아래는 아래 막대와 같은
  // [읽을 거리 · 저장한 글 · 밑줄 · 메모](메뉴 표 navRowsOf 한 곳) — 추천·아스날 줄 없음. 처음 모양의 열쇠(data-nav-key)가 그리는 곳(topbar-actions.js)과 같아 다시 그리지 않는다.
  const subRows = id => [...side.match(new RegExp(`data-nav-sub="${id}">([\\s\\S]*?)</div>`))[1].matchAll(/<a class="nav-sub-btn" data-nav-key="([^"]+)"[^>]*>([^<]+)</g)].map(m => [m[1], m[2]]);
  for (const id of ['files', 'note', 'calendar', 'life']) assert.deepEqual(subRows(id), navRowsOf(id).map(r => [navRowKey(r, viewOf(id)), r.label]), id);
  assert.deepEqual(subRows('files').map(r => r[1]), ['업무 자료', '드라이브', '사진']); // MENU125: [사진]은 [파일] 안 하위 줄 셋째 — // FILETAB 순서 바꿈 · V93-FT1: [자료 요약] 줄 없음 · 보강: [드라이브] 줄
  assert.deepEqual(subRows('note').map(r => r[1]), ['노트', '보드', '달력', '밑줄·댓글', '읽을 거리', '저장한 글'], 'MENU125b: [노트] 안 6칸');
  assert.doesNotMatch(tabs + side.replace(/<div class="nav-sub"[\s\S]*?<\/div>/g, '').replace(/<!--[\s\S]*?-->/g, ''), /data-menu-id="read"|data-view="photos"|>읽기<|>사진</, 'MENU125: [읽기]·[사진]은 메뉴 칸이 아니다(하단바·왼쪽 메뉴 6칸, 사진은 [파일] 하위 줄)');
  assert.match(side, /data-goto="library"[^>]*>업무 자료</, '[업무 자료]는 머리와 같은 화면(data-goto)');
  assert.doesNotMatch(side + tabs + sheet, />자료 요약</, 'V93-FT1: 메뉴 어디에도 자료 요약 없음(하위 줄 포함)');
  for (const word of ['자료실', '통화', '텔레그램']) assert.doesNotMatch(side + tabs + sheet, new RegExp(`>${word}<`), `메뉴에 '${word}' 칸 없음`);
});


// S71-61 HWP-노트안으로(2026-11-26 사용자 결정 "노트 안에서만 열게 하자"): [HWP 편집]은 메뉴 항목이 아니다 — 메뉴 모델 한 곳에서 빠지고,
// 저장된 메뉴 설정에 'hwp'가 있어도(하단바·위 메뉴·아래 칸·숨긴 메뉴 어디든) 모르는 이름으로 건너뛰어 나머지 순서가 그대로다.
test('S71-61: HWP 편집은 메뉴에 없고, 저장된 메뉴 설정의 hwp는 건너뛴다', () => {
  assert.equal(ITEMS.some(i => i.id === 'hwp' || i.view === 'hwp'), false, '메뉴 목록에 HWP 편집 없음');
  const d = defaultLayout();
  assert.ok(![...d.bar, ...d.rest, ...d.tail].includes('hwp'));
  assert.ok(!pcOrder(d).includes('hwp') && !menuSheetViews(d).includes('hwp'));
  for (const saved of [
    {bar: ['home', 'hwp', 'note'], rest: ['basket', 'library']},
    {bar: ['home', 'note'], rest: ['basket', 'hwp', 'library', TAIL_MARK, 'calls']},
    {bar: ['home', 'note'], rest: ['basket', TAIL_MARK, 'hwp', 'calls']},
    {bar: ['home', 'note'], rest: ['basket', TAIL_MARK, 'calls', HIDDEN_MARK, 'hwp', 'reading']},
  ]) {
    const n = normalizeLayout(saved);
    assert.deepEqual(flat(n), ALL(), JSON.stringify(saved));
    assert.ok(!flat(n).includes('hwp'));
    assert.deepEqual(n.bar, saved.bar.filter(id => id !== 'hwp'), '하단바는 hwp만 빠지고 그대로');
    assert.ok(validValue('menu_layout', layoutToPrefs(n) ?? {bar: [], rest: []}));
  }
  // hwp만 저장돼 있던 값은 처음 구성으로.
  assert.deepEqual(normalizeLayout({bar: ['hwp'], rest: ['hwp']}), defaultLayout());
  assert.equal(moveItem(d, 'hwp', 'rest', 0).reason, 'unknown');
});

// NAV-조직사업합침(2026-11-28 사용자 결정 10:22~10:55): 왼쪽 메뉴·하단바의 [사업 관리](meetings)·[조직 관리](team)는 [조직·사업] 한 칸(id team)이다.
// 저장된 메뉴 구성에 옛 두 칸이 있으면 한 칸으로 합쳐 자리를 지킨다(먼저 나온 자리 — 하단바 → 위 메뉴 → 아래 칸 → 숨긴 메뉴 순).
test('NAV-조직사업합침: 메뉴는 [조직·사업] 하나, 저장된 옛 두 칸은 먼저 나온 자리 한 칸으로 합친다', () => {
  assert.equal(ITEMS.some(i => i.id === 'meetings'), false, '[사업 관리] 메뉴 칸은 없다');
  const team = ITEMS.find(i => i.id === 'team');
  assert.equal(team.label, '조직·사업'); assert.equal(team.view, 'team', '누르면 늘 맨 앞 [조직 관리]');
  assert.deepEqual(team.group, ['team', 'meetings', 'projects', 'weekly']);
  const once = l => assert.deepEqual(flat(l), ALL(), JSON.stringify(l));
  // 하단바: 사업 관리가 먼저 나오면 그 자리에, 조직 관리는 빠진다.
  const a = normalizeLayout({bar: ['home', 'meetings', 'calendar', 'team'], rest: ['note', 'basket', TAIL_MARK, 'calls', 'telegram', 'arsenal']});
  assert.deepEqual(a.bar, ['home', 'team', 'calendar']); once(a);
  // 하단바(사업) + 위 메뉴(조직): 하단바 자리.
  const b = normalizeLayout({bar: ['home', 'note', 'meetings'], rest: ['team', 'basket', TAIL_MARK, 'calls']});
  assert.deepEqual(b.bar, ['home', 'note', 'team']); assert.ok(!b.rest.includes('team')); once(b);
  // 위 메뉴 안 두 칸: 먼저 나온 자리 하나.
  const c = normalizeLayout({bar: ['home', 'note'], rest: ['basket', 'meetings', 'files', 'team', TAIL_MARK, 'photos']});
  assert.deepEqual(c.rest.filter(id => ['team', 'files'].includes(id)), ['team', 'files']); assert.equal(c.rest.filter(id => id === 'team').length, 1); once(c);
  // 하나는 숨기고 하나는 보였으면 보이는 쪽.
  const h = normalizeLayout({bar: ['home', 'note'], rest: ['basket', 'team', TAIL_MARK, 'calls', HIDDEN_MARK, 'meetings']});
  assert.deepEqual(h.hidden, []); assert.ok(h.rest.includes('team')); once(h);
  // 둘 다 숨겼으면 숨긴 채 하나.
  const both = normalizeLayout({bar: ['home', 'note'], rest: ['basket', TAIL_MARK, 'calls', HIDDEN_MARK, 'meetings', 'team']});
  assert.deepEqual(both.hidden, ['team']); once(both);
  // 사업 관리만 있던 값도 그 자리에 [조직·사업].
  const only = normalizeLayout({bar: ['home', 'meetings'], rest: ['note', TAIL_MARK, 'calls']});
  assert.deepEqual(only.bar, ['home', 'team']); once(only);
  // 다시 저장하면 한 칸(meetings 이름 없음) — 서버 검사 그대로 통과.
  const saved = layoutToPrefs(a);
  assert.ok(!saved.bar.includes('meetings') && !saved.rest.includes('meetings'));
  assert.ok(validValue('menu_layout', saved)); assert.deepEqual(normalizeLayout(saved), a);
  assert.equal(moveItem(defaultLayout(), 'meetings', 'rest', 0).reason, 'unknown', '옛 이름으로는 옮기지 않는다');
});

// NAV-파일안브리핑(2026-11-29 20:24 사용자 결정 "브리핑룸도 걍 파일 안에 옮겨요"): [브리핑 룸]은 메뉴 칸이 아니라 [파일] 하위 줄 셋째.
// 저장된 메뉴 구성의 옛 brief 칸은 [파일] 칸으로 읽는다(먼저 나온 자리 하나 — 하단바에 브리핑 룸만 있던 사람은 그 자리에 [파일]). 저장값은 손대지 않는다.
// V93-FT1(2026-12-09 사용자 결정 "자료요약 탭은 파일 메뉴 안에서 삭제"): [파일] 하위 줄의 [자료 요약]도 없앴다. 옛 주소 ?view=brief는 라우터가 [파일]로(별칭).
test('NAV-파일안브리핑 → V93-FT1: 메뉴 칸·[파일] 하위 줄에 자료 요약 없음, 저장된 옛 brief 칸은 [파일]로 읽는다', () => {
  assert.equal(ITEMS.some(i => i.id === 'brief' || i.view === 'brief'), false, '자료 요약 메뉴 칸 없음');
  const files = ITEMS.find(i => i.id === 'files');
  assert.deepEqual(files.group, ['files', 'library', 'photos']); assert.equal(files.view, 'files', '누르면 [드라이브] 탭(화면 files)');
  assert.ok(!files.sub.some(s => s.view === 'brief'), '[파일] 하위 줄에 자료 요약 없음');
  const once = l => assert.deepEqual(flat(l), ALL(), JSON.stringify(l));
  // 하단바에 브리핑 룸만 둔 사람: 그 자리에 [파일](위 메뉴에 있던 파일 칸은 빠짐).
  const a = normalizeLayout({bar: ['home', 'note', 'brief', 'calendar'], rest: ['files', 'basket', TAIL_MARK, 'photos']});
  assert.deepEqual(a.bar, ['home', 'note', 'files', 'calendar']); assert.ok(!a.rest.includes('files')); once(a);
  // 하단바에 파일·브리핑 룸 둘 다: 먼저 나온 [파일] 한 칸, 뒤 칸이 당긴다.
  const b = normalizeLayout({bar: ['home', 'files', 'note', 'brief', 'photos'], rest: ['basket', TAIL_MARK]});
  assert.deepEqual(b.bar, ['home', 'files', 'note']); once(b); // MENU125: 옛 [사진]은 [파일]로 읽혀 한 칸
  // 숨긴 브리핑 룸 + 보이는 파일: 보이는 쪽.
  const h = normalizeLayout({bar: ['home', 'note'], rest: ['files', TAIL_MARK, HIDDEN_MARK, 'brief']});
  assert.deepEqual(h.hidden, []); once(h);
  // 다시 저장하면 brief 이름 없음 — 서버 검사 그대로.
  const saved = layoutToPrefs(a);
  assert.ok(![...saved.bar, ...saved.rest].includes('brief'));
  assert.ok(validValue('menu_layout', saved)); assert.deepEqual(normalizeLayout(saved), a);
  assert.equal(moveItem(defaultLayout(), 'brief', 'rest', 0).reason, 'unknown', '옛 이름으로는 옮기지 않는다');
});

// NAV-잊지말기메뉴뺌(2026-11-30 16:45 사용자 결정 "메뉴에 잊지 말기는 아예 없애주고 홈 위에 하단바에 얇게 만들 거잖아. 그 소식이 있을 때마다 보이는 그걸로만 하자"):
// [잊지 말기]는 메뉴 칸이 아니다 — 메뉴 모델 한 곳에서 빠지고, 저장된 메뉴 설정에 'basket'이 있어도(하단바·위 메뉴·아래 칸·숨긴 메뉴 어디든) 모르는 이름으로 건너뛴다.
// 하단바에 둔 사람은 그 칸만큼 하단바가 짧아진다(통화·텔레그램·HWP와 같은 규칙 — 서버 저장값은 손대지 않음). 화면·주소 ?view=basket은 그대로다.
test('NAV-잊지말기메뉴뺌: 잊지 말기는 메뉴 칸이 아니고, 저장된 메뉴 설정의 basket은 건너뛴다', () => {
  assert.equal(ITEMS.some(i => i.id === 'basket' || i.view === 'basket' || i.label === '잊지 말기'), false);
  const d = defaultLayout();
  assert.ok(!flat(d).includes('basket') && !pcOrder(d).includes('basket') && !menuSheetViews(d).includes('basket'));
  const saved = {bar: ['home', 'basket', 'calendar', 'read', 'team'], rest: ['note', 'files', TAIL_MARK, 'photos']};
  const n = normalizeLayout(saved);
  // NAV-잊지말기홈맨아래(지시 '다른 기본 칸으로'): 그 자리에 하단바에 없는 첫 기본 칸([노트])이 서고, 위 메뉴의 노트 칸은 빠진다. 칸 수 그대로.
  // MENU125: 옛 [읽기]는 [노트]로 읽혀(위 메뉴의 노트와 하나) 잊지 말기 자리에는 하단바에 없는 첫 기본 칸([생활])이 선다. 옛 [사진]은 [파일]로 읽혀 위 메뉴의 [파일] 한 칸.
  assert.deepEqual(n.bar, ['home', 'life', 'calendar', 'note', 'team'], '하단바 잊지 말기 자리에 다른 기본 칸');
  assert.deepEqual(n.rest, ['files']); assert.deepEqual(n.tail, []);
  assert.deepEqual(flat(n), ALL());
  assert.deepEqual(normalizeLayout(structuredClone(saved)), n, '읽을 때마다 같은 모양(칸 수가 바뀌지 않음)');
  for (const other of [
    {bar: ['home', 'note'], rest: ['basket', 'files', TAIL_MARK, 'photos']},
    {bar: ['home', 'note'], rest: ['files', TAIL_MARK, 'basket', 'photos']},
    {bar: ['home', 'note'], rest: ['files', TAIL_MARK, 'photos', HIDDEN_MARK, 'basket']},
  ]) { const m = normalizeLayout(other); assert.ok(!flat(m).includes('basket'), JSON.stringify(other)); assert.deepEqual(flat(m), ALL()); }
  const prefs = layoutToPrefs(n);
  assert.ok(![...prefs.bar, ...prefs.rest].includes('basket'), '다시 저장하면 basket 이름 없음');
  assert.ok(validValue('menu_layout', prefs));
  assert.equal(moveItem(d, 'basket', 'rest', 0).reason, 'unknown', '잊지 말기는 메뉴 수정으로 옮기지 않는다');
  assert.deepEqual(normalizeLayout({bar: ['basket'], rest: ['basket']}).bar, ['home', 'note'], 'basket만 저장돼 있던 하단바도 그 자리에 기본 칸');
  // 기본 칸이 이미 모두 하단바에 있거나 숨겼으면 그 자리만 빠진다.
  assert.deepEqual(normalizeLayout({bar: ['home', 'basket', 'note', 'calendar'], rest: ['read', TAIL_MARK, HIDDEN_MARK, 'files', 'photos', 'life']}).bar, ['home', 'note', 'calendar']);
  const full = normalizeLayout({bar: ['home', 'basket', 'note'], rest: ['read', TAIL_MARK, HIDDEN_MARK, 'calendar']});
  assert.deepEqual(full.bar, ['home', 'life', 'note'], '숨긴 기본 칸(일정)은 건너뛰고 다음 기본 칸'); assert.deepEqual(full.hidden, ['calendar']);
});

// LIFE-일기(요청 5219번, 2026-12-25 사용자 결정): 일기는 [생활]이 보이면 [생활] 안 휴식 바로 앞, 없거나 숨겼으면 전처럼 [일정] 안. 어떤 저장값에서도 한 번씩만 있다.
test('LIFE-일기 · READ-돌아보기자리: 일기는 [생활] 또는 [일정] 한 곳에만, 돌아보기는 [노트] 칸 읽을 거리에만 선다', () => {
  const OP = ['life', 'full_app'], d = defaultLayout();
  const row = layout => ({cal: layout.subs.calendar.join(), life: layout.subs.life.join()});
  assert.deepEqual(row(withFeatures(d, OP)), {cal: 'calendar,tasks', life: 'habits,wardrobe,plants,diary,mind,occasions,study'});
  assert.deepEqual(row(withFeatures(d, ['full_app'])), {cal: 'calendar,tasks,diary', life: 'mind,occasions,study'}, '[생활]이 없으면 전과 같다([생활] 칸 자체가 메뉴에 없다)');
  assert.equal(dayHome(['full_app']), 'calendar'); assert.equal(dayHome(OP), 'life'); assert.equal(dayHome(null), 'life'); assert.equal(dayHome(OP, ['life']), 'calendar');
  // 저장값(순서·숨김) 어느 것이든, 기능이 어떻든 일기는 한 칸에만, 돌아보기는 [노트] 칸에만(옛 저장값에 화면 이름이 남아 있어도 깨지지 않는다).
  const saved = [null, {}, {bar: ['home', 'note', 'calendar', 'team'], rest: ['files']}, {bar: ['home', 'life'], rest: [TAIL_MARK, 'calendar']},
    {bar: ['home', 'note'], rest: ['files', TAIL_MARK, HIDDEN_MARK, 'life']}, {bar: ['home', 'note'], rest: [TAIL_MARK, HIDDEN_MARK, 'calendar']},
    {bar: ['home', 'diary', 'review'], rest: ['diary', 'life', 'calendar']}, {bar: ['home', 'note'], rest: [TAIL_MARK, HIDDEN_MARK, 'life', 'calendar']}];
  for (const raw of saved) for (const f of [OP, ['full_app'], null]) {
    const l = withFeatures(raw, f), all = Object.values(l.subs).flat(), why = JSON.stringify([raw, f]);
    assert.equal(all.filter(x => x === 'review').length, 1, `돌아보기 한 번 ${why}`); assert.equal(menuOfView('review', l), 'note', why);
    if (!l.hidden.includes('note')) assert.equal(barItemIn(phoneSplit(l).bar, 'review'), 'note', why);
    for (const v of DAY_VIEWS) {
      assert.equal(all.filter(x => x === v).length, 1, `${v} 한 번 ${why}`);
      const at = menuOfView(v, l), bar = phoneSplit(l).bar;
      assert.equal(at, l.hidden.includes('life') || l.off.includes('life') ? 'calendar' : 'life', why);
      if (!l.hidden.includes(at)) assert.equal(barItemIn(bar, v), at, `하단바에서 켜지는 칸 ${why}`);
      assert.ok(navRowsOf(at, f, l.hidden).some(r => r.view === v), why);
    }
  }
  // [생활]을 숨기면 일기는 [일정]으로 돌아와 메뉴에서 사라지지 않는다. 다시 꺼내면 [생활]로.
  const hid = withFeatures(hideItem(d, 'life').layout, OP);
  assert.deepEqual(row(hid).cal, 'calendar,tasks,diary'); assert.equal(hid.trimmed, true);
  assert.deepEqual(groupViews('calendar', 'life'), ['calendar', 'tasks']); assert.deepEqual(groupViews('calendar', 'calendar'), ['calendar', 'tasks', 'diary']);
  assert.ok(!groupViews('life', 'calendar').includes('diary'));
  assert.equal(viewLabel('calendar'), '일정', '달력 화면 이름은 메뉴 이름 그대로');
});

test("없앤 [준비](goals): 메뉴 정의에 없고, 저장된 순서에 남은 'goals'는 버린다", () => {
  assert.ok(ITEMS.every(item => item.view !== 'goals' && !(item.group || []).includes('goals') && !(item.sub || []).some(s => s.view === 'goals')));
  const d = defaultLayout();
  assert.deepEqual(normalizeLayout({bar: [...d.bar, 'goals'], rest: ['goals', ...d.rest]}), normalizeLayout({bar: d.bar, rest: d.rest}));
});
