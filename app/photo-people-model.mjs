import {initialsOf} from './find-match-model.mjs';
// PHOTO-사람 ③-1(요청 3652번, 설계 docs/design/photo-people-screen.md, 고른 모양 docs/design/approved/photo-people.md): 셈만(DOM·네트워크 없음).
// 서버 답을 거르고, 얼굴 상자로 사진에서 얼굴만 보이게 할 자리를 셈하고, 달마다 묶는다. 얼굴 숫자값(embedding)은 이 화면 어디에서도 다루지 않는다.
export const PEOPLE_FEATURE = 'photo_people';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, DAY = /^\d{4}-\d{2}-\d{2}$/;
const count = v => (Number.isInteger(v) && v > 0 ? v : 0);
// 사진 열쇠: 폰 = 'ms:<번호>', 원드라이브 = 그 사진 번호(':'가 없어 서로 섞이지 않는다 — 사진 칸의 key와 같은 글자).
const KEY = {phone: /^ms:\d{1,18}$/, onedrive: /^[A-Za-z0-9!_.-]{1,200}$/};
export const onPhoneKey = key => KEY.phone.test(key || '');
// 얼굴 하나: {id, key(사진 열쇠), box[왼쪽, 위, 오른쪽, 아래] 0~1000}. 모양이 어긋나면 null.
export function toFace(id, source, key, box) {
  const b = Array.isArray(box) ? box.map(Number) : [];
  if (!UUID.test(id || '') || !Object.hasOwn(KEY, source || '') || !KEY[source].test(key || '') || b.length !== 4 || b.some(n => !(n >= 0 && n <= 1000)) || b[2] <= b[0] || b[3] <= b[1]) return null;
  return {id, key, box: b};
}
export const phoneId = key => String(key || '').replace(/^ms:/, '');
/** app_photo_people_list() 답 → {people, groups, asks(물어볼 얼굴 수), more, marks(서버가 없는 사진을 표시하고 빼는가), snooze(서버가 안 모으기를 미루기로 받는가)}. */
export function parsePeople(v) {
  const face = f => (f ? toFace(f.id, f.s, f.k, f.b) : null);
  const people = (Array.isArray(v?.people) ? v.people : []).filter(p => UUID.test(p?.id || '') && typeof p.name === 'string' && p.name).map(p => ({id: p.id, name: p.name, photos: count(p.photos), asks: count(p.asks), cover: face(p.cover)}));
  const groups = (Array.isArray(v?.groups) ? v.groups : []).filter(g => UUID.test(g?.id || '')).map(g => ({id: g.id, photos: count(g.photos), faces: (Array.isArray(g.faces) ? g.faces : []).map(face).filter(Boolean)}));
  return {people, groups, asks: people.reduce((n, p) => n + p.asks, 0), more: count(v?.more), ...(v?.marks === true ? {marks: true} : {}), ...(v?.snooze === true ? {snooze: true} : {})};
}
/** 물어볼 얼굴 줄 → 사람마다 [{person, faces}] (사람 목록 차례). '그 사람 아님'이 이미 있는 얼굴은 다시 묻지 않는다. */
export function groupAsks(rows, people) {
  const by = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const f = toFace(r?.id, r?.source, r?.item_key, r?.box);
    if (!f || (r.nots || []).some(n => n?.person_id === r.cand_person_id)) continue;
    f.day = DAY.test(r.taken_day || '') ? r.taken_day : '';
    if (!by.has(r.cand_person_id)) by.set(r.cand_person_id, []);
    by.get(r.cand_person_id).push(f);
  }
  return people.filter(p => by.has(p.id)).map(p => ({person: p, faces: by.get(p.id)}));
}
/** 얼굴 상자 + 그림 크기 → 정사각 칸에서 그림을 놓을 자리(칸 폭에 대한 %). 상자 둘레에 여백을 두고, 사진 밖으로 나가지 않게 당긴다. */
export const FACE_ROOM = 1.7;
export function faceCrop(box, width, height) {
  if (!(width > 0) || !(height > 0)) return null;
  const x0 = box[0] / 1000 * width, y0 = box[1] / 1000 * height, w = (box[2] - box[0]) / 1000 * width, h = (box[3] - box[1]) / 1000 * height;
  const side = Math.min(Math.max(w, h) * FACE_ROOM, width, height);
  const left = Math.min(Math.max(x0 + w / 2 - side / 2, 0), width - side), top = Math.min(Math.max(y0 + h / 2 - side / 2, 0), height - side);
  const pct = n => Math.round(n / side * 1e4) / 100;
  return {width: pct(width), height: pct(height), left: -pct(left) || 0, top: -pct(top) || 0};
}
/** 작게 찍힌 얼굴은 큰 미리보기에서 자른다(흐리지 않게). */
export const faceSize = box => (Math.max(box[2] - box[0], box[3] - box[1]) < 300 ? 'large' : 'small');
/** 'YYYY-MM-DD' → '10월 3일', 없으면 '날짜 모름'. */
export const dayWord = day => (DAY.test(day || '') ? `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일` : '날짜 모름');
const comma = n => n.toLocaleString('en-US');
/** 훑은 장수 한 줄. 다 봤거나 모르면 ''(줄 없음). */
export const scanWord = s => (!s || s.done >= s.total ? '' : `사진 ${comma(s.done)} / ${comma(s.total)}장 봄`);
export const monthWord = day => (DAY.test(day || '') ? `${Number(day.slice(0, 4))}년 ${Number(day.slice(5, 7))}월` : '날짜 모름');
/** 사진 줄(최근 먼저) → 달마다 [{title, items}]. 이어진 같은 달만 한 묶음(더 받은 쪽도 같은 규칙으로 이어 붙는다). */
export function byMonth(items) {
  const out = [];
  for (const it of items) { const title = monthWord(it.day); if (out.at(-1)?.title === title) out.at(-1).items.push(it); else out.push({title, items: [it]}); }
  return out;
}
/** 확인 단추 글자: 모두 맞아요 → n장 맞아요 · n장 아니에요 → 모두 아니에요. */
export const judgeWord = (all, no) => (!no ? '모두 맞아요' : no === all ? '모두 아니에요' : `${all - no}장 맞아요 · ${no}장 아니에요`);
export const judgedWord = (name, yes, no) => (yes ? `${name} 사진에 ${yes}장을 넣었어요${no ? ` · ${no}장은 뺐어요` : ''}` : `${no}장을 뺐어요`);

// ---- ③-2 이름 ----
export const NAME_MAX = 30;
/** 적은 이름 다듬기(서버 검사와 같은 규칙: 앞뒤 빈칸·줄바꿈 없이 1~30자). 비면 ''. */
export const cleanName = v => [...String(v ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, ' ').trim()].slice(0, NAME_MAX).join('').trim();
/** 저장해도 되나: '' = 됨, 아니면 창에 쓸 한 줄. 같은 이름은 한 번 알리고, 같은 글자로 한 번 더 누르면 저장한다(told = 앞서 알린 이름). */
export function nameTrouble(name, people, {self = '', told = ''} = {}) {
  if (!name) return '이름을 적어 주세요.';
  return told !== name && people.some(p => p.id !== self && p.name === name) ? '같은 이름이 있어요. 다른 사람이면 저장을 한 번 더 누르세요.' : '';
}

// ---- ③-4 크게 보기 얼굴 줄 ----
/** 한 얼굴 줄 → {id, key, box, state, person, group, ask}(ask = 묻는 중인 사람, '아님'이라고 했으면 없음). 모르는 모양은 null. */
export function toPlace(r) {
  const f = toFace(r?.id, r?.source, r?.item_key, r?.box);
  if (!f) return null;
  const ask = r.state === 'pending' && r.cand_person_id && !(r.nots || []).some(n => n?.person_id === r.cand_person_id) ? r.cand_person_id : '';
  return {...f, state: r.state, person: ['auto', 'me'].includes(r.state) ? r.person_id || '' : '', group: r.cluster_id || '', cand: r.cand_person_id || '', ask};
}
/** 사진 하나의 얼굴 이름표(왼쪽부터): [{face, name, kind: 'person'|'ask'|'none', person}]. 이름을 모르는(방금 삭제된) 사람은 '이름 없음'. */
export function faceTags(list, people) {
  const of = id => people.find(p => p.id === id);
  return [...list].sort((a, b) => a.box[0] - b.box[0]).map(face => {
    const p = of(face.person), q = !p && of(face.ask);
    return p ? {face, name: p.name, kind: 'person', person: p} : q ? {face, name: `${q.name}?`, kind: 'ask', person: q} : {face, name: '이름 없음', kind: 'none', person: null};
  });
}

// ---- ③-6 이름으로 찾기 ----
const bare = v => String(v ?? '').normalize('NFC').toLowerCase().replace(/\s+/g, '');
/** 친 낱말이 이 이름인가: 이름 앞부분(치는 중 글자까지)이나 초성 앞부분. */
export function nameMatches(name, word) {
  const n = bare(name), w = bare(word);
  if (!n || !w) return false;
  return /^[ㄱ-ㅎ]+$/.test(w) ? initialsOf(n).startsWith(w) : n.normalize('NFD').startsWith(w.normalize('NFD')) || typing(n, w);
}
// '가오ㄴ'처럼 마지막 글자만 낱자로 남은 때.
const typing = (n, w) => /[ㄱ-ㅎ]$/.test(w) && w.length > 1 && n.startsWith(w.slice(0, -1)) && initialsOf(n.slice(w.length - 1, w.length)) === w.slice(-1);
/** 친 글 → {groups: [낱말마다 맞은 사람 번호들], words: 나머지 낱말, ids: 맞은 사람 모두}. 맞은 이름이 없으면 null. 이름은 groups·words 어디에도 남지 않는다. */
export function splitNames(text, people) {
  const t = String(text ?? '').normalize('NFC').trim().split(/\s+/).filter(Boolean), groups = [], words = [], ids = new Set();
  for (let i = 0; i < t.length;) {
    let hit = [], n = Math.min(4, t.length - i);
    for (; n > 0; n--) { const w = t.slice(i, i + n).join(''); hit = people.filter(p => (n === 1 || /\s/.test(p.name)) && nameMatches(p.name, w)); if (hit.length) break; }
    if (hit.length) { groups.push(hit.slice(0, 20).map(p => p.id)); hit.forEach(p => ids.add(p.id)); i += n; } else words.push(t[i++]);
  }
  return groups.length ? {groups: groups.slice(0, 5), words: words.slice(0, 10).map(w => [...w].slice(0, 30).join('')), ids: [...ids]} : null;
}
