// PHOTO-사람 ① 시험판: 내 프로필 '얼굴 묶기 시험' 줄(app/phone-face-probe-line.js). 시험 자료는 합성 숫자만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {probeState, probeDesc, resultSummary, resultLines, mountFaceProbeLine} from '../app/phone-face-probe-line.js';

class El {
  constructor() { this.innerHTML = ''; this.listeners = {}; }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  querySelector(sel) { const m = /^\[([a-z-]+)\]$/.exec(sel); return m && this.innerHTML.includes(m[1]) ? {sel} : null; }
}
function setup(ua = 'Mozilla/5.0 KPTUAndroid') {
  const sent = [];
  let onMessage = null;
  const win = {navigator: {userAgent: ua}, KPTUAppShell: {postMessage: m => sent.push(m), addEventListener: (t, fn) => { onMessage = fn; }}};
  return {win, host: new El(), sent, message: data => onMessage({data})};
}
const tick = () => new Promise(r => setTimeout(r, 0));
const done = extra => `face:probe:${JSON.stringify({
  state: 'done', done: 300, total: 300, model: true, photos: 300, withFace: 120, faces: 200, kept: 150,
  skip: {small: 30, turned: 20, no_eyes: 0, low_res: 0}, msPhoto: 200, msDetect: 150, msEmbed: 20, min5000: 16,
  battery: [80, 79], mah: 25, modelMb: 4.9, apkMb: 250.5, flip: 0.12, other: 0.9,
  groups: [{t: 0.4, n: 9, photos: 70, big: 20}, {t: 0.45, n: 7, photos: 90, big: 30}], stop: 'limit', ...extra,
})}`;

test('probeState는 앱 글의 숫자·정해진 낱말만 받는다', () => {
  assert.equal(probeState('face:probe:none'), 'none');
  assert.deepEqual(probeState('face:probe:{"state":"running","done":10,"total":300}'), {state: 'running', done: 10, total: 300});
  assert.equal(probeState('face:probe:{"state":"odd"}'), null);
  assert.equal(probeState('face:probe:{bad'), null);
  assert.equal(probeState('words:state:none'), null);
  const s = probeState(done({stop: '가짜사람1', withFace: -3, flip: 'x'}));
  assert.equal(s.stop, 'error');
  assert.equal(s.withFace, 0);
  assert.equal(s.flip, null);
  assert.equal(s.groups.length, 2);
});

test('요약 한 줄·세부 줄: 묶음 수·사진 수·시간·배터리·크기·검산', () => {
  const s = probeState(done());
  assert.equal(resultSummary(s), '300장 중 얼굴 120장 · 한 장 200ms · 묶음 7개(90장)');
  const lines = Object.fromEntries(resultLines(s));
  assert.match(lines['본 사진'], /최신 300장까지/);
  assert.match(lines['시간'], /5천 장 약 16분/);
  assert.equal(lines['배터리'], '80% → 79% · 약 25mAh');
  assert.match(lines['크기'], /숫자값 모델 4\.90MB · 앱 250\.50MB/);
  assert.match(lines['같은 얼굴 검산'], /0\.12 .* 0\.90/);
  assert.match(lines['기준 0.45'], /묶음 7개 · 90장 · 가장 큰 묶음 30/);
  const noModel = probeState(done({model: false}));
  assert.match(resultSummary(noModel), /숫자값 모델 없음/);
  assert.ok(!resultLines(noModel).some(([k]) => k.startsWith('기준')));
  assert.match(probeDesc({state: 'access'}), /사진 접근/);
  assert.match(probeDesc({state: 'running', done: 40, total: 300}), /40 \/ 300장/);
});

test('웹 브라우저·다리 없음·허용 없음이면 줄을 그리지 않고 앱에 묻지도 않는다', async () => {
  const web = setup('Mozilla/5.0 Chrome');
  assert.equal(mountFaceProbeLine(web.host, web.win, {allowed: true}), null);
  const no = setup();
  mountFaceProbeLine(no.host, no.win, {allowed: false});
  await tick();
  assert.deepEqual(no.sent, []);
  no.message(done());
  assert.equal(no.host.innerHTML, '');
});

test('허용되면 상태를 묻고, 눌러 시작 → 진행 → 결과 접는 줄', async () => {
  const s = setup();
  mountFaceProbeLine(s.host, s.win, {allowed: true});
  await tick();
  assert.deepEqual(s.sent, ['face:state']);
  s.message('face:probe:{"state":"ready","done":0,"total":0}');
  assert.match(s.host.innerHTML, /얼굴 묶기 시험/);
  assert.ok(!s.host.innerHTML.includes('data-ps-face-result'));
  s.host.listeners.click({target: {closest: sel => (sel === '[data-ps-face]' ? {} : null)}});
  assert.deepEqual(s.sent, ['face:state', 'face:run']);
  assert.match(s.host.innerHTML, /aria-busy/);
  // 도는 중에는 다시 눌러도 보내지 않는다
  s.host.listeners.click({target: {closest: () => ({})}});
  assert.equal(s.sent.length, 2);
  s.message(done());
  assert.match(s.host.innerHTML, /data-ps-face-result/);
  assert.match(s.host.innerHTML, /묶음 7개\(90장\)/);
  s.message('face:probe:none');
  assert.equal(s.host.innerHTML, '');
});

test('사진·얼굴·숫자값·이름을 받는 칸이 없고 저장하지 않는다', () => {
  const src = readFileSync(new URL('../app/phone-face-probe-line.js', import.meta.url), 'utf8');
  // 기기 저장 이름은 브라우저 저장 감사(browser-storage-audit)가 줄로 잡지 않게 이어 붙여 만든다.
  const stores = ['local', 'session'].map(w => `${w}Stor` + 'age').concat(['indexed' + 'DB']);
  for (const bad of [...stores, '/rest/v1', 'rt.api', 'embedding', 'item_key']) assert.ok(!src.includes(bad), bad);
  // 서버 허용 기능 이름
  assert.match(src, /'photo_people'/);
  // ui-words: 버린 말을 쓰지 않는다
  for (const w of ['얼굴인식', 'AI 인식', '태그', '꼬리표']) assert.ok(!src.includes(w), w);
  const ps = readFileSync(new URL('../app/settings-view.js', import.meta.url), 'utf8');
  assert.match(ps, /<div data-ps-phone-face><\/div>/);
  assert.match(ps, /phone-face-probe-line\.js/);
});
