// All Web2 wall-clock inputs and displayed dates mean Korea time.
// Keep date-only values (all-day events / task due dates) as calendar dates.
export const TIME_ZONE='Asia/Seoul';
const KST=9*3600000,DAY=86400000;
const pad=n=>String(n).padStart(2,'0');
const instant=value=>new Date(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value+'T00:00:00+09:00':value);
const partsFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
// V93-PF1(요청 3880): 한국은 1988년 10월 뒤로 서머타임이 없어 늘 UTC+9다. 그 뒤 시각은 덧셈으로 나눈다(Intl.formatToParts는 한 번에
// 수십 마이크로초라, 주간 보고처럼 자료 수백 개 × 7일을 날짜로 가르는 화면에서 수 초가 들었다). 그 앞 시각·잘못된 값은 전처럼 Intl로(같은 값·같은 오류).
const FIXED_KST_FROM=Date.UTC(1990,0,1);
export function seoulParts(value=new Date()){
  const at=instant(value),ms=at.getTime();
  if(ms>=FIXED_KST_FROM){
    const d=new Date(ms+KST);
    return {year:d.getUTCFullYear(),month:d.getUTCMonth(),day:d.getUTCDate(),hour:d.getUTCHours(),minute:d.getUTCMinutes(),second:d.getUTCSeconds(),weekday:d.getUTCDay()};
  }
  const parts=partsFormatter.formatToParts(at);
  const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
  return {year:+p.year,month:+p.month-1,day:+p.day,hour:+p.hour,minute:+p.minute,second:+p.second,weekday:new Date(Date.UTC(+p.year,+p.month-1,+p.day)).getUTCDay()};
}
export function seoulDateKey(value=new Date()){
  const p=seoulParts(value);return `${p.year}-${pad(p.month+1)}-${pad(p.day)}`;
}
// LOOK-다섯가지 ②(2026-12-28 사용자 결정): 화면에 기간을 적는 글자는 이 함수 하나 — 어디서나 짧게 '10.5~10.11'. 두 날의 해가 다르면 둘 다 해를 붙인다('2026.12.28~2027.1.3').
// today를 주면 올해가 아닌 기간도 앞에 해를 붙인다('2025.10.5~10.11'). 하루거나 한쪽만 있으면 그 날 하나. 양식이 정해진 글(주간 보고 본문·한글 파일·복사 글)은 쓰지 않는다.
export function daySpan(from,to='',{today=''}={}){
  const cut=v=>/^\d{4}-\d{2}-\d{2}/.exec(String(v??''))?.[0]||'',a=cut(from)||cut(to),b=cut(to)||a;
  if(!a)return '';
  const md=d=>`${+d.slice(5,7)}.${+d.slice(8)}`,y=a.slice(0,4),z=b.slice(0,4),far=today&&y!==String(today).slice(0,4);
  const first=(y!==z||far?y+'.':'')+md(a);
  return a===b?first:`${first}~${y!==z?z+'.':''}${md(b)}`;
}
// WEEK-일요일시작(사용자 결정 2026-11-29): 화면에 한 주를 보이는 곳(홈 [하루] 날짜 줄·일정 › 달력 주간 보기·월간 달력)은 일요일 시작,
// 주간보고·보고 계산(ISO 주, 홈 '이번 주' 묶음)은 월요일 시작. 한 주의 첫날 계산은 이 한 곳(weekStartKey)에서만 한다.
export const VIEW_WEEK_START=0,REPORT_WEEK_START=1;
export const weekStartKey=(value,first=VIEW_WEEK_START)=>seoulDateKey(addSeoulDays(seoulDateKey(value),-((seoulParts(value).weekday-first+7)%7)));
// month is zero-based, like Date; overflow is intentional for calendar navigation.
export const seoulDate=(year,month,day=1,hour=0,minute=0)=>new Date(Date.UTC(year,month,day,hour,minute)-KST);
export const seoulDayStart=value=>instant(seoulDateKey(value));
export const addSeoulDays=(value,days)=>new Date(instant(value).getTime()+days*DAY);
export const seoulClock=value=>seoulInputValue(value).slice(11);
// UI-화면정리 B(시각 표기): 화면의 시각은 모두 24시간 'HH:MM'('17:00')이다. 시·분을 달라는 호출은 초를 빼고
// 두 자리 24시간으로 맞춘다(옛 '오후 05:00'·'오전 10:00:00' 섞임). 날짜 부분(년·월·일·요일) 옵션은 그대로다.
const clockOptions=options=>{
  if(!options||(options.hour===undefined&&options.minute===undefined&&options.timeStyle===undefined))return options;
  const {second,timeStyle,dateStyle,hour12,hourCycle,...rest}=options;
  const date=dateStyle?{year:'numeric',month:'numeric',day:'numeric'}:{};
  return {...date,...rest,hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
};
// V93-PF1(요청 3880): 같은 옵션의 날짜 꼴 만들기(Intl.DateTimeFormat)는 한 번만 만들어 다시 쓴다 — 주간 보고처럼 줄 수백 개의 날짜를 쓰는 화면에서
// 부를 때마다 새로 만들던 비용을 없앤다(결과 글자는 같다). 옵션 종류는 몇 가지뿐이고, 많아지면 처음부터 다시 모은다.
const formatters=new Map();
function seoulFormatter(options){
  const key=JSON.stringify(options);
  let f=formatters.get(key);
  if(!f){if(formatters.size>=64)formatters.clear();f=new Intl.DateTimeFormat('ko-KR',{...clockOptions(options),timeZone:TIME_ZONE});formatters.set(key,f)}
  return f;
}
export function formatSeoulTime(value,options={}){
  return value?seoulFormatter(options||{}).format(instant(value)):'';
}
export function formatMeetingTime(value,options={}){
  return formatSeoulTime(value,{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',...options});
}
export function seoulInputValue(value){
  if(!value)return'';
  const p=seoulParts(value);
  return `${p.year}-${pad(p.month+1)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}
export function toSeoulISO(value){
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))throw new RangeError('올바른 일시를 입력해 주세요.');
  const date=new Date(value+':00+09:00');
  if(Number.isNaN(date.getTime())||seoulInputValue(date)!==value)throw new RangeError('올바른 일시를 입력해 주세요.');
  return date.toISOString();
}
// Meeting callers keep their existing API and use the same implementation.
export const meetingInputValue=seoulInputValue;
export const toMeetingISO=toSeoulISO;
