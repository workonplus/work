// collector-feed 통화: 기존 통화 분석 파일(검토__…md, Gemini가 이미 만든 것)을 읽기만 한다. AI를 부르지 않는다.
// (docs/design/call-telegram-feed.md 1.3·3.2·3.4·4.2·4.5절, Q10~Q13)
// 기준 형식: 명진의 통화 분석 v3.3(2026-10-24 19:30 적용), v3.5(개인 통화도 요약을 남김, status "개인"). 3.1·3.2·3.4 파일도 새 칸 없이 그대로 읽는다.
// v3.3 새 칸: speaker_labels({"화자1": "나", "화자2": "소속 이름 직책"} 한 줄 JSON — 전사 줄 앞 `화자N:`을 이 값으로 바꿔 저장),
//   counterparty_name·counterparty_title·counterparty_organization(상대 표시의 첫째 재료), 애매한 통화(is_work_related "" + status "애매")는 개수만.
// - 앞머리(frontmatter): analysis_version(3.x만), status, is_work_related(true/false), call_title('조직 · 사람 직함 · 주제'),
//   related_organizations(["담당조직 정식 이름", …]), recording_datetime, source_txt_id, source_txt_name, analysis_model, analysis_at.
// - 구분: is_work_related=true → 업무, false 또는 status '개인' → 개인, 칸 없음(옛 3.1·비어 있음) → 구분 없음. status '분석실패' → failed.
// - 가져오는 절: 상대 이름·직책(있을 때), 핵심요약, 약속 후보, 결정 후보, 후속확인 필요사항. 판단 메모·중요 원문·애매 표현·AI 메모는 읽지 않는다.
//   v3.2 약속·결정 후보는 항목마다 `### 1. 내용` 아래 근거 줄이 붙는다 → `###` 줄만 항목으로 읽고 근거 줄은 버린다.
// - 업무는 업무 통화함(app_feed_items) 재료를 만든다. 개인·애매(CALL-개인통화함 2단계, v3.5)는 분석 파일에 핵심요약이 있고 제목·녹음 시각이 있으면
//   개인 통화함 표 재료(box)를 만든다. 개인은 조직·프로젝트 연결 재료를 만들지 않는다(상대 글만).
//   요약이 없는 옛 개인 기록(3.2~3.4)·status '애매'가 아닌 구분 없음(옛 3.1·비어 있음)은 box가 null이라 개수만 센다. 모양이 다르면 failed.
// 순수 함수만 둔다(네트워크·로그 없음). 바깥에서 온 글이므로 제어 문자를 지우고 길이를 자른다.
import { matchOrg, mentionedOrgs, orgAllNames, orgKey, orgKeys } from "../_shared/org-name-match.mjs";
import { callTitlePerson, parseContact, personPart, resolveCallCounterpart } from "../_shared/call-counterpart.mjs";

export const CALL_LIMITS = Object.freeze({
  analysisBytes: 64 * 1024,
  // 분석 파일 + 전사 txt 합계(설계 4.4절 200 KB). raw_text 상한(204800 bytes)과 같다.
  totalBytes: 204800,
  title: 80,
  point: 300,
  points: 8,
  counterpart: 100,
  model: 100,
});

export type OrgRow = { id: string; name: string; aliases?: string[] | null; active?: boolean | null };
// 개인 통화함 표의 한 줄 재료. 업무 줄과 달리 organization_id가 없다.
export type BoxCall = {
  day: string;
  occurred_at: string;
  title: string;
  points: string[];
  counterpart: string | null;
  counterpart_basis: CounterpartBasis | null;
  speaker_split: boolean;
  raw_text: string | null;
  model: string | null;
  judged_at: string | null;
};
export type CounterpartBasis = "contact" | "calendar" | "telegram" | "analysis";
// CALLNAME: 상대 이름 확정의 추가 재료(통화마다). calendar = 앱 스크립트가 보낸 통화 무렵 일정(선택 칸), telegram = 최근 7일 보낸 이 이름(서버가 읽음).
// 둘 다 이름 맞추기에만 쓰고 저장하지 않는다.
export type CallClues = { calendar?: CalendarClue[]; telegram?: string[] };
export type CalendarClue = { start: string; end: string; title: string; people: string[] };
export type CallParsed =
  | { kind: "failed"; day: string | null }
  | { kind: "personal"; day: string | null; box: BoxCall | null }
  | { kind: "unsure"; day: string | null; box: BoxCall | null }
  | {
    kind: "business";
    day: string;
    occurred_at: string;
    title: string;
    points: string[];
    counterpart: string | null;
    counterpart_basis: CounterpartBasis | null;
    organization_id: string | null;
    speaker_split: boolean;
    raw_text: string | null;
    model: string | null;
    judged_at: string | null;
  };

const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g;
const ANY_CONTROL = /[\u0000-\u001f\u007f]/g;
const chars = (s: string) => [...s];
const cut = (s: string, n: number) => chars(s).slice(0, n).join("");
// 한 줄 글: 제어 문자·줄바꿈을 빈칸으로, 마크다운 굵게 표시를 지운다.
export function cleanLine(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const s = value.normalize("NFC").replace(ANY_CONTROL, " ").replace(/\*\*|__/g, "").replace(/\s+/g, " ").trim();
  return s ? cut(s, max).trim() || null : null;
}

// 한국 시각(+09:00) 날짜·시각 계산.
const KST_MS = 9 * 3600 * 1000;
export const kstDay = (ms: number) => new Date(ms + KST_MS).toISOString().slice(0, 10);

// "2026-10-24 14:30:00", "2026-10-24T14:30:00+09:00", "2026.10.24 14:30" 등. 시간대가 없으면 한국 시각으로 본다.
export function parseKstDateTime(value: unknown): number | null {
  if (typeof value !== "string" || value.length > 64) return null;
  const m = /^\s*(\d{4})[-./](\d{1,2})[-./](\d{1,2})[ T]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?\s*(Z|[+-]\d{2}:?\d{2})?\s*$/.exec(value);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? "0"].map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return null;
  let offsetMin = 9 * 60;
  if (m[7] === "Z") offsetMin = 0;
  else if (m[7]) {
    const sign = m[7][0] === "-" ? -1 : 1, digits = m[7].slice(1).replace(":", "");
    offsetMin = sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2)));
  }
  const ms = Date.UTC(y, mo - 1, d, h, mi, s) - offsetMin * 60000;
  const back = new Date(ms + offsetMin * 60000);
  if (back.getUTCDate() !== d || back.getUTCMonth() !== mo - 1) return null;
  return Number.isFinite(ms) ? ms : null;
}

// 전사 파일 이름 `통화 <번호 또는 연락처 이름>_<YYMMDD>_<HHMMSS>.txt`에서 연락처와 시각.
export function transcriptName(value: unknown): { contact: string | null; at: number | null } {
  if (typeof value !== "string" || value.length > 300) return { contact: null, at: null };
  const m = /^통화\s+(.+?)_(\d{2})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})(?:\.txt)?$/.exec(value.normalize("NFC").trim());
  if (!m) return { contact: null, at: null };
  const at = parseKstDateTime(`20${m[2]}-${m[3]}-${m[4]} ${m[5]}:${m[6]}:${m[7]}`);
  const raw = cleanLine(m[1], CALL_LIMITS.counterpart);
  // 번호(숫자·하이픈·+·빈칸만)는 상대 표기로 쓰지 않는다.
  const contact = raw && !/^[\d\s+()-]+$/.test(raw) && !hasPhone(raw) ? raw : null;
  return { contact, at };
}
export const hasPhone = (s: string) => /\d{2,4}[\s-]?\d{3,4}[\s-]?\d{4}/.test(s) || /\d{7,}/.test(s);

// CALL-업무기본: 전사 파일 이름의 연락처(번호든 이름이든) 원본 글. 상대 표기로는 쓰지 않고, 아래 두 가지에만 쓴다.
// ① 연락처 이름 규칙(contactIsWork) ② 상대별 기억의 열쇠(contactDigest의 재료). 어디에도 저장·기록하지 않는 글이다.
export function contactRaw(sourceTxtName: unknown): string | null {
  if (typeof sourceTxtName !== "string" || sourceTxtName.length > 300) return null;
  const m = /^통화\s+(.+?)_\d{6}_\d{6}(?:\.txt)?$/.exec(sourceTxtName.normalize("NFC").trim());
  const raw = m ? cleanLine(m[1], CALL_LIMITS.counterpart) : null;
  return raw;
}
export function sourceTxtNameOf(analysisMd: string): string | null {
  const fm = frontmatter(analysisMd);
  return fm ? (fm.meta.source_txt_name ?? null) : null;
}
// 같은 상대를 같은 열쇠로 묶는 재료: 번호(숫자 7자 이상)는 숫자만, 이름은 띄어쓰기·문장부호를 뺀 소문자. 모르면 null.
export function contactNorm(raw: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length >= 7 && /^[\d\s+()-]+$/.test(raw)) return `n:${digits.replace(/^82/, "0").replace(/^0+/, "0")}`;
  const name = orgKey(raw);
  return name ? `t:${name}` : null;
}
// 열쇠: 작업공간별 SHA-256(소금 = 작업공간 id). DB에는 이 값만 둔다(번호·이름 원문은 저장하지 않는다).
export async function contactDigest(workspaceId: string, norm: string | null): Promise<string | null> {
  if (!norm) return null;
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`call-contact:${workspaceId}:${norm}`)));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// 업무 꼬리표: 연락처 이름이 두 낱말 이상이고 그중 한 낱말이 이 꼬리표로 끝날 때(예: `가상 의원실 홍길동`). 담당조직 목록에 없는 곳(의원실·기자·부처)을 위한 것.
const WORK_TAG = /(의원실|보좌관|비서관|기자|노동조합|노조|지부|지회|연맹|협의회|고용노동부|노동부|국회|대통령실|시청|도청|군청|구청|공단|공사)$/;
const MIN_ORG_KEY = 3;
// 연락처 이름에 아는 조직 이름·약칭(정식 이름 + 별칭, 쓰지 않음 제외)이 들어 있거나 업무 꼬리표가 있으면 true. 번호만 있는 연락처는 항상 false.
// 기계 규칙이다(AI 호출 없음). 너무 짧은 이름(3자 미만)은 우연히 겹치기 쉬워 쓰지 않는다.
export function contactIsWork(raw: string | null, orgs: OrgRow[]): boolean {
  if (!raw || /^[\d\s+()-]+$/.test(raw) || hasPhone(raw)) return false;
  const whole = orgKey(raw);
  if (!whole) return false;
  for (const o of orgs) {
    if (!o || o.active === false) continue;
    for (const name of orgAllNames(o)) {
      for (const k of orgKeys(name)) if ([...k].length >= MIN_ORG_KEY && whole.includes(k)) return true;
    }
  }
  const tokens = raw.normalize("NFC").split(/[\s_·,/()[\]-]+/).filter(Boolean);
  return tokens.length >= 2 && tokens.some((t) => WORK_TAG.test(t));
}

// 앞머리: 맨 앞 `---` 줄 사이의 `key: value`. 따옴표 한 겹은 벗긴다.
export function frontmatter(md: string): { meta: Record<string, string>; body: string } | null {
  const lines = md.replace(/^﻿/, "").split(/\r?\n/);
  if (lines[0]?.trim() !== "---") return null;
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  if (end < 0) return null;
  const meta: Record<string, string> = {};
  for (const line of lines.slice(1, end)) {
    const m = /^([A-Za-z_][A-Za-z0-9_]{0,40})\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if (v.length >= 2 && ((v[0] === '"' && v.at(-1) === '"') || (v[0] === "'" && v.at(-1) === "'"))) v = v.slice(1, -1);
    if (!(m[1] in meta)) meta[m[1]] = v;
  }
  return { meta, body: lines.slice(end + 1).join("\n") };
}

// 절 이름(띄어쓰기·가운뎃점·번호를 뺀 것) → 이 함수가 쓰는 이름. 나머지 절은 읽지 않는다.
const SECTION_KEYS: ReadonlyArray<[string, string]> = [
  ["상대이름직책", "counterpart"], ["상대", "counterpart"], ["핵심요약", "summary"], ["약속후보", "promises"],
  ["결정후보", "decisions"], ["후속확인", "followups"],
];
const normHeading = (s: string) => s.normalize("NFC").replace(/\*\*|__/g, "").replace(/^\s*\d+\s*[.)]\s*/, "")
  .replace(/[\s·‧・/:：()（）[\]]/g, "");
// 약속·결정 후보 절 안의 `###` 이하 제목은 항목 한 줄로 읽고, 그 아래 근거 줄(주체·원문표현 등)은 버린다(v3.2 모양).
const ITEM_SECTIONS = new Set(["promises", "decisions"]);
export function sections(body: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  let current: string | null = null;
  let inItem = false;
  for (const line of body.split(/\r?\n/)) {
    const sub = /^\s{0,3}#{3,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (sub && current && ITEM_SECTIONS.has(current)) {
      out[current].push(`- ${sub[1].replace(/^\d{1,2}[.)]\s+/, "")}`);
      inItem = true;
      continue;
    }
    const h = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(line) ?? /^\s*\*\*([^*]{1,40})\*\*\s*:?\s*$/.exec(line);
    if (h) {
      inItem = false;
      const name = normHeading(h[1]);
      const hit = SECTION_KEYS.find(([k]) => name === k || (k !== "상대" && name.startsWith(k)));
      current = hit ? hit[1] : null;
      if (current && !out[current]) out[current] = [];
      continue;
    }
    if (current && !inItem) out[current].push(line);
    // S61-9 FORGET-요청방향: 약속 후보 근거 줄 `- 주체: 이름 (우리측|상대측|제3자)`의 편만 항목 끝에 남긴다(이름은 옮기지 않음).
    // 누가 할 일인지가 통화 점에 남아야 소식 고르기(journal-memorable)가 내가 남에게 부탁한 일을 내 할 일로 적지 않는다.
    else if (current === "promises" && inItem && out.promises.length) {
      const side = /^\s*[-*]\s*주체\s*[:：].*[(（]\s*(우리측|상대측|제3자)\s*[)）]\s*$/.exec(line)?.[1];
      const last = out.promises.length - 1;
      if (side && !/\((우리가|상대가) 할 일\)$/.test(out.promises[last])) out.promises[last] += side === "우리측" ? " (우리가 할 일)" : " (상대가 할 일)";
    }
  }
  return out;
}

const EMPTY_ITEM = /^(없음|해당\s*없음|특이\s*사항\s*없음|n\/?a|-|—|확인\s*불가|확인\s*필요|미상|불명|(장기적으로\s*남길\s*)?핵심\s*요약\s*없음)\.?$/i;
// 절 안의 점 목록. `- `, `* `, `• `, `1. ` 머리를 떼고, "없음"류는 뺀다.
export function bullets(lines: string[] | undefined, max: number = CALL_LIMITS.point): string[] {
  const out: string[] = [];
  for (const line of lines ?? []) {
    const stripped = line.replace(/^\s*(?:[-*•·]|\d{1,2}[.)])\s+/, "").replace(/^\s*>\s?/, "");
    const v = cleanLine(stripped, max);
    if (!v || EMPTY_ITEM.test(v)) continue;
    out.push(v);
  }
  return out;
}

// 제목이 없을 때: 핵심요약 첫 점의 첫 문장(80자까지).
export function firstSentence(text: string): string | null {
  // 숫자 뒤 점(날짜 "10. 28.")에서는 끊지 않는다.
  const m = /^(.+?(?:(?<!\d)[.!?。](?=\s|$)|다\.|요\.))/.exec(text);
  return cleanLine(m ? m[1] : text, CALL_LIMITS.title);
}

// 점 목록: 핵심요약 앞 3개 → 결정 후보([확정]) → 약속 후보([예정]) → 후속확인([확인]) → 핵심요약 나머지. 8개까지.
// 날짜·숫자는 분석 글 그대로 둔다. 머리표는 화면이 "확정/예정" 표시로 바꾼다.
export function pointsOf(s: Record<string, string[]>): string[] {
  const tag = (t: string, list: string[]) => list.map((p) => cut(`[${t}] ${p}`, CALL_LIMITS.point));
  const summary = bullets(s.summary);
  const ordered = [
    ...summary.slice(0, 3), ...tag("확정", bullets(s.decisions)), ...tag("예정", bullets(s.promises)),
    ...tag("확인", bullets(s.followups)), ...summary.slice(3),
  ];
  return [...new Set(ordered)].slice(0, CALL_LIMITS.points);
}

// FORGETWORK ①-b3(요청 4411, 설계 docs/design/forget-work-repurpose.md 2절 — 통화 쪽): 통화 분석의 '약속 후보' 가운데 **상대가 하기로 한 것**만
// '기다리는 것'(app_waiting_items) 재료로 고른다. AI를 부르지 않는다 — 분석 파일이 항목마다 붙인 근거 줄 `- 주체: … (상대측)`만 읽는다
// 우리 쪽·제3자·주체를 모르는 항목은 넣지 않는다(내 약속은 내가 바로 하는 일 — 사용자 후기. 제3자는 통화 상대가 아니라 누구를 기다릴지 모른다).
// 기한은 항목 글에 '10. 27.(월)까지'·'기한 10/27'·'10월 27일까지'처럼 **기한임이 드러난 날짜**가 있을 때만 읽는다(없으면 null → 화면 규칙 '말한 날 + 3일').
// 해는 통화한 날 기준: 그날보다 60일 넘게 앞선 날짜면 다음 해로 본다. 없는 날짜(2월 30일)는 버린다.
export type CallPromise = { what: string; due: string | null };
export const CALL_PROMISE_LIMITS = Object.freeze({ items: 5, what: 100 });
const DUE_PATTERNS: ReadonlyArray<RegExp> = [
  /(?:기한|시한|마감)\s*[:：]?\s*(?:(\d{4})\s*[.\-/년]\s*)?(\d{1,2})\s*(?:[.\-/]|월)\s*(\d{1,2})/,
  /(?:(\d{4})\s*[.\-/년]\s*)?(\d{1,2})\s*(?:[.\-/]|월)\s*(\d{1,2})\s*(?:\.|일)?\s*(?:\([^)]{1,3}\))?\s*(?:까지|이내|안에|전까지)/,
];
export function promiseDueDay(text: string, callDay: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(callDay)) return null;
  for (const re of DUE_PATTERNS) {
    const m = re.exec(text);
    if (!m) continue;
    const mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) continue;
    const dayOf = (y: number) => {
      const ms = Date.UTC(y, mo - 1, d), back = new Date(ms);
      return back.getUTCMonth() === mo - 1 && back.getUTCDate() === d && y >= 2000 && y <= 2100 ? back.toISOString().slice(0, 10) : null;
    };
    if (m[1]) return dayOf(Number(m[1]));
    const year = Number(callDay.slice(0, 4)), same = dayOf(year);
    if (!same) return dayOf(year + 1);
    return Date.parse(`${callDay}T00:00:00Z`) - Date.parse(`${same}T00:00:00Z`) > 60 * 86400000 ? dayOf(year + 1) : same;
  }
  return null;
}
export function callPromisesToMe(analysisMd: string, callDay: string): CallPromise[] {
  const fm = frontmatter(analysisMd);
  if (!fm) return [];
  // sections()는 제3자 항목에도 '(상대가 할 일)'을 붙이므로(통화 점 표시용) 여기서는 근거 줄을 직접 읽어 **상대측만** 고른다.
  const items: { text: string; theirs: boolean }[] = [];
  let inPromises = false;
  for (const line of fm.body.split(/\r?\n/)) {
    const sub = /^\s{0,3}#{3,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (sub && inPromises) { items.push({ text: sub[1].replace(/^\d{1,2}[.)]\s+/, ""), theirs: false }); continue; }
    const h = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(line) ?? /^\s*\*\*([^*]{1,40})\*\*\s*:?\s*$/.exec(line);
    if (h) { inPromises = normHeading(h[1]).startsWith("약속후보"); continue; }
    if (!inPromises || !items.length) continue;
    const side = /^\s*[-*]\s*주체\s*[:：].*[(（]\s*(우리측|상대측|제3자)\s*[)）]\s*$/.exec(line)?.[1];
    if (side === "상대측") items[items.length - 1].theirs = true;
  }
  const out: CallPromise[] = [], seen = new Set<string>();
  for (const it of items) {
    if (!it.theirs) continue;
    const what = cleanLine(it.text, CALL_PROMISE_LIMITS.what);
    if (!what || EMPTY_ITEM.test(what) || seen.has(what)) continue;
    seen.add(what);
    out.push({ what, due: promiseDueDay(what, callDay) });
    if (out.length >= CALL_PROMISE_LIMITS.items) break;
  }
  return out;
}

// 상대 표기(Q11): 재료는 분석의 '상대 이름·직책' 절과 전사 파일 이름의 연락처 이름.
// 소속은 Web2 담당조직 이름(별칭·자동 규칙 포함)과 딱 하나 맞을 때만 붙인다. 모양: `소속조직 이름 직책`. 모르면 null.
export function counterpartOf(lines: string[] | undefined, contact: string | null, orgs: OrgRow[]) {
  const active = orgs.filter((o) => o && o.active !== false && typeof o.name === "string");
  const fields: Record<string, string> = {};
  const free: string[] = [];
  for (const b of bullets(lines, 200)) {
    const kv = /^(이름|성명|직책|직위|소속|조직|소속\s*조직)\s*[:：]\s*(.+)$/.exec(b);
    if (kv) {
      const key = /^(이름|성명)$/.test(kv[1]) ? "name" : /^(직책|직위)$/.test(kv[1]) ? "role" : "org";
      if (!fields[key]) fields[key] = kv[2].trim();
    } else free.push(b);
  }
  let name = fields.name ?? "", role = fields.role ?? "", orgText = fields.org ?? "";
  if (!name && free[0] && !EMPTY_ITEM.test(free[0])) {
    // `홍길동 위원장 (가상노조)` / `가상노조 홍길동 위원장`
    let line = free[0];
    const paren = /[(（]([^)）]{1,60})[)）]/.exec(line);
    if (paren) { if (!orgText) orgText = paren[1].trim(); line = line.replace(paren[0], " "); }
    name = line.replace(/\s+/g, " ").trim();
  }
  if (!name && contact) name = contact;
  let org: OrgRow | null = orgText ? matchOrg(orgText, active) : null;
  if (!org && name) {
    // 이름 줄 안의 한 낱말이 담당조직 하나와 맞으면 소속으로 본다(두 낱말 이상 맞으면 애매해서 붙이지 않는다).
    const words = name.split(" ");
    const hits = words.map((w, i) => ({ i, o: w.length >= 2 ? matchOrg(w, active) : null })).filter((x) => x.o);
    if (hits.length === 1) { org = hits[0].o; name = words.filter((_, i) => i !== hits[0].i).join(" "); }
  } else if (org && name) {
    name = name.split(" ").filter((w) => matchOrg(w, [org!]) === null).join(" ");
  }
  const person = [name, role].map((v) => cleanLine(v, 60) ?? "").filter(Boolean).join(" ");
  if (!person || hasPhone(person) || EMPTY_ITEM.test(person)) return { counterpart: null, organization_id: org ? org.id : null };
  return { counterpart: cleanLine([org?.name ?? "", person].filter(Boolean).join(" "), CALL_LIMITS.counterpart), organization_id: org ? org.id : null };
}

// 전문이 화자별 줄인가(4.5절): 줄이 둘 이상이고 모든 줄이 `머리: ` 모양이며 `나:` 또는 `화자1:` 줄이 있다.
export function speakerSplit(transcript: string): boolean {
  const lines = transcript.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return false;
  const head = /^([^:：\s][^:：]{0,59})\s*[:：]\s+\S/;
  if (!lines.every((l) => head.test(l))) return false;
  return lines.some((l) => /^(나|화자\s?1)\s*[:：]/.test(l));
}

// speaker_labels: {"화자1": "나", "화자2": "소속 이름 직책"}. 한 줄 JSON. 키는 `화자N`만, 값은 문자열("" 포함)만 받는다. 모양이 다르면 빈 표.
export function speakerLabelsOf(value: unknown): Record<string, string> {
  if (typeof value !== "string" || value.length > 2000 || !value.trim().startsWith("{")) return {};
  try {
    const obj = JSON.parse(value);
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (!/^화자\d{1,2}$/.test(k) || typeof v !== "string") continue;
      // 줄 머리 `이름: 글` 모양을 깨지 않도록 쌍점을 뺀다. 번호 모양은 쓰지 않는다.
      const label = cleanLine(v.replace(/[:：]/g, " "), 60);
      if (label && !hasPhone(label)) out[k] = label;
    }
    return out;
  } catch {
    return {};
  }
}

// 전사 줄 머리의 `화자N:`을 표의 이름으로 바꾼다. 표에 없거나 빈 값이면 `화자N` 그대로, 줄 가운데 글은 건드리지 않는다.
export function applySpeakerLabels(transcript: string, labels: Record<string, string>): string {
  if (!Object.keys(labels).length) return transcript;
  return transcript.split(/\r?\n/).map((line) => {
    const m = /^(\s*)(화자)\s?(\d{1,2})(\s*[:：]\s*)(.*)$/.exec(line);
    const label = m ? labels[`화자${Number(m[3])}`] : undefined;
    return m && label ? `${m[1]}${label}: ${m[5]}` : line;
  }).join("\n");
}

// 요약·제목 글 안의 `상대방(화자N)`·`화자N`도 같은 표의 이름으로 바꾼다(CALL-목록상세정리). 표에 없거나 빈 값이면 그대로 둔다.
// `화자0`(0번부터 매긴 옛 분석)도 표 키가 `화자0`이면 같은 방식으로 바뀐다. 번호 앞뒤에 다른 숫자가 붙은 것(`화자10`의 `화자1`)은 건드리지 않는다.
export function applySpeakerLabelsInText(text: string, labels: Record<string, string>): string {
  if (!Object.keys(labels).length) return text;
  const name = (n: string) => labels[`화자${Number(n)}`];
  return text
    .replace(/(?:상대방|상대)\s*[(（]\s*화자\s?(\d{1,2})\s*[)）]/g, (m, n) => name(n) ?? m)
    .replace(/화자\s?(\d{1,2})(?!\d)/g, (m, n) => name(n) ?? m);
}

export const KNOWN_VERSION = /^3\.\d{1,3}$/;

// 구분(v3.2): is_work_related=true → 업무, false 또는 status '개인' → 개인, 칸이 없거나 비어 있음 → 구분 없음.
// v3.3: 애매한 통화는 is_work_related ""(빈 문자열) + status "애매" — 개수만 센다(요약은 파일에 있다).
export function workKind(meta: Record<string, string>): "business" | "personal" | "unsure" {
  const flag = (meta.is_work_related ?? "").trim().toLowerCase();
  const status = (meta.status ?? "").replace(/\s/g, "");
  if (status === "개인" || flag === "false") return "personal";
  if (status === "애매") return "unsure";
  if (flag === "true") return "business";
  return "unsure";
}

// related_organizations: ["가상노동조합", "예시지부"] (분석 스크립트가 JSON과 같은 따옴표 이스케이프로 쓴다). 모양이 다르면 빈 목록.
export function relatedOrgNames(value: unknown): string[] {
  if (typeof value !== "string" || value.length > 2000 || !value.trim().startsWith("[")) return [];
  try {
    const list = JSON.parse(value);
    if (!Array.isArray(list)) return [];
    return list.filter((v) => typeof v === "string").map((v) => cleanLine(v, 80)).filter((v): v is string => !!v).slice(0, 10);
  } catch {
    return [];
  }
}

// 본문 머리(제목 바로 아래, 첫 절 앞)의 `- 키: 값` 줄 읽기.
function headField(body: string) {
  const head: string[] = [];
  for (const line of body.split(/\r?\n/)) {
    if (/^\s{0,3}#{2,6}\s/.test(line)) break;
    head.push(line);
  }
  return (key: string) => {
    for (const l of head) {
      const m = new RegExp(`^\\s*[-*]\\s*${key}\\s*[:：]\\s*(.+?)\\s*$`).exec(l);
      if (m) return m[1];
    }
    return "";
  };
}

// v3.2 본문 머리의 `- 상대 이름: …`·`- 상대 직책: …`(제목 바로 아래, 첫 절 앞). '주체 확인필요: 예'이면 쓰지 않는다.
export function headerCounterpart(body: string): { name: string; role: string } | null {
  const field = headField(body);
  if (/^예/.test(field("주체\\s*확인\\s*필요"))) return null;
  const ok = (v: string) => (v && !EMPTY_ITEM.test(cleanLine(v, 60) ?? "") ? v : "");
  const name = ok(field("상대\\s*이름")), role = ok(field("상대\\s*직책"));
  return name ? { name, role } : null;
}

// CALLNAME: 분석 본문이 본 상대(이름·직책)와 '확인필요' 여부. 확인필요여도 이름은 읽는다(일정·텔레그램과 맞춰 볼 재료일 뿐, 혼자서는 확정하지 않음).
// 순서: counterparty_name·counterparty_title(v3.3) → 본문 머리 줄 → `## 상대 이름·직책` 절. 아무것도 없으면 null.
export function analysisPerson(meta: Record<string, string>, body: string): { name: string; role: string; unsure: boolean } | null {
  const ok = (v: unknown) => {
    const c = cleanLine(v, 60);
    return c && !hasPhone(c) && !EMPTY_ITEM.test(c) ? c : "";
  };
  const field = headField(body);
  const unsure = /^예/.test(field("주체\\s*확인\\s*필요")) || /^(확인\s*필요|미상|불명)/.test(cleanLine(meta.counterparty_name, 60) ?? "");
  let name = ok(meta.counterparty_name), role = name ? ok(meta.counterparty_title) : "";
  if (!name) { name = ok(field("상대\\s*이름")); role = name ? ok(field("상대\\s*직책")) : ""; }
  if (!name) {
    const lines = sections(body).counterpart;
    if (lines) name = ok(counterpartOf(lines, null, []).counterpart);
  }
  if (!name && !unsure) return null;
  return { name, role, unsure };
}

// CALLNAME(요청 #4503): 상대 이름 확정 규칙(_shared/call-counterpart.mjs)을 통화 한 건에 건다.
// 확신 높은 근거(연락처 이름·일정·텔레그램)면 {text, basis}. 아니면 null — 그때는 기존 분석 추정을 그대로 쓰고 근거는 'analysis'(있을 때).
// 소속: 담당조직과 맞는 연락처 소속(confirmed)이 있으면 그 정식 이름, 없으면 연락처의 소속 글 중 담당조직 낱말이 아닌 것(사용자가 붙인 글).
export function confirmedCounterpart(
  meta: Record<string, string>, body: string, at: number | null, clues: CallClues | undefined, orgs: OrgRow[], confirmed: OrgRow | null,
): { text: string; basis: CounterpartBasis; conflict: boolean; name: string; role: string } | null {
  const contact = transcriptName(meta.source_txt_name).contact;
  const r = resolveCallCounterpart({
    contact, analysis: analysisPerson(meta, body), calendar: clues?.calendar ?? [], telegram: clues?.telegram ?? [], orgs, atMs: at ?? NaN,
  });
  if (!r.name || (r.basis !== "contact" && r.basis !== "calendar" && r.basis !== "telegram")) return null;
  const prefix = confirmed?.name ?? (r.orgText ? dropOrgWords(r.orgText, orgs) : "");
  const text = cleanLine([prefix, r.name, r.role].filter(Boolean).join(" "), CALL_LIMITS.counterpart);
  return text && !hasPhone(text) ? { text, basis: r.basis as CounterpartBasis, conflict: !!r.conflict, name: r.name, role: r.role } : null;
}
// 연락처 이름에 사람 이름이 있나(있으면 일정·텔레그램 재료를 읽을 필요가 없다).
export function contactHasPerson(analysisMd: string): boolean {
  const fm = frontmatter(analysisMd);
  return !!fm && !!parseContact(transcriptName(fm.meta.source_txt_name).contact).name;
}
// 일정·텔레그램 재료가 쓸모 있나: 연락처에 사람 이름이 없을 때만. 텔레그램은 분석 본문 이름이 있을 때만 쓴다.
export function cluesWanted(analysisMd: string): { calendar: boolean; telegram: boolean } {
  const fm = frontmatter(analysisMd);
  if (!fm || contactHasPerson(analysisMd)) return { calendar: false, telegram: false };
  return { calendar: true, telegram: !!analysisPerson(fm.meta, fm.body)?.name };
}
// 제목 속 사람의 기준(요청 #4723): 상대 칸과 같은 사람. 확정한 이름(연락처·일정·텔레그램)이 있으면 그 이름, 없으면 분석의 상대 칸 이름.
// wrong = 분석이 상대로 잘못 본 이름(확정 이름과 다를 때) — 제목에 있으면 직함이 없어도 바꾼다.
function titlePerson(fixed: { name: string; role: string } | null, meta: Record<string, string>, body: string): { name: string; role: string; wrong: string } | null {
  const a = analysisPerson(meta, body), seen = a ? personPart(a.name) : { name: "", role: "" };
  if (fixed) return { name: fixed.name, role: fixed.role, wrong: seen.name && seen.name !== fixed.name ? seen.name : "" };
  return a && !a.unsure && seen.name ? { name: seen.name, role: seen.role || personPart(`가나 ${a.role}`).role, wrong: "" } : null;
}
// 화자 이름표의 상대 칸 바꾸기: '나'가 아닌 화자가 딱 하나일 때만(두 사람 통화) 확정한 상대 글로 바꾼다.
function relabelOther(labels: Record<string, string>, text: string | null): Record<string, string> {
  if (!text) return labels;
  const others = Object.keys(labels).filter((k) => labels[k] !== "나");
  return others.length === 1 ? { ...labels, [others[0]]: text } : labels;
}

// call_title('조직 · 사람 직함 · 주제')에서 상대: 주제(끝 조각)를 뺀 앞부분 안의 한 낱말이 담당조직 하나와 맞을 때만 org.
// 남은 사람·직함 글이 있으면 counterpart = `담당조직 사람 직함`. 그 밖은 null(확실하지 않음).
export function titleCounterpart(title: string | null, orgs: OrgRow[]): { counterpart: string | null; org: OrgRow | null } {
  const none = { counterpart: null, org: null };
  if (!title) return none;
  const parts = title.split(/\s+·\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return none;
  const words = parts.slice(0, -1).join(" ").split(/\s+/);
  const hits = words.map((w, i) => ({ i, o: [...w].length >= 2 ? matchOrg(w, orgs) : null })).filter((x) => x.o);
  if (hits.length !== 1) return none;
  const org = hits[0].o!;
  const person = cleanLine(words.filter((_, i) => i !== hits[0].i).join(" "), 60);
  if (!person || hasPhone(person) || EMPTY_ITEM.test(person)) return { counterpart: null, org };
  return { counterpart: cleanLine(`${org.name} ${person}`, CALL_LIMITS.counterpart), org };
}

// S67-47 ORG-근거만: 통화 상대 조직의 확실한 근거는 전사 파일 이름의 연락처 이름(명진 폰에 저장한 이름)뿐이다.
// 연락처 이름에 담당조직 하나의 이름·약칭이 적혀 있을 때만 그 조직(없거나 둘 이상이면 null). 번호만 있는 연락처는 null.
// 분석(AI)이 고른 related_organizations·counterparty_organization·제목·상대 절의 소속은 통화 내용에서 짐작한 것이라
// (예: 다른 조직 사람과 통화하며 이 조직의 파업 이야기를 함) 조직 연결·상대 표기·제목의 조직으로 쓰지 않는다. 비워 두면 명진이 상세에서 고른다.
export function contactOrg(contact: string | null, orgs: OrgRow[]): OrgRow | null {
  if (!contact) return null;
  const active = orgs.filter((o) => o && o.active !== false && typeof o.name === "string");
  const hits = mentionedOrgs(contact, active) as OrgRow[];
  return hits.length === 1 ? hits[0] : null;
}

// 글의 낱말 가운데 담당조직 이름·약칭인 낱말을 뺀다(근거 없는 조직 표기 지우기). 낱말 사이 띄어쓰기는 하나로.
export function dropOrgWords(text: string, orgs: OrgRow[], extra: string | null = null): string {
  const x = extra ? orgKey(extra) : "";
  return text.split(/\s+/).filter((w) => w && !([...w].length >= 2 && matchOrg(w, orgs)) && !(x && orgKey(w) === x)).join(" ").trim();
}

// 상대 표기 다시 짓기: 근거 없는 조직 낱말을 빼고, 근거 있는 조직(confirmed)이 있으면 앞에 붙인다. 사람 글이 비면 null.
export function counterpartWith(text: string | null, confirmed: OrgRow | null, orgs: OrgRow[], extra: string | null = null): string | null {
  if (!text) return null;
  const person = dropOrgWords(text, orgs, extra);
  if (!person || EMPTY_ITEM.test(person) || hasPhone(person)) return null;
  return cleanLine([confirmed?.name ?? "", person].filter(Boolean).join(" "), CALL_LIMITS.counterpart);
}

// 제목('조직 · 사람 직함 · 주제')의 앞 조각(주제 앞)에서 근거 없는 조직 낱말을 다룬다:
// 근거 조직과 같은 낱말은 그대로, 다른 조직 낱말은 근거 조직 이름으로 바꾸고(한 번만), 근거가 없으면 뺀다. 빈 조각은 없앤다. 주제(끝 조각)·한 조각 제목은 그대로(내용이다).
export function titleWith(title: string, confirmed: OrgRow | null, orgs: OrgRow[]): string {
  const parts = title.split(/\s+·\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return title;
  let placed = false;
  const head = parts.slice(0, -1).map((p) => p.split(/\s+/).flatMap((w) => {
    const o = [...w].length >= 2 ? matchOrg(w, orgs) : null;
    if (!o) return [w];
    if (confirmed && o.id === confirmed.id && !placed) { placed = true; return [w]; }
    if (confirmed && !placed) { placed = true; return [confirmed.name]; }
    return [];
  }).join(" ").trim()).filter(Boolean);
  return cleanLine([...head, parts[parts.length - 1]].join(" · "), CALL_LIMITS.title) ?? title;
}

// 개인·애매 통화의 개인 통화함 재료. 저장 조건에 못 미치면 null(개수만 센다).
// - 핵심요약이 실제로 있어야 한다(옛 개인 기록은 요약이 없어 여기서 걸러진다. 얇은 줄이 먼저 저장돼 새 분석이 중복으로 막히는 일을 피한다).
// - 애매는 status '애매'가 분명할 때만(옛 3.1의 칸 없음·비어 있음은 기존대로 개수만).
// - 상대는 counterparty_name·counterparty_title을 우선, 없으면 상대 절·본문 머리 줄. 조직은 맞추지 않는다(연결 칸이 없다).
function boxCallOf(kind: "personal" | "unsure", meta: Record<string, string>, body: string, rawTranscript: string, at: number | null, nowMs: number, clues?: CallClues, resolveName = true): BoxCall | null {
  if (at === null || at > nowMs + 86400000) return null;
  if (kind === "unsure" && (meta.status ?? "").replace(/\s/g, "") !== "애매") return null;
  const s = sections(body);
  const summary = bullets(s.summary);
  if (!summary.length) return null;
  // CALLNAME: 연락처 이름·일정·텔레그램으로 확정되면 그것이 상대(근거와 함께), 화자 이름표의 상대 칸도 그 글로.
  // 가족 1명 통화(forcePersonal)는 하지 않는다: 상대 칸은 가족 이름 설정(FAMILY_NAME, family.ts)만 쓴다.
  const fixed = resolveName ? confirmedCounterpart(meta, body, at, clues, [], null) : null;
  const labels = relabelOther(speakerLabelsOf(meta.speaker_labels), fixed?.text ?? null);
  const title0 = cleanLine(meta.call_title, CALL_LIMITS.title) ?? firstSentence(summary[0]);
  if (!title0) return null;
  const title1 = applySpeakerLabelsInText(title0, labels);
  let counterpart: string | null = null;
  const okPart = (v: string | null) => (v && !hasPhone(v) && !EMPTY_ITEM.test(v) ? v : null);
  const cpName = okPart(cleanLine(meta.counterparty_name, 60)), cpTitle = okPart(cleanLine(meta.counterparty_title, 60));
  if (cpName) {
    counterpart = cleanLine([cpName, cpTitle ?? ""].filter(Boolean).join(" "), CALL_LIMITS.counterpart);
  } else {
    const head = s.counterpart ? null : headerCounterpart(body);
    if (s.counterpart || head) {
      const lines = s.counterpart ?? [`- 이름: ${head!.name}`, ...(head!.role ? [`- 직책: ${head!.role}`] : [])];
      counterpart = counterpartOf(lines, s.counterpart ? transcriptName(meta.source_txt_name).contact : null, []).counterpart;
    }
  }
  if (fixed) counterpart = fixed.text;
  const title = cleanLine(callTitlePerson(title1, titlePerson(fixed, meta, body)), CALL_LIMITS.title) ?? title1;
  const counterpart_basis: CounterpartBasis | null = fixed ? fixed.basis : counterpart ? "analysis" : null;
  const transcript = rawTranscript.normalize("NFC").replace(CONTROL, "").trim();
  const judged = parseKstDateTime(meta.analysis_at);
  return {
    day: kstDay(at),
    occurred_at: new Date(at).toISOString(),
    title,
    points: pointsOf(s).map((p) => applySpeakerLabelsInText(p, labels)),
    counterpart,
    counterpart_basis,
    speaker_split: transcript ? speakerSplit(transcript) : false,
    raw_text: transcript ? applySpeakerLabels(transcript, labels) : null,
    model: cleanLine(meta.analysis_model, CALL_LIMITS.model),
    judged_at: judged === null ? null : new Date(judged).toISOString(),
  };
}

export type CallResolve = "business" | "personal";
// CALL-업무기본: 분석이 '애매'로 본 통화를 서버 규칙(상대별 기억·연락처 이름 규칙)으로 다시 갈랐을 때의 구분(resolve).
// 업무로 갈랐는데 업무 줄을 만들 재료(핵심요약·제목·녹음 시각)가 없으면 원래대로 애매로 둔다(줄 없이 개수만 세는 기존 동작).
// FAMILY-잊지말기: forcePersonal이면(가족 1명 번호 통화) 분석이 업무·애매로 봤어도 개인으로 본다(업무 통화함에 넣지 않음). 분석 실패는 그대로 실패.
export function parseCall(input: { ref: string; analysis_md: string; transcript: string; clues?: CallClues }, orgs: OrgRow[], nowMs: number, resolve?: CallResolve, forcePersonal = false): CallParsed {
  if (forcePersonal) return parseCallAs(input, orgs, nowMs, undefined, true);
  const r = parseCallAs(input, orgs, nowMs, resolve);
  return r.kind === "failed" && resolve === "business" ? parseCallAs(input, orgs, nowMs) : r;
}

function parseCallAs(input: { ref: string; analysis_md: string; transcript: string; clues?: CallClues }, orgs: OrgRow[], nowMs: number, resolve?: CallResolve, forcePersonal = false): CallParsed {
  const fm = frontmatter(input.analysis_md);
  if (!fm) return { kind: "failed", day: null };
  const meta = fm.meta;
  const named = transcriptName(meta.source_txt_name);
  const at = parseKstDateTime(meta.recording_datetime) ?? named.at;
  const day = at === null ? null : kstDay(at);
  if (!KNOWN_VERSION.test(meta.analysis_version ?? "")) return { kind: "failed", day };
  if (meta.source_txt_id && meta.source_txt_id !== input.ref) return { kind: "failed", day };
  if ((meta.status ?? "").replace(/\s/g, "") === "분석실패") return { kind: "failed", day };
  const kind0 = workKind(meta);
  const kind = forcePersonal ? "personal" : kind0 === "unsure" && resolve && (meta.status ?? "").replace(/\s/g, "") === "애매" ? resolve : kind0;
  if (kind !== "business") return { kind, day, box: boxCallOf(kind, meta, fm.body, input.transcript, at, nowMs, input.clues, !forcePersonal) };
  if (at === null || at > nowMs + 86400000) return { kind: "failed", day: null };
  const s = sections(fm.body);
  const active = orgs.filter((o) => o && o.active !== false && typeof o.name === "string");
  // S67-47: 조직의 근거는 연락처 이름뿐. 화자 이름표('소속 이름 직책', 분석이 쓴 것)의 조직도 근거가 없으면 빼고 근거 조직으로 바꾼다.
  const confirmed = contactOrg(named.contact, active);
  // CALLNAME: 연락처 이름·일정·텔레그램으로 확정한 상대(있으면 아래 분석 추정보다 이긴다). 화자 이름표의 상대 칸도 그 글로 바꾼다.
  const fixed = confirmedCounterpart(meta, fm.body, at, input.clues, active, confirmed);
  const labels = relabelOther(Object.fromEntries(Object.entries(speakerLabelsOf(meta.speaker_labels)).flatMap(([k, v]) => {
    if (v === "나") return [[k, v]];
    const label = counterpartWith(v, confirmed, active);
    return label ? [[k, label]] : [];
  })), fixed?.text ?? null);
  const points = pointsOf(s).map((p) => applySpeakerLabelsInText(p, labels));
  const summary = bullets(s.summary);
  const title0 = cleanLine(meta.call_title, CALL_LIMITS.title) ?? (summary[0] ? firstSentence(summary[0]) : null);
  const title1 = title0 ? applySpeakerLabelsInText(title0, labels) : null;
  if (!s.summary || !title1) return { kind: "failed", day: day! };
  // 상대: `## 상대 이름·직책` 절(있으면, 전사 파일 이름의 연락처 이름도 재료) → v3.2 본문 머리 줄 → call_title(확실할 때만) → 비움.
  // 머리 줄의 사람에 소속이 없을 때, 그 직책이 call_title 사람 조각에도 있으면 같은 사람으로 보고 제목의 담당조직을 붙인다.
  const fromTitle = titleCounterpart(title1, active);
  let counterpart: string | null = fromTitle.counterpart;
  const head = s.counterpart ? null : headerCounterpart(fm.body);
  if (s.counterpart || head) {
    const lines = s.counterpart ?? [`- 이름: ${head!.name}`, ...(head!.role ? [`- 직책: ${head!.role}`] : [])];
    const c = counterpartOf(lines, s.counterpart ? named.contact : null, active);
    if (c.counterpart) {
      const sameRole = !!(head?.role && fromTitle.counterpart && fromTitle.counterpart.includes(cleanLine(head.role, 60) ?? "\u0000"));
      if (!c.organization_id && fromTitle.org && sameRole) {
        counterpart = cleanLine(`${fromTitle.org.name} ${c.counterpart}`, CALL_LIMITS.counterpart);
      } else {
        counterpart = c.counterpart;
      }
    }
  }
  // v3.3 상대 칸(counterparty_*): 있으면 위 추정보다 우선한다. 소속(counterparty_organization)은 분석이 짐작한 것이라 아래에서 근거 조직으로 다시 짓는다.
  const cpName = cleanLine(meta.counterparty_name, 60), cpTitle = cleanLine(meta.counterparty_title, 60);
  const cpOrgText = cleanLine(meta.counterparty_organization, 80);
  const cpOrg = cpOrgText ? matchOrg(cpOrgText, active) : null;
  if (cpName && !hasPhone(cpName) && !EMPTY_ITEM.test(cpName)) {
    const title2 = cpTitle && !hasPhone(cpTitle) && !EMPTY_ITEM.test(cpTitle) ? cpTitle : "";
    counterpart = cleanLine([cpOrg?.name ?? cpOrgText ?? "", cpName, title2].filter(Boolean).join(" "), CALL_LIMITS.counterpart);
  }
  // S67-47 ORG-근거만: 조직 연결은 연락처 이름이 가리키는 조직(confirmed)만. 분석이 고른 조직(related_organizations·소속 칸·제목·상대 절)은
  // 연결·상대 표기·제목 앞 조각에 쓰지 않는다(근거 조직이 있으면 그 이름으로 바꾸고, 없으면 뺀다). 비워 두면 명진이 상세에서 고른다.
  const organization_id = confirmed ? confirmed.id : null;
  counterpart = fixed ? fixed.text : counterpartWith(counterpart, confirmed, active, cpOrgText);
  const counterpart_basis: CounterpartBasis | null = fixed ? fixed.basis : counterpart ? "analysis" : null;
  const title = cleanLine(callTitlePerson(titleWith(title1, confirmed, active), titlePerson(fixed, fm.meta, fm.body)), CALL_LIMITS.title) ?? title1;
  const transcript = input.transcript.normalize("NFC").replace(CONTROL, "").trim();
  const judged = parseKstDateTime(meta.analysis_at);
  return {
    kind: "business",
    day: day!,
    occurred_at: new Date(at).toISOString(),
    title,
    points,
    counterpart,
    counterpart_basis,
    organization_id,
    speaker_split: transcript ? speakerSplit(transcript) : false,
    raw_text: transcript ? applySpeakerLabels(transcript, labels) : null,
    model: cleanLine(meta.analysis_model, CALL_LIMITS.model),
    judged_at: judged === null ? null : new Date(judged).toISOString(),
  };
}

// CALLNAME: 통화 시각(녹음 일시 → 전사 파일 이름 시각). 모르면 null.
export function callAtMs(analysisMd: string): number | null {
  const fm = frontmatter(analysisMd);
  if (!fm) return null;
  return parseKstDateTime(fm.meta.recording_datetime) ?? transcriptName(fm.meta.source_txt_name).at;
}
// CALLNAME 다시 확정(action=call_recheck): 분석 파일만으로 확신 높은 상대(연락처 이름·일정·텔레그램)를 낸다. 아니면 null(바꾸지 않음).
// 조직은 기존 규칙(S67-47)대로 연락처 이름이 가리키는 담당조직만.
export function recheckCounterpart(analysisMd: string, clues: CallClues, orgs: OrgRow[]): { text: string; basis: CounterpartBasis } | null {
  const fm = frontmatter(analysisMd);
  if (!fm || !KNOWN_VERSION.test(fm.meta.analysis_version ?? "")) return null;
  const active = orgs.filter((o) => o && o.active !== false && typeof o.name === "string");
  // 줄이 업무·개인 어느 표에 있든 같은 모양(업무 규칙: 담당조직과 맞으면 정식 이름)으로 짓는다. 개인 표 줄도 사용자가 옮길 수 있다.
  const confirmed = contactOrg(transcriptName(fm.meta.source_txt_name).contact, active);
  const fixed = confirmedCounterpart(fm.meta, fm.body, callAtMs(analysisMd), clues, active, confirmed);
  return fixed ? { text: fixed.text, basis: fixed.basis } : null;
}
