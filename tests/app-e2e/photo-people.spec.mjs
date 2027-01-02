// PHOTO-사람 ③-1~③-4·③-6(요청 3652번, 고른 모양 docs/design/approved/photo-people.md): 사진 [사람] 보기 — 목록, 한 사람 사진, 한꺼번에 확인(아닌 것만 빼기), 되돌리기, 뒤로가기.
// 폰 412·접은 폴드 344·펼친 폴드 884. 사람·얼굴은 가짜, 서버는 지어낸 답만.
import {test, expect} from '@playwright/test';
import {phonePhotosFixture, openPhotos, ANDROID} from './helpers/phone-photos-fixture.mjs';
import {screenFind} from './helpers/screen-find.mjs';
import {peopleServer, routePeople, odFace, uid, A, B, G} from './helpers/photo-people-server.mjs';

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
    await expect(options(page)).toHaveText(['사진', '달력', '지도', '폴더', '앨범', '사람', '휴지통']);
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
    expect(s.calls.filter(c => /nots|PATCH/.test(c)).map(c => c.split(' ')[0])).toEqual(['POST', 'PATCH', 'DELETE', 'PATCH']); // 아님 짝 → 비우기 → 맞는 얼굴의 옛 아님 → 맞는 얼굴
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
    await expect(options(page)).toHaveText(['사진', '달력', '지도', '폴더', '앨범', '휴지통']); expect(s.calls).toEqual([]);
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
  test('안 모으기(새 서버): 지우는 칸을 쓰지 않고 미루며, 되돌리기, 저장을 못 하면 제자리', async ({page}) => {
    const s = peopleServer({snooze: true}); await start(page, 412, s); await naming(page); await box(page).locator('[data-pp-hide]').tap(); await expect(page.getByText('이 사람은 당분간 안 보여요')).toBeVisible(); await expect(root(page).locator('[data-pp-group]')).toHaveCount(0);
    await expect.poll(() => s.clusters[0].snooze).toBe(true); expect(s.clusters[0].hidden_at).toBe(null); await undo(page); await expect(root(page).locator('[data-pp-group]')).toHaveCount(1); await expect.poll(() => s.clusters[0].snooze).toBe(false);
    s.fail = 'write'; await root(page).locator(`[data-pp-group="${G}"]`).tap(); await box(page).locator('[data-pp-hide]').tap(); await expect(page.getByText('저장하지 못했어요. 다시 눌러 주세요.')).toBeVisible(); await expect(root(page).locator('[data-pp-group]')).toHaveCount(1);
  });
  test('옮기다 실패하면 알리고 묶음이 제자리, 얼굴은 하나도 사라지지 않는다', async ({page}) => {
    const s = peopleServer(); await start(page, 412, s); const n = s.faces.length; await naming(page); s.fail = 'move'; await name(page).fill('다온'); await save(page).tap();
    await expect(page.getByText('저장하지 못했어요. 다시 눌러 주세요.')).toBeVisible(); await expect(root(page).locator('[data-pp-group]')).toHaveCount(1); expect(s.faces).toHaveLength(n); expect(s.faces.filter(f => f.cluster_id === G)).toHaveLength(3); await expect.poll(() => s.people.length).toBe(2);
  });
  test('⋯ 이름 바꾸기와 되돌리기', async ({page}) => {
    const s = peopleServer(), state = await start(page, 412, s); await people(page); await root(page).locator(`[data-pp-person="${B}"]`).tap();
    const open = async () => { await page.locator('[data-photos-head-more]').first().tap(); await page.locator('[data-photos-pp-menu="rename"]').tap(); };
    await open(); await expect(name(page)).toHaveValue('나래'); await name(page).fill('나래울'); await save(page).tap(); await expect(root(page).locator('.photos-pp-here')).toContainText('나래울 · 2장'); await expect.poll(() => s.people[1].name).toBe('나래울');
    expect(s.urls.join()).not.toContain('나래'); await undo(page); await expect(root(page).locator('.photos-pp-here b')).toHaveText('나래'); expect(s.people[1].name).toBe('나래'); expect(state.errors).toEqual([]);
  });
});

// ---- ③-3 옮기기·이 사람 아님·합치기·대표 사진·삭제 ----
// [사진] 보기의 폰 사진 한 장. 첫 칸은 잠깐 원드라이브 사진이었다가 폰 사진으로 바뀌므로(약 10ms) 첫 칸이 아니라 번호로 누른다.
const phoneCell = (page, n = 1) => root(page).locator(`[data-photos-id="ph:${n}"]`);
const cells = page => root(page).locator('[data-photos-open]'), bar = page => page.locator('[data-photos-act]');
const inPerson = async (page, id, n) => { await people(page); await root(page).locator(`[data-pp-person="${id}"]`).tap(); await expect(cells(page)).toHaveCount(n); };
const menu = async (page, id) => { await page.locator('[data-photos-head-more]').first().tap(); await page.locator(`[data-photos-pp-menu="${id}"]`).tap(); };
async function hold(page, i) { const b = await cells(page).nth(i).boundingBox(), c = await page.context().newCDPSession(page), at = [{x: b.x + b.width / 2, y: b.y + b.height / 2}]; await c.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: at}); await expect(page.locator('[data-photos-sel]')).toBeVisible(); await c.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}); }
const all = s => JSON.stringify([s.people, s.faces, s.nots]);
for (const [title, width] of [['폰 412', 412], ['접은 폴드 344', 344], ['펼친 폴드 884', 884]]) test.describe(`옮기기 ${title}`, () => {
  test.use({userAgent: ANDROID, viewport: {width, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  test('고른 사진을 다른 사람으로, 되돌리면 처음 그대로', async ({page}) => {
    const s = peopleServer(), state = await start(page, width, s), before = all(s); await inPerson(page, A, 4); await hold(page, 1);
    const seen = bar(page).locator('button:visible'); await expect(seen).toHaveText([/^\s*다른 사람으로$/, /^\s*이 사람 아님$/, /^\s*대표 사진으로$/, /삭제/, /메뉴/]);
    expect(await bar(page).evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true); if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/bar-${width}.png`});
    await page.locator('[data-photos-act-personmove]').tap(); await expect(box(page).locator('h2')).toHaveText('1장을 누구에게 옮길까요?'); await expect(box(page).locator('[data-pp-pick]')).toHaveText(['나래2장']); if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/pick-${width}.png`});
    await box(page).locator('[data-pp-pick]').tap(); await expect(page.getByText('나래 사진으로 1장을 옮겼어요')).toBeVisible(); await expect(cells(page)).toHaveCount(3); await expect(root(page).locator('.photos-pp-here')).toContainText('3장'); await expect(page.locator('[data-photos-sel]')).toBeHidden();
    await expect.poll(() => s.faces.filter(f => f.person_id === B && f.state === 'me').length).toBe(3);
    await undo(page); await expect(cells(page)).toHaveCount(4); await expect.poll(() => all(s)).toBe(before); expect(state.errors).toEqual([]);
  });
});
test.describe('옮기기·합치기', () => {
  test.use({userAgent: ANDROID, viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  test('새 사람으로 옮기기와 되돌리기, 사진 보기의 막대는 그대로', async ({page}) => {
    const s = peopleServer(); await start(page, 412, s); const before = all(s); await inPerson(page, A, 4); await hold(page, 0); await page.locator('[data-photos-act-personmove]').tap(); await name(page).fill('다온'); await box(page).locator('[data-pp-new]').tap();
    await expect(page.getByText('다온 사진으로 1장을 옮겼어요')).toBeVisible(); await expect.poll(() => s.people.length).toBe(3); await expect.poll(() => s.faces.filter(f => f.person_id === s.people[2].id).length).toBe(1);
    await undo(page); await expect(cells(page)).toHaveCount(4); await expect.poll(() => all(s)).toBe(before);
    await view(page).selectOption('all'); await expect(cells(page).first()).toBeVisible(); await hold(page, 0); await expect(bar(page).locator('[data-photos-act-personmove]')).toBeHidden(); await expect(bar(page).locator('[data-photos-act-star]')).toBeVisible();
  });
  test('이 사람 아님: 짝을 먼저 적고 자리 없는 얼굴로, 되돌리기', async ({page}) => {
    const s = peopleServer(); await start(page, 412, s); const before = all(s); await inPerson(page, A, 4); await hold(page, 0); await cells(page).nth(1).tap(); s.calls.length = 0; await page.locator('[data-photos-act-personnot]').tap();
    await expect(page.getByText('가온 사진에서 2장을 뺐어요')).toBeVisible(); await expect(cells(page)).toHaveCount(2); await expect.poll(() => s.nots.length).toBe(2); await expect.poll(() => s.faces.filter(f => f.state === 'pending' && !f.cand_person_id).length).toBe(2); expect(s.calls.filter(c => /POST|PATCH/.test(c)).map(c => c.split(' ')[0])).toEqual(['POST', 'PATCH']);
    await undo(page); await expect(cells(page)).toHaveCount(4); await expect.poll(() => all(s)).toBe(before);
  });
  test('옮기기 저장을 못 하면 사진이 제자리로 돌아온다', async ({page}) => {
    const s = peopleServer(); await start(page, 412, s); const before = all(s); await inPerson(page, A, 4); await hold(page, 0); s.fail = 'write'; await page.locator('[data-photos-act-personnot]').tap(); await expect(page.getByText('저장하지 못했어요. 다시 눌러 주세요.')).toBeVisible(); await expect(cells(page)).toHaveCount(4); expect(all(s)).toBe(before);
  });
  test('합치기: 남길 이름을 고르고, 지금 화면이 사라질 사람이면 남은 사람으로. 되돌리기', async ({page}) => {
    const s = peopleServer(), state = await start(page, 412, s), before = all(s); await inPerson(page, A, 4); await menu(page, 'merge'); await expect(box(page).locator('[data-pp-pick]')).toHaveCount(1); await box(page).locator('[data-pp-pick]').tap();
    await expect(box(page).locator('h2')).toHaveText('어느 이름으로 남길까요?'); if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/merge-412.png`}); await page.waitForTimeout(450); await box(page).locator(`[data-pp-keep="${B}"]`).tap();
    await expect(page.getByText('나래 사진으로 합쳤어요')).toBeVisible(); await expect(root(page).locator('.photos-pp-here')).toContainText('나래 · 6장'); await expect(cells(page)).toHaveCount(6); expect(s.people).toHaveLength(1);
    await undo(page); await expect(root(page).locator('.photos-pp-here')).toContainText('가온 · 4장'); await expect(cells(page)).toHaveCount(4); expect(all(s)).toBe(before);
    await page.goBack(); await expect(root(page).locator('[data-pp-person]')).toHaveText(['가온4장', '나래2장']); expect(state.errors).toEqual([]);
  });
  test('대표 사진 바꾸기와 되돌리기', async ({page}) => {
    const s = peopleServer(); await start(page, 412, s); await inPerson(page, A, 4); await menu(page, 'cover'); await expect(box(page).locator('[data-pp-cover]')).toHaveCount(4); if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/cover-412.png`}); const f = await box(page).locator('[data-pp-cover]').nth(2).getAttribute('data-pp-cover'); await box(page).locator('[data-pp-cover]').nth(2).tap();
    await expect(page.getByText('대표 사진을 바꿨어요')).toBeVisible(); await expect.poll(() => s.people[0].cover_face_id).toBe(f); await undo(page); await expect.poll(() => s.people[0].cover_face_id).toBe(null);
  });
  test('이 사람 삭제: 한 번 묻고, 되돌리기가 없고, 묻던 얼굴은 남는다', async ({page}) => {
    const s = peopleServer(); await start(page, 412, s); await inPerson(page, A, 4); await menu(page, 'delete'); await expect(page.getByText('이 사람(가온)을 삭제할까요?')).toBeVisible(); expect(s.people).toHaveLength(2); if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/del-412.png`});
    await page.locator('.kptu-ask').getByRole('button', {name: '삭제', exact: true}).tap(); await expect(root(page).locator('[data-pp-person]')).toHaveText(['나래2장']); await expect(page.getByText('삭제했어요')).toBeVisible(); await expect(page.getByRole('button', {name: '되돌리기', exact: true})).toHaveCount(0); await expect.poll(() => s.people.length).toBe(1); expect(s.faces.filter(x => x.state === 'pending' && !x.cand_person_id)).toHaveLength(5);
    await expect(root(page).locator('[data-pp-asks]')).toContainText('2');
  });
});

// ---- ③-4 크게 보기 얼굴 줄 ----
const tags = page => page.locator('[data-pp-vface]'), viewer = page => page.locator('[data-diary-viewer]');
const act = async (page, i, id) => { await tags(page).nth(i).tap(); await page.locator(`[data-ask-pick="${id}"]`).tap(); };
// 첫 사진(ms:101)에 가온 옆으로 '나래?'와 이름 없는 얼굴을 더 둔다.
const crowd = () => { const s = peopleServer(), base = s.faces[0]; const put = (n, box, x) => s.faces.push({...base, id: uid(3000 + n), box, person_id: null, cluster_id: null, cand_person_id: null, ...x}); put(1, [650, 220, 800, 450], {state: 'pending', cand_person_id: B, color: '#3f5877'}); put(2, [60, 250, 200, 460], {state: 'cluster', cluster_id: G, color: '#6f8f63'}); return s; };
const look = async page => { await inPerson(page, A, 4); await cells(page).first().tap(); await expect(viewer(page)).toBeVisible(); await expect(tags(page)).toHaveText(['이름 없음', '가온', '나래?']); };
for (const [title, width] of [['폰 412', 412], ['접은 폴드 344', 344], ['펼친 폴드 884', 884]]) test.describe(`크게 보기 ${title}`, () => {
  test.use({userAgent: ANDROID, viewport: {width, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  test('얼굴과 이름이 사진 아래에, 왼쪽부터. 넘기면 그 사진 얼굴로, 늦게 와도 사진이 움직이지 않는다', async ({page}) => {
    const s = crowd(), state = await start(page, width, s); await look(page); if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/viewer-${width}.png`});
    const stage = page.locator('[data-diary-viewer-strip]'), h = (await stage.boundingBox()).height; expect(s.calls.filter(c => c === 'photo-faces')).toHaveLength(1);
    await page.keyboard.press('ArrowRight'); await expect(tags(page)).toHaveText(['가온']); expect((await stage.boundingBox()).height).toBe(h); expect(s.calls.filter(c => c === 'photo-faces').length).toBeLessThanOrEqual(2); expect(s.select).not.toContain('embedding');
    await page.goBack(); await expect(viewer(page)).toHaveCount(0); await expect(root(page).locator('.photos-pp-here')).toContainText('가온'); expect(state.errors).toEqual([]);
  });
});
test.describe('크게 보기 할 일', () => {
  test.use({userAgent: ANDROID, viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  test("'○○?' → 맞아요와 되돌리기", async ({page}) => {
    const s = crowd(); await start(page, 412, s); const before = all(s); await look(page); await tags(page).nth(2).tap(); await expect(page.locator('.kptu-ask-choice')).toContainText('나래 맞나요?'); await expect(page.locator('[data-ask-pick]')).toHaveText(['맞아요', '아니에요', '다른 사람으로']); if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/vmenu-412.png`});
    await page.locator('[data-ask-pick="yes"]').tap(); await expect(tags(page)).toHaveText(['이름 없음', '가온', '나래']); await expect(page.getByText('나래 사진에 1장을 넣었어요')).toBeVisible(); await expect.poll(() => s.faces.find(f => f.id === uid(3001)).person_id).toBe(B);
    await undo(page); await expect(tags(page)).toHaveText(['이름 없음', '가온', '나래?']); await expect.poll(() => all(s)).toBe(before); await expect(viewer(page)).toBeVisible();
  });
  test('얼굴이 많고 이름이 길 때: 이름표가 화면보다 넓지 않고, 줄을 밀어 두고 넘겨도 다음 사진은 첫 얼굴부터', async ({page}) => {
    const s = peopleServer(), base = s.faces[0]; s.people[0].name = '가나다라마바사아자차카타파하가나다라마바사아자차'; for (let i = 0; i < 9; i++) for (const key of ['ms:101', 'ms:103']) s.faces.push({...base, id: uid(3100 + i * 2 + (key === 'ms:103')), item_key: key, box: [20 + i * 60, 250, 60 + i * 60, 400], state: 'cluster', person_id: null, cluster_id: G});
    await page.setViewportSize({width: 344, height: 860}); await start(page, 344, s); await inPerson(page, A, 4); await cells(page).first().tap(); await expect(viewer(page)).toBeVisible(); const line = page.locator('.diary-viewer-faces'), left = () => line.evaluate(e => e.scrollLeft); await expect(tags(page)).toHaveCount(10);
    for (const w of await tags(page).evaluateAll(els => els.map(e => e.getBoundingClientRect().width))) expect(w).toBeLessThan(260); await line.evaluate(e => { e.scrollLeft = 9999; }); expect(await left()).toBeGreaterThan(100);
    await page.keyboard.press('ArrowRight'); await expect.poll(left).toBe(0); await expect(tags(page).first()).toBeInViewport({ratio: 1});
  });
  test('이름 없는 얼굴에 이름 붙이기: 창이 크게 보기 위에 뜨고, 저장하면 크게 보기는 그대로', async ({page}) => {
    const s = crowd(); await start(page, 412, s); const before = all(s); await look(page); await act(page, 0, 'move'); await expect(box(page).locator('h2')).toHaveText('이름 붙이기'); await name(page).fill('다온'); if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/vname-412.png`}); await box(page).locator('[data-pp-new]').tap();
    await expect(box(page)).toHaveCount(0); await expect(viewer(page)).toBeVisible(); await expect(tags(page)).toHaveText(['다온', '가온', '나래?']); await expect.poll(() => s.people.length).toBe(3); await expect.poll(() => s.faces.find(f => f.id === uid(3002)).state).toBe('me');
    await undo(page); await expect(tags(page)).toHaveText(['이름 없음', '가온', '나래?']); await expect.poll(() => all(s)).toBe(before);
  });
  test('이 사람 아님: 닫으면 뒤의 그 사람 사진에서도 빠져 있다', async ({page}) => {
    const s = crowd(); await start(page, 412, s); await look(page); await act(page, 1, 'not'); await expect(tags(page)).toHaveText(['이름 없음', '이름 없음', '나래?']); await expect.poll(() => s.nots.length).toBe(1);
    await page.goBack(); await expect(viewer(page)).toHaveCount(0); await expect(cells(page)).toHaveCount(3); await expect(root(page).locator('.photos-pp-here')).toContainText('가온 · 3장');
  });
  test('대표 사진으로, 사진 모두 보기는 그 사람 화면으로', async ({page}) => {
    const s = crowd(); s.faces.find(f => f.id === uid(3001)).state = 'me'; Object.assign(s.faces.find(f => f.id === uid(3001)), {person_id: B, cand_person_id: null}); await start(page, 412, s); await inPerson(page, A, 4); await cells(page).first().tap(); await expect(tags(page)).toHaveText(['이름 없음', '가온', '나래']);
    await act(page, 2, 'cover'); await expect.poll(() => s.people[1].cover_face_id).toBe(uid(3001)); await act(page, 2, 'all'); await expect(viewer(page)).toHaveCount(0); await expect(root(page).locator('.photos-pp-here')).toContainText('나래'); await expect(cells(page)).toHaveCount(3);
    await page.goBack(); await expect(root(page).locator('[data-pp-person]')).toHaveCount(2);
  });
  test('[사진] 보기의 크게 보기에서도 보이고, 그 사람 사진으로 갔다가 뒤로 온다. 못 읽으면 줄만 없다', async ({page}) => {
    const s = crowd(), state = await start(page, 412, s); s.faces.push({...s.faces[0], id: uid(3009), item_key: 'ms:1', box: [300, 300, 500, 500]});
    await phoneCell(page).tap(); await expect(tags(page)).toHaveText(['가온']); await act(page, 0, 'all'); await expect(viewer(page)).toHaveCount(0); await expect(view(page)).toHaveValue('people'); await expect(root(page).locator('.photos-pp-here')).toContainText('가온');
    await page.goBack(); await expect(root(page).locator('[data-pp-person]')).toHaveCount(2); expect(state.errors).toEqual([]);
  });
  test('사진마다 묻지 않는다: 서른 장을 넘겨도 얼굴 물음은 많아야 셋', async ({page}) => {
    const s = crowd(), phone = Array.from({length: 60}, (_, i) => ({id: String(700 + i), name: `IMG_${700 + i}.jpg`, day: '2026-09-01', taken_at: `2026-09-01T03:${String(59 - i).padStart(2, '0')}:00.000Z`, size_bytes: 10 + i, approx: false, kind: 'photo', width: 10, height: 10, duration_ms: null, screenshot: false, uploaded_at: '2026-09-01T03:00:00.000Z'}));
    for (const n of [705, 730]) s.faces.push({...s.faces[0], id: uid(3000 + n), item_key: `ms:${n}`, box: [300, 300, 500, 500]});
    const {state} = await phonePhotosFixture(page, {app: true, extra: {phone}, before: () => routePeople(page, s)}); await openPhotos(page, 412);
    await phoneCell(page).tap(); await expect(viewer(page)).toBeVisible(); await expect.poll(() => s.calls.filter(c => c === 'photo-faces').length).toBe(1);
    const count = page.locator('[data-diary-viewer-count]'), at = Number((await count.textContent()).split('/')[1]) - 60; // 맨 끝 60장이 더한 사진
    for (let i = 1; i <= at + 30; i++) { await page.keyboard.press('ArrowRight'); await expect(count).toHaveText(new RegExp(`^${i + 1} `)); if (i === at + 5) await expect(tags(page)).toHaveText(['가온']); if (i === at + 6) await expect(tags(page)).toHaveCount(0); }
    await expect(tags(page)).toHaveText(['가온']); expect(s.calls.filter(c => c === 'photo-faces').length).toBeLessThanOrEqual(3); expect(s.calls.filter(c => c === 'list')).toHaveLength(1); expect(state.errors).toEqual([]);
  });
  test('얼굴이 아직 하나도 없으면: 크게 보기에 줄이 없고, 사람 보기는 빈 글, 찾기는 지금처럼', async ({page}) => {
    const s = peopleServer(), state = await start(page, 412, Object.assign(s, {people: [], faces: [], clusters: []})); await phoneCell(page).tap(); await expect(viewer(page)).toBeVisible();
    await expect.poll(() => s.calls.filter(c => c === 'photo-faces').length).toBe(1); await settle(page); await expect(page.locator('[data-diary-viewer-faces]')).toBeHidden(); await page.goBack(); await expect(viewer(page)).toHaveCount(0);
    await people(page); await expect(root(page)).toContainText('모인 사람이 없어요.'); await view(page).selectOption('all'); await expect(cells(page).first()).toBeVisible();
    const asked = page.waitForRequest(r => /rpc\/app_photo_find$/.test(new URL(r.url()).pathname)); await (await screenFind(page)).fill('바다'); await asked; await expect(root(page).locator('[data-photos-people-found]')).toHaveCount(0); expect(state.errors).toEqual([]);
  });
  test('일부만 모였을 때: 이름을 하나도 안 붙였어도 얼굴은 이름 없음으로 보이고, 얼굴 없는 사진에는 줄이 없다', async ({page}) => {
    const s = peopleServer(); Object.assign(s, {people: [], faces: s.faces.filter(f => f.state === 'cluster').slice(0, 1).map(f => ({...f, item_key: 'ms:1'}))}); const state = await start(page, 412, s);
    await phoneCell(page).tap(); await expect(tags(page)).toHaveText(['이름 없음']); await page.keyboard.press('ArrowRight'); await expect(tags(page)).toHaveCount(0); await expect(page.locator('[data-diary-viewer-faces]')).toBeHidden(); expect(state.errors).toEqual([]);
  });
  test('서버 허용이 없으면 얼굴 줄도 요청도 없다', async ({page}) => {
    const s = crowd(); await start(page, 412, s, {features: []}); await phoneCell(page).tap(); await expect(viewer(page)).toBeVisible(); await settle(page); await expect(page.locator('[data-diary-viewer-faces]')).toBeHidden(); expect(s.calls).toEqual([]);
  });
});

// ---- ③-6 함께 찍은 사람·이름으로 찾기 ----
// 가온의 앞 두 장에 나래도 있다.
const pair = () => { const s = peopleServer(); s.faces.slice(0, 2).forEach((f, i) => s.faces.push({...f, id: uid(4000 + i), person_id: B, box: [650, 220, 800, 450]})); s.words = {'ms:101': ['바다']}; return s; };
const mate = page => root(page).locator('[data-pp-with]');
for (const [title, width] of [['폰 412', 412], ['접은 폴드 344', 344], ['펼친 폴드 884', 884]]) test.describe(`함께·찾기 ${title}`, () => {
  test.use({userAgent: ANDROID, viewport: {width, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  test('함께 찍은 사람을 누르면 둘이 나온 사진만, 다시 누르면 모두', async ({page}) => {
    const s = pair(), state = await start(page, width, s); await inPerson(page, A, 4); await expect(mate(page)).toHaveText(['나래2']); if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/mate-${width}.png`});
    await mate(page).tap(); await expect(cells(page)).toHaveCount(2); await expect(mate(page)).toHaveAttribute('aria-pressed', 'true'); expect(s.finds[0]).toMatchObject({p_people: [[A], [B]], p_words: []});
    await hold(page, 0); await page.locator('[data-photos-act-personnot]').tap(); await expect(cells(page)).toHaveCount(1); await expect.poll(() => s.nots).toEqual([{face_id: uid(1001), person_id: A}]); await undo(page); await expect(cells(page)).toHaveCount(2);
    await mate(page).tap(); await expect(cells(page)).toHaveCount(4); await expect(mate(page)).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true); expect(state.errors).toEqual([]);
  });
});
test.describe('이름으로 찾기', () => {
  test.use({userAgent: ANDROID, viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  // 나간 요청 주소·본문을 모두 모은다(이름이 하나라도 있으면 실패).
  async function listen(page) {
    const out = [];
    page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().includes('127.0.0.1')) out.push(decodeURIComponent(r.url()) + ' ' + (r.postData() || '')); });
    return out;
  }
  const type = async (page, text) => { await (await screenFind(page)).fill(text); };
  const peopleFound = page => root(page).locator('[data-pp-found]');
  for (const width of [412, 884]) test(`${width}: 이름을 치면 사람 칸이 먼저, 그 아래 그 사람 사진. 이름은 어느 요청에도 없다`, async ({page}) => {
    await page.setViewportSize({width, height: 860}); const s = pair(), sent = await listen(page), state = await start(page, width, s); await expect(cells(page).first()).toBeVisible(); await type(page, '가온');
    await expect(peopleFound(page)).toHaveText(['가온4장']); await expect.poll(() => s.finds.length).toBeGreaterThan(0); expect(s.finds[0]).toMatchObject({p_people: [[A]], p_words: []}); await expect(cells(page)).toHaveCount(4); await expect(root(page)).toContainText('찾은 사진 4장'); await expect(root(page).getByText('찾는 말', {exact: true})).toHaveCount(0);
    if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/find-${width}.png`});
    await page.waitForTimeout(1500); // 비슷한 말 AI는 손을 멈춘 0.9초 뒤에 묻는다 — 그때까지 보고 아무 데도 없는지
    expect(sent.filter(x => /가온|\\uac00\\uc628/i.test(x))).toEqual([]); expect(sent.filter(x => /app_photo_find\b|find_expand|content-find|drive-find/.test(x))).toEqual([]);
    await peopleFound(page).tap(); await expect(view(page)).toHaveValue('people'); await expect(root(page).locator('.photos-pp-here')).toContainText('가온'); expect(state.errors).toEqual([]);
  });
  test('둘을 치면 함께 나온 사진, 이름과 낱말은 모두 맞아야, 초성도 된다', async ({page}) => {
    const s = pair(); await start(page, 412, s); await expect(cells(page).first()).toBeVisible(); await type(page, '가온 나래'); await expect(peopleFound(page)).toHaveCount(2); await expect(cells(page)).toHaveCount(2); expect(s.finds.at(-1).p_people).toEqual([[A], [B]]);
    await type(page, 'ㄱㅇ 바다'); await expect(peopleFound(page)).toHaveText(['가온4장']); await expect(cells(page)).toHaveCount(1); expect(s.finds.at(-1)).toMatchObject({p_people: [[A]], p_words: ['바다']});
  });
  test('들어오자마자 쳐도 이름 목록을 받은 뒤에 묻는다', async ({page}) => {
    const s = pair(), sent = await listen(page); s.hold = 1500; await start(page, 412, s); await type(page, '가온'); await expect(peopleFound(page)).toHaveText(['가온4장']); await expect(cells(page)).toHaveCount(4); expect(sent.filter(x => /가온/.test(x))).toEqual([]);
  });
  test('이름이 아닌 말은 지금처럼 찾는다', async ({page}) => {
    const s = pair(), sent = await listen(page); await start(page, 412, s); await expect(cells(page).first()).toBeVisible(); await type(page, '바다'); await expect.poll(() => sent.some(x => /rpc\/app_photo_find .*바다/.test(x))).toBe(true); await expect(peopleFound(page)).toHaveCount(0); expect(s.finds).toEqual([]);
  });
  test('서버 허용이 없으면 이름 목록을 받지 않고 지금처럼 찾는다. 이름 목록을 못 받아도 찾기는 된다', async ({page}) => {
    const s = pair(), sent = await listen(page); s.fail = 'list'; await start(page, 412, s); await expect(cells(page).first()).toBeVisible(); await type(page, '바다'); await expect.poll(() => sent.some(x => /rpc\/app_photo_find .*바다/.test(x))).toBe(true);
    await page.waitForTimeout(1500); expect(sent.filter(x => /find_expand|content-find|drive-find/.test(x))).toEqual([]); // 이름인지 알 수 없는 글은 드라이브·AI로 보내지 않는다
  });
});
test.describe('PC 1280(폰 앱 아님)', () => {
  test.use({viewport: {width: 1280, height: 860}, timezoneId: 'Asia/Seoul'});
  test('허용이 있어도 얼굴을 자를 폰 사진이 없으니 줄도 자리도 요청도 없다', async ({page}) => {
    const s = crowd(), {state} = await phonePhotosFixture(page, {before: () => routePeople(page, s)}); await openPhotos(page, 1280); await expect(cells(page).first()).toBeVisible(); await cells(page).first().click(); await expect(viewer(page)).toBeVisible(); await settle(page);
    await expect(page.locator('[data-diary-viewer-faces]')).toBeHidden(); await page.keyboard.press('Escape'); await (await screenFind(page)).fill('가온'); await settle(page); await expect(root(page).locator('[data-photos-people-found]')).toHaveCount(0); expect(s.calls).toEqual([]); expect(state.errors).toEqual([]);
  });
});

// ---- 검토(#3460)에서 받은 고침 ----
test.describe('검토 고침', () => {
  test.use({userAgent: ANDROID, viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  test('마지막 단계에서 끊긴 확인: 서버에서 다시 읽어 남은 얼굴만 묻고, 다시 저장하면 아님이 섞이지 않는다', async ({page}) => {
    const s = peopleServer(); await start(page, 412, s); await people(page); await root(page).locator('[data-pp-asks]').tap(); const sec = root(page).locator('.photos-ask'), faces = sec.first().locator('[data-pp-face]'), wrong = await faces.nth(1).getAttribute('data-pp-face');
    await faces.nth(1).tap(); s.fail = 'last'; await root(page).locator('[data-pp-judge]').first().tap(); await expect(page.getByText('저장하지 못했어요. 다시 눌러 주세요.')).toBeVisible();
    await expect(sec).toHaveCount(2); await expect(faces).toHaveCount(4); await expect(sec.first().locator(`[data-pp-face="${wrong}"]`)).toHaveCount(0); await expect(sec.first().locator('[data-pp-judge]')).toHaveText('모두 맞아요');
    s.fail = ''; await root(page).locator('[data-pp-judge]').first().tap(); await expect.poll(() => s.faces.filter(f => f.state === 'me' && f.person_id === A).length).toBe(4);
    expect(s.nots).toEqual([{face_id: wrong, person_id: A}]); expect(s.faces.find(f => f.id === wrong)).toMatchObject({state: 'pending', cand_person_id: null, person_id: null});
  });
  test('한 쪽이 모두 못 쓰는 줄이어도 다음 쪽으로 넘어가 끝난다', async ({page}) => {
    const s = peopleServer(); for (let i = 0; i < 300; i++) s.faces.push({...s.faces[0], id: uid(5000 + i), source: 'gdrive', item_key: `gd:${i}`, taken_day: '2026-12-01'}); await start(page, 412, s); await people(page); s.calls.length = 0; await root(page).locator(`[data-pp-person="${A}"]`).tap();
    await expect(cells(page)).toHaveCount(4); await settle(page); expect(s.calls.filter(c => c.startsWith('faces'))).toHaveLength(2);
  });
  test('꺼진 사람이 tab=people 주소로 들어오면 [사진]을 보이고 주소의 그 글자도 없앤다', async ({page}) => {
    const s = peopleServer(), state = await start(page, 412, s, {features: []}); const u = new URL(page.url()); u.searchParams.set('tab', 'people'); await page.goto(u.href);
    await expect(root(page).locator('[data-photos-open]').first()).toBeVisible({timeout: 15000}); await expect(view(page)).toHaveValue('all'); await expect.poll(() => new URL(page.url()).searchParams.get('tab')).toBe(null); expect(s.calls).toEqual([]); expect(state.errors).toEqual([]);
  });
  // 빠르게 두 번: 사이를 두지 않고 같은 자리를 두 번 누른 것과 같게. 둘째 누름은 그 창 안에 새로 나온 단추만 받는다
  // (창이 닫힌 뒤 그 자리 아래의 화면 단추까지 누르면 다른 메뉴로 넘어가 이 시험이 보려는 것과 상관없이 흔들린다 — 창 아래 화면이 받는 누름은 이 시험 범위가 아니다).
  const twice = loc => loc.evaluate(e => { const win = e.closest('#photosPeopleName'), at = e.getBoundingClientRect(), x = at.left + at.width / 2, y = at.top + at.height / 2; e.click(); const b = document.elementFromPoint(x, y)?.closest('button'); (b && win?.contains(b) ? b : e).click(); if (e.isConnected) e.click(); });
  test('고르기 창의 줄을 두 번 눌러도 한 번만: 새 사람 하나, 합치기 한 번', async ({page}) => {
    const s = peopleServer(), state = await start(page, 412, s); await inPerson(page, A, 4); await hold(page, 0); await page.locator('[data-photos-act-personmove]').tap(); await name(page).fill('다온'); await twice(box(page).locator('[data-pp-new]'));
    await expect(cells(page)).toHaveCount(3); await expect.poll(() => s.faces.filter(f => f.person_id && ![A, B].includes(f.person_id)).length).toBe(1); await settle(page); expect(s.people.filter(p => p.name === '다온')).toHaveLength(1); expect(s.calls.filter(c => c === 'POST people')).toHaveLength(1);
    await menu(page, 'merge'); await twice(box(page).locator(`[data-pp-pick="${B}"]`)); await expect(box(page).locator('h2')).toHaveText('어느 이름으로 남길까요?'); await settle(page); expect(s.calls.filter(c => c === 'merge')).toHaveLength(0); // 둘째 누름이 이름을 고르지 않는다
    await page.waitForTimeout(450); await twice(box(page).locator(`[data-pp-keep="${A}"]`)); await expect(page.getByText('가온 사진으로 합쳤어요')).toBeVisible(); await expect(cells(page)).toHaveCount(5); expect(s.calls.filter(c => c === 'merge')).toHaveLength(1); expect(state.errors).toEqual([]);
  });
  test('옮기며 새 이름을 적을 때도 같은 이름은 한 번 알린다', async ({page}) => {
    const s = peopleServer(); await start(page, 412, s); await inPerson(page, A, 4); await hold(page, 0); await page.locator('[data-photos-act-personmove]').tap(); await name(page).fill('나래'); const add = box(page).locator('[data-pp-new]');
    await twice(add); await expect(box(page).locator('[data-sfm-status]')).toContainText('같은 이름이 있어요.'); expect(s.people).toHaveLength(2); await page.waitForTimeout(450); await add.tap(); await expect(box(page)).toHaveCount(0); await expect.poll(() => s.people.filter(p => p.name === '나래').length).toBe(2);
  });
});

// 2026-12-27 사용자 신고: 이름 붙이기 창에서 얼굴 셋 중 둘이 ↻만 보이고, 눌러도 다시 받지 않았다.
test.describe('못 받는 얼굴', () => {
  test.use({userAgent: ANDROID, viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  const more = (s, n, who) => { for (let i = 0; i < n; i++) { const f = s.faces.find(x => x.cluster_id === who || x.person_id === who), k = s.faces.length + 1; s.faces.push({...f, id: uid(1000 + k), item_key: `ms:${100 + k}`}); } }, idsOf = (s, who) => s.faces.filter(f => f.cluster_id === who || f.person_id === who).map(f => f.item_key.slice(3));
  const group = page => root(page).locator('[data-pp-group]'), strip = page => page.locator('#photosPeopleName .photos-name-faces .photos-face');
  test('폰에서 지운 사진의 얼굴은 빼고 세며, 대표 얼굴이 지워졌으면 다른 얼굴로, 남은 사진이 세 장 안 되면 묶음을 보이지 않는다', async ({page}) => {
    const s = peopleServer(); more(s, 2, G); const g = idsOf(s, G), a = idsOf(s, A); s.gone.add(g[0]); s.gone.add(g[4]); s.gone.add(a[0]);
    const state = await start(page, 412, s); await people(page); await expect(group(page)).toHaveText(['3장']); await expect(root(page).locator('[data-pp-person]')).toHaveCount(2);
    for (const el of await root(page).locator('.photos-pps .photos-face').all()) await expect(el).toHaveAttribute('data-img-state', 'shown');
    await group(page).tap(); await expect(page.locator('#photosPeopleName')).toContainText('이름 붙이기 · 3장'); await expect(strip(page)).toHaveCount(3); for (const el of await strip(page).all()) await expect(el).toHaveAttribute('data-img-state', 'shown'); await page.goBack();
    expect(state.phoneReads.filter(x => [g[0], g[4], a[0]].some(id => x.includes(`thumb/${id}?`)))).toEqual([]); expect(s.calls.filter(c => /PATCH|DELETE|POST/.test(c)), '서버 줄은 그대로').toEqual([]); expect(state.errors).toEqual([]);
  });
  test('세 장 묶음에서 한 장을 지웠으면 이름 없는 사람에 나오지 않는다', async ({page}) => {
    const s = peopleServer(); s.gone.add(idsOf(s, G)[1]); await start(page, 412, s); await people(page); await expect(root(page).locator('[data-pp-person]')).toHaveCount(2); await expect(group(page)).toHaveCount(0);
  });
  test('잠깐 못 받은 얼굴은 저절로 다시 받고, 계속 못 받으면 ↻를 눌러 받는다', async ({page}) => {
    const s = peopleServer(), g = idsOf(s, G), hits = {}, bad = {[g[0]]: 1, [g[1]]: 99}; await start(page, 412, s);
    await page.route(/__phone\/[^/]+\/thumb\//, r => { const id = r.request().url().match(/thumb\/(\d+)/)[1]; hits[id] = (hits[id] || 0) + 1; return hits[id] <= (bad[id] || 0) ? r.fulfill({status: 500, json: {error: 'query'}}) : r.fallback(); });
    await people(page); await expect(group(page).locator('.photos-face')).toHaveAttribute('data-img-state', 'shown'); await group(page).tap(); const lost = strip(page).nth(1); await expect(strip(page)).toHaveCount(3);
    await expect(strip(page).nth(0)).toHaveAttribute('data-img-state', 'shown'); await expect(strip(page).nth(2)).toHaveAttribute('data-img-state', 'shown'); await expect(lost).toHaveAttribute('data-img-state', 'failed'); await expect.poll(() => hits[g[1]]).toBe(2);
    bad[g[1]] = 0; await lost.locator('[data-img-retry]').tap(); await expect(lost).toHaveAttribute('data-img-state', 'shown'); await expect(page.locator('#photosPeopleName')).toBeVisible();
  });
});

// ---- 원드라이브에만 있는 사진(요청 #5404) ----
test.describe('원드라이브 사진의 얼굴', () => {
  test.use({userAgent: ANDROID, viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  const G2 = uid(51), cloud = (s, n = 3) => { s.clusters.push({id: G2, hidden_at: null}); for (let i = 0; i < n; i++) odFace(s, `AB!s${i}`, 'cluster', G, {cluster_id: G2}); };
  const drive = page => root(page).locator(`[data-pp-group="${G2}"]`), shown = async list => { for (const el of await list.all()) await expect(el).toHaveAttribute('data-img-state', 'shown'); };
  test('얼굴이 보이고, 이름을 붙이면 그 사람 사진에 폰 사진과 함께 나오고, 눌러서 크게 보면 얼굴 줄도 있다', async ({page}) => {
    const s = peopleServer(); cloud(s); const state = await start(page, 412, s); await people(page);
    await expect(drive(page)).toHaveText('3장'); await shown(drive(page).locator('.photos-face'));
    await drive(page).tap(); await expect(box(page).locator('.photos-name-faces .photos-face')).toHaveCount(3); await shown(box(page).locator('.photos-name-faces .photos-face'));
    await name(page).fill('가온'); await box(page).locator(`[data-pp-add="${A}"]`).tap(); await expect(root(page).locator(`[data-pp-person="${A}"]`)).toContainText('7장');
    await root(page).locator(`[data-pp-person="${A}"]`).tap(); await expect(root(page).locator('[data-photos-open]')).toHaveCount(7);
    await root(page).locator('[data-photos-open]').last().tap(); await expect(page.locator('[data-pp-vface]')).toHaveText(['가온']); await shown(page.locator('[data-pp-vface] .photos-face'));
    // 주소는 여러 장을 한 번에, 얼굴을 찾은 크기로 묻는다.
    const urls = s.odAsks.filter(x => x.action === 'photo-urls' && x.size === 'face'); expect(urls.length).toBeLessThanOrEqual(2); expect(state.errors).toEqual([]);
  });
  test('다른 사람으로 옮기기·되돌리기·합치기가 폰 사진과 같다', async ({page}) => {
    const s = peopleServer({photosA: 1}); odFace(s, 'AB!s9', 'auto', A, {person_id: A}); const f = s.faces.at(-1); await start(page, 412, s); await inPerson(page, A, 2); await hold(page, 1); await page.locator('[data-photos-act-personmove]').tap(); await box(page).locator(`[data-pp-pick="${B}"]`).tap();
    await expect(cells(page)).toHaveCount(1); await expect.poll(() => [f.person_id, f.state]).toEqual([B, 'me']);
    await undo(page); await expect.poll(() => [f.person_id, f.state]).toEqual([A, 'auto']); await expect(cells(page)).toHaveCount(2);
    await menu(page, 'merge'); await box(page).locator(`[data-pp-pick="${B}"]`).tap(); const keep = box(page).locator(`[data-pp-keep="${B}"]`);
    await expect(keep).toBeVisible(); await page.waitForFunction(from => performance.now() - from > 400, await page.evaluate(() => performance.now())); await keep.tap(); // 앱이 나온 지 0.4초(TWICE_MS) 안의 누름은 받지 않는다
    await expect(cells(page)).toHaveCount(4); expect(f.person_id).toBe(B); expect(s.people.map(p => p.id)).toEqual([B]);
  });
  test('원드라이브에서 지운 사진의 얼굴은 빼고 센다', async ({page}) => {
    const s = peopleServer(); cloud(s, 4); s.gone.add('AB!s0'); await start(page, 412, s); await people(page); await expect(drive(page)).toHaveText('3장'); await shown(drive(page).locator('.photos-face'));
  });
  test('어디까지 훑었는지 한 줄. 다 봤거나 옛 앱이면 줄이 없다', async ({page}) => {
    const s = peopleServer(); await start(page, 412, s, {scan: {done: 12400, total: 34000}}); await people(page);
    await expect(root(page).locator('[data-pp-scan]')).toHaveText('사진 12,400 / 34,000장 봄');
  });
  test('다 봤으면 줄이 없다', async ({page}) => {
    const s = peopleServer(); await start(page, 412, s, {scan: {done: 34000, total: 34000}}); await people(page); await expect(root(page).locator('[data-pp-person]')).toHaveCount(2); await expect(root(page).locator('[data-pp-scan]')).toHaveCount(0);
  });
});

// ---- 지운 사진·옮긴 사진·대표 사진으로(이슈 5625번) ----
const PHONES = {userAgent: ANDROID, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'};
for (const [title, width, touch] of [['폰 412', 412, true], ['폴드 690', 690, true], ['펼친 폴드 884', 884, true], ['넓은 화면 1280 마우스', 1280, false]]) test.describe(`없는 사진 ${title}`, () => {
  test.use(touch ? {...PHONES, viewport: {width, height: 860}} : {userAgent: ANDROID, viewport: {width, height: 860}, timezoneId: 'Asia/Seoul'});
  const key = (s, i) => s.faces[i].item_key.slice(3), push = (page, loc) => (touch ? loc.tap() : loc.click());
  const enter = async (page, n) => { await people(page); await push(page, root(page).locator(`[data-pp-person="${A}"]`)); await expect(cells(page)).toHaveCount(n); };
  test('지운 사진은 모든 칸과 장수에서 빠지고 빈 칸이 없다. 되살리면 그대로 돌아온다', async ({page}) => {
    const s = peopleServer({marks: true, photosA: 6}), before = JSON.stringify(s.faces.map(f => [f.id, f.state, f.person_id, f.cluster_id, f.cand_person_id]));
    for (const i of [0, 1, 8, 15]) s.gone.add(key(s, i)); // 가온 둘(대표 포함)·묻는 얼굴 하나·이름 없는 사람 하나
    const state = await start(page, width, s); await people(page);
    await expect(root(page).locator('[data-pp-person]')).toHaveText(['가온4장', '나래2장']); await expect(root(page).locator('[data-pp-group]')).toHaveCount(0); await expect(root(page).locator('[data-pp-asks]')).toContainText('6');
    await push(page, root(page).locator('[data-pp-asks]')); await expect(root(page).locator('[data-pp-face]')).toHaveCount(6); await expect(root(page)).not.toContainText('없는 사진'); await page.goBack();
    await push(page, root(page).locator(`[data-pp-person="${A}"]`)); await expect(cells(page)).toHaveCount(4); await expect(root(page).locator('.photos-pp-here')).toContainText('가온 · 4장'); await expect(root(page)).not.toContainText('없는 사진');
    await push(page, page.locator('[data-photos-head-more]').first()); await push(page, page.locator('[data-photos-pp-menu="cover"]')); await expect(box(page).locator('[data-pp-cover]')).toHaveCount(4);
    for (const el of await box(page).locator('.photos-face').all()) await expect(el).toHaveAttribute('data-img-state', 'shown');
    if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/gone-cover-${width}.png`});
    expect(JSON.stringify(s.faces.map(f => [f.id, f.state, f.person_id, f.cluster_id, f.cand_person_id])), '정한 것은 지우지 않는다').toBe(before);
    expect(state.phoneReads.filter(x => [...s.gone].some(id => x.includes(`thumb/${id}?`)))).toEqual([]);
    s.gone.clear(); await page.reload(); await openPhotos(page, width); await people(page); await expect(root(page).locator('[data-pp-person]')).toHaveText(['가온6장', '나래2장']); await expect(root(page).locator('[data-pp-group]')).toHaveText(['3장']); expect(state.errors).toEqual([]);
  });
  test('사진 칸에서 바로 [대표 사진으로]: 꾹 누르면 막대에(마우스는 우클릭 메뉴에), 두 장이면 없고, 되돌리기', async ({page}) => {
    const s = peopleServer({marks: true}), state = await start(page, width, s); await enter(page, 4); const id = s.faces.find(f => f.item_key === 'ms:102').id;
    const cell = root(page).locator('[data-photos-id="ph:102"]');
    if (touch) {
      await hold(page, 1); const cover = page.locator('[data-photos-act-personcover]'); await expect(cover).toBeVisible(); await expect(page.locator('[data-photos-act-share]')).toBeHidden();
      expect(await bar(page).evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true); if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/hold-${width}.png`});
      await page.locator('[data-photos-act-more]').tap(); await expect(page.locator('[data-bar-item="share"]')).toBeVisible(); await page.keyboard.press('Escape');
      await cells(page).nth(0).tap(); await expect(cover).toBeHidden(); await expect(page.locator('[data-photos-act-share]')).toBeVisible(); await cells(page).nth(0).tap(); await cover.tap();
      await expect(page.locator('[data-photos-sel]')).toBeHidden();
    } else { await cell.click({button: 'right'}); if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/right-${width}.png`}); await page.locator('[data-pm-cover]').click(); }
    await expect(page.getByText('대표 사진을 바꿨어요')).toBeVisible();
    await page.getByRole('button', {name: '되돌리기', exact: true}).click(); await expect.poll(() => s.covers).toEqual([id, null]); expect(state.errors).toEqual([]);
  });
  test('대표 사진 바꾸기 창에서도 꾹 누르기·우클릭 = [대표 사진으로]', async ({page}) => {
    const s = peopleServer({marks: true}), state = await start(page, width, s); await enter(page, 4); await push(page, page.locator('[data-photos-head-more]').first()); await push(page, page.locator('[data-photos-pp-menu="cover"]'));
    const c = box(page).locator('[data-pp-cover]').nth(1); await expect(c.locator('.photos-face')).toHaveAttribute('data-img-state', 'shown'); const id = await c.getAttribute('data-pp-cover'), pick = page.locator('[data-ask-pick="cover"]');
    if (touch) { const b = await c.boundingBox(), cdp = await page.context().newCDPSession(page); await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: b.x + 20, y: b.y + 20}]}); await expect(pick).toBeVisible(); await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}); } else await c.click({button: 'right'});
    await expect(pick).toHaveText('대표 사진으로'); if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/cover-menu-${width}.png`}); await push(page, pick); await expect(box(page)).toHaveCount(0); await expect.poll(() => s.people[0].cover_face_id).toBe(id); expect(state.errors).toEqual([]);
  });
});
test.describe('옮긴 사진', () => {
  test.use({...PHONES, viewport: {width: 412, height: 860}});
  test('번호가 바뀐 사진은 서버가 이은 새 사진으로 보이고, 이름은 보내지 않는다(지문만)', async ({page}) => {
    const s = peopleServer({marks: true}), f = s.faces[0]; s.faces.push({...f, id: uid(4001), item_key: 'ms:501', state: 'pending', person_id: null}); s.gone.add(f.item_key.slice(3)); s.links = [[f.item_key, 'ms:501']];
    await start(page, 412, s); await inPerson(page, A, 4); await expect(root(page).locator('[data-photos-id="ph:501"]')).toHaveCount(1); await expect(root(page).locator('.photos-pp-here')).toContainText('4장');
    await expect.poll(() => s.syncs.some(b => b.p_sigs)).toBe(true); const sent = s.syncs.find(b => b.p_sigs).p_sigs; for (const v of Object.values(sent)) expect(v).toMatch(/^[0-9a-f]{32}$/); expect(JSON.stringify(s.syncs)).not.toContain('IMG_');
  });
  test('폰이 사진첩을 다 읽지 못했으면(사진 쪽만 빠진 답) 없어졌다고 알리지 않는다', async ({page}) => {
    const s = peopleServer({marks: true}); await start(page, 412, s); await page.route(/__phone\/[^/]+\/ids/, r => r.fulfill({json: {items: []}})); await people(page);
    await expect.poll(() => s.syncs.length).toBeGreaterThan(0); expect(s.syncs.every(b => !b.p_away && !b.p_back)).toBe(true); expect(s.faces.some(f => f.gone_at)).toBe(false);
  });
  for (const marks of [true, false]) test(`묻는 얼굴의 사진이 하나도 폰에 없으면 묻지 않는다(${marks ? '새' : '옛'} 서버)`, async ({page}) => {
    const s = peopleServer({marks}); for (const f of s.faces.filter(x => x.state === 'pending')) s.gone.add(f.item_key.slice(3)); await start(page, 412, s); await people(page); await expect(root(page).locator('[data-pp-person]')).toHaveCount(2);
    if (!marks) { await root(page).locator('[data-pp-asks]').tap(); await expect(root(page)).toContainText('확인할 사진이 없어요.'); } else await expect(root(page).locator('[data-pp-asks]')).toHaveCount(0);
    await expect(root(page).locator('[data-pp-judge]')).toHaveCount(0); expect(s.faces.filter(f => f.state === 'me')).toHaveLength(2);
  });
  test('폰 목록을 못 읽거나 비어 보이면 지운 것으로 보지 않는다: 묻는 화면은 [다시], 저장 단추는 없고, 다시 읽히면 그대로 묻는다', async ({page}) => {
    const s = peopleServer({marks: true}); await start(page, 412, s); let bad = true; await page.route(/__phone\/[^/]+\/ids/, r => (bad ? r.fulfill({json: {items: []}}) : r.fallback())); await people(page); await root(page).locator('[data-pp-asks]').tap();
    await expect(root(page)).toContainText('확인할 사진을 읽지 못했어요.'); await expect(root(page).locator('[data-pp-judge]')).toHaveCount(0); expect(s.faces.some(f => f.gone_at)).toBe(false);
    bad = false; await root(page).locator('[data-pp-asks-retry]').tap(); await expect(root(page).locator('[data-pp-face]')).toHaveCount(7);
  });
  test('대표 사진 바꾸기: 앞쪽 300장이 모두 지운 사진이어도(옛 서버) 남은 사진이 나온다', async ({page}) => {
    const s = peopleServer({photosA: 310}); for (let i = 0; i < 305; i++) s.gone.add(s.faces[i].item_key.slice(3)); await start(page, 412, s); await people(page); await root(page).locator(`[data-pp-person="${A}"]`).tap(); await menu(page, 'cover');
    await expect(box(page).locator('[data-pp-cover]')).toHaveCount(5); for (const el of await box(page).locator('.photos-face').all()) await expect(el).toHaveAttribute('data-img-state', 'shown');
  });
});

// ---- 눌러 보기에서 나온 것(이슈 5625번) ----
test.describe('볼 사진이 없는 사람·일부 허용', () => {
  test.use({...PHONES, viewport: {width: 412, height: 860}});
  const noneOf = s => { for (const f of s.faces.filter(x => x.person_id === A)) s.gone.add(f.item_key.slice(3)); };
  for (const marks of [true, false]) test(`사진이 모두 없어진 사람은 목록·사람 수·이름 찾기·합치기·더하기에서 빠지고, 돌아오면 다시 나온다(${marks ? '새' : '옛'} 서버)`, async ({page}) => {
    const s = peopleServer({marks}); noneOf(s); await start(page, 412, s); await people(page);
    await expect(root(page).locator('[data-pp-person]')).toHaveText(['나래2장']); await expect(root(page).locator('.photos-pp-head').first()).toHaveText('사람1명'); await expect(root(page).locator('.photos-face[data-none]')).toHaveCount(0);
    await root(page).locator(`[data-pp-group="${G}"]`).tap(); await name(page).fill('가온'); await expect(box(page).locator('[data-pp-add]')).toHaveCount(0); await name(page).fill('나래'); await expect(box(page).locator('[data-pp-add]')).toHaveCount(1); await page.goBack(); await expect(box(page)).toHaveCount(0);
    await root(page).locator(`[data-pp-person="${B}"]`).tap(); await expect(cells(page)).toHaveCount(2); await menu(page, 'merge'); await expect(box(page)).toBeVisible(); await expect(box(page).locator('[data-pp-pick]')).toHaveCount(0); await page.goBack(); await expect(box(page)).toHaveCount(0); await page.goBack();
    await view(page).selectOption('all'); await (await screenFind(page)).fill('가온'); await expect.poll(() => s.finds.length).toBeGreaterThan(0); await expect(root(page).locator('[data-pp-found]')).toHaveCount(0);
    await (await screenFind(page)).fill(''); s.gone.clear(); await page.reload(); await openPhotos(page, 412); await people(page); await expect(root(page).locator('[data-pp-person]')).toHaveText(['가온4장', '나래2장']);
  });
  test('폰 목록을 못 읽은 것은 0장이 아니다: 사람이 그대로 있다', async ({page}) => {
    const s = peopleServer(); noneOf(s); await start(page, 412, s); await page.route(/__phone\/[^/]+\/ids/, r => r.fulfill({status: 500, json: {error: 'query'}})); await people(page); await expect(root(page).locator('[data-pp-person]')).toHaveText(['가온4장', '나래2장']);
  });
  const partial = async (page, s) => { const {state} = await phonePhotosFixture(page, {app: true, can: {access: 'partial'}, before: () => routePeople(page, s)}); await openPhotos(page, 412); return state; };
  test('일부만 허용한 폰: 묻는 사진이 하나도 안 보이면 그렇다고 알리고 [다시]를 되풀이하지 않으며 저장할 수 없다', async ({page}) => {
    const s = peopleServer({marks: true}); for (const f of s.faces.filter(x => x.state === 'pending')) s.gone.add(f.item_key.slice(3)); const state = await partial(page, s), before = JSON.stringify(s.faces.map(f => [f.id, f.state, f.gone_at]));
    await people(page); await root(page).locator('[data-pp-asks]').tap(); await expect(root(page)).toContainText('확인할 사진이 폰에서 선택한 사진에 없어요.'); await expect(root(page)).toContainText('선택하지 않은 사진 7장은 빼고 보여요.'); await expect(root(page).locator('[data-photos-phone-ask]')).toBeVisible();
    await expect(root(page).locator('[data-pp-asks-retry]')).toHaveCount(0); await expect(root(page).locator('[data-pp-judge]')).toHaveCount(0); if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/partial-412.png`});
    await page.goBack(); await expect(root(page).locator('[data-pp-asks]')).toContainText('7'); expect(JSON.stringify(s.faces.map(f => [f.id, f.state, f.gone_at]))).toBe(before); expect(state.errors).toEqual([]);
  });
  test('일부만 허용한 폰: 보이는 얼굴만 묻고 저장하며, 안 보이는 것을 없는 사진이라고 하지 않는다', async ({page}) => {
    const s = peopleServer({marks: true}), ask = s.faces.filter(x => x.cand_person_id === A), first = ask[0]; for (const f of s.faces.filter(x => x.state === 'pending' && x !== first)) s.gone.add(f.item_key.slice(3)); await partial(page, s); await people(page); await root(page).locator('[data-pp-asks]').tap();
    await expect(root(page).locator('[data-pp-face]')).toHaveCount(1); await expect(root(page)).toContainText('선택하지 않은 사진 6장은 빼고 보여요.'); await expect(root(page)).not.toContainText('이 폰에 없는'); await root(page).locator('[data-pp-judge]').tap(); await expect(page.getByText('가온 사진에 1장을 넣었어요')).toBeVisible();
    await expect.poll(() => s.faces.filter(f => f.state === 'me' && f.person_id === A).map(f => f.id)).toEqual([first.id]);
  });
});
for (const width of [344, 412]) test.describe(`막대 ${width}`, () => {
  test.use({...PHONES, viewport: {width, height: 860}});
  test('[대표 사진으로]는 한 줄이고 한 장↔두 장에서 막대 높이가 같다.', async ({page}) => {
    const s = peopleServer(); await start(page, width, s); await inPerson(page, A, 4); await hold(page, 1); const cover = page.locator('[data-photos-act-personcover]'), h = () => bar(page).evaluate(e => e.getBoundingClientRect().height); await expect(cover).toBeVisible();
    const lines = await cover.locator('.kptu-act-tx').evaluate(e => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size; }); expect(lines).toBe(1); const one = await h();
    expect(Math.min(...await bar(page).locator('button:visible').evaluateAll(l => l.map(b => b.getBoundingClientRect().width)))).toBeGreaterThanOrEqual(43.5);
    expect(await bar(page).evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true); if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/bar-one-${width}.png`});
    await cells(page).nth(0).tap(); await expect(cover).toBeHidden(); expect(await h()).toBe(one);
  });
  test('대표 창의 얼굴은 꾹 눌러도 글자처럼 선택되지 않는다', async ({page}) => {
    const s = peopleServer(); await start(page, width, s); await inPerson(page, A, 4); await menu(page, 'cover'); const c = box(page).locator('[data-pp-cover]').first(); await expect(c).toHaveCSS('user-select', 'none'); await expect(c.locator('.photos-face')).toHaveCSS('user-select', 'none');
  });
});
test.describe('우클릭 메뉴 줄 수', () => {
  test.use({userAgent: ANDROID, viewport: {width: 1280, height: 860}, timezoneId: 'Asia/Seoul'});
  test('한 사람 사진의 우클릭 메뉴는 폰·원드라이브 사진 모두 8줄 안쪽이고 [대표 사진으로]가 있다', async ({page}) => {
    const s = peopleServer(); odFace(s, 'AB!s9', 'auto', A, {person_id: A}); const {state} = await phonePhotosFixture(page, {app: true, can: {meta: true, hide: true, ops: true}, before: () => routePeople(page, s)}); await openPhotos(page, 1280); await people(page); await root(page).locator(`[data-pp-person="${A}"]`).click(); await expect(cells(page)).toHaveCount(5);
    for (const id of ['ph:102', 'AB!s9']) {
      await root(page).locator(`[data-photos-id="${id}"]`).click({button: 'right'}); const rows = page.locator('#photosPhotoMenu button:visible'); await expect(rows.filter({hasText: '대표 사진으로'})).toHaveCount(1); await expect(rows.filter({hasText: '공유'})).toHaveCount(1); expect(await rows.count(), (await rows.allTextContents()).join(' · ')).toBeLessThanOrEqual(8);
      await page.keyboard.press('Escape'); await expect(rows).toHaveCount(0);
    }
    expect(state.errors).toEqual([]);
  });
});
