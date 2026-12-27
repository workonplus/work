import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeGoogle,eventSort,segmentWeeks} from '../app/calendar-layout-model.mjs';
import {seoulDayStart,addSeoulDays} from '../app/meeting-time.js';
// CALBLK ①(요청 4349): 달력 월 보기 계산(일정 값 고르기·차례·막대 자리). 일정 화면과 노트 달력 블록이 함께 쓴다.
const ev=(id,start,end)=>normalizeGoogle({id,calendarId:'c',title:id,start,end},{});
const range=(day,weeks)=>({start:seoulDayStart(day),weeks});
const places=week=>Object.fromEntries(week.segments.map(s=>[s.ev.id,[s.lane,s.startCol,s.endCol]]));
// 2026-12-06(일)부터 두 주.
const LIST=()=>[
  ev('하루종일','2026-12-08','2026-12-09'),
  ev('사흘','2026-12-08','2026-12-11'),
  ev('이틀','2026-12-08','2026-12-10'),
  ev('주넘김','2026-12-11','2026-12-15'),
  ev('아침','2026-12-08T09:00:00+09:00','2026-12-08T10:00:00+09:00'),
  ev('저녁','2026-12-08T19:00:00+09:00','2026-12-08T20:00:00+09:00')
];

for(const tz of ['Asia/Seoul','Europe/Rome','America/Los_Angeles'])test(`막대 자리: 여러 날이 먼저(긴 것부터), 그다음 종일·시각 차례 ${tz}`,()=>{
  const previous=process.env.TZ;process.env.TZ=tz;
  try{
    const [first,second]=segmentWeeks(LIST(),range('2026-12-06',2));
    assert.deepEqual(places(first),{'사흘':[0,2,4],'이틀':[1,2,3],'주넘김':[0,5,6],'하루종일':[2,2,2],'아침':[3,2,2],'저녁':[4,2,2]});
    assert.equal(first.laneCount,5);
    assert.deepEqual(places(second),{'주넘김':[0,0,1]});
    const over=first.segments.find(s=>s.ev.id==='주넘김'),rest=second.segments[0];
    assert.deepEqual([over.continuesLeft,over.continuesRight,rest.continuesLeft,rest.continuesRight],[false,true,true,false]);
  }finally{if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous}
});

test('한 주만 그려도 월 보기의 그 주와 같은 결과다',()=>{
  const month=segmentWeeks(LIST(),range('2026-11-29',5));
  month.forEach((week,i)=>{
    const [one]=segmentWeeks(LIST(),{start:addSeoulDays(seoulDayStart('2026-11-29'),i*7),weeks:1});
    assert.deepEqual({...one,week:i},week);
  });
});

test('넣은 차례가 달라도 자리가 같고, 받은 목록을 바꾸지 않는다',()=>{
  const list=LIST(),before=list.map(e=>e.id),a=places(segmentWeeks(list,range('2026-12-06',1))[0]);
  assert.deepEqual(list.map(e=>e.id),before);
  assert.deepEqual(places(segmentWeeks(LIST().reverse(),range('2026-12-06',1))[0]),a);
});

test('끝나는 때: 종일은 전날까지, 자정에 끝나면 전날까지, 자정을 넘기면 이틀',()=>{
  const [w]=segmentWeeks([
    ev('종일','2026-12-07','2026-12-08'),
    ev('자정까지','2026-12-07T20:00:00+09:00','2026-12-08T00:00:00+09:00'),
    ev('넘김','2026-12-07T23:00:00+09:00','2026-12-08T01:00:00+09:00'),
    ev('끝없음','2026-12-07T10:00:00+09:00',null)
  ],range('2026-12-06',1));
  const p=places(w);
  assert.deepEqual([p['종일'].slice(1),p['자정까지'].slice(1),p['넘김'].slice(1),p['끝없음'].slice(1)],[[1,1],[1,1],[1,2],[1,1]]);
});

test('차례: 일정 다음 할 일, 종일 다음 시각',()=>{
  const at=(source,title,allDay,h)=>({source,title,allDay,start:new Date(`2026-12-08T${h}:00:00+09:00`),end:new Date(`2026-12-08T${h}:00:00+09:00`)});
  const sorted=[at('task','할 일',true,'00'),at('google','늦음',false,'18'),at('google','이름 나',false,'09'),at('google','이름 가',false,'09'),at('google','종일',true,'00')].sort(eventSort);
  assert.deepEqual(sorted.map(e=>e.title),['종일','이름 가','이름 나','늦음','할 일']);
});

test('월 보기는 이 모듈을 부르고 같은 계산을 따로 두지 않는다',()=>{
  const view=readFileSync(new URL('../app/calendar-month-view.js',import.meta.url),'utf8');
  assert.match(view,/from '\.\/calendar-layout-model\.mjs'/);
  assert.doesNotMatch(view,/function (segmentWeeks|eventSort|normalizeGoogle)\(/);
  const model=readFileSync(new URL('../app/calendar-layout-model.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(model,/\b(document|window|globalThis)\b/);
});
