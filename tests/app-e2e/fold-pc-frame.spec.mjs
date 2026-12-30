// UI-폴드PC틀(2026-10-30 사용자 시안 A): 폴드 펼침(884)·좁은 노트북 창(900)도 PC 틀이다. 화면 기준은 둘(≤760 폰 / ≥761 PC 틀).
// 761~1023px의 옛 셸(위쪽 한 줄 메뉴 + ☰)은 코드째 없다. 왼쪽 메뉴는 그림만 보이는 좁은 칸이고, 위쪽 줄 맨 왼쪽 버튼을 누르면 이름까지 펼친다.
// 위쪽 얇은 줄(‹ › · 지금 위치 · 검색 · + 추가 · 계정)도 PC와 같다. 모든 메뉴가 열리고 가로 넘침이 없다. 이름은 모두 합성 값.
import {appOrigin} from './helpers/test-origin.mjs';
import {test,expect} from '@playwright/test';
import { openSignedIn } from './helpers/session-login.mjs';
import {openProfileRow} from './helpers/shell-navigation.mjs';
const app=`${appOrigin}/app/`;
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
async function open(page,url=app+'?view=home'){
  const user={id:'fold-qa',email:'fold-qa@example.org'};
  await page.route(`${SB}/**`,route=>{
    const p=new URL(route.request().url()).pathname;
    const ok=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
    if(p==='/auth/v1/token')return ok({access_token:'fold-qa-access',refresh_token:'fold-qa-refresh',expires_at:Math.floor(Date.now()/1000)+3600,user});
    if(p==='/auth/v1/user')return ok(user);
    if(p==='/rest/v1/app_workspace_members')return ok([{workspace_id:'fold-workspace',role:'owner',workspace:{id:'fold-workspace',name:'QA',slug:'kptu-work'}}]);
    if(p==='/functions/v1/google-calendar')return ok({connected:false,calendars:[],events:[]});
    if(p==='/functions/v1/google-tasks')return ok({connected:false,tasks:[]});
    // MULTI-처음쓰는사람 ④: 운영자 계정 — 통화·텔레그램·파일·아스날·News 메뉴가 있다(모든 메뉴가 열리는지 보는 시험).
    if(p==='/rest/v1/rpc/app_my_features')return ok(['arsenal','calls','files','outside','telegram']);
    if(p.startsWith('/rest/v1/'))return ok([]);
    return ok({});
  });
  await openSignedIn(page, url, user.email);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});
}
const nav=page=>page.locator('#appView>.app-nav');
const toggle=page=>page.locator('#appView>.app-topline [data-nav-toggle]');
const overflow=page=>page.evaluate(()=>{
  const w=innerWidth,root=document.documentElement;
  if(root.scrollWidth<=w)return null;
  const name=e=>e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+(typeof e.className==='string'&&e.className?'.'+e.className.trim().split(/\s+/).slice(0,2).join('.'):'');
  return `scrollWidth ${root.scrollWidth} > ${w}; `+[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.right>w+1&&getComputedStyle(e).position!=='fixed'}).slice(0,4).map(name).join(', ');
});
// [이름, 왼쪽 메뉴 안 버튼, 라우터 화면 이름, 노트 쪽인가]. 할 일·일기는 [일정] 아래 작은 메뉴(좁은 칸에서는 작은 그림).
const MENU=[
  ['홈','.sidebar-brand','home'],
  // NAV-잊지말기메뉴뺌(2026-11-30): [잊지 말기]는 메뉴 칸이 아니다(홈 줄로만).
  ['달력','.nav-btn[data-view="calendar"]','calendar'],
  ['할 일','.nav-sub-btn[data-view="tasks"]','tasks',false,true],
  ['일기','.nav-sub-btn[data-view="diary"]','diary',false,true],
  ['노트','.nav-btn[data-basket-kind-nav="note"]','basket',true],
  // NAV-파일·읽기합침(2026-11-29): [파일] 아래 하위 줄 [업무 자료], [읽기] 아래 [읽을 거리]·[저장한 글]·[아스날], 통화·텔레그램 소식은 계정 메뉴 안(아래).
  ['파일','.nav-btn[data-menu-id="files"]','library'], // FILETAB: [파일]을 누르면 첫 탭 [업무 자료](첫 하위 줄은 머리와 같은 화면이라 좁은 메뉴에서 보이지 않음 — 머리가 그 길)
  ['드라이브','.nav-sub-btn:is([data-view="files"],[data-goto="files"])','files',false,true],
  ['조직·사업','.nav-btn[data-view="team"]','team'], // NAV-조직사업합침: 조직 관리·사업 관리 한 메뉴(맨 앞 [조직 관리] 탭)
  // MENU125(2026-12-17 사용자 결정): [사진]은 [파일] 아래 줄, 읽기 줄들은 [노트] 아래 — 칸 머리 [노트]는 노트 화면이라 [읽을 거리] 줄이 좁은 메뉴에도 보인다.
  ['사진','.nav-sub-btn[data-view="photos"]','photos',false,true],
  ['읽을 거리','.nav-sub-btn[data-read-bar-item="feed"]','recs',false,true],
  // RLN1(2026-12-10 사용자 결정, 요청 4014): [노트] 아래 줄 = 아래 막대 6칸. 아스날은 제목 고르기.
  ['저장한 글','.nav-sub-btn[data-read-bar-item="saved"]','reading',false,true],
  // MENU125b: 노트 화면의 보기 셋(보드·달력·밑줄·메모)도 [노트] 아래 줄.
  ['보드','.nav-sub-btn[data-read-bar-item="board"]','basket',true,true],
  ['노트 달력','.nav-sub-btn[data-read-bar-item="calendar"]','basket',true,true],
  ['밑줄·댓글','.nav-sub-btn[data-read-bar-item="marks"]','basket',true,true]
];
// UI-폴드메뉴이름: 좁은 칸 양 끝 폭(761·1023)도 본다.
const SIZES=[{width:884,height:1104,rail:true},{width:1104,height:884,rail:false},{width:900,height:800,rail:true},{width:761,height:900,rail:true},{width:1023,height:768,rail:true}];

for(const size of SIZES)test(`${size.width}×${size.height}: PC 틀 — 모든 메뉴가 열리고 가로 넘침이 없다`,async({page})=>{
  test.setTimeout(180000);
  await page.setViewportSize({width:size.width,height:size.height});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await open(page);
  // 폰 하단 탭·폰 머리줄·☰는 없다. 왼쪽 세로 메뉴와 위쪽 얇은 줄이 있다.
  await expect(page.locator('.mobile-tabs')).toBeHidden();
  await expect(page.locator('.mobile-shell-header')).toBeHidden();
  await expect(page.locator('#mobileMenuOpen')).toHaveCount(0);
  await expect(nav(page)).toBeVisible();
  const topline=page.locator('#appView>.app-topline');
  await expect(topline).toBeVisible();
  for(const sel of ['[data-nav-toggle]','[data-history-step="back"]','[data-history-step="forward"]','[data-topline-where]','[data-quick-add]','[data-account-open]'])await expect(topline.locator(sel)).toBeVisible();
  const n=await nav(page).boundingBox(),t=await topline.boundingBox();
  expect(n.height).toBeGreaterThan(n.width);
  expect(t.x).toBeGreaterThanOrEqual(n.x+n.width);
  if(size.rail){expect(n.width,'좁은 메뉴 폭').toBeGreaterThanOrEqual(68);expect(n.width,'좁은 메뉴 폭').toBeLessThanOrEqual(76)}else expect(n.width).toBeGreaterThan(120);
  const bad=[];
  for(const [name,sel,view,note,sub] of MENU){
    const button=nav(page).locator(sel).first();
    // LOOK-다섯가지 ⑤(2026-12-28): 좁은 메뉴는 묶음만 — 칸 머리를 누르면 화면은 그대로 두고 그 아래가 펼쳐지고, 펼친 줄을 눌러 간다.
    const head=size.rail?await button.evaluate(el=>{const h=el.matches('.nav-btn')?el:el.closest('.nav-sub')?.previousElementSibling;return h?.nextElementSibling?.classList.contains('nav-sub')?h.dataset.menuId:''}):'';
    if(head){
      const h=nav(page).locator(`.nav-btn[data-menu-id="${head}"]`),rows=h.locator('xpath=following-sibling::*[1]'),was=await page.evaluate(()=>window.KPTURouter?.current);
      if(await h.getAttribute('aria-expanded')==='false')await h.click();
      await expect(rows,name).toBeVisible();expect(await page.evaluate(()=>window.KPTURouter?.current),name+' 펼치기만').toBe(was);
      await (sub?button:rows.locator('.nav-sub-btn:visible').first()).click();
    }else{await expect(button,name).toBeVisible();await button.click();}
    await expect.poll(()=>page.evaluate(()=>window.KPTURouter?.current),{message:name}).toBe(view);
    if(view==='basket')await expect(page.locator('#basketView'),name).toHaveAttribute('data-kind',note?'note':'memo');
    await expect(page.locator(`#${view}View`),name).toBeVisible();
    // 고르면 펼친 이름은 접힌다.
    await expect(page.locator('#appView'),name).not.toHaveClass(/nav-open/);
    await page.waitForTimeout(150);
    const o=await overflow(page);if(o)bad.push(`${name}: ${o}`);
  }
  // NAV-프로필안수집: 통화·텔레그램 소식은 위쪽 줄 [계정 ▾] → [내 프로필] 화면 안 '소식' 묶음 줄.
  for(const [name,view] of [['통화','calls'],['텔레그램 소식','telegram']]){
    await openProfileRow(page,view);
    await expect.poll(()=>page.evaluate(()=>window.KPTURouter?.current),{message:name}).toBe(view);
    await expect(page.locator(`#${view}View`),name).toBeVisible();
    await page.waitForTimeout(150);
    const o=await overflow(page);if(o)bad.push(`${name}: ${o}`);
  }
  // 내 프로필은 위쪽 줄 [계정 ▾] 안.
  await topline.locator('[data-account-open]').click();
  await page.locator('[data-profile-open]:visible').first().click();
  await expect(page.locator('#profileView')).toBeVisible();
  const o=await overflow(page);if(o)bad.push(`내 프로필: ${o}`);
  expect(bad,bad.join('\n')).toEqual([]);
  expect(errors,errors.join('\n')).toEqual([]);
});

for(const size of SIZES.filter(s=>s.rail))test(`${size.width}×${size.height}: 좁은 메뉴 펼치기·접기, 펼친 상태에서 [+ 추가] 창이 가려지지 않는다`,async({page})=>{
  await page.setViewportSize({width:size.width,height:size.height});
  await open(page);
  const view=page.locator('#appView'),calendar=nav(page).locator('.nav-btn[data-view="calendar"]');
  // 접힌 칸(UI-폴드메뉴이름): 그림 아래 작은 이름이 보인다(버튼 이름도 그대로).
  await expect(calendar.locator('.nav-ico')).toBeVisible();
  await expect(calendar.locator('.nav-label')).toBeVisible();
  const ico=await calendar.locator('.nav-ico').boundingBox(),lab=await calendar.locator('.nav-label').boundingBox();
  expect(lab.y,'이름은 그림 아래').toBeGreaterThanOrEqual(ico.y+ico.height-1);
  await expect(calendar).toHaveAccessibleName('일정');
  // LOOK-다섯가지 ⑤: 접힌 칸은 묶음만. [일정]을 누르면 화면은 홈 그대로 그 아래 달력·할 일이 작은 그림과 이름으로 펼쳐지고, 다시 누르면 접힌다.
  // HOME-업무일지홈: 업무일지는 홈이라 [일정] 아래에 없다.
  await expect(nav(page).locator('.nav-sub-btn[data-view="journal"]')).toHaveCount(0);
  const rows=nav(page).locator('.nav-sub[aria-label="일정"]');
  await expect(nav(page).locator('.nav-sub:visible')).toHaveCount(0);
  await calendar.click();
  for(const sel of ['[data-goto="calendar"]','[data-view="tasks"]'])await expect(rows.locator(`${sel} .nav-ico`)).toBeVisible();
  await expect(nav(page).locator('.nav-sub:visible')).toHaveCount(1);await expect(page.locator('#homeView')).toBeVisible();
  await calendar.click();await expect(rows).toBeHidden();
  await expect(nav(page).locator('.nav-home-mid')).toBeHidden();
  await expect(toggle(page)).toHaveAttribute('aria-expanded','false');
  await expect(toggle(page)).toHaveAccessibleName('메뉴 이름 펼치기');
  // 펼치기: 이름과 [일정] 아래 작은 메뉴가 보이고, 본문 칸 폭은 그대로(본문 위에 겹침).
  const before=await page.locator('#homeView').boundingBox();
  await toggle(page).click();
  await expect(view).toHaveClass(/nav-open/);
  await expect(toggle(page)).toHaveAttribute('aria-expanded','true');
  expect((await nav(page).boundingBox()).width).toBeGreaterThanOrEqual(180);
  expect((await calendar.locator('.nav-label').boundingBox()).width).toBeGreaterThan(10);
  await expect(nav(page).locator('.nav-sub[aria-label="일정"] [data-goto="calendar"]')).toBeVisible();
  expect((await nav(page).locator('.nav-sub-btn[data-view="tasks"] .nav-label').boundingBox()).width).toBeGreaterThan(10);
  const after=await page.locator('#homeView').boundingBox();
  expect(Math.abs(after.x-before.x)).toBeLessThan(1);expect(Math.abs(after.width-before.width)).toBeLessThan(1);
  // Esc로 접히고 초점은 그 버튼으로.
  await page.keyboard.press('Escape');
  await expect(view).not.toHaveClass(/nav-open/);
  await expect(toggle(page)).toBeFocused();
  // 펼친 채 [+ 추가]를 누르면 이름이 접히고, 열린 작은 창은 화면 안에 다 보이며 메뉴에 가려지지 않는다.
  await toggle(page).click();await expect(view).toHaveClass(/nav-open/);
  const add=page.locator('#appView>.app-topline [data-quick-add]');
  await add.click();
  await expect(view).not.toHaveClass(/nav-open/);
  await expect(add).toHaveAttribute('aria-expanded','true');
  const panel=page.locator('#toplineAddMenu');await expect(panel).toBeVisible();
  const covered=await panel.evaluate(panel=>{
    const r=panel.getBoundingClientRect();
    if(r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight)return 'outside '+JSON.stringify(r);
    for(const b of panel.querySelectorAll('button')){const q=b.getBoundingClientRect(),hit=document.elementFromPoint(q.left+q.width/2,q.top+q.height/2);if(!b.contains(hit))return b.textContent+' covered by '+(hit?.tagName||'none')+'.'+(hit?.className||'')}
    return null;
  });
  expect(covered).toBeNull();
  await page.keyboard.press('Escape');
  // 바깥(본문)을 누르면 접힌다.
  await toggle(page).click();await expect(view).toHaveClass(/nav-open/);
  await page.locator('#homeView').click({position:{x:Math.max(5,after.width-20),y:10}});
  await expect(view).not.toHaveClass(/nav-open/);
});

// UI-폴드메뉴이름(2026-11-10 사용자 결정): 761·884·900·1023px 접힌 칸의 모든 메뉴 이름(운영자 전용 포함, 보이는 것 전부)이
// 그림 아래에 잘림·말줄임 없이 보이고, 긴 이름(텔레그램 소식·브리핑 룸)은 두 줄까지. 메뉴 칸 밖으로 넘치지 않는다.
for(const width of [761,884,900,1023])test(`${width}px: 좁은 칸 메뉴 이름이 그림 아래에 잘림 없이 보인다`,async({page})=>{
  await page.setViewportSize({width,height:1000});
  await open(page);
  const rows=[];
  // LOOK-다섯가지 ⑤: 묶음을 하나씩 펼치며 보이는 이름을 모두 잰다.
  for(const id of ['',...await nav(page).locator('.nav-btn[data-menu-id][aria-expanded="false"]').evaluateAll(xs=>xs.map(x=>x.dataset.menuId))]){
  if(id)await nav(page).locator(`.nav-btn[data-menu-id="${id}"]`).click();
  rows.push(...await nav(page).evaluate(nav=>{
    const navBox=nav.getBoundingClientRect();
    return [...nav.querySelectorAll('.sidebar-brand,.nav-btn,.nav-sub-btn')].filter(b=>b.getClientRects().length&&getComputedStyle(b).display!=='none').map(b=>{
      const label=b.querySelector('.nav-label')||b.querySelector('.sidebar-brand>span'),ico=b.querySelector('.nav-ico,img');
      const l=label?.getBoundingClientRect(),i=ico?.getBoundingClientRect(),bb=b.getBoundingClientRect(),lh=label?parseFloat(getComputedStyle(label).lineHeight):0;
      return {name:(label?.textContent||b.textContent).trim(),has:!!label,w:l?.width||0,lines:l&&lh?Math.round(l.height/lh):0,
        below:!!(l&&i&&l.top>=i.bottom-1),inside:!!(l&&l.left>=bb.left-0.5&&l.right<=bb.right+0.5&&bb.left>=navBox.left-0.5&&bb.right<=navBox.right+0.5),
        clipped:!!label&&(label.scrollWidth>label.clientWidth+1||label.scrollHeight>label.clientHeight+1)};
    });
  }));
  }
  const names=rows.map(r=>r.name);
  for(const want of ['일정','할 일','일기','드라이브','저장한 글'])expect(names,want).toContain(want); // NAV-파일·읽기합침: 통화·텔레그램은 계정 메뉴
  expect(names,'V93-FT1: 자료 요약 줄 없음').not.toContain('자료 요약');
  const bad=rows.filter(r=>!r.has||r.w<8||!r.below||!r.inside||r.clipped||r.lines>2);
  expect(bad,JSON.stringify(bad)).toEqual([]);
  expect(await overflow(page)).toBeNull();
});

test('폴드 → PC → 폰으로 폭이 바뀌어도 메뉴가 한 벌이다',async({page})=>{
  await page.setViewportSize({width:884,height:1104});
  await open(page);
  await toggle(page).click();await expect(page.locator('#appView')).toHaveClass(/nav-open/);
  // 폭이 바뀌면 펼침은 접힌다(PC는 원래 이름 있는 사이드바).
  await page.setViewportSize({width:1280,height:900});
  await expect(page.locator('#appView')).not.toHaveClass(/nav-open/);
  await expect(nav(page).locator('.nav-btn[data-view="calendar"] .nav-ico')).toBeHidden();
  await expect(nav(page).locator('.nav-btn[data-view="calendar"] .nav-label')).toBeVisible();
  await expect(toggle(page)).toHaveAccessibleName('메뉴 숨기기');
  await page.setViewportSize({width:412,height:900});
  await expect(nav(page)).toBeHidden();
  await expect(page.locator('.mobile-tabs')).toBeVisible();
  await page.setViewportSize({width:900,height:800});
  await expect(nav(page)).toBeVisible();
  await expect(nav(page).locator('.nav-btn[data-view="calendar"]')).toHaveCount(1);
  expect(await page.locator('#mobileMenu nav .nav-btn').count()).toBe(0);
});
