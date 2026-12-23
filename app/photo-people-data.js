// PHOTO-사람 ③-1(요청 3652번): 사람·묶음·얼굴 서버 읽기·쓰기. 주인만(RLS)·쓰기는 서버 허용 photo_people까지 서버가 막는다. 기기 저장 없음.
// 얼굴 숫자값(embedding)은 고르는 칸에 넣지 않는다(시험 photo-people-model이 지킴). 이름은 주소·요청에 넣지 않고 사람 번호만 보낸다.
import {parsePeople, toFace} from './photo-people-model.mjs';

const FACE_COLS = 'id,source,item_key,box,taken_day', CHUNK = 80;
export const ASK_MAX = 1000, PAGE = 300;
const workspace = rt => { const id = rt?.context?.read?.()?.workspace?.id; if (!id) throw new Error('작업공간을 확인하지 못했어요.'); return id; };
const faces = (rt, query) => `/rest/v1/app_photo_faces?workspace_id=eq.${encodeURIComponent(workspace(rt))}&${query}`;
const rows = v => { if (!Array.isArray(v)) throw new Error('people'); return v; };
const parts = ids => Array.from({length: Math.ceil(ids.length / CHUNK)}, (_, i) => ids.slice(i * CHUNK, (i + 1) * CHUNK));

/** 처음 목록(사람·대표 얼굴·장수·이름 없는 묶음)을 서버가 세어 한 번에 준다(GET, 읽기 함수). */
export async function readPeople(rt) {
  const v = await rt.api('/rest/v1/rpc/app_photo_people_list', {singleFlight: false});
  if (!Array.isArray(v?.people)) throw new Error('people');
  return parsePeople(v);
}
/** 누구인지 물어볼 얼굴. '그 사람 아님' 짝을 함께 받아 다시 묻지 않게 한다. */
export const readAsks = async rt => rows(await rt.api(faces(rt, `state=eq.pending&cand_person_id=not.is.null&select=${FACE_COLS},cand_person_id,nots:app_photo_face_nots(person_id)&order=taken_day.desc.nullslast,id&limit=${ASK_MAX}`)));
/** 한 사람(또는 이름 없는 묶음)의 얼굴 한 쪽: {faces, more}. 최근 사진 먼저. */
export async function readFaces(rt, {person = '', group = ''}, offset = 0) {
  const who = person ? `state=in.(auto,me)&person_id=eq.${encodeURIComponent(person)}` : `state=eq.cluster&cluster_id=eq.${encodeURIComponent(group)}`;
  const got = rows(await rt.api(faces(rt, `${who}&select=${FACE_COLS}&order=taken_day.desc.nullslast,item_key.desc,id&limit=${PAGE}&offset=${offset}`)));
  return {faces: got.map(r => { const f = toFace(r.id, r.source, r.item_key, r.box); return f && {...f, day: r.taken_day || ''}; }).filter(Boolean), more: got.length === PAGE};
}
const patch = async (rt, ids, where, body) => { for (const part of parts(ids)) await rt.api(faces(rt, `${where}&id=in.(${part.join(',')})`), {method: 'PATCH', prefer: 'return=minimal', body}); };
const addNots = async (rt, person, ids) => { for (const part of parts(ids)) await rt.api('/rest/v1/app_photo_face_nots?on_conflict=face_id,person_id', {method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: part.map(id => ({workspace_id: workspace(rt), face_id: id, person_id: person}))}); };
const dropNots = async (rt, person, ids) => { for (const part of parts(ids)) await rt.api(`/rest/v1/app_photo_face_nots?workspace_id=eq.${encodeURIComponent(workspace(rt))}&person_id=eq.${encodeURIComponent(person)}&face_id=in.(${part.join(',')})`, {method: 'DELETE', prefer: 'return=minimal'}); };

/**
 * 한꺼번에 확인: yes = 이 사람 맞음, no = 아님. 중간에 끊겨도 틀린 결과가 남지 않는 차례(설계 5절):
 * '아님' 짝 → 아닌 얼굴 비우기 → 맞는 얼굴 넣기. 그사이 폰이 바꾼 얼굴은 건드리지 않게 '아직 이 사람인지 묻는 중'인 줄만 바꾼다.
 */
export async function judgeFaces(rt, person, yes, no) {
  const asking = `state=eq.pending&cand_person_id=eq.${encodeURIComponent(person)}`;
  if (no.length) { await addNots(rt, person, no); await patch(rt, no, asking, {cand_person_id: null}); }
  if (yes.length) await patch(rt, yes, asking, {state: 'me', person_id: person, cand_person_id: null});
}
/** 확인 되돌리기: 거꾸로. 아직 내가 바꾼 그대로인 줄만 돌린다. */
export async function undoJudge(rt, person, yes, no) {
  if (yes.length) await patch(rt, yes, `state=eq.me&person_id=eq.${encodeURIComponent(person)}`, {state: 'pending', person_id: null, cand_person_id: person});
  if (no.length) { await patch(rt, no, 'state=eq.pending&cand_person_id=is.null', {cand_person_id: person}); await dropNots(rt, person, no); }
}
