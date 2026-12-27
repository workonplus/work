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
// 조직 대표 직책: '○○지부장'처럼 붙여 쓰면 앞 글이 조직 이름일 수 있다.
const ORG_HEAD_ROLE = /^(지부장|부지부장|지회장|부지회장|분회장|본부장|센터장)$/;
// 소속·부서·일감 낱말(이 말로 시작하거나 소속 꼬리로 끝나면 사람 이름으로 확정하지 않는다). 이미 저장된 제목을 바로잡는 DB 규칙(private.app_call_name_is_label)과 같은 목록 + 일감 낱말 몇 개.
const LABEL_HEAD = /^(교섭|정책|조직|교육|선전|총무|법률|법규|노무|사무|기획|홍보|대외|협력|노동|노안|안전|보건|여성|청년|미조직|비정규|쟁의|조사|연구|재정|회계|문화|복지|상황|대변|총괄|전략|운영|집행|행정|지원|인사|감사|정보|전산|민주|공공|전국|한국|중앙|지역|지방|서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|충청|전북|전남|전라|경북|경남|경상|제주|수도권|영남|호남|조합|노조|이사장|이사회|대의원|전교조|지도|전문|담당|책임|부서|본사|현장|정부|정당|진보|정의당|민원|공무|우체국|전화|통화|회의|일정|면담|간담|협의|협약|단체|임금|임단협|단협|집회|파업|투쟁|선거|총회|대회|행사|자료|요청|안내|문의|보고|점검|상담|신규|신임|전임|현직|전직|고문|서기|상임|대행|직대|직무|노사|사측|사용자|원청|하청|용역|위탁|자회사|지하철|철도|의료|요양|보육|방송|언론|성명|서명|소송|고소|고발|고용|구조|구급|소방|경찰|검찰|법원|공항|항공|화물|택시|버스|운수|주민|주거|장애|기후|환경|정년|연금|연대|연합|위원|임원|조정|중재|심판|지노위|중노위|기자회견|이번|지난|다음|우리|가족|박사|농협|수협|신협|은행|유가족|정규직|이용자|장애인|기간제|계약직|하도급|신청|서비스|이주민|지자체|고객|구의원|도의원|시의원|손해|성과|수당|상여|정원|인력|예산|수석)/;
const LABEL_TAIL = /(의원실|노동조합|노조|노총|지부|지회|분회|본부|연맹|협의회|노동부|국회|대통령실|[시도군구]청|공단|공사|회사|센터|재단|협회|학교|병원|신문|방송|일보|뉴스|부|실|팀|처|과|국|측|쪽|단|당)$/;
// 흔한 성으로 시작하는 세 글자, 또는 두 글자 성으로 시작하는 네 글자.
const SURE_NAME = /^(?:[김이박최정강조윤장임한오서신권황안송류유홍전고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길탁제][가-힣]{2}|(?:남궁|황보|제갈|선우|사공|독고|서문|동방)[가-힣]{2})$/;
// 보통 낱말의 끝 글자('…자'·'…원'·'…급' 등): 직책이 없거나 무리 뒤에도 붙는 직책일 때만 본다.
const NOUN_TAIL = /(자|족|장|서|문|금|비|율|률|표|안|건|회|소|관|권|력|법|사|점|증|물|품|차|간|터|체|제|화|론|집|록|가|원|인|료|직|측|날|때|급)$/;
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

// '홍길동위원장'처럼 이름에 직책이 붙은 낱말 → [낱말, 이름, 직책]. 낱말 전체가 직책이면('부위원장'을 '부위'+'원장'으로) 가르지 않는다.
function gluedPerson(word) {
  if (ROLE_RE.test(word)) return null;
  const g = ROLE_TAIL.exec(word);
  return g && isPersonName(g[1]) ? g : null;
}

// 낱말이 가리키는 확실한 사람 이름(붙은 직책은 뗀다). 아니면 "". 두 글자 낱말은 '교섭'·'정책' 같은 말과 가를 수 없어 확실하지 않은 것으로 본다.
// 통화 제목처럼 AI가 쓴 글에서 '이 낱말이 사람'이라고 짐작해 바꿀 때만 쓴다(연락처 이름 읽기는 사용자가 저장한 글이라 parseContact가 넓게 읽는다).
export function sureName(word) {
  if (typeof word !== "string" || ROLE_RE.test(word)) return "";
  const g = gluedPerson(word);
  if (g && ORG_HEAD_ROLE.test(g[2])) return "";
  const w = g ? g[1] : word;
  return isPersonName(w) && !LABEL_HEAD.test(w) && !LABEL_TAIL.test(w) && SURE_NAME.test(w) ? w : "";
}
// 이름처럼 생겼지만 보통 낱말일 수 있는가('유가족 대표'·'성과급').
const nounLike = (name, role) => ["", "대표", "위원", "간사"].includes(role || "") && NOUN_TAIL.test(name);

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
      const glued = gluedPerson(w);
      if (glued) { name = glued[1]; role = role || glued[2]; continue; }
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
    const glued = gluedPerson(w);
    if (glued && !(active.length && [...w].length >= 2 && matchOrg(w, active))) { name = glued[1]; role = role || glued[2]; nameAt = i; break; }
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
// ②③은 짐작이라 확실한 이름(sureName)만 바꾼다: 혼자 선 직책('부위원장'), 부서·일감 낱말('교섭'·'정책 국장'·'성과급')은 사람이 아니다.
// 이름이 이미 앞 조각에 있거나, 상대를 모르거나, 앞 조각에 사람 이름이 없으면 그대로. 주제 글은 내용이라 건드리지 않는다.
/** @param {string} title @param {{name: string, role?: string, wrong?: string}|null} person */
export function callTitlePerson(title, person) {
  const name = clean(person?.name, 10);
  if (!name || typeof title !== "string") return title;
  const parts = title.split(/\s+·\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return title;
  const head = parts.slice(0, -1).map((p) => p.split(/\s+/));
  const nameOf = (w) => { const g = gluedPerson(w); return g ? g[1] : isPersonName(w) ? w : ""; };
  if (head.some((ws) => ws.some((w) => w === name || nameOf(w) === name))) return title;
  const wrong = clean(person?.wrong, 10);
  for (let i = head.length - 1; i >= 0; i--) {
    const ws = head[i];
    for (let j = 0; j < ws.length; j++) {
      const known = !!wrong && nameOf(ws[j]) === wrong;
      const found = known ? wrong : sureName(ws[j]);
      if (!found) continue;
      const glued = found !== ws[j], roleNext = !glued && ROLE_RE.test(ws[j + 1] ?? "");
      if (!known) {
        const alone = parts.length >= 3 && i === head.length - 1 && ws.length === 1;
        if (!(glued || roleNext || alone)) continue;
        if (nounLike(found, glued ? gluedPerson(ws[j])?.[2] : roleNext ? ws[j + 1] : "")) continue;
      }
      // 다른 사람의 직함은 남기지 않는다.
      ws.splice(j, roleNext ? 2 : 1, ...[name, clean(person?.role, 30)].filter(Boolean));
      return [...head.map((x) => x.join(" ")), parts[parts.length - 1]].join(" · ");
    }
  }
  return title;
}
