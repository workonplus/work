// 저장한 글에 직접 쓴 글의 자리(2026-12-28 사용자 요청, docs/design/saved-write.md 9절, 기준표 WP1·WP2).
// 저장한 글 줄(app_reading_items origin 'note')이 있는 노트는 폴더가 없으면 노트 [폴더] 보기의 '폴더 없음'이 아니라 '저장한 글'에만 있다. 폴더에 넣었으면 그 폴더에도 보인다.
// - createWrittenPlace: 저장한 글 줄이 있는 노트 번호 묶음 하나(이 묶음의 유일한 주인). 나무를 그리기 전에 가벼운 읽기(note_id만)로 채우고, 저장한 글 목록을 다 읽으면 그 줄로 맞춘다.
//   못 읽었으면 빈 묶음 — 그 노트는 전처럼 '폴더 없음'에 보인다(글이 사라져 보이지 않게).
// - createSavedMover: 노트를 저장한 글로 옮기기(화면 먼저, 서버는 뒤에서). 줄 넣기와 폴더에서 빼기 중 하나가 실패하면 앞의 것을 되돌린다.
// basket-notes.js가 부르고 이 파일은 그 파일을 부르지 않는다(docs/rules/big-files.md). 기기 저장 없음, 노트 글을 로그에 남기지 않는다.
import {freshRead, quickAct} from './quick-act.js';
import {readNoteItemIds, putNoteItem, dropNoteItem} from './reading-data.js';

const key = id => String(id ?? '').toLowerCase();

// savedOn(): 이 사람에게 '저장한 글' 줄이 보이는가(없으면 묶음은 늘 비어 있는 것과 같다).
export function createWrittenPlace({savedOn = () => true} = {}) {
  let ids = new Set(), known = false, version = 0, run = 0;
  const put = list => {
    const next = new Set(list.map(key));
    if (next.size !== ids.size || [...next].some(id => !ids.has(id))) { ids = next; version++; }
  };
  return {
    has: id => savedOn() && ids.has(key(id)),
    known: () => known,
    version: () => version, // 묶음이 바뀔 때마다 +1 — 그린 뒤 바뀌었는지 가린다
    mark(id, on) { if (ids.has(key(id)) === !!on) return; ids = new Set(ids); if (on) ids.add(key(id)); else ids.delete(key(id)); version++; },
    // 저장한 글 목록(reading-data.js listItems)을 다 읽었다. 목록에 보이는 줄만 '저장한 글'에 있는 노트다.
    fromRows(rows) { run++; known = true; put((rows || []).map(r => r?.note_id).filter(Boolean)); },
    // 저장한 글 목록을 못 읽어 그 칸에 보일 수 없다 → '폴더 없음'에 보인다.
    lost() { run++; known = false; put([]); },
    // 나무를 그리기 전 가벼운 읽기. 던지지 않는다(못 읽으면 아는 것 그대로).
    async load() {
      const my = ++run;
      if (!savedOn()) return;
      try { const got = await freshRead(readNoteItemIds); if (my === run) { known = true; put(got); } } catch { /* 처음이면 빈 묶음 = '폴더 없음'에 보임 */ }
    },
    reset() { run++; ids = new Set(); known = false; version++; },
  };
}

// 노트를 저장한 글로. 부르는 쪽(노트 화면)이 주는 것:
//  note(id) 지금 노트 · folderOf(note) 폴더 id|null · folderById(id) · place(id, folder|null) 화면 노트의 폴더 표시를 바꾸고 다시 그림 ·
//  saveFolder(note, folder|null) 서버 폴더 쓰기(setNoteFolderRef) · applySaved(id, saved) · followSubs(id, folder) 하위 노트도 같은 폴더로 · reread() 저장한 글 다시 읽기.
export function createSavedMover({written, note, folderOf, folderById, place, saveFolder, applySaved, followSubs, reread}) {
  const fail = '옮기지 못했어요';
  const settle = done => { void done.then(out => { if (!out?.ok || out.superseded) reread(); }); return done; };
  // 한 노트. 돌려주는 값: 되돌리기에 쓸 {id, from, had(전에도 저장한 글), mine(이번에 줄을 만들었나), done}. 이미 저장한 글에만 있으면 null.
  function toSaved(id) {
    const now = note(id), had = written.has(id), from = now ? folderOf(now) : null;
    if (had && !from) return null;
    const folder = from ? folderById(from) : null, moved = {id, from, had, mine: false, done: null};
    const show = (on, f) => () => { written.mark(id, on); place(id, f); };
    moved.done = settle(quickAct({key: 'note:' + id, fail, apply: show(true, null), revert: show(had, folder),
      send: async opt => {
        if (!had) { const sure = written.known(), out = await putNoteItem(id, opt); moved.mine = out.created || sure; }
        if (folder) {
          let saved;
          try { saved = await saveFolder(note(id) || now, null); }
          catch (error) { if (moved.mine) await dropNoteItem(id).catch(() => {}); moved.mine = false; throw error; } // 반쪽으로 남기지 않는다
          if (opt.latest()) { applySaved(id, saved); followSubs(id, null); }
        }
      }}));
    return moved;
  }
  // [되돌리기]: 폴더에 다시 넣고, 이번에 만든 줄이면 저장한 글에서 뺀다.
  function back(moved) {
    const {id, from} = moved, folder = from ? folderById(from) : null;
    return settle(quickAct({key: 'note:' + id, fail: '되돌리지 못했어요', apply: () => { written.mark(id, moved.had); place(id, folder); }, revert: () => { written.mark(id, true); place(id, null); },
      send: async opt => {
        const mine = moved.mine;
        let saved = null;
        if (folder) saved = await saveFolder(note(id), folder);
        if (mine) {
          try { await dropNoteItem(id); }
          catch (error) { if (folder) await saveFolder(note(id), null).catch(() => {}); throw error; }
        } else if (!moved.had) reread(); // 줄이 이미 있던 글이었다(처음에 몰랐음) — 빼지 않고 다시 읽어 맞춘다
        if (opt.latest()) { if (saved) { applySaved(id, saved); followSubs(id, folder); } written.mark(id, moved.had); place(id, folder); }
      }}));
  }
  return {toSaved, back};
}
