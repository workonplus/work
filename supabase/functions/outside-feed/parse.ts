// outside-feed 읽기 도구(순수 함수, 네트워크 없음): RSS·목록 HTML 해석, 글 본문 글자 뽑기, 문장 나누기, robots.txt 판정.
// 받은 HTML은 글자만 뽑는다(태그·스크립트는 버림). 화면도 글자로만 그린다(설계 6절).
import { allowedUrl, type Kind, type OutsideSource } from "../_shared/outside-catalog.ts";
import { isNoiseLine } from "../_shared/outside-tidy.ts";
import { decodeEntities, decodeEntitiesDeep, decodeText } from "../_shared/html-entities.ts";

export const BODY_MAX_CHARS = 60000;      // 글 한 건 본문 상한(설계 3.1)
export const SENTENCE_MAX_CHARS = 500;    // DB 검사와 같음
export const SENTENCE_MAX_COUNT = 3001;   // idx 0~3000
export const TITLE_MAX_CHARS = 500;
export const AUTHOR_MAX_CHARS = 200;
export const URL_MAX_CHARS = 2000;

// 목록에서 찾은 글 수(종류 거르기 전). 0이면 목록을 못 뽑은 것(parse_empty), 1 이상인데 넣을 글이 0이면 '이번엔 해당 글 없음'(no_match).
export type ListStats = { candidates: number };
// title은 목록 칸의 첫 줄(종류 판정용 머리말 포함 — 꼬리표 떼기는 저장 직전 _shared/outside-tidy.ts가 한다). subtitle은 목록 칸 둘째 줄(부제, 없으면 null).
// contentHtml: 피드 본문 칸(content:encoded) 원래 HTML — 공용 추출기가 문단·사진 블록을 뽑는 재료(저장하지 않음). photos: 텔레그램 글 사진 주소(https만).
export type ListItem = { url: string; title: string; subtitle?: string | null; kind: Kind; published_at: string | null; author: string | null; summary: string | null; content: string | null; contentHtml?: string | null; photos?: string[]; category?: string | null };
export const CONTENT_HTML_MAX = 400000;

// ---- 글자 다듬기 ----------------------------------------------------------------------------------------------------

// 글자 풀기(엔티티)는 공용 한 곳 _shared/html-entities.ts(S52-38). decodeEntities(한 번)는 주소·속성값용, decodeText는 글자 칸용
// (두 번 감싼 표기 끝까지 + '&' 빠진 'quot;' 되살리기). 예전 이름으로 부르는 곳을 위해 여기서도 내보낸다.
export { decodeEntities, decodeText };
// 제어 문자를 빈칸으로, 빈칸 여러 개를 하나로.
export function oneLine(s: string): string {
  // deno-lint-ignore no-control-regex
  return s.replace(/[\u0000-\u001f\u007f-\u009f​﻿]/g, " ").replace(/\s+/g, " ").trim();
}
export function cut(s: string, max: number): string {
  const chars = [...s];
  return chars.length <= max ? s : chars.slice(0, max).join("");
}
const len = (s: string) => [...s].length;

// 글자 모양 태그(줄 안에서 글자만 꾸미는 태그)는 빈칸 없이 걷는다(S61-37 NEWS-원문표기깨짐2). 브라우저도 '<span>13</span><span>일</span>'을 '13일'로 그린다.
// 한글 문서를 붙여 넣은 누리집(공공운수노조 보도자료 등)은 글자 덩어리마다 <span>·<font>로 쪼개 보내서, 예전처럼 모든 태그를 빈칸으로 바꾸면
// '13 일'·'잠정합의했습니다 .'처럼 빈칸이 끼고, 태그로 쪼개진 '&middot'+';'도 풀리지 않았다. 칸을 나누는 나머지 태그(td·img·input 등)만 빈칸으로 둔다.
// 'o:p' 같은 이름공간 태그(워드·한글 문서 붙여넣기)도 글자 모양 태그로 본다.
const INLINE_TAG = /<\/?(?:span|font|b|strong|i|em|u|a|mark|sup|sub|s|strike|del|ins|small|big|abbr|acronym|cite|code|kbd|q|samp|var|tt|dfn|bdi|bdo|label|nobr|wbr|time|data|[a-z][a-z0-9]*:[a-z][a-z0-9-]*)(?=[\s/>])[^>]*>/gi;
// 태그를 글자로: 글자 모양 태그는 빈칸 없이, 나머지 태그는 빈칸 하나로. 줄바꿈 태그는 부르는 쪽이 먼저 바꾼다(htmlToText).
export function stripTags(html: string): string {
  return String(html ?? "").replace(INLINE_TAG, "").replace(/<[^>]*>/g, " ");
}

// 태그를 걷고 글자만. 문단·줄바꿈 태그는 줄바꿈으로 남긴다.
export function htmlToText(html: string): string {
  const t = stripTags(html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg|iframe|object|select|textarea)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(p|div|li|ul|ol|h[1-6]|tr|table|section|article|blockquote|header|footer|nav|aside|dd|dt|figure|figcaption|pre|hr)\b[^>]*>/gi, "\n"));
  return decodeText(t)
    .split("\n")
    // deno-lint-ignore no-control-regex
    .map((l) => l.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f​﻿]/g, " ").replace(/[ \t\r\f\v ]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

// 피드·미리보기에서 온 글자(요약·본문·소개)를 글자만으로: 제목(cleanTitle)과 같은 순서 — 이스케이프 풀기 → 태그 걷기 → 다시 풀기.
// ITF 같은 RSS는 description 안 HTML을 한 번 더 이스케이프해 보내서, 풀기 없이 태그만 걷으면 '<span …>'·'&nbsp;'가 글자로 남는다(11/04 사용자 캡처).
// 제목·요약·본문·텔레그램 미리보기가 모두 이 함수 하나를 쓴다. 문단 줄바꿈은 htmlToText가 남긴다.
export function feedText(raw: string): string {
  return htmlToText(decodeEntitiesDeep(raw));
}

// ---- 날짜 ----------------------------------------------------------------------------------------------------------

// RSS 날짜(RFC 822·ISO). 미래(하루 넘게)·너무 옛날(1990 전)이면 null.
// 시간대가 없는 날짜('2026-11-04 10:00:00' 비마이너 꼴)는 서버 시계(UTC)로 읽으면 한국 매체가 9시간 늦게 읽힌다 → localKst가 true(한국어 매체)면 서울 시간으로 읽는다.
const HAS_ZONE = /(?:Z|[+-]\d{2}:?\d{2}|GMT|UTC|UT|[ECMP][SD]T)$/i;
export function feedDate(raw: string | null, nowMs: number, localKst = false): string | null {
  if (!raw) return null;
  let r = raw.trim();
  if (/\d{1,2}:\d{2}(?::\d{2})?$/.test(r) && !HAS_ZONE.test(r)) r += localKst ? " +09:00" : " Z";
  let t = Date.parse(r);
  if (!Number.isFinite(t) && r !== raw.trim()) t = Date.parse(raw.trim().replace(" ", "T") + (localKst ? "+09:00" : "Z"));
  if (!Number.isFinite(t) || t > nowMs + 86400000 || t < Date.UTC(1990, 0, 1)) return null;
  return new Date(t).toISOString();
}
// 연·월·일 → 서울 자정 ISO. 없는 날짜·미래(하루 넘게)·20년 넘게 옛날이면 null.
function ymdKst(y: number, mo: number, d: number, nowMs: number): string | null {
  const t = Date.UTC(y, mo - 1, d) - 9 * 3600000;
  const back = new Date(t + 9 * 3600000);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  if (t > nowMs + 86400000 || t < nowMs - 20 * 365 * 86400000) return null;
  return new Date(t).toISOString();
}
// 글 페이지 글자에서 처음 나오는 날짜(2026-10-31·2026.10.31·2026/10/31·2026년 10월 31일)를 서울 자정으로.
export function textDate(text: string, nowMs: number): string | null {
  const m = /(20\d{2})\s*(?:[-./]|년)\s*(\d{1,2})\s*(?:[-./]|월)\s*(\d{1,2})(?!\d)/.exec(text);
  return m ? ymdKst(Number(m[1]), Number(m[2]), Number(m[3]), nowMs) : null;
}
// 게시판 날짜 칸이 두 자리 연도('19.03.08'·'19-03-08')일 때. 오탐을 막으려고 줄 전체가 그 날짜(앞에 '작성일' 같은 이름표, 뒤에 시각은 허용)인 줄만 본다.
const SHORT_DATE_LINE = /^(?:(?:작성일자?|등록일자?|게시일|입력일|날짜|일자|date)\s*[:：]?\s*)?(\d{2})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})\.?(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/i;
export function shortDate(text: string, nowMs: number): string | null {
  for (const l of text.split("\n")) {
    const m = SHORT_DATE_LINE.exec(l.trim());
    const d = m ? ymdKst(2000 + Number(m[1]), Number(m[2]), Number(m[3]), nowMs) : null;
    if (d) return d;
  }
  return null;
}
// 이름표가 붙은 날짜('작성일 2019.03.08'·'등록일: 19-03-08'·'Date 2019/3/8')를 글 어디서든. 연도 두 자리도 받는다.
const LABELED_DATE = /(?:작성일자?|등록일자?|게시일|입력일|발행일|날짜|일자|date|posted(?:\s+on)?)\s*[:：]?\s*(\d{4}|\d{2})\s*(?:[-./]|년)\s*(\d{1,2})\s*(?:[-./]|월)\s*(\d{1,2})(?!\d)/i;
export function labeledDate(text: string, nowMs: number): string | null {
  const m = LABELED_DATE.exec(text);
  if (!m) return null;
  return ymdKst(m[1].length === 2 ? 2000 + Number(m[1]) : Number(m[1]), Number(m[2]), Number(m[3]), nowMs);
}
// 줄 가운데 마지막으로 나오는 날짜(글 끝 서명 날짜 '2019년 3월 8일'). 끝에서 tail줄 안만 본다.
function signatureDate(lines: string[], tail: number, nowMs: number): string | null {
  for (const l of lines.slice(-tail).reverse()) {
    const all = [...l.matchAll(/(20\d{2})\s*(?:[-./]|년)\s*(\d{1,2})\s*(?:[-./]|월)\s*(\d{1,2})(?!\d)/g)];
    for (const m of all.reverse()) {
      const d = ymdKst(Number(m[1]), Number(m[2]), Number(m[3]), nowMs);
      if (d) return d;
    }
  }
  return null;
}

// ---- 글 주소·제목 확인 -----------------------------------------------------------------------------------------

// 글 주소를 카탈로그 규칙으로 하나로 맞춘다. 허용 호스트·scheme 밖이거나 DB 검사(http(s), 2000자, 빈칸 없음)에 안 맞으면 null.
export function canonicalUrl(source: OutsideSource, raw: string, base?: string): string | null {
  let abs: string;
  try { abs = new URL(decodeEntities(raw.trim()), base).href; } catch { return null; }
  const u = allowedUrl(source, abs);
  if (!u) return null;
  u.hash = "";
  const out = source.canon ? source.canon(u) : u.href;
  if (!/^https?:\/\/\S+$/.test(out) || out.length > URL_MAX_CHARS || !allowedUrl(source, out)) return null;
  return out;
}
// 제목으로 쓸 수 없는 글자(OUTSIDE-텔레그램미리보기제목 ②④, 11/02): 주소뿐인 줄('http://…', 'www.…', '도메인/경로'),
// 뜻 없는 한 낱말('공지'·'알림'·'제목 없음' 등, 괄호 머리말만인 것 포함). 어느 단체든 이런 제목은 쓰지 않는다.
const URL_ONLY = /^(?:(?:https?:\/\/|www\.)\S+|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/\S*)?)…?$/i;
const EMPTY_WORD = /^[\[(【<〈「]?\s*(?:공지(?:사항)?|알림|안내|성명|논평|보도자료|브리핑|자료|게시물|글|제목\s*없음|무제|notice|untitled|no\s*title)\s*[\])】>〉」]?$/i;
export const NO_TITLE = "제목 없음 · 원문 링크"; // 주소뿐이고 미리보기·글 쪽 제목도 없을 때(짧게)
export function isUrlTitle(t: string | null | undefined): boolean {
  const s = oneLine(t ?? "");
  return !!s && URL_ONLY.test(s);
}
export function isEmptyTitle(t: string | null | undefined): boolean {
  const s = oneLine(t ?? "");
  return !s || EMPTY_WORD.test(s) || s === NO_TITLE;
}
// 제목으로 쓸 만한가(주소·뜻 없는 한 낱말·빈 글자가 아님).
export function usableTitle(t: string | null | undefined): boolean {
  return !isUrlTitle(t) && !isEmptyTitle(t);
}
export function cleanTitle(raw: string): string | null {
  // RSS·Atom(type="html") 제목은 한 번 더 이스케이프돼 오기도 해서 풀고 → 태그 걷고 → 다시 푼다.
  const t = cut(oneLine(decodeText(stripTags(decodeEntitiesDeep(raw)))), TITLE_MAX_CHARS);
  return t ? t : null;
}

// ---- RSS·Atom ------------------------------------------------------------------------------------------------------

function cdata(s: string) {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
}
function tag(block: string, names: string[]): string | null {
  for (const n of names) {
    const re = new RegExp(`<${n.replace(":", "\\:")}(?:\\s[^>]*)?>([\\s\\S]*?)</${n.replace(":", "\\:")}\\s*>`, "i");
    const m = re.exec(block);
    if (m) return cdata(m[1]).trim();
  }
  return null;
}
function atomLink(block: string): string | null {
  const links = [...block.matchAll(/<link\b([^>]*)\/?>/gi)].map((m) => m[1]);
  for (const a of links) {
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(a)?.[1];
    const rel = /\brel\s*=\s*["']([^"']+)["']/i.exec(a)?.[1] ?? "alternate";
    if (href && rel === "alternate") return href;
  }
  return null;
}

function feedCategory(block: string): { category?: string } {
  const names = [...block.matchAll(/<category\b([^>]*?)(?:\/>|>([\s\S]*?)<\/category\s*>)/gi)]
    .map((m) => cut(oneLine(decodeText(stripTags(cdata(m[2] ?? (/\bterm\s*=\s*["']([^"']+)["']/i.exec(m[1])?.[1] ?? ""))))), 40))
    .filter(Boolean).slice(0, 5);
  return names.length ? { category: names.join(" / ") } : {};
}
// 피드 글 목록(최대 limit). 카탈로그 밖 주소·종류 없음(null)·제목 없음은 뺀다.
export function parseFeed(source: OutsideSource, xml: string, nowMs: number, limit = 30, stats?: ListStats): ListItem[] {
  const blocks = [...xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)].map((m) => m[2]);
  const out: ListItem[] = [];
  const seen = new Set<string>();
  for (const b of blocks) {
    if (out.length >= limit) break;
    const title = cleanTitle(tag(b, ["title"]) ?? "");
    const rawLink = tag(b, ["link"]) || atomLink(b) || tag(b, ["guid"]) || "";
    const url = canonicalUrl(source, rawLink);
    if (!title || !url || seen.has(url)) continue;
    if (stats) stats.candidates++;
    const kind = source.kindOf(title, url);
    if (!kind) continue;
    seen.add(url);
    const authorRaw = tag(b, ["dc:creator", "author"]);
    const author = authorRaw ? cut(oneLine(htmlToText(tag(authorRaw, ["name"]) ?? authorRaw)), AUTHOR_MAX_CHARS) || null : null;
    const summaryRaw = tag(b, ["description", "summary"]);
    const contentRaw = tag(b, ["content:encoded", "content"]);
    out.push({
      url, title, kind, author,
      published_at: feedDate(tag(b, ["pubDate", "dc:date", "published", "updated"]), nowMs, source.lang === "ko"),
      summary: summaryRaw ? cut(feedText(summaryRaw), 4000) || null : null,
      content: contentRaw ? cut(feedText(contentRaw), BODY_MAX_CHARS) || null : null,
      contentHtml: contentRaw ? contentRaw.slice(0, CONTENT_HTML_MAX) : null,
      // 카테고리 칸(있을 때만, 여러 개는 ' / '로): 언론 거르기(news-rank.ts)가 섹션을 알아보는 데 쓴다.
      ...feedCategory(b),
    });
  }
  return out;
}

// ---- 텔레그램 공개 채널 웹 미리보기(t.me/s/<채널>) ------------------------------------------------------------------
// 로그인 없이 열리는 공개 페이지. 글마다 `data-post="<채널>/<번호>"` 칸, 본문 `div.tgme_widget_message_text`, 날짜 `<time datetime>`.
// 제목은 본문 첫 줄(텔레그램 글엔 제목이 없다). 원문 주소는 글 칸 안 링크 가운데 카탈로그가 허용한 단체 사이트 글 주소(있으면) — 그 주소는 요청하지 않는다.
// 없으면 채널 글 주소(t.me/<채널>/<번호>). 페이지는 옛 글 → 새 글 순이라 뒤집어 새 글부터.
const TG_TITLE_MAX = 120;
// 글 칸 안 링크 미리보기(`a.tgme_widget_message_link_preview` 안 `link_preview_title`·`link_preview_description`). 이미 받은 목록 페이지 글자일 뿐 — 새 요청 없음.
export function telegramPreview(seg: string): { title: string | null; description: string | null } {
  const box = /<a\b[^>]*\bclass\s*=\s*"[^"]*\btgme_widget_message_link_preview\b[^"]*"[^>]*>([\s\S]*?)<\/a\s*>/i.exec(seg)?.[1] ?? "";
  if (!box) return { title: null, description: null };
  const part = (name: string) => {
    const m = new RegExp(`<div\\b[^>]*\\bclass\\s*=\\s*"[^"]*\\b${name}\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/div\\s*>`, "i").exec(box);
    return m ? feedText(m[1]) : "";
  };
  const title = cleanTitle(cut(part("link_preview_title"), TG_TITLE_MAX));
  const description = cut(part("link_preview_description"), 4000).trim() || null;
  return { title: title && usableTitle(title) ? title : null, description };
}
// 텔레그램 글 사진: `tgme_widget_message_photo_wrap` 칸의 style background-image 주소(https만, 20장까지). 주소만 — 받으러 가지 않는다.
export function telegramPhotos(seg: string): string[] {
  const out: string[] = [];
  for (const m of seg.matchAll(/<a\b[^>]*\bclass\s*=\s*"[^"]*\btgme_widget_message_photo_wrap\b[^"]*"[^>]*>/gi)) {
    const style = decodeEntities(/\bstyle\s*=\s*"([^"]*)"/i.exec(m[0])?.[1] ?? "");
    const raw = /background-image\s*:\s*url\(\s*['"]?([^'")\s]+)['"]?\s*\)/i.exec(style)?.[1];
    if (!raw) continue;
    let u: URL;
    try { u = new URL(raw); } catch { continue; }
    if (u.protocol !== "https:" || u.username || u.password || u.href.length > 2000 || out.includes(u.href)) continue;
    out.push(u.href);
    if (out.length >= 20) break;
  }
  return out;
}
export function parseTelegram(source: OutsideSource, html: string, nowMs: number, limit = 30, stats?: ListStats): ListItem[] {
  const ch = source.telegram;
  if (!ch) return [];
  const clean = html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, " ");
  const marks = [...clean.matchAll(/\bdata-post\s*=\s*"([A-Za-z0-9_]{1,64})\/(\d{1,9})"/g)];
  const posts: { n: string; seg: string }[] = [];
  for (const [i, m] of marks.entries()) {
    if (m[1].toLowerCase() !== ch.toLowerCase()) continue;
    posts.push({ n: m[2], seg: clean.slice(m.index!, marks[i + 1]?.index ?? clean.length) });
  }
  const out: ListItem[] = [];
  const seen = new Set<string>();
  for (const { n, seg } of posts.reverse()) {
    if (out.length >= limit) break;
    if (stats) stats.candidates++;
    // 본문 칸: 안에 <div>가 없는 칸이라 첫 </div>까지.
    const textHtml = /<div\b[^>]*\bclass\s*=\s*"[^"]*\btgme_widget_message_text\b[^"]*"[^>]*>([\s\S]*?)<\/div\s*>/i.exec(seg)?.[1] ?? "";
    const text = cut(htmlToText(textHtml), BODY_MAX_CHARS);
    const lines = text.split("\n").map((l) => oneLine(l)).filter(Boolean);
    const first = lines[0] ?? "";
    if (!first) continue; // 사진·파일뿐인 글
    // 본문 첫 줄이 주소뿐이면(사회주의자처럼 기사 주소 하나만 올린 글, 11/02) 링크 미리보기 제목 → 주소 아닌 다음 줄 → '제목 없음 · 원문 링크'.
    // 미리보기 설명은 요약 재료(본문)에 더하고, 주소뿐인 줄은 본문 재료에서 뺀다.
    let title = cleanTitle(cut(first, TG_TITLE_MAX));
    let content = text;
    if (!title || isUrlTitle(title)) {
      const pv = telegramPreview(seg);
      const rest = lines.filter((l) => !isUrlTitle(l));
      const next = rest.map((l) => cleanTitle(cut(l, TG_TITLE_MAX))).find((t) => t && usableTitle(t)) ?? null;
      title = pv.title ?? next ?? NO_TITLE;
      content = cut([...(pv.title && pv.title !== title ? [pv.title] : []), ...rest, ...(pv.description ? [pv.description] : [])].join("\n"), BODY_MAX_CHARS);
    }
    let url: string | null = null;
    for (const h of seg.matchAll(/<a\b[^>]*\bhref\s*=\s*"([^"]+)"/gi)) {
      const raw = decodeEntities(h[1]);
      let u: URL;
      try { u = new URL(raw); } catch { continue; }
      if (u.hostname.toLowerCase() === "t.me" || u.pathname === "/" || !u.pathname) continue;
      url = canonicalUrl(source, raw);
      if (url) break;
    }
    url = url ?? canonicalUrl(source, `https://t.me/${ch}/${n}`);
    if (!url || seen.has(url)) continue;
    const kind = source.kindOf(title, url);
    if (!kind) continue;
    seen.add(url);
    const dt = /<time\b[^>]*\bdatetime\s*=\s*"([^"]+)"/i.exec(seg)?.[1] ?? null;
    out.push({ url, title, kind, author: null, published_at: feedDate(dt, nowMs), summary: null, content: content || null, photos: telegramPhotos(seg) });
  }
  return out;
}

// 피드·목록 대신 '사람인지 확인' 스크립트 쪽이 온 경우(무료 호스팅의 자바스크립트 쿠키 확인 등).
// 이 쪽은 풀지 않는다(우회 금지) — 단체 상태를 bot_check(사이트가 자동 읽기를 막아 둠)로 남길 뿐이다.
// S69-06: Cloudflare가 보통 쪽에도 넣는 측정 스크립트(`/cdn-cgi/challenge-platform/scripts/jsd/main.js`)는 확인 쪽이 아니다.
//   예전에는 'challenge-platform' 글자만 보고 노동자연대 글 쪽 전부를 bot_check로 버렸다(본문이 있는데 '원문 없음'). 확인 쪽 자체의 표시
//   (challenge-platform/h/… 확인 틀, cf-chl-, _cf_chl_opt, 'Just a moment...')만 본다.
export function looksLikeBotCheck(text: string): boolean {
  if (/<(rss|feed|rdf:RDF)\b/i.test(text)) return false;
  return /slowAES|\/aes\.js|\/cupid\.js|__test=|challenge-platform\/h\/|cf-chl-|_cf_chl_opt|Just a moment\.\.\./i.test(text);
}

// ---- 목록 HTML -----------------------------------------------------------------------------------------------------

// 목록 페이지의 <a href> 가운데 카탈로그 글 주소 규칙(item)에 맞는 것만. 같은 글에 링크가 여럿이면 가장 긴 글자를 제목으로.
// 제목은 링크 칸 글자의 첫 줄만(노동당처럼 링크 하나에 제목·부제·본문 앞부분이 함께 든 목록, 11/02 00:17) — 둘째 줄은 부제.
// 게시 날짜: 링크 안 날짜 칸(dateClass) → 같은 줄(<tr>·<li> 등, 앞뒤 글 링크 사이) 날짜 → 링크 안 나머지 글자의 날짜. 못 찾으면 null(글 쪽에서 다시 찾음).
export function parseListHtml(source: OutsideSource, html: string, base: string, limit = 30, stats?: ListStats, nowMs = Date.now()): ListItem[] {
  if (!source.item) return [];
  const best = new Map<string, string>();
  const subs = new Map<string, string>();
  const dates = new Map<string, string>();
  const order: string[] = [];
  const body = html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, " ");
  const cats = new Map<string, string>();
  // 같은 게시판만(단체 규칙 sameBoard): 목록 주소의 그 쿼리 값. 목록 주소에 값이 없으면 거르지 않는다.
  let board: string | null = null;
  if (source.sameBoard) { try { board = new URL(base).searchParams.get(source.sameBoard); } catch { board = null; } }
  type Hit = { url: string; title: string; sub: string | null; inner: string; start: number; end: number };
  const hits: Hit[] = [];
  for (const m of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m[1]);
    let raw = href?.[1] ?? href?.[2] ?? href?.[3];
    if (!raw) continue;
    if (/^\s*javascript:/i.test(raw)) {
      // 글을 스크립트로 여는 목록: 단체가 정한 바꾸기만(없거나 못 바꾸면 버림).
      let baseUrl: URL;
      try { baseUrl = new URL(base); } catch { continue; }
      raw = source.listHref?.(decodeEntities(raw), baseUrl) ?? "";
      if (!raw) continue;
    }
    let abs: string;
    try { abs = new URL(decodeEntities(raw), base).href; } catch { continue; }
    if (!source.item.test(abs)) continue;
    if (board !== null && new URL(abs).searchParams.get(source.sameBoard!) !== board) continue;
    const url = canonicalUrl(source, abs);
    // 분류 칸이 있는 단체: 분류 글자를 따로 두고 제목 재료(inner)에서는 그 칸을 뺀다.
    let inner = m[2];
    if (source.categoryClass) {
      const cat = innerTitle(inner, source.categoryClass);
      if (cat && url && !cats.has(url)) cats.set(url, cat);
      inner = withoutClass(inner, source.categoryClass);
    }
    let lines = linkLines(inner);
    // 링크 칸 첫 줄이 '공지'처럼 뜻 없는 한 낱말(분류 칸)이고 다음 줄이 있으면 다음 줄부터 제목(11/02 녹색당 '공지' 캡처).
    if (lines.length > 1 && isEmptyTitle(lines[0])) lines = lines.slice(1);
    const title = (source.titleAttr ? innerTitleAttr(inner) : null) ?? (source.titleClass ? innerTitle(inner, source.titleClass) : null)
      ?? cleanTitle(lines[0] ?? "") ?? cleanTitle(/\btitle\s*=\s*"([^"]*)"/i.exec(m[1])?.[1] ?? "");
    if (!url || !title) continue;
    const sub = !source.titleAttr && !source.titleClass && lines.length > 1 ? cleanTitle(lines[1]) : null;
    hits.push({ url, title, sub, inner, start: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  }
  for (const [i, h] of hits.entries()) {
    const { url, title } = h;
    if (!best.has(url)) order.push(url);
    if (len(title) > len(best.get(url) ?? "")) { best.set(url, title); if (h.sub) subs.set(url, h.sub); else subs.delete(url); }
    if (dates.has(url)) continue;
    let d: string | null = null;
    if (source.dateClass) { const t = innerTitle(h.inner, source.dateClass); d = t ? textDate(t, nowMs) ?? shortDate(t, nowMs) : null; }
    if (!d && !source.dateClass) {
      // 같은 줄: 앞 글 링크 끝 ~ 다음 글 링크 시작 사이에서, 줄 칸(<tr>·<li>·<article>·<dl>) 안쪽만.
      const prevEnd = hits.slice(0, i).reverse().find((x) => x.url !== url)?.end ?? Math.max(0, h.start - 4000);
      const nextStart = hits.slice(i + 1).find((x) => x.url !== url)?.start ?? Math.min(body.length, h.end + 4000);
      const before = body.slice(Math.max(prevEnd, h.start - 4000), h.start);
      const open = [...before.matchAll(/<(tr|li|article|dl)\b/gi)].at(-1);
      const pre = open ? before.slice(open.index ?? 0) : "";
      let after = body.slice(h.end, Math.min(nextStart, h.end + 4000));
      const close = /<\/(tr|li|article|dl)\s*>/i.exec(after);
      after = close ? after.slice(0, close.index) : after.slice(0, 600);
      const rowText = htmlToText(pre.replace(/<a\b[\s\S]*?<\/a\s*>/gi, " ") + "\n" + after);
      d = textDate(rowText, nowMs) ?? textDate(linkLines(h.inner).slice(1).join("\n"), nowMs)
        ?? shortDate(rowText, nowMs) ?? shortDate(linkLines(h.inner).slice(1).join("\n"), nowMs);
    }
    if (d) dates.set(url, d);
  }
  if (stats) stats.candidates += order.length;
  const out: ListItem[] = [];
  for (const url of order) {
    if (out.length >= limit) break;
    const title = best.get(url)!;
    const kind = source.kindOf(title, url, cats.get(url) ?? null);
    if (!kind) continue;
    out.push({ url, title, subtitle: subs.get(url) ?? null, kind, published_at: dates.get(url) ?? null, author: null, summary: null, content: null });
  }
  return out;
}

// 링크 칸 글자를 줄(문단·칸 단위)로. 빈 줄은 뺀다.
function linkLines(inner: string): string[] {
  return htmlToText(inner).split("\n").map((l) => oneLine(l)).filter(Boolean);
}

// 링크 안 첫 title="…" 값(목록 카드의 그림 title처럼 줄임표 없이 제목 전체가 든 경우, 단체 규칙 titleAttr). 없으면 null.
function innerTitleAttr(inner: string): string | null {
  const m = /\btitle\s*=\s*(?:"([^"]{1,1000})"|'([^']{1,1000})')/i.exec(inner);
  return m ? cleanTitle(m[1] ?? m[2] ?? "") : null;
}

// 링크 안에서 class 이름 하나가 re에 맞는 첫 칸의 글자(같은 이름 닫는 태그까지). 없으면 null.
// 이 class 이름을 가진 칸(여는 태그부터 같은 이름 닫는 태그까지)을 뺀 링크 안쪽.
function withoutClass(inner: string, re: RegExp): string {
  let out = inner;
  for (let guard = 0; guard < 8; guard++) {
    const lower = out.toLowerCase();
    let cut: [number, number] | null = null;
    for (const m of out.matchAll(/<([a-z][a-z0-9]{0,9})\b([^>]*)>/gi)) {
      const cls = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[2]);
      const names = (cls?.[1] ?? cls?.[2] ?? "").split(/\s+/).filter(Boolean);
      if (!names.some((n) => re.test(n))) continue;
      const close = `</${m[1].toLowerCase()}`;
      const end = lower.indexOf(close, (m.index ?? 0) + m[0].length);
      if (end < 0) continue;
      const gt = lower.indexOf(">", end);
      cut = [m.index ?? 0, gt < 0 ? end + close.length : gt + 1];
      break;
    }
    if (!cut) break;
    out = out.slice(0, cut[0]) + " " + out.slice(cut[1]);
  }
  return out;
}
function innerTitle(inner: string, re: RegExp): string | null {
  const lower = inner.toLowerCase();
  for (const m of inner.matchAll(/<([a-z][a-z0-9]{0,9})\b([^>]*)>/gi)) {
    const cls = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[2]);
    const names = (cls?.[1] ?? cls?.[2] ?? "").split(/\s+/).filter(Boolean);
    if (!names.some((n) => re.test(n))) continue;
    const start = (m.index ?? 0) + m[0].length;
    const end = lower.indexOf(`</${m[1].toLowerCase()}`, start);
    if (end < 0) continue;
    const t = cleanTitle(inner.slice(start, end));
    if (t) return t;
  }
  return null;
}

// ---- 글 본문 ------------------------------------------------------------------------------------------------------

const END_MARK = /^(목록|목록으로|이전글|다음글|윗글|아랫글|이전 글|다음 글|댓글|덧글|관련\s?글|공유하기|SNS 공유|Share this|Related|Comments?|Leave a (reply|comment)|Copyright|ⓒ|©|(수정|삭제)(\s+(수정|삭제|목록))*$)/i;
// 첨부 파일 이름 줄(본문이 그림·한글 파일뿐인 글의 '…성명.hwp' 등)은 본문이 아니다.
const FILE_LINE = /\.(hwpx?|pdf|docx?|xlsx?|pptx?|jpe?g|png|gif|zip)$/i;

// 단체 규칙 bodyClass(class 이름 또는 id 하나가 맞는 칸)의 안쪽 HTML을 모두(같은 이름 칸이 여럿이면 차례로 이어서). 짝 맞는 닫는 태그까지만.
export function bodyBlocks(html: string, re: RegExp): string {
  return blocksWhere(html, (attrs) => {
    const cls = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    const id = /\bid\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    const names = [...(cls?.[1] ?? cls?.[2] ?? "").split(/\s+/), id?.[1] ?? id?.[2] ?? ""].filter(Boolean);
    return names.some((n) => re.test(n));
  });
}
// S69-06: schema.org 본문 표시(itemprop="articleBody")가 붙은 칸 — 매체가 스스로 '여기가 기사 본문'이라고 밝힌 칸(매일경제·한국경제·서울경제·엔디소프트 매체 등 실측).
const ITEMPROP_BODY = /\bitemprop\s*=\s*["']?articleBody\b/i;
export function itempropBlocks(html: string): string {
  return ITEMPROP_BODY.test(html) ? blocksWhere(html, (attrs) => ITEMPROP_BODY.test(attrs)) : "";
}
function blocksWhere(html: string, hit: (attrs: string) => boolean): string {
  const parts: string[] = [];
  const open = /<([a-z][a-z0-9]{0,9})\b([^>]*)>/gi;
  let m: RegExpExecArray | null;
  while ((m = open.exec(html))) {
    if (!hit(m[2])) continue;
    const tag = m[1].toLowerCase();
    const start = m.index + m[0].length;
    const step = new RegExp(`<(/?)${tag}\\b[^>]*>`, "gi");
    step.lastIndex = start;
    let depth = 1, end = -1, t: RegExpExecArray | null;
    while ((t = step.exec(html))) {
      if (t[1]) { if (--depth === 0) { end = t.index; break; } }
      else if (!t[0].endsWith("/>")) depth++;
    }
    if (end < 0) end = html.length;
    parts.push(html.slice(start, end));
    open.lastIndex = end;
    if (parts.length >= 20) break;
  }
  return parts.join("\n");
}

// 글 페이지에서 본문 글자만: 단체 규칙 bodyClass 칸 → <article>(또는 흔한 본문 칸) → 페이지 전체 순서. 제목 줄 뒤부터 '목록·이전글·댓글·저작권' 줄 앞까지.
// 본문 칸 줄들(필터 전): 단체 본문 칸 → <article> → 흔한 본문 칸 → 페이지 전체 순서. 제목 줄 뒤부터 '목록·이전글·댓글·저작권' 줄 앞까지.
// 본문 칸 HTML(필터 전)과 그것이 단체 본문 칸(bodyClass)인지. 공용 추출기(_shared/feed-extract.ts)가 같은 칸을 쓴다(한 번 뽑아 세 곳).
export type BodyScopeVia = "own" | "itemprop" | "article" | "common" | "body" | "article_form" | "common_form" | "body_form" | "dense";
// 본문 칸 고르기(S51-9): 단체 본문 칸(bodyClass)이 있으면 그 칸. 없으면 <article>(앞에서 5개) → 흔한 본문 칸 → 페이지 전체 순서로,
// 메뉴·머리·꼬리·옆 칸·폼을 뺀 뒤 '글자 SCOPE_MIN_TEXT자 이상 또는 그림이 있는' 첫 칸을 쓴다(예전: 처음 찾은 칸이 비어 있어도 그 칸 — 학비노조 0블록·서비스연맹 93자).
// 폼을 빼면 비는 칸(게시판 쪽 전체가 <form> 안인 사이트)은 폼 꼬리표만 벗기고 안쪽은 남긴다(입력 칸·선택 칸은 글자 바꾸기에서 빠진다).
export const SCOPE_MIN_TEXT = 100;
const CHROME = /<(nav|header|footer|aside|form)\b[\s\S]*?<\/\1\s*>/gi;
const CHROME_NO_FORM = /<(nav|header|footer|aside)\b[\s\S]*?<\/\1\s*>/gi;
function scopeMeaningful(h: string): boolean {
  if (/<img\b/i.test(h)) return true;
  const t = h.replace(/<(script|style|noscript|template|svg|iframe|select|textarea)\b[\s\S]*?<\/\1\s*>/gi, " ").replace(/<[^>]*>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, "");
  return [...t].length >= SCOPE_MIN_TEXT;
}
export function bodyScopeHtml(html: string, bodyClass?: RegExp): { html: string; own: boolean; via: BodyScopeVia } {
  return bodyScopeCandidates(html, bodyClass, 1)[0];
}
export type BodyScope = { html: string; own: boolean; via: BodyScopeVia };
// 본문 칸 후보들(차례대로 — 첫째가 bodyScopeHtml이 고르는 칸). S71-68 READ-본문뽑기: 첫 칸에서 뽑은 글이 본문이 아니면
// (짧은 링크 줄 목록 · 제목과 다른 글 — _shared/feed-extract.ts bodyIssue) 공용 추출기가 다음 후보를 차례로 본다.
// max: 몇 개까지(1이면 예전 bodyScopeHtml과 똑같다). 마지막 후보 'dense'는 페이지에서 글자가 긴 문단(<p>)만 차례로 모은 칸.
export function bodyScopeCandidates(html: string, bodyClass?: RegExp, max = 12): BodyScope[] {
  const out: BodyScope[] = [];
  const put = (c: BodyScope) => { if (out.length < max && !out.some((o) => o.html === c.html)) out.push(c); return out.length >= max; };
  const own = bodyClass ? bodyBlocks(html, bodyClass) : "";
  if (own.trim() && put({ html: own.replace(CHROME, " "), own: true, via: "own" })) return out;
  // S69-06: 단체 본문 칸 규칙이 없거나 못 찾으면 매체가 밝힌 본문 칸(itemprop="articleBody")을 <article>보다 먼저. 그 칸이 비면(화면 스크립트가 채우는 쪽) 예전 차례로.
  const marked = itempropBlocks(html);
  if (marked.trim()) { const h = marked.replace(CHROME, " "); if (scopeMeaningful(h) && put({ html: h, own: true, via: "itemprop" })) return out; }
  const cands: [string, "article" | "common" | "body"][] = [];
  for (const m of html.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article\s*>/gi)) { cands.push([m[1], "article"]); if (cands.length >= 5) break; }
  const common = /<(?:div|section)\b[^>]*\b(?:class|id)\s*=\s*["'][^"']*\b(?:entry-content|post-content|article-body|article_body|view_content|view-content|board_view|bbs_view|xe_content|rd_body|content_view|viewContent|bo_v_con|kboard-content)\b[^"']*["'][^>]*>([\s\S]*)/i.exec(html)?.[1];
  if (common !== undefined) cands.push([common, "common"]);
  const whole = /<body\b[^>]*>([\s\S]*)<\/body\s*>/i.exec(html)?.[1] ?? html;
  cands.push([whole, "body"]);
  for (const [c, via] of cands) {
    const s = c.replace(CHROME, " ");
    if (scopeMeaningful(s)) { if (put({ html: s, own: false, via })) return out; continue; }
    if (/<form\b/i.test(c)) {
      const f = c.replace(CHROME_NO_FORM, " ").replace(/<\/?form\b[^>]*>/gi, " ");
      if (scopeMeaningful(f) && put({ html: f, own: false, via: `${via}_form` as BodyScopeVia })) return out;
    }
  }
  if (!out.length) { out.push({ html: whole.replace(CHROME, " "), own: false, via: "body" }); if (out.length >= max) return out; }
  const dense = denseParagraphs(whole.replace(CHROME, " "));
  if (dense) put({ html: dense, own: false, via: "dense" });
  return out;
}
// S71-68: 글자가 긴 문단(<p> — 링크 글자가 적고 DENSE_MIN_CHARS자 넘음)만 차례로 모은 HTML. 모은 글자가 SCOPE_MIN_TEXT*2자 안 되면 "".
// 본문 칸 이름을 모르는 사이트에서 '많이 본 기사'·메뉴 같은 짧은 링크 줄 칸을 건너뛰고 기사 문단만 고르는 마지막 후보.
const DENSE_MIN_CHARS = 40;
function denseParagraphs(html: string): string {
  const h = html.replace(/<(script|style|noscript|template|svg|iframe|select|textarea)\b[\s\S]*?<\/\1\s*>/gi, " ");
  const parts: string[] = [];
  let total = 0;
  for (const m of h.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p\s*>/gi)) {
    const inner = m[1];
    const t = plainLen(inner);
    if (t < DENSE_MIN_CHARS) continue;
    const a = [...inner.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a\s*>/gi)].reduce((n, x) => n + plainLen(x[1]), 0);
    if (a * 2 > t) continue;
    parts.push(m[0]);
    total += t;
    if (parts.length >= 400) break;
  }
  return total >= SCOPE_MIN_TEXT * 2 ? parts.join("\n") : "";
}
const plainLen = (h: string) => [...h.replace(/<[^>]*>/g, " ").replace(/&[a-z#0-9]+;/gi, "x").replace(/\s+/g, "")].length;

// 본문 칸 줄들 → 본문 줄들: 제목 줄 뒤부터(단체 본문 칸이면 처음부터) '목록·이전글·댓글·저작권' 줄 앞까지.
// key: 줄 글자를 판정용으로 바꾸는 함수(추출기의 표시 글자를 떼는 데 씀).
// opts(S51-15): 출처 규칙의 시작·끝 줄(extract.start·end — 그 사이트의 실제 화면 글자, 본문 칸 class를 실측 못 해도 줄로 자름),
//   info: 어디서 끊겼나(probe 코드용, 저장 안 함).
// 공유 줄(S51-15, 학비노조): '공유하기' 같은 공유 단추 줄이 본문 글자보다 **앞**(제목·작성자·날짜 줄과 본문 사이)에 있으면 본문 끝이 아니다.
//   예전에는 그 줄에서 끊겨 본문이 0줄이었다. 본문 글자(SHARE_SKIP_MIN자 이상 줄) 또는 사진이 나온 뒤의 공유 줄은 예전처럼 끝.
export type RangeOpts = { start?: RegExp; end?: RegExp; info?: { start?: string | null; end?: string | null } };
const SHARE_LINE = /^(공유하기|SNS 공유|Share this)$/i;
const SHARE_SKIP_MIN = 30;
// 게시판 단추 줄(S67-19, 그누보드 글 쪽 머리 '목록·수정·삭제' 단추 칸 — 본문 칸보다 **앞**에 있다): 본문 글자·사진이 나오기 전이면 본문 끝이 아니다.
// 예전에는 이 줄에서 끊겨 본문이 0줄(no_body)이었다. 본문이 나온 뒤의 '목록' 줄은 예전처럼 끝.
const BUTTON_LINE = /^(목록|목록으로|수정|삭제|답변|답글|글쓰기|복사|이동|검색|인쇄|스크랩)(\s+(목록|수정|삭제|답변|답글|글쓰기|복사|이동|검색|인쇄|스크랩))*$/;
// 본문 앞 글 머리 줄(S67-19, 그누보드 #bo_v_info·화면 낭독용 제목): '댓글 0건' 같은 댓글 수 줄(본문 끝 표시 '댓글'과 머리가 같다)과
// '페이지 정보'·'본문' 칸 제목. 본문이 나오기 전에만 건너뛴다('댓글목록' 같은 댓글 칸 제목은 예전처럼 끝).
const HEAD_LINE = /^((댓글|덧글|comments?)\s*[:：]?\s*\d+\s*(건|개)?|페이지\s?정보|본문)$/i;
const IMG_LINE = /\ue000\d+\ue000/;
const CREDIT_LINE = /^(ⓒ|©)\s?\S.{0,40}$/;
function endCode(mark: string): string {
  if (/^(목록)/.test(mark)) return "list";
  if (/^(이전|다음|윗|아랫)/.test(mark)) return "prev_next";
  if (/^(댓글|덧글|comment|leave)/i.test(mark)) return "comment";
  if (/^(관련|related)/i.test(mark)) return "related";
  if (/^(공유|sns|share)/i.test(mark)) return "share";
  if (/^(copyright|ⓒ|©)/i.test(mark)) return "copyright";
  return "edit";
}
export function bodyRange(lines: string[], title: string, own: boolean, key: (l: string) => string = (l) => l, opts: RangeOpts = {}): string[] {
  // 단체 본문 칸 안은 처음부터 본문이다(제목 찾기를 하면 '…규탄한다.hwp' 같은 첨부 이름 줄 뒤부터 읽게 된다).
  const keys = lines.map(key);
  let start = own ? 0 : afterTitle(keys, title);
  if (opts.start) {
    const i = keys.findIndex((l, n) => n >= start && opts.start!.test(l.trim()));
    if (i >= 0) { start = i + 1; if (opts.info) opts.info.start = "rule"; }
  }
  const out: string[] = [];
  let started = false, texted = false;
  for (let n = start; n < lines.length; n++) {
    const l = lines[n], k = keys[n].trim();
    if (opts.end && opts.end.test(k)) { if (opts.info) opts.info.end = "rule"; break; }
    if (!started && (BUTTON_LINE.test(k) || HEAD_LINE.test(k))) continue;
    const m = END_MARK.exec(k);
    if (m) {
      if (!started && SHARE_LINE.test(k)) continue;
      // S69-06(시사IN 실측): 본문 칸 안에서 본문 글자보다 앞에 오는 짧은 사진 저작권 줄('ⓒ매체 기자')은 본문 끝이 아니다.
      //   사진만 나온 뒤(글자 문단 전)도 같다 — 사진 바로 밑 저작권 줄.
      if (!texted && own && CREDIT_LINE.test(k)) continue;
      if (opts.info) opts.info.end = endCode(m[0]);
      break;
    }
    out.push(l);
    if (!texted && k.length >= SHARE_SKIP_MIN && !isBodyNoise(k)) texted = true;
    if (!started && (IMG_LINE.test(l) || texted)) started = true;
  }
  return out;
}
function bodyScope(html: string, title: string, bodyClass?: RegExp): string[] {
  const scope = bodyScopeHtml(html, bodyClass);
  return bodyRange(htmlToText(scope.html).split("\n"), title, scope.own);
}
// 본문 줄이 아닌 것: 글 머리의 날짜·시각 줄, 첨부 파일 이름 줄, 메뉴·공유·조회수 같은 짧은 덧줄.
export function isBodyNoise(l: string): boolean {
  return DATE_ONLY.test(l) || FILE_LINE.test(l) || isNoiseLine(l);
}
export function isFileLine(l: string): boolean {
  return FILE_LINE.test(l);
}
// 글 페이지에서 본문 글자만.
export function extractBody(html: string, title: string, bodyClass?: RegExp): string {
  const body: string[] = [];
  for (const l of bodyScope(html, title, bodyClass)) {
    if (isBodyNoise(l)) continue;
    body.push(l);
  }
  return cut(body.join("\n").trim(), BODY_MAX_CHARS);
}
const DATE_ONLY = /^(?=.*\d)[\d\s.:/\-()년월일시분오전후AMPMampm]+$/;
// 제목 줄 다음 줄 번호(제목을 못 찾으면 0). 머리말([성명] 등)은 빼고 앞 20자로 찾는다.
function afterTitle(lines: string[], title: string): number {
  // 줄임표로 잘린 목록 제목('… 집…')이면 줄임표를 떼고 찾는다(S67-19 — 예전: 줄임표까지 찾아 제목 줄을 못 찾음).
  const key = oneLine(title).replace(/^\s*[\[<(【〈「][^\]>)】〉」]{1,20}[\]>)】〉」]\s*/, "").replace(/\s*(…|\.{3})\s*$/, "").slice(0, 20);
  const i = key ? lines.findIndex((l) => l.includes(key)) : -1;
  return i < 0 ? 0 : i + 1;
}
// 글 페이지의 게시 날짜: ① 글 쪽 메타(article:published_time·datePublished·첫 <time datetime>) ② 제목 줄 뒤 15줄 안에서 처음 나오는 날짜
// (제목을 못 찾으면 페이지 앞에서). 못 읽으면 null — 읽은 시각을 게시 시각으로 쓰지 않는다(화면은 '날짜 모름').
export function metaDate(html: string, nowMs: number): string | null {
  const metas = [
    /<meta\b[^>]*\b(?:property|name|itemprop)\s*=\s*["'](?:article:published_time|og:article:published_time|datePublished|pubdate|publishdate)["'][^>]*>/i,
  ];
  for (const re of metas) {
    const tagText = re.exec(html)?.[0];
    const v = tagText ? /\bcontent\s*=\s*["']([^"']{4,64})["']/i.exec(tagText)?.[1] : null;
    const d = v ? feedDate(v, nowMs) : null;
    if (d) return d;
  }
  const ld = /"datePublished"\s*:\s*"([^"]{4,64})"/.exec(html)?.[1];
  return ld ? feedDate(ld, nowMs) : null;
}
// 순서: ① 글 쪽 메타 ② 제목 뒤 15줄 안 날짜 ③ 이름표 붙은 날짜(작성일·등록일…, 두 자리 연도 포함) ④ 두 자리 연도 날짜 줄(15줄 안) ⑤ <time datetime>
// ⑥ 본문 끝 서명 날짜 ⑦ 본문 안 처음 나오는 날짜. 사이드 글 목록의 날짜에 속지 않도록 ⑥⑦은 본문 칸 안만 본다. 못 읽으면 null.
export function pageDate(html: string, title: string, nowMs: number, bodyClass?: RegExp): string | null {
  const meta = metaDate(html, nowMs);
  if (meta) return meta;
  const text = htmlToText(html);
  const lines = text.split("\n");
  const start = afterTitle(lines, title);
  const head = lines.slice(start, start + 15).join("\n");
  const direct = textDate(head, nowMs);
  if (direct) return direct;
  const labeled = labeledDate(text, nowMs);
  if (labeled) return labeled;
  const short = shortDate(head, nowMs);
  if (short) return short;
  const t = /<time\b[^>]*\bdatetime\s*=\s*["']([^"']{4,64})["']/i.exec(html)?.[1];
  const timeTag = t ? feedDate(t, nowMs) : null;
  if (timeTag) return timeTag;
  const body = bodyScope(html, title, bodyClass);
  return signatureDate(body, 8, nowMs) ?? textDate(body.slice(0, 60).join("\n"), nowMs);
}

// 문장 나누기: 문단(줄) → 문장 끝(. ! ? … 。 다음 빈칸)으로. 500자 넘는 문장은 잘라 여러 줄로. 3001개까지.
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n+/)) {
    const p = oneLine(para);
    if (!p) continue;
    for (const s of p.split(/(?<=[.!?…。])\s+(?=\S)/)) {
      let rest = s.trim();
      while (rest) {
        const chars = [...rest];
        if (chars.length <= SENTENCE_MAX_CHARS) { out.push(rest); break; }
        out.push(chars.slice(0, SENTENCE_MAX_CHARS).join(""));
        rest = chars.slice(SENTENCE_MAX_CHARS).join("").trim();
      }
      if (out.length >= SENTENCE_MAX_COUNT) return out.slice(0, SENTENCE_MAX_COUNT);
    }
  }
  return out;
}

// ---- robots.txt ---------------------------------------------------------------------------------------------------

type Rule = { allow: boolean; path: string };
// 우리 이름(agent)에 맞는 묶음이 있으면 그것, 없으면 '*' 묶음. 가장 긴 규칙이 이긴다(같으면 Allow).
export function robotsAllows(robots: string, agent: string, path: string): boolean {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let cur: { agents: string[]; rules: Rule[] } | null = null;
  let lastWasAgent = false;
  for (const rawLine of robots.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const field = m[1].toLowerCase(), value = m[2].trim();
    if (field === "user-agent") {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((field === "allow" || field === "disallow") && cur) {
      lastWasAgent = false;
      if (value) cur.rules.push({ allow: field === "allow", path: value });
    } else {
      lastWasAgent = false;
    }
  }
  const me = agent.toLowerCase();
  const mine = groups.filter((g) => g.agents.some((a) => a !== "*" && me.includes(a)));
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
  let best: Rule | null = null;
  for (const r of rules) {
    if (!pathMatches(r.path, path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}
function pathMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = new RegExp("^" + body.split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + (anchored ? "$" : ""));
  let decoded = path;
  try { decoded = decodeURIComponent(path); } catch { /* 그대로 */ }
  return re.test(path) || re.test(decoded);
}

// 응답 글자 해석(charset: 헤더 → <meta> → utf-8). 한국 게시판의 euc-kr도 읽는다.
export function decodeBody(bytes: Uint8Array, contentType: string | null): string {
  const pick = (s: string | null | undefined) => {
    const c = s?.trim().toLowerCase().replace(/^["']|["']$/g, "");
    if (!c) return null;
    if (/^(utf-?8)$/.test(c)) return "utf-8";
    if (/^(euc-?kr|ks_c_5601-1987|cp949|x-windows-949|windows-949)$/.test(c)) return "euc-kr";
    if (/^(iso-8859-1|latin1|windows-1252|us-ascii)$/.test(c)) return "windows-1252";
    return null;
  };
  let enc = pick(/charset\s*=\s*([^;]+)/i.exec(contentType ?? "")?.[1]);
  if (!enc) {
    const head = new TextDecoder("windows-1252").decode(bytes.subarray(0, 4096));
    enc = pick(/<meta[^>]+charset\s*=\s*["']?([A-Za-z0-9_-]+)/i.exec(head)?.[1]) ?? pick(/<\?xml[^>]+encoding\s*=\s*["']([A-Za-z0-9_-]+)/i.exec(head)?.[1]);
  }
  try { return new TextDecoder(enc ?? "utf-8").decode(bytes); } catch { return new TextDecoder("utf-8").decode(bytes); }
}
