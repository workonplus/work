// REC-말로남기기 '직접 끌 때까지 듣기'(요청 #5457): 듣는 동안 글 모으기(voice-hear.mjs)·브라우저 이어 듣기(voice-listen.js)·폰 앱 다리 2판 글.
import test from 'node:test';
import assert from 'node:assert/strict';
import {newHear, hearPart, hearFinal, hearSettle, hearEdit, hearAny, hearText, overMax, capText, webFail, canResume, bridgeHear, OFF_TEXT} from '../app/voice-hear.mjs';
import {listenWeb} from '../app/voice-listen.js';
import {VOICE_MAX, bridgeVersion, voiceWay} from '../app/voice-model.mjs';
import {isVoiceMessage, startWidgetWrite} from '../app/phone-widget-write.js';

test('부분 말은 통째로 갈아 끼우고, 확정은 한 번만 더하고, 앞 글은 지워지지 않는다', () => {
  const h = newHear('앞 글');
  hearPart(h, '오늘'); hearPart(h, '오늘 회의');
  assert.equal(hearText(h), '앞 글 오늘 회의');
  hearFinal(h, '오늘 회의는');
  hearPart(h, '두');
  assert.equal(hearText(h), '앞 글 오늘 회의는 두');
  hearSettle(h); // 확정 없이 끝나도 보이던 말은 남는다
  assert.equal(hearText(h), '앞 글 오늘 회의는 두');
  hearFinal(h, '시 시작');
  assert.equal(hearText(h), '앞 글 오늘 회의는 두 시 시작');
  assert.equal(hearAny(newHear('앞 글')), false);
});

test('듣는 동안 고친 글은 바탕이 되고, 말하던 토막은 이미 보인 낱말을 빼고 뒤만 붙는다', () => {
  const h = newHear('');
  hearPart(h, '저녁 운동');
  hearEdit(h, '저녁 산책');
  hearPart(h, '저녁 운동 삼십 분');
  assert.equal(hearText(h), '저녁 산책 삼십 분');
  hearFinal(h, '저녁 운동 30분 함');
  assert.equal(hearText(h), '저녁 산책 30분 함');
  hearFinal(h, '저녁 먹음'); // 다음 토막은 빼지 않는다
  assert.equal(hearText(h), '저녁 산책 30분 함 저녁 먹음');
  assert.equal(hearText(hearFinal(newHear('첫 줄\n'), '둘째')), '첫 줄\n둘째');
});

test('상한: 넘으면 알 수 있고 상한까지만 자른다', () => {
  const h = hearFinal(newHear('가'.repeat(VOICE_MAX - 2)), '나다라');
  assert.equal(overMax(hearText(h)), true);
  assert.equal([...capText(hearText(h))].length, VOICE_MAX);
  assert.equal(overMax('가'.repeat(VOICE_MAX)), false);
  assert.match(OFF_TEXT.max, /4,000자/);
});

test('폰 앱 다리 2판 글 모양', () => {
  assert.deepEqual(bridgeHear('voice:open'), {kind: 'open'});
  assert.deepEqual(bridgeHear('voice:on:3'), {kind: 'on', n: 3});
  assert.deepEqual(bridgeHear('voice:part:3:"오늘 \\u003c회의\\u003e"'), {kind: 'part', n: 3, text: '오늘 <회의>'});
  assert.deepEqual(bridgeHear('voice:part:3:""'), {kind: 'part', n: 3, text: ''});
  assert.deepEqual(bridgeHear('voice:final:12:"끝"'), {kind: 'final', n: 12, text: '끝'});
  assert.deepEqual(bridgeHear('voice:off:3:away'), {kind: 'off', n: 3, why: 'away'});
  for (const bad of ['voice:on', 'voice:on:x', 'voice:on:3:x', 'voice:off:3', 'voice:off:3:A<b', 'voice:part:3', 'voice:part:3:oops', 'voice:part:3:{"a":1}', 'voice:text:"a"', 'voice:listen:2:3', null, 3]) assert.equal(bridgeHear(bad), null, String(bad));
  for (const ok of ['voice:open', 'voice:on:1', 'voice:part:1:"a"', 'voice:final:1:"a"', 'voice:off:1:stop']) assert.equal(isVoiceMessage(ok), true, ok);
  for (const no of ['voice:opened', 'voice:on:', 'voice:stop:1', 'voice:listen:2:1', 'voice:hello:2']) assert.equal(isVoiceMessage(no), false, no);
});

test('앱 판: 옛 앱(1)은 지금처럼 시스템 창, 새 앱(2)은 이어 듣기. 새 앱에만 voice:hello:2를 write:hello보다 먼저 보낸다', () => {
  const nav = userAgent => ({navigator: {userAgent}});
  assert.equal(bridgeVersion(nav('X KPTUAndroid/0.5.72 KPTUVoice/1')), 1);
  assert.equal(bridgeVersion(nav('X KPTUAndroid/0.5.73 KPTUVoice/2 KPTUHealth/1')), 2);
  assert.equal(bridgeVersion(nav('X KPTUAndroid/0.5.47')), 0);
  assert.equal(bridgeVersion(nav('X Chrome KPTUVoice/2')), 0);
  assert.equal(voiceWay(nav('X KPTUAndroid/0.5.73 KPTUVoice/2')), 'app');
  const sent = ua => {
    const out = [];
    startWidgetWrite({...nav(ua), location: {href: 'https://x.invalid/app/'}, KPTUAppShell: {postMessage: m => out.push(m), addEventListener() {}}});
    return out;
  };
  assert.deepEqual(sent('KPTUAndroid/0.5.72 KPTUVoice/1'), ['write:hello']);
  assert.deepEqual(sent('KPTUAndroid/0.5.73 KPTUVoice/2'), ['voice:hello:2', 'write:hello']);
});

// 가짜 브라우저 받아쓰기: 만든 것마다 all에 남고, 시험이 결과·끝을 준다.
function fakeWin({ua = 'Chrome PC', startThrows = false} = {}) {
  const all = [], timers = [];
  class Rec {
    constructor() { all.push(this); this.log = []; }
    start() { this.log.push('start'); if (startThrows) throw new Error('busy'); }
    stop() { this.log.push('stop'); }
    abort() { this.log.push('abort'); }
    say(...list) { this.onresult({results: list.map(([transcript, isFinal]) => Object.assign([{transcript}], {isFinal}))}); }
    end(error) { if (error) this.onerror({error}); this.onend(); }
  }
  return {all, timers, navigator: {userAgent: ua}, SpeechRecognition: Rec,
    setTimeout: (fn, ms) => { timers.push({fn, ms}); return timers.length; }, clearTimeout: id => { if (id) timers[id - 1].fn = () => {}; }};
}
function run(win, base = '') {
  const hear = newHear(base), offs = [];
  const ctrl = listenWeb({hear, onText() {}, onOff: why => offs.push(why), win});
  return {hear, offs, ctrl, last: () => win.all.at(-1)};
}

test('말이 끊겨 브라우저가 끝내도 이어 듣는다: 앞 글이 남고 같은 말이 두 번 들어가지 않는다', () => {
  const win = fakeWin(), r = run(win, '앞');
  assert.equal(r.last().continuous, true);
  r.last().say(['하나', true], ['두', false]);
  r.last().say(['하나', true], ['둘', true]); // 같은 확정이 다시 실려 와도 한 번만
  r.last().end();
  assert.equal(win.all.length, 2);
  r.last().say(['셋', false]);
  r.last().end('no-speech'); // 확정 없이 끝나도 남는다
  assert.equal(win.all.length, 3);
  assert.equal(hearText(r.hear), '앞 하나 둘 셋');
  win.all[0].say(['늦은 말', true]); // 지난 받아쓰기의 늦은 글은 버린다
  assert.equal(hearText(r.hear), '앞 하나 둘 셋');
  assert.deepEqual(r.offs, []);
});

test('[그만]: 마지막 말까지 받고 한 번만 끝난다. 브라우저가 답하지 않아도 끝난다', () => {
  const win = fakeWin(), r = run(win);
  r.last().say(['마지막', false]);
  r.ctrl.stop(); r.ctrl.stop();
  assert.deepEqual(r.last().log, ['start', 'stop']);
  r.last().say(['마지막 말', true]); r.last().end();
  assert.deepEqual(r.offs, ['stop']);
  assert.equal(hearText(r.hear), '마지막 말');
  assert.equal(win.all.length, 1);
  const w2 = fakeWin(), r2 = run(w2);
  r2.last().say(['그대로', false]); r2.ctrl.stop(); w2.timers.at(-1).fn();
  assert.deepEqual(r2.offs, ['stop']);
  assert.equal(hearText(r2.hear), '그대로');
});

test('권한 거절·네트워크·마이크 오류는 다시 시작하지 않는다. 바로 끝나기만 되풀이해도 멈춘다', () => {
  for (const [error, why] of [['not-allowed', 'deny'], ['service-not-allowed', 'deny'], ['network', 'net'], ['audio-capture', 'error'], ['aborted', 'error']]) {
    const win = fakeWin(), r = run(win);
    r.last().end(error);
    assert.deepEqual(r.offs, [why], error);
    assert.equal(win.all.length, 1, error);
  }
  assert.equal(webFail('no-speech'), 'go');
  assert.equal(canResume('deny'), false); assert.equal(canResume('net'), true); assert.equal(canResume('max'), false);
  const win = fakeWin(), r = run(win);
  for (let i = 0; i < 10 && !r.offs.length; i++) { r.last().end(); if (!r.offs.length) win.timers.at(-1).fn(); }
  assert.deepEqual(r.offs, ['error']);
  assert.equal(win.all.length, 4);
  const w3 = fakeWin({startThrows: true}); assert.deepEqual(run(w3).offs, ['error']);
});

test('안드로이드 브라우저는 한 토막씩(continuous 끔), abort는 아무것도 알리지 않는다', () => {
  const win = fakeWin({ua: 'Mozilla/5.0 (Linux; Android 14) SamsungBrowser/27'}), r = run(win);
  assert.equal(r.last().continuous, false);
  r.last().say(['한 토막', true]);
  r.ctrl.abort();
  assert.deepEqual(r.offs, []);
  assert.ok(r.last().log.includes('abort'));
  r.last().end();
  assert.equal(win.all.length, 1);
});

test('듣는 동안만 화면을 켜 두고, 끝나면 푼다(늦게 받아도 푼다)', async () => {
  for (const late of [false, true]) {
    let give, released = 0;
    const win = fakeWin(); win.navigator.wakeLock = {request: () => new Promise(ok => { give = () => ok({release: async () => { released++; }}); })};
    const r = run(win);
    if (!late) { give(); await new Promise(setImmediate); assert.equal(released, 0); }
    r.ctrl.abort();
    if (late) give();
    await new Promise(setImmediate);
    assert.equal(released, 1);
  }
});

test('폰 앱 글은 온 차례대로 넘긴다: 앞 글이 화면 준비를 기다리는 동안 온 뒤 글이 앞지르지 않는다', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../app/phone-widget-write.js', import.meta.url), 'utf8');
  assert.match(src, /voiceLine = voiceLine\.then\(\(\) => openVoice\(data\)\)/);
  let hear; const seen = [], waits = [];
  const win = {navigator: {userAgent: 'KPTUAndroid/0.5.73 KPTUVoice/2'}, location: {href: 'https://x.invalid/app/'}, KPTUAppShell: {postMessage() {}, addEventListener: (_, fn) => { hear = fn; }}};
  Object.defineProperty(win, '__KPTU_TEAM_READY_STATE__', {get() { seen.push('look'); return 'loading'; }});
  startWidgetWrite(win, {wait: () => new Promise(ok => waits.push(ok)), tries: 1});
  hear({data: 'voice:final:1:"마지막"'}); hear({data: 'voice:off:1:stop'});
  await new Promise(setImmediate);
  assert.equal(waits.length, 1, '앞 글이 끝날 때까지 뒤 글은 시작하지 않는다');
  waits[0](); await new Promise(setImmediate);
  assert.equal(waits.length, 2);
  waits[1]();
});
