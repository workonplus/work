// 폰 알림 '잊지 말기 n건'(phone-push FAMILY_OPEN = ?view=basket&pane=family, 2026-12-30 사용자 지적): 누르면 홈이 아니라 잊지 말기 화면의 '가족 · 잊지 말기 제안' 묶음이 보인다.
// 서버는 흉내, 글은 모두 지어낸 것.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',OPEN='?view=basket&pane=family';
const at=(n,p)=>`${p}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const note=n=>({id:at(n,'1'),workspace_id:'w',kind:'basket',title:null,raw_text:`지어낸 업데이트 ${n}`,occurred_at:'2026-10-06T01:00:00Z',created_at:'2026-10-06T00:00:00Z',updated_at:'2026-10-06T00:00:00Z',archived_at:null,ai_export_allowed:true,metadata:{}});
const fam=n=>({id:at(n,'f'),kind:'plan',body:`지어낸 약속 ${n}`,said_when:null,firmness:'planned',origin:'telegram',origin_day:'2026-10-05',status:'new',created_at:`2026-10-06T02:3${n}:00Z`});
async function start(page,{width,family=[fam(1),fam(2),fam(3)],prefs=null}){
  await page.setViewportSize({width,height:900});
  const server=await installViewPrefsServer(page,prefs);
  await openHome(page,{beforeLoad:async()=>{
    const on=(path,body)=>page.route(u=>u.origin===SB&&u.pathname===path,r=>r.fulfill({json:typeof body==='function'?body(r):body}));
    await on('/rest/v1/rpc/app_my_features',['telegram','family']);
    await on('/rest/v1/app_family_notes',family);
    await on('/rest/v1/app_notes',r=>{const q=new URL(r.request().url()).searchParams;return r.request().method()!=='GET'||q.get('metadata')||(q.get('kind')&&q.get('kind')!=='eq.basket')?[]:Array.from({length:14},(_,i)=>note(i+1));});
    await on('/rest/v1/app_record_links',[]);
  }});
  return server;
}
const tap=page=>page.evaluate(q=>{const u=new URLSearchParams(q);return window.KPTURouter.go(u.get('view'),{sub:u.get('pane')});},OPEN);
const group=page=>page.locator('#basketView [data-nbx-kind="family"]');
const inView=page=>expect.poll(()=>group(page).locator('[data-nbx-row]').first().evaluate(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;})).toBe(true);
for(const width of [412,690,1280])test(`알림을 누르면 새 가족 제안이 화면에 보인다 ${width}`,async({page})=>{
  await start(page,{width});
  await tap(page);
  await expect(page.locator('#basketView')).toBeVisible();
  await inView(page);
  expect(new URL(page.url()).searchParams.get('pane')).toBe(null); // 옮긴 뒤 주소에 남지 않는다(새로 고침·뒤로가기가 다시 끌어내리지 않게)
  // 이미 잊지 말기 화면이 열려 있고 위로 올라가 있어도 다시 데려간다.
  await page.evaluate(()=>{for(const e of [document.scrollingElement,...document.querySelectorAll('*')])if(e.scrollTop)e.scrollTop=0;});
  await tap(page);
  await inView(page);
});
test('묶음을 접어 두었어도 펴서 보이고, 서버의 접힘 기억은 그대로',async({page})=>{
  const server=await start(page,{width:412,prefs:{forget_shut:['family']}});
  const sent=[];page.on('request',r=>{if(/view_prefs/.test(r.url())&&r.method()!=='GET')sent.push(r.postData()||'');});
  await tap(page);
  await inView(page);
  expect(sent.filter(b=>b.includes('forget_shut'))).toEqual([]);
  expect(server).toBeTruthy();
});
test('이미 처리해 제안이 없으면 오류 없이 잊지 말기 목록이 보인다',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await start(page,{width:412,family:[]});
  await tap(page);
  await expect(page.locator('#basketView [data-nbx-kind="work"] [data-nbx-row]').first()).toBeInViewport(); // 바깥 칸은 크기 없는 상자(display:contents)라 줄로 잰다
  await expect(group(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});
