// 텔레그램 봇 기능 'capture' — 바로 넣기(설계 docs/design/tg-bot-commands.md 2.4절): 기사 링크 · 현장 사진 · 전달한 글.
// 약속은 docs/design/tg-bot-build.md 3절. 이 파일은 그 기능 PR만 채운다.
//
// 지키는 것(보안 검토 6·8·12번)
// - 고르기 전에는 아무것도 저장하지 않는다(도구·파일 받기 0번). 고른 뒤에만 기존 도구(web2_*)와 tgb_reading_add를 부른다.
// - 고르기 전 글·파일 번호는 '기다리는 답'(reply.expect → 주인만 보는 표 app_tg_bot_expect) 한 곳에만, 처음 받은 때부터 10분만 둔다.
//   단추 자료에는 싣지 않는다(단추 표는 더 오래 남는다). 단추에는 고른 곳과 묶음 표시(뜻 없는 값)만 있다.
// - 전달한 글·사진 설명·링크 뒤 글·제목은 '자료'다. 그 안의 명령 낱말·부탁·링크를 실행하지 않는다(B4).
//   고르는 낱말은 사용자가 직접 친 글에서만 읽는다. 전달된 글, 답장으로 가리킨 글(replyTo)·인용은 읽지 않는다.
// - 전달한 글의 링크도 고른 뒤에만([저장한 글]) 저장한다. 주소는 core가 따로 뽑아 준 cmd.links에서만 받아 주소 검사를 거친다.
// - 링크는 앱의 저장과 같은 길(저장한 글 줄 하나)만 쓴다. 서버가 그 주소를 열어 읽지 않는다 — 원문은 저장한 글 화면이 열릴 때 기존 길이 채운다.
// - 다른 기능(할 일 'google.*', 식물 'life.plantPhoto')에는 동작 이름으로만 넘긴다. 그 기능 파일을 불러오지 않는다.
// - AI 호출 없음. 로그를 남기지 않는다(본문·이름·파일 이름).
//
// 주소 검사(https만·안쪽 주소 거절·추적 꼬리 떼기)는 뉴스 저장과 같은 규칙 파일을 그대로 쓴다(복사 없음). DB 함수가 한 번 더 본다.
import { openArticleUrl, cleanArticleUrl } from '../../news-url.ts';
import { openPath } from '../open-path.mjs';

export const CAPTURE_LIMITS = Object.freeze({
  memo: 4000,        // 저장한 글 메모(app_memos 본문 상한)
  links: 5,          // 한 메시지에서 저장하는 링크 수
  items: 10,         // 전달한 글 한 묶음
  chars: 12000,      // 전달한 글 한 묶음 글자 합
  photos: 10,        // 사진 한 묶음
  holdMs: 600000,    // 고르기 전 묶음을 맡아 두는 시간(처음 받은 때부터 10분)
  org: 4000,         // 조직 기록 글
  update: 20000,     // 빠른 메모 글
  note: 100000,      // 노트 본문
  title: 80,
  taskNotes: 8000,
});
const L = CAPTURE_LIMITS;
const PICK = 'capture.pick';
export const TASK_ACTION = 'google.taskAdd';
export const PLANT_ACTION = 'life.plantPhoto';

// ---- 작은 계산 ---------------------------------------------------------------------------------------------------------
const str = (v) => (typeof v === 'string' ? v : '');
// 보이지 않는 제어 글자를 지운다(줄바꿈·탭은 둠). DB 입력 검사가 거절하지 않게.
const clean = (v) => str(v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b\ufeff]/g, '');
const cut = (v, max) => { const a = [...v]; return a.length > max ? a.slice(0, max).join('') : v; };
const oneLine = (v, max) => cut(clean(v).replace(/\s+/g, ' ').trim(), max).trim();
const firstLine = (v) => clean(v).split('\n').map((l) => l.trim()).find(Boolean) || '';
// 사용자가 이 메시지에 직접 쓴 글만(답장으로 가리킨 글 cmd.replyTo는 읽지 않는다).
const textOf = (cmd) => clean(str(cmd?.raw) || [str(cmd?.title), str(cmd?.body)].filter(Boolean).join('\n')).trim();
const toMs = (v) => {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number' && Number.isFinite(v)) return v < 1e12 ? v * 1000 : v;
  const t = Date.parse(str(v));
  return Number.isFinite(t) ? t : null;
};
const two = (n) => String(n).padStart(2, '0');
/** 한국 시간 'MM/DD HH:MM'. 모르면 ''. */
export function kstStamp(v) {
  const ms = toMs(v);
  if (ms === null) return '';
  const d = new Date(ms + 9 * 3600000);
  return `${two(d.getUTCMonth() + 1)}/${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}
const nowMs = (ctx) => toMs(typeof ctx?.now === 'function' ? ctx.now() : null) ?? Date.now();
const newBundle = () => globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 10);
const appUrl = (ctx, path) => { try { return typeof ctx?.appUrl === 'function' ? ctx.appUrl(path) : null; } catch { return null; } };
const inputsOf = (data) => (Array.isArray(data?.inputs) ? data.inputs : data?.input ? [data.input] : []).filter((c) => c && typeof c === 'object');
const num = (n) => n.toLocaleString('en-US');

// 도구 실패 → 사용자 글. 저장됐는지 모르는 것(UNKNOWN)을 성공으로 말하지 않는다.
const FAIL = Object.freeze({
  LOCKED: '잠겨 있어서 넣지 못했어요.',
  CHANGED: '그사이 다른 곳에서 바뀌어 넣지 못했어요.',
  AMBIGUOUS: '같은 이름이 여럿이에요. 정확한 이름으로 다시 써 주세요.',
  NOT_FOUND: '그 이름을 찾지 못했어요.',
  RATE_LIMITED: '잠시 뒤에 다시 해 주세요(짧은 시간에 너무 많이 넣었어요).',
  NOT_ALLOWED: '이 연결로는 할 수 없어요.',
  AREA_OFF: '이 연결로는 할 수 없어요.',
  NOT_READY: '아직 준비 중인 기능이에요.',
  BAD_INPUT: '이 글은 넣을 수 없어요.',
  URL_REFUSED: '이 주소는 저장할 수 없어요.',
  UNKNOWN: '확인 못 했어요. 저장됐는지 모르니 앱에서 확인해 주세요.',
});
const failText = (code) => FAIL[code] || '넣지 못했어요.';

// ---- 기사 링크 ---------------------------------------------------------------------------------------------------------
const LINK = /^https?:\/\/\S+$/i;
/** 받은 주소 → 검사하고 정리한 주소 또는 null(http는 https로, 안쪽 주소·추적 꼬리 규칙은 news-url.ts 그대로). */
const safeLink = (raw) => {
  const u = openArticleUrl(str(raw).replace(/^http:\/\//i, 'https://'));
  const c = u ? cleanArticleUrl(u.href) : null;
  return c && openArticleUrl(c) ? c : null;
};
/** 글 → {urls:[정리한 주소], memo, refused:수, long:메모가 잘렸나} 또는 null(링크로 시작하지 않음). */
export function readLinks(raw) {
  const text = clean(raw).trim();
  const tokens = text.split(/\s+/).filter(Boolean);
  if (!tokens.length || !LINK.test(tokens[0])) return null;
  // 모든 낱말이 주소면 여러 링크(메모 없음), 아니면 첫 주소 + 뒤 글 = 메모(글자로만 붙는다).
  const all = tokens.every((t) => LINK.test(t));
  const given = all ? tokens.slice(0, L.links) : [tokens[0]];
  const urls = [];
  let refused = all && tokens.length > L.links ? tokens.length - L.links : 0;
  for (const t of given) {
    const c = safeLink(t);
    if (c) { if (!urls.includes(c)) urls.push(c); } else refused += 1;
  }
  const rest = all ? '' : text.slice(text.indexOf(tokens[0]) + tokens[0].length).trim();
  return { urls, memo: cut(rest, L.memo), refused, long: [...rest].length > L.memo };
}
const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./i, ''); } catch { return ''; } };

// 기사로 보이지 않는 주소: 채널 홍보·SNS·영상 사이트, 사이트 첫 화면, 구독·후원 화면, 그림 파일.
const NOT_ARTICLE_HOST = /(^|\.)(t\.me|telegram\.(me|org)|facebook\.com|fb\.(com|me|watch)|instagram\.com|threads\.(net|com)|twitter\.com|x\.com|youtube\.com|youtu\.be|tiktok\.com|band\.us|open\.kakao\.com|pf\.kakao\.com|linktr\.ee|discord\.(gg|com)|whatsapp\.com)$/i;
const NOT_ARTICLE_PATH = /^\/(subscribe|subscription|donate|membership|join|login|signup)\/?$|\.(jpe?g|png|gif|webp|svg)$/i;
const looksArticle = (url) => {
  const u = new URL(url);
  return !NOT_ARTICLE_HOST.test(u.hostname) && !(u.pathname === '/' && !u.search) && !NOT_ARTICLE_PATH.test(u.pathname);
};
// 짧은 주소(줄인 주소): 어디로 가는지 주소만으로는 모른다(서버는 열어 보지 않는다). 홍보 링크가 이 모양으로 기사보다 앞에 오는 글이 많아 뒤 순위로 둔다.
// 이름이 알려진 곳(앱 share-intake-model.mjs의 목록 포함)이거나, 짧은 도메인 뒤에 글자·숫자가 뒤섞인 토막 하나뿐인 주소. 빼지 않고 차례만 뒤로 하므로 잘못 봐도 저장은 된다.
const SHORT_HOST = /^(bit\.ly|han\.gl|me2\.do|url\.kr|buly\.kr|vo\.la|naver\.me|kko\.to|lrl\.kr|tinyurl\.com|t\.ly|c11\.kr|zrr\.kr|abit\.ly|goo\.gl|forms\.gle|t\.co|is\.gd|v\.gd|ow\.ly|buff\.ly|dlvr\.it|ift\.tt|lnkd\.in|rb\.gy|cutt\.ly|tiny\.cc|shorturl\.at|s\.id)$/i;
const isShort = (url) => {
  const u = new URL(url), host = u.hostname.replace(/^www\./i, '');
  if (SHORT_HOST.test(host)) return true;
  return /^[a-z0-9-]{1,5}\.[a-z]{2,4}$/i.test(host) && !u.search && /^\/(?=[^/]*[A-Za-z])(?=[^/]*[A-Z0-9])[A-Za-z0-9_-]{3,10}\/?$/.test(u.pathname);
};
/** 전달한 글 하나의 링크들(글에 나온 순서) → { u: 저장할 주소 하나 또는 '', o: 함께 있던 다른 기사 링크 수 }.
 *  규칙: 기사로 보이는 첫 보통 주소 → 없으면 첫 짧은 주소 → 그것도 없으면 저장할 수 있는 첫 링크. (글이 섞인 메시지는 첫 주소만 저장하는 readLinks와 같은 규칙) */
export function pickArticle(links) {
  const urls = [];
  for (const raw of Array.isArray(links) ? links : []) { const c = safeLink(raw); if (c && !urls.includes(c)) urls.push(c); }
  const articles = urls.filter(looksArticle);
  return { u: articles.find((url) => !isShort(url)) || articles[0] || urls[0] || '', o: Math.max(0, articles.length - 1) };
}

// 정리한 주소들을 하나씩 저장한다. names = 서버에 아직 제목이 없을 때 보여 줄 말(주소 → 글자).
async function addReadings(ctx, urls, memoText = '', names = new Map()) {
  const lines = [];
  let record = null, unknown = false, ok = 0;
  for (const url of urls) {
    const out = await ctx.tool('tgb_reading_add', memoText ? { url, memo: memoText } : { url });
    if (!out?.ok) {
      if (out?.code === 'UNKNOWN') unknown = true;
      lines.push(`${names.get(url) || hostOf(url)} · ${out?.code === 'UNKNOWN' ? '확인 못 했어요(저장됐는지 모름)' : out?.code === 'BAD_INPUT' ? FAIL.URL_REFUSED : failText(out?.code)}`);
      continue;
    }
    const d = out.data || {};
    // 제목·사이트 이름은 보여 주는 글자로만 쓴다(자료). 한 줄로 줄여 일반 글자로 답한다.
    const name = oneLine(d.title, 120) || names.get(url) || oneLine(d.site, 120) || hostOf(url);
    ok += 1;
    const memo = memoText ? (d.memo_added === false ? ' · 같은 댓글이 이미 있어요' : d.created === false ? ' · 댓글은 붙였어요' : ' · 댓글 붙임') : '';
    lines.push(d.created === false ? `이미 저장한 글에 있어요 · ${name}${memo}` : `저장한 글에 넣었어요 · ${name}${memo}`);
    if (!record && d.id) record = { kind: 'reading', id: d.id, version: d.version ?? null, title: name, url: appUrl(ctx, openPath('reading', d.id)) };
  }
  return { lines, record, unknown, ok };
}

async function saveLinks(ctx, raw) {
  const got = readLinks(raw);
  if (!got) return { text: '저장할 링크가 없어요. https로 시작하는 주소를 보내 주세요.' };
  if (!got.urls.length) return { text: FAIL.URL_REFUSED };
  const { lines, record, unknown } = await addReadings(ctx, got.urls, got.memo);
  if (got.refused) lines.push(`${got.refused}개는 저장할 수 없는 주소라 넘겼어요.`);
  if (got.long) lines.push(`댓글이 길어 앞 ${num(L.memo)}자만 붙였어요.`);
  // 같은 주소는 새 줄을 만들지 않고 같은 메모도 두 번 붙지 않는다(서버). 그래서 다시 보내도 안전하다.
  if (unknown) lines.push('같은 링크를 다시 보내면 한 번만 저장돼요.');
  const reply = { text: lines.join('\n') };
  if (record && got.urls.length === 1) reply.record = record;
  return reply;
}

// ---- 묶음(전달한 글·사진) ------------------------------------------------------------------------------------------------
// 묶음 s = { k: 'fwd'|'pho', b: 묶음 표시, t0: 처음 받은 때(ms), i: [...], cap?, at?, step?, n?: 넣지 않은 첨부 수 }
//  · 전달한 글 한 칸 { f: 원래 보낸 사람(없으면 ''), t: 원래 시각(ms|null), x: 글, u?: 저장한 글에 넣을 주소 하나, o?: 넣지 않는 다른 기사 링크 수 }
//  · 사진 한 칸은 cmd.files 한 칸 그대로 { fileId, name, mime, size, kind }
// 묶음은 reply.expect 자료에만 싣는다. 앱·기록 표에는 고르기 전까지 아무것도 없다.
const linkPart = ({ u, o }) => (u ? { u, ...(o ? { o } : {}) } : {});
const fwdItem = (cmd) => ({ f: oneLine(cmd?.forwarded?.from, 60), t: toMs(cmd?.forwarded?.at), x: textOf(cmd), ...linkPart(pickArticle(cmd?.links)) });
const fileOf = (f) => ({ fileId: str(f?.fileId), name: str(f?.name), mime: str(f?.mime), size: Number.isFinite(f?.size) ? f.size : null, kind: f?.kind === 'document' ? 'document' : 'photo' });
const isPhoto = (f) => f?.kind === 'photo' || /^image\//i.test(str(f?.mime));
const itemChars = (it) => [...it.x].length + (it.u ? it.u.length : 0);
const fwdChars = (s) => s.i.reduce((n, it) => n + itemChars(it), 0);

/** 전달한 글 묶음 → 기록 본문. 원래 보낸 사람과 시각을 글마다 남긴다. */
export function forwardBody(items) {
  return items.map((it) => {
    const head = `[전달] ${it.f || '이름 숨김'}${it.t ? ' · ' + kstStamp(it.t) : ''}`;
    return it.x ? `${head}\n${it.x}` : head;
  }).join('\n\n');
}
const fwdTitle = (items) => cut(firstLine(items.find((it) => it.x)?.x || ''), L.title).trim() || '전달한 글';

// '메모'는 옛 이름: 화면에는 안 보이지만, 묻는 중에 그렇게 답하면 맡긴 글을 버리지 않게 받는다.
const WORDS = Object.freeze({ '조직': 'org', '노트': 'note', '할일': 'task', '잊지말기': 'memo', '메모': 'memo', '버리기': 'drop', '식물': 'plant', '자료실': 'library', '다른조직': 'org', '저장한글': 'reading', '저장': 'reading' });
/** 사용자가 직접 친 한 줄 → 고른 곳 또는 null. 한 줄이 통째로 그 낱말일 때만. 전달된 글에는 쓰지 않는다. */
export function pickWord(text) {
  const w = firstLine(text).replace(/^\//, '').replace(/\s+/g, '');
  return Object.hasOwn(WORDS, w) ? WORDS[w] : null;
}

// 단추: 고른 곳 + 묶음 표시만. 글·파일 번호·이름은 싣지 않는다.
const btn = (label, s, extra) => ({ label, action: PICK, data: { b: s.b, ...extra } });
// 기다리는 답: 남은 시간만큼만(처음 받은 때부터 10분). ttl은 초.
const holdOf = (ctx, s) => ({ action: PICK, data: { s }, ttl: Math.max(1, Math.ceil((s.t0 + L.holdMs - nowMs(ctx)) / 1000)) });

function askForward(ctx, s, lead = '') {
  const more = s.n ? `\n(첨부 ${s.n}개는 넣지 않아요. 파일은 직접 보내 주세요.)` : '';
  // [저장한 글]은 링크가 있을 때만, 맨 앞. 한 줄에 셋까지(폰에서 글자가 잘리지 않게).
  const places = [...(s.i.some((it) => it.u) ? [['저장한 글', 'reading']] : []), ['조직', 'org'], ['노트', 'note'], ['할 일', 'task'], ['잊지 말기', 'memo'], ['버리기', 'drop']];
  const cells = places.map(([label, to]) => btn(label, s, { to }));
  return {
    text: `${lead ? lead + '\n' : ''}전달한 글 ${s.i.length}개 · 어디에 넣을까요? (10분 안에 고르지 않으면 버려요)${more}\n낱말로 답해도 돼요: ${places.map(([label]) => label).join(' · ')}`,
    buttons: [cells.slice(0, 3), cells.slice(3)],
    expect: holdOf(ctx, s),
  };
}

// 최근에 쓴 조직(2-db의 읽기 도구 tgb_recent_targets → {orgs:[{id,name}]}). 못 읽으면 빈 목록(이름을 직접 쓰게 한다).
async function recentOrgs(ctx) {
  const out = await ctx.tool('tgb_recent_targets', { limit: 6 });
  const rows = out?.ok && Array.isArray(out.data?.orgs) ? out.data.orgs : [];
  return rows.map((r) => ({ id: str(r?.id), name: oneLine(r?.name, 40) })).filter((r) => r.id && r.name).slice(0, 6);
}
const orgRows = (s, orgs) => {
  const rows = [];
  for (let i = 0; i < orgs.length; i += 2) rows.push(orgs.slice(i, i + 2).map((o) => btn(o.name, s, { to: 'org', org: o.id })));
  return rows;
};

async function askOrg(ctx, s, lead = '') {
  const next = { ...s, step: 'org' };
  const orgs = await recentOrgs(ctx);
  return {
    text: `${lead ? lead + '\n' : ''}어느 조직에 넣을까요? ${orgs.length ? '아래에서 고르거나 ' : ''}조직 이름을 써 주세요.`,
    buttons: [...orgRows(next, orgs), [btn('버리기', next, { to: 'drop' })]],
    expect: holdOf(ctx, next),
  };
}

async function askPhotos(ctx, s, lead = '') {
  const orgs = await recentOrgs(ctx);
  const tip = s.i.some((f) => f.kind === 'photo') && !s.tip ? "\n(원본 화질로 남기려면 '파일로 보내기'를 써 주세요.)" : '';
  const next = { ...s, tip: 1, step: undefined };
  return {
    text: `${lead ? lead + '\n' : ''}사진 ${s.i.length}장 · 어디에 넣을까요? (10분 안에 고르지 않으면 버려요)${tip}\n낱말로 답해도 돼요: 조직 · 노트 · 식물 · 자료실 · 버리기`,
    buttons: [
      ...orgRows(next, orgs),
      [btn('다른 조직', next, { to: 'org' }), btn('노트', next, { to: 'note' })],
      [btn('식물', next, { to: 'plant' }), btn('자료실', next, { to: 'library' })],
      [btn('버리기', next, { to: 'drop' })],
    ],
    expect: holdOf(ctx, next),
  };
}
const askAgain = (ctx, s, lead) => (s.step === 'org' ? askOrg(ctx, s, lead) : s.k === 'pho' ? askPhotos(ctx, s, lead) : askForward(ctx, s, lead));

// 묶음에 새 입력을 더한다. → 알릴 말('' 가능)
function addForward(s, cmds) {
  let lead = '';
  for (const cmd of cmds) {
    const it = fwdItem(cmd);
    const files = Array.isArray(cmd.files) ? cmd.files.length : 0;
    if (!it.x && !it.u && !files) continue;
    if (s.i.length >= L.items || fwdChars(s) + itemChars(it) > L.chars) {
      lead = `한 묶음은 ${L.items}개 · ${num(L.chars)}자까지예요. 넘는 글은 묶지 않았어요. 먼저 고른 뒤 다시 전달해 주세요.`;
      continue;
    }
    s.i.push(it);
    if (files) s.n = (s.n || 0) + files;
  }
  return lead;
}
function addPhotos(s, cmds) {
  let lead = '';
  for (const cmd of cmds) {
    const cap = textOf(cmd);
    if (cap) s.cap = cut([s.cap, cap].filter(Boolean).join('\n'), L.org);
    for (const f of (Array.isArray(cmd.files) ? cmd.files : []).map(fileOf)) {
      if (!f.fileId || !isPhoto(f)) continue;
      if (s.i.length >= L.photos) { lead = `한 번에 ${L.photos}장까지예요. 넘는 사진은 묶지 않았어요.`; continue; }
      if (!s.i.some((x) => x.fileId === f.fileId)) s.i.push(f);
    }
    if (!s.at) s.at = toMs(cmd.date);
  }
  return lead;
}

// ---- 다른 기능으로 넘기기(동작 이름으로만) ------------------------------------------------------------------------------
async function findAction(action) {
  try {
    const { FEATURES } = await import('../registry.mjs');
    for (const f of FEATURES) if (f?.actions && Object.hasOwn(f.actions, action) && typeof f.actions[action] === 'function') return f.actions[action];
  } catch { /* 등록부를 못 읽으면 준비 안 됨으로 답한다 */ }
  return null;
}
async function handoff(ctx, deps, action, data) {
  try {
    if (typeof ctx?.act === 'function') return await ctx.act(action, data);
    const fn = await deps.findAction(action);
    return fn ? await fn(ctx, data) : null;
  } catch { return { text: FAIL.UNKNOWN }; }
}
// 사진 저장 함수(7-browse의 files.mjs). 아직 없으면 null → '준비 중'.
async function loadFiles() {
  try { return await import('../files.mjs'); } catch { return null; }
}

// ---- 고른 뒤 실제로 넣기 -------------------------------------------------------------------------------------------------
// 되돌리기는 core의 봇 전용 좁은 길에 맡긴다(설계 2판 10절 2번). 여기서는 무엇을 만들었는지만 돌려준다.
const done = (text, record) => ({ text, expect: null, ...(record ? { record } : {}) });
const passOn = (reply) => (Array.isArray(reply) ? reply : { expect: null, ...reply });

// 전달한 글 → 저장한 글: 글마다 고른 주소 하나씩. 본문은 메모로 넣지 않는다(원문은 저장한 글 화면이 채운다).
async function putReading(ctx, held) {
  const s = { ...held, step: undefined };
  const names = new Map();
  for (const it of s.i) if (it.u && !names.has(it.u)) names.set(it.u, cut(firstLine(it.x.replace(/https?:\/\/\S+/gi, '')), 80));
  if (!names.size) return askForward(ctx, s, '전달한 글에 저장할 수 있는 링크가 없어요. 다른 곳을 골라 주세요.');
  const urls = [...names.keys()];
  const { lines, record, unknown, ok } = await addReadings(ctx, urls, '', names);
  // 하나도 넣지 못한 것이 분명하면 맡은 채 다시 묻는다(같은 링크는 서버가 한 번만 넣으므로 다시 골라도 겹치지 않는다).
  if (!ok && !unknown) return askForward(ctx, s, lines.join('\n'));
  const failed = urls.length - ok;
  if (failed) lines.push(`링크 ${urls.length}개 중 ${ok}개만 넣었어요. 나머지는 다시 전달해 주세요(같은 링크는 한 번만 저장돼요).`);
  const none = s.i.filter((it) => !it.u && it.x).length;
  if (none) lines.push(`링크가 없는 글 ${none}개는 넣지 않았어요.`);
  const more = s.i.reduce((n, it) => n + (it.o || 0), 0);
  if (more) lines.push(`함께 있던 다른 링크 ${more}개는 넣지 않았어요. 넣으려면 그 링크만 보내 주세요.`);
  if (record && urls.length === 1) return done(lines.join('\n'), record);
  const url = ok ? appUrl(ctx, openPath('reading')) : null;
  return { ...done(lines.join('\n')), ...(url ? { buttons: [[{ label: '열기', url }]] } : {}) };
}

async function putForward(ctx, deps, s, to, org) {
  const body = forwardBody(s.i);
  const size = [...body].length;
  const skipped = s.n ? `\n첨부 ${s.n}개는 넣지 않았어요.` : '';
  if (to === 'drop') return done('버렸어요. 저장하지 않았어요.');
  if (to === 'reading') return putReading(ctx, s);
  if (to === 'note') {
    if (size > L.note) return askForward(ctx, s, '노트에 넣기에도 너무 길어요.');
    const title = fwdTitle(s.i);
    const out = await ctx.tool('web2_note_create', { title, body });
    if (!out?.ok) return out?.code === 'UNKNOWN' ? done(FAIL.UNKNOWN) : askForward(ctx, s, failText(out?.code));
    const d = out.data || {};
    return done(`노트 만들었어요 · ${title}${skipped}`, { kind: 'note', id: d.id, version: d.version, title, url: appUrl(ctx, openPath('note', d.id)) });
  }
  if (to === 'memo') {
    if (size > L.update) return askForward(ctx, s, '잊지 말기에 넣기에는 너무 길어요. 노트를 골라 주세요.');
    const out = await ctx.tool('web2_update_create', { body });
    if (!out?.ok) return out?.code === 'UNKNOWN' ? done(FAIL.UNKNOWN) : askForward(ctx, s, failText(out?.code));
    const d = out.data || {};
    return done(`잊지 말기에 넣었어요 · 전달한 글 ${s.i.length}개${skipped}`, { kind: 'update', id: d.id, version: d.version, title: fwdTitle(s.i), url: appUrl(ctx, openPath('update', d.id)) });
  }
  if (to === 'task') {
    // 할 일은 구글이 원본이다. 여기서 만들지 않고 그 기능의 동작에 제목·설명 글자만 넘긴다.
    const reply = await handoff(ctx, deps, TASK_ACTION, { title: cut(fwdTitle(s.i), 200), notes: cut(body, L.taskNotes), source: 'forward' });
    if (!reply) return askForward(ctx, s, '할 일 넣기는 아직 준비 중이에요. 다른 곳을 골라 주세요.');
    return passOn(reply);
  }
  if (to === 'org') {
    if (size > L.org) return askForward(ctx, s, `조직 기록은 ${num(L.org)}자까지예요. 노트를 골라 주세요.`);
    if (!org) return askOrg(ctx, s);
    const out = await ctx.tool('web2_org_record_add', { organization: org, text: body });
    if (!out?.ok) return out?.code === 'UNKNOWN' ? done(FAIL.UNKNOWN) : askOrg(ctx, s, failText(out?.code));
    const d = out.data || {};
    return done(`조직 기록 만들었어요 · 전달한 글 ${s.i.length}개${skipped}`, { kind: 'org_record', id: d.id, version: d.version, title: '조직 기록', url: appUrl(ctx, openPath('org_record', d.id, { org })) });
  }
  return askForward(ctx, s);
}

const photoTitle = (s) => cut(firstLine(s.cap || ''), L.title).trim() || `현장 사진 ${kstStamp(s.at)}`.trim();
const failedPart = (r) => (r?.failed ? ` · ${r.failed}장은 못 올렸어요` : '');

async function putPhotos(ctx, deps, s, to, org) {
  if (to === 'drop') return done('버렸어요. 저장하지 않았어요.');
  if (to === 'plant') {
    const reply = await handoff(ctx, deps, PLANT_ACTION, { files: s.i, caption: s.cap || '', at: s.at ? new Date(s.at).toISOString() : null });
    if (!reply) return askPhotos(ctx, s, '식물에 넣기는 아직 준비 중이에요. 다른 곳을 골라 주세요.');
    return passOn(reply);
  }
  if (to === 'org' && !org) return askOrg(ctx, s);
  if (!['library', 'note', 'org'].includes(to)) return askPhotos(ctx, s);
  const files = await deps.files();
  if (!files || typeof files.saveMany !== 'function') return askPhotos(ctx, s, '사진 저장은 아직 준비 중이에요.');

  if (to === 'library') {
    const title = s.i.length === 1 && s.cap ? photoTitle(s) : null;
    const r = await files.saveMany(ctx, s.i, (file) => files.saveToLibrary(ctx, { file, folderId: null, title }));
    return done(`${r?.text || (r?.ok ? `자료실에 ${r.ok}장 올렸어요` : '올리지 못했어요')}${s.cap && !title ? '\n사진 설명은 자료실에는 넣지 않았어요.' : ''}`);
  }
  if (to === 'note') {
    const title = photoTitle(s);
    const made = await ctx.tool('web2_note_create', s.cap ? { title, body: s.cap } : { title });
    if (!made?.ok) return made?.code === 'UNKNOWN' ? done(FAIL.UNKNOWN) : askPhotos(ctx, s, failText(made?.code));
    const d = made.data || {};
    let version = d.version;
    const r = await files.saveMany(ctx, s.i, async (file) => {
      const out = await files.attachToRecord(ctx, { kind: 'note', id: d.id, baseVersion: version, file });
      if (out?.ok && out.version) version = out.version;
      return out;
    });
    const ok = r?.ok || 0;
    const text = ok ? `노트 만들었어요 · ${title} · 사진 ${ok}장${failedPart(r)}` : `노트는 만들었지만 사진은 붙이지 못했어요 · ${title}`;
    return done(text, { kind: 'note', id: d.id, version, title, url: appUrl(ctx, openPath('note', d.id)) });
  }
  // 조직: 조직 기록에는 첨부 칸이 없다(사실). 사진은 자료실에 올리고, 기록 글 끝에 사진 이름을 적는다.
  const r = await files.saveMany(ctx, s.i, (file) => files.saveToLibrary(ctx, { file, folderId: null, title: null }));
  const names = (r?.done || []).filter((x) => x?.result?.ok).map((x) => oneLine(x.result.document?.name || x.result.document?.title, 80)).filter(Boolean);
  const ok = r?.ok || 0;
  if (!ok && !s.cap) return done('사진을 올리지 못해 조직 기록을 만들지 않았어요.');
  const tail = ok ? `사진 ${ok}장(자료실): ${names.join(', ')}` : '';
  const text = cut([s.cap, tail].filter(Boolean).join('\n'), L.org);
  const out = await ctx.tool('web2_org_record_add', { organization: org, text });
  if (!out?.ok) {
    const kept = ok ? `사진 ${ok}장은 자료실에 올렸지만 ` : '';
    return out?.code === 'UNKNOWN' ? done(`${kept}조직 기록은 확인 못 했어요. 앱에서 확인해 주세요.`) : done(`${kept}조직 기록은 만들지 못했어요. ${failText(out?.code)}`);
  }
  const d = out.data || {};
  return done(`조직 기록 만들었어요${ok ? ` · 사진 ${ok}장은 자료실에` : ' · 사진은 못 올렸어요'}${failedPart(r)}`,
    { kind: 'org_record', id: d.id, version: d.version, title: '조직 기록', url: appUrl(ctx, openPath('org_record', d.id, { org })) });
}
const put = (ctx, deps, s, to, org) => (s.k === 'pho' ? putPhotos(ctx, deps, s, to, org) : putForward(ctx, deps, s, to, org));

// 묶음 모양 확인(기다리는 답 자료는 우리 서버가 넣은 것이지만 모양이 틀리면 버린다).
function readBundle(v) {
  if (!v || typeof v !== 'object' || (v.k !== 'fwd' && v.k !== 'pho') || typeof v.b !== 'string' || !Array.isArray(v.i) || !v.i.length) return null;
  const t0 = toMs(v.t0);
  if (t0 === null) return null;
  const step = v.step === 'org' ? { step: 'org' } : {};
  if (v.k === 'fwd') {
    const i = v.i.slice(0, L.items).map((it) => ({ f: oneLine(it?.f, 60), t: toMs(it?.t), x: clean(it?.x), ...linkPart({ u: safeLink(it?.u), o: Number.isInteger(it?.o) && it.o > 0 ? it.o : 0 }) }));
    return { k: 'fwd', b: v.b, t0, i, ...(v.n ? { n: Number(v.n) || 0 } : {}), ...step };
  }
  const i = v.i.slice(0, L.photos).map(fileOf).filter((f) => f.fileId);
  if (!i.length) return null;
  return { k: 'pho', b: v.b, t0, i, cap: cut(clean(v.cap), L.org), at: toMs(v.at), ...(v.tip ? { tip: 1 } : {}), ...step };
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 묶음 종류마다 고를 수 있는 낱말(전달한 글에는 식물·자료실이, 사진에는 할 일·메모·저장한 글이 없다).
const wordFits = (kind, word) => !(kind === 'pho' ? ['task', 'memo', 'reading'] : ['plant', 'library']).includes(word);

export function createFeature(given = {}) {
  const deps = { findAction: given.findAction || findAction, files: given.files ? async () => given.files : loadFiles };

  // 전달한 글이 처음 왔을 때.
  const forward = async (ctx, data) => {
    const cmds = inputsOf(data).filter((c) => c.forwarded);
    const s = { k: 'fwd', b: newBundle(), t0: nowMs(ctx), i: [] };
    const lead = addForward(s, cmds);
    if (!s.i.length) return { text: '전달한 글에 넣을 내용이 없어요.' };
    return askForward(ctx, s, lead);
  };

  // 링크만 보낸 글(또는 `저장 링크`).
  const link = async (ctx, data) => {
    const cmd = inputsOf(data)[0];
    if (!cmd) return { text: '저장할 링크가 없어요.' };
    if (cmd.forwarded) return forward(ctx, data); // 전달된 글 속 링크는 저장하지 않고 묻는다.
    return saveLinks(ctx, textOf(cmd));
  };

  // 사진이 처음 왔을 때.
  const photos = async (ctx, data) => {
    const s = { k: 'pho', b: newBundle(), t0: nowMs(ctx), i: [], cap: '', at: null };
    const lead = addPhotos(s, inputsOf(data));
    if (!s.i.length) return { text: '넣을 사진이 없어요.' };
    if (!s.at) s.at = s.t0;
    return askPhotos(ctx, s, lead);
  };

  // 단추를 눌렀거나(data.to), 묶음이 기다리는 동안 다음 글이 왔을 때(data.input).
  const pick = async (ctx, data) => {
    // 묶음은 기다리는 답 자료에서만 온다: 다음 글이면 data.s, 단추면 core가 꺼내 준 data.held.data.s.
    const s = readBundle(data?.s) || readBundle(data?.held?.data?.s);
    const cmds = inputsOf(data);
    if (!s) {
      // 묶음 없이 새 글만 왔으면 처음 온 것으로 본다. 단추만 왔으면 다시 보내게 한다.
      if (cmds.some((c) => c.forwarded)) return forward(ctx, data);
      if (cmds.some((c) => (c.files || []).some(isPhoto))) return photos(ctx, data);
      return { text: '맡아 둔 것이 없어요(10분이 지났거나 이미 처리했어요). 다시 보내 주세요.' };
    }
    if (data?.b && s.b !== data.b) return { text: '오래된 단추예요. 새로 온 물음에서 골라 주세요.', expect: holdOf(ctx, s) };
    if (nowMs(ctx) - s.t0 > L.holdMs) return done('10분이 지나 버렸어요. 저장하지 않았어요. 다시 보내 주세요.');

    if (cmds.length) {
      const fwd = cmds.filter((c) => c.forwarded), pics = cmds.filter((c) => !c.forwarded && (c.files || []).some(isPhoto));
      // 전달된 글은 무엇이 쓰여 있든 묶음에 더할 뿐이다 — 고르는 낱말로도, 명령으로도 읽지 않는다.
      if (fwd.length) {
        if (s.k !== 'fwd') return forward(ctx, { inputs: fwd });
        const lead = addForward(s, fwd);
        return askForward(ctx, { ...s, step: undefined }, lead);
      }
      if (pics.length) {
        if (s.k !== 'pho') return photos(ctx, { inputs: pics });
        const lead = addPhotos(s, pics);
        return askPhotos(ctx, s, lead);
      }
      const typed = textOf(cmds[0]);
      const word = pickWord(typed);
      if (s.step === 'org' && !word) {
        const name = oneLine(firstLine(typed), 50);
        return name ? put(ctx, deps, s, 'org', name) : askOrg(ctx, s);
      }
      if (!word || !wordFits(s.k, word)) {
        return askAgain(ctx, s, '아직 고르지 않았어요. 방금 쓴 글은 저장하지 않았어요.');
      }
      return put(ctx, deps, s, word, null);
    }

    const to = str(data?.to);
    const org = to === 'org' && UUID.test(str(data?.org)) ? data.org : null;
    return put(ctx, deps, s, to, org);
  };

  return Object.freeze({
    id: 'capture',
    commands: {
      '저장': { help: '링크를 저장한 글에 넣기', run: async (ctx, cmd) => (cmd?.forwarded ? forward(ctx, { input: cmd }) : saveLinks(ctx, clean([str(cmd?.title), str(cmd?.body)].filter(Boolean).join('\n')))) },
    },
    actions: { 'capture.link': link, 'capture.forward': forward, 'capture.photos': photos, [PICK]: pick },
    // 고르기를 기다리는 동안 낱말 하나만 친 글은 명령 이름과 같아도('노트'·'저장') 고른 답이다. core가 명령보다 먼저 묻는다.
    answers: { [PICK]: (cmd, data) => { const word = pickWord(textOf(cmd)); return Boolean(word && !textOf(cmd).includes('\n') && wordFits(data?.s?.k, word)); } },
  });
}

export const feature = createFeature();
