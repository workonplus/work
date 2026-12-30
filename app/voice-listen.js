// REC-말로남기기 '직접 끌 때까지 듣기'(요청 5457, 설계 docs/design/voice-day-record.md 11절): 브라우저 받아쓰기(SpeechRecognition)를 끊기지 않게 이어 듣는 부품.
// 받아쓰기는 브라우저가 하고 이 파일은 글만 받는다(소리를 쥐는 코드·녹음 없음).
// - 말이 잠깐 끊겨 브라우저가 스스로 끝내면(end, 오류 no-speech 포함) 바로 새로 시작한다. 권한 거절·네트워크·마이크 오류는 다시 시작하지 않고 멈춘다.
// - 시작하자마자 끝나기만 되풀이하면(QUICK_MS 안에, 글 없이 QUICK_TRIES번) 멈춘다 — 끝없이 다시 시작하지 않는다.
// - 듣는 동안만 화면이 저절로 꺼지지 않게 부탁한다(되는 브라우저만). 길게 말하는 사이 폰 화면이 꺼지면 듣기도 멈추기 때문이다.
// - 안드로이드 브라우저는 continuous를 켜면 같은 말을 여러 번 확정해 보내는 일이 있어, 한 토막씩 듣고 이어 시작한다.
import {hearFinal, hearPart, hearSettle, webFail} from './voice-hear.mjs';

const QUICK_MS = 1000, QUICK_TRIES = 4, QUICK_WAIT_MS = 300, STOP_WAIT_MS = 1500;

/**
 * 듣기 시작. hear: voice-hear.mjs newHear. onText(): 글이 바뀜. onOff(why): 끝남('stop' | 'deny' | 'net' | 'error' | 'none'), 한 번만.
 * 반환 {stop(): 마지막 말까지 받고 끝(onOff 'stop'), abort(): 바로 끝(onOff 부르지 않음)}.
 */
export function listenWeb({hear, onText, onOff, win = window}) {
  const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
  const oneByOne = /Android/i.test(win.navigator?.userAgent || '');
  let awake = null;
  try { win.navigator?.wakeLock?.request('screen').then(lock => { if (over) void lock.release(); else awake = lock; }).catch(() => {}); } catch { /* 안 되는 브라우저 */ }
  let rec = null, over = false, stopping = false, quick = 0, timer = 0;
  const finish = why => {
    if (over) return;
    over = true; win.clearTimeout(timer);
    void awake?.release?.().catch?.(() => {}); awake = null;
    const last = rec; rec = null;
    try { last?.abort(); } catch { /* 이미 끝남 */ }
    if (!why) return;
    hearSettle(hear);
    onOff(why);
  };
  function start() {
    if (over) return;
    let mine, finals = 0, got = false, failed = '';
    try { mine = new Rec(); } catch { finish('none'); return; }
    const began = Date.now();
    mine.lang = 'ko-KR'; mine.interimResults = true; mine.continuous = !oneByOne; mine.maxAlternatives = 1;
    mine.onresult = event => {
      if (over || rec !== mine) return;
      got = true;
      const list = event.results;
      for (; finals < list.length && list[finals].isFinal; finals++) hearFinal(hear, list[finals][0]?.transcript || '');
      let part = '';
      for (let i = finals; i < list.length; i++) part += list[i][0]?.transcript || '';
      hearPart(hear, part);
      onText();
    };
    mine.onerror = event => { failed = event?.error || 'error'; };
    mine.onend = () => {
      if (over || rec !== mine) return;
      rec = null;
      hearSettle(hear);
      if (stopping) { finish('stop'); return; }
      const why = webFail(failed);
      if (why !== 'go') { finish(why); return; }
      const fast = !got && Date.now() - began < QUICK_MS;
      quick = fast ? quick + 1 : 0;
      if (quick >= QUICK_TRIES) { finish('error'); return; }
      if (fast) timer = win.setTimeout(start, QUICK_WAIT_MS); else start();
    };
    rec = mine;
    try { mine.start(); } catch { rec = null; finish('error'); }
  }
  start();
  return {
    stop() {
      if (over || stopping) return;
      stopping = true; win.clearTimeout(timer);
      if (!rec) { finish('stop'); return; }
      timer = win.setTimeout(() => finish('stop'), STOP_WAIT_MS); // 브라우저가 끝을 알리지 않아도 멈춘다
      try { rec.stop(); } catch { finish('stop'); }
    },
    abort() { finish(''); },
  };
}
