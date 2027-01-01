// PRIVACY-백업안내(S66-01): 화면 쪽 순수 부분과 서버 모델이 같은 규칙을 쓰는지, 화면이 부르는 곳·저장 위치를 고정한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
globalThis.window ??= {addEventListener() {}, dispatchEvent() {}};
const C = await import('../app/record-backup.js');
const M = await import('../supabase/functions/record-backup/model.mjs');
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('자동 백업 차례(7일)는 화면과 서버 모델이 같다', () => {
  const now = Date.parse('2026-11-18T00:00:00Z');
  for (const [auto, last] of [[false, null], [true, null], [true, 'x'], [true, '2026-11-12T00:00:00Z'], [true, '2026-11-11T00:00:00Z'], [true, '2026-11-17T23:00:00Z']])
    assert.equal(C.autoDue(auto, last, now), M.autoDue(auto, last, now), JSON.stringify([auto, last]));
});
test('요청 4954: 실패 뒤 쉬는 날수도 화면과 서버 모델이 같다', () => {
  const now = Date.parse('2026-11-18T00:00:00Z');
  assert.equal(C.AUTO_RETRY_DAYS, M.AUTO_RETRY_DAYS);
  for (const [tried, last] of [[null, null], ['x', null], ['2026-11-17T00:00:00Z', null], ['2026-11-15T00:00:00Z', null], ['2026-11-15T00:00:01Z', '2026-11-01T00:00:00Z'], ['2026-11-17T00:00:00Z', '2026-11-17T00:00:00Z'], ['2026-11-17T00:00:00Z', '2026-11-17T00:00:01Z']])
    assert.equal(C.autoResting(tried, last, now), M.autoResting(tried, last, now), JSON.stringify([tried, last]));
});
test('스위치·안내 기억은 참·거짓만, 기본은 꺼짐·안내 아직', () => {
  assert.deepEqual(C.backupPrefs(undefined), {auto: false, intro: false});
  assert.deepEqual(C.backupPrefs({auto: 'yes', intro: 1}), {auto: false, intro: false});
  assert.deepEqual(C.backupPrefs({auto: true, intro: true}), {auto: true, intro: true});
});
test('첫 안내는 가입 직후(14일 안)에만', () => {
  const now = Date.parse('2026-11-18T00:00:00Z');
  assert.equal(C.justJoined('2026-11-17T00:00:00Z', now), true);
  assert.equal(C.justJoined('2026-11-04T00:00:01Z', now), true);
  assert.equal(C.justJoined('2026-11-04T00:00:00Z', now), false);
  for (const v of [undefined, null, '', 'x', '2026-12-01T00:00:00Z']) assert.equal(C.justJoined(v, now), false, String(v));
});
test('알림 글·오류 글', () => {
  assert.equal(C.doneText({date: '2026-11-15', count: 741}), '내 드라이브 › 복둥닷컴 백업 › 2026-11-15 에 741건을 받았어요.');
  assert.match(C.errorText('DRIVE_NOT_CONNECTED'), /드라이브를 연결/);
  assert.match(C.errorText('무엇이든'), /잠시 뒤/);
});
test('record-backup 함수를 부르는 곳은 record-backup.js 하나, 설정은 서버 화면 기억(기기 저장 금지는 audit가 본다)', () => {
  const src = read('app/record-backup.js');
  assert.match(src, /viewPrefs\.set\('record_backup'/);
  for (const f of ['app/profile-settings.js', 'app/loader-v2.js', 'app/after-first-screen.mjs']) assert.ok(!read(f).includes('/functions/v1/record-backup'), f);
  assert.match(read('app/profile-settings.js'), /import\('\.\/record-backup\.js'\)/);
  assert.match(read('app/after-first-screen.mjs'), /import\('\.\/record-backup\.js'\)\.then\(m=>m\.startRecordBackup\(\)\)/);
});

// V67(11/19): id 칸이 없는 표를 id로 줄 세워 백업 전체가 RECORD_READ_FAILED로 실패했다.
// 백업 목록의 모든 표는 줄 세우는 칸(order, 없으면 id)이 그 표 정의에 있어야 한다(저장소 migration에서 정의를 찾을 수 있는 표만 본다).
import {readdirSync} from 'node:fs';
test('백업 표마다 줄 세우는 칸이 표 정의에 있다', () => {
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const sql = readdirSync(dir).filter(f => f.endsWith('.sql')).sort().map(f => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  const checked = [];
  for (const cat of M.CATEGORIES) for (const t of cat.tables) {
    if (t.by === 'user') continue;
    const m = new RegExp(`create table (?:if not exists )?public\\.${t.name}\\s*\\(([\\s\\S]*?)\\n\\);`, 'i').exec(sql);
    if (!m) continue;
    for (const col of (t.order || 'id').split(','))
      assert.match(m[1], new RegExp(`^\\s*${col}\\s`, 'm'), `${t.name}: 줄 세우는 칸 ${col} 없음`);
    checked.push(t.name);
  }
  assert.ok(checked.includes('app_journal_drafts') && checked.includes('app_pre_meeting_sheets') && checked.includes('app_journal_next_week_sheets'));
  const q = M.tableQuery(M.CATEGORIES.find(c => c.key === 'meetings').tables.find(t => t.name === 'app_journal_drafts'), {workspaceId: 'w', userId: 'u'}, {limit: 1, offset: 0});
  assert.match(q, /order=journal_day\.asc/);
});

// 새 기록 표가 백업에서 조용히 빠지지 않게: 2026-12-19부터 만드는 작업공간 표는 백업 목록이나 NOT_BACKED(까닭)에 있어야 한다.
test('새로 만든 작업공간 표는 백업에 담거나 담지 않는 까닭을 적는다', () => {
  const dir = new URL('../supabase/migrations/', import.meta.url), listed = new Set(M.CATEGORIES.flatMap(c => c.tables.map(t => t.name))), seen = [];
  for (const f of readdirSync(dir).filter(x => x.endsWith('.sql') && x >= '20261219').sort())
    for (const m of readFileSync(new URL(f, dir), 'utf8').matchAll(/create table (?:if not exists )?public\.(app_[a-z0-9_]+)\s*\(([\s\S]*?)\n\);/gi)) {
      if (!/^\s*workspace_id\s/m.test(m[2])) continue;
      seen.push(m[1]); assert.ok(listed.has(m[1]) || M.NOT_BACKED[m[1]], `${f}: ${m[1]}이 백업 목록에도 NOT_BACKED에도 없음`);
    }
  assert.ok(seen.includes('app_photo_thumbs'));
  for (const name of ['app_note_timeline', 'app_repeat_entries', 'app_diary_stars', 'app_reading_items', 'app_bargaining_cases', 'app_business_now']) assert.ok(listed.has(name), name);
});

// 2026-12-12 사용자 결정: Claude용 원장 Drive 사본을 없앴으므로 원장 표는 전부 이 백업('ledger' 묶음)에 들어 있어야 한다.
// 저장소 migration이 만든 app_ledger_* 표 가운데 지운 표를 빼고 하나라도 빠지면 실패한다(새 원장 표를 만들면 여기에도 더한다).
test('원장 표는 전부 백업 ledger 묶음에 있다', () => {
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const sql = readdirSync(dir).filter(f => f.endsWith('.sql')).sort().map(f => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  const made = new Set([...sql.matchAll(/create table (?:if not exists )?public\.(app_ledger_[a-z_]+)/gi)].map(m => m[1].toLowerCase()));
  for (const m of sql.matchAll(/drop table (?:if exists )?public\.(app_ledger_[a-z_]+)/gi)) made.delete(m[1].toLowerCase());
  assert.ok(made.size >= 14, `원장 표 ${made.size}개`);
  const ledger = M.CATEGORIES.find(c => c.key === 'ledger').tables.map(t => t.name);
  for (const name of made) assert.ok(ledger.includes(name), `백업에 빠진 원장 표: ${name}`);
  // 여러 칸으로 줄 세우는 표도 주소가 맞게 나온다.
  const q = M.tableQuery(M.CATEGORIES.find(c => c.key === 'ledger').tables.find(t => t.name === 'app_ledger_auto_sources'), {workspaceId: 'w', userId: 'u'}, {limit: 1, offset: 0});
  assert.match(decodeURIComponent(q), /order=source_kind,source_id\.asc/);
});

// 요청 #3648 B2: 처음 켜 둘 종류 = 매주 자동 백업이 받는 종류(서버가 default:false라 한 종류는 뺀다).
test('B2: 기본 꺼짐 종류는 처음 꺼져 있고 자동 백업에 들어가지 않는다', () => {
  const kinds = [{key: 'notes', count: 3, default: true}, {key: 'family', count: 2, default: false}, {key: 'telegram', count: 9, default: false}, {key: 'personal', count: 0}, {key: 'ledger', count: 1}];
  assert.deepEqual(C.defaultKinds(kinds), ['notes', 'ledger']);
  assert.deepEqual(C.shownKinds(kinds).map(k => k.key), ['notes', 'family', 'telegram', 'ledger']);
  assert.deepEqual(C.defaultKinds(undefined), []);
  const src = read('app/record-backup.js');
  assert.match(src, /picked \?\?= new Set\(defaultKinds\(status\.kinds\)\)/);
  assert.match(src, /const kinds = defaultKinds\(s\.kinds\);/);
  // 서버 모델: 새 종류 셋은 기본 꺼짐, 운영자 종류는 기능 이름이 붙는다.
  const by = Object.fromEntries(M.CATEGORIES.map(c => [c.key, c]));
  assert.equal(by.family.defaultOn, false); assert.equal(by.family.feature, undefined);
  assert.equal(by.telegram.feature, 'telegram'); assert.equal(by.calls.feature, 'calls');
  assert.deepEqual(M.availableCategories(null).map(c => c.key).filter(k => ['telegram', 'calls'].includes(k)), []);
  assert.deepEqual(M.availableCategories(['calls']).map(c => c.key).filter(k => ['telegram', 'calls'].includes(k)), ['calls']);
  assert.equal(M.parseKinds({kinds: ['telegram']}), null, '기본은 운영자 종류를 받지 않는다');
  assert.deepEqual(M.parseKinds({kinds: ['telegram', 'notes']}, M.availableCategories(['telegram']).map(c => c.key)), ['notes', 'telegram']);
});

// DRVFIX(12/15): 서버가 폴더를 못 찾거나 같은 이름이 둘이라 멈춘 것은 일상어로 알리고(맨 위 알림 줄), 자동 백업은 그때 돌지 않는다.
test('DRVFIX: 폴더 문제 코드의 일상어 안내와 자동 백업 멈춤', () => {
  assert.deepEqual([...C.FOLDER_PROBLEMS], ['BACKUP_FOLDER_GONE', 'BACKUP_FOLDER_AMBIGUOUS']);
  assert.match(C.errorText('BACKUP_FOLDER_GONE'), /^백업 폴더를 찾지 못해 이번 백업을 하지 않았어요/);
  assert.match(C.errorText('BACKUP_FOLDER_AMBIGUOUS'), /백업 폴더가 둘이라 이번 백업을 하지 않았어요/);
  assert.match(C.errorText('BACKUP_BUSY'), /이미 진행 중/);
  const src = read('app/record-backup.js');
  assert.match(src, /if \(FOLDER_PROBLEMS\.includes\(s\.folder_error\)\) \{ folderLine\(s\.folder_error\); return; \}/, '상태에 폴더 문제가 있으면 자동 백업 전에 멈춘다');
  assert.match(src, /putNotice\(FOLDER_KEY/);
});

// 자동 백업이 말없이 멈추지 않게: 마지막 성공이 14일을 넘었는데 이번에도 안 됐거나, 드라이브 연결이 끊겼을 때만 한 줄.
test('자동 백업 멈춤 한 줄: 13일은 없음·15일은 있음, 연결 끊김은 바로', () => {
  const now = Date.parse('2026-12-28T00:00:00Z'), ago = d => new Date(now - d * 86400000).toISOString();
  assert.equal(C.stoppedNotice('무엇이든', ago(13), now), null);
  assert.equal(C.stoppedNotice('무엇이든', ago(14), now), null, '14일을 넘어야');
  assert.deepEqual(C.stoppedNotice('무엇이든', ago(15), now), {text: '자동 백업이 15일째 안 됐어요', action: '보기', to: 'backup'});
  assert.equal(C.stoppedNotice('BACKUP_BUSY', ago(15), now), null, '다른 창이 백업하는 중');
  for (const last of [null, undefined, 'x']) assert.equal(C.stoppedNotice('무엇이든', last, now), null, '날짜를 모르면 며칠째라고 하지 않는다');
  assert.equal(C.stoppedNotice('DRIVE_AUTH_EXPIRED', null, now).action, '다시 연결');
  assert.equal(C.stoppedNotice('DRIVE_NOT_CONNECTED', null, now).action, '연결');
});
