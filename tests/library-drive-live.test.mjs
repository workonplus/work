// LIBTWO ②(이슈 #5477, 설계 docs/design/library-drive-two-way.md): 드라이브 자료실에서 한 일 ↔ 업무 자료.
// 동작 8가지 × (앱에서/드라이브에서), 되풀이 없음, 둘 다 바뀐 때, 많이 지워진 때·덜 읽은 때 보호. 진짜 두 길(자동 등록·맞추기)을 가짜 드라이브·DB 위에서 함께 돌린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { did, F, LIB, OUT, twoWayWorld } from './helpers/library-two-way-world.mjs';
import { documentPatch, tooMany } from '../supabase/functions/library-files/drive-live.mjs';

// 맨 위 폴더 가·나(짝), 가 안 자료 a1·a2, 폴더 밖 자료 top1. 첫 훑기를 마친 상태.
async function start() {
  const w = twoWayWorld();
  w.mkdir('ga', '가상 가', LIB); w.mkdir('na', '가상 나', LIB);
  w.put('a1', '가상_자료 1.pdf', did('ga')); w.put('a2', '가상 자료 2.pdf', did('ga')); w.put('top1', '가상 맨 위.pdf', LIB);
  w.tick(40 * 60000);
  assert.equal((await w.poll()).ok, true);
  await w.mirror(); await w.settle();
  assert.equal(w.at('a1'), w.folder('ga').id); assert.equal(w.at('top1'), null);
  Object.assign(w.doc('a1'), { category: '가상 종류', tags: ['별'], description: '가상 메모' });
  w.first = w.doc('a1').id; w.writes.length = 0;
  return w;
}
const same = w => { const d = w.doc('a1'); assert.equal(d.id, w.first, '같은 자료 행'); assert.deepEqual([d.category, d.tags, d.description], ['가상 종류', ['별'], '가상 메모']); assert.equal(w.tables.app_documents.filter(x => x.file_id === did('a1')).length, 1); };

const DRIVE = {
  '파일 추가': [w => w.put('new1', '새로 넣음.pdf', did('na')), w => { assert.equal(w.at('new1'), w.folder('na').id); }],
  '새 폴더(빈 폴더)': [w => w.mkdir('nf', '빈 폴더', LIB), w => { assert.equal(w.folder('nf').parent_id, null); }],
  '새 폴더(자료·하위 폴더째 밖에서 옮겨 옴)': [w => { w.mkdir('nf', '옮겨 온 폴더', OUT); w.mkdir('nf2', '아래', did('nf')); w.put('nf3', '속.pdf', did('nf2')); w.tick(60000); w.person(did('nf'), { parents: [did('ga')] }); },
    w => { assert.equal(w.folder('nf').parent_id, w.folder('ga').id); assert.equal(w.folder('nf2').parent_id, w.folder('nf').id); assert.equal(w.at('nf3'), w.folder('nf2').id); }],
  '파일 이름': [w => w.person(did('a1'), { name: '바꾼_이름.pdf' }), w => { assert.equal(w.doc('a1').file_name, '바꾼_이름.pdf'); assert.equal(w.doc('a1').title, '바꾼 이름'); same(w); }],
  '폴더 이름': [w => w.person(did('ga'), { name: '새 이름' }), w => { assert.equal(w.folder('ga').name, '새 이름'); }],
  '내용 고치기': [w => { Object.assign(w.doc('a1'), { extracted_text: '옛 글', extraction_status: 'ready', extracted_at: '2026-12-29T00:00:00Z' }); w.person(did('a1'), { size: '777' }); }, w => { assert.equal(w.doc('a1').file_size, 777); assert.equal(w.doc('a1').extracted_text, null); same(w); }],
  '파일 옮기기': [w => w.person(did('a1'), { parents: [did('na')] }), w => { assert.equal(w.at('a1'), w.folder('na').id); same(w); }],
  '파일을 폴더에서 맨 위로': [w => w.person(did('a1'), { parents: [LIB] }), w => { assert.equal(w.at('a1'), null); same(w); }],
  '맨 위 파일을 폴더로': [w => w.person(did('top1'), { parents: [did('na')] }), w => { assert.equal(w.at('top1'), w.folder('na').id); }],
  '폴더 옮기기': [w => w.person(did('na'), { parents: [did('ga')] }), w => { assert.equal(w.folder('na').parent_id, w.folder('ga').id); }],
  '파일 휴지통': [w => w.person(did('a1'), { trashed: true }), w => { assert.ok(w.doc('a1').deleted_at); assert.equal(w.inTrash('a1'), true); same(w); }],
  '폴더 휴지통': [w => w.person(did('ga'), { trashed: true }), w => { assert.equal(w.folder('ga'), undefined); assert.equal(w.inTrash('ga'), true, '맞추기가 도로 꺼내지 않음'); assert.equal(w.doc('a1').deleted_at, null, '안의 자료는 폴더와 함께 숨음'); }],
  '아주 지움': [w => w.erase(did('a1')), w => { assert.ok(w.doc('a1').deleted_at); same(w); }],
  '나무 밖으로 옮김': [w => w.person(did('a1'), { parents: [OUT] }), w => { assert.equal(w.doc('a1').deleted_at, null); assert.equal(w.at('a1'), w.folder('ga').id); assert.deepEqual(w.drive.get(did('a1')).parents, [OUT], '도로 끌어오지 않음'); }],
};
for (const order of [['poll', 'mirror'], ['mirror', 'poll']]) for (const [name, [act, check]] of Object.entries(DRIVE)) test(`드라이브에서 ${name} → 한 번 물으면 업무 자료에(${order[0]} 먼저), 그 뒤 서로 되돌리지 않음`, async () => {
  const w = await start();
  w.tick(5 * 60000); act(w); w.tick(35000);
  for (const k of order) await w[k]();
  check(w);
  const { steady } = await w.settle(order);
  check(w); assert.equal(steady, true);
});

const APP = {
  '파일 추가': [async w => { const id = w.put('up1', '앱이 올림.pdf', did('na'), { appProperties: { won_up: '1', won_p: did('na') } }); await w.poll(); assert.equal(w.doc('up1'), undefined, '올리는 중에는 넣지 않음'); await w.app.admin.from('app_documents').insert({ workspace_id: 'w1', title: '앱이 올림', file_id: id, file_name: '앱이 올림.pdf', file_size: 100 }); await w.app.move('up1', w.folder('na').id); },
    w => { assert.equal(w.tables.app_documents.filter(d => d.file_id === did('up1')).length, 1); assert.equal(w.at('up1'), w.folder('na').id); }],
  '새 폴더': [async w => { w.made = await w.app.makeFolder('앱 폴더'); }, w => { const f = w.tables.app_library_folders.find(x => x.id === w.made); assert.equal(w.drive.get(f.drive_folder_id).name, '앱 폴더'); assert.equal(w.tables.app_library_folders.filter(x => x.name === '앱 폴더').length, 1); }],
  '파일 이름': [async w => { w.person(did('a1'), { name: '앱 이름.pdf' }); Object.assign(w.doc('a1'), { file_name: '앱 이름.pdf', title: '내 제목' }); }, w => { assert.equal(w.doc('a1').title, '내 제목'); assert.equal(w.drive.get(did('a1')).name, '앱 이름.pdf'); }],
  '폴더 이름': [async w => { w.folder('ga').name = '앱에서 바꿈'; }, w => { assert.equal(w.drive.get(did('ga')).name, '앱에서 바꿈'); assert.equal(w.folder('ga').name, '앱에서 바꿈'); }],
  '파일 옮기기': [async w => { await w.app.move('a1', w.folder('na').id); }, w => { assert.deepEqual(w.drive.get(did('a1')).parents, [did('na')]); assert.equal(w.at('a1'), w.folder('na').id); same(w); }],
  '폴더 밖으로': [async w => { await w.app.move('a1', null); }, w => { assert.deepEqual(w.drive.get(did('a1')).parents, [LIB]); assert.equal(w.at('a1'), null); }],
  '파일 휴지통': [async w => { w.doc('a1').deleted_at = new Date(w.now).toISOString(); }, w => { assert.ok(w.doc('a1').deleted_at); assert.equal(w.inTrash('a1'), false, '원본은 영구 삭제 때 휴지통으로(전과 같음)'); }],
  '폴더 휴지통': [async w => { await w.app.db.from('app_library_folders').delete().eq('id', w.folder('ga').id); }, w => { assert.equal(w.folder('ga'), undefined); assert.equal(w.inTrash('ga'), true); }],
};
for (const [name, [act, check]] of Object.entries(APP)) test(`앱에서 ${name} → 드라이브에, 다시 들여오거나 되돌리지 않음`, async () => {
  const w = await start();
  w.tick(5 * 60000); await act(w); await w.mirror(); check(w);
  const { steady } = await w.settle(); check(w); assert.equal(steady, true);
});

test('되살리기 네 길: 드라이브에서 지운 것을 드라이브에서 / 앱에서, 앱에서 지운 폴더를 드라이브에서 / 앱에서', async () => {
  const w = await start();
  w.person(did('a1'), { trashed: true }); w.person(did('na'), { trashed: true }); w.tick(30000); await w.poll();
  assert.ok(w.doc('a1').deleted_at); assert.equal(w.folder('na'), undefined);
  w.tick(60000); w.person(did('a1'), { trashed: false }); w.person(did('na'), { trashed: false }); await w.mirror();
  assert.equal(w.inTrash('na'), false, '막 꺼낸 폴더를 맞추기가 도로 넣지 않음');
  const r = await w.poll(); assert.equal(r.restored, 2); same(w); assert.equal(w.doc('a1').deleted_at, null); assert.ok(w.folder('na'));
  // 드라이브를 따라 지워진 것을 앱에서 되살림 → 원본도 꺼냄
  w.tick(60000); w.person(did('a1'), { trashed: true }); w.person(did('na'), { trashed: true }); await w.poll();
  w.tick(60000); w.doc('a1').deleted_at = null; await w.app.db.rpc('app_trash_restore', { p_kind: 'library_folder', p_id: w.tables.app_library_folders.find(f => f.drive_folder_id === did('na')).id });
  await w.mirror(); await w.poll();
  assert.deepEqual([w.inTrash('a1'), w.inTrash('na')], [false, false]);
  assert.equal((await w.settle()).steady, true); assert.equal(w.doc('a1').deleted_at, null); assert.ok(w.folder('na'));
  // 앱에서 지운 폴더를 드라이브에서 꺼냄
  await w.app.db.from('app_library_folders').delete().eq('id', w.folder('na').id); await w.mirror(); assert.equal(w.inTrash('na'), true); await w.settle();
  w.person(did('na'), { trashed: false }); await w.mirror(); await w.poll(); assert.ok(w.folder('na')); assert.equal((await w.settle()).steady, true); assert.ok(w.folder('na'));
});
test('앱에서 지운 자료는 드라이브에서 그 파일을 고쳐도 되살아나지 않음', async () => {
  const w = await start(); w.doc('a1').deleted_at = new Date(w.now).toISOString();
  w.tick(60000); w.person(did('a1'), { name: '고침.pdf', size: '5' }); await w.settle();
  assert.ok(w.doc('a1').deleted_at);
});

test('둘 다 바뀌면 나중 것이 이긴다(파일 자리): 앱 → 드라이브, 드라이브 → 앱, 묻기·맞추기 어느 차례든', async () => {
  for (const order of [['poll', 'mirror'], ['mirror', 'poll']]) {
    const a = await start(); await a.app.move('a1', a.folder('na').id); a.tick(5000); a.person(did('a1'), { parents: [LIB] }); a.tick(5000);
    for (const k of order) await a[k](); await a.settle(order);
    assert.deepEqual([a.at('a1'), a.drive.get(did('a1')).parents], [null, [LIB]], '드라이브가 나중');
    const b = await start(); b.person(did('a1'), { parents: [LIB] }); b.tick(5000); await b.app.move('a1', b.folder('na').id); b.tick(1000);
    for (const k of order) await b[k](); await b.settle(order);
    assert.deepEqual([b.at('a1'), b.drive.get(did('a1')).parents], [b.folder('na').id, [did('na')]], '앱이 나중');
  }
});
test('둘 다 바뀌면 나중 것이 이긴다(폴더 이름): 앱에서 바꾼 것은 바로 보내므로 아직 안 보낸 앱 쪽이 나중', async () => {
  const w = await start(); w.person(did('ga'), { name: '드라이브 이름' }); w.tick(5000); w.folder('ga').name = '앱 이름'; await w.mirror(); await w.settle();
  assert.deepEqual([w.folder('ga').name, w.drive.get(did('ga')).name], ['앱 이름', '앱 이름']);
});
test('앱에서 옮기고 바로 되돌리거나 폴더 밖으로 빼도, 앱 자신이 만든 바뀜 때문에 되감기지 않음', async () => {
  for (const order of [['poll', 'mirror'], ['mirror', 'poll']]) {
    const w = await start(); await w.app.move('top1', w.folder('na').id); await w.mirror(); w.tick(3000); await w.app.move('top1', null);
    for (const k of order) { w.tick(1000); await w[k](); } await w.settle(order);
    assert.deepEqual([w.at('top1'), w.drive.get(did('top1')).parents], [null, [LIB]]);
  }
});
test('드라이브에서 한 파일을 30분 안에 여러 번 옮겨도(앱이 놓았던 자리로 되옮겨도) 늘 마지막 자리', async () => {
  const w = await start(); await w.app.move('a1', w.folder('na').id); await w.mirror(); await w.settle();
  for (const to of ['ga', 'na', 'ga']) { w.tick(2000); w.person(did('a1'), { parents: [did(to)] }); w.tick(45000); await w.mirror(); await w.poll(); assert.equal(w.at('a1'), w.folder(to).id, to); }
  assert.equal((await w.settle()).steady, true);
});
test('새 폴더를 만들자마자 드라이브에서 이름을 바꿔도 옛 이름으로 되돌리지 않음', async () => {
  const w = await start(); w.mkdir('nf', '새 폴더', LIB); await w.poll(); assert.equal(w.folder('nf').name, '새 폴더');
  w.tick(5000); w.person(did('nf'), { name: '진짜 이름' }); await w.mirror(); await w.poll();
  assert.deepEqual([w.folder('nf').name, w.drive.get(did('nf')).name], ['진짜 이름', '진짜 이름']);
});

test('막 넣은 파일: 30초가 안 됐으면 언제 다시 볼지(wait_ms) 돌려주고 자리를 옮기지 않음 → 그때 들어옴', async () => {
  const w = await start(); w.put('fresh', '막.pdf', did('na')); w.tick(10000);
  const r = await w.poll(); assert.deepEqual([r.added, r.wait_ms], [0, 20000]);
  w.tick(20000); assert.equal((await w.poll()).added, 1); assert.equal(w.at('fresh'), w.folder('na').id);
});

test('많이 지워지면 멈추고(held) 그대로 둠 → 맞추기도 꺼내지 않음 → 허락하면 휴지통으로, 드라이브에서 되살리면 풀림', async () => {
  const w = await start();
  for (let i = 0; i < 24; i++) w.put('m' + i, `가상 ${i}.pdf`, did('na')); w.tick(60000); await w.settle();
  w.person(did('na'), { trashed: true }); w.tick(30000);
  const r = await w.poll(); assert.equal(r.held, 25); assert.equal(r.trashed, 0); assert.ok(w.folder('na'));
  await w.settle(); assert.ok(w.folder('na')); assert.equal(w.inTrash('na'), true); assert.equal((await w.poll()).held, 25, '다음에 물어도 알려 줌');
  const w2 = w.now; w.person(did('na'), { trashed: false }); assert.equal((await w.poll()).held, 0); await w.settle(); assert.ok(w.folder('na')); assert.ok(w.now >= w2);
  w.person(did('na'), { trashed: true }); await w.poll(); w.tick(1000);
  const yes = await w.poll({ trash: true }); assert.equal(yes.held, 0); assert.equal(yes.trashed, 1); assert.equal(w.folder('na'), undefined);
  assert.equal(w.doc('m0').deleted_at, null, '영구 삭제·자료 지우기 없이 폴더째 휴지통'); assert.equal((await w.settle()).steady, true);
});
test('tooMany: 20개 넘게 또는 (5개 넘고) 10% 넘게', () => {
  assert.deepEqual([tooMany(20, 1000), tooMany(21, 1000), tooMany(5, 6), tooMany(6, 59), tooMany(6, 60)], [false, true, false, true, false]);
});
test('덜 읽었으면 지우지 않고 모아만 두고, 끝까지 읽은 뒤에 정함', async () => {
  const w = await start(); w.person(did('a1'), { trashed: true });
  for (let i = 0; i < 30; i++) w.put('x' + i, `밖 ${i}.pdf`, OUT);
  w.pages = 1; // 한 쪽에 하나 → 20쪽 한도에서 끊긴다
  const r = await w.poll(); assert.deepEqual([r.more, r.trashed, r.held], [true, 0, 0]); assert.equal(w.doc('a1').deleted_at, null);
  assert.equal((await w.poll()).trashed, 1); assert.ok(w.doc('a1').deleted_at);
});
test('읽기 실패·깨진 답·자료실 폴더가 없어진 것은 "지워짐"이 아님: 자리도 자료도 그대로', async () => {
  for (const status of [500, 403, 200]) {
    const w = await start(); w.person(did('a1'), { trashed: true }); const before = JSON.stringify(w.tables.app_drive_settings);
    w.fail = u => (u.pathname.endsWith('/changes') ? { status, data: { oops: 1 } } : null);
    await assert.rejects(w.poll()); assert.equal(w.doc('a1').deleted_at, null); assert.equal(JSON.stringify(w.tables.app_drive_settings), before);
    w.fail = null; await w.poll(); assert.ok(w.doc('a1').deleted_at, '다시 되면 그때');
  }
  const w = await start(); w.person(LIB, { trashed: true });
  assert.equal((await w.poll()).code, 'library_missing'); assert.equal(w.tables.app_documents.some(d => d.deleted_at), false); assert.equal(w.tables.app_library_folders.some(f => f.deleted_at), false);
});
test('구글이 저장한 자리를 더 안 받으면 나무를 한 번 훑고 새 자리로 — 아무것도 지우지 않음', async () => {
  const w = await start(); w.person(did('a1'), { trashed: true }); w.put('n9', '새것.pdf', did('na')); w.tick(60000);
  w.fail = u => (u.pathname.endsWith('/changes') ? { status: 410 } : null);
  const r = await w.poll(); assert.equal(r.added, 1); assert.equal(w.doc('a1').deleted_at, null);
  w.fail = null; assert.equal((await w.poll()).ok, true);
});

test('바뀐 것이 없으면 구글에 한 번만 묻고 DB는 설정 한 줄만 읽음, 나무 훑기는 하루 한 번', async () => {
  const w = await start(); w.asked.length = 0; w.dbCalls.length = 0;
  assert.deepEqual(await w.poll(), { ok: true, watch: true, added: 0, followed: 0, more: false, held: 0 });
  assert.deepEqual(w.asked, ['GET changes']); assert.deepEqual(w.dbCalls, ['app_drive_settings:select']);
  w.asked.length = 0; w.person(did('a1'), { name: 'x.pdf' }); await w.poll(); assert.equal(w.asked.some(a => a === 'GET files'), false, '바뀐 것이 있어도 나무를 훑지 않음');
  w.tick(25 * 3600000); w.asked.length = 0; await w.poll(); assert.equal(w.asked.some(a => a === 'GET files'), true);
});
test('칸이 아직 없으면(DB 적용 전) 전처럼 훑기만 하고 watch를 주지 않음', async () => {
  const w = twoWayWorld({ noColumn: true }); w.mkdir('ga', '가', LIB); const r = await w.poll();
  assert.equal(r.folders_made, 1); assert.equal(r.watch, undefined); assert.equal(w.asked.some(a => a.includes('changes')), false);
});
test('앱 폴더·앱 표식·비밀값 폴더·노트와 할 일 첨부는 전처럼 들어오지 않음', async () => {
  const w = await start(); w.tables.app_notes.push({ id: 'n', workspace_id: 'w1', attachments: [{ drive_file_id: did('natt') }] }); w.tables.app_task_attachments.push({ workspace_id: 'w1', drive_file_id: did('tatt') });
  w.mkdir('t', '할 일 첨부', LIB); w.put('t1', 't.pdf', did('t')); w.mkdir('k', '아무', LIB, { appProperties: { kptu_x: '1' } }); w.put('natt', 'n.pdf', LIB); w.put('tatt', 'tt.pdf', did('ga')); w.put('pem', 'server.pem', LIB);
  const n = w.tables.app_documents.length, f = w.tables.app_library_folders.length; w.tick(60000); await w.settle();
  assert.deepEqual([w.tables.app_documents.length, w.tables.app_library_folders.length], [n, f]);
});
test('documentPatch: 사람이 고친 제목은 그대로, 바뀐 것이 없으면 null', () => {
  const d = { title: '내 제목', file_name: 'a.pdf', file_size: 5 };
  assert.deepEqual(documentPatch(d, { name: 'b.pdf', size: '5' }), { file_name: 'b.pdf' });
  assert.equal(documentPatch(d, { name: 'a.pdf', size: '5' }), null);
  assert.equal(documentPatch({ ...d, title: 'a' }, { name: 'b.pdf', size: '5' }).title, 'b');
});
test('library-files 올리기가 붙이는 표식은 규칙의 이름과 같다', async () => {
  const { readFile } = await import('node:fs/promises');
  const { UPLOAD_MARK } = await import('../supabase/functions/library-files/drive-auto.mjs'), { SYNC_PARENT } = await import('../supabase/functions/_shared/library-mirror.mjs');
  assert.ok((await readFile(new URL('../supabase/functions/library-files/index.ts', import.meta.url), 'utf8')).includes(`appProperties:{${UPLOAD_MARK}:'1',${SYNC_PARENT}:folder}`));
  assert.equal(F, 'application/vnd.google-apps.folder');
});
