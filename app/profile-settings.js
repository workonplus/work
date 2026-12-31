(()=>{
'use strict';
// PROFILE-화면정리(docs/design/profile-screen-tidy.md): 이 모듈이 #profileView의 유일한 renderer다.
// S71-35 ORG-조직관리로모으기(2026-11-26 사용자 결정): '담당조직 현황' 체크 칸과 '내 묶음' 칸은 내 프로필에서 없앴다(그리기·코드째).
// 담당 추가·보관·삭제 등은 조직 관리 화면(suborganizations.js). 내 묶음 칸은 ORGM1(2026-12-09)에서 조직 관리에서도 내렸다(서버는 그대로).
// 담당 여부 저장(app_suborganization_assignees·app_profile_workplaces)·서버 함수는 그대로다 — 이 화면이 더는 쓰지 않을 뿐, 자료는 지우지 않는다.
const rt=window.KPTURuntime;
let user=null,workspaceId=null;
// S71-34 PROFILE-이름만(사용자 11/26 결정) + UIU2 소속 한 줄(요청 3638 ④ A, 2026-12-10 사용자 결정, docs/design/ui-unify-3638.md):
// '이름' 장은 이름(닉네임)과 `소속` 한 줄(자유 입력) 두 칸이다. 서버 칸은 그대로다(DB 변경 없음): 소속은 app_profiles.union_name(60자 한 줄 검사)에 저장한다.
// 옛 부서·직책 값(department_name·job_title)이 남아 있으면 소속 칸에 이어 한 줄로 보여 준다(지우지 않음). 사람이 소속 줄을 고쳐 저장할 때만
// 그 한 줄이 셋을 대신하므로 union_name=그 줄, department_name·job_title=null로 함께 보낸다(같은 글이 두 번 이어 보이지 않게). 고치지 않으면 아무것도 보내지 않는다.
const EMPTY_SAVED={name:'',affil:''};
const AFFIL_MAX=60;
const affilOf=p=>[p?.union_name,p?.department_name,p?.job_title].map(v=>String(v||'').replace(/\s+/g,' ').trim()).filter(Boolean).join(' ');
let saved={...EMPTY_SAVED},bound=false;
const SAVED_MS=2000;
const api=(path,options={})=>rt.api(path,options);
const $=sel=>document.querySelector(sel);
// S71-36 PROFILE-설정화면(사용자 11/26 시안 확정 "ㅇㅋ", 안드로이드 설정처럼): 첫 화면은 묶음별 한 줄 메뉴만(이름 + 오른쪽 작은 회색 요약 + ›),
// 줄을 누르면 그 화면(?view=profile&pane=…, 라우터 한 겹), 뒤로가기·‹는 내 프로필로. 줄은 공용 설정 줄 부품(settings-list.mjs)이 그린다.
// 화면 하나에 한 장(data-ps-page)만 보이고, 어떤 장이 보일지는 이 파일의 show() 하나가 정한다(라우터의 sub와 같음).
// 각 장 안은 지금처럼 각 모듈이 그리고 바로 서버에 저장한다(아래 load*). 맨 아래 큰 [저장]은 없다: 이름도 바꾸면 바로 저장.
const PAGES=['name','home','edit','push','backup','drive','mcp','tgsend','tgbot','tgroom','weekly','account','status'];
const PAGE_TITLE={name:'이름',home:'홈 칸',edit:'글쓰기 손잡이',push:'알림 설정',backup:'내 기록 백업',drive:'구글 드라이브',mcp:'AI 연결',tgsend:'텔레그램 보내기',tgbot:'텔레그램 봇 연결',tgroom:'텔레그램 방·이름',weekly:'주간 보고 폴더',account:'계정',status:'사용 현황'};
const titleOf=key=>PAGE_TITLE[key];
// 모듈이 알려 주는 첫 화면 요약(오른쪽 회색 글). show=false면 그 줄을 그리지 않는다(드라이브 연결 없음·Claude 연결 행 없음·사용 현황 줄 없음 — 서버 답이 정함).
// known=false: 아직 서버 답을 못 받음(그동안은 주소로 바로 연 그 장을 닫지 않는다).
// 첫 화면의 줄은 기능 목록(대개 앱을 켤 때 이미 받음)만 알면 곧바로 다 그린다. 오른쪽 회색 요약은 서버 답이 오는 대로 그 줄 안에서만 채운다(줄 수·자리는 그대로).
// 전에는 요약 열 개를 모두 받을 때까지 화면을 비워 두어, 하나만 늦어도 몇 초씩 빈 화면이었다(12/28 사용자 "내 프로필도 느려").
// TGBOT PR4: [텔레그램 봇 연결 ›]은 서버 허용 표에 tg_bot이 있고 tg-bot 함수가 상태를 답하는 작업공간에만(tg-bot-settings.js가 정함).
const HIDEABLE=['drive','mcp','tgsend','tgbot','tgroom','status','weekly'];
const SUMMARY_KEYS=['home','edit','push','backup','drive','mcp','tgsend','tgbot','tgroom','weekly','status'];
const freshSummaries=()=>Object.fromEntries(SUMMARY_KEYS.map(k=>[k,{show:!HIDEABLE.includes(k),text:'',known:false}]));
const summaries=freshSummaries();
// 답이 오기 전에 줄을 둘지: 그 줄을 여는 기능 키가 있으면 둔다(서버가 같은 키로 막는다). 키를 모르거나 전체 기능이 아닌 사람의 드라이브·Claude 연결·사용 현황은 답을 기다려 한 번에 그린다.
const ROW_FEATURE={tgsend:'tg_send',tgbot:'tg_bot',tgroom:'telegram',weekly:'weekly_report'};
let mine=null,hasKey=()=>false;
const rowShown=key=>{const s=summaries[key];if(s?.kept)return true;if(!s||s.known||!HIDEABLE.includes(key))return s?.show!==false;return Array.isArray(mine)&&hasKey(mine,ROW_FEATURE[key]||'full_app')};
const rowsSettled=()=>HIDEABLE.every(k=>summaries[k].known||(Array.isArray(mine)&&(ROW_FEATURE[k]||hasKey(mine,'full_app'))));
// 요청 3838 LB5: '업무' 묶음 [주간 보고 폴더 ›](weekly-folder-settings.js). 서버 칸이 아직 없으면 줄이 없다. 첫 화면은 이 답을 받은 뒤 한 번에 그린다(줄이 나중에 끼어들지 않게).
// TGSEND PR4: [텔레그램 보내기 ›]는 서버 화면 확인(운영자 기능 tg_send)이 참일 때만(tg-send-settings.js가 정함).
let sl=null,page='',entered=false;
// BRAND-복둥닷컴 ②: '앱 아이콘' 줄은 들어가는 장이 아니라 그 자리에서 펴는 줄이다. 펴진 줄(iconRow)은 첫 화면을 다시 그려도 같은 것을 옮겨 써서 닫히거나 초점을 잃지 않는다.
// 안쪽 칸은 app-icon-picker.js가 그리고, 여기서는 줄 이름과 요약만 정한다.
let iconModel=null,iconRow=null;
const slReady=Promise.all([import('./settings-list.mjs'),import('./app-icon-model.mjs')]).then(([m,icons])=>{iconModel=icons;return sl=m});
const iconSum=()=>iconModel.iconText(window.KPTUViewPrefs?.get('app_icon'));
const iconRowHtml=()=>sl.foldRow({label:'앱 아이콘',sum:iconSum(),sumAttrs:{'data-ps-icon-sum':''},body:'<div data-ps-icon-pick></div>',attrs:{'data-ps-icon':''}});
function keepIconRow(root){
  const slot=root.querySelector('[data-ps-icon]');if(!slot)return;
  if(iconRow){iconRow.querySelector('[data-ps-icon-sum]').textContent=iconSum();slot.replaceWith(iconRow);return}
  iconRow=slot;
  void import('./app-icon-picker.js').then(m=>m.mountAppIconPicker(slot.querySelector('[data-ps-icon-pick]'),{onSummary:()=>renderRoot()})).catch(e=>{iconRow=null;console.error('profile icon',e?.name||'Error')});
}
// NAV-프로필안수집(2026-11-29 19:59 사용자 "통화 텔레그램 소식은 아예 내 프로필을 누르면 나오게 하라는 말"): 묶음 '소식' 안 줄 [통화 ›].
// 계정 메뉴(폰 [메뉴] 창·PC 계정 메뉴)에는 없고 여기에만 있다. 줄 목록은 메뉴 모델 한 곳(menu-model.mjs PROFILE_VIEWS)이 정하고,
// 서버 허용 표(app_my_features)에 그 키가 있는 사람에게만 줄이 있다(숨김이 아니라 목록에서 빼기 — 화면·데이터는 서버가 같은 표로 거절).
// feeds=null: 아직 기능 목록을 못 받음. 그동안 첫 화면을 그리지 않는다(받은 뒤 한 번에 — 묶음이 나중에 끼어들지 않게). 못 읽으면 빈 목록으로 그린다.
let feeds=null,ops=null;
async function loadFeeds(){
  try{
    const [model,features,mark,full]=await Promise.all([import('./menu-model.mjs'),import('./my-features.js'),import('./ops-mark.mjs'),import('./full-app.mjs')]);
    const got=await features.myFeaturesOrNull(rt);
    ops=mark;hasKey=full.hasKey;mine=got;feeds=model.profileViews(got);
  }catch{feeds=[]}
  renderRoot();
}
// 운영자 전용 항목 배경색(2026-12-09): 운영자 기능 키로만 켜지는 줄(통화·블로그)에 공용 표시(ops-mark.mjs)를 붙인다.
const feedAttrs=v=>({'data-ps-goto':v.view,...(ops?.isOpsEntry(v)?{class:ops.OPS_CLASS}:{})});
const pageHtml=key=>`<div class="sl-page ps-page" data-ps-page="${key}" hidden aria-label="${titleOf(key)}"><div class="sl-page-head"><button type="button" class="icon-btn sl-back" data-ps-back aria-label="뒤로">‹</button><h2 class="sl-page-title">${titleOf(key)}</h2></div>${pageBody(key)}</div>`;
const pageBody=key=>PAGE_BODY[key]||'';
const PAGE_BODY={
  name:`<div class="sl-group"><div class="sl-row ps-field"><label class="ps-field-label" for="psName">이름</label><input id="psName" type="text" placeholder="이름" aria-label="이름" autocomplete="off"></div><div class="sl-row ps-field"><label class="ps-field-label" for="psAffil">소속</label><input id="psAffil" type="text" placeholder="예: 소속·부서·직책" aria-label="소속" autocomplete="off" maxlength="${AFFIL_MAX}"></div></div><p class="sl-note">닉네임 써도 돼요</p><p class="sl-status" id="psNameState" role="status" aria-live="polite"></p>`,
  home:'<div id="psHomeOffPanel"></div>',
  edit:'<div id="psEdGripsPanel"></div>',
  push:'<div id="psPushPanel"></div>',
  backup:'<div id="psBackupPanel"></div>',
  drive:'<div id="psDriveFoldersPanel"></div>',
  mcp:'<div id="psMcpReadPanel"></div><div id="psAiClientsPanel"></div>',
  tgsend:'<div id="psTgSendPanel"></div>',
  tgbot:'<div id="psTgBotPanel"></div>',
  tgroom:'<div id="psTgRoomPanel"></div>',
  weekly:'<div id="psWeeklyFolderPanel"></div>',
  account:'<div id="psAccountPanel"><div class="ps-account-actions" data-ps-account-rows></div><div data-ps-widget></div><div data-ps-phone-words></div><div data-ps-phone-face></div><div data-ps-voice></div><div data-ps-account-delete></div></div>',
  status:'<div class="ps-status" id="psStatusPanel"></div>',
};
function installView(){
  if($('#profileView'))return;
  $('#appView')?.insertAdjacentHTML('beforeend',`<section id="profileView" class="view-panel hidden" aria-label="내 프로필"><div class="sl-page ps-page ps-root" data-ps-page="" id="psRoot"></div>${PAGES.map(pageHtml).join('')}</section>`);
}
// 첫 화면: 묶음별 한 줄 메뉴만. 요약은 각 모듈이 읽은 서버 값(onSummary).
let rootHtml='';
function renderRoot(){
  const root=$('#psRoot');if(!root||!sl||feeds===null||!rowsSettled())return;
  const nav=(key,sum)=>sl.navRow({label:titleOf(key),sum,disabled:!!summaries[key]?.kept,attrs:{'data-ps-open':key}});
  const show=rowShown;
  const text=key=>summaries[key]?.text||'';
  const html=sl.groupHtml([nav('name',saved.name)])
    +sl.groupHtml([iconRowHtml(),nav('home',text('home')),nav('edit',text('edit')),nav('push',text('push')),sl.navRow({label:'잠금',attrs:{'data-ps-goto':'lock'}})],{title:'앱'}) // 요청 4315: 계정 메뉴의 [잠금]을 옮김(?view=lock 그대로)
    +sl.groupHtml([nav('backup',text('backup')),show('drive')&&nav('drive',text('drive')),show('mcp')&&nav('mcp',text('mcp')),show('tgsend')&&nav('tgsend',text('tgsend')),show('tgbot')&&nav('tgbot',text('tgbot')),show('tgroom')&&nav('tgroom',text('tgroom'))],{title:'자료'})
    +sl.groupHtml([show('weekly')&&nav('weekly',text('weekly'))],{title:'업무'})
    +sl.groupHtml(feeds.filter(v=>v.view!=='blog').map(v=>sl.navRow({label:v.label,attrs:feedAttrs(v)})),{title:'소식'})
    +sl.groupHtml(feeds.filter(v=>v.view==='blog').map(v=>sl.navRow({label:v.label,attrs:feedAttrs(v)})),{title:'블로그'})
    +sl.groupHtml([nav('account',''),show('status')&&nav('status','')])
    // MENU-폰막대(요청 4123번, 2026-12-11 사용자 "로그아웃은 둘 다에서 프로필 안으로 넣어"): 로그아웃은 내 프로필 맨 아래 따로 떨어진 묶음 한 줄.
    // 폰·펼친 폴드 [메뉴] 창에는 없다(topbar-actions.js syncMobile). 누르면 공용 로그아웃(team.js KPTUTeamAuth.logout) 하나를 부른다.
    +sl.groupHtml([sl.actionRow({label:'로그아웃',danger:true,attrs:{'data-ps-logout':''}})]);
  // 같은 모양이면 다시 그리지 않는다 — 첫 화면의 그리는 곳은 이 함수 하나이고, 달라진 때만 바꾼다(여러 장이 비슷한 때에 알려도 같은 줄을 두 번 갈아 끼우지 않게).
  if(html===rootHtml&&root.firstChild)return;
  rootHtml=html;
  if(!fillSums(root,html)){iconRow?.remove();root.innerHTML=html;keepIconRow(root)}
}
// 줄이 그대로이고 요약 글만 다르면 그 글만 바꾼다 — 누르는 중인 줄을 갈아 끼워 누름을 놓치거나 초점을 잃지 않게.
function fillSums(root,html){
  if(!root.firstChild)return false;
  const next=root.cloneNode(false);next.innerHTML=html;
  const bare=box=>{const copy=box.cloneNode(true);copy.querySelectorAll('.sl-sum').forEach(el=>el.remove());copy.querySelectorAll('[data-ps-icon]').forEach(el=>{el.removeAttribute('open');el.querySelector('[data-ps-icon-pick]').replaceChildren()});copy.querySelectorAll('.sl-row').forEach(el=>el.removeAttribute('disabled'));return copy.innerHTML};
  if(bare(root)!==bare(next))return false;
  const now=[...root.querySelectorAll('.sl-row')];
  [...next.querySelectorAll('.sl-row')].forEach((row,i)=>{
    if(now[i].disabled!==row.disabled)now[i].disabled=row.disabled;
    const from=row.querySelector('.sl-sum'),to=now[i].querySelector('.sl-sum');
    if(from&&to){if(to.textContent!==from.textContent)to.textContent=from.textContent}
    else if(from)now[i].insertBefore(from.cloneNode(true),now[i].querySelector('.sl-end'));
    else to?.remove();
  });
  return true;
}
// 먼저 그려 둔 줄이 '없음'으로 밝혀지면(연결 없음·못 읽음) 지우지 않고 누를 수 없는 줄로 제자리에 둔다 — 보고 있는 동안 아래 줄이 밀려 다른 줄이 눌리지 않게.
function setSummary(key,next){const gone=next?.show===false,kept=gone&&HIDEABLE.includes(key)&&!!$(`#psRoot [data-ps-open="${key}"]`);summaries[key]={show:!gone,kept,text:kept?'연결 안 됨':String(next?.text||''),known:true};renderRoot();if(page===key&&summaries[key].show===false&&HIDEABLE.includes(key))leavePage()}
const pageAvailable=key=>key===''||(PAGES.includes(key)&&(!HIDEABLE.includes(key)||summaries[key].show||!summaries[key].known));
// 장 바꾸기의 하나뿐인 주인. 떠나는 장이 이름이면 고치던 이름을 먼저 저장한다.
function show(key){
  key=PAGES.includes(key)?key:'';
  if(!pageAvailable(key))key='';
  if(page==='name'&&key!=='name')void saveNamePage();
  const was=page;page=key;
  document.querySelectorAll('#profileView [data-ps-page]').forEach(el=>{el.hidden=el.dataset.psPage!==key});
  if(key==='mcp'&&was!=='mcp')void loadAiClients();
  if(was!==key){
    window.scrollTo?.({top:0,behavior:'instant'});
    if(key)$(`#profileView [data-ps-page="${key}"] [data-ps-back]`)?.focus({preventScroll:true});
    else if(was)$(`#psRoot [data-ps-open="${was}"]`)?.focus({preventScroll:true});
  }
}
function openPage(key){
  if(!PAGES.includes(key))return;
  if(window.KPTURouter?.current==='profile'&&window.KPTURouter.setSub?.('profile',key))entered=true;
  show(key);
  // 내 프로필을 연 뒤 생긴 '보낼 글 확인'도 장을 열 때 보이게(맨 위 알림 줄은 이 장에서 내려감).
  if(key==='tgsend')import('./tg-confirm-data.js').then(m=>m.refreshWaiting(rt)).catch(()=>{});
}
// ‹: 이 화면 안에서 들어온 장이면 한 걸음 뒤로(폰 뒤로가기와 같음), 주소로 바로 열린 장이면 내 프로필로 바꿔 쓴다(뒤로 가면 앞 화면).
function leavePage(){
  // 그 장 안에서 고치던 칸이 열려 있으면(뒤로가기 한 겹) ‹도 폰 뒤로가기처럼 그 칸부터 닫는다.
  if(window.KPTURouter?.current==='profile'&&history.state?.kptuLayers?.length){history.back();return}
  if(entered&&window.KPTURouter?.current==='profile'&&history.state?.kptuView==='profile'){entered=false;history.back();return}
  window.KPTURouter?.setSub?.('profile',null,{replace:true});show('');
}
// 로그인한 사람·작업공간은 앱을 켤 때 이미 확인한 값(runtime-client.js context)을 쓴다. 없거나 다른 사람이면 전처럼 서버에 묻는다.
async function context(){if(!rt?.session||!(await rt.session.ensure()))return false;const known=rt.context?.read?.(),me=rt.session.read?.()?.user?.id;if(known?.user?.id&&known.workspace?.id&&known.user.id===me){user=known.user;workspaceId=known.workspace.id;return true}user=await api('/auth/v1/user');const rows=await api(`/rest/v1/app_workspace_members?user_id=eq.${user.id}&select=workspace_id&limit=1`);workspaceId=rows?.[0]?.workspace_id||null;return !!workspaceId}
const nameValue=()=>($('#psName')?.value||'').trim();
const affilValue=()=>($('#psAffil')?.value||'').replace(/\s+/g,' ').trim();
const FIELDS=[['#psName','name'],['#psAffil','affil']];
async function load(){
  if(!user&&!(await context()))return false;
  // 휴대폰 알림으로 바로 연 '텔레그램 보내기' 장(10분 안에 확인)은 이름·소식 읽기를 기다리지 않고 먼저 읽는다.
  const tgFirst=page==='tgsend'?loadTgSend():null;
  const reading=Promise.all([api(`/rest/v1/app_profiles?user_id=eq.${user.id}&select=user_id,display_name,union_name,department_name,job_title&limit=1`),loadFeeds()]);
  if(!summaries.status.known)statusMount?.refresh();
  // 장들은 이름 읽기를 기다리지 않고 나란히 읽는다.
  void loadWeekly();
  void loadPush();
  void loadBackup();
  void loadDriveFolders();
  void loadMcpRead();
  if(!tgFirst)void loadTgSend();
  void loadTgBot();
  void loadTgRoom();
  void loadHomeOff();
  void loadEdGrips();
  const [profile]=await reading;
  const p=profile?.[0]||{},next={name:p.display_name||user.user_metadata?.display_name||'',affil:affilOf(p)};
  // 고치던 칸(서버 값과 달라진 칸)은 덮어쓰지 않는다. 고치지 않은 칸만 서버 값으로 맞춘다.
  for(const [id,key] of FIELDS){const el=$(id);if(el&&el.value.trim()===saved[key])el.value=next[key]}
  saved=next;
  renderRoot();
  return true;
}
// S71-34 PROFILE-주간캘린더칸삭제(사용자 11/26): '주간 정리 일정 캘린더' 칸은 없앴다. 주간 정리는 모든 캘린더 일정을 읽고, 이미 저장된 값
// (view_prefs.report_calendar)은 서버에 그대로 두어 업무 캘린더로 계속 쓴다(report-calendar.mjs). 화면에서 바꾸는 길은 없다.
// 아래 장들은 각 모듈이 그 자리(host) 안을 그리고 바로 서버에 저장한다. 첫 화면 요약은 onSummary로 받는다.
const mounted=new Map();
async function mountOnce(key,sel,load){
  const host=$(sel);if(!host)return null;
  let m=mounted.get(key);
  if(!m||m.host!==host){const ready=load(host);m={host,ready};mounted.set(key,m);ready.catch(()=>{if(mounted.get(key)===m)mounted.delete(key)})}
  return m.ready;
}
// 이미 붙은 장의 부품에 알린다(아직 없으면 아무것도 하지 않는다).
const withPart=(key,use)=>mounted.get(key)?.ready.then(part=>part&&use(part)).catch(()=>{});
const summaryTo=key=>next=>setSummary(key,next);
// 장마다 지금 돌고 있는 읽기 수. 내 프로필 읽기가 겹치면(처음 열기 + 화면 이동 알림) 같은 장의 읽기도 겹치는데,
// 밀린 앞 읽기는 요약을 알리지 않고 끝난다(뒤 읽기가 이어서 알린다). 그때 빈 요약으로 정하면 첫 화면이 빈 줄로 먼저 그려진다.
const partsInFlight=new Map();
async function loadPart(key,sel,load,run=(x)=>x.load()){
  partsInFlight.set(key,(partsInFlight.get(key)||0)+1);
  try{const part=await mountOnce(key,sel,load);if(part)await run(part)}
  catch(e){console.error('profile '+key,e?.name||'Error')}
  finally{partsInFlight.set(key,partsInFlight.get(key)-1)}
  // 이 장의 마지막 읽기까지 끝났는데도 못 읽었거나 요약을 알리지 않았으면 빈 요약으로 정한다(숨길 수 있는 장은 줄 없이) — 첫 화면이 이 장을 기다리며 멈추지 않게.
  if(!partsInFlight.get(key)&&!summaries[key].known)setSummary(key,{show:summaries[key].show});
}
// APP-폰알림 N4: '알림 설정' 장(이 폰 알림·종류별 켜고 끄기·조용한 시간·시험 알림·등록된 폰)은 phone-push-settings.js.
const loadPush=()=>loadPart('push','#psPushPanel',host=>import('./phone-push-settings.js').then(m=>m.mountPhonePushSettings(host,{rt,onSummary:summaryTo('push')})));
// PRIVACY-백업안내(S66-01): '내 기록 백업' 장은 record-backup.js.
const loadBackup=()=>loadPart('backup','#psBackupPanel',host=>import('./record-backup.js').then(m=>m.mountRecordBackup(host,{rt,onSummary:summaryTo('backup')})));
// S69-41: '구글 드라이브' 장(앱이 쓰는 드라이브 폴더 + 열기 ↗)은 drive-folders-panel.js. 드라이브 연결이 없거나 읽기가 실패하면 첫 화면 줄이 없다.
const loadDriveFolders=()=>loadPart('drive','#psDriveFoldersPanel',host=>import('./drive-folders-panel.js').then(m=>m.mountDriveFolders(host,{rt,account:()=>user?.email||'',onSummary:summaryTo('drive')})));
// MCP-Claude읽기 M-5: 'AI 연결' 장(2026-12-29 옛 이름 'Claude 연결', 2026-11-28 옛 이름 'Claude 읽기 연결')의 Claude 칸은 mcp-read-settings.js. 설정 행이나 다른 AI 연결 줄이 있는 작업공간에서만 첫 화면 줄이 있다(둘 다 SQL로만 생긴다, 설계 7.6). 줄의 켜짐·꺼짐은 이 칸이 모든 연결을 모아 알린다.
const loadMcpRead=()=>loadPart('mcp','#psMcpReadPanel',host=>import('./mcp-read-settings.js').then(m=>m.mountMcpReadSettings(host,{rt,onSummary:summaryTo('mcp'),onRevokedAll:()=>withPart('aiclients',part=>part.refresh())})));
// MCP-다른AI(요청 5427번, 설계 docs/design/mcp-other-ai.md 4절): 같은 장 아래쪽의 다른 AI 연결(ChatGPT·Gemini 등) 묶음은 ai-clients-settings.js. 장을 열 때만 읽는다
// (첫 화면 줄은 위 칸이 알리고, 여기서 켜고 끈 것은 그 칸에 넘긴다). 연결 표에 다른 AI 줄이 없으면 그 자리는 비어 있다(줄은 SQL로만 생긴다).
const loadAiClients=()=>mountOnce('aiclients','#psAiClientsPanel',host=>import('./ai-clients-settings.js').then(m=>m.mountAiClientsSettings(host,{rt,onClients:list=>withPart('mcp',part=>part.setOthers(list))}))).then(part=>part?.load()).catch(e=>{console.error('profile aiclients',e?.name||'Error')});
// TGSEND PR4(요청 4380): '텔레그램 보내기' 장은 tg-send-settings.js. 서버 화면 확인이 참인 작업공간에서만 첫 화면 줄이 있다.
const loadTgSend=()=>loadPart('tgsend','#psTgSendPanel',host=>import('./tg-send-settings.js').then(m=>m.mountTgSendSettings(host,{rt,onSummary:summaryTo('tgsend')})));
// TGBOT PR4: '텔레그램 봇 연결' 장은 tg-bot-settings.js. 동의하고 돌아온 주소의 tgbot 값(linked·failed·denied)은 한 번만 읽고 주소에서 지운다(takeBotBack).
// 돌아왔을 때는 이 장을 바로 연다(botOpen): 라우터가 내 프로필에 온 뒤 하위 장으로 바꿔 쓴다(한 걸음을 쌓지 않음 — 뒤로 가면 앞 화면).
let botBack=null,botOpen=false;
function subOrBot(sub){
  if(sub||!botOpen)return sub||'';
  if(window.KPTURouter?.current==='profile'){botOpen=false;window.KPTURouter.setSub?.('profile','tgbot',{replace:true})}
  return 'tgbot';
}
function takeBotBack(){
  try{
    const u=new URL(location.href),v=u.searchParams.get('tgbot');
    if(v===null)return;
    u.searchParams.delete('tgbot');history.replaceState(history.state,'',u.pathname+u.search+u.hash);
    if(/^(linked|failed|denied)$/.test(v)){botBack=v;botOpen=true}
  }catch{}
}
const loadTgBot=()=>{const back=botBack;botBack=null;return loadPart('tgbot','#psTgBotPanel',host=>import('./tg-bot-settings.js').then(m=>m.mountTgBotSettings(host,{rt,onSummary:summaryTo('tgbot')})),part=>part.load({back}))};
// 요청 5420(2026-12-31 사용자 결정): '텔레그램 방·이름' 장(뉴스방·AI 방 정하기, 보낸 사람 이름)은 tg-room-settings.js. 운영자 기능 telegram이 있는 작업공간에만 줄이 있다.
const loadTgRoom=()=>loadPart('tgroom','#psTgRoomPanel',host=>import('./tg-room-settings.js').then(m=>m.mountTgRoomSettings(host,{rt,onSummary:summaryTo('tgroom')})));
// 요청 3838 LB5: '주간 보고 폴더' 장(weekly-folder-settings.js — LB4와 같은 서버 칸 weekly_folder). 못 불러오면 줄 없이 첫 화면을 그린다.
// OPS-생활주간운영자만(요청 4882번): 주간 보고는 운영자 기능 키 weekly_report가 있는 작업공간만 — 키가 없다는 답이면 이 장을 붙이지 않고 줄도 없다
// (목록에서 빼기, 서버 칸은 그대로). 답을 못 읽었으면(null) 지금처럼 붙인다(메뉴와 같은 규칙).
const weeklyAllowed=()=>Promise.all([import('./my-features.js'),import('./menu-model.mjs')]).then(([f,m])=>f.myFeaturesOrNull(rt).then(got=>!Array.isArray(got)||got.includes(m.WEEKLY_FEATURE))).catch(()=>true);
const loadWeekly=async()=>{
  if(!(await weeklyAllowed())){setSummary('weekly',{show:false});return}
  return loadPart('weekly','#psWeeklyFolderPanel',host=>import('./weekly-folder-settings.js').then(m=>m.mountWeeklyFolderSettings(host,{rt,onSummary:summaryTo('weekly')})));
};
// S67-52 HOME-칸끄기: '홈 칸' 장(끌 수 있는 칸마다 스위치 — 서버 화면 기억 view_prefs.home_off에 바로 저장)은 home-off.js.
const loadHomeOff=()=>loadPart('home','#psHomeOffPanel',host=>import('./home-off.js').then(m=>m.mountHomeOffSettings(host,{onSummary:summaryTo('home')})));
// EDGRIP2(요청 4326): '글쓰기 손잡이' 장(폰 노트 편집기 줄 손잡이 왼쪽·오른쪽 켜고 끄기 — 서버 화면 기억 view_prefs.ed_grips_off에 바로 저장)은 ed-grips.js.
const loadEdGrips=()=>loadPart('edit','#psEdGripsPanel',host=>import('./ed-grips.js').then(m=>m.mountEdGripsSettings(host,{onSummary:summaryTo('edit')})));
// THEME-흙빛·탭색(사용자 2026-11-30): 옛 탭·거르기 바탕색 장은 없앴다. 같은 설정(view_prefs.pick_tone)은 메뉴 › 화면 색 창 아래 '버튼·탭 색' 칸에서 고른다(pick-tone.js).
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
    finally{nameSaving=false;renderRoot()}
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
function bind(){
  if(bound)return;bound=true;
  const view=$('#profileView');
  view?.addEventListener('click',e=>{
    const open=e.target.closest?.('[data-ps-open]');
    if(open){openPage(open.dataset.psOpen);return}
    // 소식 줄: 메뉴 칸과 같은 길(처음 받기 기다림 줄·실패 줄 [다시], loader-v2.js openView)로 그 화면. 라우터가 한 걸음 쌓으므로 뒤로가기는 내 프로필.
    const go=e.target.closest?.('[data-ps-goto]');
    if(go){const view=go.dataset.psGoto,openView=window.KPTUDeferredFeatures?.openView;if(openView)void openView(view);else window.KPTURouter?.go(view,{source:'delegated'});return}
    if(e.target.closest?.('[data-ps-back]'))leavePage();
    if(e.target.closest?.('[data-ps-logout]'))void window.KPTUTeamAuth?.logout?.();
  });
  view?.addEventListener('change',e=>{if(e.target.matches?.('#psName'))void saveName();else if(e.target.matches?.('#psAffil'))void saveAffil()});
  view?.addEventListener('keydown',e=>{if(e.key!=='Enter')return;if(e.target.matches?.('#psName')){e.preventDefault();void saveName()}else if(e.target.matches?.('#psAffil')){e.preventDefault();void saveAffil()}});
  window.KPTURouter?.on?.('profile',detail=>{show(subOrBot(detail?.sub));return load()});
  window.addEventListener('kptu:sub-changed',e=>{if(e.detail?.view!=='profile')return;if(!e.detail.sub)entered=false;show(e.detail.sub||'')});
}
// 이름 장을 떠나면(다른 화면으로 가도) 고치던 이름·소속을 저장한다. 묻지 않는다(바꾸면 바로 저장).
window.addEventListener('kptu:before-view-change',e=>{if(window.KPTURouter?.current==='profile'&&e.detail?.view!=='profile'&&page==='name')void saveNamePage()});
window.addEventListener('beforeunload',e=>{if($('#profileView')&&!$('#profileView').classList.contains('hidden')&&(nameSaving||(page==='name'&&namePageDirty()))){e.preventDefault();e.returnValue=''}});
// '계정' 장: [내 공간](허용된 사람만 — 서버가 정함, myspace-return.js) · 폰 위젯(폰 앱에서만) · 계정 삭제(따로 떨어진 묶음).
function renderAccountRows(allowed=window.__KPTU_MYSPACE_ALLOWED__){const box=$('#profileView [data-ps-account-rows]');if(!box||!sl)return;box.innerHTML=allowed?sl.groupHtml([sl.navRow({label:'내 공간',attrs:{id:'psMySpaceEntry','data-goto':'myspace'}})]):''}
window.addEventListener('kptu:myspace-access',event=>renderAccountRows(event.detail?.allowed));
// UI-업데이트기록입구: 업데이트 기록은 계정 메뉴 [업데이트 기록] 화면(release-notes-ui.js) 한 곳이다. 내 프로필에는 두지 않는다.
// APP-폰앱새로 ③: 폰 앱에서만 '계정' 장에 폰 위젯 줄(phone-widget-line.js). S73-132: 같은 장에 '폰 사진 찾는 말 만들기' 스위치(phone-photo-words-line.js). 웹 브라우저에서는 아무것도 붙지 않는다.
// REC-말로남기기: '말하고 바로 넣기' 스위치(받아쓰기가 되는 폰 앱·브라우저만, 서버 화면 기억 voice_auto).
function installVoiceLine(){import('./voice-auto-line.js').then(m=>m.mountVoiceAutoLine($('#profileView [data-ps-voice]'))).catch(()=>{})}
function installWidgetLine(){if(!/KPTUAndroid/i.test(navigator.userAgent||''))return;import('./phone-widget-line.js').then(m=>m.mountWidgetLine($('#profileView [data-ps-widget]'))).catch(()=>{});import('./phone-photo-words-line.js').then(m=>m.mountPhotoWordsLine($('#profileView [data-ps-phone-words]'))).catch(()=>{});import('./phone-face-probe-line.js').then(m=>m.mountFaceProbeLine($('#profileView [data-ps-phone-face]'))).catch(()=>{})}
// HOME-업무일지홈: 마지막 수집 시각·AI 사용량(+ 글자 읽기 끝남 줄)은 '사용 현황' 장(profile-status.js, MULTI-다른담당자맞춤 ⑥).
// 보일 줄이 하나도 없으면(운영자 기능이 없는 사람 — 서버 허용 표가 정함) 첫 화면에 '사용 현황' 줄이 없다.
let statusMount=null;
function installStatus(){import('./profile-status.js').then(m=>{statusMount=statusMount||m.mountProfileStatus($('#psStatusPanel'),{onSummary:summaryTo('status')})}).catch(()=>{if(!summaries.status.known)setSummary('status',{show:false})})}
window.addEventListener('kptu:view-changed',e=>{if(e.detail?.view==='profile')statusMount?.refresh()});
// S69 STORE-계정삭제: '계정' 장 끝 따로 떨어진 묶음의 [계정 삭제](account-delete.js가 줄·확인 창의 주인). 폰 앱·웹 모두.
function installAccountDelete(){import('./account-delete.js').then(m=>m.mountAccountDelete($('#profileView [data-ps-account-delete]'))).catch(()=>{})}
// ORGM1(2026-12-09 사용자 결정): 묶음 화면을 내려 옛 초대 링크(?view=profile&join=…)도 아무 일도 하지 않는다 — 주소에서 join만 지우고 내 프로필 그대로
// (지우는 규칙은 collab-groups-model.mjs dropInviteToken 한 곳, 조직 관리도 같은 것을 부른다). 일반 스크립트라 동적 import.
function dropInvite(){try{if(new URL(location.href).searchParams.has('join'))import('./collab-groups-model.mjs').then(m=>m.dropInviteToken()).catch(()=>{})}catch{}}
async function boot(){
  installView();takeBotBack();await slReady;renderRoot();renderAccountRows();installWidgetLine();installVoiceLine();installAccountDelete();
  show(subOrBot(window.KPTURouter?.current==='profile'?window.KPTURouter.sub:''));
  dropInvite();window.KPTURouter?.on?.('profile',dropInvite);
  if(!(await context()))return false;
  // 사용 현황은 로그인·작업공간을 안 뒤에 붙인다(그 전 첫 읽기는 운영자 기능을 '없음'으로 잘못 알아 장을 닫을 수 있다).
  installStatus();bind();window.KPTUProfileSettings={reload:load};const rows=loadFeeds();void load().catch(err=>console.error('profile settings load',err?.name||'Error'));await rows;return true;
}
window.addEventListener('kptu:session-changed',async()=>{user=null;workspaceId=null;saved={...EMPTY_SAVED};feeds=null;mine=null;Object.assign(summaries,freshSummaries());rootHtml='';$('#psRoot')?.replaceChildren();for(const [id] of FIELDS){const el=$(id);if(el)el.value=''}renderRoot();if(await context()){bind();await load()}});
window.__KPTU_PROFILE_SETTINGS_READY__=boot().catch(err=>{console.error('profile settings init',err);return false});
})();
