import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openHome } from './helpers/home-entry.mjs';
import { basketKindButton, openKindMenu } from './helpers/basket-kind.mjs';
import { edWin } from './helpers/note-editor.mjs';
import { noticeText } from './helpers/small-notice.mjs';
import { makePdf, longReportPages } from '../fixtures/doc-to-note/long-pdf.mjs';
import { makeDesignPdf } from '../fixtures/doc-to-note/design-pdf.mjs';
import { makeManyPicturesHwpx } from '../fixtures/doc-to-note/many-pictures-hwpx.mjs';
// NOTE-파일로노트 2단계(요청 #4019, 설계 docs/design/doc-to-note.md, 사용자 결정 2026-12-10: 가 D+C · 나 A · 다 A · AI 읽기 켬).
// 새 노트 창 주소 줄 [파일] → PDF·HWPX를 고르면 맨 위 노트가 바로 생기고(창 닫힘), 뒤에서 읽어 장마다 하위 노트·그림은 그 노트 첨부·맨 위 노트에 원본·연결 줄.
// 실패하면 만들다 만 하위 노트는 휴지통으로(DELETE), 맨 위 노트는 남아 [다시 시도]. PC는 노트 목록에 끌어 놓아도 된다([노트로 만들기]/[첨부만]).
// 시험 문서는 지어낸 것(tests/fixtures/doc-to-note/). 서버는 흉내 낸 것이다. 폰 412 · PC 1280.
test.use({hasTouch:true});
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const FIX = new URL('../fixtures/doc-to-note/', import.meta.url);
const PDF = readFileSync(new URL('report.pdf', FIX)), HWPX = readFileSync(new URL('report.hwpx', FIX)), HWP = readFileSync(new URL('report.hwp', FIX));
const TITLE = '가상 도시 자전거 이용 실태 연구', CHAPTERS = ['요약', '제1장 서론', '제2장 현황 분석', '제3장 결론 및 제언'];
const at = '2026-10-03T01:00:00Z';
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

async function fixture(page, width, {failUpload = null, lostReply = null, delay = 0} = {}) {
  await page.setViewportSize({width, height:900});
  const notes = [{id:uuid(900), workspace_id:'w', kind:'note', title:'읽을 글 모음', raw_text:'예시 메모', occurred_at:at, created_at:at, updated_at:'2026-10-03T02:00:00Z', archived_at:null, ai_export_allowed:true, attachments:[], metadata:{}, doc:null, parent_note_id:null}];
  const writes = [], uploads = [], deletes = [], errors = [], other = [];
  let stamp = 10, made = 0;
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await openHome(page, {features:[]});
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams, method = req.method();
    const pick = row => (!q.get('kind') || 'eq.' + row.kind === q.get('kind')) && (!q.get('id') || 'eq.' + row.id === q.get('id')) && (!q.get('updated_at') || 'eq.' + row.updated_at === q.get('updated_at'));
    if (method === 'GET') { if (q.get('metadata')) return r.fulfill({json:[]}); return r.fulfill({json:notes.filter(pick).slice(Number(q.get('offset') || 0)).map(x => structuredClone(x))}); }
    if (method === 'POST') {
      const body = req.postDataJSON(); writes.push({method, body});
      const row = {occurred_at:at, created_at:`2026-10-06T01:00:${String(++made).padStart(2, '0')}Z`, updated_at:`2026-10-06T01:00:${String(stamp++).padStart(2, '0')}Z`, archived_at:null, ai_export_allowed:true, attachments:[], metadata:{}, doc:null, parent_note_id:null, ...body, id:uuid(made)}; // 화면이 정해 보낸 id 대신 차례 번호 id로 답한다(아래 시험들이 만든 차례로 노트를 가리킨다 — 화면은 답의 id를 쓴다)
      notes.unshift(row); return r.fulfill({status:201, json:[structuredClone(row)]});
    }
    if (method === 'PATCH') {
      const body = req.postDataJSON(); writes.push({method, query:Object.fromEntries(q), body});
      const hit = notes.filter(pick);
      for (const row of hit) { Object.assign(row, structuredClone(body)); row.updated_at = `2026-10-06T01:01:${String(stamp++).padStart(2, '0')}Z`; }
      return r.fulfill({json:hit.map(x => structuredClone(x))});
    }
    if (method === 'DELETE') {
      const id = (q.get('id') || '').replace(/^eq\./, ''); deletes.push(id);
      const i = notes.findIndex(n => n.id === id); const gone = i >= 0 ? notes.splice(i, 1) : [];
      return r.fulfill({json:gone});
    }
    return r.fulfill({status:500, json:{}});
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => new URL(r.request().url()).searchParams.has('note_id') ? r.fulfill({json:[]}) : r.fallback());
  // 만든 노트로는 AI·공유·발송 쪽 서버를 부르지 않는다(홈 배경 하루 부탁은 기본 가짜 서버로).
  const HOME_BACKGROUND_ASKS = ['home_day_picks', 'todo_radar', 'work_scope', 'journal_memorable'];
  await page.route(u => u.origin === SB && /^\/functions\/v1\/(ai-assist|note-ai-title|page-share|telegram)/.test(u.pathname), r => { if (new URL(r.request().url()).pathname === '/functions/v1/ai-assist') { let kind = null; try { kind = r.request().postDataJSON()?.kind; } catch {} if (HOME_BACKGROUND_ASKS.includes(kind)) return r.fallback(); } other.push(new URL(r.request().url()).pathname); return r.fulfill({json:{ok:false}}); });
  await page.route(SB + '/functions/v1/basket-files**', async r => {
    const raw = r.request().postDataBuffer()?.toString('latin1') || '';
    const noteId = raw.match(/name="note_id"\r\n\r\n([^\r]+)/)?.[1], name = Buffer.from(raw.match(/filename="([^"]*)"/)?.[1] || '', 'latin1').toString('utf8');
    const n = uploads.push({noteId, name, bytes:raw.length});
    if (delay) await new Promise(ok => setTimeout(ok, delay)); // 느린 망 흉내(폰)
    if (failUpload && failUpload(n, name)) return r.fulfill({status:503, json:{error:'첨부 저장 실패', code:'drive_failed'}});
    const x = notes.find(row => row.id === noteId);
    if (!x) return r.fulfill({status:404, json:{error:'첨부를 저장하지 못했어요.', code:'note_not_found'}});
    x.attachments = [...x.attachments, {drive_file_id:'up' + n, file_name:name, mime_type:/\.pdf$/.test(name) ? 'application/pdf' : 'image/jpeg', size_bytes:/\.pdf$/.test(name) ? PDF.length : 100}];
    x.updated_at = `2026-10-06T01:02:${String(stamp++).padStart(2, '0')}Z`;
    // 서버는 저장했는데 답이 오다 끊김(폰 망 바뀜 흉내): 화면은 결과를 모른다.
    if (lostReply && lostReply(n, name)) return r.fulfill({status:502, body:'bad gateway'});
    return r.fulfill({json:{ok:true, note_id:x.id, attachments:x.attachments}});
  });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await openKindMenu(page, 'note'); const kind = basketKindButton(page, 'note'); await expect(kind).toBeVisible(); await kind.click();
  await expect(page.locator(`[data-note-row="${uuid(900)}"]`)).toBeVisible();
  return {notes, writes, uploads, deletes, errors, other};
}
const shot = async (page, name) => { if (!process.env.CAPTURE_DIR) return; await page.screenshot({path:`${process.env.CAPTURE_DIR}/${name}.png`}); };
async function chooseFile(page, name, buffer, mimeType) {
  await page.locator('[data-note-list] [data-note-new]').click();
  const win = edWin(page); await expect(win).toBeVisible();
  const button = win.locator('[data-edw-import-file]');
  await expect(button).toHaveText('파일');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button.click()]);
  await chooser.setFiles({name, mimeType, buffer});
}
const childrenOf = (f, id) => f.notes.filter(n => n.parent_note_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at));
// 새 작은 알림(앞 알림이 아직 떠 있어도 그 글이 바뀔 때까지 기다린다).
const noticeIs = (page, text) => expect(page.locator('#kptuNotice:not([hidden]) .kptu-notice-text')).toHaveText(text, {timeout:20000});

for (const width of [412, 1280]) {
  test(`[파일]로 PDF를 넣으면 맨 위 노트가 바로 생기고, 끝나면 장마다 하위 노트·그림·원본 첨부 ${width}`, async ({page}) => {
    const f = await fixture(page, width);
    const t0 = Date.now();
    await chooseFile(page, '가상 보고서.pdf', PDF, 'application/pdf');
    // 창은 닫히고 맨 위 노트 줄이 바로 생긴다(제목 = 파일 이름). 만드는 동안 날짜 자리에 작은 막대.
    await expect(edWin(page)).toHaveCount(0);
    const top = uuid(1), row = page.locator(`[data-note-row="${top}"]`);
    await expect(row).toBeVisible();
    const made = f.writes[0].body;
    expect(made).toMatchObject({kind:'note', title:'가상 보고서'});
    expect(made.ai_export_allowed).toBeUndefined(); // 사용자 결정: 만든 노트는 AI 읽기 켬(일반 노트와 같음)
    expect(made.metadata.source).toMatchObject({kind:'file', name:'가상 보고서.pdf', state:'reading'});
    expect(Object.keys(made.metadata.source).sort()).toEqual(['job', 'kind', 'name', 'state']);
    await shot(page, `doc-note-making-${width}`);
    expect(await noticeText(page)).toBe('노트 5개를 만들었어요.');
    console.log(`5쪽 PDF → 노트 ${width}: ${Date.now() - t0}ms`);
    // 맨 위 노트: 제목은 문서 제목, 장 하위 노트 4개(원문 차례), 하위 노트는 같은 일 번호로 묶인다.
    const topRow = f.notes.find(n => n.id === top);
    expect(topRow.title).toBe(TITLE);
    expect(topRow.metadata.source).toMatchObject({kind:'file', state:'ok', pages:5, notes:5});
    const kids = childrenOf(f, top);
    expect(kids.map(n => n.title)).toEqual(CHAPTERS);
    for (const k of kids) { expect(k.metadata.source).toEqual({kind:'file-part', job:topRow.metadata.source.job}); expect(k.ai_export_allowed).toBe(true); }
    // 원본 파일은 맨 위 노트 첨부 + 본문 파일 칸, 그림 두 장은 제2장 노트 첨부.
    expect(f.uploads.filter(u => u.noteId === top).map(u => u.name)).toEqual(['가상 보고서.pdf']);
    const ch2 = kids.find(k => k.title === '제2장 현황 분석');
    expect(f.uploads.filter(u => u.noteId === ch2.id)).toHaveLength(2);
    const imgs = ch2.doc.doc.content.filter(n => n.type === 'image');
    expect(imgs.map(n => n.attrs.alt)).toEqual(['그림 1. 시간대별 대여 건수(지어낸 숫자)', '그림 2. 대여소 모습(지어낸 그림)']);
    for (const im of imgs) { expect(im.attrs.src).toMatch(/^drive:up\d+$/); expect(im.attrs.wait).toBeUndefined(); }
    expect(ch2.doc.doc.content.some(n => n.type === 'table')).toBe(true);
    const topDoc = topRow.doc.doc.content;
    expect(topDoc.find(n => n.type === 'file').attrs).toMatchObject({src:'drive:up1', name:'가상 보고서.pdf'});
    // 하위 노트 목록은 화면의 '하위 노트' 칸 하나(본문에 같은 목록을 다시 넣지 않음).
    expect(topDoc.some(n => n.content?.[0]?.marks?.[0]?.type === 'link')).toBe(false);
    expect(f.deletes).toEqual([]);
    // 목록: 맨 위 노트 줄은 문서 제목, 막대는 사라진다. 열면 하위 노트 줄이 보이고 제2장 노트에 그림 설명이 사진 아래 보인다.
    await expect(row).toContainText(TITLE);
    await expect(page.locator('[data-dn-prog]')).toHaveCount(0);
    await row.click();
    const detail = page.locator('[data-note-detail]');
    await expect(detail.locator('[data-basket-read-text]')).toContainText('가상 보고서.pdf · 5쪽');
    await expect(detail.locator('[data-note-source]')).toBeHidden();
    await expect(detail.locator('[data-note-read] .ed-subnote', {hasText: '제2장 현황 분석'})).toBeVisible(); // NTB2: 장 노트는 본문 끝 블록
    await shot(page, `doc-note-top-${width}`);
    expect(f.other).toEqual([]);
    expect(f.errors).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

// DOCIMP3(사용자 2026-12-10: 사진 많은 PDF에서 '올리지 못한 사진'이 줄줄이 나옴): 지어낸 디자인 PDF — 큰 사진 쪽·스캔 쪽·깨진 글꼴 쪽은 쪽 그림,
// 보통 쪽 사진(RGB·CMYK·투명 가리개)은 그림마다. 모든 그림 자리가 실제 사진으로 채워지고('올리지 못한 사진' 0), 자간 넓은 제목은 붙어서 나온다.
for (const width of [412, 1280]) {
  test(`사진 많은 디자인 PDF: 그림 자리 모두 실제 사진(쪽 그림 3장 + 그림 3장), 자간 넓은 제목은 붙은 글 ${width}`, async ({page}) => {
    const f = await fixture(page, width);
    await chooseFile(page, '가상 소책자.pdf', makeDesignPdf(), 'application/pdf');
    await expect(edWin(page)).toHaveCount(0);
    await noticeIs(page, /^노트 \d+개를 만들었어요\.$/);
    const top = uuid(1), parts = f.notes.filter(n => n.metadata?.source?.kind === 'file-part' || n.id === top);
    const images = parts.flatMap(n => (n.doc?.doc?.content || []).filter(b => b.type === 'image'));
    expect(images).toHaveLength(6);
    for (const im of images) { expect(im.attrs.src).toMatch(/^drive:up\d+$/); expect(im.attrs.wait).toBeUndefined(); }
    expect(images.map(im => im.attrs.alt).filter(a => /쪽 전체$/.test(a))).toEqual(['2쪽 전체', '4쪽 전체', '5쪽 전체']);
    expect(f.uploads.filter(u => /^그림-\d+\.jpg$/.test(u.name))).toHaveLength(6);
    const text = parts.map(n => n.raw_text).join('\n');
    expect(text).toContain('BIGGER STRONGER');
    expect(text).not.toMatch(/B I G|[\ue000-\uf8ff]/u);
    // 열어 보면 '올리지 못한 사진' 자리가 없다.
    await page.locator(`[data-note-row="${top}"]`).click();
    const detail = page.locator('[data-note-detail]');
    await expect(detail.locator('[data-basket-read-text]')).toContainText('가상 소책자.pdf · 5쪽');
    await expect(page.getByText('올리지 못한 사진')).toHaveCount(0);
    expect(f.deletes).toEqual([]);
    expect(f.errors).toEqual([]);
  });
}

test('50쪽 PDF: 진행 막대가 쪽 수를 보이고, 끝나면 장 하위 노트 5개 (412, 걸린 시간 기록)', async ({page}) => {
  const f = await fixture(page, 412);
  // 진행 값은 줄의 막대가 듣는 같은 알림(kptu:doc-note progress)으로 모은다(끝나는 시점과 겹쳐 흔들리지 않게 화면 대신 알림을 본다).
  await page.evaluate(() => { window.__dn = []; addEventListener('kptu:doc-note', e => { if (e.detail?.phase === 'progress') window.__dn.push(e.detail.progress); }); });
  const t0 = Date.now();
  await chooseFile(page, '가상 연간 보고.pdf', makePdf(longReportPages(50)), 'application/pdf');
  await noticeIs(page, '노트 6개를 만들었어요.');
  console.log(`50쪽 PDF → 노트(412): ${Date.now() - t0}ms`);
  const seen = await page.evaluate(() => window.__dn);
  expect(seen.filter(p => p.phase === 'reading' && p.pages === 50).map(p => p.step)).toEqual(Array.from({length:51}, (_, i) => i));
  expect(seen.at(-1)).toEqual({phase:'saving', done:5, total:6});
  expect(childrenOf(f, uuid(1)).map(n => n.title)).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 4', 'Chapter 5']);
  for (const k of childrenOf(f, uuid(1))) expect(k.raw_text.length).toBeLessThanOrEqual(100000);
  // 머리말·쪽 번호는 어느 노트에도 없다.
  expect(f.notes.some(n => /Fictional Annual Report|^- \d+ -$/m.test(n.raw_text))).toBe(false);
  expect(f.errors).toEqual([]);
});

test('HWPX도 같은 나무: 장 하위 노트 4개, 그림 두 장은 파일 안 원본 그대로 (1280)', async ({page}) => {
  const f = await fixture(page, 1280);
  await chooseFile(page, '가상 보고서.hwpx', HWPX, 'application/hwp+zip');
  expect(await noticeText(page)).toBe('노트 5개를 만들었어요.');
  const top = f.notes.find(n => n.id === uuid(1));
  expect(top.title).toBe(TITLE);
  expect(childrenOf(f, top.id).map(n => n.title)).toEqual(CHAPTERS);
  expect(f.uploads.map(u => u.name)).toEqual(['가상 보고서.hwpx', '그림-1.png', '그림-2.png']);
  expect(f.errors).toEqual([]);
});

// 3단계: 옛 한글(HWP 바이너리)은 앱에 든 rhwp(칸막이 iframe)로 HWPX로 바꿔 같은 길을 탄다(시험 HWP는 make-hwp.mjs가 같은 글로 만든 것).
for (const width of [412, 1280]) {
  test(`옛 한글(HWP)도 HWPX와 같은 나무: 장 하위 노트 4개·그림 두 장·원본 첨부 ${width}`, async ({page}) => {
    const f = await fixture(page, width);
    const t0 = Date.now();
    await chooseFile(page, '가상 보고서.hwp', HWP, 'application/x-hwp');
    await noticeIs(page, '노트 5개를 만들었어요.');
    console.log(`HWP → 노트 ${width}: ${Date.now() - t0}ms`);
    const top = f.notes.find(n => n.id === uuid(1));
    expect(top.title).toBe(TITLE);
    const kids = childrenOf(f, top.id);
    expect(kids.map(n => n.title)).toEqual(CHAPTERS);
    const ch2 = kids.find(k => k.title === '제2장 현황 분석');
    expect(ch2.doc.doc.content.filter(n => n.type === 'image').map(n => n.attrs.alt)).toEqual(['그림 1. 시간대별 대여 건수(지어낸 숫자)', '그림 2. 대여소 모습(지어낸 그림)']);
    expect(ch2.doc.doc.content.some(n => n.type === 'table')).toBe(true);
    expect(f.uploads.map(u => u.name)).toEqual(['가상 보고서.hwp', '그림-1.png', '그림-2.png']);
    // 바꾸던 칸막이 편집기는 끝나면 남지 않는다.
    await expect(page.locator('iframe[sandbox]')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
}

test('그림을 못 올리면 만들다 만 하위 노트는 휴지통으로, 맨 위 노트는 원본과 함께 남아 [다시 시도] (1280)', async ({page}) => {
  // 첫 올리기(원본)는 되고, 그림 올리기는 실패.
  const f = await fixture(page, 1280, {failUpload:(n, name) => /^그림/.test(name)});
  await chooseFile(page, '가상 보고서.pdf', PDF, 'application/pdf');
  expect(await noticeText(page)).toBe('사진이나 원본 파일을 올리지 못했어요.');
  const top = uuid(1);
  // 만든 하위 노트(요약·제1장·제2장)는 모두 휴지통으로(DELETE), 남은 하위 노트 없음.
  expect(f.deletes.sort()).toEqual([uuid(2), uuid(3), uuid(4)].sort());
  expect(childrenOf(f, top)).toEqual([]);
  const topRow = f.notes.find(n => n.id === top);
  expect(topRow.metadata.source).toMatchObject({kind:'file', state:'failed', reason:'upload'});
  expect(topRow.attachments.map(a => a.file_name)).toEqual(['가상 보고서.pdf']);
  // 맨 위 노트를 열면 안내 한 줄 + [다시 시도]. 누르면 파일을 다시 고르고, 같은 노트로 처음부터(원본은 다시 올리지 않음).
  await page.locator(`[data-note-row="${top}"]`).click();
  const warn = page.locator('[data-note-source] [data-dn-fail="upload"]');
  await expect(warn).toContainText('사진이나 원본 파일을 올리지 못했어요.');
  await shot(page, 'doc-note-failed-1280');
  const before = f.uploads.length;
  f.uploads.length = 0;
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), warn.locator('[data-dn-retry]').click()]);
  await page.unroute(SB + '/functions/v1/basket-files**');
  await page.route(SB + '/functions/v1/basket-files**', r => {
    const raw = r.request().postDataBuffer()?.toString('latin1') || '';
    const noteId = raw.match(/name="note_id"\r\n\r\n([^\r]+)/)?.[1], name = Buffer.from(raw.match(/filename="([^"]*)"/)?.[1] || '', 'latin1').toString('utf8');
    const n = f.uploads.push({noteId, name}) + before;
    const x = f.notes.find(row => row.id === noteId);
    x.attachments = [...x.attachments, {drive_file_id:'up' + n, file_name:name, mime_type:'image/jpeg', size_bytes:/\.pdf$/.test(name) ? PDF.length : 100}];
    return r.fulfill({json:{ok:true, note_id:x.id, attachments:x.attachments}});
  });
  await chooser.setFiles({name:'가상 보고서.pdf', mimeType:'application/pdf', buffer:PDF});
  await noticeIs(page, '노트 5개를 만들었어요.');
  expect(f.uploads.some(u => u.noteId === top)).toBe(false);
  expect(childrenOf(f, top).map(n => n.title)).toEqual(CHAPTERS);
  expect(f.errors).toEqual([]);
});

test('PC 노트 목록에 PDF를 끌어 놓으면 [노트로 만들기]/[첨부만]을 묻고, 노트로 만들기는 같은 흐름 (1280)', async ({page}) => {
  const f = await fixture(page, 1280);
  const dt = await page.evaluateHandle(b64 => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], '가상 보고서.pdf', {type:'application/pdf'})); return d; }, PDF.toString('base64'));
  const box = await page.locator(`.nx-pane [data-note-row="${uuid(900)}"]`).boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const el = await page.evaluateHandle(([x, y]) => document.elementFromPoint(x, y), [x, y]);
  for (const type of ['dragenter', 'dragover', 'drop']) await el.asElement().dispatchEvent(type, {dataTransfer:dt, clientX:x, clientY:y});
  const ask = page.locator('.kptu-ask');
  await expect(ask.locator('.kptu-ask-text')).toHaveText('이 파일을 노트로 만들까요?');
  await expect(ask.locator('[data-ask-action="attach"]')).toHaveText('첨부만');
  await shot(page, 'doc-note-drop-ask-1280');
  await ask.locator('[data-ask-action="make"]').click();
  expect(await noticeText(page)).toBe('노트 5개를 만들었어요.');
  expect(childrenOf(f, uuid(1)).map(n => n.title)).toEqual(CHAPTERS);
  expect(f.errors).toEqual([]);
});

// DOCIMP4(사용자 2026-12-10 폰: '저장하는 중 3/9'에서 멈추고 '사진 1개 올리는 중 · 마무리 중…'이 끝없이 — 같은 사진을 올리고 또 올림).
// 그림 많은 한글 문서(같은 그림을 여러 자리에 다시 씀) + 느린 망: 그림마다 올리기 요청은 한 번, 답이 끊긴 올리기는 노트를 다시 읽어 이미 붙은 것을 쓴다
// (다시 올리지 않음). 진행 줄은 그림 차례를 보인다. 계속 실패하면 정해진 횟수만 보내고 실패로 끝난다(무한 대기·되풀이 없음).
const MANY = makeManyPicturesHwpx();
for (const width of [412, 1280]) {
  test(`그림 많은 한글 문서: 그림마다 올리기 요청 1번, 답이 끊긴 올리기는 다시 보내지 않고 끝까지 ${width}`, async ({page}) => {
    const ch2Pic = name => /^그림-2\./.test(name);
    let lostOnce = false;
    const f = await fixture(page, width, {delay:150, lostReply:(n, name) => { if (lostOnce || !ch2Pic(name)) return false; lostOnce = true; return true; }});
    await page.evaluate(() => { window.__dn = []; addEventListener('kptu:doc-note', e => { if (e.detail?.phase === 'progress') window.__dn.push(e.detail.progress); }); });
    await chooseFile(page, '가상 그림 많은 보고서.hwpx', MANY.bytes, 'application/hwp+zip');
    // 그 노트 그림을 올리는 동안 목록 줄에 그림 차례가 보이고, 줄이 화면 밖으로 넘치지 않는다.
    await expect(page.locator(`[data-dn-prog="${uuid(1)}"]`)).toContainText(/저장하는 중 \d+\/\d+ · 사진 \d\/5/, {timeout:20000});
    await shot(page, `doc-note-photos-${width}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await noticeIs(page, '노트 5개를 만들었어요.');
    const top = uuid(1), kids = childrenOf(f, top), ch2 = kids.find(k => k.title === '제2장 현황 분석');
    // 제2장: 그림 자리 10곳, 서로 다른 그림 5장 → 올리기 요청 5번(같은 그림·답이 끊긴 그림을 다시 보내지 않음).
    const sent = f.uploads.filter(u => u.noteId === ch2.id).map(u => u.name);
    expect(sent).toEqual(['그림-1.png', '그림-2.png', '그림-3.png', '그림-4.png', '그림-5.png']);
    expect(new Set(f.uploads.map(u => u.noteId + '|' + u.name)).size).toBe(f.uploads.length);
    const imgs = ch2.doc.doc.content.filter(n => n.type === 'image');
    expect(imgs).toHaveLength(MANY.places);
    for (const im of imgs) { expect(im.attrs.src).toMatch(/^drive:up\d+$/); expect(im.attrs.wait).toBeUndefined(); }
    // 같은 그림 자리는 같은 첨부를 가리킨다(이미 올린 것은 drive id로 다시 씀).
    expect(new Set(imgs.map(im => im.attrs.src)).size).toBe(MANY.distinct);
    expect(ch2.attachments).toHaveLength(MANY.distinct);
    // 진행 줄: 그 노트 그림을 올리는 동안 그림 차례가 오른다('저장하는 중 n/m · 사진 k/5').
    const seen = await page.evaluate(() => window.__dn);
    expect(seen.filter(p => p.photos === MANY.distinct).map(p => p.photo)).toEqual([0, 1, 2, 3, 4, 5]);
    await expect(page.locator('[data-dn-prog]')).toHaveCount(0);
    expect(f.deletes).toEqual([]);
    expect(f.errors).toEqual([]);
  });

  test(`그림 올리기가 계속 실패하면 정해진 횟수만 보내고 실패로 끝남 — [다시 시도] 보임 ${width}`, async ({page}) => {
    const f = await fixture(page, width, {delay:100, failUpload:(n, name) => /^그림/.test(name)});
    await chooseFile(page, '가상 그림 많은 보고서.hwpx', MANY.bytes, 'application/hwp+zip');
    await noticeIs(page, '사진이나 원본 파일을 올리지 못했어요.');
    const top = uuid(1);
    // 첫 그림 하나를 3번(처음 1 + 다시 2) 보내고 멈춘다. 다음 그림·다음 노트로 넘어가 끝없이 보내지 않는다.
    const pics = f.uploads.filter(u => /^그림/.test(u.name));
    expect(pics.map(u => u.name)).toEqual(['그림-1.png', '그림-1.png', '그림-1.png']);
    expect(new Set(pics.map(u => u.noteId)).size).toBe(1);
    await page.waitForTimeout(1500);
    expect(f.uploads.filter(u => /^그림/.test(u.name))).toHaveLength(3);
    // 만들다 만 하위 노트는 휴지통으로, 맨 위 노트는 실패 표시 + [다시 시도].
    expect(childrenOf(f, top)).toEqual([]);
    expect(f.notes.find(n => n.id === top).metadata.source).toMatchObject({state:'failed', reason:'upload'});
    await expect(page.locator('[data-dn-prog]')).toHaveCount(0);
    await page.locator(`[data-note-row="${top}"]`).click();
    const warn = page.locator('[data-note-source] [data-dn-fail="upload"]');
    await expect(warn).toContainText('사진이나 원본 파일을 올리지 못했어요.');
    await expect(warn.locator('[data-dn-retry]')).toBeVisible();
    // 하단 한 줄에 이 일 밖에서 같은 사진을 또 올리는 [다시]가 남지 않는다(다시 하기는 [다시 시도] 하나).
    const retries = await page.evaluate(async () => (await import('/app/upload-progress.js')).uploadJobs().filter(j => j.retry).length);
    expect(retries).toBe(0);
    expect(f.errors).toEqual([]);
  });
}
