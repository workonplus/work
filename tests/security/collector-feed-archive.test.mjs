import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';

// 요청 #5420(설계 docs/design/tg-ai-off.md 7절): 텔레그램 대화 사본을 앱 DB에 두지 않는다 — collector-feed ?action=archive는 닫힌 입구다.
// 사용자의 앱 스크립트가 아직 옛것이어도(계속 보내도) 저장되는 것이 없고 약속 뽑기 보내기는 그대로여야 한다. 네트워크 없음, 값은 모두 지어낸 것.
const {createCollectorFeedHandler}=await import('../../supabase/functions/collector-feed/handler.ts');
const SECRET='synthetic-collector-feed-secret-0123456789',TEXT='가상지부 비밀 회의 글';
const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');

function harness(){
  const calls={net:0,logs:[]};
  const handler=createCollectorFeedHandler({resolve:async()=>['93.184.216.34'],
    env:n=>({SUPABASE_URL:'https://synthetic.supabase.test',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service-role-key',COLLECTOR_FEED_SECRET:SECRET})[n],
    fetch:async()=>{calls.net++;throw new Error('부르지 않는다');},now:()=>Date.parse('2026-12-31T06:00:00Z'),sleep:async()=>{},log:(code,detail)=>calls.logs.push(JSON.stringify({code,...(detail||{})}))});
  const send=({secret=SECRET,headers={},body=JSON.stringify({room_key:'-100123',room_label:'가상방',messages:[{id:'1',at:'2026-12-31T05:00:00Z',text:TEXT}]}),action='archive'}={})=>
    handler(new Request(`https://synthetic.supabase.test/functions/v1/collector-feed?action=${action}`,{method:'POST',headers:{'Content-Type':'application/json',...(secret?{'x-collector-feed-secret':secret}:{}),...headers},body}));
  return {send,calls};
}

test('닫힌 입구: 맞는 열쇠로 옛 몸통을 보내도 410 ARCHIVE_CLOSED, DB·바깥·로그에 아무것도 가지 않는다',async()=>{
  for(const body of [undefined,'not json','{}']){
    const h=harness(),r=await h.send(body===undefined?{}:{body});
    assert.equal(r.status,410);assert.deepEqual(await r.json(),{ok:false,error:'ARCHIVE_CLOSED'});
    assert.equal(h.calls.net,0);assert.deepEqual(h.calls.logs,[]);
  }
});

test('열쇠 확인이 먼저: 비밀값이 없거나 틀리거나 다른 열쇠가 붙으면 닫혔다는 답도 주지 않고 401',async()=>{
  for(const opt of [{secret:''},{secret:'wrong-secret-wrong-secret-wrong-secret-00'},{headers:{authorization:'Bearer user-jwt'}},{headers:{'x-drive-summary-cron-secret':'x'}}]){
    const h=harness(),r=await h.send(opt);
    assert.equal(r.status,401,JSON.stringify(opt));assert.equal((await r.json()).error,'UNAUTHORIZED');assert.equal(h.calls.net,0);
  }
  const h=harness();assert.equal((await h.send({action:'archive2'})).status,400,'모르는 입구는 전과 같이 400');
});

test('서버 함수에 수집함 표를 읽거나 쓰는 코드가 없다',()=>{
  assert.equal(existsSync(new URL('../../supabase/functions/collector-feed/archive.ts',import.meta.url)),false);
  for(const f of ['handler.ts','news-rooms.ts','telegram.ts','family.ts','context.ts'])assert.doesNotMatch(read('supabase/functions/collector-feed/'+f),/app_tg_archive_/,f);
});

test('앱 스크립트: 보관 보내기 코드가 없고, 옛 스크립트는 410을 다시 시도할 답으로 봐 보낸 자리를 옮기지 않는다',()=>{
  const gs=read('docs/ops/collector-feed.gs');
  assert.doesNotMatch(gs,/tgArchive|TG_ARCHIVE|'archive'|수집함/);
  const ctx={};vm.createContext(ctx);vm.runInContext(gs,ctx);
  // 옛 스크립트의 보관 보내기도 이 판정을 쓴다: retry면 그 실행의 보관만 멈춘다(묶음을 버리거나 이어 보내지 않음).
  assert.equal(ctx.tgFeedVerdict(410,'ARCHIVE_CLOSED'),'retry');
  const p=ctx.tgFeedParseMessage({message_id:7,date_utc:'2026-11-30T05:00:00Z',sender_id:123,text:'',media_type:'document',original_filename:'가상.hwp'});
  assert.equal(p.hasText,false);assert.equal('fileName' in p||'jsonId' in p,false);
});
