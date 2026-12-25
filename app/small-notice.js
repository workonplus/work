// UI-작은알림 (2026-10-28 명진 요청 08:28·10:52): 브라우저 기본 알림창('desk.bokdoong.com 내용:') 대신 쓰는 공용 부품.
// ① notify(text,{undo,label}) — 화면 위쪽(맨 위 줄 바로 아래, 목록 위) 가운데 작은 알림 한 줄. 폰 하단바·손가락에 가리지 않는다.
//    2초(삭제 뒤 [되돌리기] 알림은 5초, deleted:true) 뒤 저절로 사라지고, 알림 위에 마우스·손가락이 있거나 키보드 초점이 안에 있는 동안은 사라지지 않는다(오류는 5초).
//    한 번에 하나만 보인다(새 알림이 앞 알림을 갈아 끼움). 되돌릴 수 있는 일이면 [되돌리기]를 같이 두고, 되돌리기 기록(③)에도 올린다.
// ② askConfirm(anchor,{text,ok}) — 되돌릴 수 없는 일만 묻는 작은 확인창. askText(anchor,{text,value})는 같은 틀의 한 줄 글 입력창(prompt 대신). 누른 자리 근처에 뜨고 하단바에 가리지 않는다. Promise<boolean>.
//    Esc·바깥 누르기·폰 뒤로가기 = 취소. 브라우저 기본 confirm과 달리 화면을 멈추지 않는다.
// ③ 되돌리기 기록(UNDO_LIMIT=10개) + PC Ctrl+Z(맥 ⌘Z). 가장 최근 것부터 하나씩 되돌리고 '되돌렸어요: 폴더 옮기기 3개'처럼 한 줄 알린다.
//    글 쓰는 칸(input·textarea·select·contenteditable·노트 편집기 .ed-editor·[data-own-undo] 안)에서는 건드리지 않아 글자 되돌리기가 그대로다.
//    HWP 편집기는 iframe 안이라 키가 여기까지 오지 않는다. 기록은 이 화면 메모리에만 있다: 새로고침·다른 화면으로 이동·로그인 바뀜이면 비운다.
//    기기에 아무것도 저장하지 않는다. 대상은 서버에서 되살릴 수 있는 일(휴지통 삭제·옮기기·이름·종류 바꾸기 등)만 올린다.
//
// 다른 화면이 붙여 쓰는 법(자료실 등):
//   (가) 알림과 함께: notify('옮겼어요 3개',{label:'폴더 옮기기 3개',undo:async()=>{…서버에 되돌리기 요청…; return 결과}})
//       → [되돌리기] 버튼과 Ctrl+Z가 같은 undo를 부른다(한 번만 실행됨).
//   (나) 알림 없이 기록만: const id=recordUndo({label:'이름 바꾸기',undo}); 나중에 필요 없어지면 dropUndo(id).
//   (바) 삭제(휴지통으로 옮김·삭제했어요) 알림이면 deleted:true를 같이 준다(notify·offerUndoNotice 같음). [되돌리기]가 있을 때 5초 보인다 —
//       화면은 숫자(ms)를 적지 않는다. 빠뜨리면 tests/delete-notice-5s.test.mjs가 실패한다.
//   (다) 이미 쓰는 공용 되돌리기 알림 offerUndoNotice(basket-record-delete.js)는 이 기록에 저절로 올라간다.
//   undo가 돌려줄 수 있는 값: 없음·true·{status:'restored'|'ok'} = 되돌림 성공 → '되돌렸어요: label'.
//     false·{status:'failed'|'unknown'…, message} 또는 throw = '되돌리지 못했어요: label'(message가 있으면 그 글).
//     {status:'conflict'|'stale'} = 그사이 다른 기기·다른 곳에서 바뀜 → 덮어쓰지 않고 '다른 곳에서 바뀌어 되돌리지 않았어요: label'.
//     {silent:true} = 화면이 직접 결과를 알렸음(이 부품은 아무 말도 하지 않음).
//   (마) 다시 실행(BOARD-다시실행, 2026-11-28 사용자 결정 "없으면 만들고 ctrl + y로 해"): notify·recordUndo에 redo도 주면,
//       되돌린 뒤 그 일이 '다시 실행 기록'에 올라 Ctrl+Y(보조 Ctrl+Shift+Z, 맥 ⌘⇧Z)·'되돌렸어요' 알림의 [다시 실행]으로 다시 한다.
//       다시 한 일은 되돌리기 기록 맨 위로 돌아가(같은 undo·redo) 또 되돌릴 수 있다. 새 일(새 기록)이 올라오면 다시 실행 기록은 비운다.
//       redo가 돌려주는 값은 undo와 같다(실패·다른 곳에서 바뀜이면 기록에 다시 올리지 않음). 글 쓰는 칸 안이면 그 칸의 다시 실행 그대로.
//       undo·redo는 하나씩 차례로 돈다(앞 것이 끝나기 전 누른 키는 줄을 서서 끝난 뒤에) — 서버 저장 순서가 꼬이지 않게.
//   (라) 되돌리기 말고 다른 버튼: notify('정리함에 넣었어요',{actions:[{label:'메모 달기',run:({box,close})=>{…}}],undo,…}) — [되돌리기] 앞에 놓인다.
//       run은 알림을 닫지 않는다(필요하면 close()). box 안을 작은 입력칸으로 바꿔도 되고, 초점이 안에 있는 동안은 사라지지 않는다(SHARE-바로넣기).
import {placeAnchored,clearAnchored,keepInside,bottomInset,isWide,onViewportChange,followAnchor,usableAnchor,pressAnchor,dragByTitle} from './anchored-popup.js';
import {isDockedPane} from './open-window.mjs'; // 칸에 붙인 창(role=region) 판단 하나

export const NOTICE_MS=2000,NOTICE_UNDO_MS=2000,NOTICE_DELETE_MS=5000,NOTICE_ERROR_MS=5000,UNDO_LIMIT=10;
// 알림이 떠 있는 시간: 2초(명진 결정 10:52). 오류는 읽을 틈을 주려고 조금 길게. 올려 두면(마우스·손가락·초점) 그동안은 멈춘다.
// 삭제 뒤 [되돌리기] 알림(deleted)만 5초(2026-12-20 사용자 결정, 요청 4825). 이미 더 길게 준 ms는 줄이지 않는다.
export function noticeMs({error=false,undo=false,deleted=false,ms}={}){
  const base=Number.isFinite(ms)&&ms>0?ms:error?NOTICE_ERROR_MS:undo?NOTICE_UNDO_MS:NOTICE_MS;
  return undo&&deleted?Math.max(base,NOTICE_DELETE_MS):base;
}
// 알림 글자는 한 줄로. 줄바꿈·겹친 빈칸은 한 칸으로 줄인다(긴 설명은 note로 따로 작게).
export function noticeText(text){return String(text??'').replace(/\s+/g,' ').trim()}

// V89-NB1(이슈 3740번): 작은 알림이 화면 맨 위 줄 밑(--kptu-notice-base)에 뜨는데, 폰은 그 자리에 하위 탭 줄([읽기]·[파일]·[조직·사업]·[일정] 전환)이 있어 가렸다.
// 알림 자리의 주인은 이 부품 하나다: 알림을 띄울 때(holdTimer·noticeHost) 그 화면 맨 위에 걸린 탭 줄·제목 줄을 재어, 그 줄 바로 아래로 내리는 값만
// --kptu-notice-strip 한 칸에 넣는다(CSS가 --kptu-notice-top에 더함). 화면마다 알림 자리를 따로 고치거나 줄을 숨기지 않는다.
// 새 탭 줄·제목 줄이 생기면 NOTICE_AVOID 한 줄에 더한다. 열린 창이 있으면 그 창 안의 줄만 본다(뒷화면 줄은 뒷막 밑이라 가리지 않는다).
export const NOTICE_AVOID='.ds-seg,.add-list-head',NOTICE_STRIP_GAP=4,NOTICE_ZONE=96;
export function syncNoticeTop(doc=globalThis.document,from=null){
  try{
    const root=doc?.documentElement;if(!root?.style||typeof doc.createElement!=='function'||!doc.body)return 0;
    root.style.setProperty('--kptu-notice-strip','0px');
    const probe=doc.createElement('div');probe.style.cssText='position:fixed;left:0;width:0;height:0;visibility:hidden;pointer-events:none;top:var(--kptu-notice-top)';
    doc.body.append(probe);const base=probe.getBoundingClientRect().top;probe.remove();
    const scope=from?.closest?.('dialog,.modal')||topModal(doc)||doc;
    let extra=0;
    for(const el of scope.querySelectorAll(NOTICE_AVOID)){
      if(from&&from.contains(el))continue;
      const r=el.getBoundingClientRect(),cs=doc.defaultView?.getComputedStyle?.(el);
      if(!(r.width>0&&r.height>0)||cs?.visibility==='hidden')continue;
      if(r.bottom<=base||r.top>=base+NOTICE_ZONE)continue; // 지금 알림 자리에 걸치거나 바로 밑에 붙은 줄만
      extra=Math.max(extra,r.bottom+NOTICE_STRIP_GAP-base);
    }
    root.style.setProperty('--kptu-notice-strip',Math.ceil(extra)+'px');return extra;
  }catch{return 0}
}

// 올려 두는 동안 멈추는 시계: 마우스가 실제로 움직여 올라오거나(가만히 있는 커서 밑에 알림이 새로 떠도 멈추지 않음),
// 손가락이 누르고 있거나, 초점이 안에 있으면 멈추고, 떠나면 ms를 처음부터 다시 잰다. box에서 떼어 낼 때 stop()을 부른다.
// 되돌리기 알림·작은 알림은 글 부분이 아래 목록 누르기를 막지 않게(pointer-events:none) 버튼에서만 이 신호가 온다.
export function holdTimer(box,ms,onDone){
  syncNoticeTop(box?.ownerDocument,box);
  let t=0,over=false,focus=false,stopped=false;const ac=new AbortController(),o={signal:ac.signal};
  const arm=()=>{clearTimeout(t);if(!stopped&&!over&&!focus)t=setTimeout(()=>{if(!stopped){stop();onDone()}},ms)};
  const stop=()=>{stopped=true;clearTimeout(t);ac.abort()};
  const hold=()=>{over=true;clearTimeout(t)},leave=()=>{if(!over)return;over=false;arm()};
  box.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&!(e.movementX||e.movementY))return;if(e.pointerType==='mouse')hold()},o);
  box.addEventListener('pointerdown',hold,o);
  box.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse')leave()},o);
  box.addEventListener('pointercancel',leave,o);
  box.addEventListener('pointerout',e=>{if(e.relatedTarget&&box.contains(e.relatedTarget))return;leave()},o);
  box.addEventListener('focusin',()=>{focus=true;clearTimeout(t)},o);
  box.addEventListener('focusout',e=>{if(e.relatedTarget&&box.contains(e.relatedTarget))return;focus=false;arm()},o);
  arm();return {stop,restart:arm};
}

// ③ 되돌리기 기록. 화면 메모리 배열 하나뿐(기기 저장 없음).
const undoStack=[],redoStack=[];let undoSeq=0,undoBusy=false,undoView=null;
const routerView=()=>globalThis.window?.KPTURouter?.current??null;
export const undoLabel=text=>noticeText(text).split(/(?<=[.!?。])\s/)[0].replace(/[.。]$/,'')||'방금 한 일';
// deleted = 삭제한 일의 기록: 다시 실행해 또 삭제한 알림도 5초.
function makeEntry({label,undo,redo,deleted=false}){let ran=false;return {id:++undoSeq,label:undoLabel(label),deleted:!!deleted,undo,redo:typeof redo==='function'?redo:null,run:async()=>{if(ran)return {silent:true};ran=true;return undo()}}}
// again = 다시 실행으로 돌아온 기록(다시 실행 기록을 비우지 않는다). 그 밖의 새 기록은 다시 실행 기록을 비운다.
function pushEntry(entry,again=false){
  if(undoView!==routerView()){undoStack.length=0;redoStack.length=0;undoView=routerView()}
  if(!again)redoStack.length=0;
  undoStack.push(entry);while(undoStack.length>UNDO_LIMIT)undoStack.shift();
  return entry.id;
}
export function recordUndo({label,undo,redo,deleted}={}){return typeof undo==='function'?pushEntry(makeEntry({label,undo,redo,deleted})):0}
// 서버 답을 기다리는 일(붙여넣기·새 상자 등): 화면이 바뀌는 그 자리에서 기록부터 올리고(그사이 누른 Ctrl+Z도 받게, 이슈 3313),
// 일이 끝난 뒤 notify(글,{entry})로 같은 기록에 [되돌리기]를 붙인다. 끝내 할 일이 없었으면 dropUndo(entry.id).
export function holdUndo({label,undo,redo,deleted}={}){if(typeof undo!=='function')return null;const entry=makeEntry({label,undo,redo,deleted});pushEntry(entry);return entry}
export function dropUndo(id){const i=undoStack.findIndex(e=>e.id===id);if(i>=0)undoStack.splice(i,1)}
export function clearUndo(){undoStack.length=0;redoStack.length=0}
export const undoLabels=()=>undoStack.map(e=>e.label);
export const redoLabels=()=>redoStack.map(e=>e.label);
const FAIL=/fail|unknown|error|missing|blocked|denied/i,CONFLICT=/conflict|stale|changed/i;
// undo 결과를 알림 한 줄로. 반환 {text,error} 또는 null(말하지 않음).
export function undoResultLine(label,result){
  if(result?.silent)return null;
  const status=String(result?.status??'');
  if(CONFLICT.test(status))return {text:`다른 곳에서 바뀌어 되돌리지 않았어요: ${label}`,error:true};
  if(result===false||FAIL.test(status))return {text:result?.message||`되돌리지 못했어요: ${label}`,error:true};
  return {text:`되돌렸어요: ${label}`,error:false};
}
async function runEntry(entry,doc){
  dropUndo(entry.id);undoBusy=true;let result;
  try{result=await entry.run()}catch{result=false}finally{undoBusy=false}
  const line=undoResultLine(entry.label,result);
  const back=entry.redo&&!result?.silent&&line&&!line.error?{label:entry.label,deleted:entry.deleted,undo:entry.undo,redo:entry.redo,id:++undoSeq}:null;
  if(back){redoStack.push(back);while(redoStack.length>UNDO_LIMIT)redoStack.shift()}
  if(line)notify(line.text,{error:line.error,doc,actions:back?[{label:'다시 실행',run:({close})=>{close();void inTurn(()=>redoEntry(back,doc))}}]:[]});
}
// 다시 실행 기록 하나를 다시 한다. 되면 되돌리기 기록 맨 위로(알림 [되돌리기]·Ctrl+Z로 다시 되돌림).
export function redoResultLine(label,result){
  if(result?.silent)return null;
  const status=String(result?.status??'');
  if(CONFLICT.test(status))return {text:`다른 곳에서 바뀌어 다시 하지 않았어요: ${label}`,error:true};
  if(result===false||FAIL.test(status))return {text:result?.message||`다시 하지 못했어요: ${label}`,error:true};
  return {text:`다시 했어요: ${label}`,error:false};
}
async function redoEntry(item,doc){
  const i=redoStack.indexOf(item);if(i<0)return;
  redoStack.splice(i,1);undoBusy=true;let result;
  try{result=await item.redo()}catch{result=false}finally{undoBusy=false}
  const line=redoResultLine(item.label,result);
  if(line&&!line.error){
    const entry=makeEntry(item);pushEntry(entry,true);
    notify(line.text,{doc,undo:entry.undo,redo:entry.redo,label:entry.label,deleted:entry.deleted,record:false,entry});
  }else if(line)notify(line.text,{error:true,doc});
}
export function redoLast({doc=globalThis.document}={}){
  return inTurn(async()=>{const item=redoStack.at(-1);if(!item)return false;await redoEntry(item,doc);return true});
}
// 키(Ctrl+Z·Ctrl+Y)는 한 줄로 차례를 선다: 앞 되돌리기·다시 실행이 서버 답을 기다리는 동안 누른 키는 버리지 않고, 앞 것이 끝난 뒤
// 그때의 맨 위 기록으로 돈다(BOARD-다시실행 — 서버 저장 순서가 꼬이지 않게, 이슈 3313처럼 누른 키가 버려지지 않게). 차례는 한 번에 둘까지.
let keyChain=Promise.resolve(),keyWaiting=0;
function inTurn(fn){
  if(keyWaiting>=2)return Promise.resolve(true);
  keyWaiting++;const run=keyChain.then(fn).finally(()=>{keyWaiting--});keyChain=run.catch(()=>{});return run;
}
// 가장 최근 기록 하나를 되돌린다(Ctrl+Z). 되돌린 게 있으면 true.
export function undoLast({doc=globalThis.document}={}){
  return inTurn(async()=>{const entry=undoStack.at(-1);if(!entry)return false;await runEntry(entry,doc);return true});
}
// 글 쓰는 칸 안이면 그 칸의 글자 되돌리기를 그대로 둔다.
const OWN_UNDO='input,textarea,select,[contenteditable]:not([contenteditable="false"]),.ed-editor,[data-own-undo]';
export function isUndoKey(e){return !!(e&&(e.ctrlKey||e.metaKey))&&!e.shiftKey&&!e.altKey&&String(e.key).toLowerCase()==='z'}
// 다시 실행 키: Ctrl+Y(맥 ⌘Y), 보조 Ctrl+Shift+Z(맥 ⌘⇧Z).
export function isRedoKey(e){if(!e||!(e.ctrlKey||e.metaKey)||e.altKey)return false;const k=String(e.key).toLowerCase();return (k==='y'&&!e.shiftKey)||(k==='z'&&!!e.shiftKey)}
export function ownsUndo(target){return !!(target&&typeof target.closest==='function'&&target.closest(OWN_UNDO))}
if(typeof globalThis.document?.addEventListener==='function'&&!globalThis.__kptuUndoKeyBound){
  globalThis.__kptuUndoKeyBound=true;
  document.addEventListener('keydown',e=>{
    const undoKey=isUndoKey(e),redoKey=!undoKey&&isRedoKey(e);
    if(!(undoKey||redoKey)||e.defaultPrevented||e.isComposing||ownsUndo(e.target)||ownsUndo(document.activeElement))return;
    if(undoKey){if(!undoStack.length&&!undoBusy&&!keyWaiting)return;e.preventDefault();void undoLast();return}
    if(!redoStack.length&&!undoBusy&&!keyWaiting)return;
    e.preventDefault();void redoLast();
  });
  globalThis.addEventListener?.('kptu:view-changed',e=>{if(e.detail?.view!==undoView)clearUndo()});
  globalThis.addEventListener?.('kptu:session-changed',clearUndo);
}

// 화면들이 같이 쓰는 #toast(app/index.html 한 칸)도 같은 규칙: 위쪽·2초·올려 두면 멈춤. 글은 부르는 쪽이 먼저 넣고 holdToast(el)를 부른다.
// 시계가 하나라 앞 화면의 시계가 뒤 알림을 일찍 지우지 않는다. 작은 알림(#kptuNotice)과 같은 자리라 하나가 뜨면 다른 하나는 내린다.
let toastClock=null;
export function holdToast(el,{ms}={}){
  if(!el)return;toastClock?.stop();
  if(host&&!host.hidden){clock?.stop();clock=null;host.hidden=true;host.replaceChildren()}
  el.classList.remove('hidden');
  toastClock=holdTimer(el,Number.isFinite(ms)&&ms>0?ms:NOTICE_MS,()=>{toastClock=null;el.classList.add('hidden')});
}

// 위쪽 작은 알림([되돌리기] 등)을 넣을 곳: 맨 뒤에 열린 창(.modal, role=dialog) 안이라 창의 포커스 순환이 [되돌리기]에 닿는다.
// PC 칸에 붙인 창(role=region: 사업영역·할 일·담당조직·사업 보고 상세)은 창이 아니다. 그 칸이 열린 창 안에 있으면 그 칸에 넣고(같은 층),
// 창 밖(밑의 화면)에 있으면 넣지 않는다: 밑의 화면 칸은 화면에 붙어 따라오는 칸(sticky)이라 알림이 그 층에 갇혀 위에 뜬 창
// (#areaWindow) 머리줄 밑에 깔렸다(UI-칸안스크롤하나로, CI task-inline-unify 1280). 열린 창이 없으면 맨 뒤의 붙인 칸, 없으면 body.
export function noticeHost(doc=globalThis.document){
  const host=pickNoticeHost(doc);syncNoticeTop(doc,host===doc.body?null:host);return host;
}
// TRASH-조직기록 ②: 화면에 보이지 않는 창(PC 조직 관리 [전체 표]일 때 숨은 오른쪽 담당조직 칸 등)은 알림 자리가 아니다 — 그 안에 넣으면 [되돌리기]가 보이지 않았다.
function pickNoticeHost(doc){
  const open=[...doc.querySelectorAll('.modal:not(.hidden)')].filter(m=>typeof m.getClientRects!=='function'||m.getClientRects().length>0),docked=isDockedPane;
  const top=open.filter(m=>!docked(m)).at(-1);
  if(top)return open.filter(m=>docked(m)&&top.contains(m)).at(-1)||top;
  return open.at(-1)||doc.body;
}

// S48-52(요청함 11/03 07:46): seq는 작은 알림 차례만 센다. 예전에는 확인창(askPanel)도 같은 seq를 올려서, 알림 바로 뒤에 고르기 창이 뜨면
// 알림의 시계(close)가 '내 차례가 아님'으로 보고 닫지 않아 다른 화면까지 따라왔다(사진 지우기 '확인했어요' 뒤 두 갈래 창). 확인창은 askSeq를 쓴다.
// 화면을 옮기면(kptu:view-changed) 떠 있던 작은 알림은 닫는다(그 화면의 알림이라서). 로그인이 바뀌어도 닫는다.
// 단, 막 띄운 알림(VIEW_GRACE_MS 안)은 화면을 옮기게 한 그 일의 결과라 남긴다(예: 저장했어요 → 다른 화면으로).
let host=null,clock=null,seq=0,askSeq=0;
// 되돌리기 알림(offerUndoNotice)이 뜰 때 앞서 떠 있던 작은 알림·#toast를 내린다(같은 자리라 [되돌리기]를 가리지 않게). 뒤에 뜨는 것은 CSS가 한 줄 아래로.
export function hideSmallNotices(doc=globalThis.document){
  const shared=doc?.getElementById?.('toast');if(shared&&!shared.classList.contains('hidden')){toastClock?.stop();toastClock=null;shared.classList.add('hidden')}
  if(host&&!host.hidden){clock?.stop();clock=null;host.hidden=true;host.replaceChildren()}
}
// S73-133: 알림 자리는 그때 맨 위에 열린 모달 창(<dialog> showModal) 안, 없으면 body. 모달 창이 열려 있으면 body 쪽은 창·뒷막 밑에 깔리고
// 누를 수도 없어(정보 수정 창에서 '찾는 말을 저장하지 못했어요'가 안 보이던 원인) 알릴 때마다 자리를 다시 고른다. 위치(fixed)는 같다.
function topModal(doc){
  const list=[...(doc.querySelectorAll?.('dialog[open]')||[])];
  for(let i=list.length-1;i>=0;i--){try{if(list[i].matches(':modal'))return list[i]}catch{return null}}
  return null;
}
// 창이 제 안을 통째로 다시 그리면(innerHTML) 그 안의 알림도 같이 빠진다 — 알림이 떠 있는 동안만 그 창 하나의 바로 아래 자식만 지켜보다
// 빠지면 다시 붙인다(알림 자리 주인은 이 부품 하나). 창이 닫히면 떠 있던 알림은 다음 자리(위 창 또는 body)로 옮겨 마저 보인다.
let hostWatch=null;
function watchHost(doc,parent){
  hostWatch?.stop();hostWatch=null;
  if(parent===doc.body||typeof MutationObserver!=='function')return;
  const mo=new MutationObserver(()=>{if(host&&!host.hidden&&host.parentNode!==parent&&parent.open)parent.append(host)});
  mo.observe(parent,{childList:true});
  const onClose=()=>{stop();if(host&&!host.hidden){const next=topModal(doc)||doc.body;next.append(host);watchHost(doc,next)}};
  const stop=()=>{mo.disconnect();parent.removeEventListener('close',onClose);if(hostWatch?.parent===parent)hostWatch=null};
  parent.addEventListener('close',onClose);
  hostWatch={parent,stop};
}
function ensureHost(doc){
  if(!host||host.ownerDocument!==doc){
    host=doc.createElement('div');host.id='kptuNotice';host.className='kptu-notice';host.hidden=true;
    host.setAttribute('role','status');host.setAttribute('aria-live','polite');
  }
  const parent=topModal(doc)||doc.body;
  if(host.parentNode!==parent)parent.append(host);
  if(hostWatch?.parent!==parent)watchHost(doc,parent);
  return host;
}
const VIEW_GRACE_MS=500;
let noticeView=null,noticeAt=0;
function closeNotice(){if(host&&!host.hidden){clock?.stop();clock=null;host.hidden=true;host.replaceChildren()}}
if(typeof globalThis.addEventListener==='function'&&!globalThis.__kptuNoticeViewBound){
  globalThis.__kptuNoticeViewBound=true;
  globalThis.addEventListener('kptu:view-changed',e=>{if(e.detail?.view!==noticeView&&Date.now()-noticeAt>=VIEW_GRACE_MS)closeNotice()});
  globalThis.addEventListener('kptu:session-changed',closeNotice);
}
// {undo:async()=>…, label, undoLabel, deleted, note, error, ms}. 반환: {close} — 화면이 먼저 알림을 거둘 때.
// undo가 있으면 되돌리기 기록에도 올린다(record:false면 올리지 않음). label은 '되돌렸어요: …'에 쓰는 말(없으면 알림 글 첫 문장).
// [되돌리기]를 누르든 Ctrl+Z든 undo는 한 번만 돌고, 끝나면 결과 한 줄(되돌렸어요/되돌리지 못했어요/다른 곳에서 바뀜)을 이 부품이 알린다.
export function notify(text,{undo=null,redo=null,label='',undoLabel:buttonLabel='되돌리기',actions=[],note='',error=false,deleted=false,ms,record=true,entry:given=null,doc=globalThis.document}={}){
  const line=noticeText(text);if(!doc||!line)return {close(){}};
  const box=ensureHost(doc),token=++seq;clock?.stop();clock=null;noticeView=routerView();noticeAt=Date.now();
  const shared=doc.getElementById?.('toast');if(shared&&!shared.classList.contains('hidden')){toastClock?.stop();toastClock=null;shared.classList.add('hidden')}
  box.replaceChildren();box.classList.toggle('error',!!error);
  if(error){box.setAttribute('role','alert');box.removeAttribute('aria-live')}else{box.setAttribute('role','status');box.setAttribute('aria-live','polite')}
  const span=doc.createElement('span');span.className='kptu-notice-text';span.textContent=line;box.append(span);
  const close=()=>{if(token!==seq)return;clock?.stop();clock=null;box.hidden=true;box.replaceChildren()};
  for(const action of Array.isArray(actions)?actions:[]){
    if(!action?.label||typeof action.run!=='function')continue;
    const b=doc.createElement('button');b.type='button';b.className='kptu-notice-undo kptu-notice-action';b.textContent=String(action.label);
    b.addEventListener('click',()=>{if(token===seq)action.run({box,close,doc})});box.append(b);
  }
  let undoId=0;
  if(given&&!undoStack.includes(given)){undo=null}  // 기다리는 사이 이미 되돌린 기록이면 [되돌리기]를 두지 않는다
  if(given&&!undo&&undoStack.includes(given))undo=given.undo;
  if(undo){
    const entry=given||makeEntry({label:label||line,undo,redo,deleted});if(given)undoId=given.id;else if(record){pushEntry(entry);undoId=entry.id}
    const b=doc.createElement('button');b.type='button';b.className='kptu-notice-undo';b.textContent=buttonLabel;
    b.addEventListener('click',()=>{if(token!==seq)return;close();void inTurn(()=>runEntry(entry,doc))},{once:true});box.append(b);
  }
  if(note){const small=doc.createElement('small');small.className='kptu-notice-note';small.textContent=noticeText(note);box.append(small)}
  const x=doc.createElement('button');x.type='button';x.className='kptu-notice-close';x.setAttribute('aria-label','알림 닫기');x.textContent='✕';x.addEventListener('click',close,{once:true});box.append(x);
  box.hidden=false;
  clock=holdTimer(box,noticeMs({error,undo:!!undo,deleted,ms}),close);
  return {close,undoId}; // undoId = 되돌리기 기록 번호(거둘 때 dropUndo(undoId))
}

// 작은 확인창. anchor 근처에 뜨고(없으면 화면 가운데 아래), 하단바 위로 자리를 잡는다.
let ask=null;
// 확인창·고르기창 공용 틀: build(panel, finish)가 안을 채우고 처음 누를 곳을 돌려준다. 밖 누르기·Esc·뒤로가기 = finish(none).
function askPanel(anchor,{doc,none,maxHeight=220,build,history:own=true}){
  if(!doc)return Promise.resolve(none);
  ask?.finish(ask.none);
  return new Promise(resolve=>{
    const panel=doc.createElement('div');panel.className='kptu-ask';panel.setAttribute('role','alertdialog');panel.setAttribute('aria-modal','false');
    let done=false,state=null,onKey=null,onOutside=null,onPop=null,stopView=null;
    // S69-13 UI-확인창누른자리: 받은 칸이 쓸 수 없으면(body·숨은 메뉴 항목·떨어진 칸 — ⋯ 메뉴 [삭제]처럼 메뉴가 닫히며 초점이 사라진 때)
    // 사람이 방금 누른 자리(⋯ 메뉴면 그 ⋯ 단추)를 기준으로 쓴다(anchored-popup.js pressAnchor). null을 일부러 주면 그대로 화면 가운데 아래.
    const given=anchor instanceof Element?anchor:null;
    const back=usableAnchor(given)?given:anchor===null?null:pressAnchor();
    const backEl=back instanceof Element?back:given?.isConnected?given:null; // 닫힌 뒤 초점을 돌려줄 칸
    const finish=(value,fromBack=false)=>{
      if(done)return;done=true;ask=null;
      doc.removeEventListener('keydown',onKey,true);doc.removeEventListener('pointerdown',onOutside,true);globalThis.removeEventListener?.('popstate',onPop);stopView?.();
      clearAnchored(panel);panel.remove();
      if(backEl?.isConnected)backEl.focus({preventScroll:true});
      // 자기 기록 칸을 걷어 낼 때는 그 뒤로가기(popstate)가 끝난 뒤에 답을 돌려준다: [예] 바로 다음에 화면이 겹을 닫거나
      // 열어도(history.go·pushState) 뒤로가기가 두 번 겹치지 않게. popstate가 오지 않는 브라우저를 위해 0.4초 뒤에는 그냥 돌려준다.
      if(own&&!fromBack&&history.state?.kptuAsk===state.kptuAsk){
        let settled=false;const settle=()=>{if(settled)return;settled=true;globalThis.removeEventListener?.('popstate',settle);clearTimeout(timer);resolve(value)};
        const timer=setTimeout(settle,400);globalThis.addEventListener?.('popstate',settle);history.back();return;
      }
      resolve(value);
    };
    const first=build(panel,finish);
    // 누른 자리가 모달 창(<dialog> showModal) 안이면 그 창 안에 붙인다 — 바깥(body)은 모달 동안 누를 수 없다(UX-이미있는파일알림, 폰 공유 창).
    (backEl?.closest?.('dialog[open]')||(given?.isConnected&&given.closest('dialog[open]'))||doc.body).append(panel);
    // S67-54 UI-자판이름칸가림: 폰에서는 아래 탭·자판이 덮는 높이(bottomInset)를 비우고 자리를 잡는다. 칸에 초점이 가면 자판이 뒤늦게 올라오므로
    // 보이는 화면이 바뀔 때마다(onViewportChange) 다시 잡아, 입력칸·[확인]이 늘 자판 위에 보인다. 누른 줄이 자판 밑으로 들어가도 창은 그 위로 올라온다.
    const place=()=>{
      if(!back){panel.classList.add('kptu-ask-center');return}
      const inset=isWide()?0:bottomInset();
      if(back instanceof Element&&!back.isConnected){keepInside(panel,8,inset);return}
      placeAnchored(panel,back,{maxWidth:300,maxHeight,minHeight:0,bottomInset:inset});
      // 폰 하단바 위로: 확인창 아래 끝이 하단바에 걸리면 그만큼 올린다.
      const bar=doc.querySelector('.mobile-tabs'),barTop=bar&&bar.getClientRects().length?bar.getBoundingClientRect().top:innerHeight;
      const r=panel.getBoundingClientRect(),limit=Math.min(innerHeight,barTop)-8;
      if(r.bottom>limit)Object.assign(panel.style,{top:Math.max(8,limit-r.height)+'px',bottom:'auto'});
    };
    // S69-13: 창이 뜬 뒤 화면이 스크롤되면(늦게 그려진 내용·자리 되돌리기) 누른 칸을 따라간다. 칸이 사라지거나 화면 밖이면 그 자리에 둔다(닫지 않음).
    // S70-12 UI-확인창끌기(11/25 명진 "휴지통으로 옮길까요 경고창도 좌클릭 드래그해서 이동가능하게"): PC(넓은 화면)에서 버튼 옆에 뜬 창은 빈 곳(글·여백)을
    // 마우스 왼쪽 단추로 잡고 끌어 옮긴다. 단추·입력칸·체크 줄 위는 그 동작 그대로, 손가락은 지금처럼. 옮긴 자리는 이 창이 닫힐 때까지만(clearAnchored가 지움).
    dragByTitle(panel,'.kptu-ask',{mouseOnly:true});
    place();stopView=back instanceof Element?followAnchor(panel,back,{place,lost:()=>keepInside(panel,8,isWide()?0:bottomInset())}):onViewportChange(place);
    // history:false = 기록 칸을 쓰지 않는다(라우터의 화면 떠나기 물음: 앞뒤 기록을 그대로 두어야 같은 칸으로 다시 갈 수 있다).
    state={kptuAsk:++askSeq};if(own)history.pushState({...(history.state||{}),...state},'',location.href);
    // 창을 연 Enter를 누르고 있는 동안의 반복 입력은 받지 않는다(첫 줄이 저절로 골라지지 않게). 따로 누른 Enter는 그대로.
    onKey=e=>{if(e.key==='Enter'&&e.repeat){e.preventDefault();e.stopImmediatePropagation();return}if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();finish(none)}};
    onOutside=e=>{if(!panel.contains(e.target))finish(none)};
    onPop=e=>{if(e.state?.kptuAsk!==state.kptuAsk)finish(none,true)};
    doc.addEventListener('keydown',onKey,true);doc.addEventListener('pointerdown',onOutside,true);if(own)globalThis.addEventListener?.('popstate',onPop);
    ask={finish,none};
    first?.focus({preventScroll:true});
  });
}
// S52-06 확인창 안 체크 한 줄(check = {label, checked}). 누르면 check.checked가 바뀐다(부른 쪽이 창이 닫힌 뒤 읽음). 기본은 꺼짐.
function askCheckRow(doc,panel,check,sync){
  const lab=doc.createElement('label');lab.className='kptu-ask-check';
  const box=doc.createElement('input');box.type='checkbox';box.checked=!!check.checked;box.dataset.askCheck='';
  lab.append(box,doc.createTextNode(String(check.label??'')));panel.append(lab);
  box.addEventListener('change',()=>{check.checked=box.checked;sync()});
}
// 떠 있는 물음창을 '아니오'(Esc와 같은 답)로 닫는다. 닫았으면 true. 라우터의 화면 떠나기 물음이 뒤로가기를 [머물기]로 받을 때 쓴다(요청 4979번).
export function closeAsk(){if(!ask)return false;ask.finish(ask.none);return true}
// needCheck = 체크해야만 [ok]를 누를 수 있음(지울 것이 체크한 것뿐일 때).
export function askConfirm(anchor,{text,ok='확인',cancel='취소',danger=false,note='',check=null,needCheck=false,history=true,doc=globalThis.document}={}){
  return askPanel(anchor,{doc,none:false,history,build:(panel,finish)=>{
    const msg=doc.createElement('p');msg.className='kptu-ask-text';msg.id='kptuAskText';msg.textContent=String(text??'').trim();panel.setAttribute('aria-labelledby',msg.id);panel.append(msg);
    if(note){const n=doc.createElement('small');n.className='kptu-ask-note';n.textContent=noticeText(note);panel.append(n)}
    const row=doc.createElement('div');row.className='kptu-ask-actions';
    const no=doc.createElement('button');no.type='button';no.className='secondary';no.textContent=cancel;
    const yes=doc.createElement('button');yes.type='button';yes.className=danger?'danger':'primary';yes.textContent=ok;
    const sync=()=>{yes.disabled=!!(check&&needCheck&&!check.checked)};
    if(check)askCheckRow(doc,panel,check,sync);
    sync();
    row.append(no,yes);panel.append(row);
    no.addEventListener('click',()=>finish(false));yes.addEventListener('click',()=>{if(!yes.disabled)finish(true)});
    return danger||yes.disabled?no:yes;
  }});
}
// REC-한회의로잇기 PR-3: 버튼이 셋인 작은 물음창(askConfirm과 같은 자리·같은 닫기·같은 모양). actions = [{value, label, kind}], kind는 공용 버튼
// 'primary'(주 동작 하나)·'secondary'·'row-act'(글자 버튼, 줄 왼쪽 끝). 반환: 고른 value 또는 null(Esc·바깥·뒤로가기로 닫음). 초점은 주 동작에.
// UX-이미있는파일알림: lines = 글 아래 작은 줄 여러 개(위치 줄 등, 한 줄씩 textContent). 없으면 예전과 같다.
export function askActions(anchor,{text,note='',lines=[],actions=[],className='',doc=globalThis.document}={}){
  return askPanel(anchor,{doc,none:null,build:(panel,finish)=>{
    if(className)panel.classList.add(...String(className).split(/\s+/).filter(Boolean));
    const msg=doc.createElement('p');msg.className='kptu-ask-text';msg.id='kptuAskText';msg.textContent=String(text??'').trim();panel.setAttribute('aria-labelledby',msg.id);panel.append(msg);
    if(Array.isArray(lines)&&lines.length){const ul=doc.createElement('ul');ul.className='kptu-ask-lines';for(const line of lines){const li=doc.createElement('li');li.textContent=noticeText(line);ul.append(li)}panel.append(ul)}
    if(note){const n=doc.createElement('small');n.className='kptu-ask-note';n.textContent=noticeText(note);panel.append(n)}
    const row=doc.createElement('div');row.className='kptu-ask-actions';
    let first=null,main=null;
    for(const a of actions){
      const b=doc.createElement('button');b.type='button';b.className=['primary','secondary','row-act'].includes(a?.kind)?a.kind:'secondary';b.textContent=String(a?.label??'');b.dataset.askAction=String(a?.value??'');
      b.addEventListener('click',()=>finish(a.value));row.append(b);
      first||=b;if(b.className==='primary')main=b;
    }
    panel.append(row);
    return main||first;
  }});
}
// S48-28 작은 글 입력창: 브라우저 기본 prompt 대신. 누른 자리 근처, 하단바 위. 엔터 = [확인](한글 조합 중 엔터는 제외), Esc·바깥·뒤로가기 = 취소.
// 반환: 쓴 글(앞뒤 빈칸 그대로) 또는 null(취소). max가 있으면 그 글자 수까지만 받는다.
// lines(MML1): 2 이상이면 여러 줄 칸(textarea, 그 줄 수 높이) — 줄바꿈이 든 글(메모)을 고칠 때. 엔터는 줄바꿈, Ctrl·Cmd+엔터 = [확인].
export function askText(anchor,{text='',value='',ok='확인',cancel='취소',placeholder='',max=0,lines=0,doc=globalThis.document}={}){
  return askPanel(anchor,{doc,none:null,build:(panel,finish)=>{
    panel.classList.add('kptu-ask-input');
    const msg=doc.createElement('label');msg.className='kptu-ask-text';msg.id='kptuAskText';msg.textContent=String(text??'').trim();panel.setAttribute('aria-labelledby',msg.id);
    const multi=lines>1;
    const field=doc.createElement(multi?'textarea':'input');if(multi)field.rows=lines;else field.type='text';field.className='kptu-ask-field';field.value=String(value??'');field.setAttribute('data-enter-field','off');
    if(placeholder)field.placeholder=String(placeholder);if(max>0)field.maxLength=max;msg.htmlFor=field.id='kptuAskField';
    panel.append(msg,field);
    const row=doc.createElement('div');row.className='kptu-ask-actions';
    const no=doc.createElement('button');no.type='button';no.className='secondary';no.textContent=cancel;
    const yes=doc.createElement('button');yes.type='button';yes.className='primary';yes.textContent=ok;
    row.append(no,yes);panel.append(row);
    no.addEventListener('click',()=>finish(null));yes.addEventListener('click',()=>finish(field.value));
    field.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&(!multi||e.ctrlKey||e.metaKey)){e.preventDefault();finish(field.value)}});
    queueMicrotask(()=>field.select?.());
    return field;
  }});
}
// S48-56 작은 날짜 고르기창: askText와 같은 자리·같은 닫기, 칸만 날짜(폰·PC 달력). 반환: 'YYYY-MM-DD' 또는 null(취소).
export function askDate(anchor,{text='',value='',note='',ok='확인',cancel='취소',doc=globalThis.document}={}){
  return askPanel(anchor,{doc,none:null,build:(panel,finish)=>{
    panel.classList.add('kptu-ask-input');
    const msg=doc.createElement('label');msg.className='kptu-ask-text';msg.id='kptuAskText';msg.textContent=String(text??'').trim();panel.setAttribute('aria-labelledby',msg.id);
    const field=doc.createElement('input');field.type='date';field.className='kptu-ask-field';field.value=String(value??'');field.required=true;field.setAttribute('data-enter-field','off');
    msg.htmlFor=field.id='kptuAskField';panel.append(msg,field);
    if(note){const n=doc.createElement('small');n.className='kptu-ask-note';n.textContent=noticeText(note);panel.append(n)}
    const row=doc.createElement('div');row.className='kptu-ask-actions';
    const no=doc.createElement('button');no.type='button';no.className='secondary';no.textContent=cancel;
    const yes=doc.createElement('button');yes.type='button';yes.className='primary';yes.textContent=ok;
    row.append(no,yes);panel.append(row);
    const done=()=>{const v=String(field.value||'');if(/^\d{4}-\d{2}-\d{2}$/.test(v))finish(v);else field.focus?.()};
    no.addEventListener('click',()=>finish(null));yes.addEventListener('click',done);
    field.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();done()}});
    return yes;
  }});
}
// S69-97 노트 알림: 날짜(달력)와 시각을 함께 고르는 작은 창(askDate와 같은 자리·같은 닫기). 반환: {day:'YYYY-MM-DD', time:'HH:MM'} 또는 null(취소).
export function askDateTime(anchor,{text='',day='',time='09:00',note='',ok='확인',cancel='취소',doc=globalThis.document}={}){
  return askPanel(anchor,{doc,none:null,build:(panel,finish)=>{
    panel.classList.add('kptu-ask-input');
    const msg=doc.createElement('label');msg.className='kptu-ask-text';msg.id='kptuAskText';msg.textContent=String(text??'').trim();panel.setAttribute('aria-labelledby',msg.id);
    const line=doc.createElement('div');line.className='kptu-ask-two';
    const d=doc.createElement('input');d.type='date';d.className='kptu-ask-field';d.value=String(day??'');d.required=true;d.setAttribute('data-enter-field','off');d.setAttribute('aria-label','날짜');
    const t=doc.createElement('input');t.type='time';t.className='kptu-ask-field';t.value=String(time??'');t.required=true;t.step='60';t.setAttribute('data-enter-field','off');t.setAttribute('aria-label','시각');
    msg.htmlFor=d.id='kptuAskField';line.append(d,t);panel.append(msg,line);
    if(note){const n=doc.createElement('small');n.className='kptu-ask-note';n.textContent=noticeText(note);panel.append(n)}
    const row=doc.createElement('div');row.className='kptu-ask-actions';
    const no=doc.createElement('button');no.type='button';no.className='secondary';no.textContent=cancel;
    const yes=doc.createElement('button');yes.type='button';yes.className='primary';yes.textContent=ok;
    row.append(no,yes);panel.append(row);
    const done=()=>{const v=String(d.value||''),w=String(t.value||'').slice(0,5);if(!/^\d{4}-\d{2}-\d{2}$/.test(v))d.focus?.();else if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(w))t.focus?.();else finish({day:v,time:w})};
    no.addEventListener('click',()=>finish(null));yes.addEventListener('click',done);
    for(const f of [d,t])f.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();done()}});
    return yes;
  }});
}
// S48-17 작은 고르기창: 줄마다 [아이콘 + 굵은 글 + 작은 설명] 버튼, 맨 아래 흐린 글자 한 줄. 고른 값(value) 또는 null(닫음).
// choices = [{value, label, note, icon(SVG 글), danger, disabled}]. 아이콘은 이 파일을 부르는 쪽이 만든 고정 SVG만 넣는다(사용자 글은 textContent).
// S52-06: check = {label, checked} 체크 한 줄(맨 아래 글 다음). 줄마다 labelChecked(체크했을 때 글)·needCheck(체크해야 누를 수 있음).
// cancel(반복 일정 범위 묻기, 요청 5206번): 글이 있으면 맨 아래 오른쪽에 그 이름의 버튼 하나(= 닫기와 같은 답 null).
export function askChoice(anchor,{text='',choices=[],foot='',check=null,cancel='',doc=globalThis.document}={}){
  return askPanel(anchor,{doc,none:null,maxHeight:320,build:(panel,finish)=>{
    panel.classList.add('kptu-ask-choice');
    if(text){const msg=doc.createElement('p');msg.className='kptu-ask-text';msg.id='kptuAskText';msg.textContent=String(text).trim();panel.setAttribute('aria-labelledby',msg.id);panel.append(msg)}
    else panel.setAttribute('aria-label','선택');
    let first=null;
    const rows=[];
    const sync=()=>{for(const {c,b,l} of rows){const on=!!check?.checked;b.disabled=!!c.disabled||(!!c.needCheck&&!on);l.textContent=String((on&&c.labelChecked)||c.label||'')}};
    for(const c of choices){
      const b=doc.createElement('button');b.type='button';b.className='kptu-ask-pick'+(c.danger?' is-danger':'');b.dataset.askPick=String(c.value);
      if(c.icon){const i=doc.createElement('span');i.className='kptu-ask-pick-ic';i.setAttribute('aria-hidden','true');i.innerHTML=c.icon;b.append(i)}
      const t=doc.createElement('span');t.className='kptu-ask-pick-t';
      const l=doc.createElement('b');t.append(l);
      if(c.note){const n=doc.createElement('small');n.textContent=String(c.note);t.append(n)}
      b.append(t);panel.append(b);rows.push({c,b,l});
      b.addEventListener('click',()=>{if(!b.disabled)finish(c.value)});
    }
    sync();
    for(const {b} of rows)if(!first&&!b.disabled)first=b;
    if(foot){const f=doc.createElement('small');f.className='kptu-ask-note kptu-ask-foot';f.textContent=String(foot);panel.append(f)}
    if(check)askCheckRow(doc,panel,check,sync);
    if(cancel){const row=doc.createElement('div');row.className='kptu-ask-actions';const no=doc.createElement('button');no.type='button';no.className='secondary';no.textContent=String(cancel);no.addEventListener('click',()=>finish(null));row.append(no);panel.append(row)}
    return first;
  }});
}
