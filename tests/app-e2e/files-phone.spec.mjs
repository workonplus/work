import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { start, openFiles, phoneFolder, enterRow } from './helpers/files-server.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { touchDrag } from './helpers/touch-drag.mjs';
// S49-51 FILES-통합 3단계 '이 폰'(사용자 결정 H-1 모든 파일 접근). S50-33: [최근](H-7 섞기)은 화면에서 뺐다.
// 폰 앱(412, 앱 다리 흉내 + __phone/…/files/ 가로채기 흉내): [이 폰] 아이콘 → 허락 전이면 설정 안내·pfiles:ask → 앱이 '켜짐'을 알리면
// 나무 뿌리 줄에 '이 폰', 폴더 안 목록·미리보기(폰 안에서 읽음),
// 폰 파일 → 원드라이브 [복사]는 올리기 길(upload_open)로. 폰 쪽 쓰기(이름·휴지통)는 이 판에 없다. PC 브라우저에는 '이 폰'이 없다. 파일 이름은 모두 가짜.
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.5.0';
const KEY = 'abcdefghijklmnopqrstuvwxyzABCDEF';
const root = page => page.locator('#filesRoot');
const chip = (page, name) => page.locator(`[data-fx-srcs] [data-fx-src="${name}"]`); // V93-FT1: 폰·폴드는 앱 머리 줄에 있다
const tree = page => root(page).locator('[data-fx-tree]');
const list = page => root(page).locator('[data-fx-list]');
const edgeCalls = (server, action) => server.calls.filter(c => c.what === 'edge' && c.action === action);
const SHOTS = process.env.FILES_PHONE_SHOTS || '';
const shot = async (page, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };

// 폰 저장 공간 흉내(앱이 답하는 모양: p·n·d·s·m·t). 시계는 2026-10-06 10:00 서울.
const ms = iso => Date.parse(iso);
const PHONE = {
  '': [
    { p: 'Download', n: 'Download', d: true, s: 0, m: ms('2026-10-06T00:30:00Z') },
    { p: 'Documents', n: 'Documents', d: true, s: 0, m: ms('2026-10-01T00:00:00Z') },
  ],
  Download: [
    { p: 'Download/가짜 회의자료.hwp', n: '가짜 회의자료.hwp', d: false, s: 20480, m: ms('2026-10-06T00:30:00Z'), t: 'application/x-hwp' },
    { p: 'Download/가짜 메모장.txt', n: '가짜 메모장.txt', d: false, s: 12, m: ms('2026-10-02T00:00:00Z'), t: 'text/plain' },
  ],
  Documents: [],
};
const TEXT = '폰 안 가짜 글';

// write = 앱 3-③ 판 흉내(새 폴더·이름·휴지통·받기). 폰 쪽 상태는 Node(st.fs)에 두고 __phone 읽기와 같은 것을 본다.
// mv·rmdir = 0.5.33+ 앱 흉내(폰 안 옮기기 move 한 번 · 빈 폴더 지우기 rmdir). extra = 더 둘 폴더({경로: [줄…]}), sneak = rmdir 직전에 파일이 새로 생기는 폴더.
// put = 0.5.57+ 앱 흉내(APP-뒤에서올리기 ②: up:hello에 kinds ['put'], up:put 묶음마다 ack — 받은 묶음은 window.__putSent).
async function phoneApp(page, { granted = false, write = false, mv = false, rmdir = false, extra = null, put = false } = {}) {
  const st = { reads: [], granted, ops: [], fs: { ...JSON.parse(JSON.stringify(PHONE)), ...(extra || {}) }, saved: {}, sneak: new Set() };
  const parentOf = p => (p.includes('/') ? p.replace(/\/[^/]*$/, '') : '');
  if (write) {
    let saving = null;
    const numbered = (dir, name) => { const taken = st.fs[dir].map(e => e.n.toLowerCase()); if (!taken.includes(name.toLowerCase())) return name; const m = /^(.*?)(\.[A-Za-z0-9]{1,10})?$/.exec(name); for (let i = 2; ; i++) { const n = `${m[1]} (${i})${m[2] || ''}`; if (!taken.includes(n.toLowerCase())) return n; } };
    await page.exposeFunction('__pfilesWrite', text => {
      st.ops.push(text.length > 300 ? text.slice(0, 40) + '…' : text);
      const done = o => `pfiles:done:${JSON.stringify({ count: 0, ...o })}`, save = o => `pfiles:save:${JSON.stringify({ got: 0, ...o })}`;
      if (text.startsWith('pfiles:op:')) {
        const o = JSON.parse(text.slice(10));
        if (o.confirm !== true) return done({ ok: false, op: o.op, error: 'bad' });
        if (o.op === 'mkdir') { const p = o.dir ? `${o.dir}/${o.name}` : o.name; st.fs[o.dir || ''].push({ p, n: o.name, d: true, s: 0, m: ms('2026-10-06T00:40:00Z') }); st.fs[p] = []; return done({ ok: true, op: 'mkdir', path: p, count: 1 }); }
        if (o.op === 'rename') { const dir = o.path.replace(/\/[^/]*$/, ''); const e = st.fs[dir].find(x => x.p === o.path); e.n = o.name; e.p = `${dir}/${o.name}`; return done({ ok: true, op: 'rename', path: e.p, count: 1 }); }
        if (o.op === 'trash') { for (const p of o.paths) { const dir = p.replace(/\/[^/]*$/, ''); st.fs[dir] = st.fs[dir].filter(x => x.p !== p); } return done({ ok: true, op: 'trash', count: o.paths.length }); }
        if (o.op === 'move' && mv) {
          const from = o.path, dir = o.dir || '', pdir = parentOf(from), e = st.fs[pdir]?.find(x => x.p === from);
          if (!e) return done({ ok: false, op: 'move', error: 'not_found' });
          const clash = st.fs[dir].some(x => x.n.toLowerCase() === e.n.toLowerCase());
          if (clash && !o.numbered) return done({ ok: false, op: 'move', error: 'exists' });
          const name = clash ? numbered(dir, e.n) : e.n, to = dir ? `${dir}/${name}` : name;
          st.fs[pdir] = st.fs[pdir].filter(x => x !== e);
          if (e.d) for (const k of Object.keys(st.fs)) if (k === from || k.startsWith(from + '/')) { st.fs[to + k.slice(from.length)] = st.fs[k].map(x => ({ ...x, p: to + x.p.slice(from.length) })); delete st.fs[k]; }
          st.fs[dir].push({ ...e, p: to, n: name });
          return done({ ok: true, op: 'move', path: to, count: 1 });
        }
        if (o.op === 'rmdir' && rmdir) {
          let gone = 0, why = '';
          for (const p of o.paths) {
            if (st.sneak.has(p)) st.fs[p].push({ p: `${p}/가짜 새로 생긴.jpg`, n: '가짜 새로 생긴.jpg', d: false, s: 3, m: ms('2026-10-06T00:55:00Z'), t: 'image/jpeg' });
            const keys = Object.keys(st.fs).filter(k => k === p || k.startsWith(p + '/'));
            if (keys.some(k => st.fs[k].some(x => !x.d))) { why ||= 'not_empty'; continue; }
            for (const k of keys) delete st.fs[k];
            st.fs[parentOf(p)] = st.fs[parentOf(p)].filter(x => x.p !== p); gone++;
          }
          return done({ ok: gone > 0, op: 'rmdir', count: gone, ...(why ? { error: why } : {}) });
        }
        return done({ ok: false, op: o.op, error: 'bad' });
      }
      if (text.startsWith('pfiles:save:begin:')) { const o = JSON.parse(text.slice(18)); if (o.confirm !== true) return save({ ok: false, step: 'begin', error: 'bad' }); saving = { ...o, parts: [] }; return save({ ok: true, step: 'begin' }); }
      if (text.startsWith('pfiles:save:part:')) { saving.parts.push(Buffer.from(text.slice(17), 'base64')); return save({ ok: true, step: 'part', got: Buffer.concat(saving.parts).length }); }
      if (text === 'pfiles:save:end') {
        const body = Buffer.concat(saving.parts), name = numbered(saving.dir, saving.name), p = saving.dir ? `${saving.dir}/${name}` : name;
        if (body.length !== saving.size) return save({ ok: false, step: 'end', error: 'size' });
        st.fs[saving.dir].push({ p, n: name, d: false, s: body.length, m: ms('2026-10-06T00:50:00Z'), t: 'text/plain' }); st.saved[p] = body.toString('utf8'); saving = null;
        return save({ ok: true, step: 'end', got: body.length, path: p });
      }
      if (text === 'pfiles:save:cancel') { saving = null; return ''; }
      return '';
    });
  }
  await page.addInitScript(({ key, granted, write, mv, rmdir, put }) => {
    const listeners = [];
    window.__pfilesSent = [];
    window.__putSent = [];
    const reply = data => setTimeout(() => listeners.forEach(fn => fn({ data })), 0);
    let all = granted;
    const tell = () => setTimeout(() => listeners.forEach(fn => fn({ data: `pfiles:state:${JSON.stringify(all ? { v: write ? 2 : 1, write, ...(mv ? { mv: true } : {}), ...(rmdir ? { rmdir: true } : {}), can: true, all: true, key } : { v: 1, can: true, all: false })}` })), 0);
    // 설정에서 '모든 파일 접근'을 켜고 돌아온 것처럼(앱 onResume): 시험이 부르면 켜짐을 알린다.
    window.__pfilesGrant = () => { all = true; tell(); };
    const prev = window.KPTUAppShell;
    window.KPTUAppShell = {
      postMessage(m) {
        window.__pfilesSent.push(String(m).slice(0, 200));
        if (m === 'pfiles:hello') tell();
        if (put && m === 'up:hello') reply(`up:state:${JSON.stringify({ v: 2, on: true, login: true, kinds: ['put'], jobs: [], downs: [], puts: [] })}`);
        if (put && String(m).startsWith('up:put:')) {
          const o = JSON.parse(String(m).slice(7));
          window.__putSent.push({ mode: o.mode, whole: o.whole, confirm: o.confirm, n: o.items.length, first: o.items[0]?.path, last: o.items.at(-1)?.path });
          reply(`up:ack:${JSON.stringify({ ok: true, step: 'put', id: `gajja-put-batch-${String(window.__putSent.length).padStart(4, '0')}` })}`);
        }
        if (write && /^pfiles:(op|save):/.test(m)) window.__pfilesWrite(String(m)).then(reply => { if (reply) listeners.forEach(fn => fn({ data: reply })); });
        prev?.postMessage?.(m);
      },
      addEventListener(type, fn) { if (type === 'message') listeners.push(fn); prev?.addEventListener?.(type, fn); },
    };
  }, { key: KEY, granted, write, mv, rmdir, put });
  await page.route('**/__phone/**', r => {
    const u = new URL(r.request().url());
    st.reads.push(u.pathname.replace(/^.*__phone\/[^/]+\//, '') + u.search);
    if (!u.pathname.includes(`/__phone/${KEY}/files/`)) return r.fulfill({ status: 403, json: { error: 'key' } });
    if (u.pathname.endsWith('/files/list')) {
      const dir = u.searchParams.get('dir') || '';
      if (!(dir in st.fs)) return r.fulfill({ status: 404, json: { error: 'not_found' } });
      return r.fulfill({ json: { dir, items: st.fs[dir], more: false } });
    }
    if (u.pathname.endsWith('/files/raw')) {
      const p = u.searchParams.get('path');
      return r.fulfill({ status: 200, contentType: p.endsWith('.txt') ? 'text/plain' : 'application/octet-stream', body: p.endsWith('.txt') ? TEXT : Buffer.alloc(20480, 1) });
    }
    return r.fulfill({ status: 404, json: { error: 'not_found' } });
  });
  return st;
}

test.describe('폰 앱 412', () => {
  test.use({ viewport: { width: 412, height: 915 }, userAgent: ANDROID, hasTouch: true, isMobile: true });

  test('[이 폰] 허락 → 나무 뿌리 줄 · 폴더 목록 · 미리보기 → 원드라이브에 복사(올리기 길) · 끄기', async ({ page }) => {
    test.setTimeout(120000);
    const { errors, server } = await start(page, 412);
    const st = await phoneApp(page);
    await installViewPrefsServer(page);
    await page.reload();
    await openFiles(page, 412);
    // 허락 전: 아이콘은 보이지만 꺼짐, 나무에는 클라우드 뿌리 둘만(S50-33: 첫 화면은 나무).
    const roots = tree(page).locator('.fx-root, [data-fx-box-tog]');
    await expect(chip(page, 'ph')).toBeVisible();
    await expect(chip(page, 'ph')).toHaveAttribute('aria-pressed', 'false');
    await expect(roots).toHaveCount(2);
    expect(st.reads).toEqual([]);
    // 누르면 설정 안내 한 줄 + 앱에 pfiles:ask → 앱이 켜짐을 알리면 아이콘 켜짐, 나무 뿌리 줄에 '이 폰'.
    await chip(page, 'ph').click();
    await expect(root(page).locator('[data-fx-note]')).toHaveText("설정에서 '모든 파일 접근 허용'을 켜고 돌아오세요");
    await expect.poll(() => page.evaluate(() => window.__pfilesSent)).toContain('pfiles:ask');
    await expect(chip(page, 'ph')).toHaveAttribute('aria-pressed', 'false');
    await page.evaluate(() => window.__pfilesGrant());
    await expect(chip(page, 'ph')).toHaveAttribute('aria-pressed', 'true');
    await expect(root(page).locator('[data-fx-note]')).toBeHidden();

    // 나무 뿌리 줄 셋(원드라이브·구글 드라이브·이 폰), '이 폰'을 펼치면 폰 폴더.
    await expect(roots).toHaveCount(3);
    await expect(roots.nth(2)).toContainText('이 폰');
    // FOLDER-나무새기준 ②: 폰 나무는 저장소마다 상자, 폴더 목록(그 폴더만)은 두 손가락 벌리기.
    await expect(tree(page).locator('[data-fx-fold="ph:Download"]')).toBeVisible();
    await phoneFolder(page, 'ph', 'Download');
    await expect(list(page).locator('[data-fx-row="ph:Download/가짜 메모장.txt"]')).toBeVisible();
    await expect(root(page).locator(':is(.fx-crumb-now, .ft-focus-name)')).toHaveText('Download');
    // S51-24: 폰 '그 폴더만'의 위치 줄은 상자 맨 위.
    await expect(root(page).locator('[data-fx-list] .ft-focus-anc')).toContainText('이 폰');
    // 폰 목록은 서버로 보내지 않는다: Edge·RPC 몸통 어디에도 폰 경로가 없다.
    expect(JSON.stringify(server.calls)).not.toContain('가짜 메모장');
    // 폰 폴더에서는 [새 폴더]·[올리기]가 없다(이 판은 폰 쪽 쓰기 없음).
    await expect(root(page).locator('[data-fx-mkdir]')).toBeHidden();
    await expect(root(page).locator('[data-fx-upload]')).toBeHidden();
    await shot(page, 'files-phone-folder-412');

    // 누르기 = 열기(S73-121 FILES-누르면열기): 이 폰 파일은 밖에서 여는 길이 없어 보기 칸 — 이름·보기만(정보·동작 줄 없음, 동작은 고르기 막대·⋯).
    // 글은 폰 안에서 읽는다(Edge media를 부르지 않음).
    await list(page).locator('[data-fx-row="ph:Download/가짜 메모장.txt"]').click();
    const prev = root(page).locator('[data-fx-prev]');
    await expect(prev.locator('.fx-pv-text')).toHaveText(TEXT);
    expect(edgeCalls(server, 'media')).toEqual([]);
    expect(edgeCalls(server, 'media-url')).toEqual([]);
    expect(st.reads).toContain('files/raw?path=Download%2F%EA%B0%80%EC%A7%9C+%EB%A9%94%EB%AA%A8%EC%9E%A5.txt');
    await expect(prev.locator('.fx-pv-meta, .fx-pv-acts, [data-fx-twins], [data-fx-star-one]')).toHaveCount(0);
    await expect(prev.locator('.fx-pv-head button')).toHaveCount(1); // [‹] 닫기만
    await shot(page, 'files-phone-preview-412');
    await prev.locator('[data-fx-close]').click();
    await expect(prev).toBeHidden();

    // 폰 → 원드라이브 복사: 고르기 막대 [클라우드에 복사](폰에 쓸 수 없는 판이라 [휴지통]은 흐리게 — 누르면 이유 한 줄만).
    await list(page).locator('[data-fx-row="ph:Download/가짜 메모장.txt"]').click({ modifiers: ['Control'] });
    const pbar = root(page).locator('[data-fx-bar]');
    await expect(pbar.locator('[data-fx-trash]')).toHaveAttribute('data-fx-off', 'ph');
    await expect(pbar.locator('[data-fx-rename]')).toHaveCount(0);
    await pbar.locator('[data-fx-copy]').click();
    const sheet = root(page).locator('[data-fx-dest]');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('[data-fx-dest-pick^="ph:"]')).toHaveCount(0);
    await sheet.locator('[data-fx-dest-pick="od:"]').first().click();
    await sheet.locator('[data-fx-dest-go]').click();
    await expect.poll(() => edgeCalls(server, 'upload_open').length).toBe(1);
    expect(edgeCalls(server, 'upload_open')[0].body).toEqual({ action: 'upload_open', confirm: true, to_source: 'od', to: null, name: '가짜 메모장.txt', size: Buffer.byteLength(TEXT), mime: 'text/plain' });
    await expect.poll(() => server.jobs.filter(j => j.status === 'done').length, { timeout: 15000 }).toBe(1);
    // 조각은 클라우드 자리로 바로(토큰 없음).
    expect(server.puts.length).toBeGreaterThan(0);
    expect(server.puts.every(p => !p.auth)).toBe(true);

    // [이 폰] 끄기(이번 접속): 보던 폰 폴더는 닫히고 나무로, 나무에서 빠진다.
    if (await pbar.isVisible()) await pbar.locator('[data-fx-unpick]').click();
    await chip(page, 'ph').click();
    await expect(chip(page, 'ph')).toHaveAttribute('aria-pressed', 'false');
    await expect(tree(page)).toBeVisible();
    await expect(tree(page).locator('.fx-root, [data-fx-box-tog]')).toHaveCount(2);
    expect(errors).toEqual([]);
  });

  test('앱 3-③ 판: 폰 새 폴더 · 이름 바꾸기 · 휴지통(확인 한 번) · 원드라이브 → 폰 받기(같은 이름 번호)', async ({ page }) => {
    test.setTimeout(120000);
    const { errors, server } = await start(page, 412);
    const st = await phoneApp(page, { granted: true, write: true });
    await installViewPrefsServer(page);
    await page.reload();
    await openFiles(page, 412);
    await expect(chip(page, 'ph')).toHaveAttribute('aria-pressed', 'true');
    await phoneFolder(page, 'ph', 'Download');
    await expect(list(page).locator('[data-fx-row="ph:Download/가짜 메모장.txt"]')).toBeVisible();
    const ask = page.locator('.kptu-ask');
    // 새 폴더: 폰 폴더에서도 [새 폴더] → 이름 → 앱에 confirm:true로.
    await root(page).locator('[data-fx-mkdir]').click();
    await ask.locator('.kptu-ask-field').fill('가짜 새 폴더');
    await ask.getByRole('button', { name: '만들기' }).click();
    await expect(list(page).locator('[data-fx-row="ph:Download/가짜 새 폴더"]')).toBeVisible();
    expect(st.ops[0]).toBe('pfiles:op:{"op":"mkdir","dir":"Download","name":"가짜 새 폴더","confirm":true}');
    // 이름 바꾸기(고르기 막대 [이름] — S73-121부터 상세 창 없음).
    const pbar = root(page).locator('[data-fx-bar]');
    const unpick = async () => { if (await pbar.isVisible()) await pbar.locator('[data-fx-unpick]').click(); };
    await list(page).locator('[data-fx-row="ph:Download/가짜 메모장.txt"]').click({ modifiers: ['Control'] });
    await pbar.locator('[data-fx-rename]').click();
    await ask.locator('.kptu-ask-field').fill('가짜 새 메모');
    await ask.getByRole('button', { name: '바꾸기' }).click();
    await expect(list(page).locator('[data-fx-row="ph:Download/가짜 새 메모.txt"]')).toBeVisible();
    await unpick();
    expect(st.ops[1]).toBe('pfiles:op:{"op":"rename","path":"Download/가짜 메모장.txt","name":"가짜 새 메모.txt","confirm":true}');
    // 휴지통: 확인 한 번(폰 휴지통 안내) → 앱 휴지통 요청.
    await list(page).locator('[data-fx-row="ph:Download/가짜 회의자료.hwp"]').click({ modifiers: ['Control'] });
    await pbar.locator('[data-fx-trash]').click();
    await expect(ask).toContainText("'가짜 회의자료.hwp'을(를) 휴지통으로 보낼까요?");
    await expect(ask).toContainText('폰 휴지통');
    await ask.getByRole('button', { name: '휴지통으로' }).click();
    await expect(list(page).locator('[data-fx-row="ph:Download/가짜 회의자료.hwp"]')).toHaveCount(0);
    expect(st.ops[2]).toBe('pfiles:op:{"op":"trash","paths":["Download/가짜 회의자료.hwp"],"confirm":true}');
    await shot(page, 'files-phone-write-412');

    // 원드라이브 → 폰 받기: 원드라이브 '가짜 메모.txt'를 폰 Download로 두 번(두 번째는 같은 이름 → [그래도 하기] → 번호).
    for (const round of [1, 2]) {
      // 목록에서 ‹ 를 눌러 나무까지(한 단계씩).
      for (let i = 0; i < 4 && !(await tree(page).isVisible()); i++) await root(page).locator('[data-fx-up]').click();
      await expect(tree(page)).toBeVisible();
      await phoneFolder(page, 'od');
      await enterRow(page, list(page).locator('[data-fx-row="od:OD!1"]'));
      await unpick();
      await list(page).locator('[data-fx-row="od:OD!13"]').click({ modifiers: ['Control'] });
      await pbar.locator('[data-fx-copy]').click();
      const sheet = root(page).locator('[data-fx-dest]');
      await expect(sheet.locator('[data-fx-dest-pick="ph:"]')).toBeVisible();
      // S54-07: 받을 곳 창은 접힌 채 열린다 — 이 폰 로고(펼치기 단추)를 눌러 펼친 뒤 폴더를 고른다.
      const twist = sheet.locator('[data-fx-dest-twist="ph:"]');
      await twist.click();
      await expect(twist).toHaveAttribute('aria-expanded', 'true');
      await sheet.locator('[data-fx-dest-pick="ph:Download"]').click();
      await sheet.locator('[data-fx-dest-go]').click();
      if (round === 2) {
        const box = root(page).locator('[data-fx-askbox] .fx-ask');
        await expect(box).toContainText('가짜 메모.txt — 같은 이름이 있어요. 그래도 받을까요?');
        await box.getByRole('button', { name: '그래도 하기' }).click();
      }
      await expect.poll(() => Object.keys(st.saved).length).toBe(round);
      await unpick();
    }
    expect(st.saved).toEqual({ 'Download/가짜 메모.txt': '가짜 메모 첫 줄\n둘째 줄', 'Download/가짜 메모 (2).txt': '가짜 메모 첫 줄\n둘째 줄' });
    expect(edgeCalls(server, 'media-url').length).toBe(2); // 받기 2번(S73-121부터 고르기만 하면 미리보기를 받지 않음)
    // 폰 폴더 경로는 서버에 기억하지 않는다('최근 보낸 곳'은 클라우드만), 클라우드 쓰기도 없음.
    expect(JSON.stringify(server.calls)).not.toContain('Download');
    expect(edgeCalls(server, 'job_add')).toEqual([]);
    expect(st.ops.filter(o => o.startsWith('pfiles:save:begin:'))).toEqual([
      'pfiles:save:begin:{"dir":"Download","name":"가짜 메모.txt","size":' + Buffer.byteLength('가짜 메모 첫 줄\n둘째 줄') + ',"confirm":true}',
      'pfiles:save:begin:{"dir":"Download","name":"가짜 메모.txt","size":' + Buffer.byteLength('가짜 메모 첫 줄\n둘째 줄') + ',"confirm":true}']);
    expect(errors).toEqual([]);
  });

  // FIX4561b(요청 #4226 ②): 이 폰 파일을 200개 넘게 골라 [클라우드에 복사]해도 실제 화면 흐름(고르기 → 묻기 upChoose → 맡기기)으로
  //   고른 것 전부가 200개씩 나뉘어 폰 앱에 맡겨진다(전에는 묻기 단계가 200개에서 잘라 나머지가 조용히 빠졌다). 시작 알림은 전체 수.
  for (const [n, want] of [[200, [200]], [201, [200, 1]], [450, [200, 200, 50]]]) {
    test(`앱 뒤에서 올리기 판: 이 폰 ${n}개 고르기 → 원드라이브 복사 = 폰 앱에 ${want.join('+')}개 묶음으로 모두 맡김`, async ({ page }) => {
      test.setTimeout(180000);
      const { errors, server } = await start(page, 412);
      const many = Array.from({ length: n }, (_, i) => {
        const name = `가짜 자료 ${String(i + 1).padStart(3, '0')}.pdf`;
        return { p: `Many/${name}`, n: name, d: false, s: 1000 + i, m: ms('2026-10-05T00:00:00Z') - i * 60000, t: 'application/pdf' };
      });
      const st = await phoneApp(page, { granted: true, write: true, put: true, extra: { Many: many } });
      st.fs[''].push({ p: 'Many', n: 'Many', d: true, s: 0, m: ms('2026-10-05T00:00:00Z') });
      await installViewPrefsServer(page);
      await page.reload();
      await openFiles(page, 412);
      await phoneFolder(page, 'ph', 'Many');
      const rows = list(page).locator('[data-fx-row^="ph:Many/"]');
      await expect(rows).toHaveCount(n);
      await rows.first().click({ modifiers: ['Control'] });
      await rows.last().click({ modifiers: ['Shift'] });
      const pbar = root(page).locator('[data-fx-bar]');
      await expect(pbar).toContainText(`${n}`);
      await pbar.locator('[data-fx-copy]').click();
      const sheet = root(page).locator('[data-fx-dest]');
      await sheet.locator('[data-fx-dest-pick="od:"]').first().click();
      await sheet.locator('[data-fx-dest-go]').click();
      await expect.poll(() => page.evaluate(() => window.__putSent.map(b => b.n)), { timeout: 20000 }).toEqual(want);
      const sent = await page.evaluate(() => window.__putSent);
      expect(sent.every(b => b.mode === 'copy' && b.whole === false && b.confirm === true)).toBe(true);
      // 빠지거나 겹친 것 없이 고른 순서대로 이어진다.
      expect(sent[0].first).toBe(many[0].p);
      expect(sent.at(-1).last).toBe(many.at(-1).p);
      await expect(page.locator('body')).toContainText(`클라우드로 ${n}개 업로드 시작`);
      await expect(page.locator('body')).not.toContainText('200개까지');
      // 앱에 맡기므로 화면 안 올리기 길(서버 upload_open·폰 파일 읽기)은 쓰지 않는다.
      expect(edgeCalls(server, 'upload_open')).toEqual([]);
      expect(st.reads.filter(r => r.startsWith('files/raw'))).toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  // S52-43 ② FILES-저장소사이: 폰 ↔ 클라우드 옮기기 = 복사한 뒤 원본을 휴지통으로(폰 → 클라우드는 서버가 올린 파일을 맞춘 뒤에만 폰 휴지통).
  test('앱 3-③ 판: 폰 파일 [옮기기] → 원드라이브(올린 뒤 폰 휴지통), 원드라이브 파일 [옮기기] → 이 폰(받은 뒤 원드라이브 휴지통)', async ({ page }) => {
    test.setTimeout(120000);
    const { errors, server } = await start(page, 412);
    const st = await phoneApp(page, { granted: true, write: true });
    await installViewPrefsServer(page);
    await page.reload();
    await openFiles(page, 412);
    await phoneFolder(page, 'ph', 'Download');
    // S73-121: 상세 창이 없어 고르기 막대 [옮기기]로.
    const pbar = root(page).locator('[data-fx-bar]');
    await list(page).locator('[data-fx-row="ph:Download/가짜 메모장.txt"]').click({ modifiers: ['Control'] });
    await expect(pbar.locator('[data-fx-cut]')).toHaveText(/옮기기/);
    await pbar.locator('[data-fx-cut]').click();
    const sheet = root(page).locator('[data-fx-dest]');
    // S53-8: 폰에 쓸 수 있으면 받을 곳에 이 폰도(폰 안끼리 옮기기). 여기서는 원드라이브로.
    await expect(sheet.locator('[data-fx-dest-pick="ph:"]')).toBeVisible();
    await sheet.locator('[data-fx-dest-pick="od:"]').first().click();
    await sheet.locator('[data-fx-dest-go]').click();
    await expect.poll(() => server.jobs.filter(j => j.status === 'done').length, { timeout: 15000 }).toBe(1);
    await expect.poll(() => st.ops.filter(o => o.startsWith('pfiles:op:'))).toEqual(['pfiles:op:{"op":"trash","paths":["Download/가짜 메모장.txt"],"confirm":true}']);
    await expect(list(page).locator('[data-fx-row="ph:Download/가짜 메모장.txt"]')).toHaveCount(0);
    // 원드라이브 → 이 폰 옮기기: 폰에 다 쓴 것만 원드라이브 휴지통으로.
    for (let i = 0; i < 4 && !(await tree(page).isVisible()); i++) await root(page).locator('[data-fx-up]').click();
    await phoneFolder(page, 'od');
    await enterRow(page, list(page).locator('[data-fx-row="od:OD!1"]'));
    if (await pbar.isVisible()) await pbar.locator('[data-fx-unpick]').click();
    await list(page).locator('[data-fx-row="od:OD!13"]').click({ modifiers: ['Control'] });
    await pbar.locator('[data-fx-cut]').click();
    await sheet.locator('[data-fx-dest-twist="ph:"]').click();
    await expect(sheet.locator('[data-fx-dest-twist="ph:"]')).toHaveAttribute('aria-expanded', 'true');
    await sheet.locator('[data-fx-dest-pick="ph:Download"]').click();
    await sheet.locator('[data-fx-dest-go]').click();
    await expect.poll(() => Object.keys(st.saved)).toEqual(['Download/가짜 메모.txt']);
    await expect.poll(() => edgeCalls(server, 'trash').map(c => c.body)).toEqual([{ action: 'trash', source: 'od', ids: ['OD!13'], confirm: true }]);
    expect(JSON.stringify(server.calls)).not.toContain('Download');
    expect(errors).toEqual([]);
  });

  // S53-8 FILES-폴더째PC폰: 원드라이브 폴더 → 이 폰 폴더째 복사(폰에 같은 폴더 모양을 만들고 안의 파일을 차례로),
  //   이 폰 폴더 → 원드라이브 폴더째 옮기기(받는 쪽 mkdir + 안의 파일을 올리기 길로, 다 맞춰진 뒤에만 폰 원본 휴지통). 폰 경로는 서버로 가지 않는다.
  test('앱 3-③ 판: 원드라이브 폴더 → 이 폰 폴더째 복사, 이 폰 폴더 → 원드라이브 폴더째 옮기기', async ({ page }) => {
    test.setTimeout(120000);
    const { errors, server } = await start(page, 412);
    const st = await phoneApp(page, { granted: true, write: true });
    await installViewPrefsServer(page);
    await page.reload();
    await openFiles(page, 412);
    await expect(chip(page, 'ph')).toHaveAttribute('aria-pressed', 'true');
    const menu = page.locator('#rowMenu'), sheet = root(page).locator('[data-fx-dest]');
    // ① 원드라이브 '가짜 문서함'(안에 파일 3개 + 하위 폴더 '가짜 2026'에 1개) ⋯ [복사] → 이 폰 Download.
    await tree(page).locator('[data-fx-fold="od:OD!1"] [data-fx-tmenu]').click();
    await expect(menu.getByRole('button', { name: '업무 자료로 보내기' })).toBeVisible();
    await menu.getByRole('button', { name: '복사', exact: true }).click();
    await sheet.locator('[data-fx-dest-twist="ph:"]').click();
    await expect(sheet.locator('[data-fx-dest-twist="ph:"]')).toHaveAttribute('aria-expanded', 'true');
    await sheet.locator('[data-fx-dest-pick="ph:Download"]').click();
    await sheet.locator('[data-fx-dest-go]').click();
    await expect.poll(() => Object.keys(st.saved).sort(), { timeout: 30000 }).toEqual([
      'Download/가짜 문서함/가짜 2026/가짜 계획안.hwpx', 'Download/가짜 문서함/가짜 메모.txt', 'Download/가짜 문서함/가짜 안내문.pdf', 'Download/가짜 문서함/가짜 예산표.xlsx']);
    expect(st.ops.filter(o => o.includes('"op":"mkdir"'))).toEqual([
      'pfiles:op:{"op":"mkdir","dir":"Download","name":"가짜 문서함","confirm":true}',
      'pfiles:op:{"op":"mkdir","dir":"Download/가짜 문서함","name":"가짜 2026","confirm":true}']);
    await expect(page.locator('#kptuNotice')).toContainText('폴더 2개 · 파일 4개 복사함');
    // 복사라 원드라이브 원본은 그대로(휴지통 요청 없음).
    expect(edgeCalls(server, 'trash')).toEqual([]);
    // ② 이 폰 'Documents'에 파일 두 개를 두고 ⋯ [옮기기] → 원드라이브 맨 위.
    st.fs.Documents.push({ p: 'Documents/가짜 하나.txt', n: '가짜 하나.txt', d: false, s: Buffer.byteLength(TEXT), m: ms('2026-10-02T00:00:00Z'), t: 'text/plain' },
      { p: 'Documents/가짜 둘.txt', n: '가짜 둘.txt', d: false, s: Buffer.byteLength(TEXT), m: ms('2026-10-02T00:00:00Z'), t: 'text/plain' });
    await tree(page).locator('[data-fx-fold="ph:Documents"] [data-fx-tmenu]').click();
    await menu.getByRole('button', { name: '폴더로 옮기기…', exact: true }).click();
    await sheet.locator('[data-fx-dest-pick="od:"]').first().click();
    await sheet.locator('[data-fx-dest-go]').click();
    await expect.poll(() => edgeCalls(server, 'mkdir').map(c => c.body), { timeout: 30000 }).toEqual([{ action: 'mkdir', source: 'od', parent: null, name: 'Documents', confirm: true }]);
    await expect.poll(() => edgeCalls(server, 'upload_open').map(c => [c.body.to, c.body.name]).sort(), { timeout: 30000 }).toEqual([['OD!90', '가짜 둘.txt'], ['OD!90', '가짜 하나.txt']]);
    await expect.poll(() => server.jobs.filter(j => j.origin === 'device' && j.status === 'done').length, { timeout: 30000 }).toBe(2);
    // 둘 다 맞춰진 뒤에만 폰 원본을 휴지통으로(한 번에).
    await expect.poll(() => st.ops.filter(o => o.includes('"op":"trash"')).map(o => JSON.parse(o.slice(10)).paths.sort())).toEqual([['Documents/가짜 둘.txt', 'Documents/가짜 하나.txt']]);
    expect(st.fs.Documents).toEqual([]);
    expect(JSON.stringify(server.calls)).not.toContain('Documents/');
    expect(errors).toEqual([]);
  });

  // FILES-옮기기한도없앰 ②(2026-11-29 사용자 "파일 500개 누구 맘대로 설정"): 이 폰 폴더(파일 600개·폴더 120개) → 원드라이브 폴더째 복사도 거절 없이,
  //   받을 곳에 폴더 121개를 만들고 안의 파일 600개를 올리기 길에 넣는다. 한 파일 1GB 넘는 것만 그 이름으로 한 줄(나머지는 보냄).
  test('앱 3-③ 판: 이 폰 폴더(파일 600개·폴더 120개) → 원드라이브 폴더째 복사 — 한도 안내 없음, 1GB 넘는 파일 하나만 안내', async ({ page }) => {
    test.setTimeout(180000);
    const { errors, server } = await start(page, 412);
    const st = await phoneApp(page, { granted: true, write: true });
    const at = ms('2026-10-02T00:00:00Z');
    st.fs.Documents.push({ p: 'Documents/가짜 아주 큰.mp4', n: '가짜 아주 큰.mp4', d: false, s: 1.5 * 1024 ** 3, m: at, t: 'video/mp4' });
    for (let i = 0; i < 120; i++) {
      const p = `Documents/가짜 안 ${i}`;
      st.fs.Documents.push({ p, n: `가짜 안 ${i}`, d: true, s: 0, m: at });
      st.fs[p] = Array.from({ length: 5 }, (_, k) => ({ p: `${p}/가짜 ${i}-${k}.txt`, n: `가짜 ${i}-${k}.txt`, d: false, s: 10, m: at, t: 'text/plain' }));
    }
    server.jobsHold = true;
    await installViewPrefsServer(page);
    await page.reload();
    await openFiles(page, 412);
    await expect(chip(page, 'ph')).toHaveAttribute('aria-pressed', 'true');
    const menu = page.locator('#rowMenu'), sheet = root(page).locator('[data-fx-dest]');
    await tree(page).locator('[data-fx-fold="ph:Documents"] [data-fx-tmenu]').click();
    await menu.getByRole('button', { name: '복사', exact: true }).click();
    await sheet.locator('[data-fx-dest-pick="od:"]').first().click();
    await sheet.locator('[data-fx-dest-go]').click();
    // FOLDER147: 폴더를 만든 뒤 바로 알리고, 파일은 보낼 차례에 맞춰 하나씩 연다(전에는 600개를 모두 연 뒤에야 알렸다).
    await expect(page.locator('#kptuNotice')).toContainText('폴더 1개 · 파일 600개 복사 시작', { timeout: 60000 });
    await expect(page.locator('#kptuNotice')).toContainText("'가짜 아주 큰.mp4'는 한 파일 1GB가 넘어 보내지 않아요");
    await expect.poll(() => edgeCalls(server, 'upload_open').length, { timeout: 120000 }).toBe(600);
    await expect(page.locator('body')).not.toContainText('너무 많아요');
    expect(edgeCalls(server, 'mkdir')).toHaveLength(121);
    expect(edgeCalls(server, 'upload_open').some(c => c.body.name === '가짜 아주 큰.mp4')).toBe(false);
    expect(errors).toEqual([]);
  });

  test('이미 허락된 앱: 열자마자 나무 뿌리에 이 폰, 폰을 못 읽으면 목록에 한 줄 안내', async ({ page }) => {
    const { errors } = await start(page, 412);
    await phoneApp(page, { granted: true });
    await page.route('**/__phone/**/files/list*', r => r.fulfill({ status: 403, json: { error: 'permission' } }));
    await installViewPrefsServer(page);
    await page.reload();
    await openFiles(page, 412);
    await expect(chip(page, 'ph')).toHaveAttribute('aria-pressed', 'true');
    await expect(tree(page).locator('.fx-root, [data-fx-box-tog]')).toHaveCount(3);
    await phoneFolder(page, 'ph');
    await expect(list(page)).toContainText('폰 저장 공간 허락이 꺼져 있어요(설정 › 모든 파일 접근)');
    expect(errors).toEqual([]);
  });
});

// FILES-옮기기한도없앰(사용자 신고 11/29: 폰 [파일] › 이 폰 › DCIM 아래 폴더를 꾹 눌러 끌어 [옮기기] → '폴더 안이 너무 많아요(파일 500개·폴더 100개까지)' 거절,
// 빈 폴더 [휴지통] → '폴더는 빈 채로 남아요'로 안 지워짐). 0.5.33+ 앱: 폰 안 옮기기 = 앱 다리 move 한 번(안을 읽지 않음, 한도 없음) · [되돌리기],
// 폴더 [휴지통] = 안 파일은 안드로이드 휴지통 + 비게 된 폴더는 rmdir(빈 것만). 이름은 모두 가짜.
const BIG = 'DCIM/가짜 26년 6월 웨딩 스튜디오 A컷 고른 사진 원본 폴더';
function dcim() {
  const at = ms('2026-10-05T00:00:00Z'), fs = { DCIM: [], [BIG]: [], 'DCIM/가짜 받을 폴더': [], 'DCIM/가짜 웨딩 당일': [], 'DCIM/가짜 사진 3장': [], 'DCIM/가짜 사진 3장/가짜 빈 안쪽': [], 'DCIM/가짜 지우는 중': [] };
  for (const d of [BIG, 'DCIM/가짜 받을 폴더', 'DCIM/가짜 웨딩 당일', 'DCIM/가짜 사진 3장', 'DCIM/가짜 지우는 중']) fs.DCIM.push({ p: d, n: d.slice(5), d: true, s: 0, m: at });
  for (let i = 1; i <= 120; i++) {
    const sub = `${BIG}/가짜 묶음 ${i}`;
    fs[BIG].push({ p: sub, n: `가짜 묶음 ${i}`, d: true, s: 0, m: at });
    fs[sub] = Array.from({ length: 5 }, (_, j) => ({ p: `${sub}/가짜 ${i}-${j}.jpg`, n: `가짜 ${i}-${j}.jpg`, d: false, s: 1000, m: at, t: 'image/jpeg' }));
  }
  fs['DCIM/가짜 사진 3장'].push({ p: 'DCIM/가짜 사진 3장/가짜 빈 안쪽', n: '가짜 빈 안쪽', d: true, s: 0, m: at },
    ...[1, 2, 3].map(i => ({ p: `DCIM/가짜 사진 3장/가짜 ${i}.jpg`, n: `가짜 ${i}.jpg`, d: false, s: 1000, m: at, t: 'image/jpeg' })));
  return fs;
}
const pfold = (page, p) => tree(page).locator(`[data-fx-fold="ph:${p}"]`).first();
const notice = page => page.locator('#kptuNotice');

test.describe('폰 앱 412 · 0.5.33 다리(move·rmdir)', () => {
  test.use({ viewport: { width: 412, height: 915 }, userAgent: ANDROID.replace('0.5.0', '0.5.33'), hasTouch: true, isMobile: true });

  test('이 폰 안 폴더(파일 600개·폴더 120개)를 꾹 눌러 끌어 [옮기기] → 한도 안내 없음 · move 한 번 · 하위로 보임 · [되돌리기]', async ({ page }) => {
    test.setTimeout(120000);
    const { errors } = await start(page, 412);
    const st = await phoneApp(page, { granted: true, write: true, mv: true, rmdir: true, extra: dcim() });
    st.fs[''].push({ p: 'DCIM', n: 'DCIM', d: true, s: 0, m: ms('2026-10-05T00:00:00Z') });
    await installViewPrefsServer(page);
    await page.reload();
    await openFiles(page, 412);
    await expect(chip(page, 'ph')).toHaveAttribute('aria-pressed', 'true');
    await tree(page).locator('[data-fx-tog="ph:DCIM"]').click();
    await expect(pfold(page, BIG)).toBeVisible();
    await touchDrag(page, pfold(page, BIG), pfold(page, 'DCIM/가짜 받을 폴더'));
    const ask = root(page).locator('[data-fx-dropask]');
    await expect(ask).toBeVisible();
    // 끌어 놓기 고르기: 단추 글자 한 줄 · 화면 안 · 28px(긴 폴더 이름이어도 안내 글이 먼저 줄어든다).
    const m = await ask.evaluate(el => ({ right: el.getBoundingClientRect().right, vw: innerWidth,
      btn: [...el.querySelectorAll('[data-fx-drop-go]')].map(b => { const r = b.getBoundingClientRect(); return { h: Math.round(r.height), right: r.right, w: Math.round(r.width), sw: b.scrollWidth, cw: b.clientWidth }; }) }));
    expect(m.right).toBeLessThanOrEqual(m.vw);
    for (const b of m.btn) { expect(b.h).toBe(28); expect(b.right).toBeLessThanOrEqual(m.vw); expect(b.sw).toBeLessThanOrEqual(b.cw); }
    const readsBefore = st.reads.length;
    await ask.locator('[data-fx-drop-go="move"]').click();
    const moves = () => st.ops.filter(o => o.includes('"op":"move"'));
    await expect.poll(moves).toEqual([`pfiles:op:{"op":"move","path":"${BIG}","dir":"DCIM/가짜 받을 폴더","confirm":true}`]);
    await expect(notice(page)).toContainText('옮김');
    await expect(notice(page)).not.toContainText('너무 많아요');
    // 안을 하나씩 읽지 않았다(폴더 안 묶음 목록 읽기 없음) · 복사·휴지통·새 폴더 없음.
    expect(st.reads.slice(readsBefore).filter(r => r.includes(encodeURIComponent('가짜 묶음')))).toEqual([]);
    expect(st.ops.filter(o => /"op":"(mkdir|trash)"|pfiles:save/.test(o))).toEqual([]);
    expect(st.fs['DCIM/가짜 받을 폴더/가짜 26년 6월 웨딩 스튜디오 A컷 고른 사진 원본 폴더/가짜 묶음 120']).toHaveLength(5);
    await expect(pfold(page, BIG)).toHaveCount(0);
    await tree(page).locator('[data-fx-tog="ph:DCIM/가짜 받을 폴더"]').click();
    await expect(pfold(page, 'DCIM/가짜 받을 폴더/가짜 26년 6월 웨딩 스튜디오 A컷 고른 사진 원본 폴더')).toBeVisible();
    // [되돌리기] = 원래 폴더로 다시 move 한 번.
    const undo = page.locator('#kptuNotice:not([hidden]) button', { hasText: '되돌리기' });
    await undo.click();
    await expect.poll(moves).toHaveLength(2);
    expect(moves()[1]).toBe(`pfiles:op:{"op":"move","path":"DCIM/가짜 받을 폴더/가짜 26년 6월 웨딩 스튜디오 A컷 고른 사진 원본 폴더","dir":"DCIM","confirm":true}`);
    await expect(pfold(page, BIG)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('이 폰 폴더 [휴지통]: 빈 폴더 = rmdir 한 번 · 파일 든 폴더 = 파일 휴지통 + 비게 된 폴더 삭제 · 지우는 사이 파일이 생기면 폴더 남음', async ({ page }) => {
    test.setTimeout(120000);
    const { errors } = await start(page, 412);
    const st = await phoneApp(page, { granted: true, write: true, mv: true, rmdir: true, extra: dcim() });
    st.fs[''].push({ p: 'DCIM', n: 'DCIM', d: true, s: 0, m: ms('2026-10-05T00:00:00Z') });
    st.sneak.add('DCIM/가짜 지우는 중');
    await installViewPrefsServer(page);
    await page.reload();
    await openFiles(page, 412);
    await tree(page).locator('[data-fx-tog="ph:DCIM"]').click();
    const menu = page.locator('#rowMenu'), ask = page.locator('.kptu-ask');
    const del = async p => { await pfold(page, p).locator('[data-fx-tmenu]').click(); await menu.getByRole('button', { name: '삭제', exact: true }).click(); };
    // ① 처음부터 빈 폴더.
    await del('DCIM/가짜 웨딩 당일');
    await expect(ask).toContainText("빈 '가짜 웨딩 당일' 폴더를 삭제할까요?");
    await ask.getByRole('button', { name: '삭제' }).click();
    await expect(notice(page)).toContainText('폴더 삭제');
    await expect(notice(page)).not.toContainText('빈 채로 남아요');
    expect(st.ops.filter(o => o.includes('"op":"rmdir"'))).toEqual(['pfiles:op:{"op":"rmdir","paths":["DCIM/가짜 웨딩 당일"],"confirm":true}']);
    expect(st.ops.filter(o => o.includes('"op":"trash"'))).toEqual([]);
    await expect(pfold(page, 'DCIM/가짜 웨딩 당일')).toHaveCount(0);
    // ② 파일 3개 + 빈 안쪽 폴더: 파일은 휴지통으로(한 번), 그 뒤 폴더째 지움.
    await del('DCIM/가짜 사진 3장');
    await expect(ask).toContainText("'가짜 사진 3장' 폴더를 삭제할까요? 안 파일 3개는 휴지통으로 가요");
    await ask.getByRole('button', { name: '삭제' }).click();
    await expect(notice(page)).toContainText('3개 휴지통으로 · 폴더 삭제');
    expect(st.ops.filter(o => o.includes('"op":"trash"')).map(o => JSON.parse(o.slice(10)).paths.sort())).toEqual([['DCIM/가짜 사진 3장/가짜 1.jpg', 'DCIM/가짜 사진 3장/가짜 2.jpg', 'DCIM/가짜 사진 3장/가짜 3.jpg']]);
    expect(st.ops.filter(o => o.includes('"op":"rmdir"'))[1]).toBe('pfiles:op:{"op":"rmdir","paths":["DCIM/가짜 사진 3장"],"confirm":true}');
    await expect(pfold(page, 'DCIM/가짜 사진 3장')).toHaveCount(0);
    // ③ 지우는 사이 새 파일이 생기면(다리가 빈 폴더만 지움) 폴더는 남고 이유 한 줄.
    await del('DCIM/가짜 지우는 중');
    await ask.getByRole('button', { name: '삭제' }).click();
    await expect(notice(page)).toContainText('폴더 남음');
    await expect(notice(page)).toContainText('폴더 안에 아직 파일이 있어');
    await expect(pfold(page, 'DCIM/가짜 지우는 중')).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe('폰 앱 412 · 옛 다리(move·rmdir 없음)', () => {
  test.use({ viewport: { width: 412, height: 915 }, userAgent: ANDROID, hasTouch: true, isMobile: true });

  test('빈 폴더 [휴지통]은 지금 안내 그대로(폴더는 빈 채로 남아요) · rmdir을 보내지 않음', async ({ page }) => {
    test.setTimeout(90000);
    const { errors } = await start(page, 412);
    const st = await phoneApp(page, { granted: true, write: true, extra: dcim() });
    st.fs[''].push({ p: 'DCIM', n: 'DCIM', d: true, s: 0, m: ms('2026-10-05T00:00:00Z') });
    await installViewPrefsServer(page);
    await page.reload();
    await openFiles(page, 412);
    await tree(page).locator('[data-fx-tog="ph:DCIM"]').click();
    await pfold(page, 'DCIM/가짜 웨딩 당일').locator('[data-fx-tmenu]').click();
    await page.locator('#rowMenu').getByRole('button', { name: '삭제', exact: true }).click();
    await expect(notice(page)).toContainText("'가짜 웨딩 당일' 폴더 안에 보낼 파일이 없어요(폴더는 빈 채로 남아요");
    expect(st.ops.filter(o => o.includes('rmdir'))).toEqual([]);
    expect(errors).toEqual([]);
  });
});

test('PC 1440 브라우저: [이 폰] 아이콘이 없고 폰 다리를 부르지 않는다', async ({ page }) => {
  const { errors } = await start(page, 1440);
  const reads = [];
  await page.route('**/__phone/**', r => { reads.push(r.request().url()); return r.fulfill({ status: 404, body: '' }); });
  await installViewPrefsServer(page);
  await page.reload();
  await openFiles(page, 1440);
  await expect(chip(page, 'od')).toBeVisible();
  await expect(chip(page, 'ph')).toBeHidden();
  await expect(tree(page).locator('.fx-root, [data-fx-box-tog]')).toHaveCount(2);
  expect(reads).toEqual([]);
  expect(errors).toEqual([]);
});
