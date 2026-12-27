// HOME-잊지말기숫자(S61-44, 사용자 11/14 '잊지 말기 안에 5건이 있는데 홈 칩에 숫자가 없다'):
// 'kptu:session-changed'는 같은 사람의 로그인 이어 가기(토큰 새로 받기)에도 온다(runtime-client.js write).
// 그때 메뉴 '홈' 표시가 숫자 없는 '모름'으로 내려가면 안 된다(사람이 바뀐 때만 지운다).
// QUICK-입력정리(2026-11-28): 홈 [잊지 말기 n] 칩은 입력 막대째 지웠다 — 숫자는 메뉴 '홈' 표시로만 본다.
// 서버는 흉내, 글·이름은 모두 지어낸 것.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const cid=n=>`c0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
// FORGETWORK(2026-12-14 사용자 결정, 요청 4411): 숫자 재료는 미분류 업데이트(+ 가족 제안) — 후보 줄은 세지 않는다.
const note=n=>({id:cid(n),workspace_id:'w',kind:'basket',title:null,raw_text:`지어낸 업데이트 ${n}`,occurred_at:`2026-10-06T00:0${n}:00Z`,created_at:'2026-10-06T00:00:00Z',updated_at:'2026-10-06T00:00:00Z',archived_at:null,ai_export_allowed:true,metadata:{},attachments:[]});

for(const width of [412,1280])test(`${width}px: 같은 사람의 로그인 이어 가기 뒤에도 잊지 말기 숫자가 남는다`,async({page})=>{
  await page.setViewportSize({width,height:900});
  const notes=[1,2,3,4,5].map(note);
  await openHome(page,{beforeLoad:async()=>{
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_my_features',r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',r=>{const q=new URL(r.request().url()).searchParams;if(q.get('metadata'))return r.fulfill({json:[]});return r.fulfill({json:notes.filter(n=>!q.get('kind')||'eq.'+n.kind===q.get('kind'))});});
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_record_links',r=>r.fulfill({json:[]}));
  }});
  await expect(page.locator('#appView')).toHaveAttribute('data-home-asks','5');
  // 같은 사람의 토큰을 새로 받은 것처럼: 같은 세션 값을 다시 써서(runtime-client.js write) 실제 알림을 낸다.
  await page.evaluate(()=>{const s=window.KPTURuntime.session;s.write(s.read());});
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#appView')).toHaveAttribute('data-home-asks','5');
});
