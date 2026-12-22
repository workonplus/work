import {dropPhoto, putPhotoBack} from '../app/note-timeline-pieces.mjs';
// 식물 기록 조각(app/note-timeline-pieces.mjs, 요청 4187): 글만·사진만·글+사진·영상만·글+영상, 차례, 옛 기록, 묶기, 옛 칸(memo·photo_files) 함께 채우기, 합치기.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanPieces, piecesOf, packPieces, legacyPieces, pieceBlocks, gridCols, movePiece, splitPieces, prefixPieces, hasVideo} from '../app/note-timeline-pieces.mjs';
import {entryBody, mergeInput, placeEntry, entryLine, timelineTemplate} from '../app/note-timeline-model.mjs';
import {listNoteTimeline, addNoteTimeline, timelinePieces} from '../app/note-timeline-data.js';

const T = text => ({t: 'text', text}), P = (id, memo) => ({t: 'photo', id, ...(memo ? {memo} : {})}), V = (id, ms, memo) => ({t: 'video', id, ...(ms ? {ms} : {}), ...(memo ? {memo} : {})});
const today = '2026-10-06', def = timelineTemplate('plant'), ctx = {today, def, photoIds: ['a', 'b', 'c'], videoIds: ['v', 'w']}, body = pieces => entryBody({day: today, pieces}, ctx);

test('다섯 조합이 모두 저장되고, 옛 칸도 함께 찬다', () => {
  assert.deepEqual(body([T('글')]), {day: today, marks: [], nums: {}, memo: '글', photo_files: [], pieces: null});
  assert.deepEqual(body([P('a'), P('b')]), {day: today, marks: [], nums: {}, memo: null, photo_files: ['a', 'b'], pieces: null});
  assert.deepEqual(body([T('글'), P('a')]).pieces, [T('글'), P('a')]);
  assert.deepEqual(body([V('v', 4200)]), {day: today, marks: [], nums: {}, memo: null, photo_files: [], pieces: [V('v', 4200)]});
  const mix = [V('v'), T('뒤 글'), P('b', '새순'), P('a')], out = body(mix);
  assert.deepEqual([out.memo, out.photo_files, out.pieces], ['뒤 글\n새순', ['b', 'a'], mix]);
  assert.throws(() => body([]), /하나는 넣어/); assert.throws(() => body([T('  ')]), /하나는 넣어/);
  assert.throws(() => body([V('남의영상1'.replace(/\W/g, 'x'))]), /붙은 영상만/); assert.throws(() => body([P('z')]), /붙은 사진만/);
  assert.throws(() => body([T('가'.repeat(600)), P('a', '나'.repeat(500))]), /모두 합쳐 1,000자/);
});

test('옛 기록은 그대로 읽힌다: 사진들 + 마지막 사진의 설명, 사진 없으면 글, 빈 기록은 조각 없음', () => {
  assert.deepEqual(piecesOf({memo: '새 잎', photo_files: ['a', 'b']}), [P('a'), P('b', '새 잎')]);
  assert.deepEqual(piecesOf({memo: '글', photo_files: []}), [T('글')]); assert.deepEqual(piecesOf({memo: null, photo_files: []}), []);
  assert.deepEqual(packPieces(legacyPieces('새 잎', ['a', 'b'])), {memo: '새 잎', photo_files: ['a', 'b'], pieces: null});
});

test('조각을 모르는 곳이 글·사진만 고친 줄은 옛 칸이 맞고 영상은 남는다', () => {
  const row = {...packPieces([T('앞'), V('v'), P('a', '설명'), P('b')])};
  assert.deepEqual(piecesOf(row), row.pieces);
  assert.deepEqual(piecesOf({...row, photo_files: ['b', 'c']}), [V('v'), P('b'), P('c', '앞\n설명')]);
  assert.deepEqual(piecesOf({...row, memo: '고친 글'}), [V('v'), P('a'), P('b', '고친 글')]);
  assert.deepEqual(piecesOf({...row, memo: null, photo_files: []}), [V('v')]);
  assert.deepEqual(cleanPieces([1, null, {t: 'x'}, P('bad id'), P('a'), P('a'), {t: 'video', id: 'v', ms: -1, extra: 1}]), [P('a'), V('v')]);
});

test('보일 덩어리: 설명 없는 사진은 이어 묶고 설명에서 끊으며, 영상은 하나씩. 칸 수 1·2·3·2·3', () => {
  const list = [P('a'), P('b', '묶음 설명'), P('c'), T('글'), P('d'), V('v'), V('w')];
  assert.deepEqual(pieceBlocks(list).map(b => [b.t, b.items.length, b.at]), [['photo', 2, 0], ['photo', 1, 2], ['text', 1, 3], ['photo', 1, 4], ['video', 1, 5], ['video', 1, 6]]);
  assert.deepEqual([1, 2, 3, 4, 5].map(gridCols), [1, 2, 3, 2, 3]);
});

test('차례 바꾸기: 설명도 사진과 함께, 끝을 넘지 않음', () => {
  const list = [T('글'), P('a', '설명'), V('v')];
  assert.deepEqual(movePiece(list, 1, 0), [P('a', '설명'), T('글'), V('v')]); assert.deepEqual(movePiece(list, 0, 9), [P('a', '설명'), V('v'), T('글')]); assert.deepEqual(movePiece(list, 7, 0), list);
});

test('찍은 날이 다르면 사진·영상만 설명과 함께 그 날로, 글은 날짜 칸의 날에', () => {
  const out = splitPieces([T('글'), P('a', '가'), V('v'), P('b')], [{day: '2026-08-02', photos: ['v', 'a']}]);
  assert.deepEqual(out, {stay: [T('글'), P('b')], days: [{day: '2026-08-02', pieces: [P('a', '가'), V('v')]}]});
});

test('합치기·같은 날 더하기: 조각 차례와 영상이 남고, 이미 든 사진·영상은 빠진다', () => {
  const row = (day, pieces, extra = {}) => ({id: day, day, marks: [], nums: {}, created_at: day, ...packPieces(pieces), ...extra}), keep = row(today, [T('오늘'), V('v')]);
  const sum = mergeInput(keep, [row('2026-09-01', [V('w'), P('a', '잎')], {marks: ['water']})], def);
  assert.deepEqual(sum.pieces, [T('오늘'), V('v'), V('w'), P('a', '2026. 9. 1. (화) 물 · 잎')]); assert.equal(entryBody(sum, ctx).memo, sum.memo);
  const add = pieces => placeEntry([keep], {day: today, marks: [], nums: {}, ...packPieces(pieces)}, def);
  assert.deepEqual(add([V('w'), P('a')]).body.pieces, [T('오늘'), V('v'), V('w'), P('a')]); assert.equal(add([V('v')]), null);
  assert.deepEqual(add([V('v', 0, '새 설명')]).body.pieces, [T('오늘'), V('v'), T('새 설명')]);
  assert.equal(add([T('글만')]).row, null);
  assert.equal(hasVideo(keep), true); assert.equal(entryLine(row(today, [V('v')]), def), '영상 1개');
  assert.deepEqual(prefixPieces([P('a')], '머리', ' '), [P('a', '머리')]); assert.deepEqual(prefixPieces([], '머리', ' '), [T('머리')]);
});

test('서버에 조각 칸이 없으면 옛 칸만으로 읽고 쓴다', async () => {
  const calls = [], rt = {api: async (url, opts = {}) => { calls.push([url, opts.body]); if (/pieces/.test(url)) throw Object.assign(new Error('column app_note_timeline.pieces does not exist'), {status: 400, code: 'http_400'}); return [{id: '1', memo: '옛'}]; }};
  assert.equal(timelinePieces(), true);
  assert.deepEqual(await listNoteTimeline('n', rt), [{id: '1', memo: '옛'}]); assert.equal(timelinePieces(), false);
  await addNoteTimeline('n', body([T('글'), P('a')]), rt);
  assert.deepEqual(calls.at(-1)[1], {note_id: 'n', day: today, marks: [], nums: {}, memo: '글', photo_files: ['a']}); assert.equal(calls.filter(c => /pieces/.test(c[0])).length, 1);
});

// 요청 4942: 사진 한 장 빼기·되돌리기
const ph = (id, memo) => ({t: 'photo', id, ...(memo ? {memo} : {})});
test('사진 한 장 빼기: 나머지 순서 유지, 설명은 앞 사진이나 글로 남는다', () => {
  assert.deepEqual(dropPhoto([ph('a'), ph('b'), ph('c', '설명')], 'b'), [ph('a'), ph('c', '설명')]);
  assert.deepEqual(dropPhoto([ph('a'), ph('b', '설명')], 'b'), [ph('a', '설명')]);
  assert.deepEqual(dropPhoto([ph('a', '가'), ph('b', '나')], 'b'), [ph('a', '가'), {t: 'text', text: '나'}]);
  assert.equal(dropPhoto([ph('a')], 'x'), null);
});
test('되돌리기: 그대로면 원래대로, 그사이 바뀌었으면 그 사진만 다시 넣는다', () => {
  const before = [ph('a'), ph('b', '설명')], after = dropPhoto(before, 'b');
  assert.equal(putPhotoBack(after, before, after, 'b'), before);
  assert.deepEqual(putPhotoBack([...after, ph('z')], before, after, 'b'), [ph('a'), ph('b', '설명'), ph('z')]);
});
