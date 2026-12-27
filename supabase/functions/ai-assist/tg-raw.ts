// 텔레그램 소식 원문 줄을 AI 재료로 다듬는 공용 순수 함수(사용자 결정 변경 10/29 07:29~07:30: 텔레그램 원문·보낸 사람 이름도 AI 재료).
// Web2에 물어보기(ask_web2)가 쓴다(교섭·회의 전 한 장은 S62-27에서 지움). 입출력(표 읽기)은 handler.ts.
// - 원문(app_feed_items.raw_text, 업무 텔레그램만)은 collector-feed가 "HH:MM 라벨[ (전달)]: 말" 줄로 남긴다(라벨 A·B…).
// - 라벨 → 표시 이름은 collector-feed(TG-발언자이름 결정 3)와 같은 순서: 사용자가 붙인 이름 → 본인 표시면 "나" → 라벨 그대로.
//   자동 이름·열쇠·사람 id는 쓰지 않는다. 개인 텔레그램 표는 이 모듈과 무관하다(읽지 않음).
// - 연락처 가리기는 부르는 쪽이 넘긴다(evidence.ts maskEvidenceText·scrub). 줄마다 가린 뒤 " / "로 이어 상한에서 자른다.
//   (자른 뒤에 가리면 잘린 번호가 남을 수 있어서 먼저 가린다.) 이 파일은 두 쓰임이 같은 내용으로 둔다(import 없음).

export const TG_RAW_CHARS = 600;
export const TG_RAW_MAX_ITEMS = 8;
export const TG_NAME_CHARS = 40;

const LABEL = /^[A-Z]{1,3}$/;
const LINE = /^(\d{2}:\d{2}) ([A-Z]{1,3})( \(전달\))?: ?(.*)$/;
const cleanName = (v: unknown) =>
  typeof v === "string" ? [...v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim().normalize("NFC")].slice(0, TG_NAME_CHARS).join("") : "";

// day_senders 줄({room_key, day, label, sender_id})과 senders 줄({id, name, is_self})로 "방|날짜" → (라벨 → 표시 이름).
export function tgNameMaps(daySenders: unknown, senders: unknown): Map<string, Map<string, string>> {
  const people = new Map<string, { name: string; self: boolean }>();
  if (Array.isArray(senders)) {
    for (const s of senders as Record<string, unknown>[]) {
      if (typeof s?.id !== "string") continue;
      people.set(s.id.toLowerCase(), { name: cleanName(s.name), self: s.is_self === true });
    }
  }
  const out = new Map<string, Map<string, string>>();
  if (!Array.isArray(daySenders)) return out;
  for (const r of daySenders as Record<string, unknown>[]) {
    const label = typeof r?.label === "string" ? r.label : "";
    if (!LABEL.test(label) || typeof r.room_key !== "string" || typeof r.day !== "string" || typeof r.sender_id !== "string") continue;
    const p = people.get(r.sender_id.toLowerCase());
    const name = p?.name || (p?.self ? "나" : "");
    if (!name) continue;
    const key = r.room_key + "|" + r.day.slice(0, 10);
    if (!out.has(key)) out.set(key, new Map());
    out.get(key)!.set(label, name);
  }
  return out;
}

// 이름 표 읽기(입출력은 부르는 쪽의 read — 로그인 토큰 GET, owner RLS). 이번 소식들의 방·날짜 줄만, 내 작업공간 줄만 읽는다.
// read가 던지면 그대로 던진다(부르는 쪽이 라벨 그대로로 물러난다). 표: app_tg_day_senders(방·날짜·라벨 → 사람), app_tg_senders(사람 → 이름·본인).
const ROOM = /^[A-Za-z0-9_.:-]{1,100}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// 이름 표 두 개를 읽어 그대로 돌려준다(tgNamesFor·tgSelfFor가 함께 쓴다).
async function tgPeopleRead(read: (path: string) => Promise<unknown>, workspaceId: string, rows: Record<string, unknown>[]): Promise<{ links: unknown; people: unknown } | null> {
  const rooms = [...new Set(rows.map((r) => r.room_key).filter((k): k is string => typeof k === "string" && ROOM.test(k)))];
  const days = [...new Set(rows.map((r) => (typeof r.day === "string" ? r.day.slice(0, 10) : "")).filter((d) => DAY.test(d)))];
  if (!rooms.length || !days.length) return null;
  const ws = encodeURIComponent(workspaceId);
  const list = encodeURIComponent(rooms.map((x) => `"${x}"`).join(","));
  const links = await read(`app_tg_day_senders?workspace_id=eq.${ws}&room_key=in.(${list})&day=in.(${days.join(",")})&select=room_key,day,label,sender_id&limit=400`);
  const ids = [...new Set((Array.isArray(links) ? links as Record<string, unknown>[] : []).map((r) => r?.sender_id).filter((v): v is string => typeof v === "string" && ID.test(v)))];
  const people = ids.length ? await read(`app_tg_senders?workspace_id=eq.${ws}&id=in.(${ids.join(",")})&select=id,name,is_self&limit=${ids.length}`) : [];
  return { links, people };
}
export async function tgNamesFor(read: (path: string) => Promise<unknown>, workspaceId: string, rows: Record<string, unknown>[]): Promise<Map<string, Map<string, string>>> {
  const got = await tgPeopleRead(read, workspaceId, rows);
  return got ? tgNameMaps(got.links, got.people) : new Map();
}

// S73-145 FORGET-내요청빼기: "방|날짜" → 그 방·그날 '나'(본인 표시 is_self)의 라벨 모음. 표시가 없는 방·날은 열쇠 자체가 없다(모름).
export function tgSelfMaps(daySenders: unknown, senders: unknown): Map<string, Set<string>> {
  const self = new Set<string>();
  if (Array.isArray(senders)) for (const s of senders as Record<string, unknown>[]) if (typeof s?.id === "string" && s.is_self === true) self.add(s.id.toLowerCase());
  const out = new Map<string, Set<string>>();
  if (!Array.isArray(daySenders)) return out;
  for (const r of daySenders as Record<string, unknown>[]) {
    const label = typeof r?.label === "string" ? r.label : "";
    if (!LABEL.test(label) || typeof r.room_key !== "string" || typeof r.day !== "string" || typeof r.sender_id !== "string") continue;
    if (!self.has(r.sender_id.toLowerCase())) continue;
    const key = r.room_key + "|" + r.day.slice(0, 10);
    if (!out.has(key)) out.set(key, new Set());
    out.get(key)!.add(label);
  }
  return out;
}
export async function tgSelfFor(read: (path: string) => Promise<unknown>, workspaceId: string, rows: Record<string, unknown>[]): Promise<Map<string, Set<string>>> {
  const got = await tgPeopleRead(read, workspaceId, rows);
  return got ? tgSelfMaps(got.links, got.people) : new Map();
}

// S73-145: 원문 줄("HH:MM 라벨[ (전달)]: 말")의 보낸 사람으로 정한 이 소식의 보낸 쪽(결정적 규칙 — AI 글 해석이 아님).
// me = 모든 메시지를 '나'가 보냄, mixed = 나와 다른 사람, others = 나 없음. 원문이 없거나 그 방·날의 '나'를 모르면 null.
export type TgSentBy = "me" | "mixed" | "others";
export function tgSentBy(raw: unknown, selfLabels: ReadonlySet<string> | undefined): TgSentBy | null {
  if (typeof raw !== "string" || !selfLabels || !selfLabels.size) return null;
  let mine = 0, other = 0;
  for (const line of raw.split(/\r?\n/)) {
    const m = LINE.exec(line);
    if (!m) continue;
    if (selfLabels.has(m[2])) mine++; else other++;
  }
  if (!mine && !other) return null;
  return !other ? "me" : !mine ? "others" : "mixed";
}
// FGS2 FORGET-내말빼기(요청 #4007): 섞인 기록(나+남)에서 '나'가 아닌 사람이 쓴 원문 줄만 남긴다(결정적 — 라벨로만 거름).
// 줄 모양("HH:MM 라벨[ (전달)]: 말")이 아닌 줄(이어지는 여러 줄 글)은 바로 앞 줄의 보낸 이를 따른다. '나'를 모르면 빈 배열.
export function tgOthersLines(raw: unknown, selfLabels: ReadonlySet<string> | undefined): string[] {
  if (typeof raw !== "string" || !selfLabels || !selfLabels.size) return [];
  const out: string[] = [];
  let keep = false;
  for (const line of raw.split(/\r?\n/)) {
    const m = LINE.exec(line);
    if (m) keep = !selfLabels.has(m[2]);
    if (keep && line.trim()) out.push(line);
  }
  return out;
}
export const tgNameKey = (r: Record<string, unknown>) => `${r.room_key}|${typeof r.day === "string" ? r.day.slice(0, 10) : ""}`;

// 원문 → AI 재료 한 줄. 라벨을 표시 이름으로 바꾸고(같은 이름이 둘 이상이면 뒤에 (라벨)), 줄마다 mask(연락처 가림)를 거쳐 max자에서 자른다.
export function tgRawForAi(raw: unknown, names: ReadonlyMap<string, string>, mask: (s: string) => string, max = TG_RAW_CHARS): string {
  if (typeof raw !== "string" || !raw.trim()) return "";
  const count = new Map<string, number>();
  for (const n of names.values()) count.set(n, (count.get(n) ?? 0) + 1);
  const who = (label: string) => {
    const n = names.get(label);
    return n ? ((count.get(n) ?? 0) > 1 ? `${n}(${label})` : n) : label;
  };
  const parts: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const m = LINE.exec(line);
    const text = m ? `${m[1]} ${who(m[2])}${m[3] ?? ""}: ${m[4]}` : line;
    const s = mask(text).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim();
    if (s) parts.push(s);
  }
  const all = [...parts.join(" / ")];
  return all.length > max ? all.slice(0, max).join("") + "…" : all.join("");
}
