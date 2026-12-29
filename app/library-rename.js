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
// boxes = 자료 제목·노트·폴더 칸(바깥을 누르면 닫힘): 열려 있으면 미룬다.
// shared = 파일 이름 공용 칸(file-rename.js, 바깥을 눌러도 안 닫힘): 초점이 칸 안일 때만 미룬다 — 한글 조합이 끊기지 않게. 초점이 밖이면 사람이 다른 일을 하는 중이라 바로 그리고 칸은 새 줄로 옮긴다(carryNameBox).
// 넷 다 닫힐 때 kptu:library-name-closed로 알린다. 그리는 주인은 library-upload.js 그대로다.
export const NAME_CLOSED='kptu:library-name-closed';
// hold() = 미룰 때면 그리기를 맡아 두고 true. 칸이 닫히면 맡아 둔 그리기를 한 번 부탁한다(그때 다른 이름 칸이 열려 있으면 render가 다시 미룬다).
export function createNameHold({card,render,boxes,shared,target=globalThis.window,later=queueMicrotask,active=()=>document.activeElement}){
  let held=false;
  target?.addEventListener?.(NAME_CLOSED,()=>{if(!held)return;held=false;later(render)});
  return ()=>{
    const now=card();
    return held=!!now?.querySelector?.(boxes)||!!now?.querySelector?.(shared)?.contains(active());
  };
}
// 목록을 새로 그리되(draw) 쓰던 파일 이름 칸은 같은 자료의 새 줄 이름 자리로 옮겨 이어 쓴다. 그 줄이 없어졌으면 칸도 닫힌다.
// 같은 자료가 '최근 올린 파일'과 폴더에 함께 보이면 쓰던 쪽(차례)을 따른다. opened = 열려 있는 칸(file-rename.js openRename).
export function carryNameBox(card,opened,draw){
  const box=opened()?.box,from=box&&card.contains(box)&&box.closest('[data-lu-document]');
  if(!from)return draw();
  const rows=()=>[...card.querySelectorAll('[data-lu-document]')].filter(r=>r.dataset.luDocument===from.dataset.luDocument&&(r===from||r.querySelector('.lu-row-title'))),at=rows().indexOf(from);
  draw();
  const all=rows(),row=all[at]||all[0],title=row?.querySelector('.lu-row-title'),state=opened();
  if(box.isConnected||!title||state?.box!==box)return;
  row.removeAttribute('draggable');state.host=state.slot=title;title.replaceWith(box);
}
