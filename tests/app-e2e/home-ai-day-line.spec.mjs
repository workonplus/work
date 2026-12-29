import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {DAY_LINE, DAY_LINE_CASES} from '../fixtures/mcp-day-line-rows.mjs';
// AI 연결 '한 줄 더하기'가 홈 '오늘 한 일'에 보인다(2026-12-29 사용자 결정, 설계 docs/design/mcp-day-line.md).
// 서버가 주는 행은 DB 시험(mcp-claude-write-db.test.mjs)이 실제 함수로 확인한 행과 같은 표(tests/fixtures/mcp-day-line-rows.mjs)다.
// 모두 지어낸 자료. 폰 412 · PC 1280.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', TODAY = '2026-10-06', at = '2026-10-06T00:30:00Z';
const rowOf = (kind, body) => ({id: `${kind}-1`, workspace_id: 'w', kind, title: null, journal_day: TODAY, occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}, doc: null, ...body});

async function open(page, width, rows, onWrite = () => {}) {
  const writes = [];
  await page.setViewportSize({width, height: 900});
  await openHome(page, {beforeLoad: async () => {
    // PostgREST 흉내: kind·journal_day·id·updated_at 거르기, 판이 다르면 고친 줄 0개.
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async route => {
      const req = route.request(), q = new URL(req.url()).searchParams;
      const keep = row => ['kind', 'id', 'updated_at'].every(k => !q.get(k)?.startsWith('eq.') || q.get(k) === `eq.${row[k]}`)
        && q.getAll('journal_day').every(f => f.startsWith('eq.') ? f === `eq.${row.journal_day}` : f.startsWith('gte.') ? row.journal_day >= f.slice(4) : f.startsWith('lte.') ? row.journal_day <= f.slice(4) : true);
      if (req.method() === 'GET') return route.fulfill({json: rows.filter(keep)});
      const body = req.postDataJSON();
      writes.push({method: req.method(), body});
      onWrite(writes.length);
      if (req.method() !== 'PATCH') return route.fulfill({status: 409, json: {code: '23505', message: 'duplicate key'}});
      const hit = rows.filter(keep);
      hit.forEach(row => Object.assign(row, body));
      return route.fulfill({json: hit});
    });
  }});
  if (width <= 760) await page.locator('.mobile-tabs [data-view="home"]').click();
  await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText('10월 6일 화요일');
  return writes;
}
const link = page => page.locator('#journalRoot [data-journal-diary-open]');

for (const width of [412, 1280]) {
  for (const c of DAY_LINE_CASES) {
    test(`AI 연결이 더한 줄이 홈 '오늘 한 일'에 세어지고 일기에 보인다: ${c.name} ${width}`, async ({page}) => {
      // 옛 자리(kind='work')의 줄은 어디에도 세지 않는다.
      await open(page, width, [rowOf('diary', {...c.after, attachments: []}), rowOf('work', {raw_text: '옛 자리 가상 줄'})]);
      await expect(link(page)).toHaveText(`오늘 일기 ${c.lines}줄 ›`);
      await link(page).click();
      await expect(page.locator('[data-diary-detail]')).toContainText(DAY_LINE);
      await expect(page.locator('[data-diary-detail]')).not.toContainText('옛 자리 가상 줄');
    });
  }

  test(`홈을 열어 둔 사이 AI 연결이 줄을 더해도 홈에서 쓴 줄과 둘 다 남는다 ${width}`, async ({page}) => {
    const [, plain] = DAY_LINE_CASES, row = rowOf('diary', plain.before);
    // 홈의 첫 저장이 서버에 닿기 바로 앞에 AI 연결의 줄이 먼저 들어간다.
    const writes = await open(page, width, [row], n => { if (n === 1) Object.assign(row, plain.after, {updated_at: '2026-10-06T01:10:00Z'}); });
    await expect(link(page)).toHaveText('오늘 일기 2줄 ›');
    const input = page.locator('#journalRoot [data-journal-input]');
    await input.fill('홈에서 쓴 가상 줄');
    await input.press('Enter');
    await expect(link(page)).toHaveText('오늘 일기 4줄 ›');
    expect(row.raw_text).toBe(`${plain.after.raw_text}\n홈에서 쓴 가상 줄`);
    expect(writes.map(w => w.method)).toEqual(['PATCH', 'PATCH']); // 첫 저장은 옛 판이라 0줄, 다시 읽고 더함
  });
}
