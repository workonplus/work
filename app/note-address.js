// 요청 5177: 글 하나의 주소(?view=basket&note=<id>)를 밖에서 새로 열 때, 화면을 고르기 전에 그 번호가 노트인지 잊지 말기 글인지 한 번 읽어 정한다.
// 이 주소는 노트 연결(note-link-model.mjs)·텔레그램 봇 [열기]·목표의 노트 줄과 잊지 말기 글이 함께 쓴다. 전에는 잊지 말기 목록에서만 찾아,
// 노트 주소로 새로 열면 잊지 말기가 뜨고 '글을 찾을 수 없어요'가 보였다(앱 안에서 누를 때는 노트 화면이 가로채 열어서 드러나지 않았다).
// 노트면 주소를 노트 쪽의 그 노트(?view=basket&pane=note&doc=<id>)로 고쳐 쓴다 — 그 뒤 첫 그림·뒤로가기·새로고침은 원래 있던 노트 길 그대로다.
// 읽기는 내 작업공간의 그 줄 id·종류만(원래의 주인만 읽는 길, 글은 읽지 않음). 없을 때만 휴지통 목록을 본다. 기기 저장 없음.
import {noteAddressId, noteKindPath} from './view-first-reads.mjs';

export const ASK_MS = 8000; // 답이 늦으면 못 읽은 것으로 보고 연다(시작을 오래 붙잡지 않게)
/** 화면이 보일 말. 못 읽었을 때는 '없음'이라고 하지 않는다. */
export const NOTE_ADDRESS_TEXT = Object.freeze({
  missing: '글을 찾을 수 없어요. 이미 삭제했거나 주소가 다를 수 있어요.',
  trash: '휴지통에 있는 글이에요. 되살리면 다시 열 수 있어요.',
  trashNote: '휴지통에 있는 노트예요. 되살리면 다시 열 수 있어요.',
  failed: '글을 불러오지 못했어요. 다시 시도해 주세요.',
});

const inTime = (job, ms) => { let timer = 0; return Promise.race([job, new Promise((_, no) => { timer = setTimeout(() => no(new Error('late')), ms); })]).finally(() => clearTimeout(timer)); };
/** 그 번호가 무엇인지: note(노트) · update(잊지 말기 글) · trashNote · trash(휴지통) · missing(없음) · failed(못 읽음). */
export async function askNoteAddress(id, rt = window.KPTURuntime, ms = ASK_MS) {
  const end = Date.now() + ms, left = () => Math.max(0, end - Date.now()); // 두 번 읽어도 모두 합쳐 ms까지만 기다린다
  try {
    const ws = rt.context?.read?.()?.workspace?.id; if (!ws) return 'failed';
    const rows = await inTime(rt.api(noteKindPath(ws, id)), left());
    if (!Array.isArray(rows)) return 'failed';
    const row = rows.find(r => r?.id === id);
    if (row) return row.kind === 'note' ? 'note' : row.kind === 'basket' ? 'update' : 'missing';
    const [{readTrashKind}, {TRASH_STATE}] = await Promise.all([import('./trash-rpc.js'), import('./project-trash-model.mjs')]);
    const trash = await inTime(readTrashKind('note', rt), left()), gone = trash.rows.find(r => r.id === id);
    if (gone) return gone.note_kind === 'note' ? 'trashNote' : 'trash';
    return trash.state === TRASH_STATE.READY || trash.state === TRASH_STATE.MISSING ? 'missing' : 'failed';
  } catch { return 'failed'; }
}

/** 노트면 노트 쪽 주소의 물음표 뒤, 휴지통 노트면 노트 휴지통. 그 밖에는 null(주소 그대로). */
export function noteSearch(search, id, state) {
  if (state !== 'note' && state !== 'trashNote') return null;
  const q = new URLSearchParams(search || '');
  q.delete('note'); q.set('pane', 'note');
  if (state === 'note') q.set('doc', id); else q.set('folder', 'note-trash'); // note-trash.js NOTE_TRASH
  return '?' + q;
}

let found = null; // {id, state} — 이 문서를 연 주소의 답 하나(메모리만)
/** 앱 시작(loader-v2.js): 잠금이 풀린 뒤, 라우터가 주소를 읽기 전에. 주소를 고쳤으면 true. */
export async function placeNoteAddress(win = window) {
  const id = noteAddressId(win.location.search); if (!id) return false;
  found = {id, state: await askNoteAddress(id, win.KPTURuntime)};
  const next = noteSearch(win.location.search, id, found.state); if (!next) return false;
  win.history.replaceState(win.history.state, '', win.location.pathname + next + win.location.hash);
  return true;
}
/** 화면(basket.js)이 그 답을 본다. id를 주면 그 번호의 것만. */
export const noteAddressState = (id = '') => (found && (!id || found.id === id) ? found.state : null);
/** [다시 시도]: 다시 묻고 새 답을 준다. */
export async function retryNoteAddress(id, rt = window.KPTURuntime) { const state = await askNoteAddress(id, rt); found = {id, state}; return state; }
