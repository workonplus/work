// FW111-4a FORGETWORK ④-a(요청 #4411, 사용자 결정 2026-12-14): 잊지 말기 '다가오는 것' 묶음 — 일정 준비(하루 전 아침부터) + 곧 기한 할 일, 홈 숫자.
// - 업무 달력만, 반복 회의·하루 종일 일정은 뺀다. [준비됨]을 누르면 줄이 사라지고 화면을 나갔다 들어와도·새로 고쳐도·다른 기기에서도 그대로.
// - FW112: 표시는 서버 화면 기억 view_prefs.upcoming_done(일정 id 해시·날짜만, 제목 없음)에 둔다. DB 적용 전(쓰기 400)에는 이번 접속만 기억.
// - FGUPC(2026-12-16 사용자 보고): 서버가 표시를 받지 않으면 조용히 넘기지 않고 상태 줄로 알린다. 할 일 줄 [했음]·[기한 바꾸기]도 누르면 그 줄이 빠진다.
//   서버·글은 모두 지어낸 것, AI 호출 없음.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {leftoverDeviceKeys,installViewPrefsServer} from './helpers/view-prefs-server.mjs';
import {OPERATOR_REPORT_CALENDAR} from '../org-order-fixture.mjs'; // 기본 계정의 업무 달력 이름(고정 시험 자료)
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const NOW='2026-12-14T00:00:00Z'; // 한국 시간 12/14 09:00 — 하루 전 아침
const ev=(id,over={})=>({id,title:`가상 회의 ${id}`,start:'2026-12-15T10:00:00+09:00',end:'2026-12-15T11:00:00+09:00',allDay:false,recurring:false,calendarId:'work',...over});
const events=(extra=[])=>[...extra,ev('ev1'),ev('rec',{recurring:true}),ev('day',{allDay:true,start:'2026-12-15',end:'2026-12-16'}),ev('own',{calendarId:'own'}),ev('far',{start:'2026-12-20T10:00:00+09:00',end:'2026-12-20T11:00:00+09:00'})];
const oldTask={id:'t1',taskListId:'@default',taskListTitle:'내 할 일',title:'가상 비교표 정리',notes:'',due:'2026-12-15T00:00:00.000Z',status:'needsAction',completed:null,updated:'2026-12-02T03:00:00.000Z'};
const newTask={...oldTask,id:'t2',title:'가상 방금 만든 일',updated:'2026-12-13T03:00:00.000Z'};
async function open(page,{width,now=NOW,saved=null,refuse=false,extra=[],maxBytes=0}={}){
  await page.setViewportSize({width,height:900});
  const h=await openHome(page,{now,beforeLoad:async()=>{
    // 같은 흉내 서버에 저장된 값(다른 기기에서 누른 것)·DB 적용 전(이 칸 쓰기 400)을 더한다.
    const server=await installViewPrefsServer(page,saved);if(refuse)server.denyKeys=['upcoming_done'];server.maxBytes=maxBytes;
    await page.addInitScript(()=>{window.__upRejected=[];addEventListener('kptu:view-prefs-rejected',e=>window.__upRejected.push(...(e.detail?.paths||[])));});
    await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/google-calendar',r=>{const a=new URL(r.request().url()).searchParams.get('action');return r.fulfill({json:a==='events'?{events:events(extra)}:{connected:true,selected:['work','own'],calendars:[{id:'work',summary:OPERATOR_REPORT_CALENDAR},{id:'own',summary:'개인'}],colors:{}}})});
    const tasks=[{...oldTask},{...newTask}]; // 시험마다 새 복사([했음]·[기한 바꾸기]가 바꾼다)
    await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/google-tasks',r=>{
      const a=new URL(r.request().url()).searchParams.get('action');
      if(a==='tasks'||a==='overview')return r.fulfill({json:{connected:true,authorized:true,tasks:tasks.filter(t=>t.status!=='completed'),pending_scope:'all'}}); // 두 길 모두 같은 할 일(실제 서버와 같음 — 홈 숫자는 overview 답을 쓴다, 요청 4823)
      if(a==='toggle'){const b=r.request().postDataJSON(),t=tasks.find(x=>x.id===b.task_id);if(t)t.status=b.completed?'completed':'needsAction';return r.fulfill({json:{task:t}});}
      if(a==='update'){const b=r.request().postDataJSON(),t=tasks.find(x=>x.id===b.task_id);if(t)Object.assign(t,{title:b.title,notes:b.notes,due:b.due?b.due+'T00:00:00.000Z':null,updated:NOW});return r.fulfill({json:{ok:true,task:t}});}
      if(a==='links')return r.fulfill({json:{links:[],meeting_links:[]}});
      return r.fallback();
    });
  }});
  return h;
}
const goBasket=async page=>{await page.evaluate(()=>window.KPTURouter.go('basket'));await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();};
const group=page=>page.locator('#basketView [data-forget-section] [data-nbx-group="upcoming"]');
const rows=page=>group(page).locator('.nbx-item');

for(const width of [412,1280])test(`${width}px: 업무 달력의 내일 일정 + 곧 기한 할 일만 '다가오는 것'에, 반복·하루 종일·다른 달력·먼 날짜·방금 만든 할 일은 없다`,async({page})=>{
  await open(page,{width});await goBasket(page);
  await expect(group(page).locator('> details > summary')).toHaveText('다가오는 것 2');
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(0)).toContainText('할 일 · 가상 비교표 정리'); // 시각 순: 기한 날 0시 → 10시 일정
  await expect(rows(page).nth(1)).toContainText('내일 10:00 가상 회의 ev1');
  await expect(rows(page).nth(1).locator('[data-nbx-act]')).toHaveText(['준비됨','알림 끄기']);
  await expect(rows(page).nth(0).locator('[data-nbx-act]')).toHaveText(['했음','기한 바꾸기']);
  // 잊지 말기 숫자 '새 것만'(사용자 결정 2026-12-21): 목록을 열어 본 줄은 홈 숫자에서 빠진다(줄은 그대로).
  await expect(page.locator('#appView')).not.toHaveAttribute('data-home-asks');
});
// 이슈 #5218: 홈이 숫자를 세는 중에(본 기록 읽기의 답이 아직 안 옴) 잊지 말기를 열어 보면, 늦게 끝난 홈 셈이 목록이 내린 숫자를 옛 숫자로 다시 덮었다.
for(const width of [412,1280])test(`${width}px: 홈이 세는 중에 목록을 열어 봐도, 늦게 끝난 셈이 본 줄을 다시 숫자로 올리지 않는다`,async({page})=>{
  const h=await open(page,{width});
  await expect(page.locator('#appView')).toHaveAttribute('data-home-asks','2'); // 아직 안 봐서 2
  // 홈에 다시 들어와 새로 세게 하고, 그 셈의 본 기록 답만 붙들어 둔다(물은 때는 아직 안 봄).
  let release;h.prefs.seenHold=new Promise(r=>{release=r;});const asked=h.prefs.seenReads;
  await page.evaluate(()=>window.KPTURouter.go('tasks'));await expect(page.locator('#tasksView')).toBeVisible();
  await page.evaluate(()=>window.KPTURouter.go('home'));await expect(page.locator('#homeView')).toBeVisible();
  await expect.poll(()=>h.prefs.seenReads).toBeGreaterThan(asked);
  await goBasket(page);await expect(rows(page)).toHaveCount(2);
  await expect(page.locator('#appView')).not.toHaveAttribute('data-home-asks'); // 목록을 봐서 내려감
  // 붙든 답을 보내 늦은 셈이 끝난 뒤에도(그림 틀이 지나도록) 숫자가 다시 뜨지 않는다.
  await page.evaluate(()=>{window.__asks=[];new MutationObserver(()=>window.__asks.push(document.querySelector('#appView').dataset.homeAsks||'')).observe(document.querySelector('#appView'),{attributes:true,attributeFilter:['data-home-asks']});});
  release();await expect.poll(()=>h.prefs.seenAnswers).toBe(h.prefs.seenReads);
  await page.evaluate(async()=>{for(let i=0;i<20;i++)await new Promise(r=>requestAnimationFrame(r));}); // 다른 재료는 이미 와 있어 답 뒤 바로 셈이 끝난다
  expect(await page.evaluate(()=>window.__asks)).toEqual([]);
  await expect(page.locator('#appView')).not.toHaveAttribute('data-home-asks');
});
test('일정 준비 줄은 하루 전 아침 6시 전에는 아직 없다(할 일 줄만)',async({page})=>{
  await open(page,{width:1280,now:'2026-12-13T20:59:00Z'}); // 한국 12/14 05:59 — 내일(12/15) 일정이지만 아직 아침 전
  await goBasket(page);
  await expect(group(page).locator('> details > summary')).toHaveText('다가오는 것 1');
  await expect(group(page)).not.toContainText('가상 회의 ev1');
});
test('일정 준비 줄은 하루 전 아침 6시 정각부터 보인다',async({page})=>{
  await open(page,{width:1280,now:'2026-12-13T21:00:00Z'}); // 한국 12/14 06:00 정각
  await goBasket(page);
  await expect(group(page).locator('> details > summary')).toHaveText('다가오는 것 2');await expect(group(page)).toContainText('가상 회의 ev1');
});
const DONE_RE=/^d:[0-9a-z]{8}:2026-12-15$/;
for(const width of [412,1280])test(`${width}px: [준비됨]을 누르면 줄이 사라지고, 다른 화면에 갔다 와도·새로 고쳐도 그대로·본 줄은 홈 숫자에 세지 않는다(서버 저장, 기기 저장 없음)`,async({page})=>{
  const h=await open(page,{width});await goBasket(page);
  await rows(page).nth(1).getByRole('button',{name:'준비됨'}).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(group(page).locator('> details > summary')).toHaveText('다가오는 것 1');
  // 서버 화면 기억에 열쇠 하나(일정 id 해시·날짜) — 제목·id 원문은 없다.
  await expect.poll(()=>h.prefs.value?.upcoming_done).toEqual([expect.stringMatching(DONE_RE)]);
  expect(JSON.stringify(h.prefs.value)).not.toMatch(/가상|ev1/);
  await page.evaluate(()=>window.KPTURouter.go('home'));
  // 잊지 말기 숫자 '새 것만'(사용자 결정 2026-12-21): 목록에서 이미 본 줄은 세지 않는다 — 남은 줄 1도 본 줄이라 숫자 없음.
  await expect(page.locator('#appView')).not.toHaveAttribute('data-home-asks');
  await goBasket(page);
  await expect(rows(page)).toHaveCount(1);await expect(group(page)).not.toContainText('가상 회의 ev1');
  await page.reload();await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  await expect(page.locator('#appView')).not.toHaveAttribute('data-home-asks'); // 본 기록도 서버에 남아 새로 고쳐도 그대로
  await goBasket(page);
  await expect(group(page).locator('> details > summary')).toHaveText('다가오는 것 1');
  await expect(group(page)).not.toContainText('가상 회의 ev1');
  expect(await leftoverDeviceKeys(page)).toEqual([]);
});
test('다른 기기(같은 서버 값)에서도 준비됨 일정은 없다, 지난 날짜 표시는 다음 표시 때 저절로 지운다',async({page})=>{
  const first=await open(page,{width:1280});await goBasket(page);
  await rows(page).nth(1).getByRole('button',{name:'준비됨'}).click();
  await expect.poll(()=>first.prefs.value?.upcoming_done?.length).toBe(1);
  const mark=first.prefs.value.upcoming_done[0],stale='o:0a1b2c3d:2026-12-01'; // 지난 날짜 표시(지어낸 열쇠)
  const other=await page.context().newPage();
  const h=await open(other,{width:412,saved:{upcoming_done:[stale,mark]},extra:[ev('ev2',{start:'2026-12-15T14:00:00+09:00',end:'2026-12-15T15:00:00+09:00'})]});
  await goBasket(other);
  await expect(group(other).locator('> details > summary')).toHaveText('다가오는 것 2'); // 할 일 + 14시 일정, 준비됨 ev1은 없다
  await expect(group(other)).not.toContainText('가상 회의 ev1');
  await expect(other.locator('#appView')).not.toHaveAttribute('data-home-asks'); // 목록을 열어 본 줄은 세지 않는다(잊지 말기 숫자 '새 것만')
  await rows(other).nth(1).getByRole('button',{name:'알림 끄기'}).click();
  await expect(rows(other)).toHaveCount(1);
  await expect.poll(()=>h.prefs.value?.upcoming_done).toEqual([mark,expect.stringMatching(/^o:[0-9a-z]{8}:2026-12-15$/)]); // 12/01 열쇠는 빠짐
  await other.close();
});
// FGUPC: 서버가 받지 않으면 이번 접속 동안은 사라진 채 두되, 조용히 넘기지 않고 상태 줄로 알린다(새로 고치면 다시 보인다는 것까지).
for(const width of [412,1280])test(`${width}px: 서버가 칸을 거절하면 이번 접속 동안은 사라진 채, 저장하지 못했다고 알리고, 새로 고치면 다시 보인다`,async({page})=>{
  const h=await open(page,{width,refuse:true});await goBasket(page);
  await rows(page).nth(1).getByRole('button',{name:'준비됨'}).click();
  await expect(rows(page)).toHaveCount(1);
  await expect.poll(()=>page.evaluate(()=>window.__upRejected)).toContain('upcoming_done'); // 저장 시도가 거절된 뒤에도 그대로인지 본다
  await expect(page.locator('#basketView [data-forget-status]')).toHaveText('표시를 저장하지 못했어요. 다시 열면 이 줄이 또 보여요');
  await expect(rows(page)).toHaveCount(1);
  await expect(group(page).locator('> details > summary')).toHaveText('다가오는 것 1');
  expect(h.prefs.value?.upcoming_done).toBeUndefined();
  await page.reload();await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);await goBasket(page);
  await expect(group(page).locator('> details > summary')).toHaveText('다가오는 것 2');
  expect(await leftoverDeviceKeys(page)).toEqual([]);
});
// FORGET(요청 4686): 화면 기억이 전체 크기 한도(지금 운영 4000바이트) 가까이 찬 사람도 [알림 끄기]가 저장된다 —
// 공용 저장 길이 보낼 때 지난 날짜 기록(오래된 '다시 볼 밑줄' 본 기록·지난 하루 숨김)을 버려 자리를 만든다. 폴더 이름·열쇠는 지어낸 것.
// 기본 계정 설정(담당조직 묶음 등)과 합쳐 약 3990바이트 — 표시 하나를 더하면 4000을 넘는다(고치기 전에는 거절).
const CROWDED={phone_folders_off:Array.from({length:25},(_,i)=>`DCIM/가상 폴더 ${String(i).padStart(2,'0')}/`),
  phone_folders_known:Array.from({length:120},(_,i)=>(0x10000000+i).toString(16)),
  resurface:{seen:Object.fromEntries(Array.from({length:15},(_,i)=>[new Date(Date.UTC(2026,10,24+i)).toISOString().slice(0,10),Array.from({length:5},(_,j)=>'k'+String(i*10+j).padStart(7,'0'))]))},
  collect_hidden_on:'2026-12-12'};
for(const width of [412,1280])test(`${width}px: 화면 기억이 한도 가까이 차 있어도 [알림 끄기]가 저장되고, 새로 고쳐도 그 줄이 다시 나타나지 않는다`,async({page})=>{
  const h=await open(page,{width,saved:CROWDED,maxBytes:4000});await goBasket(page);
  await rows(page).nth(1).getByRole('button',{name:'알림 끄기'}).click();
  await expect(rows(page)).toHaveCount(1);
  await expect.poll(()=>h.prefs.value?.upcoming_done).toEqual([expect.stringMatching(/^o:[0-9a-z]{8}:2026-12-15$/)]);
  expect(await page.evaluate(()=>window.__upRejected)).not.toContain('upcoming_done');
  await expect(page.locator('#basketView [data-forget-status]')).not.toHaveText(/저장하지 못했어요/);
  expect(h.prefs.value.phone_folders_off).toEqual(CROWDED.phone_folders_off); // 설정 칸은 그대로
  expect(h.prefs.value.collect_hidden_on).toBeUndefined(); // 지난 하루 숨김은 버림
  await page.reload();await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);await goBasket(page);
  await expect(group(page).locator('> details > summary')).toHaveText('다가오는 것 1');
  await expect(group(page)).not.toContainText('가상 회의 ev1');
});
test('[알림 끄기]도 그 일정 줄을 뺀다',async({page})=>{
  await open(page,{width:1280});await goBasket(page);
  await rows(page).nth(1).getByRole('button',{name:'알림 끄기'}).click();
  await expect(rows(page)).toHaveCount(1);
});
for(const width of [412,1280])test(`${width}px: 할 일 줄 [했음]을 누르면 그 줄이 빠지고 홈 숫자도 없다(본 줄)`,async({page})=>{
  await open(page,{width});await goBasket(page);
  await rows(page).nth(0).getByRole('button',{name:'했음'}).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(group(page)).not.toContainText('가상 비교표 정리');
  await expect(page.locator('#appView')).not.toHaveAttribute('data-home-asks'); // 남은 줄은 이미 본 줄(잊지 말기 숫자 '새 것만')
});
// FGUPC 같은 종류: [기한 바꾸기]로 기한을 옮기면(할 일 창 저장) 화면을 다시 열지 않아도 그 줄이 빠진다(전에는 다시 들어올 때까지 남았다).
for(const width of [412,1280])test(`${width}px: 할 일 줄 [기한 바꾸기]로 기한을 옮기면 그 줄이 바로 빠진다`,async({page})=>{
  await open(page,{width});await goBasket(page);
  await rows(page).nth(0).getByRole('button',{name:'기한 바꾸기'}).click();
  await expect(page.locator('#gtTaskHeading')).toHaveText('Google 할 일 수정');
  await expect(page.locator('#gtSaveBtn')).toBeEnabled();
  await page.locator('#gtEditDue').fill('2026-12-24');
  await page.locator('#gtSaveBtn').click();
  await expect(rows(page)).toHaveCount(1);
  await expect(group(page)).not.toContainText('가상 비교표 정리');
  await expect(group(page).locator('> details > summary')).toHaveText('다가오는 것 1');
});
