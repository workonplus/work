// 앱 점검 03: 글 저장 공용 '그사이 바뀌었나' 확인(app/save-guard.mjs)과 잊지 말기 글 저장(basket-data.js saveUpdateText).
import test from 'node:test';
import assert from 'node:assert/strict';
import {saveIfSame, versionGuard} from '../app/save-guard.mjs';
import {saveUpdateText} from '../app/basket-data.js';

// 가짜 서버: 한 줄. 판(updated_at)이 다르면 0줄. before(n) = n번째 PATCH 직전에 끼어드는 다른 쓰기.
function server(row, before = () => {}) {
  const log = {patches: [], row}; let n = 0;
  log.rt = {context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w'}})}, api: async (path, options = {}) => {
    const q = new URL(path, 'https://x.invalid').searchParams;
    if ((options.method || 'GET') === 'GET') return log.row ? [structuredClone(log.row)] : [];
    before(++n, log); log.patches.push({path, body: options.body});
    if (!log.row || q.get('updated_at') !== `eq.${log.row.updated_at}`) return [];
    Object.assign(log.row, options.body); return [structuredClone(log.row)];
  }};
  return log;
}
const ROW = () => ({id: 'n', raw_text: '처음 글', doc: null, updated_at: '2026-12-24T00:00:00.123456+00:00', attachments: []});
const base = {raw_text: '처음 글', doc: null};

test('글이 그대로면 저장하고, 첨부·판만 바뀐 것은 막지 않는다', async () => {
  const s = server({...ROW(), updated_at: '2026-12-24T01:00:00.5+00:00', attachments: [{drive_file_id: 'f'}], archived_at: 'x'});
  const saved = await saveUpdateText('n', {raw_text: '내 글', base}, s.rt);
  assert.equal(saved.raw_text, '내 글'); assert.equal(s.patches.length, 1);
  assert.deepEqual(Object.keys(s.patches[0].body).sort(), ['doc', 'raw_text', 'updated_at']);
});
test('글이나 서식이 바뀌었으면 아무것도 쓰지 않고 지금 글을 돌려준다', async () => {
  for (const change of [{raw_text: '다른 기기 글'}, {doc: {v: 'ed1', doc: {type: 'doc', content: [{type: 'paragraph', content: [{type: 'text', text: '처음 글'}]}]}}}]) {
    const s = server({...ROW(), ...change});
    await assert.rejects(saveUpdateText('n', {raw_text: '내 글', base}, s.rt), e => e.code === 'note_changed' && e.fresh.updated_at === s.row.updated_at);
    assert.equal(s.patches.length, 0);
    // [내 글로 저장]: 본 그 글 위에만 저장한다.
    const {fresh} = await saveUpdateText('n', {raw_text: '내 글', base}, s.rt).catch(e => e);
    assert.equal((await saveUpdateText('n', {raw_text: '내 글', base: fresh}, s.rt)).raw_text, '내 글');
  }
});
test('읽고 쓰는 사이 다른 칸이 바뀌면 다시 읽어 저장하고, 글이 바뀌면 멈춘다', async () => {
  const other = server(ROW(), (n, l) => { if (n === 1) { l.row.archived_at = 'x'; l.row.updated_at = '2026-12-24T02:00:00+00:00'; } });
  assert.equal((await saveUpdateText('n', {raw_text: '내 글', base}, other.rt)).raw_text, '내 글'); assert.equal(other.patches.length, 2);
  const text = server(ROW(), (n, l) => { if (n === 1) { l.row.raw_text = '끼어든 글'; l.row.updated_at = '2026-12-24T02:00:00+00:00'; } });
  await assert.rejects(saveUpdateText('n', {raw_text: '내 글', base}, text.rt), {code: 'note_changed'}); assert.equal(text.row.raw_text, '끼어든 글');
});
test('답이 끊겼던 내 저장을 다시 눌러도 걸리지 않고, 연달아 저장도 된다', async () => {
  const s = server({...ROW(), raw_text: '내 글'});
  const first = await saveUpdateText('n', {raw_text: '내 글', base}, s.rt);
  assert.equal((await saveUpdateText('n', {raw_text: '내 글 2', base: first}, s.rt)).raw_text, '내 글 2');
});
test('이미 없는 글은 저장됐다고 하지 않고, 판이 계속 움직이면 네 번에서 멈춘다', async () => {
  await assert.rejects(saveUpdateText('n', {raw_text: '내 글', base}, server(null).rt), {code: 'note_missing'});
  let writes = 0;
  await assert.rejects(saveIfSame({read: async () => ({}), same: () => true, write: async () => { writes++; return null; }}), {code: 'save_busy'});
  assert.equal(writes, 4);
  await assert.rejects(saveIfSame({read: async () => ({}), same: () => true, write: async () => { throw Object.assign(new Error('거부'), {status: 403}); }}), {status: 403});
  assert.equal(versionGuard(null), '&updated_at=is.null'); assert.equal(versionGuard('2026-12-24T00:00:00+00:00'), '&updated_at=eq.2026-12-24T00%3A00%3A00%2B00%3A00');
});
