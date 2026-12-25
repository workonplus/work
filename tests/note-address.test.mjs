// 요청 5177: 글 하나의 주소(?view=basket&note=<id>)가 노트인지 잊지 말기 글인지 정하기 — 읽기는 한 번(종류만·내 작업공간), 못 읽으면 '없음'이라 하지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {askNoteAddress, noteSearch, placeNoteAddress, noteAddressState, NOTE_ADDRESS_TEXT} from '../app/note-address.js';
import {noteAddressId, noteKindPath, viewFirstReadPaths} from '../app/view-first-reads.mjs';
import {noteLinkHref} from '../app/note-link-model.mjs';

const WS = '11111111-2222-4333-8444-555555555555', ID = '99999999-2222-4333-8444-55555555aaaa';
const context = {read: () => ({user: {id: 'u'}, workspace: {id: WS}})};
const server = ({row = null, trash = [], failKind = false, failTrash = false, hang = false} = {}) => {
  const asked = [];
  return {asked, context, api: async path => {
    asked.push(path);
    if (hang) return new Promise(() => {});
    if (path.startsWith('/rest/v1/rpc/app_trash_list')) { if (failTrash) throw Object.assign(new Error('x'), {status: 500}); return trash; }
    if (failKind) throw Object.assign(new Error('x'), {status: 500});
    return row ? [row] : [];
  }};
};

test('주소 알아보기: 봇·노트 연결 주소만, 이미 노트 쪽 주소이거나 다른 화면이면 아니다', () => {
  assert.equal(noteAddressId(new URL(noteLinkHref(ID, 'https://workonplus.com/work/app/')).search), ID);
  assert.equal(noteAddressId(`?view=basket&note=${ID.toUpperCase()}`), ID);
  for (const s of ['', '?view=basket', `?view=home&note=${ID}`, '?view=basket&note=n1', `?view=basket&pane=note&doc=${ID}`]) assert.equal(noteAddressId(s), '', s);
});

test('읽기는 종류만, 내 작업공간 줄만 — 미리 보내는 주소와 같다', async () => {
  const rt = server({row: {id: ID, kind: 'note'}});
  assert.equal(await askNoteAddress(ID, rt), 'note');
  assert.deepEqual(rt.asked, [noteKindPath(WS, ID)]);
  assert.deepEqual(viewFirstReadPaths(`?view=basket&note=${ID}`, WS), rt.asked);
  const q = new URL(rt.asked[0], 'https://x.invalid').searchParams;
  assert.deepEqual([q.get('workspace_id'), q.get('id'), q.get('select')], ['eq.' + WS, 'eq.' + ID, 'id,kind']);
});

test('업데이트·휴지통·없음을 가르고, 못 읽었으면 failed', async () => {
  assert.equal(await askNoteAddress(ID, server({row: {id: ID, kind: 'basket'}})), 'update');
  assert.equal(await askNoteAddress(ID, server()), 'missing');
  assert.equal(await askNoteAddress(ID, server({trash: [{kind: 'note', id: ID, note_kind: 'note', title: '가상'}]})), 'trashNote');
  assert.equal(await askNoteAddress(ID, server({trash: [{kind: 'note', id: ID, note_kind: 'basket', preview: '가상'}]})), 'trash');
  assert.equal(await askNoteAddress(ID, server({failKind: true})), 'failed');
  assert.equal(await askNoteAddress(ID, server({failTrash: true})), 'failed');
  assert.equal(await askNoteAddress(ID, server({hang: true}), 20), 'failed');
  const slow = server(), began = Date.now(); // 종류 읽기도 휴지통 읽기도 느리면: 합쳐 정한 시간까지만
  const api = slow.api; slow.api = path => path.startsWith('/rest/v1/rpc/') ? new Promise(() => {}) : new Promise(done => setTimeout(() => done(api(path)), 200));
  assert.equal(await askNoteAddress(ID, slow, 300), 'failed'); assert.ok(Date.now() - began < 480, String(Date.now() - began));
  assert.equal(await askNoteAddress(ID, {context: {read: () => null}, api: async () => []}), 'failed');
  assert.doesNotMatch(NOTE_ADDRESS_TEXT.failed, /없/);
});

test('노트면 노트 쪽 주소로 고쳐 쓰고(다른 칸은 그대로), 그 밖에는 주소를 두고 답만 남긴다', async () => {
  assert.equal(noteSearch(`?view=basket&note=${ID}&keep=1`, ID, 'note'), `?view=basket&keep=1&pane=note&doc=${ID}`);
  assert.equal(noteSearch(`?view=basket&note=${ID}`, ID, 'trashNote'), '?view=basket&pane=note&folder=note-trash');
  for (const state of ['update', 'trash', 'missing', 'failed']) assert.equal(noteSearch(`?view=basket&note=${ID}`, ID, state), null);
  const urls = [], win = rt => ({location: {search: `?view=basket&note=${ID}`, pathname: '/work/app/', hash: '#a'}, history: {state: null, replaceState: (_, __, url) => urls.push(url)}, KPTURuntime: rt});
  assert.equal(await placeNoteAddress(win(server({row: {id: ID, kind: 'note'}}))), true);
  assert.deepEqual(urls, [`/work/app/?view=basket&pane=note&doc=${ID}#a`]);
  assert.equal(await placeNoteAddress(win(server())), false);
  assert.equal(urls.length, 1); assert.equal(noteAddressState(ID), 'missing'); assert.equal(noteAddressState('other'), null);
});

test('앱 시작은 앱 잠금이 풀린 뒤, 첫 화면을 고르기 전에 정한다', () => {
  const loader = readFileSync(new URL('../app/loader-v2.js', import.meta.url), 'utf8');
  const gate = loader.indexOf('featureLock.startGate('), place = loader.indexOf('placeNoteAddress()'), first = loader.indexOf('viewLoader.prepare(requested);\n');
  assert.ok(gate > 0 && gate < place && place < first);
});
