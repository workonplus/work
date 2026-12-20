import {showBasketRow} from './helpers/basket-more.mjs';
import {test,expect} from '@playwright/test';
import {pressName} from './helpers/area-org-picker.mjs';
import {openHome} from './helpers/home-entry.mjs';
import {noteMenuAction} from './helpers/note-menu.mjs';
import { chooseBasketKind, basketKindButton, openKindMenu, openForget } from './helpers/basket-kind.mjs';
import {openWriteFromEntry} from './helpers/write-opener.mjs';
import { closeNote } from './helpers/note-close.mjs';
import { segBox } from './helpers/seg-box.mjs';
import {screenFind} from './helpers/screen-find.mjs';
// UI-버튼작게(2026-10-18 사용자 결정):
// ① 바구니 노트·메모 읽기 화면 아래 버튼은 한 줄, 보이는 높이 32px(누르는 범위 44px), [연결하기]만 주 버튼 색. 첨부만 있는 메모도 같음. 노트는 UI-노트메뉴정리로 이 줄이 없어지고 [⋯] 안으로 들어갔다.
// ② (옛 큰 창의 서식 도구줄 28px 시험은 창과 함께 지웠다.)
// ③ 폰(760px 이하): 일정 [달력|할 일|일지|일기]·바구니 [메모|노트] 전환은 아래 탭 6칸 바로 위 한 줄(알약, 32px, 고른 쪽 회색).
//    자판이 뜨면 아래 탭과 함께 숨고, 공용 [+]는 전환 줄 바로 위. 노트·메모를 연 동안은 보이지 않는다. PC는 그대로 위.
// 캡처: UI_REVIEW_DIR=<폴더>가 있으면 390·1280 라이트·다크를 그 폴더에 남긴다(docs/review/ui-small-buttons/).
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const REVIEW=process.env.UI_REVIEW_DIR||'';
test.use({hasTouch:true});
const at='2026-10-05T01:00:00Z';
const row=extra=>({workspace_id:'w',title:null,journal_day:null,occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{},...extra});

async function fixture(page,{width=390,height=844,scheme='light'}={}){
 const errors=[],writes=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text());});
 await page.emulateMedia({colorScheme:scheme});
 await page.setViewportSize({width,height});
 await openHome(page);
 const rows=[
  row({id:'m1',kind:'basket',raw_text:'10/20 기자회견 준비 메모'}),
  row({id:'m2',kind:'basket',raw_text:'',attachments:[{drive_file_id:'drive-hwp',file_name:'임단협 요구안.hwp',mime_type:'application/x-hwp',size_bytes:2048}]}),
  row({id:'n1',kind:'note',title:'임금협상 정리',raw_text:'## 쟁점\n\n- 기본급 인상',updated_at:'2026-10-05T02:00:00Z'}),
 ];
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
  const req=r.request(),q=new URL(req.url()).searchParams;
  if(req.method()==='GET'){
   if(q.get('metadata'))return r.fulfill({json:[]});
   return r.fulfill({json:rows.filter(x=>(!q.get('kind')||q.get('kind')==='eq.'+x.kind)&&(!q.get('id')||q.get('id')==='eq.'+x.id)).slice(Number(q.get('offset')||0))});
  }
  writes.push({method:req.method(),url:req.url()});return r.fulfill({status:500,json:{}});
 });
 for(const t of ['app_suborganizations','app_suborganization_assignees','app_spaces'])await page.route(SB+'/rest/v1/'+t+'?**',r=>r.fulfill({json:[]}));
 await page.route(SB+'/rest/v1/app_record_links?**',r=>new URL(r.request().url()).searchParams.has('note_id')?r.fulfill({json:[]}):r.fallback());
 return {errors,writes};
}
const go=async(page,view)=>{await page.evaluate(v=>window.KPTURouter.go(v),view);await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe(view);};
const tap=async(page,locator,width)=>{await expect(locator).toBeVisible();if(width<761)await locator.tap();else await locator.click();};
const paint=(page,prop,name)=>page.evaluate(([prop,name])=>{const e=document.createElement('span');e.style[prop]=`var(${name})`;document.querySelector('#appView').append(e);const c=getComputedStyle(e)[prop];e.remove();return c;},[prop,name]);
// Visible box and the ::after press area (centred on the button).
const measure=locator=>locator.evaluate(el=>{const r=el.getBoundingClientRect(),a=getComputedStyle(el,'::after');
 const top=r.top+parseFloat(a.top),h=parseFloat(a.height),hits=[r.top+r.height/2,top+1,top+h-1].map(y=>document.elementFromPoint(r.left+r.width/2,y)?.closest('button')===el);
 return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom,hit:h,hits,bg:getComputedStyle(el).backgroundColor,radius:getComputedStyle(el).borderTopLeftRadius};});
// The phone keyboard as most Android browsers show it: only the visual viewport shrinks (as in ui-keyboard-tabbar.spec).
const keyboard=(page,open)=>page.evaluate(open=>{if(open)Object.defineProperty(window.visualViewport,'height',{configurable:true,value:444});else delete window.visualViewport.height;visualViewport.dispatchEvent(new Event('resize'));},open);
const noWideScroll=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);

async function readRow(page,actions,labels,width){
 await expect(actions.getByRole('button')).toHaveText(labels);
 const boxes=[];for(const b of await actions.getByRole('button').all())boxes.push(await measure(b));
 for(const [i,b] of boxes.entries()){
  expect(b.h,labels[i]).toBe(32);expect(b.hit,labels[i]).toBe(44);expect(b.hits,labels[i]).toEqual([true,true,true]);
  expect(Math.abs(b.y-boxes[0].y),labels[i]).toBeLessThan(1);
  if(i)expect(b.x,labels[i]).toBeGreaterThan(boxes[i-1].right);
 }
 expect(boxes.at(-1).right).toBeLessThanOrEqual(width);
 return boxes;
}

for(const width of [390,1280]){
 test(`① 읽기 화면 아래 버튼: 한 줄·32px·누르는 범위 44px, 세 버튼 같은 모양 (노트·메모·첨부 메모) ${width}`,async({page})=>{
  const f=await fixture(page,{width});
  const surface=await paint(page,'backgroundColor','--kptu-surface');
  await go(page,'basket');
  // 노트 (UI-노트메뉴정리): 본문 아래 [수정][연결하기] 줄이 없다. 수정·연결하기는 맨 위 한 줄의 [⋯] 안에 있다.
  await openKindMenu(page,'note');await tap(page,basketKindButton(page,'note'),width);
  await tap(page,page.locator('[data-note-row="n1"]'),width);
  await expect(page.locator('[data-note-read-actions]')).toHaveCount(0);
  await expect(page.locator('[data-note-detail]').getByRole('button',{name:'연결하기',exact:true})).toHaveCount(0);
  expect(await noWideScroll(page)).toBe(true);
  // The ⋯ still does what the buttons did: [수정] opens the edit view, [취소] returns to the read view.
  await noteMenuAction(page,'data-note-edit',{width});
  await expect(page.locator('[data-note-editor]')).toBeVisible();
  await tap(page,page.locator('[data-note-cancel]'),width);await expect(page.locator('[data-note-more]')).toBeVisible();
  await closeNote(page);
  // 메모: [연결하기][할 일 만들기][노트로 옮기기] — 같은 규칙, 세 버튼 모두 같은 모양(UI-바구니상세버튼색).
  await openForget(page);
  await showBasketRow(page,'m1');
  await tap(page,page.locator('[data-basket-row="m1"]'),width);
  const memoRow=page.locator('[data-basket-read-actions]');
  const memo=await readRow(page,memoRow,['연결하기','할 일 만들기','노트로 옮기기'],width);
  expect(memo[0].bg).toBe(surface);expect(memo[1].bg).toBe(surface);expect(memo[2].bg).toBe(surface);
  await tap(page,memoRow.getByRole('button',{name:'할 일 만들기',exact:true}),width);
  await expect(page.locator('[data-basket-manual]')).toBeVisible();await expect(memoRow).toBeHidden();
  await page.keyboard.press('Escape');
  await go(page,'home');await go(page,'basket');
  // 첨부만 있는 메모 화면도 같은 규칙.
  await showBasketRow(page,'m2');
  await tap(page,page.locator('[data-basket-row="m2"]'),width);
  await expect(page.locator('[data-basket-file-card="drive-hwp"]')).toBeVisible();
  await readRow(page,page.locator('[data-basket-read-actions]'),['연결하기','할 일 만들기','노트로 옮기기'],width);
  expect(await noWideScroll(page)).toBe(true);
  expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
 });
}

test('③ 폰: 일정·정리함 전환은 아래 탭 바로 위 한 줄(알약 32px, 고른 쪽 테마 주 색), 고르면 화면이 바뀌고 [+]는 그 위',async({page})=>{
 const f=await fixture(page);
 const tabs=page.locator('#appView > .mobile-tabs'),tabsTop=(await tabs.boundingBox()).y;
 const segOn=await paint(page,'backgroundColor','--ds-pick-bg'),clear=await paint(page,'backgroundColor','--kptu-surface');
 async function dock(switchSel,labels,picked){
  const sw=page.locator(switchSel);await expect(sw).toBeVisible();
  // APP-위여백: 폰 머리줄은 화면 이름이 있을 때만 자리를 차지한다(홈은 없음). 이 화면(일정·할 일·일기)의 머리줄을 잰다.
  const header=await page.locator('.mobile-shell-header').boundingBox();
  await expect(sw.getByRole('button')).toHaveText(labels);
  const b=await segBox(sw);
  // A 44px row right on top of the tabs; the 32px pill sits in its middle, centred across the screen.
  expect(Math.round(b.height)).toBe(32);expect(Math.round(tabsTop-(b.y+b.height))).toBe(6);expect(Math.abs(b.x+b.width/2-195)).toBeLessThanOrEqual(1);
  expect(b.y).toBeGreaterThan(header.y+header.height+300);
  const cells=[];for(const c of await sw.getByRole('button').all())cells.push(await measure(c));
  // VIEW-탭거르기통일: 칸은 붙은 네모 칸(보이는 높이 32px), 고른 칸만 사람별 바탕색(--ds-pick-bg), 안 고른 칸은 흰 바탕.
  for(const [i,c] of cells.entries()){expect(c.h).toBe(32);expect(c.hit).toBe(44);expect(c.hits).toEqual([true,true,true]);expect(c.bg).toBe(labels[i]===picked?segOn:clear);}
  expect(cells[0].radius).toBe('6px');
  // The row behind the pill is filled (nothing from the page shows through between the pill and the tabs).
  expect(await page.evaluate(([x,y])=>!!document.elementFromPoint(x,y)?.closest('.schedule-switch'),[20,b.y+b.height/2])).toBe(true);
  return b;
 }
 const fabOf={calendar:'#calendarView .calendar-toolbar #newEventBtn',diary:'#diaryRoot #newDiaryBtn'};
 // S48-6 UI-폰달력월보기 결정 6: 달력·일기 [+]는 전환 줄 안 오른쪽 끝(알약과 같은 줄, 같은 높이 32px).
 const fabAbove=async(sel,row)=>{const b=await page.locator(sel).boundingBox();expect(Math.round(b.y)).toBe(Math.round(row.y));expect(Math.round(b.height)).toBe(32);expect(b.x).toBeGreaterThan(row.x+row.width);};
 // 일정: [달력] → [할 일] → [일기] (HOME-업무일지홈: 업무일지는 홈), each choice changes the screen; the [+] stays at one spot above the row.
 await page.locator('.mobile-tabs [data-mobile-schedule-tab]').click();
 await expect(page.locator('#calendarView')).toBeVisible();
 let row=await dock('#calendarView .schedule-switch',['달력','할 일','하루 기록','돌아보기'],'달력');
 await fabAbove(fabOf.calendar,row);const spot=await page.locator(fabOf.calendar).boundingBox();
 for(const [view,label] of [['tasks','할 일'],['diary','하루 기록'],['calendar','달력']]){
  await page.locator(`#appView .view-panel:not(.hidden) > .schedule-switch [data-view="${view}"]`).tap();
  await expect(page.locator(`#${view}View`)).toBeVisible();await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe(view);
  row=await dock(`#${view}View .schedule-switch`,['달력','할 일','하루 기록','돌아보기'],label);
  if(fabOf[view]){const b=await page.locator(fabOf[view]).boundingBox();expect({x:Math.round(b.x),y:Math.round(b.y)}).toEqual({x:Math.round(spot.x),y:Math.round(spot.y)});}
 }
 // 달력 끝 여백(::after)이 탭 + 전환 줄 + 8(48 + 44 + 8, S49-8: 하단바 48px): 끝까지 내려도 마지막 줄이 가리지 않는다.
 expect(await page.locator('#calendarView').evaluate(el=>getComputedStyle(el,'::after').height)).toBe('100px');
 // 할 일 목록 끝 여백: [+] 대신 늘 보이는 입력 칸(UI-할일입력) 높이 + 전환 줄 + 16.
 await go(page,'tasks');const quickH=await page.locator('#tasksView .home-quick').evaluate(el=>Math.ceil(el.getBoundingClientRect().height));
 expect(await page.locator('#tasksView').evaluate(el=>getComputedStyle(el).paddingBottom)).toBe(`${quickH+44+16}px`);
 await go(page,'calendar');
 // BASKET-정리함한화면: 정리함은 한 화면(위 챙길 것 칸·아래 업데이트 칸)이라 아래 탭 위 전환 줄이 없다. [노트]는 [메뉴] 안 독립 메뉴.
 await openForget(page);
 await expect(page.locator('#basketView .basket-kind-switch')).toHaveCount(0);await expect(page.locator('.inbox-pane-switch')).toHaveCount(0);
 await expect(page.locator('#basketView')).toBeVisible();await expect(page.locator('#calendarView')).toBeHidden();
 await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--kptu-switch-dock').trim()||'0px')).toBe('0px');
 const basketTabsTop=(await page.locator('.mobile-tabs').boundingBox()).y;
 // QUICK-입력정리(2026-11-28): 잊지 말기 목록에는 손 입력칸이 없다.
 await expect(page.locator('#basketView [data-basket-list] .home-quick')).toHaveCount(0);
 // S52-20 → S71-29 → S71-58 → RADAR-AI없앰(2026-12-12): 앱 머리 줄에 ↻(다시 찾기)는 없고, 그 아래 한 목록.
 await expect(page.locator('[data-sf-tools="forget"],[data-inbox-find]')).toHaveCount(0);
 const head=await page.locator('#appView > .mobile-shell-header').boundingBox(),listBox=await page.locator('#basketView [data-forget-section]').boundingBox();
 expect(head.y+head.height).toBeLessThanOrEqual(listBox.y+1);
 await openKindMenu(page,'note');await basketKindButton(page,'note').tap();
 await expect(page.locator('[data-note-row="n1"]')).toBeVisible();
 await expect(page.locator('#basketView #newNoteBtn')).toHaveCount(0);
 // NQ1(2026-12-09): 노트 목록에는 입력 줄이 없고 [+ 새 노트]는 아래 탭 바로 위 전환 줄 오른쪽 끝(네모 작은 +).
 await expect(page.locator('#basketView [data-note-list] .home-quick')).toHaveCount(0);
 const noteNew=await page.locator('#basketView [data-note-list] [data-note-new]').boundingBox();expect(noteNew.y+noteNew.height).toBeLessThanOrEqual(basketTabsTop+1);
 // An opened note (head: title and ⋯, no back button) keeps the list head hidden, as before (#660 ⑥); it comes back on close.
 await page.locator('[data-note-row="n1"]').tap();await expect(page.locator('[data-note-more]')).toBeVisible();
 await closeNote(page);await expect(page.locator('[data-note-row="n1"]')).toBeVisible();
 // The same for an opened memo.
 await openForget(page);await showBasketRow(page,'m1');
 await page.locator('[data-basket-row="m1"]').tap();await expect(page.locator('[data-basket-close]')).toBeVisible();
 await page.locator('[data-basket-close]').tap();await expect(page.locator('#basketView [data-basket-list]')).toBeVisible();
 // One painter per screen: each switch is the screen's own element, there is no second copy anywhere.
 expect(await page.locator('.schedule-switch').count()).toBe(3);await expect(page.locator('#homeView > .schedule-switch')).toHaveCount(0);expect(await page.locator('.basket-kind-switch').count()).toBe(0);expect(await page.locator('.inbox-pane-switch').count()).toBe(0);
 for(const v of ['calendar','tasks','diary'])expect(await page.locator(`#${v}View > .schedule-switch`).count()).toBe(1);
 expect(await noWideScroll(page)).toBe(true);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

test('③ 폰: 자판이 뜨면 전환 줄·아래 탭이 함께 숨고, 내려가면 둘 다 돌아온다(일정·정리함)',async({page})=>{
 const f=await fixture(page);
 const tabs=page.locator('#appView > .mobile-tabs');
 // [할 일] 빠른 입력칸에 초점 → 자판(QUICK-입력정리: 잊지 말기 손 입력칸은 지움).
 await openForget(page);
 const sw=page.locator('#appView > .mobile-tabs');await expect(sw).toBeVisible();
 await page.evaluate(()=>window.KPTURouter.go('tasks'));await page.locator('#tasksView .home-quick [data-quick-input]').focus();await keyboard(page,true);
 await expect(page.locator('body')).toHaveClass(/kptu-mobile-keyboard/);
 await expect(tabs).toBeHidden();await expect(sw).toBeHidden();
 // The switch row is hidden with the keyboard (its dock height is 0), and the input sits right on the keyboard.
 expect(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--kptu-switch-dock').trim())).toBe('0px');
 await expect.poll(async()=>{const b=await page.locator('#tasksView .home-quick').boundingBox();return Math.round(b.y+b.height);}).toBe(444);
 await keyboard(page,false);await page.evaluate(()=>{document.activeElement?.blur?.();window.KPTURouter.go('basket');});
 await expect(tabs).toBeVisible();await expect(sw).toBeVisible();
 // 노트 검색칸도 같은 공용 감지.
 await openKindMenu(page,'note');await basketKindButton(page,'note').tap();await (await screenFind(page)).focus();await keyboard(page,true);
 await expect(tabs).toBeHidden();await expect(sw).toBeHidden();
 await keyboard(page,false);await expect(tabs).toBeVisible();await expect(sw).toBeVisible();await expect(page.locator('#basketView [data-note-list] [data-note-new]')).toBeVisible();
 // 일정 [일기]: 글 칸에 초점 → 자판.
 await (await screenFind(page)).blur();
 await page.locator('.mobile-tabs [data-mobile-schedule-tab]').tap();
 await page.locator('#appView .view-panel:not(.hidden) > .schedule-switch [data-view="diary"]').tap();
 const diarySwitch=page.locator('#diaryView .schedule-switch');await expect(diarySwitch).toBeVisible();
 await page.locator('#diaryRoot #newDiaryBtn').tap();
 // The editor focuses its heading one frame after it opens: wait for it, or that focus can land after ours and the
 // keyboard check sees a heading (not a text field) focused.
 await expect(page.locator('#diaryRoot #diaryEditorTitle')).toBeFocused();
 const text=page.locator('#diaryRoot [data-diary-text] .ProseMirror');await expect(text).toBeVisible();await text.focus();await expect(text).toBeFocused();await keyboard(page,true);
 await expect(tabs).toBeHidden();await expect(diarySwitch).toBeHidden();
 await keyboard(page,false);await expect(tabs).toBeVisible();await expect(diarySwitch).toBeVisible();
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

test('③ 폰: 전환 줄이 있는 정리함·일정에서 고르기 창은 전환 줄을 덮지 않고, 고른 뒤 같은 자리 누름이 전환 줄로 가지 않음',async({page})=>{
 const f=await fixture(page);
 const settle=sheet=>sheet.evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
 async function aboveRow(sheet,row){
  const box=await sheet.boundingBox(),r=await segBox(row),tabs=await page.locator('#appView > .mobile-tabs').boundingBox();
  // The row is 44px on the tabs. S54-04·05(사용자 11/08 B안·21:20): 폰도 버튼으로 연 고르기 창은 누른 버튼 바로 아래 작은 창이라
  // 창 아래 끝이 전환 줄 바로 위에 붙지 않는다(옛 '아래 시트' 기대 = tabs.y-44와 같음은 뺐다). 지키는 것은 그대로: 전환 줄·탭을 덮지 않음.
  expect(box.y+box.height).toBeLessThanOrEqual(r.y-6+0.5);expect(box.y+box.height).toBeLessThanOrEqual(tabs.y-44+0.5);
  for(const item of await sheet.locator('[data-sheet-value]').filter({visible:true}).all()){const b=await item.boundingBox();expect(b.y+b.height).toBeLessThanOrEqual(tabs.y-44);}
 }
 // 바구니 빠른 입력은 [바구니] 한 가지라 고르기 시트가 없다. 전환 줄이 보이는 일정 화면에서 일정 창 [할 일]의 프로젝트 고르기로 본다.
 await page.locator('.mobile-tabs [data-mobile-schedule-tab]').tap();
 const row=page.locator('#calendarView .schedule-switch');await expect(row).toBeVisible();
 await page.waitForFunction(()=>window.KPTUCalendarPlus);
 await page.locator('#calendarView .calendar-toolbar #newEventBtn').tap();
 await expect(page.locator('#eventModal')).toBeVisible();
 await page.locator('[data-event-mode="task"]').tap();
 await page.locator('#eventTaskProject').tap();
 const sheet=page.locator('#areaOrgPickSheet');await expect(sheet).toHaveAttribute('open','');await settle(sheet);
 await aboveRow(sheet,row);
 // Pick the lowest row at its bottom edge, then press the same spot again: it must not reach the switch row.
 const last=await sheet.locator('.aop-list [data-sheet-value]').filter({visible:true}).last().boundingBox(),x=last.x+last.width/2,y=last.y+last.height-2;
 await page.touchscreen.tap(x,y);await expect(sheet).not.toHaveAttribute('open','');
 await page.touchscreen.tap(x,y);
 expect(await page.evaluate(()=>window.KPTURouter.current)).toBe('calendar');
 await expect(page.locator('#eventModal')).toBeVisible();
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// BASKET-노트입력창 (2026-10-22 사용자 결정): PC(≥1024)에는 바구니 화면 위 [업데이트 | 노트]가 없다 — 사이드바 [바구니] 아래
// [업데이트]·[노트]가 맡는다. 필터 줄은 그대로 목록 위.
test('③ PC 1280: 정리함 화면 위에 [업데이트|노트] 전환 없음([노트]는 사이드바 독립 줄), 일정 전환도 보이지 않음, [+]·아래 탭 없음',async({page})=>{
 const f=await fixture(page,{width:1280,height:900});
 await go(page,'basket');
 const sw=page.locator('#basketView .basket-kind-switch');await expect(sw).toHaveCount(0);
 // NAV-잊지말기메뉴뺌: 왼쪽 메뉴에 [잊지 말기] 줄은 없고 [노트]만(잊지 말기는 홈 줄로).
 const sub=page.locator('#appView > .app-nav :is([data-view="basket"],[data-basket-kind-nav])');await expect(sub).toHaveText(['노트']);
 // RADAR-AI없앰(2026-12-12): 맨 위 줄 ↻(다시 찾기)는 없다. 목록은 맨 위 줄 아래.
 await expect(page.locator('[data-sf-tools="forget"],[data-inbox-find]')).toHaveCount(0);
 const top=await page.locator('#appView > .app-topline').boundingBox(),rows=await page.locator('#basketView [data-basket-rows]').boundingBox();
 expect(top.y+top.height).toBeLessThanOrEqual(rows.y+1);
 await sub.nth(0).click();await expect(page.locator('[data-note-row="n1"]')).toBeVisible();
 await openForget(page);await expect(page.locator('#basketView [data-basket-list]')).toBeVisible();
 await expect(page.locator('.mobile-tabs')).toBeHidden();
 for(const v of ['calendar','tasks']){await go(page,v);await expect(page.locator(`#${v}View .schedule-switch`)).toBeHidden();}
 expect(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--kptu-switch-dock').trim()||'0px')).toBe('0px');
 expect(f.errors).toEqual([]);
});

if(REVIEW){
 for(const scheme of ['light','dark'])for(const width of [390,1280]){
  test(`캡처 ${width} ${scheme}`,async({page})=>{
   await fixture(page,{width,scheme});
   const shot=name=>page.screenshot({path:`${REVIEW}/${name}-${width}-${scheme}.png`});
   await go(page,'basket');await showBasketRow(page,'m1');await expect(page.locator('[data-basket-row="m1"]')).toBeVisible();await shot('basket-memo-list');
   await page.locator('[data-basket-row="m1"]').click();await expect(page.locator('[data-basket-read-actions]')).toBeVisible();await shot('memo-read');
   await page.locator('[data-basket-close]').click();
   await chooseBasketKind(page,'note');await expect(page.locator('[data-note-row="n1"]')).toBeVisible();await shot('basket-note-list');
   await page.locator('[data-note-row="n1"]').click();await expect(page.locator('[data-note-more]')).toBeVisible();await shot('note-read');
   await closeNote(page);
   await go(page,'calendar');await page.waitForTimeout(300);await shot('calendar');
   await go(page,'diary');await expect(page.locator('#diaryRoot [data-diary-day="2026-10-06"]')).toBeVisible();await shot('diary');
   await openWriteFromEntry(page,width);
   await expect(page.locator('#edWindow')).toBeVisible();await shot('write');
  });
 }
}
