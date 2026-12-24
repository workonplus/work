// 텔레그램 봇 기능 'reports': `보고` 명령 하나가 사업 보고 한 건 만들기(본문 있음)와 최근 보고 목록(본문 없음)을 모두 맡는다.
// 약속은 docs/design/tg-bot-build.md 3절, 설계는 docs/design/tg-bot-commands.md 2.1절·10절. DB 도구는 tgb_report_add 하나(op: add·list·choices·area·org).
// - 이름이 정기 회의와 맞으면 바로 만들고, 아니면 만들지 않고 한 번 묻는다(비슷한 이름 번호 단추 + [새 이름으로 만들기]).
// - 같은 메시지로는 한 번만 만든다: 메시지 번호(msg)를 DB에 넘기고 DB가 막는다. 다시 눌러도 둘이 되지 않는다.
// - 단추 글자에는 번호와 정해진 낱말만 쓴다. 이름·기록 번호·본문은 data에만 싣는다(core가 뜻 없는 값으로 바꿔 서버에 둔다).
// - 되돌리기는 봇 전용 좁은 길 tgb_undo(방금 만든 것만·10분·고쳤으면 거절)에 맡긴다. 여기서는 지우지 않는다.
// - 본문·이름을 로그에 남기지 않는다(이 파일은 로그를 쓰지 않는다). AI를 부르지 않는다.

const TOOL = 'tgb_report_add';
const DATA_MAX = 1500; // 단추·기다리는 답 자료는 2 KB까지(약속 2절). 여유를 두고 이보다 크면 본문을 싣지 않는다.
const BODY_MAX = 20000;
const encoder = new TextEncoder();
const bytes = (value) => encoder.encode(JSON.stringify(value)).length;
const pad = (n) => String(n).padStart(2, '0');

// 한국 날짜(YYYY-MM-DD).
export function seoulDay(now) {
  const t = new Date((now instanceof Date ? now : new Date(now)).getTime() + 9 * 3600 * 1000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
const validDay = (y, m, d) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y <= 2100 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};
const shiftDay = (day, n) => { const t = new Date(`${day}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

// 명령이 준 날짜(cmd.date) → YYYY-MM-DD. 모르는 모양이면 null.
function dayOfCmd(value, now) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : seoulDay(value);
  const text = typeof value === 'string' ? value : typeof value === 'object' ? String(value.day || value.date || '') : '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  return m ? validDay(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}
// 첫 줄 맨 앞의 날짜 말(명령 푸는 쪽이 날짜를 따로 주지 않았을 때만 쓴다): 오늘·어제·그제, 2026-12-20, 12/20, 12.20.
// 보고는 지난 일을 적는 것이라 해가 없는 날짜가 일주일 넘게 앞날이면 지난해로 본다. 돌려줌: { day, name } | { day: null, name } | { bad: true }.
export function leadingDay(title, now) {
  const text = String(title || '').trim(), today = seoulDay(now);
  const word = /^(오늘|어제|그제)(?:\s+|$)/.exec(text);
  if (word) return { day: shiftDay(today, { 오늘: 0, 어제: -1, 그제: -2 }[word[1]]), name: text.slice(word[0].length).trim() };
  const full = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?(?:\s+|$)/.exec(text);
  if (full) {
    const day = validDay(Number(full[1]), Number(full[2]), Number(full[3]));
    return day ? { day, name: text.slice(full[0].length).trim() } : { bad: true };
  }
  const short = /^(\d{1,2})[/.](\d{1,2})\.?(?:\s+|$)/.exec(text);
  if (short) {
    const year = Number(today.slice(0, 4));
    let day = validDay(year, Number(short[1]), Number(short[2]));
    if (!day) return { bad: true };
    if (day > shiftDay(today, 7)) day = validDay(year - 1, Number(short[1]), Number(short[2])) || day;
    return { day, name: text.slice(short[0].length).trim() };
  }
  return { day: null, name: text };
}

// 본문: 줄바꿈·글머리·빈 줄·들여쓰기는 그대로. 맨 앞 빈 줄과 맨 끝 빈칸만 뗀다(DB도 같은 규칙).
export function cleanBody(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n').replace(/^([ \t]*\n)+/, '').replace(/[ \t\n]+$/, '');
}
const cleanName = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const showDay = (day) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day || '')); return m ? `${Number(m[2])}/${Number(m[3])}` : ''; };
const resultOf = (res) => (res && res.data && typeof res.data === 'object' ? (res.data.result && typeof res.data.result === 'object' ? res.data.result : res.data) : {});
const posInt = (n) => Number.isSafeInteger(n) && n > 0;

function errorText(code, what = '보고') {
  switch (code) {
    case 'UNKNOWN': return `확인 못 했어요. ${what}가 저장됐는지 알 수 없어요.`;
    case 'CHANGED': return '그사이 앱에서 고친 보고예요. 덮지 않았어요. 앱에서 확인해 주세요.';
    case 'NOT_FOUND': return '그 보고나 이름을 찾지 못했어요. 휴지통에 들어갔을 수 있어요.';
    case 'RATE_LIMITED': return '잠깐 너무 많이 썼어요. 조금 뒤에 다시 해 주세요.';
    case 'LOCKED': return '잠겨 있어서 봇으로는 할 수 없어요. 앱에서 해 주세요.';
    case 'NOT_READY': return '이 기능은 아직 준비 중이에요.';
    case 'BAD_INPUT': return '받을 수 없는 내용이에요. 이름은 100자, 본문은 2만 자까지예요.';
    default: return '지금은 할 수 없어요. 앱 설정에서 텔레그램 봇 연결을 확인해 주세요.';
  }
}

// 만들기 자료를 단추에 실을 수 있나(본문이 길면 못 싣는다).
const fits = (data) => bytes(data) <= DATA_MAX;

function madeReply(ctx, r) {
  const round = Number.isInteger(r.round_no) ? ` ${r.round_no}차` : '';
  const lines = [`보고 만들었어요 · ${r.name || r.title || ''}${round} · ${showDay(r.day)}`];
  if (r.area) lines.push(`사업영역: ${r.area} (같은 회의의 앞 보고를 따라 붙었어요)`);
  const data = { id: r.id, version: r.version };
  return {
    text: lines.join('\n'),
    buttons: [[{ label: '사업 달기', action: 'reports.area', data }, { label: '조직 달기', action: 'reports.org', data }]],
    record: {
      kind: 'report', id: r.id, version: r.version, title: r.name || r.title || '',
      url: ctx.appUrl(`?view=meetings&meeting=${encodeURIComponent(r.id)}`),
      undo: { tool: 'tgb_undo', args: { kind: 'report', id: r.id, version: r.version } },
    },
  };
}

// 이름이 안 맞았을 때 한 번 묻기. 비슷한 정기 회의는 번호 줄로 보이고 번호 단추로 고른다.
function askName(input, similar) {
  const names = (Array.isArray(similar) ? similar : []).filter((n) => typeof n === 'string' && n).slice(0, 6);
  const base = { day: input.day || null, msg: input.msg };
  const pick = (name, as) => {
    const full = { ...base, name, as, body: input.body };
    return fits(full) ? { action: 'reports.make', data: full } : { action: 'reports.pick', data: { name, as, day: base.day } };
  };
  const lines = names.length
    ? [`'${input.name}'와 같은 정기 회의가 없어요. 아직 만들지 않았어요.`, '비슷한 회의:', ...names.map((n, i) => `${i + 1}. ${n}`)]
    : [`'${input.name}'라는 정기 회의가 없어요. 아직 만들지 않았어요.`];
  const rows = [];
  if (names.length) rows.push(names.map((n, i) => ({ label: String(i + 1), ...pick(n, 'existing') })));
  rows.push([{ label: '새 이름으로 만들기', ...pick(input.name, 'new') }, { label: '그만', action: 'reports.cancel', data: {} }]);
  return { text: lines.join('\n'), buttons: rows };
}

// 만들기 한 번. input = { name, body, day|null, msg, as }.
async function create(ctx, input) {
  const name = cleanName(input.name), body = cleanBody(input.body);
  if (!name || name.length > 100) return { text: '회의 이름은 첫 줄에 100자까지 써 주세요. 예: 보고 가상회의' };
  if (!body) return askBody({ name, day: input.day || null, as: input.as });
  if (body.length > BODY_MAX) return { text: '본문이 너무 길어요(2만 자까지). 만들지 않았어요.' };
  if (!posInt(input.msg)) return { text: '이 글의 번호를 알 수 없어 만들지 않았어요. 다시 보내 주세요.' };
  const as = input.as === 'existing' || input.as === 'new' ? input.as : 'match';
  const args = { op: 'add', name, body, msg: input.msg, ...(input.day ? { day: input.day } : {}), ...(as === 'match' ? {} : { as }) };
  const res = await ctx.tool(TOOL, args);
  if (!res || res.ok !== true) {
    const code = res && res.code;
    if (code === 'UNKNOWN') {
      // 저장됐는지 모른다: 만들었다고 짐작하지 않는다. 같은 메시지 번호로 다시 물으면 DB가 두 번 만들지 않는다.
      const again = { name, body, day: input.day || null, msg: input.msg, as };
      return { text: errorText('UNKNOWN'), ...(fits(again) ? { buttons: [[{ label: '다시 확인', action: 'reports.make', data: again }]] } : {}) };
    }
    if (code === 'NOT_FOUND' && as === 'existing') return askName({ name, body, day: input.day || null, msg: input.msg }, []);
    return { text: errorText(code) };
  }
  const r = resultOf(res);
  if (r.action === 'duplicate') return { text: '이 글로는 이미 보고를 만들었어요. 또 만들지 않았어요.' };
  if (r.need === 'name') return askName({ name, body, day: input.day || null, msg: input.msg }, r.similar);
  if (r.ok !== true || !r.id) return { text: errorText('UNKNOWN') };
  return madeReply(ctx, r);
}

function askBody(data) {
  return {
    text: `'${data.name}' 보고에 넣을 결과를 다음 글로 보내 주세요(10분 안). 줄바꿈과 글머리는 그대로 들어가요.`,
    expect: { action: 'reports.body', data: { name: data.name, day: data.day || null, ...(data.as ? { as: data.as } : {}) } },
  };
}

async function listReply(ctx) {
  const res = await ctx.tool(TOOL, { op: 'list' });
  if (!res || res.ok !== true) return { text: errorText(res && res.code, '목록이') };
  const rows = Array.isArray(resultOf(res).reports) ? resultOf(res).reports : [];
  const open = [[{ label: '앱에서 열기', url: ctx.appUrl('?view=meetings') }]];
  if (!rows.length) return { text: '아직 보고가 없어요.\n만들기: 첫 줄에 `보고 회의이름`, 다음 줄부터 결과.', buttons: open };
  const lines = ['최근 보고'];
  rows.forEach((row, i) => {
    const round = Number.isInteger(row.round_no) ? ` ${row.round_no}차` : '';
    const area = row.area ? ` · ${row.area}` : '';
    lines.push(`${i + 1}. ${showDay(row.day)} ${row.name || row.title || '(이름 없음)'}${round}${area}`);
    const first = String(row.text || '').split('\n').map((s) => s.trim()).find(Boolean);
    if (first) lines.push(`   ${first.length > 60 ? `${first.slice(0, 60)}…` : first}`);
  });
  return { text: lines.join('\n'), buttons: open };
}

async function run(ctx, cmd) {
  if (!cmd || cmd.forwarded) return { text: '전달한 글은 명령으로 받지 않아요. 직접 써서 보내 주세요.' };
  const title = String(cmd.title || '').trim(), body = cleanBody(cmd.body);
  if (!title && !body) return listReply(ctx);
  if (!title) return { text: '회의 이름을 첫 줄에 써 주세요. 예:\n보고 가상회의\n결과 첫 줄…\n아직 만들지 않았어요.' };
  let day = dayOfCmd(cmd.date, ctx.now()), name = title;
  if (!day) {
    const lead = leadingDay(title, ctx.now());
    if (lead.bad) return { text: '날짜를 알아듣지 못했어요. 만들지 않았어요. 예: 보고 12/20 가상회의' };
    day = lead.day; name = lead.name;
  }
  name = cleanName(name);
  if (!name) return { text: '회의 이름을 날짜 뒤에 써 주세요. 예: 보고 12/20 가상회의\n아직 만들지 않았어요.' };
  if (!body) return askBody({ name, day });
  return create(ctx, { name, body, day, msg: cmd.messageId, as: 'match' });
}

// 사업영역·담당조직 달기 --------------------------------------------------------------------------
const TAGS = Object.freeze({
  area: { op: 'area', key: 'area', what: 'area', word: '사업영역', set: 'reports.areaSet', name: 'reports.areaName', other: { label: '조직 달기', action: 'reports.org' } },
  org: { op: 'org', key: 'organization', what: 'org', word: '담당조직', set: 'reports.orgSet', name: 'reports.orgName', other: { label: '사업 달기', action: 'reports.area' } },
});
const validTarget = (data) => data && typeof data.id === 'string' && typeof data.version === 'string';

function choiceReply(tag, target, choices, head) {
  const list = (Array.isArray(choices) ? choices : []).filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string').slice(0, 24);
  const find = { label: '이름으로 찾기', action: tag.name, data: { ...target, ask: true } };
  if (!list.length) return { text: `${head || `달 수 있는 ${tag.word}을 찾지 못했어요.`}\n바뀐 것은 없어요.`, buttons: [[find]] };
  const lines = [head || `어느 ${tag.word}에 달까요?`, ...list.map((c, i) => `${i + 1}. ${c.name}`)];
  const rows = [];
  list.forEach((c, i) => {
    if (i % 6 === 0) rows.push([]);
    rows[rows.length - 1].push({ label: String(i + 1), action: tag.set, data: { ...target, [tag.key]: c.id } });
  });
  rows.push([find]);
  return { text: lines.join('\n'), buttons: rows };
}

// 달기 시작: 단추를 누른 지금의 판을 다시 읽는다(앞서 다른 것을 달았으면 판이 바뀌어 있다). 그 뒤 고르는 사이의 변경은 DB 판 확인이 막는다.
async function tagStart(ctx, tag, data) {
  if (!validTarget(data)) return { text: '단추가 오래됐어요. `보고`로 다시 해 주세요.' };
  let version = data.version;
  const now = await ctx.tool(TOOL, { op: 'list' });
  if (now && now.ok === true) {
    const hit = (Array.isArray(resultOf(now).reports) ? resultOf(now).reports : []).find((row) => row && row.id === data.id);
    if (hit && typeof hit.version === 'string') version = hit.version;
  }
  const res = await ctx.tool(TOOL, { op: 'choices', what: tag.what });
  if (!res || res.ok !== true) return { text: errorText(res && res.code, '목록이') };
  return choiceReply(tag, { id: data.id, version }, resultOf(res).choices);
}

async function tagSet(ctx, tag, data, query) {
  if (!validTarget(data) || typeof query !== 'string' || !query.trim()) return { text: '단추가 오래됐어요. `보고`로 다시 해 주세요.' };
  const res = await ctx.tool(TOOL, { op: tag.op, id: data.id, base_version: data.version, [tag.key]: query.trim().slice(0, 100) });
  if (!res || res.ok !== true) return { text: errorText(res && res.code, `${tag.word}이`) };
  const r = resultOf(res);
  const target = { id: data.id, version: typeof r.version === 'string' ? r.version : data.version };
  if (r.need) {
    const many = Array.isArray(r.choices) && r.choices.length > 0;
    return choiceReply(tag, target, r.choices, many ? `그 이름의 ${tag.word}이 여럿이에요. 골라 주세요.` : `그 이름의 ${tag.word}을 찾지 못했어요.`);
  }
  if (r.ok !== true) return { text: errorText('UNKNOWN', `${tag.word}이`) };
  const text = r.action === 'none' ? `이미 달려 있어요 · ${r.name || ''}` : `${tag.word} 달았어요 · ${r.name || ''}`;
  return { text, buttons: [[{ ...tag.other, data: target }]] };
}

// 이름으로 찾기: 단추를 누르면 이름을 묻고(ask), 다음 글이 오면(input) 그 첫 줄로 찾는다.
async function tagByName(ctx, tag, data) {
  if (!validTarget(data)) return { text: '단추가 오래됐어요. `보고`로 다시 해 주세요.' };
  const target = { id: data.id, version: data.version };
  if (!data.input) return { text: `${tag.word} 이름을 다음 글로 보내 주세요(10분 안).`, expect: { action: tag.name, data: target } };
  if (data.input.forwarded) return { text: '전달한 글은 받지 않아요. 이름을 직접 써 주세요. 바뀐 것은 없어요.' };
  const first = String(data.input.raw ?? data.input.title ?? '').split('\n')[0].trim();
  if (!first) return { text: '이름을 알아듣지 못했어요. 바뀐 것은 없어요.' };
  return tagSet(ctx, tag, target, first);
}

export const feature = Object.freeze({
  id: 'reports',
  commands: {
    '보고': { help: '사업 보고 한 건 만들기 · 내용 없이 치면 최근 보고', run },
  },
  actions: {
    // 이름을 고른 뒤 만들기(단추). 같은 메시지 번호라 두 번 눌러도 한 건.
    'reports.make': async (ctx, data) => {
      if (!data || typeof data.name !== 'string' || typeof data.body !== 'string') return { text: '단추가 오래됐어요. 다시 보내 주세요.' };
      return create(ctx, { name: data.name, body: data.body, day: data.day || null, msg: data.msg, as: data.as });
    },
    // 본문이 길어 단추에 싣지 못했을 때: 이름만 정해 두고 본문을 다시 받는다.
    'reports.pick': async (_ctx, data) => {
      if (!data || typeof data.name !== 'string') return { text: '단추가 오래됐어요. 다시 보내 주세요.' };
      const reply = askBody({ name: data.name, day: data.day || null, as: data.as });
      return { ...reply, text: `'${data.name}'(으)로 만들게요. 본문이 길어 단추에 담지 못했어요. 본문만 다음 글로 다시 보내 주세요(10분 안).` };
    },
    // 기다리던 본문이 왔다. 전달한 글은 받지 않는다(직접 쓴 글만).
    'reports.body': async (ctx, data) => {
      const input = data && data.input;
      if (!data || typeof data.name !== 'string' || !input) return { text: '기다리던 보고가 없어요. `보고 회의이름`으로 다시 해 주세요.' };
      if (input.forwarded) return { text: '전달한 글은 보고 본문으로 받지 않아요. 만들지 않았어요.' };
      const text = input.raw != null ? input.raw : [input.title, input.body].filter((s) => typeof s === 'string' && s).join('\n');
      return create(ctx, { name: data.name, body: text, day: data.day || null, msg: input.messageId, as: data.as });
    },
    'reports.cancel': async () => ({ text: '그만뒀어요. 만들지 않았어요.', edit: true }),
    'reports.area': (ctx, data) => tagStart(ctx, TAGS.area, data),
    'reports.areaSet': (ctx, data) => tagSet(ctx, TAGS.area, data, data && data.area),
    'reports.areaName': (ctx, data) => tagByName(ctx, TAGS.area, data || {}),
    'reports.org': (ctx, data) => tagStart(ctx, TAGS.org, data),
    'reports.orgSet': (ctx, data) => tagSet(ctx, TAGS.org, data, data && data.organization),
    'reports.orgName': (ctx, data) => tagByName(ctx, TAGS.org, data || {}),
  },
});
