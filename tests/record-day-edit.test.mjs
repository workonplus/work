// ORG-기록날짜고치기(요청함 11/10, 시안 docs/design/mockups/org-record-day-edit.html): 조직 기록 날짜 수정 규칙 — [하루|기간|없음].
// 이름·글은 모두 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as M from '../app/record-window-model.mjs';
import {dayCell} from '../app/org-record-rows.mjs';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ORG = 'aaaaaaaa-0000-4000-8000-000000000001';
const row = (x = {}) => ({id: 'u1', organization_id: ORG, raw_text: '합성 3차 간담회', occurred_at: '2026-11-10T15:30:00+09:00', created_at: '2026-11-10T06:31:00Z', ...x});

test('날짜 칸 처음 값: 하루·기간·없음', () => {
  assert.deepEqual(M.dayDraft(M.recordItem(row())), {mode: 'day', day: '2026-11-10', end_day: ''});
  assert.deepEqual(M.dayDraft(M.recordItem(row({end_day: '2026-11-12'}))), {mode: 'range', day: '2026-11-10', end_day: '2026-11-12'});
  assert.equal(M.dayDraft(M.recordItem(row({day_none: true}))).mode, 'none');
});

test('하루로 바꾸면 서울 시각은 그대로 날짜만(11.10 → 11.11), 끝나는 날 없음', () => {
  const it = M.recordItem(row());
  const v = M.checkDayEdit(it, {mode: 'day', day: '2026-11-11'});
  assert.deepEqual(v, {ok: true, value: {occurred_at: '2026-11-11T15:30:00+09:00', end_day: null, day_none: false}});
  // 같은 날 그대로면 바꿀 것 없음
  assert.deepEqual(M.checkDayEdit(it, {mode: 'day', day: '2026-11-10'}), {ok: true, value: null});
  assert.deepEqual(M.checkDayEdit(it, {mode: 'day', day: ''}), {ok: false, field: 'day'});
});

test('기간: 시작일 ~ 끝나는 날(같은 날이면 하루), 끝이 앞서면 거절', () => {
  const it = M.recordItem(row());
  assert.deepEqual(M.checkDayEdit(it, {mode: 'range', day: '2026-11-01', end_day: '2026-11-03'}).value, {occurred_at: '2026-11-01T15:30:00+09:00', end_day: '2026-11-03', day_none: false});
  assert.equal(M.checkDayEdit(it, {mode: 'range', day: '2026-11-03', end_day: '2026-11-03'}).value.end_day, null);
  assert.deepEqual(M.checkDayEdit(it, {mode: 'range', day: '2026-11-03', end_day: '2026-11-01'}), {ok: false, field: 'end_day'});
  assert.deepEqual(M.checkDayEdit(it, {mode: 'range', day: '2026-11-03', end_day: ''}), {ok: false, field: 'end_day'});
});

test('없음: 쓴 날(created_at 서울 날짜)에 두고 day_none, 줄에는 "-"만', () => {
  const it = M.recordItem(row({occurred_at: '2026-11-20T12:00:00+09:00'}));
  const v = M.checkDayEdit(it, {mode: 'none'});
  assert.deepEqual(v.value, {occurred_at: '2026-11-10T12:00:00+09:00', end_day: null, day_none: true});
  const none = M.recordItem(row({day_none: true, end_day: null}));
  assert.equal(none.none, true);
  assert.equal(M.lineDay(none), '');
  assert.equal(M.lineText(none), '- 합성 3차 간담회');
  assert.equal(dayCell({...row(), day_none: true}), '-');
  // 이미 없음이면 바꿀 것 없음
  assert.deepEqual(M.checkDayEdit(none, {mode: 'none'}), {ok: true, value: null});
  // 없음 → 하루로 되돌리기
  assert.equal(M.checkDayEdit(none, {mode: 'day', day: '2026-11-10'}).value.day_none, false);
  // 확정 사진에는 날짜 없이
  assert.equal(M.snapshotRow({org: ORG, lines: [none]}).lines[0].day, null);
});

test('서버에 day_none 칸이 아직 없으면(DB 적용 전) 없음은 거절, day_none은 보내지 않음', () => {
  const it = M.recordItem(row());
  assert.deepEqual(M.checkDayEdit(it, {mode: 'none'}, {noneOn: false}), {ok: false, field: 'mode'});
  assert.deepEqual(M.checkDayEdit(it, {mode: 'day', day: '2026-11-11'}, {noneOn: false}).value, {occurred_at: '2026-11-11T15:30:00+09:00', end_day: null});
});

test('날짜를 바꿔도 보고용 표시는 줄 열쇠(기록 id)에 붙어 그대로, 창 밖으로 가면 그 주에서 빠짐', () => {
  const W = '2026-11-09';
  const marks = [{id: 'm', week_start: W, section: 'org', ref_kind: 'org_update', ref_key: 'u1', report_body: '합성 보고용 글', choice: null, detail: null}];
  const moved = M.recordItem(row({occurred_at: '2026-11-11T15:30:00+09:00'}));
  const line = M.orgCell({org: ORG, week: W, records: [moved], marks}).shown[0];
  assert.equal(line.day, '2026-11-11');
  assert.equal(line.text, '합성 보고용 글');
  const far = M.recordItem(row({occurred_at: '2026-12-20T15:30:00+09:00'}));
  assert.equal(M.orgCell({org: ORG, week: W, records: [far], marks}).shown.length, 0);
});

test('화면 연결: 표 줄 ⋯·날짜 누름, 조직 상세 ⋯ [수정] 칸 안 날짜(RECORD-기록하나로), 같은 칸 모양 하나', () => {
  const view = read('app/record-window-view.js'), wd = read('app/workplace-detail.js'), de = read('app/record-day-edit.js');
  // RECORD-수정한상자(사용자 결정 2026-11-29): 줄 ⋯ [날짜 수정]은 없고 [수정] 상자 안에 날짜(dayFormHtml bare), 날짜 누름도 같은 상자
  assert.doesNotMatch(view, /text: '날짜 수정'/);
  assert.match(view, /text: '수정', data: \{rwEdit: l\.id\}/);
  assert.match(view, /DE\.dayFormHtml\(d, \{prefix: 'rw', id: `\$\{l\.id\}:day`.*bare: true\}\)/);
  assert.match(view, /if \(d\.rwDay\) \{ if \(dated\(l\)\) openEdit\(hit\.org, l, 'day'\)/);
  assert.match(view, /data-rw-day="/);
  assert.match(view, /DE\.dayFormHtml\(/);
  assert.doesNotMatch(wd, /'날짜 수정'|openDayEditor|wdUpDay\(/);
  assert.match(wd, /mountDayField\(\{host:form\.querySelector\('\[data-wd-up-day\]'\)/);
  assert.match(de, /export function mountDayField/);assert.match(de, /bare: true/);
  assert.match(de, /export function dayFormHtml/);
  // 쓰기는 그 조직의 그 기록 한 행(owner RLS 길)만, 글(raw_text)은 보내지 않는다
  assert.match(de, /app_suborganization_updates\?id=eq\.\$\{enc\(id\)\}&organization_id=eq\.\$\{enc\(org\)\}/);
  assert.doesNotMatch(read('app/record-window-model.mjs').match(/export function checkDayEdit[\s\S]*?\n}\n/)[0], /raw_text/);
});

// ORG-뺀줄지난줄메뉴(요청함 11/10 23:51): 뺀 줄·지난 기록 줄은 큰 단추 대신 줄 ⋯, 모든 조직 기록 줄 ⋯에 [기록 삭제] — 조직 창과 같은 서버 길 하나.
// TRASH-조직기록 ②(이슈 #3636): 그 길은 휴지통으로 옮기는 길이다 — 같은 owner RLS DELETE(서버 삭제 가로채기가 휴지통 표시로 바꿈) + 휴지통 목록으로 확인 + 되돌리기 알림.
test('조직 한 줄 삭제 서버 길 하나: 조직 창 wdDelRow와 조직보고 창 [기록 삭제]가 org-row-delete.js(휴지통으로)를 같이 쓴다', async () => {
  const {orgRowDeletePath, ORG_ROW_TABLE} = await import('../app/org-row-delete.js');
  assert.equal(orgRowDeletePath('app_suborganization_updates', 'u 1', ORG), `/rest/v1/app_suborganization_updates?id=eq.u%201&organization_id=eq.${ORG}`);
  assert.deepEqual({...ORG_ROW_TABLE}, {update: 'app_suborganization_updates', memo: 'app_suborganization_status_items', timeline: 'app_suborganization_timeline'});
  const del = read('app/org-row-delete.js');
  assert.match(del, /import \{deleteToTrash\} from '\.\/trash-actions\.js'/);
  assert.match(del, /kind: 'org_record'/);
  assert.match(del, /method: 'DELETE', prefer: 'return=minimal'/);
  assert.match(del, /ask: async \(\) => true/, '되돌리기 알림이 있으므로 묻지 않는다(K1)');
  const wd = read('app/workplace-detail.js'), view = read('app/record-window-view.js');
  assert.match(wd, /import \{deleteOrgRowToTrash\} from '\.\/org-row-delete\.js'/);
  assert.match(wd, /r=await deleteOrgRowToTrash\(\{kind,id,orgId,rt:wdRecordRt/);
  for (const k of ['update', 'memo', 'timeline']) assert.match(wd, new RegExp(`wdDelRow\\('${k}',id,btn[,)]`), k);
  assert.doesNotMatch(wd, /app_suborganization_timeline\?id=eq\.\$\{id\}`,\{method:'DELETE'/, '타임라인도 따로 DELETE 길을 갖지 않음');
  assert.match(view, /import \{deleteOrgRowToTrash\} from '\.\/org-row-delete\.js'/);
  assert.match(view, /deleteOrgRowToTrash\(\{kind: 'update', id: l\.key, orgId: org, rt: ctl\.rt/);
  assert.doesNotMatch(view, /\$\{UPD\}\?id=eq/, '조직보고 창이 조직 기록 삭제 주소를 따로 만들지 않음');
});
test('뺀 줄·지난 기록 줄 = 줄 ⋯ 맨 위 [되돌리기]/[넣기](큰 단추 없음), 모든 조직 기록 줄 ⋯ 맨 아래 [기록 삭제], 일정 줄은 삭제 없이 [일정 열기]', () => {
  const view = read('app/record-window-view.js'), biz = read('app/biz-detail-window.js');
  assert.doesNotMatch(view, /<button[^>]*data-rw-(in|back)=/, '조직보고 창에 큰 [넣기]·[되돌리기] 단추가 없음');
  assert.doesNotMatch(biz, /<button[^>]*data-bd-back=/, '사업 보고 상세 창에 큰 [되돌리기] 단추가 없음');
  assert.match(view, /where === 'folded'\) items\.push\(\{text: '넣기', data: \{rwIn: l\.id\}/);
  assert.match(view, /where === 'out'\) items\.push\(\{text: '되돌리기', data: \{rwBack: l\.id\}/);
  assert.match(biz, /where === 'out'\) items\.push\(\{text: '되돌리기', data: \{bdBack: l\.id\}/);
  assert.match(view, /if \(l\.kind === 'org_update'\) items\.push\(\{text: '기록 삭제', data: \{rwDel: l\.id\}, danger: true/);
  // [기록 삭제]는 일정 줄 가지(else 앞)에 없고, 일정 줄 가지에는 [일정 열기]가 있다
  const ev = view.match(/if \(l\.kind === 'event'\) \{[^\n]*\}/)[0];
  assert.match(ev, /일정 열기/);
  assert.doesNotMatch(ev, /기록 삭제/);
  // TRASH-조직기록 ②: 묻지 않고 휴지통으로(되돌리기 알림, K1). 다른 화면은 'kptu:org-records-changed'로 다시 읽는다.
  assert.doesNotMatch(view, /askConfirm/);
  assert.match(view, /window\.addEventListener\('kptu:org-records-changed', quiet\)/);
});

// ORG-빠진일2차 3번(S59-3, 사용자 결정 11/11 '가'): 사업 보고 상세 창 줄 ⋯ — 사업 기록 줄만 [삭제], 사업 보고 줄은 [보고 열기]만.
// TRASH-사업기록 ②(이슈 #3636): [삭제]는 묻지 않고 휴지통으로(되돌리기 알림, K1). 서버 길은 project-record-delete.js 한 곳(기존 owner RLS DELETE를 서버 트리거가 휴지통 표시로).
test('사업 보고 상세 창: 사업 기록 줄 ⋯ 맨 아래에만 [삭제](묻지 않고 휴지통으로), 사업 보고 줄은 [보고 열기]·삭제 없음, 서버 길은 한 곳', () => {
  const biz = read('app/biz-detail-window.js'), data = read('app/business-now-data.js'), del = read('app/project-record-delete.js');
  // 메뉴: 사업 보고 줄은 [보고 열기], 사업 기록 줄은 [기록 열기] + [삭제]. [삭제]는 사업 기록 가지에만 있다.
  assert.match(biz, /const openText = l\.kind === 'meeting' \? '보고 열기' : '기록 열기';/);
  assert.match(biz, /if \(l\.kind === 'biz_record'\) items\.push\(\{text: '삭제', data: \{bdDel: l\.id\}, danger: true/);
  assert.equal((biz.match(/text: '삭제'/g) || []).length, 1, '[삭제] 항목은 한 군데');
  // 삭제 길: 묻지 않고(askConfirm 없음), 사업 기록 줄만, project-record-delete.js 한 곳(화면이 따로 DELETE 주소를 만들지 않음).
  assert.doesNotMatch(biz, /askConfirm/);
  assert.match(biz, /import \{deleteProjectRecordToTrash\} from '\.\/project-record-delete\.js'/);
  assert.match(biz, /if \(l\.kind !== 'biz_record' \|\| ctl\.busy \|\| ctl\.editing \|\| !findLine\(l\.id\)\) return;/);
  assert.match(biz, /deleteProjectRecordToTrash\(\{table: 'record', id: l\.key, scopeId: wsOf\(\), rt, anchor/);
  assert.doesNotMatch(biz, /method: 'DELETE'[^\n]*app_business_records|app_business_records[^\n]*method: 'DELETE'/, '화면이 사업 기록 DELETE 주소를 따로 만들지 않음');
  assert.doesNotMatch(data, /deleteBusinessRecord/, '옛 바로 지우기 길은 없다');
  assert.match(del, /record: 'app_business_records', progress: 'app_project_progress_updates', workstream: 'app_project_workstreams'/);
  assert.match(del, /\$\{table === 'record' \? 'workspace_id' : 'project_id'\}=eq\.\$\{enc\(scopeId\)\}/, '그 작업공간·그 사업영역으로 묶음');
  assert.match(del, /deleteToTrash\(\{kind: 'project_record', id, detail: \{table\}, rt, notify, closeBefore, anchor,\s+ask: async \(\) => true,/);
  assert.match(del, /method: 'DELETE', prefer: 'return=minimal'/);
  // 서버: 소유자 DELETE 권한·정책 그대로, 삭제 가로채기 트리거가 휴지통으로 바꾼다.
  const sql = read('supabase/migrations/20261109110000_record_one_biz.sql');
  assert.match(sql, /grant select, delete on table public\.app_business_records to authenticated;/);
  assert.match(read('supabase/migrations/20261212003000_project_record_trash_db.sql'), /create trigger app_business_records_a_trash_before_delete\nbefore delete on public\.app_business_records/);
});

// ORG-기록입력날짜(요청함 11/14): 새 기록도 수정 칸과 같은 [하루|기간|없음]으로 저장 전에 날짜를 고른다.
test('새 기록 날짜: 하루·기간·없음 → 서버 칸(occurred_at 서울 정오·end_day·day_none)', () => {
  assert.deepEqual(M.checkNewDay({mode: 'day', day: '2026-11-10', end_day: '2026-11-12'}), {ok: true, value: {day: '2026-11-10', end_day: null}});
  assert.deepEqual(M.checkNewDay({mode: 'range', day: '2026-11-10', end_day: '2026-11-12'}).value, {day: '2026-11-10', end_day: '2026-11-12'});
  assert.deepEqual(M.checkNewDay({mode: 'range', day: '2026-11-10', end_day: ''}), {ok: false, field: 'end_day'});
  assert.deepEqual(M.checkNewDay({mode: 'none'}, {noneOn: true, today: '2026-11-14'}).value, {day: '2026-11-14', end_day: null, none: true});
  assert.deepEqual(M.checkNewDay({mode: 'none'}, {noneOn: false, today: '2026-11-14'}), {ok: false, field: 'mode'});
  assert.deepEqual(M.newRecordFields({day: '2026-11-10', end_day: null}), {occurred_at: '2026-11-10T12:00:00+09:00', end_day: null});
  assert.deepEqual(M.newRecordFields({day: '2026-11-14', end_day: null, none: true}), {occurred_at: '2026-11-14T12:00:00+09:00', end_day: null, day_none: true});
  assert.deepEqual(M.checkRecord({mode: 'day', day: '2026-11-10', body: ' 가 '}).value, {day: '2026-11-10', end_day: null, body: '가'});
});

test('새 기록 날짜 칩 글자: 오늘·날짜·기간·날짜 없음, 두 입력 칸이 같은 칩을 쓴다', async () => {
  globalThis.window ??= {};
  const DE = await import('../app/record-day-edit.js');
  assert.equal(DE.dayChipText({mode: 'day', day: '2026-11-14'}, '2026-11-14'), '오늘');
  assert.equal(DE.dayChipText({mode: 'day', day: '2026-11-10'}, '2026-11-14'), '11.10.');
  assert.equal(DE.dayChipText({mode: 'range', day: '2026-11-10', end_day: '2026-11-12'}, '2026-11-14'), '11.10.~11.12.');
  assert.equal(DE.dayChipText({mode: 'none', day: '2026-11-14'}, '2026-11-14'), '날짜 없음');
  assert.match(DE.dayFormHtml({mode: 'day', day: '2026-11-10'}, {prefix: 'wdd', pick: true}), /data-wdd-day-close[^>]*>닫기</);
  assert.match(read('app/workplace-detail.js'), /mountDayPick\(/);
  assert.match(read('app/record-window-view.js'), /DE\.dayChipHtml\(/);
});
