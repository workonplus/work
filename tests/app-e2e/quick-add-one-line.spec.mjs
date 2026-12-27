import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
// QUICK-한줄(2026-12-21 사용자 결정 '빠른 입력창은 1칸. 입력해도 한칸. 저장해도 한칸', '저장 중은 별도 팝업 알림', '[추가] 없애'):
// [할 일] 빠른 입력 카드는 늘 입력칸 한 줄 높이다. [추가] 단추·칸 아래 줄이 없고, 엔터가 저장이다.
// '저장 중…'은 카드 안 글자가 아니라 공용 작은 알림(#toast). 실패하면 알림 + 쓴 글은 목록의 그 줄에 '저장 안 됨 [다시 시도]'로 남는다(TASK-넣자마자보임, 2026-12-25 사용자 지적).
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
test.use({hasTouch:true});
const quick=page=>page.locator('#tasksView .home-quick[data-home-quick]');
const go=async page=>{await page.evaluate(()=>window.KPTURouter.go('tasks'));await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('tasks');};
const card=async q=>(await q.boundingBox()).height;

for(const width of [412,1280]){
 test(`카드 높이는 입력 전·중·엔터·저장 중·저장 뒤 같고 [추가]·안 글자 없음, 알림만 뜸 ${width}`,async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width,height:900});
  await openHome(page);
  let release;const gate=new Promise(r=>{release=r});
  await page.route(SB+'/functions/v1/google-tasks?action=create',async r=>{await gate;return r.fallback();});
  await go(page);
  const q=quick(page),input=q.locator('[data-quick-input]');
  await expect(input).toBeVisible();
  await expect(q.locator('[data-quick-save]')).toHaveCount(0);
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
}
