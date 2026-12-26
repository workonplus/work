// PHOTO-더하기 P7: 사진에서 업무 기록에 넣기 계산(photo-to-record-model.mjs)과 메뉴 한 줄. 자료는 모두 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {RECORD_MAX, RECORD_SIDES, headText, newText, photoDays, photoTaken, meetingRows, orgRows, nearFirst, recentFirst, rowText, findWord, nameHit, askText, takeText, queuedText, failText, missText, RECORD_DAYS_MAX} from '../app/photo-to-record-model.mjs';
import {PHOTO_ACT_TEXT, PHOTO_MENUS, PHOTO_BAR_MENUS, PHOTO_BAR_MAX, releaseAfter} from '../app/photo-menu-items.mjs';

const clock = v => String(v).slice(11, 16), dayOf = v => String(v).slice(0, 10), kindOf = () => 'meeting';

test('메뉴 한 줄: 세 입구 같은 이름, 끝 …, 막대 칸 수는 그대로, 넣은 뒤 고르기 풀기', () => {
  assert.equal(PHOTO_ACT_TEXT.record, '업무 기록에 넣기…');
  assert.deepEqual(PHOTO_BAR_MENUS.viewBar.more.slice(0, 3), ['text', 'detail', 'record']); // 크게 보기 [더보기]: '정보' 다음 줄
  assert.equal(PHOTO_BAR_MENUS.selectBar.more[0], 'record'); // 고르기 [메뉴]: 앨범 줄 위
  assert.ok(PHOTO_MENUS.context.includes('record'));
  assert.equal(PHOTO_MENUS.selectBar.length, PHOTO_BAR_MAX); assert.equal(PHOTO_MENUS.viewBar.length, PHOTO_BAR_MAX);
  assert.ok(!PHOTO_MENUS.selectBar.includes('record') && !PHOTO_MENUS.viewBar.includes('record'));
  assert.equal(releaseAfter('record', true), true); assert.equal(releaseAfter('record', false), false);
});

test('사진 화면: 세 입구가 같은 판을 부르고, 서버 허용이 없으면 항목이 없다', () => {
  const src = readFileSync(new URL('../app/photos.js', import.meta.url), 'utf8');
  assert.match(src, /const recordOn = \(\) => !!featuresNow\(rt\)\?\.includes\(PEOPLE_FEATURE\);/);
  assert.match(src, /case 'record': return \{hidden: !\(on && recordOn\(\) && !inTrash\)/);
  assert.equal((src.match(/toRecord\(/g) || []).length, 4); // 정의 + 크게 보기 + 고르기 [메뉴] + 사진 메뉴
  assert.match(src, /recordOn\(\) \? menuBtn\('data-pm-record', PHOTO_ACT_TEXT\.record\) : ''/);
  assert.match(src, /async function toRecord\(list, trigger, \{fromPick = false\} = \{\}\) \{\n  if \(!recordOn\(\)\) return;/);
});

test('넣는 길: 새 저장 길을 만들지 않고 있는 올리기 길만 부른다 · 기기에 저장하지 않는다', () => {
  const src = readFileSync(new URL('../app/photo-to-record.js', import.meta.url), 'utf8');
  for (const path of ['KPTULibrary.sendForMeeting(', 'KPTUReportEntry.open(', 'places.addFilesToRecord(', 'places.saveUpdateFilesBehind(']) assert.ok(src.includes(path), path);
  assert.ok(!new RegExp(['local' + 'Storage', 'session' + 'Storage', 'indexed' + 'DB'].join('|')).test(src)); // 낱말을 나눠 씀: 저장 정책 검사(audit)
  assert.ok(!/method:\s*'(POST|PATCH|DELETE|PUT)'/.test(src)); // 이 파일은 읽기만 한다(쓰기는 위 네 길)
  assert.match(src, /pickMyOrganizations\(orgs, mine, \{whenNone: 'none'\}\)/); // 내 담당조직만
  assert.match(src, /workspace_id=eq\.\$\{enc\(workspaceOf\(rt\)\)\}&or=/); // 찾기도 자기 작업공간만
});

test('창 머리·새로 쓰기 글', () => {
  assert.equal(RECORD_MAX, 20); assert.deepEqual(RECORD_SIDES, ['meeting', 'org']);
  assert.equal(headText(3), '사진 3장 넣기'); assert.equal(headText(20, true), '사진 20장까지 넣기');
  assert.equal(newText('meeting'), '＋ 새 사업 보고 쓰기'); assert.equal(newText('org'), '＋ 새 조직 기록 쓰기');
});

test('고른 사진의 날: 겹치지 않게 앞에서 세 날까지, 기준 시각은 시각을 아는 첫 사진', () => {
  const items = [{day: '2026-10-05'}, {day: '2026-10-05', taken_at: '2026-10-05T03:00:00Z'}, {day: '2026-10-06'}, {day: 'x'}, {day: '2026-10-07'}, {day: '2026-10-08'}];
  assert.deepEqual(photoDays(items), ['2026-10-05', '2026-10-06', '2026-10-07']); assert.equal(RECORD_DAYS_MAX, 3);
  assert.equal(photoTaken(items), '2026-10-05T03:00:00Z'); assert.equal(photoTaken([{}]), '');
});

test('사업 보고 줄: 이름(모임 이름 먼저)·시각, 올리기 길이 받는 대상 모양', () => {
  const rows = meetingRows([{id: 'M1', title: '옛 제목', series_name: '가상  회의', meeting_at: '2026-10-05T05:00:00Z', project_id: 'P1'}, {id: 'M2', title: '', meeting_at: '2026-10-05T01:00:00Z', business_area_id: 'A1', project_id: 'P2'}, {title: 'id 없음'}], {clock, dayOf, kindOf});
  assert.deepEqual(rows.map(r => rowText(r)), ['05:00 · 가상 회의', '01:00 · 이름 없는 보고']);
  assert.deepEqual(rows[0].target, {id: 'M1', project_id: 'P1', kind: 'meeting', day: '2026-10-05'});
  assert.equal(rows[1].target.project_id, 'A1'); // 사업영역이 먼저
  assert.equal(rowText(rows[0], {dated: true}), '10.5 · 가상 회의');
});

test('조직 기록 줄: 파일을 붙일 수 있는 기록(업데이트 원본)만, 고를 수 없는 조직·잠긴 줄은 뺀다', () => {
  const names = new Map([['O1', 'A노조'], ['O2', '가상지부']]);
  const links = [
    {id: 'L1', note_id: 'N1', organization_id: 'O1', occurred_at: '2026-10-05T04:30:00Z', summary: '요약  한 줄', raw_text: '원문', attachments: [{drive_file_id: 'F'}]},
    {id: 'L2', note_id: 'N1', organization_id: 'O1', occurred_at: '2026-10-05T04:30:00Z'}, // 같은 기록·같은 조직은 한 줄
    {id: 'L3', note_id: 'N2', organization_id: 'O2', occurred_at: '2026-10-05T08:00:00Z', summary: null, raw_text: '원문 글'},
    {id: 'L4', note_id: 'N3', organization_id: 'O9', occurred_at: '2026-10-05T08:00:00Z'}, // 내 담당이 아닌 조직
    {id: 'L5', note_id: null, organization_id: 'O1'}, {id: 'L6', note_id: 'N4', organization_id: 'O1', locked: true},
  ];
  const rows = orgRows(links, names, {clock, dayOf});
  assert.deepEqual(rows.map(r => [r.id, r.orgId, rowText(r), r.sub]), [['N1', 'O1', '04:30 · A노조', '요약 한 줄'], ['N2', 'O2', '08:00 · 가상지부', '원문 글']]);
  assert.deepEqual(rows[0].attachments, [{drive_file_id: 'F'}]); assert.deepEqual(rows[1].attachments, []);
});

test('순서: 그 무렵은 찍은 시각에 가까운 순, 찾은 기록은 최근 순', () => {
  const rows = meetingRows([{id: 'a', title: 'a', meeting_at: '2026-10-05T01:00:00Z'}, {id: 'b', title: 'b', meeting_at: '2026-10-05T05:00:00Z'}, {id: 'c', title: 'c', meeting_at: ''}], {clock, dayOf, kindOf});
  assert.deepEqual(nearFirst(rows, '2026-10-05T04:00:00Z').map(r => r.id), ['b', 'a', 'c']);
  assert.deepEqual(nearFirst(rows, '').map(r => r.id), ['a', 'b', 'c']); // 찍은 시각을 모르면 받은 순서
  assert.deepEqual(recentFirst(rows).map(r => r.id), ['b', 'a', 'c']);
});

test('찾는 말: 거르기 식을 깨는 글자는 빼고, 두 글자부터', () => {
  assert.equal(findWord(' 가 '), ''); assert.equal(findWord('가상'), '가상');
  assert.equal(findWord('가상(,*)%회의'), '가상 회의'); assert.equal(findWord('a.b:c"d\\e\'f'), 'a b c d e f');
  assert.equal([...findWord('가'.repeat(100))].length, 40);
  assert.equal(nameHit('가상 지부', '가상지'), true); assert.equal(nameHit('가상 지부', ''), false); assert.equal(nameHit('A노조', 'a노'), true);
});

test('묻는 말·알림 글', () => {
  assert.equal(askText({side: 'meeting'}, 3), '사진 3장을 이 보고에 넣을까요?'); assert.equal(askText({side: 'org'}, 1), '사진 1장을 이 기록에 넣을까요?');
  assert.equal(queuedText('meeting', 3), '사업 보고에 사진 3장을 넣는 중이에요'); assert.equal(queuedText('org', 2), '조직 기록에 사진 2장을 넣는 중이에요');
  assert.equal(failText('org'), '조직 기록에 넣지 못했어요'); assert.equal(missText(2), '사진 2장을 받지 못했어요'); assert.equal(takeText(2), '사진 2장을 가져와요…');
});
