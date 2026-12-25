import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import {expectDiaryDay} from './helpers/screen-title.mjs';
import {typeInto} from './helpers/note-editor.mjs';
import {answerAsk} from './helpers/small-notice.mjs';
import { segBox } from './helpers/seg-box.mjs';
import { expectStickyBand } from './helpers/ed-stick.mjs';
import { stillBox, scrollStill } from './helpers/scroll-still.mjs';
// ED③ 일기: the day's text is the new editor ([data-diary-text] .ProseMirror). Typing goes through the editor like a person (select all, type).
const field=ed=>ed.locator('[data-diary-text] .ProseMirror');
const plain={useInnerText:true};
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
// JOURNAL-일기 1차: [일정] [달력|할 일|일지|일기]. The mock keeps one app_notes store, honours PostgREST filters and
// the diary checks the database has (kind=diary needs journal_day (DAY-합치기 2026-12-12: no more ai_export_allowed=false rule — 하루 기록도 AI 재료), text or a photo, one per day),
// models basket-files upload (note_id, 20 per row), photo view (?action=photo) and note-delete. The clock is 2026-10-06 KST.
const at='2026-10-05T01:00:00Z';
const photo=(id,name=id+'.jpg')=>({drive_file_id:id,file_name:name,mime_type:'image/jpeg',size_bytes:1200});
function store(){
 return [
  {id:'b1',workspace_id:'w',kind:'basket',title:null,journal_day:null,raw_text:'합성 정리함 메모',occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}},
  {id:'d3',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-10-03',raw_text:'가을 산책 DIARY_TEXT_SECRET',occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:false,attachments:[photo('pa'),photo('pb')],metadata:{}},
  {id:'d4',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-10-04',raw_text:'글만 쓴 날',occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:false,attachments:[],metadata:{}},
 ];
}
// Small images for the photo view: a coloured PNG per Drive id.
async function pngFor(page,color,w=40,h=30){
 const url=await page.evaluate(([c,w,h])=>{const k=document.createElement('canvas');k.width=w;k.height=h;const x=k.getContext('2d');x.fillStyle=c;x.fillRect(0,0,w,h);return k.toDataURL('image/png');},[color,w,h]);
 return Buffer.from(url.split(',')[1],'base64');
}
function jpegSize(buffer){
 for(let i=2;i<buffer.length-9;){
  if(buffer[i]!==0xff){i++;continue;}
  const marker=buffer[i+1],len=buffer.readUInt16BE(i+2);
  if([0xc0,0xc1,0xc2].includes(marker))return {height:buffer.readUInt16BE(i+5),width:buffer.readUInt16BE(i+7)};
  i+=2+len;
 }
 return null;
}
function valid(row){
 if(row.kind==='diary'&&!row.journal_day)return false;
 if(row.kind!=='note'&&!(row.raw_text?.length>=1||row.attachments?.length>=1))return false;
 return (row.attachments||[]).length<=20;
}
async function fixture(page,{rows=store(),failUploadAt=0,photoView=true,width=390,height=900,photoSizes=null}={}){
 const writes=[],uploads=[],photoReads=[],deletes=[],prunes=[],errors=[];let uploadCount=0;
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text());});
 await page.setViewportSize({width,height});
 await openHome(page);
 const img=await pngFor(page,'#7a5cc0');
 // 크게 보기 검사용: 사진마다 다른 크기(세로·가로·정사각)의 합성 이미지를 파일 순서대로 돌려 쓴다.
 const sized=photoSizes?await Promise.all(photoSizes.map(([w,h],i)=>pngFor(page,['#e85','#5a8','#58e'][i%3],w,h))):null;
 const match=(row,q)=>{
  for(const [k,v] of q.entries()){
   if(['select','order','limit','offset'].includes(k))continue;
   const [op,...rest]=v.split('.'),val=rest.join('.');
   const cell=k==='attachments'?JSON.stringify(row.attachments):row[k];
   if(op==='eq'&&String(cell)!==val)return false;
   if(op==='gte'&&!(String(cell)>=val))return false;
   if(op==='lte'&&!(String(cell)<=val))return false;
  }
  return true;
 };
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
  const req=r.request(),q=new URL(req.url()).searchParams,method=req.method();
  if(method==='GET'){if(q.get('metadata'))return r.fulfill({json:[]});return r.fulfill({json:rows.filter(row=>match(row,q)).slice(Number(q.get('offset')||0))});}
  if(method==='POST'){
   const body=req.postDataJSON();writes.push({method,body});
   const row={id:'d-new-'+writes.length,title:null,journal_day:null,occurred_at:at,created_at:at,updated_at:'2026-10-06T01:00:0'+writes.length+'Z',archived_at:null,ai_export_allowed:true,attachments:[],metadata:{},kind:'basket',...body};
   if(rows.some(x=>x.kind==='diary'&&x.journal_day===row.journal_day&&row.kind==='diary'))return r.fulfill({status:409,json:{code:'23505',message:'duplicate key'}});
   if(!valid(row))return r.fulfill({status:400,json:{code:'23514'}});
   rows.push(row);return r.fulfill({status:201,json:[row]});
  }
  if(method==='PATCH'){
   const body=req.postDataJSON();writes.push({method,query:Object.fromEntries(q),body});
   const hit=rows.filter(row=>match(row,q));
   for(const row of hit){const next={...row,...body};if(!valid(next))return r.fulfill({status:400,json:{code:'23514'}});Object.assign(row,next);}
   return r.fulfill({json:hit});
  }
  if(method==='DELETE'){
   const hit=rows.filter(row=>match(row,q));deletes.push(Object.fromEntries(q));
   for(const row of hit)rows.splice(rows.indexOf(row),1);
   return r.fulfill({json:hit.map(row=>({id:row.id}))});
  }
  return r.fulfill({status:500,json:{}});
 });
 await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/basket-files',async r=>{
  const req=r.request(),u=new URL(req.url());
  if(req.method()==='GET'&&u.searchParams.get('action')==='photo'){
   photoReads.push(Object.fromEntries(u.searchParams));
   if(!photoView)return r.fulfill({status:400,json:{error:'bad',code:'OCR_REQUEST_INVALID'}});
   const row=rows.find(x=>x.id===u.searchParams.get('note_id'));
   if(!row?.attachments.some(a=>a.drive_file_id===u.searchParams.get('file_id')))return r.fulfill({status:404,json:{action:'photo',ok:false,code:'photo_not_found'}});
   const nth=row.attachments.findIndex(a=>a.drive_file_id===u.searchParams.get('file_id'));
   return r.fulfill({status:200,contentType:'image/png',headers:{'cache-control':'private, max-age=3600'},body:sized&&u.searchParams.get('size')==='large'?sized[nth%sized.length]:img});
  }
  if(req.method()==='POST'&&u.searchParams.get('action')==='photo-prune'){
   const body=req.postDataJSON();prunes.push({action:body.action,file_ids:body.file_ids,auth:/^Bearer .+/.test(req.headers().authorization||'')});
   return r.fulfill({json:{action:'photo-prune',ok:true,trashed:body.file_ids.length,kept:0,failed:0,unknown:0}});
  }
  if(req.method()==='POST'&&u.searchParams.get('action')==='note-delete'){
   const body=req.postDataJSON(),row=rows.find(x=>x.id===body.note_id);
   if(!row)return r.fulfill({status:404,json:{action:'note-delete',note_id:body.note_id,attachments_total:0,trashed:0,failed:0,unknown:0,ok:false,note_deleted:false,code:'note_not_found'}});
   rows.splice(rows.indexOf(row),1);deletes.push({note_delete:body.note_id});
   return r.fulfill({json:{action:'note-delete',note_id:body.note_id,attachments_total:row.attachments.length,trashed:row.attachments.length,failed:0,unknown:0,ok:true,note_deleted:true}});
  }
  if(req.method()==='POST'){
   uploadCount++;
   const raw=req.postDataBuffer(),text=raw.toString('latin1');
   const id=text.match(/name="note_id"\r\n\r\n([^\r]+)/)?.[1];
   const head=text.match(/name="file"; filename="([^"]+)"\r\nContent-Type: ([^\r]+)\r\n\r\n/);
   const start=text.indexOf(head[0])+head[0].length,end=text.indexOf('\r\n--',start);
   const bytes=raw.subarray(start,end);
   uploads.push({note_id:id,name:head[1],type:head[2],size:jpegSize(bytes),raw_text:/name="raw_text"/.test(text)});
   if(failUploadAt&&uploadCount===failUploadAt)return r.fulfill({status:503,json:{error:'첨부를 저장하지 못했어요.',code:'drive_folder_failed'}});
   const row=rows.find(x=>x.id===id);
   if(!row)return r.fulfill({status:404,json:{code:'note_not_found'}});
   if(row.attachments.length>=20)return r.fulfill({status:400,json:{code:'too_many_attachments'}});
   row.attachments=[...row.attachments,{drive_file_id:'up'+uploadCount,file_name:head[1],mime_type:head[2],size_bytes:bytes.length}];
   row.updated_at=`2026-10-06T02:00:${String(uploadCount).padStart(2,'0')}Z`;
   return r.fulfill({json:{ok:true,note_id:id,attachments:row.attachments}});
  }
  return r.fulfill({status:500,json:{}});
 });
 return {rows,writes,uploads,photoReads,deletes,prunes,errors};
}
async function openDiary(page,width){
 if(width<=760){
  await page.locator('.mobile-tabs [data-mobile-schedule-tab]').click();
  await expect(page.locator('#calendarView')).toBeVisible();
  await page.locator('#calendarView .schedule-switch [data-view="diary"]').click();
 }else await page.locator('.app-nav [data-view="diary"]').click();
 await expect(page.locator('#diaryView')).toBeVisible();
 await expect(page.locator('#diaryRoot [data-diary-title]')).toHaveText('2026년 10월');
}
const cell=(page,day)=>page.locator(`#diaryRoot [data-diary-day="${day}"]`);
async function photoFiles(page,n,{w=3000,h=1500}={}){
 const out=[];for(let i=0;i<n;i++)out.push({name:`IMG_${i+1}.png`,mimeType:'image/png',buffer:await pngFor(page,['#e85','#5a8','#58e'][i%3],w,h)});return out;
}

// HOME-업무일지홈: 업무일지는 홈이라 [일정] 전환 줄은 [달력|할 일|일기] 셋이다.
test('[일정] 머리줄 [달력|할 일|하루 기록]: 높이 32·선택한 쪽 테마색, [하루 기록] 화면, 탭은 늘 달력',async({page})=>{
 const f=await fixture(page);
 await page.locator('.mobile-tabs [data-mobile-schedule-tab]').click();
 const sw=page.locator('#calendarView .schedule-switch');
 await expect(sw).toBeVisible();await expect(sw.locator('button')).toHaveText(['달력','할 일','하루 기록','돌아보기']);
 await expect(sw.locator('[data-view="journal"]')).toHaveCount(0);
 // UI-버튼작게 ③: 폰은 아래 탭 바로 위 한 줄.
 const box=await segBox(sw),tabs=await page.locator('.mobile-tabs').boundingBox();
 expect(Math.round(box.height)).toBe(32);expect(Math.round(tabs.y-(box.y+box.height))).toBe(6);expect(box.x+box.width).toBeLessThanOrEqual(390);
 await sw.locator('[data-view="diary"]').click();
 await expect(page.locator('#diaryView')).toBeVisible();await expect(page.locator('#diaryView')).not.toContainText('준비 중');
 const pressed=page.locator('#diaryView .schedule-switch [aria-pressed="true"]');await expect(pressed).toHaveText('하루 기록');
 expect(await pressed.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe(await page.evaluate(()=>{const e=document.createElement('span');e.style.backgroundColor='var(--ds-pick-bg)';document.body.append(e);const c=getComputedStyle(e).backgroundColor;e.remove();return c;}));
 await page.locator('.mobile-tabs [data-view="home"]').click();await expect(page.locator('#homeView')).toBeVisible();
 await expect(page.locator('#journalRoot [data-journal-input]')).toBeAttached();
 // UI-일정탭달력기본(11/20): 하루 기록을 보다 나가도 [일정]은 달력을 연다. 하루 기록은 위 줄 [하루 기록]으로.
 await page.locator('.mobile-tabs [data-mobile-schedule-tab]').click();
 await expect(page.locator('#calendarView')).toBeVisible();await expect(page).toHaveURL(/view=calendar/);await expect(page.locator('#diaryView')).toBeHidden();
 await expect(page.locator('.mobile-tabs [data-mobile-schedule-tab]')).toHaveAttribute('aria-current','page');
 await page.locator('#calendarView .schedule-switch [data-view="diary"]').click();
 await expect(page.locator('#diaryView')).toBeVisible();await expect(page).toHaveURL(/view=diary/);
 await expect(page.locator('.mobile-tabs [data-mobile-schedule-tab]')).toHaveAttribute('aria-current','page');
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

for(const width of [390,1280]){
 test(`[하루 기록] 달력: 사진 있는 날은 첫 사진이 칸을 채우고 글만 있는 날은 점, 날짜 누르면 크게·옆으로·[별표] 안내, 뒤로가기 ${width}`,async({page})=>{
  const rows=store();rows[1].attachments=['pa','pb','pc','pd','pe','pf'].map(id=>photo(id));
  const f=await fixture(page,{width,rows});await openDiary(page,width);
  const photoDay=cell(page,'2026-10-03');
  await expect(photoDay.locator('.diary-photo img')).toBeVisible();
  const [c,i]=await Promise.all([photoDay.boundingBox(),photoDay.locator('img').boundingBox()]);
  expect(Math.abs(c.width-i.width)).toBeLessThan(3);expect(Math.abs(c.height-i.height)).toBeLessThan(3);
  await expect(photoDay).toHaveAttribute('aria-label','10월 3일, 사진 6장');
  await expect(cell(page,'2026-10-04').locator('[data-diary-dot]')).toBeVisible();await expect(cell(page,'2026-10-04').locator('img')).toHaveCount(0);
  await expect(cell(page,'2026-10-05').locator('[data-diary-dot],img')).toHaveCount(0);
  await expect(cell(page,'2026-10-06')).toHaveAttribute('aria-current','date');
  expect(f.photoReads.every(r=>r.size==='small')).toBe(true);
  await photoDay.click();
  const detail=page.locator('#diaryRoot [data-diary-detail]');
  await expectDiaryDay(page,'10월 3일 토요일');
  // 작은 정사각 격자(폰 한 줄 4칸, PR 1의 "작게"), 그 아래 글.
  const grid=detail.locator('[data-diary-grid] .diary-grid-item');
  await expect(grid).toHaveCount(6);await expect(grid.locator('img').first()).toBeVisible();
  const boxes=await grid.evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:r.width,h:r.height};}));
  if(width<=760)expect(boxes.filter(b=>b.y===boxes[0].y)).toHaveLength(4);
  for(const b of boxes)expect(Math.abs(b.w-b.h)).toBeLessThan(1.5);
  expect(f.photoReads.some(r=>r.size==='large')).toBe(false);
  expect(await detail.evaluate(el=>{const g=el.querySelector('[data-diary-grid]').getBoundingClientRect(),t=el.querySelector('[data-diary-text-view]').getBoundingClientRect();return t.top>=g.bottom-1;})).toBe(true);
  await expect(detail.locator('[data-diary-text-view]')).toHaveText('가을 산책 DIARY_TEXT_SECRET');
  // 누르면 화면 가득 크게(PR 1의 "크게"), 옆으로 넘기기·"3 / 6"·☆ 안내, 뒤로가기는 크게 보기부터 닫는다.
  await grid.nth(2).click();
  const viewer=page.locator('#diaryRoot [data-diary-viewer]');
  await expect(viewer).toBeVisible();
  const vb=await viewer.boundingBox();expect(vb.width).toBe(width);expect(vb.height).toBe(900);
  await expect(viewer.locator('[data-diary-viewer-count]')).toHaveText('3 / 6');
  await expect(viewer.locator('.diary-slide').nth(2).locator('img:not(.img-slot-preview)')).toBeVisible();
  expect(f.photoReads.some(r=>r.size==='large'&&r.note_id==='d3'&&r.file_id==='pc')).toBe(true);
  const vstrip=viewer.locator('[data-diary-viewer-strip]');
  await vstrip.evaluate(el=>el.scrollTo({left:el.clientWidth*3}));
  await expect(viewer.locator('[data-diary-viewer-count]')).toHaveText('4 / 6');
  await page.keyboard.press('ArrowRight');await expect(viewer.locator('[data-diary-viewer-count]')).toHaveText('5 / 6');
  await viewer.locator('[data-diary-star]').click();
  await expect(viewer.locator('[data-diary-star]')).toHaveAttribute('aria-pressed','true');
  await page.goBack();
  await expect(viewer).toHaveCount(0);await expect(detail).toBeVisible();
  await grid.nth(0).click();await expect(viewer.locator('[data-diary-viewer-count]')).toHaveText('1 / 6');
  await viewer.locator('[data-diary-viewer-close]').click();
  await expect(viewer).toHaveCount(0);await expect(grid.nth(0)).toBeFocused();
  const all=detail.locator('[data-diary-source="all"]'),star=detail.locator('[data-diary-source="star"]');
  await expect(all).toHaveAttribute('aria-pressed','true');
  await star.click();
  // 5번째 사진에 ☆를 눌렀으므로 [별표]에는 그 한 장만 모인다.
  await expect(detail.locator('[data-diary-grid] .diary-grid-item')).toHaveCount(1);
  await detail.locator('[data-diary-source="all"]').click();await expect(grid).toHaveCount(6);
  // 뒤로가기는 열린 날짜부터 닫는다.
  await page.goBack();
  await expect(detail).toBeHidden();await expect(page.locator('#diaryView')).toBeVisible();
  // 다음 달로 넘기면 그 달만 읽는다.
  await page.locator('#diaryRoot [data-diary-next]').click();
  await expect(page.locator('#diaryRoot [data-diary-title]')).toHaveText('2026년 11월');
  await expect(page.locator('#diaryRoot [data-diary-status]')).toContainText('아직 하루 기록이 없어요');
  await page.locator('#diaryRoot [data-diary-prev]').click();await expect(cell(page,'2026-10-03').locator('img')).toBeVisible();
  expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
 });
}

test('사진 보기가 아직 안 되면(배포 전) 칸은 작은 ↻, 크게 보기는 ↻ + "Drive에서 열기" 링크',async({page})=>{
 const f=await fixture(page,{photoView:false});await openDiary(page,390);
 await expect(cell(page,'2026-10-03').locator('.diary-photo[data-img-state="failed"] .img-slot-retry.is-passive')).toHaveText('↻');
 await expect(cell(page,'2026-10-03').locator('a')).toHaveCount(0);
 await cell(page,'2026-10-03').click();
 await expect(page.locator('#diaryRoot [data-diary-grid] .img-slot-retry:not(.is-passive)')).toHaveCount(2);
 await page.locator('#diaryRoot [data-diary-grid] .diary-grid-item').first().click({position:{x:4,y:4}});
 const links=page.locator('#diaryRoot [data-diary-viewer] a.diary-photo-link');
 await expect(links).toHaveCount(2);await expect(links.first()).toHaveAttribute('href','https://drive.google.com/file/d/pa/view');
 await expect(links.first()).toHaveText('Drive에서 열기');
 expect(f.errors).toEqual([]);
});

test('쓰기 — 사진만: 그날 행을 먼저 만들고(하루 기록·AI 재료 켬) 1280px JPEG로 줄인 사진(PHOTOSPEED #4379 ③)을 note_id로 한 장씩, 칸에 첫 사진',async({page})=>{
 const f=await fixture(page);await openDiary(page,390);
 const plus=page.locator('#diaryRoot #newDiaryBtn');
 expect(await plus.evaluate(el=>getComputedStyle(el).position)).toBe('fixed');
 await plus.click();
 const ed=page.locator('#diaryRoot [data-diary-editor]');
 await expect(ed.locator('h3')).toHaveText('하루 기록 쓰기');await expect(ed.locator('[data-diary-date]')).toHaveValue('2026-10-06');
 // 사진 고르기가 글보다 앞.
 const [pick,text]=await Promise.all([ed.locator('[data-diary-pick]').boundingBox(),ed.locator('[data-diary-text]').boundingBox()]);expect(pick.y).toBeLessThan(text.y);
 await ed.locator('[data-diary-input]').setInputFiles(await photoFiles(page,2));
 await expect(ed.locator('.diary-thumb.pending')).toHaveCount(2);await expect(ed.locator('[data-diary-count]')).toContainText('2/20');
 await ed.locator('[data-diary-save]').click();
 await expect(ed).toBeHidden();
 await expect(page.locator('#diaryRoot [data-diary-status]')).toHaveText('하루 기록을 저장했어요.');
 const post=f.writes.find(w=>w.method==='POST');
 expect(post.body).toMatchObject({workspace_id:'w',kind:'diary',journal_day:'2026-10-06',ai_export_allowed:true});
 // 저장 칸은 바로 닫히고 사진은 뒤에서 한 장씩 올라간다(B-11) — '저장했어요' 글이 뜬 순간엔 둘째 사진이 아직 올라가는 중일 수 있어, 다 올라간 상태가 될 때까지 기다린다(조건 기다림, 고정 시간 아님).
 await expect.poll(()=>f.uploads.length).toBe(2);
 for(const u of f.uploads){expect(u.note_id).toBe(post.body.id??'d-new-1');expect(u.type).toBe('image/jpeg');expect(u.name).toMatch(/^IMG_\d\.jpg$/);expect(u.size).toEqual({width:1280,height:640});expect(u.raw_text).toBe(false);}
 // 사진이 붙은 뒤 자리 지킴 글(공백 하나)은 지운다.
 await expect.poll(()=>f.rows.find(r=>r.journal_day==='2026-10-06')?.attachments?.length).toBe(2); // 올라간 사진이 행에 붙을 때까지
 // 요청 3665 ②: [저장]은 보내는 한 장도 기다리지 않으므로, 자리 지킴 글은 사진이 붙은 뒤 뒤 줄이 지운다(조건 기다림).
 const row=f.rows.find(r=>r.journal_day==='2026-10-06');await expect.poll(()=>row.raw_text).toBe('');
 await expect(cell(page,'2026-10-06').locator('img')).toBeVisible();
 await expectDiaryDay(page,'10월 6일 화요일');
 await expect(page.locator('#diaryRoot [data-diary-detail] .diary-grid-item')).toHaveCount(2);
 expect(f.errors).toEqual([]);
});

test('쓰기 — 글만 / 둘 다: 글만이면 점, 둘 다면 사진과 글',async({page})=>{
 const f=await fixture(page);await openDiary(page,390);
 await cell(page,'2026-10-01').click();
 // UI-일기손질 ③: no button in the day box; the shared [+] writes the chosen day.
 await expect(page.locator('#diaryRoot [data-diary-detail] button.primary')).toHaveCount(0);
 await page.locator('#diaryRoot #newDiaryBtn').click();
 const ed=page.locator('#diaryRoot [data-diary-editor]');await expect(ed.locator('[data-diary-date]')).toHaveValue('2026-10-01');
 await typeInto(page,field(ed),'글만 남긴 하루');await ed.locator('[data-diary-save]').click();
 await expect(cell(page,'2026-10-01').locator('[data-diary-dot]')).toBeVisible();
 expect(f.writes.filter(w=>w.method==='POST').at(-1).body).toMatchObject({kind:'diary',journal_day:'2026-10-01',raw_text:'글만 남긴 하루',ai_export_allowed:true});
 expect(f.uploads).toHaveLength(0);
 await page.locator('#diaryRoot [data-diary-detail-close]').click();
 await page.locator('#diaryRoot #newDiaryBtn').click();
 await ed.locator('[data-diary-date]').fill('2026-10-02');
 await ed.locator('[data-diary-input]').setInputFiles(await photoFiles(page,1,{w:800,h:600}));
 await typeInto(page,field(ed),'사진과 글');await ed.locator('[data-diary-save]').click();
 await expect(cell(page,'2026-10-02').locator('img')).toBeVisible();
 await expect(page.locator('#diaryRoot [data-diary-text-view]')).toHaveText('사진과 글');
 expect(f.uploads.at(-1).size).toEqual({width:800,height:600});
 expect(f.rows.find(r=>r.journal_day==='2026-10-02').raw_text).toBe('사진과 글');
 expect(f.errors).toEqual([]);
});

test('같은 날은 하나: [+]는 있는 날을 수정으로, 날짜를 있는 날로 바꾸면 수정으로, 서버 409도 수정으로',async({page})=>{
 const f=await fixture(page);await openDiary(page,390);
 await cell(page,'2026-10-03').click();
 await page.locator('#diaryRoot #newDiaryBtn').click();
 const ed=page.locator('#diaryRoot [data-diary-editor]');
 await expect(ed.locator('h3')).toHaveText('하루 기록 수정');await expect(field(ed)).toHaveText('가을 산책 DIARY_TEXT_SECRET',plain);
 await expect(ed.locator('[data-diary-date]')).toBeEnabled();await expect(ed.locator('[data-diary-thumb]')).toHaveCount(2); // 요청 5190: 저장한 뒤에도 날짜를 바꾼다(diary-change-day.spec.mjs)
 await typeInto(page,field(ed),'가을 산책, 수정해 씀');await ed.locator('[data-diary-save]').click();
 await expect(page.locator('#diaryRoot [data-diary-text-view]')).toHaveText('가을 산책, 수정해 씀');
 expect(f.writes.filter(w=>w.method==='POST')).toHaveLength(0);
 expect(f.writes.at(-1)).toMatchObject({method:'PATCH',query:{kind:'eq.diary',id:'eq.d3'},body:{raw_text:'가을 산책, 수정해 씀'}});
 // 새로 쓰다 날짜를 이미 있는 날로 바꾸면 고치기로 열리고 쓰던 글은 아래에 붙는다.
 await page.locator('#diaryRoot [data-diary-detail-close]').click();
 await page.locator('#diaryRoot #newDiaryBtn').click();await expect(ed.locator('h3')).toHaveText('하루 기록 쓰기');
 await typeInto(page,field(ed),'덧붙일 말');await ed.locator('[data-diary-date]').fill('2026-10-04');
 await expect(ed.locator('h3')).toHaveText('하루 기록 수정');await expect(ed.locator('[data-diary-editor-status]')).toHaveText('이 날 하루 기록이 이미 있어 수정으로 열었어요.');
 await expect(field(ed)).toHaveText('글만 쓴 날 덧붙일 말',plain);
 await ed.locator('.diary-actions [data-diary-editor-close]').click();await answerAsk(page,true);
 // 다른 곳에서 먼저 같은 날을 만들었으면(409) 저장하지 않고 고치기로 연다.
 await page.locator('#diaryRoot #newDiaryBtn').click();await typeInto(page,field(ed),'늦게 쓴 글');
 f.rows.push({id:'d6',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-10-06',raw_text:'다른 기기에서 쓴 글',occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:false,attachments:[],metadata:{}});
 await ed.locator('[data-diary-save]').click();
 await expect(ed.locator('h3')).toHaveText('하루 기록 수정');await expect(ed.locator('[data-diary-editor-status]')).toHaveText('이 날 하루 기록이 이미 있어요. 수정으로 열게요.');
 await expect(field(ed)).toHaveText('다른 기기에서 쓴 글 늦게 쓴 글',plain);
 expect(f.rows.filter(r=>r.journal_day==='2026-10-06')).toHaveLength(1);
 expect(f.errors).toEqual([]);
});

// S52-21 DIARY-사진바로올리기: 사진은 고르자마자 올라가므로 실패도 [저장] 전에 그 사진 칸·상태 줄에 보이고, [저장]이 다시 올린다(S59-18부터는 창을 먼저 닫고 뒤에서).
test('21장째는 넣지 않고 안내, 고르자마자 올리다 실패하면 올린 사진은 남고 [저장]으로 이어 올림',async({page})=>{
 const rows=store();rows[1].attachments=Array.from({length:18},(_,i)=>photo('p'+i));
 const f=await fixture(page,{rows,failUploadAt:2});await openDiary(page,390);
 await cell(page,'2026-10-03').click();await page.locator('#diaryRoot [data-diary-edit]').click();
 const ed=page.locator('#diaryRoot [data-diary-editor]');
 // 올리기 답을 잠시 잡아 둔다(고른 직후 화면을 본 뒤 놓음).
 let release;const gate=new Promise(r=>{release=r;});
 await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/basket-files',async r=>{if(r.request().method()==='POST'&&!new URL(r.request().url()).searchParams.get('action'))await gate;return r.fallback();});
 await ed.locator('[data-diary-input]').setInputFiles(await photoFiles(page,3,{w:300,h:200}));
 await expect(ed.locator('[data-diary-editor-status]')).toHaveText('하루 기록 사진은 20장까지예요. 1장은 넣지 않았어요.');
 await expect(ed.locator('.diary-thumb.pending')).toHaveCount(2);await expect(ed.locator('[data-diary-count]')).toContainText('20/20');
 await expect(ed.locator('[data-diary-pick]')).toBeDisabled();
 release();
 // UX-알림하나로(S59-21): 창이 열린 채 못 올린 사진도 실패·[다시 올리기]는 아래 한 줄 하나 — 창 상태 줄·사진 칸 '실패' 줄에 또 쓰지 않는다.
 const dock=page.locator('#uploadDock:not([hidden])');
 await expect(dock.locator('.up-dock-text')).toHaveText('사진 1장 못 올렸어요');
 await expect(dock.getByRole('button',{name:'못 올린 사진 다시 올리기'})).toBeVisible();
 await expect(ed.locator('[data-diary-editor-status]')).not.toContainText('올리지 못했어요');
 await expect(ed.locator('[data-diary-uploads] .up-row')).toHaveCount(0);
 if(process.env.CAPTURE_DIR)await page.screenshot({path:`${process.env.CAPTURE_DIR}/diary-photo-fail-390.png`});
 await expect(ed).toBeVisible();await expect(ed.locator('.diary-thumb.pending')).toHaveCount(1);
 expect(f.rows[1].attachments).toHaveLength(19);
 // 일기 쓰기 칸이 열려 있으면 그 한 줄은 위쪽으로 올라가 [저장]을 가리지 않는다.
 {const note=await dock.boundingBox(),save=await ed.locator('[data-diary-save]').boundingBox();if(note&&save)expect(note.y+note.height<=save.y||note.y>=save.y+save.height,'아래 한 줄이 [저장]을 가리지 않는다').toBe(true);}
 await ed.locator('[data-diary-save]').click();
 // BIZ-저장먼저닫기 3차(S59-18): [저장]하면 창은 먼저 닫히고 남은 사진은 뒤에서 그 일기로 이어 올라간다.
 await expect(ed).toBeHidden();await expect.poll(()=>f.rows[1].attachments.length).toBe(20);
 await expect(dock.getByRole('button',{name:'못 올린 사진 다시 올리기'})).toHaveCount(0); // 뒤로 넘기면 앞 실패 알림은 닫힌다
 expect(f.uploads.map(u=>u.note_id)).toEqual(['d3','d3','d3']);
 expect(f.errors).toEqual([]);
});

test('수정에서 사진 하나 빼기, 글 없는 하루 기록의 마지막 사진은 막고, [하루 기록 삭제]는 note-delete(휴지통)',async({page})=>{
 const rows=store();rows.push({id:'d5',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-10-05',raw_text:'',occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:false,attachments:[photo('only')],metadata:{}});
 const f=await fixture(page,{rows});await openDiary(page,390);
 await cell(page,'2026-10-03').click();await page.locator('#diaryRoot [data-diary-edit]').click();
 const ed=page.locator('#diaryRoot [data-diary-editor]');
 await ed.locator('[data-diary-remove="pa"]').click();
 await expect(page.locator('.kptu-ask .kptu-ask-note')).toContainText('Drive 원본은 휴지통으로 보내요');await answerAsk(page,true);
 await expect(ed.locator('[data-diary-thumb]')).toHaveCount(1);await expect(ed.locator('[data-diary-editor-status]')).toHaveText('사진을 뺐어요. Drive 원본은 휴지통으로 보냈어요.');
 expect(f.prunes).toEqual([{action:'photo-prune',file_ids:['pa'],auth:true}]);
 expect(f.writes.at(-1)).toMatchObject({method:'PATCH',query:{id:'eq.d3',kind:'eq.diary',updated_at:'eq.'+at},body:{attachments:[photo('pb')]}});
 await ed.locator('.diary-actions [data-diary-editor-close]').click();
 await cell(page,'2026-10-05').click();await page.locator('#diaryRoot [data-diary-edit]').click();
 await ed.locator('[data-diary-remove="only"]').click();await answerAsk(page,true);
 await expect(ed.locator('[data-diary-editor-status]')).toContainText('사진 한 장만 있는 하루 기록이라 이 사진은 뺄 수 없어요');
 expect(f.rows.find(r=>r.id==='d5').attachments).toHaveLength(1);
 // UI-버튼통일 ① → 요청 3791 MU2-7: [삭제]는 창 아래 줄 왼쪽 끝(하나짜리 ⋯ 없음). 묻지 않고 바로 빠지고 위쪽 '일기를 지웠어요 · [되돌리기]'. 되돌리면 아무것도 보내지 않는다.
 let asked='';page.on('dialog',d=>{asked=d.message();d.dismiss();});
 await ed.locator('.diary-actions [data-diary-delete]').click();
 await expect(ed).toBeHidden();const undo=page.locator('[data-undo-notice]');
 await expect(undo).toContainText('10월 5일 하루 기록을 삭제했어요.');await expect(cell(page,'2026-10-05').locator('img')).toHaveCount(0);
 await undo.locator('[data-undo-action]').click();await expect(undo).toContainText('하루 기록을 되돌렸어요.');
 await expect(cell(page,'2026-10-05').locator('img')).toHaveCount(1);
 await page.waitForTimeout(600);expect(f.deletes).toEqual([]);
 // 다시 지우고 알림이 닫히면(2초) 그때 note-delete를 보낸다.
 await cell(page,'2026-10-05').click();await page.locator('#diaryRoot [data-diary-edit]').click();
 await ed.locator('.diary-actions [data-diary-delete]').click();
 await page.mouse.move(2,690);
 await expect(undo).toBeHidden({timeout:8000});
 await expect.poll(()=>f.deletes.length,{timeout:8000}).toBeGreaterThan(0);
 expect(asked).toBe('');
 expect(f.deletes).toContainEqual({note_delete:'d5'});await expect(cell(page,'2026-10-05').locator('img')).toHaveCount(0);
 expect(f.errors).toEqual([]);
});

// UI-알림창정리(S61-31): 쓰던 일기가 있으면 다른 화면으로 갈 때 공용 작은 확인창으로 묻는다(브라우저 기본 창 없음).
// [머물기] = 쓰기 창·글 그대로, [나가기] = 그 화면으로 가고 쓰기 창은 닫힘(저장 안 함).
test('쓰던 하루 기록이 있으면 다른 화면으로 가기 전에 작은 확인창: 머물기는 그대로, 나가기는 저장 없이 이동',async({page})=>{
 const f=await fixture(page);await openDiary(page,390);
 page.on('dialog',d=>{throw Error('unexpected dialog '+d.message())});
 await cell(page,'2026-10-01').click();await page.locator('#diaryRoot #newDiaryBtn').click();
 const ed=page.locator('#diaryRoot [data-diary-editor]');await typeInto(page,field(ed),'쓰던 하루 기록');
 await page.evaluate(()=>window.KPTURouter.go('home'));
 expect(await answerAsk(page,false)).toBe('쓰던 하루 기록을 저장하지 않고 나갈까요?');
 await expect(page.locator('#diaryView')).toBeVisible();await expect(field(ed)).toHaveText('쓰던 하루 기록');
 await page.evaluate(()=>window.KPTURouter.go('home'));
 expect(await answerAsk(page,true)).toBe('쓰던 하루 기록을 저장하지 않고 나갈까요?');
 await expect(page.locator('#homeView')).toBeVisible();await expect(page.locator('#diaryView')).toBeHidden();
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// UI-알림창정리(S61-31): 쓰던 일기 창을 폰 뒤로가기로 닫을 때도 공용 작은 확인창. [머물기] = 그대로, [닫기] = 한 번 더 뒤로(그날 상자).
test('폰 뒤로가기로 쓰던 하루 기록 창을 닫을 때 작은 확인창: 머물기는 그대로, 닫기는 그날 상자로',async({page})=>{
 const f=await fixture(page);await openDiary(page,390);
 page.on('dialog',d=>{throw Error('unexpected dialog '+d.message())});
 await cell(page,'2026-10-03').click();await page.locator('#diaryRoot [data-diary-edit]').click();
 const ed=page.locator('#diaryRoot [data-diary-editor]'),detail=page.locator('#diaryRoot [data-diary-detail]');
 await expect(ed).toBeVisible();await typeInto(page,field(ed),' 덧붙임');
 await page.goBack();expect(await answerAsk(page,false)).toBe('쓰던 하루 기록을 저장하지 않고 닫을까요?');
 await expect(ed).toBeVisible();await expect(field(ed)).toContainText('덧붙임');
 await page.goBack();expect(await answerAsk(page,true)).toBe('쓰던 하루 기록을 저장하지 않고 닫을까요?');
 await expect(ed).toBeHidden();await expect(detail).toBeVisible();
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

test('폰 뒤로가기: 쓰기 창 → 날짜 순서로 닫힘',async({page})=>{
 const f=await fixture(page);await openDiary(page,390);
 await cell(page,'2026-10-03').click();await page.locator('#diaryRoot [data-diary-edit]').click();
 const ed=page.locator('#diaryRoot [data-diary-editor]'),detail=page.locator('#diaryRoot [data-diary-detail]');
 await expect(ed).toBeVisible();await expect(page.locator('#diaryRoot [data-diary-cal]')).toBeHidden();
 await page.goBack();await expect(ed).toBeHidden();await expect(detail).toBeVisible();await expect(page.locator('#diaryRoot [data-diary-cal]')).toBeVisible();
 await page.goBack();await expect(detail).toBeHidden();await expect(page.locator('#diaryView')).toBeVisible();
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// S47-18 → 요청 3791 MU2-7: 쓰기 창에는 하나짜리 ⋯가 없다(창 아래 [삭제]). 남은 그날 상자 ⋯ 메뉴가 열린 채 뒤로가기 = 메뉴만 닫힘, 다음 뒤로가기 = 그날 상자.
test('폰 뒤로가기: 그날 상자 ⋯ 메뉴 → 메뉴만, 다음은 그날 상자 · 쓰기 창에는 ⋯ 없음',async({page})=>{
 const f=await fixture(page);await openDiary(page,390);
 await cell(page,'2026-10-03').click();
 const detail=page.locator('#diaryRoot [data-diary-detail]'),menu=page.locator('#diaryDetailMenu');
 await detail.locator('[data-diary-head-more]').click();await expect(menu).toBeVisible();
 await page.goBack();await expect(menu).toBeHidden();await expect(detail).toBeVisible();
 await page.goBack();await expect(detail).toBeHidden();await expect(page.locator('#diaryView')).toBeVisible();
 await cell(page,'2026-10-03').click();await page.locator('#diaryRoot [data-diary-edit]').click();
 const ed=page.locator('#diaryRoot [data-diary-editor]');await expect(ed).toBeVisible();
 await expect(ed.locator('.diary-panel-head .more-dots')).toHaveCount(0);
 await expect(ed.locator('.diary-actions [data-diary-delete]')).toHaveText('삭제');
 expect(await ed.locator('.diary-actions button').evaluateAll(list=>list.map(b=>b.textContent.trim()))).toEqual(['삭제','취소','저장']);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

test('하루 기록은 정리함 목록에 나오지 않는다',async({page})=>{
 const f=await fixture(page);
 await page.evaluate(()=>{window.__copied=[];const keep=t=>{window.__copied.push(String(t));return Promise.resolve();};navigator.clipboard.writeText=keep;navigator.clipboard.write=async items=>keep(await (await items[0].getType('text/plain')).text());});
 await page.evaluate(()=>window.KPTURouter.go('basket'));
 await expect(page.locator('[data-basket-row="b1"]')).toBeVisible();await expect(page.locator('[data-basket-row]')).toHaveCount(1);
 await expect(page.locator('#basketView')).not.toContainText('DIARY_TEXT_SECRET');
 expect(f.errors).toEqual([]);
});

test('[달력] 날짜 목록 맨 위에 그날 하루 기록 첫 사진 작게, 누르면 [하루 기록]의 그날',async({page})=>{
 const f=await fixture(page);
 await page.locator('.mobile-tabs [data-mobile-schedule-tab]').click();await expect(page.locator('#calendarView')).toBeVisible();
 await page.locator('#calendarView [data-calendar-view="month"]').click();
 await page.locator('#calendarGrid .cmv-date-list[data-date="2026-10-03"]').click();
 const preview=page.locator('#calendarDayList #calendarDayDiary [data-diary-preview="2026-10-03"]');
 await expect(preview).toBeVisible();await expect(preview.locator('img')).toBeVisible();await expect(preview).toContainText('가을 산책');
 const list=await page.locator('#calendarDayList').boundingBox(),pb=await preview.boundingBox();expect(pb.y-list.y).toBeLessThan(12);
 const thumb=await preview.locator('img').boundingBox();expect(thumb.width).toBeLessThanOrEqual(48.5);
 await preview.click();
 await expect(page.locator('#calendarDayModal')).toBeHidden();
 await expect(page.locator('#diaryView')).toBeVisible();
 await expectDiaryDay(page,'10월 3일 토요일');
 await expect(cell(page,'2026-10-03')).toHaveAttribute('aria-pressed','true');
 // 일기 없는 날은 미리보기 없음.
 await page.locator('#diaryView .schedule-switch [data-view="calendar"]').click();
 await page.locator('#calendarGrid .cmv-date-list[data-date="2026-10-05"]').click();
 await expect(page.locator('#calendarDayModal')).toBeVisible();await expect(page.locator('#calendarDayDiary')).toHaveCount(0);
 expect(f.errors).toEqual([]);
});

// DAY-합치기(요청 4273): '오늘 한 일'의 원본이 하루 기록 자체라, 달력 날짜 창·하루 기록 그날 창·이 달 목록·[목록]은 '오늘 한 일'을 따로 읽어
// 붙이지 않는다(같은 글이 두 번 보이지 않게). 옛 업무일지 행(kind=work)은 읽지 않는다. 가짜 내용만.
const workRow=(day,raw_text)=>({id:'w-'+day,workspace_id:'w',kind:'work',title:null,journal_day:day,raw_text,occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}});
for(const width of [390,1280])test(`DAY-합치기: 하루 기록 화면·달력 날짜 창에 따로 붙던 '그날 한 일' 칸이 없고 옛 업무일지 행을 읽지 않음 ${width}`,async({page})=>{
 const rows=[...store(),workRow('2026-10-05','옛 가상 줄'),workRow('2026-10-03','옛 가상 줄 둘')];
 const f=await fixture(page,{rows,width});
 const workReads=[];page.on('request',r=>{const u=new URL(r.url());if(u.pathname==='/rest/v1/app_notes'&&u.searchParams.get('kind')==='eq.work')workReads.push(u.search);});
 await openDiary(page,width);
 await expect(cell(page,'2026-10-05').locator('[data-diary-done-dot]')).toHaveCount(0);
 await expect(page.locator('#diaryRoot [data-diary-list-day="2026-10-05"]')).toHaveCount(0);
 await cell(page,'2026-10-03').click();
 const detail=page.locator('#diaryRoot [data-diary-detail]');
 await expect(detail).toContainText('가을 산책');await expect(detail.locator('[data-diary-done]')).toHaveCount(0);await expect(detail).not.toContainText('옛 가상 줄');
 await page.locator('#diaryRoot [data-diary-view="list"]').click();
 const lv=page.locator('#diaryRoot [data-diary-all]');
 await expect(lv.locator('[data-diary-lv-open]').first()).toBeVisible();await expect(lv.locator('[data-diary-lv-done]')).toHaveCount(0);
 expect(workReads).toEqual([]);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// BUG-오늘버튼: [오늘] goes to this month and chooses today (its detail opens), like tapping the day.
for(const width of [390,1280]){
 test(`[하루 기록] [오늘]: 이번 달에서 다른 날을 선택했어도, 다른 달에서도 오늘이 골라지고 상세가 열린다 ${width}`,async({page})=>{
  const rows=store();rows.push({id:'d6',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-10-06',raw_text:'오늘 쓴 하루 기록',occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:false,attachments:[],metadata:{}});
  const f=await fixture(page,{width,rows});await openDiary(page,width);
  const today=page.locator('#diaryRoot [data-diary-today]'),detail=page.locator('#diaryRoot [data-diary-detail]'),title=page.locator('#diaryRoot [data-diary-title]');
  // 아무 날도 안 고른 상태 → 오늘.
  await today.click();
  await expect(cell(page,'2026-10-06')).toHaveAttribute('aria-pressed','true');
  await expectDiaryDay(page,'10월 6일 화요일');await expect(detail.locator('[data-diary-text-view]')).toHaveText('오늘 쓴 하루 기록');
  // 이미 오늘이 골라져 있으면 그대로(닫히지 않음).
  await today.click();
  await expect(detail).toBeVisible();await expect(cell(page,'2026-10-06')).toHaveAttribute('aria-pressed','true');
  // 이번 달에서 다른 날을 고른 뒤 → 오늘로 바뀜.
  await cell(page,'2026-10-03').click();await expectDiaryDay(page,'10월 3일 토요일');
  await today.click();
  await expectDiaryDay(page,'10월 6일 화요일');
  await expect(cell(page,'2026-10-06')).toHaveAttribute('aria-pressed','true');await expect(cell(page,'2026-10-03')).toHaveAttribute('aria-pressed','false');
  await expect(page.locator('#diaryRoot [data-diary-day][aria-pressed="true"]')).toHaveCount(1);
  // 다른 달 → 이번 달로 오고 오늘이 골라짐.
  await page.locator('#diaryRoot [data-diary-prev]').click();await page.locator('#diaryRoot [data-diary-prev]').click();
  await expect(title).toHaveText('2026년 8월');await expect(detail).toBeHidden();
  await today.click();
  await expect(title).toHaveText('2026년 10월');
  await expect(cell(page,'2026-10-06')).toHaveAttribute('aria-pressed','true');
  await expectDiaryDay(page,'10월 6일 화요일');await expect(detail.locator('[data-diary-text-view]')).toHaveText('오늘 쓴 하루 기록');
  // 뒤로가기는 열린 날짜 하나만 닫는다(기록이 겹쳐 쌓이지 않음).
  await page.goBack();await expect(detail).toBeHidden();await expect(page.locator('#diaryView')).toBeVisible();
  expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
 });
}

test('[하루 기록] [오늘]: 오늘 하루 기록이 없으면 "하루 기록 없음", [+]는 오늘을 쓴다',async({page})=>{
 const f=await fixture(page);await openDiary(page,390);
 await page.locator('#diaryRoot [data-diary-next]').click();await expect(page.locator('#diaryRoot [data-diary-title]')).toHaveText('2026년 11월');
 await page.locator('#diaryRoot [data-diary-today]').click();
 const detail=page.locator('#diaryRoot [data-diary-detail]');
 await expect(page.locator('#diaryRoot [data-diary-title]')).toHaveText('2026년 10월');
 await expectDiaryDay(page,'10월 6일 화요일');await expect(detail.locator('[data-wait-empty]',{hasText:'하루 기록 없음'})).toBeVisible();
 await page.locator('#diaryRoot [data-diary-new]').click();
 await expect(page.locator('#diaryRoot [data-diary-date]')).toHaveValue('2026-10-06');
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

for(const scheme of ['light','dark'])for(const width of [390,1280]){
 test(`캡처 ${width} ${scheme}`,async({page},info)=>{
  await page.emulateMedia({colorScheme:scheme});
  const f=await fixture(page,{width});await openDiary(page,width);
  await expect(cell(page,'2026-10-03').locator('img')).toBeVisible();
  await cell(page,'2026-10-03').click();await expect(page.locator('#diaryRoot [data-diary-grid] img').first()).toBeVisible();
  await page.screenshot({path:info.outputPath(`diary-${width}-${scheme}.png`),fullPage:true});
  await page.locator('#diaryRoot [data-diary-grid] .diary-grid-item').nth(1).click();await expect(page.locator('#diaryRoot [data-diary-viewer] .diary-slide').nth(1).locator('img:not(.img-slot-preview)')).toBeVisible();
  await page.screenshot({path:info.outputPath(`diary-view-${width}-${scheme}.png`)});
  await page.locator('#diaryRoot [data-diary-viewer-close]').click();
  await page.locator('#diaryRoot #newDiaryBtn').click();
  await page.locator('#diaryRoot [data-diary-editor] [data-diary-input]').setInputFiles(await photoFiles(page,2,{w:400,h:300}));
  await page.screenshot({path:info.outputPath(`diary-edit-${width}-${scheme}.png`),fullPage:true});
  expect(f.errors).toEqual([]);
 });
}

// UI-일기사진 ②: [사진 고르기]는 촬영 전용이 아니라 시스템 사진 선택창(여러 장)으로 열린다.
test('사진 선택: capture 속성 없이 image/*·여러 장 선택',async({page})=>{
 const f=await fixture(page);await openDiary(page,390);
 await page.locator('#diaryRoot #newDiaryBtn').click();
 const input=page.locator('#diaryRoot [data-diary-editor] [data-diary-input]');
 await expect(input).toHaveAttribute('accept','image/*');await expect(input).toHaveAttribute('multiple','');
 expect(await input.evaluate(el=>el.hasAttribute('capture'))).toBe(false);
 expect(f.errors).toEqual([]);
});

// UI-일기사진 ③: 사진별 코멘트(선택, 200자)는 기존 metadata jsonb(photo_comments)에만 저장한다. 새 열·표·Edge 변경 없음.
// The editor moves focus to its heading one frame after it opens (diary.js openEditor). Wait for that focus before
// typing: a fill that lands first loses focus to the heading, and the typed value can miss the editor state.
async function openEditor(page){
 await page.locator('#diaryRoot #newDiaryBtn').click();
 await expect(page.locator('#diaryRoot #diaryEditorTitle')).toBeFocused();
}
for(const width of [390,1280]){
 test(`사진별 코멘트: 쓰기·보기·크게 보기·빼면 함께 제거·코멘트 없는 기존 하루 기록은 그대로 ${width}`,async({page})=>{
  const f=await fixture(page,{width});await openDiary(page,width);
  await cell(page,'2026-10-03').click();
  // 코멘트 없는 기존 일기: 보기에 코멘트 줄이 없다.
  const detail=page.locator('#diaryRoot [data-diary-detail]');
  await expect(detail.locator('[data-diary-grid] .diary-grid-item')).toHaveCount(2);await expect(detail.locator('[data-diary-captions]')).toHaveCount(0);
  await openEditor(page);
  const ed=page.locator('#diaryRoot [data-diary-editor]');
  const inputs=ed.locator('[data-diary-comment]');await expect(inputs).toHaveCount(2);
  await expect(inputs.first()).toHaveAttribute('maxlength','200');await expect(inputs.first()).toHaveAttribute('aria-label','사진 1 코멘트');
  // 글만 고치면 metadata는 건드리지 않는다.
  await typeInto(page,field(ed),'글만 수정됨');await ed.locator('[data-diary-save]').click();
  await expect(page.locator('#diaryRoot [data-diary-text-view]')).toHaveText('글만 수정됨');
  expect(f.writes.every(w=>!('metadata' in (w.body||{})))).toBe(true);
  // 코멘트 쓰기: 사진 1·2에 달고, 사진 1은 앞뒤 공백과 줄바꿈을 한 줄로 정리.
  await openEditor(page);
  await inputs.first().fill('  단풍 길  ');await inputs.nth(1).fill('둘째 사진');
  // 새 사진 한 장에도 코멘트를 달 수 있고, 저장하면 올라간 사진 id로 이어진다.
  await ed.locator('[data-diary-input]').setInputFiles(await photoFiles(page,1,{w:800,h:600}));
  const pend=ed.locator('[data-diary-pending-comment]');await expect(pend).toHaveCount(1);await pend.fill('새로 올린 사진');
  // 다시 그려져도(사진 고르기) 쓰던 코멘트가 남는다.
  await expect(inputs.first()).toHaveValue('  단풍 길  ');
  await ed.locator('[data-diary-save]').click();
  await expect(detail.locator('[data-diary-captions] li')).toHaveCount(3);
  await expect(detail.locator('[data-diary-captions] li').first()).toHaveText('사진 1 단풍 길');
  const row=f.rows.find(r=>r.id==='d3');
  expect(row.metadata.photo_comments).toEqual({pa:'단풍 길',pb:'둘째 사진',up1:'새로 올린 사진'});
  expect(row.attachments.map(a=>a.drive_file_id)).toEqual(['pa','pb','up1']);
  expect(Object.keys(row)).not.toContain('photo_comments');
  // 크게 보기: 사진 아래에 그 사진의 코멘트.
  await detail.locator('.diary-grid-item').nth(1).click();
  const viewer=page.locator('#diaryRoot [data-diary-viewer]');
  await expect(viewer.locator('[data-diary-viewer-caption]')).toHaveText('둘째 사진');
  await page.keyboard.press('ArrowRight');
  await expect(viewer.locator('[data-diary-viewer-count]')).toHaveText('3 / 3');await expect(viewer.locator('[data-diary-viewer-caption]')).toHaveText('새로 올린 사진');
  await viewer.locator('[data-diary-viewer-close]').click();
  // 고치기: 저장된 코멘트가 입력칸에 보이고, 지우면 코멘트가 빠진다.
  await openEditor(page);
  await expect(inputs.nth(1)).toHaveValue('둘째 사진');
  await inputs.nth(1).fill('');await ed.locator('[data-diary-save]').click();
  await expect(detail.locator('[data-diary-captions] li')).toHaveCount(2);
  expect(f.rows.find(r=>r.id==='d3').metadata.photo_comments).toEqual({pa:'단풍 길',up1:'새로 올린 사진'});
  // 사진을 빼면 그 사진의 코멘트도 같은 저장에서 빠진다.
  await openEditor(page);
  await ed.locator('[data-diary-remove="pa"]').click();await answerAsk(page,true);
  await expect(ed.locator('[data-diary-editor-status]')).toHaveText('사진을 뺐어요. Drive 원본은 휴지통으로 보냈어요.');
  expect(f.prunes).toEqual([{action:'photo-prune',file_ids:['pa'],auth:true}]);
  const removal=f.writes.at(-1);
  expect(removal.body.attachments.map(a=>a.drive_file_id)).toEqual(['pb','up1']);expect(removal.body.metadata.photo_comments).toEqual({up1:'새로 올린 사진'});
  expect(f.rows.find(r=>r.id==='d3').metadata.photo_comments).toEqual({up1:'새로 올린 사진'});
  expect(f.errors).toEqual([]);
 });
}

// BUG-일기사진크게: 크게 보기에서 세로·가로·정사각 사진이 비율대로 화면 안에 전체가 들어온다(contain, 잘림 없음).
for(const [width,height] of [[390,844],[720,900],[880,1000],[1280,800]]){
 test(`크게 보기: 세로·가로·정사각 사진 전체가 비율 유지로 화면 안에 들어온다 ${width}x${height}`,async({page})=>{
  const sizes=[[1200,1800],[1800,1200],[1500,1500],[600,2400],[2400,600]];
  const rows=store();rows[1].attachments=['pa','pb','pc','pd','pe'].map(id=>photo(id));
  const f=await fixture(page,{width,height,rows,photoSizes:sizes});await openDiary(page,width);
  await cell(page,'2026-10-03').click();
  await page.locator('#diaryRoot [data-diary-grid] .diary-grid-item').first().click();
  const viewer=page.locator('#diaryRoot [data-diary-viewer]');
  await expect(viewer).toBeVisible();
  for(let i=0;i<sizes.length;i++){
   if(i)await page.keyboard.press('ArrowRight');
   await expect(viewer.locator('[data-diary-viewer-count]')).toHaveText(`${i+1} / ${sizes.length}`);
   const img=viewer.locator('.diary-slide').nth(i).locator('img:not(.img-slot-preview)');
   await expect(img).toBeVisible();
   await expect.poll(()=>img.evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
   await page.waitForTimeout(450);
   const m=await page.evaluate(([i])=>{
    const v=document.querySelector('[data-diary-viewer]'),s=v.querySelector('[data-diary-viewer-strip]'),img=v.querySelectorAll('.diary-slide img:not(.img-slot-preview)')[i];
    const r=img.getBoundingClientRect(),sr=s.getBoundingClientRect();
    return {x:r.x,y:r.y,w:r.width,h:r.height,sx:sr.x,sy:sr.y,sw:sr.width,sh:sr.height,nw:img.naturalWidth,nh:img.naturalHeight,fit:getComputedStyle(img).objectFit};
   },[i]);
   // 전체가 보인다: 상자가 줄 영역 안에 있고(위아래·좌우 넘침 없음), 실제 그려지는 사진(contain)은 원본 비율이며
   // 한 변이 줄 영역에 닿을 만큼 크게 보인다.
   expect(m.fit).toBe('contain');
   expect(m.x).toBeGreaterThanOrEqual(m.sx-1);expect(m.x+m.w).toBeLessThanOrEqual(m.sx+m.sw+1);
   expect(m.y).toBeGreaterThanOrEqual(m.sy-1);expect(m.y+m.h).toBeLessThanOrEqual(m.sy+m.sh+1);
   expect(m.w).toBeGreaterThan(20);expect(m.h).toBeGreaterThan(20);
   const scale=Math.min(m.w/m.nw,m.h/m.nh),cw=m.nw*scale,ch=m.nh*scale;
   expect(cw).toBeLessThanOrEqual(m.sw+1);expect(ch).toBeLessThanOrEqual(m.sh+1);
   expect(Math.max(cw/m.sw,ch/m.sh)).toBeGreaterThan(0.95);
  }
  expect(f.errors).toEqual([]);
 });
}

// UI-일기뒤로가기: 날짜 패널 위에 크게 보기가 열린 채 폰 뒤로가기 한 번은 크게 보기만 닫고 그날 패널은 남긴다.
// 브라우저 뒤로(goBack)와 앱 뒤로(KPTURouter.back, 안드로이드 뒤로가 부르는 것)를 둘 다 본다.
for(const [how,back] of [['브라우저 뒤로',page=>page.goBack()],['앱 뒤로',page=>page.evaluate(()=>window.KPTURouter.back())]]){
 test(`폰 ${how}: 크게 보기 → 크게 보기만 닫힘, 한 번 더 → 날짜 패널 닫힘 (사진 넘김·×·다시 열기·수정 저장 뒤에도)`,async({page})=>{
  const rows=store();rows[1].attachments=['pa','pb','pc','pd'].map(id=>photo(id));
  const f=await fixture(page,{width:390,rows});await openDiary(page,390);
  const detail=page.locator('#diaryRoot [data-diary-detail]'),viewer=page.locator('#diaryRoot [data-diary-viewer]'),grid=detail.locator('[data-diary-grid] .diary-grid-item');
  const layers=()=>page.evaluate(()=>history.state?.kptuLayers||[]);
  const settle=()=>page.waitForTimeout(250);
  // 크게 보기만 닫혀야 하는 한 번의 뒤로: 패널·격자·글이 그대로이고 기록은 [날짜]까지만 남는다.
  const backClosesViewerOnly=async()=>{
   await expect(viewer).toBeVisible();await back(page);
   await expect(viewer).toHaveCount(0);await settle();
   await expect(detail).toBeVisible();await expectDiaryDay(page,'10월 3일 토요일');await expect(grid).toHaveCount(4);
   await expect(page.locator('#diaryView')).toBeVisible();expect(await layers()).toEqual(['diary-day']);
  };
  await cell(page,'2026-10-03').click();await expect(detail).toBeVisible();expect(await layers()).toEqual(['diary-day']);
  // 1) 바로 뒤로.
  await grid.nth(1).click();expect(await layers()).toEqual(['diary-day','diary-photo']);await backClosesViewerOnly();
  // 2) 사진을 옆으로 넘긴 뒤 뒤로.
  await grid.nth(0).click();await page.keyboard.press('ArrowRight');await expect(viewer.locator('[data-diary-viewer-count]')).toHaveText('2 / 4');await page.keyboard.press('ArrowRight');
  await expect(viewer.locator('[data-diary-viewer-count]')).toHaveText('3 / 4');await backClosesViewerOnly();
  // 3) ×로 닫은 뒤 다시 열고 뒤로, 그리고 ×·뒤로를 번갈아 반복해도 기록이 늘거나 어긋나지 않는다.
  await grid.nth(2).click();await viewer.locator('[data-diary-viewer-close]').click();await expect(viewer).toHaveCount(0);await settle();
  expect(await layers()).toEqual(['diary-day']);await expect(detail).toBeVisible();
  const entries=()=>page.evaluate(()=>navigation.currentEntry.index);
  const at=await entries();
  for(let n=0;n<3;n++){
   await grid.nth(n).click();await expect(viewer).toBeVisible();expect(await entries()).toBe(at+1);
   if(n%2)await backClosesViewerOnly();else{await viewer.locator('[data-diary-viewer-close]').click();await expect(viewer).toHaveCount(0);await settle();}
   expect(await entries()).toBe(at);expect(await layers()).toEqual(['diary-day']);
  }
  await grid.nth(3).click();await backClosesViewerOnly();
  // 4) 같은 날 [고치기] → 저장 뒤에 다시 열어도 마찬가지.
  await detail.locator('[data-diary-edit]').click();await expect(page.locator('#diaryRoot [data-diary-editor]')).toBeVisible();
  await page.locator('#diaryRoot [data-diary-save]').click();await expect(page.locator('#diaryRoot [data-diary-editor]')).toBeHidden();await settle();
  await expect(detail).toBeVisible();await grid.nth(1).click();await backClosesViewerOnly();
  // 한 번 더 뒤로: 그제야 날짜 패널이 닫히고 일기 달력만 남는다(일기 화면은 그대로).
  await back(page);await expect(detail).toBeHidden();await expect(page.locator('#diaryView')).toBeVisible();
  await expect(page.locator('#diaryRoot [data-diary-cal]')).toBeVisible();expect(await layers()).toEqual([]);
  expect(f.errors).toEqual([]);
 });
}

// UI-PC일기 ①: a same-owner sign-in refresh (new token only) fires kptu:session-changed. It used to revoke every cached
// photo object URL, including photos still being read (ensure() itself refreshes the token), so they broke while the
// box said "shown". Now: the same owner keeps the photos; "shown" means the browser really drew it (naturalWidth > 0).
for(const width of [390,1280]){
 test(`사진: 같은 사용자 로그인 갱신(토큰만 바뀜) 중·뒤에도 사진이 그려지고 상태가 맞다 ${width}`,async({page})=>{
  const f=await fixture(page,{width});
  let release,waiting=0;const gate=new Promise(resolve=>{release=resolve;});
  await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/basket-files'&&u.searchParams.get('action')==='photo',async r=>{waiting++;await gate;await r.fallback();});
  await openDiary(page,width);
  const box=cell(page,'2026-10-03').locator('.diary-photo');
  await expect(box).toHaveAttribute('data-state','loading');
  await expect.poll(()=>waiting).toBeGreaterThan(0);
  // The token is refreshed for the same owner while the photo read is still on its way.
  await page.evaluate(()=>{const s=window.KPTURuntime.session.read();window.KPTURuntime.session.write({...s,access_token:s.access_token+'-refreshed',expires_at:Math.floor(Date.now()/1000)+3600});});
  release();
  await expect(box).toHaveAttribute('data-state','shown');
  const drawn=()=>box.locator('img').evaluate(img=>img.complete&&img.naturalWidth>0);
  expect(await drawn()).toBe(true);
  // Another same-owner refresh after the photo is up: it stays drawn, and opening the day reuses the copy.
  await page.evaluate(()=>{const s=window.KPTURuntime.session.read();window.KPTURuntime.session.write({...s,access_token:s.access_token+'-again'});});
  await cell(page,'2026-10-03').click();
  const grid=page.locator('#diaryRoot [data-diary-grid] .diary-photo');
  await expect(grid.first()).toHaveAttribute('data-state','shown');
  expect(await grid.first().locator('img').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
  expect(await drawn()).toBe(true);
  expect(f.photoReads.filter(r=>r.file_id==='pa'&&r.size==='small')).toHaveLength(1);
  expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
 });
}

test('사진: 브라우저가 그리지 못한 사진은 한 번 다시 읽고, 또 실패하면 사진 표시(달력 칸)로 바뀐다',async({page})=>{
 const f=await fixture(page);
 // The photo view answers "image/png" but the bytes cannot be decoded.
 await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/basket-files'&&u.searchParams.get('action')==='photo'&&u.searchParams.get('file_id')==='pa',async r=>{
  f.photoReads.push(Object.fromEntries(new URL(r.request().url()).searchParams));
  await r.fulfill({status:200,contentType:'image/png',body:Buffer.from('not an image')});
 });
 await openDiary(page,390);
 const box=cell(page,'2026-10-03').locator('.diary-photo');
 await expect(box).toHaveAttribute('data-state','link');
 await expect(box.locator('img[src]')).toHaveCount(0);
 await expect(box).toHaveAttribute('data-img-state','failed');
 await expect(box.locator('.img-slot-retry')).toHaveText('↻');
 expect(f.photoReads.filter(r=>r.file_id==='pa'&&r.size==='small')).toHaveLength(2);
 expect(f.writes).toEqual([]);
});

// UI-PC일기 ②: on a PC the diary uses the whole body beside the sidebar (same width rule as [달력]); the phone keeps its look.
for(const width of [390,1280]){
 test(`달력 폭: PC는 사이드바 옆 본문 폭을 다 쓰고, 폰은 그대로 ${width}`,async({page})=>{
  const f=await fixture(page,{width});await openDiary(page,width);
  const m=await page.evaluate(()=>{
   const r=e=>e.getBoundingClientRect(),diary=r(document.querySelector('#diaryRoot')),view=document.querySelector('#diaryView'),cs=getComputedStyle(view);
   const panel={width:view.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight)};
   const cells=[...document.querySelectorAll('#diaryRoot .diary-days > *')].map(r);
   const last=cells[6];
   return {diary:diary.width,panel:panel.width,right:diary.right,cellW:cells[0].width,cellH:cells[0].height,rowRight:last.right,doc:document.documentElement.scrollWidth,vw:innerWidth};
  });
  expect(m.doc).toBeLessThanOrEqual(m.vw);
  expect(Math.abs(m.diary-m.panel)).toBeLessThan(2);
  expect(Math.abs(m.rowRight-m.right)).toBeLessThan(2);
  if(width<=760){
   // Phone: the square cells as before.
   expect(Math.abs(m.cellW-m.cellH)).toBeLessThan(1.5);
  }else{
   // PC: well beyond the old 760px cap, the right edge near the window edge, a month still inside the window.
   expect(m.diary).toBeGreaterThan(860);
   expect(m.vw-m.right).toBeLessThan(60);
   expect(m.cellH).toBeLessThan(m.cellW);
   const bottom=await page.locator('#diaryRoot .diary-days').evaluate(el=>el.getBoundingClientRect().bottom);
   expect(bottom).toBeLessThanOrEqual(900);
  }
  expect(f.errors).toEqual([]);
 });
}

// DIARY-목록색: 이 달 일기 목록(달력 아래, 최신 날짜 먼저, 날짜 + 첫 줄), 날짜를 고르면 같은 자리에 그날 일기, 달력 표시는 테마 대표색.
for(const width of [390,1280]){
 test(`[하루 기록] 이 달 목록: 최신 날짜 먼저, 날짜 누르면 같은 자리에 그날 하루 기록, 닫으면 목록, 표시색은 테마 대표색 ${width}`,async({page})=>{
  const rows=store();rows[2].raw_text='\n첫 줄 글\n둘째 줄';
  const f=await fixture(page,{width,rows});await openDiary(page,width);
  const list=page.locator('#diaryRoot [data-diary-list]'),detail=page.locator('#diaryRoot [data-diary-detail]');
  await expect(list).toBeVisible();
  const items=list.locator('[data-diary-list-day]');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText('10월 4일');await expect(items.nth(0)).toContainText('첫 줄 글');await expect(items.nth(0)).not.toContainText('둘째 줄');
  await expect(items.nth(1)).toContainText('10월 3일');await expect(items.nth(1)).toContainText('가을 산책');
  const calBottom=await page.locator('#diaryRoot [data-diary-cal]').evaluate(el=>el.getBoundingClientRect().bottom+scrollY);
  const listTop=await list.evaluate(el=>el.offsetTop);
  expect(await list.evaluate(el=>el.getBoundingClientRect().top+scrollY)).toBeGreaterThanOrEqual(calBottom-1);
  await items.nth(1).click();
  await expectDiaryDay(page,'10월 3일 토요일');await expect(list).toBeHidden();
  expect(Math.abs(await detail.evaluate(el=>el.offsetTop)-listTop)).toBeLessThan(2);
  await page.locator('#diaryRoot [data-diary-detail-close]').click();
  await expect(detail).toBeHidden();await expect(list).toBeVisible();
  await cell(page,'2026-10-04').click();
  await expectDiaryDay(page,'10월 4일 일요일');await expect(list).toBeHidden();
  await page.locator('#diaryRoot [data-diary-detail-close]').click();
  // 표시색: 글만 있는 날 점은 --kptu-primary-ink, 오늘 숫자는 --kptu-primary-text 글자(동그라미 없음, UI-오늘네모), 고른 날은 숫자 채운 동그라미(--ds-day-sel-bg·--ds-day-sel-ink, UI-고른날진하게).
  const color=(token)=>page.evaluate(t=>{const e=document.createElement('span');e.style.color=`var(${t})`;document.body.append(e);const c=getComputedStyle(e).color;e.remove();return c;},token);
  const ink=await color('--kptu-primary-ink');
  expect(await cell(page,'2026-10-04').locator('[data-diary-dot]').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe(ink);
  // 오늘은 칠하지 않고 강조 글자색 숫자만, 동그라미 없음.
  const accent=await color('--kptu-primary-text');
  expect(await cell(page,'2026-10-06').locator('.diary-num').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  expect(await cell(page,'2026-10-06').locator('.diary-num').evaluate(el=>getComputedStyle(el).color)).toBe(accent);
  expect(await cell(page,'2026-10-06').locator('.diary-num').evaluate(el=>getComputedStyle(el).boxShadow)).toBe('none');
  await cell(page,'2026-10-04').click();
  const fill=await page.evaluate(()=>{const e=document.createElement('span');e.style.backgroundColor='var(--ds-day-sel-bg)';e.style.color='var(--ds-day-sel-ink)';document.querySelector('#diaryView').append(e);const c=getComputedStyle(e);const v=[c.backgroundColor,c.color];e.remove();return v;});
  expect(await cell(page,'2026-10-04').locator('.diary-num').evaluate(el=>[getComputedStyle(el).backgroundColor,getComputedStyle(el).color])).toEqual(fill);
  expect(await cell(page,'2026-10-04').evaluate(el=>getComputedStyle(el).boxShadow)).toBe('none');
  expect(f.errors).toEqual([]);
 });
}

// PERF-첫로딩 '연 화면 유지'(S48-50, first-load.md 12절): 다른 화면에 갔다 같은 달의 일기로 돌아오면 기다림 표시 없이 보던 달력·목록을
// 바로 보이고, 뒤에서 다시 읽은 새 일기(다른 기기에서 쓴 것)는 읽기가 끝나면 그 칸만 바뀐다.
test('[하루 기록] 연 화면 유지: 탭을 갔다 오면 보던 달 그대로, 새 하루 기록은 뒤에서 바뀐다 390',async({page})=>{
 const f=await fixture(page,{width:390});await openDiary(page,390);
 const items=page.locator('#diaryRoot [data-diary-list-day]');
 await expect(items).toHaveCount(2);
 const waits=page.locator('#diaryRoot [data-wait]');
 await expect.poll(()=>waits.count()).toBe(0);
 await page.locator('.mobile-tabs [data-view="home"]').click();await expect(page.locator('#homeView')).toBeVisible();
 f.rows.push({id:'d5',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-10-05',raw_text:'다른 기기 하루 기록',occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:false,attachments:[],metadata:{}});
 let release;const held=new Promise(resolve=>{release=resolve;});
 const notes=u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',hold=async r=>{await held;await r.fallback();};
 await page.route(notes,hold);
 // [일정] 탭은 달력을 연다(UI-일정탭달력기본) — 위 줄 [하루 기록]으로 돌아간다.
 await page.locator('.mobile-tabs [data-mobile-schedule-tab]').click();await expect(page.locator('#calendarView')).toBeVisible();
 await page.locator('#calendarView .schedule-switch [data-view="diary"]').click();await expect(page.locator('#diaryView')).toBeVisible();
 await expect(page.locator('#diaryRoot [data-diary-title]')).toHaveText('2026년 10월');
 // 읽기가 붙잡혀 있는 동안에도 보던 목록 그대로, 기다림 표시 없음.
 await expect(items).toHaveCount(2);
 expect(await waits.count()).toBe(0);
 release();
 await expect(items).toHaveCount(3);
 await expect(page.locator('#diaryRoot [data-diary-list-day="2026-10-05"]')).toContainText('다른 기기 하루 기록');
 expect(await waits.count()).toBe(0);
 await page.unroute(notes,hold);
 expect(f.errors).toEqual([]);
});

// UI-우클릭빈곳전수 ①: PC 일기 상세는 상세 전체의 ⋯(data-ctx="area") 메뉴 — 본문·빈 자리 우클릭은 그 메뉴가 커서 자리에, 글자를 고른 상태·Shift는 브라우저 메뉴 그대로.
test('1280 하루 기록 상세 우클릭: 본문·빈 자리는 [수정][그날 사진 크게 보기][하루 기록 삭제] 메뉴, 글자 고름·Shift는 브라우저 메뉴',async({page})=>{
 const f=await fixture(page,{width:1280});await openDiary(page,1280);
 await cell(page,'2026-10-03').click();
 const detail=page.locator('#diaryRoot [data-diary-detail]'),menu=page.locator('#diaryDetailMenu');
 await expect(detail.locator('[data-diary-text-view]')).toHaveText('가을 산책 DIARY_TEXT_SECRET');
 // 아래 [수정][일기 삭제] 단추는 그대로.
 await expect(detail.locator('.diary-actions button')).toHaveText(['수정','하루 기록 삭제']);
 await page.evaluate(()=>{window.__kept=[];window.addEventListener('contextmenu',e=>window.__kept.push(!e.defaultPrevented));});
 // STAB111: 날짜를 고르면 상세가 부드럽게 스크롤돼 들어온다. 누를 자리는 스크롤이 멈춘 뒤, 누르기 직전마다 다시 잰다(낡은 자리 금지).
 const textAt=async()=>{const tb=await stillBox(page,detail.locator('[data-diary-text-view]'));return {x:Math.round(tb.x+20),y:Math.round(tb.y+tb.height/2)};};
 let {x,y}=await textAt();
 await page.mouse.click(x,y,{button:'right'});
 await expect(menu).toBeVisible();
 await expect(menu.locator('button')).toHaveText(['수정','그날 사진 크게 보기','하루 기록 삭제']);
 const mb=await menu.boundingBox();expect(Math.abs(mb.x-x)).toBeLessThanOrEqual(12);
 await page.keyboard.press('Escape');await expect(menu).toBeHidden();
 // 빈 자리(아래 단추 줄 옆)도 같은 메뉴.
 const ab=await stillBox(page,detail.locator('.diary-actions'));
 await page.mouse.click(Math.round(ab.x+ab.width-10),Math.round(ab.y+ab.height/2),{button:'right'});
 await expect(menu).toBeVisible();
 // 메뉴 [그날 사진 크게 보기] = 크게 보기, 메뉴는 닫힘.
 await menu.locator('button',{hasText:'그날 사진 크게 보기'}).click();
 await expect(menu).toBeHidden();
 await expect(page.locator('#diaryRoot [data-diary-viewer]')).toBeVisible();
 await page.keyboard.press('Escape');await expect(page.locator('#diaryRoot [data-diary-viewer]')).toBeHidden();
 // 글자를 고른 상태·Shift는 브라우저 메뉴(복사).
 ({x,y}=await textAt());
 await page.evaluate(()=>{const t=document.querySelector('#diaryRoot [data-diary-text-view]');getSelection().selectAllChildren(t);window.__kept=[];});
 await page.mouse.click(x,y,{button:'right'});
 await page.evaluate(()=>getSelection().removeAllRanges());
 await page.keyboard.down('Shift');await page.mouse.click(x,y,{button:'right'});await page.keyboard.up('Shift');
 expect(await page.evaluate(()=>window.__kept)).toEqual([true,true]);
 await expect(menu).toBeHidden();
 // 메뉴 [수정]은 아래 [수정]과 같은 쓰기 창.
 ({x,y}=await textAt());
 await page.mouse.click(x,y,{button:'right'});await menu.locator('button',{hasText:'수정'}).click();
 await expect(page.locator('#diaryRoot [data-diary-editor]')).toBeVisible();
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// UI-PC손맛묶음(S56-52, 요청함 11/10 "우클릭: 일기 날짜 칸"): PC 달력 날짜 칸 우클릭은 브라우저 메뉴가 아니라 그날을 고르고 그날 상세 ⋯ 메뉴를 누른 자리에.
test('1280 하루 기록 날짜 칸 우클릭: 그날을 고르고 그날 하루 기록 메뉴(없는 날은 그날 상세만), Shift는 브라우저 메뉴',async({page})=>{
 const f=await fixture(page,{width:1280});await openDiary(page,1280);
 await page.evaluate(()=>{window.__kept=[];window.addEventListener('contextmenu',e=>window.__kept.push(!e.defaultPrevented));});
 const menu=page.locator('#diaryDetailMenu'),detail=page.locator('#diaryRoot [data-diary-detail]');
 // STAB122b(#4592 첫 실행 갈래 13): 달 격자는 이 달 기록을 받기 전에 먼저 그려진다(loadMonth). 받기 전에 우클릭하면 그날 상세에 ⋯가 없어
 // 메뉴를 열지 않고(빈 날과 같은 길), 곧 기록이 와 글만 보였다. 그날 칸에 기록(글·사진)이 붙은 뒤 누른다.
 await expect(cell(page,'2026-10-03')).toHaveAttribute('aria-label',/, (사진|글)/);
 const b=await cell(page,'2026-10-03').boundingBox(),x=Math.round(b.x+b.width/2),y=Math.round(b.y+b.height/2);
 await page.mouse.click(x,y,{button:'right'});
 await expect(cell(page,'2026-10-03')).toHaveAttribute('aria-pressed','true');
 await expect(detail.locator('[data-diary-text-view]')).toHaveText('가을 산책 DIARY_TEXT_SECRET');
 await expect(menu).toBeVisible();await expect(menu.locator('button').first()).toHaveText('수정');await expect(menu.locator('button').last()).toHaveText('하루 기록 삭제');
 // 메뉴는 누른 자리(오른쪽 끝 칸이면 창 안으로 당겨짐).
 const mb=await menu.boundingBox();expect(Math.abs(mb.y-y)).toBeLessThanOrEqual(12);expect(mb.x).toBeLessThanOrEqual(x);expect(mb.x+mb.width).toBeLessThanOrEqual(1280);
 expect(await page.evaluate(()=>window.__kept.at(-1))).toBe(false);
 await page.keyboard.press('Escape');await expect(menu).toBeHidden();
 // STAB111: 고른 날의 상세가 부드럽게 스크롤돼 들어오는 동안 잰 칸 자리는 낡는다 — 멈춘 뒤 잰다.
 // 글·사진 없는 날은 ⋯가 없으니 그날 상세(쓰기 단추)만 열고 브라우저 메뉴는 띄우지 않는다.
 const e=await stillBox(page,cell(page,'2026-10-14'));
 await page.mouse.click(Math.round(e.x+e.width/2),Math.round(e.y+e.height/2),{button:'right'});
 await expect(cell(page,'2026-10-14')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#diaryDetailMenu')).toHaveCount(0);
 expect(await page.evaluate(()=>window.__kept.at(-1))).toBe(false);
 // Shift는 브라우저 메뉴 그대로(그 날 칸의 지금 자리에서).
 const b2=await stillBox(page,cell(page,'2026-10-03'));
 await page.keyboard.down('Shift');await page.mouse.click(Math.round(b2.x+b2.width/2),Math.round(b2.y+b2.height/2),{button:'right'});await page.keyboard.up('Shift');
 expect(await page.evaluate(()=>window.__kept.at(-1))).toBe(true);
 expect(f).toBeTruthy();
});
// STAB-메뉴닫힘(흔들림 묶음 B, 이슈 4866 — 보인 메뉴가 곧 사라짐): 그달 별표·원드라이브 사진 답이 우클릭 메뉴가 열린 뒤 오면 그날 상세를
// 다시 그리는데, 전에는 머리줄을 통째로 새로 그려 열린 메뉴가 사라졌다. 별표 답을 메뉴가 열린 뒤로 붙잡아 같은 차례를 만든다(시간이 아니라 순서로).
test('1280 하루 기록 날짜 칸 우클릭 메뉴: 늦게 온 별표 답으로 그날 상세를 다시 그려도 메뉴는 같은 자리·같은 항목으로 남는다',async({page})=>{
 const f=await fixture(page,{width:1280});
 let release;const gate=new Promise(r=>{release=r});
 await page.route(u=>u.pathname==='/rest/v1/app_diary_stars',async r=>{await gate;await r.fallback();});
 await openDiary(page,1280);
 const menu=page.locator('#diaryDetailMenu'),detail=page.locator('#diaryRoot [data-diary-detail]');
 await expect(cell(page,'2026-10-03')).toHaveAttribute('aria-label',/, (사진|글)/);
 const b=await cell(page,'2026-10-03').boundingBox(),x=Math.round(b.x+b.width/2),y=Math.round(b.y+b.height/2);
 await page.mouse.click(x,y,{button:'right'});
 await expect(detail.locator('[data-diary-text-view]')).toHaveText('가을 산책 DIARY_TEXT_SECRET');
 await expect(menu).toBeVisible();
 const at=await menu.boundingBox(),items=await menu.locator('button').allTextContents();
 // 상세 글 칸에 표시를 달고 답을 놓는다 → 표시가 사라짐 = 그날 상세를 다시 그렸음.
 await detail.locator('[data-diary-text-view]').evaluate(el=>{el.dataset.before='1';});
 release();
 await expect(detail.locator('[data-diary-text-view][data-before]')).toHaveCount(0);
 await expect(menu).toBeVisible();
 expect(await menu.boundingBox()).toEqual(at);
 expect(await menu.locator('button').allTextContents()).toEqual(items);
 await expect(page.locator('#diaryDetailMenu')).toHaveCount(1);
 // 메뉴는 그대로 쓰인다: Esc로 닫히고, 다시 그린 ⋯가 펼침 표시를 돌려받는다.
 await page.keyboard.press('Escape');await expect(menu).toBeHidden();
 await expect(detail.locator('[data-diary-head-more]')).toHaveAttribute('aria-expanded','false');
 expect(f.errors).toEqual([]);
});

// STAB111(#4417): 낮은 창(1280×520)에서는 날짜 칸 우클릭으로 고른 날의 상세가 화면 아래 멀리 있다. 상세를 들이는 스크롤이 길어도
// 방금 연 메뉴가 그 스크롤 때문에 닫히지 않는다(전: 부드러운 스크롤이 공용 '바깥 스크롤 = 닫기' 유예 0.3초를 넘겨 메뉴가 닫힘 — 이 창에서 매번).
test('1280×520 하루 기록 날짜 칸 우클릭: 상세를 들이는 스크롤이 길어도 연 메뉴는 그대로',async({page})=>{
 const f=await fixture(page,{width:1280,height:520});await openDiary(page,1280);
 const menu=page.locator('#diaryDetailMenu');
 const b=await stillBox(page,cell(page,'2026-10-03')),x=Math.round(b.x+b.width/2),y=Math.round(b.y+b.height/2);
 await page.mouse.click(x,y,{button:'right'});
 await expect(menu).toBeVisible();
 await scrollStill(page);
 expect(await page.evaluate(()=>scrollY),'상세가 화면 안으로 스크롤됐다').toBeGreaterThan(0);
 await expect(menu).toBeVisible();
 const mb=await menu.boundingBox();expect(Math.abs(mb.y-y)).toBeLessThanOrEqual(12);
 await menu.locator('button',{hasText:'수정'}).click();
 await expect(page.locator('#diaryRoot [data-diary-editor]')).toBeVisible();
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// NOTE-제목서식줄고정(S61-16 ②): 일기 쓰기 칸도 같은 편집기 띠(.ed-stick) — 긴 일기를 내려도 서식 줄이 위에(PC는 맨 위 줄 아래) 보인다.
for(const width of [412,1280])test(`하루 기록 쓰기: 긴 글을 내려도 서식 줄이 위에 남는다 ${width}`,async({page})=>{
 const rows=store();rows.find(r=>r.id==='d4').raw_text=Array.from({length:90},(_,i)=>'하루 기록 줄 '+(i+1)).join('\n\n');
 const f=await fixture(page,{rows,width,height:800});await openDiary(page,width);
 await cell(page,'2026-10-04').click();
 await openEditor(page);
 const ed=page.locator('#diaryRoot [data-diary-editor]');
 await expect(field(ed)).toContainText('하루 기록 줄 90');
 await expectStickyBand(page,ed);
 if(process.env.CAPTURE_DIR)await page.screenshot({path:`${process.env.CAPTURE_DIR}/diary-sticky-${width}.png`});
 expect(f.errors).toEqual([]);
});

// S70-65 UI-밀기메뉴통일(명진 11/26 08:16 가안): [목록] 보기의 하루 기록 줄은 공용 줄 밀기(row-swipe.js) — 왼쪽으로 밀면 [고정][별표][수정],
// 끝까지 밀어도 칸만(누를 때만 저장), [수정] = 그날 창, 오른쪽으로 밀면 그 줄이 골라진 채 여러 개 고르기. 한 일만 있는 날은 밀지 않는다.
async function lvSwipe(row,dx){
 await row.evaluate((el,dx)=>{const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
  const fire=(type,cx)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:9,pointerType:'touch',isPrimary:true,clientX:cx,clientY:y}));
  fire('pointerdown',x);for(let i=1;i<=12;i++)fire('pointermove',x+dx*i/12);fire('pointerup',x+dx);},dx);
}
const lvTap=async l=>{await l.dispatchEvent('pointerdown',{pointerType:'touch',isPrimary:true,bubbles:true});await l.dispatchEvent('click');};
test('[하루 기록] 목록 폰 390 줄 밀기: 왼쪽 [고정][별표][수정](끝까지 밀어도 저장 없음), 칸을 눌러야 저장·창 열기, 오른쪽 밀기 = 고르기',async({page})=>{
 const rows=[...store(),workRow('2026-10-05','가상 교섭 준비회의')];
 const f=await fixture(page,{rows});await openDiary(page,390);
 await page.locator('#diaryRoot [data-diary-view="list"]').click();
 const lv=page.locator('#diaryRoot [data-diary-all]'),row=lv.locator('[data-diary-lv-swipe="2026-10-04"]'),ends=lv.locator('[data-row-swipe-act="end"]');
 await expect(row).toBeVisible();
 const before=f.writes.length;
 await expect(async()=>{await lvSwipe(row,-430);await expect(ends.first()).toBeVisible({timeout:1000});}).toPass({timeout:10000});
 await expect.poll(() => ends.evaluateAll(els => els.filter(e => !e.classList.contains('row-swipe-half')).map(e => e.getAttribute('aria-label')))).toEqual(['고정','별표','수정']);
 await page.waitForTimeout(600);expect(f.writes.length).toBe(before);
 await lvTap(lv.locator('[data-row-swipe-key="star"]'));
 await expect(row.locator('[data-diary-lv-star]')).toHaveAttribute('aria-pressed','true');
 await expect.poll(()=>f.writes.length).toBeGreaterThan(before);
 // [수정] = 그날 하루 기록 창(⋯ [열기]와 같은 길).
 await expect(async()=>{await lvSwipe(row,-430);await expect(ends.first()).toBeVisible({timeout:1000});}).toPass({timeout:10000});
 await lvTap(lv.locator('[data-row-swipe-key="edit"]'));
 const detail=page.locator('#diaryRoot [data-diary-detail]');await expect(detail).toBeVisible();await expect(detail).toContainText('글만 쓴 날');
 await detail.locator('[data-diary-detail-close]').click();await expect(detail).toBeHidden();
 // 오른쪽 밀기: 칸 없이 그 줄이 골라진다 → [별표] 한꺼번에.
 await expect(async()=>{await lvSwipe(lv.locator('[data-diary-lv-swipe="2026-10-03"]'),200);await expect(lv.locator('[data-row-swipe-key="select"]')).toBeVisible({timeout:1000});await expect(page.locator('#diaryRoot .row-swipe-pickbar')).toBeHidden();await lv.locator('[data-row-swipe-key="select"]').click();await expect(page.locator('#diaryRoot .row-swipe-pickbar')).toBeVisible({timeout:1000});}).toPass({timeout:10000});
 await expect(page.locator('#diaryRoot .row-swipe-pick-count')).toHaveText('1개 선택됨');
 await expect(lv.locator('[data-row-swipe-key="select"]')).toHaveCount(0);
 await expect(page.locator('#diaryRoot .row-swipe-pickbar [data-row-pick-stop]')).toHaveCount(0); // S70-64b: ✕ 없음 — 끝내기는 Esc·뒤로가기
 await page.keyboard.press('Escape');await expect(page.locator('#diaryRoot .row-swipe-pickbar')).toBeHidden();
 // DAY-합치기: '한 일만 있는 날' 줄은 없다(오늘 한 일의 원본이 하루 기록이라).
 await expect(lv.locator('[data-diary-lv-swipe="2026-10-05"]')).toHaveCount(0);
 expect(f.errors).toEqual([]);
});
