import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
// JOURNAL-일기목록 (명진 요청 2026-10-28 08:04): 일기 [목록] 보기. diary.js가 [달력 / 목록]을 바꾸고 이 모듈이 목록 칸(#diaryRoot 안의
// [data-diary-all]) 하나만 그린다(그 칸의 유일한 렌더러). 규칙은 diary-list-model.mjs, 읽기·저장은 diary-data.js(owner RLS, 내 일기만).
// - 줄: 왼쪽 40px 작은 그림(직접 올린 사진 먼저, 없으면 원드라이브 사진 — 일기에서 원드라이브 사진을 보는 연결이 켜져 있을 때만),
//   날짜·요일·제목, 본문 첫 줄(한 줄 말줄임), 오른쪽 ☆·⋯. 작은 그림은 화면에 보이는 줄부터 받는다(IntersectionObserver, 줄마다 한 장).
//   원드라이브 사진은 그 줄이 보일 때 그 달 목록을 한 번만 읽고(메모리), 그림은 diary-onedrive.js의 같은 대기열(보이는 칸 먼저)로 받는다.
// - 📌 고정·★ 별표: ☆ 누르기, ⋯ 메뉴, 폰은 줄 밀기 — S70-65 UI-밀기메뉴통일(명진 11/26 08:16 가안)로 따로 만든 밀기를 공용 줄 밀기(row-swipe.js)로 옮겼다:
//   왼쪽으로 밀면 [고정][별표][수정](끝까지 밀어도 칸만), 오른쪽으로 밀면 다른 목록처럼 그 줄이 골라진 채 '여러 개 고르기'([별표]·[고정] 한꺼번에).
//   [수정] = 그날 하루 기록 창 열기(⋯ [열기]와 같은 길 — 하루 기록은 그 창에서 고친다).
// - 찾기: 불러온 일기 글 안에서 찾는다. 전체 검색(app_search_records)은 일기를 일부러 빼 두었으므로(search_records 결정) 그 길을 넓히지 않는다.
//   S70-57 UI-검색창하나로: 옛 목록 위 찾기 줄([data-diary-lv-q])은 없앴고, 맨 위 칸 '하루 기록에서 찾기'(diary.js 등록)가 setQuery로 같은 걸러 내기를 쓴다.
// - DAY-합치기(요청 4273): '오늘 한 일'은 하루 기록 글 그 자체다(따로 읽어 붙이던 '한 일만 있는 날' 줄은 없앴다).
// - 기기 저장 없음: 펼친 달·찾기 글자·밀어 둔 줄은 메모리만, 고정·별표는 서버(일기 행 metadata).
import {readDiaryList, setDiaryMark, diaryPhotos, diaryCover, coverPick, photoElement, ownerScope} from './diary-data.js';
import {readDiaryShortRows} from './diary-tags-data.js';
import {findFor} from './screen-find.js'; // S70-67 SEARCH-비슷한것찾기: 공용 판정
import {buildDiaryList, rowText, dayLabel, diaryPinnedAt, diaryStarredAt, MARK_KEYS, withMark} from './diary-list-model.mjs';
import {quickAct, freshRead} from './quick-act.js'; // UI-바로반영(이슈 3885)
import {odPhotos, coverElement, odTakeWarmMonth} from './diary-onedrive.js';
import {nearOptions} from './photo-queue.mjs'; // 사진 미리 받기 여유 폭 규칙 한 곳
import {bindRowSwipe, PICK, EDIT} from './row-swipe.js';
import {createAnchoredMenu, keepMenus} from './anchored-menu.js';
import { chevHtml } from './fold-chevron.mjs';
import {iconHtml} from './tree-icons.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function createDiaryList({host, rt = window.KPTURuntime, odReady = async () => false, onOpen = () => {}, onMarked = () => {}, onRetryTag = () => {}}) {
  const state = {owner:'', loaded:false, loading:null, error:'', rows:[], truncated:false, filter:'all', query:'', opened:{}, busy:new Set(), note:'', epoch:0, tag:null};
  // 태그로 모아 보기(diary.js setTag): {days:Set|null, error, rows:짧은 줄|null}. 태그만이면 서버가 준 짧은 줄로 그리고(글을 받지 않음), 찾는 말이 함께면 전체 목록에서 그 날만 남긴다.
  const shortNow = () => !!state.tag && !state.query.trim();
  const rowsNow = () => shortNow() ? state.tag.rows || [] : state.tag ? state.rows.filter(row => state.tag.days?.has(row.journal_day)) : state.rows;
  const mapRows = change => { state.rows = change(state.rows); if (state.tag?.rows) state.tag.rows = change(state.tag.rows); };
  function loadTag() {
    const tag = state.tag;
    if (!shortNow() || host.hidden || !tag.days || tag.fresh || tag.loading) return;
    tag.loading = readDiaryShortRows([...tag.days], rt).then(rows => { tag.rows = rows; tag.fresh = true; }, () => { tag.error = true; })
      .finally(() => { tag.loading = null; if (state.tag === tag) paint(); });
  }
  const odCache = new Map(); // 'YYYY-MM' → Promise<odMonth|null>
  let observer = null;
  host.innerHTML = '<p class="diary-lv-note" data-diary-lv-note role="status"></p><div class="diary-lv-body" data-diary-lv-body></div>';
  const body = host.querySelector('[data-diary-lv-body]'), note = host.querySelector('[data-diary-lv-note]');
  const rowOf = day => rowsNow().find(row => row.journal_day === day) || null;
  const scopeNow = () => ownerScope(rt);

  async function load({force = false} = {}) {
    if (state.owner !== scopeNow()) reset();
    if (shortNow()) { if (force) state.loaded = false; if (force && state.tag.error) onRetryTag(); else loadTag(); return; }
    if (state.loaded && !force) return;
    if (state.loading && !force) return state.loading;
    const run = ++state.epoch, owner = scopeNow();
    state.error = ''; if (!state.loaded) { note.textContent = ''; body.innerHTML = waitHtml({rows:6}); }
    state.loading = freshRead(() => readDiaryList(rt)).then(({rows, truncated}) => {
      if (run !== state.epoch || owner !== scopeNow()) return;
      Object.assign(state, {owner, loaded:true, rows, truncated, error:''});
    }, () => {
      if (run !== state.epoch || owner !== scopeNow()) return;
      state.error = '하루 기록 목록을 불러오지 못했어요.';
    }).finally(() => { if (run === state.epoch) { state.loading = null; paint(); } });
    return state.loading;
  }
  function reset() {
    state.epoch++; observer?.disconnect(); odCache.clear();
    Object.assign(state, {owner:scopeNow(), loaded:false, loading:null, error:'', rows:[], truncated:false, opened:{}, busy:new Set(), note:''});
  }

  const markButtons = row => {
    const day = esc(row.journal_day), star = !!diaryStarredAt(row), busy = state.busy.has(row.journal_day) ? ' disabled' : '';
    return `<button type="button" class="diary-lv-star" data-diary-lv-star="${day}" aria-pressed="${star}" aria-label="${star ? '별표 풀기' : '별표'}"${busy}>${star ? '★' : '☆'}</button><button type="button" class="diary-lv-more" data-diary-lv-more="${day}" aria-haspopup="true" aria-expanded="false" aria-controls="diaryListMenu" aria-label="${esc(dayLabel(row.journal_day))} 메뉴"><span class="more-dots" aria-hidden="true">⋯</span></button>`;
  };
  function rowHtml(row) {
    const day = row.journal_day, photos = diaryPhotos(row), {title, line} = rowText(row, photos.length), pinned = !!diaryPinnedAt(row), star = !!diaryStarredAt(row);
    const label = `${dayLabel(day)}${title ? ' ' + title : ''}${pinned ? ', 고정' : ''}${star ? ', 별표' : ''}`;
    return `<div class="diary-lv-swipe" data-diary-lv-swipe="${esc(day)}">`
      + `<div class="diary-lv-row"><button type="button" class="diary-lv-open" data-diary-lv-open="${esc(day)}" aria-label="${esc(label)}"><span class="diary-lv-thumb" data-diary-lv-thumb="${esc(day)}" aria-hidden="true"></span><span class="diary-lv-text"><span class="diary-lv-top"><b>${esc(dayLabel(day))}</b>${title ? `<span class="diary-lv-title">${esc(title)}</span>` : ''}</span>${line ? `<span class="diary-lv-line">${esc(line)}</span>` : ''}</span></button>${markButtons(row)}</div></div>`;
  }
  // FILES-다시그리기메뉴자리: 메뉴가 열린 채 다시 그려도(재조회·다른 화면 알림) 열린 ⋯ 메뉴는 같은 줄의 새 칸에 붙는다(공용 keepMenus).
  var dlMenus; // 메뉴는 아래에서 만든다(그 전 그리기는 붙일 메뉴 없음)
  function paint() { return keepMenus(dlMenus || [], {attrs:['data-diary-lv-more']}, paintNow); }
  function paintNow() {
    if (host.hidden) return;
    observer?.disconnect();
    if (shortNow() ? state.tag.error : state.error) { note.textContent = ''; body.innerHTML = failHtml({retry: 'data-diary-lv-retry'}); return; }
    if (shortNow() ? !state.tag.rows : !state.loaded || (state.tag && !state.tag.days)) { note.textContent = ''; body.innerHTML = waitHtml({rows:6}); return; }
    const list = buildDiaryList(rowsNow(), {narrow:!!state.tag, filter:state.filter, query:state.query, opened:state.opened, find:state.query.trim() ? findFor('diary', state.query) : null});
    const empty = !list.total ? (state.query || (state.tag && state.filter !== 'star') ? '맞는 하루 기록 없음' : state.filter === 'star' ? '별표 하루 기록 없음' : '없음') : '';
    note.textContent = state.note || (state.truncated && !shortNow() ? '최근 하루 기록 1,000편만 보여요.' : '');
    const parts = [];
    if (list.pinned.length) parts.push(`<section class="diary-lv-group" aria-label="고정한 하루 기록"><h4 class="diary-lv-head is-pin">${iconHtml('pin')} 고정 <span>· ${list.pinned.length}</span></h4><div class="diary-lv-rows">${list.pinned.map(rowHtml).join('')}</div></section>`);
    for (const month of list.months) {
      parts.push(`<section class="diary-lv-group"><button type="button" class="diary-lv-head" data-diary-lv-month="${esc(month.key)}" aria-expanded="${month.open}">${esc(month.label)} <span>· ${month.count}</span>${chevHtml(month.open)}</button>${month.open ? `<div class="diary-lv-rows">${month.rows.map(rowHtml).join('')}</div>` : ''}</section>`);
    }
    body.innerHTML = empty ? emptyHtml(empty, {attrs: 'data-diary-lv-empty'}) : parts.join('');
    watchThumbs();
  }

  // 작은 그림: 보이는 줄부터 한 장씩.
  function watchThumbs() {
    const boxes = [...body.querySelectorAll('[data-diary-lv-thumb]')];
    if (typeof IntersectionObserver !== 'function') { boxes.slice(0, 20).forEach(fillThumb); return; }
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) { observer.unobserve(entry.target); fillThumb(entry.target); }
    }, nearOptions('200px 0px'));
    boxes.forEach(box => observer.observe(box));
  }
  function odMonthOf(key) {
    if (!odCache.has(key)) {
      const [y, m] = key.split('-').map(Number);
      odCache.set(key, odReady().then(on => (on ? odTakeWarmMonth(rt, y, m - 1) || odPhotos(rt, y, m - 1) : null)).catch(() => null)); // OD-미리받기: 앱을 켤 때 받아 둔 이번 달이 있으면 그것
    }
    return odCache.get(key);
  }
  async function fillThumb(box) {
    if (box.dataset.filled) return; box.dataset.filled = '1';
    const day = box.dataset.diaryLvThumb, row = rowOf(day), owner = state.owner;
    let cover = row ? diaryCover(row) : null; // 사진 칸 → 글 속 사진 → (없으면) 그날 원드라이브 첫 장 — 달력 칸과 같은 diaryCover
    if (!cover || (cover.kind !== 'od' && coverPick(row).startsWith('od:'))) { // 정한 대표가 원드라이브 사진이면 그달 목록에서 찾는다
      const month = await odMonthOf(day.slice(0, 7));
      if (owner !== state.owner || !box.isConnected) return;
      cover = diaryCover(row, month?.days?.[day]);
    }
    if (!cover) return;
    box.append(coverElement(cover, day, {rt})); box.classList.add('has-photo');
  }

  // 📌·★ 바꾸기. UI-바로반영(이슈 3885): 누르는 즉시 목록에 보이고(고정은 맨 위로) 서버 쓰기는 quick-act.js 줄로 뒤에서 — 같은 날은 차례대로·마지막 뜻만,
  //   서버가 거절하면 되돌리고 '…저장하지 못했어요 [다시 시도]'. 서버 답(새 updated_at)은 그 날에 더 새 뜻이 없을 때만 합친다.
  function toggleMark(day, kind) {
    const row = rowOf(day); if (!row) return;
    const key = MARK_KEYS[kind], on = !(kind === 'pin' ? diaryPinnedAt(row) : diaryStarredAt(row)), owner = state.owner, now = new Date();
    const put = v => () => { if (owner !== state.owner) return; mapRows(list => list.map(r => (r.journal_day === day ? {...r, metadata:withMark(r.metadata, key, v, now)} : r))); state.note = ''; paint(); };
    quickAct({key: 'diary:' + day, apply: put(on), revert: put(!on), fail: kind === 'pin' ? '고정을 저장하지 못했어요' : '별표를 저장하지 못했어요',
      send: async opt => {
        const saved = await setDiaryMark(rowOf(day) || row, key, on, rt, now);
        if (owner !== state.owner || !opt.latest()) return;
        mapRows(list => list.map(r => (r.journal_day === day ? {...r, metadata:saved.metadata, updated_at:saved.updated_at} : r)));
        onMarked(saved);
      }});
    host.querySelector(`[data-diary-lv-star="${CSS.escape(day)}"]`)?.focus({preventScroll:true});
  }

  const menu = createAnchoredMenu({id:'diaryListMenu', className:'diary-lv-menu', label:'하루 기록 메뉴', historyKey:'kptuDiaryListMenu', key:t => t.dataset.diaryLvMore,
    render:day => {
      const row = rowOf(day); if (!row) return '';
      return `<button type="button" data-diary-lv-menu="open">열기</button><button type="button" data-diary-lv-menu="pin">${iconHtml('pin')} ${diaryPinnedAt(row) ? '고정 풀기' : '고정'}</button><button type="button" data-diary-lv-menu="star">${diaryStarredAt(row) ? '★ 별표 풀기' : '☆ 별표'}</button>`;
    },
    onAction:(button, {id}) => { const act = button.dataset.diaryLvMenu; if (act === 'open') onOpen(id); else if (act) toggleMark(id, act); }});
  dlMenus = [menu];

  // 줄 밀기(폰, 터치만): 공용 row-swipe.js. 한 일만 있는 날(일기 없음)은 고정·별표가 없어 밀지 않는다.
  const swipe = bindRowSwipe(body, {row:'[data-diary-lv-swipe]', enabled:() => !host.hidden && (shortNow() ? !!state.tag.rows : state.loaded),
    actions:el => { const row = rowOf(el.dataset.diaryLvSwipe); if (!row || state.busy.has(row.journal_day)) return null;
      return {start:PICK, end:[{key:'pin', label:diaryPinnedAt(row) ? '고정 풀기' : '고정', tone:'muted'}, {key:'star', label:diaryStarredAt(row) ? '별표 풀기' : '별표', tone:'warning'}, {...EDIT, tone:'info'}]}; },
    run:(key, el) => { const day = el.dataset.diaryLvSwipe; if (!rowOf(day)) return; if (key === 'edit') onOpen(day); else if (key === 'pin' || key === 'star') toggleMark(day, key); },
    select:{attr:'data-diary-lv-swipe', label:'선택한 하루 기록', acts:() => [{key:'star', label:'별표'}, {key:'pin', label:'고정'}],
      run:async (key, ids) => { for (const day of ids) { const row = rowOf(day); if (!row) continue; const on = key === 'pin' ? diaryPinnedAt(row) : diaryStarredAt(row); if (!on) await toggleMark(day, key); } }}});

  host.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled || !host.contains(b)) return;
    const d = b.dataset;
    if (d.diaryLvOpen) onOpen(d.diaryLvOpen);
    else if (d.diaryLvStar) toggleMark(d.diaryLvStar, 'star');
    else if (d.diaryLvMore) menu.open(b);
    else if (d.diaryLvMonth) { const now = b.getAttribute('aria-expanded') === 'true'; state.opened[d.diaryLvMonth] = !now; paint(); host.querySelector(`[data-diary-lv-month="${CSS.escape(d.diaryLvMonth)}"]`)?.focus({preventScroll:true}); }
    else if (b.hasAttribute('data-diary-lv-retry')) load({force:true});
  });
  return {
    show() { host.hidden = false; if (state.owner !== scopeNow()) reset(); paint(); load(); },
    hide() { host.hidden = true; observer?.disconnect(); swipe.close(); swipe.stopPicking(); },
    reload() { if (state.owner !== scopeNow()) reset(); return load({force:true}); },
    setFilter(filter) { state.filter = filter === 'star' ? 'star' : 'all'; state.opened = {}; paint(); },
    get filter() { return state.filter; },
    // 맨 위 칸 '하루 기록에서 찾기'(diary.js)가 친 글자. 같은 글자면 다시 그리지 않는다. 메모리만.
    setQuery(q, {again} = {}) { const next = String(q ?? ''); if (next === state.query && !again) return; state.query = next; state.opened = {}; paint(); },
    get query() { return state.query; },
    // 태그로 모아 볼 날들(null = 풀기). 같은 태그를 다시 읽은 것이면 새 줄이 올 때까지 앞 줄을 그대로 둔다.
    setTag(tag) {
      const was = state.tag;
      if (!tag && !was) return;
      state.tag = tag && {key:tag.key, days:tag.days, error:tag.error, rows:was?.key === tag.key && tag.days && !tag.error ? was.rows : null, fresh:false, loading:null};
      if (was?.key !== state.tag?.key) state.opened = {};
      paint(); if (!host.hidden) load();
    },
    // 그날 일기에서 돌아왔을 때 그 줄로.
    focusDay(day) { const b = host.querySelector(`[data-diary-lv-open="${CSS.escape(day)}"]`); if (b) { b.scrollIntoView({block:'nearest'}); b.focus({preventScroll:true}); } },
    // 일기 화면(달력 쪽)에서 바뀐 행을 목록에도 반영한다(없던 날이면 다음 reload 때).
    syncRow(row) { if (!row?.journal_day) return; const at = state.rows.findIndex(r => r.journal_day === row.journal_day); if (at >= 0) { state.rows[at] = {...state.rows[at], ...row}; } },
    // 하루 기록의 날짜를 바꿨다: 다시 읽기 전에도 옛 날짜 줄이 남지 않게 그 줄을 새 날짜로.
    moveRow(row) { if (state.rows.some(r => r.id === row.id)) state.rows = [...state.rows.filter(r => r.id !== row.id), row]; },
    dropDay(day) { mapRows(list => list.filter(r => r.journal_day !== day)); },
    reset,
  };
}
