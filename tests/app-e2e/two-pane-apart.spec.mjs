import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {clickView,clickSheetItem,navClick} from './helpers/shell-navigation.mjs';
import {pickReportKind} from './helpers/report-filter.mjs';
import {baseState,mockApp,signIn} from './helpers/filter-chip-fixture.mjs';
import {testOrigin} from './helpers/test-origin.mjs';
import {installBusinessNowServer} from './helpers/business-now-server.mjs';
import {openEmphasisFixture} from './helpers/calendar-task-emphasis.mjs';
import {fingerScroll} from './helpers/finger-scroll.mjs';

// SPL1 두칸따로(요청 #4264, 사용자 12/12 결정: 두 칸은 따로 스크롤, 같은 종류는 전수 조사 후 고침):
// 두 칸 보기(폴드 펼침 884·PC 1280)의 모든 '목록 | 상세' 화면에서 두 칸은 각자 자기 높이 안에서만 스크롤한다.
// 한쪽 칸을 끝까지 밀어도 다른 칸(칸 안 스크롤·화면 위 자리)과 바깥 문서(scrollY)는 그대로다.
// 원인(사실): 공용 follow-pane.js가 오른쪽(또는 왼쪽 나무) 한 칸만 붙여 따로 스크롤하고, 옆 칸은 문서 스크롤로 움직였다 →
// 옆 칸을 밀면 문서가 내려가며 붙은 칸도 붙는 자리에 닿을 때까지(사업 관리 폴드 884: 약 120px)·틀 끝에서 같이 움직였다.
// 고침: follow-pane.js가 붙인 상세 칸 왼쪽에 나란히 선 목록 칸도 같은 틀의 붙은 칸으로 만든다(화면마다 따로 고치지 않음).
// 노트·파일처럼 왼쪽 나무를 붙인 화면의 오른쪽 본문은 바꾸지 않는다(NSP1 two-pane-own-scroll.spec.mjs가 나무 쪽을 지킨다).
// 칸 내용 길이는 시험만 쓰는 긴 여백(::after)으로 늘린다(pc-scroll-one.spec.mjs와 같은 방법). 서버는 흉내, 이름·글은 모두 합성 값.
test.use({hasTouch:true,timezoneId:'Asia/Seoul'});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const settle=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));

// ── 화면별 여는 법(합성 자료) ──
async function openBiz(page){
  await page.clock.setFixedTime(new Date('2026-11-10T01:00:00Z'));
  const s=baseState();
  const row=(id,i)=>({id,workspace_id:s.workspace.id,title:'합성 회의 '+(i%4),series_name:'합성 회의 '+(i%4),round_no:i+1,meeting_at:new Date(Date.UTC(2026,10,9,1)+i*3*3600e3).toISOString(),transcript_text:'합성 결과 '+i,activity_kind:'meeting',business_area_id:'child-a1',next_plan:'',created_by:s.user.id,created_at:'2026-11-09T00:00:00Z',updated_at:'2026-11-09T00:00:00Z',notes:'',decisions:''});
  s.meetings=Array.from({length:30},(_,i)=>row('m-'+i,i));
  await mockApp(page,s);
  await page.route(`${SB}/rest/v1/app_weekly_exec_requests**`,r=>r.fulfill({json:[]}));
  await installBusinessNowServer(page,{});
  await signIn(page,testOrigin+'/app/?view=meetings');
  await page.waitForFunction(()=>window.KPTUViewLoader?.isLoaded('meetings'),null,{timeout:20000});
  await expect(page.locator('#meetingsView #bizWeekBox')).toBeVisible();
  await pickReportKind(page,'회의');
  if(page.viewportSize().width>=600)await expect(page.locator('#meetingList .mcol-result #meetingRoundDetailModal.mrd-docked')).toBeVisible();
  else await expect(page.locator('#meetingList')).toBeVisible();
}
async function openOrg(page){
  await openHome(page);
  const owner='home-test',stamp='2026-09-15T01:00:00Z';
  const orgs=Array.from({length:40},(_,i)=>({id:'o'+i,workspace_id:'w',name:'합성 지부 '+String(i).padStart(2,'0'),active:true,created_by:owner,updated_at:stamp}));
  await page.route(SB+'/rest/v1/app_suborganizations?**',r=>{const id=new URL(r.request().url()).searchParams.get('id');return r.fulfill({json:id?orgs.filter(o=>'eq.'+o.id===id):orgs})});
  await page.route(SB+'/rest/v1/app_suborganization_assignees?**',r=>{const q=new URL(r.request().url()).searchParams;return r.fulfill({json:q.get('user_id')?[{user_id:owner}]:orgs.map(o=>({organization_id:o.id,user_id:owner}))})});
  await page.route(SB+'/rest/v1/app_suborganization_updates?**',r=>r.fulfill({json:[]}));
  await clickView(page,'team');
  await expect(page.locator('#wdDetailPane #wdModal')).toBeVisible();
}
async function openTasks(page){
  const NOW=Date.parse('2026-10-08T03:00:00Z');
  const tasks=Array.from({length:40},(_,i)=>({id:'t'+i,title:'할 일 '+i,taskListId:'@default',taskListTitle:'내 할 일',due:`2026-10-${String(8+(i%10)).padStart(2,'0')}`,status:'needsAction',notes:''}));
  await openEmphasisFixture(page,{view:'list',now:NOW,events:[],tasks,projects:[],orgs:[],links:[]});
  await page.route('**/functions/v1/google-tasks**',r=>r.fulfill({json:{connected:true,authorized:true,needs_reconnect:false,tasks,pending_scope:'all',links:[],meeting_links:[]}}));
  await page.evaluate(()=>window.KPTURouter.go('tasks'));
  await expect(page.locator('#gtDetailPane')).toBeVisible();
  await page.locator('[data-gt-edit="t3"]').click();
  await expect(page.locator('#gtDetailPane #gtTaskModal.gt-docked')).toBeVisible();
}
async function openForget(page){
  const U=n=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
  const rows=Array.from({length:30},(_,i)=>({id:U(i+1),workspace_id:'w',kind:'basket',title:null,raw_text:'가짜 업데이트 '+i,occurred_at:'2026-10-05T01:00:00Z',created_at:'2026-10-05T01:00:00Z',updated_at:'2026-10-05T01:00:00Z',archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}}));
  await openHome(page,{beforeLoad:async()=>{
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',r=>{const req=r.request(),q=new URL(req.url()).searchParams;if(req.method()!=='GET')return r.fulfill({status:500,json:{}});if(q.get('metadata'))return r.fulfill({json:[]});const pick=row=>(!q.get('kind')||'eq.'+row.kind===q.get('kind'))&&(!q.get('id')||'eq.'+row.id===q.get('id'));return r.fulfill({json:rows.filter(pick).slice(Number(q.get('offset')||0))})});
    await page.route(SB+'/rest/v1/app_record_links?**',r=>{const q=new URL(r.request().url()).searchParams;return q.has('note_id')?r.fulfill({json:[]}):r.fallback()});
    await page.route(SB+'/rest/v1/app_documents?**',r=>r.fulfill({json:[]}));
  }});
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await expect(page.locator('#basketView [data-basket-row]').first()).toBeVisible({timeout:20000});
  await page.locator(`#basketView [data-basket-row="${U(1)}"]`).click();
  await expect(page.locator('#basketView [data-basket-detail]')).toBeVisible();
}
async function openReading(page,width){
  await openHome(page);
  const id=n=>`a7058000-0000-4000-8000-${String(n).padStart(12,'0')}`;
  const rows=Array.from({length:30},(_,i)=>({id:id(i+1),url:`https://example.com/${i}`,title:`예시 저장 글 ${i}`,site:'example.com',saved_at:'2026-11-20T01:00:00Z',read_at:null,body_state:'ok',body_at:'2026-11-22T01:00:10Z',business_area_id:null,updated_at:'2026-11-22T01:00:10Z',body:'예시 글 문단'}));
  await page.route(SB+'/**',r=>{const u=new URL(r.request().url()),t=u.pathname.replace('/rest/v1/','');
    if(t==='app_reading_items'){const rid=(u.searchParams.get('id')||'').replace(/^eq\./,'');return r.fulfill({json:rid?rows.filter(x=>x.id===rid):rows})}
    if(t==='app_news_highlights')return r.fulfill({json:[]});return r.fallback()});
  if(width<=760){await page.locator('#mobileMenuTab').click();await clickSheetItem(page,'저장한 글')}
  else await navClick(page.locator('#appView>.app-nav').getByRole('link',{name:'저장한 글',exact:true}));
  await expect(page.locator('#readingView [data-rd-detail]')).toBeVisible();
}

// 공통 시험 표: [이름, 여는 법, 왼쪽 칸, 오른쪽 칸]
const SCREENS=[
  ['조직·사업 › 사업 관리',openBiz,'#meetingList .mcol-rounds','#meetingList .mcol-result'],
  ['조직·사업 › 조직 관리',openOrg,'#soOrganizationList','#wdDetailPane'],
  ['할 일',openTasks,'#gtTaskBody .gt-cols','#gtDetailPane'],
  ['잊지 말기',openForget,'#basketView [data-basket-list]','#basketView [data-basket-detail]',[884]], // 잊지 말기 두 칸은 600~1199px(PC 1280은 상세가 목록 자리를 대신함)
  ['저장한 글',openReading,'#readingView [data-rd-list]','#readingView [data-rd-detail]'],
];

const state=(page,l,r)=>page.evaluate(([l,r])=>{const a=document.querySelector(l),b=document.querySelector(r);
  return {left:[a.scrollTop,Math.round(a.getBoundingClientRect().top)],right:[b.scrollTop,Math.round(b.getBoundingClientRect().top)],doc:Math.round(scrollY)}},[l,r]);
const own=(page,sel)=>page.locator(sel).evaluate(e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return {scroller:/(auto|scroll)/.test(s.overflowY),long:e.scrollHeight>e.clientHeight+100,bottom:Math.round(r.bottom),view:innerHeight}});

for(const width of [884,1280]){
  const height=width===884?1104:900,input=width===884?'손가락':'마우스 휠';
  const push=async(page,sel,dy)=>{
    const b=await page.locator(sel).boundingBox(),x=b.x+Math.min(b.width/2,120),y=Math.max(b.y,0)+Math.min(Math.max(b.height,0)/2,240);
    if(width===884){for(let i=0;i<Math.ceil(dy/250);i++)await fingerScroll(page,{x,y,dy:250})}
    else{await page.mouse.move(x,y);for(let i=0;i<4;i++)await page.mouse.wheel(0,dy/4)}
    await page.waitForTimeout(300);await settle(page);
  };
  for(const [name,open,left,right,widths=[884,1280]] of SCREENS){
    if(!widths.includes(width))continue;
    test(`${width} ${input}: ${name} — 두 칸이 각자 자기 높이 안에서 스크롤, 한쪽을 끝까지 밀어도 다른 칸·바깥 문서는 그대로`,async({page})=>{
      test.setTimeout(120000);
      await page.setViewportSize({width,height});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await open(page,width);
      await expect(page.locator(left)).toBeVisible();await expect(page.locator(right)).toBeVisible();
      await page.addStyleTag({content:`${left}::after,${right}::after{content:"";display:block;flex:none;height:2400px}`}); // 칸이 flex 세로 묶음이어도 줄지 않게
      // 두 칸 위쪽 내용(주간보고 상자 등)이 길면 칸이 화면 아래에서 시작한다 — 사람이 칸 밖(위쪽)을 밀어 두 칸을 화면에 올린 상태에서 본다.
      // 칸 높이·여유는 스크롤마다 다시 재므로, 붙는 자리에 닿을 때까지 몇 번 나눠 올린다(한 번에 올리면 늘어나기 전 문서 길이에 걸릴 수 있다).
      await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
      await expect.poll(async()=>{const gap=await page.evaluate(sel=>{const e=document.querySelector(sel),stuck=parseFloat(e.style.getPropertyValue('--follow-top'))||0,g=e.getBoundingClientRect().top-stuck;
        if(g>1)scrollBy({top:g,behavior:'instant'});return Math.round(g)},right);await settle(page);return gap<=1},{message:'두 칸이 붙는 자리에'}).toBe(true);await page.evaluate(()=>window.dispatchEvent(new Event('resize')));await settle(page);await settle(page);
      // 두 칸 모두 자기 스크롤 틀이고 창 아래 끝 안에 든다.
      // (화면이 늦게 온 자료로 칸을 다시 그리면 다음 틀에 다시 붙으므로 잠깐 기다려 본다.)
      for(const sel of [left,right]){
        await expect.poll(async()=>{const o=await own(page,sel);return o.scroller&&o.long},{message:`${sel}: 칸이 자기 스크롤 틀`}).toBe(true);
        await expect.poll(async()=>{const o=await own(page,sel);return o.bottom<=o.view},{message:`${sel}: 칸 아래 끝이 창 안`}).toBe(true);
      }
      await settle(page);
      const before=await state(page,left,right);
      // 왼쪽을 민다 → 왼쪽만.
      await push(page,left,600);
      let now=await state(page,left,right);
      expect(now.left[0],'왼쪽 칸이 굴러감').toBeGreaterThan(before.left[0]+100);
      expect([now.right,now.doc],'오른쪽 칸·바깥 문서는 그대로').toEqual([before.right,before.doc]);
      // 왼쪽 끝까지 내린 뒤 더 밀어도 넘어가지 않는다.
      await page.locator(left).evaluate(e=>{e.scrollTop=e.scrollHeight});await settle(page);
      await push(page,left,600);
      now=await state(page,left,right);
      expect([now.right,now.doc],'왼쪽 끝에서 더 밀어도 오른쪽·문서 그대로').toEqual([before.right,before.doc]);
      const leftAt=now.left;
      // 오른쪽을 민다 → 오른쪽만(반대도).
      await push(page,right,600);
      now=await state(page,left,right);
      expect(now.right[0],'오른쪽 칸이 굴러감').toBeGreaterThan(before.right[0]+100);
      expect([now.left,now.doc],'왼쪽 칸·바깥 문서는 그대로').toEqual([leftAt,before.doc]);
      await page.locator(right).evaluate(e=>{e.scrollTop=e.scrollHeight});await settle(page);
      await push(page,right,600);
      now=await state(page,left,right);
      expect([now.left,now.doc],'오른쪽 끝에서 더 밀어도 왼쪽·문서 그대로').toEqual([leftAt,before.doc]);
      expect(errors).toEqual([]);
    });
  }
}

test('접은 폰 412 손가락: 한 칸 보기는 지금처럼 화면 스크롤 하나(사업 관리 목록)',async({page})=>{
  test.setTimeout(120000);
  await page.setViewportSize({width:412,height:915});
  await openBiz(page);
  await expect(page.locator('#meetingList .mcol-layout')).toHaveCount(0);
  await expect(page.locator('[data-follow-mate]')).toHaveCount(0);
  await page.addStyleTag({content:'#meetingsView::after{content:"";display:block;height:2400px}'});await settle(page);
  for(let i=0;i<2;i++)await fingerScroll(page,{x:200,y:500,dy:250});
  await page.waitForTimeout(300);
  await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(100);
});
