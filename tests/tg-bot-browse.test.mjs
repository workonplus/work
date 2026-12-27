// 텔레그램 봇 둘러보기·파일(browse.mjs, files.mjs) 단위 시험. 가짜 ctx만 쓴다(네트워크·DB 없음). 자료는 모두 가짜(가상폴더·가상노트).
// 설계 docs/design/tg-bot-commands.md 2.3절 완료 기준: 목록 11개일 때 [다음], 빈 폴더, 받기 상한 아래·위와 하루 합계 → 링크, 공유 권한이 바뀌지 않음,
// 올리기는 고르기 전 저장 0건·여러 개 중 하나 실패·같은 이름, 로그에 본문 없음(정적). 10절: 넘기기가 읽기 상한을 쓰지 않음, 고르기 전에는 파일 번호만,
// 드라이브 열쇠는 문지기를 지난 도구의 답 뒤에만.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { feature, missingLine } from '../supabase/functions/_shared/tg-bot/features/browse.mjs';
import * as files from '../supabase/functions/_shared/tg-bot/files.mjs';

const WS = '21000000-0000-4000-8000-000000000001';
const id = (n) => `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const DRIVE_FILE = 'drivefile_aaaaaaaa01';
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

// 가짜 ctx: 부른 것을 차례로 적는다. tools = { 이름: (입력) => 답 }, drive = (url, init) => Response.
function fakeCtx({ tools = {}, drive = () => json({}, 404), service = null, incoming = {}, hold = true, attach = null } = {}) {
  const calls = [], held = new Map();
  let n = 0;
  const ctx = {
    userId: '20000000-0000-4000-8000-000000000001', workspaceId: WS, calls, heldMap: held,
    now: () => new Date('2026-12-24T00:35:00Z'), // 한국 09:35
    appUrl: (path) => 'https://app.test/app/' + path,
    tool: async (name, args) => { calls.push(['tool', name, args]); const f = tools[name]; return f ? f(args) : { ok: false, code: 'NOT_READY' }; },
    file: async (fileId, max) => { calls.push(['file', fileId, max]); const f = incoming[fileId]; return f ? { ok: true, bytes: f.bytes, name: f.name || 'file_1.bin', mime: f.mime || 'application/octet-stream' } : { ok: false, code: 'UNKNOWN' }; },
    serviceFetch: async (path) => {
      calls.push(['service', path]);
      if (service) return service(path);
      if (path.includes('public_policy_drive_config')) return json([{ google_client_id: 'client-id-0001', google_client_secret: 'secret' }]);
      if (path.includes('app_drive_connections')) return json([{ google_refresh_token: 'refresh' }]);
      if (path.includes('app_drive_settings')) return json([{ library_folder_id: 'drivefolder_library1' }]);
      return json([]);
    },
    fetch: async (url, init = {}) => {
      calls.push(['net', String(init.method || 'GET'), String(url)]);
      if (String(url).startsWith('https://oauth2.googleapis.com/token')) return json({ access_token: 'access' });
      return drive(String(url), init);
    },
  };
  if (hold) { ctx.hold = async (body) => { const k = id(900 + (++n)); held.set(k, structuredClone(body)); calls.push(['hold']); return k; }; ctx.held = async (k, keep) => { calls.push(['held']); const b = held.get(k) || null; if (!keep) held.delete(k); return b; }; }
  if (attach) ctx.attach = async (name, args) => { calls.push(['attach', name, { ...args, content_base64: `(${args.content_base64.length})` }]); return attach(args); };
  return ctx;
}
const ok = (data) => ({ ok: true, data });
const toolCalls = (ctx, name) => ctx.calls.filter((c) => c[0] === 'tool' && (!name || c[1] === name));
const flat = (reply) => (reply.buttons || []).flat();
const button = (reply, label) => flat(reply).find((b) => b.label === label);
const press = (ctx, b) => feature.actions[b.action](ctx, b.data);
const run = (ctx, name, cmd = {}) => feature.commands[name].run(ctx, { name, title: '', body: '', raw: '', files: [], ...cmd });
const fileRows = (count, from = 1) => Array.from({ length: count }, (_, i) => ({ type: 'file', id: id(from + i), title: `가상자료${from + i}`, name: `가상자료${from + i}.pdf`, mime: 'application/pdf', size: 2048, has_file: true, date: '2026-12-01' }));
// DB 흉내: 전체 줄에서 page·per대로 잘라 준다.
const listTool = (all, folder = null) => (args) => ok({ found: 1, folder, rows: all.slice((args.page - 1) * 10, (args.page - 1) * 10 + (args.per || 10)), total: all.length, page: args.page, pages: Math.max(1, Math.ceil(all.length / 10)) });

test('모듈 모양: 명령 넷, 동작 이름은 browse.동작, 단추 자료는 2 KB 안', () => {
  assert.equal(feature.id, 'browse');
  assert.deepEqual(Object.keys(feature.commands), ['폴더', '파일', '노트목록', '열기']);
  for (const name of Object.keys(feature.actions)) assert.match(name, /^browse\.[a-zA-Z][a-zA-Z0-9_]{0,30}$/);
  for (const c of Object.values(feature.commands)) assert.ok(c.help && typeof c.run === 'function');
});

test('폴더: 11개면 [다음]이 있고, 넘겨도 DB를 다시 부르지 않는다(읽기 상한 아끼기)', async () => {
  const all = [{ type: 'folder', id: id(1), name: '가상폴더', folders: 1, files: 3 }, ...fileRows(10, 2)];
  const ctx = fakeCtx({ tools: { tgb_library_list: listTool(all) } });
  const first = await run(ctx, '폴더');
  assert.match(first.text, /^자료실 \(11개 · 1\/2쪽\)\n1\. 📁 가상폴더 — 폴더 1 · 파일 3\n2\. 가상자료2 — PDF · 2 KB · 12\/1/);
  assert.equal(first.text.split('\n').length, 11);
  assert.deepEqual(flat(first).map((b) => b.label), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '다음']);
  assert.deepEqual(toolCalls(ctx)[0][2], { page: 1, per: 50 }, '한 번에 다섯 쪽을 받는다');
  const next = await press(ctx, button(first, '다음'));
  assert.equal(next.edit, true, '같은 메시지를 바꾼다');
  assert.match(next.text, /^자료실 \(11개 · 2\/2쪽\)\n1\. 가상자료11/);
  assert.deepEqual(flat(next).map((b) => b.label), ['1', '이전']);
  const back = await press(ctx, button(next, '이전'));
  assert.match(back.text, /1\/2쪽/);
  assert.equal(toolCalls(ctx).length, 1, '쪽을 넘기는 동안 DB 도구는 처음 한 번뿐');
  for (const b of [...flat(first), ...flat(next)]) {
    assert.equal(b.reuse, true, '바꿔 보이는 단추는 여러 번 쓴다');
    assert.ok(Buffer.byteLength(JSON.stringify(b.data)) < 300, '단추 자료는 번호뿐');
    assert.doesNotMatch(JSON.stringify(b.data), /가상/, '단추에 이름을 싣지 않는다');
  }
});

test('폴더: 맡길 수 없으면 쪽마다 읽는다 · 10개 이하는 맡기지 않는다 · 빈 폴더', async () => {
  const all = fileRows(11);
  const noHold = fakeCtx({ hold: false, tools: { tgb_library_list: listTool(all) } });
  const first = await run(noHold, '폴더');
  await press(noHold, button(first, '다음'));
  assert.equal(toolCalls(noHold).length, 2);
  const small = fakeCtx({ tools: { tgb_library_list: listTool(fileRows(3)) } });
  const s = await run(small, '폴더');
  assert.equal(small.calls.filter((c) => c[0] === 'hold').length, 0);
  assert.equal(button(s, '다음'), undefined);
  const here = { id: id(50), name: '빈폴더', parent_id: null, path: '빈폴더' };
  const empty = fakeCtx({ tools: { tgb_library_list: listTool([], here) } });
  const e = await press(empty, { action: 'browse.lib', data: { f: id(50), p: 1 } });
  assert.equal(e.text, '자료실 › 빈폴더 (0개)\n비어 있어요.');
  assert.deepEqual(flat(e).map((b) => b.label), ['위로']);
  assert.deepEqual(button(e, '위로').data, { f: null, p: 1 });
});

test('폴더 이름: 하나면 바로, 여럿이면 길을 보이고 고르기, 없으면 가까운 이름, 거절 코드는 일상어', async () => {
  const here = { id: id(60), name: '회의자료', parent_id: id(1), path: '가상폴더 › 회의자료' };
  const one = fakeCtx({ tools: { tgb_library_list: (a) => (a.name ? ok({ found: 1, folder: here, rows: fileRows(2), total: 2, page: 1, pages: 1 }) : ok({})) } });
  const r = await run(one, '폴더', { title: '회의자료' });
  assert.match(r.text, /^자료실 › 가상폴더 › 회의자료 \(2개\)/);
  assert.deepEqual(toolCalls(one)[0][2], { name: '회의자료', page: 1, per: 50 });
  const many = fakeCtx({ tools: { tgb_library_list: () => ok({ found: 2, choices: [{ id: id(61), path: '가상폴더 › 회의자료' }, { id: id(62), path: '빈폴더 › 회의자료' }] }) } });
  const m = await run(many, '폴더', { title: '회의자료' });
  assert.match(m.text, /폴더가 2개예요[\s\S]*1\. 가상폴더 › 회의자료\n2\. 빈폴더 › 회의자료/);
  assert.deepEqual(flat(m).map((b) => [b.label, b.action, b.data.f]), [['1', 'browse.lib', id(61)], ['2', 'browse.lib', id(62)]]);
  const none = fakeCtx({ tools: { tgb_library_list: () => ok({ found: 0, near: [] }) } });
  assert.match((await run(none, '폴더', { title: '없는폴더' })).text, /찾지 못했어요/);
  const near = fakeCtx({ tools: { tgb_library_list: () => ok({ found: 0, near: [{ id: id(63), path: '가상폴더' }] }) } });
  assert.match((await run(near, '폴더', { title: '가상' })).text, /비슷한 폴더:\n1\. 가상폴더/);
  for (const [code, word] of [['LOCKED', '잠겨'], ['RATE_LIMITED', '잠시 뒤'], ['UNKNOWN', '확인 못 했어요'], ['NOT_READY', '준비 중'], ['DISCONNECTED', '끊겼어요']]) {
    const bad = fakeCtx({ tools: { tgb_library_list: () => ({ ok: false, code }) } });
    assert.match((await run(bad, '폴더')).text, new RegExp(word), code);
  }
});

test('파일 찾기와 파일 한 건: [받기] [앱에서 열기] [목록으로]', async () => {
  const rows = fileRows(2).map((r) => ({ ...r, path: '가상폴더' }));
  const ctx = fakeCtx({ tools: {
    tgb_library_find: (a) => ok({ rows: a.query === '가상자료' ? rows : [], total: a.query === '가상자료' ? 2 : 0, page: 1, pages: 1 }),
    tgb_library_file: () => ok({ file: { kind: 'document', id: id(1), title: '가상자료1', name: '가상자료1.pdf', mime: 'application/pdf', size: 2048, drive_file_id: DRIVE_FILE, date: '2026-12-01', path: '가상폴더' } }),
  } });
  assert.match((await run(ctx, '파일')).text, /낱말을 함께/);
  assert.match((await run(ctx, '파일', { title: '없는말' })).text, /찾은 파일이 없어요/);
  const found = await run(ctx, '파일', { title: '가상자료' });
  assert.match(found.text, /^파일 찾기 '가상자료' \(2개\)\n1\. 가상자료1 — PDF · 2 KB · 12\/1\n {4}가상폴더/);
  const card = await press(ctx, button(found, '1'));
  assert.equal(card.edit, true);
  assert.match(card.text, /^가상자료1\n가상자료1\.pdf\nPDF · 2 KB · 12\/1\n자료실 › 가상폴더$/);
  assert.deepEqual(flat(card).map((b) => b.label), ['받기', '앱에서 열기', '목록으로']);
  assert.deepEqual(button(card, '받기').data, { id: id(1) }, '받기 단추에 드라이브 파일 번호를 싣지 않는다');
  assert.equal(button(card, '목록으로').action, 'browse.find');
  const nofile = fakeCtx({ tools: { tgb_library_file: () => ok({ file: { id: id(2), title: '파일없음', name: null, drive_file_id: null } }) } });
  const c2 = await press(nofile, { action: 'browse.file', data: { id: id(2), f: null, p: 1 } });
  assert.equal(button(c2, '받기'), undefined);
  assert.match(c2.text, /받을 파일이 없는/);
});

// ---- 받기
const meta = (over = {}) => ({ id: DRIVE_FILE, name: '가상자료1.pdf', mimeType: 'application/pdf', size: '2048', webViewLink: `https://drive.google.com/file/d/${DRIVE_FILE}/view`, ...over });
function downloadCtx({ size = 2048, take = () => ({ ok: true, used: size }), metaOver = {}, body = null, file = {} } = {}) {
  return fakeCtx({
    tools: { tgb_library_file: (a) => ok({ file: { kind: 'document', id: id(1), title: '가상자료1', name: '가상자료1.pdf', size, drive_file_id: DRIVE_FILE, ...file }, ...(a.take ? { take: take(a.take) } : {}) }) },
    drive: (url) => {
      if (url.includes('alt=media') || url.includes('/export')) return new Response(body || new Uint8Array(Math.min(size, 64)), { status: 200 });
      if (url.includes('?fields=')) return json(meta({ size: String(size), ...metaOver }));
      return json({}, 404);
    },
  });
}

test('받기: 상한 바로 아래는 파일로, 바로 위는 링크로(드라이브에서 받지도 않음), 하루 합계를 넘으면 링크', async () => {
  const under = downloadCtx({ size: 10 * 1024 * 1024 });
  const a = await press(under, { action: 'browse.get', data: { id: id(1) } });
  assert.ok(a.document && a.document.bytes instanceof Uint8Array, '파일로 보낸다');
  assert.deepEqual([a.document.name, a.document.mime], ['가상자료1.pdf', 'application/pdf']);
  assert.deepEqual(toolCalls(under, 'tgb_library_file').map((c) => c[2]), [{ id: id(1) }, { id: id(1), take: 10 * 1024 * 1024 }], '합계는 드라이브 실제 크기로 잡는다');
  const order = under.calls.map((c) => c[0] === 'tool' ? 'tool' : c[0] === 'net' ? (c[2].includes('alt=media') ? 'media' : c[2].includes('oauth2') ? 'token' : 'meta') : c[0]);
  assert.ok(order.lastIndexOf('tool') < order.indexOf('media'), '합계를 잡은 뒤에 받는다');

  const over = downloadCtx({ size: 10 * 1024 * 1024 + 1 });
  const b = await press(over, { action: 'browse.get', data: { id: id(1) } });
  assert.equal(b.document, undefined);
  assert.match(b.text, /10 MB보다 커서[\s\S]*본인 구글 로그인/);
  assert.equal(button(b, '드라이브에서 열기').url, `https://drive.google.com/file/d/${DRIVE_FILE}/view`);
  assert.equal(over.calls.some((c) => c[0] === 'net' && c[2].includes('alt=media')), false);
  assert.equal(toolCalls(over, 'tgb_library_file').length, 1, '큰 파일은 합계도 잡지 않는다');

  const day = downloadCtx({ take: () => ({ ok: false, why: 'DAY_LIMIT', used: 31457280 }) });
  const c = await press(day, { action: 'browse.get', data: { id: id(1) } });
  assert.equal(c.document, undefined);
  assert.match(c.text, /오늘 텔레그램으로 받은 파일이 30 MB를 넘었어요/);
  assert.equal(day.calls.some((x) => x[0] === 'net' && x[2].includes('alt=media')), false);
});

test('받기: 구글 문서는 PDF로, 못 바꾸는 종류는 링크, 노트 첨부도 같은 길', async () => {
  const doc = downloadCtx({ metaOver: { mimeType: 'application/vnd.google-apps.document', name: '가상문서', size: undefined }, body: new Uint8Array(500), file: { name: '가상문서' } });
  const a = await press(doc, { action: 'browse.get', data: { id: id(1) } });
  assert.deepEqual([a.document.name, a.document.mime, a.document.bytes.length], ['가상문서.pdf', 'application/pdf', 500]);
  assert.ok(doc.calls.some((c) => c[0] === 'net' && c[2].includes('/export?mimeType=application%2Fpdf')));
  assert.deepEqual(toolCalls(doc, 'tgb_library_file')[1][2], { id: id(1), take: 500 }, 'PDF로 바꾼 크기로 센다');
  const form = downloadCtx({ metaOver: { mimeType: 'application/vnd.google-apps.form' } });
  assert.match((await press(form, { action: 'browse.get', data: { id: id(1) } })).text, /파일로 바꿔 보낼 수 없어요/);
  const att = downloadCtx();
  await press(att, { action: 'browse.get', data: { n: id(7), i: 2 } });
  assert.deepEqual(toolCalls(att, 'tgb_library_file').map((c) => c[2]), [{ note_id: id(7), index: 2 }, { note_id: id(7), index: 2, take: 2048 }]);
});

test('받기: DB가 거절하면 드라이브 열쇠를 읽지 않는다 · 공유 권한을 건드리지 않는다', async () => {
  for (const code of ['NOT_FOUND', 'LOCKED', 'RATE_LIMITED', 'DISCONNECTED', 'UNKNOWN']) {
    const ctx = fakeCtx({ tools: { tgb_library_file: () => ({ ok: false, code }) } });
    const r = await press(ctx, { action: 'browse.get', data: { id: id(1) } });
    assert.equal(r.document, undefined);
    assert.equal(ctx.calls.filter((c) => c[0] === 'service' || c[0] === 'net').length, 0, code + ': 서버 키·드라이브 호출 0건');
  }
  const nofile = fakeCtx({ tools: { tgb_library_file: () => ok({ file: { id: id(1), drive_file_id: null } }) } });
  assert.match((await press(nofile, { action: 'browse.get', data: { id: id(1) } })).text, /받을 파일이 없어요/);
  assert.equal(nofile.calls.filter((c) => c[0] === 'service' || c[0] === 'net').length, 0);
  const good = downloadCtx();
  await press(good, { action: 'browse.get', data: { id: id(1) } });
  const net = good.calls.filter((c) => c[0] === 'net');
  assert.ok(net.every((c) => c[1] === 'GET' || c[2].startsWith('https://oauth2.googleapis.com/token')), '드라이브에는 읽기만');
  assert.ok(net.every((c) => !/permissions/.test(c[2])), '공유 권한 주소를 부르지 않는다');
  assert.ok(net.filter((c) => c[2].includes('googleapis.com/drive')).every((c) => c[2].includes(DRIVE_FILE)), 'DB가 준 파일 번호만 묻는다');
  const notConnected = fakeCtx({ tools: { tgb_library_file: () => ok({ file: { id: id(1), drive_file_id: DRIVE_FILE } }) }, service: (path) => json(path.includes('public_policy_drive_config') ? [{ google_client_id: 'client-id-0001', google_client_secret: 'secret' }] : []) });
  assert.match((await press(notConnected, { action: 'browse.get', data: { id: id(1) } })).text, /드라이브 연결이 필요해요/);
});

// ---- 노트
test('노트목록: 폴더와 최근 노트, 폴더 안, 넘기기', async () => {
  const notes = Array.from({ length: 11 }, (_, i) => ({ type: 'note', id: id(100 + i), title: `가상노트${i + 1}`, folder: '가상노트폴더', date: '2026-12-11', length: 10, files: i === 0 ? 2 : 0 }));
  const here = { id: id(70), name: '가상노트폴더', parent_id: null, path: '가상노트폴더' };
  const ctx = fakeCtx({ tools: {
    tgb_note_folders: () => ok({ rows: [{ type: 'folder', id: id(70), name: '가상노트폴더', folders: 1, notes: 11 }], total: 1 }),
    tgb_notes_list: (a) => (a.folder_id ? listTool([{ type: 'folder', id: id(71), name: '가상노트하위', folders: 0, notes: 0 }, ...notes], here)(a) : listTool(notes)(a)),
  } });
  const home = await run(ctx, '노트목록');
  assert.match(home.text, /^노트 폴더 1개\n가\. 📁 가상노트폴더 — 폴더 1 · 노트 11\n\n최근 노트 \(11개 · 1\/2쪽\)\n1\. 가상노트1 \(가상노트폴더\) · 12\/11/);
  assert.deepEqual(flat(home).map((b) => b.label), ['가', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '다음']);
  const before = toolCalls(ctx).length;
  const next = await press(ctx, button(home, '다음'));
  assert.match(next.text, /^최근 노트 \(11개 · 2\/2쪽\)\n1\. 가상노트11/);
  assert.equal(toolCalls(ctx).length, before, '넘기기는 DB를 부르지 않는다');
  const inside = await press(ctx, button(home, '가'));
  assert.match(inside.text, /^노트 › 가상노트폴더 \(12개 · 1\/2쪽\)\n1\. 📁 가상노트하위 — 폴더 0 · 노트 0\n2\. 가상노트1 \(가상노트폴더\) · 12\/11 · 첨부 2/);
  assert.equal(button(inside, '위로').action, 'browse.notesHome');
  const locked = fakeCtx({ tools: { tgb_notes_list: () => ({ ok: false, code: 'LOCKED' }) } });
  assert.match((await run(locked, '노트목록', { title: '잠근폴더' })).text, /잠겨 있어요/);
});

test('열기: 글을 나눠 [이어 보기], 못 보이는 것의 자리와 개수를 꼭 알린다, 첨부는 [받기]', async () => {
  const note = (page) => ({ found: 1, note: { id: id(200), title: '가상회의 준비', folder: '가상노트폴더', date: '2026-12-22', version: 'v1', text: page === 1 ? '첫 쪽 글' : '둘째 쪽 글', page, pages: 2, length: 3500,
    blocks: { table: 1, image: 3 }, attachments: [{ index: 0, name: '첨부1.pdf', size: 1234, has_file: true }, { index: 1, name: '번호없음.txt', size: null, has_file: false }], attachment_count: 2 } });
  const ctx = fakeCtx({ tools: { tgb_note_open: (a) => ok(note(a.page)) } });
  const r = await run(ctx, '열기', { title: '가상회의 준비' });
  assert.equal(r.text, '가상회의 준비\n가상노트폴더 · 12/22 · 1/2쪽\n\n첫 쪽 글\n\n※ 글자로 다 보이지 않는 것: 표 1개 · 사진 3장. 모양은 앱에서 열어야 보여요.\n첨부 2개: 1) 첨부1.pdf 1 KB 2) 번호없음.txt');
  assert.deepEqual(flat(r).map((b) => b.label), ['이어 보기', '앱에서 열기', '받기 1']);
  assert.deepEqual(button(r, '받기 1').data, { n: id(200), i: 0 });
  assert.equal(button(r, '앱에서 열기').url, `https://app.test/app/?view=basket&note=${id(200)}`);
  const more = await press(ctx, button(r, '이어 보기'));
  assert.match(more.text, /2\/2쪽\n\n둘째 쪽 글\n\n※ 글자로 다 보이지 않는 것/);
  assert.equal(button(more, '이어 보기'), undefined);
  assert.equal(missingLine({}), '');
  assert.equal(missingLine({ table: 2, file: 1, record_embed: 1, calendar: 1 }), '※ 글자로 다 보이지 않는 것: 표 2개 · 파일 1개 · 넣은 기록 1개 · 달력 1개. 모양은 앱에서 열어야 보여요.');
  assert.match((await run(ctx, '열기')).text, /제목을 함께/);
  const many = fakeCtx({ tools: { tgb_note_open: () => ok({ found: 2, choices: [{ id: id(201), title: '가상회의 준비', folder: null, date: '2026-12-23' }, { id: id(200), title: '가상회의 준비', folder: '가상노트폴더', date: '2026-12-22' }] }) } });
  const m = await run(many, '열기', { title: '가상회의 준비' });
  assert.match(m.text, /노트가 2개예요[\s\S]*1\. 가상회의 준비 · 12\/23\n2\. 가상회의 준비 \(가상노트폴더\) · 12\/22/);
  assert.deepEqual(flat(m).map((b) => b.data.id), [id(201), id(200)]);
  const locked = fakeCtx({ tools: { tgb_note_open: () => ({ ok: false, code: 'LOCKED' }) } });
  assert.match((await press(locked, { action: 'browse.note', data: { id: id(200), p: 1 } })).text, /잠겨 있어요/);
});

// ---- 올리기
const tgFile = (n, over = {}) => ({ fileId: `telegramfile_${String(n).padStart(4, '0')}`, name: `가상파일${n}.pdf`, mime: 'application/pdf', size: 1000, kind: 'document', ...over });
function uploadCtx({ add = null, driveOk = true, incomingOver = {}, attach = null } = {}) {
  let made = 0;
  const docs = [];
  const ctx = fakeCtx({
    incoming: { telegramfile_0001: { bytes: new Uint8Array(1000) }, telegramfile_0002: { bytes: new Uint8Array(1000) }, telegramfile_0003: { bytes: new Uint8Array(1000) }, ...incomingOver },
    attach,
    tools: {
      tgb_library_list: (a) => ok({ found: 1, folder: { id: a.folder_id || id(60), name: '회의자료', parent_id: null, path: '회의자료' }, rows: [], total: 0, page: 1, pages: 1 }),
      tgb_library_file_add: (a) => {
        if (add) { const r = add(a, docs); if (r) return r; }
        if (a.plan) return ok({ plan: true, folder: a.folder_id ? { id: a.folder_id, path: '회의자료', drive_folder_id: 'drivefolder_pair001' } : null, names: a.names, size_limit: 8388608 });
        docs.push(a);
        return ok({ plan: false, again: false, document: { id: id(300 + docs.length), title: a.title || a.name, name: a.name, drive_file_id: a.file_id, folder_id: a.folder_id || null, version: 'v1' } });
      },
      web2_note_create: (a) => ok({ kind: 'note', id: id(400), version: 'n1', action: 'create', title: a.title }),
    },
    drive: (url, init) => {
      if (url.startsWith('https://www.googleapis.com/upload/drive/v3/files')) return driveOk ? json({ id: `driveupload_${String(++made).padStart(6, '0')}`, webViewLink: 'https://drive.google.com/file/d/x/view' }) : json({}, 500);
      if (init.method === 'DELETE' || init.method === 'PATCH') return json({});
      return json({}, 404);
    },
  });
  ctx.docs = docs;
  return ctx;
}
const writes = (ctx) => ctx.calls.filter((c) => (c[0] === 'tool' && c[1] !== 'tgb_library_list') || c[0] === 'file' || c[0] === 'service' || c[0] === 'net' || c[0] === 'attach');

test('올리기: 설명 없는 파일은 넣을 곳을 묻고, 고르기 전에는 번호만 맡긴다(받기·저장 0건)', async () => {
  const ctx = uploadCtx();
  const ask = await press(ctx, { action: 'browse.files', data: { input: { files: [tgFile(1), tgFile(2), tgFile(3, { kind: 'photo', name: '사진.jpg', mime: 'image/jpeg' })] } } });
  assert.match(ask.text, /^파일 3개를 어디에 넣을까요\? 고르기 전에는 저장하지 않아요/);
  assert.match(ask.text, /파일로 보내기/);
  assert.deepEqual(flat(ask).map((b) => b.label), ['자료실', '폴더 고르기', '노트에 붙이기', '버리기']);
  assert.equal(writes(ctx).length, 0, '고르기 전: 도구·텔레그램 파일 받기·드라이브·서버 키 0건');
  const kept = [...ctx.heldMap.values()][0];
  assert.deepEqual(Object.keys(kept.files[0]).sort(), ['fileId', 'kind', 'mime', 'name', 'size'], '맡기는 것은 번호·이름·크기뿐(바이트 없음)');
  for (const b of flat(ask)) assert.deepEqual(Object.keys(b.data).sort(), ['h', 'to'], '단추에는 맡긴 번호만');
  const drop = await press(ctx, button(ask, '버리기'));
  assert.match(drop.text, /버렸어요/);
  assert.equal(writes(ctx).length, 0);
  assert.equal(ctx.heldMap.size, 0, '버리면 맡긴 것도 지운다');
  assert.match((await press(ctx, button(ask, '자료실'))).text, /맡아 둔 파일이 없어요/);
});

test('올리기: 자료실에 여러 개 — 문지기 먼저, 계획은 한 번, 하나 실패하면 하나씩 알린다', async () => {
  const ctx = uploadCtx({ incomingOver: { telegramfile_0002: undefined } });
  const ask = await press(ctx, { action: 'browse.files', data: { input: { files: [tgFile(1), tgFile(2), tgFile(3)] } } });
  const done = await press(ctx, button(ask, '자료실'));
  assert.equal(done.text, '자료실 · 3개 중 2개 올림 · 1개는 텔레그램에서 받지 못했어요');
  assert.equal(button(done, '앱에서 열기').url, 'https://app.test/app/?view=library');
  assert.deepEqual(ctx.docs.map((d) => [d.name, d.size, d.mime, d.folder_id]), [['가상파일1.pdf', 1000, 'application/pdf', undefined], ['가상파일3.pdf', 1000, 'application/pdf', undefined]]);
  const adds = toolCalls(ctx, 'tgb_library_file_add').map((c) => Boolean(c[2].plan));
  assert.deepEqual(adds, [true, false, false], '계획(문지기) 한 번 + 파일마다 저장 한 번');
  const first = ctx.calls.findIndex((c) => c[0] === 'tool' && c[1] === 'tgb_library_file_add');
  assert.ok(ctx.calls.findIndex((c) => c[0] === 'service') > first && ctx.calls.findIndex((c) => c[0] === 'file') > first, '문지기를 지난 뒤에만 서버 키·텔레그램 파일');
  assert.ok(ctx.calls.filter((c) => c[0] === 'file').every((c) => c[2] === 8 * 1024 * 1024), '8 MB까지만 받는다');
  assert.equal(ctx.calls.filter((c) => c[0] === 'net' && c[2].includes('oauth2')).length, 1, '드라이브 열쇠는 요청마다 한 번');
  const again = await press(ctx, button(ask, '자료실'));
  assert.match(again.text, /맡아 둔 파일이 없어요/, '두 번 눌러도 한 번만');
  assert.equal(ctx.docs.length, 2);
});

test('올리기: 문지기가 거절하면 아무것도 받지 않는다 · 너무 큰 파일 · 드라이브 실패', async () => {
  const refused = uploadCtx({ add: (a) => (a.plan ? { ok: false, code: 'RATE_LIMITED' } : null) });
  const r = await files.saveToLibrary(refused, { file: tgFile(1) });
  assert.deepEqual(r, { ok: false, code: 'RATE_LIMITED' });
  assert.equal(refused.calls.filter((c) => c[0] !== 'tool').length, 0);
  const big = uploadCtx();
  assert.deepEqual(await files.saveToLibrary(big, { file: tgFile(1, { size: 8 * 1024 * 1024 + 1 }) }), { ok: false, code: 'TOO_LARGE' });
  assert.equal(big.calls.length, 0, '크기를 알면 문지기도 부르지 않는다');
  const ask = await press(big, { action: 'browse.files', data: { input: { files: [tgFile(1, { size: 9 * 1024 * 1024 })] } } });
  assert.match(ask.text, /1개는 8 MB보다 커서 받지 않아요\. 앱에서 올려 주세요/);
  assert.equal(ask.buttons, undefined);
  const drive = uploadCtx({ driveOk: false });
  assert.deepEqual(await files.saveToLibrary(drive, { file: tgFile(1) }), { ok: false, code: 'DRIVE_FAILED' });
  assert.equal(drive.docs.length, 0);
  const noLibrary = uploadCtx();
  noLibrary.serviceFetch = async (path) => json(path.includes('app_drive_settings') ? [{}] : path.includes('app_drive_connections') ? [{ google_refresh_token: 'refresh' }] : [{ google_client_id: 'client-id-0001', google_client_secret: 'secret' }]);
  assert.deepEqual(await files.saveToLibrary(noLibrary, { file: tgFile(1) }), { ok: false, code: 'DRIVE_NOT_READY' });
});

test('올리기: DB가 분명히 거절하면 방금 올린 드라이브 파일을 지우고, 결과를 모르면 지우지 않는다', async () => {
  const refused = uploadCtx({ add: (a) => (a.plan ? null : { ok: false, code: 'NOT_FOUND' }) });
  assert.deepEqual(await files.saveToLibrary(refused, { file: tgFile(1) }), { ok: false, code: 'NOT_FOUND' });
  assert.deepEqual(refused.calls.filter((c) => c[0] === 'net' && c[1] === 'DELETE').map((c) => c[2]), ['https://www.googleapis.com/drive/v3/files/driveupload_000001'], '이번에 올린 그 파일만');
  const unknown = uploadCtx({ add: (a) => (a.plan ? null : { ok: false, code: 'UNKNOWN' }) });
  assert.deepEqual(await files.saveToLibrary(unknown, { file: tgFile(1) }), { ok: false, code: 'UNKNOWN' });
  assert.equal(unknown.calls.filter((c) => c[0] === 'net' && c[1] === 'DELETE').length, 0);
  assert.equal(await files.discardDriveFile(unknown, 'driveother_00000001'), false, '남의 파일 번호는 지우지 않는다');
});

test('올리기: 같은 이름이면 DB가 붙인 번호를 드라이브 이름에도 맞추고 알린다 · 사진 이름', async () => {
  const ctx = uploadCtx({ add: (a) => (a.plan ? null : ok({ plan: false, again: false, document: { id: id(301), title: '가상파일1 (2)', name: '가상파일1 (2).pdf', drive_file_id: a.file_id, folder_id: a.folder_id, version: 'v1' } })) });
  const r = await run(ctx, '폴더', { title: '회의자료', files: [tgFile(1)] });
  assert.equal(r.text, '자료실 › 회의자료 · 1개 올림\n같은 이름이 있어 번호를 붙였어요: 가상파일1 (2).pdf');
  const patch = ctx.calls.find((c) => c[0] === 'net' && c[1] === 'PATCH');
  assert.equal(patch[2], 'https://www.googleapis.com/drive/v3/files/driveupload_000001?fields=id');
  assert.deepEqual(toolCalls(ctx, 'tgb_library_file_add').map((c) => c[2].folder_id), [id(60), id(60)], '고른 폴더에');
  assert.equal(button(r, '앱에서 열기').url, `https://app.test/app/?view=library&folder=${id(60)}&rec=${id(301)}`);
  assert.equal(files.uploadName(ctx, { kind: 'photo', name: '사진.jpg', mime: 'image/jpeg' }), '사진 2026-12-24 0935.jpg');
  assert.equal(files.uploadName(ctx, { kind: 'document', name: ' 가상/자료.hwp ' }), '가상 자료.hwp');
  assert.equal(files.uploadName(ctx, { fileId: 'x' }, { name: 'file_7.png', mime: 'image/png' }), '사진 2026-12-24 0935.png');
});

test('올리기: 폴더 이름이 여럿이면 저장하지 않고 고르기 · [폴더 고르기]는 이름을 물은 뒤 넣는다', async () => {
  const ctx = uploadCtx();
  ctx.tool = async (name, args) => { ctx.calls.push(['tool', name, args]); if (name === 'tgb_library_list' && args.name) return ok({ found: 2, choices: [{ id: id(61), path: '가상폴더 › 회의자료' }, { id: id(62), path: '빈폴더 › 회의자료' }] }); return { ok: false, code: 'NOT_READY' }; };
  const pick = await run(ctx, '폴더', { title: '회의자료', files: [tgFile(1)] });
  assert.match(pick.text, /폴더가 2개예요\. 어디에 넣을까요\? 고르기 전에는 저장하지 않아요/);
  assert.deepEqual(flat(pick).map((b) => [b.action, b.data.to, b.data.f]), [['browse.up', 'folder', id(61)], ['browse.up', 'folder', id(62)]]);
  assert.equal(writes(ctx).length, 0);
  const ctx2 = uploadCtx();
  const ask = await press(ctx2, { action: 'browse.files', data: { input: { files: [tgFile(1)] } } });
  const name = await press(ctx2, button(ask, '폴더 고르기'));
  assert.deepEqual([name.text, name.expect.action, Object.keys(name.expect.data)], ['넣을 폴더 이름을 쓰세요.', 'browse.upName', ['h']]);
  assert.equal(writes(ctx2).length, 0);
  const done = await feature.actions['browse.upName'](ctx2, { ...name.expect.data, input: { raw: '회의자료', title: '', files: [] } });
  assert.equal(done.text, '자료실 › 회의자료 · 1개 올림');
  assert.equal(ctx2.docs.length, 1);
});

test('올리기: 노트에 붙이기는 기존 첨부 길을 쓴다(판을 이어 가며)', async () => {
  const versions = [];
  const ctx = uploadCtx({ attach: (a) => { versions.push(a.base_version); return ok({ kind: 'note', id: a.id, version: 'n' + (versions.length + 1), action: 'attach', file: { drive_file_id: 'driveattach_0000' + versions.length, file_name: a.file_name } }); } });
  const ask = await press(ctx, { action: 'browse.files', data: { input: { files: [tgFile(1), tgFile(2)] } } });
  const done = await press(ctx, button(ask, '노트에 붙이기'));
  assert.equal(done.text, '노트 만들었어요 · 가상파일1 · 파일 2개 올림');
  assert.deepEqual(versions, ['n1', 'n2']);
  const attach = ctx.calls.filter((c) => c[0] === 'attach');
  assert.deepEqual(attach.map((c) => [c[1], c[2].kind, c[2].id, c[2].file_name, c[2].mime_type]), [['web2_attach_file', 'note', id(400), '가상파일1.pdf', 'application/pdf'], ['web2_attach_file', 'note', id(400), '가상파일2.pdf', 'application/pdf']]);
  assert.equal(ctx.calls.filter((c) => c[0] === 'service' || c[0] === 'net').length, 0, '이 길은 files.mjs가 드라이브 열쇠를 읽지 않는다(첨부 함수가 한다)');
  const one = await files.attachToRecord(ctx, { kind: 'note', id: id(400), baseVersion: 'n3', file: { fileId: 'telegramfile_0001', kind: 'photo' } });
  assert.deepEqual([one.ok, one.attachment.name, one.attachment.fileId, one.version], [true, '사진 2026-12-24 0935.jpg', 'driveattach_00003', 'n4']);
  const noAttach = uploadCtx();
  assert.deepEqual(await files.attachToRecord(noAttach, { kind: 'note', id: id(400), baseVersion: 'n1', file: tgFile(1) }), { ok: false, code: 'NOT_READY' });
  assert.deepEqual(await files.attachToRecord(ctx, { kind: 'org_record', id: id(400), baseVersion: 'n1', file: tgFile(1) }), { ok: false, code: 'BAD_INPUT' });
});

test('saveMany: 차례로 하나씩, 앞 결과를 넘기고, 던져도 멈추지 않는다', async () => {
  const seen = [];
  const r = await files.saveMany({}, ['a', 'b', 'c'], async (f, i, prev) => { seen.push([f, i, prev && prev.ok]); if (f === 'b') throw new Error('x'); return f === 'c' ? { ok: false, code: 'TOO_LARGE' } : { ok: true }; });
  assert.deepEqual(seen, [['a', 0, null], ['b', 1, true], ['c', 2, false]]);
  assert.deepEqual([r.ok, r.failed, r.text], [1, 2, '3개 중 1개 올림 · 1개는 확인 못 했어요 · 1개는 너무 커요']);
  assert.equal((await files.saveMany({}, [], async () => ({ ok: true }))).text, '올릴 파일이 없어요');
  assert.deepEqual(files.FILE_LIMITS, { upload: 8 * 1024 * 1024, download: 10 * 1024 * 1024, downloadDay: 30 * 1024 * 1024 });
});

test('정적: 로그 없음, 토큰·텔레그램 주소 없음, 공유 권한 주소 없음, 기록 표를 서버 키로 읽지 않음, AI 없음', async () => {
  for (const path of ['../supabase/functions/_shared/tg-bot/files.mjs', '../supabase/functions/_shared/tg-bot/features/browse.mjs']) {
    const src = await readFile(new URL(path, import.meta.url), 'utf8');
    const code = src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    assert.doesNotMatch(code, /console\.|Deno\.env|process\.env/, path + ': 로그·환경값 직접 읽기 없음');
    assert.doesNotMatch(code, /api\.telegram\.org|botToken|bot\$\{/, path + ': 텔레그램 주소·토큰 없음');
    assert.doesNotMatch(code, /permissions|supportsAllDrives|anyoneWithLink/, path + ': 공유 권한을 읽거나 바꾸지 않음');
    assert.doesNotMatch(code, /openai|anthropic|ai-assist/i, path + ': AI 호출 없음');
    assert.doesNotMatch(code, /service_role|SERVICE_ROLE/, path + ': 서버 키를 직접 쥐지 않음');
    const tables = [...code.matchAll(/\/rest\/v1\/|`(app_[a-z_]+)\?|'(app_[a-z_]+)\?/g)].map((m) => m[1] || m[2]).filter(Boolean);
    for (const t of tables) assert.ok(['app_drive_settings'].includes(t), path + ': 서버 키로 읽는 표는 드라이브 설정뿐 — ' + t);
    assert.doesNotMatch(code, /app_documents|app_notes|app_library_folders/, path + ': 기록 표 이름이 없다(도구로만 읽는다)');
  }
  const filesSrc = await readFile(new URL('../supabase/functions/_shared/tg-bot/files.mjs', import.meta.url), 'utf8');
  assert.match(filesSrc, /if \(!proof \|\| !PROOFS\.has\(proof\)\) return fail\('NOT_ALLOWED'\)/, '드라이브 열쇠는 문지기 표식이 있을 때만');
});
