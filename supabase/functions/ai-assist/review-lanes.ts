// 돌아보기 보고서의 진행 그림(요청 #4182): 조직·프로젝트마다 한 줄, 날짜 위에 합의·결렬·투표·체결. 규칙만 쓰고 AI는 이 그림을 바꾸지 못한다.
// 근거는 둘이다: ① 조직 기록·사업 보고·프로젝트 기록의 글 ② 조직마다 사용자가 관리하는 단계와 날짜(조직 상세 '지금'). 둘의 날짜가 다르면 묻는다.
// 애매하면 그리지 않는다(틀린 것보다 빈 것이 낫다). 순수 함수만.
import { chars } from "./evidence.ts";
import { AHEAD_DAYS, AHEAD_MAX, cut, datesIn, DAY_MS, type Dated, gapDays, josa, mon, ms, num, oneLine, plusDays, type ReviewPeriod, sayDay, squeeze } from "./review-dates.ts";

// 화면이 보낸 일정. skip = 반복 일정이거나 남의 구독 일정(일어난 일의 재료로 쓰지 않음).
export type ReviewEvent = { day: string; to: string; time: string; title: string; skip: boolean };
export type ReviewRecordKind = "diary" | "org" | "meeting" | "project";
// name = AI에 보일 이름(사업 보고는 제목), lane = 진행 그림의 줄(조직·프로젝트의 정식 이름, 없으면 그리지 않음).
export type ReviewRecord = { kind: ReviewRecordKind; day: string; name: string; text: string; lane?: string };
// 조직의 화면 이름: short = 다른 이름 중 가장 짧은 것(app/feed-model.mjs orgShort와 같은 규칙), names = 일정 제목에서 찾을 모든 이름.
export type ReviewOrg = { name: string; short: string; names: string[] };
// 조직 단계 이력 한 줄. ending = 그 단계를 '끝남'으로 표시해 둠. closed = 끝 날짜를 적어 둠(없으면 day는 그 단계로 들어선 날일 뿐이다).
export type ReviewStage = { lane: string; name: string; day: string; to: string; ending: boolean; closed?: boolean };

export type MarkKind = "ok" | "no" | "vote" | "done";
export type LaneMark = { kind: MarkKind; from: string; to: string; plan: boolean };
export type Lane = { name: string; status: string; marks: LaneMark[] };
export type VoteRate = { name: string; rate: number };
// day = 답을 쓰면 하루 기록에 더해질 날(그 일이 적힌 날). 화면이 그대로 쓴다.
export type ReviewAsk = { title: string; why: string; day: string };
// told = 그림에서 나온 사실 문장(AI 글쓰기의 재료, big = 그 달의 큰 일). 화면에는 보내지 않는다.
export type LaneFact = { day: string; text: string; plan: boolean; big: boolean };
// now = 그림에 오늘이 들어 있으면 그날(점선), 없으면 빈 글.
export type LaneResult = { from: string; to: string; now: string; headline: string; lanes: Lane[]; together: { day: string; n: number } | null; votes: VoteRate[]; asks: ReviewAsk[]; told: LaneFact[] };
export const LANES_MAX = 12;

const NOT_YET = /(예정|하기로|앞두|앞둔|준비|계획|목표|할\s*것|공고|요구|촉구|거부|지연|검토|논의|추진|가능|전망|하면|되면|할\s*경우|시에는|위해|여부|시도|제출)/;
const NEGATED = /(못|안\s*됐|안\s*됨|않|무산|불발|실패|없이|취소|연기|철회|보류|아직)/;
// '합의안(을) 도출·마련'도 합의다(이슈 4879: '잠정합의안을 도출'·'합의안을 도출'을 합의로 못 읽던 것). '합의안 검토·제시'는 아직이다. '작성'은 잠정합의안일 때만, '타결 시도'·'작성하여 제출'은 아직이다.
const OK = /잠정\s*합의(?!안)|잠정\s*합의안\s*(?:을|를|이|가)?\s*작성|(?:잠정\s*)?합의안\s*(?:을|를|이|가)?\s*(?:도출|마련|서명|타결|확정)|(?<!미)합의(?:함|됨|했|하였|서\s*(?:작성|서명)|에\s*(?:이름|이르|도달)|\s*도달|\s*완료|\s*성사|\s*$)|의견\s*일치|타결/;
const NO = /결렬(?!\s*(?:시|되면|될|위기|가능|우려|하면|땐|때는|까지))/;
const VOTE = /투표(?![소권함율용장])|가결|부결/;
const VOTED = /(가결|부결|실시|진행|시작|개시|돌입|마침|마쳤|완료|종료|끝남|결과)/;
const DONE = /(?:협약|계약|단협|임협|임단협|교섭|협의|사업|분쟁|프로젝트)\S{0,4}\s*(?:체결|종료|종결|마무리)|(?<![가-힣])체결(?:함|됨|했|하였|\s*완료|식|\s*$)|조인식/;
// 결과가 나온 투표: '결과공고'의 '공고' 같은 낱말이 있어도 일어난 일이다.
const DECIDED = /(가결|부결)(?!\s*(?:되면|될|시\s|시$|하면|여부|땐|때는|을\s*위해))/;
// 사람을 뽑는 투표는 교섭이 아니다. 기록 전체가 선거 이야기면 교섭 낱말이 없는 투표도 뺀다.
const ELECT = /(선거|후보|보궐|당선|선출|불신임)/;
const BARGAIN = /(찬반|인준|잠정|임단협|임금|단협|협약|쟁의|파업|합의)/;
// 파업을 할지 묻는 투표는 가결돼도 마무리가 아니다.
const STRIKE = /(쟁의|파업)/;
// 항목 하나의 합의(휴가·수당 한 줄)는 협약 합의가 아니다.
const ITEM = /(휴가|수당|휴일|휴무|복지|조항|항목|문구|포인트|상품권|근무복|식대|교통비|기념품|경조|선물|지원금|일부|부속|별도)\S{0,2}\s*(?:도|은|는|를|을|까지)?\s*합의/;
const WHOLE = /(잠정|최종|일괄|타결|전체|임단협|임금\s*협|단체\s*협)/;
const STRIKE_DAY = /(총?파업|쟁의\s*행위)(?![^,.]*투표)/;

// 마디 나누기: 줄바꿈·문장 끝·쉼표·쌍반점·화살표·글머리표. 낱말이 없고 날짜만 있는 마디의 날짜는 바로 다음 마디가 이어받는다.
const pieces = (s: string) => s.split(/[\r\n;,→□■○●▶•…]+|(?<=[가-힣)])\.(?:\s+|$)|\s\/\s/).map((v) => v.trim()).filter(Boolean);

// word = 그 일이 적힌 마디의 말(가결·부결·체결·마무리). 줄의 지금 상태는 이 말로만 쓴다(다른 기록의 '체결 일정 미정' 같은 글에 흔들리지 않게).
// bare = 날짜가 글에 없고 앞날 날짜로 적어 둔 기록뿐인 예정(며칠짜리인지 모름).
// src = 어디서 읽었나(없음 = 기록 글, stage = 조직 단계, event = 일정). 예정 날짜는 기록 글 → 조직 단계 → 일정 차례로 믿는다(요청 4878: 단계·일정의 날이 기록보다 늦게 적은 것처럼 이기던 것).
type Found = LaneMark & { dated: boolean; said: string; word: string; strike: boolean; bare?: boolean; src?: "stage" | "event" };
export function marksIn(text: string, day: string, today: string, head = ""): Found[] {
  const out: Found[] = [], whole = `${head}\n${text}`, electing = ELECT.test(whole);
  let carried: Dated | null = null;
  for (const piece of pieces(text)) {
    const election = VOTE.test(piece) && (ELECT.test(piece) || (electing && !BARGAIN.test(piece)));
    if (election) { carried = null; continue; }
    const vote = VOTE.exec(piece), done = vote ? null : DONE.exec(piece), no = NO.exec(piece), ok = vote ? null : OK.exec(piece);
    const hit = vote ? { kind: "vote" as const, at: vote.index } : done ? { kind: "done" as const, at: done.index } : no ? { kind: "no" as const, at: no.index } : ok ? { kind: "ok" as const, at: ok.index } : null;
    const dates = datesIn(piece, day), word = vote ? (/(가결|부결)/.exec(piece)?.[1] ?? "투표") : done ? (/체결|조인/.test(piece) ? "체결" : "마무리") : no ? "결렬" : "합의";
    if (!hit) { carried = dates.length ? dates[dates.length - 1] : null; continue; }
    if (NEGATED.test(piece) || (hit.kind === "ok" && ITEM.test(piece) && !WHOLE.test(piece))) { carried = null; continue; }
    const date: Dated | null = dates.filter((d) => d.at < hit.at).pop() ?? dates[0] ?? carried;
    carried = null;
    const decided = hit.kind === "vote" && DECIDED.test(piece), notYet = !decided && NOT_YET.test(piece), base = { kind: hit.kind, said: day, word, strike: hit.kind === "vote" && STRIKE.test(piece) };
    if (!date) {
      // 날짜가 글에 없으면 기록한 날. 앞날 날짜로 적어 둔 투표·체결은 그날의 예정이다('투표 준비 회의'는 아님).
      if (day > today) { if (!decided && (hit.kind === "vote" || hit.kind === "done") && (!notYet || /예정/.test(piece))) out.push({ ...base, from: day, to: day, plan: true, dated: true, word: "", bare: true }); continue; }
      if (notYet || (hit.kind === "vote" && !VOTED.test(piece))) continue;
      out.push({ ...base, from: day, to: day, plan: false, dated: false });
      continue;
    }
    out.push({ ...base, from: date.from, to: date.to, plan: date.to > today || notYet, dated: true });
  }
  // 체결·가결을 적은 기록 안에 날짜 없이 나온 '합의'는 새 합의가 아니라 그 이야기의 되풀이다.
  const settled = out.some((m) => !m.plan && (m.kind === "done" || (m.kind === "vote" && m.word === "가결" && !m.strike)));
  return settled ? out.filter((m) => m.kind !== "ok" || m.dated) : out;
}
// 찬성률: '찬성률 80.5%' · '찬성 163표(72.77%)' · '찬성 316명, 89.55%'. 투표율은 읽지 않는다.
export function voteRate(text: string): number | null {
  const m = /찬성(?:률|율|표|자)?\s*[:은이]?\s*(?:[\d,]+\s*(?:표|명|인)\s*)?[(,:/]?\s*(\d{1,3}(?:\.\d{1,2})?)\s*[%％]/.exec(text);
  return m && Number(m[1]) <= 100 ? Math.round(Number(m[1]) * 10) / 10 : null;
}
function stageMark(s: ReviewStage, today: string): Found | null {
  const kind: MarkKind | null = /투표/.test(s.name) ? "vote" : /잠정\s*합의/.test(s.name) ? "ok" : /결렬/.test(s.name) ? "no" : s.ending || /(체결|종료|종결|마무리|타결|완료)/.test(s.name) ? "done" : null;
  if (!kind || (kind === "vote" && ELECT.test(s.name))) return null;
  const plan = s.to > today, word = kind === "vote" ? "투표" : kind === "done" ? (/체결/.test(s.name) ? "체결" : "마무리") : kind === "no" ? "결렬" : "합의";
  return { kind, from: s.day, to: s.to, plan, dated: true, src: "stage", said: s.day < today ? s.day : today, word: plan ? "" : word, strike: kind === "vote" && STRIKE.test(s.name) };
}

const KOREAN = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열", "열한", "열두"];
const places = (n: number) => `${KOREAN[n] ?? n} 곳`;
const span = (m: LaneMark, month: number) => {
  const head = mon(m.from) === month ? "" : `${mon(m.from)}월 `;
  return m.to > m.from ? `${head}${num(m.from)}~${mon(m.to) === mon(m.from) ? "" : mon(m.to) + "월 "}${num(m.to)}일` : `${head}${num(m.from)}일`;
};
const PLAN_WORD: Record<MarkKind, string> = { ok: "합의 예정", no: "", vote: "투표", done: "체결 예정" };
const ASK_WORD: Record<MarkKind, string> = { ok: "언제 합의했나요?", no: "언제 결렬됐나요?", vote: "투표는 언제였나요?", done: "언제 맺었나요?" };
const overlap = (a: Dated, b: Dated) => a.from <= b.to && a.to >= b.from;

// 줄의 지금 처지 하나. 그림 오른쪽 글자와 제목의 숫자가 모두 이 값 하나에서 나온다(한 줄을 두 번 세지 않음).
export type LaneState = "done" | "ok" | "no" | "down" | "going" | "sign" | "plan";
type Shown = LaneMark & { word: string; strike: boolean };
function stateOf(marks: Shown[]): LaneState {
  const plan = marks.filter((m) => m.plan)[0];
  if (plan) return plan.kind === "vote" ? "plan" : plan.kind === "done" ? "sign" : "going";
  if (marks.some((m) => m.kind === "done")) return "done";
  const end = marks[marks.length - 1];
  if (end.kind === "vote") return end.word === "부결" ? "down" : end.word === "가결" && !end.strike ? "done" : "going";
  return end.kind === "ok" ? "ok" : end.kind === "no" ? "no" : "done";
}
// [사이에 올 때, 마지막에 올 때]
const SAY: Record<LaneState, [string, string]> = {
  done: ["은 마무리", "은 마무리됐다"], ok: ["은 합의", "은 합의했다"], no: ["은 결렬", "은 결렬됐다"], down: ["은 부결", "은 부결됐다"], going: ["은 진행 중", "은 진행 중이다"],
  sign: ["은 체결을 앞두고", "은 체결을 앞두고 있다"], plan: ["은 투표를 앞두고", "은 투표를 앞두고 있다"],
};
export function laneHeadline(list: { name: string; state: LaneState }[]): string {
  if (!list.length) return "";
  const parts = (Object.keys(SAY) as LaneState[]).map((s) => [s, list.filter((l) => l.state === s).length] as const).filter(([, n]) => n);
  if (list.length === 1) return `${list[0].name}, ${SAY[parts[0][0]][1].replace(/^은 /, "")}`;
  if (parts.length === 1) return `${places(list.length)} 모두 ${SAY[parts[0][0]][1].replace(/^은 /, "")}`;
  return `${places(list.length)} 중 ${parts.map(([s, n], i) => places(n) + SAY[s][i === parts.length - 1 ? 1 : 0]).join(", ")}`;
}

export function reviewLanes(period: ReviewPeriod, records: ReviewRecord[], events: ReviewEvent[], realToday: string, orgs: ReviewOrg[] = [], stages: ReviewStage[] = []): LaneResult {
  // 그림은 그 기간이 끝난 때(아직 안 끝났으면 오늘)에서 본 모양이다. 지난주 것을 며칠 뒤 다시 만들어도 그때 앞두고 있던 투표는 예정으로 남는다.
  const { laneFrom: from, to } = period, month = mon(period.from), today = realToday < to ? realToday : to, ahead = plusDays(to, AHEAD_DAYS);
  const inside = (m: Dated) => m.to >= from && m.from <= to;
  // 예정은 기간이 끝난 뒤 이레 안에 시작하는 것까지 보인다.
  const visible = (m: LaneMark) => (m.plan ? m.to >= from && m.from <= ahead : inside(m));
  // 같은 조직이 프로젝트 이름으로도 있으면(예: '가상 거래처 협의') 조직 줄 하나로 모은다.
  // 조직의 다른 이름·짧은 이름으로 적힌 줄도 같은 조직 한 줄로(요청 4878: 같은 조직이 이름 표기만 달라 두 줄로 나오던 것). 긴 이름부터 맞춘다.
  const owners = orgs.flatMap((o) => [...new Set([o.name, o.short, ...o.names])].map((n) => ({ key: squeeze(n), name: o.name }))).filter((o) => chars(o.key) >= 2).sort((a, b) => b.key.length - a.key.length);
  const home = (name: string) => owners.find((o) => squeeze(name).includes(o.key))?.name ?? name;
  const shorts = orgs.map((o) => o.short), call = new Map(orgs.map((o) => [o.name, shorts.filter((s) => s === o.short).length > 1 ? o.name : o.short]));
  const shown = (name: string) => cut(oneLine(call.get(name) ?? name), 30);
  type Work = { marks: Found[]; rate: number | null; rateDay: string; rateStrike: boolean; strikes: { day: string; said: string }[] };
  const byName = new Map<string, Work>();
  const lane = (raw: string) => { const name = home(raw); if (!byName.has(name)) byName.set(name, { marks: [], rate: null, rateDay: "", rateStrike: false, strikes: [] }); return byName.get(name)!; };
  for (const r of records) {
    if (r.kind === "diary" || !r.lane) continue;
    const l = lane(r.lane);
    l.marks.push(...marksIn(r.text, r.day, today, r.kind === "meeting" ? r.name : ""));
    const rate = ELECT.test(r.text) && !BARGAIN.test(r.text) ? null : voteRate(r.text), strike = STRIKE.test(r.text) && !/(잠정|인준|합의)/.test(r.text);
    if (rate !== null && r.day >= from && r.day <= to && (l.rate === null || (l.rateStrike && !strike) || (l.rateStrike === strike && r.day >= l.rateDay))) Object.assign(l, { rate, rateDay: r.day, rateStrike: strike });
    for (const piece of pieces(r.text)) if (STRIKE_DAY.test(piece) && !NEGATED.test(piece)) for (const d of datesIn(piece, r.day).slice(0, 1)) l.strikes.push({ day: d.from, said: r.day });
  }
  // 일정: 이름이 분명히 들어 있는 줄에만. 앞날의 투표·체결은 예정으로, 지난 일정은 일어났다는 증거가 아니라 쓰지 않는다(파업 예정일은 '며칠 전 합의'를 셀 때만 쓴다).
  const titled = (title: string) => {
    const t = squeeze(title), names = [...new Set([...byName.keys(), ...orgs.map((o) => o.name)])];
    return names.map((n) => ({ n, hit: [n, ...(orgs.find((o) => o.name === n)?.names ?? [])].map(squeeze).filter((k) => chars(k) >= 2 && t.includes(k)).sort((a, b) => b.length - a.length)[0] }))
      .filter((x) => x.hit).sort((a, b) => b.hit.length - a.hit.length)[0]?.n ?? null;
  };
  for (const e of events) {
    if (e.skip || ELECT.test(e.title)) continue;
    const kind: MarkKind | null = /투표(?![소권함율용])/.test(e.title) ? "vote" : /(체결식|조인식|체결)/.test(e.title) ? "done" : null;
    const strike = !kind && STRIKE_DAY.test(e.title), name = kind || strike ? titled(e.title) : null;
    if (!name) continue;
    if (strike) lane(name).strikes.push({ day: e.day, said: e.day });
    else if (kind && e.to > today) lane(name).marks.push({ kind, from: e.day, to: e.to, plan: true, dated: true, src: "event", said: e.day, word: "", strike: STRIKE.test(e.title) });
  }
  const staged = new Map<string, Found[]>();
  for (const s of stages) { const m = stageMark(s, today); if (m && visible(m) && (s.day <= to || /투표|체결/.test(s.name))) { if (m.kind === "vote" && m.from === m.to && !s.closed) m.bare = true; lane(s.lane); const key = home(s.lane); staged.set(key, [...(staged.get(key) ?? []), m]); } }

  const asks: ReviewAsk[] = [], told: LaneFact[] = [], lanes: { name: string; status: string; state: LaneState; marks: LaneMark[]; last: string; rate: number | null }[] = [];
  const askDay = (d: string) => (d < period.from ? period.from : d > today ? today : d);
  for (const [full, l] of byName) {
    const name = shown(full);
    const real = l.marks.filter((m) => !m.plan && m.from <= today), plans = l.marks.filter((m) => m.plan);
    const differ = (kind: MarkKind, a: string, b: string, why: string) => { if (inside({ from: a < b ? a : b, to: a < b ? b : a }) && !asks.some((x) => x.title.startsWith(`${name}, `))) asks.push({ title: `${name}, ${ASK_WORD[kind]}`, why, day: askDay(a < b ? a : b) }); };
    // 체결은 한 번뿐인 일: 기록 두 곳의 날짜가 다르면 묻는다(그리는 날은 먼저 적힌 쪽이 아니라 나중 기록 — 고쳐 적은 것일 때가 많다).
    const doneDays = [...new Set(real.filter((m) => m.kind === "done" && m.dated).map((m) => m.from))].sort();
    let unsure = false;
    if (doneDays.length > 1 && gapDays(doneDays[0], doneDays[doneDays.length - 1]) <= 14) { unsure = true; differ("done", doneDays[0], doneDays[1], `기록에 ${sayDay(doneDays[0])}과 ${sayDay(doneDays[1])}이 함께 있다.`); }
    // 조직 단계를 더한다: 기록에 없으면 단계로 그리고, 날짜 없는 기록은 단계 날짜로 고치고, 날짜가 다르면 기록대로 그리고 묻는다.
    for (const s of staged.get(full) ?? []) {
      // 끝 날짜 없는 투표 단계의 날은 그 단계로 들어섰다고 고른 날이지 투표한 날이 아니다. 앞날로 적혀 있고 다른 투표 날짜가 없을 때만 예정으로 쓴다.
      if (s.bare) { if (s.plan && !plans.some((m) => m.kind === "vote")) plans.push(s); continue; }
      if (s.plan) { plans.push(s); continue; }
      const near = real.filter((m) => m.kind === s.kind && (overlap(m, s) || Math.min(gapDays(m.from, s.from), gapDays(m.to, s.to)) <= 14));
      const hit = near.find((m) => overlap(m, s)) ?? near.find((m) => m.dated) ?? near[0];
      if (!hit) { real.push(s); continue; }
      if (overlap(hit, s)) { if (s.to > s.from || !hit.dated) { hit.from = s.from < hit.from || !hit.dated ? s.from : hit.from; hit.to = s.to > hit.to || !hit.dated ? s.to : hit.to; hit.dated = true; } }
      else if (!hit.dated && gapDays(hit.from, s.to) <= 7) Object.assign(hit, { from: s.from, to: s.to, dated: true });
      else if (!unsure) differ(s.kind, hit.from, s.from, `기록에는 ${sayDay(hit.from)}, 조직 단계에는 ${sayDay(s.from)}로 적혀 있다.`);
      if (hit.word === "투표" && s.word) hit.word = s.word;
    }
    // 인준(찬반)투표가 뒤에 있으면, 그보다 먼저 날짜 없이 적힌 '체결·마무리'는 끝난 것이 아니다(잠정 합의를 그렇게 적은 것). 파업 찬반투표는 상관없다.
    const ballots = [...plans, ...real].filter((m) => m.kind === "vote" && !m.strike);
    for (let i = real.length - 1; i >= 0; i--) if (real[i].kind === "done" && !real[i].dated && ballots.some((v) => v.from > real[i].from)) real.splice(i, 1);
    const marks: Shown[] = [];
    const add = (m: Found) => {
      // 같은 일을 다시 적은 것: 겹치는 날, 또는 날짜 없이 사흘 안에 다시 말한 것은 하나로.
      const same = marks.find((x) => x.kind === m.kind && x.strike === m.strike && (overlap(m, x) || (!m.dated && ms(m.from) - ms(x.to) <= 3 * DAY_MS && m.from >= x.from)));
      if (same) { if (same.word === "투표" || !same.word) same.word = m.word; if (m.dated) { if (m.from < same.from) same.from = m.from; if (m.to > same.to) same.to = m.to; } return; }
      marks.push({ kind: m.kind, from: m.from, to: m.to, plan: false, word: m.word, strike: m.strike });
    };
    real.sort((a, b) => Number(b.dated) - Number(a.dated) || a.from.localeCompare(b.from)).forEach(add);
    if (unsure) { const last = marks.filter((m) => m.kind === "done").sort((a, b) => a.from.localeCompare(b.from)).pop(); for (let i = marks.length - 1; i >= 0; i--) if (marks[i].kind === "done" && marks[i] !== last) marks.splice(i, 1); }
    // 예정은 가장 늦게 적은 기록의 것만(미뤄진 날짜를 둘 다 그리지 않음). 이미 한 일과 겹치면 뺀다.
    for (const kind of ["vote", "done", "ok"] as const) {
      const all = plans.filter((m) => m.kind === kind), tier = (m: Found) => (m.src === "event" ? 0 : m.src === "stage" ? 1 : 2), top = Math.max(-1, ...all.map(tier));
      const own = all.filter((m) => tier(m) === top).sort((a, b) => a.said.localeCompare(b.said) || a.from.localeCompare(b.from)), end = own.pop();
      if (!end) continue;
      // 날짜 하나로 다시 말한 것(결과 공고·마감 날)이 앞서 적은 기간 안이면 그 기간이 맞다. 기간 밖이면 미뤄진 것으로 본다.
      const wide = !end.bare && end.from === end.to ? own.filter((m) => m.to > m.from && m.from <= end.from && m.to >= end.to).pop() : undefined;
      const last = wide || (end.bare && own.findLast((m) => !m.bare && overlap(m, end))) || end; // '21~23일 투표'라고 적어 둔 것이 있으면 21일 날짜로만 적은 기록보다 그것이 먼저
      // 기록 글과 조직 단계·일정의 날이 겹치지 않으면 기록대로 그리고 묻는다.
      const other = all.find((m) => tier(m) < top && !m.bare && !overlap(m, last));
      if (other && last.to > today) differ(kind, last.from, other.from, `기록에는 ${span(last, month)}, ${other.src === "stage" ? "조직 단계" : "일정"}에는 ${span(other, month)}로 적혀 있다.`);
      const held = marks.find((m) => !m.plan && m.kind === kind && overlap(m, last)), happened = real.some((m) => m.kind === kind && m.to >= last.from);
      if (held && last.to <= today && kind === "vote") { held.from = last.from < held.from ? last.from : held.from; held.to = last.to > held.to ? last.to : held.to; }
      if (last.to > today || last.to === realToday) { if (!happened || last.to > today) marks.push({ kind, from: last.from, to: last.to, plan: true, word: "", strike: last.strike }); }
      else if (!happened && !real.some((m) => m.from > last.to || (m.kind === "done" && m.from >= last.from)) && last.to >= period.from && last.to <= to)
        asks.push({ title: `${name}, ${kind === "vote" ? "투표는" : kind === "done" ? "체결은" : "합의는"} 어떻게 됐나요?`, why: `${sayDay(last.from)}로 잡혀 있었는데 그 뒤 기록이 없다.`, day: askDay(last.from) });
    }
    marks.sort((a, b) => a.from.localeCompare(b.from) || "no ok vote done".indexOf(a.kind) - "no ok vote done".indexOf(b.kind) || Number(a.plan) - Number(b.plan));
    // 한 번 합의했으면 결렬·부결이 없는 한 다시 나온 '합의'는 새 합의가 아니다.
    let agreed = false;
    const kept = marks.filter((m) => {
      if (m.plan) return true;
      if (m.kind === "no" || m.word === "부결") { agreed = false; return true; }
      if (m.kind === "done" || (m.kind === "vote" && m.word === "가결" && !m.strike)) { agreed = true; return true; }
      if (m.kind !== "ok") return true;
      if (agreed) return false;
      agreed = true; return true;
    });
    // 끝난 줄에 남은 옛 예정은 그리지 않는다.
    const end = kept.filter((m) => m.kind === "done" && !m.plan).pop(), seen = kept.filter((m) => visible(m) && !(m.plan && end && m.kind !== "done" && m.from >= end.from));
    if (!seen.some((m) => m.to >= period.from)) continue;
    const state = stateOf(seen), plan = seen.find((m) => m.plan), tail = seen.filter((m) => !m.plan).pop(), ended = seen.filter((m) => m.kind === "done" && !m.plan).pop();
    const word = (ended ?? tail)?.word ?? "";
    const status = plan ? `${span(plan, month)} ${PLAN_WORD[plan.kind]}`.trim() : state === "done" ? (word === "마무리" ? word : `마무리 · ${word}`) : tail!.kind === "vote" ? `${tail!.strike ? "쟁의 " : ""}투표${word === "투표" ? "" : ` ${word}`}` : word;
    const rate = l.rate !== null && seen.some((m) => m.kind === "vote" && !m.plan) ? l.rate : null;
    lanes.push({ name, status, state, marks: seen.map(({ word: _w, strike: _s, ...m }) => m), last: seen[seen.length - 1].to, rate });
    for (const m of seen) {
      if (m.to < period.from) continue;
      const when = m.to > m.from ? `${sayDay(m.from)}부터 ${mon(m.to) === mon(m.from) ? "" : mon(m.to) + "월 "}${num(m.to)}일까지` : `${sayDay(m.from)}에`, who = josa(name, "은", "는");
      const text = m.plan ? `${who} ${when} ${m.kind === "vote" ? "투표할" : m.kind === "done" ? "체결할" : "합의할"} 예정이다.`
        : m.kind === "vote" ? `${who} ${when} 투표했${m.word === "투표" ? "다" : `고${rate !== null && m.word === "가결" ? ` 찬성률 ${rate}%로` : ""} ${m.word}됐다`}.`
        : `${who} ${when} ${m.kind === "ok" ? "합의했다" : m.kind === "no" ? "협의가 결렬됐다" : m.word === "체결" ? "협약을 맺었다" : "마무리됐다"}.`;
      // 파업 예정일을 며칠 앞두고 한 합의는 그 달의 큰 일이다(예정일은 합의 전에 적힌 것만).
      const strike = m.kind === "ok" && !m.plan ? l.strikes.filter((s) => s.day >= m.from && gapDays(s.day, m.from) <= 3).sort((a, b) => a.day.localeCompare(b.day))[0] : null;
      if (!strike) told.push({ day: m.from < period.from ? period.from : m.from, text, plan: m.plan, big: false });
      else { const n = gapDays(strike.day, m.from); told.push({ day: m.from, text: `${who} 파업 예정일${n ? `을 ${["", "하루", "이틀", "사흘"][n]} 앞둔` : "인"} ${sayDay(m.from)}에 합의했다.`, plan: false, big: true }); }
    }
  }
  // 차례: 예정이 남은 줄을 가까운 날부터, 그다음 최근에 움직인 줄.
  const next = (l: { marks: LaneMark[] }) => { const p = l.marks.find((m) => m.plan); return p ? p.from + p.to : "9999"; };
  lanes.sort((a, b) => next(a).localeCompare(next(b)) || b.last.localeCompare(a.last) || a.name.localeCompare(b.name, "ko"));
  const kept = lanes.slice(0, LANES_MAX), days = new Map<string, number>();
  for (const l of kept) for (const d of new Set(l.marks.filter((m) => m.kind === "ok" && !m.plan).map((m) => m.from))) if (d >= period.from) days.set(d, (days.get(d) ?? 0) + 1);
  const top = [...days].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  if (top) told.push({ day: top[0], text: `${sayDay(top[0])} 하루에 ${places(top[1])}이 합의했다.`, plan: false, big: false });
  // 그림의 끝: 기간 끝, 예정이 더 뒤까지 가면 그 예정의 끝까지.
  const cap = plusDays(to, AHEAD_MAX), far = kept.flatMap((l) => l.marks.filter((m) => m.plan).map((m) => m.to)).reduce((a, b) => (b > a ? b : a), to), until = far < cap ? far : cap;
  return {
    from, to: until, now: realToday >= from && realToday < until ? realToday : "", headline: laneHeadline(kept), lanes: kept.map(({ name, status, marks }) => ({ name, status, marks })), together: top ? { day: top[0], n: top[1] } : null,
    votes: kept.filter((l) => l.rate !== null).slice(0, 6).map((l) => ({ name: l.name, rate: l.rate! })), asks, told: told.sort((a, b) => a.day.localeCompare(b.day)),
  };
}
export const laneKnows = (lanes: LaneResult, kind: MarkKind, day: string) => lanes.lanes.some((l) => l.marks.some((m) => m.kind === kind && m.from <= day && m.to >= day));

// 이야기 글이 같은 기간의 그림 줄을 빠뜨리면 규칙으로 한 문장을 더한다(요청 4878: 같은 때 세 곳의 투표 가운데 한 곳만 쓰던 것).
// 같은 종류·같은 처지(한 일/앞둔 일)는 한 문장으로 묶고, 이미 이름이 나온 줄은 다시 쓰지 않는다. 날짜는 그림의 날짜 그대로다.
const DID: Record<MarkKind, string> = { ok: "합의했다", no: "협의가 결렬됐다", vote: "투표했다", done: "마무리됐다" };
const AHEAD_WORD: Record<MarkKind, string> = { ok: "합의를 앞두고 있다", no: "", vote: "투표를 앞두고 있다", done: "체결을 앞두고 있다" };
export function laneCover(slot: Dated, lanes: Pick<LaneResult, "lanes">, have: string): string {
  const said = squeeze(have), month = mon(slot.from), groups = new Map<string, { kind: MarkKind; plan: boolean; rows: { name: string; m: LaneMark }[] }>();
  for (const l of lanes.lanes) {
    if (said.includes(squeeze(l.name))) continue;
    for (const m of l.marks) {
      if (!overlap(m, slot) || (m.plan && !AHEAD_WORD[m.kind])) continue;
      const key = `${m.plan ? "p" : "d"}${m.kind}`;
      if (!groups.has(key)) groups.set(key, { kind: m.kind, plan: m.plan, rows: [] });
      const g = groups.get(key)!;
      if (!g.rows.some((r) => r.name === l.name)) g.rows.push({ name: l.name, m });
    }
  }
  const order = ["dno", "dok", "dvote", "ddone", "pok", "pvote", "pdone"];
  return [...groups].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b)).map(([, g]) => {
    const spans = g.rows.map((r) => span(r.m, month)), same = spans.every((x) => x === spans[0]), last = g.rows[g.rows.length - 1].name;
    const who = g.rows.map((r, i) => (same ? r.name : `${r.name}(${spans[i]})`)).join("·");
    const subject = same ? josa(last, "은", "는").slice(last.length) : "는";
    return `${who}${subject} ${same ? spans[0] + (g.plan ? " " : "에 ") : ""}${g.plan ? AHEAD_WORD[g.kind] : DID[g.kind]}.`;
  }).join(" ");
}

