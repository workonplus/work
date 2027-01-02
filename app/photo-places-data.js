// 사진 장소별 보기(이슈 5455번)의 서버·폰 읽기. 답은 이 화면 메모리에만 있고 기기에 저장하지 않는다. 폰 사진 한 장 한 장의 좌표는 서버로 보내지 않는다
// — 서버로 가는 것은 이름을 묻는 약 150m 칸뿐이다. 모두 로그인한 본인 것만(서버가 주인 + 운영자 기능을 다시 본다).
import {namesMap, phoneAnswer, CELL_RE} from './photo-places-model.mjs';
import {koPlace} from './photo-place-names.mjs';

const FN = '/functions/v1/photo-places', RPC = '/rest/v1/rpc/', PAGE = 5000, PAGES = 40;
const rpc = (rt, fn, body) => rt.api(RPC + fn, {method: 'POST', body, singleFlight: false});

/** 지도 열쇠: {on, key, mapId}. 못 읽으면(배포 전·서버 오류) on:false — 화면은 목록만. */
export async function readMapConfig(rt) {
  try {
    const v = await rt.api(FN, {method: 'POST', body: {action: 'config'}, singleFlight: false});
    return v?.ok === true && v.on === true && typeof v.key === 'string' && v.key ? {on: true, names: v.names === true, key: v.key, mapId: String(v.map_id || 'DEMO_MAP_ID')} : {on: false, off: v?.ok === true, names: v?.names === true};
  } catch { return {on: false, off: false, names: false}; }
}
/** 원드라이브 사진 위치 전부(쪽을 이어서). all = 위치 없는 줄도. 답: {on, rows, none}. */
export async function readPoints(rt, {all = false} = {}) {
  const rows = [];
  let after = null, none = 0, on = false;
  for (let i = 0; i < PAGES; i++) {
    const v = await rpc(rt, 'app_photo_place_points', {p_all: all, p_after: after, p_limit: PAGE});
    if (!v || !Array.isArray(v.rows)) throw new Error('photo_places');
    if (i === 0) { on = v.on === true; none = Number.isInteger(v.none) ? v.none : 0; }
    for (const r of v.rows) rows.push(r);
    after = typeof v.next === 'string' && v.next ? v.next : null;
    if (!after) break;
  }
  return {on, rows, none};
}
/** 사진 번호 바로 앞 자리(이 글자 다음부터 읽으면 그 번호가 맨 앞에 온다). 끝 글자를 하나 낮추고 'zz'를 붙인다 — 글자 차례를 어떻게 정하든(바이트·사전) 같은 답. */
export function beforeId(id) {
  const c = id.slice(-1), head = id.slice(0, -1);
  if (/[1-9b-zB-Z]/.test(c)) return `${head}${String.fromCharCode(c.charCodeAt(0) - 1)}zz`;
  return /[aA]/.test(c) ? `${head}9zz` : head;
}
/** 원드라이브 사진 한 장의 줄(지도와 같은 서버 함수 — 위치를 정하는 규칙이 한 곳). 색인에 없으면 null. */
export async function readPoint(rt, id) {
  const v = await rpc(rt, 'app_photo_place_points', {p_all: true, p_after: beforeId(id), p_limit: 20});
  if (!v || !Array.isArray(v.rows)) throw new Error('photo_places');
  return v.rows.find(r => r[0] === id) || null;
}
/** 위치를 넣을 수 있는 서버인가: 새 지도 함수는 줄 끝에 '내가 넣음' 칸을 준다. 줄이 하나도 없으면 표를 한 번 물어본다(아직 없으면 거짓 — 단추가 안 보인다). */
export async function readCanPut(rt, od) {
  if (!od.on) return false;
  if (od.rows.length) return od.rows[0].length >= 11;
  if (!od.none) return false;
  try { return Array.isArray(await rt.api('/rest/v1/app_photo_user_places?select=item_id&limit=1', {singleFlight: false})); } catch { return false; }
}
export async function readNames(rt) {
  const v = await rpc(rt, 'app_photo_place_names_read', {});
  if (!v || !Array.isArray(v.names)) throw new Error('photo_places');
  return {names: namesMap(v.names.map(r => (typeof r?.[1] === 'string' ? [r[0], koPlace(r[1]), r[2]] : r))), left: Number.isInteger(v.left) ? v.left : 0};
}
/** 모르는 칸 이름 묻기(20개까지): {names:[[칸, 이름]], left, more(더 물어도 되나)}. */
export async function askNames(rt, cells) {
  const v = await rt.api(FN, {method: 'POST', body: {action: 'name', cells}, singleFlight: false, timeoutMs: 45000});
  const names = (Array.isArray(v?.names) ? v.names : []).filter(n => Array.isArray(n) && CELL_RE.test(n[0] || '') && typeof n[1] === 'string').map(([c, n]) => [c, koPlace(n)]);
  return {names, left: Number.isInteger(v?.left) ? v.left : 0, more: v?.on === true && v.stopped !== true && v.left > 0};
}
/** 이름 바꾸기(합친 장소는 자리가 여럿): [[칸, 이름|null]…]을 넷씩 보내고 못 바꾼 칸들을 준다. */
export async function renamePlaces(rt, list) {
  const left = [...list], bad = [];
  const lane = async () => { for (let x; (x = left.shift());) { try { await rpc(rt, 'app_photo_place_rename', {p_cell: x[0], p_name: x[1] || null}); } catch { bad.push(x[0]); } } };
  await Promise.all([lane(), lane(), lane(), lane()]);
  return bad;
}
/** 폰 사진 위치(앱 다리). 옛 앱·PC·못 읽음 = null(원드라이브만 보인다). */
export async function readPhonePlaces(phone, hide) {
  if (!phone.canPlaces?.()) return null;
  try { return phoneAnswer(await phone.places(hide || {})); } catch { return null; }
}
