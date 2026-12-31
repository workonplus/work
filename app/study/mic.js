// STUDY-TAB 말하기 답 녹음(사용자 결정 2026-12-30: 문제를 보고 시간에 맞춰 말한 답을 녹음해 채점받기). 앱에서 마이크를 쥐는 곳은 이 파일 하나다.
// 2026-12-09 '녹음은 앱 밖에서만'(업무 녹음)은 그대로다 — 이 녹음은 문제 하나의 답(1분 안쪽)뿐이고, 받아쓰기 요청에만 싣고 저장하지 않는다.
// 문제를 푸는 동안만 마이크를 쥐고, 끝나거나 화면을 떠나면 바로 놓는다.
import {speechTimes} from '../study-model.mjs';

const TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
const agent = win => String(win.navigator?.userAgent || '');
export const inApp = (win = window) => /KPTUAndroid/i.test(agent(win));
/** 지금 화면에서 녹음할 수 있는가: '' 됨, 'old' 마이크를 빌려 주지 않는 옛 폰 앱(표시 KPTUMic 없음), 'play' 플레이 판(마이크 권한 없음), 'none' 녹음 부품 없는 브라우저. */
export function micBlock(win = window) {
  if (inApp(win) && /WorkOnPlay/.test(agent(win))) return 'play';
  if (inApp(win) && !/\bKPTUMic\/[1-9]/.test(agent(win))) return 'old';
  return win.navigator?.mediaDevices?.getUserMedia && win.MediaRecorder ? '' : 'none';
}
// 폰 앱 다리(앱 쪽 MicRules.kt와 같은 낱말). 우리 앱 주소의 맨 위 화면에만 보인다.
const bridge = win => { const b = inApp(win) ? win.KPTUAppShell : null; return b && typeof b.postMessage === 'function' && typeof b.addEventListener === 'function' ? b : null; };
const tell = (b, text) => { try { b?.postMessage(text); } catch { /* 다리가 사라진 화면 */ } };
/** 폰 앱이 마이크를 거절한 까닭: 'ask' 다시 누르면 물음, 'blocked' 폰 설정에서만 바꿀 수 있음, 'busy' 통화·말로 남기기가 씀, 'on' 권한은 있음, '' 모름. */
export function micState(win = window) {
  const b = bridge(win); if (!b) return Promise.resolve('');
  return new Promise(resolve => {
    const done = value => { clearTimeout(timer); b.removeEventListener?.('message', hear); resolve(value); };
    const hear = e => { const m = /^mic:state:(on|ask|blocked|busy)$/.exec(String(e?.data)); if (m) done(m[1]); };
    const timer = setTimeout(() => done(''), 2000); b.addEventListener('message', hear); tell(b, 'mic:state');
  });
}
/** 앱이 마이크를 가져간 까닭(onLost의 값 → 'taken' 통화·말로 남기기, 'away' 화면을 벗어남, 'off' 모름). 앱의 'mic:away'에는 까닭이 없어 바로 물어본다. */
export async function lostWhy(why, win = window) {
  if (why !== 'app') return why || 'off';
  return await micState(win) === 'busy' ? 'taken' : win.document.hidden ? 'away' : 'off';
}
export const openMicSettings = (win = window) => tell(bridge(win), 'mic:settings');
/** 마이크를 쥔다. 폰 앱에서는 앱이 뒤로 가거나 통화·말로 남기기가 마이크를 가져가면 바로 놓고 onLost(까닭)를 부른다: 'away' 화면을 벗어남, 'app' 앱이 놓으라고 함(까닭은 lostWhy가 묻는다), '' 모름.
 * 허락을 묻는 사이 앱이 뒤로 갔으면 away 표시를 단 오류로 끝난다(브라우저가 주는 AbortError와 가른다). */
export async function openMic(win = window, onLost = () => {}) {
  const app = inApp(win), shell = bridge(win), doc = win.document; tell(shell, 'mic:hello');
  const stream = await win.navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true}}), tracks = stream.getTracks();
  const release = () => { for (const t of tracks) { t.onended = null; t.stop(); } tell(shell, 'mic:done'); };
  if (app && doc.hidden) { release(); throw Object.assign(new DOMException('away', 'AbortError'), {away: true}); }
  const ctx = new (win.AudioContext || win.webkitAudioContext)(), ear = ctx.createAnalyser(), wave = new Float32Array(1024);
  const lose = why => { release(); onLost(why); }, hid = () => { if (doc.hidden) lose('away'); }, heard = e => { if (e?.data === 'mic:away') lose('app'); };
  if (app) { doc.addEventListener('visibilitychange', hid); shell?.addEventListener('message', heard); for (const t of tracks) t.onended = () => lose(''); }
  await ctx.resume(); ear.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(ear);
  const level = () => { ear.getFloatTimeDomainData(wave); let sum = 0; for (const v of wave) sum += v * v; return Math.sqrt(sum / wave.length); };
  const type = TYPES.find(t => win.MediaRecorder.isTypeSupported(t)) || '';
  return {
    beep() { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 880; g.gain.value = .12; o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + .22); },
    /** 녹음 시작. onLevel(0.1초마다 잰 소리 목록). 돌려준 함수를 부르면 멈추고 {blob, sec, start, end, pause}. */
    record(onLevel) {
      const parts = [], levels = [], from = performance.now(), rec = new win.MediaRecorder(stream, {...(type ? {mimeType: type} : {}), audioBitsPerSecond: 32000});
      rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); }; rec.start();
      const timer = setInterval(() => { levels.push(level()); onLevel(levels); }, 100);
      return async () => {
        clearInterval(timer); const sec = (performance.now() - from) / 1000;
        if (rec.state !== 'inactive') await new Promise(done => { rec.onstop = done; rec.stop(); });
        return {blob: new Blob(parts, {type: rec.mimeType || type}), sec, ...speechTimes(levels, sec)};
      };
    },
    close() { doc.removeEventListener('visibilitychange', hid); shell?.removeEventListener?.('message', heard); release(); void ctx.close().catch(() => {}); },
  };
}
const base64 = blob => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result).split(',')[1] || ''); r.onerror = fail; r.readAsDataURL(blob); });
export async function clipOf({blob, sec}) { return {type: /mp4/.test(blob.type) ? 'mp4' : /ogg/.test(blob.type) ? 'ogg' : 'webm', sec: Math.max(.1, Math.min(70, Math.round(sec * 10) / 10)), data: await base64(blob)}; }
/** 사진 → 채점에 함께 보낼 줄인 그림(긴 변 1024, 300KB 안쪽). */
export async function photoData(src) {
  const img = new Image(); img.src = src; await img.decode();
  const k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  for (const q of [.8, .65, .5, .35]) { const u = c.toDataURL('image/jpeg', q); if (u.length < 4e5) return u; }
  return c.toDataURL('image/jpeg', .2);
}
