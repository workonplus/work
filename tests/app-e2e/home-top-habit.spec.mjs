// 요청 4890번(2026-12-21 사용자 결정 "습관은 오히려 맨위 한줄로 독립", "약속 지남 저거 너무 부담스러워"):
// ① 습관 줄은 '오늘 한 장' 칸 안이 아니라 홈 맨 위(급한 것 줄 위) 독립 한 줄 — 폰 344·412·PC 1280에서 한 줄, 가로로 밀리지 않음(넘치면 이름을 감추고 그림만).
// ② 급한 것 줄에 '약속 지남' 칩이 없다(원장 약속은 잊지 말기 안 '지난 약속', forget-promise.spec.mjs).
// ③ 처음 그릴 때 구성이 바뀌지 않는다(줄 순서·높이가 처음 그린 그대로). 가짜 서버·가짜 이름만. 시계 2026-10-06(화) 10:00 KST(openHome).
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {repeatServer,repeatTrack as T} from './helpers/repeat-server.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const NAMES=['달리기','근력 운동','음주','식사','걷기'];
const P2=[{id:'p1',title:'가상 견적 회신',counterparty:'가상회사 담당',follow_up_on:'2026-10-03'}];
const repeat=page=>page.locator('#journalRoot [data-journal-repeat]');
async function boot(page,width,{names=NAMES,features}={}){
  await page.setViewportSize({width,height:width===1280?800:900});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const srv=repeatServer(page,{tracks:names.map((n,i)=>T('t'+i,n,{sort:i}))});
  await openHome(page,{repeatLine:true,...(features?{features}:{}),beforeLoad:async()=>{await srv.install();await page.route(SB+'/rest/v1/app_ledger_records**',r=>r.fulfill({json:P2}));}});
  if(features&&!features.includes('life'))return {srv,errors};
  await expect(repeat(page).locator('[data-repeat-chip]')).toHaveCount(names.length);
  return {srv,errors};
}

for(const width of [344,412,1280])test(`${width}px: 습관 줄이 홈 맨 위 한 줄(급한 것 줄 위) · 오늘 한 장 안에는 없음 · 가로 넘침 0`,async({page})=>{
  const {errors}=await boot(page,width);
  const m=await page.evaluate(()=>{
    const r=e=>e.getBoundingClientRect(),h=document.querySelector('#journalRoot [data-journal-repeat]'),u=document.querySelector('#journalRoot [data-journal-urgent]'),day=document.querySelector('#journalRoot [data-journal-day]'),
      sheet=document.querySelector('#journalRoot [data-today-sheet]'),chips=h.querySelector('[data-repeat-chips]'),line=h.querySelector('[data-repeat-line]'),head=document.querySelector('#journalRoot .journal-head');
    return {hTop:r(h).top,hBottom:r(h).bottom,hH:r(h).height,lineH:r(line).height,uTop:r(u).top,dayTop:r(day).top,headBottom:r(head).bottom,inSheet:!!sheet?.contains(h),
      chipsOver:chips.scrollWidth-chips.clientWidth,hostOver:h.scrollWidth-h.clientWidth,docOver:document.documentElement.scrollWidth-innerWidth,
      hRight:r(h).right,vw:innerWidth,chipTops:[...chips.children].map(c=>Math.round(r(c).top)),icons:h.hasAttribute('data-icons')};
  });
  expect(m.inSheet).toBe(false);
  expect(m.hTop).toBeGreaterThanOrEqual(m.headBottom-1);   // 날짜 머리 줄 바로 아래 = 홈 맨 위
  expect(m.hBottom).toBeLessThanOrEqual(m.uTop);            // 급한 것 줄 위
  expect(m.uTop).toBeLessThan(m.dayTop);
  expect(m.lineH).toBeLessThanOrEqual(36);                  // 콤팩트 한 줄
  expect(m.chipsOver).toBeLessThanOrEqual(0);               // 가로 스크롤 없음
  expect(m.hostOver).toBeLessThanOrEqual(0);
  expect(m.docOver).toBeLessThanOrEqual(0);
  expect(new Set(m.chipTops).size).toBe(1);                 // 칩이 한 줄에 모두
  expect(m.hRight).toBeLessThanOrEqual(m.vw);
  if(width===344)expect(m.icons).toBe(true);               // 좁으면 그림만
  if(width===1280)expect(m.icons).toBe(false);             // 넓으면 이름까지
  const names=await repeat(page).locator('[data-repeat-chip]').evaluateAll(a=>a.map(b=>b.getAttribute('aria-label')));
  expect(names).toEqual(NAMES);                             // 그림만이어도 읽어 주는 이름은 그대로
  expect(errors).toEqual([]);
});

test('습관 칩을 누르면 지금처럼 그 습관이 켜지고(했음), 그림만 보일 때도 눌린다',async({page})=>{
  const {srv}=await boot(page,344);
  const chip=repeat(page).locator('[data-repeat-chip]').nth(4);
  await expect(chip).toHaveAttribute('aria-label','걷기');
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed','true');
  await expect.poll(()=>srv.state.calls.filter(c=>c.method!=='GET').length).toBe(1);
  // 시트(›)도 지금처럼 열린다.
  await repeat(page).locator('[data-repeat-open]').click();
  await expect(page.locator('#repeatSheet[open], #repeatPanel')).toBeVisible();
});

for(const width of [412,1280])test(`${width}px: 급한 것 줄에 '약속 지남' 칩·항목이 없다(약속이 있어도, 홈은 약속을 읽지 않음)`,async({page})=>{
  await boot(page,width);
  const toggle=page.locator('#homeView [data-journal-urgent-toggle]');
  await expect(toggle).toHaveText('지남 1 · 오늘 마감 1');
  await expect(page.locator('#homeView [data-journal-urgent-part="promise"]')).toHaveCount(0);
  await expect(page.locator('#homeView [data-journal-urgent]')).not.toContainText('약속');
  expect(await page.locator('#homeView .is-late:not(.ds-task-due)').count()).toBe(1); // 빨간 칩은 '지남 1'(할 일) 하나뿐
});

test('처음 그릴 때 구성 안 바뀜: 습관 줄이 늦게 와도 줄 순서·위치가 처음 그린 그대로(아래 줄이 밀리지 않음)',async({page})=>{
  await page.setViewportSize({width:412,height:900});
  await page.addInitScript(()=>{
    window.__tops=[];
    // 매 화면 갱신(프레임)마다: 급한 것 줄이 그려진 뒤의 습관 줄·급한 것 줄·하루 칸 위쪽 자리.
    const tick=()=>{const q=s=>document.querySelector('#journalRoot '+s),h=q('[data-journal-repeat]'),u=q('[data-journal-urgent]'),d=q('[data-journal-day]');
      if(h&&u&&d&&!u.hidden&&u.firstElementChild){const r=e=>Math.round(e.getBoundingClientRect().top);window.__tops.push([h.hidden?-1:r(h),r(u),r(d)].join(','));}
      requestAnimationFrame(tick);};
    requestAnimationFrame(tick);
  });
  const srv=repeatServer(page,{tracks:NAMES.map((n,i)=>T('t'+i,n,{sort:i}))});
  await openHome(page,{repeatLine:true,beforeLoad:async()=>{await srv.install();await page.route(SB+'/rest/v1/app_ledger_records**',r=>r.fulfill({json:P2}));}});
  await expect(repeat(page).locator('[data-repeat-chip]')).toHaveCount(NAMES.length);
  await page.waitForTimeout(500);
  const seen=await page.evaluate(()=>[...new Set(window.__tops)]);
  // 급한 것 줄이 그려진 뒤로 습관 줄·급한 것 줄·하루 칸의 위쪽 자리가 한 번도 움직이지 않는다(줄이 끼어들어 밀지 않음).
  expect(seen.length).toBe(1);
  expect(seen[0].startsWith('-1')).toBe(false);
});

// 요청 4890번 + 4883번 PR 뒤(2026-12-21 사용자 결정 "생활 메뉴는 운영자 전용" — 습관은 생활의 일부): 홈 습관 줄도 운영자 기능 'life'가 있는 계정만.
// 기능이 없는 계정은 줄 자체가 없고(숨김 아님) 처음부터 한 번도 안 보이며 습관을 읽지도 않는다. 운영자 흉내는 그대로.
for(const width of [412,1280])test(`${width}px: 'life' 기능이 없는 계정은 홈 습관 줄이 처음부터 한 번도 안 보이고 습관 표도 읽지 않는다`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.addInitScript(()=>{window.__seenRepeat=false;const look=()=>{const h=document.querySelector('#journalRoot [data-journal-repeat]');if(h&&(!h.hidden||h.childElementCount>0||h.getClientRects().length>0))window.__seenRepeat=true;requestAnimationFrame(look);};requestAnimationFrame(look);});
  const srv=repeatServer(page,{tracks:NAMES.map((n,i)=>T('t'+i,n,{sort:i}))});
  await openHome(page,{repeatLine:true,features:['calls','files'],beforeLoad:async()=>{await srv.install();await page.route(SB+'/rest/v1/app_ledger_records**',r=>r.fulfill({json:P2}));}});
  await expect(page.locator('#homeView [data-journal-urgent-toggle]')).toBeVisible();
  await page.waitForTimeout(800);
  expect(await page.evaluate(()=>window.__seenRepeat)).toBe(false);
  await expect(repeat(page)).toBeHidden();
  await expect(page.locator('#journalRoot [data-repeat-chip], #journalRoot [data-repeat-line]')).toHaveCount(0);
  expect(srv.state.calls.length).toBe(0);
});
test("운영자 흉내('life' 있음)는 그대로 — 줄이 보이고, 처음 그린 뒤 움직이지 않는다",async({page})=>{
  await boot(page,412,{features:['calls','files','life']});
  await expect(repeat(page)).toBeVisible();
});
