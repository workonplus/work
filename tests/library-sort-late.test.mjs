// 업무 자료 [폴더로 나누기]·[정돈 제안] 창의 늦은 받기(app/library-sort-late.mjs): 첫 그림에는 들머리만, 창은 뒤에서 미리.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createSortWindows, sortButtonHtml} from '../app/library-sort-late.mjs';
import {receiveUnits} from '../app/library-receive.js';
import * as model from '../app/library-sort-model.mjs';
import {chainOf, rootsOf} from './first-paint-budget.mjs';

const ctx = said => ({state: () => ({listDocs: [{id: 'd1', title: '가'}, {id: 'd2'}], items: [{document_id: 'd1', folder_id: 'r'}], receiveId: 'r'}), say: (text, o) => said.push([text, o])});
const kitOf = log => ({createReceiveSort: c => { log.push('make sort'); return {open: t => log.push(['sort', t, !!c.state])}; }, createTidySuggest: () => { log.push('make tidy'); return {open: (t, f) => log.push(['tidy', t, f])}; }});

test('첫 화면 사슬에는 들머리만 있고 창·제안 규칙은 없다', () => {
  const roots = rootsOf(), files = [...chainOf([...roots.boot, ...roots.library]).keys()];
  assert.ok(files.includes('library-sort-late.mjs'));
  for (const f of ['library-sort.js', 'library-sort-model.mjs', 'library-learn-model.mjs']) assert.ok(!files.includes(f), f);
  assert.equal(model.receiveUnits, receiveUnits, '세는 셈은 한 곳');
  assert.match(sortButtonHtml('x'), /type="button" class="row-act lu-sort-btn x" data-lu-sort>폴더로 나누기</);
});

test('미리 받아 두면 누를 때 다시 받지 않고, 창은 한 번만 만든다', async () => {
  let asked = 0; const log = [], w = createSortWindows(ctx([]), {load: async () => { asked++; return kitOf(log); }});
  assert.equal(w.count(), 1); assert.equal(asked, 0, '세기만으로는 받지 않는다');
  w.warm(); await w.sort('단추'); await w.sort('단추2'); await w.tidy('메뉴', 'f1'); await w.tidy('메뉴');
  assert.equal(asked, 1);
  assert.deepEqual(log, ['make sort', ['sort', '단추', true], ['sort', '단추2', true], 'make tidy', ['tidy', '메뉴', 'f1'], ['tidy', '메뉴', null]]);
});

test('받는 중에 누르면 그 받기를 이어 기다렸다 열고, 그 사이 화면을 떠났으면 열지 않는다', async () => {
  let give, here = true; const log = [], w = createSortWindows(ctx([]), {here: () => here, load: () => new Promise(r => { give = () => r(kitOf(log)); })});
  w.warm(); const pressed = w.sort('단추'); assert.deepEqual(log, []);
  give(); await pressed; assert.deepEqual(log, ['make sort', ['sort', '단추', true]]);
  here = false; await w.tidy('메뉴'); assert.equal(log.length, 2);
});

test('못 받으면 까닭을 알리고 다음 누름에 다시 받는다. 뒤에서 못 받은 것은 알리지 않는다', async () => {
  let asked = 0; const log = [], said = [], w = createSortWindows(ctx(said), {load: async () => { if (++asked < 3) throw new Error('offline'); return kitOf(log); }});
  w.warm(); await new Promise(r => setTimeout(r)); assert.deepEqual(said, []);
  await w.sort('단추'); assert.match(said[0][0], /열지 못했어요/); assert.equal(said[0][1].error, true);
  await w.sort('단추'); assert.deepEqual(log, ['make sort', ['sort', '단추', true]]); assert.equal(asked, 3);
});
