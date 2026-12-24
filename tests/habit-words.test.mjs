// 요청 #4312: 앱 화면 글자에 '꾸준히'가 남지 않는다(이름은 '습관'). 코드 식별자·DB·경로 이름은 그대로라 주석·옛 release-notes·arsenal 자료는 보지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {PRESETS, SHAPES, CADENCES, presetOf, shapeOf, cadenceLabel} from '../app/repeat-model.mjs';
import {HOME_OFF_CARDS} from '../app/home-off-model.mjs';

const APP = new URL('../app/', import.meta.url).pathname;
function* walk(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) { if (['release-notes', 'arsenal', 'node_modules'].includes(n) || /^rhwp-/.test(n)) continue; yield* walk(p); }
    else if (/\.(js|mjs|html|css)$/.test(n)) yield p;
  }
}
const noComments = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').split('\n').map(l => l.replace(/(^|[^:'"`\\])\/\/.*$/, '$1')).join('\n');

test('app 전체 문자열에 "꾸준히" 없음(화면 글자는 모두 습관)', () => {
  const bad = [];
  for (const f of walk(APP)) if (noComments(readFileSync(f, 'utf8')).includes('꾸준히')) bad.push(f.slice(APP.length));
  assert.deepEqual(bad, []);
});

test('설정 안 홈 칸 이름과 모델 말', () => {
  assert.equal(HOME_OFF_CARDS.find(c => c.id === 'repeat').name, '습관');
  assert.deepEqual(CADENCES.map(c => c.name), ['매일', '주 몇 번', '요일', '정하지 않음']);
  assert.equal(cadenceLabel({cadence: 'log'}), '정하지 않음');
  assert.deepEqual(SHAPES.map(s => s.id), ['check', 'sets', 'distance', 'meal', 'drink', 'steps']); // 서버 값 그대로
  assert.deepEqual(SHAPES.map(s => s.name), ['했다·안 했다만', '무게·횟수', '거리·시간', '먹은 음식', '마신 술', '걸음 수']);
  assert.deepEqual(CADENCES.map(c => c.id), ['daily', 'weekly_n', 'weekdays', 'log']);
});

test('본보기: 일곱 가지, 서버 모양 값에 이어지고 설명은 한 줄', () => {
  assert.deepEqual(PRESETS.map(p => p.name), ['걷기·달리기', '걸음 수', '근력 운동', '식사', '음주', '독서', '직접 만들기']);
  assert.deepEqual(PRESETS.map(p => p.shape), ['distance', 'steps', 'sets', 'meal', 'drink', 'check', 'check']);
  assert.equal(presetOf('walk').shape, 'distance');
  assert.equal(shapeOf('distance').desc, '거리와 시간을 적어요');
  for (const s of SHAPES) assert.ok(s.desc && !s.desc.includes('\n'));
  assert.equal(PRESETS.filter(p => p.custom).length, 1);
});
