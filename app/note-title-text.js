// 노트 줄 제목을 정하는 데 글이 필요한 줄에만 글을 붙인다(나가는 데이터 05, 요청 4954). 쓰는 곳: 노트 고르기 창(note-pick.js), 노트 쓰기 창의 '[['(note-links.js).
// 받은 글은 노트 목록 한 벌(list-sync.mjs listInfo)에 줄 지문과 함께 들어 두고, 지문이 바뀐 노트 것만 다시 받는다(탭 메모리만, 주인이 바뀌면 함께 버려짐).
// 지문에는 글이 크기로만 들어가지만, 노트 글을 고치는 길은 모두 고친 시각(updated_at)도 바꾸므로 지문이 달라진다(tests/list-notes.test.mjs가 지킴).
import {readNoteTexts} from './basket-data.js';
import {listInfo} from './list-sync.mjs';

const CHUNK = 100;
const filled = v => !!String(v || '').trim();
// 제목 칸과 AI 제목이 둘 다 있으면 글을 봐야 어느 쪽이 줄 제목인지 알고, 둘 다 없으면 글 첫 줄이 제목이다(note-tree.mjs noteLineTitle).
export const needsText = n => !!n && !Object.hasOwn(n, 'raw_text') && filled(n.title) === filled(n.metadata?.ai_title);

/** rows 가운데 필요한 줄에 raw_text를 채운다. list = readNoteList가 준 묶음(rows가 그 일부일 때). */
export async function addTitleText(rows, {rt = window.KPTURuntime, list = rows} = {}) {
  const info = listInfo(list), marks = info?.marks(), kept = info?.notes;
  if (kept) for (const [id, was] of kept) if (marks.get(id) !== was.mark) kept.delete(id);
  const wait = [];
  for (const n of rows.filter(needsText)) { const was = kept?.get(n.id); if (was) n.raw_text = was.text; else wait.push(n); }
  for (let at = 0; at < wait.length; at += CHUNK) {
    const part = wait.slice(at, at + CHUNK), got = new Map((await readNoteTexts(part.map(n => n.id), rt)).map(b => [b.id, b]));
    for (const n of part) {
      const b = got.get(n.id); n.raw_text = b?.raw_text ?? '';
      if (b && b.updated_at === n.updated_at) kept?.set(n.id, {mark: marks.get(n.id), text: n.raw_text}); // 그사이 바뀐 글은 이 줄의 지문과 짝이 아니다
    }
  }
  return rows;
}
