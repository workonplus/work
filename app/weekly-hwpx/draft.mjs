// WEEKLY-한글초안 2단계: 업무일지 [주간 정리] → 주간보고 한글 파일(.hwpx). 화면 없는 부분(같은 코드를 시험이 그대로 부른다).
// 설계: docs/design/weekly-hwpx-draft.md 3·4·8절. AI 없음 — 지난주 확정본의 내 칸을 바탕으로, 이번 주 기록을 줄 옆에 보여 주고
// 사람이 붙이기·고치기 한다. 바탕과 다른 줄은 파란 글씨(W5). 파일 내용은 기기 안에서만 다룬다(서버로 보내지 않음, W6).
//
//   prepareConfirmed(pkg) → {team, template}: 확정본 읽기 + 빈 서식 뽑기 + 빈 서식 검사(확정본 글이 한 조각이라도 남으면 멈춤)
//   resolveMe(team, 프로필 이름) → 담당 팀원 칸의 내 이름(직전 확정본 표기 우선)
//   startDraft(team, {me, myOrgs, title, date}) → base(개인본 바탕, delta.mjs personalReportFromTeam)
//   editableRows(base, me) / editableOrgs(base) → 화면이 고칠 줄 목록
//   weekMaterial(model, rows, orgs) → 줄마다 이번 주 기록 후보, 짝 없는 기록
//   assembleDraft(base, edits) → 보고 자료(바뀐 줄 표시) → buildHwpx(template, data, zlib) → .hwpx 바이트(규격 검사 통과한 것만)
import {openHwpxAsync, packHwpxAsync, validateHwpxAsync} from './hwpx.mjs';
import {extractBlankTemplate, assertBlank} from './template.mjs';
import {needProfile} from './form-profile.mjs';
import {readReport, buildReport, reportWords, lineText} from './report.mjs';
import {matchOrgs, matchOrg, orgAllNames, sameOrgName} from '../org-name-match.mjs';
import {personalReportFromTeam, effectiveOwners, isMine, ownerNotation} from './delta.mjs';
import {sitePlan, isStageLine, stageOfOrg, weekOf} from '../org-dispute-stage-model.mjs';
import {issuedFromSections} from '../weekly-lines.mjs';
import {nameKey as cellNameKey, sameName} from '../weekly-cell-names.mjs';
import {groupsOfRows, placeOf} from '../weekly-area-group-rows.mjs';
import {word} from '../brand/brand.mjs';
// B-4 ④: [확정] 사진의 2. 1) 줄 모양(한글 파일을 만들 때 같이 부름 — 화면 첫 묶음에 넣지 않으려고 이 늦게 부르는 묶음에서 내보냄).
export {summarySnapshotRow} from '../business-now-model.mjs';

// 브라우저 기본 압축(CompressionStream 'deflate-raw'). Node 20에도 있어 시험이 같은 길을 쓴다.
const pipe = (bytes, Kind) => new Response(new Blob([bytes]).stream().pipeThrough(new Kind('deflate-raw'))).arrayBuffer().then(b => new Uint8Array(b));
export const browserZlib = Object.freeze({
  deflateRawAsync: bytes => pipe(bytes, CompressionStream),
  inflateRawAsync: bytes => pipe(bytes, DecompressionStream),
});
export const canCompress = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

// S52-24: 이름 비교는 띄어쓰기·부호('/'·'·' 등)를 무시(weekly-cell-names.mjs nameKey 한 곳).
const norm = s => cellNameKey(s);
export const DRAFT_TEXT = Object.freeze({
  noSummary: word('확정본에서 요약 표(사업영역 | 세부 과제 | 진행 상황 및 이후 계획 | 담당 팀원)를 찾지 못해 멈췄어요. 아무것도 만들지 않았어요.'),
  notBlank: '확정본에서 빈 서식을 뽑았는데 원본 글이 남아 멈췄어요. 아무것도 만들지 않았어요.',
  noForm: '확정본에서 양식 표를 찾지 못해 멈췄어요. 아무것도 만들지 않았어요.',
  invalid: '만든 파일이 한글 파일 규격 검사를 통과하지 못해 다운로드하지 않았어요.',
});

export async function openConfirmed(bytes, zlib = browserZlib) { return openHwpxAsync(bytes, zlib); }

// WEEKLY-개인본대조 W-2: 내준 한글 파일(.hwpx 바이트)의 1~4절 글 줄을 draft.issued 모양으로(weekly-lines.mjs — 서버가 개인본을 읽는 것과 같은 함수).
// 5절·'2) 주요 일정'·표 머리 칸 이름은 빠진다. 읽을 줄이 없거나 너무 길면 null. profile = 그 파일을 만든 엔진 양식(⑤-3c, 꼭 받음).
export async function issuedFrom(bytes, at, zlib = browserZlib, {profile} = {}) {
  needProfile(profile);
  const pkg = await openHwpxAsync(bytes, zlib);
  const sections = pkg.order.map(name => ({name, n: Number(/^Contents\/section(\d{1,4})\.xml$/i.exec(name)?.[1])})).filter(x => Number.isInteger(x.n)).sort((a, b) => a.n - b.n);
  const dec = new TextDecoder();
  return issuedFromSections(sections.map(x => dec.decode(pkg.files.get(x.name))), at, profile);
}

// WEEKLY-한글파일다듬기 ②(2026-10-23 사용자 지적 11:38): 바탕 파일이 .hwp면 칸막이 편집기 엔진(rhwp 0.8.7 WASM, hwp-frame.js)이 .hwpx로 바꾼다.
// 엔진이 열지 못하는 파일은 미리 알아본다(엔진에 넣으면 암호 묻는 창이 숨은 칸막이 안에서 답을 기다리다 시간 초과로 끝난다).
//   'hwpx' = ZIP(PK) 묶음(확장자가 .hwp여도 내용이 HWPX면 엔진 없이 연다), 'hwp5' = HWP 5(OLE 묶음), 'hwp3' = HWP 3.0 이하(엔진 미지원),
//   null = 한글 파일이 아님. HWP 5는 FileHeader 속성(암호·배포용)도 읽는다(OLE 묶음 안 작은 스트림, 아래 hwp5Header).
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const HWP_SIGNATURE = 'HWP Document File';
const startsWith = (bytes, sig) => sig.every((b, i) => bytes[i] === b);
const ascii = (bytes, at, n) => String.fromCharCode(...bytes.subarray(at, at + n));
export function hwpKind(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes ?? []);
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) return 'hwpx';
  if (b.length >= 512 && startsWith(b, OLE)) return 'hwp5';
  if (b.length >= 32 && ascii(b, 0, HWP_SIGNATURE.length) === HWP_SIGNATURE) return 'hwp3';
  return null;
}
// 엔진이 바꾸지 못한 이유(짧은 말 — 화면 안내 끝 괄호, 다음 보고에서 원인을 좁히려고). 오류 글 자체는 보이지 않는다(파일 내용이 들 수 있음).
export function engineReason(error) {
  const text = String(error?.message ?? error ?? '');
  if (/timeout|시간/i.test(text)) return '시간 초과';
  if (/편집기|HWP 편집|Editor|initiali|불러오지|connect|destroyed/i.test(text)) return '변환기를 불러오지 못함';
  return '파일을 열지 못함';
}
// HWP 5 FileHeader(256바이트: 서명 32 + 판 4 + 속성 4 …). 속성 비트 1 = 암호, 비트 2 = 배포용. 읽지 못하면 null(그래도 엔진에 맡김).
// OLE(Compound File) 최소 읽기: 머리 → FAT(DIFAT) → 디렉터리에서 'FileHeader' → 4096바이트 미만이라 작은 스트림(mini stream)에서 읽는다.
export function hwp5Header(bytes) {
  try {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (hwpKind(b) !== 'hwp5') return null;
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const u16 = at => v.getUint16(at, true), u32 = at => v.getUint32(at, true);
    const size = 1 << u16(0x1e), mini = 1 << u16(0x20), cutoff = u32(0x38);
    if (![512, 4096].includes(size) || mini !== 64) return null;
    const sector = n => (n + 1) * size;
    const END = 0xfffffffe, LIMIT = 1 << 16;
    const fatSectors = [];
    for (let i = 0; i < 109 && fatSectors.length < u32(0x2c); i++) fatSectors.push(u32(0x4c + i * 4));
    for (let d = u32(0x44), guard = 0; d < END && fatSectors.length < u32(0x2c) && guard < LIMIT; guard++) {
      for (let i = 0; i < size / 4 - 1 && fatSectors.length < u32(0x2c); i++) fatSectors.push(u32(sector(d) + i * 4));
      d = u32(sector(d) + size - 4);
    }
    const fat = n => { const per = size / 4, s = fatSectors[Math.floor(n / per)]; return s === undefined || sector(s) + size > b.length ? END : u32(sector(s) + (n % per) * 4); };
    const chain = start => { const out = []; for (let n = start, g = 0; n < END && g < LIMIT; n = fat(n), g++) { if (sector(n) + size > b.length) return null; out.push(n); } return out; };
    const read = (start, length) => { const c = chain(start); if (!c) return null; const out = new Uint8Array(c.length * size); c.forEach((n, i) => out.set(b.subarray(sector(n), sector(n) + size), i * size)); return out.subarray(0, length); };
    const dirs = chain(u32(0x30));
    if (!dirs?.length) return null;
    const entries = [];
    for (const n of dirs) for (let at = sector(n); at < sector(n) + size; at += 128) {
      const len = u16(at + 0x40);
      const name = len >= 2 && len <= 64 ? new TextDecoder('utf-16le').decode(b.subarray(at, at + len - 2)) : '';
      entries.push({name, type: b[at + 0x42], start: u32(at + 0x74), size: u32(at + 0x78)});
    }
    const root = entries[0], file = entries.find(e => e.type === 2 && e.name === 'FileHeader');
    if (!root || root.type !== 5 || !file || file.size < 40) return null;
    let data;
    if (file.size >= cutoff) data = read(file.start, file.size);
    else {
      const stream = read(root.start, root.size), minifat = read(u32(0x3c), u32(0x40) * size);
      if (!stream || !minifat) return null;
      const mv = new DataView(minifat.buffer, minifat.byteOffset, minifat.byteLength);
      data = new Uint8Array(Math.ceil(file.size / mini) * mini);
      let k = 0;
      for (let n = file.start, g = 0; n < END && g < LIMIT && k < data.length; n = (n * 4 + 4 <= mv.byteLength ? mv.getUint32(n * 4, true) : END), g++) {
        if ((n + 1) * mini > stream.length) return null;
        data.set(stream.subarray(n * mini, (n + 1) * mini), k); k += mini;
      }
      data = data.subarray(0, file.size);
    }
    if (!data || data.length < 40 || ascii(data, 0, HWP_SIGNATURE.length) !== HWP_SIGNATURE) return null;
    const props = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(36, true);
    const version = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(32, true);
    return {major: version >>> 24, password: !!(props & 2), distribution: !!(props & 4)};
  } catch { return null; }
}

// 확정본 → {team(읽은 내용), template(빈 서식)}. 빈 서식 검사(template.mjs assertBlank)에 걸리면 Error(이유는 개수만, 글은 넣지 않음).
// profile(꼭): '내 양식'(또는 바탕 파일에서 읽은 양식)으로 만든 양식 글자(form-profile.mjs profileOf). 기본값 없음(⑤-3a).
// WEEKLY-수기수정본(요청 3661): 한글에서 고쳐 올린 '내 수정본'의 보고 자료(표 칸 줄)만 읽는다 — 빈 서식 뽑기·검사는 하지 않는다(바탕으로 쓰지 않음).
// 3. 2)·4. 1) 표에 새로 쓴 줄을 조직 기록으로 채우는 데 쓴다(weekly-final-fill.mjs). 표를 찾지 못하면 던진다.
export function finalReport(pkg, {profile} = {}) {
  needProfile(profile);
  return readReport(pkg, {profile});
}

export function prepareConfirmed(pkg, {profile} = {}) {
  needProfile(profile);
  let team;
  try { team = readReport(pkg, {profile}); } catch { throw Object.assign(new Error(DRAFT_TEXT.noSummary), {code: 'no_summary'}); }
  let template;
  // 양식 표(머리 칸 이름)를 찾지 못하면 멈춘다. 이유에는 양식 글자(표 머리 칸 이름)만 들어 있다.
  try { template = extractBlankTemplate(pkg, {profile}); } catch (e) { throw Object.assign(new Error(`${DRAFT_TEXT.noForm} (${e.message})`), {code: 'no_form'}); }
  const problems = assertBlank(template, {forbidden: reportWords(team, {profile}), profile});
  if (problems.length) throw Object.assign(new Error(DRAFT_TEXT.notBlank), {code: 'not_blank', count: problems.length});
  return {team, template};
}

// 보고 주 월요일 → "2026년 1월 5일(월)"
export function reportDate(day) {
  const [y, m, d] = String(day).split('-').map(Number);
  const weekday = '일월화수목금토'[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${y}년 ${m}월 ${d}일(${weekday})`;
}
// WEEKLY-한글파일다듬기 ④(2026-10-23 사용자 요청 12:12): 파일 이름 = 주간보고_YYYYMMDD_이름.hwpx(날짜 = 상집 보고일, 이름 = 로그인 사용자의
// 표시 이름 — 프로필 display_name, 없으면 로그인 정보의 표시 이름). 이름이 없으면 주간보고_YYYYMMDD.hwpx. 파일 이름에 쓸 수 없는 글자와
// 띄어쓰기는 뺀다(PC·폰 내려받기와 Drive에서 같은 이름이 되게). [확정하고 한글 파일 받기]·[확정 없이 파일만 받기](.hwp, WEEKLY-기본HWP)도 같은 이름(확장자만 다름).
export const fileNamePart = name => String(name ?? '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '').replace(/\s+/g, '').replace(/^\.+|\.+$/g, '').slice(0, 40);
export const fileNameFor = (day, name = '', ext = 'hwpx') => {
  const who = fileNamePart(name);
  return `주간보고_${String(day).replace(/-/g, '')}${who ? `_${who}` : ''}.${ext}`;
};

// WEEKLY-한글파일다듬기 ③(2026-10-23 사용자 지적 12:02 ②): '줄을 찾지 못한 이번 주 기록'의 붙일 줄 기본값. 전에는 고르기 칸에 빈 값이 없어
// 브라우저가 목록 첫 줄(조직이면 가나다순 첫 조직, 요약이면 첫 사업 줄)을 골라 두었다. 이제 이름이 가장 가까운 줄 하나만 기본으로 고르고,
// 맞는 줄이 없거나 둘 이상이 같은 만큼 맞으면 ''(줄 고르기). 이름 비교: 띄어쓰기·문장부호 무시, 같거나 한쪽이 다른 쪽을 품으면(짧은 쪽 3자 이상) 맞음.
// from = 기록이 온 곳("사업영역 › 세부 과제" 또는 조직 이름), targets = [{value, names:[사업영역, 세부 과제] 또는 [조직 이름, 별칭…]}].
// 요약 줄은 세부 과제(끝 이름)가 맞으면 2점, 사업영역(앞 이름)이 맞으면 1점. 조직 약칭(…노조 ↔ …노동조합)은 ORG-별칭 과제에서 별칭으로 잇는다.
const nameKey = s => String(s ?? '').normalize('NFC').toLowerCase().replace(/[\s·‧․.,()[\]{}<>「」『』'"“”‘’\-–_/]/g, '');
const sameOrWithin = (a, b) => !!a && !!b && (a === b || (Math.min([...a].length, [...b].length) >= 3 && (a.includes(b) || b.includes(a))));
// 확정본 조직 줄 이름 → 붙일 줄 후보의 이름들: 줄에 적힌 이름 + (줄이 내 담당 조직 하나에 딱 맞으면) 그 조직의 정식 이름·별칭.
export const rowNames = (rowText, organizations) => {
  const org = matchOrg(rowText, organizations);
  return [...new Set([String(rowText ?? ''), ...(org ? orgAllNames(org) : [])])];
};
export function nearestTarget(from, targets) {
  const parts = String(from ?? '').split('›').map(nameKey).filter(Boolean);
  if (!parts.length) return '';
  const last = parts.at(-1), first = parts.length > 1 ? parts[0] : null;
  // 조직 줄(ORG-별칭): 정식 이름·별칭·자동 규칙(org-name-match.mjs)으로 딱 한 곳이 맞으면 그 줄, 둘 이상 맞으면 자동으로 고르지 않는다(''). 하나도 안 맞을 때만 아래 '품으면 맞음'.
  const orgTargets = targets.filter(t => t.kind === 'org');
  if (orgTargets.length) {
    const orgs = orgTargets.map(t => ({value: t.value, name: (t.names ?? [])[0] ?? '', aliases: (t.names ?? []).slice(1)}));
    const hits = new Map();
    for (const raw of String(from ?? '').split('›')) for (const o of matchOrgs(raw.trim(), orgs)) hits.set(o.value, o);
    // 같은 조직 줄이 확정본에 여럿이면(이름이 같거나 자동 규칙으로 같음) 첫 줄. 서로 다른 조직 둘 이상이면 고르지 않음.
    const found = [...hits.values()];
    if (found.length && found.every(o => sameOrgName(o.name, found[0].name))) return found[0].value;
    if (found.length) return '';
  }
  const scored = targets.map(t => {
    const names = (t.names ?? []).map(nameKey).filter(Boolean);
    if (t.kind === 'row') {
      const [area, task] = names.length > 1 ? [names[0], names.at(-1)] : [null, names[0]];
      const score = (sameOrWithin(last, task) ? 2 : 0) + (first && sameOrWithin(first, area) ? 1 : 0) + (!first && sameOrWithin(last, area) ? 1 : 0);
      return {value: t.value, score};
    }
    return {value: t.value, score: names.some(n => parts.some(p => sameOrWithin(p, n))) ? 2 : 0};
  }).filter(s => s.score > 0).sort((a, b) => b.score - a.score);
  if (!scored.length || (scored[1] && scored[1].score === scored[0].score)) return '';
  return scored[0].value;
}

// WEEKLY-한글파일다듬기 ⑤(2026-10-23 사용자 요청 12:43 ⑥): 바탕(지난주 확정본) 줄 가운데 보고일 기준 이미 지난 날짜의 '…예정'은 '예정'만 뺀다
// ('완료'를 붙이지 않음: '제출 예정' → '제출', '(예정)'도 뺌). 줄의 날짜(M.D·M/D·M월 D일, 앞에 연도가 있어도 됨, '10.20~22'처럼 끝 날만 쓴 기간 포함)
// 가운데 가장 늦은 날이 보고일보다 앞일 때만 고친다(보고일 당일·날짜 없는 줄·'예정대로'·'예정임' 같은 말은 그대로). 연도는 보고일에 가장 가까운 해.
const pad2 = n => String(n).padStart(2, '0');
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
function nearDay(y, m, d, near) {
  if (y) { const s = `${y}-${pad2(m)}-${pad2(d)}`; return isDay(s) ? s : null; }
  const base = Number(near.slice(0, 4)), at = Date.parse(`${near}T00:00:00Z`);
  let best = null;
  for (const yy of [base - 1, base, base + 1]) {
    const s = `${yy}-${pad2(m)}-${pad2(d)}`;
    if (isDay(s) && (!best || Math.abs(Date.parse(`${s}T00:00:00Z`) - at) < best.gap)) best = {s, gap: Math.abs(Date.parse(`${s}T00:00:00Z`) - at)};
  }
  return best?.s ?? null;
}
export function lineDays(text, near) {
  const out = [], src = String(text ?? '');
  const dated = /(?<![\d.])(?:(20\d{2})\s*[./년]\s*)?(\d{1,2})\s*(?:[./]|월\s*)\s*(\d{1,2})\s*일?(?:\s*[~\-–～]\s*(?:(\d{1,2})\s*[./월]\s*)?(\d{1,2})(?![\d:]))?(?![\d:])/g;
  let m;
  while ((m = dated.exec(src))) {
    const [, y, mo, d, mo2, d2] = m;
    const a = Number(mo), b = Number(d);
    if (a < 1 || a > 12 || b < 1 || b > 31) continue;
    const first = nearDay(y ? Number(y) : null, a, b, near);
    if (first) out.push(first);
    if (d2) { const end = nearDay(y ? Number(y) : null, mo2 ? Number(mo2) : a, Number(d2), first ?? near); if (end && (!first || end >= first)) out.push(end); }
  }
  return out;
}
const PLAN = /\s*\(\s*예정\s*\)|\s*예정(?=$|[\s.,·;:()\]」』])/g;
export function dropPastPlan(line, reportDay) {
  const text = String(line ?? '');
  if (!isDay(String(reportDay)) || !/예정/.test(text)) return text;
  const days = lineDays(text, String(reportDay));
  if (!days.length || days.reduce((a, b) => (a > b ? a : b)) >= reportDay) return text;
  const next = text.replace(PLAN, '').replace(/\s+$/, '');
  return next.trim() ? next : text;
}
// 고칠 줄 묶음(rows·orgs·sites의 lines)에 적용 → {lines, changed:[{from, to}]}
export function pastPlanLines(lines, reportDay) {
  const changed = [];
  const out = lines.map(line => { const to = dropPastPlan(line, reportDay); if (to !== line) changed.push({from: line, to}); return to; });
  return {lines: out, changed};
}

// 내 담당 조직 이름 목록(my-organizations.js selectMyOrganizations 결과 + 별칭). 이름 비교는 띄어쓰기 무시(delta.mjs isMyOrg).
export const orgNames = organizations => [...new Set(organizations.flatMap(o => [o.name, ...(Array.isArray(o.aliases) ? o.aliases : [])]).map(s => String(s ?? '').trim()).filter(Boolean))];

// 담당 팀원 칸의 내 이름: 직전 주 확정본 표기(delta.mjs ownerNotation), 없으면 프로필 이름(기존 경로). {me, from:'confirmed'|'profile'}
export function resolveMe(team, profileName) {
  const found = ownerNotation(team?.summary, profileName);
  return found ? {me: found, from: 'confirmed'} : {me: String(profileName ?? '').trim(), from: 'profile'};
}

// orgList(선택): 내 담당 조직 [{name, aliases}] — 주면 4. 산하조직 현황 표에 그 조직 전부를 조직보고 순서로 둔다(delta.mjs allOrgRows).
export function startDraft(team, {me, myOrgs = [], orgList = null, title, date}) {
  return personalReportFromTeam(team, me, {myOrgs, orgList, title: title ?? team.title ?? '', date});
}

// ORG-쟁의단계 ②(2026-10-24) → WEEKLY-주간정리다듬기(사용자 11/13 17:14 "한글 파일에서도 빼"): 3. 2) 투쟁 사업장 칸에 쟁의 단계 줄('- 파업 찬반투표(11.5)')을 넣지 않는다.
//   - 투쟁 중인 내 담당 조직은 칸이 있다(직전 확정본에 줄이 없던 조직은 빈 줄을 표 끝에 더함). 칸 글은 직전 확정본 줄 그대로.
//   - 모든 칸에서 예전에 앱이 넣은 단계 줄(isStageLine)은 뺀다(starts = 뺀 뒤 줄). 손으로 쓴 다른 줄은 그대로.
//   - 직전 확정본에 줄이 있었는데 더는 투쟁 중이 아니면(끝난 주 포함) 말없이 지우지 않고 fixes(고칠 목록 '지울까요?')로 알린다. 줄 자체는 그대로 둔다.
// 단계를 읽지 못했으면(state.status !== 'ready') 아무것도 바꾸지 않는다(기존처럼 직전 확정본 줄 그대로).
// 반환 {base(새 줄이 더해진 바탕), starts: Map(줄 번호 → 시작 줄들), fixes:[{index, org, stage}], plan}
export function applySiteStages(base, {orgs = [], stages = [], histories = new Map(), weekStart} = {}) {
  const none = {base, starts: new Map(), fixes: [], plan: []};
  if (!weekStart || !orgs.length || !stages.length) return none;
  const week = weekOf(weekStart);
  const out = structuredClone(base);
  const rows = out.sites ?? (out.sites = []);
  const plan = sitePlan(orgs, histories, stages, week);
  const starts = new Map(), claimed = new Set();
  const rowOf = org => rows.findIndex((r, i) => !claimed.has(i) && matchOrgs([].concat(r.org).join(''), [org]).length > 0);
  for (const item of plan) {
    if (item.kind === 'ended') continue;
    let index = rowOf(item.org);
    if (index < 0) { rows.push({org: [String(item.org.name ?? '').trim()], status: [], paras: []}); index = rows.length - 1; }
    claimed.add(index);
  }
  const kept = rows.map(r => r.status.map(lineText).filter(t => !isStageLine(t, stages)));
  rows.forEach((r, index) => { if (kept[index].length !== r.status.length) starts.set(index, kept[index]); });
  const fixes = [];
  rows.forEach((r, index) => {
    if (claimed.has(index) || !kept[index].some(t => String(t).trim())) return;
    const org = orgs.find(o => matchOrgs([].concat(r.org).join(''), [o]).length > 0);
    const cur = org ? stageOfOrg(org.id, histories, stages, {until: week.end}) : null;
    fixes.push({index, org: [].concat(r.org).join(' '), stage: cur?.name ?? ''});
  });
  return {base: out, starts, fixes, plan};
}

// 고칠 줄(내 담당 요약 표 줄). index = effectiveOwners 순서(assembleDraft가 같은 순서로 찾는다).
// 더한 줄(withAreaRows)은 칸 이름이 사업 목록 이름(keyArea) — [주간 정리]가 같은 이름으로 칸을 만든다.
export function editableRows(base, me) {
  return effectiveOwners(base.summary).map((e, index) => ({index, area: e.row.keyArea ?? e.area.join(' '), task: e.task.join(' '), mine: isMine(e.owner, me), lines: e.row.progress.map(lineText)}))
    .filter(r => r.mine).map(({mine, ...r}) => r);
}
// WEEKLY-한흐름확정 ③(확정 규칙 '내 담당 사업은 사업 요약표에 모두 들어간다', 요청함 11/01 01:12):
// 내 사업영역(사업 목록 1단 이름, 순서대로) 가운데 바탕 요약 표에 내 줄이 하나도 없는 것. 이름은 띄어쓰기·가운뎃점 모양을 무시하고 견준다.
// S52-24: 바탕 줄의 세부 과제 이름이 그 사업영역 이름과 같으면(예: '의제 › 주제/A' 줄) 이미 있는 칸이다 — 새 줄을 더하지 않는다.
// WEEKLY-사업영역묶음 ①: 양식에 없는 사업영역이라도 고른 자리(places)가 내 줄에 있으면 그 자리가 그 칸이다(새 줄을 더하지 않음).
export function missingAreas(rows, names, {places = null} = {}) {
  const have = new Set((rows ?? []).flatMap(r => [norm(r.area), norm(r.task)]).filter(Boolean));
  const placed = n => { const p = placeOf(places, n); return !!p && (rows ?? []).some(r => sameName(r.area, p.area) && sameName(r.task, p.task)); };
  const seen = new Set();
  return (names ?? []).map(n => String(n ?? '').trim()).filter(n => n && !have.has(norm(n)) && !placed(n) && !seen.has(norm(n)) && seen.add(norm(n)));
}
// 그 사업영역마다 내 줄 하나(세부 과제·진행 칸 빈칸, 담당 팀원 칸 = 내 이름)를 바탕에 더한다(원본은 그대로).
// 같은 이름 사업영역 묶음이 표에 있으면(다른 사람 줄만 있던 곳) 그 묶음 맨 아래, 없으면 표 맨 아래에 새 사업영역 묶음.
// 줄에는 칸 이름(keyArea)을 붙인다 — 한글 파일에는 쓰지 않는 값(summaryGrid 는 area·task·progress·owner 만 읽음).
export function withAreaRows(base, names, me) {
  const list = (names ?? []).filter(Boolean);
  if (!list.length || !String(me ?? '').trim()) return base;
  const out = structuredClone(base);
  out.summary = out.summary ?? [];
  for (const name of list) {
    const row = {task: [], progress: [], paras: [], owner: [String(me).trim()], keyArea: name};
    const group = out.summary.find(a => norm(a.area.join('')) === norm(name));
    if (group) group.rows.push(row); else out.summary.push({area: [name], rows: [row]});
  }
  return out;
}
// BIZ-기록하나로 B-4 ①(설계 docs/design/record-one.md 4절 '한글 파일'): 전환 주부터 2. 1) 요약 표의 내 줄 = 화면 사업요약 창 결과(지금 상황 + 담당).
// rows = [{area, task, lines, owner}] 화면 표 순서(weekly-summary-table.js fileRows). 표 틀·순서·병합·다른 사람 줄은 그대로 둔다(취합 담당이 표를 그대로 모음).
// - 화면 줄 ↔ 내 줄: 사업영역·세부 과제 이름이 같은 줄(띄어쓰기·부호 무시, 더한 줄은 keyArea).
// - 그 짝이 없으면 그 사업영역의 '자리'(slotOf: 세부 과제 칸 이름 = 사업영역 이름인 내 줄, 첫 칸은 무엇이든 — S52-24 주제 칸·양식 '영역 › 사업영역 A')에 모은다.
//   표 끝에 새 줄을 만들지 않고 양식의 내 줄을 채운다(WEEKLY-사업영역묶음 ①).
// - 짝이 없는 화면 줄은 지금 상황이 있을 때만 그 사업영역 묶음 맨 아래(없으면 표 맨 아래 새 묶음)에 내 줄로 더한다(담당 = 화면 담당, 비면 내 이름).
// - 짝이 없는 내 줄(지난주 바탕에만 있는 줄)은 진행 칸을 비운다(지난 개인본 글을 깔지 않음 — 줄을 지우지는 않음).
// - 진행 칸 = 지금 상황 줄 그대로, 담당 = 화면 담당(비면 바탕 담당 그대로 — assembleDraft owners 규칙).
// 돌려주는 값: {base(줄을 더한 바탕), summary: Map(index → 줄), owners: Map(index → 담당), added: [양식에 자리가 없어 새 줄로 넣은 사업영역 이름]} — index는 assembleDraft와 같은 effectiveOwners 순서.
const keepGaps = list => { const out = (list ?? []).map(l => String(l ?? '').trim()); while (out.length && !out[0]) out.shift(); return out; };
const tailCut = list => { const out = [...list]; while (out.length && !out[out.length - 1]) out.pop(); return out; };
export function applyBizWindow(base, me, rows, {places = null} = {}) {
  const out = structuredClone(base);
  out.summary = out.summary ?? [];
  const name = String(me ?? '').trim();
  const areaOf = e => e.row.keyArea ?? e.area.join(' ');
  const mine = effectiveOwners(out.summary).filter(e => isMine(e.owner, name));
  const used = new Set(), want = new Map(), slots = new Map(), added = [];
  // WEEKLY-사업영역묶음 ①(시안 docs/design/mockups/weekly-tidy.html ②, 사용자 11/13 (나)): 양식(지난주 확정본)의 내 줄 가운데
  // 세부 과제(둘째 칸) 이름이 이 사업영역 이름과 같은 줄 = 이 사업영역의 '자리'(첫 칸 이름은 따지지 않음, 띄어쓰기·부호 무시, 내 줄 한정).
  // 자리가 없으면 고른 자리(places: 사업영역 이름 → {area, task}, 양식 줄 이름)를 쓴다. 둘 다 없으면 null(예전처럼 새 줄).
  const slotOf = area => {
    if (slots.has(norm(area))) return slots.get(norm(area));
    const pick = placeOf(places, area);
    const hit = mine.find(e => norm(areaOf(e)) === norm(area) && sameName(e.task.join(' '), area))
      ?? mine.find(e => sameName(e.task.join(' '), area))
      ?? (pick ? mine.find(e => sameName(areaOf(e), pick.area) && sameName(e.task.join(' '), pick.task)) : null);
    const row = hit && !used.has(hit.row) && !want.has(hit.row) ? hit.row : null;
    slots.set(norm(area), row);
    if (row) want.set(row, {head: [], subs: [], owner: '', slot: true});
    return row;
  };
  for (const r of rows ?? []) {
    const area = String(r?.area ?? '').trim(), task = String(r?.task ?? '').trim();
    if (!area) continue;
    // V91-BR2(이슈 3763): 칸 글의 사이 빈 줄·굵게 표기(**글**)는 그대로 한글 파일로(빈 줄 = 빈 문단, 굵게 = report.mjs 굵은 글자 모양).
    // 맨 앞 빈 줄만 뺀다. 맨 뒤 빈 줄 하나는 다음 묶음('◦ 세부 과제') 앞 빈 줄 — 칸 끝에 남으면 아래에서 뺀다.
    const lines = keepGaps(r.lines), owner = String(r.owner ?? '').trim();
    const free = mine.filter(e => !used.has(e.row) && norm(areaOf(e)) === norm(area));
    let row = free.find(e => norm(e.task.join(' ')) === norm(task))?.row ?? null;
    if (!row) {
      const slot = slotOf(area);
      if (slot) {
        // 자리 한 칸에 그 사업영역을 모은다: 사업영역 자기 줄이 먼저, 세부 과제는 '◦ 이름' 소제목 + 줄(팀 완성본 모양). 기록 없는 세부 과제는 넣지 않는다.
        const w = want.get(slot);
        if (!task) { w.head.push(...lines); if (owner) w.owner = owner; }
        else if (lines.some(Boolean)) w.subs.push([task, lines]);
        used.add(slot);
        continue;
      }
      // 지금 상황이 빈 줄은 더하지 않는다(남이 맡은 같은 이름 줄 옆에 빈 내 줄이 생기지 않게 — 내 사업영역 빈 칸은 바탕이 이미 더함, withAreaRows).
      // 담당을 알 수 없어도 더하지 않는다(내 줄로 다시 찾을 수 없음).
      if (!lines.some(Boolean) || (!name && !owner)) continue;
      row = {task: task ? [task] : [], progress: [], paras: [], owner: [owner || name], keyArea: area};
      const group = out.summary.find(a => norm(a.area.join('')) === norm(area));
      if (group) group.rows.push(row); else out.summary.push({area: [area], rows: [row]});
    }
    if (row.keyArea !== undefined && !added.some(n => sameName(n, area))) added.push(area); // 앱이 더한 줄(양식에 없던 자리)
    used.add(row); want.set(row, {lines: tailCut(lines), owner});
  }
  const summary = new Map(), owners = new Map();
  effectiveOwners(out.summary).forEach((e, index) => {
    const w = want.get(e.row);
    if (w) {
      summary.set(index, w.slot ? tailCut([...w.head, ...w.subs.flatMap(([t, l]) => [`◦ ${t}`, ...l])]) : w.lines);
      if (w.owner) owners.set(index, w.owner);
    } else if (mine.some(m => m.row === e.row)) summary.set(index, []);
  });
  return {base: out, summary, owners, added};
}
// ①-b 고르기 목록: 양식의 내 줄 가운데 세부 과제 칸 이름이 있는 줄(앱이 더한 빈 줄 제외) {area, task} — 표 순서, 같은 이름은 한 번.
export function placeChoices(base, me) {
  const name = String(me ?? '').trim(), seen = new Set(), out = [];
  for (const e of effectiveOwners(base?.summary ?? [])) {
    if (!isMine(e.owner, name) || e.row.keyArea !== undefined) continue;
    const area = e.area.join(' ').trim(), task = e.task.join(' ').trim(), k = `${norm(area)}›${norm(task)}`;
    if (!area || !task || seen.has(k)) continue;
    seen.add(k); out.push({area, task});
  }
  return out;
}
// WEEKLY-사업영역묶음 ②(시안 weekly-tidy.html ①): 화면 2. 1) 요약표 첫 칸 = 양식(지난주 확정본)에서 그 사업영역이 들어가는 줄의 첫 칸 이름.
// 한글 파일(applyBizWindow slotOf)과 같은 자리 찾기: 내 줄 가운데 세부 과제 칸 이름 = 사업영역 이름(첫 칸까지 같으면 먼저) → 고른 자리(places).
// 첫 칸 이름이 바로 사업영역 이름인 내 줄이 있으면 그 이름 그대로. 자리를 못 찾으면 넣지 않는다(화면은 사업영역 이름을 첫 칸에).
// 양식에 내 줄이 하나도 없으면(양식이 없는 사람)·첫 칸이 모두 사업영역 이름 그대로면 null — 화면은 지금 모양 그대로. 앱이 더한 빈 줄(keyArea)은 양식 줄이 아니라 뺀다.
export function areaGroups(base, me, names, {places = null} = {}) {
  const name = String(me ?? '').trim();
  const mine = effectiveOwners(base?.summary ?? []).filter(e => isMine(e.owner, name) && e.row.keyArea === undefined);
  return groupsOfRows(mine.map(e => ({area: e.area.join(' ').trim(), task: e.task.join(' ')})), names, {places});
}
// 양식에 자리가 없는 사업영역의 고른 자리 — 계산은 weekly-area-group-rows.mjs 한 곳(PF2-요약표빠르게).
export {placeOf};
export const editableOrgs = (base, section = 'orgs') => (base[section] ?? []).map((r, index) => ({index, org: r.org.join(' '), lines: r.status.map(lineText)}));

// 이번 주 기록을 줄 옆에. model = journal-weekly.js weeklySummary 결과.
// 요약: 사업영역·세부 과제 이름이 같은 줄(띄어쓰기·가운뎃점 무시)에 붙인다. 같은 세부 과제가 여러 줄이면 첫 줄에 보인다(사람이 옮김).
// 사업영역 줄 기록(1단)은 그 사업영역의 내 첫 줄에. 이름이 맞지 않는 기록은 unmatched(사람이 줄을 골라 붙임).
// 조직: 조직 이름(별칭 포함)이 같은 줄에.
export const candidateLine = item => `- ${item.issue && item.label ? `${item.label.split(' › ').slice(1).join(' › ')}: ` : ''}${item.text}`;
function matchSectionRow(name, aliasList, rows, sections) {
  const me = {name, aliases: aliasList};
  const found = rows.filter(r => matchOrgs(r.org, [me]).length);
  if (!found.length) return null;
  const same = found.every(r => sameOrgName(r.org, found[0].org));
  if (!same) return null;
  // 이 줄 이름이 기록 쪽 다른 조직에도 맞으면 애매 — 정식 이름이 같은 조직이 있으면 그쪽이 우선(matchOrgs)
  return matchOrgs(found[0].org, sections).length === 1 ? found[0] : null;
}
// 후보 목록은 이 함수 한 곳에서 만든다. 어떤 기록·자료가 그 주 후보인지(자료는 자료 날짜 기준, WEEKLY-자료날짜)는 model(journal-weekly.js
// weeklySummary·weekFiles)이 이미 정했다. 다음 작업 '주간보고 모든 제안에 [×] + 학습'은 사람이 뺀 후보를 여기서(byRow·byOrg·unmatched·
// orgUnmatched에 넣기 전) 거르면 된다 — 줄마다 from(칸 이름)·day·text·src(record|doc|ai)가 있다.
const lineSquash = s => String(s ?? '').replace(/^[-\s]+/, '').replace(/\s+/g, '').toLowerCase();
export function dedupeLines(list) {
  const seen = new Set();
  for (let i = 0; i < list.length; i++) {
    const k = `${list[i].day ?? ''}\u0000${list[i].from ?? ''}\u0000${lineSquash(list[i].text)}`;
    if (seen.has(k)) list.splice(i--, 1); else seen.add(k);
  }
  return list;
}
export function weekMaterial(model, rows, orgs, {aliases = new Map()} = {}) {
  const byRow = new Map(rows.map(r => [r.index, []]));
  const unmatched = [];
  const areas = model?.summary?.areas ?? [];
  for (const area of areas) for (const row of area.rows) for (const item of row.items) {
    const task = row.task?.name ?? '';
    // 세부 과제 이름이 맞는 줄이 없으면 그 사업영역의 세부 과제 빈 줄(WEEKLY-한흐름확정 ③: 바탕에 없던 사업영역에 더한 내 줄 등)에.
    // 그 줄에는 세부 과제 이름이 없으므로 줄 앞에 '세부 과제: '를 붙인다.
    const exact = rows.find(r => norm(r.area) === norm(area.name) && (task ? norm(r.task) === norm(task) : true));
    // S52-24: 사업영역 이름이 바탕 줄의 세부 과제 이름과 같으면(예: '의제 › 주제/A') 그 줄이 그 주제 칸이다(새 칸보다 먼저).
    const topic = exact ? undefined : rows.find(r => sameName(r.task, area.name));
    const hit = exact ?? topic ?? (task ? rows.find(r => norm(r.area) === norm(area.name) && !norm(r.task)) : undefined);
    const plain = exact || !hit || (topic && !task);
    // WEEKLY-재료전체 ①: body(기록 전체 글)는 AI 초안 재료로만 따라간다(줄 글·짝짓기·같은 줄 거르기는 text 로).
    const line = {day: item.day, text: plain ? candidateLine(item) : `- ${item.label || task}: ${item.text}`, from: [area.name, task].filter(Boolean).join(' › '), src: item.file ? 'doc' : 'record', ...(item.body ? {body: item.body} : {})};
    if (hit) byRow.get(hit.index).push(line); else unmatched.push(line);
  }
  for (const other of model?.summary?.others ?? []) for (const item of other.items) unmatched.push({day: item.day, text: `- ${item.text}`, from: other.name, src: item.file ? 'doc' : 'record', ...(item.body ? {body: item.body} : {})});
  const byOrg = new Map(orgs.map(o => [o.index, []]));
  const orgUnmatched = [];
  const allSections = (model?.orgs?.sections ?? []).map(sec => ({name: sec.name, aliases: aliases.get(sec.name) ?? []}));
  for (const section of model?.orgs?.sections ?? []) {
    // ORG-별칭: 확정본 조직 줄과 기록의 조직을 정식 이름·별칭·자동 규칙(org-name-match.mjs)으로 잇는다. 줄이 둘 이상의 서로 다른 조직에 맞거나,
    // 이 조직이 서로 다른 이름의 줄 둘 이상에 맞으면 잇지 않고 '줄 고르기'(orgUnmatched)로 넘긴다. 같은 이름 줄이 여럿이면 첫 줄(전과 같음).
    const hit = matchSectionRow(section.name, aliases.get(section.name) ?? [], orgs, allSections);
    // JOURNAL-조직현황AI요약: an organization with a summary offers its summary lines (no day) instead of the raw records.
    const summary = String(section.summary?.text ?? '').split('\n').map(s => s.trim()).filter(Boolean);
    const lines = summary.length ? summary.map(text => ({day: '', text: `- ${text}`, from: section.name, summary: true, src: 'ai'}))
      : section.items.map(item => ({day: item.day, text: `- ${item.text}`, from: section.name, src: item.file ? 'doc' : 'record', ...(item.body ? {body: item.body} : {})}));
    for (const line of lines) if (hit) byOrg.get(hit.index).push(line); else orgUnmatched.push(line);
  }
  // S46-22 ④: 같은 날 같은 글 후보는 한 번만(같은 기록이 두 곳에서 모이거나 같은 조직 줄이 두 번 맞을 때). 사람이 뺀 후보 거르기는
  // 한글 파일 상자(journal-hwpx.js materialOf + weekly-picks.mjs sortPicks)가 한다 — 접힌 '뺀 제안'에 다시 넣기로 보여야 해서.
  for (const list of [...byRow.values(), unmatched, ...byOrg.values(), orgUnmatched]) dedupeLines(list);
  return {byRow, unmatched, byOrg, orgUnmatched};
}

// 화면에서 고친 줄 → 보고 자료. edits = {summary: Map(index → [줄]), orgs: Map(index → [줄]), sites: Map(…)}.
// 바탕(지난주 확정본의 내 칸)에 그대로 있는 줄은 검은 글씨, 그 밖의 줄(새 줄·고친 줄)은 파란 글씨. 맨 앞·맨 뒤 빈 줄은 빼고, 사이 빈 줄은
// 빈 문단으로 둔다(V91-BR2 이슈 3763 — 칸 글의 묶음 사이 빈 줄, 모양은 바로 위 줄).
// 줄마다 문단 모양(paras, 확정본의 왼쪽 여백·들여쓰기 — WEEKLY-한글파일다듬기 ⑥): 바탕에 같은 글이 있으면 그 줄의 모양, 고친 줄은 같은 자리 바탕 줄의
// 모양, 새로 더한 줄은 바로 위 줄의 모양을 따른다(바탕에 모양이 없으면 칸 견본 모양).
export function assembleDraft(base, edits = {}) {
  const out = structuredClone(base);
  const mark = (row, key, after) => {
    const before = row[key] ?? [], beforeParas = row.paras ?? [];
    const kept = new Set(before.map(lineText)), used = new Set();
    const lines = [], paras = [];
    const texts = after.map(s => String(s ?? '').replace(/\s+$/, ''));
    const first = texts.findIndex(t => t.trim()), last = texts.findLastIndex(t => t.trim());
    texts.forEach((text, i) => {
      if (!text.trim()) {
        if (i > first && i < last) { lines.push(''); paras.push(paras.length ? paras.at(-1) : null); }
        return;
      }
      let at = before.findIndex((l, j) => !used.has(j) && lineText(l) === text);
      if (at >= 0) used.add(at);
      const para = at >= 0 ? beforeParas[at] : (beforeParas[i] ?? (paras.length ? paras.at(-1) : beforeParas.at(-1)) ?? null);
      lines.push(kept.has(text) ? text : {text, changed: true}); paras.push(para ?? null);
    });
    row[key] = lines; row.paras = paras;
  };
  const entries = effectiveOwners(out.summary);
  for (const [index, lines] of edits.summary ?? []) { const e = entries[index]; if (e) mark(e.row, 'progress', lines); }
  // 사업요약표 담당 칸 직접 쓴 값(draft.owners): 쓴 글 그대로 담당 칸에(고치지 않음). 위 칸과 합친 칸(owner null)이면 그 줄만 따로 담당을 갖는다.
  for (const [index, text] of edits.owners ?? []) { const e = entries[index]; if (e && String(text ?? '').trim()) e.row.owner = [String(text).trim()]; }
  for (const section of ['orgs', 'sites']) for (const [index, lines] of edits[section] ?? []) { const r = out[section]?.[index]; if (r) mark(r, 'status', lines); }
  return out;
}
export const changedCount = data => [...(data.summary ?? []).flatMap(a => a.rows.flatMap(r => r.progress)), ...(data.orgs ?? []).flatMap(r => r.status), ...(data.sites ?? []).flatMap(r => r.status)]
  .filter(l => typeof l === 'object' && l?.changed).length;

// 빈 서식 + 보고 자료 → .hwpx 바이트. 규격 검사(hwpx.mjs)를 통과하지 못하면 Error(파일을 내주지 않음).
export async function buildHwpx(template, data, zlib = browserZlib, {profile} = {}) {
  return (await buildHwpxReport(template, data, zlib, {profile})).bytes;
}
// S67-29: 바이트와 함께 붙인 문서 넣은 결과(embedded = {count, lost:[빠진 것 이름]})도 돌려준다.
export async function buildHwpxReport(template, data, zlib = browserZlib, {profile} = {}) {
  needProfile(profile);
  const {pkg, embedded} = buildReport(template, data, {profile});
  const bytes = await packHwpxAsync(pkg, zlib);
  const check = await validateHwpxAsync(bytes, zlib);
  if (check.errors.length) throw Object.assign(new Error(DRAFT_TEXT.invalid), {code: 'invalid', count: check.errors.length});
  return {bytes, embedded};
}
