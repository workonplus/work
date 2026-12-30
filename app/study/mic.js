// STUDY-TAB 말하기 답 녹음(사용자 결정 2026-12-30: 문제를 보고 시간에 맞춰 말한 답을 녹음해 채점받기). 앱에서 마이크를 쥐는 곳은 이 파일 하나다.
// 2026-12-09 '녹음은 앱 밖에서만'(업무 녹음)은 그대로다 — 이 녹음은 문제 하나의 답(1분 안쪽)뿐이고, 받아쓰기 요청에만 싣고 저장하지 않는다.
// 문제를 푸는 동안만 마이크를 쥐고, 끝나거나 화면을 떠나면 바로 놓는다.
import {speechTimes} from '../study-model.mjs';

const TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
/** 지금 화면에서 녹음할 수 있는가: '' 됨, 'app' 폰 앱(웹뷰가 마이크를 막음), 'none' 녹음 부품 없는 브라우저. */
export function micBlock(win = window) {
  if (/KPTUAndroid/i.test(win.navigator?.userAgent || '')) return 'app';
  return win.navigator?.mediaDevices?.getUserMedia && win.MediaRecorder ? '' : 'none';
}
export async function openMic(win = window) {
  const stream = await win.navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true}});
  const ctx = new (win.AudioContext || win.webkitAudioContext)(), ear = ctx.createAnalyser(), wave = new Float32Array(1024);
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
    close() { for (const t of stream.getTracks()) t.stop(); void ctx.close().catch(() => {}); },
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
