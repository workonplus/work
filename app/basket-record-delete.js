// 바구니 연결 해제와 메모 원문 삭제는 조직·프로젝트 상세와 바구니 목록·읽기 화면이 이 모듈 하나로 처리한다.
// 연결 해제는 기존 owner RLS(record_links_owner_all)로 1행만 지운다. 해제 뒤 5초 [되돌리기]는 새 저장 경로 없이
// 기존 연결 만들기(app_basket_confirm_links)로 같은 곳·같은 요약을 다시 잇는다(BUG-바구니연결해제). 메모를 지우면
// app_record_links.note_id의 on delete cascade로 그 메모의 연결도 함께 지워진다.
// 첨부가 있는 메모는 basket-files의 note-delete가 첨부를 Drive 휴지통으로 옮긴 뒤 로그인 사용자 JWT로
// 메모를 지운다. 서버가 아직 이 동작을 모르면(배포 전 구버전 응답) 지금처럼 REST DELETE로 메모만 지운다.
// TRASH-다른삭제 5단계: 정리함 업데이트·노트의 [지우기]는 trash:true로 휴지통에 간다(아래 deleteNoteToTrash). 아래 note-delete 서버 경로와 바로 지우기는
// 일기(diary)만 쓴다. 업무일지·일기는 하루 1행 고유 색인 때문에 휴지통 대상이 아니다.
import {confirmLinks} from './basket-classification.js';
import {TRASH_STATE,TRASH_TEXT,otherDeleteText,otherDeleteBlockedText} from './project-trash-model.mjs';
import {readTrashKind,restoreFromTrashKind} from './trash-rpc.js';
import {word} from './brand/brand.mjs';
import {holdTimer,recordUndo,dropUndo,hideSmallNotices,noticeHost,NOTICE_UNDO_MS,noticeMs,askConfirm} from './small-notice.js'; // UI-작은알림자리: 위쪽 2초·올려 두면 멈춤·Ctrl+Z 기록

const PAGE_SIZE=100;
const contextFor=rt=>typeof rt.context?.read==='function'?(rt.context.read()||{}):(globalThis.window?.__KPTU_BOOT_CONTEXT__||{});
const scope=rt=>{const c=contextFor(rt);return `${c?.user?.id||''}:${c?.workspace?.id||''}`;};
const encode=encodeURIComponent;
const pending=new Set();

// One confirmation for every screen: the place's name, and that the note stays.
export const disconnectConfirmText=name=>`${String(name||'').trim()||'이'} 연결을 해제할까요? 글은 남아요`;
export const disconnectLabel=name=>`${String(name||'').trim()||'이'} 연결 해제`;
export const UNDO_MS=NOTICE_UNDO_MS; // UI-작은알림자리(2026-10-28 사용자 결정): 사이트 전체 작은 알림 2초(삭제 알림은 deleted:true로 5초, small-notice.js noticeMs)
export const RECORD_DELETE_TEXT=Object.freeze({
  DISCONNECT_FAILED:'연결을 해제하지 못했어요. 다시 시도해 주세요.',
  DISCONNECT_MISSING:'이미 해제된 연결이에요. 목록을 다시 불러왔어요.',
  NOTE_FAILED:'글을 삭제하지 못했어요. 다시 시도해 주세요.',
  NOTE_MISSING:'글을 찾을 수 없어요. 이미 삭제됐을 수 있어요.',
  NOTE_READ_FAILED:'글 정보를 확인하지 못했어요. 다시 시도해 주세요.',
  NOTE_DELETED:'글을 삭제했어요. 첨부 파일은 Drive에 남아 있어요.',
  NOTE_DELETED_PLAIN:'글을 삭제했어요.',
  NOTE_TRASHED:'글을 삭제하고 첨부를 Drive 휴지통으로 옮겼어요.',
  NOTE_CHANGED:'글이 바뀌었어요. 다시 불러온 뒤 확인해 주세요.',
  RESULT_UNKNOWN:'결과를 확인하지 못했어요. 목록을 다시 불러와 실제 상태를 확인해 주세요.',
  BUSY:'처리 중이에요. 잠시 기다려 주세요.',
  DISCONNECTED:'연결을 해제했어요.',
  RESTORED:'연결을 되돌렸어요.',
  RESTORE_FAILED:'연결을 되돌리지 못했어요. 글에서 [연결하기]로 다시 이어 주세요.',
  RESTORE_NOTE_MISSING:'글을 찾을 수 없어 연결을 되돌리지 못했어요.',
  RESTORE_ARCHIVED:'보류한 글이라 연결을 되돌리지 못했어요. 보류를 해제한 뒤 다시 이어 주세요.',
  RESTORE_AI_EXCLUDED:'AI 제외로 표시된 글이라 연결을 되돌리지 못했어요.',
  RESTORE_TARGET:'연결했던 곳을 찾거나 선택할 수 없어 되돌리지 못했어요.',
});

export function noteDeleteConfirmText({places=0,otherLinks=0,attachments=0}={}){
  return ['원문을 지웁니다.',
    word`연결된 조직·사업영역 ${places}곳에서도 사라집니다.`,
    otherLinks?word`사업 보고·업무 자료 연결 ${otherLinks}곳도 함께 사라집니다.`:'',
    attachments?`첨부 파일 ${attachments}개는 Drive 휴지통으로 옮깁니다(30일 안에 복구 가능).`:''].filter(Boolean).join(' ');
}
// NOTE-파일붙이기 (2026-10-22 사용자 결정): deleting a note (kind=note) removes the note and its links only; its files stay in
// Drive as they are (no trash, no move), so the note path never calls the server's trash step.
export function noteDocDeleteConfirmText({places=0,otherLinks=0,attachments=0}={}){
  return ['노트 원문을 지웁니다.',
    word`연결된 조직·사업영역 ${places}곳에서도 사라집니다.`,
    otherLinks?word`사업 보고·업무 자료 연결 ${otherLinks}곳도 함께 사라집니다.`:'',
    attachments?`첨부 파일 ${attachments}개는 노트에서만 빠지고 Drive에는 그대로 남아요.`:''].filter(Boolean).join(' ');
}
export const NOTE_DOC_DELETED=Object.freeze({plain:'노트를 삭제했어요.',files:'노트를 삭제했어요. 첨부 파일은 Drive에 그대로 남아 있어요.'});
// Trash counts from the server. Unknown PATCH outcomes are named separately, never as success.
export function noteDeleteResultText({failed=0,unknown=0}={}){
  if(!failed&&!unknown)return RECORD_DELETE_TEXT.NOTE_TRASHED;
  return ['글을 삭제했어요.',failed?`첨부 ${failed}개는 Drive에 남았어요.`:'',
    unknown?`첨부 ${unknown}개는 휴지통 이동 결과를 확인하지 못했어요. Drive에서 확인해 주세요.`:''].filter(Boolean).join(' ');
}

function workspaceOf(rt){
  const c=contextFor(rt),id=c?.workspace?.id;
  if(!c?.user?.id||!id)throw Error('업무 공간이나 로그인이 바뀌었어요. 다시 확인해 주세요.');
  return id;
}
const sessionEpoch=rt=>typeof rt.session?.epoch==='function'?rt.session.epoch():null;

// One row only: the exact id inside the signed-in workspace. RLS still decides access.
export function recordLinkDeletePath(linkId,workspaceId){return `/rest/v1/app_record_links?id=eq.${encode(linkId)}&workspace_id=eq.${encode(workspaceId)}&select=id`;}
export function noteDeletePath(noteId,workspaceId){return `/rest/v1/app_notes?id=eq.${encode(noteId)}&workspace_id=eq.${encode(workspaceId)}&select=id`;}

async function exists(path,rt,expectedSessionEpoch){
  const rows=await rt.api(path,{expectedSessionEpoch});
  if(!Array.isArray(rows))throw Error('unexpected');
  return rows.length>0;
}
export async function readNoteDeleteInfo(noteId,rt=window.KPTURuntime){
  const workspaceId=workspaceOf(rt),expectedSessionEpoch=sessionEpoch(rt);
  const notes=await rt.api(`/rest/v1/app_notes?id=eq.${encode(noteId)}&workspace_id=eq.${encode(workspaceId)}&select=id,kind,updated_at,attachments`,{expectedSessionEpoch});
  if(!Array.isArray(notes))throw Error('unexpected');
  const note=notes.find(row=>row.id===noteId);if(!note)return null;
  const links=[];
  for(let offset=0;;offset+=PAGE_SIZE){
    const page=await rt.api(`/rest/v1/app_record_links?workspace_id=eq.${encode(workspaceId)}&note_id=eq.${encode(noteId)}&status=eq.confirmed&select=id,organization_id,project_id&order=id.asc&limit=${PAGE_SIZE}&offset=${offset}`,{expectedSessionEpoch});
    if(!Array.isArray(page))throw Error('unexpected');
    links.push(...page);if(page.length<PAGE_SIZE)break;
  }
  const places=links.filter(link=>link.organization_id||link.project_id).length;
  return {places,otherLinks:links.length-places,attachments:Array.isArray(note.attachments)?note.attachments.length:0,updatedAt:note.updated_at,noteKind:note.kind};
}

const SERVER_RESPONSE_BYTES=16384,SERVER_WAIT_MS=90000;
const count=value=>Number.isSafeInteger(value)&&value>=0&&value<=20;
// One POST, never replayed. Returns {data,status} or throws {code:'NOT_SENT'|'UNKNOWN'}.
// The deadline only stops waiting; it never aborts or resends the request.
export async function requestServerNoteDelete(noteId,updatedAt,{rt,fetcher=globalThis.fetch,waitMs=SERVER_WAIT_MS,expectedSessionEpoch=null}={}){
  const fail=code=>Object.assign(Error(code),{code});
  const owner=contextFor(rt)?.user?.id;
  if(typeof rt.session?.ensure==='function'&&!await rt.session.ensure())throw fail('NOT_SENT');
  const session=rt.session?.read?.();
  if(!owner||!session?.access_token||session?.user?.id!==owner||sessionEpoch(rt)!==expectedSessionEpoch)throw fail('NOT_SENT');
  let timer,finished=false;
  const request=(async()=>{
    const response=await fetcher(rt.config.url+'/functions/v1/basket-files?action=note-delete',{method:'POST',cache:'no-store',
      headers:{apikey:rt.config.key,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
      body:JSON.stringify({action:'note-delete',note_id:noteId,note_updated_at:updatedAt})});
    const reader=response.body?.getReader();if(!reader)throw fail('UNKNOWN');
    const parts=[];let size=0;
    try{
      while(!finished){
        const chunk=await reader.read();if(chunk.done)break;
        size+=chunk.value.byteLength;if(size>SERVER_RESPONSE_BYTES)throw fail('UNKNOWN');parts.push(chunk.value);
      }
    }finally{try{Promise.resolve(reader.cancel()).catch(()=>{});}catch{}}
    const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
    let data;try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw fail('UNKNOWN');}
    if(!data||typeof data!=='object'||Array.isArray(data))throw fail('UNKNOWN');
    return {data,status:response.status};
  })();
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(fail('UNKNOWN')),waitMs);});
  try{return await Promise.race([request,deadline]);}
  catch{throw fail('UNKNOWN');}
  finally{finished=true;clearTimeout(timer);request.catch(()=>{});}
}
// Deployed before note-delete existed, basket-files sends JSON POSTs to OCR, which
// refuses an unknown action before any DB or Drive access. Only that exact refusal
// is treated as "server does not know this action yet".
export const isLegacyNoteDeleteReply=({data,status})=>status===400&&data?.code==='OCR_REQUEST_INVALID'&&!Object.hasOwn(data,'action');

// Shared outcome shape: deleted | missing | failed | unknown | cancelled | busy | stale.
// A thrown write is never guessed: the row is read again to report the real state.
// S48-28: 확인은 공용 작은 확인창(anchor = 누른 버튼 근처, 기본은 부를 때 초점 둔 곳). ask(text)를 넘기면 그것으로 묻는다(Promise<boolean> 또는 boolean).
const askFor=(kind,anchor)=>text=>askConfirm(anchor,{text,ok:kind==='link'?'해제':'삭제',danger:kind!=='link'});
async function remove(kind,id,{rt,isCurrent,confirmText,write,confirmed=false,ask}){
  const key=`${kind}:${id}`;
  if(pending.has(key))return {status:'busy',message:RECORD_DELETE_TEXT.BUSY};
  pending.add(key);
  const owner=scope(rt),current=()=>owner===scope(rt)&&isCurrent();
  const notify=()=>{if(owner===scope(rt))window.dispatchEvent(new Event('kptu:basket-links-changed'));};
  const text=kind==='note'?{failed:RECORD_DELETE_TEXT.NOTE_FAILED,missing:RECORD_DELETE_TEXT.NOTE_MISSING,deleted:RECORD_DELETE_TEXT.NOTE_DELETED}:kind==='record'?{failed:RECORD_LINK_TEXT.failed,missing:RECORD_LINK_TEXT.missing,deleted:''}:{failed:RECORD_DELETE_TEXT.DISCONNECT_FAILED,missing:RECORD_DELETE_TEXT.DISCONNECT_MISSING,deleted:''};
  try{
    let workspaceId;try{workspaceId=workspaceOf(rt);}catch{return {status:'stale'};}
    const expectedSessionEpoch=sessionEpoch(rt),path=kind==='note'?noteDeletePath(id,workspaceId):recordLinkDeletePath(id,workspaceId); // 'record'도 같은 연결 줄 지우기
    const message=await confirmText();
    if(!current())return {status:'stale'};
    if(message.status){if(message.status==='missing')notify();return message;}
    if((!confirmed&&!(await ask(message.text)))||!current())return {status:'cancelled'};
    let status,result;
    if(write){
      result=await write({message,expectedSessionEpoch,path});
      if(result.status!=='rest'){
        if(result.status!=='failed')notify();
        return current()?result:{status:'stale'};
      }
      if(!current())return {status:'stale'};
    }
    try{
      const rows=await rt.api(path,{method:'DELETE',prefer:'return=representation',expectedSessionEpoch});
      status=Array.isArray(rows)&&rows.some(row=>row?.id===id)?'deleted':Array.isArray(rows)&&!rows.length?'missing':'unknown';
    }catch{
      try{status=await exists(path,rt,expectedSessionEpoch)?'failed':'deleted';}catch{status='unknown';}
    }
    if(status!=='failed')notify();
    if(!current())return {status:'stale'};
    return {status,message:status==='deleted'&&result?.message?result.message:text[status]??RECORD_DELETE_TEXT.RESULT_UNKNOWN};
  }finally{pending.delete(key);}
}

// RECORD-기록하나로(S71-71): record=true = 조직·사업 기록 줄 [삭제] — 같은 연결 줄 하나 지우기를 '기록 삭제'로 묻고 알린다(원문은 그대로).
export const RECORD_LINK_TEXT=Object.freeze({confirm:'이 기록을 삭제할까요?',done:'기록을 삭제했어요.',failed:'기록을 삭제하지 못했어요. 다시 시도해 주세요.',missing:'이미 삭제된 기록이에요. 목록을 다시 불러왔어요.'});
export function disconnectRecordLink(linkId,{name='',rt=window.KPTURuntime,isCurrent=()=>true,anchor=globalThis.document?.activeElement,record=false,ask=askFor(record?'record':'link',anchor)}={}){
  return remove(record?'record':'link',linkId,{rt,isCurrent,ask,confirmText:async()=>({text:record?RECORD_LINK_TEXT.confirm:disconnectConfirmText(name)})});
}

// Undo re-links the same place with the same summary through the existing confirm-links RPC (owner RLS, INVOKER).
// The note's current version is read first; one call only, and an unclear result is re-read by the screens' lists.
const RESTORE_ERROR={NOTE_MISSING:'RESTORE_NOTE_MISSING',NOTE_WORKSPACE:'RESTORE_NOTE_MISSING',NOTE_ARCHIVED:'RESTORE_ARCHIVED',AI_EXCLUDED:'RESTORE_AI_EXCLUDED',
  TARGET_MISSING:'RESTORE_TARGET',TARGET_WORKSPACE:'RESTORE_TARGET',TARGET_UNSELECTABLE:'RESTORE_TARGET'};
export async function restoreRecordLink({noteId,kind,targetId,summary=null,origin=null},{rt=window.KPTURuntime}={}){
  const key=`restore:${noteId}:${kind}:${targetId}`;
  if(pending.has(key))return {status:'busy',message:RECORD_DELETE_TEXT.BUSY};
  // REF-참고묶음: kind 'reference' re-links a reference bundle (bundle_id) through the same RPC.
  if(!noteId||!targetId||!['organization','project','reference'].includes(kind))return {status:'failed',message:RECORD_DELETE_TEXT.RESTORE_FAILED};
  pending.add(key);
  const owner=scope(rt),notify=()=>{if(owner===scope(rt))window.dispatchEvent(new Event('kptu:basket-links-changed'));};
  try{
    let workspaceId;try{workspaceId=workspaceOf(rt);}catch{return {status:'stale'};}
    const expectedSessionEpoch=sessionEpoch(rt);
    let note;
    try{
      const rows=await rt.api(`/rest/v1/app_notes?id=eq.${encode(noteId)}&workspace_id=eq.${encode(workspaceId)}&select=id,updated_at`,{expectedSessionEpoch});
      if(!Array.isArray(rows))throw Error('unexpected');note=rows.find(row=>row.id===noteId);
    }catch{return {status:'failed',message:RECORD_DELETE_TEXT.RESTORE_FAILED};}
    if(owner!==scope(rt))return {status:'stale'};
    if(!note)return {status:'failed',message:RECORD_DELETE_TEXT.RESTORE_NOTE_MISSING};
    let result;
    try{result=await confirmLinks(noteId,note.updated_at,[{kind,target_id:targetId,reason:'직접 연결',...(summary===null||summary===undefined?{}:{summary}),...(origin==='record_input'||origin==='basket'?{origin}:{})}],rt);}
    catch{notify();return owner===scope(rt)?{status:'unknown',message:RECORD_DELETE_TEXT.RESULT_UNKNOWN}:{status:'stale'};}
    if(result?.ok===true){notify();return owner===scope(rt)?{status:'restored',message:RECORD_DELETE_TEXT.RESTORED}:{status:'stale'};}
    if(owner!==scope(rt))return {status:'stale'};
    if(!result||typeof result!=='object'){notify();return {status:'unknown',message:RECORD_DELETE_TEXT.RESULT_UNKNOWN};}
    return {status:'failed',message:RECORD_DELETE_TEXT[RESTORE_ERROR[result.error]]||RECORD_DELETE_TEXT.RESTORE_FAILED};
  }finally{pending.delete(key);}
}

// One undo notice at a time, for 2 seconds (UI-작은알림자리; 5 seconds after a delete, deleted:true), at the top of the screen. It sits inside the open dialog (if any) so the
// dialog's focus loop reaches [되돌리기]; the result is said in the same notice. While the pointer is on it or focus is inside it,
// it stays (small-notice.js holdTimer). Each notice is also put on the shared undo history, so PC Ctrl+Z undoes it the same way.
let undoBox=null,undoClock=null;
export function closeUndoNotice(){undoClock?.stop();undoClock=null;undoBox?.remove();undoBox=null;}
globalThis.window?.addEventListener?.('kptu:session-changed',closeUndoNotice);
export function offerUndoNotice({text=RECORD_DELETE_TEXT.DISCONNECTED,onUndo,deleted=false,ms=UNDO_MS,doc=globalThis.document}={}){
  closeUndoNotice();if(!doc||typeof onUndo!=='function')return null;
  const host=noticeHost(doc); // 열린 창 안(PC 칸에 붙인 창은 그 창 안에 있을 때만, small-notice.js)
  const box=doc.createElement('div');box.className='kptu-undo-notice';box.dataset.undoNotice='';
  box.innerHTML='<span role="status" aria-live="polite" data-undo-text></span><button type="button" data-undo-action>되돌리기</button>';
  const line=box.querySelector('[data-undo-text]'),button=box.querySelector('[data-undo-action]');line.textContent=text;
  let ran=false;
  const run=async()=>{ran=true;try{return await onUndo();}catch{return {status:'unknown',message:RECORD_DELETE_TEXT.RESULT_UNKNOWN};}};
  const later=(wait,fn)=>{undoClock?.stop();undoClock=holdTimer(box,wait,()=>{if(undoBox===box)fn();});};
  const finish=message=>{if(undoBox!==box)return;button.remove();line.textContent=message;later(2400,closeUndoNotice);};
  button.addEventListener('click',async()=>{
    if(undoBox!==box||button.disabled||ran)return;
    dropUndo(entry);undoClock?.stop();button.disabled=true;line.textContent='되돌리는 중…';
    const result=await run();
    if(result?.status==='stale'){if(undoBox===box)closeUndoNotice();return;}
    finish(result?.message||RECORD_DELETE_TEXT.RESULT_UNKNOWN);
  });
  // Ctrl+Z: the same onUndo once; the shared part says '되돌렸어요: …' (or why not) in its own top line.
  const entry=recordUndo({label:text,undo:async()=>{if(ran)return {silent:true};if(undoBox===box)closeUndoNotice();return run();}});
  hideSmallNotices(doc);host.append(box);undoBox=box;later(noticeMs({undo:true,deleted,ms:Math.min(ms,UNDO_MS)||UNDO_MS}),closeUndoNotice);
  return box;
}

// Which place a link row points at, in the confirm-links RPC's words (a reference bundle is 'reference', column bundle_id).
export const linkRestoreKind=link=>link?.organization_id?'organization':link?.bundle_id?'reference':'project';
export const linkRestoreTarget=link=>link?.organization_id||link?.bundle_id||link?.project_id||null;
// The four screens' disconnect: one confirmation, one row delete, then 5 seconds to undo.
// link = {id,note_id,organization_id|project_id|bundle_id,summary}; name = the place's name.
export async function disconnectWithUndo(link,{name='',rt=window.KPTURuntime,isCurrent=()=>true,onRestored=()=>{},anchor=globalThis.document?.activeElement,record=false,ask=askFor(record?'record':'link',anchor)}={}){
  const result=await disconnectRecordLink(link.id,{name,rt,isCurrent,ask,record});
  if(result.status==='deleted'){
    const owner=scope(rt),kind=linkRestoreKind(link);
    offerUndoNotice({deleted:record,text:record?RECORD_LINK_TEXT.done:`${String(name||'').trim()||'이'} 연결을 해제했어요. 글은 남아요.`,onUndo:async()=>{
      if(owner!==scope(rt))return {status:'stale'};
      const restored=await restoreRecordLink({noteId:link.note_id,kind,targetId:linkRestoreTarget(link),summary:link.summary??null,origin:link.origin??null},{rt});
      if(restored.status==='restored')onRestored(restored);
      return restored;
    }});
  }
  return result;
}

// TRASH-다른삭제 5단계: 정리함 업데이트·노트의 [지우기]는 trash:true로 휴지통에 보낸다. 판단 근거는 app_trash_list('note') 한 번의 결과뿐이다.
// 함수가 그 종류를 모르면(DB 적용 전) '준비 중'을 알리고 삭제 요청을 보내지 않는다(예전 note-delete 경로도 쓰지 않는다).
// 서버 쪽 삭제 가로채기 트리거가 DELETE를 휴지통 표시로 바꾸므로 같은 owner-RLS DELETE 한 번을 보내고, 도착은 목록으로 확인한 뒤에만 알린다.
// 연결·첨부(Drive)는 건드리지 않는다. 안내는 '휴지통으로 옮겼어요 · 되돌리기' 한 줄(offerUndoNotice)이라 결과 글은 비워 둔다.
async function deleteNoteToTrash(noteId,{rt,isCurrent,confirmed=false,ask,movedText='',confirmWords=null}){
  const owner=scope(rt);
  return remove('note',noteId,{rt,isCurrent,confirmed,ask,confirmText:async()=>{
    const first=await readTrashKind('note',rt);
    if(first.state!==TRASH_STATE.READY)return {status:'failed',message:otherDeleteBlockedText('note',first.state)};
    let info;try{info=await readNoteDeleteInfo(noteId,rt);}catch{return {status:'failed',message:RECORD_DELETE_TEXT.NOTE_READ_FAILED};}
    if(!info)return {status:'missing',message:RECORD_DELETE_TEXT.NOTE_MISSING};
    const words=confirmWords?confirmWords(info):otherDeleteText('note','',{noteKind:info.noteKind,attachments:info.attachments,links:info.places+info.otherLinks});
    return {text:words.confirm,info,moved:movedText||words.moved};
  },write:async({message:{moved},expectedSessionEpoch,path})=>{
    try{await rt.api(path,{method:'DELETE',prefer:'return=representation',expectedSessionEpoch});}catch{/* 도착 여부는 아래 목록으로 확인한다 */}
    const after=await readTrashKind('note',rt);
    if(after.state===TRASH_STATE.READY&&after.rows.some(row=>row.id===noteId)){
      offerUndoNotice({deleted:true,text:moved,onUndo:async()=>{
        if(owner!==scope(rt))return {status:'stale'};
        const result=await restoreFromTrashKind('note',noteId,rt);
        if(!result.ok)return {status:'failed',message:result.message};
        window.dispatchEvent(new Event('kptu:basket-notes-restored'));window.dispatchEvent(new Event('kptu:basket-links-changed'));
        return {status:'restored',message:TRASH_TEXT.UNDO_DONE};
      }});
      return {status:'deleted',message:''};
    }
    try{return await exists(path,rt,expectedSessionEpoch)?{status:'failed',message:RECORD_DELETE_TEXT.NOTE_FAILED}:{status:'unknown',message:RECORD_DELETE_TEXT.RESULT_UNKNOWN};}
    catch{return {status:'unknown',message:RECORD_DELETE_TEXT.RESULT_UNKNOWN};}
  }});
}

// NTB2 하위 노트 블록(docs/design/note-child-blocks.md 3-3): 노트 본문에서 하위 노트 블록을 지우고 저장하면 그 하위 노트들을 휴지통으로 —
// 노트 [삭제]와 같은 휴지통 길(owner-RLS DELETE → 서버가 휴지통 표시, 하위의 하위도 함께)이고 묻기는 부른 쪽이 먼저 한다(2개 이상일 때).
// 알림은 '하위 노트 n개를 휴지통으로 옮겼어요 · 되돌리기' 한 줄, [되돌리기]는 옮긴 노트를 모두 되살린 뒤 onRestored(열린 노트 화면 다시 읽기)를 부른다. 반환 {status, ids(실제로 간 것)}.
// text(n): 알림 글(LIFE-L2 생활 › 옷장의 '옷 n벌을 휴지통으로 옮겼어요'처럼 하위 노트가 아닌 노트 여러 개를 한 번에 보낼 때).
export async function trashSubnotes(ids,{rt=window.KPTURuntime,onRestored=()=>{},text=null}={}){
  const list=[...new Set((Array.isArray(ids)?ids:[]).map(String))];
  if(!list.length)return {status:'none',ids:[]};
  const owner=scope(rt);
  const first=await readTrashKind('note',rt);
  if(first.state!==TRASH_STATE.READY)return {status:'failed',ids:[],message:otherDeleteBlockedText('note',first.state)};
  let workspaceId;try{workspaceId=workspaceOf(rt);}catch{return {status:'stale',ids:[]};}
  const expectedSessionEpoch=sessionEpoch(rt);
  for(const id of list){try{await rt.api(noteDeletePath(id,workspaceId),{method:'DELETE',prefer:'return=representation',expectedSessionEpoch});}catch{/* 도착은 아래 목록으로 확인 */}}
  if(owner!==scope(rt))return {status:'stale',ids:[]};
  const after=await readTrashKind('note',rt),inTrash=new Set(after.state===TRASH_STATE.READY?after.rows.map(row=>String(row.id).toLowerCase()):[]);
  const gone=list.filter(id=>inTrash.has(id.toLowerCase()));
  window.dispatchEvent(new Event('kptu:basket-links-changed'));
  if(!gone.length)return {status:'failed',ids:[],message:RECORD_DELETE_TEXT.NOTE_FAILED};
  offerUndoNotice({text:`하위 노트 ${gone.length}개를 휴지통으로 옮겼어요.`,...(text?{text:text(gone.length)}:{}),deleted:true,onUndo:async()=>{
    if(owner!==scope(rt))return {status:'stale'};
    let failed=null;
    for(const id of gone){const result=await restoreFromTrashKind('note',id,rt);if(!result.ok&&!failed)failed=result.message;}
    window.dispatchEvent(new Event('kptu:basket-notes-restored'));window.dispatchEvent(new Event('kptu:basket-links-changed'));
    try{await onRestored();}catch{/* 화면 다시 읽기 실패는 되살리기 결과와 무관 */}
    return failed?{status:'failed',message:failed}:{status:'restored',message:TRASH_TEXT.UNDO_DONE};
  }});
  return {status:gone.length===list.length?'deleted':'partial',ids:gone};
}

// RECORD-기록하나로(S71-71): 조직·사업 기록 줄의 [삭제]는 그 연결 줄만 지운다(disconnectWithUndo). 기록 줄에서 원문 노트를 휴지통에 보내는 길은 없다.

// describe: the confirmation text for a row that is not a basket memo (JOURNAL-일기: "…일기를 지웁니다").
// keepFiles (a note): the owner-RLS REST delete only; the files stay in Drive (NOTE-파일붙이기).
// confirmed(NOTE-탐색기 여러 개 지우기): 부른 쪽이 'n개를 지울까요?'를 한 번 물었으면 노트마다 다시 묻지 않는다.
// 일기(UI-버튼통일 ①)는 묻지 않고 '되돌리기' 알림이 닫힌 뒤 보내므로 휴지통 길이 아닌 note-delete 길에서도 confirmed를 쓴다.
export function deleteNoteOriginal(noteId,{rt=window.KPTURuntime,isCurrent=()=>true,fetcher=globalThis.fetch,waitMs,describe=noteDeleteConfirmText,keepFiles=false,trash=false,confirmed=false,movedText='',confirmWords=null,anchor=globalThis.document?.activeElement,ask=askFor('note',anchor)}={}){
  // movedText(S48-56 일기로 보내기): 휴지통 알림 글을 부른 쪽 글로(예: '6월 1일 일기로 보냈어요'). [되돌리기]는 그대로.
  // confirmWords(info)(ORG-연결노트삭제): 휴지통 길의 묻는 글·알림 글을 부른 쪽 글로({confirm,moved}). 길·권한은 그대로.
  if(trash)return deleteNoteToTrash(noteId,{rt,isCurrent,confirmed,ask,movedText,confirmWords});
  return remove('note',noteId,{rt,isCurrent,confirmed,ask,confirmText:async()=>{
    let info;try{info=await readNoteDeleteInfo(noteId,rt);}catch{return {status:'failed',message:RECORD_DELETE_TEXT.NOTE_READ_FAILED};}
    if(!info)return {status:'missing',message:RECORD_DELETE_TEXT.NOTE_MISSING};
    return {text:describe(info),info};
  },write:async({message:{info},expectedSessionEpoch,path})=>{
    if(keepFiles)return {status:'rest',message:info.attachments?NOTE_DOC_DELETED.files:NOTE_DOC_DELETED.plain};
    // No attachment: nothing to trash, the owner-RLS REST delete is enough.
    if(!info.attachments)return {status:'rest',message:RECORD_DELETE_TEXT.NOTE_DELETED_PLAIN};
    let reply;
    try{reply=await requestServerNoteDelete(noteId,info.updatedAt,{rt,fetcher,waitMs,expectedSessionEpoch});}
    catch(error){
      if(error?.code==='NOT_SENT')return {status:'failed',message:RECORD_DELETE_TEXT.NOTE_FAILED};
      return await readBack(path,rt,expectedSessionEpoch);
    }
    if(isLegacyNoteDeleteReply(reply))return {status:'rest',message:RECORD_DELETE_TEXT.NOTE_DELETED};
    const data=reply.data;
    if(data.action!=='note-delete'||![data.trashed,data.failed,data.unknown].every(count))return await readBack(path,rt,expectedSessionEpoch);
    if(data.note_deleted===true)return {status:'deleted',message:noteDeleteResultText(data)};
    if(data.code==='note_not_found')return {status:'missing',message:RECORD_DELETE_TEXT.NOTE_MISSING};
    const trashed=data.trashed?` 첨부 ${data.trashed}개는 이미 Drive 휴지통으로 옮겼어요(30일 안에 복구 가능).`:'';
    if(data.code==='note_changed')return {status:'failed',message:RECORD_DELETE_TEXT.NOTE_CHANGED+trashed};
    if(data.code==='note_delete_result_unknown')return await readBack(path,rt,expectedSessionEpoch);
    return {status:'failed',message:RECORD_DELETE_TEXT.NOTE_FAILED+trashed};
  }});
}
// After an unclear server outcome, the note row itself is read again. Trash counts stay unknown.
async function readBack(path,rt,expectedSessionEpoch){
  try{
    return await exists(path,rt,expectedSessionEpoch)
      ?{status:'failed',message:RECORD_DELETE_TEXT.NOTE_FAILED}
      :{status:'deleted',message:'글을 삭제했어요. 첨부의 휴지통 이동 결과는 Drive에서 확인해 주세요.'};
  }catch{return {status:'unknown',message:RECORD_DELETE_TEXT.RESULT_UNKNOWN};}
}
