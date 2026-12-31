// 운영자 전용 항목 배경색(2026-12-09 사용자 요청, docs/design-decisions.md '운영자 전용 항목 배경색'): 서버 허용 표로만 켜지는 메뉴 줄은 공용 표시(.ds-ops-only)와
// 톤다운 바탕(--ds-ops-row-bg)을 갖고, 모두에게 있는 줄은 표시도 바탕도 없다. 운영자가 아니면 운영자 줄이 아예 없다(서버 판정 그대로 — 이 PR은 권한을 바꾸지 않는다).
// 서버는 page.route로 흉내 낸다(app_my_features — 운영자면 운영자 기능 키, 아니면 빈 목록). 사진: OPS_TINT_SHOTS=1이면 docs/design/screens/ops-tint/.
import { appOrigin } from './helpers/test-origin.mjs';
import { test, expect } from '@playwright/test';
import {serveBuiltShell} from './helpers/built-shell.mjs';
import { openSignedIn } from './helpers/session-login.mjs';
import {openSettings} from './helpers/shell-navigation.mjs';
import { NOTE_CELLS } from './helpers/note-view.mjs';

const origin=appOrigin;
const SHOTS=process.env.OPS_TINT_SHOTS?'docs/design/screens/ops-tint/':'test-results/';
// 어두운 화면 사진은 OPS_TINT_DARK=1(색 판정은 같은 토큰으로 본다).
const DARK=!!process.env.OPS_TINT_DARK,TAG=DARK?'-dark':'';
test.use({colorScheme:DARK?'dark':'light'});
const OPS_FEATURES=['dev_inbox','calls','telegram','blog','outside','arsenal'];
async function boot(page,{operator=false,view='calendar'}={}){
  await serveBuiltShell(page,origin);
  const user={id:'ot-user',email:'ot@example.org'},workspace={id:'ot-workspace',name:'QA',slug:'qa'};
  await page.route('https://xmlkxfjeagycwttklxjw.supabase.co/**',route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;let data=[];
    if(path==='/auth/v1/token')data={access_token:'qa',refresh_token:'qa-refresh',expires_in:86400,expires_at:Math.floor(Date.now()/1000)+86400,user};
    else if(path==='/auth/v1/user')data=user;
    else if(path==='/rest/v1/app_workspace_members')data=[{workspace_id:workspace.id,user_id:user.id,role:'owner'}];
    else if(path==='/rest/v1/app_workspaces')data=[workspace];
    else if(path==='/rest/v1/app_profiles')data=[{user_id:user.id,display_name:'QA',notify_prefs:null}];
    else if(path==='/rest/v1/rpc/app_my_features')data=operator?OPS_FEATURES:[];
    else if(path==='/rest/v1/rpc/app_feedback_open_count'){
      if(!operator)return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({code:'42501',message:'OPERATOR_FEATURE_REQUIRED'})});
      data=0;
    }
    else if(path==='/functions/v1/push-notifications')data={enabled:false,web_enabled:false,native_enabled:false,public_key:'qa'};
    else if(path==='/functions/v1/phone-push')data={ok:true,items:[],devices:[]};
    else if(path.startsWith('/functions/'))data={connected:false,enabled:false,tasks:[],events:[],calendars:[]};
    return route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
  });
  await openSignedIn(page, origin+`/app/?view=${view}`, user.email);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
}
const phoneLike=width=>width<=760;
async function openAccount(page,width){
  await page.locator('#appView>.app-topline [data-account-open]:visible,#mobileMenuTab:visible').click();
  const panel=page.locator(phoneLike(width)?'#mobileMenu':'#sidebarAccountPanel');
  await expect(panel).toBeVisible();
  return panel;
}
// 줄의 바탕색과 같은 곳에서 읽은 --ds-ops-row-bg(색 이름으로 맞춰 본다).
const tintOf=loc=>loc.evaluate(el=>{
  const probe=document.createElement('i');probe.style.background='var(--ds-ops-row-bg)';el.parentElement.append(probe);
  const want=getComputedStyle(probe).backgroundColor;probe.remove();
  return {bg:getComputedStyle(el).backgroundColor,want};
});
const OPS_ROWS='[data-signups-open],[data-feedback-inbox]';
const PLAIN_ROWS=['[data-theme-open]','[data-feedback-open]','[data-app-info-open]']; // MENU-폰막대②: '업데이트' 줄은 계정 메뉴로 옮김

// UIU3(요청 3638 ① B): 운영자 줄(가입자 현황·받은 의견)은 계정 메뉴가 아니라 설정 화면 [운영자] 묶음 줄이다.
// 요청 4021(2026-12-10 사용자 'PC 계정 메뉴 운영자 줄 회색 음영 없애기'): 그 줄도 다른 줄과 같은 모양(음영 없음) — 구분은 맨 아래 [운영자] 묶음 제목.
for(const width of [412,1280])test(`운영자: 설정 화면 운영자 줄은 음영 없이 맨 아래 [운영자] 묶음 (${width}px)`,async({page})=>{
  test.setTimeout(60000);
  await page.setViewportSize({width,height:860});
  await boot(page,{operator:true});
  const panel=await openSettings(page);
  const ops=panel.locator(OPS_ROWS);
  await expect(ops).toHaveCount(2);
  const plain=panel.locator(PLAIN_ROWS[0]).first();
  await expect(plain).toBeVisible();
  const plainBg=await plain.evaluate(el=>getComputedStyle(el).backgroundColor);
  for(const row of await ops.all()){
    await expect(row).toBeVisible();
    await expect(row).not.toHaveClass(/(^|\s)ds-ops-only(\s|$)/);
    const {bg,want}=await tintOf(row);
    expect(bg).not.toBe(want);
    expect(bg).toBe(plainBg);
  }
  // 운영자 줄은 한데 모여 맨 아래 묶음([운영자] 제목 아래).
  const last=panel.locator('[data-st-root] > .sl-group').last();
  await expect(last.locator(OPS_ROWS)).toHaveCount(2);
  await expect(panel.locator('[data-st-root] > .sl-group-title').last()).toHaveText('운영자');
  await page.mouse.move(0,0);
  await page.screenshot({path:`${SHOTS}account-${width}${TAG}.png`});
});

test('운영자: 내 프로필 줄은 같은 표시, PC 왼쪽 메뉴 하위 줄은 표시 없음 (1280px)',async({page})=>{
  test.setTimeout(60000);
  await page.setViewportSize({width:1280,height:860});
  await boot(page,{operator:true});
  const nav=page.locator('#appView>.app-nav');
  // RLN1(2026-12-10 사용자 결정, 요청 4014 "회색 칸 없앰"): 왼쪽 하위 줄은 한 묶음 안 줄이 같은 모양이고 고른 줄만 다르다 — 운영자 표시를 붙이지 않는다.
  await expect(nav.locator('[data-nav-sub="note"] .nav-sub-btn')).toHaveText(NOTE_CELLS);
  await expect(nav.locator('.nav-sub-btn.ds-ops-only')).toHaveCount(0);
  await page.goto(origin+'/app/?view=profile');
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  for(const view of ['calls','blog']){
    const row=page.locator(`#profileView [data-ps-goto="${view}"]`);
    await expect(row).toBeVisible();
    await expect(row).toHaveClass(/(^|\s)ds-ops-only(\s|$)/);
    const {bg,want}=await tintOf(row);
    expect(bg).toBe(want);
  }
  await expect(page.locator('#profileView .sl-row:not(.ds-ops-only)').first()).toBeVisible();
  await page.mouse.move(0,0);
  await page.screenshot({path:`${SHOTS}profile-1280${TAG}.png`});
});

// RTB1(2026-12-10 사용자 요청 "왜 저장한 글 탭만 흰색이야 통일해요"): 탭 줄(.ds-seg 보기 바꾸기)은 한 줄 안의 탭이 같은 모양이다 —
// 운영자 표시는 세로 목록 줄(계정 메뉴·PC 왼쪽 하위 줄·내 프로필 줄)에만 두고, 탭 줄에는 붙이지 않는다. 고르지 않은 탭 바탕은 모두 같다.
const segBgs=page=>page.locator('.ds-seg').filter({visible:true}).evaluateAll(rows=>rows.map(row=>{
  const btns=[...row.querySelectorAll('.ds-seg-btn')].filter(b=>b.getClientRects().length&&!/^true$/.test(b.getAttribute('aria-pressed')||b.getAttribute('aria-selected')||b.getAttribute('aria-checked')||''));
  return {ops:btns.filter(b=>b.classList.contains('ds-ops-only')).length,bgs:[...new Set(btns.map(b=>getComputedStyle(b).backgroundColor))]};
}));
for(const [width,view] of [[412,'reading'],[412,'outside'],[1280,'reading']])test(`운영자: 탭 줄 안 탭은 모두 같은 바탕 — 운영자 표시 없음 (${width}px, ${view})`,async({page})=>{
  test.setTimeout(60000);
  await page.setViewportSize({width,height:860});
  await boot(page,{operator:true,view});
  // RTB2(2026-12-10 사용자 결정, 요청 3992): [읽기] 칸은 맨 위 하위 탭 줄 대신 아래 막대 [읽을 거리·저장한 글·밑줄·메모](폰 틀) — 그 막대도 같은 규칙.
  await expect(page.locator('[data-menu-sub-tabs="read"]')).toHaveCount(0);
  // RBP1(2026-12-10 사용자 "pc에서 하단 탭을 보여주면 어떡해"): 아래 막대는 폰 틀에만 — PC 틀은 왼쪽 하위 줄이 맡아 막대가 없다.
  const strip=page.locator('[data-read-bar]').filter({visible:true});
  await expect(strip.locator('.ds-seg-btn')).toHaveCount(width<=760?NOTE_CELLS.length:0);
  if(width<=760)await expect(strip.locator(`.ds-seg-btn[data-read-bar-item="${view==='reading'?'saved':'feed'}"]`)).toHaveAttribute('aria-pressed','true');
  for(const row of await segBgs(page)){
    expect(row.ops).toBe(0);
    expect(row.bgs.length).toBeLessThanOrEqual(1);
  }
  await page.screenshot({path:`${SHOTS}subtabs-${width}-${view}${TAG}.png`});
});

for(const width of [412,1280])test(`이용자: 운영자 줄 0개 (${width}px)`,async({page})=>{
  test.setTimeout(60000);
  await page.setViewportSize({width,height:860});
  await boot(page,{operator:false});
  const panel=await openAccount(page,width);
  await expect(panel.locator('[data-profile-open]')).toBeVisible();
  await expect(panel.locator(`${OPS_ROWS}`).filter({visible:true})).toHaveCount(0);
  await expect(page.locator('.ds-ops-only').filter({visible:true})).toHaveCount(0);
  await page.screenshot({path:`${SHOTS}account-user-${width}${TAG}.png`});
});
