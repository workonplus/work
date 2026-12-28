// 노트 폴더 순서 바꾸기의 저장(노트 화면 basket-notes.js에서 떼어 낸 덩어리 — docs/rules/big-files.md). 처음 폴더 순서를 바꿀 때 받는다.
// 요청 3885(UI-바로반영): 놓는 즉시 새 자리로 보이고(알림·[되돌리기]도 곧바로) 서버 쓰기는 뒤에서 차례로(quick-places.js). 거절되면 서버에 있는 자리로 돌리고 까닭을 알린다.
// 자리 = {parent_id, sort_order}. 줄 사이에 놓아 위 폴더가 함께 바뀌는 것도 여기(폴더 '안으로' 옮기기는 basket-notes.js moveItems).
// 폴더 표가 생기기 전 노트(이름만 있고 폴더 id가 없음)는 맨 위 폴더 이름으로 이어진다. 그 폴더를 옮기기 전에 id를 적어 준다 — 화면은 먼저(name), 서버는 폴더 줄보다 앞서(adopt).
// 업무 자료 거울 폴더는 서버가 '화면이 본 위 폴더'를 지금과 견준다: 화면 값이 아니라 서버에 실제로 있는 자리(places)를 보낸다.
import {createPlaces} from './quick-places.js';
import {updateNoteFolder} from './note-folders-data.js';
import {folderSiblings} from './library-tree.js';
import {placeAt, stepPlan, isSamePlace} from './folder-look-model.mjs';
import {noteFolderErrorText} from './note-tree.mjs';
import {notify} from './small-notice.js';

const same = (a, b) => (a?.parent_id || null) === (b?.parent_id || null) && a?.sort_order === b?.sort_order;

// folders(): 화면의 폴더 줄. putFolder(id, 고치기). nameOnly(id) → 이름만으로 그 폴더에 든 노트 id들(화면에는 id를 바로 넣는다). adopt(노트 id들, 폴더 id): 그 노트들의 서버 쓰기.
// open(id): 그 폴더 펼침. moved(id): 옮긴 줄 반짝임.
export function createNoteFolderOrder({rt, scope, folders, putFolder, nameOnly, adopt, render, reread, open, moved}) {
  const sent = Object.create(rt, {api: {value: (path, options) => rt.api(path, {...options, keepalive: true})}}); // 놓은 직후 앱을 닫아도 보내던 요청은 끝까지 간다
  const spots = createPlaces({name: 'note-folder-order', render});
  const folder = id => folders().find(f => f.id === id) || null;
  const read = id => { const f = folder(id); return f ? {parent_id: f.parent_id || null, sort_order: f.sort_order} : null; };
  const line = spots.lane(read, (id, at) => { if (at) putFolder(id, f => ({...f, ...at})); });
  const siblings = parent => folderSiblings(folders(), {free: true, parentId: parent || null});
  function place(to, names = null) {
    const owner = scope();
    const job = spots.act(line, to, async () => {
      if (names?.ids.length && owner === scope()) await adopt(names.ids, names.id);
      for (const [id, at] of to) {
        const f = folder(id), now = line.places.get(id);
        if (owner !== scope() || !f || !now || same(now, at)) continue;
        const row = await updateNoteFolder(id, (now.parent_id || null) === (at.parent_id || null) ? {sort_order: at.sort_order} : at, sent, {...f, parent_id: now.parent_id});
        const saved = {parent_id: row.parent_id || null, sort_order: row.sort_order};
        line.places.set(id, saved);
        if (owner === scope() && same(read(id), at)) putFolder(id, x => ({...x, ...saved})); // 그 사이 또 옮겼으면 화면 자리는 그대로
      }
      return {};
    }, {fail: noteFolderErrorText});
    void job.then(r => { if (!r.ok && owner === scope()) reread(); }); // 그사이 다른 곳에서 바뀐 폴더일 수 있다
    return job;
  }
  // 바꾼 줄만 저장. 옮기는 폴더를 먼저 써서 서버가 거절하면 나머지 줄은 쓰지 않는다.
  function apply(id, parent, changes) {
    const f = folder(id); if (!f || !changes.length) return;
    const order = [...changes.filter(c => c.id === id), ...changes.filter(c => c.id !== id)];
    const to = new Map(order.map(c => [c.id, {parent_id: c.id === id ? parent || null : folder(c.id)?.parent_id || null, sort_order: c.order}]));
    const before = new Map([...to.keys()].map(key => [key, read(key)]));
    const names = f.parent_id ? null : {id, ids: nameOnly(id)};
    if (parent) open(parent);
    void place(to, names); moved(id);
    notify('폴더 순서를 바꿨어요.', {label: '폴더 순서 바꾸기', undo: async () => (await place(before)).ok});
  }
  return {
    // 끌어 놓기: over의 앞·뒤(after). 자리는 지금 화면의 형제 순서로 정한다.
    drop({id, parent, over, after}) {
      const f = folder(id); if (!f) return;
      const sibs = siblings(parent), at = sibs.filter(x => x.id !== id).findIndex(x => x.id === over) + (after ? 1 : 0);
      if ((f.parent_id || null) === (parent || null) && isSamePlace(sibs, id, at)) return;
      apply(id, parent, placeAt(sibs, id, at)); // 위 폴더가 달라지고 순서 값이 이미 맞아도 옮기는 줄은 늘 들어 있다
    },
    step(id, dir) { const f = folder(id); if (f) apply(id, f.parent_id || null, stepPlan(siblings(f.parent_id), id, dir)); },
    idle: spots.idle, // 앞서 바꾼 순서가 모두 서버에 들어갈(또는 거절될) 때까지
  };
}
