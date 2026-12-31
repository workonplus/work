// S73-132 PHOTO-찾는말 ④: 내 프로필 '폰 사진 찾는 말 만들기' 스위치 줄(app/phone-photo-words-line.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {wordsState, wordsDesc, lastText, mountPhotoWordsLine} from '../app/phone-photo-words-line.js';

class El {
  constructor(doc) { this.ownerDocument = doc; this.innerHTML = ''; this.listeners = {}; }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  querySelector(sel) { const m = /^\[([a-z-]+)\]$/.exec(sel); return m && this.innerHTML.includes(m[1]) ? {sel} : null; }
}
function setup(ua) {
  const doc = {listeners: {}, visibilityState: 'visible', addEventListener(t, fn) { this.listeners[t] = fn; }};
  const sent = [];
  let onMessage = null;
  const win = {navigator: {userAgent: ua}, document: doc, KPTUAppShell: {postMessage: m => sent.push(m), addEventListener: (t, fn) => { onMessage = fn; }}};
  const host = new El(doc);
  return {doc, win, host, sent, message: data => onMessage({data})};
}
const toggle = (s, checked) => s.host.listeners.change({target: {closest: sel => (sel === '[data-ps-words]' ? {checked} : null)}});
const st = (on, ready, done, total) => `words:state:${JSON.stringify({on, ready, done, total})}`;

test('wordsState는 앱이 보낸 상태 글만 읽는다(켬·준비·장수)', () => {
  assert.deepEqual(wordsState(st(true, 'ok', 3, 10)), {on: true, ready: 'ok', done: 3, total: 10});
  assert.deepEqual(wordsState(st(true, 'ok', 12, 10)), {on: true, ready: 'ok', done: 10, total: 10});
  assert.equal(wordsState('words:state:none'), 'none');
  assert.equal(wordsState(st(true, 'x', 0, 0)), null);
  assert.equal(wordsState('words:state:{bad'), null);
  assert.equal(wordsState('widget:status:on'), null);
});

test('줄 글: 진행 숫자·다 됨·꺼짐·로그인·사진 접근', () => {
  assert.equal(wordsDesc({on: true, ready: 'ok', done: 1240, total: 5600}), '1,240 / 5,600장 찾는 말 만듦 · 천천히 이어서');
  assert.match(wordsDesc({on: true, ready: 'ok', done: 5, total: 5}), /^5장 모두 찾는 말 만듦/);
  assert.match(wordsDesc({on: false, ready: 'ok', done: 0, total: 5}), /^꺼짐/);
  assert.match(wordsDesc({on: true, ready: 'signin', done: 0, total: 0}), /폰 위젯 로그인/);
  assert.match(wordsDesc({on: true, ready: 'access', done: 0, total: 0}), /사진 접근/);
  // ui-words: 버린 말(태그·키워드·검색어·색인)을 쓰지 않는다.
  const src = readFileSync(new URL('../app/phone-photo-words-line.js', import.meta.url), 'utf8');
  for (const w of ['태그', '키워드', '검색어', '색인']) assert.ok(!src.includes(`'${w}`) && !src.includes(` ${w}`), w);
});

test('멈춤 기록(요청 #3653): 마지막 실행 끝 모양·시각을 진행 줄에 한 줄로 — 모르는 이름·시각은 버린다', () => {
  const at = new Date(2026, 11, 9, 16, 5).getTime();
  const msg = (last, t) => `words:state:${JSON.stringify({on: true, ready: 'ok', done: 3, total: 10, last, at: t})}`;
  assert.deepEqual(wordsState(msg('send', at)), {on: true, ready: 'ok', done: 3, total: 10, last: 'send', at});
  assert.deepEqual(wordsState(msg('x', at)), {on: true, ready: 'ok', done: 3, total: 10});
  assert.deepEqual(wordsState(msg('send', -1)), {on: true, ready: 'ok', done: 3, total: 10});
  assert.equal(wordsDesc(wordsState(msg('send', at))), '3 / 10장 찾는 말 만듦 · 마지막 12/9 16:05 서버 저장 실패 · 다시 시도');
  assert.equal(wordsDesc(wordsState(msg('more', at))), '3 / 10장 찾는 말 만듦 · 마지막 12/9 16:05 이어 하는 중');
  for (const code of ['done', 'more', 'send', 'list', 'model', 'error', 'signout', 'blocked', 'busy']) {
    assert.match(lastText(wordsState(msg(code, at))), /^마지막 12\/9 16:05 \S/, code);
  }
  // 옛 앱(기록 없음)은 전과 같다.
  assert.equal(wordsDesc(wordsState(st(true, 'ok', 3, 10))), '3 / 10장 찾는 말 만듦 · 천천히 이어서');
});

test('웹 브라우저에서는 줄을 붙이지 않는다', () => {
  const s = setup('Mozilla/5.0 Chrome');
  assert.equal(mountPhotoWordsLine(s.host, s.win), null);
  assert.deepEqual(s.sent, []);
});

test('앱에서는 상태를 묻고 답이 온 뒤 한 번에 스위치 줄(기본 켬)을 그린다 — 바꾸면 words:on/off만 보낸다', () => {
  const s = setup('Mozilla/5.0 KPTUAndroid/0.5.36');
  assert.ok(mountPhotoWordsLine(s.host, s.win));
  assert.deepEqual(s.sent, ['words:state']);
  assert.equal(s.host.innerHTML, '', '답이 오기 전에는 아무 줄도 없다');
  s.message(st(true, 'ok', 3, 10));
  assert.match(s.host.innerHTML, /폰 사진 찾는 말 만들기/);
  assert.match(s.host.innerHTML, /data-ps-words checked/);
  assert.match(s.host.innerHTML, /3 \/ 10장/);
  toggle(s, false);
  assert.deepEqual(s.sent, ['words:state', 'words:off']);
  assert.match(s.host.innerHTML, /data-ps-words disabled/, '보내는 중에는 막는다(켬 표시가 꺼짐으로 바로 바뀜)');
  toggle(s, true);
  assert.deepEqual(s.sent, ['words:state', 'words:off'], '보내는 중에는 다시 보내지 않는다');
  s.message(st(false, 'ok', 3, 10));
  assert.doesNotMatch(s.host.innerHTML, /checked/);
  toggle(s, true);
  assert.equal(s.sent.at(-1), 'words:on');
  s.doc.listeners.visibilitychange();
  assert.equal(s.sent.at(-1), 'words:state');
});

test('기능이 없는 판(none)·옛 앱(답 없음)은 줄을 그리지 않는다', () => {
  const s = setup('Mozilla/5.0 KPTUAndroid/0.5.36 WorkOnPlay');
  mountPhotoWordsLine(s.host, s.win);
  s.message('words:state:none');
  assert.equal(s.host.innerHTML, '');
  toggle(s, true);
  assert.deepEqual(s.sent, ['words:state']);
});

test('앱 다리는 words: 글을 허용 Origin 최상위 화면에서만 받고, 프로필 계정 장에 자리가 있다', () => {
  const kt = readFileSync(new URL('../android-app/app/src/main/java/kr/or/kptu/work/MainActivity.kt', import.meta.url), 'utf8');
  assert.match(kt, /if \(!isMainFrame \|\| sourceOrigin\.toString\(\) !in ShellRules\.ALLOWED_ORIGINS\) return@addWebMessageListener[\s\S]*data\.startsWith\("words:"\)\) onPhotoWordsMessage/);
  const ps = readFileSync(new URL('../app/settings-view.js', import.meta.url), 'utf8');
  assert.match(ps, /<div data-ps-phone-words><\/div>/);
  assert.match(ps, /phone-photo-words-line\.js'\)\.then\(m=>m\.mountPhotoWordsLine/);
});
