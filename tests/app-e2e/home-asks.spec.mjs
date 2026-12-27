// UI-앱안알림 3단계(docs/design/in-app-notices.md 5절, 사용자 결정 A4·A5):
// - S52-20: '잊지 말기'(처리 안 한 것, 홈 한 줄과 같은 숫자)가 1건 이상이면 폰 하단바 '홈'에 작은 점(숫자 없음), 폴드 펼침·PC 왼쪽 메뉴 '홈' 옆에 옅은 숫자. 0이면 아무것도 없다.
// - 숫자는 홈 한 줄·정리함 한 목록이 이미 센 값(새 읽기 없음). 정리함에서 처리하면 다른 화면에서도 바로 사라진다.
// - 홈 '잊지 말기' 한 줄 오른쪽에 '내일 약속 n'(원장)을 붙이지 않는다(LEDGER-화면에서빼기). 서버는 흉내, 글은 지어낸 것.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
// FORGETWORK(2026-12-14 사용자 결정, 요청 4411): 숫자 재료는 미분류 업데이트(+ 가족 제안) — 업무 제안(후보) 줄은 세지 않는다. 그래서 '처리 안 한 것'은 업데이트 줄로 만든다.
const note=(n,archived_at=null)=>({id:`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`,workspace_id:'w',kind:'basket',title:null,raw_text:`가짜 업데이트 ${n}`,occurred_at:'2026-10-06T00:00:00Z',created_at:'2026-10-06T00:00:00Z',updated_at:'2026-10-06T00:00:00Z',archived_at,ai_export_allowed:true,metadata:{},attachments:[]});

async function fixture(page,{width,notes=[note(1),note(2),note(3,'2026-10-06T00:30:00Z')],promises=[]}={}){
  await page.setViewportSize({width,height:860});
  const ledgerAsked=[];
  await openHome(page,{beforeLoad:async()=>{
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',r=>{
      const q=new URL(r.request().url()).searchParams;
      if(r.request().method()!=='GET'||q.get('metadata')||(q.get('kind')&&q.get('kind')!=='eq.basket'))return r.fulfill({json:[]});
      return r.fulfill({json:notes});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_record_links',r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_my_features',r=>r.fulfill({json:['telegram']}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_ledger_records'&&u.searchParams.get('kind')==='eq.commitment'&&u.searchParams.has('or'),r=>{
      ledgerAsked.push(Object.fromEntries(new URL(r.request().url()).searchParams));return r.fulfill({json:promises});
    });
  }});
  // QUICK-입력정리(2026-11-28): 홈의 잊지 말기 칩은 입력 막대째 지웠다. 숫자는 메뉴 '홈' 표시로만 보인다 — 홈 화면이 그려지면 시작한다.
  await expect(page.locator('#homeView [data-journal-day]')).toBeVisible();
  return {ledgerAsked};
}
const mark=page=>page.evaluate(()=>{
  const app=document.getElementById('appView'),phone=innerWidth<=760;
  const el=phone?document.querySelector('#appView>.mobile-tabs>button[data-view="home"]'):document.querySelector('#appView>.app-nav .sidebar-brand');
  const after=getComputedStyle(el,'::after');
  return {attr:app.dataset.homeAsks??null,content:after.content,w:after.width,bg:after.backgroundColor,color:after.color,
    redBadge:[...document.querySelectorAll('#appView .badge,#appView [class*="bell"]')].length,overflow:document.documentElement.scrollWidth>innerWidth};
});
const warning=page=>page.evaluate(()=>{const p=document.createElement('p');p.style.color='var(--kptu-warning)';document.getElementById('appView').append(p);const c=getComputedStyle(p).color;p.remove();return c});

test('phone (fold folded): a small dot on the bottom bar home, no number',async({page})=>{
  await fixture(page,{width:390});
  await expect.poll(async()=>(await mark(page)).attr).toBe('2');
  await page.evaluate(()=>window.KPTURouter.go('calendar'));
  const m=await mark(page);
  expect(m).toMatchObject({attr:'2',content:'""',w:'6px',redBadge:0,overflow:false});
  expect(m.bg).toBe(await warning(page));
});
for(const width of [900,1280])test(`${width}px: a faint number beside the menu home`,async({page})=>{
  await fixture(page,{width});
  // 숫자는 다 센 뒤에 붙는다(서버 읽기 여러 개). 그 숫자가 붙은 다음 잰다 — 첫 그림 직후 재면 아직 셈 전이라 간헐로 비어 있었다.
  await expect.poll(async()=>(await mark(page)).attr).toBe('2');
  await page.evaluate(()=>window.KPTURouter.go('calendar'));
  const m=await mark(page);
  // UI-색범례(요청 4514): 펼친 PC 메뉴는 숫자 옆에 뜻('잊지 말기 2'), 그림만 보이는 좁은 칸(1023px 이하)은 숫자만 — 뜻은 읽어 주는 이름·말풍선(legend-and-titles.spec.mjs).
  expect(m).toMatchObject({attr:'2',content:width<1024?'"2"':'"잊지 말기 2"',redBadge:0,overflow:false});
  expect(m.color).toBe(await warning(page));
  const box=await page.locator('#appView>.app-nav .sidebar-brand').boundingBox();
  expect(box.width).toBeLessThanOrEqual(width<1024?72:160); // UI-폴드메뉴이름: 좁은 칸 72px
});
for(const width of [390,1280])test(`${width}px: nothing to handle → no mark`,async({page})=>{
  await fixture(page,{width,notes:[note(3,'2026-10-06T00:30:00Z')]});
  await page.waitForLoadState('networkidle'); // 셈 읽기가 다 끝난 뒤(흉내 낸 서버라 금방)
  await expect(page.locator('#homeView [data-home-quick],#homeView [data-home-summary]')).toHaveCount(0);
  const m=await mark(page);
  expect(m.attr).toBeNull();expect(['none','normal']).toContain(m.content);
});
test('handling a row in the 정리함 updates the mark without a new count read',async({page})=>{
  const notes=[note(1)];
  await fixture(page,{width:1280,notes});
  await expect.poll(async()=>(await mark(page)).attr).toBe('1');
  // 서버 쪽에서 처리된 것처럼 바꾼 뒤 정리함을 연다(정리함 목록이 센 값으로 바로 맞춘다).
  notes[0]={...notes[0],archived_at:'2026-10-06T00:30:00Z'};
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await expect.poll(async()=>(await mark(page)).attr).toBeNull();
});
// LEDGER-화면에서빼기(2026-11-25 사용자 결정): 원장 약속이 있어도 홈에 '내일 약속 n ›'(원장으로) 줄을 붙이지 않고 원장을 읽지도 않는다.
test('tomorrow promises are never shown on home (ledger has no screen)',async({page})=>{
  const {ledgerAsked}=await fixture(page,{width:390,promises:[{id:'p1'},{id:'p2'}]});
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#homeView [data-home-summary-promises]')).toHaveCount(0);
  await expect(page.locator('#homeView')).not.toContainText('내일 약속');
  await expect(page.locator('#homeView')).not.toContainText('새로 기록된 약속');
  expect(ledgerAsked).toEqual([]);
});
test('no tomorrow promise → nothing appended',async({page})=>{
  await fixture(page,{width:1280});
  await expect.poll(async()=>(await mark(page)).attr).toBe('2');
  await expect(page.locator('#homeView [data-home-summary-promises]')).toHaveCount(0);
  await expect(page.locator('#homeView')).not.toContainText('내일 약속');
});
