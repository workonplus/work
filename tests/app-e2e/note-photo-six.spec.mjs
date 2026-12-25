import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { basketKindButton, openKindMenu } from './helpers/basket-kind.mjs';
import { noteMenuAction } from './helpers/note-menu.mjs';
import { edCmd } from './helpers/ed-tools.mjs';
// 요청 3669: 노트에 사진 6장을 넣고 5장이 올라간 뒤 [저장]하면 드물게 저장이 안 되던 것.
// 원인: 노트 저장은 판(updated_at)을 기기 시계로, 사진 올리기(basket-files)는 서버 시계로 찍는다. 기기 시계가 빠르면 방금 저장한 노트에 사진이 올라간 새 판이
// 기준 판보다 '옛 시각'이라, 시각만 견주던 판 따라가기가 멈춰 저장이 '그사이 바뀌었어요'로 끝까지 거절됐다.
// 가짜 서버는 실제처럼 판이 맞을 때만 저장하고, 올리기는 서버 시각(시험 도구의 지금)으로 찍는다. 합성 데이터만.
test.use({hasTouch:true});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
const wait=ms=>new Promise(done=>setTimeout(done,ms));
const NAMES=Array.from({length:6},(_,i)=>`가짜${i+1}.png`);
async function fixture(page,{width,ahead,lastDelay}){
 await page.setViewportSize({width,height:900});
 const at=new Date(Date.now()-86400000).toISOString();
 const note={id:'n-six',workspace_id:'w',kind:'note',title:'사진 노트',raw_text:'본문 첫 줄',occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{},doc:null};
 const writes=[],uploads=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await openHome(page);
 // 기기 시계: 서버(시험 도구)의 지금보다 ahead(ms)만큼 빠르게(음수면 느리게) 맞추고 흐르게 둔다. openHome이 멈춰 둔 시계를 여기서 바꾼다.
 await page.clock.setSystemTime(new Date(Date.now()+ahead));
 const seen=await page.evaluate(()=>Date.now())-Date.now();expect(Math.abs(seen-ahead)).toBeLessThan(5000);
 const t0=await page.evaluate(()=>Date.now());await expect.poll(()=>page.evaluate(t0=>Date.now()-t0,t0)).toBeGreaterThan(100); // 멈춰 있지 않고 흐른다(시험 도구의 시계는 바쁠 때 몇 ms 뒤로 맞춰져, 짧게 한 번 견주면 흔들린다)
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
  const req=r.request(),q=new URL(req.url()).searchParams;
  const hit=()=>(!q.get('kind')||q.get('kind')==='eq.note')&&(!q.get('id')||q.get('id')==='eq.n-six')&&(!q.get('updated_at')||q.get('updated_at')==='eq.'+note.updated_at);
  await wait(60);
  if(req.method()==='GET')return r.fulfill({json:!q.get('metadata')&&hit()&&!Number(q.get('offset')||0)?[structuredClone(note)]:[]});
  const ok=hit();writes.push({ok,body:req.postDataJSON()});if(ok)Object.assign(note,req.postDataJSON());
  const out=ok?[structuredClone(note)]:[];await wait(60);return r.fulfill({json:out});
 });
 await page.route(SB+'/rest/v1/app_record_links?**',r=>new URL(r.request().url()).searchParams.has('note_id')?r.fulfill({json:[]}):r.fallback());
 await page.route(SB+'/functions/v1/basket-files**',async r=>{
  const action=new URL(r.request().url()).searchParams.get('action');
  if(action==='photo')return r.fulfill({status:200,headers:{'content-type':'image/png'},body:PNG});
  if(action?.startsWith('ocr-'))return r.fulfill({status:404,json:{ok:false}});
  const name=Buffer.from((r.request().postDataBuffer()||Buffer.alloc(0)).toString('latin1').match(/filename="([^"]*)"/)?.[1]||'','latin1').toString('utf8');
  await wait(name===NAMES[5]?lastDelay:150);
  const id='photo_'+(NAMES.indexOf(name)+1);uploads.push(name);
  note.attachments=[...note.attachments,{drive_file_id:id,file_name:name,mime_type:'image/png',size_bytes:PNG.length}];
  note.updated_at=new Date().toISOString();
  return r.fulfill({json:{ok:true,note_id:note.id,attachments:note.attachments,added:[id]}});
 });
 await page.evaluate(()=>window.KPTURouter.go('basket'));
 await openKindMenu(page,'note');await basketKindButton(page,'note').click();
 await page.locator('[data-note-row="n-six"]').click();
 const box=page.locator('[data-note-detail] [data-note-body-field]'),field=box.locator('.ProseMirror'),saveButton=page.locator('[data-note-detail] [data-note-save]');
 const edit=async()=>{await noteMenuAction(page,'data-note-edit',{width});await expect(field).toBeVisible();await field.click();await page.keyboard.press('Control+End');};
 return {note,writes,uploads,errors,box,field,saveButton,edit};
}
async function sixThenSave(page,f,beforeSave=()=>{}){
 // 방금 이 기기에서 저장한 노트(판 = 기기 시계)를 다시 고친다.
 await f.edit();await page.keyboard.type(' 먼저 쓴 글');await f.saveButton.click();
 await expect(f.box).toBeHidden();expect(f.writes.filter(w=>w.ok)).toHaveLength(1);
 await f.edit();await page.keyboard.type(' 이어 쓴 글');
 const chooser=page.waitForEvent('filechooser');await edCmd(f.box,'photo');
 await (await chooser).setFiles(NAMES.map(name=>({name,mimeType:'image/png',buffer:PNG})));
 await expect.poll(()=>f.uploads.length,{timeout:15000,intervals:[20]}).toBeGreaterThanOrEqual(5);
 beforeSave();await f.saveButton.click();
}
const allIn=note=>{const text=JSON.stringify(note.doc||'');return NAMES.every((_,i)=>text.includes(`"src":"drive:photo_${i+1}"`))&&!text.includes('"wait"')&&text.includes('이어 쓴 글');};

for(const [clock,ahead] of [['맞는',0],['2분 빠른',120000],['2분 느린',-120000]])for(const width of [1280,412,360,344]){
 test(`6장 중 5장 뒤 저장(${width}, ${clock} 기기 시계): 저장되고 여섯 자리가 모두 채워진다`,async({page})=>{
  const f=await fixture(page,{width,ahead,lastDelay:1500});
  await sixThenSave(page,f);
  await expect(f.box).toBeHidden({timeout:10000});
  await expect.poll(()=>allIn(f.note),{timeout:15000}).toBe(true);
  await expect(page.locator('body')).not.toContainText('그사이 바뀌었어요');
  expect(f.uploads).toHaveLength(6);expect(f.errors).toEqual([]);
 });
}
// 6장째가 도착하는 때를 앞뒤로 바꿔도(저장 읽기·쓰기와 겹쳐도) 저장된다.
for(const ms of [160,320,480,640])test(`6장째가 ${ms}ms 뒤 도착해 저장과 겹쳐도 저장된다`,async({page})=>{
 const f=await fixture(page,{width:412,ahead:120000,lastDelay:ms});
 await sixThenSave(page,f);
 await expect(f.box).toBeHidden({timeout:10000});
 await expect.poll(()=>allIn(f.note),{timeout:15000}).toBe(true);
 expect(f.errors).toEqual([]);
});
// 보호는 그대로: 시계가 어긋나 있어도 다른 곳에서 글이 바뀌었으면 저장을 멈추고 그 글을 덮지 않는다.
for(const ahead of [120000,-120000])test(`다른 곳에서 글이 바뀌었으면 저장은 거절된다(기기 시계 ${ahead>0?'빠름':'느림'})`,async({page})=>{
 const f=await fixture(page,{width:412,ahead,lastDelay:400});
 await sixThenSave(page,f,()=>{f.note.raw_text='다른 곳에서 고친 글';f.note.updated_at=new Date(Date.now()+1).toISOString();});
 await expect(page.locator('body')).toContainText('그사이 바뀌었어요',{timeout:15000});
 await expect(f.box).toBeVisible();expect(f.note.raw_text).toBe('다른 곳에서 고친 글');
});
