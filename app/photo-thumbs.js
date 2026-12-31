// 투명 배경 옷 그림의 작은 사본(표 app_photo_thumbs, migration 20261219120000, 사용자 요청 2026-12-19 "작은 썸네일을 만들어 그걸 받게").
// 까닭: 구글은 배경이 투명한 그림을 줄여 주지 않아 목록이 한 장 약 900KB 원본을 받았다.
// - 식물 목록의 대표 사진도 같은 표를 쓴다(2026-12-19 사용자 결정, diary-data.js keep).
// - 같은 순간에 찾는 그림은 한 번에 묶어 읽는다(서버 함수·드라이브를 거치지 않음, 주인만 RLS).
// - 사본이 없으면 부르는 쪽이 원본을 받아 makeThumb으로 줄이고, 화면에 쓴 뒤 뒤에서 saveThumb으로 넣는다. 다음부터는 어느 기기든 작은 사본을 받는다.
// - 시트 그림은 같은 파일 id로 내용이 바뀐다. 그래서 줄 이름을 '파일 id--내용 지문'(thumbKey)으로 두어, 지문이 다른 사본은 절대 쓰지 않고 새로 만든다.
//   전에는 id 하나뿐이라, 옛 사본을 지운 직후 옛 지문을 든 화면·다른 기기가 옛 그림을 다시 넣으면 그대로 굳었다. id만 적힌 예전 줄은 읽지 않는다.
//   예전 줄은 여기서 따로 지우지 않는다: 예전 판 앱이 함께 도는 동안 지우면 그 앱이 원본을 다시 받는다(docs/design/wardrobe-sheet.md '그림의 작은 사본').
// - 쓰지 않게 된 줄은 시트를 읽을 때 한 번에 묶어 dropThumbs로 치우고, 지문을 아직 모르는 것(예전 서버 함수)은 고친 시각으로 dropOldThumbs.
// 표가 없거나 읽지 못하면 사본 없이 원본 길로 간다(그림은 늘 보인다).
// - 다시 받지 않기(요청 4954): 한 번 받은 사본은 od-thumb-cache.js의 photo 칸(Cache Storage, 그 사람 것만)에 두고, 여기에 없는 것만 전과 같은 묶음으로 청한다.
//   그래서 처음 열 때 요청 수는 그대로이고 다시 열 때는 요청이 없다. 언제든 지워져도 되는 사본이고 기록은 계속 서버에만 있다.
//   ver(판)를 준 그림만 둔다: 시트 그림은 내용 지문, 첨부는 NOTE_VER(내용이 바뀌면 파일 id가 바뀜). 판을 모르는 그림은 늘 서버에 묻는다.
import './od-thumb-cache.js';
// 바깥 저장(이슈 #5560, docs/design/big-data-off-supabase.md 8·9절). mirror = 넣고 지울 때 바깥 저장도 같게(뒤에서, 실패해도 화면은 그대로). read = 받을 때 바깥 저장부터.
// read는 대조(store-copy check)가 이틀 깨끗한 뒤에 켠다. 되돌리기 = 다시 false.
export const STORE = {mirror: true, read: false};
const store = () => import('./photo-thumbs-store.js');
const mirror = (keys, rt) => { if (STORE.mirror && keys.length) void store().then(m => m.syncKeys(keys, rt)).catch(() => {}); };
// 사본의 긴 변: 목록용(옷 그림·사진·식물)은 목록 칸(약 130~190px × 화면 배율 2~3)에 맞는 480(서버 함수의 작은 그림과 같음). 입은 모습(wear·body)은 큰 칸에 겹쳐 그리므로 640.
// 첨부(식물)의 이미 저장한 640 사본은 그대로 쓴다.
export const THUMB_EDGE = 480, WORN_EDGE = 640;
export const NOTE_VER = 'note';
const isWorn = via => /wear|body/.test(via); // 무지티의 입은 그림(plain-wear)도
export const thumbEdge = via => isWorn(via) ? WORN_EDGE : THUMB_EDGE;
// 사본의 판: 첨부 = NOTE_VER, 시트 그림 = 내용 지문(모르면 ''), 입은 모습은 지문 뒤에 '-w' — 같은 파일을 두 크기로 써도 줄과 기기 사본이 따로다.
export const thumbVer = (via, ver) => !via ? ver || NOTE_VER : ver && isWorn(via) ? `${ver}-w` : ver;
const TABLE = '/rest/v1/app_photo_thumbs', BATCH = 40, MAX_TEXT = 120000;
const wsOf = rt => rt.context.read()?.workspace?.id || '';
const inList = ids => `in.(${ids.map(encodeURIComponent).join(',')})`;
// 사본 줄의 이름. ver = 시트 그림의 내용 지문. 내용이 안 바뀌는 첨부(NOTE_VER)와 지문을 모르는 그림은 파일 id 그대로. 표가 받는 글자·길이를 넘으면 ''(사본 없이 원본 길로).
export const thumbKey = (fileId, ver = '') => { const key = ver && ver !== NOTE_VER ? `${fileId}--${ver}` : fileId; return key.length <= 128 ? key : ''; };

const ownerOf = rt => { const c = rt.context.read(), user = c?.user?.id, ws = c?.workspace?.id; return user && ws ? `${user}:${ws}` : ''; };
let shelf = null, tidied = '';
function copies(owner) { // 이 기기의 사본 칸. 사람마다 처음 쓸 때 한 번 다른 사람 것·오래된 것·넘친 것을 치운다.
  shelf ||= globalThis.ODThumbCache.create({space: 'photo'});
  if (owner && tidied !== owner) {
    tidied = owner; const tidy = () => { if (tidied === owner) void shelf.prune(owner, {full: true}); };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(tidy, {timeout: 4000}); else tidy();
  }
  return shelf;
}
const SHELF_MS = 1500; // 사본 칸이 답하지 않으면(브라우저 고장) 기다리지 않고 서버로 간다
const within = work => { let timer; return Promise.race([work, new Promise(done => { timer = setTimeout(done, SHELF_MS, null); })]).finally(() => clearTimeout(timer)); };
const keepCopy = (rt, owner, fileId, ver, blob) => { if (owner && ver && owner === ownerOf(rt)) void copies(owner).put(owner, fileId, 'small', ver, blob); };
// 로그아웃·다른 사람으로 바뀜: 사본은 loader-v2.js가 모두 지운다(od-thumb-cache.js clearPhotos). 다 못 지워도 키에 주인이 들어 있어 다른 사람에게는 보이지 않는다.

let gather = null; // {rt, ws, asks: Map(사본 줄 이름 → [{id, done, ver, again}])}
async function flush({rt, ws, asks}) {
  const owner = ownerOf(rt), shelved = owner ? copies(owner) : null;
  const hand = (list, blob) => { const {id, ver} = list[0]; for (const a of list) a.done(blob); if (blob && list.every(a => a.ver === ver)) keepCopy(rt, owner, id, ver, blob); };
  await Promise.all([...asks].map(async ([key, list]) => {
    const {id, ver} = list[0];
    if (!shelved || !ver || list.some(a => a.ver !== ver)) return;
    if (list.some(a => a.again)) return void await within(shelved.remove(owner, id)); // 화면이 못 그린 사본: 버리고 서버 것을 받는다
    const had = await within(shelved.get(owner, id, 'small', ver));
    if (had && owner === ownerOf(rt)) { asks.delete(key); for (const a of list) a.done(had); }
  }));
  if (ws !== wsOf(rt)) { for (const list of asks.values()) for (const a of list) a.done(null); return; }
  // 바깥 저장에 없거나 답이 없는 것만 아래 전부터 있던 길로. 판을 모르는 그림은 묻지 않는다(지운 알림이 늦으면 옛 그림일 수 있다 — 판이 있으면 이름이 달라 섞이지 않는다).
  const known = STORE.read ? [...asks].filter(([, list]) => list[0].ver).map(([key]) => key) : [];
  if (known.length) {
    const got = await store().then(m => m.readKeys(known, rt)).catch(() => new Map());
    if (ws === wsOf(rt)) for (const [key, image] of got) { const blob = toBlob(image), list = asks.get(key); if (blob && list) { asks.delete(key); hand(list, blob); } }
  }
  if (ws !== wsOf(rt)) return void [...asks.values()].flat().forEach(a => a.done(null));
  const keys = [...asks.keys()];
  for (let i = 0; i < keys.length; i += BATCH) {
    const part = keys.slice(i, i + BATCH); let rows = [];
    try { rows = await rt.api(`${TABLE}?workspace_id=eq.${ws}&file_id=${inList(part)}&select=file_id,image`, {singleFlight: false}); } catch { /* 사본 없이 원본 길로 */ }
    const got = new Map((Array.isArray(rows) ? rows : []).map(r => [r.file_id, r.image]));
    for (const key of part) {
      hand(asks.get(key), toBlob(got.get(key)));
    }
  }
}
// ver: 그림의 판(없으면 이 기기에 두지 않음). again: 이 기기의 사본을 쓰지 않고 서버 것을 받는다.
export function findThumb(id, rt = window.KPTURuntime, {ver = '', again = false} = {}) {
  const ws = wsOf(rt), key = thumbKey(id, ver); if (!ws || !key) return Promise.resolve(null);
  return new Promise(done => {
    if (!gather || gather.rt !== rt || gather.ws !== ws) { const mine = gather = {rt, ws, asks: new Map()}; queueMicrotask(() => { if (gather === mine) gather = null; void flush(mine); }); }
    const list = gather.asks.get(key) || []; list.push({id, done, ver, again}); gather.asks.set(key, list);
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
export async function makeThumb(blob, edge = THUMB_EDGE) {
  try {
    const bitmap = await createImageBitmap(blob), scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close?.();
    // 사진은 그림보다 커서, 표에 들어갈 크기가 될 때까지 조금씩 더 줄인다.
    let out = null; for (const q of [0.85, 0.7, 0.5]) { out = await new Promise(done => canvas.toBlob(done, 'image/webp', q)); if (out?.type !== 'image/webp') return null; if (out.size * 4 / 3 < MAX_TEXT - 4) break; }
    return out;
  } catch { return null; }
}
export async function saveThumb(fileId, blob, rt = window.KPTURuntime, ws = wsOf(rt), {ver = ''} = {}) {
  const owner = ownerOf(rt);
  const image = await toText(blob), key = thumbKey(fileId, ver); if (!ws || !key || ws !== wsOf(rt) || image.length > MAX_TEXT) return false;
  await rt.api(`${TABLE}?on_conflict=workspace_id,file_id`, {method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: {workspace_id: ws, file_id: key, image}, singleFlight: false});
  keepCopy(rt, owner, fileId, ver, blob); mirror([key], rt);
  return true;
}
export async function dropThumbs(ids, rt = window.KPTURuntime) {
  const ws = wsOf(rt), list = [...new Set(ids)]; if (!ws) return 0;
  for (let i = 0; i < list.length; i += BATCH) await rt.api(`${TABLE}?workspace_id=eq.${ws}&file_id=${inList(list.slice(i, i + BATCH))}`, {method: 'DELETE', prefer: 'return=minimal', singleFlight: false});
  const owner = ownerOf(rt); if (owner && list.length) await within(copies(owner).remove(owner, list));
  mirror(list, rt);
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
