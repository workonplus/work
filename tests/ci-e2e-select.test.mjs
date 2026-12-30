// OPS-시험줄(S70-39): PR마다 고친 파일과 관련된 화면 시험만 고르는 계산(scripts/ci/e2e-select.mjs)을 본다.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {select, parseChanged, shardsFor, loadRepo, routeStylesOf, visualDeps, isVisualFile, VISUAL_SPEC, MAX_SHARDS, WIDE_SPECS, WIDE_MAX_SPECS, prPlan} from '../scripts/ci/e2e-select.mjs';

const app = new Map([
  ['app/index.html', '<link href="./base-ui.css"><script src="./app.js"></script>'],
  ['app/app.js', "import('./loader-v2.js')"],
  ['app/loader-v2.js', "import('./view-loader.js'); await import('./menu-back.js');"],
  ['app/menu-back.js', "import { hold } from './menu-core.js';"],
  ['app/menu-core.js', 'export const hold = 1;'],
  ['app/view-loader.js', "const routes={calendar:'./calendar.js', basket:'./basket.js'}"],
  ['app/base-ui.css', 'body{}'],
  ['app/calendar.js', "import {drag} from './calendar-drag.js'; import './util-core.mjs';"],
  ['app/calendar-drag.js', 'export const drag = 1;'],
  ['app/basket.js', "import './util-core.mjs';"],
  ['app/lonely-thing.js', 'export const x = 1;'],
  ['app/util-core.mjs', 'export const u = 1;'],
  ...Array.from({length: 13}, (_, i) => [`app/user-${i}.js`, "import './hub.mjs';"]),
  ['app/hub.mjs', "import {c} from './hub-core.mjs';\nexport const h = 1; const later = () => import('./lazy-screen.js');"],
  ['app/hub-core.mjs', 'export const c = 1;'],
  ['app/lazy-screen.js', 'export const l = 1;'],
]);
const tests = new Map([
  ['tests/app-e2e/calendar-month.spec.mjs', "await page.goto('/app/?view=calendar');"],
  ['tests/app-e2e/calendar-drag-move.spec.mjs', "test('drag', () => {});"],
  ['tests/app-e2e/basket.spec.mjs', "import {f} from './helpers/basket-kind.mjs';"],
  ['tests/app-e2e/helpers/basket-kind.mjs', 'export const f = 1;'],
  ['tests/app-e2e/model.spec.mjs', "import {u} from '../../app/util-core.mjs'; page.goto('./calendar-fixture.html')"],
  ['tests/app-e2e/menu-core.spec.mjs', "test('menu', () => {});"],
  ['tests/app-e2e/lazy-screen.spec.mjs', "test('lazy', () => {});"],
  ['tests/app-e2e/calendar-fixture.html', '<script type=module src="/app/calendar-drag.js"></script>'],
]);

test('화면 파일 하나 → 그 화면 시험들(이름 규칙 + 그 파일을 부르는 화면의 시험 + 그 파일을 부르는 fixture)', () => {
  const sel = select(['app/calendar-drag.js'], app, tests);
  assert.equal(sel.mode, 'some');
  assert.deepEqual(sel.specs, ['tests/app-e2e/calendar-drag-move.spec.mjs', 'tests/app-e2e/calendar-month.spec.mjs', 'tests/app-e2e/model.spec.mjs']);
  assert.equal(sel.shards, 1);
});

test('공용 부품 → 전체', () => {
  for (const file of ['app/app-router.js', 'app/base-ui.css', 'app/select-mode.js', 'app/folder-tree-ui.mjs', 'app/view-loader.js']) {
    assert.equal(select([file], app, tests).mode, 'full', file);
  }
  // 첫 화면이 바로 부르는 파일, 많은 파일이 바로 부르는 파일도 전체.
  assert.equal(select(['app/base-ui.css'], app, tests).mode, 'full');
  assert.equal(select(['app/hub.mjs'], app, tests).mode, 'full');
});

// OPS-시험선택구멍(2026-11-27): main을 깨뜨린 회귀(사진 크게 보기 ⋯ 연 직후 Esc, #3145·#3245)의 공용 메뉴 파일
// details-menu-back.js(loader-v2.js가 시작 때 부름)·menu-dismiss.js(공용 부품 anchored-menu.js의 속)를 고쳐도
// 이름이 맞는 시험 몇 개만 돌던 빈틈. 이제 둘 다 전체.
test('앱 시작 때 붙는 파일·공용 부품이 정적 import로 부르는 파일 → 전체', () => {
  const startup = select(['app/menu-back.js'], app, tests);
  assert.equal(startup.mode, 'full');
  assert.match(startup.reasons.at(-1), /앱 시작 때 모든 화면/);
  // 시작 파일의 속: 이름이 같은 시험(menu-core.spec)만 고르지 않고 전체.
  const core = select(['app/menu-core.js'], app, tests);
  assert.equal(core.mode, 'full');
  assert.match(core.reasons.at(-1), /app\/menu-back\.js의 속/);
  // 많이 쓰는 공용 부품(hub.mjs, 13곳)의 속도 전체.
  assert.equal(select(['app/hub-core.mjs'], app, tests).mode, 'full');
  // 공용 부품이 import()·글자로만 부르는 화면은 속이 아니다(그 화면 시험만).
  assert.deepEqual(select(['app/lazy-screen.js'], app, tests).specs, ['tests/app-e2e/lazy-screen.spec.mjs']);
});

test('시험 도구·workflow → 전체', () => {
  for (const file of ['tests/app-e2e/helpers/basket-kind.mjs', '.github/workflows/app-e2e-check.yml', '.github/actions/setup-playwright/action.yml', 'scripts/ci/e2e-shard.mjs', 'scripts/ci/e2e-select.mjs']) {
    const sel = select([file], app, tests);
    assert.equal(sel.mode, 'full', file);
    assert.equal(sel.shards, 1);
  }
});

test('문서만 → 시험 없음', () => {
  const sel = select(['docs/roadmap.md', 'AGENTS.md', 'app/release-notes/20261125-1500-x.json', 'supabase/functions/x/index.ts'], app, tests);
  assert.equal(sel.mode, 'none');
  assert.deepEqual(sel.specs, []);
  assert.equal(sel.shards, 0);
});

test('시험 파일 하나 → 그 파일', () => {
  const sel = select(['tests/app-e2e/basket.spec.mjs'], app, tests);
  assert.equal(sel.mode, 'some');
  assert.deepEqual(sel.specs, ['tests/app-e2e/basket.spec.mjs']);
  // 지운 시험은 돌릴 것이 없다.
  assert.equal(select(['tests/app-e2e/gone.spec.mjs'], app, tests).mode, 'none');
});

test('대응 없음 → 전체', () => {
  assert.equal(select(['app/lonely-thing.js'], app, tests).mode, 'full');
  assert.equal(select(['app/new-file-nobody-uses.js'], app, tests).mode, 'full');
  assert.equal(select(['tests/app-e2e/orphan-fixture.html'], app, tests).mode, 'full');
  // 하나라도 전체면 전체.
  assert.equal(select(['app/calendar-drag.js', 'app/lonely-thing.js'], app, tests).mode, 'full');
});

test('여러 파일은 합친다, 목록은 NUL·줄바꿈 모두 읽는다', () => {
  assert.deepEqual(parseChanged('a\0b\nc\n\0a'), ['a', 'b', 'c']);
  const sel = select(['tests/app-e2e/basket.spec.mjs', 'app/calendar-drag.js', 'docs/x.md'], app, tests);
  assert.equal(sel.specs.length, 4);
  assert.equal(shardsFor({mode: 'some', specs: Array(13).fill('x')}), 3);
  assert.equal(shardsFor({mode: 'some', specs: Array(999).fill('x')}), MAX_SHARDS);
});

test('실제 저장소: 공용 부품은 전체, 화면 시험 파일은 그 파일만', () => {
  const {appFiles, testFiles} = loadRepo('.');
  assert.ok(appFiles.has('app/app-router.js'));
  assert.equal(select(['app/app-router.js'], appFiles, testFiles).mode, 'full');
  const spec = [...testFiles.keys()].find(f => f.endsWith('.spec.mjs'));
  assert.deepEqual(select([spec], appFiles, testFiles).specs, [spec]);
  assert.equal(select(['docs/roadmap.md'], appFiles, testFiles).mode, 'none');
});

test('실제 저장소: 공용 메뉴 지킴이를 고치면 전체(사진 크게 보기 ⋯ 시험이 빠지지 않음)', () => {
  const {appFiles, testFiles} = loadRepo('.');
  for (const f of ['app/details-menu-back.js', 'app/menu-dismiss.js']) {
    assert.equal(select([f], appFiles, testFiles).mode, 'full', f);
  }
  // 화면 하나만 쓰는 파일은 여전히 그 화면 시험만(시험 양을 크게 늘리지 않음).
  assert.equal(select(['app/calendar-drag.js'], appFiles, testFiles).mode, 'some');
});

test('실제 저장소: 첫 화면 뒤 시작 묶음(after-first-screen.mjs)이 부르는 파일도 모든 화면에 붙는 것으로 본다', () => {
  const {appFiles, testFiles} = loadRepo('.');
  for (const f of ['app/after-first-screen.mjs', 'app/read-turns.mjs', 'app/open-ahead.mjs', 'app/overlap-check.js']) assert.equal(select([f], appFiles, testFiles).mode, 'full', f);
});

// STAB-파일끌기회귀(S70-80): [파일]·자료실·노트·사진 화면 파일을 고친 PR은 공용 동작 기준표 시험(standard-interactions)과
// 자료실 사각형 고르기 시험을 꼭 함께 돌린다(이름으로는 찾지 못해 빠지던 것).
test('실제 저장소: 화면 파일 → 공용 동작 기준표·사각형 고르기 시험도 함께', () => {
  const {appFiles, testFiles} = loadRepo('.');
  const std = 'tests/app-e2e/standard-interactions.spec.mjs';
  const lib = ['tests/app-e2e/library-marquee-anywhere.spec.mjs', 'tests/app-e2e/library-marquee-select.spec.mjs'];
  for (const f of ['app/files.js', 'app/files.css', 'app/library-upload.js', 'app/note-window.js', 'app/photos.js']) {
    const sel = select([f], appFiles, testFiles);
    assert.ok(sel.mode === 'full' || sel.specs.includes(std), `${f}: ${sel.mode} ${sel.specs.length}`);
  }
  for (const f of ['app/library-upload.js', 'app/marquee-select.js']) {
    const sel = select([f], appFiles, testFiles);
    for (const s of lib) assert.ok(sel.mode === 'full' || sel.specs.includes(s), `${f} → ${s}`);
  }
});

// TEST-시험고르기보강(S71-79, #3232 범위 밖 발견사항 ①): 기준표(standard-interactions) 화면 표의 화면 파일은 모두 그 시험을 고른다.
// 노트 화면 본체(basket-notes.js)를 고친 PR에서 노트 줄(D3·W 등)이 있는 기준표 시험이 빠졌다. 같은 종류로 빠져 있던 화면 파일도 함께 본다.
test('실제 저장소: 기준표 화면 표의 화면 파일 전부 → 기준표 시험', () => {
  const {appFiles, testFiles} = loadRepo('.');
  const std = 'tests/app-e2e/standard-interactions.spec.mjs';
  const screens = {
    노트: ['app/basket-notes.js', 'app/basket.css', 'app/note-window.js', 'app/note-board.js'],
    자료실: ['app/library-upload.js', 'app/library-two-pane.js'],
    파일: ['app/files.js', 'app/files.css'],
    사진: ['app/photos.js', 'app/gdrive-photos.js', 'app/phone-photos.js'],
    '저장한 글': ['app/reading.js', 'app/reading.css'],
    '읽을 거리': ['app/outside-statements.js', 'app/outside-statements.css', 'app/now.css', 'app/news-clipping.js'],
    '할 일': ['app/google-tasks.js', 'app/task-layout.css'],
    '조직 묶음': ['app/suborganizations.js', 'app/organization-order.js'],
    '나무·목록 줄 공용 모양': ['app/folder-tree.css', 'app/list-row.css', 'app/row-swipe.css'],
  };
  for (const [screen, files] of Object.entries(screens)) for (const f of files) {
    assert.ok(appFiles.has(f), `${f} 없음`);
    const sel = select([f], appFiles, testFiles);
    assert.ok(sel.mode === 'full' || sel.specs.includes(std), `${screen} ${f}: ${sel.mode} ${sel.specs.length}개에 기준표 시험 없음`);
  }
});

test('화면 파일이 바로 부르는 파일 → 그 화면 시험, 시험이 주소로 여는 fixture HTML이 부르는 파일 → 그 시험', () => {
  const app2 = new Map([...app,
    ['app/files.js', "import './files-part.mjs';"],
    ['app/files-part.mjs', 'export const p = 1;'],
    ['app/lone-helper.mjs', 'export const h = 1;'],
    ['app/screen-x.js', "import './lone-helper.mjs';"],
    ['app/org-thing.js', 'export const o = 1;'],
  ]);
  const tests2 = new Map([...tests,
    ['tests/app-e2e/standard-interactions.spec.mjs', "await page.goto(`${appOrigin}/tests/app-e2e/org-fixture.html?x=1`);"],
    ['tests/app-e2e/org-fixture.html', '<script type=module src="/app/org-thing.js"></script>'],
    ['tests/app-e2e/screen-x.spec.mjs', "test('x', () => {});"],
  ]);
  const std = 'tests/app-e2e/standard-interactions.spec.mjs';
  // lone-helper.mjs는 화면 파일(files*)이 부르지 않으므로 기준표 시험이 아니고, 이름 규칙으로 screen-x 시험만.
  assert.deepEqual(select(['app/lone-helper.mjs'], app2, tests2).specs, ['tests/app-e2e/screen-x.spec.mjs']);
  // files.js가 바로 부르는 파일은 [파일] 화면 파일과 같이 기준표 시험.
  assert.ok(select(['app/files-part.mjs'], app2, tests2).specs.includes(std));
  // 기준표 시험이 주소로 여는 fixture가 부르는 파일.
  assert.deepEqual(select(['app/org-thing.js'], app2, tests2).specs, [std]);
});

test('화면 모양 파일(view-loader routeStyles의 기준표 화면 줄) → 기준표 시험, 다른 화면 모양 파일은 아님', () => {
  const loader = "const routeStyles={\n  basket:['./shelf.css','./shared.css'],\n  calendar:['./calendar-ui.css'],\n};\nconst routes={}";
  assert.deepEqual(routeStylesOf(loader).get('basket'), ['app/shelf.css', 'app/shared.css']);
  const app3 = new Map([...app, ['app/view-loader.js', loader], ['app/shelf.css', 'a{}'], ['app/shared.css', 'b{}'], ['app/calendar-ui.css', 'c{}']]);
  const tests3 = new Map([...tests, ['tests/app-e2e/standard-interactions.spec.mjs', "test('x', () => {});"], ['tests/app-e2e/calendar-ui.spec.mjs', "test('y', () => {});"]]);
  const std = 'tests/app-e2e/standard-interactions.spec.mjs';
  assert.deepEqual(select(['app/shelf.css'], app3, tests3).specs, [std]);
  assert.deepEqual(select(['app/shared.css'], app3, tests3).specs, [std]);
  assert.deepEqual(select(['app/calendar-ui.css'], app3, tests3).specs, ['tests/app-e2e/calendar-ui.spec.mjs']);
});

// DESIGN-검증하네스 ③(S73-04): 기준 사진 파일만 고친 PR은 그 시험만(예전에는 '부르는 시험을 못 찾음'으로 전체),
// 화면 CSS를 고친 PR은 기준 사진 시험도 함께.
test('실제 저장소: 기준 사진 → 그 시험, 화면 CSS → 기준 사진 시험도 함께', () => {
  const {appFiles, testFiles} = loadRepo('.');
  const vb = 'tests/app-e2e/visual-baseline.spec.mjs';
  assert.ok(testFiles.has(vb));
  const snap = select([`${vb}-snapshots/home-pc-chromium-linux.png`], appFiles, testFiles);
  assert.equal(snap.mode, 'some');
  assert.deepEqual(snap.specs, [vb]);
  const css = select(['app/calendar-ui.css'], appFiles, testFiles);
  assert.ok(css.mode === 'full' || css.specs.includes(vb), `${css.mode} ${css.specs.length}`);
});

// LAYOUT-폭별검사(사용자 2026-11-28): 폴드 펼침에서 노트 목록이 깨진 회귀(#3239·#3277 뒤)는 노트 화면 CSS만 고친 PR이었다.
// 화면 CSS·폭에 따라 모양을 바꾸는 공용 부품(폭 판정·줄 밀기·목록 줄·폴더 나무)을 고친 PR은 폭별 모양 검사도 함께 돌고,
// 그 시험은 칸이 많아 갈래를 여럿으로 나눈다.
test('실제 저장소: 화면 CSS·폭 공용 부품 → 폭별 모양 검사도 함께(갈래 여럿)', () => {
  const {appFiles, testFiles} = loadRepo('.');
  const wl = 'tests/app-e2e/width-layout.spec.mjs';
  assert.ok(testFiles.has(wl));
  for (const f of ['app/basket-notes.css', 'app/list-row.css', 'app/row-swipe.css', 'app/files.css', 'app/screen-width.mjs', 'app/row-swipe.js', 'app/folder-tree.css']) {
    const sel = select([f], appFiles, testFiles);
    assert.ok(sel.mode === 'full' || sel.specs.includes(wl), `${f}: ${sel.mode} ${sel.specs.join(' ')}`);
    if (sel.mode === 'some') assert.ok(sel.shards >= 3, `${f}: 갈래 ${sel.shards}`);
  }
  // 그 화면 하나만 쓰는 스크립트(모양과 상관없는 계산)는 여전히 그 화면 시험만.
  assert.ok(!select(['app/calendar-drag.js'], appFiles, testFiles).specs.includes(wl));
  // 시험 파일만 고쳐도 갈래를 나눈다.
  assert.ok(select([wl], appFiles, testFiles).shards >= 3);
});

// 옛 PR 살리기(#3309): 20번 반복 칸은 실제 시험 수로 갈래를 나눈다. 폭별 검사(약 480개)도 24갈래 30분 안에 든다.
test('repeatPlan: 폭별 모양 검사 크기(약 480개)는 24갈래·시간 제한 안', async () => {
  const {planRepeat, MAX_REPEAT_PARTS, MAX_PART_TIMEOUT_MINUTES} = await import('../scripts/ci/e2e-select.mjs');
  const wl = 'tests/app-e2e/width-layout.spec.mjs';
  const lister = specs => ({status: 0, stdout: JSON.stringify({errors: [], suites: specs.map(file => ({title: file, file, suites: [], specs: Array.from({length: 480}, (_, i) => ({file, title: `t${i}`, tests: [{}]}))}))}), stderr: ''});
  const {repeat} = planRepeat([wl], new Map([[wl, '']]), lister);
  assert.equal(repeat.length, MAX_REPEAT_PARTS);
  assert.ok(repeat.every(p => p.timeout <= MAX_PART_TIMEOUT_MINUTES), `${repeat[0].timeout}`);
});

// CI-흔들림막기 ①: 추가·수정된 화면 시험 파일만 20번 반복 대상으로 고른다(지운 시험·기준 사진·helpers·앱 파일은 제외).
// CI-반복갈래실제수: 갈래 수는 playwright --list가 센 실제 시험 수로 정한다(가짜 목록 결과를 넣어 본다).
const listReport = counts => ({
  suites: Object.entries(counts).map(([file, n]) => ({
    title: file, file, specs: [],
    // 반복문으로 만든 시험처럼 describe 안에 여러 겹으로 들어 있어도 센다.
    suites: [{title: '묶음', file, specs: Array.from({length: n}, (_, i) => ({id: `${file}-${i}`, title: `t${i}`, file, tests: [{projectName: ''}]})), suites: []}],
  })),
  errors: [],
});
const okLister = counts => specs => ({status: 0, stdout: JSON.stringify(listReport(Object.fromEntries(specs.map(s => [s, counts[s]])))), stderr: ''});

test('repeatPlan: 추가·수정된 spec만 고르고 긴 파일은 갈래로 나눈다', async () => {
  const {planRepeat, REPEAT_COUNT, TESTS_PER_PART} = await import('../scripts/ci/e2e-select.mjs');
  assert.equal(REPEAT_COUNT, 20);
  const files = new Map([
    ['tests/app-e2e/new-one.spec.mjs', "test('a', async () => {});\n  test.fixme('b', () => {});"],
    ['tests/app-e2e/long.spec.mjs', 'x'],
    ['tests/app-e2e/untouched.spec.mjs', "test('x', () => {});"],
    ['tests/app-e2e/helpers/h.mjs', 'export {}'],
  ]);
  const lister = okLister({'tests/app-e2e/new-one.spec.mjs': 2, 'tests/app-e2e/long.spec.mjs': TESTS_PER_PART * 2 + 1});
  const {repeat} = planRepeat(
    ['tests/app-e2e/new-one.spec.mjs', 'tests/app-e2e/long.spec.mjs', 'tests/app-e2e/gone.spec.mjs', 'tests/app-e2e/helpers/h.mjs',
      'tests/app-e2e/new-one.spec.mjs-snapshots/a.png', 'app/calendar.js', 'docs/x.md'],
    files, lister,
  );
  assert.deepEqual(repeat.map(p => `${p.spec}#${p.shard}/${p.total}`), [
    'tests/app-e2e/long.spec.mjs#1/3', 'tests/app-e2e/long.spec.mjs#2/3', 'tests/app-e2e/long.spec.mjs#3/3',
    'tests/app-e2e/new-one.spec.mjs#1/1',
  ]);
  assert.ok(repeat.every(p => p.timeout === 30));
  // 대상이 없으면 목록을 부르지도 않는다.
  assert.deepEqual(planRepeat(['app/calendar.js', 'docs/x.md'], files, () => { throw new Error('부르면 안 됨'); }).repeat, []);
});

test('repeatPlan: 반복문으로 만든 시험이 많은 파일은 실제 수로 갈래가 늘어난다', async () => {
  const {planRepeat, countTests, MAX_REPEAT_PARTS} = await import('../scripts/ci/e2e-select.mjs');
  // 줄 맨 앞 test( 는 3개뿐이지만 화면 폭 3개 × 반복문으로 실제 시험은 245개(journal.spec.mjs와 같은 꼴).
  const text = "for (const w of [390, 1280, 412]) {\n  test(`a ${w}`, () => {});\n}\ntest('b', () => {});\ntest('c', () => {});";
  assert.equal(countTests(text), 3);
  const spec = 'tests/app-e2e/loop-heavy.spec.mjs';
  const {repeat, notes} = planRepeat([spec], new Map([[spec, text]]), okLister({[spec]: 245}));
  assert.equal(notes[0].tests, 245);
  assert.equal(repeat.length, MAX_REPEAT_PARTS);
  assert.ok(notes[0].runs <= 205, `${notes[0].runs}`);
  assert.equal(notes[0].over, false);
});

test('repeatPlan: --list 실패면 plan 실패(옛 정규식 수로 떨어지지 않음)', async () => {
  const {planRepeat, repeatPlan} = await import('../scripts/ci/e2e-select.mjs');
  const spec = 'tests/app-e2e/broken.spec.mjs';
  const files = new Map([[spec, "test('a', () => {});"]]);
  assert.throws(() => planRepeat([spec], files, () => ({status: 1, stdout: '', stderr: 'Error: boom'})), /--list 실패/);
  assert.throws(() => planRepeat([spec], files, () => ({status: 0, stdout: 'not json', stderr: ''})), /JSON/);
  assert.throws(() => planRepeat([spec], files, () => ({status: 0, stdout: JSON.stringify({suites: [], errors: [{message: 'SyntaxError: x'}]}), stderr: ''})), /목록 오류/);
  // 목록에 그 파일이 없으면(0개) 실패.
  assert.throws(() => planRepeat([spec], files, okLister({})), /실제 시험 수를 셀 수 없음/);
  assert.throws(() => repeatPlan([spec], new Map()), /실제 시험 수를 셀 수 없음/);
});

test('repeatPlan: 24갈래로도 목표 시간을 넘으면 요약에 적고 시간 제한을 늘리며, 너무 크면 실패', async () => {
  const {planRepeat, repeatSummary, BASE_PART_TIMEOUT_MINUTES} = await import('../scripts/ci/e2e-select.mjs');
  const spec = 'tests/app-e2e/huge.spec.mjs';
  const files = new Map([[spec, '']]);
  const plan = planRepeat([spec], files, okLister({[spec]: 800}));
  assert.equal(plan.notes[0].over, true);
  assert.ok(plan.repeat[0].timeout > BASE_PART_TIMEOUT_MINUTES, `${plan.repeat[0].timeout}`);
  assert.match(repeatSummary(plan, files), /넘음/);
  assert.throws(() => planRepeat([spec], files, okLister({[spec]: 5000})), /시간 제한 120분을 넘음/);
});

test('실제 저장소: 고르기 기본 출력은 목록 없이 돈다(app-e2e-check의 changes job은 Playwright를 설치하지 않음)', () => {
  const {appFiles, testFiles} = loadRepo('.');
  const sel = select(['tests/app-e2e/journal.spec.mjs'], appFiles, testFiles);
  assert.equal(sel.repeat, undefined);
});

// OPS-CI속도(V88-C1): 전체 갈래 수는 workflow와 계산 한 곳이 같아야 하고, 한도(추정 20)를 넘지 않아야 한다.
test('전체 갈래 수: workflow의 seq와 MAX_SHARDS가 같고 동시 실행 한도 추정(20) 아래', async () => {
  const {readFileSync} = await import('node:fs');
  const wf = readFileSync('.github/workflows/app-e2e-check.yml', 'utf8');
  const seqs = [...wf.matchAll(/seq -s, 1 (\d+)/g)].map(m => Number(m[1]));
  // 전체는 PR 밖(merge_group·push·밤 정기·수동)에서만 돌고 갈래 수는 workflow의 seq다(CI-PR관련만).
  assert.ok(seqs.length >= 1);
  for (const n of seqs) assert.equal(n, MAX_SHARDS);
  assert.ok(MAX_SHARDS < 20);
});

test('갈래 수: 시간 기록이 있으면 걸린 시간 기준(없는 파일은 평균으로 어림), 기록에 하나도 없으면 파일 수 기준, 언제나 1~MAX', () => {
  const t = {'tests/app-e2e/a.spec.mjs': {tests: 10, seconds: 100}, 'tests/app-e2e/b.spec.mjs': {tests: 10, seconds: 700}};
  const some = specs => ({mode: 'some', specs});
  assert.equal(shardsFor(some(['tests/app-e2e/a.spec.mjs']), t), 1);
  assert.equal(shardsFor(some(['tests/app-e2e/a.spec.mjs', 'tests/app-e2e/b.spec.mjs']), t), 2);
  // 기록에 없는 파일이 끼면 그 파일은 기록의 파일당 평균(400초)으로 어림한다(CC152-A): 100 + 400 = 500초 → 1갈래.
  assert.equal(shardsFor(some(['tests/app-e2e/a.spec.mjs', 'tests/app-e2e/new.spec.mjs']), t), 1);
  // 100 + 700 + 400 = 1200초 → 2갈래, 새 파일 10개 = 100 + 4000초 → 7갈래(고치기 전: 파일 수 기준 1갈래·2갈래로 시간과 무관).
  assert.equal(shardsFor(some(['tests/app-e2e/a.spec.mjs', 'tests/app-e2e/b.spec.mjs', 'tests/app-e2e/new.spec.mjs']), t), 2);
  assert.equal(shardsFor(some(['tests/app-e2e/a.spec.mjs', ...Array.from({length: 10}, (_, i) => `tests/app-e2e/new${i}.spec.mjs`)]), t), 7);
  // 가벼운 시험 여럿에 새 파일 하나: 파일 수(13개 → 3갈래)가 아니라 시간(12×10 + 평균 10 = 130초 → 1갈래)으로 정한다.
  const light = Object.fromEntries(Array.from({length: 12}, (_, i) => [`tests/app-e2e/l${i}.spec.mjs`, {tests: 5, seconds: 10}]));
  assert.equal(shardsFor(some([...Object.keys(light), 'tests/app-e2e/new.spec.mjs']), light), 1);
  // 고른 파일이 기록에 하나도 없으면 전과 같이 파일 수 기준.
  assert.equal(shardsFor(some(Array.from({length: 13}, (_, i) => `tests/app-e2e/n${i}.spec.mjs`)), t), 3);
  assert.equal(shardsFor(some(Array.from({length: 40}, (_, i) => `tests/app-e2e/x${i}.spec.mjs`)), {}), 7);
  const huge = {'tests/app-e2e/h.spec.mjs': {tests: 1, seconds: 999999}};
  assert.equal(shardsFor(some(['tests/app-e2e/h.spec.mjs']), huge), MAX_SHARDS);
});

// CI-사진시험좁히기(2026-12-09 사용자 결정 "무거운 검사(화면 사진 20개)는 화면 PR에만"): 화면 사진 시험은 화면 파일을 고친 PR에서만.
// 영향이 넓어도(full) 화면 파일이 없으면 관련 시험(related)에 사진 시험이 없다.
test('실제 저장소: workflow·시험 도구만 고친 PR → 사진 시험 없음', () => {
  const {appFiles, testFiles} = loadRepo('.');
  assert.ok(testFiles.has(VISUAL_SPEC));
  const wf = select(['.github/workflows/app-e2e-check.yml'], appFiles, testFiles);
  assert.equal(wf.mode, 'full');
  assert.equal(wf.visual, false);
  assert.ok(wf.related.length < 20, `related ${wf.related.length}`);
  assert.ok(!wf.related.includes(VISUAL_SPEC));
  for (const n of WIDE_SPECS) assert.ok(wf.related.includes(`tests/app-e2e/${n}`), n);
  // 사진 시험이 부르지 않는 시험 도구 파일을 고친 경우도 같다.
  const deps = visualDeps(testFiles);
  const other = [...testFiles.keys()].find(f => /^tests\/app-e2e\/helpers\/[^/]+\.mjs$/.test(f) && !deps.has(f));
  assert.ok(other, '사진 시험이 안 부르는 helper가 있어야 이 시험이 뜻이 있음');
  const h = select([other], appFiles, testFiles);
  assert.equal(h.mode, 'full');
  assert.equal(h.visual, false);
  assert.ok(h.related.length && !h.related.includes(VISUAL_SPEC));
  // 같은 계산을 workflow가 쓰는 --has에서도: 사진 시험만 묻는 질문은 false, 다른 시험은 true.
});

test('실제 저장소: 화면 CSS·화면 파일 → 사진 시험 포함', () => {
  const {appFiles, testFiles} = loadRepo('.');
  const css = select(['app/calendar-ui.css'], appFiles, testFiles);
  assert.equal(css.visual, true);
  assert.ok(css.mode === 'full' || css.specs.includes(VISUAL_SPEC));
  // 영향이 넓은 화면 파일(공용 CSS)은 관련 시험에 사진 시험이 들어간다.
  const shared = select(['app/base-ui.css'], appFiles, testFiles);
  assert.equal(shared.mode, 'full');
  assert.equal(shared.visual, true);
  assert.ok(shared.related.includes(VISUAL_SPEC));
  // 기준 사진·사진 시험 파일·브라우저 판이 바뀌는 파일도 화면 파일.
  for (const f of [`${VISUAL_SPEC}-snapshots/home-pc-chromium-linux.png`, VISUAL_SPEC, '.github/actions/setup-playwright/action.yml', 'package.json', 'package-lock.json']) {
    assert.equal(select([f], appFiles, testFiles).visual, true, f);
  }
});

test('실제 저장소: 사진 시험이 부르는 helper를 고치면 사진 시험 포함(import를 따라 계산, 손 목록 아님)', () => {
  const {appFiles, testFiles} = loadRepo('.');
  const deps = visualDeps(testFiles);
  assert.ok(deps.has('tests/app-e2e/helpers/home-entry.mjs'), [...deps].join(','));
  assert.ok(![...deps].some(f => !f.startsWith('tests/app-e2e/')));
  for (const f of deps) {
    const sel = select([f], appFiles, testFiles);
    assert.equal(sel.visual, true, f);
    assert.ok(sel.related.includes(VISUAL_SPEC), f);
  }
  // 층 따라가기: 합성 자료로 두 층 안쪽 파일도 잡는다.
  const t = new Map([[VISUAL_SPEC, "import {a} from './helpers/a.mjs';"], ['tests/app-e2e/helpers/a.mjs', "import {b} from './b.mjs';"], ['tests/app-e2e/helpers/b.mjs', 'export const b = 1;'], ['tests/app-e2e/helpers/c.mjs', 'export const c = 1;']]);
  assert.ok(isVisualFile('tests/app-e2e/helpers/b.mjs', t));
  assert.ok(!isVisualFile('tests/app-e2e/helpers/c.mjs', t));
});

test('문서만 고친 PR → 시험 없음(사진도 없음)·release-notes도 화면 파일 아님', () => {
  const {appFiles, testFiles} = loadRepo('.');
  const docs = select(['docs/roadmap.md', 'AGENTS.md'], appFiles, testFiles);
  assert.equal(docs.mode, 'none');
  assert.equal(docs.visual, false);
  assert.equal(isVisualFile('app/release-notes/20261209-0000-x.json', testFiles), false);
  assert.equal(isVisualFile('app/ARCHITECTURE.md', testFiles), false);
});

test('--has: 사진 시험을 뺀 전체에서는 사진 시험만 묻는 질문이 false, 나머지는 true', async () => {
  const {spawnSync} = await import('node:child_process');
  const {mkdtempSync, writeFileSync} = await import('node:fs');
  const {tmpdir} = await import('node:os');
  const dir = mkdtempSync(`${tmpdir()}/e2e-has-`);
  const file = `${dir}/sel.json`;
  const has = (sel, ...specs) => {
    writeFileSync(file, JSON.stringify(sel));
    return spawnSync('node', ['scripts/ci/e2e-select.mjs', '--has', file, ...specs], {encoding: 'utf8'}).stdout;
  };
  assert.equal(has({mode: 'full', specs: [], visual: false}, VISUAL_SPEC), 'false');
  assert.equal(has({mode: 'full', specs: [], visual: false}, 'tests/app-e2e/model.spec.mjs'), 'true');
  assert.equal(has({mode: 'full', specs: [], visual: true}, VISUAL_SPEC), 'true');
});

// CI-사용지도(2026-12-09 사용자 결정, 요청 #3852 2번): 공용 부품·속·관련 시험 못 찾음 → 사용 지도에서 그 파일을 실제로 불러온 시험만.
const {usageState, mergeShards, USAGE_MAX_COMMITS} = await import('../scripts/ci/e2e-usage.mjs');
const usageTests = new Map([
  ...tests,
  ['tests/app-e2e/hub-user.spec.mjs', "test('hub', () => {});"],
  ['tests/app-e2e/hub-node.spec.mjs', "import {h} from '../../app/hub.mjs';"],
]);
const usageMap = (over = {}) => mergeShards([
  {version: 1, shard: 1, total: 2, uses: {
    'tests/app-e2e/hub-user.spec.mjs': ['app/hub.mjs', 'app/hub-core.mjs', 'app/index.html'],
    'tests/app-e2e/basket.spec.mjs': ['app/basket.js', 'app/lonely-thing.js', 'app/index.html'],
  }},
  {version: 1, shard: 2, total: 2, uses: {'tests/app-e2e/calendar-month.spec.mjs': ['app/calendar.js', 'app/index.html', 'app/menu-back.js']}},
], {total: 2, sha: 'a'.repeat(40), knownApp: [...app.keys()], knownSpecs: [...usageTests.keys()].filter(f => f.endsWith('.spec.mjs')), createdAt: 'x', ...over});

test('사용 지도 있음 + 공용 부품(많은 파일이 함께 씀) → 지도에서 그 파일을 불러온 시험만(+ node에서 import하는 시험)', () => {
  const sel = select(['app/hub.mjs'], app, usageTests, usageState(usageMap(), 0));
  assert.equal(sel.mode, 'some');
  assert.deepEqual(sel.specs, ['tests/app-e2e/hub-node.spec.mjs', 'tests/app-e2e/hub-user.spec.mjs']);
  assert.match(sel.reasons.at(-1), /공용 부품 → 사용 지도로 시험 2개\(지도 1\)/);
  // 공용 부품의 속(정적 import): 지도에서 그 파일을 부른 시험 + 그 속을 node에서 (hub.mjs를 거쳐) 부르는 시험.
  const core = select(['app/hub-core.mjs'], app, usageTests, usageState(usageMap(), 0));
  assert.equal(core.mode, 'some');
  assert.deepEqual(core.specs, ['tests/app-e2e/hub-node.spec.mjs', 'tests/app-e2e/hub-user.spec.mjs']);
  assert.match(core.reasons.at(-1), /app\/hub\.mjs의 속.*사용 지도로/);
});

test('사용 지도 있음 + 관련 시험을 못 찾음 → 지도에서 그 파일을 불러온 시험', () => {
  const sel = select(['app/lonely-thing.js'], app, usageTests, usageState(usageMap(), 0));
  assert.equal(sel.mode, 'some');
  assert.deepEqual(sel.specs, ['tests/app-e2e/basket.spec.mjs']);
});

test('사용 지도 없음·덜 모임·오래됨·이력에 없음 → 전과 같이 전체(이유에 지도 상태)', () => {
  assert.equal(select(['app/hub.mjs'], app, usageTests, null).mode, 'full');
  assert.equal(select(['app/hub.mjs'], app, usageTests, usageState(null)).mode, 'full');
  const partial = mergeShards([{version: 1, shard: 1, total: 2, uses: {}}], {total: 2, sha: 'b'.repeat(40), knownApp: [], knownSpecs: []});
  assert.equal(partial.complete, false);
  const p = select(['app/hub.mjs'], app, usageTests, usageState(partial, 0));
  assert.equal(p.mode, 'full');
  assert.match(p.reasons.at(-1), /덜 모임\(갈래 1\/2\)/);
  const old = select(['app/hub.mjs'], app, usageTests, usageState(usageMap(), USAGE_MAX_COMMITS + 1));
  assert.equal(old.mode, 'full');
  assert.match(old.reasons.at(-1), /오래됨/);
  assert.equal(select(['app/hub.mjs'], app, usageTests, usageState(usageMap(), USAGE_MAX_COMMITS)).mode, 'some');
  assert.equal(select(['app/hub.mjs'], app, usageTests, usageState(usageMap(), null)).mode, 'full');
});

test('사용 지도에 없는 새 파일 → 전체, 지도에서도 부른 시험이 없으면 전체', () => {
  const appNew = new Map([...app, ['app/brand-new.js', 'export const n = 1;']]);
  const sel = select(['app/brand-new.js'], appNew, usageTests, usageState(usageMap(), 0));
  assert.equal(sel.mode, 'full');
  assert.match(sel.reasons.at(-1), /사용 지도에 없는 새 파일/);
  // 지도를 만들 때 있었지만 어느 시험도 부르지 않은 파일 + 이름으로도 못 찾음 → 전체.
  const none = select(['app/lonely-thing.js'], app, usageTests, usageState(usageMap({}), 0));
  assert.equal(none.mode, 'some'); // basket.spec이 지도에 있음(위)
  const empty = mergeShards([{version: 1, shard: 1, total: 1, uses: {}}], {total: 1, sha: 'c'.repeat(40), knownApp: [...app.keys()], knownSpecs: []});
  const e = select(['app/lonely-thing.js'], app, usageTests, usageState(empty, 0));
  assert.equal(e.mode, 'full');
  assert.match(e.reasons.at(-1), /부른 시험이 없음/);
});

test('사용 지도가 있어도 FULL_PATTERNS·첫 화면이 부르는 파일·앱 시작 때 붙는 파일·시작 파일의 속은 전체', () => {
  const st = usageState(usageMap(), 0);
  for (const file of ['app/base-ui.css', 'app/app-router.js', 'app/view-loader.js', 'app/menu-back.js', 'tests/app-e2e/helpers/basket-kind.mjs', '.github/workflows/app-e2e-check.yml']) {
    assert.equal(select([file], app, usageTests, st).mode, 'full', file);
  }
  // 시작 파일(menu-back.js)의 속 menu-core.js: 지도에 없어도 이름 맞는 시험 하나로 줄지 않고 전체(OPS-시험선택구멍 그대로).
  const core = select(['app/menu-core.js'], app, usageTests, st);
  assert.equal(core.mode, 'full');
  assert.match(core.reasons.at(-1), /menu-back\.js의 속/);
});

// MAIN-고침 #3910: 공용 부품이 아닌 화면 파일(이름으로 관련 시험을 찾은 경우)도 지도에서 그 파일을 실제로 부른 시험을 더한다.
// 고치기 전: 이름으로 찾은 시험만 골라, 파일 이름을 부르지 않고 화면을 여는 시험(예: 글 보기 ⋯ 메뉴를 보는 시험)이 빠져 main에서 깨졌다.
test('사용 지도 있음 + 이름으로 관련 시험을 찾은 화면 파일 → 지도에서 그 파일을 불러온 시험도 함께', () => {
  const withOther = new Map([...usageTests, ['tests/app-e2e/drag-menu-copy.spec.mjs', "test('menu', () => {});"]]);
  const map = mergeShards([
    {version: 1, shard: 1, total: 1, uses: {
      'tests/app-e2e/drag-menu-copy.spec.mjs': ['app/calendar.js', 'app/calendar-drag.js', 'app/index.html'],
      'tests/app-e2e/calendar-month.spec.mjs': ['app/calendar.js', 'app/calendar-drag.js', 'app/index.html'],
    }},
  ], {total: 1, sha: 'd'.repeat(40), knownApp: [...app.keys()], knownSpecs: [...withOther.keys()].filter(f => f.endsWith('.spec.mjs')), createdAt: 'x'});
  const sel = select(['app/calendar-drag.js'], app, withOther, usageState(map, 0));
  assert.equal(sel.mode, 'some');
  assert.deepEqual(sel.specs, ['tests/app-e2e/calendar-drag-move.spec.mjs', 'tests/app-e2e/calendar-month.spec.mjs', 'tests/app-e2e/drag-menu-copy.spec.mjs', 'tests/app-e2e/model.spec.mjs']);
  assert.match(sel.reasons.at(-1), /사용 지도 \+1/);
  // 지도가 없으면 전과 같이 이름으로 찾은 시험만.
  assert.deepEqual(select(['app/calendar-drag.js'], app, withOther, null).specs, ['tests/app-e2e/calendar-drag-move.spec.mjs', 'tests/app-e2e/calendar-month.spec.mjs', 'tests/app-e2e/model.spec.mjs']);
});

// CI-지도포화(CC152-A): 앱이 쉬는 틈에 미리 받아 두는 화면 프로그램은 거의 모든 시험이 '받은' 것으로 지도에 적힌다.
// 고치기 전: 그런 파일 하나를 고치면 지도가 시험 1,000개 넘게 더해 PR이 사실상 전체를 돌았다(지도가 없을 때보다 오히려 많이).
{
  const {USAGE_SATURATED, USAGE_SATURATED_MIN, usageSaturated, WIDE_SPECS, prPlan} = await import('../scripts/ci/e2e-select.mjs');
  const many = Array.from({length: 400}, (_, i) => `tests/app-e2e/bulk-${String(i).padStart(3, '0')}.spec.mjs`);
  const bigTests = new Map([...usageTests, ...many.map(f => [f, "test('x', () => {});"]), ...WIDE_SPECS.map(n => [`tests/app-e2e/${n}`, "test('w', () => {});"])]);
  // warmed = 시험 400개 모두가 받는 파일(포화), 그중 hub.mjs(공용 부품)·calendar-drag.js(이름으로 찾는 화면 파일)·lonely-thing.js(관련 시험 못 찾음).
  // 절반 아래(150개)만 받는 파일은 포화가 아니다.
  const bigMap = (files, n = many.length) => mergeShards([
    {version: 1, shard: 1, total: 1, uses: Object.fromEntries([
      ...many.map((f, i) => [f, i < n ? [...files, 'app/index.html'] : ['app/index.html']]),
      ['tests/app-e2e/hub-user.spec.mjs', ['app/hub.mjs', 'app/index.html']],
    ])},
  ], {total: 1, sha: 'e'.repeat(40), knownApp: [...app.keys()], knownSpecs: [...bigTests.keys()].filter(f => f.endsWith('.spec.mjs')), createdAt: 'x'});

  test('지도 포화: 문턱 — 시험 수와 몫을 둘 다 넘을 때만', () => {
    const u = {ok: true, specTotal: 1000};
    assert.equal(usageSaturated(u, 1000 * USAGE_SATURATED), true);
    assert.equal(usageSaturated(u, 1000 * USAGE_SATURATED - 1), false);
    assert.equal(usageSaturated({ok: true, specTotal: USAGE_SATURATED_MIN - 1}, USAGE_SATURATED_MIN - 1), false, '작은 지도는 몫이 100%여도 전과 같이');
    assert.equal(usageSaturated({ok: false, specTotal: 1000}, 1000), false);
    assert.equal(usageSaturated(null, 1000), false);
  });

  test('지도 포화: 거의 모든 시험이 받는 공용 부품 → 지도 몫을 빼고 이름·node import로 찾은 시험 + 대표 시험(영향이 넓음), 전체는 merge 줄', () => {
    const sel = select(['app/hub.mjs'], app, bigTests, usageState(bigMap(['app/hub.mjs']), 0));
    assert.equal(sel.mode, 'full', '영향이 넓음 표시(지도 없음과 같은 길)');
    assert.ok(sel.related.length < 20, `관련 시험 ${sel.related.length}개`);
    assert.ok(!sel.related.some(s => many.includes(s)), '지도만으로 걸린 시험은 PR에서 돌지 않는다');
    for (const n of WIDE_SPECS) assert.ok(sel.related.includes(`tests/app-e2e/${n}`), n);
    assert.ok(sel.related.includes('tests/app-e2e/hub-node.spec.mjs'), 'node에서 import하는 시험은 그대로');
    assert.match(sel.reasons.join('\n'), /사용 지도가 가르지 못함\(시험 40[01]\/40[01]개가 받는 파일\)/);
    // PR 칸: 관련 시험만, 전체 아님(전체는 merge 줄이 판정).
    const plan = prPlan(sel);
    assert.equal(plan.e2e, 'true'); assert.equal(plan.full, 'false');
    // 지도가 없을 때와 같은 시험 묶음이다(지도가 포화면 지도 없음보다 더 돌지도 덜 돌지도 않는다).
    assert.deepEqual(sel.related, select(['app/hub.mjs'], app, bigTests, null).related);
  });

  test('지도 포화: 이름으로 찾은 화면 파일 → 이름으로 찾은 시험은 그대로 + 대표 시험, 지도 몫은 더하지 않음', () => {
    const sel = select(['app/calendar-drag.js'], app, bigTests, usageState(bigMap(['app/calendar-drag.js']), 0));
    assert.equal(sel.mode, 'full');
    for (const s of ['tests/app-e2e/calendar-drag-move.spec.mjs', 'tests/app-e2e/calendar-month.spec.mjs', 'tests/app-e2e/model.spec.mjs']) assert.ok(sel.related.includes(s), s);
    for (const n of WIDE_SPECS) assert.ok(sel.related.includes(`tests/app-e2e/${n}`), n);
    assert.ok(!sel.related.some(s => many.includes(s)));
  });

  test('지도 포화: 관련 시험을 못 찾은 파일도 같은 길(대표 시험, 전체는 merge 줄)', () => {
    const sel = select(['app/lonely-thing.js'], app, bigTests, usageState(bigMap(['app/lonely-thing.js']), 0));
    assert.equal(sel.mode, 'full');
    for (const n of WIDE_SPECS) assert.ok(sel.related.includes(`tests/app-e2e/${n}`), n);
    assert.ok(!sel.related.some(s => many.includes(s)));
  });

  test('지도 포화 아님: 절반 아래 시험만 받는 파일은 전과 같이 지도대로 모두 돈다', () => {
    const sel = select(['app/hub.mjs'], app, bigTests, usageState(bigMap(['app/hub.mjs'], 150), 0));
    assert.equal(sel.mode, 'some');
    assert.equal(sel.specs.filter(s => many.includes(s)).length, 150);
  });

  test('지도 포화여도 merge 줄·main은 이 계산을 쓰지 않고 늘 전체(workflow 글)', async () => {
    const {readFileSync} = await import('node:fs');
    const wf = readFileSync('.github/workflows/app-e2e-check.yml', 'utf8');
    assert.match(wf, /if \[ "\$EVENT_NAME" != "pull_request" \]; then[\s\S]*?echo "e2e=true"; echo "full=true"; echo "shards=\[\$\(seq -s, 1 16\)\]"; echo "specs=tests\/app-e2e"/);
  });
}

test('사용 지도 뒤에 생긴 시험 파일은 지도로 고를 때 함께 돈다', () => {
  const withNew = new Map([...usageTests, ['tests/app-e2e/brand-new.spec.mjs', "test('n', () => {});"]]);
  const sel = select(['app/hub.mjs'], app, withNew, usageState(usageMap(), 0));
  assert.ok(sel.specs.includes('tests/app-e2e/brand-new.spec.mjs'));
  assert.match(sel.reasons.at(-1), /지도 뒤 새 시험 1/);
});

test('사용 지도: workflow가 모으는 갈래 수(merge 인자)도 MAX_SHARDS와 같다', async () => {
  const {readFileSync} = await import('node:fs');
  const wf = readFileSync('.github/workflows/app-e2e-check.yml', 'utf8');
  const m = wf.match(/e2e-usage\.mjs merge \S+ (\d+) /);
  assert.ok(m);
  assert.equal(Number(m[1]), MAX_SHARDS);
  // 기록기는 usage=true일 때만 붙는다(PR 실행에는 빈칸).
  assert.match(wf, /NODE_OPTIONS: \$\{\{ needs\.changes\.outputs\.usage == 'true' && format\('--require \{0\}\/scripts\/ci\/e2e-usage-preload\.cjs'/);
  assert.match(wf, /usage-map:\n[\s\S]*?continue-on-error: true/);
});

// CI-반복좁히기(CIS1, 2026-12-10, 요청 #3691): 20번 반복은 파일 안에서 이 PR이 고친 시험만(test 호출 안쪽만 고쳤을 때).
// 시험 밖 줄·새 파일·serial·지운 시험·괄호를 못 맞춘 파일은 전처럼 파일 전체(덜 돌리지 않는 쪽으로 떨어진다).
const NARROW_SRC = [
  "import { test, expect } from '@playwright/test';", // 1
  'const helper = x => x + 1;', // 2
  "test('a', async () => {", // 3
  '  expect(helper(1)).toBe(2);', // 4
  '});', // 5
  'for (const w of [390, 1280]) test(`b ${w} ${"(" + \')\'}`, async () => {', // 6
  '  const re = /[)(]+\\//g; // ) 주석 속 괄호', // 7
  '  /* ( */ expect(`${w}`.replace(re, "")).toBeTruthy();', // 8
  '});', // 9
  "test('c', async () => {", // 10
  '  expect(1).toBe(1);', // 11
  '});', // 12
].join('\n');
const NARROW_SPEC = 'tests/app-e2e/narrow.spec.mjs';
const narrowList = {errors: [], suites: [{title: NARROW_SPEC, file: NARROW_SPEC, specs: [
  {title: 'a', file: NARROW_SPEC, line: 3, column: 1, tests: [{}]},
  {title: 'b 390', file: NARROW_SPEC, line: 6, column: 30, tests: [{}]},
  {title: 'b 1280', file: NARROW_SPEC, line: 6, column: 30, tests: [{}]},
  {title: 'c', file: NARROW_SPEC, line: 10, column: 1, tests: [{}]},
], suites: []}]};
const narrowLister = () => ({status: 0, stdout: JSON.stringify(narrowList), stderr: ''});
const diffOf = (hunks, {created = false} = {}) => [
  `diff --git a/${NARROW_SPEC} b/${NARROW_SPEC}`, created ? '--- /dev/null' : `--- a/${NARROW_SPEC}`, `+++ b/${NARROW_SPEC}`, ...hunks.map(h => `${h}\n+x`),
].join('\n');

test('callEndLine: 문자열·템플릿·정규식·주석 속 괄호를 건너뛰고 test 호출이 끝나는 줄을 찾는다', async () => {
  const {callEndLine} = await import('../scripts/ci/e2e-select.mjs');
  assert.equal(callEndLine(NARROW_SRC, 3, 1), 5);
  assert.equal(callEndLine(NARROW_SRC, 6, 30), 9);
  assert.equal(callEndLine(NARROW_SRC, 10, 1), 12);
  assert.equal(callEndLine("test('x', () => {", 1, 1), null); // 짝이 안 맞으면 null(→ 전체)
});

test('repeatPlan: 시험 안쪽만 고쳤으면 그 시험(반복문 폭별 포함)만 파일:줄로 반복한다', async () => {
  const {planRepeat} = await import('../scripts/ci/e2e-select.mjs');
  const files = new Map([[NARROW_SPEC, NARROW_SRC]]);
  const one = planRepeat([NARROW_SPEC], files, narrowLister, diffOf(['@@ -8 +8 @@']));
  assert.deepEqual(one.repeat.map(p => p.filter), [`${NARROW_SPEC}:6`]);
  assert.equal(one.notes[0].tests, 2);
  assert.equal(one.notes[0].all, 4);
  const two = planRepeat([NARROW_SPEC], files, narrowLister, diffOf(['@@ -4 +4 @@', '@@ -11,0 +11,1 @@']));
  assert.deepEqual(two.repeat.map(p => p.filter), [`${NARROW_SPEC}:3 ${NARROW_SPEC}:10`]);
  // 시험 안쪽에서 줄만 지운 경우도 그 시험만.
  assert.deepEqual(planRepeat([NARROW_SPEC], files, narrowLister, diffOf(['@@ -5,1 +4,0 @@'])).repeat.map(p => p.filter), [`${NARROW_SPEC}:3`]);
});

test('repeatPlan: 시험 밖 줄·새 파일·시험 사이 지우기·serial·diff 없음이면 파일 전체(전과 같음)', async () => {
  const {planRepeat} = await import('../scripts/ci/e2e-select.mjs');
  const files = new Map([[NARROW_SPEC, NARROW_SRC]]);
  const whole = diff => planRepeat([NARROW_SPEC], files, narrowLister, diff).repeat.map(p => p.filter);
  assert.deepEqual(whole(diffOf(['@@ -2 +2 @@'])), [NARROW_SPEC]); // 도움 함수
  assert.deepEqual(whole(diffOf(['@@ -1 +1 @@'])), [NARROW_SPEC]); // import
  assert.deepEqual(whole(diffOf(['@@ -4 +4 @@', '@@ -2 +2 @@'])), [NARROW_SPEC]); // 안쪽 + 바깥
  assert.deepEqual(whole(diffOf(['@@ -6,3 +5,0 @@'])), [NARROW_SPEC]); // 시험 사이(경계)에서 지움
  assert.deepEqual(whole(diffOf(['@@ -0,0 +1,12 @@'], {created: true})), [NARROW_SPEC]); // 새 파일
  assert.deepEqual(whole(''), [NARROW_SPEC]); // diff에 그 파일이 없음
  assert.deepEqual(whole(null), [NARROW_SPEC]); // diff를 안 줌(옛 호출)
  const serial = new Map([[NARROW_SPEC, NARROW_SRC + "\ntest.describe.configure({ mode: 'serial' });"]]);
  assert.deepEqual(planRepeat([NARROW_SPEC], serial, narrowLister, diffOf(['@@ -8 +8 @@'])).repeat.map(p => p.filter), [NARROW_SPEC]);
});

test('repeatPlan: 큰 파일에 시험 몇 개를 더한 PR은 24갈래 대신 1갈래(칸 절약)', async () => {
  const {planRepeat, MAX_REPEAT_PARTS} = await import('../scripts/ci/e2e-select.mjs');
  const spec = 'tests/app-e2e/big.spec.mjs';
  const lines = [];
  const specs = [];
  for (let i = 0; i < 300; i++) { lines.push(`test('t${i}', async () => {`, '  await 1;', '});'); specs.push({title: `t${i}`, file: spec, line: i * 3 + 1, column: 1, tests: [{}]}); }
  const lister = () => ({status: 0, stdout: JSON.stringify({errors: [], suites: [{title: spec, file: spec, specs, suites: []}]}), stderr: ''});
  const files = new Map([[spec, lines.join('\n')]]);
  const before = planRepeat([spec], files, lister);
  assert.equal(before.repeat.length, MAX_REPEAT_PARTS);
  const diff = [`diff --git a/${spec} b/${spec}`, `--- a/${spec}`, `+++ b/${spec}`, '@@ -899,0 +898,3 @@', '+x'].join('\n');
  const after = planRepeat([spec], files, lister, diff);
  assert.equal(after.repeat.length, 1);
  assert.equal(after.repeat[0].filter, `${spec}:898`);
});

test('repeatPlan: 시험 사이에 빈 줄과 함께 새 시험을 더한 PR도 새 시험만(빈 줄·한 줄 주석은 동작을 바꾸지 않음)', async () => {
  const {planRepeat} = await import('../scripts/ci/e2e-select.mjs');
  const src = NARROW_SRC + '\n\n// 새 시험\ntest(\'d\', async () => {\n  expect(2).toBe(2);\n});';
  const list = structuredClone(narrowList);
  list.suites[0].specs.push({title: 'd', file: NARROW_SPEC, line: 15, column: 1, tests: [{}]});
  const lister = () => ({status: 0, stdout: JSON.stringify(list), stderr: ''});
  const files = new Map([[NARROW_SPEC, src]]);
  const added = [`diff --git a/${NARROW_SPEC} b/${NARROW_SPEC}`, `--- a/${NARROW_SPEC}`, `+++ b/${NARROW_SPEC}`,
    '@@ -12,0 +13,5 @@', '+', '+// 새 시험', "+test('d', async () => {", '+  expect(2).toBe(2);', '+});'].join('\n');
  assert.deepEqual(planRepeat([NARROW_SPEC], files, lister, added).repeat.map(p => p.filter), [`${NARROW_SPEC}:15`]);
  // 같은 빈 줄이라도 기존 줄을 바꾼 hunk(더하기만이 아님)면 전체.
  const changed = [`diff --git a/${NARROW_SPEC} b/${NARROW_SPEC}`, `--- a/${NARROW_SPEC}`, `+++ b/${NARROW_SPEC}`,
    '@@ -2,1 +2,1 @@', '-const helper = x => x + 1;', '+', '@@ -12,0 +15,3 @@', "+test('d', async () => {", '+  expect(2).toBe(2);', '+});'].join('\n');
  assert.deepEqual(planRepeat([NARROW_SPEC], files, lister, changed).repeat.map(p => p.filter), [NARROW_SPEC]);
});

test('repeatPlan: 시험 밖 템플릿 글 안에 더한 빈 줄·주석 모양 줄은 자료가 바뀐 것이라 전체', async () => {
  const {planRepeat, codeLineStarts} = await import('../scripts/ci/e2e-select.mjs');
  const src = ["const FIXTURE = `<div>", '', '// 글자', '</div>`;', "test('a', async () => {", '  expect(FIXTURE).toBeTruthy();', '});'].join('\n');
  assert.deepEqual([...codeLineStarts(src)], [1, 5, 6, 7]);
  const list = {errors: [], suites: [{title: NARROW_SPEC, file: NARROW_SPEC, specs: [{title: 'a', file: NARROW_SPEC, line: 5, column: 1, tests: [{}]}], suites: []}]};
  const lister = () => ({status: 0, stdout: JSON.stringify(list), stderr: ''});
  const diff = [`diff --git a/${NARROW_SPEC} b/${NARROW_SPEC}`, `--- a/${NARROW_SPEC}`, `+++ b/${NARROW_SPEC}`, '@@ -1,0 +2,2 @@', '+', '+// 글자'].join('\n');
  assert.deepEqual(planRepeat([NARROW_SPEC], new Map([[NARROW_SPEC, src]]), lister, diff).repeat.map(p => p.filter), [NARROW_SPEC]);
});

// CI-PR관련만(2026-12-18 사용자 결정): 준비됨 PR도 관련 시험만, 전체는 merge 줄(merge_group)에서 한 번.
// 고치기 전: 준비됨 PR이 공용 부품·workflow·시험 도구를 고치면 PR에서 전체(16갈래)를 돌고 merge 줄에서 또 돌았다.
test('준비됨 PR도 관련 시험만: 영향이 넓은 파일을 고쳐도 PR 계획은 full=false·고른 파일 목록', () => {
  const {appFiles, testFiles} = loadRepo('.');
  const all = [...testFiles.keys()].filter(f => /^tests\/app-e2e\/[^/]+\.spec\.mjs$/.test(f));
  for (const file of ['.github/workflows/app-e2e-check.yml', 'app/base-ui.css', 'app/app-router.js', 'app/index.html', 'tests/app-e2e/helpers/home-entry.mjs', 'package.json']) {
    const sel = select([file], appFiles, testFiles);
    assert.equal(sel.mode, 'full', file);
    const plan = prPlan(sel, {draft: false});
    assert.equal(plan.full, 'false', file);
    assert.equal(plan.e2e, 'true', file);
    const specs = plan.specs.split(' ');
    assert.ok(!specs.includes('tests/app-e2e'), file);
    for (const s of specs) assert.ok(testFiles.has(s), s);
    for (const n of WIDE_SPECS) assert.ok(specs.includes(`tests/app-e2e/${n}`), `${file}: ${n}`);
    assert.ok(specs.length < all.length / 5, `${file}: ${specs.length}/${all.length}`);
    assert.ok(JSON.parse(plan.shards).length < MAX_SHARDS, `${file}: ${plan.shards}`);
  }
});

test('영향이 넓은 파일과 다른 파일을 함께 고치면 뒤에 오는 파일의 관련 시험도 빠지지 않는다', () => {
  for (const changed of [['app/base-ui.css', 'app/basket.js'], ['app/basket.js', 'app/base-ui.css']]) {
    const sel = select(changed, app, tests);
    assert.equal(sel.mode, 'full');
    assert.ok(sel.related.includes('tests/app-e2e/basket.spec.mjs'), changed.join());
  }
  // 이름으로 부르는 시험이 많지 않으면 그 시험들도 함께 돈다.
  assert.ok(select(['tests/app-e2e/helpers/basket-kind.mjs'], app, tests).related.includes('tests/app-e2e/basket.spec.mjs'));
  // 거의 모든 시험이 부르는 도구는 대표 시험만(이름 대응을 쓰면 PR에서 다시 전체가 된다).
  const many = new Map([...tests, ['tests/app-e2e/helpers/all.mjs', 'export const a = 1;'], [`tests/app-e2e/${WIDE_SPECS[0]}`, "test('w', () => {});"],
    ...Array.from({length: WIDE_MAX_SPECS + 1}, (_, i) => [`tests/app-e2e/m${i}.spec.mjs`, "import {a} from './helpers/all.mjs';"])]);
  const wide = select(['tests/app-e2e/helpers/all.mjs'], app, many);
  assert.deepEqual(wide.related, [`tests/app-e2e/${WIDE_SPECS[0]}`]);
  assert.match(wide.reasons.at(-1), /너무 많아 대표 시험만/);
});

// 요청 #4954: 목록 읽기 파일을 고친 PR은 받는 양을 재는 시험을 꼭 함께 돈다(파일 이름을 부르지 않고 화면을 여는 시험이라 자동 계산으로는 빠진다).
test('목록을 읽는 파일을 고치면 바이트 예산 시험이 돈다', () => {
  const {appFiles, testFiles} = loadRepo('.');
  for (const name of ['report-list-read.js', 'basket-data.js', 'note-folders-data.js', 'library-folder-data.js', 'view-first-reads.mjs', 'diary-onedrive.js']) {
    const sel = select([`app/${name}`], appFiles, testFiles);
    assert.ok((sel.mode === 'full' ? sel.related : sel.specs).includes('tests/app-e2e/egress-budget.spec.mjs'), name);
  }
  const later = select(['app/list-sync.mjs'], new Map([...app, ['app/list-sync.mjs', 'export const a = 1;']]), new Map([...tests, ['tests/app-e2e/egress-budget.spec.mjs', "test('b', () => {});"]]));
  assert.ok((later.mode === 'full' ? later.related : later.specs).includes('tests/app-e2e/egress-budget.spec.mjs'));
});

// CC151-E: matrix가 256칸을 넘으면 GitHub가 반복 검사를 통째로 실패시킨다. 넘으면 짧은 갈래를 한 칸에 묶는다(횟수·시험은 그대로).
// cells = 묶기 전 칸 수. 짧은 파일(1칸)과 긴 파일(여러 갈래)을 섞어 만든다.
const repeatCase = (cells, {long = 0} = {}) => {
  const targets = [];
  const counts = new Map();
  const narrow = new Map();
  let left = cells;
  const add = (tests) => {
    const spec = `tests/app-e2e/f${String(targets.length).padStart(3, '0')}.spec.mjs`;
    targets.push(spec);
    counts.set(spec, tests);
    return spec;
  };
  for (let i = 0; i < long && left > 0; i++) { const parts = Math.min(24, left); add(parts * 10); left -= parts; }
  for (let i = 0; left > 0; i++, left--) {
    const spec = add(1 + (i % 10));
    if (i % 7 === 3) narrow.set(spec, {lines: [3 + i, 900 + i], tests: 1 + (i % 10)});
  }
  return {targets, counts, narrow};
};
// 칸들이 대상(파일 또는 파일:줄)을 하나도 빠뜨리거나 겹치지 않는지: 대상마다 갈래 1..total이 정확히 한 번씩.
const assertCovered = ({targets, narrow}, repeat) => {
  const seen = new Map();
  for (const cell of repeat) {
    for (const t of cell.filter.split(' ')) {
      const list = seen.get(t) || [];
      list.push(`${cell.shard}/${cell.total}`);
      seen.set(t, list);
    }
    assert.match(cell.filter, /^(tests\/app-e2e\/[A-Za-z0-9._-]+\.spec\.mjs(:[0-9]+)?)( tests\/app-e2e\/[A-Za-z0-9._-]+\.spec\.mjs(:[0-9]+)?)*$/);
  }
  const want = targets.flatMap(s => narrow.has(s) ? narrow.get(s).lines.map(l => `${s}:${l}`) : [s]);
  assert.deepEqual([...seen.keys()].sort(), want.sort());
  for (const [t, parts] of seen) {
    const total = Number(parts[0].split('/')[1]);
    assert.deepEqual([...parts].sort(), Array.from({length: total}, (_, i) => `${i + 1}/${total}`).sort(), t);
  }
};

test('repeatPlan: 0·1·256·257·600칸에서 시험이 빠지거나 겹치지 않고 256칸·시간 제한 안', async () => {
  const {repeatPlan, REPEAT_COUNT, SECONDS_PER_RUN, SETUP_MINUTES, MAX_PART_TIMEOUT_MINUTES} = await import('../scripts/ci/e2e-select.mjs');
  assert.equal(REPEAT_COUNT, 20);
  for (const [cells, long] of [[0, 0], [1, 0], [256, 0], [257, 0], [600, 0], [256, 3], [257, 3], [600, 25], [600, 10]]) {
    const c = repeatCase(cells, {long});
    const {repeat, notes} = repeatPlan(c.targets, c.counts, c.narrow);
    const name = `${cells}칸(긴 파일 ${long})`;
    assert.ok(repeat.length <= 256, `${name}: ${repeat.length}`);
    // 256칸 이하는 전과 똑같이 나눈다(묶지 않음).
    if (cells <= 256) assert.equal(repeat.length, cells, name);
    else assert.ok(repeat.length < cells, name);
    assertCovered(c, repeat);
    assert.equal(notes.length, c.targets.length, name);
    // 칸마다 예상 시간이 그 칸의 시간 제한 안.
    const testsOf = new Map(notes.map(n => [n.spec, n.tests]));
    for (const cell of repeat) {
      const specs = [...new Set(cell.filter.split(' ').map(t => t.replace(/:\d+$/, '')))];
      const minutes = specs.reduce((sum, s) => sum + Math.ceil((testsOf.get(s) * REPEAT_COUNT) / cell.total), 0) * SECONDS_PER_RUN / 60;
      assert.ok(cell.timeout <= MAX_PART_TIMEOUT_MINUTES && minutes * 1.5 + SETUP_MINUTES <= cell.timeout, `${name}: ${minutes}분 / 제한 ${cell.timeout}분`);
    }
  }
});

test('repeatPlan: 어떤 묶기로도 256칸 안에 시간 제한을 못 지키면 조용히 덜 돌리지 않고 실패', async () => {
  const {repeatPlan} = await import('../scripts/ci/e2e-select.mjs');
  const c = repeatCase(24 * 300, {long: 300});
  assert.throws(() => repeatPlan(c.targets, c.counts, c.narrow), /256칸/);
});
