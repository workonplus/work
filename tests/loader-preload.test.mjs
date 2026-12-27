// PERF-첫로딩 P3·P4: loader-v2.js·view-loader.js의 미리 받기(modulepreload) 목록 검사.
// - 적힌 파일은 모두 저장소에 있고, 같은 loader가 실제로 import()하거나 그 정적 import 사슬 안에 든 파일이다(쓰지 않는 파일을 받지 않음).
// - P4: 소스 목록에는 뿌리만 적는다(/*static-chain*/). Pages 빌드(scripts/build-pages.mjs fillStaticChains)가 정적 사슬 전체를 채우고,
//   빌드 결과 검사는 scripts/build-pages-repo.test.mjs(빌드 도구가 있는 pages-build-check)에서 한다. 이 시험은 도구 없이 소스만 본다.
// - 기능 모듈 미리 받기는 로그인 확인(if(!authenticated)) 뒤에만 있다. 그 앞에는 로그인 확인에 쓰는 파일만(그 파일들은 정적 import 없음 → 빌드 뒤에도 같음).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {posix} from 'node:path';

const read = file => readFileSync(new URL('../app/' + file, import.meta.url), 'utf8');
const loader = read('loader-v2.js');
const views = read('view-loader.js');
// 경로는 app/ 기준(하위 폴더 모듈 app/brand/brand.mjs → 'brand/brand.mjs'), 부르는 파일 자리에서 푼다.
const staticImports = file => [...read(file).matchAll(/^\s*(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.\.?\/[^'"]+)['"]/gm)].map(m => posix.normalize(posix.join(posix.dirname(file), m[1])));
function closure(file, seen = new Set()) {
  for (const dep of staticImports(file)) if (!seen.has(dep)) { seen.add(dep); closure(dep, seen); }
  return seen;
}
const listsOf = source => [...source.matchAll(/(?:preload\(|:)\/\*static-chain\*\/\[([^\]]*)\]/g)].map(m => ({at: m.index, files: [...m[1].matchAll(/'\.\/([^'?]+)[^']*'/g)].map(x => x[1])}));
const lists = listsOf(loader);
const imported = [...loader.matchAll(/import\('\.\/([^']+)'\)/g)].map(m => m[1]);
test('미리 받기 목록은 loader가 실제로 부르는 파일과 그 정적 사슬뿐이다', () => {
  assert.ok(lists.length >= 3);
  const reachable = new Set(imported);
  for (const file of imported) for (const dep of closure(file)) reachable.add(dep);
  for (const {files} of lists) for (const file of files) {
    assert.ok(existsSync(new URL('../app/' + file, import.meta.url)), file + ' 없음');
    assert.ok(reachable.has(file), file + '은 loader가 부르지 않는 파일');
  }
});

test('소스 목록은 뿌리만 적는다(사슬은 빌드가 채움)', () => {
  assert.ok(loader.includes('/*static-chain*/') && views.includes('/*static-chain*/'));
  // 손으로 적은 사슬이 남지 않게: 소스 목록의 파일은 같은 목록 안 다른 파일의 정적 사슬에 들지 않는다.
  for (const {files} of [...lists, ...listsOf(views)]) for (const file of files) {
    for (const other of files) if (other !== file) assert.ok(!closure(other).has(file), file + '은 ' + other + '의 사슬 — 빌드가 채운다');
  }
  assert.ok(lists.some(l => l.files.includes('area-window.js')) && lists.some(l => l.files.includes('team.js')));
});

test('기능 모듈 미리 받기는 로그인 확인 뒤에만', () => {
  const authOnly = new Set(['auth-bootstrap.js', 'auth-service.js']);
  const gate = loader.indexOf('if(!authenticated)');
  assert.ok(gate > 0);
  for (const {at, files} of lists) if (at < gate) for (const file of files) {
    assert.ok(authOnly.has(file), file + '을 로그인 확인 전에 받음');
    assert.equal(closure(file).size, 0, file + '에 정적 import가 생기면 빌드가 로그인 확인 전 목록에 그 사슬을 채운다');
  }
  assert.ok(lists.some(l => l.at > gate && l.files.includes('team.js')));
});

test('첫 화면 프로그램 사슬은 화면을 처음 부를 때 받기 시작하고, 담당조직은 목록만(P5)', () => {
  // V93-PF1: 목록 첫 그림이 함께 기다리는 목록 부품(묶음 손잡이·전체 표)도 뿌리에 있다 — 조직 상세 사슬은 여전히 없다(아래).
  const first = views.match(/const firstModules=\{team:\/\*static-chain\*\/\[([^\]]*)\],recs:\/\*static-chain\*\/\['\.\/recs\.js'\]\};/); // recs: [읽을 거리]의 첫 화면(P10)
  assert.ok(first, 'firstModules team');
  const firstFiles = first[1].split(',').map(x => x.trim().replace(/^'\.\/|'$/g, ''));
  assert.deepEqual(firstFiles, ['suborganizations.js', 'org-groups-drag.js', 'org-overview.js']);
  for (const root of firstFiles) for (const file of ['workplace-detail.js', 'google-tasks.js']) assert.ok(!closure(root).has(file), root + ' 사슬에 조직 상세(' + file + ')가 있음');
  // DEBT-RENDER ①: 운영자 화면 막기 판정(featureAllowed — 운영자 화면이 아니면 바로 통과)만 앞에 둔다.
  assert.match(views, /async function prepare\(view\)\{\n\s*const key=normalize\(view\);\n(?:\s*\/\/[^\n]*\n)*\s*if\(!await featureAllowed\(key\)\)return key;\n\s*if\(!loaded\.has\(key\)\)for\(const path of firstModules\[key\]\|\|warmModules\[key\]\|\|\[\]\)hint\('modulepreload',path\);/);
  for (const file of ['workplace-detail.js', 'google-tasks.js']) assert.ok(!closure('suborganizations.js').has(file), '조직 상세(' + file + ')는 목록이 보인 뒤');
  // loader-v2는 view-loader가 실행되는 즉시 첫 화면을 prepare한다(그 순간 사슬 받기 시작).
  assert.match(loader, /import\('\.\/view-loader\.js'\)\.then\(\(\)=>\{const v=window\.KPTUViewLoader;void v\.prepare\(startRoute\(v\)\.requested\)\}\)/);
});

// PERF-첫로딩 P5-b: 사업 보고 화면·입력 창 전용 모듈은 team.js 정적 사슬(홈 보이기 전 앱 바탕)에 들지 않고,
// team-report-kit.js 한 묶음으로 사업 보고 자료를 읽을 때 부른다. 쉬는 틈 미리 받기(meetings)는 그 묶음 사슬을 받는다.
test('P5-b: 사업 보고 전용 묶음은 team.js 정적 사슬 밖, 사업 보고를 열 때 부른다', () => {
  const team = read('team.js');
  const kitOnly = [...closure('team-report-kit.js')].filter(file => !closure('team.js').has(file));
  for (const file of ['report-views.js', 'meeting-columns.js', 'report-kind-sheet.js', 'record-text-write.js', 'business-area-fields.js', 'split-resize.js', 'follow-pane.js', 'filter-chips.js', 'report-photo-row.js'])
    assert.ok(kitOnly.includes(file), file + '이 아직 team.js 정적 사슬에 있음');
  assert.ok(kitOnly.length >= 20, '빠진 모듈 수 ' + kitOnly.length);
  assert.ok(!staticImports('team-report-kit.js').includes('time-input.js'), '앱 전체 시간 칸 모듈은 team.js에 남김');
  assert.ok(staticImports('team.js').includes('time-input.js'));
  assert.match(team, /import\('\.\/team-report-kit\.js'\)/);
  // 사업 보고 자료 읽기와 함께 묶음을 기다린다(그리기 전), 연결 다시 읽기도 묶음을 먼저 부른다.
  // V93-PF1: 묶음 약속(kitRead)을 먼저 걸고 목록 읽기와 같이 기다린다(보고 연결·회의명 묶음 읽기는 그 앞에서 함께 보냄).
  assert.match(team, /const kitRead=reportKit\(\);/);
  assert.match(team, /meetingsRead,\s*kitRead,\s*fetchAreaTree\(\)\s*\]\);/); // RULE-한번에그리기: 사업영역 나무도 같은 기다림
  // SPEED(12/28): 자료 목록(여러 쪽)은 첫 그림이 기다리지 않는다 — 오는 대로 받아, 첫 그림 전이면 함께·뒤면 한 번 다시 그린다(tests/app-e2e/speed-screens.spec.mjs '사업 관리').
  assert.match(team, /void readDocuments\(api,wid,\{onFresh\}\)\.then\(onFresh,\(\)=>\{\}\);\s*\[spaces,meetings\]=await Promise\.all\(\[/);
  assert.match(team, /async function loadReportLinks\(early\)\{\s*try\{await reportKit\(\)\}/);
  // 묶음 전에는 사업 보고 화면을 그리지 않는다(그리는 주인 renderMeetings 하나는 그대로).
  assert.match(team, /function renderMeetings\(opts\)\{const box=\$\('#meetingList'\);if\(!box\|\|!reportKitLoaded\)return;/);
  const warm = listsOf(views).find(({files}) => files.includes('meeting-round-detail.js'));
  assert.equal(warm?.files[0], 'team-report-kit.js');
});

// PERF-첫로딩 P5-c: 홈 [주간 정리] 묶음(journal-weekly-kit.js)은 앱이 보인 뒤 부르는데, 그 정적 사슬(약 75개)을 단계마다 줄 서서 받으면
// 폰에서 홈 뒤 쉬는 틈 미리 받기·달력 첫 전환과 겹친다(S48-34 측정: 달력 첫 전환 새 JS 11 → 24, 늦게 온 것은 주간 정리 사슬).
// 부르기 직전에 view-loader 받기 도구로 사슬 전체를 한꺼번에 받기 시작한다(뿌리만 적고 빌드가 사슬을 채움, 실행은 import() 그대로).
test('P5-c: 홈 주간 정리 묶음은 부르기 직전에 정적 사슬을 한꺼번에 받기 시작한다', () => {
  const journal = read('journal.js');
  assert.match(views, /function preload\(paths\)\{for\(const path of paths\|\|\[\]\)hint\('modulepreload',path\)\}/);
  assert.match(views, /window\.KPTUViewLoader=\{[^}]*\bpreload\b/);
  assert.match(journal, /window\.KPTUViewLoader\?\.preload\?\.\(\/\*static-chain\*\/\['\.\/journal-weekly-kit\.js'\]\); return import\('\.\/journal-weekly-kit\.js'\);/);
  // 묶음은 여전히 홈 첫 화면 정적 사슬 밖(앱이 보인 뒤 부름).
  assert.ok(!closure('journal.js').has('journal-weekly-kit.js'));
});

// PERF-첫로딩 P5-c: 쉬는 틈 미리 받기는 화면마다 차례로(한 화면 사슬을 다 받은 뒤 다음 쉬는 틈에 다음 화면), 메뉴 순서.
// 한꺼번에 걸면 폰에서 받기·해석이 몰려 먼저 누를 화면이 늦어진다(S48-34 측정: 달력 첫 전환 775 → 1359ms).
test('P5-c: 쉬는 틈 미리 받기는 화면마다 차례로', () => {
  const warm = views.slice(views.indexOf('function warm(){'), views.indexOf('// PERF-첫로딩 P5-c: 화면 안에서'));
  // DEBT-RENDER ①: 받을 목록은 warmModules 순서 그대로, 기능 키가 없는 운영자 화면만 뺀다(featureAllowed).
  assert.match(warm, /const queue=\[\];/);
  assert.match(warm, /const views=Object\.keys\(warmModules\);\n\s*void Promise\.all\(views\.map\(featureAllowed\)\)\.then\(allowed=>\{queue\.push\(\.\.\.views\.filter\(\(_,i\)=>allowed\[i\]\)\.map\(view=>\[view,warmModules\[view\]\]\)\);next\(\)\}\);/);
  assert.match(warm, /if\(loaded\.has\(view\)\)continue;/);
  assert.match(warm, /Promise\.all\(links\.map\(settled\)\)\.then\(\(\)=>idle\(next\)\)/);
  assert.match(views, /const settled=link=>new Promise\(resolve=>\{link\.addEventListener\('load',resolve,\{once:true\}\);link\.addEventListener\('error',resolve,\{once:true\}\)\}\);/);
  // 받기만(modulepreload·prefetch) — 실행하지 않는다.
  assert.doesNotMatch(warm, /import\(/);
  // 화면을 누르면 prepare가 같은 사슬을 바로 받는다.
  assert.match(views, /if\(!loaded\.has\(key\)\)for\(const path of firstModules\[key\]\|\|warmModules\[key\]\|\|\[\]\)hint\('modulepreload',path\);/);
});

// S52-08 ①(docs/design/perf-first-load-1107.md 6절): 폰 달력 첫 전환이 1.5초였던 까닭은 달력이 사업 보고·공유 페이지 파일을 부른 것이 아니라
// (1) 화면이 보이기 전에 기다리는 달력 모듈 3개(+자료 모듈)가 미리 받기 목록에 없어 클릭 뒤 새로 받았고 (2) 그동안 뒤 화면(사업 보고·공유 페이지·담당조직)
// 미리 받기가 같은 연결을 다퉜기 때문이다. 그래서 (1) 화면 불러오기가 보이기 전에 기다리는 모듈은 모두 그 화면 미리 받기 사슬 안에 있고
// (2) 화면을 부르는 동안에는 다음 화면 미리 받기를 걸지 않는다.
const warmBlock = views.slice(views.indexOf('const warmModules={'), views.indexOf('const warmed=new Set();'));
const warmRoots = view => [...(warmBlock.match(new RegExp('\\n\\s*' + view + ':\\/\\*static-chain\\*\\/\\[([^\\]]*)\\]'))?.[1] || '').matchAll(/'\.\/([^'?]+)[^']*'/g)].map(m => m[1]);
const awaitedBeforeShown = name => {
  const start = views.indexOf(`async function ${name}(){`);
  const body = views.slice(start, views.indexOf('return {ok:true}', start));
  return body.split('\n').filter(line => !line.includes('background(')).flatMap(line => [...line.matchAll(/module\('\.\/([^']+)'/g)].map(m => m[1]));
};
test('S52-08 ①: 화면이 보이기 전에 기다리는 모듈은 그 화면 미리 받기 사슬 안에 있다', () => {
  for (const [view, fn] of [['calendar', 'calendar'], ['meetings', 'meetings'], ['tasks', 'tasks'], ['library', 'library']]) {
    assert.ok(warmRoots(view).length, view + ' 미리 받기 목록 없음');
    // 미리 받기는 목록 순서대로 차례로 받으므로, 앞 화면 사슬에 든 모듈(예: 할 일의 google-tasks.js)은 이미 받아 둔 것으로 본다.
    const order = [...warmBlock.matchAll(/\n\s*(\w+):\/\*static-chain\*\//g)].map(m => m[1]);
    const chain = new Set();
    for (const earlier of order.slice(0, order.indexOf(view) + 1)) for (const root of warmRoots(earlier)) { chain.add(root); for (const dep of closure(root)) chain.add(dep); }
    for (const file of awaitedBeforeShown(fn)) assert.ok(chain.has(file), `${view}: ${file}이 미리 받기 사슬에 없음`);
  }
  for (const file of ['calendar-interactions-v2.js', 'calendar-mobile-ui.js', 'calendar-day-overflow.js', 'calendar-persistence.js']) assert.ok(warmRoots('calendar').includes(file), file);
});
test('S52-08 ①: 화면을 부르는 동안에는 다음 화면 미리 받기를 걸지 않고, 다 부른 뒤 잇는다', () => {
  const warm = views.slice(views.indexOf('function warm(){'), views.indexOf('// PERF-첫로딩 P5-c: 화면 안에서'));
  assert.match(warm, /while\(queue\.length\)\{\n[^\n]*\n\s*if\(flights\.size\)\{warmPaused=next;return\}/);
  assert.match(views, /function resumeWarm\(\)\{if\(flights\.size\|\|!warmPaused\)return;const next=warmPaused;warmPaused=null;idle\(next\)\}/);
  assert.match(views, /\.finally\(\(\)=>\{flights\.delete\(key\);resumeWarm\(\)\}\);/);
});
