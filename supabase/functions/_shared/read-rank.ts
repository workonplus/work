// READ-추천 ② 서버(S73-147, 설계 docs/design/reading-recommend.md 4-1절): 읽을 글 점수 계산 한 곳.
// 홈 '읽을 만한 글'(ai-assist home_day_picks)과 읽기 › 추천(ai-assist read_recs)이 같은 점수를 쓴다.
// - 아래 '홈 점수' 부분은 ai-assist/home-day-picks.ts에서 글자 그대로 옮겼다(홈 결과는 전과 같다 — home-day-picks.ts가 다시 내보낸다).
// - '추천' 부분(맨 아래)은 홈 점수 위에 관심·제외 키워드, 반응 신호(별표·보관·메모·관심 없음) 매체 점수, 이유 한 줄, 묶음 고르기(매체 1/3 상한·외국 2~3)를 더한다.
//   홈은 이 추가 옵션을 넘기지 않으므로 홈 고르기에는 영향이 없다.
// - 순수 함수만(입출력은 ai-assist/handler.ts). 재료는 믿지 않는 입력(비밀 모양·연락처·가족 낱말 검사). AI 없음.
import { looksSecret } from "../ai-assist/note-title.ts";
import { NEWS_CATALOG, newsSourceByKey } from "./news-catalog.ts";

export const DAY_NEWS_MAX = 40; // 한 번에 AI에 보내는 뉴스 수 상한(HOME-읽을만한글넓힘: 재료가 늘어도 이 수는 그대로 — 서버가 먼저 줄인다)
export const DAY_FOREIGN_SEND = 10; // AI에 보내는 글 가운데 외국 글 자리(있을 때만 — 한국 글 2 + 외국 글 1 고르기를 위해)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHONE = /(?:\+?82[-\s]?)?0\d{1,2}[-\s.]?\d{3,4}[-\s.]?\d{4}/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const chars = (s: string) => [...s].length;
const short = (v: unknown, n: number) => typeof v === "string" ? [...v.replace(/\s+/g, " ").trim()].slice(0, n).join("") : "";
const unContact = (s: string) => s.replace(new RegExp(EMAIL.source, "g"), "[이메일]").replace(new RegExp(PHONE.source, "g"), "[전화]");

// ---- 홈 점수(home-day-picks.ts에서 옮김) ----
// 가족 관련 줄은 재료에서 뺀다(사용자 11/09 지시: 가족 통화·가족 관련 내용은 재료·화면에 넣지 않는다).
export const FAMILY_WORDS = /가족|아내|남편|어머니|아버지|엄마|아빠|장모|장인|시댁|처가|부모님|시어머니|시아버지/;

// group(HOME-읽을만한글넓힘): 'news'(국내 뉴스) · 'opinion'(사설·칼럼) · 'foreign'(외국) · 'reads'(그 밖 읽을 거리 묶음 — 카탈로그 region이 위 셋이 아닌 것).
// paid: 유료 매체이거나 본문 상태가 유료벽(paywall). 둘 다 서버가 DB 줄(source_key·lang·state)과 카탈로그로만 정한다.
export type NewsGroup = "news" | "opinion" | "foreign" | "reads";
export type NewsRow = { id: string; title: string; publisher: string; summary: string; url: string; at: string; group?: NewsGroup; paid?: boolean; sourceKey?: string };
// 매체 키·언어 → 글 묶음. 카탈로그에 없는 키는 언어로만(한국어 밖 = 외국).
export function newsGroupOf(sourceKey: unknown, lang: unknown): NewsGroup {
  const src = newsSourceByKey(sourceKey);
  const region = src ? String(src.region) : "";
  if (region === "opinion") return "opinion";
  if (region === "foreign") return "foreign";
  if (region && region !== "domestic") return "reads";
  return typeof lang === "string" && lang && lang !== "ko" ? "foreign" : "news";
}
// 따로 읽을 읽을 거리 묶음 매체 키(국내 뉴스 밖: 사설·칼럼·외국·새 묶음). 카탈로그 한 곳이 정한다 — 묶음이 늘면 저절로 들어온다(ai-assist 재배포 필요).
const SOURCE_KEY = /^[a-z0-9][a-z0-9-]{1,39}$/;
// READ-큐레이션(2026-12-04): 취미·생활·책·문화·역사 묶음은 업무 읽을 거리 묶음과 따로 읽는다 — 같은 한도(120) 안에서 새 매체가 사설·칼럼·외국·AI 코딩 글을 밀어내지 않게.
export const READS_LEISURE_REGIONS: readonly string[] = Object.freeze(["life", "culture", "history"]);
export const READS_GROUP_KEYS: readonly string[] = Object.freeze(NEWS_CATALOG.filter((s) => String(s.region) !== "domestic" && !READS_LEISURE_REGIONS.includes(String(s.region))).map((s) => s.key));
export const READS_LEISURE_KEYS: readonly string[] = Object.freeze(NEWS_CATALOG.filter((s) => READS_LEISURE_REGIONS.includes(String(s.region))).map((s) => s.key));
// 읽은 뉴스 줄 → 보낼 재료 줄. 숨긴 글·제목 없는 글·비밀 모양 글은 뺀다. 연락처는 지운다. 원문 주소는 https만(아니면 빈 값).
export function toNewsRow(raw: unknown, workspaceId: string): NewsRow | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !UUID.test(r.id) || String(r.workspace_id).toLowerCase() !== workspaceId || r.hidden_at != null) return null;
  const title = unContact(short(typeof r.title_ko === "string" && r.title_ko.trim() ? r.title_ko : r.title, 120));
  if (!title) return null;
  const summary = unContact(short(r.summary, 200));
  if ([title, summary].some((s) => looksSecret(s))) return null;
  let url = "";
  try { const u = new URL(String(r.url || "")); if (u.protocol === "https:") url = u.href; } catch { /* 빈 값 */ }
  const atRaw = [r.published_at, r.created_at].find((v) => typeof v === "string" && Number.isFinite(Date.parse(v))) as string | undefined;
  const group = newsGroupOf(r.source_key, r.lang), paid = r.state === "paywall" || newsSourceByKey(r.source_key)?.paid === true;
  const sourceKey = typeof r.source_key === "string" && SOURCE_KEY.test(r.source_key) ? r.source_key : "";
  return { id: r.id.toLowerCase(), title, publisher: short(r.publisher, 40), summary, url, at: atRaw ? new Date(Date.parse(atRaw)).toISOString() : "", group, paid, sourceKey };
}

// ---- HOME-읽을만한글넓힘(사용자 2026-11-28: 아침 메일 '오늘 읽을 글' 대신 홈 '읽을 만한 글'로) ----
// 관심 주제: 사람마다 서버 표 app_now_interests(News '관심 주제'와 같은 표 — 새 저장소 없음)의 확정 주제 + 아래 기본 주제(그 사람이 뺀 것 제외).
// 기본 주제 이름은 화면 사본 app/home-read-topics.mjs DEFAULT_READ_TOPIC_NAMES와 같아야 한다(시험이 본다). 낱말(words)은 서버만 쓴다(먼저 줄이기용).
export type ReadTopic = { topic: string; words: string[] };
export const DEFAULT_READ_TOPICS: readonly ReadTopic[] = Object.freeze([
  { topic: "공공기관 정책", words: ["공공기관", "총인건비", "정원", "경영평가", "공운법", "공공기관운영법", "공기업", "노사관계", "공공부문"] },
  { topic: "철도·공공교통", words: ["철도", "지하철", "민자", "코레일", "도시철도", "공공교통", "대중교통", "KTX", "SRT", "민영화", "railway", "transit"] },
  { topic: "노동", words: ["노동", "노조", "파업", "산업안전", "중대재해", "산별", "노동법", "노란봉투", "단체교섭", "labor", "labour", "union", "strike", "worker"] },
  { topic: "한국 정치·정책", words: ["국회", "정부", "대통령", "정당", "선거", "예산", "개헌", "정책"] },
  { topic: "국제 정세·정치경제", words: ["신자유주의", "민영화", "복지국가", "불평등", "국제", "세계", "미국", "중국", "유럽", "관세", "neoliberal", "inequality", "welfare"] },
  { topic: "역사", words: ["역사", "현대사", "노동운동사", "세계사", "history"] },
  { topic: "아스날", words: ["아스날", "아스널", "아르테타", "Arsenal", "Arteta"] },
  { topic: "AI 코딩", words: ["바이브 코딩", "AI 코딩", "코딩", "LLM", "에이전트", "Claude", "Cursor", "Copilot", "vibe coding", "coding agent"] },
  { topic: "해외축구 전술", words: ["전술", "프리미어리그", "챔피언스리그", "Premier League", "tactics", "tactical", "football", "soccer"] },
].map((t) => Object.freeze({ topic: t.topic, words: Object.freeze([...t.words]) as unknown as string[] })));
export const topicKey = (s: string) => s.replace(/\s+/g, "").toLowerCase();
// 서버 표 줄들({topic, state}) → 쓸 관심 주제. 확정 주제 + 기본 주제(뺀 것 'dropped' 제외), 같은 이름은 한 번, 최대 20개.
// 확정 주제 낱말은 주제 이름과 그 안의 2자 이상 낱말. 확정 주제가 기본 주제와 이름이 같으면 기본 낱말을 쓴다.
export const READ_TOPICS_MAX = 20;
export function readTopics(rows: unknown): ReadTopic[] {
  const list = Array.isArray(rows) ? rows : [];
  const dropped = new Set<string>(), mine: string[] = [];
  for (const r of list) {
    if (!r || typeof r !== "object") continue;
    const { topic, state } = r as Record<string, unknown>;
    const t = cleanCtx(topic, 30);
    if (!t) continue;
    if (state === "dropped") dropped.add(topicKey(t));
    else if (state === "confirmed") mine.push(t);
  }
  const out: ReadTopic[] = [], seen = new Set<string>();
  const push = (t: ReadTopic) => { const k = topicKey(t.topic); if (!k || seen.has(k) || out.length >= READ_TOPICS_MAX) return; seen.add(k); out.push(t); };
  for (const t of mine) {
    const def = DEFAULT_READ_TOPICS.find((d) => topicKey(d.topic) === topicKey(t));
    push(def ?? { topic: t, words: [...new Set([t, ...t.split(/[\s·,/()]+/).filter((w) => chars(w) >= 2)])] });
  }
  for (const d of DEFAULT_READ_TOPICS) if (!dropped.has(topicKey(d.topic))) push(d);
  return out;
}
// 글이 맞는 관심 주제(제목·요약 글자에 그 주제 낱말이 들어 있음, 대소문자·띄어쓰기 무시). 최대 2개.
export function topicsOf(row: Pick<NewsRow, "title" | "summary">, topics: readonly ReadTopic[]): string[] {
  const hay = topicKey(`${row.title} ${row.summary}`), out: string[] = [];
  for (const t of topics) {
    if (t.words.some((w) => { const k = topicKey(w); return chars(k) >= 2 && hay.includes(k); })) out.push(t.topic);
    if (out.length >= 2) break;
  }
  return out;
}
// 속보·단신·사진·인사·부고·보도자료 받아쓰기 같은 짧은 글(장문 아님) — 재료에서 뺀다.
export const BRIEF_TITLE = /[\[［【(]\s*(?:속보|1보|2보|종합\s?\d*보|포토|사진|영상|화보|부고|인사|알림|게시판|헤드라인|오늘의\s?운세|날씨|단신|보도자료|Breaking|PHOTO|VIDEO)\s*[\]］】)]|^\s*(?:속보|부고|인사|포토|사진)\s*[:·|]|오늘의\s?운세|^\s*\[?\s*날씨\s*\]?\s/i;
export const isBrief = (title: string) => BRIEF_TITLE.test(title);
// 같은 글인지 보는 제목 열쇠(띄어쓰기·문장부호 무시).
export const titleKeyOf = (t: unknown) => typeof t === "string" ? t.replace(/[\s\p{P}\p{S}]/gu, "").toLowerCase() : "";
// 지난 이레 홈에 보여 준 글(서버 표 app_home_day_picks의 reads) → 뺄 id·제목 열쇠.
export function seenReads(rows: unknown): { ids: Set<string>; titles: Set<string> } {
  const ids = new Set<string>(), titles = new Set<string>();
  for (const r of Array.isArray(rows) ? rows : []) {
    const reads = r && typeof r === "object" ? (r as Record<string, unknown>).reads : null;
    for (const p of Array.isArray(reads) ? reads : []) {
      if (!p || typeof p !== "object") continue;
      const { id, title } = p as Record<string, unknown>;
      if (typeof id === "string" && UUID.test(id)) ids.add(id.toLowerCase());
      const k = titleKeyOf(title);
      if (k) titles.add(k);
    }
  }
  return { ids, titles };
}
export type ReadCandidate = NewsRow & { topics: string[]; score: number };
// 서버가 먼저 줄이기: 짧은 글·지난 이레 본 글 빼고, 같은 제목은 하나만, 점수 높은 차례(같으면 새 글 먼저)로 최대 max개.
// 점수: 담당조직·사업영역·일정 이름이 글에 있으면 +3, 관심 주제 하나마다 +2(둘까지), 사설·칼럼 +3, 외국·읽을 거리 묶음 +2, 요약이 길면(120자~) +1, 유료 -3.
// 외국 글은 DAY_FOREIGN_SEND 자리까지(한국 글이 모자라면 더). 담당조직·사업 이름 맞추기는 띄어쓰기·대소문자 무시 글자 맞춤.
// HOME-읽을거리평가: taste(내 👍·👎, ratingTaste)가 있으면 — 👎 받은 글과 같은 제목은 빼고, 매체(평가 합 +1마다 +1, 둘까지 / -1마다 -2, 넷까지)·
//   묶음(합이 양수 +1, 음수 -1)·관심 주제(그 주제 평가 합이 양수 +1, 음수 -2)만큼 점수를 더한다. 평가가 없으면 예전과 같다.
export function rankReads(rows: NewsRow[], { topics = [], names = [], seen = { ids: new Set<string>(), titles: new Set<string>() }, max = DAY_NEWS_MAX, taste = null }:
  { topics?: readonly ReadTopic[]; names?: unknown[]; seen?: { ids: Set<string>; titles: Set<string> }; max?: number; taste?: RatingTaste | null } = {}): ReadCandidate[] {
  const nameKeys = [...new Set((names || []).map((n) => topicKey(cleanCtx(n, 80))).filter((k) => chars(k) >= 3))]; // 두 글자 이름(회의 등)은 너무 흔해 보지 않는다
  const pool: ReadCandidate[] = [], keys = new Set<string>();
  for (const r of rows) {
    if (isBrief(r.title) || seen.ids.has(r.id)) continue;
    const k = titleKeyOf(r.title);
    if (!k || seen.titles.has(k) || keys.has(k) || taste?.dislikedKeys.has(k)) continue;
    keys.add(k);
    const hay = topicKey(`${r.title} ${r.summary}`), hit = topicsOf(r, topics);
    let score = hit.length * 2;
    if (nameKeys.some((n) => hay.includes(n))) score += 3;
    if (r.group === "opinion") score += 3;
    else if (r.group === "foreign" || r.group === "reads") score += 2;
    if (chars(r.summary) >= 120) score += 1;
    if (r.paid) score -= 3;
    if (taste) score += tasteScore(r, hit, taste);
    pool.push({ ...r, topics: hit, score });
  }
  const order = (a: ReadCandidate, b: ReadCandidate) => b.score - a.score || (b.at > a.at ? 1 : b.at < a.at ? -1 : 0);
  pool.sort(order);
  // 외국 글은 DAY_FOREIGN_SEND 자리까지 — 한국 글 자리가 남으면(한국 글이 모자라면) 외국 글로 더 채운다.
  const pick = new Set(pool.filter((r) => r.group === "foreign").slice(0, DAY_FOREIGN_SEND).map((r) => r.id));
  for (const r of pool) { if (pick.size >= max) break; if (r.group !== "foreign") pick.add(r.id); }
  for (const r of pool) { if (pick.size >= max) break; pick.add(r.id); }
  return pool.filter((r) => pick.has(r.id)).slice(0, max);
}

// ---- HOME-읽을거리평가(사용자 2026-11-28 07:04 "왼쪽 스와이프 할 땐 엄지척 엄지다운 버튼 추가 학습해서 추후 추천에 반영") ----
// 사람별 표 app_read_ratings(owner RLS, 글 id·평가·시각만)의 최근 평가 + 공용 글 표(app_news_articles·app_outside_articles)의 제목·매체 키.
// 서버가 먼저 줄이기(rankReads)에 쓰고, AI 재료 머리에 '좋아한 글 예·싫어한 글 예'(제목만, 각각 최대 DAY_RATING_EXAMPLES개)를 붙인다. AI 호출 횟수는 그대로.
export const DAY_RATINGS_READ_MAX = 200; // 읽는 최근 평가 수
export const DAY_RATINGS_LOOKUP_MAX = 100; // 그 가운데 제목·매체를 찾아보는 수(최근 것부터)
export const DAY_RATING_EXAMPLES = 5;
export type ReadRating = { rating: 1 | -1; title: string; sourceKey: string; group: NewsGroup | null };
export type RatingTaste = { sources: Map<string, number>; groups: Map<NewsGroup, number>; topics: Map<string, number>; dislikedKeys: Set<string>; liked: string[]; disliked: string[] };
// 평가 줄들(최근 것 먼저) + 공용 글 줄들 → 평가 목록. 내 작업공간 줄·값 -1/1·찾은 글만. 제목은 재료와 같은 검사(연락처 지우기·비밀 모양·가족 낱말 버림).
export function readRatingsOf(rows: unknown, news: unknown, outside: unknown, workspaceId: string): ReadRating[] {
  const byId = (list: unknown, kind: "news" | "outside") => {
    const m = new Map<string, ReadRating>();
    for (const a of Array.isArray(list) ? list : []) {
      if (!a || typeof a !== "object") continue;
      const r = a as Record<string, unknown>;
      if (typeof r.id !== "string" || !UUID.test(r.id)) continue;
      const title = cleanCtx(typeof r.title_ko === "string" && r.title_ko.trim() ? r.title_ko : r.title, 80);
      if (!title) continue;
      const key = typeof r.source_key === "string" && SOURCE_KEY.test(r.source_key) ? r.source_key : "";
      m.set(r.id.toLowerCase(), { rating: 1, title, sourceKey: key, group: kind === "news" ? newsGroupOf(r.source_key, r.lang) : null });
    }
    return m;
  };
  const n = byId(news, "news"), o = byId(outside, "outside"), out: ReadRating[] = [];
  for (const raw of Array.isArray(rows) ? rows : []) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    if (String(r.workspace_id).toLowerCase() !== workspaceId || (r.rating !== 1 && r.rating !== -1)) continue;
    const hit = typeof r.news_article_id === "string" ? n.get(r.news_article_id.toLowerCase()) : typeof r.outside_article_id === "string" ? o.get(r.outside_article_id.toLowerCase()) : undefined;
    if (hit) out.push({ ...hit, rating: r.rating });
  }
  return out;
}
// 평가 목록 → 매체·묶음·관심 주제별 합(좋아요 +1, 별로예요 -1), 별로예요 받은 제목 열쇠, 예로 보일 제목(최근 것부터 각각 최대 DAY_RATING_EXAMPLES개).
export function ratingTaste(ratings: readonly ReadRating[], topics: readonly ReadTopic[] = []): RatingTaste | null {
  if (!ratings.length) return null;
  const t: RatingTaste = { sources: new Map(), groups: new Map(), topics: new Map(), dislikedKeys: new Set(), liked: [], disliked: [] };
  const add = <K>(m: Map<K, number>, k: K, v: number) => m.set(k, (m.get(k) || 0) + v);
  for (const r of ratings) {
    if (r.sourceKey) add(t.sources, r.sourceKey, r.rating);
    if (r.group) add(t.groups, r.group, r.rating);
    for (const topic of topicsOf({ title: r.title, summary: "" }, topics)) add(t.topics, topic, r.rating);
    const list = r.rating === 1 ? t.liked : t.disliked;
    if (list.length < DAY_RATING_EXAMPLES && !list.includes(r.title)) list.push(r.title);
    if (r.rating === -1) { const k = titleKeyOf(r.title); if (k) t.dislikedKeys.add(k); }
  }
  return t;
}
// 글 하나의 평가 점수(rankReads가 더한다).
export function tasteScore(r: Pick<NewsRow, "sourceKey" | "group">, hit: readonly string[], taste: RatingTaste): number {
  let score = 0;
  const src = r.sourceKey ? taste.sources.get(r.sourceKey) || 0 : 0;
  if (src > 0) score += Math.min(2, src); else if (src < 0) score += Math.max(-4, src * 2);
  const grp = taste.groups.get(r.group || "news") || 0;
  if (grp > 0) score += 1; else if (grp < 0) score -= 1;
  for (const topic of hit) { const v = taste.topics.get(topic) || 0; if (v > 0) score += 1; else if (v < 0) score -= 2; }
  return score;
}

export const cleanCtx = (v: unknown, n: number): string => {
  const s = unContact(short(v, n));
  return s && !looksSecret(s) && !FAMILY_WORDS.test(s) ? s : "";
};

// ---- 추천(READ-추천 ②, 설계 4-1절) — 홈 점수 위에 더하는 것 ----
// 홈(home_day_picks)은 아래를 부르지 않는다. 읽기 › 추천(ai-assist read_recs)만 쓴다.

export const REC_SIZES: readonly number[] = Object.freeze([10, 12, 15, 20]); // 하루 개수(view_prefs.rec_size, DB 검사 20261201170100과 같은 값)
export const REC_SIZE_DEFAULT = 15; // 사용자 결정 2026-11-29(설계 10절 3번)
export const REC_MAX = 20; // DB 검사 app_home_day_picks_recs_check와 같음
export const REC_KEYWORD_SCORE = 2; // 관심 키워드(관심 주제) 걸림 하나당 — 추천은 세 번째 주제까지(최대 +6)
export const REC_KEYWORD_TOPICS = 3;
export const REC_AVOID_SCORE = -8; // 제외 키워드 걸림 하나당(사실상 빠짐)
export const REC_SIGNAL_SCORE = 1; // 별표·보관·메모한 글의 매체 +1 / '관심 없음' 받은 매체 -1(최근 60일 반응 기록)
export const REC_SIGNAL_BACK_DAYS = 60;
export const REC_FOREIGN_MIN = 2; // 묶음 안 외국 글 자리 2~3(있을 때만)
export const REC_FOREIGN_MAX = 3;
export const REC_OPINION_MIN = 3; // 묶음 안 분류별 최소 자리(2026-12-08 사용자 결정): 사설·칼럼 3
export const REC_ORG_MIN = 2; // 단체 글(사회운동 글, type=outside) 2~3(있을 때만)
export const REC_ORG_MAX = 3;
export const REC_WHY_CHARS = 40;
export const REC_AVOID_MAX = 30; // 제외 키워드 최대 수(읽는 줄 상한)

// 하루 개수: 내 프로필 view_prefs.rec_size가 10·12·15·20이면 그 값, 아니면 15.
export function recSizeOf(viewPrefs: unknown): number {
  const v = viewPrefs && typeof viewPrefs === "object" && !Array.isArray(viewPrefs) ? (viewPrefs as Record<string, unknown>).rec_size : undefined;
  return typeof v === "number" && REC_SIZES.includes(v) ? v : REC_SIZE_DEFAULT;
}

// 관심 칩 줄(app_now_interests, place read) → 관심 주제(side like, readTopics 그대로)와 제외 낱말(side avoid, state confirmed).
// 다른 곳(place brief·basket…)·규칙(side rule) 줄은 쓰지 않는다. 제외 낱말은 주제 이름과 그 안의 2자 이상 낱말.
export function recKeywords(rows: unknown): { topics: ReadTopic[]; avoid: string[] } {
  const list = (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r === "object" && (r as Record<string, unknown>).place === "read") as Record<string, unknown>[];
  const topics = readTopics(list.filter((r) => r.side === "like"));
  const avoid: string[] = [], seen = new Set<string>();
  for (const r of list) {
    if (r.side !== "avoid" || r.state !== "confirmed" || avoid.length >= REC_AVOID_MAX) continue;
    const t = cleanCtx(r.topic, 30);
    if (!t) continue;
    for (const w of [t, ...t.split(/[\s·,/()]+/)]) {
      const k = topicKey(w);
      if (chars(k) >= 2 && !seen.has(k)) { seen.add(k); avoid.push(w.trim()); }
    }
  }
  return { topics, avoid };
}
// 글이 걸리는 제외 낱말 수.
export function avoidHits(row: Pick<NewsRow, "title" | "summary">, avoid: readonly string[]): number {
  const hay = topicKey(`${row.title} ${row.summary}`);
  return avoid.filter((w) => { const k = topicKey(w); return chars(k) >= 2 && hay.includes(k); }).length;
}

// 반응 기록(app_news_now_signals·app_outside_now_signals, 최근 것 먼저) + 그 글의 매체 키 → 매체 점수와 '관심 없음' 글 id.
// 별표·보관·메모(star·archive·memo) 받은 글의 매체 +1, 관심 없음(dismiss) 받은 매체 -1. 같은 글은 가장 최근 dismiss/undismiss만 본다.
export type RecSignals = { sources: Map<string, number>; dismissed: Set<string> };
export function recSignals(rows: unknown, sourceOf: ReadonlyMap<string, string>, workspaceId: string): RecSignals {
  const plus = new Set<string>(), minus = new Set<string>(), dismissed = new Set<string>(), decided = new Set<string>();
  for (const raw of Array.isArray(rows) ? rows : []) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    if (String(r.workspace_id).toLowerCase() !== workspaceId || typeof r.article_id !== "string" || !UUID.test(r.article_id)) continue;
    const id = r.article_id.toLowerCase(), src = sourceOf.get(id) || "";
    if (r.action === "dismiss" || r.action === "undismiss") {
      if (!decided.has(id)) { decided.add(id); if (r.action === "dismiss") { dismissed.add(id); if (src) minus.add(src); } }
    } else if ((r.action === "star" || r.action === "archive" || r.action === "memo") && src) plus.add(src);
  }
  const sources = new Map<string, number>();
  for (const s of new Set([...plus, ...minus])) {
    const v = (plus.has(s) ? REC_SIGNAL_SCORE : 0) - (minus.has(s) ? REC_SIGNAL_SCORE : 0);
    if (v) sources.set(s, v);
  }
  return { sources, dismissed };
}

// 공용 글 표 줄(app_news_articles·app_outside_articles) → 재료 줄. 검사는 홈과 같은 toNewsRow(제목·요약 연락처 지우기·비밀 모양 버림·https만).
// 사회운동 글(outside)은 매체 카탈로그 밖이라 묶음을 '읽을 거리'(한국어 밖은 '외국')로 둔다.
export type RecType = "news" | "outside";
export type RecRow = NewsRow & { type: RecType };
const SHARED = "shared-table";
export function articleRow(raw: unknown, type: RecType): RecRow | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const row = toNewsRow({ id: r.id, workspace_id: SHARED, hidden_at: null, title: r.title, title_ko: r.title_ko,
    summary: type === "news" ? r.summary : r.summary_ko, publisher: type === "news" ? r.publisher : "", url: r.url,
    published_at: r.published_at, created_at: type === "news" ? r.created_at : r.fetched_at,
    source_key: r.source_key, lang: r.lang, state: type === "news" ? r.state : null }, SHARED);
  if (!row) return null;
  if (type === "outside") { row.group = typeof r.lang === "string" && r.lang && r.lang !== "ko" ? "foreign" : "reads"; row.paid = false; }
  return { ...row, type };
}

export type RecCandidate = RecRow & { topics: string[]; score: number; why: string; avoided: number };
export type RecOptions = { topics?: readonly ReadTopic[]; names?: unknown[]; seen?: { ids: Set<string>; titles: Set<string> }; taste?: RatingTaste | null; avoid?: readonly string[]; signals?: RecSignals | null };
// 점수 매기기: 홈 rankReads(짧은 글·본 글·별로예요 제목 빼기·같은 제목 하나·홈 점수) 전부 → 추천 점수 더하기
//   (세 번째 관심 주제 +2, 제외 낱말 하나당 -8, 반응 매체 ±1). 이유 한 줄은 점수에 가장 크게 기여한 두 가지로 서버가 만든다(AI 없음).
export function scoreRecs(rows: RecRow[], o: RecOptions = {}): RecCandidate[] {
  const seen = o.seen ?? { ids: new Set<string>(), titles: new Set<string>() };
  const dismissed = o.signals?.dismissed ?? new Set<string>();
  const base = rankReads(rows.filter((r) => !dismissed.has(r.id)), { topics: o.topics, names: o.names, seen, taste: o.taste ?? null, max: Number.MAX_SAFE_INTEGER });
  const nameKeys = [...new Set((o.names || []).map((n) => topicKey(cleanCtx(n, 80))).filter((k) => chars(k) >= 3))];
  const out: RecCandidate[] = [];
  for (const b of base) {
    const r = b as ReadCandidate & { type: RecType };
    const parts: [string, number][] = [];
    let score = r.score;
    const extra = topicsOf(r, (o.topics || []).filter((t) => !r.topics.includes(t.topic))).slice(0, Math.max(0, REC_KEYWORD_TOPICS - r.topics.length));
    const topics = [...r.topics, ...extra];
    score += extra.length * REC_KEYWORD_SCORE;
    for (const t of topics) parts.push([t, REC_KEYWORD_SCORE + ((o.taste?.topics.get(t) || 0) > 0 ? 1 : 0)]);
    const hay = topicKey(`${r.title} ${r.summary}`);
    if (nameKeys.some((n) => hay.includes(n))) parts.push(["내 담당 일", 3]);
    if (r.group === "opinion") parts.push(["사설·칼럼", 3]);
    else if (r.group === "foreign") parts.push(["외국 글", 2]);
    else if (r.group === "reads") parts.push(["읽을 거리 묶음", 2]);
    const src = r.sourceKey ? o.taste?.sources.get(r.sourceKey) || 0 : 0;
    if (src > 0) parts.push(["좋아한 매체", Math.min(2, src)]);
    const sig = r.sourceKey ? o.signals?.sources.get(r.sourceKey) || 0 : 0;
    score += sig;
    if (sig > 0) parts.push(["자주 저장한 매체", sig]);
    if (chars(r.summary) >= 120) parts.push(["긴 글", 1]);
    const avoided = avoidHits(r, o.avoid || []);
    score += avoided * REC_AVOID_SCORE;
    const why = [...parts].sort((a, b) => b[1] - a[1]).slice(0, 2).map((p) => p[0]).join(" · ");
    out.push({ ...r, topics, score, avoided, why: [...(why || "새 글")].slice(0, REC_WHY_CHARS).join("") });
  }
  return out.sort((a, b) => b.score - a.score || (b.at > a.at ? 1 : b.at < a.at ? -1 : 0));
}

// 묶음 고르기(설계 4-1): 먼저 분류별 최소 자리(사설·칼럼 3 → 외국 2 → 단체 글 2)를 점수 차례로 채우고(후보가 모자라면 있는 만큼),
// 나머지는 점수 차례로 size개까지. 한 매체는 묶음의 1/3까지, 외국 글·단체 글은 3개까지(자리가 남으면 상한을 풀어 채운다).
// size가 작으면 최소 자리도 size를 넘지 못한다(하루 개수 rec_size 그대로). 같은 제목은 scoreRecs가 이미 하나만 남겼다.
// 분류는 기존 값 재사용(새 표·칸 없음): type='outside' → 단체 글, group='opinion' → 사설·칼럼, group='foreign' → 외국.
// 제외 키워드에 걸린 글(avoided)은 다른 글로 다 채우지 못할 때만 맨 마지막에 넣는다(상한 때문에 앞으로 끼어들지 않게).
export type RecCategory = "opinion" | "foreign" | "org" | "other";
export const recCategoryOf = (r: Pick<RecCandidate, "type" | "group">): RecCategory =>
  r.type === "outside" ? "org" : r.group === "opinion" ? "opinion" : r.group === "foreign" ? "foreign" : "other";
export function pickRecs(pool: RecCandidate[], size: number): RecCandidate[] {
  const n = Math.max(0, Math.min(REC_MAX, Math.floor(size)));
  const cap = Math.max(1, Math.floor(n / 3));
  const picked = new Set<string>(), bySource = new Map<string, number>();
  let foreign = 0, org = 0;
  const srcOf = (r: RecCandidate) => r.sourceKey || r.publisher || "";
  const fits = (r: RecCandidate) => (!srcOf(r) || (bySource.get(srcOf(r)) || 0) < cap)
    && (r.group !== "foreign" || foreign < REC_FOREIGN_MAX) && (r.type !== "outside" || org < REC_ORG_MAX);
  const add = (r: RecCandidate) => {
    picked.add(r.id);
    if (srcOf(r)) bySource.set(srcOf(r), (bySource.get(srcOf(r)) || 0) + 1);
    if (r.group === "foreign") foreign++;
    if (r.type === "outside") org++;
  };
  const clean = pool.filter((r) => !r.avoided);
  const mins: [RecCategory, number][] = [["opinion", REC_OPINION_MIN], ["foreign", REC_FOREIGN_MIN], ["org", REC_ORG_MIN]];
  for (const [cat, min] of mins) {
    let got = 0;
    for (const r of clean) { if (picked.size >= n || got >= min) break; if (recCategoryOf(r) === cat && fits(r)) { add(r); got++; } }
  }
  for (const r of clean) { if (picked.size >= n) break; if (!picked.has(r.id) && fits(r)) add(r); }
  for (const r of clean) { if (picked.size >= n) break; if (!picked.has(r.id)) add(r); }
  for (const r of pool) { if (picked.size >= n) break; if (!picked.has(r.id)) add(r); }
  return pool.filter((r) => picked.has(r.id));
}

// 저장 모양(app_home_day_picks.recs): 글 종류·id·점수·이유 한 줄만(제목·주소는 화면이 공용 글 표에서 읽는다).
export type RecItem = { type: RecType; id: string; score: number; why: string };
export const recItemOf = (r: RecCandidate): RecItem => ({ type: r.type, id: r.id, score: Math.round(r.score), why: r.why });
// 저장된 줄 → 화면에 돌려줄 묶음(모양이 틀린 항목은 버림, 최대 20).
export function recItems(v: unknown): RecItem[] {
  const out: RecItem[] = [];
  for (const x of Array.isArray(v) ? v : []) {
    if (!x || typeof x !== "object" || out.length >= REC_MAX) continue;
    const r = x as Record<string, unknown>;
    if ((r.type !== "news" && r.type !== "outside") || typeof r.id !== "string" || !UUID.test(r.id)) continue;
    if (typeof r.score !== "number" || !Number.isFinite(r.score) || typeof r.why !== "string") continue;
    out.push({ type: r.type, id: r.id.toLowerCase(), score: r.score, why: [...r.why].slice(0, REC_WHY_CHARS).join("") });
  }
  return out;
}
// 지난 며칠 묶음에 이미 넣은 글 id(같은 글이 날마다 다시 나오지 않게).
export function recSeenIds(rows: unknown): Set<string> {
  const ids = new Set<string>();
  for (const r of Array.isArray(rows) ? rows : []) for (const it of recItems(r && typeof r === "object" ? (r as Record<string, unknown>).recs : null)) ids.add(it.id);
  return ids;
}
