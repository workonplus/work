(()=>{
'use strict';
// PROFILE-화면정리(docs/design/profile-screen-tidy.md): 이 모듈이 #profileView의 유일한 renderer다.
// 요청 5505번(2026-12-31 사용자 결정): 내 프로필 = 나와 내 기록. 앱이 보이고 움직이고 이어지는 방식(화면·알림·잠금·폰·연결·업무)은
// 설정 화면(settings-view.js)에만 있다 — 줄은 두 화면에 한 번씩만. 옛 주소(?view=profile&pane=push 등)는 라우터(app-router.js MOVED_SUB)가 설정의 그 장으로 잇는다.
// 장 여닫기·첫 화면 그리기·요약은 설정과 함께 쓰는 틀(settings-pages.mjs)이 맡고, 여기서는 줄·장·이름 저장만 정한다.
// 담당조직 현황·내 묶음 칸은 없다(S71-35·ORGM1, 조직 관리로 옮김).
const rt=window.KPTURuntime;
// S71-34 PROFILE-이름만(사용자 11/26 결정) + UIU2 소속 한 줄(요청 3638 ④ A, 2026-12-10 사용자 결정, docs/design/ui-unify-3638.md):
// '이름' 장은 이름(닉네임)과 `소속` 한 줄(자유 입력) 두 칸이다. 서버 칸은 그대로다(DB 변경 없음): 소속은 app_profiles.union_name(60자 한 줄 검사)에 저장한다.
// 옛 부서·직책 값(department_name·job_title)이 남아 있으면 소속 칸에 이어 한 줄로 보여 준다(지우지 않음). 사람이 소속 줄을 고쳐 저장할 때만
// 그 한 줄이 셋을 대신하므로 union_name=그 줄, department_name·job_title=null로 함께 보낸다(같은 글이 두 번 이어 보이지 않게). 고치지 않으면 아무것도 보내지 않는다.
const EMPTY_SAVED={name:'',affil:''};
const AFFIL_MAX=60;
const affilOf=p=>[p?.union_name,p?.department_name,p?.job_title].map(v=>String(v||'').replace(/\s+/g,' ').trim()).filter(Boolean).join(' ');
let saved={...EMPTY_SAVED},user=null;
const SAVED_MS=2000;
const api=(path,options={})=>rt.api(path,options);
const $=sel=>document.querySelector(sel);
const nameValue=()=>($('#psName')?.value||'').trim();
const affilValue=()=>($('#psAffil')?.value||'').replace(/\s+/g,' ').trim();
const FIELDS=[['#psName','name'],['#psAffil','affil']];
const PAGES=[
  ['name','이름',`<div class="sl-group"><div class="sl-row ps-field"><label class="ps-field-label" for="psName">이름</label><input id="psName" type="text" placeholder="이름" aria-label="이름" autocomplete="off"></div><div class="sl-row ps-field"><label class="ps-field-label" for="psAffil">소속</label><input id="psAffil" type="text" placeholder="예: 소속·부서·직책" aria-label="소속" autocomplete="off" maxlength="${AFFIL_MAX}"></div></div><p class="sl-note">닉네임 써도 돼요</p><p class="sl-status" id="psNameState" role="status" aria-live="polite"></p>`],
  ['backup','내 기록 백업','<div id="psBackupPanel"></div>'],
  ['status','사용 현황','<div class="ps-status" id="psStatusPanel"></div>'],
  ['account','계정','<div id="psAccountPanel"><div class="ps-account-actions" data-ps-account-rows></div><div data-ps-account-delete></div></div>'],
];
let sl=null,ui=null,statusMount=null;
// NAV-프로필안수집(2026-11-29 19:59 사용자 "통화 텔레그램 소식은 아예 내 프로필을 누르면 나오게 하라는 말"): 묶음 '소식' 안 줄 [통화 ›].
// 줄 목록은 메뉴 모델 한 곳(menu-model.mjs PROFILE_VIEWS)이 정하고, 서버 허용 표(app_my_features)에 그 키가 있는 사람에게만 줄이 있다
// (숨김이 아니라 목록에서 빼기 — 화면·데이터는 서버가 같은 표로 거절). 운영자 기능 키로만 켜지는 줄에는 공용 표시(ops-mark.mjs)를 붙인다.
let feeds=[],ops=null;
async function prepare(features){
  const [model,mark]=await Promise.all([import('./menu-model.mjs'),import('./ops-mark.mjs')]);
  ops=mark;feeds=model.profileViews(features);
}
const feedRow=v=>sl.navRow({label:v.label,attrs:{'data-ps-goto':v.view,...(ops?.isOpsEntry(v)?{class:ops.OPS_CLASS}:{})}});
const groups=({nav})=>sl.groupHtml([nav('name',saved.name)])
  +sl.groupHtml(feeds.filter(v=>v.view!=='blog').map(feedRow),{title:'소식'})
  +sl.groupHtml(feeds.filter(v=>v.view==='blog').map(feedRow),{title:'블로그'})
  +sl.groupHtml([nav('backup'),nav('status')])
  +sl.groupHtml([nav('account')])
  // MENU-폰막대(요청 4123번, 2026-12-11 사용자 "로그아웃은 둘 다에서 프로필 안으로 넣어"): 로그아웃은 내 프로필 맨 아래 따로 떨어진 묶음 한 줄.
  // 폰·펼친 폴드 [메뉴] 창에는 없다(topbar-actions.js syncMobile). 누르면 공용 로그아웃(team.js KPTUTeamAuth.logout) 하나를 부른다.
  +sl.groupHtml([sl.actionRow({label:'로그아웃',danger:true,attrs:{'data-ps-logout':''}})]);
async function load(){
  user=ui.user;
  const reading=api(`/rest/v1/app_profiles?user_id=eq.${user.id}&select=user_id,display_name,union_name,department_name,job_title&limit=1`);
  if(!ui.known('status'))statusMount?.refresh();
  void loadBackup(); // 이름 읽기를 기다리지 않고 나란히 읽는다
  const p=(await reading)?.[0]||{},next={name:p.display_name||user.user_metadata?.display_name||'',affil:affilOf(p)};
  // 고치던 칸(서버 값과 달라진 칸)은 덮어쓰지 않는다. 고치지 않은 칸만 서버 값으로 맞춘다.
  for(const [id,key] of FIELDS){const el=$(id);if(el&&el.value.trim()===saved[key])el.value=next[key]}
  saved=next;
}
// PRIVACY-백업안내(S66-01): '내 기록 백업' 장은 record-backup.js.
const loadBackup=()=>ui.loadPart('backup','#psBackupPanel',host=>import('./record-backup.js').then(m=>m.mountRecordBackup(host,{rt,onSummary:ui.summaryTo('backup')})));
function emitProfileChange(){window.dispatchEvent(new CustomEvent('kptu:profile-updated'));window.__KPTU_RELOAD_TEAM_MEMBERS__?.()}
// 이름: 바꾸면 바로 저장(칸을 벗어날 때·Enter·장을 떠날 때). 빈 이름은 저장하지 않고 저장된 이름으로 되돌린다. 저장은 한 줄로 세운다.
let nameChain=Promise.resolve(),nameSaving=false,nameTimer=null;
function sayName(text,error=false){const el=$('#psNameState');if(!el)return;el.textContent=text;el.classList.toggle('sl-error',!!error);clearTimeout(nameTimer);if(text&&!error)nameTimer=setTimeout(()=>{if(el.textContent===text)el.textContent=''},SAVED_MS)}
// 저장 하나의 길: 이름·소속 중 바뀐 칸만 보낸다(이름만 바꾸면 display_name만, 소속만 바꾸면 소속 칸만). 빈 소속은 지우기(null)다.
function patchProfile(body,apply){
  nameSaving=true;
  nameChain=nameChain.then(async()=>{
    try{await api(`/rest/v1/app_profiles?user_id=eq.${user.id}`,{method:'PATCH',body:{...body,updated_at:new Date().toISOString()}});apply();sayName('저장했어요');emitProfileChange()}
    catch{sayName('저장하지 못했어요. 다시 해 주세요.',true)}
    finally{nameSaving=false;ui.renderRoot()}
  });
  return nameChain;
}
function saveName(){
  const value=nameValue(),el=$('#psName');
  if(!user||value===saved.name)return nameChain;
  if(!value){if(el)el.value=saved.name;sayName('이름을 입력해 주세요.',true);return nameChain}
  return patchProfile({display_name:value},()=>{saved={...saved,name:value}});
}
function saveAffil(){
  const value=affilValue();
  if(!user||value===saved.affil)return nameChain;
  if([...value].length>AFFIL_MAX){sayName(`소속은 ${AFFIL_MAX}자까지 써 주세요.`,true);return nameChain}
  return patchProfile({union_name:value||null,department_name:null,job_title:null},()=>{saved={...saved,affil:value}});
}
// '이름' 장을 떠날 때: 고치던 두 칸 모두.
function saveNamePage(){void saveName();return saveAffil()}
const namePageDirty=()=>(nameValue()&&nameValue()!==saved.name)||(!!$('#psAffil')&&affilValue()!==saved.affil);
function bindName(){
  const view=$('#profileView');
  view?.addEventListener('change',e=>{if(e.target.matches?.('#psName'))void saveName();else if(e.target.matches?.('#psAffil'))void saveAffil()});
  view?.addEventListener('keydown',e=>{if(e.key!=='Enter')return;if(e.target.matches?.('#psName')){e.preventDefault();void saveName()}else if(e.target.matches?.('#psAffil')){e.preventDefault();void saveAffil()}});
}
// 이름 장을 떠나면(다른 화면으로 가도) 고치던 이름·소속을 저장한다. 묻지 않는다(바꾸면 바로 저장).
window.addEventListener('kptu:before-view-change',e=>{if(window.KPTURouter?.current==='profile'&&e.detail?.view!=='profile'&&ui?.page==='name')void saveNamePage()});
window.addEventListener('beforeunload',e=>{if($('#profileView')&&!$('#profileView').classList.contains('hidden')&&(nameSaving||(ui?.page==='name'&&namePageDirty()))){e.preventDefault();e.returnValue=''}});
// '계정' 장: [내 공간](허용된 사람만 — 서버가 정함, myspace-return.js) · 계정 삭제(따로 떨어진 묶음).
function renderAccountRows(allowed=window.__KPTU_MYSPACE_ALLOWED__){const box=$('#profileView [data-ps-account-rows]');if(!box||!sl)return;box.innerHTML=allowed?sl.groupHtml([sl.navRow({label:'내 공간',attrs:{id:'psMySpaceEntry','data-goto':'myspace'}})]):''}
window.addEventListener('kptu:myspace-access',event=>renderAccountRows(event.detail?.allowed));
// HOME-업무일지홈: 마지막 수집 시각·AI 사용량(+ 글자 읽기 끝남 줄)은 '사용 현황' 장(profile-status.js, MULTI-다른담당자맞춤 ⑥).
// 보일 줄이 하나도 없으면(운영자 기능이 없는 사람 — 서버 허용 표가 정함) 첫 화면에 '사용 현황' 줄이 없다.
function installStatus(){import('./profile-status.js').then(m=>{statusMount=statusMount||m.mountProfileStatus($('#psStatusPanel'),{onSummary:ui.summaryTo('status')})}).catch(()=>{if(!ui.known('status'))ui.setSummary('status',{show:false})})}
window.addEventListener('kptu:view-changed',e=>{if(e.detail?.view==='profile')statusMount?.refresh()});
// S69 STORE-계정삭제: '계정' 장 끝 따로 떨어진 묶음의 [계정 삭제](account-delete.js가 줄·확인 창의 주인). 폰 앱·웹 모두.
function installAccountDelete(){import('./account-delete.js').then(m=>m.mountAccountDelete($('#profileView [data-ps-account-delete]'))).catch(()=>{})}
// ORGM1(2026-12-09 사용자 결정): 묶음 화면을 내려 옛 초대 링크(?view=profile&join=…)도 아무 일도 하지 않는다 — 주소에서 join만 지우고 내 프로필 그대로
// (지우는 규칙은 collab-groups-model.mjs dropInviteToken 한 곳, 조직 관리도 같은 것을 부른다). 일반 스크립트라 동적 import.
function dropInvite(){try{if(new URL(location.href).searchParams.has('join'))import('./collab-groups-model.mjs').then(m=>m.dropInviteToken()).catch(()=>{})}catch{}}
async function boot(){
  const [list,pages]=await Promise.all([import('./settings-list.mjs'),import('./settings-pages.mjs')]);
  sl=list;
  ui=pages.createSettingsPages({view:'profile',label:'내 프로필',rootAttrs:' id="psRoot"',pages:PAGES,summaryKeys:['backup','status'],hideable:['status'],prepare,groups,load,
    onShow:(key,was)=>{if(was==='name'&&key!=='name')void saveNamePage()},
    onReset:()=>{user=null;saved={...EMPTY_SAVED};feeds=[];for(const [id] of FIELDS){const el=$(id);if(el)el.value=''}},
    onClick:e=>{if(e.target.closest?.('[data-ps-logout]'))void window.KPTUTeamAuth?.logout?.()}});
  window.KPTUProfileSettings={reload:ui.load};
  const started=ui.start({beforeLoad:installStatus}); // 사용 현황은 로그인을 안 뒤에 붙인다(그 전 첫 읽기는 운영자 기능을 '없음'으로 잘못 알아 장을 닫을 수 있다)
  bindName();renderAccountRows();installAccountDelete();
  dropInvite();window.KPTURouter?.on?.('profile',dropInvite);
  return started;
}
window.__KPTU_PROFILE_SETTINGS_READY__=boot().catch(err=>{console.error('profile settings init',err);return false});
})();
