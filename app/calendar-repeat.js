// CAL-반복일정수정(요청 5206번): 일정 창의 '반복' 칸과 반복 일정 범위 묻기. 일정 수정 창(calendar-interactions-v2.js)과
// 일정 등록 창(calendar-plus.js)이 같은 부품을 쓴다. 규칙 계산·Google 쓰기는 서버(google-calendar series.ts)가 한다.
// - 칸은 한 줄(반복 [안 함 ▾])이고, 반복을 고르면 그 아래 한 줄(간격 · 요일 · 끝)이 펼쳐진다.
// - 앱이 그대로 나타낼 수 없는 규칙은 서버가 준 글 그대로 한 항목으로 보이고(고르면 규칙을 건드리지 않음), 다른 것을 고르면 바꾼다.
// - 값: undefined = 그대로 · null = 반복 안 함 · {freq, interval, days, until, count} = 고른 규칙.
import {askChoice} from './small-notice.js';
const DAYS=['일','월','화','수','목','금','토'],UNIT={daily:'일마다',weekly:'주마다',monthly:'개월마다',yearly:'년마다'};
const FREQS=[['none','반복 안 함'],['daily','매일'],['weekly','매주'],['monthly','매월'],['yearly','매년']];
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const dow=key=>DATE.test(String(key||''))?new Date(key+'T00:00:00Z').getUTCDay():null;
// 서버 답이 반복 범위를 아는 서버 것인가(옛 서버는 etag 칸이 없다 = 지금처럼 그 회차만).
export const seriesReady=event=>!!event&&Object.prototype.hasOwnProperty.call(event,'etag');
// 견줄 수 있는 한 가지 꼴. 매주인데 요일을 따로 고르지 않았으면 시작일의 요일이다.
export function normalRule(rule,startDate){
  if(!rule)return null;
  const days=rule.freq==='weekly'?[...new Set(rule.days?.length?rule.days:[dow(startDate)??0])].sort((a,b)=>a-b):[];
  return {freq:rule.freq,interval:Number(rule.interval)||1,days,until:rule.until||null,count:rule.until?null:Number(rule.count)||null};
}
export const sameRule=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// 범위 묻기에 보일 줄: 규칙을 바꾸면 한 회차만 바꿀 수 없고, 캘린더를 옮기면 전체만 된다.
export function scopeChoices({ruleChanged=false,calendarChanged=false}={}){
  return [['this','이 일정만'],['following','이후 모두'],['all','전체']].filter(([v])=>calendarChanged?v==='all':!(ruleChanged&&v==='this')).map(([value,label])=>({value,label}));
}
// 저장·삭제·끌어 옮기기에서 한 번 묻는다. 고른 값('this'·'following'·'all') 또는 null(취소).
export function askScope(anchor,{remove=false,ruleChanged=false,calendarChanged=false,doc=globalThis.document}={}){
  return askChoice(anchor,{text:remove?'반복 일정 삭제':'반복 일정 수정',choices:scopeChoices({ruleChanged,calendarChanged}).map(c=>({...c,danger:remove})),cancel:'취소',doc});
}
let seq=0;
export function mountRepeat(host,{startDate=()=>'',onChange=()=>{}}={}){
  const id='calRepeat'+(++seq),doc=host.ownerDocument;
  host.classList.add('cal-repeat');
  host.innerHTML=`<label class="cal-repeat-line" for="${id}">반복<select id="${id}" class="cal-repeat-freq"></select></label><div class="cal-repeat-more" hidden><label class="cal-repeat-every"><input class="cal-repeat-interval" type="number" inputmode="numeric" min="1" max="99" aria-label="간격"><span class="cal-repeat-unit"></span></label><div class="cal-repeat-days" role="group" aria-label="요일">${DAYS.map((d,i)=>`<button type="button" data-day="${i}" aria-pressed="false">${d}</button>`).join('')}</div><label class="cal-repeat-end">끝<select class="cal-repeat-endkind" aria-label="끝"><option value="never">계속</option><option value="until">날짜</option><option value="count">횟수</option></select></label><input class="cal-repeat-until" type="date" aria-label="끝나는 날" hidden><label class="cal-repeat-count" hidden><input type="number" inputmode="numeric" min="1" max="730" aria-label="횟수">회</label></div>`;
  const q=sel=>host.querySelector(sel),freq=q('.cal-repeat-freq'),more=q('.cal-repeat-more'),interval=q('.cal-repeat-interval'),unit=q('.cal-repeat-unit'),daysBox=q('.cal-repeat-days'),endKind=q('.cal-repeat-endkind'),until=q('.cal-repeat-until'),countRow=q('.cal-repeat-count'),count=countRow.querySelector('input');
  let initial=null,keepText='',daysTouched=false,locked=true;
  const pressed=()=>[...daysBox.querySelectorAll('[aria-pressed="true"]')].map(b=>Number(b.dataset.day));
  const setDays=list=>daysBox.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(list.includes(Number(b.dataset.day)))));
  function options(){
    freq.replaceChildren(...(keepText?[new Option(keepText,'keep')]:[]),...FREQS.map(([v,t])=>new Option(t,v)));
  }
  function paint(){
    const f=freq.value,open=!locked&&f!=='none'&&f!=='keep'&&!!UNIT[f];
    more.hidden=!open;
    if(!open)return;
    unit.textContent=UNIT[f];daysBox.hidden=f!=='weekly';
    if(f==='weekly'&&!daysTouched&&!pressed().length)setDays([dow(startDate())??0]);
    until.hidden=endKind.value!=='until';countRow.hidden=endKind.value!=='count';
  }
  function fill(rule){
    daysTouched=!!rule?.days?.length;
    freq.value=rule?rule.freq:keepText?'keep':'none';interval.value=String(rule?.interval||1);setDays(rule?.days||[]);
    endKind.value=rule?.until?'until':rule?.count?'count':'never';until.value=rule?.until||'';count.value=rule?.count?String(rule.count):'';
    paint();
  }
  // 지금 칸의 규칙(없으면 null, 원래 규칙 그대로 두기면 undefined).
  function current(){
    const f=freq.value;
    if(f==='keep')return undefined;
    if(f==='none')return null;
    const rule={freq:f,interval:Math.min(99,Math.max(1,Math.round(Number(interval.value)||1)))};
    if(f==='weekly'&&(daysTouched||pressed().length>1))rule.days=pressed();
    if(endKind.value==='until'&&until.value)rule.until=until.value;
    if(endKind.value==='count'&&count.value)rule.count=Math.round(Number(count.value));
    return rule;
  }
  function value(){
    if(locked)return undefined;
    const now=current();
    if(now===undefined)return undefined;
    if(sameRule(normalRule(now,startDate()),normalRule(initial,startDate()))&&!keepText)return undefined;
    return now;
  }
  // 저장 전 검사: 고칠 곳이 있으면 한 줄 글, 없으면 ''.
  function problem(){
    const now=value();
    if(!now)return '';
    if(now.freq==='weekly'&&now.days&&!now.days.length)return '반복할 요일을 골라 주세요.';
    if(endKind.value==='until'&&(!DATE.test(until.value)||(DATE.test(startDate())&&until.value<startDate())))return '반복이 끝나는 날을 확인해 주세요.';
    if(endKind.value==='count'&&!(Number(count.value)>=1&&Number(count.value)<=730))return '반복 횟수를 확인해 주세요.';
    return '';
  }
  const changed=()=>{paint();onChange()};
  freq.addEventListener('change',()=>{if(freq.value==='weekly'&&!pressed().length){daysTouched=false}changed()});
  for(const el of [interval,endKind,until,count])el.addEventListener('input',changed);
  endKind.addEventListener('change',changed);
  daysBox.addEventListener('click',e=>{const b=e.target.closest('button[data-day]');if(!b||locked)return;daysTouched=true;b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));changed()});
  options();fill(null);
  return {
    // 기다리는 동안: 칸 자리는 그대로 두고 누르지 못하게 한다. hold = 반복 일정이라 아래 줄이 펼쳐질 것(자리를 미리).
    wait({hold=false}={}){locked=true;keepText='';initial=null;options();fill(null);freq.disabled=true;host.toggleAttribute('data-hold',!!hold)},
    // rule = 지금 규칙(없으면 null) · text = 앱이 나타낼 수 없는 규칙의 글 · off = 고칠 수 없음(옛 서버·초대받은 일정)
    set({rule=null,text='',off=false}={}){initial=rule?{...rule}:null;keepText=!rule&&text?String(text):'';locked=!!off;options();fill(initial);freq.disabled=!!off;host.removeAttribute('data-hold');paint()},
    value,problem,draft:()=>JSON.stringify([freq.value,interval.value,pressed(),endKind.value,until.value,count.value]),
    refresh:paint,
  };
}
