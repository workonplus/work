import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
// QUICK-한줄(2026-12-21 사용자 결정 '빠른 입력창은 1칸. 입력해도 한칸. 저장해도 한칸', '저장 중은 별도 팝업 알림', '[추가] 없애'):
// [할 일] 빠른 입력 카드는 늘 입력칸 한 줄 높이다. 칸 아래 줄이 없고, 엔터나 칸 안 오른쪽 끝 [추가](2026-12-27 사용자 지적 '추가 버튼은 없고 크게 버튼만')가 저장이다.
// '저장 중…'은 카드 안 글자가 아니라 공용 작은 알림(#toast). 실패하면 알림 + 쓴 글은 목록의 그 줄에 '저장 안 됨 [다시 시도]'로 남는다(TASK-넣자마자보임, 2026-12-25 사용자 지적).
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
test.use({hasTouch:true});
const quick=page=>page.locator('#tasksView .home-quick[data-home-quick]');
const go=async page=>{await page.evaluate(()=>window.KPTURouter.go('tasks'));await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('tasks');};
const card=async q=>(await q.boundingBox()).height;

for(const width of [412,1280]){
 test(`카드 높이는 입력 전·중·엔터·저장 중·저장 뒤 같고 칸 아래 줄·안 글자 없음, 알림만 뜸 ${width}`,async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width,height:900});
  await openHome(page);
  let release;const gate=new Promise(r=>{release=r});
  await page.route(SB+'/functions/v1/google-tasks?action=create',async r=>{await gate;return r.fallback();});
  await go(page);
  const q=quick(page),input=q.locator('[data-quick-input]');
  await expect(input).toBeVisible();
  await expect(q.locator('.ds-iline-meta')).toHaveCount(0);
  const h0=await card(q);
  await input.fill('한 줄 높이 확인');
  expect(await card(q),'입력 중').toBe(h0);
  await input.press('Enter');
  await expect(page.locator('#toast')).toContainText('저장 중');
  expect(await card(q),'저장 중').toBe(h0);
  await expect(input,'누르자마자 비워져 이어 쓴다').toHaveValue('');
  release();
  await expect(page.locator('#toast')).toContainText('할 일을 추가');
  await expect(input).toHaveValue('');
  expect(await card(q),'저장 뒤').toBe(h0);
  expect(errors).toEqual([]);
 });

 test(`저장 실패: 알림이 뜨고 쓴 글은 그 줄에 남음, 카드 높이 그대로 ${width}`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await openHome(page);
  await page.route(SB+'/functions/v1/google-tasks?action=create',r=>r.fulfill({status:500,json:{message:'QA error'}}));
  await go(page);
  const q=quick(page),input=q.locator('[data-quick-input]');
  const h0=await card(q);
  await input.fill('실패하는 할 일');await input.press('Enter');
  await expect(page.getByRole('alert').filter({hasText:'QA error'})).toBeVisible();
  await expect(page.locator('#gtTaskBody .gt-row',{hasText:'실패하는 할 일'}).locator('.kptu-unsaved')).toBeVisible();
  expect(await card(q)).toBe(h0);
 });

 test(`칸 안 [추가]: 늘 보이고 비면 흐림, 누르면 저장·초점 그대로·카드 높이 그대로, 긴 글이 단추 밑으로 안 감 ${width}`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await openHome(page);await go(page);
  const q=quick(page),input=q.locator('[data-quick-input]'),add=q.locator('[data-quick-save]'),big=q.locator('[data-quick-detail]');
  await expect(add).toBeVisible();await expect(add).toHaveText('추가');await expect(add).toHaveAttribute('data-empty','');
  const h0=await card(q),at=await add.boundingBox(),box=await input.boundingBox(),b=await big.boundingBox();
  expect(at.y).toBeGreaterThanOrEqual(box.y);expect(at.y+at.height).toBeLessThanOrEqual(box.y+box.height);
  expect(at.x+at.width).toBeLessThanOrEqual(box.x+box.width);expect(b.x+b.width).toBeLessThanOrEqual(at.x+.5);
  const pad=await input.evaluate(el=>parseFloat(getComputedStyle(el).paddingRight));
  expect(box.x+box.width-pad,'글은 ⤢ 앞에서 끝남').toBeLessThanOrEqual(b.x+1);
  await add.click();await expect(input,'빈 칸이면 입력칸으로').toBeFocused();
  await input.fill('단추로 넣는 할 일');
  await expect(add).not.toHaveAttribute('data-empty','');
  expect(await add.boundingBox(),'글을 써도 단추 자리 그대로').toEqual(at);
  if(width===412)await add.tap();else await add.click();
  await expect(input).toHaveValue('');await expect(input,'이어 쓴다').toBeFocused();
  await expect(page.locator('#gtTaskBody .gt-row',{hasText:'단추로 넣는 할 일'})).toHaveCount(1);
  expect(await card(q)).toBe(h0);
  if(process.env.SHOT)await page.screenshot({path:`${process.env.SHOT}/task-add-${width}.png`});
 });
}
