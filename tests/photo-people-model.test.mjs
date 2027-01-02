// PHOTO-사람 ③-1~③-4(요청 3652번): 서버 답 거르기·얼굴 자르기·달 묶기·확인 저장 차례. 가짜 이름·번호만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parsePeople, toFace, groupAsks, faceCrop, faceSize, dayWord, byMonth, judgeWord, judgedWord, cleanName, nameTrouble, toPlace, faceTags, nameMatches, splitNames, onPhoneKey, scanWord} from '../app/photo-people-model.mjs';
import {readPeople, readAsks, readFaces, judgeFaces, undoJudge, nameGroup, undoName, renamePerson, tidyAsks, moveFaces, undoMove, notFaces, mergePeople, unmergePeople, readPhotoFaces, placeFace, undoPlace} from '../app/photo-people-data.js';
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
  assert.deepEqual(rt.calls.map(c => c.method), ['POST', 'PATCH', 'DELETE', 'PATCH']); assert.deepEqual(rt.calls[0].body, [{workspace_id: id(77), face_id: id(13), person_id: id(1)}]);
  assert.deepEqual(rt.calls[1].body, {cand_person_id: null}); assert.deepEqual(rt.calls[3].body, {state: 'me', person_id: id(1), cand_person_id: null}); assert.match(rt.calls[2].path, new RegExp(`app_photo_face_nots.*person_id=eq\\.${id(1)}&face_id=in\\.\\(${id(11)},${id(12)}\\)`), '맞는 얼굴의 옛 아님만 지운다');
  for (const c of rt.calls.filter(c => c.method === 'PATCH')) assert.match(c.path, new RegExp(`workspace_id=eq\\.${id(77)}&state=eq\\.pending&cand_person_id=eq\\.${id(1)}&id=in\\.`));
  const back = rtOf(); await undoJudge(back, id(1), [id(11)], [id(13)]); assert.deepEqual(back.calls.map(c => c.method), ['PATCH', 'PATCH', 'DELETE']);
  const many = rtOf(); await judgeFaces(many, id(1), Array.from({length: 200}, (_, i) => id(i)), []); assert.equal(many.calls.length, 6); assert.ok(many.calls.every(c => c.path.length < 4000), '주소가 너무 길지 않게 나눈다');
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
// 얼굴·사람 줄을 들고 있는 작은 서버: 답은 1,000줄에서 자른다(실제 서버와 같음). fail(호출)이 참이면 그 요청은 실패.
function mini({faces = [], nots = [], people = [], fail = () => false} = {}) {
  const db = {faces, nots, people, clusters: [id(5)], calls: []};
  db.rt = {context: {read: () => ({workspace: {id: id(77)}})}, api: async (path, o = {}) => {
    const u = new URL('http://x' + path), table = u.pathname.split('/').pop(), m = o.method || 'GET', q = u.searchParams; db.calls.push(`${m} ${table}`); if (fail(m, table, db)) throw new Error('x');
    const key = {app_photo_faces: 'faces', app_photo_people: 'people', app_photo_face_nots: 'nots', app_photo_clusters: 'clusters'}[table];
    const ok = r => [...q].every(([k, v]) => { if (['select', 'order', 'limit', 'offset', 'on_conflict', 'workspace_id'].includes(k)) return true; const x = r[k] ?? null; if (v === 'is.null') return x === null; if (v === 'not.is.null') return x !== null; if (v.startsWith('eq.')) return x === v.slice(3); if (v.startsWith('gt.')) return x > v.slice(3); return v.slice(4, -1).split(',').includes(x); });
    if (key === 'clusters') return [];
    if (m === 'POST') { for (const x of [o.body].flat()) if (key !== 'nots' || !db.nots.some(n => n.face_id === x.face_id && n.person_id === x.person_id)) db[key].push({...x}); return null; }
    const hit = db[key].filter(ok);
    if (m === 'PATCH') hit.forEach(r => Object.assign(r, o.body)); else if (m === 'DELETE') db[key] = db[key].filter(r => !hit.includes(r));
    if (m === 'DELETE' && key === 'people') db.faces = db.faces.filter(f => !hit.some(p => p.id === f.person_id)); // 사람 줄을 지우면 그 사람 얼굴도
    return (m === 'GET' ? [...hit].sort((a, b) => (a.id < b.id ? -1 : 1)) : hit).slice(0, Math.min(1000, Number(q.get('limit') || 1000))).map(r => ({...r}));
  }};
  return db;
}
const group = n => Array.from({length: n}, (_, i) => ({id: id(1000 + i), state: 'cluster', cluster_id: id(5), person_id: null, cand_person_id: null}));
const asking = n => Array.from({length: n}, (_, i) => ({id: id(1000 + i), state: 'pending', cluster_id: null, person_id: null, cand_person_id: id(1)}));
test('이름 붙이기 차례: 번호 읽기 → 사람 → 얼굴(한 번에) → 빈 묶음. 이름은 주소에 없다', async () => {
  const rt = rtOf(p => (/app_photo_faces.*select=id/.test(p) ? [{id: id(11)}] : [])); await nameGroup(rt, id(5), id(1), '가온');
  assert.deepEqual(rt.calls.map(c => `${c.method} ${c.path.split(/[?&]/)[0].split('/').pop()}`), ['GET app_photo_faces', 'POST app_photo_people', 'PATCH app_photo_faces', 'DELETE app_photo_clusters']);
  await renamePerson(rt, id(1), '가온'); for (const c of rt.calls) assert.doesNotMatch(decodeURIComponent(c.path), /가온/);
});
test('1,000개 넘는 묶음: 답이 잘려도 되돌리면 모두 묶음으로 돌아온다(있는 사람·새 사람)', async () => {
  for (const name of ['', '가온']) {
    const db = mini({faces: [...group(2300), {id: id(9), state: 'auto', person_id: id(1), cluster_id: null, cand_person_id: null}].slice(0, name ? 2300 : 2301), people: name ? [] : [{id: id(1)}]}), before = JSON.stringify([db.faces, db.people]);
    const got = await nameGroup(db.rt, id(5), id(1), name); assert.equal(got.moved.length, 2300); assert.equal(db.faces.filter(f => f.cluster_id).length, 0);
    await undoName(db.rt, got); assert.equal(JSON.stringify([db.faces, db.people]), before);
  }
});
test('새 사람 되돌리기: 그사이 더해진 얼굴이 있으면 그 얼굴도 사람도 남는다(이름 붙이기·옮기기)', async () => {
  const late = {id: id(8), state: 'auto', person_id: id(1), cluster_id: null, cand_person_id: null};
  let db = mini({faces: group(3)}), got = await nameGroup(db.rt, id(5), id(1), '가온'); db.faces.push({...late}); await undoName(db.rt, got); assert.equal(db.faces.length, 4); assert.equal(db.faces.filter(f => f.cluster_id === id(5)).length, 3); assert.equal(db.people.length, 1);
  db = mini({faces: [{...late, id: id(7), person_id: id(2)}], people: [{id: id(2)}]}); got = await moveFaces(db.rt, id(2), id(1), [{id: id(7), state: 'auto'}], '가온'); db.faces.push({...late}); await undoMove(db.rt, got); assert.deepEqual(db.faces.map(f => [f.id, f.person_id]), [[id(7), id(2)], [id(8), id(1)]]); assert.equal(db.people.length, 2);
});
test('이름 붙이기 실패: 만든 사람은 거두고 얼굴은 하나도 잃지 않는다. 얼굴이 남았는지 모르면 사람을 지우지 않는다', async () => {
  let db = mini({faces: group(3), fail: (m, t) => m === 'PATCH' && t === 'app_photo_faces'}); await assert.rejects(nameGroup(db.rt, id(5), id(1), '가온')); assert.equal(db.faces.filter(f => f.cluster_id === id(5)).length, 3); assert.equal(db.people.length, 0, '옮겨진 얼굴이 없으면 빈 사람을 남기지 않는다');
  db = mini({faces: group(3)}); const real = db.rt.api; let done = 0; db.rt.api = async (p, o) => { const m = o?.method, face = p.includes('app_photo_faces'); if (m === 'PATCH' && face && done++) throw new Error('x'); const r = await real(p, o); if (m === 'PATCH' && face) throw new Error('답이 끊김'); return r; }; await assert.rejects(nameGroup(db.rt, id(5), id(1), '가온')); assert.equal(db.faces.length, 3, '옮겨진 얼굴이 딸린 사람은 지우지 않는다'); assert.equal(db.people.length, 1);
  let n = 0; db = mini({faces: group(3), fail: (m, t) => m === 'PATCH' && t === 'app_photo_faces' && n++ === 0}); await assert.rejects(nameGroup(db.rt, id(5), id(1), '가온')); assert.equal(db.people.length, 0); assert.equal(db.faces.length, 3);
  db = mini(); await assert.rejects(nameGroup(db.rt, id(5), id(1), '가온')); assert.equal(db.people.length, 0, '묶음이 이미 없으면 사람도 만들지 않는다');
});
test('확인이 끊긴 뒤 거꾸로 바꿔 저장해도 맞는 얼굴에 아님이 남지 않는다(80개 넘는 묶음)', async () => {
  const all = asking(200).map(f => f.id), no = all.slice(0, 100), yes = all.slice(100);
  let patches = 0; const db = mini({faces: asking(200), people: [{id: id(1)}], fail: (m, t) => m === 'PATCH' && t === 'app_photo_faces' && ++patches === 2}); // 아닌 얼굴 비우기의 둘째 묶음에서 끊김
  await assert.rejects(judgeFaces(db.rt, id(1), yes, no)); assert.equal(db.nots.length, 100); const left = db.faces.filter(f => f.cand_person_id === id(1)).map(f => f.id); assert.equal(left.length, 120);
  await judgeFaces(db.rt, id(1), left, []); // 화면이 아직 묻는 얼굴로 모두 '맞아요'
  assert.equal(db.faces.filter(f => f.state === 'me').length, 120); for (const f of db.faces) assert.equal(db.nots.some(x => x.face_id === f.id), f.state !== 'me', '넣은 얼굴에는 아님이 없고, 뺀 얼굴에는 있다');
});
test('끊긴 확인 뒷정리: 아님이 적힌 채 아직 묻는 얼굴만 자리 없는 얼굴로', async () => {
  const db = mini({faces: asking(3)}); await tidyAsks(db.rt, db.faces.map((f, i) => ({...f, nots: i === 0 ? [{person_id: id(1)}] : i === 1 ? [{person_id: id(2)}] : []}))); assert.deepEqual(db.faces.map(f => f.cand_person_id), [null, id(1), id(1)]);
  db.calls.length = 0; await tidyAsks(db.rt, [{id: id(1), cand_person_id: id(1), nots: []}]); assert.deepEqual(db.calls, []);
});
test('얼굴 한 쪽: 못 쓰는 줄도 읽은 수에 센다', async () => {
  const got = await readFaces(rtOf(Array.from({length: 300}, (_, i) => ({id: id(i), source: 'gdrive', item_key: 'x', box: BOX}))), {person: id(1)}); assert.deepEqual([got.faces.length, got.more, got.read], [0, true, 300]);
});
const steps = calls => calls.map(c => `${c.method} ${c.path.split(/[?&]/)[0].split('/').pop()}`);
test('옮기기: 그 사람에게 있던 얼굴만 me로, 되돌리면 폰이 넣은 것(auto)과 내가 정한 것(me)을 가려 돌린다', async () => {
  const rt = rtOf(), list = [{id: id(11), state: 'auto'}, {id: id(12), state: 'me'}], got = await moveFaces(rt, id(1), id(2), list);
  assert.deepEqual(steps(rt.calls), ['PATCH app_photo_faces', 'DELETE app_photo_face_nots']); assert.deepEqual(rt.calls[0].body, {state: 'me', person_id: id(2)}); assert.match(rt.calls[0].path, new RegExp(`person_id=eq\\.${id(1)}&`));
  rt.calls.length = 0; await undoMove(rt, got); assert.deepEqual(rt.calls.map(c => [c.body.state, /in\.\((.*)\)/.exec(c.path.split('&id=')[1])[1]]), [['auto', id(11)], ['me', id(12)]]);
});
test('새 사람으로 옮긴 것을 되돌릴 때 사람은 비었는지 본 뒤 맨 나중에 지운다. 이 사람 아님은 짝을 먼저 적는다', async () => {
  const rt = rtOf(), got = await moveFaces(rt, id(1), id(2), [{id: id(11), state: 'auto'}], '다온'); assert.deepEqual(steps(rt.calls), ['POST app_photo_people', 'PATCH app_photo_faces']); for (const c of rt.calls) assert.doesNotMatch(decodeURIComponent(c.path), /다온/);
  rt.calls.length = 0; await undoMove(rt, got); assert.deepEqual(steps(rt.calls), ['PATCH app_photo_faces', 'GET app_photo_faces', 'DELETE app_photo_people']);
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

test('원드라이브 사진(요청 5404번): 얼굴은 출처에 맞는 열쇠일 때만, 두 출처의 열쇠는 섞이지 않는다', async () => {
  assert.deepEqual(toFace(id(1), 'onedrive', 'AB!s1.x_-', BOX), {id: id(1), key: 'AB!s1.x_-', box: BOX});
  for (const [s, k] of [['onedrive', 'ms:1'], ['onedrive', 'A B'], ['phone', 'AB!s1'], ['gdrive', 'AB1'], ['toString', 'AB1'], [null, 'ms:1']]) assert.equal(toFace(id(1), s, k, BOX), null, `${s} ${k}`);
  assert.deepEqual([onPhoneKey('ms:1'), onPhoneKey('AB!s1'), onPhoneKey(null)], [true, false, false]);
  let asked = ''; const row = {id: id(11), source: 'onedrive', item_key: 'AB!s1', box: BOX, state: 'auto', person_id: id(1), nots: []};
  const got = await readPhotoFaces(rtOf(p => { asked = p; return [row]; }), ['ms:1', 'AB!s1']); assert.match(asked, /source=in\.\(phone,onedrive\)/); assert.doesNotMatch(asked, /embedding/);
  assert.deepEqual([got.get('ms:1').length, got.get('AB!s1')[0].person], [0, id(1)]);
});
test('훑은 장수 한 줄: 남았을 때와 상한에 닿았을 때만', async () => {
  const {scanState} = await import('../app/phone-photos.js');
  assert.equal(scanWord(scanState('{"done":12400,"total":34000}')), '사진 12,400 / 34,000장 봄');
  for (const t of ['none', '', '{"done":5,"total":5}', '{"done":9,"total":5}', '{"done":0,"total":0}', '{"done":-1,"total":5}', '{"done":"1","total":5}']) assert.equal(scanWord(scanState(t)), '', t);
});

// ---- 지운 사진·옮긴 사진(이슈 5625번) ----
test('없는 사진 확인: 온전히 읽었을 때만 알리고, 이름은 보내지 않고, 30분에 한 번', async () => {
  const {createGoneCheck, onPhone, photoSig, CHECK_MS} = await import('../app/photo-people-gone.js');
  const item = id => ({phoneId: String(id), name: `IMG_${id}.JPG`, size_bytes: 10 + id, video: false}), on = new Set(['1', '3', '999']);
  const make = ({access = 'full', lostSure = false, page = [{phoneId: '5', video: true}, item(999)]} = {}) => ({asks: [], state: () => ({access}), page: async () => ({items: page}), async byIds(ids) { this.asks.push(ids.length); return ids.filter(id => on.has(id) && !(lostSure && id === '999')).map(id => item(Number(id))); }});
  const many = Array.from({length: 900}, (_, i) => String(i + 1)), ph = make();
  assert.deepEqual([...(await onPhone(ph, many)).keys()].filter(k => k !== '999'), ['1', '3']); assert.deepEqual(ph.asks, [401, 401, 101]);
  for (const bad of [make({access: 'partial'}), make({access: 'none'}), make({lostSure: true}), make({page: []})]) assert.equal(await onPhone(bad, many), null);
  const run = async phone => {
    const sent = []; let t = 1, v = {live: [1, 2], gone: [3, 4], bare: [1, 2]};
    const rt = {context: {read: () => ({workspace: {id: 'w1'}})}, api: async (url, o) => { if (url.endsWith('_phone')) return v; sent.push(o.body); return {gone: 1, back: 1, moved: 0}; }};
    const c = createGoneCheck({rt, phone, now: () => t}), changed = await c.check(); await c.idle(); const first = sent.length;
    assert.equal(await c.check(), false); assert.equal(sent.length, first); t += CHECK_MS; await c.check(); assert.ok(sent.length > first); return {sent, changed};
  };
  const ok = await run(make()); assert.equal(ok.changed, true); assert.deepEqual([ok.sent[0].p_away, ok.sent[0].p_back], [['ms:2'], ['ms:3']]);
  assert.deepEqual(ok.sent[1].p_sigs, {'ms:1': await photoSig('w1', {name: 'img_1.jpg', size_bytes: 11})}); assert.doesNotMatch(JSON.stringify(ok.sent), /img_/i);
  const cut = await run(make({access: 'partial'})); assert.deepEqual([cut.sent[0].p_away, cut.sent[0].p_back, cut.sent[0].p_sigs], [null, null, null]);
  assert.notEqual(await photoSig('w1', item(1)), await photoSig('w2', item(1))); assert.equal(await photoSig('w1', {name: 'a.jpg', size_bytes: null}), '');
});
test('얼굴 읽기는 서버가 표시를 알 때만 없는 사진을 거른다(옛 서버에서도 읽힌다)', async () => {
  const {readPeople, readFaces, readAsks} = await import('../app/photo-people-data.js'); const urls = []; let marks;
  const rt = {context: {read: () => ({workspace: {id: 'w1'}})}, api: async url => { urls.push(url); return url.includes('_list') ? {people: [], groups: [], ...(marks ? {marks} : {})} : []; }};
  await readPeople(rt); await readFaces(rt, {person: 'p'}); await readAsks(rt); assert.ok(urls.every(u => !u.includes('gone_at')));
  marks = true; urls.length = 0; await readPeople(rt); await readFaces(rt, {person: 'p'}); await readAsks(rt); assert.equal(urls.filter(u => u.includes('&gone_at=is.null')).length, 2);
});
