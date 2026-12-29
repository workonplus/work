// HAB-식사음주(요청 4184, 설계 docs/design/repeat-tracks.md 5-3·5-4·12·13·15-2 E·F절, 사용자 결정 12/12 18:31 "앱에 사진 올리면 알아서"):
// '습관' 줄 아래 식사·음주 빠른 입력 칸과 시트의 주간 합. home-repeat.js가 줄·시트의 주인이고, 이 파일은 두 모양의 칸 글(HTML)과
// 그 안 누름·입력 처리만 맡는다(그리기는 ctx.redraw로 주인에게). 기기 저장 없음 — 모든 값·지난번 값은 서버 기록 줄에서.
// - 식사: 끼니(지금 시각으로 미리 고름) · [사진](폰·PC 기본 사진 고르기 창) → MEALPASTE(요청 4483): 사진은 기록용으로 그 끼니에 남기기만 한다
//   (AI로 음식 찾기·열량 계산 없음). 다른 AI 채팅에서 받은 영양 표(탭 표·마크다운 표)를 칸에 붙여 넣으면 앱 안에서 표를 읽어
//   줄마다 채운다(repeat-meal-paste.mjs, AI 호출 없음). 못 읽은 줄은 그 줄만 '숫자 확인' 표시, 붙여 넣은 합계와 10% 넘게 다르면 끼니 합계 옆에 작게.
//   음식 찾기(참고 표)·[+ 항목]으로 직접 넣기도 된다. 맨 아래 하루 합계 한 줄(머리 = 보고 있는 날).
//   MEALDAY(요청 4184, 사용자 결정 12/20): 끼니에 '하루' — 지난 날에 새로 적을 때 미리 골라져 있다(firstSlot). '하루'와 끼니가 겹치면 더할지 바꿀지 한 번 묻고(withSlot),
//   저장한 기록의 끼니는 그 기록 아래 칸에서 옮긴다(moveSlot). 양 고르기 칸은 없다 — 이름에 양까지 쓴다('맥주 2병', nameQty·mealAsk가 읽음).
//   요청 issue 4344: 줄은 ✕ 하나(마지막 줄 ✕ = 묶음 휴지통+되돌리기 — 사진이 남은 묶음은 사진과 함께 남음). 요청 4323: 줄마다 [저장].
//   참고 표에 없는 이름+양은 서버 AI(ai-assist meal_photo 글 입력)가 추정 — 요청 4323 결정 '붙여넣기 없을 때만 추측해서 채워': 붙여 넣은 값·사람이
//   넣은 값(참고 표 코드 없이 숫자가 있는 칸, repeat-meal-paste.mjs userValues)은 이름을 바꿔도 추정으로 덮지 않는다.
//   MEALPHOTO(요청 4344): 사진은 기록 줄 photo 칸에(repeat-meal-photos.js — 폰 사진은 번호만 가리키고, 그 밖은 일기 사진 길).
//   기록 줄 아래 작은 사진 칸 → 누르면 공용 크게 보기. 하루 목표(식사 습관 설정 fields.goal)가 있으면 '오늘' 줄이 목표 대비(글 + 작은 막대, 넘김 경고색).
// - 음주: HABITCHIP으로 잔 수 칸을 걷어 냄 — 홈 칩·시트 달력 칸 모두 조금 → 적당히 → 많이 → 안 마심(home-repeat.js cycleDrink). 옛 잔·병·캔 기록 줄은 그대로 남는다.
// - 저장은 챙길 것마다 한 줄로 차례대로(연타해도 누른 수만큼, 순서 그대로). 지우기는 휴지통만.
import {SLOTS, DAY_SLOT, ONE, MEAL_ITEMS_MAX, MEAL_PHOTOS_MAX, firstSlot, slotClash, slotNames, dayHead, slotName, foodName, foodLabel, mergeAmount, nameQty, tableQty, mealAsk, itemFromRef, cleanItems, editItem, slotTotalText, mealTotals, totalText, fmtInt, goalProgress, hasGoal, goalPartText, goalBar, photoRefs, photoWithout, photoValue, pasteTotalDiff, userValues, PASTE_KEYS} from './repeat-meal-model.mjs';
import {mealGoalOf} from './repeat-model.mjs';
import {picsHtml, keepEach, phoneIds, openPics, mountPics} from './repeat-meal-photos.js'; // MEALPHOTO(요청 4344): 식사 사진 남기기·그리기·크게 보기
import {aiOn} from './ai-on.mjs';
import {addEntry, updateEntry, trashEntry, restoreEntry, searchFood, mealText, mealParse, setEntryPhoto} from './repeat-data.js';
import {notify, askActions} from './small-notice.js';
import {saveAsking, saveLook, saveAttrs, paintSave} from './save-guard.mjs';
import {keepMine, dropMine} from './kept-mine.js';
import {iconSvg} from './tree-icons.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
export const MD_SHAPES = new Set(['meal']); // HABITCHIP: 음주는 칩·시트 달력 칸(home-repeat.js cycleDrink)으로 — 잔 수 칸 없음
const FIND_MS = 250;
const Q_MAX = 20; // 음식 찾기 글 길이(표 글은 자르기 전에 통째로 읽는다 — MEALPASTE2)
const MEAL_BLANK_NAME = '새 음식';

// PHOTOSPEED(요청 4379 ③): 고른 사진마다 작은 사본 하나(일기 길과 같은 1280px JPEG, diary-data.js shrinkPhoto)를 한 번만 만들어
// 일기 길로 올린다. MEALPASTE(요청 4483): 사진은 기록용으로 남기기만 한다 — AI로 음식을 찾거나 계산하지 않는다.
const copyOf = file => import('./diary-data.js').then(m => m.shrinkPhoto(file)).catch(() => null);
const isPhoneApp = () => /KPTUAndroid/i.test(globalThis.navigator?.userAgent || '');

// ctx: {rt, entries(), setEntries(fn), markDone(id, day), undoDone(id, day), redraw(), chip(id), focus(sel), saveFail(what, retry), hour(), today()}
export function createMealDrink(ctx) {
  const ui = new Map(); // trackId → {slots(날짜 → 고른 끼니), q, results, findSeq}
  const chains = new Map(); // trackId → 차례 저장 Promise
  const saved = new Map(); // entryId → 마지막으로 서버에 보낸 [data, estimated]
  const going = []; // SAVE1: 지금 보내는 중인 기록 줄 id(보내기마다 하나)
  const failed = new Map(); // SAVE1: 기록 줄 id → 보내지 못한 값(sig). 화면 값이 그대로면 [저장]이 켜져 있다
  // 식사 줄 칸(이름·숫자) 화면 상태(저장하지 않음): 키 = `서버줄id#몇째 칸`.
  const manual = new Set(); // 사람이 숫자 칸을 직접 고친 칸 — 이름을 바꿔도 그 숫자는 그대로
  const hints = new Map(); // 이름을 바꾼 뒤: {none:true}(참고 표에 없음 → 직접 넣기) · {rows}(고를 수 있는 후보)
  const realOf = new Map(); // 임시 id → 서버 id
  let seq = 0, findTimer = 0, phone = null; // phone: 폰 앱 사진 다리(폰 앱에서만 미리 불러 둔다 — [사진]을 누른 그 자리에서 고르기 길을 정하려고)
  const photoSent = new Map(); // 서버 줄 id → 마지막으로 서버에 보낸 photo 값(같은 값을 두 번 보내지 않게)
  const swaps = new Map(); // MEALDAY: 새 기록 줄 id → '바꾸기'로 뺀 기록 줄들(새 줄이 서버에 저장된 뒤에만 휴지통으로, 거절되면 화면에 되돌려 놓는다)
  const st = id => { if (!ui.has(id)) ui.set(id, {slots: new Map(), q: '', results: null, findSeq: 0}); return ui.get(id); };
  // 그날 보이는 끼니: 사람이 고른 끼니 → 없으면 firstSlot. 오늘은 처음 그린 때의 끼니로 붙들어 둔다(적는 사이 시각이 넘어가도 칸이 바뀌지 않게).
  function slotOf(trackId, day) {
    const picked = st(trackId).slots, today = ctx.today();
    if (!picked.has(day) && day < today) return firstSlot(day, today, ctx.hour(), of(trackId, day));
    if (!picked.has(day)) picked.set(day, firstSlot(day, today, ctx.hour()));
    return picked.get(day);
  }
  const keepSlot = (trackId, day, slot) => st(trackId).slots.set(day, slot);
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
  // SAVE1: [저장] 상태. 아직 칸을 떠나지 않은 글자(eb = 화면의 그 기록 줄)도 onChange와 같은 셈으로 견준다.
  function typedIn(eb, e) {
    return [...eb?.querySelectorAll('[data-meal-k][data-typed]') || []].map(el => {
      const base = e.data?.items?.[+el.closest('[data-meal-item]')?.dataset.mealItem], k = el.dataset.mealK; if (!base) return '';
      if (k === 'name' && !foodName(el.value)) return 'blank'; // 이름을 지운 채로는 저장할 수 없다(칸을 떠나면 앞 이름으로 돌아온다)
      return JSON.stringify(editItem(base, k, el.value)) === JSON.stringify(mergeAmount(base)) ? '' : 'changed';
    });
  }
  function lookOf(entryId, eb = null) {
    const e = byId(entryId); if (!e) return 'off';
    const typed = typedIn(eb, e), id = rid(e.id), lost = [...failed].some(([k, v]) => rid(k) === id && v === sig(e));
    const busy = going.some(k => rid(k) === id) || picsWaiting(e);
    return saveLook({changed: typed.includes('changed') || (lost && !busy), busy, saved: !e.tmp && !typed.includes('blank')});
  }
  function paintSaves(trackId) {
    for (const b of document.querySelectorAll(`.hrp-md[data-md-track="${CSS.escape(trackId)}"] [data-meal-save]`)) paintSave(b, lookOf(b.dataset.mealSave, b.closest('[data-meal-entry]')));
  }
  function persist(trackId, entryId) {
    going.push(entryId); paintSaves(trackId);
    return send(trackId, entryId).then(ok => {
      going.splice(going.indexOf(entryId), 1);
      for (const k of [...failed.keys()]) if (rid(k) === rid(entryId)) failed.delete(k);
      const e = byId(entryId); if (!ok && e && saved.get(e.id) !== sig(e)) failed.set(entryId, sig(e));
      paintSaves(trackId);
      return ok;
    });
  }
  function send(trackId, entryId) {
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
    const p = (chains.get(trackId) || Promise.resolve()).then(job).then(() => { swapDone(entryId); return true; }).catch(error => {
      swapBack(entryId);
      // 앱 점검 03: 다른 곳에서 바뀐 기록을 덮지 않기로 했으면 그 기록을, 이미 삭제한 기록이면 줄을 빼서 보인다.
      const at = rid(entryId);
      if (error?.fresh) { const mine = byId(at); put(at, {data: error.fresh.data, estimated: error.fresh.estimated, photo: error.fresh.photo}); saved.set(at, sig(error.fresh)); dropKeys(at); ctx.redraw();
        if (mine) keepMine(`entry:${at}`, '식사 기록', () => { if (!byId(at)) { notify('그 기록이 지금 화면에 없어 저장하지 못했어요.', {error: true, record: false}); return false; } put(at, {data: mine.data, estimated: mine.estimated}); ctx.redraw(); void persist(trackId, at); }); return false; }
      if (error?.code === 'note_missing') { ctx.setEntries(list => list.filter(x => x.id !== at)); ctx.redraw(); notify('이미 삭제한 기록이에요.', {error: true}); return false; }
      const again = () => void persist(trackId, entryId);
      // 서버가 아직 '하루'를 모르면(DB 적용 전) 거절한다 — 적은 것은 화면에 그대로 두고 알린다. 끼니를 옮기거나 다시 시도하면 저장된다.
      if (byId(entryId)?.data?.slot === DAY_SLOT && /23514|app_repeat_entries_data_check/.test(`${error?.code || ''} ${error?.message || ''}`)) notify("'하루'로는 아직 저장할 수 없어요. 적은 것은 그대로 있으니 아래에서 끼니를 옮기거나 다시 시도해 주세요.", {error: true, actions: [{label: '다시 시도', run: ({close}) => { close(); again(); }}]});
      else ctx.saveFail('식사 기록을', again);
      return false;
    });
    chains.set(trackId, p);
    return p;
  }
  // ---- MEALDAY: '하루'와 끼니가 한날 겹칠 때 ----
  const swapKey = id => [...swaps.keys()].find(k => rid(k) === rid(id));
  function swapBack(entryId) {
    const held = swaps.get(swapKey(entryId)); if (!held) return;
    const gone = held.filter(h => !byId(h.id)); if (!gone.length) return;
    ctx.setEntries(list => [...list, ...gone]); ctx.redraw();
  }
  function swapDone(entryId) {
    const key = swapKey(entryId), all = swaps.get(key), made = byId(entryId); if (!all || !made || made.tmp) return; // 새 줄이 서버에 있을 때만 옛 줄을 뺀다
    swaps.delete(key);
    if (all.some(h => byId(h.id))) { ctx.setEntries(list => list.filter(x => !all.some(h => h.id === x.id))); ctx.redraw(); } // 다시 시도로 저장된 때
    void (async () => {
      const held = all.filter(h => !h.tmp); if (!held.length) return; // 저장하지 못한 채 남아 있던 줄은 서버에 없다
      const ok = await Promise.all(held.map(h => trashEntry(h.id, ctx.rt).then(() => true, () => false)));
      const out = held.filter((_, i) => ok[i]), stay = held.filter((_, i) => !ok[i]);
      if (stay.length) { ctx.setEntries(list => [...list, ...stay]); ctx.redraw(); notify(`${slotNames(stay)} 기록을 삭제하지 못했어요.`, {error: true}); }
      if (out.length) notify(`${slotNames(out)} 기록을 휴지통으로 옮겼어요.`, {deleted: true, label: `${slotNames(out)} 기록 삭제`, undo: async () => { const rows = await Promise.all(out.map(h => restoreEntry(h.id, ctx.rt))); ctx.setEntries(list => [...list, ...rows]); ctx.redraw(); return true; }});
    })();
  }
  // 음식 줄을 넣기 전에 한 번 묻는다. 겹치지 않으면 바로 run(). run(swap) = 줄을 만들고 저장, swap(새 줄 id) = 뺄 줄을 맡긴다. 닫으면 아무것도 안 바뀐다(쓴 글 그대로).
  let asking = false;
  async function withSlot(t, day, slot, anchor, run, skip = '') {
    const clash = () => slotClash(of(t.id, day), slot, skip);
    if (!clash().length) { run(() => {}); return; }
    if (asking) return;
    asking = true;
    const names = slotNames(clash()), pick = await askActions(anchor, {text: `${names}${/하루$/.test(names) ? '가' : '이'} 이미 있어요. 더할까요, 바꿀까요?`, note: `바꾸면 ${names} 기록은 휴지통으로 옮겨요.`,
      actions: [{value: null, label: '취소', kind: 'row-act'}, {value: 'swap', label: '바꾸기', kind: 'secondary'}, {value: 'add', label: '더하기', kind: 'primary'}]}).catch(() => null);
    if (pick === 'swap' && clash().some(e => e.tmp)) await chains.get(t.id); // 뺄 줄이 아직 저장 중이면 끝난 뒤에(답이 오기 전 줄이라고 빼기를 버리지 않는다)
    asking = false;
    if (!pick) { ctx.redraw(); return; }
    const held = pick === 'swap' ? clash() : [];
    if (held.length) ctx.setEntries(list => list.filter(x => !held.some(h => h.id === x.id)));
    run(id => { if (held.length) swaps.set(id, held); });
  }
  // 저장한 기록의 끼니 옮기기(점심 → 하루 등): 그 줄 data.slot 하나만 바꾼다.
  function moveSlot(t, day, entryId, slot, anchor) {
    const e = byId(entryId); if (!e || !slotName(slot) || e.data?.slot === slot) return;
    void withSlot(t, day, slot, anchor, swap => {
      const cur = byId(entryId); if (!cur) return; // 묻는 사이 임시 id가 서버 id가 됐을 수 있다
      put(cur.id, {data: {...cur.data, slot}}); swap(cur.id);
      keepSlot(t.id, day, slot); ctx.redraw(); void persist(t.id, cur.id);
    }, e.id);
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
    await saveAsking(() => updateEntry(cur.id, {data: cur.data, estimated: !!cur.estimated}, ctx.rt), null, null);
    saved.set(cur.id, s); dropMine(`entry:${cur.id}`);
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
  // 한 칸 = 첫 줄(이름(양까지 '맥주 2병')·빼기 ✕ — ✕는 늘 이름 줄 끝) + 둘째 줄(칼·탄·단·지, 2026-12-28 사용자 요청 순서) + 안내 줄.
  function mealItemHtml(it, i, entryId) {
    const name = esc(foodLabel(it));
    const n = (k, label, cls = '') => `<input type="number" inputmode="decimal" min="0" step="any" class="${cls}" data-meal-k="${k}" value="${esc(it[k] ?? 0)}" aria-label="${name} ${label}">`;
    return `<div class="hrp-meal-it" data-meal-item="${i}"><div class="hrp-meal-l1">`
      + `<input type="text" class="hrp-meal-name" maxlength="40" data-meal-k="name" value="${name}" aria-label="음식 이름과 양">`
      + `<button type="button" class="icon-btn hrp-x hrp-meal-x" data-meal-del aria-label="${name} 빼기">✕</button></div>`
      + `<div class="hrp-meal-l2"><span class="hrp-meal-mac"><label class="hrp-f"><span>칼</span>${n('kcal', '열량(kcal)', 'hrp-meal-kcal')}</label><label class="hrp-f"><span>탄</span>${n('carb_g', '탄수화물(g)')}</label><label class="hrp-f"><span>단</span>${n('protein_g', '단백질(g)')}</label><label class="hrp-f"><span>지</span>${n('fat_g', '지방(g)')}<span>g</span></label></span></div>`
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
  const goLook = text => saveLook({changed: !!String(text || '').trim()}); // SAVE1: 넣을 글이 있을 때만 [입력]이 켜진다
  function mealEntryHtml(e) {
    const items = e.data?.items || [];
    return `<div class="hrp-meal-e" data-meal-entry="${esc(e.id)}">${items.map((it, i) => mealItemHtml(it, i, e.id)).join('')}`
      + `<div class="hrp-meal-e-foot">${e.pics?.length ? localPicsHtml(e) : picsHtml(e.id, e.photo)}${e.estimated ? '<span class="hrp-est" data-meal-est title="AI가 추정한 값이에요. 수정하면 사라져요.">추정</span>' : ''}<span class="hrp-form-gap"></span><select class="hrp-meal-move" data-meal-move aria-label="끼니 옮기기">${SLOTS.map(x => `<option value="${x.id}"${e.data?.slot === x.id ? ' selected' : ''}>${x.name}</option>`).join('')}</select><button type="button" class="row-act" data-meal-save="${esc(e.id)}"${saveAttrs(lookOf(e.id))}>저장</button></div></div>`;
  }
  function mealHtml(t, day) {
    const s = st(t.id), slot = slotOf(t.id, day), list = of(t.id, day), mine = list.filter(e => e.data?.slot === slot);
    const seg = `<span class="ds-seg ds-seg-sm ds-seg-meta" role="group" aria-label="끼니">${SLOTS.map(x => `<button type="button" class="ds-seg-btn" data-meal-slot="${x.id}" aria-pressed="${slot === x.id}">${x.name}${list.some(e => e.data?.slot === x.id && e.data.items?.length) ? '<span class="hrp-dot" aria-label="기록 있음"></span>' : ''}</button>`).join('')}</span>`;
    const find = `<div class="hrp-meal-find"><div class="hrp-meal-q-row"><textarea class="hrp-meal-q" data-meal-q rows="1" data-autogrow="6" data-keep-breaks enterkeyhint="done" placeholder="음식 찾기·표 붙여 넣기" aria-label="음식 찾기" autocomplete="off" spellcheck="false">${esc(s.q)}</textarea><button type="button" class="row-act hrp-meal-go" data-meal-go${s.busy ? ' disabled aria-busy="true"' : saveAttrs(goLook(s.q))}>${s.busy ? '읽는 중…' : '입력'}</button></div><div class="hrp-meal-res" data-meal-results>${resultsHtml(s)}</div></div>`;
    return `<div class="hrp-ex-row">${seg}<button type="button" class="icon-btn" data-meal-photo aria-label="사진" title="사진">${iconSvg('camera', {size: 16})}</button><input type="file" accept="image/*" multiple hidden data-meal-file></div>`
      + mine.map(mealEntryHtml).join('')
      + `<div class="hrp-meal-e-foot"><button type="button" class="row-act" data-meal-add>+ 항목</button></div>` + find
      + `<p class="hrp-meal-total" data-meal-slot-total>${slotTotalInner(t, day, list)}</p>`
      + dayTotalHtml(t, day, list);
  }
  // 고른 끼니 합계 한 줄 + (방금 붙여 넣은 표의 합계와 10% 넘게 다르면) 옆에 작게 붙여 넣은 합계. 화면 상태만(저장하지 않음).
  function slotTotalInner(t, day, list) {
    const s = st(t.id), slot = slotOf(t.id, day), pd = s.pasteDiff && s.pasteDiff.day === day && s.pasteDiff.slot === slot ? s.pasteDiff.diffs : [];
    const diff = pd.length ? ` <small class="hrp-mini" data-meal-paste-diff title="붙여 넣은 표의 합계와 달라요">붙여 넣은 합계 ${esc(pd.map(d => (d.key === 'kcal' ? `${fmtInt(d.pasted)}kcal` : `${PASTE_NAMES[d.key]} ${d.pasted}g`)).join(' · '))}</small>` : '';
    return esc(slotTotalText(slot, list)) + diff;
  }
  // 하루 합계 줄(머리 = 보고 있는 날, dayHead): 목표가 없으면 지금 모양 그대로(글 한 줄), 있으면 칸마다 '현재/목표' + 작은 막대(목표 대비 %), 넘으면 경고색(data-over).
  // 글자(textContent)는 repeat-meal-model.mjs dayGoalText와 같다. 목표가 있는지는 처음 그릴 때 정해져 모양이 바뀌지 않는다.
  function dayTotalInner(t, day, list) {
    const tot = mealTotals(list), goal = mealGoalOf(t), head = dayHead(day, ctx.today());
    if (!hasGoal(goal)) return esc(`${head} ${totalText(tot)}`);
    return `${head} ` + goalProgress(tot, goal).map(p => `<span class="hrp-meal-goal-k" data-goal-k="${p.key}"${p.over ? ' data-over title="목표 넘김"' : ''}>${esc(goalPartText(p))}${p.goal ? `<i class="hrp-meal-goal-bar" style="--hrp-goal:${goalBar(p.pct)}%" aria-hidden="true"></i>` : ''}</span>`).join(' · ');
  }
  function dayTotalHtml(t, day, list) {
    const goal = hasGoal(mealGoalOf(t));
    return `<p class="hrp-meal-total${goal ? ' hrp-meal-goal' : ''}" data-meal-total${goal ? ' data-goal' : ''}>${dayTotalInner(t, day, list)}</p>`;
  }
  function resultsHtml(s) {
    if (!s.q || /[\r\n\t]/.test(s.q)) return ''; // 여러 줄 글은 [입력]으로 넣는다 — 찾기 결과 없음
    const rows = (s.results || []).map((r, i) => `<button type="button" class="row-act hrp-meal-hit" data-meal-ref="${i}">${esc(r.name)}<small class="hrp-mini">${esc(fmtInt(itemFromRef(r).kcal))}kcal</small></button>`).join('');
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
      const tot = box.querySelector('[data-meal-total]'); if (tot) tot.innerHTML = dayTotalInner(t, e.day, of(t.id, e.day));
      const stot = box.querySelector('[data-meal-slot-total]'); if (stot) stot.innerHTML = slotTotalInner(t, e.day, of(t.id, e.day));
    }
    ctx.chip(t.id);
  }
  // 이름을 바꾸면 이름 속 양까지 읽어(nameQty: '공기밥 2인분'·'닭가슴살 200g') 공용 영양 참고 표에서 숫자를 다시 채운다(음식 찾기와 같은 표·같은 함수 searchFood).
  // 병·줄·개처럼 표로 셀 수 없는 양('맥주 2병')이거나 표에 없으면 숫자를 비우고 서버 AI(ai-assist meal_photo 글 입력, 요청 4323)가 이름+양으로 추정한다. 실패하면 '직접 넣기'. 사람이 숫자를 직접 고친 칸은 그대로 둔다.
  async function relookup(t, entryId, i, name) {
    const key = keyOf(entryId, i), q = nameQty(name), want = q ? q.base : name;
    let rows = [];
    try { rows = tableQty(q) ? await searchFood(want, ctx.rt) : []; } catch { rows = []; }
    const e = byId(entryId), cur = e?.data?.items?.[i];
    if (!cur || cur.name !== name || manual.has(key)) return; // 그 사이 칸이 바뀌었거나 사람이 숫자를 넣었다
    const low = want.toLowerCase(), hit = rows.find(r => foodName(r.name).toLowerCase() === low) || rows[0];
    let next;
    if (hit) {
      next = itemFromRef(hit, name, q);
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
    const k0 = keyOf(entryId, i), ask = mealAsk(name);
    if (!aiOn(ctx.rt)) { hints.set(k0, {none: true}); paintMealNumbers(t, entryId); return; } // AI가 꺼진 계정(이슈 5071): 추정하지 않고 바로 '직접 넣기'
    hints.set(k0, {busy: true}); paintMealNumbers(t, entryId);
    let got = null, failMsg = '';
    try {
      const r = await mealText(ask.name, ask.amount, ctx.rt);
      got = r?.food === false ? null : cleanItems(r?.items)[0] || null;
    } catch (error) { failMsg = error?.status === 429 && error.message ? error.message : ''; }
    const e = byId(entryId), cur = e?.data?.items?.[i], key = keyOf(entryId, i); // 그 사이 임시 id가 서버 id가 됐을 수 있다
    if (k0 !== key) hints.delete(k0);
    if (!cur || cur.name !== name || manual.has(key)) return; // 그 사이 칸이 바뀌었거나 사람이 숫자를 넣었다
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
  // 한 칸 더하기(겹치면 먼저 묻는다 — withSlot). then(자리) = 넣은 뒤 할 일(AI 채우기·초점).
  const addItem = (t, day, anchor, item, then = () => {}) => void withSlot(t, day, slotOf(t.id, day), anchor, swap => { const at = addMealItem(t, day, item, swap); if (at) then(at); });
  // 그 끼니의 마지막 '추정 아님' 줄에 한 칸 더하기, 없으면 새 줄. '하루'는 하루치라 15가지를 넘으면 새 줄로 잇는다.
  function addMealItem(t, day, item, swap) {
    const s = st(t.id), slot = slotOf(t.id, day), last = of(t.id, day).filter(e => e.data?.slot === slot && !e.estimated).at(-1), full = (last?.data.items || []).length >= MEAL_ITEMS_MAX;
    if (full && slot !== DAY_SLOT) { notify('한 끼에 15가지까지 넣을 수 있어요.'); return null; }
    const e = (!full && last) || newEntry(t, day, 'meal', {slot, items: []});
    swap(e.id); keepSlot(t.id, day, slot);
    put(e.id, {data: {...e.data, items: [...(e.data.items || []), item]}});
    s.q = ''; s.results = null;
    ctx.markDone(t.id, day); ctx.redraw(); void persist(t.id, e.id);
    return {id: e.id, index: (e.data.items || []).length};
  }
  // MEALPASTE(요청 4483): 붙여 넣은 표 → 그 끼니 줄들. 마지막 '추정 아님' 줄(사진만 남긴 줄 포함)에 다 들어가면 거기에, 아니면 새 줄 하나.
  // 붙여 넣은 값은 사람 값(manual) — 이름을 바꿔도 참고 표·AI 추정으로 덮지 않는다. 못 읽은 줄만 '숫자 확인' 안내.
  const pasteTable = (t, day, anchor, parsed) => void withSlot(t, day, slotOf(t.id, day), anchor, swap => putTable(t, day, parsed, swap));
  function putTable(t, day, parsed, swap) {
    const s = st(t.id), slot = slotOf(t.id, day), items = parsed.rows.map(r => r.item);
    const target = of(t.id, day).filter(e => e.data?.slot === slot && !e.estimated).at(-1);
    const fits = target && (target.data.items || []).length + items.length <= MEAL_ITEMS_MAX;
    const e = fits ? target : newEntry(t, day, 'meal', {slot, items: []});
    swap(e.id); keepSlot(t.id, day, slot);
    // 이름 없이 숫자만 온 글: 바로 앞에 이름만 적고 숫자가 빈 줄이 있으면 새 줄을 만들지 않고 그 줄에 채운다.
    const had = e.data.items || [], last = had.at(-1), into = parsed.nameless && last && !PASTE_KEYS.some(k => Number(last[k]) > 0);
    if (into) items[0] = {...items[0], name: last.name, amount: last.amount};
    const start = into ? had.length - 1 : had.length;
    put(e.id, {data: {...e.data, items: [...had.slice(0, start), ...items]}, estimated: false});
    s.q = ''; s.results = null;
    parsed.rows.forEach((r, n) => { const key = keyOf(e.id, start + n); manual.add(key); if (r.bad) hints.set(key, {bad: true}); else hints.delete(key); });
    const diffs = pasteTotalDiff(items, parsed.total);
    s.pasteDiff = diffs.length ? {day, slot, diffs} : null;
    ctx.markDone(t.id, day); ctx.redraw(); void persist(t.id, e.id);
    const bad = parsed.rows.filter(r => r.bad).length;
    if (parsed.over) notify(`한 번에 15가지까지 넣을 수 있어요. 앞의 ${items.length}줄만 넣었어요.`);
    else if (bad) notify(`${items.length}줄을 넣었어요. ${bad}줄은 숫자를 확인해 주세요.`);
    else notify(`${items.length}줄을 넣었어요.`);
  }
  // 표에 없는 이름을 직접 넣을 때도 서버 AI가 이름에 적은 양의 숫자를 채워 준다(요청 4323·4184).
  const blank = name => ({name, amount: ONE, kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0});
  const ownAdd = (t, day, anchor, name) => addItem(t, day, anchor, blank(name), at => void aiFill(t, at.id, at.index, name));
  // 손으로 적는 빈 줄(요청 issue 4344 F): 숫자 0, '추정' 꼬리표 없음. 서버는 이름 1자 이상을 요구해 처음 이름은 '새 음식'(바로 고쳐 쓰게 이름 칸에 초점·선택).
  // 요청 4184: 이름('맥주 2병')을 쓰면 다른 줄과 같이 숫자를 채운다. 숫자를 먼저 직접 넣은 줄은 사람 값(manual)이라 채우지 않는다. 저장 길은 addMealItem 한 곳(persist).
  const blankAdd = (t, day, anchor, name) => addItem(t, day, anchor, blank(name), at => {
    ctx.focus(`[data-meal-entry="${CSS.escape(at.id)}"] [data-meal-item="${at.index}"] [data-meal-k="name"]`);
    setTimeout(() => document.activeElement?.matches?.('[data-meal-k="name"]') && document.activeElement.select(), 0);
  });
  // MEALPASTE(요청 4483): 사진 1~4장 → 그 끼니에 기록용으로 남기기만(AI로 음식 찾기·계산 없음). 고르자마자 음식 줄 없는 기록 줄 하나와
  // 고른 사진 미리보기 칸을 그리고(PHOTOSPEED ①), 사진 남기기는 뒤에서 장마다(폰 사진 번호 맞추기·일기 길 2~3장 함께, 4379 ③⑤).
  // 남기는 중인 칸은 흐리게, 못 남긴 칸은 [다시]. 음식은 [+ 항목]·음식 찾기·표 붙여 넣기로 같은 줄에 채운다.
  // srcs: [{url(미리보기), file?(고른 파일), ref?(폰 앱 선택기로 고른 폰 사진 = 바로 가리키기), copy: Promise<작은 사본 File|null>}]
  function runPhotos(t, day, srcs, match) {
    const slot = slotOf(t.id, day); keepSlot(t.id, day, slot);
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
    paintSaves(cur.track_id);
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
  // 못 남긴 칸 [다시]: 같은 작은 사본으로 그 한 장만 다시 일기 길로.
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
    if (b.matches('[data-meal-slot]')) { keepSlot(t.id, day, b.dataset.mealSlot); ctx.redraw(); return true; }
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
    if (b.matches('[data-meal-add]')) { blankAdd(t, day, b, MEAL_BLANK_NAME); return true; }
    if (b.matches('[data-meal-ref]')) { const r = s.results?.[+b.dataset.mealRef]; if (r) addItem(t, day, b, itemFromRef(r)); return true; }
    if (b.matches('[data-meal-go]')) { void submit(t, day, b, box?.querySelector('[data-meal-q]')?.value ?? s.q); return true; }
    if (b.matches('[data-meal-own]')) { const name = foodName(qText(s.q)); if (name) blankAdd(t, day, b, name); return true; }
    if (b.matches('[data-meal-swap]')) {
      const eb = b.closest('[data-meal-entry]'), e = byId(eb?.dataset.mealEntry), i = +b.closest('[data-meal-item]')?.dataset.mealItem;
      const key = e && i >= 0 ? keyOf(e.id, i) : '', r = hints.get(key)?.rows?.[+b.dataset.mealSwap], cur = e?.data?.items?.[i];
      if (!r || !cur) return true;
      manual.delete(key); hints.delete(key);
      const q = nameQty(cur.name), name = q ? `${foodName(r.name)} ${cur.name.slice(q.base.length).trim()}` : r.name; // 이름에 적은 양은 그대로 잇는다
      put(e.id, {data: {...e.data, items: e.data.items.map((x, k) => (k === i ? itemFromRef(r, name, q) : x))}, estimated: false});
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
    if (el.matches('[data-meal-move]')) { moveSlot(t, day, el.closest('[data-meal-entry]')?.dataset.mealEntry, el.value, el); return true; }
    if (el.matches('[data-meal-k]')) {
      el.removeAttribute('data-typed');
      const eb = el.closest('[data-meal-entry]'), e = byId(eb?.dataset.mealEntry), i = +el.closest('[data-meal-item]')?.dataset.mealItem;
      if (!e || !(i >= 0) || !e.data.items[i]) return true;
      const base = e.data.items[i], key = keyOf(e.id, i);
      const keepVals = manual.has(key) || (!e.estimated && userValues(base)); // 요청 4323: 붙여 넣은 값·사람 값이 있는 칸은 이름을 바꿔도 추측으로 덮지 않는다(다시 불러온 뒤에도)
      const k = el.dataset.mealK;
      if (k === 'name' && !foodName(el.value)) { el.value = foodLabel(base); paintSaves(t.id); return true; }
      const next = editItem(base, k, el.value);
      if (JSON.stringify(next) === JSON.stringify(mergeAmount(base))) { paintSaves(t.id); return true; }
      if (NUM_KEYS.includes(k)) { manual.add(key); hints.delete(key); }
      if (k === 'name') hints.delete(key);
      put(e.id, {data: {...e.data, items: e.data.items.map((x, n) => (n === i ? next : x))}, estimated: false});
      paintMealNumbers(t, eb.dataset.mealEntry); // 화면의 줄 id(아직 임시 id일 수 있음)로 찾는다
      void persist(t.id, e.id);
      if (k === 'name' && !keepVals) void relookup(t, e.id, i, next.name);
      return true;
    }
    return false;
  }
  // MEALPASTE3(요청 4483, 사용자 결정 12/16): 식사 칸 입력칸 하나가 처음부터 여러 줄을 받는 칸. 붙여 넣어도 저절로 읽지 않고 [입력](또는 Enter)으로 한 번에 읽는다.
  // 읽는 순서: ① 앱 안 읽기(parseMealPaste — 표·'항목: 값' 줄·모양 없는 글의 숫자) ② 못 읽거나 이름을 못 찾은 긴 글이면 서버 AI(meal_parse, 4000자까지). 결과는 칸 채우기에만 쓰고 저장은 사용자가 한다.
  // 영양 글이 아닌 짧은 한 줄(음식 이름)은 지금처럼 찾기·직접 넣기로 간다.
  const MEAL_TEXT_MAX = 4000;
  const looksNutrition = v => /[\r\n\t]/.test(v) || /kcal|㎉|칼로리|열량|탄수|단백|지방|탄단지|(?:^|[\s(/])[탄단지]\s*[:：]?\s*약?\s*\d/i.test(v);
  async function submit(t, day, anchor, raw) {
    const s = st(t.id), text = String(raw ?? '').replace(/\r\n?/g, '\n');
    if (s.busy || !text.trim()) return;
    if (!looksNutrition(text)) { addByName(t, day, anchor, text); return; }
    // 읽는 규칙은 붙여 넣을 때만 받는다(첫 화면 무게). 못 받으면 아래 AI 길로 간다.
    const parsed = await import('./repeat-meal-paste.mjs').then(m => m.parseMealPaste(text), () => null);
    if (s.busy) return;
    if (parsed && !parsed.prose) { pasteTable(t, day, anchor, parsed); return; }
    if (!parsed && [...text].length > MEAL_TEXT_MAX) { notify(`글이 너무 길어요. ${MEAL_TEXT_MAX}자까지 읽을 수 있어요.`, {error: true}); return; }
    s.busy = true; ctx.redraw();
    let r = null;
    try { r = [...text].length > MEAL_TEXT_MAX ? null : await mealParse(text, ctx.rt); } catch { r = null; }
    s.busy = false;
    const items = r && r.ok !== false && r.food ? cleanItems(r.items) : [];
    if (!items.length && parsed) { pasteTable(t, day, [...document.querySelectorAll(`.hrp-md[data-md-track="${CSS.escape(t.id)}"] [data-meal-go]`)].at(-1) || anchor, parsed); return; } // AI가 못 읽어도 찾은 숫자는 넣는다
    if (!items.length) { ctx.redraw(); notify('읽지 못했어요 — 직접 넣어 주세요', {error: true}); return; }
    const go = [...document.querySelectorAll(`.hrp-md[data-md-track="${CSS.escape(t.id)}"] [data-meal-go]`)].at(-1) || anchor; // 읽는 사이 다시 그린 [입력] 단추
    pasteTable(t, day, go, {rows: items.map(item => ({item, bad: !PASTE_KEYS.some(k => Number(item[k]) > 0)})), total: null, over: 0});
  }
  function addByName(t, day, anchor, text) {
    const s = st(t.id), name = foodName(qText(text));
    if (!name) return;
    const hit = (s.results || []).find(r => foodName(r.name).toLowerCase() === name.toLowerCase());
    if (hit) addItem(t, day, anchor, itemFromRef(hit)); else ownAdd(t, day, anchor, name);
    ctx.focus('[data-meal-q]');
  }
  // composing: 한글 조합 중에는 칸 글을 고쳐 쓰지 않는다. 칸 글은 줄바꿈·길이를 지우지 않는다(찾기에만 첫 줄 앞 20자를 쓴다).
  function onInput(el, t, day, composing = false) {
    const box = el.closest('.hrp-md');
    if (el.matches('[data-meal-k]')) { // SAVE1: 글자 하나만 바뀌어도 그 기록 줄의 [저장]이 켜지고, 되돌리면 꺼진다
      el.setAttribute('data-typed', '');
      const eb = el.closest('[data-meal-entry]'), b = eb?.querySelector('[data-meal-save]');
      if (b) paintSave(b, lookOf(b.dataset.mealSave, eb));
      return true;
    }
    if (!el.matches('[data-meal-q]')) return false;
    const v = el.value, go = box?.querySelector('[data-meal-go]');
    if (go && !go.disabled) paintSave(go, goLook(v));
    find(t, /[\r\n\t]/.test(v) ? '' : qText(v), v);
    return true;
  }
  function onEnter(el, t, day) {
    if (!el.matches('[data-meal-q]')) return false;
    void submit(t, day, el, el.value);
    return true;
  }
  const flushAll = () => Promise.all([...chains.values()]);
  // mount: 주인이 칸·시트를 그린 뒤 부른다 — 사진 칸에 그림을 붙인다(MEALPHOTO).
  // 폰 앱이면 사진 다리를 미리 불러 둔다([사진]을 누른 그 자리에서 선택기·파일 고르기 중 하나를 바로 연다).
  let warming = false;
  const warmPhone = () => { if (warming || !isPhoneApp()) return; warming = true; import('./phone-photos.js').then(m => { const p = m.phonePhotos(); return p.hello().then(() => { phone = p; }); }).catch(() => {}); };
  return {panelHtml, onClick, onChange, onInput, onEnter, flushAll, mount: root => { warmPhone(); mountPics(root); }};
}
