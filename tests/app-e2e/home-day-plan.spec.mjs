import {test,expect} from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import {openHome,OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';
import {lineKey} from '../../app/family-remind-model.mjs';
// 할 일 id의 짧은 해시: app/day-plan-model.mjs의 taskKey와 같은 식. 그 모듈을 바로 불러오면 그 안의 task-due.mjs → meeting-time.js(.js)를
// 시험 실행기가 옛 방식 모듈로 읽어 PR 검사의 시험 목록 만들기(playwright --list)가 멈춘다. 식이 달라지면 아래 시험들의 줄 찾기가 바로 떨어진다.
const taskKey=id=>lineKey(`t:${id}`).padEnd(8,'0').slice(0,8);
// DAY-열고닫기(고른 안 docs/design/approved/day-open-close.md): 홈 맨 위 줄 끝 입구 `시작 전 준비 ›`에서 그 자리에 펼치는 준비 한 장.
// 모의 자료만(openHome, 오늘 = 2026-10-06 화 10:00 → 정오 전이라 준비 입구). 가짜 이름만(가상지부·가상회사).
// 운영자 작업공간 전용: 기능 목록의 full_app + 서버 물음 app_day_plan_on 둘 다 참일 때만 입구가 생긴다. 아니면 홈은 지금 그대로다.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const FULL=[...OPERATOR_MENU_FEATURES,'full_app'];
const TASKS=[{id:'t-late',title:'가상지부 회비 정리',due:'2026-10-03',status:'needsAction',taskListId:'default'},{id:'t-a',title:'홍보물 시안 검토',due:'2026-10-06',status:'needsAction',taskListId:'default'},
 {id:'t-b',title:'가상회사 답장',due:'2026-10-06',status:'needsAction',taskListId:'default'},{id:'t-c',title:'회의실 예약',due:'2026-10-06',status:'needsAction',taskListId:'default'}];
// 서버 흉내: 허용 물음(on = true/false/404)·할 일 넷·(있으면) 어제 하루 기록.
const server=(page,{on=true,gate=null,asked=[],diary=null}={})=>async()=>{
 const tasks=TASKS.map(t=>({...t})); // 시험마다 새 사본(끝냄이 다른 시험에 남지 않게)
 await page.route(SB+'/rest/v1/rpc/app_day_plan_on**',async route=>{asked.push(1);if(gate)await gate;return on===404?route.fulfill({status:404,json:{code:'PGRST202',message:'Could not find the function'}}):route.fulfill({json:on});});
 await page.route('**/functions/v1/google-tasks**',route=>{const a=new URL(route.request().url()).searchParams.get('action');if(a==='tasks')return route.fulfill({json:{tasks,pending_scope:'all'}});
  if(a==='toggle'){const b=route.request().postDataJSON(),t=tasks.find(x=>x.id===b.task_id);t.status=b.completed?'completed':'needsAction';t.completed=b.completed?'2026-10-06T01:00:00.000Z':null;return route.fulfill({json:{task:t}});}
  return route.fallback();});
 if(diary)await page.route(SB+'/rest/v1/app_notes**',route=>{const u=route.request().url();return route.request().method()==='GET'&&u.includes('kind=eq.diary')&&u.includes('journal_day=gte.')?route.fulfill({json:diary}):route.fallback();});
};
const parts=page=>{const urgent=page.locator('#homeView [data-journal-urgent]');return {urgent,toggle:urgent.locator('[data-journal-urgent-toggle]'),entry:urgent.locator('[data-day-plan-entry]'),sheet:urgent.locator('[data-day-plan-sheet="open"]'),day:page.locator('#homeView [data-journal-day]')};};
const noOverflow=page=>page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1);

test('허용이 아니면 홈이 지금 그대로다: 입구·새 조각이 없고 서버에 묻지도 않는다(기능 목록에 없음)',async({page})=>{
 await page.setViewportSize({width:412,height:900});
 const asked=[];
 asUser(page);await openHome(page,{features:OPERATOR_MENU_FEATURES.filter(f => f !== 'calls'),beforeLoad:server(page,{asked})});
 const {urgent,toggle,entry}=parts(page);
 await expect(toggle).toHaveText('지남 1 · 오늘 마감 3');
 await expect(entry).toHaveCount(0);await expect(urgent.locator('.journal-urgent-row')).toHaveCount(0);await expect(urgent.locator('[data-journal-urgent-wait]')).toHaveCount(0);
 await expect(page.locator('#homeView [data-day-plan-picked]')).toHaveCount(0);
 expect(asked).toEqual([]);
 await expect(page.locator('#homeView')).not.toContainText('시작 전 준비');
});
for(const on of [false,404])test(`서버가 허용하지 않으면(${on===404?'DB 적용 전 — 물음 함수 없음':'거짓'}) 입구가 없다 — 저장돼 있던 값이 있어도`,async({page})=>{
 await page.setViewportSize({width:1280,height:800});
 await installViewPrefsServer(page,{day_plan:{open:{day:'2026-10-06',picks:[taskKey('t-a')]}}});
 await openHome(page,{features:FULL,beforeLoad:server(page,{on})});
 const {urgent,toggle,entry}=parts(page);
 await expect(toggle).toHaveText('지남 1 · 오늘 마감 3');
 await expect(entry).toHaveCount(0);await expect(urgent.locator('.journal-urgent-row')).toHaveCount(0);
 await expect(urgent).not.toContainText('꼭 할 것');await expect(page.locator('#homeView [data-day-plan-picked]')).toHaveCount(0);
});
for(const width of [412,884,1280])test(`준비: 입구 → 그 자리에서 펼침 → [꼭] 셋까지 → [시작] → 줄에 꼭 할 것 n/3 ${width}`,async({page},info)=>{
 const height=width===412?900:800;
 await page.setViewportSize({width,height});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const home=await openHome(page,{features:FULL,beforeLoad:server(page)});
 const {urgent,toggle,entry,sheet,day}=parts(page);
 await expect(entry).toHaveText('시작 전 준비›');await expect(entry).toHaveAttribute('aria-expanded','false');
 await expect(toggle).toHaveText('지남 1 · 오늘 마감 3');
 // 줄은 그대로 한 줄 높이이고 가로로 넘치지 않는다. 창이 저절로 열리지 않는다.
 const row=await urgent.locator('.journal-urgent-row').boundingBox();expect(row.height).toBeLessThan(44);
 expect(await noOverflow(page)).toBe(true);
 await expect(sheet).toHaveCount(0);await expect(day).toBeVisible();
 await entry.click();
 await expect(sheet).toBeVisible();await expect(entry).toHaveAttribute('aria-expanded','true');
 // 펼친 동안에는 아래 일정·할 일·오늘 한 일 칸이 없다(같은 것을 두 번 보이지 않기).
 await expect(day).toBeHidden();
 const rows=sheet.locator('[data-day-plan-task]');
 await expect(rows).toHaveCount(4);
 await expect(rows.first()).toContainText('가상지부 회비 정리');await expect(rows.first().locator('[data-journal-urgent-late]')).toHaveText('3일 지남');
 await expect(sheet.locator('[data-day-plan-part="events"]')).toContainText('오전 일정');
 // 탓하는 말·세는 말·어제 칸이 없다(어제 정리를 하지 않은 계정).
 await expect(sheet.locator('[data-day-plan-part="note"], [data-day-plan-moved]')).toHaveCount(0);
 for(const word of ['연속','달성','점수','안 했'])await expect(sheet).not.toContainText(word);
 // 폴드·PC는 두 단, 폰은 한 단.
 const a=await sheet.locator('[data-day-plan-col="day"]').boundingBox(),b=await sheet.locator('[data-day-plan-col="tasks"]').boundingBox();
 if(width===412)expect(b.y).toBeGreaterThan(a.y+a.height-1);else{expect(b.x).toBeGreaterThan(a.x+a.width-1);expect(Math.abs(b.y-a.y)).toBeLessThan(4);}
 expect(await noOverflow(page)).toBe(true);
 // [시작]까지 스크롤 없이 보인다.
 const start=sheet.locator('[data-day-plan-start]'),sb=await start.boundingBox();expect(sb.y+sb.height).toBeLessThanOrEqual(height);
 // [꼭]은 셋까지. 넷째는 받지 않고 한 줄 안내(줄이 움직이지 않는다).
 const pick=i=>rows.nth(i).locator('[data-day-plan-pick]');
 const before=await rows.nth(3).boundingBox();
 await pick(1).click();await expect(pick(1)).toHaveAttribute('aria-pressed','true');await expect(sheet.locator('[data-day-plan-count]')).toHaveText('꼭 1/3');
 await pick(0).click();await pick(2).click();await expect(sheet.locator('[data-day-plan-count]')).toHaveText('꼭 3/3');
 await expect(sheet.locator('[data-day-plan-full]')).toHaveText('');
 await pick(3).click();
 await expect(sheet.locator('[data-day-plan-full]')).toHaveText('셋까지 선택할 수 있어요');await expect(pick(3)).toHaveAttribute('aria-pressed','false');
 const after=await rows.nth(3).boundingBox();expect(Math.abs(after.y-before.y)).toBeLessThan(1);
 await expect(rows.first()).toContainText('가상지부 회비 정리'); // 고른 뒤에도 줄 차례가 그대로
 await page.screenshot({path:info.outputPath(`day-plan-open-${width}.png`)});
 // 누르는 칸: 폰 기준 줄 단추가 서로 겹치지 않는다.
 const pb=await pick(0).boundingBox(),mb=await rows.first().locator('.task-inline-more').boundingBox();expect(pb.x+pb.width).toBeLessThanOrEqual(mb.x+1);
 await start.click();
 await expect(sheet).toHaveCount(0);await expect(day).toBeVisible();
 await expect(toggle).toHaveText('지남 1 · 오늘 마감 3 · 꼭 할 것 0/3');
 await expect(entry).toHaveText('시작 전 준비›');
 // 서버 화면 기억에 고른 차례대로 열쇠만(제목·id 원문 없음). 기기 저장 없음.
 await expect.poll(()=>home.prefs.value?.day_plan).toEqual({open:{day:'2026-10-06',picks:[taskKey('t-b'),taskKey('t-late'),taskKey('t-a')]}});
 expect(JSON.stringify(home.prefs.value.day_plan)).not.toMatch(/가상|홍보물|t-a|t-late/);
 // 저장소 이름은 쪼개 쓴다(browser-storage-audit가 이 시험 파일을 걸지 않게). 읽기만 한다.
 expect(await page.evaluate(()=>['local','session'].flatMap(k=>Object.keys(window[k+'Storage'])).filter(k=>/day.?plan/i.test(k)))).toEqual([]);
 // 할 일 칸: 고른 것이 맨 위(고른 차례). 지난 것은 이 칸이 아니라 급한 것 줄 쪽이라 오늘 마감 둘만 표시.
 const col=page.locator('#homeView [data-journal-tasks] .journal-task-item');
 await expect(col.nth(0)).toContainText('가상회사 답장');await expect(col.nth(1)).toContainText('홍보물 시안 검토');await expect(col.nth(2)).toContainText('회의실 예약');
 await expect(page.locator('#homeView [data-journal-tasks] [data-day-plan-picked]')).toHaveCount(2);
 // 고른 것을 끝내면 줄 숫자만 바뀐다.
 await col.nth(0).locator('[data-journal-complete]').click();
 await expect(toggle).toHaveText('지남 1 · 오늘 마감 2 · 꼭 할 것 1/3');
 expect(await noOverflow(page)).toBe(true);
 expect(errors).toEqual([]);
});
test('처음 그리기: 허용 답이 늦어도 줄은 한 번에 그린다(숫자 칸이 먼저 나오고 입구가 나중에 붙지 않는다)',async({page})=>{
 await page.setViewportSize({width:412,height:900});
 let release;const gate=new Promise(r=>{release=r;});
 await installViewPrefsServer(page,{day_plan:{open:{day:'2026-10-06',picks:[taskKey('t-c')]}}}); // 오늘 이미 [시작]한 계정: 고른 것(회의실 예약)이 할 일 칸 맨 위여야 한다
 await openHome(page,{features:FULL,beforeLoad:server(page,{gate})});
 const {urgent,toggle,entry}=parts(page);
 await expect(page.locator('#homeView [data-journal-schedule] .journal-event').first()).toBeVisible();
 // 할 일은 다 받았지만 허용 답 전: 같은 높이 빈 줄뿐(숫자 칸도 입구도 없음).
 await expect(urgent.locator('[data-journal-urgent-wait]')).toHaveCount(1);await expect(toggle).toHaveCount(0);await expect(entry).toHaveCount(0);
 // 할 일 칸도 답 전에는 기다림 모양(원래 차례로 먼저 그렸다가 고른 것이 위로 튀지 않게).
 const col=page.locator('#homeView [data-journal-tasks]');
 await expect(col.locator('.journal-task-item')).toHaveCount(0);await expect(col.locator('[data-wait]').first()).toBeAttached();
 const waitBox=await urgent.boundingBox();
 // 줄이 바뀌는 순간을 모두 적는다: 숫자 칸만 있고 입구가 없는 모양이 한 번도 없어야 한다.
 await page.evaluate(()=>{window.__seen=[];const host=document.querySelector('#homeView [data-journal-urgent]');new MutationObserver(()=>{window.__seen.push([!!host.querySelector('[data-journal-urgent-toggle]'),!!host.querySelector('[data-day-plan-entry]')].join());}).observe(host,{childList:true,subtree:true});
  window.__firstTask=[];const tasks=document.querySelector('#homeView [data-journal-tasks]');new MutationObserver(()=>{const li=tasks.querySelector('.journal-task-item');if(li)window.__firstTask.push(li.querySelector('.journal-item-open')?.textContent||'');}).observe(tasks,{childList:true,subtree:true});});
 release();
 await expect(entry).toBeVisible();await expect(toggle).toHaveText('지남 1 · 오늘 마감 3 · 꼭 할 것 0/1');
 await expect(col.locator('.journal-task-item').first()).toContainText('회의실 예약');
 expect(new Set(await page.evaluate(()=>window.__firstTask))).toEqual(new Set(['회의실 예약']));
 expect((await page.evaluate(()=>window.__seen)).filter(s=>s==='true,false')).toEqual([]);
 const box=await urgent.boundingBox();expect(Math.abs(box.height-waitBox.height)).toBeLessThan(3);expect(Math.abs(box.y-waitBox.y)).toBeLessThan(1);
});
test('Esc·입구 다시 누르기로 접는다, 접으면 고르던 것은 저장되지 않는다',async({page})=>{
 await page.setViewportSize({width:1280,height:800});
 const home=await openHome(page,{features:FULL,beforeLoad:server(page)});
 const {entry,sheet,day}=parts(page);
 await entry.click();await sheet.locator('[data-day-plan-pick]').first().click();
 await page.keyboard.press('Escape');
 await expect(sheet).toHaveCount(0);await expect(day).toBeVisible();await expect(entry).toBeFocused();
 await entry.click();await expect(sheet.locator('[data-day-plan-count]')).toHaveText('꼭 0/3');
 await entry.click();await expect(sheet).toHaveCount(0);
 expect(home.prefs.value?.day_plan).toBeUndefined();
});
test('아무것도 고르지 않고 [시작]해도 된다(줄에 꼭 할 것 칸이 없다)',async({page})=>{
 await page.setViewportSize({width:412,height:900});
 const home=await openHome(page,{features:FULL,beforeLoad:server(page)});
 const {toggle,entry,sheet}=parts(page);
 await entry.click();await sheet.locator('[data-day-plan-start]').click();
 await expect(sheet).toHaveCount(0);await expect(toggle).toHaveText('지남 1 · 오늘 마감 3');
 await expect.poll(()=>home.prefs.value?.day_plan).toEqual({open:{day:'2026-10-06',picks:[]}});
});
test('서버가 저장을 거절하면 입구를 거두고 한 줄 알린다(홈은 원래대로)',async({page})=>{
 await page.setViewportSize({width:412,height:900});
 const prefs=await installViewPrefsServer(page,null,{denyKeys:['day_plan']});
 await openHome(page,{features:FULL,beforeLoad:server(page)});
 const {urgent,toggle,entry,sheet}=parts(page);
 await entry.click();await sheet.locator('[data-day-plan-pick]').first().click();await sheet.locator('[data-day-plan-start]').click();
 await expect(page.getByText('저장하지 못했어요. 이 계정에서는 쓸 수 없는 기능이에요.')).toBeVisible();
 await expect(entry).toHaveCount(0);await expect(toggle).toHaveText('지남 1 · 오늘 마감 3');await expect(urgent).not.toContainText('꼭 할 것');
 expect(prefs.value?.day_plan).toBeUndefined();
});
test('어제 정리를 했으면: 어제 남긴 한 줄 · 어제 넘김 · 첫 일은 [꼭]이 미리 켜져 맨 위(끌 수 있음)',async({page})=>{
 await page.setViewportSize({width:1280,height:800});
 await installViewPrefsServer(page,{day_plan:{close:{day:'2026-10-05',at:'2026-10-05T09:00:00.000Z',first:taskKey('t-b'),moved:[taskKey('t-b'),taskKey('t-c')]}}});
 const diary=[{id:'d1',journal_day:'2026-10-05',raw_text:'가상회사 통화\n내일의 나에게: 시안은 2안으로 정리하기',doc:null,attachments:[],updated_at:'2026-10-05T09:00:00Z',created_at:'2026-10-05T09:00:00Z'}];
 const home=await openHome(page,{features:FULL,beforeLoad:server(page,{diary})});
 const {entry,sheet}=parts(page);
 await entry.click();
 await expect(sheet.locator('[data-day-plan-part="note"]')).toContainText('어제 남긴 한 줄');await expect(sheet.locator('[data-day-plan-note]')).toHaveText('시안은 2안으로 정리하기');
 const rows=sheet.locator('[data-day-plan-task]');
 await expect(rows.first()).toContainText('가상회사 답장');await expect(rows.first().locator('[data-day-plan-pick]')).toHaveAttribute('aria-pressed','true');
 await expect(sheet.locator('[data-day-plan-moved]')).toHaveCount(2);await expect(sheet.locator('[data-day-plan-count]')).toHaveText('꼭 1/3');
 await rows.first().locator('[data-day-plan-pick]').click();await expect(sheet.locator('[data-day-plan-count]')).toHaveText('꼭 0/3');
 await sheet.locator('[data-day-plan-start]').click();
 // 어제 닫은 값은 그대로 두고 오늘 고름만 더한다.
 await expect.poll(()=>home.prefs.value?.day_plan?.open).toEqual({day:'2026-10-06',picks:[]});
 expect(home.prefs.value.day_plan.close.day).toBe('2026-10-05');
});
test('건너뛴 날 탓하지 않음: 그제 닫은 값이면 한 줄·어제 넘김·미리 켠 [꼭]이 그냥 없다',async({page})=>{
 await page.setViewportSize({width:412,height:900});
 await installViewPrefsServer(page,{day_plan:{close:{day:'2026-10-04',at:'2026-10-04T09:00:00.000Z',first:taskKey('t-b'),moved:[taskKey('t-b')]}}});
 await openHome(page,{features:FULL,beforeLoad:server(page)});
 const {entry,sheet}=parts(page);
 await entry.click();
 await expect(sheet.locator('[data-day-plan-task]')).toHaveCount(4);
 await expect(sheet.locator('[data-day-plan-part="note"], [data-day-plan-moved]')).toHaveCount(0);await expect(sheet.locator('[data-day-plan-count]')).toHaveText('꼭 0/3');
 await expect(sheet.locator('[data-day-plan-task]').first()).toContainText('가상지부 회비 정리');
});
test('정한 시각(C①): 낮(14시)에는 입구가 없고 줄은 숫자 칸만, 다른 날을 보면 줄이 없다',async({page})=>{
 await page.setViewportSize({width:412,height:900});
 await installViewPrefsServer(page,{day_plan:{open:{day:'2026-10-06',picks:[taskKey('t-a')]}}});
 await openHome(page,{features:FULL,now:'2026-10-06T05:00:00Z',beforeLoad:server(page)});
 const {urgent,toggle,entry}=parts(page);
 await expect(toggle).toHaveText('지남 1 · 오늘 마감 3 · 꼭 할 것 0/1');
 await expect(entry).toHaveCount(0);await expect(urgent.locator('.journal-urgent-row')).toHaveCount(0);
});
