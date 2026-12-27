// S67-75 UI-걸러보기칩하나(2026-11-21 사용자 18:33 A안, 16:18 "사업영역 전체 박스 짤림" → PR 2847 흐림은 18:27 "이게 의도된 거라고?"로 걷어냄).
// 폰(~760px) 사업 관리 윗줄(앱 머리 줄, BIZ-머리한줄 S71-23) = [아이콘][사업 관리][걸러보기 칩 하나 ▾] n건 … 찾기 [+]. 고르기 상자 네 개(종류·사업영역·기간·보기)가 그 줄에
// 다 들어가지 않을 때만 칩 하나로 묶고, 다 들어가면(폴드 펼침 등) 지금처럼 네 개 그대로다. 넓은 화면(761px~)은 늘 단추 하나(ORG-탭안보기메뉴 ②,
// 큰 탭 줄 오른쪽 — 창 안은 종류·사업영역·기간, 보기는 큰 탭 안 메뉴가 맡음).
// - 상태 주인은 그대로 team.js다: 값은 네 <select>(#reportKindSelect·#reportAreaSelect·#reportPeriodPick 안 [data-report-period]·#reportViewSelect)에
//   있고, 고르면 그 상자의 change → team.js가 반영·저장한다. 이 모듈은 상자를 읽어 칩 글자를 쓰고(team.js가 상자를 그린 뒤 paint()를 부름),
//   칩을 누르면 그 상자 줄(.report-kind-bar) 자체를 칩 바로 아래 작은 창으로 띄울 뿐이다(새 상태·복사한 상자 없음).
// - 작은 창 자리는 공용 placeAnchored·followAnchor(anchored-popup.js — 하단바·자판 위에서 끝남), 맨 위 층은 popover(열린 동안만).
//   하나를 고르면 바로 반영되고 창은 닫힌다(공용 고르기 창과 같음, [기간 정하기]·[주차 선택]이 아래 기간 줄에 여는 작은 창도 가리지 않음).
//   바깥 누르기·Esc·뒤로 가기로도 닫히고, 상자의 작은 목록(select-menu.js)이 떠 있는 동안은 그 목록이 먼저다.
import {isWide,placeAnchored,followAnchor,clearAnchored,bottomInset} from './anchored-popup.js';
import {filterChipText,filterButtonText,selectedLabel,periodFiltered,FILTER_CHIP_ALL} from './report-filter-chip-model.mjs';

const KEY='kptuReportFilter';
const $=s=>document.querySelector(s);
// BIZ-머리한줄(S71-23): 첫 줄은 #reportTop 하나(폰·폴드는 앱 머리 줄로 옮겨 가므로 #meetingsView 안이라고 가정하지 않는다).
const topEl=()=>$('#reportTop'),barEl=()=>$('#reportFilterBar'),chipEl=()=>$('#reportFilterChip'),panelOpen=()=>!!$('#reportWeekFilter .report-period-panel');
let open=null,seq=0,lastWidth=-1;

const shownSel=s=>!!s&&!s.hidden&&!s.closest('[hidden]');
function parts(){
  const view=$('#reportViewSelect');
  // FILTER-전체글자(2026-11-29): 기간은 굵게 표시(is-on, 이번 주가 아닌 때)와 따로, '전체 기간'이 아니면 걸린 것으로 센다 —
  // 이번 주로 걸러 놓고 칩이 '전체'라고 말하지 않게(periodFiltered).
  const period=$('#reportPeriodPick [data-report-period]');
  return [$('#reportKindSelect'),$('#reportAreaSelect')].map(s=>({label:selectedLabel(s),on:!!s?.classList.contains('is-on'),shown:shownSel(s)}))
    .concat([{label:selectedLabel(period),on:periodFiltered(period?.value),shown:shownSel(period)},{label:selectedLabel(view),on:!!view&&view.value!=='list',shown:shownSel(view)}]);
}

// 상자 네 개가 이 줄에 다 들어가는지 실제로 재고(칩을 숨기고 네 개를 놓아 봄) 칩 하나 / 네 개를 정한다. 같은 틀 안 계산이라 깜빡임 없음.
// BIZ-머리한줄(S71-23): 주 넘기기는 아래 '주간 보고' 상자 제목 줄로 옮겼다. 첫 줄은 [고르기] · n건 ……… [+]뿐이라 줄이는 단계는 하나 —
// 넘치면(긴 사업영역 이름 등) 칩 글자가 끝 말줄임(CSS, 칩 자리가 줄어듦). 예전 S71-10 단계(요일 빼기·건수 짧게)는 거뒀다.
function layout(){
  const top=topEl(),bar=barEl(),chip=chipEl();if(!top||!bar||!chip)return;
  if(open){place();return}
  // ORG-탭안보기메뉴 ②(사용자 "B안"): PC(761px~)는 늘 단추 하나 — 큰 탭 줄 오른쪽(①에서 #reportTop이 탭과 한 줄). 상자는 단추가 여는 창 안.
  if(isWide()){top.classList.add('is-filter-one');chip.hidden=false;return}
  // 기간 정하기·주차 고르기 창이 열려 있는 동안은 연 순간의 모양(칩 하나/상자 네 개, 줄인 단계)을 그대로 둔다 — 주 줄이 아래로 내려가
  // 고르기 자리가 넓어졌다고 칩이 상자 네 개로 바뀌면 누른 자리가 움직인다. 창이 닫히면(team.js가 다시 그림) 다시 잰다.
  if(panelOpen())return;
  // 재려고 칩을 잠깐 숨기면 칩에 있던 초점이 body로 빠진다 — 다 잰 뒤 칩이 그대로 보이면 초점을 돌려준다(FILTER-전체글자에서 칩 글자 폭이 바뀌며 드러남).
  const focused=document.activeElement===chip;
  top.classList.remove('is-filter-one');chip.hidden=true;
  if(!isWide()&&bar.getClientRects().length&&bar.scrollWidth>bar.clientWidth+1){top.classList.add('is-filter-one');chip.hidden=false}
  if(focused&&!chip.hidden&&document.activeElement!==chip)chip.focus({preventScroll:true});
}
// S71-75 BIZ-걸러보기창좁게(사용자 2026-11-26 "이거 너무 좌우로 길지 않니"): 창 폭은 내용만큼 — 줄 글자 폭을 재어(max-content) 그 폭으로,
// 최대 FIT_MAX·최소 FIT_MIN. 자리는 공용 placeAnchored 그대로(칩 아래 왼쪽 끝 맞춤, 화면 밖이면 안으로).
const FIT_MAX=260,FIT_MIN=140;
function fitWidth(bar){bar.style.width='max-content';const w=Math.ceil(bar.getBoundingClientRect().width);return Math.max(FIT_MIN,Math.min(FIT_MAX,w||FIT_MAX))}
function place(){const bar=barEl(),chip=chipEl();if(open&&bar&&chip)placeAnchored(bar,chip,{maxWidth:fitWidth(bar),maxHeight:360,minHeight:120,bottomInset:bottomInset()})}

function openPanel(){
  const bar=barEl(),chip=chipEl();if(open||!bar||!chip||chip.hidden)return;
  open={id:'filter-'+(++seq),unfollow:null};
  bar.classList.add('is-filter-panel');bar.setAttribute('popover','manual');bar.showPopover?.();
  chip.setAttribute('aria-expanded','true');place();
  open.unfollow=followAnchor(bar,chip,{place,lost:()=>close(false,false)});
  history.pushState({...history.state,[KEY]:open.id},'',location.href);
  [...bar.querySelectorAll('select')].find(shownSel)?.focus({preventScroll:true});
}
// then: 창이 쓴 뒤로 가기 한 칸이 다 돌아온 뒤(popstate) 부를 일. 고른 값 반영은 여기서 한다 — 먼저 반영하면 화면이 고친 주소(?chip= 등)가
// 창의 기록 칸에 적혀 뒤로 가기와 함께 사라졌다(공용 anchored-menu.js가 닫힌 뒤 onAction을 부르는 것과 같은 순서).
function close(fromBack=false,focusChip=true,then=null){
  const was=open,bar=barEl(),chip=chipEl();if(!was)return;open=null;was.unfollow?.();
  if(bar){if(bar.matches(':popover-open'))bar.hidePopover();bar.removeAttribute('popover');bar.classList.remove('is-filter-panel');clearAnchored(bar)}
  chip?.setAttribute('aria-expanded','false');
  const back=!fromBack&&history.state?.[KEY]===was.id;
  if(back&&then)window.addEventListener('popstate',()=>queueMicrotask(then),{once:true});
  if(back)history.back();
  layout();if(focusChip&&chip&&!chip.hidden)chip.focus({preventScroll:true});
  if(!back&&then)then();
}

function bind(){
  const chip=chipEl(),bar=barEl(),top=topEl();if(!chip||!bar||!top||chip.dataset.bound)return;chip.dataset.bound='1';
  chip.addEventListener('click',()=>{if(open)close();else openPanel()});
  // 고르는 동안 뜨는 상자 목록(select-menu.js #kptuSelectMenu)이 떠 있으면 그 목록이 바깥 누르기를 먼저 받는다(목록만 닫힘).
  document.addEventListener('pointerdown',e=>{if(!open||window.KPTUSelectMenu?.active)return;const t=e.target instanceof Element?e.target:null;if(t&&(bar.contains(t)||chip.contains(t)||t.closest('#kptuSelectMenu')))return;close(false,false)},true);
  // FILTER-전체글자: 창 안 줄 왼쪽 이름 칸을 눌러도 그 줄 상자(바로 뒤 select, 기간은 그 안 select)의 공용 작은 목록이 열린다.
  bar.addEventListener('click',e=>{if(!open)return;const name=e.target instanceof Element?e.target.closest('.report-filter-name'):null;if(!name)return;const next=name.nextElementSibling,sel=next?.matches('select')?next:next?.querySelector('select');if(sel&&shownSel(sel))window.KPTUSelectMenu?.open?.(sel)});
  bar.addEventListener('keydown',e=>{if(open&&e.key==='Escape'&&!window.KPTUSelectMenu?.active){e.preventDefault();close()}});
  // 고르면 창을 먼저 닫고(뒤로 가기 한 칸이 돌아온 뒤) 그 change를 상자에 다시 보내 team.js가 반영한다 — 반영이 고친 주소가 창 기록 칸과 함께
  // 사라지지 않게(close의 then). 잡기 단계에서 막으므로 team.js·기간 칸의 change는 창이 열린 동안 한 번도 먼저 돌지 않는다.
  // select-menu는 제 목록을 닫은 뒤에 change를 보내므로 뒤로 가기 기록이 겹치지 않는다.
  bar.addEventListener('change',e=>{if(!open||e.kptuAfterClose)return;e.stopImmediatePropagation();const target=e.target;
    close(false,true,()=>{const again=new Event('change',{bubbles:true});again.kptuAfterClose=true;target.dispatchEvent(again)})},true);
  window.addEventListener('popstate',e=>{if(open&&e.state?.[KEY]!==open.id)close(true,false)});
  window.matchMedia('(min-width:761px)').addEventListener?.('change',()=>paintReportFilterChip()); // 폭에 따라 단추 글자 규칙도 바뀐다
  // 줄 폭이 바뀌거나(폴드 접기·펴기·창 크기) 사업 관리가 다시 보일 때 다시 잰다. 폭만 보고(높이 무시).
  // RULE-한번에그리기: 화면이 숨겨진 채 그려진 뒤(화면 불러오기가 끝나야 라우터가 보인다) 처음 보일 때 상자 네 개가 한 프레임 보였다가
  // 칩 하나로 바뀌지 않게, 다음 그림 차례(requestAnimationFrame)로 미루지 않고 ResizeObserver 알림 안에서 바로 잰다 —
  // 이 알림은 배치 계산 뒤·화면에 그리기 전에 오므로 보이는 첫 그림부터 칩/네 개가 맞다.
  new ResizeObserver(([entry])=>{const w=Math.round(entry.contentRect.width);if(w===lastWidth)return;lastWidth=w;layout()}).observe(top);
  // STAB-main간헐(S73-131): 위 ResizeObserver 알림은 '다음 그림 차례'에 온다. 라우터가 화면을 보이게 한 일(task)과 그 그림 차례 사이에
  // 다른 일이 끼면, 그 사이 DOM은 숨겨진 채 잰 모양(상자 네 개)이 보이는 화면에 붙은 상태다(화면 열기 시험이 30번 중 1~2번 그 틈을 봄).
  // 화면을 보이게 한 바로 그 일 안에서 잰다 — 라우터의 kptu:view-changed는 패널을 보이게 한 직후 같은 일 안에서 오고, 머리 줄 자리 옮기기
  // (screen-tools.js, 같은 신호)가 리스너 순서와 상관없이 끝난 뒤 재도록 같은 일의 끝(microtask)에서 잰다. 폭 변화 맞춤은 위 알림 그대로.
  window.addEventListener('kptu:view-changed',e=>{if(e.detail?.view==='meetings')queueMicrotask(layout)});
  document.fonts?.ready?.then(()=>layout(),()=>{});
}

// team.js가 상자(종류·사업영역·기간·보기)를 그린 뒤 부른다.
export function paintReportFilterChip(){
  const chip=chipEl();if(!chip)return;bind();
  // 창 안 줄 앞 이름(사업영역은 사람마다 고친 이름)은 team.js renderReportSelects가 쓴다(FILTER-전체글자).
  // 이름 칸은 짝 상자(바로 뒤 select·기간 칸)와 같이 보이고 빠진다 — 상자를 그린 직후 같은 차례에 맞춘다.
  document.querySelectorAll('#reportFilterBar>.report-filter-name').forEach(n=>{const off=!!n.nextElementSibling?.hidden;if(n.hidden!==off)n.hidden=off});
  // PC는 보기를 큰 탭이 맡으므로 단추 글자에서 보기를 빼고 '첫 값 외 n'(filterButtonText). 폰·폴드는 지금처럼 ' · '로 잇는다.
  const all=parts(),text=isWide()?filterButtonText(all.slice(0,3)):filterChipText(all),label=chip.querySelector('.report-filter-chip-text');
  if(label&&label.textContent!==text)label.textContent=text;
  chip.classList.toggle('is-on',text!==FILTER_CHIP_ALL);chip.setAttribute('aria-label',`걸러보기: ${text}`);
  layout();
}
