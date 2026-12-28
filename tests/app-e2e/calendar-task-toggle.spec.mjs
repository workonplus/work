import { test, expect } from '@playwright/test';

// Existing month-view regressions choose month explicitly.
test.beforeEach(async({page})=>{await installViewPrefsServer(page,{calendar_view:'month'})});
import { openSignedIn } from './helpers/session-login.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { answerAsk } from './helpers/small-notice.mjs';
import { chosenKeys, toggleKeys, removeKey } from './helpers/area-org-picker.mjs';

const ORIGIN=process.env.APP_E2E_ORIGIN||'http://127.0.0.1:8123';
const NOW='2026-10-15T03:00:00.000Z';
const gate=()=>{let release;const wait=new Promise(r=>{release=r});return {wait,release}};
test.use({timezoneId:'Asia/Seoul'});

// Exercise the real editor, renderer, history and toggle path; only remote APIs are synthetic.
async function fixture(page,{width=390,onToggle,holdRead}={}){
  await page.setViewportSize({width,height:844});
  await page.clock.setFixedTime(new Date(NOW));
  const make=(id,date)=>({id,title:'QA task',notes:'QA note',due:date+'T00:00:00.000Z',status:'needsAction',completed:null,taskListId:'@default',taskListTitle:'QA',source:'google-task'});
  const tasks=[make('cell','2026-10-20'),make('overflow','2026-10-21'),...Array.from({length:18},(_,i)=>make('dense-'+i,'2026-10-21'))];
  const calls=[],external=[];
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname;
    if(url.origin===ORIGIN)return route.continue();
    if(url.hostname!=='xmlkxfjeagycwttklxjw.supabase.co'){external.push(url.origin);return route.abort()}
    const ok=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
    const user={id:'qa-user',email:'qa@example.org',user_metadata:{display_name:'QA'}};
    if(p==='/auth/v1/token')return ok({access_token:'qa',refresh_token:'qa',expires_in:3600,expires_at:4102444800,user});
    if(p==='/auth/v1/user')return ok(user);
    if(p==='/rest/v1/app_workspace_members')return ok([{workspace_id:'qa-ws',user_id:'qa-user',role:'owner'}]);
    if(p==='/rest/v1/app_workspaces')return ok([{id:'qa-ws',name:'QA Workspace'}]);
    if(p==='/rest/v1/app_profiles')return ok([{user_id:'qa-user',display_name:'QA'}]);
    if(p==='/rest/v1/app_spaces')return ok([{id:'qa-project',workspace_id:'qa-ws',name:'QA project',status:'active',metadata:{project_system:'v2'},owner_id:'qa-user',visibility:'private'}]);
    if(p==='/functions/v1/google-calendar')return ok({connected:false,enabled:false,calendars:[],events:[]});
    if(p==='/functions/v1/google-tasks'){
      const action=url.searchParams.get('action'),body=req.postDataJSON();calls.push({action,body});
      if(action==='links')return ok({links:[{project_id:'qa-project'}],meeting_links:[]});
      if(action==='toggle'){
        if(onToggle)await onToggle();
        if(onToggle?.fail)return ok({error:'QA save failure'},500);
        const i=tasks.findIndex(t=>t.id===body.task_id);
        tasks[i]={...tasks[i],status:body.completed?'completed':'needsAction',completed:body.completed?NOW:null};
        return ok({ok:true,task:tasks[i]});
      }
      // holdRead: a read made after a toggle waits (a slow network) and then answers what the server had when it was asked.
      const answer=JSON.parse(JSON.stringify(tasks));
      if(holdRead&&calls.some(c=>c.action==='toggle')){holdRead.held=(holdRead.held||0)+1;await holdRead.wait;holdRead.done=(holdRead.done||0)+1}
      return ok({connected:true,authorized:true,needs_reconnect:false,tasks:answer,pending_scope:'all'});
    }
    return ok([]);
  });
  await openSignedIn(page, ORIGIN+'/app/?view=calendar', 'qa@example.org');
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  await expect(page.locator('.cal-cell[data-date="2026-10-20"] .cmv-task-count, #calendarGrid .cmv-cell-task[data-calendar-task="cell"]').first()).toBeVisible(); // 폰은 칸 안 할 일 줄(S48-6c)
  return {calls,external};
}
const chip=(page,id,root='#calendarDayList')=>page.locator(`${root} [data-calendar-task="${id}"]`);
const toggles=calls=>calls.filter(c=>c.action==='toggle');
async function showDay(page,id){
  const date=id==='cell'?'2026-10-20':'2026-10-21';
  if(await page.locator('#calendarDayModal').isVisible()){
    await page.locator('[data-close="calendarDayModal"]').click();
    await expect.poll(()=>page.evaluate(()=>history.state?.kptuOverlay)).toBeUndefined();
  }
  // Completed-only dates have no count. Use the existing mobile date route or desktop schedule +N equivalent data path.
  if(await page.locator('.cmv-date-list').count())await page.locator(`.cmv-date-list[data-date="${date}"]`).click();
  else if(await page.locator(`.cal-cell[data-date="${date}"] .cmv-task-count`).count())await page.locator(`.cal-cell[data-date="${date}"] .cmv-task-count`).click();
  else await page.evaluate(date=>KPTUCalendarDayOverflow.open(new Date(date+'T12:00:00'),KPTUCalendarMonthView.dayEvents(date)),date);
  await expect(page.locator('#calendarDayModal')).toBeVisible();
}
async function open(page,path){
  const id=path==='list'?'overflow':'cell';
  await showDay(page,id);
  await chip(page,id).click();
  await expect(page.locator('#calendarDayModal')).toBeHidden();
  await expect(page.locator('#gtTaskModal')).toBeVisible();
  // S52-01: 연결은 두 줄(사업영역·조직), 저장된 사업영역이 꼬리표로 보인다.
  await expect(page.locator('#gtEditLinkBody [data-aop-chip]')).toHaveCount(1);
  await expect(page.locator('#gtToggleBtn')).toBeEnabled();
  return id;
}

for(const [path,width] of [['cell',1280],['cell',390],['list',390]]){
  test(`editor toggles both ways and refreshes calendar and task view (${path}, ${width}px)`,async({page})=>{
    const {calls,external}=await fixture(page,{width});
    const id=await open(page,path),button=page.locator('#gtToggleBtn');
    await expect(button).toHaveText('완료');
    const boxes=await page.locator('.gt-modal-actions button:not(.hidden)').evaluateAll(bs=>bs.map(b=>{const r=b.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right}}));
    expect(boxes).toHaveLength(3);
    expect(Math.max(...boxes.map(b=>b.top))).toBeLessThan(Math.min(...boxes.map(b=>b.bottom)));
    expect(boxes.every(b=>b.left>=0&&b.right<=width)).toBe(true);
    await button.click();
    await expect(page.locator('#gtTaskModal')).toBeHidden();
    if(width<=760)await expect.poll(()=>page.evaluate(()=>history.state?.kptuOverlay)).toBeUndefined();
    await showDay(page,id);
    await expect(chip(page,id)).toHaveClass(/cmv-task-done/);
    await open(page,path);
    await expect(button).toHaveText('완료 취소');
    await button.click();
    await expect(page.locator('#gtTaskModal')).toBeHidden();
    await showDay(page,id);
    await expect(chip(page,id)).not.toHaveClass(/cmv-task-done/);
    expect(toggles(calls).map(c=>c.body)).toEqual([
      {action:'toggle',task_id:id,task_list_id:'@default',task_list_title:'QA',completed:true},
      {action:'toggle',task_id:id,task_list_id:'@default',task_list_title:'QA',completed:false}
    ]);
    expect(calls.some(c=>['update','create','link','unlink'].includes(c.action))).toBe(false);
    if(await page.locator('#calendarDayModal').isVisible()){await page.locator('[data-close="calendarDayModal"]').click();await expect.poll(()=>page.evaluate(()=>history.state?.kptuOverlay)).toBeUndefined()}
    await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
    await expect(page.locator(`#gtTaskBody [data-google-task="${id}"]`)).toHaveClass(/pending/);
    await page.locator(`[data-gt-edit="${id}"]`).click();
    await expect(button).toHaveText('완료');
    await button.click();
    await expect(page.locator('#gtTaskModal')).toBeHidden();
    await expect(page.locator(`#gtTaskBody [data-google-task="${id}"]`)).toHaveClass(/completed/);
    await page.evaluate(()=>window.KPTURouter.go('calendar',{source:'qa'}));
    await expect.poll(()=>page.evaluate(id=>KPTUCalendarMonthView.dayEvents(id==='cell'?'2026-10-20':'2026-10-21').find(t=>t.id===id)?.done,id)).toBe(true);
    await showDay(page,id);
    await expect(chip(page,id)).toHaveClass(/cmv-task-done/);
    expect(external).toEqual([]);
  });
}

// STAB-달력할일토글: the date list opened right after 완료 shows the confirmed state even while the calendar's fresh read is still
// on its way (CI was slow enough for the list to open first and keep the old state).
for(const width of [1280,390]){
  test(`date list shows the confirmed toggle before the fresh read returns (${width}px)`,async({page})=>{
    const hold=gate(),{calls}=await fixture(page,{width,holdRead:hold});
    await open(page,'cell');
    await page.locator('#gtToggleBtn').click();
    await expect(page.locator('#gtTaskModal')).toBeHidden();
    if(width<=760)await expect.poll(()=>page.evaluate(()=>history.state?.kptuOverlay)).toBeUndefined();
    await expect.poll(()=>hold.held||0).toBeGreaterThan(0);
    await showDay(page,'cell');
    await expect(chip(page,'cell')).toHaveClass(/cmv-task-done/);
    hold.release();
    await expect.poll(()=>hold.done||0).toBe(hold.held);
    await expect.poll(()=>page.evaluate(()=>KPTUCalendarMonthView.dayEvents('2026-10-20').find(t=>t.id==='cell')?.done)).toBe(true);
    await showDay(page,'cell');
    await expect(chip(page,'cell')).toHaveClass(/cmv-task-done/);
    expect(toggles(calls)).toHaveLength(1);
  });
}

for(const field of ['title','due','notes','links']){
  test(`unsaved ${field} blocks toggling without discarding or saving`,async({page})=>{
    const {calls}=await fixture(page);
    await open(page,'cell');
    const sel={title:'#gtEditTitle',due:'#gtEditDue',notes:'#gtEditNotes'}[field],L='#gtEditLinkBody';
    const input=sel&&page.locator(sel),value={title:'QA changed',due:'2026-10-22',notes:'QA changed note'}[field];
    if(field==='links')await removeKey(page,L,'p:qa-project');else await input.fill(value);
    await page.locator('#gtToggleBtn').click();
    await expect(page.locator('#gtEditStatus')).toContainText('먼저 저장');
    await expect(page.locator('#gtTaskModal')).toBeVisible();
    if(field==='links')expect(await chosenKeys(page,L)).toEqual([]);else await expect(input).toHaveValue(value);
    expect(await page.evaluate(()=>KPTUCalendarMonthView.dayEvents('2026-10-20').find(t=>t.id==='cell').done)).toBe(false);
    expect(calls.filter(c=>['toggle','update','create','link','unlink'].includes(c.action))).toEqual([]);
    // Restoring the original draft allows toggling again.
    if(field==='links')await toggleKeys(page,L,'area',['p:qa-project']);else await input.fill({title:'QA task',due:'2026-10-20',notes:'QA note'}[field]);
    await page.locator('#gtToggleBtn').click();
    await expect(page.locator('#gtTaskModal')).toBeHidden();
    expect(toggles(calls)).toHaveLength(1);
  });
}

test('rapid double click sends one request and locks draft/actions until settled',async({page})=>{
  const hold=gate(),{calls}=await fixture(page,{onToggle:()=>hold.wait});
  await open(page,'list');
  await page.locator('#gtToggleBtn').evaluate(b=>{b.click();b.click()});
  await expect.poll(()=>toggles(calls).length).toBe(1);
  await expect(page.locator('#gtToggleBtn')).toBeDisabled();
  await expect(page.locator('#gtSaveBtn')).toBeDisabled();
  await expect(page.locator('#gtDeleteBtn')).toBeDisabled();
  await expect(page.locator('#gtEditTitle')).toBeDisabled();
  await expect(page.locator('#gtTaskModal')).toBeVisible();
  hold.release();
  await expect(page.locator('#gtTaskModal')).toBeHidden();
  await showDay(page,'overflow');
  await expect(chip(page,'overflow')).toHaveClass(/cmv-task-done/);
  expect(toggles(calls)).toHaveLength(1);
});

for(const completed of [false,true]){
  test(`failed toggle restores state, keeps editor and allows retry (completed=${completed})`,async({page})=>{
    const response=async()=>{};response.fail=false;
    const {calls}=await fixture(page,{onToggle:response});
    if(completed){await open(page,'cell');await page.locator('#gtToggleBtn').click();await expect(page.locator('#gtTaskModal')).toBeHidden();await showDay(page,'cell');await expect(chip(page,'cell')).toHaveClass(/cmv-task-done/)}
    response.fail=true;
    await open(page,'cell');
    await page.locator('#gtToggleBtn').click();
    await expect(page.locator('#gtEditStatus')).toContainText('저장하지 못해 되돌렸습니다');
    await expect(page.locator('#gtTaskModal')).toBeVisible();
    await expect(page.locator('#gtToggleBtn')).toBeEnabled();
    await expect(page.locator('#gtToggleBtn')).toHaveText(completed?'완료 취소':'완료');
    expect(await page.evaluate(()=>KPTUCalendarMonthView.dayEvents('2026-10-20').find(t=>t.id==='cell').done)).toBe(completed);
    await expect(page.locator('#gtEditTitle')).toHaveValue('QA task');
    response.fail=false;
    await page.locator('#gtToggleBtn').click();
    await expect(page.locator('#gtTaskModal')).toBeHidden();
    await showDay(page,'cell');
    if(completed)await expect(chip(page,'cell')).not.toHaveClass(/cmv-task-done/);else await expect(chip(page,'cell')).toHaveClass(/cmv-task-done/);
    expect(toggles(calls)).toHaveLength(completed?3:2);
  });
}

test('new task editor has no toggle button',async({page})=>{
  const {calls}=await fixture(page);
  await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
  await expect(page.locator('#gtTaskBody [data-google-task="cell"]')).toBeVisible();
  await page.waitForFunction(()=>window.KPTUGoogleTasks?.openEditor);await page.evaluate(()=>window.KPTUGoogleTasks.openEditor());
  await expect(page.locator('#gtTaskHeading')).toHaveText('Google 할 일 추가');
  await expect(page.locator('#gtToggleBtn')).toBeHidden();
  await expect(page.locator('#gtDeleteBtn')).toBeHidden();
  expect(toggles(calls)).toHaveLength(0);
});

for(const completed of [false,true]){
  test(`editor tracks rollback of a toggle started in task view (completed=${completed})`,async({page})=>{
    const hold=gate(),response=async()=>{await hold.wait};response.fail=true;
    const {calls}=await fixture(page,{onToggle:response});
    if(completed){
      response.fail=false;hold.release();await open(page,'cell');await page.locator('#gtToggleBtn').click();await expect(page.locator('#gtTaskModal')).toBeHidden();
      await showDay(page,'cell');
      await expect(chip(page,'cell')).toHaveClass(/cmv-task-done/);
      response.fail=true;
    }
    const pending=gate();response.waiting=pending;
    // Keep the existing toggle method real; delay only its API response.
    await page.route('**/functions/v1/google-tasks?action=toggle',async route=>{await pending.wait;await route.fallback()});
    if(await page.locator('#calendarDayModal').isVisible()){await page.locator('[data-close="calendarDayModal"]').click();await expect.poll(()=>page.evaluate(()=>history.state?.kptuOverlay)).toBeUndefined()}
    await page.evaluate(()=>window.KPTURouter.go('tasks',{source:'qa'}));
    const row=page.locator('#gtTaskBody [data-google-task="cell"]');
    if(completed)await page.locator('#gtCompleted summary').click();
    await expect(row).toBeVisible();
    await row.locator('[data-gt-toggle]').click();
    await row.locator('[data-gt-edit]').click();
    await expect(page.locator('#gtTaskModal')).toBeVisible();
    await expect(page.locator('#gtToggleBtn')).toHaveText(completed?'완료':'완료 취소');
    await page.locator('#gtEditNotes').fill('QA unsaved note');
    hold.release();pending.release();
    await expect(page.locator('#gtTaskSection [data-gt-sync]')).toContainText('저장하지 못해 되돌렸습니다');
    await expect(page.locator('#gtToggleBtn')).toHaveText(completed?'완료 취소':'완료');
    await expect(page.locator('#gtEditNotes')).toHaveValue('QA unsaved note');
    await page.locator('#gtEditNotes').fill('QA note');response.fail=false;
    await page.locator('#gtToggleBtn').click();
    await expect(page.locator('#gtTaskModal')).toBeHidden();
    expect(toggles(calls).at(-1).body.completed).toBe(!completed);
  });
}

test('delete request locks the new toggle button',async({page})=>{
  const {calls}=await fixture(page),hold=gate();
  await page.route('**/functions/v1/google-tasks?action=delete',async route=>{await hold.wait;await route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({error:'QA delete failure'})})});
  await open(page,'cell');
  await page.locator('#gtDeleteBtn').click();await answerAsk(page,true);
  await expect(page.locator('#gtToggleBtn')).toBeDisabled();
  hold.release();
  await expect(page.locator('#gtEditStatus')).toContainText('QA delete failure');
  await expect(page.locator('#gtToggleBtn')).toBeEnabled();
  expect(toggles(calls)).toHaveLength(0);
});

// UI-할일조작통일: the date list's circle completes / un-completes with the task view's own toggle; the list stays open and the editor
// (which keeps 완료·삭제) opens only from the title.
for(const [path,width] of [['cell',412],['list',412],['cell',870]]){
  test(`date list circle toggles both ways, keeps the list open (${path}, ${width}px)`,async({page})=>{
    const {calls,external}=await fixture(page,{width});
    const id=path==='list'?'overflow':'cell';
    await showDay(page,id);
    const row=chip(page,id),mark=row.locator('.cmv-task-mark');
    const hit=await mark.evaluate(m=>{const r=m.getBoundingClientRect();return {w:r.width,h:r.height}});
    expect(hit.h).toBeGreaterThanOrEqual(44);
    expect(hit.w).toBeGreaterThanOrEqual(44);
    await mark.click();
    await expect(row).toHaveClass(/cmv-task-done/);
    await expect(page.locator('#calendarDayModal')).toBeVisible();
    await expect(page.locator('#gtTaskModal')).toBeHidden();
    await expect.poll(()=>toggles(calls).length).toBe(1);
    await mark.click();
    await expect(row).not.toHaveClass(/cmv-task-done/);
    await expect.poll(()=>toggles(calls).length).toBe(2);
    expect(toggles(calls).map(c=>c.body.completed)).toEqual([true,false]);
    expect(calls.some(c=>['update','create','link','unlink','delete'].includes(c.action))).toBe(false);
    await expect(page.locator('#calendarDayModal')).toBeVisible();
    // The title still opens the existing editor, which has 완료 and 삭제.
    await row.locator('.cmv-event-title').click();
    await expect(page.locator('#gtTaskModal')).toBeVisible();
    await expect(page.locator('#gtToggleBtn')).toBeVisible();
    await expect(page.locator('#gtDeleteBtn')).toBeVisible();
    expect(external).toEqual([]);
  });
}

test('date list circle puts the row back when the save fails',async({page})=>{
  const response=async()=>{};response.fail=true;
  const {calls}=await fixture(page,{width:412,onToggle:response});
  await showDay(page,'cell');
  const row=chip(page,'cell');
  await row.locator('.cmv-task-mark').click();
  await expect.poll(()=>toggles(calls).length).toBe(1);
  await expect(row).not.toHaveClass(/cmv-task-done/);
  await expect(page.locator('#calendarDayModal')).toBeVisible();
});
