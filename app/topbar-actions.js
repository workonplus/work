import {holdToast as kptuHoldToast,notify as kptuNotify} from './small-notice.js'; // UI-작은알림자리: #toast도 위쪽·2초·올려 두면 멈춤(시계 하나)
import {viewPrefs,THEMES,DEFAULT_THEME} from './view-prefs.js';
import {mountPickToneSettings} from './pick-tone.js'; // THEME-흙빛·탭색: 화면 색 창 아래 '버튼·탭 색' 칸(같은 저장 문 view_prefs.pick_tone)
import {repaintMobileTabs} from './mobile-tab-selection.mjs';
import {pcSplit,itemOf,isDefaultLayout,pcMoveFor,hideItem,BAR_MAX,navRowsOf,navRowKey,viewOf,iconOfView,groupViews,menuOfView,dayHome,ITEMS} from './menu-model.mjs';
import {APP_NAME,word} from './brand/brand.mjs';
import {mountReorder,dropIndex} from './reorder-drag.js'; // MENU-왼쪽메뉴바로끌기: 메뉴 편집 창과 같은 끌기 부품
import {openRowMenu,appMenuPoint} from './row-menu.js'; // 왼쪽 메뉴 우클릭: 공용 줄 메뉴(UI-PC우클릭과 같은 모양)
import {currentFeatures} from './menu-layout.js';
import './mind-remind.js'; // MIND-TAB: 다시 볼 때 앱 안 알림(켠 사람만. 전체 기능 작업공간이 아니면 아무것도 읽지 않는다)
import {isStandalone} from './pwa-install.mjs'; // 요청 4140: 설치한 창(standalone) 안에서는 '앱 내려받기' 줄이 없다
import {showDownloadEntry} from './guide-content.mjs';
import './keyboard-keys.js'; // UI-PC손맛묶음 ②: 전체 검색 단축키·본문으로 가기·목록 ↑↓·Enter
import {isWide,placeAnchored,followAnchor,clearAnchored} from './anchored-popup.js';
import {readTitle,readTitleNode} from './read-title.js'; // RTB2: [읽기] 화면 머리 제목('읽을 거리 ▾' 고르기 단추 · 저장한 글·밑줄·메모)
// UPDATE-기록숨김(2026-11-28 사용자 결정): 운영자 '업데이트 기록' 줄은 계정 메뉴에 두지 않는다(업데이트 소식만). 줄 만들기·누르기 길은 그대로 두고 이 값 하나로 끈다.
// 다시 켤 때: true로 바꾸고 app-router.js·view-loader.js VIEW_ALIAS의 updates:'home'을 지운다.
const UPDATES_LOG_ENTRY=false;
// MENU-폰막대②(2026-12-11 사용자 "업데이트 소식을 / 업데이트 / 네 글자로"): 이용자 새 판 소식 화면(?view=whatsnew)의 이름 한 곳 — 계정 메뉴 줄·폰 머리 이름·위치 줄이 같이 쓴다.
// 옛 기록 종류 '업데이트'(이제 잊지 말기)와는 다른 뜻이라 낱말 검사(tests/ui-words.mjs)에서 이 줄만 뺀다.
const NEWS_NAME='업데이트'; // ui-words-ok — 새 판 소식 화면 이름(기록 종류 아님)
(()=>{
'use strict';
if(window.__KPTU_TOPBAR_ACTIONS__)return;
window.__KPTU_TOPBAR_ACTIONS__=true;
// MENU-폰막대②(요청 4123번, 2026-12-11 사용자 "로그아웃은 둘 다에서 프로필 안으로" + PC 가안): 계정 메뉴에는 로그아웃이 없다 — 내 프로필 화면 맨 아래 한 곳
// (profile-settings.js). index.html의 계정 메뉴 자리 표시(data-account-slot: 위쪽 top · 사이드바 sidebar)를 이 모듈이 [계정 ▾]로 바꾼다.
const accountSlots=[...document.querySelectorAll('[data-account-slot]')];
if(!accountSlots.length)return;
// The shell owns each account menu; feature modules only fill its slots.
const accounts=accountSlots.map(slot=>{
  const sidebar=slot.dataset.accountSlot==='sidebar',id=sidebar?'sidebarAccountPanel':'topAccountPanel';
  const host=document.createElement('div');host.className='account-menu hidden';
  const trigger=document.createElement('button');trigger.type='button';trigger.className='account-trigger';trigger.dataset.accountOpen='';
  trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls',id);
  trigger.innerHTML='계정 <span aria-hidden="true">▾</span>';
  const panel=document.createElement('div');panel.id=id;panel.className='account-panel';panel.setAttribute('role','group');panel.setAttribute('aria-label','계정');panel.hidden=true;
  let nativePopover=typeof panel.showPopover==='function'&&typeof panel.hidePopover==='function'&&'popover' in panel;
  if(nativePopover)panel.setAttribute('popover','manual');
  const profile=document.createElement('button');profile.type='button';profile.className='account-action';profile.dataset.profileOpen='';profile.textContent='내 프로필';
  // NAV-프로필안수집(2026-11-29 19:59 사용자 "통화 텔레그램 소식은 아예 내 프로필을 누르면 나오게 하라는 말"): [통화]·[텔레그램 소식]은 계정 메뉴(폰 [메뉴] 창 칩 줄·PC 계정 메뉴) 줄이 아니다.
  // 내 프로필 화면 안 묶음 '소식'의 줄로만 있다(profile-settings.js, menu-model.mjs PROFILE_VIEWS).
  // UI-업데이트기록입구: [내 프로필] 바로 아래 [업데이트 기록] 줄, 오른쪽에 지금 판 이름을 작게(메뉴를 처음 열 때 기록 파일에서 채움).
  const updates=document.createElement('button');updates.type='button';updates.className='account-action account-updates';updates.dataset.updatesOpen='';
  updates.innerHTML='<span class="account-action-name">업데이트 기록</span>'; // 사용자 11/23: 이름 옆 '현재 판' 글자는 빼고 이름만
  // UPDATE-운영자전용기록업데이트소식 PR1: 개발 기록은 운영자만 — 서버 허용 표(app_my_features)에 운영자 개발 키가 있을 때만 줄을 그린다.
  // 읽기 자체는 서버 함수가 운영자만 허용한다(화면에서 줄을 그리는 것은 편의일 뿐 막는 장치가 아님).
  updates.hidden=true;
  // UIU3(요청 3638 ① B, 2026-12-10 사용자 결정): 업데이트 소식·앱 정보·의견 보내기·메뉴 수정·화면 색과 운영자 줄(가입자 현황·받은 의견)은 계정 메뉴에서 빼
  // 설정 화면(?view=settings, settings-view.js) 한 곳으로 옮겼다(두 곳에 두지 않음). 여는 길은 아래 KPTUAccountActions 하나를 설정 화면이 부른다.
  // 요청 4140: '앱 내려받기' 한 줄(브라우저일 때만). 폰 앱·설치한 창 안에서는 줄이 없다(앱이 스스로 업데이트한다).
  const appDl=appDownloadRow();
  // 요청 4315(2026-12-13 사용자 결정): [잠금](?view=lock)은 계정 메뉴 줄이 아니다. 내 프로필 화면 '앱' 묶음의 줄이다(profile-settings.js).
  // MENU-폰막대②(2026-12-11 사용자 가안): '설정' 줄(PC 오른쪽 위 [⚙ 설정] 단추를 없애고 계정 메뉴로) · '업데이트' 줄(설정 화면 '도움'의 '업데이트 소식'을 옮김, 이름 네 글자).
  // 폰 [메뉴] 창·PC 계정 메뉴가 같은 부품·같은 순서다(두 곳에 따로 만들지 않음).
  const settingsRow=document.createElement('button');settingsRow.type='button';settingsRow.className='account-action';settingsRow.dataset.settingsOpen='';settingsRow.textContent='설정';
  const newsRow=document.createElement('button');newsRow.type='button';newsRow.className='account-action';newsRow.dataset.whatsnewOpen='';newsRow.textContent=NEWS_NAME;
  const row={profile,settingsRow,newsRow,appDl};
  slot.replaceWith(host);host.append(trigger);panel.append(...settingsRows(row),...opsRows({updates}));document.body.append(panel);
  return {host,trigger,panel,updates,nativePopover,...row};
});
// S68-36 메뉴 창 정리(11/23 사용자 확정) → UIU3(요청 3638 ① B) → MENU-폰막대②(2026-12-11 사용자 가안): 계정 줄은 내 프로필 · 설정 · 업데이트 ·
// (앱 내려받기 — 브라우저일 때만, 요청 4140), 다음에 운영자 줄(업데이트 기록 — 꺼 둠). 폰 [메뉴] 창·PC 계정 메뉴 모두 같은 순서, 로그아웃 없음.
function settingsRows(a){return [a.profile,a.settingsRow,a.newsRow,a.appDl].filter(Boolean)}
// 운영자 줄 묶음(보이는 조건은 위 서버 기능 확인 그대로). 요청 4021: 음영 표시는 붙이지 않는다(다른 줄과 같은 모양).
function opsRows(a){return [UPDATES_LOG_ENTRY?a.updates:null].filter(Boolean)}
// 요청 4140(2026-12-11 사용자 결정): 계정 메뉴의 '앱 내려받기' 줄 하나(폰 [메뉴] 창·PC 계정 메뉴 같은 부품). 브라우저로 들어왔을 때만 있고,
// 이미 설치한 앱(폰 앱·설치한 창) 안에서는 없다(guide-content.mjs showDownloadEntry). 누르면 지금 기기 한 줄 안내 창(app-download-guide.js) —
// 안드로이드 APK 단추·PC 앱 설치 단추·아이폰·맥 한 줄이 모두 그 창 안에 있다(옛 [PC에 앱 설치] 줄·PC 보조 프로그램 줄은 이 창으로 합침).
function appDownloadRow(){
  if(!showDownloadEntry({ua:navigator.userAgent||'',standalone:isStandalone()}))return null;
  const row=document.createElement('button');row.type='button';row.className='account-action';row.dataset.appDownload='';row.setAttribute('aria-haspopup','dialog');
  row.innerHTML='<span class="account-action-name">앱 다운로드</span>';
  row.addEventListener('click',()=>{
    const trigger=menuQuery.matches?menuButton():(row.closest('.account-panel')&&accounts.find(a=>a.panel.contains(row))?.trigger)||row;
    closeAccount(()=>{void guideStyles().then(()=>import('./app-download-guide.js')).then(m=>m.openAppGuide(trigger)).catch(()=>kptuNotify('앱 다운로드 안내를 열지 못했어요',{record:false,ms:4000}))});
  });
  return row;
}
const GUIDE_CSS=['./small-form-modal.css','./app-download-guide.css'];
function guideStyles(){return Promise.all(GUIDE_CSS.map(path=>new Promise(resolve=>{
  const href=new URL(path,location.href).href;
  if([...document.querySelectorAll('link[rel="stylesheet"]')].some(link=>link.href===href)){resolve();return}
  const link=document.createElement('link');link.rel='stylesheet';link.href=path;link.dataset.kptuViewStyle='1';
  link.onload=link.onerror=()=>resolve();document.head.append(link);
})))}
let activeAccount=null;
const mobileQuery=window.matchMedia('(max-width:760px)');
const mobileMenu=document.querySelector('#mobileMenu');
const mobilePanel=mobileMenu?.querySelector('.mobile-menu-panel'),mobileGroup=document.querySelector('#mobileAccountGroup');
const mobileAccount=accounts[0];
// Phone: the [메뉴] tab at the end of the bottom tabs opens the menu sheet.
const mobileTab=document.querySelector('#mobileMenuTab');
const menuButton=()=>mobileTab;
let mobileOpen=false,mobileClosing=false,mobileOpener=null;
// S68-36 메뉴 창 정리(사용자 11/23 확정, S48-6b 순서를 바꿈): 위에서부터 손잡이 → 설정 링크 묶음 → 운영 줄(+ 로그아웃) → 선 → 전체 검색 → 메뉴 칸.
// 메뉴 칸이 맨 아래(하단바 바로 위, 엄지 닿는 곳). 판 높이는 내용만큼이고, 화면보다 길면 아래 끝에 맞춰 열려 메뉴 칸이 먼저 보인다(판 안 스크롤).
const sheetToBottom=()=>{if(mobilePanel)mobilePanel.scrollTop=mobilePanel.scrollHeight};

// One close control: the × in the sheet head, drawn as the sheet's grip on a phone.
const closeControl=()=>mobilePanel?.querySelector('[data-mobile-menu-close]')||mobilePanel;
// UI-폴드PC틀: the phone (≤760px) has the bottom tabs and the [메뉴] sheet; every wider screen (761px~) has the PC frame —
// left menu + top line. The old 761~1023px row menu with ☰ is gone (code removed, not hidden).
const menuQuery=mobileQuery;
const appNav=document.querySelector('#appView>.app-nav');
// BASKET-정리함한화면: the order is the sidebar's: 홈 / 정리함 / 일정(달력·할 일·업무일지·일기) / 노트 / 프로젝트 …
// MENU-HOME-편집: 순서는 menu-model.mjs(사용자가 정한 메뉴 순서). 버튼은 처음 모양(index.html)의 것을 그대로 쓰고 자리만 바꾼다.
const ALL_KEYS=ITEMS.map(item=>item.id); // S71-61: HWP 편집은 메뉴가 아니다(노트 안). NAV-파일·읽기합침: 하위 줄 칸([파일]·[읽기])은 data-menu-id로 찾는다
const keyButton=key=>appNav?.querySelector(key==='note'?'.nav-btn[data-basket-kind-nav="note"]':`.nav-btn[data-menu-id="${key}"]`)||appNav?.querySelector(`.nav-btn[data-view="${key}"]`);
const buttonByKey=new Map(ALL_KEYS.map(key=>[key,keyButton(key)]).filter(([,button])=>button));
// UI-폴드PC틀: each left-menu row carries the same line picture as the phone tabs (menu-model.mjs icon). At 761~1023px the menu is a
// narrow column (72px) of pictures with the small name under each (UI-폴드메뉴이름, desktop-tight-nav.css); the top line's menu button
// spreads it out with names in one row over the page for one choice (#appView.nav-open, this tab's memory only). From 1024px the
// pictures are not shown (PC as before). The [일정] sub rows (할 일·일기) stay one tap away there too, small under the [일정] row.
const NS='http://www.w3.org/2000/svg';
const iconRows=[...buttonByKey].map(([key,button])=>[button,itemOf(key)?.icon]);
const subIcon=button=>iconOfView(button.dataset.view||button.dataset.goto);
appNav?.querySelectorAll('.nav-sub-btn[data-view]').forEach(button=>iconRows.push([button,subIcon(button)]));
appNav?.querySelectorAll('[data-nav-sub] .nav-sub-btn[data-goto]').forEach(button=>iconRows.push([button,subIcon(button)]));
appNav?.querySelectorAll('[data-nav-sub] .nav-sub-btn[data-read-bar-item]').forEach(button=>iconRows.push([button,navRowsOf(button.closest('[data-nav-sub]').dataset.navSub).find(r=>r.id===button.dataset.readBarItem)?.icon]));
const decorate=([button,d])=>{
  if(!d||button.querySelector('.nav-ico'))return;
  const svg=document.createElementNS(NS,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','nav-ico');
  const path=document.createElementNS(NS,'path');path.setAttribute('d',d);svg.append(path);
  const label=document.createElement('span');label.className='nav-label';
  [...button.childNodes].forEach(node=>label.append(node));
  button.append(svg,label);button.title=label.textContent.replace(/\s*›\s*$/,'').trim();
};
iconRows.forEach(decorate);
// NAV-파일·읽기합침: [파일]·[읽기] 아래 하위 줄은 메뉴 뜻(menu-model.mjs navRowsOf·viewOf) 그대로 — 서버 기능 목록에 없는 운영자 줄(읽을 거리·아스날)은 목록에서 빼고,
// 칸을 누르면 여는 화면(보이는 첫 하위 화면)을 칸 머리에 둔다. 머리와 같은 화면인 줄은 [일정]의 [달력]처럼 data-goto(같은 화면 두 번째 칸이 아님).
// 처음 모양(index.html)과 같으면 다시 그리지 않는다. 기능 목록은 첫 그리기 전에 받아 둔 답이라(menu-layout.js) 화면이 처음 보일 때 이미 최종 모양이다.
// NAV-조직사업하위줄: [조직·사업] 아래 하위 줄(조직 관리·사업 관리·주간 보고)도 같은 길. 이름은 고친 이름 칸을 거친 글자(word(이름, wordSlot) — 큰 탭과 같은 이름)라
// index.html에는 빈 상자만 두고(빌드 얼굴 단어가 그 글자를 다른 자리 이름으로 바꾸지 않게) 여기서 처음 그린다. 같은지는 화면 이름 + 보이는 이름으로 본다.
// 메뉴 순서 답(layout)이 아직 없으면 기능 목록을 모르는 것(null = 빼지 않음)으로 같은 목록을 그린다.
// MENU125b: [노트] 칸 줄의 보기 이름(tab) → 노트 화면 주소의 보기(nv). 밑줄·메모 줄은 밑줄 쪽으로 열린다.
const NV_OF_TAB={marks:'highlight'};
const subLabel=s=>s.wordSlot?word(s.label,s.wordSlot):s.label;
function paintNavSubs(layout){
  if(!appNav)return;
  const known=layout?currentFeatures():null;
  for(const item of ITEMS.filter(x=>x.sub)){
    const head=appNav.querySelector(`.nav-btn[data-menu-id="${item.id}"]`),box=appNav.querySelector(`[data-nav-sub="${item.id}"]`);
    if(!head||!box)continue;
    const entry=layout?.views?.[item.id]||viewOf(item.id,null),group=groupViews(item.id,dayHome(known,layout?.hidden)).join(' ');
    if(item.group&&head.dataset.navGroup!==group)head.dataset.navGroup=group; // LIFE-일기: 일기에서 켜지는 칸(생활 또는 일정)
    // RLN1(2026-12-10 사용자 결정, 요청 4014): 줄 목록은 메뉴 표 navRowsOf 한 곳([읽기]는 아래 막대와 같은 [읽을 거리·저장한 글·밑줄·메모]).
    const rows=navRowsOf(item.id,known,layout?.hidden);
    const keyOf=r=>navRowKey(r,entry,subLabel(r));
    const want=rows.map(keyOf).join(),have=[...box.querySelectorAll('.nav-sub-btn')].map(b=>b.dataset.navKey||'').join();
    if(entry&&head.dataset.view!==entry){head.dataset.view=entry;head.setAttribute('href',`./?view=${entry}`)} // MENU125: [노트]는 화면 이름(view)이 없는 칸(노트 화면) — 머리 주소는 그대로 둔다
    head.toggleAttribute('data-nav-head-page',!rows.some(r=>r.views.includes(entry||(head.dataset.basketKindNav?'basket':''))));/* MENU125b: [노트] 칸 머리가 여는 화면은 노트 화면(basket)이고 그 줄이 하위 줄에 있다 — 머리에 또 표시하지 않는다(지금 보는 줄 하나) */ // 하위 줄에 머리와 같은 화면 줄이 없으면 머리가 그 화면의 표시(ui-standard.css)
    if(want!==have)box.replaceChildren(...rows.map(r=>{
      const a=document.createElement('a');a.className='nav-sub-btn';a.href=r.view==='basket'?`./?view=basket&pane=note${r.tab?`&nv=${NV_OF_TAB[r.tab]||r.tab}`:''}`:`./?view=${r.view}${r.tab?`&tab=${r.tab}`:''}`;a.textContent=subLabel(r);a.dataset.navKey=keyOf(r);
      // 보이는 줄 목록이 화면 목록과 다른 칸(rows — [읽기]): 누르기는 아래 막대와 같은 길(read-bar.js data-read-bar-item), 고른 표시는 라우터가 맡는 화면·보기로(data-nav-views·data-nav-tab).
      if(item.rows){a.dataset.readBarItem=r.id;a.dataset.navViews=r.views.join(' ');if(r.tab)a.dataset.navTab=r.tab;if(r.view===(entry||(head.dataset.basketKindNav?'basket':''))&&!r.tab)a.dataset.navEntry=r.view;}
      else if(r.view===entry)a.dataset.goto=r.view;else a.dataset.view=r.view;
      // 운영자 전용 바탕(.ds-ops-only)은 하위 줄에 붙이지 않는다 — 한 묶음 안 줄은 고른 줄만 다르다(RLN1, docs/design-decisions.md UI-운영자줄배경색).
      decorate([a,r.icon]);return a;
    }));
  }
  window.KPTURouter?.syncNavigation?.();
}
paintNavSubs(window.KPTUMenuLayout?.current?.());
// PC 왼쪽 메뉴: 하단바 칸 메뉴가 위, 나머지가 그 아래 같은 순서. 정리함·일정은 아래 작은 메뉴(.nav-sub)와 한 덩어리로 옮긴다.
// 메뉴 편집의 '아래 붙는 메뉴' 칸(통화·텔레그램 소식·아스날이 처음 자리)은 빈 공간 아래에 붙는다(MENU-세칸).
let sidebarMoved=false;
function placeSidebar(){
  if(!appNav)return;
  const layout=window.KPTUMenuLayout?.current?.();
  // 한 번도 바꾸지 않았으면 index.html의 처음 모양을 그대로 둔다(다시 끼우지 않음).
  // MULTI-처음쓰는사람 ④: 운영자 기능이 없어 뺀 메뉴(layout.off)가 있으면 기본 순서라도 다시 끼우고 그 메뉴는 뺀다.
  const off=new Set(layout?.off||[]);
  if(!sidebarMoved&&(!layout||(isDefaultLayout(layout)&&!off.size)))return;
  sidebarMoved=true;
  const split=pcSplit(layout),main=split.main.filter(id=>!off.has(id)),tail=split.tail.filter(id=>!off.has(id)),hidden=[...layout.hidden,...off];
  const spacer=appNav.querySelector('.sidebar-spacer'),links=appNav.querySelector('.nav-quick-links');
  const unit=id=>{
    const head=buttonByKey.get(id);if(!head)return [];
    const out=[head];
    const sub=head.nextElementSibling;if(sub?.classList.contains('nav-sub'))out.push(sub);
    return out;
  };
  const place=(ids,before)=>ids.map(unit).forEach(nodes=>nodes.forEach(node=>appNav.insertBefore(node,before)));
  place(main,spacer);place(tail,links);
  // MENU-숨김: 숨긴 메뉴는 왼쪽 메뉴에서 뺀다(접힌 줄도 없음, 2026-11-04). 메뉴 편집에서 꺼내면 위 자리에 다시 끼운다.
  hidden.forEach(id=>unit(id).forEach(node=>node.remove()));
  // MENU-세칸: 맨 아래 묶음은 저장된 아래 칸(tail) 그대로라 어느 메뉴든 들어올 수 있다. 비면 묶음(위쪽 선)도 없다.
  buttonByKey.forEach((button,id)=>{
    button.classList.toggle('nav-feed',tail.includes(id));
    button.classList.toggle('nav-feed-first',tail[0]===id);
  });
}
// 메뉴 순서가 바뀌면(menu-layout.js) PC 왼쪽 메뉴 자리를 새로 맞춘다.
window.addEventListener('kptu:menu-layout-applied',()=>{placeSidebar();paintNavSubs(window.KPTUMenuLayout?.current?.());paintNavGroups();paintWhere()});

function closeMobile(then,fromBack=false){
  if(!mobileOpen){then?.();return}
  mobileOpen=false;mobileClosing=true;resetDrag();mobileMenu.hidden=true;mobileTab?.setAttribute('aria-expanded','false');repaintMobileTabs();
  window.KPTUA11y?.dialog.deactivate(mobilePanel,{restoreFocus:false});
  const opener=mobileOpener?.getClientRects().length?mobileOpener:menuButton();mobileOpener=null;
  const finish=()=>queueMicrotask(()=>{mobileClosing=false;if(opener.getClientRects().length)opener.focus({preventScroll:true});then?.()});
  if(!fromBack&&history.state?.kptuMobileMenu){window.addEventListener('popstate',finish,{once:true});history.back()}else finish();
}
window.KPTUMobileMenu={isOpen:()=>mobileOpen,close:closeMobile};
// S70-15: 자기 기록 칸을 쌓는 메뉴 창(폰 [메뉴] 창·계정 메뉴)이 열려 있는지. 라우터가 늦게 받은 화면으로 바꾸기 전에 묻는다(app-router.js).
window.KPTUMenuPanel={isOpen:()=>mobileOpen||!!activeAccount};
function syncMobile(){
  if(!mobileGroup||!mobileAccount)return;
  if(!menuQuery.matches&&mobileOpen)closeMobile();
  const phone=menuQuery.matches,settings=mobileGroup.querySelector('[data-menu-settings]')||mobileGroup,ops=mobileGroup.querySelector('[data-menu-ops]')||mobileGroup;
  const home=phone?settings:mobileAccount.panel;
  if(mobileAccount.profile.parentElement!==home){
    if(activeAccount)closeAccount();
    // 폰: 설정 링크 묶음 / 운영 줄. PC: 계정 메뉴 한 목록에 같은 순서. 로그아웃은 어디에도 없다 — 내 프로필 화면 맨 아래 한 곳(MENU-폰막대②).
    if(phone){settings.append(...settingsRows(mobileAccount));ops.append(...opsRows(mobileAccount))}
    else mobileAccount.panel.append(...settingsRows(mobileAccount),...opsRows(mobileAccount));
  }
  syncKeyboard();
}
// UI-업데이트기록입구 → UPDATE-운영자전용기록업데이트소식 PR1: 계정 메뉴(폰은 메뉴 판)를 처음 열 때 운영자인지 서버에 한 번 묻고,
// 운영자면 [업데이트 기록] 줄을 보이고 판 이름을 서버 기록(app_release_notes_read)에서 채운다. 못 읽으면 다음 열 때 다시.
let versionFilled=false;
function fillVersion(){
  if(versionFilled)return;versionFilled=true;
  import('./release-notes-read.js').then(async m=>{
    if(!await m.canReadReleaseNotes()){versionFilled=false;return}
    accounts.forEach(account=>{account.updates.hidden=!UPDATES_LOG_ENTRY});
  }).catch(()=>{versionFilled=false});
}
window.addEventListener('kptu:session-changed',()=>{versionFilled=false;accounts.forEach(account=>{account.updates.hidden=true})});
// UIU3: 운영자 '받은 의견' 숫자는 그 줄과 함께 설정 화면(settings-view.js)으로 옮겼다.
// 메뉴를 처음 열 때 줄이 늦게 생기지 않게, 작업공간이 준비되면 한 번 미리 묻는다(답은 my-features.js가 이 탭에 한 번만 기억).
if(window.__KPTU_TEAM_READY_STATE__==='workspace')fillVersion();else window.addEventListener('kptu:team-ready',e=>{if(e.detail?.state==='workspace')fillVersion()});
function openMobile(trigger){
  if(mobileClosing)return;
  if(mobileOpen){closeMobile();return}
  if(!menuQuery.matches||window.__KPTU_TEAM_READY_STATE__!=='workspace')return;
  fillVersion();
  mobileOpen=true;mobileOpener=trigger;dragEndedAt=0;mobileMenu.hidden=false;trigger.setAttribute('aria-expanded','true');repaintMobileTabs();
  history.pushState({...history.state,kptuMobileMenu:true},'',location.href);sheetToBottom();
  window.KPTUA11y?.dialog.activate(mobilePanel,{trigger,initialFocus:closeControl(),onRequestClose:closeMobile});sheetToBottom();
}
mobileTab?.addEventListener('click',()=>openMobile(mobileTab));
// FIX-main시험(main 시험 깨짐 이슈 3332): 누르기 차례 번호. 누르기·키 입력마다 하나씩 오른다(잡는 단계라 다른 처리보다 먼저). [메뉴] 창 줄 누르기는 창을
// 닫는 뒤로가기가 끝난 뒤에, [노트]는 모듈을 불러온 뒤에야 화면을 바꾼다. 그 사이 사람이 이미 다른 것을 눌렀으면(예: 새로 불러온
// 노트 목록에서 노트 하나를 엶) 늦게 도착한 앞 누르기는 버린다 — 나중 누르기가 이긴다. 버리지 않으면 막 연 노트를 앞 누르기가 닫는다.
let pressSeq=0,replayPress=null;
const bumpPress=()=>{pressSeq++};
document.addEventListener('pointerdown',bumpPress,true);
document.addEventListener('keydown',bumpPress,true);
// History is consumed before the existing router/feature/account handler sees the click.
document.addEventListener('click',event=>{
  if(!mobileOpen)return;
  if(mobileTab?.contains(event.target))return;
  // The click that ends a pull on the sheet is not a press.
  if(dragEndedAt&&performance.now()-dragEndedAt<500&&mobilePanel.contains(event.target)){event.preventDefault();event.stopImmediatePropagation();return}
  if(!mobilePanel.contains(event.target)||event.target.closest('[data-mobile-menu-close]')){
    event.preventDefault();event.stopImmediatePropagation();closeMobile();return;
  }
  const button=event.target.closest('button,a[href]');if(!button||button.disabled)return;
  event.preventDefault();event.stopImmediatePropagation();
  const mark=pressSeq;
  closeMobile(()=>{if(!button.isConnected||pressSeq!==mark)return;replayPress=mark;try{button.click()}finally{replayPress=null}});
},true);
// Phone sheet (UI-디자인손질 4): pull the grip or the top row down to close. A short pull springs back; a tap on the grip closes.
let drag=null,dragEndedAt=0;
function resetDrag(){if(!drag)return;drag=null;mobilePanel.style.transform='';mobilePanel.classList.remove('is-dragging')}
// Only the click that ends a pull is swallowed: any new press clears that mark.
mobilePanel?.addEventListener('pointerdown',()=>{dragEndedAt=0},true);
mobilePanel?.addEventListener('pointerdown',event=>{
  if(!mobileOpen||!mobileQuery.matches||event.button>0||!event.target.closest('.mobile-menu-head'))return;
  drag={id:event.pointerId,y:event.clientY,dy:0,captured:false};
});
mobilePanel?.addEventListener('pointermove',event=>{
  if(drag?.id!==event.pointerId)return;
  drag.dy=Math.max(0,event.clientY-drag.y);
  // Capture only once it is really a pull, so a plain tap still reaches the grip (its click closes the sheet).
  if(!drag.captured&&drag.dy>6){drag.captured=true;mobilePanel.classList.add('is-dragging');try{mobilePanel.setPointerCapture(event.pointerId)}catch{}}
  if(drag.captured)mobilePanel.style.transform=drag.dy?`translateY(${drag.dy}px)`:'';
});
const endDrag=event=>{
  if(drag?.id!==event.pointerId)return;
  const far=drag.dy>Math.min(96,mobilePanel.getBoundingClientRect().height/4);
  if(drag.captured)dragEndedAt=performance.now();
  resetDrag();if(far&&event.type==='pointerup')closeMobile();
};
mobilePanel?.addEventListener('pointerup',endDrag);
mobilePanel?.addEventListener('pointercancel',endDrag);

document.addEventListener('keydown',event=>{if(mobileOpen&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();closeMobile()}});
window.addEventListener('popstate',event=>{if(mobileOpen&&!event.state?.kptuMobileMenu)closeMobile(null,true)});
// Phone keyboard state (body.kptu-mobile-keyboard, --kptu-keyboard-inset) is owned by accessibility-dialog.js (UI-키보드하단바).
const syncKeyboard=()=>window.KPTUA11y?.keyboard?.sync?.();
menuQuery.addEventListener('change',syncMobile);
window.addEventListener('kptu:view-changed',event=>{
  // APP-위여백: 홈은 본문 맨 위 날짜가 제목이라 폰 머리줄에 쓸 이름이 없다. 이름이 없으면 머리줄 전체가 자리를 비운다(빈 44px+12px 칸이 남지 않게).
  // S71-41 HOME-머리한줄(사용자 요청 11/26): 홈은 머리줄을 두지 않는다 — '전체 검색' 입구는
  // 본문 날짜 줄 끝 돋보기(journal.js). 전체 검색 화면은 이름('검색')이 있어 머리줄(그 칸)이 보인다(이름 글자는 topbar-actions.css가 뺀다).
  paintMobileName(event.detail?.view);
});
// RTB2(2026-12-10 사용자 결정, 요청 3992): 폰 머리 이름 칸의 유일한 그리는 곳. [읽기] 화면은 read-title.js 마디('읽기' + 읽을 거리 칸만 작은 '전체 ▾' — RLB1),
// 그 밖은 화면 이름 글자. 저장한 글 보기가 바뀌면(kptu:read-place) 다시 그린다.
// 잊지 말기·노트 칸이 보이는 쪽(붙기 전 첫 열기에는 여는 쪽 — app-router.js data-opening)
function basketSide(){const side=document.getElementById('basketView')?.dataset;return side?.opening||side?.kind}
function paintMobileName(view=window.KPTURouter?.current){
  const name=document.querySelector('[data-mobile-view-name]');if(!name)return;
  const read=readTitle(view);
  if(read)name.replaceChildren(readTitleNode(read));
  else name.textContent=view==='home'?'':({basket:basketSide()==='note'?'노트':'잊지 말기',calendar:'일정',tasks:'할 일',diary:'일기',projects:word('사업영역 관리'),team:'조직·사업',meetings:'조직·사업',weekly:'조직·사업',library:'업무 자료',files:'드라이브',hwp:'HWP 편집',profile:'내 프로필',settings:'설정',updates:'업데이트 기록',whatsnew:NEWS_NAME,review:'돌아보기',lock:'잠금',feedback:'받은 의견',signups:'가입자 현황',blog:'블로그',search:'검색',photos:'사진',calls:'통화',telegram:'텔레그램 소식',arsenal:'아스날',recs:'추천',outside:'읽을 거리',reading:'저장한 글',habits:'습관',wardrobe:'옷장',plants:'식물',mind:'휴식',occasions:'경조사',goals:'준비'})[view]||'';
  const head=name.closest('.mobile-shell-header');if(head)head.hidden=!name.textContent;
}
window.addEventListener('kptu:read-place',()=>{const v=window.KPTURouter?.current;if(readTitle(v)){paintMobileName(v);paintWhere(v)}window.KPTURouter?.syncNavigation?.()}); // RLN1: 저장한 글 보기가 바뀌면 왼쪽 [읽기] 줄의 고른 표시도(라우터 한 곳)
// [+ 추가] (UI-디자인손질 8, BASKET-업데이트통합 PR 2, ED③): openWriter('update') opens the update's big window (update-window.js) with no place
// (= the basket); only the browser tests open it now (KPTUQuickWrite.open('update')).
// [노트] opens the note's (note-window.js). Each saves through its existing owner-RLS path and closes. Text closed without saving stays in
// this tab's memory for the next time only (never in browser storage).
let writeDraft='',writeDraftDoc=null,writerOpening=false;
const writeToast=message=>{const toast=document.querySelector('#toast');if(!toast)return;toast.textContent=message;kptuHoldToast(toast)};
// kind: 'update' (top line [+ 추가] → 업데이트) or 'note' (top line → 노트).
// resume: 맡겨 둔 쓰던 글을 이어 쓰는 창(input-draft.js). 열었으면 true.
async function openWriter(kind='update',resume=null){
  if(writerOpening||document.querySelector('#edWindow:not(.hidden)')||window.__KPTU_TEAM_READY_STATE__!=='workspace')return;
  writerOpening=true;
  try{
    const owner=window.KPTURuntime?.session?.read?.()?.user?.id;
    // ED③ 노트: [+ 추가] → [노트] opens the note's new big window (note-window.js: title, [📎 첨부], the new editor).
    if(kind==='note'){
      const [{openNoteWindow},{createNoteFolderPick,lastViewedFolder}]=await Promise.all([import('./note-window.js'),import('./note-folder-pick.js'),window.KPTUViewLoader?.prepare?.('basket')]);
      if(owner!==window.KPTURuntime?.session?.read?.()?.user?.id)return;
      // [폴더 ▾] = the note screen's folder picker, starting at the last viewed top folder; the window writes the chosen folder after the save (pick.put).
      const pick=createNoteFolderPick({initial:lastViewedFolder(),...(resume?{initial:null,initialId:resume.body?.folder||null}:{}),title:'새 노트를 넣을 폴더'});void pick.load();
      // T16(요청 4824번): 저장하면 보던 화면 그대로 '저장됨 · [열기]'. 노트 화면에서 쓴 것만 전처럼 그 노트를 연다.
      return !!openNoteWindow({text:'',title:'새 노트',blocks:true,resume,quiet:true,noteFolder:{label:pick.label,open:pick.open,get:pick.get,set:pick.set,put:pick.put,watch:pick.watch,close:pick.close,write:true},onClose:({saved,late,ok,warning})=>{
        if(saved?.kind!=='note')return;
        const go=()=>void import('./source-open.js').then(m=>m.openNote(saved.id));
        const inNotes=!late&&window.KPTURouter?.current==='basket'&&basketSide()==='note'; // late: 떠난 뒤에 저장이 끝남 — 화면을 옮기지 않는다
        if(inNotes){if(ok)writeToast(warning||'노트로 저장했어요.')}
        else{if(ok||saved.imported)kptuNotify(warning||'저장됨',{record:false,error:!!warning,actions:[{label:'열기',run:({close})=>{close();go()}}]});return}
        if(history.state?.kptuOverlay==='edWindow')window.addEventListener('popstate',()=>queueMicrotask(go),{once:true});else go();
      }});
    }
    // ED③ 업데이트: [+ 추가] → [업데이트] opens the update's new big window (update-window.js). Unsaved writing stays in this tab's memory
    // (the letters, and the saved form so the formats come back) for the next time.
    const [{openUpdateWindow}]=await Promise.all([import('./update-window.js'),window.KPTUViewLoader?.prepare?.('basket')]);
    if(owner!==window.KPTURuntime?.session?.read?.()?.user?.id)return;
    return !!openUpdateWindow({...(resume?{doc:resume.body?.doc||null,place:resume.body?.places||null,resume}:{text:writeDraft,doc:writeDraftDoc}),title:'쓰기',onClose:(text,{saved,value,saving})=>{
      if(saved){writeDraft='';writeDraftDoc=null;return}
      writeDraft=text.trim()?text:'';writeDraftDoc=writeDraft?value:null;
      if(writeDraft&&!saving)writeToast('저장하지 않은 글은 같은 쓰기 창을 다시 열면 이어서 쓸 수 있어요.');
    }});
  }catch(error){console.error('menu write',error);writeToast('쓰기 화면을 열지 못했어요. 다시 시도해 주세요.')}
  finally{writerOpening=false}
}
// BASKET-정리함이름: [노트] is its own menu item (PC sidebar row, phone [메뉴] sheet row). It opens the note side through the basket's
// own one-shot hand-off (basket-note-tasks.js); [정리함] (data-view="basket") always opens the one 정리함 screen (챙길 것 + 업데이트).
// MENU-HOME-편집: [노트]는 하단바에도 올 수 있고 줄이 다시 만들어지므로 누르기를 위임으로 받는다.
document.addEventListener('click',async event=>{
  const button=event.target.closest?.('#appView [data-basket-kind-nav]');if(!button||window.KPTURouter?.leaveToBrowser?.(event,button))return;
  if(button.matches('a[href]'))event.preventDefault();
  await openBasketKind(button.dataset.basketKindNav);
});
// NAV-새로고침제자리: the note side is written to the address (?view=basket&pane=note).
// On the basket screen already, [노트] changes the side of the same entry (Back still leaves the screen), as before.
// S71-61: 위치 줄 '노트 › HWP 편집'의 [노트]도 이 길 하나로 노트를 연다.
async function openBasketKind(kind){
  const mark=replayPress??pressSeq;
  let tasks=null;try{tasks=await import('./basket-note-tasks.js')}catch(error){console.error('basket kind',error)}
  if(pressSeq!==mark)return; // 모듈을 기다리는 사이 다른 누르기가 왔다(위 pressSeq)
  tasks?.requestBasketKind(kind);
  window.KPTURouter?.go('basket',{source:'delegated',sub:kind==='note'?'note':null,replaceUrl:window.KPTURouter?.current==='basket'});
}
// UI-자주가는링크: PC sidebar '자주 가는 링크 ›' opens the small links window beside it (quick-links.js owns the window and its saving).
document.querySelector('#appView>.app-nav [data-quick-links]')?.addEventListener('click',async event=>{
  const trigger=event.currentTarget;
  try{const quickLinks=await import('./quick-links.js');quickLinks.open(trigger);}catch(error){console.error('quick links',error);writeToast('자주 가는 링크를 열지 못했어요. 다시 시도해 주세요.')}
});
window.addEventListener('kptu:session-changed',()=>{writeDraft='';writeDraftDoc=null});
// MENU-왼쪽메뉴바로끌기(요청함 11/10): PC 왼쪽 메뉴 줄을 바로 끌어 순서를 바꾼다. 저장은 메뉴 편집 창과 같은 menu_layout(menu-layout.js)이고 끌기 부품도 같다(reorder-drag.js).
// 짧게 누르기 = 화면 열기 그대로, 4px 넘게 움직일 때만 끌기(끌기 뒤 따라오는 클릭 한 번은 삼킴). 일정 줄은 아래 달력·할 일·일기(.nav-sub)와 한 덩어리로 움직이고, 홈(맨 위)은 고정이다.
// 빈 공간 위쪽 절반에 놓으면 위 줄, 아래쪽 절반에 놓으면 맨 아래 묶음(통화·텔레그램 소식 쪽)이다. 놓은 자리가 어느 칸인지는 menu-model.mjs pcMoveFor가 정한다(하단바 칸 수 제한 BAR_MAX 그대로).
// 키보드: 줄에 포커스를 두고 Alt+↑·Alt+↓ = 메뉴 편집 창의 위·아래 화살표와 같은 규칙(stepItem). 우클릭 = [숨기기]·[메뉴 수정], 빈 곳 우클릭 = [메뉴 수정](공용 줄 메뉴).
const NAV_HEAD='.nav-btn[data-reorder-id]';
const navText={full:`폰 하단바(홈 포함 ${BAR_MAX}칸)가 가득 차서 이 자리로는 옮길 수 없어요. 메뉴 수정에서 한 칸을 먼저 빼 주세요.`,fixed:'홈은 맨 위에 고정이에요.'};
buttonByKey.forEach((button,key)=>{if(key==='home')return;button.dataset.reorderId=key;button.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown')});
const navBrand=()=>appNav?.querySelector('.sidebar-brand');
const navSubEnd=head=>{const sub=head.nextElementSibling;return (sub?.classList.contains('nav-sub')?sub:head).getBoundingClientRect().bottom};
// 놓을 자리: y가 빈 공간(.sidebar-spacer) 가운데보다 위면 위 줄, 아래면 맨 아래 묶음. 그 묶음의 보이는 줄(끌던 줄 빼고) 가운데 위치와 견줘 몇 번째인지 정한다.
function navDropAt(x,y,dragEl){
  const spacer=appNav?.querySelector('.sidebar-spacer'),links=appNav?.querySelector('.nav-quick-links');
  if(!spacer)return null;
  const sr=spacer.getBoundingClientRect(),part=y<sr.top+sr.height/2?'main':'tail';
  const list=[...appNav.querySelectorAll(NAV_HEAD)].filter(btn=>btn!==dragEl&&btn.getClientRects().length&&(!!(spacer.compareDocumentPosition(btn)&Node.DOCUMENT_POSITION_FOLLOWING))===(part==='tail'));
  const index=dropIndex(list.map(btn=>(btn.getBoundingClientRect().top+navSubEnd(btn))/2),y);
  return {listId:part,index,before:list[index]||(part==='main'?spacer:links)};
}
function navDrop({id,list,index}){
  const menu=window.KPTUMenuLayout;if(!menu)return;
  const to=pcMoveFor(menu.current(),id,{part:list,index}),result=menu.move(id,to.to,to.index);
  if(!result.ok&&navText[result.reason])writeToast(navText[result.reason]);
}
function runNavMenu(act,head){
  const menu=window.KPTUMenuLayout;if(!menu)return;
  if(act==='hide'&&head){
    const id=head.dataset.reorderId,result=hideItem(menu.current(),id);
    if(result.ok&&result.changed!==false){menu.setLayout(result.layout);writeToast(`${itemOf(id)?.label}을(를) 숨겼어요. 메뉴 수정에서 다시 꺼낼 수 있어요.`);navBrand()?.focus({preventScroll:true})}
    return;
  }
  if(act==='edit')import('./menu-edit.js').then(({openMenuEdit})=>openMenuEdit({trigger:head?.isConnected?head:navBrand()})).catch(error=>{console.error('menu edit',error);writeToast('메뉴 수정을 열지 못했어요. 다시 시도해 주세요.')});
}
// 공용 줄 메뉴(row-menu.js)의 모양 파일(od-link.css)은 그 부품이 스스로 붙인다(S67-41 part-styles.js 표).
// 메뉴를 연 줄만 연보라로 표시하는 공용 줄 메뉴: 빈 곳 메뉴는 표시할 줄이 없으니 화면 밖 빈 요소를 준다.
const navNoRow=document.createElement('span');
function openNavMenu(from,at){
  const head=from?.closest?.(NAV_HEAD),trigger=head||navBrand();
  if(!trigger)return false;
  const id=head?.dataset.reorderId;
  openRowMenu(trigger,{key:id||'nav',label:id?itemOf(id)?.label:'왼쪽 메뉴',at,row:head||navNoRow,items:[...(id?[{id:'hide',label:'숨기기'}]:[]),{id:'edit',label:'메뉴 수정'}],run:act=>runNavMenu(act,head)});
  return true;
}
if(appNav){
  mountReorder(appNav,{whole:true,links:true,early:true,itemSelector:NAV_HEAD,canDrag:id=>id!=='home',resolve:navDropAt,onDrop:navDrop,
    // 터치 화면(펼친 폴드)에서 줄을 꾹 눌렀다 움직이지 않고 떼면 우클릭과 같은 메뉴.
    onHold:head=>{const r=head.getBoundingClientRect();openNavMenu(head,{x:Math.round(r.left+Math.min(r.width/2,48)),y:Math.round(r.bottom)})}});
  appNav.addEventListener('keydown',event=>{
    if(!event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||(event.key!=='ArrowUp'&&event.key!=='ArrowDown'))return;
    const id=event.target.closest?.(NAV_HEAD)?.dataset.reorderId;if(!id||!window.KPTUMenuLayout)return;
    event.preventDefault();
    const result=window.KPTUMenuLayout.step(id,event.key==='ArrowUp'?-1:1);
    if(!result.ok&&navText[result.reason])writeToast(navText[result.reason]);
    buttonByKey.get(id)?.focus({preventScroll:true}); // 줄을 다시 끼우면 포커스가 풀리므로 같은 줄로 돌려놓는다
  });
  appNav.addEventListener('contextmenu',event=>{
    const target=event.target instanceof Element?event.target:null;
    if(!target||target.closest('.account-menu,[data-quick-links],input,textarea,select'))return;
    const at=appMenuPoint(event);if(!at)return;
    event.preventDefault();openNavMenu(target,at);
  });
}
// MENU-폰막대(요청 4123번): 폰 [메뉴] 창에는 메뉴 줄이 없어(모두 하단바) 창 안 줄 끌기도 없다. 순서 바꾸기는 [메뉴 수정](설정 화면)·PC 왼쪽 메뉴 끌기.
syncMobile();
placeSidebar();
function closeAccount(then,fromBack=false){
  if(mobileOpen){closeMobile(then,fromBack);return}
  const account=activeAccount;if(!account){then?.();return}
  activeAccount=null;if(account.nativePopover)account.panel.hidePopover();account.panel.hidden=true;account.trigger.setAttribute('aria-expanded','false');account.trigger.querySelector('span').textContent='▾';
  const finish=()=>queueMicrotask(()=>{if(then)then();else if(account.trigger.getClientRects().length)account.trigger.focus({preventScroll:true})});
  if(!fromBack&&history.state?.kptuAccount===account.panel.id){window.addEventListener('popstate',finish,{once:true});history.back()}
  else finish();
}
function positionAccount(){
  if(!activeAccount)return;
  const {trigger,panel}=activeAccount,rect=trigger.getBoundingClientRect();
  const nav=trigger.closest('.app-nav'),desktop=innerWidth>=761&&nav;
  const margin=12,gap=8;
  let width=Math.min(300,innerWidth-margin*2),left;
  if(desktop){
    const bounds=nav.getBoundingClientRect(),style=getComputedStyle(nav);
    left=bounds.left+parseFloat(style.borderLeftWidth)+parseFloat(style.paddingLeft);
    const right=bounds.right-parseFloat(style.borderRightWidth)-parseFloat(style.paddingRight);
    width=Math.min(right-left,innerWidth-margin*2);
  }else left=rect.right-width;
  panel.style.width=width+'px';
  panel.style.left=Math.max(margin,Math.min(left,innerWidth-width-margin))+'px';
  // Constrain the height on the chosen side before measuring; never cover the trigger.
  panel.style.maxHeight=Math.max(0,desktop?rect.top-gap-margin:innerHeight-rect.bottom-gap-margin)+'px';
  const height=panel.getBoundingClientRect().height;
  panel.style.top=(desktop?Math.max(margin,rect.top-gap-height):rect.bottom+gap)+'px';
}
const panelResize=new ResizeObserver(positionAccount);
accounts.forEach(account=>{
  panelResize.observe(account.panel);
  account.trigger.closest('.app-nav')?.addEventListener('scroll',positionAccount);
  account.trigger.addEventListener('click',()=>{
    if(activeAccount){closeAccount();return}
    activeAccount=account;account.panel.hidden=false;fillVersion();
    if(account.nativePopover){
      try{account.panel.showPopover()}catch{account.nativePopover=false;account.panel.removeAttribute('popover')}
    }
    positionAccount();account.profile.focus({preventScroll:true});
    account.trigger.setAttribute('aria-expanded','true');account.trigger.querySelector('span').textContent='▴';
    history.pushState({...history.state,kptuAccount:account.panel.id},'',location.href);
  });
});
// Consume the account history entry before forwarding an outside action to its
// existing handler. This also preserves modal/view history and avoids duplicate actions.
document.addEventListener('click',event=>{
  if(!activeAccount||activeAccount.panel.contains(event.target)||activeAccount.trigger.contains(event.target))return;
  const target=event.target,forward=new MouseEvent('click',event);
  event.preventDefault();event.stopImmediatePropagation();
  closeAccount(()=>{if(target.isConnected)target.dispatchEvent(forward)});
},true);
document.addEventListener('keydown',event=>{if(activeAccount&&event.key==='Escape'){event.preventDefault();event.stopPropagation();closeAccount()}});
window.addEventListener('resize',positionAccount);
window.addEventListener('popstate',event=>{if(activeAccount&&event.state?.kptuAccount!==activeAccount.panel.id)closeAccount(null,true)});
// UI-상단줄 (PC frame 761px~; the phone has its own header and tabs). One thin row above every screen, owned and drawn here:
// [sidebar] [‹][›] [where] [search slot] [+ 추가] [계정 ▾]. Nothing else draws into it; the search slot is mounted later by SEARCH.
const topline=document.querySelector('[data-app-topline]'),appView=document.querySelector('#appView');
const sidebarAccount=accounts.find(account=>account.panel.id==='sidebarAccountPanel');
// The PC account trigger lives at the right end of the top line (it was the last row of the sidebar). Same node and handlers.
topline?.querySelector('[data-topline-account]')?.append(sidebarAccount?.host||document.createComment('no account'));
// ① Sidebar hide. Remembered on the server with the other view choices (view-prefs.js, profile view_prefs); unread or missing means "shown".
// UI-폴드PC틀: at 761~1023px the same button spreads the narrow picture menu out with names for one choice (#appView.nav-open, memory only,
// never saved); the saved hide value is not used at that width (desktop-tight-nav.css). A choice, a press outside or Esc folds it again.
const navToggle=topline?.querySelector('[data-nav-toggle]');
const railQuery=window.matchMedia('(min-width:761px) and (max-width:1023px)');
function paintNavToggle(){
  const rail=railQuery.matches,open=rail?!!appView?.classList.contains('nav-open'):!appView?.classList.contains('nav-collapsed');
  const label=rail?(open?'메뉴 이름 접기':'메뉴 이름 펼치기'):(open?'메뉴 숨기기':'메뉴 보이기');
  navToggle?.setAttribute('aria-expanded',String(open));
  navToggle?.setAttribute('aria-label',label);
  if(navToggle)navToggle.title=label;
}
function setNavOpen(open){
  if(!appView||appView.classList.contains('nav-open')===open)return;
  appView.classList.toggle('nav-open',open);paintNavToggle();paintNavGroups();
}
// LOOK-다섯가지 ⑤(2026-12-28 사용자 결정, docs/design/approved/look-five.md): 펼친 폴드의 좁은 그림 메뉴는 묶음만 보인다. 묶음을 누르면 그 아래 줄이 펼쳐지고(다시 누르면 접힘),
// 지금 화면이 든 묶음(라우터가 칸 머리에 다는 .active)은 늘 펼쳐져 있다. 다른 묶음을 펼쳐도 화면은 그대로다. 보이고 안 보이는 것은 desktop-tight-nav.css가 .active·data-nav-group-open으로 정하므로
// 앱이 처음 보일 때 이미 최종 모양이다. 펼친 묶음은 이 탭 메모리만 — 화면을 옮기면 지금 묶음만 남는다. 이름까지 펼친 메뉴(nav-open)와 PC(1024px~)는 전과 같이 누르면 그 화면으로 간다.
let openGroup='';
const groupHeads=()=>[...(appNav?.querySelectorAll('.nav-btn[data-menu-id]')||[])].filter(b=>b.nextElementSibling?.classList.contains('nav-sub'));
const groupsOnly=()=>railQuery.matches&&!appView?.classList.contains('nav-open');
function paintNavGroups(){
  const on=groupsOnly();
  for(const head of groupHeads()){
    const open=head.dataset.menuId===openGroup;
    head.toggleAttribute('data-nav-group-open',open);
    if(on)head.setAttribute('aria-expanded',String(open||head.classList.contains('active')));else head.removeAttribute('aria-expanded');
  }
}
// 화면을 여는 위임 누르기(loader-v2.js·app-router.js, 문서 capture)보다 먼저 받아야 화면이 바뀌지 않는다. 새 탭 누르기(가운데·Ctrl)는 링크 그대로.
window.addEventListener('click',event=>{
  const head=event.target.closest?.('#appView>.app-nav .nav-btn[data-menu-id]');
  if(!head||!groupsOnly()||!head.nextElementSibling?.classList.contains('nav-sub')||event.button||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  event.preventDefault();event.stopImmediatePropagation();
  if(!head.classList.contains('active'))openGroup=openGroup===head.dataset.menuId?'':head.dataset.menuId;
  paintNavGroups();
  if(openGroup===head.dataset.menuId){const n=appNav.getBoundingClientRect(),b=head.nextElementSibling.getBoundingClientRect(),over=b.bottom-n.bottom+8;if(over>0)appNav.scrollTop+=Math.min(over,head.getBoundingClientRect().top-n.top)}
},true);
window.addEventListener('kptu:view-changed',()=>{openGroup='';setNavOpen(false);paintNavGroups()}); // 처음 받는 화면은 누르기가 문서까지 오지 않아 여기서도 접는다
paintNavGroups();
railQuery.addEventListener?.('change',()=>{setNavOpen(false);paintNavToggle();paintNavGroups()});
// A menu choice goes through (the router's own click handler), then the names fold away; a press outside only folds them.
document.addEventListener('click',event=>{
  if(!appView?.classList.contains('nav-open')||navToggle?.contains(event.target))return;
  if(!appNav?.contains(event.target)||event.target.closest('button,a[href]'))setNavOpen(false);
});
document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||!appView?.classList.contains('nav-open'))return;
  event.preventDefault();event.stopPropagation();setNavOpen(false);navToggle?.focus({preventScroll:true});
});
function setNavCollapsed(hidden,{save=true}={}){
  appView?.classList.toggle('nav-collapsed',hidden);paintNavToggle();
  if(save)viewPrefs.set('nav_collapsed',hidden?true:null);
  window.dispatchEvent(new CustomEvent('kptu:nav-collapsed',{detail:{hidden}}));
}
setNavCollapsed(false,{save:false});
// 서버 값은 앱 화면 공개 전에 한 번 도착한다(loader-v2.js가 기다림): 그때 한 번만 맞춘다.
window.addEventListener('kptu:view-prefs-ready',()=>setNavCollapsed(viewPrefs.get('nav_collapsed')===true,{save:false}),{once:true});
if(viewPrefs.status()==='ok')setNavCollapsed(viewPrefs.get('nav_collapsed')===true,{save:false});
navToggle?.addEventListener('click',()=>{
  if(railQuery.matches)setNavOpen(!appView?.classList.contains('nav-open'));
  else setNavCollapsed(!appView?.classList.contains('nav-collapsed'));
});
// ② ‹ ›(NAV-PC앞뒤통일): the router's own back and forward — the same path as the browser, PWA and Android back (BUG-뒤로가기):
// ‹ closes the top open thing (a note, a detail, a window) first and only then goes to the previous screen, › is the reverse.
// There is no record of its own here: the router owns history, and canBack/canForward say whether a press would do anything.
const backBtn=topline?.querySelector('[data-history-step="back"]'),forwardBtn=topline?.querySelector('[data-history-step="forward"]');
function paintSteps(){
  const router=window.KPTURouter,focused=document.activeElement;
  if(backBtn)backBtn.disabled=!router?.canBack?.();
  if(forwardBtn)forwardBtn.disabled=!router?.canForward?.();
  // A button that just went dim drops the keyboard focus; hand it to the other arrow (or the sidebar toggle).
  if(focused&&focused.disabled&&(focused===backBtn||focused===forwardBtn)){
    const other=focused===backBtn?forwardBtn:backBtn;
    (other&&!other.disabled?other:navToggle)?.focus({preventScroll:true});
  }
}
backBtn?.addEventListener('click',()=>{window.KPTURouter?.back?.()});
forwardBtn?.addEventListener('click',()=>{window.KPTURouter?.forward?.()});
window.addEventListener('kptu:history-moved',paintSteps);
window.addEventListener('kptu:session-changed',paintSteps);
window.addEventListener('kptu:app-ui-ready',paintSteps);
window.addEventListener('kptu:view-changed',event=>{
  const view=event.detail?.view;if(!view)return;
  paintWhere(view);
});
paintSteps();
// Where you are: group › screen. The group word goes to the group's first screen; the last word is the current page.
// MTG-프로젝트합치기 3단계: 사업영역 관리(라우터 이름 projects)는 사업 보고 아래 화면이다(사업 보고 › 사업영역 관리).
// S71-61 HWP-노트안으로: HWP 편집은 노트 안 화면이다(노트 › HWP 편집, [노트]를 누르면 노트로).
// NAV-조직사업합침: [조직·사업] 안 큰 탭 셋(조직 관리·사업 관리·주간 보고)은 '조직·사업 › 탭 이름'(머리 글자를 누르면 맨 앞 [조직 관리]).
// 폰 머리줄 이름은 세 탭 모두 메뉴 이름 '조직·사업'(탭 이름은 바로 아래 큰 탭 줄이 보여 준다).
// NAV-파일·읽기합침: [파일] 아래 [업무 자료]는 '파일 › 업무 자료'(V93-FT1 보강: [드라이브]는 '파일 › 드라이브' — 하위 이름이 큰 메뉴와 달라져 [읽기]처럼 머리 글자를 붙인다), [읽기] 안 세 화면은 '읽기 › 읽을 거리|저장한 글|아스날'(머리 글자를 누르면 [읽기]가 여는 첫 화면).
// 폰 머리줄 이름은 그 화면 이름([일정]의 '할 일'처럼 — 머리줄 찾기 칸 '<화면 이름>에서 찾기'와 같은 이름, 메뉴 칸은 바로 아래 하위 탭 줄이 보여 준다, menu-sub-tabs.js).
// LIFE-일기: [일정]·[생활] 묶음은 메뉴 표에서 읽는다(menuOfView — 일기가 사람에 따라 다른 칸에 선다).
const GROUPS={projects:'reports',hwp:'note',team:'orgbiz',meetings:'orgbiz',weekly:'orgbiz',library:'files',files:'files',photos:'files',outside:'read',recs:'read',reading:'read',arsenal:'read',review:'read'};
const groupKeyOf=view=>({calendar:'schedule',life:'life'})[menuOfView(view,window.KPTUMenuLayout?.current?.())]||GROUPS[view]||null;
const GROUP_HEAD={schedule:{name:'일정',view:'calendar'},orgbiz:{name:'조직·사업',view:'team'},reports:{name:word('사업 관리','tab'),view:'meetings'},note:{name:'노트',view:'note'},files:{name:'파일',get view(){return viewOf('files',currentFeatures())||'library'}},life:{name:'생활',view:'habits'},read:{name:'읽기',get view(){return navRowsOf('note',currentFeatures())[0]?.view||'reading'}}};
const VIEW_NAMES={home:'홈',basket:'잊지 말기',reading:'저장한 글',calendar:'달력',tasks:'할 일',diary:'일기',projects:word('사업영역 관리'),library:'업무 자료',files:'드라이브',meetings:word('사업 관리','tab'),team:word('조직 관리','tab'),weekly:word('주간 보고','tab'),hwp:'HWP 편집',profile:'내 프로필',settings:'설정',updates:'업데이트 기록',whatsnew:NEWS_NAME,review:'돌아보기',lock:'잠금',feedback:'받은 의견',signups:'가입자 현황',blog:'블로그',search:'검색',photos:'사진',calls:'통화',telegram:'텔레그램 소식',arsenal:'아스날',recs:'추천',outside:'읽을 거리',habits:'습관',wardrobe:'옷장',plants:'식물',mind:'휴식',occasions:'경조사',goals:'준비'};
const whereList=topline?.querySelector('[data-topline-where]');
// APP-올인원다이어리 단계 2: 앱 이름·노조 색 화면 이름은 얼굴(app/brand/brand.mjs)에서. WORK ON+ 얼굴은 글자 그대로.
const APP_TITLE=APP_NAME;
let basketKind=null;
const whereItems=new Map();
function paintWhere(view=window.KPTURouter?.current){
  if(!whereList)return;
  // HOME-업무일지홈: 홈 본문 맨 위가 고른 날짜 제목이라(journal.js) 상단 줄에는 날짜를 두지 않는다.
  const parts=[];
  // RLB1(2026-12-10 사용자 결정, 요청 4014): [읽기] 네 화면의 이름은 묶음 이름과 같은 '읽기' 하나(read-title.js) — 묶음 머리 '읽기 ›'를 앞에 또 두지 않는다.
  const read=readTitle(view);
  const groupKey=read?null:groupKeyOf(view);
  if(groupKey)parts.push({name:GROUP_HEAD[groupKey].name,go:GROUP_HEAD[groupKey].view});
  // BASKET-정리함이름: 정리함 and 노트 are two menu items, so the top line names the one shown (no group word).
  const screenName=read?read.text:view==='basket'&&(basketKind||basketSide())==='note'?'노트':VIEW_NAMES[view]||'';
  parts.push({name:screenName,read});
  // UI-PC손맛묶음 ⑤: the browser tab names the screen shown (one painter: this one). The open item's name is not put in the tab.
  document.title=screenName?`${screenName} · ${APP_TITLE}`:APP_TITLE;
  // The item open on the right of a left-list / right-detail screen goes last ("담당조직 › 조직명"); the screen word before it
  // is plain text (it would only go to the screen already shown).
  const itemKey=view==='basket'?`basket:${basketKind==='note'?'note':'memo'}`:view;
  // UI-상단줄중간단계(S48-30, 요청 10/22 14:06 ③⑤): 화면이 준 중간 단계(trail)를 이름 앞에 둔다(사업 보고 › 회의 › 회의명, 사업영역 관리 › 상위 › 하위).
  // 중간 단계를 누르면 그 화면에 kptu:where-step {view, step}을 보내 그 단계로 간다(그리는 주인은 각 화면).
  const item=whereItems.get(itemKey);
  if(item){for(const step of item.trail)parts.push({name:step.name,step:step.step,view});parts.push({name:item.name,item:true});}
  whereList.replaceChildren(...parts.map((part,i)=>{
    const li=document.createElement('li');
    if(i<parts.length-1&&part.go){const b=document.createElement('button');b.type='button';b.className='topline-where-link';b.dataset.toplineGo=part.go;b.textContent=part.name;li.append(b)}
    else if(i<parts.length-1&&part.step){const b=document.createElement('button');b.type='button';b.className='topline-where-link';b.dataset.toplineStep=part.step;b.dataset.toplineStepView=part.view;b.textContent=part.name;b.title=part.name;li.append(b)}
    else if(i===parts.length-1&&part.read)li.append(readTitleNode(part.read,{page:true}));
    else{const s=document.createElement('span');if(i===parts.length-1)s.setAttribute('aria-current','page');s.textContent=part.name;if(part.item)s.title=part.name;li.append(s)}
    return li;
  }));
}
whereList?.addEventListener('click',event=>{
  const step=event.target.closest('[data-topline-step]');
  if(step){window.dispatchEvent(new CustomEvent('kptu:where-step',{detail:{view:step.dataset.toplineStepView,step:step.dataset.toplineStep}}));return}
  const go=event.target.closest('[data-topline-go]')?.dataset.toplineGo;if(!go)return;
  if(go==='note'){void openBasketKind('note');return}
  window.KPTURouter?.go(go,{source:'delegated'});
});
window.addEventListener('kptu:basket-kind',event=>{
  basketKind=event.detail?.kind||null;paintWhere();
  // The phone header names the side shown (정리함 / 노트).
  const name=document.querySelector('[data-mobile-view-name]');if(name&&window.KPTURouter?.current==='basket')name.textContent=basketKind==='note'?'노트':'잊지 말기';
});
// ORG-PC상세정리 (요청 14:06 "상단 줄에 지금 연 것 이름"): a screen names the item it shows on the right with
// kptu:where-item {view, name}; {view, name:null} drops it. Sent by 담당조직 (workplace-detail.js) and 바구니 › 노트 (basket-notes.js, the open note's title).
// UI-상단줄제목: one name per screen (a Map), so a screen keeps its name while another screen is shown and gets it back on return; only the
// current screen's name is drawn. Every screen's title goes through this one event and this one painter.
window.addEventListener('kptu:where-item',event=>{
  const view=event.detail?.view,name=String(event.detail?.name??'').trim(),key=event.detail?.kind?`${view}:${event.detail.kind}`:view;
  if(!view)return;
  const trail=(Array.isArray(event.detail?.trail)?event.detail.trail:[]).map(t=>({name:String(t?.name??'').trim(),step:String(t?.step??'')})).filter(t=>t.name).slice(0,3);
  if(name){const was=whereItems.get(key);if(was&&was.name===name&&JSON.stringify(was.trail)===JSON.stringify(trail))return;whereItems.set(key,{name,trail})}else if(!whereItems.delete(key))return;
  paintWhere();
});
window.addEventListener('kptu:session-changed',()=>{if(whereItems.size){whereItems.clear();paintWhere()}});
paintWhere();
// [+ 추가]: 업데이트·할 일·노트·일정 open the existing windows, each through its existing opener (no new save path):
// 업데이트·노트 = the menu [쓰기] window; 일정 = [+ 일정 등록]; 할 일 = the same window on its [할 일] side (as the home input's [+]).
// 일기·사업 보고 = the router opens the screen, then that screen's own [새 일기] / [+] button is pressed (no new save path). NOTE-게시 ③: [공유 페이지] 줄은 화면과 함께 없앴다.
const addButton=topline?.querySelector('[data-quick-add]');
// QUICK-입력정리(2026-11-28 사용자 결정 '잊지 말기는 입력한 자체를 없애'): [+ 추가]에 '잊지 말기' 줄은 없다(손으로 새 잊지 말기를 넣는 길을 지움).
const ADD_ITEMS=[['task','할 일'],['note','노트'],['event','일정'],['diary','일기'],['report',word('사업 보고')]];
async function openEventWindow(task){
  try{
    await window.KPTUDeferredFeatures?.loadView?.('calendar');
    const open=document.querySelector('#newEventBtn');if(!open)throw new Error('missing');
    open.click();
    if(task)document.querySelector('#eventModal [data-event-mode="task"]')?.click();
  }catch(error){console.error('quick add',error);writeToast('추가 창을 열지 못했어요. 다시 시도해 주세요.')}
}
// WIDGET-여러개 ①: 폰 앱 홈 위젯 [할 일]·[노트] 칸은 이 [+ 추가]와 같은 창을 연다(phone-widget-write.js가 부름). 새 저장 길 없음.
window.KPTUQuickWrite={open(kind){
  if(kind==='update'||kind==='note')return openWriter(kind);
  if(kind==='task')return openEventWindow(true);
  return Promise.resolve();
},
// INPUT-쓰던글임시저장: 맡겨 둔 노트·잊지 말기 글을 같은 창에서 이어 쓴다. 열었으면 true.
resume:openWriter};
async function openScreenNewButton(view,selector,press=b=>b.click()){
  try{
    await window.KPTURouter?.go(view,{source:'delegated'});
    let button=null;
    for(let i=0;i<80&&!button;i++){
      const found=document.querySelector(`#${view}View ${selector}`)||document.querySelector(`[data-screen-tools-for="${view}View"] ${selector}`); // 이름 줄로 옮긴 단추(screen-tools.js, 폰 사업 관리 [+])도 그 화면 것
      if(found&&!found.disabled&&!found.hidden&&found.getClientRects().length)button=found;else await new Promise(resolve=>setTimeout(resolve,100));
    }
    if(!button)throw new Error('missing');
    press(button);
  }catch(error){console.error('quick add',error);writeToast('추가 창을 열지 못했어요. 다시 시도해 주세요.')}
}
if(addButton){
  import('./anchored-menu.js').then(({createAnchoredMenu})=>{
    const menu=createAnchoredMenu({id:'toplineAddMenu',className:'topline-add-menu',label:'추가',historyKey:'kptuToplineAdd',key:()=>'add',
      canOpen:()=>window.__KPTU_TEAM_READY_STATE__==='workspace',
      render:()=>ADD_ITEMS.map(([kind,name])=>`<button type="button" data-topline-add="${kind}">${name}</button>`).join(''),
      onAction:button=>{
        const kind=button.dataset.toplineAdd;
        if(kind==='update'||kind==='note')void openWriter(kind);
        else if(kind==='diary')void openScreenNewButton('diary','[data-diary-new]');
        // BIZ-머리한줄(S71-23): 사업 관리 [+]는 메뉴([새 사업 보고][녹음]/[사업영역 관리])라, 여기서는 그 [새 사업 보고]와 같은 길(칸 고르기 → 쓰기 창)을 [+] 자리에서 연다.
        else if(kind==='report')void openScreenNewButton('meetings','#newMeetingBtn',b=>{if(window.KPTUReportEntry?.pick)window.KPTUReportEntry.pick(b);else b.click()});
        else void openEventWindow(kind==='task');
      }});
    addButton.addEventListener('click',()=>menu.open(addButton));
  }).catch(error=>console.error('quick add menu',error));
}
// INPUT-쓰던글임시저장(요청 5020번): 첫 화면이 보인 뒤 쓰던 글 부품을 받아, 앱이 꺼지며 남은 글이 있으면 맨 위 알림 한 줄로 알린다(input-draft.js).
{const start=()=>{if(window.__KPTU_TEAM_READY_STATE__==='workspace')import('./input-draft.js').then(m=>m.startInputDrafts()).catch(error=>console.warn('input drafts load failed',error?.name||'Error'))};
if(document.querySelector('#appView.kptu-ui-ready'))start();else window.addEventListener('kptu:app-ui-ready',start,{once:true})}
// [내 프로필]: close the account menu, then the router (the one owner of screen changes) opens the screen; its module loads on first use.
accounts.forEach(account=>account.profile.addEventListener('click',()=>closeAccount(()=>window.KPTURouter?.go('profile',{source:'delegated'}))));
// [업데이트 기록]: 같은 길(메뉴 닫기 → 라우터가 화면을 연다, 폰 뒤로가기 = 이전 화면). 화면 모듈은 처음 열 때 불러온다.
accounts.forEach(account=>account.updates.addEventListener('click',()=>closeAccount(()=>window.KPTURouter?.go('updates',{source:'delegated'}))));
// UIU3(요청 3638 ① B) → MENU-폰막대②: '설정' 줄(PC 계정 메뉴·폰 [메뉴] 창 같은 부품). 같은 길(메뉴 닫기 → 라우터가 ?view=settings를 연다, 뒤로가기 = 이전 화면).
accounts.forEach(account=>account.settingsRow.addEventListener('click',()=>closeAccount(()=>window.KPTURouter?.go('settings',{source:'delegated'}))));
// MENU-폰막대②: '업데이트' 줄(옛 설정 화면 '업데이트 소식') — 같은 길로 ?view=whatsnew.
accounts.forEach(account=>account.newsRow.addEventListener('click',()=>closeAccount(()=>window.KPTURouter?.go('whatsnew',{source:'delegated'}))));
// 의견 보내기 창: 처음 열 때 모양 파일 둘(작은 입력 창·의견 칸)을 받고 모듈을 불러온다.
const FEEDBACK_CSS=['./small-form-modal.css','./feedback.css'];
const feedbackStyles=()=>Promise.all(FEEDBACK_CSS.map(path=>new Promise(resolve=>{
  const href=new URL(path,location.href).href;
  if([...document.querySelectorAll('link[rel="stylesheet"]')].some(link=>link.href===href)){resolve();return}
  const link=document.createElement('link');link.rel='stylesheet';link.href=path;link.dataset.kptuViewStyle='1';
  link.onload=link.onerror=()=>resolve();document.head.append(link);
})));
// UIU3: 설정 화면(settings-view.js)의 줄이 부르는 여는 길 하나씩. trigger = 누른 줄(창을 닫으면 그 줄로 초점이 돌아간다).
function openFeedback(trigger){void feedbackStyles().then(()=>import('./feedback.js')).then(m=>m.openFeedback(trigger)).catch(()=>writeToast('의견 창을 열지 못했어요. 다시 시도해 주세요.'))}
// S69-34 앱 정보 창: 처음 쓸 때 불러 연다(작은 창 모양 파일은 그 부품이 붙인다).
function openAppInfo(trigger){void import('./app-info.js').then(m=>m.openAppInfo(trigger)).catch(()=>writeToast('앱 정보를 열지 못했어요. 다시 시도해 주세요.'))}
// [메뉴 수정]: 편집 창(menu-edit.js)을 처음 쓸 때 불러 연다.
function openMenuEditFrom(trigger){import('./menu-edit.js').then(({openMenuEdit})=>openMenuEdit({trigger})).catch(error=>{console.error('menu edit',error);writeToast('메뉴 수정을 열지 못했어요. 다시 시도해 주세요.')})}
const modal=document.querySelector('#themeModal');
{const host=modal?.querySelector('[data-pick-tone-host]');if(host)mountPickToneSettings(host)}
let restoreAfterBack=null;
// UI-버튼크기: 폰 위 상태줄·아래 버튼줄은 앱 바탕(--kptu-bg)과 같은 색. 지금 켜진 쪽(밝게/어둡게) meta를 계정 테마의 바탕 값으로 맞춘다(manifest background_color·theme_color는 밝은 바탕 고정, 테마별 값 불가).
const darkScheme=window.matchMedia?.('(prefers-color-scheme: dark)');
function syncThemeColor(){
  const meta=document.querySelector(`meta[name="theme-color"][media="(prefers-color-scheme: ${darkScheme?.matches?'dark':'light'})"]`);
  const bg=getComputedStyle(document.documentElement).getPropertyValue('--kptu-bg').trim();
  if(meta&&bg)meta.setAttribute('content',bg);
}
syncThemeColor();darkScheme?.addEventListener?.('change',syncThemeColor);
// UI-화면색10: loader가 서버에 저장된 색을 첫 화면 공개 전에 적용한 직후(kptu:theme-applied) 상태줄 색도 그 색의 바탕으로 맞춘다.
window.addEventListener('kptu:theme-applied',syncThemeColor);
function selected(){
  const current=document.documentElement.dataset.theme||DEFAULT_THEME;
  modal?.querySelectorAll('[data-theme-choice]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.themeChoice===current)));
}
function closeTheme(){
  if(!modal||modal.classList.contains('hidden'))return;
  if(modal.dataset.kptuHistoryOpen!=='1')window.removeEventListener('popstate',restoreAfterBack);
  unanchorTheme();
  modal?.classList.add('hidden');modal?.setAttribute('aria-hidden','true');
  window.KPTUA11y?.dialog.deactivate(modal);
}
// S48-30 ▾ 펼침(ED-서식줄펼침 사이트 공통 규칙): 넓은 화면(761px~)에서 [화면 색 ▾]는 가운데 창이 아니라 계정 버튼 바로 아래 작은 목록으로 뜬다.
// 위치는 공용 anchored-popup.js 하나가 맡고(화면 밖으로 안 잘림, 스크롤·창 크기 따라감), 폰은 지금처럼 창.
let themeAnchor=null,themeFollow=null;
function anchorTheme(anchor){
  const card=modal?.querySelector('.theme-panel');if(!card||!isWide()||!anchor?.getClientRects?.().length)return;
  themeAnchor=card;modal.classList.add('theme-anchored');
  const place=()=>placeAnchored(card,anchor,{maxWidth:280,maxHeight:640,minHeight:200});
  place();themeFollow=followAnchor(card,anchor,{place,lost:()=>closeTheme()});
}
function unanchorTheme(){themeFollow?.();themeFollow=null;if(themeAnchor){clearAnchored(themeAnchor);themeAnchor=null;}modal?.classList.remove('theme-anchored');}
function openTheme(focusTrigger){
  if(!modal)return;
  window.removeEventListener('popstate',restoreAfterBack);
  // Register after the current view's history listeners, and restore on traversal completion.
  restoreAfterBack=()=>queueMicrotask(()=>{
    if(modal.classList.contains('hidden')&&focusTrigger.isConnected&&focusTrigger.getClientRects().length)focusTrigger.focus({preventScroll:true});
  });
  window.addEventListener('popstate',restoreAfterBack,{once:true});
  selected();modal.classList.remove('hidden');modal.setAttribute('aria-hidden','false');
  window.KPTUA11y?.dialog.activate(modal,{trigger:focusTrigger,initialFocus:'[aria-pressed="true"]',onRequestClose:closeTheme});
  anchorTheme(focusTrigger);
}
window.KPTUAccountActions={openTheme,openMenuEdit:openMenuEditFrom,openFeedback,openAppInfo};
modal?.addEventListener('click',event=>{
  if(event.target===modal||event.target.closest('[data-close="themeModal"]')){event.stopPropagation();closeTheme();return}
  const option=event.target.closest('[data-theme-choice]');if(!option)return;
  const theme=option.dataset.themeChoice;
  if(!THEMES.includes(theme))return;
  document.documentElement.dataset.theme=theme;
  // 바로 서버에 보낸다. 서버 검사가 이 색을 거절하면(DB가 아직 모를 때) kptu:view-prefs-rejected로 원래 색으로 돌아가고 알린다.
  viewPrefs.set('theme',theme,{rejectable:true});
  void viewPrefs.flush();
  syncThemeColor();
  selected();
});
const themeToast=message=>{const toast=document.querySelector('#toast');if(!toast)return;toast.textContent=message;kptuHoldToast(toast)};
window.addEventListener('kptu:view-prefs-rejected',event=>{
  if(!event.detail?.paths?.includes('theme'))return;
  const saved=viewPrefs.get('theme');
  document.documentElement.dataset.theme=THEMES.includes(saved)?saved:DEFAULT_THEME;
  syncThemeColor();selected();
  themeToast('이 색은 서버가 아직 받지 못해 원래 색으로 되돌렸어요.');
});
const show=state=>{
  accounts.forEach(account=>account.host.classList.toggle('hidden',state!=='workspace'));
  if(state!=='workspace')closeAccount();
  if(state!=='workspace')closeMobile();
  if(state!=='workspace')closeTheme();
};
show(window.__KPTU_TEAM_READY_STATE__);
window.addEventListener('kptu:team-ready',event=>show(event.detail?.state));
window.addEventListener('kptu:session-changed',event=>{if(!event.detail?.session)show('auth')});
})();
