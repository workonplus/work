// 투명 배경 옷 그림의 작은 사본(표 app_photo_thumbs, migration 20261219120000, 사용자 요청 2026-12-19 "작은 썸네일을 만들어 그걸 받게").
// 까닭: 구글은 배경이 투명한 그림을 줄여 주지 않아 목록이 한 장 약 900KB 원본을 받았다.
// - 식물 목록의 대표 사진도 같은 표를 쓴다(2026-12-19 사용자 결정, diary-data.js keep).
// - 같은 순간에 찾는 그림은 한 번에 묶어 읽는다(서버 함수·드라이브를 거치지 않음, 주인만 RLS).
// - 사본이 없으면 부르는 쪽이 원본을 받아 makeThumb으로 줄이고, 화면에 쓴 뒤 뒤에서 saveThumb으로 넣는다. 다음부터는 어느 기기든 작은 사본을 받는다.
// - 시트 그림은 같은 파일 id로 내용이 바뀐다. 그래서 줄 이름을 '파일 id--내용 지문'(thumbKey)으로 두어, 지문이 다른 사본은 절대 쓰지 않고 새로 만든다.
//   전에는 id 하나뿐이라, 옛 사본을 지운 직후 옛 지문을 든 화면·다른 기기가 옛 그림을 다시 넣으면 그대로 굳었다. id만 적힌 예전 줄은 새 사본을 넣을 때 지운다.
// - 쓰지 않게 된 줄은 dropThumbs로 치우고, 지문을 아직 모르는 것(예전 서버 함수)은 고친 시각으로 dropOldThumbs.
// 표가 없거나 읽지 못하면 사본 없이 원본 길로 간다(그림은 늘 보인다). 기기 저장 없음.
export const THUMB_EDGE = 640;
const TABLE = '/rest/v1/app_photo_thumbs', BATCH = 40, MAX_TEXT = 120000;
const wsOf = rt => rt.context.read()?.workspace?.id || '';
const inList = ids => `in.(${ids.map(encodeURIComponent).join(',')})`;
// 사본 줄의 이름. ver = 내용 지문(첨부처럼 내용이 안 바뀌는 그림은 없음 → 파일 id 그대로). 표가 받는 글자·길이를 넘으면 ''(사본 없이 원본 길로).
export const thumbKey = (fileId, ver = '') => { const key = ver ? `${fileId}--${ver}` : fileId; return key.length <= 128 ? key : ''; };

let gather = null; // {rt, ws, asks: Map(파일 id → [resolve])}
async function flush({rt, ws, asks}) {
  const ids = [...asks.keys()];
  for (let i = 0; i < ids.length; i += BATCH) {
    const part = ids.slice(i, i + BATCH); let rows = [];
    try { rows = await rt.api(`${TABLE}?workspace_id=eq.${ws}&file_id=${inList(part)}&select=file_id,image`, {singleFlight: false}); } catch { /* 사본 없이 원본 길로 */ }
    const got = new Map((Array.isArray(rows) ? rows : []).map(r => [r.file_id, r.image]));
    for (const id of part) { const blob = toBlob(got.get(id)); for (const done of asks.get(id)) done(blob); }
  }
}
export function findThumb(id, rt = window.KPTURuntime, {ver = ''} = {}) {
  const ws = wsOf(rt), fileId = thumbKey(id, ver); if (!ws || !fileId) return Promise.resolve(null);
  return new Promise(done => {
    if (!gather || gather.rt !== rt || gather.ws !== ws) { const mine = gather = {rt, ws, asks: new Map()}; queueMicrotask(() => { if (gather === mine) gather = null; void flush(mine); }); }
    const list = gather.asks.get(fileId) || []; list.push(done); gather.asks.set(fileId, list);
  });
}
function toBlob(text) {
  if (typeof text !== 'string' || !text) return null;
  try { return new Blob([Uint8Array.from(atob(text), c => c.charCodeAt(0))], {type: 'image/webp'}); } catch { return null; }
}
async function toText(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer()); let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}
// 줄인 WebP(투명 유지). 이 기기가 WebP를 못 만들면 null(받은 그림을 그대로 쓴다).
export async function makeThumb(blob) {
  try {
    const bitmap = await createImageBitmap(blob), scale = Math.min(1, THUMB_EDGE / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close?.();
    // 사진은 그림보다 커서, 표에 들어갈 크기가 될 때까지 조금씩 더 줄인다.
    let out = null; for (const q of [0.85, 0.7, 0.5]) { out = await new Promise(done => canvas.toBlob(done, 'image/webp', q)); if (out?.type !== 'image/webp') return null; if (out.size * 4 / 3 < MAX_TEXT - 4) break; }
    return out;
  } catch { return null; }
}
export async function saveThumb(fileId, blob, rt = window.KPTURuntime, ws = wsOf(rt), {ver = ''} = {}) {
  const image = await toText(blob), key = thumbKey(fileId, ver); if (!ws || !key || ws !== wsOf(rt) || image.length > MAX_TEXT) return false;
  await rt.api(`${TABLE}?on_conflict=workspace_id,file_id`, {method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: {workspace_id: ws, file_id: key, image}, singleFlight: false});
  if (ver) await dropThumbs([fileId], rt).catch(() => {}); // 지문 없이 적힌 예전 줄(무엇으로 만들었는지 모름)
  return true;
}
export async function dropThumbs(ids, rt = window.KPTURuntime) {
  const ws = wsOf(rt), list = [...new Set(ids)]; if (!ws) return 0;
  for (let i = 0; i < list.length; i += BATCH) await rt.api(`${TABLE}?workspace_id=eq.${ws}&file_id=${inList(list.slice(i, i + BATCH))}`, {method: 'DELETE', prefer: 'return=minimal', singleFlight: false});
  return list.length;
}
// pics = 시트를 읽을 때 함께 온 그림 [{id, time}]. 물을 파일만 묶어 묻는다(표 전체를 훑지 않음). 사본보다 나중에 고친 원본의 사본만 지운다.
export async function dropOldThumbs(pics, rt = window.KPTURuntime) {
  const ws = wsOf(rt), times = new Map((pics || []).filter(p => p?.id && Number.isFinite(Date.parse(p.time))).map(p => [p.id, Date.parse(p.time)]));
  if (!ws || !times.size) return 0;
  const ids = [...times.keys()], old = [];
  for (let i = 0; i < ids.length; i += BATCH) {
    const rows = await rt.api(`${TABLE}?workspace_id=eq.${ws}&file_id=${inList(ids.slice(i, i + BATCH))}&select=file_id,created_at`, {singleFlight: false});
    for (const r of Array.isArray(rows) ? rows : []) if (times.get(r.file_id) > Date.parse(r.created_at)) old.push(r.file_id);
  }
  return dropThumbs(old, rt);
}
