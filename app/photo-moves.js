// 사진 화면의 옮기기·폴더 쓰기(photos.js에서 떼어 낸 덩어리 — docs/rules/big-files.md): 원드라이브·구글 드라이브 사진 여러 장 옮기기, 폴더 삭제,
// 구글 드라이브 폴더 이름 바꾸기·새 폴더. 자료(tree·fItems·gdLevels …)와 그리기의 주인은 photos.js 그대로이고, 여기는 cx로 받은 읽기·고치기만 쓴다.
// 요청 3885(UI-바로반영): 누르면 화면부터 바꾸고 서버는 뒤에서. 거절되면 그것만 제자리로 + 까닭·[다시 시도].
//  - 사진 옮기기는 업무 자료·노트 순서와 같은 공용 바탕(quick-places.js): 이어 옮겨도 누른 순서대로 보내고, 다 보낸 뒤 폴더 장수를 다시 읽는다.
//  - 못 옮긴 사진이 있거나 사진이 화면이 알던 폴더에 없었으면(다른 기기에서 먼저 옮기거나 지움) 보던 폴더의 사진도 다시 읽어 맞춘다.
//  - 폴더 일은 quick-act.js. 폴더를 삭제하기 전에는 앞서 누른 것이 모두 끝나기를 기다린다 — 그 폴더에서 빼낸 사진이 아직 서버에 남은 채 함께 삭제되지 않게.
//  - 목록 읽기는 photos.js가 freshRead로 감싼다(옮기는 중에 연 폴더에 옛 목록이 보이지 않게).
// 폰 사진·폰 폴더는 여기 없다: 폰이 바꿀 때마다 확인 창을 띄우고, 거기서 거절하면 바뀌지 않는다(photos.js phoneOpGo).
import {createPlaces} from './quick-places.js';
import {quickAct, freshRead, isPending, writesSettled} from './quick-act.js';
import {notify, askConfirm, holdUndo, dropUndo} from './small-notice.js';
import {odLibrary, odPhotosMove, odFolderDelete, odErrorText} from './diary-onedrive.js';
import {gdMove, gdList, gdFolders, gdFolderCreate, gdFolderRename, gdFolderTrash} from './gdrive-photos.js';
import {takeItems, moveUndoGroups, folderErrorText, photoFolderById, photoFolderSubtree, photoSubfolders, photoFolderTrail, GDRIVE_TOP, PAGE_SIZE, toItem, appendItems} from './photos-model.mjs';
import {gdriveErrorText, gdriveKey, gdriveToItem, gdriveBefore} from './photo-sources-model.mjs';

const KEEP = {keepalive: true}; // 누른 직후 앱을 닫아도 보내던 요청은 끝까지 간다
const chunks = (list, n) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };

// 폴더 바로 안 사진 읽기. 원드라이브는 want장이 될 때까지 앞에서부터(보던 만큼), 구글 드라이브는 켠 폴더 사진 목록에서 그 폴더 것만(300장씩, 20쪽까지). alive() = 아직 이 답이 필요한지(아니면 null).
export async function odFolderPhotos(rt, id, want, sort) {
  let list = [], cursor = null;
  do { const page = await odLibrary(rt, {folderId: id, cursor, limit: PAGE_SIZE, sort}); list = appendItems(list, page.items.map(toItem)); cursor = page.next; } while (cursor && list.length < want);
  return {list, cursor};
}
export async function gdFolderPhotos(rt, id, alive) {
  const out = [];
  let before = null;
  for (let guard = 0; guard < 20; guard++) {
    const page = await gdList(rt, {before, limit: 300});
    if (!alive()) return null;
    const got = (Array.isArray(page?.items) ? page.items : []).map(gdriveToItem).filter(Boolean);
    out.push(...got.filter(x => x.folder === id));
    if (page?.more !== true || !got.length) break;
    before = gdriveBefore(got[got.length - 1]);
  }
  return out;
}

// cx: photos.js가 넘기는 것.
//  rt, body(그리는 상자), max(한 번에 보내는 장수), undoMs, owner() · tab() · busy() · listFor(tab)/setListFor(tab, 목록) · stripDrop(id) · stopSelect() · draw() · resetLists()
//  od = {tree() · at()/setAt(id) · open()(지금 원드라이브 폴더를 보는 중) · key()/items()/setItems()/forget()(받아 둔 폴더 사진) · reread()(보던 목록을 둔 채 다시 읽기) · loadTree()}
//  gd = {levels(Map) · opened(Set) · tree() · at()/setAt(id) · wide() · usable() · open()·key()·items()·setItems()·forget()·reread() · targets() · load(층) · problem(오류) · patch(id, 칸) · drop(Set) · folderOff()(켠 폴더 하나 줄임)}
export function createPhotoMoves(cx) {
  const {rt} = cx;
  // 뒤에서 일이 끝나 다시 그릴 때, 누르고 있거나(손가락 꾹 누르기 포함) 끄는 중이면 놓은 뒤로 미룬다(잡은 칸이 새로 만들어지면 꾹 누르기·끌기가 끊긴다 — 업무 자료 calmDraw와 같은 규칙).
  let pressed = false, dragging = false, late = null;
  const calm = draw => { if (pressed || dragging) late = draw; else { late = null; draw(); } };
  const letGo = () => { pressed = dragging = false; setTimeout(() => { if (late && !pressed && !dragging) { const draw = late; late = null; draw(); } }, 0); };
  cx.body.addEventListener('pointerdown', e => { dragging = false; pressed = e.button === 0; }, true);
  cx.body.addEventListener('dragstart', () => { dragging = true; }, true);
  for (const type of ['pointerup', 'drop', 'dragend']) window.addEventListener(type, letGo, true);
  // 마우스는 끌기가 시작될 때 온다(끄는 중 표시는 그대로, 놓을 때 그린다). 손가락은 화면이 움직이기 시작할 때 온다 — 손을 뗀 것과 같다.
  window.addEventListener('pointercancel', e => { if (e.pointerType === 'mouse') pressed = false; else letGo(); }, true);
  const draw = () => calm(cx.draw);

  // ---- 사진 여러 장 옮기기 ----
  // view = cx.od 또는 cx.gd의 폴더 사진 칸, enabled(폴더 id) = 켠 폴더인가(꺼진 폴더로 옮긴 사진은 [사진]·앨범에서도 빠진다), settled(dirty) = 다 보낸 뒤 맞추기.
  function mover(name, view, enabled, settled) {
    const where = new Map(), out = new Map(); // where: 사진 → 옮긴 곳. out: 목록 열쇠 → Map(사진 → {item, index(처음 목록의 자리)})
    let dirty = false, stale = false; // stale: 화면의 폴더 사진이 서버와 다를 수 있다
    const outOf = key => out.get(key) || out.set(key, new Map()).get(key);
    function show(key, id, get, set, on) {
      const gone = outOf(key), had = gone.get(id);
      if (!on) {
        const t = takeItems(get(), [id]); if (!t.taken.length) return;
        let index = t.taken[0].index;
        for (const i of [...gone.values()].map(x => x.index).sort((a, b) => a - b)) if (i <= index) index++;
        gone.set(id, {item: t.taken[0].item, index}); set(t.rest); cx.stripDrop(id);
      } else if (had) {
        gone.delete(id);
        const list = get().slice(); if (list.some(x => x.id === id)) return;
        list.splice(Math.max(0, had.index - [...gone.values()].filter(x => x.index < had.index).length), 0, had.item); set(list);
      }
    }
    const spots = createPlaces({name, render: draw, reload: async () => { const was = dirty, again = stale; dirty = stale = false; where.clear(); await settled(was); if (again) await view.reread(); draw(); }});
    const line = spots.lane(id => where.get(id) ?? null, (id, to) => {
      const from = where.get(id) ?? null, key = view.key();
      if (to === null) where.delete(id); else where.set(id, to);
      if (key !== null) show(key, id, view.items, view.setItems, to === null ? key !== from : to === key);
      const tab = cx.tab();
      if (!view.open() && (tab === 'all' || tab === 'albums')) show('tab:' + tab, id, () => cx.listFor(tab), list => cx.setListFor(tab, list), to === null || enabled(to));
      if (to !== null && !enabled(to) || from !== null && !enabled(from)) dirty = true;
    });
    // 받아 둔 목록이 옮길 곳 폴더의 것인데 거기에 넣을 칸을 모르면 그 목록은 버리고 다시 읽는다.
    const act = (to, send, fail) => {
      const sent = async ids => {
        try { const out = await send(ids); if (out.failed.length || out.elsewhere) stale = true; return out; }
        catch (error) { stale = true; throw error; }
      };
      const job = spots.act(line, to, sent, {fail}), key = view.key(), have = new Set(view.items().map(x => x.id));
      if (key !== null && [...to].some(([id, at]) => at === key && !have.has(id))) { view.forget(); draw(); }
      return job;
    };
    return {
      go: (ids, to, send, fail) => act(new Map(ids.map(id => [id, to])), send, fail),
      // 되돌리기: 옮긴 곳에서 빼고 제자리로. 제자리 목록을 이미 새로 받아 넣을 칸을 모르면 그 목록을 다시 읽는다.
      back(ids, to, send, fail) {
        for (const id of ids) if (!where.has(id)) where.set(id, to);
        const key = view.key(), blind = key !== null && key !== to && !ids.some(id => outOf(key).has(id));
        const job = act(new Map(ids.map(id => [id, null])), send, fail);
        if (blind) void job.then(() => { view.forget(); draw(); });
        return job;
      },
      landed: (ids, to) => { for (const id of ids) line.places.set(id, to); },
      forgot: key => out.delete(key), // 그 목록을 새로 받기 시작했다: 빼 둔 칸의 자리는 더 맞지 않는다
    };
  }
  const odFolder = id => photoFolderById(cx.od.tree(), id);
  const odFail = what => error => folderErrorText(error?.message) || `${what}: ${odErrorText(error)}`;
  const gdFail = what => error => `${what}: ${gdriveErrorText(error)}`;
  // [사진]·앨범 목록: 꺼진 폴더가 끼었거나 [폴더]를 보는 중이면 비우고 다시 받는다. 켠 폴더끼리면 내용이 그대로라 보던 목록을 둔다(크게 보기의 [삭제]·[별표]가 그 목록을 쓴다).
  const od = mover('photo-move:od', cx.od, id => odFolder(id)?.enabled !== false, async dirty => { cx.resetLists({keep: !dirty && cx.tab() !== 'folders'}); await cx.od.loadTree(); });
  const gdTarget = id => cx.gd.targets().find(t => t.id === id);
  const gd = mover('photo-move:gd', cx.gd, id => gdTarget(id)?.enabled === true, async dirty => { if (dirty || cx.tab() === 'folders') cx.resetLists({keep: false}); });

  // 원드라이브(원드라이브에서도 실제 이동). 50장씩. 곧바로 '옮겼어요 · 되돌리기'(원래 폴더로 같은 동작), 일부만 못 옮기면 그것만 제자리로 + 장수.
  function movePhotos(allIds, target) {
    const ids = allIds.filter(id => !/^(ph|gd):/.test(String(id)));
    if (ids.length < allIds.length) notify('폰·구글 드라이브 사진은 따로 선택해 옮겨 주세요(원드라이브 사진만 옮겨요).');
    if (!ids.length || cx.busy() || !cx.od.tree()) return;
    const o = cx.owner(), here = cx.od.open() ? cx.od.key() : null, away = m => here !== null && m.from !== here && m.from !== target; // away: 다른 기기에서 먼저 옮겨 둔 사진
    const name = odFolder(target)?.name || '', said = n => `${n}장을 '${name}'(으)로 옮겼어요`;
    cx.stopSelect();
    const job = od.go(ids, target, async () => {
      const moved = [], failed = [];
      for (const part of chunks(ids, cx.max)) {
        try { const res = await odPhotosMove(rt, part, target, KEEP); moved.push(...res.moved); failed.push(...Object.keys(res.failed)); }
        catch (error) { if (!moved.length && !failed.length) throw error; failed.push(...part); }
      }
      od.landed(moved.map(m => m.id), target);
      return {moved, failed, elsewhere: moved.some(away)};
    }, odFail('옮기지 못했어요'));
    const undo = async () => {
      const r = await od.back(ids, target, async () => {
        const first = await job, failed = []; let error = null, sent = 0;
        for (const [from, list] of moveUndoGroups(first.ok ? first.value.moved : [], target)) {
          sent += list.length;
          try { const res = await odPhotosMove(rt, list, from, KEEP); failed.push(...Object.keys(res.failed)); od.landed(list.filter(id => !res.failed[id]), null); }
          catch (e) { error = e; failed.push(...list); }
        }
        if (error && failed.length === sent) throw error;
        return {failed, elsewhere: first.ok && first.value.elsewhere};
      }, odFail('되돌리지 못했어요'));
      const bad = r.ok ? r.value.failed.length : 0;
      return r.ok && !bad ? {status: 'restored'} : {status: 'failed', message: bad ? `${bad}장은 되돌리지 못했어요.` : odFail('되돌리지 못했어요')(r.error)};
    };
    const entry = holdUndo({label: `옮기기 ${ids.length}장`, undo});
    notify(said(ids.length), {ms: cx.undoMs, entry});
    void job.then(r => {
      if (!r.ok) { dropUndo(entry.id); return; } // 까닭은 공용 실패 알림이 알린다
      const {moved, failed} = r.value, back = moved.filter(m => m.from !== target).length;
      if (!back) dropUndo(entry.id);
      if (failed.length && o === cx.owner()) notify(back ? `${said(back)} · ${failed.length}장은 못 옮겼어요` : `${failed.length}장을 옮기지 못했어요`, {error: true, ms: cx.undoMs, ...(back ? {entry} : {record: false})});
    });
  }
  function gdMovePicked(list, to) {
    if (!cx.gd.usable() || cx.busy() || !list.length || !to) return;
    const o = cx.owner(), ids = list.map(x => x.id), target = gdTarget(to), on = target?.enabled === true;
    const said = n => `${n}장을 '${target?.name || '폴더'}'(으)로 옮겼어요${on ? '' : ' · 그 폴더는 꺼져 있어 사진에 안 보여요'}`;
    cx.stopSelect();
    const job = gd.go(ids, to, async () => {
      const moved = [];
      for (const part of chunks(list, cx.max)) {
        try { const res = await gdMove(rt, part.map(x => x.gdId), to, KEEP), got = (Array.isArray(res?.moved) ? res.moved : []).map(gdriveKey); moved.push(...got); gd.landed(got, to); }
        catch (error) { cx.gd.problem(error); if (!moved.length) throw error; }
      }
      const done = new Set(moved);
      if (o === cx.owner()) { if (on) for (const id of moved) cx.gd.patch(id, {folder: to}); else cx.gd.drop(done); }
      return {failed: ids.filter(id => !done.has(id)), moved};
    }, gdFail('옮기지 못했어요'));
    notify(said(ids.length));
    void job.then(r => { if (r.ok && r.value.failed.length && o === cx.owner()) notify(r.value.moved.length ? `${r.value.moved.length}장을 옮겼어요 · ${r.value.failed.length}장은 못 옮겼어요` : `${r.value.failed.length}장을 옮기지 못했어요`, {error: true}); });
  }

  // ---- 폴더 삭제 ----
  const settleFirst = async load => { if (!isPending()) return; await writesSettled(); await load?.(); };
  async function deleteFolder(anchor, id) {
    if (cx.busy() || id === cx.od.tree()?.top?.id) return;
    await settleFirst(cx.od.loadTree);
    const f = odFolder(id); if (!f) return;
    // PHOTO-폴더스위치 ②: 사진·하위 폴더가 든 폴더도 확인 한 번 뒤 폴더째 원드라이브 휴지통으로.
    const full = f.total > 0 || photoSubfolders(cx.od.tree(), id).length > 0;
    if (!await askConfirm(anchor, {text: `'${f.name}' 폴더를 삭제할까요?`, note: full ? `안의 사진 ${f.total}장과 하위 폴더까지 폴더째 원드라이브 휴지통으로 가요(원드라이브에서 30일 안에 되살림).` : '원드라이브 휴지통으로 가요(30일 보관).', ok: '삭제', danger: true})) return;
    if (isPending()) return deleteFolder(anchor, id); // 묻는 사이 다른 것이 또 움직였다([다시 시도] 등): 끝난 뒤의 장수로 다시 묻는다
    const o = cx.owner(), gone = photoFolderSubtree(cx.od.tree(), id), rows = cx.od.tree().folders.filter(x => gone.has(x.id)), was = cx.od.at(), left = gone.has(was);
    // 서버 답 뒤(성공·실패 모두, [다시 시도]도): 답을 못 받고 실패로 본 때도 서버에 실제로 있는 나무로 맞춘다.
    const after = async ok => {
      if (o !== cx.owner()) return;
      if (ok && full) { cx.resetLists({keep: false}); cx.od.forget(); }
      await freshRead(cx.od.loadTree); draw();
    };
    notify('폴더를 삭제했어요');
    const r = await quickAct({key: `photo:folder:${id}:delete`, fail: odFail('폴더를 삭제하지 못했어요'),
      apply() { if (o !== cx.owner()) return; const t = cx.od.tree(); t.folders = t.folders.filter(x => !gone.has(x.id)); if (gone.has(cx.od.at())) cx.od.setAt(f.parent_id); draw(); },
      revert() { // 서버가 거절: 뺀 폴더를 모두 되살리고, 그 폴더를 보고 있었으면 그 자리로
        if (o !== cx.owner()) return;
        const t = cx.od.tree(), have = new Set(t.folders.map(x => x.id)); t.folders = [...t.folders, ...rows.filter(x => !have.has(x.id))];
        if (left && cx.od.at() === f.parent_id) cx.od.setAt(was);
        draw();
      },
      send: async () => { await odFolderDelete(rt, id, {contents: full, ...KEEP}); void after(true); }});
    if (!r.ok) await after(false);
  }
  async function gdTrashFolder(anchor, id) {
    const info = () => { for (const lv of cx.gd.levels.values()) { const f = lv.folders.find(x => x.id === id); if (f) return f; } return null; };
    if (cx.busy() || !cx.gd.usable()) return;
    await settleFirst();
    const f = info(); if (!f || f.making) return;
    if (!await askConfirm(anchor, {text: `'${f.name}' 폴더를 삭제할까요?`, note: `안의 파일과 하위 폴더도 함께 드라이브 휴지통으로 가요. ${cx.gd.trashNote}.`, ok: '드라이브 휴지통으로', danger: true})) return;
    if (isPending()) return gdTrashFolder(anchor, id);
    // 지운 폴더(또는 그 아래)를 보고 있었으면 그 위 폴더로(지우기 전 나무에서 찾는다).
    const {levels, opened} = cx.gd, o = cx.owner(), was = cx.gd.at(), tree = cx.gd.tree(), up = photoFolderById(tree, id)?.parent_id ?? null;
    const left = was !== null && photoFolderTrail(tree, was).some(x => x.id === id), to = cx.gd.wide() ? (up ?? GDRIVE_TOP) : (up && up !== GDRIVE_TOP ? up : null);
    const places = [...levels].flatMap(([key, lv]) => { const i = lv.folders.findIndex(x => x.id === id); return i < 0 ? [] : [{key, i}]; }), inner = levels.get(id), open = opened.has(id);
    const n = f.enabled && Number.isInteger(f.count) ? f.count : 0, count = by => { const top = levels.get(GDRIVE_TOP); if (top && Number.isInteger(top.total)) top.total = Math.max(0, top.total + by); };
    let off = false;
    const after = async error => {
      if (o !== cx.owner()) return;
      if (error) { cx.gd.problem(error); await Promise.all(places.map(p => cx.gd.load(p.key))); } // 답을 못 받은 때도 서버에 있는 대로
      else if (f.enabled) { cx.resetLists({keep: false}); cx.gd.forget(); cx.gd.folderOff(); }
      draw();
    };
    notify(`폴더를 삭제했어요 · ${cx.gd.trashNote}`);
    const r = await quickAct({key: `gd:folder:${id}:trash`, fail: gdFail('폴더를 삭제하지 못했어요'),
      apply() {
        if (off || o !== cx.owner()) return; off = true;
        for (const lv of levels.values()) lv.folders = lv.folders.filter(x => x.id !== id);
        levels.delete(id); opened.delete(id); count(-n);
        if (left && cx.gd.at() === was) cx.gd.setAt(to);
        draw();
      },
      revert() {
        if (!off || o !== cx.owner()) return; off = false;
        for (const {key, i} of places) { const lv = levels.get(key); if (lv && !lv.folders.some(x => x.id === id)) lv.folders = [...lv.folders.slice(0, i), f, ...lv.folders.slice(i)]; }
        if (inner && !levels.has(id)) levels.set(id, inner);
        if (open) opened.add(id);
        count(n); if (left && cx.gd.at() === to) cx.gd.setAt(was);
        draw();
      },
      send: async () => { await gdFolderTrash(rt, id, KEEP); void after(null); }});
    if (!r.ok) await after(r.error);
  }

  // ---- 구글 드라이브 폴더 이름·새 폴더 ----
  function gdRenameFolder(id, name) {
    const rows = () => [...cx.gd.levels.values()].flatMap(lv => lv.folders).filter(x => x.id === id), was = rows()[0]?.name;
    if (was === undefined || was === name) return;
    const o = cx.owner(), put = value => () => { if (o !== cx.owner()) return; for (const x of rows()) x.name = value; draw(); };
    notify('이름을 바꿨어요');
    void quickAct({key: `gd:folder:${id}:name`, fail: gdFail('이름을 바꾸지 못했어요'), apply: put(name), revert: put(was), send: () => gdFolderRename(rt, id, name, KEEP)})
      .then(async r => { // 다른 기기에서 먼저 지우거나 바꿨을 수 있다: 그 폴더가 있는 층을 서버에 있는 대로
        if (r.ok || o !== cx.owner()) return;
        cx.gd.problem(r.error);
        await Promise.all([...cx.gd.levels].filter(([, lv]) => lv.folders.some(x => x.id === id)).map(([key]) => cx.gd.load(key))); draw();
      });
  }
  // 새 폴더 줄을 먼저 보이고(답이 올 때까지 누를 수 없음 — 노트 새 폴더와 같음) 답이 오면 그 줄이 곧바로 진짜 폴더가 된다. 층은 뒤에서 다시 읽는다.
  let making = 0;
  async function gdNewFolder(parent, name) {
    const o = cx.owner(), row = {id: `making:${++making}`, name, enabled: false, count: null, making: true}, level = () => cx.gd.levels.get(parent), had = level() && new Set(level().folders.map(x => x.id));
    const bare = had ? null : {name: '', up: null, complete: true, total: null, folders: []}; // 아직 읽지 않은 층(접힌 폴더 안)에 만들 때: 새 줄만 먼저 보이고 답 뒤에 층을 읽는다
    const put = on => () => {
      if (o !== cx.owner()) return;
      if (on && !level() && bare) cx.gd.levels.set(parent, bare);
      const lv = level(); if (!lv) return;
      lv.folders = lv.folders.filter(x => x !== row); if (on) { lv.folders = [...lv.folders, row]; cx.gd.opened.add(parent); } else if (lv === bare) cx.gd.levels.delete(parent);
      draw();
    };
    const after = async () => { if (o !== cx.owner()) return; if (!await cx.gd.load(parent) && bare && level() === bare) cx.gd.levels.delete(parent); draw(); };
    let tries = 0;
    notify(`'${name}' 폴더를 만들었어요`);
    const r = await quickAct({key: `gd:folder:${row.id}`, fail: gdFail('폴더를 만들지 못했어요'), apply: put(true), revert: put(false),
      send: async () => {
        // [다시 시도]: 답만 못 받고 드라이브에는 만들어졌을 수 있다 — 누르기 전에 없던 같은 이름이 있으면 그것을 쓴다(둘이 되지 않게).
        const made = tries++ && had ? (await gdFolders(rt, parent))?.folders?.find(x => x?.name === name && !had.has(x.id)) : null;
        const f = made || await gdFolderCreate(rt, parent, name, KEEP);
        if (typeof f?.id === 'string' && o === cx.owner()) { row.id = f.id; delete row.making; draw(); }
        void after();
      }});
    if (!r.ok && o === cx.owner()) { cx.gd.problem(r.error); await after(); }
  }
  return {movePhotos, gdMovePicked, deleteFolder, gdTrashFolder, gdRenameFolder, gdNewFolder, forgot: {od: od.forgot, gd: gd.forgot}};
}
