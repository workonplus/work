// LIFE-L2 생활 › 옷장(요청 4634번, 설계 docs/design/life-tab.md 3-1절, 확정 docs/design/approved/{life-tab,wardrobe}.md).
// #wardrobeView 안 [data-life-wardrobe] 자리의 유일한 상태 주인·renderer. 계산은 note-wardrobe-model.mjs, 서버 길은 life-wardrobe-data.js(옷 = 노트 그대로).
// - 목록: 종류 칩 한 줄 + [＋ 새 옷] + 그림 칸(폰 3열·PC 6열). 자료를 다 받은 뒤 한 번 그린다(RC5-01).
// - [자세히](요청 4749번): 같은 목록을 사진 옆 글(브랜드·색·사이즈·계절·특이사항)·상태·바로 적는 메모로. 보기 모양은 폴더 보기 설정에 서버 저장.
// - 한 벌: 폰은 목록 자리에, PC는 오른쪽 칸. 노트 머리·본문 안내·'관련' 칸이 없다. 칸은 그 자리에서 고치면 화면부터, 서버는 뒤에서(quick-act, 실패하면 되돌림).
// - 시트에서 가져오기(요청 4756번, 설계 docs/design/wardrobe-sheet.md): ⋯ [시트 연결]·[시트 다시 읽기]·[이을 옷 선택], 열 때 저절로. life-wardrobe-sheet.js.
// - [코디 | 옷](요청 4756번, 설계 docs/design/wardrobe-outfit.md): 열면 [코디]부터(주소에 값 없음), [옷]은 주소에 cloth=all. [코디]는 오늘 코디 세 벌 + [바꿔 보기] + 내 코디. 내 코디 목록과 코디 판은 같은 목록·한 벌 틀을 쓴다. 코디만의 것은 life-wardrobe-outfit.js, [＋ 입은 옷]과 입은 옷 달력(요청 5186번)은 life-wardrobe-shots.js.
// - [스타일](요청 4185번, 설계 docs/design/wardrobe-style.md): 주소에 cloth=style. 이렇게 입기·살 것·글은 처음 누를 때 받는 life-wardrobe-style.js가 그린다.
// - 지난 옷(요청 4851번, 설계 docs/design/wardrobe.md 12절): 팔았거나 준 옷의 보관함. [옷] 보기의 [지난 옷 n]으로 열고, 보내는 판·되돌리기는 지난 식물과 같은 life-past.js.
// - 뒤로가기: 판(bottom-sheet) → 고르기 → (코디에서 연 옷 →) 한 벌 → (지난 옷 →) 앞 화면, 한 겹씩. 기기 저장 없음(고른 종류·새 사진 미리보기는 화면 메모리).
import {autoLink} from './video-embed.mjs';
import {isShot, wardrobeFolder, wardrobeItems, kindChips, kindChoices, kindOf, drawingOf, drawingSrc, firstPhoto, shapeOf, SHAPE_PATHS, colorOfItem, propNamed, SEASONS, wornDays, cleanWorn, agoText, parsePrice, priceText, wardrobeLook, wardrobeLookView, detailLine, CONDITION, CONDITIONS, FAVORITE, FIT, FITS, MEASURE_MEMO, measureNames, measureText, parseMeasure, PAST_CLOTH, PAST_NAMES, BOUGHT_DAY, BOUGHT_PRICE, CLOTH_PAST_PROPS, clothPastProps, clothProps, pastCloth, clothBackPatch, dealText, dealSum, WEAR_ROWS, clothKindOf, kindNameIn, rowSet, textIn} from './note-wardrobe-model.mjs';
import {TYPES, OTHER, autoType, typeOf, typeSet} from './wardrobe-type-model.mjs';
import {readWardrobe, createCloth, moveCloth, saveLook, saveColors, readColorUsers, ensureDetailProps, ensurePastCloth, putPhotoBack} from './life-wardrobe-data.js';
import {COLOR, colorNamed, colorProp, colorUsers} from './wardrobe-color-model.mjs';
import {colorField, openColorNames} from './wardrobe-colors.js';
import {createPastMover, openPastSheet} from './life-past.js';
import {PAST_DAY, PAST_MEMO, PAST_PRICE, REASON, reasonCounts, reasonNames, sentPatch} from './life-past-model.mjs';
import {createWardrobeSheet} from './life-wardrobe-sheet.js';
import {createOutfits} from './life-wardrobe-outfit.js';
import {flatBasic} from './wardrobe-prop-art.mjs';
import {createShots} from './life-wardrobe-shots.js';
import {PICS, sheetFile} from './wardrobe-sheet-model.mjs';
import {picMark, picTag} from './life-wardrobe-flat.js';
import {isBasic} from './wardrobe-prop-model.mjs';
import {SLOT_NAMES, outfitFolders, outfitOf, putWorn, restoreDay, wornBy} from './wardrobe-outfit-model.mjs';
import {readNoteFolders} from './note-folders-data.js';
import {effectiveProps, optionOf, setValue, PROP_TEMPLATES, TEXT_MAX} from './note-props-model.mjs';
import {mergeSaved} from './life-folders.mjs';
import {putBack, writing} from './life-list.mjs';
import {monthCells, monthLabel, monthOf, shiftMonth} from './repeat-model.mjs';
import {noteFolderId, noteLineTitle} from './note-tree.mjs';
import {saveNoteProps, renameNoteTitle, saveNoteLetters, setNoteWorn, readNoteDoc, detachNoteFile} from './basket-data.js';
import {saveWardrobeNote} from './life-wardrobe-save.js';
import {saveAsking} from './save-guard.mjs'; // 앱 점검 03: 메모가 그사이 다른 곳에서 바뀌었으면 묻는다
import {trashSubnotes} from './basket-record-delete.js';
import {photoElement, dropLoosePhotos, isLoosePhoto, uploadDiaryPhoto, shrinkPhoto, todayKey, ownerScope} from './diary-data.js';
import {takeLifeOpen} from './basket-note-tasks.js';
import {quickAct, freshRead, isPending, onStays, stayed, paintStay, dropStays, reapplyStays} from './quick-act.js';
import {openBottomSheet, closeBottomSheet} from './bottom-sheet.js';
import {written} from './sheet-written.js';
import {openRowMenu, appMenuPoint} from './row-menu.js';
import {attachThumbPhotoMenu} from './photo-thumb-menu.js';
import {createBackLayer, createSelectMode} from './select-mode.js';
import {bindSelectKeys, bindEscClear} from './select-keys.js';
import {bindMarquee} from './marquee-select.js';
import {SB_ICON, sbActHtml, sbAllHtml, sbCloseHtml} from './select-bar-model.mjs';
import {fitSelectBar, bindSelectBarMenu} from './select-bar.js';
import {LONG_PRESS_MS, LONG_PRESS_MOVE} from './photo-longpress.js';
import {rowDotsShown, mouseOnly, anyMouse} from './input-kind.mjs';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {dateLabel} from './date-field.js';
import {iconSvg} from './tree-icons.js';
import {notify} from './small-notice.js';
import {fitAll, fitHeight} from './auto-grow.js';
import * as lock from './feature-lock.js';
import {syncLifePanes, lifeListShown} from './life-split.js';
import {registerScreenFind, refreshScreenFind, finderOf} from './screen-find.js';

const VIEW = 'wardrobe', EMPTY = '옷이 없어요', EMPTY_OUTFIT = '코디가 없어요';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const isImage = f => !!f && /^image\//.test(f.type || '');
const dotHtml = css => `<span class="ui-color-dot" style="background:${esc(css)}" aria-hidden="true"></span>`;
const shapeHtml = (kindName, color) => `<svg class="lw-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"${color?.css ? ` style="--nw-fill:${esc(color.css)}"` : ''}><path d="${SHAPE_PATHS[shapeOf(kindName)]}"/></svg>`;
const shirt = `<svg class="lw-act-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${SHAPE_PATHS.top}"/></svg>`;

export function mountWardrobe(el, rt = window.KPTURuntime) {
  const S = {phase: 'idle', folders: [], notes: [], kind: null, tab: 'outfit', past: false, reason: null, open: null, asked: null, from: null, month: null, fresh: [], seq: 0, scope: '', find: ''};
  const previews = new Map(), photos = new Map(), lastPic = new Map(); // 옷 id → 방금 고른 사진(이번 접속 미리보기) / 'id:파일' → 이미 만든 사진 요소(다시 그려도 깜박이지 않게)
  const letters = new Map(); // 옷 id → {seen: 서버에 들어갔을 수 있는 메모 글들, at: 그 글을 읽은 판(목록을 다시 읽기 전의 판 — 없으면 지금 줄의 판)}
  const wantKind = new Map(), dirty = new Map(), lines = new Map();     // 옷 id → 서버에 아직 안 간 칸 열쇠 / 옷 하나의 서버 쓰기 줄(판 확인이 서로 부딪히지 않게 한 번에 하나)
  el.innerHTML = '<div class="lw"><div class="lw-list" data-lw-list></div><div class="lw-detail" data-lw-detail hidden></div></div><input type="file" accept="image/*" hidden data-lw-file>';
  const list = el.querySelector('[data-lw-list]'), detail = el.querySelector('[data-lw-detail]'), filePick = el.querySelector('[data-lw-file]'), frame = el.querySelector('.lw');
  const router = () => window.KPTURouter, here = () => router()?.current === VIEW;
  const gone = id => !noteOf(id) || hidden(noteOf(id)); // [앞으로]로 다시 열 수 없는 것: 지웠거나 잠긴 것
  const layer = createBackLayer('wardrobe-cloth', {onBack: () => { if (S.open) shut({fromBack: true}); }, reopen: at => gone(at.id) ? false : show(at.id, {stay: at.stay, landed: 'place'})});
  const pastLayer = createBackLayer('wardrobe-past', {onBack: () => closePast({fromBack: true}), reopen: () => S.notes.some(n => pastNow(n)) ? openPast() : false});
  const inner = createBackLayer('wardrobe-from-outfit', {onBack: () => { if (S.from) shut({fromBack: true}); }, reopen: at => gone(at.id) || S.open !== at.from ? false : show(at.id, {from: at.from, landed: 'place'})}); // 코디에서 연 옷 한 겹
  const pick = createSelectMode({layer: 'wardrobe-select', onBack: () => drawList()});

  // ---------- 읽기 ----------
  const root = () => wardrobeFolder(S.folders);
  const folderOf = note => noteFolderId(note, S.folders);
  const noteOf = id => S.notes.find(n => n.id === id) || null;
  const isOutfit = note => { const r = root(), id = r && note ? kindOf(folderOf(note), r.id, S.folders) : null; return !!id && outfitFolders(r.id, S.folders).some(f => f.id === id); };
  const listOf = past => { const r = root(); return r ? wardrobeItems({rootId: r.id, folders: S.folders, notes: S.notes, folderOf, past, title: noteLineTitle}).map(x => x.note) : []; };
  const clothCount = () => listOf(false).length;
  const kindFolderOf = note => { const r = root(), id = r ? kindOf(folderOf(note), r.id, S.folders) : null; return id ? S.folders.find(f => f.id === id) : null; };
  const propsOf = note => { const r = root(); return r ? clothProps(folderOf(note), r.id, S.folders) : effectiveProps(folderOf(note), S.folders); };
  const pastDefs = () => { const r = root(); return r ? clothPastProps(r.id, S.folders) : []; };
  const pastNow = note => (isOutfit(note) ? null : pastCloth(note, propsOf(note)));
  // 지난 옷: 보낸 날 최근 먼저(날짜를 모르는 옷은 뒤).
  const pastItems = () => listOf(true).map(note => ({note, past: pastNow(note)})).sort((a, b) => b.past.day.localeCompare(a.past.day));
  // 서버 일이 끝나며 받은 폴더 목록: 새 폴더와 칸 세트만 받는다. 그사이 화면에서 바꾼 보기 설정([자세히] 등)은 옛 목록으로 되돌리지 않는다.
  const takeFolders = next => { const now = new Map(S.folders.map(f => [f.id, f])); for (const f of next) now.set(f.id, now.has(f.id) ? {...now.get(f.id), props_def: f.props_def} : f); S.folders = [...now.values()]; };
  const hidden = note => lock.noteHidden(note);
  async function load() {
    const seq = ++S.seq, scope = ownerScope(rt);
    if (S.scope !== scope) reset(scope);
    void outfits.readSky().then(read => { if (read && here() && S.phase === 'ready' && S.tab === 'outfit' && scope === ownerScope(rt)) draw(); }); // 오늘 날씨는 옷과 함께 읽는다([코디]는 둘 다 온 뒤 한 번에 그림)
    if (S.phase !== 'ready') { S.phase = 'loading'; drawList(); }
    try {
      const marks = lock.ready().then(() => shots.readMarks()), got = await freshRead(async () => (await Promise.all([readWardrobe(rt), marks]))[0]); // 달력의 '사진 있는 날'도 함께 읽어 한 번에 그린다(늦으면 1.5초까지만)
      if (seq !== S.seq || scope !== ownerScope(rt)) return;
      // 저장 안 된 메모가 남아 있는 옷은 기준(글·판)을 다시 읽기 전 것으로 둔다 — 새로 받은 판에 옛 기준 글을 붙이면 다른 기기가 고친 메모를 묻지 않고 덮는다.
      const was = new Map(S.notes.map(n => [n.id, n.updated_at]));
      for (const [id, l] of [...letters]) { if (stayed(`cloth:${id}:memo`) || isPending(`cloth:${id}:memo`)) l.at ??= was.get(id) ?? null; else letters.delete(id); }
      const old = S.notes; S.folders = got.folders; S.notes = got.notes; S.phase = 'ready'; reapplyStays(ofCloth); S.loaded = seq; shots.loaded(old); // 이번에 새로 읽었다(시트 반영이 본다)
    } catch {
      if (seq !== S.seq || scope !== ownerScope(rt)) return;
      if (S.phase !== 'ready') { S.phase = 'fail'; draw(); return; }
      notify('옷장을 다시 읽지 못했어요', {error: true, record: false});
    }
    const asked = S.asked || takeLifeOpen(rt), at = router()?.place?.(VIEW) || {}, want = asked || (S.open ? null : [at.cloth, at.outfit].find(v => v && v !== 'all' && v !== 'style')); S.asked = null;
    if (!asked && !S.open) seat(tabAt(at));
    if (want && noteOf(want)) { if (asked) S.kind = null; show(want, {focus: !!asked, landed: asked ? 'asked' : 'place'}); return; }
    if (asked) notify('옷을 찾지 못했어요. 휴지통에 있을 수 있어요', {error: true, record: false});
    else if (want) { setPlace(); notify('옷을 찾을 수 없어요. 이미 삭제했거나 주소가 다를 수 있어요.', {record: false}); }
    if (S.from && !noteOf(S.from)) S.from = null;
    if (S.open && !noteOf(S.open)) shut();
    draw();
  }
  // 주소가 말하는 칸: cloth=style이면 스타일, 옷 하나(cloth=<id>)나 [옷](cloth=all)이면 옷, 값이 없거나 옛 주소 outfit=all이면 코디.
  const tabAt = at => (at.cloth === 'style' ? 'style' : at.cloth ? 'cloth' : 'outfit');
  function seat(tab) {
    if (tab === S.tab) return false;
    pick.stop(); S.tab = tab; if (S.past && tab !== 'cloth') { S.past = false; S.reason = null; pastLayer.close(); }
    return true;
  }
  // 다른 화면에 다녀와 다시 들어옴: 새로 읽는 동안 보일 목록도 처음부터 이번에 열 칸이다(앞에 보던 칸이 잠깐 보였다 바뀌지 않게).
  function land() {
    if (S.phase !== 'ready' || S.scope !== ownerScope(rt)) return;
    if (S.open) { setPlace(); return; } // 옷을 연 채 메뉴에서 옷장을 다시 누름: 그대로 열려 있고, 비워진 주소만 다시 적는다
    S.asked = takeLifeOpen(rt); const note = S.asked && noteOf(S.asked);
    if (S.asked && !note) return; // 아직 모르는 옷: 읽은 뒤 load가 연다
    if (seat(note ? (isOutfit(note) ? 'outfit' : 'cloth') : tabAt(router()?.place?.(VIEW) || {}))) draw();
  }
  function reset(scope = '') {
    S.scope = scope; S.find = ''; S.asked = null; S.tab = 'outfit'; S.phase = 'idle'; S.folders = []; S.notes = []; S.kind = null; S.past = false; S.reason = null; S.open = null; S.from = null; S.fresh = [];
    pastLayer.sync(false); sheet.reset(); outfits.reset(); shots.reset(); style?.reset(); pick.stop(); for (const url of previews.values()) URL.revokeObjectURL(url);
    previews.clear(); photos.clear(); lastPic.clear(); lost.clear(); dirty.clear(); lines.clear(); letters.clear(); dropStays(ofCloth);
  }

  // ---------- 그리기: 목록 ----------
  // 맨 위 찾기 칸('옷장에서'): 지금 보는 목록(옷·내 코디·지난 옷)만 거른다. 옷은 이름·브랜드·색·종류·특이사항, 코디는 이름. 공용 판정(screen-find.js)·서버 검색 없음.
  const find = finderOf('wardrobe', () => S.find);
  const finding = () => !!String(S.find || '').trim();
  function matchText({note}) {
    if (S.tab === 'outfit') return [noteLineTitle(note)];
    const props = propsOf(note), valueOf = n => { const p = propNamed(props, n), v = p ? note.props?.[p.id] : ''; return typeof v === 'string' ? v : ''; };
    return [noteLineTitle(note), valueOf('브랜드'), colorOfItem(note, folderOf(note), S.folders)?.name, kindFolderOf(note)?.name, valueOf('특이사항')];
  }
  const narrow = rows => { if (!finding()) return rows; const f = find(); return f.empty ? rows : f.rank(rows.filter(x => !hidden(x.note)), matchText); };
  function items() { return narrow(allItems()); }
  function allItems() {
    const r = root(); if (!r || S.tab === 'style') return [];
    if (S.past && S.tab === 'cloth') return pastItems().filter(x => !S.reason || x.past.reason === S.reason);
    const rows = wardrobeItems({rootId: r.id, folders: S.folders, notes: S.notes, folderOf, ...(S.tab === 'outfit' ? {outfit: true} : {kind: S.kind, past: false}), title: noteLineTitle});
    const at = n => { const i = S.fresh.indexOf(n.id); return i < 0 ? S.fresh.length : i; };
    return S.fresh.length ? [...rows].sort((a, b) => at(a.note) - at(b.note)) : rows; // 방금 넣은 옷은 맨 앞(이번 접속)
  }
  // 시트 그림(드라이브 그림 폴더)이 있으면 사진 대신 보인다. 사진은 한 벌 안에 남는다.
  // spot = 한 화면에 같은 옷이 두 번 보일 때(옷 목록과 바꿔 보기 줄) 그 자리 이름 — 사진 요소를 서로 빼앗지 않게.
  // 자리에 적는 그림 이름표: 파일이나 내용이 바뀌면 글자가 달라져, 글자로 견주는 줄([바꿔 보기])도 새로 채운다.
  const markOf = note => { const mark = picMark(note, sheetFile(note, 'pic') ? 'pic' : firstPhoto(note) ? '' : 'photo'); return mark ? ` data-lw-mark="${esc(mark)}"` : ''; };
  function picHtml(note, spot = '') {
    if (note.plain) return `<img class="lw-svg" alt="" src="${esc(drawingSrc(flatBasic(note.plain)))}">`; // 기본 무지티·소품([스타일]의 입을 옷 줄)
    const svg = drawingOf(note), photo = shownPhoto(note), at = (spot ? ` data-lw-spot="${spot}"` : '') + markOf(note);
    if (sheetFile(note, 'pic')) return `<span class="lw-photo is-art" data-lw-photo="${esc(note.id)}" data-lw-via="pic"${at}></span>`;
    if (previews.has(note.id)) return `<span class="lw-photo"><img alt="" src="${esc(previews.get(note.id))}"></span>`;
    if (svg) return `<img class="lw-svg" alt="" src="${esc(drawingSrc(svg))}">`;
    if (photo) return `<span class="lw-photo" data-lw-photo="${esc(note.id)}"${at}></span>`;
    return shapeHtml(kindFolderOf(note)?.name, colorOfItem(note, folderOf(note), S.folders));
  }
  function cardHtml({note}) {
    const locked = hidden(note), name = locked ? '잠김' : noteLineTitle(note), color = locked ? null : colorOfItem(note, folderOf(note), S.folders);
    const on = pick.active ? pick.has(note.id) : S.open === note.id, worn = S.tab === 'outfit';
    const dots = !pick.active && !locked && rowDotsShown({touchPath: true}) ? `<button type="button" class="icon-btn lw-more" data-lw-more="${esc(note.id)}" aria-label="${esc(name)} 메뉴" aria-haspopup="true" aria-expanded="false"><span class="more-dots" aria-hidden="true">⋯</span></button>` : '';
    return `<div class="lw-card${on ? ' is-on' : ''}" data-lw-card="${esc(note.id)}"${locked ? ' data-lw-locked' : ''}>${dots}<button type="button" class="row-act lw-open" data-lw-open="${esc(note.id)}"${pick.active ? ` aria-pressed="${on}"` : on ? ' aria-current="true"' : ''}>`
      + `<span class="lw-pic${worn ? ' lo-pic' : ''}"${worn && !locked ? ` data-lo-card="${esc(note.id)}"` : ''}>${locked ? shapeHtml('', null) : worn ? '' : picHtml(note)}</span><span class="lw-name">${color?.css ? dotHtml(color.css) : ''}<span class="lw-t">${esc(name)}</span></span>${color ? `<span class="a11y-only">, ${esc(color.name)}</span>` : ''}${worn ? `<span class="lo-meta">${locked ? '&nbsp;' : esc(metaText(note))}</span>` : ''}</button></div>`;
  }
  // 코디 카드 아래 한 줄: 계절 · 마지막 입은 날.
  function metaText(note) {
    const props = propsOf(note), last = wornDays(note)[0];
    return [SEASONS.filter(s => note.props?.[propNamed(props, s, 'check')?.id] === true).join('·'), last ? agoText(last, todayKey()) : '아직 안 입음'].filter(Boolean).join(' · ');
  }
  // 늘 한 줄: 길면 브랜드만 줄어들고('…') 색·사이즈·핏·계절은 끝까지 보인다. 브랜드 뒤 괄호 글(영어 이름 등)은 한 벌 안에서만 보인다.
  function lineHtml(line, brand) {
    const has = !!brand && line[0] === brand, rest = has ? line.slice(1) : line, short = has ? String(brand).replace(/\s*[(（][^)）]*[)）]\s*/g, ' ').trim() || brand : '';
    return (has ? `<span class="lw-brand">${esc(short)}</span>` : '') + (rest.length ? `<span class="lw-rest">${has ? '· ' : ''}${esc(rest.join(' · '))}</span>` : '');
  }
  // 지난 옷 한 줄: 사진 · 이름 · 산 날과 값 → 보낸 날과 값 · 사유와 한마디.
  const inPast = () => S.past && S.tab === 'cloth';
  const detailed = () => !S.past && S.tab === 'cloth' && wardrobeLook(root()) === 'detail';
  // 산 쪽·판 쪽은 저마다 한 덩어리라 줄이 바뀌면 화살표 앞에서 바뀐다.
  function rowHtml({note, past = null}) {
    const locked = hidden(note), name = locked ? '잠김' : noteLineTitle(note), props = propsOf(note), id = esc(note.id);
    const on = pick.active ? pick.has(note.id) : S.open === note.id, edit = !pick.active && !locked;
    const color = locked ? null : colorOfItem(note, folderOf(note), S.folders), valueOf = n => { const p = propNamed(props, n); return p ? note.props?.[p.id] : null; };
    const cond = propNamed(props, CONDITION, 'select'), condNow = cond && optionOf(cond, valueOf(CONDITION))?.name, fav = valueOf(FAVORITE) === true, memo = String(note.raw_text || '');
    const line = locked || past ? [] : detailLine(note, props), more = locked ? [] : past ? [dealText(past).replace(/ (?!→)/g, '\u00a0'), [past.reason, past.memo].filter(Boolean).join(' · ')].filter(Boolean) : [valueOf('특이사항'), measureText(note, props, kindFolderOf(note)?.name) || valueOf(MEASURE_MEMO)].filter(v => typeof v === 'string' && v);
    const dots = edit && rowDotsShown({touchPath: true}) ? `<button type="button" class="icon-btn lw-more" data-lw-more="${id}" aria-label="${esc(name)} 메뉴" aria-haspopup="true" aria-expanded="false"><span class="more-dots" aria-hidden="true">⋯</span></button>` : '';
    const chip = (label, pressed) => `<button type="button" class="ds-chip" data-lw-cond="${esc(label)}" aria-pressed="${pressed}">${esc(label)}</button>`;
    return `<div class="lw-card lw-row${on ? ' is-on' : ''}" data-lw-card="${id}"${locked ? ' data-lw-locked' : ''}>${dots}<button type="button" class="row-act lw-open" data-lw-open="${id}"${pick.active ? ` aria-pressed="${on}"` : on ? ' aria-current="true"' : ''}>`
      + `<span class="lw-pic">${locked ? shapeHtml('', null) : picHtml(note)}</span><span class="lw-name"><span class="lw-t">${esc(name)}</span></span>`
      + (line.length ? `<span class="lw-line">${color?.css ? dotHtml(color.css) : ''}${lineHtml(line, valueOf('브랜드'))}</span>` : '') + more.map(v => `<span class="lw-note">${esc(v)}</span>`).join('') + '</button>'
      + (edit && !past ? `<div class="lw-set"><span class="lw-conds" role="group" aria-label="${esc(name)} 상태">${CONDITIONS.map(c => chip(c, c === condNow)).join('')}${chip(FAVORITE, fav)}</span>`
        + (note.doc ? (memo.trim() ? `<span class="lw-memo-read">${esc(memo)}</span>` : '') : `<textarea class="lw-memo-in" data-lw-memo-in="${id}" rows="1" placeholder="내용" aria-label="${esc(name)} 내용" data-autogrow>${esc(memo)}</textarea>`) + '</div>' : '') + '</div>';
  }
  function headHtml(shown) {
    const r = root(), worn = S.tab === 'outfit', plain = S.tab === 'style', all = clothCount(), chips = S.tab === 'cloth' && r && S.notes.length ? kindChips({rootId: r.id, folders: S.folders, notes: S.notes, folderOf, past: false}) : [], gone = chips.length && !S.past ? listOf(true).length : 0;
    const kinds = chips.length ? `<div class="lw-head"><div class="lw-chips" role="group" aria-label="종류">${chips.map(c => `<button type="button" class="ds-chip" data-lw-kind="${esc(c.id ?? '')}" aria-pressed="${c.id === S.kind}">${esc(c.name)} ${c.count}</button>`).join('')}</div>${gone ? `<button type="button" class="row-act lp-past-open" data-lw-past-open>${PAST_CLOTH} ${gone}</button>` : ''}</div>` : '';
    if (pick.active) {
      const ids = pickable(shown), every = ids.length > 0 && ids.every(id => pick.has(id));
      return `<div class="kptu-selbar" data-lw-bar role="toolbar" aria-label="선택한 ${worn ? '코디' : '옷'}">${sbCloseHtml('data-lw-pick-close')}<span class="kptu-sb-count" role="status">${pick.size}개 선택</span><span class="kptu-sb-acts">${sbAllHtml({attrs: 'data-lw-pick-all', on: every})}${worn ? '' : S.past ? sbActHtml({attrs: `data-lw-pick-back${pick.size ? '' : ' disabled'}`, icon: 'undo', label: '다시 옷장으로'}) : sbActHtml({attrs: `data-lw-pick-past${pick.size ? '' : ' disabled'}`, icon: 'archive', label: `${PAST_CLOTH}으로`})}${sbActHtml({attrs: `data-lw-pick-delete${pick.size ? '' : ' disabled'}`, icon: 'trash', label: '삭제', danger: true})}</span></div>${kinds}`;
    }
    if (inPast()) {
      const all = pastItems(), chipsOf = reasonCounts(all.map(x => x.past), reasonNames(pastDefs(), CLOTH_PAST_PROPS)), sum = dealSum(shown.filter(x => !hidden(x.note)).map(x => x.past));
      return `<div class="lw-head"><button type="button" class="icon-btn" data-lw-past-close aria-label="옷장으로">‹</button><b class="lp-past-t">${PAST_CLOTH} ${all.length}</b></div>`
        + (chipsOf.length > 1 ? `<div class="lw-head"><div class="lw-chips" role="group" aria-label="사유">${chipsOf.map(c => `<button type="button" class="ds-chip" data-lw-reason="${esc(c.name ?? '')}" aria-pressed="${c.name === S.reason}">${esc(c.label)} ${c.count}</button>`).join('')}</div></div>` : '')
        + (sum ? `<p class="lw-past-sum" data-lw-past-sum>${sum}</p>` : '');
    }
    const tab = (key, label) => `<button type="button" class="ds-seg-btn" data-lw-tab="${key}" aria-pressed="${S.tab === key}">${label}</button>`;
    return `<div class="lw-head"><div class="ds-seg lw-tabs" role="group" aria-label="옷장 보기">${tab('outfit', '코디')}${tab('cloth', '옷')}${tab('style', '스타일')}</div><span class="lw-top-name"></span>`
      + (plain && all ? '' : worn && (all || shots.any()) ? '<button type="button" class="secondary lw-add ds-new" data-lc-new>+ 입은 옷</button>' : `${S.tab === 'cloth' && r && all ? `<button type="button" class="ds-chip lw-look" data-lw-look aria-pressed="${detailed()}">자세히</button>` : ''}<button type="button" class="secondary lw-add ds-new" data-lw-new>+ 새 옷</button>`)
      + `<button type="button" class="icon-btn" data-lw-screen data-ctx="screen" aria-label="옷장 메뉴" aria-haspopup="true" aria-expanded="false"><span class="more-dots" aria-hidden="true">⋯</span></button></div>${kinds}`;
  }
  // [스타일]은 처음 누를 때만 받는다. 이 칸의 요소는 하나라, 옷이 바뀌어 다시 그려도 머리와 안쪽을 새로 만들지 않는다.
  let style = null, styleOn = null, styleBad = false;
  function drawStyle() {
    if (style?.el.isConnected) { style.paint(); return; }
    const back = document.activeElement?.closest?.('[data-lw-tab]'), empty = !clothCount();
    list.innerHTML = headHtml([]) + (empty ? emptyHtml(EMPTY) : style ? '' : styleBad ? failHtml({retry: 'data-lw-style-retry'}) : waitHtml({rows: 5, h: 62}));
    if (back) list.querySelector('[data-lw-tab="style"]').focus({preventScroll: true});
    if (empty) return;
    if (style) { list.append(style.el); style.show(); return; }
    if (styleBad) return;
    styleOn ||= import('./life-wardrobe-style.js').then(m => { style = m.createStyle({rt, live: outfits.kit.live, looks: outfits.looks, picHtml, fillPhotos, here, count: clothCount, openCloth: id => show(id, {stay: true})}); }, () => { styleBad = true; }).finally(() => { styleOn = null; if (here() && S.tab === 'style') drawList(); });
  }
  const pickable = rows => rows.filter(x => !hidden(x.note)).map(x => x.note.id);
  let drawing = false;
  function drawList() {
    if (S.phase === 'loading' || S.phase === 'idle') { list.innerHTML = waitHtml({rows: 3, h: 96}); return; }
    if (S.phase === 'fail') { list.innerHTML = failHtml({retry: 'data-lw-retry'}); return; }
    if (S.tab === 'outfit' && clothCount() && !outfits.skyReady()) { list.innerHTML = headHtml([]) + waitHtml({rows: 3, h: 96}); return; }
    if (S.tab === 'style') { drawStyle(); return; }
    const r = root();
    if (S.kind && !(r && S.folders.some(f => f.id === S.kind && f.parent_id === r.id))) S.kind = null;
    if (S.reason && !pastItems().some(x => x.past.reason === S.reason)) S.reason = null;
    const rows = items();
    pick.prune(pickable(rows));
    const chipsAt = list.querySelector('.lw-chips')?.scrollLeft || 0;
    // 메모를 쓰는 중에 다시 그려도 쓰던 글·커서가 남는다.
    const pen = list.contains(document.activeElement) && document.activeElement.matches('[data-lw-memo-in]') ? document.activeElement : null;
    const writing = pen && {id: pen.dataset.lwMemoIn, value: pen.value, start: pen.selectionStart, end: pen.selectionEnd};
    const inHome = outfits.held();
    const held = list.contains(document.activeElement) ? document.activeElement.closest('[data-lw-open],[data-lw-kind],[data-lw-look],[data-lw-cond],[data-lw-tab],[data-lw-reason]') : null;
    const back = held?.matches('[data-lw-reason]') ? `[data-lw-reason="${CSS.escape(held.dataset.lwReason)}"]` : held?.matches('[data-lw-tab]') ? `[data-lw-tab="${held.dataset.lwTab}"]` : held?.matches('[data-lw-look]') ? '[data-lw-look]' : held?.matches('[data-lw-cond]') ? `[data-lw-card="${CSS.escape(held.closest('[data-lw-card]').dataset.lwCard)}"] [data-lw-cond="${CSS.escape(held.dataset.lwCond)}"]` : held?.matches('[data-lw-open]') ? `[data-lw-open="${CSS.escape(held.dataset.lwOpen)}"]` : held ? `[data-lw-kind="${CSS.escape(held.dataset.lwKind)}"]` : '';
    const body = rows.length ? `<div class="${detailed() || inPast() ? 'lw-rows' : 'lw-grid'}" role="group" aria-label="${S.tab === 'outfit' ? '코디' : inPast() ? PAST_CLOTH : '옷'} ${rows.length}벌">${rows.map(detailed() || inPast() ? rowHtml : cardHtml).join('')}</div>`
      : finding() && clothCount() + (inPast() ? listOf(true).length : 0) ? emptyHtml(S.tab === 'outfit' ? '찾는 코디가 없어요' : '찾는 옷이 없어요') : inPast() ? emptyHtml(`${PAST_CLOTH} 없음`) : S.tab === 'outfit' && clothCount() ? emptyHtml(EMPTY_OUTFIT) : emptyHtml(clothCount() ? '이 종류의 옷 없음' : EMPTY);
    drawing = true; list.innerHTML = headHtml(rows) + (S.tab === 'outfit' && (clothCount() || shots.any()) && !finding() ? `${clothCount() ? '<div data-lo-place></div>' : ''}<div class="lc-alone" data-lc-alone></div>` : '') + body; drawing = false;
    const home = list.querySelector('[data-lo-place]'); if (home) outfits.place(home, inHome);
    shots.place(list.querySelector('[data-lc-place]') || list.querySelector('[data-lc-alone]'));
    const chipBox = list.querySelector('.lw-chips'); if (chipBox) chipBox.scrollLeft = chipsAt;
    fillPhotos(list);
    for (const slot of list.querySelectorAll('[data-lo-card]')) slot.replaceChildren(outfits.card(noteOf(slot.dataset.loCard)));
    fitAll(list); // 여러 줄 메모는 처음부터 다 보인다
    const bar = list.querySelector('[data-lw-bar]');
    if (bar) { bindSelectBarMenu(bar, {rows: () => [...pick.items || []].map(id => cardEl(id)).filter(Boolean), count: () => pick.size}); fitSelectBar(bar); }
    if (writing) { const t = list.querySelector(`[data-lw-memo-in="${CSS.escape(writing.id)}"]`); if (t) { t.value = writing.value; t.focus({preventScroll: true}); t.setSelectionRange(writing.start, writing.end); } }
    else if (back) list.querySelector(back)?.focus({preventScroll: true});
  }
  // 옷 사진: 앱에서 넣은 첫 사진, 없으면 시트의 사진 칸(드라이브 원본을 가리키기만 — 첨부가 아니다). via = 어느 길로 받나('' 노트 첨부 / 'photo' / 'pic').
  const sheetShot = (note, via) => { const id = sheetFile(note, via); return id ? {drive_file_id: id, via, ver: picTag(note, via)} : null; };
  function shownPhoto(note) { return firstPhoto(note) || sheetShot(note, 'photo'); }
  // 못 받은 그림과 서버가 확인하지 못한 그림은 다음 확인(옷장 열기·앱으로 돌아오기) 때 다시 받는다. 그 자리만 바꾸고 앞 그림은 남는다.
  const lost = new Set();
  function retryPics() {
    for (const pic of photos.values()) if (pic.dataset.state === 'link' || pic.lwSpot?.loose()) lost.add(pic);
    dropLoosePhotos(); const flats = outfits.lost();
    for (const pic of [...lost]) if (pic.isConnected) { const {slot, id, size, via, spot} = pic.lwSpot, note = noteOf(id); if (note) fillPhoto(slot, note, size, via, spot); }
    if (flats && here()) draw();
  }
  function fillPhotos(box) { for (const slot of box.querySelectorAll('[data-lw-photo]')) fillPhoto(slot, noteOf(slot.dataset.lwPhoto), 'small', slot.dataset.lwVia, slot.dataset.lwSpot); }
  function fillPhoto(slot, note, size, via = '', spot = '') {
    const file = note && (via ? sheetShot(note, via) : shownPhoto(note)); if (!file) return;
    const key = `${note.id}:${file.drive_file_id}:${size}:${spot}${file.ver ? `:${file.ver}` : ''}`, place = `${note.id}:${file.via}:${size}:${spot}`;
    let pic = photos.get(key); const dead = pic && lost.delete(pic) ? pic : null; if (dead) pic = null;
    if (pic && pic.parentNode === slot) return; // 이미 그 칸에 있다(달력은 목록 안이라 두 번 채운다): 새로 만들면 사진이 깜박인다
    // 드라이브에서 바뀐 시트 그림: 새 그림이 다 올 때까지 앞 그림을 남긴다(깜박임 없음).
    const old = dead || (file.via && !pic ? photos.get(lastPic.get(place)) : null), before = old?.dataset.state === 'shown' ? old.querySelector('img:not(.img-slot-preview)')?.src || '' : old?.lwBefore || '';
    if (!pic || pic.isConnected) { pic = photoElement({id: note.id}, file, size, {rt, label: noteLineTitle(note), link: false, retry: size === 'large', via: file.via || '', before}); pic.lwBefore = before; photos.set(key, pic); }
    pic.lwSpot = {slot, id: note.id, size, via, spot, loose: () => isLoosePhoto(note.id, file.drive_file_id, size, file.ver)};
    if (file.via) lastPic.set(place, key);
    // 앞 그림을 새 칸에 옮겨 그리는 데도 한두 장면이 걸린다 — 그동안은 앞 칸을 그대로 두고, 준비되면 바꾼다.
    const ready = before && old && old !== pic ? pic.querySelector('.img-slot-preview') : null; slot.lwNext = pic;
    if (!ready) { slot.replaceChildren(pic); return; }
    if (!slot.contains(old)) slot.replaceChildren(old);
    void ready.decode().catch(() => {}).then(() => { if (slot.lwNext === pic && !pic.parentNode) slot.replaceChildren(pic); }); // 그사이 다시 그린 칸이 이미 가져갔으면 그대로 둔다
  }
  const cardEl = id => list.querySelector(`[data-lw-card="${CSS.escape(id)}"]`);

  // ---------- 그리기: 한 벌 ----------
  const CARE = '관리법', MAIN = ['브랜드', '사이즈', '가격'], APART = [...SEASONS, ...MAIN, '색', '마지막 입은 날', ...PAST_NAMES];
  const fieldRow = (label, inner) => `<div class="lw-field"><span class="lw-label">${esc(label)}</span><span class="lw-value">${inner}</span></div>`;
  const selectHtml = (attr, value, options, label) => `<select ${attr} aria-label="${esc(label)}"><option value="">비어 있음</option>${options.map(o => `<option value="${esc(o.id)}"${o.id === value ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select>`;
  function propHtml(p, note) {
    const v = note.props?.[p.id], attr = `data-lw-prop="${esc(p.id)}"`;
    if (p.type === 'check') return `<button type="button" class="ds-chip" data-lw-check="${esc(p.id)}" aria-pressed="${v === true}">${esc(p.name)}</button>`;
    if (p.type === 'select' || p.type === 'status') return selectHtml(attr, v, p.options || [], p.name);
    if (p.type === 'date') return `<input type="date" ${attr} value="${esc(v || '')}" aria-label="${esc(p.name)}">`;
    if (p.type === 'number') return `<span class="lw-unit"><input type="text" inputmode="${p.unit === 'cm' ? 'decimal' : 'numeric'}" ${attr} value="${esc(priceText(v))}" placeholder="—" aria-label="${esc(p.name)}${p.unit ? `(${esc(p.unit)})` : ''}">${p.unit ? `<em>${esc(p.unit)}</em>` : ''}</span>`;
    // 관리법은 글이 길다(200자): 한 줄로 두면 폰에서 뒤가 잘려, 글만큼 늘어나는 한 줄 칸으로 둔다(요청 4185번).
    if (p.type === 'text' && p.name === CARE) return `<textarea rows="1" ${attr} data-lw-care data-autogrow="20" data-enter-field="single" maxlength="${TEXT_MAX}" placeholder="비어 있음" aria-label="${esc(p.name)}" autocomplete="off">${esc(v || '')}</textarea>`;
    return `<input type="text" ${attr} value="${esc(v || '')}" maxlength="${TEXT_MAX}" placeholder="비어 있음" aria-label="${esc(p.name)}" autocomplete="off">`;
  }
  // 지난 옷의 여섯 칸: 값은 그 자리에서 고치고, 비어 있으면 칸 이름만 보인다. 사유는 비울 수 없다(옷장으로 되돌리는 것은 [다시 옷장으로]).
  const PAST_FIELDS = [[BOUGHT_DAY, 'date', '산 날'], [BOUGHT_PRICE, 'number', '산 값'], [PAST_DAY, 'date', '보낸 날'], [PAST_PRICE, 'number', '판 값'], [REASON, 'select', '사유'], [PAST_MEMO, 'text', '한마디']];
  function pastFieldsHtml(note, props) {
    return PAST_FIELDS.map(([name, type, label]) => {
      const p = propNamed(props, name, type), v = p && note.props?.[p.id], attr = p && `data-lw-prop="${esc(p.id)}"`; if (!p) return '';
      const inner = type === 'select' ? `<select ${attr} aria-label="${label}">${(p.options || []).map(o => `<option value="${esc(o.id)}"${o.id === v ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select>`
        : type === 'date' ? `<input type="date" ${attr} value="${esc(v || '')}" max="${todayKey()}" aria-label="${label}">`
        : type === 'number' ? `<span class="lw-unit"><input type="text" inputmode="numeric" ${attr} value="${esc(priceText(v))}" placeholder=" " aria-label="${label}(원)" autocomplete="off"><em>원</em></span>`
        : `<input type="text" ${attr} value="${esc(v || '')}" maxlength="${TEXT_MAX}" aria-label="${label}" autocomplete="off">`;
      return fieldRow(label, inner);
    }).join('');
  }
  const fitHtml = (p, note) => `<span class="lw-fits" role="group" aria-label="${FIT}">${(p.options || []).map(o => `<button type="button" class="ds-chip" data-lw-fit="${esc(o.id)}" data-lw-fit-prop="${esc(p.id)}" aria-pressed="${note.props?.[p.id] === o.id}">${esc(o.name)}</button>`).join('')}</span>`;
  // 이 옷이 놓이는 코디 줄(윗옷·겉옷만, 아니면 ''). 사람이 고른 줄이 이기고, 저절로 정해지는 줄과 같으면 적어 두지 않는다.
  const seatOf = (note, set = '') => clothKindOf(kindNameIn(folderOf(note), root()?.id, S.folders), noteLineTitle(note), set);
  const rowAuto = (note, set = '') => { const row = seatOf(note, set); return WEAR_ROWS.includes(row) ? row : ''; }, rowNow = note => rowAuto(note, rowSet(note));
  // 옷 상세의 [코디 줄]과 코디에서 끌어 옮기기(life-wardrobe-outfit.js)가 같이 쓴다. 돌려줌: 저장이 끝난 약속(바뀔 것이 없으면 없음).
  // 서버의 줄이 이 화면이 알던 줄이 아니면(다른 기기가 바꿈) 덮지 않고 그 줄을 보인다(코디 저장 setOutfit과 같은 규칙).
  const markBase = new Map();
  // 옷에 적어 두는 칸 하나(metadata.wardrobe의 field: row 코디 줄 · type 유형). read(노트) = 적힌 값 또는 '', next = 새 값(null이면 칸을 지움), what = 알림의 말('줄로').
  function setMark(id, field, read, next, what) {
    const had = read(noteOf(id)) || null, put = v => { patchNote(id, n => ({...n, metadata: {...(n.metadata || {}), wardrobe: {...(n.metadata?.wardrobe || {}), [field]: v}}})); };
    const key = `cloth:${id}:${field}`; if (!isPending(key)) markBase.set(key, had);
    return quickAct({key, apply: () => put(next), revert: () => put(had), send: () => inLine(id, async () => {
      let other; const saved = await saveWardrobeNote(id, fresh => { const now = read(fresh) || null; other = now === markBase.get(key) || now === next ? undefined : now; return other === undefined ? {wardrobe: {[field]: next}} : null; }, rt); if (!saved) throw new Error('missing');
      if (other === undefined) markBase.set(key, next); else { put(other); notify(`다른 기기에서 바꾼 옷이에요. 그 ${what} 다시 불러왔어요`, {error: true, record: false}); }
      merge(id, saved); return saved;
    })});
  }
  function setRow(id, row) {
    const note = noteOf(id); if (!note || !WEAR_ROWS.includes(row) || row === rowNow(note)) return;
    return setMark(id, 'row', rowSet, row === rowAuto(note) ? null : row, '줄로');
  }
  // 옷 상세 [유형](wardrobe-type-model.mjs): 지금 코디 줄의 유형 하나. 저절로 정해지는 유형과 같게 고르면 적어 두지 않는다.
  const typeAt = note => { const row = seatOf(note, rowSet(note)), name = noteLineTitle(note), made = textIn(note, propsOf(note))('재질'); return {row, auto: autoType(row, name, made), now: typeOf(row, {set: typeSet(note), name, made})}; };
  function setType(id, kind) {
    const note = noteOf(id), {row, auto, now} = note ? typeAt(note) : {}; if (!TYPES[row]?.some(([k]) => k === kind) || kind === now) return;
    void setMark(id, 'type', typeSet, kind === auto ? null : `${row}.${kind}`, '유형으로');
  }
  // 유형이 없는 줄이면 ''. 유형을 모르면 '그 밖'이 보이고, 고르면 목록에서 빠진다.
  function typeHtml(note) {
    const {row, now} = typeAt(note); if (!TYPES[row]) return '';
    return fieldRow('유형', `<select data-lw-type-set aria-label="유형">${now ? '' : `<option value="" selected>${OTHER}</option>`}${TYPES[row].map(([k, name]) => `<option value="${k}"${k === now ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select>`);
  }
  const topHtml = (note, what) => `<div class="lw-top"><button type="button" class="icon-btn" data-lw-back aria-label="${S.from ? '코디로' : '목록으로'}">‹</button><span class="lw-top-name"></span><button type="button" class="icon-btn" data-lw-more="${esc(note.id)}" data-ctx="area" aria-label="이 ${what} 메뉴" aria-haspopup="true" aria-expanded="false"><span class="more-dots" aria-hidden="true">⋯</span></button></div>`;
  function detailHtml(note) {
    const props = propsOf(note), r = root(), past = !!pastNow(note), color = propNamed(props, '색', 'select'), seasons = SEASONS.map(s => propNamed(props, s, 'check')).filter(Boolean);
    const main = MAIN.filter(n => !past || n !== BOUGHT_PRICE).map(n => propNamed(props, n)).filter(Boolean), more = props.filter(p => !APART.includes(p.name) && !(past && p.name === BOUGHT_DAY) && p.name !== FIT && !measureNames(kindFolderOf(note)?.name).includes(p.name));
    const kinds = kindChoices(r.id, S.folders), kindId = kindFolderOf(note)?.id || '';
    const sizes = measureNames(kindFolderOf(note)?.name).map(n => propNamed(props, n, 'number')).filter(Boolean), fit = propNamed(props, FIT, 'select');
    const memo = String(note.raw_text || '');
    const memoHtml = note.doc ? (memo.trim() ? fieldRow('내용', `<span class="lw-memo-read">${esc(memo)}</span>`) : '') : fieldRow('내용', `<textarea data-lw-memo rows="2" placeholder="비어 있음" aria-label="내용" data-autogrow>${esc(memo)}</textarea>`);
    return topHtml(note, '옷')
      + '<div data-lw-art hidden></div><details class="lw-more-box" data-lw-orig open><summary hidden>원본 사진</summary><div data-lw-hero></div></details>'
      + `<input type="text" class="lw-title" data-lw-title value="${esc(noteLineTitle(note))}" maxlength="200" aria-label="이름" autocomplete="off">`
      + '<p class="lw-facts" data-lw-facts></p>'
      + `<div class="lw-acts">${past ? `<button type="button" class="row-act" data-lw-back-cloth>${iconSvg('undo')}다시 옷장으로</button>` : `<button type="button" class="row-act" data-lw-wear>${shirt}오늘 입음</button>`}</div>`
      + (past ? pastFieldsHtml(note, props) : '')
      + (seasons.length ? fieldRow('계절', `<span class="lw-seasons" role="group" aria-label="계절">${seasons.map(p => propHtml(p, note)).join('')}</span>`) : '')
      + fieldRow('종류', `<select data-lw-kind-set aria-label="종류">${kindId ? '' : '<option value="">비어 있음</option>'}${kinds.map(k => `<option value="${esc(k.id || '+' + k.name)}"${k.id === kindId ? ' selected' : ''}>${esc(k.name)}</option>`).join('')}</select>`)
      + (rowNow(note) ? fieldRow('코디 줄', `<select data-lw-row-set aria-label="코디 줄">${WEAR_ROWS.map(r => `<option value="${r}"${r === rowNow(note) ? ' selected' : ''}>${SLOT_NAMES[r]}</option>`).join('')}</select>`) : '') + '<div data-lw-type-at></div>'
      + (color ? `${fieldRow(COLOR, '<span data-lw-color-at></span>')}<div data-lw-color-list-at></div>` : '') + main.map(p => fieldRow(p.name, propHtml(p, note))).join('')
      + (fit ? fieldRow(FIT, fitHtml(fit, note)) : '') + (sizes.length ? fieldRow('실측', `<span class="lw-sizes" role="group" aria-label="실측">${sizes.map(p => `<label class="lw-size"><span>${esc(p.name)}</span>${propHtml(p, note)}</label>`).join('')}</span>`) : '')
      + `<details class="lw-more-box"><summary>더 적기${more.length ? ` · ${esc(more.slice(0, 2).map(p => p.name).join('·'))}·내용` : ' · 내용'}</summary>${more.map(p => fieldRow(sizes.length && p.name === MEASURE_MEMO ? '실측 내용' : p.name, propHtml(p, note))).join('')}${memoHtml}</details>`
      + '<div data-lw-worn></div>';
  }
  function outfitHtml(note) {
    const props = propsOf(note), seasons = SEASONS.map(s => propNamed(props, s, 'check')).filter(Boolean), memo = String(note.raw_text || '');
    return `${topHtml(note, '코디')}${outfits.boardHtml}<input type="text" class="lw-title" data-lw-title value="${esc(noteLineTitle(note))}" maxlength="200" aria-label="이름" autocomplete="off">`
      + (note.doc ? (memo.trim() ? `<p class="lw-memo-read">${esc(memo)}</p>` : '') : `<textarea class="lw-memo-in" data-lw-memo rows="1" placeholder="내용" aria-label="내용" data-autogrow>${esc(memo)}</textarea>`)
      + `<p class="lw-facts" data-lw-facts></p><div class="lw-acts"><button type="button" class="row-act" data-lw-wear>${shirt}오늘 입음</button></div>${outfits.swapHtml}`
      + (seasons.length ? fieldRow('계절', `<span class="lw-seasons" role="group" aria-label="계절">${seasons.map(p => propHtml(p, note)).join('')}</span>`) : '') + '<div data-lw-worn></div>';
  }
  function drawDetail() {
    refreshScreenFind(); // 한 벌을 열고 닫으면 맨 위 찾기 칸도 맞춘다
    const note = S.open ? noteOf(S.open) : null, on = !!note && S.phase === 'ready';
    syncLifePanes(frame, 'wardrobe', on);
    if (!on) { detail.replaceChildren(); delete detail.dataset.lwId; return; }
    const kindId = `${kindFolderOf(note)?.id || ''}${pastNow(note) ? ':past' : ''}`, same = detail.dataset.lwId === note.id;
    // 종류가 바뀌면 그 종류의 실측 칸으로 다시 만든다(보던 자리·종류 칸 초점은 그대로).
    if (!same || detail.dataset.lwKindNow !== kindId) {
      const at = same ? detail.scrollTop : 0, onKind = same && document.activeElement?.matches?.('[data-lw-kind-set]');
      detail.innerHTML = isOutfit(note) ? outfitHtml(note) : detailHtml(note); detail.dataset.lwId = note.id; detail.dataset.lwKindNow = kindId; seatColor(note); detail.scrollTop = at; detail.querySelectorAll('.lw-memo-read').forEach(autoLink);
      if (onKind) detail.querySelector('[data-lw-kind-set]')?.focus({preventScroll: true});
    }
    syncDetail(note); paintStays();
  }
  // 색 칸(wardrobe-colors.js): 글로 쓰거나 있는 색에서 고른다. 새 이름은 색 목록에 더한 뒤 그 옷에 적는다.
  let colorAt = null;
  const colorOf = (note, prop = colorProp(folderOf(note), S.folders)) => (prop && optionOf(prop, note.props?.[prop.id])?.name) || '';
  function seatColor(note) {
    const slot = detail.querySelector('[data-lw-color-at]'), id = note.id; colorAt = null; if (!slot) return;
    colorAt = {id, field: colorField({names: () => (colorProp(folderOf(noteOf(id) || note), S.folders)?.options || []).map(o => o.name), value: colorOf(note), pick: name => void setColor(id, name), tidy: openColors})};
    colorAt.field.input.dataset.lwProp = colorProp(folderOf(note), S.folders).id; slot.replaceWith(colorAt.field.line); detail.querySelector('[data-lw-color-list-at]').replaceWith(colorAt.field.list);
  }
  // 열린 한 벌의 값만 맞춘다(칸을 다시 만들지 않아 쓰던 글·초점이 남는다). 글 쓰는 칸은 초점이 없을 때만 바꾼다.
  function syncDetail(note) {
    if (isOutfit(note)) outfits.sync(note); else syncPics(note);
    syncFacts(note);
  }
  function syncPics(note) {
    const art = detail.querySelector('[data-lw-art]'), pic = picMark(note, 'pic');
    if ((art.dataset.look || '') !== pic) { art.dataset.look = pic; art.hidden = !pic; art.replaceChildren(); if (pic) { art.innerHTML = '<span class="lw-photo is-art"></span>'; fillPhoto(art.firstChild, note, 'large', 'pic'); } }
    const hero = detail.querySelector('[data-lw-hero]'), photo = shownPhoto(note), svg = drawingOf(note), look = previews.get(note.id) || (photo?.via ? picMark(note, photo.via) : photo?.drive_file_id) || (svg ? 'svg' : 'none');
    // 그림이 있으면 내 사진은 접어 두고 [원본 사진]을 누를 때만 보인다(사진이 없으면 같은 자리에서 [사진 넣기]). 그림이 없으면 사진이 그대로 맨 위.
    const orig = hero.parentElement, fold = orig.firstElementChild;
    if (fold.hidden === !!pic) { fold.hidden = !pic; orig.open = !pic; }
    fold.textContent = look === 'none' ? '사진 넣기' : '원본 사진';
    if (hero.dataset.look !== look) {
      hero.dataset.look = look;
      const inner = previews.has(note.id) ? `<span class="lw-photo"><img alt="${esc(noteLineTitle(note))}" src="${esc(previews.get(note.id))}"></span>` : photo ? '<span class="lw-photo" data-lw-big></span>' : svg ? `<img class="lw-svg" alt="" src="${esc(drawingSrc(svg))}">` : '';
      hero.innerHTML = inner ? `<button type="button" class="row-act lw-hero" data-lw-photo-set aria-label="사진 바꾸기">${inner}</button>` : `<button type="button" class="row-act lw-hero is-empty" data-lw-photo-set>${iconSvg('camera', {size: 18})} 사진 넣기</button>`;
      const big = hero.querySelector('[data-lw-big]'); if (big) fillPhoto(big, note, 'large');
    }
  }
  function syncFacts(note) {
    const color = colorOfItem(note, folderOf(note), S.folders), worn = wornDays(note), today = todayKey();
    detail.querySelector('[data-lw-facts]').innerHTML = [...(pastNow(note) ? [`<span>${PAST_CLOTH}</span>`] : []), ...(isOutfit(note) ? [] : [`<span>${color?.css ? dotHtml(color.css) : ''}${esc([kindFolderOf(note)?.name || '종류 없음', color?.name].filter(Boolean).join(' · '))}</span>`]),
      `<span>${worn[0] ? `마지막 입음 ${esc(agoText(worn[0], today))}` : '아직 안 입음'}</span>`, ...(worn.length ? [`<span>입은 날 ${worn.length}번</span>`] : [])].join('');
    detail.querySelector('[data-lw-wear]')?.setAttribute('aria-pressed', String(worn.includes(today)));
    const box = detail.querySelector('[data-lw-worn]'), html = wornHtml(worn, today);
    if (box.dataset.now !== html) {
      const at = box.contains(document.activeElement) ? document.activeElement.dataset : null, key = at && Object.keys(at).find(k => /^lw(Day|Month)/.test(k)), sel = key && `[data-${key.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${at[key]}"]`;
      box.innerHTML = html; box.dataset.now = html; if (sel) box.querySelector(sel)?.focus({preventScroll: true});
    }
    for (const b of detail.querySelectorAll('[data-lw-check]')) b.setAttribute('aria-pressed', String(note.props?.[b.dataset.lwCheck] === true));
    for (const b of detail.querySelectorAll('[data-lw-fit]')) b.setAttribute('aria-pressed', String(note.props?.[b.dataset.lwFitProp] === b.dataset.lwFit));
    const put = (input, value) => { if (input && input !== document.activeElement && input.value !== value) input.value = value; };
    put(detail.querySelector('[data-lw-title]'), noteLineTitle(note)); put(detail.querySelector('[data-lw-memo]'), String(note.raw_text || ''));
    if (colorAt?.id === note.id) { if (colorAt.field.input !== document.activeElement && !saving.has(note.id)) colorAt.field.set(colorOf(note)); else colorAt.field.paint(); }
    for (const input of detail.querySelectorAll('[data-lw-prop]')) { if (input === colorAt?.field.input) continue; const v = note.props?.[input.dataset.lwProp]; put(input, typeof v === 'number' ? priceText(v) : String(v ?? '')); }
    put(detail.querySelector('[data-lw-kind-set]'), kindFolderOf(note)?.id || ''); put(detail.querySelector('[data-lw-row-set]'), isOutfit(note) ? '' : rowNow(note));
    // [유형]은 줄·이름·재질을 따라 고를 것이 바뀐다: 바뀌었을 때만 그 칸만 다시 만든다.
    const typed = detail.querySelector('[data-lw-type-at]'), types = typed ? typeHtml(note) : ''; if (typed && typed.loHtml !== types) { const on = typed.contains(document.activeElement); typed.innerHTML = types; typed.loHtml = types; if (on) typed.querySelector('select')?.focus({preventScroll: true}); }
    if (isOutfit(note)) fitAll(detail); else fitHeight(detail.querySelector('[data-lw-care]'));
  }
  function draw() { drawList(); drawDetail(); outfits.settle(); }

  // ---------- 열기·닫기 ----------
  let scrollAt = 0;
  // from = 이 옷을 연 코디(뒤로가기 한 번 = 그 코디로). stay = [코디]에서 옷을 열었다 닫으면 다시 [코디].
  // landed: 다른 화면에서 이 옷을 바로 열었으면 'asked'(보관함 겹 없음 — 뒤로가기 한 번 = 그 화면), 주소·기록에 적힌 자리로 돌아왔으면 'place'(적혀 있던 겹만).
  function show(id, {focus = true, from = null, stay = false, landed = ''} = {}) {
    const note = noteOf(id); if (!note) return;
    if (hidden(note)) { draw(); lock.askNotes(); return; }
    if (isShot(note)) { if (S.open) shut(); seat('outfit'); setPlace(); draw(); shots.open(id); return; } // 입은 옷 기록은 한 벌 칸이 아니라 그날 창으로
    if (!S.open) scrollAt = window.scrollY;
    if (!from && !stay) { const past = !!pastNow(note); if (past !== S.past) { S.past = past; S.reason = null; if (!past || landed !== 'asked') pastLayer.sync(past, {adoptOnly: !!landed}); } } // 여기서 연 지난 옷은 보관함 위에 열려 뒤로가기 = 지난 옷 → 옷장
    S.from = from; if (!from) { if (!stay) S.tab = isOutfit(note) ? 'outfit' : 'cloth'; if (inner.isOpen) inner.close(); }
    S.open = id; S.month = null; layer.sync(true, from ? {} : {at: {id, stay}}); if (from) inner.sync(true, {at: {id, from}}); setPlace(); draw();
    if (detail.offsetWidth >= frame.offsetWidth - 1) window.scrollTo(0, 0); else detail.scrollTop = 0;
    if (focus) detail.querySelector('[data-lw-back]')?.focus({preventScroll: true});
    if (!landed) freshen(id); // 방금 다 읽고 연 옷은 다시 읽지 않는다
  }
  // 연 옷의 칸을 서버에서 한 번 더 읽는다: 옷장을 켜 둔 사이 Claude 대화나 다른 기기가 채운 칸이 보인다(요청 4185번).
  // 칸 값만 맞춘다 — 판(updated_at)은 그대로 두어, 다음 저장이 서버의 새 판을 다시 읽고 고친 칸만 얹는다. 아직 저장 안 된 칸과 쓰는 중인 칸은 그대로. 못 읽으면 보던 값 그대로.
  function freshen(id) {
    const note = noteOf(id), scope = ownerScope(rt); if (!note || isOutfit(note)) return;
    void readNoteDoc(id, rt).then(row => {
      if (!row || scope !== ownerScope(rt) || noteOf(id)?.updated_at !== note.updated_at) return; // 읽는 사이 이 화면이 저장했으면 옛 답이다
      if (row.updated_at !== note.updated_at) merge(id, {props: row.props});
    }, () => {});
  }
  // 주소에 적는 자리: 열린 옷·코디, 없으면 보고 있는 칸(새로고침해도 그 자리).
  // [코디]는 첫 칸이라 적지 않고, [옷]은 cloth=all. 라우터는 준 칸만 고치므로 두 칸을 늘 함께 적는다(비우는 칸은 null).
  function setPlace() { const on = S.open && noteOf(S.open), look = !!on && isOutfit(on); router()?.setPlace?.(VIEW, {cloth: on ? (look ? null : S.open) : S.tab === 'cloth' ? 'all' : S.tab === 'style' ? 'style' : null, outfit: look ? S.open : null}); }
  function shut({fromBack = false} = {}) {
    const id = S.open, from = S.from; if (!id) return;
    flushField();
    if (from) {
      S.from = null; S.open = from; S.month = null; inner.close({fromBack}); if (!fromBack) void inner.settled().then(() => { if (here() && S.open === from) setPlace(); }); else setPlace();
      if (here()) { draw(); detail.querySelector(`[data-lo-pick="${CSS.escape(id)}"]`)?.focus({preventScroll: true}); }
      return;
    }
    S.open = null; layer.close({fromBack}); if (fromBack) setPlace(); else void layer.settled().then(() => { if (here() && !S.open) setPlace(); }); // 다른 화면·주소에서 바로 연 옷이면 아래 기록 칸은 아직 [옷]을 모른다
    if (!here()) { drawDetail(); return; }
    draw(); window.scrollTo(0, scrollAt); (cardEl(id)?.querySelector('[data-lw-open]') || list.querySelector(`[data-lws-cloth="${CSS.escape(id)}"]`))?.focus({preventScroll: true});
  }
  function setTab(tab) {
    if (S.tab === tab) return;
    pick.stop(); if (S.open) { S.from = null; if (inner.isOpen) inner.close(); shut(); }
    S.tab = tab; setPlace(); draw();
  }
  // ---------- 지난 옷 보관함 여닫기 ----------
  function openPast() {
    if (S.past) return;
    pick.stop(); S.tab = 'cloth'; S.past = true; S.reason = null; pastLayer.sync(true); setPlace(); drawList(); window.scrollTo(0, 0);
    list.querySelector('[data-lw-past-close]')?.focus({preventScroll: true});
  }
  function closePast({fromBack = false} = {}) {
    if (!S.past) return;
    if (S.open) { shut(); void layer.settled().then(() => closePast()); return; } // 겹은 위에서부터 하나씩
    pick.stop(); S.past = false; S.reason = null; pastLayer.close({fromBack}); if (fromBack) setPlace(); else void pastLayer.settled().then(() => { if (here() && !S.open && !S.past) setPlace(); });
    if (here()) { drawList(); window.scrollTo(0, 0); list.querySelector('[data-lw-past-open]')?.focus({preventScroll: true}); }
  }
  // 열어 둔 한 벌(코디에서 연 옷이면 그 코디까지)을 모두 닫는다.
  async function shutAll() { while (S.open) { const from = S.from; shut(); await (from ? inner : layer).settled(); } }
  const flushField = () => { const a = document.activeElement; if (a && detail.contains(a) && a.matches('input,textarea,select')) a.blur(); };

  // ---------- 고치기(화면부터, 서버는 뒤에서) ----------
  const patchNote = (id, fn) => { S.notes = S.notes.map(n => n.id === id ? fn(n) : n); if (here()) draw(); };
  function inLine(id, job) { const run = (lines.get(id) || Promise.resolve()).then(job); lines.set(id, run.catch(() => {})); return run; }
  // 답에 다른 기기가 적은 칸이 섞여 있으면(화면 값과 다르면) 그때만 다시 그린다.
  // 아직 서버에 안 간 코디(옷 고르기)·자리(놓기)는 화면 값을 남긴다: 앞서 보낸 저장의 늦은 답이 방금 고른 옷을 되돌리지 않게(takeRows와 같은 뜻). keep = 부르는 쪽이 더 새 뜻이 있음을 아는 칸.
  const merge = (id, row, keep = []) => {
    const old = row && noteOf(id); if (!old) return;
    const got = mergeSaved(old, row, dirty.get(id)), mine = old.metadata?.wardrobe || {};
    if (row.metadata && wantKind.has(id)) got.metadata = {...got.metadata, folder_id: old.metadata?.folder_id, folder: old.metadata?.folder}; // 방금 고른 종류(아직 서버에 안 감)도 화면 값을 남긴다
    const stay = row.metadata ? [...(isPending(`outfit:${id}`) ? ['outfit', 'lay', 'guess'] : []), ...['row', 'type'].filter(f => isPending(`cloth:${id}:${f}`)), ...keep].filter(k => k in mine) : [];
    const next = stay.length ? {...got, metadata: {...got.metadata, wardrobe: {...(got.metadata.wardrobe || {}), ...Object.fromEntries(stay.map(k => [k, mine[k]]))}}} : got, all = new Set([...Object.keys(old.props || {}), ...Object.keys(next.props || {})]);
    S.notes = S.notes.map(n => n.id === id ? next : n);
    if (here() && [...all].some(k => old.props?.[k] !== next.props?.[k])) draw();
  };
  // 칸 값: 열쇠가 같으면 마지막 뜻만 가고, 보낼 때는 아직 안 간 칸을 모두 함께 보낸다. 그사이 다른 기기가 고쳤으면 그 판을 다시 읽어 내 칸만 얹는다.
  // stay: 글·숫자를 쓴 칸(실패해도 쓴 값을 남긴다). 단추로 켜고 끄는 칸은 되돌린다.
  function setProps(id, patch, {stay = false} = {}) {
    const note = noteOf(id); if (!note) return;
    const before = Object.fromEntries(Object.keys(patch).map(k => [k, note.props?.[k] ?? null]));
    const apply = values => patchNote(id, n => ({...n, props: Object.entries(values).reduce((p, [k, v]) => setValue(p, k, v), n.props)}));
    const mark = dirty.get(id) || new Set(); dirty.set(id, mark);
    // 열쇠는 칸마다: 다른 칸을 저장하는 중에 누른 칸이 실패하면 그 칸만 되돌린다(한 줄로 묶으면 먼저 저장된 칸 모양으로 돌아가 실패한 값이 화면에 남았다). 서버 쓰기는 inLine이 한 번에 하나씩.
    void quickAct({key: `cloth:${id}:props:${Object.keys(patch).sort().join()}`, apply: () => { for (const k of Object.keys(patch)) mark.add(k); apply(patch); }, revert: () => { for (const k of Object.keys(patch)) mark.delete(k); apply(before); }, stay,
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
  // ---------- 색(요청 5215번) ----------
  const saving = new Set(); // 새 색을 목록에 더하는 중인 옷(그동안 쓴 이름을 그대로 보인다)
  const takeColors = got => { takeFolders(got.folders); if (here()) draw(); return got.prop; };
  async function setColor(id, name) {
    const note = noteOf(id), prop = note && colorProp(folderOf(note), S.folders); if (!prop) return;
    const known = name ? colorNamed(prop, name) : null; if (!name || known) { saving.delete(id); setProps(id, {[prop.id]: known?.id || null}); return; }
    const scope = ownerScope(rt); saving.add(id);
    try {
      const got = await saveColors(S.folders, {add: [name]}, rt); if (scope !== ownerScope(rt)) return;
      const option = colorNamed(takeColors(got), name), still = saving.delete(id); if (still && option && noteOf(id)) setProps(id, {[prop.id]: option.id}); // 그사이 다른 색을 골랐으면 그 색이 남는다
    } catch (error) { if (scope !== ownerScope(rt)) return; saving.delete(id); if (colorAt?.id === id && noteOf(id)) colorAt.field.set(colorOf(noteOf(id))); notify(error?.plain ? error.message : `색을 저장하지 못했어요 · ${name}`, {error: true, record: false, actions: error?.plain ? [] : [{label: '다시 시도', run: ({close}) => { close(); void setColor(id, name); }}]}); }
  }
  const plainError = text => Object.assign(new Error(text), {plain: true});
  function openColors(trigger = null) {
    const now = () => { const r = root(); return r ? colorProp(r.id, S.folders) : null; }, scope = ownerScope(rt), same = () => { if (scope !== ownerScope(rt)) throw plainError('로그인이 바뀌었어요. 창을 닫고 다시 열어 주세요.'); };
    const put = async change => { const got = await saveColors(S.folders, change, rt); same(); return takeColors(got); };
    openColorNames({trigger, rows: () => { const p = now(); return (p?.options || []).map(o => ({id: o.id, name: o.name, n: colorUsers(p, o.id, S.notes).length})); },
      save: {add: name => put({add: [name]}), rename: (id, name) => put({rename: {id, name}}),
        // 쓰는 옷이 있으면 모두 옮긴 뒤에만 지운다. 옮기기 전에 서버에서 다시 세어, 이 화면이 모르는 옷이 있으면 지우지 않는다.
        remove: async (id, to) => {
          const p = now(), at = p.options.findIndex(o => o.id === id), option = p.options[at], used = await readColorUsers(p.id, id, rt); same();
          if (used.some(x => !noteOf(x))) { void load(); throw plainError('이 색을 쓰는 옷이 더 있어요. 다시 읽었으니 확인해 주세요.'); }
          if (used.some(x => noteOf(x).props?.[p.id] !== id) || (used.length && !to)) throw plainError('이 색을 쓰는 옷이 바뀌었어요. 다시 눌러 주세요.');
          if (used.length && (await putMany(new Map(used.map(x => [x, {[p.id]: to}])))).length) throw plainError('옮기지 못한 옷이 있어 삭제하지 않았어요.');
          await put({remove: id});
          notify(`색을 삭제했어요 · ${option.name}`, {deleted: true, undo: async () => { await put({put: {option, at}}); return !used.length || !(await putMany(new Map(used.filter(noteOf).map(x => [x, {[p.id]: id}])))).length; }});
        }}});
  }
  // ---------- 지난 옷으로 보내기 · 사유와 날짜 수정 · 다시 옷장으로(칸 값만 바꾼다 — 사진·입은 날·코디는 그대로) ----------
  const {move: movePast, putMany} = createPastMover({S, rt, noteOf, inLine, merge, redraw: () => { if (here()) draw(); }});
  const nameOrCount = ids => (ids.length === 1 ? noteLineTitle(noteOf(ids[0])) : `${ids.length}벌`);
  async function backToCloset(ids) {
    const going = ids.filter(id => noteOf(id) && pastNow(noteOf(id))), patch = clothBackPatch(pastDefs()); if (!going.length || !patch) return;
    pick.stop(); if (going.includes(S.open)) { const from = S.from; shut(); await (from ? inner : layer).settled(); }
    await movePast(new Map(going.map(id => [id, patch])), done => `옷장으로 되돌렸어요 · ${nameOrCount(done)}`, '다시 옷장으로',
      going.length === 1 ? [{label: '열기', run: ({close}) => { close(); if (here()) void openFresh(going[0]); }}] : []);
  }
  // 알림 [열기]: 보관함에 있으면 먼저 닫고(겹이 빠진 뒤) 그 옷을 연다.
  async function openFresh(id) { await shutAll(); if (S.past && noteOf(id) && !pastNow(noteOf(id))) { closePast(); await pastLayer.settled(); } show(id); }
  function openSend(ids, trigger = null) {
    const going = ids.filter(id => noteOf(id) && !hidden(noteOf(id)) && !isOutfit(noteOf(id))), r = root(); if (!going.length || !r) return;
    const one = going.length === 1 ? noteOf(going[0]) : null, now = one && pastNow(one), defs = pastDefs(), kept = (name, type) => { const p = one && propNamed(defs, name, type); return p ? one.props?.[p.id] : null; };
    const ensure = async (change, same) => { const folders = await ensurePastCloth(r.id, S.folders, change, rt); if (!same()) return false; takeFolders(folders); return true; };
    // 전에 보냈다가 되돌린 옷이면 적어 둔 날·값·한마디가 채워져 있다.
    openPastSheet({title: now ? '사유·날짜 수정' : `${PAST_CLOTH}으로${going.length > 1 ? ` · ${going.length}벌` : ''}`, saveLabel: now ? '저장' : '보내기', names: reasonNames(defs, CLOTH_PAST_PROPS), today: todayKey(), price: going.length === 1, dayNeeded: false, trigger, rt,
      now: {reason: now?.reason, day: now ? now.day : kept(PAST_DAY, 'date') || todayKey(), memo: kept(PAST_MEMO, 'text'), price: kept(PAST_PRICE, 'number')},
      rename: async (pairs, same) => { if (!await ensure({rename: pairs}, same)) return null; if (here()) draw(); return reasonNames(pastDefs(), CLOTH_PAST_PROPS); },
      save: async (input, same) => { if (!await ensure({add: [input.reason]}, same)) return null; const patch = sentPatch(pastDefs(), input); if (!patch) throw new Error('past_props'); return patch; },
      done: async patch => {
        pick.stop(); if (!now && going.includes(S.open)) { const from = S.from; shut(); await (from ? inner : layer).settled(); }
        await movePast(new Map(going.filter(noteOf).map(id => [id, patch])), done => now ? '사유와 날짜를 수정했어요.' : `${PAST_CLOTH}으로 보냈어요 · ${nameOrCount(done)}`, now ? '사유 수정' : `${PAST_CLOTH}으로`,
          now ? [] : [{label: '보기', run: ({close}) => { close(); if (here()) void shutAll().then(openPast); }}]);
      }});
  }
  const propKey = (id, k) => `cloth:${id}:props:${k}`, ofCloth = key => key.startsWith('cloth:');
  // 저장 안 된 칸 표시(저장 안 됨 [다시 시도])를 지금 상태에 맞춘다.
  function paintStays() {
    const id = detail.dataset.lwId;
    if (id) {
      paintStay(detail.querySelector('[data-lw-title]'), `cloth:${id}:title`); paintStay(detail.querySelector('[data-lw-memo]'), `cloth:${id}:memo`);
      for (const input of detail.querySelectorAll('[data-lw-prop]')) paintStay(input, propKey(id, input.dataset.lwProp));
    }
    for (const t of list.querySelectorAll('[data-lw-memo-in]')) paintStay(t, `cloth:${t.dataset.lwMemoIn}:memo`);
  }
  onStays(paintStays);
  function setTitle(id, title) {
    const before = noteOf(id)?.title; if (!title || title === before) { drawDetail(); return; }
    void quickAct({key: `cloth:${id}:title`, stay: true, apply: () => patchNote(id, n => ({...n, title})), revert: () => patchNote(id, n => ({...n, title: before})),
      send: () => inLine(id, async () => { const row = await renameNoteTitle(id, title, rt); merge(id, row); return row; })});
  }
  function setMemo(id, text) {
    const note = noteOf(id), before = String(note?.raw_text || ''); if (!note || note.doc || text === before) return;
    // 목록을 다시 그리지 않고 그 칸 글만 맞춘다 — 메모를 쓰다가 다른 단추를 누르면 초점이 먼저 빠지는데, 그때 단추를 새로 그리면 그 누름이 사라진다.
    const put = value => {
      S.notes = S.notes.map(n => n.id === id ? {...n, raw_text: value} : n); if (!here()) return;
      const t = list.querySelector(`[data-lw-memo-in="${CSS.escape(id)}"]`); if (t && t !== document.activeElement && t.value !== value) { t.value = value; fitAll(list); }
      if (S.open === id) drawDetail();
    };
    // letters: 서버에 들어갔을 수 있는 글들(처음 글과 이 화면이 보낸 글). 이것과 다르면 다른 곳에서 고친 메모라 묻는다. 아니오면 쓴 글은 칸에 남고 '저장 안 됨'이 보인다.
    const known0 = letters.get(id) || {seen: [before], at: null}, seen = known0.seen; letters.set(id, known0);
    const field = () => [detail.querySelector('[data-lw-memo]'), list.querySelector(`[data-lw-memo-in="${CSS.escape(id)}"]`)].find(t => t?.getClientRects().length) || null;
    void quickAct({key: `cloth:${id}:memo`, stay: true, apply: () => put(text), revert: () => put(before),
      send: () => inLine(id, async () => {
        const known = [...seen]; seen.push(text);
        const row = await saveAsking(base => saveNoteLetters(id, {raw_text: text, base, seen: {raw_text: known}}, rt), {id, raw_text: known.at(-1), updated_at: known0.at ?? noteOf(id)?.updated_at}, field, here);
        letters.delete(id); merge(id, row); return row;
      })});
  }
  function setLook(look) {
    const r = root(); if (!r) return;
    const before = r.table_view, put = view => { S.folders = S.folders.map(f => f.id === r.id ? {...f, table_view: view} : f); if (here()) drawList(); };
    void quickAct({key: 'wardrobe:look', apply: () => put(wardrobeLookView(r, look)), revert: () => put(before), send: () => saveLook(r, look, rt)});
  }
  // 상태 한 번 누르기: 좋음·보통·수선 필요는 하나만(다시 누르면 비움), 애착템은 따로. 예전 옷장이라 칸이 없으면 칸부터 더한다.
  let adding = null;
  async function setCondition(id, label) {
    const name = label === FAVORITE ? FAVORITE : CONDITION, find = () => { const n = noteOf(id); return n && propNamed(propsOf(n), name); };
    if (!find()) {
      const scope = ownerScope(rt);
      try { adding ||= ensureDetailProps(root(), S.folders, rt).finally(() => { adding = null; }); const folders = await adding; if (scope !== ownerScope(rt)) return; takeFolders(folders); }
      catch { notify('상태를 저장하지 못했어요. 다시 눌러 주세요.', {error: true, record: false}); return; }
    }
    const note = noteOf(id), prop = find(); if (!note) return;
    if (!prop) { notify(`'${name}' 칸이 삭제되어 있어 저장할 곳이 없어요`, {error: true, record: false}); return; }
    const now = note.props?.[prop.id], want = name === FAVORITE ? true : (prop.options || []).find(o => o.name === label)?.id;
    if (want) setProps(id, {[prop.id]: now === want ? null : want});
  }
  // by = 그날을 적는 코디(옷에서 직접 누르면 null). 사람이 옷에 따로 적은 날은 코디에서 빼도 남는다(wardrobe-outfit-model.mjs putWorn).
  function setWorn(id, day, on, by = null) {
    const note = noteOf(id), had = note?.metadata?.wardrobe || null, change = w => { const next = putWorn(w, day, on, by); return next && {...next, worn: cleanWorn(next.worn)}; }; if (!note || !change(had)) return;
    const put = fn => patchNote(id, n => { const next = fn(n.metadata?.wardrobe); return next ? {...n, metadata: {...(n.metadata || {}), wardrobe: {...(n.metadata?.wardrobe || {}), ...next}}} : n; });
    void quickAct({key: `cloth:${id}:worn:${day}:${by || ''}`, apply: () => put(change), revert: () => put(w => restoreDay(w, day, had)), send: () => inLine(id, () => setNoteWorn({id}, change, rt))});
  }
  // 코디의 입은 날: 코디와, 빼 두지 않은 옷들(지난 옷은 빼고)에 같은 날을 적는다. 뺄 때는 이 코디가 적은 것만(그사이 코디의 옷이 바뀌어도 적어 둔 옷에서 뺀다).
  function setOutfitWorn(id, day, on, only = null) {
    const ids = only || (on ? outfitOf(noteOf(id)).filter(r => !r.hidden && !(noteOf(r.note_id) && pastNow(noteOf(r.note_id)))).map(r => r.note_id) : S.notes.filter(n => wornBy(n.metadata?.wardrobe, day).includes(id)).map(n => n.id));
    setWorn(id, day, on); for (const cloth of ids) setWorn(cloth, day, on, id);
    return ids;
  }
  function wearToday(id) { toggleWorn(id, todayKey()); }
  // 입은 날 넣기·빼기 — [오늘 입음]·달력 칸·목록 [빼기]가 같은 길. 잘못 눌렀으면 같은 것을 다시 누르거나 [되돌리기].
  // undone = [되돌리기] 뒤 할 일, quiet = 참을 돌려주면 알림 없이 끝(오늘 코디가 만든 코디를 무를 때).
  function toggleWorn(id, day, {undone = null, quiet = null} = {}) {
    const note = noteOf(id); if (!note || day > todayKey()) return;
    const on = !wornDays(note).includes(day), label = day === todayKey() ? '오늘' : dateLabel(day, {today: todayKey()}), worn = isOutfit(note);
    const ids = worn ? setOutfitWorn(id, day, on) : (setWorn(id, day, on), []);
    if (quiet && quiet()) return;
    const count = worn ? ids.filter(noteOf).length + outfitOf(note).filter(r => !r.hidden && isBasic(r.note_id)).length : 0; // 기본 무지티·소품은 입은 날을 적을 노트가 없지만 입은 옷 한 벌이다
    notify(`${label} 입음${on ? '' : ' 뺌'} · ${noteLineTitle(note)}${count ? ` · 옷 ${count}벌` : ''}`, {undo: async () => { if (worn) setOutfitWorn(id, day, !on, ids); else setWorn(id, day, !on); undone?.(); return true; }});
  }
  // 입은 날: 달력(날짜를 누르면 넣고 뺌, 앞날은 못 누름)과 목록(새 날 먼저)을 함께. 달력은 늘 여섯 줄(monthCells)이라 달을 넘겨도 ‹ › 가 제자리(요청 5186번).
  function wornHtml(worn, today) {
    const month = S.month || monthOf(worn[0] || today), cells = monthCells(month, new Set(worn), today), names = '일월화수목금토';
    const nav = (step, label, off) => `<button type="button" class="icon-btn" data-lw-month="${step}" aria-label="${label}"${off ? ' disabled' : ''}>${step < 0 ? '‹' : '›'}</button>`;
    return `<p class="lw-sec">입은 날</p><div class="lw-cal-head">${nav(-1, '앞 달')}<span class="lw-cal-month">${monthLabel(month)}</span>${nav(1, '다음 달', month >= monthOf(today))}</div>`
      + `<div class="lw-cal" role="group" aria-label="${monthLabel(month)} 입은 날">${cells.slice(0, 7).map(c => `<span class="lw-cal-w" aria-hidden="true">${names[new Date(c.day + 'T00:00:00Z').getUTCDay()]}</span>`).join('')}`
      + cells.map(c => c.inMonth ? `<button type="button" class="row-act lw-cal-d${c.today ? ' ds-today ds-today-sm' : ''}${c.done ? ' ds-day-sel' : ''}" data-lw-day="${c.day}" aria-pressed="${c.done}" aria-label="${esc(dateLabel(c.day, {today}))} 입음"${c.future ? ' disabled' : ''}><span class="ds-day-num${c.today ? ' ds-today-num' : ''}">${+c.day.slice(8)}</span></button>` : '<span></span>').join('') + '</div>'
      + (worn.length ? `<ul class="lw-worn">${worn.map(d => `<li><span>${esc(dateLabel(d, {today}))}</span><button type="button" class="row-act" data-lw-day-off="${d}" aria-label="${esc(dateLabel(d, {today}))} 빼기">빼기</button></li>`).join('')}</ul>` : '');
  }
  function setKind(id, value) {
    const note = noteOf(id), r = root(); if (!note || !r || !value) return;
    const choice = value.startsWith('+') ? {id: null, name: value.slice(1)} : kindChoices(r.id, S.folders).find(k => k.id === value); const want = wantKind.get(id);
    if (!choice || (want ? want.id === choice.id && want.name === choice.name : choice.id === kindFolderOf(note)?.id)) return; // 저장 중이면 마지막으로 고른 종류와 견준다
    const before = note.metadata, at = meta => patchNote(id, n => ({...n, metadata: meta}));
    wantKind.set(id, choice); // 빠르게 두 번 바꾸면 늦게 끝난 앞 저장이 화면을 되돌리지 않게, 마지막으로 고른 종류만 반영
    // 아직 없는 기본 종류는 폴더가 생긴 뒤에 화면을 바꾼다(없는 폴더를 가리키지 않게).
    void quickAct({key: `cloth:${id}:kind`, apply: () => { if (choice.id) at({...before, folder_id: choice.id, folder: choice.name}); }, revert: () => at(before),
      send: () => inLine(id, async () => { if (!wantKind.has(id)) wantKind.set(id, choice); /* [다시 시도] */ let got; try { got = await moveCloth({id}, S.folders, choice, rt); } catch (error) { if (wantKind.get(id) === choice) wantKind.delete(id); throw error; } takeFolders(got.folders); if (wantKind.get(id) === choice) { wantKind.delete(id); patchNote(id, n => ({...n, metadata: {...n.metadata, folder_id: got.kind.id, folder: got.kind.name}})); } return got.saved; })});
  }

  // ---------- 시트에서 가져오기(life-wardrobe-sheet.js) ----------
  // 저장된 옷을 화면 자료에 합친다. 그사이 이 화면에서 고친 이름·아직 안 간 칸·입은 날은 화면 값을 남긴다. 바뀐 것이 있을 때만 한 번 그린다.
  const picsNow = id => { const n = noteOf(id); return n ? PICS.map(k => picMark(n, k)).join() : ''; };
  function takeRows(rows, titles) {
    const before = new Map(rows.map(({row}) => [row.id, picsNow(row.id)]));
    for (const {row, moved} of rows) {
      if (!noteOf(row.id)) { S.notes = [row, ...S.notes]; continue; }
      const meta = row.metadata || {};
      S.notes = S.notes.map(n => n.id !== row.id ? n : {...mergeSaved(n, row, dirty.get(n.id)), title: n.title === titles.get(n.id) ? row.title : n.title,
        metadata: {...(n.metadata || {}), ...(moved && !wantKind.has(n.id) ? {folder_id: meta.folder_id, folder: meta.folder} : {}), wardrobe: {...(n.metadata?.wardrobe || {}), sheet: meta.wardrobe?.sheet, ...(meta.wardrobe?.outfit && !isPending(`outfit:${n.id}`) ? {outfit: meta.wardrobe.outfit} : {})}},
        ...(meta.wardrobe?.outfit && !isPending(`cloth:${n.id}:memo`) ? {raw_text: row.raw_text} : {})});
    }
    if (here() && rows.some(r => r.changed || before.get(r.row.id) !== picsNow(r.row.id))) draw(); // 같은 파일의 내용만 바뀐 것도 다시 그린다(알림은 없음)
  }
  const sheet = createWardrobeSheet({rt, S, root, folderOf, kindFolderOf, propsOf, hidden, inLine, takeFolders, onRows: takeRows, onPlain: rows => { for (const row of rows) merge(row.id, row); if (here()) draw(); }});

  // ---------- 코디(life-wardrobe-outfit.js) ----------
  const outfits = createOutfits({rt, S, list, detail, root, folderOf, kindFolderOf, propsOf, noteOf, hidden, gone: note => !!pastNow(note), inLine, patchNote, merge, takeFolders, picHtml, fillPhotos, openCloth: id => show(id, {from: S.open, stay: true}), setRow,
    wear: (id, on, opts) => toggleWorn(id, todayKey(), opts), remove, redraw: () => { if (here()) draw(); }});

  // 새 옷에 쓴 색이 목록에 없으면 먼저 더한다(옷장이 아직 없으면 옷장부터 만든다).
  async function knowColor(name) { const r = root(), p = r && colorProp(r.id, S.folders); if (r ? p && !colorNamed(p, name) : true) takeFolders((await saveColors(S.folders, {add: [name]}, rt)).folders); }
  const colorNames = () => { const r = root(); return ((r && colorProp(r.id, S.folders)?.options?.map(o => o.name)) || PROP_TEMPLATES.find(t => t.key === 'wardrobe').props.find(p => p.name === COLOR).options.map(o => o[0])); };

  // ---------- 입은 옷 사진 기록과 달력(life-wardrobe-shots.js) ----------
  // 사진에서 찾은 새 옷 하나: [＋ 새 옷]과 같은 길(종류 폴더 안 노트 + 옷 사진)로 넣고 옷 id를 돌려준다. 그사이 다른 사람으로 바뀌었으면 null.
  async function addCloth({name, kind, color, file}) {
    const scope = ownerScope(rt); if (color) await knowColor(color); if (scope !== ownerScope(rt)) return null;
    const got = await writing(() => createCloth(S.folders, {name, kind, values: defs => { const p = propNamed(defs, '색', 'select'), o = color && colorNamed(p, color); return o ? setValue(null, p.id, o.id) : null; }}, rt));
    if (scope !== ownerScope(rt)) return null;
    takeFolders(got.folders); S.notes = [got.note, ...S.notes]; S.fresh = [got.note.id, ...S.fresh]; if (file) setPhoto(got.note.id, file); else if (here()) draw(); return got.note.id;
  }
  const shots = createShots({rt, S, list, root, noteOf, hidden, inLine, patchNote: (id, fn) => { patchNote(id, fn); shots.paint(); }, takeFolders, picHtml, fillPhotos, propsOf, folderOf, setWorn, toggleWorn, remove, dropPhoto, addCloth, colorNames, openOutfit: id => show(id), kit: outfits.kit, redraw: () => { if (here()) draw(); }, here,
    preview: (id, file) => { dropPreview(id); previews.set(id, URL.createObjectURL(file)); }});

  // ---------- 사진 ----------
  let photoFor = null;
  const askPhoto = id => { photoFor = id; filePick.value = ''; filePick.click(); };
  filePick.addEventListener('change', () => { const file = filePick.files?.[0]; if (file && photoFor) setPhoto(photoFor, file); });
  function dropPreview(id) { const url = previews.get(id); if (url) { previews.delete(id); URL.revokeObjectURL(url); } }
  function setPhoto(id, file) {
    if (!noteOf(id)) return;
    if (!isImage(file)) { notify('사진 파일만 넣을 수 있어요', {error: true, record: false}); return; }
    dropPreview(id); const url = URL.createObjectURL(file); previews.set(id, url); draw();
    void inLine(id, async () => {
      const row = await readNoteDoc(id, rt); if (!row) throw new Error('missing');
      const old = firstPhoto(row), sent = await uploadDiaryPhoto(row, await shrinkPhoto(file), {rt, source: file, ownEnd: true, isCurrent: () => S.scope === ownerScope(rt)});
      if (old && sent.added) merge(id, (await detachNoteFile(id, old.drive_file_id, rt, new Date(), {first: sent.added.drive_file_id})).row);
      else merge(id, await readNoteDoc(id, rt));
    }).catch(() => {
      if (previews.get(id) === url) dropPreview(id); if (here()) draw();
      notify('사진을 올리지 못했어요', {error: true, record: false, actions: [{label: '다시 시도', run: ({close}) => { close(); setPhoto(id, file); }}]});
    });
  }

  // 사진 한 장 빼기(옷 사진·그날 사진): 화면부터 빼고, 실패하면 돌려놓는다. 드라이브 원본은 그대로라 [되돌리기]가 된다.
  function dropPhoto(id, fileId) {
    const note = noteOf(id), files = note?.attachments || [], at = files.findIndex(f => f?.drive_file_id === fileId), file = files[at]; if (!file) return;
    const only = f => f?.drive_file_id !== fileId, off = () => patchNote(id, n => ({...n, attachments: (n.attachments || []).filter(only)})), on = () => patchNote(id, n => ({...n, attachments: (n.attachments || []).some(f => !only(f)) ? n.attachments : [...(n.attachments || []).slice(0, at), file, ...(n.attachments || []).slice(at)]}));
    const send = (show, job) => { show(); shots.paint(); return inLine(id, job).then(row => { merge(id, row); return true; }); };
    dropPreview(id); void send(off, async () => (await detachNoteFile(id, fileId, rt)).row).then(() => notify('사진을 뺐어요', {undo: () => send(on, () => putPhotoBack(id, file, at, rt)).catch(() => { off(); shots.paint(); return false; })}),
      () => { if (!noteOf(id)) return; on(); shots.paint(); notify('사진을 빼지 못했어요', {error: true, record: false}); });
  }
  // ---------- 지우기 ----------
  async function remove(ids) {
    const gone = ids.filter(noteOf); if (!gone.length) return;
    const before = S.notes, shot = isShot(noteOf(gone[0])), what = shot ? '입은 옷' : isOutfit(noteOf(gone[0])) ? '코디' : '옷'; pick.stop(); if (gone.includes(S.open)) { S.notes = S.notes.filter(n => !gone.includes(n.id)); shut(); } else { S.notes = S.notes.filter(n => !gone.includes(n.id)); draw(); }
    const result = await writing(() => Promise.all(gone.map(id => lines.get(id))).then(() => trashSubnotes(gone, {rt, text: n => (shot ? `입은 옷 기록${n > 1 ? ` ${n}개` : ''}을 휴지통으로 옮겼어요.`.replace('개을', '개를') : `${what} ${n}벌을 휴지통으로 옮겼어요.`)}))).catch(() => ({status: 'failed', ids: []}));
    const left = gone.filter(id => !result.ids.some(x => x.toLowerCase() === id.toLowerCase()));
    if (result.status !== 'stale') void sheet.dropped(before.filter(n => gone.includes(n.id) && !left.includes(n.id)));
    if (!left.length || result.status === 'stale') return;
    S.notes = putBack(S.notes, before, left); if (here()) draw();
    notify(result.message || `${what === '코디' ? '코디를' : `${what}을`} 삭제하지 못했어요. 다시 시도해 주세요.`, {error: true, record: false});
  }

  // ---------- 메뉴 ----------
  function clothMenu(trigger, id, at = null) {
    const note = noteOf(id); if (!note || hidden(note)) return;
    if (isOutfit(note)) {
      const on = wornDays(note).includes(todayKey());
      openRowMenu(trigger, {key: `cloth:${id}`, label: noteLineTitle(note), at, row: cardEl(id), items: [{id: 'wear', label: on ? '오늘 입음 빼기' : '오늘 입음'}, {id: 'delete', label: '삭제', last: true}], run: act => { if (act === 'wear') wearToday(id); else void remove([id]); }});
      return;
    }
    openRowMenu(trigger, {key: `cloth:${id}`, label: noteLineTitle(note), at, row: cardEl(id), items: [{id: 'photo', label: firstPhoto(note) ? '사진 바꾸기' : '사진 넣기', icon: SB_ICON.upload}, ...(firstPhoto(note) ? [{id: 'unphoto', label: '사진 빼기', icon: SB_ICON.close}] : []), ...(pastNow(note) ? [{id: 'past', label: '사유·날짜 수정', icon: SB_ICON.edit}, {id: 'back', label: '다시 옷장으로', icon: SB_ICON.undo}] : [{id: 'past', label: `${PAST_CLOTH}으로`, icon: SB_ICON.archive}]), {id: 'delete', label: '삭제', last: true}],
      run: act => { if (act === 'photo') askPhoto(id); else if (act === 'unphoto') dropPhoto(id, firstPhoto(note).drive_file_id); else if (act === 'past') openSend([id], trigger); else if (act === 'back') void backToCloset([id]); else void remove([id]); }});
  }
  function screenMenu(trigger) {
    const on = sheet.connected(), asks = sheet.askCount();
    openRowMenu(trigger, {key: 'wardrobe', label: '옷장', items: [...(on ? [{id: 'read', label: '시트 다시 읽기'}] : []), ...(asks ? [{id: 'ask', label: `이을 옷 선택 ${asks}`}] : []), {id: 'connect', label: '시트 연결'}],
      run: act => { if (act === 'read') void sheet.read({manual: true}); else if (act === 'ask') sheet.openAsk(trigger); else sheet.openConnect(trigger); }});
  }

  // ---------- [＋ 새 옷] 판 ----------
  function openNew(trigger) {
    const r = root();
    const kinds = kindChoices(r?.id, S.folders), seen = S.kind && kinds.find(k => k.id === S.kind);
    const F = {file: null, url: '', kind: seen || kinds.find(k => k.name === '상의') || kinds[0], seasons: new Set(), fit: null, sizes: {}, busy: false};
    const html = `<form class="lw-form" data-ls-form><div class="bottom-sheet-head lw-form-head"><b>새 옷</b><button type="button" class="icon-btn" data-ls-close aria-label="닫기">✕</button><button type="submit" class="primary" data-ls-save disabled>저장</button></div>`
      + `<div class="lw-pick"><span class="lw-pick-pic" data-ls-pic>${iconSvg('camera', {size: 28})}</span><span class="lw-pick-acts">${mouseOnly() ? '' : '<button type="button" class="row-act" data-ls-photo="camera">사진 찍기</button>'}<button type="button" class="row-act" data-ls-photo="file">사진 선택</button></span>`
      + '<input type="file" accept="image/*" capture="environment" hidden data-ls-file="camera"><input type="file" accept="image/*" hidden data-ls-file="file"></div>'
      + `<label class="lw-field"><span class="lw-label">이름</span><input type="text" data-ls-name maxlength="200" placeholder="예: 베이지 니트" autocomplete="off" enterkeyhint="done"></label>`
      + `<div class="lw-field"><span class="lw-label">종류</span><span class="lw-value lw-chips" role="group" aria-label="종류">${kinds.map((k, i) => `<button type="button" class="ds-chip" data-ls-kind="${i}" aria-pressed="${k === F.kind}">${esc(k.name)}</button>`).join('')}</span></div>`
      + `<div class="lw-field"><span class="lw-label">색</span><span class="lw-value"><span data-ls-color-at></span></span></div><div data-ls-colors-at></div>`
      + `<div class="lw-field"><span class="lw-label">계절</span><span class="lw-seasons" role="group" aria-label="계절">${SEASONS.map(s => `<button type="button" class="ds-chip" data-ls-season="${s}" aria-pressed="false">${s}</button>`).join('')}</span></div>`
      + `<details class="lw-more-box" data-ls-body><summary>${FIT}·실측</summary><div class="lw-field"><span class="lw-label">${FIT}</span><span class="lw-fits" role="group" aria-label="${FIT}">${FITS.map(f => `<button type="button" class="ds-chip" data-ls-fit="${f}" aria-pressed="false">${f}</button>`).join('')}</span></div><div class="lw-field"><span class="lw-label">실측</span><span class="lw-value lw-sizes" role="group" aria-label="실측" data-ls-sizes></span></div></details><p class="lw-form-say" data-ls-say role="status"></p></form>`;
    const sheet = openBottomSheet({id: 'lifeClothSheet', className: 'lw-sheet', label: '새 옷', html, trigger, dirty: written(), host: document.querySelector('#appView') || document.body, onClick: b => click(b), onClose: () => { if (F.url) URL.revokeObjectURL(F.url); }});
    const p = sheet.panel, q = s => p.querySelector(s), name = q('[data-ls-name]'), save = q('[data-ls-save]');
    const color = colorField({names: colorNames, always: true}); q('[data-ls-color-at]').replaceWith(color.line); q('[data-ls-colors-at]').replaceWith(color.list);
    const ready = () => { save.disabled = F.busy || !name.value.trim(); };
    const press = (attr, on) => { for (const b of p.querySelectorAll(`[${attr}]`)) b.setAttribute('aria-pressed', String(on(b))); };
    // 종류에 맞는 실측 칸(신발·소품 등은 없음). 종류를 바꿔도 적은 값은 남는다.
    const drawSizes = () => {
      const names = measureNames(F.kind?.name); q('[data-ls-body]').hidden = !names.length;
      q('[data-ls-sizes]').innerHTML = names.map(n => `<label class="lw-size"><span>${n}</span><span class="lw-unit"><input type="text" inputmode="decimal" data-ls-size="${n}" value="${esc(F.sizes[n] || '')}" placeholder="—" aria-label="${n}(cm)" autocomplete="off"><em>cm</em></span></label>`).join('');
    };
    drawSizes();
    p.addEventListener('input', e => { const n = e.target.dataset?.lsSize; if (n) F.sizes[n] = e.target.value; });
    const take = file => {
      if (!isImage(file)) { q('[data-ls-say]').textContent = '사진 파일만 넣을 수 있어요.'; return; }
      if (F.url) URL.revokeObjectURL(F.url);
      F.file = file; F.url = URL.createObjectURL(file); q('[data-ls-say]').textContent = '';
      const img = document.createElement('img'); img.alt = '선택한 사진'; img.src = F.url; q('[data-ls-pic]').replaceChildren(img);
    };
    function click(b) {
      if (b.matches('[data-ls-close]')) { void sheet.leave(); return; }
      if (b.dataset.lsPhoto) { const input = q(`[data-ls-file="${b.dataset.lsPhoto}"]`); input.value = ''; input.click(); return; }
      if (b.dataset.lsKind) { F.kind = kinds[+b.dataset.lsKind]; press('data-ls-kind', x => kinds[+x.dataset.lsKind] === F.kind); drawSizes(); return; }
      if (b.dataset.lsFit) { F.fit = F.fit === b.dataset.lsFit ? null : b.dataset.lsFit; press('data-ls-fit', x => x.dataset.lsFit === F.fit); return; }
      if (b.dataset.lsSeason) { const s = b.dataset.lsSeason; if (!F.seasons.delete(s)) F.seasons.add(s); press('data-ls-season', x => F.seasons.has(x.dataset.lsSeason)); }
    }
    for (const input of p.querySelectorAll('[data-ls-file]')) input.addEventListener('change', () => { if (input.files?.[0]) take(input.files[0]); });
    p.addEventListener('dragover', e => { if ([...e.dataTransfer?.types || []].includes('Files')) e.preventDefault(); });
    p.addEventListener('drop', e => { const file = [...e.dataTransfer?.files || []].find(isImage) || e.dataTransfer?.files?.[0]; if (!file) return; e.preventDefault(); e.stopPropagation(); take(file); });
    name.addEventListener('input', ready);
    q('[data-ls-form]').addEventListener('submit', async e => {
      e.preventDefault(); const title = name.value.replace(/\s+/g, ' ').trim(); if (F.busy || !title) return;
      const names = measureNames(F.kind?.name), bad = names.find(n => parseMeasure(F.sizes[n]) === undefined);
      if (bad) { q('[data-ls-say]').textContent = `${bad}은 숫자로 써 주세요.`; q('[data-ls-body]').open = true; q(`[data-ls-size="${bad}"]`).focus(); return; }
      F.busy = true; ready(); q('[data-ls-say]').textContent = '';
      const scope = ownerScope(rt), colored = color.value();
      try {
        if (colored) await knowColor(colored); if (scope !== ownerScope(rt)) return;
        const got = await writing(() => createCloth(S.folders, {name: title, kind: F.kind, values: defs => {
          const hue = propNamed(defs, COLOR, 'select'), option = colored && colorNamed(hue, colored);
          const fit = propNamed(defs, FIT, 'select'), fitOption = names.length && F.fit && (fit?.options || []).find(o => o.name === F.fit);
          const first = [...names.map(n => [propNamed(defs, n, 'number')?.id, parseMeasure(F.sizes[n])]), [fit?.id, fitOption ? fitOption.id : null]].reduce((v, [k, x]) => (k && x != null ? setValue(v, k, x) : v), option ? setValue(null, hue.id, option.id) : null);
          return SEASONS.reduce((v, s) => { const d = propNamed(defs, s, 'check'); return d && F.seasons.has(s) ? setValue(v, d.id, true) : v; }, first);
        }}, rt));
        if (scope !== ownerScope(rt)) return;
        const file = F.file, id = got.note.id;
        takeFolders(got.folders); S.notes = [got.note, ...S.notes]; S.fresh = [id, ...S.fresh]; S.phase = 'ready'; if (S.kind && S.kind !== got.kind.id) S.kind = null;
        // 저장된 옷부터 보이고 판을 닫는다: 판은 뒤로가기 답이 와야 닫힘을 마치는데, 그때까지 넣은 옷이 안 보이지 않게. 주소는 판의 기록 칸이 빠진 뒤에 적는다.
        S.tab = 'cloth'; S.past = false; if (file) setPhoto(id, file); else draw();
        await sheet.close({focus: false}); setPlace();
        cardEl(id)?.querySelector('[data-lw-open]')?.focus({preventScroll: true});
        notify(`옷을 넣었어요 · ${title}`, {record: false, actions: [{label: '열기', run: ({close}) => { close(); show(id); }}]});
      } catch (error) {
        F.busy = false; ready(); q('[data-ls-say]').textContent = error?.plain ? error.message : '저장하지 못했어요. 다시 눌러 주세요.';
        // 폴더까지만 만들어지고 멈췄을 수 있다 — 다시 누를 때 같은 폴더를 또 만들지 않게 폴더 목록을 다시 읽는다.
        const again = await readNoteFolders(rt).catch(() => null); if (again?.ready && scope === ownerScope(rt)) S.folders = again.folders;
      }
    });
    name.focus({preventScroll: true});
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
    if (b.matches('[data-lw-style-retry]')) { styleBad = false; drawList(); return; }
    if (b.dataset.lwTab) { setTab(b.dataset.lwTab); return; }
    if (b.matches('[data-lw-new]')) { openNew(b); return; }
    if (b.matches('[data-lc-new]')) { shots.openNew(b); return; }
    if (outfits.homeClick(b, e)) return;
    if (b.matches('[data-lw-screen]')) { screenMenu(b); return; }
    if (b.matches('[data-lw-look]')) { setLook(detailed() ? 'grid' : 'detail'); return; }
    if (b.dataset.lwCond) { void setCondition(b.closest('[data-lw-card]').dataset.lwCard, b.dataset.lwCond); return; }
    if (b.hasAttribute('data-lw-kind')) { const id = b.dataset.lwKind || null; S.kind = id === S.kind ? null : id; drawList(); return; }
    if (b.matches('[data-lw-pick-close]')) { pick.stop(); drawList(); return; }
    if (b.matches('[data-lw-pick-all]')) { const ids = idsNow(); pick.items = ids.every(id => pick.has(id)) ? new Set() : new Set(ids); drawList(); return; }
    if (b.matches('[data-lw-past-open]')) { openPast(); return; }
    if (b.matches('[data-lw-past-close]')) { closePast(); return; }
    if (b.hasAttribute('data-lw-reason')) { const name = b.dataset.lwReason || null; S.reason = name === S.reason ? null : name; drawList(); return; }
    if (b.matches('[data-lw-pick-past]')) { openSend([...pick.items || []], b); return; }
    if (b.matches('[data-lw-pick-back]')) { void backToCloset([...pick.items || []]); return; }
    if (b.matches('[data-lw-pick-delete]')) { void remove([...pick.items || []]); return; }
    if (b.dataset.lwMore) { clothMenu(b, b.dataset.lwMore); return; }
    if (b.dataset.lwOpen) { if (pick.active || e.ctrlKey || e.metaKey || e.shiftKey) pickTap(b.dataset.lwOpen, e); else show(b.dataset.lwOpen); }
  });
  list.addEventListener('focusout', e => { if (!drawing && e.target.matches?.('[data-lw-memo-in]')) setMemo(e.target.dataset.lwMemoIn, e.target.value); });
  list.addEventListener('contextmenu', e => {
    if (e.target.closest?.('textarea')) return; // 글 칸은 브라우저 붙여 넣기 메뉴 그대로
    const card = e.target.closest?.('[data-lw-card]'); if (!card) return;
    if (e.pointerType === 'touch') { e.preventDefault(); return; }
    const at = appMenuPoint(e, card, {rowOnly: true}); if (!at) return;
    e.preventDefault(); clothMenu(card, card.dataset.lwCard, at);
  });
  // 손가락 꾹 누르기 = 고르기(P4). 움직이면 취소, 뗄 때 따라오는 누름은 삼킨다.
  let hold = null, held = false;
  const dropHold = () => { clearTimeout(hold?.timer); hold = null; };
  list.addEventListener('pointerdown', e => {
    dropHold(); held = false;
    const card = e.pointerType === 'touch' && e.isPrimary && !e.target.closest('[data-lw-more],.lw-set') ? e.target.closest('[data-lw-card]') : null; if (!card || card.hasAttribute('data-lw-locked')) return;
    hold = {x: e.clientX, y: e.clientY, timer: setTimeout(() => { hold = null; held = true; try { navigator.vibrate?.(10); } catch { /* 진동 없음 */ } pick.hold([card.dataset.lwCard]); drawList(); }, LONG_PRESS_MS)};
  });
  window.addEventListener('pointermove', e => { if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > LONG_PRESS_MOVE) dropHold(); }, {passive: true});
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, dropHold);
  window.addEventListener('click', e => { if (!held) return; held = false; if (list.contains(e.target) || !e.target.isConnected) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  bindMarquee(el, {enabled: () => here() && S.phase === 'ready' && S.tab !== 'style' && anyMouse() && !S.open, blank: t => !t.closest('button,input,select,textarea,a,[data-lw-card],[data-menu-sub-tabs]'), items: () => [...list.querySelectorAll('[data-lw-card]:not([data-lw-locked])')], keyOf: x => x.dataset.lwCard,
    live: () => list, anchor: () => list, begin: add => (add ? pick.items || [] : []), onChange: set => { pick.items = set.size ? new Set(set) : null; drawList(); }});
  bindSelectKeys(el, {
    all: () => { const ids = idsNow(); if (!ids.length) return false; pick.items = new Set(ids); drawList(); return true; },
    delete: () => { const at = document.activeElement?.closest?.('[data-lw-card]')?.dataset.lwCard, ids = pick.size ? [...pick.items] : at ? [at] : []; if (!ids.length) return false; void remove(ids); return true; },
  }, {active: e => here() && !detail.contains(e.target)});
  bindEscClear(() => { if (!here()) return false; if (pick.active) { pick.stop(); drawList(); return true; } if (S.open) { shut(); return true; } if (S.past) { closePast(); return true; } return false; });
  // 그림 칸 화살표: 좌우 한 칸, 위아래 한 줄.
  list.addEventListener('keydown', e => {
    const now = e.target.closest?.('[data-lw-open]'); if (!now || e.ctrlKey || e.metaKey || e.altKey) return;
    const cards = [...list.querySelectorAll('[data-lw-open]')], cols = getComputedStyle(list.querySelector('.lw-grid,.lw-rows')).gridTemplateColumns.split(' ').length;
    const step = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols}[e.key]; if (!step) return;
    const next = cards[cards.indexOf(now) + step]; if (next) { e.preventDefault(); next.focus(); }
  });
  attachThumbPhotoMenu(detail); // 옷·입은 모습 사진 꾹 누르기(PC 우클릭) = 공용 사진 메뉴
  detail.addEventListener('click', e => {
    const b = e.target.closest?.('button'), id = S.open; if (!b || !id) return;
    if (outfits.click(b)) return;
    if (b.matches('[data-lw-back]')) shut();
    else if (b.matches('[data-lw-photo-set]')) askPhoto(id);
    else if (b.matches('[data-lw-back-cloth]')) void backToCloset([id]);
    else if (b.matches('[data-lw-wear]')) wearToday(id);
    else if (b.dataset.lwDay || b.dataset.lwDayOff) toggleWorn(id, b.dataset.lwDay || b.dataset.lwDayOff);
    else if (b.dataset.lwMonth) { S.month = shiftMonth(S.month || monthOf(wornDays(noteOf(id))[0] || todayKey()), +b.dataset.lwMonth); drawDetail(); }
    else if (b.dataset.lwMore) clothMenu(b, id);
    else if (b.dataset.lwFit) setProps(id, {[b.dataset.lwFitProp]: noteOf(id)?.props?.[b.dataset.lwFitProp] === b.dataset.lwFit ? null : b.dataset.lwFit});
    else if (b.dataset.lwCheck) setProps(id, {[b.dataset.lwCheck]: noteOf(id)?.props?.[b.dataset.lwCheck] === true ? null : true});
  });
  detail.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.target.matches('input,[data-lw-care]')) { e.preventDefault(); e.target.blur(); } });
  detail.addEventListener('change', e => {
    const t = e.target, id = detail.dataset.lwId, note = noteOf(id); if (!note) return;
    if (t.matches('[data-lw-title]')) { const title = t.value.replace(/\s+/g, ' ').trim(); if (!title) t.value = noteLineTitle(note); else setTitle(id, title); return; }
    if (t.matches('[data-lw-memo]')) { setMemo(id, t.value); return; }
    if (t.matches('[data-lw-kind-set]')) { setKind(id, t.value); return; }
    if (t.matches('[data-lw-row-set]')) { setRow(id, t.value); return; }
    if (t.matches('[data-lw-type-set]')) { setType(id, t.value); return; }
    const prop = propsOf(note).find(p => p.id === t.dataset.lwProp); if (!prop) return;
    const value = prop.type === 'number' ? (prop.unit === 'cm' ? parseMeasure : parsePrice)(t.value) : t.value.trim() || null;
    if (value === undefined) { t.value = priceText(note.props?.[prop.id]); notify('숫자로 써 주세요', {error: true, record: false}); return; }
    if (prop.name === PAST_DAY && value > todayKey()) { t.value = note.props?.[prop.id] || ''; notify('보낸 날을 확인해 주세요', {error: true, record: false}); return; }
    if (prop.type === 'number') t.value = priceText(value);
    setProps(id, {[prop.id]: value}, {stay: true});
  });

  // 옷장을 열어 둔 채 드라이브에서 사진을 바꾸고 돌아옴(요청 4857번). PC는 창을 나란히 두면 가려지지 않으므로 창 초점도 본다.
  const cameBack = () => { if (document.visibilityState !== 'visible' || !here()) return; if (S.open && S.phase === 'ready') freshen(S.open); void sheet.read({back: true}).then(ran => { if (ran && here()) retryPics(); }); };
  document.addEventListener('visibilitychange', cameBack); window.addEventListener('focus', cameBack);
  window.addEventListener('kptu:basket-notes-restored', () => { if (S.phase === 'ready') { if (here()) void load(); else S.phase = 'idle'; } });
  window.addEventListener('kptu:feature-lock-changed', () => { if (here() && S.phase === 'ready') { if (S.open && hidden(noteOf(S.open))) shut(); draw(); } });
  window.addEventListener('kptu:session-changed', () => { reset(''); if (here()) void load(); });
  // 화면을 떠나면 라우터가 이 화면의 겹을 잊는다: 손잡이도 놓아야 다시 와서 연 상세가 제 겹을 얻는다(안 놓으면 ‹가 듣지 않음).
  window.addEventListener('kptu:view-changed', e => { if (e.detail?.view === VIEW || !S.open && !pick.active && !S.past) return; inner.close(); layer.close(); pastLayer.close(); S.open = null; S.from = null; S.past = false; S.reason = null; pick.stop(); drawDetail(); void closeBottomSheet({focus: false}); });
  registerScreenFind('wardrobe', {label: '옷장에서 찾기', active: () => here() && S.tab !== 'style' && lifeListShown(S.open), value: () => S.find, // 폰에서 한 벌을 연 동안(목록이 가려짐)과 [스타일]에서는 칸 없음
    marks: '#wardrobeView .lw-card .lw-t, #wardrobeView .lw-brand, #wardrobeView .lw-rest, #wardrobeView .lw-note',
    apply: (raw, {again} = {}) => { const next = String(raw ?? ''); if (next === S.find && !again) return; S.find = next; drawList(); }});
  return {enter: () => { land(); const loading = load(), seq = S.seq; void loading.then(() => { if (!here()) return; if (S.phase === 'ready') retryPics(); void sheet.read({fresh: S.loaded === seq}); }); }};
}
