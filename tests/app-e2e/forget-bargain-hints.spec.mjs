// FORGETWORK ③-b(요청 #4411, 설계 docs/design/forget-work-repurpose.md 3절): 잊지 말기 '교섭 건에 넣을까요?' 묶음 — 수집한 대화에서 찾은 교섭 날짜 후보(app_bargaining_hints).
// 줄마다 [넣기][아님]. 넣기는 사람이 눌러야만 서버 함수 한 번(화면은 교섭 건 표를 직접 고치지 않음), 찬 칸이면 까닭을 알리고 줄은 그대로.
// 기능(bargaining)이 없으면 읽지도 그리지도 않는다. 서버·글은 모두 지어낸 것, AI 호출 없음.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const NOW='2026-12-16T01:00:00Z';
const U=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`,CASE=U(901),ORG=U(801);
const hint=(n,o={})=>({id:U(n),case_id:CASE,field:'tentative_on',value_day:'2026-12-12',basis:'가상지부 어제 잠정합의 했습니다',origin:'telegram',status:'open',created_at:`2026-12-13T0${n}:00:00Z`,...o});
const FEATURES=['calls','telegram','files','bargaining'];
async function open(page,{width=412,features=FEATURES,rows=[hint(2,{field:'signed_on',value_day:'2026-12-20',basis:'조인식 마쳤습니다'}),hint(1)],apply=()=>({ok:true})}={}){
  await page.setViewportSize({width,height:900});
  const state={rows:structuredClone(rows),patches:[],rpc:[],reads:0,caseWrites:0,apply};
  await openHome(page,{now:NOW,features,beforeLoad:async()=>{
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_bargaining_hints',r=>{
      const req=r.request();
      if(req.method()==='GET'){state.reads++;return r.fulfill({json:state.rows.filter(x=>x.status==='open')});}
      const id=new URL(req.url()).searchParams.get('id').slice(3),b=req.postDataJSON();state.patches.push(b);
      const t=state.rows.find(x=>x.id===id);if(t)Object.assign(t,b);return r.fulfill({json:t?[{id}]:[]});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_bargaining_cases',r=>{
      if(r.request().method()!=='GET'){state.caseWrites++;return r.fulfill({status:403,json:{}});}
      return r.fulfill({json:[{id:CASE,title:'2026 임금교섭',organization_id:ORG}]});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_suborganizations'&&decodeURIComponent(u.search).includes(`id=in.(${ORG})`),r=>r.fulfill({json:[{id:ORG,name:'가상지부'}]}));
    await page.route(u=>u.origin===SB&&/\/rest\/v1\/rpc\/app_bargaining_hint_(apply|undo)$/.test(u.pathname),r=>{
      const name=new URL(r.request().url()).pathname.split('/').pop(),body=r.request().postDataJSON();state.rpc.push([name,body]);
      const out=name.endsWith('apply')?state.apply():{ok:true};
      if(out.ok){const t=state.rows.find(x=>x.id===body.p_id);if(t)t.status=name.endsWith('apply')?'applied':'open';}
      return r.fulfill({json:out});
    });
  }});
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();
  return state;
}
const group=page=>page.locator('#basketView [data-forget-section] [data-nbx-group="bargain"]');
const rows=page=>group(page).locator('.nbx-item');
const watchUndo=page=>page.evaluate(()=>{window.__undoTexts=[];new MutationObserver(l=>{for(const m of l)for(const n of m.addedNodes)if(n.nodeType===1&&n.matches('[data-undo-notice]'))window.__undoTexts.push(n.textContent)}).observe(document.body,{childList:true,subtree:true});});

for(const width of [412,1280])test(`${width}px: 후보 줄은 조직·건·칸·날짜와 근거 한 줄, 버튼은 [넣기][아님] — 열기만으로는 아무것도 넣지 않는다`,async({page})=>{
  const s=await open(page,{width});
  await expect(group(page).locator('> details > summary')).toHaveText('교섭 건에 넣을까요? 2');
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(0)).toContainText('가상지부 · 2026 임금교섭 — 조인 12/20');
  await expect(rows(page).nth(0)).toContainText('근거: "조인식 마쳤습니다" (텔레그램)');
  await expect(rows(page).nth(1)).toContainText('가상지부 · 2026 임금교섭 — 잠정합의 12/12');
  await expect(rows(page).nth(0).locator('[data-nbx-act]')).toHaveText(['넣기','아님']);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  if(process.env.SHOT)await page.screenshot({path:`${process.env.SHOT}-hint-${width}.png`});
  expect(s.rpc).toEqual([]);expect(s.patches).toEqual([]);expect(s.caseWrites).toBe(0);
});

test('[넣기] = 서버 함수 한 번(후보 id만), 줄이 빠지고 되돌리기 알림. [아님] = 상태 칸만 고침. 화면은 교섭 건 표를 직접 고치지 않는다',async({page})=>{
  const s=await open(page);await watchUndo(page);
  await rows(page).nth(1).locator('[data-nbx-act="hint-apply"]').dblclick();
  await expect(rows(page)).toHaveCount(1);
  await expect(group(page).locator('> details > summary')).toHaveText('교섭 건에 넣을까요? 1');
  await expect.poll(()=>page.evaluate(()=>window.__undoTexts.join('|'))).toContain('교섭 건에 넣었어요.되돌리기');
  expect(s.rpc).toEqual([['app_bargaining_hint_apply',{p_id:U(1)}]]);
  await rows(page).nth(0).locator('[data-nbx-act="hint-reject"]').click();
  await expect(group(page)).toHaveCount(0);
  expect(Object.keys(s.patches[0]).sort()).toEqual(['decided_at','status','updated_at']);expect(s.patches[0].status).toBe('rejected');
  expect(s.caseWrites).toBe(0);
});

test('그 칸에 이미 날짜가 있으면 넣지 않고 까닭을 알린다(줄은 그대로)',async({page})=>{
  const s=await open(page,{width:1280,apply:()=>({ok:false,reason:'FILLED'})});
  await rows(page).nth(0).locator('[data-nbx-act="hint-apply"]').click();
  await expect(page.locator('#basketView')).toContainText('그 칸에 이미 날짜가 있어요');
  await expect(rows(page)).toHaveCount(2);
  expect(s.rpc.length).toBe(1);expect(s.caseWrites).toBe(0);
});

test('기능(교섭 건)이 없으면 읽지도 그리지도 않고, 교섭 쪽 파일도 받지 않는다',async({page})=>{
  const got=[];page.on('request',r=>{if(/\/app\/forget-bargain[^/]*$/.test(new URL(r.url()).pathname))got.push(r.url());});
  const s=await open(page,{features:['calls','telegram','files']});
  await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();
  await expect(page.locator('#basketView [data-forget-section] [data-wait]')).toHaveCount(0);
  await expect(group(page)).toHaveCount(0);
  expect(s.reads).toBe(0);expect(got).toEqual([]);
});

test('기능이 있으면 교섭 쪽 파일은 그때 받고, 못 받아도 잊지 말기 목록은 그려진다(이 묶음만 빠짐)',async({page})=>{
  let asked=0;
  await page.route(u=>/\/app\/forget-bargain\.js$/.test(u.pathname),r=>{asked++;return r.abort();});
  const s=await open(page);
  await expect.poll(()=>asked).toBeGreaterThan(0);
  await expect(page.locator('#basketView [data-forget-section] [data-wait]')).toHaveCount(0);
  await expect(group(page)).toHaveCount(0);
  expect(s.reads).toBe(0);expect(s.rpc).toEqual([]);
});
