(()=>{
  if(window.KPTURouter)return;
  const hooks=new Map();
  const VIEW_PARAM='view';
  const NAV_ALIAS={messages:'home',myspace:'home'};
  // Retired addresses that now open another view (HWP 편집기 시험판 ?view=hwp-lab → ?view=hwp).
  // MTG-프로젝트합치기 ①: 사업영역 관리(옛 ?view=projects)는 화면이 아니라 사업 보고 위의 창이다. go('projects')·옛 주소는 사업 보고를 열고
  // kptu:view-changed의 detail.areas로 창(area-window.js)을 띄운다.
  // HOME-업무일지홈: 업무일지 화면이 홈이다(#homeView, 라우터 이름 home). 옛 ?view=journal·go('journal')은 홈을 연다(날짜 주소 day는 그대로).
  // OUTSIDE-글상세·관심환류 ③ → S51-17 NEWS P5: News 화면(#outsideView, 라우터 이름 outside)의 주소는 ?view=news다(아래 URL_NAME).
  // 옛 ?view=outside·?view=now와 go('news')도 같은 화면을 연다(주소는 ?view=news로 고쳐 쓴다). 탭은 화면이 정한다(마지막 탭).
  // NOTE-게시 ③: 옛 [공유 페이지] 화면(?view=pages, go('pages'))은 없앴다 — 노트(정리함의 노트 쪽, ALIAS_SUB)를 연다. 주소는 ?view=basket&pane=note로 고쳐 쓴다.
  // HELP-쓰는법삭제(2026-12-08 사용자 요청 "모든 메뉴의 쓰는 법을 없애고 본문도 삭제"): 쓰는 법 화면은 없앴다. 옛 ?view=help·go('help')는 홈을 연다.
  // LEDGER-화면에서빼기(2026-11-25 사용자 결정): 원장 화면은 없앴다. 옛 ?view=ledger·go('ledger')는 홈을 연다.
  // ORG-참고묶음삭제(S71-22, 2026-11-26 사용자 "참고 묶음 기능 삭제 안씀"): 참고 묶음 화면은 없앴다. 옛 ?view=reference·go('reference')는 조직 관리를 연다.
  // UPDATE-기록숨김(2026-11-28 사용자 결정 "업데이트 기록 별도로 불필요. 업데이트 소식이면 족함. 일단 숨겨놔요"): 운영자 '업데이트 기록' 화면 입구를 뺐다.
  //   옛 ?view=updates·go('updates')는 홈을 연다. 화면 코드(release-notes-ui.js)·서버·기록 파일·자동 보내기는 그대로다.
  //   다시 켤 때: 아래와 view-loader.js VIEW_ALIAS의 updates:'home'을 지우고 topbar-actions.js의 UPDATES_LOG_ENTRY를 true로.
  // 생활 [준비] 칸은 없앴다(2027-01-01 사용자 결정). 옛 ?view=goals·go('goals')는 [생활]의 첫 칸(습관)을 연다(?goal=은 아래 옛 자리 칸).
  const VIEW_ALIAS={updates:'home',goals:'habits',help:'home',ledger:'home',reference:'team','hwp-lab':'hwp',reports:'meetings',media:'library',projects:'meetings',news:'outside',now:'outside',journal:'home',pages:'basket',brief:'files'};
  // V93-FT1(2026-12-09 사용자 결정 "자료요약 탭은 파일 메뉴 안에서 삭제"): 옛 [브리핑 룸]·[자료 요약] 주소(?view=brief)는 [파일] 화면을 연다(SUMMARY-자료요약노트 ③에서는 노트 '자료 요약' 폴더였다).
  //   노트의 '자료 요약' 폴더는 노트 화면 폴더 목록에 그대로 있다.
  const ALIAS_SUB={pages:'note'};
  // PRESS-자료실편입: 옛 ?view=media(성명·보도자료 메뉴)는 자료실을 종류 '성명·보도자료' 하나만 켠 모아보기로 연다.
  // 옛 주소가 가리킨 화면에 한 번만 건네는 요청이고(takeEntry), 거르는 일은 자료실이 한다. 새 저장소 없음.
  const ALIAS_ENTRY={media:{view:'library',category:'성명·보도자료'}};
  let entryRequest=null;
  const noteAlias=raw=>{const entry=ALIAS_ENTRY[raw];if(entry)entryRequest={...entry,at:Date.now()}};
  const takeEntry=view=>{const request=entryRequest;entryRequest=null;return request&&request.view===view&&Date.now()-request.at<60000?{category:request.category,tab:request.tab}:null};
  // MTG-사업보고: the 회의 screen (#meetingsView) is written as ?view=reports in the address; the old ?view=meetings still opens it.
  // S51-17 NEWS P5: the News screen (#outsideView) is written as ?view=news; the old ?view=outside still opens it.
  const URL_NAME={meetings:'reports',outside:'news'};
  // NAV-조직사업합침(2026-11-28 사용자 결정): [조직·사업] 메뉴의 세 번째 큰 탭 [주간 보고](라우터 이름 weekly, 주소 ?view=weekly)는
  // 업무일지 칸(#homeView · journal.js #journalRoot)의 주간 쪽을 그대로 쓴다 — 화면 이름은 따로, 그리는 칸과 주인(journal.js)은 하나.
  // 화면 → 칸이 다른 것은 이 표뿐이다(나머지는 '<이름>View'). 옛 홈 주간 주소(?view=home&mode=week·?mode=week)는 weekly로 연다(viewFromUrl).
  const PANEL_OF={weekly:'home'};
  const panelOf=view=>view?document.getElementById((PANEL_OF[view]||view)+'View'):null;
  const urlName=view=>URL_NAME[view]||view;
  // A screen's own sides that are not screens are written to the address as one more parameter (?view=basket&pane=note), like the 일정
  // sub screens are written as their own ?view=. The default side has no parameter. BASKET-정리함한화면: the old ?pane=todo still arrives
  // (old bookmarks) and the 정리함 opens at its '챙길 것' box, then drops it from the address.
  // The router owns the address and the history entries of it; the screen (basket.js) owns what is drawn and is told through the view hook
  // (detail.sub) and, for a back/forward step inside the same screen, kptu:sub-changed.
  // NAV-새로고침제자리: [노트] is a side of the same screen too (?view=basket&pane=note), so a reload on the note side stays there.
  // S71-36 PROFILE-설정화면: 내 프로필·설정의 장(이름·내 기록 백업 … / 홈 칸·알림 설정 …)도 한 겹 아래 쪽이다(?view=settings&pane=push). 뒤로가기 = 그 첫 화면.
  const SUB_PARAMS={basket:{param:'pane',values:['todo','family','note']},profile:{param:'pane',values:['name','backup','status','account']},settings:{param:'pane',values:['home','edit','push','phone','drive','mcp','tgbot','tgsend','tgroom','weekly','icon']}};
  // 요청 5505번(2026-12-31 사용자 결정): 내 프로필에서 설정으로 옮긴 장. 옛 주소(?view=profile&pane=push)·옛 부름(go('profile',{sub:'push'}))은 설정의 같은 장을 연다.
  // 옛 이름을 새 자리로 바꾸는 표는 여기 하나다(placeOf — go·openFrom·legacyAddress·phone-reopen.js가 함께 쓴다).
  const MOVED_SUB={profile:{view:'settings',subs:['home','edit','push','drive','mcp','tgsend','tgbot','tgroom','weekly']}};
  const placeOf=(view,sub)=>MOVED_SUB[view]?.subs.includes(sub)?{view:MOVED_SUB[view].view,sub}:{view,sub};
  // NAV-새로고침제자리: the place inside a screen (an open note, the folder entered, the day picked) is written to the address as
  // the screen's own parameters, so a reload (pull-to-refresh) opens the same place. Each screen lists its keys here and writes them
  // with setPlace (replaceState: no history entry of its own, so Back still goes to the previous screen); the screen reads them back
  // with place(view) when it is entered. A step to another screen or side drops them (each screen starts fresh), a reload keeps them.
  // Nothing is stored anywhere else (no device storage, no new server state).
  const PLACE_PARAMS={lock:['for','renew'],meetings:['areas','chip','report'],basket:['note','doc','folder','nv'],wardrobe:['cloth','outfit'],study:['st'],plants:['plant','map'],occasions:['ov','of','occ'],mind:['ms'],library:['folder'],diary:['day'],review:['rp','rv'],home:['day'],weekly:['day'],calendar:['date'],tasks:['task'],team:['org'],calls:['box','call'],photos:['tab','pf'],telegram:['rday'],files:['at','shelf'],arsenal:['match'],outside:['item'],help:['topic'],reading:['tab','folder','read']};
  // 옛 자리 칸: 이제 어느 화면도 쓰지 않지만 옛 주소에 남아 있을 수 있는 이름(화면을 바꿀 때 지운다). mode = 옛 홈 [주간 정리](NAV-조직사업합침), goal = 없앤 [준비] 칸.
  const RETIRED_PLACE_KEYS=['mode','goal'];
  const PLACE_KEYS=[...new Set([...Object.values(PLACE_PARAMS).flat(),...RETIRED_PLACE_KEYS])];
  const PLACE_VALUE=/^[A-Za-z0-9_.:-]{1,80}$/;
  const subName=(view,sub)=>SUB_PARAMS[view]?.values.includes(sub)?sub:null;
  const viewName=view=>VIEW_ALIAS[view]||view;
  let bound=false,routeEntry=null,returningTo=null,goSeq=0;
  // BUG-뒤로가기: the app's first entry in this document. Back below it leaves Web2.
  const baseIndex=window.navigation?.currentEntry?.index;

  // Route ownership includes history entries made by menus and dialogs. Native
  // entry positions let a declined traversal return without rewriting either entry.
  function rememberRoute(){
    if(returningTo||!authenticatedShellReady()||viewFromUrl()!==api.current)return;
    const entry=window.navigation?.currentEntry;
    if(entry&&Number.isInteger(entry.index))routeEntry={key:entry.key,index:entry.index};
  }

  function restoreRoutePosition(){
    const entry=window.navigation?.currentEntry;
    if(!routeEntry||!entry||!Number.isInteger(entry.index))return;
    const delta=routeEntry.index-entry.index;
    if(!delta)return;
    returningTo=routeEntry.key;
    history.go(delta);
  }

  function appReady(){
    const app=document.querySelector('#appView');
    return authenticatedShellReady()&&app.classList.contains('kptu-ui-ready');
  }

  function authenticatedShellReady(){
    const app=document.querySelector('#appView');
    const context=window.KPTURuntime?.context?.read?.()||window.__KPTU_BOOT_CONTEXT__;
    const signedIn=!!window.KPTURuntime?.session?.read?.()?.access_token;
    return signedIn&&!!app&&!app.classList.contains('hidden')&&!app.inert&&!!context?.user?.id&&!!context?.workspace?.id;
  }

  function viewExists(view){
    return !!panelOf(view);
  }

  function viewFromUrl(){
    if(!authenticatedShellReady())return null;
    const params=new URLSearchParams(location.search);
    const requested=params.get(VIEW_PARAM)&&viewName(params.get(VIEW_PARAM));
    // NAV-조직사업합침: 옛 홈 [주간 정리] 주소(?view=home&mode=week, ?view=journal&mode=week, ?mode=week)는 [조직·사업] › [주간 보고].
    if((!requested||requested==='home')&&params.get('mode')==='week'&&!params.get('project')&&viewExists('weekly'))return 'weekly';
    if(viewExists(requested))return requested;
    if(requested)return viewExists('home')?'home':null;
    if(params.get('project')&&viewExists('meetings'))return 'meetings';
    return viewExists('home')?'home':null;
  }

  function subFromUrl(view){
    const rule=SUB_PARAMS[view];
    return rule?subName(view,new URLSearchParams(location.search).get(rule.param)):null;
  }

  function place(view){
    const keys=PLACE_PARAMS[view],out={};
    if(!keys||viewFromUrl()!==view)return out;
    const params=new URLSearchParams(location.search);
    for(const key of keys){const value=params.get(key);if(value&&PLACE_VALUE.test(value))out[key]=value;}
    return out;
  }
  function setPlace(view,values={}){
    const keys=PLACE_PARAMS[view];
    if(!keys||api.current!==view)return false;
    holdForWindow();
    // A layer or a window is closing (its history.back() has not arrived yet): the place is written on the entry the screen ends on, after it.
    // (주간 점검 12/13 1번, 요청 4386 A: a write now would only change the closed window's entry, and a reload would open it again.)
    if(releasing){pendingPlace={view,values:{...(pendingPlace?.view===view?pendingPlace.values:{}),...values}};return true}
    if(viewFromUrl()!==view||!authenticatedShellReady())return false;
    const u=new URL(location.href);
    for(const [key,value] of Object.entries(values)){
      if(!keys.includes(key))continue;
      if(value===null||value===undefined||value==='')u.searchParams.delete(key);
      else if(PLACE_VALUE.test(String(value)))u.searchParams.set(key,String(value));
    }
    const next=u.pathname+(u.search||'')+u.hash;
    if(next!==location.pathname+location.search+location.hash)history.replaceState(history.state,'',next);
    return true;
  }

  function syncUrl(view,{replace=false,sub=null,keepPlace=false}={}){
    if(!authenticatedShellReady()||!viewExists(view))return;
    const u=new URL(location.href);
    if(view==='home'&&!u.searchParams.has('project'))u.searchParams.delete(VIEW_PARAM);
    else u.searchParams.set(VIEW_PARAM,urlName(view));
    for(const rule of Object.values(SUB_PARAMS))u.searchParams.delete(rule.param);
    if(!keepPlace)for(const key of PLACE_KEYS)u.searchParams.delete(key);
    else for(const key of RETIRED_PLACE_KEYS)u.searchParams.delete(key);
    if(subName(view,sub))u.searchParams.set(SUB_PARAMS[view].param,sub);
    const next=u.pathname+(u.search||'')+u.hash;
    const current=location.pathname+location.search+location.hash;
    if(next===current)return;
    const state={...(history.state||{}),kptuView:view};
    delete state[LAYERS];delete state[PICK];
    // 새로 쌓는 칸은 창의 것이 아니다: 이름을 베끼면 앞 화면의 창이 닫힐 때 이 칸을 제 칸으로 알고 지워 화면이 되돌아간다.
    if(!replace)delete state.kptuOverlay;
    if(replace)history.replaceState(state,'',next);
    else history.pushState(state,'',next);
  }

  // BUG-뒤로가기: back closes the top open thing first. A layer is a screen opened inside
  // a view (a basket memo over its list, a panel): open() adds one same-address entry whose
  // state lists the open layers, so browser, PWA and Android back all pop it before the tab.
  // The owner's close button calls the returned close() after closing itself.
  const LAYERS='kptuLayers';
  const layers=[];let releasing=0,deferred=[],layerReturn=false,traverseDelta=0,released=[],closing=null;
  // STAB-폰파일판: where the history will stand once the layer backs already asked for have arrived (null = none pending). A second
  // close asked before the first back arrives (preview ✕ then ‹ at once) counts from there, not from the entry still shown, so the
  // two backs together leave exactly the closed entries instead of one entry more.
  let landing=null;
  // NAV-새로고침제자리: a side step (setSub) or a place (setPlace) asked while a layer is closing waits for that back to arrive,
  // so the step's own entry is added after it instead of being the one the late back leaves (one owner of the history stack).
  let pendingSub=null,pendingPlace=null;
  // NAV-PC앞뒤통일: a layer's entry remembers how to open that layer again (reopen), so forward over an entry left by back
  // (‹ then › on the PC top line, or the browser's forward) shows the same note or detail again. Keyed by the entry, kept in memory only.
  const reopeners=new Map();
  const chainOf=state=>Array.isArray(state?.[LAYERS])?state[LAYERS]:[];
  const topOf=state=>chainOf(state).at(-1);
  // S47-18 UI-뒤로가기겹규칙 2차: a layer is tied to its own history entry (position and key of the Navigation API), not only to
  // its name in the entry's list. Entries added on top of a layer (a menu, a small ask) copy the list, so the name alone cannot
  // tell whether the layer's own entry is still there.
  const here=()=>{const entry=window.navigation?.currentEntry;return entry&&Number.isInteger(entry.index)?entry:null};
  const standIndex=entry=>Number.isInteger(landing)?Math.min(landing,entry.index):entry.index;
  const entryAt=index=>{try{return window.navigation.entries()[index]||null}catch{return null}};
  // Is the layer's own entry still at or below where the history stands now?
  function layerAlive(layer){
    const entry=here();
    if(!entry||!Number.isInteger(layer.index)||!layer.key)return null;
    return layer.index<=standIndex(entry)&&entryAt(layer.index)?.key===layer.key;
  }
  function pushLayer(layer){
    history.pushState({...(history.state||{}),[LAYERS]:[...chainOf(history.state),layer.name]},'',location.href);
    const entry=here();
    layer.index=entry?.index;layer.key=entry?.key;
    keepReopen(layer);
  }
  // key: 새로고침 뒤 이어받은 겹은 지금 칸이 아니라 제 칸(겹이 둘이면 아래 겹은 아래 칸)에 적는다 — 지금 칸에 적으면 위 겹이 덮어써 아래 것이 다시 열리지 않는다.
  function keepReopen(layer,key=window.navigation?.currentEntry?.key){
    if(!key||typeof layer.reopen!=='function')return;
    reopeners.delete(key);reopeners.set(key,{name:layer.name,view:api.current,reopen:layer.reopen});
    while(reopeners.size>100)reopeners.delete(reopeners.keys().next().value);
  }
  // NAV-PC뒤로직전2: picks:true = a base layer a PC '목록 | 상세' list sits on (a tab of a screen kept as one layer, e.g. 사진 [폴더]).
  // Picks made on it are steps above its entry (recordPick), so ‹ goes item by item and then closes the layer as before.
  function openLayer(name,{close,reopen=null,adoptOnly=false,picks=false}){
    holdForWindow();
    const fromSource=adoptSourceEntry(name,{close,reopen});
    if(fromSource)return fromSource;
    const known=layers.find(layer=>layer.name===name);
    // A layer of that name whose own entry is gone (its owner closed it without telling the router) is dropped and opened anew,
    // so the new one gets its own entry instead of sharing none (one Back would then leave the screen).
    if(known&&layerAlive(known)===false&&!deferred.includes(known)){layers.splice(layers.indexOf(known),1)}
    else if(known)return {close:()=>releaseLayer(known)};
    // NAV-새로고침제자리: after a reload the entry still lists the layers that were open (a phone note folder, then a note in it); they are
    // reopened in the same order, so each one takes its place in that list instead of adding an entry.
    const entry=here(),chain=chainOf(history.state);
    const pos=chain[layers.length]===name?layers.length:topOf(history.state)===name?chain.length-1:-1;
    const adopt=!releasing&&pos>=0&&!layers.some(layer=>layer.key&&layer.key===entry?.key);
    if(adoptOnly&&!adopt)return null;
    // Each layer of the list had its own entry, one under the other: the one at position pos sits that many entries below the top.
    const at=adopt&&entry?entryAt(entry.index-(chain.length-1-pos)):null;
    const layer={name,close,reopen,picks:!!picks,index:at?at.index:undefined,key:at?at.key:undefined};
    layers.push(layer);
    if(adopt)keepReopen(layer,layer.key);else if(releasing)deferred.push(layer);else pushLayer(layer);
    return {close:()=>releaseLayer(layer)};
  }
  // UI-뒤로가기겹규칙: close() returns a promise that settles once the layer's history.back() has arrived, so an owner that closes
  // its layer and then opens a window or goes to another screen (a menu item) can wait for it instead of having the late back undo that.
  // S47-18: layers closed in the same moment (a note closed with its small box open, an event deleted from its ⋯ menu) are gathered
  // and their entries are left in one traversal to just below the lowest one, so no entry of them stays for the next Back to skip.
  function releaseLayer(layer){
    const at=layers.indexOf(layer);
    if(at<0)return Promise.resolve();
    layers.splice(at,1);
    const waiting=deferred.indexOf(layer);
    if(waiting>=0){deferred.splice(waiting,1);return Promise.resolve()}
    const alive=layerAlive(layer);
    if(alive===null){
      // Without entry positions (no Navigation API): the old rule, back only when the layer is the top of this entry.
      if(topOf(history.state)!==layer.name)return Promise.resolve();
      releasing++;watchBacks();
      const done=new Promise(resolve=>released.push(resolve));
      history.back();
      return done;
    }
    // Only entries of this open stack are left: when a step to another side or screen was written above it (its entry no longer
    // lists the layer), that step stays where it is and the layer's entry is passed over later.
    if(!alive||!chainOf(history.state).includes(layer.name))return Promise.resolve();
    const done=new Promise(resolve=>released.push(resolve));
    if(!closing){
      closing={low:layer.index};
      releasing++;watchBacks();
      queueMicrotask(leaveClosed);
    }else closing.low=Math.min(closing.low,layer.index);
    return done;
  }
  function leaveClosed(){
    const batch=closing;closing=null;
    if(!batch)return; // 그사이 화면이 바뀌어 겹을 모두 잊었다(forgetLayers)
    const entry=here();
    // Still-open layers below stay: go back only to just above the highest of them.
    const keep=layers.filter(layer=>!deferred.includes(layer)&&layerAlive(layer)).reduce((max,layer)=>Math.max(max,layer.index),-1);
    const target=Math.max(batch.low-1,keep);
    const delta=entry?target-standIndex(entry):0;
    if(delta<0){landing=target;history.go(delta);return}
    if(!--releasing)backsDone();
  }
  // 부른 뒤로가기가 모두 왔다(또는 오지 않기로 했다): 미뤄 둔 이동 → 옆 칸·겹·자리 차례로 적고, 기다리던 곳에 알린다.
  function backsDone({settle=true}={}){
    releasing=0;landing=null;windowHeld=false;windowUnder=false;clearTimeout(backsTimer);
    writeLateSteps();flushPending();
    if(settle)settleReleased();
  }
  // 안전판(한 곳): 부른 뒤로가기가 끝내 오지 않는 브라우저·경우에도 주소·자리·겹이 미뤄진 채 멈추지 않게 푼다(small-notice.js의 0.4초와 같은 뜻).
  // 보통은 수십 ms 안에 온다. 느린 기기에서 먼저 풀어 버리지 않게 넉넉히 둔다.
  const BACK_GIVE_UP_MS=2000;let backsTimer=0;
  function watchBacks(){
    clearTimeout(backsTimer);
    backsTimer=setTimeout(()=>{if(!releasing)return;window.KPTUMobileModalHistory?.giveUp?.();closing=null;backsDone()},BACK_GIVE_UP_MS);
  }
  function settleReleased(){const list=released;released=[];list.forEach(resolve=>queueMicrotask(resolve))}
  // STAB-흔들림 3654: 닫은 겹의 뒤로가기가 아직 오지 않았으면 그 약속(없으면 null). 제 기록 칸을 넣는 메뉴·작은 창(menu-dismiss.js menusSettling)이
  // 그 뒤에 열어야, 늦게 온 뒤로가기가 막 연 메뉴의 칸을 지워 메뉴를 닫지 않는다.
  function layerSettling(){holdForWindow();return releasing?new Promise(resolve=>released.push(resolve)):null}
  // A view change ends the layers of the view left; their owners close them on kptu:view-changed.
  function forgetLayers(){layers.length=0;deferred=[];releasing=0;closing=null;landing=null;lateSteps=[];windowHeld=false;windowUnder=false;clearTimeout(backsTimer);pendingSub=null;pendingPlace=null;settleReleased()}
  // 닫힌 창(.modal)·겹의 뒤로가기가 아직 오지 않은 사이의 화면 이동: 화면은 바로 바꾸고, 주소(기록 칸)는 그 뒤로가기가 온 뒤에 적는다.
  // 먼저 적으면 늦게 온 뒤로가기가 새 칸을 지워 떠난 화면으로 되돌아간다(새 노트 [저장] 직후 다른 화면으로 가면 노트로 돌아가던 것).
  // 기다리는 동안 새 화면의 자리·겹은 겹 닫기와 같은 길(releasing)로 함께 미뤄진다.
  // 기다리는 동안 여러 번 옮기면 걸음을 차례로 모은다(주소만 바꿔 쓰는 걸음은 앞 걸음에 합친다 — 앞 걸음이 쌓을 칸은 그대로 쌓는다).
  let lateSteps=[],windowHeld=false;
  // 닫힌 창 위에 겹(사진 크게 보기 등)이 아직 열려 있었다: 창이 부른 뒤로가기는 그 겹의 칸을 떠날 뿐이라, 도착한 뒤 겹을 닫고 아래에 남은 창의 칸도 떠난다.
  let windowUnder=false;
  // 창의 뒤로가기는 mobile-modal-history.js가 부른다. 그것도 '닫는 중인 겹' 하나로 센다: 그 사이의 이동·자리·새 겹이 모두 도착한 뒤에 적힌다.
  function holdForWindow(){
    const windows=window.KPTUMobileModalHistory,entry=here();
    if(windowHeld||!windows?.leaving?.())return;
    // 지금 칸이 창 위에 아직 열린 겹의 것이어도 기다린다(전에는 기다리지 않아, 곧바로 옮기면 늦은 뒤로가기가 새 화면을 되돌렸다).
    windowUnder=!!entry&&layers.some(layer=>layer.key===entry.key);
    windowHeld=true;releasing++;watchBacks();
    if(entry&&!closing)landing=standIndex(entry)-1;
    // 숨긴 직후라 아직 부르지 않았을 수 있다. 끝내 부르지 않으면(창의 주인이 제 기록 칸을 직접 치움) 기다리지 않는다.
    queueMicrotask(()=>{
      if(!windowHeld||windows.leaving())return;
      windowHeld=false;windowUnder=false;
      if(Number.isInteger(landing))landing++;
      if(!--releasing)backsDone();
    });
  }
  function writeLateSteps(){
    const steps=lateSteps;lateSteps=[];
    for(const step of steps){
      if(!step.replace)rememberScroll(here()?.key,step.y); // 떠난 화면의 자리는 그 화면의 칸에
      syncUrl(step.view,{replace:step.replace,sub:step.sub});
    }
    if(steps.length)rememberRoute();
  }
  function addLateStep(steps,step){
    const last=steps.at(-1);
    return last&&step.replace?[...steps.slice(0,-1),{...step,replace:last.replace,y:last.y}]:[...steps,step];
  }
  function flushPending(){
    const step=pendingSub,where=pendingPlace;pendingSub=null;pendingPlace=null;
    if(step&&api.current===step.view)writeSub(step.view,step.sub,{replace:step.replace});
    deferred.splice(0).forEach(pushLayer);
    if(where)setPlace(where.view,where.values);
  }
  function returnToLayer(layer){
    const entry=window.navigation?.currentEntry;
    if(entry&&Number.isInteger(entry.index)&&Number.isInteger(layer.index)){
      const delta=layer.index-entry.index;
      if(!delta)return;
      returningTo=window.navigation.entries()[layer.index]?.key||null;
      history.go(delta);
      return;
    }
    layerReturn=true;
    history.forward();
  }
  // Same-view traversal: close each open layer whose entry was left, top first. A declined
  // close (unsaved edit) returns to its entry without rewriting history. Returns 'declined', or how many layers it closed.
  function layerLeft(layer,chain){
    const alive=layerAlive(layer);
    return alive===null?!chain.includes(layer.name):!alive;
  }
  // UI-알림창정리(S61-31) 겹 닫기 묻기: 쓰던 것이 있는 겹은 close({fromBack,ask})에서 ask('물음')를 부른다(화면 이동의 detail.ask와 같은
  // 규칙). 처음엔 false → 그 겹 칸으로 되돌린 뒤 공용 작은 확인창으로 묻고, [닫기]면 같은 뒤로가기를 다시 한다(그때 ask()는 true).
  let layerConfirmed=null;
  function closeLeftLayers(){
    const chain=chainOf(history.state);
    const confirmedLayer=layerConfirmed;layerConfirmed=null;
    let count=0;
    while(layers.length&&layerLeft(layers.at(-1),chain)){
      const layer=layers.at(-1);
      let closed=true;const asks=[];let askOk='닫기'; // ok(선택): 겹이 '닫기'가 아닌 일이면 그 이름(공부 모의 [나가기])
      const ask=(text,{ok='닫기'}={})=>{if(confirmedLayer===layer.name)return true;asks.push(String(text||''));askOk=ok;return false};
      try{closed=layer.close({fromBack:true,ask})!==false}catch(err){console.error('layer close',layer.name,err)}
      if(!closed){
        const backTo=window.navigation?.currentEntry?.key;
        returnToLayer(layer);
        if(asks.length)askLeave(asks[0],()=>{
          layerConfirmed=layer.name;
          if(backTo&&backTo!==window.navigation?.currentEntry?.key&&window.navigation?.entries?.().some(e=>e.key===backTo)){try{window.navigation.traverseTo(backTo).committed?.catch(()=>{layerConfirmed=null})}catch{layerConfirmed=null}return}
          history.back();
        },{ok:askOk});
        return 'declined';
      }
      const now=layers.indexOf(layer);
      if(now>=0)layers.splice(now,1);
      count++;
    }
    return count;
  }
  // An entry for a layer that is no longer open (left by a tab change) is passed over in
  // the direction of travel, so one press always changes the screen.
  // NAV-PC앞뒤통일: going forward onto an entry whose layer was closed by back opens that layer again (its owner's reopen), the
  // reverse of back. Back over such an entry (left by a tab change) still passes it over. A window entry (.modal, kptuOverlay of
  // mobile-modal-history.js) whose window is closed is passed over going forward too: the window is not reopened by forward.
  let passingGone=false;
  function skipStaleLayer(){
    const wasPassing=passingGone;passingGone=false;
    if(!traverseDelta)return;
    const top=topOf(history.state);
    if(top&&!layers.some(layer=>layer.name===top)){
      if(traverseDelta>0&&reopenHere(top))return;
      // 다시 열 것이 없어졌다(지운 경조사·식물 등 — reopen이 false): 그 칸과 그 위에 남은 칸(지울 때 연 메뉴)을 지나가고, 더 갈 칸이 없으면
      // 온 칸으로 돌아간다. 빈 칸에 서면 다음 뒤로가기가 헛돈다.
      if(traverseDelta>0&&(reopenGone||wasPassing)){if(canForward()){passingGone=true;history.forward()}else history.back();return}
      // S71-76 NAV-뒤로가기직전화면: Back onto the entry a line was pressed on before openFrom stepped to another screen (kept in
      // returns) opens that entry's layer again (its owner's reopen — e.g. the phone note folder '저장한 글'), not passed over:
      // the screen before is the layer the line was on, not the one under it.
      if(traverseDelta<0&&returns.has(here()?.key)&&reopenHere(top))return;
      if(traverseDelta<0)history.back();else history.forward();
      return;
    }
    const overlay=history.state?.kptuOverlay;
    if(overlay&&traverseDelta>0&&!overlayOpen(overlay)&&canForward())history.forward();
  }
  let reopenGone=false;
  function reopenHere(name){
    reopenGone=false;
    const kept=reopeners.get(window.navigation?.currentEntry?.key);
    if(!kept||kept.name!==name||kept.view!==api.current)return false;
    try{reopenGone=kept.reopen()===false}catch(err){console.error('layer reopen',name,err)}
    return layers.some(layer=>layer.name===name);
  }
  function overlayOpen(id){
    const el=document.getElementById(id);
    return !!el&&!el.classList.contains('hidden');
  }
  // leftWindow = 이 뒤로가기가 닫힌 창(.modal)이 제 칸을 떠나려 부른 것의 도착이면 그 창 이름(mobile-modal-history.js arrived).
  function onTraversal(leftWindow=null){
    if(layerReturn){layerReturn=false;return}
    if(releasing){
      if(windowUnder){
        // 창이 부른 뒤로가기가 그 위 겹의 칸을 떠났다. 화면이 그대로면 그 겹을 닫고(제 칸이 없어졌다), 아래에 남은 닫힌 창의 칸도 떠난다.
        windowUnder=false;
        if(!lateSteps.length&&api.current&&viewFromUrl()===api.current&&closeLeftLayers()==='declined'){if(!--releasing)backsDone();return}
        const under=history.state?.kptuOverlay,entry=here();
        if(under&&!overlayOpen(under)&&entry&&canBack()){landing=entry.index-1;watchBacks();history.back();return}
      }
      releasing--;
      // 미뤄 둔 이동이 있으면 뒤로가기는 닫힌 창·겹의 칸을 치운 것뿐이다: 새 화면의 주소를 적고 화면은 그대로 둔다.
      const stepped=lateSteps.length>0;
      if(!releasing)backsDone({settle:false});else watchBacks();
      if(!stepped){
        restoreFromUrl('popstate');
        // 다른 화면에서 연 상세를 ✕로 닫아 누른 자리로 왔다: 폰 뒤로가기처럼 그 자리에 열려 있던 겹(읽던 노트 등)도 다시 연다(B1-2).
        const top=topOf(history.state);
        if(!releasing&&top&&returns.has(here()?.key)&&!layers.some(layer=>layer.name===top))reopenHere(top);
      }
      if(!releasing)settleReleased();
      return;
    }
    // 화면은 떴고 시작 마무리(kptu-ui-ready)만 남은 사이의 뒤로가기도 겹을 닫는다(기다리지 않고 버리면 새로고침으로 되살린 상세가 닫히지 않은 채 남는다).
    const sameView=api.current&&viewFromUrl()===api.current;
    const closed=sameView?closeLeftLayers():0;
    if(closed==='declined')return;
    if(sameView&&!closed&&passPick())return;
    restoreFromUrl('popstate');
    // 창 위에 겹이 열린 채 창만 닫혔다(그사이 옮기지도 기다리지도 않음): 창이 부른 뒤로가기는 그 겹의 칸만 떠났고 겹은 방금 닫혔다.
    // 아래에 남은 닫힌 창의 칸도 떠난다(위 windowUnder와 같은 뜻). 그 뒤로가기가 올 때까지의 이동·자리·겹은 겹 닫기와 같이 미룬다.
    if(leftWindow&&closed&&!returningTo&&history.state?.kptuOverlay===leftWindow&&!overlayOpen(leftWindow)&&canBack()){
      const entry=here();
      if(entry){releasing++;landing=entry.index-1;watchBacks();history.back();return}
    }
    // One press, one change: when this Back already closed something, an entry left over below is not passed over now.
    if(!returningTo&&!closed)skipStaleLayer();
    // NAV-PC뒤로직전: a step between two picked items of the same screen shows the item of the entry landed on.
    if(sameView&&!returningTo&&!closed&&api.current===viewFromUrl())showPick();
  }
  // NAV-PC뒤로직전(사용자 결정 11/11 (나)): on a PC '목록 | 상세' screen (the detail shown in a pane beside the list, not a window or
  // layer) the item the person picks is a history step too: A → B → C, then ‹ = B, ‹ = A, ‹ = the screen before (like phone back),
  // and › goes the same way forward. This router is the one owner of those entries; a screen never writes history for it:
  // - pick.record(view, values) — only for a pick the person made (a click/key on a row), never for an item the screen opened by
  //   itself on entry (the last-seen or first one). values are the screen's own place keys (PLACE_PARAMS), written to the address.
  //   The first pick on the screen's entry is written onto that entry (the item the screen opened by itself is not a step); when
  //   the screen showed no item yet (fromNone: the list only, e.g. 할 일 with its summary), that entry keeps "no item" (values {})
  //   and the pick adds one entry, so ‹ first returns to the list only, like phone back closing a detail. Each later pick to
  //   another item adds one entry.
  // - pick.on(view, show) — show(values) opens that item again when back/forward lands on its entry (same screen, or coming back
  //   to the screen). An item no longer there shows the list only (the screen decides; no error). show() returning false (unsaved
  //   input kept) returns to the entry left, without rewriting history.
  const PICK='kptuPick';
  // - pick.on(view, show, {inPane}) — inPane() false = no pane for the item at this width (a folded Fold): see passPick below.
  const pickShows=new Map(),pickPanes=new Map();
  // Keys of the entries recordPick wrote (not the ones a window or menu stacked above them).
  const pickSteps=new Set();
  const pickStep=()=>{const key=here()?.key;if(key)pickSteps.add(key)};
  // 새로고침하면 위 목록이 비므로, 처음 선 칸과 뒤로·앞으로 닿은 칸은 그 칸의 state로 다시 안다: 고른 항목 표시가 있고 창·겹의 칸이 아닌 것.
  const pickSeen=()=>{const state=history.state;if(pickOf(state)&&!state.kptuOverlay&&!chainOf(state).length)pickStep()};
  // The pick in effect on the screen now. Entries pushed above a pick by a menu or a small window copy its record, so coming back
  // from them lands on the same pick: nothing to show again. A screen change forgets it (the screen may have opened another item).
  let pickNow=null;
  const pickKey=(view,values)=>JSON.stringify([view,Object.entries(values||{}).sort()]);
  const pickOf=state=>state?.[PICK]&&typeof state[PICK]==='object'?state[PICK]:null;
  function pickValues(view,values){
    const keys=PLACE_PARAMS[view]||[],out={};
    for(const key of keys){const value=values?.[key];if(value!==null&&value!==undefined&&value!==''&&PLACE_VALUE.test(String(value)))out[key]=String(value);}
    return out;
  }
  const sameValues=(a,b)=>{const ka=Object.keys(a),kb=Object.keys(b);return ka.length===kb.length&&ka.every(key=>a[key]===b[key])};
  // The address of a picked item: its own keys set; for "no item" ({}) the item keys (ITEM_KEYS) of the screen dropped.
  function pickUrl(view,values){
    if(!Object.keys(values).length)return dropUrl(view);
    const u=new URL(location.href);
    for(const key of PLACE_PARAMS[view]||[]){if(key in values)u.searchParams.set(key,values[key]);}
    return u.pathname+(u.search||'')+u.hash;
  }
  function dropUrl(view){
    const u=new URL(location.href);
    for(const key of PLACE_PARAMS[view]||[])if(ITEM_KEYS.includes(key))u.searchParams.delete(key);
    return u.pathname+(u.search||'')+u.hash;
  }
  function recordPick(view,values={},{fromNone=false}={}){
    if(api.current!==view||viewFromUrl()!==view||!authenticatedShellReady()||!PLACE_PARAMS[view])return false;
    const clean=pickValues(view,values);
    // A layer or a window stands on this entry, or a back is still on its way: the place only (no step of its own).
    // NAV-PC뒤로직전2: base layers only (picks:true, all alive, exactly the entry's list) let the pick be a step above them.
    const chain=chainOf(history.state);
    const base=layers.length>0&&!deferred.length&&layers.every(layer=>layer.picks&&layerAlive(layer)!==false)&&chain.length===layers.length&&layers.every((layer,i)=>chain[i]===layer.name);
    if(releasing||(layers.length&&!base)||(!layers.length&&chain.length)||history.state?.kptuOverlay){setPlace(view,clean);return false}
    const was=pickOf(history.state);
    pickNow=pickKey(view,clean);
    if(was?.view===view&&sameValues(was.values||{},clean)){setPlace(view,clean);return false}
    if(was?.view!==view&&!fromNone){
      history.replaceState({...(history.state||{}),[PICK]:{view,values:clean}},'',pickUrl(view,clean));
      pickStep();rememberRoute();movedSoon();
      return true;
    }
    if(was?.view!==view)history.replaceState({...(history.state||{}),[PICK]:{view,values:{}}},'',dropUrl(view));
    // The entry left keeps its own item in the address (a screen may have written the new one there already).
    else history.replaceState(history.state,'',pickUrl(view,was.values||{}));
    pickStep();
    const state={...(history.state||{}),[PICK]:{view,values:clean}};
    if(!base)delete state[LAYERS];
    delete state.kptuOverlay;
    history.pushState(state,'',pickUrl(view,clean));
    pickStep();
    // Over a base layer the new entry keeps its list, and › over it after the layer was closed by ‹ opens the layer again.
    if(base)keepReopen(layers.at(-1));
    rememberRoute();movedSoon();
    return true;
  }
  function onPick(view,show,{inPane=null}={}){
    if(typeof show!=='function')return()=>{};
    pickShows.set(view,show);
    if(typeof inPane==='function')pickPanes.set(view,inPane);else pickPanes.delete(view);
    return()=>{if(pickShows.get(view)===show){pickShows.delete(view);pickPanes.delete(view)}};
  }
  // 요청 5553번: 펼친 폴드에서 고른 항목들의 칸은 접으면(상세 칸이 없는 폭) 모두 같은 목록이라, 창을 닫은 뒤의 뒤로가기가 고른 수만큼 헛돌았다.
  // 고른 항목의 칸에서 같은 화면의 아래 칸으로 내려온 뒤로가기는 그 칸을 지나가 한 번에 앞 화면으로 간다(위 skipStaleLayer와 같은 뜻).
  // 창·메뉴를 닫고 내려온 것(떠난 칸이 고른 항목의 칸이 아님)과 다른 화면·누르던 줄(returns)로 돌아온 것은 지나가지 않는다. Web2 첫 기록보다 아래로는 가지 않는다.
  function passPick(){
    const view=api.current,entry=here(),inPane=pickPanes.get(view);
    if(!(traverseDelta<0)||!entry||!inPane||inPane()||pickOf(history.state)?.view!==view||!pickSteps.has(pickLeft)||returns.has(entry.key)||entry.index<=firstOwnIndex(entry))return false;
    history.back();
    return true;
  }
  // Back or forward landed on a picked item's entry: its screen shows that item again.
  function showPick(){
    const view=api.current,picked=pickOf(history.state),show=pickShows.get(view);
    if(!picked||picked.view!==view||!show)return;
    const key=pickKey(view,picked.values);
    if(key===pickNow)return;
    let shown=true;
    try{shown=show({...(picked.values||{})})!==false}catch(err){console.error('pick show',view,err)}
    if(shown)pickNow=key;else returnToLeft();
  }
  function returnToLeft(){
    const left=pickLeft,entry=here();pickLeft=null;
    if(!left||!entry)return;
    const at=(window.navigation.entries()||[]).findIndex(item=>item.key===left);
    if(at<0||at===entry.index)return;
    returningTo=left;
    history.go(at-entry.index);
  }
  let pickLeft=null;
  // FORGET-원문열기·뒤로가기: one way for a line on one screen to open its source on another screen (a call, a telegram day, a record).
  // openFrom(view, open) loads the screen, steps to it with its own history entry, then runs open() (the screen's own opener).
  // The first detail opened there as a layer (phone call detail, telegram day, an update, a task) or as a window (.modal of
  // mobile-modal-history.js: an organization, a meeting) takes that same entry instead of adding one more, so one Back (Android,
  // browser, PWA or the screen's ‹) returns to the screen the line was on. Coming back, that screen gets its scroll position again
  // (rememberScroll / restoreScroll below) and is told source 'popstate', so it keeps its view and filters.
  // NAV-원문열기나머지(S56-14): the arriving screen often opens that detail only after reading its data (a request it takes on
  // kptu:view-changed), after open() has returned. So the entry stays offered until the first layer or window takes it, the
  // person's first touch or key on the page, or the entry or screen changes, whichever comes first (no timer).
  let sourceEntry=null;
  ['pointerdown','keydown'].forEach(type=>window.addEventListener(type,()=>{sourceEntry=null},true));
  function sourceHere(){
    const entry=here();
    if(!sourceEntry||releasing)return null;
    if(!entry||entry.key!==sourceEntry.key||api.current!==sourceEntry.view){sourceEntry=null;return null}
    if(layers.some(layer=>layer.key===entry.key)||chainOf(history.state).length||history.state?.kptuOverlay){sourceEntry=null;return null}
    sourceEntry=null;
    return entry;
  }
  function adoptSourceEntry(name,{close,reopen}){
    const entry=sourceHere();
    if(!entry)return null;
    history.replaceState({...(history.state||{}),[LAYERS]:[name]},'',location.href);
    // The entry object read before replaceState is no longer in the list (its index is -1): read the one standing now.
    const now=here()||entry;
    const layer={name,close,reopen,index:now.index,key:now.key};
    layers.push(layer);keepReopen(layer);
    return {close:()=>releaseLayer(layer)};
  }
  // mobile-modal-history.js asks here before writing a window's own entry: true when the window took the offered entry instead.
  function adoptSourceWindow(id){
    if(!id||!sourceHere())return false;
    history.replaceState({...(history.state||{}),kptuOverlay:id},'',location.href);
    return true;
  }
  // S61-53 ORG-주요인물기록열기: a line inside a window (.modal of mobile-modal-history.js, e.g. the phone organization detail) that
  // opens a source on another screen. The window stands on its own history entry (kptuOverlay); stepping to the other screen copied that
  // mark and the window, closed by its owner on kptu:view-changed, then took Back for itself — the new screen was undone at once and
  // only the list under the window was left. So the window is first closed the way Back closes it (its owner's popstate: the same
  // unsaved-input question), and openFrom goes on only once it is closed. back() (the caller's reopener) opens it again when one Back
  // returns to the entry the line was on (or at once when the step could not be taken), so one Back = that window, at that place.
  const returns=new Map();
  // 돌아온 자리는 한 번 쓰면 지우되, 그 위 칸(열었던 화면)으로 [앞으로] 다시 가면 되살린다 — 몇 번을 오가도 뒤로 = 누른 자리(요청 5553번:
  // 두 번째 뒤로부터 읽던 노트를 지나가 글이 닫힌 목록이 나왔다). 열쇠 = 위 칸. 그 칸이 없어지면(다른 길로 감) 다시 닿을 일이 없다.
  const returned=new Map();
  function windowHere(){
    const id=history.state?.kptuOverlay,w=id&&document.getElementById(id);
    return w&&!w.classList.contains('hidden')&&w.dataset.kptuHistoryOpen==='1'?w:null;
  }
  async function leaveWindow(){
    const w=windowHere();
    if(!w)return true;
    const from=here()?.key;
    if(!from)return false;
    history.back();
    // Counted in frames, not a timer: the step back has arrived (the entry changed) and the owners' popstate listeners have run.
    for(let n=0;n<60&&here()?.key===from;n++)await new Promise(done=>requestAnimationFrame(done));
    await new Promise(done=>requestAnimationFrame(done));
    return here()?.key!==from&&(w.classList.contains('hidden')||getComputedStyle(w).display==='none');
  }
  // Every entry a line stepped away from is kept (S71-76: skipStaleLayer reopens its layer on Back); back (a window's reopener) is optional.
  function keepReturn(key,view,back){
    if(!key)return;
    returns.delete(key);returns.set(key,{view,back:typeof back==='function'?back:null});
    while(returns.size>50)returns.delete(returns.keys().next().value);
  }
  // 화면을 옮기지 않고 같은 화면 안에서 여는 길(openFrom이 칸을 남기지 않는다): 지금 칸으로 뒤로 오면 back을 부른다. 돌려줌 = 못 열었을 때 거두는 함수.
  function keepBack(back){
    const key=here()?.key;
    if(!key||typeof back!=='function')return ()=>{};
    keepReturn(key,api.current,back);const mine=returns.get(key);
    return ()=>{if(returns.get(key)===mine)returns.delete(key)};
  }
  function forwardAgain(){
    const key=here()?.key,was=key&&returned.get(key);
    if(was){returned.delete(key);keepReturn(was.key,was.kept.view,was.kept.back)}
  }
  function returnHere(){
    const key=here()?.key,kept=key&&returns.get(key);
    if(!kept||api.current!==kept.view)return;
    returns.delete(key);
    const above=entryAt(here().index+1)?.key;
    if(above){returned.delete(above);returned.set(above,{key,kept});while(returned.size>50)returned.delete(returned.keys().next().value)}
    if(!kept.back)return;
    // After every popstate listener (a window opened inside the dispatch would be taken by a later listener for one Back closes).
    requestAnimationFrame(()=>{if(here()?.key!==key||api.current!==kept.view)return;try{kept.back()}catch(err){console.error('return reopen',err)}});
  }
  // S68-54: ready() (optional) runs once the screen's program is loaded and before the step, while the line's screen still shows —
  // the screen reads what open() needs (a post) there, so the step and open() draw the detail at once in one task (no list first).
  // false (or a failure) stops: no step is taken and openFrom answers false.
  // 쓰던 글 물음(요청 4973): 화면 이동이 [나가기]를 묻느라 멈추면 openFrom은 답을 기다린다. [나가기]면 같은 걸음을 이어서
  // (누른 자리·상세 칸·open()·back 그대로) 뒤로가기 한 번 = 누른 자리, [머물기]면 null(실패가 아니라 남기로 함 — 부르는 곳은 실패 안내를 하지 않는다).
  async function openFrom(view,open=null,{sub=null,back=null,ready=null,offer=true}={}){
    if(!sub&&ALIAS_SUB[view])sub=ALIAS_SUB[view];
    ({view,sub}=placeOf(viewName(view),sub));
    if(!view||!authenticatedShellReady())return false;
    const lazy=window.KPTUViewLoader;let token=askGo();
    if(lazy?.isLoaded&&!lazy.isLoaded(view)){window.KPTURuntime?.turns?.front(view);await lazy.load(view)}
    if(!stillLatest(token))return false;
    if(typeof ready==='function'){
      let fine=false;
      try{fine=(await ready())!==false}catch(err){console.error('open ready',view,err)}
      if(!fine||!stillLatest(token))return false;
    }
    // 방금 닫은 창·겹의 뒤로가기가 아직 오는 중이면 그것부터 받는다: 새 화면의 칸(sourceEntry·돌아올 자리)은 도착한 칸을 기준으로 정한다.
    const settling=layerSettling();
    if(settling){await settling;if(!stillLatest(token))return false}
    const hadWindow=!!windowHere(),from=api.current;
    if(hadWindow){
      // Closing the window is a traversal of its own (the screens may step on it): the line stays asked while the screen is the same.
      if(!(await leaveWindow())||api.current!==from)return false;
      token=askGo();
    }
    const reopenWindow=()=>{if(hadWindow&&typeof back==='function')queueMicrotask(()=>{try{back()}catch(err){console.error('return reopen',err)}})};
    let before=here()?.key,answer=null;
    sourceEntry=null;
    const onAsk=()=>{let done;answer=new Promise(resolve=>done=resolve);return done};
    if(!go(view,{source:'delegated',sub,onAsk})&&api.current!==view){
      if(!answer){reopenWindow();return false}
      if(!(await answer)){reopenWindow();return null}
      // 묻는 동안 다른 화면으로 갔으면 늦은 답으로 덮지 않는다.
      if(api.current!==from)return null;
      before=here()?.key;
      sourceEntry=null;leaveConfirmed=view;
      if(!go(view,{source:'delegated',sub})&&api.current!==view){reopenWindow();return false}
    }
    const entry=here();
    // offer:false (폰 공유로 옮기기, share-land.js): the screen itself is the destination, so no layer takes its entry.
    if(offer&&entry&&entry.key!==before&&!sourceEntry)sourceEntry={key:entry.key,view};
    if(entry&&entry.key!==before)keepReturn(before,from,back);
    return typeof open==='function'?await open():true;
  }
  // Scroll position per history entry, only for a step between screens (a layer's own list scroll stays with its owner, e.g.
  // basket-notes.js). Kept in memory, never stored. A screen drawn again after it shows (its list read again) grows back to the
  // position: the position is applied again while the screen grows (counted in frames), until it is reached and stable, or the user scrolls or touches.
  const scrollAt=new Map();let fromEntry=null,scrollWatch=null;
  function rememberScroll(key,y){
    if(!key||!Number.isFinite(y))return;
    scrollAt.delete(key);scrollAt.set(key,Math.max(0,Math.round(y)));
    while(scrollAt.size>100)scrollAt.delete(scrollAt.keys().next().value);
  }
  function restoreScroll(view){
    scrollWatch?.();scrollWatch=null;
    const y=scrollAt.get(here()?.key);
    if(!y)return;
    const panel=panelOf(view);
    const apply=()=>window.scrollTo({top:y,behavior:'instant'});
    const settled=()=>Math.abs(window.scrollY-y)<2;
    // Counted in frames, not timers (route restoration is never a delayed overwrite): it ends once the position is reached and the
    // screen has not grown for QUIET frames, or after MAX frames, or at the first scroll/touch/key of the person, or a screen change.
    const QUIET=30,MAX=240;let frames=0,still=0,observer=null,ended=false;
    const events=['wheel','touchstart','keydown','pointerdown'];
    function stop(){if(ended)return;ended=true;observer?.disconnect();events.forEach(type=>window.removeEventListener(type,stop,true));window.removeEventListener('kptu:view-changed',stop);if(scrollWatch===stop)scrollWatch=null}
    function tick(){
      if(ended)return;
      if(api.current!==view){stop();return}
      frames++;still++;
      if(!settled())apply();
      if((settled()&&still>=QUIET)||frames>=MAX){stop();return}
      requestAnimationFrame(tick);
    }
    apply();
    if(typeof ResizeObserver==='function'&&panel){observer=new ResizeObserver(()=>{still=0;apply()});observer.observe(panel)}
    events.forEach(type=>window.addEventListener(type,stop,{capture:true,passive:true}));
    window.addEventListener('kptu:view-changed',stop);
    scrollWatch=stop;
    requestAnimationFrame(tick);
  }
  // CALL-상세뒤로가기: Web2's first entry is the lowest of the unbroken run of this app's own entries (same origin and app path) under
  // the one shown, not only this document's first. A reload (phone pull-to-refresh, the phone app reopening the page, bfcache, a new
  // version) starts a new document on the entry shown while the entries below it (the list a detail was opened from) are still Web2's;
  // back() goes to them like the browser's own Back (they open as a page with their place and layers, NAV-새로고침제자리). The sign-in
  // page (login/) and other sites end the run, so the last return is still home and then the app leaves (S47-18).
  function ownEntry(item){
    try{const u=new URL(item?.url||'');return u.origin===location.origin&&u.pathname===location.pathname}catch{return false}
  }
  function firstOwnIndex(entry){
    const list=window.navigation?.entries?.()||[];
    let at=entry.index;
    while(at>0&&ownEntry(list[at-1]))at--;
    return Math.min(at,baseIndex);
  }
  // ‹ and Android back: one step back through Web2's own entries; at the first entry the
  // last return is home (D-4a ②). Returns false only when Web2 has nothing left to close.
  function back(){
    const entry=window.navigation?.currentEntry;
    if(entry&&Number.isInteger(entry.index)&&Number.isInteger(baseIndex)){
      if(entry.index>firstOwnIndex(entry)){history.back();return true}
    }else if(layers.length){history.back();return true}
    // A home still loading counts as a step taken (go() answers false then): only home itself has nothing left (the app leaves).
    if(api.current&&api.current!=='home'&&viewExists('home')){go('home',{source:'back',replaceUrl:true});return true}
    return false;
  }
  // NAV-PC앞뒤통일: the PC top line ‹ › are this router's back and forward (the same path as the browser, PWA and Android back),
  // never a record of their own. canBack/canForward tell whether a press would do anything: back stops at Web2's first entry (whose
  // last return is home, as back() above), forward only goes over Web2's own entries of this page.
  function canBack(){
    if(!api.current||!authenticatedShellReady())return false;
    const entry=window.navigation?.currentEntry;
    if(entry&&Number.isInteger(entry.index)&&Number.isInteger(baseIndex)){
      if(entry.index>firstOwnIndex(entry))return true;
    }else if(layers.length||history.length>1)return true;
    return api.current!=='home'&&viewExists('home');
  }
  function canForward(){
    if(!api.current||!authenticatedShellReady())return false;
    const nav=window.navigation,entry=nav?.currentEntry;
    if(!nav||!entry||!Number.isInteger(entry.index))return true;
    if(!nav.canGoForward)return false;
    const next=nav.entries()[entry.index+1];
    try{return !!next?.url&&new URL(next.url).pathname===location.pathname}catch{return false}
  }
  function forward(){
    if(!canForward())return false;
    history.forward();
    return true;
  }

  function scrollControlIntoView(container,control,behavior='smooth'){
    if(!container||!control||container.scrollWidth<=container.clientWidth+1)return;
    const box=container.getBoundingClientRect(),item=control.getBoundingClientRect();
    const pad=Math.min(24,Math.max(8,container.clientWidth*.06));
    const visible=item.left>=box.left+pad&&item.right<=box.right-pad;
    if(visible)return;
    const current=container.scrollLeft;
    const delta=(item.left-box.left)-(container.clientWidth-item.width)/2;
    const max=Math.max(0,container.scrollWidth-container.clientWidth);
    const left=Math.max(0,Math.min(max,current+delta));
    try{container.scrollTo({left,behavior})}catch{container.scrollLeft=left}
  }

  function keepActiveNavigationVisible(view,{behavior='smooth'}={}){
    const nav=document.querySelector('#appView>.app-nav')||document.querySelector('.app-nav');
    const navButton=nav?[...nav.querySelectorAll('.nav-btn[data-view],.nav-sub-btn[data-view]')].find(btn=>btn.dataset.view===(NAV_ALIAS[view]||view)):null;
    scrollControlIntoView(nav,navButton,behavior);
  }

  function syncNavigationState(view){
    // UI-일정탭달력기본(11/20 사용자 결정): 폰 [일정] 탭은 달력·할 일([생활]이 없는 사람은 일기까지)을 묶지만, 누르면 늘 달력(data-view="calendar" 고정)을 연다.
    // 마지막으로 본 쪽을 기억해 열지 않는다 — 잠근 일기를 보던 뒤 [일정]을 눌러도 잠금 화면이 아니라 달력. 하위 화면은 하위 줄(menu-sub-tabs.js)로.
    // 탭의 선택 표시는 mobile-tab-selection.mjs가 묶음(group)으로 칠한다(할 일에서도 [일정]이 켜짐, 일기는 서 있는 칸 — menu-model.mjs dayHome).
    // UI-PC일정묶음: the PC sidebar [일정] heads a sub menu (달력·할 일). The head (data-nav-group) keeps the
    // selected look for every screen of its group but is the current page only on its own screen (달력), like [바구니]
    // over its sub rows. [달력] repeats the head's screen (data-goto), so it is marked as the current item, not a second page.
    const target=NAV_ALIAS[view]||view;
    // BASKET-정리함이름: [노트] is its own menu item but lives on the basket panel (basket.js writes the side it shows to
    // #basketView[data-kind]). On that side [정리함] is not the current page and [노트] is; on every other screen [노트] is not marked.
    const side=document.getElementById('basketView')?.dataset,noteMode=target==='basket'&&(side?.opening||side?.kind)==='note';
    // S71-61 HWP-노트안으로: HWP 편집(hwp)은 노트 안 화면이라 메뉴 칸이 없다. 그 화면에서는 [노트] 칸이 묶음 머리처럼 켜진다(현재 쪽 표시는 아님).
    const inNote=noteMode||target==='hwp';
    document.querySelectorAll('.app-nav .nav-btn,.app-nav .nav-sub-btn:is([data-view],[data-goto]),.mobile-menu-panel :is([data-view],[data-basket-kind-nav])').forEach(btn=>{
      const own=btn.dataset.basketKindNav?noteMode:(btn.dataset.view||btn.dataset.goto)===target&&!(noteMode&&btn.dataset.view==='basket');
      btn.classList.toggle('active',own||(!!btn.dataset.basketKindNav&&inNote)||!!btn.dataset.navGroup?.split(' ').includes(target));
      if(own)btn.setAttribute('aria-current',btn.dataset.goto&&!btn.dataset.view?'true':'page');
      else btn.removeAttribute('aria-current');
    });
    // RLN1(2026-12-10 사용자 결정, 요청 4014): 보이는 줄이 화면 여럿·한 화면 안 보기를 맡는 하위 줄([읽기] — menu-model.mjs rows, topbar-actions.js가 그린다)은
    // 맡는 화면(data-nav-views)과 보기(data-nav-tab)로 고른다: 한 묶음에서 줄 하나만 — 보기가 맞는 줄, 없으면 보기 없는 줄(menu-model.mjs navRowAt과 같은 규칙).
    // 추천·아스날·돌아보기 화면(옛 주소 포함)에서는 '읽을 거리' 줄이 고른 줄이다.
    // MENU125b: 노트 화면(basket)의 보기(주소 nv)도 같은 보기 값이다 — 보드·달력·밑줄·메모 줄은 그 보기로 고른다(nvTab: highlight·comment → marks). 노트 쪽이 아닌 정리함은 [노트] 줄을 켜지 않는다.
    const nvTab={board:'board',calendar:'calendar',highlight:'marks',comment:'marks'};
    const here=place(target);
    const tab=target==='basket'?(nvTab[here.nv]||''):(here.tab||'');
    document.querySelectorAll('.app-nav .nav-sub').forEach(box=>{
      const rows=[...box.querySelectorAll('.nav-sub-btn[data-nav-views]')];
      if(!rows.length)return;
      if(target==='basket'&&!noteMode){rows.forEach(btn=>{btn.classList.remove('active');btn.removeAttribute('aria-current')});return;}
      const hits=rows.filter(btn=>btn.dataset.navViews.split(' ').includes(target));
      const pick=hits.find(btn=>btn.dataset.navTab&&btn.dataset.navTab===tab)||hits.find(btn=>!btn.dataset.navTab)||null;
      // 칸 머리와 같은 화면 줄(data-nav-entry = 그 화면)은 [일정]의 [달력]처럼 그 화면에서 '같은 화면 줄'(true) — 머리가 이 화면(page)이다.
      rows.forEach(btn=>{btn.classList.toggle('active',btn===pick);if(btn===pick)btn.setAttribute('aria-current',btn.dataset.navEntry===target?'true':'page');else btn.removeAttribute('aria-current');});
    });
    // NAV-지금칸보이기(생활 하위 줄이 여섯으로 늘며 드러남): PC·폴드 왼쪽 메뉴가 화면보다 길어 굴러갈 때(낮은 창·하위 줄이 많은 칸) 지금 칸 줄이 창 밖이면
    // 메뉴 칸 안에서만 굴려 보이게 한다(페이지는 굴리지 않는다). 보이는 줄은 건드리지 않아, 사람이 굴려 둔 자리가 화면을 바꿀 때마다 튀지 않는다.
    // 폰 틀(760px까지, topbar-actions.css)에는 이 메뉴가 없으므로 재지 않는다 — 높이를 물으면 화면을 옮길 때마다 문서 전체의 모양 계산·배치를 앞당겨 한 번 더 했다.
    if(!window.matchMedia?.('(max-width:760px)').matches){const nav=document.querySelector('.app-nav'),row=nav?.querySelector(':is(.nav-sub-btn,.nav-btn)[aria-current]');
      if(nav&&row&&nav.scrollHeight>nav.clientHeight+1){const n=nav.getBoundingClientRect(),c=row.getBoundingClientRect();
        if(c.height&&c.top<n.top)nav.scrollTop+=c.top-n.top-8;else if(c.height&&c.bottom>n.bottom)nav.scrollTop+=c.bottom-n.bottom+8;}}
    // UI-모바일메뉴순서: the phone bottom tabs are marked in one place (mobile-tab-selection.mjs): exactly one is current —
    // [메뉴] while its sheet is open, else the tab of this screen ([메뉴] for screens reached through the sheet).
    window.KPTUMobileTabs?.paint(document,{view:target,noteMode:inNote});
    // UI-PC사이드바: on the PC sidebar the top line (icon + 홈) is the home menu, so it carries the home selection.
    document.querySelectorAll('.app-nav .sidebar-brand').forEach(brand=>{
      const current=(NAV_ALIAS[view]||view)==='home';
      brand.classList.toggle('active',current);
      if(current)brand.setAttribute('aria-current','page');else brand.removeAttribute('aria-current');
    });
  }

  // 떠나기 물음(위 go 안 detail.ask). 누른 단추(초점) 아래, 없으면 가운데. 한 번에 하나만.
  let leaveConfirmed=null,leaveAsking=false,leaveStay=false,leaveClose=null,stayPop=null;
  // 물음창이 떠 있을 때의 뒤로가기(요청 4979번) = [머물기]: 물음창만 닫고, 떠난 칸으로 되돌아가 아래 화면(노트·창)은 그대로 둔다.
  // 물음창은 기록 칸을 쓰지 않아(history:false) 뒤로가기가 아래 겹·창의 칸을 떠난다 — 그 걸음을 되돌린다. 창(.modal)의 뒤로가기 듣기
  // (mobile-modal-history.js)도 같은 판정을 물어, 어느 쪽이 먼저 불려도 창을 닫지 않는다(같은 사건은 한 번만 되돌린다).
  function stayOnAsk(event){
    if(event&&event===stayPop)return true;
    const from=fromEntry?.key,delta=traverseDelta;
    if(!leaveAsking||returningTo||releasing||layerReturn||!from||!delta)return false;
    stayPop=event;leaveStay=true;
    returningTo=from;history.go(-delta);
    leaveClose?.();
    return true;
  }
  function askLeave(text,onLeave,{ok='나가기',onStay=null}={}){
    if(leaveAsking){onStay?.();return}leaveAsking=true;leaveStay=false;leaveClose=null;
    const at=document.activeElement,anchor=at&&at!==document.body&&at.getClientRects?.().length?at:null;
    // 뒤로가기를 되돌리는 중(restoreRoutePosition)이면 끝난 뒤에 묻는다: 물음창도 기록 칸을 하나 쓰므로 겹치지 않게.
    const settled=()=>new Promise(done=>{let n=0;const tick=()=>{if(!returningTo||++n>60)done();else requestAnimationFrame(tick)};tick()});
    settled().then(()=>import('./small-notice.js')).then(({askConfirm,closeAsk})=>{
      if(leaveStay)return false; // 물음창이 뜨기 전에 뒤로가기가 왔다
      const answer=askConfirm(anchor,{text,ok,cancel:'머물기',danger:true,history:false});leaveClose=closeAsk;
      return answer;
    }).then(ok=>{leaveAsking=false;leaveClose=null;if(ok&&!leaveStay)onLeave();else onStay?.()},err=>{leaveAsking=false;leaveClose=null;console.error('leave ask',err);onStay?.()});
  }

  function go(view,{scroll=true,source='api',updateUrl=true,replaceUrl=false,allowUnloaded=false,sub=null,areas=false,hold=false,onAsk=null,windows=null}={}){
    if(view==='projects')areas=true;
    if(!sub&&ALIAS_SUB[view])sub=ALIAS_SUB[view];
    ({view,sub}=placeOf(viewName(view),sub));sub=subName(view,sub);
    if(!view||!authenticatedShellReady()||returningTo)return false;
    // SEC-기능PIN잠금 ②: 잠긴 기능은 화면 프로그램을 받기 전(아래 lazy 불러오기보다 앞)에 잠금 화면(?view=lock)으로 보낸다.
    // 메뉴·주소·뒤로가기·원문 열기·시작 화면이 모두 여기를 지난다. 판정·보내기는 feature-lock.js 한 곳.
    if(view!=='lock'&&window.KPTUFeatureLock?.guard?.(view,{source,sub}))return false;
    const lazy=window.KPTUViewLoader;
    // STAB-노트폴더시험: a view still loading switches only if nothing was opened after it was asked for. Otherwise a slow
    // module (calendar) took the screen and the address back from a view opened while it loaded.
    const request=++goSeq;
    if(!allowUnloaded&&lazy?.isLoaded&&!lazy.isLoaded(view)){
      const requestedEntry=window.navigation?.currentEntry?.key,requestedUrl=location.href,windows=window.KPTUMobileModalHistory?.openNow?.(); // 옮기면서 닫을 창: 누른 때 떠 있던 것만(받는 사이 연 창은 그대로)
      window.KPTURuntime?.turns?.front(view); // 누른 화면의 읽기가 앞줄(읽기 차례표)
      const opened=window.KPTUOpeningView?.(); // SPEEDNAV: 받는 동안 본문 자리에 회색 빈 줄(opening-view.mjs, 메뉴 누름과 같은 부품)
      lazy.load(view).then(()=>{
        if(request!==goSeq)return false;
        // S70-15 QA-간헐실패: 기다리는 사이 폰 [메뉴] 창이나 계정 메뉴(각자 자기 기록 칸을 쌓는다)를 열었으면 그것도 '뒤에 연 것'이다.
        // 그대로 바꾸면 새 화면 기록 칸이 그 창의 칸 위에 쌓이고 창 표시까지 물려받아, 창을 닫는 뒤로가기가 앞 화면으로 돌아가 버린다.
        if(window.KPTUMenuPanel?.isOpen?.())return false;
        if(source==='popstate'&&(requestedEntry?window.navigation?.currentEntry?.key!==requestedEntry:location.href!==requestedUrl))return false;
        return go(view,{scroll,source:source==='popstate'?'popstate':'lazy-ready',updateUrl,replaceUrl,allowUnloaded:true,sub,areas,hold,windows});
      }).catch(err=>{console.error('view lazy load',view,err);if(request===goSeq)window.KPTURuntime?.turns?.front(api.current)}).finally(()=>opened?.());
      return false;
    }
    const target=panelOf(view);
    if(!target)return false;
    const entry=window.navigation?.currentEntry;
    const canRestoreHistory=!!(routeEntry&&entry&&Number.isInteger(entry.index)&&routeEntry.index!==entry.index);
    // UI-알림창정리(S61-31) 화면 떠나기 묻기: 쓰던 내용이 있는 화면은 detail.ask('물음')를 부른다. 이미 [나가기]로 답한 이동이면
    // true(그대로 떠남), 아니면 물음을 적어 두고 false — 라우터가 이동을 멈추고 공용 작은 확인창으로 묻는다. [나가기]면 같은 이동을
    // 다시 하고(뒤로가기는 같은 기록 칸으로) 그때 ask()는 true다. 저장 중처럼 묻지 않고 막을 때는 지금처럼 preventDefault().
    const confirmed=leaveConfirmed===view;leaveConfirmed=null;
    const asks=[];
    // S67-23 잠김 멈춤(hold): 잠금 문지기(feature-lock.js)가 보던 화면을 잠금 화면으로 가릴 때와, PIN을 풀고 그 화면으로 돌아올 때 true.
    // 떠나는 화면은 쓰던 것을 버리지도 묻지도 않고 그대로 둔다(화면은 숨겨져 안 보임). 돌아오면 그대로 다시 보인다.
    const before=new CustomEvent('kptu:before-view-change',{cancelable:true,detail:{view,source,canRestoreHistory,confirmed,hold,windows,ask:text=>{if(confirmed)return true;asks.push(String(text||''));return false}}});
    window.dispatchEvent(before);
    // 잠금으로 가리는 이동(hold)은 쓰던 화면이 막거나 물을 수 없다(잠금이 늘 먼저).
    if(!hold&&(before.defaultPrevented||asks.length)){
      const backTo=source==='popstate'?window.navigation?.currentEntry?.key:null;
      if(source==='popstate')restoreRoutePosition();
      // onAsk(openFrom): 답(나가기 true·머물기 false)만 알려 주면 걸음은 부른 쪽이 다시 한다.
      const answered=before.defaultPrevented?null:onAsk?.();
      if(!before.defaultPrevented)askLeave(asks[0],()=>{
        if(answered){answered(true);return}
        leaveConfirmed=view;
        const again=()=>{leaveConfirmed=view;go(view,{scroll,source:source==='popstate'?'api':source,updateUrl,replaceUrl,allowUnloaded,sub,areas,windows})};
        // 뒤로·앞으로 간 이동은 그 기록 칸으로 다시 간다. 칸이 없어졌으면(앞으로 가기 뒤 물음창 기록) 같은 화면을 새로 연다.
        if(backTo&&backTo!==window.navigation?.currentEntry?.key&&window.navigation?.entries?.().some(e=>e.key===backTo)){try{window.navigation.traverseTo(backTo).committed?.catch(again)}catch{again()}return}
        again();
      },{onStay:answered?()=>answered(false):null});
      return false;
    }
    const changing=!!api.current&&api.current!==view;
    const writes=updateUrl&&(appReady()||authenticatedShellReady());
    holdForWindow();
    const held=windowHeld,under=windowUnder,late=writes&&source!=='popstate'&&(changing||lateSteps.length)?releasing-(closing?1:0):0;
    if(changing){
      // The screen left keeps its scroll position on its own entry: the entry shown now (a step), or the one just left (Back/Forward).
      if(source==='popstate'){if(fromEntry)rememberScroll(fromEntry.key,fromEntry.y)}
      else rememberScroll(entry?.key,window.scrollY);
    }
    const steps=lateSteps,leftY=window.scrollY;
    if(api.current!==view){forgetLayers();pickNow=null}
    if(late>0){releasing=late;windowHeld=held;windowUnder=under;lateSteps=addLateStep(steps,{view,sub,replace:replaceUrl||source==='api',y:leftY});watchBacks()}
    document.querySelectorAll('#appView .view-panel').forEach(panel=>panel.classList.toggle('hidden',panel!==target));
    // 앱 점검 05(이슈 4488번): 지금 보이는 화면 이름을 html에 한 번 표시한다(data-kptu-view = 화면 칸 id에서 View를 뗀 이름). 화면 칸을 바꾸는 이 한 곳에서 같은 순간에 붙이므로
    // 늦게 붙어 깜박이지 않는다. CSS는 '지금 어느 화면인가'를 :has(보이는 화면 칸)으로 문서 전체를 뒤져 묻지 않고 이 표시를 본다(topbar-actions.css 검색 화면 머리 줄).
    document.documentElement.dataset.kptuView=target.id.replace(/View$/,'');
    // 요청 5177: 이 칸의 프로그램(basket.js)이 붙기 전 첫 열기에는 여는 쪽을 data-opening에 적어 둔다 — 메뉴·화면 이름이 '잊지 말기'로 보였다가 '노트'로 바뀌지 않게.
    // 실제로 보이는 쪽은 지금처럼 basket.js가 적는 data-kind이고, 그때 이 표시는 지워진다. 앱 시작의 go는 쪽을 넘기지 않으므로 주소에서 읽는다.
    if(view==='basket'&&!target.dataset.kind&&(sub||(source==='startup'&&(subFromUrl(view)||ALIAS_SUB[new URLSearchParams(location.search).get(VIEW_PARAM)])))==='note')target.dataset.opening='note';
    syncNavigationState(view);
    api.current=view;api.sub=sub;
    const navBehavior=['restore','ready','session','popstate'].includes(source)?'auto':'smooth';
    requestAnimationFrame(()=>keepActiveNavigationVisible(view,{behavior:navBehavior}));
    if(writes&&!(late>0))syncUrl(view,{replace:replaceUrl||source==='api',sub});
    rememberRoute();
    if(scroll)window.scrollTo({top:0,behavior:'instant'});
    const detail={view,source,sub,...(before.detail.retainBasketDraft?{retainBasketDraft:true}:{}),...(areas?{areas:true}:{}),...(hold?{hold:true}:{})};
    window.dispatchEvent(new CustomEvent('kptu:view-changed',{detail}));
    for(const fn of hooks.get(view)||[]){
      try{fn(detail)}catch(err){console.error('view hook',view,err)}
    }
    if(changing&&source==='popstate')restoreScroll(view);
    // NAV-PC뒤로직전: coming back (or forward) to a screen on a picked item's entry shows that item, not the one seen last.
    if(source==='popstate')showPick();
    return true;
  }

  // MENU125b(2026-12-17 사용자 결정, 안 A): 옛 밑줄·메모 주소 둘 — 저장한 글 보기(?view=reading&tab=marks|memos)와 노트의 옛 '밑줄' 폴더
  // (?view=basket&pane=note&folder=news-hl) — 는 노트 안 [밑줄·메모] 칸(?view=basket&pane=note&nv=highlight|comment)으로 연다.
  // 옛 이름을 새 주소로 바꾸는 곳은 여기 하나다: 이 파일이 붙을 때(첫 화면을 고르기 전 — 맨 아래) 한 번, 그 뒤 뒤로·앞으로 올 때마다(restoreFromUrl).
  // 그래서 화면들은 처음부터 새 주소만 읽고, 옛 화면·옛 전환 줄을 먼저 그렸다가 바꾸지 않는다(RC5-01).
  // 주소만 고쳐 쓰고(기록 칸을 늘리지 않음 — replaceState) 저장된 보기 값은 건드리지 않는다.
  function legacyAddress(){
    const params=new URLSearchParams(location.search),view=params.get(VIEW_PARAM);
    // 요청 5505번: 설정으로 옮긴 장의 옛 주소. 텔레그램 봇 동의 뒤 돌아오는 주소(?view=profile&tgbot=linked — 서버가 정함)는 봇 연결 장이다(값은 settings-view.js가 읽고 지운다).
    const old=params.get('pane')||(view==='profile'&&params.has('tgbot')?'tgbot':null),moved=placeOf(view,old);
    if(moved.view!==view){
      params.set(VIEW_PARAM,moved.view);params.set('pane',moved.sub);
      history.replaceState(history.state,'',location.pathname+'?'+params+location.hash);
      return;
    }
    const nv=view==='reading'?{marks:'highlight',memos:'comment'}[params.get('tab')]
      :view==='basket'&&params.get('pane')==='note'&&params.get('folder')==='news-hl'?'highlight':null;
    if(!nv)return;
    params.set(VIEW_PARAM,'basket');params.set('pane','note');params.set('nv',nv);params.delete('tab');params.delete('folder');
    history.replaceState(history.state,'',location.pathname+'?'+params+location.hash);
  }
  function restoreFromUrl(source='restore'){
    if(!appReady())return false;
    legacyAddress();
    const view=viewFromUrl();
    if(!view)return false;
    const written=new URLSearchParams(location.search).get(VIEW_PARAM);
    const sub=subFromUrl(view)||subName(view,ALIAS_SUB[written]);
    if((written!==null&&written!==view&&written!==urlName(view))||(view==='weekly'&&written!=='weekly'))syncUrl(view,{replace:true,sub,keepPlace:true});
    const target=panelOf(view);
    if(api.current===view&&target&&!target.classList.contains('hidden')){
      // A back/forward step inside one screen can only change its side (?pane=): the screen is told, the rest stays.
      if((api.sub||null)!==sub){api.sub=sub;window.dispatchEvent(new CustomEvent('kptu:sub-changed',{detail:{view,sub}}));}
      syncNavigationState(view);
      requestAnimationFrame(()=>keepActiveNavigationVisible(view,{behavior:'auto'}));
      rememberRoute();
      return true;
    }
    noteAlias(written);
    const areas=written==='projects'||!!new URLSearchParams(location.search).get('project')||(view==='meetings'&&new URLSearchParams(location.search).get('areas')==='1');
    return go(view,{scroll:false,source,updateUrl:false,sub,areas});
  }

  function on(view,fn){
    if(!hooks.has(view))hooks.set(view,new Set());
    hooks.get(view).add(fn);
    return()=>hooks.get(view)?.delete(fn);
  }

  function detect(){
    const panel=[...document.querySelectorAll('#appView .view-panel')].find(x=>!x.classList.contains('hidden'));
    // 칸 하나를 두 화면이 쓰면(PANEL_OF, 주간 보고 = 업무일지 칸) 지금 화면이 그 칸의 것일 때 그대로 둔다.
    if(panel&&api.current&&panelOf(api.current)===panel)return api.current;
    return panel?.id?.replace(/View$/,'')||null;
  }

  function handleUiReady(){
    if(!appReady())return false;
    api.current=detect();
    return restoreFromUrl('ready');
  }

  // UI-PC손맛묶음 ⑤: the PC left menu rows are real links (href = the screen's address). A plain press opens the screen here through go();
  // Ctrl/⌘/Shift-press (and the middle button, which sends no click) is left to the browser: a new tab or window with that address.
  // Every click handler that turns a menu link into go() asks this one rule (here, loader-v2.js, topbar-actions.js [노트]).
  function leaveToBrowser(e,control){
    return !!control?.matches?.('a[href]')&&(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey);
  }

  function bind(){
    if(bound)return;
    bound=true;
    document.documentElement.dataset.kptuRouterBound='1';
    api.current=detect();
    document.addEventListener('click',e=>{
      const control=e.target.closest?.('[data-view],[data-goto]');
      if(!control||leaveToBrowser(e,control))return;
      const view=control.dataset.view||control.dataset.goto;
      if(!view)return;
      if(control.matches('a[href]'))e.preventDefault();
      go(view,{source:'delegated'});
    });
    document.querySelectorAll('[data-core-brand]').forEach(brand=>{
      if(brand.dataset.coreHomeBound==='1')return;
      brand.dataset.coreHomeBound='1';
      brand.addEventListener('click',e=>{
        if(!appReady()||leaveToBrowser(e,brand))return;
        e.preventDefault();
        go('home',{source:'brand'});
      });
    });
    if(api.current)syncNavigationState(api.current);
    if(appReady())handleUiReady();
  }

  // setSub: the screen shown changed its own side by itself (phone switch, 정리함의 [챙길 것]): one history entry for it, like a menu step.
  // replace=true only corrects the address to what the screen really shows (a step it had to refuse).
  function setSub(view,sub,{replace=false}={}){
    if(api.current!==view||!SUB_PARAMS[view]||!authenticatedShellReady())return false;
    sub=subName(view,sub);
    holdForWindow();
    if(releasing){pendingSub={view,sub,replace:replace&&pendingSub?.replace!==false};return true}
    return writeSub(view,sub,{replace});
  }
  function writeSub(view,sub,{replace=false}={}){
    if((api.sub||null)===sub&&subFromUrl(view)===sub)return true;
    api.sub=sub;
    syncUrl(view,{replace,sub});
    rememberRoute();
    syncNavigationState(view);
    return true;
  }

  // syncNavigation: repaint the menu marks for the current view (menu-layout.js calls it after the menu order changes).
  // S48-30: 로그아웃·다른 사람으로 바뀔 때(loader-v2 handleIdentityChange) 앞 사람의 '열린 항목' 칸(그 사람의 자료 id)을 주소에서 지운다.
  // 화면·쪽·창·보기 방식·날짜 칸(?view=·?pane=·areas·chip·day·mode·date·box·tab·by·shelf)은 남긴다 — 다음 로그인·다시 읽기에서 같은 화면은 열되
  // 앞 사람의 열린 노트·할 일·보고·조직·폴더는 되살리지 않는다(자리는 같은 로그인 안의 새로고침용).
  const ITEM_KEYS=['note','doc','folder','org','call','task','report','room','rday','at','pf','read','plant','occ'];
  function dropPlaces(){
    const u=new URL(location.href);let changed=false;
    for(const key of ITEM_KEYS)if(u.searchParams.has(key)){u.searchParams.delete(key);changed=true}
    if(changed)history.replaceState(history.state,'',u.pathname+(u.search||'')+u.hash);
    return changed;
  }
  // askGo: a menu press that waits for its screen program to load takes a place in line now; stillLatest(token) tells later whether a newer
  // go() was asked meanwhile (then the late press must not take the screen back from it).
  const askGo=()=>++goSeq;
  const stillLatest=token=>token===goSeq;
  const api={current:null,sub:null,panelOf,placeOf,go,leaveToBrowser,askGo,stillLatest,setSub,place,setPlace,dropPlaces,on,noteAlias,takeEntry,detect,bind,restoreFromUrl,keepActiveNavigationVisible,back,forward,canBack,canForward,openFrom,keepBack,adoptSourceWindow,staying:stayOnAsk,layer:{open:openLayer,settling:layerSettling,backs:()=>releasing-(closing?1:0)-(windowHeld?1:0)},pick:{record:recordPick,on:onPick},syncNavigation:()=>{if(api.current)syncNavigationState(api.current)}};
  legacyAddress(); // 첫 화면 이름을 정하는 loader-v2.js·화면 모듈이 주소를 읽기 전에
  window.KPTURouter=api;
  // NAV-PC앞뒤통일: one notice after the history position or the screen changed, so the top line repaints ‹ › from canBack/canForward.
  let moveQueued=false;
  function movedSoon(){
    if(moveQueued)return;moveQueued=true;
    queueMicrotask(()=>{moveQueued=false;window.dispatchEvent(new CustomEvent('kptu:history-moved'))});
  }
  window.addEventListener('kptu:view-changed',movedSoon);
  window.addEventListener('kptu:app-ui-ready',handleUiReady);
  // currententrychange comes before popstate and names the entry left, so a traversal's
  // direction is known without a navigate listener (which would change traversal timing).
  const nav=window.navigation;
  nav?.addEventListener('currententrychange',e=>{
    const from=e.from?.index,to=nav.currentEntry?.index;
    traverseDelta=e.navigationType==='traverse'&&Number.isInteger(from)&&Number.isInteger(to)?to-from:0;
    // The scroll position still belongs to the entry left (the screens change on popstate, after this).
    if(e.navigationType==='traverse')fromEntry=e.from?.key?{key:e.from.key,y:window.scrollY}:null;
    pickLeft=e.navigationType==='traverse'?e.from?.key||null:null;
    rememberRoute();
    movedSoon();
  });
  // 판(bottom-sheet.js)을 연 채 새로고침하면 판의 기록 칸만 남아 뒤로가기가 한 번 헛돈다: 그 칸을 떠난다(아래가 다른 주소면 표시만 뺀다).
  const SHEET='kptuBottomSheet';
  let sheetUnder=null;
  function leaveLostSheet(){
    sheetUnder=null;
    if(!history.state?.[SHEET])return;
    const entry=here(),below=entry?entryAt(entry.index-1):null;
    if(below?.sameDocument&&below.url===location.href){sheetUnder=below.key;history.back();return}
    const state={...history.state};delete state[SHEET];history.replaceState(state,'',location.href);
  }
  leaveLostSheet();
  pickSeen();
  window.addEventListener('popstate',event=>{
    pickSeen();
    if(sheetUnder&&window.navigation?.currentEntry?.key===sheetUnder){event.stopImmediatePropagation();traverseDelta=0;leaveLostSheet();return}
    const leftWindow=window.KPTUMobileModalHistory?.arrived?.(event)||null;
    if(returningTo&&window.navigation?.currentEntry?.key===returningTo){returningTo=null;traverseDelta=0;rememberRoute();return;}
    if(stayOnAsk(event)){traverseDelta=0;return}
    onTraversal(leftWindow);
    traverseDelta=0;
    forwardAgain();
    returnHere();
    movedSoon();
  });
  window.addEventListener('kptu:session-changed',e=>{
    if(!e.detail?.session){api.current=null;routeEntry=null;returningTo=null;forgetLayers();reopeners.clear();returns.clear();returned.clear();pickSteps.clear();movedSoon();return}
    if(appReady())restoreFromUrl('session');
  });
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});
  else bind();
})();
