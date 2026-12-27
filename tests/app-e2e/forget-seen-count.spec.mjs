// 잊지 말기 숫자 '새 것만'(사용자 결정 2026-12-21): 메뉴 '홈' 점·숫자와 홈 '잊지 말기 n ›'는 잊지 말기 목록에서 아직 안 본 줄만 센다.
// 목록을 열면(다 그려진 채 보이면) 그때 줄을 모두 본 것으로 서버 화면 기억(view_prefs.forget_seen)에 남기고 숫자는 0 — 줄은 목록에 그대로.
// 본 뒤에 새 줄이 생기면 그 줄만 다시 센다. 새로고침해도(서버 저장) 본 줄은 다시 세지 않는다. 서버는 흉내, 글은 모두 지어낸 것.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {installViewPrefsServer,leftoverDeviceKeys} from './helpers/view-prefs-server.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const uid=n=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const base={workspace_id:'w',kind:'basket',title:null,created_at:'2026-10-06T00:00:00Z',updated_at:'2026-10-06T00:00:00Z',archived_at:null,ai_export_allowed:true,metadata:{},attachments:[]};
const note=(n,over={})=>({...base,id:uid(n),raw_text:`지어낸 업데이트 ${n}`,occurred_at:`2026-10-06T0${n}:30:00Z`,...over});
async function fixture(page,{width,notes}){
  await page.setViewportSize({width,height:900});
  await openHome(page,{beforeLoad:async()=>{
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_my_features',r=>r.fulfill({json:['telegram']}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_todo_candidates',r=>r.fulfill({json:[]}));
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
const mark=page=>page.evaluate(()=>document.getElementById('appView').dataset.homeAsks??null);
const rows=page=>page.locator('#basketView [data-forget-section] .nbx-list [data-nbx-row]');
const go=(page,view)=>page.evaluate(v=>window.KPTURouter.go(v),view);

for(const width of [412,1280]){
  test(`${width}px: 목록 열기 전 2 → 열고 나면 0(줄은 그대로) → 새 줄 하나 생기면 1, 새로고침해도 본 줄은 세지 않는다`,async({page})=>{
    const notes=[note(4),note(6)];
    await fixture(page,{width,notes});
    const prefs=await installViewPrefsServer(page);
    await expect.poll(()=>mark(page)).toBe('2');
    await expect(page.locator('#homeView [data-home-forget-end]')).toHaveAttribute('data-home-forget-end','2');
    await go(page,'basket');
    await expect(rows(page)).toHaveCount(2);
    await expect.poll(()=>mark(page)).toBeNull();
    // 본 기록은 서버 화면 기억에(기기 저장 없음): 본 시각만, 줄 제목·id 없음.
    await expect.poll(()=>prefs.value?.forget_seen?.at||null).toBe('2026-10-06T01:00:00.000Z');
    expect(JSON.stringify(prefs.value.forget_seen)).not.toContain('지어낸');
    expect(await leftoverDeviceKeys(page)).toEqual([]);
    // 홈으로 돌아와도 0(잊지 말기 입구는 숫자 없이 그대로).
    await go(page,'home');
    await expect(page.locator('#homeView [data-home-forget-end]')).toHaveAttribute('data-home-forget-end','0');
    expect(await mark(page)).toBeNull();
    // 본 뒤에 새 줄 하나 → 그 줄만 센다.
    notes.push(note(7,{created_at:'2026-10-06T02:00:00Z'}));
    await go(page,'basket');await expect(rows(page)).toHaveCount(3);
    await go(page,'home');
    await expect.poll(()=>mark(page)).toBeNull(); // 목록에서 이미 봄
    await expect.poll(()=>prefs.value?.forget_seen?.at||null).toBe('2026-10-06T02:00:00.000Z'); // 본 시각은 보인 줄의 가장 늦은 때까지(서버 저장)
    notes.push(note(8,{created_at:'2026-10-06T03:00:00Z'}));
    await page.reload();
    await expect(page.locator('#homeView [data-journal-day]')).toBeVisible();
    await expect.poll(()=>mark(page)).toBe('1');
    await expect(page.locator('#homeView [data-home-forget-end]')).toHaveAttribute('data-home-forget-end','1');
    await go(page,'basket');
    await expect(rows(page)).toHaveCount(4);
    await expect.poll(()=>mark(page)).toBeNull();
  });
}

// 이슈 #5218의 반대쪽: 늦게 끝난 홈 셈이 '방금 본 기록'을 쓰더라도 숫자가 0에 붙들리면 안 된다 — 본 뒤에 생긴 줄은 그 셈에서도, 다음 셈에서도 센다.
for(const width of [412,1280])test(`${width}px: 홈이 세는 중에 목록을 봐도, 본 뒤에 생긴 새 줄은 다시 숫자로 뜬다`,async({page})=>{
  const notes=[note(4),note(6)];
  await fixture(page,{width,notes});
  const prefs=await installViewPrefsServer(page);
  await expect.poll(()=>mark(page)).toBe('2');
  let release;prefs.seenHold=new Promise(r=>{release=r;});const asked=prefs.seenReads||0;
  await go(page,'tasks');await go(page,'home');
  await expect.poll(()=>prefs.seenReads||0).toBeGreaterThan(asked);
  await go(page,'basket');await expect(rows(page)).toHaveCount(2);
  await expect.poll(()=>mark(page)).toBeNull();
  release();prefs.seenHold=null;await expect.poll(()=>prefs.seenAnswers).toBe(prefs.seenReads);
  await page.evaluate(async()=>{for(let i=0;i<20;i++)await new Promise(r=>requestAnimationFrame(r));});
  expect(await mark(page)).toBeNull(); // 늦은 셈은 본 줄을 다시 올리지 않는다
  notes.push(note(8,{created_at:'2026-10-06T03:00:00Z'})); // 본 시각(01:00) 뒤에 생김
  await go(page,'home');
  await expect.poll(()=>mark(page)).toBe('1');
  await expect(page.locator('#homeView [data-home-forget-end]')).toHaveAttribute('data-home-forget-end','1');
});
