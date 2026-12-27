(async()=>{
  const startup=window.__KPTU_STARTUP__;
  startup?.mark('loaderStart');
  // PERF-첫로딩 P3(시작 사슬 펴기): 뒤 단계에서 부를 파일을 앞 단계에서 받아만 둔다(modulepreload — 실행하지 않음, 실행 순서는 아래 await 그대로).
  // 주소는 import()와 같은 글자라 Pages 빌드가 같은 해시 번호를 붙인다. 기능 모듈은 로그인 확인 뒤에만 이 목록에 넣는다.
  // PERF-첫로딩 P4: /*static-chain*/ 목록에는 뿌리 파일만 적는다. Pages 빌드(scripts/build-pages.mjs fillStaticChains)가 그 정적 import 사슬 전체를 채운다
  // (modulepreload는 적힌 파일만 받으므로, 사슬을 단계마다 줄 서서 받지 않게).
  const preload=paths=>{for(const path of paths){const link=document.createElement('link');link.rel='modulepreload';link.href=path;document.head.appendChild(link)}};
  // SHARE-저장하나(요청 4992): 폰 공유로 새로 열렸으면 공유한 칸을 앱에 미리 묻는다(아래 로그인 확인 뒤, 라우터가 주소를 읽기 전에 쓴다). 그 밖에는 아무것도 하지 않는다.
  const firstSearch=location.search; // 아래 로그인 단계가 handoff를 주소에서 지우기 전 글자
  const shareStart=/KPTUAndroid/i.test(navigator.userAgent||'')&&/[?&](share|handoff)=/.test(firstSearch)
    ?import('./share-start.mjs').then(async m=>{const answer=await m.askShareStart(window,firstSearch);return()=>m.placeShareStart(window,answer)}).catch(()=>null):null;
  const runtimeReady=import('./runtime-client.js');
  // 로그인 확인에 쓰는 파일(기능 모듈 아님): 차례로 실행하되 받기는 처음에 한꺼번에.
  preload(/*static-chain*/['./auth-bootstrap.js','./auth-service.js']);
  await Promise.all([
    import('./native-auth-bridge.js'),
    import('./calendar-return-bridge.js')
  ]);
  if(window.__KPTU_NATIVE_BRIDGE__||window.__KPTU_CALENDAR_BRIDGE__)return;
  // 구글 연결에서 돌아왔을 때만: 마무리 표를 로그인 확인보다 먼저 주소에서 꺼내 지운다(로그인 화면으로 가는 주소에 실리지 않게).
  const googleReturn=/[#&]gfin=|[?&]google=(?:finish|error)/.test(location.search+location.hash)?await import('./google-connect-return.js'):null;
  const googleTicket=googleReturn?.takeGoogleReturn();
  await runtimeReady;
  await window.KPTURuntime.login.ready; // 돌아온 로그인 값 처리와 주소 정리를 다른 무엇보다 먼저 끝낸다.
  await Promise.all([
    import('./auth-bootstrap.js'),
    import('./auth-service.js')
  ]);

  const lockPrivateUi=()=>{
    document.body?.classList.add('kptu-session-pending');
    document.body?.classList.remove('kptu-workspace-shell');document.documentElement.classList.remove('kptu-workspace-shell'); // 앱 점검 05: html에도 같은 표시(CSS가 html:has(body…) 대신 본다)
    for(const id of ['appView','accessDeniedView','bootView']){
      const el=document.getElementById(id);
      if(!el)continue;
      el.classList.add('hidden');
      el.setAttribute('aria-hidden','true');
      el.inert=true;
      if(id!=='bootView'){
        el.replaceChildren();
        el.remove();
      }
    }
    document.querySelectorAll('.modal,[role="dialog"]').forEach(el=>{
      el.classList.add('hidden');
      el.setAttribute('aria-hidden','true');
      el.inert=true;
    });
    window.KPTURuntime.context?.clear?.();
    window.__KPTU_RESET_PRIVATE_STATE__?.();
    window.__KPTU_BOOT_CONTEXT__=null;
    window.__KPTU_BOOT_PROFILE__=null;
    delete window.__KPTU_BOOT_MEMBERSHIP_PROMISE__;
    delete window.__KPTU_AUTHENTICATED_BOOT_SESSION__;
  };
  const loginUrl=()=>window.KPTUAuth.loginUrl(location.href);
  // 로그아웃·다른 사람으로 바뀜: 이 기기의 작은 사진 사본(od-thumb-cache.js photo 칸)을 지운 다음 화면을 넘긴다. 어느 화면에서 나가도 여기 한 곳이 지운다.
  // 내용은 이미 가렸으므로 잠깐 기다리되, 저장 칸이 답하지 않으면 LEAVE_MS 뒤에 그냥 넘어간다(키에 주인이 있어 남아도 다른 사람에게 보이지 않음).
  const LEAVE_MS=1000;
  const leaveAfterClear=go=>{
    const cleared=import('./od-thumb-cache.js').then(()=>window.ODThumbCache.clearPhotos()).catch(()=>{});
    void Promise.race([cleared,new Promise(done=>setTimeout(done,LEAVE_MS))]).then(go);
  };
  const redirectToLogin=()=>{
    lockPrivateUi();
    location.replace(loginUrl());
  };
  const sessionOwner=value=>{
    if(value?.user?.id)return value.user.id;
    try{
      const part=String(value?.access_token||'').split('.')[1];
      if(!part)return '';
      const normalized=part.replace(/-/g,'+').replace(/_/g,'/');
      return JSON.parse(atob(normalized+'='.repeat((4-normalized.length%4)%4)))?.sub||'';
    }catch{return ''}
  };
  window.KPTUAuthGate={lock:lockPrivateUi,loginUrl,redirect:redirectToLogin};

  startup?.mark('sessionCheckStart');
  const hadSession=!!window.KPTURuntime.session.read();
  const authenticated=await window.KPTURuntime.session.ensure().catch(()=>false);
  startup?.mark('sessionCheckComplete',{authenticated});
  if(!authenticated){
    startup?.mark('routeResolved',{route:'login'});
    // 여는 사이 로그인이 끝난 것으로 확인됨(저장된 로그인이 지워짐)도 로그아웃과 같다. 처음 온 사람·잠깐 끊긴 연결은 그대로 바로 넘긴다.
    if(hadSession&&!window.KPTURuntime.session.read()){lockPrivateUi();leaveAfterClear(()=>location.replace(loginUrl()))}
    else redirectToLogin();
    return;
  }
  if(shareStart)(await shareStart)?.();
  // 로그인 확인 뒤: 다음 묶음(앱 바탕·사업 공간 확인 — 로그인한 누구나 받는 것)은 첫 묶음과 함께 받아만 둔다.
  // 화면 기능 모듈(view-loader·창 그릇 등)은 사업 공간 소유자로 확인된 뒤에만 받는다(비구성원은 거절 화면만, nonmember-access 시험).
  preload(/*static-chain*/['./action-labels.js','./topbar-actions.js','./context-menu.js','./select-menu.js','./date-field.js','./team.js']);

  // 구글 연결 마무리는 로그인한 이 화면이 부른다. 답을 받은 뒤에 첫 화면을 그린다(연결 안 됨을 먼저 그렸다 바꾸지 않게).
  if(googleTicket){await googleReturn.finishGoogleReturn(window.KPTURuntime,googleTicket);if(!window.KPTURuntime.session.read()){redirectToLogin();return}}

  const bootSession=window.KPTURuntime.session.read();
  const bootOwner=sessionOwner(bootSession);
  // APP-다시열림: 폰 앱이면 다시 열기 직전에 까닭(종류만)을 앱 기록에 남긴다(app/phone-reopen.js 설명). 앱이 아니면 아무것도 하지 않는다.
  const markReopen=kind=>{try{window.KPTUAppShell?.postMessage?.('reopen:mark:'+kind)}catch{}};
  const handleIdentityChange=next=>{
    const nextOwner=sessionOwner(next);
    if(next&&nextOwner&&nextOwner===bootOwner)return;
    lockPrivateUi();
    try{window.KPTURouter?.dropPlaces?.()}catch{}
    leaveAfterClear(()=>{
      if(next&&nextOwner){markReopen('session');location.reload()}
      else location.replace(loginUrl());
    });
  };
  window.addEventListener('kptu:session-changed',event=>handleIdentityChange(event.detail?.session||null));
  window.addEventListener('storage',event=>{
    if(event.key!==window.KPTURuntime.config.sessionKey)return;
    handleIdentityChange(window.KPTURuntime.session.read());
  });
  window.addEventListener('pageshow',async event=>{
    if(!event.persisted)return;
    lockPrivateUi();
    const valid=await window.KPTURuntime.session.ensure().catch(()=>false);
    if(!valid){location.replace(loginUrl());return}
    markReopen('bfcache');
    location.reload();
  });
  // 요청 4488(CC144): 소속 확인과 거기에 줄 선 시작 읽기(잠금 설정 → 구글 일정·할 일, 내 프로필·기능 목록)는 로그인이 확인된 바로 여기서 보낸다.
  // 전에는 아래 공용 프로그램 열 개를 받고 실행한 뒤에야 소속을 물어, 그 시간(PC 약 0.3초·느린 폰 0.6초 넘게)이 뒤에 선 읽기 줄 전체
  // (소속 → 잠금·프로필 → 구글)와 작업공간 확인에 그대로 더해졌다. 소속 확인은 로그인(세션)만 쓰고 공용 프로그램을 쓰지 않으므로 함께 간다.
  // 차례는 그대로다: 세션 확인 → 소속 확인 → (소속 있는 사람만) 잠금·프로필 → (잠기지 않았을 때만) 구글. 묻는 주소·횟수도 같다.
  // 화면을 여는 때도 그대로다 — 아래 공용 프로그램을 다 받은 뒤에야 로그인된 바탕을 보이고, 첫 화면은 작업공간·잠금 확인 뒤에 그린다.
  window.__KPTU_AUTHENTICATED_BOOT_SESSION__=bootSession;
  const bootUserId=bootSession?.user?.id||'';
  if(bootUserId){
    startup?.mark('workspacePrefetchStart');
    startup?.mark('membershipCheckStart');
    const membershipPath='/rest/v1/app_workspace_members?user_id=eq.'+encodeURIComponent(bootUserId)+'&select=workspace_id,role,workspace:app_workspaces(id,slug,name)&limit=1';
    window.__KPTU_BOOT_MEMBERSHIP_PROMISE__=window.KPTURuntime.api(membershipPath)
      .then(rows=>{startup?.mark('workspacePrefetchComplete');startup?.mark('membershipCheckComplete');return {ok:true,rows}})
      .catch(error=>{startup?.mark('workspacePrefetchFailed');startup?.mark('membershipCheckFailed');return {ok:false,error}});
  }
  // APP-기록+이름바꾸기(S67-44): 내가 고친 메뉴·분류 이름(내 프로필 custom_words, owner RLS로 내 행만)을 업무공간 소유자로 확인된 뒤 한 번 읽는다
  // (비구성원은 데이터 요청 없음). app/brand/custom-words.mjs가 이 약속을 기다리므로, 아래 첫 화면 모듈(word()를 쓰는 topbar-actions 등)은
  // 첫 그리기 전에 고친 이름을 안다 — 그래서 이 줄은 그 import보다 먼저 있어야 한다(tests/custom-words.test.mjs).
  // 칸이 아직 없는 서버(DB 적용 전)·실패 → 고친 이름 없이(얼굴 기본값) 연다. 기기에는 남기지 않는다.
  // S71-32: 예전에는 3.5초(요청마다 3초) 안에 못 받으면 기본 이름으로 열었다. 폰에서 소속 확인이 늦으면 남은 시간이 짧아 자주 넘겨,
  // 그 접속 내내 메뉴·하단바가 기본 이름(예: 거래처·직원·활동 기록)으로 보였다(사용자 폰, 내 프로필 이름 바꾸기 상자는 따로 새로 읽어 고친 이름이 보여 어긋남).
  // 이제 다른 시작 읽기(소속 확인)와 같은 기다림으로 받는다: 고친 이름은 이 한 번 읽은 값이 유일한 주인이고, 늦어도 기본 이름으로 굳지 않는다.
  // S67-62: 같은 때 서버 기능 목록(app_my_features, GET 읽기)도 한 번 읽는다 — 바탕 낱말 묶음(운영자 허용 표 'nojo_words' 등,
  // app/brand/custom-words-model.mjs)을 첫 그리기 전에 알기 위해. 둘은 따로 실패한다(못 읽으면 그쪽만 없음). 값: {custom_words, features}.
  // 이 답은 my-features.js가 같은 사람의 첫 물음에 그대로 쓴다(window.__KPTU_BOOT_FEATURES__, 같은 주소를 두 번 묻지 않음).
  // SPEED117(요청 4488): 소속이 확인되면(위 소속 확인 — 소속 없는 사람에게는 아무것도 더 묻지 않는다) 잠금 설정 읽기(내 것만 — 잠금 화면이 떠 있어도
  // 허락된 읽기)를 바로 시작한다. 아래 첫 화면 잠금 확인이 이 결과를 쓴다. 홈 오늘 [하루]로 시작하고 앱 전체가 잠기지 않았으면 구글 일정·할 일 읽기를
  // 바로 보내 둔다(home-first-reads.mjs 한 곳의 주소). 전에는 홈 프로그램을 받고 실행한 뒤에야 물어, 구글 지연(약 1초)이 화면이 보인 뒤에 그대로 더해졌다.
  // 업무일지가 같은 주소를 처음 물을 때 이 결과를 받아 쓰고(KPTURuntime.prefetch — 메모리만), 그리는 것은 지금처럼 작업공간·잠금 확인 뒤 업무일지가 한다.
  // 앱 전체 잠금이 켜져 있거나 잠금 설정을 못 읽었으면 보내지 않는다(잠긴 동안 자료를 받지 않는다 — app-lock-whole 시험). 기다리지 않는다.
  const earlyLock=Promise.resolve(window.__KPTU_BOOT_MEMBERSHIP_PROMISE__).then(member=>member?.ok&&Array.isArray(member.rows)&&member.rows.length===1
    ?import('./feature-lock.js').then(m=>{void m.ready();return m}):null).catch(()=>null);
  // CC130: 식물·옷장으로 시작하면 노트 폴더 읽기도 같은 규칙(소속 확인 뒤, 앱 전체 잠금이 아닐 때만)으로 미리 보낸다(view-first-reads.mjs 한 곳의 주소).
  Promise.all([earlyLock,import('./home-first-reads.mjs'),import('./view-first-reads.mjs'),window.__KPTU_BOOT_MEMBERSHIP_PROMISE__]).then(async([lock,reads,views,member])=>{
    const paths=[...reads.homeFirstReadPaths(location.search),...views.viewFirstReadPaths(location.search,member?.rows?.[0]?.workspace_id)];
    if(!lock||!paths.length)return;
    await lock.ready();
    if(lock.appLocked())return;
    for(const path of paths)window.KPTURuntime.prefetch?.(path);
  }).catch(err=>console.warn('home first reads',err?.name||'Error'));
  const BOOT_WORDS_MS=15000; // 소속 확인과 같은 기다림(runtime-client.js 기본 15초)
  // 앱 점검 06 다(이슈 4488번): 내 프로필 한 줄을 시작 때 한 번만 읽는다. 전에는 여기서 custom_words를 읽고, 뒤(아래 view-prefs.js load)에서 같은 줄의
  // view_prefs를 또 읽어 시작 물음이 한 단 더 줄을 섰다. 이제 두 칸을 함께 읽어 그 줄을 view-prefs.js에 넘긴다(window.__KPTU_BOOT_PROFILE__ — 메모리만,
  // 같은 사람의 첫 읽기 한 번만 쓴다). 못 읽었거나(실패·시간 초과) 소속이 없으면 null을 넘기고, view-prefs.js는 전처럼 스스로 읽는다(전과 같은 실패 동작).
  // 칸이 아직 없는 서버(400)는 전처럼 custom_words만 다시 읽는다. 소속 없는 사람에게 더 묻지 않는 규칙은 그대로(아래 소속 확인 뒤에만 읽는다).
  let handProfile=()=>{};
  window.__KPTU_BOOT_PROFILE__={userId:bootUserId,row:new Promise(resolve=>{handProfile=resolve})};
  const profilePath=select=>'/rest/v1/app_profiles?user_id=eq.'+encodeURIComponent(bootUserId)+'&select='+select+'&limit=1';
  window.__KPTU_CUSTOM_WORDS__=bootUserId&&window.__KPTU_BOOT_MEMBERSHIP_PROMISE__?Promise.race([
    window.__KPTU_BOOT_MEMBERSHIP_PROMISE__.then(member=>member?.ok&&Array.isArray(member.rows)&&member.rows.length===1&&member.rows[0]?.role==='owner'
      ?Promise.all([
        window.KPTURuntime.api(profilePath('custom_words,view_prefs'),{timeoutMs:BOOT_WORDS_MS})
          .catch(error=>error?.status===400?window.KPTURuntime.api(profilePath('custom_words'),{timeoutMs:BOOT_WORDS_MS}):Promise.reject(error))
          .then(rows=>{const row=Array.isArray(rows)&&rows.length===1?rows[0]:null;handProfile(row);return row?.custom_words??null}).catch(()=>{handProfile(null);return null}),
        (window.__KPTU_BOOT_FEATURES__={userId:bootUserId,promise:window.KPTURuntime.api('/rest/v1/rpc/app_my_features',{timeoutMs:BOOT_WORDS_MS,singleFlight:false})
          .then(list=>Array.isArray(list)?list:null).catch(()=>null)}).promise
      ]).then(([custom_words,features])=>({custom_words,features}))
      :(handProfile(null),null)),
    new Promise(resolve=>setTimeout(()=>{handProfile(null);resolve(null)},BOOT_WORDS_MS+500))
  ]).catch(()=>{handProfile(null);return null}):(handProfile(null),Promise.resolve(null));
  await Promise.all([
    import('./app-router.js'),
    import('./accessibility-dialog.js'),
    import('./enter-save.js'),
    import('./auto-grow.js'),
    import('./press-feedback.js'),
    import('./native-back-guard.js'),
    import('./details-menu-back.js'),
    import('./session-resilience.js'),
    import('./capabilities.js'),
    import('./pwa.js')
  ]);
  document.body?.classList.remove('kptu-session-pending');
  const bootView=document.querySelector('#bootView');
  if(bootView){
    ['accessDeniedView','appView'].forEach(id=>document.querySelector('#'+id)?.classList.add('hidden'));
    // APP-다시열림: 새로고침·뒤로 돌아와 다시 여는 중이면 큰 안내 카드 대신 맨 위 가는 줄 하나만 보인다(문구는 화면 읽기용으로 남김).
    // 로그인 확인은 이미 끝났고, 앱 화면 내용은 이 단계에서도 아직 그리지 않는다(시작 순서 그대로). 오류가 나면 team.js가 카드로 되돌린다.
    try{const nav=performance.getEntriesByType?.('navigation')?.[0]?.type;if(nav==='reload'||nav==='back_forward')bootView.classList.add('boot-quiet')}catch{}
    bootView.inert=false;
    bootView.classList.remove('hidden');
    bootView.setAttribute('aria-hidden','false');
    startup?.mark('authenticatedShellVisible');
  }
  // 고친 이름이 있으면, 화면 모듈을 부르기 전(앱 바탕에 index.html 글자뿐일 때) 한 번 입힌다. 없으면(대부분) 아무것도 하지 않는다.
  // action-labels.js(+ 사업 보고 글자)도 word()를 써서, 고친 이름 약속(위)이 생긴 뒤인 이 묶음에서 부른다.
  await import('./custom-words-boot.js').catch(err=>console.warn('custom words shell',err?.name||'Error'));
  await Promise.all([
    import('./action-labels.js'),
    import('./topbar-actions.js'),
    import('./context-menu.js'),
    import('./select-menu.js'),
    import('./date-field.js'),
    import('./team.js'),
    // NAV-조직사업합침: [조직·사업] 큰 탭 줄(조직 관리·사업 관리·주간 보고 칸 맨 위)의 주인. 첫 화면을 열기 전에 붙여 탭 줄이 늦게 생기지 않게.
    import('./org-biz-tabs.js'),
    // NAV-파일·읽기합침: 폰 [파일]·[읽기] 칸 맨 위 하위 탭 줄의 주인. 같은 까닭으로 첫 화면 전에 붙인다.
    import('./menu-sub-tabs.js'),
    // RTB2: [읽기] 칸 아래 떠 있는 막대·제목 고르기 창의 주인. 같은 까닭(막대가 늦게 생기지 않게)으로 첫 화면 전에 붙인다.
    import('./read-bar.js')
  ]);
  // 시작 주소 → 첫 화면 이름(주소만 읽음, 부작용 없음). CSS 미리 받기와 아래 시작 순서가 같은 결과를 쓴다.
  const startRoute=viewLoader=>{
    const params=new URLSearchParams(location.search);
    const rawRequested=params.get('view')||(params.get('project')?'projects':'home');
    // MTG-프로젝트합치기 ①: 사업영역 관리는 화면이 아니라 사업 보고 위의 창이다. 옛 주소(?view=projects, ?project=)는 사업 보고를 열고 창을 띄운다.
    const areasAtStart=viewLoader.normalize(rawRequested)==='projects'||(viewLoader.normalize(rawRequested)==='meetings'&&params.get('areas')==='1');
    // NAV-조직사업합침: 옛 홈 [주간 정리] 주소(?mode=week)는 [조직·사업] › [주간 보고](weekly)로 연다 — 라우터 viewFromUrl과 같은 규칙.
    const oldWeekly=viewLoader.normalize(rawRequested)==='home'&&params.get('mode')==='week'&&!params.get('project');
    return {params,rawRequested,areasAtStart,requested:areasAtStart?'meetings':oldWeekly?'weekly':viewLoader.normalize(rawRequested)};
  };
  const teamState=await window.__KPTU_TEAM_READY__;
  delete window.__KPTU_AUTHENTICATED_BOOT_SESSION__;
  delete window.__KPTU_BOOT_MEMBERSHIP_PROMISE__;
  if(teamState!=='workspace')return;

  // SET-보기선택서버저장: 화면 선택(테마·메뉴 접힘 등)은 서버 프로필에서 한 번 읽는다. 업무공간 소유자로 확인된 뒤에만 읽고(비구성원은 데이터 요청 없음),
  // 앱 화면을 공개(kptu-shell-ready)하기 전에 기다려 테마를 한 번 적용한다. 실패·지연이면 기본값(올리브)으로 연다. 늦게 온 값으로 다시 덮지 않는다.
  // PERF-첫로딩 P3: 소유자 확인 뒤 화면을 그리기 전에 필요한 것(보기 설정·기다림 표시·화면 불러오기 도구·사업영역 창 그릇·Drive 사본 갱신)을 한 단계에서 함께 부른다.
  // 창 그릇의 정적 import 사슬(basket-note-tasks → update-requests·update-journal 등)은 Pages 빌드가 채운다(P4). 첫 화면 프로그램 사슬은 view-loader의 prepare가 받기 시작한다.
  // tests/loader-preload.test.mjs가 이 목록과 빌드 결과를 실제 사슬과 맞춰 본다.
  preload(/*static-chain*/['./area-window.js']);
  const [viewPrefs,wait]=await Promise.all([
    import('./view-prefs.js').then(async m=>{await m.viewPrefs.load();return m.viewPrefs}).catch(()=>null),
    import('./wait-state.js'),
    // 화면 불러오기 도구가 실행되는 즉시 첫 화면의 모양 파일(CSS, 자료 없음)을 받기 시작한다 — 아래 await viewLoader.prepare(requested)는 같은 받기를 기다린다.
    import('./view-loader.js').then(()=>{const v=window.KPTUViewLoader;void v.prepare(startRoute(v).requested)}),
    // MTG-프로젝트합치기 ①: 창 그릇의 popstate·kptu:view-changed가 화면 프로그램·첫 화면 이동보다 먼저 붙는다.
    import('./area-window.js'),
    // SPEEDNAV: 처음 여는 화면을 받는 동안 본문 자리를 덮는 회색 빈 줄(window.KPTUOpeningView — 아래 loadThen·라우터가 쓴다).
    import('./opening-view.mjs'),
    // ORG-사본자동갱신: 저장 뒤 Drive 읽기용 사본 자동 갱신(화면 표시 없음).
    import('./drive-summary.js').catch(err=>console.warn('drive summary refresh load failed',err?.name||'Error')),
    // S69-08: 잠금 설정 읽기를 보기 설정과 함께 시작한다(아래 앱 잠금 확인이 기다리는 시간을 줄임). 기다리지는 않는다.
    // SPEED117: 위에서 소속 확인 직후 시작한 잠금 설정 읽기를 그대로 쓴다(다 읽었으면 다시 읽지 않음, 못 읽었으면 다시 읽음).
    earlyLock.then(m=>m||import('./feature-lock.js')).then(m=>{void m.ready()})
  ]);
  const savedTheme=viewPrefs?.get('theme');
  if(savedTheme){document.documentElement.setAttribute('data-theme',savedTheme);window.dispatchEvent(new CustomEvent('kptu:theme-applied'))}
  // VIEW-탭거르기통일: 탭의 고른 칸·거르기 ▾ 바탕색(view_prefs.pick_tone)도 화면 공개 전에 한 번 붙인다. 기본(회색)은 속성 없음(색 값은 theme-tokens.css).
  const savedTone=viewPrefs?.get('pick_tone');
  if(savedTone&&savedTone!=='gray')document.documentElement.setAttribute('data-pick-tone',savedTone);

  const context=window.KPTURuntime.context?.read?.()||window.__KPTU_BOOT_CONTEXT__;
  if(context)window.KPTUCapabilities.setContext({user:context.user,membership:context.membership});
  const showFeatureError=(err,retry=null)=>{
    console.error('view feature load failed',err);
    // UI-기다림표시통일: 실패는 공용 부품(wait-state.js) — 빨간 작은 글자 '불러오지 못했습니다' + 작은 [다시](민트 상자 쓰지 않음).
    let box=document.querySelector('#deferredFeatureError');
    if(!box){box=document.createElement('div');box.id='deferredFeatureError';box.setAttribute('role','alert');document.querySelector('#appView .app-nav')?.after(box)}
    box.className='wait-fail-host';
    box.replaceChildren(wait.failEl({onRetry:retry?()=>{box.remove();retry()}:()=>location.reload(),reason:/^[A-Za-z]{1,40}$/.test(err?.name||'')?`화면 프로그램 받기 실패(${err.name})`:''}));
    box.firstElementChild?.removeAttribute('role');
  };

  const app=document.querySelector('#appView');
  const viewLoader=window.KPTUViewLoader;
  let {params,rawRequested,areasAtStart,requested}=startRoute(viewLoader);
  // SEC-기능PIN잠금 ②: 잠금 문지기를 첫 화면 이동보다 먼저 붙인다. 설정(서버)을 먼저 읽는다(못 읽으면 잠긴 채).
  // S69-08 앱 전체 잠금: 시작 순서는 세션 확인 → 로그인 → 앱 잠금 확인 → 화면. 앱 전체가 잠겼으면 첫 화면 프로그램·자료를 받기 전에
  // 잠금 화면만 열고(feature-lock.js startGate, 그리기는 lock-ui.js 하나) 풀릴 때까지 여기서 기다린다. 풀리면 아래 원래 순서대로 첫 화면을 연다.
  // 설정 읽기가 늦으면(4초) 기다리지 않고 연다 — 늦게 온 설정이 앱 전체 잠금이면 feature-lock.js가 그때 잠금 화면으로 옮긴다.
  const featureLock=await import('./feature-lock.js');
  await Promise.race([featureLock.ready(),new Promise(resolve=>setTimeout(resolve,4000))]);
  if(featureLock.appLocked()){
    let renew=false;
    if(requested==='lock'){
      // 잠금 화면 주소(?view=lock, PIN 잊음에서 다시 로그인하고 돌아온 &renew=1&for=…)로 시작했으면, 풀린 뒤 열 화면 주소로 바꿔 둔다(새 PIN 정하기는 메모리로).
      renew=params.get('renew')==='1';
      const back=viewLoader.normalize(params.get('for')||'home'),url=new URL(location.href);
      url.searchParams.delete('renew');url.searchParams.delete('for');url.searchParams.set('view',back==='lock'?'home':back);
      history.replaceState(history.state,'',url.pathname+url.search+url.hash);
      ({params,rawRequested,areasAtStart,requested}=startRoute(viewLoader));
    }
    app?.classList.add('kptu-shell-ready');
    startup?.mark('appLockGate',{view:requested});
    await featureLock.startGate(requested,{renew});
  }
  // 요청 5177: 글 하나의 주소(?view=basket&note=)가 노트의 것이면 첫 화면을 고르기 전에 노트 쪽 주소로 고친다 — 잊지 말기를 그렸다가 바꾸지 않는다.
  // 앱 잠금이 풀린 뒤에만 읽는다. 고쳤으면 노트 쪽의 첫 읽기(폴더·노트 목록)를 바로 보내 둔다.
  if(requested==='basket'&&/[?&]note=/.test(location.search)){
    const [address,views]=await Promise.all([import('./note-address.js'),import('./view-first-reads.mjs')]);
    if(await address.placeNoteAddress()){
      ({params,rawRequested,areasAtStart,requested}=startRoute(viewLoader));
      const workspaceId=window.KPTURuntime.context?.read?.()?.workspace?.id;
      for(const path of views.viewFirstReadPaths(location.search,workspaceId))window.KPTURuntime.prefetch?.(path);
    }
  }
  startup?.mark('routeResolved',{route:'authenticated',view:requested});

  const staticShellViews=new Set(['home','weekly','basket','calendar','tasks','diary','library','meetings','team']);
  await viewLoader.prepare(requested);
  window.KPTURouter?.noteAlias?.(rawRequested);
  // OPS-생활주간운영자만(요청 4882번): 운영자 기능 키가 필요한 처음 모양 화면(주간 보고)은 기능 목록 답을 본 뒤에만 먼저 연다 —
  // 키가 없는 작업공간에서 주간 보고 처음 모양이 잠깐 보였다가 홈으로 바뀌지 않게(답은 시작 때 이미 묻고 있어 기다림이 거의 없다).
  const shellFirst=staticShellViews.has(requested)&&await (viewLoader.allowed?.(requested)??true);
  if(shellFirst){
    app?.classList.add('kptu-shell-ready');
    window.KPTURouter?.go?.(requested,{scroll:false,source:'startup',updateUrl:false,allowUnloaded:true});
    startup?.mark('requestedShellVisible',{view:requested});
  }

  const controlView=control=>{
    const explicit=control?.dataset?.view||control?.dataset?.goto;
    if(explicit)return viewLoader.normalize(explicit);
    if(control?.id==='quickTaskBtn'||control?.id==='newTaskBtn')return 'tasks';
    if(control?.id==='newEventBtn')return 'calendar';
    if(control?.id==='newDocumentBtn')return 'library';
    if(control?.id==='newMeetingBtn')return 'meetings';
    if(control?.id==='newProjectBtn')return 'projects';
    return null;
  };
  document.addEventListener('click',event=>{
    const control=event.target.closest?.('#appView [data-view],#appView [data-goto],#quickTaskBtn,#newTaskBtn,#newEventBtn,#newDocumentBtn,#newMeetingBtn,#newProjectBtn');
    const view=controlView(control);
    if(!control||!view||viewLoader.isLoaded(view)||window.KPTURouter?.leaveToBrowser?.(event,control))return;
    event.preventDefault();event.stopImmediatePropagation();
    // 먼저 누른 화면의 프로그램이 늦게 도착해도, 그 사이 다른 메뉴를 눌렀으면 그 화면을 되가져가지 않는다.
    const turn=window.KPTURouter?.askGo?.();
    front(view);
    loadThen(view,()=>{
      if(control.dataset?.view||control.dataset?.goto){if(turn===undefined||window.KPTURouter?.stillLatest?.(turn))window.KPTURouter?.go?.(control.dataset.view||control.dataset.goto,{source:'delegated'})} // 부른 이름 그대로(옛 별칭은 라우터가 바꾼다 — 화면 불러오기용 이름 view로 부르면 별칭의 뜻(ALIAS_SUB 등)이 사라진다)
      else control.click();
    },()=>control.click());
  },true);
  // UI-기다림표시통일: 메뉴 화면 프로그램을 처음 받는 동안 글자 없이 위쪽 가는 줄 하나(0.4초 안에 끝나면 안 보임). 민트 상자 쓰지 않음.
  // 실패하면 공용 실패 줄(showFeatureError)과 [다시]. 위 위임 클릭과 openView(⋯ 메뉴처럼 #appView 밖에서 화면을 여는 곳)가 같은 길을 쓴다.
  function loadThen(view,then,retry){
    let status=document.querySelector('#deferredFeatureStatus');
    if(!status){const t=document.createElement('template');t.innerHTML=wait.barHtml();status=t.content.firstElementChild;status.id='deferredFeatureStatus';document.querySelector('#appView .app-nav')?.after(status)}
    document.querySelector('#deferredFeatureError')?.remove();
    const opened=window.KPTUOpeningView?.(); // SPEEDNAV: 받는 동안 본문 자리에 회색 빈 줄(opening-view.mjs)
    return viewLoader.load(view).then(()=>{status.remove();then()}).catch(err=>{status.remove();front(window.KPTURouter?.current);showFeatureError(err,retry)}).finally(()=>opened?.());
  }
  // SPEED-SWITCH: 메뉴를 누른 순간부터 그 화면의 읽기가 앞줄이다(runtime-client.js 읽기 차례표). 받다 실패하면 보이는 화면으로 되돌린다.
  function front(view){window.KPTURuntime.turns?.front(view)}
  // BIZ-버튼줄정리: 공용 메뉴 판(anchored-menu, body에 붙음)의 항목이 화면을 열 때 쓰는 길 — 위 [data-view] 위임 클릭과 같은 기다림·실패 표시.
  const openView=name=>{const view=viewLoader.normalize(name);const turn=window.KPTURouter?.askGo?.();const go=()=>{if(turn===undefined||window.KPTURouter?.stillLatest?.(turn))window.KPTURouter?.go?.(view,{source:'delegated'})};if(viewLoader.isLoaded(view)){go();return Promise.resolve()}front(view);return loadThen(view,go,()=>openView(view))};

  // withView: 화면이 아닌 묶음(사업영역 관리 창의 'projects')을 같은 기다림 줄·실패 줄 [다시]로 불러온 뒤 then을 부른다.
  const withView=(name,then)=>viewLoader.isLoaded(name)?Promise.resolve().then(then):loadThen(name,then,()=>withView(name,then));
  window.KPTUDeferredFeatures={load:()=>viewLoader.loadAll(),loadView:viewLoader.load,openView,withView};
  startup?.mark('requestedViewLoadStart',{view:requested});
  let result={ok:false,view:requested};
  try{
    result=await viewLoader.load(requested);
    // NEWS-운영자만(S63-03): 기능 키가 없어 막힌 화면(?view=news 등)으로 시작하면 홈을 열고 주소도 홈으로 바꾼다.
    const denied=result?.denied===true;
    // SEC-기능PIN잠금 ②: 잠긴 화면으로 시작하면 그 화면 프로그램은 받지 않고, 라우터가 잠금 화면으로 보낸다(일기는 위에서 이미 보냄).
    const lockedAtStart=result?.locked===true;
    const instead=result?.to||'home'; // 막힌 화면 대신 열 화면(view-loader.js insteadOf)
    if(denied)result=await viewLoader.load(instead);
    if(lockedAtStart){
      app?.classList.add('kptu-shell-ready');
      if(!shellFirst)window.KPTURouter?.go?.(requested,{scroll:false,source:'startup'});
    }else if(denied||!shellFirst){
      app?.classList.add('kptu-shell-ready');
      window.KPTURouter?.go?.(denied?instead:requested,{scroll:false,source:'startup',updateUrl:denied,replaceUrl:denied});
    }
    startup?.mark('requestedViewReady',{view:requested});
  }catch(err){
    showFeatureError(err);
    startup?.mark('requestedViewFailed',{view:requested});
  }
  // SEARCH-전체검색: 첫 화면을 그린 뒤 검색칸(PC 상단 줄)·메뉴 검색 입구를 붙인다. 기다리지 않는다.
  viewLoader.load('search').catch(err=>console.warn('search load failed',err?.name||'Error'));
  // LINK-서로연결(요청 4325): '연결' 줄(link-line.js)을 눌러 기록을 여는 길. 누를 때만 link-open.js를 받는다.
  window.KPTULinkOpen=(row,from)=>import('./link-open.js').then(m=>m.openLinkTarget(row,from));
  // V93-RM1(2026-12-09 사용자 결정 '녹음 기능 전체 삭제, 녹음은 앱 밖에서만'): 노트북·폰 앱 녹음기는 불러오지 않는다(파일째 지움).
  // REC-한회의로잇기 PR-4: 보고 ⋯ [다른 보고에 합치기]·맨 위 합치는 중/합쳤어요 줄·되돌리기의 주인(meeting-join.js). 기다리지 않는다.
  import('./meeting-join.js').catch(err=>console.warn('meeting join load failed',err?.name||'Error'));
  const {startVersionNotice}=await import('./version-notice.js');
  startVersionNotice(window.__KPTU_APP_SCRIPT_URL__);
  // UI-앱안알림 2단계: 맨 위 알림 줄의 연결 끊김·수집 멈춤(notice-lines.js). 기다리지 않는다.
  import('./notice-lines.js').then(m=>m.startNoticeLines()).catch(err=>console.warn('notice lines load failed',err?.name||'Error'));
  // UI-앱안알림 4단계: 뒤에서 끝난 일(회의 요약 등)도 같은 알림 줄에(notice-done.js, 폰 알림과 같은 서버 목록). 기다리지 않는다.
  import('./notice-done.js').then(m=>m.startDoneNotices()).catch(err=>console.warn('done notices load failed',err?.name||'Error'));
  // TGSEND2 PR4: 기다리는 텔레그램 '보낼 글 확인'(서버가 허용한 사람만)도 같은 알림 줄에(tg-confirm-notice.js). 기다리지 않는다.
  import('./tg-confirm-notice.js').then(m=>m.startTgConfirmNotice()).catch(err=>console.warn('tg confirm notice load failed',err?.name||'Error'));
  // 사업영역 관리 창으로 시작하면(옛 주소·새로고침) 창과 그 목록(·주소의 사업영역)까지 다 그린 뒤에 첫 화면을 드러낸다
  // (드러낸 뒤에 창이 늦게 덮거나 목록이 다시 그려져 줄이 밀리지 않게 — 시작 순서: 필요한 자료 → 한 번 드러내기).
  if(areasAtStart&&result?.ok){
    // 폰 뒤로가기 기록(창 → 상세)을 창이 뜨기 전에 붙인다(상세가 따로 주소 기록을 쌓지 않게).
    await import('./mobile-modal-history.js').catch(()=>{});
    try{await viewLoader.load('projects');await window.KPTUAreaWindow?.open({id:params.get('project')||null})}
    catch(err){console.warn('area window open failed',err?.name||'Error')}
  }
  window.__KPTU_MARK_APP_UI_READY__?.({usable:result?.ok===true});
  // PERF-첫로딩 ③(S61-32): 원장 사본 갱신·자동 기록·겹침 알림은 화면 없는 뒤 기능이라 첫 화면을 드러낸 뒤에 부른다(전에는 첫 화면 프로그램보다
  // 먼저 받기 시작해 느린 폰에서 첫 화면 파일과 같은 연결을 다퉜다). 하는 일·서로의 순서는 그대로다.
  // 원장 Drive 사본 자동 갱신(원장이 바뀌면 10분 묶어 한 번, 열 때 하루 넘었으면 한 번, LEDGER-자동기록). 기다리지 않는다.
  // LEDGER-자동기록 3단계: 저장 뒤 원장 자동 기록 호출(몇 분 묶어 한 번, 화면 표시 없음). 기다리지 않는다.
  import('./ledger-auto.js').catch(err=>console.warn('ledger auto load failed',err?.name||'Error'));
  // S70-76 LIB-드라이브늘같게: 앱 어디서든 자료실 폴더·자료 연결을 바꾸면 그 자리에서 서버에 '드라이브도 같게'(workspace-drive drive-mirror auto). 기다리지 않는다.
  import('./drive-follow.mjs').then(m=>m.mountDriveFollow()).catch(err=>console.warn('drive follow load failed',err?.name||'Error'));
  // PRIVACY-백업안내(S66-01): 가입 뒤 한 번만 '내 기록 백업' 안내 줄, 매주 자동 백업이 켜져 있으면 2분 뒤 7일 지났는지 보고 한 번. 기다리지 않는다.
  import('./record-backup.js').then(m=>m.startRecordBackup()).catch(err=>console.warn('record backup load failed',err?.name||'Error'));
  // MTG-기록겹침거르기 3단계: 프로젝트 기록·사업 보고 저장 직후 겹침 알림(저장 뒤 확인, 실패하면 아무것도 안 보임). 기다리지 않는다.
  import('./overlap-check.js').catch(err=>console.warn('overlap check load failed',err?.name||'Error'));
  import('./mobile-modal-history.js').catch(()=>{});
  // APP-폰앱새로 ②: 폰 앱(KPTUAndroid)의 [공유]로 받은 것을 정리함 확인 줄로 넣는다. 앱이 아니면 아무것도 하지 않는다. 첫 화면이 뜬 뒤 붙인다(시작 화면 이동과 겹치지 않게). 기다리지 않는다.
  import('./basket-share.js').catch(err=>console.warn('share intake load failed',err?.name||'Error'));
  // APP-폰앱새로 ③: 폰 앱이면 위젯 자동 로그인 다리(phone-widget-auth.js)를 붙인다. 로그인된 화면에서만 여기까지 온다. 앱이 아니면 아무것도 하지 않는다.
  if(/KPTUAndroid/i.test(navigator.userAgent||''))import('./phone-widget-auth.js').catch(err=>console.warn('widget auth load failed',err?.name||'Error'));
  // WIDGET-여러개 ①: 폰 앱 홈 위젯 [업데이트]·[할 일]·[노트] 칸이 여는 쓰기 창(?write= 또는 앱 다리 write:open). 앱이 아니면 아무것도 하지 않는다.
  if(/KPTUAndroid/i.test(navigator.userAgent||''))import('./phone-widget-write.js').catch(err=>console.warn('widget write load failed',err?.name||'Error'));
  // APP-당겨서새로고침: 폰 앱이면 맨 위에서 당겨 새로고침을 켜고 끄는 다리(pull:on/off)와 저장 안 한 글 확인을 붙인다. 앱이 아니면 아무것도 하지 않는다.
  if(/KPTUAndroid/i.test(navigator.userAgent||''))import('./phone-pull-refresh.js').catch(err=>console.warn('pull refresh load failed',err?.name||'Error'));
  // APP-다시열림: 폰 앱이면 알림·링크로 들어올 때 자리만 옮기는 길(KPTUAppNav)을 붙인다. 웹은 기록 주소로 열 때만.
  if(/KPTUAndroid/i.test(navigator.userAgent||'')||/[?&](rec|event|meeting)=/.test(location.search))import('./phone-reopen.js').catch(err=>console.warn('phone reopen load failed',err?.name||'Error'));
  // APP-폰알림 N4: 폰 앱이면 이 폰이 알림을 '받는 중'일 때 다시 등록해 바뀐 폰 주소·마지막 시각을 맞춘다(phone-push-settings.js). 앱이 아니면 아무것도 하지 않는다. 기다리지 않는다.
  if(/KPTUAndroid/i.test(navigator.userAgent||''))import('./phone-push-settings.js').then(m=>m.startDeviceSync(window)).catch(err=>console.warn('phone push sync load failed',err?.name||'Error'));
  // APP-뒤에서올리기 PR-2(S58-12): 폰 앱이면 앱에 한 번 묻는다(up:hello, app-upload.js) — 앱이 뒤에서 올리다 멈춘 묶음은 이 물음에 다시 걸린다(화면을 닫았다 열어도 이어 올림). 화면이 닫힌 사이 끝났거나 멈춘 묶음이 있으면 자료실 올리기 부품을 불러 그 끝을 알린다. 옛 앱은 답하지 않는다(아무 일 없음). 기다리지 않는다.
  if(/KPTUAndroid/i.test(navigator.userAgent||''))import('./app-upload.js').then(async m=>{const up=m.appUpload(window);await up.ready();if(up.known()&&up.jobs().length)await viewLoader.load('library')}).catch(err=>console.warn('app upload hello failed',err?.name||'Error'));
  const defer=window.requestIdleCallback?((fn,opts)=>window.requestIdleCallback(fn,opts)):((fn)=>setTimeout(fn,200));
  // OD-미리받기: 첫 화면이 다 뜬 뒤 한가할 때 원드라이브 연결 확인·이번 달 목록·작은 그림 몇 장을 뒤에서 받아 둔다(기다리지 않음, 화면 없음).
  // UI-기다림표시통일 ⑤: 첫 화면이 다 뜬 뒤 쉬는 틈에 메뉴 화면 프로그램을 미리 받아 둔다(받기만, 실행 안 함 — 처음 눌러도 '불러오는 중'이 거의 안 보이게).
  // 기기 저장 없음: 브라우저 기본 캐시만 쓴다.
  defer(()=>viewLoader.warm?.(),{timeout:8000});
  // SPEED-SWITCH(12/28 속도 요청): 그 뒤 쉬는 틈마다 자주 쓰는 메뉴 화면을 하나씩 미리 열어 둔다(읽기 차례표 read-turns.mjs를 붙인 뒤 open-ahead.mjs — 조용할 때만, 잠긴 화면·기능 없는 화면은 빼고, 켤 때 한 번).
  defer(()=>import('./open-ahead.mjs').then(m=>m.startAhead(window)).catch(err=>console.warn('open ahead load failed',err?.name||'Error')),{timeout:8000});
  defer(()=>import('./od-warm.js').catch(err=>console.warn('onedrive warm load failed',err?.name||'Error')),{timeout:5000});
  // PLANTFIND ①(요청 4187): 폰 앱이면 뒤에서 폰 사진의 '식물' 낱말을 같은 원드라이브 사진에도 잇는다(photo-twin-words.js, 20초 뒤 시작, 화면 없음). 앱이 아니면 불러오지 않는다.
  if(/KPTUAndroid/i.test(navigator.userAgent||''))defer(()=>import('./photo-twin-words.js').catch(err=>console.warn('photo twin words load failed',err?.name||'Error')),{timeout:8000});
})().catch(err=>{
  console.error(err);
  document.body?.classList.remove('kptu-session-pending');
  window.__KPTU_MARK_APP_UI_READY__?.();
  document.body.insertAdjacentHTML('beforeend','<pre style="padding:16px;color:var(--kptu-danger)">앱 초기화 오류: '+String(err.message||err)+'</pre>');
});
