// UI-바로반영(요청 이슈 3885): 업무 자료의 옮기기(자료 → 폴더, 폴더 → 폴더, 폴더 순서)를 화면에 바로 반영하고 서버 쓰기는 뒤에서 하는 한 곳.
// 전에는 끌어 놓거나 [여기에 옮기기]를 누른 뒤 서버 쓰기와 목록 다시 읽기가 모두 끝나야 줄이 옮겨 보였고, 그동안 다른 조작도 막혔다.
//  - 화면에 먼저 놓기·차례대로 보내기·거절된 것만 제자리·다시 읽어 맞추기는 공용 바탕(quick-places.js). 여기는 업무 자료의 줄 모양과 서버 요청만 맡는다.
//  - 화면 자료(app_library_folder_items 줄·폴더 줄)는 부르는 쪽이 가진 배열 하나 그대로 고친다. 권한·순환·단 제한·틀은 서버(소유자 RLS·DB 트리거)가 지킨다.
import {createPlaces} from './quick-places.js';
import {writeMoves, undoMoves} from './library-move-write.mjs';
import {folderErrorText} from './library-tree.js';

const T_FOLDERS = '/rest/v1/app_library_folders', T_ITEMS = '/rest/v1/app_library_folder_items', enc = encodeURIComponent;

// state() → {workspace, folders, items}(살아 있는 배열). render(): 다시 그리기. reload(): 서버에서 다시 읽고 그리기.
export function createQuickMoves({api: call, state, render = () => {}, reload = async () => {}}) {
  const api = (path, opt) => call(path, {...opt, keepalive: true}); // 옮긴 직후 앱을 닫거나 다른 곳으로 가도 보내던 요청은 끝까지 간다
  const spots = createPlaces({name: 'library:move', render, reload}), act = (line, to, send) => spots.act(line, to, send, {fail: folderErrorText});
  const items = spots.lane(
    id => { const x = state().items.find(i => i.document_id === id); return {had: !!x, folder: x?.folder_id || null, order: x?.sort_order ?? null}; },
    (id, at) => {
      const arr = state().items, i = arr.findIndex(x => x.document_id === id);
      if (!at.had) { if (i >= 0) arr.splice(i, 1); }
      else if (i >= 0) arr[i] = {...arr[i], folder_id: at.folder, sort_order: at.order ?? null}; // 폴더가 바뀌면 서버도 순서 값을 비운다
      else arr.push({document_id: id, folder_id: at.folder, workspace_id: state().workspace, sort_order: at.order ?? null});
    });
  const folders = spots.lane(
    id => { const f = state().folders.find(x => x.id === id); return f ? {parent_id: f.parent_id || null, sort_order: f.sort_order} : null; },
    (id, at) => { const arr = state().folders, i = arr.findIndex(x => x.id === id); if (at && i >= 0) arr[i] = {...arr[i], ...at}; });
  const placeOf = folderId => (folderId ? {had: true, folder: folderId} : {had: false, folder: null});
  const sameItem = (a, b) => !!a && a.had === b.had && (a.folder || null) === (b.folder || null);
  // 자료 여럿을 폴더로(null = 폴더 밖). all(사진 묶음): 하나라도 거절되면 옮긴 것도 이전 자리로 되돌려 '모두 옮김 / 모두 그대로'.
  // 돌려줌 {job, undo}. job의 value = {done, failed, error, sent}. undo() = 아직 그 폴더에 있는 것만 이전 자리로(또 옮긴 것은 그대로).
  function moveItems(ids, folderId, {all = false} = {}) {
    const ws = state().workspace, at = placeOf(folderId), prev = new Map(ids.map(id => [id, items.read(id)]));
    const job = act(items, new Map(ids.map(id => [id, at])), async list => {
      const sent = list.map(id => ({id, ...items.places.get(id)}));
      const r = await writeMoves({api, ws, prev: sent, folderId, all, chunk: all ? 1 : undefined /* 사진 묶음은 한 장씩(하나라도 막히면 되돌림) */});
      // 화면이 몰랐던 연결 줄이 있었으면(writeMoves가 알아낸 자리) 실패한 것도 그 자리로 돌아간다.
      for (const p of sent) items.places.set(p.id, r.done.includes(p.id) ? at : {had: p.had, folder: p.folder});
      if (all && r.failed.length) {
        const w = id => `?document_id=eq.${enc(id)}&workspace_id=eq.${enc(ws)}`; let stuck = 0;
        for (const p of sent.filter(x => r.done.includes(x.id))) {
          try {
            if (!p.had) await api(T_ITEMS + w(p.id), {method: 'DELETE', prefer: 'return=minimal'});
            else await api(T_ITEMS + w(p.id), {method: 'PATCH', prefer: 'return=minimal', body: {folder_id: p.folder}});
            items.places.set(p.id, {had: p.had, folder: p.folder});
          } catch { stuck++; }
        }
        throw Object.assign(new Error('LIB_PHOTOSET_PARTIAL'), {partial: stuck});
      }
      if (!r.done.length) throw r.firstError || new Error('move failed');
      return {done: r.done, failed: r.failed, error: r.firstError, sent};
    });
    async function undo() {
      const still = ids.filter(id => sameItem(items.read(id), at));
      if (!still.length) return true;
      const r = await act(items, new Map(still.map(id => [id, prev.get(id)])), async list => {
        const first = await job, moved = first.ok ? first.value.sent.filter(p => list.includes(p.id) && first.value.done.includes(p.id)) : [];
        if (moved.length && !await undoMoves({api, ws, moved, folderId})) throw new Error('undo failed');
        for (const p of moved) items.places.set(p.id, {had: p.had, folder: p.folder});
        return {done: list, failed: []};
      });
      return r.ok;
    }
    return {job, undo};
  }
  // 폴더 줄 여럿의 위 폴더·순서. plan = [{id, parent_id?, sort_order}] — 적은 칸만 쓴다. 차례대로 쓰다 거절되면 멈추고, 이미 들어간 것은 그대로 둔다.
  // 돌려줌 {job, undo}. undo(mine) = mine(id)가 참인 줄만 이전 자리로(그 사이 또 바뀐 폴더는 그대로 — 판단은 부르는 쪽).
  function moveFolders(plan) {
    const prev = new Map(plan.map(p => [p.id, folders.read(p.id)]));
    const write = async (id, body) => {
      await api(`${T_FOLDERS}?id=eq.${enc(id)}&workspace_id=eq.${enc(state().workspace)}`, {method: 'PATCH', prefer: 'return=minimal', body});
      folders.places.set(id, {...folders.places.get(id), ...body});
    };
    const go = list => act(folders, new Map(list.map(({id, ...body}) => [id, {...folders.read(id), ...body}])), async ids => {
      for (const {id, ...body} of list) await write(id, body);
      return {done: ids, failed: []};
    });
    const job = go(plan);
    return {job, undo: async (mine = () => true) => {
      const list = plan.filter(p => mine(p.id)).map(({id, ...body}) => ({id, ...Object.fromEntries(Object.keys(body).map(k => [k, prev.get(id)[k]]))}));
      return !list.length || (await go(list)).ok;
    }};
  }
  return {moveItems, moveFolders, idle: spots.idle, fresh: spots.fresh};
}
