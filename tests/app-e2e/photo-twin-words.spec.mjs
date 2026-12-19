import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';

// PLANTFIND ①(요청 #4187): 폰 앱을 켜 두면 뒤에서 폰 사진의 '식물' 낱말이 같은 원드라이브 사진에도 붙는다(화면에는 아무것도 안 뜸). 앱을 다시 켜면 이은 사진은 다시 읽지 않는다.
// 지어낸 서버·앱 다리·가짜 사진만. 시작까지 20초 기다리는 것은 시험에서만 0.2초로 줄인다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', KEY = 'PhoneKeyForTest_0123456789';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.5.50';
const shot = (id, name, at, size) => ({ id, name, day: at.slice(0, 10), taken_at: at, uploaded_at: at, size_bytes: size, approx: false, kind: 'photo', width: 10, height: 10, duration_ms: null, screenshot: false });
// 1 = 사본 있음, 2 = 같은 이름 다른 때, 3 = 편집본(크기 다름), 4 = 사본에서 사람이 지운 말, 5 = 식물 낱말 없음.
const PHONE = [shot('1', 'A1.jpg', '2026-05-01T03:00:00.000Z', 11), shot('2', 'A2.jpg', '2026-05-02T03:00:00.000Z', 12), shot('3', 'A3.jpg', '2026-05-03T03:00:00.000Z', 13), shot('4', 'A4.jpg', '2026-05-04T03:00:00.000Z', 14), shot('5', 'A5.jpg', '2026-05-05T03:00:00.000Z', 15)];
const OD = [shot('O1', 'a1.JPG', '2026-05-01T03:00:01.000Z', 11), shot('O2', 'A2.jpg', '2026-05-02T12:00:00.000Z', 12), shot('O3', 'A3.jpg', '2026-05-03T03:00:00.000Z', 99), shot('O4', 'A4.jpg', '2026-05-04T03:00:00.000Z', 14), shot('O5', 'A5.jpg', '2026-05-05T03:00:00.000Z', 15)];

test.use({ viewport: { width: 412, height: 860 } });
async function open(page) {
  const s = { errors: [], ids: [], posts: [], table: [] };
  s.table = [...['1', '2', '3', '4'].map(n => ({ source: 'phone', item_key: `ms:${n}`, word: '식물', label: 'mlkit:1', score: .9, hidden_at: null, created_at: `2026-06-0${n}T00:00:00.000Z` })),
    { source: 'phone', item_key: 'ms:5', word: '바다', label: 'mlkit:2', score: .9, hidden_at: null, created_at: '2026-06-05T00:00:00.000Z' },
    { source: 'onedrive', item_key: 'O4', word: '식물', label: 'mlkit:1', score: .9, hidden_at: '2026-06-06T00:00:00.000Z', created_at: '2026-06-06T00:00:00.000Z' }];
  page.on('pageerror', e => s.errors.push(e.message));
  await page.addInitScript(key => {
    window.KPTUOdWarm = { run: () => null };
    const listeners = [], prev = window.KPTUAppShell;
    window.KPTUAppShell = {
      postMessage(m) { if (m === 'photos:hello') setTimeout(() => listeners.forEach(fn => fn({ data: `photos:state:{"access":"full","key":"${key}","trash":true}` })), 0); prev?.postMessage?.(m); },
      addEventListener(type, fn) { if (type === 'message') listeners.push(fn); prev?.addEventListener?.(type, fn); },
    };
  }, KEY);
  await openHome(page, { now: '2026-10-06T01:00:00Z', beforeLoad: async () => {
    // 시험 시계(page.clock)가 setTimeout을 바꾼 뒤에 줄인다.
    await page.addInitScript(() => { const real = window.setTimeout; window.setTimeout = (fn, ms, ...a) => real.call(window, fn, ms === 20000 || ms === 1500 ? 200 : ms, ...a); });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_words', r => {
      const q = new URL(r.request().url()).searchParams, list = k => (q.get(k) || '').slice(4, -1).split(',').map(x => x.replace(/"/g, ''));
      if (r.request().method() === 'POST') {
        for (const b of r.request().postDataJSON()) { s.posts.push(b); if (!s.table.some(t => t.source === b.source && t.item_key === b.item_key && t.word === b.word)) s.table.push({ ...b, hidden_at: null, created_at: '2026-10-06T01:00:00.000Z' }); }
        return r.fulfill({ status: 201, body: '' });
      }
      let rows = s.table.filter(t => `eq.${t.source}` === q.get('source'));
      if (q.get('label')?.startsWith('like')) rows = rows.filter(t => t.label.startsWith('ms:')); else if (q.get('label')) rows = rows.filter(t => list('label').includes(t.label));
      if (q.get('item_key')) rows = rows.filter(t => list('item_key').includes(t.item_key));
      if (q.get('word_key')) rows = rows.filter(t => !t.hidden_at && list('word_key').includes(t.word));
      if (q.get('created_at')) rows = rows.filter(t => t.created_at >= q.get('created_at').slice(4));
      return r.fulfill({ json: q.get('order')?.startsWith('created_at.desc') ? [...rows].reverse() : rows });
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', r => {
      const b = r.request().postDataJSON();
      if (b.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '가상 카메라' }, can_delete: true } });
      if (b.action === 'library') return r.fulfill({ json: { items: OD.filter(o => o.taken_at < b.cursor.t).sort((a, c) => c.taken_at.localeCompare(a.taken_at)), next_cursor: null, indexing: false } });
      return r.fulfill({ json: {} });
    });
    await page.route('**/__phone/**', r => {
      const u = new URL(r.request().url()); if (!u.pathname.endsWith('/ids')) return r.fulfill({ status: 404, body: '' });
      const want = u.searchParams.get('ids').split(','); s.ids.push(want); return r.fulfill({ json: { items: PHONE.filter(p => want.includes(p.id)) } });
    });
  } });
  return s;
}
const ended = page => page.evaluate(async () => { for (let i = 0; i < 100 && !window.KPTUTwinWords; i++) await new Promise(ok => setTimeout(ok, 100)); return window.KPTUTwinWords || null; });

test.describe('폰 앱', () => {
  test.use({ userAgent: ANDROID });
  test('같은 사진에만 낱말이 붙고, 화면에는 아무것도 뜨지 않고, 다시 켜면 이어서만 한다', async ({ page }) => {
    const s = await open(page);
    expect(await ended(page)).toMatchObject({ why: 'done' });
    const live = () => s.table.filter(t => t.source === 'onedrive' && !t.hidden_at).map(t => [t.item_key, t.word, t.label, t.origin]);
    expect(live()).toEqual([['O1', '식물', 'ms:1', 'auto']]);
    expect(s.table.find(t => t.item_key === 'O4').hidden_at).toBeTruthy(); // 사람이 지운 말
    expect(s.ids).toEqual([['1', '2', '3', '4']]);
    await expect(page.locator('.kptu-notice:visible')).toHaveCount(0);
    s.ids.length = 0; s.table.push({ source: 'phone', item_key: 'ms:5', word: '꽃', label: 'mlkit:3', score: .9, hidden_at: null, created_at: '2026-10-06T00:30:00.000Z' });
    await page.reload(); expect(await ended(page)).toMatchObject({ why: 'done' });
    expect(s.ids.flat()).not.toContain('1'); expect(live().map(x => x[0])).toEqual(['O1', 'O5']); expect(s.errors).toEqual([]);
  });
});
test('PC·폰 브라우저에서는 불러오지 않는다', async ({ page }) => {
  const asked = []; page.on('request', r => { if (r.url().includes('photo-twin-words')) asked.push(r.url()); });
  const s = await open(page); await page.waitForTimeout(1500);
  expect(asked).toEqual([]); expect(s.posts).toEqual([]);
});
