import {test} from 'node:test';
import assert from 'node:assert/strict';
import {barItems, barOf, targetOf, titleOf, feedPicks, isReadView, isBarView, tabOfNoteView, keepNoteView} from '../app/read-bar-model.mjs';
import {ITEMS} from '../app/menu-model.mjs';

// MENU125b(2026-12-17 03:27 사용자 결정, 안 A): [노트] 안 6칸 아래 막대 [노트 · 보드 · 달력 · 밑줄·메모 · 읽을 거리 · 저장한 글] + 머리 제목 '읽을 거리 ▾' 고르기 [전체 · 추천 · 아스날 · 돌아보기](READ-돌아보기자리, 2026-12-26 사용자 결정).
const OPS = ['outside', 'arsenal', 'full_app'];

test('아래 막대는 여섯 칸 — 운영자 기능이 없는 사람은 읽을 거리 칸이 없다', () => {
  assert.deepEqual(barItems(OPS).map(i => i.label), ['노트', '보드', '달력', '밑줄·메모', '읽을 거리', '저장한 글']);
  assert.deepEqual(barItems([]).map(i => i.label), ['노트', '보드', '달력', '밑줄·메모', '저장한 글']);
  assert.deepEqual(barItems(['arsenal']).map(i => i.id), ['note', 'board', 'calendar', 'marks', 'feed', 'saved']);
});

test('READ-돌아보기자리: 제목 고르기는 전체 · 추천 · 아스날 · 돌아보기(기능 목록으로 빼기)', () => {
  assert.deepEqual(feedPicks(OPS).map(p => p.label), ['전체', '추천', '아스날', '돌아보기']);
  assert.deepEqual(feedPicks(['outside', 'arsenal']).map(p => p.label), ['전체', '추천', '아스날'], '돌아보기를 볼 수 없는 사람에게는 없다');
  assert.deepEqual(feedPicks(['full_app']).map(p => p.view), ['review']);
  assert.deepEqual(feedPicks(['arsenal']).map(p => p.view), ['arsenal']);
  assert.deepEqual(feedPicks([]), []);
});

test('지금 화면 → 눌린 칸(옛 주소 추천·아스날·돌아보기도 읽을 거리 칸, 노트 화면은 보기로)', () => {
  for (const v of ['outside', 'recs', 'arsenal', 'review']) assert.equal(barOf(v), 'feed');
  assert.equal(barOf('reading'), 'saved');
  assert.equal(barOf('reading', 'unread'), 'saved');
  for (const v of ['', 'folder', 'list', 'tag']) assert.equal(barOf('basket', v), 'note', `노트 보기 ${v || '(없음)'} = 노트 칸`);
  assert.equal(barOf('basket', 'board'), 'board');
  assert.equal(barOf('basket', 'calendar'), 'calendar');
  assert.equal(barOf('basket', 'highlight'), 'marks'); assert.equal(barOf('basket', 'comment'), 'marks');
  assert.equal(barOf('files'), null);
  assert.ok(isBarView('basket') && isBarView('reading') && !isBarView('files'));
  assert.deepEqual(['folder', 'board', 'calendar', 'highlight', 'comment'].map(tabOfNoteView), ['', 'board', 'calendar', 'marks', 'marks']);
  assert.equal(keepNoteView('nope'), ''); assert.equal(keepNoteView('tag'), 'tag');
});

test('칸 → 갈 곳: 노트 칸은 마지막 폴더·목록·태그, 밑줄·메모는 마지막 밑줄/메모(없으면 밑줄), 읽을 거리는 늘 추천(READ-추천기본)', () => {
  assert.deepEqual(targetOf('feed', {features: OPS}), {view: 'recs', noteView: ''});
  assert.deepEqual(targetOf('feed'), {view: 'recs', noteView: ''}, '서버 답을 모를 때도 추천');
  assert.deepEqual(targetOf('feed', {features: ['arsenal', 'full_app']}), {view: 'arsenal', noteView: ''}, '추천이 없는 사람은 있는 첫 칸');
  assert.deepEqual(targetOf('feed', {features: ['full_app']}), {view: 'review', noteView: ''});
  assert.equal(targetOf('feed', {features: []}), null);
  assert.deepEqual(targetOf('saved'), {view: 'reading', noteView: ''});
  assert.deepEqual(targetOf('note'), {view: 'basket', noteView: ''});
  assert.deepEqual(targetOf('note', {lastNote: 'tag'}), {view: 'basket', noteView: 'tag'});
  assert.deepEqual(targetOf('note', {lastNote: 'board'}), {view: 'basket', noteView: ''}, '보드는 노트 칸의 보기가 아니다');
  assert.deepEqual(targetOf('board'), {view: 'basket', noteView: 'board'});
  assert.deepEqual(targetOf('calendar'), {view: 'basket', noteView: 'calendar'});
  assert.deepEqual(targetOf('marks'), {view: 'basket', noteView: 'highlight'});
  assert.deepEqual(targetOf('marks', {lastMark: 'comment'}), {view: 'basket', noteView: 'comment'});
});

test('머리 제목(RLB1): 네 화면 모두 글자는 \'읽기\', 읽을 거리 칸만 옆 작은 고르기(고른 이름)', () => {
  assert.deepEqual(titleOf('outside'), {text: '읽기', pick: '전체'});
  assert.deepEqual(titleOf('recs'), {text: '읽기', pick: '추천'});
  assert.deepEqual(titleOf('arsenal'), {text: '읽기', pick: '아스날'});
  assert.deepEqual(titleOf('review'), {text: '읽기', pick: '돌아보기'});
  assert.deepEqual(titleOf('reading'), {text: '읽기', pick: ''});
  assert.equal(titleOf('files'), null);
  assert.ok(isReadView('recs') && !isReadView('files'));
});

test('[노트] 칸 안 6칸은 맨 위 하위 탭 줄 대신 아래 막대를 쓴다(menu-model bottomBar, MENU125b)', () => {
  assert.equal(ITEMS.find(i => i.id === 'note')?.bottomBar, true);
  assert.equal(ITEMS.some(i => i.id === 'read'), false);
});
