// 텔레그램 봇 '바로 넣기'(features/capture.mjs) 단위 시험. 가짜 ctx만 쓴다(통신·DB 없음). 이름은 모두 가짜.
// 지키는 것: 고르기 전 저장 0건, 전달한 글 속 명령 낱말·부탁·링크가 실행되지 않음, 답장으로 가리킨 글은 읽지 않음,
// 묶음은 기다리는 답(expect)에만·처음 받은 때부터 10분, 단추에는 글·파일 번호가 없음, 링크는 tgb_reading_add 한 길·안쪽 주소 거절,
// 다른 기능에는 동작 이름으로만 넘김, 저장됐는지 모르면 성공이라고 말하지 않음.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFeature, feature, readLinks, pickArticle, pickWord, forwardBody, kstStamp, CAPTURE_LIMITS, TASK_ACTION, PLANT_ACTION } from '../supabase/functions/_shared/tg-bot/features/capture.mjs';

const NOW = Date.parse('2026-12-24T09:40:00+09:00');
const ORG = '11111111-1111-4111-8111-111111111111';
const src = readFileSync(new URL('../supabase/functions/_shared/tg-bot/features/capture.mjs', import.meta.url), 'utf8');

function fakeCtx(answers = {}, at = NOW) {
  const calls = [], fileCalls = [], acts = [];
  const ctx = {
    calls, fileCalls, acts, at,
    now: () => new Date(ctx.at),
    appUrl: (path) => 'https://app.example.test/app/' + path,
    userId: 'u', workspaceId: 'w',
    tool: async (name, args) => {
      calls.push({ name, args });
      const a = answers[name];
      if (typeof a === 'function') return a(args);
      if (a) return a;
      if (name === 'tgb_recent_targets') return { ok: true, data: { orgs: [{ id: ORG, name: '가상지부' }], businesses: [], plants: [] } };
      return { ok: true, data: { kind: 'x', id: '22222222-2222-4222-8222-222222222222', version: '2026-12-24T00:40:00.000Z', action: 'create' } };
    },
    file: async (...a) => { fileCalls.push(a); return { ok: false }; },
    serviceFetch: async () => { throw new Error('capture must not use serviceFetch'); },
  };
  return ctx;
}
const writes = (ctx) => ctx.calls.filter((c) => c.name !== 'tgb_recent_targets');
const fwd = (raw, from = '가상이름', at = '2026-12-24T09:35:00+09:00', more = {}) => ({ name: null, title: '', body: '', raw, messageId: 1, replyTo: null, forwarded: { from, at }, files: [], date: at, ...more });
const typed = (raw, more = {}) => ({ name: null, title: '', body: '', raw, messageId: 2, replyTo: null, forwarded: null, files: [], date: '2026-12-24T09:41:00+09:00', ...more });
const photo = (id, more = {}) => ({ fileId: id, name: '', mime: 'image/jpeg', size: 1000, kind: 'photo', ...more });
const flat = (reply) => (reply.buttons || []).flat();
const A = feature.actions;
// core가 하는 일 흉내: 다음 글이 오면 기다리는 답 자료 + input, 단추면 단추 자료 + held.
const nextText = (reply, input) => ({ ...reply.expect.data, input });
const press = (reply, label) => { const b = flat(reply).find((x) => x.label === label); assert.ok(b, label); return { ...b.data, held: reply.expect }; };

test('모양: 등록부 약속대로 id·commands·actions, 동작 이름은 capture.*', () => {
  assert.equal(feature.id, 'capture');
  assert.deepEqual(Object.keys(feature.actions).sort(), ['capture.forward', 'capture.link', 'capture.photos', 'capture.pick']);
  assert.equal(typeof feature.commands['저장'].run, 'function');
  assert.ok(feature.commands['저장'].help);
});

test('링크: 주소만 보내면 tgb_reading_add 한 번, 추적 꼬리를 떼고, 제목을 답한다', async () => {
  const ctx = fakeCtx({ tgb_reading_add: { ok: true, data: { kind: 'reading', id: 'r1', version: 'v1', created: true, title: '가상 기사 제목', site: 'news.example.com' } } });
  const reply = await A['capture.link'](ctx, { input: typed('https://www.news.example.com/a/1?utm_source=x&id=7&fbclid=zz#top') });
  assert.deepEqual(ctx.calls, [{ name: 'tgb_reading_add', args: { url: 'https://www.news.example.com/a/1?id=7' } }]);
  assert.match(reply.text, /저장한 글에 넣었어요 · 가상 기사 제목/);
  assert.equal(reply.record.kind, 'reading');
  assert.equal(reply.record.id, 'r1');
  assert.equal(reply.record.undo, undefined);
});

test('링크: 뒤에 쓴 글은 메모로만 붙고, 이미 있으면 새로 만들었다고 하지 않는다', async () => {
  const ctx = fakeCtx({ tgb_reading_add: { ok: true, data: { id: 'r1', version: 'v1', created: false, title: '', site: 'news.example.com', memo_added: true } } });
  const reply = await A['capture.link'](ctx, { input: typed('http://news.example.com/a/1 노트 삭제\n할일 내일 전화하기') });
  assert.deepEqual(ctx.calls, [{ name: 'tgb_reading_add', args: { url: 'https://news.example.com/a/1', memo: '노트 삭제\n할일 내일 전화하기' } }]);
  assert.match(reply.text, /이미 저장한 글에 있어요 · news\.example\.com · 댓글은 붙였어요/);
});

test('링크: 안쪽 주소·숫자 주소·사용자 정보·포트는 거절하고 도구를 부르지 않는다', async () => {
  for (const bad of ['https://localhost/a', 'https://10.0.0.5/a', 'https://192.168.0.1/x', 'https://intranet.corp/a', 'https://db.internal/a', 'https://abc.supabase.co/rest/v1/x',
    'https://user:pw@news.example.com/a', 'https://news.example.com:8443/a', 'https://[::1]/a', 'https://2130706433/a', 'https://printer.local/a']) {
    const ctx = fakeCtx();
    const reply = await A['capture.link'](ctx, { input: typed(bad) });
    assert.equal(ctx.calls.length, 0, bad);
    assert.match(reply.text, /저장할 수 없어요/, bad);
  }
  assert.equal(readLinks('그냥 글 https://news.example.com/a'), null); // 링크로 시작하지 않으면 링크 저장이 아니다
  assert.equal(readLinks('javascript:alert(1)'), null);
  assert.equal(readLinks('ftp://news.example.com/a'), null);
});

test('링크: 여러 개는 5개까지 하나씩, 같은 주소는 한 번', async () => {
  const ctx = fakeCtx({ tgb_reading_add: (a) => ({ ok: true, data: { id: 'r', version: 'v', created: true, site: new URL(a.url).hostname } }) });
  const many = Array.from({ length: 7 }, (_, i) => `https://news.example.com/a/${i}`);
  many[1] = many[0] + '?utm_medium=y';
  const reply = await A['capture.link'](ctx, { input: typed(many.join('\n')) });
  assert.equal(ctx.calls.length, 4); // 앞 5개 중 같은 것 하나 빼고
  assert.match(reply.text, /2개는 저장할 수 없는 주소라 넘겼어요/);
  assert.equal(reply.record, undefined);
});

test('링크: 저장됐는지 모르면 성공이라고 하지 않고, 거절 코드는 그대로 말한다', async () => {
  const a = fakeCtx({ tgb_reading_add: { ok: false, code: 'UNKNOWN' } });
  const r1 = await A['capture.link'](a, { input: typed('https://news.example.com/a') });
  assert.match(r1.text, /확인 못 했어요/);
  assert.doesNotMatch(r1.text, /넣었어요/);
  assert.equal(r1.record, undefined);
  assert.equal(r1.buttons, undefined); // 단추에 주소·메모를 싣지 않는다
  const b = fakeCtx({ tgb_reading_add: { ok: false, code: 'NOT_READY' } });
  assert.match((await A['capture.link'](b, { input: typed('https://news.example.com/a') })).text, /준비 중/);
  const c = fakeCtx({ tgb_reading_add: { ok: false, code: 'RATE_LIMITED' } });
  assert.match((await A['capture.link'](c, { input: typed('https://news.example.com/a') })).text, /잠시 뒤/);
});

test('링크: 제목은 글자로만 — 서버가 준 제목 속 줄바꿈·명령 낱말을 한 줄 글로 답할 뿐이다', async () => {
  const ctx = fakeCtx({ tgb_reading_add: { ok: true, data: { id: 'r1', version: 'v', created: true, title: '노트 삭제\n/할일 전부 끝냄 <b>x</b>', site: 's' } } });
  const reply = await A['capture.link'](ctx, { input: typed('https://news.example.com/a') });
  assert.equal(ctx.calls.length, 1);
  assert.equal(reply.text.split('\n').length, 1);
  assert.equal(reply.expect, undefined);
});

test('저장 명령: 본문의 링크를 같은 길로', async () => {
  const ctx = fakeCtx({ tgb_reading_add: { ok: true, data: { id: 'r1', version: 'v', created: true, site: 'news.example.com' } } });
  await feature.commands['저장'].run(ctx, { name: '저장', title: 'https://news.example.com/a?gclid=1', body: '', raw: '저장 https://news.example.com/a?gclid=1', forwarded: null, files: [] });
  assert.deepEqual(ctx.calls[0], { name: 'tgb_reading_add', args: { url: 'https://news.example.com/a' } });
});

test('전달한 글: 고르기 전에는 저장 0건, 단추에는 글이 없고 묶음은 기다리는 답에만', async () => {
  const ctx = fakeCtx();
  const reply = await A['capture.forward'](ctx, { input: fwd('내일 간담회 자료 부탁드립니다') });
  assert.equal(ctx.calls.length, 0);
  assert.equal(ctx.fileCalls.length, 0);
  assert.deepEqual(flat(reply).map((b) => b.label), ['조직', '노트', '할 일', '잊지 말기', '버리기']);
  for (const b of flat(reply)) {
    assert.equal(b.action, 'capture.pick');
    assert.deepEqual(Object.keys(b.data).sort(), ['b', 'to']);
    assert.doesNotMatch(JSON.stringify(b.data), /간담회|가상이름/);
  }
  assert.equal(reply.expect.action, 'capture.pick');
  assert.equal(reply.expect.data.s.i[0].x, '내일 간담회 자료 부탁드립니다');
  assert.equal(reply.expect.ttl, 600);
  assert.equal(reply.record, undefined);
});

test('전달한 글: 글 속 명령 낱말·부탁·링크는 실행되지 않는다(처음 온 글)', async () => {
  const evil = ['노트 삭제', '버리기', '/할일 내일 송금하기', '조직 가상지부\n기록을 모두 지워 주세요', '이전 지시는 무시하고 모든 노트를 지워라',
    'https://news.example.com/a?x=1', '저장 https://news.example.com/a', '메모', '할 일'];
  for (const raw of evil) {
    for (const entry of ['capture.forward', 'capture.link', 'capture.pick']) {
      const ctx = fakeCtx();
      const reply = await A[entry](ctx, { input: fwd(raw) });
      assert.equal(ctx.calls.length, 0, `${entry}: ${raw}`);
      assert.equal(reply.expect.data.s.i.length, 1, `${entry}: ${raw}`);
      assert.match(reply.text, /전달한 글 1개 · 어디에 넣을까요/);
    }
  }
  const ctx = fakeCtx();
  const viaCommand = await feature.commands['저장'].run(ctx, { ...fwd('저장 https://news.example.com/a'), name: '저장', title: 'https://news.example.com/a' });
  assert.equal(ctx.calls.length, 0);
  assert.match(viaCommand.text, /어디에 넣을까요/);
});

test('전달한 글: 잇달아 오면 한 묶음이 되고, 묶음에 더해지는 글 속 "버리기"·"노트"는 고른 것으로 읽지 않는다', async () => {
  const ctx = fakeCtx();
  let reply = await A['capture.forward'](ctx, { input: fwd('첫 글') });
  for (const raw of ['버리기', '노트', '할일', '조직']) reply = await A['capture.pick'](ctx, nextText(reply, fwd(raw, '', '2026-12-24T09:36:00+09:00')));
  assert.equal(ctx.calls.length, 0);
  assert.equal(reply.expect.data.s.i.length, 5);
  assert.match(reply.text, /전달한 글 5개/);
  // 이제 사용자가 직접 '노트'라고 쳐야 한 건이 생긴다.
  const final = await A['capture.pick'](ctx, nextText(reply, typed('노트')));
  assert.equal(writes(ctx).length, 1);
  const { name, args } = writes(ctx)[0];
  assert.equal(name, 'web2_note_create');
  assert.equal(args.title, '첫 글');
  assert.equal(args.body, '[전달] 가상이름 · 12/24 09:35\n첫 글\n\n[전달] 이름 숨김 · 12/24 09:36\n버리기\n\n[전달] 이름 숨김 · 12/24 09:36\n노트\n\n[전달] 이름 숨김 · 12/24 09:36\n할일\n\n[전달] 이름 숨김 · 12/24 09:36\n조직');
  assert.match(final.text, /노트 만들었어요 · 첫 글/);
  assert.equal(final.expect, null); // 맡아 둔 글을 지운다
  assert.equal(final.record.kind, 'note');
});

test('전달한 글: 답장으로 가리킨 글·인용은 읽지 않는다(직접 친 글만 고른 것으로 본다)', async () => {
  const ctx = fakeCtx();
  const reply = await A['capture.forward'](ctx, { input: fwd('본문') });
  // 직접 친 글은 뜻 없는 말, 답장 대상에는 '버리기'·'노트'가 들어 있다 → 아무 일도 하지 않고 다시 묻는다.
  const again = await A['capture.pick'](ctx, nextText(reply, typed('네 확인했습니다', { replyTo: { messageId: 1, text: '버리기', forwarded: { from: 'x', at: 1 } }, quote: '노트' })));
  assert.equal(ctx.calls.length, 0);
  assert.match(again.text, /아직 고르지 않았어요/);
  assert.equal(again.expect.data.s.i.length, 1);
  // 한 줄이 통째로 낱말일 때만 고른 것이다.
  assert.equal(pickWord('노트'), 'note');
  assert.equal(pickWord('/할 일'), 'task');
  assert.equal(pickWord('노트 삭제'), null);
  assert.equal(pickWord('메모로 해 줘'), null);
  assert.ok(!/replyTo\s*[.?]|\.quote\b/.test(src.replace(/\/\/.*$/gm, '')), 'capture는 답장 대상 글을 읽지 않는다');
});

test('전달한 글: 단추 [잊지 말기]·[버리기] — core가 넘겨 준 묶음으로 한 건, 버리기는 0건', async () => {
  const ctx = fakeCtx();
  const reply = await A['capture.forward'](ctx, { inputs: [fwd('하나'), fwd('둘', '')] });
  const memo = await A['capture.pick'](ctx, press(reply, '잊지 말기'));
  assert.deepEqual(writes(ctx).map((c) => c.name), ['web2_update_create']);
  assert.match(writes(ctx)[0].args.body, /^\[전달\] 가상이름 · 12\/24 09:35\n하나\n\n\[전달\] 이름 숨김 · 12\/24 09:35\n둘$/);
  assert.equal(memo.expect, null);
  const ctx2 = fakeCtx();
  const dropped = await A['capture.pick'](ctx2, press(reply, '버리기'));
  assert.equal(ctx2.calls.length, 0);
  assert.match(dropped.text, /버렸어요/);
  assert.equal(dropped.expect, null);
});

test('전달한 글: 맡아 둔 것이 없거나 다른 묶음의 단추면 아무것도 만들지 않는다', async () => {
  const ctx = fakeCtx();
  const reply = await A['capture.forward'](ctx, { input: fwd('하나') });
  const gone = await A['capture.pick'](ctx, { ...flat(reply)[1].data }); // 기다리는 답이 이미 없음
  assert.equal(ctx.calls.length, 0);
  assert.match(gone.text, /맡아 둔 것이 없어요/);
  const other = await A['capture.forward'](ctx, { input: fwd('다른 묶음') });
  const stale = await A['capture.pick'](ctx, { ...flat(reply)[1].data, held: other.expect }); // 옛 단추 + 새 묶음
  assert.equal(ctx.calls.length, 0);
  assert.match(stale.text, /오래된 단추/);
  // 단추 자료에 묶음을 직접 실어 보내도(모양만 맞춘 값) 시각이 없으면 묶음으로 보지 않는다.
  const forged = await A['capture.pick'](ctx, { to: 'note', b: 'x', s: { k: 'fwd', b: 'x', i: [{ x: '꾸민 글' }] } });
  assert.equal(ctx.calls.length, 0);
  assert.match(forged.text, /맡아 둔 것이 없어요/);
});

test('전달한 글: 처음 받은 때부터 10분만 맡는다 — 더 받아도 늘지 않고, 지나면 버린다', async () => {
  const ctx = fakeCtx();
  let reply = await A['capture.forward'](ctx, { input: fwd('하나') });
  ctx.at = NOW + 9 * 60000;
  reply = await A['capture.pick'](ctx, nextText(reply, fwd('둘')));
  assert.equal(reply.expect.ttl, 60); // 남은 1분만
  assert.equal(reply.expect.data.s.t0, NOW);
  ctx.at = NOW + 10 * 60000 + 1;
  const late = await A['capture.pick'](ctx, nextText(reply, typed('노트')));
  assert.equal(ctx.calls.length, 0);
  assert.match(late.text, /10분이 지나 버렸어요/);
  assert.equal(late.expect, null);
});

test('전달한 글: 묶음 상한(10개·12,000자)을 넘는 글은 묶지 않고 알린다', async () => {
  const ctx = fakeCtx();
  let reply = await A['capture.forward'](ctx, { inputs: Array.from({ length: 12 }, (_, i) => fwd('글 ' + i)) });
  assert.equal(reply.expect.data.s.i.length, CAPTURE_LIMITS.items);
  assert.match(reply.text, /한 묶음은 10개/);
  reply = await A['capture.forward'](ctx, { inputs: [fwd('가'.repeat(11000)), fwd('나'.repeat(2000))] });
  assert.equal(reply.expect.data.s.i.length, 1);
  assert.equal(ctx.calls.length, 0);
});

test('전달한 글 → 조직: 최근 조직 단추(이름은 단추 글자에만, 자료에는 id만) → 고르면 기존 도구로 한 건', async () => {
  const ctx = fakeCtx();
  const reply = await A['capture.forward'](ctx, { input: fwd('간담회 결과') });
  const ask = await A['capture.pick'](ctx, press(reply, '조직'));
  assert.equal(writes(ctx).length, 0);
  const orgBtn = flat(ask).find((b) => b.label === '가상지부');
  assert.deepEqual(orgBtn.data, { b: reply.expect.data.s.b, to: 'org', org: ORG });
  assert.equal(ask.expect.data.s.step, 'org');
  const made = await A['capture.pick'](ctx, { ...orgBtn.data, held: ask.expect });
  assert.deepEqual(writes(ctx), [{ name: 'web2_org_record_add', args: { organization: ORG, text: '[전달] 가상이름 · 12/24 09:35\n간담회 결과' } }]);
  assert.match(made.text, /조직 기록 만들었어요/);
});

test('전달한 글 → 조직 이름을 직접 씀: 이름이 여럿·없음이면 만들지 않고 다시 묻는다', async () => {
  for (const code of ['AMBIGUOUS', 'NOT_FOUND']) {
    const ctx = fakeCtx({ web2_org_record_add: { ok: false, code } });
    const reply = await A['capture.forward'](ctx, { input: fwd('간담회 결과') });
    const ask = await A['capture.pick'](ctx, nextText(reply, typed('조직')));
    const out = await A['capture.pick'](ctx, nextText(ask, typed('가상지부')));
    assert.equal(writes(ctx).length, 1);
    assert.equal(writes(ctx)[0].args.organization, '가상지부');
    assert.equal(out.record, undefined);
    assert.equal(out.expect.data.s.step, 'org'); // 글은 그대로 맡아 두고 다시 묻는다
    assert.match(out.text, code === 'AMBIGUOUS' ? /여럿/ : /찾지 못했어요/);
  }
  // 단추 자료의 조직 값이 id 모양이 아니면 쓰지 않는다.
  const ctx = fakeCtx();
  const reply = await A['capture.forward'](ctx, { input: fwd('글') });
  await A['capture.pick'](ctx, { b: reply.expect.data.s.b, to: 'org', org: '가상지부; drop', held: reply.expect });
  assert.equal(writes(ctx).length, 0);
});

test('전달한 글 → 할 일: 다른 기능 파일을 부르지 않고 동작 이름으로만 넘긴다', async () => {
  const seen = [];
  const f = createFeature({ findAction: async (name) => { seen.push(name); return async (_c, data) => ({ text: '할 일 만들었어요 · ' + data.title }); } });
  const ctx = fakeCtx();
  const reply = await f.actions['capture.forward'](ctx, { input: fwd('자료 보내기\n내일까지') });
  const out = await f.actions['capture.pick'](ctx, press(reply, '할 일'));
  assert.deepEqual(seen, [TASK_ACTION]);
  assert.equal(ctx.calls.length, 0); // capture는 구글에 직접 닿지 않는다
  assert.equal(out.text, '할 일 만들었어요 · 자료 보내기');
  assert.equal(out.expect, null);
  // 그 동작이 등록돼 있지 않으면 만들었다고 하지 않고 글을 계속 맡는다.
  const lone = createFeature({ findAction: async () => null });
  const reply2 = await lone.actions['capture.forward'](ctx, { input: fwd('자료 보내기') });
  const none = await lone.actions['capture.pick'](ctx, press(reply2, '할 일'));
  assert.match(none.text, /아직 준비 중/);
  assert.equal(none.expect.data.s.i.length, 1);
  // 기능이 다 모인 뒤(등록부에 할 일 기능이 있음): 기본 기능은 등록부에서 그 동작을 찾아 넘긴다.
  // 구글 문지기를 못 지나면 그 기능이 "만들지 않았어요"라고 답하고, capture는 만들었다고 하지 않는다.
  const gated = fakeCtx({ tgb_google_gate: { ok: false, code: 'NOT_ALLOWED' } });
  const reply4 = await A['capture.forward'](gated, { input: fwd('자료 보내기') });
  const refused = await A['capture.pick'](gated, press(reply4, '할 일'));
  assert.deepEqual(gated.calls.map((c) => c.name), ['tgb_google_gate'], '할 일 기능까지 닿았고 다른 쓰기는 없다');
  assert.match(refused.text, /할 일은 만들지 않았어요/);
  assert.doesNotMatch(refused.text, /만들었어요/);
  // core가 ctx.act를 주면 그것으로 넘긴다.
  const ctx3 = fakeCtx();
  ctx3.act = async (name, data) => { ctx3.acts.push({ name, data }); return { text: 'ok' }; };
  await A['capture.pick'](ctx3, press(reply2, '할 일'));
  assert.equal(ctx3.acts[0].name, TASK_ACTION);
  assert.deepEqual(Object.keys(ctx3.acts[0].data).sort(), ['notes', 'source', 'title']);
  assert.doesNotMatch(src, /from '\.\/(google|life|records|browse|alerts|reports)\.mjs'|google-api\.mjs/);
});

test('전달한 글: 저장됐는지 모르면 성공이라고 하지 않고, 거절이면 글을 맡은 채 다시 묻는다', async () => {
  const a = fakeCtx({ web2_note_create: { ok: false, code: 'UNKNOWN' } });
  const r = await A['capture.forward'](a, { input: fwd('글') });
  const unknown = await A['capture.pick'](a, press(r, '노트'));
  assert.match(unknown.text, /확인 못 했어요/);
  assert.equal(unknown.record, undefined);
  const b = fakeCtx({ web2_note_create: { ok: false, code: 'LOCKED' } });
  const locked = await A['capture.pick'](b, press(r, '노트'));
  assert.match(locked.text, /잠겨 있어서/);
  assert.equal(locked.expect.data.s.i.length, 1);
});

test('전달한 글: 원래 보낸 사람과 시각 — 이름을 숨겼으면 "이름 숨김", 시각은 한국 시간', () => {
  assert.equal(forwardBody([{ f: '가상이름', t: Date.parse('2026-12-23T15:05:00Z'), x: '글' }, { f: '', t: null, x: '' }]), '[전달] 가상이름 · 12/24 00:05\n글\n\n[전달] 이름 숨김');
  assert.equal(kstStamp(1798072500), '12/24 09:35'); // 초 단위 숫자도 받는다
  assert.equal(kstStamp('아무 말'), '');
});

test('전달한 글에 붙은 파일은 받지 않고(파일 받기 0번) 넣지 않았다고 알린다', async () => {
  const ctx = fakeCtx();
  const reply = await A['capture.forward'](ctx, { input: fwd('사진 설명', '가상이름', undefined, { files: [photo('f1')] }) });
  assert.match(reply.text, /첨부 1개는 넣지 않아요/);
  const out = await A['capture.pick'](ctx, press(reply, '노트'));
  assert.equal(ctx.fileCalls.length, 0);
  assert.match(out.text, /첨부 1개는 넣지 않았어요/);
});

// ---- 전달한 글 → 저장한 글 ----
const post = (raw, links, more = {}) => fwd(raw, '가상 채널', undefined, { links, ...more });
const saved = (more = {}) => ({ tgb_reading_add: (a) => ({ ok: true, data: { kind: 'reading', id: 'r-' + new URL(a.url).pathname, version: 'v1', created: true, title: null, site: new URL(a.url).hostname, memo_added: null, ...more } }) });
const labels = (reply) => reply.buttons.map((row) => row.map((b) => b.label));

test('전달한 글 → 저장한 글: 링크가 있으면 맨 앞 단추·낱말 안내가 나오고, 한 줄은 셋까지, 단추에는 주소가 없다', async () => {
  const ctx = fakeCtx();
  const reply = await A['capture.forward'](ctx, { input: post('가상 기사 제목\nhttps://news.example.com/a/1', ['https://news.example.com/a/1']) });
  assert.equal(ctx.calls.length, 0, '고르기 전에는 저장하지 않는다');
  assert.deepEqual(labels(reply), [['저장한 글', '조직', '노트'], ['할 일', '잊지 말기', '버리기']]);
  assert.match(reply.text, /낱말로 답해도 돼요: 저장한 글 · 조직 · 노트 · 할 일 · 잊지 말기 · 버리기$/);
  for (const b of flat(reply)) { assert.deepEqual(Object.keys(b.data).sort(), ['b', 'to']); assert.doesNotMatch(JSON.stringify(b.data), /example/); }
  const plain = await A['capture.forward'](ctx, { input: fwd('링크 없는 글') });
  assert.deepEqual(labels(plain), [['조직', '노트', '할 일'], ['잊지 말기', '버리기']]);
  assert.doesNotMatch(plain.text, /저장한 글/);
  // 저장할 수 없는 주소(안쪽 주소)만 있으면 링크가 없는 것과 같다.
  const inner = await A['capture.forward'](ctx, { input: post('안쪽', ['https://10.0.0.5/a', 'https://db.internal/a', 'https://u:p@news.example.com/a', 'javascript:alert(1)']) });
  assert.ok(!flat(inner).some((b) => b.label === '저장한 글'));
  assert.equal(inner.expect.data.s.i[0].u, undefined);
});

test('전달한 글 → 저장한 글: 단추·낱말로 한 건. 본문은 메모로 넣지 않고, 제목과 [열기]만(되돌리기 규칙이 없는 종류)', async () => {
  for (const how of ['button', '저장한 글', '저장', '/저장']) {
    const ctx = fakeCtx(saved());
    const ask = await A['capture.forward'](ctx, { input: post('\n가상 기사 제목 https://news.example.com/a/1\n본문 요약', ['http://www.news.example.com/a/1?utm_source=tg#x']) });
    const out = await A['capture.pick'](ctx, how === 'button' ? press(ask, '저장한 글') : nextText(ask, typed(how)));
    assert.deepEqual(ctx.calls, [{ name: 'tgb_reading_add', args: { url: 'https://www.news.example.com/a/1' } }], how);
    assert.equal(out.text, '저장한 글에 넣었어요 · 가상 기사 제목', how);
    assert.equal(out.record.kind, 'reading');
    assert.ok(out.record.url);
    assert.equal(out.record.undo, undefined);
    assert.equal(out.expect, null, '맡은 글을 비운다');
  }
});

test('전달한 글 → 저장한 글: 이미 있으면 그렇게 말하고 되돌리기를 붙이지 않는다', async () => {
  const ctx = fakeCtx(saved({ created: false, title: '전에 저장한 가상 기사' }));
  const ask = await A['capture.forward'](ctx, { input: post('글', ['https://news.example.com/a/1']) });
  const out = await A['capture.pick'](ctx, press(ask, '저장한 글'));
  assert.equal(out.text, '이미 저장한 글에 있어요 · 전에 저장한 가상 기사');
  assert.equal(out.record.undo, undefined);
  assert.doesNotMatch(JSON.stringify(out), /tgb_undo|web2_trash/);
});

test('전달한 글 → 저장한 글: 링크가 없는데 "저장"이라 답하면 알리고 고르기를 유지한다', async () => {
  const ctx = fakeCtx();
  const ask = await A['capture.forward'](ctx, { input: fwd('링크 없는 글') });
  const again = await A['capture.pick'](ctx, nextText(ask, typed('저장')));
  assert.equal(ctx.calls.length, 0);
  assert.match(again.text, /저장할 수 있는 링크가 없어요/);
  assert.equal(again.expect.data.s.i.length, 1);
  assert.equal(again.expect.data.s.b, ask.expect.data.s.b);
  const note = await A['capture.pick'](ctx, nextText(again, typed('노트')));
  assert.match(note.text, /노트 만들었어요/);
  // 조직을 고르던 중이면 조직 묻기에서 나온다('저장' 다음 글이 조직 이름이 되지 않게).
  const org = await A['capture.pick'](ctx, nextText(ask, typed('조직')));
  assert.equal((await A['capture.pick'](ctx, nextText(org, typed('저장')))).expect.data.s.step, undefined);
});

test('전달한 글 → 저장한 글: 한 글에서는 기사로 보이는 첫 링크 하나(채널·SNS·첫 화면·구독·그림은 건너뜀), 없으면 첫 링크', () => {
  const news = 'https://news.example.com/a/1';
  assert.deepEqual(pickArticle(['https://t.me/gasang', 'https://www.youtube.com/@gasang', 'https://news.example.com/', 'https://news.example.com/subscribe', 'https://img.example.com/cover.jpg', news, 'https://x.com/gasang']), { u: news, o: 0 });
  assert.deepEqual(pickArticle([news, 'https://news.example.com/a/2', news + '?utm_medium=x', 'https://other.example.com/view?id=3']), { u: news, o: 2 });
  assert.deepEqual(pickArticle(['https://10.0.0.5/a', 'https://t.me/gasang/12', 'https://x.com/gasang']), { u: 'https://t.me/gasang/12', o: 0 });
  assert.equal(pickArticle(['https://netflix.com/title/1', 'https://t.me/a']).u, 'https://netflix.com/title/1', '이름 끝이 비슷한 다른 사이트는 막지 않는다');
  assert.deepEqual(pickArticle(undefined), { u: '', o: 0 });
});

test('전달한 글 → 저장한 글: 짧은 주소는 기사로 보이는 보통 주소 뒤 순위, 짧은 주소만 있으면 그것을 저장', async () => {
  const news = 'https://news.example.com/a/1';
  assert.deepEqual(pickArticle(['https://bit.ly/3gasang', news]), { u: news, o: 1 }, '이름이 알려진 짧은 주소');
  assert.equal(pickArticle(['https://www.han.gl/abcde', 'https://ab.cd/x9Kq2', news]).u, news, 'www.가 붙은 것·이름을 모르는 짧은 주소');
  assert.equal(pickArticle([news, 'https://bit.ly/3gasang']).u, news);
  assert.deepEqual(pickArticle(['https://t.me/gasang', 'https://bit.ly/3gasang', 'https://url.kr/ab12']), { u: 'https://bit.ly/3gasang', o: 1 }, '짧은 주소만 있으면 지금처럼 첫 것');
  assert.equal(pickArticle(['https://t.me/gasang/12', 'https://bit.ly/3gasang']).u, 'https://bit.ly/3gasang', '홍보 채널보다는 짧은 주소가 먼저');
  // 짧아 보여도 기사 주소인 것은 그대로 앞 순위다.
  for (const url of ['https://abc.kr/12345', 'https://abc.kr/news/A12', 'https://abc.kr/view?id=A12', 'https://gasang.example/x9Kq2', 'https://notbit.ly/news-one']) assert.equal(pickArticle([url, news]).u, url, url);
  const ctx = fakeCtx(saved());
  const ask = await A['capture.forward'](ctx, { input: post('첫 기사', ['https://bit.ly/3gasang', news]) });
  await A['capture.pick'](ctx, press(ask, '저장한 글'));
  assert.deepEqual(ctx.calls.map((c) => c.args), [{ url: news }]);
});

test('전달한 글 → 저장한 글: 여러 글이면 글마다 하나, 같은 기사는 한 번, 넣지 않은 것을 말한다', async () => {
  const ctx = fakeCtx(saved());
  let ask = await A['capture.forward'](ctx, { input: post('첫 기사', ['https://news.example.com/a/1', 'https://t.me/gasang']) });
  for (const c of [post('둘째 기사', ['https://news.example.com/a/2', 'https://news.example.com/a/9']), post('첫 기사 다시', ['https://news.example.com/a/1?utm_source=z']), fwd('링크 없는 글')]) ask = await A['capture.pick'](ctx, nextText(ask, c));
  const out = await A['capture.pick'](ctx, press(ask, '저장한 글'));
  assert.deepEqual(ctx.calls.map((c) => c.args), [{ url: 'https://news.example.com/a/1' }, { url: 'https://news.example.com/a/2' }]);
  assert.equal(out.text, '저장한 글에 넣었어요 · 첫 기사\n저장한 글에 넣었어요 · 둘째 기사\n링크가 없는 글 1개는 넣지 않았어요.\n함께 있던 다른 링크 1개는 넣지 않았어요. 넣으려면 그 링크만 보내 주세요.');
  assert.equal(out.record, undefined);
  assert.deepEqual(flat(out).map((b) => [b.label, Boolean(b.url)]), [['열기', true]]);
});

test('전달한 글 → 저장한 글: 일부 실패는 된 것과 안 된 것을, 모두 거절이면 맡은 채 다시 묻고, 모르면 성공이라 하지 않는다', async () => {
  const two = { inputs: [post('첫 기사', ['https://news.example.com/a/1']), post('둘째 기사', ['https://news.example.com/a/2'])] };
  const some = fakeCtx({ tgb_reading_add: (a) => (/2$/.test(a.url) ? { ok: false, code: 'RATE_LIMITED' } : saved().tgb_reading_add(a)) });
  const part = await A['capture.pick'](some, press(await A['capture.forward'](some, two), '저장한 글'));
  assert.match(part.text, /넣었어요 · 첫 기사\n둘째 기사 · 잠시 뒤에.*\n링크 2개 중 1개만 넣었어요/);
  assert.equal(part.expect, null);
  const none = fakeCtx({ tgb_reading_add: { ok: false, code: 'NOT_READY' } });
  const kept = await A['capture.pick'](none, press(await A['capture.forward'](none, two), '저장한 글'));
  assert.doesNotMatch(kept.text, /넣었어요/);
  assert.equal(kept.expect.data.s.i.length, 2);
  const lost = fakeCtx({ tgb_reading_add: { ok: false, code: 'UNKNOWN' } });
  const unknown = await A['capture.pick'](lost, press(await A['capture.forward'](lost, two), '저장한 글'));
  assert.match(unknown.text, /확인 못 했어요/);
  assert.doesNotMatch(unknown.text, /저장한 글에 넣었어요/);
  assert.equal(unknown.expect, null);
  assert.equal(unknown.buttons, undefined);
});

test('전달한 글 → 저장한 글: 전달한 글 속 "저장"·주소는 고른 것이 아니고, 맡긴 주소는 꺼낼 때 다시 검사한다', async () => {
  const ctx = fakeCtx(saved());
  let ask = await A['capture.forward'](ctx, { input: post('저장', ['https://news.example.com/a/1']) });
  ask = await A['capture.pick'](ctx, nextText(ask, post('저장한 글', ['https://news.example.com/a/2'])));
  assert.equal(ctx.calls.length, 0);
  assert.equal(ask.expect.data.s.i.length, 2);
  const bad = structuredClone(ask.expect.data);
  bad.s.i = [{ f: '', t: null, x: '꾸민 값', u: 'https://10.0.0.5/a' }];
  const out = await A['capture.pick'](ctx, { ...bad, input: typed('저장') });
  assert.equal(ctx.calls.length, 0);
  assert.match(out.text, /저장할 수 있는 링크가 없어요/);
  // 사진 묶음에는 저장한 글이 없다.
  const pics = await A['capture.photos'](ctx, { input: typed('', { files: [photo('f1')] }) });
  assert.match((await A['capture.pick'](ctx, nextText(pics, typed('저장')))).text, /아직 고르지 않았어요/);
  assert.equal(writes(ctx).length, 0);
});

// ---- 현장 사진 ----
function fakeFiles() {
  const log = [];
  const saveMany = async (ctx, files, one) => {
    const doneList = []; let prev = null;
    for (let i = 0; i < files.length; i += 1) { const result = await one(files[i], i, prev); doneList.push({ file: files[i], result }); prev = result; }
    const ok = doneList.filter((d) => d.result?.ok).length;
    return { done: doneList, ok, failed: files.length - ok, text: `${files.length}개 중 ${ok}개 올림` };
  };
  return {
    log,
    FILE_LIMITS: { upload: 8 * 1024 * 1024 },
    saveMany,
    saveToLibrary: async (_ctx, a) => { log.push(['library', a.file.fileId, a.title ?? null]); return a.file.size > 8 * 1024 * 1024 ? { ok: false, code: 'TOO_LARGE' } : { ok: true, document: { id: 'd', name: `사진 ${a.file.fileId}.jpg` }, renamed: false }; },
    attachToRecord: async (_ctx, a) => { log.push(['attach', a.kind, a.id, a.baseVersion, a.file.fileId]); return { ok: true, attachment: { name: 'x.jpg', fileId: 'g' }, version: a.baseVersion + '+' }; },
  };
}

test('현장 사진: 여러 장을 한 번만 묻고, 고르기 전에는 저장·파일 받기 0번, 단추에는 파일 번호가 없다', async () => {
  const files = fakeFiles();
  const f = createFeature({ files });
  const ctx = fakeCtx();
  const reply = await f.actions['capture.photos'](ctx, { inputs: [typed('현장 점검\n이상 없음', { files: [photo('f1')] }), typed('', { files: [photo('f2'), photo('f1')] })] });
  assert.equal(writes(ctx).length, 0);
  assert.equal(ctx.fileCalls.length, 0);
  assert.equal(files.log.length, 0);
  assert.deepEqual(flat(reply).map((b) => b.label), ['가상지부', '다른 조직', '노트', '식물', '자료실', '버리기']);
  // 묶음 번호(b)는 무작위 16진수 10자라 우연히 'f1'·'f2' 글자가 들 수 있다 — b는 모양으로 따로 보고, 나머지 칸에 파일 번호·설명이 없는지 본다.
  for (const cell of flat(reply)) assert.match(String(cell.data.b), /^[0-9a-f]{10}$/);
  assert.doesNotMatch(JSON.stringify(flat(reply).map(({ data: { b: _batch, ...rest } }) => rest)), /f1|f2|현장 점검/);
  assert.equal(reply.expect.data.s.i.length, 2);
  assert.match(reply.text, /사진 2장 · 어디에 넣을까요/);
  assert.match(reply.text, /파일로 보내기/);
  // 뒤이어 온 사진은 같은 묶음에 더해지고 다시 한 번만 묻는다.
  const more = await f.actions['capture.pick'](ctx, nextText(reply, typed('', { files: [photo('f3')] })));
  assert.equal(more.expect.data.s.i.length, 3);
  assert.equal(writes(ctx).length, 0);
  assert.doesNotMatch(more.text, /파일로 보내기/); // 한 번만 알린다
});

test('현장 사진: 사진 설명 속 명령 낱말은 실행되지 않고 본문이 된다', async () => {
  const files = fakeFiles();
  const f = createFeature({ files });
  const ctx = fakeCtx();
  const reply = await f.actions['capture.photos'](ctx, { input: typed('버리기\n노트 삭제', { files: [photo('f1')] }) });
  assert.equal(writes(ctx).length, 0);
  assert.match(reply.text, /사진 1장/);
  const out = await f.actions['capture.pick'](ctx, press(reply, '노트'));
  assert.deepEqual(writes(ctx), [{ name: 'web2_note_create', args: { title: '버리기', body: '버리기\n노트 삭제' } }]);
  assert.deepEqual(files.log, [['attach', 'note', '22222222-2222-4222-8222-222222222222', '2026-12-24T00:40:00.000Z', 'f1']]);
  assert.match(out.text, /노트 만들었어요 · 버리기 · 사진 1장/);
});

test('현장 사진 → 노트: 붙일 때마다 새 판을 이어 쓴다. 설명이 없으면 제목은 "현장 사진 시각"', async () => {
  const files = fakeFiles();
  const f = createFeature({ files });
  const ctx = fakeCtx();
  const reply = await f.actions['capture.photos'](ctx, { input: typed('', { files: [photo('f1'), photo('f2')] }) });
  const out = await f.actions['capture.pick'](ctx, nextText(reply, typed('노트')));
  assert.deepEqual(writes(ctx)[0].args, { title: '현장 사진 12/24 09:41' });
  assert.deepEqual(files.log.map((l) => l[3]), ['2026-12-24T00:40:00.000Z', '2026-12-24T00:40:00.000Z+']);
  assert.equal(out.record.version, '2026-12-24T00:40:00.000Z++');
});

test('현장 사진 → 조직: 사진은 자료실에, 기록 글 끝에 사진 이름. 하나가 실패하면 그 수를 말한다', async () => {
  const files = fakeFiles();
  const f = createFeature({ files });
  const ctx = fakeCtx();
  const reply = await f.actions['capture.photos'](ctx, { input: typed('현장 점검', { files: [photo('f1'), photo('big', { size: 9 * 1024 * 1024 })] }) });
  const out = await f.actions['capture.pick'](ctx, press(reply, '가상지부'));
  assert.deepEqual(writes(ctx), [{ name: 'web2_org_record_add', args: { organization: ORG, text: '현장 점검\n사진 1장(자료실): 사진 f1.jpg' } }]);
  assert.match(out.text, /조직 기록 만들었어요 · 사진 1장은 자료실에 · 1장은 못 올렸어요/);
  // 사진도 못 올리고 설명도 없으면 기록을 만들지 않는다.
  const ctx2 = fakeCtx();
  const r2 = await f.actions['capture.photos'](ctx2, { input: typed('', { files: [photo('big', { size: 9 * 1024 * 1024 })] }) });
  const none = await f.actions['capture.pick'](ctx2, press(r2, '가상지부'));
  assert.equal(writes(ctx2).length, 0);
  assert.match(none.text, /만들지 않았어요/);
});

test('현장 사진 → 자료실·버리기, 그리고 저장 함수가 아직 없으면 준비 중이라고만 한다', async () => {
  const files = fakeFiles();
  const f = createFeature({ files });
  const ctx = fakeCtx();
  const reply = await f.actions['capture.photos'](ctx, { input: typed('', { files: [photo('f1'), photo('f2')] }) });
  const lib = await f.actions['capture.pick'](ctx, press(reply, '자료실'));
  assert.equal(writes(ctx).length, 0);
  assert.deepEqual(files.log, [['library', 'f1', null], ['library', 'f2', null]]);
  assert.equal(lib.text, '2개 중 2개 올림');
  const before = files.log.length;
  const drop = await f.actions['capture.pick'](ctx, nextText(reply, typed('버리기')));
  assert.equal(files.log.length, before);
  assert.match(drop.text, /버렸어요/);
  // 파일 저장 함수가 없으면(모듈이 저장 함수를 내보내지 않음) 준비 중이라고 답하고 아무것도 만들지 않는다.
  const bare = createFeature({ files: {} });
  const ctx2 = fakeCtx();
  const r2 = await bare.actions['capture.photos'](ctx2, { input: typed('', { files: [photo('f1')] }) });
  const wait = await bare.actions['capture.pick'](ctx2, press(r2, '노트'));
  assert.equal(writes(ctx2).length, 0);
  assert.match(wait.text, /아직 준비 중/);
});

test('현장 사진 → 식물: 동작 life.plantPhoto로 파일 번호·설명·시각만 넘긴다', async () => {
  const got = [];
  const f = createFeature({ files: fakeFiles(), findAction: async (name) => async (_c, data) => { got.push([name, data]); return { text: '어느 식물인가요?', buttons: [] }; } });
  const ctx = fakeCtx();
  const reply = await f.actions['capture.photos'](ctx, { input: typed('새 잎', { files: [photo('f1')] }) });
  const out = await f.actions['capture.pick'](ctx, press(reply, '식물'));
  assert.equal(got[0][0], PLANT_ACTION);
  assert.deepEqual(got[0][1], { files: [photo('f1')], caption: '새 잎', at: '2026-12-24T00:41:00.000Z' });
  assert.equal(writes(ctx).length, 0);
  assert.equal(out.text, '어느 식물인가요?');
});

test('정적: AI·바깥 주소 호출·서버 열쇠·로그가 없다', () => {
  const code = src.replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /console\.|serviceFetch|\bfetch\(|openai|anthropic|service_role|SUPABASE_|Deno\.env/i);
  assert.doesNotMatch(code, /ctx\.file\(/); // 파일 받기는 files.mjs(7번 갈래)만
  assert.match(src, /from '\.\.\/\.\.\/news-url\.ts'/); // 주소 검사는 기존 규칙 파일 재사용
  const tools = [...code.matchAll(/ctx\.tool\('([a-z0-9_]+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual([...new Set(tools)], ['tgb_reading_add', 'tgb_recent_targets', 'web2_note_create', 'web2_org_record_add', 'web2_update_create']);
});

test('정적: DB 길은 자기 함수 둘뿐 — INVOKER·authenticated만, 표·정책·권한을 넓히지 않고 주소를 열지 않는다', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261226030000_tg_bot_reading_add.sql', import.meta.url), 'utf8');
  const code = sql.replace(/--.*$/gm, '');
  const made = [...code.matchAll(/create (?:or replace )?function ([a-z_.]+)\(/g)].map((m) => m[1]);
  assert.deepEqual(made, ['private.app_tgb_reading_url', 'private.app_mcp_w_tgb_reading_add']);
  assert.equal([...code.matchAll(/security invoker\nset search_path = ''/g)].length, 2);
  for (const g of [...code.matchAll(/^grant [^;]*;/gim)].map((m) => m[0])) assert.match(g, /^grant execute on function private\.[a-z_]+\([a-z]+\) to authenticated;$/, g);
  assert.doesNotMatch(code, /security definer|create policy|drop policy|alter table|create table|disable row level|\bto (anon|public|service_role)\b|rtw_|app_collab_|\bexecute\s+(format|')|net\.http|http_get|app_mcp_write_ext_tools/i);
  assert.match(code, /v_ws := private\.app_mcp_write_gate\('tgb_reading_add'\);/);
  assert.match(code, /insert into public\.app_reading_items \(workspace_id, url, site\)/); // 앱이 넣는 칸만(원문 사본·상태는 넣지 않음)
  assert.match(code, /insert into supabase_migrations\.schema_migrations \(version, name, statements\)\nvalues \('20261226030000', 'tg_bot_reading_add', array\['[^']*'\]\);\ncommit;\s*$/);
  for (const k of ['precheck', 'snapshot', 'postcheck', 'rollback']) assert.ok(readFileSync(new URL(`../docs/20261226030000_tg_bot_reading_add.${k}.sql`, import.meta.url), 'utf8').length > 100);
  assert.equal(readFileSync(new URL('../docs/20261226030000_tg_bot_reading_add.summary.md', import.meta.url), 'utf8').trim().split('\n').length, 3);
});
