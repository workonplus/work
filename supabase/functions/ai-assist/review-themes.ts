// 돌아보기 웹진(v:2, 요청 4878, docs/design/review-week-days.md)의 글쓰기 ②: 지시문·답 형식·답 검사. 순수 함수, 입출력은 handler.ts runReviewReport.
// - ① 주마다 사실 뽑기는 review-report.ts 그대로. 여기는 제목 후보(3~5)와 주제 기사(덩어리)를 쓴다. 부제는 쓰지 않는다(사람만 쓴다).
// - 검사는 지금 보고서와 같다: 문단마다 근거 사실 번호, 근거 날짜에 없는 날짜·요일, 앞날·오늘 일을 일어난 일로 쓴 문장, 기록에 없는 퍼센트·상태는 버린다.
// - 사진은 서버가 준 번호만 받는다(모르는 번호는 버림). 한 사진은 한 번만 쓴다.
// - 덩어리 id는 서버가 붙인다. 사람이 마무리한 덩어리(keep)는 다시 쓰지 않는다.
import { OWNER_ROLE } from "./owner-role.ts";
import { chars } from "./evidence.ts";
import { maskSecret } from "./note-secret.ts";
import { privateLine } from "../_shared/review-private.mjs";
import { oneLine, sayDay, WEEK, weekday } from "./review-dates.ts";
import type { CalendarFill } from "./review-rules.ts";
import type { ReviewKeep, ReviewPhoto, ReviewRewrite } from "./review-webzine-request.ts";
import {
  BANNED, type CheckContext, clean, closed, type Fact, factLine, flat, label, list, materialText, mergeDays, object, ownTitle, prose, rows, S, SAFE, sentenceOk, type WeekFacts, writeMaterial,
} from "./review-report.ts";

export const THEME_LIMITS = Object.freeze({ titles: 5, month: 5, week: 3, title: 30, paragraph: 320, paragraphs: 4, photos: 3, rewriteChars: 24000, rewriteLine: 200, writeTokens: 6000, rewriteTokens: 2500 });
export type ThemeBlock = { t: "text"; text: string } | { t: "photo"; photo: { ref: string; day: string } };
export type Theme = { id: string; title: string; body: ThemeBlock[] };
export type WebzineReport = { titles: string[]; themes: Theme[]; days: Record<string, string>; moods: Record<string, "good" | "hard">; cont: string[] };

const STYLE = [
  "문단마다 facts에 근거 사실 번호를 단다. 날짜와 요일은 그 번호의 날짜 그대로 쓰고, '주말'은 그 날짜가 주말일 때만 쓴다. 번호 없는 문단은 버려진다.",
  "'누가'가 '나'인 사실만 사용자가 한 일로 쓴다. '다른 사람'·'모름'인 사실은 그 조직이나 그 일을 주어로 쓴다('가 거래처가 합의했다'). 사용자가 갔다·참석했다고 쓰지 않는다.",
  "말투: 사용자가 스스로 쓴 일기처럼 짧고 담담하게 '~했다'·'~였다'로 맺는다. '~했습니다'·'~입니다' 같은 높임말과 '나는'·'저는'으로 시작하는 말을 쓰지 않는다. '진행하였다'·'실시되었다' 같은 보고 말투, 교훈·격려·칭찬, '바빴지만 알찬' 같은 어느 때나 맞는 말을 쓰지 않는다. 앞으로 있을 일은 '~할 예정이다'로만 쓴다.",
  "body: kind가 text면 text에 1~3문장 문단을, facts에 근거를 쓰고 photo는 0. kind가 photo면 photo에 '사진' 목록의 번호를 쓰고 text는 빈 글, facts는 빈 목록. 그 문단의 날짜·일과 맞는 사진만 그 문단 뒤에 넣고, 맞는 사진이 없으면 넣지 않는다. 같은 사진을 두 번 쓰지 않는다. 사진에 보이는 것을 지어 쓰지 않는다.",
  BANNED,
];
export const REVIEW_THEMES_INSTRUCTIONS = [
  "너는 " + OWNER_ROLE + " 혼자 볼 '돌아보기 웹진'의 초안을 쓴다. 읽으면 그 시간이 떠올라야 한다. 아래 번호 붙은 사실만 쓴다. 없는 사실·감정·숫자·이름·까닭을 만들지 않는다. " + SAFE,
  "titles: 표지 제목 후보 다섯(26자 안쪽, 서로 다르게). 그 기간에만 있던 일을 구체적으로 말한다. 좋은 예: '합의가 한꺼번에 왔고, 고향에서 쉬었다'. 나쁜 예: '일도 쉼도 놓치지 않은 한 달'. 기간 이름과 '돌아보기'는 쓰지 않는다. 부제는 쓰지 않는다.",
  "themes: 날짜 순 나열이 아니라 주제별 기사. 한 달은 3~5개, 한 주는 2~3개. ★★★인 일은 빠뜨리지 않고, 일과 사적인 일을 함께 다룬다. title은 그 기사에만 맞는 짧은 제목(16자 안쪽), body는 글 문단 1~3개와 그에 맞는 사진. 같은 일을 두 기사에 쓰지 않는다.",
  "'사람이 마무리한 기사' 목록이 있으면 그 일은 다시 쓰지 않는다.",
  ...STYLE,
].join("\n");
export const REVIEW_REWRITE_INSTRUCTIONS = [
  "너는 " + OWNER_ROLE + " 혼자 볼 '돌아보기 웹진'의 기사 한 덩어리를 요청대로 다시 쓴다. 아래 번호 붙은 사실만 쓴다. 없는 사실·감정·숫자·이름·까닭을 만들지 않는다. " + SAFE,
  "'요청' 한 줄은 길이·순서·초점·말투를 고치는 데만 쓴다. 요청에만 있고 사실 목록에 없는 일은 쓰지 않는다. '지금 글'은 고칠 대상일 뿐 근거가 아니다.",
  "'문단 하나만'이라고 적혀 있으면 body에 text 하나만 내고 title은 빈 글로 둔다. 아니면 title(16자 안쪽)과 body 전체를 다시 낸다. 지금 들어 있는 사진은 되도록 남긴다.",
  ...STYLE,
].join("\n");
const body = list(8, { kind: { type: "string", enum: ["text", "photo"] }, text: S, photo: { type: "integer" }, facts: { type: "array", maxItems: 8, items: { type: "integer" } } });
export const REVIEW_THEMES_SCHEMA = closed({
  titles: list(THEME_LIMITS.titles, { text: S, facts: { type: "array", maxItems: 8, items: { type: "integer" } } }),
  themes: list(6, { title: S, body }),
});
export const REVIEW_REWRITE_SCHEMA = closed({ title: S, body });

// ---- 재료 ----
// AI에는 ref(노트·파일 번호)를 보내지 않고 목록 순번만 보낸다. 옮기지 않는 이야기가 설명에 든 사진은 목록에서 뺀다.
export function photoList(photos: ReviewPhoto[]): ReviewPhoto[] {
  return photos.filter((p) => !privateLine(p.about)).map((p) => ({ ...p, about: materialText(p.about, 80) })).sort((a, b) => a.day.localeCompare(b.day));
}
const photoLines = (photos: ReviewPhoto[]) => (photos.length ? ["## 사진", ...photos.map((p, i) => `P${i + 1} = ${i + 1} | ${sayDay(p.day)}(${WEEK[weekday(p.day)]}) | ${p.about || "설명 없음"}`)] : []);
export function themesMaterial(facts: Fact[], c: CheckContext, photos: ReviewPhoto[], keep: ReviewKeep[]): string {
  const kept = keep.map((k) => materialText(k.title, 60)).filter(Boolean);
  return [writeMaterial(facts, c), ...photoLines(photos), ...(kept.length ? ["## 사람이 마무리한 기사(다시 쓰지 않는다)", ...kept.map((t) => `- ${t}`)] : [])].join("\n");
}
// 다시 쓰기는 사실 뽑기를 다시 부르지 않고 그 기간 기록 줄을 그대로 근거로 삼는다(AI 한 번). '지난 일정' 줄은 근거가 아니다.
export function lineFacts(c: CheckContext): Fact[] {
  const out: Omit<Fact, "id">[] = [];
  let left = THEME_LIMITS.rewriteChars;
  for (const [day, text] of [...c.material.days].sort(([a], [b]) => a.localeCompare(b))) {
    for (const line of text.split("\n")) {
      const m = /^\[([^\]]+)\] (.*)$/.exec(line);
      if (!m || m[1].startsWith("지난 일정")) continue;
      for (const part of m[2].split(" / ")) {
        const t = [...oneLine(part)].slice(0, THEME_LIMITS.rewriteLine).join("");
        if (!t || chars(t) > left) continue;
        left -= chars(t);
        out.push({ day, text: t, who: m[1] === "하루 기록" ? "me" : "other", kind: "work", big: 1, plan: false });
      }
    }
  }
  const told = c.lanes.told.map((t) => ({ day: t.day, text: t.text, who: "other" as const, kind: "work" as const, big: t.big ? 3 : 2, plan: t.plan }));
  return [...out, ...told].map((f, i) => ({ id: i + 1, ...f }));
}
export function rewriteMaterial(facts: Fact[], c: CheckContext, photos: ReviewPhoto[], r: ReviewRewrite): string {
  const now = r.text.map((t, i) => `(${i + 1}) ${materialText(maskSecret(t), 1200)}`);
  const has = r.refs.map((ref) => photos.findIndex((p) => p.ref === ref) + 1).filter((n) => n > 0);
  return [`오늘: ${c.today}`, `기간: ${c.period.from} ~ ${c.period.to}`, "## 사실", ...facts.map(factLine), ...photoLines(photos),
    "## 지금 글", `제목: ${materialText(r.title, 60)}`, ...now, ...(has.length ? [`지금 들어 있는 사진: ${has.join(", ")}`] : []),
    ...(r.part === null ? [] : [`문단 하나만: (${r.part + 1})`]), `요청: ${materialText(r.ask, 80)}`].join("\n");
}

// ---- 답 검사 ----
const citer = (facts: Fact[]) => {
  const byId = new Map(facts.map((f) => [f.id, f]));
  return (v: unknown): Fact[] | null => {
    const got = [...new Set((Array.isArray(v) ? v : []).filter((n): n is number => Number.isInteger(n)))].map((n) => byId.get(n));
    return got.length && got.every(Boolean) ? got as Fact[] : null;
  };
};
// 제목: 근거가 있고, 그 기간에만 맞는 말이고, 본문 문장과 같은 검사(앞날·오늘 일·상태)를 지나야 한다.
function headline(v: unknown, max: number, c: CheckContext, cited: Fact[], need: number): string {
  const on = cited.map((f) => f.day), s = label(v, max, c, on);
  return s && ownTitle(s, cited, c, need) && sentenceOk(s, c, on) ? s : "";
}
// 덩어리 내용: 근거 맞는 문단과 목록에 있는 사진만. used·shown은 덩어리 사이에도 되풀이를 막는다.
function blocks(v: unknown, c: CheckContext, cite: (v: unknown) => Fact[] | null, photos: ReviewPhoto[], used: Set<string>, shown: Set<string>): { body: ThemeBlock[]; cited: Fact[] } {
  const L = THEME_LIMITS, out: ThemeBlock[] = [], cited: Fact[] = [];
  let texts = 0, pics = 0;
  for (const b of rows(v)) {
    if (b.kind === "photo") {
      const p = Number.isInteger(b.photo) ? photos[(b.photo as number) - 1] : undefined;
      if (p && !shown.has(p.ref) && pics < L.photos) { shown.add(p.ref); pics++; out.push({ t: "photo", photo: { ref: p.ref, day: p.day } }); }
      continue;
    }
    const base = cite(b.facts);
    if (!base || texts >= L.paragraphs) continue;
    const text = prose(b.text, L.paragraph, c, base.map((f) => f.day));
    if (!text || used.has(flat(text))) continue;
    used.add(flat(text)); texts++; out.push({ t: "text", text }); cited.push(...base);
  }
  return { body: out, cited };
}
const newId = (taken: Set<string>) => {
  let id = "";
  do id = `t${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`; while (taken.has(id));
  taken.add(id);
  return id;
};
const hasText = (b: ThemeBlock[]) => b.some((x) => x.t === "text");
const gap = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b));

export function parseWebzineReport(raw: string, c: CheckContext & { facts: Fact[]; week: WeekFacts[]; fill: ReadonlyMap<string, CalendarFill>; photos: ReviewPhoto[]; keep: ReviewKeep[] }): WebzineReport | null {
  const d = object(raw), L = THEME_LIMITS;
  if (!d || ![d.titles, d.themes].every(Array.isArray)) return null;
  const cite = citer(c.facts), used = new Set<string>(), shown = new Set<string>(), ids = new Set(c.keep.map((k) => k.id));
  const titles: string[] = [];
  for (const t of rows(d.titles)) {
    const base = cite(t.facts), s = base ? headline(t.text, 40, c, base, 2) : "";
    if (s && !titles.some((x) => flat(x) === flat(s)) && titles.length < L.titles) titles.push(s);
  }
  const max = c.period.unit === "month" ? L.month : L.week, themes: (Theme & { days: string[] })[] = [], told = new Set<number>();
  for (const v of rows(d.themes)) {
    if (themes.length >= max) break;
    const got = blocks(v.body, c, cite, c.photos, used, shown), name = clean(v.title);
    if (!hasText(got.body) || c.keep.some((k) => k.title && flat(k.title) === flat(name))) continue;
    for (const f of got.cited) told.add(f.id);
    themes.push({ id: newId(ids), title: headline(name, L.title, c, got.cited, 1), body: got.body, days: got.cited.map((f) => f.day) });
  }
  // 마무리한 덩어리가 있으면 무엇이 거기 담겼는지 서버는 모르므로 채우지 않는다(같은 일이 두 번 나오지 않게).
  if (!c.keep.length) {
    if (!themes.length) {
      // 검사에서 기사가 다 빠지면 주마다 사실 문장을 그대로 담은 덩어리를 만든다.
      for (const w of c.material.weeks) {
        const got = c.facts.filter((f) => !f.plan && f.day >= w.from && f.day <= w.to && (f.big >= 2 || f.kind === "life")).slice(0, L.paragraphs);
        if (got.length && themes.length < max) themes.push({ id: newId(ids), title: "", body: got.map((f) => ({ t: "text", text: f.text })), days: got.map((f) => f.day) });
      }
    } else {
      // 큰 일(★★★)이 빠졌으면 날짜가 가장 가까운 기사에 사실 문장을 그대로 더한다.
      for (const f of c.facts.filter((x) => !x.plan && x.big === 3 && !told.has(x.id))) {
        const near = themes.filter((t) => t.body.filter((b) => b.t === "text").length < L.paragraphs)
          .sort((a, b) => Math.min(...a.days.map((x) => gap(x, f.day))) - Math.min(...b.days.map((x) => gap(x, f.day))))[0];
        if (near && !near.body.some((b) => b.t === "text" && flat(b.text).includes(flat(f.text)))) near.body.push({ t: "text", text: f.text });
      }
    }
  }
  const written = mergeDays(c.week.flatMap((w) => w.days), c.fill), days: Record<string, string> = {}, moods: Record<string, "good" | "hard"> = {};
  for (const x of written) { if (x.word) days[x.day] = x.word; if (x.mood !== "none") moods[x.day] = x.mood; }
  if (!themes.length && !c.keep.length) return null;
  return { titles, themes: themes.map(({ days: _days, ...t }) => t), days, moods, cont: written.filter((x) => x.cont).map((x) => x.day) };
}

export type Rewritten = { id: string; part: number; text: string } | { id: string; title: string; body: ThemeBlock[] };
// 다시 쓰기 답. 검사를 지난 글이 없으면 null(지금 글을 그대로 둔다).
export function parseRewrite(raw: string, c: CheckContext, facts: Fact[], photos: ReviewPhoto[], r: ReviewRewrite): Rewritten | null {
  const d = object(raw);
  if (!d || !Array.isArray(d.body)) return null;
  const got = blocks(d.body, c, citer(facts), photos, new Set(), new Set());
  if (!hasText(got.body)) return null;
  if (r.part !== null) {
    const first = got.body.find((b) => b.t === "text") as { t: "text"; text: string };
    return { id: r.id, part: r.part, text: first.text };
  }
  // 지금 넣어 둔 사진은 AI가 빠뜨려도 잃지 않는다.
  for (const ref of r.refs) {
    const p = photos.find((x) => x.ref === ref);
    if (p && !got.body.some((b) => b.t === "photo" && b.photo.ref === ref)) got.body.push({ t: "photo", photo: { ref: p.ref, day: p.day } });
  }
  return { id: r.id, title: headline(d.title, THEME_LIMITS.title, c, got.cited, 1) || r.title, body: got.body };
}
