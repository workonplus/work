// 돌아보기 사진 위치 맞추기: 계산(app/review-photo-pos.mjs)과 저장 값(app/review-report-model.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../app/review-photo-pos.mjs';
import * as R from '../app/review-report-model.mjs';

const tall = {W:400, H:400, nw:600, nh:1200}, wide = {W:1000, H:560, nw:600, nh:1200};
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.01, `${m || ''} ${a} ≠ ${b}`);
const centerY = (pos, box) => { const at = P.placePos(pos, box); return (box.H / 2 - at.top) / at.h; };
const covers = (pos, box) => { const a = P.placePos(pos, box); assert.ok(a.left <= 0 && a.top <= 0 && a.left + a.w >= box.W - 1e-6 && a.top + a.h >= box.H - 1e-6, JSON.stringify(a)); };

test('사진은 늘 칸을 꽉 채우고 가장자리에서 멈춘다, 배율 1~4', () => {
  for (const box of [tall, wide, {W:300, H:300, nw:900, nh:900}]) for (const pos of [{x:0, y:0, s:1}, {x:1, y:1, s:4}, {x:0.5, y:0.2, s:2}]) covers(pos, box);
  let pos = P.startPos(tall);
  pos = P.movePos(pos, 9999, 9999, tall); assert.equal(P.placePos(pos, tall).top, 0); covers(pos, tall);
  pos = P.movePos(pos, -9999, -9999, tall); near(P.placePos(pos, tall).top, -400); covers(pos, tall);
  assert.equal(P.zoomPos(pos, 99, 200, 200, tall).s, 4); assert.equal(P.zoomPos(pos, 0.1, 200, 200, tall).s, 1);
  covers(P.zoomPos(P.zoomPos(pos, 4, 10, 10, tall), 1, 390, 390, tall), tall);
});
test('맞춘 점은 칸 비율이 달라도 가운데에 온다', () => {
  const pos = {x:0.5, y:0.3, s:1};
  near(centerY(pos, tall), 0.3); near(centerY(pos, wide), 0.3);
  near(centerY({...pos, y:0}, wide), 560 / 2 / 2000, '끝에서는 멈춘다');
});
test('맞춘 적 없으면 지금 보이던 자리(50% 42%)에서 시작', () => {
  near(P.placePos(P.startPos(tall), tall).top, -400 * 0.42);
});
test('확대·축소는 그 점을 붙들고, 움직일 여지가 없는 축의 값은 지킨다', () => {
  const pos = {x:0.5, y:0.5, s:1}, at = P.placePos(pos, tall), z = P.placePos(P.zoomPos(pos, 2, 100, 100, tall), tall);
  near((100 - at.left) / at.w, (100 - z.left) / z.w); near((100 - at.top) / at.h, (100 - z.top) / z.h);
  assert.equal(P.movePos({x:0.8, y:0.5, s:1}, 30, 10, tall).x, 0.8); // 가로로는 여지가 없다
});
test('저장 값 범위 검사', () => {
  assert.deepEqual(P.cleanPos({x:0.123456, y:1, s:2.00049, z:9}), {x:0.1235, y:1, s:2});
  for (const bad of [null, {x:-0.1, y:0, s:1}, {x:0, y:1.1, s:1}, {x:0, y:0, s:0.5}, {x:0, y:0, s:4.5}, {x:NaN, y:0, s:1}, {x:'0', y:0, s:1}, {x:0, y:0}]) assert.equal(P.cleanPos(bad), null, JSON.stringify(bad));
});

const period = {kind:'month', from:'2026-12-01', to:'2026-12-31', weeks:[]};
const att = n => `att:00000000-0000-4000-8000-000000000001:${n}`, pos = {x:0.5, y:0.2, s:1.5};
const made = R.cleanReport({v:1, made_at:'2026-12-19T00:00:00Z', today:'2026-12-19', weeks:[], days:{}, cover:{}, hero:{day:'2026-12-05', ref:att('a'), cap:'설명'},
  themes:[{id:'t-a', title:'제목', body:[{t:'photo', photo:{ref:att('p'), day:'2026-12-05', cap:''}}]}], edits:{}}, period);
const put = (r, k, v) => R.withEdit(r, k, v, period);

test('표지·기사 사진의 자리 값은 저장에서 지워지지 않고, 틀린 값은 버린다', () => {
  const chosen = put(made, 'p:hero', {ref:att('b'), day:'2026-12-06', cap:'', pos});
  assert.deepEqual(chosen.edits['p:hero'].pos, pos);
  assert.deepEqual(R.applyEdits(chosen, period).hero.pos, pos);
  assert.equal('pos' in put(made, 'p:hero', {ref:att('b'), day:'2026-12-06', cap:'', pos:{x:9, y:0, s:1}}).edits['p:hero'], false);
  const th = put(made, 't:t-a', {title:'제목', body:[{t:'photo', photo:{ref:att('p'), day:'2026-12-05', cap:'', pos}}]});
  assert.deepEqual(th.edits['t:t-a'].body[0].photo.pos, pos);
  assert.deepEqual(R.cleanReport(th, period).edits, th.edits);
});
test('AI가 고른 표지는 자리만 저장: 같은 사진일 때만 얹고, 사진을 붙박지 않는다', () => {
  const only = put(made, 'p:hero', {ref:att('a'), pos});
  assert.deepEqual(only.edits['p:hero'], {ref:att('a'), pos});
  assert.deepEqual(R.applyEdits(only, period).hero, {day:'2026-12-05', ref:att('a'), cap:'설명', pos});
  const remade = {...only, hero:{day:'2026-12-09', ref:att('new'), cap:''}};
  assert.deepEqual(R.applyEdits(remade, period).hero, remade.hero);
  assert.equal(R.applyEdits({...only, hero:null}, period).hero, null);
  assert.equal(put(made, 'p:hero', {ref:att('a')}).edits['p:hero'], undefined);
  assert.equal(put(made, 'p:d:2026-12-05', {ref:att('a'), pos}).edits['p:d:2026-12-05'], undefined, '달력 칸은 자리만 저장하지 않는다');
});
test('다시 만들기·다시 쓰기 뒤에도 같은 사진의 자리는 남는다', () => {
  const th = put(made, 't:t-a', {title:'제목', body:[{t:'photo', photo:{ref:att('p'), day:'2026-12-05', cap:'', pos}}]});
  assert.deepEqual(R.keepThemes(th, period).edits['t:t-a'].body[0].photo.pos, pos);
  const theme = th.edits['t:t-a'], asked = R.rewriteAsk(theme, {ask:'x'}, [{ref:att('p')}]);
  const next = R.applyRewrite(theme, {id:'t-a', title:'새', body:[{t:'photo', photo:{ref:att('p'), day:'2026-12-05'}}]}, asked);
  assert.deepEqual(next.body[0].photo.pos, pos);
});
