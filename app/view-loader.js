(()=>{
'use strict';
if(window.KPTUViewLoader)return;
const flights=new Map(),loaded=new Set(),styleFlights=new Map(),justLoaded=new Set();
const background=promise=>Promise.resolve(promise).catch(err=>console.warn('background feature load',err));

// 모양 파일 불러오기는 여기 하나다. 화면 목록(아래 routeStyles)과 공용 부품 표(part-styles.js PART_STYLES, S67-41)가 같이 쓴다.
// 이미 붙은 파일은 주소 뒤 번호(?v=)와 상관없이 같은 파일로 본다. 부르는 중인 파일은 다 붙을 때까지 같은 약속을 준다
// (부르는 중인 link도 문서에는 이미 있으므로 그보다 먼저 본다).
function style(path){
  const url=new URL(path,location.href),href=url.href;
  if(styleFlights.has(href))return styleFlights.get(href);
  const existing=[...document.querySelectorAll('link[rel="stylesheet"]')].find(link=>{const u=new URL(link.href,location.href);return u.origin===url.origin&&u.pathname===url.pathname});
  if(existing)return Promise.resolve(true);
  const flight=new Promise(resolve=>{
    const link=document.createElement('link');
    link.rel='stylesheet';link.href=path;link.dataset.kptuViewStyle='1';
    link.onload=()=>resolve(true);
    link.onerror=()=>resolve(false);
    document.head.appendChild(link);
  }).finally(()=>styleFlights.delete(href));
  styleFlights.set(href,flight);
  return flight
}
// S67-41: 화면 목록에는 그 화면 첫 프로그램 사슬에 든 공용 부품의 모양 파일도 적는다(ui-standard.css 바로 앞) — 부품이 스스로 붙이기도 하지만
// (part-styles.js) 여기 적으면 화면 프로그램과 함께 미리 받아 첫 화면이 모양 받기를 따로 기다리지 않는다. 빠지면 tests/part-styles.test.mjs가 잡는다.
// 예외: 일정의 할 일 창 모양(google-tasks.css)은 전처럼 ui-standard.css 뒤에 붙어야 PC 할 일 칸 빠른 기한 단추가 작은 크기로 이긴다(시험의 LATE 표).
const routeStyles={
  basket:['./basket.css','./month-cal.css','./news-mark-rows.css','./home-quick.css','./row-swipe.css','./folder-tree.css','./markdown-view.css','./ed-doc.css','./library-upload.css','./basket-picker.css','./choice-sheet.css','./todo-radar.css','./folder-look.css','./area-org-picker.css','./filter-chips.css','./od-link.css','./marquee-select.css','./folder-dest-sheet.css','./memo-thread.css','./trash-row.css','./ui-standard.css'],
  home:['./journal.css','./weekly-org-lines.css','./biz-summary.css','./home-quick.css','./library-upload.css','./row-swipe.css','./od-link.css','./basket-picker.css','./choice-sheet.css','./google-tasks.css','./area-org-picker.css','./folder-look.css','./todo-radar.css','./folder-tree.css','./ui-standard.css'],
  calendar:['./choice-sheet.css','./area-org-picker.css','./od-link.css','./calendar-ui.css','./basket-picker.css','./folder-look.css','./folder-tree.css','./row-swipe.css','./ui-standard.css'],
  tasks:['./task-layout.css','./row-swipe.css','./google-tasks.css','./area-org-picker.css','./home-quick.css','./library-upload.css','./basket-picker.css','./folder-look.css','./choice-sheet.css','./folder-tree.css','./od-link.css','./ui-standard.css'],
  diary:['./diary.css','./od-link.css','./day-record-line.css','./row-swipe.css','./ed-doc.css','./folder-look.css','./basket-picker.css','./folder-tree.css','./ui-standard.css'],
  projects:['./project-system-v3.css','./record-sheet.css','./markdown-view.css','./google-tasks.css','./area-org-picker.css','./basket-picker.css','./choice-sheet.css','./folder-look.css','./folder-tree.css','./row-swipe.css','./od-link.css','./link-line.css','./ui-standard.css'],
  library:['./filter-chips.css','./choice-sheet.css','./library-upload.css','./folder-tree.css','./compact-list.css','./markdown-view.css','./folder-look.css','./list-edit.css','./area-org-picker.css','./row-swipe.css','./marquee-select.css','./od-link.css','./folder-dest-sheet.css','./record-sheet.css','./link-line.css','./ui-standard.css'],
  meetings:['./filter-chips.css','./weekly-org-lines.css','./biz-summary.css','./choice-sheet.css','./od-link.css','./month-cal.css','./meeting-ui.css','./markdown-view.css','./ed-doc.css','./google-tasks.css','./area-org-picker.css','./todo-radar.css','./basket-picker.css','./folder-look.css','./folder-tree.css','./row-swipe.css','./memo-thread.css','./link-line.css','./ui-standard.css'],
  team:['./suborganizations.css','./weekly-org-lines.css','./workplace-detail.css','./bargaining-cases.css','./agreement-library.css','./library-upload.css','./basket-picker.css','./markdown-view.css','./ed-doc.css','./record-sheet.css','./google-tasks.css','./area-org-picker.css','./list-edit.css','./ui-standard.css'],
  hwp:['./hwp-lab.css','./ui-standard.css'],
  profile:['./profile-settings.css','./home-quick.css','./ui-standard.css'],
  // UIU3(요청 3638 ① B): 설정 화면(?view=settings) — 내 프로필과 같은 설정 줄 부품(ui-standard.css UI-설정줄)과 장 모양(profile-settings.css).
  settings:['./profile-settings.css','./ui-standard.css'],
  search:['./filter-chips.css','./global-search.css','./folder-look.css','./folder-tree.css','./ui-standard.css'],
  calls:['./choice-sheet.css','./feed.css','./area-org-picker.css','./ui-standard.css'],
  telegram:['./choice-sheet.css','./feed.css','./od-link.css','./area-org-picker.css','./folder-look.css','./folder-tree.css','./news-mark-rows.css','./memo-thread.css','./ui-standard.css'],
  photos:['./diary.css','./od-link.css','./source-chips.css','./photos.css','./folder-tree.css','./folder-look.css','./basket-picker.css','./folder-dest-sheet.css','./ui-standard.css'],
  arsenal:['./arsenal.css','./ui-standard.css'],
  // LIFE-L1: [생활] 세 칸(습관·옷장·식물) — 습관은 홈 습관 시트와 같은 카드 모양(habit-view·home-repeat)
  habits:['./journal.css','./life.css','./folder-look.css','./basket-picker.css','./folder-tree.css','./ui-standard.css'],
  wardrobe:['./life.css','./life-wardrobe-style.css','./folder-look.css','./basket-picker.css','./folder-tree.css','./ui-standard.css'],
  mind:['./life.css','./mind.css','./folder-look.css','./basket-picker.css','./folder-tree.css','./ui-standard.css'],
  occasions:['./life.css','./occasions.css','./od-link.css','./folder-look.css','./basket-picker.css','./folder-tree.css','./trash-row.css','./ui-standard.css'],
  plants:['./life.css','./life-plants-map.css','./od-link.css','./marquee-select.css','./folder-look.css','./basket-picker.css','./folder-tree.css','./ui-standard.css'],
  // GOALS-TAB: 생활 › 준비(생활 두 칸 틀 life.css + 이 칸의 줄 모양 goals.css)
  // STUDY-TAB: 생활 › 공부(한국사·영어 말하기)
  study:['./life.css','./study.css','./folder-look.css','./basket-picker.css','./folder-tree.css','./markdown-view.css','./ed-doc.css','./memo-thread.css','./ui-standard.css'],
  goals:['./life.css','./goals.css','./od-link.css','./folder-look.css','./basket-picker.css','./folder-tree.css','./ui-standard.css'],
  recs:['./recs.css','./folder-look.css','./folder-tree.css','./ui-standard.css'],
  // OUTSIDE-글상세·관심환류 ③: Now 한 메뉴(사회운동·뉴스·보관·문장 찾기 탭 + 글 상세). 옛 news 화면은 Now [뉴스] 탭.
  outside:['./od-link.css','./outside-statements.css','./news-clipping.css','./row-swipe.css','./library-upload.css','./now.css','./ed-doc.css','./news-mark-rows.css','./folder-look.css','./folder-tree.css','./folder-dest-sheet.css','./memo-thread.css','./ui-standard.css'],
  files:['./od-link.css','./folder-tree.css','./source-chips.css','./folder-dest-sheet.css','./files.css','./row-swipe.css','./folder-look.css','./marquee-select.css','./ui-standard.css'],
  updates:['./release-notes.css','./update-news.css','./filter-chips.css','./small-form-modal.css','./ui-standard.css'],
  whatsnew:['./update-news.css','./filter-chips.css','./ui-standard.css'],
  review:['./review-report.css','./day-record-line.css','./review-keep.css','./folder-tree.css','./folder-look.css','./basket-picker.css','./ed-doc.css','./ui-standard.css'],
  feedback:['./feedback.css','./ui-standard.css'],
  signups:['./signups.css','./ui-standard.css'],
  // BLOG ③: 운영자 [블로그](?view=blog). 올리기 고르기·설정 창은 small-form-modal.css.
  blog:['./blog-app.css','./small-form-modal.css','./basket-picker.css','./ui-standard.css'],
  // SEC-기능PIN잠금 ②: 잠금 화면(설정 목록·숫자 판).
  lock:['./lock.css','./ui-standard.css'],
  // S68-09 READ-읽을거리함: 읽을 거리 목록·글 보기(줄 메뉴는 feed.css 공용 작은 메뉴).
  reading:['./feed.css','./choice-sheet.css','./area-org-picker.css','./filter-chips.css','./news-mark-rows.css','./folder-look.css','./folder-tree.css','./row-swipe.css','./ed-doc.css','./reading.css','./memo-thread.css','./od-link.css','./link-line.css','./ui-standard.css'],
};
// PERF-첫로딩 P4: 화면 프로그램을 처음 부를 때(첫 화면은 이 도구가 실행되는 즉시 — loader-v2.js) 그 화면 첫 프로그램의 정적 사슬 전체를
// 받기만 먼저 걸어 둔다(실행 순서는 아래 loaders 그대로). 사슬은 Pages 빌드가 채운다(/*static-chain*/, scripts/build-pages.mjs).
// 담당조직은 목록만 — 조직 상세는 목록이 보인 뒤 받는다(P5, organization-detail-deferred 시험).
routeStyles.weekly=routeStyles.home;
// V93-PF1(요청 3880): 조직 관리 첫 그림이 함께 기다리는 묶음 손잡이(org-groups-drag.js, 목록 읽기와 나란히 import())와 [전체 표](org-overview.js)도
// 뿌리에 적는다 — import()로만 불려 첫 열기 때 그 사슬을 차례로 받았다(폰에서 3단 줄).
const firstModules={team:/*static-chain*/['./suborganizations.js','./org-groups-drag.js','./org-overview.js'],recs:/*static-chain*/['./recs.js']}; // recs: 읽을 거리의 첫 화면(P10)
async function prepare(view){
  const key=normalize(view);
  // 운영자 화면 막기(아래 VIEW_FEATURES): 기능 키가 없는 계정에는 그 화면의 모양·프로그램을 미리 받아 두지도 않는다.
  if(!await featureAllowed(key))return key;
  if(!loaded.has(key))for(const path of firstModules[key]||warmModules[key]||[])hint('modulepreload',path);
  await Promise.all((routeStyles[key]||[]).map(style));
  return key
}

async function module(path,readyName){
  await import(path);
  const ready=readyName?window[readyName]:null;
  if(ready&&typeof ready.then==='function')await ready;
  return true
}
// RULE-한번에그리기(AGENTS.md 4절, docs/design/screen-open-once-audit.md): 화면은 열 때 한 번에 최종 모양으로 그린다.
// 라우터(app-router.js go)는 이 도구의 화면 불러오기가 끝난 뒤에야 화면을 보이므로, 화면 모듈은 첫 그림에 필요한 서버 값(연결 상태·목록·설정)을
// 받아 그리는 약속을 window[readyName]에 두고, 여기서 그 약속을 기다린다(screen). 기다리는 동안은 위쪽 가는 줄(loader-v2.js loadThen)만 보인다.
// 약속이 FIRST_PAINT_MS를 넘으면 기다리지 않고 연다 — 그때는 화면 모듈이 받은 뒤 한 번 그린다(늦은 서버의 예외 길, 기본 모양을 먼저 그리지 않음).
// 모듈 import만 기다리고 자료는 화면을 보인 뒤에 읽어 '기본 모양 → 덮어쓰기'가 되는 화면을 새로 만들지 않는다(tests/screen-open-once.test.mjs).
const FIRST_PAINT_MS=4000;
async function screen(path,readyName){
  await import(path);
  const ready=window[readyName];
  if(ready&&typeof ready.then==='function'){
    let timer=null;
    await Promise.race([Promise.resolve(ready).catch(err=>console.warn('first paint',readyName,err?.name||'Error')),new Promise(resolve=>{timer=setTimeout(resolve,FIRST_PAINT_MS)})]);
    clearTimeout(timer);
  }
  return true
}
async function team(view){
  const fn=window.__KPTU_START_TEAM_VIEW__;
  if(typeof fn==='function')await fn(view);
}
async function projectCatalog(){
  await module('./project-catalog.js');
}
// Shared organization order (TASK-조직순서) for the organization list, checks and the Google task editor.
async function organizationOrder(){
  await module('./organization-order.js');
}
// Resolves once the app shell has been revealed (kptu-ui-ready) and one frame has been painted after it.
function afterReveal(){
  return new Promise(resolve=>{
    const next=()=>requestAnimationFrame(()=>setTimeout(resolve,0));
    if(document.querySelector('#appView')?.classList.contains('kptu-ui-ready'))return next();
    window.addEventListener('kptu:app-ui-ready',next,{once:true});
  });
}
async function calendar(){
  await module('./calendar-month-view.js','__KPTU_CALENDAR_MONTH_VIEW_READY__');
  await module('./calendar-view.js');
  await projectCatalog();
  await team('calendar');
  await module('./calendar-plus.js','__KPTU_CALENDAR_PLUS_READY__');
  await Promise.all([
    module('./calendar-interactions-v2.js','__KPTU_CALENDAR_INTERACTIONS_READY__'),
    module('./calendar-mobile-ui.js','__KPTU_CALENDAR_MOBILE_UI_READY__'),
    module('./calendar-day-overflow.js','__KPTU_CALENDAR_DAY_OVERFLOW_READY__')
  ]);
  // CAL-끌어옮기기: PC 마우스 끌기. 저장은 위 calendar-interactions-v2.js의 수정 경로를 쓴다.
  background(module('./calendar-drag.js','__KPTU_CALENDAR_DRAG_READY__'));
  // UI-우클릭전수: 일정 위 우클릭 메뉴(수정 창의 기능을 그대로 부름).
  background(module('./calendar-context-menu.js'));
  // CAL-빈칸시간채우기: 주간 빈 곳을 끌어 시간 범위 고르기. 창 채우기는 위 calendar-interactions-v2.js.
  background(module('./calendar-range-select.js','__KPTU_CALENDAR_RANGE_READY__'));
  window.__KPTU_RENDER_CALENDAR__?.();
  const google=module('./calendar-persistence.js','__KPTU_CALENDAR_PERSISTENCE_READY__');
  background(google);
  background(style('./suborganizations.css').then(organizationOrder).then(()=>module('./suborganizations.js','__KPTU_SUBORGANIZATIONS_READY__')));
  background(module('./google-calendar-return-status.js'));
  // Google tasks by due date (CAL-할일) come after the first screen is shown and painted, so they never hold it: the task
  // editor's style and modules, then the calendar's task list. The task view and project/organization details load the same
  // google-tasks.js.
  background(afterReveal().then(()=>Promise.all([style('./google-tasks.css'),style('./area-org-picker.css'),organizationOrder()])).then(()=>module('./google-tasks.js')).then(()=>module('./calendar-tasks.js')));
  background(google.then(()=>module('./calendar-health.js')));
  return {ok:true}
}
async function tasks(){
  await module('./project-catalog.js');
  await organizationOrder();
  await module('./google-tasks.js');
  return {ok:true}
}
async function projects(){
  await module('./due-date-calendar.js');
  await module('./project-catalog.js');
  // The project detail shows linked Google tasks and opens the Google task editor (TASK-구현 PR 4).
  await organizationOrder();
  await module('./google-tasks.js');
  await module('./project-system-v3.js','__KPTU_PROJECT_V3_READY__');
  return {ok:true}
}
// SPEED117(요청 4488): 업무 자료 첫 열기는 프로젝트 목록 읽기(team 'library')와 자료실 프로그램·자료 읽기를 나란히 한다 — 전에는 목록을 다 받은 뒤에야
// 자료실 프로그램을 불러 자료·폴더 읽기가 한 단 늦게 떠났다(직렬 단계 3 → 2, docs/design/speed-home-nav.md). 화면은 둘 다 끝난 뒤 보인다(그대로).
async function library(){
  await Promise.all([
    team('library'),
    module('./project-catalog.js').then(()=>module('./library-upload.js','__KPTU_LIBRARY_UPLOAD_READY__'))
  ]);
  return {ok:true}
}
async function meetings(){
  await projectCatalog();
  await team('meetings');
  await module('./task-workflow.js','__KPTU_TASK_WORKFLOW_READY__');
  await module('./google-tasks.js');
  await module('./meeting-round-detail.js','__KPTU_MEETING_ROUND_DETAIL_READY__');
  // MEET-파일로만들기: 회의 [+] 창의 [직접 쓰기 | 파일·글로 만들기].
  await module('./meeting-from-files.js');
  return {ok:true}
}
async function organizations(){
  await organizationOrder();
  // The organization detail (workplace-detail.js, with its linked Google tasks — TASK-조직상세) is loaded by suborganizations.js
  // after the list is shown (PERF-첫로딩 P5); until then its KPTUWorkplace.open and row clicks load it first.
  await module('./suborganizations.js','__KPTU_SUBORGANIZATIONS_READY__');
  return {ok:true}
}
// HOME-업무일지홈: 홈은 업무일지 화면이다(journal.js가 #homeView 안 #journalRoot의 유일한 renderer). 옛 홈 칸 화면은 코드째 삭제.
async function home(){ await module('./journal.js'); return {ok:true} }
// NAV-조직사업합침: [조직·사업] › [주간 보고](weekly)는 업무일지 칸의 주간 쪽이라 같은 프로그램(journal.js)·같은 모양을 쓴다.
const weekly=home;
async function basket(){ await module('./basket.js'); return {ok:true} }
// HWP-편집기(S71-61부터 노트 화면 ⋯ [HWP 편집]·자료실 [편집], ?view=hwp): loadAll에 넣지 않아 이 화면을 열 때만 편집기(약 20MB)를 내려받는다.
async function diary(){ await module('./diary.js'); return {ok:true} }
async function hwpLab(){ await module('./hwp-lab.js','__KPTU_HWP_LAB_READY__'); return {ok:true} }
// UI-프로필입구: [계정 ▾] → [내 프로필]. Like hwp, it stays out of loadAll; the module installs #profileView and loads its data on first open.
async function profile(){ await organizationOrder(); await module('./profile-settings.js','__KPTU_PROFILE_SETTINGS_READY__'); return {ok:true} }
// SEARCH-전체검색: 상단 줄 검색칸·결과 창·검색 결과 화면(?view=search)·폰 메뉴 검색 입구. loader-v2가 첫 화면 뒤에 한 번 불러온다.
async function search(){ await module('./global-search.js','__KPTU_GLOBAL_SEARCH_READY__'); return {ok:true} }
// CALL-통화메뉴: [통화](?view=calls, 내 프로필 안 줄)·텔레그램 지난 요약(?view=telegram, 다른 화면의 줄로만 연다). loadAll에 넣지 않고 열 때만 불러온다.
// DEBT-RENDER ①: 첫 목록을 받아 그린 뒤 보인다(첫 그림 약속 __KPTU_CALLS_READY__·__KPTU_TELEGRAM_READY__).
async function calls(){ await organizationOrder(); await screen('./call-feed.js','__KPTU_CALLS_READY__'); return {ok:true} }
async function telegram(){ await organizationOrder(); await screen('./telegram-feed.js','__KPTU_TELEGRAM_READY__'); return {ok:true} }
// PHOTO-사진메뉴: [사진](?view=photos, 폰 메뉴 판·사이드바). loadAll에 넣지 않고 열 때만 불러온다(모듈이 #photosView를 만든다).
async function photos(){ await module('./photos.js'); return {ok:true} }
// 주소 개편 ② E1: [아스날](?view=arsenal, 메뉴 창 맨 아래·사이드바 맨 아래). loadAll에 넣지 않고 열 때만 불러온다(모듈이 #arsenalView를 만들고 경기 자료도 그때 불러온다).
async function arsenal(){ await module('./arsenal.js'); return {ok:true} }
// READ-추천 ③: [추천](?view=recs, 메뉴 읽기 아래 하위 줄). loadAll에 넣지 않고 열 때만 불러온다(모듈이 #recsView를 만든다).
async function recs(){ await screen('./recs.js','__KPTU_RECS_READY__'); return {ok:true} }
// OUTSIDE-바깥성명 ④: [바깥 성명](?view=outside, 위 메뉴 사진 다음). loadAll에 넣지 않고 열 때만 불러온다(모듈이 #outsideView를 만든다).
// OUTSIDE-글상세·관심환류 ③: Now 껍데기(outside-statements.js)가 #outsideView와 [뉴스] 탭 자리를 만든 뒤 뉴스 클리핑(news-clipping.js)이 그 자리에 들어간다.
// News는 운영자 기능 키 'outside'가 있는 작업공간만 연다 — 판정은 아래 VIEW_FEATURES 표 한 곳(load()가 화면을 받기 전에 본다).
async function outside(){ await module('./outside-statements.js'); await module('./news-clipping.js'); return {ok:true} }
// FILES-클라우드탐색기 ④: [파일](?view=files, 위 메뉴 자료실 바로 아래). loadAll에 넣지 않고 열 때만 불러온다(모듈이 #filesView를 만든다).
// LIFE-L1: [생활](?view=habits·wardrobe·plants). 열 때만 불러온다(모듈 life.js가 #habitsView·#wardrobeView·#plantsView를 만든다).
async function life(){ await module('./life.js'); return {ok:true} }
// LIFE-L3: 식물은 첫 그림 약속(__KPTU_PLANTS_READY__)을 기다린 뒤에야 화면을 보인다 — 목록은 받은 자료로 한 번에 그린다(RULE-한번에그리기).
async function plants(){ await module('./life.js'); await screen('./life-plants.js','__KPTU_PLANTS_READY__'); return {ok:true} }
// MIND-TAB: 휴식도 첫 그림 약속(__KPTU_MIND_READY__)을 기다린 뒤에 보인다 — 첫 화면은 받은 자료로 한 번에 그린다.
// 표가 아직 없거나(DB 적용 전) 서버가 거절하면(__KPTU_MIND_MISSING__) 기능 키가 없을 때와 같이 홈으로 보내고 불러온 것으로 치지 않는다.
async function mind(){
  await module('./life.js'); await screen('./mind.js','__KPTU_MIND_READY__');
  if(window.__KPTU_MIND_MISSING__){ window.KPTURouter?.go?.('home',{replaceUrl:true}); return {ok:false,denied:true} }
  return {ok:true}
}
// OCCASIONS: 경조사도 첫 그림 약속(__KPTU_OCCASIONS_READY__)을 기다린 뒤에 보인다 — 목록은 받은 자료로 한 번에 그린다.
async function occasions(){ await module('./life.js'); await screen('./occasion-view.js','__KPTU_OCCASIONS_READY__'); return {ok:true} }
// GOALS-TAB: 생활 › 준비도 첫 그림 약속(__KPTU_GOALS_READY__)을 기다린 뒤에 보인다(목록·공식 날짜·이어 둔 할 일 상태를 다 받아 한 번에 그림).
async function goals(){ await module('./life.js'); await screen('./goal-view.js','__KPTU_GOALS_READY__'); return {ok:true} }
// STUDY-TAB: 생활 › 공부도 첫 그림 약속(__KPTU_STUDY_READY__)을 기다린 뒤에 보인다(진도를 받아 한 번에 그림).
async function study(){ await module('./life.js'); await screen('./study-view.js','__KPTU_STUDY_READY__'); return {ok:true} }
async function files(){ await screen('./files.js','__KPTU_FILES_READY__'); return {ok:true} }
// UI-업데이트기록입구: [업데이트 기록](?view=updates, 계정 메뉴 [내 프로필] 아래). loadAll에 넣지 않고 열 때만 불러온다(모듈이 #updatesView를 만든다).
// UPDATE-기록숨김: 지금은 아래 VIEW_ALIAS·라우터가 updates를 홈으로 돌려 이 불러오기가 불리지 않는다(다시 켤 때를 위해 둔다).
async function updates(){ await module('./release-notes-ui.js'); return {ok:true} }
// UPDATE-운영자전용기록업데이트소식 PR3: [업데이트 소식](?view=whatsnew, 계정 메뉴 — 모든 이용자). 열 때만 불러온다(모듈이 #whatsnewView를 만든다).
async function whatsnew(){ await screen('./update-news-ui.js','__KPTU_WHATSNEW_READY__'); return {ok:true} }
// 돌아보기 보고서(요청 4182): ?view=review. [읽을 거리 ▾] 고르기(READ-돌아보기자리)·홈 줄·노트 '돌아보기' 폴더에서 연다. 열 때만 불러온다(모듈이 #reviewView를 만든다).
async function review(){ await screen('./review-report.js','__KPTU_REVIEW_READY__'); return {ok:true} }
// FEEDBACK-의견보내기 PR5: 운영자 '받은 의견'(?view=feedback, 운영자 계정 메뉴). 열 때만 불러온다(모듈이 #feedbackView를 만든다, 읽기는 서버가 운영자만).
async function feedback(){ await screen('./feedback-inbox.js','__KPTU_FEEDBACK_READY__'); return {ok:true} }
// OPS-새가입알림 ③·OPS-가입자현황: 운영자 '가입자 현황'(?view=signups, 운영자 계정 메뉴·새 가입 알림). 열 때만 불러온다(모듈이 #signupsView를 만든다, 읽기는 서버가 운영자만).
async function signups(){ await screen('./signups-view.js','__KPTU_SIGNUPS_READY__'); return {ok:true} }
// BLOG ③: 운영자 [블로그](?view=blog, 운영자 기능 키 blog인 계정의 메뉴). 열 때만 불러온다(모듈이 #blogView를 만든다, 쓰기는 서버가 blog 허용 계정만).
async function blog(){ await module('./blog-view.js'); return {ok:true} }
// SUMMARY-자료요약노트 ③: 옛 [브리핑 룸] 화면(?view=brief)은 없앴다. V93-FT1(2026-12-09 사용자 결정): 그 옛 주소는 [파일] 화면을 연다(라우터 ALIAS, 이 파일 VIEW_ALIAS와 같은 값).
// S68-09 READ-읽을거리함: [읽을 거리](?view=reading, 위 메뉴 잊지 말기 다음). 열 때만 불러온다(모듈이 #readingView를 만든다).
async function reading(){ await screen('./reading.js','__KPTU_READING_READY__'); return {ok:true} }
// SEC-기능PIN잠금 ②: [잠금](?view=lock, 계정 메뉴) — 잠긴 기능을 열 때도 문지기(feature-lock.js)가 이 화면으로 보낸다. 열 때만 불러온다(모듈이 #lockView를 만든다).
async function lock(){ await module('./lock-ui.js'); return {ok:true} }
// UIU3(요청 3638 ① B, 2026-12-10 사용자 결정): [⚙ 설정](?view=settings, 오른쪽 위·폰 [메뉴] 창). 열 때만 불러온다(모듈이 #settingsView를 만들고, 기능 목록·운영자 줄 판정을 받은 뒤 한 번에 그린다 — 첫 그림 약속 __KPTU_SETTINGS_READY__).
async function settings(){ await screen('./settings-view.js','__KPTU_SETTINGS_READY__'); return {ok:true} }
const loaders={home,weekly,basket,calendar,tasks,diary,projects,library,meetings,team:organizations,hwp:hwpLab,profile,search,photos,calls,telegram,arsenal,habits:life,wardrobe:life,plants,mind,occasions,goals,study,recs,outside,files,updates,whatsnew,review,feedback,signups,blog,reading,lock,settings};
// Retired addresses that open another view (옛 시험판 ?view=hwp-lab → hwp, 새 주소 ?view=reports → meetings 화면, 옛 ?view=media(성명·보도자료) → 자료실). The router uses the same map.
// NOTE-게시 ③: 옛 [공유 페이지] 화면(?view=pages)은 없앴다 — 노트(정리함 노트 쪽, 라우터 ALIAS_SUB)를 연다.
// UPDATE-기록숨김(2026-11-28 사용자 결정): 업데이트 기록 화면은 입구를 뺐다 — ?view=updates는 홈(라우터 VIEW_ALIAS와 같은 값, 처음 여는 주소도 화면 모듈을 받지 않음).
const VIEW_ALIAS={updates:'home',help:'home','hwp-lab':'hwp',reports:'meetings',media:'library',news:'outside',now:'outside',journal:'home',pages:'basket',brief:'files'};
// 운영자 화면 막기(NEWS-운영자만 S63-03을 넓힘, DEBT-RENDER ① — docs/qa/render-debt-20261217.md 5절): 운영자 전용 화면은 서버 허용 표
// (app_operator_features → app_my_features)의 기능 키가 있는 작업공간만 연다. 키가 없다는 답이면 화면 모양·프로그램을 받기 전에 멈추고 홈으로 보낸다
// (메뉴·주소 ?view=…·뒤로가기 모두 load()를 지난다). 답을 못 읽었으면(null) 막지 않는다 — 운영자 화면이 잠깐 못 읽었다고 닫히지 않게
// (메뉴 myFeaturesOrNull 규칙과 같음). 화면 판정은 편의일 뿐 보안이 아니다: 자료 읽기·쓰기는 서버(RLS·함수·Edge)가 같은 키로 막는다(그대로).
// 운영자 전용 화면을 새로 만들면 여기에 한 줄 더한다(tests/screen-open-once.test.mjs가 표를 지킨다).
// OPS-생활주간운영자만(요청 4882번): [생활] 세 화면은 'life', [주간 보고]는 'weekly_report'(menu-model.mjs LIFE_FEATURE·WEEKLY_FEATURE와 같은 글자).
// 이용자 기능 줄이기(이슈 5071): 드라이브·사진·돌아보기·한글 편집은 전체 기능(full_app — 통화 작업공간도 전체 기능으로 봄, full-app.mjs)만.MIND-TAB: [휴식]은 'full_app'(전체 기능 작업공간 전용 — menu-model.mjs MIND_FEATURE와 같은 글자).
// OCCASIONS: [경조사]는 'full_app'(전체 기능 작업공간 전용 — menu-model.mjs OCCASION_FEATURE와 같은 글자).
const VIEW_FEATURES={outside:'outside',recs:'outside',calls:'calls',telegram:'telegram',feedback:'dev_inbox',signups:'dev_inbox',habits:'life',wardrobe:'life',plants:'life',mind:'full_app',occasions:'full_app',weekly:'weekly_report',files:'full_app',photos:'full_app',review:'full_app',hwp:'full_app',goals:'full_app',study:'full_app'};
async function featureAllowed(key){
  const need=VIEW_FEATURES[key];
  if(!need)return true;
  try{const [{myFeaturesOrNull},{hasKey}]=await Promise.all([import('./my-features.js'),import('./full-app.mjs')]);return hasKey(await myFeaturesOrNull(),need)}
  catch{return true}
}
// 막힌 화면 대신 여는 화면: 홈. 추천(읽을 거리의 첫 칸)은 이 이용자에게 있는 읽기 화면의 첫 보기 — 읽을 거리에 남은 첫 칸, 하나도 없으면 저장한 글(메뉴 표 한 곳).
async function insteadOf(key){
  if(key!=='recs')return 'home';
  try{const [{myFeaturesOrNull},{navRowsOf}]=await Promise.all([import('./my-features.js'),import('./menu-model.mjs')]);const have=await myFeaturesOrNull();return navRowsOf('note',have).find(row=>row.id==='feed')?.view||'reading'}
  catch{return 'reading'}
}
function normalize(view){
  view=VIEW_ALIAS[view]||view;
  return loaders[view]?view:'home'
}
function load(view,{ahead=false}={}){
  const key=normalize(view);
  // SEC-기능PIN잠금 ②: 잠긴 기능(일기·사진·통화·텔레그램)은 화면 프로그램을 받기 전에 멈춘다 — 잠긴 동안 그 화면의 자료를 불러오지도 그리지도 않는다.
  // 불러온 것으로 치지 않으므로 풀린 뒤 다시 부르면 그때 받는다. 판정은 feature-lock.js 한 곳(라우터 go()도 같은 판정으로 잠금 화면으로 보낸다).
  if(window.KPTUFeatureLock?.locked?.(key))return Promise.resolve({ok:false,locked:true,view:key});
  if(loaded.has(key))return Promise.resolve({ok:true,view:key,cached:true});
  if(flights.has(key))return flights.get(key);
  const flight=featureAllowed(key).then(allowed=>{
    if(allowed)return prepare(key).then(()=>loaders[key]());
    if(ahead)return {ok:false,denied:true}; // 미리 열기는 다른 화면으로 보내지 않는다
    return insteadOf(key).then(to=>{window.KPTURouter?.go?.(to,{replaceUrl:true});return {ok:false,denied:true,to}});
  }).then(result=>{
    // 막힌 화면(ok:false, 예: 기능 키 없는 운영자 화면)은 불러온 것으로 치지 않는다 — 다음에 다시 판정.
    if(result&&result.ok===false)return {...result,view:key};
    loaded.add(key);
    // SPEED117(요청 4488): 방금 불러옴 — 이 불러오기 바로 뒤에 이어지는 화면 들어오기(같은 차례의 라우터 go, 약속 줄 안)만 '첫 들어오기'로 본다.
    // 화면 모듈이 불러올 때 막 읽은 자료를 들어오기 새로 고침이 같은 읽기로 한 번 더 보내지 않게 묻는다(justLoaded). 다음 틱이면 지운다 —
    // 미리 불러 둔 화면을 나중에 열 때는 늘 새로 읽는다.
    justLoaded.add(key);setTimeout(()=>justLoaded.delete(key),0);
    window.dispatchEvent(new CustomEvent('kptu:view-loader-ready',{detail:{view:key}}));
    return {...(result||{ok:true}),view:key}
  }).finally(()=>{flights.delete(key);resumeWarm()});
  flights.set(key,flight);
  return flight
}
async function loadAll(){
  for(const view of ['home','basket','calendar','tasks','projects','library','meetings','team'])await load(view);
  // PERF-첫로딩 P5: 'team'은 목록만 기다리므로, 전부 받기에서는 조직 상세 묶음도 받아 둔다.
  await window.KPTUWorkplace?.load?.();
  return true
}
// UI-기다림표시통일 ⑤: 메뉴 화면 프로그램 미리 받기. 앱을 켠 뒤 쉬는 틈에(loader-v2.js) 메뉴 화면의 첫 프로그램과 모양 파일을 받아만 둔다
// (modulepreload·prefetch: 실행·적용하지 않음 → 화면·자료에 영향 없음). 처음 눌러도 '불러오는 중'이 거의 안 보이게 한다. 기기 저장 없이 브라우저 기본 캐시만.
// HWP 편집기(약 20MB)·아스날은 받지 않는다. 주소는 위 화면별 불러오기와 같은 글자(Pages 빌드가 같은 해시 번호를 붙인다).
// PERF-첫로딩 P4: 목록에는 화면 첫 프로그램(뿌리)만 적고, 그 정적 import 사슬은 Pages 빌드가 채운다(/*static-chain*/) — 미리 받은 뒤 눌러도 사슬을 다시 받지 않게.
// S52-08 ①(docs/design/perf-first-load-1107.md 6절): 뿌리에는 위 loaders가 화면이 보이기 전에 기다리는 모듈을 모두 적는다(달력 interactions·mobile-ui·
// day-overflow·persistence, 사업 보고 파일·녹음 초안). 빠지면 첫 클릭 때 그 사슬을 새로 받는다.
const warmModules={
  basket:/*static-chain*/['./basket.js'],
  calendar:/*static-chain*/['./calendar-month-view.js','./calendar-view.js','./calendar-plus.js','./calendar-interactions-v2.js','./calendar-mobile-ui.js','./calendar-day-overflow.js','./calendar-persistence.js'],
  tasks:/*static-chain*/['./project-catalog.js','./organization-order.js','./google-tasks.js'],
  home:/*static-chain*/['./journal.js'],
  weekly:/*static-chain*/['./journal.js'],
  diary:/*static-chain*/['./diary.js'],
  projects:/*static-chain*/['./project-system-v3.js'],
  library:/*static-chain*/['./library-upload.js'],
  // V93-PF1(요청 3880): 사업 관리 첫 그림이 기다리는 묶음(team.js reportKit — 주간 보고 칸·사업영역 칸 부품)과 사업영역 나무(fetchAreaTree)도 뿌리에 적는다.
  // 전에는 이 셋이 import()로만 불려 첫 열기 때 그 사슬(약 10개)을 차례로 받았다(폰에서 4단 줄, 약 0.4초).
  meetings:/*static-chain*/['./team-report-kit.js','./weekly-summary-table.js','./weekly-area-groups.js','./report-places-sheet.js','./task-workflow.js','./meeting-round-detail.js','./meeting-from-files.js'],
  team:/*static-chain*/['./suborganizations.js','./org-groups-drag.js','./org-overview.js','./workplace-detail.js'],
  calls:/*static-chain*/['./call-feed.js'],
  telegram:/*static-chain*/['./telegram-feed.js'],
  photos:/*static-chain*/['./photos.js'],
  habits:/*static-chain*/['./life.js'], wardrobe:/*static-chain*/['./life.js'], plants:/*static-chain*/['./life.js','./life-plants.js'], mind:/*static-chain*/['./life.js','./mind.js'], occasions:/*static-chain*/['./life.js','./occasion-view.js'], goals:/*static-chain*/['./life.js','./goal-view.js'], study:/*static-chain*/['./life.js','./study-view.js'],
  outside:/*static-chain*/['./outside-statements.js','./news-clipping.js','./recs.js'], // recs.js: [읽을 거리]를 누르면 추천부터 열린다(P10, 같은 기능 키)
  files:/*static-chain*/['./files.js'],
  reading:/*static-chain*/['./reading.js']
};
const warmed=new Set();
function hint(rel,path,as){
  const href=new URL(path,location.href).href;
  if(warmed.has(href))return null;
  warmed.add(href);
  const link=document.createElement('link');
  link.rel=rel;link.href=path;if(as)link.as=as;link.dataset.kptuWarm='1';
  document.head.appendChild(link);
  return link
}
// PERF-첫로딩 P5-c(docs/design/first-load.md 11절): 화면마다 차례로 받는다 — 한 화면 사슬을 다 받은(또는 실패한) 뒤 다음 쉬는 틈에 다음 화면.
// 한꺼번에(약 220개) 걸면 폰에서 받기·해석(modulepreload는 받은 뒤 해석까지 함)이 한데 몰려, P5-b로 홈 앞에서 뺀 사업 보고 묶음까지 홈 바로 뒤에서
// 먼저 누를 화면(일정 등)과 다툰다(S48-34 측정: 달력 첫 전환 775 → 1359ms). 순서는 위 목록 그대로(메뉴 순서). 그 화면을 이미 열었으면 건너뛰고,
// 화면을 누르면 prepare가 그 사슬을 바로 받는다(같은 주소는 한 번만).
let warmPaused=null;
function resumeWarm(){if(flights.size||!warmPaused)return;const next=warmPaused;warmPaused=null;idle(next)}
const settled=link=>new Promise(resolve=>{link.addEventListener('load',resolve,{once:true});link.addEventListener('error',resolve,{once:true})});
const idle=fn=>window.requestIdleCallback?window.requestIdleCallback(fn,{timeout:2000}):setTimeout(fn,50);
function warm(){
  if(navigator.connection?.saveData)return false;
  const have=new Set([...document.querySelectorAll('link[rel="stylesheet"]')].map(link=>link.href));
  const queue=[];
  const next=()=>{
    while(queue.length){
      // S52-08 ①: 화면을 부르는 중이면(누른 화면의 받기·실행) 다음 화면 미리 받기를 걸지 않고, 다 부른 뒤 쉬는 틈에 잇는다.
      if(flights.size){warmPaused=next;return}
      const [view,paths]=queue.shift();
      if(loaded.has(view))continue;
      const links=paths.map(path=>hint('modulepreload',path)).filter(Boolean);
      for(const path of routeStyles[view]||[])if(!have.has(new URL(path,location.href).href))hint('prefetch',path,'style');
      if(!links.length)continue;
      void Promise.all(links.map(settled)).then(()=>idle(next));
      return;
    }
  };
  // 운영자 화면 막기(VIEW_FEATURES): 기능 키가 없는 계정은 운영자 화면을 미리 받지 않는다 — 기능 답을 본 뒤 받을 목록을 정한다(순서는 위 목록 그대로).
  const views=Object.keys(warmModules);
  void Promise.all(views.map(featureAllowed)).then(allowed=>{queue.push(...views.filter((_,i)=>allowed[i]).map(view=>[view,warmModules[view]]));next()});
  return true
}
// PERF-첫로딩 P5-c: 화면 안에서 뒤늦게 부르는 묶음(예: 홈의 [주간 정리] 묶음)도 같은 받기 도구로 사슬을 한꺼번에 받아만 둔다.
// 부르는 쪽은 /*static-chain*/ 목록(뿌리만, 빌드가 사슬을 채움)을 넘긴다. 받기만 하고 실행은 부르는 쪽 import() 그대로.
function preload(paths){for(const path of paths||[])hint('modulepreload',path)}
// loading(view): 그 화면 프로그램을 지금 불러오는 중인지(V93-PF1 — 화면 모듈이 '이번 들어오기에 방금 읽었음'을 알아 같은 읽기를 두 번 하지 않게).
// ahead: 미리 열기(open-ahead.mjs)의 문. busy = 부르는 중인 화면들, need = 그 화면의 기능 키.
window.KPTUViewLoader={load,loadAll,prepare,normalize,warm,preload,style,ahead:{load:view=>load(view,{ahead:true}),busy:()=>[...flights.values()],need:view=>VIEW_FEATURES[view]||''},allowed:view=>featureAllowed(normalize(view)),isLoaded:view=>loaded.has(normalize(view)),loading:view=>flights.has(normalize(view)),justLoaded:view=>justLoaded.has(normalize(view))};
// S67-41: 공용 부품(part-styles.js)이 이 도구를 기다리고 있으면 알려 준다.
window.dispatchEvent(new Event('kptu:view-loader-installed'));
})();
