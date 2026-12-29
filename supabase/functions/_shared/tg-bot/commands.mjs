// 텔레그램 봇 명령 풀기(순수 모듈, 바깥 부르기 없음). 설계 docs/design/tg-bot-commands.md 2·3절,
// 모양 약속 docs/design/tg-bot-build.md 3절. AI 없이 고정 규칙으로만 읽고, 모르는 말은 짐작하지 않는다.
//
// 내보내는 것: COMMANDS, parseMessage, parseTaskWord(할 일 말로 옮기기·끝내기), parseWhen, parseTask, parseEvent, parseHabit, matchName, splitText,
//             botCommandList(텔레그램 '/' 목록용), helpText(`명령` 답).

const frz = Object.freeze;

/** 명령 한 줄 만들기. forms = 한글로 칠 수 있는 모양(붙여 쓴 것·띄어 쓴 것). */
function def(name, group, en, help, extra = {}) {
  const forms = [name, ...(extra.forms || [])];
  return frz({
    name, // 표준 이름(기능 모듈 commands의 열쇠)
    group, // write | read | browse | life | alert | edit
    forms: frz(forms), // 한글 모양. 모두 앞에 '/'를 붙여도 된다
    exactOnly: frz(extra.exactOnly || []), // 줄 전체가 이 모양일 때만 받는 띄어쓰기 변형
    en, // 텔레그램 '/' 목록에 올리는 영문 소문자 이름
    enAliases: frz(extra.enAliases || []),
    help,
    args: extra.args || 'any', // 'none' = 뒤에 글이 붙으면 명령으로 보지 않는다(짐작 금지)
    replyOnly: !!extra.replyOnly, // 봇 답장에 답장으로 쓸 때만 뜻이 있다(확인은 core)
    datePrefix: !!extra.datePrefix, // 앞에 날짜를 쓸 수 있다(`어제 근력`)
  });
}

/** 설계 2절의 모든 명령. 순서 = 도움말 순서. */
export const COMMANDS = frz([
  // 2.1 쓰기(본문 없이 쓰면 2.2 읽기)
  def('노트', 'write', 'note', '새 노트 (첫 줄 제목, 다음 줄부터 내용)'),
  def('조직', 'write', 'org', '조직 기록 쓰기 · 이름만 쓰면 지금 상태'),
  def('보고', 'write', 'report', '사업 보고 쓰기 · 내용 없이 쓰면 최근 보고'),
  def('할일', 'write', 'todo', '할 일 만들기 (할일 내일 15:00 자료 보내기) · 내용 없이 쓰면 남은 할 일', { forms: ['할 일'], enAliases: ['task'] }),
  def('일정', 'write', 'event', '일정 만들기 (일정 12/28 14:00 제목 @장소)', { enAliases: ['cal'] }),
  def('오늘한일', 'write', 'done', '오늘 한 일 쓰기 (오늘 한 일 자료 정리함) — 그날 일기에 들어감', { forms: ['오늘 한 일'] }),
  def('잊지말기', 'write', 'forget', '잊지 말기에 넣기 (잊지말기 전화 다시 하기)', { forms: ['잊지 말기'] }),
  // 2.4 바로 넣기: 링크만 보내도 되지만(명령 없이), 글로 분명히 시킬 수도 있다.
  def('저장', 'write', 'save', '기사 링크를 저장한 글에 넣기 (저장 https://… 다음 줄에 댓글) · 기사를 전달하고 [저장한 글]을 골라도 됨'),
  // 2.2 읽기
  def('오늘', 'read', 'today', '오늘 일정과 할 일', { args: 'none' }),
  def('내일', 'read', 'tomorrow', '내일 일정과 할 일', { args: 'none' }),
  def('이번주', 'read', 'week', '이번 주 일정과 할 일', { forms: ['이번 주'], args: 'none' }),
  def('가족', 'read', 'family', '가족 기록 최근 줄 보기'),
  def('찾기', 'read', 'find', '노트에서 찾기 (찾기 낱말)', { enAliases: ['search'] }),
  def('사업', 'read', 'biz', '사업 진행 상황 보기 (사업 이름)', { enAliases: ['project'] }),
  def('교섭', 'read', 'bargain', '교섭 건 진행 (교섭 조직 이름)'),
  // '한 장'은 흔한 말이라 띄어 쓴 것은 줄 전체가 그 글자일 때만 명령이다.
  def('한장', 'read', 'sheet', '내일 일정의 한 장 (한장 · 한장 오늘 · 한장 조직이름)', { exactOnly: ['한 장'] }),
  def('원장', 'read', 'ledger', '결정·약속 찾기 (원장 낱말)'),
  def('하루', 'read', 'day', '그날 기록 (하루 12/20)'),
  def('통화', 'read', 'calls', '최근 통화 · 이름을 쓰면 그 사람 통화', { enAliases: ['call'] }),
  def('녹음', 'read', 'recs', '녹음 목록', { args: 'none' }),
  def('텔레', 'read', 'tele', '수집한 텔레그램 글 찾기 (텔레 낱말)'),
  def('명령', 'read', 'help', '명령 목록', { forms: ['도움말'], args: 'none' }),
  // 2.3 둘러보기
  def('폴더', 'browse', 'folder', '자료실 폴더 목록 · 이름을 쓰면 그 폴더', { enAliases: ['folders'] }),
  def('파일', 'browse', 'file', '자료실에서 파일 찾기 (파일 낱말)', { enAliases: ['files'] }),
  // '노트 목록'은 줄 전체가 그 글자일 때만 목록이다. 뒤에 글이 더 있으면 제목이 '목록 …'인 새 노트다.
  def('노트목록', 'browse', 'notes', '노트 폴더와 최근 노트 · 폴더 이름을 쓰면 그 폴더', { exactOnly: ['노트 목록'] }),
  def('열기', 'browse', 'open', '노트 읽기 (열기 제목)'),
  // 2.4 습관
  def('근력', 'life', 'gym', '근력 운동 한 날로 표시 (어제 근력)', { datePrefix: true }),
  def('음주', 'life', 'drink', '음주 적기 (음주 조금 · 적당히 · 많이)', { datePrefix: true }),
  def('달리기', 'life', 'run', '달리기 km 적기 (달리기 5.2)', { datePrefix: true }),
  def('식사', 'life', 'meal', '식사 적기 (식사 점심, 다음 줄에 영양 표)', { datePrefix: true }),
  def('습관', 'life', 'habits', '이번 주 습관 모습', { args: 'none' }),
  // 2.5 알림
  def('알림', 'alert', 'alarm', '한 번 알림 (알림 15:00 전화하기) · 내용 없이 쓰면 예약된 알림'),
  def('알림설정', 'alert', 'alarms', '알림 종류마다 켜기·끄기와 시각', { forms: ['알림 설정'] }),
  // '약속'은 흔한 낱말이라 줄 전체가 그 글자일 때만 명령이다(`약속 잡기`는 명령 없는 글).
  def('약속', 'alert', 'promises', '기한이 지난 약속 보기', { args: 'none' }),
  // 2.6 고치기(답장으로만)
  def('추가', 'edit', 'add', '답장으로: 그 기록 끝에 붙이기', { replyOnly: true }),
  def('수정', 'edit', 'edit', '답장으로: 그 기록을 통째로 바꾸기', { replyOnly: true }),
  def('삭제', 'edit', 'delete', '답장으로: 그 기록을 휴지통으로', { replyOnly: true }),
]);

/** 이름이 바뀐 명령(요청 #5413): 목록·도움말에는 없고, 치면 저장하지 않고 새 이름을 알려 준다(records.mjs '옛명령'). */
export const RENAMED = frz({ 일지: '오늘한일', 메모: '잊지말기' });
const OLD = frz({ name: '옛명령', args: 'any', datePrefix: false });
const BY_NAME = new Map(COMMANDS.map((c) => [c.name, c]));
const BY_EN = new Map();
for (const c of COMMANDS) for (const e of [c.en, ...c.enAliases]) BY_EN.set(e, c);
for (const [en, old] of [['log', '일지'], ['memo', '메모']]) BY_EN.set(en, frz({ ...OLD, old }));

/** 텔레그램 setMyCommands에 넣을 목록(영문 이름 + 한글 설명). 답장 전용 명령은 뺀다. */
export function botCommandList() {
  return COMMANDS.filter((c) => !c.replyOnly).map((c) => ({ command: c.en, description: `${c.name} — ${c.help}`.slice(0, 256) }));
}

/** `명령` 답에 쓰는 글(일반 글자). */
export function helpText() {
  const title = { write: '쓰기', read: '읽기', browse: '둘러보기', life: '습관', alert: '알림', edit: '고치기(봇 답장에 답장으로)' };
  const out = ['첫 줄에 명령, 둘째 줄부터 내용을 씁니다.'];
  let group = '';
  for (const c of COMMANDS) {
    if (c.group !== group) { group = c.group; out.push('', `[${title[group]}]`); }
    out.push(`${c.name} — ${c.help}`);
  }
  out.push('', '[할 일 알림·목록이 온 뒤에]', '옮기기·끝내기 — 명령 없이 다음주 월요일로 · 2번 금요일로 · 1번 끝냄');
  return out.join('\n');
}

// ───────── 글자 다듬기 ─────────

const SPACE = '[\\s\\u00a0\\u3000]';
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const clean = (s) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u200b-\u200d\u2060\ufeff]/g, '');
const tidy = (s) => String(s ?? '').replace(/[\u00a0\u3000]/g, ' ').trim();
const trimBlankLines = (s) => String(s ?? '').replace(/^(?:[ \t\u00a0\u3000]*\n)+/, '').replace(/\s+$/, '');

function formRe(form) {
  return new RegExp(`^${form.trim().split(/\s+/).map(reEsc).join(`${SPACE}+`)}(?=${SPACE}|$)`);
}

// 긴 모양부터 본다('노트목록'이 '노트'보다 먼저, '알림 설정'이 '알림'보다 먼저).
const FORMS = [];
for (const c of COMMANDS) {
  for (const f of c.forms) FORMS.push({ c, f, re: formRe(f), exact: false });
  for (const f of c.exactOnly) FORMS.push({ c, f, re: formRe(f), exact: true });
}
for (const old of Object.keys(RENAMED)) FORMS.push({ c: frz({ ...OLD, old }), f: old, re: formRe(old), exact: false });
FORMS.sort((a, b) => b.f.replace(/\s/g, '').length - a.f.replace(/\s/g, '').length || b.f.length - a.f.length);

function emptyCmd(raw) {
  return { name: null, title: '', body: '', raw, messageId: null, replyTo: null, forwarded: null, files: [], date: null, prefix: '' };
}

function matchCommand(line, slash, userForms) {
  for (const it of [...userForms, ...FORMS]) {
    const m = it.re.exec(line);
    if (!m) continue;
    const rest = tidy(line.slice(m[0].length));
    if (it.exact && rest) continue;
    if (it.c.args === 'none' && rest) continue;
    return { c: it.c, rest };
  }
  if (slash) {
    const m = /^([A-Za-z][A-Za-z0-9_]{0,31})(?:@[A-Za-z0-9_]+)?(?=[\s\u00a0\u3000]|$)/.exec(line);
    const c = m && BY_EN.get(m[1].toLowerCase());
    if (c) {
      const rest = tidy(line.slice(m[0].length));
      if (c.args === 'none' && rest) return null;
      return { c, rest };
    }
  }
  return null;
}

/**
 * 메시지 글 → cmd(build.md 3절 모양). 명령이 아니면 name이 null.
 * - 첫 줄만 명령으로 본다. 명령 낱말 뒤에는 띄어쓰기나 줄 끝이 와야 한다('노트북 샀다'는 명령이 아님).
 * - 영문 별칭은 앞에 '/'가 있을 때만(`/note`, `/note@봇이름`).
 * - opts.aliases = { 내가 정한 낱말: 표준 이름 }. 모르는 표준 이름은 버린다.
 * - opts.forwarded가 참이면 늘 명령이 아니다(전달된 글 속 낱말을 실행하지 않는다, 설계 B4).
 * - messageId·replyTo·forwarded·files·date는 core가 채운다. prefix는 명령 앞에 쓴 날짜 글자(`어제 근력`의 '어제').
 */
export function parseMessage(text, opts = {}) {
  const raw = typeof text === 'string' ? text : '';
  const cmd = emptyCmd(raw);
  const src = clean(raw);
  const none = () => { cmd.body = trimBlankLines(src); return cmd; };
  if (!src.trim() || opts.forwarded) return none();

  const nl = src.indexOf('\n');
  let line = tidy(nl < 0 ? src : src.slice(0, nl));
  const body = nl < 0 ? '' : trimBlankLines(src.slice(nl + 1));
  if (!line) return none();

  const slash = line.startsWith('/');
  if (slash) line = line.slice(1);
  if (!line || /^[\s\u00a0\u3000]/.test(line)) return none();

  const userForms = [];
  for (const [alias, target] of Object.entries(opts.aliases || {})) {
    const c = BY_NAME.get(target);
    const f = tidy(alias).replace(/^\//, '');
    if (c && f) userForms.push({ c, f, re: formRe(f), exact: false });
  }
  userForms.sort((a, b) => b.f.length - a.f.length);

  let hit = matchCommand(line, slash, userForms);
  let prefix = '';
  if (!hit && !slash) {
    // 앞 날짜 + 습관 명령: `어제 근력`, `12/23 달리기 5`
    const w = parseWhen(line, opts.now ?? Date.now());
    if (w.date && !w.time && !w.unknown && w.rest) {
      const h = matchCommand(w.rest, false, userForms);
      if (h && h.c.datePrefix) { hit = h; prefix = tidy(line.slice(0, line.length - w.rest.length)); }
    }
  }
  if (!hit) return none();

  cmd.name = hit.c.name;
  cmd.title = hit.rest;
  cmd.body = body;
  cmd.prefix = prefix;
  if (hit.c.old) cmd.old = hit.c.old;
  return cmd;
}

// ───────── 날짜·시각 (한국 시간) ─────────

const KST = 9 * 3600 * 1000;
const DAY = 24 * 3600 * 1000;
const p2 = (n) => String(n).padStart(2, '0');

function toMs(now) {
  const ms = now instanceof Date ? now.getTime() : typeof now === 'number' ? now : Date.parse(now);
  if (!Number.isFinite(ms)) throw new TypeError('now가 올바른 시각이 아닙니다');
  return ms;
}

/** 지금의 한국 날짜·시각. */
function kstNow(now) {
  const d = new Date(toMs(now) + KST);
  return {
    y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), dow: d.getUTCDay(),
    date: `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`,
    time: `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`,
  };
}

function ymd(y, m, d) {
  if (!(y >= 1970 && y <= 2999 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null; // 2/30 같은 없는 날
  return `${y}-${p2(m)}-${p2(d)}`;
}

function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + n * DAY);
  return `${t.getUTCFullYear()}-${p2(t.getUTCMonth() + 1)}-${p2(t.getUTCDate())}`;
}

const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
/** 해 없는 날짜가 '방금 지난 날'인가: 지난해의 그날이 오늘에서 이 날수 안. 앱의 글 속 날짜(app/when-in-text.mjs JUST_PAST)와 같은 수. */
export const JUST_PAST_DAYS = 60;
const justPast = (prev, today) => !!prev && daysBetween(prev, today) <= JUST_PAST_DAYS;

// 날짜·시각 낱말 뒤: 붙는 말(쯤·경·까지·에·부터) 다음에 띄어쓰기나 끝.
const TAIL = '(?:쯤|경)?(?:까지|에는|에|부터)?(?=[\\s\\u00a0\\u3000]|$)';
const REL = { 오늘: 0, 내일: 1, 모레: 2, 어제: -1 };
const DOW = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };

const RE_REL = new RegExp(`^(오늘|내일|모레|어제)${TAIL}`);
const RE_DOW_LONG = new RegExp(`^([월화수목금토일])(?:요일|욜)${TAIL}`);
// '다음주 월요일' = 월요일에 시작하는 다음 주 묶음의 그 요일. 요일을 다 쓴 것만(한 글자는 낱말일 수 있다). '지난주'는 받지 않는다.
const WEEKS = { 이번: 0, 다음: 1, 담: 1, 다다음: 2 };
const RE_WEEK_DOW = new RegExp(`^(이번|다다음|다음|담)\\s*주\\s*([월화수목금토일])(?:요일|욜)${TAIL}`);
/** 오늘이 든 주(월~일)의 월요일에서 n주 뒤 월요일. */
const mondayOf = (today, n = 0) => addDays(today.date, 7 * n - ((today.dow + 6) % 7));
const RE_DOW_ONE = /^([월화수목금토일])(?=[\s\u00a0\u3000]|$)/;
const RE_YMD = new RegExp(`^(\\d{4})([-/.])(\\d{1,2})\\2(\\d{1,2})\\.?${TAIL}`);
const RE_MD = new RegExp(`^(\\d{1,2})[/.](\\d{1,2})\\.?${TAIL}`);
const RE_KO = new RegExp(`^(?:(\\d{4})년\\s*)?(\\d{1,2})월\\s*(\\d{1,2})일${TAIL}`);
// 날짜처럼 생겼지만 이 모듈이 뜻을 정하지 않는 말 → unknown
const RE_FUZZY = [
  /^(글피|그글피|그제|그저께|엊그제|그끄저께)(?=[\s\u00a0\u3000]|$|[가-힣])/,
  /^(다음|담|이번|지난|저번|다다음)\s*(주|달|해)(?=[\s\u00a0\u3000]|$|에|까지|부터|중|안|말|초)/,
  /^(주말|월말|월초|연말|연초|내년|작년|올해|내달|다음날|이튿날)(?=[\s\u00a0\u3000]|$|에|까지)/,
  /^\d+\s*(일|주|주일|달|개월|년|시간|분)\s*(뒤|후|전|있다가|이따)/,
  /^\d{1,2}일(?=[\s\u00a0\u3000]|$|까지|에)/, // 날만(달 없음)
  /^\d{1,2}월(?=[\s\u00a0\u3000]|$|까지|에|\s*(초|말|중순))/, // 달만
  /^\d{1,4}[/.]\d{1,4}(?:[/.]\d{1,4})?\.?(?=[\s\u00a0\u3000]|$|까지|에|부터)/, // 13/45, 2/30
  /^\d{4}-\d{1,2}-\d{1,2}(?=[\s\u00a0\u3000]|$)/,
  /^\d{1,2}월\s*\d{1,2}일/, // 13월 40일
];

/** s 맨 앞의 날짜. {date, len} | {bad:true} | null */
function takeDate(s, today, opts, { oneChar = true } = {}) {
  let m;
  if ((m = RE_REL.exec(s))) return { date: addDays(today.date, REL[m[1]]), len: m[0].length };
  if ((m = RE_WEEK_DOW.exec(s))) return { date: addDays(mondayOf(today, WEEKS[m[1]]), (DOW[m[2]] + 6) % 7), len: m[0].length };
  if ((m = RE_DOW_LONG.exec(s)) || (oneChar && (m = RE_DOW_ONE.exec(s)))) {
    // 다가오는 그 요일. 오늘과 같은 요일이면 다음 주(오늘은 '오늘'로 쓴다).
    const diff = (DOW[m[1]] - today.dow + 7) % 7 || 7;
    return { date: addDays(today.date, diff), len: m[0].length };
  }
  if ((m = RE_YMD.exec(s))) {
    const date = ymd(+m[1], +m[3], +m[4]);
    return date ? { date, len: m[0].length } : { bad: true };
  }
  m = RE_KO.exec(s);
  if (m && m[1]) {
    const date = ymd(+m[1], +m[2], +m[3]);
    return date ? { date, len: m[0].length } : { bad: true };
  }
  const md = m ? [+m[2], +m[3], m[0].length] : (m = RE_MD.exec(s)) ? [+m[1], +m[2], m[0].length] : null;
  if (md) {
    let date = ymd(today.y, md[0], md[1]);
    if (opts.prefer === 'past') {
      // 지난 기록을 볼 때(`하루 12/30`): 오늘보다 뒤면 지난해의 그 날.
      if (!date || date > today.date) date = ymd(today.y - 1, md[0], md[1]) || date;
    } else if (date && date > today.date && justPast(ymd(today.y - 1, md[0], md[1]), today.date)) {
      // 해가 바뀐 직후: 1월 초에 쓴 12/30은 며칠 전(지난해)의 그날이다. 올해 12월로 잡으면 1년 뒤가 된다 — 지난해로 두고 past로 알린다.
      date = ymd(today.y - 1, md[0], md[1]);
    } else if (!date || daysBetween(date, today.date) > 180) {
      // 해 넘김: 여섯 달 넘게 지난 날짜는 다음 해로 본다(12월에 1/5 → 다음 해 1월 5일).
      // 그보다 가까운 지난 날짜는 올해로 두고 past로 알린다.
      const next = ymd(today.y + 1, md[0], md[1]);
      if (!date) date = md[0] === 2 && md[1] === 29 ? next : null; // 올해 없는 2/29만 다음 해를 본다
      else if (next) date = next;
    }
    return date ? { date, len: md[2] } : { bad: true };
  }
  for (const re of RE_FUZZY) if (re.test(s)) return { bad: true };
  return null;
}

const MER_AM = new Set(['오전', '아침', '새벽']);
const RE_T = /^(?:(오전|오후|아침|저녁|낮|밤|새벽)\s*)?(?:(\d{1,2}):(\d{2})|(\d{1,2})시(?:\s*(반|(\d{1,2})분))?)/;
const RE_NOON = new RegExp(`^정오${TAIL}`);
const RE_TAIL = new RegExp(`^${TAIL}`);
const RE_SEP = /^\s*[~\-–—〜∼]\s*/;
const RE_TIMEISH = /^(?:(?:오전|오후|아침|저녁|낮|밤|새벽)\s*\d|\d{1,2}:\d{1,2}(?=[\s\u00a0\u3000]|$|[~\-])|\d{1,2}시(?=[\s\u00a0\u3000]|$|반|\s*\d{1,2}분|[~\-]|쯤|경|에|까지|부터))/;

/** 한 시각 읽기. {min, mer, len} | {bad:true} | null. mer를 안 썼으면 inherit(앞 시각의 오전·오후)을 쓴다. */
function readTime(s, inherit) {
  const m = RE_T.exec(s);
  if (!m) return null;
  const colon = m[2] !== undefined;
  let h = +(colon ? m[2] : m[4]);
  const mi = colon ? +m[3] : m[5] === '반' ? 30 : m[6] !== undefined ? +m[6] : 0;
  const mer = m[1] || inherit || '';
  if (h > 23 || mi > 59) return { bad: true };
  if (mer) {
    if (MER_AM.has(mer)) {
      if (h > 12) return { bad: true };
      if (h === 12) { if (mer !== '오전') return { bad: true }; h = 0; }
    } else if (h < 12) h += 12;
    else if (h === 12 && mer === '밤') return { bad: true }; // 밤 12시는 날짜가 넘어가 뜻이 갈린다
  } else if (!colon && h >= 1 && h <= 6) {
    h += 12; // 오전·오후 없는 '2시'~'6시'는 오후로 읽는다(업무 시간). 새벽이면 '오전 2시'나 '02:00'으로 쓴다.
  }
  return { min: h * 60 + mi, mer: m[1] || '', len: m[0].length };
}

const hhmm = (min) => `${p2(Math.floor(min / 60))}:${p2(min % 60)}`;

/** s 맨 앞의 시각(범위 포함). {time, endTime, len} | {bad:true} | null */
function takeTime(s) {
  let m = RE_NOON.exec(s);
  if (m) return { time: '12:00', endTime: null, len: m[0].length };
  const a = readTime(s);
  if (!a) return RE_TIMEISH.test(s) ? { bad: true } : null;
  if (a.bad) return a;
  let rest = s.slice(a.len);
  const sep = RE_SEP.exec(rest);
  if (sep) {
    const after = rest.slice(sep[0].length);
    let b = readTime(after, a.mer);
    if (b && b.bad) return b;
    if (b) {
      // 오전·오후를 물려받았는데 끝이 시작보다 이르면 오후로 넘긴다(오전 11시~1시 → 13:00).
      if (!b.mer && a.mer && b.min <= a.min && b.min < 720) b = { ...b, min: b.min + 720 };
      const t = RE_TAIL.exec(after.slice(b.len));
      if (!t) return { bad: true };
      return { time: hhmm(a.min), endTime: hhmm(b.min), len: a.len + sep[0].length + b.len + t[0].length };
    }
  }
  const t = RE_TAIL.exec(rest);
  if (!t) return null; // '2시간' 같은 말은 시각이 아니다
  return { time: hhmm(a.min), endTime: null, len: a.len + t[0].length };
}

/**
 * 글 맨 앞의 날짜·시각 읽기(한국 시간). 글 가운데·끝의 날짜는 읽지 않는다.
 * @returns {{date:string|null,time:string|null,endTime:string|null,rest:string,past:boolean,unknown:boolean}}
 *  date 'YYYY-MM-DD', time·endTime 'HH:MM', rest = 날짜·시각을 뺀 나머지.
 *  unknown = 날짜·시각처럼 생겼는데 못 알아들음(13/45, 다음주, 25:00, 날짜 둘) → 만들지 말고 되물을 것. 이때 rest는 원래 글.
 *  past = 지난 날짜·시각 → 확인할 것.
 * opts.prefer 'past' = 해 없는 날짜를 지난 쪽으로(지난 기록 보기용).
 */
export function parseWhen(text, now, opts = {}) {
  const today = kstNow(now ?? Date.now());
  const whole = tidy(clean(text));
  let s = whole;
  let date = null, time = null, endTime = null, unknown = false;
  for (let i = 0; i < 2 && !unknown; i += 1) {
    let r = date ? null : takeDate(s, today, opts);
    if (r) {
      if (r.bad) { unknown = true; break; }
      date = r.date; s = s.slice(r.len).trimStart();
      continue;
    }
    r = time ? null : takeTime(s);
    if (!r) break;
    if (r.bad) { unknown = true; break; }
    time = r.time; endTime = r.endTime; s = s.slice(r.len).trimStart();
  }
  if (!unknown && (date || time)) {
    // 날짜나 시각이 또 나오면 어느 쪽인지 고르지 않는다(한 글자 요일은 보통 낱말일 수 있어 뺀다).
    if (date && takeDate(s, today, opts, { oneChar: false })) unknown = true;
    else if (time && takeTime(s)) unknown = true;
  }
  if (unknown) return { date: null, time: null, endTime: null, rest: whole, past: false, unknown: true };
  let past = false;
  if (date) past = date < today.date || (date === today.date && !!time && time < today.time);
  else if (time) past = time < today.time;
  return { date, time, endTime, rest: s, past, unknown: false };
}

/**
 * `할일` 뒤 글 풀기. 날짜를 안 쓰면 오늘. time은 알림 시각(구글 할 일에는 날짜만 간다).
 * @returns {{title,date,time,dateGiven,past,unknown,empty}}
 */
export function parseTask(text, now) {
  const today = kstNow(now ?? Date.now());
  const w = parseWhen(text, now);
  return {
    title: w.rest, date: w.unknown ? null : w.date || today.date, time: w.time, dateGiven: !!w.date,
    past: w.past, unknown: w.unknown, empty: !w.rest,
  };
}

/**
 * `일정` 뒤 글 풀기. `@` 뒤는 장소(띄어 쓴 뒤의 @만, 줄 끝까지). 끝 시각을 안 쓰면 1시간.
 * 시각만 쓰면 오늘, 시각이 없으면 하루 종일, 날짜도 시각도 없으면 date가 null(되물을 것).
 * @returns {{title,date,time,endDate,endTime,allDay,location,dateGiven,past,unknown,empty}}
 */
export function parseEvent(text, now) {
  const today = kstNow(now ?? Date.now());
  let src = tidy(clean(text).split('\n')[0]);
  let location = '';
  const at = /(?:^|[\s\u00a0\u3000])@[\s\u00a0\u3000]*(\S.*)?$/.exec(src);
  if (at) { location = tidy(at[1] || ''); src = tidy(src.slice(0, at.index)); }
  const w = parseWhen(src, now);
  const out = {
    title: w.rest, date: null, time: null, endDate: null, endTime: null, allDay: false, location,
    dateGiven: !!w.date, past: w.past, unknown: w.unknown, empty: !w.rest,
  };
  if (w.unknown) return out;
  out.date = w.date || (w.time ? today.date : null);
  if (!w.time) { out.allDay = !!out.date; out.endDate = out.date; return out; }
  out.time = w.time;
  const start = +w.time.slice(0, 2) * 60 + +w.time.slice(3);
  let end = w.endTime ? +w.endTime.slice(0, 2) * 60 + +w.endTime.slice(3) : start + 60;
  let endDate = out.date;
  if (end <= start) end += 1440; // 자정을 넘기는 일정
  if (end >= 1440) { end -= 1440; endDate = addDays(out.date, 1); }
  out.endTime = hhmm(end);
  out.endDate = endDate;
  return out;
}

// ───────── 할 일을 말로 옮기기·끝내기 ─────────
// 봇이 보낸 할 일 알림·목록 뒤에 치는 짧은 글(`다음주 월요일로` · `2번 금요일로` · `1번 끝냄`). 어느 할 일인지는 core·google이 정한다.

const WORD_MAX = 40; // 이보다 긴 글은 붙여 온 글로 보고 읽지 않는다
const RE_NUMS = /^(\d{1,2}(?:\s*번)?(?:\s*(?:[,·、]|하고|이랑|랑|과|와)\s*\d{1,2}(?:\s*번)?|\s+\d{1,2}\s*번)*)(?:(?<=번)(?:을|를|은|는|만|도)?\s*|\s+)(?=\S)/;
const RE_THAT = /^(?:이거|이것|그거|그것|저거)(?:을|를|은|는|만)?\s+/;
const RE_TO = /^(.+?)(?:으로|로)(?:\s*(?:날짜\s*)?(?:(?:옮겨|미뤄|바꿔|변경해|연기해|늦춰|당겨|해)(?:\s*(?:줘|줘요|줘라|주세요|놔|둬))?(?:요)?|옮기기|옮김|미루기|미룸|바꾸기|변경|연기))?$/;
const RE_DONE = /^(?:끝|끝냄|끝냈어|끝냈음|끝났어|끝났음|끝내기|완료|완료했어|완료함)(?:요)?$/;
const RE_WEEK = /^(이번|다다음|다음|담)\s*주$/;
const RE_LATER = /^(?:(\d{1,3})\s*(일|주|주일)|(하루|이틀|사흘|나흘|닷새|일주일|보름))\s*(?:뒤|후)$/;
const LATER = { 하루: 1, 이틀: 2, 사흘: 3, 나흘: 4, 닷새: 5, 일주일: 7, 보름: 15 };
// 글 전체가 날짜 말인데 뜻을 정하지 않는 것 → 되묻는다. 여기에 없는 글은 옮기기가 아니다.
const RE_DATE_ONLY = /^(?:글피|그글피|주말|(?:이번|다음|담)\s*(?:주말|달|해)|내달|월말|월초|연말|연초|내년|\d{1,2}\s*일|\d{1,2}\s*월(?:\s*\d{1,2}\s*일)?|\d{1,4}[/.]\d{1,2}(?:[/.]\d{1,2})?\.?|\d{4}-\d{1,2}-\d{1,2}|\d+\s*(?:일|주|주일|달|개월|년|시간|분)\s*(?:뒤|후))$/;

/** 날짜 말 하나(글 전체) → {date,past} | {week: 그 주 월요일} | {bad:'date'|'time'} | null(날짜 말이 아님) */
function onlyDate(s, now) {
  const today = kstNow(now);
  let m = RE_WEEK.exec(s);
  if (m) return { week: mondayOf(today, WEEKS[m[1]]) };
  if ((m = RE_LATER.exec(s))) {
    const n = m[3] ? LATER[m[3]] : +m[1] * (m[2] === '일' ? 1 : 7);
    return n >= 1 && n <= 365 ? { date: addDays(today.date, n) } : { bad: 'date' };
  }
  if (/^[월화수목금토일]$/.test(s)) return null; // '일로'·'수로'는 보통 낱말이다
  const w = parseWhen(s, now);
  if (w.unknown) return RE_DATE_ONLY.test(s) ? { bad: 'date' } : null;
  if (!w.date || w.rest) return null;
  return w.time ? { bad: 'time' } : { date: w.date, past: w.past };
}

/**
 * 할 일을 옮기거나 끝내라는 짧은 글인가. 날짜(또는 끝냄)와 번호 말고 다른 낱말이 있으면 null(제목이 있는 글은 지금처럼 다룬다).
 * @returns {null|{op:'move'|'done',numbers:number[]|null,all:boolean,date:string|null,past:boolean,week:string|null,bad:string|null}}
 *  numbers = 쓴 번호(없으면 null), all = '다·모두', week = 요일 없이 주만 쓴 것(그 주 월요일), bad = 날짜 말이지만 못 알아들음.
 */
export function parseTaskWord(text, now) {
  const at = now ?? Date.now();
  const src = clean(text).trim();
  if (!src || src.length > WORD_MAX || src.includes('\n')) return null;
  const line = tidy(src).replace(/[\s.!~]+$/, '').replace(RE_THAT, '');
  const read = (s, numbers, all) => {
    const base = { op: 'move', numbers, all, date: null, past: false, week: null, bad: null };
    if (RE_DONE.test(s)) return { ...base, op: 'done' };
    const m = RE_TO.exec(s);
    const d = m && onlyDate(tidy(m[1]), at);
    return d ? { ...base, ...d } : null;
  };
  const plain = read(line, null, false);
  if (plain) return plain;
  let m = RE_NUMS.exec(line);
  if (m) return read(line.slice(m[0].length), [...new Set(m[1].match(/\d+/g).map(Number))], false);
  m = /^(?:다|모두|전부)\s*/.exec(line);
  return m ? read(line.slice(m[0].length), null, true) : null;
}

// ───────── 습관 ─────────

const DRINK = { 조금: 1, 적당히: 2, 적당: 2, 많이: 3 };
const DRINK_NAME = { 1: '조금', 2: '적당히', 3: '많이' };
const MEALS = new Set(['아침', '점심', '저녁', '간식']);

/**
 * 습관 명령 풀기. input은 parseMessage가 준 cmd 또는 메시지 글.
 * @returns {{habit,date,dateGiven,past,future,level,levelNo,km,meal,note,body,error}}
 *  error: null | 'not_habit' | 'date'(못 알아들은 날짜) | 'level'(음주 단계 없음·모름) | 'km' | 'meal'
 *  future = 아직 오지 않은 날(저장 전에 거절하거나 확인할 것). 걷기는 받지 않는다(자동 값).
 */
export function parseHabit(input, now) {
  const cmd = typeof input === 'string' ? parseMessage(input, { now }) : input || {};
  const today = kstNow(now ?? Date.now());
  const out = {
    habit: null, date: today.date, dateGiven: false, past: false, future: false,
    level: null, levelNo: null, km: null, meal: null, note: '', body: cmd.body || '', error: null,
  };
  const c = BY_NAME.get(cmd.name);
  if (!c || !c.datePrefix) { out.error = 'not_habit'; return out; }
  out.habit = c.name;
  let rest = tidy(cmd.title);
  if (cmd.prefix) {
    const w = parseWhen(cmd.prefix, now);
    if (w.unknown || !w.date || w.rest) { out.error = 'date'; return out; }
    out.date = w.date; out.dateGiven = true;
  } else if (rest) {
    // 명령 뒤에 날짜를 쓴 것도 받는다(`근력 어제`). 달리기는 5.2 같은 수가 날짜로 읽히지 않게 낱말·요일만.
    const m = /^(오늘|내일|모레|어제|[월화수목금토일](?:요일|욜))(?=[\s\u00a0\u3000]|$)/.exec(rest);
    if (m) {
      const w = parseWhen(m[0], now);
      out.date = w.date; out.dateGiven = true; rest = rest.slice(m[0].length).trim();
    }
  }
  out.past = out.date < today.date;
  out.future = out.date > today.date;
  const [first = '', ...more] = rest.split(/\s+/).filter(Boolean);
  if (c.name === '음주') {
    const no = DRINK[first];
    if (!no) { out.error = 'level'; out.note = rest; return out; }
    out.levelNo = no; out.level = DRINK_NAME[no]; out.note = more.join(' ');
  } else if (c.name === '달리기') {
    const m = /^(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:km|킬로미터|킬로|키로|k)?$/i.exec(first + (/^(km|킬로미터|킬로|키로|k)$/i.test(more[0] || '') ? more.shift() : ''));
    const km = m ? Number(m[1].replace(',', '.')) : NaN;
    if (!(km > 0 && km <= 200)) { out.error = 'km'; out.note = rest; return out; }
    out.km = km; out.note = more.join(' ');
  } else if (c.name === '식사') {
    if (!MEALS.has(first)) { out.error = 'meal'; out.note = rest; return out; }
    out.meal = first; out.note = more.join(' ');
  } else {
    out.note = rest;
  }
  return out;
}

// ───────── 이름 맞추기 ─────────

const NAME_TAIL = /(노동조합|노조|지부)$/;

function normName(s) {
  return String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\s\u00a0\u3000·ㆍ.,\-_'"“”‘’()[\]{}<>〈〉《》「」/]/g, '');
}

function stripTail(n) {
  let cur = n;
  for (;;) {
    const next = cur.replace(NAME_TAIL, '');
    if (next === cur || !next) return cur;
    cur = next;
  }
}

function bigrams(s) {
  const out = new Map();
  for (let i = 0; i < s.length - 1; i += 1) { const k = s.slice(i, i + 2); out.set(k, (out.get(k) || 0) + 1); }
  return out;
}

function dice(a, b) {
  if (a.length < 2 || b.length < 2) return 0;
  const A = bigrams(a), B = bigrams(b);
  let hit = 0;
  for (const [k, n] of A) hit += Math.min(n, B.get(k) || 0);
  return (2 * hit) / (a.length - 1 + b.length - 1);
}

/**
 * 입력한 이름을 후보(글자 또는 {name, …})와 맞춘다. 짐작으로 하나를 고르지 않는다.
 * @returns {{kind:'exact'|'many'|'none', how:string|null, exact:any, many:any[], none:boolean, near:any[]}}
 *  exact = 글자가 같음(how 'same') · 띄어쓰기·대소문자만 다름('spacing') · '노조/노동조합/지부' 꼬리만 다름('tail') 이 꼭 하나.
 *  many  = 위에서 여럿이 걸렸거나, 일부만 맞는 후보가 있음(how 'partial' — 하나여도 many, 단추로 확인).
 *  none  = 없음. near는 가까운 이름 6개까지(보여 주기만, 만들지 않는다).
 */
export function matchName(input, candidates) {
  const list = Array.isArray(candidates) ? candidates : [];
  const nameOf = (c) => (typeof c === 'string' ? c : c && typeof c.name === 'string' ? c.name : '');
  const result = (kind, how, items, near = []) => ({
    kind, how, exact: kind === 'exact' ? items[0] : null, many: kind === 'many' ? items : [], none: kind === 'none', near,
  });
  const raw = tidy(input);
  const n = normName(raw);
  if (!n) return result('none', null, []);
  const rows = list.map((c) => ({ c, raw: tidy(nameOf(c)), n: normName(nameOf(c)) })).filter((r) => r.n);
  for (const r of rows) r.t = stripTail(r.n);
  const t = stripTail(n);
  const steps = [
    ['same', (r) => r.raw === raw],
    ['spacing', (r) => r.n === n],
    ['tail', (r) => r.t === t],
  ];
  for (const [how, fn] of steps) {
    const hit = rows.filter(fn);
    if (hit.length === 1) return result('exact', how, [hit[0].c]);
    if (hit.length > 1) return result('many', how, hit.map((r) => r.c));
  }
  const part = rows.filter((r) => r.t.includes(t) || r.n.includes(n) || (r.t.length >= 2 && t.includes(r.t)));
  if (part.length) {
    part.sort((a, b) => Number(b.t.startsWith(t)) - Number(a.t.startsWith(t)) || a.t.length - b.t.length);
    return result('many', 'partial', part.map((r) => r.c));
  }
  const near = rows.map((r) => ({ r, s: dice(t, r.t) })).filter((x) => x.s >= 0.4)
    .sort((a, b) => b.s - a.s).slice(0, 6).map((x) => x.r.c);
  return result('none', null, [], near);
}

// ───────── 긴 글 나누기 ─────────

/**
 * 텔레그램 한 메시지 길이(4,096자)에 맞게 나눈다. 빈 줄 → 줄 끝 → 띄어쓰기 순으로 끊을 곳을 찾고,
 * 없으면 글자 수로 끊되 한 글자(이모지)를 둘로 가르지 않는다. 빈 조각은 내지 않는다.
 * 조각을 이으면 (조각 사이 공백 말고는) 원래 글이다.
 */
export function splitText(text, limit = 4096) {
  const max = Math.max(2, Math.floor(limit) || 4096);
  let s = String(text ?? '');
  const out = [];
  const push = (part) => { if (part.trim()) out.push(part.replace(/\s+$/, '')); };
  while (s.length > max) {
    const win = s.slice(0, max + 1);
    const floor = Math.floor(max / 2);
    let cut = win.lastIndexOf('\n\n');
    if (cut < floor) cut = win.lastIndexOf('\n');
    if (cut < floor) cut = Math.max(win.lastIndexOf(' '), win.lastIndexOf('\t'));
    if (cut < floor) {
      cut = max;
      const code = s.charCodeAt(cut - 1);
      if (code >= 0xd800 && code <= 0xdbff) cut -= 1; // 대리 쌍 앞쪽에서 끊지 않는다
    }
    push(s.slice(0, cut));
    s = s.slice(cut).replace(/^\s+/, '');
  }
  push(s);
  return out;
}
