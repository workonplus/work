// 영상 재생 한 곳(사진 크게 보기 photo-strip.js에서 꺼냄, 요청 4221·4246·4187): 칸 안에 기기 기본 재생 막대가 있는 <video>를 넣어 튼다.
// 사진 크게 보기(photo-strip.js)와 노트 첨부 영상(note-video.js — 식물 기록)이 함께 쓴다. 주소는 부르는 쪽이 메모리로 주고, 여기서는 저장하지 않는다.
// 요청 4221: 첫 장면을 이만큼 기다려도 안 오면 실패로 본다(도는 표시만 계속 두지 않음).
export const PLAY_WAIT_MS = 15000;
export const PLAY_FAIL = '재생하지 못했어요. ▶를 다시 눌러 보세요.';
// 받은 것 → {url, next}. next(있으면) = 이 주소를 못 틀 때 다음으로 시도할 원본(같은 모양).
export const playGot = got => (got && typeof got === 'object' ? {url: got.url || '', next: typeof got.next === 'function' ? got.next : null} : {url: got || '', next: null});
// host: <video>가 들어갈 칸. alive(): 아직 그 화면인가. same(): 아직 그 영상의 칸인가(다음 원본을 기다린 뒤 확인).
// onStart: 칸에 넣을 때, onWait: 다음 원본을 받을 때, onFail(글): 다 못 틀었을 때. errorText(error): 다음 원본을 못 받은 까닭.
export function playInto(host, {url, next}, opts) {
  const {className, poster = '', alive = () => true, same = () => true, onStart = () => {}, onWait = () => {}, onFail = () => {}, errorText = () => PLAY_FAIL} = opts;
  const v = document.createElement('video');
  // 요청 4221: 첫 장면이 오기 전에는 칸의 미리보기 그림을 그대로 보인다(기기 기본 회색 재생 그림 대신).
  v.className = className; v.controls = true; v.playsInline = true; v.preload = 'metadata';
  if (poster) v.poster = poster;
  v.src = url;
  // 재생 실패 알림: 오류가 나도, 오류 없이 첫 장면이 끝내 안 와도(도는 표시만 남는 경우) 다음 원본으로, 없으면 알린다.
  let done = false, wait = 0;
  const fail = () => {
    if (done) return; done = true; clearTimeout(wait);
    if (!alive() || !v.isConnected) return;
    v.pause?.(); v.removeAttribute('src'); v.load?.(); v.remove();
    if (!next) { onFail(PLAY_FAIL); return; }
    onWait();
    Promise.resolve().then(next).then(playGot).then(got => {
      if (!alive() || !same() || host.querySelector('video')) return;
      playInto(host, got, opts);
    }, error => { if (alive() && same()) onFail(errorText(error)); });
  };
  const ok = () => { if (!done) { done = true; clearTimeout(wait); } };
  v.addEventListener('error', fail, {once: true});
  v.addEventListener('loadeddata', ok, {once: true});
  wait = setTimeout(() => { if (!done && !(v.readyState >= 2)) fail(); }, PLAY_WAIT_MS);
  onStart(); host.append(v);
  v.play?.()?.catch?.(() => {});
  return v;
}
