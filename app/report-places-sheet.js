// MTG-사업보고 6단계: 사업 보고의 두 고르기 창. 둘 다 공용 고르기 창(choice-sheet.js)을 그대로 쓴다.
// ① pickReportPlaces: [연결할 곳] — 업데이트 '기록할 곳 선택' 창과 같은 모양(체크·여러 곳·오른쪽 아래 [저장]), 바구니(미분류)만 없다.
// ② pickReport: 프로젝트·담당조직 화면의 [연결] — 사업 보고 전체(모든 종류)에서 하나를 고른다.
import {createChoiceSheet} from './choice-sheet.js';
import {readPlaces,placeProjects,placeSources,placeSheetHtml,placeWriteIn,bindPlaceWriteIn,placeValue,placeList,togglePlace,choiceCountText,placeName,PLACE_LIMIT} from './update-places.js';
import {pickerLine,pickableReports} from './report-links-model.mjs';
import {seoulParts} from './meeting-time.js';
import {reportRuntime} from './report-links.js';
import {AREA_NONE} from './business-area-model.mjs';
import {word} from './brand/brand.mjs';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let placesSheet=null,placesActive=null,placesCache=null,placesCacheOwner='',placesEpoch=0;
const owner=()=>reportRuntime()?.context?.read?.()?.user?.id||'';

// 고를 수 있는 곳(담당조직·프로젝트) 목록. 한 번 읽으면 사용자가 같은 동안 기억한다(이름표 그리기에도 쓴다).
export async function loadReportPlaces(rt=reportRuntime()){
  if(placesCache&&placesCacheOwner===owner())return placesCache;
  await Promise.all([import('./organization-order.js'),import('./project-catalog.js')]);
  const epoch=placesEpoch;
  const read=await readPlaces(placeSources(rt),{rt});
  if(!read)throw new Error('연결할 곳을 불러오지 못했어요.');
  // 읽는 동안 공용 목록이 바뀌었으면(신호로 기억을 버린 뒤) 이 읽기는 옛 것일 수 있어 기억하지 않고 다시 읽는다 — 옛 목록이 신호 뒤에 기억돼 고정되던 길.
  if(epoch!==placesEpoch)return loadReportPlaces(rt);
  placesCache=read;placesCacheOwner=owner();return read;
}
// 사업 보고 표·사업영역 칩이 쓰는 줄 목록(활성 사업영역 나무). 기억해 두지 않는다 — 목록의 주인은 공용 목록(project-catalog.js) 하나이고 거기서 바로 읽는다
// (이미 읽은 목록이면 서버를 부르지 않고, 없으면 한 번 읽는 것을 다른 화면과 함께 쓴다). 담당조직 읽기·최근 조직 읽기를 기다리지 않아 빠르고,
// 기억해 둔 옛 목록에 고정되는 일이 없다. 못 읽으면 던진다(부른 쪽이 옛 모양 표를 그리지 않고 다시 읽을 때까지 기다림).
export async function loadReportTree(rt=reportRuntime()){
  const c=rt?.context?.read?.();
  if(!c?.workspace?.id||!c?.user?.id)throw new Error('연결할 곳을 불러오지 못했어요.');
  await import('./project-catalog.js');
  const snap=await window.KPTUProjectCatalog.load({workspaceId:c.workspace.id,userId:c.user.id});
  if(!snap?.loaded)throw new Error('연결할 곳을 불러오지 못했어요.');
  return placeProjects(snap.projects);
}
export const forgetReportPlaces=()=>{placesCache=null;placesEpoch++};
// 공용 사업영역 목록(project-catalog.js)이 바뀌면 기억해 둔 목록도 버린다 — 사업 보고 표·고르기 창이 옛 목록을 계속 보이지 않게(목록의 주인은 공용 목록 하나).
globalThis.addEventListener?.('kptu:project-catalog-updated',forgetReportPlaces);
// 이름표: 읽은 목록에 없으면(보관된 프로젝트 등) fallback 이름.
export function targetName(places,target,fallbackNames=new Map()){
  return placeName(places,{kind:target.kind,id:target.id})||fallbackNames.get(target.kind+':'+target.id)||'';
}
function ensurePlacesSheet(){
  placesSheet||=createChoiceSheet({id:'reportPlacesSheet',titleId:'reportPlacesSheetTitle',historyKey:'kptuReportPlaces',
    canOpen:()=>!!placesActive,choices:()=>loadReportPlaces().then(p=>{if(placesActive)placesActive.places=p}),
    render:()=>{if(placesActive){placesActive.pending=placeList(placesActive.chosen);placesActive.writeIn=placeWriteIn(placesActive.places)}return {title:'연결할 곳 선택',search:word('조직·사업영역 이름 검색'),searchAlways:true,split:true,html:placeSheetHtml(placesActive?.places,placesActive?.pending,esc,{basket:false,writeIn:placesActive?.writeIn})}},
    multi:()=>placesActive?{pressed:value=>placesActive.pending.some(p=>placeValue(p)===value),label:choiceCountText(placesActive.pending).replace('잊지 말기(미분류) 선택됨','연결 안 함')}:null,
    onSelect:(kind,value)=>{if(!placesActive)return;const next=togglePlace(placesActive.pending,value);if(next)placesActive.pending=next;else placesActive.onLimit?.(`한 번에 ${PLACE_LIMIT}곳까지 선택할 수 있어요.`)},
    onCommit:()=>{if(placesActive)placesActive.onCommit(placeList(placesActive.pending))},
    onError:error=>placesActive?.onLimit?.(error?.message||'연결할 곳을 불러오지 못했어요.')});
  // S61-52: 담당조직 맨 아래 [직접 쓰기](update-places.js, 모든 조직 고르기 창과 같은 부품). 새 조직은 기억한 목록(placesCache)에도 더해진다.
  bindPlaceWriteIn(placesSheet,'reportPlacesSheet',()=>placesActive&&{places:placesActive.places,writeIn:placesActive.writeIn,toggle:value=>{const next=togglePlace(placesActive.pending,value);if(next)placesActive.pending=next;else placesActive.onLimit?.(`한 번에 ${PLACE_LIMIT}곳까지 선택할 수 있어요.`)}});
  return placesSheet;
}
// chosen: [{kind,id}]. onCommit(list)는 [저장]을 눌렀을 때만 불린다(취소·Esc·뒤로가기는 그대로 둠).
export function pickReportPlaces(trigger,{chosen=[],onCommit,onMessage}={}){
  placesActive={chosen:placeList(chosen),pending:[],places:null,onCommit,onLimit:onMessage};
  return ensurePlacesSheet().open('places',trigger);
}

let reportSheet=null,reportActive=null;
const dayText=m=>{if(!m?.meeting_at||Number.isNaN(Date.parse(m.meeting_at)))return '';const p=seoulParts(m.meeting_at);return `${p.month+1}.${p.day}`};
function ensureReportSheet(){
  reportSheet||=createChoiceSheet({id:'reportPickSheet',titleId:'reportPickSheetTitle',historyKey:'kptuReportPick',
    canOpen:()=>!!reportActive,choices:async()=>{},
    render:()=>{
      const rows=reportActive?.rows||[];
      const html=rows.length?rows.map(m=>`<button type="button" class="home-choice-row home-choice-pick" style="--home-choice-depth:0" data-depth="0" data-sheet-value="${esc(m.id)}" aria-pressed="false" title="${esc(pickerLine(m))}"><span class="home-choice-name">${esc(pickerLine(m))}${dayText(m)?` · ${esc(dayText(m))}`:''}</span></button>`).join(''):word('<p class="home-choice-label">연결할 사업 보고가 없어요.</p>');
      return {title:reportActive?.title||word('사업 보고 연결'),search:'이름·종류 검색',html};
    },
    onSelect:(kind,value)=>{const pick=reportActive?.onPick;if(value)queueMicrotask(()=>reportSheet.close().then(()=>pick?.(value)))}});
  return reportSheet;
}
// reports: 모든 사업 보고. linkedIds: 이미 이 곳에 연결된 id(목록에서 뺀다).
export function pickReport(trigger,{reports,linkedIds=new Set(),title,onPick}={}){
  reportActive={rows:pickableReports(reports,linkedIds),title,onPick};
  return ensureReportSheet().open('report',trigger);
}

// MTG-프로젝트합치기 2단계: [사업영역] 꼬리표 고르기 — 하나만(사용자 결정 ①). 맨 위 '꼬리표 없음'. 고르면 바로 닫히고 onPick(id|'')가 불린다.
// MTG-사업영역없음: allowNone이면 맨 위는 '고르지 않음'(''), 그 아래 회색 '없음'(AREA_NONE — 사업영역이 원래 없는 보고). 한 줄 업데이트 창은 사업영역이 필수라 두지 않는다.
// S52-01 ③b UI-사업영역조직고르기창: 창은 모든 화면과 같은 고르기 창(area-org-picker.js, 하나만 고르기) — 큰 묶음만 보이고 꺾쇠로 하위,
// 찾기(폰도)·자주 쓴 것. 맨 위 줄('꼬리표 없음' 또는 '고르지 않음'·'없음')과 돌려주는 값(id|''|AREA_NONE)은 그대로다.
export const areaPathName=x=>x?[x.path,x.project?.name||word('이름 없는 사업영역')].filter(Boolean).join(' › '):'';
// 고를 수 있는 사업영역 목록에서 id의 경로 이름('사업영역 › 세부 과제'). 목록에 없으면(보관·휴지통) ''.
export const areaNameIn=(places,id)=>id?areaPathName(places?.projects?.find(x=>String(x.project.id)===String(id))):'';
export async function pickBusinessArea(trigger,{chosen='',allowNone=false,onPick,onMessage}={}){
  let places,used;
  try{places=await loadReportPlaces();}catch(error){onMessage?.(error?.message||word('사업영역을 불러오지 못했어요.'));return;}
  const picker=await import('./area-org-picker.js');
  used=await picker.usedKeysNow().catch(()=>[]);
  if(!trigger?.isConnected)return;
  const value=String(chosen||''),top=allowNone?[{key:'',name:'선택하지 않음'},{key:AREA_NONE,name:'없음',attrs:'data-area-none data-aop-muted'}]:[{key:'',name:'꼬리표 없음'}];
  return picker.openAreaOrgPicker({kind:'area',trigger,used,multi:false,top,title:word('사업영역 꼬리표'),areas:picker.catalogAreas(places.projects||[]),
    selected:value===AREA_NONE?[AREA_NONE]:value?['p:'+value]:[],
    onCommit:keys=>{const k=[...keys][0]||'';onPick?.(k===AREA_NONE?AREA_NONE:k.startsWith('p:')?k.slice(2):'');}});
}
