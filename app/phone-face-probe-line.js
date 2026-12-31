// PHOTO-사람 ① 시험판(설계 docs/design/photo-people.md 6절 ①): 설정 '폰·음성' 장의 '얼굴 묶기 시험' 줄(폰 앱 github 판에서만).
// 폰 앱이 최신 폰 사진 몇백 장을 앱 메모리에서만 얼굴 찾기 → 얼굴 숫자값 → 묶기 계산해 보고 숫자 요약만 보낸다(저장 없음).
// 이 화면은 앱 다리(KPTUAppShell)로 시작을 부탁하고 숫자를 보여 주기만 한다. 사진·얼굴·숫자값·사람 이름은 이 화면에 오지 않는다.
// 서버 허용 표의 기능 photo_people이 있는 작업공간에서만 줄을 그린다(결정 ① 본인 작업공간만. 화면 숨김은 보안이 아님 — 이 줄은 아무것도 저장하지 않는다).
import {actionRow, foldRow, groupHtml, infoRow} from './settings-list.mjs';
import {hasFeature} from './my-features.js';

const BRIDGE = 'KPTUAppShell';
const STATES = ['ready', 'running', 'done', 'access', 'busy'];
const STOP = {all: '최신 사진 다 봄', limit: '최신 300장까지', time: '8분 상한에서 멈춤', error: '오류로 멈춤', access: '사진 접근 없음'};
const SKIP = {small: '작음', turned: '돌아감', no_eyes: '눈 안 보임', low_res: '흐림'};

const int = x => (Number.isInteger(x) && x >= 0 ? x : 0);
const real = x => (typeof x === 'number' && Number.isFinite(x) ? x : null);

/** 앱이 보낸 글 → 상태 / 'none'(기능 없는 판) / null(이 줄 소식이 아님). 숫자·정해진 낱말만 받는다. */
export function probeState(data) {
  if (data === 'face:probe:none') return 'none';
  if (typeof data !== 'string' || !data.startsWith('face:probe:{')) return null;
  try {
    const v = JSON.parse(data.slice('face:probe:'.length));
    if (!STATES.includes(v?.state)) return null;
    const s = {state: v.state, done: int(v.done), total: int(v.total)};
    if (v.state !== 'done') return s;
    const skip = {};
    for (const k of Object.keys(SKIP)) skip[k] = int(v.skip?.[k]);
    const groups = (Array.isArray(v.groups) ? v.groups : []).slice(0, 10)
      .filter(g => real(g?.t) !== null).map(g => ({t: g.t, n: int(g.n), photos: int(g.photos), big: int(g.big)}));
    const battery = Array.isArray(v.battery) ? v.battery.map(x => (Number.isInteger(x) ? x : -1)).slice(0, 2) : [-1, -1];
    return {...s, model: v.model === true, photos: int(v.photos), withFace: int(v.withFace), faces: int(v.faces), kept: int(v.kept), skip,
      msPhoto: int(v.msPhoto), msDetect: int(v.msDetect), msEmbed: int(v.msEmbed), min5000: int(v.min5000),
      battery, mah: Number.isInteger(v.mah) ? v.mah : -1, modelMb: real(v.modelMb), apkMb: real(v.apkMb),
      flip: real(v.flip), other: real(v.other), groups, stop: Object.hasOwn(STOP, v.stop) ? v.stop : 'error'};
  } catch { return null; }
}

const num = n => n.toLocaleString('en-US');
const f2 = x => (x === null ? '–' : x.toFixed(2));

/** 시작 줄 아래 한 줄. */
export function probeDesc(s) {
  if (s.state === 'access') return '폰 사진 접근을 허용해야 시험할 수 있어요';
  if (s.state === 'running' || s.state === 'busy') return `보는 중 ${num(s.done)} / ${num(s.total)}장 · 저장 안 함`;
  if (s.state === 'done') return '다시 누르면 새로 시험해요 · 저장 안 함';
  return '최신 사진 300장으로 얼굴 묶기를 시험해요 · 앱 안에서만, 저장 안 함';
}

/** 결과 한 줄 요약(늘 보임). 임계값 0.45 줄(처음 값)을 대표로. */
export function resultSummary(s) {
  const g = s.groups.find(x => Math.abs(x.t - 0.45) < 1e-6) || s.groups[0];
  const head = `${num(s.photos)}장 중 얼굴 ${num(s.withFace)}장 · 한 장 ${num(s.msPhoto)}ms`;
  if (!s.model) return `${head} · 숫자값 모델 없음(얼굴 찾기만)`;
  return g ? `${head} · 묶음 ${g.n}개(${num(g.photos)}장)` : head;
}

/** 펴면 보이는 세부 줄(글자만). */
export function resultLines(s) {
  const skipText = Object.entries(SKIP).map(([k, w]) => `${w} ${s.skip[k]}`).join(' · ');
  const bat = s.battery[0] >= 0 && s.battery[1] >= 0 ? `${s.battery[0]}% → ${s.battery[1]}%` : '모름';
  const lines = [
    ['본 사진', `${num(s.photos)} / ${num(s.total)}장 · ${STOP[s.stop]}`],
    ['찾은 얼굴', `${num(s.faces)}개 · 숫자값 ${num(s.kept)}개 · 뺀 얼굴 ${skipText}`],
    ['시간', `한 장 ${num(s.msPhoto)}ms(찾기 ${num(s.msDetect)} · 숫자값 ${num(s.msEmbed)}/얼굴) · 5천 장 약 ${num(s.min5000)}분`],
    ['배터리', `${bat}${s.mah >= 0 ? ` · 약 ${num(s.mah)}mAh` : ''}`],
    ['크기', `숫자값 모델 ${s.modelMb === null ? '–' : `${f2(s.modelMb)}MB`} · 앱 ${s.apkMb === null ? '–' : `${f2(s.apkMb)}MB`}`],
  ];
  if (s.model) {
    lines.push(['같은 얼굴 검산', `좌우 뒤집기 거리 ${f2(s.flip)} · 다른 사진 얼굴 거리 ${f2(s.other)}`]);
    for (const g of s.groups) lines.push([`기준 ${g.t.toFixed(2)}`, `묶음 ${g.n}개 · ${num(g.photos)}장 · 가장 큰 묶음 ${g.big}`]);
  }
  return lines;
}

const linesHtml = lines => lines.map(([label, desc]) => infoRow({label, desc})).join('');

export function mountFaceProbeLine(host, win = window, {allowed} = {}) {
  if (!host || host.querySelector?.('[data-ps-face]')) return null;
  if (!/KPTUAndroid/i.test(win.navigator?.userAgent || '')) return null;
  const bridge = win[BRIDGE];
  if (!bridge || typeof bridge.postMessage !== 'function' || typeof bridge.addEventListener !== 'function') return null;
  const send = message => { try { bridge.postMessage(message); } catch { /* 다리가 사라진 화면 */ } };
  let state = null, result = null, ok = false;
  const render = () => {
    if (!ok || !state || state === 'none') { host.innerHTML = ''; return; }
    const busy = state.state === 'running' || state.state === 'busy';
    host.innerHTML = groupHtml([
      actionRow({label: '얼굴 묶기 시험', desc: probeDesc(state), disabled: busy || state.state === 'access', busy, attrs: {'data-ps-face': true}}),
      result ? foldRow({label: '시험 결과', desc: resultSummary(result), body: linesHtml(resultLines(result)), attrs: {'data-ps-face-result': true}}) : '',
    ], {title: '사람 묶기 시험'});
  };
  bridge.addEventListener('message', event => {
    const next = probeState(typeof event?.data === 'string' ? event.data : '');
    if (next === null) return;
    state = next;
    if (next !== 'none' && next.state === 'done') result = next;
    render();
  });
  host.addEventListener('click', event => {
    if (!event.target?.closest?.('[data-ps-face]') || !state || state === 'none') return;
    if (state.state === 'running' || state.state === 'busy' || state.state === 'access') return;
    state = {state: 'running', done: 0, total: 0};
    send('face:run');
    render();
  });
  // 서버 허용(photo_people)을 확인한 뒤에만 앱에 묻고 그린다 — 허용 전에 빈 줄이 먼저 그려졌다 사라지지 않게(한 번에 최종 모양).
  Promise.resolve(allowed ?? hasFeature(win.KPTURuntime, 'photo_people')).then(yes => {
    if (yes !== true) return;
    ok = true;
    send('face:state');
  }).catch(() => {});
  return host;
}
