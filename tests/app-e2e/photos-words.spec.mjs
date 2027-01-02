import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { screenFind, screenFindLocator } from './helpers/screen-find.mjs';
// S73-129 PHOTO-찾는말 ③(설계 docs/design/photo-search-index.md, 결정 원문 docs/design/approved/photo-search-index.md 시안 A, 결정 장부 Q7·E2).
// 지어낸 서버(네트워크 없음): 찾는 말 표 app_photo_words(주인 한 작업공간, 메모리 줄)와 찾기 함수 app_photo_find(숨김 아닌 낱말 앞부분 맞춤),
// 원드라이브 목록(처음 쪽에는 없는 옛 사진 OLD1 — 고른 id 받기 star_ids로만 나옴). 시험 자료는 가짜 낱말·가짜 열쇠만.
// 지킬 것: ① 찾는 말로 찾으면 받아 두지 않은 사진이 바로 보이고, 다음 쪽 받기·[더 찾기]·'받은 N장'이 없다(밑 줄 '찾은 사진 N장', 칸에 '찾는 말').
// ② 정보 수정 '찾는 말' 칩: 더하기·수정·삭제가 누르는 즉시 서버로 가고, 창을 새로 열어도 그대로. 삭제한 자동 말은 폰이 다시 넣어도 안 보인다.
// ③ S73-140 크게 보기 [정보] 칸 '찾는 말' 줄: 자동(점선+'자동')·직접(색) 칩, 정보 수정에서 더하면 보임, 칩 누르면 그 낱말로 사진 찾기.
//   PHO3(요청 4092번 ①, 2026-12-11 사용자 결정): 말이 없어도 줄은 늘 보이고 끝 [+]로 그 자리에서 더한다(예전 '없으면 줄 없음'을 바꿈).
// 남의 작업공간 거절은 서버(RLS·INVOKER) 몫이라 tests/security 정적·PostgreSQL 시험이 지킨다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const CDN = 'https://od-thumb.example.test';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const photo = (id, name, at) => ({ id, name, day: at.slice(0, 10), taken_at: at, uploaded_at: at, size_bytes: 100 + id.length, approx: false, kind: 'photo', screenshot: false, duration_ms: null });
const PAGE = [photo('O1', 'a.jpg', '2026-10-30T03:00:00.000Z'), photo('O2', 'b.jpg', '2026-10-28T03:00:00.000Z')];
const OLD = photo('OLD1', 'c.jpg', '2019-05-04T03:00:00.000Z');
// S73-133: 여러 장(27장) 같은 날 — 그날 '모두 선택'으로 한 번에 고른다.
const MANY = Array.from({ length: 27 }, (_, i) => photo(`M${String(i + 1).padStart(2, '0')}`, `m${i + 1}.jpg`, `2026-10-29T0${1 + Math.floor((i * 5) / 60)}:${String((i * 5) % 60).padStart(2, '0')}:00.000Z`));
const ALL = [...PAGE, ...MANY, OLD];

function wordsServer() {
  let n = 0;
  const rows = [];
  const at = () => new Date(Date.UTC(2026, 10, 30, 0, 0, n)).toISOString();
  const add = (r, { ignore = false } = {}) => {
    const dup = rows.find(x => x.source === r.source && x.item_key === r.item_key && x.word === r.word);
    if (dup) { if (ignore) return null; throw Object.assign(new Error('dup'), { code: '23505' }); }
    n++;
    const row = { hidden_at: null, created_at: at(), label: null, ...r };
    rows.push(row);
    return row;
  };
  return { rows, add };
}

// 쓸 자동 말인지의 서버 규칙(app_photo_word_shown)을 줄인 것: 옛 인식기 줄은 쓰지 않는다. 진짜 규칙은 tests/auth-handoff/photo-words-shown-db.test.mjs가 본다.
const shown = x => x.origin === 'me' || !/^mlkit:/.test(x.label || '');
async function fixture(page, { many = false } = {}) {
  const state = { errors: [], lib: [], picks: [], posts: [], patches: [], deletes: [], idAsks: [], finds: [], learns: [], skips: [], skipPosts: [], alikes: [], alikeGets: [], alikesMissing: false, failPost: false };
  const first = many ? [PAGE[0], ...MANY, PAGE[1]] : PAGE;
  const words = wordsServer();
  words.add({ workspace_id: 'w', source: 'onedrive', item_key: 'OLD1', word: '가짜말', origin: 'me' });
  words.add({ workspace_id: 'w', source: 'onedrive', item_key: 'O1', word: '가짜개', origin: 'auto', label: 'clip:1:animal-0001', score: 0.9 });
  words.add({ workspace_id: 'w', source: 'onedrive', item_key: 'O1', word: '가짜산책', origin: 'me' });
  state.words = words;
  page.on('pageerror', e => state.errors.push(e.message));
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  await installViewPrefsServer(page, { photo_sources_phone: { onedrive: true, gdrive: false, phone: false }, photo_sources_pc: { onedrive: true, gdrive: false, phone: false } });
  await openHome(page, { beforeLoad: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_tags', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_info_edits', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === CDN, r => r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }));
    // 찾기 함수: 낱말마다 숨김 아닌 찾는 말 앞부분 맞춤, 모두 걸린 사진만.
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_photo_find', r => {
      const b = r.request().postDataJSON();
      state.finds.push(b);
      const keys = new Map();
      for (const w of words.rows.filter(x => !x.hidden_at && shown(x))) {
        const k = `${w.source}|${w.item_key}`;
        if (!keys.has(k)) keys.set(k, { s: w.source, k: w.item_key, set: new Set() });
        for (const q of b.p_words) if (w.word.toLowerCase().startsWith(q.toLowerCase())) keys.get(k).set.add(q);
      }
      const items = [...keys.values()].filter(x => x.set.size === b.p_words.length).map(x => ({ s: x.s, k: x.k, d: ALL.find(p => p.id === x.k)?.day || null, w: 'word' }));
      return r.fulfill({ json: { items, more: false } });
    });
    // PHO3 ③: 거절한 추천 표(app_photo_word_skips) — 주인 한 작업공간, 메모리 줄.
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_word_skips', r => {
      const req = r.request(), u = new URL(req.url()), eq = name => (u.searchParams.get(name) || '').replace(/^eq\./, '');
      if (req.method() === 'GET') return r.fulfill({ json: state.skips.filter(x => x.workspace_id === eq('workspace_id') && x.source === eq('source') && x.item_key === eq('item_key')).map(x => ({ word: x.word })) });
      if (req.method() === 'POST') { const b = req.postDataJSON(); state.skipPosts.push(b); if (!state.skips.some(x => x.item_key === b.item_key && x.word === b.word)) state.skips.push(b); return r.fulfill({ status: 201, body: '' }); }
      return r.fulfill({ status: 405, body: '' });
    });
    // PHO5 ⑤: 닮은 사진 표(app_photo_alikes, 폰 앱이 적음) — 주인 한 작업공간, 이 사진이 어느 쪽에 있든(or). alikesMissing = 적용 전(404).
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_alikes', r => {
      const req = r.request(), u = new URL(req.url());
      if (req.method() !== 'GET') return r.fulfill({ status: 405, body: '' });
      state.alikeGets.push(u.search);
      if (state.alikesMissing) return r.fulfill({ status: 404, json: { code: '42P01', message: 'relation does not exist' } });
      const ws = (u.searchParams.get('workspace_id') || '').replace(/^eq\./, ''), or = u.searchParams.get('or') || '';
      const m = or.match(/^\(and\(source\.eq\.(\w+),item_key\.eq\."((?:[^"\\]|\\.)*)"\),and\(other_source\.eq\.\1,other_key\.eq\."\2"\)\)$/);
      if (!m) return r.fulfill({ status: 400, json: { message: 'bad or' } });
      const [, src, key] = m;
      return r.fulfill({ json: state.alikes.filter(x => x.workspace_id === ws && ((x.source === src && x.item_key === key) || (x.other_source === src && x.other_key === key))) });
    });
    // PHO3 ②: 자동 말을 고치면 짝 기록 함수(app_photo_word_learn) 한 번.
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_photo_word_learn', r => { state.learns.push(r.request().postDataJSON()); return state.failLearn ? r.fulfill({ status: 404, json: { code: 'PGRST202', message: 'not found' } }) : r.fulfill({ status: 204, body: '' }); });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_words', async r => {
      const req = r.request(), u = new URL(req.url()), m = req.method();
      const eq = name => (u.searchParams.get(name) || '').replace(/^eq\./, '');
      // DBSIZE130: 줄 번호(id) 칸은 없다 — 읽거나 걸러 달라면 진짜 서버처럼 400. 줄은 (작업공간, 출처, 사진 열쇠, 낱말)로 가리킨다.
      if (u.searchParams.has('id') || (u.searchParams.get('select') || '').split(',').includes('id')) { state.idAsks.push(u.search); return r.fulfill({ status: 400, json: { code: '42703', message: 'column app_photo_words.id does not exist' } }); }
      if (m === 'GET') {
        const keyQ = u.searchParams.get('item_key') || '';
        // item_key=in.("a","b") — 여러 장 공통 말 읽기.
        const keys = keyQ.startsWith('in.(') ? [...keyQ.slice(4, -1).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(x => x[1].replace(/\\(.)/g, '$1')) : [eq('item_key')];
        const live = u.searchParams.get('hidden_at') === 'is.null', origin = u.searchParams.get('origin') ? eq('origin') : null;
        return r.fulfill({ json: words.rows.filter(x => x.workspace_id === eq('workspace_id') && x.source === eq('source') && keys.includes(x.item_key) && (!live || !x.hidden_at) && (!origin || x.origin === origin) && (!u.searchParams.has('app_photo_word_shown') || shown(x)))
          .map(x => (/app_photo_word_shown/.test(u.searchParams.get('select') || '') ? { ...x, shown: shown(x) } : x)) });
      }
      if (m === 'POST') {
        if (state.failPost) return r.fulfill({ status: 403, json: { code: '42501', message: 'permission denied' } });
        const body = req.postDataJSON();
        state.posts.push(body);
        const list = Array.isArray(body) ? body : [body];
        const ignore = /ignore-duplicates/.test(req.headers().prefer || '');
        const made = list.map(x => words.add(x, { ignore })).filter(Boolean);
        return r.fulfill({ status: 201, json: made });
      }
      const row = words.rows.find(x => x.workspace_id === eq('workspace_id') && x.source === eq('source') && x.item_key === eq('item_key') && x.word === eq('word'));
      if (m === 'PATCH') {
        const body = req.postDataJSON();
        state.patches.push(body);
        if (row) Object.assign(row, body);
        return r.fulfill({ json: row ? [row] : [] });
      }
      if (m === 'DELETE') {
        state.deletes.push(eq('word'));
        if (row) words.rows.splice(words.rows.indexOf(row), 1);
        return r.fulfill({ status: 204, body: '' });
      }
      return r.fulfill({ status: 405, body: '' });
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
      const body = r.request().postDataJSON();
      if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '카메라' }, can_delete: true, whole: true } });
      if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false, changed: 0 } });
      if (body.action === 'photo-urls') return r.fulfill({ json: { urls: Object.fromEntries(body.ids.map(id => [id, `${CDN}/${body.size}/${id}.png`])), failed: {} } });
      if (body.action === 'library') {
        if (Array.isArray(body.star_ids)) { state.picks.push(body.star_ids); return r.fulfill({ json: { items: ALL.filter(p => body.star_ids.includes(p.id)), next_cursor: null, indexing: false } }); }
        state.lib.push(body.cursor || null);
        // 처음 쪽 뒤에도 다음 쪽이 있는 척(받기가 늘면 시험이 안다) — 둘째 쪽부터는 빈 쪽.
        return r.fulfill({ json: { items: body.cursor ? [] : first, next_cursor: body.cursor ? null : { t: first.at(-1).taken_at, id: 'c1' }, indexing: false } });
      }
      if (body.action === 'months') return r.fulfill({ json: { months: { '2026-10': first.length, '2019-05': 1 }, total: first.length + 1 } });
      if (body.action === 'folders-tree') return r.fulfill({ json: { top: { id: 'T', name: '카메라', count: 3, total: 3, enabled: true }, folders: [], indexing: false, whole: true } });
      if (body.action === 'calendar') return r.fulfill({ json: { days: {}, covers: {} } });
      if (body.action === 'photos-meta-read') return r.fulfill({ json: { items: body.ids.map(id => ({ id, can: true, taken: ALL.find(p => p.id === id)?.taken_at, lat: null, lon: null })) } });
      return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
    });
  } });
  return state;
}
async function openPhotos(page) {
  const wide = (page.viewportSize()?.width || 1280) > 760;
  if (wide) await page.locator('#appView>.app-nav').getByRole('link', { name: '사진', exact: true }).click();
  else { await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click(); await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click(); } // MENU-폰막대(요청 4123번): 메뉴 칸은 모두 하단바([메뉴] 창에 메뉴 줄 없음)
  await expect(page.locator('#photosView')).toBeVisible();
}
const cells = page => page.locator('#photosRoot [data-photos-list] [data-photos-open]');
const foot = page => page.locator('#photosRoot [data-photos-foot]');
// PC = 우클릭 메뉴, 폰 = 꾹 눌러 고른 뒤 아래 줄 [메뉴] 안 [정보 수정](폰 앱이 아니어도 '찾는 말'은 연다).
async function openInfo(page, id) {
  const cell = page.locator(`#photosRoot [data-photos-list] [data-photos-id="${id}"]`);
  if ((page.viewportSize()?.width || 1280) > 760) {
    await cell.click({ button: 'right' });
    const menu = page.locator('#photosPhotoMenu');
    await expect(menu).toBeVisible();
    await menu.getByRole('button', { name: '정보 수정', exact: true }).click();
  } else {
    const off = page.locator('#photosRoot [data-photos-sel-off]');
    if (await off.isVisible()) await off.click(); // 앞에서 고른 채 남았으면 끝내고 다시 고른다
    const b = await cell.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
    await expect(page.locator('#photosRoot [data-photos-sel-count]')).toHaveText('1개 선택됨');
    await page.locator('#photosRoot [data-photos-act-more]').click();
    await page.locator('#photoBarMenu').getByRole('button', { name: '정보 수정', exact: true }).click();
  }
  const dlg = page.locator('#photoInfoDialog');
  await expect(dlg).toBeVisible();
  return dlg;
}
const chipTexts = dlg => dlg.locator('[data-pi-chips] .pi-chip').allTextContents();
// S73-133: 한글 자판 흉내 — 글자를 짓는 중(compositionstart/update) Enter(keyCode 229, isComposing) 뒤 짓기 끝(compositionend),
// 이어서 자판이 보내는 진짜 Enter 한 번(keyCode 13). 삼성 자판 [완료]가 이렇게 온다.
async function typeKorean(input, text, { trailingEnter = true } = {}) {
  await input.evaluate((el, { text, trailingEnter }) => {
    el.focus();
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
    el.value = text;
    el.dispatchEvent(new CompositionEvent('compositionupdate', { bubbles: true, data: text }));
    el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, data: text, inputType: 'insertCompositionText' }));
    el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter', code: 'Enter', keyCode: 229, which: 229, isComposing: true }));
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: text }));
    if (trailingEnter) el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter', code: 'Enter', keyCode: 13, which: 13 }));
  }, { text, trailingEnter });
}
// 같은 날 27장을 한 번에 고르고 아래 줄 [메뉴] → [정보 수정].
async function openInfoMany(page) {
  const cell = page.locator('#photosRoot [data-photos-list] [data-photos-id="M01"]');
  await expect(cell).toBeVisible();
  const off = page.locator('#photosRoot [data-photos-sel-off]');
  if (await off.isVisible()) await off.click();
  await cell.evaluate(el => el.scrollIntoView({ block: 'center' })); // MENU125: 폰은 하단바 위에 [파일] 하위 탭 줄이 있어 맨 아래 칸은 굴려 올린 뒤 누른다
  const b = await cell.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
  await expect(page.locator('#photosRoot [data-photos-sel-count]')).toHaveText('1개 선택됨');
  await page.locator('#photosRoot [data-photos-day-pick="2026-10-29"]').click();
  await expect(page.locator('#photosRoot [data-photos-sel-count]')).toHaveText('27개 선택됨');
  await page.locator('#photosRoot [data-photos-act-more]').click();
  await page.locator('#photoBarMenu').getByRole('button', { name: '정보 수정', exact: true }).click();
  const dlg = page.locator('#photoInfoDialog');
  await expect(dlg).toBeVisible();
  return dlg;
}
// 알림이 창(모달) 위에 실제로 보이는지: 알림 한가운데 점의 맨 위 요소가 알림 안이어야 한다.
// 알림 글은 누르기를 통과시키므로(pointer-events:none) 재는 동안만 잠깐 켠다.
const noticeOnTop = page => page.locator('.kptu-notice:not([hidden])').evaluate(n => {
  n.style.pointerEvents = 'auto';
  try { const r = n.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && n.contains(t); }
  finally { n.style.pointerEvents = ''; }
});

// S73-140: 크게 보기 [정보] 칸(아래 줄 [더보기] 안 [정보]).
const viewer = page => page.locator('[data-diary-viewer]');
const infoPanel = page => viewer(page).locator('[data-diary-viewer-info]');
async function openViewerInfo(page, id) {
  await page.locator(`#photosRoot [data-photos-list] [data-photos-id="${id}"]`).click();
  await expect(viewer(page)).toBeVisible();
  await viewer(page).locator('.diary-viewer-actions [data-strip-act="more"]').click();
  await page.locator('#photoBarMenu').getByRole('button', { name: '정보', exact: true }).click();
  await expect(infoPanel(page)).toBeVisible();
}
const infoNames = page => infoPanel(page).evaluate(dl => [...dl.querySelectorAll('dt')].map(dt => dt.textContent));
const infoChips = page => infoPanel(page).locator('dd[data-strip-words] .pi-chip');
// PHO3-fix(UI-버튼기준): 누르는 칸 세로 범위 — 단추 가운데 세로줄에서 위아래 --kptu-touch-target/2-1 지점까지 그 단추가 눌리는지(::after 범위 포함).
// STAB-main간헐(#4134): 정보 칸은 사진이 다 받아지면(불러오기 시간 줄)·위치가 오면 통째로 다시 그려 칩 요소가 바뀐다(photo-strip.js paintInfo).
// locator.evaluate는 요소를 찾은 뒤 따로 재므로, 그 사이에 다시 그려지면 떨어져 나간 옛 요소(크기 0, 0,0 자리)를 재어 '누르는 범위' 단언이 깨졌다(CI에서만).
// 화면에 붙어 있는 요소를 잰 값이 나올 때까지 다시 찾아 재고, 단언은 그 값에 그대로 한다(기준은 낮추지 않음).
const tapSpan = async loc => {
  let s = null;
  await expect.poll(async () => (s = await loc.evaluate(el => {
    const t = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kptu-touch-target'));
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, cy = r.top + r.height / 2, half = t / 2 - 1;
    const hit = y => el.contains(document.elementFromPoint(x, y));
    return { attached: el.isConnected, target: t, visible: Math.round(r.height), ok: hit(cy - half) && hit(cy + half) && hit(cy) };
  })).attached).toBe(true);
  return s;
};

for (const [name, viewport, mobile] of [['폰 412', { width: 412, height: 915 }, true], ['PC 1280', { width: 1280, height: 860 }, false]]) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch: mobile, isMobile: mobile });

    test('Q7 찾는 말로 찾기: 받아 두지 않은 사진이 바로 보임 · 다음 쪽 받기 없음 · [더 찾기]·받은 N장 없음', async ({ page }) => {
      const state = await fixture(page);
      await openPhotos(page);
      await expect(cells(page).first()).toBeVisible();
      let last = -1;
      await expect.poll(async () => { const n = state.lib.length, same = n === last; last = n; await page.waitForTimeout(300); return same; }).toBe(true);
      const before = state.lib.length;
      const box = await screenFind(page);
      await box.fill('가짜말');
      await expect.poll(() => state.finds.map(f => f.p_words.join(' '))).toContain('가짜말');
      await expect(cells(page)).toHaveCount(1);
      const hit = cells(page).first();
      await expect(hit).toHaveAttribute('data-photos-id', 'OLD1');
      await expect(hit.locator('[data-photos-word-mark]')).toHaveText('찾는 말');
      await expect(foot(page)).toHaveText('찾은 사진 1장');
      await expect(foot(page).getByRole('button', { name: '더 찾기' })).toHaveCount(0);
      await expect(foot(page)).not.toContainText('받은');
      await page.waitForTimeout(600);
      expect(state.lib.length).toBe(before); // 다음 쪽 받기 없음(걸린 사진만 고른 id로 받음)
      expect(state.picks.flat()).toEqual(['OLD1']);
      // 아무것도 안 걸리면 '맞는 사진이 없어요'(기다림 없음, [더 찾기] 없음).
      await box.fill('없는말');
      await expect(foot(page)).toHaveText('맞는 사진이 없어요.');
      await expect(page.locator('#photosRoot [data-wait]')).toHaveCount(0);
      await expect(foot(page).getByRole('button', { name: '더 찾기' })).toHaveCount(0);
      expect(state.lib.length).toBe(before);
      expect(state.errors).toEqual([]);
    });

    test('요청 5626 옛 인식기가 붙인 말: 칩에 없고, 직접 추가하면 그 줄이 내 말이 된다', async ({ page }) => {
      const state = await fixture(page);
      state.words.add({ workspace_id: 'w', source: 'onedrive', item_key: 'O1', word: '가짜안경', origin: 'auto', label: 'mlkit:9', score: 0.9 });
      await openPhotos(page);
      await expect(cells(page).first()).toBeVisible();
      const dlg = await openInfo(page, 'O1');
      await expect.poll(() => chipTexts(dlg)).toEqual(['자동가짜개×', '가짜산책×']);
      await dlg.locator('[data-pi-words]').getByRole('button', { name: '+ 추가' }).click();
      const input = dlg.locator('[data-pi-word-input="new"]');
      await input.fill('가짜안경');
      await input.press('Enter');
      await expect.poll(() => chipTexts(dlg)).toEqual(['자동가짜개×', '가짜산책×', '가짜안경×']);
      expect(state.posts).toEqual([]); // 같은 줄을 내 말로 바꾼다(겹침으로 실패하지 않는다)
      expect(state.words.rows.filter(r => r.word === '가짜안경').map(r => r.origin)).toEqual(['me']);
      expect(state.errors).toEqual([]);
    });

    test('E2 정보 수정 찾는 말 칩: 더하기·수정·삭제 → 서버 요청 · 새로 열어도 그대로 · 삭제한 자동 말은 다시 안 보임', async ({ page }) => {
      const state = await fixture(page);
      await openPhotos(page);
      await expect(cells(page).first()).toBeVisible();
      let dlg = await openInfo(page, 'O1');
      const words = dlg.locator('[data-pi-words]');
      await expect(words.getByRole('heading', { name: '찾는 말' })).toBeVisible();
      await expect.poll(() => chipTexts(dlg)).toEqual(['자동가짜개×', '가짜산책×']);
      await expect(dlg.locator('.pi-chip.auto')).toHaveCount(1);
      await expect(dlg.locator('[data-pi-words-hint]')).toContainText('삭제한 자동 말은 다시 붙지 않아요');
      // 더하기(+ 추가 → 입력 → Enter). 칩은 누르는 즉시 서버로(창 [저장]과 따로).
      await words.getByRole('button', { name: '+ 추가' }).click();
      const input = dlg.locator('[data-pi-word-input="new"]');
      await expect(input).toBeFocused();
      await input.fill('가짜바다');
      await input.press('Enter');
      await expect.poll(() => state.posts.length).toBe(1);
      expect(state.posts[0]).toMatchObject({ workspace_id: 'w', source: 'onedrive', item_key: 'O1', word: '가짜바다', origin: 'me' });
      await expect.poll(() => chipTexts(dlg)).toEqual(['자동가짜개×', '가짜산책×', '가짜바다×']);
      await dlg.locator('[data-pi-word-input="new"]').press('Escape');
      await expect(dlg).toBeVisible(); // Esc는 입력만 닫고 창은 그대로
      // 수정(칩 누르기 → 글 바꾸기 → Enter) = 낱말 바꾸기 PATCH.
      await words.getByRole('button', { name: '찾는 말 가짜산책, 수정' }).click();
      const edit = dlg.locator('[data-pi-word-input]');
      await expect(edit).toHaveValue('가짜산책');
      await edit.fill('가짜한강');
      await edit.press('Enter');
      await expect.poll(() => state.patches.some(p => p.word === '가짜한강')).toBe(true);
      await expect.poll(() => chipTexts(dlg)).toEqual(['자동가짜개×', '가짜한강×', '가짜바다×']); // 고친 칩은 제자리
      // 자동 말 삭제(×) = 숨김(줄은 남음) + 알림.
      await words.getByRole('button', { name: '자동 찾는 말 가짜개, 삭제' }).click();
      await expect.poll(() => state.patches.some(p => typeof p.hidden_at === 'string')).toBe(true);
      await expect.poll(() => chipTexts(dlg)).toEqual(['가짜한강×', '가짜바다×']);
      await expect(page.locator('.kptu-notice')).toContainText('찾는 말을 삭제했어요');
      expect(state.words.rows.find(r => r.word === '가짜개')?.hidden_at).toBeTruthy();
      expect(state.learns).toEqual([]); // PHO3 ②: 지우기만은 짝이 아니다(지운 수는 서버 트리거가 센다)
      // 내 말 삭제 = 줄 삭제.
      await words.getByRole('button', { name: '찾는 말 가짜바다, 삭제' }).click();
      await expect.poll(() => state.deletes.length).toBe(1);
      await expect.poll(() => chipTexts(dlg)).toEqual(['가짜한강×']);
      // 닫고 다시 열어도 그대로(서버 줄에서 읽음).
      await dlg.locator('[data-pi-close]').click();
      await expect(dlg).toBeHidden();
      // 폰이 같은 자동 말을 다시 넣으려 해도(겹침 무시) 숨긴 줄은 살아나지 않는다.
      state.words.add({ workspace_id: 'w', source: 'onedrive', item_key: 'O1', word: '가짜개', origin: 'auto', label: 'clip:1:animal-0001', score: 0.9 }, { ignore: true });
      dlg = await openInfo(page, 'O1');
      await expect.poll(() => chipTexts(dlg)).toEqual(['가짜한강×']);
      // 지운 자동 말은 찾기에도 안 걸린다.
      await dlg.locator('[data-pi-close]').click();
      // 요청 #4203 뒤(폰): 고르는 중에는 머리 줄이 숨는다(고르기 막대가 맨 위) — 고르기를 끝내면 머리 줄이 그대로 다시 보여야 한다
      // (꾹 눌러 고를 때 막대가 끼며 옮겨진 스크롤은 '아래로 민 것'이 아니다). 찾기는 머리 줄 돋보기로.
      const selOff = page.locator('#photosRoot [data-photos-sel-off]');
      if (await selOff.isVisible()) {
        await selOff.click();
        await expect(page.locator('#photosRoot.is-selecting')).toHaveCount(0);
        await expect(page.locator('#appView')).not.toHaveAttribute('data-rh-off', '');
      }
      const box = await screenFind(page);
      await box.fill('가짜개');
      await expect(foot(page)).toHaveText('맞는 사진이 없어요.');
      expect(state.errors).toEqual([]);
    });
    test('S73-133 여러 장(27장) 한글로 모두에 추가: 서버 27줄 · 공통 칩 보임 · 다시 열어도 보임 · 실패 알림은 창 위에', async ({ page }) => {
      const state = await fixture(page, { many: true });
      state.words.add({ workspace_id: 'w', source: 'onedrive', item_key: 'M01', word: '가짜하나', origin: 'me' }); // 한 장에만 — 공통 아님
      await openPhotos(page);
      let dlg = await openInfoMany(page);
      const words = dlg.locator('[data-pi-words]');
      await expect(dlg.locator('[data-pi-words-hint]')).toContainText('27장');
      await expect(words.locator('[data-wait]')).toHaveCount(0);
      expect(await chipTexts(dlg)).toEqual([]); // 한 장에만 있는 말은 공통 칩이 아니다
      await words.getByRole('button', { name: '+ 모두에 추가' }).click();
      const input = dlg.locator('[data-pi-word-input="new"]');
      await expect(input).toBeFocused();
      await typeKorean(input, '가짜숲');
      await expect.poll(() => state.posts.length).toBe(1);
      expect(state.posts[0]).toHaveLength(27);
      expect(new Set(state.posts[0].map(x => x.item_key)).size).toBe(27);
      expect(state.posts[0].every(x => x.word === '가짜숲' && x.origin === 'me' && x.source === 'onedrive')).toBe(true);
      await expect.poll(() => chipTexts(dlg)).toEqual(['가짜숲']);
      await expect(dlg.locator('[data-pi-word-input="new"]')).toBeVisible(); // 칸은 열린 채 이어서 넣는다
      await expect(page.locator('.kptu-notice')).toContainText('찾는 말을 27장에 추가했어요');
      expect(await noticeOnTop(page)).toBe(true);
      await new Promise(r => setTimeout(r, 500));
      expect(state.posts.length).toBe(1); // 짓기 끝 Enter + 진짜 Enter = 한 번
      // 닫고 다시 열어도 공통 칩(서버에서 읽음).
      await dlg.locator('[data-pi-close]').click();
      await expect(dlg).toBeHidden();
      dlg = await openInfoMany(page);
      await expect.poll(() => chipTexts(dlg)).toEqual(['가짜숲']);
      // 저장 실패면 창 위에 보이는 실패 알림.
      state.failPost = true;
      await dlg.locator('[data-pi-words]').getByRole('button', { name: '+ 모두에 추가' }).click();
      await typeKorean(dlg.locator('[data-pi-word-input="new"]'), '가짜실패');
      const fail = page.locator('.kptu-notice.error');
      await expect(fail).toBeVisible();
      await expect(fail).toContainText('찾는 말을 저장하지 못했어요');
      expect(await noticeOnTop(page)).toBe(true);
      expect(await chipTexts(dlg)).toEqual(['가짜숲']);
      expect(state.errors).toEqual([]);
    });

    // S73-146: 찾는 말만 바꾸고 [저장] → 창 닫힘(찾는 말은 칩에서 이미 저장). 날짜 칸만 만지고 비우면 안내·안 닫힘. 칩 저장 실패면 안 닫힘.
    test('S73-146 찾는 말만 바꾸고 [저장] = 닫힘·알림 한 번 · 안 바꾸고 [저장] = 닫힘 · 날짜 비움 = 안내 · 칩 실패 = 안 닫힘', async ({ page }) => {
      const state = await fixture(page);
      await openPhotos(page);
      await expect(cells(page).first()).toBeVisible();
      let dlg = await openInfo(page, 'O1');
      const save = dlg.locator('[data-pi-save]');
      const status = dlg.locator('[data-pi-status]');
      await expect.poll(() => chipTexts(dlg)).toEqual(['자동가짜개×', '가짜산책×']);
      await expect(dlg.locator('[data-pi-rows] tr')).toHaveCount(1);
      await expect(dlg.locator('[data-pi-rows] [data-wait]')).toHaveCount(0);
      await expect(status).toHaveText(''); // 처음 열면 안내 글 없음
      // ① 칩 더하기(칸은 열린 채) → [저장] → 닫힘 + '찾는 말을 저장했어요' 한 번, 서버 요청은 칩 1번만.
      await dlg.locator('[data-pi-words]').getByRole('button', { name: '+ 추가' }).click();
      await typeKorean(dlg.locator('[data-pi-word-input="new"]'), '가짜딸기');
      await expect.poll(() => state.posts.length).toBe(1);
      await expect(save).toBeEnabled();
      await save.click();
      await expect(dlg).toBeHidden();
      await expect(page.locator('.kptu-notice:not([hidden]) .kptu-notice-text')).toHaveText('찾는 말을 저장했어요');
      await new Promise(r => setTimeout(r, 400));
      expect(state.posts.length).toBe(1);
      // ② 아무것도 안 바꾸고 [저장] → 닫힘(알림 없음).
      dlg = await openInfo(page, 'O1');
      await expect.poll(() => chipTexts(dlg)).toEqual(['자동가짜개×', '가짜산책×', '가짜딸기×']);
      await expect(status).toHaveText('');
      await save.click();
      await expect(dlg).toBeHidden();
      // ③ 날짜 칸만 만지고 값 비움 → 안내 '바꿀 값을 넣어 주세요' · 안 닫힘.
      dlg = await openInfo(page, 'O1');
      await expect(dlg.locator('[data-pi-rows] [data-wait]')).toHaveCount(0);
      await dlg.locator('[data-pi-date]').fill('');
      await expect(status).toHaveText('바꿀 값을 넣어 주세요');
      await save.click();
      await page.waitForTimeout(300);
      await expect(dlg).toBeVisible();
      await expect(status).toHaveText('바꿀 값을 넣어 주세요');
      await dlg.locator('[data-pi-close]').click();
      await expect(dlg).toBeHidden();
      // ④ 칩 저장 실패(요청이 늦게 실패) 중 [저장] → 실패 알림(창 위) · 안 닫힘.
      dlg = await openInfo(page, 'O1');
      await expect.poll(() => chipTexts(dlg)).toEqual(['자동가짜개×', '가짜산책×', '가짜딸기×']);
      state.failPost = true;
      let release;
      const held = new Promise(r => { release = r; });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_words', async r => { if (r.request().method() === 'POST') await held; return r.fallback(); });
      await dlg.locator('[data-pi-words]').getByRole('button', { name: '+ 추가' }).click();
      await typeKorean(dlg.locator('[data-pi-word-input="new"]'), '가짜실패');
      await save.click();
      await page.waitForTimeout(200);
      await expect(dlg).toBeVisible(); // 요청이 끝나기 전에는 닫지 않는다
      release();
      const fail = page.locator('.kptu-notice.error');
      await expect(fail).toContainText('찾는 말을 저장하지 못했어요');
      expect(await noticeOnTop(page)).toBe(true);
      await page.waitForTimeout(300);
      await expect(dlg).toBeVisible();
      expect(state.errors).toEqual([]);
    });

    test('S73-146 여러 장: 모두에 추가 뒤 [저장] = 닫힘', async ({ page }) => {
      const state = await fixture(page, { many: true });
      await openPhotos(page);
      const dlg = await openInfoMany(page);
      await expect(dlg.locator('[data-pi-status]')).toHaveText('');
      await dlg.locator('[data-pi-words]').getByRole('button', { name: '+ 모두에 추가' }).click();
      await typeKorean(dlg.locator('[data-pi-word-input="new"]'), '가짜숲');
      await expect.poll(() => state.posts.length).toBe(1);
      await dlg.locator('[data-pi-save]').click();
      await expect(dlg).toBeHidden();
      await expect(page.locator('.kptu-notice:not([hidden])')).toContainText('찾는 말을');
      expect(state.posts.length).toBe(1);
      expect(state.errors).toEqual([]);
    });

    test('S73-133 한 장 한글 Enter 한 번에 저장 · 고치기도 한글 Enter로', async ({ page }) => {
      const state = await fixture(page);
      await openPhotos(page);
      await expect(cells(page).first()).toBeVisible();
      const dlg = await openInfo(page, 'O1');
      const words = dlg.locator('[data-pi-words]');
      await expect.poll(() => chipTexts(dlg)).toEqual(['자동가짜개×', '가짜산책×']);
      await words.getByRole('button', { name: '+ 추가' }).click();
      await typeKorean(dlg.locator('[data-pi-word-input="new"]'), '가짜숲');
      await expect.poll(() => state.posts.length).toBe(1);
      await expect.poll(() => chipTexts(dlg)).toEqual(['자동가짜개×', '가짜산책×', '가짜숲×']);
      await expect(dlg.locator('[data-pi-word-input="new"]')).toBeFocused();
      await new Promise(r => setTimeout(r, 500));
      expect(state.posts.length).toBe(1);
      await dlg.locator('[data-pi-word-input="new"]').press('Escape');
      await words.getByRole('button', { name: '찾는 말 가짜산책, 수정' }).click();
      await typeKorean(dlg.locator('[data-pi-word-input]'), '가짜강', { trailingEnter: false });
      await expect.poll(() => state.patches.some(p => p.word === '가짜강')).toBe(true);
      await expect.poll(() => chipTexts(dlg)).toEqual(['자동가짜개×', '가짜강×', '가짜숲×']);
      expect(state.errors).toEqual([]);
    });
    test('S73-140 크게 보기 정보 칸 찾는 말 줄: 자동·직접 칩 구분 · 위치 자리 다음 · 없는 사진도 빈 줄 + [+] · 칩 누르면 그 말로 사진 찾기', async ({ page }) => {
      const state = await fixture(page);
      await openPhotos(page);
      await expect(cells(page).first()).toBeVisible();
      await openViewerInfo(page, 'O1');
      await expect(infoChips(page)).toHaveCount(2);
      // 줄 순서: 출처 다음(위치 줄이 있으면 위치 다음), 원본 앞 — 한 번에 그려져 칸 이름 목록이 바로 이 모양이다.
      const names = await infoNames(page);
      expect(names.indexOf('찾는 말')).toBe(names.indexOf('출처') + (names.includes('위치') ? 2 : 1));
      const auto = infoChips(page).nth(0), me = infoChips(page).nth(1);
      await expect(auto).toHaveText('자동가짜개');
      await expect(auto).toHaveClass(/\bauto\b/);
      await expect(me).toHaveText('가짜산책');
      await expect(me).toHaveClass(/\bme\b/);
      // 모양 구분: 자동 = 점선 테두리·바탕 없음, 직접 = 실선·색 바탕.
      const look = el => el.evaluate(n => { const c = getComputedStyle(n); return { border: c.borderTopStyle, bg: c.backgroundColor }; });
      const a = await look(auto), m = await look(me);
      expect(a.border).toBe('dashed');
      expect(m.border).toBe('solid');
      expect(a.bg).not.toBe(m.bg);
      // 검증 판정(자동 칩 ≈1.4:1): 바탕 없는 자동 칩 글자·'자동'·점선은 크게 보기 검은 무대 위에서 글자 대비 4.5:1 이상.
      const ratio = await auto.evaluate(n => {
        const rgb = v => (v.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
        const lum = ([r, g, b]) => [r, g, b].map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((t, x, i) => t + x * [0.2126, 0.7152, 0.0722][i], 0);
        const stage = lum(rgb(getComputedStyle(n.closest('[data-diary-viewer]')).backgroundColor));
        const pair = el => { const c = getComputedStyle(el); const L = lum(rgb(c.color)) * Number(c.opacity) + stage * (1 - Number(c.opacity)); return (Math.max(L, stage) + 0.05) / (Math.min(L, stage) + 0.05); };
        return { word: pair(n), tag: pair(n.querySelector('em')) };
      });
      expect(ratio.word).toBeGreaterThanOrEqual(4.5);
      expect(ratio.tag).toBeGreaterThanOrEqual(4.5);
      // 칩 높이는 정보 수정 창 칩과 같은 기준값(--ds-chip-row-height).
      const h = await me.evaluate(n => [n.getBoundingClientRect().height, parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ds-chip-row-height')) || 0]);
      if (h[1]) expect(Math.abs(h[0] - h[1])).toBeLessThan(1.5);
      // PHO3 ①: 찾는 말이 없는 사진(O2)도 같은 자리에 줄이 있고 칩 없이 [+] 하나(빈 안내 글 없음).
      await viewer(page).locator('[data-diary-viewer-close]').click();
      await expect(viewer(page)).toBeHidden();
      await openViewerInfo(page, 'O2');
      await expect(infoPanel(page).locator('dt', { hasText: '파일' })).toBeVisible();
      const names2 = await infoNames(page);
      expect(names2.indexOf('찾는 말')).toBe(names2.indexOf('출처') + (names2.includes('위치') ? 2 : 1));
      await expect(infoPanel(page).locator('[data-strip-words]')).toHaveCount(1);
      await expect(infoChips(page)).toHaveCount(0);
      await expect(infoPanel(page).locator('[data-strip-words] [data-strip-word-add]')).toHaveCount(1);
      await viewer(page).locator('[data-diary-viewer-close]').click();
      // 칩 누르기 = 크게 보기를 닫고 그 낱말로 사진 찾기(맨 위 '사진에서 찾기' 칸에 그 말, 서버 찾기 한 번).
      await openViewerInfo(page, 'O1');
      const finds = state.finds.length;
      await infoChips(page).nth(0).click();
      await page.locator('#photoBarMenu').getByRole('button', { name: '이 말로 찾기', exact: true }).click(); // V3: 칩 한 번 누르기 = 메뉴
      await expect(viewer(page)).toBeHidden();
      await expect(screenFindLocator(page)).toBeVisible();
      await expect(screenFindLocator(page)).toHaveValue('가짜개');
      await expect.poll(() => state.finds.length).toBeGreaterThan(finds);
      expect(state.finds.at(-1).p_words).toEqual(['가짜개']);
      await expect(cells(page)).toHaveCount(1);
      await expect(cells(page).first()).toHaveAttribute('data-photos-id', 'O1');
      expect(state.errors).toEqual([]);
    });

    test('DBSIZE130 낱말을 고치는 요청이 가는 사이 그 칩을 삭제해도 고친 줄이 지워진다(줄 번호 없이)', async ({ page }) => {
      const state = await fixture(page);
      await openPhotos(page);
      await expect(cells(page).first()).toBeVisible();
      let free; const held = new Promise(ok => { free = ok; });
      await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_words', async r => { if (r.request().method() === 'PATCH') await held; return r.fallback(); });
      await openViewerInfo(page, 'O1');
      await expect(infoChips(page)).toHaveCount(2);
      const item = name => page.locator('#photoBarMenu').getByRole('button', { name, exact: true });
      await infoChips(page).nth(1).click();
      await item('수정').click();
      await infoPanel(page).locator('[data-strip-word-input]').fill('가짜한강');
      await infoPanel(page).locator('[data-strip-word-input]').press('Enter');
      await infoChips(page).nth(1).click();
      await item('삭제').click();
      free();
      await expect.poll(() => state.deletes).toEqual(['가짜한강']);
      await expect(infoChips(page)).toHaveCount(1);
      expect(state.words.rows.filter(x => x.item_key === 'O1').map(x => x.word)).toEqual(['가짜개']);
      expect(state.idAsks).toEqual([]);
      expect(state.errors).toEqual([]);
    });

    test('V3 정보 칸 찾는 말 바로 고치기: 한 번 누르기 = 메뉴(찾기·수정·삭제) · 꾹 누르기 = 흔들리는 고치는 상태(칩마다 ×, 누른 칩은 입력칸, 아무 곳 누르면 확정) · 줄 끝 [+] · 즉시 저장 · 자동 말 지우면 숨김', async ({ page }) => {
      const state = await fixture(page);
      await openPhotos(page);
      await expect(cells(page).first()).toBeVisible();
      await openViewerInfo(page, 'O1');
      const menu = page.locator('#photoBarMenu');
      const item = name => menu.getByRole('button', { name, exact: true });
      await expect(infoChips(page)).toHaveCount(2);
      await expect(infoPanel(page).locator('[data-strip-word-add]')).toHaveCount(1); // 줄 끝 [+]
      // 한 번 누르기 = 메뉴 세 항목(칩을 누른다고 사진 찾기로 가지 않는다).
      await infoChips(page).nth(1).click();
      await expect(viewer(page)).toBeVisible();
      await expect(menu.locator('button')).toHaveText(['이 말로 찾기', '수정', '삭제']);
      // 수정: 그 칩이 입력칸 + × 하나 → Enter = 낱말 바꾸기 PATCH, 다른 칩은 흔들리지 않음.
      await item('수정').click();
      const input = infoPanel(page).locator('[data-strip-word-input]');
      await expect(input).toHaveValue('가짜산책');
      await expect(input).toBeFocused();
      await expect(infoPanel(page).locator('[data-strip-word-x]')).toHaveCount(1);
      await expect(infoPanel(page).locator('dd[data-strip-words]')).toHaveAttribute('data-editing', 'one');
      await input.fill('가짜한강');
      await input.press('Enter');
      await expect.poll(() => state.patches.some(p => p.word === '가짜한강')).toBe(true);
      await expect(infoChips(page).nth(1)).toHaveText('가짜한강');
      await expect(infoPanel(page).locator('[data-strip-word-input]')).toHaveCount(0);
      // 삭제(메뉴): 직접 말은 줄 삭제 + 알림 [되돌리기].
      await infoChips(page).nth(1).click();
      await item('삭제').click();
      await expect.poll(() => state.deletes.length).toBe(1);
      await expect(infoChips(page)).toHaveCount(1);
      await page.locator('.kptu-notice:not([hidden])').getByRole('button', { name: '되돌리기' }).click();
      await expect(infoChips(page)).toHaveCount(2);
      // 꾹 누르기(0.5초) = 흔들리는 고치는 상태: 칩마다 ×, 누른 칩은 바로 입력칸.
      const auto = infoChips(page).nth(0);
      const at = await auto.boundingBox();
      await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(700);
      await page.mouse.up();
      await expect(infoPanel(page).locator('dd[data-strip-words]')).toHaveAttribute('data-editing', 'all');
      await expect(infoPanel(page).locator('[data-strip-word-input]')).toHaveValue('가짜개');
      await expect(infoPanel(page).locator('[data-strip-word-x]')).toHaveCount(2);
      await expect(menu).toBeHidden(); // 꾹 누른 뒤 따라온 클릭이 메뉴를 열지 않는다
      const anim = await infoPanel(page).locator('.pi-chip:not([data-strip-editing])').first().evaluate(n => getComputedStyle(n).animationName);
      expect(anim).toBe('pi-wiggle');
      // 자동 말 고치기 = 그 줄 숨김 + 직접 말 새 줄('고치면 직접 말로'), 아무 곳 누르면 확정.
      await infoPanel(page).locator('[data-strip-word-input]').fill('가짜고양이');
      await infoPanel(page).locator('dt', { hasText: '파일' }).click();
      await expect.poll(() => state.patches.some(p => typeof p.hidden_at === 'string')).toBe(true);
      await expect.poll(() => state.posts.some(p => p.word === '가짜고양이' && p.origin === 'me')).toBe(true);
      await expect(infoPanel(page).locator('dd[data-strip-words]')).not.toHaveAttribute('data-editing', /./);
      await expect(infoChips(page)).toHaveCount(2);
      await expect(infoChips(page).filter({ hasText: '가짜고양이' })).toHaveClass(/\bme\b/);
      expect(state.words.rows.find(r => r.word === '가짜개').hidden_at).toBeTruthy(); // 줄은 남아 다시 안 붙음
      // PHO3 ②: 자동 말을 고치면 (자동 말 → 고친 말) 짝을 내 작업공간에 기록(다음 자동 달기에서 서버가 바꿔 단다).
      await expect.poll(() => state.learns).toEqual([{ p_workspace: 'w', p_from: '가짜개', p_to: '가짜고양이' }]);
      // 줄 끝 [+] = 입력 → Enter 저장.
      await infoPanel(page).locator('[data-strip-word-add]').click();
      const add = infoPanel(page).locator('[data-strip-word-input="new"]');
      await expect(add).toBeFocused();
      await add.fill('가짜바다');
      await add.press('Enter');
      await expect.poll(() => state.posts.some(p => p.word === '가짜바다')).toBe(true);
      await expect(infoChips(page)).toHaveCount(3);
      // 흔들리는 상태에서 칩마다 × = 삭제, 다른 칩 누르기 = 그 칩이 입력칸.
      const box = infoChips(page).nth(2);
      const bb = await box.boundingBox();
      await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
      await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
      await infoPanel(page).locator('[data-strip-word-open]').first().click({ force: true });
      await expect(infoPanel(page).locator('[data-strip-word-input]')).toHaveCount(1);
      await infoPanel(page).locator('[data-strip-word-x]').last().click({ force: true });
      await expect.poll(() => state.deletes.length).toBeGreaterThan(1);
      await expect(infoChips(page)).toHaveCount(2);
      await expect(infoPanel(page).locator('dd[data-strip-words]')).toHaveAttribute('data-editing', 'all'); // × 뒤에도 흔들리는 상태는 그대로
      await page.keyboard.press('Escape'); // Esc = 고치는 상태 끝
      await expect(infoPanel(page).locator('dd[data-strip-words]')).not.toHaveAttribute('data-editing', /./);
      await expect(viewer(page)).toBeVisible(); // Esc는 고치는 상태만 끝낸다(크게 보기는 그대로)
      expect(state.errors).toEqual([]);
    });

    test('PHO3 ② 정보 수정에서 자동 말 고치기 = 짝 기록 · 짝 기록이 실패해도(적용 전) 고친 말은 저장되고 실패 알림 없음', async ({ page }) => {
      const state = await fixture(page);
      state.failLearn = true;
      await openPhotos(page);
      await expect(cells(page).first()).toBeVisible();
      const dlg = await openInfo(page, 'O1');
      await expect.poll(() => chipTexts(dlg)).toEqual(['자동가짜개×', '가짜산책×']);
      await dlg.locator('[data-pi-words]').getByRole('button', { name: '자동 찾는 말 가짜개, 수정' }).click();
      const edit = dlg.locator('[data-pi-word-input]');
      await edit.fill('가짜고양이');
      await edit.press('Enter');
      await expect.poll(() => state.learns).toEqual([{ p_workspace: 'w', p_from: '가짜개', p_to: '가짜고양이' }]);
      await expect.poll(() => chipTexts(dlg)).toEqual(['가짜산책×', '가짜고양이×']);
      expect(state.posts.some(p => p.word === '가짜고양이' && p.origin === 'me')).toBe(true);
      await expect(page.locator('.kptu-notice:not([hidden])', { hasText: '찾는 말을 저장하지 못했어요' })).toHaveCount(0);
      expect(state.errors).toEqual([]);
    });

    test('PHO3 ③ 같은 날 30분 안 사진의 내 말 = 추천(점선·추천) · 누르면 내 말로 저장 · ×는 서버에 거절 기록, 다시 열어도 안 보임 · 먼 사진엔 추천 없음', async ({ page }) => {
      const state = await fixture(page, { many: true });
      // M01 01:00, M02 01:05, M03 01:10 … 5분 간격. M02·M03에 내 말, M03에는 자동 말(추천 안 됨).
      state.words.add({ workspace_id: 'w', source: 'onedrive', item_key: 'M02', word: '가짜소풍', origin: 'me' });
      state.words.add({ workspace_id: 'w', source: 'onedrive', item_key: 'M03', word: '가짜소풍', origin: 'me' });
      state.words.add({ workspace_id: 'w', source: 'onedrive', item_key: 'M03', word: '가짜공원', origin: 'me' });
      state.words.add({ workspace_id: 'w', source: 'onedrive', item_key: 'M03', word: '가짜나무', origin: 'auto', label: 'clip:1:food-0001' });
      await openPhotos(page);
      await expect(cells(page).first()).toBeVisible();
      await openViewerInfo(page, 'M01');
      const sug = infoPanel(page).locator('dd[data-strip-words] .pi-chip.sug');
      await expect(sug).toHaveText(['추천가짜소풍×', '추천가짜공원×']); // 많이 붙은 순, 자동 말은 추천 안 함
      // 모양 구분: 추천 = 짧은 점선(dotted), 자동 = 긴 점선(dashed).
      // 정보 칸은 앞뒤 사진 찾는 말이 오면 다시 그려(칩 요소가 바뀜) 한 번 읽은 요소가 떨어져 나갈 수 있다 — 다시 찾아 재는 단언으로.
      await expect(sug.first()).toHaveCSS('border-top-style', 'dotted');
      // 누르면 그 사진의 내 말로 저장(POST origin me) → 추천에서 빠지고 내 말 칩.
      await sug.first().locator('[data-strip-sug-add]').click();
      await expect.poll(() => state.posts.some(p => p.item_key === 'M01' && p.word === '가짜소풍' && p.origin === 'me' && p.workspace_id === 'w')).toBe(true);
      await expect(infoPanel(page).locator('.pi-chip.me')).toHaveText(['가짜소풍']);
      await expect(sug).toHaveText(['추천가짜공원×']);
      // × = 이 사진에 다시 추천 안 함(서버 기록 한 줄, 작은 글자).
      await sug.first().locator('[data-strip-sug-x]').click();
      await expect(sug).toHaveCount(0);
      await expect.poll(() => state.skipPosts).toEqual([{ workspace_id: 'w', source: 'onedrive', item_key: 'M01', word: '가짜공원' }]);
      await viewer(page).locator('[data-diary-viewer-close]').click();
      await expect(viewer(page)).toBeHidden();
      await openViewerInfo(page, 'M01');
      await expect(infoPanel(page).locator('.pi-chip.me')).toHaveText(['가짜소풍']);
      await expect(sug).toHaveCount(0);
      await viewer(page).locator('[data-diary-viewer-close]').click();
      await expect(viewer(page)).toBeHidden();
      // 먼 사진(M27, 2시간 넘게 뒤)에는 추천이 없다.
      await openViewerInfo(page, 'M27');
      await expect(infoPanel(page).locator('dd[data-strip-words] [data-strip-word-add]')).toHaveCount(1);
      await expect(sug).toHaveCount(0);
      expect(state.errors).toEqual([]);
    });

    test('PHO5 ⑤ 생김새가 닮은 사진(폰 앱이 적은 줄, 어느 쪽에 적혀도)의 내 말도 추천 · 누르면 저장 · 닮은 표가 없으면(적용 전) 가까운 사진 추천만', async ({ page }) => {
      const state = await fixture(page, { many: true });
      // M27은 다른 사진과 시각이 멀어 가까운 사진 추천이 없다. M02와 생김새가 닮았다는 줄(M02 쪽에 적힘)만 있다.
      state.words.add({ workspace_id: 'w', source: 'onedrive', item_key: 'M02', word: '가짜소풍', origin: 'me' });
      state.words.add({ workspace_id: 'w', source: 'onedrive', item_key: 'M02', word: '가짜나무', origin: 'auto', label: 'clip:1:food-0001' });
      state.alikes.push({ workspace_id: 'w', source: 'onedrive', item_key: 'M02', kind: 'look', other_source: 'onedrive', other_key: 'M27', score: 0.93 });
      state.alikes.push({ workspace_id: 'x', source: 'onedrive', item_key: 'M27', kind: 'look', other_source: 'onedrive', other_key: 'OLD1', score: 0.99 }); // 남의 작업공간 줄은 오지 않음
      await openPhotos(page);
      await expect(cells(page).first()).toBeVisible();
      await openViewerInfo(page, 'M27');
      const sug = infoPanel(page).locator('dd[data-strip-words] .pi-chip.sug');
      await expect(sug).toHaveText(['추천가짜소풍×']); // 자동 말은 추천 안 함(③과 같은 규칙)
      await expect(sug.first()).toHaveCSS('border-top-style', 'dotted');
      expect(state.alikeGets.some(q => q.includes('workspace_id=eq.w') && decodeURIComponent(q).includes('other_key.eq."M27"'))).toBe(true);
      await sug.first().locator('[data-strip-sug-add]').click();
      await expect.poll(() => state.posts.some(p => p.item_key === 'M27' && p.word === '가짜소풍' && p.origin === 'me' && p.workspace_id === 'w')).toBe(true);
      await expect(infoPanel(page).locator('.pi-chip.me')).toHaveText(['가짜소풍']);
      await expect(sug).toHaveCount(0);
      await viewer(page).locator('[data-diary-viewer-close]').click();
      await expect(viewer(page)).toBeHidden();
      // 닮은 사진 표가 아직 없으면(404) 오류 없이 가까운 사진 추천만 그대로(M01 ← 5분 뒤 M02의 내 말).
      state.alikesMissing = true;
      await openViewerInfo(page, 'M01');
      await expect(sug).toHaveText(['추천가짜소풍×']);
      expect(state.errors).toEqual([]);
    });

    test('PHO3-fix 찾는 말 칩 안 누르는 칸: 보이는 칩은 낮게 그대로, 누르는 범위는 기준 높이(--kptu-touch-target) — 추천 칩 [붙이기]·[×], 내 말 칩, [+], 고치는 상태 칩·×, 정보 수정 창 칩', async ({ page }) => {
      const state = await fixture(page, { many: true });
      state.words.add({ workspace_id: 'w', source: 'onedrive', item_key: 'M02', word: '가짜소풍', origin: 'me' });
      state.words.add({ workspace_id: 'w', source: 'onedrive', item_key: 'M01', word: '가짜바다', origin: 'me' });
      await openPhotos(page);
      await expect(cells(page).first()).toBeVisible();
      await openViewerInfo(page, 'M01');
      const sug = infoPanel(page).locator('dd[data-strip-words] .pi-chip.sug');
      await expect(sug).toHaveText(['추천가짜소풍×']);
      const check = async (loc, name) => {
        const s = await tapSpan(loc);
        expect(s.visible, `${name} 보이는 높이는 칩 높이 그대로`).toBeLessThan(s.target);
        expect(s.ok, `${name} 누르는 범위 ≥ ${s.target}px`).toBe(true);
      };
      await check(sug.first().locator('[data-strip-sug-add]'), '추천 [붙이기]');
      await check(sug.first().locator('[data-strip-sug-x]'), '추천 [×]');
      await check(infoPanel(page).locator('dd[data-strip-words] .pi-chip.me'), '내 말 칩');
      await check(infoPanel(page).locator('dd[data-strip-words] [data-strip-word-add]'), '[+]');
      // 꾹 누르기 = 고치는 상태: 칩 안 [수정]·[×]도 같은 기준.
      const at = await infoPanel(page).locator('dd[data-strip-words] .pi-chip.me').boundingBox();
      await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
      await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
      await expect(infoPanel(page).locator('dd[data-strip-words]')).toHaveAttribute('data-editing', 'all');
      await check(infoPanel(page).locator('[data-strip-word-x]').first(), '고치는 상태 [×]');
      await page.keyboard.press('Escape');
      await viewer(page).locator('[data-diary-viewer-close]').click().catch(() => {});
      await expect(viewer(page)).toBeHidden();
      // 정보 수정 창(같은 칩 부품): 칩 [수정]·[×]·[+ 추가].
      const dlg = await openInfo(page, 'M01');
      await expect(dlg.locator('[data-pi-chips] .pi-chip')).toHaveCount(1);
      await check(dlg.locator('[data-pi-word-edit]').first(), '정보 수정 창 칩');
      await check(dlg.locator('[data-pi-word-del]').first(), '정보 수정 창 [×]');
      await check(dlg.locator('[data-pi-word-add]'), '정보 수정 창 [+ 추가]');
      expect(state.errors).toEqual([]);
    });

    test('V3 움직임 줄이기 설정이면 흔들림 없음', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await fixture(page);
      await openPhotos(page);
      await expect(cells(page).first()).toBeVisible();
      await openViewerInfo(page, 'O1');
      const at = await infoChips(page).nth(1).boundingBox();
      await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
      await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
      await expect(infoPanel(page).locator('dd[data-strip-words]')).toHaveAttribute('data-editing', 'all');
      expect(await infoPanel(page).locator('.pi-chip:not([data-strip-editing])').first().evaluate(n => getComputedStyle(n).animationName)).toBe('none');
    });

    test('PHO3 ① 찾는 말 없는 사진: 정보 칸 빈 줄 끝 [+] → 그 자리 입력 → 서버 저장 · 칩 보임 · 다시 열어도 그대로 · 내 작업공간 줄만', async ({ page }) => {
      const state = await fixture(page);
      await openPhotos(page);
      await expect(cells(page).first()).toBeVisible();
      await openViewerInfo(page, 'O2');
      await expect(infoChips(page)).toHaveCount(0);
      await infoPanel(page).locator('[data-strip-words] [data-strip-word-add]').click();
      const add = infoPanel(page).locator('[data-strip-word-input="new"]');
      await expect(add).toBeFocused();
      await add.fill('가짜바다 가짜노을');
      await add.press('Enter');
      await expect.poll(() => state.posts.filter(p => p.item_key === 'O2').length).toBe(2);
      expect(state.posts.filter(p => p.item_key === 'O2').every(p => p.workspace_id === 'w' && p.source === 'onedrive' && p.origin === 'me')).toBe(true);
      await expect(infoChips(page)).toHaveCount(2);
      await expect(infoChips(page).nth(0)).toHaveText('가짜바다');
      await expect(infoChips(page).nth(0)).toHaveClass(/\bme\b/);
      // 다시 열면 서버에서 읽은 그대로.
      await viewer(page).locator('[data-diary-viewer-close]').click();
      await expect(viewer(page)).toBeHidden();
      await openViewerInfo(page, 'O2');
      await expect(infoChips(page)).toHaveText(['가짜바다', '가짜노을']);
      expect(state.errors).toEqual([]);
    });

    test('S73-140 정보 수정에서 찾는 말을 더한 뒤 닫으면 크게 보기 정보 칸에 보임', async ({ page }) => {
      const state = await fixture(page);
      await openPhotos(page);
      await expect(cells(page).first()).toBeVisible();
      await openViewerInfo(page, 'O2');
      await expect(infoPanel(page).locator('dt', { hasText: '파일' })).toBeVisible();
      await expect(infoChips(page)).toHaveCount(0);
      await viewer(page).locator('[data-diary-viewer-close]').click();
      await expect(viewer(page)).toBeHidden();
      const dlg = await openInfo(page, 'O2');
      await dlg.locator('[data-pi-words]').getByRole('button', { name: '+ 추가' }).click();
      await typeKorean(dlg.locator('[data-pi-word-input="new"]'), '가짜바다');
      await expect.poll(() => state.posts.length).toBe(1);
      await dlg.locator('[data-pi-word-input="new"]').press('Escape');
      await dlg.locator('[data-pi-close]').click();
      await expect(dlg).toBeHidden();
      const off = page.locator('#photosRoot [data-photos-sel-off]');
      if (await off.isVisible()) await off.click();
      await openViewerInfo(page, 'O2');
      await expect(infoChips(page)).toHaveCount(1);
      await expect(infoChips(page).first()).toHaveText('가짜바다');
      await expect(infoChips(page).first()).toHaveClass(/\bme\b/);
      expect(state.errors).toEqual([]);
    });
  });
}
