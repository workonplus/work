import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
// QUICK-입력정리(2026-11-28): 홈 빠른 입력은 지웠다 — 같은 저장·확인 길(home-quick.js saveTask)을 쓰는 [할 일] 화면 입력칸으로 본다.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',quick=page=>page.locator('#tasksView [data-home-quick]');
async function setup(page,width=390){
  await page.setViewportSize({width,height:900});const base=await openHome(page),state={calls:[],rules:[],tasks:[],links:[],serial:0};
  state.next=(action,{hold=false,status=200,response,apply=true}={})=>{let release;const gate=hold?new Promise(r=>release=r):Promise.resolve(),rule={action,gate,status,response,apply,claimed:false,done:false,release:()=>release?.()};state.rules.push(rule);return rule};
  await page.route(SB+'/functions/v1/google-tasks**',async route=>{
    const req=route.request(),url=new URL(req.url()),body=req.method()==='POST'?req.postDataJSON():null,action=body?.action||url.searchParams.get('action');if(!['create','update','link','links','tasks'].includes(action))return route.fallback();
    state.calls.push({action,method:req.method(),query:Object.fromEntries(url.searchParams),body:structuredClone(body)});const rule=state.rules.find(r=>!r.claimed&&r.action===action);if(rule){rule.claimed=true;await rule.gate}let result;
    if(action==='create'){const task={id:'created-'+(++state.serial),taskListId:'@default',taskListTitle:'내 할 일',title:body.title,notes:body.notes||'',due:body.due||null,status:'needsAction',source:'google-task'};if(!rule||rule.apply){state.tasks.push(task);state.links.push(...(body.links||[]).map(link=>({...link,google_task_id:task.id,status:'confirmed'})))}result={ok:true,task,links:state.links.filter(l=>l.google_task_id===task.id),meeting_links:[]};}
    else if(action==='tasks')result={tasks:state.tasks,pending_scope:'all',needs_reconnect:false};
    else if(action==='links')result={links:state.links.filter(l=>l.google_task_id===url.searchParams.get('task_id')),meeting_links:[]};
    else if(action==='link'){if(!rule||rule.apply)state.links.push(...body.links.map(link=>({...link,google_task_id:body.task_id,status:'confirmed'})));result={ok:true,links:state.links.filter(l=>l.google_task_id===body.task_id),meeting_links:[]};}
    else{const task=state.tasks.find(t=>t.id===body.task_id);if(!task)throw new Error('Wrong frozen task identity');if(!rule||rule.apply)Object.assign(task,{title:body.title,notes:body.notes||'',due:body.due||null});result={ok:true,task};}
    await route.fulfill({status:rule?.status||200,json:rule?.response===undefined?result:rule.response});if(rule)rule.done=true;
  });await page.evaluate(()=>window.KPTURouter.go('tasks'));await expect(quick(page).locator('[data-quick-input]')).toBeVisible();return{...base,state};
}
// TASK-넣자마자보임(2026-12-25 사용자 지적)으로 바뀐 규칙: 실패한 글은 목록의 그 줄에 남고, [다시 시도]를 눌렀을 때만 — 됐는지 모르면 구글 목록을 새로 읽어 없을 때만 — 다시 만든다.
const row=(page,title)=>page.locator('#gtTaskBody .gt-row').filter({hasText:title}),unsaved=(page,title)=>row(page,title).locator('.kptu-unsaved');
const add=async(page,title)=>{const i=quick(page).locator('[data-quick-input]');await i.fill(title);await i.press('Enter')};
const reads=state=>state.calls.filter(c=>c.action==='overview'||c.action==='tasks').length;
test('quick task unknown is sent again only by [다시 시도], after a fresh read shows it is not there',async({page})=>{
  const {state}=await setup(page);state.next('create',{status:503,apply:false,response:{message:'unknown task reply'}});await add(page,'불명 초안');await expect(unsaved(page,'불명 초안')).toBeVisible();
  await add(page,'새 제목');await expect(row(page,'새 제목')).toHaveAttribute('data-google-task',/^created-/);
  expect(state.calls.filter(c=>c.action==='create').map(c=>c.body.title)).toEqual(['불명 초안','새 제목']);
  await unsaved(page,'불명 초안').getByRole('button',{name:'다시 시도'}).click();await expect(row(page,'불명 초안')).toHaveAttribute('data-google-task',/^created-/);await expect(unsaved(page,'불명 초안')).toHaveCount(0);
  expect(state.calls.filter(c=>c.action==='create').map(c=>c.body.title)).toEqual(['불명 초안','새 제목','불명 초안']);
  expect(state.calls.filter(c=>c.action==='link'||c.action==='update')).toHaveLength(0);
});
test('quick task unknown that did reach Google is taken from the fresh list, never created twice',async({page})=>{
  const base=await setup(page),{state}=base;
  await page.route(SB+'/functions/v1/google-tasks?action=overview**',r=>{state.calls.push({action:'overview'});return r.fulfill({json:{connected:true,authorized:true,pending_scope:'all',tasks:state.tasks}})});
  state.next('create',{status:503,apply:true,response:{message:'reply lost'}});await add(page,'목록에서 확인');await expect(unsaved(page,'목록에서 확인')).toBeVisible();
  const before=reads(state);await unsaved(page,'목록에서 확인').getByRole('button',{name:'다시 시도'}).click();
  await expect(row(page,'목록에서 확인')).toHaveAttribute('data-google-task','created-1');expect(reads(state)).toBeGreaterThan(before);
  expect(state.calls.filter(c=>c.action==='create')).toHaveLength(1);
});
test('text typed while the earlier task is still saving stays in the input',async({page})=>{
  const {state}=await setup(page),input=quick(page).locator('[data-quick-input]'),first=state.next('create',{hold:true});await add(page,'제출할 글');await expect.poll(()=>first.claimed).toBe(true);
  await input.fill('후속 입력');first.release();await expect(page.locator('#toast')).toContainText('할 일을 추가');await expect(input).toHaveValue('후속 입력');expect(state.calls.find(c=>c.action==='create').body.title).toBe('제출할 글');
});
