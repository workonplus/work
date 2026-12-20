// 요청 4488(CC130): 화면 여는 속도 — ① 글이 100개를 넘으면 다음 쪽들을 함께 묻는다(순서·실패 처리는 그대로) ② 식물·옷장 첫 읽기(노트 폴더)를 앱 시작이 같은 주소로 미리 보낸다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readFolderNotes, readBasket, readNoteList} from '../app/basket-data.js';
import {readNoteFolders} from '../app/note-folders-data.js';
import {viewFirstReadPaths} from '../app/view-first-reads.mjs';

const WS = '11111111-2222-4333-8444-555555555555', FOLDER = '99999999-2222-4333-8444-555555555555';
const context = {read: () => ({user: {id: 'u'}, workspace: {id: WS}})};
const tick = () => new Promise(r => setTimeout(r, 5));
// 가짜 서버: 글 total개. 같은 때 응답을 기다리는 수의 최댓값과 물은 차례 수(round)를 잰다. 뒤 쪽일수록 먼저 답해 순서가 뒤바뀌기 쉽게 한다.
function server(total, {failAt = -1} = {}) {
  const seen = {notes: [], links: 0, now: 0, most: 0};
  const api = async path => {
    const u = new URL(path, 'https://x.invalid'), offset = Number(u.searchParams.get('offset')), limit = Number(u.searchParams.get('limit'));
    seen.now += 1; seen.most = Math.max(seen.most, seen.now);
    await tick(); if (offset % 200 === 0) await tick();
    seen.now -= 1;
    if (u.pathname.endsWith('/app_record_links')) {
      seen.links += 1;
      return offset ? [] : u.searchParams.get('note_id').slice(4, -1).split(',').slice(0, 1).map(id => ({id: 'l-' + id, note_id: id}));
    }
    seen.notes.push(offset);
    if (offset === failAt) throw Object.assign(new Error('x'), {status: 500});
    return Array.from({length: Math.max(0, Math.min(limit, total - offset))}, (_, i) => ({id: 'n' + (offset + i)}));
  };
  return {rt: {context, api}, seen};
}

test('a short list is still one request', async () => {
  const s = server(99);
  assert.equal((await readFolderNotes([FOLDER], {}, s.rt)).length, 99);
  assert.deepEqual(s.seen.notes, [0]);
});

test('long lists ask the next pages together and keep the order', async () => {
  for (const total of [100, 113, 300, 301, 768, 1100]) {
    const s = server(total), rows = await readFolderNotes([FOLDER], {}, s.rt);
    assert.deepEqual(rows.map(r => r.id), Array.from({length: total}, (_, i) => 'n' + i), String(total));
    assert.equal(new Set(s.seen.notes).size, s.seen.notes.length, 'no page twice');
    assert.ok(s.seen.most >= 2 && s.seen.most <= 8, `${total}: ${s.seen.most} at once`);
  }
});

test('one failed page fails the whole read, never a partial list', async () => {
  await assert.rejects(readFolderNotes([FOLDER], {}, server(768, {failAt: 400}).rt));
});

// SPEEDNAV: 글 한 쪽이 오는 대로 그 연결을 묻는다(글 다 받기를 기다리지 않음). 순서는 글 차례 그대로.
test('links are asked as each page of notes arrives, in note order', async () => {
  const s = server(768), got = await readBasket(s.rt);
  assert.equal(got.notes.length, 768);
  assert.deepEqual(got.links.map(l => l.note_id), Array.from({length: 8}, (_, i) => 'n' + i * 100));
  assert.equal(s.seen.links, 8); assert.ok(s.seen.most <= 16);
});

test('the early read is exactly the first address the folder read asks for', async () => {
  const asked = [];
  await readNoteFolders({context, api: async path => { asked.push(path); return []; }});
  for (const view of ['plants', 'wardrobe']) assert.deepEqual(viewFirstReadPaths('?view=' + view, WS), asked);
  // NFT1(요청 4855번): 노트로 시작하면 폴더 목록과 글 없는 노트 줄 두 쪽 — readNoteList가 처음 묻는 주소 그대로.
  const listed = []; await readNoteList({context, api: async path => { listed.push(path); return []; }});
  assert.equal(listed.length, 2); assert.deepEqual(viewFirstReadPaths('?view=basket&pane=note', WS), [...asked, ...listed]);
  for (const s of ['?view=basket', '', '?view=home', '?view=diary', '?view=photos', '?view=habits']) assert.deepEqual(viewFirstReadPaths(s, WS), [], s);
  for (const id of ['', null, undefined, 'x&select=*']) assert.deepEqual(viewFirstReadPaths('?view=plants', id), []);
});

test('the loader sends early reads only after membership and only when the whole app is not locked', async () => {
  const src = await readFile(new URL('../app/loader-v2.js', import.meta.url), 'utf8');
  const at = src.indexOf("import('./view-first-reads.mjs')"), end = src.indexOf('window.KPTURuntime.prefetch?.(path)', at), block = src.slice(at, end);
  assert.ok(at > 0 && end > at);
  assert.match(block, /__KPTU_BOOT_MEMBERSHIP_PROMISE__/);
  assert.ok(block.indexOf('await lock.ready()') > 0 && block.indexOf('if(lock.appLocked())return;') > block.indexOf('await lock.ready()'));
});
