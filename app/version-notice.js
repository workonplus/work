import {newSince,noticeText} from './release-notes-model.mjs';
import {readReleaseNotes,RELEASE_NOTES_FEATURE} from './release-notes-read.js';
import {myFeaturesOrNull,featuresAsking} from './my-features.js';
import {putNotice,removeNotice} from './notice-bar.js';
import {askConfirm} from './small-notice.js';
// S69-34: 계정 메뉴 '앱 정보'(app-info.js)가 같은 판 정보·같은 확인·같은 다시 읽기를 쓴다(따로 만들지 않음). 확인은 누를 때만(60초 간격 없음).
// UPDKEEP: 이만큼 이상 화면을 떠났다 돌아왔을 때만 저절로 새 판으로 바꾼다(30분, 사용자 결정 2026-12-15). 값은 여기 한 곳.
export const AWAY_SWAP_MS=30*60*1000;
export const appVersionNow={current:null,check:async()=>null,reload:async()=>false};
// Open tabs compare the deployed entry point with the app script they actually loaded.
// Any deployed ?v= other than the running one is new (the Pages build makes it a content hash;
// a rollback is a new deployment too). A dismissed value is not offered again in this tab.
export function startVersionNotice(scriptUrl){
  const script=new URL(scriptUrl),entry=new URL('./index.html',script);
  const version=raw=>/^[A-Za-z0-9._-]{1,64}$/.test(raw||'')?raw:null;
  const current=version(script.searchParams.get('v'));
  if(current===null)return;
  appVersionNow.current=current;
  // UI-업데이트안내 → UPDATE-운영자전용기록업데이트소식(사용자 11/15 13:37): 새 판 안내 줄은 운영자에게만 띄운다(이용자에게는 창·줄 없음,
  // 새 판은 다음에 열 때 조용히 반영). 운영자 판정은 서버 허용 표(app_my_features)이고, 바뀐 것 세기는 서버 기록(app_release_notes_read, 운영자만)에서 한다.
  // 이 화면이 열릴 때 마지막 기록 버전명(known)을 한 번 기억하고(메모리만), 새 판이 뜨면 서버 기록에서 known 뒤로 생긴 것만 센다. 못 읽으면 지금 문구 그대로.
  // S70-52 APP-새판알림안뜸: 운영자인지 한 번만 묻고 그 답을 탭이 살아 있는 내내 썼다. 열 때 그 한 번이 실패하면(잠깐 끊김·서버 오류·시간 초과 —
  // my-features.js는 실패를 기억하지 않고 다음 물음에 다시 묻는다) 그 탭·폰 앱은 며칠을 켜 두어도 새 판 안내가 뜨지 않았다.
  // 그래서 '운영자다'를 아직 모르면 새 판을 볼 때마다 서버에 다시 묻는다(새 판이 보일 때만, 한 번에 하나). 판정은 여전히 서버 허용 표다.
  // UPD2(2026-12-09 사용자 결정): 저절로 바꾸기는 모든 로그인 이용자에게 켠다. 줄(안내·[최신화])은 지금처럼 운영자에게만.
  // 서버 허용 표는 '모른다'(못 읽음)일 때만 다시 묻고, '운영자 아님'으로 한 번 답을 받으면 이 탭에서는 더 묻지 않는다(notOperator).
  // 묻는 것도 my-features.js의 기억(시작 때 메뉴가 이미 받은 답)을 그대로 쓰므로 이용자에게 새 서버 호출이 늘지 않는다.
  let operator=false,notOperator=false,waiting=null,asking=null,again=false;
  const readNotes=()=>readReleaseNotes({fresh:true});
  let known=null,described=null;
  const readKnown=()=>void readNotes().then(list=>{if(list&&known===null&&waiting===null)known=list.current});
  function askOperator(){
    if(operator||notOperator)return;
    // 앞 물음이 아직 안 끝났는데 새 판을 또 보면 적어 두었다가, 앞 물음이 실패로 끝나는 대로 한 번 더 묻는다(요청 4205번).
    // 전에는 이 부름을 버려서, 느린 실패 하나가 안내를 다음 확인(10분 뒤)까지 막았다. 새 판 확인은 60초에 한 번이라 되풀이해 묻지 않는다.
    if(asking){again=true;return}
    again=false;
    // 다른 부품이 먼저 보낸 물음에 얹혔으면, 그 실패는 새 판을 보기 전 서버 사정일 수 있다 — 새 판을 알고 있으면 스스로 한 번 더 묻는다.
    const joined=featuresAsking();
    asking=myFeaturesOrNull().catch(()=>null).then(list=>{
      asking=null;if(stopped)return;if(!list){if(again||(joined&&waiting))askOperator();return}
      if(!list.includes(RELEASE_NOTES_FEATURE)){notOperator=true;waiting=null;return}
      operator=true;
      if(waiting)show(waiting);else if(started)readKnown();
    });
  }
  let started=false;
  setTimeout(()=>{started=true;if(operator)readKnown()},3000);
  async function describe(deployed){
    if(described===deployed)return;described=deployed;
    const list=await readNotes(),text=noticeText(newSince(list,known));
    const status=box?.querySelector('[role="status"]');
    if(status&&latest===deployed&&status.textContent!==text)status.textContent=text;
  }
  const dismissed=new Set(),drafts=new Map();
  let flight=null,lastCheck=-Infinity,latest=current,box=null,stopped=false;
  const visible=()=>document.visibilityState==='visible';
  const fields='input:not([type="hidden"]),textarea,select,[contenteditable="true"],[role="radiogroup"]';
  const value=el=>el.matches('[role="radiogroup"]')?String([...el.querySelectorAll('[role="radio"]')].findIndex(b=>b.getAttribute('aria-checked')==='true')):el.type==='checkbox'||el.type==='radio'?String(el.checked):el.isContentEditable?el.innerHTML:el.value;
  const modalOf=el=>el.closest('.modal,[role="dialog"],dialog');
  // UPD2: 저절로 바꾸기(quiet)는 창 밖 화면 안 글칸(업무일지 줄·주간 보고 칸·조직/사업 기록 창·노트 보드 등, 각 화면이
  // kptu:before-reload로 알리지 않는 곳)도 본다. 바로 반영되는 고르기 칸(체크·라디오·선택)과 찾기 칸은 빼고, 글을 쓰는 칸만.
  // 저장한 뒤에도 값이 처음과 다르게 남는 칸은 '쓰던 것'으로 보여 저절로 바꾸지 않을 수 있다 — 잃는 쪽보다 안 바꾸는 쪽으로 기운다.
  const viewText=el=>el.matches('textarea,[contenteditable="true"],input:not([type]),input[type="text"],input[type="url"],input[type="email"],input[type="number"],input[type="tel"],input[type="date"],input[type="time"]')&&!el.matches('[role="searchbox"],[role="combobox"],[data-search],[aria-label*="찾기"],[placeholder*="찾기"],[placeholder*="검색"]');
  const editable=el=>el?.matches?.(fields)&&(modalOf(el)||viewText(el));
  function opened(event){
    const modal=event.detail?.modal;
    if(!modal)return;
    closed(event);
  }
  function closed(event){
    const modal=event.detail?.modal;
    for(const el of drafts.keys())if(modal?.contains(el))drafts.delete(el);
  }
  function remember(event){
    // Explicitly closed/cancelled editors discard their baseline; folded details keep it.
    for(const el of drafts.keys())if(!el.isConnected||(modalOf(el)&&el.closest('.hidden')))drafts.delete(el);
    const el=event.target.closest?.('[role="radiogroup"]')||event.target;
    if(!editable(el))return;
    const before=['focusin','pointerdown','keydown','click'].includes(event.type);
    let state=drafts.get(el);
    if(!state)state={initial:before?value(el):el.type==='checkbox'||el.type==='radio'?String(el.defaultChecked):el.defaultValue??value(el),touched:false};
    const group=el.matches('[role="radiogroup"]');
    if(!state.touched&&['focusin','pointerdown','keydown'].includes(event.type))state.initial=value(el);
    if(['input','change'].includes(event.type)||(group&&(event.type==='click'||(event.type==='keydown'&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)))))state.touched=true;
    drafts.set(el,state);
  }
  // quiet: 저절로 바꾸기 전 확인(UPD1). 듣는 쪽은 묻지 않고, 저장 안 한 것이 있으면 막기만 한다(preventDefault 또는 otherDraft).
  function allowReload(quiet=false){
    const changed=[];let viewDraft=false;
    for(const [el,state] of drafts){
      if(!el.isConnected){drafts.delete(el);continue}
      if(!state.touched||value(el)===state.initial)continue;
      const modal=modalOf(el);
      if(!modal){viewDraft=true;continue}
      if(!el.closest('.hidden')&&modal.getAttribute('aria-hidden')!=='true'&&(modal.tagName!=='DIALOG'||modal.open))changed.push(el);
    }
    // Project detail owns its existing confirmDiscard flow; cancellation prevents reload.
    const projectDraft=changed.some(el=>el.closest('#ps3Body'));
    // 창 밖 글칸은 저절로 바꾸기(quiet)에서만 센다. [최신화]를 사람이 누를 때는 지금처럼 각 화면의 알림과 창 안 칸만 본다(괜한 확인창을 늘리지 않음).
    const detail={projectDraft,otherDraft:changed.some(el=>!el.closest('#ps3Body'))||(quiet&&viewDraft),quiet};
    if(!window.dispatchEvent(new CustomEvent('kptu:before-reload',{cancelable:true,detail})))return false;
    return detail.otherDraft?'ask':true;
  }
  // S48-28: 쓰던 내용이 있으면 공용 작은 확인창으로 묻는다(브라우저 기본 확인창 대신, 화면을 멈추지 않음). 예 = true.
  const askDiscard=async anchor=>{
    const yes=await askConfirm(anchor,{text:'저장하지 않은 내용이 있습니다. 저장하지 않고 최신화할까요?',ok:'저장 안 함',danger:true});
    // INPUT-쓰던글임시저장: 버리기로 한 글을 새 화면에서 또 묻지 않는다(input-draft.js). 화면이 바로 새로 열리면 지우기가 떠나지 못할 수 있어, 닿을 때까지(길어도 1.5초) 기다린다.
    if(yes){const waits=[];window.dispatchEvent(new CustomEvent('kptu:drafts-discard',{detail:{waits}}));if(waits.length)await Promise.race([Promise.allSettled(waits),new Promise(done=>setTimeout(done,1500))])}
    return yes;
  };
  async function reloadAllowed(anchor){const ok=allowReload();return ok==='ask'?askDiscard(anchor):ok}
  // APP-당겨서새로고침: 폰 앱 '당겨서 새로고침'도 같은 확인을 쓴다(phone-pull-refresh.js). 확인 길을 하나로 둔다.
  // 그쪽은 답을 바로(동기로) 받아야 하므로, 물어야 하면 일단 막고(false) 작은 확인창에서 [버리기]를 고르면 같은 표시로 새로고침한다.
  window.KPTUReloadGuard={allow(){
    const ok=allowReload();if(ok!=='ask')return ok;
    void askDiscard(null).then(yes=>{if(!yes)return;try{window.KPTUAppShell?.postMessage?.('reopen:mark:pull')}catch{}location.reload()});
    return false;
  },
  // SHARE-저장하나: 폰 공유가 화면을 옮겨도 되나(share-land.js) — 저절로 새 판으로 바꾸기와 같은 판정, 묻지 않음. 찾기 칸 글자는 쓰던 글이 아니다.
  clean(){const el=document.activeElement;return !(typing()&&(modalOf(el)||viewText(el)))&&allowReload(true)===true}};
  // UPD1(요청 이슈 3724, docs/design/update-auto-swap.md 추천안 A): 새 판을 알고 있고 쓰던 내용이 하나도 없으면, 떠났다가 돌아왔을 때
  // 저절로 새 판으로 바꾼다(UPDKEEP부터: 오래 — AWAY_SWAP_MS 이상 — 떠났을 때만, 떠나는 순간에는 바꾸지 않음. 아래 UPDKEEP). 보고 있는 동안에는 바꾸지 않는다(읽던 화면이 갑자기 깜박이지 않게 — 그동안은 위 한 줄만).
  // 쓰던 내용이 있으면 바꾸지 않고 줄을 그대로 두며, 저장(또는 비우기)한 뒤 다음에 떠나거나 돌아올 때 바꾼다. 묻는 창은 띄우지 않는다(quiet).
  // UPD2(2026-12-09 사용자 결정 A안 확정): 운영자뿐 아니라 모든 로그인 이용자에게 한다. 이용자에게는 줄 없이 조용히 바꾸기만 한다
  // (2026-11-15 결정 '이용자는 줄 없음' 유지 — 줄을 새로 보일지는 이번 결정에 없다).
  // UPDKEEP(2026-12-15 08:20 사용자 결정 '오래 떠났을 때만 바꾸기'): 잠깐(AWAY_SWAP_MS 안) 다른 앱에 다녀오면 보던 화면 그대로 둔다.
  // 떠날 때(hidden)는 바꾸지 않고 숨은 시각만 이 화면 메모리에 기억한다(저장하지 않는 일시 값). 돌아왔을 때 그만큼 이상 숨어 있었으면
  // 위와 같이 조용히 바꾸고(쓰던 내용이 있으면 안 바꿈), 그보다 짧으면 바꾸지 않는다. 앱을 새로 열면 늘 가장 새 판이다. 웹·폰 앱 같은 규칙.
  let wasHidden=false,returning=false,hiddenAt=0;
  const typing=()=>{
    const el=document.activeElement;
    if(!el||el===document.body||!el.matches?.(fields)||el.matches('[type="checkbox"],[type="radio"],[role="radiogroup"]'))return false;
    return el.isContentEditable||String(el.value||'').length>0;
  };
  function swapQuietly(){
    if(stopped||latest===current||typing()||allowReload(true)!==true)return false;
    try{window.KPTUAppShell?.postMessage?.('reopen:mark:version')}catch{}
    location.reload();return true;
  }
  function onVisibility(){
    if(document.visibilityState==='hidden'){if(!wasHidden)hiddenAt=Date.now();wasHidden=true;return}
    if(!wasHidden)return void check();
    wasHidden=false;
    if(Date.now()-hiddenAt<AWAY_SWAP_MS)return void check(); // 잠깐 다녀옴: 확인만(운영자는 줄), 바꾸지 않음
    if(swapQuietly())return;
    returning=true;
    const flight=check();
    if(flight)flight.finally(()=>{returning=false});else returning=false;
  }
  // UI-앱안알림 1단계: 자리·높이(body 여백, 폰 머리줄·PC 메뉴 보정)는 공용 알림 줄(notice-bar.js)이 맡는다. 업데이트 안내는 그 손님 하나(4절 순서 4).
  function remove(){
    if(box)removeNotice('version');
    box=null;
  }
  function show(deployed){
    if(deployed===current||stopped)return;
    latest=deployed; // 저절로 바꾸기는 모두에게(줄을 ✕로 닫은 판도 떠날 때 바꾼다)
    if(returning&&swapQuietly())return;
    if(dismissed.has(deployed)||notOperator)return;
    if(!operator){waiting=deployed;askOperator();return}
    if(box){void describe(deployed);return}
    // HOME-모바일정리①: 화면 맨 위 얇은 한 줄(아이콘 + 안내 + 글자 버튼 [새로고침] + ✕). PC·폰 같은 모양.
    box=document.createElement('aside');box.id='versionNotice';box.className='kptu-notice-line';box.setAttribute('aria-label','새 버전 안내');
    box.innerHTML='<svg class="kptu-notice-line-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M16 10a6 6 0 1 1-1.8-4.3M16 3.5v3.2h-3.2"/></svg><span role="status">새 버전이 있어요</span><button type="button" class="kptu-notice-line-action" data-version-reload>최신화</button><button type="button" class="kptu-notice-line-close" data-version-dismiss aria-label="닫기">✕</button>';
    box.querySelector('[data-version-dismiss]').onclick=()=>{dismissed.add(latest);remove()};
    box.querySelector('[data-version-reload]').onclick=async e=>{if(!await reloadAllowed(e.currentTarget))return;try{window.KPTUAppShell?.postMessage?.('reopen:mark:version')}catch{}location.reload()};
    putNotice('version',{priority:40,element:box});
    void describe(deployed);
  }
  function deployedVersion(html){
    const doc=new DOMParser().parseFromString(html,'text/html'),matches=[];
    for(const tag of doc.querySelectorAll('script[src]')){
      try{
        const url=new URL(tag.getAttribute('src'),entry);
        if(url.origin===script.origin&&url.pathname===script.pathname)matches.push(version(url.searchParams.get('v')));
      }catch{}
    }
    return matches.length===1?matches[0]:null;
  }
  // 지금 배포된 판(index.html이 부르는 app.js의 ?v=). 못 읽으면 null(던지지 않음).
  appVersionNow.check=async()=>{try{const res=await fetch(entry.href,{cache:'no-store'});return res.ok?deployedVersion(await res.text()):null}catch{return null}};
  appVersionNow.reload=async anchor=>{if(!await reloadAllowed(anchor))return false;try{window.KPTUAppShell?.postMessage?.('reopen:mark:version')}catch{}location.reload();return true};
  function check(){
    if(stopped||!visible()||navigator.onLine===false)return;
    if(flight)return flight;
    // UPD2: 운영자가 아닌 이용자(줄 없음)는 새 판을 한 번 알면 더 받지 않는다 — 떠나거나 돌아올 때 그 자리에서 바뀌고, 바뀐 화면은 그때 가장 새 판을 연다.
    if(notOperator&&latest!==current)return;
    if(Date.now()-lastCheck<60*1000)return; // APP-낭비줄이기 ①: 창에 돌아올 때마다 index.html(36KB)을 다시 받지 않게 최소 간격 60초(10분 타이머는 그대로)
    lastCheck=Date.now();
    flight=(async()=>{
      try{
        const res=await fetch(entry.href,{cache:'no-store'});
        if(!res.ok)return;
        const deployed=deployedVersion(await res.text());
        if(deployed!==null)show(deployed);
      }catch{} // Offline and malformed deployments must not interrupt the app.
    })().finally(()=>{flight=null});
    return flight;
  }
  askOperator();
  const timer=setInterval(check,10*60*1000);
  document.addEventListener('visibilitychange',onVisibility);
  window.addEventListener('focus',check);
  const events=['focusin','pointerdown','keydown','click','input','change'];
  for(const type of events)document.addEventListener(type,remember,true);
  window.addEventListener('kptu:dialog-opened',opened);window.addEventListener('kptu:dialog-closed',closed);
  for(const modal of document.querySelectorAll('.modal:not(.hidden)'))opened({detail:{modal}});
  const owner=window.KPTURuntime.session.read()?.user?.id;
  function sessionChanged(event){
    if(owner&&event.detail?.session?.user?.id===owner)return;
    stopped=true;clearInterval(timer);remove();drafts.clear();
    document.removeEventListener('visibilitychange',onVisibility);window.removeEventListener('focus',check);
    for(const type of events)document.removeEventListener(type,remember,true);
    window.removeEventListener('kptu:dialog-opened',opened);window.removeEventListener('kptu:dialog-closed',closed);
    window.removeEventListener('kptu:session-changed',sessionChanged);
  }
  window.addEventListener('kptu:session-changed',sessionChanged);
}
