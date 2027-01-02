// STUDY-TAB(설계 docs/design/study-tab.md): 생활 › 공부의 셈만 하는 순수 모듈(화면·서버 호출 없음).
// 한국사·직업기초능력(NCS) 진도 한 줄(body)의 모양은 같다: {done:{일차:{d,ok,all}}, box:{문항:{b,d,w, l 마지막으로 틀린 날(그 뒤에 맞혔을 때), a 틀릴 때 고른 답}}, qs:{문제번호:[맞음,푼횟수]}, sets:{영역:{id,n,ok,sec}} 하다 멈춘 실전 묶음, cur:하던 공부|null, mocks:[{d,p}], exam:'YYYY-MM-DD'}
export const DAY_MS = 864e5;
export const dayNo = key => { const [y, m, d] = String(key).split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / DAY_MS); };
export const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
// 다시 나오는 간격(일): 틀리면 내일, 맞힐 때마다 3 → 7 → 14 → 30일 뒤.
export const GAP = Object.freeze([1, 3, 7, 14, 30]);
export const REVIEW_MAX = 10, DRILL_MAX = 20, MOCK_COUNT = 25, MOCK_MIN = 40, PASS = 70, LAST_DAYS = 12;
export const ERAS = Object.freeze([['선사 ~ 남북국', 30, 5], ['고려', 55, 4], ['조선 전기', 75, 3], ['조선 후기', 100, 4], ['개항기', 120, 4], ['일제 강점기', 138, 3], ['현대', 150, 2]].map(Object.freeze));
// 문항 번호 → 어느 묶음(시대·영역). 묶음 = [이름, 끝 번호, 모의에 나오는 수].
export const partOf = (n, parts) => parts.find(e => n <= e[1])?.[0] || '';
export const eraOf = n => partOf(n, ERAS);
// 직업기초능력(NCS): 한 문제 목표 60초, 하루에 한 유형 많아야 8문제. 모의는 세 영역 10문제씩 30분, 열 영역 4문제씩 45분.
export const NCS_GOAL = 60, NCS_DAY = 8;
export const AREAS = Object.freeze([['의사소통', 40, 10], ['수리', 90, 10], ['문제해결', 140, 10], ['자원관리', 148, 0], ['조직이해', 156, 0], ['정보', 164, 0], ['기술', 172, 0], ['자기계발', 180, 0], ['대인관계', 188, 0], ['직업윤리', 196, 0]].map(Object.freeze));
export const NCS_MOCKS = Object.freeze([{k: 3, name: '세 영역 30문제', min: 30, parts: AREAS, sets: {의사소통: 2, 수리: 1, 문제해결: 1}}, {k: 10, name: '열 영역 40문제', min: 45, parts: AREAS.map(([a, to]) => [a, to, 4]), sets: {의사소통: 1, 수리: 1, 문제해결: 1}}].map(Object.freeze));
export const areaOf = n => partOf(n, AREAS);
// 실전 묶음(지문·표 하나에 문제 2~3개): 영역마다 묶음별 문제 수. 묶음 이름은 s01부터 이어지고 문제 이름은 's01-1'. 자료(study/ncs-sets.json)를 받지 않고도 차례를 정할 수 있게 수만 여기 둔다.
export const NCS_SETS = Object.freeze([['의사소통', [3, 3, 2, 3, 3, 2, 2, 2]], ['수리', [3, 3, 3, 2, 2, 2]], ['문제해결', [3, 3, 3, 2, 2, 2]]].flatMap(([area, sizes]) => sizes.map(size => [area, size])).map(([area, size], i) => {
  const id = `s${String(i + 1).padStart(2, '0')}`; return Object.freeze({id, area, q: Object.freeze(Array.from({length: size}, (_, k) => `${id}-${k + 1}`))});
}));
const SET_AT = new Map(NCS_SETS.flatMap(x => [[x.id, x], ...x.q.map(q => [q, x])]));
/** 묶음 이름이나 묶음 문제 이름 → 그 묶음(없으면 undefined). */
export const setOf = id => SET_AT.get(id);
/** 진도 qs의 열쇠('41' 또는 's01-1') → 영역. */
export const areaOfKey = k => (k[0] === 's' ? setOf(k)?.area || '' : areaOf(Number(k)));
export const clockText = n => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
const plain = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, uuid = v => (typeof v === 'string' && UUID.test(v) ? v : '');
/** 과목의 노트 폴더 연결(2-5절): {folder 노트 폴더 번호, last 마지막으로 읽던 노트, read {노트: 읽은 날}, split 두 칸일 때 목록 칸 몫(0이면 기본)}. 폴더 이름·노트 글은 두지 않는다. */
export const cleanLib = v => { const s = plain(v), read = {}; for (const k in plain(s.read)) if (uuid(k) && Number.isFinite(s.read[k])) read[k] = s.read[k]; return {folder: uuid(s.folder), last: uuid(s.last), read, split: s.split > 0 && s.split < 1 ? s.split : 0}; };
export const cleanState = v => { const s = plain(v); return {done: plain(s.done), box: plain(s.box), qs: plain(s.qs), sets: plain(s.sets), cur: s.cur && typeof s.cur === 'object' ? s.cur : null, mocks: Array.isArray(s.mocks) ? s.mocks.slice(-20) : [], exam: isDay(s.exam) ? s.exam : '', lib: cleanLib(s.lib)}; };

/** 마지막으로 틀린 날(모르면 null). 마지막 결과가 틀림이면 다시 나오는 날의 하루 전이고, 그 뒤에 맞힌 것은 맞힐 때 적어 둔 l이다(적기 전에 맞힌 옛 기록은 모른다). */
export const lastWrong = v => (!v?.w ? null : v.b === 0 ? v.d - GAP[0] : Number.isFinite(v.l) ? v.l : null);
// 틀릴 때 고른 답(a): 보기 차례 0~ · NO_IDEA [모르겠어요] · LEFT 모의에서 안 푼 것. 카드처럼 고른 답이 없으면 두지 않는다.
export const NO_IDEA = -1, LEFT = -2;
/** 푼 결과 하나를 진도에 적는다(s를 고친다). id: 'q<번호>' 문제 · 's<묶음>-<차례>' 실전 묶음 문제 · 'k<일차>-<줄>' 단서 카드 · 'p<이름>' 유물 사진. pick: 고른 답(틀렸을 때만 남긴다). */
export function mark(s, id, ok, today, pick) {
  const was = s.box[id], b = ok ? Math.min(GAP.length - 1, was ? was.b + 1 : 2) : 0, l = lastWrong(was), a = ok ? was?.a : pick;
  s.box[id] = {b, d: today + GAP[b], w: (was?.w || 0) + (ok ? 0 : 1), ...(ok && l != null && {l}), ...(Number.isInteger(a) && {a})};
  if (id[0] === 'q' || id[0] === 's') { const n = id[0] === 'q' ? id.slice(1) : id, q = s.qs[n] || [0, 0]; s.qs[n] = [q[0] + (ok ? 1 : 0), q[1] + 1]; }
}
export const due = (s, today) => Object.entries(s.box).filter(([, v]) => v.d <= today).sort((a, b) => a[1].b - b[1].b || b[1].w - a[1].w || a[1].d - b[1].d || (a[0] < b[0] ? -1 : 1)).map(x => x[0]);
/** 오답(설계 2-6절): 한 번이라도 틀린 문항을 틀린 날이 가까운 것부터. now = 마지막으로 푼 결과가 틀림(오답), 아니면 그 뒤에 맞힌 것. */
export const wrongList = (s, known = () => true) => Object.entries(s.box).filter(([id, v]) => v?.w > 0 && known(id)).map(([id, v]) => ({id, w: v.w, day: lastWrong(v), a: v.a, now: v.b === 0})).sort(byWrongDay);
export const byWrongDay = (a, b) => (b.day ?? -1) - (a.day ?? -1) || b.w - a.w || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/** 다시 풀 차례: 틀린 지 오래된 것부터(하다 나가도 다음에는 아직 안 푼 것부터 나온다). 같은 지문의 문제는 처음 나온 자리에 차례대로 모은다. */
export function redoOrder(rows) {
  const packs = new Map(); for (const r of [...rows].sort((a, b) => byWrongDay(b, a))) { const k = `${r.topic}/${setOf(r.id)?.id || r.id}`; if (!packs.has(k)) packs.set(k, []); packs.get(k).push(r); }
  return [...packs.values()].flatMap(p => p.sort((a, b) => (a.id < b.id ? -1 : 1)));
}
export const nextLesson = (s, count) => { for (let i = 0; i < count; i++) if (!s.done[i]) return i; return -1; };
/** 안 해 본 것부터, 다 했으면 한 지 가장 오래된 것. */
export const nextTopic = (s, count) => { const n = nextLesson(s, count); if (n >= 0) return n; let at = 0; for (let i = 1; i < count; i++) if (s.done[i].d < s.done[at].d) at = i; return at; };
export const learned = (s, lessons) => lessons.flatMap((c, i) => (s.done[i] ? c.q : []));
/** 섞기. rnd를 주면 시험에서 같은 차례가 나온다. */
export function shuffle(list, rnd = Math.random) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export const least = (s, ids, rnd) => shuffle(ids, rnd).sort((a, b) => (s.qs[a]?.[1] || 0) - (s.qs[b]?.[1] || 0));
/** 모의: 묶음(시대·영역)마다 정한 수만큼, 덜 푼 문제부터. */
export function mockSet(s, rnd, parts = ERAS) { let from = 0; return parts.flatMap(([, to, count]) => { const ids = Array.from({length: to - from}, (_, i) => from + 1 + i); from = to; return least(s, ids, rnd).slice(0, count); }).sort((a, b) => a - b); }
/** 그 영역의 묶음을 덜 푼 것부터(문제를 모두 한 번씩 풀어야 한 번 푼 묶음). 푼 횟수가 같으면 번호 차례, rnd를 주면 섞은 차례. */
export const leastSets = (s, area, rnd) => { const all = NCS_SETS.filter(x => x.area === area), tries = x => Math.min(...x.q.map(q => s.qs[q]?.[1] || 0)); return (rnd ? shuffle(all, rnd) : all).sort((a, b) => tries(a) - tries(b)); };
/** 같은 지문의 문제를 처음 나온 자리에 차례대로 모은다(복습에서 지문이 한 번만 나오게). */
export const together = ids => [...new Set(ids.map(id => setOf(id)?.id || id))].flatMap(k => (setOf(k) ? setOf(k).q.filter(q => ids.includes(q)) : [k]));
/** NCS 모의: 영역마다 정한 수. 낱개 문제 뒤에 실전 묶음을 붙인 채로 둔다(묶음 문제 수만큼 낱개를 던다). */
export const ncsMock = (s, {parts, sets}, rnd = Math.random) => { let from = 0; return parts.flatMap(([area, to, count]) => {
  const ids = Array.from({length: to - from}, (_, i) => from + 1 + i), pack = leastSets(s, area, rnd).slice(0, sets[area] || 0).flatMap(x => x.q); from = to;
  return [...least(s, ids, rnd).slice(0, count - pack.length).sort((a, b) => a - b).map(n => `q${n}`), ...pack];
}); };
/** 남은 날에 견준 하루 분량 한 줄. */
export function paceLine(left, exam, today) {
  if (!left) return '과정을 다 마쳤어요. 이제 복습과 모의로 굳히면 돼요.';
  if (!exam) return `남은 과정은 ${left}일치예요. 시험일을 정하면 하루 몫을 셈해요.`;
  const days = dayNo(exam) - LAST_DAYS - today + 1;
  if (days < 1) return `시험이 가까워요. 남은 과정은 ${left}일치예요.`;
  return left <= days ? '하루 하나씩 하면 시험 12일 전에 끝나요.' : `시험 12일 전에 끝내려면 하루 ${Math.ceil(left / days * 10) / 10}개씩이에요.`;
}
export const examLine = (exam, today) => { if (!exam) return ''; const n = dayNo(exam) - today; return n > 0 ? `시험까지 ${n}일` : n === 0 ? '오늘 시험' : '시험 끝'; };

// ---------- 영어 말하기 ----------
export const SPEAK_KIND = Object.freeze({read: '지문 읽기', photo: '사진 묘사', qa: '질문에 답하기', info: '표 보고 답하기', op: '의견 말하기'});
export const SPEAK_NO = Object.freeze({read: '1~2번', photo: '3~4번', qa: '5~7번', info: '8~10번', op: '11번'});
const time = i => (i === 2 ? 30 : 15);
export const makeSpeak = {
  read: (d, no = 1) => [{type: 'read', no, prep: 45, ans: 45, qid: d.id, q: d.text, about: ''}],
  photo: (d, no = 3) => [{type: 'photo', no, prep: 45, ans: 30, qid: d.id, src: d.src, q: 'Describe the picture in as much detail as you can.', about: ''}],
  qa: d => d.q.map((q, i) => ({type: 'qa', no: 5 + i, prep: 3, ans: time(i), qid: d.id, first: !i, say: d.ctx, q, about: d.ctx})),
  info: d => d.q.map((q, i) => ({type: 'info', no: 8 + i, prep: 3, ans: time(i), qid: d.id, first: !i, twice: i === 2, say: d.who, table: {title: d.title, sub: d.sub, rows: d.rows}, q, about: [d.title, ...d.sub, ...d.rows.map(r => r.filter(Boolean).join(' | '))].join('\n')})),
  op: d => [{type: 'op', no: 11, prep: 45, ans: 60, qid: d.id, q: d.text, about: ''}],
};
/** 덜 푼 것, 오래전에 푼 것부터 count개. past: [{qid, t}] */
export function pickSpeak(ids, past, count, rnd = Math.random) {
  const seen = new Map(); for (const p of past) { const v = seen.get(p.qid) || [0, 0]; seen.set(p.qid, [v[0] + 1, Math.max(v[1], p.t || 0)]); }
  return shuffle(ids, rnd).sort((a, b) => { const x = seen.get(a) || [0, 0], y = seen.get(b) || [0, 0]; return x[0] - y[0] || x[1] - y[1]; }).slice(0, count);
}
/** 0.1초마다 잰 소리 크기 → 입 떼기까지·끝난 때·가장 긴 멈춤(초). 소리가 거의 없으면 모두 null. */
export function speechTimes(levels, total) {
  const s = [...levels].sort((a, b) => a - b), at = p => s[Math.floor(s.length * p)] || 0, peak = at(.95), line = Math.max(.006, Math.min(at(.15) * 2.2, peak * .5), peak * .12);
  const on = levels.map(v => v > line), a = on.indexOf(true), b = on.lastIndexOf(true);
  if (peak < .01 || a < 0) return {start: null, end: null, pause: null};
  let run = 0, pause = 0; for (let i = a; i <= b; i++) { run = on[i] ? 0 : run + 1; pause = Math.max(pause, run); }
  return {start: a / 10, end: Math.min(total, (b + 1) / 10), pause: pause / 10};
}
export const wordCount = t => (String(t).match(/[A-Za-z0-9'’]+/g) || []).length;
export const sec = n => (n == null ? '-' : `${(+n).toFixed(1).replace(/\.0$/, '')}초`);

// ---------- 공부 글의 형광펜·밑줄·댓글(설계 2-4절) ----------
// 글마다 안정된 이름(과목 + 갈래·번호·부분: 'lesson-3' 이야기 · 'note-2' 요약 노트 · 'q12' 문제 · 'q12.why' 그 해설 · 'set-s01' 묶음 지문 · 'tips' 외울 문장)을 밑줄·메모 표의 번호 칸(uuid)에 맞는 모양으로 바꾼다.
// 글이 조금 바뀌어도 이름은 그대로라 칠한 자리는 고른 글과 앞뒤 글로 다시 찾는다(text-highlights-model locate). 앞 여덟 글자는 과목, 나머지는 이름에서 셈한 값이다.
export const MARK_TOPICS = Object.freeze(['history', 'ncs', 'plant']);
const HEAD = '57d00000'.slice(0, 7);
function mix(text, seed) { // 32비트 섞기(cyrb 꼴). 글자 코드만 쓴다.
  let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return [a >>> 0, b >>> 0].map(n => n.toString(16).padStart(8, '0')).join('');
}
/** 과목과 글 이름 → 번호(uuid 모양). 모르는 과목이나 빈 이름은 ''. */
export function studyId(topic, name) {
  const t = MARK_TOPICS.indexOf(topic) + 1, text = String(name || ''); if (!t || !text) return '';
  const h = mix(text, 1) + mix(text, 2);
  return `${HEAD}${t.toString(16)}-${h.slice(0, 4)}-4${h.slice(4, 7)}-8${h.slice(7, 10)}-${h.slice(10, 22)}`;
}
/** 번호 → 과목(공부 글 번호가 아니면 ''). */
export const studyTopicOf = id => { const m = /^57d0000([1-9a-f])-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/.exec(String(id || '')); return (m && MARK_TOPICS[parseInt(m[1], 16) - 1]) || ''; };
/** 문항 글의 이름: 문제 칸은 문항 이름 그대로, 해설 칸은 '.why'. */
export const whyName = id => `${id}.why`;

// ---------- 노트 폴더로 읽는 과목(2-5절) ----------
// 노트 제목 '<과목> N권 M과 · 제목' · '<과목> N권 목차 · 제목'에서 권·과를 읽는다. 차례는 글자가 아니라 숫자다(10과가 2과 앞에 오지 않게). 번호가 없는 노트는 '그 밖'.
const LAST = 1e9;
export function noteLine(title) {
  const t = String(title ?? '').replace(/\s+/g, ' ').trim(), m = /(\d+)\s*권(?:\s*(\d+)\s*과|\s*(목차))?\s*[·:\-–—]?\s*(.*)$/.exec(t);
  if (!m) return {vol: LAST, ch: LAST, no: '', name: t || '제목 없음'};
  return {vol: Number(m[1]), ch: m[3] ? -1 : m[2] ? Number(m[2]) : LAST, no: m[3] ? '목차' : m[2] ? String(Number(m[2])) : '', name: m[4] || t};
}
/** 노트 줄들([{id, title}]) → 권마다의 묶음 [{key, name, rows: [{id, title, vol, ch, no, name}]}]. 권 → 목차 → 과 숫자 차례, 같으면 제목. */
export function noteShelf(notes) {
  const rows = (notes || []).map(n => ({id: n.id, title: n.title || '', ...noteLine(n.title)})).sort((a, b) => a.vol - b.vol || a.ch - b.ch || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0) || (a.id < b.id ? -1 : 1));
  const out = []; for (const r of rows) { const key = r.vol === LAST ? 'etc' : String(r.vol); if (out.at(-1)?.key !== key) out.push({key, name: r.vol === LAST ? '그 밖' : `${r.vol}권`, rows: []}); out.at(-1).rows.push(r); }
  return out;
}
/** 줄 앞에 보일 자리: '1권 3과' · '2권 목차' · ''(번호 없음). */
export const notePlace = r => (r.vol === LAST ? '' : `${r.vol}권${r.no ? ` ${r.no}${r.no === '목차' ? '' : '과'}` : ''}`);

// 과목 폴더를 저절로 잇기: 노트 폴더 가운데 이름이 과목 이름(공부 칸의 보기 이름과 그 줄임말)으로 시작하는 폴더를 찾는다. 사용자의 폴더 이름은 여기 적지 않는다.
// 잘못 잇지 않게 좁게 본다: 과목 폴더가 둘 넘게 모여 있는 상위 폴더 하나(가장 많이 모인 곳이 하나뿐일 때) 아래에서, 이 과목으로 시작하는 폴더가 꼭 하나일 때만. 애매하면 ''(사용자가 고른다).
export const LIB_NAMES = Object.freeze({history: ['한국사'], plant: ['식물보호', '식물'], tele: ['텔레마케팅', '텔레', '텔마', 'TM']});
const flatName = v => String(v ?? '').replace(/\s+/g, '').toLowerCase();
const isFor = (folder, topic) => (LIB_NAMES[topic] || []).some(n => flatName(folder?.name).startsWith(flatName(n)));
export function guessLibFolder(folders, topic) {
  const list = Array.isArray(folders) ? folders : [], mine = list.filter(f => isFor(f, topic)); if (!mine.length) return '';
  const kinds = new Map(); // 상위 폴더 → 그 아래에 폴더가 있는 과목들
  for (const f of list) for (const t in LIB_NAMES) if (isFor(f, t)) { const k = f.parent_id || ''; if (!kinds.has(k)) kinds.set(k, new Set()); kinds.get(k).add(t); }
  const best = Math.max(...[...kinds.values()].map(x => x.size)), homes = [...kinds].filter(([, x]) => x.size === best).map(([k]) => k);
  if (best < 2 || homes.length !== 1) return '';
  const here = mine.filter(f => (f.parent_id || '') === homes[0]); return here.length === 1 ? here[0].id : '';
}
