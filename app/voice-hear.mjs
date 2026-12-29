// REC-말로남기기 '직접 끌 때까지 듣기'(요청 5457, 설계 docs/design/voice-day-record.md 11절): 듣는 동안 글을 모으는 규칙. 화면·마이크 없이 node --test로 확인한다
// (tests/voice-hear.test.mjs). 브라우저 받아쓰기(voice-listen.js)와 폰 앱 다리(KPTUVoice/2)가 같은 규칙을 쓴다.
// 듣기 하나 = {base: 듣기 전 글, done: 확정된 말, part: 아직 바뀔 수 있는 말(통째로 갈아 끼움), drop: 이미 글 칸에 굳힌 부분 말의 낱말 수, raw: 마지막 부분 말}.
// - 조용해서 받아쓰기가 끝나 다시 시작해도 done은 그대로라 앞 글이 지워지지 않고, 확정은 한 번만 더하므로 같은 말이 두 번 들어가지 않는다.
// - 듣는 동안 사람이 글을 고치면 고친 글이 그대로 바탕(base)이 되고, 그때 말하던 토막은 이미 보인 낱말을 빼고 뒤만 붙는다.
import {VOICE_MAX, cleanVoice, bridgeVoice} from './voice-model.mjs';

const words = t => String(t || '').split(/\s+/).filter(Boolean);
const rest = (t, drop) => (drop ? words(t).slice(drop).join(' ') : cleanVoice(t));
const glue = (a, b) => (!b ? a : !a ? b : /\n$/.test(a) ? a + b : `${a.replace(/\s+$/, '')} ${b}`);

export const newHear = (base = '') => ({base: String(base || ''), done: '', part: '', drop: 0, raw: ''});
/** 부분 말(지금 말하는 토막 전체)로 갈아 끼운다. */
export function hearPart(h, text) { h.raw = String(text || ''); h.part = rest(text, h.drop); return h; }
/** 토막 하나가 확정됐다. */
export function hearFinal(h, text) { h.done = glue(h.done, rest(text, h.drop)); h.part = ''; h.raw = ''; h.drop = 0; return h; }
/** 받아쓰기가 확정 없이 끝났다: 보이던 부분 말을 그대로 확정한다(글이 지워지지 않게). */
export function hearSettle(h) { h.done = glue(h.done, h.part); h.part = ''; h.raw = ''; h.drop = 0; return h; }
/** 사람이 글을 고쳤다(또는 넣을 곳을 직접 골랐다): 그 글이 바탕이 된다. */
export function hearEdit(h, value) { h.drop = words(h.raw).length; h.base = String(value || ''); h.done = ''; h.part = ''; return h; }
/** 새로 들은 말이 있나. */
export const hearAny = h => !!(h.done || h.part);
/** 글 칸에 보일 글 전체(자르지 않은 것). */
export const hearText = h => glue(glue(h.base, h.done), h.part);
/** 글이 상한을 넘었나. */
export const overMax = text => [...String(text || '')].length > VOICE_MAX;
/** 상한까지만. */
export const capText = text => (overMax(text) ? [...text].slice(0, VOICE_MAX).join('') : text);

// 멈춘 까닭 → 상태 줄. 되풀이해 다시 시작하지 않는 것(권한·네트워크·마이크 없음)과 앱·화면을 벗어난 것. ''는 줄을 비움.
export const OFF_TEXT = Object.freeze({
  deny: '받아쓰기를 허용하지 않아 쓸 수 없어요 · 자판으로 써 주세요',
  net: '인터넷이 끊겨 듣기를 멈췄어요',
  away: '화면을 벗어나 듣기를 멈췄어요',
  max: `글이 ${VOICE_MAX.toLocaleString('ko-KR')}자가 되어 듣기를 멈췄어요`,
  error: '받아쓰기가 멈췄어요',
  none: '이 기기에서는 받아쓰기를 쓸 수 없어요 · 자판으로 써 주세요',
});
/** [이어 말하기]를 붙일 까닭(허용 안 함·받아쓰기 없음·상한은 다시 해도 같으므로 붙이지 않는다). */
export const canResume = why => why === 'net' || why === 'away' || why === 'error';

/** 브라우저 받아쓰기 오류 → 'go'(조용했을 뿐 — 이어 듣기) 또는 멈춘 까닭. */
export function webFail(error) {
  if (!error || error === 'no-speech') return 'go';
  if (error === 'not-allowed' || error === 'service-not-allowed') return 'deny';
  if (error === 'network') return 'net';
  return 'error';
}

// ── 폰 앱 다리 2판(사용자 에이전트 'KPTUVoice/2'). 모양은 설계 문서 11-3절 한 곳, 폰 앱 VoiceRules·VoiceSession과 같은 값. ──
/**
 * 앱 → 웹 글: {kind:'open'} | {kind:'on'|'part'|'final'|'off', n, text?, why?} | null.
 * n은 웹이 'voice:listen:2:<n>'으로 준 듣기 번호 — 지난 듣기의 늦은 글을 새 창에 넣지 않는다.
 */
export function bridgeHear(data) {
  if (data === 'voice:open') return {kind: 'open'};
  const m = typeof data === 'string' ? /^voice:(on|part|final|off):(\d{1,9})(?::([\s\S]*))?$/.exec(data) : null;
  if (!m) return null;
  const n = Number(m[2]);
  if (m[1] === 'on') return m[3] == null ? {kind: 'on', n} : null;
  if (m[1] === 'off') return /^[a-z]{1,10}$/.test(m[3] || '') ? {kind: 'off', n, why: m[3]} : null;
  const v = bridgeVoice(`voice:text:${m[3] ?? ''}`);
  if (!v) return null;
  return {kind: m[1], n, text: v.kind === 'text' ? v.text : ''};
}
