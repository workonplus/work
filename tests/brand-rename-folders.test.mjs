// 요청 #5424 ② '폴더 이름 바꾸기': 이름 기준(DRIVE_BRAND)이 '복둥닷컴'이 된 뒤, 이미 있는 앱 폴더는 번호(id)·표식·자리·안의 파일을 그대로 두고
// 이름만 바뀐다. 어느 때도 같은 폴더가 하나 더 생기지 않고, 이름 바꾸기가 안 돼도 그 폴더를 그대로 쓴다.
// (옛 이름만 / 새 이름만 / 둘 다 / 표식 없는 옛 폴더 / 이름 바꾸기 실패 / 동시에 쓰기 / 이름을 모르는 옛 판 서버)
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRIVE_BRAND, FOLDER_NAMES, KNOWN_BRANDS, ROOT_FOLDER_NAME, ROOT_OLD_NAMES, knownFolderNames, renameTo } from '../supabase/functions/_shared/brand-folders.mjs';
import { APP_FOLDER_MARK, renameIfOld, resolveAppFolder } from '../supabase/functions/_shared/app-folders.mjs';

const MIME = 'application/vnd.google-apps.folder';
const folder = (id, name, extra = {}) => ({ id, name, parents: ['root'], mimeType: MIME, trashed: false, ownedByMe: true, files: ['a.hwp', 'b.pdf'], permissions: [{ type: 'user', role: 'owner' }], ...extra });
function fakeDrive(folders, { patchFails = false, slow = 0 } = {}) {
  const calls = { created: [], patched: [] };
  const hit = (f, q) => {
    const names = [...q.matchAll(/name = '((?:[^'\\]|\\.)*)'/g)].map(m => m[1]);
    const marks = [...q.matchAll(/key='([^']+)' and value='([^']+)'/g)].map(m => [m[1], m[2]]);
    const parents = [...q.matchAll(/'([^']+)' in parents/g)].map(m => m[1]);
    const inPlace = !parents.length || parents.some(p => f.parents.includes(p));
    return (names.includes(f.name) && inPlace) || marks.some(([k, v]) => f.appProperties?.[k] === v || f.properties?.[k] === v);
  };
  const res = (status, body) => ({ ok: status < 300, status, json: async () => body });
  const drive = async (url, init = {}) => {
    if (slow) await new Promise(r => setTimeout(r, slow));
    const u = new URL(url), id = decodeURIComponent(u.pathname.split('/files/')[1] || ''), method = init.method || 'GET';
    if (!id && method === 'GET') return res(200, { files: folders.filter(f => !f.trashed && hit(f, u.searchParams.get('q') || '')) });
    if (!id && method === 'POST') {
      const b = JSON.parse(init.body);
      const f = folder(`made_${folders.length}_0000`, b.name, { parents: b.parents, appProperties: b.appProperties, properties: b.properties, files: [] });
      folders.push(f); calls.created.push(f.name);
      return res(200, f);
    }
    const f = folders.find(x => x.id === id);
    if (!f) return res(404, {});
    if (method === 'PATCH') {
      const b = JSON.parse(init.body);
      assert.deepEqual(Object.keys(b).filter(k => !['name', 'appProperties', 'properties'].includes(k)), [], '이름·표식 말고는 바꾸지 않는다(부모·휴지통·권한 그대로)');
      if (b.name && patchFails) return res(500, {});
      if (b.name) { f.name = b.name; calls.patched.push(b.name); }
      if (b.properties) f.properties = { ...f.properties, ...b.properties };
      if (b.appProperties) f.appProperties = { ...f.appProperties, ...b.appProperties };
    }
    return res(200, f);
  };
  return { drive, calls };
}
const memStore = saved => {
  const m = new Map(Object.entries(saved || {}));
  let held = false;
  return { saved: m, get: async (_w, c) => m.get(c) ?? null, save: async (_w, c, id) => void m.set(c, id),
    lock: async () => (held ? null : (held = true, 'ticket')), unlock: async () => { held = false; } };
};
const MARKS = [{ key: 'kptu_backup', value: 'root' }];
// 기능이 폴더를 쓰는 차례 그대로: 고르기(저장한 번호 → 표식 → 이름) → 옛 이름이면 이름만 바꾸기.
async function useBackup(drive, store, { mark = null } = {}) {
  const r = await resolveAppFolder({
    drive, store, workspaceId: 'ws', kind: 'record_backup', marks: MARKS, names: [...knownFolderNames('record_backup')], parents: ['root'],
    create: async () => ({ name: FOLDER_NAMES.record_backup.now, parent: 'root', props: { kptu_backup: 'root' } }),
  });
  const renamed = await renameIfOld({ drive, kind: 'record_backup', file: { id: r.folder.id, name: r.folder.name, parents: r.folder.parents }, mark });
  return { id: r.folder.id, source: r.source, renamed };
}
const snapshot = f => JSON.stringify({ id: f.id, parents: f.parents, files: f.files, permissions: f.permissions, trashed: f.trashed });

test('이름 기준: 지금 이름은 복둥닷컴, 직전 이름 WORK ON+는 옛 이름으로 남는다', () => {
  assert.equal(DRIVE_BRAND, '복둥닷컴');
  assert.equal(ROOT_FOLDER_NAME, '복둥닷컴');
  assert.ok(KNOWN_BRANDS.includes('WORK ON+') && ROOT_OLD_NAMES.includes('WORK ON+'));
  for (const [kind, now, olds] of [
    ['record_backup', '복둥닷컴 백업', ['노조+ 백업', 'WORK ON+ 백업']],
    ['edit_backup', '복둥닷컴 편집 백업', ['노조+ 편집 백업', 'Web2 편집 백업', 'WORK ON+ 편집 백업']],
    ['basket', '복둥닷컴 바구니', ['Web2 바구니', 'WORK ON+ 바구니']],
    ['copy', '복둥닷컴 읽기용 사본', ['노조+ 읽기용 사본', 'Web2 읽기용 사본', 'WORK ON+ 읽기용 사본']],
    ['photo_trash', '.복둥닷컴 휴지통', ['.노조+ 휴지통', '.Web2 휴지통', '.WORK ON+ 휴지통']],
  ]) {
    assert.equal(FOLDER_NAMES[kind].now, now);
    assert.deepEqual([...FOLDER_NAMES[kind].olds].sort(), [...olds].sort(), kind);
    for (const o of olds) assert.equal(renameTo(kind, o), now, o);
    assert.equal(renameTo(kind, now), null);
    assert.equal(renameTo(kind, `내가 바꾼 ${now}`), null, '사람이 바꾼 이름은 그대로');
  }
});

test('옛 이름 폴더만 있음: 그 폴더를 쓰고 이름만 바뀐다(번호·자리·안 파일·권한 그대로, 새 폴더 없음)', async () => {
  for (const old of FOLDER_NAMES.record_backup.olds) for (const saved of [true, false]) {
    const folders = [folder('folder_aaaa_0001', old, { appProperties: { kptu_backup: 'root' } })];
    const before = snapshot(folders[0]);
    const { drive, calls } = fakeDrive(folders);
    const r = await useBackup(drive, memStore(saved ? { backup_folder_id: 'folder_aaaa_0001' } : null));
    assert.deepEqual([r.id, r.renamed], ['folder_aaaa_0001', 'renamed'], old);
    assert.equal(folders.length, 1);
    assert.equal(folders[0].name, '복둥닷컴 백업');
    assert.equal(snapshot(folders[0]), before);
    assert.deepEqual(calls.created, []);
    // 다시 써도 같은 폴더, 이름을 또 바꾸지 않는다.
    const again = await useBackup(drive, memStore({ backup_folder_id: 'folder_aaaa_0001' }));
    assert.deepEqual([again.id, again.renamed], ['folder_aaaa_0001', 'skip']);
    assert.equal(calls.patched.length, 1);
  }
});

test('새 이름 폴더만 있음: 그대로 쓴다(바꾸지도 만들지도 않음)', async () => {
  const folders = [folder('folder_aaaa_0001', '복둥닷컴 백업')];
  const { drive, calls } = fakeDrive(folders);
  const r = await useBackup(drive, memStore());
  assert.deepEqual([r.id, r.source, r.renamed], ['folder_aaaa_0001', 'adopted', 'skip']);
  assert.deepEqual([calls.created, calls.patched], [[], []]);
});

test('옛 이름·새 이름 폴더가 둘 다 있음: 합치지도 만들지도 않고, 쓰던 폴더는 이름 그대로 계속 쓴다', async () => {
  const world = () => [folder('folder_aaaa_0001', 'WORK ON+ 백업'), folder('folder_bbbb_0002', '복둥닷컴 백업')];
  // 번호를 저장해 둔 사람: 쓰던 옛 이름 폴더를 계속 쓴다. 같은 자리에 새 이름이 이미 있어 이름은 그대로('dup').
  let folders = world(), d = fakeDrive(folders);
  const r = await useBackup(d.drive, memStore({ backup_folder_id: 'folder_aaaa_0001' }));
  assert.deepEqual([r.id, r.renamed], ['folder_aaaa_0001', 'dup']);
  assert.deepEqual(folders.map(f => f.name), ['WORK ON+ 백업', '복둥닷컴 백업']);
  assert.deepEqual([d.calls.created, d.calls.patched], [[], []]);
  // 번호를 저장한 적 없는 사람: 고르지 않고 멈춘다(하나 더 만들지 않음).
  folders = world(); d = fakeDrive(folders);
  await assert.rejects(useBackup(d.drive, memStore()), e => e.code === 'APP_FOLDER_AMBIGUOUS');
  assert.equal(folders.length, 2);
  assert.deepEqual(d.calls.created, []);
  // 자리가 다른 같은 이름(맨 위와 앱 폴더 안)은 서로 막지 않는다 — 같은 자리만 본다.
  folders = [folder('folder_aaaa_0001', 'WORK ON+ 백업'), folder('folder_bbbb_0002', '복둥닷컴 백업', { parents: ['other_parent_01'] })];
  d = fakeDrive(folders);
  assert.equal((await useBackup(d.drive, memStore({ backup_folder_id: 'folder_aaaa_0001' }))).renamed, 'renamed');
  assert.deepEqual(folders.map(f => [f.name, f.parents[0]]), [['복둥닷컴 백업', 'root'], ['복둥닷컴 백업', 'other_parent_01']]);
});

test('표식 없는 옛 폴더: 이름으로 한 번 알아보고, 이름을 바꿀 때 표식을 같이 적는다 — 이름을 모르는 옛 판 서버도 표식으로 같은 폴더를 찾는다', async () => {
  const folders = [folder('folder_aaaa_0001', 'Web2 바구니')];
  const { drive, calls } = fakeDrive(folders);
  const mark = { [APP_FOLDER_MARK]: 'basket' };
  assert.equal(await renameIfOld({ drive, kind: 'basket', file: { id: 'folder_aaaa_0001', name: 'Web2 바구니', parents: ['root'] }, mark }), 'renamed');
  assert.deepEqual([folders[0].name, folders[0].appProperties], ['복둥닷컴 바구니', mark]);
  assert.deepEqual(calls.created, []);
  // 옛 판(새 이름을 모르는 판)의 찾기 조건: 표식 또는 옛 이름들.
  const oldQuery = `(appProperties has { key='${APP_FOLDER_MARK}' and value='basket' } or name = 'Web2 바구니' or name = 'WORK ON+ 바구니') and 'root' in parents`;
  const r = await drive(`https://www.googleapis.com/drive/v3/files?${new URLSearchParams({ q: oldQuery })}`, {});
  assert.deepEqual((await r.json()).files.map(f => f.id), ['folder_aaaa_0001']);
});

test('이름 바꾸기가 실패함: 그 폴더를 그대로 쓰고(새로 만들지 않음) 다음에 쓸 때 다시 해 본다', async () => {
  const folders = [folder('folder_aaaa_0001', 'WORK ON+ 백업', { appProperties: { kptu_backup: 'root' } })];
  const bad = fakeDrive(folders, { patchFails: true });
  const store = memStore();
  const r = await useBackup(bad.drive, store);
  assert.deepEqual([r.id, r.renamed], ['folder_aaaa_0001', 'failed']);
  assert.equal(folders[0].name, 'WORK ON+ 백업');
  assert.deepEqual(bad.calls.created, []);
  // 드라이브가 아예 던져도 renameIfOld는 던지지 않는다.
  assert.equal(await renameIfOld({ drive: async () => { throw new Error('net'); }, kind: 'record_backup', file: { id: 'folder_aaaa_0001', name: 'WORK ON+ 백업', parents: ['root'] } }), 'failed');
  const ok = fakeDrive(folders);
  assert.equal((await useBackup(ok.drive, store)).renamed, 'renamed');
  assert.equal(folders.length, 1);
});

test('바꾸는 중 동시에 쓰기: 여러 요청이 같이 와도 폴더는 하나, 이름은 새 이름 하나', async () => {
  // 번호를 저장해 둔 사람(보통): 동시에 여럿이 써도 모두 같은 폴더.
  let folders = [folder('folder_aaaa_0001', 'WORK ON+ 백업', { appProperties: { kptu_backup: 'root' } })];
  let d = fakeDrive(folders, { slow: 2 });
  const store = memStore({ backup_folder_id: 'folder_aaaa_0001' });
  const all = await Promise.all(Array.from({ length: 6 }, () => useBackup(d.drive, store)));
  assert.deepEqual([...new Set(all.map(r => r.id))], ['folder_aaaa_0001']);
  assert.ok(all.every(r => r.renamed === 'renamed' || r.renamed === 'skip'));
  assert.deepEqual([folders.length, folders[0].name, d.calls.created.length], [1, '복둥닷컴 백업', 0]);
  // 번호를 아직 저장하지 않은 사람: 잠금을 잡은 하나만 고르고, 나머지는 '바쁨'으로 물러난다(만들지 않음).
  folders = [folder('folder_aaaa_0001', 'WORK ON+ 백업')];
  d = fakeDrive(folders, { slow: 2 });
  const fresh = memStore();
  const settled = await Promise.allSettled(Array.from({ length: 4 }, () => useBackup(d.drive, fresh)));
  assert.ok(settled.some(s => s.status === 'fulfilled' && s.value.id === 'folder_aaaa_0001'));
  for (const s of settled) if (s.status === 'rejected') assert.equal(s.reason.code, 'APP_FOLDER_BUSY');
  assert.deepEqual([folders.length, d.calls.created.length], [1, 0]);
  // 폴더가 하나도 없는 처음: 동시에 와도 하나만 만든다(새 이름으로).
  folders = []; d = fakeDrive(folders, { slow: 2 });
  const first = memStore();
  await Promise.allSettled(Array.from({ length: 4 }, () => useBackup(d.drive, first)));
  assert.deepEqual(folders.map(f => f.name), ['복둥닷컴 백업']);
});

test('맨 위 앱 폴더: 옛 기본 이름은 새 이름 대상이지만, 이미 쓰는 폴더는 저장한 번호로만 찾는다(이름에 기대지 않음)', async () => {
  const folders = [folder('root_folder_0001', 'WORK ON+')];
  const { drive, calls } = fakeDrive(folders);
  assert.equal(await renameIfOld({ drive, kind: 'root', file: { id: 'root_folder_0001', name: 'WORK ON+' } }), 'renamed');
  assert.equal(folders[0].name, '복둥닷컴');
  assert.equal(await renameIfOld({ drive, kind: 'root', file: { id: 'root_folder_0001', name: '내가 바꾼 이름' } }), 'skip');
  assert.deepEqual(calls.created, []);
});
