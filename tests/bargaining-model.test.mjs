import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {KINDS, STATUSES, METHODS, RESULTS, MANDATE_KINDS, SCOPES, FILE_KINDS, approvalRate, turnout, startDay, settleDay, warnings, misorderedDates,
  defaultTitle, lastRound, nextRoundNo, sortCases, datesGist, roundsGist, mandatesGist, validGist, basicGist, fieldProblem, periodProblem, countsProblem, shortDay} from '../app/bargaining-model.mjs';
// BARGAIN(요청 #4399) 계산 한 곳: docs/design/bargaining-cases.md 3절. 가짜 자료만.

const sql = readFileSync(new URL('../supabase/migrations/20261214100000_bargaining_cases.sql', import.meta.url), 'utf8');
const checkList = name => {
  const m = sql.match(new RegExp(`constraint ${name} check \\((?:\\w+ is null or )?\\w+ in \\(([^)]*)\\)`));
  assert.ok(m, name);
  return m[1].split(',').map(s => s.trim().replace(/^'|'$/g, '').replace(/\s+/g, ''));
};

test('화면 값 목록 = DB 검사 값', () => {
  // 구분은 AGREEMENT ①(20261226170000)이 같은 이름 검사로 다시 만들어 '별도 합의'(separate)를 더했다 — 그 파일의 값이 지금 값이다.
  const kinds = readFileSync(new URL('../supabase/migrations/20261226170000_agreement_clauses.sql', import.meta.url), 'utf8')
    .match(/constraint app_bargaining_cases_kind_check\s+check \(kind in \(([^)]*)\)/)[1].split(',').map(v => v.trim().replace(/'/g, ''));
  assert.deepEqual(KINDS.map(([k]) => k), kinds);
  assert.deepEqual(kinds.slice(0, 4), checkList('app_bargaining_cases_kind_check'));
  assert.deepEqual(STATUSES.map(([k]) => k), checkList('app_bargaining_cases_status_check'));
  assert.deepEqual(METHODS.map(([k]) => k), checkList('app_bargaining_ratifications_method_check'));
  assert.deepEqual(RESULTS.map(([k]) => k), checkList('app_bargaining_ratifications_result_check'));
  assert.deepEqual(MANDATE_KINDS.map(([k]) => k), checkList('app_bargaining_mandates_kind_check'));
  assert.deepEqual(SCOPES.map(([k]) => k), checkList('app_bargaining_mandates_scope_check'));
  const files = sql.match(/app_bargaining_case_files_kind_check check \(file_kind in \(([\s\S]*?)\)\)/)[1].split(',').map(s => s.trim().replace(/'/g, ''));
  assert.deepEqual(FILE_KINDS.map(([k]) => k), files);
});

test('찬성률·투표율: 소수 첫째 자리, 투표수·재적이 없거나 0이면 없음', () => {
  assert.equal(approvalRate({voted: 92, yes: 70}), 76.1);
  assert.equal(approvalRate({voted: 3, yes: 2}), 66.7);
  assert.equal(approvalRate({voted: 0, yes: 0}), null);
  assert.equal(approvalRate({voted: null, yes: 3}), null);
  assert.equal(approvalRate({voted: 10, yes: null}), null);
  assert.equal(approvalRate({voted: '10', yes: '5'}), 50);
  assert.equal(turnout({eligible: 120, voted: 92}), 76.7);
  assert.equal(turnout({eligible: 0, voted: 0}), null);
});

test('개시일·타결일', () => {
  assert.equal(startDay({demand_sent_on: '2026-03-02', first_session_on: '2026-04-01'}), '2026-04-01');
  assert.equal(startDay({demand_sent_on: '2026-03-02'}), '2026-03-02');
  assert.equal(startDay({}), '');
  assert.deepEqual(settleDay({tentative_on: '2026-09-18', signed_on: '2026-10-02'}), {day: '2026-10-02', tentative: false});
  assert.deepEqual(settleDay({tentative_on: '2026-09-18'}), {day: '2026-09-18', tentative: true});
  assert.equal(settleDay({}), null);
});

test('경고 ① 조인일 < 체결권 위임장(가장 이른 날짜) · ② 날짜 앞뒤', () => {
  const c = {signed_on: '2026-10-01'};
  assert.deepEqual(warnings(c, [{kind: 'conclude', issued_on: '2026-10-05'}]).map(w => w.key), ['signed-before-mandate']);
  assert.deepEqual(warnings(c, [{kind: 'conclude', issued_on: '2026-09-20'}, {kind: 'conclude', issued_on: '2026-10-05'}]), []);
  assert.deepEqual(warnings(c, [{kind: 'negotiate', issued_on: '2026-10-05'}]), []);
  assert.deepEqual(warnings(c, [{kind: 'conclude', issued_on: null}]), []);
  assert.deepEqual(warnings({}, [{kind: 'conclude', issued_on: '2026-10-05'}]), []);
  assert.match(warnings(c, [{kind: 'conclude', issued_on: '2026-10-05'}])[0].text, /10\.1.*10\.5/);
  const bad = {demand_sent_on: '2026-05-01', first_session_on: '2026-04-01', signed_on: '2026-12-01'};
  assert.deepEqual([...misorderedDates(bad)].sort(), ['demand_sent_on', 'first_session_on']);
  assert.deepEqual(warnings(bad).map(w => w.key), ['date-order']);
  assert.match(warnings(bad)[0].text, /요구안 전달 · 1차 본교섭/);
  assert.equal(misorderedDates({demand_sent_on: '2026-03-01', signed_on: '2026-03-01'}).size, 0);
});

test('제목 기본값·차수·정렬·요지', () => {
  assert.equal(defaultTitle(2026, 'wage'), '2026 임금교섭');
  assert.equal(defaultTitle(2027, 'collective'), '2027 단체교섭');
  assert.equal(lastRound([{round: 2}, {round: 1}]).round, 2);
  assert.equal(nextRoundNo([]), 1);
  assert.equal(nextRoundNo([{round: 1}, {round: 3}]), 4);
  assert.equal(nextRoundNo([{round: 20}]), 20);
  assert.deepEqual(sortCases([{id: 'a', year: 2025}, {id: 'b', year: 2026, created_at: '1'}, {id: 'c', year: 2026, created_at: '2'}]).map(c => c.id), ['c', 'b', 'a']);
  assert.equal(shortDay('2026-03-02'), '3.2');
  assert.equal(datesGist({demand_sent_on: '2026-03-12', first_session_on: '2026-04-02', tentative_on: '2026-09-18', signed_on: '2026-10-02'}), '1차 본교섭 4.2 · 잠정합의 9.18 · 조인 10.2');
  assert.equal(datesGist({}), '없음');
  assert.equal(roundsGist([{round: 1, voted: 90, yes: 40, result: 'failed'}, {round: 2, voted: 92, yes: 70, result: 'passed'}]), '2차 · 찬성 76.1% · 가결');
  assert.equal(roundsGist([]), '없음');
  assert.equal(mandatesGist([{kind: 'negotiate', issued_on: '2026-03-02'}, {kind: 'conclude', issued_on: '2026-09-20', sort_order: 0}, {kind: 'conclude', issued_on: '2026-10-01', sort_order: 1}]), '교섭권 3.2 · 체결권 9.20 외 1');
  assert.equal(mandatesGist([]), '교섭권 없음 · 체결권 없음');
  assert.equal(validGist({valid_from: '2026-01-01', valid_to: '2027-12-31'}), '2026.1.1~2027.12.31');
  assert.equal(validGist({}), '없음');
  assert.equal(basicGist({year: 2026, kind: 'wage', counterpart: '가상공사'}), '2026 · 임협 · 가상공사');
});

test('칸 검사 = 서버 한도', () => {
  assert.equal(fieldProblem('title', ''), '제목을 적어 주세요.');
  assert.equal(fieldProblem('title', '가'.repeat(60)), '');
  assert.notEqual(fieldProblem('title', '가'.repeat(61)), '');
  assert.notEqual(fieldProblem('year', '1999'), '');
  assert.equal(fieldProblem('year', '2026'), '');
  assert.notEqual(fieldProblem('demand_summary', '가'.repeat(1001)), '');
  assert.equal(periodProblem('2026-02-01', '2026-01-01'), '시작일이 끝보다 늦어요.');
  assert.equal(periodProblem('2026-01-01', ''), '');
  assert.equal(countsProblem({eligible: 10, voted: 11}), '투표수가 재적보다 많아요.');
  assert.equal(countsProblem({voted: 10, yes: 11}), '찬성수가 투표수보다 많아요.');
  assert.equal(countsProblem({eligible: -1}), '숫자는 0 이상 정수예요.');
  assert.equal(countsProblem({eligible: 10, voted: 9, yes: 5}), '');
});

test('BARGAIN ③ 파일 칸: 요지·교섭 건 폴더 이름(업무 자료 폴더 규칙 1~40자·제어 문자 없음)·연결된 자료', async () => {
  const {filesGist, caseFolderName, linkedDocIds, sortFiles, FOLDER_NAME_LIMIT} = await import('../app/bargaining-model.mjs');
  assert.equal(filesGist([]), '없음');
  assert.equal(filesGist([{file_kind: 'agreement'}, {file_kind: 'demand'}, {file_kind: 'agreement'}]), '3개 · 요구안, 합의서');
  assert.equal(caseFolderName({title: '  2026 임금교섭 '}), '2026 임금교섭');
  assert.equal(caseFolderName({title: '', year: 2026, kind: 'collective'}), '2026 단체교섭');
  const long = caseFolderName({title: '가\n나\t' + '다'.repeat(60)});
  assert.ok([...long].length <= FOLDER_NAME_LIMIT && !/[\u0000-\u001f]/.test(long) && long === long.trim());
  assert.deepEqual([...linkedDocIds([{document_id: 'a'}, {document_id: 'b'}])], ['a', 'b']);
  assert.deepEqual(sortFiles([{id: 'y', sort_order: 1}, {id: 'x', sort_order: 0}]).map(f => f.id), ['x', 'y']);
});

test('BARGAIN ④ 단협 만료: 6개월 경계(서울 날짜 글자)·지남·여러 단협 중 가장 늦은 것·단협·체결만', async () => {
  const {addMonths, expiryOf, expiriesByOrg} = await import('../app/bargaining-model.mjs');
  assert.equal(addMonths('2026-08-31', 6), '2027-02-28');
  assert.equal(addMonths('2026-12-16', 6), '2027-06-16');
  assert.equal(addMonths('2027-11-30', 3), '2028-02-29');
  const c = (valid_to, f = {}) => ({kind: 'collective', status: 'concluded', valid_to, ...f});
  const today = '2026-12-16';
  assert.deepEqual(expiryOf([c('2026-12-16')], today), {kind: 'soon', day: '2026-12-16'});
  assert.deepEqual(expiryOf([c('2027-06-16')], today), {kind: 'soon', day: '2027-06-16'});
  assert.equal(expiryOf([c('2027-06-17')], today), null);
  assert.deepEqual(expiryOf([c('2026-12-15')], today), {kind: 'expired', day: '2026-12-15'});
  // 새 단협이 체결되면 옛 만료 표시는 사라진다(가장 늦은 만료 하나).
  assert.equal(expiryOf([c('2026-12-15'), c('2028-12-31')], today), null);
  assert.equal(expiryOf([c('2027-01-31', {kind: 'wage'}), c('2027-01-31', {status: 'tentative'}), c('2027-01-31', {deleted_at: 'x'}), c(null)], today), null);
  const by = expiriesByOrg([{organization_id: 'a', ...c('2027-01-31')}, {organization_id: 'b', ...c('2029-01-01')}], today);
  assert.deepEqual([...by.keys()], ['a']);
});
