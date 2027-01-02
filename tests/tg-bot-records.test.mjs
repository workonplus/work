// TGBOT PR3·14: 텔레그램 봇 기록 명령(supabase/functions/_shared/tg-bot/features/records.mjs) 단위 시험. 지어낸 자료만.
// ctx는 약속(docs/design/tg-bot-build.md 3절)대로 만든 가짜다 — 부른 도구를 모두 적는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { feature, dayOf } from '../supabase/functions/_shared/tg-bot/features/records.mjs';
import { parseMessage, COMMANDS } from '../supabase/functions/_shared/tg-bot/commands.mjs';

const ORG = '11111111-1111-4111-8111-111111111111';
const ORG2 = '22222222-2222-4222-8222-222222222222';
const BIZ = '33333333-3333-4333-8333-333333333333';
const REC = '44444444-4444-4444-8444-444444444444';
const HOLD = '55555555-5555-4555-8555-555555555555';
const V1 = '2026-12-24T00:00:00.000000+00:00';
const V2 = '2026-12-24T00:05:00.000000+00:00';
const WRITES = new Set(['web2_note_create', 'web2_note_edit', 'web2_update_create', 'web2_update_edit', 'web2_trash', 'web2_work_line_add',
  'web2_org_record_add', 'web2_org_record_edit', 'web2_business_record_add', 'web2_business_record_edit', 'web2_family_line_set', 'tgb_undo']);

function makeCtx(tools = {}, { commandNames = Object.keys(feature.commands), held = {} } = {}) {
  const calls = [];
  const holds = [];
  const store = { ...held };
  const ctx = {
    userId: 'u', workspaceId: 'w', calls, holds,
    now: () => new Date('2026-12-24T01:00:00Z'), // 한국 시간 12월 24일 10:00
    appUrl: (path = '') => `https://app.example/work/app/${path}`,
    tool: async (name, args = {}) => {
      calls.push({ name, args });
      const fn = tools[name];
      if (!fn) return { ok: false, code: 'NOT_READY' };
      return typeof fn === 'function' ? fn(args) : fn;
    },
    hold: async (body) => { holds.push(body); store[HOLD] = body; return HOLD; },
    held: async (id) => { const v = store[id] || null; delete store[id]; return v; },
    commandList: () => commandNames.map((name) => ({ name, help: '' })),
  };
  ctx.writes = () => calls.filter((c) => WRITES.has(c.name));
  return ctx;
}
const cmd = (text, extra = {}) => ({ ...parseMessage(text, { now: new Date('2026-12-24T01:00:00Z') }), messageId: 501, ...extra });
const run = (ctx, text, extra) => { const c = cmd(text, extra); return feature.commands[c.name].run(ctx, c); };
const created = (kind) => ({ ok: true, data: { ok: true, kind, id: REC, version: V1, action: 'create' } });
const names = (exact, near = []) => ({ ok: true, data: { ok: true, exact, near, more: false } });
const flat = (reply) => (reply.buttons || []).flat();

test('모양: 약속한 명령만 있고 보고·할일·일정·오늘은 없다(다른 기능 몫)', () => {
  assert.equal(feature.id, 'records');
  assert.deepEqual(Object.keys(feature.commands).sort(), ['가족', '교섭', '녹음', '노트', '잊지말기', '명령', '사업', '원장', '오늘한일', '옛명령', '조직', '찾기', '텔레', '통화', '하루'].sort());
  for (const name of ['보고', '할일', '일정', '오늘', '내일', '이번주']) assert.equal(name in feature.commands, false, name);
  const known = new Set(COMMANDS.map((c) => c.name)); known.add('옛명령');
  for (const name of Object.keys(feature.commands)) assert.ok(known.has(name), `${name}은 명령 규칙에 있는 표준 이름`);
  for (const [name, def] of Object.entries(feature.commands)) assert.equal(typeof def.run, 'function', name);
  // 동작 이름은 '기능.동작' — 점 하나(DB 단추 표가 받는 모양).
  for (const name of Object.keys(feature.actions)) assert.match(name, /^records\.[a-zA-Z][a-zA-Z0-9_]*$/);
});

test('노트: 제목과 본문으로 만들고 [열기]·[되돌리기](tgb_undo) 자리를 돌려준다', async () => {
  const ctx = makeCtx({ web2_note_create: created('note') });
  const reply = await run(ctx, '노트 가상회의 준비\n자료 챙기기\n둘째 줄');
  assert.deepEqual(ctx.calls, [{ name: 'web2_note_create', args: { title: '가상회의 준비', body: '자료 챙기기\n둘째 줄' } }]);
  assert.equal(reply.text, '노트 만들었어요 · 가상회의 준비');
  assert.deepEqual(reply.record, { kind: 'note', id: REC, version: V1, day: null, title: '가상회의 준비', url: `https://app.example/work/app/?view=basket&note=${REC}`, undo: { tool: 'tgb_undo', args: { kind: 'note', id: REC } } });
});

test('노트: 제목 없이 쓰면 만들지 않고 제목을 기다린다', async () => {
  const ctx = makeCtx({ web2_note_create: created('note') });
  const ask = await run(ctx, '노트');
  assert.equal(ctx.calls.length, 0);
  assert.deepEqual(ask.expect, { action: 'records.noteTitle', data: {} });
  const reply = await feature.actions['records.noteTitle'](ctx, { input: cmd('가상회의 준비\n본문') });
  assert.deepEqual(ctx.calls[0].args, { title: '가상회의 준비', body: '본문' });
  assert.match(reply.text, /^노트 만들었어요/);
});

test('저장됐는지 모르면 만들었다고 하지 않는다', async () => {
  for (const [code, word] of [['UNKNOWN', '확인 못 했어요'], ['LOCKED', '잠긴 기록'], ['RATE_LIMITED', '잠깐만요'], ['WRITE_OFF', '아직 켜지지 않았어요'], ['NOT_ALLOWED', '할 수 없어요']]) {
    const ctx = makeCtx({ web2_note_create: { ok: false, code } });
    const reply = await run(ctx, '노트 가상회의');
    assert.ok(reply.text.includes(word), `${code}: ${reply.text}`);
    assert.equal(reply.text.includes('만들었어요'), false);
    assert.equal(reply.record, undefined);
  }
});

test('조직: 이름이 꼭 하나면 그 번호로 기록하고 답에 이름을 보인다', async () => {
  const ctx = makeCtx({ tgb_names_find: names([{ id: ORG, name: '가상지부' }]), web2_org_record_add: created('org_record') });
  const reply = await run(ctx, '조직 가상지부\n오늘 간담회 했음');
  assert.deepEqual(ctx.calls[0], { name: 'tgb_names_find', args: { kind: 'org', query: '가상지부', limit: 6 } });
  assert.deepEqual(ctx.calls[1], { name: 'web2_org_record_add', args: { organization: ORG, text: '오늘 간담회 했음' } });
  assert.match(reply.text, /^가상지부에 조직 기록 만들었어요/);
  assert.deepEqual(reply.record.undo, { tool: 'tgb_undo', args: { kind: 'org_record', id: REC } });
});

test('조직: 꼬리만 달라 맞춘 이름은 무엇에 썼는지 실제 이름을 답에 보인다', async () => {
  const ctx = makeCtx({ tgb_names_find: names([], [{ id: ORG, name: '가상노동조합' }]), web2_org_record_add: created('org_record') });
  const reply = await run(ctx, '조직 가상노조\n면담');
  assert.equal(ctx.writes().length, 1);
  assert.equal(ctx.writes()[0].args.organization, ORG);
  assert.ok(reply.text.startsWith('가상노동조합에 조직 기록 만들었어요'), reply.text);
});

test('조직: 이름이 여럿이면 만들지 않고 단추로 묻는다. 고른 뒤 1건, 같은 단추를 또 눌러도 더 만들지 않는다', async () => {
  const ctx = makeCtx({ tgb_names_find: names([], [{ id: ORG, name: '가상지부 준비위' }, { id: ORG2, name: '가상지부 청년위' }]), web2_org_record_add: created('org_record') });
  const ask = await run(ctx, '조직 가상지부\n본문 글');
  assert.equal(ctx.writes().length, 0);
  assert.deepEqual(ctx.holds, [{ body: '본문 글' }], '글은 서버에 맡긴다');
  const cells = flat(ask);
  assert.deepEqual(cells.map((c) => c.label), ['가상지부 준비위', '가상지부 청년위']);
  for (const c of cells) {
    assert.equal(c.action, 'records.pickWrite');
    assert.deepEqual(Object.keys(c.data).sort(), ['hold', 'id', 'kind', 'name'], '단추 자료에 본문이 없다');
  }
  const done = await feature.actions['records.pickWrite'](ctx, cells[1].data);
  assert.deepEqual(ctx.writes().map((c) => c.args), [{ organization: ORG2, text: '본문 글' }]);
  assert.match(done.text, /^가상지부 청년위에 조직 기록 만들었어요/);
  const again = await feature.actions['records.pickWrite'](ctx, cells[0].data);
  assert.equal(ctx.writes().length, 1);
  assert.match(again.text, /만들지 않았어요/);
});

test('조직: 없는 이름이면 만들지 않고 가까운 이름만 보인다. 이름 찾기가 안 되면 만들지 않는다', async () => {
  const none = makeCtx({ tgb_names_find: names([], []), web2_org_record_add: created('org_record') });
  const reply = await run(none, '조직 없는지부\n본문');
  assert.equal(none.writes().length, 0);
  assert.match(reply.text, /찾지 못했어요\. 만들지 않았어요/);
  assert.equal(reply.buttons, undefined);

  const failed = makeCtx({ tgb_names_find: { ok: false, code: 'NOT_READY' }, web2_org_record_add: created('org_record') });
  const r2 = await run(failed, '조직 가상지부\n본문');
  assert.equal(failed.writes().length, 0);
  assert.match(r2.text, /만들지 않았어요/);
});

test('조직·사업: 본문 없이 이름만 쓰면 읽기, 이름도 없으면 최근 6개를 단추로', async () => {
  const ctx = makeCtx({
    tgb_names_find: names([{ id: ORG, name: '가상지부' }]),
    web2_org_status: { ok: true, data: { records: [{ type: 'organization', name: '가상지부', summary: '교섭 준비 중' }, { type: 'org_update', date: '2026-12-20', text: '간담회' }] } },
    tgb_recent_targets: { ok: true, data: { orgs: [{ id: ORG, name: '가상지부' }, { id: ORG2, name: '가상분회' }], businesses: [{ id: BIZ, name: '가상사업' }] } },
  });
  const read = await run(ctx, '조직 가상지부');
  assert.equal(ctx.writes().length, 0);
  assert.deepEqual(ctx.calls[1], { name: 'web2_org_status', args: { organization: ORG } });
  assert.equal(read.text, '가상지부\n교섭 준비 중\n최근 기록\n1. 2026-12-20 · 간담회');

  const recent = await run(ctx, '조직');
  assert.deepEqual(flat(recent).map((c) => [c.label, c.action]), [['가상지부', 'records.pickQuick'], ['가상분회', 'records.pickQuick']]);
  const wait = await feature.actions['records.pickQuick'](ctx, flat(recent)[0].data);
  assert.deepEqual(wait.expect, { action: 'records.quickBody', data: { kind: 'org', id: ORG, name: '가상지부' } });
  assert.equal(ctx.writes().length, 0);
});

test('사업: 새 사업 기록 한 줄은 어느 길로도 만들지 않고 보고를 알려 준다(요청 #5412)', async () => {
  const ctx = makeCtx({ tgb_names_find: names([{ id: BIZ, name: '가상사업' }]), tgb_recent_targets: { ok: true, data: { orgs: [], businesses: [{ id: BIZ, name: '가상사업' }] } } });
  for (const reply of [await run(ctx, '사업 가상사업\n첫 줄'),
    await feature.actions['records.pickQuick'](ctx, { kind: 'business', id: BIZ, name: '가상사업' }),
    await feature.actions['records.quickBody'](ctx, { kind: 'business', id: BIZ, name: '가상사업', input: { raw: '옛 단추 뒤 글' } })]) {
    assert.match(reply.text, /없어졌어요\. 저장하지 않았어요\..*보고/);
    assert.equal(reply.expect, undefined);
  }
  assert.equal(ctx.calls.length, 0);
  // `사업`만: 최근 사업 단추는 진행 상황 보기로 간다.
  assert.deepEqual(flat(await run(ctx, '사업')).map((b) => b.action), ['records.pickRead']);
  assert.equal(ctx.writes().length, 0);
});

test('오늘한일·잊지말기: 오늘(한국 날짜) 한 줄, 잊지 말기 한 건', async () => {
  const ctx = makeCtx({ web2_work_line_add: { ok: true, data: { ok: true, kind: 'work', id: REC, day: '2026-12-24', version: V1, action: 'append' } }, web2_update_create: created('update') });
  const log = await run(ctx, '오늘 한 일 자료 정리함');
  assert.deepEqual(ctx.calls[0], { name: 'web2_work_line_add', args: { day: '2026-12-24', line: '자료 정리함' } });
  assert.equal(log.record, undefined, '일지 줄은 봇으로 되돌릴 수 없어 [되돌리기]를 붙이지 않는다');
  const twice = makeCtx({ web2_work_line_add: { ok: true, data: { ok: true, kind: 'work', id: REC, day: '2026-12-24', version: V1, action: 'append', already: true } } });
  assert.match((await run(twice, '오늘 한 일 자료 정리함')).text, /이미 있어요/);
  const memo = await run(ctx, '잊지말기 전화 다시 하기\n오후에');
  assert.deepEqual(ctx.calls[1], { name: 'web2_update_create', args: { body: '전화 다시 하기\n오후에' } });
  assert.equal(memo.record.undo.args.kind, 'update');
  const empty = await run(ctx, '오늘 한 일');
  assert.equal(ctx.calls.length, 2);
  assert.match(empty.text, /함께 써 주세요/);
});

test('옛 이름(일지·메모)은 저장하지 않고 새 이름을 알려 준다(요청 #5413)', async () => {
  const ctx = makeCtx({ web2_work_line_add: { ok: true, data: {} }, web2_update_create: created('update') });
  for (const [line, next] of [['일지 자료 정리함', '오늘한일'], ['메모 전화', '잊지말기'], ['/log 정리', '오늘한일'], ['/memo 전화', '잊지말기']]) {
    const reply = await run(ctx, line);
    assert.match(reply.text, new RegExp(`'${next}'\\(으\\)로 바뀌었어요\\. 저장하지 않았어요`), line);
  }
  assert.equal(ctx.calls.length, 0);
});

test('가족: 새 줄 쓰기는 서버 길이 없어 만들지 않는다고 답하고, 내용 없이 쓰면 최근 줄', async () => {
  const ctx = makeCtx({ web2_family_list: { ok: true, data: { records: [{ id: REC, date: '2026-12-23', text: '저녁 장보기' }] } } });
  const write = await run(ctx, '가족 주말에 병원 예약');
  assert.equal(ctx.calls.length, 0);
  assert.match(write.text, /아직 봇에서 안 돼요\. 만들지 않았어요/);
  const read = await run(ctx, '가족');
  assert.equal(read.text, '가족 기록 최근 줄\n1. 2026-12-23 · 저녁 장보기');
});

test('텔레: 메시지 주소가 있는 방은 그 주소, 없는 방이 섞이면 [앱에서 찾기], 비슷한 말·글자는 그렇다고 적는다', async () => {
  const at = '2026-12-20T15:30:00Z';
  const ctx = makeCtx({ web2_tg_search: { ok: true, data: { truncated: false, records: [
    { id: '1', room: '가상지부 간부방', room_key: '-1001234567890', message: 77, at, who: '가상 사람', text: '간담회 자료', hit: 'text', how: 'exact' },
    { id: '2', room: '홍길동 1대1', room_key: '12345', message: 5, at, who: '', text: '면담 시간', hit: 'text', how: 'also' },
    { id: '3', room: '가상지부 간부방', room_key: '-1001234567890', message: 78, at, who: '', text: '…간당회 순서…', file: '순서지.hwp', hit: 'doc', how: 'typo' }] } } });
  const got = await run(ctx, '텔레 간담회');
  assert.equal(got.text, ["'간담회' 텔레그램 글", '1. 2026-12-21 · 가상지부 간부방 · 가상 사람\n간담회 자료\nhttps://t.me/c/1234567890/77', '2. 2026-12-21 · 홍길동 1대1 · 비슷한 말\n면담 시간',
    '3. 2026-12-21 · 가상지부 간부방 · 비슷한 글자\n첨부 순서지.hwp 안: …간당회 순서…\nhttps://t.me/c/1234567890/78'].join('\n'));
  assert.deepEqual(flat(got), [{ label: '앱에서 찾기', url: 'https://app.example/work/app/?view=search' }]);
  assert.match((await run(makeCtx({ web2_tg_search: { ok: true, data: { records: [] } } }), '텔레 없는말')).text, /없어요/);
  assert.match((await run(makeCtx({ web2_tg_search: { ok: false, code: 'SHORT_QUERY' } }), '텔레 가')).text, /두 글자/);
});

test('읽기: 찾기·원장·하루·교섭·텔레·통화·녹음은 읽기 도구만 부른다', async () => {
  const rows = { ok: true, data: { records: [{ id: REC, title: '가상회의 준비', date: '2026-12-20', text: '자료' }] } };
  const tools = { web2_notes_search: rows, ledger_search: rows, web2_day_get: rows, web2_bargaining_cases: rows, web2_tg_search: rows, web2_calls_list: rows, web2_recordings_list: rows };
  const ctx = makeCtx(tools);
  const find = await run(ctx, '찾기 가상회의');
  assert.deepEqual(ctx.calls.at(-1), { name: 'web2_notes_search', args: { query: '가상회의', limit: 8 } });
  assert.match(find.text, /1\. 2026-12-20 · 가상회의 준비 · 자료/);
  assert.equal(flat(find)[0].url, `https://app.example/work/app/?view=basket&note=${REC}`);
  await run(ctx, '원장 합의');
  assert.deepEqual(ctx.calls.at(-1), { name: 'ledger_search', args: { query: '합의' } });
  await run(ctx, '하루 12/20');
  assert.deepEqual(ctx.calls.at(-1), { name: 'web2_day_get', args: { day: '2026-12-20' } });
  await run(ctx, '교섭 가상지부');
  assert.deepEqual(ctx.calls.at(-1), { name: 'web2_bargaining_cases', args: { organization: '가상지부' } });
  await run(ctx, '텔레 간담회');
  assert.deepEqual(ctx.calls.at(-1), { name: 'web2_tg_search', args: { query: '간담회' } });
  const calls = await run(ctx, '통화');
  assert.deepEqual(flat(calls)[0], { label: '1', action: 'records.callOpen', data: { id: REC } });
  const recs = await run(ctx, '녹음');
  assert.deepEqual(flat(recs)[0], { label: '1', action: 'records.recOpen', data: { id: REC } });
  assert.equal(ctx.writes().length, 0);
  // 낱말 없이 쓰면 부르지 않는다. 꺼진 영역은 그렇게 알린다.
  const before = ctx.calls.length;
  assert.match((await run(ctx, '찾기')).text, /함께 써 주세요/);
  assert.equal(ctx.calls.length, before);
  const off = makeCtx({ web2_calls_list: { ok: false, code: 'AREA_OFF' } });
  assert.match((await run(off, '통화')).text, /이 영역이 꺼져 있어요/);
});

test('통화·녹음 열기: 긴 글은 앞부분만 보이고 뒤는 앱에서', async () => {
  const ctx = makeCtx({ web2_call_get: { ok: true, data: { records: [{ id: REC, body: { text: '가'.repeat(5000), page: 1, pages: 3 } }] } } });
  const reply = await feature.actions['records.callOpen'](ctx, { id: REC });
  assert.deepEqual(ctx.calls[0], { name: 'web2_call_get', args: { call_id: REC } });
  assert.ok(reply.text.startsWith('가'.repeat(3500)));
  assert.ok(reply.text.endsWith('… 뒤는 앱에서 볼 수 있어요.'));
  assert.equal((await feature.actions['records.callOpen'](ctx, { id: 'nope' })).text, '지금은 쓸 수 없는 단추예요.');
  assert.equal(ctx.calls.length, 1);
});

test('명령 없는 글: 저장하지 않고 묻는다. 버리면 0건, 노트를 고르면 1건', async () => {
  const ctx = makeCtx({ web2_note_create: created('note'), web2_update_create: created('update') });
  const ask = await feature.actions['records.ask'](ctx, { input: cmd('내일 가상회의 자료\n챙길 것 목록') });
  assert.equal(ctx.calls.length, 0);
  assert.deepEqual(ctx.holds, [{ body: '내일 가상회의 자료\n챙길 것 목록', from: null }]);
  assert.deepEqual(flat(ask).map((c) => [c.label, c.data]), [['노트', { hold: HOLD, as: 'note' }], ['잊지 말기', { hold: HOLD, as: 'memo' }], ['버리기', { hold: HOLD, as: 'drop' }]]);
  const note = await feature.actions['records.askPick'](ctx, { hold: HOLD, as: 'note' });
  assert.deepEqual(ctx.writes().map((c) => c.args), [{ title: '내일 가상회의 자료', body: '챙길 것 목록' }]);
  assert.match(note.text, /^노트 만들었어요/);
  // 한 번 꺼낸 글은 다시 못 쓴다(다른 단추를 또 눌러도 더 만들지 않는다).
  const again = await feature.actions['records.askPick'](ctx, { hold: HOLD, as: 'memo' });
  assert.equal(ctx.writes().length, 1);
  assert.match(again.text, /저장하지 않았어요/);

  const drop = makeCtx({ web2_note_create: created('note') });
  await feature.actions['records.ask'](drop, { input: cmd('버릴 글') });
  const dropped = await feature.actions['records.askPick'](drop, { hold: HOLD, as: 'drop' });
  assert.equal(drop.calls.length, 0);
  assert.equal(dropped.text, '버렸어요. 저장하지 않았어요.');
  // 빈 글, 답장 없이 쓴 추가·수정·삭제.
  assert.match((await feature.actions['records.ask'](drop, { input: cmd('') })).text, /명령이라고 쓰면/);
  assert.match((await feature.actions['records.ask'](drop, { input: cmd('삭제') })).text, /답장으로 써 주세요/);
  assert.equal(drop.calls.length, 0);
});

test('전달한 글(바로 넣기 기능이 없을 때): 글 속 명령 낱말은 실행되지 않고, 고르면 보낸 사람·시각을 함께 남긴다', async () => {
  const ctx = makeCtx({ web2_update_create: created('update'), web2_trash: { ok: true, data: {} } });
  const input = { ...parseMessage('삭제\n노트 가상회의', { forwarded: true }), messageId: 7, forwarded: { from: '가상 사람', at: '2026-12-23T05:00:00.000Z' } };
  assert.equal(input.name, null);
  await feature.actions['records.ask'](ctx, { input });
  assert.equal(ctx.calls.length, 0);
  await feature.actions['records.askPick'](ctx, { hold: HOLD, as: 'memo' });
  assert.deepEqual(ctx.writes(), [{ name: 'web2_update_create', args: { body: '(전달: 가상 사람 · 2026-12-23 05:00)\n삭제\n노트 가상회의' } }]);
});

test('답장으로 수정: 읽은 판을 함께 보내고, 그사이 바뀌었으면 덮지 않는다', async () => {
  const slot = { kind: 'note', id: REC, version: V1, day: null };
  const ctx = makeCtx({ web2_note_edit: { ok: true, data: { ok: true, kind: 'note', id: REC, version: V2, action: 'edit' } } });
  const reply = await feature.actions['records.reply'](ctx, { word: '수정', slot, input: cmd('수정\n새 본문') });
  assert.deepEqual(ctx.calls, [{ name: 'web2_note_edit', args: { note_id: REC, base_version: V1, body: '새 본문' } }]);
  assert.match(reply.text, /^노트 고쳤어요/);
  assert.equal(reply.record.version, V2);
  assert.equal(reply.record.undo, undefined, '고치기의 되돌리기는 앱에서');

  const changed = makeCtx({ web2_note_edit: { ok: false, code: 'CHANGED' } });
  const r2 = await feature.actions['records.reply'](changed, { word: '수정', slot, input: cmd('수정\n새 본문') });
  assert.match(r2.text, /그사이 앱에서 바뀌었어요\. 덮지 않았어요/);
  assert.equal(r2.record, undefined);

  // 대상이 없거나(서버 표에 없음) 내용이 없거나 판을 모르면 바꾸지 않는다. 일지는 봇으로 못 고친다.
  for (const data of [{ word: '수정', slot: null, input: cmd('수정\n새 본문') }, { word: '수정', slot, input: cmd('수정') }, { word: '수정', slot: { ...slot, version: null }, input: cmd('수정\n글') }, { word: '수정', slot: { kind: 'work', id: REC, version: V1 }, input: cmd('수정\n글') }]) {
    const none = makeCtx({ web2_note_edit: created('note') });
    await feature.actions['records.reply'](none, data);
    assert.equal(none.calls.length, 0);
  }
});

test('답장으로 추가: 지금 글 끝에 붙인다. 판이 다르거나 글이 길어 다 못 읽으면 덮지 않는다', async () => {
  const slot = { kind: 'org_record', id: REC, version: V1, day: null };
  const ctx = makeCtx({ web2_record_get: { ok: true, data: { records: [{ type: 'org_record', id: REC, version: V1, text: '오늘 간담회' }] } }, web2_org_record_edit: { ok: true, data: { ok: true, kind: 'org_record', id: REC, version: V2 } } });
  const reply = await feature.actions['records.reply'](ctx, { word: '추가', slot, input: cmd('추가\n다음 주 다시 만남') });
  assert.deepEqual(ctx.calls.map((c) => c.name), ['web2_record_get', 'web2_org_record_edit']);
  assert.deepEqual(ctx.calls[1].args, { record_id: REC, base_version: V1, text: '오늘 간담회\n다음 주 다시 만남' });
  assert.match(reply.text, /^조직 기록 붙였어요/);

  const moved = makeCtx({ web2_record_get: { ok: true, data: { records: [{ id: REC, version: V2, text: '앱에서 고친 글' }] } }, web2_org_record_edit: created('org_record') });
  const r2 = await feature.actions['records.reply'](moved, { word: '추가', slot, input: cmd('추가\n글') });
  assert.equal(moved.writes().length, 0);
  assert.match(r2.text, /덮지 않았어요/);

  const long = makeCtx({ web2_record_get: { ok: true, data: { records: [{ id: REC, version: V1, body: { text: '앞쪽', pages: 2 } }] } }, web2_note_edit: created('note') });
  const r3 = await feature.actions['records.reply'](long, { word: '추가', slot: { kind: 'note', id: REC, version: V1 }, input: cmd('추가\n글') });
  assert.equal(long.writes().length, 0);
  assert.match(r3.text, /앱에서 고쳐 주세요/);
});

test('답장으로 삭제: 한 번 더 확인한 뒤에만 휴지통으로. 휴지통이 없는 기록은 지우지 않는다', async () => {
  const slot = { kind: 'note', id: REC, version: V1, day: null };
  const ctx = makeCtx({ web2_trash: { ok: true, data: { ok: true, kind: 'note', id: REC, action: 'trash' } } });
  const ask = await feature.actions['records.reply'](ctx, { word: '삭제', slot, input: cmd('삭제') });
  assert.equal(ctx.calls.length, 0, '답장만으로는 지우지 않는다');
  assert.deepEqual(flat(ask).map((c) => c.label), ['휴지통으로', '그만두기']);
  const cancel = await feature.actions['records.cancel'](ctx, {});
  assert.equal(ctx.calls.length, 0);
  assert.match(cancel.text, /바꾸지 않았어요/);
  const done = await feature.actions['records.trash'](ctx, flat(ask)[0].data);
  assert.deepEqual(ctx.calls, [{ name: 'web2_trash', args: { kind: 'note', id: REC, base_version: V1 } }]);
  assert.match(done.text, /휴지통으로 보냈어요/);

  for (const kind of ['org_record', 'business_record', 'work']) {
    const none = makeCtx({ web2_trash: { ok: true, data: {} } });
    const reply = await feature.actions['records.reply'](none, { word: '삭제', slot: { kind, id: REC, version: V1 }, input: cmd('삭제') });
    assert.equal(none.calls.length, 0);
    assert.equal(reply.buttons, undefined);
    assert.match(reply.text, /지우지 않아요/);
    await feature.actions['records.trash'](none, { kind, id: REC, version: V1 });
    assert.equal(none.calls.length, 0, '단추 자료가 바뀌어 와도 노트·메모 말고는 지우지 않는다');
  }
  const noSlot = makeCtx({ web2_trash: { ok: true, data: {} } });
  assert.match((await feature.actions['records.reply'](noSlot, { word: '삭제', slot: null, input: cmd('삭제') })).text, /지우지 않았어요/);
});

test('이미 있는 사업 기록 줄은 답장으로 고칠 수 있고 [열기]는 그 기록으로 간다(새로 쓰기만 없음, 요청 #5412)', async () => {
  const ctx = makeCtx({ web2_business_record_edit: { ok: true, data: { ok: true, version: V2 } } });
  const reply = await feature.actions['records.reply'](ctx, { word: '수정', slot: { kind: 'business_record', id: REC, version: V1 }, input: { ...cmd('수정'), body: '고친 줄' } });
  assert.deepEqual(ctx.calls, [{ name: 'web2_business_record_edit', args: { record_id: REC, base_version: V1, body: '고친 줄' } }]);
  assert.match(reply.record.url, /view=reports&rec=/);
});

test('고친 메시지의 [기록도 고치기]: 새 글로 통째 바꾼다(판 확인)', async () => {
  const ctx = makeCtx({ web2_org_record_edit: { ok: true, data: { ok: true, version: V2 } }, web2_update_edit: { ok: true, data: { ok: true, version: V2 } } });
  await feature.actions['records.edited'](ctx, { slot: { kind: 'org_record', id: REC, version: V1 }, input: { title: '가상지부', body: '고친 본문' } });
  assert.deepEqual(ctx.calls[0], { name: 'web2_org_record_edit', args: { record_id: REC, base_version: V1, text: '고친 본문' } });
  await feature.actions['records.edited'](ctx, { slot: { kind: 'update', id: REC, version: V1 }, input: { title: '고친 메모', body: '둘째 줄' } });
  assert.deepEqual(ctx.calls[1], { name: 'web2_update_edit', args: { item_id: REC, base_version: V1, body: '고친 메모\n둘째 줄' } });
  const none = await feature.actions['records.edited'](ctx, { slot: null, input: { title: '', body: '글' } });
  assert.equal(ctx.calls.length, 2);
  assert.match(none.text, /바꾸지 않았어요/);
});

test('명령: 명령 목록과 입력칸 아래 단추 줄(켜진 명령만)', async () => {
  const all = makeCtx({}, { commandNames: ['노트', '할일', '일정', '조직', '사업', '오늘', '명령'] });
  const reply = await run(all, '명령');
  assert.ok(reply.text.includes('노트'));
  assert.deepEqual(reply.keyboard, [['노트', '할일', '일정'], ['조직', '사업', '오늘']]);
  const few = makeCtx({}, { commandNames: ['노트', '조직', '사업', '명령'] });
  assert.deepEqual((await run(few, '명령')).keyboard, [['노트', '조직', '사업']]);
});

test('하루 날짜: 지난 쪽으로 읽고, 없는 날짜는 거절한다', () => {
  const now = new Date('2026-12-24T01:00:00Z');
  const day = (title, date = null) => dayOf({ title, date }, now);
  assert.equal(day(''), '2026-12-24');
  assert.equal(day('오늘'), '2026-12-24');
  assert.equal(day('어제'), '2026-12-23');
  assert.equal(day('12/20'), '2026-12-20');
  assert.equal(day('12.24'), '2026-12-24');
  assert.equal(day('12/25'), '2025-12-25', '아직 안 온 날은 지난해');
  assert.equal(day('1/5'), '2026-01-05');
  assert.equal(day('2026-11-03'), '2026-11-03');
  assert.equal(day('무엇이든', '2026-10-01'), '2026-10-01');
  for (const bad of ['13/45', '2/30', '2026-02-30', '다음주', '3일 전']) assert.equal(day(bad), null, bad);
  // 자정 앞뒤(한국 시간): UTC 15:30은 한국 날짜로 다음 날.
  assert.equal(dayOf({ title: '' }, new Date('2026-12-24T15:30:00Z')), '2026-12-25');
});
