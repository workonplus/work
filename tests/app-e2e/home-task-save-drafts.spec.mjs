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
test('quick task unknown negative pure read never permits another create',async({page})=>{
  const {state}=await setup(page),q=quick(page);await q.locator('[data-quick-input]').fill('불명 초안');state.next('create',{status:503,apply:false,response:{message:'unknown task reply'}});await q.locator('[data-quick-input]').press('Enter');await expect(q.locator('[data-quick-status]')).toContainText('unknown task reply');await q.getByRole('button',{name:'할 일 목록에서 확인',exact:true}).click();await expect(q.locator('[data-quick-status]')).toContainText('찾지 못');await q.locator('[data-quick-input]').fill('새 제목');await q.locator('[data-quick-input]').press('Enter');expect(state.calls.filter(c=>c.action==='create')).toHaveLength(1);expect(state.calls.find(c=>c.action==='tasks').query.pending_scope).toBe('all');expect(state.calls.filter(c=>c.action==='link'||c.action==='update')).toHaveLength(0);
});
test('quick task unknown uses explicit existing identity and exact link GET before continuing',async({page})=>{
  const {state}=await setup(page),q=quick(page);await q.locator('[data-quick-input]').fill('목록에서 확인');state.next('create',{status:503,apply:true,response:{message:'reply lost'}});await q.locator('[data-quick-input]').press('Enter');await expect(q.locator('[data-quick-status]')).toContainText('reply lost');await q.getByRole('button',{name:'할 일 목록에서 확인',exact:true}).click();await q.getByRole('button',{name:'목록에서 확인 · 이 항목 사용',exact:true}).click();await expect(q.locator('[data-quick-status]')).toContainText('선택한 기존');await q.locator('[data-quick-input]').press('Enter');await expect(q.locator('[data-quick-input]')).toHaveValue('');expect(state.calls.filter(c=>c.action==='create')).toHaveLength(1);expect(state.calls.some(c=>c.action==='links'&&c.query.task_id==='created-1')).toBe(true);
});
test('full quick task success preserves text added after its submitted snapshot',async({page})=>{
  const {state}=await setup(page),q=quick(page);await q.locator('[data-quick-input]').fill('제출할 글');const first=state.next('create',{hold:true});await q.locator('[data-quick-input]').press('Enter');await expect.poll(()=>first.claimed).toBe(true);await q.locator('[data-quick-input]').evaluate(input=>{input.value='후속 입력';input.dispatchEvent(new Event('input',{bubbles:true}))});first.release();await expect(page.locator('#toast')).toContainText('할 일을 추가');await expect(q.locator('[data-quick-input]')).toHaveValue('후속 입력');expect(state.calls.find(c=>c.action==='create').body.title).toBe('제출할 글');
});

