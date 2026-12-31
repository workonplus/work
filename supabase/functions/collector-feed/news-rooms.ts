// collector-feed 뉴스방 '글까지 모으기'(이슈 #5430, 설계 docs/design/news-rooms.md, DB 20270120000000_news_rooms).
// 단체 방에 올라온 글 자체를 [읽을 거리]의 한 편으로 넣는다. 기사 링크 길(handler.ts takeNewsRoom)과 같은 ?action=telegram 묶음을 쓴다.
// - AI를 부르지 않는다. 글은 바깥에서 온 자료라 값으로만 다루고, 글 속 지시·주소를 따르거나 열지 않는다.
// - 어느 방인지는 DB 함수 app_news_room_posts가 서버 표로만 정한다(몸통 값으로 켤 수 없음, 1:1·가족·주소록 사람 방 거절).
// - 함수에 보내는 것: 메시지 번호·시각·제목 한 줄·종류·글 속 주소(겹침 판정용). 본문·보낸 사람·방 이름은 보내지 않는다
//   (본문은 앱에 두지 않는다 — 화면은 제목과 텔레그램 주소만 보인다. docs/design/tg-ai-off.md 7절).
// - 로그에는 개수와 단계 코드만.
import { tidyTitle } from "../_shared/outside-tidy.ts";

export const NEWS_POSTS_FN = "app_news_room_posts";
export const NEWS_POSTS_MAX = 100;
// 글로 볼 최소 글자 수(주소·@이름·#꼬리표·빈칸·문장부호·그림글자를 뺀 글자와 숫자).
// 60 = 바깥 성명 수집기가 '본문이 없는 것'으로 보는 길이(outside-feed MIN_BODY_CHARS)와 같다. 인사·한 줄 대답·사진 설명은 여기서 걸린다.
export const POST_MIN_CHARS = 60;
// 첫 줄이 성명·논평·보도자료라고 밝힌 글은 짧아도 받는다(제목과 링크만 올리는 단체가 많다).
export const POST_MIN_MARKED = 15;
export const POST_TITLE_CHARS = 120;
const LINKS_MAX = 10;

const URLS = /https?:\/\/[^\s<>"'`()[\]{}]+/gi;
const TRAIL = /[.,;:!?…。、]+$/u;
const MARK = /^[^\p{L}\p{N}[(<【〈「《（]*[[(<【〈「《（]\s*([^\])>】〉」》）]{1,30})[\])>】〉」》）]/u;
const LEAD = /^[^\p{L}\p{N}]*(성명서?|논평|입장문?|보도자료|취재요청서?|기자회견문)\s*[:：|\-–—]/u;

export type PostKind = "statement" | "comment" | "press" | "article";
export type PostItem = { id: string; at: string; title: string; kind: PostKind; links: string[] };
type Msg = { ref: string; at: number; text: string };

const lineOf = (s: string) => s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g, " ").replace(/\s+/g, " ").trim();
const linesOf = (text: string) => text.split(/\r?\n/).map(lineOf).filter(Boolean);
const lettersOf = (text: string) => [...text.replace(URLS, " ").replace(/(^|\s)[@#][^\s]+/g, " ").replace(/[^\p{L}\p{N}]/gu, "")].length;

export function postKind(first: string): PostKind {
  const word = MARK.exec(first)?.[1] ?? LEAD.exec(first)?.[1] ?? "";
  if (/논평/.test(word)) return "comment";
  if (/성명|입장/.test(word)) return "statement";
  if (/보도자료|취재|기자회견/.test(word)) return "press";
  return "article";
}

// 글 한 편으로 모을 메시지인가.
export function isPost(text: string): boolean {
  const n = lettersOf(text);
  if (n >= POST_MIN_CHARS) return true;
  return n >= POST_MIN_MARKED && postKind(linesOf(text)[0] ?? "") !== "article";
}

// 제목 = 첫 줄(머리말·날짜 꼬리 정돈은 바깥 성명과 같은 tidyTitle). 첫 줄이 주소뿐이거나 머리말뿐이면 다음 줄.
export function postTitle(text: string): string | null {
  for (const raw of linesOf(text).slice(0, 6)) {
    const line = lineOf(raw.replace(URLS, " "));
    if (!line || !/[\p{L}\p{N}]/u.test(line)) continue;
    const rest = lineOf(line.replace(MARK, " "));
    if (!/[\p{L}\p{N}]/u.test(rest)) continue; // '[성명]'만 있는 줄
    const t = lineOf(tidyTitle(line, "", { split: false }).title) || line;
    const chars = [...t];
    return chars.length > POST_TITLE_CHARS ? chars.slice(0, POST_TITLE_CHARS - 1).join("").trimEnd() + "…" : t;
  }
  return null;
}

const linksOf = (text: string) => [...new Set([...text.matchAll(URLS)].map((m) => m[0].replace(TRAIL, "")).filter((u) => u.length <= 2000))];

export function newsPostItems(messages: Msg[]): PostItem[] {
  const out: PostItem[] = [];
  for (const m of messages) {
    if (out.length >= NEWS_POSTS_MAX) break;
    if (!/^[1-9][0-9]{0,17}$/.test(m.ref) || !Number.isFinite(m.at) || !isPost(m.text)) continue;
    const title = postTitle(m.text);
    if (!title) continue;
    out.push({ id: m.ref, at: new Date(m.at).toISOString(), title, kind: postKind(linesOf(m.text)[0] ?? ""), links: linksOf(m.text).slice(0, LINKS_MAX) });
  }
  return out;
}

// 기사 링크 가운데 글 한 편으로 모을 메시지에만 있는 것에 post 표시. 글까지 모으는 방이면 DB 함수가 건너뛴다(같은 내용이 두 줄이 되지 않게).
// clean: 링크 길과 같은 주소 정리(handler.ts scrapUrl)의 열쇠.
export function markPostLinks<T extends { url: string; url_key: string }>(items: T[], messages: Msg[], clean: (raw: string) => string | null): (T & { post?: true })[] {
  const posts = new Set(newsPostItems(messages).map((p) => p.id));
  if (!posts.size) return items;
  const loose = new Set<string>();
  for (const m of messages) if (!posts.has(m.ref)) for (const u of linksOf(m.text)) { const k = clean(u); if (k) loose.add(k); }
  return items.map((it) => (loose.has(it.url_key) ? it : { ...it, post: true as const }));
}

type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ ok: true; value: Record<string, unknown> } | { ok: false; code: string }>;
type Log = (code: string, detail?: Record<string, unknown>) => void;
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** 글까지 모으는 방이면 글을 넣는다. 돌려주는 값 false = 뉴스방이 아니라고 서버가 답함(링크도 볼 필요 없음). 실패는 던지지 않는다. */
export async function takeRoomPosts(rpc: Rpc, ws: string, roomKey: string, messages: Msg[], log: Log): Promise<boolean> {
  const items = newsPostItems(messages);
  if (!items.length) return true;
  const r = await rpc(NEWS_POSTS_FN, { p_workspace: ws, p_room_key: roomKey, p_items: items });
  if (!r.ok) { log("news_posts_failed", { stage: r.code }); return true; }
  if (r.value.news === false) return false;
  if (r.value.mode === "posts") {
    log("news_posts_taken", { found: items.length, taken: n(r.value.taken), dup: n(r.value.dup), old: n(r.value.old), capped: n(r.value.capped), refused: n(r.value.refused) });
  }
  return true;
}
