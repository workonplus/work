import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { basketKindButton, openKindMenu } from './helpers/basket-kind.mjs';
import { noteMenuAction } from './helpers/note-menu.mjs';
import { edCmd } from './helpers/ed-tools.mjs';
// PHOTO-넣기빠르게 (S86-07, 요청함 12/06): 노트 편집에서 사진을 고르면 올라가는 것을 기다리지 않고 1초 안에 커서 자리에 보인다.
//  · 고르는 즉시 기기 안 사본(blob)이 보이고, 올리기는 뒤에서(진행 막대) — 서버는 느리게 답하게 한다(가짜 지연).
//  · 올리기가 끝나면 같은 자리 주소만 서버 id로 바뀐다(칸·커서·스크롤 그대로). 저장된 글에는 blob 주소가 남지 않는다.
//  · 실패하면 그 사진에만 [다시 올리기](글은 그대로). 여러 장은 한 줄에 바로 보이고 차례로 올라간다.
//  · 큰 사진은 올리기 전에 기기 안에서 긴 변 2560px 이하로 줄인다(작은 사진은 그대로).
// 합성 데이터만.
test.use({hasTouch:true});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const at='2026-10-22T01:00:00Z';
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
const UP_DELAY=2500; // 가짜 서버가 사진 하나를 받는 데 걸리는 시간(ms)
async function fixture(page,{width=412,upDelay=UP_DELAY,failFirst=false,failMap={},delayFor=null,added=false}={}){
 await page.setViewportSize({width,height:900});
 const notes=[{id:'n-text',workspace_id:'w',kind:'note',title:'사진 노트',raw_text:'본문 첫 줄',occurred_at:at,created_at:at,updated_at:'2026-10-22T02:00:00Z',archived_at:null,ai_export_allowed:true,attachments:[],metadata:{},doc:null}];
 const writes=[],uploads=[],rereads=[],errors=[],flight={now:0,max:0};let stamp=10,tries=0;const failLeft={...failMap};
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text());});
 await openHome(page);
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
  const req=r.request(),q=new URL(req.url()).searchParams,method=req.method();
  const pick=row=>(!q.get('kind')||'eq.'+row.kind===q.get('kind'))&&(!q.get('id')||'eq.'+row.id===q.get('id'))&&(!q.get('updated_at')||'eq.'+row.updated_at===q.get('updated_at'));
  if(method==='GET'){if(q.get('metadata'))return r.fulfill({json:[]});if(q.get('id'))rereads.push(Date.now());return r.fulfill({json:notes.filter(pick).slice(Number(q.get('offset')||0)).map(x=>structuredClone(x))});}
  if(method==='PATCH'){const body=req.postDataJSON();writes.push({query:Object.fromEntries(q),body});const hit=notes.filter(pick);for(const row of hit)Object.assign(row,body);return r.fulfill({json:hit.map(x=>structuredClone(x))});}
  return r.fulfill({status:500,json:{}});
 });
 await page.route(SB+'/rest/v1/app_record_links?**',r=>new URL(r.request().url()).searchParams.has('note_id')?r.fulfill({json:[]}):r.fallback());
 await page.route(SB+'/functions/v1/basket-files**',async r=>{
  const url=new URL(r.request().url());
  if(url.searchParams.get('action')==='photo')return r.fulfill({status:200,headers:{'content-type':'image/png'},body:PNG});
  if(url.searchParams.get('action')?.startsWith('ocr-'))return r.fulfill({status:404,json:{ok:false}});
  const buf=r.request().postDataBuffer()||Buffer.alloc(0),raw=buf.toString('latin1');
  const noteId=raw.match(/name="note_id"\r\n\r\n([^\r]+)/)?.[1],name=raw.match(/filename="([^"]*)"/)?.[1];
  const shown=Buffer.from(name||'','latin1').toString('utf8');
  flight.now++;flight.max=Math.max(flight.max,flight.now);
  await new Promise(done=>setTimeout(done,delayFor?.[shown]??upDelay));
  flight.now--;
  tries++;
  if(failLeft[shown]>0){failLeft[shown]--;return r.fulfill({status:400,json:{error:'가짜 거절',code:'file_missing'}});}
  if(failFirst&&tries===1)return r.fulfill({status:400,json:{error:'가짜 거절',code:'file_missing'}});
  uploads.push({noteId,name:shown,bytes:buf.length,body:buf,at:Date.now()});
  const row=notes.find(n=>n.id===noteId);
  row.attachments=[...row.attachments,{drive_file_id:'photo_'+uploads.length,file_name:shown,mime_type:'image/png',size_bytes:PNG.length}];
  row.updated_at=`2026-10-22T05:00:${String(stamp++).padStart(2,'0')}Z`;
  return r.fulfill({json:{ok:true,note_id:row.id,attachments:row.attachments,...(added?{added:['photo_'+uploads.length]}:{})}});
 });
 await page.evaluate(()=>window.KPTURouter.go('basket'));
 await openKindMenu(page,'note');const kind=basketKindButton(page,'note');await expect(kind).toBeVisible();await kind.click();
 await expect(page.locator('[data-note-row="n-text"]')).toBeVisible();
 await page.locator('[data-note-row="n-text"]').click();
 await noteMenuAction(page,'data-note-edit',{width});
 const box=page.locator('[data-note-detail] [data-note-body-field]'),field=box.locator('.ProseMirror');
 await expect(field).toBeVisible();
 await field.click();await page.keyboard.press('Control+End');
 return {notes,writes,uploads,rereads,errors,box,field,flight};
}
async function pick(page,box,files){
 const chooser=page.waitForEvent('filechooser');
 await edCmd(box,'photo');
 const c=await chooser;const t0=Date.now();
 await c.setFiles(files);
 return t0;
}
// 큰 사진(합성): 브라우저 캔버스에 잡음을 그려 JPEG으로 만든다(시험 도구 없이도 1.5MB를 넘는다).
async function bigJpeg(page,w,h){
 const b64=await page.evaluate(({w,h})=>{
  const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d'),d=x.createImageData(w,h);
  for(let i=0;i<d.data.length;i+=4){d.data[i]=Math.random()*256;d.data[i+1]=Math.random()*256;d.data[i+2]=Math.random()*256;d.data[i+3]=255;}
  x.putImageData(d,0,0);return c.toDataURL('image/jpeg',.95).split(',')[1];
 },{w,h});
 return Buffer.from(b64,'base64');
}
// JPEG 크기(SOF 표지)를 읽는다.
function jpegSize(buf){
 let i=2;while(i<buf.length){if(buf[i]!==0xff){i++;continue;}const m=buf[i+1];if(m>=0xc0&&m<=0xcf&&![0xc4,0xc8,0xcc].includes(m))return {h:buf.readUInt16BE(i+5),w:buf.readUInt16BE(i+7)};i+=2+buf.readUInt16BE(i+2);}
 return null;
}
function filePart(body){
 const s=body.toString('latin1'),boundary=s.slice(0,s.indexOf('\r\n')),from=s.indexOf('\r\n\r\n',s.indexOf('name="file"'))+4,to=s.indexOf('\r\n'+boundary,from);
 return body.subarray(from,to>from?to:body.length);
}

test('사진을 고르면 서버가 느려도 1초 안에 커서 자리에 보이고, 올린 뒤 같은 자리가 서버 주소로 바뀐다(커서·스크롤 그대로)',async({page})=>{
 const f=await fixture(page);
 await page.keyboard.type(' 끝');
 const t0=await pick(page,f.box,[{name:'가짜.png',mimeType:'image/png',buffer:PNG}]);
 const img=f.field.locator('figure.ed-photo img.ed-photo-img');
 await expect(img).toHaveCount(1,{timeout:1000});
 expect(Date.now()-t0).toBeLessThan(1000);
 expect(await img.getAttribute('src')).toMatch(/^blob:/);
 expect(f.uploads).toEqual([]); // 서버는 아직 받는 중
 // 올라가는 동안 사진 위 진행 표시.
 await expect(f.field.locator('figure.ed-photo .up-tile-over')).toHaveCount(1,{timeout:3000});
 // 올리는 동안 이어서 쓴다: 사진 아래 줄에 글자를 더한다.
 await page.keyboard.type('이어쓰기');
 const spot=()=>page.evaluate(()=>{const s=getSelection();return {text:s.anchorNode?.textContent||'',offset:s.anchorOffset,y:scrollY};});
 const before=await spot();
 expect(before.text).toContain('이어쓰기');
 await expect.poll(()=>f.uploads.length,{timeout:8000}).toBe(1);
 await expect(f.field.locator('.up-tile-over')).toHaveCount(0);
 const after=await spot();
 expect(after.text).toBe(before.text);expect(after.offset).toBe(before.offset);expect(after.y).toBe(before.y);
 // 그림은 그대로 한 장(깜빡여 새로 그리지 않음), 올린 뒤에도 같은 기기 사본을 쓴다.
 await expect(f.field.locator('figure.ed-photo img.ed-photo-img')).toHaveCount(1);
 // 저장: 서버 주소만 남고 blob 주소는 없다. 이어쓴 글도 그대로.
 await page.locator('[data-note-detail] [data-note-save]').click();
 await expect(page.locator('#toast')).toContainText('노트를 저장했습니다.');
 expect(f.writes).toHaveLength(1);
 const saved=JSON.stringify(f.writes[0].body.doc);
 expect(saved).toContain('"src":"drive:photo_1"');expect(saved).not.toMatch(/blob:|https?:/);expect(saved).toContain('이어쓰기');
 expect(f.errors).toEqual([]);
});

test('올라가는 중에 저장을 누르면 편집창은 바로 닫히고, 글에는 사진 자리가 남고, 뒤에서 다 올라가면 그 자리가 채워진다',async({page})=>{
 const f=await fixture(page,{upDelay:1500});
 await page.keyboard.type(' 앞글');
 await pick(page,f.box,[{name:'가짜.png',mimeType:'image/png',buffer:PNG}]);
 await expect(f.field.locator('figure.ed-photo img')).toHaveCount(1);
 const t0=Date.now();
 await page.locator('[data-note-detail] [data-note-save]').click();
 await expect(page.locator('#toast')).toContainText('노트를 저장했습니다.');
 await expect(f.box).toBeHidden();
 expect(Date.now()-t0).toBeLessThan(1300); // 사진 올리기(1.5초)를 기다리지 않는다
 expect(f.uploads).toHaveLength(0);
 expect(f.writes).toHaveLength(1);
 const first=JSON.stringify(f.writes[0].body.doc);
 expect(first).toContain('"wait":');expect(first).not.toMatch(/blob:|drive:photo_/);expect(first).toContain('앞글');
 // 읽기 화면에는 '올리는 중' 자리가 보이고, 올라가면 그 자리가 서버 주소로 채워진다.
 await expect(page.locator('[data-basket-read-text] [data-ed-wait]')).toHaveCount(1);
 await expect.poll(()=>f.uploads.length,{timeout:10000}).toBe(1);
 await expect.poll(()=>f.writes.length,{timeout:10000}).toBe(2);
 const last=JSON.stringify(f.writes[1].body.doc);
 expect(last).toContain('"src":"drive:photo_1"');expect(last).not.toContain('"wait"');expect(last).toContain('앞글');
 await expect(page.locator('[data-basket-read-text] [data-ed-wait]')).toHaveCount(0);
 expect(f.errors).toEqual([]);
});

test('올리는 중인 사진이 있는 노트는 다 올라갈 때까지 수정이 막히고, 다 올라가면 다시 열린다',async({page})=>{
 const f=await fixture(page,{upDelay:1500});
 await pick(page,f.box,[{name:'가짜.png',mimeType:'image/png',buffer:PNG}]);
 await expect(f.field.locator('figure.ed-photo img')).toHaveCount(1);
 await page.locator('[data-note-detail] [data-note-save]').click();
 await expect(f.box).toBeHidden();
 await noteMenuAction(page,'data-note-edit',{width:412});
 await expect(f.box).toBeHidden(); // 올리는 중에는 고치기가 열리지 않는다
 await expect.poll(()=>f.writes.length,{timeout:10000}).toBe(2);
 await noteMenuAction(page,'data-note-edit',{width:412});
 await expect(f.box).toBeVisible({timeout:5000});
});

test('올리기가 실패하면 그 사진에만 [다시 올리기]가 뜨고, 누르면 올라가며 글은 그대로다',async({page})=>{
 const f=await fixture(page,{upDelay:300,failFirst:true});
 await page.keyboard.type(' 보존');
 await pick(page,f.box,[{name:'가짜.png',mimeType:'image/png',buffer:PNG}]);
 const retry=f.field.locator('figure.ed-photo .ed-photo-retry');
 await expect(retry).toBeVisible({timeout:5000});
 await expect(f.field.locator('figure.ed-photo img.ed-photo-img')).toHaveCount(1); // 사진은 그 자리에 남는다
 await expect(f.field).toContainText('보존');
 expect(f.uploads).toEqual([]);
 await retry.dispatchEvent('click'); // 폰 아래 도구줄이 겹쳐 보일 수 있어 누름 이벤트로 보낸다
 await expect.poll(()=>f.uploads.length,{timeout:5000}).toBe(1);
 await expect(retry).toHaveCount(0);
 await page.locator('[data-note-detail] [data-note-save]').click();
 await expect(page.locator('#toast')).toContainText('노트를 저장했습니다.');
 const saved=JSON.stringify(f.writes[0].body.doc);
 expect(saved).toContain('"src":"drive:photo_1"');expect(saved).not.toMatch(/blob:/);expect(saved).toContain('보존');
});

test('여러 장은 한 줄에 바로 보이고 함께 올라가며, 노트 다시 읽기는 마지막 뒤 한 번뿐이다',async({page})=>{
 const f=await fixture(page,{upDelay:600});
 const before=f.rereads.length;
 const t0=await pick(page,f.box,[1,2,3].map(n=>({name:`가짜${n}.png`,mimeType:'image/png',buffer:PNG})));
 await expect(f.field.locator('.ed-photo-row figure.ed-photo img.ed-photo-img')).toHaveCount(3,{timeout:1000});
 expect(Date.now()-t0).toBeLessThan(1000);
 await expect.poll(()=>f.uploads.length,{timeout:10000}).toBe(3);
 // 요청 3669 2단계: 세 장이 함께 올라가므로 끝나는 차례는 정해져 있지 않다(세 장 모두 한 번씩).
 expect(f.uploads.map(u=>u.name).sort()).toEqual(['가짜1.png','가짜2.png','가짜3.png']);
 await expect.poll(()=>f.rereads.length-before,{timeout:5000}).toBeLessThanOrEqual(1);
 await page.waitForTimeout(500);
 expect(f.rereads.length-before).toBeLessThanOrEqual(1);
 await page.locator('[data-note-detail] [data-note-save]').click();
 await expect(page.locator('#toast')).toContainText('노트를 저장했습니다.');
 const saved=JSON.stringify(f.writes[0].body.doc);
 for(const n of [1,2,3])expect(saved).toContain(`"src":"drive:photo_${n}"`);
 expect(saved).not.toMatch(/blob:/);
});

test('큰 사진은 올리기 전에 기기 안에서 긴 변 2560px 이하로 줄고, 작은 사진은 그대로 올라간다',async({page})=>{
 const f=await fixture(page,{upDelay:200});
 const big=await bigJpeg(page,4000,3000);
 expect(big.length).toBeGreaterThan(1500000);
 await pick(page,f.box,[{name:'큰.jpg',mimeType:'image/jpeg',buffer:big}]);
 await expect(f.field.locator('figure.ed-photo img')).toHaveCount(1,{timeout:1000});
 await expect.poll(()=>f.uploads.length,{timeout:15000}).toBe(1);
 const sent=filePart(f.uploads[0].body),size=jpegSize(sent);
 expect(size).not.toBeNull();expect(Math.max(size.w,size.h)).toBeLessThanOrEqual(2560);
 expect(size.w/size.h).toBeCloseTo(4000/3000,1); // 가로세로 비율(방향)은 그대로
 expect(sent.length).toBeLessThan(big.length);
 expect(f.uploads[0].name).toBe('큰.jpg');
 await pick(page,f.box,[{name:'작은.png',mimeType:'image/png',buffer:PNG}]);
 await expect.poll(()=>f.uploads.length,{timeout:5000}).toBe(2);
 const small=filePart(f.uploads[1].body);
 expect(Buffer.compare(small,PNG)).toBe(0);
});

test('못 올린 사진 자리에는 [다시 올리기]·[지우기]가 있고, 지우면 그 한 장만 지워진다(나머지 사진은 그대로 올라간다)',async({page})=>{
 const f=await fixture(page,{upDelay:300,failMap:{'가짜1.png':1}}); // 먼저 '도착한' 것이 아니라 첫 사진을 거절(두 장이 함께 가면 도착 차례가 바뀔 수 있다)
 await pick(page,f.box,[1,2].map(n=>({name:`가짜${n}.png`,mimeType:'image/png',buffer:PNG})));
 const fail=f.field.locator('figure.ed-photo .ed-photo-fail');
 await expect(fail).toHaveCount(1,{timeout:6000}); // 첫 장만 실패
 await expect(fail.locator('.ed-photo-retry')).toHaveText('↻ 다시 올리기');
 await expect(fail.locator('.ed-photo-del')).toHaveText('지우기');
 await expect(fail.locator('.ed-photo-retry')).toHaveAttribute('aria-label', /다시 올리기$/);
 await expect(fail.locator('.ed-photo-del')).toHaveAttribute('aria-label', '못 올린 사진 지우기');
 await expect.poll(()=>f.uploads.length,{timeout:6000}).toBe(1); // 한 장 실패가 다음 장을 막지 않는다
 expect(f.uploads[0].name).toBe('가짜2.png');
 await fail.locator('.ed-photo-del').dispatchEvent('click');
 await expect(f.field.locator('figure.ed-photo')).toHaveCount(1);
 await page.locator('[data-note-detail] [data-note-save]').click();
 await expect(page.locator('#toast')).toContainText('노트를 저장했습니다.');
 const saved=JSON.stringify(f.writes[0].body.doc);
 expect(saved).toContain('"src":"drive:photo_1"');expect(saved).not.toMatch(/blob:|wait/);
});

test('파일을 읽지 못한 사진은 그 자리에서 바로 실패로 보이고, 다른 사진을 선택해 [다시 올리기]로 올린다(다른 사진은 그대로 올라간다)',async({page})=>{
 await page.addInitScript(()=>{const read=File.prototype.arrayBuffer;File.prototype.arrayBuffer=function(){return /^못읽는/.test(this.name)?Promise.reject(new DOMException('손잡이가 끊겼어요','NotReadableError')):read.call(this);};});
 const f=await fixture(page,{upDelay:300});
 await pick(page,f.box,[{name:'못읽는.png',mimeType:'image/png',buffer:PNG},{name:'읽는.png',mimeType:'image/png',buffer:PNG}]);
 const fail=f.field.locator('figure.ed-photo .ed-photo-fail');
 await expect(fail).toHaveCount(1,{timeout:3000});
 await expect(page.locator('body')).toContainText('파일을 읽지 못했어요');
 await expect.poll(()=>f.uploads.length,{timeout:6000}).toBe(1);
 expect(f.uploads[0].name).toBe('읽는.png');
 const chooser=page.waitForEvent('filechooser');
 await fail.locator('.ed-photo-retry').dispatchEvent('click');
 await (await chooser).setFiles([{name:'다른.png',mimeType:'image/png',buffer:PNG}]);
 await expect.poll(()=>f.uploads.length,{timeout:6000}).toBe(2);
 expect(f.uploads[1].name).toBe('다른.png');
 await expect(f.field.locator('.ed-photo-fail')).toHaveCount(0);
 await page.locator('[data-note-detail] [data-note-save]').click();
 await expect(page.locator('#toast')).toContainText('노트를 저장했습니다.');
 const saved=JSON.stringify(f.writes[0].body.doc);
 expect(saved).toContain('drive:photo_1');expect(saved).toContain('drive:photo_2');expect(saved).not.toMatch(/blob:|wait/);
});

test('여러 장을 한꺼번에 올릴 때 한 장이 끝나면 다음 장이 바로 시작한다(사이에 따로 기다리지 않는다)',async({page})=>{
 const f=await fixture(page,{upDelay:600});
 await pick(page,f.box,[1,2,3].map(n=>({name:`가짜${n}.png`,mimeType:'image/png',buffer:PNG})));
 await expect.poll(()=>f.uploads.length,{timeout:10000}).toBe(3);
 const gaps=[f.uploads[1].at-f.uploads[0].at,f.uploads[2].at-f.uploads[1].at];
 for(const g of gaps)expect(g).toBeLessThan(600+450); // 한 장 올리는 시간(600ms)만 걸린다
});

test('여러 장이 올라가는 중에 저장해도 편집창은 바로 닫히고, 뒤에서 차례로 다 올라가 모든 자리가 채워진다',async({page})=>{
 const f=await fixture(page,{upDelay:500});
 await pick(page,f.box,[1,2,3,4].map(n=>({name:`가짜${n}.png`,mimeType:'image/png',buffer:PNG})));
 await expect(f.field.locator('figure.ed-photo img.ed-photo-img')).toHaveCount(4,{timeout:1000});
 await page.locator('[data-note-detail] [data-note-save]').click();
 await expect(page.locator('#toast')).toContainText('노트를 저장했습니다.');
 await expect(f.box).toBeHidden();
 await expect.poll(()=>f.uploads.map(u=>u.name).sort(),{timeout:15000}).toEqual(['가짜1.png','가짜2.png','가짜3.png','가짜4.png']); // 함께 올라가 끝나는 차례는 정해져 있지 않다(요청 3669 2단계)
 await expect.poll(()=>{const w=JSON.stringify(f.writes.at(-1).body.doc);return [1,2,3,4].every(n=>w.includes(`"src":"drive:photo_${n}"`))&&!w.includes('"wait"');},{timeout:10000}).toBe(true);
 expect(JSON.stringify(f.writes.at(-1).body.doc)).not.toContain('blob:');
 expect(f.errors).toEqual([]);
});

// S87-05b: 사진이 몇 장 먼저 올라간 뒤에 저장해도(서버 노트 판이 사진마다 바뀐다) 저장이 거절되지 않고, 나머지는 뒤에서 올라가 자리가 채워진다.
for(const {width,count,upDelay} of [{width:412,count:4,upDelay:600},{width:1280,count:4,upDelay:600},{width:412,count:6,upDelay:200},{width:1280,count:6,upDelay:200}]){
 test(`${count}장 중 1장 완료 뒤 저장(${width}, 장당 ${upDelay}ms): 창이 닫히고 자리가 남았다가 모두 채워지며 '그사이 바뀌었어요'가 없다`,async({page})=>{
  const f=await fixture(page,{width,upDelay});
  const names=Array.from({length:count},(_,i)=>`가짜${i+1}.png`);
  await pick(page,f.box,names.map(name=>({name,mimeType:'image/png',buffer:PNG})));
  await expect(f.field.locator('figure.ed-photo img.ed-photo-img')).toHaveCount(count,{timeout:1500});
  // 요청 3669 2단계: 3장까지 함께 올라가므로 첫 장이 끝날 때 여러 장이 한꺼번에 끝날 수 있다(남은 사진이 있는 채로 저장).
  await expect.poll(()=>f.uploads.length,{timeout:5000}).toBeGreaterThanOrEqual(1);
  // #toast 알림은 2초 뒤 사라지는 한순간의 표시라 한 번 읽어 맞추면 늦게 읽은 쪽이 놓친다 → 저장 누르기 전에 #toast 글이 바뀌는 것을 모두 기록해 두고, 그 기록에서 저장 알림이 나왔는지 기다린다.
  await page.evaluate(()=>{window.__toastLog=[];const t=document.querySelector('#toast');new MutationObserver(()=>{if(t.textContent)window.__toastLog.push(t.textContent)}).observe(t,{childList:true,characterData:true,subtree:true})});
  await page.locator('[data-note-detail] [data-note-save]').click();
  await expect.poll(()=>page.evaluate(()=>window.__toastLog.join('|')),{timeout:15000}).toContain('노트를 저장했습니다.');
  await expect(f.box).toBeHidden();
  expect(f.writes.some(w=>w.body?.doc&&JSON.stringify(w.body.doc).includes('"wait"')||w.body?.doc&&JSON.stringify(w.body.doc).includes('drive:photo_'))).toBe(true); // 저장된 글에 사진 자리(또는 올라간 사진)가 있다
  await expect.poll(()=>f.uploads.map(u=>u.name).sort(),{timeout:20000}).toEqual([...names].sort());
  await expect.poll(()=>{const w=JSON.stringify(f.writes.at(-1).body.doc);return names.every((_,i)=>w.includes(`"src":"drive:photo_${i+1}"`))&&!w.includes('"wait"');},{timeout:10000}).toBe(true);
  await expect(page.locator('body')).not.toContainText('그사이 바뀌었어요');
  expect(f.errors).toEqual([]);
 });
}

// S87-05c: 앞 사진이 올라간 뒤 마지막(또는 일부) 장이 실패한 편집도 저장 직전에 판을 맞춘다(남은 사진이 없어도).
//  마지막 실패 → 지우기 → 저장 / 실패 상태로 저장 / 실패 뒤 다시 올리기 성공 → 저장 / 가운데 실패 / 전부 실패.
const OWN=['가짜1.png','가짜2.png','가짜3.png'];
const three=name=>({name,mimeType:'image/png',buffer:PNG});
const save=page=>page.locator('[data-note-detail] [data-note-save]');
const noStale=async page=>expect(page.locator('body')).not.toContainText('그사이 바뀌었어요');
// STAB131: 함께 올라가던 사진이 다 끝나 노트 다시 읽기가 새 판을 먼저 가져온 뒤에, 옛 판으로 보낸 저장의 거절이 늦게 오는 차례.
// 기준 판은 이미 새 판이라 '판이 안 바뀌었다'로 잘못 보고 저장을 멈췄다(merge 줄 실행 50557046695). 서버 답 차례를 정해 늘 그 차례로 돈다.
for(const width of [412,1280]){
 test(`저장 거절 답이 노트 다시 읽기보다 늦게 와도 새 판으로 이어서 저장한다(${width})`,async({page})=>{
  const f=await fixture(page,{width,delayFor:{'가짜1.png':100,'가짜2.png':900,'가짜3.png':900}});
  let late=0;
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
   if(r.request().method()!=='PATCH'||late++)return r.fallback();
   const version=new URL(r.request().url()).searchParams.get('updated_at')?.slice(3),read=f.rereads.length;
   await expect.poll(()=>f.uploads.length,{timeout:5000}).toBe(3);
   await expect.poll(()=>f.rereads.length,{timeout:5000}).toBeGreaterThan(read); // 마지막 사진 뒤 노트 다시 읽기
   await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>setTimeout(done,50)))); // 그 답이 화면에 들어간 뒤
   expect(f.notes[0].updated_at).not.toBe(version);
   return r.fulfill({json:[]}); // 옛 판으로 보낸 저장이라 서버가 거절(고친 줄 0)
  });
  await pick(page,f.box,OWN.map(three));
  await expect.poll(()=>f.uploads.length,{timeout:5000}).toBe(1);
  await save(page).click();
  await expect(page.locator('#toast')).toContainText('노트를 저장했습니다.',{timeout:10000});
  await expect(f.box).toBeHidden();await noStale(page);
  await expect.poll(()=>{const w=JSON.stringify(f.writes.at(-1)?.body.doc||'');return [1,2,3].every(n=>w.includes(`"src":"drive:photo_${n}"`))&&!w.includes('"wait"');},{timeout:10000}).toBe(true);
  expect(late).toBeGreaterThan(1);expect(f.errors).toEqual([]);
 });
}

for(const width of [412,1280]){
 test(`2장 올라간 뒤 마지막 장 실패 → [지우기] → 저장(${width}): 창이 닫히고 '그사이 바뀌었어요'가 없다`,async({page})=>{
  const f=await fixture(page,{width,upDelay:200,failMap:{'가짜3.png':99}});
  await pick(page,f.box,OWN.map(three));
  const fail=f.field.locator('figure.ed-photo .ed-photo-fail');
  await expect(fail).toHaveCount(1,{timeout:8000});
  await expect.poll(()=>f.uploads.length,{timeout:5000}).toBe(2);
  await fail.locator('.ed-photo-del').dispatchEvent('click');
  await expect(f.field.locator('figure.ed-photo')).toHaveCount(2);
  await save(page).click();
  await expect(page.locator('#toast')).toContainText('노트를 저장했습니다.');
  await expect(f.box).toBeHidden();await noStale(page);
  const w=JSON.stringify(f.writes.at(-1).body.doc);expect(w).toContain('drive:photo_1');expect(w).toContain('drive:photo_2');expect(w).not.toMatch(/blob:|"wait"/);
  expect(f.errors).toEqual([]);
 });
 test(`2장 올라간 뒤 마지막 장 실패 상태로 저장(${width}): 창이 닫히고 실패한 한 장은 뒤에서 다시 올라간다`,async({page})=>{
  const f=await fixture(page,{width,upDelay:200,failMap:{'가짜3.png':1}});
  await pick(page,f.box,OWN.map(three));
  await expect(f.field.locator('figure.ed-photo .ed-photo-fail')).toHaveCount(1,{timeout:8000});
  await expect.poll(()=>f.uploads.length,{timeout:5000}).toBe(2);
  await save(page).click();
  await expect(page.locator('#toast')).toContainText('노트를 저장했습니다.');
  await expect(f.box).toBeHidden();await noStale(page);
  await expect.poll(()=>f.uploads.map(u=>u.name).sort(),{timeout:15000}).toEqual(OWN); // 요청 3669 2단계: 함께 올라가 끝나는 차례는 정해져 있지 않다
  await expect.poll(()=>{const w=JSON.stringify(f.writes.at(-1).body.doc);return [1,2,3].every(n=>w.includes(`"src":"drive:photo_${n}"`))&&!w.includes('"wait"');},{timeout:10000}).toBe(true);
  expect(f.errors).toEqual([]);
 });
 test(`2장 올라간 뒤 마지막 장 실패 → [다시 올리기] 성공 → 저장(${width})`,async({page})=>{
  const f=await fixture(page,{width,upDelay:200,failMap:{'가짜3.png':1}});
  await pick(page,f.box,OWN.map(three));
  const fail=f.field.locator('figure.ed-photo .ed-photo-fail');
  await expect(fail).toHaveCount(1,{timeout:8000});
  await fail.locator('.ed-photo-retry').dispatchEvent('click');
  await expect.poll(()=>f.uploads.length,{timeout:8000}).toBe(3);
  await expect(fail).toHaveCount(0);
  await save(page).click();
  await expect(page.locator('#toast')).toContainText('노트를 저장했습니다.');
  await expect(f.box).toBeHidden();await noStale(page);
  const w=JSON.stringify(f.writes.at(-1).body.doc);expect([1,2,3].every(n=>w.includes(`"src":"drive:photo_${n}"`))).toBe(true);
  expect(f.errors).toEqual([]);
 });
 test(`가운데 장 실패, 마지막 장 성공 → 실패 자리 삭제 → 저장(${width})`,async({page})=>{
  const f=await fixture(page,{width,upDelay:200,failMap:{'가짜2.png':99}});
  await pick(page,f.box,OWN.map(three));
  const fail=f.field.locator('figure.ed-photo .ed-photo-fail');
  await expect(fail).toHaveCount(1,{timeout:8000});
  await expect.poll(()=>f.uploads.length,{timeout:5000}).toBe(2);
  await fail.locator('.ed-photo-del').dispatchEvent('click');
  await save(page).click();
  await expect(page.locator('#toast')).toContainText('노트를 저장했습니다.');
  await expect(f.box).toBeHidden();await noStale(page);
  expect(f.errors).toEqual([]);
 });
 test(`전부 실패 → 지우기 두 번 → 저장(${width})`,async({page})=>{
  const f=await fixture(page,{width,upDelay:150,failMap:{'가짜1.png':99,'가짜2.png':99}});
  await pick(page,f.box,OWN.slice(0,2).map(three));
  const fail=f.field.locator('figure.ed-photo .ed-photo-fail');
  await expect(fail).toHaveCount(2,{timeout:8000});
  await fail.first().locator('.ed-photo-del').dispatchEvent('click');
  await fail.first().locator('.ed-photo-del').dispatchEvent('click');
  await expect(f.field.locator('figure.ed-photo')).toHaveCount(0);
  await save(page).click();
  await expect(page.locator('#toast')).toContainText(/저장/);
  await expect(f.box).toBeHidden();await noStale(page);
  expect(f.errors).toEqual([]);
 });
}
// 다른 사람이 실제로 글을 고친 경우의 보호는 그대로: 사진이 올라간 편집이라도 서버 글이 달라졌으면 '그사이 바뀌었어요'로 멈춘다.
test('사진이 올라간 뒤 다른 곳에서 글이 바뀌었으면 저장은 그대로 거절된다',async({page})=>{
 const f=await fixture(page,{upDelay:150,failMap:{'가짜3.png':99}});
 await pick(page,f.box,OWN.map(three));
 const fail=f.field.locator('figure.ed-photo .ed-photo-fail');
 await expect(fail).toHaveCount(1,{timeout:8000});
 await fail.locator('.ed-photo-del').dispatchEvent('click');
 f.notes[0].raw_text='다른 사람이 고친 글';f.notes[0].updated_at='2026-10-22T06:00:00Z';
 await save(page).click();
 await expect(page.locator('body')).toContainText('그사이 바뀌었어요');
 await expect(f.box).toBeVisible();
 expect(f.notes[0].raw_text).toBe('다른 사람이 고친 글');
});
// 요청 3667: 사진이 올라가는 '도중'에 다른 곳에서 글이 바뀌면, 올린 뒤 노트를 다시 읽을 때 그 새 판(남의 고침이 든 판)으로 이 편집의 기준 판을 옮기지 않는다.
// 옮기면 [저장]이 그 고침을 덮어쓴다. 사진 한 장(다시 읽기가 있는 길)과 사진 글자 읽기 뒤 다시 읽기 둘 다 같은 한 곳(followBase)이 지킨다.
for(const width of [412,1280]){
 test(`사진이 올라가는 도중 다른 곳에서 글이 바뀌면 저장은 거절되고 그 고침이 남는다(${width})`,async({page})=>{
  const f=await fixture(page,{width,upDelay:1500});
  await pick(page,f.box,[three('가짜.png')]);
  await expect(f.field.locator('figure.ed-photo .up-tile-over')).toHaveCount(1,{timeout:3000});
  // 올리는 중에 다른 곳(다른 기기)에서 글을 고쳤다.
  f.notes[0].raw_text='다른 곳에서 고친 글';f.notes[0].updated_at='2026-10-22T04:00:00Z';
  await expect.poll(()=>f.uploads.length,{timeout:8000}).toBe(1);
  await expect(f.field.locator('.up-tile-over')).toHaveCount(0);
  await page.waitForTimeout(300); // 올린 뒤 다시 읽기가 끝날 때까지
  await page.keyboard.type(' 내 고침');
  await save(page).click();
  await expect(page.locator('body')).toContainText('그사이 바뀌었어요');
  await expect(f.box).toBeVisible();
  expect(f.notes[0].raw_text).toBe('다른 곳에서 고친 글');
  expect(f.errors).toEqual([]);
 });
}

// 요청 3669 2단계: 같은 노트에 여러 장을 고르면 3장까지 함께 올라간다(서버가 겹친 첨부 저장을 다시 읽어 붙인다, #4069). 답이 고른 순서와 다르게 와도
// 자리마다 제 사진으로 채워진다(서버가 알려 준 added, 없으면 새 첨부 가운데 마지막 것). '그사이 바뀌었어요'가 없다. 폰 412·PC 1280.
for(const width of [412,1280])for(const added of [true,false]){
 test(`사진 4장: 3장까지 함께 올라가고, 답 순서가 뒤바뀌어도 자리마다 제 사진으로 채워진다(${width}, 서버 added ${added?'있음':'없음'})`,async({page})=>{
  const delayFor={'가짜1.png':1800,'가짜2.png':400,'가짜3.png':900,'가짜4.png':300};
  const f=await fixture(page,{width,delayFor,added});
  const names=Object.keys(delayFor);
  await pick(page,f.box,names.map(name=>({name,mimeType:'image/png',buffer:PNG})));
  await expect(f.field.locator('figure.ed-photo img.ed-photo-img')).toHaveCount(4,{timeout:1500});
  await expect.poll(()=>f.uploads.length,{timeout:15000}).toBe(4);
  expect(f.flight.max).toBe(3);
  // 답은 고른 순서와 다르게 왔다(둘째가 첫째보다 먼저).
  expect(f.uploads.map(u=>u.name)).not.toEqual(names);
  const idOf=Object.fromEntries(f.uploads.map((u,i)=>[u.name,'photo_'+(i+1)]));
  await expect(f.field.locator('.up-tile-over')).toHaveCount(0,{timeout:5000}); // 네 자리 모두 올림 끝(그림은 같은 기기 사본 그대로)
  await page.locator('[data-note-detail] [data-note-save]').click();
  await expect(page.locator('#toast')).toContainText('노트를 저장했습니다.');
  const srcs=[];JSON.stringify(f.writes.at(-1).body.doc,(k,v)=>{if(v&&v.type==='image'&&v.attrs)srcs.push(v.attrs.src);return v;});
  expect(srcs).toEqual(names.map(n=>'drive:'+idOf[n]));
  await expect(page.locator('body')).not.toContainText('그사이 바뀌었어요');
  expect(f.errors).toEqual([]);
 });
}
