// 텔레그램 봇 '생활' DB 도구(20261226040000_tg_bot_life) 시험. 새 로컬 PostgreSQL만 — Supabase·운영 값 없음, 자료는 모두 가짜.
// 바탕(20261226000000_tg_bot_db와 앱 표)은 이 시험이 본뜬 작은 자리다: 문지기·허용 확인·기록 함수는 흉내, 표는 이 도구가 닿는 칸과 트리거만.
// 입력 도우미(app_mcp_w_text 등)와 기록 줄 검사(app_repeat_data_ok)는 저장소 migration의 마지막 원문을 그대로 쓴다.
// 보는 것: 적용 파일이 그대로 돌고(사전·사후 확인 포함), 다섯 함수의 동작(같은 날·판 확인·걷기 거절·허용 확인·식물 기록 합치기), 짝 rollback.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { trackPool, closePool } from './pg-close.mjs';
import { weekText } from '../../supabase/functions/_shared/tg-bot/features/life.mjs';

const root = new URL('../../', import.meta.url);
const read = p => readFile(new URL(p, root), 'utf8');
for (const key of Object.keys(process.env)) if (key.startsWith('PG')) delete process.env[key];
const WS = '11111111-1111-4111-8111-111111111111', OTHER = '22222222-2222-4222-8222-222222222222';
const ID = n => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`;
const GYM = ID(1), DRINK = ID(2), RUN = ID(3), MEAL = ID(4), WALK = ID(5), READ = ID(6), GONE = ID(7), FOREIGN = ID(8);
const ROOT = ID(20), SUB = ID(21), PLANT = ID(30), PAST = ID(31), SEENP = ID(32), OUTSIDE = ID(33);

async function lastSource(name) {
  const dir = new URL('supabase/migrations/', root), files = (await readdir(dir)).filter(f => f.endsWith('.sql') && f < '20261226').sort();
  const re = new RegExp(`create (?:or replace )?function private\\.${name}\\([\\s\\S]*?\\n\\$\\$;`, 'g');
  let hit = null;
  for (const f of files) { const m = (await readFile(new URL(f, dir), 'utf8')).match(re); if (m) hit = m.at(-1); }
  assert.ok(hit, name);
  return hit.replace(/^create function/, 'create or replace function');
}

const base = `
  create role anon; create role authenticated; create role service_role;
  create schema private; create schema supabase_migrations;
  grant usage on schema private to authenticated;
  create table supabase_migrations.schema_migrations(version text primary key, name text, statements text[]);
  insert into supabase_migrations.schema_migrations(version, name) values ('20261226000000','tg_bot_db'),('20261221110000','life_weekly_features'),
    ('20261221090000','repeat_steps'),('20261220110000','note_timeline_pieces'),('20261218091000','note_folder_life');
  create table public.app_mcp_write_log(id uuid primary key default gen_random_uuid(), workspace_id uuid, tool text, kind text, target_id uuid, target_day date, action text, after_version timestamptz,
    constraint app_mcp_write_log_tool_check check (tool in ('tgb_habit_set', 'tgb_plant_add', 'tgb_plant_record_add')),
    constraint app_mcp_write_log_kind_check check (kind in ('note', 'habit', 'plant', 'plant_record')),
    constraint app_mcp_write_log_action_check check (action in ('create', 'edit', 'append', 'set', 'add')));
  create function private.app_mcp_write_gate(p_tool text) returns uuid language plpgsql as $f$
  begin
    if current_setting('test.bot', true) is distinct from 'on' then raise exception using errcode = 'PT403', message = 'NOT_ALLOWED'; end if;
    return current_setting('test.ws')::uuid;
  end $f$;
  create function private.app_mcp_tgb_read_gate(p_tool text) returns uuid language plpgsql as $f$
  begin
    if current_setting('test.bot', true) is distinct from 'on' then raise exception using errcode = 'PT403', message = 'NOT_ALLOWED'; end if;
    return current_setting('test.ws')::uuid;
  end $f$;
  create function private.app_workspace_has_feature(p_ws uuid, p_feature text) returns boolean language sql stable as $f$
    select p_feature = 'life' and current_setting('test.life', true) = 'on' $f$;
  create function private.app_mcp_note_locks() returns jsonb language sql stable as $f$
    select coalesce(nullif(current_setting('test.locks', true), ''), '{}')::jsonb $f$;
  create function private.app_mcp_write_note(p_ws uuid, p_tool text, p_kind text, p_target uuid, p_day date, p_action text, p_before jsonb, p_cb integer, p_ca integer, p_after timestamptz)
  returns uuid language plpgsql as $f$
  declare v uuid;
  begin
    insert into public.app_mcp_write_log(workspace_id, tool, kind, target_id, target_day, action, after_version) values (p_ws, p_tool, p_kind, p_target, p_day, p_action, p_after) returning id into v;
    return v;
  end $f$;

  create table public.app_repeat_tracks(id uuid primary key, workspace_id uuid not null, name text not null, shape text not null, cadence text not null default 'daily',
    per_week smallint, weekdays smallint[], fields jsonb not null default '{}', sort integer not null default 0, archived_at timestamptz, deleted_at timestamptz,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  create table public.app_repeat_checks(track_id uuid not null, workspace_id uuid not null, day date not null, num numeric, minutes integer, memo text,
    created_at timestamptz not null default now(), updated_at timestamptz not null default clock_timestamp(), primary key (track_id, day));
  create table public.app_repeat_entries(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, track_id uuid not null, day date not null, kind text not null,
    data jsonb not null, sort integer not null default 0, deleted_at timestamptz, created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default clock_timestamp());
  alter table public.app_repeat_entries add constraint app_repeat_entries_kind_check check (kind in ('sets', 'distance', 'meal', 'drink', 'steps'));
  create function private.t_touch() returns trigger language plpgsql as $f$ begin new.updated_at := clock_timestamp(); return new; end $f$;
  create function private.t_entry() returns trigger language plpgsql as $f$
  begin
    if tg_op = 'INSERT' then
      insert into public.app_repeat_checks(track_id, workspace_id, day) values (new.track_id, new.workspace_id, new.day) on conflict (track_id, day) do nothing;
      return new;
    end if;
    new.updated_at := clock_timestamp(); return new;
  end $f$;
  create trigger t1 before update on public.app_repeat_checks for each row execute function private.t_touch();
  create trigger t2 before insert or update on public.app_repeat_entries for each row execute function private.t_entry();

  create table public.app_note_folders(id uuid primary key, workspace_id uuid not null, parent_id uuid, name text not null, sort_order integer not null default 0, props_def jsonb, table_view jsonb);
  create table public.app_notes(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, kind text not null, title text, raw_text text, metadata jsonb, props jsonb,
    attachments jsonb, parent_note_id uuid, deleted_at timestamptz, updated_at timestamptz not null default clock_timestamp());
  create table public.app_note_timeline(id uuid primary key default gen_random_uuid(), workspace_id uuid, note_id uuid not null, day date not null, marks text[] not null default '{}',
    nums jsonb not null default '{}', memo text, photo_files jsonb not null default '[]', pieces jsonb, version integer not null default 1, deleted_at timestamptz,
    created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default clock_timestamp());
  create function private.t_timeline() returns trigger language plpgsql as $f$
  begin
    if tg_op = 'INSERT' then new.workspace_id := (select n.workspace_id from public.app_notes n where n.id = new.note_id);
    else new.version := old.version + 1; new.updated_at := clock_timestamp(); end if;
    return new;
  end $f$;
  create trigger t3 before insert or update on public.app_note_timeline for each row execute function private.t_timeline();
`;
const stub = name => `
  create function private.app_mcp_w_${name}(p_args jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $f$
  begin raise exception using errcode = 'PT503', message = 'NOT_READY'; end $f$;
  revoke all on function private.app_mcp_w_${name}(jsonb) from public, anon, service_role;
  grant execute on function private.app_mcp_w_${name}(jsonb) to authenticated;`;
const seed = `
  insert into public.app_repeat_tracks(id, workspace_id, name, shape, fields, sort, archived_at, deleted_at) values
    ('${GYM}','${WS}','근력','sets','{}',1,null,null), ('${DRINK}','${WS}','음주','drink','{}',2,null,null), ('${RUN}','${WS}','러닝','distance','{}',3,null,null),
    ('${MEAL}','${WS}','식사','meal','{}',4,null,null), ('${WALK}','${WS}','걷기','steps','{}',5,null,null), ('${READ}','${WS}','독서','check','{"number_unit":"쪽"}',6,null,null),
    ('${GONE}','${WS}','옛 습관','check','{}',7,null,now()), ('${FOREIGN}','${OTHER}','남의 습관','check','{}',1,null,null);
  insert into public.app_note_folders(id, workspace_id, parent_id, name, sort_order, props_def, table_view) values
    ('${ROOT}','${WS}',null,'식물',0,'[{"id":"p_start","name":"심은 때","type":"date"},{"id":"p_group","name":"구분","type":"select","options":[{"id":"o_mine","name":"내 식물"},{"id":"o_seen","name":"길에서 본 식물"}]},{"id":"p_reason","name":"보낸 사유","type":"select","options":[{"id":"o_gift","name":"나눔"}]},{"id":"p_old","name":"구분","type":"select","removed":true,"options":[]}]','{"life":"plants"}'),
    ('${SUB}','${WS}','${ROOT}','베란다',0,null,null);
  insert into public.app_notes(id, workspace_id, kind, title, raw_text, metadata, props, attachments) values
    ('${PLANT}','${WS}','note','가상나무','', '{"folder_id":"${SUB}","folder":"베란다"}', null, '[{"drive_file_id":"fileA","mime_type":"image/jpeg"},{"drive_file_id":"fileB","mime_type":"image/jpeg"},{"drive_file_id":"fileC","mime_type":"image/jpeg"}]'),
    ('${PAST}','${WS}','note','보낸나무','', '{"folder_id":"${ROOT}","folder":"식물"}', '{"p_reason":"o_gift"}', null),
    ('${SEENP}','${WS}','note','길가풀','', '{"folder_id":"${ROOT}","folder":"식물"}', '{"p_group":"o_seen"}', null),
    ('${OUTSIDE}','${WS}','note','그냥 노트','', '{}', null, '[{"drive_file_id":"fileA"}]');
`;

test('tg-bot life DB: 적용 파일·다섯 도구 동작·되돌리기', { timeout: 300000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'tgb-life-pg-')), sock = createServer();
  await new Promise(r => sock.listen(0, '127.0.0.1', r)); const port = sock.address().port; await new Promise(r => sock.close(r));
  const password = randomBytes(24).toString('hex');
  await chmod(directory, 0o777); // root로 돌 때 DB 사용자(postgres)가 그 아래에 자료 폴더를 만들 수 있게
  const cluster = new EmbeddedPostgres({ databaseDir: join(directory, 'data'), user: 'postgres', password, port, persistent: false, createPostgresUser: false, autoRehydrateSymlinks: true, initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {}, onError: () => {} });
  let pool;
  try {
    await cluster.initialise(); await cluster.start();
    pool = trackPool(new pg.Pool({ host: '127.0.0.1', port, user: 'postgres', password, database: 'postgres', ssl: false, max: 2 }));
    await pool.query(base);
    for (const name of ['app_mcp_arg', 'app_mcp_uuid', 'app_mcp_w_text', 'app_mcp_w_version', 'app_mcp_w_keys', 'app_mcp_w_pick', 'app_repeat_data_ok']) await pool.query(await lastSource(name));
    const TOOLS = ['tgb_habits_week', 'tgb_habit_set', 'tgb_plants_list', 'tgb_plant_add', 'tgb_plant_record_add'];
    const migration = await read('supabase/migrations/20261226040000_tg_bot_life.sql');
    // 한국 날짜를 부를 때마다 센다: 시작할 때 정한 '내일'은 시험 도중 자정을 넘기면 오늘이 되어 앞날 거절을 못 본다.
    const seoulDay = async (plus = 0) => (await pool.query("select to_char((now() at time zone 'Asia/Seoul')::date + $1::int, 'YYYY-MM-DD') d", [plus])).rows[0].d;
    const today = (await pool.query("select to_char((now() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD') d, to_char((now() at time zone 'Asia/Seoul')::date - 1, 'YYYY-MM-DD') y")).rows[0];
    const yes = async file => { for (const r of (await pool.query(await read(`docs/20261226040000_tg_bot_life.${file}`))).rows) assert.equal(r.value, '예', `${file}: ${r.item}`); };

    await t.test('자리(NOT_READY)가 없으면 멈추고 아무것도 바꾸지 않는다', async () => {
      const c = await pool.connect();
      try { await assert.rejects(c.query(migration), /TG_BOT_LIFE_PREREQUISITE_CHANGED/); await c.query('rollback'); } finally { c.release(); }
      assert.equal((await pool.query("select to_regprocedure('private.app_mcp_w_tgb_plant_ctx(uuid)') f")).rows[0].f, null);
    });

    for (const name of TOOLS) await pool.query(stub(name));
    // 되돌리기(tgb_undo)의 바탕 판: 생활 migration이 원문 해시를 보고 같은 서명으로 다시 만든다. 바탕 파일의 원문을 그대로 싣는다
    //   (습관·식물 되돌리기 동작은 진짜 문지기·호출 기록이 있는 tests/auth-handoff/tg-bot-db-all.test.mjs가 본다).
    {
      const baseSql = await read('supabase/migrations/20261226000000_tg_bot_db.sql');
      const i = baseSql.indexOf('create function private.app_mcp_w_tgb_undo(p_args jsonb)'), j = baseSql.indexOf('\n$$;', i);
      assert.ok(i > 0 && j > i);
      await pool.query(baseSql.slice(i, j + 4) + '\nrevoke all on function private.app_mcp_w_tgb_undo(jsonb) from public, anon, service_role; grant execute on function private.app_mcp_w_tgb_undo(jsonb) to authenticated;');
    }
    await pool.query(seed);
    await yes('precheck.sql');
    await pool.query(await read('docs/20261226040000_tg_bot_life.snapshot.sql'));
    await pool.query(migration);
    await yes('postcheck.sql');

    // 봇 위임 열쇠 흉내: authenticated 역할 + 문지기 설정(작업공간·봇 연결·생활 허용·잠금).
    await pool.query('grant select, insert, update on all tables in schema public to authenticated;');
    const call = async (tool, args, set = {}) => {
      const s = { bot: 'on', life: 'on', ws: WS, locks: '', ...set }, c = await pool.connect();
      try {
        await c.query('begin');
        for (const [k, v] of Object.entries(s)) await c.query('select set_config($1, $2, true)', [`test.${k}`, v]);
        await c.query('set local role authenticated');
        const r = await c.query(`select private.app_mcp_w_${tool}($1::jsonb) r`, [JSON.stringify(args)]);
        await c.query('commit');
        return r.rows[0].r.result;
      } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
    };
    const fails = (tool, args, message, set) => assert.rejects(call(tool, args, set), e => { assert.equal(e.message, message); return true; });
    const rows = async sql => (await pool.query(sql)).rows;
    const logs = async () => (await rows('select tool, kind, action from public.app_mcp_write_log')).map(r => `${r.tool}:${r.kind}:${r.action}`);

    await t.test('문지기·허용 확인: 봇 연결이 아니거나 생활 기능이 없으면 다섯 도구 모두 NOT_ALLOWED, 쓰기 0건', async () => {
      const args = { tgb_habits_week: {}, tgb_habit_set: { track_id: GYM, day: today.d, mode: 'new' }, tgb_plants_list: {}, tgb_plant_add: { title: '가상풀' }, tgb_plant_record_add: { note_id: PLANT, memo: '가짜' } };
      for (const tool of TOOLS) { await fails(tool, args[tool], 'NOT_ALLOWED', { bot: 'off' }); await fails(tool, args[tool], 'NOT_ALLOWED', { life: 'off' }); }
      assert.deepEqual(await rows('select 1 from public.app_repeat_checks union all select 1 from public.app_mcp_write_log union all select 1 from public.app_note_timeline'), []);
      assert.equal((await rows('select count(*)::int n from public.app_notes'))[0].n, 4);
    });

    await t.test('습관 목록: 보관·휴지통·남의 것은 없다', async () => {
      const near = [await seoulDay()], r = await call('tgb_habits_week', { from: today.y, to: today.d });
      near.push(await seoulDay()); // 부르는 사이 자정을 넘기면 앞뒤 가운데 하나다
      assert.deepEqual(r.tracks.map(x => x.name), ['근력', '음주', '러닝', '식사', '걷기', '독서']);
      assert.ok(near.includes(r.today), r.today);
      await fails('tgb_habits_week', { from: today.d, to: today.y }, 'BAD_INPUT');
      await fails('tgb_habits_week', { to: await seoulDay(1) }, 'BAD_INPUT');
      await fails('tgb_habits_week', { extra: 1 }, 'BAD_INPUT');
    });

    await t.test('근력·음주: 앱과 같은 했음 줄 한 줄, 같은 날이면 쓰지 않고 지금 값, 바꾸기는 판이 같을 때만', async () => {
      const a = await call('tgb_habit_set', { track_id: GYM, day: today.d, mode: 'new' });
      assert.equal(a.action, 'set'); assert.equal(a.fresh, true); assert.equal(a.id, GYM);
      const again = await call('tgb_habit_set', { track_id: GYM, day: today.d, mode: 'new' });
      assert.equal(again.exists, true); assert.equal(again.action, 'none');
      await fails('tgb_habit_set', { track_id: GYM, day: today.y, mode: 'new', num: 2 }, 'BAD_INPUT');
      const d = await call('tgb_habit_set', { track_id: DRINK, day: today.y, mode: 'new', num: 1 });
      const ask = await call('tgb_habit_set', { track_id: DRINK, day: today.y, mode: 'new', num: 3 });
      assert.deepEqual([ask.exists, Number(ask.check.num), ask.version], [true, 1, d.version]);
      await fails('tgb_habit_set', { track_id: DRINK, day: today.y, mode: 'replace', num: 3, base_version: '2020-01-01T00:00:00Z' }, 'CHANGED');
      await fails('tgb_habit_set', { track_id: DRINK, day: today.y, mode: 'replace', num: 3 }, 'CHANGED');
      const done = await call('tgb_habit_set', { track_id: DRINK, day: today.y, mode: 'replace', num: 3, base_version: ask.version });
      assert.equal(done.action, 'edit'); assert.equal(done.fresh, false);
      await fails('tgb_habit_set', { track_id: DRINK, day: today.d, mode: 'new', num: 4 }, 'BAD_INPUT');
      await fails('tgb_habit_set', { track_id: DRINK, day: today.d, mode: 'new' }, 'BAD_INPUT');
      assert.deepEqual(await rows(`select track_id, day::text, num::int, minutes, memo from public.app_repeat_checks order by day`),
        [{ track_id: DRINK, day: today.y, num: 3, minutes: null, memo: null }, { track_id: GYM, day: today.d, num: null, minutes: null, memo: null }]);
    });

    await t.test('숫자 칸 체크: 더하기는 더하고 바꾸기는 바꾼다', async () => {
      const a = await call('tgb_habit_set', { track_id: READ, day: today.d, mode: 'new', num: 30 });
      const b = await call('tgb_habit_set', { track_id: READ, day: today.d, mode: 'add', num: 12, base_version: a.version });
      assert.equal(b.action, 'add');
      assert.equal((await rows(`select num::int n from public.app_repeat_checks where track_id = '${READ}'`))[0].n, 42);
      await call('tgb_habit_set', { track_id: READ, day: today.d, mode: 'replace', num: 5, base_version: b.version });
      assert.equal((await rows(`select num::int n from public.app_repeat_checks where track_id = '${READ}'`))[0].n, 5);
      await fails('tgb_habit_set', { track_id: READ, day: today.y, mode: 'new', minutes: 10 }, 'BAD_INPUT'); // 그 습관에 없는 칸
    });

    await t.test('달리기: 기록 줄(종목·m·초) + 그날 했음, 같은 날 더하기·바꾸기(옛 줄은 휴지통 칸)', async () => {
      const a = await call('tgb_habit_set', { track_id: RUN, day: today.d, mode: 'new', distance: 5.2, seconds: 1710 });
      assert.equal(a.action, 'create'); assert.notEqual(a.id, RUN);
      assert.deepEqual((await rows(`select kind, data from public.app_repeat_entries where id = '${a.id}'`))[0], { kind: 'distance', data: { sport: 'run', meters: 5200, seconds: 1710 } });
      assert.equal((await rows(`select count(*)::int n from public.app_repeat_checks where track_id = '${RUN}' and day = '${today.d}'`))[0].n, 1);
      const ask = await call('tgb_habit_set', { track_id: RUN, day: today.d, mode: 'new', distance: 3, seconds: 900 });
      assert.deepEqual([ask.exists, ask.count], [true, 1]);
      await fails('tgb_habit_set', { track_id: RUN, day: today.d, mode: 'add', distance: 3, seconds: 900, base_version: ask.version, base_count: 2 }, 'CHANGED');
      const add = await call('tgb_habit_set', { track_id: RUN, day: today.d, mode: 'add', distance: 3, seconds: 900, base_version: ask.version, base_count: 1 });
      await fails('tgb_habit_set', { track_id: RUN, day: today.d, mode: 'replace', distance: 10, seconds: 3600, base_version: ask.version, base_count: 1 }, 'CHANGED'); // 그사이 한 줄 늘었다
      const rep = await call('tgb_habit_set', { track_id: RUN, day: today.d, mode: 'replace', distance: 10, seconds: 3600, base_version: add.version, base_count: 2 });
      assert.equal(rep.action, 'edit');
      assert.deepEqual(await rows(`select (data ->> 'meters')::int m, deleted_at is not null gone from public.app_repeat_entries where track_id = '${RUN}' order by created_at`),
        [{ m: 5200, gone: true }, { m: 3000, gone: true }, { m: 10000, gone: false }]);
      await fails('tgb_habit_set', { track_id: RUN, day: today.y, mode: 'new', distance: 5 }, 'BAD_INPUT'); // 시간 없음
      await fails('tgb_habit_set', { track_id: RUN, day: await seoulDay(1), mode: 'new', distance: 5, seconds: 60 }, 'BAD_INPUT'); // 앞날
    });

    await t.test('식사: 끼니 하루 포함, 같은 끼니·하루와 끼니가 섞이면 묻는다, 틀린 줄은 만들지 않는다', async () => {
      const items = [{ name: '가짜덮밥', amount: '1인분', kcal: 600, carb_g: 80, protein_g: 20, fat_g: 15 }];
      const a = await call('tgb_habit_set', { track_id: MEAL, day: today.d, mode: 'new', slot: 'lunch', items });
      assert.deepEqual((await rows(`select data from public.app_repeat_entries where id = '${a.id}'`))[0].data, { slot: 'lunch', items });
      assert.equal((await call('tgb_habit_set', { track_id: MEAL, day: today.d, mode: 'new', slot: 'dinner', items })).action, 'create'); // 다른 끼니는 그냥 더함
      assert.equal((await call('tgb_habit_set', { track_id: MEAL, day: today.d, mode: 'new', slot: 'lunch', items })).exists, true);
      const mix = await call('tgb_habit_set', { track_id: MEAL, day: today.d, mode: 'new', slot: 'day', items });
      assert.deepEqual([mix.exists, mix.count], [true, 2]);
      const rep = await call('tgb_habit_set', { track_id: MEAL, day: today.d, mode: 'replace', slot: 'day', items, base_version: mix.version, base_count: 2 });
      assert.equal(rep.action, 'edit');
      assert.deepEqual(await rows(`select data ->> 'slot' s from public.app_repeat_entries where track_id = '${MEAL}' and deleted_at is null`), [{ s: 'day' }]);
      for (const bad of [[{ name: '가짜', kcal: 99999 }], [{ name: '', kcal: 1 }], [{ name: '가짜', sugar: 3 }], [{ name: '가짜', kcal: '많음' }], []]) {
        await fails('tgb_habit_set', { track_id: MEAL, day: today.y, mode: 'new', slot: 'lunch', items: bad }, 'BAD_INPUT');
      }
      await fails('tgb_habit_set', { track_id: MEAL, day: today.y, mode: 'new', slot: 'supper', items }, 'BAD_INPUT');
      assert.equal((await rows(`select count(*)::int n from public.app_repeat_entries where track_id = '${MEAL}' and day = '${today.y}'`))[0].n, 0);
    });

    await t.test('걷기·휴지통·남의 습관은 적지 않는다', async () => {
      await fails('tgb_habit_set', { track_id: WALK, day: today.d, mode: 'new' }, 'BAD_INPUT');
      await fails('tgb_habit_set', { track_id: GONE, day: today.d, mode: 'new' }, 'NOT_FOUND');
      await fails('tgb_habit_set', { track_id: FOREIGN, day: today.d, mode: 'new' }, 'NOT_FOUND');
      await fails('tgb_habit_set', { track_id: GYM, day: today.d, mode: 'wipe' }, 'BAD_INPUT');
    });

    await t.test('식물 목록: 폴더 나무 안 노트만, 지난 식물은 빼고, 길에서 본 식물 표시', async () => {
      const r = await call('tgb_plants_list', {});
      assert.deepEqual([r.ready, r.seen_ready], [true, true]);
      assert.deepEqual(r.plants.map(p => [p.title, p.seen]).sort(), [['가상나무', false], ['길가풀', true]]);
      await fails('tgb_plants_list', {}, 'LOCKED', { locks: JSON.stringify({ covered: [ROOT] }) });
      assert.deepEqual(await call('tgb_plants_list', {}, { ws: OTHER }), { ok: true, ready: false, seen_ready: false, plants: [] });
    });

    await t.test('새 식물: 앱과 같은 노트 한 장(폴더·칸 값), 폴더가 없으면 만들지 않는다', async () => {
      const mine = await call('tgb_plant_add', { title: '  가상  고무나무 ', day: today.y });
      const seen = await call('tgb_plant_add', { title: '가상꽃', seen: true });
      assert.deepEqual(await rows(`select title, raw_text, kind, metadata, props from public.app_notes where id in ('${mine.id}', '${seen.id}') order by title`), [
        { title: '가상 고무나무', raw_text: '', kind: 'note', metadata: { folder_id: ROOT, folder: '식물' }, props: { p_start: today.y } },
        { title: '가상꽃', raw_text: '', kind: 'note', metadata: { folder_id: ROOT, folder: '식물' }, props: { p_group: 'o_seen' } }]);
      assert.deepEqual(await call('tgb_plant_add', { title: '가상풀' }, { ws: OTHER }), { ok: true, action: 'none', reason: 'no_folder' });
      await fails('tgb_plant_add', { title: '' }, 'BAD_INPUT');
      await fails('tgb_plant_add', { title: '가상풀', day: await seoulDay(1) }, 'BAD_INPUT');
      await fails('tgb_plant_add', { title: '가상풀' }, 'LOCKED', { locks: JSON.stringify({ covered: [ROOT] }) });
    });

    await t.test('식물 기록: 찍은 날 줄, 같은 날 사진은 한 줄에 더하고 이미 든 사진은 뺀다, 첨부가 아닌 사진은 거절', async () => {
      const a = await call('tgb_plant_record_add', { note_id: PLANT, day: today.y, photos: ['fileA'], memo: '새 잎' });
      assert.deepEqual([a.action, a.fresh], ['create', true]);
      const b = await call('tgb_plant_record_add', { note_id: PLANT, day: today.y, photos: ['fileA', 'fileB'], memo: '새 잎' });
      assert.deepEqual([b.action, b.id, b.fresh], ['append', a.id, false]);
      assert.equal((await call('tgb_plant_record_add', { note_id: PLANT, day: today.y, photos: ['fileB'] })).action, 'none');
      const c = await call('tgb_plant_record_add', { note_id: PLANT, day: today.y, photos: ['fileB'], memo: '물 줌' });
      assert.equal(c.action, 'append');
      assert.deepEqual(await rows(`select day::text, memo, photo_files, version, pieces from public.app_note_timeline where note_id = '${PLANT}'`),
        [{ day: today.y, memo: '새 잎\n물 줌', photo_files: ['fileA', 'fileB'], version: 3, pieces: null }]);
      const free = await call('tgb_plant_record_add', { note_id: PLANT, photos: ['fileC'] });
      assert.equal(free.action, 'create'); // 날짜 없으면 오늘, 새 줄
      assert.equal((await call('tgb_plant_record_add', { note_id: PLANT, day: today.y, memo: '글만' })).action, 'create'); // 글만 있으면 늘 새 줄
      // 조각 순서를 쓴 줄에는 더하지 않는다.
      await pool.query(`update public.app_note_timeline set pieces = '[{"t":"photo","id":"fileC"}]' where id = '${free.id}'`);
      const d = await call('tgb_plant_record_add', { note_id: PLANT, photos: ['fileA'] });
      assert.equal(d.action, 'create');
      await fails('tgb_plant_record_add', { note_id: PLANT, photos: ['other'] }, 'BAD_INPUT');
      await fails('tgb_plant_record_add', { note_id: PLANT }, 'BAD_INPUT');
      await fails('tgb_plant_record_add', { note_id: PLANT, day: await seoulDay(1), memo: '가짜' }, 'BAD_INPUT');
      await fails('tgb_plant_record_add', { note_id: OUTSIDE, photos: ['fileA'] }, 'NOT_FOUND'); // 식물 폴더 밖 노트
      await fails('tgb_plant_record_add', { note_id: PLANT, memo: '가짜' }, 'LOCKED', { locks: JSON.stringify({ covered: [ROOT] }) });
    });

    await t.test('쓰기마다 기록 1행(본문 없음), 읽기는 남기지 않는다', async () => {
      const all = await logs();
      for (const want of ['tgb_habit_set:habit:set', 'tgb_habit_set:habit:create', 'tgb_habit_set:habit:add', 'tgb_habit_set:habit:edit', 'tgb_plant_add:note:create',
        'tgb_plant_record_add:plant_record:create', 'tgb_plant_record_add:plant_record:append']) assert.ok(all.includes(want), want);
      assert.ok(all.every(x => !x.startsWith('tgb_habits_week') && !x.startsWith('tgb_plants_list')));
    });

    const STEPS = '20270131001000_tg_bot_habit_steps';
    await t.test('걷기 줄(20270131001000): 앞 판은 빼고 주고, 적용하면 걸음까지 준다 · 문지기·권한 그대로 · 되돌리기', async () => {
      const values = async file => Object.fromEntries((await pool.query(await read(`docs/${STEPS}.${file}.sql`))).rows.map(r => [r.item, r.value]));
      const ok = got => { for (const [item, value] of Object.entries(got)) assert.ok(item.endsWith('hash') ? /^[0-9a-f]{32}$/.test(value) : value === '예', `${item}: ${value}`); return got; };
      const sql = await read(`supabase/migrations/${STEPS}.sql`), back = await read(`docs/${STEPS}.rollback.sql`);
      await pool.query(`insert into public.app_repeat_entries(workspace_id, track_id, day, kind, data) values ('${WS}','${WALK}','${today.y}','steps','{"steps":4321}')`);
      const week = async () => { const r = await call('tgb_habits_week', { from: today.y, to: today.d }); return { all: r, walk: r.entries.filter(e => e.track_id === WALK).map(e => [e.kind, e.data.steps]), check: r.checks.filter(c => c.track_id === WALK).length }; };
      const old = await week();
      assert.deepEqual([old.walk, old.check], [[], 1]); // 고장: 그날 '했음' 줄만 가고 걸음은 빠진다
      const pre = ok(await values('precheck'));
      await pool.query(await read(`docs/${STEPS}.snapshot.sql`));
      ok(await values('postcheck'));
      await pool.query(sql);
      const post = ok(await values('postcheck'));
      for (const k of Object.keys(pre).filter(x => x.endsWith('hash'))) assert.equal(post[k], pre[k], k);
      const now = await week();
      assert.deepEqual([now.walk, now.check], [[['steps', 4321]], 1]);
      assert.deepEqual(now.all.entries.filter(e => e.track_id !== WALK), old.all.entries); // 다른 습관 줄은 그대로
      assert.match(weekText(now.all), /걷기 ●○ 1일 · 평균 4,321보/); // 봇 글까지
      await pool.query(`update public.app_repeat_entries set deleted_at = now() where track_id = '${WALK}'`);
      assert.deepEqual((await week()).walk, []); // 휴지통 줄은 주지 않는다
      await fails('tgb_habits_week', {}, 'NOT_ALLOWED', { bot: 'off' });
      await fails('tgb_habits_week', {}, 'NOT_ALLOWED', { life: 'off' });
      await fails('tgb_habits_week', { from: '2020-01-01', to: '2020-03-03' }, 'BAD_INPUT');
      const stop = async (q, re) => { const c = await pool.connect(); try { await assert.rejects(c.query(q), re); await c.query('rollback'); } finally { c.release(); } };
      await stop(sql, /TG_BOT_HABIT_STEPS_PREREQUISITE_CHANGED/); // 두 번 적용하지 않는다
      await pool.query(back);
      ok(await values('precheck')); ok(await values('postcheck'));
      // 운영 함수가 저장소 판과 다르면 사전 확인이 '아니오'이고 적용도 멈춘다.
      const def = (await rows("select pg_get_functiondef('private.app_mcp_w_tgb_habits_week(jsonb)'::regprocedure) d"))[0].d;
      await pool.query(def.replace('v_to - v_from > 61', 'v_to - v_from > 60'));
      assert.equal((await values('precheck'))['habits week function is the repository version'], '아니오');
      await stop(sql, /TG_BOT_HABIT_STEPS_PREREQUISITE_CHANGED/);
      await pool.query(def);
      ok(await values('precheck'));
    });

    await t.test('되돌리기 파일: 다섯 함수가 다시 NOT_READY 자리, 도우미·기록 1행 없음, 적은 줄은 그대로', async () => {
      const before = (await rows('select count(*)::int n from public.app_repeat_checks'))[0].n;
      await pool.query(await read('docs/20261226040000_tg_bot_life.rollback.sql'));
      await fails('tgb_habits_week', {}, 'NOT_READY');
      await fails('tgb_habit_set', { track_id: GYM, day: today.d, mode: 'new' }, 'NOT_READY');
      assert.equal((await rows("select to_regprocedure('private.app_mcp_w_tgb_life_day(jsonb,text)') f"))[0].f, null);
      assert.equal((await rows("select count(*)::int n from supabase_migrations.schema_migrations where version = '20261226040000'"))[0].n, 0);
      assert.equal((await rows('select count(*)::int n from public.app_repeat_checks'))[0].n, before);
      await yes('precheck.sql');
      await pool.query(migration); // 다시 적용할 수 있다
      await yes('postcheck.sql');
    });
  } finally {
    await closePool(pool).catch(() => {});
    await cluster.stop().catch(() => {});
  }
});
