import { failRead } from './helpers/fail-read.mjs';
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, folder, note, U, artPng } from './helpers/wardrobe-server.mjs';
import { bigPic, enlarge, full, reload, shrink } from './helpers/wardrobe-lay.mjs';
import { swipeAt } from './helpers/pinch.mjs';

// 옷장 [스타일](요청 #4185, 승인 docs/design/approved/wardrobe-style.md): 이렇게 입기(누르면 크게 보기: 이유·단계·바꿔 입어 보기) · 살 것 · 글 · 주 넘기기.
// 만드는 것은 서버 한 번뿐이고 화면은 저장된 묶음을 읽는다. 가짜 서버·가짜 옷·가짜 글만. 시계 2026-10-06(화) 10:00 KST → 이번 주 월요일 10-05.
const SIZES = [['폰 412', 412, 860, true], ['폰 360', 360, 780, true], ['폰 344', 344, 882, true], ['폴드 880', 880, 900, true], ['PC 1280', 1280, 900, false]], WEEK = '2026-10-05', LAST = '2026-09-28';
const [KNIT, SHIRT, JEAN, BOOTS, COAT, SOLD] = [101, 102, 103, 104, 105, 106].map(U), [R1, R2] = [901, 902].map(U);
const PAST = { id: 'p_past0001', name: '보낸 사유', type: 'select', options: [{ id: 'o_past0001', name: '당근', color: 6 }] };
const art = (d, c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 220"><path d="${d}" fill="${c}" stroke="#23282a"/></svg>`;
const TOP = 'M80 22C66 26 54 32 46 44C36 76 30 106 26 140L48 146L62 96L60 170L140 170L138 96L152 146L174 140C170 106 164 76 154 44C146 32 134 26 120 22C112 34 88 34 80 22Z', LEGS = 'M64 12L136 12C142 70 146 140 144 208L108 208L101 84L92 208L56 208C54 140 58 70 64 12Z', SHOES = 'M30 92C44 92 50 86 56 78L84 96C94 102 96 110 95 128L28 128C26 108 27 100 30 92ZM112 92C126 92 132 86 138 78L166 96C176 102 178 110 177 128L110 128C108 108 109 100 112 92Z';
const cloth = (id, title, f, d, c, extra = {}) => note(id, title, U(f), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(f), wardrobe: { svg: art(d, c) } }, ...extra });
const FOLDERS = () => [...closet(), folder(6, '겉옷', U(1)), folder(7, '신발', U(1))].map(f => (f.id === U(2) ? { ...f, props_def: [PAST] } : f));
const NOTES = () => [cloth(KNIT, '가상 오트밀 니트', 2, TOP, '#d8cbb1'), cloth(SHIRT, '가상 하늘 셔츠', 2, TOP, '#b9cfe0'), cloth(JEAN, '가상 진청 바지', 3, LEGS, '#34496b'), cloth(BOOTS, '가상 갈색 부츠', 7, SHOES, '#6e4a31'), cloth(COAT, '가상 회색 코트', 6, TOP, '#7d8086'), cloth(SOLD, '가상 판 니트', 2, TOP, '#2d3b56', { props: { [PAST.id]: 'o_past0001' } })];
const [SLACKS, GRAY, WHITE] = [107, 108, 109].map(U), MORE = () => [...NOTES(), cloth(SLACKS, '가상 검정 슬랙스', 3, LEGS, '#2b2d30'), cloth(GRAY, '가상 회색 니트', 2, TOP, '#8a8f94'), cloth(WHITE, '가상 흰 셔츠', 2, TOP, '#eceef0')];
const tip = (n, say, wear, how, from, why) => ({ n, about: 'layer', say, how: how.map(([part, text]) => ({ part, text })), wear, from, ...(why ? { why: why.map(text => ({ by: 'color', text })) } : {}) });
const WHY = ['5일은 8~15도라 위에는 두 겹으로 골랐어요.', '가상 오트밀 니트는 9월 1일 뒤로 입은 기록이 없어서 넣었어요.'];
const BUNDLE = () => ({ v: 1,
  tips: [tip(1, '오트밀 니트 안에 하늘 셔츠, 소매는 셔츠째 두 번 접기', [KNIT, SHIRT, JEAN, BOOTS], [['겹치기', '셔츠를 안에 입고 깃만 니트 위로 꺼낸다. 맨 위 단추 하나는 푼다.'], ['소매', '니트와 셔츠를 함께 손목 위로 두 번 접어 하늘색이 1cm 보이게 한다.'], ['허리', '셔츠는 바지에 다 넣고 니트는 그대로 내린다.'], ['밑단', '바지는 한 번 넓게 접어 부츠 목에 닿게 한다.']], R1, WHY),
    tip(2, '회색 코트는 단추를 잠그지 말고 안을 한 색으로', [COAT, KNIT, JEAN, BOOTS], [['단추', '코트는 다 열고, 바람이 불면 가운데 하나만 잠근다.'], ['신발', '부츠와 벨트를 같은 갈색으로 맞춘다.']], 'none')],
  buys: [{ key: 'loafer:9', kind: '로퍼', color: '갈색', material: '가죽', fit: '보통', low: 10, high: 18, why: '부츠와 운동화 사이에 신을 신발이 없어요', wear: [JEAN, KNIT, COAT] }, { key: 'turtle:1', kind: '터틀넥', color: '검정', material: '울', fit: '보통', low: 4, high: 9, why: '겉옷 안에 모두 들어가요', wear: [COAT, JEAN] }],
  reads: [{ id: R1, title: '니트와 셔츠, 겹칠 때 깃을 어디에 둘까', publisher: '가상잡지 ㄱ', url: 'https://example.com/a?x=1&y=2', day: '2026-10-06', line: '깃을 꺼내면 편하고 넣으면 단정하다. 니트 목 넓이로 고른다.' }, { id: R2, title: '코트 단추, 몇 개까지 잠그나', publisher: '가상잡지 ㄴ', url: 'https://example.com/b', day: '2026-10-04', line: '맨 아래는 늘 열고, 걸을 때는 하나면 충분하다.' }, { id: U(903), title: '나쁜 주소', publisher: 'x', url: 'javascript:alert(1)', day: '2026-10-01', line: 'x' }] });
const OLD = () => ({ v: 1, tips: [tip(1, '지난주 조언: 니트에 진청 바지', [KNIT, JEAN], [['허리', '니트는 그대로 내린다.'], ['밑단', '접지 않는다.']], '')], buys: [{ key: 'loafer:9', kind: '로퍼', color: '갈색', material: '가죽', fit: '보통', low: 12, high: 12, why: '한 켤레 있으면 좋아요', wear: [JEAN, KNIT] }], reads: [] });

const view = page => page.locator('#wardrobeView'), box = page => view(page).locator('[data-lws]'), tab = (page, key) => view(page).locator(`[data-lw-tab="${key}"]`), row = (page, key) => box(page).locator(/^t\d/.test(key) ? `[data-lws-tip="${key.slice(1)}"]` : `[data-lws-open="${key}"]`), week = page => box(page).locator('.lws-week h3'), notice = page => page.locator('.kptu-notice');
const big = page => page.locator('#lifeStyleSheet'), worn = page => big(page).locator('[data-lwb-cloth]'), swap = page => big(page).locator('[data-lwb-swap]'), to = (page, id) => big(page).locator(`[data-lwb-to="${id}"]`), save = page => big(page).locator('[data-lwb-save]'), pic = page => big(page).locator('.lo-flat');
const risen = page => big(page).evaluate(d => Promise.all(d.getAnimations().map(a => a.finished))); // 판이 다 올라온 뒤에 자리를 잰다
const place = page => page.evaluate(() => new URLSearchParams(location.search).get('cloth')), wide = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
// 옷장이 자료를 다 읽어 그린 신호: 옷장에 내용이 있고 기다림 자리(data-wait)가 없다. 앱이 켜진 신호(kptu-ui-ready)는 옷장이 그려지기 전에 온다 — 그 사이가 바쁜 기계에서 길어
// 새로고침 바로 뒤의 첫 확인이 제한 시간에 걸렸다(혼자 돌리면 늘 통과, 화면은 언제나 끝내 그려짐).
const drawn = page => page.waitForFunction(() => { const v = document.querySelector('#wardrobeView'); return !!v?.querySelector('.lw-head,[data-lw-new]') && !v.querySelector('[data-wait]'); }, null, { timeout: 20000 });
const again = async page => { await reload(page); await drawn(page); };
async function open(page, width, height, { style = { weeks: [[WEEK, BUNDLE()], [LAST, OLD()]] }, query = '?view=wardrobe&cloth=style', wait = true, ...server } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: FOLDERS(), notes: NOTES(), ...server }); srv.s.style = style && { make: style.make, weeks: new Map(style.weeks || []), marks: new Map(style.marks || []) };
  await openHome(page, { menuLayout: null, query, beforeLoad: srv.install }); await drawn(page); if (wait) await expect(tab(page, 'style')).toHaveAttribute('aria-pressed', 'true'); return { ...srv, errors };
}

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });
  test('세 보기 단추가 한 줄, 한 줄 요약은 늘 보이고 누르면 크게(이유·단계·옷), 넘기면 다음 벌, 옷을 열었다 뒤로가면 그 자리, AI를 부르지 않음', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { query: '?view=wardrobe', wait: false }); await expect(tab(page, 'outfit')).toHaveAttribute('aria-pressed', 'true'); expect(s.styleReads || []).toEqual([]);
    for (const key of ['outfit', 'cloth', 'style']) {
      await tab(page, key).click(); await expect(tab(page, key)).toHaveAttribute('aria-pressed', 'true');
      const at = await view(page).locator('.lw-head').first().evaluate(h => ({ tops: [...h.querySelectorAll('[data-lw-tab]')].map(b => Math.round(b.getBoundingClientRect().top)), one: [...h.querySelectorAll('button')].every(b => { if (b.firstChild.nodeType !== 3) return true; const r = document.createRange(); r.selectNodeContents(b.firstChild); const tops = [...r.getClientRects()].map(x => x.top); return Math.max(...tops) - Math.min(...tops) < 8; }), right: Math.max(...[...h.querySelectorAll('button')].map(b => b.getBoundingClientRect().right)) }));
      expect(new Set(at.tops).size).toBe(1); expect(at.one).toBe(true); expect(at.right).toBeLessThanOrEqual(width);
    }
    expect(await place(page)).toBe('style'); await expect(tab(page, 'style')).toHaveText('스타일'); await expect(week(page)).toHaveText('10월 2주');
    await expect(row(page, 't1')).toContainText('오트밀 니트 안에 하늘 셔츠'); await expect(row(page, 't2')).toContainText('회색 코트는 단추를 잠그지 말고'); await expect(box(page).locator('.lws-steps')).toHaveCount(0); await expect(box(page).locator('[data-lws-look="1"] .lo-flat')).toHaveAttribute('data-state', 'ready');
    // 크게 보기: 큰 그림, 이유, 단계, 입은 옷. 옆으로 넘기면 다음 벌, 뒤로가기 한 번이면 목록 그대로.
    const small = (await box(page).locator('[data-lws-look="1"]').boundingBox()).width; await row(page, 't1').click(); await expect(pic(page)).toHaveAttribute('data-state', 'ready'); expect((await pic(page).boundingBox()).width).toBeGreaterThan(small * 4);
    await expect(big(page).locator('[data-lwb-count]')).toHaveText('1 / 2'); await expect(big(page).locator('.lws-why')).toHaveText(WHY.join(' ')); await expect(big(page).locator('.lws-steps dt')).toHaveText(['겹치기', '소매', '허리', '밑단']); await expect(worn(page)).toHaveText(['가상 오트밀 니트', '가상 하늘 셔츠', '가상 진청 바지', '가상 갈색 부츠']);
    const fits = () => big(page).evaluate(d => { const r = d.getBoundingClientRect(); return { over: d.scrollWidth - d.clientWidth, left: r.left >= 0, right: r.right <= innerWidth, top: r.top >= 0, bottom: r.bottom <= innerHeight + 1 }; }); await risen(page); expect(await fits()).toEqual({ over: 0, left: true, right: true, top: true, bottom: true });
    if (touch) { const p = await pic(page).boundingBox(), y = p.y + p.height / 2; await swipeAt(page, width - 60, y, -200); } else await page.keyboard.press('ArrowRight');
    await expect(big(page).locator('[data-lwb-count]')).toHaveText('2 / 2'); await expect(big(page).locator('.lws-big-say')).toHaveText('회색 코트는 단추를 잠그지 말고 안을 한 색으로'); await expect(big(page).locator('.lws-why')).toHaveCount(0); await expect(big(page).locator('.lws-steps dt')).toHaveText(['단추', '신발']); await expect(big(page).locator('.lws-from')).toHaveCount(0); await expect(big(page).getByRole('button', { name: '다음 코디' })).toBeDisabled(); expect(await page.evaluate(() => window.KPTURouter.current)).toBe('wardrobe');
    await big(page).getByRole('button', { name: '앞 코디' }).click(); await expect(big(page).locator('[data-lwb-count]')).toHaveText('1 / 2'); await page.goBack(); await expect(big(page)).toHaveCount(0); await expect.poll(() => place(page)).toBe('style'); await expect(row(page, 't1')).toBeVisible();
    expect(await wide(page)).toBeLessThanOrEqual(0);
    // 옷 열기 → 뒤로가면 [스타일] 그 자리.
    await row(page, 't2').click(); await worn(page).first().click(); await swap(page).locator('[data-lwb-open]').click(); await expect(view(page).locator('[data-lw-title]')).toHaveValue('가상 회색 코트'); await expect(big(page)).toHaveCount(0); await expect.poll(() => place(page)).toBe(COAT);
    await page.goBack(); await expect(view(page).locator('[data-lw-title]')).toHaveCount(0); await expect(row(page, 't2')).toBeVisible(); await expect.poll(() => place(page)).toBe('style'); await expect(tab(page, 'style')).toHaveAttribute('aria-pressed', 'true');
    await again(page); await expect(week(page)).toHaveText('10월 2주'); expect(s.styleCalls || []).toEqual([]); expect(errors).toEqual([]);
  });
  test('바꿔 입어 보기: 옷 칸을 누르면 같은 자리의 내 옷, 누르는 대로 그림이 바뀌고 되돌리기·처음 제안, 원래 제안·서버는 그대로', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { notes: MORE() }); await row(page, 't1').click(); await expect(pic(page)).toHaveAttribute('data-state', 'ready'); const list = () => swap(page).locator('[data-lwb-to]').evaluateAll(els => els.map(e => e.dataset.lwbTo)), drawn2 = () => pic(page).locator('.lo-g').evaluateAll(els => els.map(e => e.dataset.loG).sort());
    await risen(page);
    await worn(page).nth(2).click(); await expect(worn(page).nth(2)).toHaveAttribute('aria-pressed', 'true'); await expect(swap(page).locator('.lw-label')).toHaveText('하의'); expect(await list()).toEqual([JEAN, SLACKS]); await expect(to(page, JEAN)).toHaveAttribute('aria-pressed', 'true');
    // 그림과 바꿔 입을 옷 줄이 함께 보인다.
    expect(await big(page).evaluate(d => { const r = d.getBoundingClientRect(), s = d.querySelector('[data-lwb-swap] .lo-strip').getBoundingClientRect(); return s.bottom <= r.bottom && d.scrollTop < 60; })).toBe(true); const before = await pic(page).boundingBox();
    await to(page, SLACKS).click(); await expect.poll(drawn2).toEqual([KNIT, SHIRT, SLACKS, BOOTS].sort()); await expect(worn(page).nth(2)).toHaveText('가상 검정 슬랙스'); await expect(to(page, SLACKS)).toHaveAttribute('aria-pressed', 'true'); expect((await pic(page).boundingBox()).height).toBe(before.height);
    // 원래 이유·단계·평가는 바꾼 옷에 붙지 않는다.
    await expect(big(page).locator('.lws-big-say')).toHaveText('내가 바꾼 코디'); await expect(big(page).locator('.lws-why,.lws-steps,[data-lws-rate],.lws-from')).toHaveCount(0);
    // 윗옷은 한 자리: 판 옷(지난 옷)과 이미 입은 옷은 없고, 셔츠를 이미 입어 다른 셔츠는 니트 자리에 못 온다.
    await worn(page).first().click(); await expect(swap(page).locator('.lw-label')).toHaveText('상의'); expect(await list()).toEqual([KNIT, GRAY]); await to(page, GRAY).click(); await expect.poll(drawn2).toEqual([GRAY, SHIRT, SLACKS, BOOTS].sort());
    await big(page).getByRole('button', { name: '되돌리기' }).click(); await expect.poll(drawn2).toEqual([KNIT, SHIRT, SLACKS, BOOTS].sort()); await expect(big(page).getByRole('button', { name: '되돌리기' })).toBeFocused(); await to(page, GRAY).click(); await big(page).getByRole('button', { name: '처음 제안' }).click(); await expect.poll(drawn2).toEqual([KNIT, SHIRT, JEAN, BOOTS].sort()); await expect(big(page).locator('.lws-why')).toHaveText(WHY.join(' ')); await expect(save(page)).toBeFocused();
    await to(page, GRAY).click(); await page.goBack(); await expect(big(page)).toHaveCount(0); await expect(row(page, 't1')).toContainText('오트밀 니트 안에 하늘 셔츠'); await row(page, 't1').click(); await expect(worn(page).first()).toHaveText('가상 오트밀 니트'); await expect(big(page).locator('.lws-why')).toHaveCount(1);
    expect(s.writes).toEqual([]); expect(s.styleCalls || []).toEqual([]); expect(await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter(k => /style|outfit|wardrobe/i.test(k)))).toEqual([]); expect(errors).toEqual([]);
  });
  test('살 것: [이미 있음]은 바로 빠지고 되돌리기, 새로고침·지난 주에도 다시 안 나옴 · 좋아요는 서버에 · 맨 아래 줄이 하단바에 가리지 않음', async ({ page }) => {
    const { s, errors } = await open(page, width, height); await expect(row(page, 'bloafer:9')).toContainText('갈색 가죽 로퍼'); await expect(row(page, 'bloafer:9')).toContainText('10만~18만 원 · 부츠와 운동화 사이에 신을 신발이 없어요');
    await row(page, 'bloafer:9').click(); await expect(box(page).locator('[data-lws-strip="bloafer:9"] button')).toHaveCount(3); await box(page).locator('[data-lws-gone="have"]').click(); await expect(row(page, 'bloafer:9')).toHaveCount(0); await expect.poll(() => s.style.marks.get('have:loafer:9')).toBe(1);
    await notice(page).getByRole('button', { name: '되돌리기' }).click(); await expect(row(page, 'bloafer:9')).toHaveCount(1); await expect.poll(() => s.style.marks.has('have:loafer:9')).toBe(false);
    await expect(box(page).locator('[data-lws-gone="skip"]')).toHaveCount(1); await box(page).locator('[data-lws-gone="skip"]').click(); await expect(row(page, 'bloafer:9')).toHaveCount(0); await expect.poll(() => s.style.marks.get('skip:loafer')).toBe(-1); await expect(row(page, 'bturtle:1')).toBeFocused();
    await row(page, 't1').click(); const up = big(page).locator('[data-lws-key="tip:2026-10-05:1"][data-lws-rate="1"]'), down = big(page).locator('[data-lws-key="tip:2026-10-05:1"][data-lws-rate="-1"]'); await up.click(); await expect(up).toHaveAttribute('aria-pressed', 'true'); await down.click(); await expect(up).toHaveAttribute('aria-pressed', 'false'); await expect(down).toHaveAttribute('aria-pressed', 'true'); await expect(down).toBeFocused(); await expect.poll(() => s.style.marks.get('tip:2026-10-05:1')).toBe(-1); await page.goBack(); await expect(big(page)).toHaveCount(0);
    await again(page); await row(page, 't1').click(); await expect(down).toHaveAttribute('aria-pressed', 'true'); await big(page).getByRole('button', { name: '닫기' }).click(); await expect(big(page)).toHaveCount(0); await expect(row(page, 'bloafer:9')).toHaveCount(0); await box(page).getByRole('button', { name: '앞 주' }).click(); await expect(row(page, 't1')).toContainText('지난주 조언'); await expect(row(page, 'bloafer:9')).toHaveCount(0); await box(page).getByRole('button', { name: '다음 주' }).click(); await expect(week(page)).toHaveText('10월 2주');
    const end = box(page).locator('[data-lws-read]').last(); await end.scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); expect(await end.evaluate(a => { const r = a.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.bottom - 6); return a.contains(hit) || hit === a; })).toBe(true);
    expect(await wide(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  });
});

test('글: 제목·한 줄·매체·날, 누르면 원문이 새 창으로 · 참고한 글도 · 나쁜 주소는 없음', async ({ page, context }) => {
  await context.route('https://example.com/**', r => r.fulfill({ contentType: 'text/html', body: 'ok' }));
  const { errors } = await open(page, 412, 860), reads = box(page).locator('.lws-read'); await expect(reads).toHaveCount(2); await expect(reads.first()).toContainText('깃을 꺼내면 편하고'); await expect(reads.first().locator('small')).toHaveText('가상잡지 ㄱ · 오늘'); await expect(reads.last().locator('small')).toHaveText('가상잡지 ㄴ · 2일 전');
  await expect(reads.first()).toHaveAttribute('rel', 'noopener noreferrer');
  for (const from of [false, true]) { if (from) await row(page, 't1').click(); const link = from ? big(page).locator('.lws-from') : reads.first(); const [win] = await Promise.all([context.waitForEvent('page'), link.click()]); expect(win.url()).toBe('https://example.com/a?x=1&y=2'); await win.close(); }
  await expect(week(page)).toHaveText('10월 2주'); expect(errors).toEqual([]);
});
test('코디로 저장: 내 코디에 그 옷들로 하나, 저장됨으로 바뀌고 두 번 안 생김, 실패하면 다시 누를 수 있음', async ({ page }) => {
  const { s, errors } = await open(page, 412, 860, { notes: MORE() }), made = () => s.writes.filter(w => w.m === 'POST'); await row(page, 't1').click(); await expect(save(page)).toHaveText('코디로 저장');
  s.fail.add('create'); await save(page).click(); await expect(notice(page)).toContainText('코디를 저장하지 못했어요'); await expect(save(page)).toHaveText('코디로 저장');
  await save(page).click(); await expect(save(page)).toHaveText('저장됨'); await expect(notice(page)).toContainText('코디를 저장했어요'); await save(page).click({ force: true }); expect(made()).toHaveLength(2);
  expect(made()[1].body.metadata.wardrobe.outfit.map(r => [r.note_id, r.layer]).sort()).toEqual([[KNIT, 'knit'], [SHIRT, 'shirt'], [JEAN, 'bottom'], [BOOTS, 'shoes']].sort());
  // 바꿔 입은 모양은 따로 저장된다. 제안 묶음에는 아무것도 적지 않는다.
  const kept = JSON.stringify([...s.style.weeks]); await worn(page).nth(2).click(); await to(page, SLACKS).click(); await expect(save(page)).toHaveText('코디로 저장'); await save(page).click(); await expect(save(page)).toHaveText('저장됨'); expect(made()).toHaveLength(3);
  expect(made()[2].body.metadata.wardrobe.outfit.map(r => [r.note_id, r.layer]).sort()).toEqual([[KNIT, 'knit'], [SHIRT, 'shirt'], [SLACKS, 'bottom'], [BOOTS, 'shoes']].sort()); await big(page).getByRole('button', { name: '처음 제안' }).click(); await expect(save(page)).toHaveText('저장됨'); await expect(worn(page).nth(2)).toHaveText('가상 진청 바지'); expect(JSON.stringify([...s.style.weeks])).toBe(kept); await page.goBack(); await expect(big(page)).toHaveCount(0);
  await tab(page, 'outfit').click(); await expect(view(page).locator('[data-lw-open]')).toHaveCount(2); await expect(view(page).locator('[data-lo-look]')).not.toHaveCount(0); await again(page); await tab(page, 'style').click(); await row(page, 't1').click(); await expect(save(page)).toHaveText('저장됨'); expect(errors).toEqual([]);
});
test('한 주에 네 벌이면 넷 다 보이고, 옛 주(한 벌·이유 없음)도 그대로 열림: 한 벌뿐이면 넘기기 단추가 없음', async ({ page }) => {
  const b = BUNDLE(), more = [[SLACKS, GRAY], [SLACKS, WHITE, COAT]]; more.forEach((wear, i) => b.tips.push(tip(i + 3, `가상 코디 ${i + 3}`, wear, [['허리', '넣는다.']], '', ['가상 이유예요.']))); const { errors } = await open(page, 412, 860, { notes: MORE(), style: { weeks: [[WEEK, b], [LAST, OLD()]] } });
  await expect(box(page).locator('[data-lws-tip]')).toHaveCount(4); await row(page, 't4').click(); await expect(big(page).locator('[data-lwb-count]')).toHaveText('4 / 4'); await big(page).getByRole('button', { name: '닫기' }).click(); await expect(row(page, 't4')).toBeFocused();
  await box(page).getByRole('button', { name: '앞 주' }).click(); await expect(box(page).locator('[data-lws-tip]')).toHaveCount(1); await row(page, 't1').click(); await expect(pic(page)).toHaveAttribute('data-state', 'ready'); await expect(big(page).getByRole('button', { name: '다음 코디' })).toHaveCount(0); await expect(big(page).locator('.lws-why')).toHaveCount(0); await expect(big(page).locator('.lws-big-say')).toContainText('지난주 조언'); expect(errors).toEqual([]);
});
test('입은 모습으로 보는 옷장: 크게 보기도 입은 그림이고, 바지를 바꿔 입으면 몸 위의 바지가 바뀌며, 그림을 누르면 바꾼 그대로 전체 화면', async ({ page }) => {
  const file = (kind, n) => `${kind}File${String(n).padStart(18, 'A')}`, BODY = file('body', 1), tall = (c, ...boxes) => artPng(boxes.map(b => [...b, c]), 100, 150), legs = c => tall(c, [38, 68, 24, 22], [38, 88, 11, 56], [51, 88, 11, 56]);
  const pictures = { [BODY]: tall([240, 190, 160], [41, 6, 18, 20], [45, 26, 10, 6], [30, 34, 40, 10], [30, 34, 6, 54], [64, 34, 6, 54], [38, 32, 24, 60], [38, 90, 10, 55], [52, 90, 10, 55]), [file('wear', 1)]: tall([200, 30, 40], [28, 31, 44, 12], [28, 31, 8, 50], [64, 31, 8, 50], [37, 31, 26, 48]), [file('wear', 2)]: legs([205, 175, 110]), [file('wear', 3)]: legs([60, 110, 220]), ...Object.fromEntries([1, 2, 3].map(n => [file('flat', n), artPng([[20, 15, 60, 70, [140, 140, 146]]])])) };
  const art = (id, title, f, n) => note(id, title, U(f), { created_at: '2026-01-01T00:00:00Z', metadata: { folder_id: U(f), wardrobe: { sheet: { code: `A-0${n}`, last: {}, pic: file('flat', n), wear: file('wear', n), body: BODY } } } });
  const { errors } = await open(page, 412, 860, { pictures, notes: [art(KNIT, '가상 니트', 2, 1), art(JEAN, '가상 바지', 3, 2), art(SLACKS, '가상 슬랙스', 3, 3), cloth(COAT, '가상 코트', 6, TOP, '#7d8086')], style: { weeks: [[WEEK, { v: 1, tips: [tip(1, '니트에 바지', [KNIT, JEAN], [['허리', '넣는다.']], '')], buys: [], reads: [] }]] } });
  await row(page, 't1').click(); await expect(pic(page)).toHaveAttribute('data-look', 'worn'); await risen(page); await worn(page).nth(1).click(); await expect(worn(page).nth(1)).toHaveAttribute('aria-pressed', 'true'); await to(page, SLACKS).click();
  await expect.poll(() => pic(page).locator('.lo-g').evaluateAll(els => els.map(e => e.dataset.loG).sort())).toEqual([KNIT, SLACKS].sort()); await expect(pic(page)).toHaveAttribute('data-look', 'worn'); await enlarge(page, big(page).locator('[data-lwb-pic]')); await expect(bigPic(page)).toHaveAttribute('data-look', 'worn'); await expect(full(page).locator('[data-lo-full-names] .lw-t')).toHaveText(['가상 니트', '가상 슬랙스']); await shrink(page); await expect(big(page)).toBeVisible(); if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/worn.png` }); expect(errors).toEqual([]);
});
test('없어진 옷: 지운 옷·지난 옷이 든 조언은 보이지 않고, 살 것의 함께 입을 옷에서도 빠짐', async ({ page }) => {
  const b = BUNDLE(); b.tips.push(tip(3, '판 니트가 든 조언', [SOLD, JEAN], [['허리', '넣는다.'], ['밑단', '접는다.']], '')); const { errors } = await open(page, 412, 860, { style: { weeks: [[WEEK, b]] }, notes: NOTES().filter(n => n.id !== COAT) });
  await expect(row(page, 't1')).toHaveCount(1); await expect(row(page, 't2')).toHaveCount(0); await expect(row(page, 't3')).toHaveCount(0); await row(page, 'bloafer:9').click(); await expect(box(page).locator('[data-lws-strip="bloafer:9"] button')).toHaveText(['가상 진청 바지', '가상 오트밀 니트']);
  await expect(box(page).getByRole('button', { name: '앞 주' })).toBeDisabled(); await expect(box(page).getByRole('button', { name: '다음 주' })).toBeDisabled(); expect(errors).toEqual([]);
});
test('새 주: 만드는 동안 지난 주가 그대로 보이고, 다 되면 ›만 켜짐, 다시 열면 새 주부터 · 부탁은 한 번', async ({ page }) => {
  let done; const gate = new Promise(ok => { done = ok; }), { s, errors } = await open(page, 412, 860, { style: { weeks: [[LAST, OLD()]], make: async () => { await gate; s.style.weeks.set(WEEK, BUNDLE()); return BUNDLE(); } } });
  await expect(week(page)).toHaveText('10월 1주'); await expect.poll(() => s.styleCalls?.length).toBe(1); expect(s.styleCalls[0]).toEqual({ kind: 'wardrobe_style', day: '2026-10-06' }); const next = box(page).getByRole('button', { name: '다음 주' }); await expect(next).toBeDisabled(); const top = await row(page, 't1').boundingBox();
  done(); await expect(next).toBeEnabled(); await expect(week(page)).toHaveText('10월 1주'); expect(await row(page, 't1').boundingBox()).toEqual(top); await next.click(); await expect(week(page)).toHaveText('10월 2주'); await box(page).getByRole('button', { name: '앞 주' }).click();
  await tab(page, 'cloth').click(); await tab(page, 'style').click(); await expect(week(page)).toHaveText('10월 2주'); await page.evaluate(() => window.KPTURouter.go('habits', { source: 'delegated' })); await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('habits'); await page.goBack(); await expect(week(page)).toHaveText('10월 2주'); expect(s.styleCalls).toHaveLength(1); expect(errors).toEqual([]);
});
test('첫 주: 아직 아무 주도 없으면 다 되는 대로 보임 · 못 만들면 한 줄로 알리고 다시 눌러도 또 부르지 않음', async ({ page }) => {
  let fail = true; const { s, errors } = await open(page, 412, 860, { style: { weeks: [], make: () => (fail ? { status: 502, body: { ok: false, error: 'ai_invalid_response' } } : BUNDLE()) } });
  await expect(box(page)).toHaveText('스타일이 없어요'); await tab(page, 'cloth').click(); await tab(page, 'style').click(); await expect(box(page)).toHaveText('스타일이 없어요'); expect(s.styleCalls).toHaveLength(1);
  fail = false; await again(page); await expect(week(page)).toHaveText('10월 2주'); await expect(row(page, 't1')).toHaveCount(1); expect(errors).toEqual([]);
});
test('서버가 이번 주를 못 만들고 앞 주를 대신 주면 앞 주 그대로(이번 주로 잘못 적지 않음)', async ({ page }) => {
  const { s, errors } = await open(page, 412, 860, { style: { weeks: [[LAST, OLD()]], make: () => ({ skipped: 'wait', day: LAST }) } }); await expect(week(page)).toHaveText('10월 1주'); await expect.poll(() => s.styleCalls?.length).toBe(1); await page.waitForTimeout(300); await expect(box(page).getByRole('button', { name: '다음 주' })).toBeDisabled(); await expect(row(page, 't1')).toContainText('지난주 조언'); expect(errors).toEqual([]);
});
test('적용 전 서버·옷이 셋뿐·옷이 없을 때: 한 줄만 보이고 만들기를 부탁하지 않음', async ({ page }) => {
  const { s, errors } = await open(page, 412, 860, { style: null }); await expect(box(page)).toHaveText('스타일이 없어요'); expect(s.styleCalls || []).toEqual([]);
  s.style = { weeks: new Map(), marks: new Map() }; s.notes = NOTES().slice(0, 3); await again(page); await expect(box(page)).toHaveText('스타일이 없어요 · 옷을 더 넣으면 가진 옷으로 만들어요');
  s.notes = []; await again(page); await expect(view(page)).toContainText('옷이 없어요'); await expect(view(page).locator('[data-lw-new]')).toHaveCount(1); expect(s.styleCalls || []).toEqual([]); expect(errors).toEqual([]);
});
test('읽기 실패는 [다시], 저장 실패는 되돌아옴', async ({ page }) => {
  const { s, errors } = await open(page, 412, 860, { query: '?view=wardrobe', wait: false }); await expect(tab(page, 'outfit')).toHaveAttribute('aria-pressed', 'true'); failRead(s.fail, 'style-read'); await tab(page, 'style').click(); await expect(box(page)).toContainText('불러오지 못했어요'); await box(page).getByRole('button', { name: '다시' }).click(); await expect(row(page, 't1')).toHaveCount(1);
  await row(page, 't1').click(); s.fail.add('style-mark'); const up = big(page).locator('[data-lws-key="tip:2026-10-05:1"][data-lws-rate="1"]'); await up.click(); await expect(notice(page)).toContainText('저장하지 못했어요'); await expect(up).toHaveAttribute('aria-pressed', 'false'); await notice(page).getByRole('button', { name: '다시 시도' }).click(); await expect(up).toHaveAttribute('aria-pressed', 'true'); await expect.poll(() => s.style.marks.get('tip:2026-10-05:1')).toBe(1); await page.goBack(); await expect(big(page)).toHaveCount(0);
  await row(page, 'bloafer:9').click(); s.fail.add('style-mark'); await box(page).locator('[data-lws-gone="have"]').click(); await expect(notice(page)).toContainText('저장하지 못했어요'); await expect(row(page, 'bloafer:9')).toHaveCount(1); expect(errors).toEqual([]);
});
test('[스타일]에서는 찾기 칸·종류 칩·고르기가 없고, 키보드로 줄을 펼치고 크게 보고 넘김', async ({ page }) => {
  const { errors } = await open(page, 1280, 900); await expect(row(page, 't1')).toHaveCount(1); await expect(view(page).locator('.lw-chips')).toHaveCount(0); await expect(page.getByPlaceholder('옷장에서 찾기')).toHaveCount(0);
  await row(page, 'bloafer:9').focus(); await page.keyboard.press('Enter'); await expect(row(page, 'bloafer:9')).toHaveAttribute('aria-expanded', 'true'); await expect(row(page, 'bloafer:9')).toBeFocused(); await row(page, 't2').focus(); await page.keyboard.press('Enter'); await expect(big(page)).toBeVisible(); await page.keyboard.press('ArrowLeft'); await expect(big(page).locator('[data-lwb-count]')).toHaveText('1 / 2'); await page.keyboard.press('Escape'); await expect(big(page)).toHaveCount(0); await expect(row(page, 't2')).toBeFocused();
  await page.keyboard.press('Control+a'); await expect(view(page).locator('[data-lw-bar]')).toHaveCount(0); expect(errors).toEqual([]);
});
