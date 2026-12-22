// 노트를 쓰는 창(note-window.js: 새 노트 · 큰 창에서 수정)이 편집기에 주는 노트 연결 재료(noteLinks) 한 곳(요청 4981).
// 전에는 노트 화면(basket-notes.js)이 연 수정 창만 재료를 받아, 새 노트 창 등에서는 '[['가 아무 반응이 없었다.
// 여는 곳이 제 노트 목록을 이미 갖고 있으면(노트 화면) 그것을 그대로 쓰고, 없으면 windowNoteLinks가 처음 쓸 때 한 번 읽는다(목록은 가벼운 줄).
import {readNoteList, readNoteBodies, createNoteDoc, noteParentReady, renameNoteTitle} from './basket-data.js';
import {noteLineTitle} from './note-tree.mjs';
import {newSubnote, subnoteErrorText, plainErrorText, SUBNOTE_FAIL} from './note-subnote-model.mjs';
import * as lock from './feature-lock.js';

const CHUNK = 100;
// 제목 칸과 AI 제목이 둘 다 있는 노트는 글을 봐야 어느 쪽이 줄 제목인지 안다(note-tree.mjs noteLineTitle).
const needsText = n => !!String(n?.title || '').trim() && !!String(n?.metadata?.ai_title || '').trim() && !Object.hasOwn(n, 'raw_text');

// {notes, self, hidden, titleOf, base, ready} — ready() = 다 읽었으면 null, 아니면 읽기 약속(실패하면 거절, 다시 부르면 다시 읽는다).
export function windowNoteLinks({rt = window.KPTURuntime, self = () => ''} = {}) {
  let rows = null, flight = null;
  const read = async () => {
    const [list] = await Promise.all([readNoteList(rt), lock.ready()]);
    const wait = list.filter(needsText);
    for (let at = 0; at < wait.length; at += CHUNK) {
      const got = new Map((await readNoteBodies(wait.slice(at, at + CHUNK).map(n => n.id), rt)).map(b => [b.id, b]));
      for (const n of wait.slice(at, at + CHUNK)) n.raw_text = got.get(n.id)?.raw_text ?? '';
    }
    rows = list;
  };
  return {
    notes: () => rows || [], self, hidden: n => lock.noteHidden(n), titleOf: noteLineTitle, base: () => location.href,
    ready: () => (rows ? null : (flight ||= read().finally(() => { flight = null; }))),
  };
}

// base(위 재료나 노트 화면의 재료)에 하위 노트 만들기를 더한다. parent() → 서버에 있는 상위 노트 줄(새 노트 창은 여기서 먼저 저장한다), 못 하면 null.
// 겹쳐 누르면 앞의 것이 끝난 뒤 차례로 만든다. pending() = 만드는 중이면 모두 끝나는 약속(거절 없음), 아니면 null — 창의 저장·닫기가 기다린다.
// 새로 만든 하위 노트는 이 창에서 바로 제목을 고칠 수 있다. say(글) = 한 줄 알림. made = 이 창에서 만든 하위 노트 줄들.
export function withSubnotes(base, {parent, say, rt = window.KPTURuntime, made = []}) {
  const own = id => made.find(n => String(n.id).toLowerCase() === String(id).toLowerCase());
  let queue = null;
  async function one() {
    try {
      await base.ready?.(); // 상위 노트 칸이 서버에 있는지는 목록을 읽어야 안다(없으면 홀로 선 노트가 생긴다)
      if (!noteParentReady()) { say(SUBNOTE_FAIL); return null; }
      const up = await parent();
      if (!up) return null;
      const row = await createNoteDoc(newSubnote(up), rt);
      made.unshift(row);
      say('하위 노트를 만들었어요.');
      return {id: row.id, title: row.title};
    } catch (error) { say(subnoteErrorText(error)); return null; }
  }
  return {
    ...base,
    notes: () => [...made, ...base.notes()],
    pending: () => queue,
    subnote() {
      const mine = queue = (queue || Promise.resolve()).then(one);
      void mine.then(() => { if (queue === mine) queue = null; });
      return mine;
    },
    canRename: id => !!own(id) || !!base.canRename?.(id),
    async renameSub(id, text) {
      const row = own(id);
      if (!row) return base.renameSub ? base.renameSub(id, text) : {ok: false, message: ''};
      try { const saved = await renameNoteTitle(row.id, text, rt); Object.assign(row, {title: saved.title, updated_at: saved.updated_at}); return {ok: true, title: saved.title}; }
      catch (error) { return {ok: false, message: plainErrorText(error, '제목을 수정하지 못했어요. 다시 해 주세요.')}; }
    },
  };
}
