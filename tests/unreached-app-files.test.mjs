// 앱 점검 08-다: 닿지 않는 앱 JS가 늘지 않는지 본다(셈법·기준표 설명은 unreached-app-files.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readAppFiles, unreachedFiles, readBaseline, compare, isRoot, unusedExports, readOtherTexts, compareExports, exportNames} from './unreached-app-files.mjs';

test('들머리에서 닿지 않는 앱 JS는 기준표에 적힌 것뿐이다(늘면 실패, 줄면 기준표도 줄인다)', () => {
  const baseline = readBaseline();
  const {added, gone} = compare(unreachedFiles(readAppFiles()), baseline);
  assert.deepEqual(added, [], `부르는 곳 없는 새 파일: ${added.join(', ')} — 쓰는 곳에서 부르거나, 진행 중이면 기준표에 까닭과 함께 적는다`);
  assert.deepEqual(gone, [], `이제 닿거나 없어진 파일이 기준표에 남아 있다: ${gone.join(', ')} — 기준표에서 뺀다`);
  for (const [file, why] of Object.entries(baseline.files)) assert.ok(String(why).trim().length >= 8, `${file}: 까닭을 적는다`);
});

test('셈법: 글자 경로·import()·HTML에서 닿는 파일은 닿는 것으로, 아무도 안 부르는 파일만 낸다', () => {
  const files = new Map([
    ['app/index.html', '<script type="module" src="./a.js"></script>'],
    ['app/a.js', "import './b.mjs'; const later = () => import('./c.js');"],
    ['app/b.mjs', "export const path = './d.js';"],
    ['app/c.js', ''], ['app/d.js', ''],
    ['app/lonely.js', "import './lonely-child.mjs';"], ['app/lonely-child.mjs', ''],
    ['blog/index.html', '<script type="module" src="./blog.js"></script>'],
    ['blog/blog.js', "import '../app/shared.mjs';"], ['app/shared.mjs', ''],
  ]);
  assert.deepEqual(unreachedFiles(files), ['app/lonely-child.mjs', 'app/lonely.js']);
  assert.equal(isRoot('app/sw.js'), true);
  assert.deepEqual(compare(['app/x.js'], {files: {'app/y.js': '까닭'}}), {added: ['app/x.js'], gone: ['app/y.js']});
});

test('어디서도 쓰지 않는 내보내기는 파일별 기준표 개수를 넘지 않는다(늘면 실패, 줄면 기준표도 줄인다)', () => {
  const {grew, shrank} = compareExports(unusedExports(readAppFiles(), readOtherTexts()), readBaseline());
  assert.deepEqual(grew, [], `쓰는 곳 없는 내보내기가 늘었다 — 쓰는 곳에서 가져가거나 export를 뗀다(안 쓰면 선언째 지운다):\n${grew.join('\n')}`);
  assert.deepEqual(shrank, [], `줄었다 — tests/unreached-app-files-baseline.json의 exports 숫자를 줄인다(0이면 줄을 지운다):\n${shrank.join('\n')}`);
});

test('내보내기 셈법: 다른 파일·HTML·시험이 쓰거나 자기 파일에서 한 번 더 쓰면 쓰는 것, 주석 속 이름은 치지 않는다', () => {
  assert.deepEqual([...exportNames("export function a(){}\nexport const b=1, c=2;\nexport async function d(){}\nexport {e, f as g};\nexport class H{}")], ['a', 'b', 'd', 'H', 'e', 'g']);
  const files = new Map([
    ['app/m.mjs', "export const usedElsewhere=1;\nexport const usedHere=2;\nexport const testOnly=3;\nexport const nobody=4; // nobody\nexport const inHtml=5;\nconsole.log(usedHere);"],
    ['app/n.js', "import {usedElsewhere} from './m.mjs'; // nobody 는 주석에만\nexport function lonely(){}"],
    ['app/index.html', '<script>inHtml</script>'],
    ['app/hwp-lab/x.js', 'export const skipped=1;'],
  ]);
  assert.deepEqual(unusedExports(files, ["import {testOnly} from '../app/m.mjs'"]), {'app/m.mjs': ['nobody'], 'app/n.js': ['lonely']});
  assert.deepEqual(compareExports({'app/a.js': ['x', 'y'], 'app/b.js': ['z']}, {exports: {'app/a.js': 1, 'app/b.js': 2, 'app/c.js': 1}}),
    {grew: ['app/a.js: 2개(기준 1) — x, y'], shrank: ['app/b.js: 1개(기준 2)', 'app/c.js: 0개(기준 1)']});
});
