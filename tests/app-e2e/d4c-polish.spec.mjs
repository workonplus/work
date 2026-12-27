import {test,expect} from '@playwright/test';
import {openEmphasisFixture} from './helpers/calendar-task-emphasis.mjs';
import { SHEET, chosenKeys, openPicker, offeredKeys, toggleKeys, removeKey } from './helpers/area-org-picker.mjs';
const task=(id,date,status='needsAction')=>({id,title:id,taskListId:'@default',due:date?date+'T00:00:00.000Z':null,status,...(status==='completed'?{completed:'2026-10-08T03:00:00Z'}:{})});
const orgs=['전국철도노동조합','서울교통공사노동조합','부산지하철노동조합','서해선지부','공항철도지부','김포도시철도지부'].map((name,i)=>({id:'d4c-org-'+i,name,active:true}));
for(const zone of ['Asia/Seoul','America/Los_Angeles'])for(const now of ['2026-10-08T14:59:59.999Z','2026-10-08T15:00:00.000Z']){
  test(`KST task buckets ${zone} ${now}`,async({browser})=>{
    // UI-PC할일: 묶음 목록은 폰 폭(599px, S51-13: 600px~는 목록 | 상세)에서, 같은 분류를 PC(1280px) 열에서도 본다.
    const context=await browser.newContext({timezoneId:zone,viewport:{width:599,height:800}}),page=await context.newPage();
    const today=now.includes('14:59')?'2026-10-08':'2026-10-09';
    const date=n=>new Date(Date.parse(today+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
    await openEmphasisFixture(page,{view:'list',now:Date.parse(now),events:[],tasks:[task('overdue',date(-1)),task('today',date(0)),task('tomorrow',date(1)),task('seventh',date(7)),task('eighth',date(8)),task('undated'),task('done',date(0),'completed')]});
    await page.evaluate(()=>window.KPTURouter.go('tasks'));
    await expect(page.locator('#gt-today-head')).toHaveText('오늘 1');
    await expect(page.locator('#gt-tomorrow-head')).toHaveText('내일 1'); // TASK-내일칸: 내일 기한은 따로 묶음
    await expect(page.locator('#gt-week-head')).toHaveText('일주일 안 1');
    for(const [group,ids] of [['overdue',['overdue']],['today',['today']],['tomorrow',['tomorrow']],['week',['seventh']],['later',['eighth']],['undated',['undated']]]){
      await expect(page.locator(`[data-gt-${group}] [data-google-task]`)).toHaveCount(ids.length);
      expect(await page.locator(`[data-gt-${group}] [data-google-task]`).evaluateAll(es=>es.map(e=>e.dataset.googleTask))).toEqual(ids);
    }
    expect(await page.locator('#gtTaskBody>.gt-group .gt-group-head').allTextContents()).toEqual(['기한 지남 1','오늘 1','내일 1','일주일 안 1','나중 1','기한 없음 1','완료 1']);
    await page.locator('#gtCompleted summary').click();await expect(page.locator('#gtCompleted [data-google-task="done"]')).toBeVisible();
    await page.setViewportSize({width:1280,height:800});
    await expect(page.locator('#gtTaskBody .gt-col-count')).toHaveText(['2','2']);
    // TASK-내일칸: "일주일 안" 열 맨 위 '내일 N' 소제목, 그 아래 '모레 이후 N'.
    await expect(page.locator('[data-gt-col="week"] .gt-col-body>.gt-col-sub')).toHaveText(['내일 1','모레 이후 1']);
    // 나중·기한 없음은 "일주일 안" 열 아래 접기 줄 안(접힌 동안 숨김, 펼치면 보임).
    await expect(page.locator('#gtLater summary')).toContainText('나중 2');await expect(page.locator('#gtLater [data-google-task]').first()).toBeHidden();
    await page.locator('#gtLater summary').click();
    for(const [col,group,ids] of [['now','overdue',['overdue']],['now','today',['today']],['week','tomorrow',['tomorrow']],['week','week',['seventh']],['week','later',['eighth']],['week','undated',['undated']]])
      expect(await page.locator(`[data-gt-col="${col}"] [data-gt-${group}] [data-google-task]`).evaluateAll(es=>es.map(e=>e.dataset.googleTask))).toEqual(ids);
    await expect(page.locator('#gtLater [data-google-task]:visible')).toHaveCount(2);
    await context.close();
  });
}
for(const width of [360,1280])for(const view of ['list','week'])test(`pending counts and retained done day rows ${width} ${view}`,async({page})=>{
  await page.setViewportSize({width,height:844});
  await openEmphasisFixture(page,{view,events:[],now:Date.parse('2026-10-08T03:00:00Z'),tasks:[task('late','2026-10-07'),task('late-done','2026-10-07','completed'),task('pending','2026-10-08'),task('done','2026-10-08','completed'),task('only-done','2026-10-09','completed')]});
  const week=view==='week'&&width>=761,control=week?'.cmv-task-count':'.clv-tasks';
  const day=date=>page.locator(`${week?'#calendarWeek .cwv-day':'#calendarList .clv-day'}[data-date="${date}"]`);
  const pending=day('2026-10-08').locator(control);await expect(pending).toHaveText(week?'1':'일정 없음 · 할 일 1개 ›');
  await expect(day('2026-10-09').locator(control)).toHaveCount(0);
  if(week){await expect(day('2026-10-09').locator('.cwv-items .clv-event')).toHaveCount(0);await expect(day('2026-10-09').locator('.cwv-create')).toBeVisible()}else await expect(day('2026-10-09')).toContainText('일정 없음');
  await pending.click();await expect(page.locator('#calendarDayTasks [data-calendar-task]')).toHaveCount(2);await expect(page.locator('#calendarDayTasks [data-calendar-task="done"]')).toHaveClass(/done/);
  await page.locator('[data-close="calendarDayModal"]').click();
  if(!week)await page.locator('#prevMonthBtn').click();
  const late=day('2026-10-07').locator(control);await expect(late).toHaveText(week?'1':'일정 없음 · 할 일 1개 ›');
  await expect.poll(()=>late.evaluate(el=>getComputedStyle(el).color)).toBe(await page.evaluate(()=>{const e=document.createElement('span');e.style.color='var(--kptu-danger)';document.body.append(e);const color=getComputedStyle(e).color;e.remove();return color}));
});
for(const width of [360,1280])test(`modal titles and organization group boxes ${width}`,async({page})=>{
  await page.setViewportSize({width,height:640});
  await openEmphasisFixture(page,{view:'list',orgs});
  await page.waitForFunction(()=>window.__KPTU_RELOAD_SUBORGANIZATIONS__&&window.KPTUGoogleTasks);
  await page.evaluate(()=>window.__KPTU_RELOAD_SUBORGANIZATIONS__());
  async function groups(root,group,row){
    await expect(page.locator(root+' '+group)).toHaveCount(4);
    await expect(page.locator(root+' '+group).first()).toBeVisible();
    const sizes=await page.locator(root+' '+group).evaluateAll((es,row)=>es.map(e=>({background:getComputedStyle(e).backgroundColor,border:getComputedStyle(e).borderTopWidth,children:[...e.querySelectorAll(row)].map(x=>({height:x.getBoundingClientRect().height,border:getComputedStyle(x).borderTopWidth,background:getComputedStyle(x).backgroundColor,selected:x.classList.contains('is-selected')}))})),row);
    expect(sizes.map(x=>x.children.length)).toEqual([1,2,2,1]);
    for(const g of sizes){expect(g.border).toBe('1px');expect(g.background).not.toBe('rgba(0, 0, 0, 0)');for(const r of g.children){expect(r.height).toBeGreaterThanOrEqual(44);expect(r.border).toBe('0px');if(!r.selected)expect(r.background).toBe('rgba(0, 0, 0, 0)')}}
    // ORG-PC좌우: on a PC the 담당조직 list marks the organization shown on the right (light green); only that one row.
    expect(sizes.flatMap(g=>g.children).filter(r=>r.selected).length).toBeLessThanOrEqual(1);
  }
  // S52-01 ③b: 일정 추가·Google 일정 수정의 '관련 담당조직'은 한 줄 + 공용 고르기 창(묶음 4개, 묶음 안 조직 수 그대로).
  const pickerGroups=async root=>{await expect(page.locator(root+' [data-aop-line="org"]')).toHaveCount(1);await openPicker(page,root,'org');
    expect(await page.locator(SHEET+' .aop-list > .aop-group').evaluateAll(gs=>gs.map(g=>g.querySelectorAll('.aop-org-items [data-sheet-value]').length))).toEqual([1,2,2,1]);
    await page.locator(SHEET+' [data-sheet-close]').click();await expect(page.locator(SHEET)).toBeHidden();};
  await page.locator('#newEventBtn').click();await pickerGroups('#soEventOrgChecks');await page.locator('[data-close="eventModal"]').click();
  await page.locator('[data-google-event="blue-0"]').first().click();await pickerGroups('#soGoogleEditOrgChecks');await title('ciGoogleModal');await page.locator('#ciGoogleClose').click();
  await page.evaluate(()=>window.KPTUGoogleTasks.openEditor());await expect(page.locator('#gtEditLinkBody .aop-row')).toHaveCount(2);await title('gtTaskModal');await page.locator('[data-gt-close]').click();
  await page.evaluate(()=>window.KPTUGoogleTasks.openLinkPicker({project_id:'d4c-project'}));await title('gtPickModal');await page.locator('[data-gt-pick-close]').click();
  // Entering the screen reloads and redraws the list; read the boxes after that redraw (on a PC the detail opened on the
  // right, ORG-PC좌우, adds its own reads, so the redraw can land later than before).
  await page.evaluate(()=>new Promise(resolve=>{addEventListener('kptu:suborganizations-rendered',()=>resolve(),{once:true});window.KPTURouter.go('team')}));await page.mouse.move(0,0);/* 마지막 클릭 위치가 담당조직 줄 위에 남아 hover 배경이 섞이지 않게 */await groups('#soOrganizationList','.so-group-card','.so-card');
  async function title(id){
    await expect(page.locator('#'+id)).toBeVisible();await expect(page.locator('#'+id+' .modal-head .eyebrow')).toHaveCount(0);await expect(page.locator('#'+id+' h2')).toBeVisible();
    expect(await page.locator('#'+id+' h2').evaluate(el=>el.getBoundingClientRect().top-el.closest('.modal-head').getBoundingClientRect().top)).toBeLessThanOrEqual(1);
  }
});
