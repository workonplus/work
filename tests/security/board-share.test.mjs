// 보드 링크 공유(docs/design/board-share-security.md): 실제 handler 두 개 + 가짜 저장소. Supabase·운영 접근 없음, 가짜 자료만.
// 지키는 것(위협 표): T1~T3 응답에 본문·주소·원본 번호 없음, T6 남의 보드, T7 사본 직접 쓰기 없음, T9 닫힌 링크 같은 답, T11 전화번호 가림, T12 사진 짝 확인, T16 미리보기, T19·T20 멈춤·보드 삭제.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';

const {createShareMediaHandler}=await import('../../supabase/functions/share-page-media/handler.ts');
const {createShareReadHandler}=await import('../../supabase/functions/share-page-read/handler.ts');
const ORIGIN='https://work.bokdoong.com',READ='https://example.supabase.co/functions/v1/share-page-read',MEDIA='https://example.supabase.co/functions/v1/share-page-media';
const WS='20000000-0000-4000-8000-000000000001',B='babc1234',NOW=Date.parse('2026-12-24T00:00:00Z');
const u=n=>`50000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const sha=t=>createHash('sha256').update(Buffer.from(t,'hex')).digest('hex');
const UUID_ANY=/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

// 주인 작업공간 하나를 흉내 낸 저장소. token 'good' = 주인, 'other' = 다른 사람(owner RLS: 아무 줄도 안 보임).
function world(){
 const s={now:NOW,full:true,boards:new Map([[B,{workspace_id:WS,name:'가상 보드',bg:'sage'}]]),pages:new Map(),links:new Map(),pairs:new Map(),rows:new Map(),files:new Map(),seen:0,n:0,failLocks:false,calls:[],
  texts:[{id:u(1),body:'뿌리 010-2222-3333',x:0,y:0,kind:'topic',created_at:'2026-12-01T00:00:00Z'},{id:u(2),body:'가지',x:100,y:0,kind:'topic',parent_id:u(1),created_at:'2026-12-01T00:00:01Z'}],
  links_:[{id:u(9),from_text:u(1),to_note:u(11),shape:'curve',created_at:'2026-12-02T00:00:00Z'}],
  notes:[
   {id:u(11),kind:'note',title:'붙인 노트 제목',metadata:{boards:{[B]:{x:10,y:50,r:0,z:1}}},attachments:[],deleted_at:null,archived_at:null,created_at:'2026-12-01T00:00:02Z'},
   {id:u(12),kind:'note',title:'LOCKED-TITLE',metadata:{boards:{[B]:{x:10,y:90,r:0,z:2}},folder_id:u(90)},attachments:[],deleted_at:null,archived_at:null,created_at:'2026-12-01T00:00:03Z'},
   {id:u(13),kind:'note',title:'PHOTO-TITLE',metadata:{boards:{[B]:{x:10,y:130,r:0,z:3}}},attachments:[{drive_file_id:'DRIVE-PHOTO-ID',mime_type:'image/jpeg'}],deleted_at:null,archived_at:null,created_at:'2026-12-01T00:00:04Z'}],
  empty:[u(13)]};
 const owns=t=>t==='good';
 const id=()=>u(100+(++s.n));
 const board={
  async allowed(t){s.calls.push('allowed');if(s.failFeatures)throw new Error('x');return s.full;},
  async boardRow(t,b){return owns(t)?s.boards.get(b)??null:null;},
  async source(t){if(!owns(t)||s.failLocks)throw new Error('x');return {texts:s.texts,links:s.links_,notes:s.notes,emptyBody:s.empty,locks:{folders:[u(90)],covered:[u(90)],top_names:[]}};},
  async pair(t,b){if(!owns(t))return null;const p=[...s.pairs.values()].find(p=>p.board_id===b);return p?{page_id:p.page_id,taken_at:p.taken_at,source_hash:p.source_hash,views:p.views}:null;},
  async createPage(t,ws,title){if(!owns(t)||ws!==WS)return null;const p=id();s.pages.set(p,{id:p,title,blocks:[],status:'draft'});s.calls.push('createPage');return p;},
  async setPage(t,p,patch){if(!owns(t)||!s.pages.has(p))return false;Object.assign(s.pages.get(p),patch);s.calls.push('page:'+patch.status);return true;},
  async link(t,p){const l=[...s.links.values()].find(l=>l.page_id===p);return owns(t)&&l?{id:l.id,token:l.token}:null;},
  async createLink(t,ws,p){if(!owns(t))return null;const l={id:id(),page_id:p,token:(s.links.size?'cd':'ab').repeat(32),expires_at:null,disabled_at:null};l.token_hash=sha(l.token);s.links.set(l.id,l);return {id:l.id,token:l.token};},
  async setLink(t,l,until){if(!owns(t)||!s.links.has(l))return false;Object.assign(s.links.get(l),{expires_at:until,disabled_at:null});return true;},
  async pairInsert(row){s.calls.push('pairInsert');s.pairs.set(row.page_id,{...row,snapshot:null,taken_at:null,source_hash:null,views:0});return true;},
  async pairUpdate(p,patch){s.calls.push('pairUpdate');if(!s.pairs.has(p))return false;Object.assign(s.pairs.get(p),patch);return true;},
 };
 const media=createShareMediaHandler({
  async userId(t){return t==='good'||t==='other'?t:null;},
  async rowsFor(t,p,ids){return owns(t)?[...s.rows.values()].filter(r=>r.page_id===p&&ids.includes(r.id)):[];},
  async rowsForPage(t,p){return owns(t)?[...s.rows.values()].filter(r=>r.page_id===p):[];},
  async removeFile(p){s.files.delete(p);return true;},
  async deleteRow(t,i){s.rows.delete(i);return true;},
  board},{now:()=>s.now,log:()=>{}});
 const read=createShareReadHandler({
  async linkByHash(x){return [...s.links.values()].find(l=>l.token_hash===x)??null;},
  async pageById(i){return s.pages.get(i)??null;},
  async mediaForPage(p,ids){return [...s.rows.values()].filter(r=>r.page_id===p&&ids.includes(r.id));},
  async signMedia(path){return s.files.has(path)?`https://x.supabase.co/storage/v1/object/sign/share-page-media/${path}?token=sig`:null;},
  async boardForPage(p){if(s.failPair)throw new Error('x');const r=s.pairs.get(p);return r?{board_id:r.board_id,snapshot:r.snapshot,taken_at:r.taken_at}:null;},
  async boardSeen(p){s.seen++;},
  async noteForPage(){return null;},async noteById(){return null;},
 },{now:()=>s.now,log:()=>{}});
 const call=(body,token='good')=>media(new Request(MEDIA,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}));
 const open=body=>read(new Request(READ,{method:'POST',headers:{Origin:'https://share.workonplus.com','Content-Type':'application/json'},body:JSON.stringify(body)}));
 const addPhoto=(page,i)=>{const row={id:u(i),page_id:page,storage_path:`${page}/${u(i)}.jpg`};s.rows.set(row.id,row);s.files.set(row.storage_path,1);return row.id;};
 return {s,call,open,addPhoto};
}
const full=async r=>({status:r.status,body:await r.text(),headers:[...r.headers.entries()].sort()});

test('공유 → 링크로 열기: 적어 둔 칸만 나가고 본문·주소·원본 번호·작업공간이 없다',async()=>{
 const {s,call,open}=world();
 const made=await call({action:'board_share',board:B});
 assert.equal(made.status,200);
 const m=await made.json();
 assert.match(m.token,/^[0-9a-f]{64}$/);assert.equal(m.until,'2027-01-23T00:00:00.000Z','기본 30일');
 assert.deepEqual(s.calls.filter(c=>c!=='createPage'),['allowed','pairInsert','pairUpdate','page:published'],'허용 확인 → 사본 → 열기 차례');
 const r=await open({token:m.token});
 assert.equal(r.status,200);
 const raw=await r.text(),body=JSON.parse(raw);
 assert.deepEqual(Object.keys(body).sort(),['board','ok','page']);
 assert.deepEqual(body.page,{kind:'board',title:'가상 보드'});
 assert.deepEqual(Object.keys(body.board).sort(),['at','bg','boxes','lines','photos','title','until','v']);
 for(const bad of ['LOCKED-TITLE','PHOTO-TITLE','DRIVE-PHOTO-ID','010-2222-3333',WS,B,'workspace','note_id','drive','raw_text','metadata','attachments','media','source_hash','views','page_id','board_id'])assert.ok(!raw.includes(bad),`응답에 ${bad}`);
 assert.doesNotMatch(raw,UUID_ANY,'원본·사본 번호 모양 없음(사진 없음)');
 assert.deepEqual(body.board.boxes.map(b=>[b.id,b.kind,b.text]),[['n1','topic','뿌리 ●●●'],['n2','topic','가지'],['n3','note','붙인 노트 제목'],['n4','locked',undefined],['n5','photo',undefined]]);
 assert.equal(body.board.boxes[1].parent,'n1');
 assert.deepEqual(body.board.lines.map(l=>[l.from,l.to]),[['n1','n3']]);
 assert.deepEqual(body.board.photos,{});
 assert.equal(s.seen,1,'본 횟수는 숫자 하나');
 assert.match(r.headers.get('Cache-Control'),/no-store/);assert.match(r.headers.get('X-Robots-Tag'),/noindex/);
});

test('읽는 쪽이 한 번 더 거른다: 사본 줄에 뜻밖의 칸이 있어도 응답에 없다',async()=>{
 const {s,call,open}=world();
 const m=await (await call({action:'board_share',board:B})).json();
 const pair=[...s.pairs.values()][0];
 pair.snapshot={...pair.snapshot,workspace_id:WS,owner_id:u(77),boxes:[...pair.snapshot.boxes,{id:'n9',kind:'note',x:0,y:0,text:'제목',body:'SECRET-BODY',note_id:u(11),src:'drive:DRIVE-ID',href:'https://drive.example/x'}]};
 const raw=await (await open({token:m.token})).text();
 for(const bad of ['SECRET-BODY','DRIVE-ID','https://drive',WS,u(77),u(11),'note_id','owner_id'])assert.ok(!raw.includes(bad),bad);
 assert.ok(raw.includes('"n9"'));
});

test('닫힌 링크는 있던 적도 모르게 — 없는 링크와 상태·본문·머리가 같다',async()=>{
 const never=await full(await world().open({token:'9'.repeat(64)}));
 assert.equal(never.status,404);assert.equal(never.body,'{"error":"not_found"}');
 const cases={
  '기한 지남':async w=>{w.s.now=Date.parse('2027-01-23T00:00:01Z');},
  '링크 끔':async w=>{[...w.s.links.values()][0].disabled_at='2026-12-24T00:00:00Z';},
  '공유 멈춤':async w=>{assert.equal((await w.call({action:'board_stop',board:B})).status,200);},
  '보드 삭제(board_id 빔)':async w=>{[...w.s.pairs.values()][0].board_id=null;},
  '사본 비어 있음':async w=>{[...w.s.pairs.values()][0].snapshot=null;},
  '사본 모양 깨짐':async w=>{[...w.s.pairs.values()][0].snapshot={v:9};},
  '휴지통(archived)':async w=>{[...w.s.pages.values()][0].status='archived';},
 };
 for(const [name,close] of Object.entries(cases)){
  const w=world();
  const m=await (await w.call({action:'board_share',board:B})).json();
  assert.equal((await w.open({token:m.token})).status,200,name+' 전');
  const seen=w.s.seen;
  await close(w);
  for(const body of [{token:m.token},{token:m.token,head:true},{token:m.token,preview:true},{token:m.token,image:true}])assert.deepEqual(await full(await w.open(body)),never,name);
  assert.equal(w.s.seen,seen,name+': 닫힌 링크는 세지 않는다');
 }
});

test('공유 멈춤: 닫기 → 사본 비움 → 사진 지움, 다시 공유하면 같은 주소가 살아난다',async()=>{
 const w=world(),{s,call,open}=w;
 const m=await (await call({action:'board_share',board:B,days:7})).json();
 assert.equal(m.until,'2026-12-31T00:00:00.000Z');
 const page=[...s.pages.keys()][0];
 w.addPhoto(page,201);
 s.calls.length=0;
 assert.equal((await call({action:'board_stop',board:B})).status,200);
 assert.deepEqual(s.calls,['page:draft','pairUpdate']);
 assert.equal([...s.pairs.values()][0].snapshot,null);assert.equal(s.rows.size,0);assert.equal(s.files.size,0);
 assert.equal((await open({token:m.token})).status,404);
 const again=await (await call({action:'board_share',board:B,days:0})).json();
 assert.equal(again.token,m.token);assert.equal(again.until,null);
 assert.equal((await open({token:m.token})).status,200);
 assert.equal((await call({action:'board_stop',board:'bnone000'})).status,404);
});

test('남의 보드·로그인 없음·모르는 키: 아무것도 만들지 않는다',async()=>{
 const {s,call}=world();
 assert.equal((await call({action:'board_share',board:B},'other')).status,404);
 assert.equal((await call({action:'board_scan',board:B},'other')).status,404);
 assert.equal((await call({action:'board_stop',board:B},'other')).status,404);
 assert.equal((await call({action:'board_share',board:B},'')).status,401);
 assert.equal((await call({action:'board_share',board:B},'bad')).status,401);
 for(const body of [{action:'board_share',board:B,snapshot:{v:1}},{action:'board_share',board:B,workspace_id:WS},{action:'board_share',board:B,days:365},{action:'board_share',board:'../x'},{action:'board_share',board:B,reveal:'all'},
  {action:'board_share',board:B,photos:{[u(13)]:'x'}},{action:'board_scan',board:B,days:7},{action:'board_stop',board:B,page_id:u(1)},{action:'board_share',board:B,prepare:false}])assert.equal((await call(body)).status,400,JSON.stringify(body));
 assert.equal(s.pages.size,0);assert.equal(s.pairs.size,0);assert.equal(s.links.size,0);
 // 잠금 목록을 못 읽으면 공유하지 않는다(닫힘 쪽으로 실패)
 s.failLocks=true;
 assert.equal((await call({action:'board_share',board:B})).status,503);
 assert.equal(s.pairs.size,0);
});

test('운영자 작업공간 전용: 전체 기능 키가 없거나 못 읽으면 403 feature_off, 원본을 읽지도 무엇을 만들지도 않는다. 공유 멈춤은 된다',async()=>{
 const {s,call,open}=world();
 const m=await (await call({action:'board_share',board:B})).json();
 for(const off of [x=>{x.full=false;},x=>{x.failFeatures=true;}]){
  off(s);
  let read=0;const before=JSON.stringify([...s.pairs.values()]);
  const src=s.texts;Object.defineProperty(s,'texts',{get(){read++;return src;},configurable:true});
  for(const body of [{action:'board_scan',board:B},{action:'board_share',board:B},{action:'board_share',board:B,prepare:true},{action:'board_share',board:'bnone000'}]){
   const r=await call(body);assert.equal(r.status,403);assert.deepEqual(await r.json(),{error:'feature_off'});
  }
  assert.equal(read,0,'원본을 읽지 않는다');assert.equal(JSON.stringify([...s.pairs.values()]),before);
  Object.defineProperty(s,'texts',{value:src,writable:true,configurable:true});
  s.full=true;s.failFeatures=false;
 }
 // 받는 사람 쪽 경계는 그대로: 이미 연 링크는 주인이 멈출 때까지 열려 있고, 줄인 작업공간도 멈출 수는 있다.
 s.full=false;
 assert.equal((await open({token:m.token})).status,200);
 assert.equal((await call({action:'board_stop',board:B})).status,200);
 assert.equal((await open({token:m.token})).status,404);
});

test('공유 창(board_scan): 찾은 전화번호·사진 상자·바뀜 여부, 쓰기 없음',async()=>{
 const {s,call}=world();
 const a=await (await call({action:'board_scan',board:B})).json();
 assert.deepEqual(a,{ok:true,shared:false,changed:false,found:[{kind:'phone',value:'010-2222-3333'}],photos:[u(13)],counts:{boxes:5,lines:1,photos:0}});
 assert.equal(s.pages.size+s.pairs.size+s.links.size,0);
 await call({action:'board_share',board:B});
 const b=await (await call({action:'board_scan',board:B})).json();
 assert.equal(b.shared,true);assert.equal(b.changed,false);assert.equal(b.views,0);assert.match(b.page_id,UUID_ANY);
 s.texts[1].body='가지 고침';
 assert.equal((await (await call({action:'board_scan',board:B})).json()).changed,true);
});

test('켠 전화번호만 남고, 사진은 이 페이지 소속으로 확인된 짝만 나간다',async()=>{
 const w=world(),{s,call,open}=w;
 const prep=await (await call({action:'board_share',board:B,prepare:true})).json();
 assert.match(prep.page_id,UUID_ANY);
 assert.equal([...s.pages.values()][0].status,'draft','준비만 — 아직 닫혀 있음');
 const mine=w.addPhoto(prep.page_id,301),stray=w.addPhoto(u(999),302),unused=w.addPhoto(prep.page_id,303);
 const m=await (await call({action:'board_share',board:B,reveal:['010-2222-3333'],photos:{[u(13)]:mine,[u(12)]:mine,[u(1)]:stray}})).json();
 assert.equal(m.counts.photos,1);
 assert.ok(!s.rows.has(unused),'쓰지 않는 사본 사진은 지운다');
 const body=await (await open({token:m.token})).json();
 assert.equal(body.board.boxes[0].text,'뿌리 010-2222-3333');
 assert.deepEqual(body.board.boxes.filter(b=>b.photo).map(b=>[b.id,b.kind]),[['n5','photo']]);
 assert.deepEqual(Object.keys(body.board.photos),['p1']);
 assert.match(body.board.photos.p1,/^https:\/\/x\.supabase\.co\/storage\/v1\/object\/sign\/share-page-media\//);
 // 사진 주소를 뺀 나머지에는 번호 모양이 없다. 다른 페이지 사진·원본 Drive 번호는 어디에도 없다.
 const rest=JSON.stringify({...body,board:{...body.board,photos:{}}});
 assert.doesNotMatch(rest,UUID_ANY);
 const raw=JSON.stringify(body);
 for(const bad of [stray,u(999),'DRIVE-PHOTO-ID',u(13),WS])assert.ok(!raw.includes(bad),bad);
});

test('그려진 자리(rects): 숫자 넷만 받아 자리·크기를 바꾼다. 글자는 400',async()=>{
 const {s,call,open}=world();
 assert.equal((await call({action:'board_share',board:B,rects:{[u(2)]:[1,2,3,'<b>']}})).status,400);
 assert.equal((await call({action:'board_share',board:B,rects:{'n2':[1,2,3,4]}})).status,400);
 const m=await (await call({action:'board_share',board:B,rects:{[u(2)]:[300.5,40,120,36],[u(11)]:[1e12,0,10,10],[u(555)]:[0,0,1,1]}})).json();
 const body=await (await open({token:m.token})).json();
 const b=body.board.boxes[1];
 assert.deepEqual([b.x,b.y,b.w,b.h,b.laid],[300.5,40,120,36,true]);
 assert.equal(body.board.boxes.length,4,'범위를 벗어난 자리의 칸은 떨어진다');
});

test('링크 미리보기에는 보드 이름만, 그림 없음',async()=>{
 const {call,open}=world();
 const m=await (await call({action:'board_share',board:B})).json();
 for(const mode of ['head','preview'])assert.deepEqual(await (await open({token:m.token,[mode]:true})).json(),{ok:true,page:{title:'가상 보드'}});
 assert.equal((await open({token:m.token,image:true})).status,404);
});

test('사본 표를 못 읽을 때(적용 전 배포·일시 오류): 빈 페이지를 보여 주지 않고 503, 블록 있는 옛 페이지는 그대로',async()=>{
 const {s,call,open}=world();
 const m=await (await call({action:'board_share',board:B})).json();
 s.failPair=true;
 const r=await open({token:m.token});
 assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'unavailable'});
 const page=[...s.pages.values()][0];page.blocks=[{type:'summary',text:'옛 페이지'}];
 assert.equal((await open({token:m.token})).status,200);
});

test('코드 경계: 본문 칸을 읽지 않고, 사본 쓰기는 서버 키 두 곳뿐, DB 파일은 승인형 규칙을 지난다',()=>{
 const media=readFileSync('supabase/functions/share-page-media/index.ts','utf8');
 const start=media.indexOf('\n  board: {'),end=media.indexOf('\n  },\n',start);
 assert.ok(start>0&&end>start);
 const block=media.slice(start,end).replace(/\/\/.*$/gm,'');
 assert.doesNotMatch(block,/select\("\*"\)|\bdoc\b|,raw_text|raw_text,/,'노트 본문 칸을 고르지 않는다');
 assert.match(block,/\.eq\("raw_text", ""\)/,'본문이 빈 노트만 번호로 묻는다');
 assert.deepEqual(block.match(/admin\.from\("[a-z_]+"\)\.[a-z]+/g),['admin.from("app_board_share_pages").insert','admin.from("app_board_share_pages").update']);
 assert.doesNotMatch(block,/admin\.(rpc|storage|auth)/);
 assert.match(media,/isDelegatedToken\(token\)/,'위임 열쇠 거절은 그대로');
 assert.match(block,/asUser\(token\)\.rpc\("app_my_features"\)[\s\S]{0,120}data\.includes\("full_app"\)/,'허용 판정은 호출자 토큰 + 서버 허용 표');
 const read=readFileSync('supabase/functions/share-page-read/index.ts','utf8');
 assert.match(read,/from\("app_board_share_pages"\)\s*\.select\("board_id,snapshot,taken_at"\)\s*\.eq\("page_id", pageId\)/);
 assert.doesNotMatch(read,/app_note_boards|app_note_board_texts|app_note_board_links/,'공개 읽기는 원본 보드 표를 읽지 않는다');
 const shared=readFileSync('supabase/functions/_shared/board-share.mjs','utf8').replace(/\/\/.*$/gm,'');
 assert.doesNotMatch(shared,/raw_text|\.doc\b|fetch\(|Deno\./);
 const stem='20261226110000_board_share',code=readFileSync(`supabase/migrations/${stem}.sql`,'utf8').replace(/--.*$/gm,'');
 assert.doesNotMatch(code,/to\s+(?:anon|public)\b|security definer|disable row level|alter policy|drop policy|rtw_|alter table public\.app_(?!board_share_pages)/i);
 assert.match(code,/revoke all on table public\.app_board_share_pages from public, anon, authenticated, service_role;/);
 assert.match(code,/for select to authenticated\s+using \(workspace_id = any \(array\(select private\.app_my_owner_workspaces\(\)\)\)\);/,'owner 읽기 정책 하나, 한 번만 묻기');
 assert.doesNotMatch(code,/grant[^;]*(insert|update|delete)[^;]*to authenticated/i);
 assert.doesNotMatch(code,/grant select \([^)]*\bsnapshot\b[^)]*\)[^;]*to authenticated/);
 assert.match(code,/revoke all on function public\.app_board_share_seen\(uuid\) from public, anon, authenticated, service_role;\s*grant execute on function public\.app_board_share_seen\(uuid\) to service_role;/);
 for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version:'20261226110000',runId:'1',root:process.cwd()});assert.equal(plan.rules,'expanded');assert.equal(plan.summaryLines.length,3);}
 assert.match(readFileSync(`docs/${stem}.rollback.sql`,'utf8'),/where board_id is not null and snapshot is not null\) then\s+raise exception/);
 assert.match(readFileSync(`docs/${stem}.summary.md`,'utf8'),/무엇이 바뀌나:[\s\S]*잘못되면:[\s\S]*되돌리는 법:/);
});
