// 텔레그램 봇 '생활'(습관·식물) 기능 모듈 시험. 설계 docs/design/tg-bot-commands.md 2.4절·10절, 약속 docs/design/tg-bot-build.md 3절.
// DB·텔레그램·드라이브 없이 가짜 ctx로 돈다. 이름은 모두 가짜다. 기준 시각은 2026-12-24(목) 06:35 한국 시간.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { feature, deps, pickTrack, mealItems, weekText, holdFiles } from '../supabase/functions/_shared/tg-bot/features/life.mjs';
import { parseMessage } from '../supabase/functions/_shared/tg-bot/commands.mjs';
import { parseMealPaste as appPaste } from '../app/repeat-meal-paste.mjs';
import { stepsValue as appSteps } from '../app/repeat-steps-model.mjs';
import { habitData, habitView } from '../app/habit-view.mjs';
import { parseMealPaste, exifTakenAt, parseDuration, stepsValue } from '../supabase/functions/_shared/tg-bot/life-app-copies.mjs';

const NOW = new Date('2026-12-24T06:35:00+09:00');
const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const T = { gym: 't-gym', drink: 't-drink', run: 't-run', meal: 't-meal', walk: 't-walk', read: 't-read' };
const TRACKS = [
  { id: T.gym, name: '근력', shape: 'sets', cadence: 'weekly_n', per_week: 3, fields: {} },
  { id: T.drink, name: '음주', shape: 'drink', cadence: 'log', fields: {} },
  { id: T.run, name: '러닝', shape: 'distance', cadence: 'weekly_n', per_week: 2, fields: {} },
  { id: T.meal, name: '식사', shape: 'meal', cadence: 'daily', fields: {} },
  { id: T.walk, name: '걷기', shape: 'steps', cadence: 'daily', fields: {} },
  { id: T.read, name: '독서', shape: 'check', cadence: 'daily', fields: {} },
];
const TABLE = ['| 메뉴 | 칼로리 | 탄수화물 | 단백질 | 지방 |', '|---|---|---|---|---|', '| 가짜덮밥 | 600 | 80 | 20 | 15 |', '| 가짜국 | 120 | 10 | 8 | 4 |', '| 합계 | 720 | 90 | 28 | 19 |'].join('\n');

// DB 도구 흉내(20261226040000의 뜻만): 같은 날 있으면 new는 쓰지 않고 지금 값·판, add·replace는 판이 같을 때만.
function fakeCtx({ tracks = TRACKS, allow = true, plants = null, files = {} } = {}) {
  const st = { checks: new Map(), entries: [], calls: [], fileReads: [], attached: [], records: [], ver: 0, notes: 0 };
  const v = () => `2026-12-24T00:00:0${++st.ver}.000000+00:00`;
  const scope = (t, a) => st.entries.filter(e => e.track === t.id && e.day === a.day && !e.gone && (t.shape === 'distance' || e.data.slot === a.slot || (a.slot === 'day') !== (e.data.slot === 'day')));
  const ok = result => ({ ok: true, data: result });
  const tools = {
    tgb_habits_week: a => ok({ ok: true, today: '2026-12-24', from: a.from || '2026-12-20', to: a.to || '2026-12-24', tracks,
      checks: [...st.checks].map(([k, c]) => ({ track_id: k.split('|')[0], day: k.split('|')[1], ...c })), entries: st.entries.filter(e => !e.gone).map(e => ({ id: e.id, track_id: e.track, day: e.day, kind: e.kind, data: e.data })) }),
    tgb_habit_set: a => {
      const t = tracks.find(x => x.id === a.track_id);
      if (!t) return { ok: false, code: 'NOT_FOUND' };
      if (t.shape === 'steps') return { ok: false, code: 'BAD_INPUT' };
      if (t.shape === 'distance' || t.shape === 'meal') {
        if (t.shape === 'distance' && !(a.seconds > 0)) return { ok: false, code: 'BAD_INPUT' };
        const had = scope(t, a), max = had.map(e => e.version).sort().at(-1);
        if (a.mode === 'new' && had.length) return ok({ ok: true, kind: 'habit', id: t.id, day: a.day, action: 'none', exists: true, version: max, count: had.length });
        if (a.mode !== 'new' && (!had.length || a.base_version !== max || a.base_count !== had.length)) return { ok: false, code: 'CHANGED' };
        if (a.mode === 'replace') for (const e of had) e.gone = true;
        const e = { id: `e${st.entries.length + 1}`, track: t.id, day: a.day, kind: t.shape, version: v(), data: t.shape === 'meal' ? { slot: a.slot, items: a.items } : { sport: 'run', meters: Math.round(a.distance * 1000), seconds: a.seconds } };
        st.entries.push(e); st.checks.set(`${t.id}|${a.day}`, st.checks.get(`${t.id}|${a.day}`) || { num: null, version: v() });
        return ok({ ok: true, kind: 'habit', id: e.id, track_id: t.id, day: a.day, version: e.version, action: a.mode === 'new' ? 'create' : a.mode === 'add' ? 'add' : 'edit', fresh: a.mode === 'new' });
      }
      const key = `${t.id}|${a.day}`, c = st.checks.get(key);
      if (a.mode === 'new' && c) return ok({ ok: true, kind: 'habit', id: t.id, day: a.day, action: 'none', exists: true, version: c.version, count: 1, check: { num: c.num, minutes: null, memo: null } });
      if (a.mode !== 'new' && (!c || c.version !== a.base_version)) return { ok: false, code: 'CHANGED' };
      const row = { num: a.num ?? c?.num ?? null, version: v() };
      st.checks.set(key, row);
      return ok({ ok: true, kind: 'habit', id: t.id, track_id: t.id, day: a.day, version: row.version, action: a.mode === 'new' ? 'set' : 'edit', fresh: a.mode === 'new' });
    },
    tgb_plants_list: () => ok(plants === null ? { ok: true, ready: false, seen_ready: false, plants: [] } : { ok: true, ready: true, seen_ready: true, plants }),
    tgb_plant_add: a => { st.notes++; return ok({ ok: true, kind: 'note', id: `n-new${st.notes}`, version: v(), action: 'create', seen: a.seen === true }); },
    tgb_plant_record_add: a => { st.records.push(a); return ok({ ok: true, kind: 'plant_record', id: `r${st.records.length}`, note_id: a.note_id, day: a.day, version: v(), action: 'create', fresh: true }); },
  };
  const ctx = {
    st, userId: 'u', workspaceId: 'w',
    now: () => NOW,
    appUrl: path => `https://app.example/${path}`,
    tool: async (name, args) => { st.calls.push({ name, args }); if (!allow) return { ok: false, code: 'NOT_ALLOWED' }; return tools[name] ? tools[name](args) : { ok: false, code: 'NOT_READY' }; },
    file: async (id, max) => { st.fileReads.push(id); return files[id] ? { ok: true, bytes: files[id], name: 'x.jpg', mime: 'image/jpeg' } : { ok: false }; },
  };
  return ctx;
}
const cmdOf = text => parseMessage(text, { now: NOW });
const run = (ctx, text) => feature.commands[cmdOf(text).name].run(ctx, cmdOf(text));
const writes = ctx => ctx.st.calls.filter(c => c.name === 'tgb_habit_set');
const press = (ctx, reply, label) => { const b = reply.buttons.flat().find(x => x.label === label); assert.ok(b, `단추 ${label}`); return feature.actions[b.action](ctx, b.data); };

// EXIF 찍은 때가 든 아주 작은 JPEG.
function jpegWithTaken(text) {
  const ascii = new TextEncoder().encode(`${text}\0`);
  const tiff = new Uint8Array(8 + 2 + 12 + 4 + 2 + 12 + 4 + ascii.length), dv = new DataView(tiff.buffer);
  tiff.set([0x49, 0x49, 0x2a, 0x00]); dv.setUint32(4, 8, true);
  dv.setUint16(8, 1, true); dv.setUint16(10, 0x8769, true); dv.setUint16(12, 4, true); dv.setUint32(14, 1, true); dv.setUint32(18, 26, true); dv.setUint32(22, 0, true);
  dv.setUint16(26, 1, true); dv.setUint16(28, 0x9003, true); dv.setUint16(30, 2, true); dv.setUint32(32, ascii.length, true); dv.setUint32(36, 44, true); dv.setUint32(40, 0, true);
  tiff.set(ascii, 44);
  const head = [0xff, 0xd8, 0xff, 0xe1, ((tiff.length + 8) >> 8) & 255, (tiff.length + 8) & 255, 0x45, 0x78, 0x69, 0x66, 0, 0];
  return new Uint8Array([...head, ...tiff, 0xff, 0xd9]);
}
const filesApi = ctx => ({ attachToRecord: async (c, a) => {
  if (a.file.fileId === 'big') return { ok: false, code: 'TOO_LARGE' };
  ctx.st.attached.push(a); return { ok: true, attachment: { name: 'x.jpg', fileId: `drive-${a.file.fileId}` }, version: `v-after-${a.file.fileId}` };
} });

// ───────── 모양 ─────────

test('기능 모양: 약속대로 id·commands·actions, 명령은 명령 풀기 모듈에 있는 이름만', async () => {
  assert.equal(feature.id, 'life');
  assert.deepEqual(Object.keys(feature.commands).sort(), ['근력', '달리기', '습관', '식사', '음주'].sort());
  const { COMMANDS } = await import('../supabase/functions/_shared/tg-bot/commands.mjs');
  for (const name of Object.keys(feature.commands)) { assert.ok(COMMANDS.some(c => c.name === name), name); assert.equal(typeof feature.commands[name].run, 'function'); assert.ok(feature.commands[name].help); }
  assert.ok(feature.actions['life.plantPhoto']);
  for (const a of Object.keys(feature.actions)) assert.match(a, /^life\.[a-zA-Z]+$/);
});

// ───────── 습관 ─────────

test('근력: 오늘 한 날로 표시, 방금 만든 것이라 되돌리기(tgb_undo)가 붙는다', async () => {
  const ctx = fakeCtx(), r = await run(ctx, '근력');
  assert.deepEqual(writes(ctx).map(c => c.args), [{ track_id: T.gym, day: '2026-12-24', mode: 'new' }]);
  assert.match(r.text, /근력 한 날로 표시 · 오늘 적었어요/);
  assert.equal(r.record.kind, 'habit');
  assert.deepEqual(r.record.undo, { tool: 'tgb_undo', args: { kind: 'habit', id: T.gym, day: '2026-12-24', version: r.record.version } });
});

test('어제 근력 · 12/22 근력: 그날로 적는다', async () => {
  const ctx = fakeCtx();
  assert.match((await run(ctx, '어제 근력')).text, /12\/23 적었어요/);
  await run(ctx, '12/22 근력');
  assert.deepEqual(writes(ctx).map(c => c.args.day), ['2026-12-23', '2026-12-22']);
});

test('앞날은 저장 전에 거절한다(도구를 부르지 않는다)', async () => {
  const ctx = fakeCtx(), r = await run(ctx, '내일 근력');
  assert.match(r.text, /앞날에는 적을 수 없어요/);
  assert.equal(ctx.st.calls.length, 0);
});

test('같은 날 두 번: 근력은 이미 표시됨만 알리고, 쓰기는 한 번뿐', async () => {
  const ctx = fakeCtx();
  await run(ctx, '근력');
  const r = await run(ctx, '근력');
  assert.match(r.text, /이미 한 날로 표시돼 있어요/);
  assert.equal(r.buttons, undefined); assert.equal(r.record, undefined);
  assert.equal(ctx.st.checks.size, 1);
});

test('음주: 단계는 num 1~3, 같은 날 다른 단계면 [바꾸기]만 묻고 누르면 바뀐다(되돌리기 단추 없음)', async () => {
  const ctx = fakeCtx();
  await run(ctx, '음주 조금');
  assert.equal(writes(ctx)[0].args.num, 1);
  const ask = await run(ctx, '음주 많이');
  assert.match(ask.text, /이미 '조금'/);
  assert.deepEqual(ask.buttons.flat().map(b => b.label), ['바꾸기']);
  assert.equal(ctx.st.checks.get(`${T.drink}|2026-12-24`).num, 1); // 묻는 동안 그대로
  const done = await press(ctx, ask, '바꾸기');
  assert.match(done.text, /바꿨어요[\s\S]*앱에서 고쳐/);
  assert.equal(done.record, undefined);
  assert.equal(ctx.st.checks.get(`${T.drink}|2026-12-24`).num, 3);
  assert.match((await run(ctx, '음주 많이')).text, /이미 '많이'/);
  assert.match((await run(ctx, '음주 왕창')).text, /조금.*적당히.*많이/);
});

test('[바꾸기]를 누르기 전에 앱에서 바뀌었으면 덮지 않는다(CHANGED)', async () => {
  const ctx = fakeCtx();
  await run(ctx, '음주 조금');
  const ask = await run(ctx, '음주 많이');
  ctx.st.checks.set(`${T.drink}|2026-12-24`, { num: 2, version: 'other' }); // 그사이 앱에서 고침
  const r = await press(ctx, ask, '바꾸기');
  assert.match(r.text, /그사이 기록이 바뀌었어요/);
  assert.equal(ctx.st.checks.get(`${T.drink}|2026-12-24`).num, 2);
});

test('달리기: 이름이 다른 거리 습관(하나뿐)을 찾고, 시간이 없으면 묻는다 · 같은 날이면 [더하기] [바꾸기]', async () => {
  const ctx = fakeCtx();
  const ask = await run(ctx, '달리기 5.2');
  assert.match(ask.text, /걸린 시간/); assert.equal(ask.expect.action, 'life.runTime'); assert.equal(writes(ctx).length, 0);
  const done = await feature.actions['life.runTime'](ctx, { ...ask.expect.data, input: cmdOf('28:30') });
  assert.match(done.text, /러닝 5\.2km · 오늘 적었어요/);
  assert.deepEqual(writes(ctx)[0].args, { track_id: T.run, day: '2026-12-24', mode: 'new', distance: 5.2, seconds: 1710 });
  const again = await run(ctx, '달리기 3 20분');
  assert.deepEqual(again.buttons.flat().map(b => b.label), ['더하기', '바꾸기']);
  assert.equal(ctx.st.entries.length, 1);
  await press(ctx, again, '더하기');
  assert.equal(ctx.st.entries.filter(e => !e.gone).length, 2);
  const third = await run(ctx, '달리기 10 1:00:00 바꾸기'); // 낱말로 바로
  assert.match(third.text, /바꿨어요/);
  assert.deepEqual(ctx.st.entries.filter(e => !e.gone).map(e => e.data.meters), [10000]);
  assert.match((await run(ctx, '달리기 많이')).text, /거리\(km\)/);
});

test('식사: 붙여 넣은 표를 앱과 같은 줄로, 끼니 하루 포함, 같은 끼니가 있으면 묻는다', async () => {
  const ctx = fakeCtx();
  const r = await run(ctx, `식사 점심\n${TABLE}`);
  assert.match(r.text, /식사 점심 2줄 · 720kcal · 오늘 적었어요/);
  const a = writes(ctx)[0].args;
  assert.equal(a.slot, 'lunch');
  assert.deepEqual(a.items, appPaste(TABLE).rows.map(x => x.item)); // 앱이 저장하는 줄과 같다
  assert.deepEqual(a.items[0], { name: '가짜덮밥', amount: '1인분', kcal: 600, carb_g: 80, protein_g: 20, fat_g: 15 });
  const ask = await run(ctx, `식사 점심\n${TABLE}`);
  assert.deepEqual(ask.buttons.flat().map(b => b.label), ['더하기', '바꾸기']);
  const day = await run(ctx, `어제 식사 하루\n${TABLE}`);
  assert.match(day.text, /하루 2줄/);
  assert.equal(writes(ctx).at(-1).args.slot, 'day'); assert.equal(writes(ctx).at(-1).args.day, '2026-12-23');
  await run(ctx, `어제 식사\n${TABLE}`); // 지난 날에 끼니를 안 쓰면 하루
  assert.equal(writes(ctx).at(-1).args.slot, 'day');
});

test('영양 표: 표가 아니거나 못 읽는 숫자·모르는 칸이면 아무것도 만들지 않는다', async () => {
  const ctx = fakeCtx();
  assert.match((await run(ctx, '식사 점심')).text, /영양 표를 읽지 못했어요/);
  assert.match((await run(ctx, '식사 점심\n오늘은 덮밥을 먹었다')).text, /영양 표를 읽지 못했어요/);
  assert.match((await run(ctx, '식사 점심\n| 메뉴 | 맛 |\n|---|---|\n| 가짜덮밥 | 좋음 |')).text, /영양 표를 읽지 못했어요/);
  const bad = await run(ctx, '식사 점심\n| 메뉴 | 칼로리 | 단백질 |\n|---|---|---|\n| 가짜덮밥 | 많음 | 20 |\n| 가짜국 | 99999 | 5 |');
  assert.match(bad.text, /숫자를 못 읽은 줄[\s\S]*아무것도 적지 않았어요/);
  assert.match((await run(ctx, `식사 야식\n${TABLE}`)).text, /끼니는/);
  assert.equal(writes(ctx).length, 0);
  assert.equal(mealItems('| 메뉴 | 칼로리 |\n|---|---|\n| =cmd() | -5 |').items, undefined);
  const many = ['| 메뉴 | 칼로리 |', '|---|---|', ...Array.from({ length: 16 }, (_, i) => `| 가짜음식${i} | 10 |`)].join('\n');
  assert.match(mealItems(many).error, /15줄까지/);
});

test('없는 습관·여럿인 습관·걷기는 만들지 않는다', async () => {
  const none = fakeCtx({ tracks: TRACKS.filter(t => t.shape !== 'sets') });
  assert.match((await run(none, '근력')).text, /'근력' 습관이 없어요/);
  const two = fakeCtx({ tracks: [...TRACKS, { id: 't-run2', name: '수영', shape: 'distance', fields: {} }] });
  assert.match((await run(two, '달리기 5 30분')).text, /여럿이에요/);
  const walk = fakeCtx({ tracks: [{ id: T.walk, name: '달리기', shape: 'steps', fields: {} }] });
  assert.match((await run(walk, '달리기 5 30분')).text, /걷기는 폰에서/);
  for (const c of [none, two, walk]) assert.equal(writes(c).length, 0);
  assert.deepEqual(pickTrack(TRACKS, '달리기').track.id, T.run);
});

test('운영자 전용: 서버가 NOT_ALLOWED면 그대로 거절을 알리고 아무것도 쓰지 않는다', async () => {
  const ctx = fakeCtx({ allow: false });
  for (const text of ['근력', '습관', '음주 조금']) assert.match((await run(ctx, text)).text, /쓸 수 없는 기능/);
  assert.match((await feature.actions['life.plantPhoto'](ctx, { files: [{ fileId: 'a', kind: 'photo' }] })).text, /쓸 수 없는 기능/);
  assert.equal(writes(ctx).length, 0);
});

test('습관: 이번 주 모습', async () => {
  const ctx = fakeCtx();
  await run(ctx, '근력'); await run(ctx, '어제 음주 적당히');
  const r = await run(ctx, '습관');
  assert.match(r.text, /이번 주 습관 \(12\/20~12\/24\)/);
  assert.match(r.text, /근력 ○○○○● 1일/);
  assert.match(r.text, /음주 ○○○●○ 12\/23 적당히/);
  assert.match(weekText({ from: '2026-12-20', to: '2026-12-21', tracks: [], checks: [], entries: [] }), /습관이 없어요/);
});

test('이번 주 모습: 등산 줄은 거리·횟수에 섞지 않고 따로 보인다(HAB-등산)', () => {
  const run = TRACKS.filter(t => t.id === T.run), e = data => ({ track_id: T.run, day: '2026-12-21', kind: 'distance', data });
  const text = entries => weekText({ from: '2026-12-20', to: '2026-12-21', tracks: run, checks: [{ track_id: T.run, day: '2026-12-21' }], entries }).split('\n')[1];
  const hike = e({ sport: 'hike', mountain: '가상산', seconds: 12000 });
  assert.equal(text([e({ sport: 'run', meters: 5200, seconds: 1700 }), hike]), '러닝 ○● 1번 · 5.2km · 등산 1번 3시간 20분');
  assert.equal(text([hike]), '러닝 ○● 등산 1번 3시간 20분');
  assert.equal(text([]), '러닝 ○○ 0번 · 0km'); // '했음' 줄만 남은 날(기록을 지운 날)은 앱 카드처럼 세지 않는다
});

// 앱 카드(habit-view.mjs)와 같은 자료로 견준다: 한 습관의 이번 주 줄 글 + 앱이 계산한 값.
const WEEK = { from: '2026-12-20', to: '2026-12-24' };
function both(id, { checks = [], entries = [] }) {
  const track = TRACKS.find(t => t.id === id), cs = checks.map(c => ({ track_id: id, num: null, minutes: null, memo: null, ...c })), es = entries.map(e => ({ track_id: id, kind: track.shape, ...e }));
  const H = habitData(track, { done: new Set(cs.map(c => c.day)), checks: new Map(cs.map(c => [c.day, c])), entries: es });
  return { H, app: habitView(track, H, '2026-12-24'), text: weekText({ ...WEEK, tracks: [track], checks: cs, entries: es }).split('\n')[1] };
}

test('걷기: 날마다 앱의 stepsValue와 같은 숫자 — 기록 줄과 손으로 적은 줄이 섞인 주, 걸음이 없는 기록 줄, 0', () => {
  const checks = [{ day: '2026-12-20', num: 3000 }, { day: '2026-12-21' }, { day: '2026-12-22', num: 9999 }, { day: '2026-12-23', num: 700 }, { day: '2026-12-24' }];
  const entries = [{ day: '2026-12-21', data: { steps: 8000, app: '가짜 헬스' } }, { day: '2026-12-22', data: { steps: 4000 } }, { day: '2026-12-23', data: { m: 500 } }, { day: '2026-12-24', data: { steps: 1000 } }];
  const { H, text } = both(T.walk, { checks, entries });
  assert.deepEqual(H.STEPS, { '2026-12-20': 3000, '2026-12-21': 8000, '2026-12-22': 4000, '2026-12-24': 1000 }); // 앱: 기록 줄이 먼저, 걸음 없는 기록 줄은 빈 날
  assert.equal(text, '걷기 ●●●○● 4일 · 평균 4,000보');
  assert.equal(both(T.walk, { checks: [{ day: '2026-12-20', num: 0 }, { day: '2026-12-21', num: 100 }] }).text, '걷기 ●●○○○ 2일 · 평균 50보');
  assert.equal(both(T.walk, { checks: [{ day: '2026-12-20' }] }).text, '걷기 ○○○○○ 기록 없음'); // 동그라미만 차고 글은 '기록 없음'인 모양이 없다
  for (const [e, c] of [[entries[0], checks[1]], [undefined, checks[0]], [entries[2], checks[3]], [undefined, checks[1]], [undefined, { num: '' }], [undefined, { num: 999999 }]]) assert.deepEqual(stepsValue(e, c), appSteps(e, c));
});

test('숫자를 적는 습관(했다·안 했다): 했음 줄의 숫자로, 숫자 없는 날은 평균에서 뺀다', () => {
  const read = { id: T.read, name: '독서', shape: 'check', cadence: 'daily', fields: { number_unit: '쪽' } };
  const checks = [{ track_id: T.read, day: '2026-12-20', num: 10 }, { track_id: T.read, day: '2026-12-21', num: 30 }, { track_id: T.read, day: '2026-12-22', num: null }];
  assert.equal(weekText({ ...WEEK, tracks: [read], checks, entries: [] }).split('\n')[1], '독서 ●●●○○ 2일 · 평균 20쪽');
});

test('달리기: 동그라미와 번 수가 앱 카드와 같다 — 기록을 지워 했음 줄만 남은 날은 빼고, 하루 두 번은 한 번', () => {
  const run = (day, meters) => ({ day, data: { sport: 'run', meters, seconds: 1500 } });
  const left = both(T.run, { checks: [{ day: '2026-12-21' }, { day: '2026-12-23' }], entries: [run('2026-12-23', 5000)] });
  assert.equal(left.text, '러닝 ○○○●○ 1번 · 5km');
  assert.match(left.app.verdict, /이번 주.*?aria-label="1\/2".*?5km/);
  const twice = both(T.run, { checks: [{ day: '2026-12-23' }], entries: [run('2026-12-23', 5000), run('2026-12-23', 3000)] });
  assert.equal(twice.text, '러닝 ○○○●○ 1번 · 8km');
  assert.match(twice.app.verdict, /이번 주.*?aria-label="1\/2".*?8km/);
});

test('식사: 기록을 지워 했음 줄만 남은 날은 동그라미도 비운다(앱 카드와 같다)', () => {
  const r = both(T.meal, { checks: [{ day: '2026-12-21' }, { day: '2026-12-22' }], entries: [{ day: '2026-12-22', data: { slot: 'lunch', items: [{ name: '가짜덮밥', kcal: 600 }] } }] });
  assert.deepEqual(Object.keys(r.H.MEAL), ['2026-12-22']);
  assert.equal(r.text, '식사 ○○●○○ 적은 날 1일 · 하루 평균 600kcal');
});

test('DB 파일(정적): 습관 읽기의 기록 줄 종류 = 표가 받는 종류 전부(새 종류가 생기면 여기서 걸린다)', () => {
  const list = (file, re) => [...read(`supabase/migrations/${file}`).match(re)[1].matchAll(/'([a-z]+)'/g)].map(m => m[1]).sort();
  const dir = new URL('../supabase/migrations/', import.meta.url), files = readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  const last = re => files.filter(f => re.test(read(`supabase/migrations/${f}`))).at(-1);
  const allowed = /check \(kind in \(('sets'[^)]*)\)\)/, given = /create or replace function private\.app_mcp_w_tgb_habits_week[\s\S]*?and e\.kind in \(([^)]*)\)/;
  assert.deepEqual(list(last(given), given), list(last(allowed), allowed));
});

// ───────── 식물 ─────────

const PLANTS = Array.from({ length: 8 }, (_, i) => ({ id: `n${i + 1}`, title: `가상나무${i + 1}`, seen: false, version: `pv${i + 1}` }));

test('식물 사진: 고르기 전에는 파일 번호만 들고, 받지도 올리지도 저장하지도 않는다', async () => {
  const ctx = fakeCtx({ plants: PLANTS });
  deps.loadFiles = async () => filesApi(ctx);
  const r = await feature.actions['life.plantPhoto'](ctx, { files: [{ fileId: 'f1', name: '비밀이름.jpg', mime: 'image/jpeg', size: 10, kind: 'photo' }], caption: '새 잎이 났다', at: '2026-12-24T06:30:00+09:00' });
  assert.deepEqual(r.buttons.flat().map(b => b.label), [...PLANTS.slice(0, 6).map(p => p.title), '다른 식물', '새 식물']);
  assert.deepEqual(ctx.st.calls.map(c => c.name), ['tgb_plants_list']);
  assert.equal(ctx.st.fileReads.length + ctx.st.attached.length + ctx.st.records.length, 0);
  for (const b of r.buttons.flat()) {
    assert.deepEqual(b.data.files, [{ f: 'f1', k: 'p' }]); // 이름·크기·종류 글자 없음
    assert.ok(!JSON.stringify(b.data).includes('비밀이름'));
    assert.ok(new TextEncoder().encode(JSON.stringify(b.data)).length <= 2048);
  }
});

test('식물 사진: 찍은 날 있음(파일로 보내기) → 그날 기록, 없음 → 보낸 날로 넣고 알린다', async () => {
  const ctx = fakeCtx({ plants: PLANTS, files: { doc1: jpegWithTaken('2026:12:20 10:00:00') } });
  deps.loadFiles = async () => filesApi(ctx);
  const ask = await feature.actions['life.plantPhoto'](ctx, { files: [{ fileId: 'doc1', kind: 'document' }, { fileId: 'ph1', kind: 'photo' }], caption: '새 잎', at: '2026-12-23T22:00:00+09:00' });
  const r = await press(ctx, ask, '가상나무2');
  assert.deepEqual(ctx.st.attached.map(a => [a.kind, a.id, a.baseVersion, a.file.fileId]), [['note', 'n2', 'pv2', 'doc1'], ['note', 'n2', 'v-after-doc1', 'ph1']]);
  assert.deepEqual(ctx.st.records, [
    { note_id: 'n2', day: '2026-12-23', photos: ['drive-ph1'], memo: '새 잎' }, // 최신 날 먼저, 코멘트는 여기에
    { note_id: 'n2', day: '2026-12-20', photos: ['drive-doc1'] },
  ]);
  assert.match(r.text, /식물 기록에 넣었어요 · 가상나무2/);
  assert.match(r.text, /찍은 날을 알 수 없는 1장은 보낸 날\(12\/23\)로 넣었어요/);
  assert.equal(r.record, undefined); // 두 기록이라 되돌리기 단추 없음
  assert.deepEqual(ctx.st.fileReads, ['doc1']); // 텔레그램 '사진'은 찍은 때가 지워져 있어 읽지 않는다
});

test('식물 사진 한 장: 기록 하나를 새로 만들었으면 되돌리기(tgb_undo) · 너무 큰 사진은 건너뛴다', async () => {
  const ctx = fakeCtx({ plants: PLANTS });
  deps.loadFiles = async () => filesApi(ctx);
  const ask = await feature.actions['life.plantPhoto'](ctx, { files: [{ fileId: 'ph1', kind: 'photo' }, { fileId: 'big', kind: 'photo' }] });
  const r = await press(ctx, ask, '가상나무1');
  assert.equal(r.record.kind, 'plant_record'); assert.equal(r.record.undo.tool, 'tgb_undo');
  assert.match(r.text, /2장 가운데 1장 올림\. 너무 큰 사진/);
  assert.deepEqual(ctx.st.records, [{ note_id: 'n1', day: '2026-12-24', photos: ['drive-ph1'] }]);
});

test('새 식물: [내 식물] [길에서 본 식물]을 고르고 이름을 쓴 뒤에만 만든다', async () => {
  const ctx = fakeCtx({ plants: PLANTS });
  deps.loadFiles = async () => filesApi(ctx);
  const ask = await feature.actions['life.plantPhoto'](ctx, { files: [{ fileId: 'ph1', kind: 'photo' }] });
  const kind = await press(ctx, ask, '새 식물');
  assert.deepEqual(kind.buttons.flat().map(b => b.label), ['내 식물', '길에서 본 식물']);
  const name = await press(ctx, kind, '길에서 본 식물');
  assert.equal(name.expect.action, 'life.plantName');
  assert.equal(ctx.st.calls.filter(c => c.name === 'tgb_plant_add').length, 0);
  const out = await feature.actions['life.plantName'](ctx, { ...name.expect.data, input: cmdOf('가상꽃') });
  assert.deepEqual(ctx.st.calls.find(c => c.name === 'tgb_plant_add').args, { title: '가상꽃', seen: true });
  assert.equal(out.length, 2); assert.match(out[0].text, /새 식물을 만들었어요 · 가상꽃 \(길에서 본 식물\)/);
  assert.deepEqual(ctx.st.records.map(r => r.note_id), ['n-new1']);
  const fwd = await feature.actions['life.plantName'](ctx, { files: [], seen: false, input: { raw: '노트 가짜', forwarded: { from: 'x', at: 'y' } } });
  assert.match(fwd.text, /알아듣지 못했어요/); // 전달된 글은 이름으로 쓰지 않는다
});

test('다른 식물: 이름으로 찾기 — 하나면 바로, 없으면 저장하지 않음', async () => {
  const ctx = fakeCtx({ plants: PLANTS });
  deps.loadFiles = async () => filesApi(ctx);
  const ask = await feature.actions['life.plantPhoto'](ctx, { files: [{ fileId: 'ph1', kind: 'photo' }] });
  const more = await press(ctx, ask, '다른 식물');
  assert.deepEqual(more.buttons.flat().map(b => b.label), ['가상나무7', '가상나무8', '새 식물']);
  const hit = await feature.actions['life.plantFind'](ctx, { ...more.expect.data, input: cmdOf('가상나무8') });
  assert.match(hit.text, /가상나무8/); assert.equal(ctx.st.records[0].note_id, 'n8');
  const miss = await feature.actions['life.plantFind'](ctx, { ...more.expect.data, input: cmdOf('없는풀') });
  assert.match(miss.text, /찾지 못했어요/); assert.equal(ctx.st.records.length, 1);
});

test('식물 폴더가 없거나 files.mjs가 아직 없으면 저장하지 않고 알린다', async () => {
  const none = fakeCtx({ plants: null });
  assert.match((await feature.actions['life.plantPhoto'](none, { files: [{ fileId: 'a', kind: 'photo' }] })).text, /식물 폴더가 아직 없어요/);
  const ctx = fakeCtx({ plants: PLANTS });
  deps.loadFiles = async () => { throw new Error('missing'); };
  const ask = await feature.actions['life.plantPhoto'](ctx, { files: [{ fileId: 'a', kind: 'photo' }] });
  assert.match((await press(ctx, ask, '가상나무1')).text, /준비 중[\s\S]*저장하지 않았어요/);
  assert.equal(ctx.st.records.length, 0);
});

test('단추 자료: 사진이 많아도 2 KB 안쪽(넘는 장수는 알린다)', () => {
  const files = Array.from({ length: 30 }, (_, i) => ({ fileId: `${'A'.repeat(150)}${i}`, kind: 'photo' }));
  const { hold, dropped } = holdFiles(files, '가'.repeat(900), null);
  assert.ok(hold.files.length >= 1 && hold.files.length <= 10); assert.equal(dropped, 30 - hold.files.length);
  assert.equal([...hold.memo].length, 300);
});

// ───────── 앱과 같은 규칙 ─────────

test('사본: life-app-copies.mjs의 모든 줄이 앱 원문에 글자 그대로 있다', () => {
  const app = ['app/repeat-meal-model.mjs', 'app/repeat-meal-paste.mjs', 'app/repeat-exercise-model.mjs', 'app/repeat-steps-model.mjs', 'app/photo-taken-model.mjs'].map(read).join('\n').split('\n');
  const have = new Set(app);
  const lines = read('supabase/functions/_shared/tg-bot/life-app-copies.mjs').split('\n').filter(l => l && !l.startsWith('// ----') );
  const mine = lines.slice(3); // 머리글 3줄
  assert.ok(mine.length > 150);
  for (const l of mine) assert.ok(have.has(l), `앱 원문과 다른 줄: ${l.slice(0, 60)}`);
  // 풀기 모듈은 import 줄 뒤 전체가 그대로여야 한다.
  const paste = read('app/repeat-meal-paste.mjs').split('\n').slice(8).join('\n');
  assert.ok(read('supabase/functions/_shared/tg-bot/life-app-copies.mjs').includes(paste));
  for (const text of [TABLE, '가짜덮밥\n칼로리: 600 kcal\n탄수화물: 80 g\n단백질: 20 g\n지방: 15 g', '그냥 글']) assert.deepEqual(parseMealPaste(text), appPaste(text));
  assert.equal(parseDuration('28:30'), 1710);
  assert.equal(exifTakenAt(jpegWithTaken('2026:12:20 10:00:00').buffer), '2026-12-20T01:00:00.000Z');
});

test('정적: 로그 없음·AI 없음·서버 열쇠 길 없음, 남의 주인 파일을 고치지 않는다', () => {
  const src = read('supabase/functions/_shared/tg-bot/features/life.mjs');
  assert.doesNotMatch(src, /console\.|serviceFetch|ai-assist|fetch\(/);
  assert.match(read('supabase/functions/_shared/tg-bot/registry.mjs'), /features\/life\.mjs/);
});

test('DB 파일(정적): 다섯 함수 모두 첫머리에 문지기 + 생활 허용 확인, INVOKER, 지우기 없음, 짝 5개', () => {
  const sql = read('supabase/migrations/20261226040000_tg_bot_life.sql');
  const fn = name => { const at = sql.indexOf(`create or replace function private.${name}(p_args jsonb)`); assert.ok(at > 0, name); return sql.slice(at, sql.indexOf('\n$$;', at)); };
  const gates = { app_mcp_w_tgb_habits_week: 'app_mcp_tgb_read_gate', app_mcp_w_tgb_plants_list: 'app_mcp_tgb_read_gate', app_mcp_w_tgb_habit_set: 'app_mcp_write_gate', app_mcp_w_tgb_plant_add: 'app_mcp_write_gate', app_mcp_w_tgb_plant_record_add: 'app_mcp_write_gate' };
  for (const [name, gate] of Object.entries(gates)) {
    const body = fn(name), tool = name.replace('app_mcp_w_', '');
    assert.match(body, /security invoker\nset search_path = ''/);
    const g = body.indexOf(`v_ws := private.${gate}('${tool}');`), f = body.indexOf("if not private.app_workspace_has_feature(v_ws, 'life') then"), first = body.search(/\b(select|insert|update)\b[^;]*\bpublic\./);
    assert.ok(g > 0 && f > g && first > f, `${name}: 문지기 → 생활 확인 → 표`);
    assert.doesNotMatch(body, /delete\s+from|security definer|execute\s+format/i);
    if (gate === 'app_mcp_tgb_read_gate') assert.doesNotMatch(body, /insert into|update public/);
    else assert.match(body, /private\.app_mcp_write_note\(/);
  }
  for (const g of sql.split('\n').filter(l => /^\s*grant\b/i.test(l))) assert.match(g, /^grant execute on function private\.[a-z_]+\([a-z, ]+\) to authenticated;$/);
  assert.equal((sql.match(/revoke all on function [^;]* from public, anon, service_role;/g) || []).length, 8); // 다섯 도구 + 도움 함수 둘 + 다시 만든 tgb_undo
  assert.match(sql, /insert into supabase_migrations\.schema_migrations \(version, name, statements\)\nvalues \('20261226040000', 'tg_bot_life'/);
  assert.match(sql.trim(), /commit;$/);
  for (const k of ['precheck.sql', 'snapshot.sql', 'postcheck.sql', 'rollback.sql', 'summary.md']) assert.ok(read(`docs/20261226040000_tg_bot_life.${k}`).length > 50, k);
  assert.match(read('docs/20261226040000_tg_bot_life.rollback.sql'), /NOT_READY/);
});
