import { test, expect } from '@playwright/test';
import { start, openFiles, treeGo, enterRow } from './helpers/files-server.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
// 이슈 #5218: [파일] 화면은 뒤에서 온 답(목록·폴더 바로 읽기·전송 진행)마다 다시 그린다. 그때 누르려던 단추의 키보드 초점,
// 펼친 목록, 체크한 값이 사라지면 안 된다(같은 단추는 같은 노드로 남는다 — 공용 dom-patch.mjs). 서버는 흉내, 파일 이름은 모두 가짜.
const root = page => page.locator('#filesRoot');
const pane = (page, i) => root(page).locator(`[data-fx-pane-i="${i}"]`);
const row = (page, key) => root(page).locator(`[data-fx-row="${key}"]`);
const bar = page => root(page).locator('[data-fx-bar]');
const sheet = page => root(page).locator('[data-fx-dest]');
const prev = page => root(page).locator('[data-fx-prev]');
const fake = o => ({ parent_id: null, is_folder: false, mime: null, size_bytes: 1000, modified_at: '2026-10-01T01:00:00Z', hash: null, trashed: false, starred: false, library_doc_id: null, ...o });
async function begin(page, width, value = null) {
  const { errors, server } = await start(page, width);
  await installViewPrefsServer(page, value);
  await page.reload();
  return { errors, server };
}
// 화면 전체를 다시 읽고 다시 그린다(끝까지 기다림).
const redraw = page => page.evaluate(async () => { await window.KPTUFiles.refresh(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); });
async function keeps(page, target) {
  await target.focus();
  await expect(target).toBeFocused();
  await redraw(page);
  await expect(target).toBeFocused();
}
const TWO = { files_two: { pc: { wide: true, fold: true } } };

test('PC 1440 두 칸: 출처 목록을 Esc로 닫은 뒤 늦은 폴더 읽기 답이 와도 칸 머리 단추에 초점이 남는다', async ({ page }) => {
  test.setTimeout(90000);
  const { errors } = await begin(page, 1440, TWO);
  let asked = 0, answered = 0, release;
  const held = new Promise(r => { release = r; });
  await page.route(u => u.pathname === '/functions/v1/cloud-files', async r => {
    if (r.request().postDataJSON()?.action !== 'folder') return r.fallback();
    asked++; await held; await r.fallback(); answered++;
  });
  await openFiles(page, 1440);
  await expect.poll(() => asked).toBeGreaterThanOrEqual(2); // 두 칸 모두 폴더 바로 읽기를 물어 둠
  const head = pane(page, 1).locator('[data-fx-psrc]');
  await head.click();
  await expect(pane(page, 1).locator('[data-fx-psrc-menu]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pane(page, 1).locator('[data-fx-psrc-menu]')).toHaveCount(0);
  await expect(head).toBeFocused();
  release();
  await expect.poll(() => answered).toBe(asked);
  await redraw(page);
  await expect(head).toBeFocused();
  expect(errors).toEqual([]);
});

test('PC 1440 두 칸: 다시 그려도 출처 목록의 줄·정렬 고르기에 초점이 남는다', async ({ page }) => {
  test.setTimeout(90000);
  const { errors } = await begin(page, 1440, TWO);
  await openFiles(page, 1440);
  await expect(row(page, 'od:OD!1')).toBeVisible();
  await pane(page, 0).locator('[data-fx-psrc]').click();
  await keeps(page, pane(page, 0).locator('[data-fx-psrc-pick="gd"]'));
  await expect(pane(page, 0).locator('[data-fx-psrc-menu]')).toBeVisible();
  await page.keyboard.press('Escape');
  // 정렬: 다시 그려도 초점이 남고, 고른 값도 그대로.
  const sort = pane(page, 0).locator('[data-fx-sort]'), value = await sort.locator('option').nth(3).getAttribute('value');
  await sort.selectOption(value);
  await keeps(page, sort);
  await expect(sort).toHaveValue(value);
  expect(errors).toEqual([]);
});

test('PC 1440 한 칸: 다시 그려도 고르기 막대·받을 곳 창·같은 이름 묻기의 초점과 체크가 남는다', async ({ page }) => {
  test.setTimeout(90000);
  const { errors, server } = await begin(page, 1440);
  server.items.push(fake({ source: 'gd', item_id: 'gdSame1', parent_id: 'gdFolder1', name: '가짜 안내문.pdf' }), fake({ source: 'gd', item_id: 'gdSame2', parent_id: 'gdFolder1', name: '가짜 메모.txt' }));
  await openFiles(page, 1440);
  await treeGo(page, 'od', '');
  await enterRow(page, row(page, 'od:OD!1'));
  await row(page, 'od:OD!11').click({ modifiers: ['Control'] });
  await row(page, 'od:OD!13').click({ modifiers: ['Control'] });
  // 막대 [별표]를 키보드로 누르면 글이 '별표 빼기'로 바뀌어 새로 그려지지만 초점은 같은 단추에 남는다.
  await bar(page).locator('[data-fx-star]').focus();
  await page.keyboard.press('Enter');
  await expect(bar(page).locator('[data-fx-star]')).toContainText('별표 빼기');
  await expect(bar(page).locator('[data-fx-star]')).toBeFocused();
  await keeps(page, bar(page).locator('[data-fx-copy]'));
  await page.keyboard.press('Enter');
  const twist = sheet(page).locator('[data-fx-dest-twist="gd:"]').first();
  await twist.click();
  const to = sheet(page).locator('[data-fx-dest-pick="gd:gdFolder1"]').first();
  await keeps(page, to);
  // 키보드로 고르면 고른 줄에 초점이 남는다(창을 다시 그림).
  await page.keyboard.press('Enter');
  await expect(sheet(page).locator('.fx-dest-at')).toContainText('가짜 업무 공간');
  await expect(to).toBeFocused();
  await sheet(page).locator('[data-fx-dest-go]').click();
  const all = sheet(page).locator('[data-fx-ask-all]');
  await all.check();
  await keeps(page, all);
  await expect(all).toBeChecked();
  expect(errors).toEqual([]);
});

test('PC 1440 상세 칸: 다시 그려도 별표 단추 초점·글 스크롤·받은 사진이 남는다', async ({ page }) => {
  test.setTimeout(90000);
  const { errors } = await begin(page, 1440);
  await openFiles(page, 1440);
  await treeGo(page, 'od', '');
  await enterRow(page, row(page, 'od:OD!2'));
  await root(page).locator('[data-fx-list] [data-fx-photos]').click();
  await row(page, 'od:OD!20').click();
  const img = prev(page).locator('.fx-pv-img');
  await expect(img).toBeVisible();
  await img.evaluate(el => { el.dataset.oldDraw = '1'; });
  await keeps(page, prev(page).locator('[data-fx-star-one]'));
  await expect(prev(page).locator('.fx-pv-img')).toHaveCount(1);
  await expect(img).toHaveAttribute('data-old-draw', '1');
  expect(errors).toEqual([]);
});

// 아래는 '바뀐 곳만 고치는 그리기'가 거꾸로 옛 상태를 남기지 않는지.
test('PC 1440 상세 칸: 다른 파일로 넘어가면 앞 파일의 사진·글·크기·별표가 남지 않는다(이름이 같은 파일도)', async ({ page }) => {
  test.setTimeout(90000);
  const { errors, server } = await begin(page, 1440);
  server.items.push(fake({ source: 'od', item_id: 'OD!21', parent_id: 'OD!2', name: '가짜 현장.jpg', mime: 'image/jpeg', size_bytes: 2048 }),
    fake({ source: 'od', item_id: 'OD!22', parent_id: 'OD!2', name: '가짜 쪽지.txt', mime: 'text/plain', size_bytes: 512 }));
  await openFiles(page, 1440);
  await treeGo(page, 'od', '');
  await enterRow(page, row(page, 'od:OD!2'));
  await root(page).locator('[data-fx-list] [data-fx-photos]').click();
  const img = prev(page).locator('.fx-pv-img'), star = prev(page).locator('[data-fx-star-one]'), meta = prev(page).locator('.fx-pv-meta');
  await row(page, 'od:OD!20').click();
  await expect(img).toBeVisible();
  const first = await img.getAttribute('src'), size = await meta.innerText();
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  // 이름이 같은 다른 사진(별표 없음): 머리 글이 똑같아도 별표는 지금 파일 것, 사진·크기도 새 것.
  await row(page, 'od:OD!21').click();
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await expect(star).not.toHaveClass(/(^| )on( |$)/);
  await expect(img).toHaveCount(1);
  await expect(img).not.toHaveAttribute('src', first);
  expect(await meta.innerText()).not.toBe(size);
  // 글 파일: 사진이 남지 않는다.
  await row(page, 'od:OD!22').click();
  await expect(prev(page).locator('.fx-pv-text')).toBeVisible();
  await expect(prev(page).locator('.fx-pv-nm')).toHaveText('가짜 쪽지.txt');
  await expect(prev(page).locator('.fx-pv-view')).toHaveCount(1);
  await expect(prev(page).locator('img.fx-pv-img, [data-fx-img]')).toHaveCount(0);
  // 다시 첫 사진: 글이 남지 않고 별표는 켜진 채.
  await row(page, 'od:OD!20').click();
  await expect(img).toBeVisible();
  await expect(prev(page).locator('.fx-pv-text')).toHaveCount(0);
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('PC 1440: 막대 글이 같은 다른 파일을 고르면 [이름 바꾸기]·[메뉴]는 지금 고른 파일 것이고, 좁으면 ⋯도 다시 그린 뒤 초점이 남고 눌린다', async ({ page }) => {
  test.setTimeout(90000);
  const { errors } = await begin(page, 1440);
  await openFiles(page, 1440);
  await treeGo(page, 'od', '');
  await enterRow(page, row(page, 'od:OD!1'));
  const list = key => root(page).locator(`[data-fx-list] [data-fx-row="${key}"]`), menu = page.locator('#rowMenu');
  await list('od:OD!11').click({ modifiers: ['Control'] });
  const same = await bar(page).innerText();
  await list('od:OD!13').click({ modifiers: ['Control'] });
  await expect(bar(page).locator('.kptu-sb-count')).toHaveText('2개');
  await list('od:OD!11').click({ modifiers: ['Control'] });
  expect(await bar(page).innerText()).toBe(same);
  await redraw(page);
  await bar(page).locator('.kptu-sb-menu').click();
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(bar(page).locator('.kptu-sb-menu')).toHaveAttribute('aria-expanded', 'false');
  await bar(page).locator('[data-fx-rename]').click();
  await expect(page.locator('input:focus')).toHaveValue(/가짜 메모/);
  await page.keyboard.press('Escape');
  // 별표 켠 파일로 바꾸면 막대 글도 바뀐다.
  await list('od:OD!12').click({ modifiers: ['Control'] });
  await list('od:OD!13').click({ modifiers: ['Control'] });
  await expect(bar(page).locator('[data-fx-star]')).toContainText('별표 빼기');
  // 좁은 막대: 접힌 단추는 ⋯에.
  await page.setViewportSize({ width: 800, height: 900 });
  await expect(root(page)).toBeVisible();
  if (!await bar(page).isVisible()) await list('od:OD!12').click({ modifiers: ['Control'] });
  await bar(page).evaluate(el => { el.style.width = '230px'; });
  const more = bar(page).locator('.kptu-sb-more');
  await expect(more).toBeVisible();
  await keeps(page, more);
  await page.keyboard.press('Enter');
  await expect(menu).toBeVisible();
  expect(errors).toEqual([]);
});

test('PC 1440 두 칸: 머리를 눌러 바꾼 정렬·폴더를 옮긴 뒤에도 정렬 고르기는 지금 값', async ({ page }) => {
  test.setTimeout(90000);
  const { errors } = await begin(page, 1440, TWO);
  await openFiles(page, 1440);
  await expect(row(page, 'od:OD!1')).toBeVisible();
  const sort = pane(page, 0).locator('[data-fx-sort]'), head = key => pane(page, 0).locator(`[data-fx-list] [data-head-sort="${key}"]`);
  const first = await sort.inputValue();
  await sort.selectOption(await sort.locator('option').nth(3).getAttribute('value'));
  await head('name').click();
  await expect.poll(() => sort.inputValue()).toMatch(/^name/);
  const now = await sort.inputValue();
  await redraw(page);
  await expect(sort).toHaveValue(now);
  await head('name').click();
  const flipped = await sort.inputValue();
  expect(flipped).not.toBe(now);
  await enterRow(page, pane(page, 0).locator('[data-fx-row="od:OD!1"]'));
  await expect(row(page, 'od:OD!13')).toBeVisible();
  await redraw(page);
  await expect(sort).toHaveValue(flipped);
  await expect(sort.locator('option')).not.toHaveCount(0);
  expect([now, flipped]).toContain(first);
  expect(errors).toEqual([]);
});

test('PC 1280 전송 목록: 다시 그려도 단추 초점이 남고, 그 단추가 없어지면 다른 [취소]로 옮겨 가지 않고 닫기로', async ({ page }) => {
  test.setTimeout(90000);
  const { errors, server } = await start(page, 1280);
  const id = n => `b0000000-0000-4000-8000-${String(900 + n).padStart(12, '0')}`;
  const job = (n, o) => ({ id: id(n), kind: 'copy', origin: 'cloud', src_source: 'od', src_id: 'OD!' + n, dest_source: 'gd', dest_parent: null, name: `가짜 파일 ${n}.pdf`, result_name: null, same_name: null, is_folder: false,
    size_bytes: 62000, big: false, status: 'paused', sent_bytes: 0, result_item_id: null, kept_original: false, error_code: null, created_at: `2026-10-06T01:00:0${n}Z`, finished_at: null, ...o });
  server.jobsHold = true;
  server.jobs.push(job(2, {}), job(3, { status: 'running', sent_bytes: 1000 }));
  await page.reload();
  await openFiles(page, 1280);
  await root(page).locator('[data-fx-jobs-open]').click();
  const jobs = root(page).locator('[data-fx-jobs]'), line = n => jobs.locator(`[data-fx-job="${id(n)}"]`);
  await expect(jobs.locator('.fx-job')).toHaveCount(2);
  const poll = async () => { const n = server.calls.filter(c => c.action === 'job_list').length; await expect.poll(() => server.calls.filter(c => c.action === 'job_list').length, { timeout: 15000 }).toBeGreaterThan(n); };
  // [이어 하기]를 누르면 같은 자리 단추가 [멈춤]으로 — 초점이 남는다.
  await line(2).locator('[data-fx-job-act]').focus();
  await page.keyboard.press('Enter');
  await expect(line(2).locator('[data-fx-job-act="pause"]')).toBeFocused();
  // 머리 [모두 멈춤]에 초점이 있는데 보내던 줄이 실패로 끝나 그 단추가 없어지고 '멈춘 것 모두 취소'만 남는다.
  await expect(jobs.locator('[data-fx-jobs-cancel]')).toHaveCount(0);
  await jobs.locator('[data-fx-jobs-all]').focus();
  for (const j of server.jobs) { j.status = 'failed'; j.error_code = 'no_space'; }
  await poll();
  await expect(jobs.locator('[data-fx-jobs-all]')).toHaveCount(0);
  await expect(jobs.locator('[data-fx-jobs-cancel]')).toHaveCount(1);
  await expect(jobs.locator('[data-fx-jobs-close]')).toBeFocused();
  expect(errors).toEqual([]);
});
