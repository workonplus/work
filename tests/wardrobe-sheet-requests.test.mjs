import test from 'node:test';
import assert from 'node:assert/strict';

// 요청 4954: 시트를 읽을 때 쓸 것이 없는 옷·코디는 한 벌씩 읽지 않는다. 화면이 든 노트가 옛것이면 판(updated_at)을 한 번에 견줘 다시 본다. 가짜 자료만.
globalThis.window = {addEventListener() {}, removeEventListener() {}, dispatchEvent() {}};
const {applySheet, applyOutfits} = await import('../app/life-wardrobe-data.js');

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const folder = (n, name, parent = null, extra = {}) => ({id: U(n), parent_id: parent, name, sort_order: n, props_def: null, table_view: null, ...extra});
const clone = v => structuredClone(v);

// 노트 표만 흉내 내는 가짜 서버. 고치기는 판(updated_at)이 같을 때만 1행.
function server() {
  const notes = new Map(), log = []; let clock = 0;
  const stamp = () => `2026-10-06T01:00:00.${String(++clock).padStart(6, '0')}+00:00`;
  const rt = {context: {read: () => ({workspace: {id: U(9999)}})}, api: async (path, {method = 'GET', body} = {}) => {
    const url = new URL(path, 'http://x'), q = url.searchParams, id = (q.get('id') || '').replace(/^eq\./, '');
    if (url.pathname.includes('/rpc/')) return {ok: true, id: body.p_id, props_def: body.p_def, table_view: body.p_view};
    const many = id.match(/^in\.\((.*)\)$/)?.[1].split(',');
    if (method === 'GET') {
      log.push(many ? 'versions' : 'read');
      return (many || [id]).filter(x => notes.has(x)).map(x => { const row = clone(notes.get(x)); return q.get('select') === 'id,updated_at' ? {id: row.id, updated_at: row.updated_at} : row; });
    }
    if (method === 'POST') { const row = {id: body.id, raw_text: '', doc: null, attachments: [], props: null, metadata: {}, ...clone(body), updated_at: stamp()}; notes.set(row.id, row); log.push('create'); return [clone(row)]; }
    const row = notes.get(id); log.push('write');
    if (!row || q.get('updated_at') !== `eq.${row.updated_at}`) return [];
    Object.assign(row, clone(body)); return [clone(row)];
  }};
  const take = () => { const out = {read: 0, write: 0, versions: 0, create: 0}; for (const k of log.splice(0)) out[k]++; return out; };
  return {rt, notes, take, stamp};
}

const item = i => ({code: `K-${i}`, key: `K-${i}`, values: {'이름': `가짜 옷 ${i}`, '종류': '상의', '브랜드': '가짜상회', '사이즈': 'M'}, pic: null, photo: null, wear: null, body: null});

// 옷 60벌을 한 번 시트에서 만들어 둔 상태. held = 화면이 든 노트(그때의 사본).
async function closet() {
  const srv = server(), start = [folder(1, '가짜 옷장', null, {table_view: {life: 'wardrobe', wardrobe: {on: true}}}), folder(2, '상의', U(1))];
  const made = await applySheet(start, Array.from({length: 60}, (_, i) => ({item: item(i), id: null})), {}, srv.rt);
  assert.equal(made.failed, 0); assert.equal(made.rows.length, 60);
  const ids = new Map(made.rows.map(r => [r.row.metadata.wardrobe.sheet.code, r.row.id]));
  const screen = new Map(made.rows.map(r => [r.row.id, clone(r.row)]));
  const jobs = (change = {}) => Array.from({length: 60}, (_, i) => ({item: {...item(i), values: {...item(i).values, ...(change[i] || {})}}, id: ids.get(`K-${i}`)}));
  srv.take();
  const run = (list, opts) => applySheet(made.folders, list, {held: id => screen.get(id), ...opts}, srv.rt);
  return {...srv, ids, screen, jobs, run, folders: made.folders};
}

test('바뀐 것이 없는 60벌: 화면 노트를 안 주면(예전 길) 60번 읽고, 방금 읽은 목록이면 요청 0번', async () => {
  const c = await closet();
  await c.run(c.jobs(), {held: null});
  assert.deepEqual(c.take(), {read: 60, write: 0, versions: 0, create: 0});
  const out = await c.run(c.jobs(), {fresh: true});
  assert.deepEqual(c.take(), {read: 0, write: 0, versions: 0, create: 0});
  assert.deepEqual([out.rows.length, out.failed, out.gone.length], [0, 0, 0]);
});

test('2벌이 바뀐 시트: 그 2벌만 읽고 쓴다', async () => {
  const c = await closet(), out = await c.run(c.jobs({3: {'사이즈': 'L'}, 7: {'이름': '가짜 새 이름'}}), {fresh: true});
  assert.deepEqual(c.take(), {read: 2, write: 2, versions: 0, create: 0});
  assert.deepEqual(out.rows.map(r => [r.row.id, r.changed, r.made]).sort(), [[c.ids.get('K-3'), true, false], [c.ids.get('K-7'), true, false]].sort());
  assert.equal(c.notes.get(c.ids.get('K-7')).title, '가짜 새 이름');
});

test('화면 노트가 옛것(다른 기기가 새 시트를 반영): 판을 한 번에 견줘 그 옷만 다시 읽고, 되돌린 시트 값이 들어간다', async () => {
  const c = await closet(), id = c.ids.get('K-5');
  await c.run(c.jobs({5: {'이름': '가짜 둘째 이름'}}), {fresh: true}); c.take(); // 다른 기기: 서버는 둘째 이름, 이 화면(screen)은 옛 이름 그대로
  const out = await c.run(c.jobs(), {fresh: false}); // 시트가 첫 이름으로 되돌아옴 — 옛 노트만 보면 쓸 것이 없어 보인다
  assert.deepEqual(c.take(), {read: 1, write: 1, versions: 1, create: 0});
  assert.equal(c.notes.get(id).title, '가짜 옷 5'); assert.deepEqual(out.rows.map(r => r.row.id), [id]);
});

test('옛 목록이어도 바뀐 것이 없으면 판 확인 한 번뿐', async () => {
  const c = await closet();
  await c.run(c.jobs(), {fresh: false});
  assert.deepEqual(c.take(), {read: 0, write: 0, versions: 1, create: 0});
});

test('칸이 빠진 가벼운 줄·화면에 없는 옷은 읽는 길로', async () => {
  const c = await closet(), a = c.ids.get('K-1'), b = c.ids.get('K-2');
  const {raw_text: _, doc: __, ...light} = c.screen.get(a); c.screen.set(a, light); c.screen.delete(b);
  await c.run(c.jobs(), {fresh: true});
  assert.deepEqual(c.take(), {read: 2, write: 0, versions: 0, create: 0});
});

test('읽은 뒤 동시에 바뀜: 판이 어긋난 쓰기는 거절되고 다시 읽어, 그사이 고친 값을 덮지 않는다', async () => {
  const c = await closet(), id = c.ids.get('K-4'), real = c.rt.api; let once = true;
  c.rt.api = async (path, o = {}) => {
    if (o.method === 'PATCH' && once) { once = false; const row = c.notes.get(id); row.title = '가짜 손으로 고친 이름'; row.updated_at = c.stamp(); }
    return real(path, o);
  };
  const out = await c.run(c.jobs({4: {'이름': '가짜 시트 이름'}}), {fresh: true});
  assert.deepEqual(c.take(), {read: 2, write: 2, versions: 0, create: 0});
  assert.equal(c.notes.get(id).title, '가짜 손으로 고친 이름'); assert.equal(out.failed, 0);
});

test('코디도 쓸 것이 없으면 요청 0번, 옛 목록이면 판 확인 한 번, 바뀐 것만 쓴다', async () => {
  const c = await closet(), codes = new Map([...c.ids]), look = (name, code) => ({key: name, name, slots: {knit: [code]}});
  const items = [look('가짜 코디 1', 'K-0'), look('가짜 코디 2', 'K-1')];
  const made = await applyOutfits(c.folders, items.map(i => ({item: i, id: null})), codes, {}, c.rt);
  assert.equal(made.rows.length, 2);
  const screen = new Map(made.rows.map(r => [r.row.id, r.row])), ids = made.rows.map(r => r.row), jobs = list => list.map(i => ({item: i, id: ids.find(n => n.title === i.name).id}));
  const run = (list, fresh) => applyOutfits(made.folders, jobs(list), codes, {held: id => screen.get(id), fresh}, c.rt);
  c.take();
  await run(items, true); assert.deepEqual(c.take(), {read: 0, write: 0, versions: 0, create: 0});
  await run(items, false); assert.deepEqual(c.take(), {read: 0, write: 0, versions: 1, create: 0});
  const out = await run([items[0], look('가짜 코디 2', 'K-2')], true);
  assert.deepEqual(c.take(), {read: 1, write: 1, versions: 0, create: 0}); assert.equal(out.rows.length, 1);
});
