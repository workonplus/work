// PHOTO-사람 ③-1·③-2(요청 3652번, 고른 모양 docs/design/approved/photo-people.md): 사진 [사람] 보기 — 목록, 한 사람 사진, 한꺼번에 확인(아닌 것만 빼기), 되돌리기, 뒤로가기.
// 폰 412·접은 폴드 344·펼친 폴드 884. 사람·얼굴은 가짜, 서버는 지어낸 답만.
import {test, expect} from '@playwright/test';
import {phonePhotosFixture, openPhotos, ANDROID} from './helpers/phone-photos-fixture.mjs';
import {peopleServer, routePeople, A, B, G} from './helpers/photo-people-server.mjs';

const view = page => page.locator('[data-sf-tools="photos"] [data-photos-view]'), root = page => page.locator('#photosRoot');
const options = page => view(page).locator('option');
async function start(page, width, s, opts) {
  const {state} = await phonePhotosFixture(page, {app: true, before: () => routePeople(page, s, opts)}); await openPhotos(page, width); return state;
}
const people = page => view(page).selectOption('people');
const settle = async page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

for (const [name, width] of [['폰 412', 412], ['접은 폴드 344', 344], ['펼친 폴드 884', 884]]) test.describe(name, () => {
  test.use({userAgent: ANDROID, viewport: {width, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  test('목록 → 한 사람 사진 → 뒤로가기, 얼굴이 칸 가운데에 오고 옆으로 넘치지 않는다', async ({page}) => {
    const s = peopleServer(), state = await start(page, width, s);
    await expect(options(page)).toHaveText(['사진', '달력', '폴더', '앨범', '사람', '휴지통']);
    await people(page);
    const todo = root(page).locator('[data-pp-asks]');
    await expect(todo).toContainText('맞는지 확인할 사진'); await expect(todo).toContainText('7');
    await expect(root(page).locator('[data-pp-person]')).toHaveText(['가온4장', '나래2장']);
    await expect(root(page).locator('[data-pp-group]')).toHaveText(['3장']);
    await expect(root(page).locator('.photos-pp-head')).toHaveText(['사람2명', '이름 없는 사람1명']);
    // 얼굴 자르기: 칸 가운데 점이 얼굴 상자 가운데와 맞는다(칸 폭의 3% 안).
    const face = root(page).locator(`[data-pp-person="${A}"] .photos-face`); await expect(face).toHaveAttribute('data-img-state', 'shown');
    const off = await face.evaluate(e => { const b = e.getBoundingClientRect(), i = e.querySelector('img').getBoundingClientRect(); return [(i.left + i.width * 0.45 - b.left) / b.width, (i.top + i.height * 0.335 - b.top) / b.height]; });
    for (const v of off) expect(Math.abs(v - 0.5)).toBeLessThan(0.03);
    if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/people-${width}.png`});
    await root(page).locator(`[data-pp-person="${A}"]`).tap();
    await expect(root(page).locator('.photos-pp-here')).toContainText('가온'); await expect(root(page).locator('[data-photos-open]')).toHaveCount(4);
    await expect(root(page).locator('.photos-pp-head').first()).toHaveText('2026년 10월');
    if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/person-${width}.png`});
    await root(page).locator('[data-photos-open]').first().tap();
    await expect(page.locator('[data-diary-viewer]')).toBeVisible(); await page.goBack(); await expect(page.locator('[data-diary-viewer]')).toHaveCount(0);
    await expect(root(page).locator('.photos-pp-here')).toContainText('가온');
    await page.goBack(); await expect(root(page).locator('[data-pp-person]')).toHaveCount(2); await expect(view(page)).toHaveValue('people');
    expect(s.calls.filter(c => c === 'list')).toHaveLength(1); // 5분 안에는 목록을 다시 받지 않는다
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.goBack(); await expect(view(page)).toHaveValue('all'); expect(state.errors).toEqual([]);
  });

  test('한꺼번에 확인: 아닌 것만 빼고 저장, 되돌리기는 처음 그대로', async ({page}) => {
    const s = peopleServer(), state = await start(page, width, s), before = JSON.stringify(s.faces);
    await people(page); await root(page).locator('[data-pp-asks]').tap();
    const sec = root(page).locator('.photos-ask'), first = sec.first(), save = first.locator('[data-pp-judge]');
    await expect(sec).toHaveCount(2); await expect(first).toContainText('가온 맞나요?'); await expect(save).toHaveText('모두 맞아요');
    const wrong = first.locator('[data-pp-face]').nth(1); await wrong.tap();
    await expect(wrong).toHaveAttribute('aria-pressed', 'true'); await expect(wrong).toContainText('아니에요'); await expect(save).toHaveText('4장 맞아요 · 1장 아니에요');
    if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/asks-${width}.png`});
    const out = await wrong.getAttribute('data-pp-face'); await save.tap();
    await expect(sec).toHaveCount(1); await expect(page.getByText('가온 사진에 4장을 넣었어요 · 1장은 뺐어요')).toBeVisible();
    await expect.poll(() => s.faces.filter(f => f.state === 'me' && f.person_id === A).length).toBe(4);
    expect(s.nots).toEqual([{face_id: out, person_id: A}]); expect(s.faces.find(f => f.id === out)).toMatchObject({state: 'pending', person_id: null, cand_person_id: null});
    expect(s.calls.filter(c => /nots|PATCH/.test(c)).map(c => c.split(' ')[0])).toEqual(['POST', 'PATCH', 'PATCH']); // 아님 짝 → 비우기 → 맞는 얼굴
    await page.getByRole('button', {name: '되돌리기', exact: true}).tap();
    await expect(sec).toHaveCount(2); await expect.poll(() => JSON.stringify(s.faces)).toBe(before); expect(s.nots).toEqual([]);
    await page.goBack(); await expect(root(page).locator('[data-pp-asks]')).toContainText('7'); expect(state.errors).toEqual([]);
  });
});

test.describe('폰 412', () => {
  test.use({userAgent: ANDROID, viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  test('모두 확인하면 빈 화면 글, 목록으로 돌아오면 늘어난 장수가 보이고 확인 줄이 없다', async ({page}) => {
    const s = peopleServer(); await start(page, 412, s); await people(page); await root(page).locator('[data-pp-asks]').tap();
    await root(page).locator('[data-pp-judge]').first().tap(); await root(page).locator('[data-pp-judge]').first().tap();
    await expect(root(page)).toContainText('확인할 사진이 없어요.');
    await root(page).locator('[data-pp-back]').tap();
    await expect(root(page).locator('[data-pp-person]')).toHaveText(['가온9장', '나래4장']); await expect(root(page).locator('[data-pp-asks]')).toHaveCount(0);
  });
  test('저장을 못 하면 그 묶음이 제자리로 돌아오고 알린다', async ({page}) => {
    const s = peopleServer(), before = JSON.stringify(s.faces); await start(page, 412, s); await people(page); await root(page).locator('[data-pp-asks]').tap();
    s.fail = 'write'; await root(page).locator('[data-pp-judge]').first().tap();
    await expect(page.getByText('저장하지 못했어요. 다시 눌러 주세요.')).toBeVisible(); await expect(root(page).locator('.photos-ask')).toHaveCount(2);
    await expect(root(page).locator('.photos-ask').first()).toContainText('가온 맞나요?'); expect(JSON.stringify(s.faces)).toBe(before);
  });
  test('목록을 못 읽으면 [다시], 이 폰에 없는 사진은 빼고 알린다, 이름으로 거른다', async ({page}) => {
    const s = peopleServer(); s.fail = 'list'; await start(page, 412, s); await people(page);
    await expect(root(page)).toContainText('사람 목록을 읽지 못했어요.'); s.fail = ''; await root(page).locator('[data-pp-retry]').tap(); await expect(root(page).locator('[data-pp-person]')).toHaveCount(2);
    s.gone.add('101'); await root(page).locator(`[data-pp-person="${A}"]`).tap();
    await expect(root(page).locator('[data-photos-open]')).toHaveCount(3); await expect(root(page)).toContainText('이 폰에 없는 사진 1장은 빼고 보여요.');
    expect(s.select).not.toContain('embedding'); void B;
  });
  test('다른 보기로 갔다 오면 목록부터, 사람 화면에서 다른 보기로 가도 보던 사진이 섞이지 않는다', async ({page}) => {
    const s = peopleServer(), state = await start(page, 412, s); await people(page); await root(page).locator(`[data-pp-person="${A}"]`).tap(); await expect(root(page).locator('[data-photos-open]')).toHaveCount(4);
    await view(page).selectOption('all'); await expect(root(page).locator('[data-photos-list]')).toBeVisible(); await expect(root(page).locator('.photos-pp-here')).toHaveCount(0); await settle(page);
    await expect(view(page)).toHaveValue('all'); await people(page); await expect(root(page).locator('[data-pp-person]')).toHaveCount(2); expect(state.errors).toEqual([]);
  });
  test('서버 허용이 없으면 보기 상자에 [사람]이 없고 서버에 묻지 않는다', async ({page}) => {
    const s = peopleServer(); await start(page, 412, s, {features: []}); await expect(root(page).locator('[data-photos-open]').first()).toBeVisible();
    await expect(options(page)).toHaveText(['사진', '달력', '폴더', '앨범', '휴지통']); expect(s.calls).toEqual([]);
  });
});

// ---- ③-2 이름 붙이기·바꾸기·안 모으기 ----
const box = page => page.locator('#photosPeopleName'), name = page => box(page).locator('[data-pp-name]'), save = page => box(page).locator('[data-sfm-ok]');
const undo = page => page.getByRole('button', {name: '되돌리기', exact: true}).tap();
const naming = async page => { await people(page); await root(page).locator(`[data-pp-group="${G}"]`).tap(); await expect(box(page)).toBeVisible(); };
for (const [title, width] of [['폰 412', 412], ['접은 폴드 344', 344], ['펼친 폴드 884', 884]]) test.describe(`이름 ${title}`, () => {
  test.use({userAgent: ANDROID, viewport: {width, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  test('새 이름: 바로 사람으로 옮겨 보이고, 되돌리면 처음 그대로', async ({page}) => {
    const s = peopleServer(), state = await start(page, width, s), before = JSON.stringify([s.people, s.faces, s.clusters]);
    await naming(page); await expect(box(page).locator('h2')).toHaveText('이름 붙이기 · 3장'); await expect(box(page).locator('.photos-name-faces .photos-face')).toHaveCount(3);
    await save(page).tap(); await expect(box(page).locator('[data-sfm-status]')).toHaveText('이름을 적어 주세요.');
    await name(page).fill('  다온 '); if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/name-${width}.png`});
    expect(await box(page).locator('.modal-card').evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
    await save(page).tap(); await expect(box(page)).toHaveCount(0); await expect(page.getByText('다온 사진 3장을 모았어요')).toBeVisible();
    await expect(root(page).locator('[data-pp-person]')).toHaveText(['가온4장', '다온3장', '나래2장']); await expect(root(page).locator('[data-pp-group]')).toHaveCount(0);
    await expect.poll(() => s.clusters.length).toBe(0); const made = s.people.find(p => p.name === '다온'); expect(s.faces.filter(f => f.person_id === made.id && f.state === 'auto')).toHaveLength(3);
    expect(s.urls.join()).not.toContain('다온'); // 이름은 주소에 싣지 않는다
    await undo(page); await expect(root(page).locator('[data-pp-group]')).toHaveText(['3장']); await expect(root(page).locator('[data-pp-person]')).toHaveCount(2);
    await expect.poll(() => JSON.stringify([s.people, s.faces, s.clusters])).toBe(before); expect(state.errors).toEqual([]);
  });
});
test.describe('이름', () => {
  test.use({userAgent: ANDROID, viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  test('치면 있는 사람 [○○에 더하기]: 아니라고 했던 짝은 지우고, 되돌리면 짝까지 돌아온다', async ({page}) => {
    const s = peopleServer(), g = s.faces.find(f => f.cluster_id === G); s.nots.push({face_id: g.id, person_id: A}); await start(page, 412, s); const before = JSON.stringify([s.people, s.faces, s.clusters, s.nots]);
    await naming(page); await name(page).fill('ㄱㅇ'); await expect(box(page).locator('[data-pp-add]')).toHaveText(['가온에 더하기4장']); if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/add-412.png`});
    await box(page).locator('[data-pp-add]').tap(); await expect(box(page)).toHaveCount(0); await expect(page.getByText('가온 사진에 3장을 넣었어요')).toBeVisible();
    await expect(root(page).locator('[data-pp-person]')).toHaveText(['가온7장', '나래2장']); await expect.poll(() => s.clusters.length).toBe(0); expect(s.nots).toEqual([]); expect(s.people).toHaveLength(2);
    await undo(page); await expect(root(page).locator('[data-pp-group]')).toHaveCount(1); await expect.poll(() => JSON.stringify([s.people, s.faces, s.clusters, s.nots])).toBe(before);
  });
  test('같은 이름은 한 번 알리고 한 번 더 누르면 저장한다. 뒤로가기는 창만 닫는다', async ({page}) => {
    const s = peopleServer(); await start(page, 412, s); await naming(page); await page.goBack(); await expect(box(page)).toHaveCount(0); await expect(root(page).locator('[data-pp-group]')).toHaveCount(1); await expect(view(page)).toHaveValue('people');
    await root(page).locator(`[data-pp-group="${G}"]`).tap(); await name(page).fill('가온'); await name(page).press('Enter'); await expect(box(page).locator('[data-sfm-status]')).toContainText('같은 이름이 있어요.'); expect(s.people).toHaveLength(2);
    await name(page).press('Enter'); await expect(box(page)).toHaveCount(0); await expect.poll(() => s.people.filter(p => p.name === '가온').length).toBe(2);
  });
  test('안 모으기: 목록에서 빠지고 되돌리면 돌아온다', async ({page}) => {
    const s = peopleServer(); await start(page, 412, s); await naming(page); await box(page).locator('[data-pp-hide]').tap(); await expect(box(page)).toHaveCount(0); await expect(root(page).locator('[data-pp-group]')).toHaveCount(0);
    await expect.poll(() => !!s.clusters[0].hidden_at).toBe(true); await undo(page); await expect(root(page).locator('[data-pp-group]')).toHaveCount(1); await expect.poll(() => s.clusters[0].hidden_at).toBe(null);
  });
  test('옮기다 실패하면 알리고 묶음이 제자리, 얼굴은 하나도 사라지지 않는다', async ({page}) => {
    const s = peopleServer(); await start(page, 412, s); const n = s.faces.length; await naming(page); s.fail = 'move'; await name(page).fill('다온'); await save(page).tap();
    await expect(page.getByText('저장하지 못했어요. 다시 눌러 주세요.')).toBeVisible(); await expect(root(page).locator('[data-pp-group]')).toHaveCount(1); expect(s.faces).toHaveLength(n); expect(s.faces.filter(f => f.cluster_id === G)).toHaveLength(3); await expect.poll(() => s.people.length).toBe(2);
  });
  test('⋯ 이름 바꾸기와 되돌리기', async ({page}) => {
    const s = peopleServer(), state = await start(page, 412, s); await people(page); await root(page).locator(`[data-pp-person="${B}"]`).tap();
    const open = async () => { await page.locator('[data-photos-head-more]').first().tap(); await page.locator('[data-photos-pp-rename]').tap(); };
    await open(); await expect(name(page)).toHaveValue('나래'); await name(page).fill('나래울'); await save(page).tap(); await expect(root(page).locator('.photos-pp-here')).toContainText('나래울 · 2장'); await expect.poll(() => s.people[1].name).toBe('나래울');
    expect(s.urls.join()).not.toContain('나래'); await undo(page); await expect(root(page).locator('.photos-pp-here b')).toHaveText('나래'); expect(s.people[1].name).toBe('나래'); expect(state.errors).toEqual([]);
  });
});
