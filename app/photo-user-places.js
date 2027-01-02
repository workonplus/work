// 내가 넣은 위치(이슈 5619번, 설계 docs/design/photo-location.md 5절)의 서버 읽기·쓰기 한 곳. 기기 저장 없음. 막는 것은 서버다(주인 + full_app).
// 넣기는 1,000장씩 차례로. 서버는 한 줄이라도 안 되면 그 1,000장을 통째로 거절하므로, 다시 읽어 안 되는 사진만 빼고 한 번 더 넣는다.
// 답을 못 받은 묶음은 들어갔는지 알 수 없다 — 다시 읽어 실제로 들어간 것만 센다.
import {PUT_MAX, recentSpots, near} from './photo-noloc-model.mjs';

const PUT = '/rest/v1/rpc/app_photo_user_places_put', TABLE = '/rest/v1/app_photo_user_places';
const PAGE = 50, ROUNDS = 8;
const has = (e, code) => `${e?.message || ''} ${e?.code || ''} ${e?.details || ''} ${e?.body?.message || ''}`.includes(code);

/**
 * rows = [[번호, 위도|null, 경도|null]…], was(번호) → 넣기 전 내 위치 {lat, lon}|null, reread() → Map(번호 → {lat, lon, mine})(못 읽으면 던짐), step(들어간 수).
 * 답: {undo(되넣으면 처음으로 돌아가는 줄), doneIds, badIds, leftIds, unsureIds}
 */
export async function putPlaces(rt, rows, {was, reread, step = () => {}}) {
  const undo = [], doneIds = [], badIds = []; let leftIds = [], unsureIds = [];
  const done = back => { for (const b of back) { undo.push(b); doneIds.push(b[0]); } step(doneIds.length); };
  const send = async part => {
    const back = await rt.api(PUT, {method: 'POST', body: {p_rows: part}, singleFlight: false, timeoutMs: 45000});
    if (!Array.isArray(back) || back.length !== part.length) throw new Error('photo_places');
    done(back);
  };
  for (let i = 0; i < rows.length; i += PUT_MAX) {
    let part = rows.slice(i, i + PUT_MAX), error = null;
    try { await send(part); continue; } catch (e) { error = e; }
    let now = null; try { now = await reread(); } catch { /* 아래에서 가른다 */ }
    if (now && has(error, 'PHOTO_PLACES_NOT_ELIGIBLE')) {
      const ok = ([id, lat]) => { const p = now.get(id); return lat === null ? !!p?.mine : !!p && (p.mine || p.lat === null); };
      const bad = part.filter(r => !ok(r)); part = part.filter(ok);
      if (bad.length) { badIds.push(...bad.map(r => r[0])); if (!part.length) continue; try { await send(part); continue; } catch (e) { error = e; try { now = await reread(); } catch { now = null; } } }
    }
    // 거절(PHOTO_PLACES_…)은 아무것도 안 들어간 것이 분명하다. 그 밖(끊김·시간 넘김)은 읽은 값으로 가른다.
    if (!has(error, 'PHOTO_PLACES_')) {
      if (now) {
        const hit = ([id, lat, lon]) => { const p = now.get(id); return lat === null ? !!p && !p.mine : !!p?.mine && near(p, {lat, lon}); };
        done(part.filter(hit).map(([id]) => { const w = was(id); return [id, w?.lat ?? null, w?.lon ?? null]; })); part = part.filter(r => !hit(r));
      } else { unsureIds = part.map(r => r[0]); part = []; }
    }
    leftIds = [...part, ...rows.slice(i + PUT_MAX)].map(r => r[0]); break;
  }
  return {undo, doneIds, badIds, leftIds, unsureIds};
}

/** 최근 넣은 위치 몇 곳. 한꺼번에 넣은 사진은 시각이 같으므로 그 시각 앞으로 건너뛰며 읽는다. 못 읽으면 []. */
export async function readRecent(rt, max = 4) {
  const rows = []; let before = '';
  try {
    for (let i = 0; i < ROUNDS && recentSpots(rows, max).length < max; i++) {
      const got = await rt.api(`${TABLE}?select=lat,lon,updated_at&lat=not.is.null${before ? `&updated_at=lt.${encodeURIComponent(before)}` : ''}&order=updated_at.desc&limit=${PAGE}`, {singleFlight: false});
      if (!Array.isArray(got)) break;
      rows.push(...got); if (got.length < PAGE) break;
      before = got.at(-1).updated_at;
    }
  } catch { /* 최근 줄 없이 */ }
  return recentSpots(rows, max);
}
/** 사진 한 장에 내가 넣은 위치 {lat, lon} | null. 표가 아직 없거나 못 읽으면 던진다. */
export async function readOne(rt, id) {
  const got = await rt.api(`${TABLE}?select=lat,lon&item_id=eq.${encodeURIComponent(id)}&lat=not.is.null&limit=1`, {singleFlight: false});
  const r = Array.isArray(got) ? got[0] : null;
  return typeof r?.lat === 'number' && typeof r?.lon === 'number' ? {lat: r.lat, lon: r.lon} : null;
}
