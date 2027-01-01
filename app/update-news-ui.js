// UPDATE-운영자전용기록업데이트소식 PR3(시안 PR 2638 ③⑤ + 사용자 11/15 13:37): 이용자용 '업데이트 소식' 화면(?view=whatsnew). #whatsnewView의 유일한 그리기 주인.
// 입구는 계정 메뉴(PC 오른쪽 위·폰 [메뉴]의 계정 칸) '업데이트' 한 줄뿐이다(MENU-폰막대②: 설정 화면에서 옮기고 이름을 네 글자로). 새 소식 알림·점·숫자·창은 어디에도 없다 — 눌러 들어와야만 보인다.
// 읽는 것은 서버 app_update_news_page(로그인 이용자, 운영자가 정한 시작 날짜 이후·거두지 않은 것) 하나이고, 화면을 열면 app_update_news_seen으로
// 읽음만 남긴다(운영자 '읽음 n/m'). 기기 저장 없음. 글자는 textContent로만 넣는다.
// 2026-12-30 사용자 요청(지난 것까지·찾기·분류): 40개씩 아래로 내리면 이어 받는다(보낸 때 + 번호 뒤부터 — 빠지거나 겹치지 않음). 찾기는 맨 위 칸(screen-find.js),
// 분류는 칩 한 줄(filter-chips.js line). 찾기·분류는 서버가 모든 소식에서 거른다. 찾는 글·분류·받은 줄은 이 탭 메모리라 뒤로 오면 보던 그대로이고,
// 메뉴로 다시 들어오면 새로 읽는다.
import {shortDay,newsMatches} from './update-news-model.mjs';
import {AREAS,areaOf} from './update-news-areas.mjs';
import {renderFilterChips} from './filter-chips.js';
import {registerScreenFind,refreshScreenFind,findFor} from './screen-find.js';
import {waitHtml,failHtml,emptyHtml} from './wait-state.js';
import {FACE, word} from './brand/brand.mjs';
import {NAME} from './brand/faces.mjs';

const el=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!=null)node.textContent=text;return node};
const rt=()=>window.KPTURuntime;

// 이슈 5561: 운영자 앱의 이름·주소를 알리던 소식은 WORK ON+ 주소에서 보이지 않는다.
const forHere=item=>!FACE.workon||![item.title,...(item.lines||[])].some(line=>String(line||'').includes(NAME)||/bokdoong/i.test(String(line||'')));
/** 소식 한 줄(이용자 화면·운영자 '보낸 소식'이 같이 쓴다). extra는 머리 줄 오른쪽에 붙일 노드들. */
export function newsRow(item,extra=[]){
  const row=el('article','un-item');
  const head=el('div','un-head');
  head.append(el('b','un-title',word(item.title)||word(item.lines?.[0])||''),el('span','un-date',shortDay(item.sent_at)),...extra);
  const list=el('ul','un-lines');
  for(const line of (item.title?item.lines:item.lines?.slice(1))||[])list.append(el('li',null,word(line)));
  row.append(head);
  if(list.childElementCount)row.append(list);
  return row;
}

function install(){
  if(document.getElementById('whatsnewView'))return;
  document.getElementById('appView')?.insertAdjacentHTML('beforeend','<section id="whatsnewView" class="view-panel hidden" aria-label="업데이트"><div class="panel un-view" data-un-root><div class="un-areas" data-un-areas></div><div data-un-body></div></div></section>'); // ui-words-ok — 새 판 소식 화면 이름(MENU-폰막대②)
}

const ALL='all',KEY='whatsnew',TYPE_WAIT=250;
const S={text:'',area:ALL,items:[],more:false,turn:0,busy:false,drawn:false};
const $=sel=>document.querySelector('#whatsnewView '+sel);
const here=()=>window.KPTURouter?.current===KEY;
const rpc=(name,body={})=>rt().api('/rest/v1/rpc/'+name,{method:'POST',body,singleFlight:false});

/** 한 쪽 받기: after(이미 받은 마지막 소식) 뒤부터. 때는 서버가 준 글자 그대로 돌려준다(시계 값으로 바꾸면 소수점 아래가 잘려 겹친다). */
async function readPage(after){
  const text=S.text.trim(),area=S.area===ALL?null:S.area;
  let got;
  try{got=await rpc('app_update_news_page',{p_query:text||null,p_area:area,p_before_at:after?.sent_at??null,p_before_id:after?.id??null})}
  catch(error){
    // 서버 함수가 아직 없으면(웹이 DB보다 먼저 배포된 동안) 옛 목록(최근 것만)을 여기서 거른다.
    if(!(error?.status===404||/PGRST202|Could not find the function/i.test(String(error?.message||''))))throw error;
    const list=await rpc('app_update_news_list');
    got=Array.isArray(list)?{items:list.filter(item=>newsMatches(item,text)&&(!area||areaOf(item.lines,item.title)===area)),more:false}:null;
  }
  if(!got||!Array.isArray(got.items))throw new Error('UPDATE_NEWS_SHAPE');
  return got;
}

const same=(a,b)=>a.length===b.length&&a.every((item,i)=>item.id===b[i].id&&item.edited_at===b[i].edited_at);
// 보일 소식이 하나도 없을 때의 한 줄(받은 것이 모두 이 주소에서 안 보이는 옛 이름 글이어도 같다).
const none=()=>emptyHtml(S.text.trim()||S.area!==ALL?'맞는 소식이 없어요':'소식이 없어요');
/** 처음부터 다시 그린다. 답이 올 때까지 보던 목록은 그대로 두고 한 번에 바꾼다. 늦게 온 옛 답은 버린다. */
function draw({keepTop=false}={}){
  const body=$('[data-un-body]');
  if(!body)return Promise.resolve(false);
  const turn=++S.turn;
  S.busy=true;
  if(!body.querySelector('.un-list,[data-wait-empty]'))body.innerHTML=waitHtml();
  return Promise.resolve().then(()=>readPage(null)).then(got=>{
    if(turn!==S.turn)return false;
    const unchanged=S.drawn&&S.more===got.more&&same(S.items,got.items)&&body.querySelector('.un-list');
    S.items=got.items;S.more=got.more;S.busy=false;S.drawn=true;
    if(unchanged){paintFind();watch();return true}
    if(!got.items.filter(forHere).length&&!got.more)body.innerHTML=none();
    else{
      const box=el('div','un-list'),tail=el('div','un-tail');tail.dataset.unTail='';
      for(const item of got.items.filter(forHere))box.append(newsRow(item));
      body.replaceChildren(box,tail);
    }
    if(!keepTop&&here()&&window.scrollY)window.scrollTo({top:0,behavior:'instant'});
    paintFind();watch();
    return true;
  }).catch(()=>{
    if(turn!==S.turn)return false;
    S.busy=false;S.drawn=false;S.items=[];S.more=false;
    body.innerHTML=failHtml({retry:'data-un-retry'});
    return false;
  });
}
/** 아래로 내리면 다음 쪽을 목록 끝에 붙인다(그린 줄은 건드리지 않음). */
async function more(){
  const box=$('.un-list'),tail=$('[data-un-tail]');
  if(!box||!tail||S.busy||!S.more)return;
  const turn=S.turn;
  S.busy=true;tail.innerHTML=waitHtml({rows:2});
  try{
    const got=await readPage(S.items.at(-1));
    if(turn!==S.turn)return;
    const had=new Set(S.items.map(item=>item.id)),fresh=got.items.filter(item=>!had.has(item.id));
    S.items.push(...fresh);S.more=got.more&&fresh.length>0;S.busy=false;
    tail.replaceChildren();box.append(...fresh.filter(forHere).map(item=>newsRow(item)));
    if(!S.more&&!box.childElementCount){$('[data-un-body]').innerHTML=none();return}
    paintFind();watch();
  }catch{
    if(turn!==S.turn)return;
    S.busy=false;watcher?.disconnect();tail.innerHTML=failHtml({retry:'data-un-more'});
  }
}
let watcher=null;
function watch(){
  watcher?.disconnect();
  const tail=$('[data-un-tail]');
  if(!tail||!S.more)return;
  // 새로 지켜보면 처음 한 번은 바로 알려 준다 — 받은 쪽이 화면보다 짧으면 이어서 다음 쪽.
  watcher=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))void more()},{rootMargin:'0px 0px 800px 0px'});
  watcher.observe(tail);
}

// 맨 위 칸 '업데이트에서 찾기'. AI 찾기 풀이는 부르지 않는다(meaning:false). 맞은 글자는 공용 칠하기.
const paintFind=()=>{findFor(KEY,S.text)};
let typing=0,asked='';
registerScreenFind(KEY,{label:'업데이트에서 찾기',active:here,value:()=>S.text,marks:'#whatsnewView .un-list',meaning:false, // ui-words-ok — 새 판 소식 화면 이름(MENU-폰막대②)
  apply:(raw,{submit}={})=>{
    S.text=String(raw??'');
    const next=S.text.trim();
    clearTimeout(typing);
    if(next===asked)return;
    const go=()=>{asked=next;void draw()};
    if(submit||!next)go();else typing=setTimeout(go,TYPE_WAIT);
  }});

install();
renderFilterChips($('[data-un-areas]'),{options:[{value:ALL,label:'전체'},...AREAS.map(({id,label})=>({value:id,label:word(label)}))],value:S.area,label:'분류',line:true,
  onChange:value=>{if(value===S.area)return;S.area=value;clearTimeout(typing);asked=S.text.trim();void draw()}});
document.querySelector('#whatsnewView')?.addEventListener('click',event=>{
  if(event.target.closest?.('[data-un-retry]'))void enter();
  else if(event.target.closest?.('[data-un-more]'))void more();
});
/** 화면에 들어옴: 첫 쪽을 새로 읽고 읽음만 남긴다(운영자 '읽음 n/m'). */
function enter(){
  return draw({keepTop:true}).then(ok=>{if(ok)void rpc('app_update_news_seen').catch(()=>{})});
}
// RULE-한번에그리기(AGENTS.md 4절, DEBT-RENDER ①): 첫 읽기는 모듈을 불러올 때 시작하고, 그린 뒤 화면이 보인다(첫 그림 약속 — view-loader.js screen()이 기다린다).
// 방금 불러온 첫 들어오기는 같은 읽기를 다시 보내지 않는다(KPTUViewLoader.justLoaded). 메뉴로 다시 들어오면 새로 읽고,
// 뒤로·앞으로 돌아오면 그린 목록을 그대로 둔다(보던 자리는 라우터가 되돌린다).
window.KPTURouter?.on?.(KEY,detail=>{
  if(window.KPTUViewLoader?.justLoaded?.(KEY))return;
  if(detail?.source==='popstate'&&S.drawn){watch();return}
  void enter();
});
refreshScreenFind();
window.__KPTU_WHATSNEW_READY__=enter();
