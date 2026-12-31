// UIU3 설정 화면(요청 3638 ① B, 2026-12-10 13:01 사용자 결정 — docs/design/ui-unify-3638.md, 결정 장부 E):
// 계정 메뉴의 '설정' 줄(PC 오른쪽 위 [계정 ▾]·폰 [메뉴] 창)을 누르면 내 프로필처럼 전체 화면 줄 목록(?view=settings). 이 모듈이 #settingsView의 유일한 그리기 주인이다.
// 요청 5505번(2026-12-31 사용자 결정): 설정 = 앱이 보이고 움직이고 이어지는 방식 —
// 화면 · 알림·잠금 · 폰·음성 · 연결 · 업무 · 도움 · 운영자. 나와 내 기록(이름·통화·블로그·백업·사용 현황·계정·로그아웃)은 내 프로필(profile-settings.js)에만 있다.
// 장 여닫기(?view=settings&pane=…)·첫 화면 그리기·요약은 내 프로필과 함께 쓰는 틀(settings-pages.mjs)이 맡고, 줄 모양은 공용 설정 줄 부품(settings-list.mjs) 하나.
// 창(화면 색·메뉴 수정·의견 보내기·앱 정보)은 topbar-actions.js의 KPTUAccountActions, 화면(잠금·가입자 현황·받은 의견)은 라우터가 연다.
// 운영자 줄은 서버 허용 표(dev_inbox)일 때만 목록에 있다(숨김이 아니라 빼기 — 읽기는 각 서버 함수가 운영자만 허용).
// 한 번에 그리기(AGENTS.md 4절): 기능 목록·운영자 판정을 받은 뒤 한 번 그린다(첫 그림 약속 __KPTU_SETTINGS_READY__ — view-loader.js screen()이 기다린다).
import {navRow,groupHtml,foldRow} from './settings-list.mjs';
import {createSettingsPages} from './settings-pages.mjs';
import {canReadReleaseNotes} from './release-notes-read.js';
import {shellOf} from './app-info-model.mjs';
import {iconText} from './app-icon-model.mjs';
import {mountAppIconPicker} from './app-icon-picker.js'; // 접힌 줄 안이라도 첫 그림에 함께 있게(늦게 끼어들지 않음)
import {voiceWay} from './voice-way.mjs';

const rt=window.KPTURuntime;
const $=sel=>document.querySelector(sel);

/** 줄 목록(그리는 곳 하나가 이 표만 본다). ops=true인 묶음은 운영자일 때만. page=장으로 들어가는 줄, goto=다른 화면, act=창·운영자 화면, icon=그 자리에서 펴는 앱 아이콘 줄. */
export const SETTINGS_GROUPS=Object.freeze([
  {title:'화면',rows:[
    {act:'theme',label:'화면 색',attrs:{'data-theme-open':true,'aria-haspopup':'dialog','aria-controls':'themeModal'}},
    {icon:true},
    {act:'menu-edit',label:'메뉴 수정',attrs:{'data-menu-edit-open':true,'aria-haspopup':'dialog','aria-controls':'menuEditModal'}},
    {page:'home'},
    {page:'edit'},
  ]},
  {title:'알림·잠금',rows:[{page:'push'},{goto:'lock',label:'잠금'}]},
  {title:'',rows:[{page:'phone'}]},
  {title:'연결',rows:[{page:'drive'},{page:'mcp'},{page:'tgbot'},{page:'tgsend'},{page:'tgroom'}]},
  {title:'업무',rows:[{page:'weekly'}]},
  {title:'도움',rows:[
    {act:'feedback',label:'의견 보내기',attrs:{'data-feedback-open':true,'aria-haspopup':'dialog'}},
    {act:'app-info',label:'앱 정보',attrs:{'data-app-info-open':true,'aria-haspopup':'dialog'},sum:'appVersion'},
  ]},
  {title:'운영자',ops:true,rows:[
    {act:'signups',label:'가입자 현황',attrs:{'data-signups-open':true}},
    {act:'inbox',label:'받은 의견',attrs:{'data-feedback-inbox':true},sum:'inboxCount'},
  ]},
]);
const PAGES=[
  ['home','홈 칸','<div id="psHomeOffPanel"></div>'],
  ['edit','글쓰기 손잡이','<div id="psEdGripsPanel"></div>'],
  ['push','알림 설정','<div id="psPushPanel"></div>'],
  ['phone','폰·음성','<div data-ps-widget></div><div data-ps-phone-words></div><div data-ps-phone-face></div><div data-ps-voice></div>'],
  ['drive','구글 드라이브','<div id="psDriveFoldersPanel"></div>'],
  ['mcp','AI 연결','<div id="psMcpReadPanel"></div><div id="psAiClientsPanel"></div>'],
  ['tgbot','텔레그램 봇 연결','<div id="psTgBotPanel"></div>'],
  ['tgsend','텔레그램 보내기','<div id="psTgSendPanel"></div>'],
  ['tgroom','텔레그램 방·이름','<div id="psTgRoomPanel"></div>'],
  ['weekly','주간 보고 폴더','<div id="psWeeklyFolderPanel"></div>'],
];
// 서버 답이 '없음'이면 줄이 없는 장(드라이브 연결 없음·AI 연결 행 없음·텔레그램 기능 없음·주간 보고 칸 없음)과, 답이 오기 전에 줄을 둘지 정하는 기능 키(서버가 같은 키로 막는다).
const HIDEABLE=['drive','mcp','tgsend','tgbot','tgroom','weekly'];
const ROW_FEATURE={tgsend:'tg_send',tgbot:'tg_bot',tgroom:'telegram',weekly:'weekly_report'};
const GO={signups:'signups',inbox:'feedback'};

let operator=null,inboxCount='';
const appVersion=()=>{const shell=shellOf(navigator.userAgent||'');return shell.kind==='web'?'':shell.version};
const sumOf=key=>key==='appVersion'?appVersion():key==='inboxCount'?inboxCount:'';
const sumAttrsOf=key=>key==='inboxCount'?{'data-feedback-count':true}:key==='appVersion'?{'data-app-info-ver':true}:undefined;
// '폰·음성' 장: 폰 앱이거나 받아쓰기가 되는 브라우저일 때만 줄이 있다(서버를 기다리지 않고 정해진다).
const phoneApp=()=>/KPTUAndroid/i.test(navigator.userAgent||'');
const phoneHere=()=>phoneApp()||!!voiceWay(window);

// BRAND-복둥닷컴 ②: '앱 아이콘'은 들어가는 장이 아니라 그 자리에서 펴는 줄이다. 안쪽 칸은 app-icon-picker.js가 그리고, 여기서는 줄 이름과 요약만 정한다.
const iconSum=()=>iconText(window.KPTUViewPrefs?.get('app_icon'));
const iconRow=()=>foldRow({label:'앱 아이콘',sum:iconSum(),sumAttrs:{'data-ps-icon-sum':''},body:'<div data-ps-icon-pick></div>',attrs:{'data-ps-icon':''}});
const actRow=r=>navRow({
  label:r.label,sum:sumOf(r.sum),sumAttrs:sumAttrsOf(r.sum),
  // 요청 4021(2026-12-10 사용자 '운영자 줄 회색 음영 없애기'): 운영자 줄은 [운영자] 묶음 제목이 구분한다 — 음영(.ds-ops-only)을 붙이지 않는다.
  attrs:{...r.attrs,'data-st-act':r.act},
});
const rowHtml=(r,nav)=>r.page?nav(r.page):r.icon?iconRow():r.goto?navRow({label:r.label,attrs:{'data-ps-goto':r.goto}}):actRow(r);
const groups=({nav})=>SETTINGS_GROUPS.filter(g=>!g.ops||operator).map(g=>groupHtml(g.rows.map(r=>rowHtml(r,nav)),{title:g.title})).join('');

const ui=createSettingsPages({view:'settings',label:'설정',rootAttrs:' data-st-root',pages:PAGES,
  summaryKeys:['home','edit','push',...HIDEABLE],hideable:HIDEABLE,rowFeature:ROW_FEATURE,here:{phone:phoneHere},groups,load,
  prepare:async()=>{operator=!!(await canReadReleaseNotes())},
  live:{slot:'[data-ps-icon]',inner:'[data-ps-icon-pick]',sum:'[data-ps-icon-sum]',text:iconSum,
    mount:(host,again)=>mountAppIconPicker(host,{onSummary:again})},
  onShow:(key,was)=>{if(key==='mcp'&&was!=='mcp')void loadAiClients()},
  // 화면을 연 뒤 생긴 '보낼 글 확인'도 장을 열 때 보이게(맨 위 알림 줄은 이 장에서 내려감).
  onOpen:key=>{if(key==='tgsend')import('./tg-confirm-data.js').then(m=>m.refreshWaiting(rt)).catch(()=>{})},
  onReset:()=>{operator=null;inboxCount=''},
  onClick:e=>{const button=e.target.closest?.('[data-st-act]');if(button&&!button.disabled)run(button)},
});
const {loadPart,mountOnce,withPart,summaryTo}=ui;

// 장마다 읽기를 나란히 한다. 휴대폰 알림으로 바로 연 '텔레그램 보내기' 장(10분 안에 확인)은 맨 먼저 읽는다.
function load(){
  const parts=[loadWeekly,loadPush,loadDriveFolders,loadMcpRead,loadTgBot,loadTgRoom,loadHomeOff,loadEdGrips];
  for(const part of ui.page==='tgsend'?[loadTgSend,...parts]:[...parts,loadTgSend])void part();
  void fillInboxCount();
}
// APP-폰알림 N4: '알림 설정' 장(이 폰 알림·종류별 켜고 끄기·조용한 시간·시험 알림·등록된 폰)은 phone-push-settings.js.
const loadPush=()=>loadPart('push','#psPushPanel',host=>import('./phone-push-settings.js').then(m=>m.mountPhonePushSettings(host,{rt,onSummary:summaryTo('push')})));
// S69-41: '구글 드라이브' 장(앱이 쓰는 드라이브 폴더 + 열기 ↗)은 drive-folders-panel.js. 드라이브 연결이 없거나 읽기가 실패하면 첫 화면 줄이 없다.
const loadDriveFolders=()=>loadPart('drive','#psDriveFoldersPanel',host=>import('./drive-folders-panel.js').then(m=>m.mountDriveFolders(host,{rt,account:()=>ui.user?.email||'',onSummary:summaryTo('drive')})));
// MCP-Claude읽기 M-5: 'AI 연결' 장의 Claude 칸은 mcp-read-settings.js. 설정 행이나 다른 AI 연결 줄이 있는 작업공간에서만 첫 화면 줄이 있다(둘 다 SQL로만 생긴다, 설계 7.6). 줄의 켜짐·꺼짐은 이 칸이 모든 연결을 모아 알린다.
const loadMcpRead=()=>loadPart('mcp','#psMcpReadPanel',host=>import('./mcp-read-settings.js').then(m=>m.mountMcpReadSettings(host,{rt,onSummary:summaryTo('mcp'),onRevokedAll:()=>withPart('aiclients',part=>part.refresh())})));
// MCP-다른AI(요청 5427번, 설계 docs/design/mcp-other-ai.md 4절): 같은 장 아래쪽의 다른 AI 연결(ChatGPT·Gemini 등) 묶음은 ai-clients-settings.js. 장을 열 때만 읽는다
// (첫 화면 줄은 위 칸이 알리고, 여기서 켜고 끈 것은 그 칸에 넘긴다). 연결 표에 다른 AI 줄이 없으면 그 자리는 비어 있다(줄은 SQL로만 생긴다).
const loadAiClients=()=>mountOnce('aiclients','#psAiClientsPanel',host=>import('./ai-clients-settings.js').then(m=>m.mountAiClientsSettings(host,{rt,onClients:list=>withPart('mcp',part=>part.setOthers(list))}))).then(part=>part?.load()).catch(e=>{console.error('settings aiclients',e?.name||'Error')});
// TGSEND PR4(요청 4380): '텔레그램 보내기' 장은 tg-send-settings.js. 서버 화면 확인이 참인 작업공간에서만 첫 화면 줄이 있다.
const loadTgSend=()=>loadPart('tgsend','#psTgSendPanel',host=>import('./tg-send-settings.js').then(m=>m.mountTgSendSettings(host,{rt,onSummary:summaryTo('tgsend')})));
// TGBOT PR4: '텔레그램 봇 연결' 장은 tg-bot-settings.js. 동의하고 돌아온 주소의 tgbot 값(linked·failed·denied)은 한 번만 읽고 주소에서 지운다.
// 돌아온 주소(?view=profile&tgbot=…)를 이 장으로 잇는 것은 라우터(app-router.js legacyAddress)다.
function takeBotBack(){
  try{
    const u=new URL(location.href),v=u.searchParams.get('tgbot');
    if(v===null)return null;
    u.searchParams.delete('tgbot');history.replaceState(history.state,'',u.pathname+u.search+u.hash);
    return /^(linked|failed|denied)$/.test(v)?v:null;
  }catch{return null}
}
const loadTgBot=()=>{const back=takeBotBack();return loadPart('tgbot','#psTgBotPanel',host=>import('./tg-bot-settings.js').then(m=>m.mountTgBotSettings(host,{rt,onSummary:summaryTo('tgbot')})),part=>part.load({back}))};
// 요청 5420(2026-12-31 사용자 결정): '텔레그램 방·이름' 장(뉴스방·AI 방 정하기, 보낸 사람 이름)은 tg-room-settings.js. 운영자 기능 telegram이 있는 작업공간에만 줄이 있다.
const loadTgRoom=()=>loadPart('tgroom','#psTgRoomPanel',host=>import('./tg-room-settings.js').then(m=>m.mountTgRoomSettings(host,{rt,onSummary:summaryTo('tgroom')})));
// 요청 3838 LB5: '주간 보고 폴더' 장(weekly-folder-settings.js — LB4와 같은 서버 칸 weekly_folder). 못 불러오면 줄 없이 첫 화면을 그린다.
// OPS-생활주간운영자만(요청 4882번): 주간 보고는 운영자 기능 키 weekly_report가 있는 작업공간만 — 키가 없다는 답이면 이 장을 붙이지 않고 줄도 없다
// (목록에서 빼기, 서버 칸은 그대로). 답을 못 읽었으면(null) 지금처럼 붙인다(메뉴와 같은 규칙).
const weeklyAllowed=()=>Promise.all([import('./my-features.js'),import('./menu-model.mjs')]).then(([f,m])=>f.myFeaturesOrNull(rt).then(got=>!Array.isArray(got)||got.includes(m.WEEKLY_FEATURE))).catch(()=>true);
const loadWeekly=async()=>{
  if(!(await weeklyAllowed())){ui.setSummary('weekly',{show:false});return}
  return loadPart('weekly','#psWeeklyFolderPanel',host=>import('./weekly-folder-settings.js').then(m=>m.mountWeeklyFolderSettings(host,{rt,onSummary:summaryTo('weekly')})));
};
// S67-52 HOME-칸끄기: '홈 칸' 장(끌 수 있는 칸마다 스위치 — 서버 화면 기억 view_prefs.home_off에 바로 저장)은 home-off.js.
const loadHomeOff=()=>loadPart('home','#psHomeOffPanel',host=>import('./home-off.js').then(m=>m.mountHomeOffSettings(host,{onSummary:summaryTo('home')})));
// EDGRIP2(요청 4326): '글쓰기 손잡이' 장(폰 노트 편집기 줄 손잡이 왼쪽·오른쪽 켜고 끄기 — 서버 화면 기억 view_prefs.ed_grips_off에 바로 저장)은 ed-grips.js.
const loadEdGrips=()=>loadPart('edit','#psEdGripsPanel',host=>import('./ed-grips.js').then(m=>m.mountEdGripsSettings(host,{onSummary:summaryTo('edit')})));
// '폰·음성' 장: 폰 앱에서만 폰 위젯·폰 사진 찾는 말·얼굴 묶기 시험 줄, 받아쓰기가 되는 폰 앱·브라우저에서 '말하고 바로 넣기' 스위치(서버 화면 기억 voice_auto).
function installPhoneLines(){
  const at=name=>$(`#settingsView [data-ps-${name}]`);
  import('./voice-auto-line.js').then(m=>m.mountVoiceAutoLine(at('voice'))).catch(()=>{});
  if(!phoneApp())return;
  import('./phone-widget-line.js').then(m=>m.mountWidgetLine(at('widget'))).catch(()=>{});
  import('./phone-photo-words-line.js').then(m=>m.mountPhotoWordsLine(at('phone-words'))).catch(()=>{});
  import('./phone-face-probe-line.js').then(m=>m.mountFaceProbeLine(at('phone-face'))).catch(()=>{});
}

// 운영자 '받은 의견' 옆 처리 전 숫자(서버 app_feedback_open_count — 운영자 아니면 거절). 0이면 비움. 그 칸만 바뀐다(줄 구성은 그대로).
async function fillInboxCount(){
  if(!(await canReadReleaseNotes()))return;
  let n=null;try{n=await rt.api('/rest/v1/rpc/app_feedback_open_count',{method:'POST',body:{},singleFlight:false})}catch{n=null}
  inboxCount=Number(n)>0?String(n):'';
  ui.renderRoot();
}
function run(button){
  const act=button.dataset.stAct;
  if(GO[act]){window.KPTURouter?.go(GO[act],{source:'delegated'});return}
  const actions=window.KPTUAccountActions;
  if(act==='theme')actions?.openTheme(button);
  else if(act==='menu-edit')actions?.openMenuEdit(button);
  else if(act==='feedback')actions?.openFeedback(button);
  else if(act==='app-info')actions?.openAppInfo(button);
}
window.addEventListener('kptu:feedback-changed',()=>{void fillInboxCount()});
const started=ui.start();
installPhoneLines();
window.__KPTU_SETTINGS_READY__=started.then(ok=>ok?ui.firstDraw:false).catch(error=>{console.error('settings view',error?.name||'Error');return false});
