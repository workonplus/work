import {test,expect} from '@playwright/test';
import { asUser } from './helpers/session-login.mjs'; // 시험 도구가 full_app(돌아보기 = 읽을 거리 고르기 넷째 칸, P11)을 더하지 않는 진짜 새 계정
import {openHome, OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {accountButton,clickSettingsRow} from './helpers/shell-navigation.mjs';
import { NOTE_CELLS, NOTE_CELLS_NO_FEED } from './helpers/note-view.mjs';
// MULTI-처음쓰는사람 ④(docs/design/new-user-start.md 2-1): 메뉴는 서버 운영자 기능 답(app_my_features)에 따라 목록에서 뺀다(숨김이 아니라 빼기).
// - 새 계정(기능 없음): 통화·텔레그램 소식·아스날·News가 PC 왼쪽 메뉴·폰 [메뉴] 창·메뉴 편집 어디에도 없다.
// - S62-11 MULTI-구글드라이브사진모두(사용자 결정): [파일]은 모두에게 — 새 계정에도 위 메뉴에 있다(각자 자기 드라이브만, 서버가 막음).
// - 운영자 계정(사용자): 지금 메뉴 그대로(원장만 빠짐).
// - 원장은 모든 계정 메뉴에서 빠지지만, 화면은 그대로 열린다(다른 화면에서 여는 길).
// - 답을 못 받으면(서버 오류) 아무것도 빼지 않는다(운영자 메뉴가 잠깐 사라지지 않게).
const OP=['calls','telegram','arsenal','outside']; // 메뉴 칸 이름에는 이제 없다(하위 줄·내 프로필 줄) — 칸 목록에 이 이름이 나오면 안 된다
const placed=page=>page.evaluate(()=>{
  const view=el=>el.dataset.menuId||el.dataset.view||el.dataset.basketKindNav||''; // NAV-파일·읽기합침: 하위 줄 칸은 칸 이름
  const sheet=document.querySelector('#mobileMenu nav[aria-label="더 보기"]'),nav=document.querySelector('#appNav'),tabs=document.querySelector('#appView .mobile-tabs');
  return {
    sheet:sheet?[...sheet.querySelectorAll('button')].map(view):[], // FBB2: 창 메뉴 묶음이 비면 묶음(nav)째 그리지 않는다
    pc:[...nav.querySelectorAll('.nav-btn[data-view],.nav-btn[data-basket-kind-nav]')].map(view),
    bar:[...tabs.querySelectorAll('button[data-view],button[data-basket-kind-nav]')].map(view),
  };
});
const settle=async page=>{await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});await page.waitForTimeout(400);};

for(const width of [1280,760,412]){
  test(`새 계정 (${width}px): 운영자 메뉴·원장은 메뉴 목록에 없고, 메뉴 편집에도 없다`,async({page})=>{
    await page.setViewportSize({width,height:900});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    // MULTI-하단바기본노트: 새 계정은 저장된 메뉴 순서가 없다(menuLayout: null) — 하단바 홈·노트·일정·생활·파일·조직·사업(MENU125 6칸).
    asUser(page);await openHome(page,{features:[],menuLayout:null});await settle(page);
    await expect.poll(async()=>{const p=await placed(page);return [...p.sheet,...p.pc].filter(v=>OP.includes(v)||v==='ledger')}).toEqual([]);
    const p=await placed(page);
    // MENU-폰막대(요청 4123번): 폰 하단바는 어느 폭이든 숨긴 메뉴 뺀 모든 메뉴, [메뉴] 창에는 메뉴 줄이 없다.
    expect(p.sheet).toEqual([]); // NAV-잊지말기메뉴뺌: 잊지 말기 칸 없음(홈 줄로만). // NAV-파일안브리핑: 브리핑 룸은 [파일] 안. // S71-61: HWP 편집은 메뉴가 아님(노트 안).
    expect(p.bar).toEqual(['home','note','calendar','files','team']); // OPS-생활주간운영자만(요청 4882번): [생활]은 운영자 기능 키 life가 있는 계정만
    expect(p.pc).not.toContain('life');
    // MENU125: 읽기 줄은 [노트] 칸 아래다(저장한 글은 모두에게). 그 안 운영자 줄(읽을 거리·아스날)만 빠지고, 칸 자체는 노트 화면을 연다.
    await expect(page.locator('#appView [data-menu-id="read"],#appView [data-menu-id="photos"]')).toHaveCount(0);
    await expect(page.locator('#appNav [data-menu-id="note"]')).toHaveAttribute('data-basket-kind-nav','note');
    if(width>760)await expect(page.locator('#appNav [data-nav-sub="note"] .nav-sub-btn')).toHaveText(NOTE_CELLS_NO_FEED); // RLN1: 아래 막대와 같은 줄, 읽을 거리 줄만 빠짐
    expect(page.locator('#mobileMenu [data-menu-tail-line]')).toHaveCount(0);
    // 메뉴 편집 창: 뺀 메뉴는 칸에도 미리보기에도 없다.
    await clickSettingsRow(page,'[data-menu-edit-open]'); // UIU3(요청 3638 ① B): 메뉴 수정은 설정 화면 줄
    const modal=page.locator('#menuEditModal');
    await expect(modal).toBeVisible();
    const rows=await modal.locator('[data-reorder-id]').evaluateAll(r=>r.map(x=>x.dataset.reorderId));
    expect(rows.filter(v=>OP.includes(v)||v==='ledger')).toEqual([]);
    await expect(modal).not.toContainText('통화');
    await expect(modal).not.toContainText('원장');
    await expect(modal).not.toContainText('생활'); // OPS-생활주간운영자만: 메뉴 편집에도 없다
    await page.screenshot({path:`docs/design/screens/s61-41/menu-new-${width}.png`});
    expect(errors).toEqual([]);
  });
  test(`운영자 계정 (${width}px): 메뉴는 지금 그대로(원장만 빠짐)`,async({page})=>{
    await page.setViewportSize({width,height:900});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await openHome(page,{features:OPERATOR_MENU_FEATURES});await settle(page);
    const p=await placed(page);
    // NAV-파일·읽기합침: 저장값의 옛 자료실·파일은 [파일] 한 칸, 읽을 거리·저장한 글·아스날은 [노트] 한 칸(MENU125), 사진은 [파일], 통화·텔레그램은 내 프로필 줄이라 빠진다.
    expect(p.sheet).toEqual([]); // MENU-폰막대: [메뉴] 창에 메뉴 줄 없음(모두 하단바). NAV-파일안브리핑: 저장값 brief는 [파일]로 읽음. // S71-61: 저장값의 hwp는 건너뜀
    // 운영자는 메뉴 순서를 저장해 둔 사람(OPERATOR_MENU_LAYOUT)이라 PC 왼쪽 메뉴도 그 저장 순서(하단바 칸 → 위 메뉴 → 아래 칸)다.
    expect(p.pc).toEqual(['home','note','calendar','team','files','life']); // LIFE-L1: 저장값에 없던 [생활]은 위 메뉴 끝 // NAV-잊지말기메뉴뺌: 저장값의 하단바 잊지 말기 자리에는 다른 기본 칸(노트)이 선다. // S69-71: '쓰는 법'은 계정 메뉴 안
    expect(p.bar).toEqual(['home','note','calendar','team','files','life']); // MENU-폰막대: 하단바 = PC 왼쪽 메뉴와 같은 순서
    await page.screenshot({path:`docs/design/screens/s61-41/menu-operator-${width}.png`});
    expect(errors).toEqual([]);
  });
}
// LEDGER-화면에서빼기(2026-11-25 사용자 결정): 원장 화면은 없다. go('ledger')는 홈을 열고 원장 화면 틀은 생기지 않는다.
test('원장 화면은 없다: go(ledger)는 홈',async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  await openHome(page,{features:[]});await settle(page);
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('basket');
  await page.evaluate(()=>window.KPTURouter.go('ledger'));
  await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('home');
  await expect(page.locator('#ledgerView')).toHaveCount(0);
});
test('운영자 기능 답을 못 받으면 메뉴를 빼지 않는다',async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  await openHome(page,{fail:'app_my_features'});await settle(page);
  // NAV-파일·읽기합침: 운영자 기능 줄은 [노트] 하위 줄(읽을 거리·아스날). 답을 못 받으면 빼지 않는다.
  await expect(page.locator('#appNav [data-nav-sub="note"] .nav-sub-btn')).toHaveText(NOTE_CELLS); // RLN1: 아래 막대와 같은 줄
  await expect(page.locator('#appNav [data-menu-id="read"]')).toHaveCount(0);
});
