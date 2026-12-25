// AGREEMENT ③(설계 docs/design/agreement-library.md 5·7절, 확정 docs/design/approved/agreement-library.md): 합의서 모음 화면의 순수 계산.
// DOM·네트워크 없음(node --test). 종류·유효기간·판 구별·점검표 칸·조항 이름·합치기·나누기·찾기 결과 묶기.
// 서버 쪽 같은 규칙: 조항 이름은 supabase/functions/_shared/agreement-split.mjs(pieceCite), 판 구별·종류·덮음 규칙은 읽기 함수
// (20261226180000_agreement_mcp_read)와 같다 — tests/agreement-model.test.mjs가 대조한다.
export const DOC_KINDS = Object.freeze([['collective', '단체협약'], ['wage', '임금협약'], ['supplement', '보충협약'], ['separate', '별도 합의서']]);
const KIND_NAME = Object.freeze({...Object.fromEntries(DOC_KINDS), subcontract: '원하청 합의서'});
export const docKindName = k => KIND_NAME[k] || '';
// 점검표 묶음: 단체협약 | 임금협약 | 보충·별도(나머지).
export const GRID_GROUPS = Object.freeze([['collective', '단체협약'], ['wage', '임금협약'], ['extra', '보충·별도']]);
export const groupOf = kind => (kind === 'collective' || kind === 'wage' ? kind : 'extra');
// 문서 종류 → 함께 만들 교섭 건의 구분(같은 값).
export const caseKindFor = docKind => (DOC_KINDS.some(([k]) => k === docKind) ? docKind : 'separate');
export const TEXT_STATES = Object.freeze({none: '아직 안 나눔', ready: '글 있음', scan: '스캔본', locked: '잠긴 파일', error: '읽기 실패'});
export const VALID_NAME = Object.freeze({current: '현행', expired: '지난 판', future: '시행 전', unknown: '기간 모름'});
export const TOPICS = Object.freeze(['휴일수당', '근로시간', '휴가', '임금', '조합활동', '징계', '정년', '안전보건', '복지', '교섭', '유효기간']);
export const TOPIC_LIMIT = 5, TOPIC_CHARS = 20, BODY_MAX = 8000;

const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''));
// 서버 줄(교섭 건 + 합의서 파일 줄) → 화면 문서. 유효기간: 파일 줄에 둘 다 비면 교섭 건의 값. 종류: 비면 교섭 건 구분.
export function shapeDocs(cases, orgNames = new Map()) {
  const out = [];
  for (const c of cases ?? []) {
    for (const f of c.app_bargaining_case_files ?? c.files ?? []) {
      if (f.file_kind !== 'agreement' || f.app_documents === null) continue; // 자료가 휴지통에 있으면(정책이 가림) 빼고 보인다 — 읽기 도구·교섭 건 창과 같음
      const own = f.valid_from || f.valid_to, d = f.app_documents || {};
      out.push({id: f.id, caseId: c.id, caseTitle: c.title || '', orgId: c.organization_id, org: orgNames.get(c.organization_id) || '', year: Number(c.year) || 0,
        kind: f.doc_kind || c.kind, kindSet: !!f.doc_kind, from: (own ? f.valid_from : c.valid_from) || '', to: (own ? f.valid_to : c.valid_to) || '', validOwn: !!own,
        state: f.text_state || 'none', chars: f.text_chars ?? null, splitRule: f.split_rule ?? null, createdAt: f.created_at || '',
        title: d.title || d.file_name || '파일', fileName: d.file_name || '', driveUrl: d.drive_url || '', fileId: d.file_id || '', documentId: f.document_id,
        articles: 0, doubts: 0, unsplit: false, pieces: null});
    }
  }
  return out.sort((a, b) => a.org.localeCompare(b.org, 'ko') || b.year - a.year || String(b.createdAt).localeCompare(String(a.createdAt)) || String(a.id).localeCompare(String(b.id)));
}
// 조항 요약 줄(원문 없는 읽기: case_file_id·piece_type·flag) → 문서마다 조 수·확인 수·못 나눔.
export function applyCounts(docs, rows) {
  const by = new Map(docs.map(d => [d.id, d]));
  for (const d of docs) { d.articles = 0; d.doubts = 0; d.unsplit = false; d._raw = 0; }
  for (const r of rows ?? []) {
    const d = by.get(r.case_file_id);
    if (!d) continue;
    if (r.piece_type === 'article' || r.piece_type === 'item') d.articles++;
    if (r.flag && r.flag !== 'ok') d.doubts++;
    if (r.flag === 'unsplit') d._raw++;
  }
  for (const d of docs) { d.unsplit = d._raw > 0 && d.articles === 0; delete d._raw; }
  return docs;
}

// 판 구별(기준일 = 서울 날짜 YYYY-MM-DD). 날짜가 하나라도 비면 '기간 모름'. 자동 연장 같은 판단은 하지 않는다.
export const validity = (d, today) => (!isDay(d?.from) || !isDay(d?.to) ? 'unknown' : d.to < today ? 'expired' : d.from > today ? 'future' : 'current');
const ym = s => (isDay(s) ? s.slice(0, 7).replace('-', '.') : '');
export const spanText = d => (d?.from || d?.to ? `${ym(d.from)}~${ym(d.to)}` : '');
// 찾기·목록의 기본 범위 '현행만' = 현행 + 기간 모름(유효기간을 안 적은 문서가 통째로 빠지지 않게 — 읽기 도구와 같음).
export const inCurrentScope = (d, today) => ['current', 'unknown'].includes(validity(d, today));
export const docLine = (d, today) => [`${d.year} ${docKindName(d.kind)}`, spanText(d), VALID_NAME[validity(d, today)], stateText(d)].filter(Boolean).join(' · ');
export const stateText = d => (d.state === 'ready' ? (d.unsplit ? '못 나눔' : `${d.articles}조`) : TEXT_STATES[d.state] || TEXT_STATES.none);

// ───── 점검표 ─────
export const gridYears = today => { const y = Number(String(today).slice(0, 4)); return [y - 4, y - 3, y - 2, y - 1, y]; };
const covers = (d, year) => isDay(d.from) && isDay(d.to) && d.from <= `${year}-06-30` && d.to >= `${year}-06-30`;
// 한 칸: {type, text, docId}. type = doc(그해 문서) · cont(앞 문서의 유효기간이 덮음 '↳') · scan · wait(아직 안 나눔·읽기 실패·잠김) · nofile(체결했는데 파일 없음) · none(없음) · blank(보충·별도는 없음을 세지 않음).
export function gridCell(docs, cases, orgId, year, group) {
  const mine = docs.filter(d => d.orgId === orgId && groupOf(d.kind) === group);
  const here = mine.filter(d => d.year === year);
  const ready = here.find(d => d.state === 'ready');
  if (ready) return {type: 'doc', text: stateText(ready), docId: ready.id, doubts: here.reduce((n, d) => n + d.doubts, 0)};
  if (here.length) { const d = here[0]; return {type: d.state === 'scan' ? 'scan' : 'wait', text: TEXT_STATES[d.state] || TEXT_STATES.none, docId: d.id, doubts: 0}; }
  const over = mine.find(d => covers(d, year));
  if (over) return {type: 'cont', text: '↳', docId: over.id, doubts: 0};
  if ((cases ?? []).some(c => c.organization_id === orgId && Number(c.year) === year && groupOf(c.kind) === group && c.status === 'concluded')) return {type: 'nofile', text: '파일 없음', docId: '', doubts: 0};
  return group === 'extra' ? {type: 'blank', text: '', docId: '', doubts: 0} : {type: 'none', text: '없음', docId: '', doubts: 0};
}
export function gridRows(docs, cases, orgs, group, today) {
  const years = gridYears(today);
  const rows = (orgs ?? []).map(o => ({org: o, cells: years.map(y => gridCell(docs, cases, o.id, y, group))}));
  const all = rows.flatMap(r => r.cells);
  return {years, rows, counts: {none: all.filter(c => c.type === 'none' || c.type === 'nofile').length, scan: all.filter(c => c.type === 'scan').length,
    check: docs.filter(d => groupOf(d.kind) === group).reduce((n, d) => n + d.doubts, 0)}};
}

// ───── 조항 ─────
export function pieceLabel(p) {
  const t = p.piece_type;
  return t === 'article' ? `${p.in_addendum ? '부칙 ' : ''}제${String(p.article_no || '').replace(/^(\d+)(의\d+)?$/, '$1조$2')}` : t === 'item' ? `${p.article_no}.` : t === 'preamble' ? '전문'
    : t === 'sign' ? '서명' : t === 'annex' ? '별표' : '못 나눔';
}
export const pieceCite = p => pieceLabel(p) + (p.title && p.piece_type === 'article' ? `(${p.title})` : '');
export const docCite = (d, p) => `${d.org} ${d.year} ${docKindName(d.kind)} ${pieceCite(p)}`.replace(/\s+/g, ' ').trim();
// 저장 함수(app_bargaining_clauses_replace)에 넘길 모양(차례 = 배열 차례).
const forSave = p => ({piece_type: p.piece_type, chapter: p.chapter ?? null, in_addendum: !!p.in_addendum, article_no: p.article_no ?? null, title: p.title ?? null, body: p.body ?? '',
  topics: [...(p.topics ?? [])], topics_by: p.topics_by || 'rule', flag: p.flag || 'ok', flag_reason: p.flag_reason ?? null, edited_by_user: !!p.edited_by_user});
export const piecesForSave = pieces => (pieces ?? []).map(forSave);
// [합치기]: i번째 줄을 앞 줄에 붙인다(조 머리는 글자로 되살려 본문에 넣는다 — 버리는 글자 없음). 합친 글이 줄 상한을 넘으면 null.
export function mergeWithPrev(pieces, i) {
  if (!(i > 0 && i < pieces.length)) return null;
  const prev = pieces[i - 1], cur = pieces[i];
  const head = cur.piece_type === 'article' || cur.piece_type === 'item' ? pieceCite(cur) : '';
  const body = [prev.body, [head, cur.body].filter(Boolean).join(head && cur.piece_type === 'article' ? '\n' : ' ')].filter(s => s !== '').join('\n');
  if (body.length > BODY_MAX) return null;
  const merged = {...forSave(prev), body, topics: [...new Set([...(prev.topics ?? []), ...(cur.topics ?? [])])].slice(0, TOPIC_LIMIT), flag: 'ok', flag_reason: null, edited_by_user: true};
  return [...pieces.slice(0, i - 1).map(forSave), merged, ...pieces.slice(i + 1).map(forSave)];
}
// [나누기]: i번째 줄의 본문을 lineIndex번째 줄(0부터)에서 잘라 그 줄부터 새 조항으로. 새 줄 머리가 '제N조(제목)' 모양이면 조 번호·제목을 채운다.
const HEAD = /^제\s*(\d{1,4})\s*조(?:\s*의\s*(\d{1,3}))?\s*(?:[(（\[【]\s*([^)）\]】]{1,40})\s*[)）\]】])?\s*(.*)$/;
export function splitPiece(pieces, i, lineIndex) {
  const cur = pieces[i];
  if (!cur) return null;
  const lines = String(cur.body ?? '').split('\n');
  if (!(lineIndex > 0 && lineIndex < lines.length)) return null;
  const head = lines.slice(0, lineIndex).join('\n').replace(/\s+$/, ''), tail = lines.slice(lineIndex);
  const m = HEAD.exec(tail[0].trim());
  const isHead = !!m && (!!m[3] || m[4].length <= 20);
  const next = isHead
    ? {...forSave(cur), piece_type: 'article', article_no: m[1] + (m[2] ? '의' + m[2] : ''), title: (m[3] || m[4]).trim().slice(0, 80) || null,
      body: [m[3] && m[4] ? m[4] : '', ...tail.slice(1)].filter((s, k) => k > 0 || s).join('\n'), topics: []}
    : {...forSave(cur), body: tail.join('\n'), title: cur.piece_type === 'article' ? null : cur.title ?? null, topics: []};
  const mark = {topics_by: 'user', flag: 'ok', flag_reason: null, edited_by_user: true};
  return [...pieces.slice(0, i).map(forSave), {...forSave(cur), body: head, ...mark}, {...next, ...mark}, ...pieces.slice(i + 1).map(forSave)];
}
// 주제 이름표 고치기(더하기·빼기). 넘치거나 길면 null.
export function toggleTopic(topics, name) {
  const t = String(name ?? '').trim();
  if (!t || t.length > TOPIC_CHARS || /[\u0000-\u001f]/.test(t)) return null;
  const has = (topics ?? []).includes(t);
  if (!has && (topics ?? []).length >= TOPIC_LIMIT) return null;
  return has ? topics.filter(x => x !== t) : [...(topics ?? []), t];
}

// ───── 찾기 ─────
// 조직마다 한 덩어리(읽기 도구 답과 같은 모양·같은 까닭 글자). hits = 서버에서 찾은 조항 줄(문서 id 포함).
export function findBlocks(docs, orgs, hits, {scope = 'current', today}) {
  return (orgs ?? []).map(o => {
    const all = docs.filter(d => d.orgId === o.id), inScope = all.filter(d => scope === 'all' || inCurrentScope(d, today));
    const ids = new Set(inScope.filter(d => d.state === 'ready').map(d => d.id));
    const rank = d => ({current: 0, unknown: 1, future: 2, expired: 3}[validity(d, today)]);
    const mine = (hits ?? []).filter(h => ids.has(h.case_file_id)).map(h => ({...h, doc: all.find(d => d.id === h.case_file_id)}))
      .sort((a, b) => rank(a.doc) - rank(b.doc) || String(b.doc.from).localeCompare(String(a.doc.from)) || b.doc.year - a.doc.year || a.seq - b.seq);
    const readable = inScope.filter(d => d.state === 'ready'), unread = inScope.filter(d => d.state !== 'ready');
    const whyNot = mine.length ? '' : !inScope.length ? (all.length ? '범위 안 합의서 없음(지난 판·시행 전만 있음)' : '합의서 없음') : !readable.length ? '읽을 수 있는 합의서 없음' : '찾아봤지만 없음';
    return {org: o, found: mine.length > 0, whyNot, clauses: mine, searched: readable, unread, outOfScope: all.length - inScope.length};
  });
}
// 낱말 칸 → 서버 찾기 낱말(빈칸으로 나눠 6개까지, PostgREST 글자 깨는 문자 제거).
export const findWords = text => String(text ?? '').split(/\s+/).map(w => w.replace(/[%*,()"\\]/g, '')).filter(Boolean).slice(0, 6);
