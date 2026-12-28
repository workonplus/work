// HAB-홈(요청 4184): '습관' 표(migration 20261212110000_repeat_tracks) 읽기·쓰기 한 곳. 기존 owner-RLS REST 길(rt.api)만 쓴다.
// 기기 저장 없음. 표가 아직 없으면(DB 적용 전, 404·PGRST205) {missing:true}를 돌려주고 화면은 칸을 그리지 않는다.
// 그만 챙기기 = 보관(archived_at, 기록 남음). [삭제] = 휴지통(trashTrack, 아래). '했음'은 풀기 = 그 줄 지우기(설계 2절).
import {readPages} from './page-reads.mjs';
import {saveColumns} from './save-guard.mjs'; // 앱 점검 03: 고치는 사이 다른 기기에서 바뀐 기록을 덮지 않는다
export const wsId = rt => { const id = rt.context.read()?.workspace?.id; if (!id) throw new Error('작업공간을 확인하지 못했어요.'); return id; };
const enc = encodeURIComponent;
export const TRACK_FIELDS = 'id,name,shape,cadence,per_week,weekdays,fields,remind_at,in_review,sort,archived_at,created_at,updated_at';
export const CHECK_FIELDS = 'track_id,day,num,minutes,memo';
export const isMissing = error => /(^|\D)404(\D|$)|PGRST205|42P01|app_repeat_/.test(`${error?.status || ''} ${error?.code || ''} ${error?.message || ''}`);

// 순서 저장(repeat-order-drag.js) 중이면 끝난 뒤(길어야 5초) 읽는다 — 옮기자마자 홈·일기로 가도 새 순서.
let holding = null;
export const holdReads = work => { holding = Promise.race([work.catch(() => {}), new Promise(done => setTimeout(done, 5000))]); };
// 습관 항목 전부(보관 포함, 순서대로) + from~to 했음 줄. 한 번에 두 요청.
// 줄이 계속 쌓이는 표를 끝까지: 한 쪽 1,000줄(서버 상한), 첫 쪽이 꽉 찼을 때만 다음 쪽을 묻는다(page-reads.mjs). 차례는 유일해야 쪽 사이에 줄이 빠지거나 겹치지 않는다.
const PAGE = 1000;
const allRows = (rt, path) => readPages(offset => rt.api(`${path}&limit=${PAGE}&offset=${offset}`), {size: PAGE});
export async function readRepeat({from, to}, rt = window.KPTURuntime) {
  try {
    await holding;
    const ws = enc(wsId(rt));
    const [tracks, checks] = await Promise.all([
      rt.api(`/rest/v1/app_repeat_tracks?workspace_id=eq.${ws}&select=${TRACK_FIELDS}&order=sort.asc,created_at.asc,id.asc&limit=200`),
      // 서버는 한 번에 1,000줄까지만 준다: 넘으면 날짜 오름차순의 끝(가장 최근 체크)부터 빠졌다 — 쪽으로 나눠 끝까지 읽는다(기능 점검 12/28).
      allRows(rt, `/rest/v1/app_repeat_checks?workspace_id=eq.${ws}&day=gte.${enc(from)}&day=lte.${enc(to)}&select=${CHECK_FIELDS}&order=day.asc,track_id.asc`),
    ]);
    return {ok: true, tracks: Array.isArray(tracks) ? tracks : [], checks: Array.isArray(checks) ? checks : []};
  } catch (error) {
    return {ok: false, missing: isMissing(error), error};
  }
}
const one = (rows, what) => { if (!Array.isArray(rows) || rows.length !== 1) throw new Error(`${what} 저장하지 못했어요.`); return rows[0]; };

export async function createTrack(value, rt = window.KPTURuntime) {
  const body = {workspace_id: wsId(rt), name: value.name, shape: value.shape, cadence: value.cadence, per_week: value.per_week, weekdays: value.weekdays, fields: value.fields || {}, sort: value.sort ?? 0};
  return one(await rt.api(`/rest/v1/app_repeat_tracks?select=${TRACK_FIELDS}`, {method: 'POST', prefer: 'return=representation', body}), '습관을');
}
// HAB-모양바꾸기(요청 4270): 모양 바꾸기는 서버 함수 하나(app_repeat_track_reshape, migration 20261212213000)만.
// 주인·판(updated_at) 확인을 서버가 하고, 다른 모양 기록 줄이 있으면 {status:'confirm', count}로 먼저 묻는다(아무것도 안 바뀜).
// 확인하면 trash = 그 수를 보내 휴지통으로 보내고 바꾼다. 되돌리기 = 옛 값 + restoreAt(그때 휴지통에 보낸 시각).
// 돌려줌: {status:'ok', track, trashed, trashed_at, restored} | {status:'confirm', count} | {status:'stale'}.
export async function reshapeTrack(id, {updatedAt, shape, value, trash = null, restoreAt = null}, rt = window.KPTURuntime) {
  const body = {p_track_id: id, p_updated_at: updatedAt, p_shape: shape, p_name: value.name, p_cadence: value.cadence, p_per_week: value.per_week ?? null,
    p_weekdays: value.weekdays ?? null, p_fields: value.fields || {}, p_trash: trash, p_restore_at: restoreAt};
  const r = await rt.api('/rest/v1/rpc/app_repeat_track_reshape', {method: 'POST', body});
  if (!r || typeof r !== 'object' || !['ok', 'confirm', 'stale'].includes(r.status)) throw new Error('습관 모양을 바꾸지 못했어요.');
  return r;
}
// HAB-지우기(요청 4285): [삭제] = 서버 함수 하나(app_repeat_track_trash, migration 20261213030000). 주인·살아 있는 항목만 서버가 확인하고,
// 그 항목과 딸린 '했음'·기록 줄이 함께 앱 휴지통으로 숨는다. 되살리기·영구 삭제는 공용 휴지통 길(trash-rpc.js, 종류 'repeat_track').
// 돌려줌: {ok:true, kind:'repeat_track', id, deleted_at}.
export const REPEAT_TRASH_KIND = 'repeat_track';
export async function trashTrack(id, rt = window.KPTURuntime) {
  const r = await rt.api('/rest/v1/rpc/app_repeat_track_trash', {method: 'POST', body: {p_track_id: id}, singleFlight: false});
  if (!r || r.ok !== true || r.id !== id) throw new Error('습관을 삭제하지 못했어요.');
  return r;
}
// 고칠 수 있는 칸만(모양은 위 reshapeTrack만 — 표 칸 권한이 없다).
const TRACK_EDIT = ['name', 'cadence', 'per_week', 'weekdays', 'fields', 'remind_at', 'in_review', 'sort', 'archived_at'];
export async function updateTrack(id, changes, rt = window.KPTURuntime) {
  const body = {};
  for (const k of TRACK_EDIT) if (Object.hasOwn(changes, k)) body[k] = changes[k];
  return one(await rt.api(`/rest/v1/app_repeat_tracks?id=eq.${enc(id)}&workspace_id=eq.${enc(wsId(rt))}&select=${TRACK_FIELDS}`, {method: 'PATCH', prefer: 'return=representation', body}), '습관을');
}

// 기능 점검 12/28: 체크·기록을 쓴 뒤 알린다(kptu:repeat-changed). 같은 자료를 따로 들고 있는 화면(홈 줄 ↔ 생활 › 습관)이 보이지 않는 동안 받은 알림이면
// 다음에 열릴 때 다시 읽는다(home-repeat.js) — 옛 모습에서 체크를 누르면 뜻과 거꾸로 저장됐다. 쓰기 함수는 모두 아래 told를 거친다.
const told = value => { try { globalThis.window?.dispatchEvent?.(new CustomEvent('kptu:repeat-changed')); } catch { /* 화면 밖(시험) */ } return value; };
const telling = run => (...args) => run(...args).then(told);
export const isDuplicate = error => /23505|duplicate|409/.test(`${error?.status || ''} ${error?.code || ''} ${error?.message || ''}`);
// 했음 넣기(같은 날 이미 있으면 그대로 — 두 번 눌러 생긴 겹침은 서버 유일 열쇠가 막고 여기서는 성공으로 본다).
async function addCheckNow(trackId, day, values = {}, rt = window.KPTURuntime) {
  const body = {track_id: trackId, workspace_id: wsId(rt), day, ...values};
  try {
    return one(await rt.api(`/rest/v1/app_repeat_checks?select=${CHECK_FIELDS}`, {method: 'POST', prefer: 'return=representation', body}), '했음을');
  } catch (error) {
    if (isDuplicate(error)) return {track_id: trackId, day, ...values};
    throw error;
  }
}
// 숫자 칸 체크(요청 4707)의 그날 기록: 줄이 있으면 고치고 없으면 값과 함께 넣는다. 다른 기기가 먼저 넣었거나 지웠어도 이 값이 남는다.
async function recordCheckNow(trackId, day, values, {had = false} = {}, rt = window.KPTURuntime) {
  const patch = () => rt.api(`/rest/v1/app_repeat_checks?track_id=eq.${enc(trackId)}&day=eq.${enc(day)}&workspace_id=eq.${enc(wsId(rt))}&select=${CHECK_FIELDS}`, {method: 'PATCH', prefer: 'return=representation', body: values});
  if (had) { const rows = await patch(); if (rows?.length) return rows[0]; }
  try {
    return one(await rt.api(`/rest/v1/app_repeat_checks?select=${CHECK_FIELDS}`, {method: 'POST', prefer: 'return=representation', body: {track_id: trackId, workspace_id: wsId(rt), day, ...values}}), '기록을');
  } catch (error) {
    if (isDuplicate(error)) return one(await patch(), '기록을');
    throw error;
  }
}
async function removeCheckNow(trackId, day, rt = window.KPTURuntime) {
  await rt.api(`/rest/v1/app_repeat_checks?track_id=eq.${enc(trackId)}&day=eq.${enc(day)}&workspace_id=eq.${enc(wsId(rt))}`, {method: 'DELETE'});
}
async function setCheckValuesNow(trackId, day, values, rt = window.KPTURuntime) {
  return one(await rt.api(`/rest/v1/app_repeat_checks?track_id=eq.${enc(trackId)}&day=eq.${enc(day)}&workspace_id=eq.${enc(wsId(rt))}&select=${CHECK_FIELDS}`, {method: 'PATCH', prefer: 'return=representation', body: values}), '기록을');
}

// ---- HAB-운동: 하루 여러 줄 기록(app_repeat_entries). 지우기는 휴지통(deleted_at)만 — 서버에 지우기 권한이 없다. ----
// 앱 점검 03: 기록 줄마다 서버에서 마지막으로 본 줄(row)과 이 화면이 보낸 내용(mine, 다섯 개까지). 화면 메모리만.
// 저장할 때 서버의 내용(data)이 이 둘과 다르면 다른 기기에서 고친 것이라 저장하지 않고 알린다(note_changed). 사진·휴지통 표시는 견주지 않는다.
const entrySeen = new Map();
// hold: 내용 저장이 되지 않았거나(실패) 다른 기기 것을 그대로 두기로 한 줄 — 그 뒤 목록을 다시 읽어도 견줄 줄을 새 줄로 바꾸지 않는다
// (바꾸면 [다시 시도]·[내 글로 저장]이 그사이 또 바뀐 기록을 묻지 않고 덮는다). 저장이 되면 푼다.
const keepRow = (row, settle = false) => { const was = row?.id ? entrySeen.get(row.id) : null; if (row?.id && (settle || !was?.hold)) entrySeen.set(row.id, {row, mine: was?.mine || []}); return row; };
export const ENTRY_FIELDS = 'id,track_id,day,kind,data,photo,estimated,source,memo,sort,created_at,updated_at';
// from~to, 휴지통 줄 빼고, 주어진 모양(kind)만. look: 보기만 하는 화면(고치지 않음) — 견줄 줄을 새 줄로 바꾸지 않는다
// (바꾸면 옛 줄을 띄워 둔 습관 화면이 다른 기기의 고침을 '이미 본 것'으로 알고 묻지 않고 덮는다).
export async function readEntries({from, to, kinds, look = false}, rt = window.KPTURuntime) {
  const ws = enc(wsId(rt)), list = (kinds || []).filter(k => /^[a-z]+$/.test(k));
  if (!list.length) return [];
  const rows = await allRows(rt, `/rest/v1/app_repeat_entries?workspace_id=eq.${ws}&day=gte.${enc(from)}&day=lte.${enc(to)}&deleted_at=is.null&kind=in.(${list.join(',')})&select=${ENTRY_FIELDS}&order=day.asc,sort.asc,created_at.asc,id.asc`);
  const got = Array.isArray(rows) ? rows : [];
  return look ? got : got.map(row => keepRow(row));
}
// HAB-등산: 전에 적은 산 이름의 재료(기간 없이 등산 줄만, 최근 순). 고르는 목록에만 쓰므로 견줄 줄(entrySeen)로 두지 않는다.
export async function readHikes(rt = window.KPTURuntime) {
  const rows = await rt.api(`/rest/v1/app_repeat_entries?workspace_id=eq.${enc(wsId(rt))}&kind=in.(distance)&data-%3E%3Esport=eq.hike&deleted_at=is.null&select=day,created_at,data&order=day.desc,created_at.desc&limit=500`);
  return Array.isArray(rows) ? rows : [];
}
// 넣으면 서버 트리거가 그날 '했음'도 만든다(설계 2-2).
async function addEntryNow({trackId, day, kind, data, sort = 0, estimated}, rt = window.KPTURuntime) {
  const body = {workspace_id: wsId(rt), track_id: trackId, day, kind, data, sort};
  if (estimated === true) body.estimated = true; // HAB-식사음주: 사진 AI가 채운 식사 줄만 '추정'
  return keepRow(one(await rt.api(`/rest/v1/app_repeat_entries?select=${ENTRY_FIELDS}`, {method: 'POST', prefer: 'return=representation', body}), '기록을'));
}
async function updateEntryNow(id, changes, rt = window.KPTURuntime) {
  const body = {};
  for (const k of ['data', 'photo', 'memo', 'sort', 'deleted_at', 'estimated']) if (Object.hasOwn(changes, k)) body[k] = changes[k];
  const at = `/rest/v1/app_repeat_entries?id=eq.${enc(id)}&workspace_id=eq.${enc(wsId(rt))}`, was = entrySeen.get(id);
  if (!body.data || !was) return keepRow(one(await rt.api(`${at}&select=${ENTRY_FIELDS}`, {method: 'PATCH', prefer: 'return=representation', body}), '기록을'));
  const seen = {data: [...was.mine]};
  was.mine = [...was.mine, body.data].slice(-5);
  try { return keepRow(await saveColumns({api: (p, o) => rt.api(p, o), at: `${at}&deleted_at=is.null`, base: was.row, body, check: ['data'], select: ENTRY_FIELDS, seen}), true); }
  catch (error) { if (error?.fresh) keepRow(error.fresh, true); const now = entrySeen.get(id); if (now) now.hold = true; throw error; } // [내 글로 저장]은 방금 본 이 줄 위에 다시 저장한다
}
// HLTH-걷기(요청 4321번): 폰에서 온 새 날들을 한 요청으로 넣는다(list = [{day, data}]). 한 줄이라도 겹치면(다른 기기가 먼저) 서버가 모두 거절한다(23505).
async function addStepsDaysNow(trackId, list, rt = window.KPTURuntime) {
  const workspace_id = wsId(rt), body = list.map(({day, data}) => ({workspace_id, track_id: trackId, day, kind: 'steps', data, sort: 0}));
  const rows = await rt.api(`/rest/v1/app_repeat_entries?select=${ENTRY_FIELDS}`, {method: 'POST', prefer: 'return=representation', body});
  if (!Array.isArray(rows) || rows.length !== list.length) throw new Error('걸음을 저장하지 못했어요.');
  return rows.map(row => keepRow(row));
}
// 읽은 판(updated_at) 그대로일 때만 고친다. 그사이 다른 곳에서 고쳤으면 null(덮어쓰지 않음).
async function patchStepsDayNow(id, data, updatedAt, rt = window.KPTURuntime) {
  const rows = await rt.api(`/rest/v1/app_repeat_entries?id=eq.${enc(id)}&workspace_id=eq.${enc(wsId(rt))}&updated_at=eq.${enc(updatedAt)}&select=${ENTRY_FIELDS}`, {method: 'PATCH', prefer: 'return=representation', body: {data}});
  // 이 화면이 방금 저장한 줄이 '서버에서 마지막으로 본 줄'이다 — 적어 두지 않으면 바로 뒤의 손 저장이 제 저장을 다른 기기의 고침으로 본다.
  return Array.isArray(rows) && rows[0] ? keepRow(rows[0]) : null;
}
// HLTH-달리기(요청 4321번): from~to의 거리 기록 줄을 휴지통 줄까지 읽는다(지운 달리기가 다시 들어오지 않게 견줄 재료 — 화면에 그리지 않는다).
export async function readRunMarks({from, to}, rt = window.KPTURuntime) {
  const rows = await rt.api(`/rest/v1/app_repeat_entries?workspace_id=eq.${enc(wsId(rt))}&day=gte.${enc(from)}&day=lte.${enc(to)}&kind=eq.distance&select=id,track_id,day,data,deleted_at,updated_at&order=day.asc,created_at.asc&limit=2000`);
  if (!Array.isArray(rows)) throw new Error('달리기 기록을 읽지 못했어요.');
  return rows;
}
// 폰에서 온 새 달리기들을 한 요청으로 넣는다(list = [{day, data}]). 겹치면(다른 기기가 먼저 넣음, 23505) 서버가 모두 거절한다.
export async function addRunRows(trackId, list, rt = window.KPTURuntime) {
  const workspace_id = wsId(rt), body = list.map(({day, data}) => ({workspace_id, track_id: trackId, day, kind: 'distance', data, sort: 0}));
  const rows = await rt.api(`/rest/v1/app_repeat_entries?select=${ENTRY_FIELDS}`, {method: 'POST', prefer: 'return=representation', body});
  if (!Array.isArray(rows) || rows.length !== list.length) throw new Error('달리기를 저장하지 못했어요.');
  return rows.map(row => keepRow(row));
}
export const trashEntry = (id, rt) => updateEntry(id, {deleted_at: new Date().toISOString()}, rt);
// MEALPHOTO(요청 4344): 기록 줄 사진 가리키기(기존 photo 칸, 1~4개 {src:'ph'|'att', id} — 서버 검사 private.app_repeat_photo_ok). 사진 바이트는 보내지 않는다.
export const setEntryPhoto = (id, photo, rt) => updateEntry(id, {photo: photo ?? null}, rt);
export const restoreEntry = (id, rt) => updateEntry(id, {deleted_at: null}, rt);

// ---- HAB-식사음주: 공용 영양 참고 표(app_food_ref, 로그인 읽기만) 찾기와 이름+양 AI 추정(ai-assist meal_photo 글 입력) ----
// 찾는 글은 PostgREST 거르기 기호(* , ( ) " \)를 빼고 넣는다. 표가 아직 없으면(DB 적용 전) 빈 목록.
export const FOOD_FIELDS = 'code,name,base_g,serving_g,kcal,carb_g,protein_g,fat_g';
export async function searchFood(q, rt = window.KPTURuntime) {
  const t = String(q ?? '').replace(/[*,()"\\%]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 20);
  if (!t) return [];
  try {
    const rows = await rt.api(`/rest/v1/app_food_ref?name=ilike.${enc('*' + t + '*')}&select=${FOOD_FIELDS}&order=name.asc&limit=8`);
    return Array.isArray(rows) ? rows : [];
  } catch (error) {
    if (isMissing(error) || /app_food_ref/.test(String(error?.message || ''))) return [];
    throw error;
  }
}
// 표에 없는 음식의 이름+양 글 한 줄 → 같은 meal_photo 길(같은 응답 모양)로 서버 AI 추정(요청 4323).
export async function mealText(name, amount, rt = window.KPTURuntime) {
  return await rt.api('/functions/v1/ai-assist', {method: 'POST', body: {kind: 'meal_photo', name, amount}, singleFlight: false, timeoutMs: 40000});
}
// MEALPASTE3(요청 4483): 앱이 못 읽은 붙여 넣은 글(4000자까지) → 서버 AI(ai-assist meal_parse)가 음식 줄로. 결과는 칸 채우기에만 쓴다.
export async function mealParse(text, rt = window.KPTURuntime) {
  return await rt.api('/functions/v1/ai-assist', {method: 'POST', body: {kind: 'meal_parse', text}, singleFlight: false, timeoutMs: 40000});
}
// MEALPASTE(요청 4483): 식사 사진 AI 계산(사진 → 음식 줄)은 걷어 냈다 — 사진은 기록용으로 남기기만 한다(repeat-meal.js runPhotos).
export const addCheck = telling(addCheckNow);
export const recordCheck = telling(recordCheckNow);
export const removeCheck = telling(removeCheckNow);
export const setCheckValues = telling(setCheckValuesNow);
export const addEntry = telling(addEntryNow);
export const updateEntry = telling(updateEntryNow);
export const addStepsDays = telling(addStepsDaysNow);
export const patchStepsDay = telling(patchStepsDayNow);
