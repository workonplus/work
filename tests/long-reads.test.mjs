// 긴 목록 읽기: 서버는 limit를 크게 적어도 한 번에 1,000줄까지만 주고, 넘는 줄은 말없이 빠진다.
// ① app/에 limit가 1,000보다 큰 한 번 읽기가 새로 생기면 실패한다. ② 고친 읽기들이 1,001줄이 넘어도 마지막 줄까지 읽는지 진짜처럼 자르는 가짜 서버로 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {readRows, SERVER_ROWS} from '../app/page-reads.mjs';

const APP = new URL('../app/', import.meta.url);
const VENDORED = /(^|\/)(vendor|editor-lib|pdf-lib|markdown-lib)\/|-\d+\.\d+(\.\d+)?\//;
const numbers = text => new Map([...text.matchAll(/\b([A-Za-z_$][\w$]*)\s*=\s*(\d[\d_]*)\b(?!\s*[*+/.-])/g)].map(m => [m[1], Number(m[2].replaceAll('_', ''))]));
const fields = text => new Map([...text.matchAll(/\bconst\s+([A-Z][\w$]*)\s*=\s*(?:Object\.freeze\()?\{([^{}]*)\}/g)]
  .flatMap(m => [...m[2].matchAll(/([\w$]+)\s*:\s*(\d[\d_]*)/g)].map(k => [`${m[1]}.${k[1]}`, Number(k[2].replaceAll('_', ''))])));
const constants = text => new Map([...numbers(text), ...fields(text)]);
// 글 하나에서 주소에 적힌 limit 값이 1,000을 넘는 줄들. shared = 다른 파일이 내보낸 상수. 값을 알 수 없는 것(묶음 길이·받은 인자)은 세지 않는다.
function longReads(text, shared = new Map()) {
  const own = constants(text), out = [];
  for (const m of text.matchAll(/[?&'"`]limit=(?:(\d+)|\$\{([^}]*)\}|['"`]\s*\+\s*([\w$.]+))/g)) {
    const line = text.slice(text.lastIndexOf('\n', m.index) + 1, m.index);
    if (/^\s*(\/\/|\*)/.test(line)) continue;
    const values = m[1] ? [Number(m[1])] : [...(m[2] ?? m[3]).matchAll(/[A-Za-z_$][\w$.]*|\d+/g)].map(([v]) => (/^\d/.test(v) ? Number(v) : own.get(v) ?? shared.get(v) ?? 0));
    if (values.some(v => v > SERVER_ROWS)) out.push(text.slice(0, m.index).split('\n').length);
  }
  return out;
}

test('app/ 전체: limit가 1,000을 넘는 한 번 읽기가 없다(page-reads.mjs의 readRows·readPages로 잇는다)', () => {
  const files = readdirSync(APP, {recursive: true}).map(f => String(f).replaceAll('\\', '/')).filter(f => /\.m?js$/.test(f) && !VENDORED.test(f));
  assert.ok(files.length > 500, `${files.length}`);
  const texts = files.map(f => [f, readFileSync(new URL(f, APP), 'utf8')]);
  const shared = new Map();
  for (const [, text] of texts) for (const m of text.matchAll(/^export const [^\n;]+(?:;|$)/gm)) for (const [k, v] of constants(m[0])) shared.set(k, v);
  assert.deepEqual(texts.flatMap(([f, text]) => longReads(text, shared).map(n => `app/${f}:${n}`)), []);
});
test('검사기: 숫자·상수·다른 파일 상수·더하기 꼴을 잡고, 1,000 이하·이어 읽기·주석·글자 수 한도는 잡지 않는다', () => {
  for (const bad of ['api(`/rest/v1/x?a=1&limit=5000`)', "api('/rest/v1/x?limit=1001')", 'const CAP = 2_000;\napi(`${T}?a&limit=${CAP}`)', 'api(`${T}?a&limit=${FAR}`)', "const N = 3000;\napi(T + '&limit=' + N)",
    'const CAP = Object.freeze({rows: 4000});\napi(`${T}?a&limit=${CAP.rows}`)', 'const M = 1000;\napi(`${T}?a&limit=${1001}`)']) assert.equal(longReads(bad, new Map([['FAR', 9000]])).length, 1, bad);
  for (const good of ['api(`${T}?a&limit=1000&offset=${o}`)', 'const PAGE = 300;\napi(`${T}?a&limit=${PAGE}`)', 'api(`${T}?a&limit=${ids.length}`)', '// 전에는 &limit=5000', 'prepareSave({value, limit:100000})']) assert.deepEqual(longReads(good), [], good);
});

// ---- 진짜처럼 한 번에 1,000줄까지만 주는 가짜 서버 ----
const WS = 'b0000000-0000-4000-8000-000000000001', TOTAL = 2345;
const id = n => `e0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
function server(make, total = TOTAL) {
  const all = Array.from({length: total}, (_, i) => make(i + 1)), paths = [];
  const api = async path => {
    paths.push(path);
    const q = new URL(path, 'https://x.test').searchParams, from = Number(q.get('offset') || 0);
    return all.slice(from, from + Math.min(Number(q.get('limit') || SERVER_ROWS), SERVER_ROWS));
  };
  return {paths, api, context: {read: () => ({workspace: {id: WS}, user: {id: 'u'}})}};
}

test('readRows: 끝까지 순서대로, 상한이 있으면 그만큼만, 실패·이상한 답은 전체 실패(soft면 빈 목록)', async () => {
  const rt = server(n => n), got = await readRows(rt, '/rest/v1/x?order=id.asc');
  assert.deepEqual([got.length, got[0], got.at(-1)], [TOTAL, 1, TOTAL]);
  assert.ok(rt.paths.every(p => /&limit=1000&offset=\d+$/.test(p)));
  assert.equal((await readRows(server(n => n, 5000), '/x?a', {max: 3001})).length, 3001);
  assert.equal((await readRows(server(n => n, 1000), '/x?a')).length, 1000);
  const few = server(n => n, 3); await readRows(few, '/x?a'); assert.equal(few.paths.length, 1, '적은 목록은 전처럼 한 번만 묻는다');
  let seen; await readRows({api: async (_, o) => { seen = o; return []; }}, '/x?a', {options: {singleFlight: false}}); assert.deepEqual(seen, {singleFlight: false});
  await assert.rejects(readRows({api: async () => null}, '/x?a'));
  assert.deepEqual(await readRows({api: async () => null}, '/x?a', {soft: true}), []);
  await assert.rejects(readRows({api: async p => { if (/offset=2000/.test(p)) throw new Error('끊김'); return Array(1000).fill(0); }}, '/x?a'), /끊김/);
});

const at = '2026-01-01T00:00:00Z';
const READS = {
  '지금 상황': [n => ({id: id(n)}), async rt => (await (await import('../app/business-now-data.js')).readNow(rt)).rows],
  '메모': [n => ({id: id(n)}), async rt => (await (await import('../app/memo-data.js')).readMemos(rt)).memos],
  '노트 폴더': [n => ({id: id(n)}), async rt => (await (await import('../app/note-folders-data.js')).readNoteFolders(rt)).folders],
  '폴더 색·순서': [n => ({id: id(n)}), async rt => (await import('../app/folder-prefs-data.js')).readFolderPrefs(rt.api, WS)],
  '관련에서 숨긴 줄': [n => ({id: id(n)}), async rt => (await (await import('../app/note-related-hidden-data.js')).readRelatedHidden(rt)).rows],
  '달리기 기록': [n => ({id: id(n)}), async rt => (await import('../app/repeat-data.js')).readRunMarks({from: '2026-01-01', to: '2026-12-31'}, rt)],
  '별표': [n => ({id: id(n), source: 'phone', item_key: `ms:${n}`}), async rt => (await import('../app/diary-onedrive.js')).readStars(2026, 1, rt)],
  '습관 내용': [n => ({id: id(n), created_at: at, raw_text: `줄 ${n}`, metadata: {habit: {track: id(1), day: '2026-01-01'}}}), async rt => (await import('../app/habit-note.js')).readHabitNotes(rt)],
  '식물 기록': [n => ({id: id(n), note_id: id(1)}), async rt => (await import('../app/life-plants-data.js')).readLogSummary([id(1)], rt)],
};
for (const [name, [make, read]] of Object.entries(READS)) test(`${name}: 1,000줄이 넘어도 마지막 줄까지 읽고, 쪽 순서는 겹치지 않는 칸으로 끝난다`, async () => {
  const rt = server(make), got = await read(rt), last = make(TOTAL);
  assert.equal(got.length, TOTAL);
  assert.ok(got.some(r => r.id === last.id));
  assert.ok(rt.paths.every(p => /&order=[^&]*\bid\.(asc|desc)&limit=1000&offset=\d+$/.test(p)), rt.paths[0]);
});
