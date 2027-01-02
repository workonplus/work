// PHOTO-사람(요청 3652번): 사진 화면(photos.js)과 [사람] 화면(photo-people.js)을 잇는 한 곳 — 불러오기, 이름으로 찾기(③-6), 크게 보기 얼굴 줄(③-4).
// photos.js에서 뗀 덩어리(docs/rules/big-files.md). [사람] 화면이 떴는지·못 불러왔는지·허용을 아는지의 주인은 여기 하나다. 그리는 곳은 그대로다(보기 상자·사진 목록 = photos.js, 사람 = photo-people.js).
// 이름은 화면 메모리와 사람 표에만 있다: 친 글에 이름이 있으면 어느 찾기 요청에도 그 글을 싣지 않고 사람 번호만 보낸다.
import {PEOPLE_FEATURE} from './photo-people-model.mjs';
import {FIND_LIMIT} from './photo-find-query.mjs';
import {photoActButtons} from './photo-act-bar.mjs';

/**
 * cx: {allowed()(서버 허용 목록), hasPhone()(폰 앱인지), create(모듈) → 사람 화면, asked(promise)(찾기 실패로 바꾸기),
 *  inPeople()(지금 [사람] 보기인지), q()(친 글, 없으면 ''), body(그릴 칸), redraw()(크게 보기 다시), again()(이름 목록을 알게 됨 — 미뤄 둔 찾기를 다시)}
 */
export function createPeopleLink(cx) {
  let now = null, load = null, failed = false, known = false, asking = null;
  const on = () => cx.hasPhone() && !!cx.allowed()?.includes(PEOPLE_FEATURE);
  const need = () => (now ? Promise.resolve() : load ||= import('./photo-people.js').then(m => { now = cx.create(m); }, () => { failed = true; }).then(() => { load = null; }));

  // 친 글 → {groups(사람 번호), words(나머지 낱말)} | null(이름이 없음).
  const split = () => (cx.q() && on() && now ? now.split(cx.q()) : null);
  // 이름 목록을 아직 모르면 알 때까지 묻지 않는다(그 글이 이름일 수 있다).
  function wait() {
    if (!cx.q() || !cx.hasPhone() || failed || (known && !on()) || now?.namesKnown()) return false;
    if (known) asking ||= need().then(() => now?.loadNames()).catch(() => {}).then(() => { asking = null; if (cx.q()) cx.again(); });
    return true;
  }
  // 한 사람 화면의 고르기 막대. 별표·옮기기 자리에 [다른 사람으로]·[이 사람 아님], 한 장만 골랐으면 공유 자리에 [대표 사진으로]
  // (꾹 누르기 = 고르기라 누르는 수가 가장 적은 길. 그때 [공유]는 [메뉴] 맨 위로 — 막대는 다섯 칸까지).
  const IDS = ['personMove', 'personNot', 'personCover'], attr = id => `data-photos-act-${id.toLowerCase()}`;
  const coverOne = group => cx.inPeople() && group.length === 1 && !!now?.canCover(group[0]);
  const bar = {
    html: () => photoActButtons(IDS, attr), coverOne,
    paint(el, group, busy) {
      const inPerson = cx.inPeople(), one = coverOne(group), at = id => el.querySelector(`[${attr(id)}]`);
      for (const id of ['personMove', 'personNot']) { const b = at(id); b.hidden = !inPerson; b.disabled = !group.length || busy; }
      at('personCover').hidden = !one; at('share').hidden = one;
      for (const id of ['star', 'move']) at(id).hidden = inPerson;
    },
    // 막대 단추를 눌렀으면 참. done = 고르기 끝내기.
    click(b, group, done) {
      const id = IDS.find(x => b.matches(`[${attr(x)}]`)); if (!id) return false;
      if (id === 'personMove') now?.movePicked(group, b, done); else if (id === 'personNot') now?.notPicked(group, done); else now?.coverFrom(group[0], done);
      return true;
    },
  };
  // 이름 목록을 못 받았다: 이름인지 알 수 없으니 화면 밖(드라이브·비슷한 말 AI)으로는 보내지 않고 내 사진 표에서만 찾는다.
  const lost = () => !!cx.q() && on() && (failed || (!!now && !now.hasNames()));
  return {
    get now() { return now; }, get failed() { return failed; }, get known() { return known; },
    on, need, split, wait, bar, inside: () => !!split() || lost(),
    learn() { known = true; }, retry() { failed = false; },
    reset() { now?.reset(); known = failed = false; },
    // 사람 번호로 찾기(photo-find-walk에 줄 물음).
    query: who => ({queries: [{p_people: who.groups, p_words: who.words, p_from: null, p_to: null, p_limit: FIND_LIMIT}], find: x => cx.asked(now.findPhotos(x)), dayKeys: async () => []}),
    // 찾은 사진 위에 맞은 사람 칸. 바뀐 것이 없으면 그대로 둔다.
    paintFound(list) {
      const f = cx.q() && on() && now ? now.found(cx.q()) : null; let el = cx.body.querySelector('[data-photos-people-found]');
      if (!f?.sig) { el?.remove(); return; }
      if (!el) { el = document.createElement('div'); el.dataset.photosPeopleFound = ''; list.before(el); }
      if (el.dataset.sig !== f.sig) { el.dataset.sig = f.sig; el.replaceChildren(...f.nodes()); }
    },
    // 크게 보기 얼굴 줄. 사람 화면을 아직 안 불러왔으면 불러온 뒤 다시 그린다. 못 불러오면 줄 없이.
    faces(item, near) { if (now) return now.faces(item, near); if (!failed) void need().then(() => { if (now) cx.redraw(); }); return []; },
  };
}
