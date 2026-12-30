// LIBTWO ②(이슈 5477, 설계 docs/design/library-drive-two-way.md 4절): 업무 자료 화면에서 드라이브 쪽 일을 언제 물을지 정하는 자리 하나
// (library-upload.js에서 뗌, 2026-12-30 — 큰 파일 나누기). 간격·이어 부르기·늦추기는 library-drive-auto.mjs, 여기서는 화면 신호만 잇는다:
//   자료실에 들어옴(부르는 쪽 start) · 화면이 다시 보임 · 다른 창에서 돌아옴(PC 탐색기 옆에 띄운 창) · 폴더를 엶 · 오래 손을 뗐다가 다시 만짐.
import {createDriveAuto,changedLine} from './library-drive-auto.mjs';
import {onResume} from './load-deadline.js';
import {keepRow} from './library-keep-row.js';
export {changedLine,keepRow};
export const IDLE_AFTER_MS=15*60*1000; // 화면을 켜 둔 채 이만큼 만지지 않으면 묻는 간격을 늦춘다(나가는 데이터)
// 폴더를 여는 자리(왼쪽 나무·두 칸 줄 / 한 칸 목록의 폴더 머리 / 두 칸 위치 줄).
const FOLDER_OPEN='[data-lu-nav],[data-lu-node]>summary,[data-lu-pane-go],[data-lu-pane-up]';

/** enabled(): 업무 자료에 쓸 수 있는 계정인가 · scope(): {epoch,workspace,user}|null 지금 로그인 · isLibrary(): 자료실 화면인가 · onAdded(n,m)·onHeld(n): library-drive-auto.mjs와 같음 */
export function mountLibraryDriveWatch({api,enabled,scope,isLibrary,onAdded,onHeld,doc=document,win=window}){
  let touched=Date.now();
  const auto=createDriveAuto({api,onAdded,onHeld,isAwake:()=>doc.visibilityState!=='hidden',idle:()=>Date.now()-touched>IDLE_AFTER_MS});
  const now=()=>{const s=enabled()?scope():null;return s&&isLibrary()?s:null};
  const key=s=>[s.epoch,s.workspace,s.user].join(':');
  function start(options){
    const s=now();if(!s)return;
    const mine=key(s);
    return auto.start(mine,()=>{const at=now();return !!at&&key(at)===mine},options);
  }
  // 드라이브 줄 [삭제]: 바로 휴지통으로 + [되돌리기](library-drive-trash.js). 답은 끝났을 때 온다 — 그동안 드라이브 줄이 단추를 막는다.
  async function trash(n){
    const s=now();if(!s)return false;
    const mine=key(s),isCurrent=()=>{const at=enabled()?scope():null;return !!at&&key(at)===mine};
    const m=await import('./library-drive-trash.js');
    return m.trashHeld({n,isCurrent,ask:async()=>(await start({trash:true}))||{ok:false,trashed:0},again:()=>start({soon:true})});
  }
  const touch=()=>{touched=Date.now();auto.poke()};
  onResume(()=>void start());win.addEventListener('focus',()=>void start());
  for(const kind of ['pointerdown','keydown','wheel'])doc.addEventListener(kind,touch,{capture:true,passive:true});
  doc.querySelector('#libraryListCard')?.addEventListener('click',e=>{if(e.target.closest?.(FOLDER_OPEN))start()},true);
  return {start:()=>void start(),trash};
}
