// DRVFIX: 앱 폴더는 저장한 id로 — resolveAppFolder(_shared/app-folders.mjs) 규칙 시험. 값은 모두 가짜.
// 저장 id 있음 → 그 폴더 / id 없음+같은 이름 하나 → 채택·저장 / 같은 이름 둘 → 실패·만들지 않음 /
// 표식이 다른 창구라 안 보임(12/11 재현) → 만들지 않고 이름으로 채택 / 동시에 두 번 → 하나만 / 저장 id가 휴지통·없음 → 실패·만들지 않음.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AppFolderError, FOLDER_ID_COLUMN, appFolderSearchQuery, resolveAppFolder } from '../supabase/functions/_shared/app-folders.mjs';
import { compileQuery, fakeDrive, fakeFolderStore } from './helpers/fake-drive.mjs';

const WS = '10000000-0000-4000-8000-00000000000a';
const ROOT_APP = 'SyntheticAppRoot0001';
const MARKS = [{ key: 'kptu_backup', value: 'root' }];
const NAMES = ['복둥닷컴 백업', '노조+ 백업'];

function setup({ client = 'full', files = [], saved = {} } = {}) {
  const d = fakeDrive({ clientOf: t => t === 'tok-full' ? 'full' : 'review', files: [] });
  for (const f of files) d.add(f);
  const store = fakeFolderStore(Object.fromEntries(Object.entries(saved).map(([k, v]) => [`${WS}:${FOLDER_ID_COLUMN[k]}`, v])));
  const token = client === 'full' ? 'tok-full' : 'tok-review';
  const drive = (url, init = {}) => d.fetch(url, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` } });
  const resolve = (extra = {}) => resolveAppFolder({
    drive, store, workspaceId: WS, kind: 'record_backup', marks: MARKS, names: NAMES, parents: ['root', ROOT_APP],
    create: async () => ({ name: '복둥닷컴 백업', parent: ROOT_APP, props: { kptu_backup: 'root' } }), ...extra,
  });
  const folders = () => d.files.filter(f => f.mimeType === 'application/vnd.google-apps.folder' && !f.trashed);
  return { d, store, resolve, folders };
}
const code = async p => { try { await p; return 'ok'; } catch (e) { assert.ok(e instanceof AppFolderError, String(e)); return e.code; } };

test('저장 id가 있으면 그 폴더만 쓴다(찾기·잠금·만들기 없음)', async () => {
  const s = setup({ files: [{ id: 'SavedBackupFolder01', name: '내가 바꾼 이름', parents: ['SomewhereElse0001'] }], saved: { record_backup: 'SavedBackupFolder01' } });
  const r = await s.resolve();
  assert.equal(r.folder.id, 'SavedBackupFolder01'); assert.equal(r.source, 'saved');
  assert.ok(!s.d.calls.some(c => c.url.includes('?q=') || /files\?q|files\?.*q=/.test(c.url) && c.method === 'GET'), '검색하지 않음');
  assert.ok(!s.d.calls.some(c => c.method === 'POST'), '만들지 않음');
  assert.ok(!s.store.log.some(([k]) => k === 'lock'));
  // 공개 속성 표식을 덤으로 붙인다(다음 창구도 보게).
  assert.equal(s.d.files[0].properties.kptu_backup, 'root');
});

test('저장 id가 휴지통·지워짐·남의 것이면 실패하고 새로 만들지 않는다', async () => {
  for (const f of [{ id: 'SavedBackupFolder01', name: 'x', trashed: true }, { id: 'SavedBackupFolder01', name: 'x', ownedByMe: false }, { id: 'SavedBackupFolder01', name: 'x', mimeType: 'text/plain' }, null]) {
    const s = setup({ files: f ? [f, { name: '복둥닷컴 백업', parents: [ROOT_APP] }] : [{ name: '복둥닷컴 백업', parents: [ROOT_APP] }], saved: { record_backup: 'SavedBackupFolder01' } });
    assert.equal(await code(s.resolve()), 'APP_FOLDER_GONE');
    assert.ok(!s.d.calls.some(c => c.method === 'POST'), '만들지 않음');
    assert.ok(!s.store.log.some(([k]) => k === 'save'), '저장 id를 바꾸지 않음');
  }
});

test('12/11 재현: 옛 창구(review)가 붙인 표식은 새 창구(full)에 안 보여도, 같은 이름 하나를 채택하고 저장한다(새로 만들지 않음)', async () => {
  const s = setup({ client: 'full', files: [{ id: 'OldBackupFolder0001', name: '복둥닷컴 백업', parents: [ROOT_APP], appPropsBy: { review: { kptu_backup: 'root' } } }] });
  const r = await s.resolve();
  assert.equal(r.folder.id, 'OldBackupFolder0001'); assert.equal(r.source, 'adopted');
  assert.equal(s.folders().length, 1, '폴더는 하나 그대로');
  assert.equal(s.store.saved[`${WS}:backup_folder_id`], 'OldBackupFolder0001');
  assert.equal(s.d.files[0].properties.kptu_backup, 'root', '어느 창구에서나 보이는 표식을 더함');
  // 다음 실행은 저장 id로 바로.
  const again = await s.resolve();
  assert.equal(again.source, 'saved'); assert.equal(s.folders().length, 1);
});

test('표식이 보이는 폴더가 하나면 그것(이름이 달라도), 둘 이상이면 실패', async () => {
  const one = setup({ client: 'review', files: [{ id: 'MarkedFolder000001', name: '사람이 바꾼 이름', parents: ['root'], appPropsBy: { review: { kptu_backup: 'root' } } }, { name: '복둥닷컴 백업', parents: [ROOT_APP] }] });
  assert.equal((await one.resolve()).folder.id, 'MarkedFolder000001');
  const two = setup({ files: [{ name: 'a', parents: ['root'], properties: { kptu_backup: 'root' } }, { name: 'b', parents: [ROOT_APP], properties: { kptu_backup: 'root' } }] });
  assert.equal(await code(two.resolve()), 'APP_FOLDER_AMBIGUOUS');
  assert.ok(!two.d.calls.some(c => c.method === 'POST'));
});

test('같은 이름 폴더가 둘이면 고르지 않고 실패(만들지 않음·저장 안 함), 정해진 자리 밖 같은 이름은 세지 않는다', async () => {
  const s = setup({ files: [{ name: '복둥닷컴 백업', parents: [ROOT_APP] }, { name: '노조+ 백업', parents: ['root'] }] });
  assert.equal(await code(s.resolve()), 'APP_FOLDER_AMBIGUOUS');
  assert.ok(!s.d.calls.some(c => c.method === 'POST')); assert.deepEqual(s.store.saved, {});
  assert.equal(s.store.locks.size, 0, '실패해도 잠금은 푼다');
  const deep = setup({ files: [{ name: '복둥닷컴 백업', parents: [ROOT_APP] }, { name: '복둥닷컴 백업', parents: ['SomeUserFolder001'] }] });
  assert.equal((await deep.resolve()).source, 'adopted');
});

test('처음 쓰는 사람(저장 id 없음·찾은 것 없음)만 새로 만들고 id를 저장한다; 만들기를 허락하지 않으면 null', async () => {
  const s = setup();
  const r = await s.resolve();
  assert.equal(r.source, 'created'); assert.deepEqual(r.folder.parents, [ROOT_APP]);
  const made = s.d.files.find(f => f.id === r.folder.id);
  assert.equal(made.properties.kptu_backup, 'root'); assert.equal(made.appPropsBy.full.kptu_backup, 'root');
  assert.equal(s.store.saved[`${WS}:backup_folder_id`], r.folder.id);
  assert.equal((await s.resolve()).source, 'saved'); assert.equal(s.folders().length, 1);
  const none = setup();
  assert.equal(await none.resolve({ create: null }), null); assert.equal(none.folders().length, 0);
});

test('읽기 전용(상태 보기): 잠금·저장·만들기 없이 찾기만', async () => {
  const s = setup({ files: [{ id: 'OldBackupFolder0001', name: '복둥닷컴 백업', parents: [ROOT_APP] }] });
  const r = await s.resolve({ readOnly: true });
  assert.equal(r.folder.id, 'OldBackupFolder0001');
  assert.deepEqual(s.store.saved, {}); assert.ok(!s.store.log.some(([k]) => k === 'lock'));
  assert.ok(!s.d.calls.some(c => c.method !== 'GET'));
  assert.equal(await setup().resolve({ readOnly: true }), null);
});

test('동시에 두 번 불러도 폴더는 하나: 두 번째는 잠금을 못 잡아 APP_FOLDER_BUSY(만들지 않음)', async () => {
  const s = setup();
  const [a, b] = await Promise.all([code(s.resolve()), code(s.resolve())]);
  assert.deepEqual([a, b].sort(), ['APP_FOLDER_BUSY', 'ok']);
  assert.equal(s.folders().length, 1);
  // 잠금이 풀린 뒤에는 저장 id로.
  assert.equal((await s.resolve()).source, 'saved'); assert.equal(s.folders().length, 1);
});

test('잠금을 기다리는 사이 다른 실행이 저장했으면 그 id를 쓴다', async () => {
  const s = setup({ files: [{ id: 'OtherRunFolder0001', name: 'x', parents: [ROOT_APP] }] });
  const realLock = s.store.lock;
  s.store.lock = async (...a) => { s.store.saved[`${WS}:backup_folder_id`] = 'OtherRunFolder0001'; return realLock(...a); };
  const r = await s.resolve();
  assert.equal(r.folder.id, 'OtherRunFolder0001'); assert.equal(r.source, 'saved');
  assert.ok(!s.d.calls.some(c => c.method === 'POST'));
});

test('검색 쿼리: 표식은 appProperties·properties 둘 다, 이름은 정해진 자리 안에서만; 따옴표 이스케이프', () => {
  const q = appFolderSearchQuery({ marks: MARKS, names: ["it's"], parents: ['root', ROOT_APP] });
  assert.match(q, /appProperties has \{ key='kptu_backup' and value='root' \} or properties has \{ key='kptu_backup' and value='root' \}/);
  assert.match(q, /name = 'it\\'s'/);
  const match = compileQuery(q);
  assert.equal(match({ name: "it's", parents: ['Elsewhere'], mimeType: 'application/vnd.google-apps.folder', trashed: false }, 'review'), false);
  assert.equal(match({ name: "it's", parents: [ROOT_APP], mimeType: 'application/vnd.google-apps.folder', trashed: false }, 'review'), true);
  const anywhere = compileQuery(appFolderSearchQuery({ marks: MARKS, names: [], parents: [ROOT_APP], markAnywhere: true }));
  assert.equal(anywhere({ properties: { kptu_backup: 'root' }, parents: ['Deep000000001'], mimeType: 'application/vnd.google-apps.folder', trashed: false }, 'x'), true);
});
