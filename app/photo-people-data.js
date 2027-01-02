// PHOTO-사람 ③-1(요청 3652번): 사람·묶음·얼굴 서버 읽기·쓰기. 주인만(RLS)·쓰기는 서버 허용 photo_people까지 서버가 막는다. 기기 저장 없음.
// 얼굴 숫자값(embedding)은 고르는 칸에 넣지 않는다(시험 photo-people-model이 지킴). 이름은 주소·요청에 넣지 않고 사람 번호만 보낸다.
import {parsePeople, toFace, toPlace} from './photo-people-model.mjs';

const FACE_COLS = 'id,source,item_key,box,taken_day', CHUNK = 80;
export const ASK_MAX = 1000, PAGE = 300;
const workspace = rt => { const id = rt?.context?.read?.()?.workspace?.id; if (!id) throw new Error('작업공간을 확인하지 못했어요.'); return id; };
const faces = (rt, query) => `/rest/v1/app_photo_faces?workspace_id=eq.${encodeURIComponent(workspace(rt))}&${query}`;
// 없는 사진의 얼굴을 빼는 거름. 서버가 표시를 아는지는 목록 답(marks)이 알려 준다 — DB가 아직 옛 모양이면 붙이지 않는다.
let marks = false, snooze = false;
const HERE = () => (marks ? '&gone_at=is.null' : '');
const rows = v => { if (!Array.isArray(v)) throw new Error('people'); return v; };
const parts = ids => Array.from({length: Math.ceil(ids.length / CHUNK)}, (_, i) => ids.slice(i * CHUNK, (i + 1) * CHUNK));

/** 처음 목록(사람·대표 얼굴·장수·이름 없는 묶음)을 서버가 세어 한 번에 준다(GET, 읽기 함수). */
export async function readPeople(rt) {
  const v = await rt.api('/rest/v1/rpc/app_photo_people_list', {singleFlight: false});
  if (!Array.isArray(v?.people)) throw new Error('people');
  marks = v.marks === true; snooze = v.snooze === true; return parsePeople(v);
}
/** 누구인지 물어볼 얼굴. '그 사람 아님' 짝을 함께 받아 다시 묻지 않게 한다. */
export const readAsks = async rt => rows(await rt.api(faces(rt, `state=eq.pending&cand_person_id=not.is.null${HERE()}&select=${FACE_COLS},cand_person_id,nots:app_photo_face_nots(person_id)&order=taken_day.desc.nullslast,id&limit=${ASK_MAX}`)));
/** 한 사람(또는 이름 없는 묶음)의 얼굴 한 쪽: {faces, more, read}(read = 서버에서 읽은 줄 수 — 못 쓰는 줄도 센다. 다음 쪽 자리는 이것으로). 최근 사진 먼저. */
export async function readFaces(rt, {person = '', group = ''}, offset = 0) {
  const who = person ? `state=in.(auto,me)&person_id=eq.${encodeURIComponent(person)}` : `state=eq.cluster&cluster_id=eq.${encodeURIComponent(group)}`;
  const got = rows(await rt.api(faces(rt, `${who}${HERE()}&select=${FACE_COLS},state&order=taken_day.desc.nullslast,item_key.desc,id&limit=${PAGE}&offset=${offset}`)));
  return {faces: got.map(r => { const f = toFace(r.id, r.source, r.item_key, r.box); return f && {...f, day: r.taken_day || '', state: r.state}; }).filter(Boolean), more: got.length === PAGE, read: got.length};
}
const patch = async (rt, ids, where, body) => { for (const part of parts(ids)) await rt.api(faces(rt, `${where}&id=in.(${part.join(',')})`), {method: 'PATCH', prefer: 'return=minimal', body}); };
const addNots = async (rt, person, ids) => { for (const part of parts(ids)) await rt.api('/rest/v1/app_photo_face_nots?on_conflict=face_id,person_id', {method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: part.map(id => ({workspace_id: workspace(rt), face_id: id, person_id: person}))}); };
const dropNots = async (rt, person, ids) => { for (const part of parts(ids)) await rt.api(`/rest/v1/app_photo_face_nots?workspace_id=eq.${encodeURIComponent(workspace(rt))}&person_id=eq.${encodeURIComponent(person)}&face_id=in.(${part.join(',')})`, {method: 'DELETE', prefer: 'return=minimal'}); };

/**
 * 한꺼번에 확인: yes = 이 사람 맞음, no = 아님. 중간에 끊겨도 틀린 결과가 남지 않는 차례(설계 5절):
 * '아님' 짝 → 아닌 얼굴 비우기 → 맞는 얼굴의 옛 '아님' 지우기 → 맞는 얼굴 넣기. 그사이 폰이 바꾼 얼굴은 건드리지 않게 '아직 이 사람인지 묻는 중'인 줄만 바꾼다.
 */
export async function judgeFaces(rt, person, yes, no) {
  const asking = `state=eq.pending&cand_person_id=eq.${encodeURIComponent(person)}`;
  if (no.length) { await addNots(rt, person, no); await patch(rt, no, asking, {cand_person_id: null}); }
  // 맞는 얼굴에 남은 '아님' 짝(앞 저장이 중간에 끊긴 때)을 먼저 지운다 — 넣은 얼굴에 '이 사람 아님'이 함께 남지 않게(설계 1-2절).
  if (yes.length) { await dropNots(rt, person, yes); await patch(rt, yes, asking, {state: 'me', person_id: person, cand_person_id: null}); }
}
/** 끊긴 확인의 뒷정리: '아님' 짝은 적혔는데 아직 그 사람인지 묻는 채로 남은 얼굴을 자리 없는 얼굴로 돌린다(그대로 두면 아무도 다시 묻지도 묶지도 않는다). */
export async function tidyAsks(rt, asks) {
  const by = new Map();
  for (const r of asks) if ((r?.nots || []).some(n => n?.person_id === r.cand_person_id)) (by.get(r.cand_person_id) || by.set(r.cand_person_id, []).get(r.cand_person_id)).push(r.id);
  for (const [person, list] of by) await patch(rt, list, `state=eq.pending&cand_person_id=eq.${encodeURIComponent(person)}`, {cand_person_id: null});
}
/** 확인 되돌리기: 거꾸로. 아직 내가 바꾼 그대로인 줄만 돌린다. */
export async function undoJudge(rt, person, yes, no) {
  if (yes.length) await patch(rt, yes, `state=eq.me&person_id=eq.${encodeURIComponent(person)}`, {state: 'pending', person_id: null, cand_person_id: person});
  if (no.length) { await patch(rt, no, 'state=eq.pending&cand_person_id=is.null', {cand_person_id: person}); await dropNots(rt, person, no); }
}

// ---- ③-2 이름 붙이기·바꾸기·안 모으기 ----
const people = (rt, query = '') => `/rest/v1/app_photo_people${query ? `?workspace_id=eq.${encodeURIComponent(workspace(rt))}&${query}` : ''}`;
const clusters = (rt, query) => `/rest/v1/app_photo_clusters?workspace_id=eq.${encodeURIComponent(workspace(rt))}&${query}`;
const inGroup = group => `state=eq.cluster&cluster_id=eq.${encodeURIComponent(group)}`;
const TO_GROUP = group => ({state: 'cluster', cluster_id: group, person_id: null, cand_person_id: null});
const keepGroup = (rt, group) => rt.api('/rest/v1/app_photo_clusters?on_conflict=id', {method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: [{id: group, workspace_id: workspace(rt)}]});
// 그 사람에게 얼굴이 하나도 없을 때만 사람 줄을 지운다(사람 줄을 지우면 그 사람 얼굴 줄도 지워진다). 남아 있으면 사람을 그대로 둔다.
async function dropEmpty(rt, person) {
  if (rows(await rt.api(faces(rt, `person_id=eq.${encodeURIComponent(person)}&select=id&limit=1`))).length) return false;
  await rt.api(people(rt, `id=eq.${encodeURIComponent(person)}`), {method: 'DELETE', prefer: 'return=minimal'}); return true;
}
// 묶음의 얼굴 번호를 끝까지(서버는 한 번에 1,000줄까지만 준다).
async function groupIds(rt, group) {
  const out = [];
  for (;;) {
    const got = rows(await rt.api(faces(rt, `${inGroup(group)}&select=id&order=id&limit=${ASK_MAX}${out.length ? `&id=gt.${out.at(-1)}` : ''}`)));
    out.push(...got.map(r => r.id)); if (got.length < ASK_MAX) return out;
  }
}
/**
 * 이름 없는 묶음을 한 사람으로: name이 있으면 새 사람(person = 새 번호)을 만들고, 없으면 있는 사람에 더한다. 되돌릴 것을 돌려준다.
 * 얼굴 옮기기는 요청 하나라 일부만 옮겨지지 않는다. 옮길 번호는 먼저 끝까지 읽어 둔다 — 옮긴 답은 1,000줄에서 잘릴 수 있어 되돌리기가 거기에 기대지 않는다.
 */
export async function nameGroup(rt, group, person, name = '') {
  const before = await groupIds(rt, group); if (!before.length) throw new Error('people');
  if (name) await rt.api(people(rt), {method: 'POST', prefer: 'return=minimal', body: {id: person, workspace_id: workspace(rt), name}});
  let moved = before;
  try {
    const got = rows(await rt.api(faces(rt, `${inGroup(group)}&select=id`), {method: 'PATCH', prefer: 'return=representation', body: {state: 'auto', person_id: person, cluster_id: null}})).map(r => r.id);
    if (!got.length) throw new Error('people');
    moved = [...new Set([...before, ...got])]; // 읽고 옮기는 사이 폰이 더한 얼굴도
  } catch (error) {
    // 답만 끊기고 실제로는 옮겨졌을 수 있다: 번호대로 돌려놓는다. 그것도 안 되면 얼굴이 하나도 없는 것을 확인한 때만 만든 사람을 거둔다.
    if (name) await undoName(rt, {group, person, made: true, moved: before, nots: []}).catch(() => dropEmpty(rt, person)).catch(() => {});
    throw error;
  }
  // 뒷정리(실패해도 결과는 맞다): 이 사람이 아니라고 했던 짝과 빈 묶음 줄.
  const nots = name ? [] : await cutNots(rt, person, moved);
  await rt.api(clusters(rt, `id=eq.${encodeURIComponent(group)}`), {method: 'DELETE', prefer: 'return=minimal'}).catch(() => {});
  return {group, person, made: !!name, moved, nots};
}
/** 되돌리기: 옮긴 번호만 묶음으로. 새로 만든 사람은 남은 얼굴이 없을 때만 지운다. */
export async function undoName(rt, {group, person, made, moved, nots}) {
  await keepGroup(rt, group);
  await patch(rt, moved, `state=eq.auto&person_id=eq.${encodeURIComponent(person)}`, TO_GROUP(group));
  if (nots.length) await addNots(rt, person, nots);
  if (made) await dropEmpty(rt, person);
}
export const renamePerson = (rt, person, name) => rt.api(people(rt, `id=eq.${encodeURIComponent(person)}`), {method: 'PATCH', prefer: 'return=minimal', body: {name}});
/**
 * [안 모으기]: 서버가 30일(다시 누르면 90일) 동안 목록에서 빼고, 그사이 사진이 3장 늘면 다시 준다(docs/design/photo-people-snooze.md). 지우지 않는다.
 * 그 함수가 없는 옛 DB에서는 예전처럼 때만 적는다(숫자값을 비우는 정리는 폰 앱이 한다).
 */
export const hideGroup = (rt, group, on) => (snooze ? rt.api('/rest/v1/rpc/app_photo_people_snooze', {method: 'POST', body: {p_group: group, p_on: on}, singleFlight: false})
  : rt.api(clusters(rt, `id=eq.${encodeURIComponent(group)}`), {method: 'PATCH', prefer: 'return=minimal', body: {hidden_at: on ? new Date().toISOString() : null}}));

// ---- ③-3 옮기기·이 사람 아님·합치기·대표 얼굴·삭제 ----
const ofPerson = person => `state=in.(auto,me)&person_id=eq.${encodeURIComponent(person)}`;
const ids = list => list.map(f => f.id);
// 옮기기 전 상태(폰이 넣음·내가 정함)대로 되돌린다. where = 아직 내가 바꾼 그대로인 줄만.
async function putBack(rt, list, where, person) { for (const state of ['auto', 'me']) await patch(rt, ids(list.filter(f => (f.state === 'me' ? 'me' : 'auto') === state)), where, {state, person_id: person, cand_person_id: null}); }
/** 고른 얼굴을 다른 사람으로(내가 정한 것 = me). name이 있으면 그 이름의 새 사람(to = 새 번호)을 만들어 옮긴다. list = [{id, state}]. */
export async function moveFaces(rt, from, to, list, name = '') {
  if (name) await rt.api(people(rt), {method: 'POST', prefer: 'return=minimal', body: {id: to, workspace_id: workspace(rt), name}});
  try { await patch(rt, ids(list), ofPerson(from), {state: 'me', person_id: to}); }
  catch (error) {
    if (name) await dropEmpty(rt, to).catch(() => {});
    throw error;
  }
  const nots = name ? [] : await cutNots(rt, to, ids(list));
  return {from, to, list, nots, made: !!name};
}
// '그 사람 아님' 짝을 지우고 지운 얼굴 번호를 돌려준다. 뒷정리라 실패해도 결과는 맞다.
async function cutNots(rt, person, list) {
  const out = [];
  try { for (const part of parts(list)) out.push(...rows(await rt.api(`/rest/v1/app_photo_face_nots?workspace_id=eq.${encodeURIComponent(workspace(rt))}&person_id=eq.${encodeURIComponent(person)}&face_id=in.(${part.join(',')})&select=face_id`, {method: 'DELETE', prefer: 'return=representation'})).map(r => r.face_id)); } catch {}
  return out;
}
export async function undoMove(rt, {from, to, list, nots, made}) {
  await putBack(rt, list, ofPerson(to), from);
  if (nots.length) await addNots(rt, to, nots);
  if (made) await dropEmpty(rt, to); // 그사이 더해진 얼굴이 있으면 새 사람을 그대로 둔다
}
/** 이 사람 아님: '아님' 짝을 먼저 적고 얼굴을 자리 없는 얼굴로. 폰이 다음 묶기 때 다시 견준다(이 사람은 빼고). */
export async function notFaces(rt, person, list) { await addNots(rt, person, ids(list)); await patch(rt, ids(list), ofPerson(person), {state: 'pending', person_id: null, cand_person_id: null}); return {person, list}; }
export async function undoNot(rt, {person, list}) { await putBack(rt, list, 'state=eq.pending&cand_person_id=is.null', person); await dropNots(rt, person, ids(list)); }
const setCover = (rt, person, face) => rt.api(people(rt, `id=eq.${encodeURIComponent(person)}`), {method: 'PATCH', prefer: 'return=minimal', body: {cover_face_id: face}});
const coverOf = async (rt, person) => rows(await rt.api(people(rt, `id=eq.${encodeURIComponent(person)}&select=cover_face_id`)))[0]?.cover_face_id || null;
/** 대표 사진 고르기. 앞서 고른 것(없으면 null)을 돌려준다. */
export async function chooseCover(rt, person, face) { const old = await coverOf(rt, person); await setCover(rt, person, face); return {person, old}; }
export const undoCover = (rt, {person, old}) => setCover(rt, person, old);
/** 합치기: drop의 얼굴을 모두 keep으로. 서버 함수 하나라 일부만 합쳐지지 않는다. 되돌릴 값은 화면 메모리에만 둔다. */
export async function mergePeople(rt, drop, keep) {
  const cover = await coverOf(rt, drop);
  return {drop, cover, undo: await rt.api('/rest/v1/rpc/app_photo_people_merge', {method: 'POST', body: {p_from: drop, p_to: keep}})};
}
export async function unmergePeople(rt, {drop, cover, undo}) {
  await rt.api('/rest/v1/rpc/app_photo_people_unmerge', {method: 'POST', body: {p_undo: undo}});
  if (cover) await setCover(rt, drop, cover).catch(() => {}); // 고른 대표 얼굴은 합치기 값에 없어 따로 적는다. 못 적으면 저절로 고른 얼굴이 보인다
}
/** 이 사람 삭제: 이름과 그 사람 얼굴 숫자값까지 지워진다(되돌릴 수 없음). 사진은 그대로다. */
export const deletePerson = (rt, person) => rt.api(people(rt, `id=eq.${encodeURIComponent(person)}`), {method: 'DELETE', prefer: 'return=minimal'});

// ---- ③-4 크게 보기 ----
/** 사진 몇 장(열쇠: 폰 'ms:번호', 원드라이브 사진 번호)의 얼굴: Map(열쇠 → 얼굴들). 얼굴이 없는 사진도 빈 목록으로 넣는다(다시 묻지 않게). */
export async function readPhotoFaces(rt, keys) {
  const out = new Map(keys.map(k => [k, []]));
  const got = rows(await rt.api(faces(rt, `source=in.(phone,onedrive)&state=neq.ignored&item_key=in.(${encodeURIComponent(keys.map(k => `"${k}"`).join(','))})&select=${FACE_COLS},state,person_id,cluster_id,cand_person_id,nots:app_photo_face_nots(person_id)&order=face_no&limit=${ASK_MAX}`)));
  for (const r of got) { const f = toPlace(r); if (f) out.get(f.key)?.push(f); }
  return out;
}
const placeOf = f => ({state: f.state, person_id: f.person || null, cluster_id: f.group || null, cand_person_id: f.cand || null});
const isAt = f => `state=eq.${f.state}&${[['person_id', f.person], ['cluster_id', f.group], ['cand_person_id', f.cand]].map(([k, v]) => `${k}=${v ? `eq.${encodeURIComponent(v)}` : 'is.null'}`).join('&')}`;
/** 얼굴 하나를 어디에 있었든 한 사람에게(내가 정한 것). name이 있으면 새 사람. 그사이 폰이 옮겼으면 하나도 안 바뀌므로 실패로 본다. */
export async function placeFace(rt, face, to, name = '') {
  if (name) await rt.api(people(rt), {method: 'POST', prefer: 'return=minimal', body: {id: to, workspace_id: workspace(rt), name}});
  try {
    const got = rows(await rt.api(faces(rt, `${isAt(face)}&id=eq.${encodeURIComponent(face.id)}&select=id`), {method: 'PATCH', prefer: 'return=representation', body: {state: 'me', person_id: to, cluster_id: null, cand_person_id: null}}));
    if (!got.length) throw new Error('people');
  } catch (error) { if (name) await dropEmpty(rt, to).catch(() => {}); throw error; }
  return {face, to, made: !!name, nots: name ? [] : await cutNots(rt, to, [face.id])};
}
export async function undoPlace(rt, {face, to, made, nots}) {
  await patch(rt, [face.id], `state=eq.me&person_id=eq.${encodeURIComponent(to)}`, placeOf(face));
  if (nots.length) await addNots(rt, to, nots);
  if (made) await dropEmpty(rt, to);
}

// ---- ③-6 이름으로 찾기·함께 찍은 사람 ----
/** 고른 사람들이 같은 사진에 있는 사진(app_photo_find와 같은 모양의 답). 물음에는 사람 번호만 있다. */
export const findPeoplePhotos = (rt, q) => rt.api('/rest/v1/rpc/app_photo_people_find', {method: 'POST', body: q, singleFlight: false});
/** 그 사람과 함께 찍은 사람: [{id, photos}] 많은 순. */
export const readWith = async (rt, person) => rows(await rt.api(`/rest/v1/rpc/app_photo_people_with?p_person=${encodeURIComponent(person)}`, {singleFlight: false})).filter(x => typeof x?.id === 'string' && x.photos > 0);
