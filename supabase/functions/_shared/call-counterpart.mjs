// 통화 상대 이름 확정 규칙 한 곳(CALLNAME, 요청 #4503). 순수 함수만 둔다(네트워크·로그·저장 없음).
// 쓰는 곳: collector-feed(통화를 받을 때·다시 확정할 때). 시험: tests/call-counterpart-resolve.test.mjs.
//
// 재료 순서(앞이 이긴다):
//  1) 전사 파일 이름의 연락처 이름(사용자가 폰에 저장한 이름). `가상노조 홍길동 위원장` → 소속 가상노조 · 이름 홍길동 · 직책 위원장.
//     사람 이름이 있으면 그대로 확정한다(확신 높음, 근거 'contact'). 분석 본문 이름과 다르면 연락처 이름이 이기고 conflict=true.
//  2) 연락처가 번호뿐이거나 사람 이름이 없으면: 분석 본문 이름이 최근 7일 텔레그램 보낸 이 이름 하나와 맞을 때만 확정(근거 'telegram').
//  3) 그 밖: 분석 본문 이름(분석이 '주체 확인필요'라고 하지 않았을 때만, 근거 'analysis', 확신 낮음). 아니면 모름(확인필요).
// 통화 무렵 캘린더 일정은 재료로 쓰지 않는다(2026-12-16 사용자 결정: 틀릴 확률이 높다 — 저장된 연락처 이름만 잘 맞추면 된다).
//   근거 낱말 'calendar'는 그 결정 전에 저장된 줄을 읽으려고 목록·화면 글에만 남긴다. 새로 붙이지 않는다.
// 텔레그램 재료는 이름 맞추기에만 쓰고 어디에도 저장하지 않는다. 결과에 남는 것은 이름·직책·소속과 근거 낱말 하나뿐이다.
import { matchOrg, mentionedOrgs } from "./org-name-match.mjs";

export const COUNTERPART_BASES = Object.freeze(["contact", "calendar", "telegram", "analysis"]);
// 화면에 보이는 근거 글(통화 상세 날짜 줄 끝). 고칠 때는 app/call-feed.js와 함께.
export const COUNTERPART_BASIS_LABEL = Object.freeze({
  contact: "연락처 이름", calendar: "일정", telegram: "텔레그램 대화", analysis: "분석 본문",
});
export const TELEGRAM_WINDOW_DAYS = 7;

const HANGUL_NAME = /^[가-힣]{2,4}$/;
// 직책·호칭 낱말(이름 뒤에 붙거나 따로 오는 것). 긴 것부터 맞춘다.
const ROLES = [
  "사무처장", "사무국장", "정책국장", "조직국장", "교육국장", "선전국장", "총무국장", "수석부위원장", "부위원장", "위원장",
  "부지부장", "지부장", "부지회장", "지회장", "분회장", "본부장", "사무총장", "사무장", "부장", "국장", "실장", "팀장", "과장", "차장",
  "대리", "주임", "계장", "센터장", "원장", "소장", "단장", "처장", "회장", "대표", "이사", "상무", "전무", "사장",
  "의원", "보좌관", "비서관", "비서", "기자", "주무관", "사무관", "서기관", "장관", "차관", "교수", "변호사", "노무사", "간사", "위원",
  "선생님", "선생", "님",
];
const ROLE_RE = new RegExp(`^(${ROLES.join("|")})$`);
const ROLE_TAIL = new RegExp(`^([가-힣]{2,4}?)(${ROLES.filter((r) => r !== "님").join("|")})$`);
// 이름이 아닌 호칭·관계 낱말(연락처를 이렇게 저장한 경우 사람 이름으로 확정하지 않는다).
const NOT_NAME = /^(엄마|아빠|어머니|아버지|어머님|아버님|장모님|장인어른|시어머니|시아버지|형|형님|누나|언니|오빠|동생|여보|자기|남편|아내|와이프|할머니|할아버지|이모|삼촌|고모|외삼촌|큰아버지|작은아버지|선배|후배|친구|사장님|택배|배달|고객센터|대표번호|상대방|화자|미상|불명|모름|없음|확인필요|확인|필요)$/;
// 소속 꼬리(연락처 앞 조각이 조직임을 알리는 것). call-analysis.ts WORK_TAG와 같은 갈래 + 회사류.
const ORG_TAIL = /(의원실|노동조합|노조|지부|지회|분회|본부|연맹|협의회|고용노동부|노동부|국회|대통령실|시청|도청|군청|구청|공단|공사|회사|주식회사|센터|재단|협회|학교|대학교|병원|신문|방송|일보|뉴스)$/;
const PHONE = /\d{2,4}[\s-]?\d{3,4}[\s-]?\d{4}|\d{7,}/;
const CONTROL = /[\u0000-\u001f\u007f]/g;

const clean = (v, max = 60) => {
  if (typeof v !== "string") return "";
  const s = v.normalize("NFC").replace(CONTROL, " ").replace(/\*\*|__/g, "").replace(/\s+/g, " ").trim();
  return [...s].slice(0, max).join("").trim();
};
const activeOrgs = (orgs) => (Array.isArray(orgs) ? orgs : []).filter((o) => o && o.active !== false && typeof o.name === "string");
export const isPhoneLike = (s) => !s || /^[\d\s+()-]+$/.test(s) || PHONE.test(s);

// 낱말 하나가 사람 이름인가(한글 2~4자, 호칭·관계·직책 낱말이 아님).
export function isPersonName(word) {
  const w = clean(word, 10);
  return HANGUL_NAME.test(w) && !NOT_NAME.test(w) && !ROLE_RE.test(w) && !ORG_TAIL.test(w);
}

// 같은 사람인가: 띄어쓰기를 뺀 이름이 같다(성만 같거나 한 글자만 같은 것은 다름). 직책이 붙은 쪽은 앞 이름만 본다.
export function sameName(a, b) {
  const x = personPart(a).name, y = personPart(b).name;
  return !!x && !!y && x === y;
}

// '홍길동 위원장' · '홍길동위원장' · '홍길동' → {name, role}. 사람 이름이 없으면 name "".
export function personPart(text) {
  const words = clean(text, 80).split(/\s+/).filter(Boolean);
  let name = "", role = "";
  for (const w of words) {
    if (!name) {
      if (isPersonName(w)) { name = w; continue; }
      const glued = ROLE_TAIL.exec(w);
      if (glued && isPersonName(glued[1])) { name = glued[1]; role = role || glued[2]; continue; }
    } else if (!role && ROLE_RE.test(w) && w !== "님") role = w;
  }
  return { name, role };
}

// 연락처 이름 나누기. 번호면 {phone:true}. 사람 이름은 마지막 쪽 한글 2~4자 낱말(직책 낱말·소속 낱말은 빼고), 그 앞은 소속 글.
/** @param {string|null|undefined} raw @param {any[]} [orgs] */
export function parseContact(raw, orgs = []) {
  const text = clean(raw, 100);
  if (isPhoneLike(text)) return { phone: true, name: "", role: "", orgText: "", org: null };
  const active = activeOrgs(orgs);
  const words = text.split(/[\s_·,/()[\]]+/).filter(Boolean);
  let name = "", role = "", nameAt = -1;
  for (let i = words.length - 1; i >= 0; i--) {
    const w = words[i];
    if (!role && ROLE_RE.test(w)) { if (w !== "님") role = w; continue; }
    const glued = ROLE_TAIL.exec(w);
    if (glued && isPersonName(glued[1]) && !(active.length && [...w].length >= 2 && matchOrg(w, active))) { name = glued[1]; role = role || glued[2]; nameAt = i; break; }
    if (isPersonName(w) && !(active.length && matchOrg(w, active))) { name = w; nameAt = i; break; }
    break; // 이름 자리에 이름이 아닌 낱말이 오면(소속만 있는 연락처 등) 멈춘다.
  }
  const orgText = (nameAt >= 0 ? words.slice(0, nameAt) : words.filter((w) => !ROLE_RE.test(w))).join(" ");
  const hits = orgText ? mentionedOrgs(orgText, active) : [];
  return { phone: false, name, role, orgText, org: hits.length === 1 ? hits[0] : null };
}

// analysis: {name, role, unsure} — 분석 본문이 본 상대(unsure = '주체 확인필요: 예' 등). 없으면 null.
// 돌려주는 값: {name, role, orgText, org, basis, confidence: 'high'|'low'|'none', conflict}
/**
 * @param {{contact?: string|null, analysis?: {name?: string, role?: string, unsure?: boolean}|null, telegram?: string[], orgs?: any[]}} [input]
 */
export function resolveCallCounterpart({ contact = null, analysis = null, telegram = [], orgs = [] } = {}) {
  const c = parseContact(contact, orgs);
  const a = analysis && typeof analysis === "object" ? { ...personPart(analysis.name), unsure: !!analysis.unsure, role0: clean(analysis.role, 30) } : null;
  const aName = a?.name || "";
  const aRole = a ? (a.role || (a.role0 && !isPhoneLike(a.role0) ? a.role0 : "")) : "";
  const base = { orgText: c.orgText, org: c.org };
  // 1) 연락처 이름
  if (c.name) {
    const conflict = !!aName && aName !== c.name;
    const role = c.role || (!conflict && aName === c.name ? aRole : "");
    return { ...base, name: c.name, role, basis: "contact", confidence: "high", conflict };
  }
  // 2) 텔레그램(분석 본문 이름이 보낸 이 이름 하나와 맞을 때)
  if (aName && Array.isArray(telegram)) {
    const hits = new Set(telegram.filter((t) => typeof t === "string").map((t) => personPart(t).name).filter((n) => n === aName));
    if (hits.size === 1) return { ...base, name: aName, role: aRole, basis: "telegram", confidence: "high", conflict: false };
  }
  // 3) 분석 본문(확인필요가 아닐 때만)
  if (aName && !a.unsure) return { ...base, name: aName, role: aRole, basis: "analysis", confidence: "low", conflict: false };
  return { ...base, name: "", role: "", basis: null, confidence: "none", conflict: false };
}

// 상대 표기 글: `소속 이름 직책`. 소속은 담당조직과 맞으면 그 정식 이름, 아니면 연락처의 소속 글(사용자가 붙인 글) 그대로. 이름이 없으면 null.
export function counterpartText(r, max = 100) {
  if (!r || !r.name) return null;
  const org = r.org?.name || r.orgText || "";
  const text = clean([org, r.name, r.role].filter(Boolean).join(" "), max);
  return text && !PHONE.test(text) ? text : null;
}


// 통화 제목('조직 · 사람 직함 · 주제')의 사람을 상대 칸과 같은 사람으로 맞춘다(요청 #4723 — 제목 이름은 분석 AI가 쓴 글이라 상대 칸과 어긋날 수 있다).
// 바꾸는 자리는 주제(끝 조각) 앞 조각 안의 사람 이름 하나뿐: ① 분석이 상대로 잘못 본 이름(wrong) ② 바로 뒤에 직책이 붙은 이름 ③ 세 조각 제목의 사람 조각(끝에서 둘째)이 이름 한 낱말일 때.
// 이름이 이미 앞 조각에 있거나, 상대를 모르거나, 앞 조각에 사람 이름이 없으면 그대로. 주제 글은 내용이라 건드리지 않는다.
/** @param {string} title @param {{name: string, role?: string, wrong?: string}|null} person */
export function callTitlePerson(title, person) {
  const name = clean(person?.name, 10);
  if (!name || typeof title !== "string") return title;
  const parts = title.split(/\s+·\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return title;
  const head = parts.slice(0, -1).map((p) => p.split(/\s+/));
  const nameOf = (w) => { const g = ROLE_TAIL.exec(w); return g && isPersonName(g[1]) ? g[1] : isPersonName(w) ? w : ""; };
  if (head.some((ws) => ws.some((w) => w === name || nameOf(w) === name))) return title;
  for (let i = head.length - 1; i >= 0; i--) {
    const ws = head[i];
    for (let j = 0; j < ws.length; j++) {
      const found = nameOf(ws[j]);
      if (!found) continue;
      const glued = found !== ws[j], roleNext = !glued && ROLE_RE.test(ws[j + 1] ?? "");
      const alone = parts.length >= 3 && i === head.length - 1 && ws.length === 1;
      if (!(found === person?.wrong || glued || roleNext || alone)) continue;
      // 다른 사람의 직함은 남기지 않는다.
      ws.splice(j, roleNext ? 2 : 1, ...[name, clean(person?.role, 30)].filter(Boolean));
      return [...head.map((x) => x.join(" ")), parts[parts.length - 1]].join(" · ");
    }
  }
  return title;
}
