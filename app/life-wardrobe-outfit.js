// 생활 › 옷장의 코디(요청 4756번, 설계 docs/design/wardrobe.md 4절·docs/design/wardrobe-outfit.md): 오늘 코디 세 벌(옆으로 넘김)·[바꿔 보기]·[코디로 저장], 내 코디 작은 그림, 코디 한 벌의 그림과 옷 바꾸기.
// 화면 상태(S)와 목록·한 벌 틀은 life-wardrobe.js가 주인이다. 여기는 코디만 그리고, 저장은 화면부터·서버는 뒤에서. 앱 안 AI 없음. 기기 저장 없음(바꿔 보는 중인 모양은 화면 메모리).
// - 세 벌 고르기는 wardrobe-weather-pick.mjs(같은 날·같은 자료면 같은 세 벌), 그림은 life-wardrobe-flat.js(입은 모습, 안 되면 펼친 코디 — [입은 모습] 단추로 바꿔 봄).
// - 펼친 코디는 손으로 옮기고 돌린다(life-wardrobe-hand.js). 자리는 코디 노트에(metadata.wardrobe.lay), 아직 저장하지 않은 오늘 코디는 그 코디의 옷 한 벌 노트에(lays) 서버 저장 — 계산은 wardrobe-lay-model.mjs.
// - 고른 옷의 이름·정보는 줄마다 늘 보이고, 그림의 옷·옷 칸은 이름표(life-wardrobe-tip.js)로 보인다.
// - [바꿔 보기] 줄은 오늘 코디와 저장한 코디가 같은 부품이다: 오늘 코디는 그림만 바뀌고, 저장한 코디는 바로 저장된다.
import {KIND_ICONS, WEAR_ROWS, clothLayer, plyPart, kindIconOf, rowSet, kindNameIn, PAST_CLOTH, accSpot, colorOfItem, propNamed, wardrobeItems, textIn, traitsOf, wornDays, CONDITION, FAVORITE, SEASONS, wardrobeWorn, wardrobeWornView, neckWordOf, outerNeckOf} from './note-wardrobe-model.mjs';
import {sheetFile} from './wardrobe-sheet-model.mjs';
import {PAIRS, SLOT_NAMES, cleanOutfit, entry, kindRows, outfitOf as storedOutfit, sameLook, setSlot, shownSlots, tapCloth} from './wardrobe-outfit-model.mjs';
import {anchorOf, carryLay, cleanLay, layDiff, layFrom, layIn, mergeLay, nextSeed, putLay, sameLay, seedOf, setKey} from './wardrobe-lay-model.mjs';
import {pickLooks, seasonOf} from './wardrobe-weather-pick.mjs';
import {createOutfit, readWeather, saveRegion, saveWorn} from './life-wardrobe-data.js';
import {HALF, LONG, plainFile, plainKeeper, plainNote, plainNotes, sleeveOf, withSleeve} from './wardrobe-plain-model.mjs';
import {PROP_LINES, basicNote, formIn, formsOf, propNote, propNotes, tapProp, withForm} from './wardrobe-prop-model.mjs';
import {createFlats} from './life-wardrobe-flat.js';
import {typeOf, typeSet} from './wardrobe-type-model.mjs';
import {chipsHtml, clearTypes, fitTypes, holdChips, holdType, tapType, typeMark} from './life-wardrobe-types.js';
import {wornSay} from './wardrobe-worn-model.mjs';
import {bindHands, createTurn} from './life-wardrobe-hand.js';
import {createNameTip} from './life-wardrobe-tip.js';
import {saveWardrobeNote} from './life-wardrobe-save.js';
import {readNoteFolders} from './note-folders-data.js';
import {optionOf} from './note-props-model.mjs';
import {noteLineTitle} from './note-tree.mjs';
import {ownerScope, todayKey} from './diary-data.js';
import {seoulDateKey} from './meeting-time.js';
import {quickAct, isPending} from './quick-act.js';
import {writing} from './life-list.mjs';
import {closeBottomSheet, openBottomSheet} from './bottom-sheet.js';
import {openRowMenu, bindRowMenuInput, HOLD_MENU_MS, HOLD_MENU_PX} from './row-menu.js';
import {waitHtml, failHtml} from './wait-state.js';
import {dropUndo, notify, recordUndo} from './small-notice.js';
import {scrollBoxesAt} from './drag-edge-scroll.js';
import {createBackLayer} from './select-mode.js';
import {esc} from './list-edit.mjs';

// - 티셔츠 줄에는 등록한 옷 아래에 [기본 무지티](요청 12/26, 설계 docs/design/wardrobe-tee.md) 색 동그라미 한 줄이 있다. 노트가 아니라 정해진 번호라 seen()이 옷처럼 읽어 주고, 입은 날·메뉴·열기는 없다.
// 지난 옷(gone(옷) = 참, 요청 4851번)은 오늘 코디·바꿔 보기에 나오지 않고, 이미 저장한 코디에 들어 있으면 그대로 두고 '지난 옷'이라고만 적는다.
// {rt, S, list(목록 칸), detail(한 벌 칸), root, folderOf, kindFolderOf, propsOf, noteOf, hidden, inLine, patchNote, merge, takeFolders, openCloth(id), picHtml(옷), fillPhotos(칸), setRow(옷 id, 줄) = 옷의 코디 줄 저장, wear(코디 id, 켬), remove(ids), redraw}
export function createOutfits({rt, S, list, detail, root, folderOf, kindFolderOf, propsOf, noteOf, hidden, gone: isGone, inLine, patchNote, merge, takeFolders, openCloth, picHtml, fillPhotos, setRow, wear, remove, redraw}) {
  const nameOf = note => noteLineTitle(note), seen = id => { const n = noteOf(id); return n ? (hidden(n) ? null : n) : basicNote(id); }, gone = note => !note.plain && isGone(note);
  const infoOf = note => note.plain ? [note.plain.sleeve].filter(Boolean) : [...(gone(note) ? [PAST_CLOTH] : []), ...traitsOf(note, propsOf(note))], live = id => { const n = seen(id); return n && !gone(n) ? n : null; }, fullOf = note => [nameOf(note), ...infoOf(note)].join(' · ');
  // 종류 이름: 옷이 든 폴더와 옷장 바로 아래 종류 폴더의 이름(folderOf는 폴더 id). 종류 아이콘과 코디 줄이 같은 판별(note-wardrobe-model.mjs clothLayer)을 쓴다.
  const kindNameOf = note => note.plain ? note.plain.prop ? SLOT_NAMES[note.plain.slot] : '티셔츠' : kindNameIn(folderOf(note), root()?.id, S.folders);
  const layerOf = note => note.plain && !note.plain.prop ? {row: 'tee', part: 'tee'} : clothLayer(kindNameOf(note), nameOf(note), rowSet(note));
  const partFor = note => plyPart(layerOf(note).part, `${kindNameOf(note)} ${nameOf(note)}`); // 겹치는 차례까지 말하는 갈래(유니폼은 긴팔 위)
  // 입은 그림이 있는 옷장인가, 그 기준 몸이 적힌 옷(기본 무지티만 있는 코디가 쓴다).
  const bodied = () => S.notes.find(n => sheetFile(n, 'wear') && sheetFile(n, 'body') && !hidden(n)) || null;
  let keptFor = null, kept = null; const keeper = () => { if (keptFor !== S.notes) { keptFor = S.notes; kept = plainKeeper(S.notes); } return kept; }; // 넣은 무지티 그림이 적힌 옷(목록이 바뀔 때만 다시 찾는다)
  const flats = createFlats({rt, bodied, plainPic: (plain, which) => plainFile(keeper(), plain, which), shown: () => syncWorn(), about: note => { if (note.plain) return {kind: kindNameOf(note), css: note.plain.css, neck: '', part: layerOf(note).part}; const {part} = layerOf(note); return {kind: kindFolderOf(note)?.name || '', css: colorOfItem(note, folderOf(note), S.folders)?.css || null, neck: (['outer', 'mid'].includes(part) ? outerNeckOf : neckWordOf)(`${nameOf(note)} ${kindNameOf(note)}`), part: partFor(note)}; }});
  const outIn = (slot, ids) => PAIRS.includes(slot) ? [...ids].reverse() : ids; // 겹쳐 입은 두 벌은 바깥 옷부터 말한다
  const wornOf = rows => Object.entries(shownSlots(rows)).flatMap(([slot, ids]) => outIn(slot, ids)).map(seen).filter(Boolean), namesOf = rows => wornOf(rows).map(nameOf);
  // 그림 아래 옷 이름: 앞에 종류 아이콘(요청 4868번).
  const nameHtml = note => `<span><svg class="lo-kind" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${KIND_ICONS[kindIconOf(kindNameOf(note), nameOf(note), rowSet(note))]}"/></svg><span class="lw-t">${esc(nameOf(note))}</span></span>`;
  const flat = (place, rows, lay) => flats.flat(place, rows, seen, namesOf(rows).join(', ') || '빈 코디', wardrobeWorn(root()), lay);
  // 입은 그림이 있는 옷장은 그림 칸을 처음부터 세로로 길게 잡는다(입은 모습과 펼친 코디를 오가도 자리가 안 움직이게).
  const tall = () => list.closest('.lw')?.classList.toggle('has-worn', S.notes.some(n => sheetFile(n, 'wear') && sheetFile(n, 'body')));
  const home = document.createElement('div'); home.className = 'lo-home'; home.dataset.loHome = '';
  // [입은 모습 | 펼쳐 놓기](요청 4868번): 둘 중 하나. 지금 보는 코디로 입은 모습을 못 보면 [입은 모습]을 흐리게 두고 [펼쳐 놓기]가 골라져 있다, 누르면 어느 옷 때문인지 알린다(요청 4756번). 입은 그림이 하나도 없는 옷장에서는 안 보인다(자리는 늘 있음). 고른 방식은 옷장 보기 설정에 서버 저장.
  const wornHtml = '<div class="ds-seg lo-views" role="group" aria-label="코디 그림 보기" data-lo-views data-off><button type="button" class="ds-seg-btn" data-lo-worn aria-pressed="true">입은 모습</button><button type="button" class="ds-seg-btn" data-lo-spread aria-pressed="false">펼쳐 놓기</button></div>';
  // [넣어 입기] [빼서 입기](요청 4862·4872번): 테두리 없는 글자 단추 둘, 고른 쪽만 진하다. 셔츠와 하의가 있는 코디를 입은 모습으로 볼 때만 보인다. 기본은 빼서 입기. 고른 것은 그 코디의 놓은 자리(lay.tuck)에 함께 서버 저장.
  const tuckHtml = '<span class="lo-tucks" role="group" aria-label="셔츠 입는 방식" data-lo-tucks data-off><button type="button" class="row-act" data-lo-tuck="in" aria-label="넣어 입기" aria-pressed="false">넣입</button><button type="button" class="row-act" data-lo-tuck="out" aria-label="빼서 입기" aria-pressed="true">빼입</button></span>';
  const whyNot = place => S.notes.some(n => sheetFile(n, 'wear')) ? wornSay(flats.why(place), id => { const n = seen(id); return n ? nameOf(n) : ''; }, SLOT_NAMES) : '';
  const tapWorn = place => { const says = flats.both(place) ? '' : whyNot(place); if (says) notify(says, {record: false}); else setWorn(true); };
  const tapSpread = place => { if (flats.both(place)) setWorn(false); }; // 입은 모습을 못 보는 코디에서는 이미 펼친 그림이다
  function syncWorn() {
    for (const [box, place] of [[home, `look:${H.at}`], [detail, `board:${S.open}`]]) {
      const b = box.querySelector('[data-lo-worn]'), seg = box.querySelector('[data-lo-views]'), both = flats.both(place), dim = !both && !!whyNot(place); if (!b) continue;
      const on = !dim && wardrobeWorn(root()); seg.toggleAttribute('data-off', !both && !dim); b.setAttribute('aria-disabled', String(dim)); b.setAttribute('aria-pressed', String(on)); seg.querySelector('[data-lo-spread]').setAttribute('aria-pressed', String(!on));
    }
    // [다시 놓기]는 펼친 코디로 보일 때만(자리는 늘 있음).
    for (const [box, place] of [[home, `look:${H.at}`], [detail, `board:${S.open}`]]) box.querySelector('[data-lo-again]')?.toggleAttribute('data-off', pictureOf(place)?.dataset.look !== 'flat');
    for (const [box, place] of [[home, `look:${H.at}`], [detail, `board:${S.open}`]]) { const seg = box.querySelector('[data-lo-tucks]'); if (!seg) continue; const can = flats.shirt(place) && pictureOf(place)?.dataset.look === 'worn', tucked = can && layOf(place).tuck === true; seg.toggleAttribute('data-off', !can); seg.querySelector('[data-lo-tuck="in"]').setAttribute('aria-pressed', String(tucked)); seg.querySelector('[data-lo-tuck="out"]').setAttribute('aria-pressed', String(!tucked)); }
  }
  function setWorn(on) {
    const r = root(); if (!r || wardrobeWorn(r) === on) return; const before = r.table_view, put = view => { S.folders = S.folders.map(f => f.id === r.id ? {...f, table_view: view} : f); redraw(); };
    void quickAct({key: 'wardrobe:worn', apply: () => put(wardrobeWornView(r, on)), revert: () => put(before), send: () => saveWorn(r, on, rt)});
  }
  const items = outfit => { const r = root(); return r ? wardrobeItems({rootId: r.id, folders: S.folders, notes: S.notes, folderOf, outfit, past: false, title: nameOf}).map(x => x.note).filter(n => !hidden(n)) : []; };
  // 옷의 자리(설계 docs/design/wardrobe-layers.md): 겉옷·미드레이어·셔츠·티셔츠·맨투맨·하의·신발·모자·소품. 소품 폴더에 둔 모자도 모자 자리로(clothLayer). spotOf = 소품이 놓이는 몸의 자리(얼굴·목…).
  const slotFor = note => { const s = layerOf(note).row; return s === 'hanger' ? (accSpot(nameOf(note)) === 'head' ? 'hat' : 'acc') : s; }, spotOf = id => { const n = seen(id); return n ? n.plain?.spot || accSpot(nameOf(n)) : 'side'; };
  const topOf = id => { const n = noteOf(id), s = n && slotFor(n); return WEAR_ROWS.includes(s) ? s : null; }, partOf = id => { const n = noteOf(id) || basicNote(id); return n ? partFor(n) : 'tee'; };
  // 읽을 때 맞춘다(저장은 다음에 옷을 바꿀 때 새 형식으로): 옛 위치 자리(안쪽·바깥 상의)와 줄이 바뀐 윗옷·겉옷은 그 옷의 지금 줄로 안 → 밖 차례로, 모자 자리가 생기기 전에 소품으로 넣은 모자 하나는 모자 자리로.
  const outfitOf = (note, top = topOf, part = partOf) => { const rows = kindRows(storedOutfit(note), top, part), i = rows.some(r => r.layer === 'hat') ? -1 : rows.findIndex(r => r.layer === 'acc' && !r.hidden && noteOf(r.note_id) && slotFor(noteOf(r.note_id)) === 'hat'); return i < 0 ? rows : rows.map((r, n) => (n === i ? {...r, layer: 'hat', order: 0} : r)); };
  const seasonsOf = note => { const props = propsOf(note); return SEASONS.filter(s => note.props?.[propNamed(props, s, 'check')?.id] === true); };

  // ---------- 코디 저장 ----------
  // 여러 번 이어 누르면 마지막 모양만 간다. 서버의 코디가 이 화면이 알던 모양이 아니면(다른 기기가 바꿈) 덮지 않고 그 모양을 보인다.
  const base = new Map(), era = new Map();
  // extra = 함께 바꿀 칸(입은 옷 기록의 guess — 요청 5186번). 돌려줌: 저장이 끝난 약속(바뀔 것이 없으면 없음).
  function setOutfit(id, next, extra = null) {
    const note = noteOf(id), before = outfitOf(note), was = note?.metadata?.wardrobe?.lay || null, lay = was && carryLay(cleanLay(was), shownSlots(before), shownSlots(next)), key = `outfit:${id}`, text = JSON.stringify; if (!note || text(next) === text(before)) return;
    const mine = era.get(id) || 0, had = extra && Object.fromEntries(Object.keys(extra).map(k => [k, note.metadata?.wardrobe?.[k] ?? null])), put = (rows, l, more = null) => patchNote(id, n => ({...n, metadata: {...(n.metadata || {}), wardrobe: {...(n.metadata?.wardrobe || {}), outfit: rows, ...(l ? {lay: l} : {}), ...more}}}));
    if (!isPending(key)) base.set(id, [text(before), text(storedOutfit(note))]); // 읽은 모양이나 적힌 모양이 같으면 내가 알던 코디다(그사이 옷의 줄이 바뀌면 읽은 모양만 달라진다)
    return quickAct({key, apply: () => put(next, lay, extra), revert: () => put(before, was, had), send: () => inLine(id, async () => {
      if ((era.get(id) || 0) !== mine) return null;
      let other = null;
      const row = await saveWardrobeNote(id, fresh => { const now = [text(outfitOf(fresh)), text(storedOutfit(fresh))]; other = now.some((t, i) => t === base.get(id)[i] || t === text(next)) ? null : fresh; return other ? null : {wardrobe: {outfit: next, ...(lay ? {lay} : {}), ...extra}}; }, rt);
      if (!row) throw new Error('missing');
      if (other) { era.set(id, mine + 1); put(outfitOf(other), other.metadata?.wardrobe?.lay); notify('다른 기기에서 바꾼 코디예요. 그 모양으로 다시 불러왔어요', {error: true, record: false}); }
      else base.set(id, [text(next), text(next)]);
      merge(id, row); return row;
    })});
  }
  // 새 코디 노트 하나. 폴더가 아직 없을 때 두 번 만들지 않게 한 줄로 세운다. 다른 사람으로 바뀌었으면 null.
  let making = Promise.resolve();
  function make(rows, lay) {
    const scope = ownerScope(rt), job = making.then(async () => {
      if (scope !== ownerScope(rt)) return null;
      const n = Math.max(0, ...items(true).map(x => +(/^코디 (\d{1,5})$/.exec(nameOf(x))?.[1] || 0))) + 1;
      try {
        const got = await writing(() => createOutfit(S.folders, {name: `코디 ${n}`, outfit: rows, lay}, rt)); if (scope !== ownerScope(rt)) return null;
        takeFolders(got.folders); S.notes = [got.note, ...S.notes]; S.fresh = [got.note.id, ...S.fresh]; return got.note;
      } catch (error) {
        // 폴더까지만 만들어지고 멈췄을 수 있다 — 다시 누를 때 '코디' 폴더를 또 만들지 않게 폴더 목록을 다시 읽는다.
        const again = await readNoteFolders(rt).catch(() => null); if (again?.ready && scope === ownerScope(rt)) takeFolders(again.folders);
        throw error;
      }
    });
    making = job.catch(() => {}); return job;
  }

  // ---------- 옷 바꾸는 줄([바꿔 보기]) ----------
  // 자리마다 그 줄 옷만 좌우로 넘긴다(요청 4873번). 줄 머리에는 지금 고른 옷의 이름·정보 — 늘 한 줄이라 어느 옷을 골라도 줄 높이와 간격이 같다. 제철 옷을 앞에 둔다.
  // rows = 저장한 코디의 옷들: 그 안의 지난 옷은 제 줄 맨 앞에 표시를 달고 나온다.
  // [없이] 칸(요청 4873번): 모든 자리 줄 맨 앞에 같은 '없음' 아이콘(동그라미에 사선). 읽기 이름은 '없이'.
  const NONE_ICON = '<svg class="lo-none-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8"/><path d="M6.3 6.3l11.4 11.4"/></svg>';
  // opt(입은 옷 창, 요청 5186번): all 옷이 없는 자리도 보임, first(자리) 맨 앞에 둘 옷 id, lead(자리) [없이] 뒤에 놓을 칸, ask(자리) 아직 골라야 하면 그 말, spot 사진 요소 이름 앞.
  // 유형 칩(life-wardrobe-types.js): 벌 수는 그 줄에 등록한 옷만 센다(지난 옷·기본 무지티·기본 소품은 빼고). 칩이 없는 줄에는 유형 표시도 없다.
  const typeIn = (note, slot) => typeOf(slot, {set: typeSet(note), name: nameOf(note), made: textIn(note, propsOf(note))('재질')});
  function slotsHtml(rows, opt) {
    const all = items(false), now = shownSlots(rows), season = seasonOf(todayKey());
    return Object.keys(SLOT_NAMES).map(slot => {
      const rank = n => { const s = seasonsOf(n); return s.length && !s.includes(season) ? 1 : 0; };
      const mine = all.filter(n => slotFor(n) === slot), chips = chipsHtml(slot, SLOT_NAMES[slot], mine.map(n => typeIn(n, slot)));
      const lead = opt?.first ? opt.first(slot).map(live).filter(Boolean) : [], own = [...new Set([...now[slot].map(seen).filter(n => n && gone(n)), ...lead, ...mine.sort((a, b) => rank(a) - rank(b))])], basic = slot === 'tee' || !!PROP_LINES[slot]; if (!own.length && !opt?.all && !basic) return '';
      const tile = n => `<button type="button" class="row-act lo-pick" data-lo-pick="${esc(n.id)}"${chips && typeMark(typeIn(n, slot))} aria-pressed="false" aria-label="${esc(fullOf(n))}"><span class="lw-pic">${picHtml(n, (opt?.spot || '') + slot)}</span>${gone(n) ? `<span class="lo-gone">${PAST_CLOTH}</span>` : ''}</button>`;
      return `<div class="lo-slot" data-lo-slot="${slot}"><div class="lo-slot-head"><span class="lw-label">${SLOT_NAMES[slot]}</span><span class="lo-now"><span data-lo-now></span></span></div>${chips}${!own.length && !opt?.lead ? '' : `<div class="lo-strip" role="group" aria-label="${SLOT_NAMES[slot]}" data-no-tab-swipe><button type="button" class="row-act lo-pick lo-none" data-lo-pick="" aria-pressed="false" aria-label="없이"><span class="lw-pic">${NONE_ICON}</span></button>${opt?.lead ? opt.lead(slot) : ''}${own.map(tile).join('')}</div>`}${slot === 'tee' ? basicHtml(!own.length && !opt?.lead) : (PROP_LINES[slot] || []).map((line, i) => propHtml(line, !i && !own.length && !opt?.lead)).join('')}</div>`;
    }).join('');
  }
  // 기본 무지티 한 줄: [반팔 긴팔] ● ● ●… 넘치면 이 줄만 옆으로 민다. 등록한 티셔츠가 없으면 이 줄 맨 앞에 [없이]도 둔다(빈 줄을 만들지 않는다).
  // 기본 소품 줄(wardrobe-prop-model.mjs)도 같은 부품이다: [볼캡 비니] ● ● ●…, [둥근 안경 네모 안경] ● ●…, 목도리 ● ● ●…
  const toneRow = (key, label, head, none, notes) => `<div class="lo-strip lo-basic" data-lo-strip="${key}" role="group" aria-label="${label}" data-no-tab-swipe>${head}${none ? `<button type="button" class="row-act lo-tone lo-none" data-lo-pick="" aria-pressed="false" aria-label="없이">${NONE_ICON}</button>` : ''}${notes.map(n => `<button type="button" class="row-act lo-tone" data-lo-tone data-lo-pick="${n.id}" aria-pressed="false" aria-label="${n.plain.name}"><span style="background:${n.plain.css}" aria-hidden="true"></span></button>`).join('')}</div>`;
  const basicHtml = none => toneRow('basic', '기본 무지티', `<span class="lo-tucks" role="group" aria-label="무지티 소매">${[HALF, LONG].map(s => `<button type="button" class="row-act" data-lo-sleeve="${s}" aria-pressed="false">${s}</button>`).join('')}</span>`, none, plainNotes(HALF));
  const propHtml = ({spot, label}, none) => { const kinds = formsOf(spot); return toneRow(spot, label, kinds.length > 1 ? `<span class="lo-tucks" role="group" aria-label="${label} 모양">${kinds.map(k => `<button type="button" class="row-act" data-lo-form="${k.prop}" aria-pressed="false">${k.name}</button>`).join('')}</span>` : `<span class="lo-tucks lo-form">${kinds[0].name}</span>`, none, propNotes(kinds[0].prop)); };
  const forms = new Map(), formOf = (ids, spot) => formIn(ids, spot) || forms.get(spot) || formsOf(spot)[0].prop; // 다음에 고를 기본 소품의 모양(고른 것이 있으면 그것을 따른다). 이 화면에만 있다
  let sleeve = HALF; // 다음에 고를 무지티의 소매(고른 무지티가 있으면 그것을 따른다). 이 화면에만 있다
  // 누른 단추 → 바뀐 코디 줄. 미드레이어와 티셔츠·맨투맨 줄은 갈래가 다르면 겹치고, 같으면 바뀌고, 고른 것을 다시 누르면 빠진다. 소매를 바꾸면 고른 무지티도 그 소매로 바뀐다. 기본 소품의 모양([볼캡 비니] 등)도 같다.
  function tapSlot(rows, b) {
    if (b.dataset.loForm) { const spot = b.closest('.lo-strip').dataset.loStrip, prop = b.dataset.loForm; forms.set(spot, prop); const now = rows.find(r => !r.hidden && propNote(r.note_id)?.plain.spot === spot)?.note_id, next = now && withForm(now, prop); return now && next !== now ? tapProp(rows, slotOf(b), next, spotOf) : rows; }
    if (!b.dataset.loSleeve) { const slot = slotOf(b), id = b.dataset.loPick || null; return PROP_LINES[slot] ? tapProp(rows, slot, id, spotOf) : tapCloth(rows, slot, id, partOf); }
    sleeve = b.dataset.loSleeve; const now = shownSlots(rows).tee.find(plainNote); return now ? setSlot(rows, 'tee', withSleeve(now, sleeve), partOf) : rows;
  }
  // ---------- 옷을 위아래 줄로 끌어 옮기기(요청 5277번, 손짓은 life-wardrobe-drag.js) ----------
  // 저장은 옷 상세의 [코디 줄]과 같은 setRow 하나. 입고 있는 옷이면 새 줄의 옷으로 이어지고, 그 줄에서 겹칠 수 없는 옷은 누른 것과 같은 규칙(setSlot)으로 바뀐다.
  const moves = new Map(); let turn = 0; // 옮긴 옷 id → 옮긴 차례(뒤에 옮긴 옷이 이긴다)
  // 오늘 코디의 줄 → 옷마다 지금 줄로. 되돌리거나 저장에 실패해 줄이 돌아가면 처음 모양이 그대로 나온다.
  function inRows(rows) {
    const next = kindRows(rows, topOf, partOf), ids = rows.filter(r => !r.hidden && next.find(x => x.note_id === r.note_id)?.layer !== r.layer && topOf(r.note_id)).map(r => r.note_id).sort((a, b) => (moves.get(a) || 0) - (moves.get(b) || 0));
    return ids.length ? ids.reduce((list, id) => list.some(r => r.note_id === id) ? setSlot(list, topOf(id), id, partOf) : list, next) : rows;
  }
  function moveTo(slots, id, to) {
    const note = noteOf(id), from = note && slotFor(note); if (!note || from === to) return;
    const open = detail.contains(slots) && noteOf(S.open) ? S.open : null, before = open && outfitOf(noteOf(open)), focused = slots.contains(document.activeElement); let after = null;
    holdType(slots, to, id);
    if (!H.held.has(id)) H.held.set(id, {shape: from, part: partFor(note)}); // 오늘 코디 세 벌은 옮겼다고 새로 뽑지 않는다
    const put = row => { moves.set(id, ++turn); return setRow(id, row); }, sent = put(to), mine = turn;
    if (open) { const now = outfitOf(noteOf(open)), next = now.some(r => r.note_id === id && !r.hidden) ? setSlot(now, to, id, partOf) : now; if (!sameLook(next, now)) { after = next; setOutfit(open, next); } }
    const back = () => { const n = after && noteOf(open); if (n && sameLook(outfitOf(n), after)) setOutfit(open, before); }, name = SLOT_NAMES[to];
    // 놓은 옷이 보이게: 그 줄을 옆으로, 화면은 위아래로 조금.
    const b = slots.querySelector(`[data-lo-slot="${to}"] [data-lo-pick="${id}"]`), strip = b?.closest('.lo-strip');
    if (b) {
      const x = b.offsetLeft, w = b.offsetWidth; if (x < strip.scrollLeft || x + w > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = x - w; slots.loAt.set(stripKey(strip), strip.scrollLeft);
      const view = scrollBoxesAt(slots)[0], r = b.getBoundingClientRect(), by = r.bottom > view.bottom ? r.bottom - view.bottom : r.top < view.top ? r.top - view.top : 0; if (by) view.node.scrollBy(0, by + Math.sign(by) * w / 4);
      if (focused) b.focus({preventScroll: true});
    }
    const {undoId} = notify(`${name}${/(옷|맨투맨)$/.test(name) ? '으로' : '로'} 옮겼어요`, {label: '옷 줄 옮기기', keep: b?.closest('[data-lo-slot]'), undo: () => { const n = noteOf(id); if (!n || slotFor(n) !== to) return {status: 'conflict'}; void put(from); back(); return true; }});
    void sent?.then(got => { const n = noteOf(id); if ((got?.ok === false && !got.superseded) || (moves.get(id) === mine && n && slotFor(n) !== to)) { dropUndo(undoId); back(); } });
  }
  let dragging = null; // 옷 줄이 처음 그려진 뒤에 받는다
  const dragReady = () => { dragging ||= import('./life-wardrobe-drag.js').then(m => m.bindRowDrag({boxes: [home, detail], rows: WEAR_ROWS.map(k => [k, SLOT_NAMES[k]]), start: () => tip.hide(), drop: moveTo,
    item: b => { const note = noteOf(b.dataset.loPick), row = note && slotFor(note); return WEAR_ROWS.includes(row) ? {id: note.id, row, label: nameOf(note)} : null; }}), () => { dragging = null; }); };
  // ---------- 그림 전체 화면(life-wardrobe-full.js) ----------
  // 큰 코디 그림을 누르면 그림만 화면 가득. 옷 이름표·확대·손으로 놓기는 그 안에서만 한다. 안에서 고른 옷을 잡은 손짓은 옷 옮기기·돌리기 몫이고, 고른 옷이 있으면 두 손가락은 확대하지 않는다.
  let full = null, coming = null; // 그림이 처음 그려진 뒤에 받아 둔다
  function fullReady() {
    return coming ||= import('./life-wardrobe-full.js').then(m => {
      full = m.createPicFull({layer: FULL, barHtml: orderHtml, sharp: flats.sharp, rest: () => { if (tip.pinned()) tip.hide(); }, tap: tapPicture, act: b => { if (b.dataset.loOrder) order(+b.dataset.loOrder); },
        taken: e => !!hands?.takes(e) || (e.touches?.length > 1 && !!picked())});
      bindHand(); m.bindSpread(home, '[data-lo-at]', b => { toLook(+b.dataset.loAt); openLook(+b.dataset.loAt, b); }); m.bindSpread(detail, '[data-lo-board]', openBoard); return m;
    }, () => { coming = null; });
  }
  // read() → {rows, lay} 또는 null. 같은 자리의 그림이 아니라 전체 화면 몫의 그림을 따로 그린다(보던 화면의 그림은 그 자리에 그대로).
  const openFull = (place, trigger, read) => void fullReady()?.then(() => full?.open({place, trigger, draw: () => { const now = read(); return now && {el: flat(`shot:full:${place}`, now.rows, now.lay), names: wornOf(now.rows).map(nameHtml).join('')}; }}));
  const openLook = (i, trigger) => openFull(`look:${i}`, trigger, () => H.looks[i] ? {rows: rowsAt(i), lay: lookLay(i)} : null);
  const openBoard = trigger => { const id = S.open; if (trigger?.firstChild) openFull(`board:${id}`, trigger, () => { const note = S.open === id && noteOf(id); return note ? {rows: outfitOf(note), lay: noteLay(note)} : null; }); };
  // 크게 본 그림에서는 옷이 틀 밖까지 걸친다 — 이름표·손잡이는 보이는 틀 안에.
  const inFrame = (el, at) => { const f = el.closest('.is-zoomed')?.getBoundingClientRect(); return f ? {left: Math.max(f.left, at.left), right: Math.min(f.right, at.right), top: Math.max(f.top, at.top), bottom: Math.min(f.bottom, at.bottom)} : at; };
  // 줄 머리: 한 벌이면 이름 · 정보, 겹쳐 입은 두 벌이면 '바깥 + 안', 소품 여럿이면 쉼표.
  const nowHtml = (notes, pair = false) => !notes.length ? '<em>없이</em>' : notes.length > 1 ? notes.map(n => `<span>${esc(nameOf(n) + (gone(n) ? `(${PAST_CLOTH})` : ''))}</span>`).join(pair ? '<i> + </i>' : '<i class="is-comma">, </i>') : `${esc(nameOf(notes[0]))}${infoOf(notes[0]).length ? `<em> · ${esc(infoOf(notes[0]).join(' · '))}</em>` : ''}`;
  // 줄을 자료가 바뀔 때만 다시 만들고, 고른 옷 표시와 이름만 맞춘다. go = 고른 옷이 보이게 줄을 굴린다(넘기거나 처음 열 때).
  // box.loAt = 줄마다 굴린 자리. 굴리는 곳에서 바로 적는다(scroll 알림은 늦게 와서, 그사이 다시 맞추면 처음으로 돌아가 버린다).
  const reach = (strip, b) => { if (!b || !strip.clientWidth) return; const x = b.offsetLeft - strip.offsetLeft; if (x < strip.scrollLeft || x + b.offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = x - b.offsetWidth; };
  let grip = null; // 손가락이 지금 밀고 있는 줄 — 그동안에는 굴리지 않는다
  function syncSlots(box, rows, go = false, opt = null) {
    const html = slotsHtml(rows, opt), fresh = box.loHtml !== html, at = box.loAt ||= new Map();
    if (fresh) {
      const a = box.contains(document.activeElement) ? document.activeElement : null, key = a && `[data-lo-slot="${a.closest('[data-lo-slot]')?.dataset.loSlot}"] ${a.dataset.loChip ? `[data-lo-chip="${a.dataset.loChip}"]` : `[data-lo-pick="${a.dataset.loPick}"]`}`, chipsBack = holdChips(box);
      box.innerHTML = html; box.loHtml = html; chipsBack(); fillPhotos(box); if (key) box.querySelector(key)?.focus({preventScroll: true});
    }
    dragReady(); const now = shownSlots(rows), off = !box.clientWidth, roll = go || box.loGo; box.loGo = off && roll; // 가려진 동안에는 굴리지 못한다 — 보일 때 다시
    for (const line of box.querySelectorAll('[data-lo-slot]')) {
      const slot = line.dataset.loSlot, name = line.querySelector('[data-lo-now]'), ask = opt?.ask?.(slot) || '', worn = outIn(slot, now[slot]).map(seen).filter(Boolean), pair = !ask && worn.length > 1 && PAIRS.includes(slot), says = ask ? `<em class="lc-ask">${esc(ask)}</em>` : nowHtml(worn, pair);
      if (name.loHtml !== says) { name.innerHTML = says; name.loHtml = says; name.classList.toggle('is-pair', !ask && worn.length > 1); }
      const cut = slot === 'tee' ? sleeveOf(now.tee) || sleeve : ''; for (const b of line.querySelectorAll('[data-lo-sleeve]')) b.setAttribute('aria-pressed', String(b.dataset.loSleeve === cut));
      for (const strip of line.querySelectorAll('.lo-strip')) {
        const key = stripKey(strip), form = PROP_LINES[slot]?.some(l => l.spot === key) ? formOf(now[slot], key) : ''; let first = null; for (const b of form ? strip.querySelectorAll('[data-lo-form]') : []) b.setAttribute('aria-pressed', String(b.dataset.loForm === form));
        for (const b of strip.children) { if (!('loPick' in b.dataset)) continue; if ('loTone' in b.dataset) b.dataset.loPick = form ? withForm(b.dataset.loPick, form) : withSleeve(b.dataset.loPick, cut); const id = b.dataset.loPick, on = ask && !id ? false : id ? now[slot].includes(id) : !now[slot].length; b.setAttribute('aria-pressed', String(on)); if (on) first ||= b; }
        if (!strip.dataset.loStrip) fitTypes(box, line);
        if (off) continue;
        if (fresh && at.has(key)) strip.scrollLeft = at.get(key);
        if ((roll || !at.has(key)) && first && strip !== grip) reach(strip, first);
        at.set(key, strip.scrollLeft);
      }
    }
  }
  const tapChip = b => { if (!tip.pinned()) tip.hide(); tapType(b, reach); };
  const slotOf = b => b.closest('[data-lo-slot]')?.dataset.loSlot, stripKey = strip => strip.dataset.loStrip || slotOf(strip); // 굴린 자리의 이름
  const pickMenu = (el, at) => { const note = seen(el.dataset.loPick); if (note) openRowMenu(el, {key: `pick:${slotOf(el)}:${note.id}`, label: nameOf(note), title: nameOf(note), info: infoOf(note).join(' · '), at, row: el, items: [{id: 'cloth', label: '옷 열기'}], run: () => openCloth(note.id)}); };
  for (const box of [list, detail]) bindRowMenuInput(box, {item: '[data-lo-pick]:not([data-lo-pick=""],[data-lo-tone])', open: pickMenu});

  // ---------- 옷 이름표 ----------
  const tip = createNameTip({open: id => { void (full?.place() ? full.close().then(() => closeBottomSheet({focus: false})) : Promise.resolve()).then(() => openCloth(id)); }, changed: e => syncTools(e)});
  const tell = (note, rest) => tip.show({id: note.id, name: nameOf(note), info: infoOf(note), shut: !!note.plain, ...rest});
  // 마우스를 올린 옷: 옷 칸, 내 코디 카드 그림의 옷, 옷 목록의 카드. 없으면 null.
  function under(e) {
    const t = e.target instanceof Element ? e.target : null, b = t?.closest('[data-lo-pick]:not([data-lo-pick=""])'); if (b) return tileOf(b);
    const card = t?.closest('.lw-grid [data-lw-card]'), el = card?.querySelector('.lo-flat'); if (!card) return null;
    const got = el ? flats.hit(el, e.clientX, e.clientY) : t.closest('.lw-open') && {id: card.dataset.lwCard, at: card.querySelector('.lw-pic').getBoundingClientRect()}, note = got && seen(got.id);
    return note && {note, key: `card:${card.dataset.lwCard}:${note.id}`, host: card, at: got.at};
  }
  const tileOf = (b, where = 'down') => { const note = seen(b.dataset.loPick); return note && {note, key: `pick:${slotOf(b)}:${note.id}`, host: b.closest('.lo-slots'), at: b.getBoundingClientRect(), where}; };
  const point = got => { if (!got) { if (!tip.pinned()) tip.hide(); } else if (got.key !== tip.at()) { const {note, ...rest} = got; tell(note, rest); } };
  let hold = null; const letGo = () => { if (!hold) return; clearTimeout(hold.timer); if (hold.on) tip.hide(); hold = null; };
  for (const box of [list, detail]) {
    box.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !e.buttons) point(under(e)); });
    box.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') point(null); });
    box.addEventListener('contextmenu', () => point(null));
    box.addEventListener('focusin', e => { if (e.target.matches('[data-lo-pick]:focus-visible')) point(e.target.dataset.loPick ? tileOf(e.target) : null); });
    box.addEventListener('focusout', e => { if (e.target.matches('[data-lo-pick]')) point(null); });
    // 꾹 누르는 동안 손가락 위에 이름이 보이고, 떼면 이름이 머리에 있는 메뉴가 열린다(row-menu.js).
    box.addEventListener('pointerdown', e => { letGo(); const b = e.pointerType === 'touch' && e.isPrimary && e.target.closest('[data-lo-pick]:not([data-lo-pick=""])'); if (b) { const h = hold = {x: e.clientX, y: e.clientY, on: false, timer: setTimeout(() => { if (hold === h && b.isConnected) { h.on = true; point(tileOf(b, 'up')); } }, HOLD_MENU_MS)}; } });
    box.addEventListener('touchstart', e => { grip = e.target.closest?.('.lo-strip') || null; }, {passive: true});
    for (const t of ['touchend', 'touchcancel']) box.addEventListener(t, () => { grip = null; }, {passive: true});
    box.addEventListener('scroll', e => { const r = e.target; if (r.matches?.('.lo-strip') && r.isConnected && r.clientWidth) { const slots = r.closest('.lo-slots'); slots.loAt?.set(stripKey(r), r.scrollLeft); if (!tip.pinned()) tip.hide(); } }, true);
  }
  window.addEventListener('pointermove', e => { if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) >= HOLD_MENU_PX) letGo(); }, {passive: true});
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, letGo);
  // 전체 화면 그림의 옷을 누름: 그 옷 이름표(누르면 그 옷이 열림).
  function tapPicture(e) { const el = full.flat(), got = el?.dataset.state === 'ready' && flats.hit(el, e.clientX, e.clientY), note = got && seen(got.id); if (note) tell(note, {key: `${full.place()}:${note.id}`, host: full.pic, at: inFrame(el, got.at), pin: true}); }

  // ---------- 펼친 코디를 손으로 놓기 ----------
  // 그림의 자리 이름: 'look:번호' = 오늘 코디, 'board:코디 id' = 코디 한 벌.
  const pictureOf = place => { const [kind, key] = place.split(/:(.*)/s); return kind === 'look' ? home.querySelector(`[data-lo-look="${key}"] .lo-flat`) : kind === 'board' && key === String(S.open) ? detail.querySelector('[data-lo-board] .lo-flat') : null; };
  const noteLay = note => cleanLay(note.metadata?.wardrobe?.lay) || {seed: seedOf(note.id)}, idsIn = rows => Object.values(shownSlots(rows)).flat();
  // 오늘 코디의 자리: 같은 옷의 저장한 코디 → 이 옷 묶음으로 저장해 둔 자리 → 바꿔 보는 중에 이어 온 자리 → 처음 고른 옷에서 정해지는 씨앗.
  const lookLay = i => { const rows = rowsAt(i), saved = savedLike(rows), ids = idsIn(rows); return saved ? noteLay(saved) : layIn(noteOf(anchorOf(ids))?.metadata?.wardrobe, ids) || H.lay.get(i) || {seed: seedOf(textOf(H.looks[i]?.rows || []))}; };
  // 자리를 적는 노트. at = {id}(코디 한 벌) 또는 {rows}(오늘 코디 — 그사이 코디로 저장했으면 그 코디).
  const keeperOf = at => { const saved = at.id ? noteOf(at.id) : savedLike(at.rows), ids = at.id ? [] : idsIn(at.rows), note = saved || noteOf(anchorOf(ids)), was = note?.metadata?.wardrobe || {}; return note && {note, saved, ids, lay: saved ? was.lay || null : layIn(was, ids)}; };
  // 서버에 아직 들어가지 않은 내 바뀜(자리표 열쇠 → layDiff 모양). 저장할 때 서버의 지금 자리표에 이것만 합친다(요청 4842번: 두 기기에서 서로 다른 옷을 옮겨도 둘 다 남는다).
  const dirts = new Map();
  // only = 이번에 바꾼 것만 아는 곳이 알려 준다({ids: [옮긴 옷]} 또는 {z: true}). 없으면 앞 모양과 견준다.
  function putLayAt(at, lay, only = null) {
    const k = keeperOf(at); if (!k) return null; const {saved, ids, lay: before} = k, id = k.note.id, part = (w, l) => (saved ? {lay: l} : {lays: putLay(w, ids, l)}), key = `lay:${id}:${saved ? '' : setKey(ids)}`;
    const put = l => patchNote(id, n => ({...n, metadata: {...(n.metadata || {}), wardrobe: {...(n.metadata?.wardrobe || {}), ...part(n.metadata?.wardrobe, l)}}}));
    const d = {seed: false, tuck: false, z: false, ids: [], ...(only || layDiff(before, lay))}, was = isPending(key) ? dirts.get(key) : null;
    dirts.set(key, was && !d.seed ? {seed: was.seed, tuck: was.tuck || d.tuck, z: was.z || d.z, ids: [...new Set([...was.ids, ...d.ids])]} : d);
    return quickAct({key, apply: () => put(lay), revert: () => put(before), send: ({latest} = {}) => inLine(id, async () => {
      const dirt = dirts.get(key), theirs = fresh => (saved ? fresh.metadata?.wardrobe?.lay : layIn(fresh.metadata?.wardrobe, ids));
      const row = await saveWardrobeNote(id, fresh => ({wardrobe: part(fresh.metadata?.wardrobe, lay && mergeLay(lay, theirs(fresh), dirt))}), rt); if (!row) throw new Error('missing'); merge(id, row, latest?.() === false ? ['lay', 'lays'] : []);
      if (latest?.() !== false && !sameLay(theirs(row), lay)) redraw(); // 다른 기기에서 옮긴 옷이 섞여 왔으면 그 모양으로 다시 그린다
      return row;
    })});
  }
  // 놓기를 바꾸고 되돌리기 기록에 올린다(Ctrl+Z). say가 있으면 [되돌리기]가 붙은 알림도. 그사이 다른 곳에서 바뀌었으면 되돌리지 않는다.
  function setLay(place, next, label, say = '', tuck = layOf(place).tuck === true, only = null) {
    const lay = cleanLay({...next, tuck}); // 옷을 옮기거나 다시 놓아도 넣어 입기는 그대로
    const at = place.startsWith('look:') ? {rows: rowsAt(+place.slice(5))} : {id: S.open}, before = layOf(place), sent = putLayAt(at, lay, only); if (!sent) return;
    const go = (from, to) => () => { if (!sameLay(keeperOf(at)?.lay, from)) return {status: 'conflict'}; void putLayAt(at, to); const p = picked(); if (p) pickIn(p.el, p.row.id); return true; }, back = {label, undo: go(lay, before), redo: go(before, lay)};
    const undoId = say ? notify(say, back).undoId : recordUndo(back); void sent.then(got => { if (got?.ok === false) dropUndo(undoId); });
  }
  const layOf = place => (place.startsWith('look:') ? lookLay(+place.slice(5)) : noteLay(noteOf(S.open)));
  // 손을 뗀 뒤: 지금 놓인 모양을 저장한다.
  function keepLay(el, id) { const place = full.place(), a = el.loFrom, b = el.loRows.find(p => p.id === id), turned = Math.abs(a.r - b.r) > .1; if (!turned && a.x === b.x && a.y === b.y) return; setLay(place, layFrom(layOf(place).seed, el.loRows), turned ? '옷 돌리기' : '옷 옮기기', turned ? '옷을 돌렸어요' : '옷을 옮겼어요', undefined, {ids: [id]}); }
  function again(place) { if (pictureOf(place)?.dataset.look !== 'flat') return; tip.hide(); const was = layOf(place); setLay(place, {seed: nextSeed(was.seed)}, '다시 놓기', was.at ? '옷을 다시 놓았어요' : ''); }
  function setTuck(place, on) { const was = layOf(place); if (!flats.shirt(place) || pictureOf(place)?.dataset.look !== 'worn' || (was.tuck === true) === on) return; tip.hide(); setLay(place, was, on ? '넣어 입기' : '빼서 입기', '', on); }
  // 고른 옷(전체 화면에서 이름표가 떠 있는 펼친 코디의 옷)과 그 그림.
  function picked() { const m = tip.pinned() && /^((?:look|board):[^:]+):(.+)$/.exec(tip.at()), el = m && m[1] === full?.place() ? full.flat() : null, row = el?.dataset.look === 'flat' && el.loRows?.find(r => r.id === m[2]); return row ? {el, row} : null; }
  const point2 = (el, {x, y}) => { const r = el.querySelector('.lo-laid').getBoundingClientRect(), k = r.width / 100; return {x: r.left + x * k, y: r.top + y * k, k}; };
  const halfOf = p => { const a = p.r * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); return [(p.w * c + p.h * s) / 2, (p.h * c + p.w * s) / 2]; };
  function pickIn(el, id) { const row = el.loRows.find(r => r.id === id), note = seen(id), c = row && point2(el, row); if (!note || !row) return; const [w, h] = halfOf(row); tell(note, {key: `${full.place()}:${id}`, host: full.pic, at: inFrame(el, {left: c.x - w * c.k, right: c.x + w * c.k, top: c.y - h * c.k, bottom: c.y + h * c.k}), pin: true, force: true}); }
  let byMouse = false, turned = null;
  const turnBy = createTurn({center: () => point2(turned.el, turned.row), angle: () => turned.row.r, set: r => { flats.set(turned.el, turned.row.id, {...turned.row, r}); putTurn(); }, start: () => { const p = picked(); if (p) turned = p; turned.el.loHeld = true; turned.el.loFrom = {...turned.row}; }, done: () => { const {el, row} = turned; el.loHeld = false; keepLay(el, row.id); pickIn(el, row.id); }});
  function putTurn() { const {el, row} = turned, a = row.r * Math.PI / 180, d = row.h / 2 + 4, c = point2(el, {x: Math.max(5, Math.min(95, row.x + Math.sin(a) * d)), y: Math.max(5, Math.min(113, row.y - Math.cos(a) * d))}), host = full.pic.getBoundingClientRect(), f = inFrame(el, {left: c.x, right: c.x, top: c.y, bottom: c.y}); turnBy.style.cssText = `left:${(c.x < f.left ? f.left : f.right) - host.left}px;top:${(c.y < f.top ? f.top : f.bottom) - host.top}px`; turnBy.setAttribute('aria-valuenow', String(Math.round(row.r))); }
  const mark = (el, id) => { for (const g of full?.pic.querySelectorAll('.lo-laid > .lo-g') || []) g.classList.toggle('is-chosen', !!el?.contains(g) && g.dataset.loG === id); };
  // 고른 옷 = 뒤로가기 한 겹. 이 화면 안을 눌러 풀리면 곧바로 닫고, 창을 여는 단추나 이 화면 밖을 눌렀으면 그 누름이 끝난 뒤
  // 우리 칸이 맨 위일 때만 닫는다(위에 막 열린 창의 기록 칸을 빼지 않게 — 그 창이 닫힌 뒤 다시 본다).
  const LAYER = 'wardrobe-outfit-pick', FULL = 'wardrobe-outfit-full', back = createBackLayer(LAYER, {onBack: () => tip.hide()}), entryKey = () => window.navigation?.currentEntry?.key; let mineKey = null, later = 0;
  const onTop = () => history.state?.kptuLayers?.at(-1) === LAYER && (!mineKey || mineKey === entryKey());
  const leave = () => { if (!picked() && back.isOpen && onTop()) back.close(); };
  // 전체 화면을 보거나 옷을 고른 채 새로고침하면 화면은 닫히는데 기록에는 그 칸이 남아 첫 뒤로가기가 헛돈다(요청 4842번). 화면을 처음 그릴 때 한 번, 남은 칸을 이어받아 바로 돌려준다(edit-back.js adopt와 같은 길).
  let leftSeen = false;
  function dropLeft() { if (leftSeen) return; leftSeen = true; if (back.isOpen || full?.place()) return; const left = (history.state?.kptuLayers || []).slice(-2).filter(x => x === LAYER || x === FULL); for (const l of left.map(name => window.KPTURouter?.layer?.open(name, {adoptOnly: true, close: () => true}))) void l?.close(); }
  function syncBack(on, e) {
    clearTimeout(later); if (on) { if (!back.isOpen) { mineKey = null; back.open(); } later = setTimeout(() => { if (!mineKey && onTop()) mineKey = entryKey(); }); return; }
    if (!back.isOpen) { back.close(); return; }
    if (e?.target instanceof Element && (e.target.closest('[data-lw-new],[data-lo-region]') || !(list.parentElement.contains(e.target) || full?.box.contains(e.target)))) later = setTimeout(leave); else back.close();
  }
  window.addEventListener('popstate', () => { if (back.isOpen && !picked()) { clearTimeout(later); later = setTimeout(leave); } });
  window.addEventListener('kptu:view-changed', () => { if (tip.pinned()) tip.hide(); else if (back.isOpen) back.close(); });
  // 고른 옷에 딸린 것: 테두리, 뒤로가기 한 겹, [앞으로]·[뒤로]와 마우스의 돌리기 손잡이.
  function syncTools(e = null) {
    const p = picked(); mark(p?.el, p?.row.id); syncBack(!!p, e); full?.bar.classList.toggle('is-picked', !!p);
    if (p && byMouse) { turned = p; if (turnBy.parentNode !== full.pic) full.pic.append(turnBy); putTurn(); } else turnBy.remove();
  }
  // [앞으로]·[뒤로]: 겹쳐 있는 바로 위(아래) 옷과 차례를 바꾼다. 겹친 옷이 없으면 맨 위(맨 아래)로.
  function order(step) {
    const p = picked(); if (!p) return; const {el, row} = p, rows = [...el.loRows], i = rows.indexOf(row), [w, h] = halfOf(row), meets = o => { const [a, b] = halfOf(o); return Math.abs(o.x - row.x) < a + w && Math.abs(o.y - row.y) < b + h; };
    let to = i + step; while (rows[to] && !meets(rows[to])) to += step; rows.splice(i, 1); rows.splice(Math.max(0, Math.min(rows.length, to)), 0, row);
    if (rows.every((r, n) => r === el.loRows[n])) return; setLay(full.place(), layFrom(layOf(full.place()).seed, rows), step > 0 ? '앞으로' : '뒤로', '', undefined, {z: true}); pickIn(el, row.id);
  }
  let hands = null;
  function bindHand() {
    const box = full.pic; box.addEventListener('pointerdown', e => { if (!e.target.closest?.('.lo-turn')) byMouse = e.pointerType !== 'touch'; }, true);
    hands = bindHands({box, hit: (el, x, y) => flats.hit(el, x, y, false), near: flats.near, set: flats.set, chosen: el => { const p = picked(); return p?.el === el ? p.row : null; },
      // 손가락은 고른 옷의 이름표 위에서 시작해도 그 옷을 잡는다(이름표가 작은 옷을 덮기도 한다). [스타일] 제안의 그림은 옮기지 않는다.
      target: (t, touch) => { const el = full.flat(); return el && /^(look|board):/.test(full.place()) && t instanceof Element && box.contains(t) && !t.closest(touch ? '.lo-turn' : '.lo-turn,.lo-tip') && el.dataset.look === 'flat' && el.dataset.state === 'ready' ? el : null; },
      start: (el, id) => { tip.mute(); turnBy.remove(); mark(el, id); el.loFrom = {...el.loRows.find(p => p.id === id)}; }, done: (el, id, moved) => { if (!moved) return; keepLay(el, id); pickIn(el, id); }});
  }
  const orderHtml = '<span class="lo-order"><button type="button" class="row-act" data-lo-order="1" data-lo-keep>앞으로</button><button type="button" class="row-act" data-lo-order="-1" data-lo-keep>뒤로</button></span>', againHtml = '<button type="button" class="row-act" data-lo-again data-off>다시 놓기</button>';

  // ---------- 오늘 날씨 한 줄과 지역 ----------
  // sky = null이면 아직 모름(그동안 [코디]는 불러오는 중 — 계절로 그렸다가 날씨로 바꾸지 않는다). 하루 한 번 읽고, 못 받았으면 다음에 열 때 다시.
  let sky = null, skyTurn = 0;
  const skyFor = () => `${ownerScope(rt)}:${todayKey()}`;
  async function readSky() {
    const key = skyFor(), turn = ++skyTurn; if (sky?.key === key && (sky.day || !sky.region)) return false;
    if (sky?.key !== key) sky = null; // 오늘 이미 그린 것(날씨를 못 받은 날)은 다시 묻는 동안 그대로 둔다
    const got = await Promise.race([readWeather(todayKey(), rt), new Promise(done => setTimeout(() => done(null), 4000))]).catch(() => null);
    if (turn !== skyTurn || key !== skyFor()) return false;
    sky = {able: false, region: null, day: null, ...got, key}; return true;
  }
  const place2 = region => String(region || '').split(' ').at(-1), deg = v => `${String(Math.round(v)).replace('-', '−')}°`;
  function dayHtml(today) {
    const [, m, d] = today.split('-'), week = '일월화수목금토'[new Date(`${today}T00:00:00Z`).getUTCDay()], w = sky?.day, name = esc(place2(sky?.region));
    const wet = w && (w.wet || (w.pop >= 30 ? '비' : '')), text = w ? [week, name, wet ? `${w.wet === '비눈' ? '비·눈' : wet}${w.pop ? ` ${Math.round(w.pop)}%` : ''}` : esc(w.sky || ''), `아침 ${deg(w.tmin)} 낮 ${deg(w.tmax)}`].filter(Boolean).join(' · ') : `${+m}월 ${+d}일 ${week} · ${seasonOf(today)}${name ? ` · ${name}` : ''}`;
    return sky?.region ? `<button type="button" class="row-act" data-lo-sky aria-haspopup="true" aria-expanded="false">${text}</button>` : `<span>${text}</span>${sky?.able ? '<button type="button" class="row-act" data-lo-region>지역 정하기</button>' : ''}`;
  }
  const skyMenu = b => openRowMenu(b, {key: 'wardrobe-sky', label: place2(sky.region), items: [{id: 'region', label: '지역 바꾸기'}, ...(sky.day ? [{id: 'from', label: `날씨 자료: ${sky.day.source === 'kma' ? '기상청' : 'Open-Meteo'}`}] : [])],
    run: act => { if (act === 'region') openRegion(b); else window.open(sky.day.source === 'kma' ? 'https://www.weather.go.kr/' : 'https://open-meteo.com/', '_blank', 'noopener'); }});
  // 지역 판: 시·도 → 시·군·구. 누르면 저장하고 닫는다.
  function openRegion(trigger) {
    const F = {rows: null, sido: String(sky?.region || '').split(' ')[1] || '서울', busy: false};
    const html = '<div class="lw-form"><div class="bottom-sheet-head lw-form-head"><b>날씨 지역</b><button type="button" class="icon-btn" data-lr-close aria-label="닫기">✕</button></div><div class="lw-chips" role="group" aria-label="시·도" data-lr-sido></div><div class="lw-src lo-regions" role="group" aria-label="시·군·구" data-lr-list></div><p class="lw-form-say" data-lr-say role="status"></p></div>';
    const panel = openBottomSheet({id: 'lifeRegionSheet', className: 'lw-sheet', label: '날씨 지역', html, trigger, host: document.querySelector('#appView') || document.body, onClick: b => void tap(b)}), p = panel.panel, q = s => p.querySelector(s);
    function fill() {
      const box = q('[data-lr-sido]'), x = box.scrollLeft; box.innerHTML = F.rows.map(r => `<button type="button" class="ds-chip" data-lr-pick-sido="${r.sido}" aria-pressed="${r.sido === F.sido}">${r.sido}</button>`).join(''); box.scrollLeft = x;
      q('[data-lr-list]').innerHTML = F.rows.find(r => r.sido === F.sido).list.map(r => `<button type="button" class="row-act" data-lr-pick="${r.value}" aria-pressed="${r.value === sky?.region}">${r.name}</button>`).join('');
    }
    async function rows() {
      q('[data-lr-list]').innerHTML = waitHtml({rows: 3});
      try { F.rows = (await import('./weather-regions.mjs')).REGIONS; if (!p.isConnected) return; if (!F.rows.some(r => r.sido === F.sido)) F.sido = '서울'; fill(); q('[data-lr-sido] [aria-pressed="true"]')?.scrollIntoView({block: 'nearest', inline: 'center'}); }
      catch { if (p.isConnected) q('[data-lr-list]').innerHTML = failHtml({retry: 'data-lr-again'}); }
    }
    async function tap(b) {
      const d = b.dataset;
      if ('lrClose' in d) { void panel.close(); return; }
      if ('lrAgain' in d) { void rows(); return; }
      if (d.lrPickSido) { F.sido = d.lrPickSido; fill(); q(`[data-lr-pick-sido="${F.sido}"]`).focus({preventScroll: true}); q('[data-lr-list]').scrollTop = 0; return; }
      if (!d.lrPick || F.busy) return;
      const r = root(), scope = ownerScope(rt); F.busy = true; q('[data-lr-say]').textContent = '';
      for (const x of p.querySelectorAll('[data-lr-pick]')) x.setAttribute('aria-pressed', String(x === b));
      try {
        const view = await saveRegion(r, d.lrPick, rt); if (scope !== ownerScope(rt)) return;
        S.folders = S.folders.map(f => f.id === r.id ? {...f, table_view: view} : f);
        sky = null; H.mine.clear(); H.at = 0; await panel.close({focus: false}); redraw(); await readSky(); redraw(); home.querySelector('[data-lo-sky]')?.focus({preventScroll: true});
      } catch { F.busy = false; fill(); q('[data-lr-say]').textContent = '지역을 저장하지 못했어요. 다시 눌러 주세요.'; }
    }
    void rows();
  }

  // ---------- 오늘 코디 세 벌 ----------
  // H.looks = 오늘 고른 세 벌, H.mine = 바꿔 본 모양(번호 → 줄), H.held = 줄을 옮긴 옷의 처음 줄(그날 세 벌을 고를 때 쓴 줄 — 옮겼다고 추천이 바뀌지 않게, [다시 선택]하면 지금 줄로). 날이 바뀌면 처음부터.
  const H = {day: '', sig: '', shuffle: 0, looks: [], mine: new Map(), lay: new Map(), held: new Map(), at: 0}, sending = new Map(), auto = new Map(); // 보내는 중인 모양 → 'save'|'wear' / [오늘 입음]이 만든 코디 → 만들 때 모양
  const textOf = rows => Object.values(shownSlots(rows)).flat().sort().join();
  function looks() {
    const today = todayKey(); if (H.day !== today) { H.day = today; H.sig = ''; H.shuffle = 0; H.avoid = []; H.mine.clear(); H.lay.clear(); H.held.clear(); H.at = 0; }
    const shapeAt = n => H.held.get(n.id)?.shape || slotFor(n), topAt = id => { const s = H.held.get(id)?.shape; return s || topOf(id); }, partAt = id => H.held.get(id)?.part || partOf(id);
    const clothes = items(false).map(n => {
      const props = propsOf(n), text = name => { const p = propNamed(props, name), v = p && n.props?.[p.id]; return (p?.type === 'select' ? optionOf(p, v)?.name : typeof v === 'string' ? v : '') || ''; };
      return {id: n.id, name: nameOf(n), shape: shapeAt(n), part: partAt(n.id), seasons: seasonsOf(n), color: colorOfItem(n, folderOf(n), S.folders)?.name || '', thick: text('두께'), text: `${text('재질')} ${text('특이사항')}${shapeAt(n) === 'tee' && /반팔|반소매/.test(kindNameOf(n)) ? ' 반팔' : ''}`.trim(), broken: text(CONDITION) === '수선 필요', favorite: n.props?.[propNamed(props, FAVORITE, 'check')?.id] === true, worn: wornDays(n).filter(d => d < today)};
    }).sort((a, b) => (a.id < b.id ? -1 : 1));
    const saved = items(true).map(n => ({name: nameOf(n), rows: outfitOf(n, topAt, partAt), made: n.created_at ? seoulDateKey(new Date(n.created_at)) : ''})).filter(s => s.made < today), w = sky?.day, weather = w ? {tmin: w.tmin, tmax: w.tmax, feel: w.feel, pop: w.pop, rain: w.rain, wind: w.wind, wet: w.wet} : null, sig = JSON.stringify([clothes, saved, weather, H.shuffle]);
    if (sig !== H.sig) { H.sig = sig; H.looks = pickLooks({clothes, saved, today, weather, plain: true, shuffle: H.shuffle, avoid: H.avoid || []}); for (const [i, rows] of H.mine) if (i >= H.looks.length || rows.some(r => !live(r.note_id))) H.mine.delete(i); for (const i of H.lay.keys()) if (!H.mine.has(i)) H.lay.delete(i); H.at = Math.min(H.at, Math.max(0, H.looks.length - 1)); }
    return H.looks;
  }
  const rowsAt = i => inRows(H.mine.get(i) || H.looks[i]?.rows || []);
  const savedLike = rows => items(true).find(n => sameLook(outfitOf(n), rows)) || null;
  const homeHtml = n => `<div class="lo-dayrow"><div class="lo-day" data-lo-day></div><button type="button" class="row-act lo-shuffle" data-lo-shuffle>↻ 다시 선택</button></div><div class="lo-rail" data-lo-rail role="group" aria-label="오늘 코디 ${n}벌" data-no-tab-swipe>${Array.from({length: n}, (_, i) => `<div class="lo-look" data-lo-look="${i}"><button type="button" class="row-act lo-look-pic" data-lo-at="${i}"></button><div class="lo-look-name"></div><div class="lo-look-txt"><span class="lo-why"></span><button type="button" class="row-act" data-lo-wear="${i}"></button></div></div>`).join('')}</div>`
    + `<div class="lo-dots" aria-hidden="true">${n > 1 ? '<i></i>'.repeat(n) : ''}</div><div class="lo-swap-head">${wornHtml}<span class="lo-swap-alt">${tuckHtml}${againHtml}</span><button type="button" class="row-act" data-lo-save></button></div><div class="lo-slots" data-lo-slots></div><div data-lc-place></div><p class="lw-sec lo-mine">내 코디</p>`;
  // 값만 맞춘다(틀은 세 벌 수가 바뀔 때만 다시 만든다).
  function syncHome(go = false) {
    const list3 = looks(), n = list3.length, today = todayKey();
    if (home.dataset.loHome !== String(n)) { home.dataset.loHome = String(n); home.innerHTML = homeHtml(n); go = true; }
    const line = home.querySelector('[data-lo-day]'), says = dayHtml(today); if (line.loHtml !== says) { line.innerHTML = says; line.loHtml = says; }
    for (const el of home.querySelectorAll('[data-lo-look]')) {
      const i = +el.dataset.loLook, rows = rowsAt(i), pic = el.firstElementChild, wearing = sending.get(textOf(rows)) === 'wear' || !!savedLike(rows) && wornDays(savedLike(rows)).includes(today), b = el.querySelector('[data-lo-wear]'), img = flat(`look:${i}`, rows, lookLay(i));
      if (pic.firstChild !== img) pic.replaceChildren(img);
      pic.setAttribute('aria-label', `오늘 코디 ${i + 1}: ${namesOf(rows).join(', ')}`); pic.setAttribute('aria-pressed', String(i === H.at)); el.classList.toggle('is-on', i === H.at);
      el.querySelector('.lo-look-name').innerHTML = wornOf(rows).map(nameHtml).join(''); el.querySelector('.lo-why').textContent = H.mine.has(i) ? '내가 바꾼 코디' : list3[i].why;
      b.textContent = wearing ? '오늘 입음 ✓' : '오늘 입음'; b.setAttribute('aria-pressed', String(wearing));
    }
    home.querySelectorAll('.lo-dots i').forEach((x, i) => x.classList.toggle('is-on', i === H.at));
    const rows = rowsAt(H.at), save = home.querySelector('[data-lo-save]'), has = sending.has(textOf(rows)) || !!savedLike(rows); save.textContent = has ? '저장됨' : '코디로 저장'; save.disabled = has; syncWorn();
    const slots = home.querySelector('[data-lo-slots]'); slots.loWho = `${H.day}:${H.shuffle}:${H.at}`; syncSlots(slots, rows, go); void fullReady(); full?.paint();
  }
  // 목록 틀 안에 놓은 뒤 부른다. 떼었다 붙이면 굴린 자리가 처음으로 가므로 되돌린다.
  const held = () => { follow(); return home.contains(document.activeElement) ? document.activeElement : null; }; // 떼기 전에 보던 벌부터 맞춘다
  function place(slot, focus) {
    dropLeft(); tall(); if (!looks().length) { slot.remove(); return; }
    slot.replaceWith(home); syncHome(home.dataset.loHome === ''); settle(true); focus?.focus?.({preventScroll: true});
  }
  // 다른 화면·[옷]으로 가면 거르던 유형은 전체로. 여기서 연 옷을 보고 돌아올 때는 그대로(가려질 때 S.open이 있다).
  const allTypes = () => { const box = home.querySelector('[data-lo-slots]'); if (box) clearTypes(box); };
  window.addEventListener('kptu:view-changed', e => { if (e.detail?.view !== 'wardrobe') allTypes(); });
  let away = false; // 화면에서 가려졌었나
  // again = 떼었다 붙였다. 그 밖에는 폭이 바뀌었거나 가려졌다 나온 때만 벌 자리를 맞춘다 — 높이만 바뀔 때도 맞추면 손가락으로 넘기던 벌이 되돌아간다.
  function settle(again = false) {
    if (!home.isConnected || !home.offsetWidth) { if (!away && !S.open) allTypes(); away = true;
      // 다른 화면·[옷]에 다녀오면 다시 고른 옷이 보이게 맞춘다. 여기서 연 옷·코디를 보고 돌아올 때는 밀어 둔 자리 그대로.
      const box = home.querySelector('[data-lo-slots]'); if (box && !S.open) box.loGo = true; if (!full?.place() && !tip.at().startsWith('pick:')) tip.hide(); return; // 전체 화면의 이름표는 이 화면 것이 아니다
    }
    const box = home.querySelector('[data-lo-slots]'); if (box.loGo) syncSlots(box, rowsAt(H.at), true);
    else for (const strip of box.querySelectorAll('.lo-strip')) { const x = box.loAt.get(stripKey(strip)) || 0; if (Math.abs(strip.scrollLeft - x) > 1) strip.scrollLeft = x; }
    if (again || away || rail().clientWidth !== railWide) { away = false; toLook(H.at, false); }
  }
  new ResizeObserver(() => settle()).observe(home); // 폴드를 펴고 접어도 보던 벌이 그대로
  const rail = () => home.querySelector('[data-lo-rail]');
  const beside = r => r.children.length > 1 && r.children[0].offsetWidth < r.clientWidth * .6; // 셋이 나란히 보이나(넓은 화면) — 이때 굴린 자리는 보는 벌이 아니다(폴드를 폈다 접으면 보던 벌이 바뀌던 고장)
  let quiet = 0, railWide = 0; // railWide = 마지막으로 자리를 맞춘 때의 폭: 폭이 바뀌며 브라우저가 스스로 굴린 자리는 고르기가 아니다(곧 settle이 보던 벌로 맞춘다). quiet = 단추로 넘기는 동안에는 지나가는 벌을 고르지 않는다
  function toLook(i, smooth = true) {
    const r = rail(), el = r?.children[i]; if (!el) return;
    const moved = i !== H.at; H.at = i; if (moved) { tip.hide(); syncHome(true); } railWide = r.clientWidth; if (beside(r)) return;
    const left = el.offsetLeft - r.offsetLeft - (r.clientWidth - el.offsetWidth) / 2; if (Math.abs(r.scrollLeft - Math.max(0, Math.min(left, r.scrollWidth - r.clientWidth))) < 1) return;
    quiet = smooth ? Date.now() + 600 : 0; r.scrollTo({left, behavior: smooth && !matchMedia('(prefers-reduced-motion:reduce)').matches ? 'smooth' : 'instant'});
  }
  // 굴린 자리의 벌을 고른다. 굴린 알림은 늦게 온다 — 그 전에 목록을 다시 그리면(늦게 온 자료·보기 바꾸기) 방금 넘긴 벌이 앞 벌로 되돌아가, 떼기 전에도 부른다.
  function follow() {
    const r = rail(); if (!r?.isConnected || !r.clientWidth || Date.now() < quiet || beside(r) || r.clientWidth !== railWide) return;
    const mid = r.scrollLeft + r.clientWidth / 2, off = el => Math.abs(el.offsetLeft - r.offsetLeft + el.offsetWidth / 2 - mid), i = [...r.children].reduce((b, el, j, all) => off(el) < off(all[b]) ? j : b, 0);
    if (i !== H.at) { H.at = i; tip.hide(); syncHome(true); }
  }
  home.addEventListener('scroll', e => { if (e.target === rail()) follow(); }, true);
  home.addEventListener('keydown', e => {
    const step = {ArrowLeft: -1, ArrowRight: 1}[e.key], b = e.target.closest?.('[data-lo-at],[data-lo-pick]'); if (!step || !b || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (b.dataset.loAt) { const i = Math.max(0, Math.min(H.looks.length - 1, H.at + step)); toLook(i); rail().children[i].firstElementChild.focus({preventScroll: true}); return; }
    let next = b; do next = step < 0 ? next.previousElementSibling : next.nextElementSibling; while (next?.disabled || next?.hidden); next?.focus();
  });
  async function send(rows, why, lay = lookLay(H.at)) {
    const key = textOf(rows); if (sending.has(key)) return null;
    sending.set(key, why); if (home.isConnected) syncHome(); // [스타일]에서 저장할 때는 오늘 코디가 화면에 없다
    try { return await make(rows, lay); }
    catch { notify('코디를 저장하지 못했어요', {error: true, record: false, actions: [{label: '다시 시도', run: ({close}) => { close(); void (why === 'wear' ? wearLook(rows) : saveLook(rows, lay)); }}]}); return null; }
    finally { sending.delete(key); redraw(); }
  }
  async function saveLook(rows, lay) { const note = await send(rows, 'save', lay); if (note) notify(`코디를 저장했어요 · ${nameOf(note)}`, {record: false}); }
  // [오늘 입음]: 같은 옷의 코디가 있으면 그 코디에, 없으면 코디로 저장하고 적는다. 방금 이 단추가 만든 코디는 무르면 함께 치운다.
  async function wearLook(rows) {
    let note = savedLike(rows);
    if (!note) { if (!rows.length) return; note = await send(rows, 'wear'); if (!note) return; auto.set(note.id, JSON.stringify([nameOf(note), outfitOf(note)])); }
    const id = note.id, on = !wornDays(note).includes(todayKey()), clean = () => { const now = noteOf(id); if (now && auto.get(id) === JSON.stringify([nameOf(now), outfitOf(now)]) && wornDays(now).length === 0) { auto.delete(id); void remove([id]); return true; } return false; };
    wear(id, on, {undone: clean, quiet: !on && clean});
  }
  // [다시 선택]: 세 벌을 새로 고르고 손댄 칸도 비운다. 무작위 수는 여기서만 정하고(계산 파일은 같은 입력 → 같은 출력), 화면이 열려 있는 동안만 쓴다.
  function shuffleLooks() {
    const buf = new Uint32Array(1); crypto.getRandomValues(buf); H.avoid = H.looks.flatMap(l => l.rows.map(r => r.note_id)); H.shuffle = (buf[0] % 1000000) + 1;
    H.mine.clear(); H.lay.clear(); H.held.clear(); H.at = 0; redraw();
  }
  // 목록 칸의 단추. 받았으면 true.
  function homeClick(b, e) {
    const d = b.dataset; if (!home.contains(b)) return false;
    if ('loShuffle' in d) shuffleLooks();
    else if (d.loChip) tapChip(b);
    else if ('loRegion' in d) openRegion(b);
    else if ('loSky' in d) skyMenu(b);
    else if (d.loAt) { const i = +d.loAt, stays = i === H.at || beside(rail()); toLook(i); if (stays) openLook(i, b); } // 폰에서 넘어가는 중인 옆 벌을 누르면 넘기기만
    else if (d.loWear) { toLook(+d.loWear); void wearLook(rowsAt(+d.loWear)); }
    else if ('loWorn' in d) tapWorn(`look:${H.at}`);
    else if ('loSpread' in d) tapSpread(`look:${H.at}`);
    else if ('loTuck' in d) setTuck(`look:${H.at}`, d.loTuck === 'in');
    else if ('loAgain' in d) again(`look:${H.at}`);
    else if ('loSave' in d) void saveLook(rowsAt(H.at));
    else if ('loPick' in d || d.loSleeve || d.loForm) {
      const now = rowsAt(H.at), next = tapSlot(now, b), was = H.looks[H.at].rows; H.lay.set(H.at, carryLay(lookLay(H.at), shownSlots(now), shownSlots(next)));
      if (sameLook(next, was)) H.mine.delete(H.at); else H.mine.set(H.at, next);
      tip.hide(); syncHome();
    }
    return true;
  }

  // ---------- 저장한 코디 한 벌 ----------
  const boardHtml = '<div class="lo-board" role="button" tabindex="0" aria-label="코디 그림 크게 보기" data-lo-board></div><div class="lo-lay-bar">' + againHtml + '</div>', swapHtml = `<div class="lw-sec lo-swap-sec">${wornHtml}${tuckHtml}</div><div class="lo-slots" data-lo-slots></div>`;
  function sync(note) {
    dropLeft(); tall(); const rows = outfitOf(note), board = detail.querySelector('[data-lo-board]'), el = flat(`board:${note.id}`, rows, noteLay(note)), first = board.firstChild !== el;
    if (first) board.replaceChildren(el);
    syncSlots(detail.querySelector('[data-lo-slots]'), rows, first); syncWorn(); void fullReady(); full?.paint();
  }
  function click(b) {
    if (b.dataset.loChip) { tapChip(b); return true; }
    if ('loWorn' in b.dataset) { tapWorn(`board:${S.open}`); return true; }
    if ('loSpread' in b.dataset) { tapSpread(`board:${S.open}`); return true; }
    if ('loTuck' in b.dataset) { setTuck(`board:${S.open}`, b.dataset.loTuck === 'in'); return true; }
    if ('loAgain' in b.dataset) { again(`board:${S.open}`); return true; }
    const shape = b.dataset.loSleeve || b.dataset.loForm; if (!('loPick' in b.dataset || shape)) return false;
    setOutfit(S.open, tapSlot(outfitOf(noteOf(S.open)), b)); if (shape) sync(noteOf(S.open)); return true; // 알림은 그림을 가리므로 띄우지 않는다(앞 옷을 다시 누르면 되돌아감)
  }
  // 그림을 누르면(Enter·Space도) 전체 화면.
  detail.addEventListener('click', e => { const board = e.target.closest?.('[data-lo-board]'); if (board) openBoard(board); });
  detail.addEventListener('keydown', e => { if (!['Enter', ' '].includes(e.key) || !e.target.matches?.('[data-lo-board]')) return; e.preventDefault(); openBoard(e.target); });

  // [스타일](life-wardrobe-style.js)이 옷 id 묶음을 코디로 다루는 길: 그림, 이미 저장한 코디인지, [코디로 저장].
  const lookOf = ids => { const rows = kindRows(cleanOutfit(ids.map(id => entry(id, slotFor(noteOf(id) || basicNote(id))))), topOf, partOf), saved = savedLike(rows); return {rows, saved, lay: saved ? noteLay(saved) : {seed: seedOf(textOf(rows))}}; };
  // base = 바꿔 입기 전 옷들: 바꾼 옷만 그 자리에 놓이고 나머지 옷은 놓인 자리 그대로.
  const swapLay = (ids, base) => { const now = lookOf(ids); if (now.saved || base === ids) return now; const was = lookOf(base); return {...now, lay: carryLay(was.lay, shownSlots(was.rows), shownSlots(now.rows))}; };
  const styleLooks = {full: (place, trigger, ids, base = ids) => openFull(place, trigger, () => swapLay(ids, base)), picture: (place, ids, base = ids) => { const {rows, lay} = swapLay(ids, base); return flat(place, rows, lay); }, saved: ids => { const {rows, saved} = lookOf(ids); return !!saved || sending.has(textOf(rows)); }, save: (ids, base = ids) => { const {rows, lay} = swapLay(ids, base); return saveLook(rows, lay); },
    // 크게 보기(life-wardrobe-style-big.js): 옷 정보, 입은 그림이 있는 옷장인가, 바꿔 입을 후보(지금 입은 옷들과 내 옷 모두 — 제철 옷 먼저, 티셔츠 줄이면 기본 무지티도).
    infoOf, tall: () => S.notes.some(n => sheetFile(n, 'wear') && sheetFile(n, 'body')), pool: (ids, from) => {
      const season = seasonOf(todayKey()), late = n => { const s = seasonsOf(n); return s.length && !s.includes(season) ? 1 : 0; }, of = n => ({id: n.id, slot: slotFor(n), part: partFor(n)}), at = id => of(noteOf(id) || basicNote(id));
      return {wear: ids.map(at), all: [...items(false).sort((a, b) => late(a) - late(b)), ...(at(from).slot === 'tee' ? plainNotes(sleeveOf(ids) || (/가을|겨울/.test(season) ? LONG : HALF)) : [])].map(of)};
    }};

  // 입은 옷 기록(life-wardrobe-shots.js)이 같이 쓰는 부품.
  const kit = {live, tapSlot, tapChip, infoOf, slotFor, partOf, outfitOf, noteLay, setOutfit, syncSlots, flat, openFull, spread: (box, area, run) => void fullReady()?.then(m => m?.bindSpread(box, area, run)), namesHtml: rows => wornOf(rows).map(nameHtml).join('')};
  return {kit, looks: styleLooks, lost: () => flats.lost(), readSky, skyReady: () => sky?.key === skyFor(), boardHtml, swapHtml, sync, click, homeClick, held, place, settle, card: note => flat(`card:${note.id}`, outfitOf(note), noteLay(note)),
    reset: () => { void full?.close(); sky = null; skyTurn++; flats.reset(); base.clear(); era.clear(); sleeve = HALF; forms.clear(); sending.clear(); auto.clear(); Object.assign(H, {day: '', sig: '', shuffle: 0, avoid: [], looks: [], at: 0}); H.mine.clear(); H.lay.clear(); H.held.clear(); moves.clear(); home.dataset.loHome = ''; home.replaceChildren(); tip.hide(); }};
}
