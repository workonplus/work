// 요청 5555번(2026-12-31 사용자 결정): 잊지 말기 가족 묶음 머리 [모두 삭제] — 남은 줄을 처리하지 않고 한꺼번에 지운다. 서버는 흉내, 글은 지어낸 것.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const fid=n=>`f0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
async function fixture(page,width,{count=3,failFrom=Infinity}={}){
  await page.setViewportSize({width,height:800});
  const rows=Array.from({length:count},(_,i)=>({id:fid(i+1),kind:'plan',body:`지어낸 약속 ${i+1}`,said_when:null,firmness:'firm',origin:'telegram',origin_day:'2026-10-05',status:'new',created_at:new Date(Date.UTC(2026,9,6)+i*60000).toISOString()}));
  const s={rows,patches:0,errors:[]};page.on('pageerror',e=>s.errors.push(e.message));
  await installViewPrefsServer(page,null);
  await openHome(page,{beforeLoad:async()=>{
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_my_features',r=>r.fulfill({json:['family']}));
    await page.route(u=>u.origin===SB&&['/rest/v1/app_todo_candidates','/rest/v1/app_feed_items','/rest/v1/app_notes','/rest/v1/app_record_links','/rest/v1/app_journal_memorable'].includes(u.pathname),r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_family_notes',r=>{
      const q=new URL(r.request().url()).searchParams,st=(q.get('status')||'').replace('eq.','');
      if(r.request().method()==='GET')return r.fulfill({json:rows.filter(x=>x.status===st).sort((a,b)=>b.created_at.localeCompare(a.created_at)).slice(0,Number(q.get('limit')||1000))});
      s.patches++;if(s.patches>=failFrom)return r.fulfill({status:500,json:{}});
      const ids=q.get('id').startsWith('in.')?q.get('id').slice(4,-1).split(','):[q.get('id').slice(3)],hit=rows.filter(x=>ids.includes(x.id)&&(!st||x.status===st));
      for(const x of hit)x.status=r.request().postDataJSON().status;
      return r.fulfill({json:hit.map(x=>({id:x.id}))});
    });
  }});
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await expect(group(page)).toBeVisible();
  return s;
}
const group=page=>page.locator('#basketView [data-nbx-kind="family"]');
const clear=page=>group(page).getByRole('button',{name:'모두 삭제',exact:true});
const ask=page=>page.locator('.kptu-ask');

for(const width of [412,690,1280])test(`[모두 삭제]: 묻고 → 남은 줄이 모두 빠지고 [되돌리기]로 돌아온다 ${width}`,async({page},info)=>{
  const s=await fixture(page,width);
  await expect(group(page).locator('[data-nbx-row]')).toHaveCount(3);
  await page.screenshot({path:info.outputPath(`clear-${width}.png`)});
  // 단추는 머리 줄 안 오른쪽, 이름·꺾쇠와 겹치지 않고, 눌러도 묶음이 접히지 않는다.
  const b=await clear(page).boundingBox(),h=await group(page).locator('summary').boundingBox(),n=await group(page).locator('.nbx-gcount').boundingBox();
  expect(b.x).toBeGreaterThan(n.x+n.width);expect(b.x+b.width).toBeLessThan(h.x+h.width-10);expect(b.y).toBeGreaterThanOrEqual(h.y-1);expect(b.y+b.height).toBeLessThanOrEqual(h.y+h.height+1);
  await clear(page).click();
  await expect(ask(page)).toContainText('가족 제안을 모두 삭제할까요?');
  await expect(group(page).locator('details')).toHaveAttribute('open','');
  await ask(page).getByRole('button',{name:'취소'}).click();
  await expect(ask(page)).toHaveCount(0);await expect(group(page).locator('[data-nbx-row]')).toHaveCount(3);
  await clear(page).click();await ask(page).getByRole('button',{name:'모두 삭제'}).click();
  await expect(group(page)).toHaveCount(0);
  await expect(page.locator('[data-undo-notice]')).toContainText('3개를 삭제했어요');
  await page.getByRole('button',{name:'되돌리기'}).last().click();
  await expect(group(page).locator('[data-nbx-row]')).toHaveCount(3);
  await expect.poll(()=>s.rows.every(r=>r.status==='new')).toBe(true);
  expect(s.errors).toEqual([]);
});

test('100줄이 넘어도 남은 것까지 모두 삭제, 다른 기기에서 이미 처리한 줄은 그대로',async({page})=>{
  const s=await fixture(page,412,{count:130});
  s.rows[129].status='kept'; // 화면을 연 뒤 다른 기기에서 노트로 보냄
  await clear(page).click();await ask(page).getByRole('button',{name:'모두 삭제'}).click();
  await expect(group(page)).toHaveCount(0);
  await expect.poll(()=>s.rows.filter(r=>r.status==='dismissed').length).toBe(129);
  expect(s.rows[129].status).toBe('kept');
  expect(s.errors).toEqual([]);
});

test('도중에 막히면 지운 것만 빠지고 나머지는 남으며 알린다',async({page})=>{
  const s=await fixture(page,412,{count:80,failFrom:2});
  await clear(page).click();await ask(page).getByRole('button',{name:'모두 삭제'}).click();
  await expect(page.locator('#basketView [data-forget-status]')).toContainText('일부를 삭제하지 못했어요');
  await expect(group(page).locator('[data-nbx-row]')).toHaveCount(30);
  await expect(clear(page)).toBeEnabled();
  await expect.poll(()=>s.rows.filter(r=>r.status==='dismissed').length).toBe(50);
});
