import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
// PHOTO-더하기 P2(요청 #4180 ①, 설계 docs/design/photo-more-features.md 1절): 담당조직 기록 입력 칸 아래
// '같은 날 사진 n장 · 붙일까요? [보기] [✕]' 한 줄. 사진이 없으면 줄이 없고, [보기]로 펼쳐 선택한 사진만 📎와 같은 길로 붙는다.
// 사진은 원드라이브 흉내(가짜 이름·1×1 그림). 오늘 사진 3장 + 어제 1장(세지 않음).
test.use({timezoneId:'Asia/Seoul'});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const CDN='https://od-media.example.test';
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
// 시험 화면의 시계는 2026-10-06 10:00(서울)에 멈춰 있다(helpers/home-entry). 서울 그날 0시 = 2026-10-05T15:00Z.
const seoul=ms=>new Date(ms+9*3600*1000).toISOString();
const day0=Date.parse('2026-10-05T15:00:00Z');
const at=(ms,min)=>new Date(ms+min*60*1000).toISOString();
const day=ms=>seoul(ms).slice(0,10);
function odDays(n){
 const today=Array.from({length:n},(_,i)=>({id:`od-t${i}`,name:`od_t${i}.jpg`,taken_at:at(day0,5+i*2),approx:false}));
 return {[day(day0)]:today,[day(day0-3600*1000)]:[{id:'od-y',name:'od_y.jpg',taken_at:at(day0,-60),approx:false}]};
}
async function fixture(page,width,{aiLine='합성 공문 사진 · 교섭 일정 안내임.',aiFail=false,photos=3}={}){
 await page.setViewportSize({width,height:844});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const home=await openHome(page),s={uploads:0,lines:[],confirms:[],orgPosts:[],docPatches:[],links:[]};
 const note={id:'up-1',workspace_id:'w',kind:'basket',raw_text:'',doc:null,occurred_at:'2026-10-06T01:00:00Z',created_at:'2026-10-06T01:00:00Z',updated_at:'2026-10-06T01:00:01Z',archived_at:null,ai_export_allowed:true,attachments:[{drive_file_id:'drv1',file_name:'캡처.png',mime_type:'image/png',size_bytes:6}],metadata:{}};
 await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/basket-files',r=>{if(r.request().method()!=='POST')return r.fallback();s.uploads++;return r.fulfill({json:{ok:true,note_id:'up-1',attachments:note.attachments}})});
 await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/library-files',r=>{if(/^\{"action":"drive-auto"\}$/.test(r.request().postData()||''))return r.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:{ok:true,added:0}}); // S70-73: 자료실을 열 때 자동 등록 부탁 — 올리기가 아님
if(r.request().method()!=='POST')return r.fallback();const body=r.request().postDataBuffer()?.toString('utf8')||'';s.lines.push(/name="mode"\r\n\r\nrecord_line/.test(body));return aiFail?r.fulfill({status:500,json:{error:'x'}}):r.fulfill({json:{ok:true,line:aiLine}})});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',r=>{const q=new URL(r.request().url()).searchParams;if(r.request().method()==='GET'&&q.get('id')==='eq.up-1')return r.fulfill({json:[note]});if(r.request().method()==='POST'){s.notePosts=(s.notePosts||0)+1;return r.fulfill({status:201,json:[{...note,attachments:[],raw_text:r.request().postDataJSON().raw_text}]})}return r.fallback()});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_basket_confirm_links',r=>{const body=r.request().postDataJSON();s.confirms.push(body);s.links=[{id:'l1',workspace_id:'w',summary:body.p_targets[0].summary??null,note_id:'up-1',organization_id:'o',project_id:null,status:'confirmed',note:{...note,kind:'basket',title:null}}];return r.fulfill({json:{ok:true,created:1,existing:0}})});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_record_links',r=>r.request().method()==='GET'?r.fulfill({json:s.links}):r.fallback());
 await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/document-actions',r=>r.fulfill({json:{ok:true,result:'created',document:{id:'doc1',title:'캡처'}}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_documents',r=>{if(r.request().method()==='PATCH'){const b=r.request().postDataJSON();s.docPatches.push(b);return r.fulfill({json:[{id:'doc1',project_id:null,organization_id:b.organization_id,file_id:'drv1'}]})}return r.fallback()});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_suborganization_updates',r=>r.request().method()==='POST'?(s.orgPosts.push(r.request().postDataJSON()),r.fulfill({status:201,json:[{id:'u1'}]})):r.fallback());

 const od={calls:[],media:[]};
 await page.route(u=>u.origin===CDN,r=>{if(/\/orig\//.test(r.request().url()))od.media.push(r.request().url());return r.fulfill({status:200,contentType:'image/png',headers:{'access-control-allow-origin':'*'},body:PNG})});
 await page.route(`${SB}/functions/v1/onedrive-photos`,async r=>{
  const b=r.request().postDataJSON(),ok=d=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(d)});od.calls.push(b.action);
  if(b.action==='status')return ok({configured:true,connected:true,folder:{name:'카메라'},whole:true,can_delete:true});
  if(b.action==='photos')return ok({days:odDays(photos)});
  if(b.action==='photo-urls')return ok({urls:Object.fromEntries(b.ids.map(id=>[id,`${CDN}/${b.size}/${id}.png`])),failed:{}});
  if(b.action==='media-url')return ok({url:`${CDN}/orig/${b.id}.png`,kind:'photo',name:b.id,expires_in:3000});
  return r.fulfill({status:400,contentType:'application/json',body:JSON.stringify({error:'action_invalid'})})});
 // 창을 열 때 서버에 묻지 않는다(quiet): 홈이 받아 둔 원드라이브 연결 상태가 있을 때만 줄을 센다 — 받아 둔 상태를 흉내낸다.
 // 앱이 켜질 때 스스로 묻는 첫 상태 확인(od-warm.js)이 아직 가는 중이면 odStatusCached는 그 답(위 가짜 서버가 붙기 전 = 연결 안 됨)을 나눠 받고 버린다.
 // 그 첫 확인이 끝난 뒤에 묻고, 그 사이 앱이 읽은 것은 세지 않는다.
 await page.waitForFunction(()=>window.KPTUOdWarm?.firstDone===true);
 await page.evaluate(async()=>{const m=await import('/app/diary-onedrive.js');await m.odStatusCached(window.KPTURuntime)});
 od.calls.length=0;
 await clickView(page,'team');await page.locator('[data-so-org="o"]').first().click();
 await expect(page.locator('#wdModal')).toBeVisible();
 await expect(page.locator('#wdInboxClip [data-basket-clip]')).toBeVisible();
 // STAB-갈래4흔들림: 📎는 창을 만들 때부터 보이지만, 붙여넣기·끌어 놓기는 그 조직을 다 읽은 뒤(수정 권한이 정해진 뒤)부터 받는다.
 // 조직 읽기가 끝났다는 신호(#wdState의 기다림 표시가 사라짐)를 기다린다 — 읽기가 늦으면 붙여넣기가 그냥 지나가던 경쟁.
 await expect(page.locator('#wdState [data-wait]')).toHaveCount(0);
 await expect(page.locator('#wdState')).toHaveText('');
 return {...home,errors,s,od};
}

const line=page=>page.locator('#wdTimePhotos');
const noScrollX=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);

for(const width of [412,1280]){
 test.describe(`조직 기록 같은 날 사진 제안 ${width}`,()=>{
  test.use({hasTouch:width<761});
  test(`오늘 사진 3장이면 한 줄이 뜨고(어제 사진은 안 셈), [보기]→선택→붙이기는 📎와 같은 길로 입력 칸 파일이 된다 ${width}`,async({page})=>{
   const f=await fixture(page,width);
   await expect(line(page)).toBeVisible();
   await expect(line(page).locator('[data-tp-head]')).toHaveText('같은 날 사진 3장 · 붙일까요?');
   await expect(line(page).locator('[data-tp-open]')).toHaveText('보기');
   expect(await line(page).locator('[data-tp-open]').evaluate(b=>getComputedStyle(b).borderTopWidth)).toBe('0px'); // 폰 창·PC 오른쪽 칸 어디서나 테두리 없는 글자 단추
   await expect(line(page).locator('[data-tp-x]')).toBeVisible();
   await expect(line(page).locator('[data-tp-pick]')).toBeHidden();
   // 열린 뒤 아래 기록 칸 위치가 같다(펼치기 전후가 아니라 줄이 그려진 뒤 안정) + 입력 칸 초점을 빼앗지 않는다.
   await page.locator('#wdInboxText').focus();
   const y0=await page.locator('#wdLog').evaluate(e=>Math.round(e.getBoundingClientRect().top));
   await page.waitForTimeout(400);
   expect(await page.locator('#wdLog').evaluate(e=>Math.round(e.getBoundingClientRect().top))).toBe(y0);
   await expect(page.locator('#wdInboxText')).toBeFocused();
   await line(page).locator('[data-tp-open]').click();
   await expect(line(page).locator('[data-tp-item]')).toHaveCount(3);
   await expect(line(page).locator('[data-tp-head]')).toHaveText('같은 날 사진 3장');
   // 칸은 입력 칸 폭 전체를 쓴다([오늘 ▾] 너비로 찌그러져 글이 안 보이고 사진이 점만 하던 것).
   const wide=await page.evaluate(()=>{const w=s=>document.querySelector(s).getBoundingClientRect().width,h=document.querySelector('#wdTimePhotos [data-tp-head]');return{line:w('#wdTimePhotos')/w('#wdInboxText'),item:w('#wdTimePhotos [data-tp-item]'),head:h.clientWidth>0&&h.scrollWidth<=h.clientWidth}});
   expect(wide.line).toBeGreaterThan(.95);expect(wide.item).toBeGreaterThan(44);expect(wide.head).toBe(true);
   if(process.env.CAPTURE_DIR)await page.screenshot({path:`${process.env.CAPTURE_DIR}/org-day-photos-${width}.png`});
   await line(page).locator('[data-tp-item]').nth(0).click();
   await line(page).locator('[data-tp-item]').nth(2).click();
   await expect(line(page).locator('[data-tp-attach]')).toHaveText('붙이기 2');
   await line(page).locator('[data-tp-attach]').click();
   await expect(page.locator('#wdInboxFiles [data-basket-file]')).toHaveCount(2);
   await expect(line(page)).toBeHidden(); // 붙인 뒤에는 이번 창에서 접힌다
   expect(f.s.uploads).toBe(0); // 붙이기만 한다 — 올리기는 [저장] 뒤 기존 길
   expect(await noScrollX(page)).toBe(true);
   expect(f.errors).toEqual([]);
  });
  test(`[✕]는 이번 창에서만 접는다(저장 없음) ${width}`,async({page})=>{
   const f=await fixture(page,width);
   await expect(line(page)).toBeVisible();
   await line(page).locator('[data-tp-x]').click();
   await expect(line(page)).toBeHidden();
   expect(f.s.uploads).toBe(0);
   expect(f.errors).toEqual([]);
  });
  test(`오늘 사진이 없으면 줄이 없다 ${width}`,async({page})=>{
   const f=await fixture(page,width,{photos:0});
   await expect.poll(()=>f.od.calls.includes('photos')).toBe(true);
   await expect(line(page)).toBeHidden();
   expect(await noScrollX(page)).toBe(true);
   expect(f.errors).toEqual([]);
  });
 });
}
