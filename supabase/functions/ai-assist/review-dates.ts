// 돌아보기 보고서(review_report, 요청 #4182)의 날짜·기간·글 조각 다루기 한 곳. 순수 함수만.
import { chars } from "./evidence.ts";

export type ReviewUnit = "month" | "week";
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const DAY_MS = 86400000;
export const LANE_LEAD = 9; // 진행 그림은 그 달 1일보다 아흐레 앞부터(달 첫머리에 이어진 일의 앞부분이 보이게)
// 진행 그림에만 쓰는 읽기 범위: 기간 두 주 앞(그때 적은 '21~23일 투표' 같은 예정과 먼저 있던 합의를 알기 위해)부터, 끝난 뒤 이레(바로 뒤에 시작하는 예정)까지.
export const LANE_BACK = 14, AHEAD_DAYS = 7, AHEAD_MAX = 14; // AHEAD_MAX = 그 예정이 길어도 그림을 늘리는 끝
// 진행 그림 기록을 읽기 시작하는 날: 주든 달이든 그 기간이 시작하는 달 1일의 두 주 앞(요청 4878: 주는 두 주 앞만 읽어, 달 초에 적은 '25~27일 투표'를 못 보고
// 나중에 적은 '27일'만 보던 것 — 같은 일이 주와 달에서 다른 날짜로 그려졌다).
export const laneReadFrom = (from: string) => plusDays(`${from.slice(0, 8)}01`, -LANE_BACK);
export const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const isRealDay = (v: unknown): v is string => typeof v === "string" && DAY.test(v) && Number.isFinite(ms(v)) && new Date(ms(v)).toISOString().slice(0, 10) === v;
export const plusDays = (d: string, n: number) => new Date(ms(d) + n * DAY_MS).toISOString().slice(0, 10);
export const gapDays = (a: string, b: string) => Math.abs(ms(a) - ms(b)) / DAY_MS;
export const weekday = (d: string) => new Date(ms(d)).getUTCDay();
export const num = (d: string) => Number(d.slice(8, 10));
export const mon = (d: string) => Number(d.slice(5, 7));
export const WEEK = "일월화수목금토";
export const sayDay = (d: string) => `${mon(d)}월 ${num(d)}일`;

export const oneLine = (v: unknown) => String(v ?? "").replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();
export const cut = (s: string, n: number) => chars(s) > n ? [...s].slice(0, n).join("") + "…" : s;
export const squeeze = (s: string) => s.replace(/\s+/g, "").toLowerCase();
// 끝 글자 받침에 맞춘 조사: josa('등록', '은', '는') → '등록은'
export const josa = (word: string, closed: string, open: string) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (code >= 0 && code < 11172 && code % 28 ? closed : open);
};

export type ReviewPeriod = { unit: ReviewUnit; from: string; to: string; weeks: { from: string; to: string }[]; laneFrom: string };
// 달 = 1일~말일, 주 = 일요일~토요일(app/my-review-model.mjs와 같은 기준). 주 묶음은 일요일 시작 주를 달 경계에서 자른다.
export function reviewPeriodOf(unit: unknown, from: unknown): ReviewPeriod | null {
  if (!isRealDay(from)) return null;
  if (unit === "week") return weekday(from) === 0 ? { unit, from, to: plusDays(from, 6), weeks: [{ from, to: plusDays(from, 6) }], laneFrom: from } : null;
  if (unit !== "month" || num(from) !== 1) return null;
  let to = plusDays(from, 27);
  while (mon(plusDays(to, 1)) === mon(from)) to = plusDays(to, 1);
  const weeks: { from: string; to: string }[] = [];
  for (let d = from; d <= to;) {
    const end = plusDays(d, 6 - weekday(d));
    weeks.push({ from: d, to: end < to ? end : to });
    d = plusDays(end, 1);
  }
  return { unit, from, to, weeks, laneFrom: plusDays(from, -LANE_LEAD) };
}

export type Dated = { from: string; to: string };
// 마디 안 날짜: 2026-12-22 · 12/22 · 12.22. · 12월 22일 · 22일, 범위 '~'·'–'·'부터'(12.27.~12.30., 12.1 09:00 ~ 12.3도). 퍼센트·금액·시간·점수는 날짜로 보지 않는다.
// base = 그 기록의 날(달·해를 채우는 기준). 해가 바뀌는 때는 base에서 반년 안쪽으로 맞춘다.
const TAIL = "(?!\\d|\\s*(?:%|％|퍼센트|프로\\b|배|억|만|천|원|점|시간|시(?![작행기험설위민청])|분(?![기위])|개월|년|명|차|회|표|:))";
const DATE_RE = new RegExp("(?<![\\d./:-])(?:(20\\d{2})[-./년]\\s*)?(?:(\\d{1,2})(?:[/.-]|월)\\s*)?(\\d{1,2})(일|\\.(?!\\d))?(?:\\s*\\([일월화수목금토]\\))?"
  + "(?:(?:\\s*\\d{1,2}(?::\\d{2}|시))?\\s*(?:[~–∼〜～-]|부터)\\s*(?:20\\d{2}[-./년]\\s*)?(?:(\\d{1,2})(?:[/.]|월)\\s*)?(\\d{1,2})(일|\\.(?!\\d))?)?" + TAIL, "g");
export function datesIn(text: string, base: string): (Dated & { at: number })[] {
  const out: (Dated & { at: number })[] = [];
  const near = (m: number, d: number, year?: number): string | null => {
    const y0 = Number(base.slice(0, 4));
    const make = (y: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (year) { const v = make(year); return isRealDay(v) ? v : null; }
    return [y0 - 1, y0, y0 + 1].map(make).filter(isRealDay).sort((a, b) => Math.abs(ms(a) - ms(base)) - Math.abs(ms(b) - ms(base)))[0] ?? null;
  };
  for (const m of text.matchAll(DATE_RE)) {
    const [, y, mo, d, il, mo2, d2, il2] = m;
    if (!mo && il !== "일" && il2 !== "일") continue; // 달도 '일'도 없는 맨 숫자
    if (/^\s*(?:간|동안|째|만에|뒤|후|전|차)/.test(text.slice(m.index! + m[0].length))) continue; // '3일간', '3일 뒤'
    const from = near(Number(mo || mon(base)), Number(d), y ? Number(y) : undefined);
    if (!from) continue;
    let to = from;
    if (d2) { const end = near(Number(mo2 || mon(from)), Number(d2), y ? Number(y) : undefined); if (end && end >= from && ms(end) - ms(from) <= 31 * DAY_MS) to = end; }
    out.push({ from, to, at: m.index! });
  }
  return out;
}
