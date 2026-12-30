// 드라이브 줄의 [삭제](드라이브에서 한꺼번에 많이 삭제해 그대로 둔 자료를 업무 자료에서도 휴지통으로) — PR #5481 뒤 고침.
// K1(docs/design/standard-interactions.md): 묻지 않고 바로 옮기고 공용 알림 '…휴지통으로 옮겼어요 · [되돌리기]'(Ctrl+Z 같음)를 준다.
// 무엇을 옮길지는 서버(library-files drive-auto trash)가 적어 둔 것만 — 화면은 고르지 않고, 답에도 개수만 온다. 그래서 앞뒤 휴지통 목록을 견줘 이번에 들어간 줄을 안다.
// 그 수가 서버가 옮겼다는 수와 같을 때만 [되돌리기]를 준다(그 사이 사람이 따로 지운 자료까지 되살리지 않게).
// 되돌리기 = 업무 자료에서 꺼내기(폴더 먼저) → 드라이브 원본도 휴지통에서 꺼내기: 자료는 drive-auto(untrashRestored), 폴더는 드라이브 맞추기(drive-follow.mjs).
//   드라이브 쪽이 잠깐 실패해도 서버가 '아직 못 꺼낸 것'을 적어 두고 다음 물음 때 다시 한다.
// 첫 화면에 쓰지 않으므로 누를 때 받는다(library-drive-watch.js). 기기 저장 없음.
import {readTrashKind, restoreMany} from './trash-actions.js';
import {offerUndoNotice} from './basket-record-delete.js';
import {notify} from './small-notice.js';
import {followDrive} from './drive-follow.mjs';
import {DOCUMENT_TRASH_KIND, TRASH_STATE, TRASH_TEXT, otherDeleteBlockedText} from './project-trash-model.mjs';

const KINDS = ['library_folder', DOCUMENT_TRASH_KIND]; // 되살리는 차례이기도 하다(폴더가 휴지통이면 그 안 자료가 안 보인다)
const readBoth = async rt => {
  const lists = await Promise.all(KINDS.map(kind => readTrashKind(kind, rt)));
  const bad = lists.findIndex(x => x.state !== TRASH_STATE.READY);
  return bad < 0 ? {rows: lists.flatMap(x => x.rows)} : {blocked: otherDeleteBlockedText(KINDS[bad], lists[bad].state)};
};
const keyOf = r => r.kind + ':' + r.id;
/** 서버가 '그대로 둔 n개'를 센 것과 같은 셈: 자료 하나 = 1, 폴더 = 자기 + 안의 자료. */
const weight = rows => rows.reduce((n, r) => n + 1 + (r.kind === 'library_folder' ? r.file_count : 0), 0);

/**
 * n: 줄에 보이던 수 · ask(): 서버에 부탁 → {ok, trashed} · again(): 드라이브 원본 되살리기를 바로 부탁(drive-auto) · isCurrent(): 누른 때와 같은 로그인인가.
 * 반환: 휴지통으로 옮겼는가(false면 드라이브 줄은 그대로 남아 다시 누를 수 있다).
 */
export async function trashHeld({n, ask, again, isCurrent = () => true, rt = window.KPTURuntime}) {
  const before = await readBoth(rt);
  if (before.blocked) { notify(before.blocked, {error: true, record: false}); return false; }
  if (!isCurrent()) return false;
  const answer = await ask();
  if (!isCurrent()) return false;
  const after = await readBoth(rt), had = new Set(before.rows.map(keyOf));
  if (!isCurrent()) return false;
  const rows = (after.rows || []).filter(r => !had.has(keyOf(r)));
  // 답을 못 받았어도 서버는 끝냈을 수 있다 → 줄에 보이던 수만큼 들어갔으면 옮긴 것이다.
  const sure = rows.length > 0 && (answer?.ok ? rows.length === answer.trashed : weight(rows) === n);
  if (!sure) {
    if (answer?.ok && answer.trashed) notify('휴지통으로 옮겼어요.', {record: false});
    else if (!answer?.ok) notify('삭제하지 못했어요 · 잠시 뒤 다시', {error: true, record: false});
    return !!(answer?.ok && answer.trashed);
  }
  offerUndoNotice({deleted: true, text: `${weight(rows)}개를 휴지통으로 옮겼어요.`, onUndo: async () => {
    if (!isCurrent()) return {status: 'stale'};
    let bad = '';
    for (const kind of KINDS) bad = await restoreMany(kind, rows.filter(r => r.kind === kind).map(r => r.id), rt) || bad;
    window.dispatchEvent(new CustomEvent('kptu:documents-changed', {detail: {project_id: null, meeting_id: null}})); // 자료·폴더·휴지통 수를 함께 다시 읽는다
    void again();
    if (rows.some(r => r.kind === 'library_folder')) void followDrive((path, options) => rt.api(path, options));
    return bad ? {status: 'failed', message: bad} : {status: 'restored', message: TRASH_TEXT.UNDO_DONE};
  }});
  return true;
}
