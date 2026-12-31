// 기록 넣기 06(요청 #4980): app/embed-read.js — 요청 수(넣은 것이 노트뿐이면 0, 한 노트는 한 번, 50개·전체 글 3개씩), 60초 보관, 잠긴 노트는 묻지 않음, 서버 답의 폴더로 다시 가림.
// 가짜 서버가 요청을 센다. 이름·id는 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = {addEventListener() {}, KPTURuntime: null};
const {readEmbeds, forgetEmbed, clearEmbeds, pickRecords, embedOn} = await import('../app/embed-read.js');

const U = n => `50000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
function server(answer = ref => ({type: ref.type, ref: ref.ref, state: 'live', title: `가상 ${ref.type}`, head: '가상 글', more: false})) {
  const calls = [];
  const rt = {context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w'}})},
    api: async (path, {body}) => { calls.push({path, body}); if (path.endsWith('app_embed_read')) return {rows: body.p_refs.map(answer)}; if (path.endsWith('app_embed_pick')) return {rows: answer(body)}; throw new Error('unexpected ' + path); }};
  return {rt, calls};
}
const ref = (kind, n, over = {}) => ({kind, id: U(n), ...over});

test('넣은 것이 노트뿐이면 요청 0, 기록 3개는 요청 1번', async () => {
  clearEmbeds();
  const {rt, calls} = server(), notes = [{id: U(1), title: '가상 노트', raw_text: '가상 노트 글'}];
  const got = await readEmbeds([ref('note', 1)], {rt, notes});
  assert.equal(calls.length, 0); assert.equal(got.get(`note.${U(1)}`).head, '가상 노트 글');
  const three = await readEmbeds([ref('meeting', 2), ref('org_record', 3), ref('reading', 4), ref('note', 1)], {rt, notes});
  assert.equal(calls.length, 1); assert.equal(calls[0].body.p_refs.length, 3); assert.equal(three.size, 4);
  assert.deepEqual(calls[0].body.p_refs[0], {type: 'meeting', ref: U(2)});
});

test('51개면 2번, 전체 글 4개면 2번', async () => {
  clearEmbeds();
  let s = server();
  await readEmbeds(Array.from({length: 51}, (_, i) => ref('meeting', 100 + i)), {rt: s.rt});
  assert.deepEqual(s.calls.map(c => c.body.p_refs.length), [50, 1]);
  s = server();
  await readEmbeds(Array.from({length: 4}, (_, i) => ref('meeting', 200 + i, {full: true})), {rt: s.rt});
  assert.deepEqual(s.calls.map(c => c.body.p_refs.length).sort(), [1, 3]);
  assert.equal(s.calls[0].body.p_refs[0].full, true);
});

test('같은 것을 60초 안에 다시 = 0번, forgetEmbed 뒤 그 칸만 1번, 60초 지나면 다시', async () => {
  clearEmbeds();
  const {rt, calls} = server();
  let t = 1000; const now = () => t, refs = [ref('meeting', 1), ref('org_record', 2)];
  await readEmbeds(refs, {rt, now}); assert.equal(calls.length, 1);
  t += 59000; await readEmbeds(refs, {rt, now}); assert.equal(calls.length, 1);
  forgetEmbed('org_record', U(2), rt);
  await readEmbeds(refs, {rt, now}); assert.equal(calls.length, 2); assert.deepEqual(calls[1].body.p_refs, [{type: 'org_record', ref: U(2)}]);
  t += 61000; await readEmbeds([ref('meeting', 1)], {rt, now}); assert.equal(calls.length, 3);
});

test('잠긴 노트·자기 자신은 묻지 않는다. 서버 답의 폴더가 잠근 폴더면 글을 버린다(보관해 둔 답도)', async () => {
  clearEmbeds();
  const hidden = n => n?.metadata?.folder_id === 'locked';
  const {rt, calls} = server(r => r.ref === U(3) ? {state: 'live', title: '비밀 제목', head: '비밀 글', folder_id: 'locked'} : r.ref === U(4) ? {state: 'trash', title: '비밀 휴지통 제목', folder_id: 'locked'} : {state: 'live', title: '보이는 글', head: '글', folder_id: 'open'});
  const notes = [{id: U(1), raw_text: '비밀', title: '비밀 노트', metadata: {folder_id: 'locked'}}];
  const got = await readEmbeds([ref('note', 1), ref('note', 9), ref('note', 3), ref('reading', 4), ref('note', 5)], {rt, notes, hidden, selfId: U(9)});
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body.p_refs.map(r => r.ref), [U(3), U(4), U(5)]); // 잠긴 노트·자기 자신은 요청에 없다
  assert.deepEqual([got.get(`note.${U(1)}`), got.get(`note.${U(9)}`), got.get(`note.${U(3)}`), got.get(`reading.${U(4)}`)], [{state: 'lock'}, {state: 'self'}, {state: 'lock'}, {state: 'lock'}]);
  assert.equal(got.get(`note.${U(5)}`).title, '보이는 글');
  assert.ok(!JSON.stringify([...got]).includes('비밀'));
  // 잠금을 푼 동안 받아 둔 답도, 다시 잠기면 보관에서 꺼낼 때 가린다
  const open = await readEmbeds([ref('note', 3)], {rt, hidden: () => false}); assert.equal(open.get(`note.${U(3)}`).title, '비밀 제목');
  const again = await readEmbeds([ref('note', 3)], {rt, hidden}); assert.deepEqual(again.get(`note.${U(3)}`), {state: 'lock'});
});

test('읽기 실패: 그 묶음만 fail, 수가 안 맞는 답도 실패로', async () => {
  clearEmbeds();
  const rt = {context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w'}})}, api: async () => { throw new Error('42501'); }};
  const got = await readEmbeds([ref('meeting', 1), ref('note', 2)], {rt, notes: [{id: U(2), raw_text: '가상'}]});
  assert.equal(got.get(`meeting.${U(1)}`).state, 'fail'); assert.equal(got.get(`note.${U(2)}`).state, 'live');
  const short = {context: rt.context, api: async () => ({rows: []})};
  assert.equal((await readEmbeds([ref('meeting', 3)], {rt: short})).get(`meeting.${U(3)}`).state, 'fail');
});

test('고르기 목록: 같은 물음은 60초 안에 한 번, 잠근 폴더 노트를 가리키는 저장한 글 줄은 뺀다', async () => {
  clearEmbeds();
  const {rt, calls} = server(() => [{type: 'reading', ref: U(1), title: '가상 글'}, {type: 'reading', ref: U(2), title: '비밀 직접 쓴 글', note_id: U(7), folder_id: 'locked'}, {type: 'meeting', ref: U(3), title: '가상 보고'}]);
  const hidden = n => n.metadata.folder_id === 'locked';
  const rows = await pickRecords('가 상', '', {rt, hidden});
  assert.deepEqual(rows.map(r => r.ref), [U(1), U(3)]);
  await pickRecords('가상', '', {rt, hidden}); assert.equal(calls.length, 1); // 띄어쓰기만 다른 물음
  await pickRecords('가상', 'meeting', {rt, hidden}); assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].body, {p_q: '가상', p_kind: 'meeting'});
});

test('운영자 기능 키(full_app)가 있는 작업공간에서만 켠다. 아직 모르면 끈다', () => {
  assert.equal(typeof embedOn, 'function');
  assert.equal(embedOn({context: {read: () => ({user: {id: 'nobody'}, workspace: {id: 'none'}})}, api: async () => []}), false);
});

// 받아 둔 답이 모양끼리 섞이지 않는다: 넣은 글 안의 칸(앞 글 없이 제목만)으로 받은 답을, 뒤에 같은 기록을 '앞 몇 줄'로 볼 때 다시 쓰지 않는다.
// 한 번에 같은 기록을 전체 글과 앞 몇 줄로 함께 물으면 글이 많은 답(전체)이 남는다.
test('받아 둔 답: 제목만 받은 것은 앞 몇 줄 물음에 쓰지 않고, 같은 기록은 글이 많은 답이 남는다', async () => {
  const id = '90000000-0000-4000-8000-0000000000a1', asked = [];
  const rt = {context: {read: () => ({workspace: {id: 'w-mix'}, user: {id: 'u-mix'}})}, api: async (path, {body}) => {
    asked.push(body.p_refs);
    return {rows: body.p_refs.map(r => ({type: r.type, ref: r.ref, state: 'live', title: '가상 기록', ...(r.full ? {text: '전체 글'} : r.head === false ? {} : {head: '앞 몇 줄'})}))};
  }};
  let got = await readEmbeds([{kind: 'org_record', id, head: false}], {rt});
  assert.equal(got.get(`org_record.${id}`).head, undefined);
  got = await readEmbeds([{kind: 'org_record', id}], {rt});
  assert.equal(got.get(`org_record.${id}`).head, '앞 몇 줄');
  assert.equal(asked.length, 2);
  forgetEmbed('org_record', id, rt);
  got = await readEmbeds([{kind: 'org_record', id, full: true}, {kind: 'org_record', id}], {rt});
  assert.equal(got.get(`org_record.${id}`).text, '전체 글');
  got = await readEmbeds([{kind: 'org_record', id}, {kind: 'org_record', id, full: true}], {rt});
  assert.equal(got.get(`org_record.${id}`).text, '전체 글');
});

test('전체 글에 사진이 있을 때만 담긴 노트의 첨부를 한 번 읽어 붙인다(노트·직접 쓴 글·사업 보고, 잠긴 것·조직 기록은 묻지 않음)', async () => {
  clearEmbeds();
  const doc = {v: 'ed1', doc: {type: 'doc', content: [{type: 'image', attrs: {src: 'drive:p1'}}]}}, reads = [];
  const extra = {note: {}, reading: {note_id: U(12)}, meeting: {}, org_record: {}};
  const {rt} = server(r => ({type: r.type, ref: r.ref, state: 'live', head: '[사진]', more: false, ...(r.full ? {doc} : {}), ...extra[r.type], ...(r.ref === U(15) ? {folder_id: 'locked'} : {})}));
  const base = rt.api;
  let fail = true;
  rt.api = async (path, options) => {
    if (!path.startsWith('/rest/v1/app_notes?')) return base(path, options);
    reads.push(path);
    if (fail) throw new Error('down');
    return path.includes('record_ref=in.') ? [{id: U(23), record_ref: U(13), attachments: [{drive_file_id: 'p1'}]}] : [U(11), U(12)].map(id => ({id, attachments: [{drive_file_id: 'p1'}]}));
  };
  const hidden = n => n.metadata.folder_id === 'locked', full = {full: true};
  const refs = [ref('note', 11, full), ref('reading', 12, full), ref('meeting', 13, full), ref('org_record', 14, full), ref('note', 15, full)];
  let got = await readEmbeds(refs, {rt, hidden});
  assert.equal(got.get(`note.${U(11)}`).photos, undefined); assert.ok(got.get(`note.${U(11)}`).doc); // 첨부를 못 읽어도 글은 그대로
  fail = false; reads.length = 0;
  got = await readEmbeds(refs, {rt, hidden});
  assert.equal(got.get(`note.${U(11)}`).photos.id, U(11));
  assert.equal(got.get(`reading.${U(12)}`).photos.id, U(12));
  assert.equal(got.get(`meeting.${U(13)}`).photos.id, U(23));
  assert.equal(got.get(`note.${U(15)}`).state, 'lock');
  assert.equal(reads.length, 2);
  assert.ok(reads.every(path => path.includes('workspace_id=eq.w') && !path.includes(U(15)) && !path.includes(U(14))));
  await readEmbeds(refs, {rt, hidden});
  assert.equal(reads.length, 2); // 받아 둔 답에 남는다
  await readEmbeds([ref('note', 16)], {rt, hidden});
  assert.equal(reads.length, 2); // 앞 몇 줄은 사진이 없다
});
