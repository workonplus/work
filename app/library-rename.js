// LIB-줄안이름바꾸기: 자료실 줄 안에서 제목만 바꿀 때 서버에 보낼 값(순수 함수, 화면·네트워크 없음).
// 저장은 [수정] 창과 같은 서버 길(app_documents PATCH, 소유자 RLS)이고, 제목 칸은 사용자 값('user')으로 기록해
// AI 자동 정리(ai-assist library_fill/tidy)가 다시 바꾸지 않게 한다. Drive 원본 파일 이름은 건드리지 않는다.
import {originAfterEdit} from './library-ai-fill.js';
import {splitFileName} from './file-rename-name.mjs';

export const RENAME_NOTE='사용자 수정';

// 새 제목 저장 값. [수정] 창 저장(luSaveEdit)과 같은 표시: auto_classified=false, classification_note, field_origin.title='user'.
export function renameBody(doc,title,now=new Date().toISOString()){
  const body={title,updated_at:now,auto_classified:false,classification_note:RENAME_NOTE};
  const origin=originAfterEdit(doc,['title']);
  if(origin)body.field_origin=origin;
  return body;
}

// 되돌리기용: 바꾸기 전 값. 제목이 비어 있던 자료는 파일 이름으로 돌린다(제목은 목록에 늘 보이는 값).
export function undoSnapshot(doc){
  return {
    title:doc.title||doc.file_name||'',
    auto_classified:doc.auto_classified??false,
    classification_note:doc.classification_note??null,
    ...(Object.hasOwn(doc,'field_origin')?{field_origin:doc.field_origin}:{}),
  };
}
export function undoBody(snapshot,now=new Date().toISOString()){return {...snapshot,updated_at:now}}

// 저장 응답이 보낸 값과 같은지(updated_at은 서버가 정함).
export function rowMatches(row,body){
  return Object.entries(body).every(([key,value])=>key==='updated_at'||value===undefined||JSON.stringify(row?.[key])===JSON.stringify(value));
}

// ATT-이름고치기 자료실(빠짐12): 줄에 보이는 이름이 파일 이름 그대로인 자료(제목이 없거나 파일 이름과 같음)는 첨부 공용 부품(file-rename.js)으로
// 고친다 — Drive 원본 이름과 Web2 줄을 함께 바꾸고 [AI 이름] 추천이 있다. 제목을 따로 붙인 자료는 지금처럼 Web2 제목만 바꾼다.
export function fileNameShown(doc){
  if(!doc?.file_id||!doc.file_name)return false;
  const title=String(doc.title??'').trim();
  return !title||title===doc.file_name||title===splitFileName(doc.file_name).base;
}

// 이름 칸을 쓰는 동안 뒤에서 온 목록 다시 그리기는 그 칸이 닫힐 때까지 미룬다 — 목록을 새로 쓰면 쓰던 이름이 말없이 사라진다.
// 이름 칸은 넷: 자료 제목·노트·폴더(.lu-rename-input / .lu-folder-rename)와, 보이는 이름이 파일 이름 그대로인 자료의 공용 칸(file-rename.js의 .fr-box).
// 앞의 셋은 닫힐 때 kptu:library-name-closed로 알린다. 공용 칸은 알리지 않으므로(여러 화면이 첫 화면 전에 받는 파일이라 늘리지 않는다 — tests/first-paint-budget)
// 그리기를 미뤄 둔 동안만 그 칸 하나가 제자리에서 빠지는 것을 본다(whenGone). 그리는 주인은 library-upload.js 그대로다.
export const NAME_BOXES='.lu-rename-input,.lu-folder-rename,.fr-box';
export const NAME_CLOSED='kptu:library-name-closed';
export const namingIn=card=>!!card?.querySelector?.(NAME_BOXES);
// 그 칸이 제자리(부모)에서 빠지면 한 번 알린다. 칸 하나·부모 하나만 보고, 알린 뒤에는 그만 본다.
export function whenGone(box,tell){
  const host=box?.parentNode;
  if(!host||typeof MutationObserver!=='function')return;
  const seen=new MutationObserver(()=>{if(box.isConnected)return;seen.disconnect();tell()});
  seen.observe(host,{childList:true});
}
// hold() = 지금 이름 칸이 열려 있으면 그리기를 미뤄 두고 true. 칸이 닫히면 미뤄 둔 그리기를 한 번 부탁한다(그때 다른 이름 칸이 열려 있으면 render가 다시 미룬다).
export function createNameHold({card,render,target=globalThis.window,later=queueMicrotask,watch=whenGone}){
  let held=false,watched=null;
  const closed=()=>{if(!held)return;held=false;later(render)};
  target?.addEventListener?.(NAME_CLOSED,closed);
  return ()=>{
    const now=card();
    if(!namingIn(now))return false;
    held=true;
    const shared=now.querySelector('.fr-box');
    if(shared&&shared!==watched){watched=shared;watch(shared,closed)}
    return true;
  };
}
