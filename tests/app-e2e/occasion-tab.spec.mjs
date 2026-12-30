import { test, expect } from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import { openOccasions, SEED, U, FULL, man, occ } from './helpers/occasion-server.mjs';
import { OPERATOR_MENU_FEATURES } from './helpers/home-entry.mjs';

// OCCASIONS(설계 docs/design/occasions.md, 결정 docs/design/approved/occasions.md): 생활 › 경조사 칸.
// 가짜 서버·가짜 이름만. 시계 2026-10-06(화) 10:00 KST. 전체 기능 작업공간(생활 + full_app)에서만 칸이 있다.
test.use({ hasTouch: true });
const view = page => page.evaluate(() => window.KPTURouter?.current);
const home = page => page.locator('#occasionsView .occ-home');
const layer = page => page.locator('#occasionLayer');
const over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const notice = page => page.locator('.kptu-notice, [data-small-notice], .small-notice').first();
const row = (page, name) => home(page).locator('[data-occ="open"]', { hasText: name });
const WEDDING = '한가람 ♥ 서다온 결혼합니다\n\n신랑 한가람 · 신부 서다온\n2027년 3월 13일 토요일 낮 12시 30분\n장소: 가상웨딩홀 3층 그랜드홀\n\n마음 전하실 곳\n신랑측 가상은행 123-456-789012 한가람\n신부측 가상뱅크 3333-01-1234567 서다온\n연락처 010-0000-0000';
const EV12 = { ev12: { start: '2026-10-09T03:30:00.000Z', allDay: false, location: '가상웨딩홀 2층 가람홀' } };
const sent = srv => JSON.stringify([srv.writes(), srv.state.cal]);

test('폰 412: [생활] 하위 탭에 [경조사], 열면 다가오는 것이 먼저, 묶음 셋, 넘침 없음', async ({ page }) => {
  const { srv, errors } = await openOccasions(page, { ...SEED(), events: EV12 });
  await expect.poll(() => view(page)).toBe('occasions');
  await expect(page.locator('#occasionsView > [data-menu-sub-tabs] button')).toHaveText(['습관', '옷장', '식물', '일기', '휴식', '경조사', '준비', '공부']);
  await expect(home(page).locator('[data-occ="view"]')).toHaveText(['다가오는 것', '사람', '합계']);
  await expect(home(page).locator('[data-occ="view"][aria-pressed="true"]')).toHaveText('다가오는 것');
  await expect(home(page).locator('.occ-gh')).toHaveText(['7일 안', '한 달 안', '그 뒤', /지난 것 3건/]);
  await expect(home(page).locator('[data-occ="open"]')).toHaveCount(4);
  await expect(row(page, '윤새벽')).toContainText('부고'); await expect(row(page, '윤새벽')).toContainText('1일 뒤');
  await expect(row(page, '윤새벽').locator('.occ-soon')).toHaveCount(1);
  await expect(row(page, '민들레')).toContainText('음력 9/15');
  // 넣는 길은 하나, 줄 끝 ⋯ 없음, 보내기·송금 글자 없음
  await expect(home(page).locator('[data-occ="add"]')).toHaveCount(1);
  await expect(home(page).getByText('⋯')).toHaveCount(0);
  await expect(home(page)).not.toContainText(/보내기|송금|이체|계좌/);
  await home(page).locator('[data-occ="past"]').click();
  await expect(home(page).locator('[data-occ="open"]')).toHaveCount(7);
  await expect(row(page, '서다온')).toContainText('10만 원'); await expect(row(page, '나')).toContainText('15만 원');
  expect(await over(page)).toBeLessThanOrEqual(0);
  expect(srv.writes()).toEqual([]);
  expect(errors).toEqual([]);
});

test('전체 기능 키가 없는 작업공간: 메뉴에 [경조사]가 없고 주소로 와도 홈, 표를 부르지 않는다', async ({ page }) => {
  asUser(page); // 시험 계정은 기본이 전체 기능이라, 없는 계정은 따로 밝힌다
  const { srv } = await openOccasions(page, { ...SEED(), features: OPERATOR_MENU_FEATURES.filter(f => f !== 'calls') });
  await expect.poll(() => view(page)).toBe('home');
  expect(srv.state.calls).toEqual([]);
  await expect(page.locator('#occasionsView .occ-home')).toHaveCount(0);
  expect(await page.evaluate(() => [...document.querySelectorAll('[data-view="occasions"], [data-goto="occasions"]')].filter(el => el.getClientRects().length).length)).toBe(0);
  expect(FULL).toContain('full_app');
});

test('표가 아직 없거나 서버가 거절하면 아무것도 그리지 않고 홈으로', async ({ page }) => {
  await openOccasions(page, { noTable: true });
  // 홈 화면 프로그램을 받은 뒤에 옮겨진다(처음 여는 주소라 홈을 아직 받지 않았다) — 화면 열기와 같은 기다림 값.
  await expect.poll(() => view(page), { timeout: 20000 }).toBe('home');
  await expect(page.locator('#occasionsView .occ')).toHaveCount(0);
});

test('폰 412: 처음 쓰는 사람 — 한 줄 빈 화면, 새 경조사 겹은 하단바 위, 뒤로가기는 한 겹', async ({ page }) => {
  const { errors } = await openOccasions(page, {});
  await expect(home(page).locator('[data-wait-empty]')).toHaveText('경조사가 없어요');
  await home(page).locator('[data-occ="add"]').click();
  await expect(layer(page)).toBeVisible();
  await expect(layer(page).locator('.occ-layer-title')).toHaveText('새 경조사');
  await expect(layer(page).locator('[data-occ="save"]')).toBeDisabled();
  const geo = await page.evaluate(() => { const l = document.getElementById('occasionLayer').getBoundingClientRect(), b = document.querySelector('#appView .mobile-tabs').getBoundingClientRect(); return { gap: b.top - l.bottom, top: l.top, w: l.width - innerWidth }; });
  expect(geo.gap).toBeGreaterThanOrEqual(-1); expect(geo.top).toBe(0); expect(geo.w).toBe(0);
  const name = layer(page).locator('#occName');
  await name.pressSequentially('가짜 사람');
  await expect(name).toBeFocused(); await expect(name).toHaveValue('가짜 사람');
  await expect(layer(page).locator('[data-occ="save"]')).toBeDisabled();
  await layer(page).locator('#occDate').fill('2026-12-01');
  await expect(layer(page).locator('[data-occ="save"]')).toBeEnabled();
  expect(await over(page)).toBeLessThanOrEqual(0);
  await page.goBack();
  await expect(layer(page)).toBeHidden();
  await expect.poll(() => view(page)).toBe('occasions');
  expect(errors).toEqual([]);
});

test('청첩장 글 붙여 넣기: [채우기]는 칸만 채우고 저장하지 않는다 → [저장] 뒤에도 계좌·전화·붙인 글은 서버로 가지 않는다', async ({ page }) => {
  const { srv, errors } = await openOccasions(page, SEED());
  await home(page).locator('[data-occ="add"]').click();
  await expect(layer(page).locator('[data-occ="fill"]')).toBeDisabled();
  await layer(page).locator('#occPaste').fill(WEDDING);
  await layer(page).locator('[data-occ="fill"]').click();
  await expect(layer(page).locator('[data-occ-note]')).toHaveText('읽은 칸을 확인해 주세요 · 계좌번호 2곳은 넣지 않았어요');
  await expect(layer(page).locator('[data-occ="f-kind"][aria-pressed="true"]')).toHaveText('결혼');
  await expect(layer(page).locator('#occName')).toHaveValue('한가람');
  await expect(layer(page).locator('[data-occ="f-name"]')).toHaveText(['한가람', '서다온']);
  await expect(layer(page).locator('#occDate')).toHaveValue('2027-03-13');
  await expect(layer(page).locator('#occTime')).toHaveValue('12:30');
  await expect(layer(page).locator('#occFPlace')).toHaveValue('가상웨딩홀 3층 그랜드홀');
  await expect(layer(page).locator('[data-occ-past]')).toContainText('지난번 받은 돈 10만 원');
  // 읽기 = 칸 채우기까지: 아직 아무것도 보내지 않았다
  expect(srv.writes()).toEqual([]); expect(srv.state.cal.filter(c => c.action !== 'event')).toEqual([]);
  // 아는 쪽을 고르고, 손으로 계좌를 적어도 저장 전에 지운다
  await layer(page).locator('[data-occ="f-name"]', { hasText: '서다온' }).click();
  await layer(page).locator('#occFMemo').fill('축의 가상은행 110.222.333444');
  await layer(page).locator('[data-occ="f-quick"][data-v="100000"]').click();
  await expect(layer(page).locator('#occFOut')).toHaveValue('100000');
  await layer(page).locator('[data-occ="save"]').click();
  await expect(notice(page)).toContainText('서다온 결혼 저장 · 일정에 넣음 · 계좌번호는 뺌');
  await expect(layer(page)).toBeHidden();
  const w = srv.writes();
  expect(w.map(c => `${c.method} ${c.name}`)).toEqual(['POST occasions', 'POST money', 'PATCH occasions']);
  expect(w[0].body).toMatchObject({ person_id: U(2), whose: 'theirs', kind: 'wedding', on_date: '2027-03-13', at_time: '12:30', place: '가상웨딩홀 3층 그랜드홀', memo: '축의 가상은행' });
  expect(Object.keys(w[0].body).sort()).toEqual(['alerts', 'at_time', 'id', 'kind', 'lunar_day', 'lunar_month', 'memo', 'on_date', 'person_id', 'place', 'whose', 'workspace_id', 'yearly']);
  expect(w[1].body).toMatchObject({ dir: 'out', amount: 100000, person_id: U(2) });
  const made = srv.state.cal.find(c => c.action === 'create-event');
  expect(made).toEqual({ action: 'create-event', calendar_id: 'primary', title: '서다온 결혼', memo: '', location: '가상웨딩홀 3층 그랜드홀', all_day: false, start_iso: '2027-03-13T03:30:00.000Z', end_iso: '2027-03-13T04:30:00.000Z' });
  expect(w[2].body).toMatchObject({ cal_id: 'primary', rev: 2 }); expect(w[2].body.event_id).toBeTruthy();
  expect(sent(srv)).not.toMatch(/789012|1234567|333444|010-0000|마음 전하실|결혼합니다/);
  // [되돌리기] = 휴지통 + 일정도 지움(DELETE가 아니라 휴지통 표시)
  await page.getByRole('button', { name: '되돌리기' }).click();
  await expect.poll(() => srv.state.cal.some(c => c.action === 'delete-event')).toBe(true);
  const back = srv.writes().at(-1);
  expect(back.method).toBe('PATCH'); expect(back.body.deleted_at).toBeTruthy(); expect(Object.keys(back.body).sort()).toEqual(['deleted_at', 'rev']); // 일정 번호는 남겨 두어 휴지통에서 되살릴 때 일정도 다시 만든다
  expect(srv.writes().some(c => c.method === 'DELETE')).toBe(false);
  await expect(home(page).locator('[data-occ="open"]', { hasText: '서다온' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('한 건: 칸을 그 자리에서 고침(판 번호 조건) — 메모의 계좌는 빼고, 날짜를 바꾸면 구글 일정도 옮김', async ({ page }) => {
  const { srv, errors } = await openOccasions(page, { ...SEED(), events: EV12 });
  await row(page, '한가람').click();
  await expect(layer(page).locator('.occ-layer-title')).toContainText('한가람');
  await expect(layer(page).locator('[data-occ-live="when"]')).toHaveText('2026. 10. 9. (금) 12:30 · 3일 뒤');
  await expect(layer(page).locator('.occ-past')).toContainText('지난번 받은 돈 10만 원 · 2025-05 내 결혼식');
  await expect(layer(page).locator('[data-occ-link]')).toHaveAttribute('href', 'https://calendar.example/ev12');
  await expect(layer(page).getByText('⋯')).toHaveCount(0);
  const memo = layer(page).locator('#occMemo');
  await memo.fill('화환 보내기로 · 가상은행 123 456 789012'); await memo.blur();
  await expect(notice(page)).toContainText('계좌번호는 빼고 저장했어요');
  await expect(memo).toHaveValue('화환 보내기로 · 가상은행');
  await expect.poll(() => srv.writes().length).toBe(1);
  expect(srv.writes()[0]).toMatchObject({ method: 'PATCH', name: 'occasions', body: { memo: '화환 보내기로 · 가상은행', rev: 2 } });
  expect(srv.writes()[0].query).toContain('rev=eq.1');
  // 낸 돈: 숫자 칸 바로(했음 단추 없음)
  await layer(page).locator('[data-occ="quick"][data-v="50000"]').click();
  await expect.poll(() => srv.state.money.find(m => m.occasion_id === U(12))?.amount).toBe(50000);
  await expect(row(page, '한가람')).toContainText('5만 원');
  // 날짜 바꾸기 → 일정도 옮김 + [되돌리기]
  await layer(page).locator('.occ-date').fill('2026-10-10');
  await expect(notice(page)).toContainText('구글 일정도 옮겼어요');
  const moved = srv.state.cal.find(c => c.action === 'update-event');
  expect(moved).toMatchObject({ event_id: 'ev12', calendar_id: 'primary', title: '한가람 결혼', memo: '', start_iso: '2026-10-10T03:30:00.000Z' });
  await expect(layer(page).locator('[data-occ-live="when"]')).toHaveText('2026. 10. 10. (토) 12:30 · 4일 뒤');
  expect(sent(srv)).not.toMatch(/789012/);
  expect(JSON.stringify(srv.state.cal)).not.toMatch(/화환|5만|50000/);
  expect(errors).toEqual([]);
});

test('다른 기기가 먼저 고쳤으면 덮어쓰지 않고 새로 읽되, 내 글은 칸에 남기고 [내 글로 저장]·[취소]로 정한다', async ({ page }) => {
  const { srv } = await openOccasions(page, SEED());
  await row(page, '강하늘').click();
  srv.state.occasions.find(o => o.id === U(14)).rev = 5; srv.state.occasions.find(o => o.id === U(14)).place = '다른 기기가 고친 곳';
  const place = layer(page).locator('#occPlace');
  await place.fill('내가 고친 곳'); await place.blur();
  await expect(notice(page)).toContainText('다른 곳에서 먼저 수정했어요');
  expect(srv.state.occasions.find(o => o.id === U(14)).place).toBe('다른 기기가 고친 곳');
  await expect(place).toHaveValue('내가 고친 곳');
  await expect(layer(page).locator('.occ-keep')).toContainText('저장 안 됨 · 다른 곳에서 수정함: 다른 기기가 고친 곳');
  // 닫았다 다시 열어도 남아 있고, 저절로 보내지 않는다
  await page.goBack(); await row(page, '강하늘').click();
  await expect(place).toHaveValue('내가 고친 곳');
  expect(srv.state.occasions.find(o => o.id === U(14)).place).toBe('다른 기기가 고친 곳');
  await layer(page).getByRole('button', { name: '내 글로 저장' }).click();
  await expect.poll(() => srv.state.occasions.find(o => o.id === U(14)).place).toBe('내가 고친 곳');
  await expect(layer(page).locator('.occ-keep')).toHaveCount(0);
  // [취소] = 서버 값으로
  srv.state.occasions.find(o => o.id === U(14)).rev += 3; srv.state.occasions.find(o => o.id === U(14)).place = '또 고친 곳';
  await place.fill('버릴 글'); await place.blur();
  await layer(page).getByRole('button', { name: '취소' }).click();
  await expect(place).toHaveValue('또 고친 곳');
});

test('한 건을 열 때 구글 일정과 다르면 일정에 맞춘다, 일정이 지워졌으면 [일정에 넣기]', async ({ page }) => {
  const seed = SEED(); seed.occasions.find(o => o.id === U(14)).cal_id = 'primary'; seed.occasions.find(o => o.id === U(14)).event_id = 'gone';
  const { srv } = await openOccasions(page, { ...seed, events: { ev12: { start: '2026-10-11T05:00:00.000Z', allDay: false, location: '가상컨벤션 3층' } } });
  await row(page, '한가람').click();
  await expect(notice(page)).toContainText('구글 일정에 맞췄어요');
  await expect(layer(page).locator('[data-occ-live="when"]')).toHaveText('2026. 10. 11. (일) 14:00 · 5일 뒤');
  await expect(layer(page).locator('#occPlace')).toHaveValue('가상컨벤션 3층');
  expect(srv.writes()[0].body).toMatchObject({ on_date: '2026-10-11', at_time: '14:00', place: '가상컨벤션 3층' });
  await page.goBack();
  await row(page, '강하늘').click();
  await expect(layer(page).locator('[data-occ="cal-add"]')).toBeVisible();
  await expect(layer(page).locator('[data-occ-cal]')).toContainText('일정에 없음');
  await expect.poll(() => srv.state.occasions.find(o => o.id === U(14)).event_id).toBeNull(); // 화면 글 뒤에 가는 저장을 기다린다
  await layer(page).locator('[data-occ="cal-add"]').click();
  await expect(layer(page).locator('[data-occ-cal]')).toContainText('구글 일정에 있음');
  expect(srv.state.cal.filter(c => c.action === 'create-event')).toHaveLength(1);
});

test('삭제 = 휴지통 + [되돌리기]: 이어 둔 일정도 지우고 되돌리면 한 번만 다시 만든다', async ({ page }) => {
  const { srv, errors } = await openOccasions(page, { ...SEED(), events: EV12 });
  await row(page, '한가람').click();
  await layer(page).locator('[data-occ="delete"]').click();
  await expect(notice(page)).toContainText('한가람 결혼 삭제 · 구글 일정도 삭제');
  await expect(layer(page)).toBeHidden();
  await expect(row(page, '한가람')).toHaveCount(0);
  expect(srv.writes().map(c => c.method)).toEqual(['PATCH']);
  expect(srv.state.occasions.find(o => o.id === U(12)).deleted_at).toBeTruthy();
  await expect.poll(() => srv.state.cal.filter(c => c.action === 'delete-event').length).toBe(1);
  await page.getByRole('button', { name: '되돌리기' }).click();
  await expect(row(page, '한가람')).toHaveCount(1);
  await expect.poll(() => srv.state.cal.filter(c => c.action === 'create-event').length).toBe(1);
  await expect.poll(() => srv.state.occasions.find(o => o.id === U(12)).event_id).toBe(Object.keys(srv.state.events)[0]);
  expect(srv.state.occasions.find(o => o.id === U(12)).deleted_at).toBeNull();
  expect(srv.writes().some(c => c.method === 'DELETE')).toBe(false);
  expect(errors).toEqual([]);
});

test('저장이 실패하면 목록은 되돌리고 알리며, 쓴 글은 칸에 남아 [다시 시도]로 저장한다', async ({ page }) => {
  const { srv } = await openOccasions(page, SEED());
  await row(page, '강하늘').click();
  srv.state.fail.add('PATCH occasions');
  const place = layer(page).locator('#occPlace');
  await place.fill('가짜 새 장소'); await place.blur();
  await expect(notice(page)).toContainText('저장하지 못했어요');
  await expect(place).toHaveValue('가짜 새 장소');
  await expect(row(page, '강하늘')).toContainText('가상동 12번길 빵집');
  await layer(page).getByRole('button', { name: '다시 시도' }).click();
  await expect.poll(() => srv.state.occasions.find(o => o.id === U(14)).place).toBe('가짜 새 장소');
  await expect(row(page, '강하늘')).toContainText('가짜 새 장소');
  await expect(layer(page).locator('.occ-keep')).toHaveCount(0);
});

test('새 경조사 저장이 실패해도 적은 것을 잃지 않는다 · 금액만 실패하면 저장된 경조사는 화면에 남는다(두 건이 되지 않게)', async ({ page }) => {
  const { srv, errors } = await openOccasions(page, {});
  await home(page).locator('[data-occ="add"]').click();
  await layer(page).locator('#occName').fill('가짜 사람');
  await layer(page).locator('#occDate').fill('2026-12-01');
  await layer(page).locator('#occFPlace').fill('가짜 장소');
  await layer(page).locator('#occFMemo').fill('가짜 메모 한 줄');
  srv.state.fail.add('POST occasions');
  await layer(page).locator('[data-occ="save"]').click();
  await expect(notice(page)).toContainText('저장하지 못했어요');
  // 쓰던 칸이 그대로 다시 열린다
  await expect(layer(page).locator('.occ-layer-title')).toHaveText('새 경조사');
  await expect(layer(page).locator('#occName')).toHaveValue('가짜 사람');
  await expect(layer(page).locator('#occDate')).toHaveValue('2026-12-01');
  await expect(layer(page).locator('#occFPlace')).toHaveValue('가짜 장소');
  await expect(layer(page).locator('#occFMemo')).toHaveValue('가짜 메모 한 줄');
  expect(srv.state.occasions).toHaveLength(0);
  // 다시 누르면 저장 — 사람 줄은 앞에서 만든 한 줄을 그대로 쓴다
  await layer(page).locator('[data-occ="save"]').click();
  await expect.poll(() => srv.state.occasions.length).toBe(1);
  expect(srv.state.people).toHaveLength(1);
  await expect(layer(page)).toBeHidden();
  await expect(row(page, '가짜 사람')).toHaveCount(1);
  // 금액만 실패: 경조사는 서버에 들어갔으니 화면에도 남기고, 쓰던 칸을 다시 열지 않는다
  await home(page).locator('[data-occ="add"]').click();
  await layer(page).locator('#occName').fill('가짜 둘째');
  await layer(page).locator('#occDate').fill('2026-12-05');
  await layer(page).locator('#occFOut').fill('50000');
  srv.state.fail.add('POST money');
  await layer(page).locator('[data-occ="save"]').click();
  await expect(notice(page)).toContainText('경조사는 저장했어요 · 금액은 저장하지 못했어요');
  await expect(layer(page)).toBeHidden();
  await expect(row(page, '가짜 둘째')).toHaveCount(1);
  expect(srv.state.occasions).toHaveLength(2);
  expect(srv.state.money).toHaveLength(0);
  expect(errors).toEqual([]);
});

test('내 경조사: 받은 돈을 사람별로 적으면 그 사람의 지난 기록이 된다 · 사람 보기 · 합계', async ({ page }) => {
  const { srv, errors } = await openOccasions(page, SEED());
  await home(page).locator('[data-occ="past"]').click();
  await row(page, '나').click();
  await expect(layer(page).locator('[data-occ-live="gifts"]')).toHaveText('받은 돈 15만 원 · 2명');
  await layer(page).locator('#occGiftName').fill('표나루 010-0000-0000');
  await layer(page).locator('#occGiftAmt').fill('70000');
  await layer(page).locator('[data-occ="gift-add"]').click();
  await expect(layer(page).locator('[data-occ-live="gifts"]')).toHaveText('받은 돈 22만 원 · 3명');
  const w = srv.writes();
  expect(w.map(c => `${c.method} ${c.name}`)).toEqual(['POST people', 'POST money']);
  expect(w[0].body.name).toBe('표나루'); expect(w[1].body).toMatchObject({ dir: 'in', amount: 70000, occasion_id: U(16) });
  await page.goBack();
  await home(page).locator('[data-occ="view"][data-v="people"]').click();
  await expect(home(page).locator('[data-occ="person"]')).toHaveCount(6);
  const p = home(page).locator('[data-occ="person"]', { hasText: '표나루' });
  await expect(p).toContainText('받은 돈 7만 원');
  await p.click();
  await expect(layer(page).locator('.occ-layer-title')).toHaveText('표나루');
  await expect(layer(page).locator('.occ-rec')).toContainText('2025-05 내 결혼식받은 돈'); await expect(layer(page).locator('.occ-rec .occ-read-amt')).toHaveText('70,000원');
  const rel = layer(page).locator('#occRel');
  await rel.fill('가짜 동네'); await rel.blur();
  await expect.poll(() => srv.state.people.find(x => x.name === '표나루').relation).toBe('가짜 동네');
  await page.goBack();
  await home(page).locator('[data-occ="view"][data-v="sum"]').click();
  await expect(home(page).locator('.occ-yr b')).toHaveText('2026');
  await expect(home(page).locator('.occ-sumt')).toContainText('10만 원');
  await home(page).locator('[data-occ="year"][data-v="-1"]').click();
  await expect(home(page).locator('.occ-sumt')).toContainText('22만 원');
  expect(await over(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('음력 생일: 월·일 두 칸 + 바뀐 양력 날짜, 날짜 없이 저장 · 캘린더를 잇지 않았으면 일정 칸이 없다', async ({ page }) => {
  const { srv } = await openOccasions(page, { people: [man(1, '민들레', '가족')], calendar: false });
  await home(page).locator('[data-occ="add"]').click();
  await expect(layer(page).locator('[data-occ="f-tocal"]')).toHaveCount(0);
  await layer(page).locator('[data-occ="f-kind"][data-v="birthday"]').click();
  await layer(page).locator('[data-occ="f-cal"][data-v="lunar"]').click();
  await layer(page).locator('#occName').fill('민들레');
  await layer(page).locator('#occLm').fill('9'); await layer(page).locator('#occLd').fill('15');
  await expect(layer(page).locator('[data-occ-lunar]')).toHaveText('다음 2026. 10. 25 (일)');
  await layer(page).locator('[data-occ="save"]').click();
  await expect(notice(page)).toContainText('민들레 생일 저장');
  expect(srv.writes()[0].body).toMatchObject({ kind: 'birthday', yearly: true, lunar_month: 9, lunar_day: 15, on_date: null, at_time: null, person_id: U(1) });
  expect(srv.state.cal.filter(c => c.action !== 'event')).toEqual([]);
  await row(page, '민들레').click();
  await expect(layer(page).locator('[data-occ-live="when"]')).toHaveText('2026. 10. 25. (일) · 음력 9월 15일 · 해마다 · 19일 뒤');
  await expect(layer(page).locator('[data-occ-cal]')).toHaveText('일정일정에 없음');
  await expect(layer(page).locator('.occ-date')).toHaveCount(0);
});

test('PC 1280: 왼쪽 메뉴 생활 아래 [경조사], 한 건은 오른쪽 칸, 줄 우클릭 메뉴는 [삭제] 한 갈래', async ({ page }) => {
  const { srv, errors } = await openOccasions(page, { width: 1280, height: 800, ...SEED() });
  await expect(page.locator('.nav-sub [data-view="occasions"]')).toBeVisible();
  await row(page, '강하늘').click();
  await expect(layer(page)).toBeVisible();
  const geo = await page.evaluate(() => { const l = document.getElementById('occasionLayer').getBoundingClientRect(), h = document.querySelector('#occasionsView .occ-home').getBoundingClientRect(); return { right: innerWidth - l.right, w: l.width, clear: l.left - h.right }; });
  expect(geo.right).toBe(0); expect(geo.w).toBeLessThanOrEqual(480); expect(geo.clear).toBeGreaterThanOrEqual(0);
  await expect(row(page, '강하늘')).toHaveClass(/occ-sel/);
  await expect(layer(page).locator('.occ-close')).toBeVisible(); await expect(layer(page).locator('.occ-back')).toBeHidden();
  // 다른 줄을 누르면 오른쪽 칸이 바뀐다(겹이 쌓이지 않음)
  await row(page, '윤새벽').click();
  await expect(layer(page).locator('.occ-layer-title')).toContainText('윤새벽');
  await expect(layer(page).locator('.occ-l', { hasText: '발인' })).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(layer(page)).toBeHidden();
  await row(page, '강하늘').click({ button: 'right' });
  const menu = page.locator('#rowMenu');
  await expect(menu.locator('[data-row-item]')).toHaveText(['삭제']);
  await menu.locator('[data-row-item="delete"]').click();
  await expect(notice(page)).toContainText('강하늘 개업 삭제');
  expect(srv.state.occasions.find(o => o.id === U(14)).deleted_at).toBeTruthy();
  expect(await over(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('폭 344: 긴 이름·장소는 줄임표, 단추 글자가 꺾이지 않고 넘치지 않는다', async ({ page }) => {
  const long = occ(31, { person_id: U(1), kind: 'wedding', on_date: '2026-10-08', at_time: '12:00:00', place: '가상 아주 긴 이름의 웨딩 컨벤션 센터 별관 3층 그랜드 볼룸 가람홀', memo: '' });
  await openOccasions(page, { width: 344, people: [man(1, '가나다라마바사아자차카타파하가나다라', '가짜 관계')], occasions: [long] });
  await expect(home(page).locator('[data-occ="open"]')).toHaveCount(1);
  expect(await over(page)).toBeLessThanOrEqual(0);
  const bar = await home(page).locator('.occ-bar').evaluate(el => ({ h: el.getBoundingClientRect().height, add: el.querySelector('[data-occ="add"]').getBoundingClientRect().height }));
  expect(bar.add).toBe(44); expect(bar.h).toBeLessThan(48); // LOOK-다섯가지 ④: 폰 [+]는 머리 줄 밖에 떠 있다
  await home(page).locator('[data-occ="open"]').click();
  expect(await over(page)).toBeLessThanOrEqual(0);
  expect(await layer(page).locator('.occ-layer-body').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await page.goBack();
  await home(page).locator('[data-occ="add"]').click();
  expect(await layer(page).locator('.occ-layer-body').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  expect(await over(page)).toBeLessThanOrEqual(0);
});

test('쓰던 새 경조사: 로그인 이어 가기 알림에도 그대로, 뒤로가기로 닫아도 다시 열면 이어지고 [취소]만 버린다', async ({ page }) => {
  const { srv, errors } = await openOccasions(page, SEED());
  await home(page).locator('[data-occ="add"]').click();
  await layer(page).locator('#occName').fill('가짜 이름');
  await layer(page).locator('#occFMemo').fill('가짜 적던 메모');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:session-changed', { detail: { session: window.KPTURuntime.session.read() } })));
  await expect(layer(page).locator('#occName')).toHaveValue('가짜 이름');
  await expect(home(page).locator('[data-occ="open"]')).toHaveCount(4);
  await page.goBack(); await expect(layer(page)).toBeHidden();
  await home(page).locator('[data-occ="add"]').click();
  await expect(layer(page).locator('#occName')).toHaveValue('가짜 이름'); await expect(layer(page).locator('#occFMemo')).toHaveValue('가짜 적던 메모');
  await layer(page).getByRole('button', { name: '취소' }).click(); await expect(layer(page)).toBeHidden();
  await home(page).locator('[data-occ="add"]').click();
  await expect(layer(page).locator('#occName')).toHaveValue('');
  expect(srv.writes()).toEqual([]); expect(errors).toEqual([]);
});

test('구글 일정을 지우지 못했으면 그대로 알리고, 되돌리면 남아 있던 그 일정에 다시 잇는다(둘이 되지 않음)', async ({ page }) => {
  const { srv, errors } = await openOccasions(page, { ...SEED(), events: EV12 });
  await row(page, '한가람').click();
  srv.state.fail.add('CAL delete-event');
  await layer(page).locator('[data-occ="delete"]').click();
  await expect(notice(page)).toContainText('한가람 결혼 삭제'); await expect(notice(page)).toContainText('구글 일정은 삭제하지 못했어요');
  await expect(notice(page)).not.toContainText('구글 일정도 삭제');
  await page.getByRole('button', { name: '되돌리기' }).click();
  await expect(row(page, '한가람')).toHaveCount(1);
  await expect.poll(() => { const o = srv.state.occasions.find(x => x.id === U(12)); return [o.deleted_at, o.event_id]; }).toEqual([null, 'ev12']);
  expect(srv.state.cal.some(c => c.action === 'create-event')).toBe(false);
  expect(errors).toEqual([]);
});
