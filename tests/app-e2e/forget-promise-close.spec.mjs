// 요청 4905번(2026-12-21 사용자 결정 "지난 약속을 개발툴 통해서만 없앨 수 있는게 좀 불편"): 잊지 말기 '지난 약속' 줄마다 [지킴]·[됐어].
// 누르면 줄이 바로 빠지고(서버 답 전), 서버 함수 app_ledger_commitment_close를 한 번 부른다(옛 약속 대체됨 + 상태만 바꾼 새 약속, 설계 A3.1).
// 성공하면 알림 [되돌리기](app_ledger_commitment_close_undo(새 약속 id)), 실패하면 줄이 제자리로 돌아오고 상태 줄 한 줄.
// 원장 표를 직접 고치는 요청(PATCH)은 없어야 한다. 서버·글은 모두 지어낸 것, AI 호출 없음. 시계 2026-10-06(화) 10:00 KST(openHome).
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const rec=(n,o={})=>({id:`p${n}`,title:`가상 약속 ${n}`,counterparty:`가상회사 ${n}`,follow_up_on:'2026-10-03',...o});

// 가짜 서버: GET 원장 표 = 기다리는 약속 목록, 닫기 함수 = 기다림·대체 아님일 때만 옛 약속을 대체됨으로 + 새 약속(상태만 바꿈),
// 되돌리기 함수 = 그 새 약속을 폐기하고 옛 약속을 기다림으로. 원장 표 PATCH가 오면 기록해 두고 405(시험이 0건을 확인).
function ledgerServer(page,{rows=[rec(1),rec(2),rec(3)],failClose=false,hold=false}={}){
  const state=new Map(rows.map(r=>[r.id,'waiting'])),made=new Map(),calls=[],patches=[];
  let release=()=>{};const gate=hold?new Promise(r=>{release=r;}):Promise.resolve();let n=0;
  const install=async()=>{
    await page.route(SB+'/rest/v1/app_ledger_records**',async route=>{
      const req=route.request();
      if(req.method()==='GET')return route.fulfill({json:rows.filter(r=>state.get(r.id)==='waiting')});
      patches.push(req.method());return route.fulfill({status:405,json:{}});
    });
    await page.route(SB+'/rest/v1/rpc/app_ledger_commitment_close',async route=>{
      const body=route.request().postDataJSON();calls.push({fn:'close',body});
      await gate;
      if(failClose)return route.fulfill({status:500,json:{message:'x'}});
      if(state.get(body.p_record_id)!=='waiting')return route.fulfill({status:400,json:{code:'55000',message:'LEDGER_CLOSE_CHANGED'}});
      const id=`n${++n}`;state.set(body.p_record_id,'superseded');made.set(id,{old:body.p_record_id,status:body.p_to,validity:'current'});
      return route.fulfill({json:{ok:true,id,ledger_id:'COM-9'+n,replaced:'COM-'+body.p_record_id,status:body.p_to}});
    });
    await page.route(SB+'/rest/v1/rpc/app_ledger_commitment_close_undo',async route=>{
      const body=route.request().postDataJSON();calls.push({fn:'undo',body});
      const m=made.get(body.p_new_id);
      if(!m||m.validity!=='current')return route.fulfill({status:400,json:{code:'55000',message:'LEDGER_CLOSE_UNDO_CHANGED'}});
      m.validity='retired';state.set(m.old,'waiting');
      return route.fulfill({json:{ok:true,id:m.old,restored:'COM-'+m.old,retired:'COM-x'}});
    });
  };
  return {install,calls,patches,state,made,release:()=>release()};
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
  test(`${width}px: [지킴] → 줄이 바로 빠지고 서버 함수로 '대체됨 + 지킴인 새 약속', 알림 [되돌리기] → 기다림으로 돌아가 제자리`,async({page})=>{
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
    expect(srv.calls).toEqual([{fn:'close',body:{p_record_id:'p2',p_to:'fulfilled'}}]);
    expect(srv.made.get('n1')).toMatchObject({old:'p2',status:'fulfilled'});
    // 알림이 하단바·화면 밖에 가리지 않는다.
    const nb=await undo(page).boundingBox();
    expect(nb.y+nb.height).toBeLessThanOrEqual(900);
    await undo(page).getByRole('button',{name:'되돌리기'}).click();
    await expect(undo(page)).toContainText('되돌렸어요.');
    expect(srv.calls[1]).toEqual({fn:'undo',body:{p_new_id:'n1'}});
    expect(srv.state.get('p2')).toBe('waiting');
    expect(srv.made.get('n1').validity).toBe('retired');
    expect(srv.patches).toEqual([]);
    await expect(rows(page).locator('.nbx-body')).toHaveText(['가상 약속 1','가상 약속 2','가상 약속 3']);
    await expect(group(page).locator('> details > summary')).toHaveText('지난 약속 3');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });

  test(`${width}px: [됐어] → 됐어(cancelled)로, 서버가 거절하면 줄이 제자리로 돌아오고 한 줄 안내`,async({page})=>{
    const srv=ledgerServer(page,{failClose:true});
    await open(page,width,srv);
    await row(page,1).getByRole('button',{name:'됐어'}).click();
    await expect(page.locator('#basketView')).toContainText('바꾸지 못했어요. 다시 눌러 주세요');
    await expect(rows(page).locator('.nbx-body')).toHaveText(['가상 약속 1','가상 약속 2','가상 약속 3']);
    expect(srv.calls).toEqual([{fn:'close',body:{p_record_id:'p1',p_to:'cancelled'}}]);
    expect(srv.patches).toEqual([]);
    await expect(undo(page)).toHaveCount(0);
    expect(srv.state.get('p1')).toBe('waiting');
  });
}

test('그사이 바뀐 약속(서버 함수가 거절)은 덮어쓰지 않고 실패로 — 줄 제자리, 되돌리기 알림 없음',async({page})=>{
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
  await expect(rows(page).last().locator('.nbx-acts button')).toHaveText(['지킴','됐어']);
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
  expect(srv.calls.map(c=>c.fn)).toEqual(['close','undo']);
  expect(srv.patches).toEqual([]);
});

test('되돌리기를 서버가 거절하면(그사이 바뀜) 줄은 빠진 채로, 알림에 한 줄 안내',async({page})=>{
  const srv=ledgerServer(page);
  await open(page,412,srv);
  await row(page,2).getByRole('button',{name:'지킴'}).click();
  await expect(undo(page)).toContainText('지킨 약속으로 옮겼어요.');
  srv.made.get('n1').validity='superseded'; // 다른 길이 새 약속을 먼저 바꿈
  await undo(page).getByRole('button',{name:'되돌리기'}).click();
  await expect(undo(page)).toContainText('되돌리지 못했어요. 다시 시도해 주세요.');
  await expect(row(page,2)).toHaveCount(0);
  expect(srv.state.get('p2')).toBe('superseded');
});
