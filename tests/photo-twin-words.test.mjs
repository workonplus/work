// PLANTFIND ①(요청 4187): 폰 사진의 '식물' 낱말 → 같은 원드라이브 사진. 가짜 사진·가짜 서버만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {strictPairs, strictTwin, phoneGroups, resumeFrom, twinRows} from '../app/photo-twin-words-model.mjs';
import {linkTwinWords, startTwinWords, BATCH} from '../app/photo-twin-words.js';

const T = '2026-05-05T03:00:00.000Z', plus = (ms, from = T) => new Date(Date.parse(from) + ms).toISOString();
const ph = (n, x = {}) => ({kind: 'phone', source: 'phone', key: `ms:${n}`, phoneId: String(n), name: `P${n}.jpg`, taken_at: T, day: T.slice(0, 10), approx: false, video: false, size_bytes: 1000 + n, ...x});
const od = (n, x = {}) => ({kind: 'photo', source: 'onedrive', key: `O${n}`, id: `O${n}`, name: `P${n}.jpg`, taken_at: T, day: T.slice(0, 10), approx: false, size_bytes: 1000 + n, ...x});
const cell = o => ({...o, kind: 'od', video: o.kind === 'video'});
const ids = pairs => pairs.map(p => `${p.phone.key}>${p.od.key}`);

test('이름·찍은 때(2초)·크기가 모두 맞을 때만 같은 사진', () => {
  assert.equal(strictTwin(ph(1), cell(od(1, {name: 'p1.JPG', taken_at: plus(2000)}))), true);
  assert.equal(strictTwin(ph(1), cell(od(1, {taken_at: plus(2001)}))), false, '2초 넘음');
  assert.equal(strictTwin(ph(1), cell(od(1, {taken_at: plus(9 * 3600000)}))), false, '시간대 차이 9시간');
  assert.equal(strictTwin(ph(1), cell(od(1, {taken_at: '2026-05-05T12:00:00.000+09:00'}))), true, '같은 때를 다른 시간대로 적음');
  assert.equal(strictTwin(ph(1), cell(od(1, {size_bytes: 5}))), false, '편집본: 이름·때는 같고 크기가 다름');
  assert.equal(strictTwin(ph(1), cell(od(1, {name: 'P1(1).jpg'}))), false, '이름이 다르면 크기·때가 같아도 아님');
  assert.equal(strictTwin(ph(1), cell(od(1, {size_bytes: null}))), true, '크기를 모르면 이름·때로');
  assert.equal(strictTwin(ph(1), cell(od(1, {approx: true}))), false, '어림한 때'); assert.equal(strictTwin(ph(1), cell(od(1, {kind: 'video'}))), false);
  assert.equal(strictTwin(ph(1, {taken_at: ''}), cell(od(1))), false);
});
test('애매하면 잇지 않는다: 짝이 여럿이면 크기로 모두 같은 파일일 때만', () => {
  const two = [cell(od(1)), cell(od(1, {key: 'O1b', id: 'O1b'}))];
  assert.deepEqual(ids(strictPairs([ph(1)], two)), ['ms:1>O1', 'ms:1>O1b']);
  assert.deepEqual(strictPairs([ph(1)], [two[0], {...two[1], size_bytes: null}]), []);
  assert.deepEqual(strictPairs([ph(1), ph(2, {name: 'P1.jpg'})], [cell(od(1, {size_bytes: null}))]), [], '폰 사진 둘이 한 장을 가리킴');
  assert.deepEqual(ids(strictPairs([ph(1), ph(2)], [cell(od(2)), cell(od(1))])), ['ms:1>O1', 'ms:2>O2']);
});
test('네 낱말만, 숨긴 말은 빼고 넣을 줄을 만든다', () => {
  const row = (n, word, x = {}) => ({item_key: `ms:${n}`, word, score: .8, created_at: T, ...x});
  const g = phoneGroups([row(1, '식물'), row(1, '꽃'), row(1, '바다'), row(2, '나무', {hidden_at: T}), row(3, '화분', {score: null})]);
  assert.deepEqual(g.map(x => [x.id, x.words.map(w => w.word)]), [['1', ['식물', '꽃']], ['3', ['화분']]]);
  assert.deepEqual(twinRows('w', strictPairs([ph(1)], [cell(od(1, {day: '2026-05-06'}))]), g)[0],
    {workspace_id: 'w', source: 'onedrive', item_key: 'O1', word: '식물', origin: 'auto', label: 'ms:1', score: .8, taken_day: '2026-05-06'});
});
test('이어서 볼 자리: 마지막 자리와 7일 전 중 앞선 것', () => {
  const now = Date.parse('2026-06-10T00:00:00Z');
  assert.equal(resumeFrom(null, now), null);
  assert.equal(resumeFrom('2026-05-01T00:00:00Z', now), '2026-05-01T00:00:00.000Z'); assert.equal(resumeFrom('2026-06-09T00:00:00Z', now), '2026-06-03T00:00:00.000Z');
});

// ---- 가짜 서버: 표(겹침 무시·숨긴 줄 유지)와 원드라이브 쪽 읽기 ----
function world({phones, ods, words, now = Date.parse('2026-12-20T00:00:00Z')}) {
  const table = words.map(w => ({source: 'phone', score: .9, hidden_at: null, origin: 'auto', label: 'mlkit:1', ...w}));
  const log = {api: [], library: 0, asked: [], failPost: false, failLibrary: false}; let seq = 0;
  const rt = {context: {read: () => ({workspace: {id: 'w'}})}, async api(path, opt = {}) {
    const u = new URL(path, 'https://x.invalid'), q = u.searchParams; log.api.push([opt.method || 'GET', path]);
    if (opt.method === 'POST') {
      if (log.failPost) throw new Error('500');
      assert.equal(q.get('on_conflict'), 'workspace_id,source,item_key,word'); assert.match(opt.prefer, /ignore-duplicates/);
      for (const r of opt.body) if (!table.some(t => t.source === r.source && t.item_key === r.item_key && t.word === r.word)) table.push({...r, hidden_at: null, created_at: new Date(now + seq++).toISOString()});
      return null;
    }
    const list = v => v.slice(4, -1).split(',').map(x => x.replace(/^"|"$/g, ''));
    let rows = table.filter(t => t.source === q.get('source').slice(3));
    if (q.get('label')?.startsWith('in.')) rows = rows.filter(t => list(q.get('label')).includes(t.label)); else if (q.get('label')) rows = rows.filter(t => t.label.startsWith('ms:'));
    if (q.get('item_key')) rows = rows.filter(t => list(q.get('item_key')).includes(t.item_key));
    if (q.get('word_key')) rows = rows.filter(t => list(q.get('word_key')).includes(t.word));
    if (q.get('hidden_at')) rows = rows.filter(t => !t.hidden_at);
    if (q.get('created_at')) rows = rows.filter(t => t.created_at >= q.get('created_at').slice(4));
    const up = q.get('order')?.startsWith('created_at.asc');
    if (q.get('order')) rows.sort((a, b) => (up ? 1 : -1) * a.created_at.localeCompare(b.created_at) || a.item_key.localeCompare(b.item_key));
    const at = Number(q.get('offset') || 0); return rows.slice(at, at + Number(q.get('limit')));
  }};
  const phone = {usable: true, hello: async () => ({key: 'k'}), byIds: async want => { log.asked.push(...want); return phones.filter(p => want.includes(p.phoneId)); }};
  const library = async (_, {cursor, limit}) => {
    log.library++; if (log.failLibrary) throw new Error('502');
    const rows = ods.filter(o => o.taken_at < cursor.t || (o.taken_at === cursor.t && o.id < cursor.id)).sort((a, b) => b.taken_at.localeCompare(a.taken_at) || b.id.localeCompare(a.id)), items = rows.slice(0, limit);
    return {items, next: rows.length > limit ? {t: items.at(-1).taken_at, id: items.at(-1).id} : null};
  };
  const run = (x = {}) => linkTwinWords(rt, {phone, library, status: async () => ({connected: true}), now: () => now, ...x});
  return {table, log, run, rt, phone, library, linked: () => table.filter(t => t.source === 'onedrive' && /^ms:/.test(t.label)).map(t => `${t.item_key}:${t.word}`).sort()};
}
const many = n => Array.from({length: n}, (_, i) => i + 1);
const when = i => plus(i * 3600000);

test('한 번 끝나면 새 사진만: 다시 켜면 옛 사진을 다시 묻지 않고, 사람이 지운 말은 그대로다', async () => {
  const N = BATCH * 2 + 5, w = world({phones: many(N).map(i => ph(i, {taken_at: when(i)})), ods: many(N).map(i => od(i, {taken_at: when(i)})),
    words: many(N).map(i => ({item_key: `ms:${i}`, word: i % 2 ? '식물' : '꽃', created_at: when(i)}))});
  w.table.push({source: 'onedrive', item_key: 'O3', word: '식물', origin: 'auto', label: 'mlkit:9', hidden_at: T, created_at: T});
  assert.deepEqual(await w.run(), {why: 'done', seen: N, linked: N});
  assert.equal(w.linked().length, N - 1); assert.ok(w.table.find(t => t.item_key === 'O3').hidden_at, '지운 말이 되살아나지 않음');
  w.log.asked.length = 0; w.log.library = 0;
  await w.run();
  assert.deepEqual(w.log.asked, []); assert.equal(w.log.library, 0);
  w.table.push({source: 'phone', item_key: 'ms:999', word: '나무', hidden_at: null, score: .9, label: 'mlkit:1', created_at: when(N + 9)});
  await w.run(); assert.deepEqual(w.log.asked, ['999'], '새 사진만');
});
test('앱이 꺼지거나 서버가 실패하면 그 자리에서 멈추고, 다시 켜면 거기부터 잇는다', async () => {
  const N = BATCH * 3, w = world({phones: many(N).map(i => ph(i, {taken_at: when(i)})), ods: many(N).map(i => od(i, {taken_at: when(i)})),
    words: many(N).map(i => ({item_key: `ms:${i}`, word: '식물', created_at: when(i)}))});
  let step = 0; assert.equal((await w.run({rest: async () => { step++; }, alive: () => step < 2})).why, 'stopped');
  assert.equal(w.linked().length, BATCH);
  w.log.failPost = true; await assert.rejects(w.run()); w.log.failPost = false; w.log.failLibrary = true; await assert.rejects(w.run()); w.log.failLibrary = false;
  assert.equal(w.linked().length, BATCH); w.log.asked.length = 0;
  assert.equal((await w.run()).why, 'done'); assert.equal(w.linked().length, N); assert.equal(w.log.asked.length, BATCH * 2, '이미 이은 사진은 다시 읽지 않음');
});
test('늦게 올라온 사본은 7일 안이면 다시 찾고, 같은 시각 사진이 여러 쪽이어도 찾는다', async () => {
  const now = Date.parse('2026-05-08T00:00:00Z'), ods = many(130).map(i => od(1000 + i)), w = world({now, phones: [ph(1), ph(2)], ods, words: [1, 2].map(i => ({item_key: `ms:${i}`, word: '화분', created_at: plus(i)}))});
  ods.push(od(2)); await w.run(); assert.deepEqual(w.linked(), ['O2:화분']);
  ods.push(od(1)); await w.run(); assert.deepEqual(w.linked(), ['O1:화분', 'O2:화분']);
});
test('원드라이브·폰 사진이 없거나 앱이 아니면 아무것도 하지 않는다', async () => {
  const w = world({phones: [], ods: [], words: []});
  assert.equal((await w.run({status: async () => ({connected: false})})).why, 'onedrive'); assert.equal((await w.run({phone: {usable: false}})).why, 'off');
  assert.equal((await w.run({phone: {usable: true, hello: async () => ({key: ''})}})).why, 'phone'); assert.deepEqual(w.log.api, []);
  assert.equal(startTwinWords({KPTURuntime: {}, navigator: {userAgent: 'Mozilla/5.0 Chrome'}}), null);
});
test('앱에서는 한 번만 시작하고, 가려져 있으면 기다리며, 사진이 잠겼으면 하지 않는다', async () => {
  const doc = Object.assign(new EventTarget(), {visibilityState: 'hidden'}), win = {KPTURuntime: {}, navigator: {userAgent: 'x KPTUAndroid/0.5.50'}, document: doc, setTimeout};
  let runs = 0; const opt = {startMs: 1, stepMs: 1, run: async () => { runs++; return {why: 'done'}; }}, p = startTwinWords(win, opt);
  assert.equal(startTwinWords(win, opt), p); await new Promise(ok => setTimeout(ok, 20)); assert.equal(runs, 0);
  doc.visibilityState = 'visible'; doc.dispatchEvent(new Event('visibilitychange')); assert.deepEqual(await p, {why: 'done'}); assert.equal(runs, 1);
  assert.deepEqual(await startTwinWords({...win, KPTUTwinWords: null, KPTUFeatureLock: {settings: () => ({}), anyHidden: () => true}}, opt), {why: 'locked'}); assert.equal(runs, 1);
});
