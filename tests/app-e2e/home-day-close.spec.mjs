import {test,expect} from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import {openHome,OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';
import {laidOutBox} from './helpers/laid-out.mjs';
import {lineKey} from '../../app/family-remind-model.mjs';
// 할 일 id의 짧은 해시: app/day-plan-model.mjs의 taskKey와 같은 식. 그 모듈을 바로 불러오면 그 안의 task-due.mjs → meeting-time.js(.js)를
// 시험 실행기가 옛 방식 모듈로 읽어 PR 검사의 시험 목록 만들기(playwright --list)가 멈춘다. 식이 달라지면 아래 시험들의 줄 찾기가 바로 떨어진다.
const taskKey=id=>lineKey(`t:${id}`).padEnd(8,'0').slice(0,8);
// DAY-열고닫기(고른 안 docs/design/approved/day-open-close.md): 17시 뒤 홈 맨 위 줄 끝 입구 `퇴근 전 정리 ›` → 남은 할 일 넘기기 · 첫 일 · 한 줄 → [하루 닫기] → 닫은 뒤 조용히 → [다시 열기].
// 모의 자료만(openHome, 오늘 = 2026-10-06 화 18:00). 가짜 이름만(가상지부·가상회사). 운영자 작업공간 전용(기능 목록 full_app + 서버 물음 둘 다 참).
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',NOW='2026-10-06T09:00:00Z';
const FULL=[...OPERATOR_MENU_FEATURES,'full_app'];
const TASKS=[{id:'t-late',title:'가상지부 회비 정리',due:'2026-10-03',status:'needsAction',taskListId:'default'},{id:'t-a',title:'홍보물 시안 검토',due:'2026-10-06',status:'needsAction',taskListId:'default'},
 {id:'t-b',title:'가상회사 답장',due:'2026-10-06',status:'needsAction',taskListId:'default'},{id:'t-c',title:'회의실 예약',due:'2026-10-06',status:'needsAction',taskListId:'default'},
 {id:'t-done',title:'견적서 보내기',due:'2026-10-06',status:'completed',completed:'2026-10-06T02:00:00.000Z',taskListId:'default'}];
// 서버 흉내: 허용 물음, 할 일(읽기·끝냄·기한 바꾸기 — failIds는 서버가 거절), 오늘 일기(읽기·새로 쓰기·고치기).
function server(page,{on=true,failIds=[],diaryText=''}={}){
 const state={tasks:TASKS.map(t=>({...t})),updates:[],diary:diaryText?[{id:'d1',journal_day:'2026-10-06',raw_text:diaryText,doc:null,attachments:[],updated_at:'2026-10-06T08:00:00Z',created_at:'2026-10-06T08:00:00Z'}]:[],diaryWrites:[]};
 state.install=async()=>{
  await page.route(SB+'/rest/v1/rpc/app_day_plan_on**',route=>route.fulfill({json:on}));
  await page.route('**/functions/v1/google-tasks**',route=>{
   const a=new URL(route.request().url()).searchParams.get('action'),tasks=state.tasks;
   if(a==='tasks')return route.fulfill({json:{tasks,pending_scope:'all'}});
   if(a==='toggle'){const b=route.request().postDataJSON(),t=tasks.find(x=>x.id===b.task_id);t.status=b.completed?'completed':'needsAction';t.completed=b.completed?NOW:null;return route.fulfill({json:{task:t}});}
   if(a==='update'){const b=route.request().postDataJSON();state.updates.push({id:b.task_id,due:b.due});if(failIds.includes(b.task_id))return route.fulfill({status:500,json:{error:'fail'}});
    const t=tasks.find(x=>x.id===b.task_id);t.due=b.due?b.due+'T00:00:00.000Z':null;return route.fulfill({json:{ok:true,task:t}});}
   return route.fallback();});
  await page.route(SB+'/rest/v1/app_notes**',async route=>{
   const req=route.request(),u=req.url(),m=req.method();
   if(m==='GET'&&u.includes('kind=eq.diary')&&u.includes('journal_day='))return route.fulfill({json:state.diary});
   if(m==='POST'){const b=req.postDataJSON();if(b?.kind!=='diary')return route.fallback();const row={id:'d-new',journal_day:b.journal_day,raw_text:b.raw_text,doc:null,attachments:[],updated_at:NOW,created_at:NOW};state.diary=[row];state.diaryWrites.push(b.raw_text);return route.fulfill({status:201,json:[row]});}
   if(m==='PATCH'&&u.includes('kind=eq.diary')){const b=req.postDataJSON();state.diary[0]={...state.diary[0],...b};state.diaryWrites.push(b.raw_text);return route.fulfill({json:[state.diary[0]]});}
   return route.fallback();});
 };
 return state;
}
const parts=page=>{const urgent=page.locator('#homeView [data-journal-urgent]');return {urgent,toggle:urgent.locator('[data-journal-urgent-toggle]'),entry:urgent.locator('[data-day-plan-entry]'),sheet:urgent.locator('[data-day-plan-sheet="close"]'),day:page.locator('#homeView [data-journal-day]'),
 col:page.locator('#homeView [data-journal-tasks]'),forget:page.locator('#homeView [data-home-forget-end]')};};
const noOverflow=page=>page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1);
const row=(sheet,name)=>sheet.locator('[data-day-plan-task]').filter({hasText:name});

test('허용이 아니면 17시 뒤에도 홈이 지금 그대로다(입구 없음)',async({page})=>{
 await page.setViewportSize({width:412,height:900});
 const s=server(page);
 asUser(page);await openHome(page,{features:OPERATOR_MENU_FEATURES.filter(f => f !== 'calls'),now:NOW,beforeLoad:s.install});
 const {urgent,toggle,entry}=parts(page);
 await expect(toggle).toHaveText('지남 1 · 오늘 마감 3');await expect(entry).toHaveCount(0);await expect(urgent.locator('.journal-urgent-row')).toHaveCount(0);
 await expect(page.locator('#homeView')).not.toContainText('퇴근 전 정리');
});
for(const width of [412,884,1280])test(`정리: 내일로 · 되돌리기 · 안 하기 · 기한 바꾸기 · 첫 일 · 한 줄 → 하루 닫기 → 조용히 → 다시 열기 ${width}`,async({page},info)=>{
 const height=width===412?900:800;
 await page.setViewportSize({width,height});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const s=server(page);
 const home=await openHome(page,{features:FULL,now:NOW,beforeLoad:s.install});
 const {urgent,toggle,entry,sheet,day,col,forget}=parts(page);
 await expect(entry).toHaveText('퇴근 전 정리›');await expect(toggle).toHaveText('지남 1 · 오늘 마감 3');
 expect((await laidOutBox(urgent.locator('.journal-urgent-row'))).height).toBeLessThan(44);
 await expect(sheet).toHaveCount(0); // 저절로 열리지 않는다
 await entry.click();
 await expect(sheet).toBeVisible();await expect(day).toBeHidden();
 // 오늘 끝낸 것: 있는 사실만(끝낸 할 일). 남은 할 일 넷.
 await expect(sheet.locator('[data-day-plan-part="done"]')).toContainText('견적서 보내기');
 await expect(sheet.locator('[data-day-plan-task]')).toHaveCount(4);await expect(sheet.locator('[data-day-plan-left-count]')).toHaveText('4');
 for(const word of ['연속','달성','점수','안 했','못 했'])await expect(sheet).not.toContainText(word);
 expect(await noOverflow(page)).toBe(true);
 // 폴드·PC 두 단, 폰 한 단.
 const a=await sheet.locator('[data-day-plan-col="day"]').boundingBox(),b=await sheet.locator('[data-day-plan-col="tasks"]').boundingBox();
 if(width===412)expect(b.y).toBeGreaterThan(a.y+a.height-1);else expect(b.x).toBeGreaterThan(a.x+a.width-1);
 // 줄 단추 셋이 서로·⋯와 겹치지 않는다.
 const acts=row(sheet,'가상지부 회비 정리').locator('[data-day-plan-move]');await expect(acts).toHaveCount(3);
 const boxes=await Promise.all([0,1,2].map(i=>acts.nth(i).boundingBox()));expect(boxes[0].x+boxes[0].width).toBeLessThanOrEqual(boxes[1].x+1);expect(boxes[1].x+boxes[1].width).toBeLessThanOrEqual(boxes[2].x+1);
 // [내일로]: 줄이 빠지고 넘긴 일에 오른다. 홈의 기존 길(google-tasks update)로 내일 날짜.
 await row(sheet,'가상지부 회비 정리').locator('[data-day-plan-move="tomorrow"]').click();
 await expect(row(sheet,'가상지부 회비 정리')).toHaveCount(0);await expect(sheet.locator('[data-day-plan-left-count]')).toHaveText('3');
 await expect(sheet.locator('[data-day-plan-moved-row]')).toHaveCount(1);await expect(sheet.locator('[data-day-plan-part="moved"]')).toContainText('가상지부 회비 정리');
 expect(s.updates.at(-1)).toEqual({id:'t-late',due:'2026-10-07'});
 // [되돌리기]: 기한이 돌아오고 넘긴 일에서 빠진다.
 await page.getByRole('button',{name:'되돌리기'}).click();
 await expect(row(sheet,'가상지부 회비 정리')).toHaveCount(1);await expect(sheet.locator('[data-day-plan-moved-row]')).toHaveCount(0);
 expect(s.updates.at(-1)).toEqual({id:'t-late',due:'2026-10-03'});
 await row(sheet,'가상지부 회비 정리').locator('[data-day-plan-move="tomorrow"]').click();
 await expect(sheet.locator('[data-day-plan-moved-row]')).toHaveCount(1);
 // [안 하기] = 기한 빼기(할 일은 지우지 않는다). 넘긴 일에는 오르지 않는다.
 await row(sheet,'가상회사 답장').locator('[data-day-plan-move="none"]').click();
 await expect(row(sheet,'가상회사 답장')).toHaveCount(0);await expect(sheet.locator('[data-day-plan-moved-row]')).toHaveCount(1);
 expect(s.updates.at(-1)).toEqual({id:'t-b',due:null});expect(s.tasks.find(t=>t.id==='t-b').status).toBe('needsAction');
 // [기한 바꾸기] = 홈 할 일 줄과 같은 날짜 창.
 await row(sheet,'홍보물 시안 검토').locator('[data-day-plan-move="pick"]').click();
 await page.locator('.task-due-pick .task-due-row').filter({hasText:'모레'}).click();
 await expect(row(sheet,'홍보물 시안 검토')).toHaveCount(0);await expect(sheet.locator('[data-day-plan-moved-row]')).toHaveCount(2);
 expect(s.updates.at(-1)).toEqual({id:'t-a',due:'2026-10-08'});
 await expect(sheet.locator('[data-day-plan-left-count]')).toHaveText('1');
 // [첫 일] 하나.
 const first=sheet.locator(`[data-day-plan-first="${taskKey('t-late')}"]`);
 await first.click();await expect(first).toHaveAttribute('aria-pressed','true');
 await expect(sheet.locator('[data-day-plan-first-text]')).toHaveText('내일 첫 일 · 가상지부 회비 정리');
 await sheet.locator(`[data-day-plan-first="${taskKey('t-a')}"]`).click();
 await expect(sheet.locator('[data-day-plan-first][aria-pressed="true"]')).toHaveCount(1);
 await first.click();await expect(first).toHaveAttribute('aria-pressed','true');
 // 한 줄: 쓰고 줄 단추를 눌러도 글이 남는다.
 const note=sheet.locator('[data-day-plan-note-input]');
 await note.fill('시안은 2안으로 정리하기');
 expect(await noOverflow(page)).toBe(true);
 const shut=sheet.locator('[data-day-plan-shut]');
 await shut.scrollIntoViewIfNeeded();
 await page.screenshot({path:info.outputPath(`day-plan-close-${width}.png`)});
 await shut.click();
 // 닫은 뒤 조용히: 줄 = 닫았어요 + 첫 일, [다시 열기]. 할 일 칸·못 한 것 줄이 없고 잊지 말기는 숫자 없이.
 await expect(sheet).toHaveCount(0);await expect(day).toBeVisible();
 await expect(urgent.locator('[data-day-plan-shut]')).toHaveText('오늘은 닫았어요 · 내일 첫 일 가상지부 회비 정리다시 열기');
 await expect(toggle).toHaveCount(0);await expect(entry).toHaveText('다시 열기');
 expect((await laidOutBox(urgent.locator('.journal-urgent-row'))).height).toBeLessThan(44);
 await expect(col.locator('*')).toHaveCount(0);
 await expect(forget).toHaveAttribute('data-home-forget-end','0');
 await expect(page.locator('#homeView [data-journal-done-day]')).toContainText('견적서 보내기'); // 오늘 한 일은 그대로
 await expect(page.locator('#homeView [data-journal-schedule] .journal-event').first()).toBeVisible(); // 일정도 그대로
 expect(await noOverflow(page)).toBe(true);
 await page.screenshot({path:info.outputPath(`day-plan-shut-${width}.png`)});
 // 저장: 한 줄은 오늘 일기 줄로, 닫음·넘긴 일·첫 일은 화면 기억에 열쇠만.
 expect(s.diaryWrites).toEqual(['내일의 나에게: 시안은 2안으로 정리하기']);
 await expect.poll(()=>home.prefs.value?.day_plan?.close?.at).toBeTruthy();
 const saved=home.prefs.value.day_plan.close;
 expect({day:saved.day,first:saved.first,moved:saved.moved}).toEqual({day:'2026-10-06',first:taskKey('t-late'),moved:[taskKey('t-late'),taskKey('t-a')]});
 expect(JSON.stringify(home.prefs.value.day_plan)).not.toMatch(/가상|시안|t-late/);
 // [다시 열기] 한 번이면 평소 홈.
 await entry.click();
 await expect(toggle).toHaveText('오늘 마감 1');await expect(entry).toHaveText('퇴근 전 정리›');
 await expect(col.locator('.journal-task-item')).toHaveCount(1);
 await expect.poll(()=>home.prefs.value?.day_plan?.close?.at).toBeUndefined();
 expect(home.prefs.value.day_plan.close.moved).toEqual([taskKey('t-late'),taskKey('t-a')]); // 넘긴 일·첫 일은 그대로
 // 다시 펼치면 남긴 한 줄이 칸에 들어 있다.
 await entry.click();await expect(sheet.locator('[data-day-plan-note-input]')).toHaveValue('시안은 2안으로 정리하기');
 expect(errors).toEqual([]);
});
test('옮기다 실패하면 그 줄만 알리고 돌아오며, 나머지는 이어 간다',async({page})=>{
 await page.setViewportSize({width:412,height:900});
 const s=server(page,{failIds:['t-b']});
 const home=await openHome(page,{features:FULL,now:NOW,beforeLoad:s.install});
 const {entry,sheet}=parts(page);
 await entry.click();
 await row(sheet,'가상회사 답장').locator('[data-day-plan-move="tomorrow"]').click();
 await expect(page.getByText('기한을 바꾸지 못했어요').first()).toBeVisible();
 await expect(row(sheet,'가상회사 답장')).toHaveCount(1);await expect(sheet.locator('[data-day-plan-moved-row]')).toHaveCount(0);
 await expect(sheet).toBeVisible();
 // 다른 줄은 그대로 된다.
 await row(sheet,'가상지부 회비 정리').locator('[data-day-plan-move="tomorrow"]').click();
 await expect(row(sheet,'가상지부 회비 정리')).toHaveCount(0);await expect(sheet.locator('[data-day-plan-moved-row]')).toHaveCount(1);
 await row(sheet,'회의실 예약').locator('[data-day-plan-move="none"]').click();
 await expect(row(sheet,'회의실 예약')).toHaveCount(0);
 await expect(sheet.locator('[data-day-plan-task]')).toHaveCount(2);
 await expect.poll(()=>home.prefs.value?.day_plan?.close?.moved).toEqual([taskKey('t-late')]);
});
test('남은 할 일을 그대로 두고, 한 줄 없이 [하루 닫기]도 된다 · 알림 [되돌리기]로 다시 연다',async({page})=>{
 await page.setViewportSize({width:1280,height:800});
 const s=server(page);
 const home=await openHome(page,{features:FULL,now:NOW,beforeLoad:s.install});
 const {urgent,toggle,entry,sheet}=parts(page);
 await entry.click();await sheet.locator('[data-day-plan-shut]').click();
 await expect(urgent.locator('[data-day-plan-shut] .journal-day-plan-shut')).toHaveText('오늘은 닫았어요');
 expect(s.diaryWrites).toEqual([]);expect(s.updates).toEqual([]);
 await expect.poll(()=>Object.keys(home.prefs.value?.day_plan?.close||{}).sort()).toEqual(['at','day']);
 await page.getByRole('button',{name:'되돌리기'}).click();
 await expect(toggle).toHaveText('지남 1 · 오늘 마감 3');await expect(entry).toHaveText('퇴근 전 정리›');
});
test('닫은 날 홈을 다시 열면 처음부터 조용한 모양으로 한 번에 그린다(숫자 칸이 먼저 나왔다 바뀌지 않는다)',async({page})=>{
 await page.setViewportSize({width:412,height:900});
 await installViewPrefsServer(page,{day_plan:{close:{day:'2026-10-06',at:'2026-10-06T08:30:00.000Z',first:taskKey('t-a')}}});
 await page.addInitScript(()=>{window.__urgentSeen=[];new MutationObserver(()=>{const host=document.querySelector('#homeView [data-journal-urgent]');if(host?.querySelector('[data-journal-urgent-toggle]'))window.__urgentSeen.push('numbers');if(document.querySelector('#homeView [data-journal-tasks] .journal-task-item'))window.__urgentSeen.push('tasks');}).observe(document,{childList:true,subtree:true});});
 const s=server(page);
 await openHome(page,{features:FULL,now:NOW,beforeLoad:s.install});
 const {urgent,entry,col,forget}=parts(page);
 await expect(urgent.locator('[data-day-plan-shut] .journal-day-plan-shut')).toHaveText('오늘은 닫았어요 · 내일 첫 일 홍보물 시안 검토');
 await expect(entry).toHaveText('다시 열기');await expect(col.locator('*')).toHaveCount(0);await expect(forget).toHaveAttribute('data-home-forget-end','0');
 await expect(page.locator('#homeView [data-journal-schedule] .journal-event').first()).toBeVisible();
 expect(await page.evaluate(()=>window.__urgentSeen)).toEqual([]);
});
test('다음 날 아침에는 평소대로(어제 닫은 것은 오늘 숫자를 가리지 않는다)',async({page})=>{
 await page.setViewportSize({width:412,height:900});
 await installViewPrefsServer(page,{day_plan:{close:{day:'2026-10-05',at:'2026-10-05T09:00:00.000Z'}}});
 const s=server(page);
 await openHome(page,{features:FULL,beforeLoad:s.install}); // 10:00
 const {toggle,entry,col}=parts(page);
 await expect(toggle).toHaveText('지남 1 · 오늘 마감 3');await expect(entry).toHaveText('시작 전 준비›');await expect(col.locator('.journal-task-item')).toHaveCount(3);
});
test('한 줄을 저장하지 못하면 닫지 않고 그 자리에서 알린다',async({page})=>{
 await page.setViewportSize({width:412,height:900});
 const s=server(page);
 const home=await openHome(page,{features:FULL,now:NOW,beforeLoad:async()=>{await s.install();await page.route(SB+'/rest/v1/app_notes**',route=>route.request().method()==='POST'?route.fulfill({status:500,json:{message:'fail'}}):route.fallback());}});
 const {entry,sheet}=parts(page);
 await entry.click();await sheet.locator('[data-day-plan-note-input]').fill('가상 메모');await sheet.locator('[data-day-plan-shut]').click();
 await expect(sheet.locator('[data-day-plan-note-status]')).toContainText('저장하지 못했어요');
 await expect(sheet).toBeVisible();await expect(sheet.locator('[data-day-plan-note-input]')).toHaveValue('가상 메모');
 expect(home.prefs.value?.day_plan?.close?.at).toBeUndefined();
});

test('쓰던 한 줄은 한 장을 접었다 펼쳐도, 로그인 이어 가기 알림이 와도 남는다',async({page})=>{
 await page.setViewportSize({width:412,height:900});
 const s=server(page);let asks=0;page.on('request',r=>{if(r.url().includes('/rpc/app_day_plan_on'))asks++;});
 await openHome(page,{features:FULL,now:NOW,beforeLoad:s.install});
 const {entry,sheet}=parts(page),note=sheet.locator('[data-day-plan-note-input]');
 await entry.click();await note.fill('가짜 쓰던 한 줄');
 const before=asks;
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('kptu:session-changed', { detail: { session: window.KPTURuntime.session.read() } })));
 await expect(entry).toBeVisible();await expect(note).toHaveValue('가짜 쓰던 한 줄');
 await entry.click();await expect(sheet).toHaveCount(0);
 await entry.click();await expect(note).toHaveValue('가짜 쓰던 한 줄');
 expect(asks).toBe(before);
});

// 이슈 5497: 앞 줄의 저장 답이 늦게 와 홈이 다시 그려지면 누른 [기한 바꾸기] 단추가 새 단추로 바뀐다. 그 사이에도 누른 것이 버려지지 않아야 한다.
// 시간을 재지 않고 답·모듈을 붙들어 차례를 정한다. ① 창 모듈이 오는 중에 다시 그림 → 그래도 창이 열린다. ② 창이 열린 뒤 다시 그림 → 고른 날이 저장된다.
for(const width of [412,884,1280])for(const when of ['창을 받는 중','창이 열린 뒤'])test(`[기한 바꾸기]를 누른 뒤 홈이 다시 그려져도 창이 열리고 고른 날로 옮긴다 — ${when} ${width}`,async({page})=>{
 await page.setViewportSize({width,height:width===412?900:800});
 const s=server(page),early=when==='창을 받는 중';let freeSave,freeModule;
 const save=new Promise(go=>{freeSave=go;}),module=new Promise(go=>{freeModule=go;});let asked=0;
 await openHome(page,{features:FULL,now:NOW,beforeLoad:async()=>{await s.install();
  await page.route('**/functions/v1/google-tasks**',async route=>{if(route.request().url().includes('action=update')&&route.request().postDataJSON().task_id==='t-b')await save;return route.fallback();});
  await page.route(/\/app\/task-due-pick\.js/,async route=>{asked++;if(early)await module;return route.fallback();});}});
 const {entry,sheet}=parts(page),pick=row(sheet,'홍보물 시안 검토').locator('[data-day-plan-move="pick"]'),day=page.locator('.task-due-pick .task-due-row').filter({hasText:'모레'});
 await entry.click();
 await row(sheet,'가상회사 답장').locator('[data-day-plan-move="none"]').click();await expect(row(sheet,'가상회사 답장')).toHaveCount(0);
 const pressed=await pick.elementHandle();
 await pick.click();await expect.poll(()=>asked).toBe(1);
 if(!early)await expect(day).toBeVisible();
 freeSave();await expect.poll(()=>pressed.evaluate(el=>el.isConnected)).toBe(false); // 늦은 답으로 홈이 다시 그려졌다
 freeModule();
 await day.click();
 await expect(row(sheet,'홍보물 시안 검토')).toHaveCount(0);
 await expect.poll(()=>s.updates.at(-1)).toEqual({id:'t-a',due:'2026-10-08'});
});
