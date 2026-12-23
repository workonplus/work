import { appOrigin } from './helpers/test-origin.mjs';
import {test,expect} from '@playwright/test';
// S71-35 ORG-조직관리로모으기(2026-11-26 사용자 "관련 대상 현황 이것도 걍 없애 / 조직관리에서 추가수정 삭제 보관 가능하게",
// "내 묶음도 여기서 삭제 조직 관리에서 처리 가능하게"):
// - 머리줄: [W] 조직 관리 · 찾기 · ⋯ — [+ 담당조직] 없음. ⋯ = [새 담당조직 · 목록 구분 만들기] ─ [설정…](쟁의 단계 관리·첨부 파일 저장 폴더…·'연락 없는 조직' 기준) ─ [여러 개 선택 · 휴지통]
//   ─ [여러 개 선택 · 휴지통](ORGM1, 2026-12-09 사용자 결정 — 요청 3940번).
// - 보관(옛 '담당 조직에서 제외', 같은 값 org_order.hidden): 상세 ⋯·폰 줄 밀기 → 목록 맨 아래 접힌 '보관한 조직 n곳' → 줄 [꺼내기].
// - 내 묶음: ORGM1(2026-12-09 사용자 결정)로 화면에서 내렸다 — 접힌 '내 묶음' 칸·⋯ 부서·노조 묶음 만들기 줄이 DOM에 없고 app_collab_*를 부르지 않는다.
//   받은 초대 링크(?join=)는 주소에서 지우기만 한다(서버에 묻지 않음). 서버 함수는 그대로(가짜 서버로 부르지 않음을 본다).
// 내 프로필에 두 칸이 없는 것은 profile-workplaces.spec.mjs가 본다. 이름은 모두 합성 값.
const base=`${appOrigin}/tests/app-e2e/suborganization-filters-canonical-fixture.html`;
const menuLabels=page=>page.locator('#soTeamMenu button').allTextContents().then(xs=>xs.map(x=>x.trim()));
const rowOf=(page,name)=>page.locator('#soOrganizationList .so-row').filter({has:page.locator('.kptu-list-name',{hasText:new RegExp(`^${name}$`)})});
// ?orgs=order 시험 자료의 조직은 id로 가리킨다(이름은 시험 자료 파일 한 곳에만 — 화면에서 읽어 비교).
const ARCH='ord-14',FIRST='ord-0',SECOND='ord-1';
const rowById=(page,id)=>page.locator(`#soOrganizationList [data-so-row="${id}"]`);
const nameById=(page,id)=>page.locator(`#soOrganizationList [data-so-org="${id}"] .kptu-list-name`).textContent();
const hidden=page=>page.evaluate(()=>window.__orgOrderPrefs.org_order.hidden);
async function openScreenMenu(page){await page.locator('#soTeamMore').click();const menu=page.locator('#soTeamMenu');await expect(menu).toBeVisible();return menu}
// 공용 밀기(row-swipe.js)는 칸을 연 줄을 품은 영역이 스크롤되면 일부러 칸을 닫는다(사람이 목록을 넘기면 닫힘). 보관 칸을 펼치거나 알림이 뜨며 늦게 오는 스크롤(자리 맞춤)이
// 밀기 직후 도착하면 열린 칸이 사라져 시험이 흔들렸다 — 밀기 전에 줄을 품은 모든 스크롤 영역의 자리가 몇 프레임 변하지 않을 때까지 기다린다(대기 시간 늘리기가 아니라 올바른 때를 기다림).
async function swipe(row,dx){
 await row.evaluate(async el=>{const scrollers=()=>{const xs=[document.scrollingElement];for(let p=el.parentElement;p;p=p.parentElement)if(p.scrollHeight>p.clientHeight)xs.push(p);return xs};
  const pos=()=>scrollers().map(x=>x.scrollTop).join(',');let last=pos(),calm=0;
  for(let i=0;i<120&&calm<4;i++){await new Promise(r=>requestAnimationFrame(r));const now=pos();if(now===last)calm++;else{calm=0;last=now}}});
 await row.evaluate((el,dx)=>{const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
  const fire=(type,cx)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:9,pointerType:'touch',isPrimary:true,clientX:cx,clientY:y}));
  fire('pointerdown',x);for(let i=1;i<=12;i++)fire('pointermove',x+dx*i/12);fire('pointerup',x+dx);},dx);
}
const tap=async l=>{await l.dispatchEvent('pointerdown',{pointerType:'touch',isPrimary:true,bubbles:true});await l.dispatchEvent('click')};

for(const width of [390,1280])test(`머리줄에 [+ 담당조직] 없음 · ⋯ 항목·차례·구분선(ORGM1) · 맨 위 '새 담당조직'으로 추가 ${width}px`,async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewportSize({width,height:860});await page.goto(base+'?orgs=order&collab');
 await expect(page.locator('#soTeamMore')).toBeVisible();
 await expect(page.locator('#soAddOrg,.so-team-add,#soAddOrgLink')).toHaveCount(0);
 await expect(page.locator('#soTeamTools button')).toHaveCount(1);
 const menu=await openScreenMenu(page);
 // ORGM1·MNU2(요청 #3791 ⑤): [새 담당조직 · 목록 구분 만들기] ─ [설정…] ─ [여러 개 선택 · 휴지통] — 메뉴는 구분선 빼고 6줄(8줄 안쪽)
 const order=await menu.evaluate(m=>[...m.querySelectorAll('button,hr')].map(x=>x.tagName==='HR'?'|':x.textContent.trim()));
 expect(order.map(x=>x.replace(/^휴지통( \d+)?$/,'휴지통'))).toEqual(['새 담당조직','목록 구분 만들기','|','설정…','|','여러 개 선택','휴지통']);
 // [설정…] = 하위 창(공용 고르기 창): 쟁의 단계 관리 · 첨부 파일 저장 폴더… (통화·텔레그램 수집이 없으면 '연락 없는 조직' 기준 칸은 없다)
 await expect(menu.getByRole('button',{name:'설정…'})).toHaveAttribute('aria-haspopup','dialog');
 await menu.getByRole('button',{name:'설정…'}).click();
 const sheet=page.locator('#soSetSheet');await expect(sheet).toBeVisible();
 await expect(sheet.locator('#soSetSheetTitle')).toHaveText('설정');
 await expect(sheet.locator('[data-so-set]').filter({hasNot:page.locator('.ds-seg-btn')}).locator('.home-choice-name')).toHaveText(['쟁의 단계 관리','첨부 파일 저장 폴더…']);
 await page.keyboard.press('Escape');await expect(sheet).toBeHidden();
 await page.locator('#soTeamMore').click();await expect(menu).toBeVisible();
 // 옛 항목·묶음 만들기 줄은 DOM에 없다
 for(const old of ['부서 묶음 만들기','노조 묶음 만들기','묶음 만들기','조직 기록 자료 모으는 폴더','여러 개 선택해 삭제'])await expect(menu.getByRole('button',{name:old,exact:true})).toHaveCount(0);
 await expect(page.locator('[data-so-collab-new]')).toHaveCount(0);
 await menu.getByRole('button',{name:'새 담당조직'}).click();
 await expect(page.locator('#soEditModal')).toBeVisible();await expect(page.locator('#soEditHeading')).toHaveText('담당조직 추가');
 await page.locator('#soEditName').fill('가상새지부');await page.locator('#soSaveOrg').click();await expect(page.locator('#soEditModal')).toBeHidden();
 await expect(rowOf(page,'가상새지부')).toHaveCount(1);
 expect(await page.evaluate(()=>window.__orgPosts.length)).toBe(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
 expect(errors).toEqual([]);
});

test('조직이 없고 고를 것이 없으면 [여러 개 선택] 없이 구분선이 겹치지 않는다',async({page})=>{
 await page.setViewportSize({width:390,height:860});await page.goto(base+'?orgs=none');
 const menu=await openScreenMenu(page);
 const order=await menu.evaluate(m=>[...m.querySelectorAll('button,hr')].map(x=>x.tagName==='HR'?'|':x.textContent.trim()));
 expect(order.map(x=>x.replace(/^휴지통( \d+)?$/,'휴지통'))).toEqual(['새 담당조직','목록 구분 만들기','|','설정…','|','휴지통']);
});

for(const width of [412,1280])test(`보관한 조직은 맨 아래 접힌 '보관한 조직 n곳' → 펼쳐 [꺼내기] · 상세 ⋯ [보관]·[꺼내기] · 값은 org_order.hidden 그대로 ${width}px`,async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewportSize({width,height:900});await page.goto(base+'?orgs=order');
 const fold=page.locator('#soOrganizationList details.so-archived');
 await expect(fold).toHaveCount(1);await expect(fold).not.toHaveAttribute('open','');
 await expect(fold.locator('summary')).toHaveText('보관한 조직1곳');
 const arch=await nameById(page,ARCH);
 await expect(rowById(page,ARCH).locator('[data-so-org]')).toBeHidden();
 await fold.locator('summary').click();await expect(fold).toHaveAttribute('open','');
 const out=rowById(page,ARCH).getByRole('button',{name:`${arch} 꺼내기`});await expect(out).toBeVisible();await expect(out).toHaveText('꺼내기');
 await out.click();
 await expect(page.locator('#soOrganizationList details.so-archived')).toHaveCount(0);
 await expect(rowById(page,ARCH)).not.toHaveClass(/is-excluded/);
 expect(await page.evaluate(()=>window.__orgOrderPrefs.org_order.hidden)).toEqual([]);
 await expect(page.locator('#toast')).toContainText('꺼냈어요');
 // 상세 ⋯ [보관] → 다시 접힌 묶음 안으로(펼침은 기억: 사람이 펼쳐 둔 채)
 await rowById(page,ARCH).locator('[data-so-org]').click();
 const more=page.locator('#wdOrgMore');await expect(more).toBeVisible();await more.click();await expect(page.locator('#soTeamMenu')).toBeVisible();
 expect(await menuLabels(page)).toEqual(['이름 바꾸기','보관','삭제']);
 await page.locator('#soTeamMenu').getByRole('button',{name:'보관',exact:true}).click();
 await expect.poll(()=>hidden(page)).toEqual([arch]);
 await expect(page.locator('#soOrganizationList details.so-archived summary')).toHaveText('보관한 조직1곳');
 await expect(page.locator('#toast')).toContainText('보관했어요');
 expect(errors).toEqual([]);
});

test('폰 390 줄 밀기: 왼쪽 [보관][이름 바꾸기][삭제](밀기만으로는 저장 없음), [보관]을 눌러야 보관 · 보관한 줄은 [꺼내기] · 오른쪽 밀기 = 여러 개 선택',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewportSize({width:390,height:860});await page.goto(base+'?orgs=order');
 const row=rowById(page,FIRST).locator('[data-so-org]'),ends=page.locator('#soOrganizationList [data-row-swipe-act="end"]');
 await expect(row).toBeVisible();
 const arch=await nameById(page,ARCH),first=await nameById(page,FIRST);
 await expect(async()=>{await swipe(row,-430);await expect(ends.first()).toBeVisible({timeout:1000})}).toPass({timeout:10000});
 await expect.poll(() => ends.evaluateAll(els => els.filter(e => !e.classList.contains('row-swipe-half')).map(e => e.getAttribute('aria-label')))).toEqual(['보관','이름 바꾸기','삭제']);
 await page.waitForTimeout(400);expect(await hidden(page)).toEqual([arch]);
 await tap(page.locator('#soOrganizationList [data-row-swipe-key="archive"]'));
 await expect.poll(()=>hidden(page)).toEqual([arch,first]);
 const fold=page.locator('#soOrganizationList details.so-archived');await expect(fold.locator('summary')).toHaveText('보관한 조직2곳');
 await fold.locator('summary').click();
 const out=rowById(page,FIRST).locator('[data-so-org]');await expect(out).toBeVisible();
 await expect(async()=>{await swipe(out,-430);await expect(ends.first()).toBeVisible({timeout:1000})}).toPass({timeout:10000});
 await expect.poll(() => ends.evaluateAll(els => els.filter(e => !e.classList.contains('row-swipe-half')).map(e => e.getAttribute('aria-label')))).toEqual(['꺼내기','이름 바꾸기','삭제']);
 await tap(page.locator('#soOrganizationList [data-row-swipe-key="restore"]'));
 await expect.poll(()=>hidden(page)).toEqual([arch]);
 // [이름 바꾸기] = 상세 ⋯ [이름 바꾸기]와 같은 창
 const r2=rowById(page,SECOND).locator('[data-so-org]'),second=await nameById(page,SECOND);
 await expect(async()=>{await swipe(r2,-430);await expect(ends.first()).toBeVisible({timeout:1000})}).toPass({timeout:10000});
 await tap(page.locator('#soOrganizationList [data-row-swipe-key="rename"]'));
 await expect(page.locator('#soEditHeading')).toHaveText('이름 바꾸기');await expect(page.locator('#soEditName')).toHaveValue(second);
 await page.locator('[data-so-close="soEditModal"]').click();await expect(page.locator('#soEditModal')).toBeHidden();
 // 오른쪽 밀기 = 이 화면의 '여러 개 선택'을 그 줄로 연다(선택만, 서버 쓰기 없음)
 await expect(async()=>{await swipe(r2,200);const pc=page.locator('#soOrganizationList [data-row-swipe-key="select"]');await expect(pc).toBeVisible({timeout:1000});await expect(page.locator('#soOrganizationList .so-pick-bar')).toBeHidden();await pc.dispatchEvent('click');if(!await page.locator('#soOrganizationList .so-pick-bar').isVisible())await pc.dispatchEvent('click');await expect(page.locator('#soOrganizationList .so-pick-bar')).toBeVisible({timeout:1000})}).toPass({timeout:10000});
 await expect(page.locator('#soOrganizationList [data-so-pick="ord-1"]')).toBeChecked();
 expect(await page.evaluate(()=>window.__orgDeletes)).toEqual([]);
 expect(errors).toEqual([]);
});

test('STAB109 열어 둔 밀기 칸은 목록이 모양을 바꿔 통째로 다시 그려져도 같은 줄에 그대로 남는다(목록 다시 그리기는 공용 keep 한 길)',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewportSize({width:390,height:860});await page.goto(base+'?orgs=order');
 const row=rowById(page,SECOND).locator('[data-so-org]'),ends=page.locator('#soOrganizationList [data-row-swipe-act="end"]');
 await expect(row).toBeVisible();
 await expect(async()=>{await swipe(row,-430);await expect(ends.first()).toBeVisible({timeout:1000})}).toPass({timeout:10000});
 const before=await page.evaluate(()=>document.querySelector('#soOrganizationList').innerHTML);
 // 목록 글(html)이 달라지는 다시 그리기: 보관 칸 펼침(사람이 펼친 값) + 조직 관리 화면 들어옴 신호(목록을 서버에서 다시 읽어 그림)
 await page.evaluate(()=>{document.querySelector('#soOrganizationList details.so-archived').open=true});
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('kptu:view-changed',{detail:{view:'team'}})));
 await expect.poll(()=>page.evaluate(()=>/so-archived[^>]*\sopen/.test(document.querySelector('#soOrganizationList').innerHTML))).toBe(true);
 expect(await page.evaluate(()=>document.querySelector('#soOrganizationList').innerHTML)).not.toBe(before);
 // 새로 그려진 같은 줄 뒤에 칸이 그대로 열려 있다(옛 줄과 함께 사라지지 않음)
 await expect(row.locator('+ .row-swipe-acts [data-row-swipe-key="archive"]')).toBeVisible();
 await expect.poll(() => ends.evaluateAll(els => els.filter(e => !e.classList.contains('row-swipe-half')).map(e => e.getAttribute('aria-label')))).toEqual(['보관','이름 바꾸기','삭제']);
 expect(errors).toEqual([]);
});

test('밀기 [삭제]는 지금 [삭제]와 같은 길(휴지통 + 확인 그대로)',async({page})=>{
 await page.setViewportSize({width:390,height:860});await page.goto(base+'?orgs=order');
 const row=rowById(page,FIRST).locator('[data-so-org]'),ends=page.locator('#soOrganizationList [data-row-swipe-act="end"]');
 await expect(async()=>{await swipe(row,-430);await expect(ends.first()).toBeVisible({timeout:1000})}).toPass({timeout:10000});
 await tap(page.locator('#soOrganizationList [data-row-swipe-key="delete"]'));
 // 확인 한 번 그대로(묻기 전에는 지우지 않는다)
 const ok=page.getByRole('button',{name:'휴지통으로'});await expect(ok).toBeVisible();expect(await page.evaluate(()=>window.__orgDeletes)).toEqual([]);
 await ok.click();
 await expect.poll(()=>page.evaluate(()=>window.__orgDeletes)).toEqual(['ord-0']);
 await expect(rowById(page,FIRST)).toHaveCount(0);
});

for(const width of [412,1280])test(`내 묶음 칸·묶음 만들기는 화면에서 내림(ORGM1): DOM에 없고 묶음 서버 함수를 부르지 않는다 ${width}px`,async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewportSize({width,height:900});await page.goto(base+'?orgs=order&collab=one');
 await expect(page.locator('#soOrganizationList .so-row').first()).toBeVisible();
 await expect(page.locator('#soOrganizationList details.so-archived')).toHaveCount(1);
 await expect(page.locator('details.so-collab,#soCollabPanel,[data-team-collab],[data-cg-group],[data-cg-form]')).toHaveCount(0);
 await expect(page.locator('#soOrganizationList')).not.toContainText('내 묶음');
 await openScreenMenu(page);
 await expect(page.locator('#soTeamMenu')).not.toContainText('묶음');
 await page.keyboard.press('Escape');
 expect(await page.evaluate(()=>window.__collabCalls||[])).toEqual([]);
 expect(errors).toEqual([]);
});

test('초대 링크(?view=team&join=…)로 와도 아무 일도 하지 않고 링크 글자만 주소에서 지운다(ORGM1)',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const token='c'.repeat(64);
 await page.setViewportSize({width:390,height:900});await page.goto(base+'?orgs=order&collab&view=team&join='+token);
 await expect(page.locator('#soOrganizationList .so-row').first()).toBeVisible();
 await expect.poll(()=>new URL(page.url()).searchParams.has('join')).toBe(false);
 expect(new URL(page.url()).searchParams.get('orgs')).toBe('order'); // 다른 주소 칸은 그대로
 await expect(page.locator('.cg-join,details.so-collab')).toHaveCount(0);
 expect(await page.evaluate(()=>window.__collabCalls||[])).toEqual([]); // 초대 엿보기·들어가기 모두 부르지 않음
 expect(errors).toEqual([]);
});
