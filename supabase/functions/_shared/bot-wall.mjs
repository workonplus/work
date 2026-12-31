// 글 대신 온 '확인 안내 쪽' 판정 한 곳. 원 사이트가 글 대신 '사람인지 확인 중'·'자바스크립트를 켜라'·'쿠키 동의' 화면을 200으로 주면
// 그 글자가 기사 본문·제목으로 저장되던 것을 막는다. 순수 함수(네트워크·DB·DOM 없음).
// - 서버(가져오기): headerWall(응답 머리말) · pageWall(HTML). 앱과 서버(이미 저장된 글): savedWall · isWallTitle(글자만 남아 있음).
// - 여기서는 알아보기만 한다. 확인을 풀거나 돌아가는 요청은 하지 않는다(정직한 이름 그대로 한 번 읽고, 막히면 '못 가져옴'으로 남긴다).
// - 이런 확인을 다룬 진짜 기사를 막지 않게 신호 하나로 정하지 않는다: 실제 태그·스크립트에 있는 표시(글 속에 적힌 코드는 보지 않음) + 짧은 쪽,
//   또는 서로 다른 안내 문장이 글의 대부분인 짧은 글일 때만. 기사 메타(article:published_time 등)가 있는 쪽은 글자만으로 판정하지 않는다.
// 앱 파일(app/bot-wall.mjs·url-title.mjs)과 서버 사본(supabase/functions/_shared/)은 바이트까지 같다(tests/bot-wall.test.mjs).
import {isWallTitle, plainTitle as plain} from './url-title.mjs'; // 제목 판정은 목록(첫 화면)도 쓰는 가벼운 파일에

export {isWallTitle};
export const WALL_MAX_CHARS = 3000; // 보이는 글자가 이보다 많은 쪽은 확인 안내 쪽이 아니다(Anubis 안내가 약 1,300자)
const BARE_CHARS = 600;             // 글이 거의 없는 쪽
const WALL_SHARE = 0.6;             // 안내 문장이 글에서 차지하는 몫

const len = s => [...s].length;

const TITLE_WEAK = /^(?:just a moment|one moment, please\.*|please wait\.*|verify(?:ing)? (?:that )?you are (?:a )?human\.*|human verification|robot check|are you a robot\??|security check(?: required)?|access to this page has been denied\.?)$/i;
const TITLE_CONSENT = /^before you continue(?: to (?:google(?: search)?|youtube))?$/i;

// 안내 문장(소문자 비교 없이 /i). 한 문장에 하나라도 맞으면 그 문장은 안내 문장이다.
const BOT_LINES = [
  /making sure you're not a bot/i, /administrator of this website has set up anubis/i, /this can and does cause downtime for the websites/i,
  /\banubis (?:is a compromise|uses a proof-of-work|requires the use of modern javascript)/i, /at individual scales the additional load is ignorable/i,
  /^ultimately, this is a (?:hack|placeholder solution)/i, /^please disable jshelter/i, /^protected by anubis/i, /^mascot design by/i,
  /enable javascript to get past this challenge/i, /^why am i seeing this\?$/i,
  /^just a moment\.\.\.$/i, /^checking your browser before accessing(?: [\w.-]+\.[a-z]{2,})?\.*$/i, /^(?:please )?enable javascript and cookies to continue\.?$/i, /^this process is automatic\.?$/i,
  /needs to review the security of your connection/i, /^checking if the site connection is secure\.?$/i, /^performing security verification\.?$/i,
  /^(?:ddos protection|performance (?:&|and) security) by cloudflare\.?$/i, /^(?:cloudflare )?ray id:/i, /^(?:please )?verify(?:ing)? (?:that )?you are (?:a )?human\b.{0,60}$/i,
  /^(?:please )?complete the security check\b.{0,60}$/i, /^(?:please )?(?:prove|confirm) (?:that )?you(?:'re| are) (?:a )?(?:human|not a (?:ro)?bot)\.?$/i, /^i'm not a robot$/i,
  /unusual traffic from your computer network/i, /request unsuccessful\. incapsula incident/i, /^press (?:&|and) hold to confirm\b/i,
  /^로봇이 아닙니다\.?$/, /^(?:귀하가 )?사람인지 확인(?:하는 중(?:입니다)?|하십시오|해 주세요)[.…]*$/, /연결의 보안을 (?:검토|확인)해야 합니다[.…]*$/,
];
const JS_LINES = [
  /(?:please |must |need to )(?:enable|turn on|activate) javascript/i, /^(?:enable|turn on) javascript/i, /javascript (?:is|has been) (?:disabled|not available|not enabled|required|turned off)/i,
  /(?:requires|without) javascript/i, /(?:switch|upgrade) to a supported browser/i,
  /자바\s*스크립트를?\s*(?:활성화|사용|허용|켜|지원하지)/, /javascript\s*(?:를|을)\s*(?:활성화|사용|허용|켜|지원하지)/i,
];
// 글에서 안내 문장이 차지하는 몫과 서로 다른 안내 문장 수.
function share(text, lines) {
  const hit = new Set();
  let all = 0, on = 0;
  for (const part of String(text ?? '').split(/\n+|(?<=[.!?…])\s+/)) {
    const t = plain(part), n = len(t);
    if (!n) continue;
    all += n;
    const i = lines.findIndex(re => re.test(t));
    if (i >= 0) { on += n; hit.add(i); }
  }
  return {all, kinds: hit.size, part: all ? on / all : 0};
}
// 서로 다른 안내 문장이 두 가지 이상이고 글의 대부분일 때만(문장 하나로는 판정하지 않는다 — 진짜 짧은 글일 수 있다).
const mostly = s => s.all > 0 && s.all <= WALL_MAX_CHARS && s.part >= WALL_SHARE && s.kinds >= 2;

// 이미 저장된 글(제목·본문 글자만 남아 있어 구조를 볼 수 없다) → 'bot' | null. 가장 엄격하게: 사람 확인 안내 문장 두 가지 이상, 또는 안내 제목 + 안내 문장이
// 글의 대부분일 때만. 자바스크립트를 말하는 문장은 근거로 쓰지 않는다. 사람이 쓰거나 넣은 글은 부르는 쪽이 넘기지 않는다.
export function savedWall({title = '', body = ''} = {}) {
  const text = String(body ?? '');
  if (!text.trim() || len(text) > WALL_MAX_CHARS) return null;
  const bot = share(text, BOT_LINES);
  return mostly(bot) || (isWallTitle(title) && bot.kinds >= 1 && bot.part >= WALL_SHARE) ? 'bot' : null;
}
// 저장된 본문 블록(p·h·quote 글자)으로 같은 판정.
export const blocksWall = (blocks, title = '') => savedWall({title, body: (Array.isArray(blocks) ? blocks : [])
  .map(b => (b && b.t !== 'img' && typeof b.text === 'string' ? b.text : '')).filter(Boolean).join('\n')});

// 공용 본문 줄(blocks·state·reason·rule) → 화면이 볼 줄. 예전에 안내 쪽을 본문으로 저장한 줄은 '못 읽은 글'로 본다(서버 줄은 그대로, 사람이 넣은 본문은 보지 않음).
export function seenBody(row) {
  const wall = row && row.state !== 'failed' && row.rule !== 'manual@1' ? blocksWall(row.blocks) : null;
  return wall ? {...row, state: 'failed', blocks: [], reason: 'bot_check'} : row;
}

// 응답 머리말: 사이트가 스스로 '확인 화면'이라고 밝힌 것(Cloudflare·AWS WAF). headers: Headers 또는 get(name)이 있는 것.
export function headerWall(headers) {
  const h = name => String(headers?.get?.(name) ?? '').trim().toLowerCase();
  return h('cf-mitigated') === 'challenge' || /^(?:challenge|captcha)$/.test(h('x-amzn-waf-action'));
}

// ---- HTML ----
const ENT = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'", hellip: '...'};
const entities = s => s.replace(/&#(x?)([0-9a-f]{1,6});/gi, (m, x, n) => { const c = parseInt(n, x ? 16 : 10); return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : ' '; })
  .replace(/&([a-z]{2,6});/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
const textOf = html => entities(html.replace(/<\/?(?:p|div|li|ul|ol|h[1-6]|br|hr|section|main|article|header|footer|summary|details|center|tr|td|title|form)\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, ' '))
  .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
// 쪽을 실제 태그 · 실행되는 스크립트 글 · 보이는 글 · noscript 글로 나눈다. 데이터 스크립트(JSON) 안의 글은 태그로 보지 않는다.
function partsOf(html) {
  const clean = html.replace(/<!--[\s\S]*?-->/g, ' ');
  let code = '', noscript = '';
  const bare = clean.replace(/(<script\b[^>]*>)([\s\S]*?)<\/script\s*>/gi, (m, tag, body) => { if (!/\btype\s*=\s*["']?application\/(?:ld\+)?json/i.test(tag)) code += body + '\n'; return tag; });
  const title = textOf(/<title\b[^>]*>([\s\S]{0,600}?)<\/title\s*>/i.exec(bare)?.[1] ?? '');
  const tags = (bare.match(/<(?:script|iframe|form|div|input|img|link|span|main|section)\b[^>]*>/gi) ?? []).join('\n');
  const text = textOf(bare.replace(/<title\b[\s\S]*?<\/title\s*>/gi, ' ').replace(/<noscript\b[^>]*>([\s\S]*?)<\/noscript\s*>/gi, (m, t) => { noscript += textOf(t) + '\n'; return ' '; })
    .replace(/<(style|template|svg)\b[\s\S]*?<\/\1\s*>/gi, ' '));
  const root = /<(div|main)\b[^>]*\bid\s*=\s*["']?(?:root|app|__next|__nuxt|react-root)\b[^>]*>\s*<\/\1\s*>/i.test(bare); // 스크립트가 채울 빈 자리
  return {title, tags, code, text, noscript, root, article: /<meta\b[^>]*(?:article:published_time|content\s*=\s*["']article["'])/i.test(bare) || /"articleBody"\s*:/.test(clean)};
}
// 확인 쪽 자체의 표시. Cloudflare가 보통 쪽에도 넣는 측정 스크립트(…/scripts/jsd/…)는 아니다.
const CF_PATH = /challenge-platform\/h\/[^\s"'<>]*/gi;
const cfPath = s => (s.match(CF_PATH) ?? []).some(p => !/\/scripts\/jsd\//.test(p));
const MARKS = [
  p => /\bid\s*=\s*["']?anubis_[a-z_]+/i.test(p.tags) || /\/\.within\.website\/x\/cmd\/anubis\//i.test(p.tags),
  p => /\bid\s*=\s*["']?(?:cf-chl-|challenge-error-text\b)/i.test(p.tags) || /_cf_chl_opt\b/.test(p.code) || cfPath(p.tags) || cfPath(p.code),
  p => /\bslowAES\b|document\.cookie\s*=\s*["']__test=/.test(p.code) || (/\bsrc\s*=\s*["']?\/(?:aes|cupid)\.js\b/i.test(p.tags) && len(p.text) < BARE_CHARS),
  p => /sucuri_cloudproxy_js|\bgokuProps\s*=/.test(p.code),
  p => /\bid\s*=\s*["']?(?:sec-if-cpt-container|px-captcha)\b/i.test(p.tags) || /captcha-delivery\.com\//i.test(p.tags + p.code),
  p => /_Incapsula_Resource/i.test(p.tags) && (len(p.text) < 40 || /incapsula incident/i.test(p.text)),
];
const WIDGET = /\bclass\s*=\s*["'][^"']*\b(?:g-recaptcha|h-captcha|cf-turnstile)\b|(?:google\.com|recaptcha\.net)\/recaptcha\/|\bhcaptcha\.com\/|challenges\.cloudflare\.com\/turnstile/i;
const CONSENT_HOST = /^(?:consent|guce)\./i;

// 읽은 쪽 → 'bot'(사람 확인) · 'consent'(쿠키·개인정보 동의 화면) · 'js'(자바스크립트를 켜라는 빈 껍데기) · null(글 쪽으로 봄).
export function pageWall(html, url = '') {
  if (typeof html !== 'string' || !html || /<(?:rss|feed|rdf:RDF)\b/i.test(html.slice(0, 2000))) return null;
  let host = '';
  try { host = new URL(url).hostname; } catch { /* 주소를 모르면 보지 않는다 */ }
  if (CONSENT_HOST.test(host)) return 'consent';
  const p = partsOf(html), n = len(p.text);
  if (n > WALL_MAX_CHARS) return null;
  if (MARKS.some(m => m(p))) return 'bot';
  if (p.article) return null;
  const title = plain(p.title), bot = share(p.text, BOT_LINES);
  if (TITLE_CONSENT.test(title)) return 'consent';
  if (isWallTitle(title) && (n < 40 || bot.part >= 0.25)) return 'bot';
  if (mostly(bot)) return 'bot';
  if (n < BARE_CHARS && bot.part >= 0.3 && (TITLE_WEAK.test(title) || WIDGET.test(p.tags))) return 'bot';
  if ((p.root && mostly(share(p.text, JS_LINES))) || ((n === 0 || (p.root && n < 40)) && share(p.noscript, JS_LINES).kinds >= 1)) return 'js';
  return null;
}
