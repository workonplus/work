// PHOTO-더하기 P7(요청 4180번 ①-7, 설계 docs/design/photo-more-features.md 7절): 사진에서 [업무 기록에 넣기…].
// 입구 셋(크게 보기 [더보기]·고르기 [메뉴]·사진 메뉴)이 같은 판을 연다. '사업 보고 | 조직 기록', ＋ 새로 쓰기 맨 위 고정, 그 무렵 줄, 다른 기록 찾기.
// 기존 사업 보고·기존 조직 기록·새 조직 기록·새 사업 보고 모두 이미 있는 올리기 길로 간다. 서버 허용이 없으면 항목이 없다. 기록·사진은 가짜.
import {test, expect} from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import {phonePhotosFixture, openPhotos} from './helpers/phone-photos-fixture.mjs';
import {OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {holdCell} from './helpers/photo-hold.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const DAY_START = '2026-10-29T15:00:00.000Z'; // 10/30 서울 0시 — 원드라이브 가짜 사진 O1(10/30 12:00 서울)의 날
const ORGS = [{id: 'o1', name: '가상지부', active: true}, {id: 'o2', name: '테스트 조직', active: true}, {id: 'o3', name: '남의 담당 조직', active: true}];
const NOTE = '11111111-1111-4111-8111-111111111111';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const json = (r, body, status = 200) => r.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});

async function start(page, width, {features = ['photo_people'], slow = 0, failFirst = false} = {}) {
  const calls = {meetingDay: 0, meetingFind: [], links: [], basket: [], library: [], failPhoto: new Set()};
  const {state} = await phonePhotosFixture(page, {before: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => json(r, [...OPERATOR_MENU_FEATURES, ...features]));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_meetings' && u.search.includes('ilike'), r => {
      const q = decodeURIComponent(new URL(r.request().url()).search); calls.meetingFind.push(q);
      return json(r, q.includes('먼 날') ? [{id: 'm9', series_name: '먼 날 가상 회의', title: '3차', meeting_at: '2026-09-01T05:00:00Z', activity_kind: null, project_id: null}] : []);
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_meetings' && u.search.includes('meeting_at=gte') && !u.search.includes('ilike'), async r => {
      const hit = decodeURIComponent(new URL(r.request().url()).search).includes(DAY_START); if (hit) calls.meetingDay++;
      if (slow) await new Promise(done => setTimeout(done, slow));
      return json(r, hit ? [{id: 'm1', series_name: '가상 회의', title: '1차', meeting_at: '2026-10-30T02:30:00Z', activity_kind: null, project_id: null},
        {id: 'm2', series_name: '가상 간담회', title: '2차', meeting_at: '2026-10-30T05:00:00Z', activity_kind: null, project_id: null}] : []);
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_suborganizations', r => json(r, ORGS));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_suborganization_assignees', r => json(r, [{organization_id: 'o1'}, {organization_id: 'o2'}]));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_record_links', r => {
      const q = decodeURIComponent(new URL(r.request().url()).search); calls.links.push(q);
      const day = q.includes(`note.occurred_at=gte.${DAY_START}`);
      const row = (id, org, at, summary) => ({id, workspace_id: 'w', summary, origin: null, note_id: NOTE, organization_id: org, project_id: null, status: 'confirmed', note: {id: NOTE, workspace_id: 'w', occurred_at: at, raw_text: '가짜 글', attachments: []}});
      return json(r, day ? [row('l1', 'o1', '2026-10-30T04:00:00Z', '가짜 요약 한 줄')] : q.includes('o2') ? [row('l2', 'o2', '2026-09-20T04:00:00Z', '지난 가짜 기록')] : []);
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', r => {
      const body = r.request().postDataJSON();
      if (body.action !== 'photo') return r.fallback();
      return calls.failPhoto.has(body.id) ? json(r, {error: 'x'}, 502) : r.fulfill({status: 200, contentType: 'image/png', body: PNG});
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/library-files' && true, r => {
      if (r.request().method() !== 'POST') return r.fallback();
      const raw = (r.request().postDataBuffer() || Buffer.alloc(0)).toString('latin1');
      if (!raw.includes('name="file"')) return r.fallback();
      calls.library.push({meeting: /name="meeting_id"\r\n\r\n([^\r]+)/.exec(raw)?.[1] || '', file: /filename="([^"]+)"/.exec(raw)?.[1] || ''});
      const n = calls.library.length;
      return json(r, {ok: true, document: {id: `00000000-0000-4000-8000-00000000000${n}`, workspace_id: 'w', meeting_id: calls.library[n - 1].meeting, title: 'new', file_name: 'new.png', mime_type: 'image/png', category: '기타', file_id: `drive-${n}`, created_at: '2026-10-06T01:00:00Z'}});
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', async r => {
      const post = r.request().postData() || (r.request().postDataBuffer() || Buffer.alloc(0)).toString('latin1');
      if (!post.includes('name="file"')) return r.fallback(); // 올리기가 아닌 부탁(글자 읽기 등)은 세지 않는다
      calls.basket.push({note: /name="note_id"\r\n\r\n([^\r]+)/.exec(post)?.[1] || '', file: /filename="([^"]+)"/.exec(post)?.[1] || ''});
      if (failFirst && calls.basket.length === 1) return json(r, {error: '가짜 실패'}, 500);
      const n = calls.basket.length;
      return json(r, {ok: true, note_id: NOTE, attachments: Array.from({length: n}, (_, i) => ({drive_file_id: `F${i + 1}`, name: `f${i + 1}.jpg`, mime_type: 'image/jpeg', size: 10})), added: [`F${n}`]});
    });
  }});
  await openPhotos(page, width);
  return {state, calls};
}
const root = page => page.locator('#photosRoot'), viewer = page => page.locator('[data-diary-viewer]');
const cell = (page, id) => page.locator(`#photosRoot [data-photos-id="${id}"]`);
const sheet = page => page.locator('#photoRecordSheet'), rows = page => sheet(page).locator('[data-ptr-row] b');
const notice = page => page.locator('.kptu-notice:visible');
const ITEM = '업무 기록에 넣기…';
const openFromViewer = async page => { await viewer(page).locator('[data-strip-act="more"]').click(); await page.locator('#photoBarMenu').getByRole('button', {name: ITEM, exact: true}).click(); await expect(sheet(page)).toBeVisible(); };
const selectTwo = async (page, a, b) => { await holdCell(page, cell(page, a)); await cell(page, b).click(); await expect(page.locator('[data-photos-sel-count]')).toHaveText('2개 선택됨'); };
const openFromBar = async page => { await page.locator('[data-photos-act-more]').click(); await page.locator('#photoBarMenu').getByRole('button', {name: ITEM, exact: true}).click(); await expect(sheet(page)).toBeVisible(); };
const side = (page, name) => sheet(page).getByRole('button', {name, exact: true});

const newLine = page => sheet(page).locator('[data-ptr-new]');
const kindSheet = page => page.locator('#reportKindSheet');

test.describe('PC 1280', () => {
  test.use({viewport: {width: 1280, height: 860}, timezoneId: 'Asia/Seoul'});
  test('크게 보기 [더보기] → 그 무렵 사업 보고(가까운 순) → 묻기 [취소]·[넣기] → 기존 보고 올리기 길, 보던 사진 그대로', async ({page}) => {
    const {calls, state} = await start(page, 1280);
    await root(page).locator('[data-photos-open]').first().click();
    await openFromViewer(page);
    await expect(sheet(page).locator('.ptr-head b')).toHaveText('사진 1장 넣기');
    await expect(side(page, '사업 보고')).toHaveAttribute('aria-pressed', 'true');
    await expect(rows(page)).toHaveText(['11:30 · 가상 회의', '14:00 · 가상 간담회']); // 사진 12:00 — 가까운 순
    await rows(page).first().click();
    await expect(sheet(page).locator('.ptr-ask')).toHaveText('사진 1장을 이 보고에 넣을까요?');
    await sheet(page).getByRole('button', {name: '취소', exact: true}).click();
    await expect(rows(page)).toHaveCount(2);
    expect(calls.library).toEqual([]); // 묻기에서 취소하면 아무것도 올리지 않는다
    await rows(page).first().click();
    await sheet(page).getByRole('button', {name: '넣기', exact: true}).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(notice(page).filter({hasText: '사업 보고에 사진 1장을 넣는 중이에요'})).toBeVisible();
    await expect.poll(() => calls.library).toEqual([{meeting: 'm1', file: 'a.jpg'}]);
    await expect(viewer(page).locator('[data-diary-viewer-count]')).toHaveText('1 / 3'); // 보던 사진 그대로
    expect(calls.basket).toEqual([]);
    expect(state.errors).toEqual([]);
  });

  test('고르기 [메뉴] 두 장 → 조직 기록: 내 담당조직의 그 무렵 기록만 → [넣기] → 그 기록의 첨부 길로 두 장, 고르기 풀림', async ({page}) => {
    const {calls, state} = await start(page, 1280);
    await selectTwo(page, 'O1', 'O2');
    await openFromBar(page);
    await expect(sheet(page).locator('.ptr-head b')).toHaveText('사진 2장 넣기');
    await side(page, '조직 기록').click();
    await expect(newLine(page)).toHaveText('＋ 새 조직 기록 쓰기');
    await expect(rows(page)).toHaveText(['10.30 · 가상지부']); // 두 날 사진이라 날짜로
    await expect(sheet(page).locator('[data-ptr-row] span span')).toHaveText('가짜 요약 한 줄');
    expect(calls.links.filter(q => q.includes('note.occurred_at')).every(q => q.includes('organization_id=in.(o1,o2)'))).toBe(true); // 남의 담당 조직은 묻지 않는다
    await rows(page).first().click();
    await expect(sheet(page).locator('.ptr-ask')).toHaveText('사진 2장을 이 기록에 넣을까요?');
    await sheet(page).getByRole('button', {name: '넣기', exact: true}).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect.poll(() => calls.basket.map(c => c.note)).toEqual([NOTE, NOTE]);
    expect(calls.basket.map(c => c.file).sort()).toEqual(['a.jpg', 'b.jpg']);
    await expect(page.locator('[data-photos-sel-count]')).toBeHidden(); // 다 줄에 세웠으면 고르기를 푼다
    expect(calls.library).toEqual([]);
    expect(state.errors).toEqual([]);
  });

  test('새 조직 기록: 내 담당조직만 고르기 → 글 한 칸 → [넣기] → 새 기록 올리기 길(기록 번호 없이 첫 장)', async ({page}) => {
    const {calls} = await start(page, 1280);
    await root(page).locator('[data-photos-open]').first().click();
    await openFromViewer(page);
    await side(page, '조직 기록').click();
    await newLine(page).click();
    await expect(sheet(page).locator('[data-ptr-org] b')).toHaveText(['가상지부', '테스트 조직']);
    await sheet(page).getByRole('button', {name: '취소', exact: true}).click();
    await expect(newLine(page)).toBeVisible();
    await newLine(page).click();
    await sheet(page).locator('[data-ptr-org="o2"]').click();
    await expect(sheet(page).locator('.ptr-ask')).toHaveText('테스트 조직 · 사진 1장');
    await sheet(page).getByRole('button', {name: '넣기', exact: true}).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect.poll(() => calls.basket.length).toBe(1);
    expect(calls.basket[0]).toEqual({note: '', file: 'a.jpg'});
  });

  test('새 조직 기록에서 한 장만 못 받으면 [다시]는 새 기록을 또 만들지 않고 방금 만든 기록에 더한다', async ({page}) => {
    const {calls, state} = await start(page, 1280);
    calls.failPhoto.add('O2');
    await selectTwo(page, 'O1', 'O2');
    await openFromBar(page);
    await side(page, '조직 기록').click();
    await newLine(page).click();
    await sheet(page).locator('[data-ptr-org="o2"]').click();
    await sheet(page).getByRole('button', {name: '넣기', exact: true}).click();
    await expect(notice(page).filter({hasText: '사진 1장을 받지 못했어요'})).toBeVisible();
    await expect.poll(() => calls.basket).toEqual([{note: '', file: 'a.jpg'}]);
    await expect(page.locator('[data-photos-sel-count]')).toHaveText('2개 선택됨');
    calls.failPhoto.clear();
    await notice(page).getByRole('button', {name: '다시', exact: true}).click();
    await expect.poll(() => calls.basket).toEqual([{note: '', file: 'a.jpg'}, {note: NOTE, file: 'b.jpg'}]);
    expect(state.errors).toEqual([]);
  });

  test('다른 기록 찾기: 사업 보고는 이름으로(날짜 줄), 조직 기록은 조직 이름으로 — 지우면 그 무렵 줄로', async ({page}) => {
    const {calls} = await start(page, 1280);
    await root(page).locator('[data-photos-open]').first().click();
    await openFromViewer(page);
    const find = sheet(page).locator('[data-ptr-find]');
    await find.fill('먼 날');
    await expect(rows(page)).toHaveText(['9.1 · 먼 날 가상 회의']);
    expect(calls.meetingFind.at(-1)).toContain('or=(title.ilike.*먼 날*,series_name.ilike.*먼 날*)');
    expect(calls.meetingFind.at(-1)).toContain('workspace_id=eq.w');
    await find.fill('없는(,*이름');
    await expect(sheet(page).locator('[data-ptr-list]')).toContainText('찾는 기록 없음');
    expect(calls.meetingFind.at(-1)).toContain('ilike.*없는 이름*'); // 거르기 식을 깨는 글자는 뺀다
    await find.fill('');
    await expect(rows(page)).toHaveText(['11:30 · 가상 회의', '14:00 · 가상 간담회']);
    await side(page, '조직 기록').click();
    await expect(sheet(page).locator('[data-ptr-find]')).toHaveValue('');
    await sheet(page).locator('[data-ptr-find]').fill('테스트');
    await expect(rows(page)).toHaveText(['9.20 · 테스트 조직']);
  });

  test('새 사업 보고: 칸 고르기 → 쓰기 창이 사진이 붙은 채(찍은 시각) 열린다 · 크게 보기는 닫힌다', async ({page}) => {
    const {calls} = await start(page, 1280);
    await root(page).locator('[data-photos-open]').first().click();
    await openFromViewer(page);
    await newLine(page).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(kindSheet(page)).toBeVisible();
    await kindSheet(page).locator('[data-sheet-value]').first().click();
    await expect(page.locator('#meetingModal')).toBeVisible();
    await expect(page.locator('#meetingAt')).toHaveValue('2026-10-30T12:00');
    await expect(page.locator('#meetingSelectedPhotos .act-photo-local')).toHaveCount(1);
    await expect(viewer(page)).toHaveCount(0);
    expect(calls.library).toEqual([]); // 저장 전에는 올리지 않는다
  });

  test('사진 메뉴(우클릭)에도 같은 항목 · 못 받은 사진은 [다시]로 그 사진만', async ({page}) => {
    const {calls} = await start(page, 1280);
    calls.failPhoto.add('O1');
    await cell(page, 'O1').click({button: 'right'});
    const menu = page.locator('#photosPhotoMenu'); await expect(menu).toBeVisible();
    await menu.getByRole('button', {name: ITEM, exact: true}).click();
    await expect(sheet(page)).toBeVisible();
    await rows(page).first().click();
    await sheet(page).getByRole('button', {name: '넣기', exact: true}).click();
    await expect(notice(page).filter({hasText: '사진 1장을 받지 못했어요'})).toBeVisible();
    expect(calls.library).toEqual([]);
    await expect(page.locator('[data-photos-sel-count]')).toHaveText('1개 선택됨'); // 못 넣었으면 고른 채
    calls.failPhoto.clear();
    await notice(page).getByRole('button', {name: '다시', exact: true}).click();
    await expect.poll(() => calls.library).toEqual([{meeting: 'm1', file: 'a.jpg'}]);
  });

  test('서버 허용이 없는 작업공간: 세 입구 어디에도 항목이 없고 그날 기록을 읽지 않는다', async ({page}) => {
    asUser(page); // 시험 계정은 기본이 전체 기능이라, 없는 계정은 따로 밝힌다
    const {calls} = await start(page, 1280, {features: []});
    await cell(page, 'O1').click({button: 'right'});
    const menu = page.locator('#photosPhotoMenu'); await expect(menu).toBeVisible();
    await expect(menu.getByRole('button', {name: ITEM})).toHaveCount(0);
    await page.keyboard.press('Escape');
    await selectTwo(page, 'O1', 'O2');
    await page.locator('[data-photos-act-more]').click();
    await expect(page.locator('#photoBarMenu')).toBeVisible();
    await expect(page.locator('#photoBarMenu').getByRole('button', {name: ITEM})).toHaveCount(0);
    await page.keyboard.press('Escape'); await expect(page.locator('#photoBarMenu')).toBeHidden();
    await page.keyboard.press('Escape'); await expect(page.locator('[data-photos-sel-count]')).toBeHidden(); // 고르기가 끝난 뒤에야 누르면 크게 보기가 열린다
    await cell(page, 'O1').click();
    await viewer(page).locator('[data-strip-act="more"]').click();
    await expect(page.locator('#photoBarMenu').getByRole('button', {name: '정보', exact: true})).toBeVisible();
    await expect(page.locator('#photoBarMenu').getByRole('button', {name: ITEM})).toHaveCount(0);
    expect(calls.meetingDay).toBe(0);
  });
});

test.describe('폰 412', () => {
  test.use({viewport: {width: 412, height: 860}, timezoneId: 'Asia/Seoul', hasTouch: true});
  test('판은 하단바 위에서 끝나고 가로로 넘치지 않는다 · ＋ 새로 쓰기 줄은 목록이 늦게 와도 제자리 · 뒤로가기는 판만 닫는다', async ({page}) => {
    await start(page, 412, {slow: 1500});
    await root(page).locator('[data-photos-open]').first().click();
    await openFromViewer(page);
    await sheet(page).evaluate(el => Promise.all(el.getAnimations().map(a => a.finished.catch(() => null)))); // 판이 올라오는 움직임이 끝난 뒤 잰다
    await expect(rows(page)).toHaveCount(0); // 아직 목록이 오기 전
    const y0 = (await newLine(page).boundingBox()).y;
    await expect(rows(page)).toHaveCount(2);
    expect((await newLine(page).boundingBox()).y).toBe(y0); // 늦게 온 목록이 위 줄을 밀지 않는다
    const box = await sheet(page).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(412);
    expect(box.y + box.height).toBeLessThanOrEqual(860);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await rows(page).first().click();
    const put = await sheet(page).getByRole('button', {name: '넣기', exact: true}).boundingBox();
    expect(put.y + put.height).toBeLessThanOrEqual(box.y + box.height); // [넣기]가 판 안에 보인다
    if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/record-412.png`});
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
    await expect(viewer(page).locator('[data-diary-viewer-count]')).toHaveText('1 / 3'); // 크게 보기는 그대로
  });
});
