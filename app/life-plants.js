// LIFE-L3 생활 › 식물(요청 4634·4187번, 설계 docs/design/life-tab.md 3-2절, 확정 docs/design/approved/life-tab.md 3번, 기록 모양 = 노트 기록 C① '날짜 머리 + 사진 크게').
// #plantsView 안 [data-life-plants] 자리의 유일한 상태 주인·renderer. 계산은 life-plants-model.mjs·note-timeline-model.mjs, 서버 길은 life-plants-data.js(식물 = 노트 그대로, 기록 = app_note_timeline).
// - 목록: 장소 칩 한 줄(전체 n · 장소 n) + [＋ 새 식물] + 사진 카드(폰 2열·폴드 3열·PC 4열). 자료를 다 받은 뒤 한 번 그린다(첫 그림 약속 __KPTU_PLANTS_READY__, view-loader screen()).
// - 한 그루: 폰은 목록 자리에, PC는 오른쪽 칸. 사진 → 이름 → 한 줄 → [＋ 기록] → 상태 칩 → 더 적기 → 기록(타임라인: 왼쪽 선과 동그라미, 글·사진·영상을 저장한 차례대로). 기록 쓰는 판은 life-plants-record.js. 칸은 그 자리에서 고치면 화면부터, 서버는 뒤에서(quick-act, 실패하면 되돌림).
// - 지난 식물(보관함): 내 식물 안에서 [지난 식물 n]으로 연다. 카드 = 사유·보낸 날·함께한 기간, 사유 칩으로 거르기. 장소 셈에는 들어가지 않는다.
// - 장소 그림: 장소 줄의 [그림]으로 카드 자리에 그 장소의 배치도와 식물 점을 그린다(그리기·손짓은 life-plants-map.js). 고른 장소는 주소(?map=)에 적어 새로고침해도 그 그림이다.
// - 뒤로가기: 판(bottom-sheet) → 고르기 → 한 그루 → 그림 수정 → 그림 → 지난 식물 → 앞 화면, 한 겹씩. 기기 저장 없음(새 사진 미리보기는 화면 메모리).
import {autoLink} from './video-embed.mjs';
import {plantFolder, plantItems, placeChips, placeOptions, plantProp, placeOf, factsOf, numberOf, lastMeasure, stateChips, newPlantInput, PLANT_MARKS, PLANT_DEF, PLACE, STARTED, STATE, KIND, ISSUE, isSeen, seenLine, photoDayText, MINE, SEEN, PAST, PAST_MEMO, pastOf, isPast, pastLine, togetherText, reasonNames, reasonChips, goneState, pastPatch, backPatch} from './life-plants-model.mjs';
import {createPastMover, openPastSheet} from './life-past.js';
import {readPlants, createPlant, readLogSummary, moveFirst, ensureSeen, ensurePast, attachPlantPhoto, recordPlantPhotos} from './life-plants-data.js';
import {openPlantRecord, clearPlantDrafts} from './life-plants-record.js';
import {createPlantShots} from './life-plants-shot.js';
import {readNoteFolders} from './note-folders-data.js';
import {listNoteTimeline, editNoteTimeline, trashNoteTimeline, restoreNoteTimeline} from './note-timeline-data.js';
import {groupByDay, dayHead, entryBody, entryLine, markOf, mergeInput, notePhotoFiles, livePhotoFiles, noteVideoFiles, photoDays, seoulDay, plantCover} from './note-timeline-model.mjs';
import {piecesOf, pieceBlocks, gridCols} from './note-timeline-pieces.mjs';
import {videoElement} from './note-video.js';
import {photoTaken} from './photo-taken-model.mjs';
import {markIconHtml} from './note-timeline-icons.mjs';
import {effectiveProps, setValue, TEXT_MAX} from './note-props-model.mjs';
import {mergeSaved} from './life-folders.mjs';
import {putBack, writing} from './life-list.mjs';
import {noteFolderId, noteLineTitle} from './note-tree.mjs';
import {saveNoteProps, renameNoteTitle, readNoteDoc} from './basket-data.js';
import {trashSubnotes} from './basket-record-delete.js';
import {photoElement, ownerScope} from './diary-data.js';
import {takeLifeOpen} from './basket-note-tasks.js';
import {quickAct, freshRead, onStays, paintStay, dropStays, reapplyStays} from './quick-act.js';
import {openBottomSheet, closeBottomSheet} from './bottom-sheet.js';
import {written} from './sheet-written.js';
import {openRowMenu, appMenuPoint} from './row-menu.js';
import {openPhotoView} from './photo-view.js';
import {createBackLayer, createSelectMode} from './select-mode.js';
import {bindSelectKeys, bindEscClear} from './select-keys.js';
import {bindMarquee} from './marquee-select.js';
import {SB_ICON, sbActHtml, sbAllHtml, sbCloseHtml} from './select-bar-model.mjs';
import {fitSelectBar, bindSelectBarMenu} from './select-bar.js';
import {LONG_PRESS_MS, LONG_PRESS_MOVE} from './photo-longpress.js';
import {attachThumbPhotoMenu, copyShownPhoto, copyablePhoto} from './photo-thumb-menu.js';
import {PHOTO_ACT_TEXT} from './photo-menu-items.mjs';
import {rowDotsShown, mouseOnly, anyMouse} from './input-kind.mjs';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {iconSvg} from './tree-icons.js';
import {notify} from './small-notice.js';
import * as lock from './feature-lock.js';
import {createPlantAsks} from './life-plant-asks.js';
import {createPlantInfo} from './life-plant-info.js';
import {joinPlants, openJoinSheet} from './life-plants-join.js';
import {syncLifePanes, lifeListShown} from './life-split.js';
import {createPlantMap} from './life-plants-map.js';
import {savePin} from './life-plants-map-data.js';
import {pinLetter} from './life-plants-map-model.mjs';
import {withBoardPlace} from './note-boards-model.mjs';
import {isWide} from './anchored-popup.js';
import {registerScreenFind, refreshScreenFind, finderOf} from './screen-find.js';

const VIEW = 'plants', EMPTY = '식물이 없어요';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const isImage = f => !!f && /^image\//.test(f.type || '');
const ico = (name, cls = 'lw-act-ico') => markIconHtml(name, cls);
const numText = (n, unit = '') => (typeof n === 'number' ? `${n.toLocaleString('ko-KR', {maximumFractionDigits: 10})}${unit}` : '');

export function mountPlants(el, rt = window.KPTURuntime) {
  const S = {phase: 'idle', folders: [], notes: [], place: null, seen: false, past: false, reason: null, open: null, fresh: [], seq: 0, scope: '', size: new Map(), logs: new Map(), last: new Map(), tl: 'ok', picked: null, boot: false, find: '', map: false};
  const previews = new Map(), photos = new Map(); // 식물 id → 방금 고른 사진(이번 접속 미리보기) / 'id:파일:크기' → 이미 만든 사진 요소
  const dirty = new Map();                        // 식물 id → 서버에 아직 안 간 칸 열쇠
  const lines = new Map();                        // 식물 하나의 서버 쓰기 줄(판 확인이 서로 부딪히지 않게 한 번에 하나)
  el.innerHTML = '<div class="lw lp"><div class="lw-list" data-lw-list></div><div class="lw-detail" data-lw-detail hidden></div></div><input type="file" accept="image/*" hidden data-lw-file>';
  const list = el.querySelector('[data-lw-list]'), detail = el.querySelector('[data-lw-detail]'), filePick = el.querySelector('[data-lw-file]'), frame = el.querySelector('.lw');
  const router = () => window.KPTURouter, here = () => router()?.current === VIEW;
  const gone = id => !noteOf(id) || hidden(noteOf(id)); // [앞으로]로 다시 열 수 없는 것: 지웠거나 잠긴 것
  const layer = createBackLayer('plants-open', {onBack: () => { if (S.open) shut({fromBack: true}); }, reopen: id => gone(id) ? false : show(id, {landed: 'place'})});
  const pastLayer = createBackLayer('plants-past', {onBack: () => closePast({fromBack: true}), reopen: () => S.notes.some(n => pastNow(n)) ? openPast() : false});
  const mapLayer = createBackLayer('plants-map', {onBack: () => closeMap({fromBack: true}), reopen: () => mapPlaces().length ? openMap() : false});
  const pick = createSelectMode({layer: 'plants-select', onBack: () => drawList()});
  const today = () => seoulDay();
  const asks = createPlantAsks({rt, noteOf: id => noteOf(id)}); // 상세 맨 아래 '이 식물 같은 사진 n장'(요청 4187, 물음이 있을 때만)
  // 이름 아래 식물 정보 카드(요청 4910번, life-plant-info.js). 저장은 노트 metadata.plant — 받은 값만 이 화면 목록에 맞춘다.
  const info = createPlantInfo({rt, noteOf: id => noteOf(id), put: (id, metadata) => { S.notes = S.notes.map(n => n.id === id ? {...n, metadata} : n); if (here() && S.open === id) info.sync(detail, noteOf(id)); }});

  // ---------- 읽기 ----------
  const root = () => plantFolder(S.folders);
  const folderOf = note => noteFolderId(note, S.folders);
  const noteOf = id => S.notes.find(n => n.id === id) || null;
  const propsOf = () => { const r = root(); return r ? effectiveProps(r.id, S.folders) : []; };
  const hidden = note => lock.noteHidden(note);
  function takeSummary(rows) {
    if (rows === null) { S.tl = 'missing'; S.size = new Map(); return; }
    S.tl = 'ok';
    const by = new Map(); for (const r of rows) (by.get(r.note_id) || by.set(r.note_id, []).get(r.note_id)).push(r);
    S.last = new Map([...by].map(([id, list]) => [id, list.reduce((d, r) => (r.day > d ? r.day : d), '')]));
    S.size = new Map([...by].map(([id, list]) => [id, lastMeasure(list)]).filter(([, m]) => m));
  }
  async function readAll() {
    return freshRead(async () => { const got = await readPlants(rt), rows = await readLogSummary(got.notes.map(n => n.id), rt).catch(() => undefined); return {got, rows}; }); // 기록 요약까지 한 번에: 그것을 기다리는 사이의 저장·삭제도 옛 줄로 덮지 않게
  }
  // told = 부른 쪽이 결과를 이미 알렸다(식물 합치기). 다시 읽기가 실패해도 그 알림을 '다시 읽지 못했어요'로 덮지 않는다(요청 4989번 ③).
  async function load({quiet = false, told = false} = {}) {
    const seq = ++S.seq, scope = ownerScope(rt);
    if (S.scope !== scope) reset(scope);
    if (S.phase !== 'ready' && !quiet) { S.phase = 'loading'; drawList(); }
    try {
      const [{got, rows}] = await Promise.all([readAll(), lock.ready()]);
      if (seq !== S.seq || scope !== ownerScope(rt)) return;
      S.folders = got.folders; S.notes = got.notes; S.phase = 'ready'; reapplyStays(ofPlant); S.picked = got.picked;
      if (rows !== undefined) takeSummary(rows);
    } catch {
      if (seq !== S.seq || scope !== ownerScope(rt)) return;
      if (S.phase !== 'ready') { S.phase = 'fail'; draw(); return; }
      if (!told) notify('식물을 다시 읽지 못했어요', {error: true, record: false});
    }
    if (S.open && !noteOf(S.open)) shut();
    draw();
    if (S.phase === 'ready') { const props = propsOf(); info.queue(S.notes.filter(n => !hidden(n) && !isPast(n, props))); } // 빈 식물 정보를 하루 상한 안에서 차례로
  }
  // 열 곳(찾기에서 온 한 그루·마지막에 보던 한 그루)은 화면이 보인 뒤에만 연다(보이기 전에 뒤로가기 층을 쌓지 않음).
  function resolveOpen() {
    // 새로고침으로 돌아온 그림(첫 그림에서 이미 그려 둠). 그사이 뒤로가기로 그 자리를 떠났으면 목록이다.
    if (S.map) { if (router()?.place?.(VIEW)?.map) mapLayer.sync(true, {adoptOnly: true}); else { S.map = false; map.leave(); } }
    const asked = takeLifeOpen(rt), want = asked || (S.open ? null : router()?.place?.(VIEW)?.plant);
    if (want && noteOf(want)) { if (asked) S.place = null; show(want, {focus: !!asked, landed: asked ? 'asked' : 'place'}); return; }
    if (asked) notify('식물을 찾지 못했어요. 휴지통에 있을 수 있어요', {error: true, record: false});
    else if (want && S.phase === 'ready') { router()?.setPlace?.(VIEW, {plant: null}); notify('식물을 찾을 수 없어요. 이미 삭제했거나 주소가 다를 수 있어요.', {record: false}); }
    if (S.picked) { notify(`식물 폴더 ${S.picked.total}개 중 ${S.picked.name}를 생활에서 관리해요`, {record: false}); S.picked = null; }
  }
  function reset(scope = '') {
    S.scope = scope; S.find = ''; S.phase = 'idle'; S.folders = []; S.notes = []; S.place = null; S.seen = false; S.past = false; S.reason = null; S.last = new Map(); S.open = null; S.fresh = []; S.size = new Map(); S.logs = new Map(); S.tl = 'ok'; S.map = false; map.reset(); mapLayer.sync(false);
    pastLayer.sync(false); pick.stop(); for (const url of previews.values()) URL.revokeObjectURL(url);
    previews.clear(); photos.clear(); dirty.clear(); lines.clear(); dropStays(ofPlant); clearPlantDrafts();
  }

  // ---------- 그리기: 목록 ----------
  // 맨 위 찾기 칸('식물에서'): 식물 이름·번호·장소·종류로 지금 보는 목록(내 식물·길에서 본·지난 식물)을 거른다. 공용 판정(screen-find.js)·서버 검색 없음.
  const find = finderOf('plants', () => S.find);
  const kindText = (n, props) => { const p = plantProp(props, KIND), v = p ? n.props?.[p.id] : ''; return typeof v !== 'string' ? '' : (p.options || []).find(o => o.id === v)?.name || v; };
  const matchText = n => { const props = propsOf(); return [noteLineTitle(n), numberOf(n, props), placeOf(n, props)?.name, kindText(n, props)]; };
  const finding = () => !!String(S.find || '').trim();
  const narrow = rows => { if (!finding()) return rows; const f = find(); return f.empty ? rows : f.rank(rows.filter(n => !hidden(n)), matchText); };
  function items() { const rows = allItems(); return narrow(rows); }
  function allItems() {
    const r = root(); if (!r) return [];
    if (S.past) return pastItems().filter(n => !S.reason || pastOf(n, propsOf())?.reason === S.reason);
    const rows = plantItems({rootId: r.id, folders: S.folders, notes: S.notes, folderOf, place: S.seen ? null : S.place, seen: S.seen, past: false});
    if (S.seen) rows.sort((a, b) => noteLineTitle(a).localeCompare(noteLineTitle(b), 'ko'));
    const at = n => { const i = S.fresh.indexOf(n.id); return i < 0 ? S.fresh.length : i; };
    return S.fresh.length ? [...rows].sort((a, b) => at(a) - at(b)) : rows; // 방금 넣은 식물은 맨 앞(이번 접속)
  }
  // 지난 식물: 보낸 날이 가까운 것부터, 날짜 없는 것은 맨 뒤.
  function pastItems() {
    const r = root(); if (!r) return [];
    const props = propsOf(), day = n => pastOf(n, props)?.day || '';
    return plantItems({rootId: r.id, folders: S.folders, notes: S.notes, folderOf, past: true}).sort((a, b) => day(b).localeCompare(day(a)));
  }
  const pastNow = note => pastOf(note, propsOf());
  const picHtml = note => {
    if (previews.has(note.id)) return `<span class="lw-photo"><img alt="" src="${esc(previews.get(note.id))}"></span>`;
    return plantCover(note) ? `<span class="lw-photo" data-lw-photo="${esc(note.id)}"></span>` : markIconHtml('sprout', 'lw-ico');
  };
  const seenOf = note => isSeen(note, propsOf());
  const seenText = note => seenLine(notePhotoFiles(note).length, S.last.get(note.id));
  function cardHtml(note) {
    const locked = hidden(note), name = locked ? '잠김' : noteLineTitle(note), props = propsOf(), on = pick.active ? pick.has(note.id) : S.open === note.id;
    const past = locked ? null : pastOf(note, props), sub = locked ? '' : past ? pastLine(past) || PAST : S.seen ? seenText(note) : factsOf(note, props, today()).join(' · '), no = locked || S.seen ? '' : numberOf(note, props);
    const dots = !pick.active && !locked && rowDotsShown({touchPath: true}) ? `<button type="button" class="icon-btn lw-more" data-lw-more="${esc(note.id)}" aria-label="${esc(name)} 메뉴" aria-haspopup="true" aria-expanded="false"><span class="more-dots" aria-hidden="true">⋯</span></button>` : '';
    const foot = past && !pick.active ? `<div class="lp-foot"><span class="lp-last">${esc(togetherText(note, props))}</span></div>` : '';
    return `<div class="lw-card lp-card${on ? ' is-on' : ''}" data-lw-card="${esc(note.id)}"${locked ? ' data-lw-locked' : ''}>${dots}<button type="button" class="row-act lw-open" data-lw-open="${esc(note.id)}"${pick.active ? ` aria-pressed="${on}"` : on ? ' aria-current="true"' : ''}>`
      + `<span class="lw-pic">${locked ? markIconHtml('sprout', 'lw-ico') : picHtml(note)}</span><span class="lw-name"><span class="lw-t">${esc(name)}</span>${no ? `<span class="lp-no">${esc(no)}</span>` : ''}</span><span class="lp-sub">${esc(sub) || '&nbsp;'}</span></button>${foot}</div>`;
  }
  const pickable = rows => rows.filter(n => !hidden(n)).map(n => n.id);
  function headHtml(shown) {
    if (pick.active) {
      const ids = pickable(shown), all = ids.length > 0 && ids.every(id => pick.has(id));
      return `<div class="kptu-selbar" data-lw-bar role="toolbar" aria-label="선택한 식물">${sbCloseHtml('data-lw-pick-close')}<span class="kptu-sb-count" role="status">${pick.size}개 선택</span><span class="kptu-sb-acts">${sbAllHtml({attrs: 'data-lw-pick-all', on: all})}${S.past ? sbActHtml({attrs: `data-lp-pick-back${pick.size ? '' : ' disabled'}`, icon: 'undo', label: '다시 기르기'}) : `${S.seen ? '' : sbActHtml({attrs: `data-lp-pick-past${pick.size ? '' : ' disabled'}`, icon: 'archive', label: `${PAST}로`})}${sbActHtml({attrs: `data-lp-pick-group${pick.size ? '' : ' disabled'}`, icon: 'move', label: S.seen ? MINE + '로' : SEEN + '로'})}`}${sbActHtml({attrs: `data-lw-pick-delete${pick.size ? '' : ' disabled'}`, icon: 'trash', label: '삭제', danger: true})}</span></div>`;
    }
    if (S.past) {
      const all = pastItems(), chips = reasonChips(all, propsOf());
      return `<div class="lw-head"><button type="button" class="icon-btn" data-lp-past-close aria-label="${MINE}로">‹</button><b class="lp-past-t">${PAST} ${all.length}</b></div>`
        + (chips.length > 1 ? `<div class="lw-head"><div class="lw-chips" role="group" aria-label="사유">${chips.map(c => `<button type="button" class="ds-chip" data-lp-reason="${esc(c.name ?? '')}" aria-pressed="${c.name === S.reason}">${esc(c.label)} ${c.count}</button>`).join('')}</div></div>` : '');
    }
    const r = root(), at = {rootId: r?.id, folders: S.folders, notes: S.notes, folderOf}, has = r && S.notes.length;
    const chips = has && !S.seen ? placeChips({...at, seen: false, past: false}) : [], count = seen => plantItems({...at, seen, past: false}).length, gone = has && !S.seen ? pastItems().length : 0;
    const tabs = has ? `<span class="ds-seg" role="group" aria-label="구분">${[[false, MINE], [true, '길에서 본']].map(([k, name]) => `<button type="button" class="ds-seg-btn" data-lp-group="${k ? 'seen' : 'mine'}" aria-pressed="${S.seen === k}">${name} ${count(k)}</button>`).join('')}</span>` : '';
    const top = `<div class="lw-head">${tabs}<button type="button" class="secondary lw-add ds-new" data-lw-new>+ 새 식물</button></div>`; if (S.map) return top;
    return top + (chips.length > 1 || gone ? `<div class="lw-head"><div class="lw-chips" role="group" aria-label="장소">${chips.map(c => `<button type="button" class="ds-chip" data-lw-kind="${esc(c.id ?? '')}" aria-pressed="${c.id === S.place}">${esc(c.name)} ${c.count}</button>`).join('')}</div>${chips.length > 1 ? '<button type="button" class="row-act lpm-right" data-lp-map="on">그림</button>' : ''}${gone ? `<button type="button" class="row-act lp-past-open" data-lp-past-open>${PAST} ${gone}</button>` : ''}</div>` : '');
  }
  function drawList() {
    if (S.phase === 'loading' || S.phase === 'idle') { list.innerHTML = waitHtml({rows: 3, h: 96}); return; }
    if (S.phase === 'fail') { list.innerHTML = failHtml({retry: 'data-lw-retry'}); return; }
    const r = root();
    if (S.place && !(r && placeChips({rootId: r.id, folders: S.folders, notes: S.notes, folderOf, seen: false, past: false}).some(c => c.id === S.place))) S.place = null;
    if (S.map && !mapPlaces().length) { S.map = false; map.leave(); mapLayer.close(); setMapPlace(null); }
    if (S.map) { map.paint(headHtml([])); return; }
    if (S.reason && !pastItems().some(n => pastNow(n)?.reason === S.reason)) S.reason = null;
    const rows = items();
    pick.prune(pickable(rows));
    const chipsAt = list.querySelector('.lw-chips')?.scrollLeft || 0;
    const held = list.contains(document.activeElement) ? document.activeElement.closest('[data-lw-open],[data-lw-kind],[data-lp-group],[data-lp-reason]') : null;
    const back = held?.matches('[data-lp-reason]') ? `[data-lp-reason="${CSS.escape(held.dataset.lpReason)}"]` : held?.matches('[data-lp-group]') ? `[data-lp-group="${held.dataset.lpGroup}"]` : held?.matches('[data-lw-open]') ? `[data-lw-open="${CSS.escape(held.dataset.lwOpen)}"]` : held ? `[data-lw-kind="${CSS.escape(held.dataset.lwKind)}"]` : '';
    const body = rows.length ? `<div class="lw-grid" role="group" aria-label="식물 ${rows.length}그루">${rows.map(cardHtml).join('')}</div>` : emptyHtml(S.notes.length ? (finding() ? '찾는 식물이 없어요' : S.past ? `${PAST} 없음` : S.seen ? '길에서 본 식물 없음' : S.place ? '이 장소의 식물 없음' : '내 식물 없음') : EMPTY);
    list.innerHTML = headHtml(rows) + body;
    const chipBox = list.querySelector('.lw-chips'); if (chipBox) chipBox.scrollLeft = chipsAt;
    for (const slot of list.querySelectorAll('[data-lw-photo]')) fillPhoto(slot, noteOf(slot.dataset.lwPhoto), 'small');
    const bar = list.querySelector('[data-lw-bar]');
    if (bar) { bindSelectBarMenu(bar, {rows: () => [...pick.items || []].map(id => cardEl(id)).filter(Boolean), count: () => pick.size}); fitSelectBar(bar); }
    if (back) list.querySelector(back)?.focus({preventScroll: true});
  }
  function fillPhoto(slot, note, size) {
    const file = note && plantCover(note); if (!file) return;
    const key = `${note.id}:${file.drive_file_id}:${size}`;
    let pic = photos.get(key);
    if (!pic || pic.isConnected) { pic = photoElement({id: note.id}, file, size, {rt, label: noteLineTitle(note), link: false, retry: size === 'large', keep: size === 'small'}); photos.set(key, pic); }
    slot.replaceChildren(pic);
  }
  const cardEl = id => (S.map ? map.pinEl(id) : list.querySelector(`[data-lw-card="${CSS.escape(id)}"]`));
  const cardButton = id => { const el = cardEl(id); return el?.matches('button') ? el : el?.querySelector('[data-lw-open]'); };
  // 기록이 바뀐 뒤 열린 한 그루 머리 줄(키 등)만 맞춘다(카드를 다시 만들지 않는다).
  function syncOpen(id) { if (S.open === id) syncDetail(noteOf(id)); }

  // ---------- 그리기: 한 그루 ----------
  const fieldRow = (label, inner) => `<div class="lw-field"><span class="lw-label">${esc(label)}</span><span class="lw-value">${inner}</span></div>`;
  const selectHtml = (attr, value, options, label) => `<select ${attr} aria-label="${esc(label)}"><option value="">비어 있음</option>${options.map(o => `<option value="${esc(o.id)}"${o.id === value ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select>`;
  function propHtml(p, note) {
    const v = note.props?.[p.id], attr = `data-lw-prop="${esc(p.id)}"`;
    if (p.type === 'select' || p.type === 'status') return selectHtml(attr, v, p.options || [], p.name);
    if (p.type === 'date') return `<input type="date" ${attr} value="${esc(v || '')}" max="${today()}" aria-label="${esc(p.name === STARTED ? '들인 날' : p.name)}">`;
    return `<input type="text" ${attr} value="${esc(v || '')}" maxlength="${TEXT_MAX}" placeholder="비어 있음" aria-label="${esc(p.name)}" autocomplete="off">`;
  }
  function detailHtml(note) {
    const props = propsOf(), by = n => plantProp(props, n);
    const past = !!pastNow(note), seen = seenOf(note), chips = seen || past ? [] : stateChips(props), state = by(STATE), more = (seen ? [by(KIND)] : [by(PLACE), by(STARTED), by(KIND), by(ISSUE), past ? null : state]).filter(Boolean);
    return `<div class="lw-top"><button type="button" class="icon-btn" data-lw-back aria-label="목록으로">‹</button><span class="lw-top-name"></span><button type="button" class="icon-btn" data-lw-more="${esc(note.id)}" data-ctx="area" aria-label="이 식물 메뉴" aria-haspopup="true" aria-expanded="false"><span class="more-dots" aria-hidden="true">⋯</span></button></div>`
      + '<div data-lw-hero></div>'
      + `<input type="text" class="lw-title" data-lw-title value="${esc(noteLineTitle(note))}" maxlength="200" aria-label="이름" autocomplete="off">`
      + '<div class="lp-info" data-lp-info></div>'
      + `<p class="lw-facts" data-lw-facts></p>${past ? '<p class="lp-memo" data-lp-past-memo hidden></p>' : ''}`
      + `<div class="lw-acts">${past ? `<button type="button" class="row-act" data-lp-back>${iconSvg('undo')}다시 기르기</button>` : ''}${S.tl === 'missing' ? '' : `<button type="button" class="row-act" data-lp-rec-new>${ico('note')}＋ 기록</button>`}</div>`
      + (state && chips.length ? fieldRow('상태', `<span class="lw-seasons" role="group" aria-label="상태">${chips.map(o => `<button type="button" class="ds-chip" data-lp-state="${esc(o.id)}" aria-pressed="false">${esc(o.name)}</button>`).join('')}</span>`) : '')
      + `<details class="lw-more-box"><summary>더 적기 · ${seen ? '종류' : '장소·들인 날·종류'}</summary>${more.map(p => fieldRow(p.name === STARTED ? '들인 날' : p.name, propHtml(p, note))).join('')}</details>`
      + (S.tl === 'missing' ? '' : '<p class="lw-sec">기록</p><div class="lp-log" data-lp-log></div>');
  }
  function drawDetail() {
    const note = S.open ? noteOf(S.open) : null, on = !!note && S.phase === 'ready';
    syncLifePanes(frame, 'plants', on);
    refreshScreenFind(); // 한 그루를 열고 닫으면 맨 위 찾기 칸도 맞춘다
    if (!on) { detail.replaceChildren(); delete detail.dataset.lwId; return; }
    const side = seenOf(note) ? 'seen' : pastNow(note) ? 'past' : 'mine';
    if (detail.dataset.lwId !== note.id || detail.dataset.lpSide !== side) { detail.innerHTML = detailHtml(note); detail.dataset.lwId = note.id; detail.dataset.lpSide = side; detail.scrollTop = 0; void loadLog(note.id); }
    syncDetail(note); paintStays();
  }
  // 열린 한 그루의 값만 맞춘다(칸을 다시 만들지 않아 쓰던 글·초점이 남는다). 글 쓰는 칸은 초점이 없을 때만 바꾼다.
  function syncDetail(note) {
    if (!note || detail.dataset.lwId !== note.id) return;
    const hero = detail.querySelector('[data-lw-hero]'), photo = plantCover(note), look = previews.get(note.id) || photo?.drive_file_id || 'none';
    if (hero.dataset.look !== look) {
      hero.dataset.look = look;
      const inner = previews.has(note.id) ? `<span class="lw-photo"><img alt="${esc(noteLineTitle(note))}" src="${esc(previews.get(note.id))}"></span>` : photo ? '<span class="lw-photo" data-lw-big></span>' : '';
      hero.innerHTML = inner ? `<button type="button" class="row-act lw-hero" data-lw-photo-set aria-label="사진 바꾸기">${inner}</button>` : `<button type="button" class="row-act lw-hero is-empty" data-lw-photo-set>${iconSvg('camera', {size: 18})} 사진 넣기</button>`;
      const big = hero.querySelector('[data-lw-big]'); if (big) fillPhoto(big, note, 'large');
    }
    const props = propsOf(), size = S.size.get(note.id), past = pastOf(note, props), memo = detail.querySelector('[data-lp-past-memo]');
    if (memo) { memo.textContent = past?.memo || ''; autoLink(memo); memo.hidden = !past?.memo; }
    detail.querySelector('[data-lw-facts]').innerHTML = (past ? [numberOf(note, props), pastLine(past) || PAST, togetherText(note, props), placeOf(note, props)?.name] : seenOf(note) ? seenText(note).split(' · ') : [numberOf(note, props), ...factsOf(note, props, today()), size ? `키 ${numText(size.cm, 'cm')}` : ''])
      .filter(Boolean).map(t => `<span>${esc(t)}</span>`).join('');
    const state = plantProp(props, STATE, 'status');
    for (const b of detail.querySelectorAll('[data-lp-state]')) b.setAttribute('aria-pressed', String(!!state && note.props?.[state.id] === b.dataset.lpState));
    const put = (input, value) => { if (input && input !== document.activeElement && input.value !== value) input.value = value; };
    put(detail.querySelector('[data-lw-title]'), noteLineTitle(note));
    info.sync(detail, note);
    for (const input of detail.querySelectorAll('[data-lw-prop]')) put(input, String(note.props?.[input.dataset.lwProp] ?? ''));
    drawLog(note.id);
    if (S.tl === 'missing' || S.logs.has(note.id)) asks.sync(detail, note); // 기록을 그린 뒤에(줄이 밀리지 않게)
  }
  // 맨 위 칸 = 식물 찾기(요청: 식물 검색이 안 됨 — 화면 안 글자 찾기는 칠하기만 해서 목록이 그대로였다). 목록 보기에서만 쓴다.
  registerScreenFind('plants', {label: '식물에서 찾기', active: () => here() && lifeListShown(S.open), value: () => S.find, marks: '#plantsView .lw-card .lw-t',
    apply: (raw, {again} = {}) => { const next = String(raw ?? ''); if (next === S.find && !again) return; S.find = next; drawList(); }});
  function draw() { drawList(); drawDetail(); }

  // ---------- 기록(한 그루 화면 아래) ----------
  async function loadLog(id) {
    if (S.tl === 'missing') return;
    try {
      const rows = await listNoteTimeline(id, rt);
      if (rows === null) { S.tl = 'missing'; draw(); return; }
      S.logs.set(id, rows); touchSummary(id); drawLog(id); if (here()) syncOpen(id);
    } catch { if (S.open === id) { S.logs.set(id, S.logs.get(id) || []); drawLog(id); notify('기록을 불러오지 못했어요.', {error: true, record: false}); } }
  }
  function touchSummary(id) {
    const rows = S.logs.get(id) || [], size = lastMeasure(rows), end = groupByDay(rows)[0]?.day;
    if (end) S.last.set(id, end); else S.last.delete(id);
    if (size) S.size.set(id, size); else S.size.delete(id);
  }
  const setLog = (id, fn) => { S.logs.set(id, fn(S.logs.get(id) || [])); touchSummary(id); drawLog(id); syncOpen(id); };
  // 타임라인(사용자 12/20): 왼쪽에 이어지는 선, 기록마다 동그라미(문제·영상·사진·표시 그림, 글만이면 점), 동그라미 옆 한 줄에 날짜·표시·⋯, 그 아래 저장한 차례대로 글과 사진 카드. 해가 바뀌면 연도 줄.
  function dotHtml(row, list) {
    const marks = row.marks || [], icon = marks.includes('issue') ? 'warn' : list.some(p => p.t === 'video') ? 'play' : list.some(p => p.t === 'photo') ? 'camera' : marks[0] ? 'mark' : '';
    return `<span class="lp-dot${icon ? '' : ' is-text'}${icon === 'warn' ? ' is-warn' : ''}" data-lp-dot="${icon || 'text'}" aria-hidden="true">${icon === 'mark' || icon === 'warn' ? markIconHtml(markOf(PLANT_DEF, icon === 'warn' ? 'issue' : marks[0]).icon, 'lp-dot-ico') : icon ? iconSvg(icon, {size: 12}) : ''}</span>`;
  }
  function itemHtml(row, day) {
    const marks = (row.marks || []).map(k => { const m = markOf(PLANT_DEF, k), n = row.nums?.[k]; return `<span class="lp-mark${m.warn ? ' is-warn' : ''}" data-lp-mark="${esc(k)}">${markIconHtml(m.icon, 'lw-act-ico')}${esc(m.label)}${typeof n === 'number' ? ` <b>${esc(numText(n, m.unit || ''))}</b>` : ''}</span>`; }).join('');
    const list = piecesOf(row), body = pieceBlocks(list).map((b, i) => (b.t === 'text' ? `<p class="lp-memo">${esc(b.items[0].text)}</p>` : `<div class="lp-shot" data-lp-shot="${i}"><div class="lp-photos" data-cols="${gridCols(b.items.length)}"></div>${b.items.at(-1).memo ? `<p class="lp-memo lp-cap">${esc(b.items.at(-1).memo)}</p>` : ''}</div>`)).join('');
    return `<div class="lp-item" data-lp-item="${esc(row.id)}" tabindex="0" aria-label="${esc(`${dayHead(day)} ${entryLine(row, PLANT_DEF) || '기록'}`)}">${dotHtml(row, list)}<div class="lp-top"><h4 class="lp-day-head">${esc(dayHead(day))}</h4><span class="lp-marks">${marks}</span>`
      + `<button type="button" class="icon-btn lp-more" data-lp-more="${esc(row.id)}" aria-label="기록 메뉴" aria-haspopup="true"><span class="more-dots" aria-hidden="true">⋯</span></button></div>${body}</div>`;
  }
  function drawLog(id) {
    const box = detail.querySelector('[data-lp-log]'), note = noteOf(id); if (!box || !note || S.open !== id) return;
    const rows = S.logs.get(id);
    if (!rows) { box.innerHTML = waitHtml({rows: 1, h: 48}); return; }
    const files = new Map([...notePhotoFiles(note), ...noteVideoFiles(note)].map(f => [f.drive_file_id, f])), groups = groupByDay(rows), key = JSON.stringify([id, rows.map(r => [r.id, r.version]), [...files.keys()].sort()]);
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.innerHTML = groups.length ? groups.map((g, i) => `${i && g.day.slice(0, 4) !== groups[i - 1].day.slice(0, 4) ? `<p class="lp-year">${esc(g.day.slice(0, 4))}</p>` : ''}<section class="lp-day" data-lp-day="${esc(g.day)}">${g.rows.map(r => itemHtml(r, g.day)).join('')}</section>`).join('') : emptyHtml('아직 기록이 없어요');
    box.querySelectorAll('.lp-memo').forEach(autoLink); // 요청 4944
    for (const card of box.querySelectorAll('[data-lp-shot]')) {
      const row = rows.find(r => r.id === card.closest('[data-lp-item]').dataset.lpItem), items = pieceBlocks(piecesOf(row))[card.dataset.lpShot].items, holder = card.querySelector('.lp-photos');
      const figs = items.filter(x => files.has(x.id)).map(x => {
        const file = files.get(x.id); if (x.t === 'video') return videoElement(note, file, {ms: x.ms, rt});
        const b = document.createElement('button'); b.type = 'button'; b.className = 'lp-photo'; b.dataset.lpPhoto = x.id;
        b.setAttribute('aria-label', `${file.file_name || '사진'} 크게 보기`);
        b.append(photoElement(note, file, items.length > 1 ? 'small' : 'large', {label: file.file_name || '기록 사진', rt, link: false, lazy: true})); return b;
      });
      holder.dataset.cols = gridCols(figs.length); holder.replaceChildren(...figs);
      if (!figs.length) holder.innerHTML = `<span class="lp-gone">붙인 ${items[0].t === 'video' ? '영상' : '사진'}이 빠졌어요.</span>`;
    }
  }
  function openPhoto(btn) {
    const id = S.open, note = noteOf(id), rows = S.logs.get(id) || []; if (!note) return;
    const files = new Map(notePhotoFiles(note).map(f => [f.drive_file_id, f])), order = [];
    for (const g of [...groupByDay(rows)].reverse()) for (const r of [...g.rows].reverse()) for (const fid of r.photo_files || []) if (files.has(fid) && !order.includes(fid)) order.push(fid);
    const file = files.get(btn.dataset.lpPhoto); if (file) openPhotoView({row: note, file, files: order.map(fid => files.get(fid)), trigger: btn, rt, actions: shots.viewActions(btn)});
  }
  // 기록 줄 사진 한 장의 메뉴·[삭제](life-plants-shot.js)
  const shots = createPlantShots({rt, box: detail, noteOf: id => noteOf(id), openId: () => S.open, logs: id => S.logs.get(id) || [], inLine: (id, job) => inLine(id, job), setLog: (id, fn) => setLog(id, fn), loadLog: id => loadLog(id),
    moved: (id, row) => { merge(id, row); if (here()) draw(); }});
  // ---------- 열기·닫기 ----------
  let scrollAt = 0;
  // landed: 다른 화면에서 이 식물을 바로 열었으면 'asked'(보관함 겹 없음 — 뒤로가기 한 번 = 그 화면), 주소·기록에 적힌 자리로 돌아왔으면 'place'(적혀 있던 겹만).
  function show(id, {focus = true, landed = ''} = {}) {
    const note = noteOf(id); if (!note) return;
    if (hidden(note)) { draw(); lock.askNotes(); return; }
    if (!S.open) scrollAt = window.scrollY;
    const past = !!pastNow(note); if (S.map && (past || seenOf(note))) closeMap(); // 그림에는 지금 기르는 내 식물만 있다
    if (past !== S.past) { S.past = past; S.reason = null; if (!past || landed !== 'asked') pastLayer.sync(past, {adoptOnly: !!landed}); } // 여기서 연 지난 식물은 보관함 위에 열려 뒤로가기 = 보관함 → 내 식물
    S.seen = seenOf(note); // 찾기에서 온 식물도 그 식물이 있는 쪽 목록으로
    S.open = id; layer.sync(true, {at: id}); router()?.setPlace?.(VIEW, {plant: id}); draw();
    if (detail.offsetWidth >= frame.offsetWidth - 1) window.scrollTo(0, 0);
    if (focus) detail.querySelector('[data-lw-back]')?.focus({preventScroll: true});
  }
  function shut({fromBack = false} = {}) {
    const id = S.open; if (!id) return;
    flushField();
    const clear = () => { if (here() && !S.open) router()?.setPlace?.(VIEW, {plant: null}); };
    S.open = null; layer.close({fromBack}); if (fromBack) clear(); else void layer.settled().then(clear);
    if (!here()) { drawDetail(); return; }
    draw(); window.scrollTo(0, scrollAt); cardButton(id)?.focus({preventScroll: true});
  }
  // ---------- 지난 식물 보관함 여닫기 ----------
  function openPast() {
    if (S.past) return;
    closeMap(); pick.stop(); S.past = true; S.reason = null; S.seen = false; pastLayer.sync(true); drawList(); window.scrollTo(0, 0);
    list.querySelector('[data-lp-past-close]')?.focus({preventScroll: true});
  }
  function closePast({fromBack = false} = {}) {
    if (!S.past) return;
    if (S.open) { shut(); void layer.settled().then(() => closePast()); return; } // 겹은 위에서부터 하나씩
    pick.stop(); S.past = false; S.reason = null; pastLayer.close({fromBack});
    if (here()) { drawList(); window.scrollTo(0, 0); list.querySelector('[data-lp-past-open]')?.focus({preventScroll: true}); }
  }
  // ---------- 장소 그림(life-plants-map.js) ----------
  const mapPlaces = () => { const r = root(); return r ? placeChips({rootId: r.id, folders: S.folders, notes: S.notes, folderOf, seen: false, past: false}).filter(c => c.id) : []; };
  const map = createPlantMap({list, rt, places: mapPlaces,
    rows: place => { const r = root(); return r && place ? narrow(plantItems({rootId: r.id, folders: S.folders, notes: S.notes, folderOf, place, seen: false, past: false})) : []; },
    look: note => {
      const props = propsOf(), locked = hidden(note), title = locked ? '잠김' : noteLineTitle(note), p = plantProp(props, STATE, 'status'), state = locked || !p ? null : (p.options || []).find(o => o.id === note.props?.[p.id]);
      return {title, no: locked ? '' : numberOf(note, props), letter: locked ? '·' : pinLetter(kindText(note, props), title), color: state?.color || null, state: state?.name || '', locked, on: S.open === note.id};
    },
    putPin: (id, board, at) => {
      const before = noteOf(id)?.metadata?.boards?.[board] || null, put = place => patchNote(id, n => ({...n, metadata: withBoardPlace(n.metadata, board, place) || n.metadata}));
      return quickAct({key: `plant:${id}:pin:${board}`, apply: () => put(at), revert: () => put(before), send: () => inLine(id, async () => { const row = await savePin(noteOf(id) || {id}, board, at, rt); merge(id, {metadata: row.metadata}); return row; })});
    },
    open: (id, el) => { if (isWide() || hidden(noteOf(id))) show(id); else openBrief(id, el); }, menu: (el, id, at) => plantMenu(el, id, at), redraw: () => { if (here() && S.map) drawList(); }});
  map.onPlace(() => setMapPlace(map.at));
  const setMapPlace = at => { router()?.setPlace?.(VIEW, {map: at}); };
  function openMap() {
    if (S.map || !mapPlaces().length) return;
    pick.stop(); if (S.place) map.at = S.place; S.map = true; mapLayer.sync(true); setMapPlace(map.at); window.scrollTo(0, 0); void map.show();
    list.querySelector('[data-lp-map]')?.focus({preventScroll: true});
  }
  function closeMap({fromBack = false} = {}) {
    if (!S.map) return;
    S.map = false; map.leave(); mapLayer.close({fromBack}); void mapLayer.settled().then(() => { if (here() && !S.map) setMapPlace(null); });
    if (here()) { drawList(); list.querySelector('[data-lp-map]')?.focus({preventScroll: true}); }
  }
  // 폰에서 점을 누르면 아래 판에 그 식물 요약: 사진·이름·번호·나이·문제, 상태 바꾸기, [열기].
  function openBrief(id, trigger) {
    const note = noteOf(id); if (!note) return;
    const props = propsOf(), state = plantProp(props, STATE, 'status'), issue = plantProp(props, ISSUE), said = issue ? note.props?.[issue.id] : '', chips = stateChips(props);
    const html = `<div class="bottom-sheet-head lw-form-head"><b>${esc(noteLineTitle(note))}</b><button type="button" class="icon-btn" data-lb-close aria-label="닫기">✕</button><button type="button" class="primary" data-lb-open>열기</button></div>`
      + `<div class="lpm-brief"><span class="lw-pic">${picHtml(note)}</span><div><p class="lw-facts">${[numberOf(note, props), kindText(note, props), ...factsOf(note, props, today())].filter(Boolean).map(t => `<span>${esc(t)}</span>`).join('')}</p>${said ? `<p class="lp-memo">${esc(said)}</p>` : ''}`
      + (state && chips.length ? `<span class="lw-seasons" role="group" aria-label="상태">${chips.map(o => `<button type="button" class="ds-chip" data-lb-state="${esc(o.id)}" aria-pressed="${note.props?.[state.id] === o.id}">${esc(o.name)}</button>`).join('')}</span>` : '') + '</div></div>';
    const sheet = openBottomSheet({id: 'lifePlantBrief', className: 'lw-sheet', label: noteLineTitle(note), html, trigger, host: document.querySelector('#appView') || document.body, onClick: b => {
      if (b.matches('[data-lb-close]')) void sheet.close();
      else if (b.matches('[data-lb-open]')) void Promise.resolve(sheet.close({focus: false})).then(() => { if (here()) show(id); });
      else if (b.dataset.lbState) { const now = noteOf(id)?.props?.[state.id] === b.dataset.lbState ? null : b.dataset.lbState; setProps(id, {[state.id]: now}); for (const x of sheet.panel.querySelectorAll('[data-lb-state]')) x.setAttribute('aria-pressed', String(x.dataset.lbState === now)); }
    }});
    const slot = sheet.panel.querySelector('[data-lw-photo]'); if (slot) fillPhoto(slot, note, 'small');
  }
  const flushField = () => { const a = document.activeElement; if (a && detail.contains(a) && a.matches('input,textarea,select')) a.blur(); };

  // ---------- 고치기(화면부터, 서버는 뒤에서) ----------
  const patchNote = (id, fn) => { S.notes = S.notes.map(n => n.id === id ? fn(n) : n); if (here()) draw(); };
  function inLine(id, job) { const run = (lines.get(id) || Promise.resolve()).then(job); lines.set(id, run.catch(() => {})); return run; }
  // 답에 다른 기기가 적은 칸이 섞여 있으면(화면 값과 다르면) 그때만 다시 그린다.
  const merge = (id, row) => {
    const old = row && noteOf(id); if (!old) return;
    const next = mergeSaved(old, row, dirty.get(id)), all = new Set([...Object.keys(old.props || {}), ...Object.keys(next.props || {})]);
    S.notes = S.notes.map(n => n.id === id ? next : n);
    if (here() && [...all].some(k => old.props?.[k] !== next.props?.[k])) draw();
  };
  // stay: 글·숫자를 쓴 칸(실패해도 쓴 값을 남긴다). 단추로 켜고 끄는 칸은 되돌린다.
  function setProps(id, patch, {stay = false} = {}) {
    const note = noteOf(id); if (!note) return;
    const before = Object.fromEntries(Object.keys(patch).map(k => [k, note.props?.[k] ?? null]));
    const apply = values => patchNote(id, n => ({...n, props: Object.entries(values).reduce((p, [k, v]) => setValue(p, k, v), n.props)}));
    const mark = dirty.get(id) || new Set(); dirty.set(id, mark);
    // 열쇠는 칸마다: 다른 칸을 저장하는 중에 누른 칸이 실패하면 그 칸만 되돌린다(한 줄로 묶으면 먼저 저장된 칸 모양으로 돌아가 실패한 값이 화면에 남았다). 서버 쓰기는 inLine이 한 번에 하나씩.
    void quickAct({key: `plant:${id}:props:${Object.keys(patch).sort().join()}`, apply: () => { for (const k of Object.keys(patch)) mark.add(k); apply(patch); }, revert: () => { for (const k of Object.keys(patch)) mark.delete(k); apply(before); }, stay,
      send: () => inLine(id, async () => {
        const now = noteOf(id); if (!now) return null;
        const sent = [...mark], mine = base => sent.reduce((p, k) => setValue(p, k, now.props?.[k] ?? null), base);
        let row;
        try { row = await saveNoteProps(id, {props: mine(now.props), version: now.updated_at}, rt); }
        catch (error) {
          if (error?.code !== 'note_changed') throw error;
          const fresh = await readNoteDoc(id, rt); if (!fresh) throw error;
          row = await saveNoteProps(id, {props: mine(fresh.props), version: fresh.updated_at}, rt);
        }
        merge(id, row); dropStays(key => sent.some(k => key === propKey(id, k))); for (const k of sent) if ((noteOf(id)?.props?.[k] ?? null) === (now.props?.[k] ?? null)) mark.delete(k);
        return row;
      })});
  }
  const propKey = (id, k) => `plant:${id}:props:${k}`, ofPlant = key => key.startsWith('plant:');
  // 저장 안 된 칸 표시(저장 안 됨 [다시 시도])를 지금 상태에 맞춘다.
  function paintStays() {
    const id = detail.dataset.lwId; if (!id) return;
    paintStay(detail.querySelector('[data-lw-title]'), `plant:${id}:title`);
    for (const input of detail.querySelectorAll('[data-lw-prop]')) paintStay(input, propKey(id, input.dataset.lwProp));
  }
  onStays(paintStays);
  function setTitle(id, title) {
    const before = noteOf(id)?.title; if (!title || title === before) { drawDetail(); return; }
    void quickAct({key: `plant:${id}:title`, stay: true, apply: () => patchNote(id, n => ({...n, title})), revert: () => patchNote(id, n => ({...n, title: before})),
      send: () => inLine(id, async () => { const row = await renameNoteTitle(id, title, rt); merge(id, row); return row; })});
  }

  // 여러 그루의 칸 값 바꾸기, 지난 식물로 보내기·사유 고치기·다시 기르기(life-past.js): 칸 값만 바꾼다(사진·기록은 그대로).
  const {putMany, move: movePast} = createPastMover({S, rt, noteOf, inLine, merge, redraw: () => { if (here()) draw(); }});
  const nameOrCount = ids => (ids.length === 1 ? noteLineTitle(noteOf(ids[0])) : `${ids.length}그루`);
  async function growAgain(ids) {
    const props = propsOf(), going = ids.filter(id => noteOf(id) && isPast(noteOf(id), props)); if (!going.length) return;
    pick.stop(); if (going.includes(S.open)) { shut(); await layer.settled(); }
    await movePast(new Map(going.map(id => [id, backPatch(noteOf(id), props)])), done => `다시 길러요 · ${nameOrCount(done)}`, '다시 기르기',
      going.length === 1 ? [{label: '열기', run: ({close}) => { close(); if (here()) void openFresh(going[0]); }}] : []);
  }
  // 알림 [열기]: 보관함에 있으면 먼저 닫고(겹이 빠진 뒤) 그 식물을 연다.
  async function openFresh(id) { if (S.open) { shut(); await layer.settled(); } if (S.past && !pastNow(noteOf(id))) { closePast(); await pastLayer.settled(); } show(id); }

  // ---------- [지난 식물로]·[사유·날짜 수정] 판 ----------
  function openSend(ids, trigger = null, {reason = ''} = {}) {
    const going = ids.filter(id => noteOf(id) && !hidden(noteOf(id)) && !seenOf(noteOf(id))), r = root(); if (!going.length || !r) return;
    const now = going.length === 1 ? pastNow(noteOf(going[0])) : null, memoProp = plantProp(propsOf(), PAST_MEMO, 'text');
    const ensure = async (change, same) => { const got = await ensurePast(r, S.folders, change, rt); if (!same()) return false; S.folders = got.folders; return true; };
    openPastSheet({title: now ? '사유·날짜 수정' : `${PAST}로${going.length > 1 ? ` · ${going.length}그루` : ''}`, saveLabel: now ? '저장' : '보내기', names: reasonNames(propsOf()), today: today(), trigger, rt,
      now: {reason: now?.reason || reason, day: now?.day || today(), memo: going.length === 1 && memoProp ? noteOf(going[0]).props?.[memoProp.id] : ''},
      rename: async (pairs, same) => { if (!await ensure({rename: pairs}, same)) return null; if (here()) draw(); return reasonNames(propsOf()); },
      save: async (input, same) => { if (!await ensure({add: input.reason}, same)) return null; const patch = pastPatch(propsOf(), input); if (!patch) throw new Error('past_props'); return patch; },
      done: async patch => {
        pick.stop(); if (!now && going.includes(S.open)) { shut(); await layer.settled(); }
        await movePast(new Map(going.filter(noteOf).map(id => [id, patch])), done => now ? '사유와 날짜를 수정했어요.' : `${PAST}로 보냈어요 · ${nameOrCount(done)}`, now ? '사유 수정' : `${PAST}로`,
          now ? [] : [{label: '보기', run: ({close}) => { close(); if (here()) { if (S.open) { shut(); void layer.settled().then(openPast); } else openPast(); } }}]);
      }});
  }

  // 내 식물 ↔ 길에서 본 식물: 고른 식물의 '구분' 칸만 바꾼다(기록·사진은 그대로). 화면부터 옮기고, 저장하지 못한 것만 되돌린다.
  async function setSeen(ids, seen, {quiet = false} = {}) {
    const going = ids.filter(id => noteOf(id) && seenOf(noteOf(id)) !== seen), r = root(); if (!going.length || !r) return true;
    let to;
    try { to = await ensureSeen(r, S.folders, rt); } catch { notify('구분 칸을 만들지 못했어요.', {error: true, record: false}); return false; }
    S.folders = to.folders; pick.stop();
    const left = await putMany(new Map(going.map(id => [id, {[to.prop]: seen ? to.value : null}]))), done = going.filter(id => !left.includes(id));
    if (!quiet && done.length) notify(`${done.length}개를 ${seen ? SEEN : MINE}로 옮겼어요.`, {label: '식물 옮기기', undo: () => setSeen(done, !seen, {quiet: true})});
    return !left.length;
  }

  // ---------- 사진 ----------
  let photoFor = null;
  const askPhoto = id => { photoFor = id; filePick.value = ''; filePick.click(); };
  filePick.addEventListener('change', () => { const file = filePick.files?.[0]; if (file && photoFor) setPhoto(photoFor, file); });
  function dropPreview(id) { const url = previews.get(id); if (url) { previews.delete(id); URL.revokeObjectURL(url); } }
  // 새 사진을 노트에 붙여 대표(맨 앞)로 하고, 찍은 날 기록에 넣는다(요청 4187). 옛 사진은 기록이 쓸 수 있어 그대로 둔다.
  function setPhoto(id, file) {
    if (!noteOf(id)) return;
    if (!isImage(file)) { notify('사진 파일만 넣을 수 있어요', {error: true, record: false}); return; }
    dropPreview(id); const url = URL.createObjectURL(file); previews.set(id, url); draw();
    void inLine(id, async () => {
      const sent = await attachPlantPhoto(id, file, {rt, isCurrent: () => S.scope === ownerScope(rt)});
      merge(id, await moveFirst(id, sent.fileId, rt)); return sent;
    }).then(sent => { if (previews.get(id) === url) { dropPreview(id); if (here()) draw(); } void recordPhoto(id, sent); }, () => {
      if (previews.get(id) === url) dropPreview(id); if (here()) draw();
      notify('사진을 올리지 못했어요', {error: true, record: false, actions: [{label: '다시 시도', run: ({close}) => { close(); setPhoto(id, file); }}]});
    });
  }
  async function recordPhoto(id, sent) {
    if (S.tl === 'missing') return;
    const scope = S.scope;
    try {
      const {rows} = await inLine(id, () => recordPlantPhotos(id, [{id: sent.fileId, day: sent.taken.day}], {today: today(), rt}));
      if (!rows || scope !== S.scope) return;
      setLog(id, () => rows); if (here()) draw();
      if (!sent.taken.day) notify('찍은 날 모름 · 오늘 기록에 넣었어요', {record: false});
    } catch { if (scope === S.scope) notify('사진을 기록에 넣지 못했어요', {error: true, record: false, actions: [{label: '다시 시도', run: ({close}) => { close(); void recordPhoto(id, sent); }}]}); }
  }

  // 대표 사진 = 노트 첨부의 맨 앞 사진. 이미 있는 사진(기록 사진 포함) 중 하나를 맨 앞으로 옮긴다 — 올리지도 빼지도 않는다.
  function setCover(id, fileId) {
    const note = noteOf(id), before = note && plantCover(note)?.drive_file_id; if (!note || before === fileId) return;
    const front = key => n => ({...n, attachments: [...(n.attachments || [])].sort((a, b) => (b?.drive_file_id === key) - (a?.drive_file_id === key))});
    const move = (key, back) => quickAct({key: `plant:${id}:cover`, apply: () => patchNote(id, front(key)), revert: () => patchNote(id, front(back)), send: () => inLine(id, async () => { const row = await moveFirst(id, key, rt); merge(id, row); return row; })});
    const act = move(fileId, before || fileId);
    if (!before) return; // 대표가 없던 식물: 되돌릴 옛 대표가 없다
    notify('대표 사진을 바꿨어요.', {label: '대표 사진 바꾸기', undo: async () => { if (!(await act)?.ok) return false; return !!(await move(before, fileId))?.ok; }});
  }
  // 사진이 두 장 이상이면 [대표 사진] 판에서 고르거나 새 사진을 넣고, 한 장 이하면 바로 파일을 고른다. only = 그 기록의 사진만.
  function askCover(id, trigger = null, only = null) {
    const note = noteOf(id); if (!note) return;
    const live = livePhotoFiles(note, S.logs.get(id)), files = new Map(live.map(f => [f.drive_file_id, f]));
    if (files.size < 2) { askPhoto(id); return; }
    const order = (only || [...files.keys()]).filter(fid => files.has(fid)), now = plantCover(note)?.drive_file_id;
    const html = `<div class="bottom-sheet-head lw-form-head"><b>대표 사진</b><button type="button" class="icon-btn" data-lc-close aria-label="닫기">✕</button><button type="button" class="row-act" data-lc-new>＋ 새 사진</button></div><div class="lp-picks" role="group" aria-label="대표 사진 선택" data-lc-picks></div>`;
    const sheet = openBottomSheet({id: 'lifeCoverSheet', className: 'lw-sheet', label: '대표 사진', html, trigger, host: document.querySelector('#appView') || document.body, onClick: b => {
      if (b.matches('[data-lc-close]')) void sheet.close();
      else if (b.matches('[data-lc-new]')) { void sheet.close({focus: false}); askPhoto(id); }
      else if (b.dataset.lcPick) { void sheet.close(); setCover(id, b.dataset.lcPick); }
    }});
    attachThumbPhotoMenu(sheet.panel);
    sheet.panel.querySelector('[data-lc-picks]').replaceChildren(...order.map(fid => {
      const file = files.get(fid), b = document.createElement('button'); b.type = 'button'; b.className = 'lp-pick'; b.dataset.lcPick = fid;
      b.setAttribute('aria-pressed', String(fid === now)); b.setAttribute('aria-label', file.file_name || '사진');
      b.append(photoElement(note, file, 'small', {label: file.file_name || '사진', rt, link: false, lazy: true})); return b;
    }));
  }

  // ---------- 지우기 ----------
  async function remove(ids) {
    const gone = ids.filter(noteOf); if (!gone.length) return;
    const before = S.notes; pick.stop(); S.notes = S.notes.filter(n => !gone.includes(n.id)); if (gone.includes(S.open)) shut(); else draw();
    const result = await writing(() => Promise.all(gone.map(id => lines.get(id))).then(() => trashSubnotes(gone, {rt, text: n => `식물 ${n}그루를 휴지통으로 옮겼어요.`}))).catch(() => ({status: 'failed', ids: []}));
    const left = gone.filter(id => !result.ids.some(x => x.toLowerCase() === id.toLowerCase()));
    if (!left.length || result.status === 'stale') return;
    S.notes = putBack(S.notes, before, left); if (here()) draw();
    notify(result.message || '식물을 삭제하지 못했어요. 다시 시도해 주세요.', {error: true, record: false});
  }

  // ---------- 메뉴 ----------
  function plantMenu(trigger, id, at = null) {
    const note = noteOf(id); if (!note || hidden(note)) return;
    const past = !!pastNow(note), seen = seenOf(note), off = S.map && map.pinned(id);
    openRowMenu(trigger, {key: `plant:${id}`, label: noteLineTitle(note), at, row: cardEl(id), items: [...(off ? [{id: 'unpin', label: '그림에서 빼기', icon: SB_ICON.undo}] : []), {id: 'photo', label: plantCover(note) ? '사진 바꾸기' : '사진 넣기', icon: SB_ICON.upload}, ...(past ? [{id: 'past', label: '사유·날짜 수정', icon: SB_ICON.edit}, {id: 'back', label: '다시 기르기', icon: SB_ICON.undo}] : [...(seen ? [] : [{id: 'past', label: `${PAST}로`, icon: SB_ICON.archive}]), {id: 'group', label: seen ? `${MINE}로 옮기기` : `${SEEN}로 옮기기`, icon: SB_ICON.move}, ...(seen ? [] : [{id: 'join', label: '다른 식물 합치기', icon: SB_ICON.move}])]), {id: 'delete', label: '삭제', last: true}],
      run: act => { if (act === 'photo') askCover(id, trigger); else if (act === 'unpin') void map.unpin(id); else if (act === 'past') openSend([id], trigger); else if (act === 'back') void growAgain([id]); else if (act === 'group') void setSeen([id], !seen); else if (act === 'join') openJoin(id, trigger); else void remove([id]); }});
  }
  // 다른 식물 합치기(life-plants-join.js): 이 식물에 고른 식물의 기록·사진·빈 칸을 모으고 고른 식물은 휴지통으로.
  function openJoin(id, trigger = null) {
    const note = noteOf(id); if (!note) return; const props = propsOf();
    const others = S.notes.filter(n => n.id !== id && !hidden(n) && !pastNow(n) && !seenOf(n)), skip = props.filter(p => p.type === 'autonum').map(p => p.id);
    openJoinSheet({keepName: noteLineTitle(note), others, rt, trigger, subOf: n => placeOf(n, props)?.name || '', onJoin: async pickedId => {
      const from = noteOf(pickedId); if (!from) return;
      await Promise.all([id, pickedId].map(x => lines.get(x)));
      const res = await joinPlants({keep: note, from, skip, keepName: noteLineTitle(note), fromName: noteLineTitle(from), rt, onKeep: row => merge(id, row), onDone: () => { S.logs.delete(pickedId); void load({quiet: true, told: true}); if (S.open) void loadLog(S.open); }});
      if (res.ok) { S.notes = S.notes.filter(n => n.id !== pickedId); S.logs.delete(pickedId); void loadLog(id); if (here()) draw(); }
    }});
  }
  function recMenu(trigger, rowId, at = null) {
    const id = S.open, row = (S.logs.get(id) || []).find(r => r.id === rowId); if (!row) return;
    const on = new Set(notePhotoFiles(noteOf(id)).map(f => f.drive_file_id)), shots = (row.photo_files || []).filter(fid => on.has(fid));
    const rowEl = trigger.closest?.('[data-lp-item]') || detail.querySelector(`[data-lp-item="${CSS.escape(rowId)}"]`);
    openRowMenu(trigger, {key: `plantrec:${rowId}`, label: '기록 메뉴', at, row: trigger.closest?.('[data-lp-item]') || null, items: [{id: 'edit', label: '수정'}, ...(shots.length ? [{id: 'cover', label: shots.length > 1 ? '대표 사진 선택' : '대표 사진으로'}] : []), ...(rowEl && copyablePhoto(rowEl) ? [{id: 'copy', label: PHOTO_ACT_TEXT.copy}] : []), ...((S.logs.get(id) || []).length > 1 ? [{id: 'merge', label: '다른 기록 합치기'}] : []), {id: 'delete', label: '삭제', sep: true, last: true}],
      run: act => { if (act === 'copy') void copyShownPhoto(rowEl); else if (act === 'edit') openRecord(row, trigger); else if (act === 'cover') { if (shots.length > 1) askCover(id, trigger, shots); else setCover(id, shots[0]); } else if (act === 'merge') openMerge(id, row, trigger); else void trashRec(id, row); }});
  }
  // 다른 기록 합치기: 고른 기록의 사진·글을 이 기록으로 모으고(계산 = mergeInput) 고른 기록은 휴지통으로. 모으기가 저장된 뒤에만 옮기므로 중간에 끊겨도 잃는 것이 없다.
  function openMerge(id, row, trigger = null) {
    const note = noteOf(id), files = new Map(notePhotoFiles(note).map(f => [f.drive_file_id, f])), chosen = new Set(); let busy = false;
    const rest = groupByDay(S.logs.get(id) || []).flatMap(g => g.rows).filter(r => r.id !== row.id); if (!note || !rest.length) return;
    const html = `<div class="bottom-sheet-head lw-form-head"><b>${esc(dayHead(row.day))} 기록에 합치기</b><button type="button" class="icon-btn" data-lm-close aria-label="닫기">✕</button><button type="button" class="primary" data-lm-save disabled>합치기</button></div>`
      + `<div class="lp-merge" role="group" aria-label="합칠 기록 선택">${rest.map(r => `<div class="lp-merge-item"><button type="button" class="row-act lp-merge-row" data-lm-pick="${esc(r.id)}" aria-pressed="false"><span class="lp-merge-pic"></span><span class="lp-merge-text"><b>${esc(dayHead(r.day))}</b><span>${esc(entryLine(r, PLANT_DEF))}</span></span></button></div>`).join('')}</div><p class="lw-form-say" data-lm-say role="alert"></p>`;
    const sheet = openBottomSheet({id: 'lifeMergeSheet', className: 'lw-sheet', label: '기록 합치기', html, trigger, host: document.querySelector('#appView') || document.body, onClick: b => {
      if (b.matches('[data-lm-close]')) void sheet.close();
      else if (b.matches('[data-lm-save]')) void save();
      else if (b.dataset.lmPick && !busy) { const k = b.dataset.lmPick; if (!chosen.delete(k)) chosen.add(k); b.setAttribute('aria-pressed', String(chosen.has(k))); q('[data-lm-save]').disabled = !chosen.size; }
    }});
    const q = s => sheet.panel.querySelector(s);
    attachThumbPhotoMenu(sheet.panel);
    for (const r of rest) {
      const file = files.get((r.photo_files || []).find(fid => files.has(fid)));
      if (file) q(`[data-lm-pick="${CSS.escape(r.id)}"] .lp-merge-pic`).append(photoElement(note, file, 'small', {label: file.file_name || '사진', rt, link: false, lazy: true}));
    }
    async function save() {
      if (busy || !chosen.size) return;
      const others = rest.filter(r => chosen.has(r.id)), ids = [...files.keys()];
      let body; try { body = entryBody(mergeInput(row, others, PLANT_DEF), {today: today(), def: PLANT_DEF, photoIds: ids, videoIds: noteVideoFiles(note).map(f => f.drive_file_id)}); } catch (error) { q('[data-lm-say]').textContent = error.message; return; }
      busy = true; q('[data-lm-save]').disabled = true; q('[data-lm-say]').textContent = '';
      let saved;
      try { saved = await editNoteTimeline(row, body, rt); }
      catch (error) { busy = false; q('[data-lm-save]').disabled = false; q('[data-lm-say]').textContent = error?.message || '기록을 합치지 못했어요.'; if (error?.code === 'timeline_changed') void loadLog(id); return; }
      const moved = (await Promise.all(others.map(r => trashNoteTimeline(r.id, rt).then(() => r, () => null)))).filter(Boolean), gone = new Set(moved.map(r => r.id));
      setLog(id, rows => rows.filter(r => !gone.has(r.id)).map(r => r.id === saved.id ? saved : r));
      await sheet.close({focus: false});
      const undo = async () => {
        const back = await Promise.all(moved.map(r => restoreNoteTimeline(r.id, rt)));
        const first = await editNoteTimeline(saved, {day: row.day, marks: row.marks || [], nums: row.nums || {}, memo: row.memo || null, photo_files: row.photo_files || [], pieces: row.pieces || null}, rt);
        setLog(id, rows => [...back, ...rows.filter(r => !gone.has(r.id))].map(r => r.id === first.id ? first : r));
      };
      if (moved.length === others.length) notify(`기록 ${others.length + 1}개를 합쳤어요.`, {label: '기록 합치기', undo});
      else notify(`사진과 글은 모았지만 기록 ${others.length - moved.length}개를 휴지통으로 옮기지 못했어요.`, {error: true, record: false});
    }
  }
  async function trashRec(id, row) {
    try {
      await trashNoteTimeline(row.id, rt); setLog(id, rows => rows.filter(r => r.id !== row.id));
      notify('기록을 휴지통으로 옮겼어요.', {deleted: true, label: '기록 삭제', undo: async () => { const back = await restoreNoteTimeline(row.id, rt); setLog(id, rows => [back, ...rows.filter(r => r.id !== back.id)]); }});
    } catch (e) { notify(e?.message || '기록을 휴지통으로 옮기지 못했어요.', {error: true, record: false}); }
  }

  // ---------- 사진 고르기·끌어 놓기(두 판이 함께 쓴다) ----------
  function dropFiles(panel, take) {
    panel.addEventListener('dragover', e => { if ([...e.dataTransfer?.types || []].includes('Files')) e.preventDefault(); });
    panel.addEventListener('drop', e => { const all = [...e.dataTransfer?.files || []], pics = all.filter(isImage), files = pics.length ? pics : all.slice(0, 1); if (!files.length) return; e.preventDefault(); e.stopPropagation(); take(files); });
  }

  // ---------- [＋ 새 식물] 판 ----------
  function openNew(trigger) {
    const r = root(), props = r ? propsOf() : [], places = placeOptions(props), seen = S.seen, F = {file: null, url: '', place: '', busy: false};
    const html = `<form class="lw-form" data-ls-form><div class="bottom-sheet-head lw-form-head"><b>새 식물</b><button type="button" class="icon-btn" data-ls-close aria-label="닫기">✕</button><button type="submit" class="primary" data-ls-save disabled>저장</button></div>`
      + `<div class="lw-pick"><span class="lw-pick-pic" data-ls-pic>${iconSvg('camera', {size: 28})}</span><span class="lw-pick-acts">${mouseOnly() ? '' : '<button type="button" class="row-act" data-ls-photo="camera">사진 찍기</button>'}<button type="button" class="row-act" data-ls-photo="file">사진 선택</button></span>`
      + '<input type="file" accept="image/*" capture="environment" hidden data-ls-file="camera"><input type="file" accept="image/*" hidden data-ls-file="file"></div>'
      + `<label class="lw-field"><span class="lw-label">이름</span><input type="text" data-ls-name maxlength="200" placeholder="예: 몬스테라" autocomplete="off" enterkeyhint="done"></label>`
      + `<div class="lw-field"${seen ? ' hidden' : ''}><span class="lw-label">장소</span><span class="lw-value lw-chips" role="group" aria-label="장소">${places.map((o, i) => `<button type="button" class="ds-chip" data-ls-place="${i}" aria-pressed="false">${esc(o.name)}</button>`).join('')}<input type="text" data-ls-place-in maxlength="40" placeholder="${places.length ? '직접 입력' : '예: 집 거실'}" aria-label="장소 직접 입력" autocomplete="off" enterkeyhint="done"></span></div>`
      + `<label class="lw-field"${seen ? ' hidden' : ''}><span class="lw-label">들인 날</span><input type="date" data-ls-day value="${today()}" max="${today()}" aria-label="들인 날"></label><p class="lp-when" data-ls-when role="status"></p><p class="lw-form-say" data-ls-say role="status"></p></form>`;
    const sheet = openBottomSheet({id: 'lifePlantSheet', className: 'lw-sheet', label: '새 식물', html, trigger, dirty: written(), host: document.querySelector('#appView') || document.body, onClick: b => click(b), onClose: () => { if (F.url) URL.revokeObjectURL(F.url); }});
    const p = sheet.panel, q = s => p.querySelector(s), name = q('[data-ls-name]'), save = q('[data-ls-save]'), placeIn = q('[data-ls-place-in]');
    const ready = () => { save.disabled = F.busy || !name.value.trim(); };
    const press = () => { for (const b of p.querySelectorAll('[data-ls-place]')) b.setAttribute('aria-pressed', String(places[+b.dataset.lsPlace]?.name === F.place)); };
    const take = file => {
      if (!isImage(file)) { q('[data-ls-say]').textContent = '사진 파일만 넣을 수 있어요.'; return; }
      if (F.url) URL.revokeObjectURL(F.url);
      F.file = file; F.url = URL.createObjectURL(file); q('[data-ls-say]').textContent = '';
      const img = document.createElement('img'); img.alt = '선택한 사진'; img.src = F.url; q('[data-ls-pic]').replaceChildren(img);
      if (S.tl !== 'missing') void photoTaken(file).then(({day}) => { if (F.file === file) q('[data-ls-when]').textContent = photoDayText(photoDays([{id: 'new', day}], {today: today()}), [day]); });
    };
    function click(b) {
      if (b.matches('[data-ls-close]')) { void sheet.leave(); return; }
      if (b.dataset.lsPhoto) { const input = q(`[data-ls-file="${b.dataset.lsPhoto}"]`); input.value = ''; input.click(); return; }
      if (b.dataset.lsPlace) { const n = places[+b.dataset.lsPlace].name; F.place = F.place === n ? '' : n; placeIn.value = ''; press(); }
    }
    for (const input of p.querySelectorAll('[data-ls-file]')) input.addEventListener('change', () => { if (input.files?.[0]) take(input.files[0]); });
    dropFiles(p, files => take(files[0]));
    placeIn.addEventListener('input', () => { F.place = placeIn.value; press(); });
    name.addEventListener('input', ready);
    q('[data-ls-form]').addEventListener('submit', async e => {
      e.preventDefault(); if (F.busy) return;
      let input; try { input = newPlantInput({name: name.value, place: F.place, day: q('[data-ls-day]').value}, today()); } catch (error) { q('[data-ls-say]').textContent = error.message; return; }
      F.busy = true; ready(); q('[data-ls-say]').textContent = '';
      const scope = ownerScope(rt);
      try {
        const got = await writing(() => createPlant(S.folders, {...input, seen}, rt));
        if (scope !== ownerScope(rt)) return;
        const file = F.file, id = got.note.id;
        S.folders = got.folders; S.notes = [got.note, ...S.notes]; S.fresh = [id, ...S.fresh]; S.phase = 'ready'; S.place = null;
        info.fresh(id); // 새 식물 정보를 이름으로 한 번 채운다
        await sheet.close({focus: false});
        if (file) setPhoto(id, file); else draw();
        cardButton(id)?.focus({preventScroll: true});
        void load({quiet: true}); // 서버가 붙인 번호(P-00n)를 받는다
        notify(`식물을 넣었어요 · ${input.title}`, {record: false, actions: [{label: '열기', run: ({close}) => { close(); show(id); }}]});
      } catch {
        F.busy = false; ready(); q('[data-ls-say]').textContent = '저장하지 못했어요. 다시 눌러 주세요.';
        const again = await readNoteFolders(rt).catch(() => null); if (again?.ready && scope === ownerScope(rt)) S.folders = again.folders;
      }
    });
    name.focus({preventScroll: true});
  }

  // ---------- [＋ 기록]·수정 판(life-plants-record.js) ----------
  function openRecord(row = null, trigger = null) {
    if (!S.open || S.tl === 'missing') return;
    const scope = S.scope, id = S.open; openPlantRecord({id, row, trigger, rt, today, noteOf, inLine, merge, setLog, loadLog, logs: () => S.logs.get(id), isCurrent: () => S.scope === scope && scope === ownerScope(rt), host: document.querySelector('#appView') || document.body});
  }

  // ---------- 누르기 ----------
  const idsNow = () => pickable(items());
  function pickTap(id, e) {
    if (hidden(noteOf(id))) return;
    if (!pick.active) pick.start();
    if (e.shiftKey) pick.range(idsNow(), id); else pick.toggle([id]);
    if (!pick.size) pick.stop(); drawList();
  }
  list.addEventListener('click', e => {
    const b = e.target.closest?.('button'); if (!b || !list.contains(b)) return;
    if (b.matches('[data-lw-retry]')) { void load(); return; }
    if (b.matches('[data-lw-new]')) { openNew(b); return; }
    if (b.dataset.lpMap) { if (b.dataset.lpMap === 'on') openMap(); else closeMap(); return; }
    if (b.hasAttribute('data-lw-kind')) { const id = b.dataset.lwKind || null; S.place = id === S.place ? null : id; drawList(); return; }
    if (b.matches('[data-lw-pick-close]')) { pick.stop(); drawList(); return; }
    if (b.matches('[data-lw-pick-all]')) { const ids = idsNow(); pick.items = ids.every(id => pick.has(id)) ? new Set() : new Set(ids); drawList(); return; }
    if (b.dataset.lpGroup) { const seen = b.dataset.lpGroup === 'seen'; if (seen !== S.seen) { closeMap(); S.seen = seen; pick.stop(); drawList(); } return; }
    if (b.matches('[data-lp-past-open]')) { openPast(); return; }
    if (b.matches('[data-lp-past-close]')) { closePast(); return; }
    if (b.hasAttribute('data-lp-reason')) { const name = b.dataset.lpReason || null; S.reason = name === S.reason ? null : name; drawList(); return; }
    if (b.matches('[data-lp-pick-past]')) { openSend([...pick.items || []], b); return; }
    if (b.matches('[data-lp-pick-back]')) { void growAgain([...pick.items || []]); return; }
    if (b.matches('[data-lp-pick-group]')) { void setSeen([...pick.items || []], !S.seen); return; }
    if (b.matches('[data-lw-pick-delete]')) { void remove([...pick.items || []]); return; }
    if (b.dataset.lwMore) { plantMenu(b, b.dataset.lwMore); return; }
    if (b.dataset.lwOpen) { if (pick.active || e.ctrlKey || e.metaKey || e.shiftKey) pickTap(b.dataset.lwOpen, e); else show(b.dataset.lwOpen); }
  });
  list.addEventListener('contextmenu', e => {
    const card = e.target.closest?.('[data-lw-card],[data-lpm-id]'); if (!card || card.disabled) return;
    if (e.pointerType === 'touch') { e.preventDefault(); return; }
    const at = appMenuPoint(e, card, {rowOnly: true}); if (!at) return;
    e.preventDefault(); plantMenu(card, card.dataset.lwCard || card.dataset.lpmId, at);
  });
  // 손가락 꾹 누르기 = 고르기. 움직이면 취소, 뗄 때 따라오는 누름은 삼킨다.
  let hold = null, held = false;
  const dropHold = () => { clearTimeout(hold?.timer); hold = null; };
  list.addEventListener('pointerdown', e => {
    dropHold(); held = false;
    const card = e.pointerType === 'touch' && e.isPrimary && !e.target.closest('[data-lw-more]') ? e.target.closest('[data-lw-card]') : null; if (!card || card.hasAttribute('data-lw-locked')) return;
    hold = {x: e.clientX, y: e.clientY, timer: setTimeout(() => { hold = null; held = true; try { navigator.vibrate?.(10); } catch { /* 진동 없음 */ } pick.hold([card.dataset.lwCard]); drawList(); }, LONG_PRESS_MS)};
  });
  window.addEventListener('pointermove', e => { if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > LONG_PRESS_MOVE) dropHold(); }, {passive: true});
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, dropHold);
  window.addEventListener('click', e => { if (!held) return; held = false; if (list.contains(e.target) || !e.target.isConnected) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  bindMarquee(el, {enabled: () => here() && S.phase === 'ready' && anyMouse() && !S.open && !S.map, blank: t => !t.closest('button,input,select,textarea,a,[data-lw-card],[data-menu-sub-tabs]'), items: () => [...list.querySelectorAll('[data-lw-card]:not([data-lw-locked])')], keyOf: x => x.dataset.lwCard,
    live: () => list, anchor: () => list, begin: add => (add ? pick.items || [] : []), onChange: set => { pick.items = set.size ? new Set(set) : null; drawList(); }});
  bindSelectKeys(el, {
    all: () => { if (S.map) return false; const ids = idsNow(); if (!ids.length) return false; pick.items = new Set(ids); drawList(); return true; },
    delete: () => { const at = document.activeElement?.closest?.('[data-lw-card]')?.dataset.lwCard, ids = pick.size ? [...pick.items] : at ? [at] : []; if (!ids.length) return false; void remove(ids); return true; },
  }, {active: e => here() && !detail.contains(e.target)});
  bindEscClear(() => { if (!here()) return false; if (pick.active) { pick.stop(); drawList(); return true; } if (S.map && map.escape()) return true; if (S.open) { shut(); return true; } if (S.map) { closeMap(); return true; } if (S.past) { closePast(); return true; } return false; });
  list.addEventListener('keydown', e => {
    const now = e.target.closest?.('[data-lw-open]'); if (!now || e.ctrlKey || e.metaKey || e.altKey) return;
    const cards = [...list.querySelectorAll('[data-lw-open]')], cols = getComputedStyle(list.querySelector('.lw-grid')).gridTemplateColumns.split(' ').length;
    const step = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols}[e.key]; if (!step) return;
    const next = cards[cards.indexOf(now) + step]; if (next) { e.preventDefault(); next.focus(); }
  });
  detail.addEventListener('click', e => {
    const b = e.target.closest?.('button'), id = S.open; if (!b || !id) return;
    if (b.matches('[data-lw-back]')) shut();
    else if (b.matches('[data-lw-photo-set]')) askCover(id, b);
    else if (b.matches('[data-lp-back]')) void growAgain([id]);
    else if (b.matches('[data-lp-rec-new]')) openRecord(null, b);
    else if (b.dataset.lwMore) plantMenu(b, id);
    else if (b.dataset.lpMore) recMenu(b, b.dataset.lpMore);
    else if (b.dataset.lpPhoto) openPhoto(b);
    else if (b.dataset.lpState) { const prop = plantProp(propsOf(), STATE, 'status'); if (prop) setProps(id, {[prop.id]: noteOf(id)?.props?.[prop.id] === b.dataset.lpState ? null : b.dataset.lpState}); }
  });
  attachThumbPhotoMenu(detail, {removeOf: shots.removeOf}); // 기록 줄 사진 꾹 누르기(PC 우클릭) = 공용 사진 메뉴. 그 우클릭은 줄 메뉴보다 먼저 사진 메뉴가 받는다
  detail.addEventListener('contextmenu', e => {
    const item = e.target.closest?.('[data-lp-item]'); if (!item || e.pointerType === 'touch' || e.defaultPrevented || e.target.closest('a[href]')) return; // 링크 위는 브라우저 메뉴(RC1-07)
    const at = appMenuPoint(e, item, {rowOnly: true}); if (!at) return; e.preventDefault(); recMenu(item, item.dataset.lpItem, at);
  });
  detail.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing && e.target.matches('input')) { e.preventDefault(); e.target.blur(); return; }
    const item = e.target.closest?.('[data-lp-item]');
    if (item && e.target === item && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) { e.preventDefault(); recMenu(item.querySelector('[data-lp-more]') || item, item.dataset.lpItem); }
  });
  detail.addEventListener('change', e => {
    const t = e.target, id = detail.dataset.lwId, note = noteOf(id); if (!note) return;
    if (t.matches('[data-lw-title]')) { const title = t.value.replace(/\s+/g, ' ').trim(); if (!title) t.value = noteLineTitle(note); else setTitle(id, title); return; }
    const prop = propsOf().find(p => p.id === t.dataset.lwProp); if (!prop) return;
    // 상태의 끝 항목(떠나보냄)은 '지난 식물'과 같은 뜻이라 값을 따로 적지 않고 보내는 판을 연다(상태 값은 쓰던 그대로).
    const gone = prop.name === STATE && goneState(propsOf(), t.value); if (gone) { t.value = note.props?.[prop.id] || ''; openSend([id], t, {reason: gone.name}); return; }
    setProps(id, {[prop.id]: t.value.trim() || null}, {stay: true});
  });

  window.addEventListener('kptu:basket-notes-restored', () => { if (S.phase === 'ready') { if (here()) void load({quiet: true}); else S.phase = 'idle'; } });
  // 사진 화면에서 넣기·되돌리기(photo-plant.js): 이 화면을 보는 중이면 목록과 열린 기록을 다시 읽는다.
  window.addEventListener('kptu:plant-photos', () => { if (S.phase === 'ready' && here()) void load({quiet: true}).then(() => { if (S.open) void loadLog(S.open); }); });
  window.addEventListener('kptu:feature-lock-changed', () => { if (here() && S.phase === 'ready') { if (S.open && hidden(noteOf(S.open))) shut(); draw(); } });
  window.addEventListener('kptu:session-changed', () => { reset(''); if (here()) void load(); });
  // 화면을 떠나면 라우터가 이 화면의 겹을 잊는다: 손잡이도 놓아야 다시 와서 연 상세가 제 겹을 얻는다(안 놓으면 ‹가 듣지 않음).
  window.addEventListener('kptu:view-changed', e => { if (e.detail?.view === VIEW || !S.open && !pick.active && !S.past && !S.map) return; if (S.map) { map.leave(); mapLayer.close(); S.map = false; } layer.close(); pastLayer.close(); S.open = null; S.past = false; S.reason = null; pick.stop(); drawDetail(); void closeBottomSheet({focus: false}); });

  // 첫 그림 약속: 화면 불러오기(view-loader screen())가 이 약속을 기다린 뒤에야 화면을 보인다. 그래서 처음 보일 때 목록은 받은 자료로 한 번에 그려져 있다.
  // 주소에 그림이 적혀 있으면(새로고침) 그 장소의 바탕까지 받아 처음부터 그림으로 그린다.
  const ready = load().then(async () => {
    const at = S.phase === 'ready' && router()?.place?.(VIEW)?.map;
    if (at && mapPlaces().some(p => p.id === at)) { map.at = at; S.map = true; await map.load(); drawList(); }
    S.boot = true;
  });
  return {ready, enter() { if (S.boot) { S.boot = false; resolveOpen(); draw(); return; } void load({quiet: S.phase === 'ready'}).then(resolveOpen); }};
}

const box = document.querySelector('#plantsView [data-life-plants]');
const mounted = box ? mountPlants(box) : null;
window.__KPTU_PLANTS_READY__ = mounted?.ready;
export const enterPlants = () => mounted?.enter();
