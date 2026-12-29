// REC-서버정리 · MTG-첨부녹음전사(S49-2): 서버 정리 작업 규칙(Edge server-job.mjs)·요약 지시문 공용 모듈·화면 지켜보기·DB migration 모양.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as sj from '../supabase/functions/meeting-transcribe/server-job.mjs';
import * as prompt from '../supabase/functions/_shared/meeting-draft-prompt.mjs';
import * as appModel from '../app/meeting-transcript-model.mjs';
import {joinFailText} from '../app/meeting-server-job.mjs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const ID='3f0c8a52-6a1e-4d6b-9b8e-2a6f1c0d9e11',WS='7b1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f',SID='0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

test('job_tick 열쇠: 서버 키로 서명, 작업 id·기한에 묶이고 고정 길이 비교',async()=>{
  const now=1_800_000_000_000,exp=now+60000;
  const sig=await sj.tickSign('server-key',ID,exp);
  assert.match(sig,/^[0-9a-f]{64}$/);
  assert.equal(await sj.tickCheck('server-key',{job_id:ID,exp},sig,now),true);
  assert.equal(await sj.tickCheck('other-key',{job_id:ID,exp},sig,now),false,'다른 키');
  assert.equal(await sj.tickCheck('server-key',{job_id:ID,exp:exp+1},sig,now),false,'기한 바꿈');
  assert.equal(await sj.tickCheck('server-key',{job_id:WS,exp},sig,now),false,'다른 작업');
  assert.equal(await sj.tickCheck('server-key',{job_id:ID,exp},sig,exp+1),false,'기한 지남');
  assert.equal(await sj.tickCheck('server-key',{job_id:ID,exp:now+sj.TICK_TTL_MS*3},await sj.tickSign('server-key',ID,now+sj.TICK_TTL_MS*3),now),false,'너무 먼 기한');
  assert.equal(await sj.tickCheck('server-key',{job_id:ID,exp,x:1},sig,now),false,'다른 칸');
  assert.equal(await sj.tickCheck('',{job_id:ID,exp},sig,now),false,'키 없음');
  assert.equal(await sj.tickCheck('server-key',{job_id:ID,exp},null,now),false,'서명 없음');
});

test('시작 몸통: 녹음(session) 또는 회의자료(document)만, 칸이 정확해야 한다',()=>{
  assert.deepEqual(sj.parseStart({workspace_id:WS,kind:'recording',session_id:SID}),{workspaceId:WS,kind:'recording',sessionId:SID});
  assert.deepEqual(sj.parseStart({workspace_id:WS,kind:'attached',document_id:ID}),{workspaceId:WS,kind:'attached',documentId:ID});
  for(const bad of [null,[],{workspace_id:WS,kind:'recording'},{workspace_id:WS,kind:'recording',session_id:SID,extra:1},{workspace_id:'x',kind:'recording',session_id:SID},
    {workspace_id:WS,kind:'attached',document_id:ID,session_id:SID},{workspace_id:WS,kind:'other',session_id:SID}])assert.equal(sj.parseStart(bad),null,JSON.stringify(bad));
});

test('회의자료 소리 파일 판정(B): 소리 형식·이름, Drive id, 100MB',()=>{
  const ok=sj.audioDocument({file_id:'1AbCdEfGhIjKlMn',file_name:'녹음 2026-11-03 1024 구간1.m4a',mime_type:'audio/mp4',file_size:38365*1024},100*1024*1024);
  assert.deepEqual(ok,{ok:true,fileId:'1AbCdEfGhIjKlMn',name:'녹음 2026-11-03 1024 구간1.m4a'});
  assert.equal(sj.audioDocument({file_id:'1AbCdEfGhIjKlMn',file_name:'회의.pdf',mime_type:'application/pdf'},1e9).code,'bad_type');
  assert.equal(sj.audioDocument({file_id:'1AbCdEfGhIjKlMn',file_name:'a.mp3',file_size:2e9},1e8).code,'too_large');
  assert.equal(sj.audioDocument({file_id:'../x',file_name:'a.mp3'},1e8).code,'not_found');
});

test('구간 → 전사할 조각, 글 합치기 머리 줄(지난 서버 정리 결과 규칙)',()=>{
  const parts=sj.recordingParts([
    {segment_no:2,status:'combined',job_id:WS,duration_sec:1200},{segment_no:1,status:'combined',job_id:ID,duration_sec:3540},
    {segment_no:3,status:'empty'},{segment_no:4,status:'failed',duration_sec:60},
  ]);
  assert.deepEqual(parts.map(p=>[p.no,p.job,p.text]),[[1,ID,null],[2,WS,null],[4,null,'']]);
  assert.equal(sj.partTotal(parts),2);assert.equal(sj.nextPart(parts),0);
  parts[0].text='화자1: 처음';parts[1].text='화자2: 뒤';
  assert.equal(sj.nextPart(parts),-1);assert.equal(sj.doneParts(parts),2);
  assert.match(sj.joinParts(parts),/― 59분부터 ―\n화자2: 뒤/);
  assert.equal(sj.hasWords('― 1시간부터 ―'),false);
  assert.equal(sj.cleanText('a  \r\n\n\n\nb\u0000'),'a\n\nb');
});

// REC-발언자구분(S58-6): 구간이 29분이 되면 구간마다 '화자n:' 줄이 온다. 구간이 바뀌는 자리(번호가 새로 매겨지는 자리)의 머리 줄은 그대로. 글은 모두 지어낸 것.
test('REC-발언자구분: 29분 구간 글 합치기 — 화자 줄은 그대로, 구간이 바뀌는 자리에 머리 줄(화면과 같음)',()=>{
  const SEG=29*60;
  const parts=sj.recordingParts([1,2,3,4].map(no=>({segment_no:no,status:'combined',job_id:no%2?ID:WS,duration_sec:no===4?600:SEG})));
  assert.deepEqual(parts.map(p=>p.seconds),[SEG,SEG,SEG,600]);
  parts[0].text='화자1: 첫 구간 첫 사람\n화자2: 첫 구간 둘째 사람';
  parts[1].text='화자1: 둘째 구간 첫 사람\n화자2: 둘째 구간 둘째 사람\n화자3: 둘째 구간 셋째 사람';
  parts[2].text='구분이 거절돼 통글로 온 구간';          // 400 → 구분 없이 다시 받은 글: 실패가 아니라 통글
  parts[3].text='화자1: 끝 구간';
  const text=sj.joinParts(parts);
  assert.equal(text,[
    '화자1: 첫 구간 첫 사람\n화자2: 첫 구간 둘째 사람',
    '― 29분부터 ―\n화자1: 둘째 구간 첫 사람\n화자2: 둘째 구간 둘째 사람\n화자3: 둘째 구간 셋째 사람',
    '― 58분부터 ―\n구분이 거절돼 통글로 온 구간',
    '― 1시간 27분부터 ―\n화자1: 끝 구간',
  ].join('\n\n'));
  assert.equal(sj.cleanText(text),text,'글 정리가 화자 줄·머리 줄을 바꾸지 않는다');
  // 머리 줄은 구간 사이에만(첫 구간 앞·화자 줄 사이에는 없음), 화자 줄은 줄 머리에서 시작.
  const lines=text.split('\n').filter(Boolean);
  assert.deepEqual(lines.filter(l=>/^―/.test(l)),['― 29분부터 ―','― 58분부터 ―','― 1시간 27분부터 ―']);
  assert.equal(lines.filter(l=>/^화자\d+: /.test(l)).length,6);
  assert.equal(sj.hasWords(text),true);
});

test('REC-발언자구분: 이어서 정리 — 옛 59분 구간(통글)과 새 29분 구간(화자 줄)이 섞여도 끝까지 잇고 머리 줄은 실제 길이로',()=>{
  // 옛 화면이 녹음한 59분 구간 2개 + 새 화면이 이어 녹음한 29분 구간 2개 + 합치기 실패 구간 1개.
  const parts=sj.recordingParts([
    {segment_no:1,status:'combined',job_id:ID,duration_sec:3540},{segment_no:2,status:'combined',job_id:WS,duration_sec:3540},
    {segment_no:3,status:'combined',job_id:ID,duration_sec:1740},{segment_no:4,status:'failed',job_id:null,duration_sec:1740},
    {segment_no:5,status:'combined',job_id:WS,duration_sec:300},
  ]);
  assert.equal(sj.partTotal(parts),4);
  const texts=['옛 구간 통글 하나','옛 구간 통글 둘','화자1: 새 구간\n화자2: 답',null,'화자1: 끝'];
  let steps=0;
  for(let i=sj.nextPart(parts);i>=0;i=sj.nextPart(parts)){parts[i]={...parts[i],text:texts[i]};steps++}
  assert.equal(steps,4);assert.equal(sj.doneParts(parts),4);
  const text=sj.joinParts(parts);
  assert.equal(text,'옛 구간 통글 하나\n\n― 59분부터 ―\n옛 구간 통글 둘\n\n― 1시간 58분부터 ―\n화자1: 새 구간\n화자2: 답\n\n― 2시간 56분부터 ―\n화자1: 끝');
});

test('REC-발언자구분: 요약 지시문은 화자 번호를 쓰라고 하지 않고, 참석자에서는 번호를 빼라고 한다(지금 규칙 그대로)',()=>{
  const transcript='화자1: 일정을 정합시다.\n화자2: 금요일로 하죠.\n\n― 29분부터 ―\n화자1: 자료는 제가 돌리겠습니다.';
  const meeting={title:'가상 회의',meeting_at:'2026-11-11T14:00',location:'',attendee_count:null};
  for(const stage of [{kind:'',no:0,count:0},{kind:'part',no:1,count:2},{kind:'merge',no:0,count:2}]){
    const text=prompt.meetingDraftPrompt({meeting,names:'',projectContext:'',materialText:'',transcript,stage});
    assert.ok(text.includes(transcript),'전문은 그대로 넘긴다(머리 줄·화자 줄 포함)');
    // 참석자: 이름으로 확인되는 사람만, 번호는 뺀다.
    assert.match(text,/원문에서 이름으로 확인되는 참석자만 attendees에 이름으로 적고\(화자1·참석자 1 같은 번호는 빼고\)/);
    // 전문과 그 한 줄을 뺀 나머지 지시문에는 '화자'가 없다: 요약·할 일에 화자 번호를 쓰라는 말이 없다.
    const rule=text.replace(transcript,'').replace('(화자1·참석자 1 같은 번호는 빼고)','');
    assert.doesNotMatch(rule,/화자|speaker/i);
    // 담당자가 이름으로 분명하지 않으면 [확인 필요](화자 번호를 담당자로 쓰지 않게 하는 지금 규칙).
    assert.match(text,/실행과제별 담당자와 YYYY-MM-DD 기한, 불명확하면 \[확인 필요\]/);
  }
  for(const tone of ['','개조식으로 쓴다.']){
    const dev=prompt.meetingDraftDeveloper(tone);
    assert.doesNotMatch(dev,/화자|speaker/i);
    assert.match(dev,/담당자·기한이 명확하지 않으면 반드시 \[확인 필요\]로 표시한다/);
  }
  // MULTI-다른담당자맞춤 ⑤·S67-51: 고정 소속·직책 없이 맡긴 사람 프로필 소속·직책(비면 업종 없는 '업무 담당자'), 칸마다 한 줄·40자.
  assert.match(prompt.meetingDraftDeveloper(''),/^당신은 복둥닷컴에서 업무 담당자의 업무를 지원하는 회의결과 정리 AI다/);
  assert.match(prompt.meetingDraftDeveloper('',prompt.ownerRole('가상팀 가상직책')),/^당신은 복둥닷컴에서 가상팀 가상직책의 업무를/);
  assert.match(prompt.meetingDraftDeveloper('',prompt.ownerRole('가상직책','가상 단체')),/^당신은 복둥닷컴에서 가상 단체 가상직책의 업무를/);
  assert.equal(prompt.ownerRole('','가상 단체'),'가상 단체 업무 담당자');
  assert.equal(prompt.ownerRole('  '),'업무 담당자');assert.equal(prompt.ownerRole(null),'업무 담당자');assert.equal(prompt.ownerRole(null,42),'업무 담당자');
  assert.ok(!prompt.ownerRole('가\n나'+'다'.repeat(80),'라\n마').includes('\n'));assert.equal([...prompt.ownerRole('다'.repeat(80))].length,40);
  assert.doesNotMatch(prompt.meetingDraftDeveloper(''),/노동조합|노조/);
  // 조각 요약을 합칠 때 쓰는 글도 화자 번호를 만들어 넣지 않는다(요약에 없으면 없다).
  const draft=prompt.normalizeDraft({decisions:'일정 확정',information:'자료 공유',actions:[{task:'자료 돌리기',assignee:'[확인 필요]',due:''}],meeting_date:'',attendees:['김가상']});
  assert.doesNotMatch(prompt.partsText([draft,draft]),/화자/);
  assert.equal(draft.actions[0].assignee,'');
  // 긴 전문을 나눌 때 화자 줄·머리 줄은 줄 단위로 그대로 남는다(줄 가운데에서 자르지 않음).
  const long=Array.from({length:60},(_,k)=>(k?`― ${k*29}분부터 ―\n`:'')+Array.from({length:40},(_,i)=>`화자${i%3+1}: ${'가'.repeat(14)} ${k}-${i}`).join('\n')).join('\n\n');
  const pieces=prompt.splitTranscript(long);
  assert.ok(pieces.length>1);
  for(const piece of pieces)for(const line of piece.split('\n').filter(Boolean))assert.match(line,/^(화자[123]: 가{14} \d+-\d+|― \d+분부터 ―)$/);
  assert.deepEqual(pieces,appModel.splitTranscript(long),'Edge 사본 = 화면 나누기');
});

test('요약 계획: 3만 자까지 한 번, 넘으면 조각마다 + 합치기(화면과 같은 나누기)',()=>{
  assert.deepEqual(sj.summaryPlan('짧은 회의',[]).kind,'one');
  const long=Array.from({length:4000},(_,i)=>`화자${i%3+1}: ${'가'.repeat(15)} ${i}`).join('\n');
  assert.ok(long.length>30000);
  assert.deepEqual(prompt.splitTranscript(long),appModel.splitTranscript(long),'Edge 사본 = 화면 나누기');
  const plan=sj.summaryPlan(long,[]);
  assert.equal(plan.kind,'part');assert.equal(plan.total,plan.pieces.length+1);assert.equal(plan.next,0);
  assert.equal(sj.summaryPlan(long,new Array(plan.pieces.length).fill(null)).kind,'merge');
  const raw={decisions:'1. 집행 확정',information:'- 경과 공유',actions:[{task:'자료 정리',assignee:'[확인 필요]',due:'2026-11-10'}],meeting_date:'2026-11-03',attendees:['김','화자1 [확인 필요]']};
  const a=prompt.normalizeDraft(raw),b=appModel.normalizeDraft({draft:raw});
  assert.deepEqual(a,b,'Edge 정리 = 화면 정리');
  assert.equal(prompt.partsText([a,a]),appModel.partsText([b,b]),'합치기 재료 글이 같다');
  assert.equal(prompt.normalizeDraft({decisions:'',information:'',actions:[],attendees:[]}),null);
});

test('REC-정리멈춤반복: 끊긴 단계 알아보기 — 기한 지난 잡기가 남아 있으면 한 번은 다시, 같은 단계에서 또 끊기면 step_cut',()=>{
  const now=Date.parse('2026-11-09T04:30:00Z');
  const past=new Date(now-60000).toISOString(),future=new Date(now+60000).toISOString();
  assert.deepEqual(sj.leaseTake({status:'queued',lease_until:null},now),{ok:true,cut:0},'정상: 앞 단계가 잡기를 비우고 끝남');
  assert.equal(sj.leaseTake({status:'running',lease_until:future},now).ok,false,'다른 실행이 잡고 있음');
  assert.equal(sj.leaseTake({status:'failed',lease_until:null},now).ok,false);
  assert.equal(sj.leaseTake({status:'done',lease_until:null},now).ok,false);
  assert.deepEqual(sj.leaseTake({status:'running',lease_until:past,error_code:null},now),{ok:true,cut:1},'처음 끊김: 한 번 더');
  assert.deepEqual(sj.leaseTake({status:'running',lease_until:past,error_code:'step_cut'},now),{ok:true,cut:sj.MAX_STEP_CUTS},'두 번째 끊김: 실패');
  // 서버 코드에 실제로 쓰였는지(잡기 조건·실패 코드).
  const src=read('supabase/functions/meeting-transcribe/index.ts');
  assert.match(src,/leaseTake\(before, now\.getTime\(\)\)/);
  assert.match(src,/if \(take\.cut >= 2\) throw new Fail\(job\.stage === 'summary' \? 'draft_step_cut' : 'step_cut'\)/);
  assert.match(src,/q\.eq\('lease_until', before\.lease_until\) : q\.is\('lease_until', null\)/,'읽은 잡기 그대로일 때만 바꿈(동시에 두 번 와도 한 번)');
});

test('REC-정리멈춤반복: 끊긴 앞 실행이 남긴 구간 \'진행 중\'은 넘겨받는다(전엔 15분 안이라 busy로 실패)',()=>{
  const now=Date.parse('2026-11-09T04:30:00Z');
  const ago=ms=>new Date(now-ms).toISOString();
  assert.equal(sj.segmentRun({status:'done'},now),'free');
  assert.equal(sj.segmentRun({status:'running',started_at:ago(30000)},now),'busy','막 시작한 실행은 그대로');
  // 서버 정리는 앞 잡기(9분)가 지난 뒤에만 같은 단계를 다시 잡는다: 그때 남은 '진행 중'은 끊긴 흔적.
  assert.ok(sj.SEGMENT_DEAD_MS<sj.LEASE_MS);
  assert.equal(sj.segmentRun({status:'running',started_at:ago(sj.LEASE_MS)},now),'dead');
  assert.equal(sj.segmentRun({status:'running',started_at:ago(10*60000)},now),'dead','15분이 안 됐어도 넘겨받음');
  assert.equal(sj.segmentRun({status:'running'},now),'dead','시각 모름');
  const src=read('supabase/functions/meeting-transcribe/index.ts');
  const body=src.slice(src.indexOf('async function transcribeSegment('),src.indexOf('async function transcribeFile('));
  assert.match(body,/segmentRun\(job, now\.getTime\(\)\)/);
  assert.doesNotMatch(body,/isStale/,'서버 정리 구간 전사는 15분 기준을 쓰지 않는다');
});

test('REC-정리멈춤반복: 요약 답이 잘리면(draft_cut) 조각을 반으로 나눠 요약하고, 한 조각 회의는 두 반쪽을 합친다',()=>{
  assert.deepEqual(sj.draftResult({status:'completed'}),{code:'',why:'completed'});
  assert.equal(sj.draftResult({status:'incomplete',incomplete_details:{reason:'max_output_tokens'}}).code,'draft_cut');
  assert.equal(sj.draftResult({status:'incomplete',incomplete_details:{reason:'content_filter'}}).code,'draft_failed');
  assert.equal(sj.draftResult({status:'failed'}).code,'draft_failed');
  assert.equal(sj.draftResult(null).code,'draft_failed');
  assert.equal(sj.draftResult({status:'incomplete',incomplete_details:{reason:'비밀 <글>'}}).why,'incomplete:-','로그에는 이유 이름만');
  // 반으로 나누기: 줄바꿈에서, 너무 짧으면 나누지 않음.
  assert.equal(sj.halves('짧은 글'),null);
  const text=Array.from({length:600},(_,i)=>`화자${i%2+1}: ${'나'.repeat(20)} ${i}`).join('\n');
  const [a,b]=sj.halves(text);
  assert.ok(a.length>sj.MIN_HALF_CHARS&&b.length>sj.MIN_HALF_CHARS);
  assert.equal(`${a}\n${b}`,text,'글이 빠지거나 겹치지 않음');
  assert.ok(Math.abs(a.length-b.length)<200);
  assert.ok(sj.halves('가'.repeat(5000)),'줄바꿈이 없어도 가운데에서');
  // 두 반쪽 요약 잇기(합치기 단계 AI가 겹침 정리).
  const d1={decisions:'결정1',information:'정보1',actions:[{task:'일1',assignee:'',due:''}],attendees:['김'],meetingDate:''};
  const d2={decisions:'결정2',information:'',actions:[{task:'일2',assignee:'이',due:'2026-11-10'}],attendees:['김','이'],meetingDate:'2026-11-09'};
  assert.deepEqual(sj.combineDrafts([d1,null,d2]),{decisions:'결정1\n결정2',information:'정보1',actions:[...d1.actions,...d2.actions],attendees:['김','이'],meetingDate:'2026-11-09'});
  assert.equal(sj.combineDrafts([null]),null);
  // 한 조각 회의가 잘려 반쪽 요약 둘을 남겼으면 다음 단계는 합치기.
  assert.equal(sj.summaryPlan('짧은 회의',[d1]).kind,'one');
  const merge=sj.summaryPlan('짧은 회의',[d1,d2]);
  assert.deepEqual([merge.kind,merge.count,merge.total],['merge',2,3]);
  const long=Array.from({length:4000},(_,i)=>`화자${i%3+1}: ${'가'.repeat(15)} ${i}`).join('\n');
  const p=sj.summaryPlan(long,[]);assert.equal(p.count,p.pieces.length);
  const src=read('supabase/functions/meeting-transcribe/index.ts');
  assert.match(src,/const result = draftResult\(d\);/);
  // 한 단계에 AI 요청 한 번(REC-정리멈춤반복-긴구간): 잘리면 반 나눔 표시를 남기고 다음 단계들이 반씩 한다.
  assert.doesNotMatch(src,/async function draftPiece\(/);
  assert.doesNotMatch(src,/serverDraft\(job, h\[[01]\]/);
  assert.match(src,/summary_parts: \[halfMark\(\)\]/);
});

test('요약 지시문은 한 곳: meeting-ai-draft와 서버 정리가 같은 모듈을 쓴다',()=>{
  const draft=read('supabase/functions/meeting-ai-draft/index.ts'),server=read('supabase/functions/meeting-transcribe/index.ts');
  for(const src of [draft,server]){
    assert.match(src,/from '\.\.\/_shared\/meeting-draft-prompt\.mjs'/);
    assert.match(src,/meetingDraftDeveloper\(AI_TONE_RULE, ?(role\)|ownerRole\()/); // MULTI-다른담당자맞춤 ⑤: 맡긴 사람 직책
    assert.match(src,/meetingDraftPrompt\(\{/);assert.match(src,/meetingDraftRequest\(\{/);
    assert.doesNotMatch(src,/회의결과 정리 AI다/,'지시문 원문은 공용 모듈에만');
  }
  assert.match(read('supabase/functions/_shared/meeting-draft-prompt.mjs'),/회의결과 정리 AI다/);
  const req=prompt.meetingDraftRequest({model:'m',maxOutput:9000,headroom:1500,developer:'d',prompt:'p'});
  assert.equal(req.max_output_tokens,3500+1500);assert.equal(req.store,false);assert.equal(req.text.format.strict,true);
});

test('Edge: job_tick은 로그인 확인보다 먼저 가르고 HMAC만 받는다, 작업 표 쓰기는 정한 칸·지우기 없음',()=>{
  const src=read('supabase/functions/meeting-transcribe/index.ts');
  const tick=src.indexOf("if (action === 'job_tick') return await jobTick(req);"),user=src.indexOf('const user = await userOf(req);',src.indexOf('Deno.serve('));
  assert.ok(tick>0&&user>tick,'job_tick 가름이 userOf보다 앞');
  assert.match(src,/tickCheck\(SERVICE, body, req\.headers\.get\(TICK_HEADER\), Date\.now\(\)\)\)\) return json\(\{ ok: false \}, 401\)/);
  assert.match(src,/Authorization: `Bearer \$\{ANON\}`/,'게이트는 anon 열쇠로 지나고 코드가 HMAC 확인');
  assert.doesNotMatch(src,/from\(SERVER_JOB_TABLE\)\.delete/);
  // CORS 허용 머리에 열쇠 머리가 없다(브라우저는 보낼 수 없음).
  assert.doesNotMatch(src.match(/'Access-Control-Allow-Headers': '[^']*'/)[0],/x-meeting-job-tick/);
  // 회의·회의자료는 부른 사람 로그인으로만 읽는다.
  assert.match(src,/userDb\.from\('app_documents'\)\.select\('id,workspace_id,meeting_id,file_id/);
  for(const a of ['job_read','job_list','job_opened','job_discard','job_restore'])assert.ok(src.includes(`action === '${a}'`),a);
  // S61-5 REC-전사삭제: 정리 시작·다시는 입구에서 transcribe_off(410)로만 답한다(함수 본문은 남아 있지만 부르는 곳이 없다).
  for(const a of ['job_start','job_retry'])assert.ok(!src.includes(`action === '${a}'`),a);
  assert.match(src,/const TRANSCRIBE_OFF_ACTIONS = new Set\(\['upload', 'transcribe', 'job_start', 'job_retry'\]\);/);
  // 같은 파일 두 번이면 앞 결과 재사용(AI 비용 없음).
  assert.match(src,/eq\('source_md5', md5\)\.eq\('status', 'done'\)/);
});

test('DB migration: 새 표 1개, owner 읽기만, anon·PUBLIC 없음, service_role 지우기 없음, 짝 파일 5개',()=>{
  const sql=read('supabase/migrations/20261103170000_meeting_server_jobs.sql');
  assert.match(sql,/^begin;/);assert.match(sql.trim(),/commit;$/);
  assert.match(sql,/revoke all on table public\.app_meeting_server_jobs from public, anon, authenticated, service_role;/);
  assert.match(sql,/grant select on table public\.app_meeting_server_jobs to authenticated;/);
  assert.doesNotMatch(sql,/grant[^;]*(delete|truncate)[^;]*app_meeting_server_jobs/i);
  assert.doesNotMatch(sql,/to anon|to public/i);
  assert.match(sql,/for select to authenticated\s+using \(private\.app_is_workspace_owner\(workspace_id\)\)/);
  assert.match(sql,/values \('20261103170000', 'meeting_server_jobs'/);
  for(const ext of ['precheck.sql','snapshot.sql','postcheck.sql','rollback.sql','summary.md'])assert.ok(read(`docs/20261103170000_meeting_server_jobs.${ext}`).length>50,ext);
  // 서버가 쓰는 칸 = 표 칸(이름 틀림 막기)
  for(const col of sj.SERVER_JOB_COLUMNS.split(','))assert.match(sql,new RegExp(`\\n  ${col} `),col);
});

// V93-RM1(2026-12-09 사용자 결정 '올린 녹음 파일을 글로 바꾸는 기능도 같이 지워'): 녹음 정리(전사) 작업을 지켜보던 화면 순서(watchServerJob·
// progressNote·STAGE_STEP·띠 글·requestFail)는 지웠다. 없음 확인은 tests/recording-removed.test.mjs. 아래 서버(Edge) 규칙은 함수가 남아 있어 그대로 본다.
test('끝 알림은 내 폰 알림 설정을 따른다(회의 요약 끔·조용한 시간)',()=>{
  const at=h=>Date.UTC(2026,10,3,h-9,30); // 서울 h시 30분
  assert.equal(sj.pushDecision(null,at(14)),'send');
  assert.equal(sj.pushDecision(null,at(23)),'held_quiet');
  assert.equal(sj.pushDecision(null,at(6)),'held_quiet');
  assert.equal(sj.pushDecision({kinds:{meeting_done:false}},at(14)),'skipped_off');
  assert.equal(sj.pushDecision({quiet:{from:'12:00',to:'13:00'}},at(12)),'held_quiet');
  assert.equal(sj.pushDecision({quiet:{from:'12:00',to:'13:00'}},at(23)),'send');
});

// S61-5 REC-전사삭제: 회의자료 소리 파일 ⋯ [녹음 글로 옮기고 요약하기]와 그 결과를 [수정] 창에 넣는 길은 지금은 없다.
test('지금은 없음: 회의자료 소리 파일 ⋯에 전사·요약 항목이 없다(녹음 띠는 V93-RM1에 파일째 지움)',()=>{
  const detail=read('app/meeting-round-detail.js'),cols=read('app/meeting-columns.js');
  assert.match(cols,/export function fileMoreHtml\(d,name=d\?\.file_name\|\|d\?\.title\|\|'파일',extra='',rename='',own=\{\}\)/); // FILE-이름고치기연필먹통: [이름 수정] 속성
  assert.match(detail,/\$\{fileMoreHtml\(d,name,'',mrdRename\(d\),mrdFileOwn\(d,name\)\)\}/); // FILE-첨부삭제 결정 3: 같은 ⋯ 안 [빼기]·[삭제]
  for(const gone of ['data-mrd-transcribe','녹음 글로 옮기고 요약하기','mrdFillTranscript','fillTranscript','transcribeAttached'])assert.ok(!detail.includes(gone),gone);
});

test('서버가 남길 수 있는 실패 코드는 모두 잇기·합치기 실패 글(joinFailText)이 있고, 그 밖 문구는 표에 없는 이유에만',async()=>{
  const {MESSAGES}=await import('../supabase/functions/meeting-transcribe/model.mjs');
  const generic=joinFailText('__unknown__');
  assert.match(generic,/보고는 그대로예요/);
  // 요청 모양·서버 안 오류(작업 행에는 남지 않거나 원인을 모름)만 그 밖 문구를 쓴다.
  const requestOnly=new Set(['bad_request','failed','jobs_unavailable']);
  for(const code of Object.keys(MESSAGES)){
    if(requestOnly.has(code))continue;
    assert.notEqual(joinFailText(code),generic,`${code} 글 없음`);
  }
  // 알림 줄은 두 줄까지: 글이 너무 길지 않게.
  for(const code of [...Object.keys(MESSAGES),'interrupted','step_cut','draft_cut'])assert.ok(joinFailText(code).length<=70,`${code} ${joinFailText(code).length}자`);
});

// REC-한회의로잇기 PR-2(설계 docs/design/rec-join.md 3-1절): 잇기 작업도 서버 정리 작업과 같은 단계 돌리기(runStep)를 쓴다. 흐름 시험은 tests/meeting-join-job.test.mjs.
test('REC-한회의로잇기: 단계 돌리기를 두 표가 함께 쓴다 — 서버 정리 작업 길은 그대로, 새 실패 코드는 화면 문구가 있다',async()=>{
  const src=read('supabase/functions/meeting-transcribe/index.ts');
  // 서버 정리 작업을 부르는 곳은 표·tick을 넘기지 않는다(기본값 = 지금 그대로).
  for(const call of ['inBackground(runStep(data.id));','inBackground(runStep(row.id));','inBackground(runStep(body.job_id as string));'])assert.ok(src.includes(call),call);
  // S61-5 REC-전사삭제: 읽기(job_read·job_list)는 멈춘 작업을 다시 깨우지 않고, 서버 정리('job') 단계는 transcribe_off로 멈춘다.
  for(const gone of ['inBackground(runStep(job.id));','inBackground(runStep(j.id));','needsKick('])assert.ok(!src.includes(gone),gone);
  assert.match(src,/if \(kind === 'job'\) throw new Fail\('transcribe_off'\);/);
  assert.match(src,/async function runStep\(id: string, kind: StepKind = 'job'\)/);
  assert.match(src,/async function kickTick\(id: string, kind: StepKind = 'job'\)/);
  assert.match(src,/job: \{ table: SERVER_JOB_TABLE, columns: SERVER_JOB_COLUMNS, action: 'job_tick' \}/);
  assert.match(src,/join: \{ table: JOIN_JOB_TABLE, columns: JOIN_STEP_COLUMNS, action: JOIN_TICK_ACTION \}/);
  // job_tick 서명은 예전과 같은 값(머리글자 meeting-job-tick) — 배포 사이에 걸친 tick이 끊기지 않는다. join_tick은 다른 머리글자.
  const {createHmac}=await import('node:crypto');
  const exp=1_800_000_060_000,sign=head=>createHmac('sha256',`${head}:server-key`).update(`${ID}.${exp}`).digest('hex');
  assert.equal(await sj.tickSign('server-key',ID,exp),sign('meeting-job-tick'));
  assert.equal(await sj.tickSign('server-key',ID,exp,'join'),sign('meeting-join-tick'));
  // 잇기 작업이 남기는 새 실패 코드도 서버 코드 목록·화면 문구 표에 같이 있다(녹음 정리 문구와 섞이지 않는다).
  const {MESSAGES}=await import('../supabase/functions/meeting-transcribe/model.mjs');
  const generic=joinFailText('__unknown__');
  for(const code of ['report_changed','report_gone','source_changed','source_gone','already_joined','no_first_transcript','bad_target','not_applied','text_too_long']){
    assert.ok(MESSAGES[code],code);assert.notEqual(joinFailText(code),generic,code);
    assert.doesNotMatch(joinFailText(code),/소리는 Drive에 남아 있어요/,code);
  }
  assert.match(joinFailText('report_changed'),/\[다시\]/);
});

// REC-정리상태확인못함(S60-3): 서버 거절 답의 글로 이유 코드를 되찾는다(지금은 잇기·합치기가 쓴다).
test('REC-정리상태확인못함: 서버 글 표는 Edge MESSAGES와 글자 그대로 같고, 거절 답(status·서버 글)에서 code를 되찾는다',async()=>{
  const {MESSAGES,STATUS}=await import('../supabase/functions/meeting-transcribe/model.mjs');
  const {SERVER_TEXT,serverErrorCode}=await import('../app/meeting-server-job.mjs');
  assert.deepEqual({...SERVER_TEXT},{...MESSAGES},'서버 MESSAGES에 코드를 더하면 화면 표에도 더한다');
  const err=code=>({status:STATUS[code],code:`http_${STATUS[code]}`,message:MESSAGES[code]});
  for(const code of Object.keys(MESSAGES))assert.equal(serverErrorCode(err(code)),code,code);
  assert.equal(serverErrorCode({status:401,code:'http_401',message:'?'}),'session_required');
  assert.equal(serverErrorCode({code:'network_error',status:0}),'network_error');
});

// 녹음 띠·폰 녹음은 V93-RM1(2026-12-09 사용자 결정 '녹음 기능 전체 삭제')에 파일째 지웠다. 보고 합치기의 잇는 중 줄은 그대로 연결이 돌아오면 다시 본다.
test('합치는 중 줄은 연결이 돌아오면 다시 본다',()=>{
  const join=read('app/meeting-join.js');
  assert.match(join,/window\.addEventListener\('online',rewatch\)/,'잇는 중 줄도 연결이 돌아오면 다시 본다');
});
