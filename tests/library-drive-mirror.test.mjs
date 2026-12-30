// S69-20 ③④⑤·S70-76: 자료실 앱 폴더 = 드라이브 폴더 규칙(supabase/functions/_shared/library-mirror.mjs). 가짜 드라이브·가짜 DB, 값은 모두 가짜.
// S70-76 LIB-드라이브늘같게: 갈래는 'auto' 하나. 맞춤 표시가 없는 옛 자료실도 'auto'가 기존 자료까지 맞추고, 드라이브 실패는 멈추지 않고 대기로 센다.
import nodeTest from 'node:test';
import assert from 'node:assert/strict';
import { DriveFail, FOLDER_MIME, MIRROR_MARK, TODO_FILES, mirrorLibrary as realMirror, parseMirrorBody, topDown } from '../supabase/functions/_shared/library-mirror.mjs';
import { fakeTodo, twoPaths } from './helpers/mirror-two-paths.mjs';
// 요청 #4954 07: 모든 판을 옛 길·새 길 둘 다로.
const { test, mirrorLibrary } = twoPaths(nodeTest, realMirror);

const LIB = 'libraryFolder0001';
let seq = 0;
const nid = p => `${p}${String(++seq).padStart(12, '0')}`;

// 가짜 드라이브: 폴더·파일 id → {name, parents, mimeType, trashed, appProperties}. 호출을 모두 남긴다.
function fakeDrive(init = {}, { fail = () => null } = {}) {
  const items = new Map(Object.entries(init));
  const calls = [];
  const check = (op, id) => { const st = fail(op, id); if (st != null) throw new DriveFail(st); };
  return {
    items, calls,
    async get(id) { calls.push(['get', id]); check('get', id); const m = items.get(id); return m ? { id, ...m } : null; },
    async children(parent) { calls.push(['children', parent]); check('children', parent); return [...items].filter(([, m]) => !m.trashed && m.parents?.includes(parent)).map(([id, m]) => ({ id, name: m.name, mimeType: m.mimeType, parents: m.parents, appProperties: m.appProperties, ...('ownedByMe' in m ? { ownedByMe: m.ownedByMe } : {}) })); },
    async createFolder(name, parent, appProperties) { calls.push(['create', name, parent]); check('create', parent); const id = nid('newFolder'); items.set(id, { name, parents: [parent], mimeType: FOLDER_MIME, ...(appProperties ? { appProperties: { ...appProperties } } : {}) }); return id; },
    async patch(id, p) {
      calls.push(['patch', id, p]); check('patch', id);
      const m = items.get(id); if (!m) throw new DriveFail(404);
      if (p.name) m.name = p.name;
      if ('trashed' in p) m.trashed = p.trashed;
      if (p.appProperties) m.appProperties = { ...(m.appProperties || {}), ...p.appProperties };
      if (p.addParents) { const rm = String(p.removeParents || '').split(',').filter(Boolean); m.parents = [...m.parents.filter(x => !rm.includes(x)), p.addParents]; }
    },
  };
}
function fakeDb({ folders = [], items = [], documents = [] } = {}) {
  const sets = [];
  return {
    rows: folders, sets,
    async folders() { return folders.map(f => ({ ...f })); },
    async items() { return items; },
    async documents() { return documents; },
    async setDrive(id, drive, expect) {
      sets.push([id, drive, expect]);
      const f = folders.find(x => x.id === id);
      if ((f.drive_folder_id ?? null) !== (expect ?? null)) return { ok: false };
      if (folders.some(x => x.id !== id && x.drive_folder_id === drive)) return { ok: false, taken: true };
      f.drive_folder_id = drive; return { ok: true };
    },
  };
}
const folder = (name, parent, extra = {}) => ({ name, parents: [parent], mimeType: FOLDER_MIME, ...extra });
const file = (name, parent) => ({ name, parents: [parent], mimeType: 'application/pdf' });
const libMeta = aligned => ({ name: '자료실', parents: ['rootFolder000001'], mimeType: FOLDER_MIME, ...(aligned ? { appProperties: { [MIRROR_MARK]: '1' } } : {}) });
const F = n => `f0000000-0000-4000-8000-00000000000${n}`, D = n => `d0000000-0000-4000-8000-00000000000${n}`;

test('요청 모양: {mode:"auto"} 하나만(S70-76: [드라이브 폴더 맞추기]의 "align"은 지웠다)', () => {
  assert.equal(parseMirrorBody({ mode: 'auto' }), 'auto');
  for (const b of [null, {}, { mode: 'x' }, { mode: 'align' }, { mode: 'auto', folder_id: 'y' }, ['auto']]) assert.equal(parseMirrorBody(b), null);
});

test('위에서 아래 차례, 보이지 않는 부모(휴지통 등) 아래 폴더는 뺀다', () => {
  const list = topDown([{ id: 'b', parent_id: 'a', sort_order: 1 }, { id: 'a', parent_id: null, sort_order: 2 }, { id: 'c', parent_id: null, sort_order: 1 }, { id: 'x', parent_id: 'gone' }]);
  assert.deepEqual(list.map(f => f.id), ['c', 'a', 'b']);
});

test("S70-76 맞춤 표시가 없는 옛 자료실도 'auto'가 맞춘다: 폴더를 만들고(같은 이름은 다시 씀) 자료를 그 짝 폴더로 옮기고(파일 id 그대로) 끝나면 맞춤 표시", async () => {
  const drive = fakeDrive({
    [LIB]: libMeta(false),
    sameNameFolder01: folder('교섭', LIB),
    file0000000001: file('가.pdf', LIB), file0000000002: file('나.pdf', LIB), file0000000003: file('다.pdf', LIB),
    meetingFile00001: file('회의.pdf', 'meetingsFolder01'),
  });
  const db = fakeDb({
    folders: [{ id: F(1), parent_id: null, name: '교섭', sort_order: 1, drive_folder_id: null }, { id: F(2), parent_id: F(1), name: '2026', sort_order: 1, drive_folder_id: null }],
    items: [{ document_id: D(1), folder_id: F(1) }, { document_id: D(2), folder_id: F(2) }, { document_id: D(4), folder_id: F(1) }],
    documents: [{ id: D(1), file_id: 'file0000000001' }, { id: D(2), file_id: 'file0000000002' }, { id: D(3), file_id: 'file0000000003' }, { id: D(4), file_id: 'meetingFile00001' }],
  });
  const r = await mirrorLibrary({ libraryId: LIB, db, drive });
  assert.equal(r.ok, true);
  assert.equal(r.state, 'aligned');
  assert.equal(r.folders_made, 1, "'교섭'은 같은 이름 폴더를 다시 쓰고 '2026'만 새로");
  assert.equal(db.rows[0].drive_folder_id, 'sameNameFolder01');
  const sub = db.rows[1].drive_folder_id;
  assert.deepEqual(drive.items.get(sub).parents, ['sameNameFolder01']);
  assert.deepEqual(drive.items.get('file0000000001').parents, ['sameNameFolder01']);
  assert.deepEqual(drive.items.get('file0000000002').parents, [sub]);
  assert.deepEqual(drive.items.get('file0000000003').parents, [LIB], "'폴더 밖' 자료는 자료실 폴더 그대로");
  assert.deepEqual(drive.items.get('meetingFile00001').parents, ['meetingsFolder01'], '자료실 나무 밖 파일(회의자료 등)은 건드리지 않음');
  assert.equal(r.files_moved, 2);
  assert.equal(drive.items.get(LIB).appProperties[MIRROR_MARK], '1');
  assert.ok(!drive.calls.some(c => c[0] === 'delete'), '지우기 없음');
  // 두 번째 'auto'는 바꿀 것이 없다.
  drive.calls.length = 0;
  const again = await mirrorLibrary({ libraryId: LIB, db, drive });
  assert.deepEqual([again.folders_made, again.folders_fixed, again.files_moved, again.pending], [0, 0, 0, 0]);
  assert.ok(!drive.calls.some(c => c[0] === 'patch' || c[0] === 'create'));
});

test("'auto'(맞춘 뒤 앞으로): 이름 바꾸기·옮기기(부모 바뀜)·자료 옮기기·폴더 밖으로를 드라이브도 같게, 휴지통 폴더는 그대로", async () => {
  const drive = fakeDrive({
    [LIB]: libMeta(true),
    pairA00000000001: folder('옛 이름', LIB), pairB00000000002: folder('B', LIB), pairT00000000003: folder('휴지통 간 폴더', LIB),
    file0000000001: file('가.pdf', 'pairA00000000001'), file0000000002: file('나.pdf', LIB), file0000000003: file('다.pdf', 'pairB00000000002'), file0000000004: file('라.pdf', 'pairT00000000003'),
  });
  const db = fakeDb({
    // B를 A 안으로 옮겼고 A 이름을 바꿈. 휴지통 폴더(T)는 화면 표에서 안 보인다.
    folders: [{ id: F(1), parent_id: null, name: '새 이름', sort_order: 1, drive_folder_id: 'pairA00000000001' }, { id: F(2), parent_id: F(1), name: 'B', sort_order: 1, drive_folder_id: 'pairB00000000002' }],
    items: [{ document_id: D(2), folder_id: F(2) }, { document_id: D(4), folder_id: F(3) }],
    documents: [{ id: D(1), file_id: 'file0000000001' }, { id: D(2), file_id: 'file0000000002' }, { id: D(3), file_id: 'file0000000003' }, { id: D(4), file_id: 'file0000000004' }],
  });
  const r = await mirrorLibrary({ libraryId: LIB, db, drive });
  assert.equal(r.state, 'aligned');
  assert.equal(drive.items.get('pairA00000000001').name, '새 이름');
  assert.deepEqual(drive.items.get('pairB00000000002').parents, ['pairA00000000001']);
  assert.equal(r.folders_fixed, 2);
  assert.deepEqual(drive.items.get('file0000000001').parents, [LIB], '폴더 밖으로 뺀 자료 → 자료실');
  assert.deepEqual(drive.items.get('file0000000002').parents, ['pairB00000000002'], '폴더로 넣은 자료 → 짝 폴더');
  assert.deepEqual(drive.items.get('file0000000003').parents, [LIB]);
  assert.deepEqual(drive.items.get('file0000000004').parents, ['pairT00000000003'], '휴지통 폴더 안 자료는 그대로');
  assert.deepEqual(drive.items.get('pairT00000000003').parents, [LIB], '휴지통 폴더도 드라이브에서 그대로(지우지 않음)');
  assert.equal(r.files_moved, 3);
});

test('짝 드라이브 폴더가 드라이브에서 아주 없어졌으면 다시 만들고 짝을 바꾼다(비교-교체)', async () => {
  const drive = fakeDrive({ [LIB]: libMeta(true) });
  const db = fakeDb({ folders: [{ id: F(1), parent_id: null, name: 'A', sort_order: 1, drive_folder_id: 'goneFolder000001' }] });
  const r = await mirrorLibrary({ libraryId: LIB, db, drive });
  assert.equal(r.folders_made, 1);
  assert.deepEqual(db.sets[0].slice(2), ['goneFolder000001']);
  assert.notEqual(db.rows[0].drive_folder_id, 'goneFolder000001');
});

test("드라이브 실패: 멈추지 않고 대기(pending)로 센다 → 앱 쪽은 그대로, 다음 부름에서 서버가 DB 기준으로 다시 해서 끝냄, 권한 없는 파일은 cant", async () => {
  const base = () => ({ [LIB]: libMeta(true), file0000000001: file('가.pdf', LIB), file0000000002: file('나.pdf', LIB), notMine00000001: file('남.pdf', LIB) });
  const db = fakeDb({
    folders: [{ id: F(1), parent_id: null, name: 'A', sort_order: 1, drive_folder_id: null }],
    items: [{ document_id: D(1), folder_id: F(1) }, { document_id: D(2), folder_id: F(1) }, { document_id: D(3), folder_id: F(1) }],
    documents: [{ id: D(3), file_id: 'notMine00000001' }, { id: D(1), file_id: 'file0000000001' }, { id: D(2), file_id: 'file0000000002' }],
  });
  const fail = (op, id) => op === 'patch' && id === 'notMine00000001' ? 403 : op === 'patch' && id === 'file0000000001' ? 429 : null;
  const drive = fakeDrive(base(), { fail });
  const r = await mirrorLibrary({ libraryId: LIB, db, drive });
  assert.equal(r.ok, true);
  assert.equal(r.cant, 1);
  assert.equal(r.pending, 1, '밀린 것 1개');
  assert.equal(r.stopped, false, '멈추지 않음');
  assert.equal(r.stage, 'files');
  assert.deepEqual(drive.items.get('file0000000001').parents, [LIB], '실패한 것은 드라이브에서 그대로');
  const pairA = db.rows[0].drive_folder_id;
  assert.deepEqual(drive.items.get('file0000000002').parents, [pairA], '실패 뒤에도 나머지는 옮김');
  assert.deepEqual(db.sets.length, 1, '앱 쪽 연결 줄은 건드리지 않음(짝 폴더 id만 기록)');
  // 다음 부름(드라이브가 풀림): 밀린 목록은 서버 DB 기준이라 따로 적어 두지 않아도 다시 한다.
  const drive2 = fakeDrive(Object.fromEntries(drive.items), { fail: (op, id) => op === 'patch' && id === 'notMine00000001' ? 404 : null });
  const r2 = await mirrorLibrary({ libraryId: LIB, db, drive: drive2 });
  assert.equal(r2.folders_made, 0);
  assert.equal(r2.files_moved, 1);
  assert.equal(r2.pending, 0);
  assert.equal(r2.cant, 1, '옮길 수 없는 파일(cant)은 대기가 아님');
  assert.deepEqual(drive2.items.get('file0000000001').parents, [pairA]);
});

test('맞춤 표시가 없는 자료실에서 드라이브 실패가 나면 표시를 붙이지 않는다(다음 부름에서 마저)', async () => {
  const drive = fakeDrive({ [LIB]: libMeta(false), file0000000001: file('가.pdf', LIB) }, { fail: (op, id) => op === 'patch' && id === 'file0000000001' ? 500 : null });
  const db = fakeDb({ folders: [{ id: F(1), parent_id: null, name: 'A', sort_order: 1, drive_folder_id: null }], items: [{ document_id: D(1), folder_id: F(1) }], documents: [{ id: D(1), file_id: 'file0000000001' }] });
  const r = await mirrorLibrary({ libraryId: LIB, db, drive });
  assert.equal(r.state, 'not_aligned'); assert.equal(r.pending, 1); assert.equal(r.stage, 'files');
  assert.equal(drive.items.get(LIB).appProperties, undefined);
});

test('폴더 목록 읽기가 실패하면 같은 이름 폴더를 또 만들지 않는다(대기로 셈)', async () => {
  const drive = fakeDrive({ [LIB]: libMeta(true), sameName00000001: folder('A', LIB) });
  const flaky = { ...drive, list: async () => { throw new DriveFail(503); }, children: async () => { throw new DriveFail(503); } };
  const db = fakeDb({ folders: [{ id: F(1), parent_id: null, name: 'A', sort_order: 1, drive_folder_id: null }] });
  const r = await mirrorLibrary({ libraryId: LIB, db, drive: flaky });
  assert.equal(r.folders_made, 0);
  assert.ok(r.pending >= 1);
  assert.equal(db.rows[0].drive_folder_id, null);
});

test('시간 한도: 남으면 more:true(다음 부름에서 이어서), 맞춤 표시는 붙이지 않음', async () => {
  let t = 0;
  const drive = fakeDrive({ [LIB]: libMeta(false) });
  const folders = Array.from({ length: 5 }, (_, i) => ({ id: F(i + 1), parent_id: null, name: '폴더' + i, sort_order: i, drive_folder_id: null }));
  const r = await mirrorLibrary({ libraryId: LIB, db: fakeDb({ folders }), drive, now: () => (t += 10), budgetMs: 35 });
  assert.equal(r.more, true);
  assert.ok(r.folders_made > 0 && r.folders_made < 5);
  assert.equal(r.state, 'not_aligned');
});

test('자료실 폴더가 없거나 드라이브에서 지워졌으면 아무것도 하지 않는다', async () => {
  assert.equal((await mirrorLibrary({ libraryId: null, db: fakeDb(), drive: fakeDrive() })).state, 'none');
  const r = await mirrorLibrary({ libraryId: LIB, db: fakeDb(), drive: fakeDrive({ [LIB]: { ...libMeta(false), trashed: true } }) });
  assert.equal(r.ok, false); assert.equal(r.code, 'library_missing');
  const down = await mirrorLibrary({ libraryId: LIB, db: fakeDb(), drive: fakeDrive({}, { fail: () => 503 }) });
  assert.equal(down.ok, false); assert.equal(down.pending, 1);
});

// S69-40(사용자 11/24 13시: [드라이브 폴더 맞추기]가 늘 "폴더 0개 만들고 자료 0개 옮겼어요"): 앱 폴더가 많고 자료가 수백 개면
// 옛 방식(폴더마다 get·children)은 한 번 부를 때 한도를 읽기에만 다 써서 한 개도 옮기지 못했다. 지금은 부모 여러 개를 한 번에 읽고(list), 꼭 몇 개씩 옮긴다.
test('S69-40 자료 수백 개·폴더 수십 개: 부를 때마다 옮기고(left가 줄어듦), 이어 부르면 끝까지, 두 번 불러도 안전', async () => {
  const init = { [LIB]: libMeta(false) };
  const folders = [], items = [], documents = [];
  for (let i = 0; i < 60; i++) { const pid = `pairFolder${String(i).padStart(6, '0')}`; init[pid] = folder('폴더' + i, LIB); folders.push({ id: `f${i}`, parent_id: null, name: '폴더' + i, sort_order: i, drive_folder_id: pid }); }
  for (let i = 0; i < 300; i++) { const fid = `topFile${String(i).padStart(8, '0')}`; init[fid] = file(i + '.pdf', LIB); documents.push({ id: `d${i}`, file_id: fid }); items.push({ document_id: `d${i}`, folder_id: `f${i % 60}` }); }
  const drive = fakeDrive(init);
  // 드라이브 부름 하나 = 1틱. 한도 50틱.
  let t = 0; const tick = () => t;
  const slow = { ...drive, get: async id => { t++; return drive.get(id); }, children: async p => { t++; return drive.children(p); }, patch: async (id, p) => { t++; return drive.patch(id, p); },
    list: async ps => { t++; drive.calls.push(['list', ps.length]); return [...drive.items].filter(([, m]) => !m.trashed && m.parents?.some(x => ps.includes(x))).map(([id, m]) => ({ id, name: m.name, mimeType: m.mimeType, parents: m.parents })); } };
  const db = fakeDb({ folders, items, documents });
  const first = await mirrorLibrary({ libraryId: LIB, db, drive: slow, now: tick, budgetMs: 50 });
  assert.equal(first.more, true);
  assert.ok(first.files_moved >= 40, `한 번에 여러 개 옮김(${first.files_moved})`);
  assert.equal(first.left, 300 - first.files_moved);
  assert.ok(!drive.calls.some(c => c[0] === 'get' && c[1] !== LIB), '짝 폴더를 하나씩 get하지 않음');
  let moved = first.files_moved, r = first, rounds = 1;
  while (r.more && rounds < 20) { t = 0; r = await mirrorLibrary({ libraryId: LIB, db, drive: slow, now: tick, budgetMs: 50 }); moved += r.files_moved; rounds++; }
  assert.equal(moved, 300);
  assert.equal(r.state, 'aligned');
  assert.equal(r.left, 0);
  for (let i = 0; i < 300; i++) assert.deepEqual(drive.items.get(`topFile${String(i).padStart(8, '0')}`).parents, [`pairFolder${String(i % 60).padStart(6, '0')}`]);
  t = 0;
  const again = await mirrorLibrary({ libraryId: LIB, db, drive: slow, now: tick, budgetMs: 50 });
  assert.deepEqual([again.files_moved, again.folders_made, again.left, again.more], [0, 0, 0, false], '다시 불러도 이미 맞춘 것은 그대로');
});

test('S69-40 실패한 단계(stage)를 돌려준다', async () => {
  const down = await mirrorLibrary({ libraryId: LIB, db: fakeDb(), drive: fakeDrive({}, { fail: () => 503 }) });
  assert.equal(down.stage, 'library');
});

// V93-LB2(요청 #3838 ③): 드라이브 자동 등록이 넣은 공유받은 파일(내 파일 아님)은 앱에서 폴더를 옮겨도 드라이브에서 옮기지 않는다.
test('V93-LB2 내 파일이 아닌 원본은 드라이브에서 옮기지 않음(not_owned로 셈), 내 파일은 지금처럼 옮김', async () => {
  const drive = fakeDrive({
    [LIB]: libMeta(true), pairA00000000001: folder('A', LIB),
    file0000000001: { ...file('공유.pdf', LIB), ownedByMe: false }, file0000000002: { ...file('내 것.pdf', LIB), ownedByMe: true },
  });
  const db = fakeDb({
    folders: [{ id: F(1), parent_id: null, name: 'A', sort_order: 1, drive_folder_id: 'pairA00000000001' }],
    items: [{ document_id: D(1), folder_id: F(1) }, { document_id: D(2), folder_id: F(1) }],
    documents: [{ id: D(1), file_id: 'file0000000001' }, { id: D(2), file_id: 'file0000000002' }],
  });
  const r = await mirrorLibrary({ libraryId: LIB, db, drive });
  assert.deepEqual(drive.items.get('file0000000001').parents, [LIB], '공유받은 파일은 그 자리 그대로');
  assert.deepEqual(drive.items.get('file0000000002').parents, ['pairA00000000001']);
  assert.equal(r.not_owned, 1); assert.equal(r.files_moved, 1);
  assert.equal(drive.calls.some(c => c[0] === 'patch' && c[1] === 'file0000000001'), false);
});

// ── 요청 #4954 07: 어긋난 자료만 받기 — 덜 온 목록·틀린 답으로 자료를 옮기거나 폴더를 휴지통에 보내지 않는다(반례). ──
const OLD_AT = '2026-01-01T00:00:00Z';
// 자료 1: '가' 폴더 자료인데 드라이브는 지운 폴더 안(남의 파일이라 못 옮김) → 지운 폴더는 드라이브 휴지통에 가면 안 된다. 자료 2: '가' 폴더 자료, 드라이브도 제자리.
const guardWorld = () => {
  const drive = fakeDrive({ [LIB]: libMeta(true), pairA00000000001: folder('가', LIB), pairGone0000001: folder('지운 폴더', LIB),
    fileLive0000001: { ...file('산 자료.pdf', 'pairGone0000001'), ownedByMe: false }, fileHome0000001: file('제자리.pdf', 'pairA00000000001') });
  const db = fakeDb({ folders: [{ id: F(1), parent_id: null, name: '가', sort_order: 1, drive_folder_id: 'pairA00000000001' }],
    items: [{ document_id: D(1), folder_id: F(1), moved_at: OLD_AT }, { document_id: D(2), folder_id: F(1), moved_at: OLD_AT }],
    documents: [{ id: D(1), file_id: 'fileLive0000001' }, { id: D(2), file_id: 'fileHome0000001' }] });
  db.trashedFolders = async () => [{ id: F(9), drive_folder_id: 'pairGone0000001' }];
  return { drive, db };
};
const touched = drive => drive.calls.filter(c => c[0] === 'patch' && ('trashed' in c[2] || c[2].addParents));

nodeTest('07 반례: DB 답이 비었거나 덜 왔거나 틀리면 그 부름은 멈춘다 — 옮긴 자료 0, 휴지통 보낸 폴더 0, 옛 길로 넘어가지도 않음', async () => {
  const full = { todo: [{ d: D(1), f: 'fileLive0000001', folder: F(1), moved_at: OLD_AT }], live: ['fileLive0000001'], asked: 2, asked_gone: 1 };
  const { drive: ok, db: okDb } = guardWorld();
  const good = await realMirror({ libraryId: LIB, db: { ...okDb, todo: async () => full }, drive: ok });
  assert.deepEqual([good.ok, good.not_owned, good.trash_kept, good.folders_trashed], [true, 1, 1, 0], '온전한 답이면 지금과 같게 폴더를 남긴다');
  const answers = { '빈 묶음': {}, '없음': undefined, '빈 목록': [], '두 목록 다 빔(보낸 수 없음)': { todo: [], live: [] }, '보낸 파일 수가 다름': { ...full, asked: 1 }, '휴지통 쪽 수가 다름': { ...full, asked_gone: 0 },
    'live 없음': { todo: [], asked: 2, asked_gone: 1 }, '묻지 않은 파일': { ...full, todo: [{ d: D(3), f: 'fileOther000001', folder: null, moved_at: null }] },
    '폴더 칸이 빠진 줄(폴더 밖으로 읽으면 맨 위로 옮겨짐)': { ...full, todo: [{ d: D(1), f: 'fileLive0000001' }] } };
  for (const [name, answer] of Object.entries(answers)) {
    const { drive, db } = guardWorld(); let fullReads = 0;
    await assert.rejects(realMirror({ libraryId: LIB, db: { ...db, todo: async () => answer, items: async () => { fullReads++; return []; }, documents: async () => { fullReads++; return []; } }, drive }), /incomplete/, name);
    assert.deepEqual(touched(drive), [], name); assert.equal(fullReads, 0, name);
  }
  // 권한 잃음(403)·시간 초과·서버 오류: 던진 오류 그대로 멈춘다.
  for (const status of [401, 403, 500, 0]) {
    const { drive, db } = guardWorld();
    await assert.rejects(realMirror({ libraryId: LIB, db: { ...db, todo: async () => { throw Object.assign(new Error('rest'), { status }); } }, drive }));
    assert.deepEqual(touched(drive), [], String(status));
  }
});

nodeTest('07 반례: 드라이브 목록이 끝까지 안 왔으면(쪽 끊김·한 묶음 실패) 폴더를 휴지통에 보내지 않는다, 다 오면 보낸다', async () => {
  for (const less of [false, true]) {
    const make = () => { const w = guardWorld(); w.db = less ? { ...w.db, todo: fakeTodo(w.db) } : w.db; return w; };
    // 지운 폴더 안의 산 자료가 잘린 쪽에 있어 안 보인다.
    const { drive, db } = make(), children = drive.children;
    drive.children = async p => { const all = await children.call(drive, p); return p === 'pairGone0000001' ? Object.assign([], { cut: true }) : all; };
    const cut = await realMirror({ libraryId: LIB, db, drive });
    assert.deepEqual([cut.folders_trashed, cut.trash_kept, touched(drive).length], [0, 1, 0], `쪽 끊김, 새 길 ${less}`);
    // 지운 폴더 목록 읽기 실패.
    const f = make(), kids = f.drive.children;
    f.drive.children = async p => { if (p === 'pairGone0000001') throw new DriveFail(500); return kids.call(f.drive, p); };
    const failed = await realMirror({ libraryId: LIB, db: f.db, drive: f.drive });
    assert.deepEqual([failed.folders_trashed, touched(f.drive).length, failed.pending > 0], [0, 0, true], `읽기 실패, 새 길 ${less}`);
    // 산 자료가 없으면 지금처럼 보낸다.
    const g = make(); g.drive.items.delete('fileLive0000001');
    const done = await realMirror({ libraryId: LIB, db: g.db, drive: g.drive });
    assert.equal(done.folders_trashed, 1); assert.equal(g.drive.items.get('pairGone0000001').trashed, true);
  }
});

nodeTest('07 반례: 맞추는 사이 되살린 폴더의 자료는 산 자료 — 짝 폴더를 휴지통에 보내지 않는다(옛 길은 이번 부름의 폴더 목록만 봄)', async () => {
  const drive = fakeDrive({ [LIB]: libMeta(true), pairGone0000001: folder('되살린 폴더', LIB), fileIn000000001: file('안 자료.pdf', 'pairGone0000001') });
  const row = { id: F(1), parent_id: null, name: '되살린 폴더', sort_order: 1, drive_folder_id: 'pairGone0000001' };
  let restored = false;
  const base = { ...fakeDb({ items: [{ document_id: D(1), folder_id: F(1), moved_at: OLD_AT }], documents: [{ id: D(1), file_id: 'fileIn000000001' }] }), folders: async () => restored ? [row] : [] };
  base.trashedFolders = async () => { restored = true; return [{ id: F(1), drive_folder_id: 'pairGone0000001' }]; }; // 휴지통 목록을 읽은 바로 뒤 되살림
  const r = await realMirror({ libraryId: LIB, db: { ...base, todo: fakeTodo(base) }, drive });
  assert.deepEqual([r.folders_trashed, r.trash_kept], [0, 1]);
});

nodeTest('07 파일이 많으면 나눠 묻고 답을 모두 받은 뒤에만 옮긴다(차례는 자료 id 그대로), 함수가 없으면(null) 옛 길', async () => {
  const id = n => `d0000000-0000-4000-8000-${String(n).padStart(12, '0')}`, fid = n => `manyFile${String(99999 - n).padStart(8, '0')}`;
  const n = TODO_FILES * 2 + 5, wrong = [3, TODO_FILES + 7, n - 1];
  const init = { [LIB]: libMeta(true), pairA00000000001: folder('가', LIB) };
  for (let i = 0; i < n; i++) init[fid(i)] = file('f', wrong.includes(i) ? 'pairA00000000001' : LIB);
  const run = async mode => {
    const drive = fakeDrive(structuredClone(init)), calls = [];
    const db = fakeDb({ folders: [{ id: F(1), parent_id: null, name: '가', sort_order: 1, drive_folder_id: 'pairA00000000001' }], documents: Array.from({ length: n }, (_, i) => ({ id: id(i), file_id: fid(i) })) });
    const todo = fakeTodo(db);
    if (mode !== 'old') db.todo = async (...a) => { calls.push(Object.values(a[0]).flat().length); if (calls.length <= 3) assert.deepEqual(touched(drive), [], '다 묻기 전에는 옮기지 않음'); if (mode === 'missing') return null; if (mode === 'breaks' && calls.length === 3) throw new Error('rest 500'); return todo(...a); };
    const r = await realMirror({ libraryId: LIB, db, drive, budgetMs: 60000 }).catch(e => e);
    return { r, calls, moved: touched(drive).map(c => c[1]) };
  };
  const old = await run('old'), less = await run('less'), missing = await run('missing'), breaks = await run('breaks');
  assert.deepEqual(less.calls, [TODO_FILES, TODO_FILES, 5, 1, 1, 1], '세 번에 나눠 다 묻고, 옮길 셋만 옮기기 바로 앞에서 하나씩 다시');
  assert.deepEqual(old.moved, wrong.map(fid)); assert.deepEqual(less.moved, old.moved); assert.deepEqual(less.r, old.r);
  assert.deepEqual([missing.moved, missing.r], [old.moved, old.r]);
  assert.ok(breaks.r instanceof Error); assert.deepEqual(breaks.moved, [], '마지막 묶음이 실패하면 앞 묶음 것도 옮기지 않음');
});

// 자료 1·2: 자료실 맨 위에 있는데 '가' 폴더로 가야 함(옮길 것 둘). 지운 폴더 하나(산 자료 없음 — 온전하면 휴지통으로).
const moveWorld = () => {
  const drive = fakeDrive({ [LIB]: libMeta(true), pairA00000000001: folder('가', LIB), pairGone0000001: folder('지운 폴더', LIB),
    fileMove0000001: file('1.pdf', LIB), fileMove0000002: file('2.pdf', LIB), fileDead0000001: file('지운 폴더 자료.pdf', 'pairGone0000001') });
  const items = [{ document_id: D(1), folder_id: F(1), moved_at: OLD_AT }, { document_id: D(2), folder_id: F(1), moved_at: OLD_AT }, { document_id: D(3), folder_id: F(9), moved_at: OLD_AT }];
  const documents = [{ id: D(1), file_id: 'fileMove0000001' }, { id: D(2), file_id: 'fileMove0000002' }, { id: D(3), file_id: 'fileDead0000001' }];
  const db = fakeDb({ folders: [{ id: F(1), parent_id: null, name: '가', sort_order: 1, drive_folder_id: 'pairA00000000001' }], items, documents });
  db.trashedFolders = async () => [{ id: F(9), drive_folder_id: 'pairGone0000001' }];
  return { drive, db, items, documents };
};

nodeTest('07 반례: 살아 있는 폴더 쪽 드라이브 목록이 덜 왔으면 자료도 옮기지 않고 휴지통에도 보내지 않는다(대기로 셈), 다음에 다 오면 한다', async () => {
  for (const less of [false, true]) for (const how of ['잘림', '실패']) {
    const { drive, db } = moveWorld(), children = drive.children; let bad = true;
    const run = () => realMirror({ libraryId: LIB, db: less ? { ...db, todo: fakeTodo(db) } : db, drive });
    drive.children = async p => {
      const all = await children.call(drive, p);
      if (!bad || p !== 'pairA00000000001') return all;
      if (how === '실패') throw new DriveFail(500);
      return Object.assign(all, { cut: true });
    };
    const r = await run(), label = `${how}, 새 길 ${less}`;
    assert.deepEqual([r.files_moved, r.folders_trashed, r.left, r.pending >= 2, r.stage, touched(drive).length], [0, 0, 2, true, 'list', 0], label);
    bad = false;
    const next = await run();
    assert.deepEqual([next.files_moved, next.folders_trashed, next.pending], [2, 1, 0], label);
  }
});

nodeTest('07 드라이브에서 아주 지워진 옛 짝(목록이 늘 404)이 있어도 산 자료 옮기기는 막히지 않는다 — 폴더만 휴지통에 보내지 않음', async () => {
  for (const less of [false, true]) {
    const { drive, db } = moveWorld();
    db.trashedFolders = async () => [{ id: F(8), drive_folder_id: 'pairPurged000001' }, { id: F(9), drive_folder_id: 'pairGone0000001' }];
    // 운영처럼 여러 부모를 한 번에 묻고, 없는 부모가 섞이면 그 묶음이 통째로 실패한다.
    drive.list = async parents => { if (parents.includes('pairPurged000001')) throw new DriveFail(404); return (await Promise.all(parents.map(p => drive.children(p)))).flat(); };
    const r = await realMirror({ libraryId: LIB, db: less ? { ...db, todo: fakeTodo(db) } : db, drive });
    assert.deepEqual([r.files_moved, r.folders_trashed], [2, 0], `새 길 ${less}`);
  }
});

nodeTest('07 반례: 목록이 잘린 부모 안에는 새 짝 폴더를 만들지 않는다(잘린 쪽에 같은 이름 폴더가 있을 수 있음)', async () => {
  const drive = fakeDrive({ [LIB]: libMeta(true), sameName00000001: folder('가', LIB), fileMove0000001: file('1.pdf', LIB) }), children = drive.children;
  drive.children = async p => Object.assign((await children.call(drive, p)).filter(c => c.id !== 'sameName00000001'), { cut: true });
  const db = fakeDb({ folders: [{ id: F(1), parent_id: null, name: '가', sort_order: 1, drive_folder_id: null }], items: [{ document_id: D(1), folder_id: F(1), moved_at: OLD_AT }], documents: [{ id: D(1), file_id: 'fileMove0000001' }] });
  const r = await realMirror({ libraryId: LIB, db, drive });
  assert.deepEqual([r.folders_made, r.files_moved, r.pending >= 1, db.rows[0].drive_folder_id], [0, 0, true, null]);
});

nodeTest('07 반례: 맞추는 도중 사용자가 앱에서 옮기거나 지운 자료는 옛 자리로 보내지 않는다(새 길)', async () => {
  const changes = {
    '맨 위로 옮김': w => { w.items.splice(1, 1); },
    '다른 폴더로 옮김': w => { w.items[1].folder_id = F(2); },
    '휴지통에 넣음': w => { w.documents.splice(1, 1); },
    '휴지통 폴더로': w => { w.items[1].folder_id = F(9); },
  };
  for (const [name, change] of Object.entries(changes)) {
    const w = moveWorld(), ask = fakeTodo(w.db), patch = w.drive.patch;
    w.db.rows.push({ id: F(2), parent_id: null, name: '나', sort_order: 2, drive_folder_id: 'pairB00000000002' }); w.drive.items.set('pairB00000000002', folder('나', LIB));
    // 첫 자료를 옮기는 사이 둘째 자료를 사용자가 바꾼다.
    w.drive.patch = async function (id, p) { if (id === 'fileMove0000001') change(w); return patch.call(this, id, p); };
    const r = await realMirror({ libraryId: LIB, db: { ...w.db, todo: ask }, drive: w.drive });
    assert.equal(r.files_moved, 1, name); assert.deepEqual(w.drive.items.get('fileMove0000002').parents, [LIB], name);
    assert.equal(w.drive.calls.some(c => c[0] === 'patch' && c[1] === 'fileMove0000002'), false, name);
  }
});

nodeTest('07 반례: 맞추는 도중 지운 폴더의 자료를 산 자리로 옮겼거나 다시 묻기가 실패하면 그 폴더를 휴지통에 보내지 않는다(새 길)', async () => {
  const w = moveWorld(), ask = fakeTodo(w.db), patch = w.drive.patch;
  w.drive.patch = async function (id, p) { if (id === 'fileMove0000002') w.items[2].folder_id = F(1); return patch.call(this, id, p); };
  const r = await realMirror({ libraryId: LIB, db: { ...w.db, todo: ask }, drive: w.drive });
  assert.deepEqual([r.files_moved, r.folders_trashed, r.trash_kept], [2, 0, 1]);
  // 다시 묻기가 오류·모자란 답·함수 사라짐(null): 오류면 멈추고, null이면 남긴다. 어느 쪽도 더 옮기거나 보내지 않는다.
  for (const [name, answer] of Object.entries({ 오류: () => { throw new Error('rest 500'); }, '빈 답': () => ({}), 사라짐: () => null })) {
    const v = moveWorld(), first = fakeTodo(v.db); let n = 0;
    await realMirror({ libraryId: LIB, db: { ...v.db, todo: async (...a) => n++ ? answer() : first(...a) }, drive: v.drive }).catch(() => {});
    assert.ok(n >= 2, name); assert.deepEqual(touched(v.drive), [], name);
  }
});

nodeTest('요청 #4954 11: 드라이브 목록이 잘린 부름은 기록 한 줄(낱말만)을 남긴다 — 부름마다 한 번, 잘리지 않으면 없음, 기록이 실패해도 맞추기는 그대로', async () => {
  // 판마다 새 드라이브·새 DB(맞추기가 드라이브에 표식을 남기므로 같은 것을 다시 쓰지 않는다).
  const run = async (cut, log) => {
    const drive = fakeDrive({ [LIB]: libMeta(true), sameName00000001: folder('가', LIB), fileMove0000001: file('1.pdf', LIB) }), children = drive.children;
    if (cut) drive.children = async p => Object.assign(await children.call(drive, p), { cut: true });
    const db = fakeDb({ folders: [{ id: F(1), parent_id: null, name: '가', sort_order: 1, drive_folder_id: null }], items: [{ document_id: D(1), folder_id: F(1), moved_at: OLD_AT }], documents: [{ id: D(1), file_id: 'fileMove0000001' }] });
    return realMirror({ libraryId: LIB, db, drive, ...(log ? { log } : {}) });
  };
  const logs = [];
  const r = await run(true, c => logs.push(c));
  assert.deepEqual(logs, ['list_cut'], '여러 번 잘려도 한 줄');
  assert.ok(r.pending >= 1);
  // 기록 함수가 던져도, 기록 함수를 안 줘도(다른 부르는 곳) 답은 같다.
  assert.deepEqual(await run(true, () => { throw new Error('x'); }), r);
  assert.deepEqual(await run(true), r);
  const logs2 = [];
  await run(false, c => logs2.push(c));
  assert.deepEqual(logs2, []);
});

// 2026-12-30 운영에서 본 고장: 자료실 폴더가 약 1,000개로 늘자 부를 때마다 목록 읽기에 한도(10초)를 다 써서 more만 돌려주고 밀린 자료를 하나도 못 옮겼다.
// 드라이브 목록 부름 하나 = 가짜 시계 1초(나란히 물은 것은 함께 끝남), 고치기 하나 = 0.3초.
function manyFolders({ dead = false } = {}) {
  const init = { [LIB]: libMeta(true) }, folders = [], items = [], documents = [];
  const pid = i => `manyFolder${String(i).padStart(6, '0')}`;
  for (let i = 0; i < 1000; i++) { // 맨 위 10개, 그 아래로 다섯 개씩
    const up = i < 10 ? null : Math.floor((i - 10) / 5);
    init[pid(i)] = folder('폴더' + i, up === null ? LIB : pid(up)); folders.push({ id: `m${i}`, parent_id: up === null ? null : `m${up}`, name: '폴더' + i, sort_order: i, drive_folder_id: pid(i) });
  }
  if (dead) delete init[pid(999)];
  for (let i = 0; i < 5; i++) { init[`movedFile${i}00000`] = file(i + '.pdf', pid(3)); documents.push({ id: `d${i}`, file_id: `movedFile${i}00000` }); items.push({ document_id: `d${i}`, folder_id: `m${900 + i}` }); }
  const drive = fakeDrive(init), clock = { t: 0, lists: 0 };
  const spend = async (ms, work) => { const at = clock.t; await null; const got = await work(); clock.t = Math.max(clock.t, at + ms); return got; };
  const slow = { ...drive, get: id => spend(300, () => drive.get(id)), patch: (id, p) => spend(300, () => drive.patch(id, p)), createFolder: (...a) => spend(300, () => drive.createFolder(...a)),
    list: ps => spend(1000, async () => { clock.lists++; assert.ok(ps.length <= 40); if (ps.some(p => !drive.items.has(p))) throw new DriveFail(404);
      return [...drive.items].filter(([, m]) => !m.trashed && m.parents?.some(x => ps.includes(x))).map(([id, m]) => ({ id, name: m.name, mimeType: m.mimeType, parents: m.parents, appProperties: { ...(m.appProperties || {}) } })); }) };
  return { drive, slow, clock, pid, db: fakeDb({ folders, items, documents }) };
}
test('폴더 1,000개: 한 번 부르면 밀린 자료 5개가 모두 제자리로, 화면이 기다리는 30초 안', async () => {
  const { drive, slow, clock, pid, db } = manyFolders();
  const r = await mirrorLibrary({ libraryId: LIB, db, drive: slow, now: () => clock.t });
  assert.deepEqual([r.files_moved, r.left, r.pending, r.more], [5, 0, 0, false]);
  for (let i = 0; i < 5; i++) assert.deepEqual(drive.items.get(`movedFile${i}00000`).parents, [pid(900 + i)]);
  assert.ok(clock.t < 30000, `${clock.t}ms`);
  assert.ok(clock.lists <= 27, `목록 부름 ${clock.lists}번`);
});
test('폴더 1,000개: 드라이브에서 아주 지워진 짝 하나가 섞여도 나머지는 옮기고, 그 폴더는 다시 만든다', async () => {
  const { drive, slow, clock, pid, db } = manyFolders({ dead: true });
  let r, rounds = 0, moved = 0, made = 0;
  do { clock.t = 0; r = await mirrorLibrary({ libraryId: LIB, db, drive: slow, now: () => clock.t }); moved += r.files_moved; made += r.folders_made; assert.ok(clock.t < 30000, `${clock.t}ms`); } while (r.more && ++rounds < 8);
  assert.deepEqual([moved, made, r.left, r.more], [5, 1, 0, false]);
  for (let i = 0; i < 5; i++) assert.deepEqual(drive.items.get(`movedFile${i}00000`).parents, [pid(900 + i)]);
});
test('폴더가 많을 때 앱에서 되살린 폴더: 꺼낸 뒤 그 아래를 다시 읽어 같은 이름 폴더를 또 만들지 않는다', async () => {
  const { drive, slow, clock, pid, db } = manyFolders();
  // 5번 폴더와 그 아래가 앱이 보낸 드라이브 휴지통에 있음
  const gone = new Set([pid(5)]); for (let more = true; more;) { more = false; for (const [id, m] of drive.items) if (!gone.has(id) && m.parents.some(p => gone.has(p))) { gone.add(id); more = true; } }
  for (const id of gone) drive.items.get(id).trashed = true;
  drive.items.get(pid(5)).appProperties = { won_t: '1' };
  const patch = slow.patch; slow.patch = async (id, p) => { const got = await patch(id, p); if (id === pid(5) && p.trashed === false) for (const x of gone) drive.items.get(x).trashed = false; return got; };
  const r = await mirrorLibrary({ libraryId: LIB, db, drive: slow, now: () => clock.t });
  assert.deepEqual([r.folders_restored, r.folders_made], [1, 0]);
});
