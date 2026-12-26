// 옷장 스타일의 '고른 이유'와 '서로 다른 벌'(설계 docs/design/wardrobe-style.md 4-1절). 화면·네트워크·AI 없는 계산.
// - 이유는 보낸 자료에 있는 사실만: 날씨(날짜와 기온), 옷의 색·두께·종류, 마지막 입은 날, 참고한 글.
// - AI가 쓴 이유는 근거(by)와 옷 번호를 달고 온다. 근거가 자료에 없거나 글이 자료와 다른 숫자·색·재질·두께·날을 말하면 그 문장을 버린다.
// - 남은 문장이 둘이 안 되면 자료에서 서버가 바로 쓴 문장으로 채운다. 채울 사실도 없으면 비운다.
type Cloth = { plain?: true; id: string; slot: string; part: string; name: string; kind: string; color: string; material: string; thick: string; last: string | null };
export type StyleSky = { day: string; low: number; high: number; wet: string };
export type StyleWhy = { by: string; text: string };
export const WHY_BY: Readonly<Record<string, string>> = { weather: "날씨", color: "색", thick: "두께·재질", rested: "마지막 입은 날", article: "참고한 글" };
const WHY_LEAST = 2, REST_LONG = 14, TOPS = ["outer", "knit", "shirt", "tee"], DAY_MS = 86400000;
const count = ["", "한", "두", "세", "네", "다섯", "여섯"];
const dayWord = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
// 받침에 맞는 조사. 한글로 끝나지 않으면(영어·숫자) 받침이 없는 쪽.
export function josa(word: string, withEnd: string, without: string): string {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (c >= 0 && c <= 11171 && c % 28 ? withEnd : without);
}

export type StyleFacts = { wear: Cloth[]; sky: StyleSky[]; today: string; from: { title: string; lead: string } | null; name: string; lines: StyleWhy[] };
export function factsOf(o: { wear: Cloth[]; sky: StyleSky[]; today: string; from: { title: string; lead: string } | null; called: (c: Cloth) => string }): StyleFacts {
  const { wear, sky, today, from, called } = o, lines: StyleWhy[] = [];
  const tops = wear.filter((c) => TOPS.includes(c.slot)), order = (c: Cloth) => TOPS.indexOf(c.slot), main = [...tops].sort((a, b) => order(a) - order(b))[0], bottom = wear.find((c) => c.slot === "bottom");
  const pair = [main, bottom ?? wear.find((c) => c !== main)].filter((c): c is Cloth => !!c), title = pair.map((c) => c.name);
  const name = [...(title.length > 1 ? `${josa(title[0], "과", "와")} ${title[1]}` : title[0] ?? "")].slice(0, 60).join("");
  const at = sky[0];
  if (at && tops.length) lines.push({ by: "weather", text: `${Number(at.day.slice(8))}일은 ${at.low}~${at.high}도${/비|눈/.test(at.wet) ? `에 ${at.wet === "비눈" ? "비나 눈" : at.wet} 소식이 있어` : "라"} 위에는 ${count[Math.min(tops.length, 6)]} 겹으로 골랐어요.` });
  const old = wear.filter((c) => restOf(c, today) >= REST_LONG).sort((a, b) => restOf(b, today) - restOf(a, today))[0];
  if (old) lines.push({ by: "rested", text: `${josa(old.name, "은", "는")} ${dayWord(old.last!)} 뒤로 입은 기록이 없어서 넣었어요.` });
  if (main?.color && bottom?.color) lines.push({ by: "color", text: main.color === bottom.color ? `${josa(called(main), "과", "와")} ${josa(called(bottom), "을", "를")} ${main.color} 한 색으로 맞췄어요.` : `${main.color} ${called(main)}에 ${bottom.color} ${josa(called(bottom), "을", "를")} 맞췄어요.` });
  const thick = tops.filter((c) => c.thick);
  if (thick.length > 1 && thick[0].thick !== thick[1].thick) lines.push({ by: "thick", text: `두께가 다른 ${josa(thick[0].name, "과", "와")} ${josa(thick[1].name, "을", "를")} 겹쳤어요.` });
  else if (thick.length) lines.push({ by: "thick", text: `${josa(thick[0].name, "은", "는")} 두께가 ‘${thick[0].thick}’이에요.` });
  if (from && about(from, wear, called)) lines.push({ by: "article", text: `참고한 글 ‘${[...from.title].slice(0, 40).join("")}’의 이야기를 따랐어요.` });
  return { wear, sky, today, from, name, lines };
}
const restOf = (c: Cloth, today: string) => c.last && today ? Math.round((Date.parse(today) - Date.parse(c.last)) / DAY_MS) : -1;
// 그 글이 정말 이 옷이나 입는 법 이야기인가(제목·소개에 그 종류나 입는 법 낱말이 있나).
const WAYS = /소매|단추|밑단|겹쳐|겹치|레이어|톤온톤|색\s?조합|배색|깃|벨트|허리/;
const about = (a: { title: string; lead: string }, wear: Cloth[], called: (c: Cloth) => string) => WAYS.test(`${a.title} ${a.lead}`) || wear.some((c) => `${a.title} ${a.lead}`.includes(called(c)));

// ---------- AI가 쓴 이유 검사 ----------
const COLORS: [RegExp, RegExp][] = [
  [/흰|하얀|화이트|아이보리|크림/, /흰|화이트|아이보리|크림/], [/검정|검은|까만|블랙/, /검정|블랙/], [/회색|그레이|잿빛|차콜|먹색/, /회색|그레이|차콜|먹색/], [/남색|네이비|곤색/, /남색|네이비|진청|인디고/], [/파란|파랑|블루/, /파랑|블루|하늘|남색|네이비|진청|연청/], [/하늘색|스카이/, /하늘/],
  [/초록|녹색|그린/, /초록|그린|올리브|카키/], [/카키/, /카키/], [/올리브/, /올리브|카키/], [/베이지|모래색|오트밀/, /베이지|오트밀|아이보리/], [/갈색|브라운|밤색/, /갈색|브라운|밤색|카멜/], [/빨간|빨강|레드|와인|버건디/, /빨강|레드|와인|버건디/], [/분홍|핑크/, /분홍|핑크/], [/노란|노랑|옐로|주황|보라/, /노랑|옐로|주황|보라/],
];
const STUFFS = ["캐시미어", "린넨", "가죽", "데님", "코듀로이", "나일론", "모직", "스웨이드", "실크", "기모", "플란넬", "트위드", "폴리", "코튼", "방수", "방풍"];
const WOOL = /(?<![가-힣])울(?![가-힣]*(?:하|퉁|리))/, THIN = /얇|얄팍/, THICK = /두껍|두꺼|두툼|도톰/, SOON = /오늘|내일|어제|그저께|며칠|지금|일\s*전|주\s*전|달\s*전/;
const COLD = /추운|추워|추위|쌀쌀|찬\s?바람|영하|한파/, HOT = /더운|더워|더위|무더/, SKY = /기온|날씨|\d\s*도(?![가-힣])|\d\s*도[라예에의로]/;
const REST = /안\s?입|못\s?입|쉬었|쉰|쉬게|오래|오랜|마지막|입은\s?(?:기록|날|지)|최근|자주/, NEVER = /바람|습도|미세먼지|자외선|선물|출근|회의|약속|생일|유행|인기|비싼|저렴|만\s?원|브랜드|체온/;
const SPANS: [RegExp, number][] = [[/한\s?주|일주일/, 7], [/두\s?주|이\s?주/, 14], [/보름/, 15], [/세\s?주|삼\s?주/, 21], [/한\s?달/, 28], [/두\s?달/, 56], [/세\s?달|석\s?달/, 84], [/반년|몇\s?달/, 180]];
export type AiWhy = { by: string; items: (Cloth | undefined)[]; text: string };
// 이 문장이 자료에 있는 사실만 말하나. ok(글) = 고른 옷 종류만 말하나(wardrobe-style.ts claimsOnly).
export function trueWhy(w: AiWhy, f: StyleFacts, ok: (text: string) => boolean): boolean {
  const { text, by } = w, items = w.items as Cloth[], ids = new Set(f.wear.map((c) => c.id));
  if (!text || !Object.hasOwn(WHY_BY, by) || !items.every((c) => c && ids.has(c.id)) || !ok(text) || SOON.test(text) || NEVER.test(text)) return false;
  if (!/요\.?$/.test(text)) return false;
  const said = (re: RegExp) => f.wear.some((c) => re.test(`${c.color} ${c.name}`));
  if (COLORS.some(([word, own]) => word.test(text) && !said(own))) return false;
  const stuff = f.wear.map((c) => `${c.material} ${c.name} ${c.kind}`).join(" ");
  if (STUFFS.some((x) => text.includes(x) && !stuff.includes(x)) || (WOOL.test(text) && !/울|모직|양모|wool/i.test(stuff))) return false;
  const src = items.length ? items : f.wear;
  if (THICK.test(text) && !src.some((c) => /두꺼움/.test(c.thick) || THICK.test(c.name)) || THIN.test(text) && !src.some((c) => /얇음/.test(c.thick) || THIN.test(c.name))) return false;
  const plies = /(한|두|세|네|다섯|여섯)\s?겹/.exec(text)?.[1];
  if (plies && count.indexOf(plies) !== f.wear.filter((c) => TOPS.includes(c.slot)).length) return false;
  // 날씨: 받은 날의 기온과 비·눈만.
  const cold = f.sky.some((d) => d.low <= 10), hot = f.sky.some((d) => d.high >= 25), wet = f.sky.map((d) => d.wet).join("");
  if ((SKY.test(text) || by === "weather") && !f.sky.length || COLD.test(text) && !cold || /영하/.test(text) && !f.sky.some((d) => d.low < 0) || HOT.test(text) && !hot) return false;
  if (/(?<![가-힣])비(?=[가\s에나]|$)/.test(text) && !wet.includes("비") || /(?<![가-힣])눈(?=[이\s에]|$)/.test(text) && !wet.includes("눈")) return false;
  if (by === "weather" && !(SKY.test(text) || COLD.test(text) || HOT.test(text) || /비|눈/.test(text))) return false;
  // 입은 날: 그 옷에 적힌 날이 있어야 하고, 말한 기간보다 오래 쉬었어야 한다.
  const rested = items.filter((c) => c.last);
  if (by === "rested" ? !rested.length || rested.length < items.length : REST.test(text)) return false;
  const rests = rested.map((c) => restOf(c, f.today)), longest = Math.max(-1, ...rests);
  if (by === "rested" && (/최근|자주/.test(text) ? longest > 7 : longest < 7) || SPANS.some(([re, n]) => re.test(text) && longest < n)) return false;
  // 숫자: 자료에 있는 날짜·기온만.
  const nums = new Set<number>(f.sky.flatMap((d) => [Number(d.day.slice(5, 7)), Number(d.day.slice(8)), d.low, d.high])), own = by === "rested" ? new Set(rested.flatMap((c) => [Number(c.last!.slice(5, 7)), Number(c.last!.slice(8))])) : by === "weather" ? nums : new Set<number>();
  if ((text.replace(/영하\s?(\d)/g, "-$1").replace(/~/g, " ").match(/-?\d+(?:\.\d+)?/g) ?? []).some((n) => !own.has(Number(n)))) return false;
  if (by === "color" && !items.concat(items.length ? [] : f.wear).some((c) => c.color)) return false;
  if (by === "thick" && !src.some((c) => c.thick || c.material)) return false;
  return by !== "article"; // 글 이야기는 서버가 제목으로 쓴다(글 내용을 지어낼 수 있는 자리라 AI 문장을 쓰지 않는다)
}
// 근거마다 하나씩 셋까지. 모자라면 서버가 쓴 사실로 둘까지 채운다.
export function checkWhy(rows: AiWhy[], f: StyleFacts, ok: (text: string) => boolean, max: number): StyleWhy[] {
  const out: StyleWhy[] = [], has = (by: string) => out.some((w) => w.by === by);
  for (const w of rows) {
    if (out.length >= max || has(w.by)) continue;
    if (trueWhy(w, f, ok)) out.push({ by: w.by, text: w.text.replace(/\.?$/, ".") });
    else if (w.by === "article") out.push(...f.lines.filter((l) => l.by === "article"));
  }
  for (const l of f.lines) if (out.length < WHY_LEAST && !has(l.by)) out.push(l);
  return out;
}

// 두 벌이 다른가: 모자·소품·기본 무지티는 세지 않고, 다른 옷이 least벌 이상이며 그중 하나는 신발이 아니다.
export function apart(a: Cloth[], b: Cloth[], least: number): boolean {
  const core = (l: Cloth[]) => l.filter((c) => !c.plain && c.slot !== "hat" && c.slot !== "acc"), diff = (x: Cloth[], y: Cloth[]) => core(x).filter((c) => !core(y).some((d) => d.id === c.id)), one = diff(a, b), two = diff(b, a);
  return Math.max(one.length, two.length) >= least && [...one, ...two].some((c) => c.slot !== "shoes");
}
