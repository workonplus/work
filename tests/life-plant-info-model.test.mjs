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

test('저절로 묻기: 오늘 물어본 식물은 실패했어도 다음 날(서울)까지 다시 묻지 않고, 이름을 바꾸면 묻는다', () => {
  const tried = m.markTry(null, {name: '남천', now: '2026-12-21T14:00:00Z'}); // 서울 12-21 23시
  assert.equal(m.canTry(note('남천'), {today: '2026-12-21'}), true);
  assert.equal(m.canTry(note('남천', tried), {today: '2026-12-21'}), false);
  assert.equal(m.canTry(note('남천', tried), {today: '2026-12-22'}), true);
  assert.equal(m.canTry(note('호야', tried), {today: '2026-12-21'}), true);
  const filled = m.mergeFill(m.readInfo(note('남천', tried)), AI, {name: '남천', now: '2026-12-21T14:01:00Z'});
  assert.equal(m.canTry(note('남천', filled), {today: '2026-12-25'}), false); assert.equal(filled.tried, tried.tried);
  const kept = m.markTry(m.readInfo(note('남천', {...filled, mine: ['size']})), {name: '호야', now: '2026-12-23T00:00:00Z'}); // 적기만 하고 다른 칸은 그대로
  assert.equal(kept.sci, AI.sci); assert.deepEqual(kept.mine, ['size']);
});

test('하루 상한: 실패한 시도도 세고, 안 물어본 식물이 먼저, 실패한 식물은 오래된 것부터', () => {
  const today = '2026-12-21', plant = (id, tried) => ({id, title: id, metadata: tried ? {plant: {tried, tq: id}} : {}});
  const failed = Array.from({length: 7}, (_, i) => plant('f' + i, '2026-12-21T02:00:00Z'));
  assert.equal(m.triesOn(failed.map(n => m.readInfo(n)), today), 7);
  assert.equal(m.triesOn([{tried: '2026-12-20T14:59:00Z', at: null}, {tried: null, at: '2026-12-20T15:00:00Z'}], today), 1);
  // 요청 4989번 ④: 남은 자리는 한 번 읽어 세고(0 아래로 내려가지 않음), 이 수 이하일 때만 다시 확인한다.
  assert.equal(m.roomLeft([{tried: null, at: '2026-12-20T15:00:00Z'}], today), m.BG_DAILY - 1); assert.equal(m.roomLeft(failed.map(n => m.readInfo(n)), today, 3), 0); assert.ok(m.ROOM_RECHECK >= 1 && m.ROOM_RECHECK < m.BG_DAILY);
  assert.deepEqual(m.backlog([...failed, plant('o2', '2026-12-20T01:00:00Z'), plant('o1', '2026-12-19T01:00:00Z'), plant('n1'), plant('n2')], {today}), ['n1', 'n2', 'o1']);
});

test('줄 수정: 연 때와 달라진 칸만, 기온이 뒤집히면 둘 다 내 값', () => {
  assert.deepEqual(m.changedValues({sci: '', family: '', tmin: ''}, {sci: '', family: '가상과', tmin: ''}), {family: '가상과'});
  assert.deepEqual(m.editInfo({...m.readInfo(note('남천', {tmin: 0, tmax: 10})), mine: []}, {tmin: '20'}).mine.sort(), ['tmax', 'tmin']);
});

test('합치기: 남는 식물의 빈 칸만 채우고, 사람이 비운 칸과 한쪽만 있는 기온은 그대로', () => {
  const from = m.mergeFill(null, AI, {name: '남천'}), keep = m.readInfo(note('호야', {sci: 'Hoya', tmin: 5, mine: ['size']}));
  const got = m.joinInfo(keep, {...from, mine: ['family']});
  assert.equal(got.sci, 'Hoya'); assert.equal(got.family, AI.family); assert.equal(got.size, ''); assert.equal(got.tmin, 5); assert.equal(got.tmax, null); assert.deepEqual(got.mine.sort(), ['family', 'size']);
  assert.equal(m.joinInfo(from, from), null); assert.equal(m.joinInfo(keep, null), null);
});

test('사람 입력 검사: 기온 글·긴 글·없는 장소', () => {
  assert.equal(m.tempIn('−15℃'), -15); assert.equal(m.tempIn('abc'), null); assert.equal(m.tempIn('99'), null);
  const e = m.editInfo(null, {winter: '온실', size: 'ㄱ'.repeat(100), tmin: '20', tmax: '5'});
  assert.equal(e.winter, ''); assert.equal([...e.size].length, 60); assert.equal(e.tmin, 5); assert.equal(e.tmax, 20);
});
