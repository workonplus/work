import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
// HOME-급한것(요청 #4510·#4696, 고른 안 docs/design/approved/home-urgent.md): 홈 맨 위 '급한 것' 한 줄.
// 모의 자료만(openHome, 오늘 = 2026-10-06 10:00): 기한 지난 할 일 1(3일 지남)·오늘 마감 1·진행 중인 일정 1, 원장 기한 지난 약속은 모의 2건(제목·상대·확인일).
// 요청 4890번(2026-12-21 사용자 결정): 원장 '약속 지남'은 이 줄에서 빠졌다 — 약속이 있어도 줄에 칩·항목이 없고(잊지 말기 안 '지난 약속'은 tests/app-e2e/forget-promise.spec.mjs), 홈은 약속을 읽지도 않는다.
// 일정은 아래 '오늘 일정' 카드에만 — 급한 것 줄·펼친 칸에는 '다음 …' 글자가 없다. 급한 것이 하나도 없으면 줄 자체가 없다.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const P2=[{id:'p1',title:'가상 견적 회신',counterparty:'가상회사 담당',follow_up_on:'2026-10-03'},{id:'p2',title:'시안 전달',counterparty:'',follow_up_on:'2026-10-05'}];
const ledger=(rows,gate)=>page=>page.route(SB+'/rest/v1/app_ledger_records**',async route=>{if(gate)await gate;return route.fulfill({json:rows});});
for(const width of [412,1280])test(`홈 맨 위 급한 것 한 줄 · 스크롤 없이 · 누르면 펼침 · n일 지남 ${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:width===412?900:800});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await openHome(page,{beforeLoad:()=>ledger(P2)(page)});
 const urgent=page.locator('#homeView [data-journal-urgent]'),toggle=urgent.locator('[data-journal-urgent-toggle]'),list=urgent.locator('[data-journal-urgent-list]');
 await expect(toggle).toHaveText('지남 1 · 오늘 마감 1');
 await expect(urgent.locator('[data-journal-urgent-part="promise"]')).toHaveCount(0);
 await expect(urgent).not.toContainText('약속');
 // 새 카드가 아니라 한 줄: 높이가 한 줄 기준(32px 안팎)이고, 첫 화면(스크롤 없이) 안에 있다.
 const box=await toggle.evaluate(el=>{const r=el.getBoundingClientRect();return {y:r.y,height:r.height};}); // 찾기와 재기를 한 번에: 늦은 자료로 이 줄을 다시 그리는 사이에 재면 옛 요소라 값이 없다
 expect(box.height).toBeLessThan(44);expect(box.y+box.height).toBeLessThan(width===412?900:800);
 // 폰 412에서도 한 줄이 가로로 넘치지 않는다(제목만 말줄임).
 expect(await toggle.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 await expect(list).toBeHidden();await expect(toggle).toHaveAttribute('aria-expanded','false');
 await toggle.click();
 await expect(list).toBeVisible();await expect(toggle).toHaveAttribute('aria-expanded','true');
 const over=list.locator('[data-journal-urgent-item="over"]');
 await expect(over).toContainText('지연 항목');await expect(over.locator('[data-journal-urgent-late]')).toHaveText('3일 지남');
 await expect(list.locator('[data-journal-urgent-item="due"]')).toContainText('오늘 항목');
 await expect(list.locator('[data-journal-urgent-item]')).toHaveCount(2);
 await expect(list.locator('[data-journal-urgent-item="promise"], [data-journal-urgent-item="promise-more"]')).toHaveCount(0);
 await expect(list).not.toContainText('가상 견적 회신');
 await expect(list.locator('[data-journal-urgent-item="event"]')).toHaveCount(0);
 // 일정은 아래 '오늘 일정' 카드에만: 급한 것 줄 어디에도 '다음'·일정 제목이 없다.
 await expect(urgent).not.toContainText('다음');await expect(urgent).not.toContainText('오전 일정');
 await page.screenshot({path:info.outputPath(`home-urgent-open-${width}.png`)});
 await toggle.click();await expect(list).toBeHidden();
 expect(errors).toEqual([]);
});
test('홈 급한 것: 원장 약속을 홈은 읽지 않는다(줄은 할 일만 받으면 바로 한 번에 그린다)',async({page})=>{
 await page.setViewportSize({width:412,height:900});
 const asked=[];
 await openHome(page,{beforeLoad:()=>page.route(SB+'/rest/v1/app_ledger_records**',route=>{asked.push(route.request().url());return route.fulfill({json:P2});})});
 const urgent=page.locator('#homeView [data-journal-urgent]');
 await expect(urgent.locator('[data-journal-urgent-toggle]')).toHaveText('지남 1 · 오늘 마감 1');
 await expect(urgent.locator('[data-journal-urgent-wait]')).toHaveCount(0);
 expect(asked).toEqual([]);
});
test('홈 급한 것: 다른 날을 보면 줄이 없다',async({page})=>{
 await page.setViewportSize({width:412,height:900});
 await openHome(page,{beforeLoad:()=>ledger([])(page),query:'?day=2026-10-05'});
 await expect(page.locator('#homeView [data-journal-urgent]')).toBeHidden();
});
for(const width of [412,1280])test(`홈 급한 것: 급한 것이 하나도 없으면 줄 자체가 없다(빈 안내문·다음 일정 없음) ${width}`,async({page})=>{
 await page.setViewportSize({width,height:width===412?900:800});
 // 할 일은 모두 끝난 상태(기한 지난 것·오늘 마감 없음), 원장 약속도 없음.
 await openHome(page,{beforeLoad:async()=>{await ledger([])(page);await page.route('**/functions/v1/google-tasks**',route=>{const a=new URL(route.request().url()).searchParams.get('action');return a==='tasks'?route.fulfill({json:{tasks:[],pending_scope:'all'}}):route.fallback();});}});
 await expect(page.locator('#homeView [data-journal-schedule], #homeView .journal-card').first()).toBeVisible();
 const urgent=page.locator('#homeView [data-journal-urgent]');
 await expect(urgent).toBeHidden();
 await expect(page.locator('#homeView [data-journal-urgent-toggle]')).toHaveCount(0);
 await expect(page.locator('#homeView')).not.toContainText('급한 것 없음');
});
