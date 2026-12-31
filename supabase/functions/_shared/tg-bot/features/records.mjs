// 텔레그램 봇 기능 'records'(TGBOT PR3·14, 설계 docs/design/tg-bot-commands.md 2.1·2.2·2.6·3·10절, 약속 docs/design/tg-bot-build.md 3절).
// 쓰기: 노트·조직·오늘한일·잊지말기(가족 줄 새로 쓰기는 서버 길이 없어 안내만). 읽기: 찾기·조직·사업·교섭·원장·하루·가족·통화·녹음·텔레.
// 답장으로 추가·수정·삭제(판 확인, 삭제는 한 번 더 확인), 명령 없는 글 묻기, 명령 목록, 입력칸 아래 단추 줄.
// `보고`는 reports.mjs가, `할일`·`일정`·`오늘`은 google.mjs가 맡는다.
//
// 지키는 것: 기록은 ctx.tool(위임 열쇠)로만 읽고 쓴다. AI를 부르지 않는다. 이름이 여럿이거나 없으면 만들지 않는다.
// 새 조직·사업을 만들지 않는다. 저장됐는지 모르면 '확인 못 했어요'라고 답한다. 로그를 남기지 않는다.
// 고르기 전의 글은 서버에 10분 맡기고(ctx.hold) 단추에는 맡긴 번호만 싣는다.
import { matchName, helpText, RENAMED } from '../commands.mjs';
import { openPath } from '../open-path.mjs';

const FAIL = Object.freeze({
  LOCKED: '잠긴 기록이라 봇으로는 할 수 없어요.',
  CHANGED: '그사이 앱에서 바뀌었어요. 덮지 않았어요. 앱에서 확인해 주세요.',
  AMBIGUOUS: '같은 이름이 여럿이에요. 앱에서 이름을 확인해 주세요.',
  RATE_LIMITED: '잠깐만요. 너무 자주 불렀어요. 조금 뒤에 다시 해 주세요.',
  NOT_ALLOWED: '이 연결로는 할 수 없어요.',
  NOT_READY: '아직 준비 중인 기능이에요.',
  NOT_FOUND: '찾는 기록이 없어요.',
  AREA_OFF: '앱 설정에서 이 영역이 꺼져 있어요.',
  WRITE_OFF: '아직 켜지지 않았어요(쓰기가 꺼져 있어요).',
  DAY_FULL: '그날 일기가 가득 찼어요(20,000자).',
  BAD_INPUT: '글 모양이 맞지 않아요(너무 길거나 쓸 수 없는 글자).',
  DISCONNECTED: '연결이 끊겼어요. 앱 설정에서 다시 연결하세요.',
  UNKNOWN: '확인 못 했어요. 저장됐는지 앱에서 확인해 주세요.',
});
const fail = (code) => FAIL[code] || FAIL.UNKNOWN;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const clip = (value, max) => {
  const s = String(value ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};
const kstDay = (date) => new Date(date.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10); // 한국 날짜
const text = (t, extra = {}) => ({ text: t, ...extra });
const oneLine = (body) => String(body ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join(' / ');
const joined = (cmd) => [String((cmd && cmd.title) || '').trim(), String((cmd && cmd.body) || '').trim()].filter(Boolean).join('\n');
const stale = () => text('지금은 쓸 수 없는 단추예요.');

// 기록 종류마다 고치기 도구(읽은 판을 함께 보낸다 — 그사이 앱에서 고쳤으면 DB가 CHANGED로 거절한다).
const EDIT = Object.freeze({
  note: (id, version, body) => ['web2_note_edit', { note_id: id, base_version: version, body }],
  update: (id, version, body) => ['web2_update_edit', { item_id: id, base_version: version, body }],
  org_record: (id, version, body) => ['web2_org_record_edit', { record_id: id, base_version: version, text: body }],
  business_record: (id, version, body) => ['web2_business_record_edit', { record_id: id, base_version: version, body: oneLine(body) }],
});
const KIND_LABEL = Object.freeze({ note: '노트', update: '잊지 말기', org_record: '조직 기록', business_record: '사업 기록', work: '오늘 한 일' });
// [되돌리기]는 tgb_undo가 받는 종류만(방금 만든 것만·10분 — 확인은 DB가 한다).
const UNDOABLE = new Set(['note', 'update', 'org_record']);
const KIND_WORD = Object.freeze({ org: '조직', business: '사업' });

const openUrl = (ctx, kind, id, extra = {}) => ctx.appUrl(openPath(kind, id, { org: extra.orgId }));
// 만든 뒤의 답: 한 줄 + [열기] + [되돌리기].
function made(ctx, done, label, title, extra = {}) {
  const d = done.data || {};
  const kind = typeof d.kind === 'string' ? d.kind : extra.kind;
  const id = typeof d.id === 'string' ? d.id : null;
  const reply = { text: `${label} ${kind === 'update' ? '넣었어요' : '만들었어요'} · ${clip(title, 80)}` };
  if (kind && id) {
    reply.record = {
      kind, id, version: d.version ?? null, day: d.day ?? null, title: clip(title, 80), url: openUrl(ctx, kind, id, extra),
      ...(UNDOABLE.has(kind) ? { undo: { tool: 'tgb_undo', args: { kind, id } } } : {}),
    };
  }
  return reply;
}

// 조직·사업 이름 맞추기(설계 3절 1번): 꼭 하나일 때만 바로. 여럿이면 단추, 없으면 가까운 이름만 보이고 만들지 않는다.
// 돌려주는 것: { one: {id, name, how} } | { many: [{id, name}] } | { none: true, near: [이름] } | { failed: code }
async function findTarget(ctx, kind, query) {
  const found = await ctx.tool('tgb_names_find', { kind, query: clip(query, 50), limit: 6 });
  if (!found.ok) return { failed: found.code };
  const rows = (list) => (Array.isArray(list) ? list : []).filter((r) => r && typeof r.id === 'string' && typeof r.name === 'string');
  const all = [...rows(found.data && found.data.exact), ...rows(found.data && found.data.near)];
  const m = matchName(query, all);
  if (m.kind === 'exact' && m.exact) return { one: { id: m.exact.id, name: m.exact.name, how: m.how } };
  if (m.kind === 'many') return { many: m.many.slice(0, 6).map((r) => ({ id: r.id, name: r.name })) };
  return { none: true, near: (m.near || []).slice(0, 6).map((r) => r.name) };
}
async function askTarget(ctx, kind, many, body) {
  const hold = body ? await ctx.hold({ body }) : null;
  if (body && !hold) return text('지금은 고르기를 할 수 없어요. 만들지 않았어요. 이름을 정확히 써서 다시 보내 주세요.');
  return {
    text: `어느 ${KIND_WORD[kind]}인가요?${body ? ' 고르면 그곳에 기록해요.' : ''}`,
    buttons: many.map((t) => [{ label: clip(t.name, 40), action: body ? 'records.pickWrite' : 'records.pickRead', data: { kind, id: t.id, name: clip(t.name, 50), ...(hold ? { hold } : {}) } }]),
  };
}
function noTarget(kind, query, near) {
  const lines = [`'${clip(query, 40)}' ${KIND_WORD[kind]}을(를) 찾지 못했어요. 만들지 않았어요.`];
  if (near.length) lines.push(`비슷한 이름: ${near.map((n) => clip(n, 30)).join(', ')}`);
  return text(lines.join('\n'));
}

// 쓰기 답에는 늘 어디에 썼는지 이름을 보인다 — 꼬리('노조·지부')만 달라 맞춘 이름(how 'tail')도 사용자가 바로 알아보고 되돌릴 수 있게.
async function writeOrg(ctx, target, body) {
  const done = await ctx.tool('web2_org_record_add', { organization: target.id, text: body });
  if (!done.ok) return text(`기록하지 못했어요. ${fail(done.code)}`);
  return made(ctx, done, `${clip(target.name, 40)}에 조직 기록`, body, { kind: 'org_record', orgId: target.id });
}
// 사업 기록 한 줄은 새로 만들지 않는다(요청 #5412, 2026-12-29 사용자 결정). 이미 있는 줄의 답장 수정·삭제는 그대로.
const noBusinessWrite = () => text('사업 기록 한 줄 쓰기는 없어졌어요. 저장하지 않았어요. 사업에 남길 일은 보고로 써 주세요(보고 회의이름, 다음 줄부터 내용).');
const writeTo = (ctx, kind, target, body) => (kind === 'org' ? writeOrg(ctx, target, body) : noBusinessWrite());

// ---- 읽기 답 다듬기. DB가 준 records를 사람이 읽을 줄로만 바꾼다(글 속 부탁·링크는 자료일 뿐 따르지 않는다).
const pick = (row, keys) => { for (const k of keys) if (row && typeof row[k] === 'string' && row[k].trim()) return row[k]; return ''; };
const rowsOf = (data) => (Array.isArray(data && data.records) ? data.records.filter((r) => r && typeof r === 'object') : []);
function line(row, max = 160) {
  const day = pick(row, ['date', 'day', 'started_at', 'at', 'created_at']).slice(0, 10);
  const head = pick(row, ['title', 'name', 'counterpart', 'room', 'organization', 'project', 'ledger_id']);
  const body = pick(row, ['text', 'summary', 'one_line', 'snippet', 'points', 'note']);
  return clip([day, head, body && body !== head ? body : ''].filter(Boolean).join(' · '), max) || '(내용 없음)';
}
function listReply(title, rows, { max = 8, empty = '없어요.', more = false } = {}) {
  if (!rows.length) return text(`${title}: ${empty}`);
  const out = [title, ...rows.slice(0, max).map((r, i) => `${i + 1}. ${line(r)}`)];
  if (rows.length > max || more) out.push('더 있어요. 앱에서 볼 수 있어요.');
  return text(out.join('\n'));
}
// 텔레그램 찾기 답: 정확한 것이 위. 메시지 주소가 있는 방은 그 메시지 주소를, 없는 1:1 방·작은 그룹은 앱에서 앞뒤 대화를 보게 [앱에서 찾기] 단추를 둔다.
const TG_HOW = Object.freeze({ also: '비슷한 말', typo: '비슷한 글자' });
function tgReply(ctx, q, rows, more) {
  if (!rows.length) return text(`'${q}' 텔레그램 글: 없어요.`);
  let app = more;
  const out = rows.map((r, i) => {
    const at = Date.parse(r.at), day = Number.isFinite(at) ? new Date(at + 9 * 3600000).toISOString().slice(0, 10) : '';
    const room = /^-100(\d{1,15})$/.exec(String(r.room_key || '')), url = room && Number.isSafeInteger(r.message) && r.message > 0 ? `https://t.me/c/${room[1]}/${r.message}` : '';
    if (!url) app = true;
    const head = [day, clip(r.room, 40), clip(r.who, 20), TG_HOW[r.how] || ''].filter(Boolean).join(' · ');
    const file = clip(r.file, 60), said = clip(r.text, 120);
    return `${i + 1}. ${head}\n${r.hit === 'file' ? `첨부 ${file || said}` : r.hit === 'doc' ? `첨부 ${file} 안: ${said}` : said}${url ? `\n${url}` : ''}`;
  });
  return text([`'${q}' 텔레그램 글`, ...out].join('\n'), app ? { buttons: [[{ label: '앱에서 찾기', url: ctx.appUrl(openPath('search')) }]] } : {});
}
// 쪽으로 나뉜 글(record_get·call_get·recording_get)의 첫 쪽과, 뒤쪽이 더 있는지.
function pageText(row) {
  const v = row && (row.body ?? row.text ?? row.transcript);
  if (typeof v === 'string') return { text: v, more: false };
  if (v && typeof v === 'object' && typeof v.text === 'string') {
    const pages = Number(v.pages ?? v.total_pages ?? v.page_count ?? 1);
    return { text: v.text, more: pages > 1 || v.has_more === true || v.truncated === true };
  }
  return { text: '', more: false };
}
async function openLong(ctx, tool, args, empty) {
  const got = await ctx.tool(tool, args);
  if (!got.ok) return text(`읽지 못했어요. ${fail(got.code)}`);
  const page = pageText(rowsOf(got.data)[0]);
  if (!page.text) return text(empty);
  return text(`${page.text.slice(0, 3500)}${page.more || page.text.length > 3500 ? '\n\n… 뒤는 앱에서 볼 수 있어요.' : ''}`);
}

async function readStatus(ctx, kind, target) {
  const got = kind === 'org' ? await ctx.tool('web2_org_status', { organization: target.id }) : await ctx.tool('web2_project_status', { project: target.id });
  if (!got.ok) return text(`읽지 못했어요. ${fail(got.code)}`);
  const rows = rowsOf(got.data);
  const head = rows.find((r) => r.type === 'organization' || r.type === 'project') || rows[0];
  const rest = rows.filter((r) => r !== head).slice(0, 5);
  const out = [clip(target.name, 60)];
  const summary = pick(head, ['summary', 'status', 'text']);
  if (summary) out.push(clip(summary, 600));
  if (rest.length) out.push('최근 기록', ...rest.map((r, i) => `${i + 1}. ${line(r)}`));
  if (out.length === 1) out.push('아직 기록이 없어요.');
  return text(out.join('\n'));
}

// 이름 없이 `조직`·`사업`만: 최근에 쓴 6개를 단추로(설계 3절 3번).
async function recentTargets(ctx, kind) {
  const got = await ctx.tool('tgb_recent_targets', { limit: 6 });
  const list = got.ok && got.data ? (kind === 'org' ? got.data.orgs : got.data.businesses) : null;
  const rows = (Array.isArray(list) ? list : []).filter((r) => r && typeof r.id === 'string' && typeof r.name === 'string').slice(0, 6);
  if (!rows.length) return text(`${KIND_WORD[kind]} 이름을 함께 써 주세요. 예: ${KIND_WORD[kind]} 가상${kind === 'org' ? '지부' : '사업'}`);
  return { text: `어느 ${KIND_WORD[kind]}인가요?`, buttons: rows.map((t) => [{ label: clip(t.name, 40), action: kind === 'org' ? 'records.pickQuick' : 'records.pickRead', data: { kind, id: t.id, name: clip(t.name, 50) } }]) };
}
// 조직·사업 명령: 본문이 있으면 쓰기(조직만), 없으면 읽기.
async function targetCommand(ctx, cmd, kind) {
  const name = String(cmd.title || '').trim();
  const body = String(cmd.body || '').trim();
  if (kind === 'business' && body) return noBusinessWrite();
  if (!name) return recentTargets(ctx, kind);
  const t = await findTarget(ctx, kind, name);
  if (t.failed) return text(`${KIND_WORD[kind]} 이름을 찾지 못했어요. 만들지 않았어요. ${fail(t.failed)}`);
  if (t.none) return noTarget(kind, name, t.near);
  if (t.many) return askTarget(ctx, kind, t.many, body);
  return body ? writeTo(ctx, kind, t.one, body) : readStatus(ctx, kind, t.one);
}

async function createNote(ctx, title, body) {
  const head = clip(title, 200);
  if (!head) return text('제목을 쓰세요(다음 줄부터 내용).', { expect: { action: 'records.noteTitle', data: {} } });
  const done = await ctx.tool('web2_note_create', { title: head, ...(body ? { body } : {}) });
  return done.ok ? made(ctx, done, '노트', head, { kind: 'note' }) : text(`노트를 만들지 못했어요. ${fail(done.code)}`);
}
async function createMemo(ctx, body) {
  if (!String(body || '').trim()) return text('잊지 말기에 넣을 글을 쓰세요.', { expect: { action: 'records.memoBody', data: {} } });
  const done = await ctx.tool('web2_update_create', { body });
  return done.ok ? made(ctx, done, '잊지 말기에', body, { kind: 'update' }) : text(`잊지 말기에 넣지 못했어요. ${fail(done.code)}`);
}

// `하루 12/20`: core가 cmd.date를 채워 주면 그것을, 아니면 YYYY-MM-DD·M/D·오늘·어제만 읽는다(지난 기록 보기라 지난 쪽으로).
export function dayOf(cmd, now) {
  if (typeof cmd.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(cmd.date)) return cmd.date;
  const t = String(cmd.title || '').trim();
  const today = kstDay(now);
  if (!t || t === '오늘') return today;
  if (t === '어제') return kstDay(new Date(now.getTime() - 24 * 3600 * 1000));
  const real = (d) => { const x = new Date(`${d}T00:00:00Z`); return !Number.isNaN(x.getTime()) && x.toISOString().slice(0, 10) === d; };
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return real(t) ? t : null;
  const m = /^(\d{1,2})[/.](\d{1,2})$/.exec(t);
  if (!m) return null;
  const make = (y) => `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  const year = Number(today.slice(0, 4));
  const thisYear = make(year);
  if (real(thisYear) && thisYear <= today) return thisYear;
  return real(make(year - 1)) ? make(year - 1) : null;
}

// 입력칸 아래 단추 줄(설계 3절 3번): 누르면 그 낱말이 글로 와서 보통 명령처럼 처리된다. 켜진 명령만 넣는다.
const QUICK = Object.freeze(['노트', '할일', '일정', '조직', '사업', '오늘']);
function quickRows(on) {
  const names = QUICK.filter((n) => on.has(n));
  return [names.slice(0, 3), names.slice(3, 6)].filter((r) => r.length);
}

const commands = {
  노트: { help: '새 노트 (첫 줄 제목, 다음 줄부터 내용)', run: (ctx, cmd) => createNote(ctx, cmd.title, String(cmd.body || '').trim()) },
  조직: { help: '조직 기록 쓰기 · 이름만 쓰면 지금 상태', run: (ctx, cmd) => targetCommand(ctx, cmd, 'org') },
  사업: { help: '사업 진행 상황 보기 (사업 이름)', run: (ctx, cmd) => targetCommand(ctx, cmd, 'business') },
  오늘한일: {
    help: '오늘 한 일 쓰기(그날 일기)',
    run: async (ctx, cmd) => {
      const one = oneLine(joined(cmd));
      if (!one) return text('오늘 한 일을 함께 써 주세요. 예: 오늘 한 일 자료 정리함');
      if (one.length > 300) return text(`오늘 한 일은 한 줄 300자까지예요(지금 ${one.length}자). 만들지 않았어요.`);
      const day = kstDay(ctx.now());
      const done = await ctx.tool('web2_work_line_add', { day, line: one });
      if (!done.ok) return text(`오늘 한 일에 쓰지 못했어요. ${fail(done.code)}`);
      // 이 줄은 봇으로 되돌릴 수 없다(앱에서). 그래서 [되돌리기]를 붙이지 않는다.
      return { text: `오늘 한 일(${day})에 ${done.data?.already ? '이미 있어요' : '썼어요'} · ${clip(one, 80)}`, buttons: [[{ label: '열기', url: ctx.appUrl(openPath('work', null, { day })) }]] };
    },
  },
  잊지말기: { help: '잊지 말기에 넣기', run: (ctx, cmd) => createMemo(ctx, joined(cmd)) },
  // 이름이 바뀐 명령(일지·메모, 요청 #5413): 저장하지 않고 새 이름만 알려 준다.
  옛명령: {
    help: '',
    run: (_ctx, cmd) => {
      const next = RENAMED[cmd.old];
      return text(next ? `'${cmd.old}'은(는) '${next}'(으)로 바뀌었어요. 저장하지 않았어요. ${next}로 다시 보내 주세요.` : '이제 없는 명령이에요. 저장하지 않았어요.');
    },
  },
  가족: {
    help: '가족 기록 최근 줄',
    run: async (ctx, cmd) => {
      // 가족 줄을 새로 쓰는 서버 길은 아직 없다(있는 도구는 줄의 상태만 바꾼다). 만든 척하지 않는다.
      if (joined(cmd)) return text('가족 줄 새로 쓰기는 아직 봇에서 안 돼요. 만들지 않았어요. 가족이라고만 쓰면 최근 줄을 보여 드려요.');
      const got = await ctx.tool('web2_family_list', { limit: 10 });
      return got.ok ? listReply('가족 기록 최근 줄', rowsOf(got.data), { more: got.data.truncated === true }) : text(`읽지 못했어요. ${fail(got.code)}`);
    },
  },
  찾기: {
    help: '노트에서 찾기 (찾기 낱말)',
    run: async (ctx, cmd) => {
      const q = clip(cmd.title, 100);
      if (!q) return text('찾을 낱말을 함께 써 주세요. 예: 찾기 회의');
      const got = await ctx.tool('web2_notes_search', { query: q, limit: 8 });
      if (!got.ok) return text(`찾지 못했어요. ${fail(got.code)}`);
      const rows = rowsOf(got.data).slice(0, 8);
      if (!rows.length) return text(`'${q}'이(가) 든 노트가 없어요.`);
      const cells = rows.map((r, i) => (typeof r.id === 'string' && UUID.test(r.id) ? { label: `${i + 1}`, url: openUrl(ctx, 'note', r.id) } : null)).filter(Boolean);
      return { text: [`'${q}' 찾은 노트 (번호를 누르면 앱에서 열려요)`, ...rows.map((r, i) => `${i + 1}. ${line(r)}`)].join('\n'), buttons: cells.length ? [cells] : [] };
    },
  },
  교섭: {
    help: '교섭 건 진행 (교섭 조직 이름)',
    run: async (ctx, cmd) => {
      const name = clip(cmd.title, 50);
      const got = await ctx.tool('web2_bargaining_cases', name ? { organization: name } : {});
      return got.ok ? listReply(name ? `${name} 교섭 건` : '교섭 건', rowsOf(got.data)) : text(`읽지 못했어요. ${fail(got.code)}`);
    },
  },
  원장: {
    help: '결정·약속 찾기 (원장 낱말)',
    run: async (ctx, cmd) => {
      const q = clip(cmd.title, 100);
      if (!q) return text('찾을 낱말을 함께 써 주세요. 예: 원장 합의');
      const got = await ctx.tool('ledger_search', { query: q });
      return got.ok ? listReply(`'${q}' 결정·약속`, rowsOf(got.data)) : text(`찾지 못했어요. ${fail(got.code)}`);
    },
  },
  하루: {
    help: '그날 기록 (하루 12/20)',
    run: async (ctx, cmd) => {
      const day = dayOf(cmd, ctx.now());
      if (!day) return text('날짜를 알아듣지 못했어요. 예: 하루 12/20');
      const got = await ctx.tool('web2_day_get', { day });
      return got.ok ? listReply(`${day} 기록`, rowsOf(got.data), { max: 12, empty: '기록이 없어요.' }) : text(`읽지 못했어요. ${fail(got.code)}`);
    },
  },
  통화: {
    help: '최근 통화 · 이름을 쓰면 그 사람 통화',
    run: async (ctx, cmd) => {
      const q = clip(cmd.title, 100);
      const got = await ctx.tool('web2_calls_list', { ...(q ? { query: q } : {}), limit: 8 });
      if (!got.ok) return text(`읽지 못했어요. ${fail(got.code)}`);
      const rows = rowsOf(got.data).slice(0, 8);
      if (!rows.length) return text(q ? `'${q}' 통화가 없어요.` : '통화가 없어요.');
      const cells = rows.map((r, i) => (typeof r.id === 'string' && UUID.test(r.id) ? { label: `${i + 1}`, action: 'records.callOpen', data: { id: r.id } } : null)).filter(Boolean);
      return { text: [`${q ? `'${q}' 통화` : '최근 통화'} (번호를 누르면 원문)`, ...rows.map((r, i) => `${i + 1}. ${line(r)}`)].join('\n'), buttons: cells.length ? [cells] : [] };
    },
  },
  녹음: {
    help: '녹음 목록',
    run: async (ctx) => {
      const got = await ctx.tool('web2_recordings_list', { limit: 8 });
      if (!got.ok) return text(`읽지 못했어요. ${fail(got.code)}`);
      const rows = rowsOf(got.data).slice(0, 8);
      if (!rows.length) return text('녹음이 없어요.');
      const cells = rows.map((r, i) => (typeof r.id === 'string' && UUID.test(r.id) ? { label: `${i + 1}`, action: 'records.recOpen', data: { id: r.id } } : null)).filter(Boolean);
      return { text: ['녹음 목록 (번호를 누르면 옮긴 글)', ...rows.map((r, i) => `${i + 1}. ${line(r)}`)].join('\n'), buttons: cells.length ? [cells] : [] };
    },
  },
  텔레: {
    help: '수집한 텔레그램 글 찾기 (텔레 낱말)',
    run: async (ctx, cmd) => {
      const q = clip(cmd.title, 100);
      if (!q) return text('찾을 낱말을 함께 써 주세요. 예: 텔레 간담회');
      const got = await ctx.tool('web2_tg_search', { query: q });
      // 찾은 글은 다른 사람이 쓴 자료다. 보여 주기만 한다.
      return got.ok ? tgReply(ctx, q, rowsOf(got.data), got.data.truncated === true) : text(got.code === 'SHORT_QUERY' ? '두 글자 이상으로 써 주세요.' : `찾지 못했어요. ${fail(got.code)}`);
    },
  },
  명령: {
    help: '명령 목록',
    run: (ctx) => ({ text: String(helpText()), keyboard: quickRows(new Set(ctx.commandList().map((c) => c.name))) }),
  },
};

// ---- 답장으로 추가·수정, 고친 메시지: 판을 확인하고 바꾼다. slot은 core가 서버 표에서 찾은 { kind, id, version, day }.
async function changeRecord(ctx, slot, mode, input) {
  if (!slot || typeof slot.kind !== 'string' || typeof slot.id !== 'string') return text('봇이 "만들었어요"라고 답한 글에 답장으로 써 주세요. 바꾸지 않았어요.');
  const label = KIND_LABEL[slot.kind] || '기록';
  const edit = EDIT[slot.kind];
  if (!edit) return text(`${label}은(는) 봇으로 고칠 수 없어요. 앱에서 고쳐 주세요.`);
  const body = String(input || '').trim();
  if (!body) return text(`${mode === 'append' ? '붙일' : '바꿀'} 내용을 다음 줄부터 써 주세요. 바꾸지 않았어요.`);
  if (!slot.version) return text('이 기록의 판을 몰라서 덮지 않았어요. 앱에서 고쳐 주세요.');
  let next = body;
  if (mode === 'append') {
    // 붙이기: 지금 글을 읽어 끝에 붙인다. 글이 길어 한 번에 다 읽지 못하면 덮지 않는다.
    const got = await ctx.tool('web2_record_get', { kind: slot.kind, id: slot.id });
    if (!got.ok) return text(`지금 글을 읽지 못했어요. 바꾸지 않았어요. ${fail(got.code)}`);
    const row = rowsOf(got.data)[0];
    const now = pageText(row);
    if (!row || now.more) return text('글이 길어서 봇으로는 붙일 수 없어요. 앱에서 고쳐 주세요.');
    // 봇이 아는 판과 지금 판이 다르면(그사이 앱에서 고침) 덮지 않는다.
    if (row.version != null && String(row.version) !== String(slot.version)) return text(fail('CHANGED'));
    next = slot.kind === 'business_record' ? [now.text.trim(), oneLine(body)].filter(Boolean).join(' / ') : [now.text.replace(/\s+$/, ''), body].filter(Boolean).join('\n');
  }
  if (slot.kind === 'business_record' && oneLine(next).length > 300) return text('사업 기록은 한 줄 300자까지예요. 바꾸지 않았어요.');
  const [tool, args] = edit(slot.id, String(slot.version), next);
  const done = await ctx.tool(tool, args);
  if (!done.ok) return text(`${mode === 'append' ? '붙이지' : '고치지'} 못했어요. ${fail(done.code)}`);
  const d = done.data || {};
  // 고치기의 되돌리기는 봇에 없다(앱에서). 새 판을 자리표에 적어 다음 답장이 이어지게 한다.
  return {
    text: `${label} ${mode === 'append' ? '붙였어요' : '고쳤어요'} · ${clip(body, 60)}\n되돌리기는 앱에서 할 수 있어요.`,
    record: { kind: slot.kind, id: slot.id, version: d.version ?? null, day: slot.day ?? null, url: openUrl(ctx, slot.kind, slot.id) },
  };
}

const okTarget = (data) => Boolean(KIND_WORD[data.kind] && UUID.test(String(data.id || '')));
const inputText = (data) => String((data.input && (data.input.raw || data.input.body)) || '').trim();

const actions = {
  // 명령 없는 글(바로 넣기 기능이 없을 때는 전달된 글도): 저장하지 않고 묻는다.
  'records.ask': async (ctx, data) => {
    const input = data.input || {};
    if (['추가', '수정', '삭제'].includes(input.name)) return text('추가·수정·삭제는 봇이 "만들었어요"라고 답한 글에 답장으로 써 주세요.');
    const body = String(input.body || input.raw || '').trim();
    if (!body) return text('명령이라고 쓰면 쓸 수 있는 명령을 보여 드려요.');
    const from = input.forwarded && typeof input.forwarded === 'object' ? { from: clip(input.forwarded.from, 60), at: input.forwarded.at || null } : null;
    const hold = await ctx.hold({ body, from });
    if (!hold) return text('글이 너무 길거나 지금은 맡아 둘 수 없어요. 저장하지 않았어요. 노트 제목처럼 명령과 함께 다시 보내 주세요.');
    const cell = (label, as) => ({ label, action: 'records.askPick', data: { hold, as } });
    return { text: '어디에 넣을까요? 고르기 전에는 저장하지 않아요(10분 뒤 버려요).', buttons: [[cell('노트', 'note'), cell('잊지 말기', 'memo'), cell('버리기', 'drop')]] };
  },
  'records.askPick': async (ctx, data) => {
    const held = await ctx.held(data.hold, false);
    if (data.as === 'drop') return text('버렸어요. 저장하지 않았어요.', { edit: true });
    if (!held || typeof held.body !== 'string' || !held.body.trim()) return text('시간이 지나 버렸어요. 저장하지 않았어요. 다시 보내 주세요.');
    // 전달한 글이면 원래 보낸 사람 이름과 시각을 기록에 함께 남긴다(이름이 숨겨졌으면 '이름 숨김').
    const src = held.from ? `(전달: ${held.from.from || '이름 숨김'}${held.from.at ? ` · ${String(held.from.at).slice(0, 16).replace('T', ' ')}` : ''})\n` : '';
    if (data.as === 'memo') return createMemo(ctx, `${src}${held.body}`);
    if (data.as === 'note') {
      const [first, ...rest] = held.body.split(/\r?\n/);
      return createNote(ctx, first, `${src}${rest.join('\n')}`.trim());
    }
    return stale();
  },
  'records.noteTitle': (ctx, data) => {
    const [first, ...rest] = inputText(data).split(/\r?\n/);
    return createNote(ctx, first, rest.join('\n').trim());
  },
  'records.memoBody': (ctx, data) => createMemo(ctx, inputText(data)),
  // 이름이 여럿일 때 고른 뒤: 맡겨 둔 글을 그곳에 한 번만 쓴다.
  'records.pickWrite': async (ctx, data) => {
    if (!okTarget(data)) return stale();
    const held = await ctx.held(data.hold, false);
    if (!held || typeof held.body !== 'string' || !held.body.trim()) return text('시간이 지나 버렸어요. 만들지 않았어요. 다시 보내 주세요.');
    return writeTo(ctx, data.kind, { id: data.id, name: String(data.name || '') }, held.body);
  },
  'records.pickRead': (ctx, data) => (okTarget(data) ? readStatus(ctx, data.kind, { id: data.id, name: String(data.name || '') }) : stale()),
  // `조직`만 쓰고 최근 것을 고른 뒤: 다음 글을 그곳에 쓴다.
  'records.pickQuick': (ctx, data) => (okTarget(data)
    ? data.kind !== 'org' ? noBusinessWrite() : { text: `${clip(data.name, 40)}에 쓸 내용을 보내 주세요(10분 안).`, expect: { action: 'records.quickBody', data: { kind: data.kind, id: data.id, name: clip(data.name, 50) } } }
    : stale()),
  'records.quickBody': (ctx, data) => {
    const body = inputText(data);
    if (!okTarget(data) || !body) return text('내용이 없어서 만들지 않았어요.');
    return writeTo(ctx, data.kind, { id: data.id, name: String(data.name || '') }, body);
  },
  // 답장으로 추가·수정·삭제. slot은 core가 서버 표(봇이 보낸 메시지 번호 → 기록)에서 찾은 것만 온다(없으면 null).
  'records.reply': async (ctx, data) => {
    const slot = data.slot;
    if (data.word === '삭제') {
      if (!slot) return text('봇이 "만들었어요"라고 답한 글에 답장으로 써 주세요. 지우지 않았어요.');
      if (slot.kind !== 'note' && slot.kind !== 'update') return text(`${KIND_LABEL[slot.kind] || '이 기록'}은(는) 휴지통이 없어 봇으로 지우지 않아요. 앱에서 해 주세요.`);
      if (!slot.version) return text('이 기록의 판을 몰라서 지우지 않았어요. 앱에서 해 주세요.');
      // 한 번 더 확인: 단추를 눌러야 휴지통으로 간다(완전 삭제 아님).
      return {
        text: `${KIND_LABEL[slot.kind]}을(를) 휴지통으로 보낼까요? 앱 휴지통에서 되살릴 수 있어요.`,
        buttons: [[{ label: '휴지통으로', action: 'records.trash', data: { kind: slot.kind, id: slot.id, version: String(slot.version) } }, { label: '그만두기', action: 'records.cancel', data: {} }]],
      };
    }
    // `추가`·`수정` 낱말 뒤 글과 다음 줄들이 새 내용이다.
    const input = data.input || {};
    return changeRecord(ctx, slot, data.word === '추가' ? 'append' : 'replace', joined(input));
  },
  'records.trash': async (ctx, data) => {
    if ((data.kind !== 'note' && data.kind !== 'update') || !UUID.test(String(data.id || '')) || !data.version) return stale();
    const done = await ctx.tool('web2_trash', { kind: data.kind, id: data.id, base_version: String(data.version) });
    return done.ok ? text('휴지통으로 보냈어요. 앱 휴지통에서 되살릴 수 있어요.', { edit: true }) : text(`지우지 못했어요. ${fail(done.code)}`);
  },
  'records.cancel': () => text('그만뒀어요. 바꾸지 않았어요.', { edit: true }),
  // 고친 메시지의 [기록도 고치기]: 새 글로 통째 바꾼다(판 확인). input = { title, body }(명령 낱말을 뺀 글).
  'records.edited': (ctx, data) => {
    const input = data.input || {};
    const slot = data.slot;
    // 잊지말기·오늘한일은 명령 뒤 글 전체가 내용이고, 노트·조직·사업은 첫 줄(제목·이름) 다음 줄부터가 내용이다.
    const body = slot && slot.kind === 'update' ? joined(input) : String(input.body || '').trim();
    return changeRecord(ctx, slot, 'replace', body);
  },
  'records.callOpen': (ctx, data) => (UUID.test(String(data.id || '')) ? openLong(ctx, 'web2_call_get', { call_id: data.id }, '원문이 없어요.') : stale()),
  'records.recOpen': (ctx, data) => (UUID.test(String(data.id || '')) ? openLong(ctx, 'web2_recording_get', { meeting_id: data.id }, '옮긴 글이 없어요.') : stale()),
};

export const feature = Object.freeze({ id: 'records', commands: Object.freeze(commands), actions: Object.freeze(actions) });
