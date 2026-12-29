// 앱 점검 03: 작은 입력창(askText)으로 메모를 고치는 두 곳(메모 모아 보기 memo-lines.js, 읽을거리 메모 줄 text-highlights.js)의 저장 한 곳.
// 고치는 사이 다른 곳에서 바뀐 메모면 묻고, 아니오·저장 실패면 쓴 글을 담아 입력창을 다시 연다(askAndSave).
// toBody(쓴 글): 저장할 글. {done:true}면 저장하지 않고 끝(비워서 삭제 등), 오류를 던지면 그 까닭을 알리고 다시 연다. 돌려줌: 저장된 메모 또는 null.
import {editMemo, takeMemo} from './memo-store.js';
import {askAndSave, saveAsking} from './save-guard.mjs';
import {notify} from './small-notice.js';

export async function editMemoAsk(m, anchor, options, toBody) {
  let row = null;
  await askAndSave(anchor, {text: '댓글 수정', value: m.body || '', ok: '저장', ...options}, async value => {
    let body;
    try { body = await toBody(value); } catch (e) { notify(e.message, {error: true, record: false}); return false; }
    if (body?.done || body === m.body) return true;
    try { row = await saveAsking(base => editMemo(m.id, body, base), m, anchor); notify('댓글을 저장했어요', {record: false}); return true; }
    catch (e) {
      const gone = e?.code === 'note_missing';
      if (e?.fresh) takeMemo(e.fresh);
      notify(gone ? '이미 삭제한 댓글이에요.' : e?.fresh ? '저장하지 않았어요. 쓴 글은 입력창에 남아 있어요.' : '댓글을 수정하지 못했어요. 다시 눌러 주세요.', {error: true, record: false});
      return gone;
    }
  });
  return row;
}
