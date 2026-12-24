// LINK-서로연결 1-나(요청 #4325): 두 글자 종류 꼬리표 낱말·놓인 곳 계산(app/link-kinds.mjs). 이름은 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LINK_KINDS, kindTagHtml, kindOf, notePlaces} from '../app/link-kinds.mjs';

test('꼬리표는 두 글자이고 조직 기록·사업 보고는 조직·사업 꼬리표 + 기록·보고', () => {
  for (const [key, k] of Object.entries(LINK_KINDS)) assert.equal([...k.tag].length, 2, key);
  assert.deepEqual(['highlight', 'memo', 'note', 'organization', 'project', 'document', 'event'].map(k => LINK_KINDS[k].tag), ['밑줄', '메모', '노트', '조직', '사업', '파일', '일정']);
  for (const [sub, base, word] of [['org_record', 'organization', '기록'], ['meeting', 'project', '보고']]) {
    assert.equal(LINK_KINDS[sub].tag, LINK_KINDS[base].tag);
    assert.equal(LINK_KINDS[sub].tone, LINK_KINDS[base].tone);
    assert.equal(LINK_KINDS[sub].sub, word);
  }
  assert.equal(kindTagHtml('project'), '<span class="link-kind" data-link-kind="project">사업</span>');
  // 저장한 글 한 줄(설계 14절): 꼬리표 '저장', 칩 이름은 '저장한 글'.
  assert.deepEqual([LINK_KINDS.reading.tag, LINK_KINDS.reading.name, LINK_KINDS.reading.tone], ['저장', '저장한 글', 'reading']);
  assert.match(readFileSync(new URL('../app/ui-standard.css', import.meta.url), 'utf8'), /\.link-kind\[data-link-kind="reading"\]\{ background:var\(--ds-kind-task-soft\); color:var\(--ds-kind-task-ink\); \}/);
  assert.equal(kindTagHtml('nothing'), '');
});

test('꼬리표 낱말은 용어 기준표에 있다', () => {
  const words = readFileSync(new URL('../docs/design/ui-words.md', import.meta.url), 'utf8');
  for (const want of ['**밑줄 · 메모 · 노트 · 조직 · 사업 · 파일 · 일정**', '**놓인 곳**', '줄 꼬리표 **저장**', '칩 **저장한 글**', '**지워진 글**']) assert.ok(words.includes(want), want);
});

test('놓인 곳: 확정 줄의 조직·사업만, 조직 먼저, 같은 곳 한 번, 이름 없는 줄 빼고, 보관한 사업은 못 연다', () => {
  const l = over => ({note_id: 'n', status: 'confirmed', ...over});
  const links = [
    l({project_id: 'p', project: {name: '가상 사업', status: 'active'}}),
    l({organization_id: 'o', organization: {name: '가상지부'}}),
    l({organization_id: 'o', organization: {name: '가상지부'}}),
    l({project_id: 'a', project: {name: '가상 지난 사업', status: 'archived'}}),
    l({organization_id: 'gone', organization: null}),
    l({organization_id: 's', organization: {name: '가상 제안'}, status: 'suggested'}),
    l({organization_id: 'x', organization: {name: '다른 노트'}, note_id: 'm'}),
    l({meeting_id: 'r', meeting: {title: '가상 보고'}}),
  ];
  assert.deepEqual(notePlaces('n', links), [
    {kind: 'organization', id: 'o', name: '가상지부', open: true},
    {kind: 'project', id: 'p', name: '가상 사업', open: true},
    {kind: 'project', id: 'a', name: '가상 지난 사업', open: false},
  ]);
  assert.deepEqual(notePlaces('n', []), []);
});

test('#4977 새 종류: 저장한 글 꼬리표, 연결 기록은 놓인 곳에 따라 조직·사업 꼬리표 + 기록', () => {
  assert.deepEqual([LINK_KINDS.reading.tag, LINK_KINDS.reading.name, LINK_KINDS.reading.sub], ['저장', '저장한 글', '']);
  assert.equal(kindTagHtml('reading'), '<span class="link-kind" data-link-kind="reading">저장</span>');
  assert.deepEqual([kindOf('record_link').tag, kindOf('record_link').sub, kindOf('record_link', 'organization').tone], ['조직', '기록', 'organization']);
  assert.deepEqual([kindOf('record_link', 'project').tag, kindOf('record_link', 'project').sub], ['사업', '기록']);
  assert.equal(kindTagHtml('record_link', 'project'), '<span class="link-kind" data-link-kind="project">사업</span>');
  assert.equal(kindOf('meeting', 'project'), LINK_KINDS.meeting); // 놓인 곳은 연결 기록만 가른다
  assert.equal(kindOf('nothing'), null);
  const words = readFileSync(new URL('../docs/design/ui-words.md', import.meta.url), 'utf8');
  assert.ok(words.includes('연결 줄·고르기 창의 저장한 글 꼬리표'));
});
