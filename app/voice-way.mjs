// REC-말로남기기: 받아쓰기를 쓸 수 있는 길과 홈 머리 줄 [말] 단추. 첫 화면(journal.js)이 받는 몫만 둔다 — 창의 규칙은 voice-model.mjs(창을 열 때 받음).
/**
 * 이 화면에서 받아쓰기를 쓸 수 있는 길: 'app'(받아쓰기 다리가 있는 폰 앱 — 사용자 에이전트 'KPTUVoice/'),
 * 'web'(브라우저 받아쓰기 SpeechRecognition이 있는 브라우저, 폰 앱 밖), ''(없음 — [말] 단추를 그리지 않는다).
 * 옛 폰 앱(표시 없음)은 웹뷰에 받아쓰기가 없어 ''.
 */
export function voiceWay(win = globalThis.window) {
  const ua = String(win?.navigator?.userAgent || '');
  if (/KPTUAndroid/i.test(ua)) return /\bKPTUVoice\/\d/.test(ua) ? 'app' : '';
  return typeof win?.SpeechRecognition === 'function' || typeof win?.webkitSpeechRecognition === 'function' ? 'web' : '';
}

/** 폰 앱 받아쓰기 다리의 판: 2 = 앱 안에서 이어 듣기(직접 끌 때까지), 1 = 시스템 받아쓰기 창 한 번, 0 = 폰 앱 아님·없음. */
export function bridgeVersion(win = globalThis.window) {
  const m = /KPTUAndroid/i.test(String(win?.navigator?.userAgent || '')) ? /\bKPTUVoice\/(\d+)/.exec(win.navigator.userAgent) : null;
  return m ? Number(m[1]) : 0;
}

// 홈 머리 줄 [말] 작은 마이크 단추(앱 홈 화면, 사용자 2026-12-12 "wo+ 홈화면에도"). 받아쓰기를 쓸 수 없는 곳(옛 폰 앱·받아쓰기 없는 브라우저)은
// 단추를 처음부터 그리지 않는다(숨겼다 보이는 깜박임 없음 — 판정은 사용자 에이전트·브라우저 기능만 보고 서버를 기다리지 않는다).
export const VOICE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v3M9 20h6"/></svg>';
export const voiceButtonHtml = (win = globalThis.window) => (voiceWay(win) ? `<button type="button" class="icon-btn journal-voice" data-journal-voice aria-label="말로 남기기" title="말로 남기기">${VOICE_ICON}</button>` : '');
