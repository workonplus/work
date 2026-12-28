// UI-바로반영(요청 이슈 3885): 업무 자료의 옮기기(자료 → 폴더, 폴더 → 폴더, 폴더 순서)·폴더 이름·색·[이름 순으로 정리]를 화면에 바로 반영하고 서버 쓰기는 뒤에서 하는 한 곳.
// 전에는 끌어 놓거나 [여기에 옮기기]를 누른 뒤 서버 쓰기와 목록 다시 읽기가 모두 끝나야 줄이 옮겨 보였고, 그동안 다른 조작도 막혔다.
//  - 화면에 먼저 놓기·차례대로 보내기·거절된 것만 제자리·다시 읽어 맞추기는 공용 바탕(quick-places.js). 여기는 업무 자료의 줄 모양과 서버 요청만 맡는다.
//  - 화면 자료(app_library_folder_items 줄·폴더 줄)는 부르는 쪽이 가진 배열 하나 그대로 고친다. 권한·순환·단 제한·틀은 서버(소유자 RLS·DB 트리거)가 지킨다.
import {createPlaces} from './quick-places.js';
import {writeMoves, undoMoves} from './library-move-write.mjs';
import {folderErrorText} from './library-tree.js';
import {setLibraryFolderColor, setFolderItemOrder} from './library-folder-data.js';

const T_FOLDERS = '/rest/v1/app_library_folders', T_ITEMS = '/rest/v1/app_library_folder_items', enc = encodeURIComponent;

// notes: 업무 메모 노트 줄(library-notes.js — inFolder·putOrder 화면 순서 값, setOrder 서버 쓰기). 없으면 노트 순서는 다루지 않는다.
// state() → {workspace, folders, items}(살아 있는 배열). render(): 다시 그리기. reload(): 서버에서 다시 읽고 그리기.
export function createQuickMoves({api: call, state, render = () => {}, reload = async () => {}, notes = null}) {
  const api = (path, opt) => call(path, {...opt, keepalive: true}); // 옮긴 직후 앱을 닫거나 다른 곳으로 가도 보내던 요청은 끝까지 간다
  const spots = createPlaces({name: 'library:move', render, reload}), act = (line, to, send, fail = folderErrorText) => spots.act(line, to, send, {fail});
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
  // 폴더 줄의 다른 칸(이름·색)은 자리와 따로 둔다: 이름 저장이 거절돼도 그 사이 옮긴 자리는 그대로다.
  const patchFolder = (id, part) => { const arr = state().folders, i = arr.findIndex(x => x.id === id); if (i >= 0) arr[i] = {...arr[i], ...part}; };
  const names = spots.lane(id => state().folders.find(x => x.id === id)?.name, (id, name) => patchFolder(id, {name}));
  const colors = spots.lane(id => state().folders.find(x => x.id === id)?.color ?? null, (id, color) => patchFolder(id, {color}));
  // 폴더 하나 안의 순서: 'm:'폴더(정한 순서 표시 item_sort) · 'f:'자료 · 'n:'노트. 열쇠 뒤에 폴더 id를 붙여, 그 사이 다른 폴더로 옮긴 자료의 값은 건드리지 않는다.
  const inside = spots.lane(key => {
    const [kind, id, folderId] = key.split('|');
    if (kind === 'm') return state().folders.find(x => x.id === folderId)?.item_sort ?? null;
    if (kind === 'f') return state().items.find(x => x.document_id === id && x.folder_id === folderId)?.sort_order ?? null;
    return notes?.inFolder(folderId).find(n => n.id === id)?.order ?? null;
  }, (key, value) => {
    const [kind, id, folderId] = key.split('|');
    if (kind === 'm') patchFolder(folderId, {item_sort: value});
    else if (kind === 'f') { const arr = state().items, i = arr.findIndex(x => x.document_id === id && x.folder_id === folderId); if (i >= 0) arr[i] = {...arr[i], sort_order: value}; }
    else if (notes?.inFolder(folderId).some(n => n.id === id)) notes.putOrder(id, value);
  });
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
  // 폴더 하나의 이름·색. 돌려줌 {job, undo}.
  const one = (line, id, value, write, fail) => {
    const was = line.read(id);
    const go = v => act(line, new Map([[id, v]]), async () => { await write(v); line.places.set(id, v); return {}; }, fail);
    return {job: go(value), undo: async () => (await go(was)).ok};
  };
  const renameFolder = (id, name) => one(names, id, name, v => api(`${T_FOLDERS}?id=eq.${enc(id)}&workspace_id=eq.${enc(state().workspace)}`, {method: 'PATCH', prefer: 'return=minimal', body: {name: v}}));
  const colorFolder = (id, color) => one(colors, id, color, v => setLibraryFolderColor(api, id, v), '폴더 색을 저장하지 못했어요');
  // [이름 순으로 정리]의 폴더 바로 안 파일·노트: files = [{document_id, sort_order}], rows = [{id, order}], '정한 순서'로. 파일과 표시는 서버 함수 한 번, 노트는 하나씩.
  function orderInside(folderId, files, rows) {
    const key = (kind, id = '') => `${kind}|${id}|${folderId}`;
    const to = new Map([[key('m'), 'manual'], ...files.map(f => [key('f', f.document_id), f.sort_order]), ...rows.map(n => [key('n', n.id), n.order])]);
    const was = new Map([...to.keys()].map(k => [k, inside.read(k)]));
    const go = plan => act(inside, plan, async () => {
      await setFolderItemOrder(api, folderId, plan.get(key('m')) === 'manual', files.map(f => ({document_id: f.document_id, sort_order: plan.get(key('f', f.document_id))})));
      for (const [k, v] of plan) if (k[0] !== 'n') inside.places.set(k, v);
      // 노트는 네 개씩 함께 보낸다(하나씩이면 많을 때 오래 걸리고, 그 사이 앱을 닫으면 나머지가 닿지 않는다). 하나라도 거절되면 들어간 것만 두고 나머지는 제자리로.
      const left = [...rows]; let bad = null;
      const next = async () => { for (let n = left.shift(); n; n = left.shift()) { const k = key('n', n.id); try { await notes.setOrder(n.id, plan.get(k)); inside.places.set(k, plan.get(k)); } catch (error) { bad = error; } } };
      await Promise.all([next(), next(), next(), next()]);
      if (bad) throw bad;
      return {};
    });
    return {job: go(to), undo: async () => (await go(was)).ok};
  }
  return {moveItems, moveFolders, renameFolder, colorFolder, orderInside, idle: spots.idle, fresh: spots.fresh};
}
