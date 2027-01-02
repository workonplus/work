import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// UI-상세칸고정(2026-11-03, S49-8): 붙은 옆 칸(.kptu-follow-pane)은 화면 위쪽에 제자리(sticky)이고, 길면 그 칸만 스크롤한다.
// 모양은 desktop-ui.css 한 곳이 정하고 follow-pane.js는 이름과 --follow-top만 정한다(스크롤에 따라 움직이는 계산 없음).
const css = readFileSync(new URL('../app/desktop-ui.css', import.meta.url), 'utf8');
const js = readFileSync(new URL('../app/follow-pane.js', import.meta.url), 'utf8');
const rule = css.match(/\.kptu-follow-pane\{[^}]*\}/)?.[0] ?? '';

test('붙은 칸은 위쪽에 sticky, 화면보다 길면 칸 안에서만 스크롤', () => {
  assert.match(rule, /position:sticky/);
  assert.match(rule, /top:var\(--follow-top,12px\)/);
  assert.match(rule, /max-height:var\(--follow-max,calc\(100dvh - var\(--follow-top,12px\) - 12px\)\)/);
  assert.match(rule, /overflow-y:auto/);
});
test('follow-pane.js는 칸 이름·위 자리·최대 높이 값만 정한다(칸 위치를 옮기는 계산 없음)', () => {
  assert.doesNotMatch(js, /scrollBy\(.*top: *over[^)]*\)[\s\S]*scrollTo/);
  assert.match(js, /--follow-max/);
  assert.match(js, /classList\.add\('kptu-follow-pane'\)/);
  assert.match(js, /--follow-top/);
});

import {followMax} from '../app/follow-pane.js';
test('followMax: 붙기 전에는 칸이 있는 자리 아래로, 붙은 뒤에는 위 자리 기준', () => {
  assert.equal(followMax({view: 800, top: 12, rectTop: 140}), 648);
  assert.equal(followMax({view: 800, top: 12, rectTop: 12}), 776);
  assert.equal(followMax({view: 800, top: 12, rectTop: -300}), 776);
  assert.equal(followMax({view: 300, top: 12, rectTop: 280}), 160);
});

// BIZ-결과칸작음(11/10): 칸 자리가 스크롤 없이 바뀔 때(위쪽 주간보고 접기·펼치기, 목록 다시 그림)도 최대 높이를 다시 잰다.
// S56-17: 보는 틀은 칸이 든 화면 묶음 하나(body 아님), 크기 변화로 깨어나면 그려져 있고 위쪽 위치가 바뀐 칸만 다시 쓴다.
import {watchTarget, moved} from '../app/follow-pane.js';
test('watchTarget: 화면 묶음(.view-panel), 없으면 칸 바로 위 틀 하나만 본다(body 전체는 보지 않음)', () => {
  const body = {name: 'body'}, view = {name: 'view'}, parent = {name: 'layout'};
  const pane = {parentElement: parent, ownerDocument: {body}, closest: sel => (sel === '.view-panel' ? view : null)};
  assert.equal(watchTarget(pane), view);
  const loose = {parentElement: parent, ownerDocument: {body}, closest: () => null};
  assert.equal(watchTarget(loose), parent);
  assert.equal(watchTarget(null), null);
});
test('moved: 숨은 칸·자리가 그대로인 칸은 다시 재지 않고, 처음이거나 위쪽 위치가 바뀐 칸만 다시 잰다', () => {
  assert.equal(moved({shown: false, lastTop: 10, rectTop: 300}), false);
  assert.equal(moved({shown: true, lastTop: 120, rectTop: 120}), false);
  assert.equal(moved({shown: true, lastTop: 120, rectTop: 120.3}), false);
  assert.equal(moved({shown: true, lastTop: 420, rectTop: 120}), true);
  assert.equal(moved({shown: true, lastTop: null, rectTop: 120}), true);
});
test('크기 변화는 ResizeObserver 한 곳에서 한 프레임에 한 번 다시 재고(기다림 시간 없음), 칸이 빠지면 보기를 멈춘다', () => {
  assert.match(js, /new ResizeObserver\(schedule\)/);
  assert.match(js, /listen\(\); watch\(el, at\); paint\(el, at\)/);
  assert.match(js, /sizes\?\.unobserve\(node\)/);
  assert.match(js, /requestAnimationFrame\(refresh\)/);
  assert.doesNotMatch(js, /ownerDocument\?\.body/);
  assert.doesNotMatch(js, /setTimeout/);
});

// UI-두칸높이(2026-11-26 사용자 결정, S71-60): 칸 높이는 고정 숫자로 묶지 않는다 — PC는 최대 높이(--follow-max, 지금 자리에서 창 끝까지)를 최소 높이로도 쓴다.
// 윗선 맞춤(under)은 왼쪽 머리 줄 아래 끝까지 내린 거리(--follow-offset).
import {underOffset} from '../app/follow-pane.js';
test('underOffset: 틀 위끝에서 왼쪽 머리 줄 아래 끝까지(음수는 0)', () => {
  assert.equal(underOffset({underBottom: 92.4, boxTop: 60}), 32);
  assert.equal(underOffset({underBottom: 50, boxTop: 60}), 0);
});
test('PC 붙은 칸: 높이 = 창 끝까지(최소 높이도 --follow-max), 윗선 맞춤은 under를 준 칸만', () => {
  assert.match(css, /\.kptu-follow-pane:not\(\.kptu-follow-narrow\)\{min-height:var\(--follow-max,0px\)\}/);
  assert.match(css, /\.kptu-follow-pane\[data-follow-under\]:not\(\.kptu-follow-narrow\)\{margin-top:var\(--follow-offset,0px\)\}/);
  assert.match(js, /--follow-offset/);
});

// NSP1 두칸스크롤따로(요청 #4117): 붙은 칸은 끝에 닿아도 문서로 넘기지 않고(CSS), 굴릴 것이 없는 방향의 세로 손짓·휠은 칸이 막는다(JS).
test('NSP1: 붙은 칸 CSS는 overscroll-behavior:contain(PC·폴드 펼침 둘 다)', () => {
  assert.match(rule, /overscroll-behavior:contain/);
  assert.match(css, /\.kptu-follow-pane\.kptu-follow-narrow\{[^}]*overscroll-behavior:contain/);
});
test('NSP1 canRoll: 그 방향으로 더 굴러갈 수 있을 때만 참', async () => {
  const {canRoll} = await import('../app/follow-pane.js');
  assert.equal(canRoll({scrollTop: 0, scrollHeight: 300, clientHeight: 300, dy: 10}), false, '짧은 칸 아래');
  assert.equal(canRoll({scrollTop: 0, scrollHeight: 300, clientHeight: 300, dy: -10}), false, '짧은 칸 위');
  assert.equal(canRoll({scrollTop: 0, scrollHeight: 900, clientHeight: 300, dy: 10}), true, '긴 칸 맨 위에서 아래');
  assert.equal(canRoll({scrollTop: 0, scrollHeight: 900, clientHeight: 300, dy: -10}), false, '긴 칸 맨 위에서 위');
  assert.equal(canRoll({scrollTop: 600, scrollHeight: 900, clientHeight: 300, dy: 10}), false, '긴 칸 끝에서 아래');
  assert.equal(canRoll({scrollTop: 600, scrollHeight: 900, clientHeight: 300, dy: -10}), true, '긴 칸 끝에서 위');
  assert.equal(canRoll({scrollTop: 10, scrollHeight: 900, clientHeight: 300, dy: 0}), false, '움직임 없음');
});

import {besideRect} from '../app/follow-pane.js';
// SPL1 두칸따로(요청 #4264): 붙인 칸 옆에 나란히 선 칸만 같이 붙인다 — 한 칸 보기(위아래로 쌓임)·위 머리 줄(가로로 겹침)은 옆 칸이 아니다.
test('besideRect: 나란히 선 두 칸만 옆 칸(가로로 겹치지 않고 세로로 겹침)', () => {
  const r = (left, top, width, height) => ({left, top, width, height, right: left + width, bottom: top + height});
  assert.equal(besideRect(r(0, 100, 300, 800), r(312, 100, 500, 800)), true);   // 왼쪽 목록 | 오른쪽 상세
  assert.equal(besideRect(r(312, 100, 500, 800), r(0, 100, 300, 800)), true);   // 반대 순서
  assert.equal(besideRect(r(0, 100, 400, 300), r(0, 420, 400, 300)), false);    // 위아래로 쌓인 한 칸 보기
  assert.equal(besideRect(r(0, 40, 800, 44), r(312, 100, 500, 800)), false);    // 위 머리 줄(가로로 겹침)
  assert.equal(besideRect(r(0, 100, 300, 800), r(312, 1000, 500, 800)), false); // 세로로 안 겹침
  assert.equal(besideRect(r(0, 100, 12, 800), r(312, 100, 500, 800)), false);   // 아주 좁은 요소(손잡이 등)
});

import {roomBelow} from '../app/follow-pane.js';
test('roomBelow: 칸 높이 + 여유 = 붙었을 때 높이(최소 높이에 걸려도 넘지 않음), 붙으면 0', () => {
  assert.equal(roomBelow({view: 800, top: 60, rectTop: 400}), 340);
  assert.equal(roomBelow({view: 800, top: 60, rectTop: 960}), 728 - 160); // 칸이 화면 아래(최소 160)여도 합은 728
  assert.equal(roomBelow({view: 800, top: 60, rectTop: 60}), 0);
  assert.equal(roomBelow({view: 800, top: 60, rectTop: -200}), 0);
});
test('roomBelow: 내용이 짧은 칸은 제 높이까지만 여유를 두고, 어디까지 내려도 칸 높이 + 여유가 같다(#5445 떨림)', () => {
  for (const own of [120, 393, 700, 2000]) {
    const at = rectTop => Math.min(own, followMax({view: 800, top: 60, rectTop})) + roomBelow({view: 800, top: 60, rectTop, own});
    const totals = [60, 61, 144, 151, 300, 400, 960].map(at);
    assert.deepEqual([...new Set(totals)], [Math.min(own, 728)], `제 높이 ${own}`);
  }
});

import {roomy} from '../app/follow-pane.js';
import {tailBelow} from '../app/follow-tail.js';
test('roomy: 처음 자리에서 붙었을 때 높이의 60% 이상이면 화면을 더 굴릴 여유를 두지 않는다(요청 5553번 A-9)', () => {
  assert.equal(roomy({view: 678, top: 12, rectTop: 52}), true);
  assert.equal(roomy({view: 678, top: 12, rectTop: 735}), false); // 위 상자가 길어 칸이 화면 아래에서 시작
});
test('tailBelow: 칸 아래 떠 있는 줄 + 12px에서 이미 있는 틈을 뺀다, 칸 아래에 다른 내용이 있으면 맞추지 않는다', () => {
  assert.equal(tailBelow({below: 92, after: 0}), 104);
  assert.equal(tailBelow({below: 92, after: 10}), 94);
  assert.equal(tailBelow({below: 92, after: 300}), null);
});

import {overBelow} from '../app/follow-tail.js';
test('overBelow: 화면 끝 여백에서 떠 있는 줄 몫을 뺀 만큼만 틀 안으로 옮긴다, 틀 아래에 다른 내용이 있으면 옮기지 않는다(요청 5553번)', () => {
  assert.equal(overBelow({space: 202, below: 92, after: 0}), 99); // 98 + 소수 높이 몫 1
  assert.equal(overBelow({space: 202.3, below: 92, after: 0}), 99);
  assert.equal(overBelow({space: 104, below: 92, after: 0}), 0);
  assert.equal(overBelow({space: 60, below: 92, after: 0}), 0);
  assert.equal(overBelow({space: 500, below: 92, after: 300}), 0);
});
