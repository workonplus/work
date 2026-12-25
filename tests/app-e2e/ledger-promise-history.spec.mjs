// 약속 이력 한 장(요청 #4696, 2026-12-25 사용자 결정, 고른 안 docs/design/approved/promise-history.md): 잊지 말기 '지난 약속' 줄을 누르면 아래에서 올라오는 창(PC는 오른쪽 아래).
// 다 받은 뒤 한 번에(창 크기 그대로) · 못 읽으면 다시 시도 · 뒤로가기·바깥·Esc로 닫히고 누른 줄로 · 하단바에 안 가림 · 키보드 · 글로 복사(통화·내부 뺌) · 줄 메뉴 [2주 뒤에 다시].
// 서버·글은 모두 지어낸 것. 시계 2026-10-06(화) 10:00 KST(openHome).
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {asUser} from './helpers/session-login.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',HIST=SB+'/rest/v1/rpc/app_ledger_promise_history';
const rec=n=>({id:`p${n}`,title:`가상 약속 ${n}`,counterparty:'가상회사',follow_up_on:'2026-10-03'});
const line=(o={})=>({day:null,by:null,place:null,quotes:[],source:'가상 원문',doc_type:'other',location:'',drive_file_id:null,closed:false,skip:null,...o});
const U=n=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
const LINES=[line({day:'2026-09-28',place:'3차 가상 협의',by:'가상 본부장',quotes:['10월 3일까지 공개하겠다'],location:`web2:note:${U(1)}`,source:'가상 노트(3차)'}),
  line({day:'2026-09-20',quotes:['다음 주로 미룬다'],location:`web2:call:${U(2)}`,doc_type:'call_transcript',source:'통화(가상 담당자)',skip:'call'}),
  line({day:'2026-09-10',place:'1차 가상 협의',by:'가상 본부장',quotes:['9월 안에 공개하겠다']})];
const history=(id,o={})=>({id,title:'가상 약속 '+id.slice(1),counterparty:'가상회사',status:'waiting',due:'2026-10-03',check:null,count:3,delays:2,lines:LINES,
  others:{kept:1,late:1,waiting:0,rows:[{id:'p8',title:'다른 가상 약속',state:'late',due:'2026-10-01',check:null},{id:'p9',title:'지킨 가상 약속',state:'kept',due:null,check:null}]},
  copy:{title:'점검표 공개',due:'2026-10-03'},today:'2026-10-06',...o});

async function open(page,width,{rows=[rec(1),rec(2),rec(3)],reply=id=>({json:history(id)}),slim=false}={}){
  const srv={state:new Map(rows.map(r=>[r.id,true])),asked:[],calls:[],gate:null,reply};
  await page.setViewportSize({width,height:900});
  if(slim)asUser(page);
  await openHome(page,{...(slim?{features:[]}:{}),beforeLoad:async()=>{
    await page.route(SB+'/rest/v1/app_ledger_records**',r=>r.request().method()==='GET'?r.fulfill({json:rows.filter(x=>srv.state.get(x.id))}):r.fulfill({status:405,json:{}}));
    await page.route(HIST,async r=>{const id=r.request().postDataJSON().p_record_id;srv.asked.push(id);await srv.gate;return r.fulfill(srv.reply(id,srv.asked.length));});
    await page.route(SB+'/rest/v1/rpc/app_ledger_commitment_close',r=>{const b=r.request().postDataJSON();srv.calls.push(b);srv.state.set(b.p_record_id,false);return r.fulfill({json:{ok:true,id:'new-'+b.p_record_id,status:b.p_to}});});
    await page.route(SB+'/rest/v1/rpc/app_ledger_commitment_close_undo',r=>{const b=r.request().postDataJSON();srv.calls.push(b);srv.state.set(b.p_new_id.slice(4),true);return r.fulfill({json:{ok:true}});});
  }});
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await expect(row(page,1)).toBeVisible();
  return srv;
}
const row=(page,n)=>page.locator(`#basketView [data-nbx-row="g:p${n}"]`),btn=(page,n)=>row(page,n).locator('[data-forget-promise]');
const sheet=page=>page.locator('#promiseHistorySheet'),lines=page=>sheet(page).locator('[data-ph-lines] > li');
const still=page=>page.evaluate(()=>Promise.all(document.querySelector('#promiseHistorySheet').getAnimations().map(a=>a.finished.catch(()=>{}))));
const undo=page=>page.locator('[data-undo-notice]');

for(const width of [1280,412,360,344]){
  test(`${width}px: 줄을 누르면 창, 다 받은 뒤 한 번에(창 크기 그대로), 하단바에 안 가리고, 뒤로가기로 그 자리`,async({page})=>{
    const srv=await open(page,width);let go;srv.gate=new Promise(r=>{go=r;});
    await expect(row(page,1).locator('button:visible')).toHaveText(['가상 약속 1','10-03(3일 지남) · 가상회사','지킴','됐어']);
    const spot=(await row(page,1).boundingBox()).y;
    await btn(page,1).click();
    await expect(sheet(page).locator('[data-wait]')).toBeVisible();await expect(sheet(page).locator('[data-ph-title]')).toHaveText('가상 약속 1');
    await still(page);const wait=await sheet(page).boundingBox();
    go();await expect(lines(page)).toHaveCount(3);
    const box=await sheet(page).boundingBox();expect(box).toEqual(wait);
    await expect(sheet(page).locator('[data-ph-meta]')).toHaveText('가상회사 · 기한 10/3');
    await expect(sheet(page).locator('[data-ph-nums]')).toHaveText('약속 3번 · 기한 2번 미룸 · 안 지킴 · 3일 지남');
    await expect(lines(page).first()).toHaveText('9/28 · 3차 가상 협의 · 가상 본부장10월 3일까지 공개하겠다');
    // 말한 사람·자리를 모르면 비운다(짐작하지 않음).
    await expect(lines(page).nth(1)).toHaveText('9/20 · 통화 · 가상 담당자다음 주로 미룬다');
    if(width===1280){expect(box.x+box.width).toBeGreaterThan(width-40);expect(box.y+box.height).toBeGreaterThan(900-60);expect(box.width).toBeLessThan(600);}
    else{const bar=await page.evaluate(()=>{const n=document.querySelector('.mobile-tabs');return n.getBoundingClientRect().top;});
      expect(box.y+box.height).toBeLessThanOrEqual(bar+.5);expect(box.y+box.height).toBeLessThan(900);}
    // 숫자 줄은 '안 지킴 · 3일 지남' 같은 한 덩어리째 넘어간다(말 중간에서 꺾이지 않음).
    expect(await sheet(page).locator('[data-ph-nums] > span').evaluateAll(ns=>ns.every(n=>n.getClientRects().length===1))).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(await sheet(page).evaluate(n=>n.scrollWidth<=n.clientWidth)).toBe(true);
    await page.goBack();await expect(sheet(page)).toHaveCount(0);
    expect((await row(page,1).boundingBox()).y).toBe(spot);expect(await page.evaluate(()=>window.KPTURouter.current)).toBe('basket');
    expect(srv.asked).toEqual(['p1']);
  });
}

test('바깥 누르기·Esc·✕로 닫히고 누른 줄로 돌아온다, 키보드 Enter로 열린다',async({page})=>{
  await open(page,1280);
  await btn(page,2).focus();await page.keyboard.press('Enter');await expect(lines(page)).toHaveCount(3);
  await page.keyboard.press('Escape');await expect(sheet(page)).toHaveCount(0);await expect(btn(page,2)).toBeFocused();
  await page.keyboard.press('Enter');await expect(lines(page)).toHaveCount(3);
  await page.mouse.click(200,200);await expect(sheet(page)).toHaveCount(0);await expect(btn(page,2)).toBeFocused();
  // 글 아래 작은 줄을 눌러도 같은 창.
  await row(page,2).locator('.nbx-meta').click();await expect(lines(page)).toHaveCount(3);
  await sheet(page).getByRole('button',{name:'닫기'}).click();await expect(sheet(page)).toHaveCount(0);await expect(btn(page,2)).toBeFocused();
});

test('읽기 실패는 없음이 아니라 다시 시도, 다시 누르면 그려진다',async({page})=>{
  await open(page,412,{reply:(id,n)=>n===1?{status:500,json:{message:'x'}}:{json:history(id)}});
  await btn(page,1).click();
  await expect(sheet(page).locator('[data-wait-fail]')).toBeVisible();await expect(sheet(page)).not.toContainText('없음');
  await sheet(page).locator('[data-ph-retry]').click();await expect(lines(page)).toHaveCount(3);
});

test('그사이 폐기된 약속이면 다시 시도가 아니라 창이 닫히고 알린다',async({page})=>{
  await open(page,412,{reply:()=>({status:500,json:{code:'P0002',message:'LEDGER_HISTORY_NOT_FOUND'}})});
  await btn(page,1).click();
  await expect(page.getByText('원래 기록이 없어요')).toBeVisible();await expect(sheet(page)).toHaveCount(0);await expect(btn(page,1)).toBeVisible();
});

test('이어진 원문이 없으면 숫자를 지어내지 않고, 저절로 붙은 확인일은 지남이라 하지 않는다',async({page})=>{
  await open(page,412,{reply:id=>({json:history(id,{count:0,delays:0,lines:[],due:null,check:'2026-10-03',others:{kept:0,late:0,waiting:0,rows:[]},copy:{title:'가상',due:null}})})});
  await btn(page,1).click();
  await expect(sheet(page).locator('[data-ph-meta]')).toHaveText('가상회사 · 확인할 때 10/3');
  await expect(sheet(page).locator('[data-wait]')).toHaveCount(0);
  for(const word of ['번','지남','안 지킴','다른 약속','글로 복사'])await expect(sheet(page)).not.toContainText(word);
});

test('글로 복사: 통화 줄은 빼고 몇 건 뺐는지 화면과 알림에, 복사한 글에는 통화 내용이 없다',async({page,context})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  await open(page,412);await btn(page,1).click();
  await expect(sheet(page).locator('[data-ph-skip]')).toHaveText('1건 뺌(통화)');
  await sheet(page).getByRole('button',{name:'글로 복사'}).click();
  await expect(sheet(page)).toContainText('복사했어요 · 1건 뺌(통화)');
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe("가상회사는 9월 10일 1차 가상 협의 등 2차례에 걸쳐 '점검표 공개'를 약속함. 약속한 날은 9월 10일, 9월 28일임. 기한은 10월 3일이며, 10월 6일 현재 지킨 기록이 없음.");
});

test('글로 복사: 통화·내부 줄이 함께 있으면 둘 다 빼고 뺀 수를 적는다',async({page,context})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  await open(page,412,{reply:id=>({json:history(id,{count:4,lines:[...LINES,line({day:'2026-09-15',place:'가상 내부 회의',quotes:['내부에서만 볼 말'],skip:'internal'})]})})});
  await btn(page,1).click();await expect(lines(page)).toHaveCount(4);
  await expect(sheet(page).locator('[data-ph-skip]')).toHaveText('2건 뺌(통화·내부)');
  await sheet(page).getByRole('button',{name:'글로 복사'}).click();
  await expect(sheet(page)).toContainText('복사했어요 · 2건 뺌(통화·내부)');
  const copied=await page.evaluate(()=>navigator.clipboard.readText());
  expect(copied).toContain('2차례에 걸쳐');for(const word of ['내부','통화','9월 15일','9월 20일','뺌'])expect(copied).not.toContain(word);
});

test('같은 상대의 다른 약속: 펼쳐 누르면 그 이력, 뒤로 한 번 = 앞 이력, 한 번 더 = 목록',async({page})=>{
  const srv=await open(page,412);await btn(page,1).click();
  const others=sheet(page).locator('[data-ph-others]');await expect(others.locator('summary')).toHaveText('이 상대의 다른 약속 지킴 1 · 안 지킴 1');
  await others.locator('summary').click();await others.locator('[data-ph-other="p8"]').click();
  await expect(sheet(page).locator('[data-ph-title]')).toHaveText('가상 약속 8');await expect(lines(page)).toHaveCount(3);
  await page.goBack();await expect(sheet(page).locator('[data-ph-title]')).toHaveText('가상 약속 1');await expect(lines(page)).toHaveCount(3);
  await page.goBack();await expect(sheet(page)).toHaveCount(0);await expect(btn(page,1)).toBeVisible();
  expect(srv.asked).toEqual(['p1','p8']);
});

for(const width of [1280,412,344]){
  test(`${width}px 다른 약속에서: 뒤로가기·Esc = 앞 이력(펼침·넘긴 자리 그대로, 한 번에), ✕·바깥 = 창 닫고 목록`,async({page})=>{
    const many=[...Array(14)].map((_,i)=>line({day:`2026-08-${String(28-i).padStart(2,'0')}`,place:`가상 협의 ${i}`,quotes:['공개하겠다']}));
    const srv=await open(page,width,{reply:id=>({json:history(id,{lines:id==='p1'?many:LINES})})});
    const others=sheet(page).locator('[data-ph-others]'),title=sheet(page).locator('[data-ph-title]'),top=()=>sheet(page).evaluate(n=>n.scrollTop);
    await btn(page,1).click();await expect(lines(page)).toHaveCount(14);await still(page);
    await others.locator('summary').click();await sheet(page).evaluate(n=>{n.scrollTop=n.scrollHeight-n.clientHeight-20;});
    // 견주는 자리는 줄을 누른 그 순간의 자리(시험 도구가 누르기 전에 줄을 화면 안으로 당길 수 있다).
    await page.evaluate(()=>document.addEventListener('click',e=>{if(e.target.closest?.('[data-ph-other]'))window.__at=document.querySelector('#promiseHistorySheet').scrollTop;},true));
    const child=async()=>{await others.locator('[data-ph-other="p8"]').click();await expect(title).toHaveText('가상 약속 8');await expect(lines(page)).toHaveCount(3);await still(page);};
    for(const back of [()=>page.goBack(),()=>page.keyboard.press('Escape')]){
      await child();await back();
      await expect(title).toHaveText('가상 약속 1');await expect(others).toHaveAttribute('open','');await still(page);
      const at=await page.evaluate(()=>window.__at);expect(at).toBeGreaterThan(100);expect(Math.abs(await top()-at)).toBeLessThan(1);await expect(others.locator('[data-ph-other="p8"]')).toBeFocused();
    }
    expect(srv.asked).toEqual(['p1','p8','p8']);   // 앞 이력은 받아 둔 것으로 바로 그린다
    await child();await sheet(page).getByRole('button',{name:'닫기'}).click();
    await expect(sheet(page)).toHaveCount(0);await expect(btn(page,1)).toBeFocused();
    await btn(page,1).click();await expect(lines(page)).toHaveCount(14);await still(page);await others.locator('summary').click();await child();
    await page.mouse.click(200,60);await expect(sheet(page)).toHaveCount(0);await expect(btn(page,1)).toBeFocused();
    expect(await page.evaluate(()=>[window.KPTURouter.current,!!history.state?.kptuBottomSheet])).toEqual(['basket',false]);
  });
}

test('다른 약속에 들어간 사이 미룬 것이 있으면 앞 이력으로 돌아올 때 다시 읽는다',async({page})=>{
  const srv=await open(page,412),others=sheet(page).locator('[data-ph-others]'),menu=page.locator('#rowMenu');
  await btn(page,1).click();await others.locator('summary').click();await others.locator('[data-ph-other="p8"]').click();
  await expect(sheet(page).locator('[data-ph-title]')).toHaveText('가상 약속 8');await expect(lines(page)).toHaveCount(3);
  await others.locator('summary').click();await others.locator('[data-ph-other="p8"]').click({button:'right'});await menu.getByRole('button',{name:'2주 뒤에 다시'}).click();
  await expect.poll(()=>srv.asked).toEqual(['p1','p8','p8']);
  await page.goBack();await expect(sheet(page).locator('[data-ph-title]')).toHaveText('가상 약속 1');
  await expect.poll(()=>srv.asked).toEqual(['p1','p8','p8','p1']);await expect(others).toHaveAttribute('open','');
});

test('원문 열기: 창이 닫히고 그날 업무일지로, 뒤로 한 번 = 잊지 말기 그 줄. 지워진 원문이면 자리를 옮기지 않고 알린다',async({page})=>{
  await open(page,412);
  let kept=true;await page.route(SB+'/rest/v1/app_notes?id=eq.'+U(1)+'**',r=>r.fulfill({json:kept?[{id:U(1),kind:'diary',journal_day:'2026-10-02'}]:[]}));
  await btn(page,1).click();await lines(page).first().locator('button').click();
  await expect(sheet(page)).toHaveCount(0);await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('home');
  await page.goBack();await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('basket');await expect(btn(page,1)).toBeVisible();await expect(sheet(page)).toHaveCount(0);
  kept=false;await btn(page,1).click();await lines(page).first().locator('button').click();
  await expect(page.getByText('원래 기록이 없어요')).toBeVisible();await expect(sheet(page)).toHaveCount(0);await expect(btn(page,1)).toBeVisible();
});

for(const width of [1280,412]){
  test(`${width}px 줄 메뉴 [2주 뒤에 다시]: 우클릭·Shift+F10, 줄이 바로 빠지고 [되돌리기]로 제자리, [지킴]·[됐어]는 줄에 그대로`,async({page})=>{
    const srv=await open(page,width),menu=page.locator('#rowMenu');
    await btn(page,2).focus();await page.keyboard.press('Shift+F10');
    await expect(menu.getByRole('button')).toHaveText(['열기','2주 뒤에 다시']);
    await page.keyboard.press('Escape');await expect(menu).toBeHidden();await expect(sheet(page)).toHaveCount(0);
    await row(page,2).click({button:'right'});await menu.getByRole('button',{name:'2주 뒤에 다시'}).click();
    await expect(row(page,2)).toHaveCount(0);await expect(undo(page)).toContainText('2주 뒤에 다시 보여요.');
    expect(srv.calls).toEqual([{p_record_id:'p2',p_to:'later'}]);
    await undo(page).getByRole('button',{name:'되돌리기'}).click();await expect(row(page,2)).toHaveCount(1);
    expect(srv.calls[1]).toEqual({p_new_id:'new-p2'});
    await expect(page.locator('#basketView [data-promise-row] .nbx-body')).toHaveText(['가상 약속 1','가상 약속 2','가상 약속 3']);
    await row(page,3).click({button:'right'});await menu.getByRole('button',{name:'열기'}).click();await expect(lines(page)).toHaveCount(3);
    await page.keyboard.press('Escape');await expect(sheet(page)).toHaveCount(0);
    await row(page,1).getByRole('button',{name:'지킴'}).click();await expect(row(page,1)).toHaveCount(0);await expect(sheet(page)).toHaveCount(0);
    expect(srv.calls.at(-1)).toEqual({p_record_id:'p1',p_to:'fulfilled'});
  });
}

test('이력 창의 다른 약속 줄도 같은 메뉴: 2주 미루면 이력과 목록이 다시 읽힌다',async({page})=>{
  const srv=await open(page,1280),menu=page.locator('#rowMenu');
  await btn(page,1).click();await sheet(page).locator('[data-ph-others] summary').click();
  await sheet(page).locator('[data-ph-other="p8"]').click({button:'right'});await menu.getByRole('button',{name:'2주 뒤에 다시'}).click();
  await expect.poll(()=>srv.calls).toEqual([{p_record_id:'p8',p_to:'later'}]);await expect.poll(()=>srv.asked).toEqual(['p1','p1']);
  await expect(sheet(page).locator('[data-ph-others]')).toHaveAttribute('open','');
});

test('기능이 줄어든 계정: 줄은 전처럼 글이고 눌러도 창·메뉴가 없다',async({page})=>{
  const srv=await open(page,412,{slim:true});
  await expect(btn(page,1)).toHaveCount(0);await row(page,1).locator('.nbx-body').click();await expect(sheet(page)).toHaveCount(0);
  await expect(row(page,1).getByRole('button')).toHaveText(['지킴','됐어']);expect(srv.asked).toEqual([]);
});

test.describe('손가락',()=>{
  test.use({hasTouch:true,isMobile:true,viewport:{width:412,height:900}});
  test('꾹 누르면 줄 메뉴가 뜨고 창은 열리지 않는다, 톡 누르면 창',async({page})=>{
    await open(page,412);
    const b=await btn(page,2).boundingBox(),cdp=await page.context().newCDPSession(page),pt=[{x:b.x+20,y:b.y+b.height/2}];
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pt});await page.waitForTimeout(650);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await expect(page.locator('#rowMenu').getByRole('button')).toHaveText(['열기','2주 뒤에 다시']);await expect(sheet(page)).toHaveCount(0);
    await page.goBack();await expect(page.locator('#rowMenu')).toBeHidden();
    await btn(page,2).tap();await expect(lines(page)).toHaveCount(3);
  });
});
