import {test,expect} from '@playwright/test';
import {openHome,createdTaskReply} from './helpers/home-entry.mjs';
// TASK-넣자마자보임(2026-12-25 사용자 지적): 할 일을 넣으면 구글 목록을 다시 읽기 전에 할 일 화면·홈·달력에 바로 보인다.
//   서버를 일부러 느리게·실패하게·옛 답을 늦게 주게 해서 '다시 읽기'가 도와주지 못하는 때를 본다. 시계는 2026-10-06 10:00 KST(openHome).
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const TODAY='2026-10-06';
test.use({hasTouch:true});
const SIZES=[[1280,900],[412,915],[344,882]];
const go=async(page,view)=>{await page.evaluate(v=>window.KPTURouter.go(v),view);await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe(view);};
const input=page=>page.locator('#tasksView [data-quick-input]');
const rows=(page,title)=>page.locator('#gtTaskBody .gt-row').filter({hasText:title});
const homeRows=(page,title)=>page.locator('[data-journal-tasks] [data-journal-task]').filter({hasText:title});
const add=async(page,title)=>{await input(page).fill(title);await input(page).press('Enter');};
const isRead=a=>a==='overview'||a==='tasks';

// 가짜 구글 할 일 서버. create·read를 문(gate)으로 세우고, 실패·옛 답·늦게 나타남을 고른다.
async function open(page,[width,height],{view='tasks'}={}){
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewportSize({width,height});
 const home=await openHome(page);
 const s={tasks:home.tasks,creates:[],calls:[],reads:0,createGate:null,readGate:null,createReply:null,readFail:false,hide:new Set(),serial:0,connected:true};
 const gate=()=>{let open;const wait=new Promise(r=>{open=r});return {wait,open};};
 await page.route(SB+'/functions/v1/google-tasks**',async r=>{
  const req=r.request(),a=new URL(req.url()).searchParams.get('action'),body=req.method()==='POST'?req.postDataJSON():null;
  s.calls.push({action:a,body});
  if(a==='create'){
   s.creates.push(body);if(s.createGate)await s.createGate.wait;
   const how=s.createReply?.(s.creates.length);
   const d=createdTaskReply(body,{id:'made-'+(++s.serial)});d.task.updated='2026-10-06T01:00:00Z';
   if(!how||how.inserted)s.tasks.push(d.task);
   return how?r.fulfill({status:how.status,json:{message:how.message}}):r.fulfill({json:d});
  }
  if(isRead(a)){
   s.reads++;const snap=structuredClone(s.tasks.filter(t=>!s.hide.has(t.id)));
   const held=s.readGate;if(held)await held.wait;
   if(s.readFail)return r.fulfill({status:500,json:{message:'QA read'}}).catch(()=>{});
   if(!s.connected)return r.fulfill({json:{connected:false,authorized:false,tasks:[]}}).catch(()=>{});
   return r.fulfill({json:a==='tasks'?{tasks:snap,pending_scope:'all',completed_days:8}:{connected:true,authorized:true,pending_scope:'all',tasks:snap}}).catch(()=>{});
  }
  if(a==='update'){const t=s.tasks.find(t=>t.id===body.task_id);if(!t)return r.fulfill({status:404,json:{message:'no task '+body.task_id}});Object.assign(t,{title:body.title,notes:body.notes,due:body.due});return r.fulfill({json:{ok:true,task:t}});}
  if(a==='toggle'){const t=s.tasks.find(t=>t.id===body.task_id);if(!t)return r.fulfill({status:404,json:{message:'no task '+body.task_id}});t.status=body.completed?'completed':'needsAction';t.completed=body.completed?'2026-10-06T01:00:00Z':null;return r.fulfill({json:{ok:true,task:t}});}
  if(a==='delete'){const at=s.tasks.findIndex(t=>t.id===body.task_id);if(at<0)return r.fulfill({status:404,json:{message:'no task '+body.task_id}});s.tasks.splice(at,1);return r.fulfill({json:{ok:true}});}
  return r.fallback();
 });
 if(view!=='home'){
  await go(page,view);
  if(view==='tasks'){await expect(rows(page,'오늘 항목')).toBeVisible();await expect(page.locator('#gtTaskSection [data-gt-fresh]')).toBeHidden();}
 }else await expect(homeRows(page,'오늘 항목')).toBeVisible();
 return {...home,s,errors,gate};
}
// [+ 추가]·⤢가 여는 할 일 등록 창으로 넣는다.
async function addInWindow(page,title,due){
 await page.evaluate(()=>window.KPTUQuickWrite.open('task'));
 await expect(page.locator('#eventModal')).toBeVisible();
 await page.locator('#eventTitle').fill(title);
 await page.locator('#eventStartDate').evaluate((el,d)=>{el.value=d;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))},due);
 await page.locator('#eventModal').getByRole('button',{name:'저장',exact:true}).click();
 await expect(page.locator('#eventModal')).toBeHidden();
}

for(const size of SIZES){
 const w=size[0];
 test(`연달아 셋: 저장을 기다리지 않고 바로 보이고, 저장 뒤에도 한 줄씩 ${w}`,async({page})=>{
  const {s,errors,gate}=await open(page,size);
  s.createGate=gate();s.readGate=gate();
  for(const t of ['첫째 가짜 일','둘째 가짜 일','셋째 가짜 일']){
   await add(page,t);
   await expect(rows(page,t)).toBeInViewport({timeout:1000});
   await expect(input(page)).toHaveValue('');await expect(input(page)).toBeFocused();await expect(input(page)).toBeEnabled();
  }
  // 줄은 보내기 전에 보이므로 첫 요청이 닿기를 기다린다. 답을 붙잡아 둔 동안 둘째·셋째는 나가지 않는다.
  await expect.poll(()=>s.creates.length,{message:'저장은 차례로 하나씩'}).toBe(1);
  await expect(page.locator('#gtTaskBody [data-gt-today]')).toContainText('셋째 가짜 일');
  s.createGate.open();
  await expect.poll(()=>s.creates.map(c=>c.title)).toEqual(['첫째 가짜 일','둘째 가짜 일','셋째 가짜 일']);
  expect(s.creates.every(c=>c.due===TODAY)).toBe(true);
  await expect(page.locator('#gtTaskBody [data-google-task^="made-"]')).toHaveCount(3);
  await expect(page.locator('#gtTaskBody [data-google-task^="new:"]')).toHaveCount(0);
  await expect(page.locator('#toast')).toContainText('할 일을 추가했습니다');
  // 새로 읽은 뒤에도 한 줄씩, 차례 그대로(줄이 자리를 옮기지 않는다).
  const order=()=>page.locator('#gtTaskBody [data-gt-today] .gt-row').evaluateAll(els=>els.map(e=>e.dataset.googleTask));
  const before=await order();s.readGate.open();s.readGate=null;
  const n=s.reads;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect.poll(()=>s.reads).toBeGreaterThan(n);
  await expect(page.locator('#gtTaskSection [data-gt-fresh]')).toBeHidden();
  expect([...await order()].sort()).toEqual([...before].sort());
  for(const t of ['첫째 가짜 일','둘째 가짜 일','셋째 가짜 일'])await expect(rows(page,t)).toHaveCount(1);
  expect(errors).toEqual([]);
 });

 test(`넣기 전에 떠난 옛 답이 늦게 와도 새 줄을 지우지 않음 ${w}`,async({page})=>{
  const {s,errors,gate}=await open(page,size);
  const old=s.readGate=gate(),n=s.reads;
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect.poll(()=>s.reads).toBe(n+1);
  s.readGate=null;
  await add(page,'옛 답이 못 지우는 일');
  await expect(page.locator('#gtTaskBody [data-google-task^="made-"]')).toBeVisible();
  const answered=page.waitForResponse(r=>/google-tasks\?action=(overview|tasks)/.test(r.url()));
  old.open();await answered;
  await expect(page.locator('#gtTaskSection [data-gt-fresh]')).toBeHidden();
  await expect(rows(page,'옛 답이 못 지우는 일')).toHaveCount(1);
  // 다른 곳에서 지운 것은(한 번 읽힌 뒤 다음 읽기에서 빠짐) 남기지 않는다.
  // 앞 읽기가 끝나기 전의 돌아오기는 그 읽기에 합쳐진다(앱이 맞다). 끝난 뒤의 돌아오기가 새로 읽을 때까지 돌아온다.
  const again=async()=>{const m=s.reads;await expect.poll(async()=>{await page.evaluate(()=>window.dispatchEvent(new Event('focus')));return s.reads}).toBeGreaterThan(m);await expect(page.locator('#gtTaskSection [data-gt-fresh]')).toBeHidden();};
  await again();await expect(rows(page,'옛 답이 못 지우는 일')).toHaveCount(1);
  s.tasks.splice(s.tasks.findIndex(t=>t.title==='옛 답이 못 지우는 일'),1);
  await again();await expect(rows(page,'옛 답이 못 지우는 일')).toHaveCount(0);
  expect(errors).toEqual([]);
 });

 test(`저장 실패: 줄에 '저장 안 됨 [다시 시도]', 글은 줄에 남고 다시 보내면 하나 ${w}`,async({page})=>{
  const {s,errors}=await open(page,size);
  s.createReply=n=>n===1?{status:503,message:'가짜 서버 오류'}:null;
  await add(page,'실패했다 다시 넣는 일');
  const row=rows(page,'실패했다 다시 넣는 일');
  await expect(row.locator('.kptu-unsaved')).toContainText('저장 안 됨');
  await expect(row).toHaveCount(1);
  // 다음 일은 막히지 않는다.
  await add(page,'그다음 일');await expect(rows(page,'그다음 일')).toHaveAttribute('data-google-task',/^made-/);
  // 새로 읽어도 실패한 줄은 남는다.
  const n=s.reads;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect.poll(()=>s.reads).toBeGreaterThan(n);
  await expect(row.locator('.kptu-unsaved')).toBeVisible();
  const r=s.reads;await row.getByRole('button',{name:'다시 시도'}).click();
  await expect(row).toHaveAttribute('data-google-task',/^made-/);await expect(row.locator('.kptu-unsaved')).toHaveCount(0);
  expect(s.reads,'들어갔는지 모르는 실패는 구글 목록부터 새로 읽는다').toBeGreaterThan(r);
  expect(s.tasks.filter(t=>t.title==='실패했다 다시 넣는 일')).toHaveLength(1);
  expect(errors).toEqual([]);
 });

 test(`할 일 등록 창으로 넣어도(오늘·내일·기한 없음) 다시 읽기 없이 할 일 화면에 바로 ${w}`,async({page})=>{
  const {s,errors}=await open(page,size);s.readFail=true;
  for(const [title,due,group] of [['창 오늘 일',TODAY,'today'],['창 내일 일','2026-10-07','tomorrow'],['창 기한 없는 일','','undated']]){
   await addInWindow(page,title,due);
   await expect(page.locator(`#gtTaskBody [data-gt-${group}] .gt-row`).filter({hasText:title})).toBeVisible({timeout:1500});
  }
  expect(errors).toEqual([]);
 });

 test(`홈·달력에도 바로: 홈 줄과 숫자, 달력 그 날 ${w}`,async({page})=>{
  const {s,errors}=await open(page,size,{view:'home'});s.readFail=true;
  const count=page.locator('[data-journal-todo-count]'),before=Number(await count.textContent());
  await addInWindow(page,'홈에서 넣은 일',TODAY);
  await expect(homeRows(page,'홈에서 넣은 일')).toBeVisible({timeout:1500});await expect(count).toHaveText(String(before+1));
  await go(page,'tasks');await add(page,'할 일 화면에서 넣은 일');await expect(rows(page,'할 일 화면에서 넣은 일')).toBeVisible();
  await go(page,'home');
  await expect(homeRows(page,'할 일 화면에서 넣은 일')).toBeVisible({timeout:1500});await expect(count).toHaveText(String(before+2));
  await go(page,'calendar');
  const onDay=d=>page.evaluate(d=>window.KPTUCalendarView.dayItems(d+'T12:00:00+09:00').filter(x=>x.source==='task').map(x=>x.title),d);
  await expect.poll(()=>onDay(TODAY)).toEqual(expect.arrayContaining(['홈에서 넣은 일','할 일 화면에서 넣은 일']));
  await addInWindow(page,'달력에서 넣은 일','2026-10-07');
  await expect.poll(()=>onDay('2026-10-07'),{timeout:1500}).toContain('달력에서 넣은 일');
  expect(errors).toEqual([]);
 });

 test(`저장 중인 줄을 바로 끝냄·삭제·기한 바꾸기·열기 ${w}`,async({page})=>{
  const {s,errors,gate}=await open(page,size);s.createGate=gate();
  for(const t of ['바로 끝낼 일','바로 지울 일','바로 미룰 일','바로 열 일'])await add(page,t);
  const more=async(t,name)=>{await rows(page,t).locator('[data-gt-menu]').click();await page.locator('#gtTaskMenu').getByRole('button',{name,exact:true}).click();};
  await rows(page,'바로 끝낼 일').locator('[data-gt-toggle]').click();
  await more('바로 지울 일','삭제');await expect(rows(page,'바로 지울 일')).toHaveCount(0);
  await more('바로 미룰 일','기한 바꾸기');await page.locator('[data-task-due-pick="tomorrow"]').click();
  await rows(page,'바로 열 일').locator('[data-gt-edit]').click();
  await expect(page.locator('#gtTaskModal')).toBeHidden();
  s.createGate.open();
  await expect(page.locator('#gtTaskModal')).toBeVisible();await expect(page.locator('#gtEditTitle')).toHaveValue('바로 열 일');
  await expect.poll(()=>s.tasks.find(t=>t.title==='바로 끝낼 일')?.status).toBe('completed');
  await expect.poll(()=>s.tasks.find(t=>t.title==='바로 미룰 일')?.due).toBe('2026-10-07');
  await expect.poll(()=>s.tasks.some(t=>t.title==='바로 지울 일'),{timeout:9000}).toBe(false);
  expect(s.calls.some(c=>String(c.body?.task_id||'').startsWith('new:')),'임시 번호는 서버로 가지 않는다').toBe(false);
  expect(errors).toEqual([]);
 });
}

test('고치기 전에 떠난 옛 답이 늦게 와도 방금 고친 기한을 되돌리지 않는다',async({page})=>{
 const {s,gate}=await open(page,SIZES[1]);
 await add(page,'고친 값 지킬 일');await expect(rows(page,'고친 값 지킬 일')).toHaveAttribute('data-google-task',/^made-/);
 const old=s.readGate=gate(),n=s.reads;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect.poll(()=>s.reads).toBe(n+1);s.readGate=null;
 await rows(page,'고친 값 지킬 일').locator('[data-gt-menu]').click();await page.locator('#gtTaskMenu').getByRole('button',{name:'기한 바꾸기',exact:true}).click();await page.locator('[data-task-due-pick="tomorrow"]').click();
 const moved=page.locator('#gtTaskBody [data-gt-tomorrow] .gt-row').filter({hasText:'고친 값 지킬 일'});await expect(moved).toBeVisible();
 old.open();await expect.poll(()=>s.reads).toBeGreaterThan(n+1);await expect(page.locator('#gtTaskSection [data-gt-fresh]')).toBeHidden();
 await expect(moved).toBeVisible();await expect(rows(page,'고친 값 지킬 일')).toHaveCount(1);
});
test('답만 끊긴 저장: 다시 시도하면 새로 만들지 않고 들어간 것을 찾아 쓴다',async({page})=>{
 const {s}=await open(page,SIZES[1]);
 s.tasks.push({id:'same-old',title:'답이 끊긴 일',notes:'',due:TODAY,status:'needsAction',taskListId:'@default'}); // 같은 제목의 옛 할 일
 const n=s.reads;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect.poll(()=>s.reads).toBeGreaterThan(n);await expect(rows(page,'답이 끊긴 일')).toHaveCount(1);
 s.createReply=()=>({status:504,message:'답 끊김',inserted:true});
 await add(page,'답이 끊긴 일');
 const failed=page.locator('#gtTaskBody .gt-row:has(.kptu-unsaved)');await expect(failed).toHaveCount(1);
 await failed.getByRole('button',{name:'다시 시도'}).click();
 await expect(rows(page,'답이 끊긴 일').and(page.locator('[data-google-task^="made-"]'))).toHaveCount(1);await expect(failed).toHaveCount(0);await expect(rows(page,'답이 끊긴 일')).toHaveCount(2);
 expect(s.creates).toHaveLength(1);expect(s.tasks.filter(t=>t.title==='답이 끊긴 일')).toHaveLength(2);
});
test('저장 안 된 줄은 ⋯ [삭제]로 뺄 수 있고 서버로 아무것도 보내지 않는다',async({page})=>{
 const {s}=await open(page,SIZES[1]);s.createReply=()=>({status:400,message:'가짜 거절'});
 await add(page,'빼 버릴 일');const row=rows(page,'빼 버릴 일');await expect(row.locator('.kptu-unsaved')).toBeVisible();
 await row.locator('[data-gt-menu]').click();
 await expect(page.locator('#gtTaskMenu button')).toHaveText(['다시 시도','삭제']);
 await page.locator('#gtTaskMenu').getByRole('button',{name:'삭제',exact:true}).click();
 await expect(row).toHaveCount(0);await expect(page.locator('#gtUndoDeletes .gt-undo-item')).toHaveCount(0,{timeout:8000});
 await expect(row).toHaveCount(0);expect(s.calls.some(c=>c.action==='delete')).toBe(false);
});
test('한글 조합 중 엔터는 넣지 않고, 조합이 끝난 엔터 한 번에 하나',async({page})=>{
 const {s}=await open(page,SIZES[1]);
 await input(page).fill('조합 중인 글');
 await input(page).evaluate(el=>{el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,keyCode:229,bubbles:true,cancelable:true}))});
 await expect(input(page)).toHaveValue('조합 중인 글');await expect(rows(page,'조합 중인 글')).toHaveCount(0);
 await input(page).evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'글'})));
 await input(page).press('Enter');
 await expect(rows(page,'조합 중인 글')).toHaveCount(1);await expect(rows(page,'조합 중인 글')).toHaveAttribute('data-google-task',/^made-/);
 expect(s.creates).toHaveLength(1);
});
test('할 일 창: 저장하는 사이 캘린더 목록이 늦게 와도 저장되면 창이 닫힌다',async({page})=>{
 const {s,gate,errors}=await open(page,SIZES[0],{view:'home'});
 const late=gate(),asked=[];
 await page.route(/functions\/v1\/google-calendar[^/]*action=status/,async r=>{asked.push(1);await late.wait;return r.fulfill({json:{connected:true,authorized:true,selected:['qa-cal'],calendars:[{id:'qa-cal',summary:'가짜 캘린더',accessRole:'owner',primary:true,backgroundColor:'#7986cb'}]}})});
 await page.evaluate(()=>{delete window.__KPTU_GOOGLE_STATE__});
 s.createGate=gate();
 await page.evaluate(()=>window.KPTUQuickWrite.open('task'));
 await page.locator('#eventTitle').fill('목록보다 먼저 저장');
 await page.locator('#eventModal').getByRole('button',{name:'저장',exact:true}).click();
 await expect.poll(()=>s.creates.length).toBe(1);await expect.poll(()=>asked.length).toBeGreaterThan(0);
 late.open();await expect(page.locator('#eventGoogleCalendar')).toHaveValue('qa-cal');
 s.createGate.open();
 await expect(page.locator('#eventModal')).toBeHidden();
 expect(errors).toEqual([]);
});
test('찾기로 거르는 중에 넣어도 방금 넣은 줄은 보인다',async({page})=>{
 await open(page,SIZES[0]);
 await page.locator('#gtTaskBody').evaluate(()=>{const i=document.querySelector('.app-topline input');i.focus();i.value='오늘';i.dispatchEvent(new Event('input',{bubbles:true}))});
 await expect(rows(page,'지연 항목')).toHaveCount(0);
 await add(page,'찾는 말과 다른 일');await expect(rows(page,'찾는 말과 다른 일')).toBeVisible();
});
test('첫 목록을 아직 못 읽었을 때 넣어도 바로 보이고, 읽은 뒤 이어진다',async({page})=>{
 const {s,gate}=await open(page,SIZES[1],{view:'home'});
 await page.evaluate(()=>window.KPTURuntime.ownerCache.clear('다른 사람')); // 이 기기의 할 일 저장본 없음(앱의 지우기 길)
 s.readGate=gate();await page.reload();await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});
 await go(page,'tasks');await add(page,'일찍 넣은 일');
 await expect(rows(page,'일찍 넣은 일')).toBeVisible({timeout:1500});
 s.readGate.open();s.readGate=null;
 await expect(rows(page,'오늘 항목')).toBeVisible();await expect(rows(page,'일찍 넣은 일')).toHaveCount(1);
});
test('웹 밖(폰 위젯 빠른 쓰기)에서 넣고 앱으로 돌아오면 새로 읽어 보인다',async({page})=>{
 const {s}=await open(page,SIZES[1]);
 s.tasks.push({id:'from-widget',title:'위젯에서 넣은 일',notes:'',due:null,status:'needsAction',taskListId:'@default'});
 await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await expect(page.locator('#gtTaskBody [data-gt-undated] .gt-row').filter({hasText:'위젯에서 넣은 일'})).toBeVisible();
});
test('구글 연결이 없어 줄을 보일 목록이 없으면 쓴 글을 입력칸으로 돌려준다',async({page})=>{
 const {s}=await open(page,SIZES[1]);s.connected=false;
 const n=s.reads;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect.poll(()=>s.reads).toBeGreaterThan(n);
 await expect(page.locator('#gtTaskBody [data-gt-connect]')).toBeVisible();
 s.createReply=()=>({status:400,message:'구글 할 일이 연결되지 않았습니다'});
 await add(page,'돌려받을 글');
 await expect(input(page)).toHaveValue('돌려받을 글');await expect(page.locator('#toast')).toContainText('저장하지 못했어요');
});
