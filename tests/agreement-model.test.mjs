// AGREEMENT ③: 합의서 모음 화면 계산(app/agreement-model.mjs). 가짜 자료만(가상지부·가상공사).
// 지키는 것: 종류·판 구별·점검표 칸(덮음 규칙)·조항 이름·합치기·나누기(버린 글자 없음)·찾기 결과의 '없음' 가르기,
// 서버 쪽 같은 규칙과 대조(조항 이름 = 나누기 모듈, 종류·판 구별·까닭 글자 = 읽기 함수 SQL, DB check 값 = 화면 값).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as M from '../app/agreement-model.mjs';
import * as S from '../supabase/functions/_shared/agreement-split.mjs';
const sql = p => readFileSync(new URL('../supabase/migrations/' + p, import.meta.url), 'utf8');
const TODAY = '2026-12-24';
const file = (id, o = {}) => ({id, document_id: 'd' + id, file_kind: 'agreement', doc_kind: null, valid_from: null, valid_to: null, text_state: 'ready', text_chars: 100, created_at: '2026-01-01T00:00:00Z',
  app_documents: {title: '문서 ' + id, file_name: id + '.hwp', drive_url: '', file_id: 'g' + id}, ...o});
const cases = [
  {id: 'c25', organization_id: 'oa', year: 2025, kind: 'collective', title: '2025 단체교섭', status: 'concluded', valid_from: '2025-04-01', valid_to: '2027-03-31', app_bargaining_case_files: [file('f25'), {id: 'x', file_kind: 'demand'}]},
  {id: 'c22', organization_id: 'oa', year: 2022, kind: 'collective', title: '2022 단체교섭', status: 'concluded', valid_from: '2022-04-01', valid_to: '2025-03-31', app_bargaining_case_files: [file('f22')]},
  {id: 'w26', organization_id: 'oa', year: 2026, kind: 'wage', title: '2026 임금교섭', status: 'concluded', valid_from: null, valid_to: null, app_bargaining_case_files: []},
  {id: 's25', organization_id: 'ob', year: 2025, kind: 'separate', title: '2025 별도 합의', status: 'concluded', valid_from: null, valid_to: null, app_bargaining_case_files: [file('fs', {doc_kind: 'separate', valid_from: '2025-07-01'})]},
  {id: 'c19', organization_id: 'oc', year: 2024, kind: 'collective', title: '2024 단체교섭', status: 'concluded', valid_from: null, valid_to: null, app_bargaining_case_files: [file('fscan', {text_state: 'scan', text_chars: null})]},
];
const orgs = [{id: 'oa', name: '가상 가 지부'}, {id: 'ob', name: '가상 나 지부'}, {id: 'oc', name: '가상 다 지부'}, {id: 'od', name: '가상 라 지부'}];
const names = new Map(orgs.map(o => [o.id, o.name]));
const docs = () => M.applyCounts(M.shapeDocs(cases, names), [
  ...Array.from({length: 16}, () => ({case_file_id: 'f25', piece_type: 'article', flag: 'ok'})), {case_file_id: 'f25', piece_type: 'article', flag: 'doubt'}, {case_file_id: 'f25', piece_type: 'preamble', flag: 'ok'},
  {case_file_id: 'f22', piece_type: 'article', flag: 'ok'}, {case_file_id: 'fs', piece_type: 'raw', flag: 'unsplit'}]);

test('documents: kind and validity fall back to the case; counts; line text', () => {
  const d = Object.fromEntries(docs().map(x => [x.id, x]));
  assert.deepEqual(Object.keys(d).sort(), ['f22', 'f25', 'fs', 'fscan']);
  assert.deepEqual([d.f25.kind, d.f25.from, d.f25.to, d.f25.articles, d.f25.doubts, d.f25.unsplit], ['collective', '2025-04-01', '2027-03-31', 17, 1, false]);
  assert.deepEqual([d.fs.kind, d.fs.from, d.fs.to, d.fs.unsplit, d.fs.doubts], ['separate', '2025-07-01', '', true, 1]);
  assert.equal(M.docLine(d.f25, TODAY), '2025 단체협약 · 2025.04~2027.03 · 현행 · 17조');
  assert.equal(M.docLine(d.f22, TODAY), '2022 단체협약 · 2022.04~2025.03 · 지난 판 · 1조');
  assert.equal(M.docLine(d.fscan, TODAY), '2024 단체협약 · 기간 모름 · 스캔본');
  assert.equal(M.docLine(d.fs, TODAY), '2025 별도 합의서 · 2025.07~ · 기간 모름 · 못 나눔');
});

test('validity boundaries use the given Seoul day; missing dates are unknown', () => {
  const d = {from: '2025-04-01', to: '2027-03-31'};
  assert.equal(M.validity(d, '2025-03-31'), 'future'); assert.equal(M.validity(d, '2025-04-01'), 'current');
  assert.equal(M.validity(d, '2027-03-31'), 'current'); assert.equal(M.validity(d, '2027-04-01'), 'expired');
  for (const x of [{from: '', to: '2027-03-31'}, {from: '2025-04-01', to: ''}, {}, null]) assert.equal(M.validity(x, TODAY), 'unknown');
  assert.equal(M.inCurrentScope({}, TODAY), true); assert.equal(M.inCurrentScope({from: '2020-01-01', to: '2021-01-01'}, TODAY), false);
});

test('gap table: a year is covered by its own document or by a validity that spans June 30; extra kinds never count as missing', () => {
  const g = M.gridRows(docs(), cases, orgs, 'collective', TODAY);
  assert.deepEqual(g.years, [2022, 2023, 2024, 2025, 2026]);
  const row = id => g.rows.find(r => r.org.id === id).cells.map(c => c.text);
  assert.deepEqual(row('oa'), ['1조', '↳', '↳', '17조', '↳']);
  assert.deepEqual(row('oc'), ['없음', '없음', '스캔본', '없음', '없음']);
  assert.deepEqual(row('od'), ['없음', '없음', '없음', '없음', '없음']);
  assert.equal(g.rows[0].cells[1].docId, 'f22'); assert.equal(g.rows[0].cells[4].docId, 'f25');
  assert.deepEqual(g.counts, {none: 4 + 5 + 5, scan: 1, check: 1});
  const w = M.gridRows(docs(), cases, orgs, 'wage', TODAY);
  assert.deepEqual(w.rows[0].cells.map(c => c.text), ['없음', '없음', '없음', '없음', '파일 없음']);
  const e = M.gridRows(docs(), cases, orgs, 'extra', TODAY);
  assert.deepEqual(e.rows.find(r => r.org.id === 'ob').cells.map(c => c.text), ['', '', '', '못 나눔', '']);
  assert.equal(e.counts.none, 0);
});

test('clause names match the split module; kinds, validity names and reasons match the read functions', () => {
  for (const p of [{piece_type: 'article', article_no: '6', title: '휴일근로수당'}, {piece_type: 'article', article_no: '4의2', title: '연차', in_addendum: false},
    {piece_type: 'article', article_no: '1', title: '시행일', in_addendum: true}, {piece_type: 'item', article_no: '2'}, {piece_type: 'preamble'}, {piece_type: 'sign'}, {piece_type: 'annex'}, {piece_type: 'raw'}]) {
    assert.equal(M.pieceLabel(p), S.pieceLabel(p)); assert.equal(M.pieceCite(p), S.pieceCite(p));
  }
  assert.deepEqual([...M.TOPICS], [...S.TOPICS]); assert.equal(M.BODY_MAX, S.BODY_MAX);
  const db = sql('20261226170000_agreement_clauses.sql');
  const list = name => db.match(new RegExp(`${name}\\s+check \\((?:\\w+ is null or )?\\w+ in \\(([^)]*)\\)`))[1].split(',').map(v => v.trim().replace(/'/g, ''));
  assert.deepEqual(M.DOC_KINDS.map(([k]) => k), list('app_bargaining_case_files_doc_kind_check'));
  assert.deepEqual(Object.keys(M.TEXT_STATES), list('app_bargaining_case_files_text_state_check'));
  let read;
  try { read = sql('20261226180000_agreement_mcp_read.sql'); } catch { return; } // 읽기 도구 갈래가 아직 안 합쳐진 가지에서는 여기까지
  for (const [k, n] of [...M.DOC_KINDS, ['subcontract', '원하청 합의서']]) assert.ok(read.includes(`when '${k}' then '${n}'`), k);
  for (const n of [...Object.values(M.VALID_NAME), ...Object.values(M.TEXT_STATES), '합의서 없음', '읽을 수 있는 합의서 없음', '찾아봤지만 없음', '범위 안 합의서 없음(지난 판·시행 전만 있음)']) assert.ok(read.includes(`'${n}'`), n);
});

const P = [
  {piece_type: 'article', chapter: '제1장', in_addendum: false, article_no: '7', title: '휴가', body: '① 휴가를 준다.\n② 다만 예외가 있다.', topics: ['휴가'], topics_by: 'rule', flag: 'ok', flag_reason: null},
  {piece_type: 'article', chapter: '제1장', in_addendum: false, article_no: '9', title: '징계', body: '징계는 절차에 따른다.\n제10조(해고) 해고는 서면으로 한다.\n② 예고한다.', topics: ['징계'], topics_by: 'rule', flag: 'doubt', flag_reason: '조 번호 건너뜀'},
];
const squeeze = list => list.map(p => (p.piece_type === 'article' ? M.pieceCite(p) : '') + p.body).join('').replace(/\s+/g, '');

test('merge: the heading comes back as text, nothing is lost, the row is marked as edited; too long is refused', () => {
  const out = M.mergeWithPrev(P, 1);
  assert.equal(out.length, 1);
  assert.equal(out[0].body, '① 휴가를 준다.\n② 다만 예외가 있다.\n제9조(징계)\n징계는 절차에 따른다.\n제10조(해고) 해고는 서면으로 한다.\n② 예고한다.');
  assert.deepEqual([out[0].article_no, out[0].flag, out[0].edited_by_user, out[0].topics], ['7', 'ok', true, ['휴가', '징계']]);
  assert.equal(squeeze(out).replace('제7조(휴가)', ''), squeeze(P).replace('제7조(휴가)', ''));
  assert.equal(M.mergeWithPrev(P, 0), null); assert.equal(M.mergeWithPrev(P, 2), null);
  assert.equal(M.mergeWithPrev([{...P[0], body: '가'.repeat(5000)}, {...P[1], body: '나'.repeat(4000)}], 1), null);
});

test('split: from the chosen line; a heading line fills number and title; nothing is lost', () => {
  const out = M.splitPiece(P, 1, 1);
  assert.equal(out.length, 3);
  assert.deepEqual([out[1].article_no, out[1].title, out[1].body, out[1].edited_by_user, out[1].flag], ['9', '징계', '징계는 절차에 따른다.', true, 'ok']);
  assert.deepEqual([out[2].piece_type, out[2].article_no, out[2].title, out[2].body, out[2].edited_by_user, out[2].chapter], ['article', '10', '해고', '해고는 서면으로 한다.\n② 예고한다.', true, '제1장']);
  assert.equal(squeeze(out), squeeze(P));
  const plain = M.splitPiece(P, 0, 1);
  assert.deepEqual([plain[0].body, plain[1].body, plain[1].article_no, plain[1].title], ['① 휴가를 준다.', '② 다만 예외가 있다.', '7', null]);
  for (const bad of [[P, 0, 0], [P, 0, 2], [P, 5, 1]]) assert.equal(M.splitPiece(...bad), null);
  assert.deepEqual(Object.keys(M.piecesForSave(P)[0]).sort(), ['article_no', 'body', 'chapter', 'edited_by_user', 'flag', 'flag_reason', 'in_addendum', 'piece_type', 'title', 'topics', 'topics_by']);
});

test('topics: add and remove, five at most, twenty characters at most', () => {
  assert.deepEqual(M.toggleTopic(['휴가'], '임금'), ['휴가', '임금']); assert.deepEqual(M.toggleTopic(['휴가', '임금'], '휴가'), ['임금']);
  assert.equal(M.toggleTopic(['a', 'b', 'c', 'd', 'e'], 'f'), null); assert.equal(M.toggleTopic([], '가'.repeat(21)), null); assert.equal(M.toggleTopic([], '  '), null);
});

test('find: every organisation answers; not found is split into searched / unreadable / none / out of scope', () => {
  const hits = [{id: 'h1', case_file_id: 'f25', seq: 6}, {id: 'h0', case_file_id: 'f22', seq: 6}];
  const cur = M.findBlocks(docs(), orgs, hits, {scope: 'current', today: TODAY});
  assert.deepEqual(cur.map(b => [b.org.name, b.found, b.whyNot]), [['가상 가 지부', true, ''], ['가상 나 지부', false, '찾아봤지만 없음'], ['가상 다 지부', false, '읽을 수 있는 합의서 없음'], ['가상 라 지부', false, '합의서 없음']]);
  assert.deepEqual(cur[0].clauses.map(c => c.id), ['h1']); assert.equal(cur[0].outOfScope, 1);
  assert.deepEqual(cur[2].unread.map(d => d.id), ['fscan']);
  const all = M.findBlocks(docs(), orgs, hits, {scope: 'all', today: TODAY});
  assert.deepEqual(all[0].clauses.map(c => c.id), ['h1', 'h0']); assert.equal(all[0].outOfScope, 0);
  const future = M.findBlocks(docs(), orgs.slice(0, 1), [], {scope: 'current', today: '2030-01-01'});
  assert.equal(future[0].whyNot, '범위 안 합의서 없음(지난 판·시행 전만 있음)');
  assert.deepEqual(M.findWords('  휴일  수당 (가)*% a b c d e '), ['휴일', '수당', '가', 'a', 'b', 'c']);
});

test('an agreement whose library file is in the trash (hidden by policy) is left out', () => {
  const f = o => ({id: 'f', document_id: 'd', file_kind: 'agreement', text_state: 'ready', ...o});
  const c = files => [{id: 'c', organization_id: 'o', year: 2025, kind: 'wage', app_bargaining_case_files: files}];
  assert.equal(M.shapeDocs(c([f({app_documents: null})])).length, 0);
  assert.equal(M.shapeDocs(c([f({app_documents: {title: '가상'}})])).length, 1);
});
