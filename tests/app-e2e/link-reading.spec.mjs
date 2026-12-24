// LINK-서로잇기 화면 보강(요청 #4977): 저장한 글·연결 기록(사진·파일 든 기록)도 연결 줄에, 지워진 밑줄의 글 사본 가림. 서버·이름은 모두 가상.
import {test,expect} from '@playwright/test';
import {linkFixture,openNotes,openNote,onNote,linksOf,sheet,pick,N1,N2,O,U,SB,FOLD} from './helpers/record-links-fixture.mjs';

const stamp='2026-10-06T01:00:00Z';
const RD=U('c',1),RN=U('c',2),HG=U(6,9),L1=U(8,1);
const reading=(id,title,over={})=>({id,workspace_id:'w',url:'https://example.com/gasang',title,site:'가상 신문',origin:'direct',note_id:null,news_article_id:null,outside_article_id:null,folder_id:null,business_area_id:null,body:'가상 저장 글 본문',body_state:'ok',saved_at:stamp,read_at:stamp,created_at:stamp,updated_at:stamp,deleted_at:null,...over});
const row=(box,key)=>box.locator(`[data-link-key="${key}"]`);
const rd=page=>page.locator('#readingView');
async function openReading(page,id){
  // 화면 묶음(저장한 글·노트)을 다 받은 뒤에 옮긴다: 받는 시간이 아래 '보임' 기다림에 섞이지 않게.
  await page.evaluate(()=>Promise.all([window.KPTUViewLoader.load('reading'),window.KPTUViewLoader.load('basket')]));
  await page.evaluate(x=>window.KPTUReading.open(x),id);
  await expect(rd(page).locator('[data-rd-prose]')).toContainText('가상 저장 글 본문');
}

for(const width of [412,1280]){
  test(`저장한 글: 읽기 화면의 연결 줄에서 노트와 잇고, 양쪽에서 오간다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{readings:[reading(RD,'가상 저장 글')]});
    await openReading(page,RD);
    const box=rd(page).locator('[data-rd-links]');
    await expect(box.locator('[data-link-add]')).toBeVisible();
    await pick(page,box.locator('[data-link-add]'),'note',[`note:${N1}`]);
    expect(f.db.calls.find(c=>c[0]==='add')).toEqual(['add',{type:'reading',ref:RD},{type:'note',ref:N1}]);
    await expect(row(box,`note:${N1}`)).toContainText('가상 첫 노트');
    await row(box,`note:${N1}`).locator('[data-link-go]').click();
    await onNote(page,'가상 첫 노트');
    // 노트 쪽 줄: 꼬리표 '저장', 누르면 저장한 글 화면의 그 글
    const back=row(linksOf(page),`reading:${RD}`);
    await expect(back).toContainText('가상 저장 글');await expect(back.locator('.link-kind')).toHaveText('저장');
    await back.locator('[data-link-go]').click();
    await expect(rd(page).locator('[data-rd-prose]')).toContainText('가상 저장 글 본문');
    await expect(row(rd(page).locator('[data-rd-links]'),`note:${N1}`)).toBeVisible();
    await page.goBack();await onNote(page,'가상 첫 노트'); // 뒤로 한 번 = 누르던 노트
    expect(f.errors).toEqual([]);
  });
}

test('고르기 창: [저장한 글] 칩에 저장한 글이 나오고 직접 쓴 글 줄은 나오지 않는다(노트 쪽에만)',async({page})=>{
  const f=await linkFixture(page,1280,{readings:[reading(RD,'가상 저장 글'),reading(RN,'가상 직접 쓴 글',{url:null,origin:'note',note_id:N2})]});
  await openNotes(page);await openNote(page,N1);
  await linksOf(page).locator('[data-link-add]').click();await expect(sheet(page)).toBeVisible();
  await sheet(page).locator('[data-link-chip="reading"]').click();
  await expect(sheet(page).locator(`[data-sheet-value="reading:${RD}"]`)).toBeVisible();
  await expect(sheet(page).locator(`[data-sheet-value="reading:${RN}"]`)).toHaveCount(0);
  await sheet(page).locator(`[data-sheet-value="reading:${RD}"]`).click();await sheet(page).locator('[data-sheet-save]').click();
  await expect(row(linksOf(page),`reading:${RD}`)).toBeVisible();
  expect(f.db.calls.find(c=>c[0]==='add')).toEqual(['add',{type:'note',ref:N1},{type:'reading',ref:RD}]);
});

test('직접 쓴 글: 저장한 글 화면의 연결 줄이 그 노트의 줄이다',async({page})=>{
  await linkFixture(page,1280,{ties:[{a:['note',N2],b:['note',N1]}],readings:[reading(RN,'가상 직접 쓴 글',{url:null,origin:'note',note_id:N2,body:null,note:{id:N2,title:'가상 둘째 노트',raw_text:'가상 저장 글 본문'}})]});
  await openReading(page,RN);
  await expect(row(rd(page).locator('[data-rd-links]'),`note:${N1}`)).toContainText('가상 첫 노트');
});

test('연결 기록(사진·파일을 넣어 저장한 기록): 줄은 놓인 곳 꼬리표 + 기록',async({page})=>{
  await linkFixture(page,1280,{ties:[{a:['note',N1],b:['record_link',L1]}],links:[{note_id:U(7,50),organization_id:O,summary:'가상 사진 든 기록'}]});
  await openNotes(page);await openNote(page,N1);
  const line=row(linksOf(page),`record_link:${L1}`);
  await expect(line).toContainText('가상 사진 든 기록');await expect(line.locator('.link-kind')).toHaveText('조직');await expect(line.locator('.link-sub')).toHaveText('기록');
});

test('지워진 밑줄의 글 사본: 달려 있던 노트를 모르고 노트 잠금을 쓰는 중이면 글 대신 잠긴 노트',async({page})=>{
  let on=false;
  await linkFixture(page,1280,{ties:[{a:['note',N1],b:['highlight',HG],quote:'가상 비밀 밑줄 글',home_type:'note',home_ref:U(7,99)}],locks:async p=>{
    await p.route(SB+'/rest/v1/rpc/app_lock_read**',r=>r.fulfill({json:{has_pin:on,features:[],relock:'5m',left:5,blocked_until:null}}));
    await p.route(SB+'/rest/v1/rpc/app_lock_note_folders**',r=>r.fulfill({json:{folders:on?[FOLD]:[],covered:on?[FOLD]:[],top_names:[]}}));}});
  await openNotes(page);await openNote(page,N1);
  await expect(row(linksOf(page),`highlight:${HG}`)).toContainText('지워진 밑줄 · 가상 비밀 밑줄 글'); // 노트 잠금을 안 쓰면 보인다
  on=true;await page.evaluate(()=>window.KPTUFeatureLock.refresh());
  await expect(row(linksOf(page),`highlight:${HG}`)).toContainText('잠긴 노트');
  await expect(linksOf(page)).not.toContainText('비밀');
});
