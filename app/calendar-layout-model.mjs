import {seoulParts,seoulDayStart,addSeoulDays} from './meeting-time.js';
import {eventColor} from './home-read-model.js';
import {eventInk,toneColor,DEFAULT_GOOGLE} from './event-color.mjs';
// CALBLK ①(요청 4349, docs/design/note-calendar-block.md 3절): 달력 월 보기의 계산만 모은 모듈. DOM·전역을 쓰지 않는다.
// 일정 화면(calendar-month-view.js)과 노트 달력 블록이 같은 막대 자리·같은 차례·같은 색을 쓰게 하는 한 곳이다.
const DAY_MS=86400000;
export const dateOnly=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))?new Date(v+'T00:00:00+09:00'):new Date(v);
export const dayStart=seoulDayStart;
export const dayDiff=(a,b)=>Math.round((dayStart(a)-dayStart(b))/DAY_MS);
// S67-65 E1: 꽉 찬 색 위 글자는 event-color.mjs가 대비 4.5:1로 고른다(흰색 또는 아주 진한 글자).
const textColor=eventInk;
function inclusiveEnd(start,end,allDay){
  if(!end)return new Date(start);
  const d=dateOnly(end);
  if(d<=start)return new Date(start);
  if(!Number.isFinite(d.getTime()))return d;
  const p=seoulParts(d);
  if(allDay||(!p.hour&&!p.minute&&!p.second&&!d.getUTCMilliseconds()))return new Date(d.getTime()-1);
  return d;
}
export function googleColor(ev,state){
  return eventColor(ev,state)||toneColor(DEFAULT_GOOGLE);
}
export function normalizeGoogle(ev,state){
  const start=dateOnly(ev.start),allDay=!!ev.allDay||/^\d{4}-\d{2}-\d{2}$/.test(String(ev.start||'')),endRaw=ev.end?dateOnly(ev.end):new Date(start),color=googleColor(ev,state);
  return {key:'google:'+ev.calendarId+':'+ev.id,id:ev.id,source:'google',calendarId:ev.calendarId||'primary',title:ev.title||'(제목 없음)',start,end:inclusiveEnd(start,endRaw,allDay),allDay,color,text:textColor(color),raw:ev};
}
export function eventSort(a,b){
  const at=a.source==='task'?1:0,bt=b.source==='task'?1:0;
  if(at!==bt)return at-bt;
  const am=dayDiff(a.end,a.start)>0?0:1,bm=dayDiff(b.end,b.start)>0?0:1;
  if(am!==bm)return am-bm;
  if(a.allDay!==b.allDay)return a.allDay?-1:1;
  const d=a.start-b.start;if(d)return d;
  return String(a.title).localeCompare(String(b.title),'ko');
}
export function segmentWeeks(events,range){
  const result=[];
  for(let w=0;w<range.weeks;w++){
    const ws=addSeoulDays(range.start,w*7);
    const we=new Date(addSeoulDays(ws,7).getTime()-1);
    const segments=[];
    for(const ev of events){
      if(ev.end<ws||ev.start>we)continue;
      const segStart=ev.start<ws?ws:dayStart(ev.start),segEnd=ev.end>we?we:ev.end;
      const startCol=Math.max(0,dayDiff(segStart,ws)),endCol=Math.min(6,dayDiff(segEnd,ws));
      segments.push({ev,startCol,endCol,span:endCol-startCol+1,continuesLeft:ev.start<ws,continuesRight:ev.end>we});
    }
    // Reserve each multi-day event's entire clipped week before filling gaps with singles.
    segments.sort((a,b)=>{
      const ad=dayDiff(a.ev.end,a.ev.start),bd=dayDiff(b.ev.end,b.ev.start);
      const am=ad>0,bm=bd>0;
      if(am!==bm)return am?-1:1;
      if(am){const start=dayDiff(a.ev.start,b.ev.start);if(start)return start;if(ad!==bd)return bd-ad}
      return eventSort(a.ev,b.ev)||a.startCol-b.startCol||b.span-a.span;
    });
    const lanes=[];
    for(const seg of segments){
      let lane=0;
      for(;lane<lanes.length;lane++)if(lanes[lane].every(x=>seg.endCol<x.startCol||seg.startCol>x.endCol))break;
      if(!lanes[lane])lanes[lane]=[];
      lanes[lane].push({startCol:seg.startCol,endCol:seg.endCol});
      seg.lane=lane;
    }
    result.push({week:w,start:ws,segments,laneCount:lanes.length});
  }
  return result;
}
