// PHOTO-출처 ①(요청함 10/30 17:30): 사진 메뉴 '폰 사진'의 앱 다리. 폰 앱(웹2 앱 0.3.9+) 안에서만 쓴다(PC·폰 브라우저는 없음).
// PHOTO-폰사진못읽음(10/30 23:58): 앱 0.4.0+는 실패 종류를 돌려준다(phoneFailure·phoneErrorText, photo-sources-model.mjs).
// - 다리(KPTUAppShell, 허용 Origin 최상위 화면에만 보임)에 'photos:hello'를 보내 접근 상태({access: full|partial|none, key, trash})를 받는다.
//   답이 오지 않으면(옛 앱) 폰 사진 아이콘을 그리지 않는다.
// - 목록·그림은 ./__phone/<열쇠>/… 를 fetch·<img src>로 받는다. 앱이 가로채 폰 사진첩에서 답하고 서버로 나가지 않는다(android-app PhoneMedia.kt).
//   열쇠는 메모리에만 있다(화면을 새로 열면 다시 받는다). 사진·목록은 이 화면 메모리에만 있고 기기·서버에 저장하지 않는다.
// - 처음 한 번 'photos:ask' = 안드로이드 사진 접근 허용 창(14+는 '고른 사진만'도). 지우기는 'photos:trash:<번호들>' = 폰 휴지통(시스템 확인 창).
// - PHOTO-폴더스위치(앱 0.4.1+, 상태에 hide·ops·manage): 목록·달·날·번호 읽기에 hide(끈 폰 폴더 JSON 배열)를 붙이면 앱이 그 폴더 사진을 뺀다.
//   폰 폴더 바꾸기는 'photos:op:{op,…}'(이름 바꾸기·폴더 옮기기·고른 사진 옮기기·폴더 지우기=폰 휴지통) → 'photos:done:{ok,count,error,path}'.
//   'photos:manage' = '미디어 관리 허용' 설정 화면(켜 두면 바꿀 때 매번 묻지 않음). 옛 앱(0.4.0 이하)은 hide를 모르므로 붙이지 않는다(400).
// - PHOTO-갤러리편집(앱 0.4.6+, 상태에 edit): 'photos:edit:{id}|{name,size,taken}' = 삼성 갤러리 편집기(없으면 고르기 창)로 넘김
//   → 'photos:edited:{ok,changed,error}'. 폰에 없는 사진은 'photos:save:begin|part|end'로 원본 바이트를 Pictures/노조+에 한 장 저장한 뒤 그 번호로 편집.
// - S48-17 [폰으로 되돌리기](앱 0.4.11+, 상태에 restore): 같은 save 길의 begin에 dir(원래 폰 폴더)·taken(원래 찍은 시각 ms)을 붙인다(동영상도).
// - S48-60 PHOTO-정보고치기(앱 0.4.15+, 상태에 meta): 'photos:meta:read:[번호]' → 'photos:meta:{ok,items,error}'(찍은 시각·위치·카메라·렌즈),
//   'photos:meta:write:{items:[{id,taken?,loc?}]}' → 수정 허락 창 한 번 → 'photos:metadone:{ok,count,failed,error}'(파일 EXIF + 사진첩 DATE_TAKEN).
// - PHOTOPICK(요청 4379번 ②, 앱 0.5.53+, 상태에 pick): 'photos:pick:{max,video}' = 폰 앱 사진 선택기 → 'photos:picked:{ok,items,missing,cancel,error}'.
//   items는 사진 메뉴 목록과 같은 한 장 모양(번호 = phoneId). 사진 바이트는 오지 않는다(미리보기는 element 길). 옛 앱·브라우저는 pickPhotos가 null.
// - 장소별 보기(이슈 5455번, 상태에 places): places 읽기·'photos:places:read' → 'photos:places:{loc,run,left,total}'. 약속은 docs/design/photo-more-features.md 4절 ⑤-2.
// - PHOTO-더하기 ⑤ 글자 꺼내기(요청 4180번, 앱 0.5.67+, 상태에 text): 'photos:text:<n>:id:<번호>' 또는 'photos:text:<n>:data:<base64>'(폰에 없는 사진 — 화면이 받은 그림)
//   → 'photos:textdone:{n,ok,text,error}'. 폰 안에서만 읽는다. 글은 돌려주기만 하고 어디에도 남기지 않는다.
import {phoneToItem, phoneFailure} from './photo-sources-model.mjs';
import {slotImg, slotBox, slotLoading} from './img-slot.js';
import {holdPhotoMaker} from './photo-share.js';
import {textDone} from './photo-text-model.mjs';
import {within, isLoadTimeout} from './load-deadline.js';
import {createOriginalCache, canShowOriginal, originalKey, ORIGINAL_IDLE} from './phone-original-model.mjs';

const BRIDGE = 'KPTUAppShell';
// LOAD-끝있는불러오기(S51-29): 앱이 __phone 읽기에 답하지 않으면 끝없이 기다렸다(회색 빈 줄만 남음). 목록·그림 읽기 한 번은 이 시간 안에 끝낸다.
export const PHONE_READ_MS = 25000;
// PHOTOPICK: 선택기에 머무는 시간(넉넉히 30분), 한 번에 고를 장수(앱 PhotoPickRules.PICK_MAX와 같게).
export const PICK_MS = 30 * 60 * 1000, PICK_MAX = 30;
const HELLO_MS = 1500, SCAN_MS = 800, TRASH_MS = 120000, OP_MS = 180000, HIDE_MAX = 80, META_READ_MS = 30000, META_WRITE_MS = 180000, META_MAX = 200, TEXT_MS = 45000, TEXT_BYTES = 8 * 1024 * 1024, TEXT_TRIES = 12, TEXT_AGAIN_MS = 800;
// 편집기에 머무는 시간(넉넉히 2시간), 받기 한 걸음 대기, 한 조각 바이트(base64로 512KB — 앱 한도 안), 받는 사진 한도(앱과 같게).
const EDIT_MS = 2 * 60 * 60 * 1000, SAVE_STEP_MS = 30000, SAVE_PART = 384 * 1024, SAVE_MAX = 60 * 1024 * 1024;
const SAVE_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif'];
// S48-17 [폰으로 되돌리기](앱 0.4.11+, 상태에 restore): 동영상도(앱과 같은 종류·한도).
const RESTORE_VIDEO = ['video/mp4', 'video/quicktime', 'video/3gpp', 'video/webm', 'video/x-matroska'], RESTORE_VIDEO_MAX = 500 * 1024 * 1024;

export function createPhonePhotos(win = globalThis.window) {
  const ua = /KPTUAndroid/i.test(win?.navigator?.userAgent || '');
  const bridge = win?.[BRIDGE];
  const usable = ua && !!bridge && typeof bridge.postMessage === 'function' && typeof bridge.addEventListener === 'function';
  let state = {known:false, access:'none', key:'', trash:false, hide:false, ops:false, manage:false, edit:false, restore:false, meta:false, pick:false, text:false, places:false};
  let helloWait = null, trashWait = null, opWait = null, editWait = null, saveWait = null, metaWait = null, metaDoneWait = null, pickWait = null, textWait = null, textNo = 0, peopleWait = null, peopleAt = null, peopleOld = false;
  const listeners = new Set(), placeListeners = new Set();
  const send = t => { try { bridge.postMessage(t); return true; } catch { return false; } };
  if (usable) {
    bridge.addEventListener('message', event => {
      const d = typeof event?.data === 'string' ? event.data : '';
      if (d.startsWith('people:state:')) {
        peopleAt = scanState(d.slice('people:state:'.length)); peopleOld = false;
        const w = peopleWait; peopleWait = null; w?.();
      } else if (d.startsWith('photos:state:')) {
        let v = null; try { v = JSON.parse(d.slice('photos:state:'.length)); } catch { return; }
        const access = ['full', 'partial', 'none'].includes(v?.access) ? v.access : 'none';
        const key = access !== 'none' && /^[A-Za-z0-9_-]{22,64}$/.test(v?.key || '') ? v.key : '';
        const changed = !state.known || !!state.off !== (v?.off === true) || state.access !== access || state.key !== key || state.manage !== (v?.manage === true);
        // S70-45: 플레이 판 앱은 사진 권한이 없어 off:true로 답한다 → '폰 사진' 아이콘·메뉴를 그리지 않는다(available false, 열쇠·기능 모두 꺼짐).
        const off = v?.off === true;
        state = off
          ? {known:true, off:true, access:'none', key:'', trash:false, hide:false, ops:false, manage:false, edit:false, restore:false, meta:false, pick:false, text:false, places:false}
          : {known:true, access:key ? access : 'none', key, trash:v?.trash === true, hide:v?.hide === true, ops:v?.hide === true && v?.ops === true, manage:v?.manage === true, edit:v?.edit === true, restore:v?.restore === true, meta:v?.meta === true, pick:v?.pick === true, text:v?.text === true, places:v?.places === true};
        helloWait?.(state); helloWait = null;
        if (changed) listeners.forEach(fn => { try { fn(state); } catch { /* 한 곳 실패가 다른 곳을 막지 않게 */ } });
      } else if (d.startsWith('photos:trashed:')) {
        let v = null; try { v = JSON.parse(d.slice('photos:trashed:'.length)); } catch { v = null; }
        const w = trashWait; trashWait = null;
        // S53-7(앱 0.5.4+): 못 한 이유 한 낱말(refused·none·old·failed). 옛 앱은 없음.
        w?.({ok:v?.ok === true, count:Number.isInteger(v?.count) ? v.count : 0, error:typeof v?.error === 'string' && /^[a-z]{1,20}$/.test(v.error) ? v.error : ''});
      } else if (d.startsWith('photos:edited:')) {
        let v = null; try { v = JSON.parse(d.slice('photos:edited:'.length)); } catch { v = null; }
        const w = editWait; editWait = null;
        w?.({ok:v?.ok === true, changed:v?.changed === true, error:typeof v?.error === 'string' ? v.error.slice(0, 20) : 'failed'});
      } else if (d.startsWith('photos:save:')) {
        let v = null; try { v = JSON.parse(d.slice('photos:save:'.length)); } catch { v = null; }
        const w = saveWait; saveWait = null;
        w?.({ok:v?.ok === true, step:String(v?.step || ''), id:/^\d{1,18}$/.test(v?.id || '') ? v.id : '', error:typeof v?.error === 'string' ? v.error.slice(0, 20) : 'failed'});
      } else if (d.startsWith('photos:meta:')) {
        let v = null; try { v = JSON.parse(d.slice('photos:meta:'.length)); } catch { v = null; }
        const w = metaWait; metaWait = null;
        w?.({ok:v?.ok === true, items:metaItems(v?.items), error:typeof v?.error === 'string' ? v.error.slice(0, 20) : 'failed'});
      } else if (d.startsWith('photos:metadone:')) {
        let v = null; try { v = JSON.parse(d.slice('photos:metadone:'.length)); } catch { v = null; }
        const w = metaDoneWait; metaDoneWait = null;
        w?.({ok:v?.ok === true, count:Number.isInteger(v?.count) ? v.count : 0, failed:(Array.isArray(v?.failed) ? v.failed : []).map(String).filter(x => /^\d{1,18}$/.test(x)).slice(0, META_MAX),
          error:typeof v?.error === 'string' ? v.error.slice(0, 20) : ''});
      } else if (d.startsWith('photos:picked:')) {
        let v = null; try { v = JSON.parse(d.slice('photos:picked:'.length)); } catch { v = null; }
        const w = pickWait; pickWait = null;
        w?.(pickedOf(v));
      } else if (d.startsWith('photos:textdone:')) {
        const got = textDone(d.slice('photos:textdone:'.length));
        if (!got || got.n !== textNo) return; // 앞 부탁의 늦은 답
        const w = textWait; textWait = null; w?.(got);
      } else if (d.startsWith('photos:places:')) {
        let v = null; try { v = JSON.parse(d.slice('photos:places:'.length)); } catch { return; }
        const got = {loc:v?.loc === true, run:v?.run === true, left:Number.isInteger(v?.left) && v.left > 0 ? v.left : 0, done:v?.run !== true};
        placeListeners.forEach(fn => { try { fn(got); } catch { /* 한 곳 실패가 다른 곳을 막지 않게 */ } });
      } else if (d.startsWith('photos:done:')) {
        let v = null; try { v = JSON.parse(d.slice('photos:done:'.length)); } catch { v = null; }
        const w = opWait; opWait = null;
        w?.({ok:v?.ok === true, count:Number.isInteger(v?.count) ? v.count : 0, error:typeof v?.error === 'string' ? v.error.slice(0, 20) : '',
          path:typeof v?.path === 'string' && v.path.length <= 255 ? v.path : null});
      }
    });
  }
  const base = () => win.document?.baseURI || win.location?.href;
  const url = path => new URL(`__phone/${state.key}/${path}`, base()).href;
  // PHOTO-폰사진못읽음: 실패하면 error.phone = {status, error(종류), detail(예외 클래스 이름)}. 화면 글은 phoneErrorText.
  const failure = info => Object.assign(new Error('phone_read_failed'), {phone:info});
  // 시간 안에 답이 없으면 그 요청을 끊고 '폰 앱이 답하지 않아요'(timeout)로 끝낸다. 답 읽기(json·blob)까지 같은 시간 안.
  const timedOut = () => failure(phoneFailure(0, '', {error:'timeout'}));
  async function read(u, signal) {
    try { return await win.fetch(u, {cache:'no-store', credentials:'omit', ...(signal ? {signal} : {})}); }
    catch (e) { if (signal?.aborted) throw timedOut(); throw failure(phoneFailure(0, '', {error:'unreached', detail:e?.name || ''})); }
  }
  const bounded = job => within(job, PHONE_READ_MS).catch(e => { throw isLoadTimeout(e) ? timedOut() : e; });
  async function refuse(r) {
    let body = ''; try { body = await r.text(); } catch { body = ''; }
    const info = phoneFailure(r.status, body.slice(0, 500));
    // 앱을 다시 켜 열쇠가 바뀌었으면 새 열쇠를 받아 둔다([다시]부터 맞는 열쇠).
    if (info.error === 'key') send('photos:hello');
    return failure(info);
  }
  async function getJson(path) {
    if (!state.key) throw new Error('phone_no_access');
    return bounded(async signal => {
      const r = await read(url(path), signal);
      if (!r.ok) throw await refuse(r);
      try { return await r.json(); } catch { if (signal?.aborted) throw timedOut(); throw failure(phoneFailure(r.status, '', {error:'answer'})); }
    });
  }
  const items = list => (Array.isArray(list) ? list : []).map(phoneToItem).filter(Boolean);
  // PHOTO-폰사진선명빨리(S73-139): 크게 보기 원본 보관함(이 화면 메모리만). 앱이 media/<번호>로 원본 파일 바이트를 그대로 흘려 준다(다시 압축 없음, 서버 안 거침).
  // 같은 사진을 다시 열면 다시 받지 않고, 앞뒤 사진은 크게 보기(photo-strip.js)가 미리 칸을 만들 때 이 보관함으로 받는다(넘기면 취소).
  const originals = createOriginalCache({fetchBlob:(key, signal) => {
    const id = key.split(':')[0];
    if (!state.key || !/^\d{1,18}$/.test(id)) return Promise.reject(new Error('phone_no_access'));
    return bounded(async limit => {
      const both = signal && limit && typeof globalThis.AbortSignal?.any === 'function' ? globalThis.AbortSignal.any([signal, limit]) : (signal || limit);
      const r = await read(url(`media/${id}`), both);
      if (!r.ok) throw await refuse(r);
      const blob = await r.blob();
      if (!/^image\//.test(blob.type || '')) throw failure(phoneFailure(r.status, '', {error:'answer'}));
      return blob;
    });
  }});
  // 끈 폰 폴더(앱 0.4.1+만). 빈 목록이면 붙이지 않는다.
  const hideOf = hide => (state.hide && Array.isArray(hide) ? hide.filter(x => typeof x === 'string' && x.length <= 255).slice(0, HIDE_MAX) : []);
  const withHide = (q, hide) => { const h = hideOf(hide); if (h.length) q.set('hide', JSON.stringify(h)); return q; };
  // 앱 다리로 한 장 넘기기: begin(모양) → part(384KB씩 base64) → end. 걸음마다 30초 안에 답이 없으면 실패.
  async function saveBytes(blob, head) {
    const step = text => new Promise(resolve => {
      let timer = null;
      const ok = v => { clearTimeout(timer); resolve(v); };
      saveWait?.({ok:false, step:'', id:'', error:'busy'});
      saveWait = ok;
      timer = setTimeout(() => { if (saveWait === ok) { saveWait = null; ok({ok:false, step:'', id:'', error:'failed'}); } }, SAVE_STEP_MS);
      if (!send(text)) { saveWait = null; ok({ok:false, step:'', id:'', error:'failed'}); }
    });
    let r = await step('photos:save:begin:' + JSON.stringify(head));
    if (!r.ok) return {ok:false, id:'', error:r.error || 'failed'};
    for (let at = 0; at < blob.size; at += SAVE_PART) {
      let part = '';
      try { part = base64(new Uint8Array(await blob.slice(at, at + SAVE_PART).arrayBuffer())); } catch { part = ''; }
      r = part ? await step('photos:save:part:' + part) : {ok:false, error:'failed'};
      if (!r.ok) { send('photos:save:cancel'); return {ok:false, id:'', error:r.error || 'failed'}; }
    }
    r = await step('photos:save:end');
    return r.ok && r.id ? {ok:true, id:r.id, error:''} : {ok:false, id:'', error:r.error || 'failed'};
  }
  // 답 하나 기다리기(앞 기다림은 busy로 끝낸다). 시간이 지나거나 보내지 못하면 fail.
  function waitOne(get, set, text, ms, fail, busy) {
    get()?.(busy);
    return new Promise(resolve => {
      let timer = null;
      const ok = v => { clearTimeout(timer); resolve(v); };
      set(ok);
      timer = setTimeout(() => { if (get() === ok) { set(null); ok(fail); } }, ms);
      if (!send(text)) { set(null); ok(fail); }
    });
  }
  const api = {
    get usable() { return usable; },
    // 앱이 답했다(0.3.9+) = 폰 사진 아이콘을 그린다.
    // S70-45: 플레이 판(off)은 '폰 사진'이 없다.
    available: () => usable && state.known && !state.off,
    state: () => state,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    hello() {
      if (!usable) return Promise.resolve(state);
      if (state.known) { send('photos:hello'); return Promise.resolve(state); }
      return new Promise(ok => {
        const prev = helloWait;
        helloWait = s => { prev?.(s); ok(s); };
        setTimeout(() => { if (helloWait) { const w = helloWait; helloWait = null; w(state); } }, HELLO_MS);
        if (!send('photos:hello')) { const w = helloWait; helloWait = null; w?.(state); }
      });
    },
    // 처음 한 번 '사진 접근 허용'(이미 허용했으면 시스템이 바로 돌려준다, 부분 허용이면 고른 사진을 다시 고르는 창).
    ask: () => (usable ? send('photos:ask') : false),
    // 한 쪽: {items, next(다음 offset 또는 null)}. before = 그 시각보다 앞에 찍은 것부터(찍은 날 최근 먼저만).
    // folder(PHOTO-출처모든칩) = 그 폰 폴더(relative_path) 바로 안 것만.
    async page({sort = 'taken_desc', filter = 'all', offset = 0, limit = 120, before = null, folder = null, hide = null} = {}) {
      const q = new URLSearchParams({sort, filter, offset:String(offset), limit:String(limit)});
      if (Number.isFinite(before) && before > 0) q.set('before', String(Math.floor(before)));
      if (typeof folder === 'string' && folder.length <= 255) q.set('folder', folder);
      withHide(q, hide);
      const d = await getJson(`page?${q}`);
      return {items:items(d?.items), next:Number.isInteger(d?.next) ? d.next : null};
    },
    // 사진 장소별 보기(이슈 5455번, 앱 새 판 — 상태에 places): 폰 안에 모아 둔 사진 위치. 좌표는 이 화면까지만 온다(서버로 보내지 않음).
    // 약속은 docs/design/photo-more-features.md 4절 ⑤-2 한 곳. 옛 앱은 canPlaces가 거짓이라 부르지 않는다.
    canPlaces: () => state.places && !!state.key,
    places: ({hide = null} = {}) => getJson(`places?${withHide(new URLSearchParams(), hide)}`),
    readPlaces: () => (state.places ? send('photos:places:read') : false),
    onPlaces: fn => { placeListeners.add(fn); return () => placeListeners.delete(fn); },
    // 번호로(별표·앨범). 폰에서 지워졌거나 허용 밖이면 빠진다. 500개씩.
    async byIds(ids, {hide = null} = {}) {
      const out = [];
      const want = [...new Set((ids || []).map(String).filter(id => /^\d{1,18}$/.test(id)))];
      for (let i = 0; i < want.length; i += 500) out.push(...items((await getJson(`ids?${withHide(new URLSearchParams({ids:want.slice(i, i + 500).join(',')}), hide)}`))?.items));
      return out;
    },
    // PHOTO-출처모든칩: 폰 폴더 목록 [{id(relative_path), name, count, cover(칸)}]. 옛 앱(0.3.9)은 이 읽기가 없어 null(폰 폴더 묶음만 안 보임).
    async folders() {
      let d;
      try { d = await getJson('folders'); }
      catch (err) { if (err?.phone && ((err.phone.status === 404 && !err.phone.error) || err.phone.error === 'bad_request')) return null; throw err; }
      return (Array.isArray(d?.folders) ? d.folders : []).map(f => {
        const cover = phoneToItem(f?.cover);
        return typeof f?.id === 'string' && f.id.length <= 255 && Number.isInteger(f?.count) && f.count > 0 && cover
          ? {id:f.id, name:String(f.name || '폰').slice(0, 255), count:f.count, cover} : null;
      }).filter(Boolean);
    },
    async months(filter = 'all', {hide = null} = {}) { const d = await getJson(`months?${withHide(new URLSearchParams({filter}), hide)}`); return d?.months && typeof d.months === 'object' ? d.months : {}; },
    async days(month, {filter = 'all', prefer = [], hide = null} = {}) {
      const q = withHide(new URLSearchParams({month, filter}), hide);
      const p = prefer.filter(id => /^\d{1,18}$/.test(String(id))).slice(0, 500);
      if (p.length) q.set('prefer', p.join(','));
      const d = await getJson(`days?${q}`);
      return d?.days && typeof d.days === 'object' ? d.days : {};
    },
    // 사람 묶기가 어디까지 훑었나(앱 0.5.72+): {done, total} 또는 null(모름·옛 앱). 앱 답이 늦으면 앞에 받은 값으로 끝낸다(옛 앱은 한 번만 기다린다).
    async scan() {
      if (!usable || !send('people:state') || peopleOld) return peopleAt;
      await new Promise(ok => { peopleWait?.(); peopleWait = ok; setTimeout(() => { if (peopleWait === ok) { peopleWait = null; peopleOld = !peopleAt; } ok(); }, SCAN_MS); });
      return peopleAt;
    },
    thumbUrl: (item, size = 'small') => (state.key ? url(`thumb/${item.phoneId}?s=${size === 'large' ? 'large' : 'small'}`) : ''),
    mediaUrl: item => (state.key ? url(`media/${item.phoneId}`) : ''),
    async blob(item, size = 'large') {
      if (!state.key) throw new Error('phone_no_access');
      return bounded(async signal => {
        const r = await read(api.thumbUrl(item, size), signal);
        if (!r.ok) throw await refuse(r);
        return r.blob();
      });
    },
    // 폰 휴지통으로(안드로이드 11+). 시스템 확인 창에서 [허용]하면 {ok:true, count}.
    trash(list) {
      const ids = (list || []).map(it => it.phoneId).filter(Boolean).slice(0, 200);
      if (!usable || !state.trash) return Promise.resolve({ok:false, count:0, error:'old'});
      if (!ids.length) return Promise.resolve({ok:false, count:0, error:'none'});
      trashWait?.({ok:false, count:0, error:'busy'});
      return new Promise(resolve => {
        let timer = 0;
        const ok = v => { clearTimeout(timer); resolve(v); };
        trashWait = ok;
        timer = setTimeout(() => { if (trashWait === ok) { trashWait = null; ok({ok:false, count:0, error:'timeout'}); } }, TRASH_MS);
        if (!send(`photos:trash:${ids.join(',')}`)) { trashWait = null; ok({ok:false, count:0, error:'failed'}); }
      });
    },
    // PHOTO-폴더스위치: 폰 폴더 바꾸기 하나(앱 0.4.1+, 안드로이드 11+). op = {op:'rename', from, name} | {op:'movefolder', from, into}
    // | {op:'move', ids:[phoneId], to} | {op:'trashfolder', from}. 답 {ok, count, error(refused·none·failed·old·busy), path(새 폴더 경로)}.
    folderOp(op) {
      if (!usable || !state.ops || !op || typeof op !== 'object') return Promise.resolve({ok:false, count:0, error:'old', path:null});
      let text = ''; try { text = JSON.stringify(op); } catch { text = ''; }
      if (!text || text.length > 60000) return Promise.resolve({ok:false, count:0, error:'failed', path:null});
      opWait?.({ok:false, count:0, error:'busy', path:null});
      return new Promise(resolve => {
        let timer = null;
        const ok = v => { clearTimeout(timer); resolve(v); };
        opWait = ok;
        timer = setTimeout(() => { if (opWait === ok) { opWait = null; ok({ok:false, count:0, error:'failed', path:null}); } }, OP_MS);
        if (!send('photos:op:' + text)) { opWait = null; ok({ok:false, count:0, error:'failed', path:null}); }
      });
    },
    // PHOTO-갤러리편집: 이 앱이 [편집]을 안다(0.4.6+). PC·브라우저·옛 앱은 false.
    canEdit: () => usable && state.known && state.edit,
    // 편집기로 넘기기. item = 폰 사진({phoneId}) 또는 원드라이브·구글 드라이브 사진({name, size_bytes, taken_at} — 같은 사진이 폰에 있으면 그것).
    // 답 {ok, changed(사진첩이 바뀜), error: none(폰에 없음)·busy·noapp·failed·old}.
    edit(item) {
      if (!api.canEdit() || !item || item.video) return Promise.resolve({ok:false, changed:false, error:'old'});
      const taken = Date.parse(item.taken_at || '');
      const target = item.kind === 'phone' && /^\d{1,18}$/.test(String(item.phoneId || '')) ? {id:String(item.phoneId)}
        : {name:String(item.name || '').slice(0, 255), size:Number.isInteger(item.size_bytes) && item.size_bytes > 0 ? item.size_bytes : 0, taken:Number.isFinite(taken) && taken > 0 ? taken : 0};
      if (!target.id && !target.name && !target.size) return Promise.resolve({ok:false, changed:false, error:'none'});
      editWait?.({ok:false, changed:false, error:'busy'});
      return new Promise(resolve => {
        let timer = null;
        const ok = v => { clearTimeout(timer); resolve(v); };
        editWait = ok;
        timer = setTimeout(() => { if (editWait === ok) { editWait = null; ok({ok:false, changed:false, error:'failed'}); } }, EDIT_MS);
        // S67-23: 갤러리 편집기로 잠깐 넘어가는 동안은 '자리 비움'이 아니다(feature-lock.js stepOut — 오래 떠나 있으면 원래대로 잠김).
        globalThis.window?.KPTUFeatureLock?.stepOut?.();
        if (!send('photos:edit:' + JSON.stringify(target))) { editWait = null; ok({ok:false, changed:false, error:'failed'}); }
      });
    },
    // 폰에 없는 사진의 원본(Blob)을 폰 사진첩 Pictures/노조+에 한 장 저장 → {ok, id(폰 사진 번호), error}. 바이트는 앱 다리로만(서버 안 거침).
    save(blob, name = '') {
      const type = saveType(blob?.type, name);
      if (!api.canEdit() || !blob || !SAVE_MIMES.includes(type) || !(blob.size > 0) || blob.size > SAVE_MAX) return Promise.resolve({ok:false, id:'', error:blob?.size > SAVE_MAX ? 'big' : 'type'});
      return saveBytes(blob, {name:String(name || '').slice(0, 255), mime:type, size:blob.size});
    },
    // S48-17: 이 앱이 [폰으로 되돌리기]를 안다(0.4.11+). PC·브라우저·옛 앱은 false.
    canRestore: () => usable && state.known && state.restore,
    // 원드라이브 원본(Blob)을 원래 폰 폴더(dir)·원래 찍은 시각(taken, ISO)으로 사진첩에 넣기 → {ok, id, error: type·big·failed·busy}.
    restore(blob, {name = '', dir = '', taken = ''} = {}) {
      const type = restoreType(blob?.type, name);
      const max = RESTORE_VIDEO.includes(type) ? RESTORE_VIDEO_MAX : SAVE_MAX;
      if (!api.canRestore() || !blob || !(SAVE_MIMES.includes(type) || RESTORE_VIDEO.includes(type)) || !(blob.size > 0)) return Promise.resolve({ok:false, id:'', error:'type'});
      if (blob.size > max) return Promise.resolve({ok:false, id:'', error:'big'});
      const t = Date.parse(taken || '');
      return saveBytes(blob, {name:String(name || '').slice(0, 255), mime:type, size:blob.size, dir:String(dir || '').slice(0, 255), ...(Number.isFinite(t) && t > 0 ? {taken:t} : {})});
    },
    // PHOTOPICK(앱 0.5.53+): 폰 앱 사진 선택기로 고를 수 있나. 사진 접근 허용이 있어야 번호를 찾으므로 접근 none이면 false(예전 파일 고르기 길).
    canPick: () => usable && state.known && !state.off && state.pick && state.access !== 'none',
    // 사진 선택기 열기 → {ok, items:[phoneToItem 모양 — phoneId·name·taken_at·mime·size_bytes…], missing(사진첩에 없어 못 찾은 장수), cancel, error}.
    // 고를 수 없는 곳(브라우저·옛 앱·접근 없음)은 null을 돌려준다 — 부르는 쪽은 예전 input file 길로 간다.
    // 사진 바이트는 받지 않는다. 미리보기는 api.element(item), 서버에는 폰 사진 번호(ms:<phoneId>)만.
    pickPhotos({max = PICK_MAX, video = false} = {}) {
      if (!api.canPick()) return null;
      const n = Number.isInteger(max) ? Math.min(PICK_MAX, Math.max(1, max)) : PICK_MAX;
      const fail = {ok:false, items:[], missing:0, cancel:false, error:'failed'}, busy = {...fail, error:'busy'};
      return waitOne(() => pickWait, f => { pickWait = f; }, 'photos:pick:' + JSON.stringify({max:n, video:video === true}), PICK_MS, fail, busy)
        .then(r => (r.items.length > n ? {...r, items:r.items.slice(0, n)} : r));
    },
    // PHOTO-더하기 ⑤: 이 앱이 [글자 꺼내기]를 안다(0.5.67+). PC·브라우저·옛 앱은 false → 메뉴 줄이 없다.
    canText: () => usable && state.known && !state.off && state.text,
    // 사진 한 장의 글 읽기 → {ok, text, error: none·big·busy·failed·old}. {phoneId} = 폰 사진(앱이 원본을 읽음), {blob} = 화면이 받은 그림.
    async readText({phoneId = '', blob = null} = {}) {
      const no = error => ({ok:false, text:'', error});
      if (!api.canText()) return no('old');
      const id = /^\d{1,18}$/.test(String(phoneId)) ? String(phoneId) : '';
      if (!id && !(blob?.size > 0)) return no('none');
      if (!id && blob.size > TEXT_BYTES) return no('big');
      const what = id ? `id:${id}` : `data:${base64(new Uint8Array(await blob.arrayBuffer()))}`;
      // 앱은 한 번에 한 장만 읽는다. 앞 사진(판을 닫은 것)을 아직 읽는 중이면 조금 뒤 다시 부탁한다. 새 부탁이 오면 앞 부탁은 'stale'로 끝난다.
      for (let left = TEXT_TRIES; ; left--) {
        const n = ++textNo;
        const got = await waitOne(() => textWait, f => { textWait = f; }, `photos:text:${n}:${what}`, TEXT_MS, no('failed'), no('stale'));
        if (got.error !== 'busy' || left <= 1) return got;
        await new Promise(ok => setTimeout(ok, TEXT_AGAIN_MS));
        if (n !== textNo) return no('stale');
      }
    },
    // S48-60: 이 앱이 [정보 고치기]를 안다(0.4.15+). PC·브라우저·옛 앱은 false.
    canMeta: () => usable && state.known && state.meta,
    // 찍은 시각·위치·카메라·렌즈 읽기(200장까지) → {ok, items:[{id, taken, lat, lon, make, model, lens, can}], error}.
    metaRead(ids) {
      const want = [...new Set((ids || []).map(String).filter(id => /^\d{1,18}$/.test(id)))].slice(0, META_MAX);
      if (!api.canMeta() || !want.length) return Promise.resolve({ok:false, items:[], error:'old'});
      return waitOne(() => metaWait, f => { metaWait = f; }, 'photos:meta:read:' + JSON.stringify(want), META_READ_MS, {ok:false, items:[], error:'failed'}, {ok:false, items:[], error:'busy'});
    },
    // 고치기(파일 EXIF + 사진첩 DATE_TAKEN). items = [{id, taken?(ms), loc?:{lat,lon}|null}] → {ok, count, failed:[번호], error}.
    metaWrite(items) {
      const list = (items || []).filter(x => /^\d{1,18}$/.test(String(x?.id || ''))).slice(0, META_MAX).map(x => ({id:String(x.id),
        ...(Number.isFinite(x.taken) ? {taken:Math.round(x.taken)} : {}), ...('loc' in x ? {loc:x.loc ? {lat:x.loc.lat, lon:x.loc.lon} : null} : {})}));
      if (!api.canMeta() || !list.length) return Promise.resolve({ok:false, count:0, failed:[], error:'old'});
      return waitOne(() => metaDoneWait, f => { metaDoneWait = f; }, 'photos:meta:write:' + JSON.stringify({items:list}), META_WRITE_MS, {ok:false, count:0, failed:[], error:'failed'}, {ok:false, count:0, failed:[], error:'busy'});
    },
    // '미디어 관리 허용' 설정 화면 열기(돌아오면 앱이 상태를 다시 알린다).
    manage: () => (usable && state.ops ? send('photos:manage') : false),
    // 사진 칸 하나(odPhotoElement와 같은 모양: span.diary-photo > img, 회색 칸 → 그림 → 못 받으면 ↻).
    element(item, size = 'small', {label = '', prio = -2} = {}) {
      const doc = win.document;
      const box = doc.createElement('span');
      box.className = 'diary-photo'; box.dataset.diaryPhoto = 'ph:' + item.phoneId;
      const img = doc.createElement('img');
      img.alt = label || '사진'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
      if (size === 'large' && canShowOriginal(item)) return originalElement(box, img, item, prio);
      if (size !== 'large') img.loading = 'lazy';
      const load = () => slotImg(box, img, api.thumbUrl(item, size), {retry:load});
      load();
      // PHOTO-폰앱공유: 넓은 화면 메뉴([사진 복사]·[정리함에 넣기])·옛 앱이 쓸 그림 바이트. 필요할 때 한 번만 앱 가로채기(__phone)로 받는다(서버로 나가지 않음).
      // 폰 앱 [공유]는 바이트 없이 번호만 넘긴다(app-share.js).
      holdPhotoMaker(box, () => api.blob(item, size === 'large' ? 'large' : 'small'));
      return box;
    },
    // 이 사진의 크게 보기가 원본을 띄우나(그러면 확대용 원본을 따로 받지 않는다 — photos.js hiresOf).
    showsOriginal: item => !!state.key && canShowOriginal(item),
    // 시험·진단용: 보관함 숫자(받은 수·다시 쓴 수·취소 수·보관 장수). 사진 내용·번호는 없다.
    originalStats: () => originals.stats(),
  };
  // 원본 칸: 회색 칸 → 원본(첫 그림부터 원본, 작은 그림을 거치지 않음). 원본을 못 받거나 못 그리면 예전 큰 그림(thumb large)으로 한 번 더.
  // photo-strip.js가 넘길 때마다 'photo-prio'(순서)를 보낸다: ORIGINAL_IDLE 이상(이제 안 볼 칸)이면 받기를 취소하고, 다시 가까워지면 다시 받는다.
  function originalElement(box, img, item, firstPrio) {
    const key = originalKey(item);
    let prio = Number.isFinite(firstPrio) ? firstPrio : -2, handle = null, mode = 'idle';
    box.dataset.phoneOriginal = '';
    // 원본이 떴거나 큰 그림 길로 바뀌면 풀린다([공유] 바이트 준비가 이것을 기다린다 — 원본을 받는 동안 큰 그림을 따로 만들게 하지 않음).
    let settle = null;
    const settled = new Promise(resolve => { settle = resolve; });
    const thumb = () => { mode = 'thumb'; delete box.dataset.phoneOriginal; settle(); slotImg(box, img, api.thumbUrl(item, 'large'), {retry:thumb}); };
    const load = () => {
      if (mode !== 'idle') return;
      mode = 'loading'; slotLoading(box);
      const h = handle = originals.want(key, prio);
      h.promise.then(src => {
        if (handle !== h) return;
        handle = null; ready = src;
        if (prio < 0) paint(); else mode = 'ready';
      }, error => {
        if (handle !== h) return;
        handle = null;
        if (error?.dropped) { mode = 'idle'; return; }
        thumb();
      });
    };
    // 메모리 아끼기: 원본(1200만 화소면 풀었을 때 약 48MB)은 보는 장·넘기는 쪽 다음 장(prio < 0)에만 그림으로 붙인다.
    // 나머지 미리 받은 장은 바이트만 보관함에 두고, 그 장이 가까워지면(photo-prio) 바로 붙인다(다시 받지 않음).
    let ready = '';
    function paint() {
      if (!originals.has(key)) { mode = 'idle'; load(); return; } // 보관함 한도로 이미 놓였으면 다시 받는다
      mode = 'shown'; slotImg(box, img, ready, {retry:again, onShown:settle, onFailed:() => { originals.forget(key); thumb(); }});
    }
    function again() { mode = 'idle'; load(); }
    box.addEventListener('photo-prio', e => {
      const p = Number(e.detail);
      if (!Number.isFinite(p)) return;
      prio = p;
      if (p >= ORIGINAL_IDLE) { if (mode === 'loading' && handle) { const h = handle; handle = null; mode = 'idle'; h.drop(); } return; }
      if (mode === 'idle') load(); else if (mode === 'ready' && p < 0) paint(); else handle?.prio(p);
    });
    if (prio < ORIGINAL_IDLE) load(); else slotBox(box);
    // [공유]·넓은 화면 메뉴: 받아 둔 원본 바이트를 그대로(없으면 예전 큰 그림).
    holdPhotoMaker(box, () => settled.then(() => originals.blob(key) || api.blob(item, 'large')));
    return box;
  }
  return api;
}
// PHOTOPICK: 앱 'photos:picked:' 답 모양 맞추기. 한 장은 사진 메뉴 목록과 같은 모양이라 phoneToItem으로 거른다(번호·시각이 이상하면 버림, 같은 번호 한 번).
export function pickedOf(v) {
  const seen = new Set();
  const items = (Array.isArray(v?.items) ? v.items : []).slice(0, PICK_MAX).map(phoneToItem)
    .filter(x => x && !seen.has(x.phoneId) && seen.add(x.phoneId));
  return {ok:v?.ok === true, items, missing:Number.isInteger(v?.missing) && v.missing >= 0 ? Math.min(v.missing, PICK_MAX) : 0, cancel:v?.cancel === true,
    error:typeof v?.error === 'string' && /^[a-z]{0,20}$/.test(v.error) ? v.error : 'failed'};
}
// S48-60: 앱 정보 답 한 장씩 모양 맞추기(번호·시각 없거나 이상하면 버림, 글은 80자).
const metaText = v => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').slice(0, 80) : '');
const metaNum = (v, lim) => (Number.isFinite(v) && Math.abs(v) <= lim ? v : null);
// 사람 묶기 훑은 장수 답. 'none'이거나 모양이 다르면 null.
export function scanState(text) {
  let v = null; try { v = JSON.parse(text); } catch { return null; }
  const ok = n => Number.isInteger(n) && n >= 0;
  return ok(v?.done) && ok(v?.total) && v.total > 0 ? {done:Math.min(v.done, v.total), total:v.total} : null;
}
export function metaItems(list) {
  return (Array.isArray(list) ? list : []).map(x => {
    if (!/^\d{1,18}$/.test(String(x?.id || '')) || !Number.isFinite(x?.taken)) return null;
    const lat = metaNum(x.lat, 90), lon = metaNum(x.lon, 180);
    return {id:String(x.id), taken:x.taken, lat:lat !== null && lon !== null ? lat : null, lon:lat !== null && lon !== null ? lon : null,
      make:metaText(x.make), model:metaText(x.model), lens:metaText(x.lens), can:x.can === true};
  }).filter(Boolean).slice(0, 200);
}
// 받을 그림 종류: Blob 종류가 그림이 아니면(서버 중계가 octet-stream 등) 이름 끝으로 고른다.
const EXT_MIME = {jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp', heic:'image/heic', heif:'image/heif', gif:'image/gif'};
export function saveType(type, name) {
  const t = String(type || '').toLowerCase().split(';')[0].trim();
  if (SAVE_MIMES.includes(t)) return t;
  return EXT_MIME[(/\.([A-Za-z0-9]{1,5})$/.exec(String(name || '')) || [])[1]?.toLowerCase()] || t;
}
// S48-17 되돌리기 종류: 그림 종류 판정 + 동영상(이름 끝으로도).
const VIDEO_EXT = {mp4:'video/mp4', mov:'video/quicktime', '3gp':'video/3gpp', webm:'video/webm', mkv:'video/x-matroska', m4v:'video/mp4'};
export function restoreType(type, name) {
  const t = String(type || '').toLowerCase().split(';')[0].trim();
  if (RESTORE_VIDEO.includes(t)) return t;
  const v = VIDEO_EXT[(/\.([A-Za-z0-9]{1,5})$/.exec(String(name || '')) || [])[1]?.toLowerCase()];
  return v && !SAVE_MIMES.includes(t) ? v : saveType(type, name);
}
// 바이트 → base64(32KB씩 글자로 바꿔 btoa).
export function base64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
let shared = null;
export const phonePhotos = () => (shared ||= createPhonePhotos());
