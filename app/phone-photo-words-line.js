// S73-132 PHOTO-찾는말 ④: 내 프로필 '계정' 장의 '폰 사진 찾는 말 만들기' 스위치 줄(폰 앱에서만).
// 설계 docs/design/photo-search-index.md 4-2절, 결정 docs/design/approved/photo-search-index.md(기본 켬).
// 폰 앱이 폰 안에서(ML Kit, 기기 안 모델) 폰 사진에 찾는 말을 붙여 서버 목록(app_photo_words)에 낱말만 넣는다. 사진은 폰 밖으로 나가지 않는다.
// 스위치 값·진행 숫자의 원본은 폰 앱이다(이 폰의 뒤 작업 설정). 이 화면은 앱 다리(KPTUAppShell)로 묻고 바꾸기만 하고, 따로 저장하지 않는다.
// 앱이 'words:state:none'(이 기능이 없는 판)이거나 답이 없으면(옛 앱) 아무 줄도 그리지 않는다.
import {groupHtml, switchRow} from './settings-list.mjs';

const BRIDGE = 'KPTUAppShell';
const READY = ['ok', 'signin', 'access'];
// 멈춤 기록(요청 3653번): 앱이 보낸 마지막 실행의 끝 모양 이름(PhotoWordsRules.End.code와 같음) → 한 줄 글.
const LAST = {
  done: '다 봄',
  more: '이어 하는 중',
  send: '서버 저장 실패 · 다시 시도',
  list: '사진 목록 못 읽음 · 다시 시도',
  model: '사진 뜻 모델 못 엶 · 다시 시도',
  error: '오류 · 다시 시도',
  signout: '위젯 로그인 풀림',
  blocked: '멈춤',
  denied: '이 계정에서는 만들지 않음',
  busy: '도는 중',
};

/** 앱이 보낸 글 → 상태 {on, ready, done, total} / 'none'(기능 없음) / null(이 줄 소식이 아님). */
export function wordsState(data) {
  if (data === 'words:state:none') return 'none';
  if (typeof data !== 'string' || !data.startsWith('words:state:{')) return null;
  try {
    const v = JSON.parse(data.slice('words:state:'.length));
    const n = x => (Number.isInteger(x) && x >= 0 ? x : 0);
    if (typeof v?.on !== 'boolean' || !READY.includes(v.ready)) return null;
    const total = n(v.total);
    const s = {on: v.on, ready: v.ready, done: Math.min(n(v.done), total), total};
    if (Object.hasOwn(LAST, v.last) && Number.isInteger(v.at) && v.at > 0) { s.last = v.last; s.at = v.at; }
    return s;
  } catch { return null; }
}

const num = n => n.toLocaleString('en-US');
const two = n => String(n).padStart(2, '0');
/** 마지막 실행 한 줄: '마지막 12/9 16:20 서버 저장 실패 · 다시 시도'(폰 시각). */
export function lastText(s) {
  if (!s.last) return '';
  const d = new Date(s.at);
  return `마지막 ${d.getMonth() + 1}/${d.getDate()} ${two(d.getHours())}:${two(d.getMinutes())} ${LAST[s.last]}`;
}

/** 스위치 아래 한 줄. */
export function wordsDesc(s) {
  if (!s.on) return '꺼짐 · 이미 만든 찾는 말은 그대로';
  if (s.ready === 'access') return '폰 사진 접근을 허용해야 만들어요';
  if (s.ready === 'signin') return '폰 위젯 로그인이 있어야 만들어요';
  if (s.total > 0 && s.done >= s.total) return `${num(s.total)}장 모두 찾는 말 만듦 · 새 사진도 이어서`;
  return `${num(s.done)} / ${num(s.total)}장 찾는 말 만듦 · ${lastText(s) || '천천히 이어서'}`;
}

export function mountPhotoWordsLine(host, win = window) {
  if (!host || host.querySelector?.('[data-ps-words]')) return null;
  if (!/KPTUAndroid/i.test(win.navigator?.userAgent || '')) return null;
  const bridge = win[BRIDGE];
  if (!bridge || typeof bridge.postMessage !== 'function' || typeof bridge.addEventListener !== 'function') return null;
  const doc = host.ownerDocument || win.document;
  const send = message => { try { bridge.postMessage(message); } catch { /* 다리가 사라진 화면 */ } };
  let state = null, busy = false;
  const render = () => {
    if (!state || state === 'none') { host.innerHTML = ''; return; }
    host.innerHTML = groupHtml([
      switchRow({label: '폰 사진 찾는 말 만들기', desc: wordsDesc(state), checked: state.on, disabled: busy, attrs: {'data-ps-words': true}}),
    ], {title: '폰 사진'});
  };
  bridge.addEventListener('message', event => {
    const next = wordsState(typeof event?.data === 'string' ? event.data : '');
    if (next !== null) { state = next; busy = false; render(); }
  });
  host.addEventListener('change', event => {
    const box = event.target?.closest?.('[data-ps-words]');
    if (!box || busy || !state || state === 'none') return;
    busy = true;
    state = {...state, on: box.checked === true};
    send(state.on ? 'words:on' : 'words:off');
    render();
  });
  // 프로필을 다시 볼 때(앱으로 돌아옴) 숫자가 바뀌었을 수 있다: 다시 묻는다.
  doc.addEventListener?.('visibilitychange', () => { if (doc.visibilityState === 'visible') send('words:state'); });
  send('words:state');
  return host;
}
