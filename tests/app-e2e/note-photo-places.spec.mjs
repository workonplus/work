// 글에 든 사진·넣은 기록이 '[사진]' 같은 글자로만 보이거나 빠지던 읽는 자리(요청 5504번 뒤): 기록 창 · 연결 칸의 원문 · 노트에 전체 글로 넣은 노트 · 업무 자료의 노트 읽기.
// 저장한 글은 reading-note-body.spec.mjs. PC 1280·폰 412. 글·사진·서버는 모두 가상.
import {test, expect} from '@playwright/test';
import {OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {noteMenuAction} from './helpers/note-menu.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {expectProjectDetail} from './helpers/project-detail.mjs';
import {laidOutBox} from './helpers/laid-out.mjs';
import {asUser} from './helpers/session-login.mjs';
import {linkFixture, openNotes, openNote, N2, O, UP, U, SB, P1} from './helpers/record-links-fixture.mjs';
import {bootLibrary, libFolder, libDoc} from './helpers/library-folder-server.mjs';

test.use({hasTouch: true});
const stamp = '2026-10-06T01:00:00Z', PHOTO = 'photoBBBB0001', PHOTO2 = 'photoBBBB0002';
const NA = U(7, 31), NB = U(7, 32), WORDS = /\[사진|\[넣은 기록/;
const para = text => ({type: 'paragraph', content: [{type: 'text', text}]});
const pic = id => ({type: 'image', attrs: {src: 'drive:' + id}});
const embed = (kind, id, look) => ({type: 'record_embed', attrs: {kind, id, ...(look ? {look} : {})}});
const ed = (...content) => ({v: 'ed1', doc: {type: 'doc', content}});
const file = id => ({drive_file_id: id, file_name: id + '.png', mime_type: 'image/png', size_bytes: 100});
const note = (id, over) => ({id, workspace_id: 'w', kind: 'note', title: '가상 사진 노트', raw_text: '', doc: null, attachments: [], ai_export_allowed: true, archived_at: null, deleted_at: null, occurred_at: stamp, created_at: stamp, updated_at: stamp, tags: [], metadata: {}, parent_note_id: null, record_kind: null, record_ref: null, ...over});
const photoNote = (id, over) => note(id, {raw_text: '사진 앞 본문\n\n[사진]\n\n사진 뒤 글', doc: ed(para('사진 앞 본문'), pic(PHOTO), para('사진 뒤 글')), attachments: [file(PHOTO)], ...over});
const HOME = {features: [...OPERATOR_MENU_FEATURES, 'full_app']};

// 비공개 사진 길: 본문 크기로 물은 (노트, 파일)을 세고(목록의 작은 그림은 빼고), hold가 있으면 그때까지 답하지 않는다.
async function photoServer(page) {
  const s = {asks: [], hold: null};
  const png = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 900; const x = c.getContext('2d'); x.fillStyle = '#9fb8a8'; x.fillRect(0, 0, 1200, 900); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await page.route(SB + '/functions/v1/basket-files?**', async route => {
    const q = new URL(route.request().url()).searchParams;
    if (q.get('action') !== 'photo') return route.fallback();
    if (q.get('size') === 'large') s.asks.push(`${q.get('note_id')}/${q.get('file_id')}`);
    if (s.hold) await s.hold;
    return route.fulfill({contentType: 'image/png', body: png});
  });
  return s;
}
const shown = box => box.locator('.ed-photo img.ed-photo-img');
async function photoSeen(page, box, n = 1) {
  await expect(shown(box)).toHaveCount(n);
  await expect.poll(() => shown(box).first().evaluate(i => i.naturalWidth)).toBe(1200);
  await expect(box).not.toContainText(WORDS);
  expect(await box.evaluate(el => [...el.querySelectorAll('.ed-photo-img,.ed-embed')].every(c => c.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1))).toBe(true);
}
const recSheet = page => page.locator('#kptuRecordSheet');
const sheetText = page => recSheet(page).locator('[data-record-sheet-text]');
// 담당조직 기록 줄 ⋯ [댓글] = 기록 창.
async function openRecordOf(page, noteId) {
  await page.evaluate(async id => { await window.KPTUViewLoader.load('team'); await window.KPTURouter.go('team'); await window.KPTUWorkplace.load?.(); await window.KPTUWorkplace.open(id); }, O);
  const row = page.locator(`#wdUpdates [data-basket-link-note="${noteId}"]`);
  await expect(row).toHaveCount(1);
  await page.evaluate(() => { for (const d of document.querySelectorAll('#wdUpdates details')) d.open = true; });
  await row.evaluate(el => el.querySelector('[data-basket-link-menu]').click());
  await page.locator('#basketLinkMenu').getByRole('button', {name: /^댓글/}).click();
  await expect(recSheet(page)).toBeVisible();
}

for (const width of [412, 1280]) {
  test(`기록 창 ${width}: 연결한 노트의 사진이 그 자리에, 자리를 먼저 잡고, 누르면 크게 · 뒤로 = 기록 창`, async ({page}) => {
    const f = await linkFixture(page, width, {home: HOME, notes: [photoNote(NA, {title: null}), photoNote(NB, {kind: 'basket', title: null})], links: [{note_id: NA, organization_id: O}, {note_id: NB, organization_id: O}]});
    const s = await photoServer(page);
    let release; s.hold = new Promise(r => { release = r; });
    await openRecordOf(page, NA);
    const box = sheetText(page), last = box.getByText('사진 뒤 글');
    await expect(last).toBeVisible();
    await expect(box).not.toContainText(WORDS);
    await expect.poll(() => s.asks).toEqual([`${NA}/${PHOTO}`]);
    const top = () => last.evaluate(n => n.offsetTop), first = await top();
    release(); s.hold = null;
    await photoSeen(page, box);
    expect(Math.abs(await top() - first)).toBeLessThanOrEqual(2);
    await box.locator('.ed-photo[data-ed-zoom]').click();
    await expect(page.locator('[data-basket-photo-view]')).toBeVisible();
    await page.goBack();
    await expect(page.locator('[data-basket-photo-view]')).toHaveCount(0);
    await expect(recSheet(page)).toBeVisible();
    await recSheet(page).locator('[data-record-sheet-close]').click();
    await expect(recSheet(page)).toBeHidden();
    expect(f.errors).toEqual([]);
  });

  test(`기록 창 ${width}: 노트로 옮겼던 글(잊지 말기)과 넣은 기록도 보인다`, async ({page}) => {
    const f = await linkFixture(page, width, {home: HOME, links: [{note_id: NB, organization_id: O}],
      notes: [photoNote(NB, {kind: 'basket', title: null, raw_text: '사진 앞 본문\n\n[사진]\n\n[넣은 기록]\n\n사진 뒤 글', doc: ed(para('사진 앞 본문'), pic(PHOTO), embed('note', N2), para('사진 뒤 글'))})]});
    await photoServer(page);
    await page.route(SB + '/rest/v1/rpc/app_embed_read', route => route.fulfill({json: {rows: route.request().postDataJSON().p_refs.map(r => ({type: r.type, ref: r.ref, state: 'live', title: '가상 둘째 노트', at: stamp, rev: stamp, head: '가상 앞 글', more: false}))}}));
    await openRecordOf(page, NB);
    await photoSeen(page, sheetText(page));
    await expect(sheetText(page).locator('.ed-embed .ed-embed-title')).toHaveText('가상 둘째 노트');
    await expect(sheetText(page).locator('.ed-embed .ed-embed-headtext')).toContainText('가상 앞 글');
    // 창 안에서도 제목 줄은 본문 글자 크기, 펴기 꺾쇠는 오른쪽 끝.
    expect(await sheetText(page).locator('.ed-embed').evaluate(el => [getComputedStyle(el.querySelector('.ed-embed-line')).fontSize === getComputedStyle(el).fontSize, el.getBoundingClientRect().right - el.querySelector('[data-embed-fold]').getBoundingClientRect().right < 4])).toEqual([true, true]);
    expect(f.errors).toEqual([]);
  });

  test(`연결 칸의 원문 ${width}: 펴면 사진이 보이고, 곳을 고르느라 칸을 다시 그려도 그대로`, async ({page}) => {
    const f = await linkFixture(page, width, {home: HOME, notes: [photoNote(NA, {metadata: {}})]});
    const s = await photoServer(page);
    await openNotes(page); await openNote(page, NA);
    await expect.poll(() => s.asks.length).toBe(1);
    await noteMenuAction(page, 'data-basket-link-open', {width});
    const box = page.locator('[data-note-detail] [data-manual-original]');
    await box.locator('summary').first().click();
    await photoSeen(page, box);
    await expect(box).toContainText('사진 뒤 글');
    // 없는 선택으로 [연결] = 칸을 다시 그린다. 펴 둔 원문·사진은 그대로, 다시 받지 않는다.
    await shown(box).evaluate(i => { i.dataset.same = '1'; });
    await page.locator('[data-note-detail] [data-manual-confirm]').click();
    await expect(page.locator('[data-note-detail] [data-manual-status]')).not.toHaveText('');
    await expect(shown(box)).toHaveAttribute('data-same', '1');
    await expect(shown(box)).toBeVisible();
    expect(s.asks).toEqual([`${NA}/${PHOTO}`]);
    expect(f.errors).toEqual([]);
  });

  test(`노트에 전체 글로 넣은 노트·직접 쓴 글 ${width}: 그 안의 사진도 담긴 노트의 첨부로 보인다`, async ({page}) => {
    const RD = U('c', 1);
    const f = await linkFixture(page, width, {home: HOME, notes: [photoNote(NA), note(NB, {title: '가상 넣은 노트', raw_text: '앞 본문', doc: ed(para('앞 본문'), embed('note', NA, 'full'), embed('reading', RD, 'full'))}),
      photoNote(U(7, 33), {kind: 'note', title: '가상 직접 쓴 글', metadata: {}, attachments: [file(PHOTO2)]})]});
    const s = await photoServer(page);
    await page.route(SB + '/rest/v1/rpc/app_embed_read', route => route.fulfill({json: {rows: route.request().postDataJSON().p_refs.map(r => ({type: r.type, ref: r.ref, state: 'live', title: '가상 직접 쓴 글', at: stamp, rev: stamp, note_id: U(7, 33), head: '[사진]', more: false, doc: ed(para('직접 쓴 앞 글'), pic(PHOTO2))}))}}));
    await openNotes(page); await openNote(page, NB);
    const text = page.locator('[data-note-detail] [data-basket-read-text]');
    await photoSeen(page, text, 2);
    expect([...s.asks].sort()).toEqual([`${NA}/${PHOTO}`, `${U(7, 33)}/${PHOTO2}`]);
    await text.locator('.ed-embed .ed-photo[data-ed-zoom]').first().click();
    await expect(page.locator('[data-basket-photo-view]')).toBeVisible();
    await page.goBack();
    await expect(page.locator('[data-basket-photo-view]')).toHaveCount(0);
    await expect(text).toContainText('앞 본문');
    expect(f.errors).toEqual([]);
  });
}

// 업무 자료의 노트 읽기.
const L = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, LA = L(1), NF = L(101), LN = L(201), IN = L(202);
async function library(page, width, {features = HOME.features} = {}) {
  const asks = [];
  const mine = (id, title, over) => note(id, {workspace_id: 'workspace-1', title, metadata: {folder_id: NF, folder: 'x'}, ...over});
  const notes = [mine(LN, '가상 읽을 노트', {raw_text: '앞 본문\n\n[넣은 기록]\n\n[넣은 기록]\n\n[사진]\n\n끝 글', attachments: [file(PHOTO)], doc: ed(para('앞 본문'), embed('org_record', UP), embed('note', IN, 'full'), pic(PHOTO), para('끝 글'))}),
    mine(IN, '가상 담긴 노트', {attachments: [file(PHOTO2)]})];
  const r = await bootLibrary(page, width, {folders: [libFolder(LA, null, {name: '가상 A'})], items: [{document_id: 'd-1', folder_id: LA}], docs: [libDoc('d-1', null)], init: {viewPrefs: {library_two: false}}, before: async page => {
    await page.route(SB + '/rest/v1/app_note_folders*', route => route.fulfill({json: new URL(route.request().url()).searchParams.get('record_role') ? [{id: L(100), parent_id: null, name: '01. 업무 메모', record_role: 'work_root', record_ref: null}, {id: NF, parent_id: L(100), name: '가상 A', record_role: 'work', record_ref: LA}] : []}));
    await page.route(SB + '/rest/v1/app_notes*', route => {
      const q = new URL(route.request().url()).searchParams, folder = q.get('metadata->>folder_id'), id = q.get('id') || '';
      if (folder) return route.fulfill({json: folder.includes(NF) ? notes.slice(0, 1) : []});
      return route.fulfill({json: notes.filter(n => id && id.includes(n.id))});
    });
    await page.route(SB + '/rest/v1/rpc/app_my_features', route => route.fulfill({json: features}));
    await page.route(SB + '/rest/v1/rpc/app_embed_read', route => {
      const refs = route.request().postDataJSON().p_refs; asks.push(refs);
      return route.fulfill({json: {rows: refs.map(x => ({type: x.type, ref: x.ref, state: 'live', at: stamp, rev: stamp, more: false, ...(x.type === 'note' ? {title: '가상 담긴 노트', head: '[사진]', doc: ed(para('담긴 앞 글'), pic(PHOTO2))} : {title: '가상지부 · 가상 간담회', head: '가상 간담회 기록'})}))}});
    });
  }});
  await page.locator('#libraryGroupBy').selectOption({label: '폴더'});
  const photos = await photoServer(page);
  const row = page.locator(`#documentList .lu-row[data-lu-note="${LN}"]`);
  if (width >= 761) await page.locator(`#libraryFolderNav [data-lu-nav="${LA}"]`).click(); else await page.locator(`#documentList details[data-lu-node="f:${LA}"] > summary`).click();
  await row.click();
  return {...r, asks, photos, box: page.locator('#documentList [data-lu-nr-text]')};
}
for (const width of [412, 1280]) {
  test(`업무 자료의 노트 읽기 ${width}: 넣은 기록이 그 자리에, 담긴 노트의 사진까지 보인다`, async ({page}) => {
    const {errors, asks, photos, box} = await library(page, width);
    await expect(box).toContainText('끝 글');
    const org = box.locator('.ed-embed[data-embed-kind="org_record"]'), inner = box.locator('.ed-embed[data-embed-kind="note"]');
    await expect(org.locator('.ed-embed-title')).toHaveText('가상지부 · 가상 간담회');
    await expect(inner).toContainText('담긴 앞 글');
    await photoSeen(page, box, 2);
    expect([...photos.asks].sort()).toEqual([`${IN}/${PHOTO2}`, `${LN}/${PHOTO}`].sort());
    expect(asks).toHaveLength(1);
    // 칸의 제목 줄은 노트 화면과 같은 모양(테두리 없음·왼쪽부터).
    expect(await org.locator('.ed-embed-line').evaluate(el => [getComputedStyle(el).borderTopWidth, Math.round(el.firstElementChild.getBoundingClientRect().left - el.getBoundingClientRect().left)])).toEqual(['0px', 0]);
    expect(errors).toEqual([]);
  });
}
test('업무 자료의 노트 읽기: 원본 열기 = 그 기록, 뒤로 한 번 = 읽던 노트', async ({page}) => {
  const {errors, box} = await library(page, 1280);
  await page.route(SB + '/rest/v1/app_suborganization_updates*', route => route.fulfill({json: [{id: UP, raw_text: '굵은 기록 글', doc: ed({type: 'paragraph', content: [{type: 'text', text: '굵은 기록 글', marks: [{type: 'strong'}]}]}), occurred_at: stamp, organization: {name: '가상지부'}}]}));
  await box.locator('.ed-embed[data-embed-kind="org_record"] [data-embed-open]').click();
  await expect(sheetText(page).locator('strong')).toHaveText('굵은 기록 글');
  await page.goBack();
  await expect(recSheet(page)).toBeHidden();
  await expect(box).toContainText('끝 글');
  expect(errors).toEqual([]);
});
test('업무 자료의 노트 읽기: 기능 키가 없는 계정은 노트 화면처럼 칸을 그리지 않고 묻지 않는다', async ({page}) => {
  asUser(page);
  const {asks, box} = await library(page, 1280, {features: []});
  await expect(box).toContainText('끝 글');
  await expect(box.locator('.ed-embed')).toHaveCount(0);
  expect(asks).toEqual([]);
});

for (const width of [412, 1280]) {
  test(`조직 기록 목록 ${width}: 줄을 펴면 '[사진]' 글자 대신 그 자리에 사진, 누르면 크게, 접으면 전처럼`, async ({page}) => {
    const f = await linkFixture(page, width, {home: HOME, notes: [photoNote(NA, {title: null}), photoNote(NB, {kind: 'basket', title: null})], links: [{note_id: NA, organization_id: O}, {note_id: NB, organization_id: O}]});
    await photoServer(page);
    await page.evaluate(async id => { await window.KPTUViewLoader.load('team'); await window.KPTURouter.go('team'); await window.KPTUWorkplace.load?.(); await window.KPTUWorkplace.open(id); }, O);
    for (const id of [NA, NB]) {
      const row = page.locator(`#wdUpdates [data-basket-link-note="${id}"]`), line = row.locator('[data-link-summary-text]');
      const strip = row.locator('[data-record-photos]');
      await expect(line).not.toContainText('[사진]');
      await expect(strip).toBeVisible();
      await row.locator('[data-rec-fold]').click();
      await photoSeen(page, line);
      await expect(strip).toBeHidden();
      await line.locator('.ed-photo[data-ed-zoom]').click();
      await expect(page.locator('[data-basket-photo-view]')).toBeVisible();
      await page.goBack();
      await expect(page.locator('[data-basket-photo-view]')).toHaveCount(0);
      await expect(line.locator('.ed-photo-img')).toHaveCount(1);
      await row.locator('[data-rec-fold]').click();
      await expect(line).not.toContainText('[사진]');
      await expect(line.locator('.ed-photo-img')).toHaveCount(0);
      await expect(strip).toBeVisible();
    }
    expect(f.errors).toEqual([]);
  });
}

test('사업 기록 목록 412: 줄을 펴면 그 자리에 사진, 접으면 전처럼', async ({page}) => {
  const f = await linkFixture(page, 412, {home: HOME, notes: [photoNote(NA, {title: null})], links: [{note_id: NA, project_id: P1}]});
  await photoServer(page);
  await clickView(page, 'projects');
  await page.locator(`#projectGrid .ps3-plist [data-ps3-project="${P1}"]`).click();
  await expectProjectDetail(page, P1);
  const row = page.locator('#ps3Body [data-ps3-records]>[data-basket-link]'), line = row.locator('.ps3-rec-text');
  const strip = row.locator('[data-record-photos]');
  await expect(line).not.toContainText('[사진]');
  await expect(strip).toBeVisible();
  await row.locator('[data-rec-fold]').click();
  await photoSeen(page, line);
  await expect(strip).toBeHidden();
  await line.locator('.ed-photo[data-ed-zoom]').click();
  await expect(page.locator('[data-basket-photo-view]')).toBeVisible();
  await page.goBack();
  await expect(page.locator('[data-basket-photo-view]')).toHaveCount(0);
  await expectProjectDetail(page, P1);
  await expect(line.locator('.ed-photo-img')).toHaveCount(1);
  await row.locator('[data-rec-fold]').click();
  await expect(line).not.toContainText('[사진]');
  await expect(line.locator('.ed-photo-img')).toHaveCount(0);
  await expect(strip).toBeVisible();
  expect(f.errors).toEqual([]);
});

// 사진만 든 기록은 접힌 줄에 그림만(글 자리 이름은 화면 밖). [수정]으로 요약을 저장해 '[사진]'이 글자로 든 줄도 글만 보이고, 펴면 작은 그림이 남는다(사진을 잃지 않는다).
test('조직 기록 목록 412: 사진만 든 기록은 그림만, 요약에 남은 사진 자리는 쓰지 않고 작은 그림은 남는다', async ({page}) => {
  const f = await linkFixture(page, 412, {home: HOME, notes: [photoNote(NA, {title: null, raw_text: '[사진]', doc: ed(pic(PHOTO))}), photoNote(NB, {kind: 'basket', title: null})], links: [{note_id: NA, organization_id: O}, {note_id: NB, organization_id: O, summary: '고친 앞글 [사진] 고친 뒷글'}]});
  await photoServer(page);
  await page.evaluate(async id => { await window.KPTUViewLoader.load('team'); await window.KPTURouter.go('team'); await window.KPTUWorkplace.load?.(); await window.KPTUWorkplace.open(id); }, O);
  const row = id => page.locator(`#wdUpdates [data-basket-link-note="${id}"]`);
  const photoOnly = row(NA).locator('[data-link-summary-text]');
  await expect(row(NA).locator('[data-record-photos]')).toBeVisible();
  await expect(photoOnly.locator('.kptu-rec-sr')).toHaveText('사진 1장');
  expect(await photoOnly.innerText()).not.toContain('[사진]');
  const edited = row(NB).locator('[data-link-summary-text]');
  await expect(edited).toHaveText('고친 앞글 고친 뒷글');
  await expect(row(NB).locator('[data-record-photos]')).toBeVisible();
  expect(f.errors).toEqual([]);
});

for (const width of [412, 1280]) {
  test(`사업 기록 목록 ${width}: 편 줄의 파일 이름 칩과 작은 그림이 모두 글 왼쪽에 맞는다`, async ({page}) => {
    const pdf = {drive_file_id: 'fileBBBB0001', file_name: '가상 자료.pdf', mime_type: 'application/pdf', size_bytes: 100};
    const f = await linkFixture(page, width, {home: HOME, notes: [note(NA, {title: null, raw_text: '가상 기록 글', attachments: [pdf, file(PHOTO)]})], links: [{note_id: NA, project_id: P1}]});
    await photoServer(page);
    await clickView(page, 'projects');
    await page.locator(`#projectGrid .ps3-plist [data-ps3-project="${P1}"]`).click();
    await expectProjectDetail(page, P1);
    const row = page.locator('#ps3Body [data-ps3-records]>[data-basket-link]');
    await row.locator('[data-rec-fold]').click();
    const chip = row.locator('[data-record-file]'), thumb = row.locator('[data-photo-tile]');
    await expect(chip).toBeVisible(); await expect(thumb).toBeVisible();
    const left = async el => (await laidOutBox(el)).x, text = await left(row.locator('.ps3-rec-text'));
    expect(Math.abs(await left(chip) - text)).toBeLessThanOrEqual(1);
    expect(Math.abs(await left(thumb) - text)).toBeLessThanOrEqual(1);
    const box = await laidOutBox(chip), line = await laidOutBox(row);
    expect(box.x + box.width).toBeLessThanOrEqual(line.x + line.width); // 칩이 줄 밖으로 넘치지 않는다
    expect(f.errors).toEqual([]);
  });
}
