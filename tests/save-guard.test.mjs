import {readFileSync} from 'node:fs';
// 앱 점검 03: 글 저장 공용 '그사이 바뀌었나' 확인(app/save-guard.mjs)과 잊지 말기 글 저장(basket-data.js saveUpdateText).
import test from 'node:test';
import assert from 'node:assert/strict';
import {saveIfSame, versionGuard, saveLook, saveAttrs, paintSave} from '../app/save-guard.mjs';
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

// ── 칸 하나둘 저장(saveColumns)·연달아 저장(createRowQueue) ──
import {saveColumns, saveAsking, createRowQueue, changedOnly, sameValue} from '../app/save-guard.mjs';
// 가짜 서버: 주소에 붙은 조건(id·updated_at·칸 값)이 모두 맞아야 고친다.
function table(row) {
  const log = {row, gets: 0, patches: 0, paths: []};
  log.api = async (path, options = {}) => {
    const q = new URL(path, 'https://x.invalid').searchParams; log.paths.push(path);
    if (options.method !== 'PATCH') { log.gets++; return log.row ? [structuredClone(log.row)] : []; }
    const hit = log.row && [...q].every(([k, v]) => k === 'select' || (v === 'is.null' ? log.row[k] == null : v === `eq.${log.row[k]}`));
    if (!hit) return [];
    log.patches++; Object.assign(log.row, options.body); return [structuredClone(log.row)];
  };
  return log;
}
const LINE = () => ({id: 'l', title: '처음', summary: null, year: 2026, updated_at: 'T0'});
const put = (s, body, more = {}) => saveColumns({api: s.api, at: '/rest/v1/x?id=eq.l', base: LINE(), body, ...more});

test('칸 저장: 그대로면 읽지 않고 바로 저장하고, 다른 칸만 바뀌었으면 한 번 읽어 저장한다', async () => {
  const s = table(LINE()); assert.equal((await put(s, {title: '내 것', updated_at: 'T1'})).title, '내 것'); assert.deepEqual([s.gets, s.patches], [0, 1]);
  const o = table({...LINE(), summary: '남의 요약', updated_at: 'T9'}); await put(o, {title: '내 것', updated_at: 'T1'});
  assert.deepEqual([o.row.title, o.row.summary, o.gets, o.patches], ['내 것', '남의 요약', 1, 1]);
});
test('칸 저장: 고치려는 칸이 바뀌었으면 멈추고, 없는 줄은 저장됐다고 하지 않고, 이미 같은 글이면 막지 않는다', async () => {
  for (const versioned of [true, false]) {
    const s = table({...LINE(), title: '남의 것', updated_at: versioned ? 'T9' : 'T0'});
    await assert.rejects(put(s, {title: '내 것'}, {versioned}), e => e.code === 'note_changed' && e.fresh.title === '남의 것'); assert.equal(s.patches, 0);
    await assert.rejects(put(table(null), {title: '내 것'}, {versioned}), e => e.code === 'note_missing');
    assert.equal((await put(table({...LINE(), title: '내 것', updated_at: 'T9'}), {title: '내 것'}, {versioned})).title, '내 것');
  }
  // 판을 옮기지 않고 칸만 바꾼 쓰기도 잡는다. 견줄 칸(check)만 본다.
  await assert.rejects(put(table({...LINE(), title: '남의 것'}), {title: '내 것'}), e => e.code === 'note_changed');
  assert.equal((await put(table({...LINE(), year: 1, updated_at: 'T9'}), {title: '내 것', year: 2}, {check: ['title']})).year, 2);
});
test('칸 저장: 긴 글과 묶음 값은 주소에 싣지 않고 먼저 읽어 견준다', async () => {
  const long = '가'.repeat(2000), s = table({...LINE(), summary: long, updated_at: undefined});
  await saveColumns({api: s.api, at: '/rest/v1/x?id=eq.l', base: {...LINE(), summary: long}, body: {summary: '짧게'}, versioned: false});
  assert.equal(s.row.summary, '짧게'); assert.equal(s.gets, 1); assert.ok(s.paths.every(p => p.length < 400));
  assert.ok(sameValue({a: 1, b: null}, {b: '', a: 1})); assert.ok(!sameValue({a: [1, 2]}, {a: [2, 1]}));
  assert.deepEqual(changedOnly({title: '처음', summary: '', year: 2027}, LINE()), {year: 2027});
});
test('연달아 고친 내 앞 값은 그사이 바뀜이 아니다 — 앞 저장이 도는 중이어도, 답이 끊겼어도', async () => {
  const s = table(LINE()), queue = createRowQueue(); let cut = false;
  const api = async (p, o) => { await new Promise(r => setTimeout(r, 5)); const out = await s.api(p, o); if (cut && o?.method === 'PATCH') { cut = false; throw new Error('끊김'); } return out; };
  const save = (from, to) => queue('l', {title: from}, {title: to}, seen => saveColumns({api, at: '/rest/v1/x?id=eq.l', base: {...LINE(), title: from}, body: {title: to, updated_at: to}, seen}));
  await Promise.all([save('처음', '하나'), save('하나', '둘')]); assert.equal(s.row.title, '둘');
  cut = true; await assert.rejects(save('둘', '셋')); await save('둘', '넷'); assert.equal(s.row.title, '넷'); // 화면은 '둘'로 되돌렸지만 서버에는 '셋'
  s.row.title = '남의 것'; s.row.updated_at = 'T9'; await assert.rejects(save('넷', '다섯'), e => e.code === 'note_changed');
});

// 보기만 하는 화면(일기의 습관 한 줄)이 같은 줄을 읽어도, 옛 줄을 띄워 둔 습관 화면의 저장은 다른 기기의 고침을 묻지 않고 덮지 않는다.
test('기록 줄: 보기만 하는 읽기(look)는 견줄 줄을 바꾸지 않는다 — 다른 기기가 고친 뒤 일기를 열어도 저장은 note_changed', async () => {
  const {readEntries, updateEntry} = await import('../app/repeat-data.js');
  const row = {id: 'e-look', track_id: 't', day: '2026-12-24', kind: 'meal', data: {items: [{name: '가'}]}, photo: null, deleted_at: null, updated_at: '2026-12-24T00:00:00+00:00'};
  const rt = {context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w'}})}, api: async (path, options = {}) => {
    const q = new URL(path, 'https://x.invalid').searchParams;
    if ((options.method || 'GET') === 'GET') return [structuredClone(row)];
    if (q.get('updated_at') && q.get('updated_at') !== `eq.${row.updated_at}`) return [];
    Object.assign(row, structuredClone(options.body), {updated_at: '2026-12-24T09:00:00+00:00'}); return [structuredClone(row)];
  }};
  const range = {from: '2026-12-01', to: '2026-12-31', kinds: ['meal']};
  await readEntries(range, rt); // 홈이 읽어 띄움
  Object.assign(row, {data: {items: [{name: '가'}, {name: '다른 기기'}]}, updated_at: '2026-12-24T00:30:00+00:00'});
  assert.equal((await readEntries({...range, look: true}, rt))[0].data.items.length, 2); // 일기는 새 값을 본다
  await assert.rejects(updateEntry('e-look', {data: {items: [{name: '가'}, {name: '나'}]}}, rt), e => e.code === 'note_changed');
  assert.equal(row.data.items[1].name, '다른 기기');
  assert.match(readFileSync(new URL('../app/diary.js', import.meta.url), 'utf8'), /d\.readEntries\(\{[^)]*look:true\}, rt\)/);
});
// 식사·운동 기록 줄(repeat-data.js): 저장이 실패한 뒤 목록을 다시 읽어도, 그사이 다른 기기가 고친 기록을 [다시 시도]가 묻지 않고 덮지 않는다.
test('기록 줄: 저장 실패 → 다른 기기가 고침 → 목록 다시 읽기 → 다시 저장은 note_changed, 고른 뒤에는 그 줄 위에 저장', async () => {
  const {readEntries, updateEntry} = await import('../app/repeat-data.js');
  const row = {id: 'e-hold', track_id: 't', day: '2026-12-24', kind: 'distance', data: {meters: 3000}, photo: null, deleted_at: null, updated_at: '2026-12-24T00:00:00+00:00'};
  let fail = 0, n = 0; const patches = [];
  const rt = {context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w'}})}, api: async (path, options = {}) => {
    const q = new URL(path, 'https://x.invalid').searchParams;
    if ((options.method || 'GET') === 'GET') return [structuredClone(row)];
    if (fail) { fail--; throw new Error('합성 실패'); }
    if (q.get('updated_at') && q.get('updated_at') !== `eq.${row.updated_at}`) return [];
    patches.push(options.body); Object.assign(row, structuredClone(options.body), {updated_at: `2026-12-24T01:00:0${++n}+00:00`}); return [structuredClone(row)];
  }};
  const read = () => readEntries({from: '2026-12-01', to: '2026-12-31', kinds: ['distance']}, rt);
  await read();
  fail = 1; await assert.rejects(updateEntry('e-hold', {data: {meters: 4000}}, rt), /합성 실패/);
  Object.assign(row, {data: {meters: 9000}, updated_at: '2026-12-24T00:30:00+00:00'}); await read(); // 다른 기기가 고치고, 화면이 목록을 다시 읽음
  await assert.rejects(updateEntry('e-hold', {data: {meters: 4000}}, rt), e => e.code === 'note_changed' && e.fresh.data.meters === 9000);
  assert.equal(row.data.meters, 9000); assert.equal(patches.length, 0);
  // 그대로 두기로 한 뒤 또 바뀌고 목록을 다시 읽었으면, [내 글로 저장]도 다시 묻는다.
  Object.assign(row, {data: {meters: 9900}, updated_at: '2026-12-24T00:40:00+00:00'}); await read();
  await assert.rejects(updateEntry('e-hold', {data: {meters: 4000}}, rt), e => e.code === 'note_changed' && e.fresh.data.meters === 9900);
  const saved = await updateEntry('e-hold', {data: {meters: 4000}}, rt); assert.equal(saved.data.meters, 4000); assert.equal(row.data.meters, 4000);
  // 저장된 뒤에는 다시 읽은 줄이 기준이다(혼자 고치면 묻지 않는다).
  Object.assign(row, {photo: [{src: 'ph', id: 'p'}], updated_at: '2026-12-24T02:00:00+00:00'}); await read();
  assert.equal((await updateEntry('e-hold', {data: {meters: 5000}}, rt)).data.meters, 5000);
});

// SAVE1: [저장] 단추 상태 공용 한 곳.
test('SAVE1 saveLook: 고친 것이 먼저(저장 중에 또 고쳐도 켜짐) → 저장 중 → 저장됨 → 넣은 것 없음', () => {
  assert.equal(saveLook({changed: true, busy: true, saved: true}), 'on');
  assert.equal(saveLook({busy: true, saved: true}), 'busy');
  assert.equal(saveLook({saved: true}), 'saved');
  assert.equal(saveLook({}), 'off');
});
test('SAVE1 saveAttrs와 paintSave가 같은 상태에 같은 속성을 쓴다(켜지면 모두 걷음, 글자·disabled는 안 건드림)', () => {
  for (const state of ['on', 'busy', 'saved', 'off']) {
    const attrs = new Map([['aria-disabled', 'x'], ['aria-busy', 'x'], ['title', 'x']]), b = {dataset: {}, setAttribute: (k, v) => attrs.set(k, v), removeAttribute: k => attrs.delete(k)};
    paintSave(b, state);
    const html = Object.fromEntries([...saveAttrs(state).matchAll(/ ([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
    assert.deepEqual({'data-save-state': b.dataset.saveState, ...Object.fromEntries(attrs)}, html, state);
    assert.equal('aria-disabled' in html, state !== 'on');
    assert.deepEqual(Object.keys(b).filter(k => ['textContent', 'disabled'].includes(k)), []);
  }
  paintSave(null, 'on'); // 단추가 없는 화면
});
