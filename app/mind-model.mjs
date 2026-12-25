// MIND-TAB(설계 docs/design/mind-tab.md, 결정 docs/design/approved/mind-tab.md): 생활 › 마음챙김 칸의 순수 계산.
// 화면(mind.js)과 서버 길(mind-data.js)이 같이 쓴다. 네트워크·DOM·기기 저장 없음.
// 오늘 마음 낱말·말해보기 예시는 사용자가 더하고 고치고 지운다: 기본 것을 고치면 그 자리(slot)에 내 글, 지우면 글이 빈 줄이 남아 되살아나지 않는다(migration 20261229110000).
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
// 이렇게 말해보기 예시(2026-12-25 사용자 의견: 더 다정하고 따뜻하게, 상황마다 여러 개). [자리, 받는 사람, 글]. 자리(slot) 번호는 다시 쓰지 않는다 —
// 고친 것·지운 것이 번호로 가리킨다(서버 app_mind_texts.slot). 옛 두 문장(0·1번)은 뺐고, 그 자리에 고쳐 둔 내 말은 '내 문장'으로 남는다.
export const AUDIENCES = pairs([['close', '가까운 사람'], ['peer', '동료'], ['elder', '어른']]);
export const PHRASES0 = Object.freeze({
  ask: [
    [10, 'close', '방금 그 말, 제가 좀 서운하게 들었나 봐요. 어떤 뜻이었는지 말해 줄래요?'],
    [11, 'close', '오늘 좀 지쳐 보여요. 무슨 일 있었어요?'],
    [12, 'close', '제가 잘 몰라서 그러는데, 조금만 더 얘기해 줄래요?'],
    [13, 'close', '그냥 들어주면 좋을까요, 아니면 같이 방법을 찾아볼까요?'],
    [14, 'close', '혹시 아까 제 말이 마음에 걸렸어요? 그랬으면 말해 줘요, 듣고 싶어요.'],
    [20, 'peer', '제가 맞게 이해했는지 한 번만 여쭤볼게요. 이런 말씀이셨죠?'],
    [21, 'peer', '바쁘신데 죄송해요ㅜㅜ 이 부분만 조금 더 알려주실 수 있을까요?'],
    [22, 'peer', '제가 놓친 게 있을까 봐서요. 혹시 더 챙길 게 있을까요?'],
    [23, 'peer', '말씀 듣고 보니 그럴 수 있겠어요. 어떤 점이 제일 걱정되세요?'],
    [24, 'peer', '급하신 일이면 먼저 볼게요. 언제까지 필요하세요?'],
    [30, 'elder', '말씀 잘 들었어요. 제가 이렇게 이해했는데 맞을까요?'],
    [31, 'elder', '제가 잘 못 알아들었어요. 죄송하지만 한 번만 더 말씀해 주시겠어요?'],
    [32, 'elder', '제가 더 신경 써야 할 게 있으면 편하게 말씀해 주세요.'],
    [33, 'elder', '어떻게 하는 게 마음 편하세요? 그렇게 맞춰볼게요.'],
  ],
  request: [
    [10, 'close', '많이 피곤하죠. 미안한데 이것만 조금 도와줄 수 있어요?'],
    [11, 'close', '저 오늘 좀 힘들었어요. 잠깐만 얘기 들어줄래요?'],
    [12, 'close', '혼자 하려니 버겁네요ㅎㅎ 시간 될 때 같이 해줄래요?'],
    [13, 'close', '다음엔 늦을 때 한 줄만 보내줘요. 걱정돼서 그래요.'],
    [14, 'close', '지금은 답을 찾기보다 그냥 옆에 있어주면 좋겠어요.'],
    [20, 'peer', '요즘 일 많으신 거 아는데, 이거 하나만 부탁드려도 될까요?'],
    [21, 'peer', '혹시 금요일까지 가능하실까요? 어려우시면 편하게 말씀해 주세요.'],
    [22, 'peer', '글로 쓰니 길어지네요. 잠깐 통화 괜찮으세요?'],
    [23, 'peer', '제가 먼저 정리해 볼게요. 한 번만 봐주시면 큰 도움이 되겠어요.'],
    [24, 'peer', '제 쪽 일이 좀 밀렸어요ㅜㅜ 혹시 하루만 더 주실 수 있을까요?'],
    [30, 'elder', '번거로우시겠지만 한 가지만 여쭤봐도 될까요?'],
    [31, 'elder', '바쁘신 줄 알지만, 시간 되실 때 한 번만 봐주시면 감사하겠어요.'],
    [32, 'elder', '저 혼자 정하기가 조심스러워서요. 어떻게 하면 좋을지 말씀 부탁드려요.'],
    [33, 'elder', '급한 건 아니니 편하실 때 연락 주세요.'],
  ],
  refuse: [
    [10, 'close', '말해줘서 고마워요. 근데 오늘은 제가 좀 지쳐서, 다음에 같이 해요.'],
    [11, 'close', '같이 가고 싶은데 이번엔 어렵겠어요ㅜㅜ 다음엔 제가 먼저 날 잡을게요.'],
    [12, 'close', '마음은 그러고 싶은데 지금은 여유가 없네요. 미안해요.'],
    [13, 'close', '얼마나 필요한지 알겠어요. 그래도 이번엔 제가 하기가 어려워요.'],
    [20, 'peer', '저 생각해서 말씀해 주셔서 감사해요. 이번엔 맡은 게 많아서 어렵겠어요.'],
    [21, 'peer', '도와드리고 싶은데 이번 주는 빠듯하네요ㅜㅜ 다음 주도 괜찮으시면 그때 볼게요.'],
    [22, 'peer', '제가 맡으면 오히려 늦어질까 걱정돼요. 이번엔 다른 분께 부탁드려도 될까요?'],
    [23, 'peer', '전부는 어렵지만 이 부분은 제가 해볼게요.'],
    [24, 'peer', '많이 급하실 텐데 바로 답을 못 드려서 죄송해요. 아무래도 이번엔 힘들겠어요.'],
    [30, 'elder', '챙겨주셔서 정말 감사해요. 그런데 이번엔 제가 어렵겠어요, 죄송해요.'],
    [31, 'elder', '말씀 듣고 많이 생각해 봤어요. 아무래도 이번엔 힘들겠어요.'],
    [32, 'elder', '불러주셔서 감사해요. 그날은 먼저 잡힌 일이 있어서, 다른 날 찾아봬도 될까요?'],
    [33, 'elder', '기대하셨을 텐데 죄송해요. 대신 제가 할 수 있는 걸 찾아볼게요.'],
  ],
  pause: [
    [10, 'close', '저 지금 말이 곱게 안 나올까 봐 그래요. 조금만 있다가 얘기해요.'],
    [11, 'close', '저한테도 중요한 얘기예요. 마음 좀 가라앉히고 제대로 듣고 싶어요.'],
    [12, 'close', '잠깐 바람 쐬고 올게요. 피하는 거 아니에요, 이따 꼭 얘기해요.'],
    [13, 'close', '오늘 둘 다 힘들었잖아요. 밥부터 먹고 다시 얘기할까요?'],
    [20, 'peer', '말씀 잘 봤어요. 조금 생각해 보고 오후에 답드릴게요.'],
    [21, 'peer', '중요한 얘기라 급하게 답하기가 조심스럽네요. 내일까지 시간 주실 수 있을까요?'],
    [22, 'peer', '잠깐 쉬었다가 다시 얘기하면 어떨까요? 저도 정리가 좀 필요해서요.'],
    [23, 'peer', '글로는 서로 오해가 생기겠어요. 이따 얼굴 보고 얘기 나눠요.'],
    [30, 'elder', '말씀 잘 새겨들었어요. 조금 더 생각해 보고 말씀드려도 될까요?'],
    [31, 'elder', '제가 지금 바로 답드리기가 조심스러워요. 저녁에 다시 연락드릴게요.'],
    [32, 'elder', '걱정하시는 마음 알겠어요. 제가 정리해서 다시 말씀드릴게요.'],
    [33, 'elder', '죄송해요, 지금은 길게 말씀 나누기가 어려워요. 이따 제가 전화드릴게요.'],
  ],
  repair: [
    [10, 'close', '아까 제 말투가 좀 날카로웠죠. 미안해요, 많이 속상했겠어요.'],
    [11, 'close', '화낼 일이 아니었는데 제가 예민했어요. 미안해요.'],
    [12, 'close', '아까 일이 계속 마음에 걸려요. 괜찮으면 다시 얘기해요.'],
    [13, 'close', '제가 끝까지 안 듣고 말했네요. 다시 얘기해 줄래요? 이번엔 잘 들을게요.'],
    [14, 'close', '고맙다는 말을 먼저 할 걸 그랬어요. 늘 고마워요.'],
    [20, 'peer', '아까 제가 급하게 말씀드렸어요. 언짢으셨다면 죄송해요.'],
    [21, 'peer', '제 글이 딱딱하게 보였겠어요ㅜㅜ 그런 뜻은 아니었어요.'],
    [22, 'peer', '제가 확인을 못 하고 말씀드렸네요. 죄송해요, 다시 맞춰 둘게요.'],
    [23, 'peer', '얘기 나누고 나서 제 생각도 조금 바뀌었어요. 말씀해 주셔서 감사해요.'],
    [24, 'peer', '불편하셨을 텐데 솔직하게 말씀해 주셔서 감사해요. 저도 더 신경 쓸게요.'],
    [30, 'elder', '어제는 제가 말씀을 잘못드렸어요. 마음 상하셨죠, 죄송해요.'],
    [31, 'elder', '걱정해서 하신 말씀인데 제가 퉁명스럽게 받았어요. 죄송해요.'],
    [32, 'elder', '연락이 늦어서 죄송해요. 그동안 잘 지내셨어요?'],
    [33, 'elder', '돌아와서 생각해 보니 무슨 말씀이셨는지 알겠어요. 감사해요.'],
  ],
  boundary: [
    [10, 'close', '저를 생각해서 하는 말인 건 알아요. 근데 그 말은 저한테 좀 아파요.'],
    [11, 'close', '속상한 건 알겠어요. 그래도 목소리는 조금만 낮춰줬으면 해요.'],
    [12, 'close', '그 얘기는 제가 아직 꺼내기 힘들어요. 준비되면 먼저 말할게요.'],
    [13, 'close', '저도 쉬는 시간이 조금 필요해요. 싫어서 그런 거 아니에요.'],
    [20, 'peer', '급하신 마음은 알겠어요. 다만 그 표현은 제가 좀 힘들어요. 내용으로 얘기하면 좋겠어요.'],
    [21, 'peer', '답답하셨겠어요. 그래도 말씀은 조금 편하게 해주시면 감사하겠어요.'],
    [22, 'peer', '저녁에는 답이 늦을 수 있어요. 급한 일이면 전화 주세요.'],
    [23, 'peer', '신경 써주셔서 감사해요. 그 부분은 제 개인적인 일이라 말씀드리기가 조금 어려워요.'],
    [24, 'peer', '그 일은 제가 정할 수 있는 게 아니라서요. 담당하시는 분과 같이 얘기하면 어떨까요?'],
    [30, 'elder', '걱정해 주시는 마음 잘 알아요. 이번 일은 제가 조금 더 해볼게요.'],
    [31, 'elder', '저 잘되라고 하신 말씀인 거 알아요. 그런데 듣고 나면 마음이 조금 힘들어요.'],
    [32, 'elder', '그 얘기는 다음에 천천히 말씀드리고 싶어요. 조금만 기다려 주시면 감사하겠어요.'],
    [33, 'elder', '도와주시려는 마음 감사해요. 이건 저희끼리 한번 정해볼게요.'],
  ],
});
// 화면 입력 상한(서버 검사보다 같거나 작다).
export const MAX = Object.freeze({said: 2000, reply: 2000, box: 500, line: 80, what: 40, did: 80, didCount: 10, next: 80, outside: 200, phrase: 120, own: 300, source: 60, word: 12, words: 30});
export const NOTICE_TEXT = '다시 볼 글이 있어요'; // 알림 글은 이 고정 문장 하나(받은 말·답·낱말을 싣지 않는다)
export const TITLES = Object.freeze({pause: '잠깐 멈춤', review: '다시 보기', done: '통제할 수 있는 것과 그렇지 않은 것', practice: '이렇게 말해보기', lines: '곁에 둘 말', look: '마음챙김 돌아보기', moods: '오늘 마음', mood: '오늘 마음', words: '오늘 마음 낱말', control: '통제할 수 있는 것과 그렇지 않은 것'});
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
const oldFirst = list => [...list].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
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
// 하루 낱말은 기본 낱말의 열쇠(calm …) 또는 내 낱말 글 그대로다 — 나중에 낱말을 고치거나 지워도 적은 날의 낱말은 그때 그대로 남는다.
export const wordLabel = v => labelOf(WORDS, v) || String(v ?? '');
export const wordValue = text => { const t = clip(text, MAX.word); return WORDS.find(w => w[1] === t)?.[0] || t; };
export function moodRow(words, line, now = new Date(), day = dayKey(now)) {
  const w = [...new Set((words || []).map(v => clip(v, 20)).filter(Boolean))].slice(0, MAX.words), l = clip(line, MAX.line);
  return w.length || l ? {day, words: w, line: l} : null;
}
// 오늘 마음에서 고를 낱말들: 기본 열둘(고친 것은 그 자리에 내 글, 지운 것은 빠짐) + 내가 더한 것(적은 차례). chosen = 고른 것 가운데 목록에 없는 것도 끝에 보인다.
export function wordsOf(texts, chosen = []) {
  const mine = texts.filter(t => t.kind === 'word'), rows = [];
  WORDS.forEach(([key, label], slot) => { const m = mine.find(t => t.slot === slot); if (!m) rows.push({v: key, label, id: '', slot}); else if (m.body) rows.push({v: wordValue(m.body), label: m.body, id: m.id, slot}); });
  for (const m of oldFirst(mine.filter(t => t.slot == null))) rows.push({v: wordValue(m.body), label: m.body, id: m.id, slot: null});
  const seen = new Set(), list = rows.filter(r => !seen.has(r.v) && seen.add(r.v));
  return [...list, ...chosen.filter(v => !seen.has(v)).map(v => ({v, label: wordLabel(v), id: '', slot: null, gone: true}))];
}
// 이렇게 말해보기: 갈래의 문장들. 내 문장이 먼저, 그다음 받는 사람 차례로 예시(who). 예시를 고치면 그 자리에 내 말, 지우면(글이 빈 줄) 빠진다.
export function phrasesOf(tag, texts) {
  const mine = texts.filter(t => t.kind === 'phrase' && t.tag === tag), base = PHRASES0[tag] || [], known = new Set(base.map(b => b[0]));
  const own = oldFirst(mine.filter(t => t.body && !known.has(t.slot))).map(m => ({text: m.body, mine: true, id: m.id, slot: null, who: ''}));
  return [...own, ...base.map(([slot, who, text]) => { const m = mine.find(t => t.slot === slot); return m ? {text: m.body, mine: true, id: m.id, slot, who} : {text, mine: false, id: '', slot, who}; }).filter(p => p.text)];
}
// 잠깐 멈춤에서 답에 넣을 문장: 선 긋기 갈래에서 내 것 모두 + 받는 사람마다 앞의 둘.
export const replyPicks = texts => { const all = phrasesOf('boundary', texts); return [...all.filter(p => p.mine), ...AUDIENCES.flatMap(([who]) => all.filter(p => !p.mine && p.who === who).slice(0, 2))]; };
export const mineCount = texts => texts.filter(t => t.kind === 'phrase' && t.body).length;
export const phraseCount = texts => CATS.reduce((n, [tag]) => n + phrasesOf(tag, texts).length, 0);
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
