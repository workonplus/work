import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import vm from 'node:vm';

// TGBACK ①(요청 #4524): 사용자 PC 백필 스크립트(scripts/tg-backfill/tg_backfill.py)의 순수 함수와
// 그 스크립트가 만든 메시지 JSON이 앱 스크립트(docs/ops/collector-feed.gs) → 서버(parseTelegramBody)에서 소식·후보 재료로 빠지는지 본다.
// 텔레그램·Drive·네트워크 없음. 방·사람·글·번호는 모두 지어낸 것이다.
const SCRIPT_DIR=new URL('../../scripts/tg-backfill/',import.meta.url).pathname;
const SCRIPT=readFileSync(join(SCRIPT_DIR,'tg_backfill.py'),'utf8');
const hasPython=spawnSync('python3',['--version']).status===0;

function py(code){
  const r=spawnSync('python3',['-I','-c',`import sys,json\nsys.path.insert(0,${JSON.stringify(SCRIPT_DIR)})\nimport tg_backfill as t\n${code}`],{encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
  return JSON.parse(r.stdout.trim().split('\n').pop());
}

test('스크립트 파일: 열쇠·방 번호·폴더 경로를 담지 않고, 텔레그램 값은 환경 변수·자격 증명으로만 받는다',()=>{
  assert.match(SCRIPT,/env = os\.environ if env is None else env/);assert.match(SCRIPT,/env\.get\("TG_API_ID"/);assert.match(SCRIPT,/env\.get\("TG_API_HASH"/);
  assert.ok(!/api_hash\s*=\s*["'][0-9a-f]{20,}/.test(SCRIPT),'api_hash 값이 없다');
  assert.ok(!/-100\d{6,}/.test(SCRIPT),'방 번호 모양이 없다');
  assert.ok(!/delete_messages|send_message|send_file|forward_messages|edit_message|\.remove\(|os\.unlink/.test(SCRIPT),'텔레그램·디스크에서 지우거나 보내지 않는다');
  assert.match(SCRIPT,/"backfill": True/,'모든 메시지에 backfill 표시');
  assert.match(SCRIPT,/flood_sleep_threshold = 0/,'FLOOD_WAIT을 직접 받아 센다');
  // TGBACK ②(사용자 결정 12/16): 드라이브 폴더에만 쓰고 앱·서버로는 보내지 않는다.
  assert.ok(!/import (urllib|requests|http|aiohttp|httpx)|from (urllib|requests|http|aiohttp|httpx)/.test(SCRIPT),'앱·서버로 보내는 통신 코드가 없다');
  assert.ok(!/collector-feed|supabase|functions\/v1/i.test(SCRIPT),'서버 주소가 없다');
  const ignore=readFileSync(new URL('../../.gitignore',import.meta.url),'utf8');
  assert.match(ignore,/scripts\/tg-backfill\/\*\.local\.json/);assert.match(ignore,/scripts\/tg-backfill\/\*\.local\.txt/);assert.match(ignore,/scripts\/tg-backfill\/\*\.session/);
});

test('순수 함수: 구간 경계(한국 날짜), 달 폴더, 문서만 받기, 파일 이름 정리, 이어 하기 자리',{skip:!hasPython&&'python3 없음'},()=>{
  const out=py(`
from datetime import datetime,timezone
a,b=t.range_bounds("2019-01-01","2019-12-31")
r={}
r["bounds"]=[a.isoformat(),b.isoformat()]
r["month_kst"]=t.month_of(datetime(2019,1,31,16,0,tzinfo=timezone.utc),"kst")
r["month_utc"]=t.month_of(datetime(2019,1,31,16,0,tzinfo=timezone.utc),"utc")
r["plan"]=[t.plan_attachment(m) for m in [
  {"media_type":None},{"media_type":"photo"},{"media_type":"video_note"},{"media_type":"voice"},
  {"media_type":"document","file_name":"가상_공문.HWP","file_size":1000},
  {"media_type":"document","file_name":"가상.zip"},
  {"media_type":"document","file_name":"가상.pdf","file_size":300*1024*1024}]]
r["safe"]=[t.safe_name('가상/공문:초안?.hwp'),t.safe_name('가'*200+'.pptx')[-5:],len(t.safe_name('가'*200+'.pptx'))]
r["offset"]=[t.next_offset(None),t.next_offset({"oldest_id":5123}),t.next_offset({"oldest_id":"x"})]
r["key"]=t.room_state_key(2,"2019-01-01","2019-12-31")
bad=[]
for args in [("2019-12-31","2019-01-01"),("2019-1-1","2019-02-01")]:
  try: t.range_bounds(*args)
  except ValueError: bad.append(True)
r["bad"]=bad
print(json.dumps(r,ensure_ascii=False))`);
  assert.deepEqual(out.bounds,['2018-12-31T15:00:00+00:00','2019-12-31T15:00:00+00:00']);
  assert.equal(out.month_kst,'2019-02');assert.equal(out.month_utc,'2019-01');
  assert.deepEqual(out.plan,['no_media','photo','video','audio',null,'not_doc','too_big']);
  assert.equal(out.safe[0],'가상_공문_초안_.hwp');assert.equal(out.safe[1],'.pptx');assert.equal(out.safe[2],120);
  assert.deepEqual(out.offset,[0,5123,0]);assert.equal(out.key,'2:2019-01-01:2019-12-31');
  assert.deepEqual(out.bad,[true,true]);
});

test('설정 검사: 방 1~20개·방 번호 숫자·구간·폴더 이름 하나만',{skip:!hasPython&&'python3 없음'},()=>{
  const out=py(`
cases=[
 {"out_root":"x","rooms":[{"id":1,"from":"2019-01-01","to":"2019-12-31"}]},
 {"out_root":"x","rooms":[]},
 {"out_root":"x","rooms":[{"id":"1","from":"2019-01-01","to":"2019-12-31"}]},
 {"out_root":"x","rooms":[{"id":1,"from":"2019-01-01","to":"2019-12-31","folder":"../밖"}]},
 {"rooms":[{"id":1,"from":"2019-01-01","to":"2019-12-31"}]},
 {"out_root":"x","month_tz":"pst","rooms":[{"id":1,"from":"2019-01-01","to":"2019-12-31"}]},
]
res=[]
for c in cases:
  try: t.load_config(json.dumps(c)); res.append("ok")
  except ValueError: res.append("bad")
print(json.dumps(res))`);
  assert.deepEqual(out,['ok','bad','bad','bad','bad','bad']);
});

test('만든 메시지 JSON: 수집기 칸 + 보낸 사람·전달 여부·backfill, 앱 스크립트가 읽고 서버가 소식 재료에서 뺀다',{skip:!hasPython&&'python3 없음'},async()=>{
  const recs=py(`
from datetime import datetime,timezone
chat={"peer_id":-1001,"entity_id":1001,"kind":"channel","name":"가상 업무방"}
ms=[
 {"id":501,"date":datetime(2019,3,4,1,0,tzinfo=timezone.utc),"sender_id":9001,"sender_name":"가상 A","text":"가상 안건 공유","forwarded":False},
 {"id":502,"date":datetime(2019,3,4,1,5,tzinfo=timezone.utc),"sender_id":9002,"text":"","forwarded":True,"forward_from_id":7001,"forward_from_name":"가상 전달원","media_type":"document","file_name":"가상_공문.hwp","file_size":2048},
 {"id":503,"date":datetime(2019,3,4,1,6,tzinfo=timezone.utc),"sender_id":9001,"text":"사진","media_type":"photo","skip_reason":"photo","out":True},
]
out=[t.build_record(ms[0],chat,None),t.build_record(ms[1],chat,"files/2019-03/502_가상_공문.hwp"),t.build_record(ms[2],chat,None)]
print(json.dumps(out,ensure_ascii=False))`);
  assert.equal(recs.length,3);
  for(const r of recs){assert.equal(r.backfill,true);assert.equal(r.backfill_kind,'history');assert.equal(r.attachment_pending,false);assert.equal(r.backfill_month,'2019-03');}
  assert.equal(recs[0].date_kst,'2019-03-04T10:00:00+09:00');assert.equal(recs[0].sender_id,9001);assert.equal(recs[0].forwarded,false);
  assert.equal(recs[1].forwarded,true);assert.equal(recs[1].forward_from_id,7001);assert.equal(recs[1].file_extension,'hwp');assert.equal(recs[1].sender_id,9002);
  assert.equal(recs[2].attachment_skipped,'photo');assert.equal(recs[2].sender_is_self,true);
  // 앱 스크립트로 읽기 → 소식 몸통 → 서버 검사
  const sandbox={module:{exports:{}}};vm.createContext(sandbox);
  vm.runInContext(readFileSync(new URL('../../docs/ops/collector-feed.gs',import.meta.url),'utf8'),sandbox,{filename:'collector-feed.gs'});
  const G=sandbox.module.exports;
  const parsed=recs.map((r)=>G.tgFeedParseMessage(JSON.parse(JSON.stringify(r))));
  assert.ok(parsed.every((p)=>p&&p.backfill===true));
  const g=G.tgFeedGroupDay(parsed,'2019-03-04');
  const body=JSON.parse(JSON.stringify(G.tgFeedBuildBody({day:'2019-03-04',roomKey:'-1001',roomLabel:'가상 업무방',total:3,part:1,attempt:1,messages:G.tgFeedAssignSenders(g.messages)})));
  assert.ok(body.messages.length>=1&&body.messages.every((m)=>m.backfill===true));
  const {parseTelegramBody}=await import('../../supabase/functions/collector-feed/handler.ts');
  // 서버는 92일보다 오래된 날을 원래부터 받지 않는다(첫 번째 벽). 92일 안의 날로 옮겨도 backfill 메시지는 빠진다(두 번째 벽).
  assert.throws(()=>parseTelegramBody(body,'2026-12-15'),/INVALID_BODY/);
  const recent={...body,day:'2026-12-10',messages:body.messages.map((m,i)=>({...m,at:`2026-12-10T01:0${i}:00.000Z`}))};
  const input=parseTelegramBody(recent,'2026-12-15');
  assert.equal(input.messages.length,0);assert.equal(input.backfillDropped,body.messages.length);
});

test('디스크 쓰기: 이미 있는 메시지 파일은 건드리지 않는다(방 + 메시지 번호 중복 방지), 상태 파일은 이어 하기 자리를 남긴다',{skip:!hasPython&&'python3 없음'},()=>{
  const dir=mkdtempSync(join(tmpdir(),'tgbf-'));
  try{
    const msgDir=join(dir,'room','messages','2019-03');mkdirSync(msgDir,{recursive:true});
    writeFileSync(join(msgDir,'501.json'),'{"원래":"수집기"}');
    const out=py(`
import os
d=${JSON.stringify(dir)}
a=t.write_json_new(os.path.join(d,"room","messages","2019-03","501.json"),{"backfill":True})
b=t.write_json_new(os.path.join(d,"room","messages","2019-03","502.json"),{"backfill":True})
st={"rooms":{"1:2019-01-01:2019-12-31":{"oldest_id":480,"done":False}}}
t.save_state(os.path.join(d,"state.local.json"),st)
back=t.load_state(os.path.join(d,"state.local.json"))
print(json.dumps([a,b>0,t.next_offset(back["rooms"]["1:2019-01-01:2019-12-31"]),t.load_state(os.path.join(d,"없음.json"))]))`);
    assert.deepEqual(out,[0,true,480,{}]);
    assert.equal(readFileSync(join(msgDir,'501.json'),'utf8'),'{"원래":"수집기"}','수집기 파일 그대로');
    assert.deepEqual(readdirSync(msgDir).sort(),['501.json','502.json']);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

// ── TGBACK ②: 가짜 텔레그램 클라이언트로 전체 흐름(방 찾기·해마다 나누기·이어 하기·시간 창) ──────────────
// 가짜 클라이언트는 실제 Telethon처럼 대화 목록을 읽기 전에는 get_entity(방 번호)가 ValueError를 낸다(새 로그인 세션의 빈 캐시).
const FAKE=`
import asyncio,os
from datetime import datetime,timezone,timedelta
class Channel:
  def __init__(s,i,title): s.id=i; s.title=title
class Dialog:
  def __init__(s,i,ent): s.id=i; s.entity=ent; s.name=ent.title
class File:
  def __init__(s,name,size): s.name=name; s.size=size
class Msg:
  def __init__(s,i,dt,text="",doc=None):
    s.id=i; s.date=dt; s.message=text; s.out=False; s.sender_id=9000+i%3
    if doc: s.document=object(); s.file=File(doc,1234)
def U(y,mo,d,h=3): return datetime(y,mo,d,h,0,tzinfo=timezone.utc)
MSGS=[Msg(1,U(2018,12,30)),Msg(2,U(2019,2,1)),Msg(3,U(2019,5,5),doc="가상_공문.hwp"),Msg(4,U(2019,9,9)),Msg(5,U(2019,12,31,10)),
      Msg(6,U(2020,1,2)),Msg(7,U(2020,4,4)),Msg(8,U(2020,6,6),doc="가상_표.xlsx"),Msg(9,U(2020,8,8)),Msg(10,U(2020,11,11)),Msg(11,U(2021,1,5))]
class Fake:
  def __init__(s,known):
    s.known=known; s.cache=False; s.calls={"dialogs":0,"entity":0,"messages":0,"download":0}
  async def get_dialogs(s,limit=None):
    s.calls["dialogs"]+=1; s.cache=True
    return [Dialog(-1000000000000-k,Channel(k,"가상방")) for k in s.known]
  async def get_entity(s,i):
    s.calls["entity"]+=1
    if not s.cache: raise ValueError("Could not find the input entity")
    raise ValueError("Could not find the input entity")
  async def get_messages(s,ent,limit=100,offset_id=0,offset_date=None):
    s.calls["messages"]+=1
    ms=sorted(MSGS,key=lambda m:-m.id)
    if offset_id: ms=[m for m in ms if m.id<offset_id]
    elif offset_date: ms=[m for m in ms if m.date<offset_date]
    return ms[:limit]
  async def download_media(s,msg,file=None):
    s.calls["download"]+=1
    with open(file,"wb") as fh: fh.write(b"x"*1234)
    return file
async def nosleep(_): return None
def clock(hours):
  seq=list(hours)
  def now():
    h=seq.pop(0) if len(seq)>1 else seq[0]
    return datetime(2026,12,17,h,30,tzinfo=timezone(timedelta(hours=9)))
  return now
t.PAGE_SIZE=2
logs=[]
`;

test('순수 함수(②): 해마다 나누기(최근 해부터), 시간 창(기본 0~6시·자정 넘는 창·끄기), 설정 window 검사',{skip:!hasPython&&'python3 없음'},()=>{
  const out=py(`
from datetime import datetime,timezone,timedelta
K=timezone(timedelta(hours=9))
r={}
r["seg"]=t.year_segments("2019-03-01","2021-02-10")
r["one"]=t.year_segments("2024-01-01","2024-12-31")
w=t.parse_window({"start":0,"end":6})
r["in"]=[t.in_window(datetime(2026,1,1,h,0,tzinfo=K),w) for h in (0,5,6,7,23)]
r["wrap"]=[t.in_window(datetime(2026,1,1,h,0,tzinfo=K),t.parse_window([22,6])) for h in (21,22,3,6)]
r["utc"]=t.in_window(datetime(2026,1,1,16,0,tzinfo=timezone.utc),w)
r["off"]=t.in_window(datetime(2026,1,1,12,0,tzinfo=K),t.parse_window(None))
base={"out_root":"x","rooms":[{"id":1,"from":"2019-01-01","to":"2019-12-31"}]}
r["default"]=list(t.load_config(json.dumps(base))["window"])
r["null"]=t.load_config(json.dumps({**base,"window":None}))["window"]
bad=[]
for w in [{"start":3,"end":3},{"start":-1,"end":6},[1],"0-6",{"start":True,"end":6}]:
  try: t.load_config(json.dumps({**base,"window":w})); bad.append("ok")
  except ValueError: bad.append("bad")
r["bad"]=bad
print(json.dumps(r))`);
  assert.deepEqual(out.seg,[['2021-01-01','2021-02-10'],['2020-01-01','2020-12-31'],['2019-03-01','2019-12-31']]);
  assert.deepEqual(out.one,[['2024-01-01','2024-12-31']]);
  assert.deepEqual(out.in,[true,true,false,false,false]);
  assert.deepEqual(out.wrap,[false,true,true,false]);
  assert.equal(out.utc,true,'UTC 16시 = 한국 1시');assert.equal(out.off,true);
  assert.deepEqual(out.default,[0,6]);assert.equal(out.null,null);
  assert.deepEqual(out.bad,['bad','bad','bad','bad','bad']);
});

test('가짜 클라이언트(②): 캐시가 빈 새 세션에서도 대화 목록을 먼저 읽어 방을 찾고, 못 찾는 방은 순번으로만 건너뛴다',{skip:!hasPython&&'python3 없음'},()=>{
  const out=py(`${FAKE}
c=Fake([1001])
try:
  asyncio.run(c.get_entity(-1000000001001)); before="found"
except ValueError: before="not_found"
c=Fake([1001])
cfg=t.load_config(json.dumps({"out_root":"x","window":None,"rooms":[{"id":-1000000001001,"from":"2019-01-01","to":"2020-12-31"},{"id":-1000000009999,"from":"2019-01-01","to":"2019-12-31"}]}))
res=asyncio.run(t.run_all(c,cfg,{},"unused",True,logs.append,sleep=nosleep))
print(json.dumps({"before":before,"segs":[[s["room"],s["from"][:4],s["messages_seen"],s["docs"],s["doc_bytes"]] for s in res["segments"]],
  "skipped":res["skipped_rooms"],"dialogs":c.calls["dialogs"],"download":c.calls["download"],"logs":logs},ensure_ascii=False))`);
  assert.equal(out.before,'not_found','새 세션 캐시에서는 번호만으로 못 찾는다(고치기 전 증상)');
  assert.equal(out.dialogs,1,'대화 목록은 한 번만 읽는다');
  assert.deepEqual(out.segs,[[1,'2020',5,1,1234],[1,'2019',4,1,1234]],'최근 해부터, 해마다 따로 센다');
  assert.deepEqual(out.skipped,[{room:2,reason:'not_found'}]);
  assert.equal(out.download,0,'세기만은 받지 않는다');
  const lines=out.logs.join('\n');
  assert.match(lines,/방 1 · 2020년: [\d.]+초 · 메시지 5개.* · 문서 1개 · 문서 용량 0\.0MB · 기다림 0번/);
  assert.match(lines,/방 2: 텔레그램에서 찾지 못함 — 건너뜀/);
  assert.ok(!/-100|가상방/.test(lines),'로그에 방 번호·방 이름이 없다');
});

test('가짜 클라이언트(②): 시간 창이 닫히면 멈추고, 다시 돌리면 이어 하며(이미 있는 파일 건너뜀), 끝난 해는 건너뛴다',{skip:!hasPython&&'python3 없음'},()=>{
  const dir=mkdtempSync(join(tmpdir(),'tgbf2-'));
  try{
    const room=join(dir,'-1000000001001_가상방');mkdirSync(join(room,'messages','2020-11'),{recursive:true});
    writeFileSync(join(room,'messages','2020-11','10.json'),'{"원래":"수집기"}');
    const out=py(`${FAKE}
import glob
d=${JSON.stringify(dir)}
sp=os.path.join(d,"state.local.json")
cfg=t.load_config(json.dumps({"out_root":d,"rooms":[{"id":-1000000001001,"from":"2019-01-01","to":"2020-12-31"}]}))
r={}
# 0) 창 밖에서 시작: 아무것도 읽지 않는다
c=Fake([1001]); st={}
res=asyncio.run(t.run_all(c,cfg,st,sp,False,logs.append,now=clock([10]),sleep=nosleep))
r["outside"]=[res["stopped"],c.calls["dialogs"],c.calls["messages"]]
# 1) 1시 시작 → 2020년 쪽 두 개 읽은 뒤 7시(창 밖)가 되어 멈춤
c=Fake([1001]); st=t.load_state(sp)
res=asyncio.run(t.run_all(c,cfg,st,sp,False,logs.append,now=clock([1,1,1,7]),sleep=nosleep))
saved=t.load_state(sp)
r["first"]=[res["stopped"],[ [s["from"][:4],s["done"],s["messages_written"],s["skipped_existing"]] for s in res["segments"]],
  saved["rooms"]["-1000000001001:2020-01-01:2020-12-31"]]
# 2) 다시 실행(창 안) → 이어서 끝까지
c=Fake([1001]); st=t.load_state(sp)
res=asyncio.run(t.run_all(c,cfg,st,sp,False,logs.append,now=clock([2]),sleep=nosleep))
r["second"]=[res["stopped"],[[s["from"][:4],s["done"],s["messages_written"],s["skipped_existing"],s["docs_downloaded"]] for s in res["segments"]]]
files=sorted(os.path.relpath(p,d).replace(os.sep,"/").split("/",1)[1] for p in glob.glob(os.path.join(d,"*","*","*","*")))
r["files"]=files
# 3) 또 실행 → 끝난 해는 건너뛰고 텔레그램 메시지를 읽지 않는다
c=Fake([1001]); st=t.load_state(sp)
res=asyncio.run(t.run_all(c,cfg,st,sp,False,logs.append,now=clock([3]),sleep=nosleep))
r["third"]=[len(res["segments"]),c.calls["messages"]]
r["logs"]=logs
print(json.dumps(r,ensure_ascii=False))`);
    assert.deepEqual(out.outside,['window',0,0],'창 밖이면 대화 목록·메시지를 읽지 않는다');
    const [stop1,segs1,rs1]=out.first;
    assert.equal(stop1,'window');
    assert.equal(segs1.length,1);assert.equal(segs1[0][0],'2020');assert.equal(segs1[0][1],false);
    assert.equal(rs1.done,false);assert.ok(rs1.oldest_id>0,'읽던 자리를 저장했다');
    const [stop2,segs2]=out.second;
    assert.equal(stop2,null);
    assert.deepEqual(segs2.map((s)=>[s[0],s[1]]),[['2020',true],['2019',true]]);
    // 2020년 5개 = 1차 + 2차 새로 씀 + 수집기 파일 1개(이미 있음), 2019년 4개
    assert.equal(segs1[0][2]+segs1[0][3]+segs2[0][2]+segs2[0][3],5);assert.equal(segs2[1][2],4);
    assert.equal(segs1[0][3]+segs2[0][3],1,'수집기 파일 하나는 건너뜀');
    assert.equal(readFileSync(join(room,'messages','2020-11','10.json'),'utf8'),'{"원래":"수집기"}');
    assert.deepEqual(out.files,['files/2019-05/3_가상_공문.hwp','files/2020-06/8_가상_표.xlsx',
      'messages/2019-02/2.json','messages/2019-05/3.json','messages/2019-09/4.json','messages/2019-12/5.json',
      'messages/2020-01/6.json','messages/2020-04/7.json','messages/2020-06/8.json','messages/2020-08/9.json','messages/2020-11/10.json'],
      '구간 밖(2018·2021) 메시지는 쓰지 않고, UTC 10시 = 한국 19시인 2019-12-31 메시지는 2019년 구간·2019-12 폴더에 간다');
    assert.deepEqual(out.third,[0,0],'끝난 해는 건너뛴다');
    const lines=out.logs.join('\n');
    assert.match(lines,/시간 창이 닫혀 멈춤/);assert.match(lines,/이미 끝남 — 건너뜀/);
    assert.ok(!/-100|가상방/.test(lines),'로그에 방 번호·방 이름이 없다');
  }finally{rmSync(dir,{recursive:true,force:true});}
});

test('더블클릭 실행 파일(②)과 앱 값 읽기: 파일 이름·내용은 영어(ASCII)·Windows 줄바꿈, 값은 환경 변수 → 자격 증명 순서',{skip:!hasPython&&'python3 없음'},()=>{
  const bats=readdirSync(SCRIPT_DIR).filter((n)=>n.endsWith('.bat')).sort();
  assert.deepEqual(bats,['stage1_measure.bat','stage1_status.bat','stage1_write.bat']);
  for(const n of bats){
    assert.match(n,/^[a-z0-9_]+\.bat$/,'파일 이름은 영어만');
    const b=readFileSync(join(SCRIPT_DIR,n),'latin1');
    assert.ok(!/[^\x00-\x7f]/.test(b),`${n}: 한글 없음(명령 창 글자 깨짐 방지)`);
    assert.ok(b.split('\n').slice(0,-1).every((l)=>l.endsWith('\r')),`${n}: Windows 줄바꿈`);
    assert.match(b,/chcp 65001/);assert.match(b,/PYTHONIOENCODING=utf-8/);assert.match(b,/cd \/d "%~dp0"/);
    assert.match(b,/--config backfill\.local\.json/);
    assert.ok(!/TG_API|api_hash|set TG_/i.test(b),`${n}: 앱 값을 담지 않는다`);
  }
  assert.ok(!/--ignore-window/.test(readFileSync(join(SCRIPT_DIR,'stage1_write.bat'),'latin1')),'저장 실행은 시간 창을 지킨다');
  const attrs=readFileSync(new URL('../../.gitattributes',import.meta.url),'utf8');
  assert.match(attrs,/scripts\/tg-backfill\/\*\.bat text eol=crlf/);
  const out=py(`
cred={"credential":{"service":"가상-자격","id_user":"가상-id","hash_user":"가상-hash"}}
store={("가상-자격","가상-id"):"12345",("가상-자격","가상-hash"):"가상값"}
get=lambda s,u: store.get((s,u))
r=[t.api_values(cred,env={"TG_API_ID":"1","TG_API_HASH":"h"},keyring_get=get),
   t.api_values(cred,env={},keyring_get=get),
   t.api_values({},env={},keyring_get=get),
   t.api_values({"credential":{"service":"x"}},env={},keyring_get=get)]
print(json.dumps(r,ensure_ascii=False))`);
  assert.deepEqual(out,[['1','h'],['12345','가상값'],['',''],['','']]);
});
