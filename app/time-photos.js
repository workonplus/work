// S46-20 사진 정리 ⑥(사용자 11/01 01:04 추천대로): 사업 보고 쓰기·상세 창 사진 줄 안 한 줄 '그 시각 사진 [골라 붙이기]'.
// - 누르면 그 보고 시각 앞뒤 3시간에 찍은 폰·원드라이브 사진을 작은 칸 한 줄로 보인다.
// - S48-58: 같은 날 그 장소(앞뒤 3시간 사진들이 찍힌 곳, 사진 자체 위치)에서 찍은 사진도 더하고 칸에 '📍'를 단다(time-photos-model.mjs suggestPhotos).
//   위치는 원드라이브 색인에서만 온다. 지도 서비스는 부르지 않고, 위치를 따로 저장하지도 않는다(이 창 메모리에서만 씀).
//   폰 사진은 앱 다리(phone-photos.js, 폰 안에서만 읽음), 원드라이브 사진은 일기·사진 메뉴와 같은 목록·그림(diary-onedrive.js).
// - 칸을 눌러 고르고 [붙이기 n]을 누르면 고른 사진만 파일로 만들어 부르는 쪽(onPick)에 넘긴다. 부르는 쪽은 기존 사진 첨부와 같은 길
//   (새 보고 = 저장할 때 차례로 올림, 상세 = 바로 올림 — 둘 다 library-upload.js uploadFileForMeeting, Drive 첨부 app_documents.meeting_id)을 쓴다.
//   고르지 않은 사진은 어디에도 올리지 않고, 목록·그림·고른 것은 이 창 메모리에만 있다(기기·서버 저장 없음).
// - 출처는 사진 메뉴 출처 켜기/끄기(view_prefs.photo_sources)와 끈 폰 폴더(view_prefs.phone_folders_off, 새 폰 폴더는 꺼진 채 — phone-folders-sync.js)를 따른다. 쓸 출처가 없으면 줄을 그리지 않는다.
// - BIZ-보고할일정 PR D(요청 ⑤, 설계 docs/design/biz-report-plan-link.md 10절): preset()이 참이면(일정에서 연 [보고 쓰기] 창) 창을 열 때 줄을 펼치고
//   그 시각 사진을 미리 골라 둔다(time-photos-model.mjs presetPicks). 고르기만 한다 — 칸을 누르면 빼기·더하기, [붙이기]는 없다.
// - PHOTO-더하기 P2(요청 4180번 ①): suggest가 참이면(담당조직 기록 입력 창) 줄이 '같은 날 사진 n장 · 붙일까요? [보기] [✕]'로 먼저 알린다.
//   사진이 0장(또는 쓸 출처가 없음)이면 줄을 그리지 않는다. [보기]는 이미 센 사진을 같은 칸 줄로 펼치고, [✕]는 이번 창에서만 접는다(저장 없음, 날마다 센 결과만 이 탭 메모리에 둔다).
//   부르는 쪽이 [저장]을 누른 때 chosen()으로 고른 칸을 받아 창을 닫은 뒤 timePhotoFiles로 파일을 만들어 기존 한 묶음 올리기 길에 넘긴다.
import {phonePhotos} from './phone-photos.js';
import {odStatusCached, odStatusIfWarm, odPhotos, odPhotoElement, odMediaUrl, odPhotoBlob, odErrorText} from './diary-onedrive.js';
import {phoneErrorText} from './photo-sources-model.mjs';
import {phoneHideList} from './phone-folders-sync.js';
import {readDeviceSources} from './photo-sources-device.js';
import {viewPrefs} from './view-prefs.js';
import {iconSvg} from './tree-icons.js';
import {bindToggleGrid} from './photo-grid-drag.js';
import {waitInlineHtml} from './wait-state.js';
import {reportAtMs, seoulDay, suggestRange, dayRange, windowMonths, odMonthItems, suggestPhotos, suggestDayPhotos, suggestHead, attachName, nearHead, pickLabel, PICK_MAX, presetPicks, presetHead, PRESET_NOTE} from './time-photos-model.mjs';
import {isPhotoFile} from './activity-photo-model.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const PHONE_READ = 200;  // 한 쪽(폰 앱 한도 PAGE_MAX 200)
const PHONE_PAGES = 2;   // 그 장소 사진은 그날 하루를 보므로 많아야 두 쪽(400장)까지 읽는다

// 쓸 수 있는 출처: 폰(앱 안·사진 접근 허용·출처 켜짐), 원드라이브(연결·폴더·출처 켜짐).
// quiet: 서버에 묻지 않는다(원드라이브는 받아 둔 연결 상태만 본다). 줄을 보일지 정할 때 쓰고, [골라 붙이기]를 누르면 다시 확인한다.
export async function timePhotoSources({rt = globalThis.window?.KPTURuntime, phone = phonePhotos(), quiet = false} = {}) {
  const on = readDeviceSources();
  const out = {phone:false, onedrive:false};
  const jobs = [];
  if (on.phone && phone.usable) jobs.push(phone.hello().then(s => { out.phone = s.access !== 'none' && !!s.key; }, () => {}));
  if (on.onedrive && rt) jobs.push(Promise.resolve(quiet ? odStatusIfWarm(rt) : odStatusCached(rt)).then(s => { out.onedrive = !!(s?.connected && s?.folder); }, () => {}));
  await Promise.all(jobs);
  return out;
}

// 폰: 범위(앞뒤 3시간 + 그날 하루) 안에서 찍은 것(찍은 날 최근 먼저로 범위 끝부터 읽는다). 끈 폰 폴더는 빼고 읽는다.
async function phoneNear(phone, win) {
  const hide = await phoneHideList(phone);
  const out = [];
  let offset = 0;
  for (let i = 0; i < PHONE_PAGES; i++) {
    const page = await phone.page({sort:'taken_desc', filter:'all', before:win.to + 1, offset, limit:PHONE_READ, hide});
    const list = page.items || [];
    out.push(...list.filter(it => Date.parse(it.taken_at) >= win.from));
    if (!Number.isInteger(page.next) || list.some(it => Date.parse(it.taken_at) < win.from)) break;
    offset = page.next;
  }
  return out;
}
async function odNear(rt, win) {
  const out = [];
  for (const key of windowMonths(win)) {
    const [y, m] = key.split('-').map(Number);
    out.push(...odMonthItems(await odPhotos(rt, y, m - 1)));
  }
  return out;
}

// 고른 사진 → 파일. 폰은 원본(앱이 폰 안에서 답함), 원드라이브는 원본 받기 주소, 막히면 큰 그림(서버가 넘기는 바이트).
async function phoneFile(phone, item) {
  let blob = null;
  try { const r = await fetch(phone.mediaUrl(item), {cache:'no-store', credentials:'omit'}); if (r.ok) blob = await r.blob(); } catch { blob = null; }
  if (!blob || !/^image\//.test(blob.type || '')) blob = await phone.blob(item, 'large');
  return new File([blob], attachName(item.name, blob.type), {type:blob.type || 'image/jpeg'});
}
async function odFile(rt, item) {
  let blob = null;
  try {
    const m = await odMediaUrl(rt, item.id, 'download');
    const r = await fetch(m.url, {mode:'cors', credentials:'omit', referrerPolicy:'no-referrer'});
    if (r.ok) blob = await r.blob();
  } catch { blob = null; }
  if (!blob || !/^image\//.test(blob.type || '')) blob = await odPhotoBlob(rt, item.id, 'large');
  if (!blob) throw new Error('onedrive_media_unavailable');
  return new File([blob], attachName(item.name, blob.type), {type:blob.type || 'image/jpeg'});
}
// 고른 칸 → 파일(한 장씩 차례로). 읽지 못한 칸은 failed로 돌려준다(부르는 쪽이 [다시 올리기]로 그 칸만 다시 부른다). onStep(n, total) = 몇 번째를 읽는 중.
export async function timePhotoFiles(list, {rt = globalThis.window?.KPTURuntime, phone = phonePhotos(), onStep = () => {}} = {}) {
  const items = Array.isArray(list) ? list : [], files = [], failed = [];
  for (const [i, it] of items.entries()) {
    try { onStep(i + 1, items.length); } catch { /* 표시뿐 */ }
    try {
      const f = it.kind === 'phone' ? await phoneFile(phone, it) : await odFile(rt, it);
      if (isPhotoFile(f)) files.push(f); else failed.push(it);
    } catch (error) { failed.push(it); console.warn('time photo read failed', it.kind, error?.message || error); }
  }
  return {files, failed};
}

// host 안에 한 줄을 그린다. at() = 보고 시각('YYYY-MM-DDTHH:MM' 서울 또는 ISO), onPick(files) = 붙이기(Promise 가능),
// busy() = 저장·올리는 중이면 참, allowed() = 지금 이 줄을 보여도 되는가(고칠 수 있는 보고), quiet = 창을 열 때 서버에 묻지 않기,
// preset() = 다시 맞출 때 그 시각 사진을 미리 골라 둘까(일정에서 연 쓰기 창 — 이때는 원드라이브 연결도 바로 묻는다).
// 돌려준 함수로 다시 맞춘다(창을 다시 열 때 접기·고른 것 비우기). 그 함수의 chosen() = 미리 골라 둔 줄에서 지금 골라 둔 칸(아니면 빈 목록).
export function mountTimePhotos(host, {at, onPick, busy = () => false, allowed = () => true, quiet = false, preset = () => false, suggest = false, rt = globalThis.window?.KPTURuntime, phone = phonePhotos()} = {}) {
  if (!host) { const none = () => {}; none.chosen = () => []; return none; }
  let run = 0, items = [], picked = new Set(), sug = {items:[], here:0, day:''}, dismissed = false, armed = false, open = false, src = {phone:false, onedrive:false}, attaching = false, pre = false, waiting = false;
  host.classList.add('tp');
  if (suggest) host.classList.add('tp-suggest');
  host.hidden = true;
  host.innerHTML = `<div class="tp-line"><span class="tp-head" data-tp-head>그 시각 사진</span><button type="button" class="mini tp-open" data-tp-open aria-expanded="false">선택해 붙이기</button><button type="button" class="icon-btn tp-x" data-tp-x aria-label="이번 창에서 접기" hidden>✕</button></div>
<div class="tp-pick" data-tp-pick hidden><div class="tp-strip" data-tp-strip role="group" aria-label="그 시각 사진 선택"></div><div class="tp-foot"><span class="tp-note" data-tp-note role="status" aria-live="polite"></span><button type="button" class="mini" data-tp-close>닫기</button><button type="button" class="mini tp-attach" data-tp-attach disabled>붙이기</button></div></div>`;
  const $ = s => host.querySelector(s);
  if (suggest) { $('[data-tp-open]').textContent = '보기'; $('[data-tp-x]').hidden = false; $('[data-tp-head]').textContent = ''; }
  const note = t => { $('[data-tp-note]').textContent = t || ''; };
  const paintFoot = () => {
    const b = $('[data-tp-attach]');
    b.textContent = pickLabel(picked.size);
    b.disabled = attaching || !picked.size || busy();
    if (pre && !waiting) $('[data-tp-head]').textContent = presetHead(items.length, picked.size);
  };
  // 미리 골라 둔 줄: [선택해 붙이기]·[닫기]·[붙이기] 없이 칸만(누르면 빼기·더하기). 사진이 하나도 없으면 머리 글 한 줄만.
  const setPreset = on => {
    pre = on;
    host.classList.toggle('tp-preset', on);
    for (const s of ['[data-tp-open]', '[data-tp-close]', '[data-tp-attach]']) $(s).hidden = on;
  };
  const setOpen = on => {
    open = on;
    $('[data-tp-pick]').hidden = !on;
    $('[data-tp-open]').setAttribute('aria-expanded', String(on));
    if (!on) { picked = new Set(); items = []; $('[data-tp-strip]').replaceChildren(); $('[data-tp-head]').textContent = suggest ? suggestHead(sug.items.length, sug.here) : '그 시각 사진'; setPreset(false); }
  };
  const element = it => (it.kind === 'phone' ? phone.element(it, 'small', {label:''}) : odPhotoElement(it, 'small', {label:'', rt, retry:true}));
  function paintStrip() {
    const strip = $('[data-tp-strip]');
    strip.replaceChildren(...items.map((it, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'tp-item'; b.dataset.tpItem = it.id;
      b.setAttribute('aria-pressed', String(picked.has(it.id)));
      const hhmm = new Date(Date.parse(it.taken_at) + 9 * 3600 * 1000).toISOString().slice(11, 16);
      b.setAttribute('aria-label', `사진 ${i + 1} ${hhmm}${it.here ? ' 그 장소' : ''}${it.kind === 'phone' ? ' 폰' : ' 원드라이브'}`);
      b.append(element(it));
      if (it.here) { const pin = document.createElement('span'); pin.className = 'tp-here'; pin.setAttribute('aria-hidden', 'true'); pin.innerHTML = iconSvg('place', {size: 12}); b.append(pin); }
      const t = document.createElement('span'); t.className = 'tp-time'; t.setAttribute('aria-hidden', 'true'); t.textContent = hhmm;
      b.append(t);
      return b;
    }));
    paintFoot();
  }
  // ready: 출처를 방금 확인했다(미리 골라 두기 — 다시 묻지 않는다).
  async function load(ready = false) {
    const mine = ++run, atMs = reportAtMs(at?.());
    picked = new Set(); items = []; waiting = true;
    $('[data-tp-strip]').replaceChildren(); paintFoot();
    if (!Number.isFinite(atMs)) { waiting = false; $('[data-tp-head]').textContent = '그 시각 사진'; note('일시를 먼저 넣어 주세요'); return; }
    note(''); $('[data-tp-strip]').innerHTML = waitInlineHtml();
    // 누른 때 출처를 다시 확인한다(조용히 정한 줄이면 원드라이브 연결을 이때 서버에 묻는다).
    if (!ready) { try { src = await timePhotoSources({rt, phone}); } catch { /* 이전 값 그대로 */ } }
    if (mine !== run || !open) return;
    const range = suggestRange(atMs), fails = [];
    const [ph, od] = await Promise.all([
      src.phone ? phoneNear(phone, range).catch(e => { fails.push(phoneErrorText(e)); return []; }) : [],
      src.onedrive ? odNear(rt, range).catch(e => { fails.push(`원드라이브 사진을 읽지 못했어요: ${odErrorText(e)}`); return []; }) : [],
    ]);
    if (mine !== run || !open) return;
    const got = suggestPhotos({phone:ph, od, atMs});
    items = got.items; waiting = false;
    if (pre) picked = new Set(presetPicks(items, atMs));
    $('[data-tp-head]').textContent = pre ? presetHead(items.length, picked.size) : nearHead(items.length, got.here);
    paintStrip();
    note(fails.length ? fails.join(' · ') : pre && items.length ? PRESET_NOTE : '');
    if (pre && !items.length && !fails.length) $('[data-tp-pick]').hidden = true;
  }
  // PHOTO-더하기 P2: 그날 사진 수를 센다(펼치지 않음). 같은 날은 이 탭 메모리에 한 번만 센다 — 창을 다시 열 때 줄이 바로 그려진다.
  async function countDay(atMs, mine) {
    const range = dayRange(atMs), fails = [];
    const [ph, od] = await Promise.all([
      src.phone ? phoneNear(phone, range).catch(e => { fails.push(phoneErrorText(e)); return []; }) : [],
      src.onedrive ? odNear(rt, range).catch(e => { fails.push(`원드라이브 사진을 읽지 못했어요: ${odErrorText(e)}`); return []; }) : [],
    ]);
    if (mine !== run) return false;
    const got = suggestDayPhotos({phone:ph, od, atMs});
    sug = {items:got.items, here:got.here, day:seoulDay(atMs)};
    return true;
  }
  const sugVisible = () => suggest && !dismissed && allowed() && (src.phone || src.onedrive) && sug.items.length > 0;
  async function attach() {
    if (attaching || !picked.size || busy()) return;
    const chosen = items.filter(it => picked.has(it.id));
    attaching = true; paintFoot();
    try {
      const made = await timePhotoFiles(chosen, {rt, phone, onStep:(n, total) => note(`사진 준비 중 ${n}/${total}`)});
      const files = made.files, failed = made.failed.length;
      if (files.length) await onPick?.(files);
      const fail = failed ? `${failed}장은 읽지 못했어요` : '';
      if (files.length) { setOpen(false); note(''); if (suggest && !failed) { dismissed = true; host.hidden = true; } else host.querySelector('[data-tp-open]')?.focus({preventScroll:true}); }
      if (!files.length || failed) { if (!open) setOpen(true); note(files.length ? `${files.length}장 붙였어요 · ${fail}` : (fail || '붙이지 못했어요')); }
    } finally { attaching = false; paintFoot(); }
  }
  host.addEventListener('click', e => {
    const t = e.target.closest?.('button');
    if (!t || !host.contains(t)) return;
    if (t.matches('[data-tp-x]')) { run++; setOpen(false); note(''); dismissed = true; host.hidden = true; return; }
    if (t.matches('[data-tp-open]')) {
      if (open) { setOpen(false); note(''); return; }
      setOpen(true);
      if (suggest && sug.items.length) { items = sug.items; waiting = false; $('[data-tp-head]').textContent = nearHead(items.length, sug.here).replace('그 시각', '같은 날'); paintStrip(); return; }
      void load(); return;
    }
    if (t.matches('[data-tp-close]')) { run++; setOpen(false); note(''); t.closest('.tp')?.querySelector('[data-tp-open]')?.focus({preventScroll:true}); return; }
    if (t.matches('[data-tp-attach]')) { void attach(); return; }
    if (t.matches('[data-tp-item]')) {
      if (busy()) return;
      const id = t.dataset.tpItem;
      if (picked.has(id)) picked.delete(id);
      else if (picked.size >= PICK_MAX) { note(`한 번에 ${PICK_MAX}장까지 붙여요`); return; }
      else picked.add(id);
      t.setAttribute('aria-pressed', String(picked.has(id)));
      paintFoot();
    }
  });
  // 꾹 눌러 끌기·Shift+누르기로 여러 칸 한꺼번에(사진 격자와 같은 부품).
  bindToggleGrid($('[data-tp-strip]'), {keyOf: t => t.closest('[data-tp-item]')?.dataset.tpItem ?? null, order: () => items.map(it => it.id), items: () => picked, enabled: () => !busy(), apply: next => {
    picked = new Set([...next].slice(0, PICK_MAX)); if (next.size > PICK_MAX) note(`한 번에 ${PICK_MAX}장까지 붙여요`);
    for (const b of host.querySelectorAll('[data-tp-item]')) b.setAttribute('aria-pressed', String(picked.has(b.dataset.tpItem)));
    paintFoot();
  }});
  // 다시 맞추기: 창을 새로 열 때·일시가 바뀔 때. 출처를 다시 확인하고 접는다. 미리 골라 두기면 펼쳐서 그 시각 사진을 골라 둔다.
  async function reset() {
    armed = true;
    const mine = ++run, want = !!preset();
    setOpen(false); note('');
    try { src = await timePhotoSources({rt, phone, quiet:quiet && !want}); } catch { src = {phone:false, onedrive:false}; }
    if (mine !== run) return;
    if (suggest) {
      dismissed = false;
      const atMs = reportAtMs(at?.());
      host.hidden = true;
      if (Number.isFinite(atMs) && (src.phone || src.onedrive)) {
        if (sug.day !== seoulDay(atMs) && !(await countDay(atMs, mine))) return;
        if (mine !== run) return;
      }
      $('[data-tp-head]').textContent = suggestHead(sug.items.length, sug.here);
      host.hidden = !sugVisible();
      return;
    }
    host.hidden = !allowed() || !(src.phone || src.onedrive);
    if (!want || host.hidden) return;
    setPreset(true); setOpen(true);
    await load(true);
  }
  // 미리 골라 둔 줄에서 지금 골라 둔 칸(찍은 순). 펼친 줄이 아니면 빈 목록 — 보이지 않은 사진은 붙지 않는다.
  // suggest: 창을 열기 전에는 사진을 읽지 않는다. 첫 그리기(refresh)나 창 열기(reset)가 한 번 세고, 그 뒤 refresh는 보일지만 다시 정한다.
  reset.refresh = () => { if (!suggest) return; if (!armed) { void reset(); return; } host.hidden = !sugVisible(); };
  reset.chosen = () => (pre && open ? items.filter(it => picked.has(it.id)).map(it => ({...it})) : []);
  if (!suggest) void reset();
  return reset;
}
