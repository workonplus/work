// 하루 기록 해시태그 화면 부품(2026-12-25 사용자 결정). 규칙은 diary-tags.mjs, 읽기는 diary-tags-data.js(서버 app_diary_tag_words), 제안 목록은 ed-tag-suggest.js.
// 이 모듈이 주인인 것: 찾기 글자(text)와 거기서 나온 거르기(on), 글에서 눌러 연 겹(frame), 태그 한 줄([data-diary-tag-bar]). 달력·목록 그리기는 그대로 diary.js·diary-list.js다.
// - 거르기의 원본은 찾기 글자 하나다: 글 속 태그를 누르면 '#태그'를 찾기에 넣는 것과 같다. 그래서 어느 길로 와도 달력(그 날만 사진·점·바탕)과 목록(그 글만)이 같다.
// - 글에서 눌러 열면 겹 하나를 얹는다: 뒤로가기·✕·같은 태그 다시 누르기 = 누르기 전 그날 그 자리. 거른 채로 다른 태그를 누르면 태그만 바뀐다(뒤로가기는 처음 그날).
// - 날짜마다 든 태그는 한 번 읽어 이 탭 메모리에 두고(글은 받지 않음), 글이 바뀌면(stale) 다시 읽는다. 하루 기록이 잠긴 동안에는 화면이 열리지 않아 부르는 곳이 없다. 저장하는 것 없음.
import {ownerScope} from './diary-data.js';
import {readDiaryTagWords} from './diary-tags-data.js';
import {tagsInText, daysOfWords, tagGroupsOf, splitTagQuery, daysWithTags, diaryTagKey} from './diary-tags.mjs';
import {tagSuggest} from './ed-tag-suggest.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BLOCK = 'p,li,h1,h2,h3,h4,h5,h6,td,th,summary,blockquote,pre,div';

/** day() → 열린 날(없거나 쓰는 중이면 null), hold() → 열린 날의 자리를 떼어 돌려줌, back(자리) → 되돌려 놓고 달이 다르면 true, open(날, 달이 다름) → 그날 열기(달을 읽으면 약속). */
export function createDiaryTags({rt, root, list, allowed, fail, day, paint, closeDay, place, hold, back, open}) {
  let owner = '', days = null, groups = [], seq = 0, at = -1, flight = null; // 읽어 둔 것
  let text = '', on = null, frame = null, tap = 0;                           // on: {tags, key, label, days:Set|null, error}
  const barBox = root.querySelector('[data-diary-tag-bar]');
  const fresh = () => at === seq && owner === ownerScope(rt);
  const forget = () => { owner = ownerScope(rt); days = null; groups = []; seq++; flight = null; };
  function load() {
    if (owner !== ownerScope(rt)) forget();
    if (days && fresh()) return Promise.resolve(days);
    if (flight?.seq === seq) return flight.p;
    const mine = flight = {seq, p: null};
    return mine.p = readDiaryTagWords(rt).then(words => {
      const got = daysOfWords(words);
      if (flight === mine) { days = got; groups = tagGroupsOf(got); at = mine.seq; flight = null; }
      return got;
    }, error => { if (flight === mine) flight = null; throw error; });
  }
  // 찾기 글자가 바뀌었다(맨 위 칸 또는 태그 누르기). '#낱말'은 태그 조건, 나머지는 원래 찾기.
  function find(raw, opt) {
    text = String(raw ?? '');
    const got = allowed() ? splitTagQuery(text) : {tags: []}, key = got.tags.map(t => t.key).join(' ');
    if (!got.tags.length) on = null; else if (on?.key !== key) on = {tags: got.tags, key, label: got.tags.map(t => '#' + t.tag).join(' '), days: null, error: false};
    if (on && fresh()) on.days = daysWithTags(days, got.tags.map(t => t.key));
    list.setQuery(on ? got.rest : text, opt); list.setTag(on);
    paint();
    if (on && !on.days) void refresh();
  }
  async function refresh() {
    const mine = on;
    if (!mine) return;
    try { const all = await load(); if (on !== mine) return; mine.days = daysWithTags(all, mine.tags.map(t => t.key)); mine.error = false; }
    catch { if (on !== mine) return; mine.error = true; }
    list.setTag(mine); paint();
  }
  async function press(tag) {
    const from = day(), run = ++tap;
    if (!from) return;
    if (on?.key === diaryTagKey(tag) && !list.query) return close();
    try { await load(); } catch { if (run === tap) fail('태그를 불러오지 못했어요. 다시 눌러 주세요.'); return; }
    if (run !== tap || day() !== from) return;
    if (frame) closeDay();
    else {
      const mine = frame = {...hold(), tag, text};
      closeDay({fromBack: true});
      mine.layer = window.KPTURouter?.layer?.open('diary-tag', {close: () => { restore(mine); return true; }, reopen: () => press(tag)}) || null;
    }
    find('#' + tag); place();
    root.querySelector('.diary-head').scrollIntoView({block: 'nearest', behavior: 'instant'});
  }
  function restore(mine) {
    if (frame !== mine) return;
    frame = null; tap++;
    const moved = back(mine);
    find(mine.text);
    const spot = () => {
      const el = day() === mine.day && [...root.querySelectorAll('[data-diary-tag]')].find(x => x.dataset.diaryTag === mine.tag);
      if (el) { el.scrollIntoView({block: 'center', behavior: 'instant'}); el.focus({preventScroll: true}); }
    };
    Promise.resolve(open(mine.day, moved)).then(spot);
  }
  function close() {
    const mine = frame;
    if (!mine) { find(''); return; }
    if (day()) closeDay();
    mine.layer?.close(); restore(mine);
  }
  function bar(hide, idle) {
    barBox.hidden = !on || hide;
    const html = on ? `<button type="button" class="row-act diary-tag-off" data-diary-tag-off aria-label="${esc(on.label)} 모아 보기 닫기">${esc(on.label)}${on.days ? ` <span class="diary-tag-num">${on.days.size}</span>` : ''} <span aria-hidden="true">✕</span></button>` : '';
    if (barBox.dataset.sign !== html) { barBox.dataset.sign = html; barBox.innerHTML = html; }
    if (on?.days && !on.error && idle && !fresh() && flight?.seq !== seq) void refresh(); // 글이 바뀐 뒤 거른 화면으로 돌아왔다
  }
  // 읽는 글의 #낱말을 누를 수 있는 글자(span role=button)로. 글자·자리는 그대로고 색만 다르다.
  function mark(host) {
    if (!allowed()) return;
    const keys = on?.tags.map(t => t.key) || [], runs = [];
    const walk = document.createTreeWalker(host, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let run = null, found = 0;
    // 한 문단 안에서 서식으로 나뉜 글자 마디를 이어 붙여 본다('#별'만 굵게 한 '#별빛'도 태그 하나).
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      if (node.nodeType === Node.ELEMENT_NODE) { if (node.tagName === 'BR' && run) run.text += '\n'; continue; }
      const block = node.parentElement.closest(BLOCK) || host;
      if (run?.block !== block) runs.push(run = {block, text: '', parts: []});
      run.parts.unshift({node, from: run.text.length}); run.text += node.data;
    }
    for (const part of runs) for (const t of tagsInText(part.text).reverse()) for (const {node, from} of part.parts) {
      const a = Math.max(t.from - from, 0), b = Math.min(t.to - from, node.data.length);
      if (a >= b || node.parentElement?.closest('a,button,iframe,svg')) continue;
      const el = document.createElement('span');
      el.className = 'diary-tag'; el.dataset.diaryTag = t.tag; el.setAttribute('role', 'button'); el.tabIndex = t.from >= from ? 0 : -1;
      el.setAttribute('aria-pressed', String(keys.includes(t.key)));
      const range = document.createRange(); range.setStart(node, a); range.setEnd(node, b); range.surroundContents(el);
      found++;
    }
    if (found) void load().catch(() => {}); // 누르면 바로 보이게 미리 읽어 둔다(못 읽으면 누를 때 다시)
  }
  const tagAt = event => event.target.closest?.('[data-diary-tag]');
  root.addEventListener('click', event => { const el = tagAt(event); if (el) void press(el.dataset.diaryTag); });
  root.addEventListener('keydown', event => { const el = tagAt(event); if (el && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); void press(el.dataset.diaryTag); } });
  return {
    get on() { return on; }, get text() { return text; }, get framed() { return !!frame; },
    find, refresh, close, bar, mark,
    stale() { seq++; if (on) on.error = false; },
    // 다른 화면으로 갔다: 겹은 라우터가 잊으므로 눌러 연 거르기를 푼다(찾기 칸에 쓴 글자는 그대로).
    leave() { tap++; if (frame) { frame = null; find(''); } },
    // 로그인이 바뀌었다.
    reset() { tap++; frame = null; forget(); if (on) { on = null; text = ''; list.setQuery(''); list.setTag(null); } },
    // 쓰는 칸에 줄 '#태그' 제안 부품(운영자 작업공간만).
    typing() { if (!allowed()) return null; void load().catch(() => {}); return tagSuggest(() => (owner === ownerScope(rt) ? groups : [])); },
  };
}
