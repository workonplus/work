// SET-보기선택서버저장: 화면 선택(프로필 view_prefs 칸)을 서버 대신 흉내 내는 시험 도구.
// 화면의 fetch를 가로채 app_profiles?select=view_prefs 읽기(켤 때의 custom_words,view_prefs 한 번에 읽기·본 기록 한 칸 읽기 select=seen:view_prefs->forget_seen 포함)와 view_prefs PATCH만 답한다(다른 요청은 그대로 통과).
// 상태는 시험(Node) 쪽에 있어 새로고침해도 이어진다. 앱 코드는 바꾸지 않고, 기기 저장소를 쓰지 않는다.
import {jsonbTextBytes} from '../../../app/view-prefs-size.mjs';
const installed=new WeakMap();
// base(MULTI ②-3): 늘 함께 읽히는 칸(담당조직 묶음·보고 캘린더 같은 운영자 설정). 읽기에는 섞여 나가고, 쓰기에서 같은 값이면 state.value·patches에 남기지 않는다
// (시험이 보는 값은 그 시험이 바꾼 칸만). 같은 쪽에 두 번 부르면 처음 base를 지킨다.
export async function installViewPrefsServer(page,initial=null,{missingColumn=false,failRead=false,failWrite=false,denyThemes=[],denyKeys=[],denyValues={},base=null,maxBytes=0}={}){
  // 같은 쪽에 두 번 불러도 한 번만 설치하고, 두 번째부터는 처음 값에 합친다(beforeEach와 시험 안에서 함께 부르는 경우).
  if(installed.has(page)){const known=installed.get(page);if(initial)known.value={...(known.value||{}),...initial};return known}
  const state={value:initial,patches:[],reads:0,missingColumn,failRead,failWrite,denyThemes,denyKeys,denyValues,base,maxBytes};
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const served=()=>{if(!state.base)return state.value;const v={...state.base,...(state.value||{})};return Object.keys(v).length?v:null};
  const kept=v=>{if(!state.base||!v)return v;const out={...v};for(const k of Object.keys(state.base))if(same(out[k],state.base[k]))delete out[k];return Object.keys(out).length?out:null};
  installed.set(page,state);
  await page.exposeFunction('__kptuViewPrefsServer',({method,body})=>{
    if(state.missingColumn)return {status:400,rows:{message:'column app_profiles.view_prefs does not exist'}};
    if(method==='GET-boot'){if(state.failRead)return {status:200,rows:[{}]};state.reads++;return {status:200,rows:[{view_prefs:served()}]}}
    if(method==='GET'){state.reads++;return state.failRead?{status:500,rows:{}}:{status:200,rows:[{view_prefs:served()}]}}
    // 잊지 말기 숫자 '새 것만': 홈 숫자를 셀 때 본 기록 한 칸만 다시 읽는다(forget-seen.js readSeenFresh, select=seen:view_prefs->forget_seen).
    //   seenHold(약속)이 있으면 물은 때의 값을 정해 두고 답만 늦춘다(느린 서버 흉내, 이슈 #5218). seenAnswers = 답을 보낸 수.
    if(method==='GET-seen'){
      state.seenReads=(state.seenReads||0)+1;
      const answer=state.failRead?{status:500,rows:{}}:{status:200,rows:[{seen:served()?.forget_seen??null}]},send=()=>{state.seenAnswers=(state.seenAnswers||0)+1;return answer};
      return state.seenHold?state.seenHold.then(send):send();
    }
    if(state.failWrite)return {status:500,rows:{}};
    // 서버 검사가 모르는 색(DB 적용 전)을 흉내 낸다: 값 검사 위반은 400.
    if(state.denyThemes.includes(body.view_prefs?.theme))return {status:400,rows:{code:'23514',message:'violates check constraint app_profiles_view_prefs_check'}};
    // 서버 검사가 아직 모르는 칸(DB 적용 전)도 같은 400.
    if(state.denyKeys.some(k=>body.view_prefs&&k in body.view_prefs))return {status:400,rows:{code:'23514',message:'violates check constraint app_profiles_view_prefs_check'}};
    // 서버 검사가 아직 모르는 값(DB 적용 전, 예: 글자 크기 새 단계)도 같은 400. {칸: [값…]}.
    if(Object.entries(state.denyValues).some(([k,vs])=>body.view_prefs&&vs.includes(body.view_prefs[k])))return {status:400,rows:{code:'23514',message:'violates check constraint app_profiles_view_prefs_check'}};
    // FORGET(요청 4686): DB 검사의 전체 크기 한도(octet_length(view_prefs::text))를 흉내 낸다 — 0이면 재지 않음.
    if(state.maxBytes&&body.view_prefs&&jsonbTextBytes(body.view_prefs)>state.maxBytes)return {status:400,rows:{code:'23514',message:'violates check constraint app_profiles_view_prefs_check'}};
    state.value=kept(body.view_prefs);state.patches.push(kept(body.view_prefs));return {status:200,rows:[{user_id:'view-prefs-user'}]};
  });
  await page.addInitScript(()=>{
    const real=window.fetch.bind(window);
    window.fetch=async function(input,init){
      try{
        const url=new URL(input instanceof Request?input.url:String(input),location.href);
        const method=String(init?.method||(input instanceof Request?input.method:'GET')).toUpperCase();
        if(url.pathname.endsWith('/rest/v1/app_profiles')){
          let body=null;
          if(method==='PATCH'){try{body=JSON.parse(typeof init?.body==='string'?init.body:await input.clone().text())}catch{}}
          if(method==='GET'&&url.searchParams.get('select')==='seen:view_prefs->forget_seen'){
            const answer=await window.__kptuViewPrefsServer({method:'GET-seen',body:null});
            return new Response(JSON.stringify(answer.rows),{status:answer.status,headers:{'content-type':'application/json'}});
          }
          // 앱 점검 06 다: 앱은 켤 때 같은 줄의 두 칸(custom_words,view_prefs)을 한 번에 읽는다. 이름 칸은 원래 답(그 시험의 가짜 서버)을 그대로 쓰고 화면 선택 칸만 여기 값으로 채운다.
          // 화면 선택 칸을 못 읽는 상황(failRead)은 칸을 뺀 줄로 답해, 앱이 전처럼 스스로 다시 읽고 거기서 실패하게 둔다. 칸이 없는 서버(missingColumn)는 진짜처럼 400.
          if(method==='GET'&&url.searchParams.get('select')==='custom_words,view_prefs'){
            const got=await real(input,init);if(!got.ok)return got;
            const rows=await got.json(),row={custom_words:null,...(Array.isArray(rows)?rows[0]:null)},answer=await window.__kptuViewPrefsServer({method:'GET-boot',body:null});
            delete row.view_prefs;
            if(answer.status===400)return new Response(JSON.stringify(answer.rows),{status:400,headers:{'content-type':'application/json'}});
            return new Response(JSON.stringify([{...row,...answer.rows[0]}]),{status:200,headers:{'content-type':'application/json'}});
          }
          if((method==='GET'&&url.searchParams.get('select')==='view_prefs')||(method==='PATCH'&&body&&Object.keys(body).length===1&&'view_prefs' in body)){
            const answer=await window.__kptuViewPrefsServer({method,body});
            return new Response(JSON.stringify(answer.rows),{status:answer.status,headers:{'content-type':'application/json'}});
          }
        }
      }catch{}
      return real(input,init);
    };
  });
  return state;
}
// 기기 저장소에 화면 선택 옛 키가 남았는지(없어야 한다) — 읽기만 한다.
export const leftoverDeviceKeys=page=>page.evaluate(()=>Object.keys(localStorage).filter(k=>/^(kptu-(theme|nav-collapsed|calendar-view|home-quick-mode|split-ratio:)|kptu_owner_cache:(note-folder|collect-alert))/.test(k)));
