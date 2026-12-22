// 돌아보기 웹진 요청(v:2, 요청 4878, docs/design/review-week-days.md)의 더해진 칸 검사. 순수 함수.
// - photos: 그 기간 사진 [{ref, day, about}]. about = 무엇을 찍었는지의 설명 재료(빈 글 가능). AI에는 ref 대신 번호(P1…)만 간다.
//   ref는 하루 기록 첨부(att:노트:파일)·원드라이브(od:…)만, day는 기간 안만. 노트·별표가 실제로 내 것인지는 handler가 DB로 다시 본다.
// - keep: 사람이 마무리한 덩어리 [{id, title}] — 다시 만들 때 그 일은 쓰지 않고 그 id는 새 덩어리에 쓰지 않는다.
// - rewrite: 덩어리 하나 다시 쓰기 {id, ask, title, text:[문단], refs:[지금 넣은 기간 사진], part?}. part = 그 문단 하나만.
import { chars } from "./evidence.ts";
import { isRealDay, oneLine, type ReviewPeriod } from "./review-dates.ts";

export const WEBZINE_LIMITS = Object.freeze({ photos: 80, about: 80, keep: 12, ask: 80, title: 60, paragraphs: 8, paragraph: 1200, refs: 12 });
export type ReviewPhoto = { ref: string; day: string; about: string };
export type ReviewKeep = { id: string; title: string };
export type ReviewRewrite = { id: string; ask: string; title: string; text: string[]; refs: string[]; part: number | null };
export type WebzineRequest = { photos: ReviewPhoto[]; keep: ReviewKeep[]; rewrite: ReviewRewrite | null };

const REF = /^(att:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[A-Za-z0-9_-]{1,255}|od:[^\s\u0000-\u001f]{1,300})$/i;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: Record<string, unknown>, keys: string) => Object.keys(v).sort().join(",") === keys;
const short = (v: unknown, max: number): v is string => typeof v === "string" && chars(v) <= max;

export function parseWebzine(b: Record<string, unknown>, period: ReviewPeriod, diary: boolean): WebzineRequest | null {
  const L = WEBZINE_LIMITS;
  if (!Array.isArray(b.photos) || b.photos.length > L.photos) return null;
  const photos: ReviewPhoto[] = [], seen = new Set<string>();
  for (const v of b.photos) {
    if (!object(v) || !exact(v, "about,day,ref")) return null;
    if (typeof v.ref !== "string" || !REF.test(v.ref) || !isRealDay(v.day) || v.day < period.from || v.day > period.to || !short(v.about, L.about)) return null;
    if (!diary && v.ref.startsWith("att:")) return null; // 하루 기록을 잠근 사람의 첨부 사진은 받지 않는다
    if (!seen.has(v.ref)) { seen.add(v.ref); photos.push({ ref: v.ref, day: v.day, about: oneLine(v.about) }); }
  }
  const rawKeep = b.keep ?? [];
  if (!Array.isArray(rawKeep) || rawKeep.length > L.keep) return null;
  const keep: ReviewKeep[] = [];
  for (const v of rawKeep) {
    if (!object(v) || !exact(v, "id,title") || typeof v.id !== "string" || !ID.test(v.id) || !short(v.title, L.title)) return null;
    keep.push({ id: v.id, title: oneLine(v.title) });
  }
  if (b.rewrite === undefined) return { photos, keep, rewrite: null };
  const r = b.rewrite;
  if (!object(r)) return null;
  const keys = "part" in r ? "ask,id,part,refs,text,title" : "ask,id,refs,text,title";
  if (!exact(r, keys) || typeof r.id !== "string" || !ID.test(r.id) || !short(r.ask, L.ask) || !oneLine(r.ask) || !short(r.title, L.title)) return null;
  if (!Array.isArray(r.text) || r.text.length > L.paragraphs || !r.text.every((t) => short(t, L.paragraph))) return null;
  if (!Array.isArray(r.refs) || r.refs.length > L.refs || !r.refs.every((x) => typeof x === "string" && seen.has(x))) return null;
  const part = "part" in r ? r.part : null;
  if (part !== null && !(Number.isInteger(part) && (part as number) >= 0 && (part as number) < r.text.length)) return null;
  return { photos, keep, rewrite: { id: r.id, ask: oneLine(r.ask), title: oneLine(r.title), text: r.text as string[], refs: [...new Set(r.refs as string[])], part: part as number | null } };
}
