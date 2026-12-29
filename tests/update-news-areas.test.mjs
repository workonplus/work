// 업데이트 화면 분류(app/update-news-areas.mjs): 이름표·낱말 규칙·기록 파일의 선택 칸 area. 실제 기록 파일 전체로 '그 밖'이 너무 많지 않은지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {AREAS, ETC, areaOf, isArea, noteArea} from '../app/update-news-areas.mjs';
import {checkNoteFile, collectNotes, buildReleaseNotes} from '../app/release-notes-model.mjs';
import {newsMatches} from '../app/update-news-model.mjs';
import {bundleFrom} from '../scripts/ops/release-notes-sync.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');

test('이름표: id는 서버가 받는 모양, 마지막은 그 밖, 이름은 겹치지 않는다', () => {
  assert.ok(AREAS.every(a => /^[a-z]{2,12}$/.test(a.id)));
  assert.equal(AREAS.at(-1).id, ETC);
  assert.equal(new Set(AREAS.map(a => a.label)).size, AREAS.length);
});

test('낱말 규칙: 글이 시작하는 화면이 이긴다', () => {
  for (const [line, area] of [
    ['홈 오늘 사진 칸이 바로 보여요', 'home'], ['잊지 말기 줄이 다시 보여요', 'home'],
    ['폰 노트의 [폴더]와 목록 사이를 띄웠어요', 'note'], ['노트 달력에서 폴더를 선택할 수 있어요', 'note'],
    ['달력에서 일정을 끌어 옮길 수 있어요', 'schedule'], ['할 일을 저장하면 창이 닫혀요', 'schedule'],
    ['조직 관리와 사진을 처음 눌러도 바로 보여요', 'org'], ['주간 보고 표가 넓어졌어요', 'org'],
    ['업무 자료 폴더를 한 번에 옮겨요', 'files'], ['드라이브에서 파일을 찾아요', 'files'],
    ['사진 [폴더]에서 폴더마다 스위치로 정해요', 'photos'], ['폰 앱 사진 크게 보기에 [편집]이 생겼어요', 'photos'],
    ['옷장 달력에서 사진이 먼저 보여요', 'life'], ['하루 기록에 사진을 넣어요', 'life'], ['습관 달력 옆 안내를 없앴어요', 'life'],
    ['저장한 글을 폴더로 나눠요', 'reading'], ['아스날 홈 경기를 더했어요', 'reading'],
    ['텔레그램 봇이 답해요', 'talk'], ['통화 목록에 이름만 보여요', 'talk'],
    ['AI 비용을 실제 금액과 견줘요', 'ai'], ["폰 앱 홈 화면에 '오늘' 위젯을 놓아요", 'app'], ['새 버전 알림이 한 줄로 보여요', 'app'],
    ['스크롤 막대를 가늘게 바꿨어요', ETC], ['', ETC],
  ]) assert.equal(areaOf([line]), area, line);
  assert.equal(areaOf(['글이 바로 보여요'], '노트'), 'note', '제목도 본다');
  assert.equal(areaOf([]), ETC);
});

test('적힌 area가 이름표에 있으면 그것, 없거나 모르는 값이면 글로', () => {
  assert.equal(noteArea(['노트가 빨라졌어요'], 'photos'), 'photos');
  assert.equal(noteArea(['노트가 빨라졌어요'], 'nope'), 'note');
  assert.equal(noteArea(['노트가 빨라졌어요']), 'note');
});

test('기록 파일: area는 선택 칸이고 모양을 본다. 묶음에는 부를 때 넘긴 규칙으로 붙는다', () => {
  const path = 'app/release-notes/20261230-0100-a.json', file = extra => JSON.stringify({date: '2026-12-30', changes: ['노트 한 줄'], ...extra});
  assert.deepEqual(checkNoteFile(path, file({area: 'photos'})).note.area, 'photos');
  assert.equal(Object.hasOwn(checkNoteFile(path, file({})).note, 'area'), false);
  for (const area of ['', 'Photos', 3, null]) assert.equal(checkNoteFile(path, file({area})).errors.length, 1);
  assert.equal(collectNotes([[path, file({})]], {areaOf: noteArea}).notes[0].area, 'note');
  assert.equal(JSON.parse(buildReleaseNotes([[path, file({area: 'photos'})]], {areaOf: noteArea})).notes[0].area, 'photos');
  assert.equal(Object.hasOwn(collectNotes([[path, file({})]]).notes[0], 'area'), false, '앱이 읽는 쪽은 전과 같다');
});

test('실제 기록 전체: 서버로 가는 묶음의 모든 기록에 분류가 있고, 그 밖은 10%를 넘지 않고, 한 분류에 30% 넘게 몰리지 않는다', () => {
  const {text, errors} = bundleFrom(new URL('.', root).pathname);
  assert.deepEqual(errors, []);
  const notes = JSON.parse(text).notes, count = new Map(AREAS.map(a => [a.id, 0]));
  for (const n of notes) { assert.ok(isArea(n.area), n.file); count.set(n.area, count.get(n.area) + 1); }
  assert.ok(count.get(ETC) < notes.length * 0.1, `그 밖 ${count.get(ETC)}/${notes.length}`);
  for (const [id, n] of count) { assert.ok(n > 0, id); assert.ok(n < notes.length * 0.3, `${id} ${n}`); }
  for (const name of readdirSync(new URL('app/release-notes/', root))) {
    const {area} = JSON.parse(read('app/release-notes/' + name));
    assert.ok(area === undefined || isArea(area), `${name}: 이름표에 없는 area`);
  }
});

test('배포 뒤 묶음을 보내는 job이 규칙 파일도 내려받는다', () => {
  const yml = read('.github/workflows/pages-deploy.yml');
  assert.equal(yml.split('app/release-notes-model.mjs').length, yml.split('app/update-news-areas.mjs').length);
});

test('찾기 규칙(서버와 같음): 낱말 모두, 띄어쓰기·대소문자 무시, 특별한 글자는 글자 그대로', () => {
  const item = {title: 'Photo_Zoom 이름', lines: ['할인 100% 표시', '둘째 줄']};
  for (const q of ['', '%', '_', 'photo_zoom 둘째', '둘째줄']) assert.equal(newsMatches(item, q), true, q);
  for (const q of ['\\', '표시둘째', 'photo 없는말', '1_0']) assert.equal(newsMatches(item, q), false, q);
});
