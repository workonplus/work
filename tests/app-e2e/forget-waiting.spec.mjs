// FORGETWORK ①-c(요청 #4411, 사용자 결정 2026-12-14): 잊지 말기 '기다리는 것' 묶음 — 상대가 나에게 한 약속(app_waiting_items).
// 기다림이 끝난 줄(기한 + 1일, 기한 없으면 말한 날 + 3일)만 숫자에 세고 [받음][됐어][다시 알림], 아직인 줄은 흐리게.
// 운영자 기능(텔레그램·통화)이 없으면 읽지도 그리지도 않는다. 서버·글은 모두 지어낸 것, AI 호출 없음.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {installTgServer,telegramRows,T} from './helpers/tg-room-day-server.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const NOW='2026-12-16T01:00:00Z'; // 한국 12/16 10:00
const U=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const row=(n,o={})=>({id:U(n),origin:'telegram',who_name:'가상 위원장',what:`가상 자료 ${n} 보내 주기`,due_day:null,said_day:'2026-12-10',source_ref:`wait:tg:x:${n}`,status:'waiting',remind_at:null,created_at:'2026-12-10T01:00:00Z',...o});
async function open(page,{width=412,features,rows=[row(1),row(2,{due_day:'2026-12-20',who_name:'가상 사무국장'})],before=null}={}){
  await page.setViewportSize({width,height:900});
  const state={rows:structuredClone(rows),patches:[],reads:0};
  await openHome(page,{now:NOW,...(features?{features}:{}),beforeLoad:async()=>{
    await before?.(page);
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_waiting_items',r=>{
      const req=r.request();
      if(req.method()==='GET'){state.reads++;return r.fulfill({json:state.rows.filter(x=>x.status==='waiting')});}
      const id=new URL(req.url()).searchParams.get('id').slice(3),b=req.postDataJSON();state.patches.push(b);
      const t=state.rows.find(x=>x.id===id);if(t)Object.assign(t,b);return r.fulfill({json:t?[{id}]:[]});
    });
  }});
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();
  return state;
}
const group=page=>page.locator('#basketView [data-forget-section] [data-nbx-group="waiting"]');
const rows=page=>group(page).locator('.nbx-item');

for(const width of [412,1280])test(`${width}px: 지난 약속은 숫자에 세고 [받음][됐어][다시 알림], 아직인 약속은 흐리게`,async({page})=>{
  await open(page,{width});
  await expect(group(page).locator('> details > summary')).toHaveText('기다리는 것 1');
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(0)).toContainText('가상 위원장 · 가상 자료 1 보내 주기');
  await expect(rows(page).nth(0)).toContainText('12/10에 말함 · 4일 지남');
  await expect(rows(page).nth(0).locator('[data-nbx-act]')).toHaveText(['받음','됐어','다시 알림']);
  await expect(rows(page).nth(1)).toHaveAttribute('data-wait-pending','');
  await expect(rows(page).nth(1)).toContainText('12/20까지 기다림');
  await expect(rows(page).nth(1).locator('[data-nbx-act]')).toHaveText(['받음','됐어']);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('[받음] = 줄이 빠지고 숫자가 줄며 공용 되돌리기 알림이 뜬다(고친 칸은 상태 칸만)',async({page})=>{
  const s=await open(page);
  // 공용 되돌리기 알림(2초)이 붙는 것을 기록한다(이 흉내 서버는 요청마다 로그인 값을 다시 써서 알림이 바로 닫힐 수 있어 화면에 남는지는 보지 않음).
  await page.evaluate(()=>{window.__undoTexts=[];new MutationObserver(l=>{for(const m of l)for(const n of m.addedNodes)if(n.nodeType===1&&n.matches('[data-undo-notice]'))window.__undoTexts.push(n.textContent)}).observe(document.body,{childList:true,subtree:true});});
  await rows(page).nth(0).locator('[data-nbx-act="wait-received"]').click();
  await expect(group(page).locator('> details > summary')).toHaveText('기다리는 것 0');
  await expect(rows(page)).toHaveCount(1);
  await expect.poll(()=>page.evaluate(()=>window.__undoTexts.join('|'))).toContain('받음으로 옮겼어요.되돌리기');
  expect(Object.keys(s.patches[0]).sort()).toEqual(['decided_at','status','updated_at']);
  expect(s.patches[0].status).toBe('received');
  await rows(page).nth(0).locator('[data-nbx-act="wait-dropped"]').click();
  await expect(rows(page)).toHaveCount(0);
  expect(s.patches[1].status).toBe('dropped');
});

test('[다시 알림] → 내일을 고르면 그때까지 흐린 쪽(숫자에 안 셈)',async({page})=>{
  const s=await open(page,{width:1280});
  await rows(page).nth(0).locator('[data-nbx-act="wait-remind"]').click();
  const ask=page.locator('.kptu-ask');
  await expect(ask).toContainText('언제 다시 알릴까요?');
  await ask.getByRole('button',{name:'내일'}).click();
  await expect(group(page).locator('> details > summary')).toHaveText('기다리는 것 0');
  expect(s.patches[0]).toEqual({remind_at:'2026-12-16T23:00:00.000Z',updated_at:expect.any(String)});
});

// 고르기 창(ask-pick.js)은 첫 화면 사슬 밖이라 기다리는 줄이 보일 때 따로 받는다.
// 노트 화면(basket-notes.js)도 같은 파일을 쓰므로, 막으면 노트가 다시 불러오기를 되풀이한다 — 되돌아온 뒤는 화면을 새로 열어 본다.
test('[다시 알림] 고르기 창을 받지 못하면 알리고 줄은 그대로, 연결이 돌아와 다시 열면 열린다',async({page})=>{
  let blocked=true,asked=0;
  await page.route(u=>u.pathname.endsWith('/app/ask-pick.js'),r=>{asked++;return blocked?r.abort():r.continue();});
  const s=await open(page,{width:1280});
  await expect.poll(()=>asked).toBeGreaterThan(0); // 누르기 전에 미리 받으러 갔다
  const remind=rows(page).nth(0).locator('[data-nbx-act="wait-remind"]');
  await remind.click();
  await expect(page.locator('#basketView')).toContainText('창을 열지 못했어요. 다시 눌러 주세요');
  await expect(rows(page)).toHaveCount(2);
  expect(s.patches).toEqual([]);
  blocked=false;
  await page.reload();
  await page.evaluate(()=>window.KPTURouter?.go('basket'));
  await expect(rows(page)).toHaveCount(2);
  await rows(page).nth(0).locator('[data-nbx-act="wait-remind"]').click();
  await expect(page.locator('.kptu-ask')).toContainText('언제 다시 알릴까요?');
});

test('운영자 기능(텔레그램·통화)이 없으면 읽지도 그리지도 않는다',async({page})=>{
  const s=await open(page,{features:[]});
  await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();
  await expect(group(page)).toHaveCount(0);
  expect(s.reads).toBe(0);
});

// 요청 5420(2026-12-31 사용자 결정): 원문을 앱에 두지 않는다. 새 줄은 텔레그램의 그 메시지를 바로 열고, 그런 주소가 없는 방이면 누르지 않는 줄에 방·날짜만, 옛 줄은 지난 요약의 그 소식.
for(const width of [412,1280])test(`${width}px 약속이 나온 자리: 메시지 링크 · 방과 날짜만 · 옛 줄은 지난 요약`,async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const OLD='tg:'+'a'.repeat(32)+':1',asked=[];
  page.on('request',r=>{if(/app_tg_archive/.test(r.url()))asked.push(r.url());});
  await open(page,{width,rows:[row(1,{source_ref:'wait:tg:r:-1001234567:2026-12-10:89'}),row(2,{source_ref:'wait:tg:r:-4567:2026-12-10:12'}),row(3,{source_ref:`wait:${OLD}`})],before:async()=>{
    for(const t of ['app_tg_senders','app_tg_day_senders'])await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/'+t,r=>r.fulfill({json:[]}));
    await installTgServer(page,{items:telegramRows(),rooms:[{room_key:'-1001234567',room_label:'가상 채널'},{room_key:'-4567',room_label:'가상 작은 방'}]});
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_feed_items'&&u.searchParams.has('source_ref'),r=>r.fulfill({json:[{id:T.a1,room_key:'room-a',day:'2026-10-06'}]}));
  }});
  const at=n=>rows(page).filter({hasText:`가상 자료 ${n} `}),link=at(1).locator('a[data-wait-link]');
  await expect(link).toHaveAttribute('href','https://t.me/c/1234567/89');await expect(link).toHaveAttribute('target','_blank');
  await expect(at(1).locator('.nbx-meta')).toContainText('12/10에 말함 · 4일 지남 · 가상 채널');
  await expect(at(2).locator('.nbx-body-btn,[data-nbx-open]')).toHaveCount(0);await expect(at(2).locator('.nbx-meta')).toContainText('가상 작은 방');
  await at(3).locator('[data-wait-open]').click();
  await expect(page.locator(`#tgDetail [data-tg-di="${T.a1}"] [data-tg-raw]`)).toBeVisible();
  await page.goBack();await expect(at(3)).toBeVisible();
  expect(asked).toEqual([]);expect(errors).toEqual([]);
});
