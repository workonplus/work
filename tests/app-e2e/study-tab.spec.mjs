import { test, expect } from '@playwright/test';
import { asUser } from './helpers/session-login.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { studyServer, fakeMic, fakeShell, speakTo, STUDY_NOW, STUDY_FEATURES } from './helpers/study-server.mjs';

// STUDY-TAB(설계 docs/design/study-tab.md): 생활 › 공부 — 한국사 하루치(복습 → 이야기 → 확인 → 문제 → 순서)와 영어 말하기(준비 → 녹음 → 받아쓰기 → 채점).
// 진도·답 기록은 서버, 녹음은 저장하지 않음, 화면을 떠나면 마이크를 놓음, 전체 기능 작업공간 전용. 가짜 서버·가짜 마이크만.
const SIZES = [['폰 412', 412, 915], ['PC 1280', 1280, 900]];
const st = page => page.locator('#studyView .st'), view = page => page.evaluate(() => window.KPTURouter?.current);
const notice = page => page.locator('.kptu-notice:visible').last();
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
async function open(page, [width, height], opts = {}, query = '?view=study') {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = studyServer(page, opts); await fakeMic(page, opts.mic);
  await openHome(page, { menuLayout: null, query, now: STUDY_NOW, features: opts.features || STUDY_FEATURES, beforeLoad: srv.install });
  return { ...srv, errors };
}
// 하루치를 끝까지: 보기는 늘 첫 줄을 누른다(맞고 틀림은 상관없음).
async function finishLesson(page) {
  for (let i = 0; i < 60; i++) {
    // 지금 그려진 것이 무엇인지 기다려서 하나로 정한다: 끝 · [다음] · 순서 맞히기 · 보기.
    const now = await page.waitForFunction(() => {
      const st = document.querySelector('#studyView .st'), text = s => st?.querySelector(s)?.textContent || '';
      return text('.st-title').includes('일차 끝') ? 'end' : st?.querySelector('[data-st-next]') ? 'next' : text('.st-q').startsWith('먼저 일어난') ? 'order' : st?.querySelector('.st-opt') ? 'pick' : '';
    }).then(h => h.jsonValue());
    if (now === 'end') return;
    if (now === 'next') await st(page).locator('[data-st-next]').click();
    else if (now === 'order') for (const b of await st(page).locator('.st-opt').all()) await b.click();
    else { await st(page).locator('.st-opt').first().click(); await expect(st(page).getByRole('button', { name: '모르겠어요' })).toBeHidden(); }
  }
  throw new Error('하루치가 끝나지 않음');
}

for (const [label, ...size] of SIZES) test.describe(label, () => {
  test('한국사: 하루치를 끝까지 하고, 진도는 서버에 남아 새로 고침 뒤에도 그대로', async ({ page }) => {
    const { s, row, errors } = await open(page, size);
    await expect.poll(() => view(page)).toBe('study');
    await expect(st(page).locator('[data-st-tab]')).toHaveText(['한국사', 'NCS', '식물', '텔레마케팅', '영어 말하기', '오답']);
    await expect(st(page).locator('[data-st-go]')).toHaveText('오늘 공부 시작');
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    await st(page).locator('[data-st-go]').click();
    await expect(st(page).locator('.st-story')).toBeVisible(); await expect(st(page).locator('[data-st-tab]').first()).toBeHidden();
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    await finishLesson(page);
    await expect.poll(() => Object.keys(row('history', 'state')?.body.done || {})).toEqual(['0']);
    expect(row('history', 'state').body.cur).toBeNull();
    for (const w of s.writes) expect(w.topic).toBe('history');
    await st(page).locator('[data-st-next]').click();
    await expect(st(page).locator('[data-st-go]')).toHaveText('하나 더 하기');
    await page.reload();
    await expect(st(page).locator('[data-st-go]')).toHaveText('하나 더 하기', { timeout: 10000 });
    expect(errors).toEqual([]);
  });

  test('한국사: 긴 이야기 속에 유물 사진이 보이고, 유물 사진 문제는 이름을 숨겼다가 답한 뒤에 알려 준다', async ({ page }) => {
    const { row, errors } = await open(page, size);
    await st(page).locator('[data-st-go]').click();
    const relics = st(page).locator('.st-story .st-relic'); await expect(relics).toHaveCount(8);
    await expect(relics.first()).toContainText('주먹도끼');
    // 이용 조건 표시: 만든 이·원본·조건문 링크·고친 것
    const by = relics.nth(6).locator('.st-relic-by'); await expect(by).toHaveText('찍은 이 Dorosy2002 · 원본 · CC BY-SA 3.0 · 자르고 줄이고 눕힘, 이 사진도 같은 조건');
    await expect(by.getByRole('link', { name: '원본' })).toHaveAttribute('href', /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/); await expect(by.getByRole('link', { name: 'CC BY-SA 3.0' })).toHaveAttribute('href', /creativecommons\.org\/licenses\/by-sa\/3\.0/);
    // 사진이 늦게 와도 자리가 밀리지 않는다: 칸 높이가 사진과 상관없이 정해져 있다.
    const img = relics.nth(6).locator('img'), box = await img.boundingBox(); expect(Math.round(box.width / box.height * 10)).toBe(15);
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.st-story .st-relic img')].every(i => i.complete && i.naturalWidth > 0))).toBe(true);
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    await st(page).locator('[data-st-quit]').click();
    await st(page).locator('[data-st-relics]').click();
    await expect(st(page).locator('.st-relic img')).toHaveAttribute('alt', '문제 사진'); await expect(st(page).locator('.st-relic figcaption')).toHaveCount(0);
    await expect(st(page).locator('.st-opt')).toHaveCount(4); await st(page).locator('.st-opt').first().click();
    await expect(st(page).locator('.st-why p').first()).not.toBeEmpty();
    await expect.poll(() => Object.keys(row('history', 'state')?.body.box || {}).filter(k => k[0] === 'p').length).toBe(1);
    expect(await overflow(page)).toBeLessThanOrEqual(1); expect(errors).toEqual([]);
  });

  test('한국사: 못 받은 유물 사진은 ↻로 다시 받고, 사진이 올 때까지 문제에 답할 수 없으며 틀린 것으로 남지 않는다', async ({ page }) => {
    const { row, s, errors } = await open(page, size), PICS = '**/study/relics/*.jpg', lost = r => r.abort(); await page.route(PICS, lost);
    const pic = st(page).locator('.st-relic-pic'), again = pic.getByRole('button', { name: '다시 받기' }), opts = st(page).locator('.st-opt'), skip = st(page).getByRole('button', { name: '모르겠어요' });
    await st(page).locator('[data-st-relics]').click(); await expect(opts).toHaveCount(4); await expect(again).toBeVisible();
    for (const b of [...await opts.all(), skip]) await expect(b).toBeDisabled();
    const seen = await st(page).evaluate(e => [...e.querySelectorAll('.st-relic, .st-relic *')].map(x => [x.getAttribute('alt'), x.getAttribute('title'), x.getAttribute('aria-label')].join('')).join(' ') + e.querySelector('.st-relic').textContent);
    for (const name of ['주먹도끼', '토기', '갈돌', '고인돌', '동검', '돌칼', '명도전', '릉비', '돌짐승', '석탑', '순수비', '첨성대', '석가탑']) expect(seen).not.toContain(name);
    await again.click(); await expect(again).toBeVisible(); await expect(opts.first()).toBeDisabled(); expect(s.writes).toEqual([]); // 또 못 받아도 그대로
    await page.unroute(PICS, lost); await again.click(); await expect(pic).toHaveAttribute('data-img-state', 'shown'); await expect(skip).toBeEnabled();
    await opts.first().click(); await expect(st(page).locator('.st-why')).toBeVisible();
    await expect.poll(() => Object.keys(row('history', 'state')?.body.box || {}).length).toBe(1);
    expect(await overflow(page)).toBeLessThanOrEqual(1); expect(errors).toEqual([]);
  });

  test('한국사: 이야기 속 못 받은 유물 사진은 ↻를 누른 그 사진만 다시 받는다', async ({ page }) => {
    const { errors } = await open(page, size), PICS = '**/study/relics/*.jpg', lost = r => r.abort(), pic = st(page).locator('.st-story .st-relic-pic'), again = pic.getByRole('button', { name: '다시 받기' });
    await page.route(PICS, lost); await st(page).locator('[data-st-go]').click(); await expect(again).toHaveCount(8);
    await page.unroute(PICS, lost); await again.first().click(); await expect(pic.first()).toHaveAttribute('data-img-state', 'shown'); await expect(again).toHaveCount(7);
    expect(await overflow(page)).toBeLessThanOrEqual(1); expect(errors).toEqual([]);
  });

  test('말하기 3문제: 저절로 녹음·끝, 받아쓴 글과 채점이 보이고 서버에는 글만 남는다', async ({ page }) => {
    const { s, errors } = await open(page, size, {}, '?view=study&st=speak');
    await expect(st(page).locator('[data-st-tab="speak"]')).toHaveAttribute('aria-pressed', 'true');
    await st(page).locator('[data-st-go]').click();
    await expect(st(page).locator('.st-stage-body img')).toBeVisible();
    // 사진 문제는 장면을 글로 알려 주지 않는다.
    await expect(st(page).locator('.st-stage-body')).toHaveText('');
    for (const no of [7, 11]) { await speakTo(page, no); await expect(st(page).locator('.st-run-head')).toContainText(`${no}번`); }
    await speakTo(page); await expect(st(page).locator('.st-one textarea')).toHaveCount(3);
    await expect(st(page).locator('.st-one textarea').nth(2)).toHaveValue('This is my sample answer number 3.');
    expect(await page.evaluate(() => window.__micStops)).toBe(1);
    await st(page).locator('[data-st-grade]').click();
    await expect(st(page).locator('.st-card').first()).toContainText('어림 등급 IM2');
    await expect(st(page).locator('.st-one').first()).toContainText('3점 중 2점');
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    const [hear, grade] = s.asks; expect(hear.clips).toHaveLength(3); expect(grade.images).toHaveLength(1); expect(grade.items.map(i => i.no)).toEqual([3, 7, 11]);
    await expect.poll(() => s.rows.filter(r => r.topic === 'speaking' && r.body.g).length).toBe(3);
    // 녹음 소리는 받아쓰기 요청에만 실린다.
    expect(JSON.stringify(s.writes)).not.toContain(hear.clips[0].data.slice(0, 60)); expect(JSON.stringify(s.writes)).not.toMatch(/data:|blob:/);
    await st(page).locator('[data-st-quit]').click();
    await expect(st(page).locator('details summary').first()).toContainText('1월 4일 · 3문제');
    expect(errors).toEqual([]);
  });
});

const PHONE = SIZES[0].slice(1);
test('푸는 중 뒤로가기 = 공부 처음 화면, 하다 멈춘 자리에서 이어서', async ({ page }) => {
  const { errors } = await open(page, PHONE);
  await st(page).locator('[data-st-go]').click(); await st(page).locator('[data-st-next]').click();
  await expect(st(page).locator('.st-opt').first()).toBeVisible();
  await page.goBack();
  await expect(st(page).locator('[data-st-go]')).toHaveText('이어서 하기'); await expect(st(page).locator('[data-st-tab]').first()).toBeVisible();
  expect(await view(page)).toBe('study');
  await st(page).locator('[data-st-go]').click(); await expect(st(page).locator('.st-opt').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('말하는 중에 다른 화면으로 가면 마이크를 놓고, 돌아오면 처음 화면', async ({ page }) => {
  const { s, errors } = await open(page, PHONE, {}, '?view=study&st=speak');
  await st(page).locator('[data-st-go]').click(); await expect(st(page).locator('.st-phase')).toHaveText('준비');
  await page.evaluate(async () => { await window.KPTUViewLoader.load('habits'); window.KPTURouter.go('habits'); }); // 화면은 그 프로그램을 처음 받은 뒤에 바뀐다
  await expect.poll(() => page.evaluate(() => window.__micStops)).toBe(1);
  await page.evaluate(() => window.KPTURouter.go('study'));
  await expect(st(page).locator('[data-st-go]')).toBeVisible();
  expect(s.asks).toEqual([]); expect(errors).toEqual([]);
});

test('마이크를 막으면 한 줄로 알리고 처음 화면에 남는다', async ({ page }) => {
  await open(page, PHONE, { mic: { on: false } }, '?view=study&st=speak');
  await st(page).locator('[data-st-go]').click();
  await expect(notice(page)).toContainText('마이크를 허용해야'); await expect(st(page).locator('[data-st-go]')).toBeVisible();
});

test('브라우저가 마이크를 열다 그만둬도(AbortError) 허용하라고 알린다', async ({ page }) => {
  await open(page, PHONE, {}, '?view=study&st=speak');
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('stopped', 'AbortError'); }; });
  await st(page).locator('[data-st-go]').click(); await expect(notice(page)).toContainText('마이크를 허용해야');
});

test('AI가 답하지 못하면 다시 할 단추가 있고, 직접 적어도 채점할 수 있다', async ({ page }) => {
  const { s } = await open(page, PHONE, { ai: { study_hear: () => ({ code: 'upstream' }) } }, '?view=study&st=speak');
  await st(page).locator('[data-st-kind="op"]').click(); await speakTo(page);
  await expect(st(page).locator('.st-one textarea')).toHaveCount(1);
  await expect(st(page).getByRole('button', { name: '받아쓰기 다시' })).toBeVisible();
  await st(page).locator('.st-one textarea').fill('I typed this answer.'); await st(page).locator('[data-st-grade]').click();
  await expect(st(page).locator('.st-one')).toContainText('5점 중 2점');
  expect(s.asks.at(-1).items[0].text).toBe('I typed this answer.');
});

// 화면의 날짜(고정 시계)를 하루 뒤로. 답의 시각 t는 녹음이 끝난 때라 저마다 다르다.
const DAY1 = Date.parse(STUDY_NOW), DAY2 = DAY1 + 864e5, nextDay = page => page.clock.setFixedTime(new Date(DAY2)), times = s => s.rows.filter(r => r.topic === 'speaking').sort((a, b) => a.body.t - b.body.t || a.body.no - b.body.no).map(r => [r.body.no, r.body.t]);
test('날짜를 넘겨 [같은 문제 다시]를 하면 새 답은 그날 기록', async ({ page }) => {
  const { s, errors } = await open(page, PHONE, {}, '?view=study&st=speak');
  await st(page).locator('[data-st-kind="op"]').click(); await speakTo(page); await expect.poll(() => times(s)).toEqual([[11, DAY1]]);
  await nextDay(page); await st(page).getByRole('button', { name: '같은 문제 다시' }).click(); await speakTo(page);
  await expect.poll(() => times(s)).toEqual([[11, DAY1], [11, DAY2]]);
  await st(page).locator('[data-st-quit]').click(); await expect(st(page).locator('details summary')).toHaveText([/^1월 5일 · 1문제/, /^1월 4일 · 1문제/]); expect(errors).toEqual([]);
});

for (const ok of [true, false]) test(`저장 답이 오기 전에 나가도 방금 한 답이 기록에 있다 · 답이 ${ok ? '오면 그대로' : '실패면 알리고 뺀다'}`, async ({ page }) => {
  const { s, errors } = await open(page, PHONE, {}, '?view=study&st=speak'), days = st(page).locator('details summary');
  await st(page).locator('[data-st-kind="op"]').click(); let go; s.hold = new Promise(done => { go = done; }); s.fail = !ok;
  await speakTo(page); await expect(st(page).locator('.st-one textarea')).toHaveValue(/sample answer/); // 받아쓴 글이 보인 때 = 저장을 보낸 때
  await st(page).locator('[data-st-quit]').click(); await expect(days).toHaveText([/^1월 4일 · 1문제/]); go();
  if (ok) { await expect.poll(() => times(s)).toEqual([[11, DAY1]]); await expect(days).toHaveText([/^1월 4일 · 1문제/]); }
  else { await expect(notice(page)).toContainText('답 기록을 저장하지 못했어요'); await expect(days).toHaveCount(0); }
  expect(errors).toEqual([]);
});

test('저장이 안 되면 알리고 다시 저장하면 남는다', async ({ page }) => {
  const { s, row } = await open(page, PHONE); s.fail = true;
  await st(page).locator('[data-st-go]').click();
  await expect(notice(page)).toContainText('진도를 저장하지 못했어요');
  s.fail = false; await notice(page).getByRole('button', { name: '다시 저장' }).click();
  await expect.poll(() => row('history', 'state')?.body.cur?.i).toBe(0);
});

test('전체 기능 작업공간이 아니면 메뉴도 길도 없다', async ({ page }) => {
  asUser(page); // 시험 계정은 기본이 전체 기능이라 없는 계정은 따로 밝힌다
  const { s } = await open(page, [1280, 900], { full: false, features: ['life'] });
  await expect.poll(() => view(page)).toBe('home'); await expect(page.locator('#studyView')).toHaveCount(0);
  await expect(page.locator('#appNav [data-nav-key^="study"]:visible')).toHaveCount(0); expect(s.writes).toEqual([]);
});

// 폰 앱(웹뷰) 흉내: 사용자 에이전트와 앱 다리만 가짜. 앱이 마이크를 빌려 주는 조건은 폰 앱 단위 시험(MicRulesTest)이 본다.
const APP_UA = 'Mozilla/5.0 (Linux; Android 16; SM-F956N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 KPTUAndroid/0.5.74 KPTUVoice/2 KPTUHealth/3 KPTUMic/1 KPTUIcon/1';
const SPEAK = '?view=study&st=speak', toApp = page => page.evaluate(() => window.__toApp), stops = page => page.evaluate(() => window.__micStops);
test.describe('폰 앱', () => {
  test.use({ userAgent: APP_UA });

  test('녹음할 수 있는 판은 막지 않고, 다 쓰면 앱에 알린다', async ({ page }) => {
    await fakeShell(page); const { errors } = await open(page, PHONE, {}, SPEAK);
    await expect(st(page).locator('[data-st-go]')).toBeEnabled(); await expect(st(page).locator('.st-note')).toHaveCount(0);
    await st(page).locator('[data-st-kind="op"]').click(); await speakTo(page);
    await expect(st(page).locator('.st-one textarea')).toHaveValue(/sample answer/);
    expect(await toApp(page)).toEqual(['mic:hello', 'mic:done']); expect(await stops(page)).toBe(1); expect(errors).toEqual([]);
  });

  test('앱이 마이크를 놓으라고 하면 바로 놓고 처음 화면으로', async ({ page }) => {
    await fakeShell(page); const { s, errors } = await open(page, PHONE, {}, SPEAK);
    await st(page).locator('[data-st-go]').click(); await expect(st(page).locator('.st-phase')).toHaveText('준비');
    await page.evaluate(() => window.__app('mic:away'));
    expect(await stops(page)).toBeGreaterThan(0); expect(await toApp(page)).toContain('mic:done');
    await expect(st(page).locator('[data-st-go]')).toBeVisible(); await expect(notice(page)).toContainText('마이크가 꺼져서 멈췄어요');
    expect(s.asks).toEqual([]); expect(errors).toEqual([]);
  });

  test('하던 답이 있으면 끝낸 답까지 확인으로 넘기고, 돌아왔을 때 알린다', async ({ page }) => {
    await fakeShell(page); const { errors } = await open(page, PHONE, {}, SPEAK);
    await st(page).locator('[data-st-go]').click(); await speakTo(page, 7);
    await page.evaluate(() => { window.__hidden = true; Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__hidden }); document.dispatchEvent(new Event('visibilitychange')); });
    expect(await stops(page)).toBeGreaterThan(0);
    await expect(st(page).locator('.st-one textarea')).toHaveCount(1); await expect(st(page).locator('.st-one textarea')).toHaveValue(/sample answer/);
    await page.evaluate(() => { window.__hidden = false; document.dispatchEvent(new Event('visibilitychange')); });
    await expect(notice(page)).toContainText('마이크를 껐어요'); expect(errors).toEqual([]);
  });

  const cutAt = async (page, no) => { await speakTo(page, no); await page.evaluate(() => window.__app('mic:away')); };
  test('통화·말로 남기기가 가져가면 까닭을 말하고, 끊긴 문제부터 이어서 끝까지 한다', async ({ page }) => {
    await fakeShell(page, 'busy'); const { s, errors } = await open(page, PHONE, {}, SPEAK), rest = st(page).locator('[data-st-rest]'), fields = st(page).locator('.st-one textarea');
    await st(page).locator('[data-st-go]').click(); await cutAt(page, 7);
    await expect(notice(page)).toContainText('통화나 말로 남기기가 마이크를 써서 멈췄어요'); await expect(fields).toHaveValue(/sample answer/);
    await expect(st(page)).toContainText('7번에서 멈췄어요'); await expect(rest).toHaveText('남은 2문제 이어서 하기'); expect(await overflow(page)).toBeLessThanOrEqual(1);
    await fields.fill('My own fixed words.'); await rest.click(); await expect(st(page).locator('.st-run-head')).toContainText('7번');
    await speakTo(page); await expect(fields).toHaveCount(3); await expect(rest).toHaveCount(0); await expect(fields.nth(2)).toHaveValue(/sample answer/); await expect(fields.nth(0)).toHaveValue('My own fixed words.');
    expect(s.asks.map(a => a.clips.length)).toEqual([1, 2]); await expect.poll(() => s.rows.filter(r => r.topic === 'speaking').length).toBe(3); expect(errors).toEqual([]);
  });

  test('전체 모의가 끊겨도 남은 문제를 이어서 하고, 이어서 하는 중에도 나갈 때 묻는다', async ({ page }) => {
    await fakeShell(page); const { errors } = await open(page, PHONE, {}, SPEAK);
    await st(page).locator('[data-st-mock]').click(); await cutAt(page, 3);
    await expect(st(page).locator('.st-one textarea')).toHaveCount(2); await expect(st(page)).toContainText('3번에서 멈췄어요');
    await st(page).locator('[data-st-rest]').click(); await expect(st(page).locator('.st-run-head')).toContainText('3번');
    await st(page).locator('[data-st-quit]').click(); await expect(page.locator('.kptu-ask:visible')).toContainText('모의를 그만할까요?'); expect(errors).toEqual([]);
  });

  test('멈춘 모의는 답이 다 저장됐어도 나가기·다시 하기·뒤로가기에서 남은 문제를 묻고, 묻는 글은 낱말 가운데서 꺾이지 않는다', async ({ page }) => {
    await fakeShell(page); const { s, errors } = await open(page, PHONE, {}, SPEAK), box = page.locator('.kptu-ask:visible');
    await st(page).locator('[data-st-mock]').click(); await cutAt(page, 3); await expect.poll(() => times(s).length).toBe(2);
    for (const [go, text] of [[() => st(page).locator('[data-st-quit]').click(), '모의를 그만할까요?'], [() => st(page).getByRole('button', { name: '같은 문제 다시' }).click(), '다시 시작할까요?'], [() => page.goBack(), '모의를 그만할까요?']]) {
      await go(); await expect(box.locator('.kptu-ask-text')).toHaveText(`${text} 남은 9문제는 이어서 할 수 없어요`);
      // 낱말마다 한 줄에 다 들어 있는가(꺾인 낱말은 네모가 둘)
      expect(await box.locator('.kptu-ask-text').evaluate(p => { const t = p.firstChild; return [...t.data.matchAll(/\S+/g)].filter(m => { const r = document.createRange(); r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size > 1; }).map(m => m[0]); })).toEqual([]);
      await box.getByRole('button', { name: '머물기' }).click(); await expect(box).toHaveCount(0); await expect(st(page).locator('[data-st-rest]')).toBeVisible();
    }
    await st(page).locator('[data-st-quit]').click(); await box.getByRole('button', { name: '나가기' }).click(); await expect(st(page).locator('[data-st-go]')).toBeVisible(); expect(errors).toEqual([]);
  });

  test('채점한 뒤 이어서 하면 새 답이 없을 때는 등급이 그대로, 있으면 다시 채점하라고 알리고 채점하면 등급이 나온다', async ({ page }) => {
    await fakeShell(page); const { s, errors } = await open(page, PHONE, {}, SPEAK), rest = st(page).locator('[data-st-rest]'), grade = st(page).locator('[data-st-grade]'), fields = st(page).locator('.st-one textarea'), level = st(page).getByText('어림 등급 IM2'), again = st(page).getByText('채점하지 않은 답이 있어요');
    await st(page).locator('[data-st-go]').click(); await cutAt(page, 7); await expect(fields).toHaveValue(/sample/); await expect(again).toHaveCount(0);
    await grade.click(); await expect(level).toBeVisible();
    await rest.click(); await cutAt(page, 7); await expect(rest).toHaveText('남은 2문제 이어서 하기'); await expect(level).toBeVisible(); await expect(again).toHaveCount(0);
    await rest.click(); await cutAt(page, 11); await expect(fields).toHaveCount(2); await expect(again).toBeVisible(); await expect(level).toHaveCount(0); await expect(st(page).getByText('3점 중 2점')).toHaveCount(1);
    await expect(fields.nth(1)).toHaveValue(/sample/); await grade.click(); await expect(level).toBeVisible(); await expect(again).toHaveCount(0); expect(s.asks.at(-1).items.map(i => i.no)).toEqual([3, 7]); expect(errors).toEqual([]);
  });

  test('채점하는 동안은 이어서 하기와 다시 하기를 막고, 점수가 오면 풀린다', async ({ page }) => {
    let send; const wait = new Promise(r => { send = r; }), ai = { study_grade: async b => { await wait; return { items: b.items.map(() => ({ score: 2, max: 3, good: '좋아요.', cut: [], fix: [], better: '' })), level: 'IM2', why: '끝냈어요.', next: '이유를 붙이세요.' }; } };
    await fakeShell(page); const { errors } = await open(page, PHONE, { ai }, SPEAK), rest = st(page).locator('[data-st-rest]'), again = st(page).getByRole('button', { name: '같은 문제 다시' });
    await st(page).locator('[data-st-go]').click(); await cutAt(page, 7); await expect(st(page).locator('.st-one textarea')).toHaveValue(/sample/);
    await st(page).locator('[data-st-grade]').click(); await expect(st(page)).toContainText('채점하는 중…'); await expect(rest).toBeDisabled(); await expect(again).toBeDisabled();
    send(); await expect(st(page)).toContainText('3점 중 2점'); await expect(rest).toBeEnabled(); await expect(again).toBeEnabled(); expect(errors).toEqual([]);
  });

  test('날짜를 넘겨 이어서 하면 앞 답은 녹음한 날, 새 답은 이어서 한 날', async ({ page }) => {
    let down = true; const ai = { study_hear: b => (down ? { code: 'upstream' } : { texts: b.clips.map(() => 'This is my sample answer.') }) };
    await fakeShell(page); const { s, errors } = await open(page, PHONE, { ai }, SPEAK);
    await st(page).locator('[data-st-go]').click(); await cutAt(page, 7); await expect(st(page).getByRole('button', { name: '받아쓰기 다시' })).toBeVisible(); expect(times(s)).toEqual([]);
    down = false; await nextDay(page); await st(page).locator('[data-st-rest]').click(); await speakTo(page); // 앞 답도 이튿날에야 받아쓴다
    await expect.poll(() => times(s)).toEqual([[3, DAY1], [7, DAY2], [11, DAY2]]); expect(errors).toEqual([]);
  });

  test('다시 묻지 않게 거절했으면 폰 설정으로 가는 단추가 있다', async ({ page }) => {
    await fakeShell(page, 'blocked'); await open(page, PHONE, { mic: { on: false } }, SPEAK);
    await st(page).locator('[data-st-go]').click();
    await expect(notice(page)).toContainText('폰 설정의 권한에서'); await notice(page).getByRole('button', { name: '설정 열기' }).click();
    expect(await toApp(page)).toContain('mic:settings'); await expect(st(page).locator('[data-st-go]')).toBeEnabled();
  });

  test('통화나 말로 남기기가 쓰고 있으면 그렇게 알린다', async ({ page }) => {
    await fakeShell(page, 'busy'); await open(page, PHONE, { mic: { on: false } }, SPEAK);
    await st(page).locator('[data-st-go]').click(); await expect(notice(page)).toContainText('마이크를 쓰고 있어요');
  });
});
test.describe('옛 폰 앱', () => {
  test.use({ userAgent: APP_UA.replace('0.5.74', '0.5.73').replace(' KPTUMic/1', '') });
  test('새 앱을 받으라고 알리고 앱 정보를 연다', async ({ page }) => {
    await fakeShell(page); await open(page, PHONE, {}, SPEAK);
    await expect(st(page).locator('.st-note')).toContainText('새 앱을 받으면 녹음할 수 있어요'); await expect(st(page).locator('[data-st-go]')).toBeDisabled();
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    await st(page).locator('[data-st-app-info]').click(); await expect(page.locator('#appInfoModal [data-apinfo-check]')).toBeVisible();
  });
});
test.describe('플레이 판', () => {
  test.use({ userAgent: APP_UA.replace(' KPTUMic/1', '') + ' WorkOnPlay' });
  test('브라우저로 열라고만 알린다', async ({ page }) => {
    await fakeShell(page); await open(page, PHONE, {}, SPEAK);
    await expect(st(page).locator('.st-note')).toContainText('폰 브라우저나 PC에서'); await expect(st(page).locator('[data-st-app-info]')).toHaveCount(0); await expect(st(page).locator('[data-st-go]')).toBeDisabled();
  });
});
