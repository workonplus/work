// 요청 4386 C(주간 점검 12/13의 3·12·14번): 할 일 목록 여러 개 고르기 — PC는 Ctrl·Shift+누름, Ctrl+A, 빈 곳 사각형, Delete, F2, Esc.
// 손가락은 꾹 누르기로도(오른쪽 밀기 [선택]과 같은 고르기). 막대·[삭제] 길은 줄 밀기 공용 부품(row-swipe.js) 하나. 가짜 서버·가짜 할 일만.
import {test,expect} from '@playwright/test';
import {openEmphasisFixture} from './helpers/calendar-task-emphasis.mjs';

const NOW=Date.parse('2026-10-08T03:00:00Z'); // 한국 시각 10월 8일 정오
const task=(id,due=null,extra={})=>({id,title:'가상 할 일 '+id,taskListId:'@default',taskListTitle:'내 할 일',due,status:'needsAction',notes:'',...extra});
const TASKS=()=>[task('a','2026-10-08T00:00:00.000Z'),task('b','2026-10-08T00:00:00.000Z'),task('c','2026-10-09T00:00:00.000Z'),task('d','2026-10-10T00:00:00.000Z'),task('z','2026-10-07T00:00:00.000Z',{status:'completed',completed:'2026-10-08T01:00:00.000Z'})];
async function open(page,width,height=844){
  await page.setViewportSize({width,height});const tasks=TASKS(),calls=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
  await openEmphasisFixture(page,{view:'list',now:NOW,events:[],tasks,projects:[],orgs:[],links:[]});
  await page.route('**/functions/v1/google-tasks**',async route=>{
    const url=new URL(route.request().url()),action=url.searchParams.get('action'),body=route.request().postDataJSON?.()||null;calls.push({action,body});
    const ok=json=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(json)});
    if(action==='links')return ok({links:[],meeting_links:[]});
    if(action==='delete'){const at=tasks.findIndex(t=>t.id===body.task_id);if(at>=0)tasks.splice(at,1);return ok({ok:true})}
    return ok({connected:true,authorized:true,needs_reconnect:false,tasks,pending_scope:'all'});
  });
  await page.evaluate(()=>window.KPTURouter.go('tasks'));
  await expect(page.locator('[data-gt-count]')).toHaveText('할 일 4개');
  return {calls,errors};
}
const row=(page,id)=>page.locator(`#gtTaskBody .gt-row[data-google-task="${id}"]`),main=(page,id)=>row(page,id).locator('.gt-main');
const bar=page=>page.locator('#tasksView .row-swipe-pickbar'),count=page=>bar(page).locator('.row-swipe-pick-count');
const pane=page=>page.locator('#gtDetailPane #gtTaskModal:not(.hidden)');

test.describe('PC 1280', () => {
  test('Ctrl+누름으로 하나씩, Shift+누름으로 범위, Ctrl+A로 보이는 줄 전체(접힌 완료는 빼고), Esc로 풀기 — 고르는 동안 수정 칸은 안 열림', async ({page}) => {
    const {calls,errors}=await open(page,1280);
    await expect(bar(page)).toBeHidden();
    await main(page,'a').click({modifiers:['ControlOrMeta']});await expect(bar(page)).toBeVisible();await expect(count(page)).toHaveText(/1개/);await expect(pane(page)).toHaveCount(0);
    await main(page,'c').click({modifiers:['ControlOrMeta']});await expect(count(page)).toHaveText(/2개/);
    await main(page,'a').click({modifiers:['ControlOrMeta']});await expect(count(page)).toHaveText(/1개/); // 다시 Ctrl+누름 = 빼기
    await main(page,'a').click({modifiers:['Shift']});await expect(count(page)).toHaveText(/3개/); // c부터 a까지(a·b·c)
    await page.keyboard.press('Escape');await expect(bar(page)).toBeHidden();
    await main(page,'b').click({modifiers:['Shift']});await expect(count(page)).toHaveText(/1개/); // 고르기 전 Shift+누름 = 그 줄부터
    await page.keyboard.press('ControlOrMeta+a');await expect(count(page)).toHaveText(/4개/); // 접힌 '완료' 안의 z는 세지 않는다
    await page.keyboard.press('Escape');await expect(bar(page)).toBeHidden();
    // 고르지 않을 때의 누름은 그대로 수정 칸을 연다
    await main(page,'b').click();await expect(pane(page)).toBeVisible();
    expect(calls.filter(c=>c.action==='delete')).toEqual([]);expect(errors).toEqual([]);
  });

  test('Delete = 고른 것 모두 [삭제]와 같은 길(삭제 대기 [되돌리기]), 고른 것이 없으면 커서 줄', async ({page}) => {
    const {calls,errors}=await open(page,1280);
    await main(page,'a').click({modifiers:['ControlOrMeta']});await main(page,'b').click({modifiers:['ControlOrMeta']});await expect(count(page)).toHaveText(/2개/);
    await page.keyboard.press('Delete');await expect(bar(page)).toBeHidden();await expect(row(page,'a')).toHaveCount(0);await expect(row(page,'b')).toHaveCount(0);
    await expect(page.locator('#gtUndoDeletes [data-gt-undo]')).toHaveCount(2);
    await page.locator('#gtUndoDeletes [data-gt-undo="a"]').click();await expect(row(page,'a')).toHaveCount(1); // 되돌리기
    await main(page,'c').focus();await page.keyboard.press('Delete');await expect(row(page,'c')).toHaveCount(0);
    await expect.poll(()=>calls.filter(c=>c.action==='delete').map(c=>c.body.task_id).sort(),{timeout:9000}).toEqual(['b','c']);
    await expect(row(page,'a')).toHaveCount(1);await expect(row(page,'d')).toHaveCount(1);expect(errors).toEqual([]);
  });

  test('F2 = 커서 줄(또는 하나 고른 줄)의 제목 고치기, 빈 곳에서 끈 사각형에 닿은 줄이 골라짐', async ({page}) => {
    const {errors}=await open(page,1280);
    await main(page,'d').focus();await page.keyboard.press('F2');await expect(pane(page)).toBeVisible();await expect(page.locator('#gtEditTitle')).toBeFocused();await expect(page.locator('#gtEditTitle')).toHaveValue('가상 할 일 d');
    // 글 칸에서는 키가 글자 일 그대로(Ctrl+A = 글자 전체, 고르기 안 켜짐)
    await page.keyboard.press('ControlOrMeta+a');await expect(bar(page)).toBeHidden();
    // 사각형: 왼쪽 칸 밖 빈 곳에서 a·b 줄 위로
    const a=await row(page,'a').boundingBox(),b=await row(page,'b').boundingBox(),body=await page.locator('#gtTaskBody').boundingBox();
    const from={x:Math.max(2,body.x-6),y:a.y+a.height/2},to={x:a.x+a.width/2,y:b.y+b.height/2};
    await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move((from.x+to.x)/2,(from.y+to.y)/2,{steps:4});await page.mouse.move(to.x,to.y,{steps:4});await page.mouse.up();
    await expect(bar(page)).toBeVisible();await expect(count(page)).toHaveText(/2개/);
    await page.keyboard.press('Escape');await expect(bar(page)).toBeHidden();expect(errors).toEqual([]);
  });
});

test.describe('폰 390 손가락', () => {
  test.use({hasTouch:true});
  test('줄을 움직이지 않고 꾹 누르면 고르기가 켜지고 그 줄이 골라짐(수정 창·메뉴 없음), 다른 줄을 누르면 2개, 뒤로가기로 끝', async ({page}) => {
    const {errors}=await open(page,390);
    const hold=async id=>{const r=await main(page,id).boundingBox(),cdp=await page.context().newCDPSession(page),p=[{x:r.x+r.width/2,y:r.y+r.height/2,id:1}];await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:p});await page.waitForTimeout(650);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});};
    await hold('a');await expect(bar(page)).toBeVisible();await expect(count(page)).toHaveText(/1개/);await expect(page.locator('#gtTaskModal:not(.hidden)')).toHaveCount(0);await expect(page.locator('#gtTaskMenu')).toBeHidden();
    await hold('a');await expect(count(page)).toHaveText(/1개/); // 다시 꾹 눌러도 풀리지 않는다
    await main(page,'b').tap();await expect(count(page)).toHaveText(/2개/);
    await page.goBack();await expect(bar(page)).toBeHidden();await expect(row(page,'a')).toHaveCount(1);expect(errors).toEqual([]);
  });
});
