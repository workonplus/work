// LINK-서로연결 2단계(요청 #4325, 설계 highlight-note-link.md 5-2·16절): 연결 줄 [비슷한 것 찾기] — 누를 때만 묻고, 열기·연결·아니요·되돌리기·뒤로가기.
// 서버는 모두 가상(helpers/record-links-fixture.mjs). 이름은 지어낸 것.
import {test,expect} from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import {linkFixture,openNotes,openNote,onNote,linksOf,reading,U,N1,N2,R1,UP,D1} from './helpers/record-links-fixture.mjs';

const B=U(8,602);
const LONG='가상 도서관 야간 개방을 두고 여러 사람이 남긴 아주 긴 의견을 모은 제목이라 한 줄에 다 들어가지 않는 글';
const found=[['meeting',R1,'가상 교섭 회의',['도서관','야간']],['note',N2,'가상 둘째 노트',['개방']],['org_record',UP,'가상지부 · 가상 간담회 기록',['야간','의견']],['document',D1,'가상 초안 파일',['의견']],['reading',B,LONG,['도서관','library']]];
const seed=(over={})=>({readings:[reading(B,LONG)],similar:()=>found,...over});
const find=page=>linksOf(page).locator('[data-link-similar-open]');
const box=page=>linksOf(page).locator('[data-link-similar]');
const rows=page=>box(page).locator('[data-sim-key]');
const keys=page=>rows(page).evaluateAll(list=>list.map(x=>x.dataset.simKey.split(':')[0]));
const sideways=page=>page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
// 아래 '관련'에 펼쳐져 보이는 기록은 이 칸에 다시 나오지 않는다(맨 아래 시험). 다른 시험은 '관련'을 접어 두고 칸 자체의 동작을 본다.
const start=async(page,width,options,{fold=true}={})=>{const got=await linkFixture(page,width,options);await openNotes(page);await openNote(page,N1);await expect(find(page)).toBeVisible();
  if(fold){const sum=page.locator('[data-note-related] summary');await sum.click();await expect(page.locator('[data-note-related] details')).not.toHaveAttribute('open','');}
  return got;};

for(const width of [1280,412,360,344]){
  test(`비슷한 것 찾기: 누를 때만 묻고 세 줄, 머리는 한 줄, 넘침 없음 (${width})`,async({page})=>{
    let release;const gate=new Promise(r=>release=r);
    const {errors,db}=await start(page,width,seed({ties:[{a:['note',N1],b:['note',U(7,77)],title:'지워진 노트'}],similar:async()=>{await gate;return found;}}));
    await expect(linksOf(page).locator('[data-link-count]')).toHaveText('1');
    expect(db.similarAsks).toBe(0);
    // 머리 줄의 단추는 모두 한 줄에 있고 서로 겹치지 않는다.
    const head=await linksOf(page).locator('.link-head > button:visible').evaluateAll(list=>list.map(b=>{const r=b.getBoundingClientRect();return [r.left,r.right,r.top,b.scrollWidth-b.clientWidth];}));
    expect(new Set(head.map(r=>Math.round(r[2]))).size).toBe(1);
    head.forEach((r,i)=>{expect(r[3]).toBeLessThanOrEqual(1);if(i)expect(r[0]).toBeGreaterThanOrEqual(head[i-1][1]-0.5);expect(r[1]).toBeLessThanOrEqual(width);});
    await find(page).click();
    await expect(find(page)).toHaveAttribute('aria-expanded','true');
    await expect(box(page).locator('[data-wait]')).toBeVisible();
    const waiting=(await box(page).boundingBox()).height;
    release();
    await expect(rows(page)).toHaveCount(3);
    expect(Math.abs((await box(page).boundingBox()).height-waiting)).toBeLessThanOrEqual(2); // 기다릴 때 잡은 자리 그대로
    expect(await keys(page)).toEqual(['meeting','note','org_record']);
    await expect(rows(page).first()).toContainText('도서관·야간이 겹쳐요');
    await expect(rows(page).nth(1)).toContainText('개방이 겹쳐요');
    expect(db.similarAsks).toBe(1);expect(await sideways(page)).toBe(false);
    for(const r of await rows(page).all()){const b=await r.boundingBox();expect(b.x+b.width).toBeLessThanOrEqual(width);}
    // 다시 누르면 접힌다. 접었다 펴면 새로 묻는다.
    await find(page).click();await expect(box(page)).toBeHidden();await expect(find(page)).toHaveAttribute('aria-expanded','false');
    await find(page).click();await expect(rows(page)).toHaveCount(3);expect(db.similarAsks).toBe(2);
    expect(db.calls.filter(c=>['add','link','dismiss','hide'].includes(c[0]))).toEqual([]); // 누르기 전에는 아무것도 저장하지 않는다
    expect(errors).toEqual([]);
  });
}

for(const width of [1280,412]){
  test(`비슷한 것 [연결]: 연결 줄로 옮겨 가고 다음 것이 올라온다, 끊으면 다시 보인다 (${width})`,async({page})=>{
    const {errors,db}=await start(page,width,seed());
    await find(page).click();await expect(rows(page)).toHaveCount(3);
    await rows(page).nth(1).locator('[data-sim-yes]').click(); // 노트 ↔ 노트 = 새 연결 표
    await expect(linksOf(page).locator('[data-link-count]')).toHaveText('1');
    await expect(linksOf(page).locator('[data-link-list]')).toContainText('가상 둘째 노트');
    expect(await keys(page)).toEqual(['meeting','org_record','document']);
    await rows(page).first().locator('[data-sim-yes]').click(); // 노트 ↔ 사업 보고 = 기존 연결 표
    await expect(linksOf(page).locator('[data-link-count]')).toHaveText('2');
    expect(await keys(page)).toEqual(['org_record','document','reading']);
    expect(db.calls.filter(c=>c[0]==='add')).toEqual([['add',{type:'note',ref:N1},{type:'note',ref:N2}]]);
    expect(db.calls.filter(c=>c[0]==='link')).toHaveLength(1);
    await linksOf(page).locator(`[data-link-list] [data-link-key="note:${N2}"] [data-link-x]`).click();
    await expect(linksOf(page).locator('[data-link-count]')).toHaveText('1');
    await expect.poll(()=>keys(page)).toEqual(['note','org_record','document']);
    expect(errors).toEqual([]);
  });

  test(`비슷한 것 [아니요]: 빠지고 서버에 적힌다, 되돌리기, 다시 열어도 빠진 채 (${width})`,async({page})=>{
    const {errors,db}=await start(page,width,seed());
    await find(page).click();await expect(rows(page)).toHaveCount(3);
    await rows(page).first().locator('[data-sim-no]').click(); // 사업 보고 = 추천에서 뺀 표
    await expect.poll(()=>keys(page)).toEqual(['note','org_record','document']);
    await expect.poll(()=>db.hidden.map(h=>[h.note_id,h.target_kind,h.target_id])).toEqual([[N1,'meeting',R1]]);
    await page.getByRole('button',{name:'되돌리기'}).click();
    await expect.poll(()=>keys(page)).toEqual(['meeting','note','org_record']);expect(db.hidden).toEqual([]);
    await rows(page).nth(1).locator('[data-sim-no]').click(); // 노트 = 연결 표의 거절 줄
    await expect.poll(()=>(db.dismissed||[]).length).toBe(1);
    expect(await keys(page)).toEqual(['meeting','org_record','document']);
    await expect(linksOf(page).locator('[data-link-count]')).toHaveText('');
    await find(page).click();await find(page).click();
    await expect.poll(()=>keys(page)).toEqual(['meeting','org_record','document']);
    expect(errors).toEqual([]);
  });

  test(`비슷한 것 제목을 누르면 그 기록, 뒤로 한 번이면 칸이 펼쳐진 읽던 노트 (${width})`,async({page})=>{
    const {errors,db}=await start(page,width,seed());
    await find(page).click();await expect(rows(page)).toHaveCount(3);
    await rows(page).nth(1).locator('[data-sim-go]').click();
    await onNote(page,'가상 둘째 노트');
    await page.goBack();await onNote(page,'가상 첫 노트');
    await expect(rows(page)).toHaveCount(3);expect(db.similarAsks).toBe(1); // 다시 묻지 않는다
    // 다른 노트로 새로 들어가면 접힌 채.
    expect(errors).toEqual([]);
  });

  test(`비슷한 것이 없으면 한 줄, 서버가 못 답하면 [다시], 운영자가 아니면 단추 없음 (${width})`,async({page})=>{
    let mode='fail';
    const {errors,db}=await start(page,width,seed({similar:()=>mode==='fail'?null:[]}));
    await find(page).click();await expect(box(page)).toContainText('찾지 못했어요');
    mode='none';await box(page).locator('[data-sim-retry]').click();
    await expect(box(page)).toContainText('비슷한 기록이 없어요');expect(db.similarAsks).toBe(2);
    await expect(linksOf(page).locator('[data-link-fail]')).toBeHidden(); // 다른 연결 줄은 그대로
    expect(errors).toEqual([]);
  });

  test(`운영자가 아닌 계정: 비슷한 것 찾기 단추가 없다 (${width})`,async({page})=>{
    asUser(page);
    const {errors,db}=await linkFixture(page,width,{...seed(),features:[]});
    await openNotes(page);await openNote(page,N1);
    await expect(linksOf(page).locator('[data-link-add]')).toBeVisible();
    await expect(find(page)).toBeHidden();expect(db.similarAsks).toBe(0);expect(errors).toEqual([]);
  });
}

// 같은 기록은 한 화면에 한 번: 아래 '관련'에 펼쳐져 보이는 노트는 [비슷한 것 찾기] 칸에 다시 나오지 않고 다음 것이 올라온다. '관련'을 접으면 여기에 보인다.
for(const width of [1280,412]){
  test(`비슷한 것 찾기: 아래 '관련'에 보이는 기록은 다시 보이지 않는다 (${width})`,async({page})=>{
    const {errors}=await start(page,width,seed(),{fold:false});
    const related=page.locator('[data-note-related]');
    await expect(related.locator('[data-note-rel="note"]')).toHaveCount(1);
    const twin=await related.locator('[data-note-rel="note"]').getAttribute('data-note-rel-id');expect(twin).toBe(N2);
    await find(page).click();await expect(rows(page)).toHaveCount(3);
    expect(await keys(page)).toEqual(['meeting','org_record','document']);
    await related.locator('summary').click();await expect(rows(page).nth(1)).toHaveAttribute('data-sim-key','note:'+N2);
    await related.locator('summary').click();await expect.poll(()=>keys(page)).toEqual(['meeting','org_record','document']); // 접고 펴는 알림(toggle)은 한 박자 뒤에 온다
    expect(errors).toEqual([]);
  });
}
