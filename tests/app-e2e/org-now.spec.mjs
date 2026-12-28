// ORGNOW ④(요청 #4511): 조직 상세 맨 위 '지금' 문단(#wdNow). 설계 docs/design/org-now-summary.md 2-3~2-5절, 고른 안 docs/design/approved/org-now.md.
// 지키는 것: 열 때 한 번에 최종 모양(저장된 문단 바로·높이 안 바뀜) · 지문 같으면 부탁 안 함/다르면 한 번 · 하루 6번 넘으면 안 부름 ·
// 번호 → 기록 열림 · 펼침 키보드·터치 · 상태별 모양(기록 없음·만드는 중·실패) · 다시 정리 못 함 까닭 · 이전 요약 빈 칸 안 그림 · 저장 뒤 3초 조용하면 한 번.
// 가짜 서버는 tests/org-now-e2e-fixture.mjs(screen-open-once.spec.mjs 공통 표와 함께 씀).
import {test,expect} from '@playwright/test';
import {makeState,fixture,openOrg,ORG,TODAY,okReply} from '../org-now-e2e-fixture.mjs';
test.use({hasTouch:true,timezoneId:'Asia/Seoul'});
const tap=(page,loc,width)=>width<761?loc.tap():loc.click();
const nowBox=page=>page.locator('#wdNow');
const height=page=>nowBox(page).evaluate(e=>Math.round(e.getBoundingClientRect().height));
const gate=()=>{let open;const p=new Promise(r=>{open=r});return {p,open}};
const settleFacts=async(page,st,n=1)=>{await expect.poll(()=>st.factReads).toBeGreaterThanOrEqual(n);await page.waitForTimeout(150)};

for(const width of [412,1280]){
  test(`${width}: 저장된 문단은 열 때 바로 그려지고, 지문이 같으면 부탁하지 않고, 높이가 바뀌지 않는다`,async({page})=>{
    const st=makeState(),g=gate();st.gateFacts=g.p;
    const {errors}=await fixture(page,width,st);
    await openOrg(page);
    // 재료 읽기가 끝나기 전(늦는 서버)에도 저장된 문단이 최종 모양으로 보인다.
    await expect(nowBox(page)).toBeVisible();
    await expect(nowBox(page).locator('[data-now-state]')).toContainText('조정 신청 뒤 회의를 기다림');
    await expect(nowBox(page).locator('.wd-now-at')).toHaveText('10.5. 정리');
    await expect(nowBox(page).locator('[data-now-more] summary')).toHaveText('다음 일정 2 · 약속 1');
    const before=await height(page);
    // 자리 순서: 쟁의 단계 줄 → 지금 → 기록 입력칸
    const order=await page.locator('#wdModal .wd-card').evaluate(c=>({top:c.querySelector('.wd-top').getBoundingClientRect().top,now:c.querySelector('#wdNow').getBoundingClientRect().top,inbox:c.querySelector('#wdInboxText').getBoundingClientRect().top}));
    expect(order.top).toBeLessThan(order.now);expect(order.now).toBeLessThan(order.inbox);
    g.open();await settleFacts(page,st);
    expect(await height(page)).toBe(before);
    await expect(nowBox(page).locator('[data-now-busy]')).toHaveText('');
    expect(st.aiCalls).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  test(`${width}: 같은 글이 이어진 사흘이면 '다음 일정'은 기간 한 줄('12.21.~12.23.')이고 숫자도 1이다`,async({page})=>{
    const parts={v:1,state:{text:'합성 가 지부는 투표를 기다림.',ev:[0]},next:[{day:'2026-12-21',text:'합성 투표 진행',ev:[0]},{day:'2026-12-22',text:'합성 투표 진행',ev:[0]},{day:'2026-12-23',text:'합성 투표 진행',ev:[0]}],promises:[]};
    const st=makeState({parts});const {errors}=await fixture(page,width,st);
    await openOrg(page);
    await expect(nowBox(page).locator('[data-now-more] summary')).toHaveText('다음 일정 1 · 약속 0');
    await nowBox(page).locator('[data-now-more] summary').click();
    const rows=nowBox(page).locator('[data-now-next] li');
    await expect(rows).toHaveCount(1);
    await expect(rows.locator('.wd-now-d')).toHaveText('12.21.~12.23.');
    const h=await rows.locator('.wd-now-d').evaluate(e=>{const r=e.getBoundingClientRect();return {h:r.height,lh:parseFloat(getComputedStyle(e).lineHeight)||0}});
    expect(h.h).toBeLessThan(h.lh*1.6||40);   // 날짜 칸이 두 줄로 꺾이지 않음
    await expect(rows.locator('[data-now-ref]')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test(`${width}: 기간 글은 날짜 칸을 넘치지 않고, 한 목록 안 글 시작선은 같다(FIX4542)`,async({page})=>{
    const parts={v:1,state:{text:'합성 가 지부는 투표를 기다림.',ev:[0]},next:[{day:'2026-12-21',text:'합성 투표 진행',ev:[0]},{day:'2026-12-22',text:'합성 투표 진행',ev:[0]},{day:'2026-12-28',text:'합성 결과 알림 아주 긴 글이 이어져 줄이 꺾이는지 보는 합성 문장',ev:[0]}],promises:[]};
    const st=makeState({parts});const {errors}=await fixture(page,width,st);
    await openOrg(page);
    await nowBox(page).locator('[data-now-more] summary').click();
    const rows=nowBox(page).locator('[data-now-next] li');
    await expect(rows).toHaveCount(2);
    const box=await rows.evaluateAll(lis=>lis.map(li=>{const d=li.querySelector('.wd-now-d'),t=d.nextElementSibling;const dr=d.getBoundingClientRect(),tr=t.getBoundingClientRect();return {dRight:dr.right,tLeft:tr.left,sw:d.scrollWidth,cw:d.clientWidth}}));
    for(const b of box){
      expect(b.sw).toBeLessThanOrEqual(b.cw);          // 날짜 글이 칸 안에 다 들어감
      expect(b.dRight).toBeLessThanOrEqual(b.tLeft);   // 날짜 칸 오른쪽 끝 ≤ 일정 글 왼쪽 시작
    }
    expect(Math.abs(box[0].tLeft-box[1].tLeft)).toBeLessThan(1);   // 글 시작선 같음
    expect(errors).toEqual([]);
  });

  test(`${width}: 펼침은 키보드·터치로 열리고 다음 일정·약속 줄이 나온다(지난 일정은 흐리게, 원장 약속은 '원장')`,async({page})=>{
    const st=makeState(),g=gate();st.gateFacts=g.p;const {errors}=await fixture(page,width,st);
    await openOrg(page);
    const sum=nowBox(page).locator('[data-now-more] summary');
    await expect(nowBox(page).locator('[data-now-next]')).toBeHidden();
    // 재료 읽기 답이 오면 앱이 이 칸을 한 번 더 통째로 다시 그린다(초점·펼침이 사라짐). 그 마지막 다시 그리기가 끝난 뒤에 키를 누른다 —
    // 답을 붙잡아 두고(gate) 다시 그리기를 지켜본 뒤 푼다. 그냥 누르면 다시 그리는 사이에 눌러 펼침이 거꾸로 되거나 초점이 사라진다.
    await page.evaluate(()=>{window.__nowRepaint=new Promise(res=>{const mo=new MutationObserver(()=>{mo.disconnect();res(true)});mo.observe(document.querySelector('#wdNow'),{childList:true,subtree:true})})});
    g.open();await expect.poll(()=>st.factReads).toBeGreaterThanOrEqual(1);
    await page.evaluate(()=>window.__nowRepaint);
    await expect(sum).toBeVisible();
    await sum.focus();await page.keyboard.press('Enter');
    await expect(nowBox(page).locator('[data-now-next]')).toBeVisible();
    await expect(nowBox(page).locator('[data-now-next] li')).toHaveCount(2);
    await expect(nowBox(page).locator('[data-now-next] li').first()).toContainText('10.9.');
    await expect(nowBox(page).locator('[data-now-next] li.wd-now-past')).toContainText('사전 협의(지남)');
    await expect(nowBox(page).locator('[data-now-promises] li')).toContainText('사측 자료 보내 주기로 함');
    await expect(nowBox(page).locator('[data-now-promises] .wd-now-ledger')).toHaveText('원장');
    await expect(nowBox(page).locator('[data-now-promises] [data-now-ref]')).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(nowBox(page).locator('[data-now-next]')).toBeHidden();
    await tap(page,sum,width);
    await expect(nowBox(page).locator('[data-now-next]')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test(`${width}: 안 끝난 약속을 누르면 약속 이력이 이 조직 창 위에 열리고, 뒤로 한 번이면 그 조직 상세(요청 #4696)`,async({page})=>{
    const st=makeState(),asked=[];const {errors}=await fixture(page,width,st);
    await page.route('**/rest/v1/rpc/app_ledger_promise_history',r=>{asked.push(r.request().postDataJSON().p_record_id);return r.fulfill({json:{id:'x',title:'합성 약속',counterparty:'합성 사측',status:'waiting',due:'2026-10-01',check:null,count:1,delays:0,
      lines:[{day:'2026-09-20',by:null,place:'합성 협의',quotes:['보내겠다'],source:'합성',location:'',skip:null,closed:false}],others:{kept:0,late:0,waiting:0,rows:[]},copy:{title:null,due:null}}});});
    await openOrg(page);
    const promise=nowBox(page).locator('[data-now-promise]'),sheet=page.locator('#promiseHistorySheet');
    await nowBox(page).locator('[data-now-more] summary').click();
    await expect(promise).toHaveText('사측 자료 보내 주기로 함');
    await promise.click();await expect(sheet.locator('[data-ph-lines] li')).toHaveText('9/20 · 합성 협의보내겠다');
    if(width<761){ // 조직 창이 하단바를 덮고 있으니 그 자리를 비우지 않고 화면 아래 끝에 붙는다
      await sheet.evaluate(n=>Promise.all(n.getAnimations().map(a=>a.finished.catch(()=>{}))));
      const box=await sheet.boundingBox();expect(Math.abs(box.y+box.height-page.viewportSize().height)).toBeLessThan(.5);
    }
    await page.goBack();await expect(sheet).toHaveCount(0);await expect(nowBox(page)).toBeVisible();
    await promise.focus();await page.keyboard.press('Enter');await expect(sheet.locator('[data-ph-lines] li')).toHaveCount(1);
    await page.keyboard.press('Escape');await expect(sheet).toHaveCount(0);await expect(nowBox(page)).toBeVisible();
    expect(asked).toHaveLength(2);expect(errors).toEqual([]);
  });

  test(`${width}: 근거 번호를 누르면 그 기록이 열리고 닫으면 이 조직 상세로 돌아온다`,async({page})=>{
    const st=makeState();const {errors}=await fixture(page,width,st);
    await openOrg(page);
    const first=nowBox(page).locator('[data-now-state] [data-now-ref]');
    await expect(first).toHaveText('①');
    await tap(page,first,width);
    await expect(page.locator('#kptuRecordSheet')).toBeVisible();
    await expect(page.locator('#kptuRecordSheet')).toContainText('조정 신청서 제출 합성 기록');
    await page.locator('#kptuRecordSheet [data-record-sheet-close]').click();
    await expect(page.locator('#kptuRecordSheet')).toBeHidden();
    await expect(page.locator('#wdModal')).toBeVisible();
    // 연결 노트 번호(②)도 그 기록
    await nowBox(page).locator('[data-now-more] summary').click();
    const second=nowBox(page).locator('[data-now-next] [data-now-ref]',{hasText:'②'}).first();
    await tap(page,second,width);
    await expect(page.locator('#kptuRecordSheet')).toContainText('연결 노트');
    expect(errors).toEqual([]);
  });

  test(`${width}: 지문이 다르면 한 번 부탁하고 같은 자리에서 글만 바뀐다('정리 중' 자리는 고정)`,async({page})=>{
    const st=makeState({saved:'stale'}),g=gate();st.gateAi=g.p;st.aiReply={status:200,json:okReply()};
    await fixture(page,width,st);
    await openOrg(page);
    await expect(nowBox(page).locator('[data-now-busy]')).toHaveText('정리 중');
    await expect(nowBox(page).locator('[data-now-state]')).toContainText('조정 신청 뒤 회의를 기다림');
    expect(await nowBox(page).evaluate(e=>e.querySelectorAll('[data-now-skel]').length)).toBe(0);
    const during=await height(page);
    g.open();
    await expect(nowBox(page).locator('[data-now-state]')).toContainText('조정 회의를 마치고 결과를 기다림');
    await expect(nowBox(page).locator('[data-now-busy]')).toHaveText('');
    await expect(nowBox(page).locator('.wd-now-at')).toHaveText('10.6. 정리');
    expect(st.aiCalls).toEqual([{kind:'org_now',organization_id:ORG}]);
    expect(during).toBeGreaterThan(0);
  });

  test(`${width}: 같은 조직 오늘 6번을 넘으면 부르지 않는다`,async({page})=>{
    const st=makeState({saved:'stale',now_day:TODAY,now_count:6});
    await fixture(page,width,st);
    await openOrg(page);
    await settleFacts(page,st);
    await expect(nowBox(page).locator('[data-now-state]')).toContainText('조정 신청 뒤 회의를 기다림');
    await expect(nowBox(page).locator('[data-now-busy]')).toHaveText('');
    expect(st.aiCalls).toHaveLength(0);
  });

  test(`${width}: 저장된 것이 없고 만드는 중이면 회색 줄 자리를 잡고, 오면 글로 바뀐다`,async({page})=>{
    const st=makeState({saved:null}),g=gate();st.gateAi=g.p;
    await fixture(page,width,st);
    await openOrg(page);
    await expect(nowBox(page).locator('[data-now-skel]')).toBeVisible();
    await expect(nowBox(page)).toHaveAttribute('data-now-state','making');
    const making=await height(page);
    expect(making).toBeGreaterThan(40);
    g.open();
    await expect(nowBox(page).locator('[data-now-state]')).toContainText('결과를 기다림');
    expect(st.aiCalls).toHaveLength(1);
  });

  test(`${width}: 기록이 없으면 한 줄만 그리고 부르지 않는다`,async({page})=>{
    const st=makeState({saved:null,updates:[],links:[]});
    await fixture(page,width,st);
    await openOrg(page);
    await expect(nowBox(page).locator('[data-now-empty]')).toHaveText('기록이 쌓이면 지금 상태를 정리해 보여 줘요.');
    // 만드는 단추는 없다. 머리 끝 ✎(직접 더하기, ORGNOW-수정)만 있다.
    await expect(nowBox(page).locator('button:not([data-now-edit])')).toHaveCount(0);
    await expect(nowBox(page).locator('[data-now-edit]')).toHaveCount(1);
    await settleFacts(page,st);
    expect(st.aiCalls).toHaveLength(0);
  });

  test(`${width}: 서버가 정리할 재료가 없다고 답하면(오래된 기록뿐) 회색 줄로 남지 않고 한 줄로 끝난다`,async({page})=>{
    const st=makeState({saved:null});st.aiReply={status:200,json:{ok:true,kind:'org_now',organization_id:ORG,empty:true,partial:false}};
    await fixture(page,width,st);
    await openOrg(page);
    await expect.poll(()=>st.aiCalls.length).toBe(1);
    await expect(nowBox(page).locator('[data-now-empty]')).toHaveText('기록이 쌓이면 지금 상태를 정리해 보여 줘요.');
    await expect(nowBox(page).locator('[data-now-skel]')).toHaveCount(0);
    await expect(nowBox(page)).toHaveAttribute('data-now-state','empty');
    await expect(nowBox(page).locator('[data-now-busy]')).toHaveText('');
  });

  test(`${width}: 서버가 재료를 덜 읽은 빈 답이면 정리하지 못했다고 알린다`,async({page})=>{
    const st=makeState({saved:null});st.aiReply={status:200,json:{ok:true,kind:'org_now',organization_id:ORG,empty:true,partial:true}};
    await fixture(page,width,st);
    await openOrg(page);
    await expect(nowBox(page).locator('[data-now-failed]')).toHaveText('지금은 정리하지 못했어요.');
    await expect(nowBox(page).locator('[data-now-skel]')).toHaveCount(0);
  });

  test(`${width}: 정리하지 못하면 저장된 것이 없을 땐 한 줄, 있을 땐 '다시 정리 못 함'과 까닭 한 줄`,async({page})=>{
    const none=makeState({saved:null});none.aiReply={status:429,json:{ok:false,error:'daily_limit'}};
    await fixture(page,width,none);
    await openOrg(page);
    await expect(nowBox(page).locator('[data-now-failed]')).toHaveText('지금은 정리하지 못했어요.');
  });
  test(`${width}: 저장된 문단이 있고 정리에 실패하면 문단은 그대로, 머리에 '다시 정리 못 함' → 까닭 한 줄`,async({page})=>{
    const st=makeState({saved:'stale'});st.aiReply={status:429,json:{ok:false,error:'daily_limit'}};
    await fixture(page,width,st);
    await openOrg(page);
    const why=nowBox(page).locator('[data-now-why]');
    await expect(why).toHaveText('다시 정리 못 함');
    await expect(nowBox(page).locator('[data-now-state]')).toContainText('조정 신청 뒤 회의를 기다림');
    await tap(page,why,width);
    await expect(nowBox(page).locator('[data-now-why-text]')).toContainText('횟수를 다 썼어요');
    expect(st.aiCalls).toHaveLength(1);
  });

  test(`${width}: 이전 요약 탭은 두 칸이 모두 비면 그리지 않고, 옛 글이 있으면 그대로 그린다`,async({page})=>{
    const st=makeState();
    await fixture(page,width,st);
    await openOrg(page);
    await page.locator('#wdModal [data-wd-tab="recent"]').click();
    await expect(page.locator('#wdModal [data-wd-panel="recent"]')).toBeVisible();
    await expect(page.locator('#wdMonthSummary,#wdYearSummary,.wd-summary-card')).toHaveCount(0);
    await expect(page.locator('#wdModal [data-wd-tab="recent"]')).toHaveText('이전 요약');
    // 옛 글이 있는 조직(기록이 없어 '지금'은 한 줄)
    st.updates=[];st.links=[];st.saved=null;
    await openOrg(page,'합성 나 지부');
    await page.locator('#wdModal [data-wd-tab="recent"]').click();
    await expect(page.locator('#wdMonthSummary')).toHaveText('옛 한 달 글');
    await expect(page.locator('#wdYearSummary')).toHaveText('없음');
  });
}

test('412: 기록을 저장하면 3초 조용한 뒤 한 번만 부탁한다(연달아 저장해도 한 번)',async({page})=>{
  const st=makeState();st.aiReply={status:200,json:okReply()};
  await fixture(page,412,st);
  await openOrg(page);
  await settleFacts(page,st);
  expect(st.aiCalls).toHaveLength(0);
  await page.locator('#wdInboxText').fill('새 합성 기록 하나');
  await page.locator('#wdInboxSave').click();
  await expect(page.locator('#wdInboxState')).toHaveText('저장했습니다.');
  await page.locator('#wdInboxText').fill('새 합성 기록 둘');
  await page.locator('#wdInboxSave').click();
  await expect(page.locator('#wdUpdates')).toContainText('새 합성 기록 둘');
  expect(st.aiCalls).toHaveLength(0);
  await expect.poll(()=>st.aiCalls.length,{timeout:10000}).toBe(1);
  await expect(nowBox(page).locator('[data-now-state]')).toContainText('조정 회의를 마치고 결과를 기다림');
  await page.waitForTimeout(1200);
  expect(st.aiCalls).toHaveLength(1);
});

test('412: 다른 조직으로 옮기면 앞 조직의 지금 문단은 남지 않는다',async({page})=>{
  const st=makeState();
  await fixture(page,412,st);
  await openOrg(page);
  await expect(nowBox(page).locator('[data-now-state]')).toBeVisible();
  st.updates=[];st.links=[];st.saved=null;
  await openOrg(page,'합성 나 지부');
  await expect(nowBox(page).locator('[data-now-state]')).toHaveCount(0);
});
