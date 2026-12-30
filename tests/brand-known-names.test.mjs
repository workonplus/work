// 요청 #5424 ① '새 이름 알아보기': 읽는 쪽(서버·웹)은 앱 폴더의 지금 이름·옛 이름·앞으로 쓸 이름을 모두 같은 폴더로 알아본다.
// 폴더 이름을 실제로 바꾸는 기준(olds)과는 따로다 — 알아보기만 하는 이름은 바꾸지 않는다. 그래서 이름 기준(DRIVE_BRAND)을 올리기 전에도,
// 올렸다가 되돌린 뒤에도 같은 폴더가 하나 더 생기지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DRIVE_BRAND, FOLDER_NAMES, KNOWN_BRANDS, ROOT_BRAND_NAMES, ROOT_FOLDER_NAME, ROOT_OLD_NAMES, knownFolderNames, renameTo, rootRenameTo } from '../supabase/functions/_shared/brand-folders.mjs';
import { GATHER_KINDS, basketFolderClause, gatherKindOf, isBasketFolder, renameIfOld, renameTarget, resolveAppFolder } from '../supabase/functions/_shared/app-folders.mjs';
import { SKIP_FOLDER_NAMES } from '../supabase/functions/library-files/drive-auto.mjs';
import { AUTO_FOLDER_RULES, autoMadeKind } from '../app/files-auto-model.mjs';
import { TRASH_FOLDER_NAMES, cleanPhotoFolderName } from '../app/photos-model.mjs';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const KINDS = ['record_backup', 'edit_backup', 'basket', 'copy', 'photo_trash'];
const SUFFIX = { record_backup: ' 백업', edit_backup: ' 편집 백업', basket: ' 바구니', copy: ' 읽기용 사본', photo_trash: ' 휴지통' };
const nameOf = (kind, brand) => `${kind === 'photo_trash' ? '.' : ''}${brand}${SUFFIX[kind]}`;
const same = (a, b) => assert.deepEqual([...a].sort(), [...b].sort());

test('KNOWN_BRANDS: 지금 이름과 앞으로 쓸 이름이 모두 있고, 종류마다 그 이름들을 알아본다', () => {
  assert.ok(KNOWN_BRANDS.includes(DRIVE_BRAND), '지금 이름 기준이 알아보는 목록에 있다');
  for (const b of ['WORK ON+', '복둥닷컴']) assert.ok(KNOWN_BRANDS.includes(b), b);
  for (const kind of KINDS) {
    const known = knownFolderNames(kind);
    assert.ok(Object.isFrozen(known));
    assert.equal(new Set(known).size, known.length, '겹치는 이름 없음');
    for (const b of KNOWN_BRANDS) assert.ok(known.includes(nameOf(kind, b)), nameOf(kind, b));
    for (const n of [FOLDER_NAMES[kind].now, ...FOLDER_NAMES[kind].olds]) assert.ok(known.includes(n), n);
  }
  assert.ok(knownFolderNames('basket').includes('Web2 바구니'));
  assert.ok(knownFolderNames('photo_trash').includes('.노조+ 휴지통'));
  for (const b of KNOWN_BRANDS) assert.ok(ROOT_BRAND_NAMES.includes(b));
  assert.equal(ROOT_BRAND_NAMES[0], ROOT_FOLDER_NAME, '지금 이름이 맨 앞');
  assert.ok(!ROOT_BRAND_NAMES.includes('웹2'), '사람이 붙였을 수 있는 옛 기본 이름으로는 찾지 않는다');
});

test('알아보기만 하는 이름은 바꾸지 않는다(olds에 있는 이름만 지금 이름으로)', () => {
  for (const kind of KINDS) for (const n of knownFolderNames(kind)) {
    const to = renameTo(kind, n);
    if (FOLDER_NAMES[kind].olds.includes(n)) assert.equal(to, FOLDER_NAMES[kind].now, n);
    else assert.equal(to, null, `${n}: 알아보기만`);
  }
  for (const b of KNOWN_BRANDS) assert.equal(rootRenameTo(b), ROOT_OLD_NAMES.includes(b) ? ROOT_FOLDER_NAME : null, b);
});

test('바구니·모으기: 어느 이름이어도 같은 종류로 본다', () => {
  for (const b of KNOWN_BRANDS) {
    assert.equal(isBasketFolder({ name: `${b} 바구니` }), true, b);
    assert.deepEqual(gatherKindOf({ name: `${b} 바구니` }), { kind: 'basket', marked: false });
    assert.deepEqual(gatherKindOf({ name: `${b} 편집 백업` }), { kind: 'edit_backup', marked: false });
    assert.ok(basketFolderClause().includes(`name = '${b} 바구니'`));
  }
  assert.equal(isBasketFolder({ name: '복둥닷컴 바구니 2' }), false);
  for (const k of GATHER_KINDS) if (k.names.length) same(k.names, knownFolderNames(k.kind));
  // 지금 이름이 아닌 '알아보기만 하는 이름' 폴더는 이름 맞추기 대상이 아니다.
  for (const b of KNOWN_BRANDS) if (!FOLDER_NAMES.basket.olds.includes(`${b} 바구니`)) assert.equal(renameTarget({ name: `${b} 바구니` }), null, b);
});

test('자료실 자동 등록이 건너뛰는 이름·웹이 아는 이름 = 서버가 알아보는 이름', () => {
  for (const kind of KINDS) for (const n of knownFolderNames(kind)) assert.ok(SKIP_FOLDER_NAMES.includes(n), n);
  const rules = AUTO_FOLDER_RULES.flatMap(r => r.seq.filter(s => typeof s === 'string'));
  for (const kind of ['copy', 'edit_backup', 'photo_trash']) for (const n of knownFolderNames(kind)) {
    assert.ok(rules.includes(n), n);
    assert.ok(autoMadeKind({ folder_path: `위 › ${n}` }), n);
  }
  same(TRASH_FOLDER_NAMES, knownFolderNames('photo_trash'));
  for (const n of knownFolderNames('photo_trash')) assert.equal(cleanPhotoFolderName(n), null, n);
  const src = read('app/files-trash.js');
  const list = /export const OD_PHOTO_TRASH_NAMES = Object\.freeze\(\[OD_PHOTO_TRASH, ([^\]]+)\]\);/.exec(src);
  const first = /export const OD_PHOTO_TRASH = '([^']+)';/.exec(src);
  assert.ok(list && first);
  same([first[1], ...[...list[1].matchAll(/'([^']+)'/g)].map(m => m[1])], knownFolderNames('photo_trash'));
  assert.match(read('app/files.js'), /mod\.odPhotoTrashOf\(state\.children\.get\(folderKey\('od', null\)\)\)/);
  assert.doesNotMatch(read('app/files.js'), /r\.name === mod\.OD_PHOTO_TRASH\b/);
});

test('서버 소스: 이름으로 찾는 자리가 알아보는 목록을 쓴다(앱 이름 글자를 다시 적지 않는다)', () => {
  const graph = read('supabase/functions/onedrive-photos/graph.ts');
  assert.match(graph, /export const TRASH_KNOWN_NAMES: readonly string\[\] = \[TRASH_NAME, \.\.\.knownFolderNames\("photo_trash"\)/);
  assert.match(graph, /export const isTrashName = \(name: string\) => TRASH_KNOWN_NAMES\.includes\(/);
  assert.doesNotMatch(graph.replace(/\/\/.*$/gm, ''), /WORK ON\+|복둥닷컴/, '이름 어긋남 검사가 앱 이름 글자에 묶이지 않는다');
  const od = read('supabase/functions/onedrive-photos/handler.ts');
  assert.match(od, /for \(const existingName of TRASH_KNOWN_NAMES\)/);
  assert.match(od, /!TRASH_OLD_NAMES\.includes\(item\.name\.normalize\("NFC"\)\)\) return;/, '바꾸는 것은 옛 이름뿐');
  const gd = read('supabase/functions/gdrive-photos/handler.ts');
  assert.match(gd, /ROOT_BRAND_NAMES\.map\(\(n: string\) => `name = '\$\{q\(n\)\}'`\)\.join\(" or "\)/);
  assert.doesNotMatch(gd, /ROOT_FOLDER_NAME/);
  assert.match(read('supabase/functions/_shared/hwp-edit.ts'), /\.\.\.knownFolderNames\("edit_backup"\)\]\)\];/);
  assert.match(read('supabase/functions/library-files/drive-auto.mjs'), /\.\.\.knownFolderNames\('photo_trash'\),/);
});

// 가짜 드라이브: 폴더 목록 하나로 찾기·만들기·이름 바꾸기를 흉내 낸다.
function fakeDrive(folders) {
  const calls = { created: [], patched: [] };
  const hit = (f, q) => {
    const names = [...q.matchAll(/name = '((?:[^'\\]|\\.)*)'/g)].map(m => m[1]);
    const marks = [...q.matchAll(/key='([^']+)' and value='([^']+)'/g)].map(m => [m[1], m[2]]);
    const parents = [...q.matchAll(/'([^']+)' in parents/g)].map(m => m[1]);
    const inPlace = !parents.length || parents.some(p => (f.parents || []).includes(p));
    return (names.includes(f.name) && inPlace) || marks.some(([k, v]) => f.appProperties?.[k] === v || f.properties?.[k] === v);
  };
  const res = (status, body) => ({ ok: status < 300, status, json: async () => body });
  const drive = async (url, init = {}) => {
    const u = new URL(url);
    const id = decodeURIComponent(u.pathname.split('/files/')[1] || '');
    if (!id && (init.method || 'GET') === 'GET') return res(200, { files: folders.filter(f => !f.trashed && hit(f, u.searchParams.get('q') || '')) });
    if (!id && init.method === 'POST') {
      const b = JSON.parse(init.body);
      const f = { id: `made_${folders.length}_0000`, name: b.name, parents: b.parents, mimeType: b.mimeType, trashed: false, ownedByMe: true, appProperties: b.appProperties, properties: b.properties };
      folders.push(f); calls.created.push(f.name);
      return res(200, f);
    }
    const f = folders.find(x => x.id === id);
    if (!f) return res(404, {});
    if (init.method === 'PATCH') {
      const b = JSON.parse(init.body);
      if (b.name) { f.name = b.name; calls.patched.push(b.name); }
      if (b.properties) f.properties = { ...f.properties, ...b.properties };
      if (b.appProperties) f.appProperties = { ...f.appProperties, ...b.appProperties };
    }
    return res(200, f);
  };
  return { drive, calls };
}
const memStore = () => {
  const saved = new Map();
  return { saved, get: async (_w, c) => saved.get(c) ?? null, save: async (_w, c, id) => void saved.set(c, id), lock: async () => 'ticket', unlock: async () => {} };
};
const folder = (id, name, extra = {}) => ({ id, name, parents: ['root'], mimeType: 'application/vnd.google-apps.folder', trashed: false, ownedByMe: true, ...extra });
const MARKS = [{ key: 'kptu_backup', value: 'root' }];
const resolve = (drive, store) => resolveAppFolder({
  drive, store, workspaceId: 'ws', kind: 'record_backup', marks: MARKS, names: [...knownFolderNames('record_backup')], parents: ['root'],
  create: async () => ({ name: FOLDER_NAMES.record_backup.now, parent: 'root', props: { kptu_backup: 'root' } }),
});

test('표식 없는 폴더: 어느 이름(옛·지금·앞으로 쓸 이름)이어도 그 폴더를 채택하고 새로 만들지 않는다', async () => {
  for (const name of knownFolderNames('record_backup')) {
    const folders = [folder('folder_aaaa_0001', name)];
    const { drive, calls } = fakeDrive(folders);
    const store = memStore();
    const r = await resolve(drive, store);
    assert.equal(r.folder.id, 'folder_aaaa_0001', name);
    assert.equal(r.source, 'adopted');
    assert.deepEqual(calls.created, [], `${name}: 하나 더 만들지 않는다`);
    assert.equal(folders.length, 1);
    // 다시 불러도 저장한 번호로 같은 폴더.
    assert.equal((await resolve(drive, store)).source, 'saved');
    assert.equal(folders.length, 1);
  }
});

test('옛 이름과 앞으로 쓸 이름 폴더가 둘 다 있으면 고르지도 만들지도 않는다(같은 폴더가 하나 더 생기지 않음)', async () => {
  const folders = [folder('folder_aaaa_0001', 'WORK ON+ 백업'), folder('folder_bbbb_0002', '복둥닷컴 백업')];
  const { drive, calls } = fakeDrive(folders);
  await assert.rejects(resolve(drive, memStore()), e => e.code === 'APP_FOLDER_AMBIGUOUS');
  assert.deepEqual(calls.created, []);
  // 번호를 저장해 둔 사람은 그 폴더만 쓴다(이름이 무엇이든).
  const store = memStore(); store.saved.set('backup_folder_id', 'folder_aaaa_0001');
  assert.equal((await resolve(drive, store)).folder.id, 'folder_aaaa_0001');
  assert.equal(folders.length, 2);
});

test('이름 맞추기: 알아보기만 하는 이름의 폴더는 건드리지 않는다', async () => {
  for (const kind of ['basket', 'record_backup', 'edit_backup', 'copy']) for (const n of knownFolderNames(kind)) {
    if (FOLDER_NAMES[kind].olds.includes(n)) continue;
    const folders = [folder('folder_aaaa_0001', n)];
    const { drive, calls } = fakeDrive(folders);
    assert.equal(await renameIfOld({ drive, kind, file: { id: 'folder_aaaa_0001', name: n, parents: ['root'] } }), 'skip', n);
    assert.deepEqual(calls.patched, []);
  }
});
