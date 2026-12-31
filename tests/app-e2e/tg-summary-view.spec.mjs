// 텔레그램 지난 요약(요청 5420, 2026-12-31 사용자 결정, docs/design/tg-ai-off.md 7절): 메뉴·목록 없이 다른 화면의 줄로만 여는 방·날 하나.
// 서버는 흉내(helpers/tg-room-day-server.mjs), 방·사람·내용은 모두 지어낸 것이다.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {installTgServer,openTgDay,telegramRows,roomDayRows,T} from './helpers/tg-room-day-server.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const SHOTS=process.env.TG_SHOTS||'';
test.use({hasTouch:true});
async function fixture(page,{width,query='',roomDays=roomDayRows(),lines=null}={}){
 await page.setViewportSize({width,height:860});
 const items=telegramRows(),writes=[],errors=[],asked=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().startsWith(SB))asked.push(new URL(r.url()).pathname);});
 await openHome(page,{query,beforeLoad:async()=>{
  for(const t of ['app_tg_senders','app_tg_day_senders'])await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/'+t,r=>r.fulfill({json:[]}));
  await installTgServer(page,{items,writes,roomDays});
  if(lines)await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_feed_room_day_lines',lines);
 }});
 return {items,writes,errors,asked};
}
const tap=(loc,width)=>width<761?loc.tap():loc.click();
const current=page=>page.evaluate(()=>window.KPTURouter?.current);

for(const width of [412,1280])test(`${width}: 그날 요약 · 소식 원문 · ‹ ›는 요약이 있는 날만 · 뒤로가기 한 번이면 누른 화면`,async({page})=>{
 const days=roomDayRows();days.push({room_key:'room-a',day:'2026-10-04',hidden_at:'2026-10-06T00:00:00Z',parts:[]});
 const f=await fixture(page,{width,roomDays:days});
 await openTgDay(page,'room-a','2026-10-06',T.a1);
 const box=page.locator('#tgDetail');
 await expect(box.locator('.feed-detail-name')).toHaveText('가상지부 단톡');
 await expect(box.locator('[data-tg-daybox] > .feed-dl')).toHaveCount(4);
 await expect(box.locator('.feed-di')).toHaveCount(2);
 await expect(box.locator(`[data-tg-di="${T.a1}"] [data-tg-raw]`)).toContainText('사측에서 목요일 어렵다고');
 await expect(box.locator('[data-tg-openlink]')).toHaveAttribute('href','https://t.me/fake_room_a');
 // 사본에 기대던 자리와 목록·지우기 입구는 없다.
 await expect(page.locator('#telegramView')).not.toContainText(/대화 전체|보관함|방별|최신화/);
 if(SHOTS)await page.screenshot({path:`${SHOTS}tg-summary-${width}.png`});
 await expect(box.locator('[data-tg-nav="next"]')).toBeDisabled();
 await tap(box.locator('[data-tg-nav="prev"]'),width);
 await expect(box.locator('[data-tg-navday]')).toContainText('10. 5.');await expect(box.locator('[data-tg-daybox]')).toContainText('공동 기자회견');
 await tap(box.locator('[data-tg-nav="prev"]'),width);
 await expect(box.locator('[data-tg-navday]')).toContainText('9. 20.'); // 사이의 빈 날·휴지통에 넣은 날은 건너뛴다
 await expect(box.locator('[data-tg-nav="prev"]')).toBeDisabled();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 if(width<761)await box.locator('[data-tg-back]').tap();else await page.goBack();
 await expect.poll(()=>current(page)).toBe('home');
 expect(f.asked.filter(p=>/app_tg_archive|app_feed_folders|day_seen/.test(p))).toEqual([]);expect(f.errors).toEqual([]);
});

test('412: 소식 ⋯ = 고정·복사·요약 수정·조직 연결, 고정은 서버에 저장되고 요약을 수정하면 수정됨',async({page})=>{
 const f=await fixture(page,{width:412}),patches=[];
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_feed_summary_edits',r=>r.fulfill({json:[]}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_feed_summary_edit',r=>{const b=r.request().postDataJSON();patches.push(b);return r.fulfill({json:{ok:true,changed:true,target:`item:${b.p_item}`,vals:{summary:b.p_patch.summary}}});});
 await openTgDay(page,'room-a','2026-10-06');
 const box=page.locator('#tgDetail'),item=box.locator(`[data-tg-di="${T.a1}"]`),menu=page.locator('#tgMenu');
 await item.locator('[data-tg-more]').tap();
 await expect(menu.locator('button')).toHaveText(['고정','요약 복사','원문 복사','원문 모두 선택','요약 수정','조직 연결']);
 await menu.getByRole('button',{name:'고정',exact:true}).tap();
 await expect(item.locator('.feed-pin')).toHaveText('고정');expect(f.writes.filter(w=>w.id===T.a1&&w.body.pinned_at)).toHaveLength(1);
 await item.locator('[data-tg-more]').tap();await menu.getByRole('button',{name:'요약 수정',exact:true}).tap();
 await box.locator('[data-tg-se-text]').fill('가상 고친 요약');await box.locator('[data-tg-se-save]').tap();
 await expect(item).toContainText('가상 고친 요약');await expect(item.locator('.feed-edited')).toHaveText('수정됨');
 expect(patches).toEqual([{p_item:T.a1,p_room_key:null,p_day:null,p_patch:{summary:'가상 고친 요약'}}]);expect(f.errors).toEqual([]);
});

test('412: 새로고침하면 보던 날 그대로, 주소만 열면 한 줄, 요약이 없는 날은 요약 없음',async({page})=>{
 const f=await fixture(page,{width:412,query:'?view=telegram&rday=room-b:2026-10-06'});
 const box=page.locator('#tgDetail');
 await expect(box.locator('.feed-detail-name')).toHaveText('예시 간부방');await expect(box.locator('[data-tg-daybox]')).toContainText('자료집 원고는 금요일 18시');
 await openTgDay(page,'room-b','2026-10-01');
 await expect(box.locator('[data-tg-empty="day"]')).toHaveText('요약 없음');
 await page.evaluate(()=>window.KPTURouter.go('home'));await expect(page.locator('#homeView')).toBeVisible();await page.evaluate(()=>window.KPTURouter.go('telegram'));
 await expect(box.locator('[data-tg-empty="none"]')).toHaveText('지난 요약은 찾기에서 열어요');
 expect(f.errors).toEqual([]);
});

test('1280: 못 읽었으면 없음이라 하지 않고 [다시], 누르면 나온다',async({page})=>{
 let bad=true;
 await fixture(page,{width:1280,lines:r=>bad?r.fulfill({status:503,json:{}}):r.fallback()});
 await openTgDay(page,'room-a','2026-10-06');
 const box=page.locator('#tgDetail');
 await expect(box.locator('[data-tg-retry]')).toBeVisible();await expect(box).not.toContainText('요약 없음');
 bad=false;await box.locator('[data-tg-retry]').click();
 await expect(box.locator('[data-tg-daybox]')).toBeVisible();
});
