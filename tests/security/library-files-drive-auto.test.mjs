import nodeTest from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createDriveAuto, planAuto, planFolders, planFollow, planRecordings, topReport, topFolderSkip, FOLLOW_QUIET_MS, parseAutoRequest, registeredIds, appFolderIdsFrom, skipFolder, AUTO_NOTE, EVENT_FOLDER_NAME, FRESH_MS, RECENT_MS, ADD_MAX, FOLDER_MAKE_MAX, WALK_MS,
} from '../../supabase/functions/library-files/drive-auto.mjs';
import { skipReason } from '../../supabase/functions/library-files/drive-skip.mjs';
import { EVENT_ATTACH_FOLDER } from '../../supabase/functions/_shared/event-attach-file.ts';
import { fakeKnown, fakeSpots } from '../helpers/auto-asks-fake.mjs';

// S70-73 LIB-드라이브자동등록: 드라이브 'WORK ON+ › 자료실' 나무 안 새 파일 → 자료 등록. 네트워크·DB 없음(가짜 드라이브·가짜 표).
const id = s => (s + '____________').slice(0, 12);
const F = 'application/vnd.google-apps.folder';
const NOW = Date.parse('2026-11-26T09:00:00Z');
const OLD = '2026-11-20T00:00:00Z';
const M1 = 'a'.repeat(32), M2 = 'b'.repeat(32), M3 = 'c'.repeat(32);
const file = (key, name, parent, over = {}) => ({ id: id(key), name, mimeType: 'application/pdf', size: '100', md5Checksum: M1, createdTime: OLD, parents: [parent], ownedByMe: true, ...over });
const folder = (key, name, parent, over = {}) => ({ id: id(key), name, mimeType: F, parents: [parent], ownedByMe: true, ...over });
const LIB = id('lib'), ROOT = id('root'), OUT = id('outside');

// 요청 #4954 11: 모든 판을 옛 길(자료·노트·연결 줄 전부 읽기)과 새 길(본 파일만 DB 함수에 묻기) 둘 다로 돌린다.
// 새 길에서는 자료·노트·연결 줄을 통째로 읽으면(range) 실패한다. 두 길의 run() 답이 같은지도 견준다. 진짜 DB 함수와의 대조는 tests/auth-handoff/library-auto-asks-db.test.mjs.
let LESS = false, RESULTS = null;
const FULL_READS = ['app_documents', 'app_notes', 'app_library_folder_items'];
const test = (name, fn) => nodeTest(name, async t => {
  const seen = [];
  for (LESS of [false, true]) {
    RESULTS = [];
    await t.test(LESS ? '새 길(본 파일만 묻기)' : '옛 길(전부 읽기)', fn);
    seen.push(RESULTS);
  }
  LESS = false;
  assert.deepEqual(seen[1], seen[0], '두 길의 답이 같다');
});
// 가짜 supabase(표 이름 → 행 배열). select·eq·order·range·maybeSingle·not·in·insert·update·delete + rpc(app_library_folder_set_drive)만.
function fakeClient(tables, { failInsert = false, failRead = [] } = {}) {
  const calls = [];
  // 읽은 양 세기(요청 #4954 11): 표·함수마다 줄 수와 JSON 바이트.
  const count = (name, data) => { const c = ((tables.__read ||= {})[name] ||= { rows: 0, bytes: 0 }); c.rows += data.length; c.bytes += Buffer.byteLength(JSON.stringify(data)); };
  // DB 함수 app_library_folder_set_drive 흉내: 휴지통 아닌 내 폴더, 지금 값 = p_expect, 같은 작업공간 다른 폴더(휴지통 포함)가 짝이면 taken.
  async function rpc(fn, a) {
    calls.push({ name: fn, op: 'rpc' });
    // 작업공간 잠금(드라이브 맞추기와 같은 함수): tables.__lease = 지금 잡은 쪽. tables.__noLock이면 함수가 아직 없음.
    if (fn === 'app_library_mirror_lock') {
      if (tables.__noLock) return { data: null, error: { code: 'PGRST202' } };
      if (a.p_release) { if (tables.__lease === a.p_holder) tables.__lease = null; return { data: true, error: null }; }
      if (tables.__lease && tables.__lease !== a.p_holder) return { data: false, error: null };
      tables.__lease = a.p_holder; return { data: true, error: null };
    }
    // 요청 #4954 11: 새 읽기 함수 둘. 옛 길(LESS 아님)·tables.__noAsk면 함수가 아직 없음(PGRST202). 표 읽기 실패(failRead)는 함수도 실패.
    if (fn === 'app_library_auto_spots' || fn === 'app_library_auto_known') {
      if (!LESS || tables.__noAsk) return { data: null, error: { code: 'PGRST202' } };
      const reads = fn === 'app_library_auto_spots' ? ['app_library_folder_items'] : ['app_documents', 'app_notes'];
      if (reads.some(x => failRead.includes(x))) return { data: null, error: { code: '42703' } };
      (tables.__asks ||= []).push({ fn, n: fn === 'app_library_auto_spots' ? Object.keys(a.p_spots).length : a.p_file_ids.length });
      const data = fn === 'app_library_auto_spots' ? fakeSpots(tables, a) : fakeKnown(tables, a);
      if (tables.__badAsk === fn) data.asked += 1; // 보낸 수와 받은 수가 다른 답
      count(fn, [data]);
      return { data, error: null };
    }
    // LIBTWO: 업무 자료 휴지통 폴더의 짝 id(tables.__noTrashed면 함수가 아직 없음).
    if (fn === 'app_library_trashed_drive_folders') {
      if (tables.__noTrashed) return { data: null, error: { code: 'PGRST202' } };
      return { data: (tables.app_library_folders || []).filter(f => f.workspace_id === a.p_workspace && f.deleted_at && f.drive_folder_id).map(f => ({ id: f.id, drive_folder_id: f.drive_folder_id })), error: null };
    }
    if (fn !== 'app_library_folder_set_drive') throw new Error('unexpected rpc ' + fn);
    const f = (tables.app_library_folders || []).find(r => r.id === a.p_id && !r.deleted_at);
    if (!f) return { data: null, error: { code: '42501' } };
    if ((f.drive_folder_id ?? null) !== a.p_expect) return { data: { ok: false }, error: null };
    if (tables.app_library_folders.some(o => o.workspace_id === f.workspace_id && o.drive_folder_id === a.p_drive && o.id !== f.id)) return { data: { ok: false, taken: true }, error: null };
    f.drive_folder_id = a.p_drive;
    return { data: { ok: true, id: f.id, drive_folder_id: a.p_drive }, error: null };
  }
  function from(name) {
    const t = (tables[name] ||= []);
    let filters = [], op = 'select', payload = null, wantRows = false;
    const rows = () => t.filter(r => filters.every(f => f(r)));
    const b = {
      select() { if (op !== 'select') wantRows = true; return b; },
      eq(k, v) { filters.push(r => r[k] === v); return b; },
      in(k, vs) { filters.push(r => vs.includes(r[k])); return b; },
      not(k, _is, _v) { filters.push(r => r[k] != null); return b; },
      lt(k, v) { filters.push(r => r[k] != null && String(r[k]) < String(v)); return b; },
      order() { return b; },
      async range(a, z) { if (LESS && !tables.__noAsk && FULL_READS.includes(name)) throw new Error('새 길은 ' + name + '을 통째로 읽지 않는다'); if (failRead.includes(name)) return { data: null, error: { code: '42703' } }; const data = rows().slice(a, z + 1).map(r => ({ ...r })); count(name, data); return { data, error: null }; }, // 읽은 줄은 사본(진짜 DB처럼 — 읽은 뒤의 변경이 읽은 값에 비치지 않는다)
      async maybeSingle() { return { data: rows()[0] || null, error: null }; },
      insert(v) { op = 'insert'; payload = Array.isArray(v) ? v : [v]; return b; },
      update(v) { op = 'update'; payload = v; return b; },
      delete() { op = 'delete'; return b; },
      then(res, rej) {
        try {
          if (op === 'insert') {
            calls.push({ name, op, n: payload.length });
            if (failInsert && name === 'app_documents') return Promise.resolve({ data: null, error: { code: 'x' } }).then(res, rej);
            if (name === 'app_documents' && payload.some(r => r.file_name === tables.__badRow)) return Promise.resolve({ data: null, error: { code: '23514' } }).then(res, rej);
            const made = payload.map((r, i) => ({ id: r.id || `${name}-${t.length + i + 1}`, ...r }));
            t.push(...made);
            if (name === 'app_documents' && tables.__receive) for (const d of made) (tables.app_library_folder_items ||= []).push({ document_id: d.id, folder_id: tables.__receive, workspace_id: d.workspace_id });
            return Promise.resolve({ data: wantRows ? made : null, error: null }).then(res, rej);
          }
          if (op === 'delete') {
            if (typeof tables.__onUpdate === 'function') tables.__onUpdate(name);
            const hit = rows();
            if (name === 'app_library_folders') for (const r of hit) r.deleted_at = 'now'; // 자료실 폴더 지우기 = 휴지통(트리거)
            else for (const r of hit) t.splice(t.indexOf(r), 1); // 연결 줄 지우기 = 줄 없앰(폴더 밖)
            calls.push({ name, op, n: hit.length });
            return Promise.resolve({ data: wantRows ? hit : null, error: null }).then(res, rej);
          }
          if (op === 'update') {
            if (typeof tables.__onUpdate === 'function') tables.__onUpdate(name);
            const hit = rows();
            for (const r of hit) Object.assign(r, payload);
            calls.push({ name, op, n: hit.length });
            return Promise.resolve({ data: wantRows ? hit : null, error: null }).then(res, rej);
          }
          return Promise.resolve({ data: rows(), error: null }).then(res, rej);
        } catch (e) { return Promise.reject(e).then(res, rej); }
      },
    };
    return b;
  }
  return { from, rpc, calls };
}
// 가짜 드라이브: 목록(q의 'x' in parents)·파일 하나·tokeninfo.
function fakeDrive(driveFiles, { scope = 'https://www.googleapis.com/auth/drive', extra = {} } = {}) {
  const seen = [], bad = [];
  const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
  const fetch = async (url, init = {}) => {
    const s = String(url);
    seen.push(s);
    // LIBTWO: 드라이브 고치기는 새 짝 폴더의 '맞춘 모양' 표식(won_n·won_p) 붙이기뿐.
    if (init.method === 'PATCH') {
      const body = JSON.parse(init.body), f = driveFiles.find(x => x.id === decodeURIComponent(s.match(/\/files\/([^?]+)/)[1]));
      if (Object.keys(body).join() !== 'appProperties' || Object.keys(body.appProperties).some(k => !['won_n', 'won_p'].includes(k)) || f?.mimeType !== F) bad.push(s);
      f.appProperties = { ...(f.appProperties || {}), ...body.appProperties };
      return json({ id: f.id });
    }
    if (init.method === 'DELETE' || (init.method === 'POST' && !s.includes('tokeninfo'))) bad.push(s);
    if (s.startsWith('https://oauth2.googleapis.com/tokeninfo')) return json({ scope });
    if (s.startsWith('https://www.googleapis.com/drive/v3/files?')) {
      const q = new URL(s).searchParams.get('q');
      const want = /mimeType = /.test(q) ? f => f.mimeType === F : /mimeType != /.test(q) ? f => f.mimeType !== F : () => true;
      return json({ files: driveFiles.filter(f => f.trashed !== true && want(f) && (f.parents || []).some(p => q.includes(`'${p}' in parents`))) });
    }
    const m = s.match(/\/files\/([^?]+)\?fields=/);
    if (m) { const fid = decodeURIComponent(m[1]); const f = driveFiles.find(x => x.id === fid) || extra[fid]; return f ? json(f) : json({}, 404); }
    throw new Error('unexpected ' + s);
  };
  return { fetch, seen, bad };
}

function world(over = {}) {
  const driveFiles = [
    folder('lib', 'WORK ON+ 자료실', ROOT),
    folder('edu', '교육', LIB), folder('sub', '강의', id('edu')), folder('free', '드라이브에서 만든 폴더', LIB),
    folder('wait', '정리 대기', LIB), folder('task', '할 일 첨부', LIB), folder('event', EVENT_FOLDER_NAME, LIB), folder('mark', '아무 이름', LIB, { appProperties: { kptu_backup: '1' } }),
    folder('outside', '바깥 폴더', ROOT), folder('keyb', '폰 키 백업', LIB),
    file('keybf', '메모.txt', id('keyb'), { mimeType: 'text/plain', md5Checksum: '0'.repeat(32), size: '10' }),
    file('new1', '강의안.pdf', id('sub'), { md5Checksum: M2, size: '200' }),
    file('top1', '맨 위 파일.hwp', LIB, { md5Checksum: M3, size: '300' }),
    file('free1', '새 폴더 파일.pdf', id('free'), { md5Checksum: 'd'.repeat(32), size: '400' }),
    file('reg', '이미 있음.pdf', id('edu'), { md5Checksum: M1, size: '100' }),
    file('copy', '이미 있음 사본.pdf', id('edu'), { md5Checksum: M1, size: '100' }),
    file('waitf', '대기.pdf', id('wait'), { md5Checksum: 'e'.repeat(32), size: '1' }),
    file('taskf', '첨부.pdf', id('task'), { md5Checksum: 'f'.repeat(32), size: '2' }),
    file('evf', '일정 사진.jpg', id('event'), { mimeType: 'image/jpeg', md5Checksum: '1'.repeat(32), size: '3' }),
    file('markf', '백업.json', id('mark'), { mimeType: 'application/json', md5Checksum: '2'.repeat(32), size: '4' }),
    file('key', 'server.pem', LIB, { md5Checksum: '3'.repeat(32), size: '5' }),
    file('pw', '비밀번호 모음.xlsx', LIB, { md5Checksum: '4'.repeat(32), size: '6' }),
    file('tmp', 'Web2 글자 읽기 임시', LIB, { mimeType: 'application/vnd.google-apps.document', size: undefined, md5Checksum: undefined, appProperties: { web2_text_tmp: '1' } }),
    file('ops', 'Web2 요청함', LIB, { mimeType: 'application/vnd.google-apps.spreadsheet', size: undefined, md5Checksum: undefined }),
    file('short', '바로가기', LIB, { mimeType: 'application/vnd.google-apps.shortcut', size: undefined, md5Checksum: undefined }),
    file('zero', '빈 파일.txt', LIB, { mimeType: 'text/plain', size: '0', md5Checksum: undefined }),
    file('gdoc', '회의 메모', id('edu'), { mimeType: 'application/vnd.google-apps.document', size: undefined, md5Checksum: undefined }),
    file('others', '남이 올림.pdf', LIB, { ownedByMe: false, md5Checksum: '5'.repeat(32), size: '7' }),
    file('recent', '방금 올리는 중.pdf', LIB, { appProperties: { won_up: '1' }, createdTime: new Date(NOW - 60000).toISOString(), md5Checksum: '6'.repeat(32), size: '8' }),
    file('outf', '바깥 파일.pdf', OUT, { md5Checksum: '7'.repeat(32), size: '9' }),
    ...(over.driveFiles || []),
  ];
  const tables = {
    app_drive_settings: [{ workspace_id: 'w1', library_folder_id: LIB, root_folder_id: ROOT, basket_folder_id: id('basket'), meetings_folder_id: null }],
    app_documents: [{ id: 'd-reg', workspace_id: 'w1', file_id: id('reg'), file_size: 100, mime_type: 'application/pdf', previous_files: [] }, ...(over.docs || [])],
    app_library_folders: [
      { id: 'af-edu', workspace_id: 'w1', drive_folder_id: id('edu'), deleted_at: null },
      { id: 'af-sub', workspace_id: 'w1', drive_folder_id: id('sub'), deleted_at: null },
      { id: 'af-recv', workspace_id: 'w1', drive_folder_id: null, deleted_at: null },
    ],
    app_library_folder_items: [{ document_id: 'd-reg', folder_id: 'af-edu', workspace_id: 'w1' }],
    app_task_attachments: [{ workspace_id: 'w1', drive_file_id: id('taskf') }],
    app_notes: [{ id: 'n1', workspace_id: 'w1', attachments: [{ drive_file_id: id('noteatt') }] }],
    __receive: 'af-recv',
    ...(over.tables || {}),
  };
  const admin = fakeClient(tables, over.adminOpts), db = fakeClient(tables, over.dbOpts);
  const dr = fakeDrive(driveFiles, over.driveOpts);
  const auto = createDriveAuto({ admin, db, fetch: dr.fetch, token: 't', workspaceId: 'w1', userId: 'u1', titleFor: n => n.replace(/\.[^.]+$/, ''), classify: () => ({ category: '기타', tags: [] }), now: () => NOW, log: () => {}, info: over.info ?? (() => {}), ...(over.deps || {}) });
  const run = auto.run.bind(auto);
  auto.run = async () => { const out = await run(); assert.deepEqual(dr.bad, [], '드라이브에는 폴더 표식 말고 쓰지 않는다'); RESULTS?.push(out); return out; };
  return { auto, tables, admin, db, dr, driveFiles };
}
const docsOf = (tables, ws = 'w1') => tables.app_documents.filter(d => d.workspace_id === ws);

test('자료실 드라이브 폴더에 새 파일 → 같은 자리 자료실 폴더의 자료로 등록(복사·이동 없음)', async () => {
  const { auto, tables } = world();
  const r = await auto.run();
  assert.equal(r.ok, true);
  const added = docsOf(tables).filter(d => d.classification_note === AUTO_NOTE);
  assert.deepEqual(added.map(d => d.file_name).sort(), ['강의안.pdf', '맨 위 파일.hwp', '새 폴더 파일.pdf', '회의 메모', '이미 있음 사본.pdf', '남이 올림.pdf'].sort());
  assert.equal(r.added, 6);
  const itemOf = id => tables.app_library_folder_items.find(i => i.document_id === id)?.folder_id;
  const by = n => added.find(d => d.file_name === n);
  assert.equal(itemOf(by('강의안.pdf').id), 'af-sub', '짝 자료실 폴더(하위)로');
  assert.equal(itemOf(by('회의 메모').id), 'af-edu', '구글 문서는 링크형으로, 짝 폴더로');
  assert.equal(by('회의 메모').file_size, null);
  assert.equal(itemOf(by('맨 위 파일.hwp').id), undefined, 'V93-LB2 ①: 자료실 맨 위 파일은 업무 자료에서도 폴더 밖(받는 폴더로 보내지 않음)');
  assert.equal(r.outside, 2, '맨 위 파일 둘(내 파일·공유받은 파일)은 폴더 밖');
  const free = tables.app_library_folders.find(f => f.drive_folder_id === id('free'));
  assert.equal(itemOf(by('새 폴더 파일.pdf').id), free?.id, 'LIBTWO: 자료실 바로 아래 새 드라이브 폴더도 업무 자료 맨 위 폴더로 만들고 그 안으로');
  for (const d of added) {
    assert.equal(d.visibility, 'private'); assert.equal(d.workspace_id, 'w1'); assert.equal(d.uploaded_by, 'u1');
    assert.match(d.drive_url, /^https:\/\/drive\.google\.com\//);
  }
});

test('같은 파일 두 번 등록 안 함(두 번째 확인은 0개)', async () => {
  const { auto, tables } = world();
  assert.equal((await auto.run()).added, 6);
  const before = tables.app_documents.length;
  const r2 = await auto.run();
  assert.equal(r2.added, 0);
  assert.equal(tables.app_documents.length, before);
  assert.ok(r2.skipped.registered >= 5);
});

test('V93-LB2 ③ 같은 내용(md5 + 크기) 파일도 넣음 — 나무 안 사본, 나무 밖 자료와 같은 것, 같은 번 두 개(드라이브에 내용 묻지 않음)', async () => {
  const { auto, tables, dr } = world({
    docs: [{ id: 'd-out', workspace_id: 'w1', file_id: id('outdoc'), file_size: 500, mime_type: 'application/pdf', previous_files: [] }],
    driveFiles: [
      file('same-out', '바깥 자료와 같음.pdf', LIB, { md5Checksum: '8'.repeat(32), size: '500' }),
      file('twinA', '쌍둥이 A.pdf', LIB, { md5Checksum: '9'.repeat(32), size: '600', createdTime: '2026-11-19T00:00:00Z' }),
      file('twinB', '쌍둥이 B.pdf', LIB, { md5Checksum: '9'.repeat(32), size: '600' }),
    ],
    driveOpts: { extra: { [id('outdoc')]: { id: id('outdoc'), md5Checksum: '8'.repeat(32), size: '500', trashed: false } } },
  });
  const r = await auto.run();
  const names = docsOf(tables).filter(d => d.classification_note === AUTO_NOTE).map(d => d.file_name);
  for (const n of ['이미 있음 사본.pdf', '바깥 자료와 같음.pdf', '쌍둥이 A.pdf', '쌍둥이 B.pdf']) assert.equal(names.includes(n), true, n);
  assert.equal(r.skipped.same, undefined, '같은 내용 빼기 없음');
  assert.equal(r.added, 9);
  assert.equal(dr.seen.some(u => u.includes(id('outdoc'))), false, '나무 밖 자료 내용을 드라이브에 묻지 않음');
});

test('열쇠·비밀번호·앱 임시 문서·운영 문서·바로가기·0바이트·앱 폴더 안·첨부·올리는 중인 파일은 안 들어옴(V93-LB2에도 그대로)', async () => {
  const { auto, tables } = world();
  const r = await auto.run();
  const names = new Set(docsOf(tables).map(d => d.file_name));
  for (const n of ['server.pem', '비밀번호 모음.xlsx', 'Web2 글자 읽기 임시', 'Web2 요청함', '바로가기', '빈 파일.txt', '대기.pdf', '첨부.pdf', '일정 사진.jpg', '백업.json', '방금 올리는 중.pdf', '메모.txt']) assert.equal(names.has(n), false, n);
  assert.deepEqual({ secret: r.skipped.secret, temp: r.skipped.temp, not_file: r.skipped.not_file, empty: r.skipped.empty, recent: r.skipped.recent, used: r.skipped.used },
    { secret: 2, temp: 2, not_file: 1, empty: 1, recent: 1, used: 0 });
});

test('자료실 밖 폴더 파일은 안 들어옴(나무 밖은 목록도 묻지 않음)', async () => {
  const { auto, tables, dr } = world();
  await auto.run();
  assert.equal(docsOf(tables).some(d => d.file_name === '바깥 파일.pdf'), false);
  for (const u of dr.seen.filter(s => s.includes('/files?'))) {
    const q = new URL(u).searchParams.get('q');
    assert.equal(q.includes(`'${OUT}' in parents`) || q.includes(`'${ROOT}' in parents`), false, '자료실 나무만 훑는다');
    for (const skip of ['wait', 'task', 'event', 'mark', 'keyb']) assert.equal(q.includes(`'${id(skip)}' in parents`), false, '앱 폴더 안으로 들어가지 않음: ' + skip);
  }
});

test('남의 작업공간에는 영향 없음: 내 작업공간 행만 읽고 넣는다', async () => {
  const other = { id: 'd-w2', workspace_id: 'w2', file_id: id('new1'), file_size: 200, mime_type: 'application/pdf', previous_files: [] };
  const { auto, tables } = world({ docs: [other], tables: { app_drive_settings: [{ workspace_id: 'w2', library_folder_id: id('w2lib') }, { workspace_id: 'w1', library_folder_id: LIB, root_folder_id: ROOT }] } });
  const w2Before = JSON.stringify(docsOf(tables, 'w2'));
  await auto.run();
  assert.equal(JSON.stringify(docsOf(tables, 'w2')), w2Before, '남의 자료는 그대로');
  assert.equal(docsOf(tables).some(d => d.file_name === '강의안.pdf'), true, '남의 작업공간에 같은 드라이브 id가 있어도 내 판정은 내 자료만으로');
  assert.equal(tables.app_documents.filter(d => d.classification_note === AUTO_NOTE).every(d => d.workspace_id === 'w1'), true);
});

test('드라이브 권한이 drive.file뿐이거나 자료실 폴더가 없으면 조용히 쉰다(아무것도 안 넣음)', async () => {
  const a = world({ driveOpts: { scope: 'https://www.googleapis.com/auth/drive.file' } });
  assert.deepEqual(await a.auto.run(), { ok: true, added: 0, code: 'scope_missing' });
  const b = world({ tables: { app_drive_settings: [{ workspace_id: 'w1', library_folder_id: null }] } });
  assert.deepEqual(await b.auto.run(), { ok: true, added: 0, code: 'library_missing' });
  assert.equal(docsOf(a.tables).length + docsOf(b.tables).length, 2);
});

test('파일이 드라이브에서 지워져도 자료는 지우지 않음(데이터 보존)', async () => {
  const { auto, tables, driveFiles } = world();
  await auto.run();
  const n = tables.app_documents.length;
  for (const f of driveFiles) if (f.name === '강의안.pdf') f.trashed = true;
  await auto.run();
  assert.equal(tables.app_documents.length, n);
  assert.equal(tables.app_documents.some(d => d.file_name === '강의안.pdf'), true);
});

test('넣기 실패면 센다(드라이브는 그대로)', async () => {
  const { auto } = world({ adminOpts: { failInsert: true } });
  const r = await auto.run();
  assert.equal(r.added, 0); assert.equal(r.failed, 6);
});

test('planAuto: 한 번에 ADD_MAX까지, 넘으면 more', () => {
  const files = Array.from({ length: ADD_MAX + 3 }, (_, i) => file('m' + i, `f${i}.pdf`, LIB, { md5Checksum: String(i).padStart(32, '0') }));
  const r = planAuto({ files, libraryId: LIB, now: NOW });
  assert.equal(r.add.length, ADD_MAX); assert.equal(r.more, true);
  // LIBTWO: 드라이브에서 막 넣은 파일은 30초만, 앱이 올린 파일(표식 won_up)은 10분 기다린다.
  const at = (ago, props) => planAuto({ files: [file('x', 'x.pdf', LIB, { createdTime: new Date(NOW - ago).toISOString(), ...(props ? { appProperties: props } : {}) })], libraryId: LIB, now: NOW });
  assert.deepEqual([at(10000).skipped.recent, at(10000).waitMs, at(FRESH_MS).add.length], [1, FRESH_MS - 10000, 1]);
  assert.deepEqual([at(RECENT_MS - 1000, { won_up: '1' }).skipped.recent, at(RECENT_MS, { won_up: '1' }).add.length], [1, 1]);
  const prev = registeredIds([{ file_id: id('a'), previous_files: [{ file_id: id('b') }] }]);
  assert.deepEqual([...prev].sort(), [id('a'), id('b')].sort(), '교체로 남긴 옛 파일도 이미 있음');
});

test('공용 거름(S70-69 drive-hidden-files.mjs 그대로) + 파일 아님·0바이트·찌꺼기·앱 표식', () => {
  for (const n of ['server.pem', 'id_rsa', 'release.keystore', '.env', 'service-account.json', '비밀번호.txt']) assert.equal(skipReason({ name: n, mimeType: 'application/octet-stream', size: '5' }), 'secret', n);
  assert.equal(skipReason({ name: 'Web2 요청함', mimeType: 'application/vnd.google-apps.spreadsheet' }), 'temp', '운영 문서');
  assert.equal(skipReason({ name: 'x.pdf', mimeType: 'application/pdf', size: '5', appProperties: { web2_ocr: '1' } }), 'temp');
  assert.equal(skipReason({ name: 'Thumbs.db', mimeType: 'application/octet-stream', size: '5' }), 'temp');
  assert.equal(skipReason({ mimeType: F }), 'folder');
  assert.equal(skipReason({ name: 's', mimeType: 'application/vnd.google-apps.shortcut' }), 'not_file');
  assert.equal(skipReason({ name: 'z.txt', mimeType: 'text/plain', size: '0' }), 'empty');
  assert.equal(skipReason({ name: 'x.pdf', mimeType: 'application/pdf', size: '5', appProperties: { kptu_summary: '1' } }), 'app');
  for (const n of ['2026 교섭 요구안.hwp', '회의록.docx', '사진.jpg']) assert.equal(skipReason({ name: n, mimeType: 'application/pdf', size: '5' }), null, n);
  assert.equal(skipFolder(folder('kb', '폰 키 백업', LIB), new Set()), true, '비밀값 보관 폴더 안으로 들어가지 않음');
});

test('앱 폴더: 설정의 다른 앱 폴더 id·이름·표식은 들어가지 않음, 자료실·맨 위는 남김', () => {
  const ids = appFolderIdsFrom({ library_folder_id: LIB, root_folder_id: ROOT, basket_folder_id: id('b'), meetings_folder_id: id('m'), workspace_id: 'w1' });
  assert.deepEqual([...ids].sort(), [id('b'), id('m')].sort());
  assert.equal(skipFolder(folder('q', '정리 대기', LIB), new Set()), true);
  assert.equal(skipFolder(folder('q', '교육', LIB), new Set()), false);
  assert.equal(EVENT_FOLDER_NAME, EVENT_ATTACH_FOLDER, '일정 첨부 폴더 이름이 서버 공용과 같음');
});

test('parseAutoRequest: action 하나만(작업공간·폴더 값 받지 않음)', () => {
  assert.deepEqual(parseAutoRequest({ action: 'drive-auto' }), { action: 'auto' });
  assert.deepEqual(parseAutoRequest({ action: 'drive-auto', trash: true }), { action: 'auto', trash: true });
  for (const v of [null, [], {}, { action: 'drive-auto', trash: false }, { action: 'drive-auto', trash: [id('a')] }, { action: 'drive-auto', workspace_id: 'w2' }, { action: 'drive-auto', folder_id: LIB }, { action: 'drive-import-list', folder_id: LIB }]) assert.equal(parseAutoRequest(v), null);
});

test('index.ts: 자동 등록 갈래는 로그인 → 내 owner 작업공간 → 내 토큰 DB·내 구글 연결, 옛 가져오기 갈래는 없음', () => {
  const src = readFileSync(new URL('../../supabase/functions/library-files/index.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /drive-import/);
  const at = src.indexOf("input?.action==='drive-auto'");
  assert.ok(at > 0);
  const part = src.slice(at, at + 1100);
  assert.match(part, /parseAutoRequest\(input\)/);
  assert.match(part, /workspaceFor\(user\.id\)/);
  assert.match(part, /userDbFor\(req\)/);
  assert.match(part, /driveToken\(wmAuto\.workspace_id\)/);
  assert.doesNotMatch(part, /input\.workspace_id|input\.user_id|input\.folder_id/);
});

// ── S70-73b: 짝 폴더 아래 새 드라이브 하위 폴더 → 같은 이름 자료실 폴더(만들기·연결) + 그 안 파일은 그 폴더로 ──
const MEET = id('meet'), ORG = id('org');
const folderRows = t => t.app_library_folders.filter(f => !f.deleted_at);
function meetingWorld(over = {}) {
  return world({
    ...over,
    driveFiles: [
      folder('org', '03. 궤도', LIB), folder('meet', '회의', ORG),
      folder('mtA', '궤도협의회 대표자회의', MEET),
      file('mtA1', '회의록.hwp', id('mtA'), { md5Checksum: 'A'.repeat(32), size: '1001' }),
      ...(over.driveFiles || []),
    ],
    tables: {
      app_library_folders: [
        { id: 'af-edu', workspace_id: 'w1', parent_id: null, name: '교육', sort_order: 1, drive_folder_id: id('edu'), deleted_at: null },
        { id: 'af-sub', workspace_id: 'w1', parent_id: 'af-edu', name: '강의', sort_order: 1, drive_folder_id: id('sub'), deleted_at: null },
        { id: 'af-recv', workspace_id: 'w1', parent_id: null, name: '잡동사니', sort_order: 2, drive_folder_id: null, deleted_at: null },
        { id: 'af-org', workspace_id: 'w1', parent_id: null, name: '03. 궤도', sort_order: 3, drive_folder_id: ORG, deleted_at: null },
        { id: 'af-meet', workspace_id: 'w1', parent_id: 'af-org', name: '회의', sort_order: 1, drive_folder_id: MEET, deleted_at: null },
        { id: 'af-free', workspace_id: 'w1', parent_id: null, name: '드라이브에서 만든 폴더', sort_order: 4, drive_folder_id: id('free'), deleted_at: null },
        ...((over.tables || {}).extraFolders || []),
      ],
    },
  });
}
const itemOf = (tables, docId) => tables.app_library_folder_items.find(i => i.document_id === docId)?.folder_id;
const docNamed = (tables, n) => tables.app_documents.find(d => d.file_name === n);

test('S70-73b ① 짝 폴더 아래 새 드라이브 하위 폴더 → 자료실 폴더 1개 생성(짝 연결) + 그 안 파일은 그 폴더로', async () => {
  const { auto, tables } = meetingWorld();
  const before = folderRows(tables).length;
  const r = await auto.run();
  const rows = folderRows(tables);
  assert.equal(rows.length, before + 1);
  const made = rows.find(f => f.drive_folder_id === id('mtA'));
  assert.ok(made, '짝 드라이브 폴더 id가 연결됨');
  assert.equal(made.name, '궤도협의회 대표자회의');
  assert.equal(made.parent_id, 'af-meet', '짝 폴더(회의) 아래');
  assert.equal(made.workspace_id, 'w1');
  assert.equal(r.folders_made, 1);
  assert.equal(itemOf(tables, docNamed(tables, '회의록.hwp').id), made.id, '잡동사니가 아니라 새 폴더로');
  // 두 번째 열기: 폴더도 자료도 더 생기지 않음
  const r2 = await auto.run();
  assert.equal(folderRows(tables).length, before + 1);
  assert.equal(r2.folders_made, 0); assert.equal(r2.added, 0);
});

test('S70-73b ② 두 단계 깊이도 위에서 아래로 같게', async () => {
  const { auto, tables } = meetingWorld({ driveFiles: [
    folder('mtB', '2026-11 정기회의', id('mtA')),
    file('mtB1', '안건.pdf', id('mtB'), { md5Checksum: 'B'.repeat(32), size: '1002' }),
  ] });
  const r = await auto.run();
  const a = folderRows(tables).find(f => f.drive_folder_id === id('mtA'));
  const b = folderRows(tables).find(f => f.drive_folder_id === id('mtB'));
  assert.ok(a && b);
  assert.equal(b.parent_id, a.id, '둘째 단은 첫째 단 아래');
  assert.equal(b.name, '2026-11 정기회의');
  assert.equal(r.folders_made, 2);
  assert.equal(itemOf(tables, docNamed(tables, '안건.pdf').id), b.id);
  assert.equal(itemOf(tables, docNamed(tables, '회의록.hwp').id), a.id);
});

test('S70-73b ③ 같은 부모 아래 같은 이름·짝 없는 자료실 폴더가 있으면 새로 만들지 않고 연결만(행 수 그대로)', async () => {
  const { auto, tables } = meetingWorld({ tables: { extraFolders: [
    { id: 'af-mtA', workspace_id: 'w1', parent_id: 'af-meet', name: '궤도협의회 대표자회의', sort_order: 1, drive_folder_id: null, deleted_at: null },
  ] } });
  const before = folderRows(tables).length;
  const r = await auto.run();
  assert.equal(folderRows(tables).length, before, '중복 폴더 없음');
  assert.equal(tables.app_library_folders.find(f => f.id === 'af-mtA').drive_folder_id, id('mtA'));
  assert.equal(r.folders_made, 0); assert.equal(r.folders_linked, 1);
  assert.equal(itemOf(tables, docNamed(tables, '회의록.hwp').id), 'af-mtA');
});

test('S70-73b ④ 앱 폴더 이름·앱 표식·비밀값 보관 폴더·휴지통 폴더의 짝·긴 이름은 자료실 폴더를 만들지 않음', async () => {
  const { auto, tables } = meetingWorld({ driveFiles: [
    folder('mWait', '정리 대기', MEET), folder('mTask', '할 일 첨부', MEET), folder('mMark', '아무개', MEET, { appProperties: { kptu_basket: '1' } }),
    folder('mKey', '폰 키 백업', MEET), file('mKey1', '열쇠 메모.txt', id('mKey'), { mimeType: 'text/plain', md5Checksum: 'C'.repeat(32), size: '11' }),
    folder('mOld', '지운 폴더', MEET, { appProperties: { won_n: '12345678', won_p: MEET } }),
    file('mOld1', '지운 폴더 파일.pdf', id('mOld'), { md5Checksum: 'D'.repeat(32), size: '12' }),
    folder('mLong', '가'.repeat(41), MEET),
  ], tables: { extraFolders: [{ id: 'af-old', workspace_id: 'w1', parent_id: 'af-meet', name: '지운 폴더', sort_order: 9, drive_folder_id: id('mOld'), deleted_at: 'old' }] } });
  const r = await auto.run();
  const names = folderRows(tables).map(f => f.name);
  for (const n of ['정리 대기', '할 일 첨부', '아무개', '폰 키 백업', '지운 폴더', '가'.repeat(41)]) assert.equal(names.includes(n), false, n);
  assert.equal(names.includes('궤도협의회 대표자회의'), true);
  assert.equal(tables.app_documents.some(d => d.file_name === '열쇠 메모.txt'), false, '비밀값 보관 폴더 안 파일은 안 들어옴');
  assert.equal(itemOf(tables, docNamed(tables, '지운 폴더 파일.pdf').id), 'af-recv', '예전 짝 폴더 안 파일은 지금처럼 잡동사니');
  assert.equal(r.skipped.folder_stamped, 1); assert.equal(r.skipped.folder_name, 1);
  assert.deepEqual(tables.app_library_folders.filter(f => f.deleted_at).map(f => f.id), ['af-old'], '만들었다 지운 폴더 없음');
});

// ── LIBTWO(요청 #5477): 드라이브 자료실 바로 아래 새 폴더가 업무 자료에 없던 까닭 — 맨 위만 만들지 않았다 ──
test('LIBTWO ① 자료실 바로 아래 새 드라이브 폴더(빈 폴더·안에 하위 폴더와 파일이 든 폴더) → 업무 자료 맨 위 폴더로, 두 번째에는 더 생기지 않음', async () => {
  const { auto, tables } = meetingWorld({ driveFiles: [
    folder('tEmpty', '가상 빈 폴더', LIB), folder('tTop', '가상 큰 폴더', LIB), folder('tSub', '가상 아래', id('tTop')),
    file('tSub1', '가상 아래 자료.pdf', id('tSub')), file('tTop1', '가상 큰 자료.pdf', id('tTop')),
  ] });
  const r = await auto.run();
  const row = key => folderRows(tables).find(f => f.drive_folder_id === id(key));
  for (const key of ['tEmpty', 'tTop']) { assert.ok(row(key), key); assert.equal(row(key).parent_id, null); assert.equal(row(key).project_id, null); }
  assert.equal(row('tSub').parent_id, row('tTop').id);
  assert.equal(itemOf(tables, docNamed(tables, '가상 아래 자료.pdf').id), row('tSub').id);
  assert.equal(itemOf(tables, docNamed(tables, '가상 큰 자료.pdf').id), row('tTop').id);
  assert.ok(row('tEmpty').sort_order > 4 && row('tTop').sort_order > 4, '있던 맨 위 폴더들 뒤에');
  assert.equal(r.folders_made, 4);
  const n = tables.app_library_folders.length;
  assert.equal((await auto.run()).folders_made, 0);
  assert.equal(tables.app_library_folders.length, n);
});
test('LIBTWO ① 맨 위에 같은 이름·짝 없는 업무 자료 폴더가 있으면 연결만, 프로젝트에 묶인 같은 이름 폴더에는 연결하지 않음', async () => {
  const at = project_id => meetingWorld({ driveFiles: [folder('tSame', '가상 같은 이름', LIB)], tables: { extraFolders: [
    { id: 'af-same', workspace_id: 'w1', parent_id: null, project_id, name: '가상 같은 이름', sort_order: 7, drive_folder_id: null, deleted_at: null }] } });
  const a = at(null); await a.auto.run();
  assert.equal(folderRows(a.tables).filter(f => f.name === '가상 같은 이름').length, 1);
  assert.equal(a.tables.app_library_folders.find(f => f.id === 'af-same').drive_folder_id, id('tSame'));
  const b = at('p-1'); await b.auto.run();
  assert.equal(b.tables.app_library_folders.find(f => f.id === 'af-same').drive_folder_id, null);
});
test('LIBTWO ① 전에 받는 폴더(잡동사니)로 간 자료는 맨 위 폴더가 생기면 제 폴더로(자료 행은 그대로, 새로 넣지 않음)', async () => {
  const { auto, tables } = followWorld(id('free'), { item: { folder_id: 'af-recv', moved_at: LONG_AGO } });
  await auto.run();
  assert.equal(folderOfMv(tables), tables.app_library_folders.find(f => f.drive_folder_id === id('free')).id);
  assert.equal(tables.app_documents.filter(d => d.file_id === id('mv')).length, 1);
});
test('LIBTWO ① 예전 짝 표식만 남은 폴더: 업무 자료 휴지통에 그 폴더가 없으면 다시 만들고, 휴지통 목록을 모르면 만들지 않음', async () => {
  const at = noTrashed => { const w = meetingWorld({ driveFiles: [folder('tOld', '가상 되살린 폴더', LIB, { appProperties: { won_n: '12345678', won_p: LIB } })] }); if (noTrashed) w.tables.__noTrashed = true; return w; };
  const a = at(false); await a.auto.run();
  assert.equal(folderRows(a.tables).some(f => f.drive_folder_id === id('tOld')), true);
  const b = at(true); const rb = await b.auto.run();
  assert.equal(folderRows(b.tables).some(f => f.drive_folder_id === id('tOld')), false); assert.equal(rb.skipped.folder_stamped, 1);
});

test('S70-73b ⑤ 드라이브 쓰기 요청 없음(목록·파일 하나·tokeninfo만) + 짝 칸은 set_drive 함수로만', async () => {
  const { auto, dr, db } = meetingWorld({ driveFiles: [folder('mtB', '하위', id('mtA'))] });
  await auto.run();
  for (const u of dr.seen) assert.ok(u.startsWith('https://www.googleapis.com/drive/v3/files?') || /\/files\/[^?]+\?fields=/.test(u) || u.startsWith('https://oauth2.googleapis.com/tokeninfo'), u);
  const folderInserts = db.calls.filter(c => c.name === 'app_library_folders' && c.op === 'insert').length;
  assert.equal(folderInserts, 2);
  assert.equal(db.calls.filter(c => c.op === 'rpc' && c.name === 'app_library_folder_set_drive').length, 2);
  assert.equal(db.calls.some(c => c.name === 'app_library_folders' && c.op === 'update'), false, '폴더 표 직접 고치기 없음');
});

test('S70-73b 짝 연결이 거절되면(휴지통 폴더가 그 드라이브 폴더와 짝) 만든 폴더는 거두고 그 안 파일은 다음에', async () => {
  const { auto, tables } = meetingWorld({ tables: { extraFolders: [
    { id: 'af-gone', workspace_id: 'w1', parent_id: 'af-meet', name: '옛 이름', sort_order: 9, drive_folder_id: id('mtA'), deleted_at: 'old' },
  ] } });
  tables.__noTrashed = true; // 휴지통 짝 목록을 못 읽는 때(읽으면 만들어 보지도 않는다)
  const r = await auto.run();
  assert.equal(folderRows(tables).some(f => f.name === '궤도협의회 대표자회의'), false);
  assert.equal(tables.app_documents.some(d => d.file_name === '회의록.hwp'), false, '잡동사니로 잘못 가지 않음');
  assert.equal(r.skipped.hold, 1); assert.equal(r.more, true); assert.equal(r.skipped.folder_failed, 1);
});

test('S70-73b planFolders: 한 번에 FOLDER_MAKE_MAX개까지, 넘친 폴더와 그 아래는 hold + more', () => {
  const kids = Array.from({ length: FOLDER_MAKE_MAX + 2 }, (_, i) => folder('k' + i, `폴더${i}`, MEET));
  const deep = folder('deepX', '아래', id('k' + (FOLDER_MAKE_MAX + 1)));
  const p = planFolders({ driveFolders: [...kids, deep], libraryId: LIB, pairOf: new Map([[MEET, 'af-meet']]) });
  assert.equal(p.steps.length, FOLDER_MAKE_MAX); assert.equal(p.more, true);
  assert.equal(p.hold.has(id('k' + (FOLDER_MAKE_MAX + 1))), true);
  assert.equal(p.hold.has(id('deepX')), true, '못 만든 폴더 아래도 다음에');
  const files = [file('h1', 'h.pdf', id('deepX'))];
  const a = planAuto({ files, libraryId: LIB, hold: p.hold, now: NOW });
  assert.equal(a.add.length, 0); assert.equal(a.skipped.hold, 1); assert.equal(a.more, true);
});

// ── S70-73c: 드라이브에서 옮긴 등록 자료 → 자료실 폴더를 드라이브 부모의 짝으로(앱에서 막 옮긴 자료는 건너뜀) ──
const LONG_AGO = new Date(NOW - FOLLOW_QUIET_MS - 60000).toISOString();
const JUST_NOW = new Date(NOW - 5 * 60000).toISOString();
// 등록 자료 'd-mv'(파일 mv): 앱에서는 교육 폴더(af-edu), 드라이브에서는 parentKey 폴더 안.
function followWorld(parent, { item = { folder_id: 'af-edu', moved_at: LONG_AGO }, ...over } = {}) {
  const w = world({
    ...over,
    docs: [{ id: 'd-mv', workspace_id: 'w1', file_id: id('mv'), file_size: 900, mime_type: 'application/pdf', previous_files: [] }],
    driveFiles: [file('mv', '옮긴 자료.pdf', parent, { md5Checksum: 'E'.repeat(32), size: '900' }), ...(over.driveFiles || [])],
  });
  if (item) w.tables.app_library_folder_items.push({ document_id: 'd-mv', workspace_id: 'w1', ...item });
  return w;
}
const folderOfMv = t => t.app_library_folder_items.find(i => i.document_id === 'd-mv')?.folder_id;

test('S70-73c ① 드라이브에서 A→B로 옮긴 등록 자료 → 자료실 폴더도 B(폴더 칸만, 자료 행·파일 그대로)', async () => {
  const { auto, tables } = followWorld(id('sub'));
  const doc = JSON.stringify(tables.app_documents.find(d => d.id === 'd-mv'));
  const r = await auto.run();
  assert.equal(folderOfMv(tables), 'af-sub');
  assert.equal(r.followed, 1);
  assert.equal(JSON.stringify(tables.app_documents.find(d => d.id === 'd-mv')), doc, '자료 행은 그대로');
  assert.equal(tables.app_documents.filter(d => d.file_id === id('mv')).length, 1, '새 자료로 또 넣지 않음');
  const r2 = await auto.run();
  assert.equal(r2.followed, 0, '두 번째는 할 일 없음');
});

test('S70-73c ① 잡동사니(짝 없는 자료실 폴더)에 있던 자료를 드라이브에서 짝 폴더로 옮기면 따라감', async () => {
  const { auto, tables } = followWorld(id('edu'), { item: { folder_id: 'af-recv', moved_at: LONG_AGO } });
  const r = await auto.run();
  assert.equal(folderOfMv(tables), 'af-edu');
  assert.equal(r.followed, 1);
});

test('S70-73c ① 이번에 새로 만든 자료실 폴더(S70-73b) 안으로 드라이브에서 옮긴 자료도 그 폴더로', async () => {
  const { auto, tables } = followWorld(id('newsub'), { driveFiles: [folder('newsub', '새 하위', id('edu'))] });
  await auto.run();
  const made = tables.app_library_folders.find(f => f.drive_folder_id === id('newsub'));
  assert.ok(made);
  assert.equal(folderOfMv(tables), made.id);
});

test('S70-73c ② 드라이브 부모가 자료실 밖·자료실 맨 위·앱 폴더면 그대로', async () => {
  for (const parent of [OUT, LIB, id('wait')]) {
    const { auto, tables } = followWorld(parent);
    const r = await auto.run();
    assert.equal(folderOfMv(tables), 'af-edu', parent);
    assert.equal(r.followed, 0, parent);
  }
  const top = followWorld(LIB);
  assert.equal((await top.auto.run()).skipped.follow_top, 1);
});

test('S70-73c ③ 드라이브 부모가 짝 없는 폴더면 그대로, 지금 폴더가 휴지통이거나 폴더 밖 자료도 그대로', async () => {
  const a = followWorld(id('long'), { driveFiles: [folder('long', '가'.repeat(41), LIB)] }); // 이름 규칙(1~40자)에 안 맞아 짝이 없는 폴더
  const ra = await a.auto.run();
  assert.equal(folderOfMv(a.tables), 'af-edu'); assert.equal(ra.skipped.follow_nopair, 1);
  const b = followWorld(id('sub'), { item: { folder_id: 'af-gone', moved_at: LONG_AGO } });
  b.tables.app_library_folders.push({ id: 'af-gone', workspace_id: 'w1', drive_folder_id: id('gonedrv'), deleted_at: 'old' });
  const rb = await b.auto.run();
  assert.equal(folderOfMv(b.tables), 'af-gone', '휴지통 폴더 안 자료는 그대로'); assert.equal(rb.skipped.follow_trashed, 1);
  const c = followWorld(id('sub'), { item: null });
  const rc = await c.auto.run();
  assert.equal(folderOfMv(c.tables), undefined, '폴더 밖 자료는 그대로(연결 줄 만들지 않음)'); assert.equal(rc.skipped.follow_loose, 1);
});

test('S70-73c ④ 앱에서 막 옮긴 자료(드라이브 맞추기 전)는 건너뜀 — 앱 값을 되돌리지 않음', async () => {
  const { auto, tables } = followWorld(id('edu'), { item: { folder_id: 'af-sub', moved_at: JUST_NOW } });
  const r = await auto.run();
  assert.equal(folderOfMv(tables), 'af-sub');
  assert.equal(r.followed, 0); assert.equal(r.skipped.follow_quiet, 1);
});

test('S70-73c ④ 읽은 뒤 고치기 전에 앱이 옮기면(폴더·옮긴 시각이 바뀜) 고치지 않음', async () => {
  const { auto, tables } = followWorld(id('sub'));
  tables.__onUpdate = name => {
    if (name !== 'app_library_folder_items') return;
    const it = tables.app_library_folder_items.find(i => i.document_id === 'd-mv');
    Object.assign(it, { folder_id: 'af-recv', moved_at: new Date(NOW).toISOString() });
  };
  const r = await auto.run();
  assert.equal(folderOfMv(tables), 'af-recv', '앱이 옮긴 값 그대로');
  assert.equal(r.followed, 0); assert.equal(r.skipped.follow_lost, 1);
});

test('S70-73c ④ 옮긴 시각 칸을 못 읽으면(DB 적용 전) 따라가기는 통째로 쉬고 새 파일 등록은 그대로', async () => {
  const { auto, tables } = followWorld(id('sub'), { dbOpts: { failRead: ['app_library_folder_items'] } });
  const r = await auto.run();
  assert.equal(r.ok, true);
  assert.equal(folderOfMv(tables), 'af-edu');
  assert.equal(r.followed, 0); assert.equal(r.skipped.follow_off, 1);
  assert.equal(r.added, 6, '새 파일 등록은 그대로');
});

test('S70-73c ⑤ 드라이브 쓰기 없음(목록·파일 하나·tokeninfo만), 자료실 폴더 표·자료 표 고치기 없음', async () => {
  const { auto, dr, db, admin } = followWorld(id('sub'));
  await auto.run();
  for (const u of dr.seen) assert.ok(u.startsWith('https://www.googleapis.com/drive/v3/files?') || /\/files\/[^?]+\?fields=/.test(u) || u.startsWith('https://oauth2.googleapis.com/tokeninfo'), u);
  assert.ok(db.calls.some(c => c.name === 'app_library_folder_items' && c.op === 'update' && c.n === 1), '연결 줄 폴더 칸 고치기');
  assert.equal([...db.calls, ...admin.calls].some(c => (c.name === 'app_library_folders' || c.name === 'app_documents') && c.op === 'update'), false);
});

test('S70-73c planFollow: 부모가 둘 이상이면 그대로, 한 번에 max까지(넘으면 more), 옮긴 시각을 모르면 건너뜀', () => {
  const appPair = new Map([['A', id('pa')], ['B', id('pb')]]), pairOf = new Map([[id('pa'), 'A'], [id('pb'), 'B']]);
  const files = [file('x1', 'x1', id('pb')), file('x2', 'x2', id('pb')), file('x3', 'x3', id('pb'), { parents: [id('pa'), id('pb')] }), file('x4', 'x4', id('pb'))];
  const docs = files.map((f, i) => ({ id: 'd' + i, file_id: f.id }));
  const items = docs.map((d, i) => ({ document_id: d.id, folder_id: 'A', moved_at: i === 3 ? null : LONG_AGO }));
  const p = planFollow({ docs, files, items, appPair, pairOf, libraryId: LIB, now: NOW, max: 1 });
  assert.deepEqual(p.moves, [{ docId: 'd0', file: id('x1'), from: 'A', to: 'B' }]);
  assert.equal(p.more, true); assert.equal(p.skipped.parents, 1); assert.equal(p.skipped.unknown, 1);
});

// V92-LB1(요청 #3838): 드라이브 자료실 맨 위(폴더 밖) 파일·맨 위 폴더가 업무 자료와 어디서 어긋나는지 숫자로만 센다. 동작은 그대로.
test('V92-LB1 topReport: 맨 위 파일을 등록 자리(폴더 밖·살아 있는 폴더·휴지통 폴더)와 건너뛴 까닭으로 센다', () => {
  const files = [
    file('t-out', '가.hwp', LIB), file('t-live', '나.hwp', LIB), file('t-trash', '다.hwp', LIB), file('t-new', '라.pptx', LIB), file('t-old', '마.hwp', LIB),
    file('sub-f', '하위.pdf', id('edu')), folder('t-fold', '폴더', LIB),
  ];
  // t-old: 교체로 남긴 옛 파일(previous_files)로만 등록 — 자료 줄이 없으므로 '폴더 밖'이 아니라 previous로 센다(V93-LB3).
  const registered = new Set([id('t-out'), id('t-live'), id('t-trash'), id('sub-f'), id('t-old')]);
  const fileDoc = new Map([[id('t-out'), 'd1'], [id('t-live'), 'd2'], [id('t-trash'), 'd3'], [id('sub-f'), 'd4']]);
  const items = [{ document_id: 'd2', folder_id: 'af-live' }, { document_id: 'd3', folder_id: 'af-gone' }, { document_id: 'd4', folder_id: 'af-live' }];
  const plan = { add: [{}], skipped: { registered: 3, same: 2, others: 1, recent: 0 } };
  const r = topReport({ files, libraryId: LIB, registered, fileDoc, items, liveFolders: new Set(['af-live']), plan, topFolders: { paired: 12, unpaired: 0, skipped: { app: 1 } } });
  assert.equal(r.files, 5, '맨 위 파일만(하위 폴더 파일·폴더 자신은 빼고)');
  assert.deepEqual(r.registered, { outside: 1, live: 1, trashed: 1, previous: 1 });
  assert.equal(r.add, 1);
  assert.deepEqual(r.skipped, { same: 2, others: 1 }, '0과 registered는 빼고 까닭만');
  assert.deepEqual(r.folders, { paired: 12, unpaired: 0, skipped: { app: 1 } });
});

test('V92-LB1 topFolderSkip: 나무 훑기가 들어가지 않는 맨 위 폴더의 까닭(skipFolder와 같은 판정)', () => {
  const app = new Set([id('basket')]);
  const cases = [
    [folder('rec', '회의 녹음', LIB, { appProperties: { kptu_meeting: 'recordings' } }), 'app'],
    [folder('basket', '아무 이름', LIB), 'setting'],
    [folder('keyb', '폰 키 백업', LIB), 'secret'],
    [folder('wait', '정리 대기', LIB), 'name'],
    [folder('plain', '교육', LIB), null],
  ];
  for (const [f, why] of cases) {
    assert.equal(topFolderSkip(f, app), why, f.name);
    assert.equal(!!why, skipFolder(f, app), '들어가지 않는 판정은 skipFolder와 같다: ' + f.name);
  }
});

test('V92-LB1 자료실을 열 때(drive-auto) 맨 위 어긋남 숫자를 답(top)과 서버 기록 한 줄로 — 이름·id 없음, 등록 동작 그대로', async () => {
  const lines = [];
  const extra = [
    folder('rec', '회의 녹음', LIB, { appProperties: { kptu_meeting: 'recordings' } }),
    file('recf', '녹음.m4a', id('rec'), { mimeType: 'audio/mp4', md5Checksum: '8'.repeat(32), size: '11' }),
    file('dup', '같은 내용.hwp', LIB, { md5Checksum: M1, size: '100' }),
    file('gone', '휴지통 폴더 자료.hwp', LIB, { md5Checksum: '9'.repeat(32), size: '12' }),
  ];
  const base = world({ driveFiles: extra, info: t => lines.push(t),
    docs: [{ id: 'd-gone', workspace_id: 'w1', file_id: id('gone'), file_size: 12, mime_type: 'application/x-hwp', previous_files: [] }],
    tables: {} });
  base.tables.app_library_folders.push({ id: 'af-trash', workspace_id: 'w1', drive_folder_id: null, deleted_at: '2026-11-30T00:00:00Z' });
  base.tables.app_library_folder_items.push({ document_id: 'd-gone', folder_id: 'af-trash', workspace_id: 'w1' });
  const r = await base.auto.run();
  assert.equal(r.ok, true);
  // V93-LB2: 첫 시험의 6개 + 같은 내용 파일 1개(휴지통 폴더 자료·앱 표식 폴더 안 녹음은 넣지 않음).
  assert.equal(r.added, 7);
  assert.ok(r.top, '답에 top');
  assert.equal(r.top.registered.trashed, 1, '휴지통 폴더에 든 자료의 드라이브 파일이 맨 위에 남음');
  assert.deepEqual(Object.keys(r.top.skipped).filter(k => k === 'same' || k === 'others'), [], '같은 내용·남의 파일 빼기 없음');
  assert.equal(r.top.add, 3, '맨 위 파일.hwp·남이 올림.pdf·같은 내용.hwp가 이번에 들어감');
  assert.equal(r.top.folders.skipped.app, 2, '앱 표식 맨 위 폴더(회의 녹음 등)는 들어가지 않음');
  assert.equal(r.top.folders.unpaired, 0, 'LIBTWO: 드라이브에서 만든 맨 위 폴더도 짝이 생김');
  assert.equal(lines.length, 1);
  const text = JSON.stringify(lines[0]);
  for (const f of base.driveFiles) {
    assert.equal(text.includes(f.id), false, 'id를 남기지 않는다');
    assert.equal(text.includes(String(f.name)), false, '이름을 남기지 않는다: ' + f.name);
  }
  assert.equal(text.includes('d-gone'), false);
});

// ── V93-LB2(요청 #3838, 사용자 결정 2026-12-09 "추천대로"): 자료실 나무에 보이는 것은 업무 자료에도 같은 자리에 ──
test('V93-LB2 ① 드라이브 자료실 맨 위 파일 → 업무 자료에서도 폴더 밖(받는 폴더가 켜져 있어도), 맨 위 폴더 안 파일은 그 폴더로', async () => {
  const { auto, tables } = world();
  const r = await auto.run();
  const top = docNamed(tables, '맨 위 파일.hwp'), shared = docNamed(tables, '남이 올림.pdf'), free = docNamed(tables, '새 폴더 파일.pdf');
  assert.ok(top && shared && free);
  assert.equal(itemOf(tables, top.id), undefined, '맨 위 파일은 연결 줄 없음 = 폴더 밖');
  assert.equal(itemOf(tables, shared.id), undefined, '맨 위 공유받은 파일도 폴더 밖');
  assert.equal(itemOf(tables, free.id), tables.app_library_folders.find(f => f.drive_folder_id === id('free')).id);
  assert.equal(r.outside, 2);
  // 다음 열 때도 폴더 밖 그대로(따라가기는 폴더 밖 자료를 건드리지 않고, 다시 넣지도 않음).
  const r2 = await auto.run();
  assert.equal(r2.added, 0); assert.equal(r2.followed, 0);
  assert.equal(itemOf(tables, top.id), undefined);
});

test('V93-LB2 ① 연결 줄 거두기가 실패하면 센다(자료는 그대로 받는 폴더 — 지금 동작으로 물러남)', async () => {
  const { auto, tables, db } = world();
  const realFrom = db.from;
  db.from = name => { const b = realFrom(name); if (name !== 'app_library_folder_items') return b; const del = b.delete; b.delete = () => { del(); return { eq: () => ({ in: async () => ({ data: null, error: { code: 'x' } }) }) }; }; return b; };
  const r = await auto.run();
  assert.equal(r.outside, 0); assert.equal(r.skipped.outside_lost, 2);
  assert.equal(itemOf(tables, docNamed(tables, '맨 위 파일.hwp').id), 'af-recv');
});

test('V93-LB2 ③ 공유받은 파일(ownedByMe 거짓)도 같은 자리에 등록 — 짝 폴더 안이면 그 폴더로', async () => {
  const { auto, tables } = world({ driveFiles: [file('shsub', '공유 문서.pdf', id('edu'), { ownedByMe: false, md5Checksum: 'F'.repeat(32), size: '77' })] });
  const r = await auto.run();
  const d = docNamed(tables, '공유 문서.pdf');
  assert.ok(d, '공유받은 파일도 등록');
  assert.equal(d.classification_note, AUTO_NOTE);
  assert.equal(itemOf(tables, d.id), 'af-edu');
  assert.equal(r.skipped.others, undefined);
});

const REC_MARK = { appProperties: { kptu_meeting: 'recordings' } };
function recWorld(over = {}) {
  const w = world({ ...over, driveFiles: [
    folder('rec', '회의 녹음', LIB, { ...REC_MARK, createdTime: OLD }),
    file('recp', '녹음 조각 1.webm', id('rec'), { mimeType: 'audio/webm', md5Checksum: '7'.repeat(32), size: '13' }),
    file('recs', '저장 전 녹음.m4a', id('rec'), { mimeType: 'audio/mp4', md5Checksum: '6'.repeat(32), size: '14' }),
    ...(over.driveFiles || []),
  ] });
  for (const f of over.folders || []) w.tables.app_library_folders.push(f);
  return w;
}
const recRow = t => t.app_library_folders.find(f => f.drive_folder_id === id('rec') && !f.deleted_at);

test('V93-LB2 ② 드라이브 회의 녹음 폴더 → 업무 자료 맨 위 회의 녹음 폴더가 늘 있음(저장한 녹음 없어도), 조각·저장 전 녹음은 안 들어옴', async () => {
  const { auto, tables, dr } = recWorld();
  const r = await auto.run();
  const made = recRow(tables);
  assert.ok(made, '짝 지은 업무 자료 폴더가 생김');
  assert.equal(made.name, '회의 녹음'); assert.equal(made.parent_id, null); assert.equal(made.project_id, null); assert.equal(made.workspace_id, 'w1');
  assert.equal(r.recordings, 'made');
  assert.equal(tables.app_documents.some(d => /녹음/.test(String(d.file_name))), false, '녹음 조각·저장 전 녹음은 넣지 않음(S71-02)');
  for (const u of dr.seen.filter(s => s.includes('/files?'))) assert.equal(new URL(u).searchParams.get('q').includes(`'${id('rec')}' in parents`), false, '녹음 폴더 안은 읽지 않음');
  const n = tables.app_library_folders.length;
  const r2 = await auto.run();
  assert.equal(tables.app_library_folders.length, n, '두 번째 열기에 또 만들지 않음');
  assert.equal(r2.recordings, 'paired');
});

const recRows = t => t.app_library_folders.filter(f => f.name === '회의 녹음').length;
test('V93-LB2 ② 같은 이름 맨 위 폴더(녹음을 저장해 생긴 폴더)가 짝 없이 있으면 새로 만들지 않고 연결', async () => {
  const { auto, tables } = recWorld({ folders: [{ id: 'af-rec', workspace_id: 'w1', parent_id: null, project_id: null, name: '회의 녹음', sort_order: 5, drive_folder_id: null, deleted_at: null }] });
  const n = recRows(tables);
  const r = await auto.run();
  assert.equal(recRows(tables), n);
  assert.equal(recRow(tables).id, 'af-rec'); assert.equal(r.recordings, 'linked');
});

test('V93-LB2 ② 업무 자료에서 지운 녹음 폴더(휴지통 짝·예전 짝 표식)·다른 짝이 있는 같은 이름 폴더는 되살리거나 겹쳐 만들지 않음', async () => {
  const a = recWorld({ folders: [{ id: 'af-old', workspace_id: 'w1', parent_id: null, name: '회의 녹음', sort_order: 5, drive_folder_id: id('rec'), deleted_at: 'old' }] });
  const na = recRows(a.tables);
  assert.equal((await a.auto.run()).recordings, 'trashed');
  assert.equal(recRows(a.tables), na);
  const b = recWorld();
  b.driveFiles.find(f => f.id === id('rec')).appProperties = { ...REC_MARK.appProperties, won_n: '12345678', won_p: LIB };
  const nb = recRows(b.tables);
  assert.equal((await b.auto.run()).recordings, 'stamped');
  assert.equal(recRows(b.tables), nb);
  const c = recWorld({ folders: [{ id: 'af-rec2', workspace_id: 'w1', parent_id: null, project_id: null, name: '회의 녹음', sort_order: 5, drive_folder_id: id('elsewhere'), deleted_at: null }] });
  const nc = recRows(c.tables);
  assert.equal((await c.auto.run()).recordings, 'other');
  assert.equal(recRows(c.tables), nc);
});

test('V93-LB2 planRecordings: 녹음 폴더가 여럿이면 가장 먼저 만든 것, 표식 없는 같은 이름 드라이브 폴더는 녹음 폴더가 아님', () => {
  const early = folder('r1', '회의 녹음', LIB, { ...REC_MARK, createdTime: '2026-01-01T00:00:00Z' });
  const late = folder('r2', '회의 녹음', LIB, { ...REC_MARK, createdTime: '2026-06-01T00:00:00Z' });
  assert.deepEqual(planRecordings({ drives: [late, early] }), { act: 'make', drive: id('r1') });
  assert.deepEqual(planRecordings({ drives: [] }), { act: 'none' });
  const { auto } = world({ driveFiles: [folder('plainrec', '회의 녹음', LIB)] });
  return auto.run().then(r => assert.equal(r.recordings, null, '앱 표식 없는 폴더는 S70-73b 규칙 그대로(맨 위 새 폴더는 만들지 않음)'));
});

test('V93-LB2 같은 내용 판정 부품(same-content.mjs)은 쓰는 곳이 없어 지움 — 지운 갈래(같은 내용 정리·맨 위 정리·드라이브에서 가져오기)도 없음', () => {
  const src = readFileSync(new URL('../../supabase/functions/library-files/index.ts', import.meta.url), 'utf8');
  const auto = readFileSync(new URL('../../supabase/functions/library-files/drive-auto.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src + auto, /same-content|lookupKeys|createSameContent|parseSameRequest|top-files-|createTopFiles|parseTopFilesRequest|drive-import|createDriveImport/);
  assert.match(src, /if\(input\?\.action!=='previous-keep'\)throw new UploadError\('지원하지 않는 작업입니다\.'/, '지운 요청은 지원하지 않는 작업으로 거절');
});

// ── V93-LB3(요청 #3838): 사용자 결정 ①(드라이브 맨 위 = 업무 자료 폴더 밖)을 이미 등록된 자료에도 ──
// 등록 자료 'd-mv'(파일 mv)가 드라이브 자료실 맨 위에 있고, 업무 자료에서는 연결 줄이 item 자리에 있다.
function topWorld(item, over = {}) {
  const w = followWorld(LIB, { item, ...over });
  w.tables.app_library_folders.push({ id: 'af-trash', workspace_id: 'w1', drive_folder_id: null, deleted_at: '2026-12-01T00:00:00Z' });
  return w;
}
test('V93-LB3 ① 휴지통 폴더 안 자료인데 드라이브 파일이 맨 위 → 업무 자료에서 폴더 밖(연결 줄만 거둠, 자료 행·폴더·드라이브 그대로), 화면은 그 자리에서 다시 읽음', async () => {
  const { auto, tables, dr, admin } = topWorld({ folder_id: 'af-trash', moved_at: LONG_AGO });
  const doc = JSON.stringify(tables.app_documents.find(d => d.id === 'd-mv'));
  const r = await auto.run();
  assert.equal(folderOfMv(tables), undefined, '폴더 밖');
  assert.equal(r.followed, 1, '화면이 목록을 다시 읽는 숫자(followed)에 든다');
  assert.equal(r.followed_outside, 1);
  assert.equal(JSON.stringify(tables.app_documents.find(d => d.id === 'd-mv')), doc, '자료 행은 그대로');
  assert.equal(tables.app_documents.filter(d => d.file_id === id('mv')).length, 1, '새 자료로 또 넣지 않음');
  assert.equal(tables.app_library_folders.find(f => f.id === 'af-trash').deleted_at, '2026-12-01T00:00:00Z', '휴지통 폴더는 그대로');
  assert.equal(admin.calls.some(c => c.name === 'app_library_folder_items'), false, '연결 줄은 내 토큰으로만');
  for (const u of dr.seen) assert.ok(u.startsWith('https://www.googleapis.com/drive/v3/files?') || /\/files\/[^?]+\?fields=/.test(u) || u.startsWith('https://oauth2.googleapis.com/tokeninfo'), '드라이브는 읽기만: ' + u);
  const r2 = await auto.run();
  assert.equal(r2.followed, 0, '두 번째는 할 일 없음');
  assert.equal(r2.top.registered.outside >= 1, true);
  assert.equal(r2.top.registered.trashed, 0);
});

test('V93-LB3 ① 휴지통 폴더 자료라도 앱에서 막 옮겼거나(30분 안) 옮긴 시각을 모르면 그대로, 드라이브 부모가 다른 폴더면 지금처럼 그대로', async () => {
  const a = topWorld({ folder_id: 'af-trash', moved_at: JUST_NOW });
  const ra = await a.auto.run();
  assert.equal(folderOfMv(a.tables), 'af-trash'); assert.equal(ra.skipped.follow_quiet, 1);
  const b = topWorld({ folder_id: 'af-trash' });
  const rb = await b.auto.run();
  assert.equal(folderOfMv(b.tables), 'af-trash'); assert.equal(rb.skipped.follow_unknown, 1);
  const c = followWorld(id('sub'), { item: { folder_id: 'af-trash', moved_at: LONG_AGO } });
  c.tables.app_library_folders.push({ id: 'af-trash', workspace_id: 'w1', drive_folder_id: null, deleted_at: 'old' });
  const rc = await c.auto.run();
  assert.equal(folderOfMv(c.tables), 'af-trash', '드라이브 부모가 맨 위가 아니면 이 PR 범위 밖(지금 동작)'); assert.equal(rc.skipped.follow_trashed, 1);
});

test('V93-LB3 ① 읽은 뒤 거두기 전에 앱이 옮기면(폴더·옮긴 시각이 바뀜) 거두지 않음', async () => {
  const { auto, tables } = topWorld({ folder_id: 'af-trash', moved_at: LONG_AGO });
  tables.__onUpdate = name => {
    if (name !== 'app_library_folder_items') return;
    const it = tables.app_library_folder_items.find(i => i.document_id === 'd-mv');
    if (it) Object.assign(it, { folder_id: 'af-edu', moved_at: new Date(NOW).toISOString() });
  };
  const r = await auto.run();
  assert.equal(folderOfMv(tables), 'af-edu', '앱이 옮긴 값 그대로');
  assert.equal(r.followed, 0); assert.equal(r.skipped.follow_lost, 1);
});

test('V93-LB3 ① 살아 있는 폴더(받는 폴더 잡동사니·짝 폴더) 안 자료의 드라이브 파일이 맨 위면 지금처럼 그대로(드라이브 맞추기가 폴더로 옮김 — 앱에서 올린 파일은 먼저 맨 위에 생김)', async () => {
  for (const folder_id of ['af-recv', 'af-edu']) {
    const { auto, tables } = topWorld({ folder_id, moved_at: LONG_AGO });
    const r = await auto.run();
    assert.equal(folderOfMv(tables), folder_id, folder_id);
    assert.equal(r.followed, 0); assert.equal(r.skipped.follow_top, 1);
    assert.equal(r.top.registered.live, 1);
  }
});

test('V93-LB3 맨 위 경우별 표: 처음 보는 파일(같은 내용·공유받은)은 폴더 밖으로 들어오고, 10분 안 파일은 다음에, 교체로 남은 옛 파일은 새 자료로 안 넣음(previous로 셈)', async () => {
  const extra = [
    file('t-same', '같은 내용.hwp', LIB, { md5Checksum: M1, size: '100' }),
    file('t-shared', '공유받음.hwp', LIB, { ownedByMe: false, md5Checksum: '8'.repeat(32), size: '13' }),
    file('t-new10', '방금.hwp', LIB, { appProperties: { won_up: '1' }, createdTime: new Date(NOW - 60000).toISOString(), md5Checksum: '9'.repeat(32), size: '14' }),
    file('t-old', '수정 전.hwp', LIB, { md5Checksum: 'A'.repeat(32), size: '15' }),
  ];
  const w = world({ driveFiles: extra, docs: [{ id: 'd-new', workspace_id: 'w1', file_id: id('cur'), file_size: 16, mime_type: 'application/x-hwp', previous_files: [{ file_id: id('t-old') }] }] });
  const r = await w.auto.run();
  const at = key => { const d = w.tables.app_documents.find(x => x.file_id === id(key)); return d ? (w.tables.app_library_folder_items.find(i => i.document_id === d.id)?.folder_id ?? 'outside') : 'none'; };
  assert.equal(at('t-same'), 'outside');
  assert.equal(at('t-shared'), 'outside');
  assert.equal(at('t-new10'), 'none', '10분 안 파일은 다음 열 때');
  assert.equal(at('t-old'), 'none', '옛 파일은 자료 줄을 새로 만들지 않음');
  assert.equal(r.top.registered.previous, 1);
  assert.equal(r.top.skipped.recent >= 1, true);
});

// ── DRIVEIN126(요청 #4719): 폴더는 생겼는데 안 파일이 안 들어오던 경우 ──
const deepChain = (n, top = id('edu')) => Array.from({ length: n }, (_, i) => folder('dp' + i, '깊은 ' + i, i ? id('dp' + (i - 1)) : top));

test('DRIVEIN126 깊은 새 하위 폴더(5단) 안 파일 13개 → 폴더째 제자리로', async () => {
  const deep = deepChain(5);
  const { auto, tables } = meetingWorld({ driveFiles: [...deep, ...Array.from({ length: 13 }, (_, i) => file('in' + i, `가상 자료 ${i}.${i % 2 ? 'pdf' : 'hwp'}`, id('dp4'), { mimeType: i % 2 ? 'application/pdf' : 'application/x-hwp' }))] });
  await auto.run();
  const app = tables.app_library_folders.find(f => f.drive_folder_id === id('dp4'));
  assert.ok(app);
  assert.equal(tables.app_library_folder_items.filter(i => i.folder_id === app.id).length, 13);
});

test('DRIVEIN126 막 만든 파일: 폴더만 생기고 파일은 건너뛰되 언제 들어오는지(wait_ms) 돌려줌 → 그때 다시 부르면 들어옴', async () => {
  let t = NOW;
  const { auto, tables } = meetingWorld({ deps: { now: () => t }, driveFiles: [folder('fresh', '새 폴더', id('edu')), file('fresh1', '막 넣음.hwp', id('fresh'), { appProperties: { won_up: '1' }, createdTime: new Date(NOW - 4 * 60000).toISOString() }), file('fresh2', '더 막 넣음.pdf', id('fresh'), { appProperties: { won_up: '1' }, createdTime: new Date(NOW - 60000).toISOString() })] });
  const r = await auto.run();
  const app = tables.app_library_folders.find(f => f.drive_folder_id === id('fresh'));
  assert.ok(app, '폴더는 생김');
  assert.equal(docNamed(tables, '막 넣음.hwp'), undefined);
  assert.equal(r.wait_ms, RECENT_MS - 4 * 60000, '가장 먼저 들어올 수 있는 파일까지');
  t += r.wait_ms + 1000;
  await auto.run();
  assert.equal(itemOf(tables, docNamed(tables, '막 넣음.hwp')?.id), app.id);
  t += RECENT_MS;
  const last = await auto.run();
  assert.equal(itemOf(tables, docNamed(tables, '더 막 넣음.pdf')?.id), app.id);
  assert.equal(last.wait_ms, null, '기다릴 것이 없으면 null');
});

test('DRIVEIN126 만든 시각이 먼 앞날인 파일(시계 어긋난 PC)도 들어옴', () => {
  const at = ms => planAuto({ files: [file('x', 'x.pdf', LIB, { createdTime: new Date(NOW + ms).toISOString() })], libraryId: LIB, now: NOW });
  assert.equal(at(9 * 3600000).add.length, 1);
  assert.equal(at(60000).skipped.recent, 1, '조금 앞날(서버끼리 시계 차이)은 막 만든 파일로');
});

// 나무가 큼: 폴더 1,600개(40개씩 물어 40번 넘게) 맨 끝의 새 폴더.
test('DRIVEIN126 나무가 커도(폴더 1,600개) 끝의 깊은 폴더 안 파일까지 한 번에 닿음', async () => {
  const many = Array.from({ length: 1600 }, (_, i) => folder('w' + i, '넓은 ' + i, LIB));
  const w = world({ driveFiles: [...many, folder('end', '끝 폴더', id('w1599')), file('endf', '끝 파일.pdf', id('end'))] });
  w.tables.app_library_folders.push(...many.map((f, i) => ({ id: 'wide' + i, workspace_id: 'w1', parent_id: null, name: f.name, sort_order: i, drive_folder_id: f.id, deleted_at: null })));
  const r = await w.auto.run();
  assert.ok(docNamed(w.tables, '끝 파일.pdf'));
  assert.equal(r.partial, false);
});

test('DRIVEIN126 시간 한도로 다 못 훑어도 비어 있는 폴더부터, 나머지는 부를 때마다 차례가 섞여 굶지 않음(more·partial)', async () => {
  const many = Array.from({ length: 400 }, (_, i) => folder('w' + i, '찬 ' + i, LIB));
  const rows = many.map((f, i) => ({ id: 'af' + i, workspace_id: 'w1', parent_id: null, name: f.name, sort_order: i, drive_folder_id: f.id, deleted_at: null }));
  // 빈 폴더 하나만 안에 자료가 없음. 파일 묻기 한 번에 시계가 한도를 넘게 해서 한 번 부를 때 첫 무리만 묻는다.
  let t = 0, seed = 1;
  const w = world({
    driveFiles: [...many, folder('empty', '빈 폴더', LIB), file('emptyf', '빈 폴더 속.pdf', id('empty')), ...many.map((f, i) => file('wf' + i, `속 ${i}.pdf`, f.id))],
    tables: {
      app_library_folders: [...rows, { id: 'af-empty', workspace_id: 'w1', parent_id: null, name: '빈 폴더', sort_order: 999, drive_folder_id: id('empty'), deleted_at: null }],
      app_library_folder_items: rows.map((f, i) => ({ document_id: 'old' + i, folder_id: f.id, workspace_id: 'w1' })),
    },
    deps: { clock: () => t, random: () => (seed = (seed * 16807) % 2147483647) / 2147483647 },
  });
  const inner = w.dr.fetch;
  const auto = createDriveAuto({ admin: w.admin, db: w.db, token: 't', workspaceId: 'w1', userId: 'u1', titleFor: n => n, classify: () => ({ category: '기타', tags: [] }), now: () => NOW, log: () => {}, info: () => {}, clock: () => t,
    random: () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    fetch: async (u, i) => { const r = await inner(u, i); if (String(u).includes('mimeType+%21%3D')) t += WALK_MS; return r; } });
  const first = await auto.run();
  assert.equal(first.partial, true); assert.equal(first.more, true);
  assert.ok(docNamed(w.tables, '빈 폴더 속.pdf'), '비어 있는 폴더는 첫 번에');
  const total = many.length;
  for (let i = 0; i < 30 && w.tables.app_documents.filter(d => /^속 /.test(d.file_name || '')).length < total; i++) { t = 0; await auto.run(); }
  assert.equal(w.tables.app_documents.filter(d => /^속 /.test(d.file_name || '')).length, total, '여러 번 부르면 모두 들어옴(늘 같은 폴더가 밀리지 않음)');
});

test('DRIVEIN126 값이 안 맞는 줄 하나가 같은 묶음의 다른 파일을 막지 않음', async () => {
  const { auto, tables } = world({ tables: { __badRow: '맨 위 파일.hwp' } });
  const r = await auto.run();
  assert.equal(r.added, 5); assert.equal(r.failed, 1);
  assert.ok(docNamed(tables, '강의안.pdf'));
});

test('DRIVEIN126 두 창이 겹쳐 불러도 같은 파일은 한 번만(드라이브 맞추기와 같은 서버 잠금), 못 잡으면 busy·more', async () => {
  const w = world({ deps: { sleep: () => new Promise(r => setTimeout(r, 2)) } });
  const [a, b] = await Promise.all([w.auto.run(), w.auto.run()]);
  assert.equal(a.added + b.added, 6);
  assert.equal(w.tables.app_documents.filter(d => d.file_name === '강의안.pdf').length, 1);
  assert.equal(w.tables.__lease, null, '끝나면 놓음');
  w.tables.__lease = '다른 맞추기';
  const held = await w.auto.run();
  assert.equal(held.busy, true); assert.equal(held.more, true); assert.equal(held.added, 0);
  assert.equal(w.tables.__lease, '다른 맞추기');
  const off = world({ tables: { __noLock: true } });
  assert.equal((await off.auto.run()).added, 6, '잠금 함수가 없으면 전처럼 잠금 없이');
});

// ---- 요청 #4954 나가는 데이터 11 ----
const sumRead = t => Object.values(t.__read || {}).reduce((n, c) => n + c.bytes, 0);
function bigWorld(over = {}) {
  // 지어낸 자료실: 폴더 40 · 등록 자료 1,000(모두 제자리) · 노트 2,000(첨부 있는 것 500) · 연결 줄 1,000 · 나무 밖 자료 200.
  const driveFiles = [], docs = [], items = [], folders = [], notes = [];
  for (let i = 0; i < 40; i++) { driveFiles.push(folder('bf' + i, '묶음 ' + i, LIB)); folders.push({ id: 'af-b' + i, workspace_id: 'w1', drive_folder_id: id('bf' + i), deleted_at: null, name: '묶음 ' + i, parent_id: null, sort_order: i, project_id: null }); }
  for (let i = 0; i < 1000; i++) {
    driveFiles.push(file('bd' + i, `지어낸 자료 ${i}.pdf`, id('bf' + (i % 40))));
    docs.push({ id: 'd-b' + String(i).padStart(4, '0') + '-0000-4000-8000-000000000000', workspace_id: 'w1', file_id: id('bd' + i), file_size: 12345, mime_type: 'application/pdf', previous_files: i % 50 ? [] : [{ file_id: id('old' + i), file_name: '옛 판.pdf', replaced_at: OLD }] });
    items.push({ document_id: docs[i].id, folder_id: 'af-b' + (i % 40), workspace_id: 'w1', moved_at: '2026-11-01T00:00:00.123456+00:00' });
  }
  for (let i = 0; i < 200; i++) docs.push({ id: 'd-x' + i, workspace_id: 'w1', file_id: id('zz' + i), file_size: 1, mime_type: 'application/pdf', previous_files: [] });
  for (let i = 0; i < 2000; i++) notes.push({ id: 'n-b' + i, workspace_id: 'w1', attachments: i % 4 ? null : [{ drive_file_id: id('na' + i), file_name: '지어낸 첨부 이름.jpg', mime_type: 'image/jpeg', size_bytes: 204800 }] });
  return world({ driveFiles: [...driveFiles, ...(over.driveFiles || [])], docs, tables: { app_library_folders: folders, app_library_folder_items: items, app_notes: notes, app_task_attachments: [], __receive: null, ...(over.tables || {}) }, ...over.more });
}
nodeTest('요청 #4954 11 재기: 새 파일이 없는 한 번의 부름 — 옛 길은 자료·노트 첨부·연결 줄 전부, 새 길은 폴더 줄 + 2KB 아래(진짜 id 길이로는 DB 시험이 잰다)', async () => {
  const run = async less => { LESS = less; try { const w = bigWorld(); const r = await w.auto.run(); return { r, read: w.tables.__read, bytes: sumRead(w.tables), asks: w.tables.__asks || [] }; } finally { LESS = false; } };
  const old = await run(false), now = await run(true);
  // 맨 위 지어낸 파일(world 기본)이 처음에는 들어온다 — 두 번째 부름(새 파일 0개)을 잰다.
  const second = async less => { LESS = less; try { const w = bigWorld(); await w.auto.run(); w.tables.__read = {}; w.tables.__asks = []; const r = await w.auto.run(); return { r, read: w.tables.__read, bytes: sumRead(w.tables), asks: w.tables.__asks }; } finally { LESS = false; } };
  const o2 = await second(false), n2 = await second(true);
  assert.equal(o2.r.added, 0); assert.equal(n2.r.added, 0);
  assert.deepEqual(n2.r, o2.r, '두 길의 답이 같다');
  const kb = n => (n / 1024).toFixed(1) + 'KB';
  console.log(`# [재기] 한 번 부름의 DB 읽기(새 파일 0개): 옛 길 ${kb(o2.bytes)} = ` + Object.entries(o2.read).map(([k, c]) => `${k} ${c.rows}줄 ${kb(c.bytes)}`).join(' · '));
  console.log(`# [재기] 새 길 ${kb(n2.bytes)} = ` + Object.entries(n2.read).map(([k, c]) => `${k} ${c.rows}줄 ${kb(c.bytes)}`).join(' · '));
  const foldersBytes = n2.read.app_library_folders.bytes, settings = n2.read.app_drive_settings?.bytes || 0;
  assert.ok(n2.bytes - foldersBytes - settings < 2048, `폴더 줄 말고는 2KB 아래: ${n2.bytes - foldersBytes - settings}`);
  assert.ok(o2.bytes > 200 * 1024, '옛 길은 수백 KB');
  for (const t of FULL_READS) assert.equal(n2.read[t], undefined, t + '을 읽지 않는다');
  assert.ok(old.r.added > 0 && now.r.added === old.r.added, '첫 부름의 등록 수도 같다');
});
nodeTest('요청 #4954 11: 본 파일이 많으면 ASK_CHUNK개씩 나눠 묻고 답을 합친다, DB 함수가 없으면(적용 전) 옛 길 그대로', async () => {
  const many = Array.from({ length: 2300 }, (_, i) => file('mf' + i, `많은 파일 ${i}.pdf`, id('edu')));
  LESS = true;
  try {
    const w = world({ driveFiles: many, docs: many.slice(0, 2290).map((f, i) => ({ id: 'd-m' + i, workspace_id: 'w1', file_id: f.id, previous_files: [] })) });
    const r = await w.auto.run();
    const asks = w.tables.__asks;
    assert.deepEqual(asks.filter(a => a.fn === 'app_library_auto_known').map(a => a.n).slice(0, 2).map(n => n <= 2000), [true, true]);
    assert.equal(asks.filter(a => a.fn === 'app_library_auto_known').length, 2, '2,000개씩 두 번');
    assert.equal(asks.filter(a => a.fn === 'app_library_auto_spots').length, 3, '폴더 묻기 한 번 + 연결 줄 두 번');
    assert.ok(r.added >= 10, '등록 안 된 열 개가 들어온다');
    assert.equal(r.skipped.follow_loose, 2290, '폴더 밖 자료 수는 옛 길과 같게 센다');
    const w2 = world({ tables: { __noAsk: true } });
    const r2 = await w2.auto.run();
    assert.ok(r2.added > 0);
    assert.ok(w2.tables.__read.app_documents.rows > 0, '함수가 없으면 지금처럼 전부 읽는다');
  } finally { LESS = false; }
});
nodeTest('요청 #4954 11: 답이 깨졌거나 못 읽으면 — 등록 여부를 모르면 멈추고(두 번 등록 방지), 연결 줄을 모르면 따라가기만 쉰다', async () => {
  LESS = true;
  try {
    const moved = { driveFiles: [file('mv', '옮긴 자료.pdf', id('sub'))], docs: [{ id: 'd-mv', workspace_id: 'w1', file_id: id('mv'), previous_files: [] }], tables: {} };
    const items = [{ document_id: 'd-reg', folder_id: 'af-edu', workspace_id: 'w1' }, { document_id: 'd-mv', folder_id: 'af-edu', workspace_id: 'w1', moved_at: '2026-11-01T00:00:00Z' }];
    // 견줄 값: 따라가기가 한 건 옮긴다.
    const ok = world({ ...moved, tables: { app_library_folder_items: items.map(i => ({ ...i })) } });
    assert.equal((await ok.auto.run()).followed, 1);
    // 등록 여부 답의 받은 수가 다르다 → 아무것도 넣지 않고 멈춘다.
    const bad = world({ ...moved, tables: { app_library_folder_items: items.map(i => ({ ...i })), __badAsk: 'app_library_auto_known' } });
    await assert.rejects(bad.auto.run(), e => e.code === 'db_read');
    assert.equal(docsOf(bad.tables).length, 2, '자료가 늘지 않았다');
    // 연결 줄 답이 깨졌다 → 따라가기는 쉬고(follow_off) 새 파일 등록은 그대로.
    const off = world({ ...moved, tables: { app_library_folder_items: items.map(i => ({ ...i })), __badAsk: 'app_library_auto_spots' } });
    const r = await off.auto.run();
    assert.equal(r.followed, 0); assert.equal(r.skipped.follow_off, 1); assert.ok(r.added > 0); assert.equal(r.top.items_unread, true);
    assert.equal(off.tables.app_library_folder_items.find(i => i.document_id === 'd-mv').folder_id, 'af-edu');
  } finally { LESS = false; }
});
test('요청 #4954 11: 드라이브가 목록을 덜 줬으면(incompleteSearch) 숫자 한 줄을 남긴다 — 시간 한도로 끊긴 것은 남기지 않는다', async () => {
  const cuts = [];
  const w = world({ deps: { cut: n => cuts.push(n) } });
  const real = w.dr.fetch;
  let n = 0;
  const auto = createDriveAuto({ admin: w.admin, db: w.db, token: 't', workspaceId: 'w1', userId: 'u1', titleFor: x => x, classify: () => ({ category: '기타', tags: [] }), now: () => NOW, log: () => {}, info: () => {}, cut: x => cuts.push(x),
    fetch: async (url, init) => { const r = await real(url, init); if (!String(url).includes('/drive/v3/files?') || n++ > 0) return r; const d = await r.json(); return new Response(JSON.stringify({ ...d, incompleteSearch: true }), { status: 200 }); } });
  const r = await auto.run();
  assert.equal(r.partial, true); assert.equal(r.more, true);
  assert.deepEqual(cuts, [{ search: 1, folders: 0 }], '이름·id 없이 숫자만, 부름마다 한 줄');
  // 잘리지 않은 부름은 남기지 않는다.
  const cuts2 = [];
  const w2 = world({ deps: { cut: x => cuts2.push(x) } });
  await w2.auto.run();
  assert.deepEqual(cuts2, []);
});
