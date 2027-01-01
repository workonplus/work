import {test, expect} from '@playwright/test';
import {openShareApp, shareIn, pressBack, viewNow, notice, listOf, ANDROID, ID, ID2, NEW, OLD, NOTE, SB} from './helpers/share-app.mjs';

// SHARE-저장하나(요청 4992, 2026-12-23 사용자 결정): 저장 칸은 'WORK ON+ 저장한 글' 하나. 옛 앱의 'WORK ON+ 저장'(target news)도 저장한 글에 넣는다.
// 다른 앱에서 공유해 들어오면 앱이 꺼져 있었든 뒤에 켜져 있었든 넣은 곳의 화면으로 가고(쓰던 글이 있을 때만 그대로), 거기서 뒤로 한 번이면 공유하던 앱이다.
// 앱 다리·서버는 흉내(합성 주소). 실기기 확인은 PR 본문.
test.use({userAgent: ANDROID, viewport: {width: 412, height: 915}, hasTouch: true});
const row = (page, id) => page.locator(`#readingView [data-rd-pick="${id}"]`);
const first = page => page.locator('#readingView [data-rd-pick]').first();
// 저장한 글 화면 묶음을 미리 받아 둔다(앱도 쉬는 틈에 받는다): 화면 파일 수십 개를 받는 시간이 '줄이 보이나'를 기다리는 시간에 섞이지 않게.
const opened = page => page.evaluate(() => window.KPTUViewLoader.load('reading').then(() => true));
const ready = page => expect.poll(() => page.evaluate(() => typeof window.KPTUShareIntake?.arrive)).toBe('function');

test.describe('앱이 꺼져 있었음(새로 열림)', () => {
  for (const [name, target, query, view] of [
    ['옛 앱의 저장(news)', 'news', `?view=basket&share=${ID}`, 'reading'],
    ['옛 앱의 저장한 글', 'reading', `?view=basket&share=${ID}`, 'reading'],
    ['새 앱의 저장한 글', 'reading', `?view=reading&share=${ID}`, 'reading'],
  ]) test(`${name}: 처음부터 저장한 글이 열리고(잊지 말기를 그리지 않음) 방금 넣은 줄이 맨 위, 뒤로 한 번이면 공유하던 앱`, async ({page}) => {
    const {s, errors} = await openShareApp(page, {pending: listOf(target), query});
    await expect(notice(page)).toContainText('저장한 글에 넣었어요');
    await expect(first(page)).toHaveAttribute('data-rd-pick', NEW);
    expect(await viewNow(page)).toBe(view);
    expect(await page.evaluate(() => window.__seen)).toEqual(['readingView']);
    expect(s.adds.map(a => [a.url, a.title])).toEqual([['https://news.example.org/a/9', '합성 기사 제목']]);
    // 요청 4992: save_url은 방금 넣은 그 줄을 기사에 잇는 데만(줄 id와 함께, 한 번).
    await expect.poll(() => s.links).toEqual([{url: 'https://news.example.org/a/9', reading: NEW, title: '합성 기사 제목'}]);
    await expect.poll(() => s.imports).toEqual(['https://news.example.org/a/9']);
    expect(new URL(page.url()).searchParams.has('share')).toBe(false);
    expect(await pressBack(page)).toEqual({took: true, left: true});
    // 나중에 앱을 직접 열어 뒤로 가면 지금까지처럼 홈이다.
    expect(await pressBack(page)).toEqual({took: true, left: false});
    await expect.poll(() => viewNow(page)).toBe('home');
    expect(errors).toEqual([]);
  });

  test('할 일 칸은 할 일 화면, 기본 공유는 노트 화면에서 연다', async ({page}) => {
    const {errors} = await openShareApp(page, {pending: listOf('task'), query: `?view=basket&share=${ID}`});
    await expect(page.locator('#shareTargetDialog')).toBeVisible();
    expect(await viewNow(page)).toBe('tasks');
    expect(errors).toEqual([]);
  });
  test('기본 공유(노트로 보내기): 노트 화면에서 그 노트가 있는 자리로', async ({page}) => {
    const {s, errors} = await openShareApp(page, {pending: listOf('basket'), query: `?view=basket&share=${ID}`});
    await expect(notice(page)).toContainText('노트에 넣었어요');
    expect(await viewNow(page)).toBe('basket:note');
    await expect(page.locator(`#noteRows [data-nx-note="${NOTE}"]`)).toBeVisible();
    expect(s.notes).toHaveLength(1);
    await expect.poll(() => page.evaluate(() => !!document.querySelector('[data-journal-flash]'))).toBe(true);
    expect((await pressBack(page)).left).toBe(true);
    expect(errors).toEqual([]);
  });

  test('로그인하고 돌아온 첫 화면(번호 없는 주소)에서도 든 공유가 저장한 글로 이어진다', async ({page}) => {
    const {s, errors} = await openShareApp(page, {pending: listOf('reading'), query: '?view=basket&handoff=x', before: async p => {
      // 로그인 교환 자체는 다른 시험이 본다. 여기서는 주소에 handoff가 있던 시작만 흉내 낸다.
      await p.route(SB + '/functions/v1/auth-handoff**', route => route.fulfill({status: 400, json: {ok: false}}));
    }});
    await expect.poll(() => s.adds.length).toBe(1);
    await expect.poll(() => viewNow(page)).toBe('reading');
    expect(errors).toEqual([]);
  });
});

test.describe('앱이 뒤에 켜져 있었음', () => {
  for (const [name, go, was] of [
    ['홈', null, 'home'],
    ['일정', p => p.evaluate(() => window.KPTURouter.go('calendar', {source: 'delegated'})), 'calendar'],
    ['잊지 말기', p => p.evaluate(() => window.KPTURouter.go('basket', {source: 'delegated'})), 'basket'],
    ['저장한 글의 다른 글을 읽던 중', p => p.evaluate(id => window.KPTURouter.openFrom('reading', () => window.KPTUReading.open(id)), OLD), 'reading'],
    ['열린 메뉴', p => p.locator('#mobileMenuTab').click(), 'home'],
  ]) test(`보던 화면 ${name}: 저장한 글로 옮기고 방금 넣은 줄을 밝힌다, 뒤로 한 번이면 공유하던 앱, 그다음 뒤로는 보던 화면`, async ({page}) => {
    const {s, errors} = await openShareApp(page);
    await ready(page);
    if (go) await go(page);
    await expect.poll(() => viewNow(page)).toBe(was);
    if (was === 'reading') await expect(page.locator('#readingView .rd-title')).toHaveText('예전에 저장한 글');
    if (name === '열린 메뉴') await expect(page.locator('#mobileMenuTab')).toHaveAttribute('aria-expanded', 'true');
    expect(await shareIn(page, listOf('news'))).toBe(true);
    await expect(notice(page)).toContainText('저장한 글에 넣었어요');
    await expect.poll(() => viewNow(page)).toBe('reading');
    await expect(first(page)).toHaveAttribute('data-rd-pick', NEW);
    await expect(row(page, NEW)).toBeVisible();
    await expect(row(page, NEW)).toHaveAttribute('data-journal-flash', '');
    await expect(page.locator('#mobileMenuTab')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('[data-opening-view]')).toHaveCount(0);
    expect(s.adds).toHaveLength(1);
    await page.waitForTimeout(200);
    expect(await pressBack(page)).toEqual({took: true, left: true});
    expect(await viewNow(page)).toBe('reading');
    if (was !== 'reading') { await pressBack(page); await expect.poll(() => viewNow(page)).toBe(was); }
    expect(errors).toEqual([]);
  });

  test('옮기는 동안 앞 화면이 보이지 않게 바로 덮는다', async ({page}) => {
    await openShareApp(page);
    await ready(page);
    const covered = await page.evaluate(l => { window.__pending = l; window.KPTUShareIntake.arrive(l.id); return !!document.querySelector('[data-opening-view]'); }, listOf('reading'));
    expect(covered).toBe(true);
    await expect.poll(() => viewNow(page)).toBe('reading');
    await expect(page.locator('[data-opening-view]')).toHaveCount(0);
  });

  test('화면이 막 떠서 물은 것의 답(없음)이 공유 뒤에 와도 저장한 글로 옮긴다', async ({page}) => {
    const {s} = await openShareApp(page, {holdAnswers: true});
    await ready(page);
    await expect.poll(() => page.evaluate(() => window.__sent.includes('share:get:'))).toBe(true);
    expect(await shareIn(page, listOf('reading'))).toBe(true);
    await expect.poll(() => page.evaluate(id => window.__sent.includes('share:get:' + id), ID)).toBe(true);
    expect(await page.evaluate(() => new Promise(r => setTimeout(() => r(window.__letAnswers()))))).toEqual(['share:none', 'share:list']);
    await expect.poll(() => viewNow(page)).toBe('reading');
    await expect(row(page, NEW)).toBeVisible();
    await expect(page.locator('[data-opening-view]')).toHaveCount(0);
    expect(s.adds).toHaveLength(1);
  });

  test('알림 [열기]는 그 글, 뒤로 = 목록, 한 번 더 = 공유하던 앱', async ({page}) => {
    const {errors} = await openShareApp(page);
    await ready(page);
    await shareIn(page, listOf('reading'));
    await expect(first(page)).toHaveAttribute('data-rd-pick', NEW);
    await notice(page).getByRole('button', {name: '열기'}).click();
    await expect(page.locator('#readingView [data-rd-detail] .rd-title')).toHaveText('합성 기사 제목');
    await page.waitForTimeout(300);
    expect(await pressBack(page)).toEqual({took: true, left: false});
    await expect(row(page, NEW)).toBeVisible();
    await page.waitForTimeout(200);
    expect((await pressBack(page)).left).toBe(true);
    expect(errors).toEqual([]);
  });

  test('기사에 이은 글의 알림 [열기]: 읽을 거리 글 보기, 뒤로 = 저장한 글, 한 번 더 = 공유하던 앱', async ({page}) => {
    const {s, errors} = await openShareApp(page, {link: true});
    await ready(page);
    await shareIn(page, listOf('reading'));
    await expect.poll(() => s.rows[0].news_article_id).not.toBe(null);
    await expect(first(page)).toHaveAttribute('data-rd-pick', NEW);
    await page.waitForTimeout(500);
    await notice(page).getByRole('button', {name: '열기'}).click();
    await expect.poll(() => viewNow(page)).toBe('outside');
    await page.waitForTimeout(300);
    expect((await pressBack(page)).left).toBe(false);
    await expect.poll(() => viewNow(page)).toBe('reading');
    await page.waitForTimeout(200);
    expect((await pressBack(page)).left).toBe(true);
    expect(errors).toEqual([]);
  });

  // 쓰던 글: 진짜로 칸에 글을 써 둔 채 공유가 들어온다. 저장이 끝나고도 한참(늦은 옮김까지) 그대로인지 본다.
  const typed = async (page, box) => { await box.click(); await page.keyboard.type('쓰던 글'); return box; };
  for (const [name, view, write] of [
    ['새 노트 창', 'basket:note', async p => {
      await p.evaluate(() => window.KPTURouter.go('basket', {source: 'delegated', sub: 'note'}));
      await expect.poll(() => viewNow(p)).toBe('basket:note');
      await p.evaluate(() => window.KPTUQuickWrite.open('note'));
      return typed(p, p.locator('#edWindow [contenteditable="true"]').first());
    }],
    ['할 일 창', 'home', async p => {
      await p.evaluate(() => window.KPTUQuickWrite.open('task'));
      return typed(p, p.locator('.modal:not(.hidden) input[type="text"], .modal:not(.hidden) textarea, dialog[open] input, dialog[open] textarea').first());
    }],
    ['저장한 글 [수정] 칸', 'reading', async p => {
      await p.evaluate(id => window.KPTURouter.openFrom('reading', () => window.KPTUReading.open(id)), OLD);
      await p.locator('#readingView [data-rd-head-more]').click();
      await p.getByRole('button', {name: '수정', exact: true}).click();
      return typed(p, p.locator('#readingView [data-rd-edit-form] input[name="title"]'));
    }],
  ]) test(`쓰던 글이 있으면(${name}) 옮기지 않고 알림만, 글은 그대로`, async ({page}) => {
    const {s, errors} = await openShareApp(page);
    await ready(page);
    const box = await write(page);
    await shareIn(page, listOf('reading'));
    await expect(notice(page)).toContainText('저장한 글에 넣었어요');
    await page.waitForTimeout(2000);
    expect(s.adds).toHaveLength(1);
    expect(await viewNow(page)).toBe(view);
    await expect(box).toBeVisible();
    expect(await box.evaluate(el => el.value ?? el.textContent)).toContain('쓰던 글');
    await expect(page.locator('[data-opening-view]')).toHaveCount(0);
    expect(await page.evaluate(() => window.__sent.includes('share:back'))).toBe(false);
    expect(errors).toEqual([]);
  });

  test('노트 칸: 작은 창에서 [저장]하면 노트 화면의 그 노트로, 뒤로 한 번이면 공유하던 앱', async ({page}) => {
    const {s, errors} = await openShareApp(page);
    await ready(page);
    await shareIn(page, listOf('note'));
    const dialog = page.locator('#shareTargetDialog');
    await expect(dialog).toBeVisible();
    expect(await viewNow(page)).toBe('basket:note');
    await dialog.getByRole('button', {name: '저장'}).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator(`#noteRows [data-nx-note="${NOTE}"]`)).toBeVisible();
    expect(s.notes).toHaveLength(1);
    await page.waitForTimeout(300);
    expect((await pressBack(page)).left).toBe(true);
    expect(errors).toEqual([]);
  });
});

test('이미 있는 글: 한 줄 그대로, 그 줄을 밝힌다', async ({page}) => {
  const {s, errors} = await openShareApp(page);
  await ready(page);
  await opened(page);
  await shareIn(page, listOf('reading', {text: 'http://news.example.org/old?utm_medium=app#c'}));
  await expect(notice(page)).toContainText('이미 저장한 글에 있어요');
  await expect(row(page, OLD)).toHaveAttribute('data-journal-flash', '');
  expect(s.rows).toHaveLength(1);
  expect(s.imports).toEqual([]);
  expect(errors).toEqual([]);
});

test('주소가 없으면 저장하지 않고 [노트로 넣기]를 누를 때만 새 노트로', async ({page}) => {
  const {s, errors} = await openShareApp(page);
  await ready(page);
  await shareIn(page, listOf('news', {subject: '', text: '주소 없는 합성 메모'}));
  await expect(notice(page)).toContainText('읽을 글 주소가 없어요');
  expect(s.adds).toEqual([]);
  expect(s.notes).toEqual([]);
  await notice(page).getByRole('button', {name: '노트로 넣기'}).click();
  await expect.poll(() => s.notes.length).toBe(1);
  await expect.poll(() => viewNow(page)).toBe('basket:note');
  expect(errors).toEqual([]);
});

test('저장이 실패하면 [다시], 다시 누르면 한 줄만 생기고 목록에 보인다', async ({page}) => {
  const {s, errors} = await openShareApp(page, {failAdd: 1});
  await ready(page);
  await shareIn(page, listOf('reading'));
  await expect(notice(page)).toContainText('저장한 글에 넣지 못했어요');
  await notice(page).getByRole('button', {name: '다시'}).click();
  await expect(notice(page)).toContainText('저장한 글에 넣었어요');
  await expect(row(page, NEW)).toBeVisible();
  expect(s.rows).toHaveLength(2);
  expect(errors).toEqual([]);
});

test('같은 공유를 두 번 알려도 한 번만 넣고, 이어서 온 다음 공유는 따로 넣는다', async ({page}) => {
  const {s, errors} = await openShareApp(page);
  await ready(page);
  await page.evaluate(l => { window.__pending = l; window.KPTUShareIntake.arrive(l.id); window.KPTUShareIntake.arrive(l.id); }, listOf('reading'));
  await expect(first(page)).toHaveAttribute('data-rd-pick', NEW);
  await shareIn(page, listOf('reading', {id: ID2, subject: '둘째 합성 기사', text: 'https://news.example.org/a/10'}));
  await expect(first(page)).toContainText('둘째 합성 기사');
  expect(s.adds.map(a => a.url)).toEqual(['https://news.example.org/a/9', 'https://news.example.org/a/10']);
  expect(errors).toEqual([]);
});

test('막힌 글: 본문을 못 가져왔다고 알리고, 글 [수정]에서 본문을 붙여 넣을 수 있다', async ({page}) => {
  const {s, errors} = await openShareApp(page, {importState: 'bot_check'});
  await ready(page);
  await shareIn(page, listOf('reading'));
  await expect(notice(page)).toContainText('본문을 못 가져왔어요(원문 링크로 보기)');
  await notice(page).getByRole('button', {name: '열기'}).click();
  await page.locator('#readingView [data-rd-head-more]').click();
  await page.getByRole('button', {name: '수정', exact: true}).click();
  const body = page.locator('#readingView textarea[name="body"]');
  await body.fill('붙여 넣은 본문 첫 줄\n\n둘째 줄');
  await page.locator('#readingView [data-rd-edit-form]').getByRole('button', {name: '저장'}).click();
  await expect(page.locator('#readingView [data-rd-prose]')).toContainText('붙여 넣은 본문 첫 줄');
  expect(s.rows[0]).toMatchObject({body: '붙여 넣은 본문 첫 줄\n\n둘째 줄', body_state: 'ok'});
  expect(errors).toEqual([]);
});

test('막힌 글이어도 읽을 거리에 같은 주소의 본문이 이미 있으면 그 본문을 넣는다', async ({page}) => {
  const ART = 'c9920000-0000-4000-8000-000000000001';
  const {s, errors} = await openShareApp(page, {importState: 'paywall', before: (p, st) => { st.news = [{id: ART}]; st.bodies = {x: {article_id: ART, state: 'ok', blocks: [{t: 'p', text: '모아 둔 본문'}]}}; }});
  await ready(page);
  await shareIn(page, listOf('reading'));
  await expect.poll(() => s.rows[0].body).toBe('모아 둔 본문');
  expect(s.rows[0].body_state).toBe('ok');
  expect(errors).toEqual([]);
});

test.describe('인터넷이 끊겨 화면 조각을 못 받음', () => {
  // 브라우저에 따라 한 번 못 받은 조각은 화면을 새로 열 때까지 다시 받지 않는다. 그 경우를 늘 만든다: 화면을 새로 열기 전에는 계속 못 받는다.
  for (const [name, target, file, text] of [['저장한 글', 'reading', 'reading-data.js', '저장한 글에 넣지 못했어요'], ['할 일', 'task', 'share-target.js', '넣지 못했어요'], ['노트', 'basket', 'basket-upload.js', '노트에 넣지 못했어요']])
    for (const how of ['[다시]', '다시 연결됨']) test(`${name}: 덮개가 남지 않고 알리며, ${how}이면 이어서 넣는다`, async ({page}) => {
      let down = true;
      await page.route(url => url.pathname.endsWith('/app/' + file), route => down ? route.abort() : route.fallback());
      const {s} = await openShareApp(page);
      await ready(page);
      await shareIn(page, listOf(target));
      await expect(notice(page)).toContainText(text);
      await expect(page.locator('[data-opening-view]')).toHaveCount(0);
      expect([s.adds, s.notes]).toEqual([[], []]);
      expect(await page.evaluate(() => !!window.__pending)).toBe(true);
      page.once('framenavigated', () => { down = false; });
      if (how === '[다시]') await notice(page).getByRole('button', {name: '다시'}).click();
      else await page.evaluate(() => window.dispatchEvent(new Event('online')));
      if (target === 'task') await expect(page.locator('#shareTargetDialog')).toBeVisible({timeout: 30000});
      else {
        await expect.poll(() => (target === 'reading' ? s.adds : s.notes).length, {timeout: 30000}).toBe(1);
        if (target === 'reading') await expect(row(page, NEW)).toBeVisible();
        await expect.poll(() => page.evaluate(() => window.__pending)).toBe(null);
      }
      expect(down).toBe(false);
    });
  test('저장 요청이 끊기면 알림을 오래 두고, 다시 연결되면 한 번만 넣는다', async ({page}) => {
    const {s} = await openShareApp(page, {failAdd: 1});
    await ready(page);
    await opened(page);
    await shareIn(page, listOf('reading'));
    await expect(notice(page)).toContainText('저장한 글에 넣지 못했어요');
    await page.evaluate(() => { window.dispatchEvent(new Event('online')); window.dispatchEvent(new Event('online')); });
    await expect(row(page, NEW)).toBeVisible();
    expect(s.adds).toHaveLength(2);
    expect(s.rows).toHaveLength(2);
  });
  // 흔들림(12/27·12/28 합치기 줄): 먼저 떠난 읽기가 목록은 받고 뒤따르는 휴지통 수를 기다리는 사이 글이 들어가면, 그 옛 읽기가 늦게 끝나며 새 목록을 덮어 방금 넣은 줄이 사라졌다.
  test('먼저 떠난 읽기가 늦게 끝나도 방금 넣은 줄이 사라지지 않는다', async ({page}) => {
    let release, held, hold = false;
    const late = new Promise(done => { release = done; }), arrived = new Promise(done => { held = done; });
    const {errors} = await openShareApp(page, {before: p => p.route(SB + '/rest/v1/rpc/app_trash_list**', async route => {
      if (!hold || route.request().postDataJSON()?.p_kind !== 'reading') return route.fallback();
      hold = false; held(); await late;
      return route.fallback();
    })});
    await ready(page);
    await opened(page);
    await page.evaluate(() => { window.KPTURouter.go('reading', {source: 'delegated'}); });
    await expect(row(page, OLD)).toBeVisible();
    await page.evaluate(() => window.KPTURuntime.quiet());
    const listed = page.waitForResponse(r => r.request().method() === 'GET' && /app_reading_items\?/.test(r.url()));
    hold = true; await page.evaluate(() => { void window.KPTUReading.refresh(); });
    await arrived; await (await listed).finished(); // 이 읽기는 새 글이 없는 목록을 받고 멈춰 있다
    await shareIn(page, listOf('reading'));
    await expect(row(page, NEW)).toBeVisible();
    // 원문을 받은 뒤의 새 읽기가 곧 다시 살려 놓으므로, 끝 모양만 보지 않고 한 번이라도 빠졌는지 본다.
    await page.evaluate(id => {
      window.__lost = false;
      new MutationObserver(() => { if (!document.querySelector(`#readingView [data-rd-pick="${id}"]`)) window.__lost = true; }).observe(document.querySelector('#readingView'), {childList: true, subtree: true});
    }, NEW);
    release();
    await page.evaluate(() => window.KPTURuntime.quiet());
    await expect(row(page, NEW)).toBeVisible();
    expect(await page.evaluate(() => window.__lost)).toBe(false);
    expect(errors).toEqual([]);
  });
});
