import {test,expect} from '@playwright/test';
import {openHome,OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
// UIU3 설정 화면(요청 3638 ① B, 2026-12-10 사용자 결정 — docs/design/ui-unify-3638.md · docs/design/approved/settings-full-list-3638.md):
// 오른쪽 위 [⚙ 설정](폰은 [메뉴] 창 '설정' 줄) → 내 프로필처럼 전체 화면 줄 목록(?view=settings).
// 계정 메뉴의 설정 줄(화면 색·메뉴 수정·업데이트 소식·의견 보내기·앱 정보, 운영자 가입자 현황·받은 의견)은 이 화면으로 옮겼다 — 두 곳에 두지 않는다.
// 화면은 열 때 한 번에 최종 모양으로 그린다(운영자 줄이 늦게 끼어들지 않음).
// MENU-폰막대②(2026-12-11 사용자 "업데이트 소식은 메인 메뉴로 빼줘 폰화면이든 폴드든 설정 밑에" · "업데이트 / 네 글자로" · "Pc에서도 비슷하게" → 가안):
// 오른쪽 위 [⚙ 설정] 단추는 없다. 계정 메뉴(PC [계정 ▾]·폰과 펼친 폴드 [메뉴] 창)는 같은 순서 내 프로필 · 설정 · 업데이트, 로그아웃은 없고
// 내 프로필 화면 맨 아래에 하나. '업데이트'(옛 업데이트 소식)는 설정 화면에서 계정 메뉴로 옮겼다(설정 화면에는 없음).
const OPERATOR=[...OPERATOR_MENU_FEATURES,'dev_inbox'];
const MOVED='[data-theme-open],[data-menu-edit-open],[data-feedback-open],[data-app-info-open],[data-signups-open],[data-feedback-inbox]';
const ACCOUNT=['내 프로필','설정','업데이트'];
// 요청 5505번(2026-12-31 사용자 결정): 설정 = 앱이 보이고 움직이고 이어지는 방식. '연결'·'업무' 줄은 서버가 연 사람에게만.
const COMMON=[['화면',['화면 색','앱 아이콘','메뉴 수정','홈 칸','글쓰기 손잡이']],['알림·잠금',['알림 설정','잠금']],['',['폰·음성']]],HELP=['도움',['의견 보내기','앱 정보']];
const USER_GROUPS=[...COMMON,['연결',['구글 드라이브','AI 연결']],HELP]; // 가짜 서버가 두 연결을 답한다 — 기능 키가 없는 사람은 그 답을 기다려 한 번에 그린다
const OP_GROUPS=[...COMMON,['연결',['구글 드라이브','AI 연결','텔레그램 방·이름']],['업무',['주간 보고 폴더']],HELP,['운영자',['가입자 현황','받은 의견']]];
const shownNames=locator=>locator.evaluateAll(list=>list.filter(el=>el.getClientRects().length).map(el=>(el.querySelector('.account-action-name')||el).textContent.trim()).filter(n=>!/앱 설치|다운로드|PC 도우미|파일 올리기/.test(n)));
// 화면에 보이는 묶음 제목과 줄 이름(묶음마다).
const groupsOf=page=>page.locator('#settingsView [data-st-root]').evaluate(root=>[...root.querySelectorAll('.sl-group')].map(g=>[
  (g.previousElementSibling?.classList.contains('sl-group-title')?g.previousElementSibling.textContent:g.querySelector('.sl-group-title')?.textContent||'').trim(),
  [...g.querySelectorAll('.sl-label')].map(l=>l.textContent.trim())]));

// 내 프로필 화면: 로그아웃 줄이 하나(맨 아래), 앱 전체에도 로그아웃은 그 하나뿐.
async function logoutOnlyInProfile(page,openProfile){
  await openProfile();
  const view=page.locator('#profileView');await expect(view).toBeVisible();
  await expect(view.locator('[data-ps-logout]')).toHaveCount(1);
  await expect(page.locator('[data-kptu-logout]')).toHaveCount(0);
  await expect.poll(()=>view.locator('.sl-row').evaluateAll(list=>list.filter(el=>el.getClientRects().length).map(el=>el.textContent.trim()).at(-1)||'')).toContain('로그아웃');
}

for(const who of ['운영자','일반 사용자']){
  test(`설정 화면 (PC 1280 · ${who}): 오른쪽 위 [⚙ 설정] 없음, 계정 메뉴 내 프로필·설정·업데이트 → 설정·업데이트 화면, 로그아웃은 내 프로필에만`,async({page})=>{
    test.setTimeout(90000);
    const operator=who==='운영자';
    await page.setViewportSize({width:1280,height:900});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await openHome(page,operator?{features:OPERATOR}:{features:[],menuLayout:null});

    // 오른쪽 위 줄: [+ 추가] | 계정 ▾ — [⚙ 설정] 단추는 없다(사용자 12/11 가안).
    const add=page.locator('[data-app-topline] [data-quick-add]'),account=page.locator('[data-app-topline] .account-trigger');
    await expect(add).toBeVisible();await expect(account).toBeVisible();
    await expect(page.locator('[data-app-topline] [data-settings-open]')).toHaveCount(0);
    const [a,t]=await Promise.all([add,account].map(l=>l.boundingBox()));
    expect(a.x).toBeLessThan(t.x);

    // 계정 메뉴: 내 프로필 · 설정 · 업데이트(로그아웃·옮긴 설정 줄 없음).
    await account.click();
    const panel=page.locator('#sidebarAccountPanel');await expect(panel).toBeVisible();
    await expect.poll(()=>shownNames(panel.locator('.account-action'))).toEqual(ACCOUNT);
    await expect(panel.locator(MOVED)).toHaveCount(0);
    await expect(panel.locator('[data-kptu-logout]')).toHaveCount(0);
    await expect(panel.getByText('로그아웃')).toHaveCount(0);
    await page.screenshot({path:`test-results/settings-view-pc-menu-${operator?'op':'user'}.png`});

    // '설정' 줄 → 설정 화면. 처음 보일 때 이미 최종 줄 구성이고 그 뒤로 바뀌지 않는다.
    await panel.locator('[data-settings-open]').click();await expect(panel).toBeHidden();
    const view=page.locator('#settingsView');
    await expect(view).toBeVisible();
    await expect(page).toHaveURL(/[?&]view=settings\b/);
    await expect(page.locator('[data-topline-where] [aria-current="page"]')).toHaveText('설정');
    const first=await groupsOf(page);
    expect(first).toEqual(operator?OP_GROUPS:USER_GROUPS);
    await page.waitForTimeout(1500);
    expect(await groupsOf(page)).toEqual(first);
    // 설정 화면에는 업데이트 줄이 없다(계정 메뉴로 옮김).
    await expect(view.locator('[data-whatsnew-open]')).toHaveCount(0);
    // 요청 4021(2026-12-10 사용자 '운영자 줄 회색 음영 없애기'): 운영자 줄도 음영 표시가 없다 — 구분은 [운영자] 묶음 제목.
    await expect(view.locator('.ds-ops-only')).toHaveCount(0);
    // 옮긴 줄은 앱 전체에 한 벌(설정 화면)뿐.
    await expect(page.locator(MOVED)).toHaveCount(operator?6:4);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:`test-results/settings-view-pc-${operator?'op':'user'}.png`});

    // [화면 색] → 화면 색 창, Esc로 닫으면 누른 줄로 초점이 돌아온다.
    const theme=view.locator('[data-theme-open]');
    await theme.click();await expect(page.locator('#themeModal')).toBeVisible();
    await page.keyboard.press('Escape');await expect(page.locator('#themeModal')).toBeHidden();await expect(theme).toBeFocused();
    // [메뉴 수정] → 메뉴 수정 창.
    await view.locator('[data-menu-edit-open]').click();await expect(page.locator('#menuEditModal')).toBeVisible();
    await page.keyboard.press('Escape');await expect(page.locator('#menuEditModal')).toBeHidden();
    if(operator){await view.locator('[data-signups-open]').click();await expect(page.locator('#signupsView')).toBeVisible();await page.goBack();await expect(view).toBeVisible()}

    // 계정 메뉴 '업데이트' → 소식 화면, 위치 줄 이름 '업데이트', 뒤로가기 = 설정 화면.
    await account.click();await panel.locator('[data-whatsnew-open]').click();await expect(panel).toBeHidden();
    await expect(page.locator('#whatsnewView')).toBeVisible();
    await expect(page).toHaveURL(/[?&]view=whatsnew\b/);
    await expect(page.locator('[data-topline-where] [aria-current="page"]')).toHaveText('업데이트');
    await page.goBack();await expect(view).toBeVisible();

    // 로그아웃은 내 프로필 화면 맨 아래 한 곳.
    await logoutOnlyInProfile(page,async()=>{await account.click();await panel.locator('[data-profile-open]').click()});
    expect(errors).toEqual([]);
  });
}

for(const [width,height,name] of [[412,915,'폰 412'],[700,900,'펼친 폴드 700']])for(const who of ['운영자','일반 사용자']){
  test(`설정 화면 (${name} · ${who}): [메뉴] 창 내 프로필·설정·업데이트, 로그아웃 없음 → 설정·업데이트 화면`,async({page})=>{
    test.setTimeout(90000);
    const operator=who==='운영자';
    await page.setViewportSize({width,height});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await openHome(page,operator?{features:OPERATOR}:{features:[],menuLayout:null});
    const sheet=page.locator('#mobileMenu');
    const openSheet=async()=>{await page.locator('#mobileMenuTab').click();await expect(sheet).toBeVisible()};
    await openSheet();
    await expect.poll(()=>shownNames(sheet.locator('.mobile-menu-settings .account-action'))).toEqual(ACCOUNT);
    await expect.poll(()=>shownNames(sheet.locator('.mobile-menu-ops .account-action'))).toEqual([]);
    await expect(sheet.locator('[data-kptu-logout]')).toHaveCount(0);
    await expect(sheet.getByText('로그아웃')).toHaveCount(0);
    await expect(sheet.locator(MOVED)).toHaveCount(0);
    await page.screenshot({path:`test-results/settings-view-sheet-${width}-${operator?'op':'user'}.png`});
    await sheet.locator('[data-settings-open]').click();
    await expect(sheet).toBeHidden();
    const view=page.locator('#settingsView');await expect(view).toBeVisible();
    await expect(page.locator('[data-mobile-view-name]')).toHaveText('설정');
    const first=await groupsOf(page);
    expect(first).toEqual(operator?OP_GROUPS:USER_GROUPS);
    await page.waitForTimeout(1500);
    expect(await groupsOf(page)).toEqual(first);
    await expect(view.locator('[data-whatsnew-open]')).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    // 마지막 줄이 하단바에 가리지 않는다.
    await page.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
    const last=await view.locator('[data-st-root] .sl-row').last().boundingBox(),bar=await page.locator('.mobile-tabs').boundingBox();
    expect(last.y+last.height).toBeLessThanOrEqual(bar.y+1);
    await page.screenshot({path:`test-results/settings-view-phone-${width}-${operator?'op':'user'}.png`});
    await view.locator('[data-theme-open]').click();await expect(page.locator('#themeModal')).toBeVisible();
    await page.goBack();await expect(page.locator('#themeModal')).toBeHidden();await expect(view).toBeVisible();
    // [메뉴] 창 '업데이트' → 소식 화면, 머리 이름 '업데이트'.
    await openSheet();await sheet.locator('[data-whatsnew-open]').click();await expect(sheet).toBeHidden();
    await expect(page.locator('#whatsnewView')).toBeVisible();
    await expect(page.locator('[data-mobile-view-name]')).toHaveText('업데이트');
    await page.goBack();await expect(view).toBeVisible();
    // 로그아웃은 내 프로필 화면 맨 아래 한 곳.
    await logoutOnlyInProfile(page,async()=>{await openSheet();await sheet.locator('[data-profile-open]').click()});
    expect(errors).toEqual([]);
  });
}
