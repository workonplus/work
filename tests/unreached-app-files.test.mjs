// 앱 점검 08-다: 닿지 않는 앱 JS가 늘지 않는지 본다(셈법·기준표 설명은 unreached-app-files.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readAppFiles, unreachedFiles, readBaseline, compare, isRoot} from './unreached-app-files.mjs';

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
