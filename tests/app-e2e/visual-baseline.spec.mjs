// DESIGN-검증하네스 ③(S73-04, 2026-11-27 사용자 요청): 주요 화면 20개 × PC 1280·폰 412 기준 사진.
// 왜: 화면 시험이 모두 동작만 확인해, 한 화면(공용 CSS·공용 부품)을 고치면 다른 화면이 틀어져도 못 잡았다.
// 무엇을 고정하나: 시각(Date — openHome이 2026-10-06 10:00 KST로 멈춤), 시간대(Asia/Seoul)·언어(ko-KR), 글꼴(저장소 안 Noto Sans KR 두 굵기),
// 애니메이션·전환·깜박이는 커서 끔(toHaveScreenshot 기본 + 아래 CSS), 자료(가짜 서버 openHome — 운영 서버는 부르지 않는다).
// 흔들리면 화면을 빼지 않고 원인(날짜·글꼴·늦게 오는 자료)을 고정한다(AGENTS.md 9절: 재시도·대기 늘리기·skip 금지).
// 기준 사진: tests/app-e2e/visual-baseline.spec.mjs-snapshots/ (CI 리눅스에서 만든 것). 갱신 방법은 docs/visual-baseline.md.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {clickView,accountButton,openSettings,clickSettingsRow} from './helpers/shell-navigation.mjs';
import {chooseBasketKind} from './helpers/basket-kind.mjs';
import {testOrigin} from './helpers/test-origin.mjs';
import {SB,libDoc,libFolder} from './helpers/library-folder-server.mjs';
import {repeatServer} from './helpers/repeat-server.mjs';
import {habitViewFixture,HV_NOW,farSession} from './helpers/habit-view-fixture.mjs';
import {installTgServer,openTgDay,telegramRows} from './helpers/tg-room-day-server.mjs';
import {finger,fingerIfPhone} from './helpers/finger.mjs';

test.use({timezoneId:'Asia/Seoul',locale:'ko-KR'});

const FONT_DIR=`${testOrigin}/app/hwp-lab/rhwp-0.8.7/studio/fonts`;
// 글꼴 고정: 기기마다 다른 시스템 글꼴 대신 저장소 안 글꼴 파일 하나로 모든 글자를 그린다(그림 글자 ⋯·이모지는 그 OS 글꼴로 떨어진다 — CI 같은 판).
// 애니메이션·전환 끔, 입력 커서 숨김, 스크롤 막대 숨김(폭은 그대로 두지 않으면 기기별로 달라짐).
const FREEZE_CSS=`
@font-face{font-family:"VB Noto";src:url("${FONT_DIR}/NotoSansKR-Regular.woff2") format("woff2");font-weight:100 599;font-display:block}
@font-face{font-family:"VB Noto";src:url("${FONT_DIR}/NotoSansKR-Bold.woff2") format("woff2");font-weight:600 900;font-display:block}
*,*::before,*::after{font-family:"VB Noto",sans-serif!important;animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}
::-webkit-scrollbar{width:0!important;height:0!important}
`;
async function freeze(page){
  await page.addInitScript(css=>{
    const put=()=>{if(document.getElementById('vb-freeze'))return;const s=document.createElement('style');s.id='vb-freeze';s.textContent=css;(document.head||document.documentElement).appendChild(s)};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',put,{once:true});else put();
  },FREEZE_CSS);
}

// 자료실은 빈 목록이면 모양을 볼 것이 없어 지어낸 자료 6개·폴더 2개를 둔다(날짜 고정). 홈 주간 보고 재료(분류 주간보고) 읽기는 openHome 것 그대로.
async function libraryData(page){
  const docs=[libDoc('d1','p',{workspace_id:'w',title:'가상 정책 검토안',category:'정책자료'}),libDoc('d2','p',{workspace_id:'w',title:'가상 회의 자료',category:'회의자료',file_name:'d2.hwp'}),
    libDoc('d3','child',{workspace_id:'w',title:'가상 설명 자료',category:'기타',file_name:'d3.docx'}),libDoc('d4',null,{workspace_id:'w',title:'가상 보도자료',category:'성명·보도자료'}),
    libDoc('d5','p',{workspace_id:'w',title:'가상 통계표',category:'정책자료',file_name:'d5.xlsx'}),libDoc('d6',null,{workspace_id:'w',title:'가상 사진 묶음',category:'기타',file_name:'d6.zip'})];
  const folders=[libFolder('f1','p',{name:'가상 폴더 1',workspace_id:'w',created_at:'2026-10-01T00:00:00Z'}),libFolder('f2','p',{name:'가상 폴더 2',sort_order:2048,workspace_id:'w',created_at:'2026-10-01T00:00:00Z'})];
  const ok=(route,data)=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  await page.route(`${SB}/rest/v1/app_documents**`,route=>{
    const u=new URL(route.request().url());
    if(route.request().method()!=='GET'||u.searchParams.get('category')||u.searchParams.get('id'))return route.fallback();
    return ok(route,docs);
  });
  await page.route(`${SB}/rest/v1/app_library_folders**`,route=>route.request().method()==='GET'?ok(route,folders):route.fallback());
  await page.route(`${SB}/rest/v1/app_library_folder_items**`,route=>route.request().method()==='GET'?ok(route,[{workspace_id:'w',document_id:'d1',folder_id:'f1'}]):route.fallback());
}
// 아스날 화면은 실제 경기 자료(app/arsenal/matches.js)를 읽어, 경기 기록이 늘 때마다 기준 사진이 달라졌다(main 시험 깨짐).
// 그래서 자료 파일 요청만 지어낸 고정 자료(가상 팀·가상 선수 없음, 날짜 고정)로 바꾼다. 앞으로 실제 기록이 늘어도 사진은 그대로다.
const ARSENAL_FAKE=(()=>{
  const teams=['가상 FC 가','가상 FC 나','가상 FC 다','가상 FC 라','가상 FC 마','가상 FC 바','가상 FC 사','가상 FC 아'];
  const scores=[[2,0],[1,1],[0,1],[3,2],[1,0],[2,2],[0,0],[4,1]];
  const past=teams.map((t,i)=>{
    const [h,a]=scores[i],home=i%2===0,gf=home?h:a,ga=home?a:h,day=String(28-i*3).padStart(2,'0');
    return {id:`2026-09-${day}-fake-${i}`,date:`2026-09-${day}`,season:'2026-27',competition:i%3===2?'UEFA Champions League':'Premier League',round:`${i+1}R`,venue:home?'가상 홈 경기장':'가상 원정 경기장',
      home:home?'아스날':t,away:home?t:'아스날',homeScore:h,awayScore:a,result:gf>ga?'승':gf<ga?'패':'무',
      title:`${home?'아스날':t} ${h}-${a} ${home?t:'아스날'}`,subtitle:'가상 경기 기록 줄(시험용)',verdict:'시험용으로 지어낸 경기 평가 글입니다.',summary:['시험용 요약 첫째 줄.','시험용 요약 둘째 줄.'],decisive:['시험용 승부처 한 줄.']};
  });
  const up=[{id:'2026-10-09-fake-up-1',upcoming:true,date:'2026-10-10',kickoff:'01:30',season:'2026-27',competition:'Premier League',round:'9R',venue:'가상 경기장',home:'가상 FC 자',away:'아스날'},
    {id:'2026-10-16-fake-up-2',upcoming:true,date:'2026-10-17',kickoff:'05:00',season:'2026-27',competition:'UEFA Champions League',round:'League Phase MD3',venue:'가상 홈 경기장',home:'아스날',away:'가상 FC 차'}];
  return `window.ARSENAL_MATCHES = ${JSON.stringify([...up,...past])};\n`;
})();
async function arsenalData(page){
  await page.route('**/arsenal/matches.js',route=>route.fulfill({status:200,contentType:'application/javascript',body:ARSENAL_FAKE}));
}
async function openDiary(page){
  await clickView(page,'diary'); // 폰: [생활] 칸 → 하위 줄. PC: 왼쪽 메뉴 줄.
}
// 텔레그램 지난 요약(요청 5420): 메뉴 없이 다른 화면의 줄로만 열리므로 지어낸 요약 하루를 그 길로 연다.
async function tgData(page){
  for(const t of ['app_tg_senders','app_tg_day_senders'])await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/'+t,r=>r.fulfill({json:[]}));
  await installTgServer(page,{items:telegramRows()});
}
const panel=sel=>page=>expect(page.locator(sel)).toBeVisible({timeout:20000});
const go=view=>async page=>{await clickView(page,view)};
// UIU3(요청 3638 ① B): 메뉴 수정은 설정 화면(?view=settings) 줄이다(PC 오른쪽 위 [⚙ 설정], 폰 [메뉴] 창 '설정').
async function openMenuEdit(page){
  await clickSettingsRow(page,'[data-menu-edit-open]');
}
async function openProfile(page){
  const phone=(page.viewportSize()?.width||0)<=760;
  await accountButton(page).click();
  const box=page.locator(phone?'#mobileMenu':'#sidebarAccountPanel');
  await expect(box).toBeVisible();
  await box.locator('[data-profile-open]').click();
}

// 화면 표: 이름(사진 파일 이름), 여는 법, 다 열렸다고 볼 곳. 고른 이유는 docs/visual-baseline.md 표.
export const SCREENS=[
  {name:'home',open:async()=>{},ready:'#homeView'},
  {name:'calendar',open:go('calendar'),ready:'#calendarView'},
  {name:'tasks',open:go('tasks'),ready:'#tasksView'},
  {name:'diary',open:openDiary,ready:'#diaryView'},
  {name:'note',open:page=>chooseBasketKind(page,'note'),ready:'#basketView[data-kind="note"]'},
  {name:'forget',open:page=>chooseBasketKind(page,'basket'),ready:'#basketView[data-kind="memo"]'},
  {name:'library',open:go('library'),ready:'#libraryView',data:libraryData},
  {name:'photos',open:go('photos'),ready:'#photosView'},
  {name:'files',open:go('files'),ready:'#filesView'},
  {name:'reading',open:go('reading'),ready:'#readingView'},
  {name:'team',open:go('team'),ready:'#teamView'},
  {name:'reports',open:go('meetings'),ready:'#meetingsView'},
  {name:'areas',open:go('projects'),ready:'#areaWindow'},
  {name:'news',open:go('outside'),ready:'#outsideView'},
  {name:'calls',open:go('calls'),ready:'#callsView'},
  {name:'telegram',data:tgData,open:page=>openTgDay(page,'room-a','2026-10-06'),ready:'#tgDetail [data-tg-daybox]'},
  {name:'arsenal',open:go('arsenal'),ready:'#arsenalView',data:arsenalData},
  {name:'profile',open:openProfile,ready:'#profileView'},
  {name:'settings',open:page=>openSettings(page),ready:'#settingsView'}, // UIU3(요청 3638 ① B): 설정 화면(전체 화면 줄 목록)
  {name:'menu-edit',open:openMenuEdit,ready:'#menuEditModal'},
  // HABITAPPLY(확정 시안 docs/design/approved/habit-view.html): 홈 › 습관 시트 카드 목록(시안과 같은 가짜 자료, 시계 2026-12-15). 시안과 요소별 비교는 habit-view-match.spec.mjs.
  {name:'habit',home:{repeatLine:true,now:HV_NOW},data:async page=>{await repeatServer(page,habitViewFixture()).install();await farSession(page);},
    open:async page=>{await page.locator('#journalRoot [data-journal-repeat] [data-repeat-open]').click();},ready:'[data-repeat-sheet] .hv-cards'},
];
const WIDTHS=[{tag:'pc',width:1280,height:800},{tag:'phone',width:412,height:915}];

for(const {tag,width,height} of WIDTHS){
  for(const screen of SCREENS){
    test(`기준 사진 ${screen.name} (${tag} ${width}px)`,async({page})=>{
      test.setTimeout(90000);
      await page.setViewportSize({width,height});
      // S73-137(C11): 폰 사진은 실제 폰처럼 손가락 기기로 찍는다 — 마우스로 연 412px 창은 '좁은 PC 창'이라 줄 ⋯가 없다(로컬 비교: 손가락으로 바꿔도 다른 폰 사진 19장은 그대로, 업무 자료만 ⋯가 돌아옴).
      await fingerIfPhone(page,width);
      await freeze(page);
      await openHome(page,{...(screen.home||{}),beforeLoad:screen.data?()=>screen.data(page):null});
      await screen.open(page);
      await panel(screen.ready)(page);
      await page.evaluate(()=>document.fonts.ready);
      await page.waitForLoadState('networkidle');
      await page.mouse.move(0,0);
      await expect(page).toHaveScreenshot(`${screen.name}-${tag}.png`,{animations:'disabled',caret:'hide',timeout:15000});
    });
  }
}

// HOME-오늘한장 TODAY-1(요청 #4215, 설계 docs/design/today-sheet.md 7절): 홈은 폴드 펼침(884px, 손가락 기기) 두 단 사진도 지킨다 —
// 왼쪽 칸 [일정 → 오늘 한 장(기억할 것·못 한 것·잊지 말기) → 할 일], 오른쪽 [오늘 한 일]. 다른 화면과 같은 여는 법·같은 고정값.
// 사진 이름은 home-fold. 갱신 도우미의 'fold' 이름 고르기는 712px 제목만 고르므로 이 사진은 이름을 비우고(그 PR에서 다르거나 없던 사진) 갱신한다.
test('기준 사진 home (fold 884px)',async({page})=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:884,height:1104});
  await finger(page);
  await freeze(page);
  await openHome(page);
  await panel('#homeView')(page);
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForLoadState('networkidle');
  await page.mouse.move(0,0);
  await expect(page).toHaveScreenshot('home-fold.png',{animations:'disabled',caret:'hide',timeout:15000});
});
