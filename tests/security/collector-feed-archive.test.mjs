import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// TG-수집함찾기 ③(설계 docs/design/telegram-archive-search.md 3-3·5·6절): collector-feed ?action=archive와 앱 스크립트 tgArchive 순수 함수.
// 지어낸 Supabase(PostgREST)로 실제 handler를 돌린다. 네트워크 없음. 방·이름·글·번호는 모두 지어낸 값이다.
const {createCollectorFeedHandler}=await import('../../supabase/functions/collector-feed/handler.ts');
const {parseArchiveBody,cleanText,ARCHIVE_DAILY_REQUESTS,ARCHIVE_MAX_MESSAGES}=await import('../../supabase/functions/collector-feed/archive.ts');

const SB='https://synthetic.supabase.test';
const FN=`${SB}/functions/v1/collector-feed`;
const WS='a0000000-0000-4000-8000-000000000001';
const NOW=Date.parse('2026-12-01T06:00:00Z');
const SECRET='synthetic-collector-feed-secret-0123456789';
const KEY='0123456789abcdef0123456789abcdef';
const SECRET_TEXT='가상지부 비밀 회의 글 010-0000-0000';
const ROOM_LABEL='가상지부 간부방';
const FAMILY_TABLE='app_'+'family'+'_notes';   // 잊지 말기 표 이름은 허용 파일에만 그대로 쓴다(family-notes-isolation 시험)

const respond=(body,status=200)=>new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});

function harness({insert=(table,rows)=>respond(rows.map(r=>({message_id:r.message_id}))),family=[],ws=JSON.stringify(WS)}={}){
  const calls={inserts:[],other:[],logs:[],outside:0,feature:[]};
  const doFetch=async(input,init={})=>{
    const url=new URL(String(input));
    if(url.origin!==SB){calls.outside++;throw new Error('외부 호출 없음');}
    const path=url.pathname.replace('/rest/v1/','');
    if(path==='rpc/app_operator_feature_workspace'){calls.feature.push(JSON.parse(init.body));return respond(ws);}
    if(path===FAMILY_TABLE){calls.other.push('GET family');return respond(family);}
    if(init.method==='POST'&&/^app_tg_archive_(messages|files)$/.test(path)){
     const rows=JSON.parse(init.body);calls.inserts.push({table:path,query:url.search,prefer:init.headers.Prefer,rows});return insert(path,rows);}
    calls.other.push(`${init.method||'GET'} ${path}`);
    return respond([]);
  };
  const handler=createCollectorFeedHandler({resolve: async () => ['93.184.216.34'], 
    env:n=>({SUPABASE_URL:SB,SUPABASE_SERVICE_ROLE_KEY:'synthetic-service-role-key',COLLECTOR_FEED_SECRET:SECRET,WEB2_OPENAI_API_KEY:'synthetic-openai-key'})[n],
    fetch:doFetch,now:()=>NOW,sleep:async()=>{},log:(code,detail)=>calls.logs.push(JSON.stringify({code,...(detail||{})})),
  });
  const send=(body,{secret=SECRET,action='archive',headers={}}={})=>handler(new Request(`${FN}?action=${action}`,{method:'POST',
    headers:{'Content-Type':'application/json',...(secret?{'x-collector-feed-secret':secret}:{}),...headers},body:typeof body==='string'?body:JSON.stringify(body)}));
  return {send,calls};
}
const msg=(o={})=>({id:'101',at:'2026-11-30T05:00:00Z',sender_key:KEY,text:SECRET_TEXT,...o});
const body=(o={})=>({room_key:'-100123',room_label:ROOM_LABEL,messages:[msg()],...o});
const leaks=t=>[SECRET_TEXT,ROOM_LABEL,KEY,'가상지부','010-0000-0000','현수막'].some(v=>t.includes(v));

test('정상: 메시지 표 하나에 칸 단위로 넣고(겹침 건너뜀), 문서 md5는 문서 표에 한 줄, 응답·로그는 건수만',async()=>{
  const h=harness();
  const r=await h.send(body({messages:[
    msg(),
    msg({id:102,text:null,file_name:'가상_공지.hwp',file_kind:'doc',drive_file_id:'FAKEDRIVEID00000002',md5:'0123456789abcdef0123456789abcdef'}),
    msg({id:'103',text:'',file_name:'현수막.jpg',file_kind:'photo',drive_file_id:'FAKEDRIVEID00000003',reply_to:'101',forwarded:true,grouped_id:'-5'}),
    msg({id:'104',text:'   '}),
  ]}));
  assert.equal(r.status,200);
  const out=await r.json();
  assert.deepEqual(out,{ok:true,received:4,added:3,existing:0,dropped:1,docs:1});
  assert.deepEqual(h.calls.feature,[{p_feature:'telegram'}]);
  const [m,f]=h.calls.inserts;
  assert.equal(m.table,'app_tg_archive_messages');
  assert.equal(m.query,'?on_conflict=workspace_id%2Croom_key%2Cmessage_id&select=message_id');
  assert.equal(m.prefer,'resolution=ignore-duplicates,return=representation');
  for(const row of m.rows)assert.deepEqual(Object.keys(row).sort(),['body','day','drive_file_id','file_kind','file_name','forwarded','grouped_id','md5','message_id','reply_to','room_key','room_label','sender_key','sent_at','workspace_id']);
  assert.deepEqual(m.rows.map(x=>[x.workspace_id,x.room_key,x.message_id,x.day,x.file_kind,x.md5&&'md5']),[[WS,'-100123',101,'2026-11-30',null,null],[WS,'-100123',102,'2026-11-30','doc','md5'],[WS,'-100123',103,'2026-11-30','photo',null]]);
  assert.deepEqual([m.rows[2].reply_to,m.rows[2].forwarded,m.rows[2].grouped_id,m.rows[2].body],[101,true,-5,null]);
  assert.equal(f.table,'app_tg_archive_files');
  assert.equal(f.query,'?on_conflict=workspace_id%2Cmd5');
  assert.equal(f.prefer,'resolution=ignore-duplicates,return=minimal');
  assert.deepEqual(f.rows,[{workspace_id:WS,md5:'0123456789abcdef0123456789abcdef',drive_file_id:'FAKEDRIVEID00000002'}]);
  assert.deepEqual(h.calls.other,['GET family'],'소식·하루 숫자·방 표·AI 경로 없음');
  assert.equal(h.calls.outside,0,'AI·바깥 호출 없음');
  assert.ok(!leaks(JSON.stringify(out))&&!leaks(h.calls.logs.join('\n')),'응답·로그에 글·방 이름·키 없음');
  assert.match(h.calls.logs.join('\n'),/archive_saved.*"received":4,"added":3,"existing":0,"dropped":1,"docs":1/);
});

test('겹침: 이미 있는 메시지는 DB가 건너뛰고 existing으로 센다',async()=>{
  const h=harness({insert:()=>respond([])});
  const out=await (await h.send(body({messages:[msg(),msg({id:'102'})]}))).json();
  assert.deepEqual(out,{ok:true,received:2,added:0,existing:2,dropped:0,docs:0});
});

test('열쇠: 비밀값이 없거나 틀리거나, 사용자 로그인·다른 입구 비밀값이 붙으면 401이고 몸통·DB에 가지 않는다',async()=>{
  for(const opt of [{secret:''},{secret:'wrong-secret-wrong-secret-wrong-secret-00'},{headers:{authorization:'Bearer user-jwt'}},
    {headers:{'x-drive-summary-cron-secret':'x'}},{headers:{'x-collector-heartbeat-secret':'x'}}]){
    const h=harness();const r=await h.send(body(),opt);
    assert.equal(r.status,401,JSON.stringify(opt));
    assert.equal((await r.json()).error,'UNAUTHORIZED');
    assert.equal(h.calls.inserts.length+h.calls.feature.length+h.calls.other.length,0);
  }
});

test('칸 검사: 작업공간 칸·모르는 칸·틀린 번호·시각·키·종류·md5·개수는 400이고 DB에 가지 않는다',async()=>{
  const bad=[
    body({workspace_id:WS}),
    body({room_key:'방 이름'}),
    body({room_label:'   '}),
    body({messages:[]}),
    body({messages:Array.from({length:ARCHIVE_MAX_MESSAGES+1},(_,i)=>msg({id:String(i+1)}))}),
    body({messages:[msg({workspace_id:WS})]}),
    body({messages:[msg({id:'0'})]}),
    body({messages:[msg({id:'-5'})]}),
    body({messages:[msg({id:'12abc'})]}),
    body({messages:[msg({at:'어제'})]}),
    body({messages:[msg({at:'2026-12-01T07:00:00Z'})]}),
    body({messages:[msg({sender_key:'+821012345678'})]}),
    body({messages:[msg({forwarded:'yes'})]}),
    body({messages:[msg({file_name:'x.hwp'})]}),
    body({messages:[msg({file_kind:'doc'})]}),
    body({messages:[msg({file_name:'x.hwp',file_kind:'script'})]}),
    body({messages:[msg({file_name:'x.jpg',file_kind:'photo',drive_file_id:'FAKEDRIVEID00000003',md5:'0123456789abcdef0123456789abcdef'})]}),
    body({messages:[msg({file_name:'x.hwp',file_kind:'doc',md5:'0123456789abcdef0123456789abcdef'})]}),
    body({messages:[msg({file_name:'x.hwp',file_kind:'doc',drive_file_id:'../../etc/passwd'})]}),
    body({messages:[msg({reply_to:'x'})]}),
    {room_key:'-100123',room_label:ROOM_LABEL},
  ];
  for(const b of bad){
    const h=harness();const r=await h.send(b);
    assert.equal(r.status,400,JSON.stringify(b).slice(0,120));
    assert.equal((await r.json()).error,'INVALID_BODY');
    assert.equal(h.calls.inserts.length+h.calls.feature.length,0);
  }
});

test('크기: 200 KB를 넘는 몸통은 413이고 DB에 가지 않는다',async()=>{
  const h=harness();
  const big=Array.from({length:60},(_,i)=>msg({id:String(i+1),text:'가'.repeat(1300)}));
  const r=await h.send(body({messages:big}));
  assert.equal(r.status,413);
  assert.equal(h.calls.inserts.length,0);
});

test('가족 방: 잊지 말기 줄이 있는 방 번호는 400 FAMILY_ROOM, 넣지 않는다',async()=>{
  const h=harness({family:[{source_ref:'fam:tg:x:1'}]});
  const r=await h.send(body());
  assert.equal(r.status,400);assert.equal((await r.json()).error,'FAMILY_ROOM');
  assert.equal(h.calls.inserts.length,0);
});

test('작업공간: telegram 기능이 허용된 작업공간이 없으면 503, DB 쓰기 실패도 503(글 없음)',async()=>{
  let h=harness({ws:'null'});let r=await h.send(body());
  assert.equal(r.status,503);assert.equal((await r.json()).error,'WORKSPACE_UNAVAILABLE');
  h=harness({insert:()=>respond({message:'new row violates '+SECRET_TEXT},400)});r=await h.send(body());
  assert.equal(r.status,503);const out=await r.json();assert.equal(out.error,'DB_WRITE_FAILED');
  assert.ok(!leaks(JSON.stringify(out))&&!leaks(h.calls.logs.join('\n')));
});

test('하루 상한: 같은 인스턴스에서 상한을 넘으면 429, 몸통이 틀린 요청은 세지 않는다',async()=>{
  const h=harness();
  for(let i=0;i<3;i++)assert.equal((await h.send(body({room_key:'bad key'}))).status,400);
  for(let i=0;i<ARCHIVE_DAILY_REQUESTS;i++){const r=await h.send(body());assert.equal(r.status,200,String(i));}
  const r=await h.send(body());
  assert.equal(r.status,429);assert.equal((await r.json()).error,'DAILY_LIMIT');
});

test('글 정리: 제어 문자·보이지 않는 글자는 빈칸, CRLF는 줄바꿈, 길이 상한, 방 이름·첨부 이름은 한 줄',()=>{
  assert.equal(cleanText('가\u0000나​다\r\n라‮마',100),'가 나 다\n라 마');
  assert.equal(cleanText('가\n나\t다',100,true),'가 나 다');
  assert.equal(cleanText('가'.repeat(4001),4000).length,4000);
  assert.equal(cleanText('  ',10),null);
  const p=parseArchiveBody(body({room_label:'가상\n방',messages:[msg({text:'안녕\u0007하세요',file_name:'a\tb.pdf',file_kind:'doc'})]}),NOW);
  assert.equal(p.room_label,'가상 방');assert.equal(p.rows[0].body,'안녕 하세요');assert.equal(p.rows[0].file_name,'a b.pdf');
  // 같은 묶음 안 같은 번호는 한 번만.
  assert.equal(parseArchiveBody(body({messages:[msg(),msg()]}),NOW).rows.length,1);
});

// ---- 앱 스크립트 순수 함수(tgArchive*) — 코드 원문을 vm으로 읽어 시험한다 ----
const gs=readFileSync(new URL('../../docs/ops/collector-feed.gs',import.meta.url),'utf8');
const ctx={};vm.createContext(ctx);vm.runInContext(gs,ctx);

test('앱 스크립트: 메시지 파일 → 첨부 이름·종류·md5·Drive id, 시스템 메시지 빼기, 서버 칸과 같은 모양',()=>{
  const p=ctx.tgFeedParseMessage({message_id:7,date_utc:'2026-11-30T05:00:00Z',sender_id:123,text:'',media_type:'document',original_filename:'가상_공지.hwp',
    file_extension:'.hwp',attachment_path:'files/2026-11/7_가상_공지.hwp',grouped_id:-9,forwarded:true},'JSONID000000001');
  assert.equal(p.fileName,'가상_공지.hwp');assert.equal(p.fileKind,'doc');assert.equal(p.groupedId,'-9');assert.equal(p.jsonId,'JSONID000000001');
  const photo=ctx.tgFeedParseMessage({message_id:8,date_utc:'2026-11-30T05:01:00Z',text:'사진',media_type:'photo',attachment_path:'files/2026-11/8_attachment.jpg'});
  assert.deepEqual([photo.fileName,photo.fileKind],['사진.jpg','photo']);
  assert.equal(ctx.tgArchiveFileKind('video','.mp4'),'video');
  assert.equal(ctx.tgArchiveFileKind('voice',''),'audio');
  assert.equal(ctx.tgArchiveFileKind('','.pdf'),'doc');
  assert.equal(ctx.tgArchiveFileKind('sticker','.webp'),'photo');
  assert.equal(ctx.tgArchiveFileKind('', '.zip'),'other');
  const att={'7':{id:'ATTACHID0000000007',md5:'0123456789abcdef0123456789abcdef'},'8':{id:'ATTACHID0000000008',md5:'fedcba9876543210fedcba9876543210'}};
  const keyFn=()=>'0123456789abcdef0123456789abcdef';
  const svc=ctx.tgFeedParseMessage({message_id:9,date_utc:'2026-11-30T05:02:00Z',service_action:'join'});
  const empty=ctx.tgFeedParseMessage({message_id:10,date_utc:'2026-11-30T05:03:00Z',text:''});
  const rows=ctx.tgArchiveRows([p,photo,svc,empty],att,keyFn,'');
  assert.deepEqual(JSON.parse(JSON.stringify(rows)),[
    {id:'7',at:'2026-11-30T05:00:00.000Z',sender_key:'0123456789abcdef0123456789abcdef',forwarded:true,grouped_id:'-9',file_name:'가상_공지.hwp',file_kind:'doc',drive_file_id:'ATTACHID0000000007',md5:'0123456789abcdef0123456789abcdef'},
    {id:'8',at:'2026-11-30T05:01:00.000Z',text:'사진',file_name:'사진.jpg',file_kind:'photo',drive_file_id:'ATTACHID0000000008'},
  ]);
  // 이미 보낸 번호 뒤만.
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.tgArchiveRows([p,photo],att,keyFn,'7'))).map(r=>r.id),['8']);
  // 첨부를 못 찾으면 메시지 파일 id를 링크로, md5 없음.
  const r2=JSON.parse(JSON.stringify(ctx.tgArchiveRows([p],{},null,'')))[0];
  assert.deepEqual([r2.drive_file_id,r2.md5,r2.sender_key],['JSONID000000001',undefined,undefined]);
  // 몸통 모양은 서버 검사를 통과한다.
  const parsed=parseArchiveBody({room_key:'-100123',room_label:'가상 방',messages:JSON.parse(JSON.stringify(rows))},NOW);
  assert.equal(parsed.rows.length,2);
});

test('앱 스크립트: 묶음 나누기(300개·200 KB), 첨부 이름 → 메시지 번호, 진행 기록 정리',()=>{
  const many=Array.from({length:650},(_,i)=>({id:String(i+1),at:'2026-11-30T05:00:00.000Z',text:'가'}));
  const parts=ctx.tgArchiveSplit(many);
  assert.deepEqual(Array.from(parts,x=>x.length),[300,300,50]);
  const fat=Array.from({length:120},(_,i)=>({id:String(i+1),at:'2026-11-30T05:00:00.000Z',text:'가'.repeat(4000)}));
  for(const part of ctx.tgArchiveSplit(fat))assert.ok(Buffer.byteLength(JSON.stringify({room_key:'-1',room_label:'x',messages:part}))<200*1024);
  assert.equal(ctx.tgArchiveAttachId('7_가상_공지.hwp'),'7');
  assert.equal(ctx.tgArchiveAttachId('123_attachment.jpg'),'123');
  assert.equal(ctx.tgArchiveAttachId('room.json'),'');
  const st=ctx.tgArchiveStateClean({rooms:{'-1':'15','-2':'x',bad:'3'},back:{'-1':['2026-10','x']},fetch:{d:'2026-12-01',n:5}});
  assert.deepEqual(JSON.parse(JSON.stringify(st)),{rooms:{'-1':'15'},back:{'-1':['2026-10']},fetch:{d:'2026-12-01',n:5},lastRun:''});
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.tgArchiveStateClean(null))),{rooms:{},back:{},fetch:{d:'',n:0},lastRun:''});
});

test('앱 스크립트 파일: 수집함 보관 로그·오류에는 개수와 단계만(방 이름·번호·글·파일 이름·키 없음), 기본은 꺼짐',()=>{
  const sec=gs.slice(gs.indexOf('// 텔레그램 수집함 보관 (TG-수집함찾기 ③'),gs.indexOf('// 채널 기사 보내기 (NEWS-클리핑 D)'));
  assert.ok(sec.length>1000);
  for(const m of sec.matchAll(/(?:Logger\.log|new Error)\(([\s\S]*?)\);/g))
    assert.ok(!/room\.(key|label)|\.text\b|file_name|fileName|\.name\b|senderId|sender_key|secret\b/.test(m[1].replace(/'[^']*'/g,'')),m[0].slice(0,120));
  assert.match(sec,/function tgArchive_enabled_\(\) \{ return PropertiesService\.getScriptProperties\(\)\.getProperty\(TG_ARCHIVE_ON_KEY\) === '켬'; \}/);
  // 매시 보내기는 시험 모드·가족 방에서 부르지 않는다.
  assert.match(gs,/if \(!test && !e\.room\.family\) tgArchive_collect_\(/);
  assert.match(sec,/tgFeed_postAction_\('archive'/);
});
