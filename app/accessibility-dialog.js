(()=>{
  if(window.KPTUA11y?.dialog)return;
  const state=new WeakMap();
  let active=null;
  const stack=[];
  // UI-PC스크롤묶음 ③(2026-11-10): <dialog> 창(showModal)이 떠 있는 동안 굴린 휠은 뒤 화면을 움직이지 않는다.
  // 바탕(::backdrop) 위 휠은 대상이 창 자신이다. 창 안에서는 그 방향으로 더 굴릴 수 있는 틀(창 안 목록 등)이 있을 때만 그대로 두고,
  // 없으면(창 끝에 닿음·굴릴 것 없음) 막는다 — 브라우저마다 창의 기본 overflow가 달라 CSS만으로는 뒤로 넘어가는 것을 다 막지 못한다.
  // 공용 .modal 창(PC 붙임 칸 role=region 제외)도 같은 규칙이다. CSS(base-ui.css .modal overflow:hidden·overscroll-behavior)만 두면, 창이 막 뜬 직후
  // 브라우저 화면 합성 쪽이 아직 옛 화면 기준으로 휠을 받아 뒤 화면이 굴러가는 경우가 있었다(CI에서 간헐, STAB-main화면시험흔들림).
  // 가로 휠(트랙패드 가로 밀기)·Ctrl+휠(확대)은 건드리지 않는다.
  const canScroll=(el,dy)=>{const s=getComputedStyle(el);if(!/(auto|scroll)/.test(s.overflowY)||el.scrollHeight<=el.clientHeight+1)return false;return dy>0?el.scrollTop+el.clientHeight<el.scrollHeight-1:el.scrollTop>0};
  document.addEventListener('wheel',event=>{
    if(event.ctrlKey||Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
    const box=event.target?.closest?.('dialog,.modal:not([role="region"])');
    if(!box||(box.matches('dialog')&&!box.matches(':modal')))return;
    for(let el=event.target;el&&el!==box.parentElement;el=el.parentElement){if(el instanceof Element&&canScroll(el,event.deltaY))return}
    event.preventDefault();
  },{capture:true,passive:false});
  const focusable='a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  const resolve=(modal,value)=>typeof value==='string'?modal.querySelector(value):value;
  const items=modal=>[...modal.querySelectorAll(focusable),...document.querySelectorAll('#noticeBar button')].filter(el=>!el.closest('.hidden')&&el.getClientRects().length);

  // UI-키보드하단바: the one phone keyboard detector for the whole app (popup footers, bottom tabs, docked inputs,
  // the full-screen editor). It sets body.kptu-mobile-keyboard (CSS hides the bottom tabs, --kptu-mobile-tab-height 0),
  // --kptu-keyboard-inset (how far the keyboard covers a page that does not resize), and data-keyboard-open on the
  // focused popup's .modal-action-footer. Phone width (760px or less) only.
  // A keyboard either shrinks the layout (interactive-widget=resizes-content: innerHeight drops below the height
  // seen before the field was focused) or only the visual viewport. Compensate for zoom so iOS input auto-zoom
  // still counts as a keyboard, while pinch zoom alone does not.
  const phone=window.matchMedia('(max-width:760px)');
  // A focused iframe (the HWP editor box) also counts: the field is inside it, and the viewport check below still decides.
  const editable=el=>!!el?.matches?.('input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="range"]):not([type="color"]),textarea,select,[contenteditable="true"],iframe');
  let inputFooter=null,keyboardOpen=false,layoutHeight=innerHeight,layoutWidth=innerWidth;
  // UI-자판가림: the field being typed in carries data-keyboard-field while the keyboard is open (one field at a time).
  // ui-standard.css hides every docked bar at the bottom (quick input, [+], switch row, sticky save row…) unless it holds
  // that field, so the docks never cover it. The mark stays through a tap's blur (like the keyboard state) and goes when
  // the keyboard closes. When the field gets focus, or the keyboard opens or grows, the field is scrolled into the part
  // of the screen above the keyboard with a little room under it; a later scroll by hand is left alone.
  let keyboardField=null,shownHeight=0,shownInner=0;
  // A field on a bar that is itself fixed (a quick input dock, a bottom sheet) already sits where it can be seen; only
  // fields in the page or in a popup's scrolling card are moved.
  const pinned=el=>/^(fixed|sticky)$/.test(getComputedStyle(el).position);
  const onFixedBar=el=>{for(let p=el.parentElement;p&&p!==document.body;p=p.parentElement){if(getComputedStyle(p).position==='fixed')return !p.matches('.modal')}return false};
  // The pinned bar (a popup's title line, a sticky list head) drawn at this point that does not hold the field.
  function barAt(field,x,y){
    const hit=document.elementFromPoint(x,y);
    for(let p=hit;p&&p!==document.body&&p!==document.documentElement;p=p.parentElement){if(pinned(p))return p.contains(field)?null:p.getBoundingClientRect()}
    return null;
  }
  function scrollport(field){
    for(let p=field.parentElement;p&&p!==document.body;p=p.parentElement){
      if(/^(auto|scroll|overlay)$/.test(getComputedStyle(p).overflowY)&&p.scrollHeight>p.clientHeight+1){const r=p.getBoundingClientRect();return {el:p,top:r.top,bottom:r.bottom}}
    }
    return {el:document.scrollingElement||document.documentElement,top:0,bottom:innerHeight};
  }
  function revealField(field){
    if(!field?.isConnected||field.matches('iframe')||onFixedBar(field))return;
    const viewport=window.visualViewport,r=field.getBoundingClientRect();
    if(!r.width&&!r.height)return;
    const port=scrollport(field),x=Math.min(Math.max(r.left+r.width/2,1),innerWidth-1);
    let top=Math.max(viewport?viewport.offsetTop:0,port.top),bottom=Math.min(viewport?viewport.offsetTop+viewport.height:innerHeight,port.bottom);
    const head=barAt(field,x,top+2),foot=barAt(field,x,bottom-2);
    if(head)top=Math.max(top,head.bottom);
    if(foot)bottom=Math.min(bottom,foot.top);
    // Room: a little above the field, one to two lines under it.
    top+=8;bottom-=40;
    const tall=r.height>bottom-top;
    // The scroll needed is worked out here and given to the field's own scroll box. scrollIntoView with scroll-margin was
    // left to the browser and some versions (CI Chromium 140) did not move at all for a few px (HOME-기한지남펼침 PR: 34px left under
    // the field instead of 40).
    if(!(tall?(r.top<bottom&&r.bottom>top):(r.top>=top&&r.bottom<=bottom))){
      const delta=tall||r.top<top?Math.floor(r.top-top):Math.ceil(r.bottom-bottom);
      if(delta)port.el.scrollBy(0,delta);
    }
    // A pinned bar that was not at the edge when measured (a popup title line not yet stuck) can still lie on the
    // field: look at the field's own top and bottom edge and move it clear (twice at most).
    for(let i=0;i<2;i++){
      const now=field.getBoundingClientRect(),over=barAt(field,x,now.top+1),under=tall?null:barAt(field,x,now.bottom-1);
      const delta=over?now.top-over.bottom-8:under?now.bottom-under.top+40:0;
      if(!delta)break;
      port.el.scrollBy(0,delta);
    }
    // Last resort when nested scrolling left the field outside the part above the keyboard: the middle of it.
    const end=field.getBoundingClientRect(),vTop=viewport?viewport.offsetTop:0,vBottom=viewport?vTop+viewport.height:innerHeight;
    if(end.bottom<=vTop||end.top>=vBottom||(!tall&&(end.top<vTop||end.bottom>vBottom)))field.scrollIntoView({block:'center',inline:'nearest'});
  }
  function syncKeyboard(){
    const viewport=window.visualViewport,focused=document.activeElement,editing=editable(focused);
    if((!editing&&!keyboardOpen)||!phone.matches||innerWidth!==layoutWidth){layoutHeight=innerHeight;layoutWidth=innerWidth}
    const scale=viewport?viewport.scale||1:1;
    const covered=viewport?Math.max(layoutHeight,innerHeight)-viewport.height*scale-viewport.offsetTop:0;
    // A tap on a button blurs the field during its mousedown, before the click: dropping the state there would
    // bring the tab bar back under the finger. Keep it until the viewport actually grows back.
    const keyboard=phone.matches&&(editing||keyboardOpen)&&(viewport?covered>120:editing);
    const opened=!!keyboard&&!keyboardOpen,changed=!!keyboard!==keyboardOpen;
    keyboardOpen=!!keyboard;
    const field=keyboardOpen?(editing?focused:keyboardField):null,moved=field!==keyboardField;
    if(moved){keyboardField?.removeAttribute('data-keyboard-field');field?.setAttribute('data-keyboard-field','')}
    keyboardField=field;
    document.body?.classList.toggle('kptu-mobile-keyboard',keyboardOpen);
    document.documentElement.classList.toggle('kptu-mobile-keyboard',keyboardOpen); // 앱 점검 05: html에도 같은 표시(html 쪽 규칙이 html:has(body…) 대신 본다)
    // Where the layout viewport already shrinks with the keyboard this stays 0.
    const inset=keyboardOpen&&viewport?Math.max(0,Math.round(innerHeight-viewport.height*scale-viewport.offsetTop)):0;
    document.documentElement.style.setProperty('--kptu-keyboard-inset',inset+'px');
    const modal=focused?.closest?.('.modal')||active;
    const footer=modal&&!modal.classList.contains('hidden')?modal.querySelector('.modal-action-footer'):null;
    if(inputFooter!==footer)inputFooter?.removeAttribute('data-keyboard-open');
    inputFooter=footer;
    footer?.toggleAttribute('data-keyboard-open',keyboardOpen&&editing&&modal.contains(focused));
    const height=viewport?viewport.height*scale:innerHeight;
    // The layout viewport can shrink a moment after the visual one (the browser reports them separately): the first reveal
    // then measured a layout that was still tall, so reveal again once the layout itself got shorter.
    if(keyboardOpen&&editing&&(opened||(moved&&field)||height<shownHeight-1||(shownInner&&innerHeight<shownInner-1)))revealField(field);
    shownHeight=keyboardOpen?height:0;shownInner=keyboardOpen?innerHeight:0;
    // HOME-자판내리면한줄: a screen that changes its own shape when the keyboard opens or closes listens to this one event
    // (detail.open) instead of watching the viewport itself.
    if(changed)document.dispatchEvent(new CustomEvent('kptu:keyboard',{detail:{open:keyboardOpen}}));
  }
  window.visualViewport?.addEventListener('resize',syncKeyboard);
  window.visualViewport?.addEventListener('scroll',syncKeyboard);
  window.addEventListener('resize',syncKeyboard);
  phone.addEventListener?.('change',syncKeyboard);
  // A screen's own focus handler can move its content after ours: check the newly focused field once more next frame.
  document.addEventListener('focusin',()=>{syncKeyboard();requestAnimationFrame(()=>{if(keyboardOpen&&keyboardField&&document.activeElement===keyboardField)revealField(keyboardField)})});
  document.addEventListener('focusout',()=>queueMicrotask(syncKeyboard));
  // UI-입력칸자동높이: a growing field (auto-grow.js) keeps its bottom — the line being typed — above the keyboard.
  document.addEventListener('kptu:autogrow',event=>{
    const field=event.target;
    if(!keyboardOpen||field!==keyboardField||document.activeElement!==field||onFixedBar(field))return;
    const viewport=window.visualViewport,r=field.getBoundingClientRect(),port=scrollport(field);
    const bottom=Math.min(viewport?viewport.offsetTop+viewport.height:innerHeight,port.bottom)-8;
    if(r.bottom>bottom)port.el.scrollBy(0,Math.ceil(r.bottom-bottom));
  });

  // companions (optional): a function returning controls outside the dialog that stay in its Tab cycle (the full-screen
  // editor on a wide screen keeps the app's menu beside it). The cycle is the dialog, then these, then the version notice.
  function activate(modal,{trigger=document.activeElement,initialFocus=null,onRequestClose=null,companions=null}={}){
    if(!modal)return;
    active?.querySelector('.modal-action-footer')?.removeAttribute('data-keyboard-open');
    state.set(modal,{trigger,onRequestClose,companions});
    stack.splice(0,stack.length,...stack.filter(m=>m!==modal),modal);
    active=modal;
    window.dispatchEvent(new CustomEvent('kptu:dialog-opened',{detail:{modal}}));
    const target=resolve(modal,initialFocus)||items(modal)[0]||modal;
    if(target===modal&&!modal.hasAttribute('tabindex'))modal.setAttribute('tabindex','-1');
    target.focus({preventScroll:true});
    syncKeyboard();
  }

  function deactivate(modal,{restoreFocus=true,fallbackFocus=null}={}){
    if(!modal)return;
    const saved=state.get(modal);
    modal.querySelector('.modal-action-footer')?.removeAttribute('data-keyboard-open');
    window.dispatchEvent(new CustomEvent('kptu:dialog-closed',{detail:{modal}}));
    state.delete(modal);
    stack.splice(0,stack.length,...stack.filter(m=>m!==modal&&state.has(m)));
    // UI-Esc로창닫기: a window opened over another (a picker over the schedule window) hands Esc and Tab back to the one
    // under it when it closes, so the next Esc closes that one too.
    if(active===modal)active=[...stack].reverse().find(m=>m.isConnected&&!m.classList.contains('hidden'))||null;
    if(!restoreFocus)return;
    const target=saved?.trigger?.isConnected?saved.trigger:(typeof fallbackFocus==='string'?document.querySelector(fallbackFocus):fallbackFocus);
    target?.focus?.({preventScroll:true});
  }

  const shown=m=>m.isConnected&&!m.classList.contains('hidden');
  document.addEventListener('keydown',e=>{
    if(active&&!shown(active))active=[...stack].reverse().find(shown)||active;
    if(!active||active.classList.contains('hidden'))return;
    if(e.key==='Escape'){
      // UI-Esc로창닫기: Esc = the window's own close (its ✕), with two exceptions that leave the window open:
      // ③ Korean (IME) composition in progress — that Esc only ends the composition;
      // ② a small ⋯ menu inside the window is open (the shared menu layer, details-menu-back.js): Esc closes that menu only.
      // (Small things that own their Esc — a list, a picker, a field's cancel — stop it before it reaches here, as before.
      // preventDefault alone does not count: the editor's text box marks every Esc that way, and Esc must still close its window.)
      if(e.isComposing||e.keyCode===229)return;
      if(window.KPTUMenuLayer?.dismissIn?.(active)){e.preventDefault();return}
      const fn=state.get(active)?.onRequestClose;
      if(fn){e.preventDefault();fn()}
      return;
    }
    if(e.key!=='Tab')return;
    const list=items(active);
    if(!list.length){e.preventDefault();active.focus();return}
    const extra=[...state.get(active)?.companions?.()||[]].filter(el=>!el.closest('.hidden')&&el.getClientRects().length);
    if(extra.length){
      const own=list.filter(el=>active.contains(el)),notice=list.filter(el=>el.closest('#noticeBar')&&!active.contains(el));
      const rings=[own,extra,notice].filter(ring=>ring.length),at=document.activeElement,i=rings.findIndex(ring=>ring.includes(at));
      if(i>=0){
        const ring=rings[i];
        if(!e.shiftKey&&at===ring.at(-1)){e.preventDefault();rings[(i+1)%rings.length][0].focus()}
        else if(e.shiftKey&&at===ring[0]){e.preventDefault();rings[(i+rings.length-1)%rings.length].at(-1).focus()}
        return;
      }
    }
    const first=list[0],last=list[list.length-1];
    const noticeFirst=list.find(el=>el.closest('#noticeBar'));
    const modalLast=list.filter(el=>active.contains(el)).at(-1);
    if(noticeFirst&&modalLast){
      if(!e.shiftKey&&document.activeElement===modalLast){e.preventDefault();noticeFirst.focus();return}
      if(e.shiftKey&&document.activeElement===noticeFirst){e.preventDefault();modalLast.focus();return}
    }
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
  });

  window.KPTUA11y={...(window.KPTUA11y||{}),dialog:{activate,deactivate},keyboard:{sync:syncKeyboard,isOpen:()=>keyboardOpen}};
})();
