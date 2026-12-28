// 앱 점검 05(이슈 #4488): html·body에서 시작하는 :has 고르개 수 문지기. 셈은 tests/root-has-rules.mjs, 기준표는 root-has-rules-baseline.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import {rootHasSelectors, splitSelectors, compare, checkBaseline, scanApp, broadHasSelectors, rootHasGuarded, appCss} from './root-has-rules.mjs';

test('html·body :has 고르개가 기준표보다 늘지 않았다(줄면 기준표도 줄인다)', () => {
  const {errors, reduced} = checkBaseline();
  assert.deepEqual(errors, [], '\n' + errors.join('\n'));
  assert.deepEqual(reduced, [], '기준표를 줄여 주세요(node tests/root-has-rules.mjs --print > tests/root-has-rules-baseline.json):\n' + reduced.join('\n'));
});

test('세는 법: 첫 덩어리가 html·body이고 거기에 :has가 붙은 고르개만, 쉼표로 나눈 하나하나', () => {
  const css = `
    /* html:has(.x){} 주석은 세지 않는다 */
    html:has(body.a) .b, .c:has(.d), body:has(.e)>.f{ color:red }
    html.a:is(html) .b{ color:red }
    html[data-kptu-view="search"]:not(#_) .b{ color:red }
    html .b:has(.c){ color:red }
    @media(max-width:760px){ html:has(:where(#x :is(#a,#b):not(.hidden) > .y)){ --v:1px } body.k :is(.a,.b):not(:has(.c)){ display:none } }
    htmlish:has(.x){ color:red }`;
  assert.deepEqual(rootHasSelectors(css), ['html:has(body.a) .b', 'body:has(.e)>.f', 'html:has(:where(#x :is(#a,#b):not(.hidden) > .y))']);
  assert.deepEqual(splitSelectors('a:is(.x,.y), b[data-x="1,2"] , c'), ['a:is(.x,.y)', 'b[data-x="1,2"]', 'c']);
});

test('늘면 실패, 줄면 알림', () => {
  const now = scanApp();
  const file = Object.keys(now)[0];
  assert.equal(compare({...now, [file]: now[file] + 1}, now).errors.length, 1);
  assert.equal(compare({...now, 'new-screen.css': 1}, now).errors.length, 1);
  assert.deepEqual(compare(now, {...now, [file]: now[file] + 1}).reduced.length, 1);
});

test('작업공간 껍데기·폰 자판 표시는 body와 html에 함께 붙고, 지금 화면 이름은 라우터 한 곳이 html에 붙인다', async () => {
  const {readFileSync} = await import('node:fs');
  const read = f => readFileSync(new URL('../app/' + f, import.meta.url), 'utf8');
  assert.match(read('team.js'), /document\.body\.classList\.toggle\('kptu-workspace-shell',id==='appView'\);document\.documentElement\.classList\.toggle\('kptu-workspace-shell',id==='appView'\);/);
  assert.match(read('loader-v2.js'), /document\.body\?\.classList\.remove\('kptu-workspace-shell'\);document\.documentElement\.classList\.remove\('kptu-workspace-shell'\);/);
  assert.match(read('accessibility-dialog.js'), /document\.body\?\.classList\.toggle\('kptu-mobile-keyboard',keyboardOpen\);\n\s*document\.documentElement\.classList\.toggle\('kptu-mobile-keyboard',keyboardOpen\);/);
  const router = read('app-router.js');
  assert.match(router, /panel\.classList\.toggle\('hidden',panel!==target\)\);\n(?:\s*\/\/[^\n]*\n)*\s*document\.documentElement\.dataset\.kptuView=target\.id\.replace\(\/View\$\/,''\);/);
  assert.equal(router.split('dataset.kptuView=').length, 2, '화면 표시를 붙이는 곳은 하나');
  // CSS는 html:has(body.표시)로 묻지 않는다.
  for (const f of ['topbar-actions.css', 'ui-standard.css', 'choice-sheet.css', 'ed-window.css', 'list-edit.css', 'record-sheet.css']) assert.doesNotMatch(read(f).replace(/\/\*[\s\S]*?\*\//g, ''), /:has\(body\./, f);
});

// CC149(화면 안 누름 반응): 요소 하나가 바뀔 때 온 문서의 모양을 다시 세지 않게.
test(':has 뒤 끝 덩어리는 *·흔한 태그·[type]로 끝나지 않는다(온 문서를 다시 셈)', () => {
  const css = `.a:has(>.b)>*{} .a:has(.b)>span:not(.c){} .a:has(>input:disabled)>input[type="date"]{} .a:has(.b) :is(.c,div){}
    .a:has(.b)>.c{} .a:has(.b)>:is(.c,[data-x]){} .a:has(>*){} .a>span:has(.b){} .a:has(.b) .c span.d{} .a:has(.b)::after{}`;
  assert.deepEqual(broadHasSelectors(css), ['.a:has(>.b)>*', '.a:has(.b)>span:not(.c)', '.a:has(>input:disabled)>input[type="date"]', '.a:has(.b) :is(.c,div)']);
  const bad = appCss().flatMap(([file, text]) => broadHasSelectors(text).map(sel => `${file}: ${sel}`));
  assert.deepEqual(bad, [], '\n' + bad.join('\n'));
});
test('html·body의 :has는 화면 이름표·자식만 보기·보일 때만 가운데 하나로 좁힌다', () => {
  const bad = appCss().flatMap(([file, text]) => rootHasSelectors(text).filter(sel => !rootHasGuarded(sel)).map(sel => `${file}: ${sel}`));
  assert.deepEqual(bad, [], '\n' + bad.join('\n'));
});
