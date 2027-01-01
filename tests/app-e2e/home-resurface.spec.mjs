// READ-밑줄다시보기(요청 4214, 설계 docs/design/highlight-resurface.md '재발 방지 점검' 표, 사용자 결정 2026-12-12 — 매일·무작위 3줄→5줄(요청 #4294)·폰 알림 없음):
// 홈 [하루] 맨 아래 '다시 볼 밑줄' — 홈을 열면 처음부터 펼친 5줄(요청 #4294). 글·서버는 모두 가상(owner RLS REST 흉내, 가짜 글만).
// 시계 2026-10-06(화) 10:00 KST(openHome 기본) — 오늘 = 2026-10-06.
// 지키는 것: 처음부터 한 번에 그림(RC5-01) · 무작위지만 하루 동안 같음(새로고침·다른 기기) · 뺄 것은 빠짐(지운 원문·가족 노트·다시 안 보기·같은 글 둘째 줄) ·
// 누르면 원문 그 밑줄 자리, 뒤로 한 번에 홈 그대로(J1·J4) · 본 기록 PATCH(view_prefs.resurface, 기기 저장 없음) · 줄 메뉴(우클릭·꾹 누르기) · 폰 412·폴드 884·PC 1280.
import { test, expect } from '@playwright/test';
import { openHome, openQuickBox } from './helpers/home-entry.mjs';
import { itemKey, pickResurface, readResurface } from '../../app/resurface-model.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const TODAY = '2026-10-06';
const U = (p, n) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const R = n => U('a', n); // 저장한 글
const H = n => U('b', n); // 밑줄
const M = n => U('c', n); // 메모
const NOTE_FAMILY = U('d', 1), NOTE_PLAIN = U('d', 2);
const PARAS = 60;
const para = (r, n) => `글${r} 문단 ${n}: 가상 이야기 ${n}번째 대목이에요. 길게 이어지는 가짜 설명이 계속돼요.`;
const body = r => Array.from({ length: PARAS }, (_, i) => para(r, i + 1)).join('\n\n');
const quoteOf = (r, n) => `글${r} 문단 ${n}: 가상 이야기 ${n}번째 대목이에요.`;
const at = n => `2026-09-${String(10 + n).padStart(2, '0')}T01:00:00Z`;
const hl = (id, sourceType, sourceId, quote, extra = {}) => ({ id, source_type: sourceType, source_id: sourceId, quote, quote_prefix: '', quote_suffix: '', memo: null, mark_kind: null, mark_color: null,
  source_title: `가상 글 ${id.slice(-2)}`, source_media: 'example.com', source_date: at(Number(id.slice(-2))), source_url: 'https://example.com/x', created_at: at(Number(id.slice(-2))), updated_at: at(Number(id.slice(-2))), ...extra });

// 저장한 글 12개(있음) + 1개(지움). 밑줄은 글마다 하나(글 1에는 둘 — 같은 글은 하루 한 줄), 지운 글·가족 노트에도 하나씩. 메모는 가족 노트 하나, 저장한 글 하나.
const LIVE = [1, 2, 3, 4, 5, 6, 10, 11, 12, 13, 14, 15]; // 살아 있는 글 12개(5줄 + [↻] 다른 5줄이 겹치지 않을 만큼)
const HLS = [
  ...LIVE.map(r => hl(H(r), 'reading', R(r), quoteOf(r, 30 + r), r === 2 ? { mark_kind: 'highlight', mark_color: 'green' } : {})),
  hl(H(9), 'reading', R(1), quoteOf(1, 50)), // 글 1의 둘째 밑줄
  hl(H(7), 'reading', R(7), '지운 글에 그은 가짜 밑줄'),
  hl(H(8), 'note', NOTE_FAMILY, '가족 노트에 그은 가짜 밑줄'),
];
const MEMOS = [
  { id: M(1), target_type: 'note', target_id: NOTE_FAMILY, target_title: '가족', body: '가족 노트에 단 가짜 메모', quote: null, kind: null, created_at: at(3), updated_at: at(3) },
  { id: M(2), target_type: 'reading', target_id: R(3), target_title: '가상 글 03', body: '저장한 글에 단 가짜 메모', quote: null, kind: null, created_at: at(4), updated_at: at(4) },
];
const NEVER = ['지운 글에 그은 가짜 밑줄', '가족 노트에 그은 가짜 밑줄', '가족 노트에 단 가짜 메모'];
const readingRow = r => ({ id: R(r), url: `https://example.com/${r}`, title: `가상 글 0${r}`, site: 'example.com', saved_at: at(r), read_at: at(r), body_state: 'ok', body_at: at(r), business_area_id: null, updated_at: at(r) });

// 화면이 고를 5줄을 모델로 미리 계산(같은 날짜 씨앗) — 줄 글자로 맞춘다.
function expected(rec = readResurface(null), opts) {
  const cands = [...HLS.filter(h => LIVE.includes(Number(h.source_id.slice(-2))) && h.source_type === 'reading').map(h => ({ key: itemKey('h', h.id), source: `reading:${h.source_id}`, text: h.quote })),
    { key: itemKey('m', M(2)), source: `reading:${R(3)}`, text: MEMOS[1].body }];
  return pickResurface(cands, rec, TODAY, opts).picks.map(c => c.text);
}

async function boot(page, width, height, { hold = null, hls = HLS, memos = MEMOS, after = null } = {}) {
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // 기기 저장 감시(RC7-02 서버 저장만).
  await page.addInitScript(() => { window.__rsDeviceWrites = []; const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (/resurface/i.test(String(k))) window.__rsDeviceWrites.push(String(k)); return set.call(this, k, v); }; });
  const calls = [];
  const install = () => page.route(SB + '/rest/v1/**', async route => {
    const req = route.request(), u = new URL(req.url()), table = u.pathname.slice('/rest/v1/'.length), q = u.searchParams, method = req.method();
    const ok = data => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    calls.push({ table, method, query: u.search });
    if (table === 'app_news_highlights') { if (hold) await hold; return method === 'GET' ? ok(hls) : route.fulfill({ status: 204 }); }
    if (table === 'app_memos') return ok(method === 'GET' ? memos : []);
    if (table === 'app_reading_items') {
      if (method !== 'GET') return ok([]);
      if (q.get('news_article_id') || q.get('outside_article_id')) return ok([]);
      const idq = q.get('id') || '';
      if (idq.startsWith('in.(')) { const ids = idq.slice(4, -1).split(','); return ok(LIVE.map(readingRow).filter(r => ids.includes(r.id)).map(r => ({ id: r.id }))); }
      const withBody = (q.get('select') || '').includes('body');
      const rows = LIVE.map(r => (withBody ? { ...readingRow(r), body: body(r) } : readingRow(r)));
      return ok(idq.startsWith('eq.') ? rows.filter(r => r.id === idq.slice(3)) : rows);
    }
    if (table === 'app_notes' && method === 'GET' && (q.get('id') || '').startsWith('in.(')) {
      return ok([{ id: NOTE_FAMILY, ai_export_allowed: false, family_list: true, family_past: null }, { id: NOTE_PLAIN, ai_export_allowed: true, family_list: null, family_past: null }]);
    }
    return route.fallback();
  });
  const home = await openHome(page, { resurfaceLine: true, beforeLoad: async () => { await install(); await after?.(); } });
  await expect(page.locator('#journalRoot [data-journal-date]')).toHaveCount(7);
  return { home, errors, calls };
}
const line = page => page.locator('#journalRoot [data-journal-resurface]');
const rows = page => line(page).locator('[data-resurface-row] .hrs-q');
const texts = async page => (await rows(page).allTextContents()).map(s => s.trim());
const seenToday = f => f.home.prefs.value?.resurface?.seen?.[TODAY] || [];

for (const [width, height] of [[412, 915], [884, 1104], [1280, 900]]) {
  test(`${width}: 처음부터 펼친 채 한 번에 — 받는 동안도 펼친 머리 줄 + 줄 5칸 자리(접힌 모양을 먼저 그리지 않음), 받은 뒤 같은 자리에 5줄·가로 넘침 없음`, async ({ page }) => {
    let release;
    const hold = new Promise(r => { release = r; });
    const f = await boot(page, width, height, { hold });
    await expect(line(page)).toBeVisible();
    await expect(line(page).locator('.hrs-head')).toHaveText('다시 볼 밑줄');
    // 받는 동안: 접힌 모양(›)이 아니라 펼친 모양(⌃) 머리 줄 + 빈 줄 자리 5칸.
    await expect(line(page).locator('.hrs-go')).toHaveText('⌃');
    await expect(line(page).locator('.hrs-list > li')).toHaveCount(5);
    await expect(line(page).locator('[data-resurface-row]')).toHaveCount(0);
    const top = async () => (await line(page).boundingBox()).y;
    const before = await top();
    release();
    await expect(line(page).locator('[data-resurface-count]')).toHaveText('5');
    await expect(rows(page)).toHaveCount(5);
    await expect(line(page).locator('[data-resurface-toggle]')).toHaveAttribute('aria-expanded', 'true');
    expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1); // 위 칸이 움직이지 않음
    // 줄이 다 그려진 뒤에는 그대로(지연 덮어쓰기 없음).
    const html = await line(page).innerHTML();
    await page.waitForTimeout(400);
    expect(await line(page).innerHTML()).toBe(html);
    // HOME-오늘한장 TODAY-1: 잊지 말기 입구는 '오늘 한 장'(일정 아래 줄들) 맨 끝으로 옮겨, 이 줄 목록이 홈 내용 맨 아래. 폴드 두 단에서는 두 칸 폭 한 줄.
    const forget = await page.locator('#journalRoot [data-journal-forget-end]').boundingBox();
    const lb0 = await line(page).boundingBox();
    expect(forget.y + forget.height).toBeLessThanOrEqual(lb0.y + 1);
    expect(await line(page).evaluate(el => el.matches('[data-journal-day] > :last-child'))).toBe(true);
    if (width === 884) {
      const lb = await line(page).boundingBox(), day = await page.locator('#journalRoot [data-journal-day]').boundingBox();
      expect(lb.width).toBeGreaterThan(day.width * 0.9);
    }
    const m = await page.evaluate(() => ({ docW: document.documentElement.scrollWidth, vw: innerWidth, rowH: Math.max(...[...document.querySelectorAll('#journalRoot .hrs-q')].map(e => e.getBoundingClientRect().height)) }));
    expect(m.docW).toBeLessThanOrEqual(m.vw);
    expect(m.rowH).toBeLessThanOrEqual(24); // 밑줄 글은 한 줄 말줄임
    expect(f.errors).toEqual([]);
  });
}

test('412: 열자마자 펼친 5줄 · 머리 줄을 누르면 접히고 다시 누르면 펴짐 · 접은 것은 이 접속뿐(새로고침하면 다시 펼침)', async ({ page }) => {
  const f = await boot(page, 412, 915);
  const toggle = line(page).locator('[data-resurface-toggle]');
  await expect(rows(page)).toHaveCount(5);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle.locator('.hrs-go')).toHaveText('⌃');
  await toggle.click();
  await expect(rows(page)).toHaveCount(0);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle.locator('.hrs-go')).toHaveText('›');
  await expect(toggle.locator('[data-resurface-count]')).toHaveText('5');
  await toggle.click();
  await expect(rows(page)).toHaveCount(5);
  await toggle.click(); // 접은 채 새로고침 → 서버·기기에 접힘을 저장하지 않으므로 다시 펼침
  await expect(rows(page)).toHaveCount(0);
  await page.reload(); await openQuickBox(page);
  await expect(rows(page)).toHaveCount(5);
  expect(await page.evaluate(() => window.__rsDeviceWrites)).toEqual([]);
  expect(JSON.stringify(f.home.prefs.value || {})).not.toMatch(/open|fold|collapse/i);
  expect(f.errors).toEqual([]);
});

test('412: 무작위지만 하루 동안 같은 5줄 — 본 기록 PATCH, 새로고침·다른 기기도 같음, 기기 저장 없음', async ({ page, browser }) => {
  const f = await boot(page, 412, 915);
  await expect(rows(page)).toHaveCount(5);
  const first = await texts(page);
  expect([...first].sort()).toEqual([...expected()].sort()); // 날짜 씨앗으로 고른 5줄
  // 펼쳐 보인 3줄 = 오늘 본 것으로 서버 화면 기억에 저장(글 내용 없이 열쇠만).
  await expect.poll(() => seenToday(f).length).toBe(5);
  expect(JSON.stringify(f.home.prefs.value.resurface)).not.toMatch(/가상|문단/);
  await page.reload(); await openQuickBox(page);
  await expect(line(page).locator('[data-resurface-count]')).toHaveText('5');
  await expect(rows(page)).toHaveCount(5);
  expect(await texts(page)).toEqual(first);
  expect(await page.evaluate(() => window.__rsDeviceWrites)).toEqual([]);
  // 다른 기기(새 창, 본 기록 없음)에서도 그날은 같은 5줄.
  const other = await browser.newPage();
  const g = await boot(other, 1280, 900);
  await expect(rows(other)).toHaveCount(5);
  expect([...(await texts(other))].sort()).toEqual([...first].sort());
  expect(f.errors).toEqual([]);
  expect(g.errors).toEqual([]);
  await other.close();
});

test('412: [↻ 다른 것] = 다른 5줄(새로 고쳐도 그대로) — 뺄 것(지운 원문·가족 노트·같은 글 둘째 줄)은 어디에도 안 나옴', async ({ page }) => {
  const f = await boot(page, 412, 915);
  await expect(rows(page)).toHaveCount(5);
  const first = await texts(page);
  await line(page).locator('[data-resurface-other]').click();
  await expect.poll(async () => (await texts(page)).some(t => first.includes(t))).toBe(false);
  const second = await texts(page);
  expect(second).toHaveLength(5);
  await expect.poll(() => seenToday(f).length).toBe(10);
  // 10줄 = 살아 있는 글 12개 중 서로 다른 글 10개에서 하나씩(글 1의 두 밑줄 중 하나만, 메모와 같은 글 3의 밑줄 중 하나만).
  const all = [...first, ...second];
  for (const t of NEVER) expect(all).not.toContain(t);
  expect(all.filter(t => t.startsWith('글1 ')).length).toBe(1);
  expect(new Set(all).size).toBe(10);
  // 후보 12개 중 10개를 봤고 2개가 남았으니 [↻]는 아직 있다.
  await expect(line(page).locator('[data-resurface-other]')).toHaveCount(1);
  await page.reload(); await openQuickBox(page);
  await expect(rows(page)).toHaveCount(5);
  expect(await texts(page)).toEqual(second);
  expect(f.errors).toEqual([]);
});

test('1280: 우클릭 메뉴 [원문에서 보기]·[다시 안 보기] — 다시 안 보기는 빈 자리만 채우고 서버 skip에 저장, 되돌리기', async ({ page }) => {
  const f = await boot(page, 1280, 900);
  await expect(rows(page)).toHaveCount(5);
  const first = await texts(page);
  const row = line(page).locator('[data-resurface-row]').nth(1);
  await row.click({ button: 'right' });
  const menu = page.locator('#rowMenu');
  await expect(menu).toBeVisible();
  await expect(menu.locator('[data-row-item]')).toHaveText(['원문에서 보기', '다시 안 보기']);
  await menu.locator('[data-row-item="skip"]').click();
  await expect.poll(async () => (await texts(page)).includes(first[1])).toBe(false);
  const after = await texts(page);
  expect(after).toHaveLength(5);
  expect(after.filter(t => first.includes(t))).toHaveLength(4);
  await expect.poll(() => (f.home.prefs.value?.resurface?.skip || []).length).toBe(1);
  await expect(page.locator('.kptu-notice-text')).toHaveText('이 줄은 다시 보이지 않아요');
  // Shift+F10(키보드)도 같은 메뉴.
  await line(page).locator('[data-resurface-open]').first().focus();
  await page.keyboard.press('Shift+F10');
  await expect(menu.locator('[data-row-item]')).toHaveText(['원문에서 보기', '다시 안 보기']);
  await page.keyboard.press('Escape');
  expect(f.errors).toEqual([]);
});

test('412: 꾹 누르기 = 같은 줄 메뉴(줄은 열리지 않음)', async ({ page }) => {
  const f = await boot(page, 412, 915);
  await expect(rows(page)).toHaveCount(5);
  const target = line(page).locator('[data-resurface-open]').first();
  const b = await target.boundingBox();
  await target.dispatchEvent('pointerdown', { pointerType: 'touch', clientX: b.x + 20, clientY: b.y + 8, button: 0, isPrimary: true, pointerId: 7 });
  await page.waitForTimeout(650);
  await target.dispatchEvent('pointerup', { pointerType: 'touch', clientX: b.x + 20, clientY: b.y + 8, button: 0, isPrimary: true, pointerId: 7 });
  await expect(page.locator('#rowMenu')).toBeVisible();
  await expect(page.locator('#rowMenu [data-row-item]')).toHaveText(['원문에서 보기', '다시 안 보기']);
  expect(await page.evaluate(() => window.KPTURouter.current)).toBe('home');
  expect(f.errors).toEqual([]);
});

// 그 밑줄이 눈에 보이고 가려지지 않았는지(highlight-jump.spec.mjs와 같은 판정).
async function seen(page, id) {
  return page.evaluate(hid => {
    const m = document.querySelector(`#readingView mark.hl-mark[data-hl-id="${hid}"]`);
    if (!m) return 'no-mark';
    const r = m.getClientRects()[0];
    if (!r) return 'no-rect';
    if (r.top < 0 || r.bottom > innerHeight) return `out ${Math.round(r.top)}..${Math.round(r.bottom)} / ${innerHeight}`;
    const hit = document.elementFromPoint(r.left + Math.min(r.width / 2, 30), r.top + r.height / 2);
    return hit?.closest?.('mark.hl-mark')?.dataset.hlId === hid ? 'ok' : `covered by ${hit?.tagName}.${hit?.className}`;
  }, id);
}

for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`${width}: 줄을 누르면 원문 그 밑줄 자리, 뒤로 한 번에 홈 그대로(펼친 채)`, async ({ page }) => {
    test.setTimeout(90000);
    const f = await boot(page, width, height);
    await expect(rows(page)).toHaveCount(5);
    const before = await texts(page);
    // 밑줄 줄(메모 줄이 아닌 것) 하나를 누른다.
    const pick = HLS.find(h => before.includes(h.quote));
    await line(page).locator('[data-resurface-row]', { hasText: pick.quote }).locator('[data-resurface-open]').click();
    await expect(page.locator('#readingView [data-rd-detail] .rd-title')).toHaveText(`가상 글 0${Number(pick.source_id.slice(-2))}`);
    await expect.poll(() => seen(page, pick.id), { timeout: 8000 }).toBe('ok');
    await page.goBack();
    await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('home');
    await expect(rows(page)).toHaveCount(5);
    expect(await texts(page)).toEqual(before);
    expect(f.errors).toEqual([]);
  });
}

test('412: 오늘이 아닌 날을 고르면 줄이 없다(매일 = 오늘 홈)', async ({ page }) => {
  const f = await boot(page, 412, 915);
  await expect(line(page).locator('[data-resurface-count]')).toHaveText('5');
  await page.locator('#journalRoot [data-journal-date="2026-10-05"]').click();
  await expect(line(page)).toBeHidden();
  await page.locator('#journalRoot [data-journal-date="2026-10-06"]').click();
  await expect(line(page).locator('[data-resurface-count]')).toHaveText('5');
  expect(f.errors).toEqual([]);
});

// 요청 #4303: 홈 줄 왼쪽 띠 = 다른 목록과 같은 공용 규칙 — 메모가 달린 노란 형광 줄 = 노란 띠, 옛 밑줄 = 기본 띠(안 보이는 투명이 아님).
test('412: 줄 왼쪽 띠 — 노란 형광(메모 줄 포함)은 노란 띠, 옛 밑줄·글 전체 메모는 기본 띠(공용 규칙, 요청 #4303)', async ({ page }) => {
  const yq = quoteOf(1, 40);
  const hls = [
    hl(H(1), 'reading', R(1), yq, { mark_kind: 'highlight', mark_color: 'yellow' }),
    hl(H(2), 'reading', R(2), quoteOf(2, 41), { mark_kind: 'highlight', mark_color: 'green' }),
    hl(H(3), 'reading', R(3), quoteOf(3, 42)), // 옛 밑줄
  ];
  const memos = [
    { id: M(5), target_type: 'reading', target_id: R(1), target_title: '가상 글 01', body: '노란 줄에 단 가짜 메모', quote: yq, kind: null, created_at: at(5), updated_at: at(5) },
    { id: M(6), target_type: 'reading', target_id: R(4), target_title: '가상 글 04', body: '글 전체에 단 가짜 메모', quote: null, kind: null, created_at: at(6), updated_at: at(6) },
  ];
  await boot(page, 412, 915, { hls, memos });
  const li = line(page).locator('[data-resurface-row]');
  await expect(li).toHaveCount(4); // 글마다 한 줄(R1 = 노란 형광 또는 그 메모)
  const bands = await li.evaluateAll(els => els.map(e => ({ t: e.querySelector('.hrs-q').textContent, c: getComputedStyle(e.querySelector('.hrs-open')).borderLeftColor, cls: e.className })));
  const css = await page.evaluate(() => { const g = c => { const d = document.createElement('div'); d.className = c; document.body.append(d); const v = getComputedStyle(d).getPropertyValue('--hl-line').trim(); d.remove(); return v; }; const probe = v => { const d = document.createElement('i'); d.style.color = v; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; }; return { yellow: probe(g('hl-c-yellow')), green: probe(g('hl-c-green')), warn: probe('var(--kptu-warning)') }; });
  for (const b of bands) {
    if (/노란/.test(b.t) || b.t === yq) { expect(b.cls, b.t).toContain('hl-c-yellow'); expect(b.c, b.t).toBe(css.yellow); }
    else if (b.t === quoteOf(2, 41)) expect(b.c, b.t).toBe(css.green);
    else expect(b.c, b.t).toBe(css.warn); // 옛 밑줄·글 전체 메모 = 기본 띠
  }
  expect(bands.some(b => b.c === 'rgba(0, 0, 0, 0)')).toBe(false);
});

// 요청 #4303(다시 엶): 글을 안 연 홈에서도 노란 형광 줄에 단 메모 줄 = 노란 띠(공용 캐시가 비어 있어도 홈이 받은 형광 줄로 색을 정함).
test('412: 노란 형광 줄에 단 메모 줄 — 그 글을 안 연 상태에서도 노란 띠(요청 #4303)', async ({ page }) => {
  const rs = [1, 2, 3, 4, 5];
  const hls = rs.map(r => hl(H(r), 'reading', R(r), quoteOf(r, 40 + r) + ' 긴 뒷부분', { mark_kind: 'highlight', mark_color: 'yellow' }));
  const memos = rs.map(r => ({ id: M(10 + r), target_type: 'reading', target_id: R(r), target_title: `가상 글 0${r}`, body: `노란 줄에 단 가짜 메모 ${r}`, quote: quoteOf(r, 40 + r), kind: null, created_at: at(r), updated_at: at(r) }));
  await boot(page, 412, 915, { hls, memos });
  const li = line(page).locator('[data-resurface-row]');
  await expect(li).toHaveCount(5);
  const rows = await li.evaluateAll(els => els.map(e => ({ key: e.dataset.resurfaceRow, cls: e.className, c: getComputedStyle(e.querySelector('.hrs-open')).borderLeftColor })));
  const memoRows = rows.filter(r => r.key === itemKey('m', M(10 + 1)) || rs.some(x => r.key === itemKey('m', M(10 + x))));
  expect(memoRows.length, '메모 줄이 하나도 안 뽑힘 — 시험 자료 조정 필요').toBeGreaterThan(0);
  const yellow = await page.evaluate(() => { const d = document.createElement('div'); d.className = 'hl-c-yellow'; document.body.append(d); const v = getComputedStyle(d).getPropertyValue('--hl-line').trim(); d.remove(); const i = document.createElement('i'); i.style.color = v; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; });
  for (const r of rows) { expect(r.cls, r.key).toContain('hl-c-yellow'); expect(r.c, r.key).toBe(yellow); }
});

// 잠금: 잠근 노트 폴더(하위 폴더·옛 폴더 이름·노트로 비춘 사업 보고 포함)와 잠긴 텔레그램의 밑줄·댓글은 잠긴 동안 홈에 한 번도 그려지지 않고, 풀면 나온다.
// 판정은 노트 화면과 같은 feature-lock.js. 못 읽었으면 가린다. 가린 줄은 본 것으로 적지 않는다.
const F_LOCK = U('e', 1), F_SUB = U('e', 2), F_OPEN = U('e', 3), N_SUB = U('d', 11), N_OLD = U('d', 12), N_OPEN = U('d', 13), MEET = U('f', 1), TG = U('f', 2);
const LOCK_HLS = [hl(H(21), 'reading', R(1), '보통 글 밑줄'), hl(H(22), 'note', N_OPEN, '열린 폴더 밑줄'), hl(H(23), 'note', N_SUB, '감춘 하위 폴더 밑줄')];
const LOCK_MEMOS = [{ id: M(21), target_type: 'note', target_id: N_OLD, target_title: '감춘 옛 이름 제목', body: '감춘 옛 이름 댓글', quote: null, kind: null, created_at: at(5), updated_at: at(5) },
  { id: M(22), target_type: 'meeting', target_id: MEET, target_title: '감춘 보고 제목', body: '감춘 보고 댓글', quote: null, kind: null, created_at: at(6), updated_at: at(6) }];
const OPEN_TEXTS = ['보통 글 밑줄', '열린 폴더 밑줄'];
async function lockBoot(page, width, { pin = '1234', folders = [F_LOCK], features = [], fail = false, hls = LOCK_HLS, memos = LOCK_MEMOS } = {}) {
  const s = { fail };
  // 한 번이라도 그려진 줄 글을 모두 모은다(깜박임도 잡는다).
  await page.addInitScript(() => {
    window.__rsDrawn = []; window.__rsPaints = 0;
    new MutationObserver(list => {
      if (list.some(m => m.target.matches?.('[data-journal-resurface]') && [...m.addedNodes].some(n => n.querySelector?.('[data-resurface-row]')))) window.__rsPaints++;
      for (const e of document.querySelectorAll('[data-journal-resurface] [data-resurface-row]')) window.__rsDrawn.push(e.textContent);
    }).observe(document, { childList: true, subtree: true });
  });
  const install = async () => {
    await page.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/rpc/app_lock_'), route => {
      const name = new URL(route.request().url()).pathname.split('/').pop();
      if (s.fail && name === 'app_lock_note_folders') return route.fulfill({ status: 500, json: {} });
      if (name === 'app_lock_read') return route.fulfill({ json: { has_pin: !!pin, features, relock: '5m', left: 5, blocked_until: null } });
      if (name === 'app_lock_note_folders') return route.fulfill({ json: { folders, covered: folders.length ? [F_LOCK, F_SUB] : [], top_names: folders.length ? ['가상 비밀'] : [] } });
      if (name === 'app_lock_check') return route.fulfill({ json: { ok: route.request().postDataJSON().p_pin === pin, left: 5, blocked_until: null } });
      return route.fulfill({ status: 404, json: {} });
    });
    // 저장한 글 줄이 가리키는 노트(직접 쓴 글이면 번호) — 이 자료의 글은 모두 주소로 넣은 글이다.
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_reading_items' && (u.searchParams.get('select') || '').startsWith('ref:'), route =>
      route.fulfill({ json: new URL(route.request().url()).searchParams.get('id').slice(4, -1).split(',').map(ref => ({ ref, note_id: null })) }));
    await page.route(u => u.origin === SB && ['/rest/v1/app_notes', '/rest/v1/app_meetings', '/rest/v1/app_feed_items'].includes(u.pathname), route => {
      const u = new URL(route.request().url()), q = u.searchParams;
      if (route.request().method() !== 'GET') return route.fallback();
      if (u.pathname.endsWith('app_meetings')) return (q.get('id') || '').startsWith('in.(') ? route.fulfill({ json: [{ id: MEET }] }) : route.fallback();
      if (u.pathname.endsWith('app_feed_items')) return (q.get('id') || '').startsWith('in.(') ? route.fulfill({ json: [{ id: TG }] }) : route.fallback();
      if (q.has('record_ref')) return route.fulfill({ json: [{ record_ref: MEET, folder_id: F_LOCK, folder: '가상 비밀' }] });
      if (!(q.get('id') || '').startsWith('in.(')) return route.fallback();
      const note = (id, folder_id, folder) => ({ id, ai_export_allowed: true, family_list: null, family_past: null, folder_id, folder });
      return route.fulfill({ json: [note(N_SUB, F_SUB, '안쪽'), note(N_OLD, null, '가상 비밀'), note(N_OPEN, F_OPEN, '보통')] });
    });
  };
  const f = await boot(page, width, 915, { hls, memos, after: install });
  return Object.assign(s, { f, errors: f.errors });
}
const drawn = page => page.evaluate(() => window.__rsDrawn.join('|'));
async function unlock(page) {
  await page.evaluate(() => window.KPTUFeatureLock.askNotes());
  for (const d of '1234') await page.locator(`dialog.lk-here [data-lk-key="${d}"]`).click();
}
const relock = page => page.evaluate(() => { const fl = window.KPTUFeatureLock, r = fl.settings().relock; fl.applySaved({ features: fl.settings().features, relock: 'close' }); Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.visibilityState; fl.settings().relock = r; });
const KEY = { sub: itemKey('h', H(23)), old: itemKey('m', M(21)), meet: itemKey('m', M(22)) };

for (const width of [412, 1280]) test(`${width}: 잠근 폴더 노트의 밑줄·댓글은 잠긴 동안 한 번도 그려지지 않고 본 것으로 적히지 않는다 — 풀면 나오고, 다시 잠기면 빠졌다가 풀면 같은 줄이 돌아온다`, async ({ page }) => {
  const s = await lockBoot(page, width);
  await expect(rows(page)).toHaveCount(2);
  expect((await texts(page)).sort()).toEqual([...OPEN_TEXTS].sort());
  await expect(line(page).locator('[data-resurface-count]')).toHaveText('2');
  expect(await page.evaluate(() => window.__rsPaints)).toBe(1); // 한 번에 그린다
  await expect.poll(() => seenToday(s.f).length).toBe(2);
  for (const k of Object.values(KEY)) expect(seenToday(s.f)).not.toContain(k);
  expect(await drawn(page)).not.toContain('감춘');

  await unlock(page);
  await expect(rows(page)).toHaveCount(5);
  const all = await texts(page);
  expect(all.filter(t => t.startsWith('감춘')).sort()).toEqual(['감춘 보고 댓글', '감춘 옛 이름 댓글', '감춘 하위 폴더 밑줄']);
  await expect.poll(() => seenToday(s.f).length).toBe(5);

  await relock(page);
  await expect(rows(page)).toHaveCount(2);
  await expect(line(page)).not.toContainText('감춘');
  await unlock(page);
  await expect(rows(page)).toHaveCount(5);
  expect(await texts(page)).toEqual(all);
  expect(s.errors).toEqual([]);
});

test('412: 잠근 폴더 목록을 못 읽었으면 노트 줄은 모두 가리고 다른 글 줄만 보인다 — 읽히면 나온다', async ({ page }) => {
  const s = await lockBoot(page, 412, { folders: [], fail: true });
  await expect.poll(() => texts(page)).toEqual(['보통 글 밑줄']);
  expect(await drawn(page)).not.toContain('폴더');
  s.fail = false;
  await page.evaluate(() => window.KPTUFeatureLock.refresh());
  await expect(rows(page)).toHaveCount(5); // 잠근 폴더가 없다
});

test('412: 잠금을 쓰지 않으면 처음부터 모두 한 번에 보인다', async ({ page }) => {
  await lockBoot(page, 412, { pin: null, folders: [] });
  await expect(rows(page)).toHaveCount(5);
  expect(await page.evaluate(() => window.__rsPaints)).toBe(1);
});

test('412: 다른 화면에서 잠금이 풀리고 다시 잠겨도 홈에는 가린 채 돌아온다 — 안 본 줄은 적지 않는다', async ({ page }) => {
  const s = await lockBoot(page, 412);
  await expect(rows(page)).toHaveCount(2);
  await expect.poll(() => seenToday(s.f).length).toBe(2);
  await page.evaluate(() => window.KPTURouter.go('tasks', { source: 'delegated' }));
  await expect(page.locator('#tasksView')).toBeVisible();
  await unlock(page);
  await expect(line(page).locator('[data-resurface-row]')).toHaveCount(5);
  await relock(page);
  await expect(line(page).locator('[data-resurface-row]')).toHaveCount(2);
  await page.evaluate(() => window.KPTURouter.go('home', { source: 'delegated' }));
  await expect(rows(page)).toHaveCount(2);
  for (const k of Object.values(KEY)) expect(seenToday(s.f)).not.toContain(k);
});

test('412: 잠긴 텔레그램의 밑줄도 풀면 나오고 다시 잠기면 빠진다', async ({ page }) => {
  await lockBoot(page, 412, { folders: [], features: ['telegram'], memos: [], hls: [LOCK_HLS[0], hl(H(24), 'telegram', TG, '감춘 소식 밑줄')] });
  await expect.poll(() => texts(page)).toEqual(['보통 글 밑줄']);
  expect(await drawn(page)).not.toContain('감춘');
  await unlock(page);
  await expect(rows(page)).toHaveCount(2);
  await relock(page);
  await expect.poll(() => texts(page)).toEqual(['보통 글 밑줄']);
});
