// 앱 점검 03(docs/design/app-audit/03): 다른 기기·AI 연결에서 고친 글을 말없이 덮지 않는다 — 글 저장 공용 한 곳.
// 저장 직전 그 줄을 다시 읽어 '고치려는 칸'이 고치기를 시작할 때와 같은지 보고(same), 같으면 방금 읽은 판(updated_at)일 때만 쓴다(write).
// 다른 칸만 바뀐 것(첨부·보류·AI 한 줄)은 막지 않는다. 읽고 쓰는 사이 판이 움직이면 다시 읽어 견준다. 권한은 지금처럼 서버(RLS)가 본다.
//   read()  → 지금 줄(없으면 null)       same(fresh) → 고치려는 칸이 그대로인가
//   write(fresh) → 고친 줄. 판이 그사이 움직였으면 null 또는 code note_changed 오류
// 바뀌었으면 code note_changed(error.fresh = 지금 줄), 이미 없는 줄이면 code note_missing. 아무것도 쓰지 않는다.
import {askConfirm} from './small-notice.js';

const fail = (message, code, more) => Object.assign(new Error(message), {code, ...more});
export const versionGuard = version => version == null ? '&updated_at=is.null' : `&updated_at=eq.${encodeURIComponent(version)}`;
export const CHANGED_TEXT = '그 사이 다른 곳에서 바뀌어 저장하지 않았어요. 입력은 남겨 뒀어요.';

export async function saveIfSame({read, same, write, tries = 4}) {
  for (let turn = 0; turn < tries; turn++) {
    const fresh = await read();
    if (!fresh) throw fail('이미 없는 글이거나 권한이 없어요. 입력은 남겨 뒀어요.', 'note_missing');
    if (!same(fresh)) throw fail(CHANGED_TEXT, 'note_changed', {fresh});
    try { const row = await write(fresh); if (row) return row; }
    catch (error) { if (error?.code !== 'note_changed') throw error; }
  }
  throw fail('저장하지 못했어요. 다시 시도해 주세요.', 'save_busy');
}

// 글 칸 아래 한 줄: 까닭 + [바뀐 글 보기] [내 글로 저장] (사업 보고 수정 창과 같은 말·모양).
export function paintConflict(box, {onView, onMine}) {
  const make = (text, run) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'secondary'; b.textContent = text; b.onclick = () => run(b); return b; };
  box.replaceChildren(CHANGED_TEXT, ' ', make('바뀐 글 보기', onView), ' ', make('내 글로 저장', onMine));
}
// 큰 창에서는 같은 것을 작은 물음으로 묻는다. 아니오면 창과 쓴 글이 그대로 남는다.
export const askMine = anchor => askConfirm(anchor, {text: '그 사이 다른 곳에서 바뀌었어요. 내 글로 저장할까요?', note: '다른 곳에서 수정한 글은 내 글로 바뀌어요.', ok: '내 글로 저장', danger: true});
