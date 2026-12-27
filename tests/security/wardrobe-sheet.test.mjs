// 옷장 시트 읽기(Edge wardrobe-sheet, 요청 #4756) 안전 범위. 네트워크 없음(지어낸 Auth·드라이브·노트). 자료는 모두 가짜.
// 로그인이 동작·방법보다 먼저(401) · 위임 열쇠 거절 · owner 하나(403) · 작업공간은 서버가 정함 · 본인 소유 파일만 · 드라이브는 읽기만(GET) ·
// 상한(줄·칸·크기·압축 폭탄) · 그림은 본인 로그인으로 읽은 옷 노트에 적힌 파일만 · 로그는 코드만.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeXlsx, zipOf } from '../helpers/fake-xlsx.mjs';

const H = await import('../../supabase/functions/wardrobe-sheet/handler.ts');
const X = await import('../../supabase/functions/wardrobe-sheet/xlsx.mjs');
const { createDrivePhoto } = await import('../../supabase/functions/_shared/drive-photo.ts');
const SB = 'https://synthetic.supabase.test', FN = `${SB}/functions/v1/wardrobe-sheet`;
const WS = 'a0000000-0000-4000-8000-000000000001', OWNER = 'b0000000-0000-4000-8000-000000000001', NOTE = 'c0000000-0000-4000-8000-000000000001';
const SHEET = 'sheetFileAAAAAAAAAAAA', FOLDER = 'folderFileAAAAAAAAAAA', PIC = 'picFileAAAAAAAAAAAAAA', SHEET_MIME = 'application/vnd.google-apps.spreadsheet', FOLDER_MIME = 'application/vnd.google-apps.folder';
const jwt = p => ['e30', Buffer.from(JSON.stringify(p)).toString('base64url'), 'sig'].join('.');
const TOKEN = jwt({ sub: OWNER, role: 'authenticated' }), DELEGATED = jwt({ sub: OWNER, role: 'authenticated', client_id: 'claude-connector' });
const send = (body, status = 200, type = 'application/json') => new Response(body instanceof Uint8Array ? body : JSON.stringify(body), { status, headers: { 'Content-Type': type } });
const LOOKS = [['이름', '하의', '이유'], ['가상 출근', 'P-01', '=HYPERLINK("http://x") <b>글</b>']];
const ROWS = [['코드', '제품명', '어깨'], ['K-01', '가상 <img src=x onerror=alert(1)> & 니트', 47.5], ['', '', ''], ['K-02', '=IMPORTXML("http://x")', '']];

function harness({ owner = true, connected = true, files = {}, xlsx = fakeXlsx({ '메모': [['이름'], ['비밀']], '전체목록': ROWS, '코디': LOOKS }, { deflate: true }), sheetMeta = { code: 'K-01', pic: PIC }, noted = [sheetMeta], plain = undefined, original = undefined, broken = {}, features = ['life'] } = {}) {
  const all = new Map(Object.entries({
    [SHEET]: { name: '가상 옷 시트', mimeType: SHEET_MIME, modifiedTime: '2026-12-01T00:00:00Z' }, [FOLDER]: { name: '가상 그림', mimeType: FOLDER_MIME, modifiedTime: '2026-12-01T00:00:00Z' },
    [PIC]: { name: 'K-01.png', mimeType: 'image/png', parents: [FOLDER], modifiedTime: '2026-12-02T00:00:00Z', size: '4' }, ...files }));
  const calls = { logs: [], drive: [], notes: [], driveFor: [], auth: 0, features: 0 };
  const fetch = async (url, init = {}) => {
    const u = new URL(url); assert.equal(init.method ?? 'GET', 'GET', '읽기만'); assert.equal(init.redirect, 'error'); assert.ok(init.signal, '시간 제한');
    if (u.href === `${SB}/auth/v1/user`) { calls.auth++; return [TOKEN, DELEGATED].includes(init.headers.Authorization.slice(7)) ? send({ id: OWNER }) : send({}, 401); }
    // OPS-생활주간운영자만(요청 4882번): 운영자 기능 목록은 그 사람 로그인으로 GET(stable 함수). features가 Response면 그 답 그대로.
    if (u.pathname === '/rest/v1/rpc/app_my_features') { calls.features++; assert.equal(init.headers.Authorization, 'Bearer ' + TOKEN); return features instanceof Response ? features : send(features); }
    if (u.pathname === '/rest/v1/app_notes') { calls.notes.push([u.searchParams, init.headers]);
      if (!u.searchParams.get('id')) { assert.deepEqual([u.searchParams.get('workspace_id'), u.searchParams.get('kind'), init.headers.Authorization], [`eq.${WS}`, 'eq.note', 'Bearer ' + TOKEN]); return send(noted.map(sheet => ({ sheet }))); }
      return send(u.searchParams.get('id') === `eq.${NOTE}` && u.searchParams.get('workspace_id') === `eq.${WS}` ? [{ id: NOTE, sheet: u.searchParams.get('select').endsWith('->plain') ? plain ?? null : sheetMeta }] : []); }
    if (u.hostname === 'oauth2.googleapis.com') throw new Error('not here');
    calls.drive.push(u); assert.equal(init.headers.Authorization, 'Bearer drive-token-for-' + WS);
    if (u.pathname === '/drive/v3/files') {
      const q = u.searchParams.get('q'); assert.match(q, /'me' in owners and trashed=false/); const no = broken[q.split("'")[1]]; if (no) return send({}, no);
      return send({ files: [...all].filter(([, f]) => (/^'[^']+' in parents/.test(q) ? f.trashed !== true && f.parents?.includes(q.split("'")[1]) : q.includes(`mimeType='${f.mimeType}'`)) && f.ownedByMe !== false).map(([id, f]) => ({ id, ...f })) });
    }
    const m = u.pathname.match(/^\/drive\/v3\/files\/([^/]+)(\/export)?$/), f = all.get(m?.[1]);
    if (broken[m?.[1]]) return send({}, broken[m[1]]);
    if (!f) return send({}, 404);
    if (m[2]) return f.exportStatus ? send({}, f.exportStatus) : send(xlsx, 200, 'application/octet-stream');
    if (u.searchParams.get('alt') === 'media') return send(new Uint8Array([1, 2, 3, 4]), 200, 'image/png');
    return send({ id: m[1], ownedByMe: true, trashed: false, ...f });
  };
  const handler = H.createWardrobeSheetHandler({
    env: n => ({ SUPABASE_URL: SB, SUPABASE_ANON_KEY: 'anon-synthetic' })[n],
    ownerWorkspace: async uid => (owner && uid === OWNER ? WS : null),
    driveToken: async ws => { calls.driveFor.push(ws); if (connected !== true) throw Object.assign(new Error('x'), { code: connected }); return 'drive-token-for-' + ws; },
    ...(original !== undefined ? { original: async (...args) => { calls.original = args; return original; } } : {}),
    photo: async (...args) => { calls.photo = args; return send(new Uint8Array([1]), 200, 'image/png'); },
    fetch, log: c => calls.logs.push(c),
  });
  const req = async (query, { token = TOKEN, method = 'GET' } = {}) => { const r = await handler(new Request(`${FN}?${query}`, { method, headers: token ? { Authorization: 'Bearer ' + token } : {} })); return { status: r.status, type: r.headers.get('content-type'), body: /json/.test(r.headers.get('content-type') || '') ? await r.json() : null }; };
  const raw = query => handler(new Request(`${FN}?${query}`, { headers: { Authorization: 'Bearer ' + TOKEN } }));
  return { req, raw, calls };
}
const READ = `action=read&sheet=${SHEET}&folder=${FOLDER}`, PICTURE = `action=picture&note_id=${NOTE}&which=pic&file_id=${PIC}`;

test('로그인이 먼저: 동작 이름·방법과 상관없이 401, 위임 열쇠 401, 주인 아님 403 — 드라이브는 부르지 않음', async () => {
  const h = harness();
  for (const q of [READ, PICTURE, 'action=pick&kind=sheet', 'action=nope', '']) for (const method of ['GET', 'POST', 'DELETE']) for (const token of [null, 'bad', DELEGATED]) assert.equal((await h.req(q, { token, method })).status, 401, q + method);
  assert.deepEqual([h.calls.driveFor, h.calls.drive, h.calls.notes], [[], [], []]);
  assert.equal((await h.req(READ, { method: 'POST' })).status, 405); assert.equal((await h.req('action=nope')).status, 400);
  const n = harness({ owner: false }); assert.deepEqual((await n.req(READ)).body, { ok: false, error: 'FORBIDDEN' }); assert.deepEqual(n.calls.driveFor, []);
  for (const [c, want] of [['drive_not_connected', 'DRIVE_NOT_CONNECTED'], ['drive_auth_expired', 'DRIVE_AUTH_EXPIRED']]) assert.deepEqual((await harness({ connected: c }).req(READ)), { status: 409, type: 'application/json; charset=utf-8', body: { ok: false, error: want } });
});
test('읽기: 이름으로 찾은 탭만 글자 그대로, 작업공간은 서버가 정함, 판이 같으면 시트를 다시 받지 않음', async () => {
  const h = harness(), got = await h.req(READ + '&workspace_id=a0000000-0000-4000-8000-000000000009');
  assert.equal(got.status, 200); assert.deepEqual(got.body.rows, [['코드', '제품명', '어깨'], ['K-01', '가상 <img src=x onerror=alert(1)> & 니트', '47.5'], ['K-02', '=IMPORTXML("http://x")', '']]);
  assert.deepEqual(got.body.pics, [{ id: PIC, name: 'K-01.png', time: '2026-12-02T00:00:00Z', at: '2026-12-02T00:00:00Z', w: 0, h: 0, v: 't' + Date.parse('2026-12-02T00:00:00Z').toString(36) }]); assert.deepEqual(got.body.links, []); assert.equal(got.body.over, false); assert.deepEqual(got.body.outfits, LOOKS); assert.doesNotMatch(JSON.stringify(got.body), /비밀/); assert.deepEqual([...new Set(h.calls.driveFor)], [WS]);
  const n = h.calls.drive.length, same = await h.req(`${READ}&stamp=${encodeURIComponent(got.body.stamp)}`); assert.deepEqual(same.body, { same: true, stamp: got.body.stamp });
  assert.equal(h.calls.drive.slice(n).some(u => u.pathname.endsWith('/export')), false);
  const more = await harness({ files: { picFileBBBBBBBBBBBBBB: { name: 'K-02.png', mimeType: 'image/png', parents: [FOLDER], modifiedTime: '2026-11-01T00:00:00Z' } } }).req(READ); assert.notEqual(more.body.stamp, got.body.stamp, '옛 시각 그림을 더해도 판이 바뀜');
});
test('코디 탭: 없거나 비었거나 깨졌으면 빈 목록(옷은 그대로 읽힘), 100줄·20열·칸 300자까지, 예전 판을 보내면 한 번 다시 읽음', async () => {
  for (const tabs of [{ '전체목록': ROWS }, { '전체목록': ROWS, '코디': [] }]) { const got = await harness({ xlsx: fakeXlsx(tabs) }).req(READ); assert.deepEqual([got.status, got.body.outfits, got.body.rows.length], [200, [], 3]); }
  const many = (await harness({ xlsx: fakeXlsx({ '전체목록': ROWS, '코디': Array.from({ length: 300 }, () => Array.from({ length: 40 }, () => '가'.repeat(900))) }) }).req(READ)).body.outfits; assert.deepEqual([many.length, many[0].length, many[0][0].length], [101, 20, 300]);
  const h = harness(), old = '2026-12-01T00:00:00Z|1|2026-12-02T00:00:00Z', got = await h.req(`${READ}&stamp=${encodeURIComponent(old)}`); assert.equal(got.body.same, undefined); assert.match(got.body.stamp, /^4\|2026-12-01T00:00:00Z\|1\|[0-9a-f]{20}$/); assert.equal((await h.req(`${READ}&stamp=${encodeURIComponent('3|' + old)}`)).body.same, undefined, '내용 지문을 모르던 판');
  assert.equal((await h.req(`${READ}&stamp=${encodeURIComponent('2|' + old)}`)).body.same, undefined, '입은 그림을 모르던 판');
  const book = await X.openBook(fakeXlsx({ '가': [['가나다'.repeat(2000)]], '나': [['x']] }, { deflate: true })); assert.equal((await book('나')).rows[0][0], 'x'); assert.equal(await book('다'), null);
  await assert.rejects(X.readTab(fakeXlsx({ '가': [['x'.repeat(5000)]] }), '가', { maxXml: 2000 }), { code: 'XLSX_TOO_LARGE' });
});
test('입은 그림: 목록에 그림 크기를 함께 주고, 옷 노트에 적힌 입은 그림·기준 몸만 투명 그대로 보여 줌', async () => {
  const WEAR = 'wearFileAAAAAAAAAAAAA', BODY = 'bodyFileAAAAAAAAAAAAA', h = harness({ files: { [WEAR]: { name: 'K-01-w.png', mimeType: 'image/png', parents: [FOLDER], modifiedTime: '2026-12-03T00:00:00Z', imageMediaMetadata: { width: 1000, height: 1500, cameraMake: 'x' } } }, sheetMeta: { code: 'K-01', pic: PIC, wear: WEAR, body: BODY } });
  assert.deepEqual((await h.req(READ)).body.pics.find(p => p.id === WEAR), { id: WEAR, name: 'K-01-w.png', time: '2026-12-03T00:00:00Z', at: '2026-12-03T00:00:00Z', w: 1000, h: 1500, v: 't' + Date.parse('2026-12-03T00:00:00Z').toString(36) });
  for (const [which, id] of [['wear', WEAR], ['body', BODY]]) { const q = PICTURE.replace('which=pic', 'which=' + which).replace(PIC, id); assert.equal((await h.req(q)).status, 200); assert.deepEqual(h.calls.photo, [id, 'image/png', 'small', WS, true]); assert.equal((await h.req(q.replace(id, PIC))).status, 404); assert.equal((await harness().req(q)).status, 404); }
});
const PHOTO = 'photoFileAAAAAAAAAAAA', PHOTO2 = 'photoFileBBBBBBBBBBBB', PHOTO3 = 'photoFileDDDDDDDDDDDD', ALBUM2 = 'albumFileBBBBBBBBBBBB', ALBUM = 'albumFileAAAAAAAAAAAA', md5 = c => c.repeat(32);
const inAlbum = (name, c, extra = {}) => ({ name, mimeType: 'image/jpeg', parents: [ALBUM], modifiedTime: '2026-11-01T00:00:00Z', md5Checksum: md5(c), ...extra });
test("사진이 바뀌면 판이 바뀜: 그림 폴더 밖 '사진' 칸 파일도, 고친 시각이 그대로여도(내용 지문으로). 안 바뀌면 같은 판", async () => {
  const noted = [{ code: 'K-01', pic: PIC, photo: PHOTO }], at = async (c, pic = 'a') => harness({ noted, files: { [PHOTO]: inAlbum('a.jpg', c), [PIC]: { name: 'K-01.png', mimeType: 'image/png', parents: [FOLDER], modifiedTime: '2026-12-02T00:00:00Z', md5Checksum: md5(pic) } } }).req(READ);
  const one = (await at('1')).body; assert.deepEqual(one.links, [{ id: PHOTO, v: '1'.repeat(12), time: '2026-11-01T00:00:00Z' }]); assert.equal(one.pics[0].v, 'a'.repeat(12));
  assert.equal((await at('1')).body.stamp, one.stamp); assert.notEqual((await at('2')).body.stamp, one.stamp, '폴더 밖 사진'); assert.notEqual((await at('1', 'b')).body.stamp, one.stamp, '같은 시각으로 갈아 끼운 그림');
});
test('지우고 같은 이름으로 새로 올린 사진: 같은 폴더의 새 파일을 알려 줌(확장자만 달라도), 없으면 gone, 남의 것·이미지 아닌 것도 gone', async () => {
  const got = async files => (await harness({ noted: [{ code: 'K-01', photo: PHOTO }], files }).req(READ)).body.links[0], old = inAlbum('a.jpg', '1', { trashed: true });
  assert.deepEqual(await got({ [PHOTO]: old, [PHOTO2]: inAlbum('a.jpg', '2', { createdTime: '2026-12-05T00:00:00Z' }), photoFileCCCCCCCCCCCC: inAlbum('a.png', '3'), photoFileEEEEEEEEEEEE: inAlbum('a.heic', '4', { mimeType: 'image/heic', createdTime: '2026-12-06T00:00:00Z' }) }), { id: PHOTO, now: PHOTO2, v: '2'.repeat(12), time: '2026-11-01T00:00:00Z' });
  assert.equal((await got({ [PHOTO]: old, [PHOTO2]: inAlbum('A.PNG', '2') })).now, PHOTO2);
  const fresh = { createdTime: '2026-12-05T00:00:00Z' }; for (const name of ['a_OLD.jpg', 'a_old_v2.jpg']) assert.equal((await got({ [PHOTO]: inAlbum(name, '1'), [PHOTO2]: inAlbum('a.png', '2', fresh) })).now, PHOTO2, '이름을 _OLD로 바꿈: ' + name);
  for (const name of ['a.jpg', 'a.png']) assert.equal((await got({ [PHOTO]: inAlbum('a.jpg', '1'), [PHOTO2]: inAlbum(name, '2', fresh) })).now, undefined, '살아 있는 파일은 링크가 이김');
  assert.deepEqual(await got({ [PHOTO]: inAlbum('a.jpg', '1', fresh), [PHOTO2]: inAlbum('a.jpg', '2') }), { id: PHOTO, v: '1'.repeat(12), time: '2026-11-01T00:00:00Z' });
  for (const files of [{}, { [PHOTO]: old }, { [PHOTO]: old, [PHOTO2]: inAlbum('a.jpg', '2', { trashed: true }) }, { [PHOTO]: old, [PHOTO2]: inAlbum('a.jpg', '2', { ownedByMe: false }) }, { [PHOTO]: inAlbum('a.jpg', '1', { ownedByMe: false }) }, { [PHOTO]: inAlbum('a.jpg', '1', { mimeType: 'text/plain' }) }]) assert.deepEqual(await got(files), { id: PHOTO, gone: true });
});
test('다른 옷이 쓰는 같은 이름 파일은 끼우지 않음: 옷 둘이 옛것·새것을 쓰거나, 옛 파일 둘이 새것 하나를 가리킬 때. 같은 사진을 함께 쓰던 옷은 함께 옮김, 되살아난 원래 링크(from)도 알려 줌', async () => {
  const links = async (noted, files) => Object.fromEntries((await harness({ noted, files }).req(READ)).body.links.map(x => [x.id, x.now || (x.gone ? 'gone' : 'live')])), fresh = { createdTime: '2026-12-05T00:00:00Z' }, dead = { trashed: true }, two = (a, b) => [{ code: 'K-01', photo: a }, { code: 'K-02', photo: b }];
  for (const old of [dead, {}]) { const name = old.trashed ? 'image.jpg' : 'image_OLD.jpg', stay = old.trashed ? 'gone' : 'live';
    assert.deepEqual(await links(two(PHOTO, PHOTO2), { [PHOTO]: inAlbum(name, '1', old), [PHOTO2]: inAlbum('image.jpg', '2', fresh) }), { [PHOTO]: stay, [PHOTO2]: 'live' }, '다른 옷의 사진');
    assert.deepEqual(await links(two(PHOTO, PHOTO3), { [PHOTO]: inAlbum(name, '1', old), [PHOTO3]: inAlbum(name, '3', old), [PHOTO2]: inAlbum('image.jpg', '2', fresh) }), { [PHOTO]: stay, [PHOTO3]: stay }, '누구 것인지 모름');
    assert.deepEqual(await links(two(PHOTO, PHOTO), { [PHOTO]: inAlbum(name, '1', old), [PHOTO2]: inAlbum('image.jpg', '2', fresh) }), { [PHOTO]: PHOTO2 }, '함께 쓰던 사진'); }
  const held = [{ code: 'K-01', photo: PHOTO2, from: { photo: PHOTO } }]; assert.deepEqual(await links(held, { [PHOTO]: inAlbum('image.jpg', '1', dead), [PHOTO2]: inAlbum('image.jpg', '2', fresh) }), { [PHOTO]: PHOTO2, [PHOTO2]: 'live' });
  assert.deepEqual(await links(held, { [PHOTO]: inAlbum('image.jpg', '1'), [PHOTO2]: inAlbum('image.jpg', '2', fresh) }), { [PHOTO]: 'live', [PHOTO2]: 'live' });
});
test('폴더 밖 사진 한 장·그 폴더를 못 읽어도 시트와 나머지 사진은 읽힘(그림 폴더 탓으로 알리지 않음), 풀리면 판이 달라짐, 계속 안 되면 세 번까지만', async () => {
  const noted = [PHOTO, PHOTO3].map(photo => ({ code: 'K', photo })), files = { [PHOTO]: inAlbum('a.jpg', '1'), [PHOTO3]: inAlbum('b.jpg', '3', { parents: [ALBUM2] }) }, fine = (await harness({ noted, files }).req(READ)).body; assert.equal(fine.links.length, 2);
  for (const code of [403, 500]) { const got = await harness({ noted, files, broken: { [PHOTO]: code } }).req(READ); assert.deepEqual([got.status, got.body.rows.length, got.body.links.map(x => x.id)], [200, 3, [PHOTO3]], String(code)); assert.notEqual(got.body.stamp, fine.stamp); }
  for (const code of [403, 404, 500]) { const got = await harness({ noted, files, broken: { [ALBUM]: code } }).req(READ); assert.deepEqual([got.status, got.body.links.map(x => [x.id, x.v])], [200, [[PHOTO, '1'.repeat(12)], [PHOTO3, '3'.repeat(12)]]], '폴더 ' + code); }
  assert.deepEqual((await harness({ noted, files, broken: { [PHOTO]: 401 } }).req(READ)).body, { ok: false, error: 'DRIVE_AUTH_EXPIRED' });
  const ids = Array.from({ length: 12 }, (_, i) => `photoLost${String(i).padStart(12, '0')}`), h = harness({ noted: ids.map(photo => ({ code: 'K', photo })), broken: Object.fromEntries(ids.map(id => [id, 500])) }); assert.equal((await h.req(READ)).status, 200); assert.equal(h.calls.drive.filter(u => /photoLost/.test(u.pathname)).length, 3);
});
test('그림의 내용 확인(exact): 원본이 적어 둔 지문과 같을 때만 확인됨·오래 들고 있음, 다르거나 너무 크면 확인 못 함·남기지 않음', async () => {
  const body = new Uint8Array([9]), call = async (query, original) => { const h = harness({ original }), r = await h.raw(`${PICTURE}${query}`); return [r.status, r.headers.get('X-Photo-Exact'), /immutable/.test(r.headers.get('Cache-Control') || ''), h.calls.original?.[0] || null, !!h.calls.photo]; }, v = 'a'.repeat(12), got = { body, type: 'image/png', md5: md5('a') };
  assert.deepEqual(await call(`&exact=1&v=${v}`, got), [200, '1', true, PIC, false]); assert.deepEqual(await call('&exact=1', got), [200, '1', false, PIC, false]);
  assert.deepEqual(await call(`&exact=1&v=${'b'.repeat(12)}`, got), [200, '0', false, PIC, false], '그사이 또 바뀜'); assert.deepEqual(await call(`&exact=1&v=${v}`, null), [200, '0', false, PIC, true], '너무 큼 → 줄인 그림');
  assert.deepEqual(await call('', got), [200, null, false, null, true], '예전 화면'); assert.equal((await call('&exact=1&v=<x>', got))[0], 400);
});
test('드라이브 요청은 적게: 같은 폴더 사진 200장은 파일 하나 + 폴더 한 번, 흩어진 사진은 20개까지만 묻고, 다른 사진 이름은 내보내지 않음', async () => {
  const id = i => `photoFile${String(i).padStart(12, '0')}`, noted = Array.from({ length: 200 }, (_, i) => ({ code: 'K-' + i, photo: id(i) }));
  const h = harness({ noted, files: { ...Object.fromEntries(noted.map((n, i) => [n.photo, inAlbum(`p${i}.jpg`, 'c')])), [PHOTO2]: inAlbum('옷 아닌 사진.jpg', 'd') } }), got = await h.req(READ);
  assert.equal(got.body.links.length, 200); assert.equal(h.calls.drive.filter(u => !u.pathname.endsWith('/export')).length, 5); assert.doesNotMatch(JSON.stringify(got.body), /옷 아닌/);
  const far = harness({ noted, files: Object.fromEntries(noted.map((n, i) => [n.photo, inAlbum('p.jpg', 'c', { parents: [`folderFar${String(i).padStart(10, '0')}`] })])) }), one = await far.req(READ);
  assert.equal(one.body.links.length, 20); assert.ok(far.calls.drive.length <= 4 + 20 + 4, String(far.calls.drive.length)); assert.equal((await far.req(`${READ}&stamp=${encodeURIComponent(one.body.stamp)}`)).body.same, true);
});
test('본인 소유가 아니거나 휴지통·다른 종류·이상한 id는 읽지 않음', async () => {
  for (const bad of [{ ownedByMe: false }, { trashed: true }, { mimeType: 'text/plain' }]) {
    const h = harness({ files: { [SHEET]: { name: 'x', mimeType: SHEET_MIME, ...bad } } }); assert.deepEqual([(await h.req(READ)).status, h.calls.drive.some(u => u.pathname.endsWith('/export'))], [404, false], JSON.stringify(bad));
    assert.equal((await harness({ files: { [FOLDER]: { name: 'x', mimeType: FOLDER_MIME, ...bad } } }).req(READ)).body.error, 'FOLDER_NOT_FOUND');
  }
  const h = harness(); for (const id of ['', '../../x', "a' or 'b", 'a'.repeat(200), 'a/b/cdefghijk']) { assert.equal((await h.req('action=read&sheet=' + encodeURIComponent(id))).status, 400, id); if (id) assert.equal((await h.req(`${READ.split('&folder')[0]}&folder=${encodeURIComponent(id)}`)).status, 400, id); }
  assert.deepEqual(h.calls.drive, []);
});
test('고르기: 내 시트·폴더만, 찾는 말은 따옴표를 막고, 지금 고른 것은 맨 앞', async () => {
  const h = harness(), got = await h.req(`action=pick&kind=sheet&q=${encodeURIComponent("가상' or '1'='1\\")}`);
  assert.deepEqual(got.body.files, [{ id: SHEET, name: '가상 옷 시트' }]); assert.ok(h.calls.drive[0].searchParams.get('q').endsWith("name contains '가상\\' or \\'1\\'=\\'1\\\\'"));
  assert.deepEqual((await h.req(`action=pick&kind=folder&id=${FOLDER}`)).body.files, [{ id: FOLDER, name: '가상 그림' }]);
  assert.equal((await h.req(`action=pick&kind=sheet&id=goneFileAAAAAAAAAAAA`)).status, 200); assert.equal((await h.req('action=pick&kind=all')).status, 400);
});
test('상한: 500줄·칸 300자·40열, 탭 없음 422, 깨진 파일 422, 압축 폭탄 413', async () => {
  const big = [['코드'], ...Array.from({ length: 700 }, (_, i) => ['A-' + i])];
  const many = (await harness({ xlsx: fakeXlsx({ '전체목록': big }) }).req(READ)).body; assert.deepEqual([many.rows.length, many.over], [501, true]);
  const wide = (await harness({ xlsx: fakeXlsx({ '전체목록': [Array.from({ length: 60 }, () => '가'.repeat(900))] }) }).req(READ)).body.rows[0]; assert.deepEqual([wide.length, wide[0].length], [40, 300]);
  assert.deepEqual((await harness({ xlsx: fakeXlsx({ '다른 탭': ROWS }) }).req(READ)).body, { ok: false, error: 'SHEET_TAB_MISSING' });
  assert.equal((await harness({ xlsx: new Uint8Array(50) }).req(READ)).body.error, 'SHEET_BROKEN'); assert.equal((await harness({ xlsx: zipOf({ a: 'b' }) }).req(READ)).body.error, 'SHEET_BROKEN');
  assert.equal((await harness({ xlsx: new Uint8Array(11 * 1024 * 1024) }).req(READ)).body.error, 'SHEET_TOO_LARGE');
  await assert.rejects(X.readTab(fakeXlsx({ '전체목록': [['가'.repeat(200000)]] }, { deflate: true }), '전체목록', { maxXml: 100000 }), { code: 'XLSX_TOO_LARGE' });
});
test('그림: 본인 로그인으로 읽은 옷 노트에 적힌 파일만, 화면이 보낸 다른 id·다른 노트는 404', async () => {
  const h = harness(), ok = await h.req(PICTURE + '&size=large'); assert.equal(ok.status, 200); assert.equal(ok.type, 'image/png'); assert.deepEqual(h.calls.photo, [PIC, 'image/png', 'large', WS, true]);
  const [q, head] = h.calls.notes[0]; assert.deepEqual([q.get('workspace_id'), q.get('kind'), head.Authorization, head.apikey], [`eq.${WS}`, 'eq.note', 'Bearer ' + TOKEN, 'anon-synthetic']);
  delete h.calls.photo;
  for (const bad of [`action=picture&note_id=${NOTE}&which=pic&file_id=otherFileAAAAAAAAAAA`, `action=picture&note_id=${NOTE}&which=photo&file_id=${PIC}`, PICTURE.replace(NOTE, 'c0000000-0000-4000-8000-000000000009')]) assert.equal((await h.req(bad)).status, 404, bad);
  for (const bad of [PICTURE.replace('which=pic', 'which=code'), PICTURE + '&size=full', PICTURE.replace(NOTE, 'x'), PICTURE.replace(PIC, '..%2Fx')]) assert.equal((await h.req(bad)).status, 400, bad);
  assert.equal(h.calls.photo, undefined); assert.equal((await harness({ sheetMeta: null }).req(PICTURE)).status, 404);
});
test('그림 바이트는 공용 drive-photo가 본인 소유·휴지통 아님·이미지를 다시 본다', async () => {
  for (const bad of [null, { ownedByMe: false }, { trashed: true }, { mimeType: 'text/html' }]) {
    const photo = createDrivePhoto({ from: t => { const b = { select: () => b, eq: () => b, maybeSingle: async () => ({ data: t === 'app_drive_connections' ? { google_refresh_token: 'r', workspace_id: WS } : { google_client_id: 'c', google_client_secret: 's' }, error: null }) }; return b; } },
      { fetch: async u => (String(u).includes('alt=media') ? send(new Uint8Array([1]), 200, 'image/png') : String(u).includes('oauth2') ? send({ access_token: 't' }) : send({ id: PIC, mimeType: 'image/png', ownedByMe: true, trashed: false, size: '4', ...bad })), log: () => {} });
    if (!bad) { assert.equal((await photo(PIC, 'image/png', 'small', WS)).status, 200); continue; }
    await assert.rejects(photo(PIC, 'image/png', 'small', WS), { status: 404 });
  }
});
test('투명 배경 그림: 줄인 PNG에 투명이 있으면 그것을, 사라졌으면 원본을 준다 · 다른 사진은 지금 길 그대로', async () => {
  const png = kind => { const b = new Uint8Array(60); b.set([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); b[25] = kind; b.set([0x49, 0x44, 0x41, 0x54], 37); return b; };
  const admin = { from: t => { const b = { select: () => b, eq: () => b, maybeSingle: async () => ({ data: t === 'app_drive_connections' ? { google_refresh_token: 'r', workspace_id: WS } : { google_client_id: 'c', google_client_secret: 's' }, error: null }) }; return b; } };
  const run = async (small, args) => { const got = []; const photo = createDrivePhoto(admin, { log: () => {}, fetch: async u => { u = String(u);
    if (u.includes('oauth2')) return send({ access_token: 't' }); if (u.includes('alt=media')) { got.push('original'); return send(png(6), 200, 'image/png'); }
    if (u.includes('googleusercontent')) { got.push(u.split('=').pop()); return small(u); }
    return send({ id: PIC, mimeType: 'image/png', ownedByMe: true, trashed: false, size: '900', thumbnailLink: 'https://lh3.googleusercontent.com/x=s220' }); } });
    const r = await photo(PIC, 'image/png', 'small', WS, ...args); assert.equal(r.status, 200); return [got, new Uint8Array(await r.arrayBuffer())[25]]; };
  assert.deepEqual(await run(() => send(png(6), 200, 'image/png'), [true]), [['s480-rp'], 6]);
  assert.deepEqual(await run(() => send(png(2), 200, 'image/png'), [true]), [['s480-rp', 'original'], 6], '투명이 사라진 PNG');
  assert.deepEqual(await run(() => send(new Uint8Array([0xff, 0xd8, 1]), 200, 'image/jpeg'), [true]), [['s480-rp', 'original'], 6], 'JPEG로 온 그림');
  assert.deepEqual(await run(() => send({}, 404), [true]), [['s480-rp', 'original'], 6], '줄인 그림을 못 받음');
  assert.deepEqual((await run(() => send(png(2), 200, 'image/png'), []))[0], ['s480']);
});
test('로그·오류에는 코드만, 저장소 원문에 쓰기 호출이 없다', async () => {
  const h = harness({ files: { [SHEET]: { name: '가상 옷 시트', mimeType: SHEET_MIME, exportStatus: 500 } } }); await h.req(READ); await h.req(PICTURE.replace(PIC, 'otherFileAAAAAAAAAAA')); assert.deepEqual(h.calls.logs, ['DRIVE_READ_FAILED', 'PICTURE_NOT_FOUND']);
  const src = ['handler.ts', 'index.ts', 'xlsx.mjs'].map(f => readFileSync(new URL('../../supabase/functions/wardrobe-sheet/' + f, import.meta.url), 'utf8')).join('\n').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(src, /method:\s*["']|\.insert\(|\.update\(|\.upsert\(|\.delete\(|\.rpc\(|\beval\b|new Function/);
});

// OPS-생활주간운영자만(요청 4882번): 옷장 표는 생활(운영자 기능 키 life)이 있는 작업공간만 — 없으면 403, 못 읽으면 502. 드라이브·노트는 부르지 않는다.
test('생활 기능 키가 없는 작업공간은 드라이브·노트를 부르기 전에 거절', async () => {
  for (const [features, status, error] of [[[], 403, 'FEATURE_OFF'], [['calls', 'weekly_report'], 403, 'FEATURE_OFF'], [() => send({}, 500), 502, 'FEATURE_UNAVAILABLE'], [() => send({ x: 1 }), 502, 'FEATURE_UNAVAILABLE']]) {
    for (const q of [READ, PICTURE, 'action=pick&kind=sheet']) {
      const h = harness({ features: typeof features === 'function' ? features() : features });
      const got = await h.req(q);
      assert.deepEqual([got.status, got.body], [status, { ok: false, error }], q);
      assert.equal(h.calls.features, 1);
      assert.deepEqual([h.calls.driveFor, h.calls.drive, h.calls.notes], [[], [], []]);
    }
  }
  const ok = harness(); assert.equal((await ok.req(READ)).status, 200); assert.equal(ok.calls.features, 1);
});

test('기본 무지티 그림(요청 #5277): 본인 로그인으로 읽은 옷 노트의 plain에 적힌 파일만, 제 자리로만 준다. 시트 그림의 검사는 그대로', async () => {
  const ON = 'plainOnAAAAAAAAAAAAAA', FLAT = 'plainFlatAAAAAAAAAAAA', plain = { on: { S01: { id: ON, v: 'x' } }, flat: { S01: { id: FLAT, v: 'y' }, L02: null } }, h = harness({ plain }), ask = (which, id) => PICTURE.replace('which=pic', 'which=' + which).replace(PIC, id);
  assert.equal((await h.req(ask('plain-wear', ON))).status, 200); assert.deepEqual(h.calls.photo, [ON, 'image/png', 'small', WS, true]); assert.equal((await h.req(ask('plain-pic', FLAT))).status, 200);
  const [q, head] = h.calls.notes.at(-1); assert.deepEqual([q.get('workspace_id'), q.get('id'), q.get('kind'), head.Authorization], [`eq.${WS}`, `eq.${NOTE}`, 'eq.note', 'Bearer ' + TOKEN]);
  for (const [which, id] of [['plain-wear', FLAT], ['plain-pic', ON], ['plain-wear', PIC], ['wear', ON], ['pic', FLAT]]) assert.equal((await h.req(ask(which, id))).status, 404, `${which} ${id}`);
  for (const kept of [undefined, null, 'x', [], { on: null }, { on: { S01: 'x' } }]) assert.equal((await harness({ plain: kept }).req(ask('plain-wear', ON))).status, 404);
  assert.equal((await h.req(ask('plain-wear', ON), { token: '' })).status, 401); assert.equal((await harness({ plain, owner: false }).req(ask('plain-wear', ON))).status, 403); assert.equal((await h.req(ask('constructor', ON))).status, 400);
});
