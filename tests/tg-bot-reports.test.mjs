import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { feature, leadingDay, cleanBody, seoulDay } from '../supabase/functions/_shared/tg-bot/features/reports.mjs';
import { prepareMigration } from '../scripts/ops/db-migration-plan.mjs';

// TGBOT 10-reports: `보고` 명령(features/reports.mjs)과 DB 도구 tgb_report_add(20261226050000). 가짜 ctx·가짜 이름만 쓴다(가상회의·가상지부·가상사업).
// 지킬 것: 이름이 맞으면 한 건, 여럿·없음이면 만들지 않고 묻기, 같은 메시지로 한 번, 단추 글자에 이름·기록 번호 없음, 되돌리기는 tgb_undo,
// 본문 서식 그대로, 전달한 글은 받지 않음, 저장을 모르면 만들었다고 하지 않음, 로그 없음. DB 실제 동작은 운영과 같은 바탕이 있어야 해서 여기서는 원문만 본다.

const NOW = new Date('2026-12-24T03:00:00Z'); // 한국 12/24 12:00
const ID = '10000000-0000-4000-8000-000000000001', V1 = '2026-12-24T03:00:00.000001+00:00', V2 = '2026-12-24T03:00:05.000001+00:00';
const AREA = '20000000-0000-4000-8000-000000000001', ORG = '30000000-0000-4000-8000-000000000001';

// 가짜 DB: tgb_report_add의 약속대로 답한다. calls에 부른 것을 모은다.
function fakeCtx(over = {}) {
  const state = { names: ['가상 회의', '가상회의 확대'], made: new Map(), version: V1, ...over.state };
  const calls = [];
  const key = (s) => String(s).replace(/\s+/g, '').toLowerCase();
  const ctx = {
    calls, state,
    now: () => NOW,
    appUrl: (path) => `https://app.example.test/app/${path}`,
    tool: async (name, args) => {
      calls.push({ name, args });
      if (over.tool) { const r = await over.tool(name, args, state); if (r) return r; }
      if (name !== 'tgb_report_add') return { ok: false, code: 'NOT_ALLOWED' };
      const op = args.op || 'add';
      if (op === 'add') {
        if (state.made.has(args.msg)) return { ok: true, data: { ok: true, kind: 'report', action: 'duplicate' } };
        const exact = state.names.find((n) => key(n) === key(args.name));
        if (!exact && args.as !== 'new') {
          if (args.as === 'existing') return { ok: false, code: 'NOT_FOUND' };
          return { ok: true, data: { ok: false, kind: 'report', need: 'name', name: args.name, similar: state.names.filter((n) => key(n).includes(key(args.name))) } };
        }
        const made = { ok: true, kind: 'report', id: ID, version: state.version, action: 'create', name: exact || args.name, title: exact || args.name, round_no: exact ? 4 : null, day: args.day || '2026-12-24', area: exact ? '가상사업' : null, body: args.body };
        state.made.set(args.msg, made);
        return { ok: true, data: made };
      }
      if (op === 'list') return { ok: true, data: { ok: true, reports: [...state.made.values()].map((m) => ({ id: m.id, version: state.version, name: m.name, title: m.title, round_no: m.round_no, day: m.day, area: m.area, text: m.body })) } };
      if (op === 'choices') return { ok: true, data: { ok: true, what: args.what, choices: args.what === 'area' ? [{ id: AREA, name: '가상사업' }] : [{ id: ORG, name: '가상지부' }, { id: ORG.replace(/1$/, '2'), name: '가상지부 준비위' }] } };
      if (op === 'area' || op === 'org') {
        if (args.base_version !== state.version) return { ok: false, code: 'CHANGED' };
        const q = op === 'area' ? args.area : args.organization;
        if (q === '지부') return { ok: true, data: { ok: false, need: op, id: args.id, version: state.version, choices: [{ id: ORG, name: '가상지부' }, { id: ORG.replace(/1$/, '2'), name: '가상지부 준비위' }] } };
        if (q === '없는이름') return { ok: true, data: { ok: false, need: op, id: args.id, version: state.version, choices: [] } };
        state.version = V2;
        return { ok: true, data: { ok: true, kind: 'report', id: args.id, version: V2, action: 'edit', what: op, name: op === 'area' ? '가상사업' : '가상지부' } };
      }
      return { ok: false, code: 'BAD_INPUT' };
    },
  };
  return ctx;
}
const cmd = (over = {}) => ({ name: '보고', title: '', body: '', raw: '', messageId: 501, replyTo: null, forwarded: null, files: [], date: null, ...over });
const run = (ctx, c) => feature.commands['보고'].run(ctx, c);
const act = (ctx, name, data) => feature.actions[name](ctx, data);
const flat = (reply) => (reply.buttons || []).flat();
const adds = (ctx) => ctx.calls.filter((c) => c.name === 'tgb_report_add' && (c.args.op || 'add') === 'add');

test('모양: 약속대로 얼린 기능 하나, 명령은 `보고` 하나, 동작 이름은 reports.*', () => {
  assert.equal(feature.id, 'reports');
  assert.ok(Object.isFrozen(feature));
  assert.deepEqual(Object.keys(feature.commands), ['보고']);
  assert.equal(typeof feature.commands['보고'].help, 'string');
  for (const name of Object.keys(feature.actions)) assert.match(name, /^reports\.[a-zA-Z]+$/);
});

test('이름이 정기 회의와 맞으면 바로 한 건: 메시지 번호를 넘기고, 본문 서식 그대로, 열기·되돌리기 자료', async () => {
  const ctx = fakeCtx();
  const body = '첫 줄\n- 글머리 하나\n\n  들여쓴 줄\n1. 번호 줄';
  const reply = await run(ctx, cmd({ title: '가상회의', body: `\n${body}\n\n` }));
  assert.equal(adds(ctx).length, 1);
  assert.deepEqual(adds(ctx)[0].args, { op: 'add', name: '가상회의', body, msg: 501 }); // 날짜를 안 쓰면 day를 보내지 않는다(DB가 오늘)
  assert.match(reply.text, /^보고 만들었어요 · 가상 회의 4차 · 12\/24/);
  assert.match(reply.text, /사업영역: 가상사업/);
  assert.deepEqual(reply.record.undo, { tool: 'tgb_undo', args: { kind: 'report', id: ID, version: V1 } });
  assert.equal(reply.record.kind, 'report');
  assert.equal(reply.record.url, `https://app.example.test/app/?view=meetings&meeting=${ID}`);
  assert.deepEqual(flat(reply).map((b) => b.label), ['사업 달기', '조직 달기']);
  for (const b of flat(reply)) assert.deepEqual(b.data, { id: ID, version: V1 });
});

test('날짜: 명령이 준 날짜, 첫 줄 앞의 날짜 말, 못 알아들으면 만들지 않음', async () => {
  let ctx = fakeCtx();
  await run(ctx, cmd({ title: '가상회의', body: '결과', date: '2026-12-20' }));
  assert.equal(adds(ctx)[0].args.day, '2026-12-20');
  ctx = fakeCtx();
  await run(ctx, cmd({ title: '12/20 가상회의', body: '결과' }));
  assert.deepEqual([adds(ctx)[0].args.day, adds(ctx)[0].args.name], ['2026-12-20', '가상회의']);
  ctx = fakeCtx();
  await run(ctx, cmd({ title: '어제 가상회의', body: '결과' }));
  assert.equal(adds(ctx)[0].args.day, '2026-12-23');
  ctx = fakeCtx();
  const bad = await run(ctx, cmd({ title: '13/40 가상회의', body: '결과' }));
  assert.equal(ctx.calls.length, 0);
  assert.match(bad.text, /만들지 않았어요/);
  assert.deepEqual(leadingDay('2026.12.01 가상회의', NOW), { day: '2026-12-01', name: '가상회의' });
  assert.deepEqual(leadingDay('1/5 가상회의', NOW), { day: '2026-01-05', name: '가상회의' }); // 일주일 넘게 앞날이 되는 날짜는 없음(올해 1월은 지난 날)
  assert.deepEqual(leadingDay('12/30 가상회의', NOW), { day: '2026-12-30', name: '가상회의' }); // 일주일 안 앞날은 올해
  assert.equal(leadingDay('3/1 가상회의', new Date('2026-01-10T03:00:00Z')).day, '2025-03-01'); // 한참 앞날이면 지난해
  assert.deepEqual(leadingDay('가상회의 3차', NOW), { day: null, name: '가상회의 3차' });
  assert.equal(seoulDay(new Date('2026-12-23T15:30:00Z')), '2026-12-24');
});

test('본문 서식: 맨 앞 빈 줄과 맨 끝 빈칸만 떼고 나머지는 그대로', () => {
  assert.equal(cleanBody('\r\n \n  첫 줄\r\n\r\n- 둘\n\t셋  \n\n'), '  첫 줄\n\n- 둘\n\t셋');
  assert.equal(cleanBody(null), '');
});

test('이름이 여럿 비슷하면 만들지 않고 번호 단추로 묻고, 고른 뒤 한 건', async () => {
  const ctx = fakeCtx();
  const reply = await run(ctx, cmd({ title: '가상', body: '결과 한 줄' }));
  assert.equal(ctx.state.made.size, 0);
  assert.match(reply.text, /아직 만들지 않았어요/);
  assert.match(reply.text, /1\. 가상 회의\n2\. 가상회의 확대/);
  assert.deepEqual(flat(reply).map((b) => b.label), ['1', '2', '새 이름으로 만들기', '그만']);
  const second = flat(reply)[1];
  assert.equal(second.action, 'reports.make');
  assert.deepEqual(second.data, { day: null, msg: 501, name: '가상회의 확대', as: 'existing', body: '결과 한 줄' });
  const made = await act(ctx, second.action, second.data);
  assert.match(made.text, /^보고 만들었어요 · 가상회의 확대/);
  assert.equal(ctx.state.made.size, 1);
  assert.equal(adds(ctx).at(-1).args.as, 'existing');
});

test('이름이 없으면 [새 이름으로 만들기]를 한 번 묻고, 누른 뒤 한 건. [그만]은 아무것도 안 만든다', async () => {
  const ctx = fakeCtx();
  const reply = await run(ctx, cmd({ title: '처음 보는 모임', body: '결과' }));
  assert.equal(ctx.state.made.size, 0);
  assert.deepEqual(flat(reply).map((b) => b.label), ['새 이름으로 만들기', '그만']);
  const stop = await act(ctx, 'reports.cancel', {});
  assert.match(stop.text, /만들지 않았어요/);
  assert.equal(stop.edit, true);
  const fresh = flat(reply)[0];
  assert.equal(fresh.data.as, 'new');
  const made = await act(ctx, fresh.action, fresh.data);
  assert.match(made.text, /^보고 만들었어요 · 처음 보는 모임 · 12\/24/);
  assert.equal(ctx.state.made.size, 1);
});

test('같은 메시지로는 한 건: 같은 단추를 두 번 누르거나 같은 글이 다시 와도 둘이 되지 않는다', async () => {
  const ctx = fakeCtx();
  await run(ctx, cmd({ title: '가상회의', body: '결과' }));
  const again = await run(ctx, cmd({ title: '가상회의', body: '결과' })); // 같은 messageId
  assert.match(again.text, /이미 보고를 만들었어요/);
  assert.equal(again.record, undefined);
  assert.equal(ctx.state.made.size, 1);
  assert.ok(adds(ctx).every((c) => c.args.msg === 501));
  const other = await run(ctx, cmd({ title: '가상회의', body: '결과', messageId: 502 }));
  assert.match(other.text, /^보고 만들었어요/);
  assert.equal(ctx.state.made.size, 2);
});

test('메시지 번호가 없으면 만들지 않는다', async () => {
  const ctx = fakeCtx();
  const reply = await run(ctx, cmd({ title: '가상회의', body: '결과', messageId: undefined }));
  assert.equal(ctx.calls.length, 0);
  assert.match(reply.text, /만들지 않았어요/);
});

test('단추 글자에는 번호와 정해진 낱말만: 이름·기록 번호·본문은 data에만', async () => {
  const fixed = new Set(['새 이름으로 만들기', '그만', '사업 달기', '조직 달기', '이름으로 찾기', '앱에서 열기', '다시 확인']);
  const ctx = fakeCtx();
  const replies = [
    await run(ctx, cmd({ title: '가상', body: '결과' })),
    await run(ctx, cmd({ title: '가상회의', body: '결과', messageId: 601 })),
    await act(ctx, 'reports.area', { id: ID, version: V1 }),
    await act(ctx, 'reports.org', { id: ID, version: V1 }),
    await act(ctx, 'reports.orgSet', { id: ID, version: V1, organization: '지부' }),
    await run(ctx, cmd()),
  ];
  for (const reply of replies) {
    for (const b of flat(reply)) {
      assert.ok(fixed.has(b.label) || /^\d{1,2}$/.test(b.label), b.label);
      assert.doesNotMatch(b.action || '', /[0-9a-f]{8}-|가상/);
      if (b.url) assert.doesNotMatch(b.url, /[0-9a-f]{8}-[0-9a-f]{4}-/); // 주소 단추에도 기록 번호를 싣지 않는다
    }
  }
});

test('본문이 길면 단추에 싣지 않고 이름만 정한 뒤 본문을 다시 받는다(자료 2 KB 약속)', async () => {
  const ctx = fakeCtx();
  const long = '긴 결과 줄입니다.\n'.repeat(200);
  const reply = await run(ctx, cmd({ title: '가상', body: long }));
  for (const b of flat(reply)) assert.ok(new TextEncoder().encode(JSON.stringify(b.data)).length <= 2048);
  const first = flat(reply)[0];
  assert.equal(first.action, 'reports.pick');
  assert.equal(first.data.body, undefined);
  const ask = await act(ctx, first.action, first.data);
  assert.deepEqual(ask.expect, { action: 'reports.body', data: { name: '가상 회의', day: null, as: 'existing' } });
  assert.equal(ctx.state.made.size, 0);
  const made = await act(ctx, 'reports.body', { ...ask.expect.data, input: cmd({ name: null, raw: long, messageId: 777 }) });
  assert.match(made.text, /^보고 만들었어요 · 가상 회의/);
  assert.equal(adds(ctx).at(-1).args.msg, 777); // 다시 받은 글의 번호로 한 번
  assert.equal(adds(ctx).at(-1).args.body, long.trimEnd());
});

test('이름만 쓰면 본문을 기다리고, 본문 없이 `보고`는 최근 보고 목록', async () => {
  const ctx = fakeCtx();
  const ask = await run(ctx, cmd({ title: '12/20 가상회의' }));
  assert.deepEqual(ask.expect, { action: 'reports.body', data: { name: '가상회의', day: '2026-12-20' } });
  assert.equal(ctx.calls.length, 0);
  const made = await act(ctx, 'reports.body', { ...ask.expect.data, input: cmd({ name: null, raw: '결과 첫 줄\n- 둘', messageId: 801 }) });
  assert.match(made.text, /보고 만들었어요/);
  assert.deepEqual(adds(ctx)[0].args, { op: 'add', name: '가상회의', body: '결과 첫 줄\n- 둘', msg: 801, day: '2026-12-20' });
  const list = await run(ctx, cmd());
  assert.deepEqual(ctx.calls.at(-1).args, { op: 'list' });
  assert.match(list.text, /^최근 보고\n1\. 12\/20 가상 회의 4차 · 가상사업\n {3}결과 첫 줄/);
  assert.equal(list.record, undefined);
  const empty = await run(fakeCtx(), cmd());
  assert.match(empty.text, /아직 보고가 없어요/);
});

test('전달한 글은 명령으로도 본문으로도 받지 않는다(저장 0건)', async () => {
  const ctx = fakeCtx();
  const fwd = { from: '가상 사람', at: '2026-12-24T02:00:00Z' };
  const a = await run(ctx, cmd({ title: '가상회의', body: '결과', forwarded: fwd }));
  const b = await act(ctx, 'reports.body', { name: '가상회의', day: null, input: cmd({ name: null, raw: '보고 가상회의\n결과', forwarded: fwd, messageId: 9 }) });
  const c = await act(ctx, 'reports.orgName', { id: ID, version: V1, input: cmd({ raw: '가상지부', forwarded: fwd }) });
  for (const r of [a, b, c]) assert.match(r.text, /받지 않아요/);
  assert.equal(ctx.calls.length, 0);
});

test('저장됐는지 모르면 만들었다고 하지 않고 [다시 확인]: 같은 메시지 번호로 다시 묻는다', async () => {
  let fail = true;
  const ctx = fakeCtx({ tool: async (name, args) => ((args.op || 'add') === 'add' && fail ? { ok: false, code: 'UNKNOWN' } : null) });
  const reply = await run(ctx, cmd({ title: '가상회의', body: '결과' }));
  assert.match(reply.text, /확인 못 했어요/);
  assert.doesNotMatch(reply.text, /만들었어요/);
  assert.equal(reply.record, undefined);
  const again = flat(reply)[0];
  assert.deepEqual([again.label, again.action, again.data.msg], ['다시 확인', 'reports.make', 501]);
  fail = false;
  const made = await act(ctx, again.action, again.data);
  assert.match(made.text, /^보고 만들었어요/);
  assert.equal(ctx.state.made.size, 1);
});

test('거절 코드는 일상어로, 만들었다는 말 없이', async () => {
  for (const code of ['RATE_LIMITED', 'NOT_ALLOWED', 'NOT_READY', 'LOCKED', 'BAD_INPUT', 'DISCONNECTED']) {
    const ctx = fakeCtx({ tool: async () => ({ ok: false, code }) });
    const reply = await run(ctx, cmd({ title: '가상회의', body: '결과' }));
    assert.equal(typeof reply.text, 'string');
    assert.doesNotMatch(reply.text, /만들었어요/);
    assert.doesNotMatch(reply.text, new RegExp(code));
    assert.equal(reply.record, undefined);
  }
});

test('[사업 달기]: 누른 때의 판을 다시 읽고, 번호로 고르면 달고, 다음 단추에 새 판', async () => {
  const ctx = fakeCtx();
  await run(ctx, cmd({ title: '가상회의', body: '결과' }));
  const start = await act(ctx, 'reports.area', { id: ID, version: V1 });
  assert.match(start.text, /1\. 가상사업/);
  const pick = flat(start)[0];
  assert.deepEqual([pick.label, pick.action], ['1', 'reports.areaSet']);
  assert.deepEqual(pick.data, { id: ID, version: V1, area: AREA });
  const done = await act(ctx, pick.action, pick.data);
  assert.match(done.text, /^사업영역 달았어요 · 가상사업/);
  assert.deepEqual(flat(done), [{ label: '조직 달기', action: 'reports.org', data: { id: ID, version: V2 } }]);
  // 처음 답의 [조직 달기]는 옛 판을 싣고 있다: 시작할 때 지금 판을 다시 읽어 고르기까지 이어진다.
  const org = await act(ctx, 'reports.org', { id: ID, version: V1 });
  assert.equal(flat(org)[0].data.version, V2);
  const linked = await act(ctx, flat(org)[0].action, flat(org)[0].data);
  assert.match(linked.text, /^담당조직 달았어요 · 가상지부/);
});

test('[조직 달기]: 그사이 앱에서 고쳤으면 덮지 않고 알린다. 이름이 여럿이면 다시 묻고, 없으면 바뀐 것 없음', async () => {
  const ctx = fakeCtx();
  const stale = await act(ctx, 'reports.orgSet', { id: ID, version: 'old', organization: ORG });
  assert.match(stale.text, /덮지 않았어요/);
  const many = await act(ctx, 'reports.orgSet', { id: ID, version: V1, organization: '지부' });
  assert.match(many.text, /여럿이에요/);
  assert.deepEqual(flat(many).map((b) => b.label), ['1', '2', '이름으로 찾기']);
  const none = await act(ctx, 'reports.orgSet', { id: ID, version: V1, organization: '없는이름' });
  assert.match(none.text, /찾지 못했어요[\s\S]*바뀐 것은 없어요/);
  const ask = await act(ctx, 'reports.orgName', { id: ID, version: V1, ask: true });
  assert.deepEqual(ask.expect, { action: 'reports.orgName', data: { id: ID, version: V1 } });
  const typed = await act(ctx, 'reports.orgName', { id: ID, version: V1, input: cmd({ raw: '가상지부\n둘째 줄은 안 씀' }) });
  assert.match(typed.text, /^담당조직 달았어요/);
  assert.equal(ctx.calls.at(-1).args.organization, '가상지부');
  const broken = await act(ctx, 'reports.areaSet', { id: ID });
  assert.match(broken.text, /단추가 오래됐어요/);
});

test('기능 원문: 로그·AI·서버 열쇠·다른 도구를 쓰지 않는다', () => {
  const src = readFileSync('supabase/functions/_shared/tg-bot/features/reports.mjs', 'utf8');
  const code = src.replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /console\.|serviceFetch|fetch\(|Deno\.|process\.env|ai-assist|import /);
  const tools = [...code.matchAll(/ctx\.tool\(([^,)]+)/g)].map((m) => m[1].trim());
  assert.ok(tools.length >= 4 && tools.every((t) => t === 'TOOL'), tools.join());
  assert.match(code, /const TOOL = 'tgb_report_add';/);
  assert.match(code, /undo: \{ tool: 'tgb_undo'/);
  assert.doesNotMatch(code, /web2_trash|op: 'trash'/);
});

// ---- DB 원문(20261226050000) ----
const version = '20261226050000', stem = `${version}_tgb_report_add`;
const sql = readFileSync(`supabase/migrations/${stem}.sql`, 'utf8');
const sqlCode = sql.replace(/--.*$/gm, '');
const bodyOf = (text, sig) => { const i = text.indexOf(sig); assert.ok(i >= 0, sig); const a = text.indexOf('$$', i) + 2; return text.slice(a, text.indexOf('\n$$;', a) + 1); };
const md5 = (s) => createHash('md5').update(s).digest('hex');
const core = bodyOf(sql, 'create function private.app_mcp_w_report_body(');
const tool = bodyOf(sql, 'create or replace function private.app_mcp_w_tgb_report_add(');

test('DB: 승인형 workflow 확장 규칙이 받는다. 함수 둘(INVOKER·authenticated만), 표·정책·권한 변경 없음', () => {
  for (const mode of ['apply', 'dry-run']) {
    const plan = prepareMigration({ mode, version, runId: '1', root: `${process.cwd()}/` });
    assert.equal(plan.rules, 'expanded');
    assert.equal(plan.functions.length, 2);
  }
  assert.equal([...sqlCode.matchAll(/create (or replace )?function/g)].length, 2);
  assert.equal([...sqlCode.matchAll(/security invoker\nset search_path = ''/g)].length, 2);
  for (const g of [...sqlCode.matchAll(/^grant [^;]*;/gim)].map((m) => m[0].replace(/\s+/g, ' '))) assert.match(g, / to authenticated;$/, g);
  assert.doesNotMatch(sqlCode, /\bto (anon|public|service_role)\b|security definer|create policy|drop policy|alter table|create table|create trigger|disable row level|alter role|rtw_|app_collab_|\bexecute\s+(format|'|v_)/i);
  assert.match(sql, /insert into supabase_migrations\.schema_migrations \(version, name, statements\)\nvalues \('20261226050000', 'tgb_report_add',[^\n]*\ncommit;\n$/);
});

test('DB: 도구 함수는 첫 줄이 문지기, 만들기에는 메시지 번호가 꼭 있어야 하고, 몸통만 부른다', () => {
  const lines = tool.split('\n').map((l) => l.trim()).filter(Boolean);
  assert.equal(lines[lines.indexOf('begin') + 1], "v_ws := private.app_mcp_write_gate('tgb_report_add');");
  assert.match(tool, /private\.app_mcp_w_keys\(p_args, array\['op', 'name', 'body', 'day', 'as', 'msg', 'what', 'id', 'base_version', 'area', 'organization'\]\)/);
  assert.match(tool, /coalesce\(p_args ->> 'op', 'add'\) = 'add' and not \(p_args \? 'msg'\) then\s+raise exception using errcode = '22023', message = 'BAD_INPUT'/);
  assert.match(tool, /return private\.app_mcp_w_report_body\(v_ws, 'tgb_report_add', p_args\);/);
  assert.doesNotMatch(tool, /insert |update |delete /i);
});

test('DB: 앱 새 보고 창과 같은 칸·같은 값으로 넣는다(작업공간·주인은 서버가 정한 값)', () => {
  const insert = /insert into public\.app_meetings\(([^)]*)\)\s+values \(([\s\S]*?)\);\n/.exec(core);
  assert.ok(insert);
  assert.deepEqual(insert[1].split(',').map((s) => s.trim()), ['id', 'workspace_id', 'activity_kind', 'project_id', 'business_area_id', 'business_area_none', 'title',
    'series_name', 'round_no', 'meeting_at', 'notes', 'transcript_text', 'result_status', 'finalized_at', 'created_by']);
  assert.equal(insert[2].replace(/\s+/g, ' ').trim(),
    "v_id, p_ws, 'meeting', null, null, false, v_name, v_name, null, (v_day::timestamp + time '10:00') at time zone 'Asia/Seoul', '', v_body, 'final', pg_catalog.clock_timestamp(), (select auth.uid())");
  // 앱(app/team.js saveMeeting)이 보내는 칸과 맞대기: 화면에서 고른 것이 없을 때의 값.
  const app = readFileSync('app/team.js', 'utf8');
  for (const part of ["activity_kind:kind", "series_name:title", "round_no:Number.isFinite(roundNo)?roundNo:null", "meeting_at:toMeetingISO(meetingAt)", "transcript_text:transcript", "result_status:'final'", "finalized_at:new Date().toISOString()", 'created_by:user.id']) assert.ok(app.includes(part), part);
  assert.equal(readFileSync('app/report-default-at.mjs', 'utf8').includes("DEFAULT_REPORT_TIME='10:00'"), true);
  assert.equal(readFileSync('app/report-kinds.mjs', 'utf8').includes("DEFAULT_KIND='meeting'"), true);
  // 영역·차수·종류 묶음·기록 노트 거울은 표의 기존 트리거에 맡긴다: 이 함수는 노트·거울 표를 만지지 않는다.
  assert.doesNotMatch(core, /app_notes|app_note_folders|app_record_note|app_report_area_fills|app_report_round_fills|report_group/);
  assert.match(core, /if p_ws is null or \(select auth\.uid\(\)\) is null or not private\.app_is_workspace_owner\(p_ws\) then\s+raise exception using errcode = 'PT403', message = 'NOT_ALLOWED'/);
  assert.doesNotMatch(core, /p_args\s*->>?\s*'(workspace_id|user_id|created_by|owner_id)'/);
});

test('DB: 같은 메시지로 한 번 — 보고 id를 (작업공간, 메시지 번호)에서 정하고 기본 열쇠 겹침은 duplicate', () => {
  assert.match(core, /pg_catalog\.md5\('tgb_report_add:' \|\| p_ws::text \|\| ':' \|\| v_msg::text\)::uuid/);
  assert.match(core, /exception when unique_violation then\s+if v_msg is null then\s+raise;\s+end if;\s+return [^;]*'action', 'duplicate'/);
  assert.match(core, /\(p_args ->> 'msg'\) !~ '\^\[1-9\]\[0-9\]\{0,15\}\$'/);
});

test('DB: 회의 이름 맞추기는 앱과 같은 열쇠, 안 맞으면 쓰기 전에 need를 돌려준다', () => {
  assert.match(core, /pg_catalog\.lower\(pg_catalog\.regexp_replace\(coalesce\(v_name, ''\), '\\s\+', '', 'g'\)\)/);
  assert.ok(readFileSync('app/meeting-name-sorts.mjs', 'utf8').includes("replace(/\\s+/g, '').toLowerCase()"));
  assert.match(core, /coalesce\(nullif\(m\.activity_kind, ''\), 'meeting'\) = 'meeting'/);
  assert.match(core, /v_sorts -> 'presets'/);
  const need = core.indexOf("'need', 'name'"), insert = core.indexOf('insert into public.app_meetings');
  assert.ok(need > 0 && need < insert);
  assert.match(core, /if v_as = 'existing' and v_exact is null then\s+raise exception using errcode = 'P0002', message = 'NOT_FOUND'/);
  // 모든 읽기는 문지기가 정한 작업공간 안.
  for (const m of core.matchAll(/from public\.(app_meetings|app_spaces|app_suborganizations|app_record_links) (\w)\b([\s\S]*?)(;|\) k|\) z|into v_)/g)) {
    assert.match(m[3], new RegExp(`${m[2]}\\.workspace_id = p_ws|${m[2]}\\.id = any \\(v_ids\\) and ${m[2]}\\.workspace_id = p_ws`), m[0].slice(0, 120));
  }
});

test('DB: 고치는 일은 판 확인 뒤에만, 쓰기마다 기록 1행(report), 휴지통·지우기는 이 도구에 없다', () => {
  assert.match(core, /if v_row\.updated_at <> v_base then\s+raise exception using errcode = '40001', message = 'CHANGED'/);
  assert.equal([...core.matchAll(/perform private\.app_mcp_write_note\(p_ws, p_tool, 'report', v_id, [^;]*;/g)].length, 3);
  assert.deepEqual([...core.matchAll(/private\.app_mcp_write_note\(p_ws, p_tool, 'report', v_id, (?:v_day|null), '(\w+)'/g)].map((m) => m[1]), ['create', 'edit', 'edit']);
  assert.doesNotMatch(core, /delete from|truncate|'trash'/i);
  assert.match(core, /array\['add', 'list', 'choices', 'area', 'org'\]/);
  assert.match(core, /set business_area_id = v_target, business_area_none = false, updated_at = pg_catalog\.clock_timestamp\(\)/);
  assert.match(core, /public\.app_meeting_set_links\(v_id, v_base,/);
  // 프로필은 '목록에서 지운 이름' 한 칸만, 본인 줄만.
  const updates = [...core.matchAll(/update public\.(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(updates, ['app_profiles', 'app_meetings']);
  assert.match(core, /set meeting_name_sorts = p\.meeting_name_sorts #- array\['names', v_key\]\s+where p\.user_id = \(select auth\.uid\(\)\) and p\.meeting_name_sorts -> 'names' ->> v_key = 'del'/);
});

test('DB: 앞 단계가 다르면 멈추고, 짝 파일 5개가 같은 원문을 가리킨다', () => {
  assert.match(sql, /where version = '20261226000000'\) <> 1/);
  assert.match(sql, /prosrc like '%NOT_READY%'/);
  assert.match(sql, /conname = 'app_mcp_write_log_kind_check' and pg_get_constraintdef\(oid\) like '%''report''%'/);
  assert.match(sql, /raise exception 'TGB_REPORT_ADD_PREREQUISITE_CHANGED/);
  const read = (k) => readFileSync(`docs/${stem}.${k}`, 'utf8');
  const post = read('postcheck.sql'), rollback = read('rollback.sql');
  for (const k of ['precheck.sql', 'postcheck.sql']) {
    const text = read(k);
    assert.match(text, /^-- SELECT only\./);
    assert.ok([...text.matchAll(/^-- expect: .+ = (예|기록)$/gm)].length >= 5);
    assert.doesNotMatch(text.replace(/--.*$/gm, ''), /\b(insert|update|delete|create|alter|drop|grant|revoke)\b/i);
  }
  assert.ok(post.includes(md5(tool)) && post.includes(md5(core)));
  assert.ok(rollback.includes(md5(tool)) && rollback.includes(md5(core)));
  assert.match(rollback, /message = 'NOT_READY'/);
  assert.match(rollback, /drop function private\.app_mcp_w_report_body\(uuid, text, jsonb\);/);
  assert.match(rollback, /delete from supabase_migrations\.schema_migrations where version = '20261226050000' and name = 'tgb_report_add';\ncommit;\n$/);
  assert.match(read('snapshot.sql'), /^-- SELECT only\./);
  const summary = read('summary.md').trim().split('\n');
  assert.deepEqual(summary.map((l) => l.split(':')[0]), ['무엇이 바뀌나', '잘못되면', '되돌리는 법']);
});
