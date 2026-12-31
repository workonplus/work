// V91-MU1 ③(2026-12-08 사용자 결정 "모두 ㅇ", 시안 4번, 조사 docs/qa/menu-audit-20261208.md 가-4): 폴더 줄 ⋯ 한 표.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {folderRowItems, FOLDER_ROW_ORDER, FOLDER_ROW_LABEL, FOLDER_ENTER_LABEL} from '../app/folder-row-menu.mjs';
import {FOLDER_ENTER_LABEL as PRESS_ENTER} from '../app/folder-tree-press.mjs';
import {treeMenuItems} from '../app/files-tree-menu.mjs';
import {menuRuleIssues} from '../app/menu-words.mjs';

const read = p => readFileSync(p, 'utf8');

test('표: 열기 · 새 폴더 · 이름 바꾸기 · 폴더로 옮기기… · 색 선택… — 곁 항목 — 삭제, 있는 칸만', () => {
  assert.deepEqual(FOLDER_ROW_ORDER, ['open', 'top', 'newFolder', 'rename', 'move', 'color', 'nameSort', 'side', 'delete']);
  const all = folderRowItems({open: true, top: [{key: 'select', label: '선택'}], newFolder: true, rename: true, move: true, color: true, side: [{key: 'up', label: '위로'}], delete: true});
  assert.deepEqual(all.map(x => x.label), [FOLDER_ENTER_LABEL, '선택', '새 폴더', '이름 바꾸기', '폴더로 옮기기…', '색 선택…', '위로', '삭제']);
  assert.deepEqual(all.filter(x => x.sep).map(x => x.key), ['up', 'delete']);
  assert.equal(all.find(x => x.key === 'color').popup, true);
  assert.equal(all.at(-1).danger, true);
  assert.deepEqual(folderRowItems({delete: true, rename: true}).map(x => x.label), ['이름 바꾸기', '삭제']);
  assert.deepEqual(menuRuleIssues(all), []);
  assert.equal(PRESS_ENTER, FOLDER_ENTER_LABEL, '들어가기 글자는 한 곳');
  assert.deepEqual(Object.values(FOLDER_ROW_LABEL).slice(1), ['새 폴더', '이름 바꾸기', '폴더로 옮기기…', '색 선택…', '이름 순으로 정리', '삭제']);
});

test('[파일] 폴더 줄 ⋯는 표 순서(곁 항목은 색 선택… 다음, 삭제는 맨 아래)', () => {
  const items = treeMenuItems({source: 'od', is_folder: true, parent_id: 'p'}, {sibIndex: 1, sibCount: 3, select: true});
  assert.deepEqual(items.slice(0, 6).map(x => x.label), [FOLDER_ENTER_LABEL, '선택', '새 폴더', '이름 바꾸기', '폴더로 옮기기…', '색 선택…']);
  assert.equal(items.at(-1).label, '삭제');
  assert.equal(items.find(x => x.id === 'color').popup, true);
});

test('전수: 폴더 줄 ⋯ 화면이 표를 쓰고 옛 말이 없다(자료실·사진 셋·저장한 글·읽을 거리 [언론]·텔레그램)', () => {
  const lib = read('app/library-folders.js');
  assert.match(lib, /folderRowItems\(\{open:/);
  assert.doesNotMatch(lib, />(?:안에 새 폴더|맨 위에 새 폴더|옮기기…|폴더 삭제)</);
  const photos = read('app/photos.js');
  assert.equal((photos.match(/folderMenuRowsHtml\(\{/g) || []).length, 3, '원드라이브·폰·구글 드라이브 폴더 메뉴');
  assert.doesNotMatch(photos, /menuBtn\('[^']+', '(?:새 하위 폴더|옮기기…)'\)/);
  assert.match(read('app/reading.js'), /folderRowItems\(\{newFolder: canMakeIn/);
  assert.match(read('app/news-clipping.js'), /folderRowItems\(\{newFolder: true, rename: true, delete: true\}\)/);
  assert.doesNotMatch(read('app/library-upload.js'), /이 폴더 안에 새 폴더/);
});
