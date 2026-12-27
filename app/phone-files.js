// FILES-통합 3단계(S49-51, 사용자 결정 H-1·H-7): [파일] '이 폰' 저장 공간의 앱 다리. 폰 앱(웹2 앱 0.5.0+) 안에서만 쓴다(PC·폰 브라우저는 없음).
// - 다리(KPTUAppShell, 허용 Origin 최상위 화면에만 보임)에 'pfiles:hello'를 보내 {can, all, key}를 받는다. 답이 없으면(옛 앱) '이 폰'을 그리지 않는다.
// - 'pfiles:ask' = 안드로이드 설정 '모든 파일 접근 허용' 화면(사용자가 한 번 켬). 앱이 돌아오면 상태를 다시 보낸다.
// - 목록·원본·작은 그림은 ./__phone/<열쇠>/files/{list|raw|thumb} 를 fetch한다. 앱이 가로채 폰 안에서 답하고 서버로 나가지 않는다(android-app PhoneFiles.kt).
//   열쇠는 메모리에만(화면을 새로 열면 다시 받는다). 폰 파일 목록은 이 화면 메모리에만 있고 기기·서버에 저장하지 않는다.
// - 실패는 Error('phone_<종류>')(files-model errorText가 한 줄로 바꾼다). 로그에 파일 이름·경로를 남기지 않는다.
import {phoneState, phoneListPage, phonePathOk, phoneDone, phoneSaved, phoneTrashList, PHONE_SAVE_MAX, PHONE_PAGE, PHONE_LIST_MAX} from './phone-files-model.mjs';
import {within, isLoadTimeout} from './load-deadline.js';

const BRIDGE = 'KPTUAppShell';
const HELLO_MS = 1500;
// 쓰기 답 기다림: 새 폴더·이름 30초, 휴지통 3분(시스템 확인 창), 받기 한 걸음 30초. 한 조각 384KB(base64 512KB — 앱 한도 안).
const OP_MS = 30000, TRASH_MS = 180000, SAVE_STEP_MS = 30000, SAVE_PART = 384 * 1024;
// PHONE-폴더휴지통: 앱 휴지통 목록 15초, 영구 삭제·모두 비우기 2분(파일이 많은 폴더).
const TRASH_LIST_MS = 15000, PURGE_MS = 120000;

const GET_MS = 25000;
export function createPhoneFiles(win = globalThis.window) {
  const ua = /KPTUAndroid/i.test(win?.navigator?.userAgent || '');
  const bridge = win?.[BRIDGE];
  const usable = ua && !!bridge && typeof bridge.postMessage === 'function' && typeof bridge.addEventListener === 'function';
  let state = {known: false, can: false, all: false, key: ''};
  let helloWait = null, opWait = null, saveWait = null;
  // 앱 휴지통 목록 답은 보낸 차례대로 온다(앱 쓰기 줄 하나) — 여러 번 부르면 차례로 기다린다(앞 부름을 버리지 않게).
  const trashWaits = [];
  const listeners = new Set();
  const send = t => { try { bridge.postMessage(t); return true; } catch { return false; } };
  if (usable) {
    bridge.addEventListener('message', event => {
      const d = typeof event?.data === 'string' ? event.data : '';
      const done = phoneDone(d);
      if (done) { const w = opWait; opWait = null; w?.(done); return; }
      const tl = phoneTrashList(d);
      if (tl) { trashWaits.shift()?.(tl); return; }
      const saved = phoneSaved(d);
      if (saved) { const w = saveWait; saveWait = null; w?.(saved); return; }
      const v = phoneState(d);
      if (!v) return;
      const changed = !state.known || state.all !== v.all || state.key !== v.key || state.can !== v.can;
      state = v;
      helloWait?.(state); helloWait = null;
      if (changed) listeners.forEach(fn => { try { fn(state); } catch { /* 한 곳 실패가 다른 곳을 막지 않게 */ } });
    });
  }
  const base = () => win.document?.baseURI || win.location?.href;
  const url = (what, q) => { const u = new URL(`__phone/${state.key}/files/${what}`, base()); for (const [k, v] of Object.entries(q || {})) u.searchParams.set(k, v); return u.href; };
  const fail = code => Object.assign(new Error('phone_' + code), {phone: code});
  async function get(what, q) {
    if (!state.all || !state.key) throw fail('permission');
    // LOAD-끝있는불러오기(S51-29): 앱이 답하지 않으면 끝없이 기다렸다. 머리 받기까지 GET_MS 안(넘으면 timeout).
    let r;
    try { r = await within(signal => win.fetch(url(what, q), {cache: 'no-store', credentials: 'omit', signal}), GET_MS); }
    catch (e) { throw fail(isLoadTimeout(e) ? 'timeout' : 'unreached'); }
    if (!r.ok) {
      let code = 'read';
      try { const b = await r.json(); if (typeof b?.error === 'string' && /^[a-z_]{1,20}$/.test(b.error)) code = b.error; } catch { /* 본문 없음 */ }
      if (code === 'key') send('pfiles:hello');
      throw fail(code);
    }
    return r;
  }
  // 앱에 한 줄 보내고 그 답 하나를 기다린다(늦으면 timeout).
  const ask1 = (slot, text, ms, fallback) => new Promise(resolve => {
    let timer = null;
    const ok = v => { clearTimeout(timer); resolve(v); };
    if (slot === 'op') { opWait?.({...fallback, error: 'busy'}); opWait = ok; } else { saveWait?.({...fallback, error: 'busy'}); saveWait = ok; }
    const clear = () => { if (slot === 'op' && opWait === ok) opWait = null; if (slot === 'save' && saveWait === ok) saveWait = null; };
    timer = setTimeout(() => { clear(); ok({...fallback, error: 'timeout'}); }, ms);
    if (!send(text)) { clear(); ok({...fallback, error: 'write'}); }
  });
  const b64 = async blob => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return win.btoa(bin);
  };
  return {
    usable,
    get state() { return state; },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    // 지금 상태(답이 없으면 옛 앱: known=false).
    hello() {
      if (!usable) return Promise.resolve(state);
      return new Promise(resolve => {
        const done = v => { clearTimeout(timer); resolve(v); };
        const timer = setTimeout(() => { if (helloWait === done) helloWait = null; resolve(state); }, HELLO_MS);
        helloWait = done;
        if (!send('pfiles:hello')) { helloWait = null; done(state); }
      });
    },
    ask() { return usable && send('pfiles:ask'); },
    // FILES-폰목록전부: 폴더 안 한 쪽(dir = 뿌리 기준 상대 경로, null = 맨 위). 차례는 앱이 정한 '폴더 먼저 · 이름 순' 하나(쪽을 이어 붙여도 섞이지 않게).
    // 답 {rows, next, counts, more}(phone-files-model phoneListPage). 옛 앱(state.page 없음)은 offset·limit를 모르므로 보내지 않는다 — 앞 3000줄 + more.
    async page(dir, {offset = 0, limit = PHONE_PAGE} = {}) {
      if (dir && !phonePathOk(dir)) throw fail('blocked');
      const q = {...(dir ? {dir} : {}), ...(state.page ? {offset: String(offset), limit: String(limit)} : {})};
      if (!state.page && offset > 0) return {rows: [], next: null, counts: null, more: false};
      const r = await get('list', q);
      let body = null; try { body = await r.json(); } catch { throw fail('read'); }
      return phoneListPage(body);
    },
    // 폴더 안 전부(옮기기·삭제·이름 겹침 보기·이름 순 아닌 정렬). 앱 한도씩 끝까지 이어 받는다 — 안 받은 줄이 빠지지 않게. 옛 앱은 앞 3000줄(more).
    async list(dir) {
      return (await this.pageAll(dir)).rows;
    },
    async pageAll(dir) {
      const first = await this.page(dir, {limit: PHONE_LIST_MAX});
      const rows = [...first.rows];
      let next = first.next;
      for (let guard = 0; next !== null && guard < 10000; guard++) {
        const pg = await this.page(dir, {offset: next, limit: PHONE_LIST_MAX});
        rows.push(...pg.rows);
        next = pg.rows.length ? pg.next : null;
      }
      return {rows, next: null, counts: first.counts, more: first.counts ? false : first.more};
    },
    // 원본 바이트(미리보기·받기·클라우드로 올리기). 폰 안에서만 읽힌다.
    async blob(path) {
      if (!phonePathOk(path)) throw fail('blocked');
      return (await get('raw', {path})).blob();
    },
    // 쓰기(앱 3-③ 판, state.write): 사람이 누른 것만 — 화면이 묻고 난 뒤 부른다. 답 {ok, op, path, count, error}.
    op(body) {
      const fallback = {ok: false, op: body?.op || '', path: '', count: 0, error: ''};
      if (!state.all || !state.write) return Promise.resolve({...fallback, error: 'permission'});
      return ask1('op', 'pfiles:op:' + JSON.stringify({...body, confirm: true}), body?.op === 'trash' ? TRASH_MS : body?.op === 'purge' ? PURGE_MS : OP_MS, fallback);
    },
    // PHONE-폴더휴지통(앱 0.5.35+, state.apptrash): 앱 휴지통 목록 {days, items}(앱이 30일 지난 칸을 먼저 비운다). 옛 앱·실패는 null.
    trashList() {
      if (!state.all || !state.apptrash) return Promise.resolve(null);
      return new Promise(resolve => {
        const done = v => { clearTimeout(timer); resolve(v); };
        const drop = () => { const i = trashWaits.indexOf(done); if (i >= 0) trashWaits.splice(i, 1); };
        const timer = setTimeout(() => { drop(); resolve(null); }, TRASH_LIST_MS);
        trashWaits.push(done);
        if (!send('pfiles:trash')) { drop(); done(null); }
      });
    },
    // 클라우드 → 폰 받기: blob을 dir 폴더에 name으로(같은 이름이면 앱이 번호를 붙임). onStep(받은 바이트). 답 {ok, path, error}.
    async save(dir, name, blob, onStep) {
      const fallback = {ok: false, step: '', got: 0, path: '', error: ''};
      if (!state.all || !state.write) return {...fallback, error: 'permission'};
      if (dir && !phonePathOk(dir)) return {...fallback, error: 'blocked'};
      if (blob.size > PHONE_SAVE_MAX) return {...fallback, error: 'too_large'};
      let r = await ask1('save', 'pfiles:save:begin:' + JSON.stringify({dir: dir || '', name, size: blob.size, confirm: true}), SAVE_STEP_MS, fallback);
      if (!r.ok) return r;
      for (let at = 0; at < blob.size; at += SAVE_PART) {
        r = await ask1('save', 'pfiles:save:part:' + await b64(blob.slice(at, at + SAVE_PART)), SAVE_STEP_MS, fallback);
        if (!r.ok) { send('pfiles:save:cancel'); return r; }
        onStep?.(r.got);
      }
      r = await ask1('save', 'pfiles:save:end', SAVE_STEP_MS, fallback);
      if (!r.ok) send('pfiles:save:cancel');
      return r;
    },
    async thumb(path, large = false) {
      if (!phonePathOk(path)) throw fail('blocked');
      return (await get('thumb', {path, s: large ? 'large' : 'small'})).blob();
    },
  };
}
