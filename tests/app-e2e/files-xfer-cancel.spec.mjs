import { test, expect } from '@playwright/test';
import { start, openFiles } from './helpers/files-server.mjs';
import { laidOutBox } from './helpers/laid-out.mjs';
// FILES-전송취소(2026-11-29 사용자 요청 "멈춘거 그냥 취소하는 방법이 필요"): 전송 목록 멈춘·실패한 줄 [취소](확인 한 번, 되돌리기 없음),
// 머리 '멈춘 것 모두 취소'(멈춘·실패 줄만, 보내는 중 줄은 그대로), 다 취소하면 아래 전송 줄도 사라진다. 서버는 흉내(이름은 모두 가짜).
// FILES-기기멈춤줄없앰(2026-11-30 사용자 결정 "파일을 다시 선택하는 방식이면은 의미가 없다"): 다시 연 화면에서 멈춘 기기 줄은 목록·아래 전송 줄에 없다 —
// 서버에 그 줄만 끝냄(job_cancel)을 보내고 한 번만 알림. [취소] 단추도 없다. 다시 열어도 다시 알리지 않는다.
const root = page => page.locator('#filesRoot');
const edgeCalls = (server, action) => server.calls.filter(c => c.what === 'edge' && c.action === action);
const id = n => `b0000000-0000-4000-8000-${String(900 + n).padStart(12, '0')}`;
const job = (n, o) => ({ id: id(n), kind: 'copy', origin: 'cloud', src_source: 'od', src_id: 'OD!' + n, dest_source: 'gd', dest_parent: null, name: `가짜 파일 ${n}.pdf`,
  result_name: null, same_name: null, is_folder: false, size_bytes: 62000, big: false, status: 'paused', sent_bytes: 0, result_item_id: null, kept_original: false,
  error_code: null, created_at: `2026-10-06T01:00:0${n}Z`, finished_at: null, ...o });

for (const width of [412, 1280]) {
  test(`${width}: 멈춘 기기 줄은 목록에서 빠짐(서버에서 끝냄·알림 한 번) · 클라우드 줄 [취소] → 확인 한 번, '멈춘 것 모두 취소'는 멈춘·실패 줄만, 다 취소하면 전송 줄 사라짐`, async ({ page }) => {
    test.setTimeout(90000);
    const { errors, server } = await start(page, width);
    server.jobsHold = true;
    const slot = 'https://upload.example.test/slot/901';
    server.slots[slot] = { bytes: 0, size: 62000, puts: 0 };
    server.jobs.push(
      job(1, { origin: 'device', src_source: 'dev', src_id: null, name: '가짜 붙여넣은 그림.png', _slot: slot }),
      job(2, {}),
      job(3, { status: 'failed', error_code: 'no_space' }),
      job(4, { status: 'running', sent_bytes: 1000 }),
      job(5, { origin: 'device', src_source: 'dev', src_id: null, name: '가짜 폰 메모.txt', status: 'failed', error_code: 'upload_failed' }));
    await page.reload();
    let chooser = false;
    page.on('filechooser', () => { chooser = true; });
    await openFiles(page, width);
    // 멈춘 기기 줄 두 개: 서버에 그 두 줄만 끝냄 요청(묻지 않음), 알림 한 번.
    await expect.poll(() => edgeCalls(server, 'job_cancel').length).toBe(1);
    expect(edgeCalls(server, 'job_cancel')[0].body.ids.slice().sort()).toEqual([id(1), id(5)]);
    expect(edgeCalls(server, 'job_cancel')[0].body.confirm).toBe(true);
    expect(server.slotsClosed).toEqual([slot]);
    const dropped = page.locator('.kptu-notice-text', { hasText: '올리다 멈춘 2개는 목록에서 뺐어요' });
    await expect(dropped).toHaveCount(1);
    await expect(page.locator('.kptu-ask')).toHaveCount(0);
    expect(server.jobs.find(j => j.id === id(2)).status).toBe('paused');
    // 아래 전송 줄 개수에서 기기 줄은 빠진다(클라우드 줄 2·3·4만).
    const strip = root(page).locator('[data-fx-xfer]');
    await expect(strip).toBeVisible();
    await expect(strip.locator('b')).toHaveText(/\/3 보내는 중$/);
    await strip.locator('[data-fx-jobs-open]').click();
    const jobs = root(page).locator('[data-fx-jobs]');
    await expect(jobs.locator('.fx-job')).toHaveCount(3);
    const line = n => jobs.locator(`[data-fx-job="${id(n)}"]`);
    await expect(line(1)).toHaveCount(0);
    await expect(line(5)).toHaveCount(0);
    await expect(jobs).not.toContainText('이 기기');
    await expect(root(page).locator('[data-fx-refile]')).toHaveCount(0);
    // 줄 끝 자리(.row-acts): 클라우드 사이 줄은 [이어 하기]/[다시] 다음에 빨간 글자 [취소]. 보내는 중 줄은 [멈춤]만.
    await expect(line(2).locator('.row-acts button')).toHaveText(['이어 하기', '취소']);
    await expect(line(3).locator('.row-acts button')).toHaveText(['다시', '취소']);
    await expect(line(4).locator('.row-acts button')).toHaveText(['멈춤']);
    await expect(line(2).locator('[data-fx-job-cancel]')).toHaveClass(/is-danger/);
    await expect(line(2).locator('[data-fx-job-cancel]')).toHaveAttribute('aria-label', "'가짜 파일 2.pdf' 전송 취소");
    await expect(jobs.locator('.fx-jobs-h button')).toHaveText(['모두 멈춤', '멈춘 것 모두 취소', '✕']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const box = await laidOutBox(line(2)), btn = await laidOutBox(line(2).locator('[data-fx-job-cancel]'));
    expect(btn.x + btn.width).toBeLessThanOrEqual(box.x + box.width + 1);
    expect(btn.y).toBeGreaterThanOrEqual(box.y - 1);
    // 한 줄 [취소]: 확인 한 번(되돌리기 없음). [닫기]면 아무 일 없음.
    await line(2).locator('[data-fx-job-cancel]').click();
    const ask = page.locator('.kptu-ask');
    await expect(ask.locator('.kptu-ask-text')).toHaveText("'가짜 파일 2.pdf' 전송을 취소할까요?");
    await expect(ask.locator('.kptu-ask-note')).toHaveText('이미 보낸 파일은 그대로 두고, 남은 전송만 끝내요');
    await ask.getByRole('button', { name: '닫기' }).click();
    await expect(ask).toHaveCount(0);
    expect(edgeCalls(server, 'job_cancel')).toHaveLength(1);
    await line(2).locator('[data-fx-job-cancel]').click();
    await ask.getByRole('button', { name: '전송 취소' }).click();
    await expect(line(2)).toHaveCount(0);
    expect(edgeCalls(server, 'job_cancel')[1].body).toEqual({ action: 'job_cancel', confirm: true, ids: [id(2)] });
    await expect(page.locator('.kptu-undo, [data-undo]')).toHaveCount(0);
    // 다시 받아 와도(서버 목록) 취소한 줄은 없다.
    const lists = edgeCalls(server, 'job_list').length;
    await expect.poll(() => edgeCalls(server, 'job_list').length).toBeGreaterThan(lists);
    await expect(line(2)).toHaveCount(0);
    // 멈춘 것 모두 취소: 멈춘·실패 줄(3)만 — 보내는 중 줄(4)은 그대로.
    await jobs.locator('[data-fx-jobs-cancel]').click();
    await expect(ask.locator('.kptu-ask-text')).toHaveText("'가짜 파일 3.pdf' 전송을 취소할까요?");
    await ask.getByRole('button', { name: '전송 취소' }).click();
    await expect(jobs.locator('.fx-job')).toHaveCount(1);
    await expect(line(4).locator('.row-acts button')).toHaveText(['멈춤']);
    expect(edgeCalls(server, 'job_cancel')[2].body.ids).toEqual([id(3)]);
    expect(server.jobs.find(j => j.id === id(4)).status).toBe('running');
    await expect(jobs.locator('[data-fx-jobs-cancel]')).toHaveCount(0);
    // 남은 줄도 멈춰 → 아래 전송 줄 'n개 멈춤 · [다시]' → 모두 취소하면 전송 줄이 사라진다.
    await line(4).locator('[data-fx-job-act="pause"]').click();
    await expect(line(4).locator('.row-acts button')).toHaveText(['이어 하기', '취소']);
    await jobs.locator('[data-fx-jobs-close]').click();
    await expect(strip.locator('b')).toHaveText('1개 멈춤');
    await expect(strip.locator('[data-fx-xfer-retry]')).toBeVisible();
    await strip.locator('[data-fx-jobs-open]').click();
    await jobs.locator('[data-fx-jobs-cancel]').click();
    await ask.getByRole('button', { name: '전송 취소' }).click();
    await expect(jobs.locator('.fx-job')).toHaveCount(0);
    await jobs.locator('[data-fx-jobs-close]').click();
    await expect(strip).toBeHidden();
    expect(chooser, '파일 선택 창은 열리지 않는다').toBe(false);
    // 새로 고침해도 전송 줄은 다시 생기지 않고, 기기 줄 알림도 다시 나오지 않는다(서버가 끝냈다).
    const cancels = edgeCalls(server, 'job_cancel').length;
    await page.reload();
    await openFiles(page, width);
    await expect.poll(() => edgeCalls(server, 'job_list').length).toBeGreaterThan(3);
    await expect(root(page).locator('[data-fx-xfer]')).toBeHidden();
    await page.waitForTimeout(400);
    expect(edgeCalls(server, 'job_cancel')).toHaveLength(cancels);
    await expect(page.locator('.kptu-notice-text', { hasText: '목록에서 뺐어요' })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test(`${width}: 다른 탭이 올리는 중일 수 있는 기기 줄(기다림·보내는 중)은 끝내지 않고 목록에만 없다`, async ({ page }) => {
    test.setTimeout(60000);
    const { errors, server } = await start(page, width);
    server.jobsHold = true;
    server.jobs.push(job(6, { origin: 'device', src_source: 'dev', src_id: null, name: '가짜 다른 탭.txt', status: 'running', sent_bytes: 10 }), job(7, { status: 'running', sent_bytes: 1000 }));
    await page.reload();
    await openFiles(page, width);
    const strip = root(page).locator('[data-fx-xfer]');
    await expect(strip.locator('b')).toHaveText('1/1 보내는 중');
    await strip.locator('[data-fx-jobs-open]').click();
    await expect(root(page).locator('[data-fx-jobs] .fx-job')).toHaveCount(1);
    await expect(root(page).locator(`[data-fx-job="${id(6)}"]`)).toHaveCount(0);
    expect(edgeCalls(server, 'job_cancel')).toHaveLength(0);
    expect(server.jobs.find(j => j.id === id(6)).status).toBe('running');
    await expect(page.locator('.kptu-notice-text', { hasText: '목록에서 뺐어요' })).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
