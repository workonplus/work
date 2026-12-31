// AI 연결로 저장한 노트의 표·굵은 글씨가 서식으로 남는지(설계 docs/design/mcp-claude-write.md 20절). 모의 서버·가짜 글만.
// 지키는 것: 읽기→그대로 저장 = 문서 같음, 숫자 하나 고치면 그 칸만 바뀜, 마크다운으로 못 쓰는 칸은 남거나 거절, 셈 기호는 글자 그대로,
// 위험한 링크·HTML은 저장되지 않음, 본문을 받는 쓰기 도구 전수 분류, Edge 사본 = 앱 원문. 진짜 DB 함수와 이은 시험은 tests/auth-handoff/mcp-note-format-db.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHandler, WRITE_TOOLS, FORMAT_TOOLS, dbToolName, pageOf } from '../../supabase/functions/mcp-read/core.mjs';
import { readable, edited, editedLetters, made, madeIfMarked } from '../../supabase/functions/_shared/ai-note-doc.mjs';
import { cleanDoc } from '../../app/ed-schema.mjs';
import { toPlain } from '../../app/ed-text.mjs';

const json = (v) => JSON.stringify(v);
const T = (text, ...marks) => (marks.length ? { type: 'text', text, marks } : { type: 'text', text });
const M = (type, color) => (color ? { type, attrs: { color } } : { type });
const P = (content, attrs = {}) => ({ type: 'paragraph', attrs: { style: 'body2', ...attrs }, content: typeof content === 'string' ? [T(content)] : content });
const doc = (...content) => cleanDoc({ type: 'doc', content });
const id = (n) => `70000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const cell = (type, ...content) => ({ type, attrs: { colspan: 1, rowspan: 1, colwidth: [120] }, content });
const FULL = doc(
  { type: 'heading', attrs: { level: 2, align: 'center' }, content: [T('가상 예산')] },
  P([T('합계(원)', M('strong')), T('은 '), T('빨간 글', M('color', 'red')), T(' 2*3*4 '), T('밑줄', M('underline')), { type: 'hard_break' }, T('둘째 줄', M('em'))], { indent: 2 }),
  P([]),
  { type: 'table', attrs: { wide: true }, content: [
    { type: 'table_row', content: [cell('table_header', P('항목')), cell('table_header', P('금액'))] },
    { type: 'table_row', attrs: { height: 80 }, content: [{ type: 'table_cell', attrs: { colspan: 1, rowspan: 1, colwidth: [120], shade: 'mint' }, content: [P([T('인쇄', M('strong'))])] }, cell('table_cell', P([T('12,000', M('color', 'red')), T('원')], { align: 'right' }))] },
    { type: 'table_row', content: [cell('table_cell', P('운송'), P('두 줄')), cell('table_cell', P('3,000'))] }] },
  { type: 'bullet_list', attrs: { marker: 'check' }, content: [{ type: 'list_item', attrs: { gtask: 'task1' }, content: [P('할 일 하나')] }, { type: 'list_item', attrs: { checked: true }, content: [P('끝난 일')] }] },
  { type: 'ordered_list', attrs: { order: 3, marker: 'circled' }, content: [{ type: 'list_item', content: [P('셋'), { type: 'bullet_list', content: [{ type: 'list_item', content: [P('안쪽')] }] }] }] },
  { type: 'ordered_list', attrs: { order: 1 }, content: [{ type: 'list_item', content: [P([T('링크', { type: 'link', attrs: { href: 'https://a.example/x' } })])] }] },
  { type: 'toggle', attrs: { open: false }, content: [P('접은 줄'), P('접힌 글 500'), { type: 'file', attrs: { src: 'drive:f1', name: '가상.pdf', size: 2048 } }] },
  { type: 'columns', attrs: { split: 30 }, content: [{ type: 'column', content: [P('왼쪽 700')] }, { type: 'column', content: [P('오른쪽')] }] },
  { type: 'image', attrs: { src: 'drive:p1', alt: '사진', width: 300, align: 'left' } },
  { type: 'photo_row', content: [{ type: 'image', attrs: { src: 'drive:p2', alt: '' } }, { type: 'image', attrs: { src: 'drive:p3', alt: '' } }] },
  { type: 'record_embed', attrs: { kind: 'note', id: id(1) } }, { type: 'subnote', attrs: { id: id(2) } }, { type: 'calendar', attrs: { view: 'week' } },
  { type: 'blockquote', attrs: { src: 'qabcdef1' }, content: [P('인용')] }, { type: 'code_block', content: [T('a*b\n\n\n  | c')] }, { type: 'horizontal_rule' },
  { type: 'date_line', attrs: { date: '2026-01-03' }, content: [T('날짜 줄 900')] }, P('1. 손으로 쓴 번호 & [대괄호] <b>x</b> [[사진 1]]'), P([]));
const swap = (value, a, b) => JSON.parse(json(value).replace(a, b));
const change = (value, a, b, opts) => edited(value, readable(value).replace(a, b), opts);

test('왕복: 읽은 글을 그대로 저장하면 문서가 글자·꾸밈·칸까지 같다', () => {
  assert.equal(json(edited(FULL, readable(FULL)).doc.doc), json(FULL.doc));
  assert.equal(json(edited(FULL, readable(FULL).replace(/\n/g, '\r\n') + '\n\n').doc.doc), json(FULL.doc)); // 줄 끝 모양·끝 빈 줄
});

test('숫자·낱말 하나만 고치면 그 글자만 바뀐다: 표 칸·접기 안·두 칸 안·목록·날짜 줄·색 글씨', () => {
  for (const [a, b] of [['12,000', '13,500'], ['3,000', '4,000'], ['접힌 글 500', '접힌 글 501'], ['왼쪽 700', '왼쪽 701'], ['할 일 하나', '할 일 둘'], ['안쪽', '속'], ['날짜 줄 900', '날짜 줄 901'], ['빨간 글', '빨간 말'], ['가상 예산', '가상 결산'], ['손으로 쓴', '손으로 적은']]) {
    const out = change(FULL, a, b);
    assert.equal(json(out.doc.doc), json(swap(FULL.doc, a, b)), a);
    assert.deepEqual(out.looks, [], a);
    assert.equal(out.text, toPlain(out.doc));
  }
});

test('목록·인용 안 코드 칸의 `[[…]]` 글자와 표시 줄이 섞여도 왕복이 같다', () => {
  const code = { type: 'code_block', content: [T('x\n[[접기 1 끝]]\n~~~ y')] }, d = doc({ type: 'toggle', content: [P('줄'), { type: 'bullet_list', content: [{ type: 'list_item', content: [code] }, { type: 'list_item', content: [P('가'), code] }] }, { type: 'blockquote', content: [code] }] }, code, P('끝 1'));
  assert.equal(json(edited(d, readable(d)).doc.doc), json(d.doc));
  assert.equal(json(change(d, '끝 1', '끝 2').doc.doc), json(swap(d.doc, '끝 1', '끝 2')));
});

test('무작위 문서 400개: 그대로 저장 = 같은 문서', () => {
  let s = 7; const R = (n) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % n; };
  const bits = ['합계(원)', '2*3*4', '**별**', '| 칸', '- 줄', '1. 번호', '# 샵', '[[접기 1 시작]]', '<b>x</b>', '&amp;', 'https://a.example/?x=1', '===', '---', '`코드`', '\\', '    들여', '```'];
  const marks = [[], [M('strong')], [M('em')], [M('strong'), M('color', 'blue')], [M('underline')], [M('strike')]];
  const inline = () => Array.from({ length: 1 + R(3) }, (_, i) => (i && !R(4) ? { type: 'hard_break' } : T(bits[R(bits.length)] + R(99), ...marks[R(6)])));
  const block = (d) => [() => P(inline()), () => P([]), () => ({ type: 'heading', attrs: { level: 1 + R(3) }, content: inline() }),
    () => ({ type: 'table', content: [0, 1, 2].map((r) => ({ type: 'table_row', content: [0, 1].map(() => cell(r ? 'table_cell' : 'table_header', P(inline()))) })) }),
    () => ({ type: R(2) ? 'bullet_list' : 'ordered_list', content: [0, 1].map(() => ({ type: 'list_item', content: [P(inline()), ...(d < 2 && !R(3) ? [block(d + 1)] : [])] })) }),
    () => ({ type: 'blockquote', content: [P(inline())] }), () => ({ type: 'toggle', content: [P(inline()), block(d + 1)] }), () => ({ type: 'code_block', content: [T('x\n\n' + bits[R(bits.length)])] })][d > 2 ? R(3) : R(8)]();
  for (let k = 0; k < 400; k++) { const d = doc(...Array.from({ length: 1 + R(6) }, () => block(0))); assert.equal(json(edited(d, readable(d)).doc.doc), json(d.doc), readable(d)); }
});

test('표에 줄·칸을 더하거나 빼도 나머지 칸의 색·폭은 그대로', () => {
  const more = change(FULL, '| 운송<br>두 줄 | 3,000 |', '| 운송<br>두 줄 | 3,000 |\n| **합계** | 15,000 |').doc.doc.content.find((n) => n.type === 'table');
  assert.equal(more.content.length, 4); assert.equal(more.attrs.wide, true);
  assert.equal(json(more.content.slice(0, 3)), json(FULL.doc.content.find((n) => n.type === 'table').content));
  assert.deepEqual(more.content[3].content[0].content[0].content, [T('합계', M('strong'))]);
  const less = change(FULL, /\| 운송.*\n/, '').doc.doc.content.find((n) => n.type === 'table');
  assert.equal(json(less.content), json(FULL.doc.content.find((n) => n.type === 'table').content.slice(0, 2)));
});

test('사진·파일·넣은 기록·접기가 빠지면 저장하지 않고 이름을 알린다. 빼라고 했을 때만 뺀다. 표시 줄이 어긋나도 거절', () => {
  for (const [line, name] of [[/^!\[사진\].*$/m, /사진/], [/^\[\[파일 .*$/m, /파일: 가상\.pdf/], [/^\[\[넣은 기록.*$/m, /넣은 기록/], [/^\[\[하위 노트.*$/m, /하위 노트/], [/^\[\[달력.*$/m, /달력/], [/^\[\[사진 묶음.*$/m, /사진/]]) {
    assert.throws(() => change(FULL, line, ''), (e) => e.code === 'LOST' && name.test(e.items.join()));
    assert.ok(change(FULL, line, '', { remove: true }).doc);
  }
  assert.throws(() => edited(FULL, '새 글만'), { code: 'LOST' });
  assert.throws(() => edited(FULL, readable(FULL).replace(/^\[\[접기 .*\]\]$/gm, '')), { code: 'LOST' });
  for (const [a, b] of [[/^\[\[접기 \d+ 끝\]\]$/m, ''], [/^(\[\[달력.*)$/m, '$1\n\n$1'], [/^\[\[하위 노트 (\d+)\]\]$/m, '[[하위 노트 99]]']]) assert.throws(() => change(FULL, a, b), { code: 'MARKS' });
  // 표시 줄은 옮겨도 된다(칸이 함께 옮겨진다).
  const mark = /^\[\[달력.*$/m.exec(readable(FULL))[0], moved = edited(FULL, `${mark}\n\n${readable(FULL).replace(mark, '')}`).doc.doc.content;
  assert.equal(moved[0].type, 'calendar'); assert.equal(moved.length, FULL.doc.content.length);
});

test('새 글: 표·굵게·체크·링크는 서식으로, 셈 기호와 한글에 붙은 굵게도 바르게', () => {
  const { doc: d, text } = made('# 제목\n\n**합계(원)**은 2*3*4, 가로*세로*높이, 2**3**4 이고 a_b_c\n\n| 가 | 나 |\n|---|--:|\n| **1** | 둘<br>셋 |\n\n- [ ] 할\n- [x] 끝');
  const [head, para, table, list] = d.doc.content;
  assert.deepEqual([head.type, table.type, list.attrs.marker, list.content[1].attrs.checked], ['heading', 'table', 'check', true]);
  assert.deepEqual(para.content, [T('합계(원)', M('strong')), T('은 2*3*4, 가로*세로*높이, 2**3**4 이고 a_b_c')]);
  assert.deepEqual(table.content[1].content[1].content[0].content, [T('둘'), { type: 'hard_break' }, T('셋')]);
  assert.doesNotMatch(text, /\*\*합|\|---/);
  assert.equal(made('```mermaid\ngraph TD\n```'), null); assert.equal(made('식 $x+y$ 이다'), null); // 앱이 그려 주는 도식·수식은 마크다운 글로
  assert.ok(made('값은 $5와 $10'));
  assert.equal(madeIfMarked('보통 글 2*3*4\n- 줄'), null);
  assert.equal(made('가\n'.repeat(15000)), null); // 서식 문서 상한을 넘는 글은 글자로(말없이 잘리지 않게)
  assert.throws(() => edited(doc(P('가')), '나\n'.repeat(15000)), { code: 'TOO_LONG' });
});

test('보안: 위험한 링크·HTML·바깥 사진은 저장되지 않는다(글자로만)', () => {
  const evil = '[a](javascript:alert(1)) [b](data:text/html,x) [c](vbscript:x) <script>alert(1)</script> <img src=x onerror=alert(1)>\n\n| <iframe src="https://e.example"> | [d](JaVaScRiPt:alert(1)) |\n|---|---|\n| ![x](https://e.example/t.png) | [ok](https://ok.example/) |\n\n<div onclick="x()">글</div>\n\n![p](javascript:x)';
  for (const out of [made(evil), change(FULL, '가상 예산', `가상\n\n${evil}`), edited(doc(P('가')), evil), editedLetters({ raw_text: '보통 글' }, evil)]) {
    const nodes = []; const walk = (n) => { nodes.push(n); (n.content || []).forEach(walk); }; walk(out.doc.doc);
    const links = nodes.flatMap((n) => (n.marks || []).filter((m) => m.type === 'link').map((m) => m.attrs.href));
    assert.ok(links.includes('https://ok.example/')); assert.ok(links.every((h) => /^(https?|mailto):/.test(h)), links.join());
    assert.ok(nodes.filter((n) => n.type === 'image').every((n) => /^drive:/.test(n.attrs.src)));
    assert.ok(nodes.every((n) => !/html|script|iframe/i.test(n.type)));
    assert.equal(json(cleanDoc(out.doc).doc), json(out.doc.doc)); // 앱의 거르기를 다시 지나도 같다
  }
});

test('서식 없는 옛 글: 손으로 쓴 줄은 글자 그대로, 새로 쓴 표만 서식으로. 기호가 남은 글은 다시 저장하면 고쳐진다', () => {
  const raw = '1. 손 번호\n- 줄 2*3*4\n\n  들여 쓴 글';
  assert.equal(editedLetters({ raw_text: raw, metadata: { markdown: false } }, raw + '\n- 더함'), null);
  const out = editedLetters({ raw_text: raw, metadata: { markdown: false } }, `${raw}\n\n| 가 | 나 |\n|---|---|\n| 1 | 2 |`).doc.doc.content;
  assert.deepEqual(out.map((n) => n.type), ['paragraph', 'paragraph', 'table']); assert.equal(out[0].content[0].text, '1. 손 번호');
  const broken = '**굵게**\n\n| 가 | 나 |\n|---|---|\n| 1 | 2 |';
  assert.deepEqual(editedLetters({ raw_text: broken, metadata: { markdown: false } }, broken).doc.doc.content.map((n) => n.type), ['paragraph', 'table']);
});

// ---- 입구 ----
const env = { supabaseUrl: 'https://example.supabase.co', anonKey: 'public-anon', resourceUrl: 'https://example.supabase.co/functions/v1/mcp-read' };
const b64 = (o) => Buffer.from(json(o)).toString('base64url');
const tok = `${b64({ alg: 'none' })}.${b64({ sub: 'u1', client_id: 'claude' })}.signature-part-xx`;
const V = '2026-12-31T01:02:03.123456+00:00';
async function call(name, args, row) {
  const sent = [];
  const handle = createHandler({ env, fetchImpl: async (url, init = {}) => {
    if (url.endsWith('/oauth/userinfo')) return new Response(json({ sub: 'u1' }));
    const body = JSON.parse(init.body); sent.push({ url, ...body });
    if (body.p_tool === 'web2_record_get') return new Response(json({ untrusted_text: true, records: [row] }));
    return new Response(json({ result: { ok: true, kind: 'note', id: 'n1', version: 'v2', action: 'edit' } }));
  } });
  const res = await (await handle(new Request(env.resourceUrl, { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: json({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }))).json();
  return { sent, res, out: res.result && res.result.structuredContent, text: res.result && res.result.content[0].text };
}
const row = (d, x = {}) => ({ type: 'note', id: id(9), version: V, body: { text: '원문 글자', page: 1, pages: 1, length: 5 }, source: { doc: d, raw_text: '원문 글자', markdown: false }, ...x });

test('입구: 읽기는 마크다운으로 주고 원문 칸은 내보내지 않는다. 쪽은 8,000자', async () => {
  const got = await call('record_get', { kind: 'note', id: id(9) }, row({ ...FULL, g: 2 }));
  assert.deepEqual(got.sent[0].p_args, { kind: 'note', id: id(9), doc: true });
  assert.equal(got.out.records[0].format, 'markdown'); assert.match(got.out.records[0].body.text, /\| \*\*인쇄\*\* \| 12,000원 \|/);
  assert.doesNotMatch(got.text, /"source":\{|"marks"|colwidth/);
  const plain = await call('record_get', { kind: 'note', id: id(9) }, row(null)); assert.deepEqual([plain.out.records[0].body.text, plain.out.records[0].format, plain.out.records[0].source], ['원문 글자', undefined, undefined]);
  assert.deepEqual((await call('record_get', { kind: 'ledger', ledger_id: 'DEC-0001' }, {})).sent[0].p_args, { kind: 'ledger', ledger_id: 'DEC-0001' });
  const long = '가😀'.repeat(5000); assert.deepEqual([pageOf(long).pages, pageOf(long).length, pageOf(long, 1).text + pageOf(long, 2).text === long, pageOf(long, 3).text], [2, 10000, true, null]);
});

test('입구: 고치기는 읽은 문서와 견줘 문서·글자를 함께 보내고, 판·표시·기록 노트가 어긋나면 쓰기를 부르지 않는다', async () => {
  const d = { ...FULL, g: 2 }, body = readable(FULL).replace('12,000', '13,500'), args = { note_id: id(9), base_version: V, body };
  const ok = await call('note_edit', { ...args, title: '새 제목', remove_blocks: false }, row(d));
  assert.deepEqual(ok.sent.map((s) => s.p_tool), ['web2_record_get', 'web2_note_edit']);
  const p = ok.sent[1].p_args; assert.deepEqual(Object.keys(p).sort(), ['base_version', 'body', 'doc', 'note_id', 'title']);
  assert.equal(json(p.doc), json({ ...swap(FULL, '12,000', '13,500'), g: 2 })); assert.equal(p.body, toPlain(p.doc));
  assert.equal(ok.out.result.saved_as, 'format');
  for (const [a, r, code] of [[{ ...args, base_version: '2026-12-30T00:00:00Z' }, row(d), 'CHANGED'], [{ ...args, body: '새 글' }, row(d), 'LOST'], [{ ...args, body: `${body}\n\n[[달력 1]]` }, row(d), 'MARKS'],
    [args, row({ v: 'ed1', doc: { type: 'doc', content: [{ type: 'record_body', attrs: { rid: id(3) }, content: [P('보고')] }] } }), 'RECORD_NOTE'], [args, { ...row(d), source: undefined }, 'UPSTREAM_UNAVAILABLE']]) {
    const no = await call('note_edit', a, r); assert.match(no.text, new RegExp(`^${code}:`)); assert.equal(no.sent.length, 1, code);
  }
  const dropped = await call('note_edit', { ...args, body: readable(FULL).replace('**합계(원)**은 빨간 글 2*3*4 밑줄', '전혀 다른 말') }, row(d));
  assert.ok(dropped.out.result.looks_dropped.includes('글자색')); assert.match(dropped.out.note, /사용자에게 알려/);
});

// 본문·글을 받는 쓰기 도구 전수. 서식 문서를 두는 기록만 바꾸고, 글자만 두는 기록은 그대로 넘긴다(새 도구가 생기면 여기서 고르게 한다).
test('쓰기 도구 전수: 여러 줄 글을 받는 도구는 서식으로 바꾸거나 까닭이 있어 그대로다', async () => {
  const letters = { report_add: '사업 보고 원문은 글자가 원본이고 화면이 마크다운으로 읽는다', ledger_add: '원장은 글자만', ledger_supersede: '원장은 글자만', call_edit: '통화 요점은 줄 글자' };
  assert.deepEqual(WRITE_TOOLS.filter((t) => t.multiline).map((t) => t.name).sort(), [...Object.keys(FORMAT_TOOLS), ...Object.keys(letters)].sort());
  for (const t of WRITE_TOOLS.filter((x) => x.name in FORMAT_TOOLS)) {
    assert.match(t.description, /표·\*\*굵게\*\*.*앱 서식으로 저장/, t.name); assert.ok(FORMAT_TOOLS[t.name].field in t.inputSchema.properties);
    assert.equal('remove_blocks' in t.inputSchema.properties, !!FORMAT_TOOLS[t.name].kind, t.name);
  }
  const body = '| 가 | **나** |\n|---|---|\n| 1 | 2 |';
  assert.deepEqual((await call('report_add', { body }, null)).sent[0].p_args, { body });
  for (const [name, args] of [['note_create', { title: 't', body }], ['update_create', { body }], ['org_record_add', { organization: '가상지부', text: body }]]) {
    const { sent } = await call(name, args, null); assert.equal(sent.length, 1); assert.equal(sent[0].p_args.doc.doc.content[0].type, 'table', name);
  }
  // DB 쓰기 함수(마지막 원문)가 같은 여섯 도구에서만 doc을 받는다.
  const sql = readFileSync('supabase/migrations/20270201000000_mcp_note_format.sql', 'utf8');
  const keys = Object.fromEntries([...sql.matchAll(/when '(web2_[a-z_]+)' then array\[([^\]]*)\]/g)].map((m) => [m[1], m[2].match(/'([a-z_]+)'/g).map((s) => s.slice(1, -1))]));
  for (const t of WRITE_TOOLS.filter((x) => keys[dbToolName(x)])) {
    assert.deepEqual(keys[dbToolName(t)].filter((k) => k !== 'doc').sort(), Object.keys(t.inputSchema.properties).filter((k) => k !== 'remove_blocks').sort(), t.name);
    assert.equal(keys[dbToolName(t)].includes('doc'), t.name in FORMAT_TOOLS || t.name === 'record_get', t.name);
  }
  assert.doesNotMatch(sql, /security definer|\bto (anon|public|service_role)\b/i);
});

test('Edge 사본은 앱 원문과 같다(한쪽만 고치지 않음)', () => {
  const shared = (f) => readFileSync(`supabase/functions/_shared/${f}`, 'utf8');
  for (const f of ['ed-schema.mjs', 'ed-markdown.mjs', 'ed-markdown-out.mjs', 'ed-text.mjs', 'markdown-render.mjs', 'note-markdown.mjs', 'note-calendar-text.mjs'])
    assert.equal(shared(f), `// Source of truth: app/${f}.\n// Deployment-local copy; the regression compares everything below this banner byte for byte.\n${readFileSync(`app/${f}`, 'utf8')}`, f);
  const { version } = JSON.parse(readFileSync('scripts/markdown/md-pin.json', 'utf8')).packages['markdown-it'], dir = readFileSync('app/ed-editor.js', 'utf8').match(/markdown-lib\/markdown-it-[\d.]+\//)[0];
  assert.ok(dir.includes(version));
  assert.equal(shared('markdown-it.esm.min.mjs'), readFileSync(`app/${dir}markdown-it.esm.min.mjs`, 'utf8'));
});
