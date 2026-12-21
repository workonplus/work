// 식물 정보 카드 계산(app/life-plant-info-model.mjs, 요청 4910번) — 화면 없는 시험. 자료는 모두 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../app/life-plant-info-model.mjs';

const AI = {sci: 'Nandina domestica', family: '매자나무과', origin: '중국·일본', life: '늘푸른 떨기나무', size: '키 1.5–2.5m', winter: '실외 노지', tmin: -15, tmax: 35, year: '꽃 6–7월', grow: '씨앗 파종 · 꺾꽂이', story: '가상 이야기예요.'};
const note = (title, plant) => ({id: 'n1', title, metadata: plant ? {folder: 'x', plant} : {folder: 'x'}});

test('채울 차례: 한 번도 안 채웠거나 이름이 바뀌었을 때만', () => {
  assert.equal(m.needsFill(note('남천')), true);
  const filled = m.mergeFill(null, AI, {name: '남천', now: '2026-12-21T01:00:00Z'});
  assert.equal(m.needsFill(note('남천', filled)), false);
  assert.equal(m.needsFill(note(' 남천 ', filled)), false);
  assert.equal(m.needsFill(note('호야', filled)), true);
  assert.equal(m.needsFill(note('', null)), false);
});

test('다시 채우기는 사람이 수정한 칸을 덮지 않는다', () => {
  const first = m.mergeFill(null, AI, {name: '남천', now: '2026-12-21T01:00:00Z'});
  const edited = m.editInfo(m.readInfo(note('남천', first)), {winter: '베란다', tmin: '−5', tmax: '30'});
  assert.deepEqual(edited.mine.sort(), ['tmax', 'tmin', 'winter']);
  assert.equal(edited.tmin, -5);
  const again = m.mergeFill(m.readInfo(note('남천', edited)), {...AI, winter: '실내', tmin: 10, story: '새 이야기예요.'}, {name: '남천', now: '2026-12-22T01:00:00Z'});
  assert.equal(again.winter, '베란다'); assert.equal(again.tmin, -5); assert.equal(again.tmax, 30);
  assert.equal(again.story, '새 이야기예요.'); assert.equal(again.at, '2026-12-22T01:00:00Z');
});

test('카드 줄: 시안 순서와 겨울나기 모양', () => {
  const info = m.readInfo(note('남천', m.mergeFill(null, AI, {name: '남천'})));
  assert.deepEqual(m.ROWS.map(r => r.label), ['이름', '원산지', '크기', '겨울나기', '한 해', '번식']);
  assert.deepEqual(m.rowParts(info, 'name'), [{text: 'Nandina domestica', sci: true}, {text: '매자나무과'}]);
  assert.deepEqual(m.rowParts(info, 'winter'), [{text: '서울 실외 노지 (−15℃ ~ 35℃)'}]);
  assert.deepEqual(m.rowParts(null, 'size'), []);
});

test('자세히 링크: 저장 없이 이름·학명으로, 학명 없으면 영어 위키 뺌', () => {
  const links = m.infoLinks('남천', {sci: 'Nandina domestica'});
  assert.deepEqual(links.map(l => l.label), ['위키백과', 'Wikipedia', '국가생물종지식정보']);
  assert.equal(links[1].href, 'https://en.wikipedia.org/wiki/Nandina_domestica');
  assert.deepEqual(m.infoLinks('남천', {sci: ''}).map(l => l.label), ['위키백과', '국가생물종지식정보']);
});

test('빈 식물 차례 채우기: 오늘 채운 수만큼 하루 상한에서 빼고, 해 본 식물은 뺀다', () => {
  const today = '2026-12-21';
  const done = Array.from({length: 8}, (_, i) => ({id: 'd' + i, title: '가상' + i, metadata: {plant: {q: '가상' + i, at: '2026-12-21T02:00:00Z'}}}));
  const empty = Array.from({length: 5}, (_, i) => ({id: 'e' + i, title: '빈' + i, metadata: {}}));
  assert.deepEqual(m.backlog([...done, ...empty], {today}), ['e0', 'e1']);
  assert.deepEqual(m.backlog(empty, {today, tried: new Set(['e0'])}), ['e1', 'e2', 'e3', 'e4']);
});

test('사람 입력 검사: 기온 글·긴 글·없는 장소', () => {
  assert.equal(m.tempIn('−15℃'), -15); assert.equal(m.tempIn('abc'), null); assert.equal(m.tempIn('99'), null);
  const e = m.editInfo(null, {winter: '온실', size: 'ㄱ'.repeat(100), tmin: '20', tmax: '5'});
  assert.equal(e.winter, ''); assert.equal([...e.size].length, 60); assert.equal(e.tmin, 5); assert.equal(e.tmax, 20);
});
