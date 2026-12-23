// PHOTO-사람 ③-1~③-4(요청 3652번): 서버 답 거르기·얼굴 자르기·달 묶기·확인 저장 차례. 가짜 이름·번호만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parsePeople, toFace, groupAsks, faceCrop, faceSize, dayWord, byMonth, judgeWord, judgedWord, cleanName, nameTrouble, toPlace, faceTags, nameMatches, splitNames} from '../app/photo-people-model.mjs';
import {readPeople, readAsks, readFaces, judgeFaces, undoJudge, nameGroup, undoName, renamePerson, moveFaces, undoMove, notFaces, mergePeople, unmergePeople, readPhotoFaces, placeFace, undoPlace} from '../app/photo-people-data.js';
import {validTab, TABS, PEOPLE_TAB} from '../app/photos-model.mjs';
const id = n => `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`, BOX = [100, 200, 300, 400];

test('얼굴: 폰 사진 열쇠·상자 모양이 어긋나면 버린다', () => {
  assert.deepEqual(toFace(id(1), 'phone', 'ms:12', BOX), {id: id(1), key: 'ms:12', box: BOX});
  for (const [s, k, b] of [['onedrive', 'ms:1', BOX], ['phone', 'x', BOX], ['phone', 'ms:1', [1, 2, 3]], ['phone', 'ms:1', [300, 0, 100, 10]], ['phone', 'ms:1', [0, 0, 1001, 10]], ['phone', 'ms:1', null]]) assert.equal(toFace(id(1), s, k, b), null);
});
test('목록 답: 사람·묶음·물어볼 수. 모르는 모양은 빼고 대표 얼굴이 없어도 사람은 남는다', () => {
  const v = parsePeople({people: [{id: id(1), name: '가온', photos: 3, asks: 2, cover: {id: id(9), s: 'phone', k: 'ms:9', b: BOX}}, {id: id(2), name: '나래', photos: 0, asks: 1, cover: null}, {id: 'x', name: '나쁨'}, {id: id(3), name: ''}], groups: [{id: id(5), photos: 4, faces: [{id: id(6), s: 'phone', k: 'ms:6', b: BOX}, {id: 'x'}]}], more: 2});
  assert.deepEqual(v.people.map(p => [p.name, p.photos, p.asks, p.cover?.key ?? null]), [['가온', 3, 2, 'ms:9'], ['나래', 0, 1, null]]);
  assert.equal(v.asks, 3); assert.equal(v.groups[0].faces.length, 1); assert.equal(v.more, 2); assert.deepEqual(parsePeople(null), {people: [], groups: [], asks: 0, more: 0});
});
test('확인할 얼굴: 사람 차례로 묶고, 이미 그 사람이 아니라고 한 얼굴은 다시 묻지 않는다', () => {
  const row = (n, who, nots = []) => ({id: id(n), source: 'phone', item_key: `ms:${n}`, box: BOX, taken_day: '2026-10-03', cand_person_id: who, nots: nots.map(person_id => ({person_id}))});
  const g = groupAsks([row(11, id(2)), row(12, id(1)), row(13, id(1), [id(1)]), row(14, id(1), [id(2)]), row(15, id(7))], [{id: id(1), name: '가온'}, {id: id(2), name: '나래'}]);
  assert.deepEqual(g.map(x => [x.person.name, x.faces.map(f => f.key)]), [['가온', ['ms:12', 'ms:14']], ['나래', ['ms:11']]]);
});
test('얼굴 자르기: 얼굴이 칸 가운데, 사진 밖으로 나가지 않고, 사진보다 크게 자르지 않는다', () => {
  for (const [box, w, h] of [[[400, 300, 600, 600], 400, 300], [[0, 0, 100, 200], 400, 300], [[900, 800, 1000, 1000], 300, 400], [[0, 0, 1000, 1000], 400, 300], [[480, 480, 520, 520], 1000, 1000]]) {
    const c = faceCrop(box, w, h), side = w / (c.width / 100);
    assert.ok(Math.abs(h / (c.height / 100) - side) < 0.5, '가로세로 비율 그대로'); assert.ok(side <= Math.min(w, h) + 0.5);
    assert.ok(c.left <= 0 && c.top <= 0 && c.left + c.width >= 99.9 && c.top + c.height >= 99.9, JSON.stringify(c));
  }
  const c = faceCrop([400, 300, 600, 600], 400, 300); assert.ok(Math.abs(c.left + c.width * 0.5 - 50) < 0.1 && Math.abs(c.top + c.height * 0.45 - 50) < 0.1);
  assert.equal(faceCrop(BOX, 0, 0), null); assert.equal(faceSize([0, 0, 100, 120]), 'large'); assert.equal(faceSize([0, 0, 400, 300]), 'small');
});
test('글자와 달 묶기', () => {
  assert.equal(dayWord('2026-10-03'), '10월 3일'); assert.equal(dayWord(''), '날짜 모름');
  assert.deepEqual(byMonth([{day: '2026-10-03'}, {day: '2026-10-01'}, {day: '2026-09-30'}, {day: ''}]).map(m => [m.title, m.items.length]), [['2026년 10월', 2], ['2026년 9월', 1], ['날짜 모름', 1]]);
  assert.deepEqual([judgeWord(5, 0), judgeWord(5, 2), judgeWord(5, 5)], ['모두 맞아요', '3장 맞아요 · 2장 아니에요', '모두 아니에요']);
  assert.deepEqual([judgedWord('가온', 3, 2), judgedWord('가온', 3, 0), judgedWord('가온', 0, 2)], ['가온 사진에 3장을 넣었어요 · 2장은 뺐어요', '가온 사진에 3장을 넣었어요', '2장을 뺐어요']);
});
const rtOf = (answer = []) => { const calls = []; return {calls, context: {read: () => ({workspace: {id: id(77)}})}, api: async (path, o = {}) => { calls.push({path, method: o.method || 'GET', body: o.body}); if (answer instanceof Error) throw answer; return typeof answer === 'function' ? answer(path) : answer; }}; };
test('확인 저장: 아님 짝 → 아닌 얼굴 비우기 → 맞는 얼굴 넣기. 그 사람인지 묻는 중인 줄만 바꾸고, 이름은 보내지 않는다', async () => {
  const rt = rtOf(); await judgeFaces(rt, id(1), [id(11), id(12)], [id(13)]);
  assert.deepEqual(rt.calls.map(c => c.method), ['POST', 'PATCH', 'PATCH']); assert.deepEqual(rt.calls[0].body, [{workspace_id: id(77), face_id: id(13), person_id: id(1)}]);
  assert.deepEqual(rt.calls[1].body, {cand_person_id: null}); assert.deepEqual(rt.calls[2].body, {state: 'me', person_id: id(1), cand_person_id: null});
  for (const c of rt.calls.slice(1)) assert.match(c.path, new RegExp(`workspace_id=eq\\.${id(77)}&state=eq\\.pending&cand_person_id=eq\\.${id(1)}&id=in\\.`));
  const back = rtOf(); await undoJudge(back, id(1), [id(11)], [id(13)]); assert.deepEqual(back.calls.map(c => c.method), ['PATCH', 'PATCH', 'DELETE']);
  const many = rtOf(); await judgeFaces(many, id(1), Array.from({length: 200}, (_, i) => id(i)), []); assert.equal(many.calls.length, 3); assert.ok(many.calls.every(c => c.path.length < 4000), '주소가 너무 길지 않게 나눈다');
});
test('읽기: 얼굴 숫자값·모델 칸을 고르지 않는다, 목록 답이 이상하면 실패로 본다', async () => {
  const rt = rtOf(); await readAsks(rt); await readFaces(rt, {person: id(1)}); await readFaces(rt, {group: id(5)}, 300);
  for (const c of rt.calls) assert.doesNotMatch(c.path, /embedding|model_ver|select=\*/); assert.match(rt.calls[2].path, /state=eq\.cluster&cluster_id=eq\..*offset=300/);
  for (const f of ['photo-people-data.js', 'photo-people.js', 'photo-people-model.mjs']) assert.doesNotMatch(readFileSync(`app/${f}`, 'utf8').replace(/^\s*(\/\/|\*|\/\*\*).*$/gm, ''), /embedding/, f);
  await assert.rejects(readPeople(rtOf({message: 'x'}))); await assert.rejects(readFaces(rtOf(null), {person: id(1)}));
});
test('[사람]은 늘 있는 보기가 아니지만 주소의 tab=people은 알아본다', () => { assert.ok(!TABS.includes(PEOPLE_TAB)); assert.equal(validTab('people'), 'people'); assert.equal(validTab('x'), 'all'); });
test('이름 다듬기·같은 이름은 한 번만 알림', () => {
  assert.equal(cleanName('  가\n온  울 '), '가 온 울'); assert.equal(cleanName(' \t'), ''); assert.equal([...cleanName('가'.repeat(40))].length, 30); assert.equal(cleanName('가'.normalize('NFD')), '가');
  const people = [{id: 'a', name: '가온'}]; assert.match(nameTrouble('', people), /적어/); assert.match(nameTrouble('가온', people), /같은 이름/); assert.equal(nameTrouble('가온', people, {told: '가온'}), ''); assert.equal(nameTrouble('가온', people, {self: 'a'}), ''); assert.equal(nameTrouble('나래', people), '');
});
test('이름 붙이기: 사람 → 얼굴(한 번에) → 빈 묶음. 되돌릴 때는 얼굴을 돌려놓은 다음에만 사람을 지운다. 이름은 주소에 없다', async () => {
  const rt = rtOf(p => (/app_photo_faces.*select=id/.test(p) ? [{id: id(11)}] : [])), got = await nameGroup(rt, id(5), id(1), '가온');
  assert.deepEqual(rt.calls.map(c => [c.method, c.path.split(/[?&]/)[0].split('/').pop()]), [['POST', 'app_photo_people'], ['PATCH', 'app_photo_faces'], ['DELETE', 'app_photo_clusters']]);
  rt.calls.length = 0; await undoName(rt, got); assert.deepEqual(rt.calls.map(c => [c.method, c.path.split(/[?&]/)[0].split('/').pop()]), [['POST', 'app_photo_clusters'], ['PATCH', 'app_photo_faces'], ['DELETE', 'app_photo_people']]);
  await renamePerson(rt, id(1), '가온'); for (const c of rt.calls) assert.doesNotMatch(decodeURIComponent(c.path), /가온/);
});
test('이름 붙이기 실패: 옮겨진 얼굴이 없으면 만든 사람만 지우고, 옮겨졌는지 모르면 지우지 않는다', async () => {
  const calls = [], run = async read => { calls.length = 0; const rt = {context: {read: () => ({workspace: {id: id(77)}})}, api: async (path, o = {}) => { const m = o.method || 'GET'; calls.push(`${m} ${path.split(/[?&]/)[0].split('/').pop()}`); if (m === 'PATCH') throw new Error('x'); if (m === 'GET') return read(); return []; }}; await assert.rejects(nameGroup(rt, id(5), id(1), '가온')); };
  await run(() => []); assert.equal(calls.at(-1), 'DELETE app_photo_people');
  await run(() => { throw new Error('x'); }); assert.ok(!calls.includes('DELETE app_photo_people'));
  await run(() => [{id: id(11)}]); assert.ok(!calls.includes('DELETE app_photo_people'), '얼굴이 딸린 사람은 돌려놓기가 실패하면 지우지 않는다');
});
const steps = calls => calls.map(c => `${c.method} ${c.path.split(/[?&]/)[0].split('/').pop()}`);
test('옮기기: 그 사람에게 있던 얼굴만 me로, 되돌리면 폰이 넣은 것(auto)과 내가 정한 것(me)을 가려 돌린다', async () => {
  const rt = rtOf(), list = [{id: id(11), state: 'auto'}, {id: id(12), state: 'me'}], got = await moveFaces(rt, id(1), id(2), list);
  assert.deepEqual(steps(rt.calls), ['PATCH app_photo_faces', 'DELETE app_photo_face_nots']); assert.deepEqual(rt.calls[0].body, {state: 'me', person_id: id(2)}); assert.match(rt.calls[0].path, new RegExp(`person_id=eq\\.${id(1)}&`));
  rt.calls.length = 0; await undoMove(rt, got); assert.deepEqual(rt.calls.map(c => [c.body.state, /in\.\((.*)\)/.exec(c.path.split('&id=')[1])[1]]), [['auto', id(11)], ['me', id(12)]]);
});
test('새 사람으로 옮긴 것을 되돌릴 때 사람은 맨 나중에 지운다. 이 사람 아님은 짝을 먼저 적는다', async () => {
  const rt = rtOf(), got = await moveFaces(rt, id(1), id(2), [{id: id(11), state: 'auto'}], '다온'); assert.deepEqual(steps(rt.calls), ['POST app_photo_people', 'PATCH app_photo_faces']); for (const c of rt.calls) assert.doesNotMatch(decodeURIComponent(c.path), /다온/);
  rt.calls.length = 0; await undoMove(rt, got); assert.deepEqual(steps(rt.calls), ['PATCH app_photo_faces', 'PATCH app_photo_faces', 'DELETE app_photo_people']);
  rt.calls.length = 0; await notFaces(rt, id(1), [{id: id(11), state: 'auto'}]); assert.deepEqual(steps(rt.calls), ['POST app_photo_face_nots', 'PATCH app_photo_faces']);
});
test('합치기는 서버 함수 하나, 고른 대표 얼굴은 되돌릴 때 다시 적는다', async () => {
  const rt = rtOf(p => (/cover_face_id/.test(p) ? [{cover_face_id: id(11)}] : {x: 1})), got = await mergePeople(rt, id(1), id(2)); assert.deepEqual(rt.calls.at(-1).body, {p_from: id(1), p_to: id(2)});
  rt.calls.length = 0; await unmergePeople(rt, got); assert.deepEqual(steps(rt.calls), ['POST app_photo_people_unmerge', 'PATCH app_photo_people']); assert.deepEqual(rt.calls[0].body, {p_undo: {x: 1}}); assert.deepEqual(rt.calls[1].body, {cover_face_id: id(11)});
});
test('크게 보기 얼굴 이름표: 왼쪽부터, 묻는 중은 ○○?, 아니라고 했으면 이름 없음', () => {
  const row = (n, x, o) => ({id: id(n), source: 'phone', item_key: 'ms:1', box: [x, 0, x + 50, 50], state: 'pending', person_id: null, cluster_id: null, cand_person_id: null, nots: [], ...o}), people = [{id: id(1), name: '가온'}, {id: id(2), name: '나래'}];
  const list = [row(11, 600, {state: 'auto', person_id: id(1)}), row(12, 100, {cand_person_id: id(2)}), row(13, 300, {cand_person_id: id(2), nots: [{person_id: id(2)}]}), row(14, 800, {state: 'me', person_id: id(9)})].map(toPlace);
  assert.deepEqual(faceTags(list, people).map(t => [t.name, t.kind]), [['나래?', 'ask'], ['이름 없음', 'none'], ['가온', 'person'], ['이름 없음', 'none']]); assert.equal(toPlace({}), null);
});
test('사진 몇 장의 얼굴은 요청 하나로, 얼굴 없는 사진도 빈 목록. 숫자값은 고르지 않는다', async () => {
  const rt = rtOf([{id: id(11), source: 'phone', item_key: 'ms:1', box: BOX, state: 'auto', person_id: id(1), nots: []}]), got = await readPhotoFaces(rt, ['ms:1', 'ms:2']);
  assert.equal(rt.calls.length, 1); assert.match(decodeURIComponent(rt.calls[0].path), /item_key=in\.\("ms:1","ms:2"\)/); assert.doesNotMatch(rt.calls[0].path, /embedding|select=\*/); assert.deepEqual([...got].map(([k, l]) => [k, l.length]), [['ms:1', 1], ['ms:2', 0]]);
});
test('얼굴 하나 옮기기: 있던 자리 그대로일 때만 바꾸고, 되돌리면 그 자리(묶음·묻는 사람)로', async () => {
  const face = toPlace({id: id(11), source: 'phone', item_key: 'ms:1', box: BOX, state: 'cluster', person_id: null, cluster_id: id(5), cand_person_id: null}), rt = rtOf(p => (/select=id/.test(p) ? [{id: id(11)}] : [])), got = await placeFace(rt, face, id(1));
  assert.match(rt.calls[0].path, new RegExp(`state=eq\\.cluster&person_id=is\\.null&cluster_id=eq\\.${id(5)}&cand_person_id=is\\.null`)); rt.calls.length = 0; await undoPlace(rt, got); assert.deepEqual(rt.calls[0].body, {state: 'cluster', person_id: null, cluster_id: id(5), cand_person_id: null});
  const none = rtOf([]); await assert.rejects(placeFace(none, face, id(1)), '그사이 폰이 옮겼으면 실패로 본다');
});
test('친 글에서 이름 가르기: 앞부분·초성·치는 중 글자, 이름이 같은 둘, 띄어 쓴 이름. 이름 글자는 답에 남지 않는다', () => {
  const P = [{id: 'a', name: '가온'}, {id: 'b', name: '나래'}, {id: 'c', name: '나래'}, {id: 'd', name: '큰 하늘'}];
  for (const w of ['가', '가온', '가오', '가ㅇ', 'ㄱ', 'ㄱㅇ', ' 가온 ']) assert.ok(nameMatches('가온', w), w); for (const w of ['온', '가온이', '다', 'ㅇ', '', '가ㄴ']) assert.ok(!nameMatches('가온', w), w);
  assert.deepEqual(splitNames('가온 바다', P), {groups: [['a']], words: ['바다'], ids: ['a']}); assert.deepEqual(splitNames('나래 가온', P), {groups: [['b', 'c'], ['a']], words: [], ids: ['b', 'c', 'a']});
  assert.deepEqual(splitNames('큰 하늘 여행', P), {groups: [['d']], words: ['여행'], ids: ['d']}); assert.deepEqual(splitNames('큰하늘', P).groups, [['d']]); assert.equal(splitNames('바다 여행', P), null); assert.equal(splitNames('', P), null); assert.equal(splitNames('가온', []), null);
});
