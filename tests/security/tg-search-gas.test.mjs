import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {build} from '../../scripts/ops/build-tg-search-hwp.mjs';
import {parsePut} from '../../cloudflare/tg-search/worker.mjs';

// 요청 #5557: 앱 스크립트의 텔레그램 찾기 보내기(docs/ops/tg-search.gs + tg-search-hwp.gs). 드라이브·네트워크 없음, 방·글은 모두 지어낸 것이다.
const read = p => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const feed = read('docs/ops/collector-feed.gs'), search = read('docs/ops/tg-search.gs'), hwp = read('docs/ops/tg-search-hwp.gs');
const plain = v => JSON.parse(JSON.stringify(v));
const code = search.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
function load({props = {}, answer = () => ({code: 200, body: {ok: true, added: 1}}), files = {}, extra = {}} = {}) {
  const store = {...props}, sent = [], logs = [];
  const reply = r => ({getResponseCode: () => r.code, getContentText: () => typeof r.body === 'string' ? r.body : JSON.stringify(r.body)});
  const ctx = {
    PropertiesService: {getScriptProperties: () => ({getProperty: k => store[k] ?? null, setProperty: (k, v) => { store[k] = v; }, deleteProperty: k => { delete store[k]; }})},
    CacheService: {getScriptCache: () => ({get: () => null, put() {}, remove() {}})}, LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock() {}})},
    ScriptApp: {getOAuthToken: () => 'tok', getProjectTriggers: () => [], deleteTrigger() {}}, Logger: {log: t => logs.push(String(t))}, Utilities: {sleep() {}},
    UrlFetchApp: {fetch: (url, opt = {}) => { sent.push({url, opt}); return reply(url.startsWith('https://find.') ? answer(url, opt) : files.fetch(url, opt)); }}, ...extra,
  };
  vm.createContext(ctx); for (const src of [feed, hwp, search]) vm.runInContext(src, ctx);
  return {ctx, store, sent, logs};
}
const SECRET = 's'.repeat(40), ROOM = {key: '-1001234567890', label: '가상지부 간부방', folder: {getFoldersByName: () => ({hasNext: () => false})}};
const raw = (id, extra = {}) => ({message_id: id, date_utc: '2026-12-31T05:00:00Z', sender_id: 5, sender_name: '가상 사람', text: '간담회 자료', ...extra});

test('한글 읽기 파일은 서버와 같은 원본에서 만든 것 그대로다', () => assert.equal(hwp, build(), 'node scripts/ops/build-tg-search-hwp.mjs 를 다시 돌린다'));

test('파일에 방 이름·비밀값·폴더 번호가 없고, 로그에 글·이름을 넘기지 않으며, 원본을 고치는 말이 없다', () => {
  assert.doesNotMatch(code, /1[A-Za-z0-9_-]{30,}|setTrashed|setContent\(|moveTo|createFile|setName/);
  for (const m of code.matchAll(/Logger\.log\(([\s\S]*?)\);/g)) assert.doesNotMatch(m[1], /\.label|\.text\b|room\.key|\.file\b|secret\)/, m[0].slice(0, 80));
  assert.equal([...code.matchAll(/method: 'delete'/g)].length, 1, '지우기는 임시본 치우기 한 곳');
  assert.doesNotMatch(code, /supabase/i, 'Supabase로 보내지 않는다');
});

test('메시지 → 보낼 모양을 받는 쪽이 그대로 읽는다: 첨부 이름·종류, 내 글, 시스템 글 빼기', () => {
  const {ctx} = load(), p = (o, f = 'json_file_0001') => ctx.tgSearch_parse_(JSON.stringify(o), f);
  const list = [p(raw(3)), p(raw(1, {text: '', media_type: 'document', original_filename: '가상 계획.hwp'})), p(raw(2, {text: '', media_type: 'photo', attachment_path: 'files/2026-12/2_attachment.jpg'})),
    p(raw(4, {service_action: 'join', text: ''})), p(raw(5, {text: ' '})), p(raw(6, {sender_is_self: true})), p(raw(3)), ctx.tgSearch_parse_('{', 'x')];
  const rows = plain(ctx.tgSearchRows(list, {1: {id: 'drive_id_0001', md5: 'a'.repeat(32)}}));
  assert.deepEqual(rows.map(r => r.id), [1, 2, 3, 6]);
  assert.deepEqual(rows[0], {id: 1, at: '2026-12-31T05:00:00.000Z', who: '가상 사람', file: '가상 계획.hwp', kind: 'doc', file_id: 'drive_id_0001', md5: 'a'.repeat(32)});
  assert.deepEqual([rows[1].kind, rows[1].file], ['photo', undefined]); assert.equal(rows[3].who, '나');
  const got = parsePut({room: ROOM.key, label: ROOM.label, messages: rows}, Date.parse('2027-01-01')); assert.equal(got.messages.length, 4);
});

test('나누기: 150개·2만 자 안, 끝낸 달은 구간으로 줄였다 되돌려도 같다', () => {
  const {ctx} = load(), rows = Array.from({length: 400}, (_, i) => ({id: i + 1, text: '가'.repeat(i % 5 ? 20 : 900)})), parts = plain(ctx.tgSearchSplit(rows));
  assert.deepEqual(parts.flat(), rows); for (const q of parts) assert.ok(q.length <= 150 && q.reduce((n, r) => n + r.text.length, 0) <= 20000);
  const back = {}; for (let i = 0; i < 150; i++) back[`-100${1000000000 + i}`] = ['2025-11', '2025-12', '2026-01', '2026-02', '2026-04', '2026-12', '2027-01'];
  const text = JSON.stringify(ctx.tgSearchPack({back, fetch: {d: '2027-01-01', n: 5}, last: 'x'})); assert.ok(Buffer.byteLength(text) < 9000, String(text.length));
  assert.deepEqual(plain(ctx.tgSearchState(JSON.parse(text))).back, back); assert.deepEqual(plain(ctx.tgSearchState({back: {x: 'y'}, fetch: 5})).back, {});
});

test('매시 보내기: 꺼짐·가족 방 확인 안 됨·가족 방이면 보내지 않고, 켜면 보낸 자리 뒤만 보낸다', () => {
  const list = ctx => [7, 8, 9].map(id => ctx.tgSearch_parse_(JSON.stringify(raw(id)), 'json_file_0001')), days = ['2026-12-31'];
  for (const [on, family, room] of [['끔', 'ok', ROOM], ['켬', 'none', ROOM], ['켬', 'missing', ROOM], ['켬', 'many', ROOM], ['켬', 'ok', {...ROOM, family: true}]]) {
    const t = load({props: {TG_SEARCH_ON: on, TG_SEARCH_SECRET: SECRET}}); t.ctx.tgSearch_collect_({state: {fetch: {n: 0}}}, room, family, list(t.ctx), days); assert.equal(t.sent.length, 0, `${on} ${family}`);
  }
  const t = load({props: {TG_SEARCH_ON: '켬', TG_SEARCH_SECRET: SECRET, TG_SEARCH_ROOMS: JSON.stringify({[ROOM.key]: '7'})}});
  t.ctx.tgSearch_collect_({state: {fetch: {n: 0}}}, ROOM, 'ok', list(t.ctx), days);
  assert.equal(t.sent.length, 1); assert.equal(t.sent[0].url, 'https://find.bokdoong.com/put'); assert.equal(t.sent[0].opt.headers['x-tg-search-secret'], SECRET);
  assert.deepEqual(JSON.parse(t.sent[0].opt.payload).messages.map(m => m.id), [8, 9]); assert.equal(JSON.parse(t.store.TG_SEARCH_ROOMS)[ROOM.key], '9');
  assert.doesNotMatch(t.logs.join(), /간담회|간부방/);
});

test('매시 보내기 실패: 멈추고 자리를 옮기지 않으며, 텔레그램 보내기로 오류를 던지지 않는다', () => {
  for (const answer of [() => ({code: 401, body: {}}), () => ({code: 429, body: {}}), () => ({code: 503, body: {}}), () => ({code: 200, body: '<html>'}), () => { throw new Error('간담회'); }]) {
    const t = load({props: {TG_SEARCH_ON: '켬', TG_SEARCH_SECRET: SECRET}, answer}), run = {state: {fetch: {n: 0}}};
    t.ctx.tgSearch_collect_(run, ROOM, 'ok', [t.ctx.tgSearch_parse_(JSON.stringify(raw(7)), 'f')], ['2026-12-31']); t.ctx.tgSearch_collect_(run, ROOM, 'ok', [t.ctx.tgSearch_parse_(JSON.stringify(raw(8)), 'f')], ['2026-12-31']);
    assert.equal(t.sent.length, 1); assert.equal(t.store.TG_SEARCH_ROOMS, undefined); assert.ok(run.search.stop); assert.doesNotMatch(t.logs.join(), /간담회/);
  }
  const short = load({props: {TG_SEARCH_ON: '켬', TG_SEARCH_SECRET: 'x'}}); short.ctx.tgSearch_collect_({state: {fetch: {n: 0}}}, ROOM, 'ok', [short.ctx.tgSearch_parse_(JSON.stringify(raw(7)), 'f')], ['2026-12-31']); assert.equal(short.sent.length, 0);
});

test('지난 것: 가족 방을 확인하지 못하면 시작하지 않는다', () => {
  const t = load({props: {TG_SEARCH_ON: '켬', TG_SEARCH_SECRET: SECRET}}); t.ctx.tgFeed_rooms_ = () => ({rooms: [ROOM], missing: [], family: 'none'});
  t.ctx.tgSearch_back(); assert.equal(t.sent.length, 0); assert.match(t.logs.join(), /가족 방을 확인하지 못해/);
});

test('구글 임시본: 만든 복사본만 지우고, 못 지우면 적어 두었다 다음에 지운다', () => {
  const calls = []; let gone = 500;
  const files = {fetch: (url, opt) => { calls.push(`${(opt.method || 'get')} ${url.replace(/^.*\/files\//, '').replace(/\?.*$/, '')}`); return /\/copy\?/.test(url) ? {code: 200, body: {id: 'copy_file_0001'}} : opt.method === 'delete' ? {code: gone, body: ''} : /export/.test(url) ? {code: 200, body: '문서 글자'} : {code: 200, body: {size: '1000'}}; }};
  const t = load({files});
  assert.equal(t.ctx.tgSearch_docText_('orig_file_0001', 'pdf'), '문서 글자');
  assert.deepEqual(calls.filter(c => c.startsWith('delete')), ['delete copy_file_0001']); assert.equal(t.store.TG_SEARCH_TEMP, '["copy_file_0001"]');
  gone = 204; t.ctx.tgSearch_cleanTemp_(); assert.equal(t.store.TG_SEARCH_TEMP, undefined);
  assert.equal(calls.some(c => c === 'delete orig_file_0001'), false); assert.equal(t.ctx.tgSearch_docText_('../etc', 'pdf'), '');
  const n = calls.length; assert.equal(t.ctx.tgSearch_docText_('orig_file_0001', 'zip'), ''); assert.ok(calls.slice(n).every(c => c.startsWith('get')));
});

test('한글 파일: 서버가 읽는 글자와 같고, HWPX와 깨진 파일도 다룬다', async () => {
  const {ctx} = load();
  assert.equal(ctx.tgSearchHwp.xml('<hp:p><hp:t>역무 자동화</hp:t></hp:p><hp:p><hp:t>대응 &amp; 계획</hp:t></hp:p><hp:p></hp:p>'), '역무 자동화\n대응 & 계획');
  assert.equal(ctx.tgSearchHwp.read(new Uint8Array(2048), 100), '');
  const {hwpRead} = await import('../../supabase/functions/_shared/hwp-text.mjs'), bytes = new Uint8Array(readFileSync(new URL('../fixtures/hwp-lab/sample.hwp', import.meta.url)));
  const want = (await hwpRead(bytes, {maxChars: 12000})).text; assert.ok(want.length > 20);
  // 앱 스크립트의 getBytes()는 음수가 섞인 수 배열이다.
  assert.equal(ctx.tgSearchHwp.read(vm.runInContext('a => new Uint8Array(a)', ctx)([...new Int8Array(bytes.buffer)]), 12000), want);
});
