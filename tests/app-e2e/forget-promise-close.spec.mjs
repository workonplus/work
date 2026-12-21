// 요청 4905번(2026-12-21 사용자 결정 "지난 약속을 개발툴 통해서만 없앨 수 있는게 좀 불편"): 잊지 말기 '지난 약속' 줄마다 [지킴]·[됐어].
// 누르면 줄이 바로 빠지고(서버 답 전), 서버에는 그 약속 하나의 상태 칸만 '기다림 → 지킴·됐어'로 한 번 보낸다. 성공하면 알림 [되돌리기],
// 실패하면 줄이 제자리로 돌아오고 상태 줄 한 줄. 서버·글은 모두 지어낸 것, AI 호출 없음. 시계 2026-10-06(화) 10:00 KST(openHome).
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const rec=(n,o={})=>({id:`p${n}`,title:`가상 약속 ${n}`,counterparty:`가상회사 ${n}`,follow_up_on:'2026-10-03',...o});

// 가짜 원장 표: GET = 기다리는 약속 목록, PATCH = 상태 칸 바꾸기(주소의 commitment_status=eq.<지금> 조건이 맞을 때만 1줄).
function ledgerServer(page,{rows=[rec(1),rec(2),rec(3)],failPatch=false,hold=false}={}){
  const state=new Map(rows.map(r=>[r.id,'waiting'])),patches=[];
  let release=()=>{};const gate=hold?new Promise(r=>{release=r;}):Promise.resolve();
  const install=()=>page.route(SB+'/rest/v1/app_ledger_records**',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(req.method()==='GET')return route.fulfill({json:rows.filter(r=>state.get(r.id)==='waiting')});
    if(req.method()==='PATCH'){
      const body=req.postDataJSON(),id=(url.searchParams.get('id')||'').replace(/^eq\./,''),from=(url.searchParams.get('commitment_status')||'').replace(/^eq\./,'');
      patches.push({id,from,body,workspace:url.searchParams.get('workspace_id'),kind:url.searchParams.get('kind'),prefer:req.headers()['prefer']||''});
      await gate;
      if(failPatch)return route.fulfill({status:500,json:{message:'x'}});
      if(state.get(id)!==from)return route.fulfill({json:[]});
      state.set(id,body.commitment_status);return route.fulfill({json:[{id}]});
    }
    return route.fulfill({status:405,json:{}});
  });
  return {install,patches,state,release:()=>release()};
}
async function open(page,width,srv){
  await page.setViewportSize({width,height:900});
  await openHome(page,{beforeLoad:()=>srv.install()});
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();
}
const group=page=>page.locator('#basketView [data-forget-section] [data-nbx-group="promise"]');
const rows=page=>group(page).locator('.nbx-item');
const row=(page,n)=>group(page).locator(`[data-nbx-row="g:p${n}"]`);
const undo=page=>page.locator('[data-undo-notice]');

for(const width of [412,1280]){
  test(`${width}px: [지킴] → 줄이 바로 빠지고 상태 칸 하나만 지킴으로, 알림 [되돌리기] → 기다림으로 돌아가 제자리`,async({page})=>{
    const srv=ledgerServer(page,{hold:true});
    await open(page,width,srv);
    await expect(group(page).locator('> details > summary')).toHaveText('지난 약속 3');
    const btn=row(page,2).getByRole('button',{name:'지킴'});
    const box=await btn.boundingBox();
    expect(box.height).toBeGreaterThan(0);
    await btn.click();
    // 서버 답 전에 이미 빠짐(낙관적).
    await expect(row(page,2)).toHaveCount(0);
    await expect(group(page).locator('> details > summary')).toHaveText('지난 약속 2');
    srv.release();
    await expect(undo(page)).toContainText('지킨 약속으로 옮겼어요.');
    expect(srv.patches).toHaveLength(1);
    expect(srv.patches[0]).toMatchObject({id:'p2',from:'waiting',kind:'eq.commitment',body:{commitment_status:'fulfilled'}});
    expect(Object.keys(srv.patches[0].body)).toEqual(['commitment_status']);
    expect(srv.patches[0].workspace).toMatch(/^eq\./);
    expect(srv.patches[0].prefer).toContain('return=representation');
    // 알림이 하단바·화면 밖에 가리지 않는다.
    const nb=await undo(page).boundingBox();
    expect(nb.y+nb.height).toBeLessThanOrEqual(900);
    await undo(page).getByRole('button',{name:'되돌리기'}).click();
    await expect(undo(page)).toContainText('되돌렸어요.');
    expect(srv.patches[1]).toMatchObject({id:'p2',from:'fulfilled',body:{commitment_status:'waiting'}});
    expect(srv.state.get('p2')).toBe('waiting');
    await expect(rows(page).locator('.nbx-body')).toHaveText(['가상 약속 1','가상 약속 2','가상 약속 3']);
    await expect(group(page).locator('> details > summary')).toHaveText('지난 약속 3');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });

  test(`${width}px: [됐어] → 됐어(cancelled)로, 서버가 거절하면 줄이 제자리로 돌아오고 한 줄 안내`,async({page})=>{
    const srv=ledgerServer(page,{failPatch:true});
    await open(page,width,srv);
    await row(page,1).getByRole('button',{name:'됐어'}).click();
    await expect(page.locator('#basketView')).toContainText('바꾸지 못했어요. 다시 눌러 주세요');
    await expect(rows(page).locator('.nbx-body')).toHaveText(['가상 약속 1','가상 약속 2','가상 약속 3']);
    expect(srv.patches[0]).toMatchObject({id:'p1',from:'waiting',body:{commitment_status:'cancelled'}});
    await expect(undo(page)).toHaveCount(0);
    expect(srv.state.get('p1')).toBe('waiting');
  });
}

test('그사이 바뀐 약속(서버가 0줄)은 덮어쓰지 않고 실패로 — 줄 제자리, 되돌리기 알림 없음',async({page})=>{
  const srv=ledgerServer(page);
  await open(page,412,srv);
  srv.state.set('p3','fulfilled'); // 다른 길(AI 자동 정리 등)이 먼저 바꿈
  await row(page,3).getByRole('button',{name:'됐어'}).click();
  await expect(page.locator('#basketView')).toContainText('바꾸지 못했어요. 다시 눌러 주세요');
  await expect(row(page,3)).toHaveCount(1);
  expect(srv.state.get('p3')).toBe('fulfilled');
  await expect(undo(page)).toHaveCount(0);
});

test('6번째 줄이 빈자리를 채운다(5줄 + 그 밖 n건 그대로)',async({page})=>{
  const srv=ledgerServer(page,{rows:Array.from({length:6},(_,i)=>rec(i+1))});
  await open(page,412,srv);
  await expect(rows(page)).toHaveCount(6); // 5줄 + 그 밖 1건
  await row(page,1).getByRole('button',{name:'됐어'}).click();
  await expect(undo(page)).toContainText('기다리지 않기로 했어요.');
  await expect(rows(page)).toHaveCount(5);
  await expect(rows(page).last().locator('.nbx-body')).toHaveText('가상 약속 6');
  await expect(rows(page).last().locator('button')).toHaveText(['지킴','됐어']);
});

test('마지막 한 줄을 [됐어]하면 묶음이 사라지고, 되돌리면 다시 생긴다',async({page})=>{
  const srv=ledgerServer(page,{rows:[rec(9)]});
  await open(page,412,srv);
  await row(page,9).getByRole('button',{name:'됐어'}).click();
  await expect(group(page)).toHaveCount(0);
  await undo(page).getByRole('button',{name:'되돌리기'}).click();
  await expect(group(page)).toHaveCount(1);
  await expect(row(page,9)).toHaveCount(1);
  expect(srv.state.get('p9')).toBe('waiting');
});
