// 앱 점검 03 셋째(docs/design/app-audit/03 '다', A5): 저장이 안 돼도 쓴 글은 남는다.
// ① 옷·식물의 메모·이름·칸 값: 실패하면 값이 칸에 남고 '저장 안 됨 [다시 시도]'가 알림이 사라진 뒤에도 보인다. 켜고 끄는 단추는 지금처럼 되돌린다.
// ② 수정하던 큰 창을 저장 답이 오기 전에 닫음: 저장되지 않았으면 맨 위 줄에서 이어 쓴다. 이름·글은 모두 지어낸 것.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {openForget} from './helpers/basket-kind.mjs';
import {noteAction} from './helpers/basket-more.mjs';
import {answerAsk} from './helpers/small-notice.mjs';
import {typeInto} from './helpers/note-editor.mjs';
import {strictTable} from './helpers/strict-table.mjs';
import {wardrobeServer,U,P} from './helpers/wardrobe-server.mjs';
import {plantsServer,PL} from './helpers/plants-server.mjs';

const SB='https://xmlkxfjeagycwttklxjw.supabase.co',T0='2026-09-15T01:00:00.123456+00:00',T9='2026-09-20T01:00:00+00:00';
async function openLife(page,width,view,server,query){
  await page.setViewportSize({width,height:860});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const srv=server(page,{});await openHome(page,{menuLayout:null,query,beforeLoad:srv.install});
  const root=page.locator(view);await expect(root.locator('[data-lw-new]')).toBeVisible();return {...srv,errors,root,detail:root.locator('[data-lw-detail]')};
}
const mark=field=>field.locator('xpath=following-sibling::*[contains(@class,"kptu-unsaved")]');
const unfold=detail=>detail.evaluate(el=>{for(const d of el.querySelectorAll('details'))d.open=true}); // 접힌 칸 펼치기
// 알림 5초가 지나 사라진 뒤에도(시계를 넘긴다).
const later=page=>page.clock.runFor(12000).catch(()=>page.waitForTimeout(6000));

for(const width of [1280,412]){
  test(`${width} 옷: 메모·이름·값이 저장되지 않으면 쓴 것이 남고, 다시 시도하면 저장된다. 단추는 되돌린다`,async({page})=>{
    const f=await openLife(page,width,'#wardrobeView',wardrobeServer,'?view=wardrobe&cloth=all'),row=()=>f.row(U(101));
    await f.root.locator(`[data-lw-open="${U(101)}"]`).click();const memo=f.detail.locator('[data-lw-memo]'),title=f.detail.locator('[data-lw-title]'),price=f.detail.locator(`[data-lw-prop="${P.price.id}"]`);await expect(title).toBeVisible();await unfold(f.detail);
    const fail=()=>f.s.fail.add('patch');
    fail();await memo.fill('내 옷 메모');await memo.blur();await expect(mark(memo)).toContainText('저장 안 됨');await later(page);await expect(memo).toHaveValue('내 옷 메모');await expect(mark(memo)).toBeVisible();expect(row().raw_text).toBe('');
    // 다른 칸을 저장해도 남아 있다. 다른 기기가 바꾼 이름을 메모 저장이 되돌리지 않는다.
    await price.fill('12000');await price.blur();await expect.poll(()=>row().props[P.price.id]).toBe(12000);await expect(memo).toHaveValue('내 옷 메모');await expect(mark(memo)).toBeVisible();
    Object.assign(row(),{title:'다른 기기 이름',updated_at:T9});
    const retry=mark(memo).getByRole('button',{name:'다시 시도'});expect(await retry.evaluate(b=>{const r=b.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})).toBe(true);
    await retry.click();await expect.poll(()=>row().raw_text).toBe('내 옷 메모');await expect(mark(memo)).toHaveCount(0);expect(row().title).toBe('다른 기기 이름');
    fail();await title.fill('내 이름');await title.blur();await expect(mark(title)).toContainText('저장 안 됨');await expect(title).toHaveValue('내 이름');await mark(title).getByRole('button').click();await expect.poll(()=>row().title).toBe('내 이름');await expect(mark(title)).toHaveCount(0);
    fail();await price.fill('30000');await price.blur();await expect(mark(price)).toContainText('저장 안 됨');await expect(price).toHaveValue('30,000');
    // 좁은 실측 칸에서도 표시가 화면을 넘치지 않는다.
    const size=f.detail.locator('.lw-size [data-lw-prop]').nth(1);fail();await size.fill('51');await size.blur();await expect(mark(size)).toContainText('저장 안 됨');await expect(size).toHaveValue('51');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);expect(await mark(size).evaluate(m=>{return m.getBoundingClientRect().right<=m.closest('.lw-size').getBoundingClientRect().right+1})).toBe(true);
    // 다음 저장에 함께 실려 가면 표시가 걷힌다.
    const winter=f.detail.locator(`[data-lw-check="${P.winter.id}"]`);await winter.click();await expect.poll(()=>row().props[P.price.id]).toBe(30000);await expect(mark(price)).toHaveCount(0);
    fail();await winter.click();await expect(winter).toHaveAttribute('aria-pressed','true');expect(f.errors).toEqual([]);
  });
  test(`${width} 식물: 이름·칸 값이 저장되지 않으면 쓴 것이 남고 다시 시도할 수 있다`,async({page})=>{
    const f=await openLife(page,width,'#plantsView',plantsServer,'?view=plants'),row=()=>f.row(U(201));
    await f.root.locator(`[data-lw-open="${U(201)}"]`).click();const title=f.detail.locator('[data-lw-title]'),kind=f.detail.locator(`[data-lw-prop="${PL.kind}"]`);await expect(title).toBeVisible();await unfold(f.detail);
    f.s.fail.add('patch');await kind.fill('합성 종류');await kind.blur();await expect(mark(kind)).toContainText('저장 안 됨');await later(page);await expect(kind).toHaveValue('합성 종류');
    // 목록을 새로 읽어도 쓴 값과 표시가 남는다.
    await page.evaluate(()=>{window.dispatchEvent(new CustomEvent('kptu:plant-photos'))});await page.waitForTimeout(500);await expect(kind).toHaveValue('합성 종류');await expect(mark(kind)).toBeVisible();
    await mark(kind).getByRole('button').click();await expect.poll(()=>row().props[PL.kind]).toBe('합성 종류');await expect(mark(kind)).toHaveCount(0);
    f.s.fail.add('patch');await title.fill('내 식물');await title.blur();await expect(mark(title)).toContainText('저장 안 됨');await expect(title).toHaveValue('내 식물');await mark(title).getByRole('button').click();await expect.poll(()=>row().title).toBe('내 식물');expect(f.errors).toEqual([]);
  });
}
test('옷 메모: 고치는 사이 다른 기기에서 그 메모가 바뀌었으면 묻고, 아니오면 쓴 글이 칸에 남는다',async({page})=>{
  const f=await openLife(page,1280,'#wardrobeView',wardrobeServer,'?view=wardrobe&cloth=all'),row=()=>f.row(U(101));
  await f.root.locator(`[data-lw-open="${U(101)}"]`).click();const memo=f.detail.locator('[data-lw-memo]');await expect(f.detail.locator('[data-lw-title]')).toBeVisible();await unfold(f.detail);
  await memo.fill('하나');await memo.blur();await expect.poll(()=>row().raw_text).toBe('하나');await memo.fill('둘');await memo.blur();await expect.poll(()=>row().raw_text).toBe('둘');await expect(page.locator('.kptu-ask')).toHaveCount(0);
  Object.assign(row(),{raw_text:'다른 기기 메모',updated_at:T9});await memo.fill('내 메모');await memo.blur();await answerAsk(page,false);
  await expect(memo).toHaveValue('내 메모');await expect(mark(memo)).toBeVisible();expect(row().raw_text).toBe('다른 기기 메모');
  await mark(memo).getByRole('button').click();await answerAsk(page,true);await expect.poll(()=>row().raw_text).toBe('내 메모');await expect(mark(memo)).toHaveCount(0);expect(f.errors).toEqual([]);
});
// 긴 메모(300자 넘음)는 주소에 글을 붙여 견줄 수 없어 판(updated_at)만으로 견준다 — 다시 읽은 새 판에 옛 기준 글을 붙이면 묻지 않고 덮는다.
for(const how of ['저장 실패','물음에 아니오'])test(`옷 긴 메모: ${how} → 다른 기기가 고침 → 목록 다시 읽기 → [다시 시도]는 덮지 않고 묻는다`,async({page})=>{
  const f=await openLife(page,1280,'#wardrobeView',wardrobeServer,'?view=wardrobe&cloth=all'),row=()=>f.row(U(101)),LONG='긴 메모 '.repeat(80)+'끝',MINE='내 긴 메모 '.repeat(70)+'끝',OTHER='다른 기기 긴 메모 '.repeat(50)+'끝';
  await f.root.locator(`[data-lw-open="${U(101)}"]`).click();const memo=f.detail.locator('[data-lw-memo]');await expect(f.detail.locator('[data-lw-title]')).toBeVisible();await unfold(f.detail);
  await memo.fill(LONG);await memo.blur();await expect.poll(()=>row().raw_text).toBe(LONG);
  if(how==='저장 실패'){f.s.fail.add('patch');await memo.fill(MINE);await memo.blur();await expect(mark(memo)).toContainText('저장 안 됨');Object.assign(row(),{raw_text:OTHER,updated_at:T9})}
  else{Object.assign(row(),{raw_text:OTHER,updated_at:T9});await memo.fill(MINE);await memo.blur();await answerAsk(page,false);await expect(mark(memo)).toContainText('저장 안 됨')}
  await page.evaluate(()=>{window.dispatchEvent(new Event('kptu:basket-notes-restored'))});await page.waitForTimeout(700);
  await expect(memo).toHaveValue(MINE);await expect(mark(memo)).toBeVisible();
  await mark(memo).getByRole('button').click();expect(await answerAsk(page,false)).toContain('내 글로 저장할까요?');expect(row().raw_text).toBe(OTHER);await expect(memo).toHaveValue(MINE);
  // 목록을 다시 읽은 뒤 그 칸을 또 고쳐도 묻는다.
  await memo.fill(MINE+'더');await memo.blur();await answerAsk(page,false);expect(row().raw_text).toBe(OTHER);
  await mark(memo).getByRole('button').click();await answerAsk(page,true);await expect.poll(()=>row().raw_text).toBe(MINE+'더');await expect(mark(memo)).toHaveCount(0);expect(f.errors).toEqual([]);
});

// ── 저장하는 중에 닫은 수정 창 ──
const START='합성 처음 글',MINE='합성 내 글',OTHER='합성 다른 기기 글',org={id:'oa',workspace_id:'w',name:'합성 가 지부',active:true,created_by:'home-test',updated_at:T0};
const SCREENS=[
  {name:'잊지 말기',async open(page){
    const row={id:'n1',workspace_id:'w',kind:'basket',raw_text:START,doc:null,occurred_at:T0,created_at:T0,updated_at:T0,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}},s=await strictTable(page,'app_notes',[row],{read:(q,rows)=>q.get('id')?null:Number(q.get('offset')||0)?[]:rows});
    await openForget(page);await page.locator('[data-basket-row="n1"]').click();await noteAction(page,'[data-basket-edit]');s.big=page.locator('[data-basket-big-write]');s.shown=page.locator('[data-basket-read-text]');return s}},
  {name:'조직 기록',async open(page,width){
    const row={id:'u1',organization_id:'oa',raw_text:START,detail_text:null,occurred_at:T0,end_day:null,day_none:false,one_line:null,doc:null,source_kind:null,source_id:null,created_at:T0,updated_at:T0};
    await page.route(SB+'/rest/v1/app_suborganizations?**',r=>r.fulfill({json:[org]}));await page.route(SB+'/rest/v1/app_suborganization_assignees?**',r=>r.fulfill({json:[{user_id:'home-test',organization_id:'oa'}]}));
    const s=await strictTable(page,'app_suborganization_updates',[row]);await clickView(page,'team');if(width<761)await page.locator('#soOrganizationList [data-so-org="oa"]').click();
    const rec=page.locator('#wdUpdates [data-wd-up="u1"]');await rec.locator('[data-wd-up-menu]').click();await page.locator('#wdUpMenu').getByRole('button',{name:'수정',exact:true}).click();s.big=rec.locator('[data-wd-field-big]');s.shown=rec;return s}},
];
for(const width of [1280,412])for(const scr of SCREENS)test(`${width} ${scr.name}: 큰 창에서 저장 답 전에 닫았는데 그사이 바뀌었으면 쓴 글을 맨 위 줄에서 이어 쓴다`,async({page})=>{
  await page.setViewportSize({width,height:860});const errors=[];page.on('pageerror',e=>errors.push(e.message));await openHome(page);
  const s=await scr.open(page,width),row=s.rows[0],win=page.locator('#edWindow'),text=win.locator('.ed-window-body .ProseMirror'),line=page.locator('[data-notice="late-edit"]');
  await s.big.click();await expect(text).toContainText(START);await typeInto(page,text,MINE);Object.assign(row,{raw_text:OTHER,updated_at:T9});
  // 저장이 읽는 답을 붙잡아 두고 그 사이 Esc로 닫는다.
  let free;const held=new Promise(r=>{free=r});s.wait=()=>held;
  await win.locator('[data-edw-save]').click();await page.keyboard.press('Escape');await expect(win).toHaveCount(0);s.wait=null;free();
  await expect(line).toContainText('그 사이 다른 곳에서 바뀌어');await expect(page.locator('.kptu-ask')).toHaveCount(0);expect(row.raw_text).toBe(OTHER);
  await line.getByRole('button',{name:'이어 쓰기'}).click();await expect(text).toContainText(MINE);
  await win.locator('[data-edw-save]').click();expect(await answerAsk(page,true)).toContain('내 글로 저장할까요?');await expect(win).toHaveCount(0);await expect(line).toHaveCount(0);
  expect(row.raw_text).toContain(MINE);expect(s.patches).toHaveLength(1);await expect(s.shown).toContainText(MINE);
  expect(errors).toEqual([]);
});
test('잊지 말기: 저장 답 전에 닫은 창이 저장되면 줄이 뜨지 않고, 실패한 글은 [버리기]로 버릴 수 있다',async({page})=>{
  await page.setViewportSize({width:1280,height:860});await openHome(page);const s=await SCREENS[0].open(page),row=s.rows[0],win=page.locator('#edWindow'),text=win.locator('.ed-window-body .ProseMirror'),line=page.locator('[data-notice="late-edit"]');
  const closeWhileSaving=async(v,open=()=>s.big.click())=>{await open();await expect(text).toBeVisible();await typeInto(page,text,v);let free;const held=new Promise(r=>{free=r});s.wait=()=>held;await win.locator('[data-edw-save]').click();await page.keyboard.press('Escape');await expect(win).toHaveCount(0);s.wait=null;free()};
  await closeWhileSaving(MINE);await expect.poll(()=>row.raw_text).toContain(MINE);await page.waitForTimeout(300);await expect(line).toHaveCount(0);
  s.fail=1;await closeWhileSaving(MINE+' 둘',()=>noteAction(page,'[data-basket-edit]'));/* 서식 있는 글은 [수정]이 바로 큰 창 */await expect(line).toContainText('저장하지 못한 글이 있어요');await line.getByRole('button',{name:'버리기'}).click();await answerAsk(page,true);await expect(line).toHaveCount(0);
});
