// BIZ-기록하나로 B-3(설계 docs/design/record-one.md 2-4·2-7·3-1): 사업요약 창 순수 규칙 — 이어 쓰기·처음 채우기·이번 주 기록 n·저장 길.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as M from '../app/business-now-model.mjs';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const S1 = 'aaaaaaaa-0000-4000-8000-000000000001', S2 = 'aaaaaaaa-0000-4000-8000-000000000002';
const row = (id, space, week, body, owner = '') => ({id, space_id: space, week_start: week, body, owner_text: owner});

test('이어 쓰기: 지난주 글이 이번 주에 보이고, 이번 주에 고치면 이번 주 행만 생긴다(지난주 행은 그대로)', () => {
  const rows = [row('r1', S1, '2026-11-09', '지난주 상황', '가 담당')];
  // 지난주 글이 이번 주·다음 주에도 이어 보인다.
  assert.deepEqual(M.nowView(rows, S1, '2026-11-16'), {body: '지난주 상황', owner: '가 담당', from: '2026-11-09', carried: true});
  assert.deepEqual(M.nowView(rows, S1, '2026-11-09'), {body: '지난주 상황', owner: '가 담당', from: '2026-11-09', carried: false});
  // 그 앞 주에는 없다.
  assert.equal(M.nowView(rows, S1, '2026-11-02').body, '');
  assert.equal(M.nowView(rows, S2, '2026-11-16').body, '');
  // 이번 주에 고치면 이번 주 새 행(담당은 앞 행에서 복사 — 행은 통째로 이김).
  const p = M.nextNow(rows, {spaceId: S1, week: '2026-11-16'}, {body: '이번 주 상황'});
  assert.deepEqual(p, {op: 'insert', row: {space_id: S1, week_start: '2026-11-16', body: '이번 주 상황', owner_text: '가 담당'}});
  const after = [...rows, {id: 'r2', ...p.row}];
  assert.equal(M.nowView(after, S1, '2026-11-09').body, '지난주 상황'); // 지난주 표는 그때 글 그대로
  assert.equal(M.nowView(after, S1, '2026-11-16').body, '이번 주 상황');
  assert.equal(M.nowView(after, S1, '2026-11-23').body, '이번 주 상황'); // 다음 주로 이어짐
  // 같은 주를 다시 고치면 그 행만 고친다(바뀐 칸만).
  assert.deepEqual(M.nextNow(after, {spaceId: S1, week: '2026-11-16'}, {owner_text: '나 담당'}), {op: 'update', id: 'r2', row: {owner_text: '나 담당'}});
  // 같은 값이면 아무것도 안 한다.
  assert.deepEqual(M.nextNow(after, {spaceId: S1, week: '2026-11-16'}, {body: '이번 주 상황'}), {op: 'none'});
  // 행이 없던 사업은 새 행(빈 지금 상황).
  assert.deepEqual(M.nextNow(rows, {spaceId: S2, week: '2026-11-16'}, {owner_text: '다'}), {op: 'insert', row: {space_id: S2, week_start: '2026-11-16', body: '', owner_text: '다'}});
  // 행이 그 주보다 나중 주에만 있으면 그 주에는 보이지 않는다.
  assert.equal(M.nowView([row('r9', S1, '2026-11-30', '먼 뒤')], S1, '2026-11-16').body, '');
});

test('글 검사: 지금 상황 1000자·줄바꿈 허용·제어문자 정리, 담당 한 줄 100자', () => {
  assert.deepEqual(M.checkNowBody('  첫 줄 \r\n\t둘째\u0007 줄\n\n'), {ok: true, value: '첫 줄\n둘째 줄'});
  assert.deepEqual(M.checkNowBody(''), {ok: true, value: ''}); // 빈 칸 = '—'
  // V91-BR2(이슈 3763): 사이 빈 줄·굵게 표기는 그대로, 맨 앞·맨 뒤 빈 줄은 뺀다. 묶음 칸(gapEnd)은 맨 뒤 빈 줄 하나를 남긴다.
  assert.deepEqual(M.checkNowBody('\n**가 묶음**\n- 하나\n\n**나 묶음**\n- 둘\n\n'), {ok: true, value: '**가 묶음**\n- 하나\n\n**나 묶음**\n- 둘'});
  assert.deepEqual(M.checkNowBody('- 하나\n\n\n', {gapEnd: true}), {ok: true, value: '- 하나\n'});
  assert.deepEqual(M.checkNowBody('\n\n', {gapEnd: true}), {ok: true, value: ''});
  assert.equal(M.checkNowBody('가'.repeat(1000)).ok, true);
  assert.deepEqual(M.checkNowBody('가'.repeat(1001)), {ok: false, field: 'body', max: 1000});
  assert.deepEqual(M.checkOwner(' 가\n나 '), {ok: true, value: '가 나'});
  assert.equal(M.checkOwner('가'.repeat(101)).ok, false);
});

test('처음 한 번 채우기: 지금 상황 행이 하나도 없는 사업만, 전환 주 행으로(사람이 쓴 사업은 건너뜀)', () => {
  const spaces = [{id: S1, area: '가 사업', task: '하나'}, {id: S2, area: '가 사업', task: '둘'}, {id: S2, area: '가 사업', task: '둘'}];
  const rows = [row('r1', S1, '2026-11-23', '사용자가 쓴 글')]; // 다른 주라도 행이 있으면 사람이 쓴 것
  const cells = {'하나': {lines: ['- 덮으면 안 됨'], owner: 'x'}, '둘': {lines: ['- 지난주 첫 줄', '', '- 둘째 줄'], owner: ' 다 담당 '}};
  const list = M.fillRows({spaces, rows, cellOf: s => cells[s.task]});
  assert.deepEqual(list, [{space_id: S2, week_start: M.RECORD_ONE_FROM, body: '- 지난주 첫 줄\n- 둘째 줄', owner_text: '다 담당'}]);
  // 둘 다 없으면 '—'(빈 글) 행.
  assert.deepEqual(M.fillRows({spaces: [spaces[1]], rows: [], cellOf: () => null}), [{space_id: S2, week_start: M.RECORD_ONE_FROM, body: '', owner_text: ''}]);
  // 1000자를 넘으면 줄 단위로 자른다(첫 줄이 넘치면 그 줄만 자름).
  assert.equal(M.bodyFromLines(['가'.repeat(600), '나'.repeat(600)]), '가'.repeat(600));
  assert.equal([...M.bodyFromLines(['가'.repeat(1200)])].length, 1000);
  assert.equal(M.RECORD_ONE_FROM, '2026-11-09'); // 조직보고 창과 같은 전환 주
});

test('이번 주 기록 n: 그 주(월~일)에 걸친 사업 기록만, 3단 사안은 그 세부 과제 줄로', () => {
  const tree = [{project: {id: 'A'}, depth: 0}, {project: {id: 'T1'}, depth: 1}, {project: {id: 'I1'}, depth: 2}, {project: {id: 'T2'}, depth: 1}, {project: {id: 'B'}, depth: 0}];
  const map = M.rowSpaceMap(tree);
  assert.equal(map.get('I1'), 'T1');
  assert.equal(map.get('A'), 'A');
  const rec = (id, space, day, body, end = null) => M.bizRecordItem({id, space_id: space, day, end_day: end, body, source_kind: 'user'});
  const items = [rec('1', 'T1', '2026-11-16', '월요일 일'), rec('2', 'I1', '2026-11-22', '일요일 사안 일'), rec('3', 'T1', '2026-11-15', '지난주 일'),
    rec('4', 'T2', '2026-11-02', '긴 기간', '2026-11-18'), rec('5', 'T2', '2026-11-23', '다음 주 일'), rec('6', 'B', '2026-11-20', '  ')];
  assert.equal(items[5], null); // 빈 글은 버림
  const got = M.weekRecords(items.filter(Boolean), '2026-11-16', map);
  assert.deepEqual(got.get('T1').map(x => x.key), ['1', '2']);
  assert.deepEqual(got.get('T2').map(x => x.key), ['4']); // 그 주에 걸친 기간 기록
  assert.equal(M.recordLine(got.get('T2')[0]), '- 11.2.~11.18. 긴 기간');
  assert.deepEqual(M.recordReadRange('2026-11-16'), {from: '2026-08-18', to: '2026-11-22'});
});

test('사업 기록 한 줄 글: 한 줄로, 300자 넘으면 줄임(DB 검사와 같은 길이)', () => {
  assert.equal(M.recordBody(' 가\n나\t다 '), '가 나 다');
  const long = M.recordBody('가'.repeat(400));
  assert.equal([...long].length, 300);
  assert.ok(long.endsWith('…'));
  assert.equal(M.recordDay('2026-11-16'), '2026-11-16');
  assert.equal(M.recordDay('11/16'), null);
});

test('구조: 사업요약 칸은 지금 상황 표·사업 기록 표만 쓰고, 업데이트·소식 [사업]은 사업 기록으로, 기기 저장 없음', () => {
  const data = read('app/business-now-data.js'), table = read('app/weekly-summary-table.js'), upd = read('app/update-places.js'), forget = read('app/forget-list.js');
  for (const f of [data, table, read('app/business-now-model.mjs')]) for (const word of ['local', 'session'].map(k => k + 'Storage').concat(['indexed' + 'DB'])) assert.ok(!f.includes(word), word);
  // 쓰는 칸은 표가 허락한 것만(넣기 workspace_id·space_id·week_start·body·owner_text / 고치기 body·owner_text).
  assert.match(data, /const NOW = '\/rest\/v1\/app_business_now';/);
  assert.match(data, /body: \{workspace_id: workspaceId, \.\.\.p\.row\}/);
  assert.match(data, /resolution=ignore-duplicates/); // 처음 채우기는 먼저 들어간 행을 덮지 않음
  assert.doesNotMatch(data, /'progress'/); // 옮긴 줄(progress)은 SQL만
  // 전환 주 앞 주는 옛 임시저장 읽기만, 전환 주부터 지금 상황.
  assert.match(table, /const fresh=isWeek\(from,to\)&&!kit\.NM\.isOldWeek\(from\);/);
  // WEEKLY-화면정돈 ②: 묶음 칸(사업영역 자기 칸 + 세부 과제 칸)은 칸 전체 글상자 저장(saveAreaCell), 그 밖은 칸 하나(saveNowEdit) — 둘 다 지금 상황 표만.
  assert.match(table, /if\(state\.now\)return ed\.kind==='progress'&&state\.groupRefs\?\.get\(ed\.row\)\?saveAreaCell\(ed,field\):saveNowEdit\(ed,field,ref\);/);
  // 업데이트 [사업]: 확정 연결이 된 뒤 같은 저장에서 사업 기록 한 줄(source_kind update, 원래 메모 id).
  assert.match(upd, /if \(!linkError\) await addBusinessRecord\(note, list, text, rt\);/);
  assert.match(upd, /source_kind:'update', source_id:note\.id/);
  // FORGET-참고함(2026-11-29 사용자 결정 "조직 사업 삭제 잘 안 씀"): 잊지 말기 줄의 [사업]은 없앴다 — 잊지 말기는 사업 기록을 쓰지 않는다.
  assert.doesNotMatch(forget, /saveBusinessRecord|business-now-data/);
  // 주 경계·전환 주는 조직보고 창 규칙 하나(새로 계산하지 않음).
  assert.match(read('app/business-now-model.mjs'), /from '\.\/record-window-model\.mjs'/);
});

test('이번 주 기록 보이는 방식(12/5 결정): 기록 없음 → none, 진행 글 비었음 → inline(칸에 바로), 글 있음 → fold(접힘)', () => {
  assert.equal(M.recsMode('', 0), 'none');
  assert.equal(M.recsMode('글', 0), 'none');
  assert.equal(M.recsMode('', 2), 'inline');
  assert.equal(M.recsMode('  \n ', 1), 'inline'); // 공백만 있어도 빈 칸
  assert.equal(M.recsMode(undefined, 1), 'inline');
  assert.equal(M.recsMode('합성 글', 1), 'fold');
});
// V93-BR6(12/9 사용자 결정이 12/5 '복사하지 않음'을 바꿈): 기록은 칸 글로 한 번 덧붙는다 — 그 길은 모델 seedChange 한 곳뿐이고(tests/business-now-auto-lines.test.mjs),
// 표 부품이 기록 줄을 진행 글에 직접 이어 쓰지 않는다.
test('표 부품은 보이는 방식을 recsMode 한 곳에서만 정하고, 기록을 진행 글로 직접 이어 쓰지 않는다(덧붙이기는 seedChange 한 곳)', () => {
  const src = read('app/weekly-summary-table.js');
  assert.match(src, /NM\.recsMode\(/);
  assert.match(src, /NM\.seedChange\(/);
  assert.doesNotMatch(src, /body:\s*recs|writeNow\([^)]*recLine/);
});
