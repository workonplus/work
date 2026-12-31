(()=>{
  if(window.__KPTU_MOBILE_MODAL_HISTORY__)return;
  window.__KPTU_MOBILE_MODAL_HISTORY__=true;
  const mq=window.matchMedia('(max-width:760px)');
  const watched=new WeakSet();
  const touched=new WeakSet();
  // S51-13 TODO-폴드목록상세: a .modal element placed in a page pane instead of shown as a window (the task editor docked in the
  // 할 일 '목록 | 상세' pane, data-kptu-history-off) is not a window here; its owner keeps its own Back step.
  // FOLD-넓은화면 2차(S59-19): 화면 칸에 붙은 창(role="region" — 조직 보고 상세·사업 보고 결과 칸, accessibility-dialog.js와 같은 기준)도 창이 아니다.
  // 펼친 폴드 폰 틀(600~760px)에서 칸에 붙은 상세가 뒤로가기 한 칸을 쌓으면 뒤로가기가 앞 화면이 아니라 칸을 닫으려 했다.
  const tracks=modal=>modal?.dataset.kptuHistoryOff!=='1'&&modal?.getAttribute('role')!=='region'&&(mq.matches||modal?.dataset.kptuHistoryAll==='1');
  const isVisible=el=>!!el&&!el.classList.contains('hidden')&&getComputedStyle(el).display!=='none';

  // 폴드 펼침(이슈 5553): 접은 채 창으로 연 상세를 펴면 화면 칸으로 옮겨 앉는다. 칸은 창이 아니므로 창일 때 쌓은 기록 한 칸도 거둔다 —
  // 남겨 두면 뒤로가기를 한 번 눌러도 아무 일이 없는 헛 칸이 된다. 다른 층이 그 위에 얹혀 있으면(맨 위 칸이 아니면) 건드리지 않는다.
  const inPane=modal=>modal.dataset.kptuHistoryOff==='1'||modal.getAttribute('role')==='region';
  function settle(modal){
    if(!inPane(modal)||modal.dataset.kptuHistoryOpen!=='1')return;
    modal.dataset.kptuHistoryOpen='0';touched.delete(modal);
    if(waiting.delete(modal)){delete modal.dataset.kptuHistoryClosing;return}
    if(history.state?.kptuOverlay===modal.id){askBack(modal.id);history.back()}
  }
  function sync(modal){
    if(!modal?.id)return;
    settle(modal);
    if(!tracks(modal))return;
    const open=isVisible(modal),tracked=modal.dataset.kptuHistoryOpen==='1';
    if(open&&!tracked){
      modal.dataset.kptuHistoryOpen='1';
      // 닫을 때 부른 뒤로가기가 아직 오지 않았는데 창이 (다시) 열렸다: 지금 칸을 쌓으면 그 뒤로가기가 새 칸 아래로 내려가 막 연 창을 닫는다.
      // 칸은 그 뒤로가기가 온 뒤에 쌓는다(아래 popstate 듣기의 pushWaiting). 그 전에 다시 닫히면 쌓지 않는다.
      if(asked||under(modal)){waiting.add(modal);delete modal.dataset.kptuHistoryIndex;return}
      pushEntry(modal);
      return;
    }
    if(!open)touched.delete(modal);
    if(!open&&tracked){
      modal.dataset.kptuHistoryOpen='0';
      if(waiting.delete(modal)){delete modal.dataset.kptuHistoryClosing;return} // 제 칸을 아직 쌓지 않았다: 떠날 칸이 없다
      if(modal.dataset.kptuHistoryClosing==='pop'){
        delete modal.dataset.kptuHistoryClosing;
        return;
      }
      if(history.state?.kptuOverlay===modal.id){askBack(modal.id);history.back()}
    }
  }
  // 폴드 펼침(이슈 5553): 칸에 있던 상세가 접힐 때 창으로 나오는데 그 위에 다른 창(교섭 건 등)이 이미 떠 있으면, 주인이 그 창 아래에 끼워 넣고
  // data-kptu-history-under를 적는다. 기록 칸은 위 창이 닫힌 뒤에 쌓는다 — 지금 쌓으면 뒤로가기 첫 번이 아래 창 몫이 되어 아무 일도 없다.
  function under(modal){
    if(modal.dataset.kptuHistoryUnder!=='1')return false;
    const all=[...document.querySelectorAll('.modal')];
    if(all.slice(all.indexOf(modal)+1).some(m=>m.dataset.kptuHistoryOpen==='1'&&tracks(m)&&isVisible(m)))return true;
    delete modal.dataset.kptuHistoryUnder;return false;
  }
  function pushEntry(modal){
    // NAV-원문열기나머지(S56-14): a window opened first on a screen reached from a line on another screen (KPTURouter.openFrom)
    // takes that screen's entry, so one Back closes it and returns to the line (the router writes kptuOverlay on it).
    if(!window.KPTURouter?.adoptSourceWindow?.(modal.id))history.pushState({...(history.state||{}),kptuOverlay:modal.id},'',location.href);
    // NAV-PC앞뒤통일: the entry position of this window. Entries added on top of it (a menu, a detail inside the window) do not
    // carry its name, so going back to one of them must not close it: only a step below its own entry does.
    const index=window.navigation?.currentEntry?.index;
    if(Number.isInteger(index))modal.dataset.kptuHistoryIndex=String(index);else delete modal.dataset.kptuHistoryIndex;
  }
  // 뒤로가기를 기다리느라 칸을 쌓지 못한 채 열려 있는 창들(위 sync). 부른 뒤로가기가 모두 온 뒤(또는 오지 않기로 한 뒤) 연 차례대로 쌓는다.
  const waiting=new Set();
  function pushWaiting(){
    if(asked||!waiting.size)return;
    const list=[...waiting];waiting.clear();
    for(const modal of list)if(modal.isConnected&&tracks(modal)&&isVisible(modal)&&modal.dataset.kptuHistoryOpen==='1'){if(under(modal))waiting.add(modal);else pushEntry(modal)}
  }
  // 닫힌 창의 뒤로가기가 아직 오지 않았는가: 이미 불렀거나(asked), 숨긴 직후라 위 sync가 곧 부를 때.
  // 그 사이의 화면 이동은 app-router.js가 이 값을 보고 주소 적기를 뒤로가기가 온 뒤로 미룬다(늦은 뒤로가기가 이동을 되돌리지 않게).
  // 왔는지는 창 이름(kptuOverlay)으로 보지 않는다: 아래 칸에도 같은 이름이 남을 수 있다(창을 연 채 새로고침, 창 위에 얹힌 작은 칸).
  // 부른 칸을 떠난 popstate를 센다. 앞서 부른 겹의 뒤로가기가 남아 있으면 그것부터 온다(backs).
  let asked=null,lastPop=null,lastLeft=null;
  const entryKey=()=>window.navigation?.currentEntry?.key||null;
  function askBack(id){asked={id,key:entryKey(),waits:1+(window.KPTURouter?.layer?.backs?.()||0)}}
  // 라우터의 popstate가 이 파일의 것보다 먼저 불릴 수 있어 라우터도 부른다(같은 사건은 한 번만 센다).
  // 돌려주는 값: 이 popstate가 닫힌 창이 부른 뒤로가기의 도착이면 그 창 이름, 아니면 null(라우터가 그 창의 남은 칸을 떠날 때 쓴다).
  function arrived(event){
    if(event===lastPop)return lastLeft;
    lastPop=event;lastLeft=null;
    if(!asked)return null;
    const key=entryKey();
    if(key&&key===asked.key)return null;
    asked.key=key;
    if(--asked.waits<=0){lastLeft=asked.id||null;asked=null}
    return lastLeft;
  }
  window.addEventListener('popstate',arrived);
  function leaving(){
    if(asked)return true;
    const id=history.state?.kptuOverlay,modal=id&&document.getElementById(id);
    return !!modal&&modal.dataset.kptuHistoryOpen==='1'&&modal.dataset.kptuHistoryClosing!=='pop'&&tracks(modal)&&!isVisible(modal);
  }
  // 끝내 오지 않았다(라우터의 안전판): 더 기다리지 않는다.
  function giveUp(){asked=null;pushWaiting()}

  // Consume the old overlay entry before showing its successor. A microtask runs
  // after every popstate listener has handled the traversal, without a timer.
  function closeThen(modal,openNext){
    const waitForBack=tracks(modal)&&modal?.dataset.kptuHistoryOpen==='1'&&history.state?.kptuOverlay===modal.id;
    if(waitForBack)window.addEventListener('popstate',()=>queueMicrotask(openNext),{once:true});
    modal?.classList.add('hidden');
    modal?.setAttribute('aria-hidden','true');
    window.KPTUA11y?.dialog.deactivate?.(modal,{restoreFocus:false});
    if(modal)sync(modal);
    if(!waitForBack)openNext();
  }
  // INPUT-묻지않고버림 공용(기능 점검 12/28): 고친 것이 있는 창은 닫기 전에 한 번 묻는다. ✕·Esc(돌려주는 request)와 뒤로가기(kptuBack)가 같은 물음 하나를 쓴다.
  //   dirty() = 저장하지 않은 수정이 있나 · close() = 그 창의 닫기 · ask() = 물음(예 = 닫기). 고친 것이 없으면 묻지 않고 닫는다. 아니오면 창과 쓴 글이 그대로다.
  function guard(modal,{dirty,close,ask}){
    let asking=false;
    const need=()=>{try{return !!dirty()}catch{return false}};
    async function request(){
      if(asking||!isVisible(modal))return false;
      if(need()){asking=true;let yes=false;try{yes=await ask()}finally{asking=false}if(!yes||!isVisible(modal))return false}
      close();return true;
    }
    // 뒤로가기: 묻는 동안 창의 칸은 다시 쌓인다(아래 closeLeft). 물음은 그 뒤에 연다(물음창의 칸이 창의 칸 위에 오게).
    modal.kptuDrop=close; // 떠나기 물음에 [나가기]로 이미 답했으면 또 묻지 않고 닫는다(아래 shut)
    modal.kptuBack=()=>{if(asking)return false;if(!need()){close();return true}queueMicrotask(()=>void request());return false};
    return request;
  }
  window.KPTUMobileModalHistory={closeThen,leaving,arrived,giveUp,guard};

  function watch(modal){
    if(!modal||watched.has(modal))return;
    watched.add(modal);
    new MutationObserver(()=>sync(modal)).observe(modal,{attributes:true,attributeFilter:['class','aria-hidden']});
    if(isVisible(modal))sync(modal);
  }

  // APP-낭비줄이기 ①: 처음 한 번만 문서 전체에서 창을 찾고, 그 뒤 변화는 새로 붙은 가지 안에서만 찾는다(바뀔 때마다 문서 전체를 훑지 않게).
  function attach(root=document){
    if(root.nodeType===1&&root.matches('.modal'))watch(root);
    root.querySelectorAll?.('.modal').forEach(watch);
  }
  attach();
  new MutationObserver(list=>{for(const change of list)for(const node of change.addedNodes)if(node.nodeType===1)attach(node)}).observe(document.body,{childList:true,subtree:true});

  window.addEventListener('popstate',event=>{
    // 화면 떠나기 물음창이 떠 있을 때의 뒤로가기는 물음창만 닫는다(요청 4979번, 라우터가 떠난 칸으로 되돌린다): 아래 창은 그대로.
    if(window.KPTURouter?.staying?.(event))return;
    arrived(event);
    // 칸을 아직 쌓지 못한 창(waiting)은 이 뒤로가기가 떠난 칸의 주인이 아니다: 닫지 않는다. 판정이 끝난 뒤 그 창의 칸을 쌓는다.
    const open=[...document.querySelectorAll('.modal')].filter(m=>m.dataset.kptuHistoryOpen==='1'&&!waiting.has(m)&&tracks(m)&&isVisible(m)).pop();
    try{closeLeft(open,event)}finally{pushWaiting()}
  });
  function closeLeft(open,event){
    if(!open||event.state?.kptuOverlay===open.id)return;
    const at=Number(open.dataset.kptuHistoryIndex),index=window.navigation?.currentEntry?.index;
    if(open.dataset.kptuHistoryIndex&&Number.isInteger(at)&&Number.isInteger(index)&&index>=at)return;
    open.dataset.kptuHistoryClosing='pop';
    // INPUT-묻지않고버림(앱 점검 02): 닫기 전에 물어볼 것이 있는 창은 주인이 modal.kptuBack을 둔다(닫았으면 true, 그대로 두면 false).
    // popstate는 창(window)에 바로 오는 사건이라 capture로 걸어도 등록한 차례대로 불린다 — 늦게 받는 화면 모듈이 자기 popstate로 먼저 막을 수 없어 여기서 묻는다.
    if(typeof open.kptuBack==='function'){
      if(open.kptuBack()===false){delete open.dataset.kptuHistoryClosing;history.pushState({...(event.state||{}),kptuOverlay:open.id},'',location.href)}
      return;
    }
    const button=open.querySelector(`[data-close="${open.id}"],[data-pm2-close="${open.id}"]`);
    if(button)button.click();
    else{
      open.classList.add('hidden');
      open.setAttribute('aria-hidden','true');
    }
  }
  // 화면이 바뀌면 PC에서 떠 있던 창도 닫는다(기록 칸이 없어 앞 화면의 창이 새 화면 위에 남았다). 옮기기 직전에 떠 있던 창만.
  // 쓴 것이 있는 창(touched)은 뒤로가기면 라우터의 떠나기 물음을 지난 뒤에만, 그 밖의 이동에서는 떠 있는 채 둔다.
  // [나가기]로 이미 답했으면 창 주인이 닫으면서 또 묻지 않게 modal.kptuDrop(버리고 닫기)이 있으면 그것으로 닫는다.
  // 화면을 받는 동안(느린 연결) 새로 연 창은 닫지 않는다: 라우터가 누른 때의 openNow()를 detail.windows로 넘긴다.
  let leavingOpen=[],leavingAsked=false;
  const openNow=()=>[...document.querySelectorAll('.modal')].filter(m=>m.id&&m.dataset.kptuHistoryOff!=='1'&&m.getAttribute('role')!=='region'&&!tracks(m)&&isVisible(m));
  window.KPTUMobileModalHistory.openNow=openNow;
  window.addEventListener('kptu:before-view-change',e=>{
    const d=e.detail||{};leavingOpen=[];leavingAsked=false;
    if(d.hold||!window.KPTURouter?.current||d.view===window.KPTURouter.current)return;
    const open=openNow().filter(m=>!d.windows||d.windows.includes(m));
    const asked=leavingAsked=d.source==='popstate'&&open.some(m=>touched.has(m))&&d.ask?.('쓰던 내용을 저장하지 않고 나갈까요?')===true;
    leavingOpen=open.filter(m=>asked||!touched.has(m));
  });
  window.addEventListener('kptu:view-changed',()=>{
    const list=leavingOpen.reverse();leavingOpen=[];
    for(const modal of list)if(isVisible(modal))shut(modal);
  });
  function shut(modal){
    const button=modal.querySelector(`[data-close="${modal.id}"],[data-pm2-close="${modal.id}"]`);
    if(leavingAsked&&typeof modal.kptuDrop==='function')modal.kptuDrop();
    else if(button)button.click();
    else if(typeof modal.kptuBack==='function')for(let n=0;n<4&&isVisible(modal)&&modal.kptuBack()===false&&!touched.has(modal);n++);
    else{modal.classList.add('hidden');modal.setAttribute('aria-hidden','true');window.KPTUA11y?.dialog.deactivate?.(modal,{restoreFocus:false})}
  }
  // S49-6 CAL-날칸누르기·바깥닫기 ③: 창 바깥(어둡게 가려진 자리)을 한 번 누르면 [×]를 누른 것과 같이 닫는다(공용, 폰·PC).
  // - 닫기는 창의 닫기 버튼(data-close·data-pm2-close)을 그대로 누른다: 뒤로가기 기록·창마다의 닫기 확인이 같은 길로 돈다.
  // - 창 안에서 글을 쓰거나 고른 적이 있으면(input·change) 바깥 누르기로는 닫지 않는다(쓰던 글 보호 — [×]의 '버릴까요' 확인 유지).
  // - 누름이 창 바깥에서 시작해 바깥에서 끝날 때만(창 안에서 끌다 놓은 손가락은 제외). 닫기만 하고 아래 화면은 눌리지 않는다.
  // - 따로 처리하는 창(화면 색·메뉴 편집·사업 보고 큰 창)과 data-no-outside-close 창은 건너뛴다.
  const OUTSIDE_SKIP=new Set(['themeModal','menuEditModal','areaWindow']);
  let downOn=null;
  const fieldEvent=e=>{const m=e.target.closest?.('.modal');if(m&&!e.target.closest('[data-close],[data-pm2-close]'))touched.add(m)};
  document.addEventListener('input',fieldEvent,true);
  document.addEventListener('change',fieldEvent,true);
  window.addEventListener('kptu:dialog-opened',e=>{const m=e.detail?.modal;if(m)touched.delete(m)});
  document.addEventListener('pointerdown',e=>{downOn=e.target?.classList?.contains('modal')?e.target:null},true);
  document.addEventListener('click',e=>{
    const modal=e.target,down=downOn;downOn=null;
    if(!modal?.classList?.contains('modal')||down!==modal||!modal.id||OUTSIDE_SKIP.has(modal.id)||'kptuNoOutsideClose' in modal.dataset)return;
    if(!isVisible(modal)||touched.has(modal))return;
    const button=modal.querySelector(`[data-close="${modal.id}"],[data-pm2-close="${modal.id}"]`);
    if(!button)return;
    e.preventDefault();e.stopPropagation();
    button.click();
  });
})();
