// STUDY-TAB 식물보호(설계 docs/design/study-tab.md 2-3절): 병 이름 → 병원체 자료. 병원체마다의 이름을 여기 따로 적어 두어, 자료의 답이 바뀌면 실패한다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ITEMS, KINDS, TIPS} from '../app/study/plant-items.mjs';

const RIGHT = {
  세균: ['토마토 풋마름병', '배추 무름병', '벼 흰잎마름병', '배나무 불마름병(화상병)', '담배 들불병', '과일나무 뿌리혹병', '감귤 궤양병', '감자 둘레썩음병'],
  바이러스: ['오이 모자이크병', '담배 모자이크병', '콩 모자이크병', '벼 줄무늬잎마름병', '벼 오갈병', '벼 검은줄무늬오갈병', '감자 잎말림병'],
  파이토플라스마: ['대추나무 빗자루병', '오동나무 빗자루병', '뽕나무 오갈병'], 바이로이드: ['감자 걀쭉병'], 선충: ['소나무재선충병', '오이 뿌리혹선충병'],
};
test('번호는 1부터 이어지고 이름이 겹치지 않으며 까닭이 있다', () => {
  assert.deepEqual(ITEMS.map(x => x[0]), ITEMS.map((_, i) => i + 1)); assert.equal(new Set(ITEMS.map(x => x[1])).size, ITEMS.length);
  for (const [, name, kind, why] of ITEMS) { assert.ok(KINDS.includes(kind), name); assert.ok(why.length > 5, name); }
});
test('곰팡이가 아닌 병은 정한 목록 그대로이고 나머지는 모두 곰팡이다', () => {
  const kind = new Map(ITEMS.map(x => [x[1], x[2]]));
  for (const k in RIGHT) assert.deepEqual(ITEMS.filter(x => x[2] === k).map(x => x[1]), RIGHT[k], k);
  for (const name of ['복숭아 잎오갈병', '벚나무 빗자루병', '벼 잎집무늬마름병', '배추 무사마귀병']) assert.equal(kind.get(name), '곰팡이', name);
  assert.equal(ITEMS.length, 44); assert.deepEqual(new Set(TIPS.map(x => x[0])), new Set(KINDS));
});
