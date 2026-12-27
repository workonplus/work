// NAV-잊지말기홈맨아래(2026-11-30 23:41 사용자 결정 "잊지말기를 홈 최하단에 옮기고, 알람 있을 땐 하단바 위 얇은 바로 만들고 메뉴에선 없애기로"):
// [잊지 말기]는 메뉴 칸이 아니다 — 폰 [메뉴] 창·하단바·PC 왼쪽 메뉴·메뉴 수정 목록 어디에도 없다(메뉴 모델 한 곳에서 뺌).
// 들어가는 길: 홈 내용 맨 아래 늘 있는 입구 '잊지 말기 n ›'(0이면 '잊지 말기 ›', 폰·PC 모두) + 폰 하단 탭 바로 위 얇은 띠(있을 때만, HOME-잊지말기줄하단).
// 옛 주소 ?view=basket은 그대로 잊지 말기 화면. 하단바에 잊지 말기를 둔 저장값(서버 값은 그대로)은 그 칸 없이 그려지고, 화면을 열 때 칸 수가 바뀌지 않는다.
// 서버는 흉내, 글은 모두 지어낸 것.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {accountButton,clickSettingsRow} from './helpers/shell-navigation.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const cid=n=>`c0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const uid=n=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const cand=(n,over={})=>({id:cid(n),kind:'request',summary:`가짜 요청 ${n}`,due:null,source_kind:'telegram',source_id:`a0000000-0000-4000-8000-${String(n).padStart(12,'0')}`,source_day:'2026-10-06',evidence:'근거',project_id:null,organization_id:null,status:'open',task_id:null,task_due:null,created_at:`2026-10-06T0${n}:00:00Z`,decided_at:null,...over});
const base={workspace_id:'w',kind:'basket',title:null,created_at:'2026-10-06T00:00:00Z',updated_at:'2026-10-06T00:00:00Z',archived_at:null,ai_export_allowed:true,metadata:{},attachments:[]};
const note=(n,over={})=>({...base,id:uid(n),raw_text:`지어낸 메모 ${n}`,occurred_at:`2026-10-06T0${n}:30:00Z`,...over});
// FORGETWORK(2026-12-14 사용자 결정, 요청 4411): 처리 전 후보는 세지 않는다 — 잊지 말기 2 = 미분류 업데이트 둘(후보 줄이 있어도 0으로 셈).
const two=()=>({cands:[cand(1),cand(2,{status:'dismissed',decided_at:'2026-10-06T05:00:00Z'})],notes:[note(4),note(5)]});
const none=()=>({cands:[cand(1,{status:'tasked',decided_at:'2026-10-06T05:00:00Z'})],notes:[note(1,{archived_at:'2026-10-06T06:00:00Z'})]});

async function fixture(page,{width,cands,notes,query='',menuLayout}){
  await page.setViewportSize({width,height:900});
  const opts={query,beforeLoad:async()=>{
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_my_features',r=>r.fulfill({json:['telegram','life']})); // OPS-생활주간운영자만(요청 4882번): 기본 칸 [생활]을 보는 시험이라 생활 키를 켠다
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_todo_candidates',r=>{
      const q=new URL(r.request().url()).searchParams;
      if(r.request().method()!=='GET')return r.fulfill({json:[]});
      let out=cands;const st=q.get('status');
      if(st==='eq.open')out=out.filter(c=>c.status==='open');else if(st?.startsWith('in.'))out=out.filter(c=>c.status!=='open');
      if(q.get('source_kind')==='eq.telegram')out=out.filter(c=>c.source_kind==='telegram');
      return r.fulfill({json:out});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_todo_feedback',r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_feed_items',r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_journal_memorable',r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_record_links',r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',r=>{
      const req=r.request(),q=new URL(req.url()).searchParams;
      if(req.method()!=='GET'||q.get('metadata'))return r.fulfill({json:[]});
      return r.fulfill({json:notes.filter(n=>!q.get('kind')||'eq.'+n.kind===q.get('kind'))});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/ai-assist',r=>{
      let body=null;try{body=r.request().postDataJSON();}catch{body=null;}
      if(body?.kind==='journal_memorable')return r.fulfill({json:{ok:true,kind:'journal_memorable',day:body.day,skipped:'fresh'}});
      return r.fallback();
    });
  }};
  if(menuLayout!==undefined)opts.menuLayout=menuLayout;
  const got=await openHome(page,opts);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});
  return got;
}
const line=page=>page.locator('#homeView [data-home-forget]');
const end=page=>page.locator('#homeView [data-home-forget-end]');
// 메뉴 어디든(하단바·[메뉴] 창·PC 왼쪽 메뉴) 잊지 말기 칸이 있는지: 칸 표시(data-view="basket") 또는 글자 '잊지 말기'.
const menuForget=page=>page.evaluate(()=>{
  const roots=[document.querySelector('#appView .mobile-tabs'),document.querySelector('#mobileMenu nav[aria-label="더 보기"]'),document.querySelector('#appNav')];
  return roots.flatMap(root=>root?[...root.querySelectorAll('button,a')]:[]).filter(el=>el.matches('[data-view="basket"]')||/잊지 말기/.test(el.textContent)).map(el=>el.outerHTML.slice(0,80));
});
const tabIds=page=>page.locator('#appView .mobile-tabs > button').evaluateAll(list=>list.map(b=>b.id==='mobileMenuTab'?'menu':b.dataset.menuId||b.dataset.view||b.dataset.basketKindNav));
async function openEdit(page,width){
  await clickSettingsRow(page,'[data-menu-edit-open]'); // UIU3(요청 3638 ① B): 메뉴 수정은 설정 화면 줄
  await expect(page.locator('#menuEditModal')).toBeVisible();
}

for(const width of [412,1280]){
  for(const [who,menuLayout] of [['새 계정',null],['하단바에 잊지 말기를 둔 저장값',undefined]]){
    test(`${width}px ${who}: 메뉴 창·하단바·PC 왼쪽 메뉴·메뉴 수정 목록에 잊지 말기가 없다`,async({page})=>{
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await fixture(page,{width,...two(),menuLayout});
      expect(await menuForget(page)).toEqual([]);
      if(width<=760){
        await page.locator('#mobileMenuTab').click();
        await expect(page.locator('#mobileMenu')).toBeVisible();
        expect(await menuForget(page)).toEqual([]);
        await page.keyboard.press('Escape');await expect(page.locator('#mobileMenu')).toBeHidden();
      }
      await openEdit(page,width);
      const modal=page.locator('#menuEditModal');
      const ids=await modal.locator('[data-reorder-id]').evaluateAll(rows=>rows.map(row=>row.dataset.reorderId));
      expect(ids.length).toBeGreaterThan(3);
      expect(ids).not.toContain('basket');
      await expect(modal.locator('[data-reorder-id]').filter({hasText:'잊지 말기'})).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  }

  test(`${width}px: 잊지 말기 2 → 홈 '오늘 한 장' 맨 끝 입구 하나로 들어가고(하단 탭 위 띠 없음), 입구는 한 번에 채워진다`,async({page})=>{
    await page.addInitScript(()=>{
      window.__endSeen=[];
      new MutationObserver(()=>{
        const slot=document.querySelector('[data-journal-forget-end]');if(!slot)return;
        const v=slot.firstElementChild?.dataset.homeForgetEnd??'';
        if(window.__endSeen[window.__endSeen.length-1]!==v)window.__endSeen.push(v);
      }).observe(document,{subtree:true,childList:true});
    });
    await fixture(page,{width,...two()});
    await expect(end(page)).toBeVisible();
    await expect(end(page)).toHaveText('잊지 말기 2›');
    // HOME-오늘한장 TODAY-1(사용자 결정 7): 입구는 '오늘 한 장' 칸 맨 끝(일정 칸 아래 줄들의 마지막), 폰도 하단 탭 위 띠 없음(같은 길을 둘 두지 않음).
    expect(await end(page).evaluate(el=>el.parentElement.matches('[data-today-sheet] > :last-child'))).toBe(true);
    expect(await end(page).evaluate(el=>getComputedStyle(el).position)).toBe('static');
    await expect(line(page)).toHaveCount(0);
    expect(await menuForget(page)).toEqual([]);
    await page.waitForLoadState('networkidle');
    expect(await page.evaluate(()=>window.__endSeen.filter(Boolean))).toEqual(['2']);
    await end(page).scrollIntoViewIfNeeded();
    await end(page).click();
    await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('basket');
    await expect(page.locator('#basketView')).toHaveAttribute('data-kind','memo');
    await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();
    await expect(page.locator('#basketView [data-forget-section] .nbx-list [data-nbx-row]')).toHaveCount(2);
  });

  test(`${width}px: 잊지 말기 0 → 띠는 없고 홈 맨 아래 '잊지 말기 ›'로 들어간다(메뉴에는 없음)`,async({page})=>{
    await fixture(page,{width,...none()});
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#homeView [data-journal-tasks] > [data-journal-group="todo"] > [data-wait]')).toHaveCount(0);
    await expect(line(page)).toHaveCount(0);
    await expect(end(page)).toHaveText('잊지 말기›');
    await expect(end(page).locator('.journal-forget-dot')).toHaveCount(0);
    expect(await menuForget(page)).toEqual([]);
    if(width<=760){
      await page.locator('#mobileMenuTab').click();
      await expect(page.locator('#mobileMenu')).toBeVisible();
      expect(await menuForget(page)).toEqual([]);
      await page.keyboard.press('Escape');await expect(page.locator('#mobileMenu')).toBeHidden();
    }
    await end(page).scrollIntoViewIfNeeded();
    await end(page).click();
    await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('basket');
    await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();
  });

  test(`${width}px: 옛 주소 ?view=basket으로 열면 잊지 말기 화면`,async({page})=>{
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await fixture(page,{width,...two(),query:'?view=basket'});
    await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('basket');
    await expect(page.locator('#basketView')).toBeVisible();
    await expect(page.locator('#basketView')).toHaveAttribute('data-kind','memo');
    await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

// 하단바에 잊지 말기를 둔 저장값: 그 자리에 하단바에 없는 첫 기본 칸이 서고(지시 '다른 기본 칸으로'), 화면이 보인 뒤 하단바 칸 수·순서가 한 번도 바뀌지 않는다. 서버 값은 고치지 않는다.
test('412px 저장값 하단바 [홈·잊지 말기·노트·일정] → 잊지 말기 자리에 다른 기본 칸([생활]) — 홈·생활·노트·일정(+나머지)·메뉴로 처음부터 그려지고 서버 값은 그대로',async({page})=>{
  await page.addInitScript(()=>{
    window.__tabsSeen=[];
    const look=()=>{
      if(!document.querySelector('#appView.kptu-ui-ready'))return;
      const tabs=document.querySelector('#appView .mobile-tabs');if(!tabs)return;
      const v=[...tabs.children].map(b=>b.id==='mobileMenuTab'?'menu':b.dataset.menuId||b.dataset.view||b.dataset.basketKindNav).join(',');
      if(window.__tabsSeen[window.__tabsSeen.length-1]!==v)window.__tabsSeen.push(v);
    };
    new MutationObserver(look).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
  });
  const layout={bar:['home','basket','note','calendar'],rest:['files','read','team','bottom','photos']}; // 옛 저장값 그대로 — MENU125: read는 [노트], photos는 [파일]로 읽혀 따로 칸이 없다
  const {prefs}=await fixture(page,{width:412,...two(),menuLayout:layout});
  // MENU-폰막대(요청 4123번): 하단바는 숨긴 메뉴 뺀 모든 메뉴 — 저장 칸 다음에 위 메뉴·아래 칸이 이어진다.
  await expect.poll(()=>tabIds(page)).toEqual(['home','life','note','calendar','files','team','menu']);
  await page.waitForLoadState('networkidle');
  expect(await page.evaluate(()=>window.__tabsSeen)).toEqual(['home,life,note,calendar,files,team,menu']);
  expect(await menuForget(page)).toEqual([]);
  expect(prefs.patches).toEqual([]);
});
