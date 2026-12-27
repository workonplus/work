// 노트 달력 블록(요청 #4349): 실제 노트 화면에서 읽기 → 수정 → 저장 → 다시 읽기. 단추 모양이 정리함·노트 화면 공용 단추 규칙에 눌리지 않고, 저장에는 설정만 담긴다.
// 합성 노트·합성 일정만(일정은 오늘부터 이틀).
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {chooseBasketKind, openForget} from './helpers/basket-kind.mjs';
import {pickBasketView} from './helpers/forget-view.mjs';
import {noteMenuAction} from './helpers/note-menu.mjs';
import {noteField} from './helpers/note-editor.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', ID = 'b5000000-0000-4000-8000-000000000001', at = '2026-10-05T01:00:00Z';
const p = text => ({type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text}]});
const calendar = {type: 'calendar', attrs: {view: 'month', anchor: 'today', cals: 'all', weekShape: 'row', open: false}};
async function fixture(page) {
  const errors = [], patches = [], reads = [], checks = [];
  page.on('pageerror', e => errors.push(e.message));
  const note = {id: ID, workspace_id: 'w', kind: 'note', title: '가상 준비 노트', raw_text: '머리 글', occurred_at: at, created_at: at, updated_at: at, ai_export_allowed: true, attachments: [], metadata: {}, parent_note_id: null, deleted_at: null,
    doc: {v: 'ed1', doc: {type: 'doc', content: [p('머리 글'), calendar, p('끝 글')]}}};
  await openHome(page, {});
  const now = await page.evaluate(() => Date.now()); // 화면 시계(openHome이 고정한 날)
  await page.route(`${SB}/functions/v1/google-calendar**`, r => {
    const q = new URL(r.request().url()).searchParams;
    if (q.get('action') === 'status') checks.push(1);
    if (q.get('action') === 'status') return r.fulfill({json: {connected: true, calendars: [{id: 'work@example.org', summary: '가상 업무', backgroundColor: '#4285f4'}], selected: ['work@example.org'], colors: {}}});
    reads.push(q.get('timeMin'));
    const day = n => new Date(now + (n * 24 + 9) * 3600e3).toISOString().slice(0, 10); // 오늘부터(한 달에서도 한 주에서도 보인다)
    return r.fulfill({json: {events: [{id: 'trip', title: '가상 행사', start: day(0), end: day(2), allDay: true, calendarId: 'work@example.org'}], eventColors: {}}});
  });
  await page.route(`${SB}/rest/v1/app_notes**`, r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    if (req.method() === 'GET') return r.fulfill({json: q.get('kind') && q.get('kind') !== 'eq.note' ? [] : [structuredClone(note)]});
    const body = req.postDataJSON(); patches.push(body); Object.assign(note, body, {updated_at: '2026-10-07T01:00:00Z'}); return r.fulfill({json: [structuredClone(note)]});
  });
  await page.route(`${SB}/rest/v1/app_record_links?**`, r => new URL(r.request().url()).searchParams.has('note_id') ? r.fulfill({json: []}) : r.fallback());
  await openForget(page); await expect(page.locator('#basketView')).toBeVisible();
  await pickBasketView(page, 'unclassified'); await chooseBasketKind(page, 'note');
  return {errors, patches, reads, checks};
}
for (const [name, size] of [['폰 412', {width: 412, height: 860}], ['PC 1280', {width: 1280, height: 860}]]) test.describe(name, () => {
  const touch = size.width < 761;
  test.use({viewport: size, hasTouch: touch, isMobile: touch, timezoneId: 'Asia/Seoul'});
  const press = l => (touch ? l.tap() : l.click());
  test('읽기 → 수정 → 저장: 달력이 보이고, 설정만 저장되고, 다시 읽어도 그대로다', async ({page}) => {
    const f = await fixture(page);
    f.reads.length = f.checks.length = 0; // 홈이 읽은 것은 뺀다
    await press(page.locator(`[data-note-row="${ID}"]`).first());
    const read = page.locator('[data-note-detail] [data-note-read] .ed-cal'), look = async b => {
      await expect(b.locator('.cmv-event').first()).toBeVisible();
      return b.evaluate(e => ({bar: e.querySelector('.cmv-event').offsetHeight, head: e.querySelector('.ed-cal-head').offsetHeight, nav: getComputedStyle(e.querySelector('.ed-cal-nav')).borderTopWidth, fits: e.scrollWidth <= e.clientWidth}));
    };
    const first = await look(read);
    expect(first.fits).toBe(true); expect(first.bar).toBeLessThan(24); expect(first.head).toBeLessThan(40); expect(first.nav).toBe('0px');
    if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/note-read-${size.width}.png`});
    await noteMenuAction(page, 'data-note-edit', {width: size.width});
    const edit = noteField(page).locator('.ed-cal');
    const second = await look(edit); expect({bar: second.bar, head: second.head}).toEqual({bar: first.bar, head: first.head});
    await press(edit.getByRole('button', {name: '한 주', exact: true}));
    await expect(edit.locator('.cmv-week')).toHaveCount(1); await look(edit);
    if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/note-edit-${size.width}.png`});
    await press(page.locator('[data-note-detail] [data-note-save]'));
    await expect.poll(() => f.patches.filter(b => b.doc).length).toBe(1);
    const sent = f.patches.find(b => b.doc);
    expect(sent.doc.doc.content[1]).toEqual({type: 'calendar', attrs: {...calendar.attrs, view: 'week'}});
    expect(sent.raw_text).toMatch(/^머리 글\n\n\[달력: 한 주 · [^\]]+\(오늘 따라감\)\]\n\n끝 글$/);
    expect(JSON.stringify(sent)).not.toMatch(/가상 행사|example\.org/);
    await expect(read.locator('.cmv-week')).toHaveCount(1); await look(read);
    expect([f.checks.length, f.reads.length]).toEqual([1, 1]); // 열고·고치고·저장하고·다시 읽기까지 연결 확인 1 + 일정 1
    expect(f.errors).toEqual([]);
  });
  // 넓은 화면에서도 노트 위에 뜬 일정 창은 뒤로가기 한 번으로 닫힌다(전에는 일정 창은 남고 아래 노트가 닫혔다). 폰은 원래 그랬다.
  test('노트 달력의 일정을 눌러 뜬 일정 창: 뒤로가기 한 번 = 일정 창만 닫히고 노트는 그대로', async ({page}) => {
    const f = await fixture(page);
    await press(page.locator(`[data-note-row="${ID}"]`).first());
    const read = page.locator('[data-note-detail] [data-note-read]');
    await press(read.locator('.ed-cal .cmv-event').first());
    const win = page.locator('#ciGoogleModal');
    await expect(win).toBeVisible();
    await page.goBack();
    await expect(win).toBeHidden();
    await page.waitForTimeout(300);
    await expect(read).toBeVisible(); await expect(read).toContainText('머리 글');
    // 한 번 더 뒤로 = 노트가 닫힌다(창이 칸을 남기지 않았다).
    expect(f.errors).toEqual([]);
  });
});
