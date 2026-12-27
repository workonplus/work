// 노트 사진 주소 붙여넣기(사용자 결정 2026-12-03 B안) 서버: Edge note-import의 사진 받기 모드({url, as:"image"}) 안전 범위.
// 로그인 owner만 · https만 · 사설/내부/메타데이터 주소와 리다이렉트 차단 · 사진 형식은 바이트로 판정(JPEG·PNG·GIF·WEBP, SVG 거절) ·
// 용량 상한 · 로그·응답에 주소·내부 정보 없음 · 몸통에 다른 키 거절. 네트워크 없음(지어낸 응답만).
import test from 'node:test';
import assert from 'node:assert/strict';

const H=await import('../../supabase/functions/note-import/handler.ts');
const I=await import('../../supabase/functions/note-import/image.ts');

const NOW=Date.parse('2026-12-03T03:00:00Z');
const SB='https://synthetic.supabase.test',SERVICE='synthetic-service-role-key-000000';
const WS='a0000000-0000-4000-8000-000000000001';
const USER='b0000000-0000-4000-8000-000000000001';
const JWT='synthetic.user.jwt-owner-0001';
const FN=`${SB}/functions/v1/note-import`;
const PUBLIC_IP='93.184.216.34';
const IMG='https://example.org/pic/a.jpg';
const JPEG=new Uint8Array([0xff,0xd8,0xff,0xe0,0,0x10,0x4a,0x46,0x49,0x46,0,1,2,3,4,5]);
const PNG=new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0,0,0,0x0d,1,2]);
const GIF=new TextEncoder().encode('GIF89a\x01\x00\x01\x00\x00\x00\x00;');
const WEBP=new TextEncoder().encode('RIFF\x10\x00\x00\x00WEBPVP8 ');
const SVG=new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>1</script></svg>');
const bin=(bytes,type='image/jpeg')=>({body:bytes,headers:{'content-type':type,'content-length':String(bytes.length)}});

function world(opts={}){
 const calls=[],resolved=[],logs=[];
 const sites=opts.sites??{[IMG]:bin(JPEG)};
 const dns={'example.org':[PUBLIC_IP],'cdn.example.org':[PUBLIC_IP],...(opts.dns??{})};
 const res=(v,s=200)=>new Response(v===null?null:JSON.stringify(v),{status:s,headers:{'content-type':'application/json'}});
 const doFetch=async(url,init={})=>{
  const u=new URL(url),method=init.method??'GET';
  calls.push({url:u.href,method});
  if(u.origin===SB){
   if(u.pathname==='/auth/v1/user')return init.headers.Authorization===`Bearer ${JWT}`?res({id:USER}):res({},401);
   const p=u.pathname.replace('/rest/v1/','');
   if(p==='app_workspace_members'&&method==='GET')return res([{workspace_id:WS}]);
   if(p==='app_news_days'&&method==='GET')return res([]);
   return res(null,204);
  }
  const site=sites[u.href];
  if(site===undefined)return new Response('',{status:404});
  if(typeof site==='function')return site(u,init);
  return new Response(site.body??'',{status:site.status??200,headers:site.headers??{}});
 };
 const resolve=async host=>{resolved.push(host);const v=dns[host];if(v===undefined)throw new Error('synthetic resolver detail 10.9.8.7');return v;};
 const env=n=>({SUPABASE_URL:SB,SUPABASE_SERVICE_ROLE_KEY:SERVICE})[n];
 const handler=H.createNoteImportHandler({env,resolve,fetch:doFetch,now:()=>NOW,sleep:async()=>{},
  log:(code,detail)=>logs.push(JSON.stringify({code,...(detail??{})}))});
 return {handler,calls,resolved,logs,outbound:()=>calls.filter(c=>!c.url.startsWith(SB))};
}
const req=(body,headers={})=>new Request(FN,{method:'POST',headers:{authorization:`Bearer ${JWT}`,'content-type':'application/json',...headers},body:JSON.stringify(body)});
const run=async(w,body,headers)=>{const out=await w.handler(req(body,headers));const text=await out.text();let b=null;try{b=JSON.parse(text);}catch{/* */}return {status:out.status,body:b,text};};
const image=(w,url)=>run(w,{url,as:'image'});
const dec=b64=>Uint8Array.from(atob(b64),c=>c.charCodeAt(0));

test('a public photo address comes back as its bytes with the sniffed type (JPEG·PNG·GIF·WEBP)',async()=>{
 for(const [bytes,mime] of [[JPEG,'image/jpeg'],[PNG,'image/png'],[GIF,'image/gif'],[WEBP,'image/webp']]){
  const w=world({sites:{[IMG]:bin(bytes,'application/octet-stream')}});
  const out=await image(w,IMG);
  assert.equal(out.status,200);
  assert.deepEqual(Object.keys(out.body).sort(),['data','mime','ok','size','state']);
  assert.equal(out.body.state,'image');assert.equal(out.body.mime,mime);assert.equal(out.body.size,bytes.length);
  assert.deepEqual(dec(out.body.data),bytes);
 }
});

test('SVG, HTML and other bytes are not taken even when the server says image/*',async()=>{
 for(const [bytes,type] of [[SVG,'image/svg+xml'],[new TextEncoder().encode('<html><body>hi there friend</body></html>'),'image/jpeg'],[new Uint8Array(40),'image/png']]){
  const w=world({sites:{[IMG]:bin(bytes,type)}});
  const out=await image(w,IMG);
  assert.equal(out.status,200);assert.deepEqual(out.body,{ok:true,state:'failed',reason:'not_image'});
 }
});

test('bigger than the photo limit → too_big (nothing returned)',async()=>{
 const big=new Uint8Array(I.IMAGE_MAX_BYTES+1);big.set(JPEG);
 const w=world({sites:{[IMG]:{body:big,headers:{'content-type':'image/jpeg'}}}});
 const out=await image(w,IMG);
 assert.deepEqual(out.body,{ok:true,state:'failed',reason:'too_big'});
});

test('private, internal, loopback, metadata and plain-http addresses are refused without any outside request',async()=>{
 for(const url of ['http://example.org/a.jpg','https://127.0.0.1/a.jpg','https://localhost/a.jpg','https://169.254.169.254/latest/a.jpg','https://10.0.0.5/a.jpg','https://internal/a.jpg','https://user:pw@example.org/a.jpg','https://example.org:8443/a.jpg','file:///etc/passwd']){
  const w=world();
  const out=await image(w,url);
  assert.equal(out.status,200,url);assert.deepEqual(out.body,{ok:true,state:'failed',reason:'blocked'},url);
  assert.equal(w.resolved.length,0);assert.equal(w.outbound().length,0);
 }
});

test('a name that resolves to a private address is not requested (checked before sending)',async()=>{
 for(const ip of ['10.1.2.3','127.0.0.1','169.254.169.254','192.168.0.9']){
  const w=world({dns:{'cdn.example.org':[PUBLIC_IP,ip]}});
  const out=await image(w,'https://cdn.example.org/a.png');
  assert.equal(out.body.state,'failed');assert.equal(out.body.reason,'unreachable');
  assert.equal(w.outbound().length,0);
 }
});

test('a redirect to a private address is stopped; a redirect to another public photo is followed',async()=>{
 const w=world({dns:{'example.org':[PUBLIC_IP],'cdn.example.org':[PUBLIC_IP]},sites:{
  [IMG]:{status:302,headers:{location:'https://cdn.example.org/b.png'}},
  'https://cdn.example.org/b.png':bin(PNG,'image/png'),
 }});
 const ok=await image(w,IMG);
 assert.equal(ok.body.state,'image');assert.equal(ok.body.mime,'image/png');
 const w2=world({sites:{[IMG]:{status:302,headers:{location:'https://169.254.169.254/latest/meta'}}}});
 const bad=await image(w2,IMG);
 assert.equal(bad.body.state,'failed');
 assert.ok(!w2.outbound().some(c=>c.url.includes('169.254')),'no request to the metadata address');
 const w3=world({sites:{[IMG]:{status:302,headers:{location:'http://example.org/c.jpg'}}}});
 assert.equal((await image(w3,IMG)).body.state,'failed');
});

test('missing page → not_found; server error → http_error',async()=>{
 assert.equal((await image(world({sites:{}}),IMG)).body.reason,'not_found');
 assert.equal((await image(world({sites:{[IMG]:{status:500,body:'x'}}}),IMG)).body.reason,'http_error');
});

test('signed-out → 401 before anything is read; body with extra or wrong keys → 400',async()=>{
 const w=world();
 const out=await w.handler(new Request(FN,{method:'POST',body:JSON.stringify({url:IMG,as:'image'})}));
 assert.equal(out.status,401);assert.equal(w.calls.length,0);
 for(const body of [{url:IMG,as:'file'},{url:IMG,as:'image',workspace_id:WS},{url:IMG,as:'image',extra:1},{as:'image'},{url:IMG,as:null}]){
  const w2=world();
  const r=await run(w2,body);
  assert.equal(r.status,400,JSON.stringify(body));assert.equal(w2.outbound().length,0);
 }
});

test('the plain {url} request still works as before (page reading) and the response has no data field',async()=>{
 const w=world({sites:{[IMG]:bin(JPEG)}});
 const out=await run(w,{url:IMG});
 assert.equal(out.status,200);assert.ok(!('data' in out.body));
});

test('logs and responses carry codes only: no address, no resolved IP, no bytes',async()=>{
 const w=world({sites:{[IMG]:bin(SVG,'image/svg+xml')}});
 const out=await image(w,IMG);
 const all=w.logs.join('\n')+out.text;
 assert.ok(!all.includes('example.org'),'no address');assert.ok(!all.includes(PUBLIC_IP),'no IP');assert.ok(!all.includes('10.9.8.7'),'no resolver detail');
 assert.ok(w.logs.some(l=>l.includes('"as":"image"')));
});

test('sniffImage: only the four photo types; SVG, BMP, short or empty bytes are null',()=>{
 assert.equal(I.sniffImage(JPEG),'image/jpeg');assert.equal(I.sniffImage(PNG),'image/png');
 assert.equal(I.sniffImage(GIF),'image/gif');assert.equal(I.sniffImage(WEBP),'image/webp');
 assert.equal(I.sniffImage(SVG),null);assert.equal(I.sniffImage(new Uint8Array([0x42,0x4d,0,0,0,0,0,0,0,0,0,0,0])),null);
 assert.equal(I.sniffImage(new Uint8Array(0)),null);assert.equal(I.sniffImage(new Uint8Array([0xff,0xd8,0xff])),null);
});
