// 노트 달력 블록(요청 #4349, docs/design/note-calendar-block.md 10절 ③): 넣기·보기 바꾸기·기준·주 모양·펼치기·잠깐 옮기기·일정 누르기·연결 안 됨·읽기 실패·높이 고정.
// 구글 답은 견본 화면의 가짜(note-calendar-block-fixture.html)이고 시각은 2026-12-23(서울)로 고정한다.
import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';

test.use({timezoneId: 'Asia/Seoul', locale: 'ko-KR'});
const page_ = `${appOrigin}/tests/app-e2e/note-calendar-block-fixture.html`;
const ev = (id, title, start, end, calendarId = 'work@example.org') => ({id, title, start, end, calendarId});
const at = (day, h) => `2026-12-${day}T${h}:00:00+09:00`;
const EVENTS = [ev('trip', '가상 행사', '2026-12-22', '2026-12-25'), ev('a', '가상 교육', at(23, 10), at(23, 11), 'home@example.org'), ev('b', '가상 회의', at(23, 14), at(23, 15)),
  ev('c', '가상 점검', at(23, 16), at(23, 17)), ev('d', '가상 정리', at(23, 18), at(23, 19)), ev('next', '새해 모임', '2027-01-06T10:00:00+09:00', '2027-01-06T11:00:00+09:00')];
const p = text => ({type: 'paragraph', attrs: {style: 'body2'}, ...(text ? {content: [{type: 'text', text}]} : {})});
const cal = (attrs = {}) => ({type: 'calendar', attrs: {view: 'month', anchor: 'today', cals: 'all', weekShape: 'row', open: false, ...attrs}});
async function open(page, content, extra = '') {
  await page.clock.setFixedTime(new Date('2026-12-23T12:00:00+09:00'));
  const doc = {v: 'ed1', doc: {type: 'doc', content}};
  await page.goto(`${page_}?doc=${encodeURIComponent(JSON.stringify(doc))}&events=${encodeURIComponent(JSON.stringify(EVENTS))}${extra}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
}
const saved = page => page.evaluate(() => window.ed.getValue().doc.content.filter(n => n.type === 'calendar').map(n => n.attrs));
const block = (page, n = 0) => page.locator('.ed-cal').nth(n);
const act = (page, name, n = 0) => block(page, n).getByRole('button', {name, exact: true});
const title = (page, n = 0) => block(page, n).locator('.ed-cal-title');

for (const [name, width] of [['폰 412', 412], ['폴드 바깥 344', 344], ['PC 1280', 1280]]) {
  test.describe(name, () => {
    test.use({viewport: {width, height: 900}});
    test('/달력으로 넣고, 보기·주 모양·펼치기는 저장되고, 앞뒤로 옮겨 보기는 저장되지 않는다', async ({page}) => {
      await open(page, [p('앞글'), p()]);
      await page.getByRole('textbox', {name: '본문'}).locator('p').nth(1).click();
      await page.keyboard.type('/달력');
      await page.locator('[data-ed-slash="calendar"]').click();
      await expect.poll(() => saved(page)).toEqual([cal().attrs]);
      await expect(block(page).locator('.cmv-week')).toHaveCount(5);
      await expect(block(page).getByRole('button', {name: '가상 행사'})).toBeVisible();
      await expect(block(page).locator('.kptu-day-more[data-date="2026-12-23"]')).toHaveText('+3');
      await act(page, '한 주').click();
      await expect.poll(() => saved(page)).toEqual([cal({view: 'week'}).attrs]);
      await expect(block(page).locator('.cmv-week')).toHaveCount(1);
      await expect(title(page)).toHaveText('12월 20일~26일');
      // 옮겨 보기: 저장 없음, 돌아가는 단추가 생기고 누르면 기준으로.
      await act(page, '다음').click(); await act(page, '다음').click();
      await expect(title(page)).toHaveText('1월 3일~9일');
      await expect(block(page).getByRole('button', {name: '10:00 새해 모임'})).toBeVisible();
      expect(await saved(page)).toEqual([cal({view: 'week'}).attrs]);
      await act(page, '기준으로').click();
      await expect(title(page)).toHaveText('12월 20일~26일');
      await expect(act(page, '기준으로')).toBeHidden();
      // ⋯ 메뉴: 주 모양은 한 주 보기에서만, 8줄 안쪽.
      await act(page, '달력 블록 메뉴').click();
      const menu = page.locator('.ed-block-menu');
      await expect(menu.getByRole('menuitem')).toHaveText(['캘린더 선택', '주 모양: 달력 한 줄', '펼치기', '복제', '삭제']);
      await expect(menu.getByRole('menuitemcheckbox', {name: '기준: 오늘 따라가기'})).toHaveAttribute('aria-checked', 'true');
      await menu.getByRole('menuitem', {name: '주 모양: 달력 한 줄'}).click();
      await expect(block(page).locator('.ed-cal-listday')).toHaveCount(7);
      await block(page).getByRole('button', {name: '펼치기 ⌄'}).click();
      await expect.poll(() => saved(page)).toEqual([cal({view: 'week', weekShape: 'list', open: true}).attrs]);
      await expect(block(page).locator('.ed-cal-listday').nth(3).locator('.ed-cal-row')).toHaveCount(5);
      expect(await page.evaluate(() => window.ed.getText())).toContain('[달력: 한 주 · 12월 20일~26일(오늘 따라감)]');
      const box = block(page);
      expect(await box.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
    });
  });
}

test('날짜 선택 칸: 날만 누르면 옮겨 보기, [이 날로 기준 두기]를 눌러야 저장, 뒤로가기·Esc는 칸만 닫는다', async ({page}) => {
  await open(page, [cal({view: 'day'}), p('끝')]);
  await expect(title(page)).toHaveText('12월 23일 (수)');
  await title(page).click();
  const pop = page.getByRole('dialog', {name: '날짜 선택'});
  await pop.getByRole('button', {name: '이전 달'}).click();
  await expect(pop.locator('b')).toHaveText('2026년 11월');
  await pop.getByRole('button', {name: '11월 9일 (월)'}).click();
  await expect(pop).toHaveCount(0);
  await expect(title(page)).toHaveText('11월 9일 (월)');
  expect(await saved(page)).toEqual([cal({view: 'day'}).attrs]);
  await title(page).click();
  await page.keyboard.press('Escape');
  await expect(pop).toHaveCount(0);
  await expect(title(page)).toBeFocused();
  await title(page).click();
  await pop.getByRole('button', {name: '이 날로 기준 두기'}).click();
  await expect.poll(() => saved(page)).toEqual([cal({view: 'day', anchor: '2026-11-09'}).attrs]);
  await expect(act(page, '기준으로')).toBeHidden();
  await title(page).click();
  await pop.getByRole('button', {name: '오늘 따라가기로 두기'}).click();
  await expect.poll(() => saved(page)).toEqual([cal({view: 'day'}).attrs]);
});

test('캘린더 선택: 고른 것만 보이고 노트에는 메일 주소 꼴 id가 남지 않는다', async ({page}) => {
  await open(page, [cal({view: 'day'}), p('끝')]);
  await expect(block(page).locator('.ed-cal-row')).toHaveCount(5);
  await act(page, '달력 블록 메뉴').click();
  await page.getByRole('menuitem', {name: '캘린더 선택'}).click();
  const pop = page.getByRole('dialog', {name: '캘린더 선택'});
  await pop.getByLabel('가상 업무').uncheck();
  await pop.getByRole('button', {name: '다 됨'}).click();
  await expect(block(page).locator('.ed-cal-row')).toHaveText(['10:00가상 교육']);
  await expect(block(page).locator('.ed-cal-line')).toHaveText('캘린더 1개만 보는 중');
  const [attrs] = await saved(page);
  expect(attrs.cals).toEqual([expect.stringMatching(/^[0-9a-f]{12}$/)]);
  expect(await page.evaluate(() => JSON.stringify(window.ed.getValue()))).not.toMatch(/example\.org|가상/);
});

test('일정을 누르면 일정 화면의 창이 열리고, 일정이 바뀌면 다시 읽는다', async ({page}) => {
  await open(page, [cal(), p('끝')]);
  await block(page).getByRole('button', {name: '가상 행사'}).click();
  await expect.poll(() => page.evaluate(() => window.opened)).toEqual([['trip', 'work@example.org']]);
  await page.evaluate(() => { window.google.events = window.google.events.map(e => e.id === 'trip' ? {...e, title: '바뀐 행사'} : e); window.dispatchEvent(new CustomEvent('kptu:calendar-changed', {detail: {}})); });
  await expect(block(page).getByRole('button', {name: '바뀐 행사'})).toBeVisible();
});

test('읽기 화면: 보기·펼치기는 보는 동안만 바뀌고 ⋯·기준 두기가 없다', async ({page}) => {
  await open(page, [p('앞'), cal(), p('끝')], '&read=1');
  await expect(block(page).getByRole('button', {name: '가상 행사'})).toBeVisible();
  await expect(act(page, '달력 블록 메뉴')).toHaveCount(0);
  await act(page, '한 주').click();
  await expect(block(page).locator('.cmv-week')).toHaveCount(1);
  await title(page).click();
  await expect(page.getByRole('dialog', {name: '날짜 선택'}).locator('.ed-cal-popfoot button')).toHaveText(['오늘']);
  await page.keyboard.press('Escape');
  await page.evaluate(() => { void window.repaint(); });
  await expect(block(page).locator('.cmv-week')).toHaveCount(5);
});

for (const read of ['', '&read=1']) test(`일정이 오기 전후로 블록 높이가 그대로다(${read ? '읽기' : '편집'})`, async ({page}) => {
  await page.setViewportSize({width: 1280, height: 1600}); // 세 블록이 모두 화면에 보이게(화면 밖은 보일 때 묻는다)
  await open(page, [cal(), cal({view: 'week'}), cal({view: 'day'}), p('끝')], `&delay=700${read}`);
  const heights = () => page.locator('.ed-cal').evaluateAll(list => list.map(e => Math.round(e.getBoundingClientRect().height)));
  const first = await heights();
  await expect(block(page).locator('.ed-cal-head')).toBeVisible();
  const empty = await heights();
  await expect(block(page).getByRole('button', {name: '가상 행사'})).toBeVisible();
  await expect(block(page, 2).locator('.ed-cal-row')).toHaveCount(5);
  const full = await heights();
  expect(empty).toEqual(full);
  first.forEach((h, i) => expect(Math.abs(h - full[i])).toBeLessThanOrEqual(3));
});

test('연결 안 됨·읽기 실패는 블록 안 한 줄로 알리고, 글과 설정은 그대로다', async ({page}) => {
  await open(page, [cal(), p('끝')], '&status=off');
  await expect(block(page).locator('.ed-cal-state')).toContainText('구글 캘린더를 연결하면 일정이 여기 보여요');
  await act(page, '연결').click();
  await expect.poll(() => page.evaluate(() => window.went)).toEqual(['calendar']); // 옮긴 뒤 바로 연결을 시작하는 것은 google-link-lines.spec
  await open(page, [cal(), p('끝')], '&status=fail');
  await expect(block(page).locator('.ed-cal-state')).toContainText('일정을 읽지 못했어요');
  await page.evaluate(() => { window.google.mode = 'ok'; });
  await act(page, '다시 읽기').click();
  await expect(block(page).getByRole('button', {name: '가상 행사'})).toBeVisible();
  expect(await saved(page)).toEqual([cal().attrs]);
});

test('서버 부름: 보기를 바꿔도 읽은 달 안이면 다시 묻지 않고, 화면 밖 블록은 보일 때 묻는다', async ({page}) => {
  const asked = () => page.evaluate(() => window.asked.map(u => new URL(u, location.origin).searchParams.get('action')));
  const far = Array.from({length: 40}, (_, i) => p(`글 ${i}`));
  await open(page, [cal(), ...far, cal({view: 'day', anchor: '2027-02-10'}), p('끝')]);
  await expect(block(page).getByRole('button', {name: '가상 행사'})).toBeVisible();
  for (const name of ['한 주', '하루', '한 달']) await act(page, name).click();
  await expect(block(page).getByRole('button', {name: '가상 행사'})).toBeVisible();
  expect(await asked()).toEqual(['status', 'events']);
  await block(page, 1).scrollIntoViewIfNeeded();
  await expect.poll(asked).toEqual(['status', 'events', 'events']);
});

test('연결 안 됨: 일정은 묻지 않고 블록은 안내 한 줄 높이다', async ({page}) => {
  await open(page, [cal(), p('끝')], '&status=off');
  await expect(block(page).locator('.ed-cal-state')).toBeVisible();
  expect(await page.evaluate(() => window.asked.length)).toBe(1);
  expect(await block(page).evaluate(e => e.offsetHeight)).toBeLessThan(110);
});

test('Backspace 한 번은 고르기만, 두 번째에 지우고, 되돌리면 돌아온다. 잘라 붙여도 달력으로 남는다', async ({page}) => {
  await open(page, [p('앞글'), cal({view: 'week'}), p('끝글')]);
  const box = page.getByRole('textbox', {name: '본문'});
  await box.getByText('끝글').click(); await page.keyboard.press('Home'); await page.keyboard.press('Backspace');
  await expect(box.locator('.ed-cal.ProseMirror-selectednode')).toHaveCount(1);
  await page.keyboard.press('Control+x');
  await expect.poll(() => saved(page)).toEqual([]);
  await box.getByText('끝글').click(); await page.keyboard.press('End'); await page.keyboard.press('Control+v');
  await expect.poll(() => saved(page)).toEqual([cal({view: 'week'}).attrs]);
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  await expect.poll(() => page.evaluate(() => window.ed.getValue().doc.content.map(n => n.type))).toEqual(['paragraph', 'calendar', 'paragraph']);
});

test('접기 안에서 넣어도 맨 위 단에 놓이고, 넣기를 주지 않은 편집기에는 [달력]이 없다', async ({page}) => {
  await open(page, [{type: 'toggle', content: [p('접기'), p('안쪽')]}, p('끝')]);
  await page.getByRole('textbox', {name: '본문'}).getByText('안쪽').click(); await page.keyboard.press('End'); await page.keyboard.type(' /달력');
  await page.locator('[data-ed-slash="calendar"]').click();
  await expect.poll(() => page.evaluate(() => window.ed.getValue().doc.content.map(n => n.type))).toEqual(['toggle', 'calendar', 'paragraph']);
  // 손잡이로 끌어 접기 안에 놓아도 받지 않는다(사라지지 않고 제자리).
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await open(page, [{type: 'toggle', content: [p('접기'), p('안쪽 하나'), p('안쪽 둘')]}, cal({view: 'day'}), p('끝')]);
  await block(page).hover();
  const grip = page.locator('.ed-grip:visible').first(), from = await grip.boundingBox(), to = await page.getByText('안쪽 둘').boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2); await page.mouse.down();
  await page.mouse.move(to.x + 20, to.y + 3, {steps: 16});
  await expect(page.locator('.ed-drop-line')).toHaveAttribute('data-ed-to', '0|2'); await page.mouse.up();
  expect(await page.evaluate(() => window.ed.getValue().doc.content.map(n => [n.type, n.content?.length ?? 0]))).toEqual([['toggle', 3], ['calendar', 0], ['paragraph', 1]]);
  expect(errors).toEqual([]);
  await open(page, [p()], '&nocal=1');
  await page.getByRole('textbox', {name: '본문'}).click(); await page.keyboard.type('/달');
  await expect(page.locator('[data-ed-slash="calendar"]')).toHaveCount(0);
});
