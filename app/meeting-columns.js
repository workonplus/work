import {emptyHtml} from './wait-state.js';
// UI-PC회의(2026-10-20 사용자 확정) → MEET-결과정리 ⑤(시안 C) → MEET-결과3단(2026-10-21 시안 승인): PC(≥761) 회의 결과는
// 왼쪽 회의 종류 목록(색 점·이름·건수) / 가운데 고른 종류의 차수·날짜·시간 / 오른쪽 고른 차수의 회의 결과(읽기용) 3단.
// 그리는 주인은 team.js의 renderMeetings 하나다. 이 파일은 묶기·정렬·색 배정·차수 글자(순수 함수)와 배치 HTML만 맡는다.
// 폰은 이 파일의 배치를 쓰지 않고 지금 한 줄 목록 그대로 그린다(색·차수 글자는 함께 쓴다).
export const PC_QUERY='(min-width:761px)';
export const NONE_KEY='__none__';
// UI-회의자료표시(2026-10-20): 회의에 붙은 자료가 있으면 개수 없이 이 문구만 보인다(폰 목록). 없으면 표시 없음. PC 3단 가운데 줄에는 보이지 않는다(MEET-결과3단).
import {seoulParts} from './meeting-time.js';
import {fileAttrs,menuItemsHtml} from './file-actions.js';
import {word} from './brand/brand.mjs';
export const MEETING_DOCS_LABEL='회의자료 있음';

const time=m=>{const t=new Date(m?.meeting_at).getTime();return Number.isFinite(t)?t:-Infinity};
const round=m=>{const n=Number(m?.round_no);return Number.isFinite(n)?n:-Infinity};
const byRecent=(a,b)=>time(b)-time(a)||round(b)-round(a);
// 폰 한 줄 목록도 PC와 같은 기준으로 최신이 위(날짜·시간이 같거나 없으면 차수 큰 쪽이 위). 받은 순서에 기대지 않는다.
export const sortRecentFirst=list=>[...(list||[])].sort(byRecent);

// 회의 유형별로 묶는다. 종류 순서 = 가장 최근 결과가 있는 순, 종류 안 = 최신 위. 결과가 없는 유형은 생기지 않는다.
export function meetingColumns(meetings,{nameOf,keyOf}){
  const groups=new Map();
  for(const m of meetings||[]){
    const name=String(nameOf(m)||'').trim(),key=name?keyOf(name):NONE_KEY;
    if(!groups.has(key))groups.set(key,{key,name,meetings:[]});
    groups.get(key).meetings.push(m);
  }
  const columns=[...groups.values()];
  // 종류 이름은 가장 최근 결과의 이름(만들기 창의 회의명 고르기 목록과 같은 기준).
  for(const c of columns){c.meetings.sort(byRecent);if(c.key!==NONE_KEY)c.name=String(nameOf(c.meetings[0])||'').trim()}
  return columns.sort((a,b)=>byRecent(a.meetings[0],b.meetings[0])||String(a.name).localeCompare(String(b.name),'ko'));
}

// MEET-결과정리 ②: 회의 종류 색. 예전에는 이름 해시 % 8색이라 서로 다른 두 종류가 같은 색이 될 수 있었다.
// 이제 종류마다 칸을 하나씩 나눠 준다: 색 칸은 theme-tokens.css의 --ds-meeting-1~16(빨강 계열 없이 서로 색차 25 이상, 밝은·어두운 화면 각각
// 바탕 대비 3:1 이상). 처음 결과가 있는 순(오래된 종류 먼저 — 새 종류가 생겨도 기존 종류 색이 덜 바뀜)으로 이름 해시가 가리키는
// 1단 칸을 먼저 쓰고, 이미 쓰였으면 1단의 다음 빈 칸, 1단이 다 차면 2단(9~16 추가 색). 1단 순서는 예전 8색 계열과 같아 먼저 생긴 종류는 예전과 비슷한 색. 16종류를 넘으면 그때부터만 다시 돈다.
export const MEETING_HUES=8,MEETING_PALETTE=16;
export const meetingPaletteColor=index=>`var(--ds-meeting-${(((index%MEETING_PALETTE)+MEETING_PALETTE)%MEETING_PALETTE)+1})`;
export function nameHash(key){let hash=0;for(const char of String(key))hash=(Math.imul(hash,31)+char.codePointAt(0))>>>0;return hash}
export function assignMeetingColors(meetings,{nameOf,keyOf}){
  const first=new Map();
  for(const m of meetings||[]){
    const name=String(nameOf(m)||'').trim();if(!name)continue;
    const key=keyOf(name),t=time(m),prev=first.get(key);
    if(!prev||t<prev.t)first.set(key,{key,name,t});
  }
  const kinds=[...first.values()].sort((a,b)=>a.t-b.t||String(a.name).localeCompare(String(b.name),'ko')||(a.key<b.key?-1:a.key>b.key?1:0));
  const used=new Set(),out=new Map();
  kinds.forEach((k,n)=>{
    const start=nameHash(k.key)%MEETING_HUES;let slot=-1;
    for(let tier=0;tier<MEETING_PALETTE/MEETING_HUES&&slot<0;tier++)for(let i=0;i<MEETING_HUES;i++){const s=tier*MEETING_HUES+(start+i)%MEETING_HUES;if(!used.has(s)){slot=s;break}}
    if(slot<0)slot=n%MEETING_PALETTE;
    used.add(slot);out.set(k.key,slot);
  });
  return out;
}

// MEET-결과정리 ③: 차수 대신 짧은 이름. 정식 차수가 없는 파생회의는 회의 결과의 제목(title)을 짧은 이름으로 쓴다.
// 회의 종류 이름은 series_name, 이 회의만의 이름은 title(기존 칸 그대로, 새 DB 칸 없음). 둘이 같으면 짧은 이름 없음.
export function meetingShortName(m){const series=String(m?.series_name||'').trim(),title=String(m?.title||'').trim();return series&&title&&title!==series?title:''}
export function hasRound(m){return m?.round_no!=null&&m.round_no!==''&&Number.isFinite(Number(m.round_no))}
// 카드·목록의 차수 자리 글자: N차 → (차수 없으면) 짧은 이름 → 차수 없음.
export function roundLabel(m){return hasRound(m)?`${Number(m.round_no)}차`:meetingShortName(m)||'차수 없음'}
// MTG-3칸정리(사용자 2026-10-27 ③⑤): 3단 가운데 줄은 한 줄이다 - 왼쪽 '41차'(차수가 없으면 짧은 이름), 오른쪽 작은 날짜 '10.27'(시간은 뺌).
// 차수도 짧은 이름도 없으면 왼쪽 자리에 날짜만 보인다. 날짜는 한국 날짜(meeting-time.js)로 읽는다.
export function cardLead(m){return hasRound(m)?`${Number(m.round_no)}차`:meetingShortName(m)}
export function shortDate(m){if(!m?.meeting_at)return '';const p=seoulParts(m.meeting_at);return `${p.month+1}.${p.day}`}

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// MEET-결과3단(2026-10-21 시안 승인): PC 3단 = 왼쪽 회의 종류 / 가운데 고른 종류의 차수·날짜·시간 / 오른쪽 고른 차수의 회의 결과(읽기용).
// 회의 종류 + 차수 두 칸을 합쳐 1/3, 오른쪽 결과 2/3(theme-tokens.css --ds-split-*). 가운데 줄에는 "회의자료 있음"을 보이지 않는다(날짜·시간만).
// 가운데 줄을 누르면 오른쪽만 바뀐다(창을 열지 않음). MTG-고치기바로: 오른쪽 칸의 안쪽(보기·고치기)은 이 파일이 그리지 않는다 - 칸 자리만 만들고, 결과 창 요소(meeting-round-detail.js) 하나를 team.js가 붙인다.
// 고칠 때는 그 칸 안 머리 ⋯ → [수정]으로 같은 자리에서 고치는 화면으로 바뀐다(팝업 없음).
// 고른 차수가 없거나 없어졌으면 고른 종류의 가장 최근 차수(처음 열면 가장 최근 결과가 있는 종류의 가장 최근 차수 = 전체에서 가장 최근 결과).
export function pickMeeting(column,selectedId){return column?.meetings.find(m=>String(m.id)===String(selectedId))||column?.meetings[0]||null}

// S56-36 MTG-회의목록조직묶기: sections(meeting-name-sorts.mjs orgSections 결과 [{id,label,items: 이 columns}])가 오면 왼쪽 회의 종류 칸을
// 회의명 고르기 창과 같은 조직 머리글(작은 글씨 한 줄, 고를 수 없음) 아래로 묶는다. 없으면(조직으로 묶지 않는 정리) 지금처럼 한 줄씩. 처음 고른 종류는 그대로 columns[0](가장 최근 결과).
// empty: 빈 목록 대신 그릴 것(없으면 공용 '없음'). 사업영역이 없는 계정은 위 안내 한 줄이 빈 자리를 맡아 ''(MULTI-사업보고빈화면).
export function columnsHtml(columns,{selectedKey,selectedId,colorOf,whenOf,resultHtml=()=>'',sections=null,empty=null}){
  if(!columns.length)return empty??emptyHtml();
  const selected=columns.find(c=>c.key===selectedKey)||columns[0],current=pickMeeting(selected,selectedId);
  const kindHtml=c=>{
    const label=c.name||'회의명 미지정',on=c===selected;
    return `<li><button type="button" class="mcol-kind kptu-pick-row" data-meeting-kind="${esc(c.key)}" aria-controls="mcolRounds"${on?' aria-current="true"':''} style="--meeting-color:${esc(colorOf(c.name))}"><span class="mcol-dot ui-color-dot" aria-hidden="true"></span><span class="mcol-name" title="${esc(label)}">${esc(label)}</span><span class="mcol-count" aria-label="${c.meetings.length}건">${c.meetings.length}</span></button></li>`;
  };
  const kinds=sections?.length?sections.map(g=>`<li class="mcol-org" role="presentation" data-mcol-org="${esc(g.id)}">${esc(g.label)}</li>${g.items.map(kindHtml).join('')}`).join(''):columns.map(kindHtml).join('');
  const label=selected.name||'회의명 미지정';
  const rows=selected.meetings.map(m=>{
    const roundText=roundLabel(m),when=whenOf(m),on=m===current,lead=cardLead(m),date=shortDate(m);
    const left=lead||date,right=lead?date:'';
    return `<li><button type="button" class="mcol-card mcol-card-line" data-meeting-round="${esc(m.id)}" aria-controls="mcolResult" aria-label="${esc([label,roundText,when].filter(Boolean).join(' · '))}"${on?' aria-current="true"':''}><b class="mcol-round" title="${esc(left)}">${esc(left)}</b>${right?`<span class="mcol-date mcol-meta" title="${esc(when)}">${esc(right)}</span>`:''}</button></li>`;
  }).join('');
  return `<div class="mcol-layout mcol-three">`
    +`<nav class="mcol-kinds" aria-label="회의 종류"><ul>${kinds}</ul></nav>`
    +`<section id="mcolRounds" class="mcol-rounds" data-meeting-column="${esc(selected.key)}" style="--meeting-color:${esc(colorOf(selected.name))}" aria-label="${esc(label)} ${selected.meetings.length}건">`
    +`<ol class="mcol-cards">${rows}</ol>`
    +`</section>`
    +word`<section id="mcolResult" class="mcol-result" style="--meeting-color:${esc(colorOf(selected.name))}" aria-label="사업 보고 결과"${current?` data-meeting-result="${esc(current.id)}"`:''}>${current?resultHtml(current,{kindName:label}):''}</section>`
    +`</div>`;
}

// MTG-사업보고 4단계: [회의] 칩이 아닐 때(PC) 2단 = 왼쪽 '날짜·이름 목록'(최신 위) / 오른쪽 고른 건의 결과(3단의 오른쪽과 같은 resultHtml).
// 왼쪽 줄은 3단 가운데 줄과 같은 단추(data-meeting-round)라 고르기·화살표·⋯ 메뉴를 그대로 쓴다. [전체]에서는 줄에 칸 글자(kindOf)도 보인다.
export function listHtml(rows,{selectedId,label,nameOf,kindOf=()=>'',colorOf,whenOf,resultHtml=()=>'',empty=null}){
  if(!rows.length)return empty??emptyHtml();
  const current=rows.find(m=>String(m.id)===String(selectedId))||rows[0];
  const items=rows.map(m=>{
    const name=nameOf(m),when=whenOf(m),kind=kindOf(m),round=hasRound(m)||meetingShortName(m)?roundLabel(m):'',on=m===current;
    const meta=[kind,when,round].filter(Boolean);
    return `<li><button type="button" class="mcol-card" data-meeting-round="${esc(m.id)}" aria-controls="mcolResult" aria-label="${esc([name,...meta].join(' · '))}"${on?' aria-current="true"':''} style="--meeting-color:${esc(colorOf(m))}"><b class="mcol-round" title="${esc(name)}">${esc(name)}</b><span class="mcol-meta">${meta.map((x,i)=>`<span class="${i===meta.indexOf(when)?'mcol-when':'mcol-kind-tag'}">${esc(x)}</span>`).join('<span class="mcol-sep" aria-hidden="true"> · </span>')}</span></button></li>`;
  }).join('');
  return `<div class="mcol-layout mcol-two">`
    +`<section id="mcolRounds" class="mcol-rounds" aria-labelledby="mcolRoundsHead">`
    +`<h3 class="mcol-head" id="mcolRoundsHead"><span class="mcol-name" title="${esc(label)}">${esc(label)}</span><span class="mcol-count" aria-label="${rows.length}건">${rows.length}</span></h3>`
    +`<ol class="mcol-cards">${items}</ol></section>`
    +word`<section id="mcolResult" class="mcol-result" style="--meeting-color:${esc(colorOf(current))}" aria-label="사업 보고 결과" data-meeting-result="${esc(current.id)}">${resultHtml(current)}</section>`
    +`</div>`;
}

// FILE-사업보고⋯(2026-10-24 사용자 결정): 사업 보고 자료 줄 끝의 ⋯ — 담당조직·프로젝트 자료 줄과 같은 <details> 메뉴에
// file-actions.js의 [Drive에서 열기]·[내려받기](menuItemsHtml, 누르면 file-actions.js 전역 클릭 처리)를 둔다. 줄 누르기 동작은 그대로다.
// 결과 창(meeting-round-detail.js)도 이 함수를 쓴다. 두 항목이 다 없으면(열 길·내려받을 길 없음) ⋯를 그리지 않는다.
export function meetingFileFile(d){return {name:d?.file_name||d?.title||'',mime:d?.mime_type||'',documentId:d?.file_id?d.id:'',driveId:d?.file_id||'',driveUrl:d?.drive_url||''}}
// extra: 부른 화면이 더하는 메뉴 단추 글(이미 이스케이프된 HTML). 녹음 파일 [전사해서 결과에 넣기]는 S61-5·V93-RM1에 지웠다.
// rename: file-rename.js renameMenuAttrs(spec) 속성 문자열 — 있으면 [내려받기] 뒤 [이름 수정](FILE-이름고치기연필먹통: ⋯가 있는 줄은 ✎를 따로 두지 않는다).
// own(V91-MU1 ②, 파일 줄 ⋯ 한 표): 부른 화면의 [빼기]·[삭제] 단추 속성 {remove, del, removeAria, delAria} — 표 순서대로 [이름 바꾸기] 뒤 가는 선 아래에 그린다.
export function fileMoreHtml(d,name=d?.file_name||d?.title||'파일',extra='',rename='',own={}){
  const fa=meetingFileFile(d),items=menuItemsHtml(fa,{attrs:fileAttrs(fa),attr:'data-fa-menu',rename,...own,dangerCls:'file-line-more-danger',sepHtml:'<hr class="file-line-more-sep" role="separator">'})+String(extra||'');
  return items?`<details class="file-line-more"><summary class="icon-btn" aria-label="파일 메뉴: ${esc(name)}"><span class="more-dots" aria-hidden="true">⋯</span></summary><div class="file-line-more-panel" role="group" aria-label="파일 메뉴">${items}</div></details>`:'';
}
