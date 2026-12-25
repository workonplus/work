// MIND-TAB(설계 docs/design/mind-tab.md, 결정 docs/design/approved/mind-tab.md): 생활 › 마음챙김 칸의 순수 계산.
// 화면(mind.js)과 서버 길(mind-data.js)이 같이 쓴다. 네트워크·DOM·기기 저장 없음.
// 지키는 선: 진단·성격 판정·점수·연속 날짜를 만들지 않는다(여기에는 횟수 세기만 있다). 낱말·고르는 값의 열쇠는 서버 검사(migration 20261226130000)와 같은 글자.
export const MIND_FEATURE = 'full_app'; // 전체 기능 작업공간만(서버 정책이 같은 키로 거절)
const pairs = list => Object.freeze(list.map(p => Object.freeze(p)));
export const WORDS = pairs([['calm', '차분함'], ['proud', '뿌듯함'], ['grateful', '고마움'], ['excited', '설렘'], ['soso', '그저 그럼'], ['tired', '피곤함'], ['stuffy', '답답함'], ['hurt', '서운함'], ['anxious', '불안함'], ['angry', '화남'], ['low', '가라앉음'], ['lonely', '외로움']]);
export const PLACES = pairs([['messenger', '메신저'], ['meeting', '회의'], ['phone', '전화'], ['face', '마주 보고']]);
export const FIRST = pairs([['breath', '숨 고르기'], ['leave', '자리 뜨기'], ['putdown', '물건 내려놓기']]); // ui-words-ok: '숨 고르기'는 숨을 가다듬는다는 말(선택이 아님)
export const HELPED = pairs([...FIRST, ['time', '시간 두기'], ['write', '적어 보기']]);
// 고정 문장: 앱이 받은 말을 읽고 풀이하지 않는다.
export const OTHERS = Object.freeze(['급해서 짧게 말했을 수도', '나 말고 일 얘기였을 수도', '글이라 말투가 안 보였을 수도', '물어본 것뿐일 수도']);
export const WHEN = pairs([['10m', '10분'], ['1h', '1시간'], ['tomorrow', '내일']]);
export const OUT = Object.freeze({keep: '그대로 둠', edit: '고쳐 씀', drop: '안 보냄'});
export const CATS = pairs([['ask', '확인하는 질문'], ['request', '부탁'], ['refuse', '거절'], ['pause', '잠깐 쉬기'], ['repair', '다시 잇기'], ['boundary', '선 긋기']]);
export const PHRASES0 = Object.freeze({
  ask: ['방금 말, 이런 뜻으로 들었는데 맞아요?', '제가 뭘 하면 되는지 한 번만 더 말해 줄래요?'],
  request: ['이건 금요일까지 해 줄 수 있어요?', '그 얘기는 글 말고 전화로 해도 될까요?'],
  refuse: ['이번엔 어렵겠어요. 다음 주라면 할 수 있어요.', '그건 제가 맡기 어려워요.'],
  pause: ['지금은 말이 세게 나갈 것 같아요. 30분 뒤에 다시 얘기해요.', '잠깐 바람 쐬고 올게요. 돌아와서 이어서 해요.'],
  repair: ['아까 말이 세게 나갔어요. 미안해요. 다시 얘기하고 싶어요.', '아까 제 말투 때문에 기분 상했죠. 내용만 다시 말할게요.'],
  boundary: ['그 표현은 받아들이기 어려워요. 내용만 말해 주세요.', '그렇게 말하면 이야기를 잇기 어려워요. 조금 뒤에 다시 해요.'],
});
// 화면 입력 상한(서버 검사보다 같거나 작다).
export const MAX = Object.freeze({said: 2000, reply: 2000, box: 500, line: 80, what: 40, did: 80, didCount: 10, next: 80, outside: 200, phrase: 120, own: 300, source: 60});
export const NOTICE_TEXT = '다시 볼 글이 있어요'; // 알림 글은 이 고정 문장 하나(받은 말·답·낱말을 싣지 않는다)
export const TITLES = Object.freeze({pause: '잠깐 멈춤', review: '다시 보기', done: '통제할 수 있는 것과 그렇지 않은 것', practice: '이렇게 말해보기', lines: '곁에 둘 말', look: '마음챙김 돌아보기', moods: '오늘 마음'});
export const labelOf = (list, key) => list.find(p => p[0] === key)?.[1] || '';

const pad = n => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const keyDate = key => { const [y, m, d] = String(key).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
// 날짜 글: 오늘·어제·'12월 21일'(해가 다르면 '2025년 12월 21일').
export function dayText(key, now = new Date()) {
  const d = keyDate(key), today = keyDate(dayKey(now)), diff = Math.round((today - d) / 86400000);
  if (diff === 0) return '오늘';
  if (diff === 1) return '어제';
  return `${d.getFullYear() === now.getFullYear() ? '' : d.getFullYear() + '년 '}${d.getMonth() + 1}월 ${d.getDate()}일`;
}
export const timeText = iso => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
// 다시 볼 때. '내일'은 다음 날 아침 9시.
export function reviewAt(when, now = new Date()) {
  if (when === '1h') return new Date(now.getTime() + 3600000);
  if (when === 'tomorrow') return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0, 0);
  return new Date(now.getTime() + 600000);
}
// 줄의 남은 때 글. 시간이 됐으면 '지금 볼 때'. 시간이 되기 전에도 열 수 있다(막는 데 쓰지 않는다).
export function remainText(reviewIso, now = new Date()) {
  const ms = new Date(reviewIso).getTime() - now.getTime();
  if (!(ms > 0)) return '지금 볼 때';
  const min = Math.ceil(ms / 60000);
  if (min < 60) return `${min}분 뒤`;
  const days = Math.round((keyDate(dayKey(new Date(reviewIso))) - keyDate(dayKey(now))) / 86400000);
  if (days === 0) return `${Math.round(min / 60)}시간 뒤`;
  return days === 1 ? '내일' : dayText(dayKey(new Date(reviewIso)), now);
}
export const waiting = pauses => pauses.filter(p => !p.outcome);
export const dueCount = (pauses, now = new Date()) => waiting(pauses).filter(p => new Date(p.review_at).getTime() <= now.getTime()).length;
// 첫 화면 줄: 받은 말·답 글은 싣지 않는다(옆 사람이 봐도 내용이 없게).
export const waitLine = (p, now = new Date()) => `${dayText(dayKey(new Date(p.created_at)), now)} ${timeText(p.created_at)}에 넣음 · ${remainText(p.review_at, now)}`;
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const only = (list, allowed) => [...new Set((list || []).filter(k => allowed.some(p => p[0] === k)))];
// 적던 잠깐 멈춤 → 서버 줄. 받은 말과 답이 모두 비면 null.
export function pauseRow(d, now = new Date()) {
  const said = clip(d.said, MAX.said), reply = clip(d.reply, MAX.reply);
  if (!said && !reply) return null;
  return {said, reply, place: PLACES.some(p => p[0] === d.place) ? d.place : null, first: only(d.first, FIRST), fact: clip(d.fact, MAX.box), took: clip(d.took, MAX.box),
    other: clip(d.other, MAX.box), unfair: !!d.unfair, review_at: reviewAt(d.when, now).toISOString()};
}
export const newPause = () => ({said: '', fact: '', took: '', other: '', unfair: false, reply: '', when: '10m', place: '', first: []});
// 두 칸 적기 → 서버 줄. 모두 비면 null. 일 이름이 비면 '이름 없는 일'을 넣지 않고 내용이 있어도 null 대신 한 글자 줄표.
export function controlRow(d, now = new Date()) {
  const did = (d.did || []).map(t => clip(t, MAX.did)).filter(Boolean).slice(0, MAX.didCount), what = clip(d.what, MAX.what), next = clip(d.next, MAX.next), outside = clip(d.outside, MAX.outside);
  if (!what && !did.length && !next && !outside) return null;
  return {day: dayKey(now), what: what || '—', did, next, outside};
}
export function moodRow(words, line, now = new Date()) {
  const w = only(words, WORDS), l = clip(line, MAX.line);
  return w.length || l ? {day: dayKey(now), words: w, line: l} : null;
}
// 이렇게 말해보기: 갈래의 문장들. 본보기 자리(slot)에 내 말이 있으면 그것, 그 뒤에 내 문장(slot 없음).
export function phrasesOf(tag, texts) {
  const mine = texts.filter(t => t.kind === 'phrase' && t.tag === tag);
  const base = (PHRASES0[tag] || []).map((text, slot) => { const m = mine.find(t => t.slot === slot); return m ? {text: m.body, mine: true, id: m.id, slot} : {text, mine: false, id: '', slot}; });
  return [...base, ...mine.filter(t => t.slot == null).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).map(m => ({text: m.body, mine: true, id: m.id, slot: null}))];
}
export const mineCount = texts => texts.filter(t => t.kind === 'phrase').length;
export const keptIds = texts => texts.filter(t => t.kind === 'line').map(t => t.line_id);
export const ownLines = texts => texts.filter(t => t.kind === 'own');
// '오늘 기록에서' 후보: 이미 앱이 받은 자료의 개수·종류만 숫자 문장으로. 제목·내용은 받지 않는다. 0인 것은 뺀다.
const CAND = [['meetings', n => `회의 기록 ${n}건 씀`], ['tasksDone', n => `할 일 ${n}개 끝냄`], ['calls', n => `전화 ${n}통 함`], ['documents', n => `자료 ${n}개 올림`], ['notes', n => `노트 ${n}개 씀`], ['steps', n => `${Number(n).toLocaleString('ko-KR')}걸음 걸음`]];
export const candidates = counts => CAND.filter(([k]) => Number.isFinite(counts?.[k]) && counts[k] > 0).map(([k, say]) => say(Math.floor(counts[k])));
// 돌아보기: 이번 달 사실만(횟수). 문장으로 풀지 않고, 앞 달과 견주지 않는다.
const tally = (keys, list) => keys.map(([k, label]) => ({label, n: list.filter(x => x === k).length}));
const SLOTS = [['am', '오전'], ['pm', '오후'], ['eve', '저녁'], ['night', '밤']], DAYS = [[1, '월'], [2, '화'], [3, '수'], [4, '목'], [5, '금'], [6, '토'], [0, '일']];
const slotOf = h => h < 12 ? 'am' : h < 18 ? 'pm' : h < 22 ? 'eve' : 'night';
export function lookOf({pauses = [], controls = [], moods = []}, now = new Date()) {
  const month = dayKey(now).slice(0, 7), inMonth = iso => dayKey(new Date(iso)).slice(0, 7) === month;
  const P = pauses.filter(p => inMonth(p.created_at));
  const after = [...Object.entries(OUT), ...(P.some(p => !p.outcome) ? [['wait', '아직 안 봄']] : [])];
  return {
    pauses: P, count: P.length, controls: controls.filter(c => String(c.day).slice(0, 7) === month).length, moodDays: moods.filter(m => String(m.day).slice(0, 7) === month).length,
    bars: [
      {title: '다시 본 뒤', rows: tally(after, P.map(p => p.outcome || 'wait'))},
      {title: '도움이 됐다고 표시한 것', rows: tally(HELPED, P.flatMap(p => p.helped || []))},
      {title: '어디서', rows: tally(PLACES, P.map(p => p.place))},
      {title: '요일', rows: tally(DAYS, P.map(p => new Date(p.created_at).getDay()))},
      {title: '때', rows: tally(SLOTS, P.map(p => slotOf(new Date(p.created_at).getHours())))},
    ],
  };
}
export const toggle = (list, key) => list.includes(key) ? list.filter(k => k !== key) : [...list, key];
