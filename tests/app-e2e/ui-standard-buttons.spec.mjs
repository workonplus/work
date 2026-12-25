import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import { openSheetRow, sheetRow } from './helpers/today-sheet.mjs';
// UI-디자인기준 1/3 보완(8-9c2): 홈·바구니 버튼 높이 하나(홈 빠른 입력 [추가] 높이), 버튼 4종,
// 홈 빠른 입력 탭 종류 색, 홈 "할 일" 칸 제목, 바구니 AI 버튼 [⋯ 더보기], 다크 모드 끔.
test.use({hasTouch:true});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',stamp='2026-10-06T01:00:00.123456+00:00';
const n='10000000-0000-4000-8000-000000000002';
const look=locator=>locator.evaluate(el=>{const b=el.getBoundingClientRect(),s=getComputedStyle(el);return {height:b.height,fontSize:s.fontSize,fontWeight:s.fontWeight,radius:s.borderRadius,bg:s.backgroundColor,fg:s.color,border:s.borderTopColor,shadow:s.boxShadow,image:s.backgroundImage};});
const token=(page,name)=>page.evaluate(name=>{const e=document.createElement('span');e.style.color=`var(${name})`;document.querySelector('#appView').append(e);const c=getComputedStyle(e).color;e.remove();return c;},name);
async function open(page,width,dark=false){
 await page.setViewportSize({width,height:width<761?844:900});
 if(dark)await page.emulateMedia({colorScheme:'dark'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error')errors.push(e.text());});
 await openHome(page);
 const note={id:n,workspace_id:'w',occurred_at:stamp,updated_at:stamp,raw_text:'10/20 기자회견 자료',ai_export_allowed:true,archived_at:null,attachments:[{drive_file_id:'drive-a',file_name:'안내문.pdf',mime_type:'application/pdf',size_bytes:4096},{drive_file_id:'drive-h',file_name:'양식.hwp',mime_type:'application/x-hwp',size_bytes:8192}],metadata:{}};
 for(const t of ['app_suborganizations','app_suborganization_assignees','app_spaces','app_record_links'])await page.route(SB+'/rest/v1/'+t+'?**',r=>r.fulfill({json:[]}));
 await page.route(SB+'/rest/v1/app_notes?**',r=>{const q=new URL(r.request().url()).searchParams;if(r.request().method()!=='GET')return r.fulfill({status:500,json:{}});if(q.get('metadata'))return r.fulfill({json:[]});return r.fulfill({json:[note].slice(Number(q.get('offset')||0))});});
 await page.waitForFunction(()=>!!window.KPTUJournal&&!!document.querySelector('#homeView [data-journal-day]'));
 return errors;
}
// Every visible button-shaped control in a region: the same height, 13px, 500, 8px corners, no shadow or gradient.
// 재는 일은 바뀌지 않는 바깥 칸(region)의 evaluate 한 번 안에서 찾기까지 함께 한다: 업데이트를 열면 업무 자료에 이미 있는지 읽은 답이 와서
// (basket.js loadLibraryDocs → paintAttachments) 첨부 줄을 통째로 다시 그린다. 칸을 먼저 잡아 두고 재면(.all·evaluateAll은 찾기와 재기가 두 걸음)
// 그사이 떨어져 나간 옛 칸의 빈 값('')을 읽는다. checkVisibility + 크기 = Playwright :visible과 같은 뜻.
async function sameButtons(region,height,quickHeight=height){
 const measured=await region.evaluate((root,quickHeight)=>[...root.querySelectorAll('button,[data-basket-attachments] a,[data-basket-more] > summary')].filter(el=>{const b=el.getBoundingClientRect();return b.width>0&&b.height>0&&el.checkVisibility({visibilityProperty:true})}).flatMap(el=>{
  // 8-9e-2: the basket [⋯] is a small icon on phones and its menu rows are not button-shaped.
  // UI-디자인손질 6: the note's "‹ 바구니" (title-position back link) and its [⋯] icon are not button-shaped either.
  // BASKET-업데이트통합: the input's [크게] icon (home·basket) is an icon in the field like the clip, not a button shape.
  // UI-바구니상세개편: the [복사]·원문 toggle icons, photo previews and the files' small text links are not button shapes either.
  // UI-업데이트목록메뉴: the update row's [⋯] beside [복사] is the same small icon (as the note row's).
  // UI-PC바구니첨부버튼: the [📎 첨부] shared button (46px) is checked in basket-attach-button.spec.
  // UI-점검1030손질 C5: 정리함 '챙길 것'의 [다시 찾기]는 홈과 같은 글자 버튼(칩·상자 모양 아님, 28px·누르는 범위 44px은 ui-audit-1030.spec).
  // S52-20: 정리함 한 목록의 줄 버튼(공용 notice-box 줄, ③ 글자 버튼·⑥ 아이콘)과 다른 ③ 글자 버튼은 모양 시험(notice-box·forget-one-list)이 따로 본다.
  if(el.matches('.inbox-find,.nbx *,.row-act,.basket-row,.basket-clip,.home-quick-big,.icon-btn,.quick-text-link,.inbox-todo-link,.inbox-todo-source,.home-basket-link,.md-body *,.basket-more-menu *,.basket-back,[data-basket-note-more],.basket-icon-button,.basket-row-copy,.basket-row-more,.basket-file-thumb,.basket-file-link')||el.matches('.basket-more-trigger')&&innerWidth<761)return [];
  const box=el.getBoundingClientRect(),c=getComputedStyle(el),after=getComputedStyle(el,'::after');
  const s={height:box.height,fontSize:c.fontSize,fontWeight:c.fontWeight,radius:c.borderRadius,bg:c.backgroundColor,fg:c.color,border:c.borderTopColor,shadow:c.boxShadow,image:c.backgroundImage};
  // UI-버튼크기: 주 동작 버튼만 [추가] 높이(46px). 전환(홈 [업데이트 ▾|할 일]·바구니 [메모|노트])은 32px 상자 안 칸으로
  // 바깥쪽 모서리만 8px, 필터([미분류·전체·보관])는 32px 알약, PC [⋯ 더보기]는 32px 보조 버튼. 작은 것은 누르는 범위(::after) 44px.
  const want=(()=>{
   const seg=el.closest('.home-quick-modes');
   // VIEW-탭거르기통일: 공용 ⑤ 보기 바꾸기 — 붙은 네모 칸 32px(누른 직후 눌림 움직임으로 조금 작게 잴 수 있음), 모서리는 묶음 바깥 6px만(칸 자리마다 다름).
   if(seg)return {min:30,max:32,radius:''};
   // UI-창아래버튼통일(11/07): 창 아래 줄(.save-row) 안 저장·보조·지우기는 한 가족 — DESIGN-단추정리 ③(2026-11-28 사용자 선택 B)부터 28px.
   if(el.matches(':is(.modal-action-footer,.save-row) button:is(.primary,.secondary,.ghost,.danger)'))return {min:28,max:28,radius:'8px'};
   // UI-버튼작게 ①: 읽기 화면 아래 버튼은 한 줄 32px. UI-업데이트편집한줄: 수정 화면 버튼 줄과 [첨부 저장]도 32px.
   if(el.closest('.basket-read-actions,.basket-edit-actions')||el.matches('[data-basket-upload]'))return {min:32,max:32,radius:'8px'};
   return null;
  })();
  const h=el.matches('.home-quick-save')?quickHeight:el.matches('.primary,.quick-pill-primary,[data-basket-save]')?36:32;
  const reach=after.content==='none'?box.height:Math.max(box.height,parseFloat(after.height)||0,parseFloat(after.minHeight)||0);
  // VIEW-탭거르기통일: 보기 바꾸기의 고른 칸만 굵게(600), 그림자 없음.
  const strong=el.matches('.ds-seg .ds-seg-btn:is([aria-pressed="true"],[aria-checked="true"]),.ds-seg-group:has(> [aria-pressed="true"]) > [aria-pressed="true"]');
  return [{s,want,h,reach,strong,afterHeight:parseFloat(after.height),label:el.textContent}];
 }),quickHeight);
 for(const {s,want,h,reach,strong,afterHeight,label} of measured){
  if(want){expect(s.height,label).toBeGreaterThanOrEqual(want.min);expect(s.height,label).toBeLessThanOrEqual(want.max);if(want.radius)expect(s.radius,label).toBe(want.radius);else expect(s.radius,label).toMatch(/^(0px|6px 0px 0px 6px|0px 6px 6px 0px|6px)$/);expect(afterHeight,label).toBe(44);}
  // UI-PC버튼36: the quick input's [추가] is the input height on PC (quickHeight); other main buttons keep --ds-control-height.
  // UI-버튼전수조사(2026-10-24): 46px(--ds-control-height) 버튼은 없앴다. 채운 버튼(주 동작)은 36px(--kptu-control-height), 나머지는 작은 버튼 32px. 누르는 범위 44px.
  else{expect(Math.abs(s.height-h),label).toBeLessThanOrEqual(0.5);expect(s.radius,label).toBe('8px');expect(reach,label+' 누르는 범위').toBeGreaterThanOrEqual(44);}
  expect(s.fontSize).toBe('13px');expect(s.fontWeight).toBe(strong?'600':'500');if(!strong)expect(s.shadow).toBe('none');expect(s.image).toBe('none');
 }
 return measured.map(m=>m.s);
}
// 주 색으로 채운 단추(고른 칸 빼고)의 글자 — 역시 한 순간에 함께 잰다.
const filledIn=(region,primary)=>region.evaluate((root,primary)=>[...root.querySelectorAll('button')].filter(el=>{const b=el.getBoundingClientRect();return b.width>0&&b.height>0&&el.checkVisibility({visibilityProperty:true})&&getComputedStyle(el).backgroundColor===primary&&!el.matches('[aria-pressed="true"],[aria-checked="true"],.active')}).map(el=>el.textContent),primary);

for(const width of [390,1280])test(`home and basket buttons share the height and four kinds ${width}`,async({page})=>{
 const errors=await open(page,width);
 // QUICK-입력정리(2026-11-28): 홈 빠른 입력 막대([잊지 말기|할 일]·[추가])는 지웠다. 입력 줄 높이·[추가] 모양은 할 일·노트 입력칸 시험(pc-button-36·quick-row-height)이 본다.
 const height=parseFloat(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--ds-control-height')));
 const quickHeight=parseFloat(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--ds-quick-row-height'))),inputHeight=quickHeight; // NOTE-입력줄높이(S71-67): 빠른 입력 줄 40px
 expect(height).toBe(46);expect(quickHeight).toBe(40);
 const primary=await token(page,'--kptu-primary');
 // HOME-업무일지홈: 홈 할 일 칸 제목은 '할 일'(밀린 것은 '오늘 한 장' '못 한 것' 접힌 줄 — HOME-오늘한장).
 const tasks=page.locator('#homeView [data-journal-group="todo"]');
 await expect(tasks.locator('h4').first()).toContainText('할 일');await expect(tasks.locator('h4').first()).not.toContainText('밀린');
 await expect(tasks).toContainText('오늘 항목');await expect(sheetRow(page,'missed').locator('[data-sheet-count]')).toHaveText('1');await expect(tasks).not.toContainText('지연 항목');

 // Basket list: filters, [추가], the top line's small [다시 찾기] and the 챙길 것 chips (BASKET-정리함한화면: no [⋯ 더보기]).
 await page.evaluate(()=>window.KPTURouter.go('basket'));await expect(page.locator('[data-basket-row]')).toHaveCount(1);
 const basket=page.locator('#basketView');
 await expect(basket.locator('[data-basket-more]')).toHaveCount(0);
 for(const name of ['AI 분류 요청','분류 결과 입력','GPT 답변 가져오기'])await expect(basket.getByRole('button',{name,exact:true})).toHaveCount(0);
 await sameButtons(basket,height,quickHeight);
 const filled=await filledIn(basket,primary);
 // QUICK-입력정리: 잊지 말기 목록에는 [추가](손 입력칸)가 없다 — 주 색으로 채운 단추가 없다.
 expect(filled).toEqual([]);
 // UI-선택표시톤다운: 고른 필터는 연한 선택 바탕 + 테두리 선(주 색 채움은 [추가]만).
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);

 // Read view: actions and attachment controls share the height; 연결하기 filled, 할 일 만들기 task kind (UI-디자인손질 6),
 // 삭제 is a red item in the note's [⋯] menu.
 const row=page.locator(`[data-basket-row="${n}"]`);if(width<761)await row.tap();else await row.click();
 await expect(page.locator('[data-basket-read-text]')).toBeVisible();
 const detail=basket.locator('[data-basket-detail]');
 await expect(detail.locator('[data-basket-attachments] a')).toHaveCount(2);await expect(detail.locator('[data-basket-library-send]')).toHaveCount(2);await expect(detail.locator('[data-basket-hwp-edit]')).toHaveCount(1);
 // UI-바구니상세개편: the file controls are small text links (12px, no box) under the name and size.
 const fileLinks=await detail.evaluate(root=>[...root.querySelectorAll('.basket-file-link')].map(el=>[getComputedStyle(el).fontSize,getComputedStyle(el).borderTopStyle]));
 expect(fileLinks.length).toBeGreaterThanOrEqual(5);for(const l of fileLinks)expect(l).toEqual(['12px','none']); // 두 파일의 [Drive에서 열기]·[업무 자료로 보내기] + HWP [수정]은 늘 있다
 await sameButtons(detail,height);
 // UI-바구니상세버튼색: [연결하기]·[할 일 만들기]·[노트로 옮기기] share background, border and text color.
 const link=await look(detail.locator('[data-basket-link-open]')),task=await look(detail.locator('[data-basket-task-open]')),move=await look(detail.locator('[data-basket-to-note]'));
 expect(move.bg).toBe(await token(page,'--kptu-surface'));
 for(const b of [link,task])for(const k of ['bg','fg','border','fontWeight','shadow','image'])expect(b[k]).toBe(move[k]);
 await detail.locator('[data-basket-note-more]').click();
 const del=await look(detail.locator('[data-basket-delete]')),edit=await look(detail.locator('[data-basket-edit]'));// RC1-06(요청 #4207): [삭제]는 모든 메뉴에서 경고색, 다른 칸은 일반 글자.
 expect(del.fg,'삭제 글자는 경고색').toBe(await token(page,'--kptu-danger'));expect(edit.fg).not.toBe(await token(page,'--kptu-danger'));
 // Edit view: [수정 저장] is the one filled button.
 await detail.locator('[data-basket-edit]').click();await expect(detail.locator('[data-basket-save]')).toBeVisible();
 await sameButtons(detail,height);
 const editFilled=await filledIn(detail,primary);
 expect(editFilled).toEqual(['수정 저장']);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(errors).toEqual([]);
});

test('dark mode follows the device on home and basket (3/3 8-9e-3 turned it on for the whole app)',async({page})=>{
 const errors=await open(page,390,true);
 expect(await page.evaluate(()=>matchMedia('(prefers-color-scheme: dark)').matches)).toBe(true);
 const dark={bg:'rgb(22, 22, 19)',surface:'rgb(31, 31, 27)'};
 const colors=()=>page.evaluate(()=>{const s=getComputedStyle(document.documentElement);return {scheme:s.colorScheme,bg:getComputedStyle(document.body).backgroundColor,surface:getComputedStyle(document.querySelector('#homeView [data-journal-day]')).backgroundColor};});
 const home=await colors();expect(home.bg).toBe(dark.bg);expect(home.surface).toBe(dark.surface);expect(home.scheme).toContain('dark');
 await page.evaluate(()=>window.KPTURouter.go('basket'));await expect(page.locator('[data-basket-row]')).toHaveCount(1);
 expect(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor)).toBe(dark.bg);
 expect(errors).toEqual([]);
});
