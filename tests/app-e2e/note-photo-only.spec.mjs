import { test, expect } from '@playwright/test';
import { openNoteFiles } from './helpers/note-files.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { basketKindButton, openKindMenu } from './helpers/basket-kind.mjs';
// NOTE-사진만보기(사용자 2026-11-29 결정, docs/design/approved/note-photo-only.md): 본문 글 없이 그림 첨부만 있는 노트를 열면
// 본문 자리(정보 줄 위, NTM1)에 사진이 화면 폭에 맞춰 바로 보이고(여러 장이면 세로로), 누르면 공용 크게 보기. 사진 아래는 작은 '이름 · 크기 ⋯' 한 줄
// (⋯ 안 [Drive에서 열기]·[내려받기]), 큰 [Drive에서 열기] 단추·첨부 줄 없음, '관련 N'은 처음 접힘.
// 글 있는 노트·PDF 섞인 노트는 지금 모양 그대로. 사진을 받는 동안 칸 자리가 바뀌지 않는다. 자료는 모두 가짜(네트워크 없음).
test.use({hasTouch:true});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
const at='2026-11-28T12:11:00Z';
const png=(id,name,size=1258291)=>({drive_file_id:id,file_name:name,mime_type:'image/png',size_bytes:size});
const note=(id,title,raw,attachments,updated=at)=>({id,workspace_id:'w',kind:'note',title,raw_text:raw,occurred_at:at,created_at:at,updated_at:updated,archived_at:null,ai_export_allowed:true,attachments,metadata:{},doc:null});
const NOTES=()=>[
 note('n-photo','보드 사진 11월 28일 21:11','',[png('drv_p1','image.png')],'2026-11-28T12:11:00Z'),
 note('n-photos','보드 사진 11월 27일 09:00',' \n',[png('drv_q1','image.png',2048),png('drv_q2','칠판.png',4096)],'2026-11-27T00:00:00Z'),
 note('n-text','현장 보드 설명','글이 있는 노트',[png('drv_t1','설명 사진.png')],'2026-11-26T00:00:00Z'),
 note('n-mixed','현장 보드 묶음','',[png('drv_m1','현장.png'),{drive_file_id:'drv_m2',file_name:'회의록.pdf',mime_type:'application/pdf',size_bytes:9000}],'2026-11-25T00:00:00Z'),
];
async function fixture(page,width,{holdPhotos=false}={}){
 await page.setViewportSize({width,height:width>900?800:900});
 const errors=[],photoCalls=[];let release=()=>{};const gate=new Promise(r=>{release=r;});
 page.on('pageerror',e=>errors.push(e.message));
 await openHome(page);
 const rows=NOTES();
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
  const q=new URL(r.request().url()).searchParams;
  if(r.request().method()!=='GET')return r.fulfill({status:500,json:{}});
  if(q.get('metadata'))return r.fulfill({json:[]});
  const id=(q.get('id')||'').replace(/^eq\./,'');
  return r.fulfill({json:rows.filter(n=>(!q.get('kind')||'eq.'+n.kind===q.get('kind'))&&(!id||n.id===id)).map(x=>structuredClone(x))});
 });
 await page.route(SB+'/rest/v1/app_record_links?**',r=>r.fulfill({json:[]}));
 await page.route(SB+'/rest/v1/rpc/app_search_records',r=>r.fulfill({json:{words:[],groups:[]}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/basket-files',async r=>{
  if(r.request().method()!=='GET')return r.fallback();
  photoCalls.push(Object.fromEntries(new URL(r.request().url()).searchParams));
  if(holdPhotos)await gate;
  return r.fulfill({status:200,contentType:'image/png',body:PNG});
 });
 await page.evaluate(()=>window.KPTURouter.go('basket'));
 await openKindMenu(page,'note');const kind=basketKindButton(page,'note');await expect(kind).toBeVisible();await kind.click();
 await expect(page.locator('[data-note-row="n-photo"]')).toBeVisible();
 return {errors,photoCalls,release};
}
const detail=page=>page.locator('[data-note-detail]');
const openNote=async(page,id)=>{await page.locator(`[data-note-row="${id}"]`).click();await expect(detail(page)).toBeVisible();return detail(page);};

for(const width of [412,1280]){
 test(`사진만 있는 노트: 열면 사진이 폭에 맞춰 바로, 누르면 크게, 아래 작은 정보 줄·⋯ 안 Drive에서 열기, 관련 접힘 (${width})`,async({page})=>{
  const f=await fixture(page,width);
  const d=await openNote(page,'n-photo');
  const photos=d.locator('[data-note-photos]');
  await expect(photos).toBeVisible();
  const fig=photos.locator('.note-photo');
  await expect(fig).toHaveCount(1);
  const shot=fig.locator('.diary-photo');
  await expect(shot).toHaveAttribute('data-state','shown');
  await expect(shot.locator('img')).toBeVisible();
  // 본문 자리(정보 줄 바로 위, NTM1 요청 #3965 — 모든 노트에서 정보 줄은 본문 아래), 읽기 칸 폭에 맞춤.
  const meta=await d.locator('[data-note-meta]').boundingBox(),box=await d.locator('[data-note-photos]').boundingBox(),read=await d.locator('[data-note-read]').boundingBox();
  expect(box.y+box.height).toBeLessThanOrEqual(meta.y+1);
  expect(meta.y-(box.y+box.height)).toBeLessThan(40);
  expect(Math.abs(box.width-read.width)).toBeLessThan(40);
  // 사진은 주인 확인 길(basket-files photo, 그 노트 번호 + 파일 번호)로만.
  expect(f.photoCalls.every(c=>c.action==='photo'&&c.note_id==='n-photo'&&c.file_id==='drv_p1')).toBe(true);
  // 아래 작은 흐린 한 줄: 이름 · 크기 ⋯ — 큰 [Drive에서 열기]·'그림' 꼬리표 줄·첨부 줄은 없다. 본문 칸·'본문 없음' 안내도 없다.
  const cap=fig.locator('.note-photo-cap');
  await expect(cap).toHaveText(/image\.png · 1\.2 MB/);
  expect(await cap.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeLessThanOrEqual(13);
  await expect(d.locator('a.file-line-link')).toHaveCount(0);
  await expect(d.locator('[data-note-attachments] .note-file-line')).toHaveCount(0);
  await expect(d.locator('[data-note-attachments]')).toBeHidden();
  await expect(d.locator('[data-basket-read-text]')).toBeHidden();
  await expect(d).not.toContainText('본문이 없는 노트입니다.');
  // '관련 N'은 처음 접힘(관련 노트가 있는 노트).
  const rel=d.locator('[data-note-related] details.note-rel');
  await expect(rel).toHaveCount(1);
  expect(await rel.evaluate(el=>el.open)).toBe(false);
  // 메모 칸 그대로.
  await expect(d.locator('[data-note-comments]')).toHaveCount(1);
  // ⋯ 안 [Drive에서 열기]·[내려받기](지금 첨부 ⋯ 항목 그대로).
  await cap.locator('[data-note-file-more]').click();
  const menu=page.locator('#noteDocMenu');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('button',{name:'열기',exact:true})).toBeVisible();
  await expect(menu.getByRole('button',{name:'다운로드'})).toBeVisible();
  await expect(menu.getByRole('button',{name:'빼기'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  // PC: 사진 위 우클릭 = 그 사진의 ⋯ 메뉴(공용 우클릭).
  if(width>=761){
   await fig.locator('[data-note-photo-open]').click({button:'right'});
   await expect(menu.getByRole('button',{name:'열기',exact:true})).toBeVisible();
   await page.keyboard.press('Escape');
   await expect(menu).toBeHidden();
  }
  // 누르면 공용 크게 보기.
  await fig.locator('[data-note-photo-open]').click();
  const view=page.locator('[data-basket-photo-view]');
  await expect(view).toBeVisible();
  await expect(view.locator('.basket-photo-name')).toHaveText('image.png');
  await page.keyboard.press('Escape');
  await expect(view).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(f.errors).toEqual([]);
 });
}

test('사진 여러 장(본문 공백만): 세로로 차례대로, 크게 보기에서 넘기기 (412)',async({page})=>{
 const f=await fixture(page,412);
 const d=await openNote(page,'n-photos');
 const figs=d.locator('[data-note-photos] .note-photo');
 await expect(figs).toHaveCount(2);
 await expect(figs.nth(0).locator('.note-photo-cap')).toContainText('image.png');
 await expect(figs.nth(1).locator('.note-photo-cap')).toContainText('칠판.png');
 const a=await figs.nth(0).boundingBox(),b=await figs.nth(1).boundingBox();
 expect(b.y).toBeGreaterThanOrEqual(a.y+a.height-1);
 await figs.nth(1).locator('[data-note-photo-open]').click();
 const view=page.locator('[data-basket-photo-view]');
 await expect(view.locator('.basket-photo-count')).toHaveText('2/2');
 await page.keyboard.press('ArrowLeft');
 await expect(view.locator('.basket-photo-count')).toHaveText('1/2');
 await page.keyboard.press('Escape');
 expect(f.errors).toEqual([]);
});

test('사진을 받는 동안 칸 자리가 바뀌지 않는다 (412)',async({page})=>{
 const f=await fixture(page,412,{holdPhotos:true});
 const d=await openNote(page,'n-photo');
 const shot=d.locator('[data-note-photos] .diary-photo'),cap=d.locator('[data-note-photos] .note-photo-cap');
 await expect(shot).toHaveAttribute('data-state','loading');
 const before={shot:await shot.boundingBox(),cap:await cap.boundingBox()};
 expect(before.shot.height).toBeGreaterThan(100);
 f.release();
 await expect(shot).toHaveAttribute('data-state','shown');
 const after={shot:await shot.boundingBox(),cap:await cap.boundingBox()};
 expect(after).toEqual(before);
 expect(f.errors).toEqual([]);
});

for(const width of [412,1280])for(const id of ['n-text','n-mixed']){
 test(`${id==='n-text'?'글 있는 노트':'PDF 섞인 노트'}는 지금 모양 그대로(첨부 줄·[Drive에서 열기], 사진 칸 없음, 관련 펼침) (${width})`,async({page})=>{
  const f=await fixture(page,width);
  const d=await openNote(page,id);
  await expect(d.locator('[data-note-attachments] .note-file-line')).toHaveCount(id==='n-text'?1:2);
  await expect(d.locator('[data-note-photos]')).toBeHidden();
  await expect(d.locator('[data-note-photos] .note-photo')).toHaveCount(0);
  await openNoteFiles(page);
  await expect(d.locator('[data-note-attachments] a.file-line-link').first()).toBeVisible();
  if(id==='n-text')await expect(d.locator('[data-basket-read-text]')).toContainText('글이 있는 노트');
  const rel=d.locator('[data-note-related] details.note-rel');
  await expect(rel).toHaveCount(1);
  expect(await rel.evaluate(el=>el.open)).toBe(true);
  expect(f.errors).toEqual([]);
 });
}
