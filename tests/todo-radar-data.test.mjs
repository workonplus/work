import test from 'node:test';
import assert from 'node:assert/strict';

// JOURNAL-챙길것 1단계 / AI-서버연동 S5: the screen side (app/todo-radar-data.js). Synthetic IDs and text only.
const mod=await import('../app/todo-radar-data.js');
const id=n=>`c0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const row=(over={})=>({id:id(1),kind:'request',summary:'A 사업장 자료 회신.',due:null,source_kind:'basket',source_id:id(2),source_day:'2026-10-21',evidence:'근거',project_id:null,organization_id:null,status:'open',task_id:null,created_at:'2026-10-21T01:00:00Z',decided_at:null,...over});
function fakeRt({api,epoch=1}={}){
  const calls=[];
  return {calls,rt:{config:{url:'https://fixture.invalid',key:'anon-fixture'},context:{read:()=>({user:{id:'u'},workspace:{id:'w'}})},
    session:{ensure:async()=>true,read:()=>({access_token:'token-fixture'}),epoch:()=>epoch},
    api:async(path,opts={})=>{calls.push({path,opts});return api(path,opts);}}};
}
const reply=(status,body)=>async()=>new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});

// RADAR-AI없앰(2026-12-12 사용자 결정): 화면은 서버 찾기(ai-assist kind=todo_radar)를 더 부르지 않는다 — 찾기 함수가 없고,
// 앱 어느 화면 코드도 그 kind를 보내지 않는다. 이미 쌓인 후보 줄 읽기·처리는 그대로(아래 시험들).
test('RADAR-AI없앰: no screen asks the server to find (no findTodos / findMeetingTodos, no kind todo_radar in app code)',async()=>{
  assert.equal(mod.findTodos,undefined);assert.equal(mod.findMeetingTodos,undefined);
  const {readdir,readFile}=await import('node:fs/promises');
  const dir=new URL('../app/',import.meta.url);
  const files=(await readdir(dir)).filter(n=>/\.(js|mjs|html)$/.test(n));
  const hits=[];
  for(const n of files){const text=await readFile(new URL(n,dir),'utf8');if(/kind\s*:\s*['"]todo_radar['"]|autoFindToday|radarFindAgain/.test(text))hits.push(n);}
  assert.deepEqual(hits,[]);
});

test('reads use owner workspace, only open rows on home, and hide quietly when the table is missing',async()=>{
  const {rt,calls}=fakeRt({api:async()=>[row(),{...row(),id:'x'},row({id:id(9),kind:'promise'})]});
  const open=await mod.readOpenCandidates(rt);
  assert.deepEqual(open.rows.map(r=>r.id),[id(1)],'malformed rows are skipped, never rendered raw');
  assert.match(calls[0].path,/^\/rest\/v1\/app_todo_candidates\?workspace_id=eq\.w&status=eq\.open&/);
  const week=await mod.readWeekCandidates('2026-10-19','2026-10-25',rt);assert.equal(week.ok,true);
  assert.match(calls[1].path,/source_day=gte\.2026-10-19&source_day=lte\.2026-10-25/);
  const err=Object.assign(new Error('Could not find the table public.app_todo_candidates in the schema cache'),{status:404});
  const {rt:gone}=fakeRt({api:async()=>{throw err;}});
  assert.deepEqual(await mod.readOpenCandidates(gone),{missing:true});
  const {rt:down}=fakeRt({api:async()=>{throw Object.assign(new Error('x'),{status:500});}});
  assert.deepEqual(await mod.readOpenCandidates(down),{ok:false});
});

test('[무시] and [되돌리기] are guarded by the current status',async()=>{
  const {rt,calls}=fakeRt({api:async(path,opts)=>[{id:id(1),status:opts.body.status}]});
  assert.equal(await mod.dismissCandidate(id(1),rt,new Date('2026-10-21T02:00:00Z')),true);
  assert.match(calls[0].path,/id=eq\.c0000000-0000-4000-8000-000000000001&workspace_id=eq\.w&status=eq\.open/);
  assert.deepEqual(calls[0].opts.body,{status:'dismissed',decided_at:'2026-10-21T02:00:00.000Z'});
  assert.equal(await mod.reopenCandidate(id(1),rt),true);
  assert.match(calls[1].path,/status=eq\.dismissed/);assert.deepEqual(calls[1].opts.body,{status:'open',decided_at:null});
  const {rt:none}=fakeRt({api:async()=>[]});assert.equal(await mod.dismissCandidate(id(1),none),false,'already handled elsewhere');
});

test('[할 일로] uses the existing Google task create once, links the source place, then marks the candidate',async()=>{
  const c=row({source_kind:'meeting',source_id:id(5),project_id:id(6),organization_id:id(7)});
  const {rt,calls}=fakeRt({api:async(path,opts)=>path.includes('google-tasks')?{ok:true,task:{id:'g1',taskListId:'@default',title:opts.body.title}}:[{id:c.id,status:'tasked'}]});
  const r=await mod.candidateToTask(c,{title:'  자료 회신  ',due:'2026-10-24'},{rt});
  assert.equal(r.status,'done');assert.equal(r.task.id,'g1');
  assert.equal(calls[0].path,'/functions/v1/google-tasks?action=create');
  assert.deepEqual(calls[0].opts.body,{action:'create',task_id:null,title:'자료 회신',notes:'',due:'2026-10-24',links:[{project_id:id(6)},{organization_id:id(7)},{meeting_id:id(5)}]});
  assert.equal(calls[0].opts.expectedSessionEpoch,1);
  assert.match(calls[1].path,/status=eq\.open/);assert.equal(calls[1].opts.body.status,'tasked');assert.equal(calls[1].opts.body.task_id,'g1');
  // TODO-이미함·환류: then one result row (tasked, with the edited title because it differs from the suggestion).
  assert.equal(calls[2].path,'/rest/v1/app_todo_feedback?select=id');assert.equal(calls[2].opts.body.outcome,'tasked');assert.equal(calls[2].opts.body.edited,'자료 회신');
  assert.equal(calls.length,3,'a meeting source writes nothing else');
});

test('[할 일로] from an update also lists the task on that update (existing metadata.tasks path)',async()=>{
  const c=row();
  const {rt,calls}=fakeRt({api:async(path,opts)=>{
    if(path.includes('google-tasks'))return {ok:true,task:{id:'g2',taskListId:'@default',title:'자료 회신'}};
    if(path.includes('app_todo_candidates'))return [{id:c.id,status:'tasked'}];
    if(opts.method==='PATCH')return [{id:c.source_id,updated_at:'u',metadata:opts.body.metadata}];
    return [{id:c.source_id,updated_at:'u',metadata:{}}];
  }});
  const r=await mod.candidateToTask(c,{title:'자료 회신',due:''},{rt});
  assert.equal(r.status,'done');assert.equal(r.recorded,true);
  assert.ok(calls.some(x=>x.path.startsWith('/rest/v1/app_notes?id=eq.'+c.source_id)&&x.opts.method==='PATCH'));
});

test('[할 일로] never creates twice: lost answer is unknown, server refusal is failed, mark failure is reported',async()=>{
  const c=row({source_kind:'note'});
  {const {rt,calls}=fakeRt({api:async()=>{throw new TypeError('network');}});
   assert.equal((await mod.candidateToTask(c,{title:'x'},{rt})).status,'unknown');assert.equal(calls.length,1);}
  {const {rt}=fakeRt({api:async()=>{throw Object.assign(new Error('x'),{status:401});}});
   const r=await mod.candidateToTask(c,{title:'x'},{rt});assert.equal(r.status,'failed');assert.equal(r.code,'session_required');}
  {const {rt}=fakeRt({api:async path=>path.includes('google-tasks')?{ok:true,task:{id:'g3'}}:[]});
   const r=await mod.candidateToTask(c,{title:'x'},{rt});assert.equal(r.status,'marked_failed');assert.equal(r.task.id,'g3');}
});

test('draft check, decision 5 title filter, and the ledger text for a counterpart promise',()=>{
  assert.equal(mod.validateTaskDraft({title:' '}),'할 일 제목을 써 주세요.');
  assert.match(mod.validateTaskDraft({title:'가'.repeat(201)}),/200자/);
  assert.match(mod.validateTaskDraft({title:'a',due:'10/24'}),/기한/);
  assert.equal(mod.validateTaskDraft({title:'a',due:'2026-10-24'}),'');
  const rows=[row({id:id(1),summary:'A 사업장 자료 회신.'}),row({id:id(2),summary:'B 회의 참석'})];
  assert.deepEqual(mod.notPlanned(rows,['a 사업장  자료회신','다른 일']).map(r=>r.id),[id(2)]);
  const text=mod.ledgerRequestText({summary:'상대 측 자료 송부.',due:'2026-10-28',evidence:'보내기로 함',source_kind:'meeting',source_day:'2026-10-20'});
  assert.match(text,/^쓰기요청\n/);assert.match(text,/약속\(상대·제3자\)/);assert.match(text,/사업 보고 2026-10-20/);
  assert.doesNotMatch(text,/[0-9a-f]{8}-[0-9a-f]{4}/,'no internal ids in the copied text');
});

test('JOURNAL-챙길것화면: home read (open + handled since), ✓ due rule, ✎ due choices, short date',async()=>{
  const {rt,calls}=fakeRt({api:async()=>[row(),row({id:id(3),status:'dismissed',decided_at:'2026-10-21T01:00:00Z'})]});
  const r=await mod.readHomeCandidates('2026-10-20T15:00:00.000Z',rt);
  assert.equal(r.ok,true);assert.equal(r.rows.length,2);
  assert.match(calls[0].path,/^\/rest\/v1\/app_todo_candidates\?workspace_id=eq\.w&or=/);
  assert.equal(decodeURIComponent(calls[0].path.match(/&or=([^&]+)/)[1]),'(status.eq.open,decided_at.gte."2026-10-20T15:00:00.000Z")');
  assert.deepEqual(await mod.readHomeCandidates('not a date',rt),{ok:false});
  assert.equal(mod.HOME_ROWS,4);
  assert.equal(mod.quickDue(row({due:'2026-10-23'}),'2026-10-21'),'2026-10-23');
  assert.equal(mod.quickDue(row({due:null}),'2026-10-21'),'2026-10-21');
  assert.deepEqual(mod.dueChoices(row({due:'2026-10-23'}),'2026-10-21','2026-10-22').map(o=>[o.key,o.label,o.due]),
    [['today','오늘','2026-10-21'],['tomorrow','내일','2026-10-22'],['suggested','제안 기한 10.23','2026-10-23'],['none','기한 없음','']]);
  assert.deepEqual(mod.dueChoices(row(),'2026-10-21','2026-10-22').map(o=>o.key),['today','tomorrow','none']);
  assert.equal(mod.dotDay('2026-10-09'),'10.9');assert.equal(mod.dotDay('2026-10-23T00:00:00.000Z'),'10.23');assert.equal(mod.dotDay(''),'');
});

// MTG-후속할일후보: 사업 보고 하나 뽑기(screen side). Synthetic IDs only.
test('readMeetingCandidates reads only that meeting\'s rows from the same table; no meeting id reads nothing; a missing table hides quietly',async()=>{
  const {rt,calls}=fakeRt({api:async()=>[row({source_kind:'meeting',source_id:id(40)}),{...row(),id:'x'}]});
  const r=await mod.readMeetingCandidates(id(40).toUpperCase(),rt);
  assert.equal(r.ok,true);assert.equal(r.rows.length,1);
  assert.match(calls[0].path,/\/rest\/v1\/app_todo_candidates\?workspace_id=eq\.w&source_kind=eq\.meeting&source_id=eq\./);
  assert.ok(calls[0].path.includes('source_id=eq.'+id(40)),'lower-case id');
  const none=fakeRt({api:async()=>{throw new Error('must not read');}});
  assert.deepEqual(await mod.readMeetingCandidates('',none.rt),{ok:true,rows:[]});assert.equal(none.calls.length,0);
  const missing=fakeRt({api:async()=>{const e=new Error('relation does not exist');e.status=404;throw e;}});
  assert.deepEqual(await mod.readMeetingCandidates(id(40),missing.rt),{missing:true});
});

test('the 사업 보고 window uses the 정리함 list part and the existing task path; nothing is kept in the browser',async()=>{
  const {readFile}=await import('node:fs/promises');
  const read=name=>readFile(new URL(`../app/${name}`,import.meta.url),'utf8');
  const [box,inbox,detail,css]=await Promise.all([read('meeting-todo-candidates.js'),read('inbox-todos.js'),read('meeting-round-detail.js'),read('meeting-ui.css')]);
  assert.match(box,/mountInboxTodos\(host,/);assert.doesNotMatch(box,/findMeetingTodos|todo_radar'|callAiAssist/);
  // [할 일로] is the inbox's own: the one Google task create path, then the row is marked.
  assert.match(inbox,/candidateToTask\(c, draft\)/);assert.doesNotMatch(box,/createGoogleTask|candidateToTask|app_todo_candidates/);
  // RADAR-AI없앰: [할 일 후보 찾기] 단추와 안내 줄은 없다. 이 보고의 후보 줄 자리는 그대로.
  assert.doesNotMatch(detail,/id="mrdMakeTodos"|id="mrdTodoLine"|할 일 후보 찾기/);assert.match(detail,/id="mrdTodoCand"/);assert.match(detail,/mountMeetingTodos\(/);assert.match(detail,/mrdTodos\?\.open\(\)/);assert.match(detail,/mrdTodos\?\.close\(\)/);
  assert.doesNotMatch(css,/\.mrd-make-todos|#mrdTodoLine/);
  // 11/02 사용자 결정 '고쳐서 넣기 둠': 이 창 후보 줄도 정리함과 같은 ⋯ [고쳐서 할 일로](제목·기한 고쳐 넣기)를 쓴다 — 창 안에서 메뉴가 열리고 입력 줄 모양이 있다.
  assert.doesNotMatch(box,/menu\s*:\s*false|noEdit|withEdit/);
  assert.match(inbox,/data-inbox-todo-menu="edit">수정해서 할 일로</);assert.match(inbox,/parent:trigger => trigger\.closest\('dialog,\.modal'\)/);
  assert.match(inbox,/data-inbox-todo-more="\$\{id\}"/);
  assert.match(css,/#meetingRoundDetailModal \.mrd-todo-cand \.inbox-todo-edit\{/);
  const store=['local','Storage'].join(''),session=['session','Storage'].join(''),idb=['indexed','DB'].join('');
  for(const text of [box,inbox])assert.doesNotMatch(text,new RegExp([store,session,idb].join('|')));
  assert.doesNotMatch(css.slice(css.indexOf('MTG-후속할일후보')),/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
});

test('task_due: the handled row keeps the due it was put in with (saved on the candidate, null = no due)',async()=>{
  // reads ask for the column and keep a well-formed date; a malformed one is skipped, never rendered raw
  const {rt,calls}=fakeRt({api:async()=>[row({status:'tasked',task_id:'g1',decided_at:'2026-10-27T01:00:00Z',task_due:'2026-10-30'}),row({id:id(8),task_due:'abc'}),row({id:id(9)})]});
  const read=await mod.readOpenCandidates(rt);
  assert.match(calls[0].path,/select=[^&]*,task_id,task_due,created_at/);
  assert.deepEqual(read.rows.map(r=>[r.id,r.task_due]),[[id(1),'2026-10-30'],[id(9),undefined]]);
  // [할 일로] with a due writes it with the mark, in the same PATCH
  {const {rt:w,calls:c}=fakeRt({api:async path=>path.includes('google-tasks')?{ok:true,task:{id:'g1'}}:[{id:id(1),status:'tasked'}]});
   assert.equal((await mod.candidateToTask(row({source_kind:'note'}),{title:'x',due:'2026-10-24'},{rt:w,now:()=>new Date('2026-10-27T01:00:00Z')})).status,'done');
   const patch=c.find(x=>x.path.includes('app_todo_candidates'));
   assert.deepEqual(patch.opts.body,{status:'tasked',task_id:'g1',decided_at:'2026-10-27T01:00:00.000Z',task_due:'2026-10-24'});}
  // no due (or a malformed one) writes null, so a tasked row never holds a bad date
  {const {rt:w,calls:c}=fakeRt({api:async path=>path.includes('google-tasks')?{ok:true,task:{id:'g2'}}:[{id:id(1),status:'tasked'}]});
   await mod.candidateToTask(row({source_kind:'note'}),{title:'x',due:''},{rt:w});
   assert.equal(c.find(x=>x.path.includes('app_todo_candidates')).opts.body.task_due,null);}
  {const {rt:w,calls:c}=fakeRt({api:async()=>[{id:id(1),status:'tasked'}]});
   assert.equal(await mod.markTasked(id(1),'g3',w,new Date('2026-10-27T01:00:00Z'),'내일'),true);
   assert.equal(c[0].opts.body.task_due,null);
   await mod.markTasked(id(1),'g3',w,new Date('2026-10-27T01:00:00Z'),'2026-10-31');assert.equal(c[1].opts.body.task_due,'2026-10-31');}
});

test('task_due: the inbox list reads the saved due first and keep it when marking again',async()=>{
  const {readFile}=await import('node:fs/promises');
  const read=name=>readFile(new URL(`../app/${name}`,import.meta.url),'utf8');
  // HOME-업무일지홈: 옛 홈·업무일지 챙길 것 상자(todo-radar.js mountRadar)는 없앴다 — 줄을 그리는 곳은 정리함 하나.
  const inbox=await read('inbox-todos.js');
  assert.match(inbox,/const due = c\.task_due \? dotDay\(c\.task_due\)/);
  // a failed mark keeps the chosen due for the retry, and a successful one fills the row at once
  assert.match(inbox,/markTasked\(c\.id, taskId, rt, new Date\(\), dues\.get\(c\.id\) \|\| null\)/);
  assert.match(inbox,/c\.task_due = draft\.due \|\| null/);
});

test('FEAT-1029 ⑤ telegram candidates: one feed read adds the room; a failed read keeps the rows; source words',async()=>{
  const tgRow=row({id:id(20),source_kind:'telegram',source_id:id(21),summary:'가상 자료 보내기'});
  const {rt,calls}=fakeRt({api:async path=>path.includes('app_feed_items')
    ?[{id:id(21),room_key:'-100123',room_label:' 가상 간부방 '},{id:id(99),room_key:'bad key!',room_label:'x'}]
    :[row(),tgRow]});
  const r=await mod.readOpenCandidates(rt);
  assert.equal(r.ok,true);assert.equal(r.rows.length,2);
  assert.deepEqual(r.rows[1].tg,{room_key:'-100123',room_label:'가상 간부방'});
  assert.equal(r.rows[0].tg,undefined);
  const feed=calls.find(c=>c.path.includes('app_feed_items')).path;
  assert.match(feed,/workspace_id=eq\.w&source=eq\.telegram&id=in\.\(c0000000-0000-4000-8000-000000000021\)&select=id,room_key,room_label/);
  assert.equal(mod.sourceText(r.rows[1]),'텔레그램 · 가상 간부방');
  assert.equal(mod.sourceText(r.rows[0]),'잊지 말기');
  assert.equal(mod.sourceText({source_kind:'telegram'}),'텔레그램');
  assert.equal(mod.validCandidate(tgRow),true);
  // no telegram row → no feed read
  const plain=fakeRt({api:async()=>[row()]});await mod.readHomeCandidates('2026-10-21T00:00:00Z',plain.rt);
  assert.ok(!plain.calls.some(c=>c.path.includes('app_feed_items')));
  // the feed read failing leaves the candidates as they are
  const failing=fakeRt({api:async path=>{if(path.includes('app_feed_items'))throw Object.assign(new Error('x'),{status:500});return [{...tgRow,tg:undefined}];}});
  const w=await mod.readWeekCandidates('2026-10-19','2026-10-25',failing.rt);
  assert.equal(w.ok,true);assert.equal(w.rows.length,1);assert.equal(mod.sourceText(w.rows[0]),'텔레그램');
  const inbox=fakeRt({api:async path=>path.includes('app_feed_items')?[{id:id(21),room_key:'r1',room_label:'방'}]:[tgRow]});
  const ib=await mod.readInboxCandidates(inbox.rt);
  assert.ok(ib.rows.every(x=>x.tg?.room_key==='r1'));
});

// S70-20 FORGET-이미한일빼기: 잊지 말기 목록은 서버가 저절로 옮긴 표시(auto_done·auto_done_at)를 함께 읽고, DB 단계 적용 전(400 42703)이면 그 두 칸 없이 다시 읽는다.
test('FORGET-이미한일빼기: 목록 읽기는 auto_done 칸을 함께, 칸이 없으면(42703) 한 번 다시 읽음; 답장함 꼬리표 판정',async()=>{
  const fresh=await import('../app/todo-radar-data.js?auto-done-1');
  const at='2026-11-25T01:00:00.000Z';
  const done=row({id:id(31),source_kind:'telegram',status:'done',decided_at:at,auto_done:'replied',auto_done_at:at});
  const ok=fakeRt({api:async path=>path.includes('app_feed_items')?[]:path.includes('status=eq.open')?[]:[done]});
  const r=await fresh.readInboxCandidates(ok.rt);
  assert.equal(r.ok,true);
  assert.ok(ok.calls.filter(c=>c.path.includes('app_todo_candidates')).every(c=>c.path.includes('auto_done,auto_done_at')));
  assert.equal(fresh.autoReplied(r.rows[0]),true);
  // 적용 전: 새 칸 읽기 거절 → 두 칸 없이 다시(그 뒤로는 바로 옛 칸).
  const old=await import('../app/todo-radar-data.js?auto-done-2');
  let refused=0;
  const before=fakeRt({api:async path=>{if(path.includes('auto_done')){refused++;throw Object.assign(new Error('column app_todo_candidates.auto_done does not exist'),{status:400,code:'42703'});}return path.includes('app_feed_items')?[]:[row()];}});
  const b=await old.readInboxCandidates(before.rt);
  assert.equal(b.ok,true);assert.equal(b.rows.length,2);assert.ok(refused>=1);
  const n=before.calls.length;await old.readInboxCandidates(before.rt);
  assert.ok(before.calls.slice(n).every(c=>!c.path.includes('auto_done')),'한 번 없으면 다시 묻지 않음');
  // 표가 없으면(404) 그대로 missing.
  const gone=await import('../app/todo-radar-data.js?auto-done-3');
  assert.deepEqual(await gone.readInboxCandidates(fakeRt({api:async()=>{throw Object.assign(new Error('relation does not exist'),{status:404,code:'42P01'});}}).rt),{missing:true});
  // 꼬리표: 서버가 옮긴 그대로(처리한 때 = 옮긴 때)인 텔레그램 줄만.
  assert.equal(fresh.autoReplied({...done,decided_at:'2026-11-25T02:00:00Z'}),false,'사람이 다시 누름');
  assert.equal(fresh.autoReplied({...done,status:'open',decided_at:null}),false,'되돌림');
  assert.equal(fresh.autoReplied({...done,auto_done:null,auto_done_at:null}),false,'사람이 [이미 함]');
  assert.equal(fresh.autoReplied({...done,source_kind:'basket'}),false);
});
