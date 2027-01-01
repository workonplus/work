// STUDY-TAB 공부 글의 형광펜·밑줄·댓글(설계 docs/design/study-tab.md 2-4절): 공부 칸에서 읽는 글(이야기·푸는 법·해설·외울 문장·요약 노트)을 노트와 같은 글 칸으로 만든다.
// 저장·고르기 줄·칠하기·본문 속 댓글은 모두 공용 부품(text-highlights.js·text-select-bar.js·memo-store.js) 그대로다. 여기는 글 칸의 이름과 켜고 끄기만 맡는다.
// 글 칸 = [data-st-read="<과목>/<이름>"]. 이름 → 번호는 study-model.mjs studyId. 꺼 둔 칸([data-st-read-off])은 칠한 것·댓글을 그리지 않고 고르기 줄도 뜨지 않는다:
// 풀기 전의 문제·지문은 꺼 두어, 전에 칠한 자리나 댓글로 답이 드러나지 않는다. 답을 고르면 켠다.
import {el} from './dom.js';
import {studyId, studyTopicOf, whyName} from '../study-model.mjs';

const TOPIC_NAMES = Object.freeze({history: '한국사', ncs: 'NCS', plant: '식물보호'});
let lib = null, mods = null, reading = null, failed = false;
const memoSubs = new Set();
/** 공용 부품과 내 밑줄·댓글을 받는다(공부 칸을 그리기 전에 — 글이 그려진 뒤에 표시가 늦게 붙어 줄이 밀리지 않게). 못 받아도 공부는 그대로 된다.
 *  못 읽은 것은 남겨 두지 않는다: 공부에 다시 들어오거나 과목을 바꿀 때마다 부르고, 그때 아직 못 읽었으면 다시 읽는다(읽은 뒤에는 가진 것을 쓴다). 답: 읽었으면 참. */
export function marksReady() {
  return reading ||= (async () => {
    try {
      mods ||= await Promise.all([import('../text-highlights.js'), import('../text-select-bar.js'), import('../memo-store.js')]);
      const [h, b, m] = mods; if (!lib) m.onMemos(() => { for (const fn of memoSubs) fn(); }); lib = {h, b, m};
      const got = await Promise.allSettled([h.loadHighlights(), m.loadMemos()]); // 이미 읽었으면 가진 것을 바로 준다
      failed = got[0].status === 'rejected';
    } catch { failed = true; }
    reading = null; return !failed;
  })();
}
/** 밑줄을 아직 못 읽었나(그러면 칠한 것이 안 보인다 — 지워진 것이 아니다). */
export const marksFailed = () => failed;
const parse = zone => { const key = zone.dataset.stRead || '', at = key.indexOf('/'); return {topic: key.slice(0, at), name: key.slice(at + 1)}; };
const idOf = zone => { const {topic, name} = parse(zone); return studyId(topic, name); };
// 공부 칸에서 읽는 노트(notes.js): 글 칸 = [data-st-note="<노트 번호>"]. 출처는 노트 그대로라(종류 note) 노트 화면에서 남긴 밑줄·댓글이 그대로 보이고, 여기서 남긴 것도 노트 화면에 보인다.
const ZONES = '[data-st-read],[data-st-note]';
const sourceOf = zone => {
  if (zone.dataset.stNote) return {type: 'note', id: zone.dataset.stNote, title: zone.dataset.stTitle || '노트', media: '노트', date: null, url: ''};
  const {topic} = parse(zone), id = idOf(zone); return id ? {type: 'study', id, title: `${TOPIC_NAMES[topic]} · ${zone.dataset.stTitle || ''}`.slice(0, 200), media: '공부'} : null;
};

/** 글 칸 하나를 다시 칠한다(꺼진 칸은 표시를 걷는다). */
function paintOne(zone) { if (lib) lib.h.paintMarks(zone, zone.dataset.stNote ? lib.h.sourceMarks('note', zone.dataset.stNote) : zone.hasAttribute('data-st-read') ? lib.h.sourceMarks('study', idOf(zone)) : []); }
/** root 안의 글 칸을 모두 칠한다. 글을 그린 쪽이 그린 바로 뒤에 부른다. */
export function paintRead(root) { if (lib && root) for (const z of root.querySelectorAll(`${ZONES},[data-st-read-off]`)) paintOne(z); }

/** 과목 하나의 글 칸 만들기. box(이름, 제목, 내용, {on}) → 칸. on=false면 꺼 둔 칸. */
export function reader(topic) {
  const key = name => `${topic}/${name}`;
  return {
    box: (name, title, kids, {on = true, cls = ''} = {}) => el('div', {class: `st-read${cls ? ` ${cls}` : ''}`, [on ? 'data-st-read' : 'data-st-read-off']: key(name), 'data-st-title': title}, kids),
    /** 있는 칸(지문 칸처럼 이미 그려 둔 것)에 이름을 붙인다. */
    name(zone, name, title, on) { zone.classList.add('st-read'); zone.dataset.stTitle = title; zone.removeAttribute('data-st-read'); zone.removeAttribute('data-st-read-off'); zone.setAttribute(on ? 'data-st-read' : 'data-st-read-off', key(name)); return zone; },
    whyName,
  };
}
/** root 안의 꺼 둔 칸을 켜거나(답을 고른 뒤) 켠 칸을 끈다(다음 문제로 넘어갈 때의 지문). */
export function turnRead(root, on) {
  const [from, to] = on ? ['data-st-read-off', 'data-st-read'] : ['data-st-read', 'data-st-read-off'];
  for (const z of root?.querySelectorAll(`[${from}]`) || []) { z.setAttribute(to, z.getAttribute(from)); z.removeAttribute(from); if (!on) lib?.b.hideSelectBar(); paintOne(z); }
}

/** 공부 칸(root)에 고르기 줄과 표시 누르기를 묶는다. 한 번만. 밑줄 목록이 바뀌면(칠하기·지우기·색 바꾸기) 보이는 글 칸을 다시 칠한다. */
export function bindRead(root) {
  if (!lib || root.dataset.stMarks) return; root.dataset.stMarks = '1';
  const {h, b} = lib;
  h.bindMarks(root);
  b.bindSelectZone(root, {zone: ZONES, source: sourceOf, onNote: h.noteFromSelection, marks: h.markActions});
  h.onHighlights(() => { if (root.isConnected) paintRead(root); });
}

/** 번호 → {topic, find(names)}: 그 과목이 아는 이름들 가운데 이 번호인 것. 다른 화면(댓글·밑줄 모아 보기)에서 그 글을 열 때 쓴다. */
export const topicOfId = studyTopicOf;
export const nameOfId = (topic, id, names) => { for (const n of names) if (studyId(topic, n) === id) return n; return ''; };
/** 연 글에서 그 밑줄 자리로 간다(공용 revealMark). 글 칸이 없으면 아무것도 하지 않는다. */
export function revealRead(root, id, mark) {
  const zone = [...root.querySelectorAll('[data-st-read]')].find(z => idOf(z) === id);
  if (zone && mark && lib) void lib.h.revealMark(zone, mark, {final: true});
  return !!zone;
}

/** 노트마다 댓글 수(Map 노트 번호 → 수). 댓글 목록은 공용 메모 목록 하나다(memo-store.js). */
export function noteMemoCounts() { const out = new Map(); for (const m of lib?.m.memosNow?.() || []) if (m.target_type === 'note') out.set(m.target_id, (out.get(m.target_id) || 0) + 1); return out; }
/** 밑줄·댓글을 서버에서 다시 받는다(AI 연결이나 다른 기기가 방금 남긴 것이 보이게). 못 받으면 가진 것 그대로. */
export const freshMarks = () => (lib ? Promise.all([lib.h.loadHighlights({force: true}).catch(() => {}), lib.m.loadMemos({force: true}).catch(() => {})]) : Promise.resolve());
/** 댓글 목록이 바뀌면 부른다(줄의 댓글 수). 돌려주는 함수로 끊는다. */
// 부품을 받기 전에 걸어도 된다(받으면 그때부터 알린다 — 전에는 부품보다 먼저 건 화면이 알림을 못 받았다).
export const onMemoChange = fn => { memoSubs.add(fn); return () => memoSubs.delete(fn); };
/** 그 글 칸의 그 밑줄 자리로. */
export const revealIn = (zone, mark) => { if (zone && mark && lib) void lib.h.revealMark(zone, mark, {final: true}); };
