import {OPERATOR_ORG_ORDER,OPERATOR_REPORT_CALENDAR} from '../org-order-fixture.mjs';
const operatorViewPrefs=()=>({org_order:OPERATOR_ORG_ORDER,report_calendar:OPERATOR_REPORT_CALENDAR});
import {clickView} from './helpers/shell-navigation.mjs';
import { test, expect } from '@playwright/test';
import { openSignedIn } from './helpers/session-login.mjs';
import { SHEET, chosenKeys, openPicker, offeredKeys, toggleKeys, removeKey } from './helpers/area-org-picker.mjs';

// TASK-조직상세 and TASK-조직순서 in the whole app: the organization detail shows the Google tasks linked to the organization,
// adds a task already linked to it and links an existing one; the list and the editor follow the shared order.
const TEST_ORIGIN=process.env.APP_E2E_ORIGIN||'http://127.0.0.1:8123';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const user={id:'qa-user',email:'qa@example.org',user_metadata:{display_name:'QA'}};
// 화면 시계를 이때(2026-10-06 화 10:00 KST)로 굳히고 '오늘'도 여기서 센다 — 실제 날짜를 쓰면 시험 도중 자정(KST·UTC)을 넘길 때 자료의 오늘과 화면의 오늘이 갈린다.
const PAGE_NOW='2026-10-06T01:00:00Z';
test.beforeEach(async({page})=>{await page.clock.setFixedTime(new Date(PAGE_NOW))});
const kstDateKey=(offset=0)=>new Date(Date.parse(PAGE_NOW)+9*60*60*1000+offset*24*60*60*1000).toISOString().slice(0,10);
const gt=(id,due,extra={})=>({id,title:id,taskListId:'@default',taskListTitle:'내 할 일',due:due===null?null:`${kstDateKey(due)}T00:00:00.000Z`,status:'needsAction',source:'google-task',...extra});
const NAMES=['공항철도지부','용인경전철지부','서울교통공사9호선지부','인천교통공사노동조합','신분당선지부','전국철도노동조합','메트로9호선노동조합','부산지하철노동조합','김포도시철도지부','서해선지부','대구교통공사노동조합','지티엑스에이운영지부','서울교통공사노동조합','국민연금지부'];
const orgs=NAMES.map((name,i)=>({id:'o'+i,workspace_id:'qa-ws',name,organization_type:'미분류',default_assignee_name:null,created_by:'qa-user',active:true,aliases:[]}));
const RAIL='o5';
const ORDERED=['전국철도노동조합','|','서울교통공사노동조합','부산지하철노동조합','대구교통공사노동조합','인천교통공사노동조합','|','서해선지부','신분당선지부','지티엑스에이운영지부','공항철도지부','|','메트로9호선노동조합','서울교통공사9호선지부','김포도시철도지부','용인경전철지부','|','국민연금지부'];

async function mock(page,calls){
  const data=[...orgs,...Array.from({length:calls.extraOrganizations||0},(_,i)=>({...orgs[0],id:'extra-'+i,name:'기타 조직 '+i}))];
  await page.route(`${SB}/**`,async route=>{
    const req=route.request(),u=new URL(req.url()),p=u.pathname,q=u.search;
    const ok=x=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(x??null)});
    const paged=rows=>{const offset=Number(u.searchParams.get('offset')||0),limit=u.searchParams.get('limit');return rows.slice(offset,limit===null?undefined:offset+Number(limit))};
    if(p==='/auth/v1/token')return ok({access_token:'qa',refresh_token:'qa',expires_in:3600,expires_at:4102444800,user});
    if(p==='/auth/v1/user')return ok(user);
    if(p==='/rest/v1/app_workspace_members')return ok([{workspace_id:'qa-ws',user_id:'qa-user',role:'owner',workspace:{id:'qa-ws',slug:'qa',name:'웹2'}}]);
    if(p==='/rest/v1/app_workspaces')return ok([{id:'qa-ws',name:'웹2'}]);
    // MULTI ②-3: 담당조직 묶음·보고 캘린더는 내 프로필 설정(view_prefs). 이 시험은 운영자 값을 가진 사람.
    if(p==='/rest/v1/app_profiles')return ok([{user_id:'qa-user',display_name:'QA',view_prefs:operatorViewPrefs()}]);
    if(p==='/rest/v1/app_spaces')return ok([{id:'p1',workspace_id:'qa-ws',owner_id:'qa-user',name:'민자철도',parent_id:null,status:'active',sort_order:1,metadata:{project_system:'v2'}}]);
    if(p==='/rest/v1/app_suborganizations'){
      const id=u.searchParams.get('id')?.replace(/^eq\./,'');
      return ok(paged(id?data.filter(o=>o.id===id):data));
    }
    if(p==='/rest/v1/app_suborganization_assignees'){
      if(u.searchParams.get('organization_id'))return ok([{user_id:'qa-user'}]);
      if(u.searchParams.get('user_id'))return ok(paged(data.map(o=>({organization_id:o.id}))));
      return ok(paged(data.map(o=>({organization_id:o.id,user_id:'qa-user',assigned_by:'qa-user',created_at:'2026-09-15T00:00:00Z'}))));
    }
    if(calls.summary&&p==='/rest/v1/app_record_links'){calls.push({action:'record-links',query:Object.fromEntries(u.searchParams),noteWindow:u.searchParams.getAll('note.occurred_at')});return ok([{google_task_id:'summary-pending',organization_id:RAIL,status:'confirmed'},{google_task_id:'summary-done',organization_id:RAIL,status:'confirmed'}])}
    if(calls.summary&&p==='/rest/v1/app_suborganization_updates'){calls.push({action:'updates',query:Object.fromEntries(u.searchParams)});return ok([{organization_id:RAIL,occurred_at:'2026-01-09T00:00:00Z',raw_text:'old'}])}
    if(p==='/functions/v1/google-tasks'){
      const action=u.searchParams.get('action'),body=req.method()==='GET'?{}:JSON.parse(req.postData()||'{}');
      calls.push({action,query:Object.fromEntries(u.searchParams),body});
      if(calls.summary&&action==='overview')return ok({connected:true,authorized:true,pending_scope:'all',tasks:[gt('summary-pending',-1),gt('summary-done',0,{status:'completed',completed:new Date().toISOString()})]});
      if(action==='linked')return ok({tasks:[gt('org-pending',2),gt('org-undated',null),gt('org-done',0,{status:'completed',completed:new Date().toISOString()})]});
      if(action==='links')return ok({links:[],meeting_links:[]});
      if(action==='unlinked')return ok({tasks:[gt('free-1',3)]});
      if(action==='create')return ok({ok:true,task:gt('new-1',1),links:body.links.map(t=>({...t,google_task_id:'new-1',status:'confirmed'})),meeting_links:[]});
      if(action==='link')return ok({ok:true});
      return ok({connected:true,authorized:true,needs_reconnect:false,pending_scope:'all',tasks:[]});
    }
    if(p==='/functions/v1/google-calendar')return ok({connected:false,enabled:false,calendars:[],events:[]});
    if(p.startsWith('/rest/v1/')||p.startsWith('/functions/v1/'))return ok([]);
    return ok({});
  });
}

async function openTeam(page,calls){
  await mock(page,calls);
  await openSignedIn(page, `${TEST_ORIGIN}/app/`, user.email);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:10000});
  await clickView(page,'team');
  await expect(page.locator('#soOrganizationList .so-card')).toHaveCount(orgs.length+(calls.extraOrganizations||0),{timeout:10000});
}
const sequence=(locator,item)=>locator.evaluate((box,item)=>[...box.querySelectorAll(':scope>.so-org-group,:scope>.gt-org-group')].flatMap((g,i)=>[...(i?['|']:[]),...[...g.querySelectorAll(item)].map(el=>el.firstChild?.textContent?.trim())]),item);

test('담당조직 상세에서 연결된 할 일을 보고, 이 조직으로 할 일을 추가하고, 기존 할 일을 연결한다',async({page})=>{
  const calls=[];
  await openTeam(page,calls);
  expect(await sequence(page.locator('#soOrganizationList'),'h4')).toEqual(ORDERED);
  await page.locator(`[data-so-org="${RAIL}"]`).click();
  await expect(page.locator('#wdModal')).toBeVisible();
  const body=page.locator('#wdTaskBody');
  await expect(body.locator('[data-google-task]')).toHaveCount(3);
  await expect(page.locator('#wdTasks h3')).toHaveText('할 일 2');
  expect(calls.filter(c=>c.action==='linked').map(c=>c.query.organization_id)).toEqual([RAIL]);
  // Completed in the last 3 days shows dimmed in the same list; undated pending is shown (decision 3).
  await expect(body.locator('[data-google-task="org-done"]')).toHaveClass(/completed/);
  // HOME-업무일지홈 C: 기한 없는 할 일은 기한 글자를 쓰지 않는다(옛 '기한 미정' 없음). 기한 있는 줄은 공용 진회색 글자.
  await expect(body.locator('[data-google-task="org-undated"]')).toBeVisible();
  await expect(body.locator('[data-google-task="org-undated"]')).not.toContainText('기한 미정');
  await expect(body.locator('[data-google-task="org-undated"] [data-gt-linked-due]')).toHaveCount(0);

  await page.locator('#wdTaskAdd').click();
  const editor=page.locator('#gtTaskModal');
  await expect(editor).toBeVisible();
  // The editor opens above the organization detail.
  expect(await editor.locator('#gtEditTitle').evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))})).toBe(true);
  await expect(page.locator('#gtEditTitle')).toBeFocused();
  // S52-01: 조직 줄에 이 조직 꼬리표, 고르기 창은 같은 순서의 묶음.
  await expect.poll(()=>chosenKeys(page,'#gtEditLinkBody')).toEqual([`o:${RAIL}`]);
  await openPicker(page,'#gtEditLinkBody','org');
  expect(await page.locator(`${SHEET} .aop-list`).evaluate(box=>[...box.querySelectorAll(':scope>.aop-group')].flatMap((g,i)=>[...(i?['|']:[]),...[...g.querySelectorAll('.home-choice-name')].map(el=>el.textContent.trim())]))).toEqual(ORDERED);
  await page.keyboard.press('Escape');await expect(page.locator(SHEET)).toBeHidden();
  await page.locator('#gtEditTitle').fill('조직에서 만든 할 일');
  await page.locator('#gtSaveBtn').click();
  await expect(editor).toBeHidden();
  expect(calls.find(c=>c.action==='create')?.body).toEqual(expect.objectContaining({title:'조직에서 만든 할 일',links:[{organization_id:RAIL}]}));
  // Saving refreshes the open organization list.
  await expect.poll(()=>calls.filter(c=>c.action==='linked').length).toBe(2);
  await expect(page.locator('#wdTaskAdd')).toBeFocused();

  await page.locator('#wdTaskLink').click();
  const picker=page.locator('#gtPickModal');
  await expect(picker).toBeVisible();
  await picker.locator('[data-gt-pick="free-1"]').click();
  await expect(picker.locator('[data-gt-pick="free-1"]')).toHaveText('연결됨');
  expect(calls.find(c=>c.action==='link')?.body).toEqual(expect.objectContaining({task_id:'free-1',links:[{organization_id:RAIL}]}));
  await picker.locator('[data-gt-pick-close]').click();
  await expect(picker).toBeHidden();

  // Closed: the box is emptied, so a later change elsewhere does not ask Google for this organization again.
  // ORG-PC좌우: at this PC width the detail is the right pane (no ×); leaving the 담당조직 screen closes it.
  await clickView(page,'home');
  await expect(page.locator('#wdModal')).toBeHidden();
  await expect(page.locator('#wdTaskBody')).toBeEmpty();
});

test('담당조직 목록·상세·수정창은 412px와 1280px에서 가로로 넘치지 않는다',async({page})=>{
  const calls=[];
  for(const width of [412,1280]){
    await page.setViewportSize({width,height:900});
    if(!calls.length)await openTeam(page,calls);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth),`list at ${width}px`).toBeLessThanOrEqual(1);
    await page.locator(`[data-so-org="${RAIL}"]`).click();
    await expect(page.locator('#wdTaskBody [data-google-task]')).toHaveCount(3);
    const fits=await page.locator('#wdTasks').evaluate(sec=>{const s=sec.getBoundingClientRect();return [...sec.querySelectorAll('button')].every(b=>{const r=b.getBoundingClientRect();return r.width===0||(r.left>=s.left-(b.matches('.ds-task-check')?6:1)&&r.right<=s.right+1)/* LOOK-다섯가지 ①: 동그라미의 누르는 범위(44px)는 칸 여백으로 6px 나간다 */})});
    expect(fits,`task section buttons at ${width}px`).toBe(true);
    await page.locator('#wdTaskAdd').click();
    await expect(page.locator('#gtTaskModal')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth),`editor at ${width}px`).toBeLessThanOrEqual(1);
    await page.locator('#gtTaskModal [data-gt-close]').click();
    // ORG-PC좌우: on a PC the detail is the right pane and has no ×.
    if(width<761)await page.locator('[data-wd-close="wdModal"]').click();
  }
});

for(const extra of [0,100])test(`담당조직 ${14+extra}개도 Google·기록 요청은 일괄이며 실제 모듈로 숫자를 채운다`,async({page})=>{
  const calls=[];calls.summary=true;calls.extraOrganizations=extra;
  await openTeam(page,calls);
  const rail=page.locator(`[data-so-org="${RAIL}"]`);
  // UI-디자인기준 3/3(2026-10-16 사용자 결정): the list shows no task count; the dot keeps the latest record (KST 1.9).
  await expect(rail.locator('.so-task-count')).toHaveCount(0);
  await expect(rail.locator('[data-so-dot]')).toHaveAttribute('data-so-at',/./);
  expect(await rail.locator('[data-so-dot]').evaluate(t=>{const d=new Date(Date.parse(t.dataset.soAt)+9*3600000).toISOString();return Number(d.slice(5,7))+'.'+Number(d.slice(8,10))})).toBe('1.9');
  await page.waitForFunction(()=>!!window.KPTUJournal&&!!document.querySelector('#homeView [data-journal-day]'));
  // The list itself asks Google for no organization; on a PC (ORG-PC좌우) only the detail opened on the right (the first
  // organization in the list, 전국철도노동조합) asks for its own tasks.
  await expect.poll(()=>calls.filter(c=>c.action==='linked').map(c=>c.query.organization_id)).toEqual([RAIL]);
  // One home overview and one team overview; number of organizations does not change either bound.
  expect(calls.filter(c=>c.action==='overview').length).toBeLessThanOrEqual(2);
  // ORG-PC좌우: the detail opened on the right reads its own records (one organization, with text); the list reads stay batched.
  const isDetailRead=c=>c.query.organization_id===`in.(${RAIL})`&&/raw_text,kind,title/.test(c.query.select||'');
  expect(calls.filter(c=>c.action==='record-links'&&c.query.note_id==='not.is.null'&&isDetailRead(c)).length).toBeLessThanOrEqual(1);
  // ORGNOW ④: 조직 상세 맨 위 '지금' 문단이 그 조직(RAIL)의 연결 기록을 한 번 따로 읽는다(재료 지문용, 한 조직·created_at 순).
  const isNowRead=c=>c.query.organization_id===`eq.${RAIL}`&&/created_at,note:app_notes!inner\(id,workspace_id,kind,occurred_at,updated_at/.test(c.query.select||'');
  const noteReads=calls.filter(c=>c.action==='record-links'&&c.query.note_id==='not.is.null'&&!isDetailRead(c)&&!isNowRead(c));
  const taskReads=calls.filter(c=>c.action==='record-links'&&c.query.note_id!=='not.is.null');
  expect(taskReads.length).toBeLessThanOrEqual(3);
  const ids=[...orgs.map(o=>o.id),...Array.from({length:extra},(_,i)=>'extra-'+i)];
  const batchCount=Math.ceil(ids.length/100);
  const homeProjection='id,workspace_id,summary,origin,note_id,organization_id,project_id,status,note:app_notes!inner(id,workspace_id,occurred_at,raw_text)';
  const dateProjection='id,workspace_id,note_id,organization_id,project_id,status,note:app_notes!inner(id,workspace_id,occurred_at)';
  const homeReads=noteReads.filter(r=>r.query.select===homeProjection);
  const dateReads=noteReads.filter(r=>r.query.select===dateProjection);
  expect(noteReads).toHaveLength(batchCount);
  expect(homeReads).toHaveLength(0);
  expect(dateReads).toHaveLength(batchCount);
  const assertBatches=reads=>{
    const batches=reads.map(r=>r.query.organization_id.slice(4,-1).split(','));
    expect(batches.map(b=>b.length)).toEqual(Array.from({length:batchCount},(_,i)=>Math.min(100,ids.length-i*100)));
    expect(batches.flat()).toEqual(ids);
    for(const read of reads)expect(read.query.offset).toBe('0');
  };
  assertBatches(dateReads);
  for(const read of noteReads){
    // 날짜·열쇠만 읽는 가벼운 줄은 한 번에 1000줄씩 읽는다(basket-link-records.js LIGHT_PAGE — 요청 수 줄이기). 글이 든 줄은 100줄 그대로.
    expect(read.query).toEqual(expect.objectContaining({workspace_id:'eq.qa-ws',status:'eq.confirmed',note_id:'not.is.null',limit:read.query.select===dateProjection?'1000':'100'}));
    expect(read.query.organization_id).toMatch(/^in\./);
    expect(read.query['note.workspace_id']).toBe('eq.qa-ws');
  }
  for(const read of dateReads){expect(read.noteWindow).toEqual([]);expect(read.query.select).not.toMatch(/raw_text|summary/);}
  const reads=calls.filter(c=>c.action==='updates'&&c.query.select==='organization_id,occurred_at');
  expect(reads).toHaveLength(batchCount);assertBatches(reads);
  for(const read of reads)expect(read.query.limit).toBe('1000'); // 날짜만 읽는 가벼운 줄은 서버가 한 번에 주는 만큼(1000줄)씩 — 요청 수 줄이기(12/28)
});

// UI-화면점검 ② + ⑤: 담당조직 상세 "할 일" 머리 줄은 프로젝트 상세와 같은 짜임이다 — [기존 할 일 연결]은 글자 버튼(32px), [할 일 추가]는 작은 + 버튼(누르는 범위 44px),
// 줄마다 [연결 해제]는 ⋯ 안(TASK-바로처리통일, 모든 폭; ⋯는 44px 투명 칸). 기능은 그대로(버튼 이름·동작). PC 목록 머리("N곳")는 카드 안 머리라 왼쪽 카드 윗선이 오른쪽 상세 칸 윗선과 맞는다.
for(const width of [412,1280])test(`담당조직 상세 할 일 머리 줄: 글자 버튼 + 작은 + 버튼, [연결 해제]는 줄 ⋯ 안 ${width}`,async({page})=>{
  const calls=[];
  await page.setViewportSize({width,height:900});
  await openTeam(page,calls);
  await page.locator(`[data-so-org="${RAIL}"]`).click();
  await expect(page.locator('#wdTaskBody [data-google-task]')).toHaveCount(3);
  const m=await page.evaluate(()=>{
    const compact=(()=>{const e=document.createElement('i');e.style.cssText='display:block;height:var(--ds-compact-height)';document.body.append(e);const h=e.getBoundingClientRect().height;e.remove();return h})();
    const box=e=>e.getBoundingClientRect(),css=e=>getComputedStyle(e),link=document.querySelector('#wdTaskLink'),add=document.querySelector('#wdTaskAdd'),sec=document.querySelector('#wdTasks'),title=sec.querySelector('h3');
    const hit=e=>{const a=getComputedStyle(e,'::after');return a.content!=='none'?parseFloat(a.height):box(e).height};
    // TASK-바로처리통일: every row's [연결 해제] is inside its ⋯ (44px) on every width.
    const unlinks=[...document.querySelectorAll('#wdTaskBody [data-gt-linked-more]')].filter(b=>b.getClientRects().length);
    return {compact,link:{h:box(link).height,bg:css(link).backgroundColor,border:css(link).borderTopWidth,size:css(link).fontSize,weight:css(link).fontWeight,text:link.textContent.trim()},
      add:{w:box(add).width,h:box(add).height,text:add.textContent.trim(),name:add.getAttribute('aria-label'),bg:css(add).backgroundColor,border:css(add).borderTopWidth,radius:css(add).borderRadius},
      centers:[box(link),box(add),box(title)].map(b=>Math.round(b.top+b.height/2)),inSection:[link,add].every(b=>box(b).left>=box(sec).left-1&&box(b).right<=box(sec).right+1),
      unlinks:unlinks.map(b=>({h:hit(b),w:parseFloat(getComputedStyle(b,'::after').width),hit:hit(b),size:css(b).fontSize,weight:css(b).fontWeight})),doc:document.documentElement.scrollWidth-innerWidth};
  });
  expect(m.link.text).toBe('기존 할 일 연결');expect(m.link.h).toBe(m.compact);expect(m.link.bg).toBe('rgba(0, 0, 0, 0)');expect(m.link.border).toBe('0px');
  expect(m.add.text).toBe('+');expect(m.add.name).toBe('할 일 추가');expect(m.add.w).toBe(44);expect(m.add.h).toBe(44);expect(m.add.bg).toBe('rgba(0, 0, 0, 0)');expect(m.add.border).toBe('0px');
  expect(Math.max(...m.centers)-Math.min(...m.centers),'제목·글자 버튼·+ 버튼이 한 줄 가운데').toBeLessThanOrEqual(2);
  expect(m.inSection).toBe(true);
  expect(m.unlinks).toHaveLength(3);
  for(const u of m.unlinks){expect(u.h).toBe(44);expect(u.w).toBe(44)}
  expect(m.doc).toBeLessThanOrEqual(1);
  // 기능 그대로: 이름으로 찾은 버튼이 같은 창을 연다.
  await page.getByRole('button',{name:'할 일 추가'}).first().click();await expect(page.locator('#gtTaskModal')).toBeVisible();
  await page.locator('#gtTaskModal [data-gt-close]').click();await expect(page.locator('#gtTaskModal')).toBeHidden();
  await page.getByRole('button',{name:'기존 할 일 연결'}).click();await expect(page.locator('#gtPickModal')).toBeVisible();
});

test('담당조직 PC 목록 머리("N곳")는 카드 안 머리: 왼쪽 카드 윗선 = 오른쪽 상세 칸 윗선 1280',async({page})=>{
  const calls=[];
  await page.setViewportSize({width:1280,height:900});
  await openTeam(page,calls);
  await expect(page.locator('#wdDetailPane.has-org')).toBeVisible();
  const m=await page.evaluate(()=>{
    const box=e=>e.getBoundingClientRect(),cards=[...document.querySelectorAll('#soOrganizationList .so-group-card')],pane=document.querySelector('#wdDetailPane');
    const heads=cards.map(c=>({inside:c.contains(c.querySelector('.so-group-heading')),headFirst:c.firstElementChild.classList.contains('so-group-heading'),border:getComputedStyle(c.querySelector('.so-group-heading')).borderBottomWidth,
      headInCard:box(c.querySelector('.so-group-heading')).top>=box(c).top&&box(c.querySelector('.so-group-heading')).bottom<=box(c).bottom,count:c.querySelector('.so-group-count')?.textContent}));
    return {heads,cardTop:Math.round(box(cards[0]).top),paneTop:Math.round(box(pane).top),listTop:Math.round(box(document.querySelector('#soOrganizationList')).top)};
  });
  expect(m.heads.length).toBeGreaterThan(0);
  for(const h of m.heads){expect(h.inside).toBe(true);expect(h.headFirst).toBe(true);expect(h.headInCard).toBe(true);expect(h.border).not.toBe('0px');expect(h.count).toMatch(/곳$/)}
  expect(m.cardTop).toBe(m.paneTop);
});
