// 요청 4890번(2026-12-21 사용자 결정 "약속 지남 저거 너무 부담스러워 / 잊지 말기 안으로"): 홈 맨 위 급한 것 줄의 '약속 지남 n'이
// 잊지 말기 목록 안 한 묶음 '지난 약속 n'이 됐다 — 한 줄씩 확인일·제목·상대, 5줄까지 + '그 밖 n건', 보기만, 빨간 강조 없음, 잊지 말기 숫자에 안 센다.
// 서버·글은 모두 지어낸 것, AI 호출 없음. 시계 2026-10-06(화) 10:00 KST(openHome).
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const rec=(n,o={})=>({id:`p${n}`,title:`가상 약속 ${n}`,counterparty:`가상회사 ${n}`,follow_up_on:'2026-10-03',...o});
const ledger=(rows,state)=>page=>page.route(SB+'/rest/v1/app_ledger_records**',r=>{if(state)state.reads++;return rows==='fail'?r.fulfill({status:500,json:{message:'x'}}):r.fulfill({json:rows});});
async function open(page,{width=412,rows=[rec(1),rec(2,{counterparty:'',follow_up_on:'2026-10-05'})]}={}){
  await page.setViewportSize({width,height:900});
  const state={reads:0};
  await openHome(page,{beforeLoad:()=>ledger(rows,state)(page)});
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();
  return state;
}
const group=page=>page.locator('#basketView [data-forget-section] [data-nbx-group="promise"]');
const rows=page=>group(page).locator('.nbx-item');

for(const width of [412,1280])test(`${width}px: 잊지 말기 안 '지난 약속 n' 묶음 — 한 줄씩 확인일·제목·상대, 보기만, 빨간 강조 없음`,async({page})=>{
  await open(page,{width});
  const head=group(page).locator('> details > summary');
  await expect(head).toHaveText('지난 약속 2');
  await expect(group(page).locator('details')).toHaveJSProperty('open',true);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(0).locator('.nbx-body')).toHaveText('가상 약속 1');
  await expect(rows(page).nth(0).locator('.nbx-meta')).toHaveText('10-03(3일 지남) · 가상회사 1');
  await expect(rows(page).nth(1).locator('.nbx-meta')).toHaveText('10-05(1일 지남)');
  // 요청 4905번: 줄 오른쪽 버튼은 [지킴][됐어] 두 개뿐(⋯ 없음). 2026-12-25 사용자 결정으로 줄 글을 누르면 약속 이력(ledger-promise-history.spec.mjs) — '이력 ›' 같은 글자·표시는 없다.
  await expect(rows(page).nth(0).locator('.nbx-acts button')).toHaveText(['지킴','됐어']);await expect(rows(page).nth(0).locator('.nbx-open-mark')).toHaveCount(0);
  await expect(group(page).locator('[data-forget-more],.nbx-more')).toHaveCount(0);
  // 빨간 강조 없음: 머리·줄 글자색이 위험(빨강) 색이 아니라 다른 묶음(기다리는 것·업무 묶음)과 같은 톤 변수다.
  const colors=await page.evaluate(()=>{const g=document.querySelector('#basketView [data-nbx-group="promise"]'),danger=getComputedStyle(document.documentElement).getPropertyValue('--kptu-danger').trim();const c=e=>getComputedStyle(e).color;return {danger:danger,head:c(g.querySelector('summary')),body:c(g.querySelector('.nbx-body')),meta:c(g.querySelector('.nbx-meta')),rowBg:getComputedStyle(g.querySelector('.nbx-item')).backgroundColor,headBg:getComputedStyle(g.querySelector('summary')).backgroundColor}});
  const probe=await page.evaluate(()=>{const s=document.createElement('span');s.style.color='var(--kptu-danger)';document.body.append(s);const v=getComputedStyle(s).color;s.remove();return v;});
  expect(colors.head).not.toBe(probe);expect(colors.body).not.toBe(probe);expect(colors.meta).not.toBe(probe);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  // 접으면 줄이 숨고 머리만 남는다.
  await head.click();await expect(group(page).locator('details')).toHaveJSProperty('open',false);
});

test('줄은 5줄까지, 나머지는 그 밖 n건(머리 숫자는 전체)',async({page})=>{
  await open(page,{rows:Array.from({length:7},(_,i)=>rec(i+1,{follow_up_on:'2026-10-01'}))});
  await expect(group(page).locator('> details > summary')).toHaveText('지난 약속 7');
  await expect(rows(page)).toHaveCount(6);
  await expect(rows(page).nth(4)).toContainText('가상 약속 5');
  await expect(rows(page).nth(5)).toHaveText('그 밖 2건');
  await expect(rows(page).nth(5).locator('button')).toHaveCount(0);
});

test('잊지 말기 숫자(홈 메뉴 숫자·입구 줄)에는 세지 않는다 · 약속이 없거나 못 읽으면 묶음이 없다',async({page})=>{
  // 약속만 있고 다른 줄이 없는 상태에서도 홈 입구 줄은 '잊지 말기'(숫자 없음).
  await open(page);
  await expect(group(page)).toHaveCount(1);
  expect(await page.evaluate(()=>document.querySelector('#appView').dataset.homeAsks||'')).toBe('');
  await page.evaluate(()=>window.KPTURouter.go('home'));
  await expect(page.locator('#homeView [data-home-forget-end]')).toHaveAttribute('data-home-forget-end','0');
});
test('약속이 없으면 묶음 자체가 없다',async({page})=>{
  await open(page,{rows:[]});
  await expect(group(page)).toHaveCount(0);
});
// 기능 점검 12/28: 못 읽은 것을 '없음'으로 말하지 않는다 — 맨 위 한 줄 '불러오지 못했습니다 · 약속 [다시]'. [다시]로 읽히면 줄이 사라지고 묶음이 나온다.
for(const width of [412,1280])test(`${width}px: 약속을 못 읽으면 '없음'이 아니라 못 읽었다고 알리고 [다시]로 다시 읽는다`,async({page})=>{
  await page.setViewportSize({width,height:900});
  let fail=true;
  await openHome(page,{beforeLoad:()=>page.route(SB+'/rest/v1/app_ledger_records**',r=>fail?r.fulfill({status:500,json:{message:'x'}}):r.fulfill({json:[rec(1)]}))});
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  const section=page.locator('#basketView [data-forget-section]'),line=section.locator('[data-forget-fail]');
  await expect(line).toBeVisible();
  await expect(line.locator('[data-wait-fail]')).toContainText('약속');
  await expect(group(page)).toHaveCount(0);
  await expect(section.locator('[data-forget-empty]')).toHaveCount(0);
  await expect(line.getByRole('button',{name:'다시',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  // 또 실패하면 줄이 그대로 남는다
  const refused=page.waitForResponse(r=>r.url().includes('/app_ledger_records')&&r.status()===500);
  await line.getByRole('button',{name:'다시',exact:true}).click();
  await refused;await page.evaluate(()=>KPTURuntime.quiet()); // 이 다시 읽기가 다 끝난 뒤에 풀어 준다 — 가는 중에 풀면 그 읽기가 되어 [다시] 줄이 스스로 사라진다
  await expect(line.getByRole('button',{name:'다시',exact:true})).toBeEnabled();
  await expect(group(page)).toHaveCount(0);
  fail=false;
  await line.getByRole('button',{name:'다시',exact:true}).click();
  await expect(group(page)).toHaveCount(1);
  await expect(line).toHaveCount(0);
});

test('처음 그릴 때 구성이 바뀌지 않는다: 약속 읽기가 늦어도 묶음이 끼어들지 않고 다 받은 뒤 한 번에 그린다',async({page})=>{
  await page.setViewportSize({width:412,height:900});
  let release;const gate=new Promise(r=>{release=r;});
  await openHome(page,{beforeLoad:()=>page.route(SB+'/rest/v1/app_ledger_records**',async r=>{await gate;return r.fulfill({json:[rec(1)]});})});
  await page.evaluate(()=>{window.__seen=[];const look=()=>{const h=document.querySelector('#basketView [data-forget-section]');if(!h)return;const g=!!h.querySelector('[data-nbx-group="promise"]'),w=!!h.querySelector('[data-forget-empty]');window.__seen.push(`${g?'G':''}${w?'E':''}`);};new MutationObserver(look).observe(document.body,{childList:true,subtree:true,characterData:true});window.KPTURouter.go('basket');});
  await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();
  // 기다리는 동안 '없음' 안내문(빈 목록)을 먼저 그리지 않는다.
  await page.waitForTimeout(400);
  await expect(page.locator('#basketView [data-forget-empty]')).toHaveCount(0);
  release();
  await expect(group(page)).toHaveCount(1);
  const seen=await page.evaluate(()=>window.__seen);
  expect(seen.some(x=>x.includes('E'))).toBe(false);
});
