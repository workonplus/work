import {test,expect} from '@playwright/test';
import {bootLibrary,libFolder,libDoc} from './helpers/library-folder-server.mjs';
import {screenFind} from './helpers/screen-find.mjs';
// LIB-위쪽한줄(요청함 11/09 11:01, 사용자 PC 'B' 11:24 · 폰 '가안' 11:28, 시안 docs/design/mockups/library-top-pc.html·library-top-phone.html):
// 폰·PC 경계는 사업 보고 위쪽과 같은 760px.
// - PC·펼친 폴드(761px~): 위 한 줄 = [폴더 ▾][분류: 전체 ▾] + 오른쪽 끝 [+][⋯] 작은 아이콘(S71-59, 찾기는 상단 줄 칸).
// - 폰(~760px, LOOK-다섯가지 ④): 앱 머리 줄 하나 = 제목 [폴더 ▾][분류: 전체 ▾] ……… ⌕·⋯, [+]는 아래 오른쪽에 떠 있다. ⌕ → 찾기 칸이 펼쳐지고 고르기는 본문 첫 줄로.
// 분류 칩 줄·'✎ 분류 수정' 줄 끝 버튼·묶기 칩 탭·아래 알약은 없다. 이름은 지어낸 것.
const FOLDERS=[libFolder('fa','top-a',{name:'가상 A'}),libFolder('fn',null,{name:'가상 N',sort_order:2048})];
const ITEMS=[{document_id:'a-1',folder_id:'fa'}];
const DOCS=[libDoc('a-1','top-a',{category:'정책',title:'가상 요구안'}),libDoc('a-2','top-a',{category:'투쟁',title:'가상 결의문'}),libDoc('m-1',null,{category:'회의'}),libDoc('n-1',null,{category:'교육',title:'가상 교육 자료'})];
const pick=page=>page.locator('#libraryCategoryPick');
const sheet=page=>page.locator('#libraryCategorySheet');
const row=(page,value)=>sheet(page).locator(`[data-sheet-value="${value}"]`);
const shownDocs=async page=>{await page.locator('#documentList details[data-lu-node]').evaluateAll(xs=>xs.forEach(x=>x.open=true));return page.locator('#documentList [data-lu-document]').evaluateAll(xs=>xs.map(x=>x.dataset.luDocument).sort())};
// 위쪽 칸들의 자리·높이를 한 번에 잰다(그려진 뒤 evaluate 한 번). S70-54: [+]·⋯는 맨 위 줄 단추 자리(.sf-tools), 찾기는 맨 위 칸.
const TOP=['#libraryGroupBy','#libraryCategoryPick','#newDocumentBtn','#libraryTopMenuBtn','#gsTopInput','#gsScreenInput','.mobile-shell-header .sf-open','.mobile-shell-header [data-mobile-view-name]'];
// V93-FT1: 폰 [파일|업무 자료] 탭 줄(하단바 위, .menu-sub-tabs-dock)은 공용 전환 줄이라 '떠 있는 것'에서 뺀다.
const measure=page=>page.evaluate(sels=>{
  const out={};for(const sel of sels){const el=document.querySelector(sel);if(!el){out[sel]=null;continue}const r=el.getBoundingClientRect(),cs=getComputedStyle(el);
    out[sel]={shown:!!el.getClientRects().length&&cs.visibility!=='hidden'&&r.width>1,x:r.x,right:r.right,mid:r.top+r.height/2,h:Math.round(r.height),pos:cs.position,text:el.textContent.trim()}}
  const bar=document.querySelector('#libraryView .lu-search-row').getBoundingClientRect();
  out.bar={x:bar.x,right:bar.right,top:bar.top,bottom:bar.bottom};
  out.fixed=[...document.querySelectorAll('#libraryView *')].filter(el=>el.getClientRects().length&&getComputedStyle(el).position==='fixed'&&!el.closest('.modal,[role="dialog"],.menu-sub-tabs-dock')).map(el=>el.id||el.className);
  out.overflow=document.documentElement.scrollWidth-innerWidth;
  return out;
},TOP);

for(const width of [390,884,1440])test(`자료실 ${width}: 찾기는 맨 위 칸 하나, [사업영역 ▾][분류 ▾]·⋯는 폰 머리 줄·PC 본문 첫 줄, [+]는 폰에서만 떠 있다 · 칩 줄·알약 없음`,async({page})=>{
  test.setTimeout(90000);
  const {s,errors}=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS,docs:DOCS});
  await expect(pick(page)).toHaveAccessibleName('분류: 회의 빼고');
  // 없앤 것: 분류 칩 줄·줄 끝 [✎ 분류 수정]·묶기 칩 탭(⑤)·이름표. S70-54: 화면 안 찾기 칸·⌕·✕·화면 안 제목 줄도 없다(자리째).
  await expect(page.locator('#libraryCategoryFilter,#manageLibraryBtn,#libraryView .library-filter-toolbar .ds-seg:not([data-menu-sub-tabs]),#libraryView [data-lu-group-chip]')).toHaveCount(0);
  await expect(page.locator('#documentSearch,#librarySearchOpen,#librarySearchClose,#libraryView .lu-top-title')).toHaveCount(0);
  await expect(page.locator('#libraryView .lu-filter-label:visible')).toHaveCount(0);
  await expect(page.locator('#libraryGroupBy option')).toHaveText(['폴더','사업영역','담당조직','분류','월별']);
  await expect(page.locator('#libraryGroupBy option:checked')).toHaveText('사업영역');
  // S56-11: [폴더 ▾]에 공용 ▾ 그림이 보인다(사업 보고 [목록 ▾]·사진 [사진 ▾]와 같은 고르기 상자). 바탕 줄임 표기로 지워지지 않게. UI-화살표선명: 그림은 벡터 세모 한 장(--ds-select-arrow).
  expect(await page.locator('#libraryGroupBy').evaluate(el=>getComputedStyle(el).backgroundImage)).toContain('data:image/svg+xml');
  // S56-11: [분류 ▾] 단추도 같은 공용 ▾ 그림·자리·바탕·선이다(글자 ▾ 없음).
  const look=sel=>page.locator(sel).evaluate(el=>{const c=getComputedStyle(el);return [c.backgroundImage,c.backgroundPosition,c.backgroundSize,c.backgroundColor,c.borderTopColor,c.borderTopWidth,c.borderRadius,c.height,c.paddingRight].join('|')});
  expect(await look('.lu-cat-pick')).toBe(await look('#libraryGroupBy'));
  expect(await page.locator('.lu-cat-pick').textContent()).not.toContain('▾');
  // [+]·⋯는 맨 위 줄 단추 자리 안.
  await expect(page.locator('.sf-tools:not([hidden]) #newDocumentBtn')).toBeVisible();await expect(page.locator('.sf-tools:not([hidden]) #libraryTopMenuBtn')).toBeVisible();
  await expect(page.locator(width>760?'#gsTopInput':'.mobile-shell-header .sf-open')).toBeVisible();
  const m=await measure(page);
  // 화면에 떠 있는 것(fixed)은 폰의 [+] 하나뿐(LOOK-다섯가지 ④). 가로 넘침 없음.
  expect(m.fixed).toEqual([]);expect(m['#newDocumentBtn'].pos).toBe(width<=760?'fixed':'relative');expect(m.overflow).toBeLessThanOrEqual(1);
  // 줄 안 칸은 같은 작은 높이(32px). 떠 있는 [+]만 44px.
  for(const sel of ['#libraryGroupBy','#libraryCategoryPick','#libraryTopMenuBtn'])expect(m[sel].h,sel).toBe(32);
  expect(m['#newDocumentBtn'].h).toBe(width<=760?44:32);expect(m['#newDocumentBtn'].text).toBe('+ 자료 등록');await expect(page.locator('#newDocumentBtn')).toHaveAccessibleName('자료 등록');
  const same=(a,b)=>expect(Math.abs(m[a].mid-m[b].mid),`${a}·${b} 같은 줄`).toBeLessThan(3);
  // 본문 첫 줄 = [사업영역 ▾][분류 ▾](왼쪽 끝부터).
  // V93-FT1: 폰 탭은 하단바 위라 이 줄에 없다. LOOK-다섯가지 ④로 [+]가 빠진 앱 머리 줄에 [사업영역 ▾][분류 ▾]가 390에서도 들어간다.
  same('#libraryGroupBy','#libraryCategoryPick');expect(m['#libraryGroupBy'].right).toBeLessThanOrEqual(m['#libraryCategoryPick'].x);
  if(width>760)expect(Math.abs(m['#libraryGroupBy'].x-m.bar.x)).toBeLessThan(2);
  if(width<=760){
    // 폰: 앱 머리 줄 = 제목 [사업영역 ▾][분류 ▾] ……… ⌕ ⋯.
    await expect(page.locator('#appView > .mobile-shell-header')).toBeVisible();
    const head='.mobile-shell-header [data-mobile-view-name]',open='.mobile-shell-header .sf-open';
    expect(m[head].text).toBe('업무 자료');
    for(const sel of ['#libraryGroupBy',open,'#libraryTopMenuBtn'])same(head,sel);
    expect(m[head].right).toBeLessThanOrEqual(m['#libraryGroupBy'].x);expect(m['#libraryCategoryPick'].right).toBeLessThanOrEqual(m[open].x);expect(m[open].right).toBeLessThanOrEqual(m['#libraryTopMenuBtn'].x);
    // ⌕ → 머리 줄에 '자료실에서 찾기' 칸. 쓰는 글자로 목록을 거르고, Esc는 글자를 비운다.
    const find=await screenFind(page);
    await expect(find).toBeVisible();await expect(find).toBeFocused();await expect(find).toHaveAttribute('placeholder','업무 자료에서 찾기');
    const fb=await find.boundingBox(),mb=await page.locator('#libraryTopMenuBtn').boundingBox();expect(Math.abs((fb.y+fb.height/2)-(mb.y+mb.height/2))).toBeLessThan(3);expect(fb.x+fb.width).toBeLessThanOrEqual(mb.x);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    await find.fill('결의');expect(await shownDocs(page)).toEqual(['a-2']);
    await find.press('Escape');await expect(find).toHaveValue('');
    expect(await shownDocs(page)).toEqual(['a-1','a-2','n-1']);
  }else{
    // PC 틀(S71-59 UI-화면메뉴안으로): 찾기는 상단 줄 칸, [+][⋯]는 맨 위 줄이 아니라 본문 첫 줄 [사업영역 ▾][분류 ▾] …… [+][⋯] 오른쪽 끝.
    const find=await screenFind(page);await expect(find).toHaveAttribute('placeholder','업무 자료에서 찾기');
    for(const sel of ['#newDocumentBtn','#libraryTopMenuBtn'])same('#libraryGroupBy',sel);
    await expect(page.locator('#appView>.app-topline :is(#newDocumentBtn,#libraryTopMenuBtn)')).toHaveCount(0);
    expect(m['#libraryCategoryPick'].right).toBeLessThanOrEqual(m['#newDocumentBtn'].x);expect(m['#newDocumentBtn'].right).toBeLessThanOrEqual(m['#libraryTopMenuBtn'].x);
    expect(m.bar.right-m['#libraryTopMenuBtn'].right).toBeLessThanOrEqual(2);
    expect(m['#libraryGroupBy'].mid).toBeGreaterThan(m['#gsTopInput'].mid+16);
    await find.fill('결의');expect(await shownDocs(page)).toEqual(['a-2']);await find.fill('');
  }
  // [폴더 ▾]: 고르면 묶기가 바뀌고 서버에 기억(지금처럼 library_view.group_by).
  await page.locator('#libraryGroupBy').selectOption({label:'폴더'});
  await expect(page.locator('#libraryGroupBy option:checked')).toHaveText('폴더');
  await expect(page.locator('#documentList details[data-lu-node="f:fa"]')).toHaveCount(1);
  await expect.poll(()=>s.libraryView?.group_by).toBe('folder');
  await page.locator('#libraryGroupBy').selectOption({label:'사업영역'});
  expect(await shownDocs(page)).toEqual(['a-1','a-2','n-1']);
  // [분류 ▾] → 창(폰·PC 모두 단추 아래 작은 창): 지금 켜진 분류가 체크, 회의는 빈 칸, 줄마다 자료 수. [모두 풀기] → 정책·투쟁 → [적용].
  await pick(page).click();
  await expect(sheet(page)).toBeVisible();
  const pb=await pick(page).boundingBox(),sb=await sheet(page).boundingBox();expect(sb.y).toBeGreaterThanOrEqual(pb.y+pb.height-1);
  await expect(row(page,'회의')).toHaveAttribute('aria-pressed','false');await expect(row(page,'정책')).toHaveAttribute('aria-pressed','true');
  await expect(row(page,'정책').locator('[data-lu-cat-count]')).toHaveText('1');await expect(row(page,'회의').locator('[data-lu-cat-count]')).toHaveText('1');await expect(row(page,'교섭').locator('[data-lu-cat-count]')).toHaveText('0');
  await sheet(page).locator('[data-lu-cat-clear]').click();
  await expect(row(page,'all')).toHaveAttribute('aria-pressed','true');await expect(row(page,'정책')).toHaveAttribute('aria-pressed','false');
  await row(page,'정책').click();await row(page,'투쟁').click();
  await expect(sheet(page).locator('[data-sheet-count]')).toHaveText('2개 선택됨');
  if(width<=760){const tabs=await page.locator('.mobile-tabs').boundingBox(),now=await sheet(page).boundingBox();expect(now.y+now.height).toBeLessThanOrEqual(tabs.y+1)}
  await sheet(page).locator('[data-sheet-save]').click();
  await expect(sheet(page)).toBeHidden();
  await expect(pick(page)).toHaveAccessibleName('분류: 투쟁 외 1');
  expect(await shownDocs(page)).toEqual(['a-1','a-2']);
  await expect.poll(()=>s.libraryView?.categories_off?.length).toBeGreaterThan(0);
  expect(s.libraryView.categories_off).not.toContain('정책');expect(s.libraryView.categories_off).not.toContain('투쟁');expect(s.libraryView.categories_off).toContain('회의');
  // [취소]는 바꾸지 않는다. [전체] 줄 = 모두.
  await pick(page).click();await row(page,'all').click();await sheet(page).locator('[data-sheet-cancel]').click();
  await expect(pick(page)).toHaveAccessibleName('분류: 투쟁 외 1');
  await pick(page).click();await row(page,'all').click();await sheet(page).locator('[data-sheet-save]').click();
  await expect(pick(page)).toHaveAccessibleName('분류: 전체');
  await expect.poll(()=>s.libraryView?.categories_off).toEqual([]);
  // '✎ 분류 수정' = 분류 수정 창(창 아래 줄 하나뿐).
  await pick(page).click();await expect(sheet(page).getByRole('button',{name:'분류 수정',exact:true})).toHaveCount(1);
  await sheet(page).locator('[data-lu-cat-edit]').click();
  await expect(sheet(page)).toBeHidden();await expect(page.locator('#libraryManageModal')).toBeVisible();
  await page.locator('#libraryManageClose').click();await expect(page.locator('#libraryManageModal')).toBeHidden();
  // 작은 [+] = 지금 자료 등록 창 그대로.
  if(width<=760)await expect(page.locator('#newDocumentBtn')).toBeVisible();
  await page.locator('#newDocumentBtn').click();await expect(page.locator('#documentModal')).toBeVisible();
  await page.screenshot({path:`test-results/library-top-row-${width}.png`});
  expect(errors).toEqual([]);
});

test('자료실 폰 412: [분류 ▾] 창 소분류는 들여 쓴 줄, 선택하면 그 소분류만',async({page})=>{
  test.setTimeout(60000);
  const docs=[libDoc('w-1',null,{category:'주간보고›확정본'}),libDoc('w-2',null,{category:'주간보고›개인본'}),libDoc('p-1',null,{category:'정책'})];
  const {errors}=await bootLibrary(page,412,{docs});
  await page.evaluate(async()=>{const m=await import('./document-categories.js');m.setDocumentCategories(['교섭','투쟁','교육','선전','정책','회의','주간보고','주간보고›확정본','주간보고›개인본','기타'])});
  await pick(page).click();
  const sub=row(page,'sub:주간보고›확정본');await expect(sub).toBeVisible();await expect(sub).toHaveAttribute('data-depth','1');
  await sub.click();
  await expect(row(page,'주간보고')).toHaveAttribute('aria-pressed','true');await expect(row(page,'정책')).toHaveAttribute('aria-pressed','false');
  await sheet(page).locator('[data-sheet-save]').click();
  await expect(pick(page)).toHaveAccessibleName('분류: 주간보고 › 확정본');
  expect(await shownDocs(page)).toEqual(['w-1']);
  expect(errors).toEqual([]);
});

test('자료실 폰 390: 머리 줄 ⌕로 찾기 칸을 펼치고, 비운 채 Esc면 접힘, 다른 화면이 자료실을 조직으로 걸러 열면 찾기 글자는 빔',async({page})=>{
  test.setTimeout(60000);
  const {errors}=await bootLibrary(page,390,{folders:FOLDERS,items:ITEMS,docs:DOCS});
  const head=page.locator('#appView > .mobile-shell-header'),open=head.locator('.sf-open'),name=head.locator('[data-mobile-view-name]');
  await expect(page.locator('#gsScreenInput')).toBeHidden();await expect(name).toHaveText('업무 자료');
  let find=await screenFind(page);await find.fill('요구');
  expect(await shownDocs(page)).toEqual(['a-1']);await expect(name).toBeHidden();
  // 글자를 지워도 칸에 있는 동안은 펼친 채.
  await find.fill('');await expect(find).toBeVisible();
  await page.keyboard.press('Escape');await expect(find).toBeHidden();await expect(open).toBeVisible();await expect(name).toBeVisible();
  // 다른 화면이 자료실을 조직으로 걸러 열면 찾기 글자는 빈다.
  find=await screenFind(page);await find.fill('가상');
  await page.evaluate(()=>window.KPTURouter.go('home'));await page.evaluate(()=>{window.KPTULibrary.showOrganization('org-1','가상 지부');window.KPTURouter.go('library')});
  await expect(page.locator('#gsScreenInput')).toHaveValue('');
  expect(errors).toEqual([]);
});

// STAB110a(#4292·#4297): 자료실은 처음 열 때 자료·폴더·분류 목록·화면 기억을 다 받은 뒤 한 번에 그린다. 전에는 먼저 끝난 화면 기억 읽기가
// (폴더 표를 먼저 읽은 뒤 기억한 묶기가 '폴더'면) 목록과 [분류 ▾] 단추를 미리 그려 — 글자는 보이는데 누르기는 아직 붙기 전이라 — 그때 누른
// 단추는 창을 열지 못했다(main 시험 간헐 실패). 그 읽기 순서(폴더 표 → 화면 기억, 자료는 아직)를 일부러 만들고, 그 사이 단추가 그려지지 않는지,
// 자료가 오면 그린 단추가 바로 창을 여는지 본다.
test('자료실 처음 열기 폰 412: 자료를 다 받기 전에는 [분류 ▾]를 미리 그리지 않고, 그린 단추는 누르면 바로 창이 열린다',async({page})=>{
  const {baseState,mockApp,signIn}=await import('./helpers/filter-chip-fixture.mjs');
  const {appOrigin}=await import('./helpers/test-origin.mjs');
  await page.setViewportSize({width:412,height:900});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const s=baseState();s.libraryView={group_by:'folder'};
  await mockApp(page,s);
  let release=null,held=0,foldersRead=null;const gate=new Promise(r=>{release=r}),folders=new Promise(r=>{foldersRead=r});
  page.on('requestfinished',r=>{if(new URL(r.url()).pathname==='/rest/v1/app_library_folders')foldersRead()});
  await page.route(u=>u.pathname==='/rest/v1/app_documents',async route=>{if(route.request().method()==='GET'){held++;await gate}return route.fallback()});
  await page.route(u=>u.pathname==='/rest/v1/app_profiles',async route=>{if(route.request().url().includes('select=library_view'))await folders;return route.fallback()});
  const viewRead=page.waitForResponse(r=>r.url().includes('/rest/v1/app_profiles')&&r.url().includes('select=library_view'));
  await signIn(page,`${appOrigin}/app/?view=library`);
  await viewRead;await expect.poll(()=>held).toBeGreaterThan(0);
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const pick=page.locator('#libraryCategoryPick');
  expect(await pick.getAttribute('data-label'),'자료를 받기 전에는 단추를 그리지 않는다').toBeNull();
  expect(await page.locator('#documentList [data-lu-node]').count(),'자료를 받기 전에는 목록을 그리지 않는다').toBe(0);
  release();
  await expect(pick).toHaveAttribute('data-label',/^분류: /);
  await pick.click();
  await expect(page.locator('#libraryCategorySheet')).toBeVisible();
  expect(errors).toEqual([]);
});

// STAB112(#4410 CI 간헐 실패 library-tree-view.spec.mjs '검색·종류 거르기 390'): 폰에서 찾기 칸을 펼친 채 비우고 [분류 ▾]를 누르면,
// 누르기 시작(pointerdown)에 찾기 칸이 접히며 머리 줄이 다시 재어져 [폴더 ▾][분류 ▾]가 앱 머리 줄로 옮겨졌다(menu-sub-tabs.js lift/lower) —
// 누르는 손가락 아래 단추가 문서에서 빠졌다 다시 붙으니 브라우저가 click을 단추가 아닌 옛 부모에 보내 창이 안 열렸다(손가락을 떼기 전 화면이 한 번 그려지면 늘).
// 손가락 누름처럼 누름과 뗌 사이에 화면이 한 번 그려지게 하고, 첫 누름에 창이 열리는지 본다.
test('자료실 폰 390: 찾기 칸을 펼쳐 비운 채 [분류 ▾]를 누르면(누름·뗌 사이 화면 그림) 첫 누름에 창이 열리고 찾기 칸은 접힌다',async({page})=>{
  test.setTimeout(60000);
  const {errors}=await bootLibrary(page,390,{folders:FOLDERS,items:ITEMS,docs:DOCS});
  const head=page.locator('#appView > .mobile-shell-header'),open=head.locator('.sf-open');
  await expect(pick(page)).toHaveAttribute('data-label',/^분류: /);
  const find=await screenFind(page);await find.fill('요구');await find.fill('');await expect(find).toBeVisible();
  const b=await pick(page).boundingBox();
  await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await page.mouse.up();
  await expect(sheet(page)).toBeVisible();
  await sheet(page).locator('[data-sheet-cancel]').click();await expect(sheet(page)).toBeHidden();
  await expect(find).toBeHidden();await expect(open).toBeVisible();
  expect(errors).toEqual([]);
});
