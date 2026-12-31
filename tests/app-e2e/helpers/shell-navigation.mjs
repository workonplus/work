// Click the actual navigation at this width; also supports historical baseline pages.
// UI-PC사이드바: on the PC sidebar (761px~) the home menu is the top line (icon + 홈), not a [data-view="home"] row.
export function navigationButton(page,view){
  const home=view==='home'?',#appView>.app-nav .sidebar-brand:visible':'';
  return page.locator(`.app-nav [data-view="${view}"]:visible,.mobile-tabs [data-view="${view}"]:visible${home}`);
}
// The menu opener at this width: the account trigger (PC frame 761px~, top line right end since UI-상단줄) or the [메뉴] tab (phone, 8-9e-2).
// #mobileMenuOpen (☰) no longer exists in the app (UI-폴드PC틀); it stays here only for the historical baseline pages some specs compare with.
export function accountButton(page){
  return page.locator('#appView>.app-topline [data-account-open]:visible,#mobileMenuOpen:visible,#mobileMenuTab:visible');
}
// UIU3(요청 3638 ① B, 2026-12-10 사용자 결정): 화면 색·메뉴 수정·의견 보내기·앱 정보·가입자 현황·받은 의견은 계정 메뉴가 아니라
// 설정 화면(?view=settings)의 줄이다. MENU-폰막대②(2026-12-11 사용자 가안): PC(761px~)는 오른쪽 위 [계정 ▾] 메뉴의 '설정' 줄([⚙ 설정] 단추 없음),
// 폰은 [메뉴] 창 '설정' 줄 — 사람이 누르는 길 그대로 연다. 설정 화면(locator)을 돌려준다.
export async function openSettings(page){
  const view=page.locator('#settingsView');
  if(await view.isVisible())return view;
  const pc=page.locator('#appView>.app-topline [data-account-open]:visible');
  if(await pc.count()){
    if(!await page.locator('#sidebarAccountPanel:visible').count())await pc.click();
    await page.locator('#sidebarAccountPanel [data-settings-open]').click();
  }else{
    if(!await page.locator('#mobileMenu:not([hidden])').count())await page.locator('#mobileMenuTab').click();
    await page.locator('#mobileMenu [data-settings-open]').click();
  }
  await view.waitFor({state:'visible'});
  return view;
}
/** 설정 화면을 열고 그 줄(선택자)을 누른다. */
export async function clickSettingsRow(page,selector){const view=await openSettings(page);const row=view.locator(selector);await row.click();return row}
// MENU125: 폰에서 하단바 [노트] 칸을 누르고 그 안 읽기 화면으로 가는 길(읽기 화면에 있다가 눌러도 노트를 거쳐 새로 들어간다).
async function openReadFromNote(page,view){
  // 이미 노트 화면이면 다시 누르지 않는다 — 같은 칸을 또 누르면 그 이동이 끝났는지 화면만 보고는 알 수 없어, 바로 다음 이동을 늦게 덮을 수 있다.
  const onNote=()=>page.evaluate(()=>window.KPTURouter?.current==='basket'&&document.querySelector('#basketView:not(.hidden)')?.dataset.kind==='note');
  if(!await onNote()){
    const noteCell=page.locator('.mobile-tabs [data-menu-id="note"]:visible');
    if(await noteCell.count())await noteCell.click();
    else{
      await accountButton(page).click();
      await page.locator('#mobileMenu [data-menu-id="note"]:visible').click();
      await page.locator('#mobileMenu').waitFor({state:'hidden'});
    }
    await page.waitForFunction(()=>window.KPTURouter?.current==='basket'&&document.querySelector('#basketView:not(.hidden)')?.dataset.kind==='note');
  }
  // MENU125b: 노트 화면 아래에도 노트 안 6칸 막대가 선다 — 사람처럼 그 막대 칸으로 간다(막대가 없으면 여기서 멈춰 시험이 잡는다).
  await page.locator('[data-read-bar-item]:visible').first().waitFor();
  return openReadPlace(page,view);
}
// LIFE-일기(요청 5219번): 폰에서 일기로 가는 사람의 길(돌아보기는 읽을 거리 고르기 — P11) — 하단바 [생활](없는 사람은 [일정])을 누르고 그 화면 하위 줄에서 고른다.
export async function openDayView(page,view='diary'){
  const life=page.locator('.mobile-tabs [data-menu-id="life"]:visible');
  const has=await life.count()>0,first=has?'habits':'calendar';
  await (has?life:page.locator('.mobile-tabs [data-mobile-schedule-tab]:visible')).click();
  await page.locator(`#${first}View [data-menu-sub-tabs] [data-view="${view}"]`).click();
  await page.waitForFunction(v=>['lock',v].includes(window.KPTURouter?.current),view);
}
// LOOK-다섯가지 ⑤: 761~1023px 왼쪽 메뉴는 묶음만 보이는 좁은 칸이라 묶음을 누르면 화면이 바뀌지 않고 펼쳐진다. 맨 위 줄 단추로 이름까지 펼치면
// 묶음·줄 모두 누르는 즉시 그 화면으로 간다(사람이 하는 길). 다른 폭과 옛 판(비교용) 화면에서는 아무것도 하지 않는다.
export async function spreadNav(page){
  if(!await page.evaluate(()=>matchMedia('(min-width:761px) and (max-width:1023px)').matches&&!!document.querySelector('#appView:not(.nav-open)>.app-nav [data-menu-id][aria-expanded]')))return;
  await page.locator('#appView>.app-topline [data-nav-toggle]').click();
  await page.locator('#appView.nav-open').waitFor();
}
// 왼쪽 메뉴의 줄·칸 머리를 눌러 그 화면으로 간다(좁은 메뉴면 먼저 펼친다).
export async function navClick(locator){await spreadNav(locator.page());await locator.click();}
export async function clickView(page,view){
  // HOME-업무일지홈: 업무일지는 홈이다(메뉴 [홈]).
  if(view==='journal')view='home';
  // HWP-화면가득: 폰·폴드 폭의 HWP 편집은 화면 가득이라 아래 탭·메뉴가 그려지지 않는다. 사람처럼 [✕]로 먼저 이전 화면에 나온다.
  const hwpClose=page.locator('#hwpView:not(.hidden) #hwpLabClose:visible');
  if(view!=='hwp'&&await hwpClose.count()){
    await hwpClose.click();
    await page.waitForFunction(()=>document.querySelector('#hwpView')?.classList.contains('hidden'));
  }
  await page.waitForFunction(()=>{
    if(!document.querySelector('#appView.kptu-ui-ready'))return false;
    const tabs=document.querySelector('.mobile-tabs');
    return !tabs||getComputedStyle(tabs).display===(innerWidth<=760?'grid':'none');
  });
  if(!['home','basket','calls','telegram','projects','hwp'].includes(view))await spreadNav(page); // 왼쪽 메뉴에 줄이 없는 화면은 펼치지 않는다
  // NAV-조직사업합침(2026-11-28): [사업 관리]·[주간 보고]는 메뉴가 아니라 [조직·사업] 안 큰 탭이다. 이미 [조직·사업] 안(조직 관리·사업 관리·주간 보고)이면
  // 그 화면 탭 줄을 누른다(기록 한 칸). 밖이면 다른 화면의 바로 가기 링크(홈 줄·검색 결과 등)와 같은 한 걸음 길(openView — 처음 받기 기다림 포함, 기록 한 칸)로
  // 연다 — 메뉴 → 탭 두 걸음 길 자체는 tests/app-e2e/nav-org-biz-merge.spec.mjs가 지킨다.
  if(['meetings','weekly'].includes(view)&&!await navigationButton(page,view).count()){
    const here=await page.evaluate(()=>window.KPTURouter?.current);
    const panel={team:'#teamView',meetings:'#meetingsView',weekly:'#homeView'}[here];
    // 이미 그 탭이거나 탭 줄이 위에 뜬 창 밑이면: 옛 메뉴 줄을 다시 누른 것과 같은 길(같은 화면 다시 열기 — 사업영역 관리 창도 닫힘).
    if(!panel||here===view)await page.evaluate(v=>(window.KPTUDeferredFeatures?.openView?.(v)??window.KPTURouter.go(v,{source:'delegated'})),view);
    else await page.locator(`${panel} [data-orgbiz-tabs] [data-view="${view}"]`).click();
    await page.waitForFunction(v=>window.KPTURouter?.current===v&&!document.getElementById((window.KPTURouter.panelOf?.(v)?.id)||(v+'View'))?.classList.contains('hidden'),view);
    return;
  }
  // NAV-프로필안수집(2026-11-29): [통화]는 메뉴·계정 메뉴 줄이 아니라 내 프로필 화면 안 묶음 '소식'의 줄이다.
  // 여기서는 그 줄을 누른 것과 같은 한 걸음 길(openView — 처음 받기 기다림 포함, 기록 한 칸)로 연다(내 프로필 화면의 백업·드라이브 칸까지
  // 매 시험 가짜 서버가 받을 필요가 없게). 내 프로필 → 줄 두 걸음 길 자체는 tests/app-e2e/profile-holds-feeds.spec.mjs가 지키고, 그 길은 openProfileRow.
  // 옛 판 화면(비교용 main 기준 페이지)에는 이 길이 없다 — 새 메뉴 표시([data-menu-id])가 있을 때만.
  // 텔레그램 지난 요약(telegram)은 입구 줄이 없는 화면이라 주소로 연 것과 같은 길로 간다(요청 5420).
  const newMenu=await page.locator('#appView [data-menu-id]').count()>0;
  if(newMenu&&['calls','telegram'].includes(view)){
    if(await page.locator('#mobileMenu:not([hidden])').count())await page.keyboard.press('Escape');
    await page.evaluate(v=>(window.KPTUDeferredFeatures?.openView?.(v)??window.KPTURouter.go(v,{source:'delegated'})),view);
    await page.waitForFunction(v=>window.KPTURouter?.current===v&&!document.getElementById(v+'View')?.classList.contains('hidden'),view);
    return;
  }
  // FILETAB: [드라이브](files)는 폰에서 하단바 [파일] 칸이 첫 탭 [업무 자료]를 열기 때문에 하위 탭 줄로 간다(files:'files').
  // NAV-파일·읽기합침: [업무 자료](library)는 [파일] 아래, [읽을 거리]·[저장한 글]·[아스날]은 [읽기] 아래 하위 줄이다. PC는 왼쪽 메뉴 하위 줄(아래 direct),
  // 폰은 사람처럼 메뉴 칸([파일]·[읽기])을 누른 뒤 그 화면 맨 위 하위 탭 줄을 누른다(이미 그 묶음 화면이면 탭 줄만).
  // NAV-파일안브리핑(2026-11-29): [브리핑 룸](brief)도 [파일] 아래 하위 줄 셋째. 옛 판 화면([메뉴] 창에 브리핑 룸 칸이 있는 main 기준 페이지)은 아래 [메뉴] 창 길 그대로.
  const SUB_GROUP={files:'files',library:'files',brief:'files',outside:'note',recs:'note',reading:'note',arsenal:'note',review:'note',photos:'files'};
  // RLN1(2026-12-10): PC 왼쪽 메뉴 [읽기] 아래 줄은 아래 막대와 같은 [읽을 거리·저장한 글·밑줄·메모] — 전체·아스날·돌아보기는 '읽을 거리' 줄(추천이 열림 — P10) 뒤 제목 고르기.
  // 사람처럼 그 줄(좁은 PC 틀에서 숨은 '읽을 거리' 줄이면 머리 [읽기])을 누르고, 아직 그 화면이 아니면 제목 고르기(openReadPlace).
  const readHead=page.locator('#appView>.app-nav .nav-btn[data-menu-id="note"]:visible');
  if(newMenu&&SUB_GROUP[view]==='note'&&await readHead.count()){
    const row=page.locator(`#appView>.app-nav [data-nav-sub="note"] [data-read-bar-item="${view==='reading'?'saved':'feed'}"]:visible`);
    if(await row.count())await row.click();else await readHead.click();
    await page.waitForFunction(()=>['outside','recs','reading','arsenal','review','lock'].includes(window.KPTURouter?.current));
    if(await page.evaluate(()=>window.KPTURouter?.current)!==view)await openReadPlace(page,view);
    await page.waitForFunction(v=>window.KPTURouter?.current===v&&!document.getElementById(v+'View')?.classList.contains('hidden'),view);
    return;
  }
  const oldBrief=view==='brief'&&await page.locator('#mobileMenu nav [data-view="brief"]').count()>0;
  if(newMenu&&SUB_GROUP[view]&&!oldBrief&&!await navigationButton(page,view).count()){
    const tab=()=>page.locator(`#appView [data-menu-sub-tabs] [data-view="${view}"]:visible`);
    // RTB2(2026-12-10): [읽기] 칸은 맨 위 하위 탭 줄 대신 아래 막대·제목 고르기(openReadPlace). 그 칸 화면에 이미 있으면 그 길로 바로.
    // MENU125b: 읽을 거리·저장한 글은 [노트] 칸 안 칸이다 — 폰은 [노트] 칸을 누른 뒤 아래 막대·제목 고르기(openReadPlace).
    if(SUB_GROUP[view]==='note'){
      const inNote=await page.evaluate(()=>['basket','outside','recs','reading','arsenal','review'].includes(window.KPTURouter?.current));
      if(inNote&&await page.locator('[data-read-bar-item]:visible').count())await openReadPlace(page,view);
      else await openReadFromNote(page,view);
      await page.waitForFunction(v=>window.KPTURouter?.current===v&&!document.getElementById(v+'View')?.classList.contains('hidden'),view);
      return;
    }
    if(!await tab().count()){
      const cell=page.locator(`.mobile-tabs [data-menu-id="${SUB_GROUP[view]}"]:visible`);
      if(await cell.count())await cell.click();
      else{
        await accountButton(page).click();
        await page.locator(`#mobileMenu [data-menu-id="${SUB_GROUP[view]}"]:visible`).click();
        await page.locator('#mobileMenu').waitFor({state:'hidden'});
      }
      await page.waitForFunction(g=>({files:['files','library','brief','photos']})[g].includes(window.KPTURouter?.current),SUB_GROUP[view]);
    }
    if(await page.evaluate(()=>window.KPTURouter?.current)!==view){
      await tab().click();
    }
    await page.waitForFunction(v=>window.KPTURouter?.current===v&&!document.getElementById(v+'View')?.classList.contains('hidden'),view);
    return;
  }
  // NAV-잊지말기메뉴뺌(2026-11-30): [잊지 말기]는 메뉴 칸이 아니다. 홈 '잊지 말기 n ›' 줄을 누른 것과 같은 한 걸음 길로 연다(basket-kind.mjs openForget).
  // 옛 판 화면(메뉴 칸이 있는 기준 페이지)은 아래 그 칸.
  if(view==='basket'&&!await page.locator('#appView>.app-nav [data-view="basket"],#appView .mobile-tabs [data-view="basket"],#mobileMenu nav [data-view="basket"]').count()){
    const {openForget}=await import('./basket-kind.mjs');
    await openForget(page);
    return;
  }
  const direct=navigationButton(page,view);
  if(await direct.count()){
    await direct.click();
    return;
  }
  // S71-61 HWP-노트안으로: [HWP 편집] 메뉴가 없다. 사람처럼 노트 화면 ⋯ → [HWP 편집]으로 연다(노트 › HWP 편집).
  if(view==='hwp'){await openHwpFromNote(page);return}
  // MTG-프로젝트합치기 3단계: [프로젝트] 메뉴가 없다. 사업영역 관리(라우터 이름 projects)는 사람처럼 사업 보고 ⋯ → [사업영역 관리]로 연다.
  if(view==='projects'){
    // MTG-프로젝트합치기 ①: 사업영역 관리는 사업 보고 위 창. 이미 떠 있으면(새로고침으로 다시 뜬 창 등) 그대로 둔다.
    if(await page.locator('#areaWindow:not(.hidden)').count())return;
    await clickView(page,'meetings');
    // ⋯ 안 [사업영역 관리]의 처리기는 사업 보고 화면 모듈(team.js)이 붙이므로, 그 화면이 다 뜬 뒤에 누른다.
    await page.waitForFunction(()=>!document.querySelector('#meetingsView')?.classList.contains('hidden')&&window.KPTUViewLoader?.isLoaded?.('meetings')!==false);
    await page.locator('#newMeetingBtn:visible').click(); // BIZ-머리한줄: 사업영역 관리는 [+] 메뉴 구분선 아래
    await page.locator('#bizAddMenu [data-report-areas]:visible').click();
    return;
  }
  // Phone (8-9e-2): the [일정] tab always opens 달력 (UI-일정탭달력기본); [달력 | 할 일] on top switches.
  const schedule=page.locator('.mobile-tabs [data-mobile-schedule-tab]:visible');
  if(['calendar','tasks'].includes(view)&&await schedule.count()){
    await schedule.click();
    await page.locator(`#calendarView [data-menu-sub-tabs] [data-view="${view}"]`).click();
    return;
  }
  // LIFE-일기(요청 5219번): 일기는 [생활](없으면 [일정]) 칸의 하위 줄이다.
  if(view==='diary'&&await schedule.count()){await openDayView(page,view);return}
  await accountButton(page).click();
  const drawerButton=page.locator(`#mobileMenu [data-view="${view}"]:visible`);
  await drawerButton.click();
  // S68-37: 새 계정 기본 하단바에서 빠진 화면(조직·사업 관리 등)은 [메뉴] 창으로 연다. 사람처럼 창이 다 닫힌 뒤 다음 조작을 한다
  // (창을 닫으며 지우는 방문 기록 한 칸이 그 사이 연 작은 창을 같이 닫지 않게).
  await page.locator('#mobileMenu').waitFor({state:'hidden'});
}

// S71-61 HWP-노트안으로: 노트 화면(하단바·왼쪽 메뉴의 [노트], 없으면 [메뉴] 창) → 노트 화면 빈 곳 메뉴(V91-NM1: 머리 ⋯ 없음 — 우클릭·꾹 누르기) → [HWP 편집].
export async function openHwpFromNote(page){
  const {chooseBasketKind}=await import('./basket-kind.mjs');
  const {openNoteBlankMenu}=await import('./note-blank-menu.mjs');
  if(await page.evaluate(()=>window.KPTURouter?.current!=='basket'||document.querySelector('#basketView')?.dataset.kind!=='note'))await chooseBasketKind(page,'note');
  const item=page.locator('#noteDocMenu:not([hidden]) [data-nx-hwp]');
  await openNoteBlankMenu(page);
  await item.click();
  await page.waitForFunction(()=>!document.querySelector('#hwpView')?.classList.contains('hidden'));
}

// NAV-파일·읽기합침(2026-11-29): 폰 [메뉴] 창이 열린 채에서 [읽기]·[파일] 안 하위 화면으로 가는 사람의 길 — 창의 칸([읽기]·[파일])을 누르고,
// 그 칸이 연 첫 화면이 원하는 화면이 아니면 화면 맨 위 하위 탭 줄을 누른다. 옛 [저장한 글]·[읽을 거리]·[아스날]·[자료실] 칸을 바로 누르던 시험이 쓴다.
export async function clickSheetSub(page,view){
  const group={library:'files',files:'files',photos:'files',outside:'note',recs:'note',reading:'note',arsenal:'note'}[view];
  if(group==='note'){ // MENU125: 읽기 화면은 [노트] 칸 안 — 창을 닫고 [노트] 칸부터 누른다
    if(await page.locator('#mobileMenu:not([hidden])').count()){await page.keyboard.press('Escape');await page.locator('#mobileMenu').waitFor({state:'hidden'});}
    await openReadFromNote(page,view);
    await page.waitForFunction(v=>window.KPTURouter?.current===v&&!document.getElementById(v+'View')?.classList.contains('hidden'),view);
    return;
  }
  // 칸이 여는 화면은 그 칸의 data-view(menu-layout.js가 viewOf로 적음)다. 그 화면이 열릴 때까지 기다린다 — '묶음 안 어느 화면'만 기다리면
  // 이미 그 묶음의 다른 화면(예: 저장한 글)에 있을 때 이동이 끝나기 전에 통과해, 사라지는 앞 화면의 하위 탭을 누르려다 멈췄다.
  // MENU-폰막대(요청 4123번, 2026-12-11): 폰 메뉴 칸은 모두 하단바라 [메뉴] 창에 칸이 없다. 창이 열려 있으면 사람처럼 닫고 하단바 칸을 누른다
  // (옛 판 화면처럼 창에 칸이 있으면 그 칸).
  const inSheet=page.locator(`#mobileMenu nav button[data-menu-id="${group}"]:visible`);
  let cell=inSheet;
  if(!await inSheet.count()){
    if(await page.locator('#mobileMenu:not([hidden])').count()){await page.keyboard.press('Escape');await page.locator('#mobileMenu').waitFor({state:'hidden'});}
    cell=page.locator(`#appView .mobile-tabs [data-menu-id="${group}"]:visible`);
  }
  const first=group==='note'?'basket':await cell.getAttribute('data-view');
  await cell.click();
  await page.waitForFunction(v=>window.KPTURouter?.current===v&&!document.getElementById(v+'View')?.classList.contains('hidden')&&document.querySelector('#mobileMenu')?.hidden!==false,first);
  if(first!==view){
    if(group==='note')await openReadPlace(page,view);
    else await page.locator(`#${first}View [data-menu-sub-tabs] [data-view="${view}"]`).click();
  }
  await page.waitForFunction(v=>window.KPTURouter?.current===v,view);
}

// RTB2(2026-12-10 사용자 결정, 요청 3992): [읽기] 칸 안에서 다른 화면으로 가는 사람의 길 — 맨 위 하위 탭 줄은 없고,
// 저장한 글은 아래 막대 [저장한 글], 읽을 거리 칸(전체·추천·아스날·돌아보기)은 아래 막대 [읽을 거리](추천이 열린다 — P10) → 머리 제목 '읽을 거리 ▾' 고르기 창.
// 폰은 앱 머리 이름 칸의 제목 단추, PC 틀은 맨 위 위치 줄의 제목 단추를 누른다(보이는 것 하나).
export async function openReadPlace(page,view){
  // RBP1(2026-12-10): 아래 막대는 폰 틀(760px 이하)에만 있다. PC 틀은 같은 칸(data-read-bar-item)이 왼쪽 [읽기] 아래 줄이고,
  // 좁은 PC 틀(884)에서 안 보이는 첫 줄 '읽을 거리'는 칸 머리 [읽기]가 맡는다.
  const phone=(page.viewportSize()?.width??0)<=760, bar=page.locator('[data-read-bar]:visible');
  const item=id=>page.locator(`[data-read-bar-item="${id}"]:visible`);
  // 좁은 폰에서 글을 열어 둔 화면에는 막대가 없다(목록 대신 상세 한 칸) — 사람처럼 글 머리 [‹ 목록으로]로 목록에 돌아온 뒤 누른다.
  if(phone&&!(await bar.count())){await page.locator('#outsideRoot [data-nd-close]:visible, #readingView [data-rd-back]:visible').first().click();await bar.first().waitFor()}
  if(view==='reading'){await item('saved').click();await page.waitForFunction(()=>window.KPTURouter?.current==='reading');return}
  const cur=await page.evaluate(()=>window.KPTURouter?.current);
  if(!['outside','recs','arsenal','review'].includes(cur)){
    if(!phone)await spreadNav(page);
    if(await item('feed').count())await item('feed').click();else await page.locator('#appView>.app-nav .nav-btn[data-menu-id="note"]:visible').click();
    await page.waitForFunction(()=>['outside','recs','arsenal','review'].includes(window.KPTURouter?.current));
  }
  if(await page.evaluate(()=>window.KPTURouter?.current)===view)return;
  await pickRead(page,view);
  await page.waitForFunction(v=>window.KPTURouter?.current===v,view);
}
// 머리 제목 '읽을 거리 ▾' 고르기 창 [전체 · 추천 · 아스날 · 돌아보기]에서 한 칸을 누른다(보고 있는 칸이어도 누른다 — 돌아보기는 또 누르면 이번 주).
export async function pickRead(page,view){
  await page.locator('[data-read-pick]:visible').click();
  await page.locator(`#readPickMenu [data-read-pick-view="${view}"]`).click();
}

// NAV-파일·읽기합침: 폰 [메뉴] 창이 열린 채 옛 메뉴 칸 이름으로 화면을 여는 시험의 한 길. 옛 칸(저장한 글·읽을 거리·아스날·자료실)은 [읽기]·[파일] 칸 → 하위 탭,
// 통화는 창을 닫고 내 프로필 줄과 같은 한 걸음 길(clickView), 나머지는 창의 그 이름 칸.
export async function clickSheetItem(page,name){
  const sub={'저장한 글':'reading','읽을 거리':'outside','아스날':'arsenal','자료실':'library','업무 자료':'library'}[name];
  if(sub)return clickSheetSub(page,sub);
  const acct={'통화':'calls'}[name];
  if(acct){await page.keyboard.press('Escape');await page.locator('#mobileMenu').waitFor({state:'hidden'});return clickView(page,acct);}
  await page.locator('#mobileMenu nav button:visible',{hasText:name}).click();
}

// NAV-프로필안수집: 내 프로필 화면 '기록' 묶음의 줄([통화 ›])로 그 화면을 여는 사람의 길. 이미 내 프로필 첫 화면이면 줄만 누른다.
export async function openProfileRow(page,view){
  const row=page.locator(`#psRoot [data-ps-goto="${view}"]`);
  if(!await row.isVisible().catch(()=>false)){
    await accountButton(page).click();
    await page.locator('[data-profile-open]:visible').first().click();
    if(await page.locator('#mobileMenu').count())await page.locator('#mobileMenu').waitFor({state:'hidden'});
  }
  await row.click();
  await page.waitForFunction(v=>window.KPTURouter?.current===v&&!document.getElementById(v+'View')?.classList.contains('hidden'),view);
}
