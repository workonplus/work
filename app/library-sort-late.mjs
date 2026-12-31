// 업무 자료 [폴더로 나누기]·[정돈 제안] 창의 가벼운 들머리(앱 점검 06 첫 화면 무게): 단추 글자·단추를 그릴지 세는 셈만 첫 그림과 함께 받고,
// 창과 제안 규칙(library-sort.js·library-sort-model.mjs·library-learn-model.mjs)은 목록이 보인 뒤 뒤에서 미리 받는다(warm) — 누르고 나서야 받기 시작하지 않게.
// 받는 중에 누르면 그 받기를 이어 기다렸다 연다. 못 받았으면 까닭을 알리고 다음 누름에 다시 받는다. 두 창은 단추로만 열려(우클릭 메뉴처럼 먼저 막을 기본 동작이 없음) 늦게 받아도 잃는 것이 없다.
import {receiveUnits} from './library-receive.js';

export const SORT_LABEL='폴더로 나누기',TIDY_LABEL='정돈 제안';
export const sortButtonHtml=(extra='')=>`<button type="button" class="row-act lu-sort-btn${extra?' '+extra:''}" data-lu-sort>${SORT_LABEL}</button>`;

// ctx: library-sort.js 두 창이 함께 받는 {api, esc, state, reload, say}. here(): 아직 업무 자료 화면인가(받는 사이 떠났으면 열지 않는다).
export function createSortWindows(ctx,{here=()=>true,load=()=>import('./library-sort.js')}={}){
  let kit=null,sort=null,tidy=null;
  const get=()=>kit??=load().catch(()=>{kit=null;return null});
  async function open(show){
    const mod=await get();
    if(!here())return;
    if(!mod){ctx.say('창을 열지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.',{error:true});return}
    return show(mod);
  }
  return {
    warm:()=>void get(),
    count:()=>{const s=ctx.state();return receiveUnits(s.listDocs,s.items,s.receiveId).length},
    sort:trigger=>open(m=>(sort??=m.createReceiveSort(ctx)).open(trigger)),
    tidy:(trigger,folder=null)=>open(m=>(tidy??=m.createTidySuggest(ctx)).open(trigger,folder)),
  };
}
