// UI-업데이트기록입구 → UPDATE-운영자전용기록업데이트소식 PR1(사용자 11/15): 개발 기록 '업데이트 기록'은 운영자만 본다.
// 읽기는 서버 함수 app_release_notes_read 하나(운영자 기능 dev_inbox 작업공간 owner만, 아니면 서버가 42501로 거절 — 화면 숨김이 막는 게 아님).
// 기록 파일은 더는 공개 배포물에 없다(scripts/build-pages.mjs). 이 묶음은 기록 전체(약 1.1MB)라 업데이트 기록 화면(release-notes-ui.js)을 열 때만 읽는다.
// 요청 4954번: 운영자 새 판 안내(version-notice.js)는 켤 때마다 이 묶음을 받지 않고, 업데이트 화면과 같은 소식 읽기(app_update_news_page, 40개씩)만 쓴다.
// 기기 저장 없음(이 탭 메모리에 한 번).
import {parseReleaseNotes,newsAfter} from './release-notes-model.mjs';
import {hasFeature} from './my-features.js';

/** 운영자 개발 기능 키. 서버 허용 표(app_operator_features)가 정한다. 화면은 줄을 그릴지 정하는 데만 쓴다. */
export const RELEASE_NOTES_FEATURE='dev_inbox';
export const canReadReleaseNotes=(rt=window.KPTURuntime)=>hasFeature(rt,RELEASE_NOTES_FEATURE).catch(()=>false);

let reading=null;
/** 서버의 기록. 못 읽거나 운영자가 아니면 null이고 다음 부름 때 다시 읽는다. */
export function readReleaseNotes(){
  if(reading)return reading;
  const rt=window.KPTURuntime;
  const flight=Promise.resolve().then(()=>rt.api('/rest/v1/rpc/app_release_notes_read',{method:'POST',body:{},singleFlight:false}))
    .then(value=>value?parseReleaseNotes(value):null).catch(()=>null)
    .then(list=>{if(!list&&reading===flight)reading=null;return list});
  reading=flight;
  return flight;
}
const NEWS_PAGES=25; // 이만큼 넘겨도 알던 소식에 닿지 않으면 세지 않는다(천 개)
async function newsPage(after){
  const got=await window.KPTURuntime.api('/rest/v1/rpc/app_update_news_page',{method:'POST',singleFlight:false,
    body:{p_query:null,p_area:null,p_before_at:after?.sent_at??null,p_before_id:after?.id??null}});
  if(!Array.isArray(got?.items))throw new Error('UPDATE_NEWS_SHAPE');
  return got;
}
/** 지금 가장 최근 소식 {id,sent_at}. 없거나 못 읽으면 null. */
export const readNewsMark=()=>newsPage().then(({items:[top]})=>top?{id:top.id,sent_at:top.sent_at}:null).catch(()=>null);
/** known 뒤로 생긴 소식(최신 먼저). 닿을 때까지만 이어 받는다. 모르거나 못 읽으면 null. */
export async function readNewsSince(known){
  if(!known)return null;
  try{
    const out=[];
    for(let page=0,after=null;page<NEWS_PAGES;page++){
      const {items,more}=await newsPage(after),{newer,done}=newsAfter(items,known);
      out.push(...newer);
      if(done)return out;
      if(!more||!items.length)return null;
      after=items.at(-1);
    }
  }catch{}
  return null;
}
if(typeof window!=='undefined')window.addEventListener?.('kptu:session-changed',()=>{reading=null});
