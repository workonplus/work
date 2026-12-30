// TRASH-화면2: 담당조직·사업 보고 [삭제]를 휴지통으로 보내는 공용 동작(두 화면이 함께 쓴다). TRASH-다른삭제 3단계: 자료실 폴더 [폴더 지우기]도 같은 흐름이다.
// 상태 판단은 app_trash_list(종류) 한 번의 결과뿐이다. 함수가 그 종류를 모르면(DB 적용 전) '준비 중'을 알리고 삭제 요청을 보내지 않는다.
// 서버 쪽 삭제 가로채기 트리거가 DELETE를 휴지통 표시로 바꾼다. 화면은 그 결과를 app_trash_list로 확인한 뒤에만 안내한다. 브라우저 저장소는 쓰지 않는다.
import {TRASH_STATE, TRASH_TEXT, otherDeleteText, otherDeleteBlockedText} from './project-trash-model.mjs';
import {offerUndoNotice} from './basket-record-delete.js';
import {askConfirm} from './small-notice.js';
import {quickAct, freshRead} from './quick-act.js';

// 휴지통 목록·되돌리기 호출은 trash-rpc.js 한 곳에 있다(basket-record-delete.js도 쓰는데, 이 파일이 그쪽을 불러오므로 서로 불러오지 않게 따로 뒀다).
import {readTrashKind, restoreFromTrashKind} from './trash-rpc.js';
export {readTrashKind, restoreFromTrashKind};

// 휴지통에 들어갔는지 한 번 확인(목록 한 번 읽기).
async function landedIn(kind, id, rt) {
  const after = await readTrashKind(kind, rt);
  return after.state === TRASH_STATE.READY && !!id && after.rows.some((row) => row.id === id);
}

// kind: 'organization' | 'report' | 'library_folder' | 'org_record' | 'project_record' | 'reading'.  id: 지울 행.  name: 확인창에 보일 이름.  detail: 확인창 글에 쓸 덧붙임(폴더: {folders, files}).
// remove(): 기존 [삭제] 요청(DELETE) 그대로. afterChange(): 목록 다시 읽기. 화면이 이미 바뀌었으면 isCurrent()가 false.
// hide·show(요청 3885 '누르면 바로'): 주면 확인 뒤 곧바로 그 줄을 화면에서 빼고(hide) '휴지통으로 옮겼어요 · 되돌리기'를 먼저 보인 뒤,
//   서버 일(지우기 요청 → 휴지통 확인 → 목록 다시 읽기)은 공용 바로 반영 부품(quick-act.js)이 뒤에서 한다. 서버가 거절하면 줄을 다시 보이고(show)
//   '저장하지 못했어요 [다시 시도]'. 지우기 요청이 실패로 보여도 휴지통에 이미 들어갔으면 성공으로 본다(다시 시도가 휴지통 행을 영구 삭제하지 않게).
//   주지 않으면 지금처럼 서버 확인을 기다린 뒤 안내한다.
// 반환 status: 'moved'(목록으로 확인 — hide를 주면 화면 반영 기준) | 'cancelled' | 'blocked'(준비 중·확인 실패, 삭제 요청 없음) | 'unconfirmed' | 'failed'
export async function deleteToTrash({kind, id, name, detail = null, remove, afterChange = async () => {}, notify = () => {}, closeBefore = () => {}, hide = null, show = null, rt = window.KPTURuntime, anchor = globalThis.document?.activeElement, ask = (text) => askConfirm(anchor, {text, ok: '휴지통으로'})}) {
  // 준비 확인은 지울 때마다 한다(DB 되돌리기로 휴지통이 없어진 뒤에 지우기 요청이 영구 삭제가 되지 않게 — 메모리에 적어 두지 않는다).
  const first = await readTrashKind(kind, rt);
  if (first.state !== TRASH_STATE.READY) {
    notify(otherDeleteBlockedText(kind, first.state));
    return {status: 'blocked', state: first.state};
  }
  const text = otherDeleteText(kind, name, detail);
  if (!(await ask(text.confirm))) return {status: 'cancelled'};
  // waitSent: 바로 반영일 때 서버 일의 결과('landed' | 'rejected' | 'unconfirmed'). 끝나기 전에 [되돌리기]를 눌러도 기다렸다가 되살린다.
  const undo = (waitSent) => async () => {
    const sent = waitSent ? await waitSent : 'landed';
    if (sent === 'rejected') return {status: 'restored', message: TRASH_TEXT.UNDO_DONE}; // 서버가 거절해 줄이 이미 다시 보임
    if (sent === 'unconfirmed') return {status: 'failed', message: TRASH_TEXT.NOT_CONFIRMED};
    const result = await restoreFromTrashKind(kind, id, rt);
    if (!result.ok) return {status: 'failed', message: result.message};
    try { await freshRead(afterChange); } catch { /* 목록 다시 읽기 실패는 다음 읽기 때 맞춰진다 */ }
    return {status: 'restored', message: TRASH_TEXT.UNDO_DONE};
  };
  if (typeof hide === 'function') {
    closeBefore();
    let landed = false;
    const job = quickAct({key: `trash:${kind}:${id}`, apply: hide, revert: typeof show === 'function' ? show : () => {},
      send: async () => {
        try { await remove(); } catch (error) { if (!(await landedIn(kind, id, rt))) throw error; }
        landed = await landedIn(kind, id, rt);
      }});
    const sent = job.then((r) => !r.ok ? 'rejected' : landed ? 'landed' : 'unconfirmed');
    offerUndoNotice({deleted: true, text: text.moved, onUndo: undo(sent)});
    void sent.then(async (state) => {
      if (state === 'unconfirmed') notify(TRASH_TEXT.NOT_CONFIRMED);
      try { await freshRead(afterChange); } catch { /* 위와 같음 */ }
    });
    return {status: 'moved', id, sent};
  }
  try {
    await remove();
  } catch (error) {
    return {status: 'failed', error};
  }
  const landed = await landedIn(kind, id, rt);
  closeBefore();
  try { await afterChange(); } catch { /* 목록 다시 읽기 실패는 다음 읽기 때 맞춰진다 */ }
  if (!landed) {
    notify(TRASH_TEXT.NOT_CONFIRMED);
    return {status: 'unconfirmed'};
  }
  offerUndoNotice({deleted: true, text: text.moved, onUndo: undo(null)});
  return {status: 'moved', id};
}


// S69-69 LIB-사각형폴더: 여럿을 한 번에 휴지통으로(확인은 부르는 쪽이 한 번 받았다 — 자료실 선택 [삭제]).
// 하나씩 기존 [삭제] 요청(remove(id)) → 목록 한 번 다시 읽기 → 휴지통 목록으로 확인된 것만 '… · 되돌리기' 한 줄(누르면 모두 되살림).
// 반환 status: 'moved' | 'partial'(일부 요청 실패) | 'blocked' | 'unconfirmed' | 'failed', moved: 휴지통에서 확인된 id들, error: 첫 실패.
// removeMany(ids)(선택): 서버가 여럿을 한 요청에 받는 종류(업무 자료)는 줄마다 대신 이것 한 번. 실패로 보여도 휴지통 목록으로 판정한다.
// hide(ids)·show(ids)(요청 3885 '누르면 바로'): 주면 곧바로 그 줄들을 화면에서 빼고(hide) 'n개를 휴지통으로 옮겼어요 · 되돌리기'를 먼저 보인 뒤,
//   서버 일(줄마다 지우기 요청 → 휴지통 확인 → 목록 다시 읽기)은 공용 바로 반영 부품(quick-act.js)이 뒤에서 한다. 휴지통에 들어가지 못한 줄은 다시 보이고(show)
//   하나도 못 들어갔으면 '저장하지 못했어요 [다시 시도]'. [되돌리기]는 서버 일이 끝나기를 기다렸다가 들어간 줄만 되살린다. 반환은 {status:'moved', moved: ids, sent}.
// 여럿 되살리기: 몇 개씩 나란히(수백 개를 되돌려도 오래 걸리지 않게). 첫 실패 글을 돌려준다('' = 모두 됨).
export async function restoreMany(kind, ids, rt) {
  let next = 0, bad = '';
  const work = async () => { while (next < ids.length) { const r = await restoreFromTrashKind(kind, ids[next++], rt); if (!r.ok) bad ||= r.message || TRASH_TEXT.UNDO_FAILED; } };
  await Promise.all(Array.from({length: Math.min(6, ids.length)}, work));
  return bad;
}
export async function deleteManyToTrash({kind, ids, remove, removeMany = null, afterChange = async () => {}, notify = () => {}, movedText = (n) => `${n}개를 휴지통으로 옮겼어요.`, hide = null, show = null, rt = window.KPTURuntime}) {
  const first = await readTrashKind(kind, rt);
  if (first.state !== TRASH_STATE.READY) {
    notify(otherDeleteBlockedText(kind, first.state));
    return {status: 'blocked', moved: []};
  }
  const list = [...new Set(ids || [])];
  if (typeof hide === 'function' && list.length) {
    let landed = [];
    const job = quickAct({key: `trash:${kind}:${list.join(',')}`, apply: () => hide(list), revert: () => (typeof show === 'function' ? show(list) : undefined),
      send: async () => {
        if (removeMany) { try { await removeMany(list); } catch { /* 아래 휴지통 확인으로 판정 */ } }
        else for (const id of list) { try { await remove(id); } catch { /* 아래 휴지통 확인으로 판정 */ } }
        const after = await readTrashKind(kind, rt);
        landed = after.state === TRASH_STATE.READY ? list.filter((id) => after.rows.some((row) => row.id === id)) : [];
        if (!landed.length) throw new Error('not moved');
      }});
    const sent = job.then((r) => {
      if (!r.ok) return [];
      const missed = list.filter((id) => !landed.includes(id));
      if (missed.length) { if (typeof show === 'function') show(missed); notify(TRASH_TEXT.NOT_CONFIRMED); }
      return landed;
    });
    offerUndoNotice({
      deleted: true,
      text: movedText(list.length),
      onUndo: async () => {
        const moved = await sent;
        if (!moved.length) return {status: 'restored', message: TRASH_TEXT.UNDO_DONE}; // 서버가 거절해 줄이 이미 다시 보임
        const bad = await restoreMany(kind, moved, rt);
        try { await freshRead(afterChange); } catch { /* 다음 읽기 때 맞춰진다 */ }
        return bad ? {status: 'failed', message: bad} : {status: 'restored', message: TRASH_TEXT.UNDO_DONE};
      },
    });
    void sent.then(async () => { try { await freshRead(afterChange); } catch { /* 위와 같음 */ } });
    return {status: 'moved', moved: list, sent};
  }
  const sent = [];
  let error = null;
  if (removeMany) { try { await removeMany(list); } catch (e) { error = e; } sent.push(...list); }
  else for (const id of ids || []) {
    try { await remove(id); sent.push(id); } catch (e) { error ??= e; }
  }
  try { await afterChange(); } catch { /* 다음 읽기 때 맞춰진다 */ }
  if (!sent.length) return {status: 'failed', moved: [], error};
  const after = await readTrashKind(kind, rt);
  const moved = after.state === TRASH_STATE.READY ? sent.filter((id) => after.rows.some((row) => row.id === id)) : [];
  if (!moved.length) {
    if (removeMany && error && after.state === TRASH_STATE.READY) return {status: 'failed', moved, error};
    notify(TRASH_TEXT.NOT_CONFIRMED);
    return {status: 'unconfirmed', moved, error};
  }
  offerUndoNotice({
    deleted: true,
    text: movedText(moved.length),
    onUndo: async () => {
      const bad = await restoreMany(kind, moved, rt);
      try { await afterChange(); } catch { /* 위와 같음 */ }
      return bad ? {status: 'failed', message: bad} : {status: 'restored', message: TRASH_TEXT.UNDO_DONE};
    },
  });
  return {status: error ? 'partial' : 'moved', moved, error};
}
