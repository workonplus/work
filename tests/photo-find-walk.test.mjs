// PHOTOFIND(사용자 12/20): 사진 찾기 결과를 2000장 뒤로도 끝까지 이어 받는 차례 계산(app/photo-find-walk.mjs)과 하루치 열쇠 읽기(app/photo-words.js readDayKeys).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createFindWalk, chunkEnd, monthsOf, dayBefore} from '../app/photo-find-walk.mjs';
import {readDayKeys} from '../app/photo-words.js';

const DAY = 86400000;
const dayAt = n => new Date(Date.UTC(2026, 9, 30) - n * DAY).toISOString().slice(0, 10);
// 지어낸 서버 app_photo_find: 날짜 내림차순(없음은 맨 끝), 끝 날짜가 있으면 날짜 없음은 빠짐, limit장과 more(supabase/migrations/20261209010000과 같은 규칙).
function server(rows, limit = 2000) {
  const asked = [];
  const all = rows.slice().sort((a, b) => (a.d ? 0 : 1) - (b.d ? 0 : 1) || String(b.d).localeCompare(String(a.d)) || (a.k < b.k ? -1 : 1));
  const pick = q => all.filter(r => q.p_words.every(w => r.words.includes(w)));
  return {asked,
    find: async q => {
      asked.push(q);
      const list = pick(q).filter(r => (!q.p_to || (r.d && r.d <= q.p_to)) && (!q.p_from || (r.d && r.d >= q.p_from)));
      return {items: list.slice(0, limit).map(({k, d}) => ({s: 'onedrive', k, d, w: 'word'})), more: list.length > limit};
    },
    dayKeys: async (q, day) => { asked.push({day}); return pick(q).filter(r => (r.d || null) === day).map(({k, d}) => ({s: 'onedrive', k, d, w: 'word'})); }};
}
const q = (w, o = {}) => ({p_words: [w], p_from: null, p_to: null, p_limit: 2000, ...o});
const id = (p, i) => `${p}${String(i).padStart(5, '0')}`;
async function walkAll(walk, watch = () => {}) { for (let i = 0; i < 99 && !walk.done(); i++) { await walk.step(); watch(); } assert.equal(walk.done(), true); return walk.list(); }

test('7천 장(하루 2,600장 몰림·날짜 없음 300장)을 모두 한 번씩, 최신순으로, 날짜 없음은 맨 끝', async () => {
  const rows = [];
  for (let i = 0; i < 3000; i++) rows.push({k: id('A', i), d: dayAt(Math.floor(i / 7)), words: ['가짜풀']});
  for (let i = 0; i < 2600; i++) rows.push({k: id('B', i), d: dayAt(500), words: ['가짜풀']});
  for (let i = 0; i < 1100; i++) rows.push({k: id('C', i), d: dayAt(501 + i), words: ['가짜풀']});
  for (let i = 0; i < 300; i++) rows.push({k: id('N', i), d: null, words: ['가짜풀']});
  const list = await walkAll(createFindWalk([q('가짜풀')], server(rows)));
  assert.equal(list.length, 7000);
  assert.equal(new Set(list.map(x => x.key)).size, 7000);
  const days = list.map(x => x.day || '');
  assert.deepEqual(days, days.slice().sort().reverse());
  assert.equal(list.slice(-300).every(x => x.day === null), true);
});

test('2000장 안이면 한 번만 묻는다 · 기간을 정하면 날짜 없음을 따로 읽지 않는다', async () => {
  const few = server([{k: 'a', d: dayAt(1), words: ['가']}, {k: 'b', d: null, words: ['가']}]);
  assert.equal((await walkAll(createFindWalk([q('가')], few))).length, 2);
  assert.equal(few.asked.length, 1);
  const many = server(Array.from({length: 30}, (_, i) => ({k: id('a', i), d: dayAt(i), words: ['가']})).concat({k: 'n', d: null, words: ['가']}), 10);
  const list = await walkAll(createFindWalk([q('가', {p_from: dayAt(20), p_to: dayAt(3)})], many));
  assert.equal(list.length, 18);
  assert.equal(many.asked.some(x => 'day' in x), false);
});

test('비슷한 말을 함께 찾아도: 이미 차례가 정해진 앞부분(ready) 사이로 나중 답이 끼지 않고, 빠짐·겹침이 없다', async () => {
  const rows = [];
  for (let i = 0; i < 400; i++) rows.push({k: id('A', i), d: dayAt(i), words: i % 5 ? ['가'] : ['가', '나']}); // 촘촘(물음 '가')
  for (let i = 0; i < 90; i++) rows.push({k: id('B', i), d: dayAt(i * 4), words: ['나']}); // 듬성
  for (let i = 0; i < 25; i++) rows.push({k: id('D', i), d: dayAt(33), words: ['나']}); // 하루 몰림
  rows.push({k: 'N1', d: null, words: ['나']});
  const walk = createFindWalk([q('가'), q('나')], server(rows, 20));
  let fixed = [];
  const list = await walkAll(walk, () => {
    const now = walk.list().slice(0, walk.ready()).map(x => x.key);
    assert.deepEqual(now.slice(0, fixed.length), fixed);
    assert.ok(now.length >= fixed.length);
    fixed = now;
  });
  assert.equal(list.length, rows.length);
  assert.equal(new Set(list.map(x => x.key)).size, rows.length);
  assert.equal(walk.ready(), rows.length);
});

test('받다가 실패하면 던지고, 다시 부르면 그 자리부터 · 비슷한 말 물음이 처음부터 실패하면 그 물음만 그만둔다', async () => {
  const s = server(Array.from({length: 50}, (_, i) => ({k: id('a', i), d: dayAt(i), words: ['가']})), 20);
  let n = 0;
  const walk = createFindWalk([q('가'), q('나')], {...s, find: async x => { if (x.p_words[0] === '나') throw new Error('also'); if (++n === 2) throw new Error('once'); return s.find(x); }});
  await walk.step();
  assert.equal(walk.list().length, 20);
  await assert.rejects(walk.step(), /once/);
  assert.equal(walk.list().length, 20);
  assert.equal((await walkAll(walk)).length, 50);
});

test('묶음 나누기: 하루를 쪼개지 않는다 · 달별 장수 · 전날', () => {
  const list = ['2026-03-02', '2026-03-01', '2026-03-01', '2026-03-01', '2026-02-01', null, null].map((day, i) => ({key: String(i), day}));
  assert.equal(chunkEnd(list, 0, 7, 2), 4);
  assert.equal(chunkEnd(list, 4, 7, 2), 6); // 날짜 없음은 나눠도 된다(늘 맨 끝)
  assert.equal(chunkEnd(list, 0, 3, 2), 3);
  assert.deepEqual(monthsOf(list), {'2026-03': 4, '2026-02': 1});
  assert.equal(dayBefore('2026-03-01'), '2026-02-28');
});

test('하루치 열쇠 읽기: 서버 찾기와 같은 규칙(앞부분·앨범 이름·모두 걸림), 여러 쪽, 특수 글자', async () => {
  const words = [];
  for (let i = 0; i < 2300; i++) words.push({source: 'onedrive', item_key: id('a', i), taken_day: '2026-01-01', word_key: '100%풀', word: '100%풀'});
  words.push({source: 'onedrive', item_key: 'zz', taken_day: null, word_key: '100%풀', word: '100%풀'}, {source: 'onedrive', item_key: 'odd', taken_day: '2026-01-01', word_key: '100칸풀', word: '100칸풀'});
  const items = [{tag_id: 't1', source: 'phone', item_key: 'ms:7', taken_day: '2026-01-01'}];
  const urls = [];
  let descs = null; // 설명 표가 아직 없는 서버
  const rt = {context: {read: () => ({workspace: {id: 'w'}})}, api: async url => {
    urls.push(url);
    const u = new URL(url, 'https://x.example'), p = u.searchParams, at = Number(p.get('offset') || 0);
    if (u.pathname.endsWith('/app_photo_tags')) return [{id: 't1', name: '내 100%풀 앨범'}, {id: 't2', name: '딴것'}];
    const none = p.get('taken_day') === 'is.null';
    if (u.pathname.endsWith('/app_photo_descs')) { if (!descs) throw Object.assign(new Error('no table'), {status: 404}); return descs.slice(at, at + Number(p.get('limit'))); }
    const rows = (u.pathname.endsWith('/app_photo_tag_items') ? items : words).filter(r => !none || !r.taken_day);
    return rows.slice(at, at + Number(p.get('limit')));
  }};
  const got = await readDayKeys(rt, {p_words: ['100%풀']}, '2026-01-01');
  assert.equal(got.length, 2301);
  assert.deepEqual(got.at(-1), {s: 'phone', k: 'ms:7', d: '2026-01-01', w: 'album'});
  assert.equal(got.some(x => x.k === 'odd' || x.k === 'zz'), false);
  assert.ok(urls.some(u => u.includes(`word_key=like.${encodeURIComponent('100\\%풀*')}`)));
  assert.deepEqual((await readDayKeys(rt, {p_words: ['100%풀']}, null)).map(x => x.k), ['zz']);
  // 이슈 5643번: 설명 글 가운데에 든 낱말도 같은 규칙으로 걸린다(찾는 말로도 걸리면 찾는 말).
  descs = [{source: 'phone', item_key: 'ms:8', taken_day: '2026-01-01'}, {source: 'onedrive', item_key: id('a', 0), taken_day: '2026-01-01'}];
  const more = await readDayKeys(rt, {p_words: ['100%풀']}, '2026-01-01');
  assert.equal(more.length, 2302); assert.equal(more.find(x => x.k === 'ms:8').w, 'desc'); assert.equal(more.find(x => x.k === id('a', 0)).w, 'word');
  assert.ok(urls.some(u => u.includes(`body=ilike.${encodeURIComponent('*100\\%풀*')}`)));
});
