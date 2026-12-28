import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {openSheetRow,sheetRow} from './helpers/today-sheet.mjs';
// HOME-기한지남펼침(2026-11-29 사용자 요청) → HOME-오늘한장 TODAY-1(2026-12-12 사용자 결정 2·4): 기한 지난 할 일 전부는 '오늘 한 장'의 '못 한 것' 접힌 줄(누르면 그 자리 펼침),
// 할 일 칸에는 없다(중복 없음). 머리 '오늘 할 일' 숫자는 그날 할 일만,
// 할 일 ⋯ 메뉴(task-inline 공용)는 기한이 오늘보다 앞인 할 일에만 맨 위 [오늘로]. 모의 자료만 쓴다(openHome, 오늘 = 2026-10-06). 이름은 합성 값.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
async function taskCalls(page,c){
 const calls={update:[]};
 await page.route(SB+'/functions/v1/google-tasks?**',route=>{
  const req=route.request(),a=new URL(req.url()).searchParams.get('action'),body=req.method()==='POST'?req.postDataJSON():null;
  if(a==='update'){calls.update.push(body);const t=c.tasks.find(x=>x.id===body.task_id);Object.assign(t,{title:body.title,notes:body.notes,due:body.due});return route.fulfill({json:{ok:true,task:{...t,due:body.due+'T00:00:00.000Z'}}});}
  return route.fallback();
 });
 return calls;
}
for(const width of [412,1280])test(`홈 못 한 것 줄(오늘 한 장) · ⋯ [오늘로] · 머리 숫자 ${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:1000});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const c=await openHome(page);const calls=await taskCalls(page,c);
 const card=page.locator('#homeView [data-journal-group="todo"]'),menu=page.locator('#journalTaskMenu');
 const lateBox=sheetRow(page,'missed'),late=lateBox.locator('li[data-journal-task="overdue"]'),today=card.locator('li[data-journal-task="today"]');
 // 접힌 한 줄 '못 한 것 1 · 지연 항목 ›'(열 때 늘 접힘), 할 일 칸에는 없다.
 await expect(lateBox.locator('[data-sheet-count]')).toHaveText('1');await expect(lateBox.locator('[data-sheet-first]')).toHaveText('지연 항목');
 await expect(lateBox).not.toHaveAttribute('open','');await expect(late).toBeHidden();
 await expect(card.locator('li[data-journal-task="overdue"]')).toHaveCount(0);
 await openSheetRow(page,'missed');
 await expect(late).toBeVisible();
 // 머리 숫자는 그날 할 일만(오늘 항목 1개).
 await expect(card.locator('[data-journal-todo-count]')).toHaveText('1');
 await page.screenshot({path:info.outputPath(`home-overdue-${width}.png`)});
 // 오늘 기한 할 일 ⋯에는 [오늘로] 없음.
 await today.hover();await today.locator('[data-journal-task-menu]').click();
 await expect(menu.getByRole('button')).toHaveText(['내일로','기한 바꾸기','수정','파일 붙이기','삭제']);
 await page.keyboard.press('Escape');await expect(menu).toBeHidden();
 // 기한 지난 할 일 ⋯: 맨 위 [오늘로] → 그 아래 [내일로].
 await late.hover();await late.locator('[data-journal-task-menu]').click();
 await expect(menu.getByRole('button')).toHaveText(['오늘로','내일로','기한 바꾸기','수정','파일 붙이기','삭제']);
 await page.screenshot({path:info.outputPath(`home-overdue-menu-${width}.png`)});
 await menu.getByRole('button',{name:'오늘로'}).click();
 await expect.poll(()=>calls.update.length).toBe(1);
 expect(calls.update[0]).toEqual({action:'update',task_id:'overdue',task_list_id:'default',title:'지연 항목',notes:'',due:'2026-10-06'});
 await expect(page.locator('#toast')).toHaveText("'지연 항목' 기한을 오늘로 옮겼어요.");
 // '오늘 할 일'로 올라가고 '못 한 것'은 이번 접속 동안 그 자리 '없음'(줄 수가 바뀌지 않음).
 const moved=card.locator(':scope > ul.journal-items li[data-journal-task="overdue"]');
 await expect(moved).toBeVisible();await expect(late).toHaveCount(0);await expect(lateBox.locator('[data-sheet-count]')).toHaveText('없음');
 await expect(card.locator('[data-journal-todo-count]')).toHaveText('2');
 // 새로고침(다음 열기) 뒤에는 처음부터 '못 한 것' 줄이 없다. 기한은 그대로(구글 할 일 서버 저장 — 모의 서버가 바뀐 기한을 돌려준다).
 await page.reload();
 await expect(moved).toBeVisible();await expect(lateBox).toHaveCount(0);
 await expect(card.locator('[data-journal-todo-count]')).toHaveText('2');
 // 이제 오늘 기한이므로 ⋯에 [오늘로] 없음.
 await moved.hover();await moved.locator('[data-journal-task-menu]').click();
 await expect(menu.getByRole('button')).toHaveText(['내일로','기한 바꾸기','수정','파일 붙이기','삭제']);
 expect(errors).toEqual([]);
});
