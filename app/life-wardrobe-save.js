// basket-data.js에서 뗌(2026-12-27): 옷장만 쓰는 저장 길이라 첫 화면에 받지 않는다.
import {plainObject, workspace, metaGuardValue, taskGuard, firstTaskId, noteFields, validateNoteTitle, validateNoteBody, readNoteDoc} from './basket-data.js';
import {requestsGuard} from './update-requests.js';
import {journalGuard} from './update-journal.js';
import {validateProps} from './note-props-model.mjs';

// 옷장 시트(요청 4756, 설계 docs/design/wardrobe-sheet.md): 옷·코디 노트를 막 읽고 build(읽은 노트) → {title?, props?, raw_text?, folder?(옮길 폴더 {id,name}), wardrobe?(바꿀 칸만: sheet·outfit·place, null이면 그 칸을 지움)} 또는 null(쓸 것 없음).
// 준 것만 PATCH 하나로 쓴다. metadata는 읽은 것 위에 준 wardrobe 칸과 폴더만 바꾸고(입은 날·그림 등은 그대로), 읽은 판(updated_at)과
// metadata 작성자들이 지키는 칸이 그대로일 때만 적용된다. 입은 날은 updated_at을 옮기지 않으므로 따로 지킨다. 그사이 바뀌었으면 한 번 더 읽고 다시 한다.
const wornGuard = old => {
  const worn = plainObject(old.wardrobe) && Array.isArray(old.wardrobe.worn) ? old.wardrobe.worn : null, at = 'metadata->wardrobe->worn->>';
  if (!worn?.length) return `&${at}0=is.null`;
  return [0, Math.floor(worn.length / 2), worn.length - 1].map(i => `&${at}${i}=eq.${encodeURIComponent(worn[i])}`).join('') + `&${at}${worn.length}=is.null`;
};
export async function saveWardrobeNote(id, build, rt = window.KPTURuntime) {
  const base = `/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${workspace(rt)}&kind=eq.note`;
  for (let tries = 0; tries < 2; tries++) {
    const fresh = await readNoteDoc(id, rt); if (!fresh) return null;
    const next = build(fresh); if (!next) return fresh;
    const old = plainObject(fresh.metadata) ? fresh.metadata : {};
    const wardrobe = Object.fromEntries(Object.entries({...(plainObject(old.wardrobe) ? old.wardrobe : {}), ...(next.wardrobe || {})}).filter(([, v]) => v != null));
    const metadata = {...old, wardrobe, ...(next.folder ? {folder_id:next.folder.id, folder:String(next.folder.name || '').trim()} : {})};
    const guard = `updated_at=eq.${encodeURIComponent(fresh.updated_at)}${metaGuardValue('pinned_at', old.pinned_at)}${metaGuardValue('folder', old.folder)}${metaGuardValue('folder_id', old.folder_id)}${requestsGuard(old)}${journalGuard(old)}${taskGuard(firstTaskId(old))}${wornGuard(old)}`;
    const saved = await rt.api(`${base}&${guard}&select=${noteFields()}`, {method:'PATCH', prefer:'return=representation', body:{...('title' in next ? {title:validateNoteTitle(next.title)} : {}), ...('props' in next ? {props:validateProps(next.props)} : {}), ...('raw_text' in next ? {raw_text:validateNoteBody(next.raw_text)} : {}), metadata, updated_at:new Date().toISOString()}});
    if (Array.isArray(saved) && saved.length === 1) return saved[0];
  }
  throw Object.assign(new Error('옷이 그사이 바뀌었어요. 다시 읽어 주세요.'), {code:'note_changed'});
}
