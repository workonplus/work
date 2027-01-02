// S73-129 PHOTO-찾는말 ③: 찾는 말 칩 규칙(photo-words-model.mjs)·서버 찾기 물음(photo-find-query.mjs). 가짜 낱말·가짜 열쇠만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {tidyWord, splitWords, wordTarget, chipsOf, planAdd, planRemove, planRestore, planEdit, chipName, ME_MAX, nearbyOf, suggestWords, alikeTargets, mergeTargets, ALIKE_MAX, withCopyWords} from '../app/photo-words-model.mjs';
import {findWords, findQueries, mergeFound, keysBySource, foundText, FIND_LIMIT} from '../app/photo-find-query.mjs';

const row = (id, word, origin = 'me', extra = {}) => ({id, word, origin, hidden_at: null, created_at: `2026-11-30T00:00:0${id.slice(-1)}Z`, ...extra});

test('낱말 다듬기·나누기: 빈칸·쉼표로 여럿, 겹침 하나, 30자 넘으면 빠짐', () => {
  assert.equal(tidyWord('  가짜\t말 '), '가짜 말');
  assert.equal(tidyWord('가'.repeat(31)), '');
  assert.deepEqual(splitWords('가짜1, 가짜2  가짜1,,가짜3'), ['가짜1', '가짜2', '가짜3']);
  assert.deepEqual(splitWords('가'.repeat(31) + ' 가짜'), ['가짜']);
});

test('사진 → (출처, 열쇠): 앨범·별표와 같은 쌍, 모르는 출처는 없음', () => {
  assert.deepEqual(wordTarget({source: 'phone', key: 'ms:12', day: '2026-11-30'}), {source: 'phone', key: 'ms:12', day: '2026-11-30'});
  assert.deepEqual(wordTarget({source: 'gdrive', key: 'gd:AB', day: ''}), {source: 'gdrive', key: 'gd:AB', day: null});
  assert.equal(wordTarget({source: 'kept', key: 'x'}), null);
  assert.equal(wordTarget({source: 'onedrive', key: ''}), null);
});

test('보이는 칩: 숨긴 자동 말 빠짐, 자동 먼저 그 뒤 내 말', () => {
  const rows = [row('w3', '가짜C'), row('w1', '가짜A', 'auto'), row('w2', '가짜B', 'auto', {hidden_at: '2026-11-30T01:00:00Z'})];
  assert.deepEqual(chipsOf(rows).map(r => r.word), ['가짜A', '가짜C']);
  assert.equal(chipName(rows[1]), '자동 찾는 말 가짜A');
  assert.equal(chipName(rows[0]), '찾는 말 가짜C');
});

test('더하기: 보이는 같은 말은 그대로, 숨긴 자동 말은 내 말로 되살림, 아니면 새 줄', () => {
  const rows = [row('w1', '가짜A', 'auto'), row('w2', '가짜B', 'auto', {hidden_at: 'x'})];
  assert.deepEqual(planAdd(rows, '가짜a'), {op: 'none', why: 'have'});
  assert.deepEqual(planAdd(rows, '가짜B'), {op: 'revive', id: 'w2', word: '가짜B'});
  assert.deepEqual(planAdd(rows, ' 가짜C '), {op: 'insert', word: '가짜C'});
  assert.deepEqual(planAdd(rows, '   '), {op: 'none', why: 'empty'});
  const full = Array.from({length: ME_MAX}, (_, i) => row(`m${i}`, `가짜${i}`));
  assert.deepEqual(planAdd(full, '가짜새'), {op: 'none', why: 'full'});
});

test('삭제: 자동 말은 숨김(다시 안 붙게 줄은 남김), 내 말은 줄 삭제, 되돌리기는 반대', () => {
  const auto = row('w1', '가짜A', 'auto'), me = row('w2', '가짜B');
  assert.deepEqual(planRemove(auto), {op: 'hide', id: 'w1'});
  assert.deepEqual(planRemove(me), {op: 'delete', id: 'w2'});
  assert.deepEqual(planRestore(auto, planRemove(auto)), {op: 'unhide', id: 'w1'});
  assert.deepEqual(planRestore(me, planRemove(me)), {op: 'insert', word: '가짜B'});
});

test('수정: 자동 말 = 숨김 + 새 내 말, 내 말 = 낱말 바꾸기, 이미 있는 말이면 이 줄 지우고 있는 말 살림', () => {
  const rows = [row('w1', '가짜A', 'auto'), row('w2', '가짜B'), row('w3', '가짜C', 'auto', {hidden_at: 'x'})];
  assert.deepEqual(planEdit(rows, rows[0], '가짜D'), [{op: 'hide', id: 'w1'}, {op: 'insert', word: '가짜D'}, {op: 'learn', from: '가짜A', to: '가짜D'}]);
  assert.deepEqual(planEdit(rows, rows[1], '가짜E'), [{op: 'rename', id: 'w2', word: '가짜E'}]);
  assert.deepEqual(planEdit(rows, rows[1], '가짜C'), [{op: 'delete', id: 'w2'}, {op: 'revive', id: 'w3', word: '가짜C'}]);
  assert.deepEqual(planEdit(rows, rows[1], '가짜A'), [{op: 'delete', id: 'w2'}]); // 이미 보이는 말
  assert.deepEqual(planEdit(rows, rows[1], '가짜B'), []);
  assert.deepEqual(planEdit(rows, rows[1], '  '), []);
});

test('서버 찾기 물음: 친 글 하나 + 비슷한 말마다 하나, 기간은 모두에, 낱말 10개·30자까지', () => {
  assert.deepEqual(findWords('가짜1  가짜2 가짜1'), ['가짜1', '가짜2']);
  assert.equal(findWords(Array.from({length: 12}, (_, i) => `가짜${i}`).join(' ')).length, 10);
  assert.equal([...findWords('가'.repeat(40))[0]].length, 30);
  const qs = findQueries('가짜1', {also: ['가짜2', '가짜1', ''], period: {from: '2026-12-01', to: '2026-01-01'}});
  assert.deepEqual(qs, [
    {p_from: '2026-01-01', p_to: '2026-12-01', p_limit: FIND_LIMIT, p_words: ['가짜1']},
    {p_from: '2026-01-01', p_to: '2026-12-01', p_limit: FIND_LIMIT, p_words: ['가짜2']},
  ]);
  assert.deepEqual(findQueries('   '), []);
  assert.deepEqual(findQueries('가짜', {period: {from: 'nope'}})[0], {p_from: null, p_to: null, p_limit: FIND_LIMIT, p_words: ['가짜']});
});

test('답 합치기: 같은 사진 한 번, 최신순, 모르는 출처 빠짐, 상한·more', () => {
  const m = mergeFound([
    {items: [{s: 'phone', k: 'ms:1', d: '2026-01-01', w: 'word'}, {s: 'onedrive', k: 'O1', d: '2026-03-01', w: 'album'}], more: false},
    {items: [{s: 'phone', k: 'ms:1', d: '2026-01-01', w: 'word'}, {s: 'x', k: 'y'}, {s: 'gdrive', k: 'gd:A', d: null}], more: true},
    null,
  ]);
  assert.deepEqual(m.list.map(x => `${x.source}:${x.key}:${x.why}`), ['onedrive:O1:album', 'phone:ms:1:word', 'gdrive:gd:A:word']);
  assert.equal(m.more, true);
  assert.deepEqual(keysBySource(m.list), {phone: ['1'], onedrive: ['O1'], gdrive: ['gd:A']});
  assert.equal(mergeFound([{items: [{s: 'phone', k: 'ms:1'}, {s: 'phone', k: 'ms:2'}]}], {limit: 1}).more, true);
  assert.equal(foundText(3), '찾은 사진 3장');
  assert.equal(foundText(5012), '찾은 사진 5,012장');
  assert.equal(foundText(5012, {about: true}), '찾은 사진 약 5,012장');
  assert.equal(foundText(2000, {more: true, about: true}), '찾은 사진 2,000장 넘게');
});

test('PHO3 ② 자동 말 고치기 = 짝 기록(learn) 함께 · 이미 있는 말로 고쳐도 짝은 기록 · 글자 크기만 바꾸면 짝 없음 · 내 말 고치기는 짝 없음', () => {
  const rows = [row('w1', 'Fake', 'auto'), row('w2', '가짜B')];
  assert.deepEqual(planEdit(rows, rows[0], '가짜B'), [{op: 'hide', id: 'w1'}, {op: 'learn', from: 'Fake', to: '가짜B'}]);
  assert.deepEqual(planEdit(rows, rows[0], 'fake'), [{op: 'hide', id: 'w1'}, {op: 'insert', word: 'fake'}]);
  assert.equal(planEdit(rows, rows[1], '가짜C').some(op => op.op === 'learn'), false);
});

test('PHO3 ③ 가까운 사진: 같은 날·30분 안·둘 다 위치 있으면 200m 안, 어림 시각·자기 자신·모르는 출처 제외, 가까운 순', () => {
  const p = (id, at, extra = {}) => ({id, key: id, source: 'onedrive', day: at.slice(0, 10), taken_at: at, ...extra});
  const me = p('A', '2026-10-30T03:00:00.000Z', {lat: 37.5, lon: 127});
  const list = [me, p('B', '2026-10-30T03:20:00.000Z'), p('C', '2026-10-30T03:31:00.000Z'), p('D', '2026-10-30T02:50:00.000Z', {lat: 37.5005, lon: 127}),
    p('E', '2026-10-30T03:05:00.000Z', {lat: 37.6, lon: 127}), p('F', '2026-10-30T03:01:00.000Z', {approx: true}), p('G', '2026-10-30T03:02:00.000Z', {source: 'upload'})];
  assert.deepEqual(nearbyOf(me, list).map(x => x.id), ['D', 'B']);
  assert.deepEqual(nearbyOf({...me, approx: true}, list), []);
  // 날이 바뀌면(자정 너머) 같은 날이 아니다.
  const late = p('X', '2026-10-30T23:50:00.000Z'), next = p('Y', '2026-10-31T00:05:00.000Z');
  assert.deepEqual(nearbyOf(late, [late, next]), []);
});

test('PHO3 ③ 추천 말: 가까운 사진의 내 말만(자동·숨김 빼고), 이 사진에 있는 말·숨긴 말·거절한 말 빼고, 많이 붙은 순 5개', () => {
  const r = (key, word, origin = 'me', extra = {}) => ({source: 'onedrive', item_key: key, word, origin, hidden_at: null, ...extra});
  const own = [r('A', '가짜산책'), r('A', '가짜개', 'auto', {hidden_at: 'x'})];
  const near = [r('B', '가짜바다'), r('C', '가짜바다'), r('B', '가짜노을'), r('B', '가짜자동', 'auto'), r('C', '가짜숨김', 'me', {hidden_at: 'x'}),
    r('B', '가짜산책'), r('C', '가짜개'), r('B', '가짜거절'), r('D', '가짜1'), r('D', '가짜2'), r('D', '가짜3'), r('D', '가짜4')];
  assert.deepEqual(suggestWords(own, near, ['가짜거절']), ['가짜바다', '가짜노을', '가짜1', '가짜2', '가짜3']);
  assert.deepEqual(suggestWords(own, [], []), []);
});

test('PHO5 ⑤ 닮은 사진 열쇠: 이 사진이 어느 쪽에 있든 다른 쪽만, 같은 사진은 높은 점수 한 번, 점수 순 최대 10장, 모양 틀린 줄은 버림', () => {
  const me = {source: 'phone', key: 'ms:1'};
  const rows = [
    {source: 'phone', item_key: 'ms:1', other_source: 'phone', other_key: 'ms:2', score: 0.9},
    {source: 'phone', item_key: 'ms:3', other_source: 'phone', other_key: 'ms:1', score: 0.95},
    {source: 'phone', item_key: 'ms:2', other_source: 'phone', other_key: 'ms:1', score: 0.97},
    {source: 'phone', item_key: 'ms:1', other_source: 'phone', other_key: 'ms:1', score: 1},
    {source: 'phone', item_key: 'ms:8', other_source: 'phone', other_key: 'ms:9', score: 0.99},
    {source: 'phone', item_key: 'ms:1', other_source: 'upload', other_key: 'x', score: 0.99},
    {source: 'phone', item_key: 'ms:1', other_source: 'phone', other_key: 'ms:4', score: null},
    null,
  ];
  assert.deepEqual(alikeTargets(rows, me), [{source: 'phone', key: 'ms:2'}, {source: 'phone', key: 'ms:3'}]);
  assert.deepEqual(alikeTargets(rows, {source: 'phone', key: 'ms:5'}), []);
  assert.deepEqual(alikeTargets(rows, {source: 'nope', key: 'ms:1'}), []);
  assert.deepEqual(alikeTargets(null, me), []);
  const many = Array.from({length: 15}, (_, i) => ({source: 'phone', item_key: 'ms:1', other_source: 'phone', other_key: `ms:${100 + i}`, score: 0.86 + i / 100}));
  const top = alikeTargets(many, me);
  assert.equal(top.length, ALIKE_MAX);
  assert.equal(top[0].key, 'ms:114');
  // 가까운 사진 먼저, 같은 사진 한 번.
  const near = [{id: 'a', source: 'phone', key: 'ms:2'}, {id: 'b', source: 'phone', key: 'ms:7'}];
  assert.deepEqual(mergeTargets(near, alikeTargets(rows, me)).map(t => t.key), ['ms:2', 'ms:7', 'ms:3']);
  assert.deepEqual(mergeTargets([], null, [{source: 'x', key: 'y'}]), []);
});

test('요청 5626 쓰지 않는 자동 말(shown=false): 칩에 없고, 다시 넣으면 그 줄이 내 말이 되고, 사본의 내 말·추천을 막지 않는다', () => {
  const off = {id: 'o', source: 'phone', item_key: 'ms:1', word: '가짜안경', origin: 'auto', shown: false, hidden_at: null};
  const on = {id: 'n', source: 'phone', item_key: 'ms:1', word: '가짜꽃', origin: 'auto', shown: true, hidden_at: null};
  assert.deepEqual(chipsOf([off, on]).map(r => r.word), ['가짜꽃']);
  assert.deepEqual(chipsOf([{...off, origin: 'me'}]).map(r => r.word), ['가짜안경']);
  assert.deepEqual(planAdd([off], '가짜안경'), {op: 'revive', id: 'o', word: '가짜안경'});
  const copy = {id: 'c', source: 'onedrive', item_key: 'A', word: '가짜안경', origin: 'me', hidden_at: null};
  assert.deepEqual(chipsOf(withCopyWords([off], [copy])).map(r => r.id), ['c']);
  assert.deepEqual(chipsOf(withCopyWords([copy], [off])).map(r => r.id), ['c']);
  assert.equal(planAdd(withCopyWords([off], [copy]), '가짜안경').why, 'have');
  assert.deepEqual(suggestWords([off], [copy]), ['가짜안경']);
  assert.deepEqual(suggestWords([{...off, hidden_at: 'x'}], [copy]), [], '사람이 지운 말은 그대로 추천하지 않는다');
});
