// HOME-점잊지말기만(2026-11-29 사용자 결정 "이제 잊지 말기 밖에 없어"): 하단바 '홈' 점·PC 메뉴 '홈' 숫자 = 지금 '잊지 말기' 목록의 처리 전 줄 수.
// 홈(home-summary.js)과 목록(forget-list.js)이 같은 셈 함수(inbox-count.js forgetOpenCount)를 쓴다 — 목록에 줄이 없으면 점도 없다.
// 서버는 흉내, 글은 모두 지어낸 것.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const cid=n=>`c0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const uid=n=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const cand=(n,over={})=>({id:cid(n),kind:'request',summary:`가짜 요청 ${n}`,due:null,source_kind:'telegram',source_id:`a0000000-0000-4000-8000-${String(n).padStart(12,'0')}`,source_day:'2026-10-06',evidence:'근거',project_id:null,organization_id:null,status:'open',task_id:null,task_due:null,created_at:`2026-10-06T0${n}:00:00Z`,decided_at:null,...over});
const base={workspace_id:'w',kind:'basket',title:null,created_at:'2026-10-06T00:00:00Z',updated_at:'2026-10-06T00:00:00Z',archived_at:null,ai_export_allowed:true,metadata:{},attachments:[]};
const note=(n,over={})=>({...base,id:uid(n),raw_text:`지어낸 업데이트 ${n}`,occurred_at:`2026-10-06T0${n}:30:00Z`,...over});

async function fixture(page,{width,cands,notes}){
  await page.setViewportSize({width,height:900});
  await openHome(page,{beforeLoad:async()=>{
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_my_features',r=>r.fulfill({json:['telegram']}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_todo_candidates',r=>{
      const req=r.request(),q=new URL(req.url()).searchParams;
      if(req.method()==='PATCH'){
        const id=q.get('id').replace(/^eq\./,''),from=q.get('status').replace(/^eq\./,''),body=req.postDataJSON(),row=cands.find(c=>c.id===id&&c.status===from);
        if(!row)return r.fulfill({json:[]});
        Object.assign(row,body);return r.fulfill({json:[{id,status:row.status,task_id:row.task_id,decided_at:row.decided_at}]});
      }
      let out=cands;const st=q.get('status');
      if(st==='eq.open')out=out.filter(c=>c.status==='open');else if(st?.startsWith('in.'))out=out.filter(c=>c.status!=='open');
      if(q.get('source_kind')==='eq.telegram')out=out.filter(c=>c.source_kind==='telegram');
      return r.fulfill({json:out});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_todo_feedback',r=>r.request().method()==='POST'?r.fulfill({status:201,json:[{id:'e0000000-0000-4000-8000-000000000001'}]}):r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_feed_items',r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_journal_memorable',r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_record_links',r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',r=>{
      const req=r.request(),q=new URL(req.url()).searchParams;
      const pick=n=>(!q.get('kind')||'eq.'+n.kind===q.get('kind'))&&(!q.get('id')||'eq.'+n.id===q.get('id'));
      if(req.method()==='PATCH'){const body=req.postDataJSON(),hit=notes.filter(pick);hit.forEach(n=>Object.assign(n,body));return r.fulfill({json:hit});}
      if(req.method()!=='GET')return r.fulfill({json:[]});
      if(q.get('metadata'))return r.fulfill({json:[]});
      return r.fulfill({json:notes.filter(pick)});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/ai-assist',r=>{
      let body=null;try{body=r.request().postDataJSON();}catch{body=null;}
      if(body?.kind==='journal_memorable')return r.fulfill({json:{ok:true,kind:'journal_memorable',day:body.day,skipped:'fresh'}});
      return r.fallback();
    });
  }});
  await expect(page.locator('#homeView [data-journal-day]')).toBeVisible();
}
const mark=page=>page.evaluate(()=>{
  const app=document.getElementById('appView'),phone=innerWidth<=760;
  const el=phone?document.querySelector('#appView>.mobile-tabs>button[data-view="home"]'):document.querySelector('#appView>.app-nav .sidebar-brand');
  return {attr:app.dataset.homeAsks??null,content:getComputedStyle(el,'::after').content};
});
const rows=page=>page.locator('#basketView [data-forget-section] .nbx-list [data-nbx-row]');
const openList=async page=>{await page.evaluate(()=>window.KPTURouter.go('basket'));await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();};

for(const width of [412,1280]){
  test(`${width}px: 처리한 옛 제안·보류한 글만 있고 잊지 말기 줄 0 → 점·숫자 없음`,async({page})=>{
    const cands=[cand(1,{status:'tasked',decided_at:'2026-10-06T05:00:00Z'}),cand(2,{status:'dismissed',decided_at:'2026-10-06T05:00:00Z'}),cand(3,{status:'done',decided_at:'2026-10-06T05:00:00Z'})];
    await fixture(page,{width,cands,notes:[note(1,{archived_at:'2026-10-06T06:00:00Z'})]});
    await page.waitForLoadState('networkidle');
    expect((await mark(page)).attr).toBeNull();
    expect(['none','normal']).toContain((await mark(page)).content);
    await openList(page);
    await expect(page.locator('#basketView [data-forget-status]')).not.toHaveText(/불러오는|읽는/);
    await expect(rows(page)).toHaveCount(0);
    expect((await mark(page)).attr).toBeNull();
  });

  test(`${width}px: 처리 전 줄 2 → 점(PC '2'), 목록을 열어 보면 숫자는 빠지고 줄은 남는다`,async({page})=>{
    // FORGETWORK(2026-12-14 사용자 결정, 요청 4411): 처리 전 후보(c:)는 세지도 그리지도 않는다 — 줄 2 = 미분류 업데이트 둘.
    const cands=[cand(1),cand(2,{status:'dismissed',decided_at:'2026-10-06T05:00:00Z'})];
    await fixture(page,{width,cands,notes:[note(4),note(6),note(5,{archived_at:'2026-10-06T06:00:00Z'})]});
    await expect.poll(async()=>(await mark(page)).attr).toBe('2');
    expect((await mark(page)).content).toBe(width<=760?'""':width<1024?'"2"':'"잊지 말기 2"'); // UI-색범례(요청 4514): 펼친 PC 메뉴는 숫자 옆에 뜻
    await openList(page);
    await expect(rows(page)).toHaveCount(2);
    // 잊지 말기 숫자 '새 것만'(사용자 결정 2026-12-21): 목록을 열어 본 줄은 숫자에서 빠진다(줄은 목록에 그대로).
    await expect.poll(async()=>(await mark(page)).attr).toBeNull();
    await expect(page.locator(`#basketView [data-nbx-row="c:${cid(1)}"]`)).toHaveCount(0);
    // 업데이트 줄 [이미 함] → 목록에서 빠지고 숫자는 그대로 없음(본 줄만 남음).
    const row=page.locator(`#basketView [data-nbx-row="u:${uid(4)}"]`);
    const done=row.locator('[data-nbx-act="done"]');
    await done.click(); // FORGET-줄단추정리: [이미 함]은 모든 폭에서 줄에 있다
    await expect(row).toHaveCount(0);
    await expect(rows(page)).toHaveCount(1);
    expect((await mark(page)).attr).toBeNull();
  });
}
