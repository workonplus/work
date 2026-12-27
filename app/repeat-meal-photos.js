// MEALPHOTO(요청 4344, 설계 docs/design/repeat-tracks.md 18절, DB 20261213120000_repeat_meal_photo_goal): 식사 기록 사진 남기기·그리기·크게 보기 한 곳.
// - PHOTOSPEED(요청 4379): 고르는 즉시 칸에 미리보기, 남기기는 뒤에서 장마다(keepEach, 일기 길 2~3장 함께) — repeat-meal.js가 칸 상태를 쥔다.
//   폰 앱 0.5.53+는 폰 앱 사진 선택기(phone-photos.js pickPhotos)로 고르고 그 번호를 바로 가리킨다(사진첩 훑기 없음).
// - 남기기(keepPhotos): 폰 앱이면 고른 파일을 폰 사진첩(최근 사진부터 몇 쪽)과 이름·크기로 맞춰(photo-sources-model.mjs sameMedia) 그 폰 사진 번호만
//   가리킨다({src:'ph'} — 다시 올리지 않음, 바이트가 서버로 가지 않음). 최근 쪽에 없으면 찍은 때 근처 쪽도 본다(TODAYPHOTO).
//   못 찾은 사진·폰 밖 사진은 기존 일기 사진 길
//   (diary-send.js putPhotosInDiary = basket-files, 주인만)로 그날 일기에 올리고 그 첨부를 가리킨다({src:'att', id:'<노트 id>:<파일 id>'}). 새 저장소 없음.
// - 그리기(picsHtml + mountPics): 기록 줄 아래 작은 사진 칸(공용 .act-photo-thumb). 그림은 기존 부품(폰 = phone-photos.js element,
//   일기 = diary-data.js photoElement)이 그린다. 다시 그려도 같은 그림 칸을 옮겨 붙여 깜박이지 않는다.
//   폰 사진을 폰 밖(PC·폰 브라우저)에서 보면 그림 대신 '폰' 칸(사진 화면의 폰 사진 규칙과 같다 — 폰 사진은 폰 앱에서만).
// - 크게 보기(openPics): 공용 photo-view.js openDocumentPhotoView(여러 장이면 넘기기).
// 기기 저장 없음. 모듈은 쓸 때만 불러온다(홈 첫 화면에 붙지 않게).
import {photoRefs, attRef, attId, photoValue, MEAL_PHOTO_REFS_MAX} from './repeat-meal-model.mjs';
import {sameMedia} from './photo-sources-model.mjs';

const PHONE_PAGES = 3, PHONE_PAGE = 200, NEAR_MS = 86400000;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const phoneApi = () => import('./phone-photos.js').then(m => m.phonePhotos());
const LABEL = '식사 사진';

// 폰 앱에서 고른 파일 → 같은 폰 사진의 번호(못 찾으면 null). 폰 앱이 아니거나 사진첩을 못 읽으면 모두 null(폰 밖과 같은 길).
export async function phoneIds(files, {phone = null} = {}) {
  const out = files.map(() => null);
  try {
    const p = phone || await phoneApi();
    if (!p?.usable) return out;
    const s = await p.hello();
    if (!s?.key || s.off) return out;
    const want = files.map(f => ({name: String(f?.name || ''), size_bytes: Number(f?.size) || 0, video: false, taken_at: null}));
    let offset = 0;
    for (let n = 0; n < PHONE_PAGES && out.some(x => !x); n++) {
      const page = await p.page({sort: 'taken_desc', offset, limit: PHONE_PAGE});
      for (const it of page.items || []) {
        want.forEach((w, i) => { if (!out[i] && !out.includes(it.phoneId) && sameMedia(w, it)) out[i] = it.phoneId; });
      }
      if (!Number.isInteger(page.next)) break;
      offset = page.next;
    }
    // TODAYPHOTO(요청 4377): 최근 몇 쪽에 없는 옛 사진은 원본에서 꺼낸 찍은 때(EXIF·파일 시각, photo-taken-model.mjs) 근처 한 쪽을 더 본다
    // (그 시각 하루 뒤보다 앞에 찍은 것부터). 그래도 못 찾을 때만 일기 길 — 옛 사진이 오늘 일기 사진으로 들어가는 일을 줄인다.
    const {fileTakenAt} = await import('./photo-taken-model.mjs');
    const looked = new Set();
    for (const [i, f] of files.entries()) {
      if (out[i]) continue;
      const ms = Date.parse(await fileTakenAt(f) || '');
      if (!Number.isFinite(ms)) continue;
      const before = ms + NEAR_MS;
      if (looked.has(before)) continue;
      looked.add(before);
      const page = await p.page({sort: 'taken_desc', before, limit: PHONE_PAGE});
      for (const it of page.items || []) {
        want.forEach((w, j) => { if (!out[j] && !out.includes(it.phoneId) && sameMedia(w, it)) out[j] = it.phoneId; });
      }
    }
  } catch { /* 사진첩을 못 읽음 → 일기 길 */ }
  return out;
}

// PHOTOSPEED(요청 4379 ①③): 일기 길로 장마다 남기기. known[i]가 있는 장(폰 사진 번호)은 건너뛰고, 나머지는 일기 길로
// 함께(최대 3장, diary-data.js DIARY_PARALLEL_MAX) 올리며 한 장 끝날 때마다 onEach(고른 순서 번호, 가리키기 | null=못 남김).
// shrink: 미리 줄여 둔 사본을 돌려주는 함수(AI에 보낸 것과 같은 1280px 사본 — 원본을 다시 줄이지 않는다). 없으면 일기 기본 줄이기.
export async function keepEach(files, day, {rt = window.KPTURuntime, known = [], shrink = null, put = null, onEach = () => {}} = {}) {
  const rest = files.map((f, i) => ({f, i})).filter(x => x.f && !known[x.i]);
  if (!rest.length) return;
  const got = new Set();
  const hit = (k, note, file) => { if (got.has(k) || !note || !file) return; got.add(k); onEach(rest[k].i, {src: 'att', id: attId(note, file)}); };
  try {
    const send = put || (await import('./diary-send.js')).putPhotosInDiary;
    // 끝·실패 알림은 식사 줄이 스스로(하단 '올림' 알림 없음)
    const r = await send(rest.map(x => x.f), {rt, day, ownEnd: true, parallel: 3, onAdded: (k, file, note) => hit(k, note, file), ...(shrink ? {shrink} : {})});
    rest.forEach((_, k) => hit(k, r?.note, r?.added?.[k])); // 한 장씩 알림을 주지 않는 길(옛 모양 답)도 같은 결과
  } catch { /* 아래에서 못 남긴 장으로 */ }
  rest.forEach((x, k) => { if (!got.has(k)) onEach(x.i, null); });
}

// 사진 남기기 한 번에 → {photo(기록 줄 photo 칸 값, 없으면 null), failed(못 남긴 장 수)}. 폰 사진은 올리지 않는다.
export async function keepPhotos(files, day, {rt = window.KPTURuntime, phone = null, put = null, shrink = null} = {}) {
  const list = [...(files || [])].slice(0, MEAL_PHOTO_REFS_MAX);
  if (!list.length) return {photo: null, failed: 0};
  const ids = await phoneIds(list, {phone});
  const refs = list.map((_, i) => (ids[i] ? {src: 'ph', id: ids[i]} : null));
  let failed = 0;
  await keepEach(list, day, {rt, known: refs.slice(), put, shrink, onEach: (i, ref) => { if (ref) refs[i] = ref; else failed++; }});
  return {photo: photoValue(refs.filter(Boolean)), failed};
}

// 기록 줄 사진 칸 글(그림은 mountPics가 붙인다). 칸 크기는 처음부터 고정(그림이 와도 자리 안 바뀜).
export function picsHtml(entryId, photo) {
  const refs = photoRefs(photo);
  if (!refs.length) return '';
  // 칸마다 ✕ 하나(일기 사진 칸의 빼기 ×와 같은 모양, aria '사진 N 빼기'). 눌러도 폰 원본·올린 파일은 그대로, 가리키기만 뺀다.
  return `<span class="hrp-meal-pics" role="group" aria-label="사진 ${refs.length}장">${refs.map((r, i) => `<span class="hrp-meal-pic-cell"><button type="button" class="icon-btn act-photo-thumb hrp-meal-pic" data-meal-pic="${esc(entryId)}" data-pic-i="${i}" data-pic-key="${esc(`${r.src}:${r.id}`)}" aria-label="${LABEL} ${i + 1} 크게 보기"></button><button type="button" class="icon-btn hrp-meal-pic-x" data-meal-pic-x="${esc(entryId)}" data-pic-i="${i}" aria-label="${LABEL} ${i + 1} 빼기" title="사진 빼기">×</button></span>`).join('')}</span>`;
}

// 그림 칸 하나. 폰 사진을 폰 밖에서 보면 null(→ '폰' 칸). 일기 첨부 열쇠가 틀리면 null.
async function picElement(ref, size) {
  if (ref.src === 'ph') {
    const phone = await phoneApi();
    if (!phone.usable) return null;
    const s = await phone.hello();
    if (!s?.key) return null;
    return phone.element({kind: 'phone', phoneId: ref.id}, size, {label: LABEL});
  }
  if (ref.src === 'att') {
    const a = attRef(ref.id); if (!a) return null;
    const {photoElement} = await import('./diary-data.js');
    return photoElement({id: a.note}, {drive_file_id: a.file, file_name: LABEL, mime_type: 'image/jpeg'}, size, {label: LABEL, link: size === 'large'});
  }
  return null;
}
const refOfKey = key => { const i = String(key || '').indexOf(':'); return i > 0 ? {src: key.slice(0, i), id: key.slice(i + 1)} : null; };
const nodes = new Map(); // 'src:id' → 그린 그림 칸(다시 그린 줄로 옮겨 붙인다)

// 그린 뒤 부른다(home-repeat.js draw·paintSheet). 아직 그림이 없는 칸만 채운다.
export function mountPics(root) {
  const slots = [...(root?.querySelectorAll?.('[data-meal-pic]:not([data-pic-on])') || [])];
  if (!slots.length) return;
  for (const b of slots) b.dataset.picOn = '';
  void (async () => {
    for (const b of slots) {
      const key = b.dataset.picKey, ref = refOfKey(key);
      if (!ref) continue;
      let el = nodes.get(key);
      if (el?.isConnected) el = null; // 같은 사진이 다른 칸(홈 칸·시트 칸)에 이미 붙어 있으면 새로
      if (!el) {
        try { el = await picElement(ref, 'small'); } catch { el = null; }
        if (!el) { b.dataset.ext = ref.src === 'ph' ? '폰' : '사진'; if (ref.src === 'ph') b.title = '폰에 있는 사진이에요. 폰 앱에서 보여요.'; continue; }
        if (!nodes.get(key)?.isConnected) nodes.set(key, el);
      }
      if (b.isConnected) b.append(el);
    }
  })();
}

// 크게 보기: 누른 사진부터, 여러 장이면 넘기기. 폰 사진을 폰 밖에서 누르면 안내 칸.
export async function openPics(photo, at = 0, trigger = null) {
  const refs = photoRefs(photo);
  if (!refs[at]) return false;
  const [{openDocumentPhotoView}, phone, diary] = await Promise.all([import('./photo-view.js'), refs.some(r => r.src === 'ph') ? phoneApi() : null,
    refs.some(r => r.src === 'att') ? import('./diary-data.js') : null]);
  const phoneOn = !!phone?.usable && !!(await phone.hello())?.key;
  const note = text => { const box = document.createElement('span'); box.className = 'diary-photo hrp-meal-pic-away'; box.textContent = text; return box; };
  const make = ref => {
    if (ref.src === 'ph') return phoneOn ? phone.element({kind: 'phone', phoneId: ref.id}, 'large', {label: LABEL}) : note('폰에 있는 사진이에요. 폰 앱에서 볼 수 있어요.');
    const a = ref.src === 'att' ? attRef(ref.id) : null;
    return a && diary ? diary.photoElement({id: a.note}, {drive_file_id: a.file, file_name: LABEL, mime_type: 'image/jpeg'}, 'large', {label: LABEL}) : note('사진을 찾지 못했어요.');
  };
  const itemOf = i => { const shown = refs.length > 1 ? `${LABEL} ${i + 1}` : LABEL; return {file: {name: shown}, make: () => ({shown, box: make(refs[i])})}; };
  return openDocumentPhotoView({...itemOf(at), trigger, nav: refs.length > 1 ? {count: refs.length, index: at, item: itemOf} : null});
}
