// REC-말로남기기(요청 4213, 설계 docs/design/voice-day-record.md, 시안 mockups/voice-day-record.html — 사용자 결정 2026-12-12 '추천대로' + 앱 홈 [말]):
// '말로 남기기' 창의 규칙. 화면·서버 호출 없이 node --test로 확인한다(tests/voice-model.test.mjs).
// - 앱은 녹음하지 않는다(2026-12-09 '녹음은 앱 밖에서만'). 말을 글로 바꾸는 것은 폰의 받아쓰기 창(폰 앱 다리) 또는 브라우저 받아쓰기(Web Speech)이고,
//   이 화면은 글만 받는다. 소리를 쥐는 코드(마이크 열기·녹음기)는 없다.
// - 넣을 곳 넷(요청 5457, 사용자 결정 2026-12-30): 일기 / 노트 / 가족노트 / 업무노트. 가족노트는 가족 기능이 있는 계정만(destsFor). 처음은 일기, 그다음은 지난번 고른 곳(서버 화면 기억 view_prefs.voice_dest).
// - 말 첫머리 낱말로 넣을 곳을 고른다(AI 없음): '업무'·'업무노트'·'기억'·'기억할 것'·'잊지 마…' → 업무노트, '가족'·'가족노트' → 가족노트, '노트' → 노트. 명령 낱말은 빼고 넣는다('잊지 마…'는 글 그대로).
// - [다듬기](요청 5457, 사용자 결정 2026-12-30 — 설계 9절 질문 9를 바꿈): 누를 때만 서버 AI가 오타·군소리·문단을 손본다(voice-polish.js). 저절로 돌지 않는다.

export const DESTS = Object.freeze(['diary', 'note', 'family', 'work']);
export const DEFAULT_DEST = 'diary';
export const DEST_LABEL = Object.freeze({diary: '일기', note: '노트', family: '가족노트', work: '업무노트'});
/** 한 번에 받는 글 길이 상한(폰 앱 VoiceRules.MAX와 같은 값). */
export const VOICE_MAX = 4000;
/** '말하고 바로 넣기'(운전용, 설정에서 켬): 글을 받은 뒤 이만큼 기다렸다 넣는다. 그 사이 무엇이든 누르면 멈춘다. */
export const AUTO_SECONDS = 3;
export const TITLE = '말로 남기기';
export const MISS_TEXT = '못 알아들었어요';
export const AGAIN_LABEL = '다시 말하기';
export const MORE_LABEL = '＋말';
export const PUT_LABEL = '넣기';
export const LISTEN_TEXT = '듣는 중…';
export const READY_TEXT = '듣기 준비 중…'; // 폰 앱이 마이크를 묻거나 여는 동안(아직 듣지 않음)
export const ENDING_TEXT = '듣기를 마치는 중…'; // [그만] 뒤 마지막 말을 받는 짧은 동안
export const STOP_LABEL = '그만';
export const RESUME_LABEL = '이어 말하기';
export const DISCARD_TEXT = '넣지 않은 글을 닫았어요';
export const REOPEN_LABEL = '다시 열기';

/** 이 계정이 고를 수 있는 곳(화면 차례). 가족 기능(서버 판정 hasFamily)이 없으면 가족노트가 없다. */
export const destsFor = family => (family ? DESTS : DESTS.filter(d => d !== 'family'));
/** 서버에 둔 값(voice_dest) → 넣을 곳. 모르는 값·없음·고를 수 없는 곳은 일기. */
export const destOf = (saved, dests = DESTS) => (dests.includes(saved) ? saved : DEFAULT_DEST);
/** 넣을 곳 → 서버에 둘 값(일기는 칸을 지움 = null). */
export const savedDest = dest => (dest !== DEFAULT_DEST && DESTS.includes(dest) ? dest : null);

/** 받은 글 정돈: 줄바꿈만 남기고 다른 제어 문자는 빈칸, 앞뒤 빈칸을 걷고, VOICE_MAX 글자까지. */
export function cleanVoice(text) {
  const s = String(text ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim();
  const chars = [...s];
  return chars.length > VOICE_MAX ? chars.slice(0, VOICE_MAX).join('').trim() : s;
}

/** 두 번째 말([＋말])을 글 끝에 붙인다(빈칸 하나, 앞 글이 비면 새 글만). */
export function joinVoice(have, add) {
  const a = String(have ?? '').replace(/\s+$/, ''), b = cleanVoice(add);
  if (!b) return a;
  return cleanVoice(a ? `${a} ${b}` : b);
}

// 첫머리 낱말 → 넣을 곳. 낱말 뒤는 빈칸·쉼표·마침표·콜론 또는 끝이어야 한다('노트북'·'기억력'·'업무보고'·'가족여행'은 걸리지 않음).
const STOP = '(?=$|[\\s,.:·])[\\s,.:·]*';
const RULES = [
  {dest: 'family', re: new RegExp(`^(?:가족\\s*노트|가족)${STOP}`), strip: true},
  {dest: 'work', re: new RegExp(`^(?:업무\\s*노트|업무)${STOP}`), strip: true},
  {dest: 'work', re: new RegExp(`^(?:기억할\\s*것|기억해\\s*둘\\s*것|기억)${STOP}`), strip: true},
  {dest: 'work', re: /^잊지\s*(?:마|말|않)/, strip: false},
  {dest: 'note', re: new RegExp(`^노트${STOP}`), strip: true},
];
/**
 * 말 첫머리로 넣을 곳을 정한다. 반환 {dest, text}: 낱말에 걸리면 그 곳(명령 낱말은 글에서 뺌), 아니면 골라 둔 곳·글 그대로.
 * 낱말만 있고 뒤에 글이 없으면 고르지 않는다(글이 비지 않게). dests: 이 계정이 고를 수 있는 곳 — 거기 없는 곳의 낱말은 그냥 글이다.
 */
export function pickDest(text, chosen = DEFAULT_DEST, dests = DESTS) {
  const clean = cleanVoice(text), base = destOf(chosen, dests);
  for (const rule of RULES) {
    if (!dests.includes(rule.dest)) continue;
    const m = rule.re.exec(clean);
    if (!m) continue;
    const rest = rule.strip ? clean.slice(m[0].length).trim() : clean;
    if (!rest) break;
    return {dest: rule.dest, text: rest};
  }
  return {dest: base, text: clean};
}

/** 일기에 붙는 줄들: 첫 문단은 '· 14:20 글', 다음 문단부터는 글만 한 줄씩(빈 줄은 뺌 — 일기의 줄 하나가 문단 하나). clock은 서울 시각 'HH:MM'. */
export function diaryLines(text, clock) {
  const lines = cleanVoice(text).split('\n').map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (lines.length) lines[0] = `· ${/^\d{2}:\d{2}$/.test(clock) ? clock + ' ' : ''}${lines[0]}`;
  return lines;
}

/** 넣은 뒤 알림 한 줄. */
export const doneText = dest => `${DEST_LABEL[destOf(dest)]}에 넣었어요`;

/**
 * 폰 앱 다리 글 → {kind:'text', text} | {kind:'miss'} | {kind:'none'} | null(이 창 소식이 아님).
 * 앱이 보내는 모양: 'voice:text:<JSON 문자열>'·'voice:miss'·'voice:none'(android-app VoiceRules).
 */
export function bridgeVoice(data) {
  if (data === 'voice:miss') return {kind: 'miss'};
  if (data === 'voice:none') return {kind: 'none'};
  if (typeof data !== 'string' || !data.startsWith('voice:text:')) return null;
  try {
    const v = JSON.parse(data.slice('voice:text:'.length));
    if (typeof v !== 'string') return null;
    const text = cleanVoice(v);
    return text ? {kind: 'text', text} : {kind: 'miss'};
  } catch { return null; }
}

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
export const voiceButtonHtml = (win = globalThis.window) => (voiceWay(win) ? `<button type="button" class="icon-btn journal-voice" data-journal-voice aria-label="${TITLE}" title="${TITLE}">${VOICE_ICON}</button>` : '');
