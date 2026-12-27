// 자르기 창 두 가지(한 부품): ① openImageCrop — 혼자 놓인 사진을 잘라 새 사진 한 장으로(아래), ② openFrameCrop — 사진 묶음 칸에 맞춰 확대·옮겨
// 자른 자리만 정한다(원본 그대로, 맨 아래). 창 틀·기다림·시간 제한·닫힘 처리는 둘이 같은 것을 쓴다. 보드 사진 자르기(이슈 3673)도 이 부품을 쓴다.
// NOTE-사진자르기(사용자 12/5 "사진 자르기 가능하게. 넣은 후 잘라서 본문에 쓰기"): 노트 본문 사진의 블록 메뉴 [자르기] → 이 창.
// 사진을 읽어 와(load) 자르기 틀을 보여 주고, [적용]을 누르면 틀 안만 다시 그린 JPEG 한 장을 만들어 commit(file)에 넘긴다.
// commit은 노트의 기존 [사진] 길(비공개 노트 첨부 올리기)이고, 성공하면 본문의 그 사진 마디가 새 파일을 가리키게 바뀐다(ed-editor.js).
// 원본 첨부는 그대로 남는다. 새 사진은 캔버스로 다시 그린 것이라 EXIF(찍은 곳·시각)는 옮기지 않고, 회전은 그림에 이미 반영한다.
// 기기에 저장하지 않는다(메모리에서만 그리고 버림). 틀 조작: 손잡이(크기)·안쪽 끌기(위치) — 마우스·손가락·펜 포인터 하나로, 방향키(1%, Shift 5%).
// 창 틀·뒤로가기·Esc·초점은 공용 작은 창(small-form-modal.js). 취소·뒤로가기·Esc·✕는 아무것도 바꾸지 않고 닫는다. 끌던 중 Esc는 그 끌기만 취소.
import {openFormModal} from './small-form-modal.js';
import {partStyles} from './part-styles.js';
import {waitEl, failEl} from './wait-state.js';
import {slotLoading, slotShown, slotFailed} from './img-slot.js'; // 칸 자르기 창의 사진 칸(공용 회색 칸·↻)
import {RATIOS, HANDLES, ratioValue, fullRect, isFull, clampRect, applyRatio, moveRect, resizeRect, keyRect, outputSize, fitScale, cropName, JPEG_QUALITY,
  FRAME_RATIO, ZOOM_MIN, ZOOM_MAX, ZOOM_STEP, frameStart, frameSaved, frameFit, framePan, frameZoom, sameFrame, frameBox, rectToCrop, cropToRect} from './note-image-crop-model.mjs';

await partStyles('note-image-crop');
const READ_MAX = 2400;           // 읽은 사진의 긴 변 상한(메모리 절약)
export const LOAD_MS = 25000, MAKE_MS = 30000, COMMIT_MS = 60000; // 무한 '처리 중' 금지: 이 시간 안에 못 하면 실패 안내
const HANDLE_NAME = {nw: '왼쪽 위', n: '위', ne: '오른쪽 위', e: '오른쪽', se: '오른쪽 아래', s: '아래', sw: '왼쪽 아래', w: '왼쪽'};
const withTimeout = (promise, ms, message) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(message)), ms);
  promise.then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); });
});
const toBlob = (canvas, type, quality) => new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('blob'))), type, quality));

async function decode(address) {
  const response = await fetch(address);
  if (!response.ok) throw new Error('load');
  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob, {imageOrientation: 'from-image'}); // 회전(EXIF)은 여기서 그림에 반영
  const k = Math.min(1, READ_MAX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * k)); canvas.height = Math.max(1, Math.round(bitmap.height * k));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas;
}

/**
 * @param {{load: () => Promise<string|null>, commit?: (file: File) => Promise<true|string>, name?: string, trigger?: Element, rectOnly?: boolean, start?: {x:number,y:number,w:number,h:number}|null}} o
 * load: 읽어 올 사진 주소(blob: 또는 https). commit: 올려서 본문에 쓰기 — 성공 true, 실패 일상어 한 줄.
 * name: 원본 파일 이름(화면 갈무리 표시를 잘린 사진 이름에 이어받게).
 * rectOnly(보드 사진 자르기, 이슈 3673 ③): 새 사진을 만들지 않고 자른 자리만 돌려준다(원본 그대로). start = 저장돼 있던 자른 자리(비율), 비율 줄 끝 [처음으로](자르지 않은 꽉 찬 틀 — 칸 자르기 창의 [처음으로]와 같은 말).
 * @returns {Promise<boolean|{crop: object|null, aspect: number}>} 적용했으면 true(rectOnly는 {crop(null = 자르지 않음), aspect = 보일 가로/세로}), 닫기·취소면 false.
 */
export async function openImageCrop({load, commit, name = '', trigger = document.activeElement, rectOnly = false, start = null}) {
  let source = null, W = 0, H = 0, rect = null, ratioKey = 'free', scale = 1, done = false, finish;
  const result = new Promise(resolve => { finish = value => { if (!done) { done = true; resolve(value); } }; });
  let stage, view, dim, box, status, ratioBar, hint, applyBtn;
  const ratio = () => ratioValue(ratioKey, W, H);
  const paint = () => {
    if (!box || !rect) return;
    for (const el of [box, dim]) { el.style.left = rect.x * scale + 'px'; el.style.top = rect.y * scale + 'px'; el.style.width = rect.w * scale + 'px'; el.style.height = rect.h * scale + 'px'; }
    box.setAttribute('aria-label', `자르기 틀 ${rect.w}×${rect.h} (화살표 키로 옮기기)`);
    if (hint) hint.textContent = `${rect.w} × ${rect.h}`;
  };
  const layout = () => {
    if (!stage?.isConnected || !source) return;
    const room = stage.parentElement.getBoundingClientRect();
    scale = fitScale(W, H, Math.max(120, room.width - 32), Math.max(160, Math.min(window.innerHeight * 0.6, 640)));
    view.width = Math.round(W * scale); view.height = Math.round(H * scale);
    stage.style.width = view.width + 'px'; stage.style.height = view.height + 'px';
    view.getContext('2d').drawImage(source, 0, 0, view.width, view.height);
    paint();
  };
  const crop = async () => {
    const size = outputSize(rect);
    const out = document.createElement('canvas'); out.width = size.width; out.height = size.height;
    const g = out.getContext('2d');
    g.fillStyle = 'white'; g.fillRect(0, 0, size.width, size.height); // 투명 PNG는 흰 바탕으로
    g.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, size.width, size.height);
    const blob = await withTimeout(toBlob(out, 'image/jpeg', JPEG_QUALITY), MAKE_MS, 'make');
    out.width = out.height = 0;
    return new File([blob], cropName(new Date(), name), {type: 'image/jpeg'});
  };
  const ui = openFormModal({
    id: 'noteCropModal', title: '사진 자르기', okLabel: '적용', className: 'ncrop', trigger,
    foot: rectOnly ? '틀의 모서리·변을 끌어 크기를, 안쪽을 끌어 위치를 정해요. 원본 사진은 그대로이고 보드에는 자른 부분만 보여요.' : '틀의 모서리·변을 끌어 크기를, 안쪽을 끌어 위치를 정해요. 원본 사진은 그대로 남아요.',
    fill(body) {
      body.innerHTML = `<div class="ncrop-wrap"><div class="ncrop-stage" data-ncrop-stage hidden><div class="ncrop-clip" aria-hidden="true"><canvas class="ncrop-view"></canvas><i class="ncrop-dim" data-ncrop-dim></i></div>
<div class="ncrop-box" data-ncrop-box tabindex="0" role="group">${HANDLES.map(h => `<span class="ncrop-h ncrop-h-${h}" data-ncrop-h="${h}" role="button" tabindex="0" aria-label="${HANDLE_NAME[h]} 손잡이 (화살표 키로 크기 바꾸기)"></span>`).join('')}</div></div>
<div class="ncrop-wait" data-ncrop-wait></div></div>
<div class="ncrop-bar" data-ncrop-bar hidden><span class="ncrop-ratios" role="group" aria-label="비율">${RATIOS.map(r => `<button type="button" class="ds-chip" data-ncrop-ratio="${r.key}" aria-pressed="${r.key === 'free'}">${r.text}</button>`).join('')}${rectOnly ? '<button type="button" class="ds-chip" data-ncrop-reset>처음으로</button>' : ''}</span><span class="ncrop-size" data-ncrop-size aria-live="off"></span></div>`;
      stage = body.querySelector('[data-ncrop-stage]'); view = stage.querySelector('canvas'); dim = stage.querySelector('[data-ncrop-dim]'); box = stage.querySelector('[data-ncrop-box]');
      ratioBar = body.querySelector('[data-ncrop-bar]'); hint = body.querySelector('[data-ncrop-size]');
      return null;
    },
    async onSubmit() {
      if (!source || !rect) return '사진을 불러온 뒤에 눌러 주세요.';
      if (rectOnly) { finish({crop: rectToCrop(rect, W, H), aspect: rect.w / rect.h}); return true; } // 보드: 자른 자리만(꽉 찬 틀 = 자르지 않음)
      if (isFull(rect, W, H)) { finish(false); return true; } // 자를 곳이 없으면 아무것도 바꾸지 않고 닫는다
      let file;
      try { file = await crop(); } catch { return '자르지 못했어요. 다시 해 주세요.'; }
      let outcome;
      try { outcome = await withTimeout(Promise.resolve(commit(file)), COMMIT_MS, 'commit'); }
      catch { return '올리는 데 너무 오래 걸려 멈췄어요. 잠시 뒤 다시 눌러 주세요.'; }
      if (outcome !== true) return typeof outcome === 'string' && outcome ? outcome : '사진을 올리지 못했어요. 잠시 뒤 다시 눌러 주세요.';
      finish(true);
      return true;
    },
  });
  applyBtn = ui.modal.querySelector('[data-sfm-ok]'); status = ui.modal.querySelector('[data-sfm-status]');
  if (applyBtn) applyBtn.disabled = true;
  const wait = () => ui.modal.querySelector('[data-ncrop-wait]');
  wait()?.append(waitEl({rows: 1, h: 120})); // 공용 기다림(글자 없는 회색 줄, 화면 읽기용 이름은 부품이 붙임)
  const failLoad = text => wait()?.replaceChildren(failEl({text}));

  // ── 틀 조작: 포인터 하나로 마우스·손가락·펜. 끌던 중 Esc·취소(pointercancel)는 그 끌기만 되돌린다.
  let drag = null;
  const pt = e => ({x: e.clientX, y: e.clientY});
  const begin = (e, mode) => {
    if (!rect || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault(); e.stopPropagation();
    drag = {mode, id: e.pointerId, from: pt(e), start: {...rect}, target: e.currentTarget};
    try { box.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 */ }
    box.classList.add('is-drag');
  };
  const end = cancel => {
    if (!drag) return;
    if (cancel) { rect = drag.start; paint(); }
    drag = null; box.classList.remove('is-drag');
  };
  const onDown = e => {
    const h = e.target.closest?.('[data-ncrop-h]');
    if (h) { begin(e, h.dataset.ncropH); h.focus({preventScroll: true}); } else if (e.target === box) { begin(e, 'move'); box.focus({preventScroll: true}); }
  };
  const onMove = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = (e.clientX - drag.from.x) / scale, dy = (e.clientY - drag.from.y) / scale;
    rect = drag.mode === 'move' ? moveRect(drag.start, dx, dy, W, H) : resizeRect(drag.start, drag.mode, dx, dy, W, H, ratio());
    paint();
  };
  const onUp = e => { if (drag && e.pointerId === drag.id) end(e.type === 'pointercancel'); };
  const onKey = e => {
    if (e.key === 'Escape' && drag) { e.preventDefault(); e.stopPropagation(); end(true); return; }
    if (!rect || !/^Arrow/.test(e.key)) return;
    const h = e.target.closest?.('[data-ncrop-h]');
    if (!h && e.target !== box) return;
    e.preventDefault();
    if (h) {
      const step = Math.max(1, Math.round(Math.max(W, H) * (e.shiftKey ? 0.05 : 0.01)));
      const d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
      rect = resizeRect(rect, h.dataset.ncropH, d[0] * step, d[1] * step, W, H, ratio());
    } else rect = keyRect(rect, e.key, e.shiftKey, W, H, ratio(), 'move');
    paint();
  };
  const onRatio = e => {
    if (e.target.closest?.('[data-ncrop-reset]') && rect) { // [처음으로] = 꽉 찬 틀(자유 비율)
      ratioKey = 'free'; for (const x of ratioBar.querySelectorAll('[data-ncrop-ratio]')) x.setAttribute('aria-pressed', String(x.dataset.ncropRatio === 'free'));
      rect = fullRect(W, H); paint(); return;
    }
    const b = e.target.closest?.('[data-ncrop-ratio]');
    if (!b || !rect) return;
    ratioKey = b.dataset.ncropRatio;
    for (const x of ratioBar.querySelectorAll('[data-ncrop-ratio]')) x.setAttribute('aria-pressed', String(x === b));
    rect = applyRatio(rect, ratio(), W, H); paint();
  };
  const onResize = () => layout();
  ui.modal.addEventListener('pointerdown', onDown, true);
  ui.modal.addEventListener('pointermove', onMove);
  ui.modal.addEventListener('pointerup', onUp); ui.modal.addEventListener('pointercancel', onUp);
  ui.modal.addEventListener('keydown', onKey, true);
  ui.modal.addEventListener('click', onRatio);
  window.addEventListener('resize', onResize);
  // 닫힘(✕·취소·뒤로가기·Esc): 공용 창이 숨기고 지운다 → 변경 없이 false.
  const gone = new MutationObserver(() => { if (!ui.modal.isConnected || ui.modal.classList.contains('hidden')) { gone.disconnect(); window.removeEventListener('resize', onResize); finish(false); } });
  gone.observe(ui.modal, {attributes: true, attributeFilter: ['class']});

  // ── 사진 읽기(시간 제한 안에서): 못 읽으면 일상어 안내, [적용]은 잠긴 채.
  (async () => {
    try {
      const address = await withTimeout(Promise.resolve(load()), LOAD_MS, 'load');
      if (!address) throw new Error('load');
      source = await withTimeout(decode(address), LOAD_MS, 'load');
    } catch { if (!done) failLoad('자를 사진을 읽지 못했어요. 닫고 다시 눌러 주세요.'); return; }
    if (done) { source.width = source.height = 0; return; }
    W = source.width; H = source.height; rect = rectOnly && start ? cropToRect(start, W, H) : fullRect(W, H);
    wait()?.remove(); stage.hidden = false; ratioBar.hidden = false; if (applyBtn) applyBtn.disabled = false;
    layout(); box.focus({preventScroll: true}); // 보이는 순간 크기까지 맞춘다(첫 그리기 전에 틀이 0 크기로 보이지 않게)
    requestAnimationFrame(layout);
  })();

  const value = await result;
  if (source) source.width = source.height = 0; // 메모리에서 버림
  return value;
}

// ── ② 칸에 맞춰 자르기(NOTE-사진칸자르기, 이슈 3663 "노트 사진을 눌러 확대·축소하고 그 칸 크기에 맞게 잘라 쓴다. 원본 보존").
// 사진 묶음 칸(4:3)과 같은 비율의 칸을 가운데 두고, 칸 밖으로 넘친 사진은 어둡게 보여 준다. 사진을 끌어 옮기고(손가락·마우스·펜),
// 두 손가락 벌리기·휠·[−][+]·밀대로 확대·축소, [처음으로]는 꽉 참·가운데. 키보드: 칸에서 화살표(옮기기, Shift 크게)·+/−(확대·축소)·0(처음으로).
// [적용]은 사진 파일을 만들지 않고 자른 자리(배율·보이는 부분)만 돌려준다 — 부르는 쪽이 사진 마디 값(zoom·posx·posy)으로 노트 내용에 저장한다(서버 저장, 기기에 남기지 않음).
// 원본 사진은 그대로라 다시 열면 저장한 자리에서 시작하고, 언제든 처음부터 다시 맞출 수 있다. 취소·✕·Esc·뒤로가기는 아무것도 바꾸지 않는다.
const WHEEL_K = 0.0015;          // 휠 한 칸(100) ≈ 16% 확대
/**
 * @param {{load: () => Promise<string|null>, start?: {zoom?: number, posx?: number, posy?: number}, ratio?: number, trigger?: Element}} o
 * load: 사진 주소(blob: 또는 https, 화면에 그리기만 하고 픽셀은 읽지 않는다). start: 저장돼 있던 값(사진 마디 attrs).
 * @returns {Promise<{zoom: number|null, posx: number|null, posy: number|null}|null>} 적용이면 저장할 값(기본값은 null), 닫기·취소·바뀐 것 없음이면 null.
 */
export async function openFrameCrop({load, start = {}, ratio = FRAME_RATIO, trigger = document.activeElement}) {
  const first = frameStart(start);
  let st = {...first}, W = 0, H = 0, Fw = 0, Fh = 0, ready = false, done = false, finish;
  const result = new Promise(resolve => { finish = value => { if (!done) { done = true; resolve(value); } }; });
  let stage, frame, img, zoomRange, zoomText, bar;
  const paint = () => {
    if (!ready || !img) return;
    const g = frameFit(W, H, Fw, Fh, st);
    img.style.width = g.w + 'px'; img.style.height = g.h + 'px';
    img.style.transform = `translate(${g.left}px, ${g.top}px)`;
    const pct = Math.round(st.z * 100);
    if (zoomRange && Number(zoomRange.value) !== pct) zoomRange.value = String(pct);
    if (zoomText) zoomText.textContent = pct + '%';
    for (const b of bar.querySelectorAll('[data-nfc-step]')) b.disabled = b.dataset.nfcStep === '-' ? st.z <= ZOOM_MIN + 1e-6 : st.z >= ZOOM_MAX - 1e-6;
    const saved = frameSaved(st);
    frame.setAttribute('aria-label', `자를 칸: ${pct}%, 가로 ${saved.posx ?? 50}%·세로 ${saved.posy ?? 50}% 자리 (화살표 키로 옮기기, +·− 키로 확대·축소)`);
  };
  const layout = () => {
    if (!stage?.isConnected) return;
    const room = stage.parentElement.getBoundingClientRect();
    const pad = Math.max(12, Math.min(48, Math.round(room.width * 0.06))); // 칸 둘레로 넘친 사진이 조금 보이게
    const box = frameBox(Math.max(120, room.width - pad * 2), Math.max(90, Math.min(window.innerHeight * 0.55, 560) - pad * 2), ratio);
    Fw = box.w; Fh = box.h;
    stage.style.width = (Fw + pad * 2) + 'px'; stage.style.height = (Fh + pad * 2) + 'px';
    for (const el of [frame, img.parentElement]) { el.style.left = pad + 'px'; el.style.top = pad + 'px'; el.style.width = Fw + 'px'; el.style.height = Fh + 'px'; }
    paint();
  };
  const setZoom = (z, fx, fy) => { st = frameZoom(W, H, Fw, Fh, st, z, fx, fy); paint(); };
  const ui = openFormModal({
    id: 'noteFrameCropModal', title: '사진 자르기', okLabel: '적용', className: 'ncrop nfc', trigger,
    foot: '끌어 옮기고, 두 손가락·휠·[−][+]로 확대·축소해요. 원본 사진은 그대로 남아요.',
    fill(body) {
      body.innerHTML = `<div class="ncrop-wrap"><div class="nfc-stage" data-nfc-stage><div class="nfc-anchor" aria-hidden="true"><img class="nfc-img" data-nfc-img alt="" draggable="false"></div>
<div class="nfc-frame" data-nfc-frame tabindex="0" role="group"></div></div></div>
<div class="ncrop-bar nfc-bar" data-nfc-bar><span class="nfc-zoom" role="group" aria-label="확대·축소"><button type="button" class="ds-chip nfc-step" data-nfc-step="-" aria-label="축소">−</button>
<input type="range" class="nfc-range" data-nfc-range min="${ZOOM_MIN * 100}" max="${ZOOM_MAX * 100}" step="5" value="100" aria-label="확대 배율">
<button type="button" class="ds-chip nfc-step" data-nfc-step="+" aria-label="확대">+</button><span class="ncrop-size" data-nfc-zoom aria-hidden="true">100%</span></span>
<button type="button" class="ds-chip" data-nfc-reset>처음으로</button></div>`;
      stage = body.querySelector('[data-nfc-stage]'); frame = stage.querySelector('[data-nfc-frame]'); img = stage.querySelector('[data-nfc-img]');
      bar = body.querySelector('[data-nfc-bar]'); zoomRange = bar.querySelector('[data-nfc-range]'); zoomText = bar.querySelector('[data-nfc-zoom]');
      return null;
    },
    async onSubmit() {
      if (!ready) return '사진을 불러온 뒤에 눌러 주세요.';
      finish(sameFrame(st, first) ? null : frameSaved(st)); // 바뀐 것이 없으면 아무것도 바꾸지 않고 닫는다
      return true;
    },
  });
  // 열 때 최종 모양으로 한 번에: 칸·막대 자리는 사진 크기와 상관없이 창 폭으로 정해지므로 바로 그리고, 사진은 공용 그림 칸(img-slot.js)이
  // 받는 동안 글자 없는 회색, 못 받으면 가운데 ↻(누르면 그 사진만 다시)로 보인다. 사진이 오기 전에는 조작 단추·[적용]이 잠겨 있다.
  const applyBtn = ui.modal.querySelector('[data-sfm-ok]');
  const lock = on => { for (const el of [applyBtn, zoomRange, ...bar.querySelectorAll('button')]) if (el) el.disabled = on; };
  lock(true);
  layout();

  // ── 손짓: 포인터 하나 = 옮기기, 둘 = 벌리고 오므려 확대·축소(두 손가락 가운데를 고정점으로, 가운데가 움직이면 함께 옮김).
  // 끌던 중 Esc·pointercancel은 그 손짓만 되돌린다.
  const pointers = new Map();
  let gesture = null;
  const local = (x, y) => { const b = frame.getBoundingClientRect(); return {x: x - b.left, y: y - b.top}; };
  const mid = () => { const [a, b] = [...pointers.values()]; return {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y)}; };
  const restart = () => { // 손가락 수가 바뀌면 지금 상태에서 새로 잡는다
    if (pointers.size === 1) { const p = [...pointers.values()][0]; gesture = {kind: 'pan', from: p, st: {...st}, undo: gesture?.undo || {...st}}; }
    else if (pointers.size >= 2) { const m = mid(); gesture = {kind: 'pinch', m, st: {...st}, undo: gesture?.undo || {...st}}; }
    else gesture = null;
    stage.classList.toggle('is-drag', !!gesture);
  };
  const onDown = e => {
    if (!ready || !stage.contains(e.target) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    pointers.set(e.pointerId, {x: e.clientX, y: e.clientY});
    try { stage.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 */ }
    if (pointers.size === 1) frame.focus({preventScroll: true});
    restart();
  };
  const onMove = e => {
    if (!gesture || !pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (gesture.kind === 'pan') {
      const p = pointers.get(e.pointerId);
      st = framePan(W, H, Fw, Fh, gesture.st, p.x - gesture.from.x, p.y - gesture.from.y);
    } else if (pointers.size >= 2) {
      const m = mid(), at = local(gesture.m.x, gesture.m.y);
      const zoomed = frameZoom(W, H, Fw, Fh, gesture.st, gesture.st.z * (gesture.m.d > 0 ? m.d / gesture.m.d : 1), at.x, at.y);
      st = framePan(W, H, Fw, Fh, zoomed, m.x - gesture.m.x, m.y - gesture.m.y);
    }
    paint();
  };
  const onUp = e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (e.type === 'pointercancel' && gesture) { st = gesture.undo; pointers.clear(); gesture = null; stage.classList.remove('is-drag'); paint(); return; }
    const keep = gesture?.undo; restart(); if (gesture) gesture.undo = keep;
  };
  const onWheel = e => {
    if (!ready || !stage.contains(e.target)) return;
    e.preventDefault();
    const at = local(e.clientX, e.clientY);
    setZoom(st.z * Math.exp(-e.deltaY * WHEEL_K), at.x, at.y);
  };
  const onKey = e => {
    if (e.key === 'Escape' && gesture) { e.preventDefault(); e.stopPropagation(); st = gesture.undo; pointers.clear(); gesture = null; stage.classList.remove('is-drag'); paint(); return; }
    if (!ready || e.target !== frame || e.altKey || e.ctrlKey || e.metaKey) return;
    const d = {ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1]}[e.key]; // 화살표 = 칸을 그쪽으로(사진은 반대로)
    if (d) {
      e.preventDefault();
      const step = Math.max(Fw, Fh) * (e.shiftKey ? 0.2 : 0.05);
      st = framePan(W, H, Fw, Fh, st, d[0] * step, d[1] * step); paint(); return;
    }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); setZoom(st.z + ZOOM_STEP); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); setZoom(st.z - ZOOM_STEP); }
    else if (e.key === '0') { e.preventDefault(); st = {z: 1, px: 0.5, py: 0.5}; paint(); }
  };
  const onClick = e => {
    const step = e.target.closest?.('[data-nfc-step]');
    if (step && ready) { setZoom(st.z + (step.dataset.nfcStep === '+' ? ZOOM_STEP : -ZOOM_STEP)); return; }
    if (e.target.closest?.('[data-nfc-reset]') && ready) { st = {z: 1, px: 0.5, py: 0.5}; paint(); }
  };
  const onRange = e => { if (e.target === zoomRange && ready) setZoom(Number(zoomRange.value) / 100); };
  const onResize = () => layout();
  ui.modal.addEventListener('pointerdown', onDown, true);
  ui.modal.addEventListener('pointermove', onMove);
  ui.modal.addEventListener('pointerup', onUp); ui.modal.addEventListener('pointercancel', onUp);
  ui.modal.addEventListener('wheel', onWheel, {passive: false});
  ui.modal.addEventListener('keydown', onKey, true);
  ui.modal.addEventListener('click', onClick);
  ui.modal.addEventListener('input', onRange);
  window.addEventListener('resize', onResize);
  const gone = new MutationObserver(() => { if (!ui.modal.isConnected || ui.modal.classList.contains('hidden')) { gone.disconnect(); window.removeEventListener('resize', onResize); finish(null); } });
  gone.observe(ui.modal, {attributes: true, attributeFilter: ['class']});

  // ── 사진 읽기(시간 제한 안에서). 그림 요소로 보여 주기만 한다(픽셀을 읽지 않아 다른 주소 사진도 그대로, 회전(EXIF)은 칸과 같이 브라우저가 반영).
  const loadImage = async () => {
    slotLoading(stage);
    try {
      const address = await withTimeout(Promise.resolve(load()), LOAD_MS, 'load');
      if (!address) throw new Error('load');
      img.referrerPolicy = 'no-referrer';
      img.src = address;
      await withTimeout(img.decode(), LOAD_MS, 'load');
      if (!(img.naturalWidth > 0 && img.naturalHeight > 0)) throw new Error('load');
    } catch { if (!done) slotFailed(stage, () => { loadImage(); }); return; }
    if (done) return;
    W = img.naturalWidth; H = img.naturalHeight; ready = true;
    slotShown(stage); lock(false);
    layout(); frame.focus({preventScroll: true});
  };
  loadImage();

  const value = await result;
  if (img) img.removeAttribute('src');
  return value;
}
