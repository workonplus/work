// HAB-식사음주(요청 4184, 설계 docs/design/repeat-tracks.md 5-3·5-4·12·13·15-2 E·F절, 사용자 결정 12/12 18:31 "앱에 사진 올리면 알아서"):
// '습관' 줄 아래 식사·음주 빠른 입력 칸과 시트의 주간 합. home-repeat.js가 줄·시트의 주인이고, 이 파일은 두 모양의 칸 글(HTML)과
// 그 안 누름·입력 처리만 맡는다(그리기는 ctx.redraw로 주인에게). 기기 저장 없음 — 모든 값·지난번 값은 서버 기록 줄에서.
// - 식사: 끼니(지금 시각으로 미리 고름) · [사진](폰·PC 기본 사진 고르기 창) → MEALPASTE(요청 4483): 사진은 기록용으로 그 끼니에 남기기만 한다
//   (AI로 음식 찾기·열량 계산 없음). 다른 AI 채팅에서 받은 영양 표(탭 표·마크다운 표)를 칸에 붙여 넣으면 앱 안에서 표를 읽어
//   줄마다 채운다(repeat-meal-paste.mjs, AI 호출 없음). 못 읽은 줄은 그 줄만 '숫자 확인' 표시, 붙여 넣은 합계와 10% 넘게 다르면 끼니 합계 옆에 작게.
//   음식 찾기(참고 표)·양 고르기·[+ 항목]으로 직접 넣기도 된다. 맨 아래 하루 합계 한 줄.
//   요청 issue 4344: 줄은 ✕ 하나(마지막 줄 ✕ = 묶음 휴지통+되돌리기 — 사진이 남은 묶음은 사진과 함께 남음). 요청 4323: 줄마다 [저장].
//   참고 표에 없는 이름+양은 서버 AI(ai-assist meal_photo 글 입력)가 추정 — 요청 4323 결정 '붙여넣기 없을 때만 추측해서 채워': 붙여 넣은 값·사람이
//   넣은 값(참고 표 코드 없이 숫자가 있는 칸, repeat-meal-paste.mjs userValues)은 이름·양을 바꿔도 추정으로 덮지 않는다.
//   MEALPHOTO(요청 4344): 사진은 기록 줄 photo 칸에(repeat-meal-photos.js — 폰 사진은 번호만 가리키고, 그 밖은 하루 기록 사진 길).
//   기록 줄 아래 작은 사진 칸 → 누르면 공용 크게 보기. 하루 목표(식사 습관 설정 fields.goal)가 있으면 '오늘' 줄이 목표 대비(글 + 작은 막대, 넘김 경고색).
// - 음주: HABITCHIP으로 잔 수 칸을 걷어 냄 — 홈 칩·시트 달력 칸 모두 조금 → 적당히 → 많이 → 안 마심(home-repeat.js cycleDrink). 옛 잔·병·캔 기록 줄은 그대로 남는다.
// - 저장은 챙길 것마다 한 줄로 차례대로(연타해도 누른 수만큼, 순서 그대로). 지우기는 휴지통만.
import {SLOTS, MEAL_ITEMS_MAX, MEAL_PHOTOS_MAX, slotByHour, slotName, foodName, itemFromRef, cleanItems, editItem, amountOptions, AMOUNT_MAX, AMOUNT_N_MAX, parseAmount, amountText, slotTotalText, mealTotals, totalText, fmtInt, goalProgress, hasGoal, goalPartText, goalBar, photoRefs, photoWithout, photoValue} from './repeat-meal-model.mjs';
import {mealGoalOf} from './repeat-model.mjs';
import {picsHtml, keepEach, phoneIds, openPics, mountPics} from './repeat-meal-photos.js'; // MEALPHOTO(요청 4344): 식사 사진 남기기·그리기·크게 보기
import {addEntry, updateEntry, trashEntry, restoreEntry, searchFood, mealText, mealParse, setEntryPhoto} from './repeat-data.js';
import {parseMealPaste, pasteTotalDiff, userValues, PASTE_KEYS} from './repeat-meal-paste.mjs'; // MEALPASTE: 붙여 넣은 영양 표 읽기 한 곳
import {notify} from './small-notice.js';
import {iconSvg} from './tree-icons.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
export const MD_SHAPES = new Set(['meal']); // HABITCHIP: 음주는 칩·시트 달력 칸(home-repeat.js cycleDrink)으로 — 잔 수 칸 없음
const FIND_MS = 250;
const Q_MAX = 20; // 음식 찾기 글 길이(표 글은 자르기 전에 통째로 읽는다 — MEALPASTE2)
const MEAL_BLANK_NAME = '새 음식';

// PHOTOSPEED(요청 4379 ③): 고른 사진마다 작은 사본 하나(하루 기록 길과 같은 1280px JPEG, diary-data.js shrinkPhoto)를 한 번만 만들어
// 하루 기록 길로 올린다. MEALPASTE(요청 4483): 사진은 기록용으로 남기기만 한다 — AI로 음식을 찾거나 계산하지 않는다.
const copyOf = file => import('./diary-data.js').then(m => m.shrinkPhoto(file)).catch(() => null);
const isPhoneApp = () => /KPTUAndroid/i.test(globalThis.navigator?.userAgent || '');

// ctx: {rt, entries(), setEntries(fn), markDone(id, day), undoDone(id, day), redraw(), chip(id), focus(sel), saveFail(what, retry), hour()}
export function createMealDrink(ctx) {
  const ui = new Map(); // trackId → {slot, q, results, unit, findSeq}
  const chains = new Map(); // trackId → 차례 저장 Promise
  const saved = new Map(); // entryId → 마지막으로 서버에 보낸 [data, estimated]
  // 식사 줄 칸(이름·양·숫자) 화면 상태(저장하지 않음): 키 = `서버줄id#몇째 칸`.
  const manual = new Set(); // 사람이 숫자 칸을 직접 고친 칸 — 이름·양을 바꿔도 그 숫자는 그대로
  const hints = new Map(); // 이름을 바꾼 뒤: {none:true}(참고 표에 없음 → 직접 넣기) · {rows}(고를 수 있는 후보)
  const realOf = new Map(); // 임시 id → 서버 id
  let seq = 0, findTimer = 0, phone = null; // phone: 폰 앱 사진 다리(폰 앱에서만 미리 불러 둔다 — [사진]을 누른 그 자리에서 고르기 길을 정하려고)
  const photoSent = new Map(); // 서버 줄 id → 마지막으로 서버에 보낸 photo 값(같은 값을 두 번 보내지 않게)
  const st = id => { if (!ui.has(id)) ui.set(id, {slot: slotByHour(ctx.hour()), q: '', results: null, unit: '', findSeq: 0}); return ui.get(id); };
  const of = (trackId, day) => ctx.entries().filter(e => e.track_id === trackId && e.day === day);
  const hist = trackId => ctx.entries().filter(e => e.track_id === trackId);
  const byId = id => { const list = ctx.entries(); return list.find(x => x.id === id) || list.find(x => x.id === realOf.get(id)) || null; };
  const sig = e => JSON.stringify([e.data, !!e.estimated]);
  const rid = id => realOf.get(id) || id;
  const keyOf = (entryId, i) => `${rid(entryId)}#${i}`;
  const dropKeys = entryId => { const p = `${rid(entryId)}#`; for (const m of [manual, hints]) for (const k of [...(m instanceof Set ? m : m.keys())]) if (k.startsWith(p)) m.delete(k); };
  const moveKeys = (from, to) => { const p = `${from}#`; for (const m of [manual, hints]) for (const k of [...(m instanceof Set ? m : m.keys())]) if (k.startsWith(p)) { const nk = `${to}#${k.slice(p.length)}`; if (m instanceof Set) { m.delete(k); m.add(nk); } else { m.set(nk, m.get(k)); m.delete(k); } } };
  const put = (id, patch) => ctx.setEntries(list => list.map(x => (x.id === id ? {...x, ...patch} : x)));
  const picsWaiting = e => !!e?.pics?.some(p => p.state === 'wait');
  const hasPhotos = e => !!(photoRefs(e?.photo).length || e?.pics?.length);

  // ---- 저장(챙길 것마다 차례대로) ----
  function persist(trackId, entryId) {
    const job = async () => {
      const cur = byId(entryId); if (!cur) return true;
      if (cur.tmp) {
        const row = await addEntry({trackId: cur.track_id, day: cur.day, kind: cur.kind, data: cur.data, estimated: !!cur.estimated}, ctx.rt);
        realOf.set(cur.id, row.id);
        moveKeys(cur.id, row.id); // 임시 id 열쇠로 들어간 '사람 숫자'·참고 표 상태를 서버 id 열쇠로 옮긴다(저장 답이 이름 입력보다 빨라도 표시를 잃지 않게)
        saved.set(row.id, JSON.stringify([cur.data, !!cur.estimated]));
        ctx.setEntries(list => list.map(x => (x.id === cur.id ? {...row, data: x.data, estimated: x.estimated, photo: x.photo ?? row.photo ?? null, ...(x.pics ? {pics: x.pics} : {})} : x)));
        const now = byId(row.id);
        if (now && sig(now) !== saved.get(row.id)) await patch(now);
        if (now?.photo && !picsWaiting(now)) await keepPhotoRef(now); // 남기는 중인 장이 있으면 다 끝난 뒤 한 번(savePhoto)
        return true;
      }
      await patch(cur);
      return true;
    };
    const p = (chains.get(trackId) || Promise.resolve()).then(job).then(() => true).catch(() => {
      ctx.saveFail('식사 기록을', () => void persist(trackId, entryId));
      return false;
    });
    chains.set(trackId, p);
    return p;
  }
  // 사진 가리키기는 기록 줄을 만든 뒤 따로 한 번 저장한다(사진 저장이 거절돼도 식사 기록은 남게). 실패하면 알림 한 줄, 화면의 사진 칸은 뺀다.
  async function keepPhotoRef(cur) {
    const val = JSON.stringify(cur.photo ?? null);
    if (photoSent.get(cur.id) === val) return;
    try { await setEntryPhoto(cur.id, cur.photo, ctx.rt); photoSent.set(cur.id, val); }
    catch {
      const now = byId(cur.id) || cur;
      if (!(now.data?.items || []).length) { // 사진만 남기던 줄 — 빈 기록 줄을 남기지 않는다(휴지통, 되돌리기 알림 없이)
        ctx.setEntries(list => list.filter(x => x.id !== now.id)); ctx.redraw();
        await trashEntry(now.id, ctx.rt).catch(() => {});
        notify('사진을 남기지 못했어요. 다시 올려 주세요.', {error: true});
        return;
      }
      put(cur.id, {photo: null, pics: null}); ctx.redraw();
      notify('사진은 남기지 못했어요. 식사 기록은 저장했어요.', {error: true});
    }
  }
  // PHOTOSPEED: 뒤에서 남기던 장이 다 끝나면(남기는 중 0) 지금 가리키기를 차례 저장에 한 번 얹는다. 아직 서버에 없는 줄(tmp)은 persist가 만든 뒤 보낸다.
  function savePhoto(t, entryId) {
    const p = (chains.get(t.id) || Promise.resolve()).then(async () => {
      const cur = byId(entryId);
      if (!cur || cur.tmp || picsWaiting(cur)) return;
      if (cur.photo == null && !photoSent.has(cur.id)) return; // 한 장도 못 남김 — 처음부터 없던 값을 보내지 않는다
      await keepPhotoRef(cur);
    }).then(() => true, () => true);
    chains.set(t.id, p);
    return p;
  }
  // MEALFIX4: 저장된 식사 기록의 사진 한 장 빼기(✕). 화면에서 바로 빼고 서버 photo 칸을 그 값으로 바꾼다(가리키기 번호만 — 폰 원본·올린 파일은 그대로,
  // 다시 계산하지 않음: 이름·양 그대로). 아직 서버에 없는 줄(tmp)은 화면 값만 바꾸면 저장 때 그 값이 간다. 서버가 거절하면 되돌리고 알림 한 줄.
  async function dropPhoto(t, entryId, i) {
    const cur = byId(entryId); if (!cur || !photoRefs(cur.photo).length) return;
    const before = cur.photo, next = photoWithout(before, i), pics0 = cur.pics || null;
    let k = -1; // 기기 안 미리보기 칸(pics)이 있으면 그 i번째 '남김' 칸도 같이 뺀다
    const pics = pics0 ? pics0.filter(p => p.state !== 'done' || ++k !== i) : null;
    put(cur.id, {photo: next, ...(pics0 ? {pics: pics.length ? pics : null} : {})}); ctx.redraw();
    if (!(cur.data?.items || []).length && !hasPhotos(byId(cur.id))) { void trash(t, cur.id); return; } // 사진만 남긴 줄의 마지막 장 = 줄째 휴지통(되돌리기)
    if (cur.tmp || picsWaiting(byId(cur.id))) return; // 남기는 중인 장이 끝나면 savePhoto가 그때 값으로
    const p = (chains.get(t.id) || Promise.resolve()).then(() => setEntryPhoto(rid(cur.id), next, ctx.rt)).then(() => { photoSent.set(rid(cur.id), JSON.stringify(next ?? null)); return true; }).catch(() => {
      put(cur.id, {photo: before, ...(pics0 ? {pics: pics0} : {})}); ctx.redraw();
      notify('사진을 빼지 못했어요. 다시 눌러 주세요.', {error: true});
      return false;
    });
    chains.set(t.id, p);
    await p;
  }
  async function patch(cur) {
    const s = sig(cur);
    if (saved.get(cur.id) === s) return;
    await updateEntry(cur.id, {data: cur.data, estimated: !!cur.estimated}, ctx.rt);
    saved.set(cur.id, s);
  }
  function newEntry(t, day, kind, data, estimated = false, photo = null) {
    const e = {id: `tmp-${Date.now()}-${++seq}`, track_id: t.id, day, kind, data, estimated, photo, source: 'app', memo: null, created_at: new Date().toISOString(), tmp: true};
    ctx.setEntries(list => [...list, e]);
    return e;
  }
  async function trash(t, id) {
    const e = byId(id); if (!e) return;
    await chains.get(t.id);
    const cur = byId(id); if (!cur) return;
    ctx.setEntries(list => list.filter(x => x.id !== cur.id)); ctx.redraw();
    if (cur.tmp) return;
    try {
      await trashEntry(cur.id, ctx.rt);
      notify('휴지통으로 옮겼어요.', {deleted: true, label: `${slotName(cur.data?.slot) || '음주'} 기록 삭제`, undo: async () => { const row = await restoreEntry(cur.id, ctx.rt); ctx.setEntries(list => [...list, row]); ctx.redraw(); return true; }});
    } catch {
      ctx.setEntries(list => [...list, cur]); ctx.redraw();
      notify('삭제하지 못했어요.', {error: true});
    }
  }

  // ---- 식사 ----
  const hintHtml = key => {
    const h = hints.get(key); if (!h) return '';
    if (h.busy) return '<div class="hrp-meal-hint" data-meal-hint aria-busy="true"><span class="hrp-mini" data-meal-busy>추정 중…</span></div>';
    if (h.est) return '<div class="hrp-meal-hint" data-meal-hint><span class="hrp-mini">AI가 추정한 값이에요. 맞는지 확인해 주세요.</span></div>';
    if (h.bad) return '<div class="hrp-meal-hint" data-meal-hint><span class="hrp-est" data-meal-bad>숫자 확인</span><span class="hrp-mini">표에서 숫자를 다 읽지 못했어요. 직접 수정해 주세요.</span></div>';
    if (h.none) return '<div class="hrp-meal-hint" data-meal-hint><span class="hrp-est" data-meal-manual>직접 넣기</span><span class="hrp-mini">표에 없는 음식이에요. 숫자를 넣어 주세요.</span></div>';
    return `<div class="hrp-meal-hint" data-meal-hint><span class="hrp-mini">다른 음식으로 계산</span>${h.rows.map((r, n) => `<button type="button" class="ds-chip" data-meal-swap="${n}">${esc(r.name)}</button>`).join('')}</div>`;
  };
  // 한 칸 = 첫 줄(이름·양·kcal·빼기 ✕ — ✕는 줄바꿈돼도 이름 줄에 붙는다) + 둘째 줄(탄·단·지) + 안내 줄.
  function mealItemHtml(it, i, entryId) {
    const opts = amountOptions(it.amount);
    const n = (k, label, cls = '') => `<input type="number" inputmode="decimal" min="0" step="any" class="${cls}" data-meal-k="${k}" value="${esc(it[k] ?? 0)}" aria-label="${esc(it.name)} ${label}">`;
    return `<div class="hrp-meal-it" data-meal-item="${i}"><div class="hrp-meal-l1">`
      + `<input type="text" class="hrp-meal-name" maxlength="40" data-meal-k="name" value="${esc(it.name)}" aria-label="음식 이름">`
      + `<select class="hrp-meal-amt" data-meal-k="amount" aria-label="${esc(it.name)} 양">${opts.map(a => `<option${a === (it.amount || '1인분') ? ' selected' : ''}>${esc(a)}</option>`).join('')}<option value="__own">직접 넣기…</option></select>`
      + `<label class="hrp-f">${n('kcal', '열량(kcal)', 'hrp-meal-kcal')}<span>kcal</span></label>`
      + `<button type="button" class="icon-btn hrp-x hrp-meal-x" data-meal-del aria-label="${esc(it.name)} 빼기">✕</button></div>`
      + `<div class="hrp-meal-l2"><span class="hrp-meal-mac"><label class="hrp-f"><span>탄</span>${n('carb_g', '탄수화물(g)')}</label><label class="hrp-f"><span>단</span>${n('protein_g', '단백질(g)')}</label><label class="hrp-f"><span>지</span>${n('fat_g', '지방(g)')}<span>g</span></label></span></div>`
      + hintHtml(keyOf(entryId, i)) + '</div>';
  }
  // PHOTOSPEED(요청 4379 ①): 이번에 고른 사진의 기기 안 미리보기 칸(pics, 저장하지 않음). 칸 크기는 서버 그림 칸(picsHtml)과 같다.
  // 남김(done) = 크게 보기·✕(서버 그림 칸과 같은 단추, data-pic-i = 가리키기 순서), 남기는 중(wait) = 흐린 그림, 못 남김(fail) = [다시]·✕.
  // 그림은 고른 파일(blob)·폰 사진 주소 그대로 — 저장이 끝나도 서버 그림으로 바꿔 그리지 않는다(깜박임 없음). 새로 열면 서버 그림 칸.
  function localPicsHtml(e) {
    let k = -1;
    const cells = e.pics.map((p, j) => {
      const img = `<span class="diary-photo"><img src="${esc(p.url)}" alt="" decoding="async"></span>`;
      if (p.state === 'done') { k++; return `<span class="hrp-meal-pic-cell"><button type="button" class="icon-btn act-photo-thumb hrp-meal-pic" data-meal-pic="${esc(e.id)}" data-pic-i="${k}" data-pic-on="" data-pic-state="done" aria-label="식사 사진 ${k + 1} 크게 보기">${img}</button><button type="button" class="icon-btn hrp-meal-pic-x" data-meal-pic-x="${esc(e.id)}" data-pic-i="${k}" aria-label="식사 사진 ${k + 1} 빼기" title="사진 빼기">×</button></span>`; }
      if (p.state === 'wait') return `<span class="hrp-meal-pic-cell"><span class="act-photo-thumb hrp-meal-pic" data-meal-pend="${esc(e.id)}" data-pic-state="wait" role="img" aria-busy="true" aria-label="사진 남기는 중" title="사진 남기는 중">${img}</span></span>`;
      return `<span class="hrp-meal-pic-cell"><span class="act-photo-thumb hrp-meal-pic" data-meal-pend="${esc(e.id)}" data-pic-state="fail" role="img" aria-label="남기지 못한 사진" title="남기지 못한 사진">${img}</span><button type="button" class="row-act hrp-meal-pic-retry" data-meal-pic-retry="${esc(e.id)}" data-pend-i="${j}">다시</button><button type="button" class="icon-btn hrp-meal-pic-x" data-meal-pend-x="${esc(e.id)}" data-pend-i="${j}" aria-label="남기지 못한 사진 빼기" title="사진 빼기">×</button></span>`;
    });
    return `<span class="hrp-meal-pics" role="group" aria-label="사진 ${e.pics.length}장">${cells.join('')}</span>`;
  }
  function mealEntryHtml(e) {
    const items = e.data?.items || [];
    return `<div class="hrp-meal-e" data-meal-entry="${esc(e.id)}">${items.map((it, i) => mealItemHtml(it, i, e.id)).join('')}`
      + `<div class="hrp-meal-e-foot">${e.pics?.length ? localPicsHtml(e) : picsHtml(e.id, e.photo)}${e.estimated ? '<span class="hrp-est" data-meal-est title="AI가 추정한 값이에요. 수정하면 사라져요.">추정</span>' : ''}<span class="hrp-form-gap"></span><button type="button" class="row-act" data-meal-save="${esc(e.id)}">저장</button></div></div>`;
  }
  function mealHtml(t, day) {
    const s = st(t.id), today = of(t.id, day), mine = today.filter(e => e.data?.slot === s.slot);
    const seg = `<span class="ds-seg ds-seg-sm ds-seg-meta" role="group" aria-label="끼니">${SLOTS.map(x => `<button type="button" class="ds-seg-btn" data-meal-slot="${x.id}" aria-pressed="${s.slot === x.id}">${x.name}${today.some(e => e.data?.slot === x.id && e.data.items?.length) ? '<span class="hrp-dot" aria-label="기록 있음"></span>' : ''}</button>`).join('')}</span>`;
    const find = `<div class="hrp-meal-find"><div class="hrp-meal-q-row"><textarea class="hrp-meal-q" data-meal-q rows="1" data-autogrow="6" data-keep-breaks enterkeyhint="done" placeholder="음식 찾기·표 붙여 넣기" aria-label="음식 찾기" autocomplete="off" spellcheck="false">${esc(s.q)}</textarea><button type="button" class="row-act hrp-meal-go" data-meal-go${s.busy ? ' disabled aria-busy="true"' : ''}>${s.busy ? '읽는 중…' : '입력'}</button></div><div class="hrp-meal-res" data-meal-results>${resultsHtml(s)}</div></div>`;
    return `<div class="hrp-ex-row">${seg}<button type="button" class="icon-btn" data-meal-photo aria-label="사진" title="사진">${iconSvg('camera', {size: 16})}</button><input type="file" accept="image/*" multiple hidden data-meal-file></div>`
      + mine.map(mealEntryHtml).join('')
      + `<div class="hrp-meal-e-foot"><button type="button" class="row-act" data-meal-add>+ 항목</button></div>` + find
      + `<p class="hrp-meal-total" data-meal-slot-total>${slotTotalInner(s, day, today)}</p>`
      + dayTotalHtml(t, today);
  }
  // 고른 끼니 합계 한 줄 + (방금 붙여 넣은 표의 합계와 10% 넘게 다르면) 옆에 작게 붙여 넣은 합계. 화면 상태만(저장하지 않음).
  function slotTotalInner(s, day, list) {
    const pd = s.pasteDiff && s.pasteDiff.day === day && s.pasteDiff.slot === s.slot ? s.pasteDiff.diffs : [];
    const diff = pd.length ? ` <small class="hrp-mini" data-meal-paste-diff title="붙여 넣은 표의 합계와 달라요">붙여 넣은 합계 ${esc(pd.map(d => (d.key === 'kcal' ? `${fmtInt(d.pasted)}kcal` : `${PASTE_NAMES[d.key]} ${d.pasted}g`)).join(' · '))}</small>` : '';
    return esc(slotTotalText(s.slot, list)) + diff;
  }
  // '오늘' 줄: 목표가 없으면 지금 모양 그대로(글 한 줄), 있으면 칸마다 '현재/목표' + 작은 막대(목표 대비 %), 넘으면 경고색(data-over).
  // 글자(textContent)는 repeat-meal-model.mjs dayGoalText와 같다. 목표가 있는지는 처음 그릴 때 정해져 모양이 바뀌지 않는다.
  function dayTotalInner(t, list) {
    const tot = mealTotals(list), goal = mealGoalOf(t);
    if (!hasGoal(goal)) return esc(`오늘 ${totalText(tot)}`);
    return '오늘 ' + goalProgress(tot, goal).map(p => `<span class="hrp-meal-goal-k" data-goal-k="${p.key}"${p.over ? ' data-over title="목표 넘김"' : ''}>${esc(goalPartText(p))}${p.goal ? `<i class="hrp-meal-goal-bar" style="--hrp-goal:${goalBar(p.pct)}%" aria-hidden="true"></i>` : ''}</span>`).join(' · ');
  }
  function dayTotalHtml(t, list) {
    const goal = hasGoal(mealGoalOf(t));
    return `<p class="hrp-meal-total${goal ? ' hrp-meal-goal' : ''}" data-meal-total${goal ? ' data-goal' : ''}>${dayTotalInner(t, list)}</p>`;
  }
  function resultsHtml(s) {
    if (!s.q || /[\r\n\t]/.test(s.q)) return ''; // 여러 줄 글은 [입력]으로 넣는다 — 찾기 결과 없음
    const rows = (s.results || []).map((r, i) => `<button type="button" class="row-act hrp-meal-hit" data-meal-ref="${i}">${esc(r.name)}<small class="hrp-mini">${esc(fmtInt(itemFromRef(r).kcal))}kcal/1인분</small></button>`).join('');
    return rows + `<button type="button" class="row-act hrp-meal-hit" data-meal-own>직접 넣기 '${esc(foodName(qText(s.q)))}'</button>`;
  }
  const NUM_KEYS = PASTE_KEYS;
  const PASTE_NAMES = {carb_g: '탄', protein_g: '단', fat_g: '지'};
  // 숫자·안내·합계를 줄을 다시 그리지 않고 바꾼다(입력 중 초점 지킴). 같은 칸이 홈 칸과 시트 칸에 둘 다 열려 있을 수 있어 모두 바꾼다.
  function paintMealNumbers(t, entryId) {
    const e = byId(entryId); if (!e) return;
    const ids = [...new Set([entryId, e.id, rid(entryId), ...[...realOf].filter(([, v]) => v === e.id).map(([k]) => k)])]; // 화면 줄이 아직 임시 id일 수 있다
    for (const box of document.querySelectorAll(`.hrp-md[data-md-track="${CSS.escape(t.id)}"]`)) {
      const eb = ids.map(id => box.querySelector(`[data-meal-entry="${CSS.escape(id)}"]`)).find(Boolean); if (!eb) continue;
      if (!e.estimated) eb.querySelector('[data-meal-est]')?.remove();
      else if (!eb.querySelector('[data-meal-est]')) eb.querySelector('.hrp-meal-e-foot')?.insertAdjacentHTML('afterbegin', '<span class="hrp-est" data-meal-est title="AI가 추정한 값이에요. 수정하면 사라져요.">추정</span>');
      (e.data?.items || []).forEach((it, i) => {
        const row = eb.querySelector(`[data-meal-item="${i}"]`); if (!row) return;
        for (const k of NUM_KEYS) { const el = row.querySelector(`[data-meal-k="${k}"]`); if (el && document.activeElement !== el) el.value = it[k] ?? 0; }
        const tmp = document.createElement('div'); tmp.innerHTML = hintHtml(keyOf(e.id, i));
        const old = row.querySelector('[data-meal-hint]'), next = tmp.firstElementChild;
        if (old && next) old.replaceWith(next); else if (old) old.remove(); else if (next) row.append(next);
      });
      const tot = box.querySelector('[data-meal-total]'); if (tot) tot.innerHTML = dayTotalInner(t, of(t.id, e.day));
      const stot = box.querySelector('[data-meal-slot-total]'); if (stot) stot.innerHTML = slotTotalInner(st(t.id), e.day, of(t.id, e.day));
    }
    ctx.chip(t.id);
  }
  // 이름을 바꾸면 공용 영양 참고 표에서 새 이름을 찾아 지금 양 기준으로 숫자를 다시 채운다(음식 찾기와 같은 표·같은 함수 searchFood).
  // 표에 없으면 숫자를 비우고 서버 AI(ai-assist meal_photo 글 입력, 요청 4323)가 이름+양으로 추정한다. 실패하면 '직접 넣기'. 사람이 숫자를 직접 고친 칸은 그대로 둔다.
  async function relookup(t, entryId, i, name) {
    const key = keyOf(entryId, i);
    let rows = [];
    try { rows = await searchFood(name, ctx.rt); } catch { rows = []; }
    const e = byId(entryId), cur = e?.data?.items?.[i];
    if (!cur || cur.name !== name || manual.has(key)) return; // 그 사이 칸이 바뀌었거나 사람이 숫자를 넣었다
    const low = name.toLowerCase(), hit = rows.find(r => foodName(r.name).toLowerCase() === low) || rows[0];
    let next;
    if (hit) {
      next = {...itemFromRef(hit, cur.amount || '1인분'), name};
      if (rows.length > 1) hints.set(key, {rows: [hit, ...rows.filter(r => r !== hit)].slice(0, 4)}); else hints.delete(key);
    } else {
      const {ref, ...rest} = cur; void ref;
      next = {...rest, kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0};
      hints.set(key, {busy: true});
    }
    put(e.id, {data: {...e.data, items: e.data.items.map((x, k) => (k === i ? next : x))}, estimated: false});
    paintMealNumbers(t, e.id);
    void persist(t.id, e.id);
    if (!hit) void aiFill(t, e.id, i, name);
  }
  // 표에 없는 음식: 서버 AI 추정(이름+양). 숫자 칸·안내 자리는 그대로 두고 값만 채운다(깜박임 없음). 실패·못 알아봄 = '직접 넣기'.
  async function aiFill(t, entryId, i, name) {
    const k0 = keyOf(entryId, i), e0 = byId(entryId), amount = e0?.data?.items?.[i]?.amount || '1인분';
    hints.set(k0, {busy: true}); paintMealNumbers(t, entryId);
    let got = null, failMsg = '';
    try {
      const r = await mealText(name, amount, ctx.rt);
      got = r?.food === false ? null : cleanItems(r?.items)[0] || null;
    } catch (error) { failMsg = error?.status === 429 && error.message ? error.message : ''; }
    const e = byId(entryId), cur = e?.data?.items?.[i], key = keyOf(entryId, i); // 그 사이 임시 id가 서버 id가 됐을 수 있다
    if (k0 !== key) hints.delete(k0);
    if (!cur || cur.name !== name || manual.has(key)) return; // 그 사이 칸이 바뀌었거나 사람이 숫자를 넣었다
    if (got && cur.amount !== amount) { void aiFill(t, entryId, i, name); return; } // 양이 바뀌었으면 새 양으로 다시
    if (!got) {
      hints.set(key, {none: true}); paintMealNumbers(t, entryId);
      if (failMsg) notify(failMsg, {error: true});
      return;
    }
    hints.set(key, {est: true});
    const next = {...cur, kcal: got.kcal, carb_g: got.carb_g, protein_g: got.protein_g, fat_g: got.fat_g};
    if (got.ref) next.ref = got.ref;
    put(e.id, {data: {...e.data, items: e.data.items.map((x, k) => (k === i ? next : x))}, estimated: true});
    paintMealNumbers(t, e.id);
    void persist(t.id, e.id);
  }
  // [저장]: 지금 바로 서버에 저장(자동 저장은 그대로). 성공하면 알림, 실패하면 오류 알림 + [다시 시도](persist가 띄움).
  async function save(t, entryId) {
    if (!byId(entryId)) return;
    if (await persist(t.id, entryId)) notify('저장했어요.');
  }
  // 직접 넣기: 그 끼니의 마지막 '추정 아님' 줄에 한 칸 더하기, 없으면 새 줄.
  function addMealItem(t, day, item) {
    const s = st(t.id), target = of(t.id, day).filter(e => e.data?.slot === s.slot && !e.estimated).at(-1);
    if (target && (target.data.items || []).length >= MEAL_ITEMS_MAX) { notify('한 끼에 15가지까지 넣을 수 있어요.'); return null; }
    const e = target || newEntry(t, day, 'meal', {slot: s.slot, items: []});
    put(e.id, {data: {...e.data, items: [...(e.data.items || []), item]}});
    s.q = ''; s.results = null;
    ctx.markDone(t.id, day); ctx.redraw(); void persist(t.id, e.id);
    return {id: e.id, index: (e.data.items || []).length};
  }
  // MEALPASTE(요청 4483): 붙여 넣은 표 → 그 끼니 줄들. 마지막 '추정 아님' 줄(사진만 남긴 줄 포함)에 다 들어가면 거기에, 아니면 새 줄 하나.
  // 붙여 넣은 값은 사람 값(manual) — 이름·양을 바꿔도 참고 표·AI 추정으로 덮지 않는다. 못 읽은 줄만 '숫자 확인' 안내.
  function pasteTable(t, day, parsed) {
    const s = st(t.id), items = parsed.rows.map(r => r.item);
    const target = of(t.id, day).filter(e => e.data?.slot === s.slot && !e.estimated).at(-1);
    const fits = target && (target.data.items || []).length + items.length <= MEAL_ITEMS_MAX;
    const e = fits ? target : newEntry(t, day, 'meal', {slot: s.slot, items: []});
    const start = (e.data.items || []).length;
    put(e.id, {data: {...e.data, items: [...(e.data.items || []), ...items]}, estimated: false});
    s.q = ''; s.results = null;
    parsed.rows.forEach((r, n) => { const key = keyOf(e.id, start + n); manual.add(key); if (r.bad) hints.set(key, {bad: true}); else hints.delete(key); });
    const diffs = pasteTotalDiff(items, parsed.total);
    s.pasteDiff = diffs.length ? {day, slot: s.slot, diffs} : null;
    ctx.markDone(t.id, day); ctx.redraw(); void persist(t.id, e.id);
    const bad = parsed.rows.filter(r => r.bad).length;
    if (parsed.over) notify(`한 끼에 15가지까지 넣을 수 있어요. 앞의 ${items.length}줄만 넣었어요.`);
    else if (bad) notify(`${items.length}줄을 넣었어요. ${bad}줄은 숫자를 확인해 주세요.`);
    else notify(`${items.length}줄을 넣었어요.`);
  }
  // 표에 없는 이름을 직접 넣을 때도 서버 AI가 1인분 숫자를 채워 준다(요청 4323).
  function ownAdd(t, day, name) {
    const at = addMealItem(t, day, {name, amount: '1인분', kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0});
    if (at) void aiFill(t, at.id, at.index, name);
  }
  // 손으로 적는 빈 줄(요청 issue 4344 F): 숫자 0, AI 추정 없음·'추정' 꼬리표 없음. 서버는 이름 1자 이상을 요구해 처음 이름은 '새 음식'(바로 고쳐 쓰게 이름 칸에 초점·선택).
  // 숫자 칸을 사람 값으로 취급(manual)해 이름·양을 바꿔도 참고 표·AI로 다시 채우지 않는다. 저장 길은 addMealItem 한 곳(persist).
  function blankAdd(t, day, name) {
    const at = addMealItem(t, day, {name, amount: '1인분', kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0});
    if (!at) return;
    manual.add(keyOf(at.id, at.index));
    ctx.focus(`[data-meal-entry="${CSS.escape(at.id)}"] [data-meal-item="${at.index}"] [data-meal-k="name"]`);
    setTimeout(() => document.activeElement?.matches?.('[data-meal-k="name"]') && document.activeElement.select(), 0);
  }
  // MEALPASTE(요청 4483): 사진 1~4장 → 그 끼니에 기록용으로 남기기만(AI로 음식 찾기·계산 없음). 고르자마자 음식 줄 없는 기록 줄 하나와
  // 고른 사진 미리보기 칸을 그리고(PHOTOSPEED ①), 사진 남기기는 뒤에서 장마다(폰 사진 번호 맞추기·하루 기록 길 2~3장 함께, 4379 ③⑤).
  // 남기는 중인 칸은 흐리게, 못 남긴 칸은 [다시]. 음식은 [+ 항목]·음식 찾기·표 붙여 넣기로 같은 줄에 채운다.
  // srcs: [{url(미리보기), file?(고른 파일), ref?(폰 앱 선택기로 고른 폰 사진 = 바로 가리키기), copy: Promise<작은 사본 File|null>}]
  function runPhotos(t, day, srcs, match) {
    const slot = st(t.id).slot;
    const pics = srcs.map(x => ({url: x.url, file: x.file || null, copy: x.copy, ref: x.ref || null, state: x.ref ? 'done' : 'wait'}));
    const allKnown = pics.every(p => p.ref);
    const e = newEntry(t, day, 'meal', {slot, items: []}, false, photoValue(pics.map(p => p.ref).filter(Boolean)));
    if (!allKnown) put(e.id, {pics});
    ctx.markDone(t.id, day); ctx.redraw(); void persist(t.id, e.id);
    if (!allKnown) void keepRest(t, day, e.id, match);
  }
  // 뒤에서 바뀐 사진 칸만 그 자리에서 다시 그린다(칸 전체를 다시 그리지 않는다 — 그사이 사람이 고치던 이름·숫자 칸을 덮지 않게).
  // 화면의 줄 id는 아직 임시 id일 수 있다(paintMealNumbers와 같은 규칙) — 임시·서버 id 둘 다 찾는다.
  function paintPics(entryId) {
    const cur = byId(entryId); if (!cur) return;
    const html = cur.pics?.length ? localPicsHtml(cur) : picsHtml(cur.id, cur.photo);
    const ids = new Set([entryId, cur.id]); for (const [tmp, real] of realOf) if (real === cur.id) ids.add(tmp);
    for (const id of ids) {
      for (const foot of document.querySelectorAll(`[data-meal-entry="${CSS.escape(id)}"] > .hrp-meal-e-foot`)) {
        const tpl = document.createElement('template'); tpl.innerHTML = html;
        const next = tpl.content.firstElementChild, old = foot.querySelector(':scope > .hrp-meal-pics');
        if (old && next) old.replaceWith(next); else if (old) old.remove(); else if (next) foot.prepend(next);
        mountPics(foot);
      }
    }
  }
  // 칸 하나 바꾸기(남김·못 남김). photo = 남긴 칸의 가리키기(칸 차례 그대로).
  function setPic(entryId, j, patch) {
    const cur = byId(entryId); if (!cur?.pics?.[j]) return null;
    const pics = cur.pics.map((p, n) => (n === j ? {...p, ...patch} : p));
    put(cur.id, {pics, photo: photoValue(pics.filter(p => p.state === 'done').map(p => p.ref))});
    return byId(entryId);
  }
  async function keepRest(t, day, entryId, match) {
    const ids = await match.catch(() => []);
    let pics = byId(entryId)?.pics || [];
    pics.forEach((p, j) => { if (p.state === 'wait' && ids[j]) setPic(entryId, j, {state: 'done', ref: {src: 'ph', id: ids[j]}}); });
    pics = byId(entryId)?.pics || [];
    paintPics(entryId);
    if (picsWaiting(byId(entryId))) {
      const files = pics.map(p => (p.state === 'wait' ? p.file : null));
      const copies = new Map(pics.filter(p => p.file).map(p => [p.file, p.copy]));
      await keepEach(files, day, {rt: ctx.rt, shrink: f => copies.get(f).then(c => c || f), onEach: (j, ref) => {
        // 칸 차례는 그사이 ✕로 바뀔 수 있다 — 같은 파일 칸을 찾아 바꾼다
        const at = (byId(entryId)?.pics || []).findIndex(p => p.file === files[j]);
        if (at >= 0) { setPic(entryId, at, ref ? {state: 'done', ref} : {state: 'fail'}); paintPics(entryId); }
      }});
    }
    settle(t, entryId);
  }
  function settle(t, entryId) {
    const cur = byId(entryId); if (!cur) return;
    paintPics(entryId);
    if (picsWaiting(cur)) return;
    const failed = (cur.pics || []).filter(p => p.state === 'fail').length;
    void savePhoto(t, entryId);
    if (failed) notify(`사진 ${failed}장을 남기지 못했어요. 사진 칸의 [다시]를 눌러 주세요.`, {error: true});
  }
  // 못 남긴 칸 [다시]: 같은 작은 사본으로 그 한 장만 다시 하루 기록 길로.
  async function retryPic(t, day, entryId, j) {
    const p = byId(entryId)?.pics?.[j]; if (!p || p.state !== 'fail' || !p.file) return;
    setPic(entryId, j, {state: 'wait'}); paintPics(entryId);
    await keepEach([p.file], day, {rt: ctx.rt, shrink: () => p.copy.then(c => c || p.file), onEach: (_, ref) => {
      const at = (byId(entryId)?.pics || []).findIndex(x => x.file === p.file);
      if (at >= 0) setPic(entryId, at, ref ? {state: 'done', ref} : {state: 'fail'});
    }});
    settle(t, entryId);
  }
  // 못 남긴 칸 ✕: 그 칸만 뺀다(남긴 칸·식사 기록은 그대로).
  function dropPend(t, entryId, j) {
    const cur = byId(entryId); if (!cur?.pics?.[j] || cur.pics[j].state !== 'fail') return;
    const pics = cur.pics.filter((_, n) => n !== j);
    put(cur.id, {pics: pics.length ? pics : null});
    if (!(cur.data?.items || []).length && !hasPhotos(byId(cur.id))) { void trash(t, cur.id); return; }
    paintPics(entryId);
  }
  // 고른 파일(폰·PC 기본 사진 고르기 창, 옛 판 폰 앱). 폰 앱이면 고른 파일을 폰 사진첩과 맞춰 번호를 찾는다(AI 계산과 함께, 뒤에서).
  async function pickPhotos(t, day, files) {
    const all = [...(files || [])].filter(f => /^image\//.test(f.type || ''));
    if (!all.length) return;
    const list = all.slice(0, MEAL_PHOTOS_MAX);
    if (all.length > list.length) notify(`사진은 한 번에 ${MEAL_PHOTOS_MAX}장까지 남겨요. 앞의 ${MEAL_PHOTOS_MAX}장만 남겼어요.`);
    const srcs = list.map(f => ({url: URL.createObjectURL(f), file: f, copy: copyOf(f)}));
    const match = isPhoneApp() ? phoneIds(list) : Promise.resolve([]);
    runPhotos(t, day, srcs, match);
  }
  // PHOTOPICK(폰 앱 0.5.53+, 요청 4379 ②①): 폰 앱 사진 선택기로 고르면 폰 사진 번호가 바로 온다 — 사진첩을 훑지 않고 그 번호를 가리킨다(올리기 없음).
  async function pickFromPhone(t, day) {
    const r = await phone.pickPhotos({max: MEAL_PHOTOS_MAX});
    if (!r) return;
    const items = (r.items || []).filter(x => !x.video).slice(0, MEAL_PHOTOS_MAX);
    if (!items.length) { if (!r.cancel) notify('사진을 받지 못했어요. 다시 눌러 주세요.', {error: true}); return; }
    if (r.missing) notify(`사진 ${r.missing}장은 폰 사진첩에서 찾지 못해 뺐어요.`);
    const srcs = items.map(it => ({url: phone.thumbUrl(it, 'small'), ref: {src: 'ph', id: it.phoneId}, copy: Promise.resolve(null)}));
    runPhotos(t, day, srcs, Promise.resolve([]));
  }
  // 찾기 글: 첫 글줄(탭은 빈칸), 앞 20자. 표가 아닌 여러 줄 글이 들어와도 찾기 칸은 한 줄.
  const qText = v => (String(v).split(/\r\n?|\n/).find(l => l.trim()) || '').replace(/\t/g, ' ').slice(0, Q_MAX);
  function find(t, q, full = q) {
    const s = st(t.id), my = ++s.findSeq;
    s.q = full; clearTimeout(findTimer);
    const paint = () => { for (const box of document.querySelectorAll(`.hrp-md[data-md-track="${CSS.escape(t.id)}"] [data-meal-results]`)) box.innerHTML = resultsHtml(s); };
    if (!q.trim()) { s.results = null; paint(); return; }
    paint();
    findTimer = setTimeout(async () => {
      let rows = [];
      try { rows = await searchFood(q, ctx.rt); } catch { rows = []; }
      if (my !== s.findSeq) return;
      s.results = rows; paint();
    }, FIND_MS);
  }

  // ---- 주인에게 주는 것 ----
  function panelHtml(t, day) {
    return `<div class="hrp-md hrp-${t.shape}" data-md-track="${esc(t.id)}">${mealHtml(t, day)}</div>`;
  }
  function onClick(b, t, day) {
    const s = st(t.id), box = b.closest('.hrp-md');
    if (b.matches('[data-meal-slot]')) { s.slot = b.dataset.mealSlot; ctx.redraw(); return true; }
    if (b.matches('[data-meal-pic]')) { const e = byId(b.dataset.mealPic); if (e && photoRefs(e.photo).length) void openPics(e.photo, +b.dataset.picI || 0, b); return true; }
    if (b.matches('[data-meal-pic-x]')) { void dropPhoto(t, b.dataset.mealPicX, +b.dataset.picI); return true; }
    if (b.matches('[data-meal-photo]')) {
      if (phone?.canPick?.()) void pickFromPhone(t, day); // 폰 앱 사진 선택기(0.5.53+)
      else box?.querySelector('[data-meal-file]')?.click(); // 옛 판 앱·폰 밖: 기본 사진 고르기 창(누른 그 자리에서 열어야 해서 기다리지 않는다)
      return true;
    }
    if (b.matches('[data-meal-pic-retry]')) { void retryPic(t, day, b.dataset.mealPicRetry, +b.dataset.pendI); return true; }
    if (b.matches('[data-meal-pend-x]')) { dropPend(t, b.dataset.mealPendX, +b.dataset.pendI); return true; }
    if (b.matches('[data-meal-save]')) { void save(t, b.dataset.mealSave); return true; }
    if (b.matches('[data-meal-add]')) { blankAdd(t, day, MEAL_BLANK_NAME); return true; }
    if (b.matches('[data-meal-ref]')) { const r = s.results?.[+b.dataset.mealRef]; if (r) addMealItem(t, day, itemFromRef(r)); return true; }
    if (b.matches('[data-meal-go]')) { void submit(t, day, box?.querySelector('[data-meal-q]')?.value ?? s.q); return true; }
    if (b.matches('[data-meal-own]')) { const name = foodName(qText(s.q)); if (name) blankAdd(t, day, name); return true; }
    if (b.matches('[data-meal-swap]')) {
      const eb = b.closest('[data-meal-entry]'), e = byId(eb?.dataset.mealEntry), i = +b.closest('[data-meal-item]')?.dataset.mealItem;
      const key = e && i >= 0 ? keyOf(e.id, i) : '', r = hints.get(key)?.rows?.[+b.dataset.mealSwap], cur = e?.data?.items?.[i];
      if (!r || !cur) return true;
      manual.delete(key); hints.delete(key);
      put(e.id, {data: {...e.data, items: e.data.items.map((x, k) => (k === i ? itemFromRef(r, cur.amount || '1인분') : x))}, estimated: false});
      ctx.redraw(); void persist(t.id, e.id); return true;
    }
    if (b.matches('[data-meal-del]')) {
      const eb = b.closest('[data-meal-entry]'), e = byId(eb?.dataset.mealEntry), i = +b.closest('[data-meal-item]')?.dataset.mealItem; if (!e || !(i >= 0)) return true;
      const items = e.data.items.filter((_, k) => k !== i);
      dropKeys(e.id);
      if (!items.length && !hasPhotos(e)) { void trash(t, e.id); return true; } // 사진이 남은 줄은 사진과 함께 남는다
      put(e.id, {data: {...e.data, items}, estimated: false}); ctx.redraw(); void persist(t.id, e.id); return true;
    }
    return false;
  }
  function onChange(el, t, day) {
    if (el.matches('[data-meal-file]')) { const fs = [...(el.files || [])]; el.value = ''; void pickPhotos(t, day, fs); return true; }
    if (el.matches('[data-meal-k]')) {
      const eb = el.closest('[data-meal-entry]'), e = byId(eb?.dataset.mealEntry), i = +el.closest('[data-meal-item]')?.dataset.mealItem;
      if (!e || !(i >= 0) || !e.data.items[i]) return true;
      const base = e.data.items[i], key = keyOf(e.id, i);
      const keepVals = manual.has(key) || (!e.estimated && userValues(base)); // 요청 4323: 붙여 넣은 값·사람 값이 있는 칸은 이름을 바꿔도 추측으로 덮지 않는다(다시 불러온 뒤에도)
      let k = el.dataset.mealK, val = el.value, ownAmount = false;
      if (k === 'amount' && val === '__own') { ownAmountInput(el, base); return true; }
      if (k === 'amount-t') { // 양 직접 넣기: 숫자와 단위를 글 한 칸에('1그릇'·'200g'·'반 공기'). 같은 단위 숫자만 바뀌면 영양 숫자도 비례(scaleItem), 단위가 달라지면 양 글자만
        k = 'amount'; val = [...String(val).trim()].slice(0, AMOUNT_MAX).join(''); ownAmount = true;
        if (!val) { ctx.redraw(); return true; }
        const bare = /^\d+(?:[.,]\d+)?$/.test(val) ? parseAmount(base.amount || '1인분') : null; // 숫자만 넣으면 그 줄의 단위를 붙인다('5' → '5병')
        if (bare) val = amountText(Math.min(AMOUNT_N_MAX, Number(val.replace(',', '.'))), bare.unit);
      }
      if (k === 'name' && !foodName(val)) { el.value = base.name; return true; }
      let next = editItem(base, k, val);
      if (k === 'amount' && manual.has(key)) next = {...base, amount: next.amount}; // 직접 넣은 숫자는 양을 바꿔도 그대로
      if (JSON.stringify(next) === JSON.stringify(base)) { if (ownAmount) ctx.redraw(); return true; }
      if (NUM_KEYS.includes(k)) { manual.add(key); hints.delete(key); }
      if (k === 'name') hints.delete(key);
      put(e.id, {data: {...e.data, items: e.data.items.map((x, n) => (n === i ? next : x))}, estimated: false});
      paintMealNumbers(t, eb.dataset.mealEntry); // 화면의 줄 id(아직 임시 id일 수 있음)로 찾는다
      if (ownAmount) ctx.redraw(); // 직접 넣은 값이 목록에 끼워진 고르기 칸으로
      void persist(t.id, e.id);
      if (k === 'name' && !keepVals) void relookup(t, e.id, i, next.name);
      return true;
    }
    return false;
  }
  // [직접 넣기…]를 고르면 그 칸이 숫자 칸으로 바뀐다(단위는 그 줄 그대로). 고치지 않고 나가면 원래 고르기 칸으로 돌려놓는다.
  function ownAmountInput(sel, item) {
    const inp = document.createElement('input');
    inp.type = 'text'; inp.inputMode = 'text'; inp.maxLength = AMOUNT_MAX; inp.className = 'hrp-meal-amt'; inp.value = item.amount || '1인분'; inp.placeholder = '1그릇';
    inp.dataset.mealK = 'amount-t'; inp.setAttribute('aria-label', `${item.name} 양 직접 넣기(숫자와 단위)`); inp.autocomplete = 'off'; inp.spellcheck = false;
    sel.value = [...sel.options].some(o => o.value === item.amount || o.text === item.amount) ? item.amount : sel.options[0].value;
    sel.replaceWith(inp); inp.focus(); inp.select();
    inp.addEventListener('blur', () => { if (inp.isConnected) inp.replaceWith(sel); });
  }
  // MEALPASTE3(요청 4483, 사용자 결정 12/16): 식사 칸 입력칸 하나가 처음부터 여러 줄을 받는 칸. 붙여 넣어도 저절로 읽지 않고 [입력](또는 Enter)으로 한 번에 읽는다.
  // 읽는 순서: ① 앱 안 읽기(parseMealPaste — 표·'항목: 값' 줄) ② 못 읽으면 서버 AI(meal_parse, 4000자까지). 결과는 칸 채우기에만 쓰고 저장은 사용자가 한다.
  // 영양 글이 아닌 짧은 한 줄(음식 이름)은 지금처럼 찾기·직접 넣기로 간다.
  const MEAL_TEXT_MAX = 4000;
  const looksNutrition = v => /[\r\n\t]/.test(v) || /kcal|칼로리|열량|탄수|단백|지방/i.test(v);
  async function submit(t, day, raw) {
    const s = st(t.id), text = String(raw ?? '').replace(/\r\n?/g, '\n');
    if (s.busy || !text.trim()) return;
    if (!looksNutrition(text)) { addByName(t, day, text); return; }
    const parsed = parseMealPaste(text);
    if (parsed) { pasteTable(t, day, parsed); return; }
    if ([...text].length > MEAL_TEXT_MAX) { notify(`글이 너무 길어요. ${MEAL_TEXT_MAX}자까지 읽을 수 있어요.`, {error: true}); return; }
    s.busy = true; ctx.redraw();
    let r = null;
    try { r = await mealParse(text, ctx.rt); } catch { r = null; }
    s.busy = false;
    const items = r && r.ok !== false && r.food ? cleanItems(r.items) : [];
    if (!items.length) { ctx.redraw(); notify('읽지 못했어요 — 직접 넣어 주세요', {error: true}); return; }
    pasteTable(t, day, {rows: items.map(item => ({item, bad: !PASTE_KEYS.some(k => Number(item[k]) > 0)})), total: null, over: 0});
  }
  function addByName(t, day, text) {
    const s = st(t.id), name = foodName(qText(text));
    if (!name) return;
    const hit = (s.results || []).find(r => foodName(r.name).toLowerCase() === name.toLowerCase());
    if (hit) addMealItem(t, day, itemFromRef(hit)); else ownAdd(t, day, name);
    ctx.focus('[data-meal-q]');
  }
  // composing: 한글 조합 중에는 칸 글을 고쳐 쓰지 않는다. 칸 글은 줄바꿈·길이를 지우지 않는다(찾기에만 첫 줄 앞 20자를 쓴다).
  function onInput(el, t, day, composing = false) {
    if (!el.matches('[data-meal-q]')) return false;
    const v = el.value;
    find(t, /[\r\n\t]/.test(v) ? '' : qText(v), v);
    return true;
  }
  function onEnter(el, t, day) {
    if (!el.matches('[data-meal-q]')) return false;
    void submit(t, day, el.value);
    return true;
  }
  const flushAll = () => Promise.all([...chains.values()]);
  // mount: 주인이 칸·시트를 그린 뒤 부른다 — 사진 칸에 그림을 붙인다(MEALPHOTO).
  // 폰 앱이면 사진 다리를 미리 불러 둔다([사진]을 누른 그 자리에서 선택기·파일 고르기 중 하나를 바로 연다).
  let warming = false;
  const warmPhone = () => { if (warming || !isPhoneApp()) return; warming = true; import('./phone-photos.js').then(m => { const p = m.phonePhotos(); return p.hello().then(() => { phone = p; }); }).catch(() => {}); };
  return {panelHtml, onClick, onChange, onInput, onEnter, flushAll, mount: root => { warmPhone(); mountPics(root); }};
}
