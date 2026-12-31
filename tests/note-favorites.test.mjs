import test from 'node:test';
import assert from 'node:assert/strict';

// NOTE-즐겨찾기(요청 5544번): 저장은 기존 metadata.favorite_at 하나. metadata를 통째로 쓰는 다른 길이 별을 지우지 않는지(guard)까지 본다.
import {setNotePinned, setNoteFolderRef, setNoteOrder, setNoteAlarm, saveNoteDoc, saveImportedNote, moveToBasket} from '../app/basket-data.js';
import {recordNoteTask} from '../app/basket-note-tasks.js';
import {saveWardrobeNote} from '../app/life-wardrobe-save.js';
import {setNoteFavorite, createNoteHome} from '../app/note-favorites.js';
import {favoriteNotes, favoriteRows, noteFavoriteAt, recentRows, FAVORITE, RECENT} from '../app/note-tree.mjs';

const AT = '2026-10-20T01:02:03.000Z', ID = '00000000-0000-4000-8000-000000000001';
function server(metadata) {
  const row = {id:ID, kind:'note', title:'가짜', raw_text:'본문', updated_at:'2026-10-10T00:00:00.123456Z', attachments:[], metadata}, patches = [];
  const rt = {context:{read:() => ({workspace:{id:'w'}})}, api:async (path, options = {}) => {
    if (!options.method) return [structuredClone(row)];
    patches.push({path, body:options.body}); Object.assign(row, options.body); return [structuredClone(row)];
  }};
  return {rt, row, patches};
}

test('넣기·해제: metadata만 쓰고 다른 칸·수정한 날은 그대로, 같은 값이면 쓰지 않는다', async () => {
  const s = server({pinned_at:AT, folder_id:'f', folder:'가'});
  await setNoteFavorite({id:ID}, AT, s.rt);
  assert.deepEqual(s.row.metadata, {pinned_at:AT, folder_id:'f', folder:'가', favorite_at:AT});
  assert.deepEqual(Object.keys(s.patches[0].body), ['metadata']);
  assert.match(s.patches[0].path, /metadata->>favorite_at=is\.null/);
  assert.match(s.patches[0].path, /metadata->>pinned_at=eq\./);
  await setNoteFavorite({id:ID}, AT, s.rt); assert.equal(s.patches.length, 1);
  await setNoteFavorite({id:ID}, null, s.rt);
  assert.deepEqual(s.row.metadata, {pinned_at:AT, folder_id:'f', folder:'가'});
  assert.match(s.patches[1].path, /metadata->>favorite_at=eq\.2026-10-20/);
});

const WRITES = {
  '고정':rt => setNotePinned({id:ID}, true, rt),
  '폴더 옮기기':rt => setNoteFolderRef({id:ID}, {id:'g', name:'나'}, rt),
  '순서':rt => setNoteOrder({id:ID}, 5, rt),
  '알림':rt => setNoteAlarm({id:ID}, AT, rt),
  '마크다운 칸과 함께 저장':rt => saveNoteDoc(ID, {title:'가짜', raw_text:'본문', markdown:true}, rt),
  '주소로 가져온 글':rt => saveImportedNote(ID, {title:'가짜', raw_text:'글', doc:{v:'ed1', doc:{type:'doc', content:[]}}, source:{url:'https://example.com'}}, rt),
  '할 일 기록':rt => recordNoteTask(ID, {task_id:'t1', task_list_id:'l1', title:'할 일', created_at:AT}, {rt}),
  '옷장 저장':rt => saveWardrobeNote(ID, () => ({wardrobe:{row:'top'}}), rt),
  '잊지 말기로 돌리기':rt => moveToBasket({id:ID, raw_text:'본문', metadata:{folder:'가'}}, rt),
};
for (const [name, write] of Object.entries(WRITES)) test(`${name}: 즐겨찾기를 지우지 않고, 그사이 바뀐 즐겨찾기를 덮지 않는다`, async () => {
  const s = server({favorite_at:AT, folder:'가'});
  await write(s.rt);
  assert.equal(s.patches.length, 1);
  assert.equal(s.row.metadata.favorite_at, AT);
  assert.match(s.patches[0].path, /metadata->>favorite_at=eq\.2026-10-20T01%3A02%3A03\.000Z/);
  assert.match(s.patches[0].path, /metadata->>pinned_at=is\.null/);
});

const note = (id, favorite_at, extra = {}) => ({id, updated_at:'2026-10-01T00:00:00Z', metadata:{...(favorite_at ? {favorite_at} : {}), ...extra}});
test('목록: 새로 넣은 것이 위, 이상한 값은 아님, 줄 모양은 최근과 같다', () => {
  const list = [note('a', '2026-10-01T00:00:00Z'), note('b'), note('c', '2026-10-03T00:00:00Z', {pinned_at:AT}), note('d', '어제')];
  assert.deepEqual(favoriteNotes(list).map(n => n.id), ['c', 'a']);
  assert.equal(noteFavoriteAt({metadata:[]}), null); assert.equal(noteFavoriteAt(null), null);
  const folders = [{id:'f', name:'가', parent_id:null}], folderOf = n => n.id === 'a' ? 'f' : null;
  const row = favoriteRows({folders, notes:list, folderOf})[1];
  assert.deepEqual(row, recentRows({folders, notes:[list[0]], folderOf})[0]);
  assert.equal(row.path, '가');
});

test('첫 화면: 있으면 즐겨찾기·없으면 최근, 한 번 정하면 그대로, 새로 열 때 다시 정한다', () => {
  let notes = [note('a', AT)], folders = true, loaded = false;
  const home = createNoteHome({notes:() => notes, hasFolders:() => folders, loaded:() => loaded});
  assert.equal(home.now(), null); loaded = true; // 읽기 전에는 정하지 않는다
  assert.equal(home.now(), FAVORITE); assert.equal(home.place(), null);
  notes = [note('a')]; assert.equal(home.now(), FAVORITE); // 마지막 하나를 해제해도 보던 칸
  home.enter(null, false); assert.equal(home.now(), FAVORITE); // 뒤로가기
  home.enter(null, true); assert.equal(home.now(), RECENT); // 탭 새로 열기
  notes = [note('a', AT)]; assert.equal(home.now(), RECENT);
  home.pick(FAVORITE); assert.equal(home.place(), FAVORITE);
  home.pick(RECENT); assert.equal(home.place(), null);
  folders = false; assert.equal(home.now(), null); assert.deepEqual(home.tabs(), [FAVORITE]);
  home.enter(null, true); assert.equal(home.now(), FAVORITE);
  notes = []; assert.equal(home.now(), null); assert.deepEqual(home.tabs(), []);
});
