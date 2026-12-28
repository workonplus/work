import { appOrigin } from './helpers/test-origin.mjs';
// UI-PC자료실: PC 줄(B안 펼치기), 분류 여러 개 고르기(기본 회의 꺼짐), 폰 줄(M2 이름 다듬기), 거르기 줄.
// LIB-위쪽한줄(11/09 사용자 B·가안): 분류 칩 줄은 없고 위 줄 [분류: … ▾] 하나(공용 고르기 창), 묶기는 [폴더 ▾] 고르기 상자.
import {test,expect} from '@playwright/test';
import {baseState,mockApp,signIn} from './helpers/filter-chip-fixture.mjs';
import {expandLibraryTree} from './helpers/library-tree.mjs';
import {showAllLibraryCategories,pickLibraryCategories,toggleLibraryCategory,readLibraryCategories,libraryCategoriesReady} from './helpers/library-categories.mjs';
import {screenFind} from './helpers/screen-find.mjs';
import { fingerIfPhone } from './helpers/finger.mjs'; // S73-137: 폰 폭 = 손가락 기기(줄 ⋯는 손가락 기기에만, C11)

const OPEN=`${appOrigin}/tests/app-e2e/library-open-fixture.html`;
const LONG='가상 예시 자료 — 아주 긴 이름이 줄 끝을 넘어갈 때 잘리는지 확인하기 위한 시험용 제목 '.repeat(4).trim();
const doc=(id,title,category,date,extra={})=>({id,workspace_id:'workspace-1',project_id:'top-a',title,file_name:id+'.pdf',category,document_date:date,tags:[],drive_url:OPEN,created_at:'2026-10-01T00:00:00Z',...extra});
function state(extra=[]){
  const s=baseState();
  s.docs=[
    doc('long',LONG,'교섭','2026-10-15',{file_name:'long.hwp'}),
    doc('short','예시 안내문','선전','2026-10-14'),
    doc('meeting','가상 회의 결과','회의결과','2026-10-12'),
    doc('policy','시험용 표 자료','정책','2026-10-10',{file_name:'table.xlsx'}),
    doc('prefixed','261009_가상노조_교섭_본교섭_3차_요구안.hwp','교섭',null,{file_name:'p.hwp'}),
    doc('dated-prefix','260901_가상기관_보도자료_예시','선전','2026-10-08'),
    doc('plain','참고 자료 목록 (가나다순)','기타','2026-10-07'),
    doc('not-a-date','123456_시험용_묶음','기타','2026-10-06')
  ];
  s.docs.push(...extra);
  // 하위가 없는 프로젝트(세부 줄 숨김 확인용).
  s.spaces.push({...s.spaces.find(p=>p.id==='top-a'),id:'solo-1',name:'가상 단독 프로젝트',sort_order:80});
  return s;
}
async function boot(page,width,{scheme='light',extra=[]}={}){
  await page.setViewportSize({width,height:900});await fingerIfPhone(page,width);await page.emulateMedia({colorScheme:scheme});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  const s=state(extra);await mockApp(page,s);await signIn(page,`${appOrigin}/app/?view=library`);
  await page.waitForFunction(()=>window.KPTUViewLoader?.isLoaded('library'));
  // LIB-토글트리: 들어올 때는 맨 위 단만 보이므로 줄을 보는 시험은 모두 편다.
  await expandLibraryTree(page);await expect(page.locator('#documentList .lu-row').first()).toBeVisible();
  return {s,errors};
}
const rows=page=>page.locator('#documentList [data-lu-document]');
const ids=page=>rows(page).evaluateAll(els=>els.map(el=>el.dataset.luDocument));
const pick=page=>page.locator('#libraryCategoryPick');
const sheet=page=>page.locator('#libraryCategorySheet');
const sheetRow=(page,value)=>sheet(page).locator(`[data-sheet-value="${value}"]`);

test('PC: 잘린 이름만 펼치기 버튼, 그 줄만 펼치고 열지 않음, 이름을 누르면 열림, 날짜 열 맞춤',async({page})=>{
  const {errors}=await boot(page,1440);
  const long=page.locator('[data-lu-document="long"]'),expand=long.locator('[data-lu-expand]'),title=long.locator('.lu-row-title');
  await expect(expand).toBeVisible();await expect(expand).toHaveAttribute('aria-expanded','false');await expect(expand).toHaveAttribute('aria-label','전체 이름 보기');
  await expect(page.locator('[data-lu-document="short"] [data-lu-expand]')).toBeHidden();
  expect(await title.evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
  // 꺾쇠가 없는 줄도 같은 자리를 비워 날짜가 한 세로줄에 선다.
  const dateX=await page.locator('#documentList .lu-row-date').evaluateAll(els=>[...new Set(els.map(el=>Math.round(el.getBoundingClientRect().right)))]);expect(dateX).toHaveLength(1);
  const url=page.url();
  await expand.click();await expect(expand).toHaveAttribute('aria-expanded','true');await expect(expand).toHaveAttribute('aria-label','이름 접기');
  await expect(long).toHaveClass(/lu-expanded/);await expect(title).toHaveCSS('white-space','normal');
  expect(await title.evaluate(el=>el.scrollWidth<=el.clientWidth&&el.scrollHeight<=el.clientHeight+1)).toBe(true);
  expect(await title.evaluate(el=>Math.round(el.getBoundingClientRect().height/parseFloat(getComputedStyle(el).lineHeight)))).toBeGreaterThanOrEqual(2);
  await expect(page.locator('#documentList .lu-expanded')).toHaveCount(1);expect(page.url()).toBe(url);
  // 키보드로도 접고 편다. 버튼의 Enter는 자료를 열지 않는다.
  await expand.focus();await page.keyboard.press('Enter');await expect(expand).toHaveAttribute('aria-expanded','false');await expect(title).toHaveCSS('white-space','nowrap');expect(page.url()).toBe(url);
  expect(errors).toEqual([]);
  // FILE-누르면동작: 이 자료는 HWP이지만 자료 번호·Drive 파일 번호 없이 drive_url만 있어 내려받을 길이 없다 → 주소를 새 탭으로 연다. 이 화면은 그대로.
  const [tab]=await Promise.all([page.waitForEvent('popup'),title.click()]);await expect(tab).toHaveURL(/library-open-fixture/);await tab.close();expect(page.url()).toBe(url);
});

test('PC 중간 폭(900px)도 한 줄 배치·가로 넘침 없음',async({page})=>{
  const {errors}=await boot(page,900);
  await expect(page.locator('[data-lu-document="long"] [data-lu-expand]')).toBeVisible();await expect(page.locator('[data-lu-document="long"] .lu-row-title')).toHaveCSS('white-space','nowrap');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
});

for(const width of [1440,884,390])test(`분류: 기본은 회의만 꺼짐, 여러 개 선택, [전체], 검색 안내와 [켜기] ${width}`,async({page})=>{
  const {errors}=await boot(page,width);
  await expect(pick(page)).toHaveAccessibleName('분류: 회의 빼고');
  const st=await readLibraryCategories(page);expect(['전체',...st.names]).toEqual(['전체','교섭','투쟁','교육','선전','정책','회의','기타']);
  expect(st.names.filter(n=>!st.on.includes(n))).toEqual(['회의']);
  expect(await ids(page)).not.toContain('meeting');await expect(rows(page)).toHaveCount(7);
  // 여러 개: 교섭·기타를 끄면 그 둘만 빠지고, 회의를 켜면 함께 보인다.
  await toggleLibraryCategory(page,'교섭');await toggleLibraryCategory(page,'기타');
  await expect(pick(page)).toHaveAccessibleName('분류: 투쟁 외 3');
  expect((await ids(page)).sort()).toEqual(['dated-prefix','policy','short']);
  await toggleLibraryCategory(page,'회의');expect((await ids(page)).sort()).toEqual(['dated-prefix','meeting','policy','short']);
  // [전체] = 모두 켬. 기본 상태는 [회의]를 다시 끄면 된다.
  await pickLibraryCategories(page,[]);await expect(pick(page)).toHaveAccessibleName('분류: 전체');await expect(rows(page)).toHaveCount(8);
  await toggleLibraryCategory(page,'회의');await expect(pick(page)).toHaveAccessibleName('분류: 회의 빼고');await expect(rows(page)).toHaveCount(7);
  // 검색은 분류를 따르고, 꺼진 분류에 걸린 자료는 목록 아래에 알린다. [켜기]는 그 분류만 켠다.
  
  await (await screenFind(page)).fill('가상');
  expect((await ids(page)).sort()).toEqual(['dated-prefix','long','prefixed']);
  const hint=page.locator('.lu-off-hint');await expect(hint).toHaveText('회의 분류 1건은 꺼져 있어요 켜기');await expect(hint).toHaveAttribute('role','status');
  await hint.getByRole('button',{name:'켜기'}).click();await expect(pick(page)).toHaveAccessibleName('분류: 전체');await expect(page.locator('[data-lu-document="meeting"]')).toBeVisible();await expect(hint).toHaveCount(0);
  // 검색어가 없으면 안내도 없다.
  await toggleLibraryCategory(page,'회의');await (await screenFind(page)).fill('');await expect(page.locator('.lu-off-hint')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
});

test('분류: 들어올 때는 서버에 기억해 둔 상태(없으면 기본), 다른 화면이 특정 자료·담당조직으로 열면 모두 켬(저장 안 함)',async({page})=>{
  const {errors}=await boot(page,1280);
  await pickLibraryCategories(page,[]);await expect(pick(page)).toHaveAccessibleName('분류: 전체');
  // 자료실에 머문 채 다시 그리기(로그인 정보 갱신·같은 화면 다시 열기)는 들어오기가 아니므로 고른 분류를 지킨다.
  await page.evaluate(()=>window.KPTURouter.go('library',{source:'session',updateUrl:false}));await page.evaluate(()=>window.KPTURouter.go('library'));
  await expect(pick(page)).toHaveAccessibleName('분류: 전체');expect(await ids(page)).toContain('meeting');
  // LIB-보기기억: 다른 화면에 갔다 와도 마지막으로 고른 상태(모두 켬)가 서버 기억에서 돌아온다. 회의만 끄면 그 상태가 기억된다.
  await page.evaluate(()=>window.KPTURouter.go('home'));await expect(page.locator('#homeView')).toBeVisible();
  await page.evaluate(()=>window.KPTURouter.go('library'));await expect(pick(page)).toHaveAccessibleName('분류: 전체');expect(await ids(page)).toContain('meeting');
  await toggleLibraryCategory(page,'회의');await expect(pick(page)).toHaveAccessibleName('분류: 회의 빼고');
  await page.evaluate(()=>window.KPTURouter.go('home'));await expect(page.locator('#homeView')).toBeVisible();
  await page.evaluate(()=>window.KPTURouter.go('library'));await expect(pick(page)).toHaveAccessibleName('분류: 회의 빼고');expect(await ids(page)).not.toContain('meeting');
  // 다른 화면에서 회의 자료 하나를 짚어 열면(바구니 등): 그 자료가 보이도록 모두 켜고 그 줄에 초점.
  await page.evaluate(()=>window.KPTURouter.go('home'));await expect(page.locator('#homeView')).toBeVisible();
  // STAB-오늘흔들림: 걸기만 한다. 앱을 옮기는 약속을 이 호출에 붙잡으면, 앱이 주소 기록을 쓰는 순간 CI 브라우저가 문서는 그대로인데 이 호출만
  // 'Execution context was destroyed'로 끊는다(CI에서 붙잡음 100번 중 11번, 걸기만 100번 중 0번). 열렸는지는 아래 초점 확인이 본다.
  await page.evaluate(()=>{void import('/app/basket-library-send.js').then(m=>{m.requestLibraryDocument('meeting');window.KPTURouter.go('library')})});
  await expect(page.locator('[data-lu-document="meeting"]')).toBeFocused();await expect(pick(page)).toHaveAccessibleName('분류: 전체');
  // 담당조직으로 거른 자료실도 모든 분류가 켜진 채로 열린다.
  await page.evaluate(()=>window.KPTURouter.go('home'));await expect(page.locator('#homeView')).toBeVisible();
  await page.evaluate(()=>{window.KPTULibrary.showOrganization('org-1','가상 지부');window.KPTURouter.go('library')});
  await expect(page.locator('#libraryOrganizationFilter')).toBeVisible();await expect(pick(page)).toHaveAccessibleName('분류: 전체');
  // 그다음 평소처럼 들어오면 기억해 둔 상태(위에서 모두 켠 채 열린 것은 저장하지 않았으므로 [회의]만 꺼짐).
  await page.evaluate(()=>window.KPTURouter.go('home'));await page.evaluate(()=>window.KPTURouter.go('library'));await expect(pick(page)).toHaveAccessibleName('분류: 회의 빼고');
  expect(errors).toEqual([]);
});

const luminance=rgb=>{const [r,g,b]=rgb.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4});return 0.2126*r+0.7152*g+0.0722*b};
const contrast=(a,b)=>{const [x,y]=[luminance(a),luminance(b)].sort((p,q)=>q-p);return (x+0.05)/(y+0.05)};
// LIB-위쪽한줄: 꺼진 분류를 흐리게 보이던 칩 줄은 없다. [분류 ▾] 창 줄의 자료 수(보조 글자)도 읽을 만한 대비, 키보드 초점은 늘 보인다.
for(const scheme of ['light','dark'])test(`[분류 ▾] 단추·창 줄 자료 수는 대비 4.5:1 이상, 초점 표시 유지 ${scheme}`,async({page})=>{
  const {errors}=await boot(page,1280,{scheme});
  await libraryCategoriesReady(page);
  const look=locator=>locator.evaluate(el=>{const s=getComputedStyle(el);let n=el,bg='rgba(0, 0, 0, 0)';while(n&&/rgba\(0, 0, 0, 0\)|transparent/.test(bg)){bg=getComputedStyle(n).backgroundColor;n=n.parentElement}return {fg:s.color,bg,outline:s.outlineStyle,outlineWidth:s.outlineWidth}});
  const b=await look(pick(page));expect(contrast(b.fg,b.bg)).toBeGreaterThanOrEqual(4.5);
  await pick(page).click();await expect(sheet(page)).toBeVisible();
  const c=await look(sheetRow(page,'회의').locator('[data-lu-cat-count]'));expect(contrast(c.fg,c.bg)).toBeGreaterThanOrEqual(4.5);
  await sheet(page).locator('[data-sheet-cancel]').click();await expect(sheet(page)).toBeHidden();
  // 키보드 초점은 [폴더 ▾] → [분류 ▾] 차례로 보인다.
  await page.locator('#libraryGroupBy').focus();await page.keyboard.press('Tab');await expect(pick(page)).toBeFocused();
  const focused=await look(pick(page));expect(focused.outline).toBe('solid');expect(parseFloat(focused.outlineWidth)).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
});

// 날짜 우선순위는 폰·PC 같다: 자료 날짜 → 이름 앞 날짜 → 올린 날 + 올림.
for(const width of [1280,390])test(`날짜 우선순위(자료 날짜 → 이름 앞 날짜 → 올린 날 + 올림) ${width}`,async({page})=>{
  const {errors}=await boot(page,width,{extra:[doc('no-date','가상 날짜 없는 참고자료','기타',null,{file_name:'nd.pdf'})]});await showAllLibraryCategories(page);
  const d=id=>page.locator(`[data-lu-document="${id}"] .lu-row-date`);
  // 1) 자료 날짜가 있으면 그 날짜(이름 앞 날짜가 있어도 자료 날짜가 이긴다).
  await expect(d('short')).toHaveText('10.14');await expect(d('short')).not.toHaveClass(/upload/);
  await expect(d('dated-prefix')).toHaveText('10.08');await expect(d('dated-prefix')).not.toHaveClass(/upload/);
  // 2) 자료 날짜가 없고 이름이 날짜로 시작하면 그 날짜, 올림 없음.
  await expect(d('prefixed')).toHaveText('10.09');await expect(d('prefixed')).not.toHaveClass(/upload/);await expect(d('prefixed').locator('small')).toHaveCount(0);
  // PC는 이름을 그대로 둔다(날짜만 같은 규칙).
  if(width===1280)await expect(page.locator('[data-lu-document="prefixed"] .lu-row-title')).toHaveText('261009_가상노조_교섭_본교섭_3차_요구안.hwp');
  // 3) 둘 다 없으면 올린 날을 흐리게 + 작은 올림.
  await expect(d('no-date')).toHaveText('10.01 올림');await expect(d('no-date')).toHaveClass(/upload/);await expect(d('no-date').locator('small')).toHaveText('올림');
  const color=l=>l.evaluate(el=>getComputedStyle(el).color);expect(await color(d('no-date'))).not.toBe(await color(d('short')));
  // 날짜 모양이 아닌 숫자 앞머리(123456)는 이름 앞 날짜로 보지 않는다 → 자료 날짜.
  await expect(d('not-a-date')).toHaveText('10.06');
  expect(errors).toEqual([]);
});

test('폰 M2: 이름 다듬기(날짜 앞머리 → 오른쪽 날짜, 밑줄 → 띄어쓰기, 확장자 빼기), 원본 이름은 그대로 검색',async({page})=>{
  const {s,errors}=await boot(page,390);
  await showAllLibraryCategories(page);
  const name=id=>page.locator(`[data-lu-document="${id}"] .lu-row-title`),date=id=>page.locator(`[data-lu-document="${id}"] .lu-row-date`);
  // 자료 날짜가 없으면 이름 앞의 날짜를 오른쪽 날짜로 보인다.
  await expect(name('prefixed')).toHaveText('가상노조 교섭 본교섭 3차 요구안');await expect(date('prefixed')).toHaveText('10.09');
  // 자료 날짜가 있으면 그 날짜를 보이고, 이름 앞의 날짜는 이름에서만 뗀다.
  await expect(name('dated-prefix')).toHaveText('가상기관 보도자료 예시');await expect(date('dated-prefix')).toHaveText('10.08');
  // 날짜 앞머리가 없는 이름은 그대로.
  await expect(name('plain')).toHaveText('참고 자료 목록 (가나다순)');
  // 날짜가 아닌 숫자 앞머리(34월)는 떼지 않는다.
  await expect(name('not-a-date')).toHaveText('123456 시험용 묶음');
  // 줄 모양: 이름 위·종류/분류 아래, 펼치기 버튼 없음, 이름 2줄까지.
  const row=page.locator('[data-lu-document="prefixed"]'),kind=row.locator('.lu-file-kind'),tag=row.locator('.doc-category-tag');
  expect((await kind.boundingBox()).y).toBeGreaterThan((await name('prefixed').boundingBox()).y+10);expect(Math.abs((await kind.boundingBox()).y-(await tag.boundingBox()).y)).toBeLessThan(4);
  await expect(page.locator('#documentList [data-lu-expand]:visible')).toHaveCount(0);
  await expect(name('long')).toHaveCSS('-webkit-line-clamp','2');
  // 저장된 이름·메뉴 이름은 바뀌지 않는다.
  expect(s.docs.find(d=>d.id==='prefixed').title).toBe('261009_가상노조_교섭_본교섭_3차_요구안.hwp');
  // S73-137(C11): 마우스 PC는 줄 ⋯가 없다(우클릭). 손가락 기기면 ⋯ 이름이 원래 이름.
  if(await row.locator('.lu-more-trigger').count())await expect(row.locator('.lu-more-trigger')).toHaveAttribute('aria-label','자료 관리: 261009_가상노조_교섭_본교섭_3차_요구안.hwp');
  // 원본 이름(밑줄·날짜 포함)으로 검색된다.
  await (await screenFind(page)).fill('261009_가상노조');expect(await ids(page)).toEqual(['prefixed']);
  await (await screenFind(page)).fill('');
  // PC 폭으로 넓히면 원래 이름으로 다시 그린다.
  await page.setViewportSize({width:1280,height:900});await expect(name('prefixed')).toHaveText('261009_가상노조_교섭_본교섭_3차_요구안.hwp');
  await page.setViewportSize({width:390,height:844});await expect(name('prefixed')).toHaveText('가상노조 교섭 본교섭 3차 요구안');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
});

// UI-PC자료실 거르기 줄 → LIB-토글트리 → LIB-위쪽한줄(11/09): 위 한 줄 [폴더 ▾][분류 ▾][찾기][+][⋯], 이름표 없음.
// 담당조직·사업영역으로 걸러 열 때만 그 줄(이름표 + 칩)이 위 줄 아래에 낀다. '최근 올린 파일' 칸은 그 아래.
const box=locator=>locator.boundingBox();
for(const scheme of ['light','dark'])test(`PC 거르기 줄: 위 한 줄·담당조직 줄·프로젝트 줄은 다른 화면에서 걸러 열 때만 ${scheme}`,async({page})=>{
  const {errors}=await boot(page,1280,{scheme});
  const labels=page.locator('#libraryView .library-filter-toolbar .lu-filter-label:visible'),group=page.locator('#libraryGroupBy');
  await expect(labels).toHaveCount(0);await expect(page.locator('#documentProject')).toBeHidden();
  await expect(group.locator('option')).toHaveText(['폴더','사업영역','담당조직','분류','월별']);await expect(group).toHaveValue('project');
  // S70-54: 찾기는 맨 위 칸(상단 줄)이 겸하고, 본문 첫 줄은 [사업영역 ▾][분류 ▾] 둘.
  const search=await box(page.locator('#libraryView .lu-search-row')),g=await box(group),cat=await box(pick(page));
  expect(Math.abs((g.y+g.height/2)-(search.y+search.height/2))).toBeLessThan(3);expect(Math.abs((cat.y+cat.height/2)-(search.y+search.height/2))).toBeLessThan(3);
  await expect(await screenFind(page)).toHaveAttribute('placeholder','업무 자료에서 찾기');
  // '최근 올린 파일' 칸은 위 줄 아래.
  expect(await page.evaluate(()=>!!(document.querySelector('#libraryView .lu-search-row').compareDocumentPosition(document.querySelector('#libraryRecent'))&Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  // 빠짐9: [모두 펴기/접기]·[여러 개 고르기]·[새 폴더]는 위 줄 오른쪽 끝 ⋯ 하나(32px 아이콘, 누르는 범위 44px). 따로 뜬 글자 버튼은 없다.
  await expect(page.locator('#libraryExpandAll,#librarySelectBtn')).toHaveCount(0);
  // S71-59 UI-화면메뉴안으로: ⋯는 맨 위 줄이 아니라 화면 안 첫 줄(폴더·분류 고르기 줄) 오른쪽 끝.
  const more=page.locator('.sf-tools:not([hidden]) #libraryTopMenuBtn'),m=await box(more),view=await box(page.locator('#libraryView'));
  await expect(page.locator('#appView>.app-topline #libraryTopMenuBtn')).toHaveCount(0);
  await expect(page.locator('#libraryView .lu-search-row [data-screen-tools="line"] #libraryTopMenuBtn')).toBeVisible();
  expect(m.x).toBeGreaterThan(cat.x+cat.width);expect(view.x+view.width-(m.x+m.width)).toBeLessThanOrEqual(12);expect(Math.abs((m.y+m.height/2)-(search.y+search.height/2))).toBeLessThan(3);expect(Math.round(m.height)).toBe(32);expect(await more.evaluate(n=>Math.round(parseFloat(getComputedStyle(n,'::after').height)))).toBe(44);
  await expect(group).toHaveAttribute('aria-label','묶기');await expect(group).toHaveAttribute('aria-controls','documentList');
  expect(await page.locator('#libraryView .lu-filter-label').evaluateAll(els=>els.every(el=>el.getAttribute('aria-hidden')==='true'))).toBe(true);
  // 담당조직으로 걸러 들어오면 그 줄(이름표 + 칩)이 위 줄 아래에 낀다.
  await page.evaluate(()=>{window.KPTULibrary.showOrganization('org-1','가상 지부')});
  await expect(labels).toHaveText(['담당조직']);await expect(page.locator('#libraryOrganizationFilter')).toBeVisible();
  expect((await box(page.locator('#libraryOrganizationFilter'))).y).toBeGreaterThanOrEqual(search.y+search.height-1);
  await page.locator('#libraryOrganizationFilter [data-filter-value="all"]').click();await expect(labels).toHaveCount(0);
  // 프로젝트 상세의 자료 "전체 보기"처럼 다른 화면이 프로젝트 하나로 걸러 열면 [사업영역] 줄([전체 | 그 프로젝트])이 생긴다.
  await page.evaluate(()=>{document.querySelector('#documentProject').value='child-a1';window.KPTULibrary.render()});
  await expect(labels).toHaveText(['사업영역']);await expect(page.locator('#documentProject').getByRole('radio')).toHaveText(['전체','공공기관 기능개혁 대응 › 국토부 대응']);
  await page.locator('#documentProject [data-filter-value="all"]').click();await expect(labels).toHaveCount(0);await expect(page.locator('#documentProject')).toHaveJSProperty('value','all');
  await expect(page.locator('#newDocumentBtn')).toHaveClass(/\bds-new\b/);await expect(page.locator('#newDocumentBtn')).toHaveText('+ 자료 등록');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
});

// LIB-위쪽한줄 가안 → S70-54 → LOOK-다섯가지 ④: 폰 위쪽은 앱 머리 줄 한 줄(이름 [폴더 ▾][분류 ▾] ……… [⌕][⋯]), [+]는 아래 오른쪽에 떠 있다(자세한 동작은 library-top-row.spec.mjs).
test('폰 거르기 줄: 앱 머리 줄 한 줄, 이름표 없음, [+]만 아래에 떠 있다',async({page})=>{
  const {errors}=await boot(page,390);
  await expect(page.locator('#libraryView .lu-filter-label:visible')).toHaveCount(0);
  await expect(page.locator('#libraryCategoryFilter,#manageLibraryBtn')).toHaveCount(0);
  const title=await box(page.locator('.mobile-shell-header [data-mobile-view-name]')),find=await box(page.locator('.mobile-shell-header .sf-open')),more=await box(page.locator('#libraryTopMenuBtn')),g=await box(page.locator('#libraryGroupBy')),p=await box(pick(page));
  expect(Math.abs((title.y+title.height/2)-(find.y+find.height/2))).toBeLessThan(3);expect(Math.abs((more.y+more.height/2)-(find.y+find.height/2))).toBeLessThan(3);
  expect(Math.abs((g.y+g.height/2)-(p.y+p.height/2))).toBeLessThan(3);expect(Math.abs((g.y+g.height/2)-(title.y+title.height/2))).toBeLessThan(3);expect(g.x).toBeGreaterThanOrEqual(title.x+title.width);expect(p.x+p.width).toBeLessThanOrEqual(find.x);
  await expect(page.locator('#gsScreenInput')).toBeHidden();
  await expect(page.locator('#libraryGroupBy')).not.toHaveCSS('position','fixed');await expect(page.locator('#newDocumentBtn')).toHaveCSS('position','fixed');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
});

// UI-자료실편집버튼 → LIB-맨위다듬기 → LIB-위쪽한줄(11/09): '✎ 분류 수정'은 [분류 ▾] 창 아래 줄 하나뿐(칩 줄 끝 버튼 없음). 동작(분류 수정 창 열기)은 그대로.
for(const width of [1440,884,390])test(`'✎ 분류 수정'은 [분류 ▾] 창 안 하나 ${width}: 목록 칸 머리 버튼 없음, 누르면 분류 수정 창`,async({page})=>{
  const {errors}=await boot(page,width);
  await expect(page.getByRole('button',{name:'분류 수정',exact:true})).toHaveCount(0);
  expect(await page.locator('#libraryListCard .add-list-head button').evaluateAll(xs=>xs.map(x=>x.id))).toEqual([]);
  expect(await page.locator('#libraryView .lu-search-row .lu-pick-row > button:visible,.mobile-shell-header [data-screen-seg="head"] button:visible').evaluateAll(xs=>xs.map(x=>x.id))).toEqual(['libraryCategoryPick']); // S71-59: 같은 줄 끝 단추 자리(+·⋯)는 아래 .sf-tools
  expect(await page.locator('.sf-tools:not([hidden]) button:visible').evaluateAll(xs=>xs.map(x=>x.id))).toEqual(['newDocumentBtn','libraryTopMenuBtn']);
  await libraryCategoriesReady(page);await pick(page).click();
  const edit=sheet(page).getByRole('button',{name:'분류 수정',exact:true});
  await expect(edit).toHaveCount(1);await expect(edit).toBeVisible();await expect(edit).toHaveText('✎ 분류 수정');
  await edit.click();await expect(page.locator('#libraryManageModal')).toBeVisible();
  await page.locator('#libraryManageClose').click();await expect(page.locator('#libraryManageModal')).toBeHidden();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
});
