// 공부 › 영어 말하기: 폰 앱에서 녹음할 수 있는 판 가리기, 앱 다리 글, 소리 종류가 서버가 받는 종류인지. 앱 쪽 조건은 MicRulesTest.kt.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {micBlock, micState, lostWhy, openMic, clipOf} from '../app/study/mic.js';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const win = (userAgent, more = {}) => ({navigator: {userAgent, mediaDevices: {getUserMedia() {}}}, MediaRecorder: class {}, ...more});
const APP = 'Mozilla/5.0 (Linux; Android 16; wv) KPTUAndroid/0.5.74 KPTUVoice/2 KPTUHealth/3 KPTUMic/1 KPTUIcon/1';

test('녹음할 수 있는 곳: 브라우저와 표시가 있는 폰 앱. 옛 앱·플레이 판은 까닭을 나눠 알린다', () => {
  assert.equal(micBlock(win('Mozilla/5.0 Chrome/140')), '');
  assert.equal(micBlock(win(APP)), '');
  assert.equal(micBlock(win(APP.replace('KPTUMic/1', 'KPTUMic/2'))), '');
  assert.equal(micBlock(win('X KPTUAndroid/0.5.73 KPTUVoice/2 KPTUHealth/3 KPTUIcon/1')), 'old');
  assert.equal(micBlock(win('X KPTUAndroid/0.5.74 KPTUVoice/1 KPTUIcon/1 WorkOnPlay')), 'play');
  assert.equal(micBlock({navigator: {userAgent: APP}}), 'none');
});

test('표시와 다리 글은 폰 앱(MicRules.kt)과 같은 낱말이고, 표시는 직접 받는 판에만 붙는다', () => {
  const kt = read('android-app/app/src/main/java/kr/or/kptu/work/MicRules.kt'), js = read('app/study/mic.js');
  assert.match(kt, /const val UA = " KPTUMic\/1"/);
  for (const word of ['mic:hello', 'mic:done', 'mic:state', 'mic:settings', 'mic:away']) { assert.ok(kt.includes(`"${word}"`), word); assert.ok(js.includes(`'${word}'`), word); }
  assert.ok(read('android-app/app/src/main/java/kr/or/kptu/work/MainActivity.kt').includes('${if (BuildConfig.WEB_MIC) MicRules.UA else ""}'));
});

test('거절한 까닭은 앱에 묻고, 다른 기능의 글은 넘긴다. 다리가 없으면 모름', async () => {
  const subs = new Set(), KPTUAppShell = {
    postMessage(t) { assert.equal(t, 'mic:state'); for (const d of ['voice:on:1', 'mic:state:??', 'mic:state:blocked']) for (const fn of [...subs]) fn({data: d}); },
    addEventListener: (_, fn) => subs.add(fn), removeEventListener: (_, fn) => subs.delete(fn),
  };
  assert.equal(await micState(win(APP, {KPTUAppShell})), 'blocked'); assert.equal(subs.size, 0);
  assert.equal(await micState(win(APP)), '');
  assert.equal(await micState(win('Mozilla/5.0 Chrome/140', {KPTUAppShell})), '');
});

test('허락을 묻는 사이 앱이 뒤로 갔으면 받은 마이크를 바로 놓는다', async () => {
  let stops = 0; const sent = [], track = {stop() { stops++; }};
  const w = win(APP, {document: {hidden: true}, KPTUAppShell: {postMessage: t => sent.push(t), addEventListener() {}}});
  w.navigator.mediaDevices.getUserMedia = async () => ({getTracks: () => [track]});
  await assert.rejects(openMic(w), {name: 'AbortError', away: true});
  assert.equal(stops, 1); assert.deepEqual(sent, ['mic:hello', 'mic:done']);
});

test('마이크가 꺼진 까닭은 아는 때만 말한다', async () => {
  const shell = state => { const subs = new Set(); return {postMessage() { for (const fn of [...subs]) fn({data: `mic:state:${state}`}); }, addEventListener: (_, fn) => subs.add(fn), removeEventListener: (_, fn) => subs.delete(fn)}; };
  const at = (state, hidden) => win(APP, {document: {hidden}, KPTUAppShell: shell(state)});
  assert.equal(await lostWhy('app', at('busy', false)), 'taken'); assert.equal(await lostWhy('app', at('busy', true)), 'taken');
  assert.equal(await lostWhy('app', at('on', true)), 'away'); assert.equal(await lostWhy('app', at('on', false)), 'off');
  assert.equal(await lostWhy('away', at('on', false)), 'away'); assert.equal(await lostWhy('', at('busy', false)), 'off');
});

test('웹뷰·브라우저가 주는 소리 종류는 모두 서버가 받는 셋(webm·mp4·ogg) 안이다', async () => {
  const types = [...read('app/study/mic.js').match(/const TYPES = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  assert.ok(types.length >= 3 && types[0].startsWith('audio/webm'));
  const server = read('supabase/functions/ai-assist/study.ts');
  globalThis.FileReader = class { readAsDataURL() { this.result = 'data:x;base64,AAAA'; this.onload(); } };
  try {
    for (const type of types) { const c = await clipOf({blob: {type}, sec: 3}); assert.ok(type.includes(c.type), type); assert.match(server, new RegExp(`\\[[^\\]]*"${c.type}"[^\\]]*\\]\\.includes\\(String\\(c\\.type\\)\\)`)); }
  } finally { delete globalThis.FileReader; }
});
