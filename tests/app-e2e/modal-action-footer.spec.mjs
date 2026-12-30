import {test,expect} from '@playwright/test';
import {answerAsk} from './helpers/small-notice.mjs';
import {openHome} from './helpers/home-entry.mjs';

const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const orgs=Array.from({length:16},(_,i)=>({id:'footer-org-'+i,name:'합성 담당조직 '+(i+1),active:true}));
const event={id:'event',title:'오전 일정',start:'2026-10-06T10:00:00+09:00',end:'2026-10-06T11:00:00+09:00',calendarId:'c',recurring:false,organizationIds:[]};
const cases=[
  {id:'eventModal',save:'saveEventBtn',status:'eventStatus',last:'#soEventOrgChecks .aop-row:last-child',input:'eventDescription'},
  {id:'ciGoogleModal',save:'ciGoogleSave',status:'ciGoogleStatus',last:'#soGoogleEditOrgChecks .aop-row:last-child',input:'ciGoogleMemo'},
  {id:'gtTaskModal',save:'gtSaveBtn',status:'gtEditStatus',last:'#gtEditLinkBody .aop-row:last-child',input:'gtEditNotes'}
];
test.use({timezoneId:'Asia/Seoul'});

async function open(page,c,{gate=null,error="합성 저장 오류"}={}){
  await openHome(page,{query:'?view=calendar'});
  const writes=[];
  await page.route(SB+'/**',async route=>{
    const req=route.request(),u=new URL(req.url()),p=u.pathname;
    if(p.endsWith('app_suborganizations'))return route.fulfill({json:orgs});
    if(p.endsWith('app_suborganization_assignees'))return route.fulfill({json:orgs.map(o=>({organization_id:o.id,user_id:'home-test'}))});
    if(p.endsWith('google-calendar')&&u.searchParams.get('action')==='event')return route.fulfill({json:{event}});
    // UI-앱안알림 4·5: 맨 위 알림 줄이 시작 때 묻는 phone-push notices(POST로 묻는 읽기)는 이 시험의 저장 요청이 아니다.
    if(p.endsWith('/functions/v1/phone-push')&&/[?&]action=(notices|recent)\b/.test(req.url()))return route.fulfill({json:{ok:true,items:[]}});
    // 저장 요청 = 이 세 창이 쓰는 달력·할 일 함수뿐. 첫 화면 뒤에 앱이 POST로 미리 묻는 읽기(원드라이브·드라이브 상태, 회의 대기 목록 등)는 세지 않는다.
    if(req.method()==='POST'&&/\/functions\/v1\/google-(calendar|tasks)$/.test(p)){writes.push(req.postDataJSON());await gate;return route.fulfill({status:500,json:{message:error}});}
    return route.fallback();
  });
  await page.waitForFunction(()=>window.__KPTU_RELOAD_SUBORGANIZATIONS__&&window.KPTUGoogleTasks);
  await page.evaluate(()=>window.__KPTU_RELOAD_SUBORGANIZATIONS__());
  if(c.id==='eventModal')await page.locator('#newEventBtn').click();
  if(c.id==='ciGoogleModal')await page.locator('[data-google-event="event"]').first().click();
  if(c.id==='gtTaskModal')await page.evaluate(()=>window.KPTUGoogleTasks.openEditor({id:'today',title:'오늘 항목',status:'needsAction',taskListId:'default'}));
  await expect(page.locator('#'+c.id)).toBeVisible();
  await expect(page.locator('#'+c.save)).toBeEnabled();
  return writes;
}
async function top(page,c){await page.locator('#'+c.id+' .modal-card').evaluate(el=>el.scrollTop=0);}
async function inViewport(locator){
  const r=await locator.boundingBox();expect(r).not.toBeNull();expect(r.y).toBeGreaterThanOrEqual(0);
  expect(r.y+r.height).toBeLessThanOrEqual(await locator.page().evaluate(()=>innerHeight));
}

for(const width of [360,1280])for(const c of cases){
  test(`${width}px ${c.id}: save/error stay visible and last input clears footer`,async({page})=>{
    await page.setViewportSize({width,height:640});await open(page,c);await top(page,c);
    await inViewport(page.locator('#'+c.save));
    const card=page.locator('#'+c.id+' .modal-card');
    const cardAtTop=await card.boundingBox(),footerAtTop=await page.locator('#'+c.id+' .modal-action-footer').boundingBox();
    expect(Math.abs((footerAtTop.y+footerAtTop.height)-(cardAtTop.y+cardAtTop.height))).toBeLessThanOrEqual(1);
    await card.evaluate(el=>el.scrollTop=el.scrollHeight);
    const last=await page.locator(c.last).last().boundingBox(),footer=await page.locator('#'+c.id+' .modal-action-footer').boundingBox();
    expect(last.y+last.height).toBeLessThanOrEqual(footer.y);
    // Hit-test the full 44px target (including D-3c's transparent extension).
    for(const button of await page.locator('#'+c.id+' .modal-action-footer button:visible').all()){
      const hit=await button.evaluate(el=>{const r=el.getBoundingClientRect();return [-21,21].every(d=>document.elementFromPoint(r.x+r.width/2,r.y+r.height/2+d)?.closest('button')===el)&&[-21,21].every(d=>document.elementFromPoint(r.x+r.width/2+d,r.y+r.height/2)?.closest('button')===el);});
      expect(hit).toBe(true);
    }
    if(c.id==='eventModal')await page.locator('#eventTitle').fill('합성 저장 시험');
    if(c.id==='gtTaskModal')await page.locator('#gtEditNotes').fill('수정 입력을 보존하는 합성 저장 시험');
    await top(page,c);await page.locator('#'+c.save).click();
    await expect(page.locator('#'+c.status)).toContainText('합성 저장 오류');await top(page,c);
    await inViewport(page.locator('#'+c.status));await inViewport(page.locator('#'+c.save));
    expect(await page.locator('#'+c.status).evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(12);
  });
}

test('event task mode shares the footer and keeps failed draft',async({page})=>{
  await page.setViewportSize({width:360,height:640});const c=cases[0];await open(page,c);
  await page.locator('[data-event-mode="task"]').click();await page.locator('#eventTitle').fill('합성 할 일');
  await top(page,c);await inViewport(page.locator('#saveEventBtn'));await page.locator('#saveEventBtn').click();
  await expect(page.locator('#eventStatus')).toContainText('합성 저장 오류');await expect(page.locator('#eventTitle')).toHaveValue('합성 할 일');
  await top(page,c);await inViewport(page.locator('#eventStatus'));
});

for(const c of cases)test(`${c.id}: visual keyboard releases footer and restores when keyboard viewport recovers`,async({page})=>{
  await page.setViewportSize({width:360,height:640});await open(page,c);
  await page.locator('#'+c.input).focus();
  await page.evaluate(()=>{Object.defineProperty(visualViewport,'height',{configurable:true,value:320});visualViewport.dispatchEvent(new Event('resize'));});
  const footer=page.locator('#'+c.id+' .modal-action-footer');
  await expect(footer).toHaveCSS('position','static');
  await page.locator('#'+c.input).scrollIntoViewIfNeeded();
  const input=await page.locator('#'+c.input).boundingBox(),r=await footer.boundingBox();expect(input.y+input.height).toBeLessThanOrEqual(r.y);
  await page.evaluate(()=>{delete visualViewport.height;visualViewport.dispatchEvent(new Event('resize'));});
  await expect(footer).toHaveCSS('position','sticky');await top(page,c);await inViewport(page.locator('#'+c.save));
});

test('rotation with focused input keeps the footer pinned',async({page})=>{
  await page.setViewportSize({width:360,height:640});await open(page,cases[0]);
  await page.locator('#eventDescription').focus();await page.setViewportSize({width:640,height:360});
  await expect(page.locator('#eventModal .modal-action-footer')).toHaveCSS('position','sticky');
  await page.locator('#saveEventBtn').focus();await top(page,cases[0]);await inViewport(page.locator('#saveEventBtn'));
});

test('closing and reopening clears keyboard state; zoom does not release footer',async({page})=>{
  await page.setViewportSize({width:360,height:640});await open(page,cases[0]);
  await page.evaluate(()=>{Object.defineProperty(visualViewport,'height',{configurable:true,value:320});visualViewport.dispatchEvent(new Event('resize'));});
  await expect(page.locator('#eventModal .modal-action-footer')).toHaveCSS('position','static');
  await page.locator('[data-close="eventModal"]').click();await expect(page.locator('#eventModal')).toBeHidden();
  await page.evaluate(()=>{delete visualViewport.height;visualViewport.dispatchEvent(new Event('resize'));});
  await page.locator('#newEventBtn').click();await expect(page.locator('#eventModal .modal-action-footer')).toHaveCSS('position','sticky');
  await page.evaluate(()=>{Object.defineProperty(visualViewport,'scale',{configurable:true,value:2});Object.defineProperty(visualViewport,'height',{configurable:true,value:320});visualViewport.dispatchEvent(new Event('resize'));});
  await expect(page.locator('#eventModal .modal-action-footer')).toHaveCSS('position','sticky');
});

test('pending save and wrapped server error remain above the save button',async({page})=>{
  await page.setViewportSize({width:360,height:640});let release;const gate=new Promise(r=>release=r);
  const error='합성 저장 오류: '+('연결을 다시 확인해 주세요. '.repeat(12));
  const c=cases[0];await open(page,c,{gate,error});await page.locator('#eventTitle').fill('진행 상태 시험');await top(page,c);
  await page.locator('#saveEventBtn').click();
  try{await expect(page.locator('#eventStatus')).toContainText('저장 중');await top(page,c);await inViewport(page.locator('#eventStatus'));await inViewport(page.locator('#saveEventBtn'));}finally{release();}
  await expect(page.locator('#eventStatus')).toContainText(error.trim());await expect(page.locator('#eventStatus')).toContainText('저장 결과를 확인하지 못했어요. 입력은 유지했어요.');await expect(page.locator('#eventStatus').getByRole('button',{name:'목록에서 저장 결과 확인'})).toBeVisible();await expect(page.locator('#eventTitle')).toHaveValue('진행 상태 시험');await expect(page.locator('#eventModal')).toBeVisible();await expect(page.locator('#saveEventBtn')).toBeEnabled();await expect(page.locator('#saveEventBtn')).not.toHaveAttribute('aria-busy','true');await top(page,c);
  await inViewport(page.locator('#eventStatus'));await inViewport(page.locator('#saveEventBtn'));
});

test('pinned calendar delete keeps confirmation and the existing request',async({page})=>{
  await page.setViewportSize({width:360,height:640});const c=cases[1],writes=await open(page,c);await top(page,c);
  await page.locator('#ciGoogleDelete').click();await answerAsk(page,false);
  expect(writes).toHaveLength(0);await expect(page.locator('#ciGoogleModal')).toBeVisible();
  const deleted=[];await page.route(SB+'/functions/v1/google-calendar',route=>{
    deleted.push(route.request().postDataJSON());return route.fulfill({json:{ok:true}});
  });
  await page.locator('#ciGoogleDelete').click();await answerAsk(page,true);
  await expect(page.locator('#ciGoogleModal')).toBeHidden();
  expect(deleted).toEqual([{action:'delete-event',calendar_id:'c',event_id:'event'}]);
});

test('input auto-zoom still releases the footer when the visual keyboard opens',async({page})=>{
  await page.setViewportSize({width:360,height:640});await open(page,cases[0]);
  await page.locator('#eventDescription').focus();
  await page.evaluate(()=>{Object.defineProperty(visualViewport,'scale',{configurable:true,value:1.2});Object.defineProperty(visualViewport,'height',{configurable:true,value:280});visualViewport.dispatchEvent(new Event('resize'));});
  await expect(page.locator('#eventModal .modal-action-footer')).toHaveCSS('position','static');
  await page.evaluate(()=>{Object.defineProperty(visualViewport,'height',{configurable:true,value:innerHeight/1.2});visualViewport.dispatchEvent(new Event('resize'));});
  await expect(page.locator('#eventModal .modal-action-footer')).toHaveCSS('position','sticky');
});

// 재발 방지 점검표 RC6-13(docs/design/regression-checklist.md, 요청 #4207, design-decisions 'UI-메뉴창정리'): 창 머리 닫기는
// 테두리 없는 ✕ 하나 — 같은 부품(.modal-card) 창은 모두 같다(design-decisions '닫기 ✕'). 머리(카드 위 64px) 안 닫기 단추가 정확히 하나,
// 글자 ×·✕ 하나(또는 그림만), 보이는 테두리 없음, 이름이 '닫기'로 끝남. 일정·구글 일정·할 일·구글 할 일 창, 폰 360·PC 1280.
const closeLook=(page,id)=>page.evaluate(id=>{
  const card=document.querySelector('#'+id+' .modal-card'),c=card.getBoundingClientRect();
  const btns=[...card.querySelectorAll('button')].filter(b=>{const r=b.getBoundingClientRect();return b.checkVisibility()&&r.height>0&&r.top<c.top+64&&/닫기|close/i.test((b.getAttribute('aria-label')||'')+' '+(b.title||'')+' '+b.textContent)});
  return btns.map(b=>{const s=getComputedStyle(b);return {text:b.textContent.trim(),label:b.getAttribute('aria-label')||'',svg:!!b.querySelector('svg'),border:['Top','Right','Bottom','Left'].some(k=>parseFloat(s['border'+k+'Width'])>0&&!/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(s['border'+k+'Color']))};});
},id);
for(const width of [360,1280])for(const c of cases)test(`RC6-13 ${width}px ${c.id}: 창 머리 닫기는 테두리 없는 ✕ 하나`,async({page})=>{
  await page.setViewportSize({width,height:640});await open(page,c);await top(page,c);
  const b=await closeLook(page,c.id);
  expect(b.length,'머리 닫기 단추 하나').toBe(1);
  expect(/^[×✕]$/.test(b[0].text)||(b[0].svg&&!b[0].text),`✕ 하나(글자 '${b[0].text}')`).toBe(true);
  expect(b[0].border,'테두리 없음').toBe(false);
  expect(b[0].label,'이름은 닫기').toMatch(/닫기$/);
});
