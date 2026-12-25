// TASK-기한창(2026-11-29 사용자 결정 "기한 창 C안", 승인 글 docs/design/approved/due-picker-sheet.md): 할 일 ⋯ → [기한 바꾸기] 창 하나.
// 1100px 미만(폰 412·폴드 펼침 690·884)은 아래에서 올라오는 판(공용 bottom-sheet.js, #taskDueSheet — 넓으면 480px 가운데), PC(1280)는 ⋯ 메뉴 모양 목록(#taskDueMenu).
// 줄 날짜는 가짜 '오늘'(한국 시각 2026-10-08 목요일 정오)에 맞고, 한 번 누르면 저장·닫힘·새로 읽어도 유지, [날짜 선택…]·[기한 없애기],
// 닫는 길 네 가지(바깥·뒤로가기·Esc·아래로 밀기)는 저장 없이 닫음, 판은 하단바에 가리지 않음(P3), 열 때 줄 수가 바뀌지 않음(U1).
// 쓰는 곳 전부(할 일 화면·홈·업무일지·연결 할 일·달력)가 같은 부품인지는 아래 마지막 시험과 tests/task-due-pick.test.mjs가 본다.
import {test,expect} from '@playwright/test';
import {openEmphasisFixture} from './helpers/calendar-task-emphasis.mjs';
import {dueBox,pickDueDate} from './helpers/task-due-pick.mjs';

const NOW=Date.parse('2026-10-08T03:00:00Z');
const task=(id,due=null)=>({id,title:'할 일 '+id,taskListId:'@default',taskListTitle:'내 할 일',due:due&&due+'T00:00:00.000Z',status:'needsAction',notes:'메모 '+id});
const WIDTHS=[412,690,884,1280];
// 앱 틀(하단바·⋯ 여는 길)은 761px 경계, 기한 창 모양(판/메뉴)은 1100px 경계(06:23 사용자 결정).
const phone=width=>width<761;
const sheet=width=>width<1100;
const SHEET_W=480;

async function route(page,tasks,calls){
  await page.route('**/functions/v1/google-tasks**',async r=>{
    const url=new URL(r.request().url()),action=url.searchParams.get('action'),body=r.request().postDataJSON?.()||null;
    calls.push({action,body});
    const ok=json=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(json)});
    if(action==='links')return ok({links:[],meeting_links:[]});
    if(action==='update'){const at=tasks.findIndex(t=>t.id===body.task_id);tasks[at]={...tasks[at],title:body.title,notes:body.notes,due:body.due?body.due+'T00:00:00.000Z':null};return ok({ok:true,task:tasks[at]})}
    return ok({connected:true,authorized:true,needs_reconnect:false,tasks,pending_scope:'all'});
  });
}
async function open(page,width,tasks){
  await page.setViewportSize({width,height:844});
  await openEmphasisFixture(page,{view:'list',now:NOW,events:[],tasks});
  const calls=[];await route(page,tasks,calls);
  await page.evaluate(()=>window.KPTURouter.go('tasks'));
  await expect(page.locator('[data-gt-count]')).toHaveText(`할 일 ${tasks.length}개`);
  return calls;
}
const card=(page,id)=>page.locator(`#gtTaskBody [data-google-task="${id}"]`);
async function openDue(page,width,id){
  // 기한을 옮기면 줄이 접힌 묶음(나중·기한 없음)으로 갈 수 있어 묶음을 편다.
  await page.evaluate(()=>document.querySelectorAll('#gtTaskBody details').forEach(d=>{d.open=true}));
  if(phone(width))await card(page,id).locator('[data-gt-menu]').click();
  else await card(page,id).locator('.gt-main').click({button:'right'});
  await page.locator('#gtTaskMenu').getByRole('button',{name:'기한 바꾸기',exact:true}).click();
  await expect(dueBox(page)).toBeVisible();
}
const updates=calls=>calls.filter(c=>c.action==='update');
// 판이 올라오는 움직임(bottom-sheet-rise)이 끝날 때까지 — 그 판 자신의 움직임만 기다린다.
const settled=page=>dueBox(page).evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));

for(const width of WIDTHS){
  test(`${width}: 폰은 아래 판 · PC는 ⋯ 메뉴 모양, 줄 날짜는 가짜 오늘에 맞고 한 번 누르면 저장·닫힘·새로 읽어도 유지`,async({page},info)=>{
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const tasks=[task('a','2026-10-08')],calls=await open(page,width,tasks);
    // U1: 판을 연 순간부터 줄 수가 한 가지인지 매 그림마다 적는다.
    await page.evaluate(()=>{window.__dueCounts=[];const tick=()=>{const b=document.querySelector('#taskDueMenu:not([hidden]),#taskDueSheet[open]');if(b)window.__dueCounts.push(b.querySelectorAll('[data-task-due-pick]').length);if(window.__dueCounts.length<20)requestAnimationFrame(tick)};requestAnimationFrame(tick)});
    await openDue(page,width,'a');
    const box=dueBox(page);
    await expect(box).toHaveAttribute('id',sheet(width)?'taskDueSheet':'taskDueMenu');
    await expect(box).toHaveClass(sheet(width)?/bottom-sheet/:/task-inline-menu/);
    await expect(box.locator('.bottom-sheet-handle')).toHaveCount(sheet(width)?1:0);
    await expect(box.locator('.task-due-head-name')).toHaveText('기한 · 할 일 a');
    await expect(box.locator('.task-due-head-now')).toHaveText('지금 10.8');
    const rows=box.locator('[data-task-due-pick]');
    await expect(rows.locator('.task-due-row-name')).toHaveText(['오늘','내일','모레','다음 주 월요일','날짜 선택…','기한 없애기']);
    await expect(box.locator('.task-due-row-date')).toHaveText(['10.8 목','10.9 금','10.10 토','10.12 월']);
    await expect(box.locator('[aria-current="date"]')).toHaveCount(1);
    await expect(box.locator('[data-task-due-pick="today"]')).toHaveAttribute('aria-current','date');
    // 크고 굵은 테두리 단추가 아니다: 줄은 테두리 없음, 누르는 범위 44px 안팎, 판·메뉴는 화면 안.
    // 올라오는 움직임(0.16초)이 끝난 뒤 잰다.
    await box.evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
    const look=await box.evaluate(el=>{const rs=[...el.querySelectorAll('[data-task-due-pick]')].map(b=>{const c=getComputedStyle(b),r=b.getBoundingClientRect();return {h:r.height,border:c.borderTopWidth,weight:+c.fontWeight}});const r=el.getBoundingClientRect();return {rs,box:{left:r.left,right:r.right,top:r.top,bottom:r.bottom}}});
    for(const r of look.rs){expect(r.h).toBeGreaterThanOrEqual(43);expect(r.h).toBeLessThanOrEqual(45);expect(r.border).toBe('0px');expect(r.weight).toBeLessThanOrEqual(500);}
    expect(look.box.left).toBeGreaterThanOrEqual(0);expect(look.box.right).toBeLessThanOrEqual(width);
    if(sheet(width)){
      // 판 폭: 480px까지 양옆을 채우고, 더 넓으면(폴드 펼침) 480px로 줄여 가운데.
      const w=look.box.right-look.box.left,want=Math.min(width,SHEET_W);
      expect(Math.abs(w-want)).toBeLessThanOrEqual(1);
      expect(Math.abs(look.box.left-(width-want)/2)).toBeLessThanOrEqual(1);
      // P3: 판 아래 끝은 하단바 위 끝보다 위(하단바에 가리지 않음). 하단바가 없는 폭은 화면 아래 끝.
      if(phone(width)){const tabs=await page.locator('.mobile-tabs').boundingBox();expect(look.box.bottom).toBeLessThanOrEqual(tabs.y+1);}
      else expect(look.box.bottom).toBeLessThanOrEqual(844);
    }else expect(look.box.bottom).toBeLessThanOrEqual(844);
    await page.screenshot({path:info.outputPath(`due-pick-${width}.png`)});
    expect(new Set(await page.evaluate(()=>window.__dueCounts))).toEqual(new Set([6]));
    // 한 번 누르면 저장하고 닫힌다.
    await box.locator('[data-task-due-pick="after"]').click();
    await expect(dueBox(page)).toHaveCount(0);
    await expect.poll(()=>updates(calls).length).toBe(1);
    expect(updates(calls)[0].body).toMatchObject({action:'update',task_id:'a',title:'할 일 a',notes:'메모 a',due:'2026-10-10'});
    await expect(page.locator('[data-undo-notice] [data-undo-text]')).toHaveText("'할 일 a' 기한을 10월 10일(토)로 바꿨어요.");
    // 새로 읽어도 유지(서버에 저장된 값으로 다시 그림): 다시 열면 지금 기한이 10.10, ✓는 모레 줄.
    await page.reload();
    await expect.poll(()=>page.evaluate(()=>!!window.KPTURouter?.go)).toBe(true);
    await page.evaluate(()=>window.KPTURouter.go('tasks'));
    await expect(card(page,'a')).toBeVisible();
    expect(calls.filter(c=>c.action!=='update'&&c.action!=='links').length).toBeGreaterThan(1);
    await openDue(page,width,'a');
    await expect(dueBox(page).locator('.task-due-head-now')).toHaveText('지금 10.10');
    await expect(dueBox(page).locator('[data-task-due-pick="after"]')).toHaveAttribute('aria-current','date');
    await page.keyboard.press('Escape');await expect(dueBox(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test(`${width}: [날짜 선택…]은 기기 달력으로 저장, [기한 없애기]는 기한 없음(그 뒤 '없음'·없애기 줄 없음)`,async({page})=>{
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const tasks=[task('a','2026-10-08')],calls=await open(page,width,tasks);
    await openDue(page,width,'a');
    await pickDueDate(page,'2026-10-21',{from:'2026-10-08'});
    await expect.poll(()=>updates(calls).length).toBe(1);
    expect(updates(calls)[0].body).toMatchObject({task_id:'a',due:'2026-10-21'});
    await expect(page.locator('[data-undo-notice] [data-undo-text]')).toHaveText("'할 일 a' 기한을 10월 21일(수)로 바꿨어요.");
    await openDue(page,width,'a');
    await dueBox(page).locator('[data-task-due-pick="clear"]').click();
    await expect(dueBox(page)).toHaveCount(0);
    await expect.poll(()=>updates(calls).length).toBe(2);
    expect(updates(calls)[1].body).toMatchObject({task_id:'a',due:null});
    await expect(page.locator('[data-undo-notice] [data-undo-text]')).toHaveText("'할 일 a' 기한을 없앴어요.");
    await openDue(page,width,'a');
    await expect(dueBox(page).locator('.task-due-head-now')).toHaveText('없음');
    await expect(dueBox(page).locator('[aria-current="date"]')).toHaveCount(0);
    await expect(dueBox(page).locator('[data-task-due-pick] .task-due-row-name')).toHaveText(['오늘','내일','모레','다음 주 월요일','날짜 선택…']);
    await page.keyboard.press('Escape');await expect(dueBox(page)).toHaveCount(0);
    expect(updates(calls).length).toBe(2);
    expect(errors).toEqual([]);
  });

  test(`${width}: 닫는 길(바깥·뒤로가기·Esc${sheet(width)?'·아래로 밀기':''})은 저장 없이 닫고, 하나 남은 겹만 닫는다`,async({page})=>{
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const tasks=[task('a','2026-10-08')],calls=await open(page,width,tasks);
    const url=page.url();
    // 바깥 누르기(폰은 어두운 바탕 맨 위, PC는 화면 오른쪽 위 빈 곳).
    await openDue(page,width,'a');
    await page.mouse.click(width-6,6);
    await expect(dueBox(page)).toHaveCount(0);
    // 뒤로가기: 판만 닫히고 화면은 그대로(할 일 화면).
    await openDue(page,width,'a');
    await page.evaluate(()=>history.back());
    await expect(dueBox(page)).toHaveCount(0);
    await expect(page.locator('[data-gt-count]')).toBeVisible();expect(page.url()).toBe(url);
    // Esc
    await openDue(page,width,'a');
    await page.keyboard.press('Escape');
    await expect(dueBox(page)).toHaveCount(0);
    if(sheet(width)){
      // 아래로 밀기: 조금 밀면 제자리, 판 높이의 반쯤 밀면 닫힘. 민 손가락 아래 줄은 눌리지 않는다.
      // 판이 다 올라온 뒤에 잰다(올라오는 0.16초 동안 재면 손잡이·줄 자리가 아래로 잡힘).
      await openDue(page,width,'a');await settled(page);
      const handle=await dueBox(page).locator('.bottom-sheet-handle').boundingBox(),x=handle.x+handle.width/2,y=handle.y+handle.height/2;
      await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x,y+20,{steps:4});await page.mouse.up();
      await expect(dueBox(page)).toBeVisible();
      await expect(dueBox(page)).not.toHaveAttribute('style',/translateY\([1-9]/);
      const row=await dueBox(page).locator('[data-task-due-pick="tomorrow"]').boundingBox();
      await page.mouse.move(row.x+20,row.y+row.height/2);await page.mouse.down();await page.mouse.move(row.x+20,row.y+row.height/2+120,{steps:8});await page.mouse.up();
      await expect(dueBox(page)).toHaveCount(0);
    }
    await expect(page.locator('#gtTaskMenu')).toBeHidden();
    expect(updates(calls).length).toBe(0);
    expect(errors).toEqual([]);
  });
}

// STAB-흔들림 #3654: 판은 '어디서든' 아래로 밀면 닫힌다 — 줄 위뿐 아니라 판 안 여백(줄 옆·손잡이 둘레)에서 밀어도.
// 전에는 판 자신이 받은 누름을 모두 바깥(어두운 바탕)으로 보고 버려, 판이 자리를 잡는 사이 잰 줄 자리가 여백에 떨어지면 판이 그대로 남았다.
// 판이 다 올라온 뒤(움직임 끝) 재고 민다. 바탕 누르기는 그대로 닫기만(밀기 아님).
for(const width of [412,884])test(`${width}: 판 안 여백에서 아래로 밀어도 닫힌다(저장 없음)`,async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const calls=await open(page,width,[task('a','2026-10-08')]);
  await openDue(page,width,'a');
  await settled(page);
  const p=await dueBox(page).boundingBox();
  for(const [x,y] of [[p.x+3,p.y+p.height/2],[p.x+p.width/2+30,p.y+2]]){ // 왼쪽 여백(줄 옆) · 손잡이 옆 윗여백(둘 다 판 자신)
    if((await page.locator('#taskDueSheet').count())===0)await openDue(page,width,'a');
    await settled(page);
    expect(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id,[x,y])).toBe('taskDueSheet');
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x,y+90,{steps:6});await page.mouse.up();
    await expect(dueBox(page)).toHaveCount(0);
  }
  expect(updates(calls).length).toBe(0);
  expect(errors).toEqual([]);
});

test('쓰는 곳 전부 같은 부품: 홈·업무일지·달력·연결 할 일의 ⋯ [기한 바꾸기]도 task-due-pick.js를 거친다',async({page})=>{
  await page.setViewportSize({width:412,height:844});
  await openEmphasisFixture(page,{view:'list',now:NOW,events:[],tasks:[task('a','2026-10-08')]});
  const same=await page.evaluate(async()=>{
    // 창은 누를 때 받는다: 처음 여는 것도 같은 부품이 열고, 닫기도 그 부품을 거친다.
    const [inline,pick]=await Promise.all([import('./task-inline.js'),import('./task-due-pick.js')]);
    const at=document.querySelector('#appView button'),until=async want=>{for(let i=0;i<60&&pick.taskDueOpen()!==want;i++)await new Promise(r=>setTimeout(r,50));return pick.taskDueOpen()===want};
    inline.openTaskDue(at,{name:'가상 할 일',value:''});if(!await until(true))return false;
    inline.closeTaskDue({focus:false});return until(false);
  });
  expect(same).toBe(true);
});
