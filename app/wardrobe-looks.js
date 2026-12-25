// 옷장 코디 달력의 그날 사진·데일리룩 서버 길(요청 #5215, 설계 docs/design/wardrobe-looks.md). 새 저장소 없음: 그날 사진 = 홈 '오늘 사진'과 같은 읽기(home-day-fill.js), 후보 = 읽기 함수 app_day_looks,
// 표시 = 있는 사진 낱말 표(app_photo_words, 주인만 RLS)에 '데일리룩' 한 줄. 사진 자체·이름은 서버로 보내지 않는다. 기기 저장 없음.
import {LINK_DAYS, LOOK_WORD, cleanLooks, lookKey, lookPairs, lookRows, phoneIds, pickRow} from './wardrobe-looks-model.mjs';
import {wordTarget} from './photo-words-model.mjs';

const WORDS = '/rest/v1/app_photo_words?on_conflict=workspace_id,source,item_key,word', none = () => ({days: new Map(), photos: []});
const put = (rt, rows) => rt.api(WORDS, {method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: rows, singleFlight: false});
const wsOf = rt => rt?.context?.read?.()?.workspace?.id || null;
const appPhone = async () => { const {phonePhotos} = await import('./phone-photos.js'), phone = phonePhotos(); return phone.usable && (await phone.hello().catch(() => null))?.key ? phone : null; };

// 후보가 있는 날과 장수(photos = true면 사진 열쇠까지). 함수가 아직 없으면(적용 전) 이번 접속에서는 다시 묻지 않고 빈 답.
let unknown = false;
export async function readLooks(rt, {from, to}, photos = false) {
  if (unknown) return none();
  try { return cleanLooks(await rt.api('/rest/v1/rpc/app_day_looks', {method: 'POST', body: {p_from: from, p_to: to, p_photos: photos}, singleFlight: false})); }
  catch (error) { if (error?.status === 404) { unknown = true; return none(); } throw error; }
}

// 그날 사진 한 줄: [{kind, source, key, day, taken_at, …, look?}]. alive()가 거짓이 되면 null. 후보를 못 읽어도 사진은 보인다.
export async function readDayRow(day, rt, {alive = () => true} = {}) {
  const {readDayPhotos} = await import('./home-day-fill.js');
  const [got, looks] = await Promise.all([readDayPhotos(day, rt, {alive, wait: true, diary: false, allSources: true}), readLooks(rt, {from: day, to: day}, true).catch(none)]);
  if (!got || !alive()) return null;
  const ranks = new Map(looks.photos.map(p => [lookKey(p.s, p.k), p.r])), items = got.items.filter(i => i.kind === 'od' || i.kind === 'phone');
  // 후보 낱말은 폰 사진에 붙어 있다. 폰 앱이면 같은 원드라이브 사진을 그 자리에서 찾고, PC에서도 보이게 적어 둔다.
  const shown = new Set(items.map(i => lookKey(i.source, i.key))), miss = looks.photos.filter(p => p.s === 'phone' && !shown.has(lookKey(p.s, p.k)));
  if (miss.length) try {
    const phone = await appPhone(), pairs = phone ? lookPairs(await phone.byIds(phoneIds(miss)), items.filter(i => i.kind === 'od')) : [];
    for (const {phone: p, od} of pairs) ranks.set(lookKey('onedrive', od.key), Math.max(ranks.get(lookKey('onedrive', od.key)) || 0, ranks.get(lookKey('phone', p.key)) || 0));
    const rows = lookRows(wsOf(rt), pairs); if (rows.length) void put(rt, rows).catch(() => {});
  } catch { /* 폰 사진첩을 못 읽음: 추천 표시만 덜 붙는다 */ }
  return alive() ? pickRow(items, {starred: got.starred, ranks}) : null;
}
// 고른 사진 한 장 → 올릴 파일(긴 변 1600 그림, 원본은 받지 않는다). 찍은 때는 파일 시각으로 넘긴다.
export async function dayPhotoFile(item, rt) {
  let blob;
  if (item.kind === 'phone') { const {phonePhotos} = await import('./phone-photos.js'); blob = await phonePhotos().blob(item, 'large'); }
  else { const {odPhotoBlob} = await import('./diary-onedrive.js'); blob = await odPhotoBlob(rt, item.key, 'large'); }
  if (!blob?.size) throw new Error('photo');
  const at = Date.parse(item.taken_at || '');
  return new File([blob], 'photo.jpg', {type: blob.type || 'image/jpeg', ...(Number.isFinite(at) ? {lastModified: at} : {})});
}
export async function dayPhotoElement(item, rt) {
  if (item.kind === 'phone') { const {phonePhotos} = await import('./phone-photos.js'); return phonePhotos().element(item, 'small', {label: ''}); }
  const {odPhotoElement} = await import('./diary-onedrive.js'); return odPhotoElement(item, 'small', {label: '', link: false, rt});
}
// 그날 입은 옷으로 고른 사진: '데일리룩'을 적어 다음 추천의 본보기가 되게 한다. 덤이라 못 적어도 기록은 그대로다.
export async function markLook(item, noteId, rt) {
  const t = wordTarget(item), ws = wsOf(rt); if (!t || !ws) return;
  await put(rt, [{workspace_id: ws, source: t.source, item_key: t.key, word: LOOK_WORD, origin: 'auto', label: `wear:${noteId}`, score: null, taken_day: t.day}]).catch(() => {});
}
// 폰 앱에서만: 아직 잇지 않은 폰 후보를 같은 원드라이브 사진에 옮겨 적는다(PC에서도 추천이 보이게). 달 목록은 받아 둔 것을 쓰고, 이을 것이 없으면 아무것도 읽지 않는다.
export async function linkLooks(rt, {from, to}, {alive = () => true} = {}) {
  const ws = wsOf(rt), same = () => alive() && wsOf(rt) === ws; if (!ws || !same()) return 0;
  const phone = await appPhone(); if (!phone || !same()) return 0;
  const want = (await readLooks(rt, {from, to}, true)).photos.filter(p => p.s === 'phone' && !p.l); if (!want.length || !same()) return 0;
  const od = await import('./diary-onedrive.js'), status = await od.odStatusCached(rt); if (!status?.connected || !status?.folder || !same()) return 0;
  const phones = await phone.byIds(phoneIds(want)); let linked = 0;
  for (const month of [...new Set(want.map(p => p.d.slice(0, 7)))]) {
    if (!same()) return linked;
    const [y, m] = [Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1], list = await (od.odWarmMonthKept(rt, y, m) || od.odPhotos(rt, y, m)); if (!same()) return linked;
    const items = Object.entries(list?.days || {}).flatMap(([day, photos]) => photos.map(p => ({...p, key: p.id, day}))), rows = lookRows(ws, lookPairs(phones.filter(p => p.day.startsWith(month)), items));
    if (rows.length) { await put(rt, rows); linked += rows.length; }
  }
  return linked;
}
// 폰 앱을 켠 뒤 한 번(photo-twin-words.js가 식물 낱말 잇기 뒤에 부른다): 최근 31일. 생활 기능이 없는 계정은 묻지 않는다.
export async function linkRecentLooks(rt, options) {
  const {hasFeature} = await import('./my-features.js'), {seoulDateKey, addSeoulDays} = await import('./meeting-time.js');
  if (!(await hasFeature(rt, 'life'))) return 0;
  const to = seoulDateKey(new Date()); return linkLooks(rt, {from: seoulDateKey(addSeoulDays(to, -LINK_DAYS)), to}, options);
}
