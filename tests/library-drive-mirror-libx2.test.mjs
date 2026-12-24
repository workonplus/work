// LIBX2(요청 #4000, 사용자 원칙 "드라이브 폴더 = DB = 화면, 셋이 늘 같아야"): 드라이브 맞추기(supabase/functions/_shared/library-mirror.mjs)의 구조 문제 1·2.
//  1. 앱에서 휴지통에 넣은 폴더의 짝 드라이브 폴더도 드라이브 휴지통으로(되살리면 꺼냄, 새로 만들지 않음).
//  2. 맞추기가 두 번 겹쳐 돌아도 새 드라이브 폴더는 한 번만(서버 잠금 db.lock).
// 가짜 드라이브·가짜 DB, 값은 모두 가짜.
import nodeTest from 'node:test';
import assert from 'node:assert/strict';
import { DriveFail, FOLDER_MIME, MIRROR_MARK, mirrorLibrary as realMirror } from '../supabase/functions/_shared/library-mirror.mjs';
import { twoPaths } from './helpers/mirror-two-paths.mjs';
// 요청 #4954 07: 모든 판을 옛 길·새 길 둘 다로.
const { test, mirrorLibrary } = twoPaths(nodeTest, realMirror);

const LIB = 'libraryFolder0001';
let seq = 0;
const nid = p => `${p}${String(++seq).padStart(12, '0')}`;
const wait = ms => new Promise(r => setTimeout(r, ms));

// 드라이브 휴지통 흉내: 폴더를 휴지통에 넣으면 그 아래도 목록에서 빠진다(get은 trashed:true).
function fakeDrive(init = {}, { slowCreate = 0 } = {}) {
  const items = new Map(Object.entries(init));
  const calls = [];
  const inTrash = id => { for (let cur = id, i = 0; cur && i < 20; i++) { const m = items.get(cur); if (!m) return false; if (m.trashed) return true; cur = m.parents?.[0]; } return false; };
  const view = (id, m) => ({ id, name: m.name, mimeType: m.mimeType, parents: m.parents, appProperties: m.appProperties, ...('ownedByMe' in m ? { ownedByMe: m.ownedByMe } : {}) });
  return {
    items, calls, inTrash,
    async get(id) { calls.push(['get', id]); const m = items.get(id); return m ? { ...view(id, m), trashed: inTrash(id) } : null; },
    async children(parent) { calls.push(['children', parent]); return [...items].filter(([id, m]) => m.parents?.includes(parent) && !inTrash(id)).map(([id, m]) => view(id, m)); },
    async createFolder(name, parent, appProperties) {
      calls.push(['create', name, parent]);
      if (slowCreate) await wait(slowCreate);
      const id = nid('newFolder'); items.set(id, { name, parents: [parent], mimeType: FOLDER_MIME, ...(appProperties ? { appProperties: { ...appProperties } } : {}) }); return id;
    },
    async patch(id, p) {
      calls.push(['patch', id, p]);
      const m = items.get(id); if (!m) throw new DriveFail(404);
      if (m.ownedByMe === false && (p.addParents || 'trashed' in p)) throw new DriveFail(403);
      if (p.name) m.name = p.name;
      if ('trashed' in p) m.trashed = p.trashed;
      if (p.appProperties) m.appProperties = { ...(m.appProperties || {}), ...p.appProperties };
      if (p.addParents) { const rm = String(p.removeParents || '').split(',').filter(Boolean); m.parents = [...m.parents.filter(x => !rm.includes(x)), p.addParents]; }
    },
  };
}
// folders: 보이는 폴더(휴지통은 trashed:true로 두고 folders()에서 뺀다 — owner RLS 숨김 정책과 같게).
function fakeDb({ folders = [], items = [], documents = [], lease = null, withTrash = true } = {}) {
  const db = {
    rows: folders,
    async folders() { return folders.filter(f => !f.trashed).map(f => ({ ...f })); },
    async items() { return items; },
    async documents() { return documents; },
    async setDrive(id, drive, expect) {
      const f = folders.find(x => x.id === id);
      if ((f.drive_folder_id ?? null) !== (expect ?? null)) return { ok: false };
      if (folders.some(x => x.id !== id && x.drive_folder_id === drive)) return { ok: false, taken: true };
      f.drive_folder_id = drive; return { ok: true };
    },
  };
  if (withTrash) db.trashedFolders = async () => folders.filter(f => f.trashed && f.drive_folder_id).map(f => ({ id: f.id, drive_folder_id: f.drive_folder_id }));
  if (lease) db.lock = () => { const me = Symbol('holder'); return { async take() { if (lease.holder && lease.holder !== me) return false; lease.holder = me; return true; }, async drop() { if (lease.holder === me) lease.holder = null; } }; };
  return db;
}
const folder = (name, parent, extra = {}) => ({ name, parents: [parent], mimeType: FOLDER_MIME, ...extra });
const file = (name, parent, extra = {}) => ({ name, parents: [parent], mimeType: 'application/pdf', ...extra });
const lib = () => ({ name: '자료실', parents: ['rootFolder000001'], mimeType: FOLDER_MIME, appProperties: { [MIRROR_MARK]: '1' } });
const F = n => `f0000000-0000-4000-8000-00000000000${n}`, D = n => `d0000000-0000-4000-8000-00000000000${n}`;
const OLD = '2026-01-01T00:00:00Z';

test('1. 앱에서 휴지통에 넣은 폴더 → 짝 드라이브 폴더(와 그 아래)도 드라이브 휴지통으로, 보이는 자료 파일은 먼저 제자리로', async () => {
  const drive = fakeDrive({
    [LIB]: lib(),
    pairLive0000001: folder('살아 있음', LIB),
    pairGone0000001: folder('지운 폴더', LIB),
    pairGoneKid0001: folder('지운 폴더 아래', 'pairGone0000001'),
    fileInTrash0001: file('휴지통 자료.pdf', 'pairGone0000001'),
    fileLive0000001: file('살아 있는 자료.pdf', 'pairGone0000001'), // 앱에서는 '살아 있음' 폴더 자료인데 드라이브는 지운 폴더 안
  });
  const db = fakeDb({
    folders: [
      { id: F(1), parent_id: null, name: '살아 있음', sort_order: 1, drive_folder_id: 'pairLive0000001' },
      { id: F(2), parent_id: null, name: '지운 폴더', sort_order: 2, drive_folder_id: 'pairGone0000001', trashed: true },
      { id: F(3), parent_id: F(2), name: '지운 폴더 아래', sort_order: 1, drive_folder_id: 'pairGoneKid0001', trashed: true },
    ],
    items: [{ document_id: D(1), folder_id: F(2), moved_at: OLD }, { document_id: D(2), folder_id: F(1), moved_at: OLD }],
    documents: [{ id: D(1), file_id: 'fileInTrash0001' }, { id: D(2), file_id: 'fileLive0000001' }],
  });
  const r = await mirrorLibrary({ libraryId: LIB, db, drive });
  assert.equal(r.ok, true);
  assert.deepEqual(drive.items.get('fileLive0000001').parents, ['pairLive0000001'], '보이는 자료는 휴지통 보내기 전에 제자리로');
  assert.equal(drive.items.get('pairGone0000001').trashed, true, '휴지통 폴더의 짝은 드라이브 휴지통');
  assert.equal(drive.inTrash('pairGoneKid0001'), true, '아래 폴더도 함께');
  assert.equal(drive.inTrash('fileInTrash0001'), true, '휴지통 폴더 자료 파일도 함께(영구 삭제 아님)');
  assert.equal(drive.inTrash('pairLive0000001'), false);
  assert.ok(r.folders_trashed >= 1);
  // 한 번 더 불러도 더 하지 않는다(이미 드라이브 휴지통 — 따로 묻지 않음).
  drive.calls.length = 0;
  const again = await mirrorLibrary({ libraryId: LIB, db, drive });
  assert.equal(again.folders_trashed, 0);
  assert.equal(drive.calls.filter(c => c[0] === 'patch' || (c[0] === 'get' && c[1] !== LIB)).length, 0);
});

test('1. 앱에서 되살린 폴더 → 짝 드라이브 폴더를 휴지통에서 꺼낸다(새로 만들지 않음, 안의 파일도 돌아옴)', async () => {
  const drive = fakeDrive({ [LIB]: lib(), pairBack0000001: folder('되살린 폴더', LIB, { trashed: true }), fileBack0000001: file('자료.pdf', 'pairBack0000001') });
  const db = fakeDb({
    folders: [{ id: F(1), parent_id: null, name: '되살린 폴더', sort_order: 1, drive_folder_id: 'pairBack0000001' }],
    items: [{ document_id: D(1), folder_id: F(1), moved_at: OLD }],
    documents: [{ id: D(1), file_id: 'fileBack0000001' }],
  });
  const r = await mirrorLibrary({ libraryId: LIB, db, drive });
  assert.equal(r.folders_made, 0, '새 폴더를 만들지 않는다');
  assert.equal(r.folders_restored, 1);
  assert.equal(db.rows[0].drive_folder_id, 'pairBack0000001', '짝은 그대로');
  assert.equal(drive.inTrash('fileBack0000001'), false);
});

test('1. 휴지통 폴더 안에 남의 파일(보이는 자료)이 남아 옮기지 못하면 그 폴더는 이번에 드라이브 휴지통으로 보내지 않는다', async () => {
  const drive = fakeDrive({ [LIB]: lib(), pairGone0000002: folder('지운 폴더', LIB), notMine00000001: file('남.pdf', 'pairGone0000002', { ownedByMe: false }) });
  const db = fakeDb({
    folders: [{ id: F(2), parent_id: null, name: '지운 폴더', sort_order: 1, drive_folder_id: 'pairGone0000002', trashed: true }],
    documents: [{ id: D(1), file_id: 'notMine00000001' }], // 폴더 밖 자료(연결 줄 없음) — 앱에서는 보인다
  });
  const r = await mirrorLibrary({ libraryId: LIB, db, drive });
  assert.equal(r.trash_kept, 1);
  assert.equal(drive.inTrash('pairGone0000002'), false);
});

test('1. 서버 함수가 아직 없으면(trashedFolders 없음) 지금처럼 드라이브 휴지통을 건드리지 않는다', async () => {
  const drive = fakeDrive({ [LIB]: lib(), pairGone0000003: folder('지운 폴더', LIB) });
  const db = fakeDb({ folders: [{ id: F(2), parent_id: null, name: '지운 폴더', sort_order: 1, drive_folder_id: 'pairGone0000003', trashed: true }], withTrash: false });
  const r = await mirrorLibrary({ libraryId: LIB, db, drive });
  assert.equal(r.folders_trashed, 0);
  assert.equal(drive.inTrash('pairGone0000003'), false);
});

test('2. 맞추기가 두 번 겹쳐 돌아도 새 드라이브 폴더는 한 번만 생긴다(서버 잠금)', async () => {
  const drive = fakeDrive({ [LIB]: lib() }, { slowCreate: 20 });
  const lease = { holder: null };
  const db = fakeDb({ folders: [{ id: F(1), parent_id: null, name: '새 폴더', sort_order: 1, drive_folder_id: null }], lease });
  const run = () => mirrorLibrary({ libraryId: LIB, db, drive, lockWaitMs: 5, lockTries: 100 });
  const [a, b] = await Promise.all([run(), run()]);
  assert.equal(drive.calls.filter(c => c[0] === 'create').length, 1, '같은 이름 새 폴더가 두 번 생기면 안 된다');
  assert.equal(a.folders_made + b.folders_made, 1);
  assert.equal(lease.holder, null, '끝나면 잠금을 푼다');
});

test('2. 잠금을 끝내 못 잡으면 아무것도 하지 않고 busy·more(화면이 이어서 다시 부름), 잠금 함수가 아직 없으면 잠금 없이 돈다', async () => {
  const drive = fakeDrive({ [LIB]: lib() });
  const lease = { holder: Symbol('other') };
  const db = fakeDb({ folders: [{ id: F(1), parent_id: null, name: '새 폴더', sort_order: 1, drive_folder_id: null }], lease });
  const r = await mirrorLibrary({ libraryId: LIB, db, drive, lockWaitMs: 1, lockTries: 3, sleep: async () => {} });
  assert.equal(r.busy, true);
  assert.equal(r.more, true);
  assert.equal(drive.calls.length, 0);
  // DB 적용 전: take() → null
  const db2 = fakeDb({ folders: [{ id: F(1), parent_id: null, name: '새 폴더', sort_order: 1, drive_folder_id: null }] });
  db2.lock = () => ({ take: async () => null, drop: async () => {} });
  const r2 = await mirrorLibrary({ libraryId: LIB, db: db2, drive });
  assert.equal(r2.folders_made, 1);
});
