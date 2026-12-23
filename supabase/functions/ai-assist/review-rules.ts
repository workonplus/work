// 돌아보기 보고서의 규칙으로 채우는 칸(요청 #4182): 달력의 앞날·기록 없는 지난날, 기록에 빠진 것 물음. AI를 쓰지 않는다. 순수 함수만.
import { chars, scrub } from "./evidence.ts";
import { looksSecret, maskSecret } from "./note-secret.ts";
import { privateLine } from "../_shared/review-private.mjs";
import { cut, datesIn, gapDays, josa, num, oneLine, plusDays, type ReviewPeriod, sayDay, squeeze, weekday } from "./review-dates.ts";
import { type LaneResult, type ReviewAsk, type ReviewEvent, type ReviewOrg, type ReviewRecord } from "./review-lanes.ts";

export const sentences = (s: string) => s.split(/(?<=[.!?…])\s+|[\r\n]+/).map((v) => v.trim()).filter(Boolean);

// ---- 달력 칸의 짧은 말 ----
export const DAY_WORD_MAX = 8;
const KIND_WORD = /(여행|휴가|연차|수련회|워크숍|전시회?|종무식|시무식|협의|교섭|상담|송년회|신년회|약속|모임|투표|회의|간담회|면담|공연|콘서트|뮤지컬|연극|영화|결혼식|돌잔치|생일|병원|검진|교육|강의|행사|집회|출장|김장|축제|캠핑|등산|기념일|총회|체결식|발표|시험|이사|명절|설날|추석|크리스마스)/;
// 일정 제목 → 칸에 들어갈 말(여덟 자 안쪽): 괄호·시각을 떼고, 길면 '무엇'을 말하는 낱말과 그 앞말로 줄인다.
export function shortWord(title: string, orgs: readonly ReviewOrg[] = []): string {
  let s = oneLine(title).replace(/\([^)]*\)|\[[^\]]*\]|【[^】]*】|\d{1,2}:\d{2}/g, " ");
  for (const o of orgs) if (o.short !== o.name) s = s.split(o.name).join(o.short);
  s = oneLine(s.replace(/[!@#$%^&*_=+|~<>"'“”‘’:;,.?/\\-]+/g, " "));
  if (!s) return "";
  // 조직 이름이 앞에 붙은 일은 칸에서 '무엇'만 보인다(이름은 누르면 나오는 글에 있다).
  for (const name of orgs.flatMap((o) => [o.short, ...o.names]).sort((a, b) => chars(b) - chars(a))) { const rest = chars(name) >= 2 && s.includes(name) ? oneLine(s.split(name).join(" ")) : ""; if (KIND_WORD.test(rest)) { s = rest; break; } }
  if (chars(s) <= DAY_WORD_MAX) return s;
  const words = s.split(" "), at = words.findLastIndex((w) => KIND_WORD.test(w));
  if (at >= 0) {
    const two = at && chars(words[at - 1]) >= 2 ? `${words[at - 1]} ${words[at]}` : "";
    if (two && chars(two) <= DAY_WORD_MAX) return two;
    return chars(words[at]) <= DAY_WORD_MAX ? words[at] : KIND_WORD.exec(words[at])![1];
  }
  let out = "";
  for (const w of words) { if (chars(out ? `${out} ${w}` : w) > DAY_WORD_MAX) break; out = out ? `${out} ${w}` : w; }
  return out || [...words[0]].slice(0, DAY_WORD_MAX).join("");
}
export type CalendarFill = { day: string; word: string; text: string; cont: boolean };
// 앞날은 사용자 일정과 기록에서 읽은 예정(review-lanes.ts)으로, 글이 없는 지난날은 그날의 일정·기록으로 채운다. 여러 날 일정은 첫날에 이름, 나머지는 이어짐(cont)만.
// 지난 일정은 '있었다'가 아니라 '잡혀 있었다'로만 적는다. 반복·구독 일정(skip)과 몸 주기·가족 건강 일정은 넣지 않는다.
export function calendarFill(period: ReviewPeriod, records: ReviewRecord[], events: ReviewEvent[], lanes: LaneResult, today: string, orgs: readonly ReviewOrg[] = []): Map<string, CalendarFill> {
  const out = new Map<string, CalendarFill>();
  const own = events.filter((e) => !e.skip && !privateLine(e.title) && !looksSecret(e.title)).map((e) => ({ ...e, title: scrub(e.title), long: e.to > e.day }));
  for (let d = period.from; d <= period.to; d = plusDays(d, 1)) {
    const on = own.filter((e) => e.day <= d && e.to >= d), starts = on.filter((e) => e.day === d || d === period.from).sort((a, b) => Number(b.long) - Number(a.long) || Number(KIND_WORD.test(b.title)) - Number(KIND_WORD.test(a.title)) || Number(!b.time) - Number(!a.time) || a.time.localeCompare(b.time));
    const plans = lanes.lanes.flatMap((l) => l.marks.filter((m) => m.plan && m.from <= d && m.to >= d).map((m) => ({ name: l.name, first: m.from === d, word: m.kind === "vote" ? "투표" : m.kind === "done" ? "체결" : "합의" })));
    let word = starts.map((e) => shortWord(e.title, orgs)).find(Boolean) ?? "";
    const names = [...new Set(on.map((e) => e.title))];
    if (d > today) {
      const extra = plans.filter((p) => !on.some((e) => squeeze(e.title).includes(p.word)));
      if (!word) word = extra.find((p) => p.first)?.word ?? "";
      names.push(...extra.map((p) => `${p.name} ${p.word}`));
    } else {
      const mark = lanes.lanes.flatMap((l) => l.marks.filter((m) => !m.plan && m.from <= d && m.to >= d).map((m) => ({ name: l.name, word: { ok: "합의", no: "결렬", vote: "투표", done: "마무리" }[m.kind] })))[0];
      const meeting = records.find((r) => r.kind === "meeting" && r.day === d && r.name && !privateLine(r.name)), org = records.find((r) => r.kind !== "diary" && r.day === d && r.name && !privateLine(r.name));
      if (!word) word = mark?.word ?? (meeting ? shortWord(meeting.name, orgs) : org ? shortWord(`${orgs.find((o) => o.name === org.name)?.short ?? org.name} 기록`) : "");
      if (!names.length) { if (mark) names.push(`${mark.name} ${mark.word}`); else if (meeting) names.push(scrub(meeting.name)); else if (org) names.push(`${orgs.find((o) => o.name === org.name)?.short ?? org.name} 기록`); }
      if (names.length) out.set(d, { day: d, word, text: cut(on.length ? `${names.slice(0, 3).join(", ")} 일정이 잡혀 있던 날이다.` : `${names[0]} 기록이 있는 날이다.`.replace("기록 기록", "기록"), 140), cont: !word && on.some((e) => e.long && e.day < d) });
      continue;
    }
    // 새로 시작하는 여러 날 일정의 첫날은 이름만(앞 일정의 띠를 겹쳐 그리지 않음).
    const cont = !(starts[0]?.long && starts[0].day === d) && (on.some((e) => e.long && e.day < d && d !== period.from) || plans.some((p) => !p.first));
    if (word || cont) out.set(d, { day: d, word, text: names.length ? cut(`${names.slice(0, 3).join(", ")} 예정이다.`, 140) : "", cont });
  }
  return out;
}

// ---- 기록에 빠진 것 ----
const LATER = /(내일|모레|글피|이번\s*주말|주말에|(?:다음\s*주\s*)?[월화수목금토일]요일|다음\s*주|\d{1,2}일)(?:에|부터|까지|은|는)?\s+(.{1,30})/;
const PLANNED = /(다시|가기|가야|갈\s|가자|간다|등록|예약|신청|시작|방문|맡기|찾으러|하기로|하자|해야|예정|계획|병원)/;
const PAST = /(했다|갔다|왔다|봤다|샀다|였다|었다|았다|했음|다녀옴|했습니다|었습니다|았습니다)[.!?]?$/;
const FILLER = /^(다시|또|꼭|일단|오전|오후|아침|저녁|점심|에|가기|가야|가자|간다|갈|하기|하기로|하자|해야|한다|할|예정|계획|것|함께|같이|혼자|새벽|밤|\d.*)$/;
const DOING = /(등록|예약|신청|시작|방문)/;
const SAME: Record<string, RegExp> = { 병원: /(병원|의원|진료|약국|한의원|검진)/ };
function dueDay(word: string, day: string): string | null {
  const w = word.replace(/\s+/g, ""), wd = weekday(day);
  if (w === "내일") return plusDays(day, 1);
  if (w === "모레") return plusDays(day, 2);
  if (w === "글피") return plusDays(day, 3);
  if (/주말/.test(w)) return plusDays(day, (6 - wd + 7) % 7 || 7);
  if (w === "다음주") return plusDays(day, 7 - ((wd + 6) % 7));
  const at = /([월화수목금토일])요일$/.exec(w);
  if (at) { const n = ("일월화수목금토".indexOf(at[1]) - wd + 7) % 7 || 7, next = /^다음주/.test(w) ? 7 - ((wd + 6) % 7) + (("일월화수목금토".indexOf(at[1]) + 6) % 7) : n; return plusDays(day, next); }
  const date = datesIn(w, day)[0]?.from;
  return date && date > day && gapDays(date, day) <= 31 ? date : null;
}
// 하루 기록의 '내일 다시 병원', '월요일 ○○ 등록'처럼 하기로 적었는데 그날부터 뒤에 그 말이 한 번도 없는 일.
function goneAsks(period: ReviewPeriod, records: ReviewRecord[], events: ReviewEvent[], today: string): ReviewAsk[] {
  const out: (ReviewAsk & { due: string })[] = [], diary = records.filter((r) => r.kind === "diary" && r.day >= period.from && r.day <= period.to);
  for (const r of diary) for (const raw of sentences(maskSecret(r.text))) {
    const line = oneLine(scrub(raw)), m = LATER.exec(line);
    if (!m || privateLine(line) || (PAST.test(line) && !/기로\s*했/.test(line)) || !PLANNED.test(m[2]) || /(않|취소|말기|미루)/.test(line)) continue;
    const due = dueDay(m[1], r.day);
    if (!due || due >= today) continue;
    const words = m[2].replace(/[.,!?~…"'“”()]/g, " ").split(/\s+/).filter(Boolean), act = words.findIndex((w) => DOING.test(w));
    const pool = (act > 0 ? words.slice(0, act) : words).map((w) => w.replace(/(에서|으로|에|을|를|은|는|이|가|도|로)$/, "")).filter((w) => chars(w) >= 2 && !FILLER.test(w) && !/(기로|해야|하자|하기|가기|가자|간다)$/.test(w));
    const key = /병원/.test(m[2]) ? "병원" : pool[pool.length - 1];
    if (!key) continue;
    const seen = (s: string) => (SAME[key] ? SAME[key].test(s) : squeeze(s).includes(squeeze(key)));
    if (records.some((x) => x.day >= due && x.day <= today && seen(x.text)) || records.some((x) => x.kind === "diary" && x.day > r.day && x.day < due && seen(x.text)) || events.some((e) => !e.skip && e.day > due && seen(e.title))) continue;
    const doing = act >= 0 ? DOING.exec(words[act])![1] : "";
    const title = key === "병원" ? `병원에는 ${/다시/.test(line) ? "다시 " : ""}갔나요?` : doing ? `${key} ${josa(doing, "은", "는")} 했나요?`.replace("시작은 했나요", "시작했나요") : `${josa(key, "은", "는")} 어떻게 됐나요?`;
    if (chars(title) > 40 || out.some((x) => x.title === title)) continue;
    const said = cut(line.replace(/[.!?]$/, ""), 26);
    out.push({ title, why: `${sayDay(r.day)}에 “${said}”${josa(said, "이라고", "라고").slice(said.length)} 적은 뒤 기록이 없다.`, day: r.day, due });
  }
  return out.map(({ due: _due, ...a }) => a);
}
// 캘린더의 날짜와 기록에 적힌 날짜가 다른 같은 일. 이름이 세 글자 이상이고 흔한 말('회의'·'약속')이 아닐 때만.
const PLAIN = /^(회의|약속|모임|점심|저녁|식사|병원|휴가|면담|정기회의|미팅|운동|생일|투표)$/;
function clashAsks(period: ReviewPeriod, records: ReviewRecord[], events: ReviewEvent[], today: string): ReviewAsk[] {
  const out: ReviewAsk[] = [], own = events.filter((e) => !e.skip && !privateLine(e.title));
  for (const e of own) {
    const key = squeeze(e.title.replace(/\([^)]*\)|\[[^\]]*\]/g, "")), name = oneLine(e.title.replace(/\([^)]*\)|\[[^\]]*\]/g, ""));
    if (chars(key) < 3 || chars(name) > 24 || PLAIN.test(key) || e.to < period.from) continue;
    for (const r of records) {
      if (r.day < period.from || r.day > period.to || r.day > today || out.some((a) => a.title.startsWith(`${name}, `))) continue;
      for (const line of sentences(r.text)) {
        if (!squeeze(line).includes(key) || privateLine(line)) continue;
        const dates = datesIn(line, r.day);
        if (dates.length !== 1) continue;
        const d = dates[0], same = own.filter((x) => squeeze(x.title).includes(key));
        if (same.some((x) => d.from <= x.to && d.to >= x.day) || gapDays(d.from, e.day) > 14) continue;
        out.push({ title: `${name}, ${num(e.day)}일인가요 ${num(d.from)}일인가요?`, why: `캘린더에는 ${sayDay(e.day)}, ${sayDay(r.day)} 기록에는 ${sayDay(d.from)}로 적혀 있다.`, day: r.day });
        break;
      }
    }
  }
  return out;
}
export const recordAsks = (period: ReviewPeriod, records: ReviewRecord[], events: ReviewEvent[], today: string): ReviewAsk[] =>
  [...clashAsks(period, records, events, today), ...goneAsks(period, records, events, today)];
