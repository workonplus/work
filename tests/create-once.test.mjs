// 앱 점검 04: 새로 만들기는 한 번만(app/create-once.mjs) — 답이 끊긴 저장을 다시 눌러도 줄이 하나, 거절된 저장은 다시 눌러 하나, 성공 뒤 다음 글은 다른 id, 409 뒤 읽히지 않으면 저장으로 보지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createOnce, dropOnce, UNKNOWN_TEXT} from '../app/create-once.mjs';
import {createNote, createNoteDoc} from '../app/basket-data.js';
import {saveOrganizationUpdate, saveProjectProgress} from '../app/quick-save.js';

const err = (status, code = 'request_failed') => Object.assign(new Error(`합성 ${status || code}`), {status, code});
// 가짜 서버(표 하나): id가 이미 있으면 409. cut = 받아 넣고 답만 끊음(시간 초과), refuse = 넣지 않고 거절, blind = 읽기에 안 보임(권한 없음), readFail = 읽기 실패.
function server() {
  const s = {rows: [], ids: [], cut: 0, refuse: 0, blind: false, readFail: 0, posts: 0};
  s.post = async (id, body = {}) => {
    s.posts++; s.ids.push(id);
    if (s.refuse) { s.refuse--; throw err(400); }
    if (s.rows.some(r => r.id === id)) throw err(409);
    const row = {id, ...structuredClone(body)}; s.rows.push(row);
    if (s.cut) { s.cut--; throw err(0, 'timeout'); }
    return row;
  };
  s.read = async id => { if (s.readFail) { s.readFail--; throw err(0, 'network_error'); } return s.blind ? null : s.rows.find(r => r.id === id) || null; };
  s.rt = {context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w'}})}, api: async (path, o = {}) => {
    const q = new URL(path, 'https://x.invalid').searchParams, id = (q.get('id') || '').replace(/^eq\./, '');
    if ((o.method || 'GET') === 'GET') { const row = await s.read(id); return row ? [structuredClone(row)] : []; }
    const row = await s.post(o.body.id, o.body); return [structuredClone(row)];
  }};
  return s;
}
const once = (s, key, body) => createOnce(key, body, {post: id => s.post(id, body), read: s.read});

test('받아 넣고 답만 끊김 → 실패(모름)로 알림 → 다시 저장 → 줄은 하나', async () => {
  const s = server(); s.cut = 1;
  await assert.rejects(once(s, 'k1', {text: '글'}), e => e.unknown === true && e.message === UNKNOWN_TEXT);
  const row = await once(s, 'k1', {text: '글'});
  assert.equal(s.rows.length, 1); assert.equal(row.id, s.rows[0].id); assert.equal(s.ids[0], s.ids[1]);
});
test('정말 들어가지 않은 경우(서버 거절)는 다시 저장으로 하나가 생긴다', async () => {
  const s = server(); s.refuse = 1;
  await assert.rejects(once(s, 'k2', {text: '글'}), e => e.status === 400 && !e.unknown);
  await once(s, 'k2', {text: '글'}); assert.equal(s.rows.length, 1);
});
test('저장 성공 뒤 이어서 쓴 다음 글은 다른 id(같은 내용이어도)', async () => {
  const s = server(); await once(s, 'k3', {text: '글'}); await once(s, 'k3', {text: '글'}); await once(s, 'k3', {text: '다음 글'});
  assert.equal(s.rows.length, 3); assert.equal(new Set(s.ids).size, 3);
});
test('409 뒤 다시 읽기가 안 되면 저장된 것으로 보지 않는다. 읽기 자체가 실패하면 모름으로 두고 같은 id로 다시 간다', async () => {
  const s = server(); s.cut = 1; await assert.rejects(once(s, 'k4', {text: '글'}));
  s.readFail = 1; await assert.rejects(once(s, 'k4', {text: '글'}), e => e.unknown === true);
  assert.equal(await once(s, 'k4', {text: '글'}).then(r => r.id), s.ids[0]); assert.equal(s.rows.length, 1);
  const b = server(); b.cut = 1; b.blind = true; await assert.rejects(once(b, 'k5', {text: '글'}));
  await assert.rejects(once(b, 'k5', {text: '글'}), e => e.status === 409 && !e.unknown);
  b.blind = false; await once(b, 'k5', {text: '글'}); assert.equal(new Set(b.ids).size, 2); // 그 뒤는 새 id
});
test('답이 끊긴 뒤 글을 고쳐 다시 저장하면 새 글이 저장된다(앞 글을 저장됨으로 잘못 보지 않는다). 버리면 새 id', async () => {
  const s = server(); s.cut = 1; await assert.rejects(once(s, 'k6', {text: '앞 글'}));
  const row = await once(s, 'k6', {text: '고친 글'}); assert.equal(row.text, '고친 글'); assert.notEqual(s.ids[0], s.ids[1]);
  s.cut = 1; await assert.rejects(once(s, 'k6', {text: '또'})); dropOnce('k6'); await once(s, 'k6', {text: '또'}); assert.notEqual(s.ids[2], s.ids[3]);
});
test('오류 모양이 달라도 같다: 브라우저가 끊은 요청(TypeError)은 모름, httpStatus 409도 이미 있음으로 읽는다', async () => {
  const s = server(); let n = 0;
  const post = async id => { n++; if (n === 1) { await s.post(id, {text: '글'}); throw new TypeError('Failed to fetch'); } try { return await s.post(id, {text: '글'}); } catch (e) { throw Object.assign(new Error('duplicate key'), {httpStatus: e.status}); } };
  await assert.rejects(createOnce('k8', {text: '글'}, {post, read: s.read}), e => e.unknown === true && e.message === UNKNOWN_TEXT);
  assert.equal((await createOnce('k8', {text: '글'}, {post, read: s.read})).id, s.ids[0]); assert.equal(s.rows.length, 1);
  await assert.rejects(createOnce('k9', {text: '글'}, {post: async () => { throw new Error('로그인이 필요합니다.'); }, read: s.read}), e => !e.unknown); // 보내지 않은 실패는 그대로
});
test('같은 내용을 한꺼번에 여러 개 만들면 저마다 새 줄이다', async () => {
  const s = server(); await Promise.all([once(s, 'k7', {text: '같은 글'}), once(s, 'k7', {text: '같은 글'})]); assert.equal(s.rows.length, 2);
});
// 종류마다: 잊지 말기 새 글 · 조직 기록 직접 쓰기 · 사업 기록(사업 보고는 tests/app-e2e/create-once.spec.mjs).
const KINDS = [
  ['잊지 말기 새 글', (s, text) => createNote({raw_text: text}, s.rt)],
  ['노트', (s, text) => createNoteDoc({title: '합성 노트', raw_text: text}, s.rt)],
  ['하위 노트', (s, text) => createNoteDoc({title: '합성 하위 노트', raw_text: text, parent_note_id: '00000000-0000-4000-8000-000000000001'}, s.rt)],
  ['조직 기록 직접 쓰기', (s, text) => saveOrganizationUpdate({organization_id: 'o', raw_text: text, created_by: 'u', source_kind: 'user'}, s.rt)],
  ['사업 기록', (s, text) => saveProjectProgress({project_id: 'p', raw_text: text, created_by: 'u'}, s.rt)],
];
for (const [name, save] of KINDS) test(`${name}: 답만 끊긴 저장을 다시 눌러도 하나, 거절된 저장은 다시 눌러 하나, 다음 글은 다른 id`, async () => {
  const s = server(); s.cut = 1;
  await assert.rejects(save(s, '합성 글'), e => e.unknown === true);
  await save(s, '합성 글'); assert.equal(s.rows.length, 1); assert.equal(s.ids[0], s.ids[1]); assert.match(s.ids[0], /^[0-9a-f-]{36}$/);
  s.refuse = 1; await assert.rejects(save(s, '둘째 글')); await save(s, '둘째 글'); assert.equal(s.rows.length, 2);
  await save(s, '둘째 글'); assert.equal(s.rows.length, 3); assert.equal(new Set(s.rows.map(r => r.id)).size, 3);
});
