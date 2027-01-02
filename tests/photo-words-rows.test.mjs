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

// 요청 5626번: 쓸 자동 말인지는 서버 규칙 app_photo_word_shown 한 곳. 없는 서버(적용 전·되돌린 뒤)에서는 규칙 없이 다시 읽는다.
const load = n => import(`../app/photo-words.js?case=${n}`);
const ruleServer = (known = true) => {
  const calls = [];
  const rt = {context: {read: () => ({workspace: {id: 'ws'}})}, api: async (path, opts = {}) => {
    const u = new URL(path, 'https://x.test'), q = Object.fromEntries(u.searchParams);
    calls.push({method: opts.method || 'GET', q, body: opts.body});
    if (!known && /app_photo_word_shown/.test(u.search)) throw Object.assign(new Error('column app_photo_words.app_photo_word_shown does not exist'), {status: 400, code: '42703'});
    return opts.method ? null : [{source: 'phone', item_key: 'ms:1', word: '가짜', origin: 'auto', label: 'clip:1:food-0001', score: 1, word_key: '가짜', hidden_at: null, created_at: 'c'}].slice(Number(q.offset) || 0);
  }};
  return {rt, calls};
};
const phone = {source: 'phone', key: 'ms:1', day: '2026-10-30'};

test('요청 5626 읽기마다 서버 규칙을 묻고, 없앤 줄 번호(id)로 줄 세우지 않는다', async () => {
  const m = await load('on'), {rt, calls} = ruleServer();
  await m.readCommonWords(rt, [phone]); await m.readWordsOf(rt, [phone]); await m.readDayKeys(rt, {p_words: ['가짜']}, '2026-10-30');
  const words = calls.filter(c => 'hidden_at' in c.q);
  assert.equal(words.length >= 3, true);
  for (const c of words) assert.equal(c.q.app_photo_word_shown, 'is.true');
  await m.readNearWords(rt, [phone]);
  for (const c of calls.filter(c => 'hidden_at' in c.q)) assert.ok(!(c.q.order || '').split(',').includes('id.asc'), c.q.order);
  calls.length = 0; await m.readPhotoWords(rt, phone);
  assert.ok(calls[0].q.select.endsWith(',shown:app_photo_word_shown'));
  assert.ok(!('app_photo_word_shown' in calls[0].q), '한 장 칩은 되살릴 줄까지 읽는다');
});

test('요청 5626 여러 장에 더하기: 쓰지 않는 자동 말로만 있던 줄은 내 말로 바뀐다', async () => {
  const m = await load('many'), {rt, calls} = ruleServer();
  await m.addWordsToMany(rt, [phone], ['가짜안경']);
  const patch = calls.find(c => c.method === 'PATCH');
  assert.deepEqual([patch.q.app_photo_word_shown, patch.q.origin, patch.q.hidden_at, patch.q.word, patch.body.origin], ['is.false', 'eq.auto', 'is.null', 'in.("가짜안경")', 'me']);
});

test('요청 5626 규칙이 없는 서버: 한 번 거절된 뒤 규칙 없이 읽고, 다시 묻지 않는다. 다른 실패는 그대로 실패다', async () => {
  const m = await load('off'), {rt, calls} = ruleServer(false);
  assert.equal((await m.readPhotoWords(rt, phone)).length, 1);
  assert.equal(calls.length, 2);
  await m.readCommonWords(rt, [phone]); await m.addWordsToMany(rt, [phone], ['가짜']);
  assert.equal(calls.slice(2).some(c => /app_photo_word_shown/.test(JSON.stringify(c.q))), false);
  assert.equal(calls.some(c => c.method === 'PATCH'), false);
  const broken = {...rt, api: async () => { throw Object.assign(new Error('x'), {status: 500}); }};
  await assert.rejects((await load('err')).readPhotoWords(broken, phone));
});
