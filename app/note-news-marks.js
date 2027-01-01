import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {ftFolderRowHtml, ftFocusHtml} from './folder-tree-ui.mjs';
import {treeIconHtml} from './tree-icons.js';
import {loadHighlights, highlightsNow, onHighlightRows, openMarkMenu} from './text-highlights.js';
import {highlightRowHtml} from './now-highlights.js';
import {readSavedRows} from './now-saved.js';
import {CHANGED as READING_CHANGED, listItems} from './reading-data.js';
import {freshRead} from './quick-act.js';
import {myFeaturesOrNull} from './my-features.js';
import {bindNowRows, hoverActsHtml} from './now-row-acts.js';
import {ribbonHtml} from './row-marks.mjs';
import {canDeleteNews} from './now-marks.js';
import {requestNewsOpen} from './news-request.mjs';
import {openOnScreen, openTelegramItem} from './source-open.js';
import {lockedLineHtml} from './locked-line.mjs';
import {sourceLocked} from './source-lock.js';
import {askMirrors, mirrorHidden, MIRROR_EVENT} from './mirror-lock.js';
import {notify} from './small-notice.js';
import {openRowMenu, appMenuPoint} from './row-menu.js';
import {sourceTag, quoteGone} from './text-highlights-model.mjs';
import {visibleMarks, marksNewsOn, NEWS_HL, NEWS_SAVED, isNewsAt, NEWS_NAMES, SAVED_KINDS, keepSavedKind, filterSavedKind, savedEntries, savedLine, newsSearch, searchHead, hlGroupsPresent, keepHlGroup, hlRowsOf} from './note-news-marks-model.mjs';
import {writtenNoteOf, liveSaved} from './note-written-model.mjs';
// SVN1(요청 이슈 3985): '저장한 글' 칸의 줄은 읽기 › 저장한 글과 같은 읽기(reading-data.js listItems — 표 app_reading_items 전부)에서 온다.
// 폰 공유하기·주소 직접 넣기·News 저장 어느 길로 넣었든 같은 표의 줄이라 저절로 함께 보인다(따로 채우기·복사본 없음).
// UI-바로반영(이슈 3885): 누른 뜻이 서버에 들어간 뒤에 읽는다(옛 목록이 방금 누른 화면을 덮지 않게).
const readSavedFresh = () => freshRead(() => listItems()).then(rows => (Array.isArray(rows) ? savedEntries(rows) : null));
// 내가 넣은 기사의 [기사 삭제] 판단에만 쓰는 News 글 칸(기사 origin·manual_at). 못 읽어도 줄은 그대로 보인다.
const readArticles = () => readSavedRows().then(rows => new Map((rows || []).filter(r => r?.type === 'news').map(r => [r.id, r.row]))).catch(() => new Map());
// NOTE-News밑줄보관보기(사용자 11/15 '가'·'추천대로', 시안 docs/design/mockups/note-news-marks.html ①~④):
// 노트 [폴더] 목록 맨 아래(폴더 없음 밑) 얇은 줄 'News에서' + [밑줄 n]·[보관한 글 n]. 노트가 아니라 News와 같은 서버 자료를 그대로 읽어 보인다 —
// 밑줄은 text-highlights.js가 들고 있는 같은 목록(News에서 지우거나 메모를 고치면 이 칸도 바로 같게), 보관한 글은 읽을 거리 [News]와 같은 읽기(now-saved.js readSavedRows — S68-24 News [보관] 탭은 없앰).
// 새 저장 표·기기 저장·복사본 없음. 이 모듈은 노트 칸의 두 상자([data-nnm-head] 찾은 수 머리, [data-nnm] 목록)의 유일한 그리기 주인이다.
// 줄 모양·메뉴는 News 부품 그대로: 밑줄 줄 = now-highlights.js highlightRowHtml + 밑줄 메뉴(openMarkMenu, 여기서는 [원문에서 보기]를 더함),
// 보관한 글 줄 ⋯·우클릭·밀기 = now-row-acts.js bindNowRows(보관 풀기). 줄을 누르면 News로 가서 그 글(밑줄이면 그 자리)을 연다(news-request.mjs).
// [목록]·[보드]·[태그]·[메모]·[달력] 보기에는 넣지 않는다(노트가 아님 — 껍데기 basket-notes.js가 [폴더]·[밑줄] 보기에서만 부른다).
// NOTE-밑줄탭(2026-11-30 사용자 "밑줄도 메모처럼 따로 탭을 만들어 주는 게 어때요? 그리고 폴더에서는 밑줄이랑 메모를 빼는 거죠" · "밑줄은 지금이 좋아 유지"):
// 밑줄 목록은 [폴더] 아래 '밑줄' 줄이 아니라 노트 보기 [밑줄]에 그린다(줄 모양·메뉴·누르면 원문 그 자리·'원문이 바뀌었어요'는 그대로, 위에 출처 칩).
// [폴더] 아래 상자에는 '저장한 글'(운영자 기능일 때만) 한 줄만 남는다('메모' 줄도 뺐다 — [메모] 보기가 그 자리).
// S62-17 NOTE-노트에서도밑줄(11/15 사용자): 노트 본문에서 저장한 밑줄(source_type 'note')도 같은 '밑줄' 목록에 새 것이 위로 함께 쌓인다.
// 줄 앞 출처 꼬리표 노트·News·텔레그램. 노트 밑줄 줄을 누르면 껍데기의 openNote(노트 id, 밑줄 id)로 그 노트 그 자리, 노트 글이 바뀌어 고른 글이 없으면 줄에 '원문이 바뀌었어요'.
// 머리 줄 [News에서 보기 ↗]는 뺐다(11/15 17:57 확정 — 줄마다 원문으로 감). '보관한 글' 머리 줄도 같은 규칙으로 뺐다.
// 바깥 글자는 모두 esc로만 그린다. 로그에 밑줄 글·제목을 남기지 않는다.

// 끌어 놓기 열쇠(reorder-drag.js data-reorder-id): '저장한 글' 줄. 폴더 'f:'·노트 'n:'·'폴더 없음' 'o'와 겹치지 않는다.
export const SAVED_KEY = 's';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const MORE = '<span class="more-dots" aria-hidden="true">⋯</span>';

// onChange(): 자료가 새로 왔다(껍데기가 목록을 다시 그린다 — 줄 수·찾은 수가 바뀜).
// openNote(noteId, highlightId): 노트 밑줄을 그 노트 그 자리로 연다. noteText(noteId): 노트 글자(raw_text), 노트가 없으면 null, 아직 모르면 undefined.
// written: 저장한 글 줄이 있는 노트 묶음(note-written-place.js) — 목록을 읽을 때마다 맞춘다. noteOf(noteId): 노트 화면이 아는 노트({title, raw_text}).
// openNoteMenu(단추, noteId, x, y): 직접 쓴 글 줄 ⋯·우클릭 = 그 노트의 줄 메뉴(수정·폴더로 옮기기·삭제). 못 열면 false.
// noteHidden(noteId): 그 노트가 잠근 노트 폴더에 있어 가려졌나(SEC-기능PIN잠금 S67-14) — 그 노트 밑줄은 '밑줄' 목록에 두지 않는다.
export function createNoteNewsMarks({head, box, onChange = () => {}, openNote = null, noteText = () => undefined, noteHidden = () => false,
  written = null, noteOf = () => undefined, openNoteMenu = () => false} = {}) {
  let saved = null, savedFailed = false, hlFailed = false, kind = 'all', seq = 0, off = false, changed = false, arts = new Map();
  // NEWS-운영자만(S63-03): News는 운영자 기능 키 'outside'가 있는 계정만. 키가 없다는 답이면 '보관한 글' 줄을 빼고(읽지도 않음) 밑줄은 노트 밑줄만 보인다
  // (News·텔레그램 밑줄은 누르면 News로 가므로). 모인 밑줄·보관은 지우지 않는다. 답을 모르면(null) 지금처럼 다 보인다(메뉴 myFeaturesOrNull 규칙과 같음).
  let newsOn = true;
  // S68-09: 읽을 거리 밑줄은 모든 사람 것(누르면 읽을 거리 화면으로) — News 기능 키와 상관없이 노트 밑줄과 함께 보인다.
  // S69-04: 저장한 글 [밑줄] 탭과 같은 한 규칙(visibleMarks) — 같은 목록·같은 개수.
  // MENU125b: 옛 저장한 글 [밑줄] 보기가 하던 잠금 규칙(SEC-기능PIN잠금)도 여기서 지킨다 — 텔레그램을 잠가 두었으면 텔레그램 밑줄은 목록·출처 칩·찾기에 글로 나오지 않고
  // 목록 맨 아래 '텔레그램 밑줄 n줄 · 잠김 [풀기]' 한 줄(공용 locked-line.mjs — 풀기는 공용 잠금 창).
  const hlAll = () => visibleMarks(highlightsNow(), {newsOn, noteHidden});
  const tgLocked = () => sourceLocked('telegram');
  // 저장한 글의 '직접 쓴 글'에 그은 밑줄: 그 노트가 잠근 폴더에 있으면 노트 밑줄과 같이 두지 않는다(mirror-lock.js).
  const hlNow = () => { const all = hlAll()?.filter(h => !mirrorHidden(h.source_type, h.source_id)); return all && tgLocked() ? all.filter(h => h.source_type !== 'telegram') : all; };
  const lockedLine = () => { const n = tgLocked() ? (hlAll() || []).filter(h => h.source_type === 'telegram').length : 0; return n ? lockedLineHtml({features: ['telegram'], label: '텔레그램 밑줄', count: n, cls: 'nbx-faint forget-locked', attrs: 'data-nh-locked'}) : ''; };
  for (const type of ['kptu:feature-lock-changed', MIRROR_EVENT]) window.addEventListener(type, () => { if (!off) onChange(); });
  const savedNow = () => liveSaved(saved, {noteOf, hidden: noteHidden});
  const tellWritten = () => { if (saved) written?.fromRows(saved.map(e => e.row)); else if (savedFailed) written?.lost(); };
  async function load() {
    const my = ++seq;
    off = false; changed = false;
    const features = await myFeaturesOrNull().catch(() => null);
    if (my !== seq) return;
    newsOn = marksNewsOn(features);
    if (!newsOn) { saved = []; savedFailed = false; }
    const [hl, sv, ar] = await Promise.allSettled([loadHighlights({force: true}), newsOn ? readSavedFresh() : Promise.resolve([]), newsOn ? readArticles() : Promise.resolve(new Map())]);
    if (my !== seq) return;
    await askMirrors((highlightsNow() || []).filter(h => h.source_type === 'reading').map(h => ({type: 'reading', ref: h.source_id})));
    if (my !== seq) return;
    if (ar.status === 'fulfilled') arts = ar.value;
    hlFailed = hl.status === 'rejected' && !highlightsNow();
    if (sv.status === 'fulfilled' && sv.value) { saved = sv.value; savedFailed = false; }
    else if (sv.status === 'rejected' || sv.value === null) savedFailed = !saved;
    if (changed) { changed = false; if (saved) { await reloadSaved(); return; } }
    tellWritten();
    onChange();
  }
  // NFT1(요청 4855번): '저장한 글' 줄이 있는지(운영자 기능)만 먼저 — 나무를 처음 그리기 전에 안다. 수는 load()가 온 뒤 그 줄 제자리에.
  const known = async () => { const features = await myFeaturesOrNull().catch(() => null); newsOn = marksNewsOn(features); };
  async function reloadSaved() {
    const my = ++seq;
    if (!newsOn) { if (my === seq) onChange(); return; }
    try { const got = await readSavedFresh(); if (my === seq && got) { saved = got; savedFailed = false; tellWritten(); } } catch { /* 그대로 */ }
    if (my === seq) onChange();
  }
  // 저장한 글 표가 바뀌면(공유하기로 넣기·저장한 글 화면에서 삭제 등 reading-data.js 쓰기) 이 칸도 다시 읽는다 — 두 목록이 늘 같다.
  // 처음 읽는 중이면 그 답이 바뀌기 전 것일 수 있어, 받은 뒤 한 번 다시 읽는다(changed).
  window.addEventListener(READING_CHANGED, () => { if (off) return; if (saved) void reloadSaved(); else changed = true; });
  onHighlightRows(() => { if (!off) onChange(); }); // V91-HL4: 밑줄·형광 줄 메모가 바뀌면
  const svCount = () => saved?.length ?? null;

  // '저장한 글' 줄(운영자 기능일 때만, 노트 폴더 줄과 같은 공용 줄 — 노트를 끌어 놓으면 저장한 글로 간다, 열쇠 SAVED_KEY). at: 지금 고른 곳(PC 나무에서 표시).
  // NOTE-밑줄탭: '밑줄'·'메모' 줄은 없앴다(노트 보기 [밑줄]·[메모]가 그 자리). 줄이 없으면 빈 글자. 폴더 목록과 나누는 얇은 구분 줄은 껍데기가 둔다(휴지통 줄과 함께).
  function navHtml({tree = false, at = null} = {}) {
    if (!newsOn) return '';
    const count = svCount(), name = NEWS_NAMES[NEWS_SAVED];
    return ftFolderRowHtml({name, count: count ?? '', countLabel: count === null ? '' : `${name} ${count}개`, depth: 0, hasContent: false,
        current: tree && at === NEWS_SAVED, tree, className: 'nx-news-item', icon: treeIconHtml('starred', {className: 'ft-ico'}), rowAttrs: {'data-nx-news-item': NEWS_SAVED, 'data-reorder-id': SAVED_KEY}, mainAttrs: {'data-nx-open': NEWS_SAVED}});
  }
  // [밑줄] 보기 위 출처 칩(껍데기가 [메모] 보기와 같은 칩 꼴로 그린다). 목록을 아직 모르면 null.
  const hlGroups = () => { const all = hlNow(); return all ? hlGroupsPresent(all) : null; };
  const keepGroup = g => keepHlGroup(g, hlNow() || []);

  const gone = h => { if (h?.source_type !== 'note') return false; const t = noteText(h.source_id); return t !== undefined && quoteGone(t, h.quote); };
  const hlRows = (list, tag = '') => list.map(h => highlightRowHtml(h, {tag, src: sourceTag(h), gone: gone(h)})).join('');
  function savedRowHtml(r, tag = '') {
    const l = savedLine(r);
    // 보관 = 별표(S67-09). S67-11: ★은 단추 — 누르면 보관에서 빼기(News 줄 ★과 같은 dropSaved, 5초 [되돌리기]). 찾기 결과 꼬리표 줄은 그대로 글자.
    const mark = tag ? `<span class="nnm-tag">${esc(tag)}</span>` : '';
    const star = tag ? '' : ribbonHtml('nnm-star'); // V91-HL5: 별표 대신 책갈피 리본(News 줄과 같은 부품 row-marks.mjs)
    const del = l.link?.type === 'news' && canDeleteNews(arts.get(l.link.id));
    // 원래 글 연결이 없는 줄(공유하기·주소 넣기)은 마우스 단추 없이 ⋯·우클릭 [삭제]만(저장한 글 화면 직접 넣은 줄 삭제와 같은 묻고 지우기).
    return `<div class="nnm-sv now-row" data-nw-key="${esc(l.key)}"${writtenNoteOf(r) ? ` data-nnm-note="${esc(writtenNoteOf(r))}"` : ''}>${star}<button type="button" class="ghost nnm-open" data-nnm-saved="${esc(l.key)}">${mark}<span class="nnm-t">${esc(l.title)}</span><span class="nnm-m">${esc([l.media, l.day].filter(Boolean).join(' · '))}</span></button>${l.link ? hoverActsHtml({saved: true, canDelete: del}) : ''}<button type="button" class="icon-btn basket-row-more" data-now-more data-nnm-more="${esc(l.id)}" aria-haspopup="true" aria-expanded="false" aria-label="저장한 글 메뉴">${MORE}</button></div>`;
  }
  // 밑줄 목록(노트 [밑줄] 보기): group = 출처 칩, query = 위 찾기 칸 글자.
  function hlListHtml({group = '', query = ''} = {}) {
    const all = hlNow();
    if (!all) return hlFailed ? failHtml({retry: 'data-nnm-retry'}) : waitHtml({rows: 4, h: 56});
    const list = hlRowsOf(all, {group, query}), locked = group ? '' : lockedLine();
    return list.length ? `<div class="nh-list nw-card nnm-card">${hlRows(list)}</div>${locked}`
      : locked && !query ? locked : locked + emptyHtml(query ? '찾은 밑줄 없음' : '저장한 밑줄 없음', {attrs: 'data-nnm-empty'});
  }
  function listHtml(at) {
    const chips = `<div class="filter-chips nnm-chips" role="group" aria-label="저장한 글 거르기">${SAVED_KINDS.map(k => `<button type="button" class="ds-chip" data-nnm-kind="${k.id}" aria-pressed="${kind === k.id}">${esc(k.label)}</button>`).join('')}</div>`;
    if (!newsOn) return emptyHtml('저장한 글 없음', {attrs: 'data-nnm-empty'});
    if (!saved) return chips + (savedFailed ? failHtml({retry: 'data-nnm-retry'}) : waitHtml({rows: 4, h: 40}));
    const list = filterSavedKind(savedNow(), kind);
    return chips + (list.length ? `<div class="nw-card nnm-card">${list.map(r => savedRowHtml(r)).join('')}</div>` : emptyHtml('저장한 글 없음', {attrs: 'data-nnm-empty'}));
  }

  // 그리기(껍데기 renderList가 부른다). at: 지금 자리, query: 노트 검색 글자, phone: 폰 '그 폴더만' 상자, notes: 찾은 노트 수.
  // hlView: 노트 [밑줄] 보기(group = 고른 출처 칩) — 머리 없이 밑줄 목록만.
  function paint({at = null, query = '', phone = false, notes = 0, folderView = true, hlView = false, group = ''} = {}) {
    if (!head || !box) return;
    if (hlView) { head.hidden = true; head.replaceChildren(); box.hidden = false; box.innerHTML = hlListHtml({group, query}); return; }
    if (!folderView) { clear(); return; }
    if (query) {
      const hit = newsSearch({highlights: hlNow() || [], saved: savedNow().filter(e => !e.hidden), query});
      head.hidden = false;
      head.innerHTML = `<span class="nnm-q">'${esc(query)}' 찾은 것</span><span class="nnm-n">${esc(searchHead(notes, hit.highlights.length, hit.saved.length))}</span>`;
      const rows = hlRows(hit.highlights, '밑줄') + hit.saved.map(r => savedRowHtml(r, '저장한 글')).join('');
      box.hidden = !rows;
      box.innerHTML = rows ? `<div class="nw-card nnm-card nnm-found">${rows}</div>` : '';
      return;
    }
    head.hidden = true; head.replaceChildren();
    if (at !== NEWS_SAVED) { box.hidden = true; box.replaceChildren(); return; }
    box.hidden = false;
    const count = svCount(), name = NEWS_NAMES[at];
    if (phone) {
      // 머리 아이콘은 폴더가 아니라 그 줄 아이콘(밑줄 = 노란 띠, 보관한 글 = 별) — 노트 왼쪽 목록 줄과 같은 아이콘(시안 note-news-marks.html).
      const ico = treeIconHtml('starred', {className: 'ft-ico'});
      box.innerHTML = ftFocusHtml({back: {'data-nx-back': ''}, trail: [{label: '노트', attrs: {'data-nx-at': ''}}], name, icon: ico, count: count === null ? '' : String(count), body: listHtml(at), attrs: {'data-nnm-focus': at}});
      return;
    }
    box.innerHTML = `<div class="nnm-head">${treeIconHtml('starred', {className: 'ft-ico'})}<b>${esc(name)}</b>${count === null ? '' : `<span class="nnm-n">${count}</span>`}</div>${listHtml(at)}`;
  }
  function clear() { if (head) { head.hidden = true; head.replaceChildren(); } if (box) { box.hidden = true; box.replaceChildren(); } }
  // 노트 검색에 걸린 밑줄·보관 수(껍데기의 '맞는 노트 없음'을 가린다).
  const hits = query => { if (!query) return 0; const h = newsSearch({highlights: hlNow() || [], saved: savedNow().filter(e => !e.hidden), query}); return h.highlights.length + h.saved.length; };

  // S71-76 NAV-뒤로가기직전화면: 다른 화면(읽을 거리·저장한 글·브리핑 룸)으로 가는 길은 openOnScreen 한 길 — 뒤로가기 한 번 = 노트 그 목록 그 자리.
  const goNews = () => openOnScreen('outside');
  const readingIdOf = el => { const k = String(el?.dataset?.nwKey || ''); return k.startsWith('reading:') ? k.slice('reading:'.length) : ''; };
  // 줄 열기: News 글을 가리키는 줄은 News 그 글(옛 길 그대로), 그 밖은 저장한 글 화면 그 글(밑줄 '저장한 글' 출처와 같은 길).
  // 직접 쓴 글은 그 노트를 이 화면에서 연다 — 뒤로 한 번 = 이 칸 그대로.
  const writtenAt = key => { const id = key.startsWith('reading:') ? key.slice('reading:'.length) : ''; return id ? writtenNoteOf((saved || []).find(e => e.key === id)) : ''; };
  function openSaved(key) {
    const note = writtenAt(key);
    if (note && noteOf(note) && openNote) { openNote(note, null); return; }
    if (key.startsWith('reading:')) { window.KPTUReadingOpen = {id: key.slice('reading:'.length)}; void openOnScreen('reading'); return; }
    const [type, id] = key.split(':');
    if (requestNewsOpen({type, id})) void goNews();
  }
  // TRASH-저장한글(이슈 3636) + UI-바로반영(이슈 3885): 직접 넣은 글 [삭제]는 저장한 글 화면과 같은 길 — 묻지 않고 휴지통으로, 줄은 바로 빠지고
  // 서버는 뒤에서('글을 휴지통으로 옮겼어요 · 되돌리기'). 서버가 거절하면 줄이 다시 보이고 '저장하지 못했어요 [다시 시도]'.
  async function removePlain(id, anchor) {
    const row = (saved || []).find(e => e.key === id);
    if (!row) return;
    const {trashReadingRow} = await import('./reading-trash.js');
    void trashReadingRow(id, {anchor,
      hide: () => { if (saved) saved = saved.filter(e => e.key !== id); tellWritten(); onChange(); },
      show: () => { if (saved && !saved.some(e => e.key === id)) { saved = [...saved, row]; tellWritten(); onChange(); } },
      afterChange: () => reloadSaved()});
  }
  function plainMenu(trigger, el, at = null) {
    const id = readingIdOf(el), note = writtenAt('reading:' + id);
    if (note && openNoteMenu(el.querySelector('[data-now-more]') || trigger, note, at)) return;
    openRowMenu(trigger, {key: 'reading:' + id, title: (el.querySelector('.nnm-t')?.textContent || '').trim(), at, row: el,
      items: [{id: 'delete', label: '삭제'}], run: k => { if (k === 'delete') void removePlain(id, el); }});
  }
  const openSummaryForMark = async h => {
    try {
      const [m, model] = await Promise.all([import('./summary-note-create.js'), import('./summary-note-model.mjs')]);
      if (!(await m.openSummaryOfDoc(h.source_id))) notify(model.SUMMARY_NOTE_GONE, {record: false});
    } catch { notify('요약 노트를 열지 못했어요.', {error: true}); }
  };
  const openHighlight = h => {
    if (!h) return;
    if (h.source_type === 'note') { openNote?.(h.source_id, h.id); return; }
    if (h.source_type === 'reading') { window.KPTUReadingOpen = {id: h.source_id, highlight: h.id}; void openOnScreen('reading'); return; }
    // SUMMARY-자료요약노트 ③: 옛 브리핑 밑줄(종류 brief, source_id = 자료 id)은 그 자료를 가리키는 요약 노트로. 없으면 알림 한 줄(밑줄은 그대로).
    if (h.source_type === 'brief') { void openSummaryForMark(h); return; }
    // 텔레그램 원문 밑줄: 텔레그램 화면에서 그 방·날·소식 원문을 열고 그 밑줄 자리로(옛 저장한 글 [밑줄]과 같은 길 — 뒤로가기 한 번 = 이 목록).
    if (h.source_type === 'telegram') {
      const lost = () => notify('원래 글을 찾지 못했어요 · 밑줄은 그대로 있어요', {record: false});
      void openTelegramItem(h.source_id, {highlight: h.id}).then(ok => { if (!ok) lost(); }, lost);
      return;
    }
    // 공부 글 밑줄(STUDY-TAB): 공부 칸이 그 과목의 그 글을 열고 밑줄 자리로 간다.
    if (h.source_type === 'study') { window.KPTUStudyOpen = {id: h.source_id, highlight: h.id}; void openOnScreen('study'); return; }
    if (requestNewsOpen({type: h.source_type, id: h.source_id, highlight: h.id})) void goNews();
  };
  box?.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !box.contains(b)) return;
    if (b.matches('[data-nnm-retry]')) { hlFailed = false; savedFailed = false; onChange(); void load(); return; }
    if (b.matches('[data-nh-more]') && b.dataset.hlId) { openMarkMenu(b, {onSource: openHighlight}); return; }
    if (b.matches('[data-nh-open]')) { openHighlight((hlNow() || []).find(x => x.id === b.dataset.nhOpen)); return; }
    if (b.matches('[data-nnm-kind]')) { kind = keepSavedKind(b.dataset.nnmKind); onChange(); box.querySelector(`[data-nnm-kind="${kind}"]`)?.focus({preventScroll: true}); return; }
    if (b.matches('[data-nnm-saved]')) { openSaved(String(b.dataset.nnmSaved)); return; }
    if (b.matches('[data-now-more]')) { const el = b.closest('[data-nw-key]'); if (readingIdOf(el)) plainMenu(b, el); return; }
  });
  // 원래 글 연결이 없는 줄 우클릭(PC) — News 줄은 bindNowRows가 연다.
  box?.addEventListener('contextmenu', e => {
    const el = e.target.closest?.('[data-nw-key]');
    if (!el || !box.contains(el) || !readingIdOf(el)) return;
    const at = appMenuPoint(e, el); if (!at) return;
    e.preventDefault();
    plainMenu(el, el, at);
  });
  bindNowRows(box, {row: '[data-nw-key]', saved: true, titleOf: el => el.querySelector('.nnm-t')?.textContent || '',
    itemOf: el => { const [type, id] = String(el.dataset.nwKey || '').split(':'); return (type === 'outside' || type === 'news') && id ? {type, id} : null; },
    canDelete: item => item.type === 'news' && canDeleteNews(arts.get(item.id)),
    changed: (item, k, on) => { if ((k === 'release' || (k === 'delete' && on)) && saved) saved = saved.filter(e => !(e.link?.type === item.type && e.link?.id === item.id)); onChange(); void reloadSaved(); }});
  // 노트 화면에서 지운 노트의 줄은 바로 뺀다(서버는 휴지통 노트의 줄을 주지 않는다 — 되살리면 다시 읽을 때 돌아온다).
  const dropNotes = ids => { if (!saved) return; const gone = new Set(ids.map(id => String(id).toLowerCase())); saved = saved.filter(e => !gone.has(writtenNoteOf(e).toLowerCase())); };
  return {load, known, savedOn: () => newsOn, reloadSaved, dropNotes, paint, navHtml, hits, clear, hlGroups, keepGroup, reset: () => { seq++; off = true; newsOn = true; written?.reset(); saved = null; savedFailed = false; hlFailed = false; kind = 'all'; arts = new Map(); clear(); }};
}
export {NEWS_HL, NEWS_SAVED, NEWS_NAMES, isNewsAt};
