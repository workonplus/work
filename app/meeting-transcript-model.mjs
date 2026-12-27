// MTG-녹음초안(2026-10-29 사용자 결정): 사업 보고 › 회의 입력 창의 [녹음·전사 넣기]가 쓰는 순수 함수.
// 전사 글(붙여 넣기·txt 등 파일)을 읽고, 서버(meeting-ai-draft) 답을 회의 기록 초안(일시·참석·결정·공유·후속 할 일)으로 바꾼다.
// 여기서는 DOM·네트워크를 쓰지 않는다(단위 검사 대상).
// S61-24 REC-요약단추삭제(사용자 11/13): [녹음·전사 넣기] 화면(meeting-transcript-draft.js)은 뺐다. 이 파일은 잇기 요약 후보(meeting-join-model.mjs
//   normalizeDraft·actionRows)와 Edge 같은 규칙 시험(splitTranscript·partsText·draftText)의 기준으로 남긴다.
// V93-RM1(2026-12-09 사용자 결정 '올린 녹음 파일을 글로 바꾸는 기능도 같이 지워'): 녹음 파일 → 전사 규칙(소리 파일 판별·상한·전사 실패 글)은 지웠다.
//   소리 파일은 다른 자료처럼 열기·내려받기만 한다. 이미 만든 회의록 전문·회의 결과(데이터)는 그대로다.
import {parseDate} from './meeting-file-parse.mjs';

const pad=n=>String(n).padStart(2,'0');
const DATE_RE=/^\d{4}-\d{2}-\d{2}$/;
const TEXT_EXT=['txt','md','text','srt','vtt'];
export const MAX_TRANSCRIPT_FILE=5*1024*1024;
// MTG-긴전사요약(S48-64): 긴 전사본은 나눠 요약한 뒤 합친다(서버 meeting-ai-draft stage 'part' → 'merge').
// 한 번에 보내는 글은 DRAFT_ONE_CHARS까지(서버가 70,000자에서 자르기 전, 한 번 호출이 오래 걸리지 않게).
// 넘으면 DRAFT_PART_CHARS 안팎으로 줄 경계에서 나눈다. 전체 상한 MAX_TRANSCRIPT_CHARS(2시간 녹음 넉넉히) 뒤는 요약하지 않는다.
export const DRAFT_ONE_CHARS=30000;
export const DRAFT_PART_CHARS=24000;
export const MAX_DRAFT_PARTS=12;
export const MAX_TRANSCRIPT_CHARS=DRAFT_PART_CHARS*MAX_DRAFT_PARTS;
// 요약 한 번(서버 호출 하나)을 기다리는 시간. 화면 기본 15초로는 긴 글 요약이 끊겼다(S48-64 원인).
export const DRAFT_TIMEOUT_MS=240000;

export function extOf(name){const m=String(name||'').toLowerCase().match(/\.([a-z0-9]+)$/);return m?m[1]:''}
export function isTranscriptFile(name,type=''){return TEXT_EXT.includes(extOf(name))||/^text\//.test(String(type||''))}

function validDate(y,m,d){
  if(!(y>=2000&&y<=2099&&m>=1&&m<=12&&d>=1&&d<=31))return '';
  const t=new Date(Date.UTC(y,m-1,d));
  return t.getUTCMonth()===m-1&&t.getUTCDate()===d?`${y}-${pad(m)}-${pad(d)}`:'';
}
const validTime=(h,mi)=>h>=0&&h<=23&&mi>=0&&mi<=59?`${pad(h)}:${pad(mi)}`:'';

// 녹음·전사 파일 이름의 날짜·시각. 삼성 녹음 앱 '음성 251029_103012', '20251029_103012', '2025-10-29 10.30' 등.
export function dateFromName(name){
  const s=String(name||'').replace(/\.[a-z0-9]+$/i,'');
  let m=s.match(/(?<!\d)(20\d{2})[-.]?(\d{2})[-.]?(\d{2})(?:[ _T-]+(\d{2})[.:]?(\d{2})(?:[.:]?\d{2})?)?(?!\d)/);
  if(m){const date=validDate(+m[1],+m[2],+m[3]);if(date)return {date,time:m[4]?validTime(+m[4],+m[5]):''}}
  m=s.match(/(?<!\d)(\d{2})(\d{2})(\d{2})_(\d{2})(\d{2})(?:\d{2})?(?!\d)/);
  if(m){const date=validDate(2000+ +m[1],+m[2],+m[3]);if(date)return {date,time:validTime(+m[4],+m[5])}}
  m=s.match(/(?<!\d)(\d{2})(\d{2})(\d{2})(?!\d)/);
  if(m){const date=validDate(2000+ +m[1],+m[2],+m[3]);if(date)return {date,time:''}}
  return {date:'',time:''};
}
// 전사 글 맨 앞 몇 줄에 적힌 날짜(예: '2025년 10월 29일 오전 10:30').
export function dateFromText(text,lines=6){
  const head=String(text||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean).slice(0,lines).join('\n');
  return parseDate(head).date;
}

// 파일 바이트 → 글. BOM으로 UTF-16·UTF-8을 가리고, UTF-8이 깨지면 EUC-KR(옛 한글 txt)로 읽는다.
export function decodeTranscript(bytes,TD=globalThis.TextDecoder){
  const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes||[]);
  if(b[0]===0xff&&b[1]===0xfe)return new TD('utf-16le').decode(b.subarray(2));
  if(b[0]===0xfe&&b[1]===0xff)return new TD('utf-16be').decode(b.subarray(2));
  const body=b[0]===0xef&&b[1]===0xbb&&b[2]===0xbf?b.subarray(3):b;
  try{return new TD('utf-8',{fatal:true}).decode(body)}
  catch{try{return new TD('euc-kr').decode(body)}catch{return new TD('utf-8').decode(body)}}
}

// 글 정리: 줄바꿈 통일, 자막 파일(srt·vtt)의 번호·시각 줄 빼기, 빈 줄 여러 개는 하나로.
export function cleanTranscript(text,name=''){
  let lines=String(text||'').replace(/\r\n?/g,'\n').replace(/\u0000/g,'').split('\n');
  const ext=extOf(name);
  if(ext==='srt'||ext==='vtt'){
    const stamp=/^\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3}\s*-->/;
    lines=lines.filter(l=>!/^\s*WEBVTT\b/.test(l)&&!/^\s*\d+\s*$/.test(l)&&!stamp.test(l));
  }
  return lines.map(l=>l.replace(/\s+$/,'')).join('\n').replace(/\n{3,}/g,'\n\n').trim();
}

const pending=v=>/확인\s*필요/.test(String(v||''));
// 서버 답 → 초안. 키 이름이 조금 달라도 검수할 내용을 살린다(옛 workflow-ai-v3 정규화와 같은 규칙).
export function normalizeDraft(data){
  const raw=data?.draft??data?.result??null;
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const decisions=typeof raw.decisions==='string'?raw.decisions.trim():'';
  const information=String(typeof raw.information==='string'?raw.information:(typeof raw.info==='string'?raw.info:'')).trim();
  const actions=(Array.isArray(raw.actions)?raw.actions:[]).map(a=>{
    if(typeof a==='string'){const task=a.trim();return task?{task,assignee:'',due:''}:null}
    if(!a||typeof a!=='object')return null;
    const task=String(a.task??a.title??'').trim();if(!task)return null;
    const assignee=String(a.assignee??a.owner??'').trim(),due=String(a.due??a.deadline??'').trim();
    return {task,assignee:pending(assignee)?'':assignee,due:DATE_RE.test(due)?due:''};
  }).filter(Boolean);
  const attendees=(Array.isArray(raw.attendees)?raw.attendees:[]).map(x=>String(x??'').trim()).filter(x=>x&&!pending(x));
  const meetingDate=String(raw.meeting_date??'').trim();
  if(!decisions&&!information&&!actions.length&&!attendees.length)return null;
  return {decisions,information,actions,attendees:[...new Set(attendees)],meetingDate:DATE_RE.test(meetingDate)?meetingDate:''};
}

const LIST=/^\s*(?:[-*•·○●□■▶▷※◇◆]|\d+[.)]|[가-하][.)]|\(\d+\)|\[\d+\])\s*/;
const bullets=text=>String(text||'').split('\n').map(l=>l.trim()).filter(Boolean).map(l=>LIST.test(l)?'- '+l.replace(LIST,''):'- '+l);
// 회의 결과 원문 칸에 넣을 글. 참석 · 결정 · 공유 순. 비어 있는 부분은 쓰지 않는다.
export function draftText(draft){
  if(!draft)return '';
  const parts=[];
  if(draft.attendees?.length)parts.push('참석: '+draft.attendees.join(', '));
  const d=bullets(draft.decisions);if(d.length)parts.push(['결정',...d].join('\n'));
  const i=bullets(draft.information);if(i.length)parts.push(['공유',...i].join('\n'));
  return parts.join('\n\n');
}
// MTG-참석인원칸(S56-31): 초안의 참석 목록 → [회의] '참석인원' 한 줄 칸(app_meetings.attendees, 200자 이하).
// 모두 이름처럼 보이면(숫자 없음) '3명 (가, 나, 다)', 숫자가 섞이면('조합원 20여 명' 등) 사람 수를 세지 않고 그대로 잇는다. 비면 ''.
export const ATTENDEES_MAX=200;
export function attendeesLine(draft){
  const list=(draft?.attendees||[]).map(x=>String(x??'').replace(/\s+/g,' ').trim()).filter(Boolean);
  if(!list.length)return '';
  const names=list.join(', '),line=list.some(x=>/\d/.test(x))?names:`${list.length}명 (${names})`;
  return line.length>ATTENDEES_MAX?line.slice(0,ATTENDEES_MAX-1)+'…':line;
}
// 후속 할 일 줄: 이름(담당이 적혀 있으면 괄호) + 기한(YYYY-MM-DD일 때만).
export function actionRows(draft){
  return (draft?.actions||[]).map(a=>({title:a.assignee?`${a.task} (${a.assignee})`:a.task,due:a.due||''})).filter(a=>a.title.trim());
}
// 이미 쓴 글은 지우지 않는다. 비어 있으면 초안만, 아니면 아래에 덧붙인다.
export function mergeText(existing,addition){
  const a=String(existing||'').replace(/\s+$/,''),b=String(addition||'').trim();
  if(!b)return a;if(!a.trim())return b;
  return a.includes(b)?a:a+'\n\n'+b;
}
// 일시 칸: 파일 이름 날짜 > AI가 글에서 찾은 날짜 > 글 첫 줄 날짜. 시각은 파일 이름 시각, 없으면 지금 칸의 시각.
// 바꿀 것이 없으면 ''(칸을 그대로 둔다).
export function pickMeetingAt({current='',file={},aiDate='',textDate=''}={}){
  const date=[file.date,aiDate,textDate].find(v=>DATE_RE.test(String(v||'')));
  if(!date)return '';
  const keep=String(current||'').split('T')[1]||'';
  const time=file.date===date&&file.time?file.time:(keep.slice(0,5)||'10:00');
  const next=`${date}T${time}`;
  return next===String(current||'').slice(0,16)?'':next;
}

// MTG-긴전사요약: 글 → 요약할 조각들. 줄 경계에서 자르고, 한 줄이 너무 길면 그 줄만 글자 수로 자른다. 상한 뒤는 버린다.
export function splitTranscript(text,size=DRAFT_PART_CHARS,maxParts=MAX_DRAFT_PARTS){
  const all=String(text||'').trim();
  if(!all)return [];
  if(all.length<=DRAFT_ONE_CHARS)return [all];
  const parts=[];let cur='';
  const push=()=>{const t=cur.trim();if(t)parts.push(t);cur=''};
  for(const line of all.split('\n')){
    let rest=line;
    while(rest.length>size){if(cur)push();parts.push(rest.slice(0,size));rest=rest.slice(size)}
    if(cur&&cur.length+1+rest.length>size)push();
    cur=cur?cur+'\n'+rest:rest;
  }
  push();
  return parts.slice(0,maxParts);
}
// 조각 요약들 → 합치기 요청에 넣을 글(서버 stage 'merge'의 재료). 조각 번호·참석·결정·공유·할 일.
export function partsText(drafts){
  const n=drafts.length;
  return drafts.map((d,i)=>{
    const lines=[`[부분 ${i+1}/${n}]`];
    if(d?.attendees?.length)lines.push('참석: '+d.attendees.join(', '));
    const dec=bullets(d?.decisions);if(dec.length)lines.push('결정',...dec);
    const inf=bullets(d?.information);if(inf.length)lines.push('공유',...inf);
    const acts=(d?.actions||[]).map(a=>`- ${a.task}${a.assignee?` (담당 ${a.assignee})`:''}${a.due?` (기한 ${a.due})`:''}`);
    if(acts.length)lines.push('할 일',...acts);
    if(d?.meetingDate)lines.push('날짜: '+d.meetingDate);
    return lines.join('\n');
  }).join('\n\n');
}
// 회의록 전문 칸(app_meetings.notes, [회의] 칸 이름 '회의록 전문')에 전사 글을 넣는다. 이미 쓴 글은 지우지 않고 아래에 덧붙인다.
export const keepTranscript=(existing,text)=>mergeText(existing,text);
// 요약 실패 → 화면 한 줄(이유별). 넣은 글은 그대로 남는다.
export const DRAFT_FAIL=Object.freeze({
  session:'로그인이 만료됐어요. 다시 로그인해 주세요.',
  timeout:'요약이 오래 걸려 연결이 끊겼어요. 넣은 글은 그대로 있어요. 다시 눌러 주세요.',
  network:'인터넷 연결이 끊겨 요약하지 못했어요. 넣은 글은 그대로 있어요.',
  generic:'요약하지 못했어요. 넣은 글은 그대로 있어요. 잠시 뒤 다시 눌러 주세요.',
});
const HANGUL=/[가-힣]/;
export function draftFailText(e){
  if(!e||typeof e!=='object')return DRAFT_FAIL.generic;
  if(e.code==='session_required')return DRAFT_FAIL.session;
  if(e.code==='timeout'||e.status===504||e.status===546)return DRAFT_FAIL.timeout;
  if(e.code==='network_error')return DRAFT_FAIL.network;
  const m=String(e.message||'').trim();
  // 서버가 준 한국어 한 줄(한도·권한·AI 응답 중단 등)은 그대로 보여 준다.
  if(e.status>=400&&e.status<500&&m&&m.length<=120&&HANGUL.test(m))return /그대로|유지/.test(m)?m:`${m} 넣은 글은 그대로 있어요.`;
  return DRAFT_FAIL.generic;
}
