// 보드 링크 공유(docs/design/board-share-security.md): 사본 짓기·거르기 단위 시험. 가짜 자료만.
// 지키는 것: 허용 목록(적은 칸만), 원본 번호·Drive 번호·작업공간·노트 본문 없음, 잠근·다른 종류 기록은 자리만, 전화번호·메일 기본 가림.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildBoard,cleanBoard,scanText,maskText,noteKind,sourceHash,LIMITS} from '../supabase/functions/_shared/board-share.mjs';

const WS='10000000-0000-4000-8000-000000000001',B='babc1234';
const u=n=>`20000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const LOCKED_FOLDER=u(900),SUB=u(901);
const place=(x,extra={})=>({x,y:10,r:0,z:1,...extra});
const note=(n,over={})=>({id:u(n),kind:'note',title:`노트${n}`,metadata:{boards:{[B]:place(n*10)}},attachments:[],deleted_at:null,archived_at:null,created_at:`2026-12-0${n%9+1}T00:00:00Z`,workspace_id:WS,raw_text:'본문비밀 SECRET-BODY',doc:{v:'ed1',doc:{type:'doc',content:[{type:'text',text:'SECRET-BODY'}]}},...over});
const source=()=>({boardId:B,board:{name:'가상 보드',bg:'sand'},at:'2026-12-24T00:00:00Z',
 texts:[
  {id:u(1),body:'뿌리 주제',x:0,y:0,w:180,h:40,kind:'topic',shape:'round',font:2,ord:0,created_at:'2026-12-01T00:00:00Z',workspace_id:WS,board_id:B},
  {id:u(2),body:'연락 010-1234-5678 / a@example.com',x:200,y:0,kind:'topic',parent_id:u(1),ord:1,side:1,created_at:'2026-12-01T00:00:01Z'},
  {id:u(3),body:'주민 900101-1234567 카드 1234-5678-9012-3456 계좌 110-123-456789',x:0,y:100,kind:'sticky',created_at:'2026-12-01T00:00:02Z'},
  {id:u(4),body:'사진칸',x:0,y:200,kind:'photo',photo_src:'gdrive',photo_key:'DRIVEKEY-XYZ',created_at:'2026-12-01T00:00:03Z'},
  {id:u(5),body:'<img src=x onerror=alert(1)>\u0000\u202e',x:0,y:300,kind:'label',created_at:'2026-12-01T00:00:04Z',parent_note:u(11)},
 ],
 notes:[
  note(11,{metadata:{boards:{[B]:place(110,{label:'별명 카드',w:200,color:3})}}}),
  note(12,{metadata:{boards:{[B]:place(120)},folder_id:SUB},title:'잠긴 제목 LOCKED-TITLE'}),
  note(13,{kind:'diary',title:'일기 제목 DIARY-TITLE'}),
  note(14,{deleted_at:'2026-12-02T00:00:00Z',title:'지운 노트 TRASH-TITLE'}),
  note(15,{attachments:[{drive_file_id:'DRIVE-PHOTO-ID',mime_type:'image/jpeg',name:'p.jpg'}],title:'사진 노트 PHOTO-TITLE'}),
  note(16,{attachments:[{drive_file_id:'DRIVE-FILE-ID',mime_type:'application/pdf',name:'파일.pdf'}],title:'회의자료.pdf'}),
  note(17,{metadata:{boards:{bother99:place(1)}},title:'다른 보드 OTHER-BOARD'}),
  note(18,{metadata:{boards:{[B]:place(180)},folder:'잠근이름'},title:'옛 폴더 잠김 OLD-LOCK'}),
  note(19,{archived_at:'2026-12-02T00:00:00Z',title:'보관 ARCHIVE-TITLE'}),
 ],
 emptyBody:new Set([u(15),u(16)]),
 locks:{folders:[LOCKED_FOLDER],covered:[LOCKED_FOLDER,SUB],top_names:['잠근이름']},
 links:[
  {id:u(51),from_text:u(1),to_note:u(11),shape:'curve',dash:'solid',ends:'end',label:'관계 010-9999-8888',created_at:'2026-12-03T00:00:00Z'},
  {id:u(52),from_note:u(14),to_text:u(1),shape:'line',created_at:'2026-12-03T00:00:01Z'},
  {id:u(53),from_x:5,from_y:6,to_text:u(2),shape:'elbow',color:2,width:3,created_at:'2026-12-03T00:00:02Z'},
 ]});
const text=v=>JSON.stringify(v);
const SECRETS=['SECRET-BODY','본문비밀','LOCKED-TITLE','DIARY-TITLE','TRASH-TITLE','ARCHIVE-TITLE','OTHER-BOARD','OLD-LOCK','PHOTO-TITLE','DRIVE-PHOTO-ID','DRIVE-FILE-ID','DRIVEKEY-XYZ','gdrive','p.jpg',WS,B,'workspace','drive_file_id','raw_text','attachments','metadata','mime'];

test('사본: 허용 목록만 — 본문·원본 번호·Drive 번호·작업공간·잠근 제목이 없다',()=>{
 const r=buildBoard(source());
 assert.equal(r.ok,true);
 const s=text(r.snapshot);
 for(const bad of SECRETS)assert.ok(!s.includes(bad),`사본에 ${bad}`);
 assert.doesNotMatch(s,/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/,'원본 uuid 없음(사진을 고르지 않았으므로 사본 사진 번호도 없음)');
 const kinds=Object.fromEntries(r.snapshot.boxes.map(b=>[b.text||b.kind+b.x,b.kind]));
 assert.equal(r.snapshot.boxes.length,5+6,'상자 5 + 노트 6(지운·보관·다른 보드 제외)');
 assert.deepEqual(r.snapshot.boxes.filter(b=>b.kind==='locked').map(b=>Object.keys(b).sort()),[['id','kind','x','y','z'],['id','kind','x','y','z'],['id','kind','x','y','z']],'잠긴 칸은 자리만');
 assert.equal(kinds['별명 카드'],'note');assert.equal(kinds['회의자료.pdf'],'file');
 assert.ok(r.snapshot.boxes.every(b=>/^n\d+$/.test(b.id)));
 // 허용 목록에 없는 칸은 하나도 없다
 const allowed=new Set(['id','kind','x','y','w','h','text','parent','ord','side','collapsed','pinned','color','font','stroke','stroke_w','alpha','ink','shape','align','dash','bold','z','r','photo','crop']);
 for(const b of r.snapshot.boxes)for(const k of Object.keys(b))assert.ok(allowed.has(k),`상자 칸 ${k}`);
 assert.deepEqual(Object.keys(r.snapshot).sort(),['at','bg','boxes','lines','media','title','v']);
});

test('선: 빠진 상자에 이어진 선은 빠지고, 끝은 새 번호·점 자리만',()=>{
 const r=buildBoard(source());
 assert.equal(r.snapshot.lines.length,2);
 const [a,b]=r.snapshot.lines;
 assert.match(a.from,/^n\d+$/);assert.match(a.to,/^n\d+$/);
 assert.equal(b.from_x,5);assert.equal(b.shape,'elbow');
 const child=r.snapshot.boxes.find(x=>x.kind==='label');
 assert.equal(child.parent,r.snapshot.boxes.find(x=>x.text==='별명 카드').id,'카드 아래 가지도 새 번호로');
});

test('전화번호·메일: 기본 가림, 켠 글자만 남고 주민·카드·계좌 모양은 늘 가림',()=>{
 const r=buildBoard(source());
 const s=text(r.snapshot);
 for(const bad of ['010-1234-5678','a@example.com','010-9999-8888','900101-1234567','1234-5678-9012-3456','110-123-456789'])assert.ok(!s.includes(bad),bad);
 assert.deepEqual(r.found,[{kind:'mail',value:'a@example.com'},{kind:'phone',value:'010-1234-5678'},{kind:'phone',value:'010-9999-8888'}]);
 const open=buildBoard({...source(),reveal:new Set(['010-1234-5678','900101-1234567','110-123-456789'])});
 const t=text(open.snapshot);
 assert.ok(t.includes('010-1234-5678'));
 for(const bad of ['a@example.com','010-9999-8888','900101-1234567','110-123-456789'])assert.ok(!t.includes(bad),bad);
 assert.equal(maskText('문의 02-123-4567, 2026-12-24 회의, 3-2 대 1'),'문의 ●●●, 2026-12-24 회의, 3-2 대 1');
 assert.equal(maskText('가 (010)1234-5678 나 02)123-4567 다 (2026) 12-24'),'가 ●●● 나 ●●● 다 (2026) 12-24','괄호로 감싼 번호도 가린다');
 assert.deepEqual(scanText('x@y.kr +82 10-1234-5678'),[{kind:'mail',value:'x@y.kr'},{kind:'phone',value:'+82 10-1234-5678'}]);
});

test('사진: 고른 것(서버가 확인한 짝)만 번호가 붙고, 나머지는 자리만',()=>{
 const none=buildBoard(source());
 assert.deepEqual(none.photoBoxes.sort(),[u(15),u(4)].sort());
 assert.deepEqual(none.snapshot.media,{});
 assert.ok(none.snapshot.boxes.filter(b=>b.kind==='photo').every(b=>!b.photo&&!('text' in b)));
 const M='30000000-0000-4000-8000-000000000009';
 const one=buildBoard({...source(),photos:new Map([[u(15),M],[u(1),M],[u(4),'not-a-uuid']])});
 assert.deepEqual(one.snapshot.media,{p1:M});
 assert.equal(one.snapshot.boxes.filter(b=>b.photo).length,1,'사진 상자가 아닌 칸·모양 틀린 번호는 무시');
});

test('거르기(읽는 쪽): 뜻밖의 칸이 든 사본도 허용 목록으로 떨어진다',()=>{
 const dirty={v:1,title:'보드',at:'2026-12-24T00:00:00Z',workspace_id:WS,owner:'x',boxes:[
  {id:'n1',kind:'note',x:1,y:2,text:'제목',body:'SECRET-BODY',raw_text:'SECRET-BODY',note_id:u(1),src:'drive:ABC',url:'https://drive.example/abc',workspace_id:WS},
  {id:'n2',kind:'locked',x:1,y:2,text:'LOCKED-TITLE',color:3,photo:'p1'},
  {id:u(3),kind:'topic',x:1,y:2,text:'원본 번호 상자'},
  {id:'n4',kind:'weird',x:1,y:2},{id:'n5',kind:'photo',x:0,y:0,photo:'p2',text:'PHOTO-TITLE'},
  {id:'n6',kind:'topic',x:0,y:0,parent:'n7'},{id:'n7',kind:'topic',x:0,y:0,parent:'n6'}],
  lines:[{id:'l1',from:'n1',to:'n2',label:'x',from_note:u(1)},{id:'l2',from:'n1',to:'n99'}],media:{p1:u(8),p2:'drive:ABC'}};
 const c=cleanBoard(dirty);
 const s=text(c.board);
 for(const bad of ['SECRET-BODY','LOCKED-TITLE','PHOTO-TITLE','drive','https://',WS,'note_id','owner',u(1),u(3)])assert.ok(!s.includes(bad),bad);
 assert.deepEqual(c.board.boxes.map(b=>b.id),['n1','n2','n5','n6','n7']);
 assert.deepEqual(c.media,{});
 assert.equal(c.board.lines.length,1);
 assert.ok(!(c.board.boxes[3].parent&&c.board.boxes[4].parent),'돌고 도는 가지는 끊는다');
 for(const bad of [null,{},{v:2,boxes:[],lines:[],at:'2026-12-24T00:00:00Z'},{v:1,boxes:[],lines:[],at:'어제'},{v:1,boxes:new Array(LIMITS.boxes+1).fill({}),lines:[],at:'2026-12-24T00:00:00Z'}])assert.equal(cleanBoard(bad),null);
});

test('노트 종류 판정과 한도·지문',async()=>{
 const locks={covered:[SUB],top_names:['잠근이름']},empty=new Set();
 assert.equal(noteKind({id:'a',kind:'note',metadata:{folder_id:SUB}},empty,locks),'locked');
 assert.equal(noteKind({id:'a',kind:'note',metadata:{folder_id:u(5),folder:'잠근이름'}},empty,locks),'note','폴더 번호가 있으면 이름으로 보지 않는다');
 assert.equal(noteKind({id:'a',kind:'note',metadata:{folder:'잠근이름 '}},empty,locks),'locked','옛 폴더 이름의 앞뒤 빈칸은 화면과 같이 떼고 견준다');
 assert.equal(noteKind({id:'a',kind:'family_note',metadata:{}},empty,locks),'locked');
 assert.equal(noteKind({id:'a',kind:'note',metadata:{},attachments:[{drive_file_id:'x',mime_type:'image/png'}]},empty,locks),'note','본문이 비었는지 모르면 사진 칸으로 보지 않는다');
 const many={...source(),texts:Array.from({length:LIMITS.boxes+1},(_,i)=>({id:u(1000+i),body:'x',x:0,y:0,kind:'topic'})),notes:[],links:[]};
 assert.deepEqual(buildBoard(many),{ok:false,error:'too_big',what:'boxes'});
 const h1=await sourceHash(source()),h2=await sourceHash({...source(),reveal:new Set(['a@example.com'])});
 assert.match(h1,/^[0-9a-f]{64}$/);assert.equal(h1,h2,'고르기는 지문에 들지 않는다');
 const moved=source();moved.texts[0].x=5;
 assert.notEqual(await sourceHash(moved),h1);
});

test('전화번호: 복사하면서 낀 보이지 않는 글자·특수 줄표·전각·빗금 모양도 찾고 가린다',()=>{
 const z='\u200b',nb='\u00a0',shapes=[`010-${z}1234-${z}5678`,`010${nb}1234${nb}5678`,'010\u20111234\u20115678','010–1234–5678','010 - 1234 - 5678','０１０-１２３４-５６７８','010/1234/5678','010.1234.5678','1588-1234','+82 10-1234-5678','+82(0)10-1234-5678','tel-010-1234-5678','0507-1234-5678','(010)1234-5678','02)123-4567'];
 for(const p of shapes){
  assert.equal(scanText(`연락 ${p} 끝`).filter(f=>f.kind==='phone').length,1,`찾음 ${p}`);
  const out=maskText(`연락 ${p} 끝`).replace(/[^0-9]/g,'');
  assert.equal(out,'',`가림 ${p}`);
  const src=source();src.texts[0].body=`연락 ${p} 끝`;
  const r=buildBoard(src);assert.ok(r.found.some(f=>f.value===scanText(p)[0].value),`보드 ${p}`);
  assert.ok(!r.snapshot.boxes[0].text.match(/\d{4}/),`사본 ${p}`);
  const [{value}]=scanText(p);assert.ok(maskText(p,new Set([value])).includes(value),`켜면 보임 ${p}`);
 }
 for(const p of [`900101-${z}1234567`,'900101 – 1234567','1234–5678–9012–3456','110–123–456789',`110-${z}123-456789`])assert.doesNotMatch(maskText(p),/\d{3}/,`늘 가림 ${p}`);
 for(const keep of ['1950-1953','1588-1650','2026-12-24 ~ 2026-12-31','1,234,567원','10:30 - 11:30','3–4월'])assert.equal(maskText(keep).replace(/-/g,'–'),keep.replace(/-/g,'–'),`그대로 ${keep}`);
});

test('접힌 가지 아래는 사본에 없다(글·사진·찾은 번호·이은 선 모두)',()=>{
 const src=source();src.texts[0].collapsed=true;
 src.texts.push({id:u(6),body:'손자 GRANDCHILD',x:0,y:0,kind:'topic',parent_id:u(2),created_at:'2026-12-01T00:00:05Z'},{id:u(7),x:0,y:0,kind:'photo',parent_id:u(6),created_at:'2026-12-01T00:00:06Z'});
 const r=buildBoard(src),s=text(r.snapshot);
 assert.ok(s.includes('뿌리 주제'));assert.ok(!s.includes('연락'));assert.ok(!s.includes('GRANDCHILD'));
 assert.ok(!r.found.some(f=>f.value==='010-1234-5678'));assert.ok(!r.photoBoxes.includes(u(7)));
 assert.equal(r.snapshot.lines.length,1,'접힌 상자에 이은 선은 빠진다');
});
