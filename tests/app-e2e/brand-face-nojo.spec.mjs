import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
// APP-올인원다이어리 단계 2: 화면 이름·메뉴 글자의 노조 색 단어가 얼굴 단어표(app/brand/brand.mjs)를 거쳐 나오게 바꿨다.
// 저장소(=복둥닷컴 얼굴)에서는 PC 왼쪽 메뉴·폰 하단바·폰 [메뉴] 창·상단 줄·폰 머리줄·탭 제목이 얼굴 기능 전과 한 글자도 같아야 한다.
const texts=(page,selector)=>page.locator(selector).evaluateAll(els=>els.map(el=>el.textContent.trim()));
const settle=async page=>{await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});await page.waitForTimeout(300);};
// NAV-조직사업합침(2026-11-28): 조직 관리·사업 관리 두 메뉴는 [조직·사업] 하나(id team).
// NAV-파일·읽기합침(2026-11-29): [파일]·[읽기] 칸(칸 이름 data-menu-id), 통화·텔레그램은 내 프로필 줄.
const PC_LABELS={home:'홈',calendar:'일정',team:'조직·사업',files:'파일',life:'생활'}; // NAV-파일안브리핑: 브리핑 룸은 [파일] 하위 줄(메뉴 칸 아님)

test('복둥닷컴 PC 1280: 메뉴 이름·상단 줄·탭 제목이 그대로다',async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await openHome(page);await settle(page);
  await expect(page.locator('.topbar .brand span')).toHaveText('복둥닷컴');
  const nav=await page.locator('#appNav .nav-btn[data-view]').evaluateAll(els=>els.map(el=>[el.dataset.menuId||el.dataset.view,el.querySelector('.nav-label')?.textContent.trim()||el.textContent.trim()]));
  for(const [view,label] of nav)if(PC_LABELS[view])expect(label,view).toBe(PC_LABELS[view]);
  expect(nav.map(([view])=>view)).toEqual(expect.arrayContaining(['team']));
  expect(nav.map(([view])=>view)).not.toContain('meetings');
  await expect(page).toHaveTitle('홈 · 복둥닷컴');
  for(const [view,title,where] of [['team','조직 관리 · 복둥닷컴',['조직·사업']],['meetings','사업 관리 · 복둥닷컴',['조직·사업']]]){
    await page.evaluate(v=>window.KPTURouter.go(v),view);
    await expect(page).toHaveTitle(title);
    await expect(page.locator('[data-topline-where] li').first()).toHaveText(where[0]);
  }
  await expect(page.locator('#meetingsListCard .add-list-head h2')).toHaveText('사업 관리'); // S70-57: 화면 첫 줄 제목은 없앰(앱 머리 줄) — 읽기용 제목
  expect(errors).toEqual([]);
});

test('복둥닷컴 폰 412: 하단바·머리줄 이름이 그대로다([메뉴] 창에 메뉴 칸 없음)',async({page})=>{
  await page.setViewportSize({width:412,height:900});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await openHome(page,{menuLayout:null});await settle(page);
  // MENU-폰막대(요청 4123번): 폰 하단바는 숨긴 메뉴 뺀 모든 메뉴, [메뉴] 창에는 메뉴 칸이 없다.
  const bar=await texts(page,'#appView .mobile-tabs button[data-view] span, #appView .mobile-tabs button[data-basket-kind-nav] span');
  expect(bar).toEqual(['홈','노트','일정','생활','파일','조직·사업']); // MENU125(2026-12-17 사용자 결정): 하단 메뉴 6칸 — [읽기]는 [노트] 안, [사진]은 [파일] 안
  for(const gone of ['읽기','사진','잊지 말기','자료 요약','사업 관리','HWP 편집'])expect(bar).not.toContain(gone); // 메뉴 칸 아님(홈 줄·[파일] 안·[조직·사업] 안·노트 안)
  await expect(page.locator('#mobileMenu nav')).toHaveCount(0);
  for(const [view,name] of [['team','조직·사업'],['meetings','조직·사업']]){
    await page.evaluate(v=>window.KPTURouter.go(v),view);
    await expect(page.locator('[data-mobile-view-name]')).toHaveText(name);
  }
  expect(errors).toEqual([]);
});
