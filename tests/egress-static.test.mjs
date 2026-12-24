// 나가는 데이터 정적 문지기(요청 #4954): 통째 읽기가 기준선보다 늘면 실패한다. 세는 법은 tests/egress-static.mjs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {countText, compareCounts, scanApp} from './egress-static.mjs';

test('세는 법: 전부 읽기와 큰 글 칸을 고르는 여러 줄 읽기만 세고, 주석과 한 건 읽기는 뺀다', () => {
  assert.deepEqual(countText("api('/rest/v1/a?select=*&x=1')\n// select=* 주석\n * select=*\n"), {star: 1, body: 0});
  assert.deepEqual(countText("api('/rest/v1/app_notes?kind=eq.note&select=id,raw_text,doc&limit=100')"), {star: 0, body: 1});
  assert.deepEqual(countText('api(`/rest/v1/app_notes?id=eq.${id}&select=id,raw_text,doc`)'), {star: 0, body: 0});
  assert.deepEqual(countText("api('/x?project_id=eq.1&select=id,transcript_text')"), {star: 0, body: 1}, 'project_id는 한 건 읽기가 아니다');
  assert.deepEqual(countText("api('/x?select=id,document_id,doc_name')"), {star: 0, body: 0}, '이름 일부가 같은 칸은 세지 않는다');
});
test('견주기: 늘어난 파일과 새 파일은 실패, 줄면 알림', () => {
  assert.deepEqual(compareCounts({a: {star: 2, body: 0}, c: {star: 0, body: 1}}, {a: {star: 1, body: 1}}), {grown: ['a star: 1 → 2', 'c body: 0 → 1'], reduced: ['a body: 1 → 0']});
});
test('앱의 통째 읽기가 기준선보다 늘지 않는다', () => {
  const {grown, reduced} = compareCounts(scanApp(), JSON.parse(readFileSync(new URL('./fixtures/egress-static-baseline.json', import.meta.url), 'utf8')));
  assert.deepEqual(grown, [], '목록은 화면이 쓰는 칸만 고르고 큰 글은 한 건씩 받으세요(docs/design/egress-budget.md)');
  if (reduced.length) console.info('통째 읽기가 줄었어요. node tests/egress-static.mjs --write 로 기준선도 낮춰 주세요:\n' + reduced.join('\n'));
});
