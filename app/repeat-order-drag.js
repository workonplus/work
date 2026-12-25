// 습관 카드 순서 바꾸기(표준 D6): PC 마우스 끌기·폰 꾹 눌러 끌기·카드에 초점을 두고 Alt+↑↓. 끌기는 공용 reorder-drag.js, 계산은 repeat-order.mjs, 저장은 아래 moveTrack. 습관 화면·습관 창을 열 때만 불러온다(홈 첫 그리기에 붙이지 않음).
// 화면을 먼저 바꾸고 저장은 뒤에서 차례로. 실패하면 서버에 남은 순서로 돌아가고 알린다. 알림 [되돌리기] = 원래 있던 습관 옆으로.
// S = home-repeat.js 상태(S.tracks의 줄 차례 = 화면 차례), active() 카드로 보이는 습관들, finding() 찾는 중(그때는 옮기지 않음), panel() 지금 시트·화면 칸.
import {mountReorder, dropIndexGrid} from './reorder-drag.js';
import {orderTracks, placeTrack, placeOf, keepOrder, planMove} from './repeat-order.mjs';
import {TRACK_FIELDS, updateTrack, holdReads} from './repeat-data.js';
import {notify} from './small-notice.js';

// ---- 저장 ----
// id를 place({after, before} = 옆 습관) 자리로. 저장 직전 서버의 지금 순서를 다시 읽어 그 위에서 계산하고, 읽은 sort 그대로인 줄만 고친다
// (다른 기기가 그사이 바꿨으면 0줄 → 다시 읽고 다시 계산). 대개 한 줄만 고친다. 잇달아 옮기면 하나씩 차례로.
// 돌려줌: 지금 서버의 습관 줄. 실패하면 error.rows = 그때까지 아는 줄(차례는 원래대로). 권한은 지금처럼 서버(주인만 RLS)가 본다.
let line = Promise.resolve();
export function moveTrack(id, place, rt = window.KPTURuntime) {
  const work = line.then(() => moveNow(id, place, rt));
  line = work.catch(() => {}); holdReads(work);
  return work;
}
async function moveNow(id, place, rt) {
  const at = `/rest/v1/app_repeat_tracks?workspace_id=eq.${encodeURIComponent(rt.context.read()?.workspace?.id || '')}&select=${TRACK_FIELDS}`;
  let rows = null;
  try {
    for (let turn = 0; turn < 4; turn++) {
      const got = await rt.api(`${at}&order=sort.asc,created_at.asc,id.asc&limit=200`, {singleFlight: false});
      if (!Array.isArray(got) || !got.some(t => t.id === id)) throw new Error('이미 없는 습관이에요.');
      rows = got;
      let clash = false;
      for (const s of planMove(rows, id, place)) {
        const done = await rt.api(`${at}&id=eq.${encodeURIComponent(s.id)}&sort=eq.${s.from}`, {method: 'PATCH', prefer: 'return=representation', body: {sort: s.sort}, singleFlight: false});
        if (!Array.isArray(done) || done.length !== 1) { clash = true; break; }
        rows = rows.map(t => (t.id === s.id ? done[0] : t));
      }
      if (!clash) return orderTracks(rows);
    }
    throw new Error('순서를 저장하지 못했어요.');
  } catch (error) { throw Object.assign(error instanceof Error ? error : new Error('순서를 저장하지 못했어요.'), {rows}); }
}
// 다시 챙기기 = 맨 아래로. 보관된 채(안 보임) 자리를 옮긴 뒤에 푼다 — 사이에 끊겨도 목록 가운데에 끼어들지 않는다.
export async function unarchiveTrack(id, rt = window.KPTURuntime) {
  await moveTrack(id, {}, rt);
  return updateTrack(id, {archived_at: null}, rt);
}

// ---- 화면 ----

export function createOrder({S, rt, scope, active, finding, panel, redraw, closeForm}) {
  let seq = 0, busy = 0, drag = null;
  // 저장이 돌려준 순서 값만 옮겨 적는다(그사이 이 화면이 고친 이름·목표는 그대로).
  const learn = rows => { const by = new Map((rows || []).map(r => [r.id, r])); S.tracks = S.tracks.map(t => { const r = by.get(t.id); return r ? {...t, sort: r.sort, updated_at: r.updated_at > t.updated_at ? r.updated_at : t.updated_at} : t; }); };
  async function move(id, place, {undoing = false} = {}) {
    const was = S.tracks, next = placeTrack(was, id, place);
    const seen = list => list.filter(t => !t.archived_at).map(t => t.id).join();
    if (seen(next) === seen(was)) return; // 보이는 차례가 그대로면 저장하지 않는다
    const back = placeOf(active(), id), key = scope();
    seq++; busy++;
    S.tracks = next; redraw();
    let fail = null, rows = null;
    try { rows = await moveTrack(id, place, rt); } catch (error) { fail = error; rows = error?.rows; }
    busy--;
    if (key !== scope()) return;
    learn(rows);
    if (!busy) { // 이어서 옮긴 것이 있으면 마지막 것이 정리한다
      const now = S.tracks, saved = orderTracks(now);
      if (saved.some((t, i) => t.id !== now[i].id)) { S.tracks = saved; redraw(); }
    }
    if (fail) {
      if (undoing) throw fail;
      notify('순서를 저장하지 못했어요.', {error: true, actions: [{label: '다시 시도', run: ({close}) => { close(); void move(id, place); }}]});
    } else if (!undoing) notify('습관 순서를 바꿨어요.', {label: '습관 순서 바꾸기', undo: () => move(id, back, {undoing: true})});
  }
  function mount(box) {
    if (!box.isConnected) return;
    drag?.destroy(); // 닫힌 시트에 붙어 있던 것
    // 잡은 뒤의 손짓이 바깥(판 밀어 닫기·옆 탭 밀기)으로 넘어가지 않게. 마우스 움직임은 끌기 부품이 창에서 받으므로 누름만 막는다.
    let held = false;
    const hold = e => { if (box.classList.contains('re-active')) { held = true; e.stopPropagation(); } };
    box.addEventListener('touchstart', () => { held = false; }, {passive: true});
    box.addEventListener('touchmove', hold, {passive: true});
    box.addEventListener('pointermove', e => { if (e.pointerType === 'touch') hold(e); });
    box.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch' && e.target.closest('[data-reorder-id]')) e.stopPropagation(); });
    box.addEventListener('touchend', e => { if (held) e.stopPropagation(); }, {passive: true});
    // 놓을 자리의 옆 카드(끄는 카드를 뺀 자리 번호 → 옆 습관).
    const placeAt = (id, index) => { const rest = active().filter(t => t.id !== id); return {after: rest[index - 1]?.id ?? null, before: rest[index]?.id ?? null}; };
    drag = mountReorder(box, {whole: true, altStep: true, escape: true, wholeExcept: 'button:not([data-repeat-card])', canDrag: () => !finding() && active().length > 1,
      ghost: el => el.querySelector('.hv-c-name')?.textContent || '',
      resolve: (x, y, dragEl) => { // 폰 한 줄·펼친 폴드와 PC 두 줄 격자. 끄는 중 카드가 다시 그려져도 같은 습관은 뺀다.
        const items = [...box.querySelectorAll('[data-reorder-id]')].filter(el => el.dataset.reorderId !== dragEl.dataset.reorderId); if (!items.length) return null;
        const index = dropIndexGrid(items.map(el => el.getBoundingClientRect()), x, y);
        return {listId: 'habits', index, before: items[index], after: items.at(-1)};
      },
      onDrop: ({id, index}) => { void move(id, placeAt(id, index)); },
      onStep: (id, dir) => {
        const list = active(), to = list.findIndex(t => t.id === id) + dir; if (to < 0 || to >= list.length) return;
        void move(id, placeAt(id, to)); panel()?.querySelector(`[data-repeat-card="${CSS.escape(id)}"]`)?.focus();
      }});
  }
  // 그만 챙기기 / 다시 챙기기(맨 아래로). 그만 챙기기 알림의 [되돌리기]는 있던 자리 그대로.
  async function setArchived(id, on) {
    const t = S.tracks.find(x => x.id === id); if (!t) return;
    const put = row => { S.tracks = S.tracks.map(x => (x.id === id ? row : x)); redraw(); };
    if (!on) {
      const row = await unarchiveTrack(id, rt);
      S.tracks = [...S.tracks.filter(x => x.id !== id), row]; redraw(); return;
    }
    const row = await updateTrack(id, {archived_at: new Date().toISOString()}, rt);
    closeForm(); put(row);
    notify(`'${t.name}'을(를) 그만 챙겨요. 기록은 남아 있어요.`, {label: `'${t.name}' 그만 챙기기`, undo: async () => { put(await updateTrack(id, {archived_at: null}, rt)); return {silent: true}; }});
  }
  // 목록을 다시 읽는 사이에 옮긴 것이 있으면 보이던 차례를 지킨다. mark = 읽기 시작할 때의 mark() 값(그때 이 부품이 없었으면 undefined).
  const mark = () => (busy ? -1 : seq);
  const keep = (rows, was = 0) => (busy || was !== seq ? keepOrder(rows, S.tracks) : rows);
  return {mount, mark, keep, setArchived};
}
