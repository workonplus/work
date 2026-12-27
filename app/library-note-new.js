// 업무 자료 [새 노트](2026-12-27 사용자 요청): 폴더 줄·빈 자리 메뉴에서 누를 때만 받는다(첫 화면 무게 밖).
// 노트 화면과 같은 새 노트 큰 창(note-window.js)이 그 업무 자료 폴더의 거울 노트 폴더가 골라진 채로 열린다.
// folder = 업무 자료 폴더 id(없으면 '폴더 밖' = 업무 메모 맨 위). 저장하면 화면은 그대로 두고 그 폴더 목록에 노트 줄이 생긴다.
import * as lock from './feature-lock.js';
import {notify} from './small-notice.js';
import {openNoteWindow} from './note-window.js';
import {createNoteFolderPick} from './note-folder-pick.js';

let creating = false;
export async function newLibraryNote({rt, load, render, rowEl, folder = null, anchor = null, canCreate, mirror}) {
  if (creating || !canCreate()) return;
  creating = true;
  const user = () => rt?.session?.read?.()?.user?.id, owner = user(), mirrorId = () => (folder ? mirror().mirrorOf.get(folder) : mirror().rootId) || null;
  try {
    if (!mirrorId()) await load(); // 막 만든 폴더: 서버가 거울 폴더를 만든 뒤 다시 읽는다
    const at = mirrorId();
    if (!at) { notify('이 폴더에는 아직 노트를 만들 수 없어요. 잠시 뒤 다시 해 주세요.', {error: true, record: false}); return; }
    if (lock.noteHidden({metadata: {folder_id: at}})) { lock.askHere?.({title: '잠김'}); return; }
    if (user() !== owner || document.querySelector('#edWindow:not(.hidden)')) return;
    const pick = createNoteFolderPick({rt, initialId: at, title: '새 노트를 넣을 폴더'}); void pick.load();
    openNoteWindow({title: '새 노트', blocks: true, rt, noteFolder: {label: pick.label, open: pick.open, get: pick.get, set: pick.set, put: pick.put, watch: pick.watch, close: pick.close, write: true},
      onClose: async ({saved} = {}) => {
        if (saved?.kind === 'note') { await load(); render(); }
        const el = (saved && rowEl(saved.id)) || anchor; if (el?.isConnected) el.focus({preventScroll: true});
      }});
  } catch { notify('새 노트를 열지 못했어요. 다시 시도해 주세요.', {error: true, record: false}); }
  finally { creating = false; }
}
