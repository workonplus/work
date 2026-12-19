// DBSIZE130(요청 #3646): 찾는 말 줄을 줄 번호(id) 없이 (작업공간, 출처, 사진 열쇠, 낱말)로만 읽고 고친다 — 서버에서 id 칸을 없애도 그대로 돈다.
// 네트워크 없음, 가짜 낱말·가짜 열쇠만.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readPhotoWords, applyWordOp, wordRowId} from '../app/photo-words.js';
import {planRemove, planEdit, planRestore, planAdd} from '../app/photo-words-model.mjs';

const item = {source: 'gdrive', key: 'gd:가짜 1&x', day: '2026-10-30'};
const WORD = `가짜,"낱말"&(1)+%`;
const server = (word = WORD) => {
  const calls = [];
  const rt = {context: {read: () => ({workspace: {id: 'ws'}})}, api: async (path, opts = {}) => {
    const u = new URL(path, 'https://x.test');
    calls.push({path: u.pathname, q: Object.fromEntries(u.searchParams), method: opts.method || 'GET', body: opts.body});
    return opts.method === 'DELETE' || opts.prefer === 'return=minimal' ? null
      : [{source: item.source, item_key: item.key, word: opts.body?.word || word, origin: 'me', hidden_at: null, created_at: 'c'}];
  }};
  return {rt, calls};
};
const where = {workspace_id: 'eq.ws', source: 'eq.gdrive', item_key: `eq.${item.key}`, word: `eq.${WORD}`};

test('읽기: id 칸을 달라고 하지 않고, 화면 줄 id는 출처·열쇠·낱말로 붙인다', async () => {
  const {rt, calls} = server();
  const [row] = await readPhotoWords(rt, item);
  assert.ok(!calls[0].q.select.split(',').includes('id'));
  assert.equal(row.id, wordRowId(row));
  assert.notEqual(wordRowId({source: 'phone', item_key: 'a', word: 'b c'}), wordRowId({source: 'phone', item_key: 'a b', word: 'c'}));
});

test('고치기·삭제·숨김·되살리기·되돌리기: 그 한 줄만 네 칸으로 가리키고 id는 보내지 않는다', async () => {
  const {rt, calls} = server();
  const [row] = await readPhotoWords(rt, item);
  const auto = {...row, origin: 'auto'}, hidden = {...auto, hidden_at: 'x'};
  const ops = [...planEdit([row], row, '가짜새'), planRemove(row), planRemove(auto), planRestore(auto, planRemove(auto)), planAdd([hidden], WORD)];
  assert.deepEqual(ops.map(o => o.op), ['rename', 'delete', 'hide', 'unhide', 'revive']);
  calls.length = 0;
  const out = [];
  for (const op of ops) out.push(await applyWordOp(rt, item, op));
  for (const c of calls) {
    const {select, ...filters} = c.q;
    assert.deepEqual(filters, where);
    assert.ok(!(select || '').split(',').includes('id'));
    assert.ok(!('id' in (c.body || {})));
  }
  assert.deepEqual(calls.map(c => c.method), ['PATCH', 'DELETE', 'PATCH', 'PATCH', 'PATCH']);
  assert.equal(out[0].id, wordRowId({source: 'gdrive', item_key: item.key, word: '가짜새'})); // 이름을 바꾸면 줄 id도 새 낱말
  assert.equal(out[1], null);
});

test('다른 사본(출처)의 줄은 보이는 사진이 아니라 그 줄의 출처·열쇠로 고친다', async () => {
  const {rt, calls} = server();
  const copy = {source: 'phone', item_key: 'ms:7', word: '가짜', origin: 'me'};
  await applyWordOp(rt, item, planRemove({...copy, id: wordRowId(copy)}));
  assert.deepEqual([calls[0].q.source, calls[0].q.item_key], ['eq.phone', 'eq.ms:7']);
});
