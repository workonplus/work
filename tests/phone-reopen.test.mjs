// APP-다시열림: 폰 앱이 웹2 화면을 통째로 다시 열지 않고 자리만 옮기는 길(app/phone-reopen.js)과 '다시 연 기록'.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {navTarget, parseReopenList, entryText, startReopen, KIND_LABEL, openStartAddress} from '../app/phone-reopen.js';
import {openPath} from '../supabase/functions/_shared/tg-bot/open-path.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('알아듣는 주소만 화면 안 이동으로 받는다', () => {
  assert.deepEqual(navTarget(''), {view: 'home', sub: null});
  assert.deepEqual(navTarget('?view=calendar'), {view: 'calendar', sub: null});
  assert.deepEqual(navTarget('?view=basket&pane=note'), {view: 'basket', sub: 'note'});
  assert.equal(navTarget('?view=basket&share=abc'), null, '공유 받기 같은 다른 질의는 통째로 연다');
  assert.equal(navTarget('?write=task'), null);
  assert.equal(navTarget('?project=1'), null);
  assert.equal(navTarget('?pane=note'), null, '화면 없는 pane');
  assert.equal(navTarget('?view=a&view=b'), null);
  assert.equal(navTarget("?view=x');alert(1)//"), null);
  assert.equal(navTarget('?view=Calendar'), null);
  assert.equal(navTarget(null), null);
  assert.equal(navTarget('view=home'), null, '물음표 없이 오는 글');
});

function routerWin({ready = 'workspace', go} = {}) {
  const calls = [];
  const win = {
    navigator: {userAgent: 'Mozilla/5.0 KPTUAndroid/0.4.5'},
    __KPTU_TEAM_READY_STATE__: ready,
    KPTURouter: {go: go || ((view, opts) => { calls.push([view, opts]); return true; })},
  };
  return {win, calls};
}

test('앱에서만 붙고, 준비된 화면이면 기존 화면 이동으로 옮긴다', () => {
  assert.equal(startReopen({navigator: {userAgent: 'Chrome'}}), false);
  const {win, calls} = routerWin();
  assert.equal(startReopen(win), true);
  assert.equal(startReopen(win), false, '한 번만');
  assert.equal(win.KPTUAppNav.open(''), true);
  assert.equal(win.KPTUAppNav.open('?view=basket&pane=note'), true);
  assert.deepEqual(calls, [['home', {source: 'delegated', sub: null}], ['basket', {source: 'delegated', sub: 'note'}]]);
  assert.equal(win.KPTUAppNav.open('?view=basket&share=abc'), false, '모르는 질의는 앱이 통째로 연다');
  assert.equal(calls.length, 2);
});

test('화면이 아직 준비 전이거나 이동이 안 되면 false(앱이 통째로 연다)', () => {
  const pending = routerWin({ready: 'pending'});
  startReopen(pending.win);
  assert.equal(pending.win.KPTUAppNav.open(''), false);
  assert.equal(pending.calls.length, 0);
  const refused = routerWin({go: () => false});
  startReopen(refused.win);
  assert.equal(refused.win.KPTUAppNav.open('?view=calendar'), false);
  const thrown = routerWin({go: () => { throw new Error('x'); }});
  startReopen(thrown.win);
  assert.equal(thrown.win.KPTUAppNav.open('?view=calendar'), false);
  const loading = routerWin({go: () => false});
  loading.win.KPTUViewLoader = {isLoaded: () => false};
  startReopen(loading.win);
  assert.equal(loading.win.KPTUAppNav.open('?view=calendar'), true, '아직 받지 않은 화면은 받은 뒤 그 자리로 옮긴다');
  // 쓰던 글 확인에서 멈추면 그 자리에 그대로 둔다(통째로 다시 열지 않음).
  const listeners = {};
  const held = routerWin({go: () => { const e = {defaultPrevented: true}; listeners['kptu:before-view-change']?.(e); return false; }});
  Object.assign(held.win, {addEventListener: (t, fn) => { listeners[t] = fn; }, removeEventListener: t => { delete listeners[t]; }, KPTUViewLoader: {isLoaded: () => true}});
  startReopen(held.win);
  assert.equal(held.win.KPTUAppNav.open('?view=calendar'), true);
  assert.equal(listeners['kptu:before-view-change'], undefined, '지켜보기는 부름이 끝나면 뗀다');
  const lazy = routerWin({go: () => Promise.resolve(true)});
  startReopen(lazy.win);
  assert.equal(lazy.win.KPTUAppNav.open('?view=calendar'), true, '불러오는 중인 화면도 그 자리에서 연다');
});

test('다시 연 기록 글: 종류·시각만, 모르는 종류는 버리고 새것이 위', () => {
  assert.equal(parseReopenList('push:on:x'), null);
  assert.deepEqual(parseReopenList('reopen:list:'), []);
  const list = parseReopenList('reopen:list:start@1761955200000,bogus@1761955201000,web@1761955202000,pull@x');
  assert.deepEqual(list, [{kind: 'web', at: 1761955202000}, {kind: 'start', at: 1761955200000}]);
  assert.match(entryText(list[0]), /^\d{2}\/\d{2} \d{2}:\d{2}:\d{2} · 화면이 스스로 다시 엶$/);
  // 앱(ReopenRules.kt)이 쓰는 종류는 모두 화면 말이 있다.
  const kt = read('../android-app/app/src/main/java/kr/or/kptu/work/ReopenRules.kt');
  const kinds = [...kt.matchAll(/^\s+"([a-z]+)",\s+\/\//gm)].map(m => m[1]);
  assert.ok(kinds.length >= 10);
  for (const kind of [...kinds, 'web', 'login']) assert.ok(kind in KIND_LABEL, kind);
});

test('웹이 스스로 다시 열 때는 까닭을 앱에 먼저 알린다(로그인 확인·잠금 순서는 그대로)', () => {
  const loader = read('../app/loader-v2.js');
  assert.match(loader, /if\(next&&nextOwner\)\{markReopen\('session'\);location\.reload\(\)\}/);
  assert.match(loader, /markReopen\('bfcache'\);\n\s+location\.reload\(\);/);
  // 같은 사람의 토큰 갱신은 다시 열지 않는다(기존 동작 유지).
  assert.match(loader, /if\(next&&nextOwner&&nextOwner===bootOwner\)return;\n\s+lockPrivateUi\(\);/);
  // 첫 화면 뒤에 시작하는 일(after-first-screen.mjs — loader-v2.js가 첫 화면 뒤에 부른다)에서 같은 조건으로 불러온다.
  assert.match(read('../app/after-first-screen.mjs'), /if\(\/KPTUAndroid\/i\.test\(navigator\.userAgent\|\|''\)\|\|\/\[\?&\]\(rec\|event\|meeting\)=\/\.test\(location\.search\)\)import\('\.\/phone-reopen\.js'\)/);
  assert.match(loader, /import\('\.\/after-first-screen\.mjs'\)\.then\(m=>m\.startAfterFirstScreen\(window,viewLoader,defer\)\)/);
  // 조용한 시작 줄은 로그인 확인이 끝난 뒤, 같은 첫 화면 칸에만 붙는다.
  const shown = loader.indexOf("bootView.classList.add('boot-quiet')"), checked = loader.indexOf("startup?.mark('sessionCheckComplete'");
  assert.ok(checked > 0 && shown > checked);
  assert.match(read('../app/version-notice.js'), /if\(!await reloadAllowed\(e\.currentTarget\)\)return;try\{window\.KPTUAppShell\?\.postMessage\?\.\('reopen:mark:version'\)\}catch\{\}location\.reload\(\)/);
  const team = read('../app/team.js');
  assert.match(team, /view\.classList\.remove\('boot-quiet'\);/, '오류면 큰 카드로 되돌려 [다시 시도]·[로그아웃]을 보인다');
  assert.match(team, /reopen:mark:retry/);
});

// ── 요청 5180: 밖에서 누른 기록 하나의 주소(텔레그램 봇 [열기]) ──
const NOTE = '00000000-0000-4000-8000-000000000011', MEETING = '00000000-0000-4000-8000-000000000031';
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const events = win => {
  const on = new Map();
  win.addEventListener = (type, fn) => { if (!on.has(type)) on.set(type, new Set()); on.get(type).add(fn); };
  win.removeEventListener = (type, fn) => { on.get(type)?.delete(fn); };
  return {fire: type => [...(on.get(type) || [])].forEach(fn => fn({})), count: type => on.get(type)?.size || 0};
};

test('앱이 여는 자리(두 쪽이 함께 읽는 표)는 모두 화면 안 이동이 알아듣는다', () => {
  const rows = read('./fixtures/app-link-cases.tsv').split('\n').filter(l => l && !l.startsWith('#')).map(l => l.split('\t'));
  const places = rows.map(r => r[1]).filter(to => to.startsWith('?'));
  assert.ok(places.length > 10);
  for (const query of places) assert.ok(navTarget(query), query);
  assert.deepEqual(navTarget(`?view=basket&note=${NOTE}`), {view: 'basket', sub: null, item: {kind: 'note', id: NOTE}});
  assert.deepEqual(navTarget(`?view=basket&pane=note&doc=${NOTE}`), {view: 'basket', sub: 'note', item: {kind: 'doc', id: NOTE}});
  for (const bad of ['?view=basket&note=11', `?view=team&note=${NOTE}`, `?view=basket&note=${NOTE}&note=${NOTE}`, `?view=basket&note=${NOTE}&org=${NOTE}`, `?view=basket&pane=note&note=${NOTE}`, '?view=calendar&date=2026-13-01', '?view=tasks&handoff=x'])
    assert.equal(navTarget(bad), null, bad);
});

test('기록 하나의 주소는 통째로 다시 열지 않고 앱 안 여는 길에 맡긴다', async () => {
  const {win, calls} = routerWin(), opened = [];
  startReopen(win, {openItem: item => { opened.push(item); }});
  assert.equal(win.KPTUAppNav.open(`?view=basket&note=${NOTE}`), true);
  await tick();
  assert.deepEqual(opened, [{kind: 'note', id: NOTE}]);
  assert.equal(calls.length, 0);
});

test('잠금 화면이 가린 동안에는 기다렸다가, 푼 쪽이 붙든 화면으로 돌아간 뒤 마지막 하나만 연다', async () => {
  const {win} = routerWin(), order = [], bus = events(win);
  let held = 'basket', locked = true;
  win.KPTUFeatureLock = {appLocked: () => locked, held: () => held};
  startReopen(win, {openItem: item => { order.push(item.id); }});
  assert.equal(win.KPTUAppNav.open('?view=calendar'), true);
  assert.equal(win.KPTUAppNav.open(`?view=basket&note=${NOTE}`), true, '통째로 다시 열지 않는다(붙들어 둔 글이 남음)');
  bus.fire('kptu:feature-lock-changed'); await tick();
  assert.deepEqual(order, [], '아직 잠김');
  held = null; locked = false;
  bus.fire('kptu:feature-lock-changed'); order.push('붙든 화면'); bus.fire('kptu:view-changed');
  await tick();
  assert.deepEqual(order, ['붙든 화면', NOTE]);
  assert.equal(bus.count('kptu:feature-lock-changed') + bus.count('kptu:view-changed'), 0);
});

test('잠근 기능 화면으로 가면 잠금 화면이 맡는다(통째로 다시 열지 않음)', () => {
  const {win} = routerWin();
  win.KPTURouter.go = () => { win.KPTURouter.current = 'lock'; return false; };
  startReopen(win);
  assert.equal(win.KPTUAppNav.open('?view=diary'), true);
});

test('화면이 주소에서 읽지 않는 기록(사업 보고·기록 하나·일정)의 주소로 새로 열면 그 기록을 열고 주소에서 지운다(앱·웹 모두)', async () => {
  const start = async search => {
    const {win} = routerWin(), opened = [], written = [];
    win.location = {href: 'https://workonplus.com/work/app/' + search};
    win.history = {state: null, replaceState: (_, __, url) => written.push(String(url))};
    openStartAddress(win, {openItem: item => { opened.push(item); }});
    await tick();
    return {opened, written};
  };
  assert.deepEqual(await start(`?view=meetings&meeting=${MEETING}`), {opened: [{kind: 'meeting', id: MEETING}], written: ['https://workonplus.com/work/app/?view=reports']});
  assert.deepEqual(await start(`?view=basket&note=${NOTE}`), {opened: [], written: []}, '노트 주소는 화면이 읽는다');
  assert.deepEqual(await start(`?view=team&org=${NOTE}&rec=${MEETING}`), {opened: [{kind: 'rec', id: MEETING, view: 'team'}], written: [`https://workonplus.com/work/app/?view=team&org=${NOTE}`]});
  assert.deepEqual(await start('?view=calendar&date=2026-12-25&event=ev1'), {opened: [{kind: 'event', id: 'ev1', day: '2026-12-25'}], written: ['https://workonplus.com/work/app/?view=calendar&date=2026-12-25']});
  for (const bad of ['?view=meetings&meeting=1', '?view=basket&rec=' + NOTE, '?view=calendar&event=%27x']) assert.deepEqual((await start(bad)).opened, [], bad);
  assert.deepEqual(await start('?view=calendar&date=2026-12-25'), {opened: [], written: []});
});

test('텔레그램 봇이 만드는 [열기] 주소는 모두 앱이 그 기록으로 알아듣는다(두 쪽이 갈라지지 않게)', () => {
  const kinds = {note: 'note', update: 'note', org_record: 'rec', business_record: 'rec', reading: 'rec', file: 'rec', plant: 'rec', google_task: 'task', google_event: 'event'};
  for (const [kind, item] of Object.entries(kinds)) for (const at of [{}, {org: MEETING, folder: MEETING, day: '2026-12-25'}]) {
    const path = openPath(kind, NOTE, at), target = navTarget(path);
    assert.equal(target?.item?.kind, item, path); assert.equal(target.item.id, NOTE);
  }
  assert.deepEqual(navTarget(openPath('work', null, {day: '2026-12-25'})).item, {kind: 'day', id: '2026-12-25'});
  // 번호를 모르거나 모양이 다르면 그 화면까지만. 다른 글자는 주소에 실리지 않는다.
  assert.equal(openPath('reading'), '?view=reading');
  assert.equal(openPath('org_record', "x'&org=1", {org: 'y'}), '?view=team');
  assert.equal(openPath('모름', NOTE), '');
});
