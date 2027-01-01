// 생활 › 옷장 [코디]의 '입은 옷' 달력과 사진 기록(요청 5186번, 설계 docs/design/wardrobe-shot.md).
// 사진을 고르면 곧바로 그날 기록(노트)과 사진을 저장하고, 그다음 사진 속 옷을 읽어 내 옷과 맞춘다. 읽기가 실패해도 기록과 사진은 남고 손으로 고른다.
// 화면 상태(S)·옷·저장 줄은 life-wardrobe.js, 그림과 옷 고르는 줄은 life-wardrobe-outfit.js(kit)가 주인이다. 계산은 wardrobe-shot-model.mjs, 서버 길은 life-wardrobe-data.js.
// 그날 사진 줄·데일리룩 추천·달력의 '사진 있는 날' 표시(요청 5215번, 설계 docs/design/wardrobe-looks.md)는 wardrobe-looks.js가 읽어 준다.
// '바로 그 옷'으로 읽힌 것만 미리 골라 두고, 저장은 늘 사람이 [저장]을 눌러야 된다. 새 저장 길 없음(노트·첨부·AI 모두 있던 길), 기기 저장 없음.
import {SLOT_NAMES, outfitOf as storedOutfit, setSlot} from './wardrobe-outfit-model.mjs';
import {wornDays, wardrobeItems, kindChoices, clothKindOf, colorOfItem} from './note-wardrobe-model.mjs';
import {isShot, isShotTitle, clothesList, cropRect, firstIn, groupShots, guessFrom, guessOf, kindForSlot, newName, teeKind, openGuess, shotDay, shotTitle, withSure, wornByDay, wornGaps, PHOTOS_MAX} from './wardrobe-shot-model.mjs';
import {canReadWear, createShot, outfitPlace, readWear} from './life-wardrobe-data.js';
import {readNoteDoc} from './basket-data.js';
import {saveWardrobeNote} from './life-wardrobe-save.js';
import {colorField} from './wardrobe-colors.js';
import {dayPhotoElement, dayPhotoFile, linkLooks, markLook, readDayRow, readLooks} from './wardrobe-looks.js';
import {lookSpan, monthSpan} from './wardrobe-looks-model.mjs';
import * as lock from './feature-lock.js';
import {diaryPhotoUrl, ownerScope, photoElement, shrinkPhoto, todayKey, uploadDiaryPhoto} from './diary-data.js';
import {fileTakenAt} from './photo-taken-model.mjs';
import {monthCells, monthLabel, monthOf, shiftMonth} from './repeat-model.mjs';
import {seoulDateKey} from './meeting-time.js';
import {noteLineTitle} from './note-tree.mjs';
import {quickAct} from './quick-act.js';
import {openBottomSheet} from './bottom-sheet.js';
import {writtenKey} from './sheet-written.js';
import {dateLabel} from './date-field.js';
import {mouseOnly} from './input-kind.mjs';
import {iconSvg} from './tree-icons.js';
import {waitInlineHtml} from './wait-state.js';
import {notify, recordUndo} from './small-notice.js';
import {esc} from './list-edit.mjs';

const text = JSON.stringify, isImage = f => !!f && /^image\//.test(f.type || ''), imagesOf = note => (note?.attachments || []).filter(f => f?.drive_file_id && /^image\//.test(f.mime_type || ''));
// AI에 보내는 사본: 서버가 받는 크기(한 장 600KB, 합계 1,200KB 글자) 안에 들 때까지 줄인다. 새로 그린 그림이라 찍은 곳 같은 정보가 없다.
async function aiCopy(blob, count) {
  const max = Math.min(600, Math.floor(1200 / count)) * 1024 - 1024, file = blob instanceof File ? blob : new File([blob], 'photo.jpg', {type: blob.type || 'image/jpeg'});
  for (const [edge, quality] of [[1024, .8], [896, .7], [640, .6]]) {
    const small = await shrinkPhoto(file, {edge, quality, redraw: true}), url = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(small); });
    if (url.length <= max) return url;
  }
  throw new Error('big');
}

// {rt, S, list, root, noteOf, hidden, inLine, patchNote, takeFolders, picHtml, fillPhotos, propsOf, folderOf, preview(id, 파일), setWorn, toggleWorn, remove, dropPhoto(id, 첨부 id), addCloth, colorNames() 색 목록, openOutfit(id), kit(코디 부품), redraw, here}
export function createShots({rt, S, list, root, noteOf, hidden, inLine, patchNote, takeFolders, picHtml, fillPhotos, propsOf, folderOf, preview, setWorn, toggleWorn, remove, dropPhoto, addCloth, colorNames, openOutfit, kit, redraw, here}) {
  const rowsOf = note => kit.outfitOf(note), listed = outfit => { const r = root(); return r ? wardrobeItems({rootId: r.id, folders: S.folders, notes: S.notes, folderOf, outfit, title: noteLineTitle}).map(x => x.note).filter(n => !hidden(n)) : []; };
  const shots = () => listed('shot'), days = () => wornByDay([...shots(), ...listed(true)]), entriesOf = day => days().get(day) || [];
  // jobs = 이번에 올린 기록: id → {folder, files: [{file, url, sent(첨부 id)}], made(노트가 서버에 있나), state: save·lost·read·fail·none·''}. drafts = 아직 저장하지 않은 고름. fresh = 같은 날 물음을 보일 기록, swap = [바꾸기]로 둔 기록.
  const jobs = new Map(), drafts = new Map(), fresh = new Set(), swap = new Set(), cuts = new Map(), shownPics = new Map();
  let reading = Promise.resolve(), W = null, month = '', going = '';

  // ---------- 입은 날을 옷에도 적기 ----------
  function syncMarks(id, opts) { const shot = noteOf(id); if (shot) for (const gap of wornGaps(shot, S.notes.filter(n => !isShot(n) && !n.metadata?.wardrobe?.outfit), opts)) setWorn(gap.id, gap.day, gap.on, shot.id); }

  // ---------- 올리기 ----------
  async function dayOf(file, today) { const iso = await fileTakenAt(file).catch(() => null), day = iso && seoulDateKey(new Date(iso)); return day && day <= today ? day : today; }
  // item = 그날 사진 줄에서 고른 것(그 사진에 표시를 적는다), open = 거짓이면 그날 창을 다시 열지 않는다(고른 뒤 창을 닫았음).
  async function add(files, {day = null, trigger = null, item = null, open = true} = {}) {
    const pics = [...files].filter(isImage), scope = ownerScope(rt), today = todayKey(); if (!pics.length) { say('사진 파일만 넣을 수 있어요'); return; }
    const dated = await Promise.all(pics.map(async file => ({file, day: day || await dayOf(file, today)})));
    let place; try { place = await outfitPlace(S.folders, rt); } catch { say('사진을 저장하지 못했어요. 다시 선택해 주세요'); return; }
    if (scope !== ownerScope(rt)) return;
    takeFolders(place.folders); swap.clear(); // 새로 더하는 사진이 앞서 누른 [바꾸기]에 함께 치워지지 않게
    const made = groupShots(dated).map(g => start(g, place.folder)); month = monthOf(noteDay(made[0])); redraw();
    if (open) openDay(noteDay(made[0]), made[0], trigger); for (const id of made) void run(id); if (item) void markLook(item, made[0], rt);
  }
  const noteDay = id => shotDay(noteOf(id));
  // 화면에는 곧바로(가짜 답을 기다리지 않음), 서버에는 뒤에서. 번호는 화면이 정해 다시 보내도 기록이 둘 생기지 않는다.
  function start({day, files}, folder) {
    const id = crypto.randomUUID(), at = new Date().toISOString();
    S.notes = [{id, workspace_id: rt.context.read()?.workspace?.id, kind: 'note', title: shotTitle(day), raw_text: '', doc: null, props: null, tags: [], attachments: [], parent_note_id: null, created_at: at, updated_at: at, metadata: {folder_id: folder.id, folder: folder.name, wardrobe: {shot: true, worn: [day], outfit: []}}}, ...S.notes];
    jobs.set(id, {folder, day, files: files.map(file => ({file, url: URL.createObjectURL(file), sent: null})), made: false, state: 'save'}); fresh.add(id); preview(id, files[0]); return id;
  }
  const saving = () => [...jobs.values()].some(j => j.state === 'save');
  function run(id) {
    const job = jobs.get(id), scope = ownerScope(rt), same = () => scope === ownerScope(rt) && jobs.get(id) === job; if (!job) return null;
    job.state = 'save'; paint();
    return inLine(id, async () => {
      if (!job.made) { const day = noteDay(id) || job.day; await createShot(job.folder, {id, day, title: shotTitle(day)}, rt); job.made = true; }
      else { // 다시 시도: 답만 끊기고 실제로는 붙은 사진을 두 번 붙이지 않는다
        const known = new Set(job.files.map(f => f.sent)), there = imagesOf(await readNoteDoc(id, rt)).filter(f => !known.has(f.drive_file_id));
        for (const f of job.files) if (!f.sent && there.length) f.sent = there.shift().drive_file_id;
      }
      for (const f of job.files) {
        if (f.sent || !same()) continue;
        const got = await uploadDiaryPhoto({id, attachments: noteOf(id)?.attachments || []}, shrinkPhoto(f.file), {rt, source: f.file, ownEnd: true, isCurrent: same});
        f.sent = got.added?.drive_file_id || ''; if (!f.sent) throw new Error('unknown');
        if (same()) patchNote(id, n => ({...n, attachments: got.attachments}));
      }
    }).then(() => { if (!same()) return null; finishSwap(id); return read(id); }, () => {
      if (!same()) return; job.state = 'lost'; paint();
      if (W?.id !== id) notify('입은 옷 사진을 저장하지 못했어요', {error: true, record: false, actions: [{label: '다시 시도', run: ({close}) => { close(); void run(id); }}]});
    });
  }

  // ---------- 사진 속 옷 읽기 ----------
  const blobOf = async (note, fileId) => jobs.get(note.id)?.files.find(f => f.sent === fileId)?.file || await (await fetch(await diaryPhotoUrl(note.id, fileId, 'large', {rt}))).blob();
  const clothes = () => listed(false).filter(n => kit.live(n.id)).map(n => ({id: n.id, slot: kit.slotFor(n), color: colorOfItem(n, folderOf(n), S.folders)?.name || '', name: noteLineTitle(n), info: kit.infoOf(n).join(' · ')}));
  // 기록 하나에 한 번(사진이 여러 장이어도 한 번에). 여러 기록은 차례로 읽는다.
  function read(id) {
    const job = jobs.get(id) || {files: [], made: true}, scope = ownerScope(rt), same = () => scope === ownerScope(rt) && jobs.get(id) === job && !!noteOf(id);
    jobs.set(id, job); job.state = canReadWear(rt) ? 'read' : ''; job.why = ''; paint(); if (!job.state) return null;
    return reading = reading.then(async () => {
      if (!same()) return; const note = noteOf(id), files = imagesOf(note).slice(0, PHOTOS_MAX).map(f => f.drive_file_id); if (!files.length) throw new Error('photo');
      const images = await Promise.all(files.map(async f => aiCopy(await blobOf(note, f), files.length))), {ids, send} = clothesList(clothes()); if (!same()) return;
      const got = await readWear(images, send, rt); if (!same()) return;
      const guess = guessFrom(got, ids, files); job.state = guess.length ? '' : 'none';
      if (guess.length && !storedOutfit(noteOf(id)).length) putGuess(id, guess); else paint();
    }).catch(error => { if (!same()) return; job.state = 'fail'; job.why = /limit|cap/.test(String(error?.serverCode || '')) ? 'limit' : ''; paint(); });
  }
  // 읽은 것은 기록에 적어 둔다: 화면을 떠났다 와도 다시 읽지 않는다. 그사이 옷을 정했으면 적지 않는다.
  const withWear = part => n => ({...n, metadata: {...(n.metadata || {}), wardrobe: {...(n.metadata?.wardrobe || {}), ...part}}});
  function putGuess(id, guess) {
    patchNote(id, withWear({guess})); paint(true); void inLine(id, () => saveWardrobeNote(id, now => (storedOutfit(now).length ? null : {wardrobe: {guess}}), rt)).catch(() => {}); // 못 적어도 이번 화면에서는 그대로 고를 수 있다
  }
  // 사진에서 그 옷만 잘라 낸 그림. 상자를 모르면 null(사진을 통째로 옷 사진으로 쓰지 않는다 — 얼굴이 들어갈 수 있다).
  function cut(note, g) {
    if (!g?.box) return Promise.resolve(null);
    const key = text([note.id, g.file, g.box]);
    if (!cuts.has(key)) cuts.set(key, (async () => {
      const bitmap = await createImageBitmap(await blobOf(note, g.file), {imageOrientation: 'from-image'}), at = cropRect(g.box, bitmap.width, bitmap.height), k = Math.min(1, 1280 / Math.max(at.w, at.h)), canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(at.w * k)); canvas.height = Math.max(1, Math.round(at.h * k)); canvas.getContext('2d').drawImage(bitmap, at.x, at.y, at.w, at.h, 0, 0, canvas.width, canvas.height); bitmap.close?.();
      const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', .85)); if (!blob) throw new Error('cut');
      return {url: URL.createObjectURL(blob), file: new File([blob], 'cloth.jpg', {type: 'image/jpeg'})};
    })().catch(() => { cuts.delete(key); return null; }));
    return cuts.get(key);
  }

  // ---------- 정하기 전 모양 ----------
  const slotOf = id => { const n = kit.live(id); return n ? kit.slotFor(n) : null; };
  const draftOf = note => { const d = drafts.get(note.id), touched = d?.touched || new Set(), guess = guessOf(note), rows = withSure(d?.rows || rowsOf(note), guess, slotOf, touched, kit.partOf); return {rows, touched, guess, open: openGuess(rows, guess, touched, kit.partOf)}; };
  // rows = 누른 단추로 바뀐 모양(없으면 새 옷 하나를 그 줄에 더함).
  function choose(note, slot, id, rows = null) {
    const d = draftOf(note), real = (id && slotOf(id)) || slot; drafts.set(note.id, {rows: rows || setSlot(d.rows, real, id, kit.partOf), touched: new Set([...d.touched, slot, real])}); if (W?.form && (W.form.slot === slot)) W.form = null; paint();
  }
  const changed = note => text(draftOf(note).rows) !== text(rowsOf(note));
  async function save() {
    const note = noteOf(W.id), id = note.id, was = rowsOf(note), wasGuess = guessOf(note), {rows, open} = draftOf(note), put = (next, guess) => { const sent = kit.setOutfit(id, next, {guess: guess.length ? guess : null}); syncMarks(id); void sent?.then(got => { if (got?.ok === false) syncMarks(id); }); };
    drafts.delete(id); await W.sheet.close(); if (!noteOf(id)) return;
    put(rows, open);
    const go = (from, to, guess) => () => { const now = noteOf(id); if (!now || text(rowsOf(now)) !== text(from)) return {status: 'conflict'}; put(to, guess); return true; };
    notify(`${dateLabel(shotDay(note), {today: todayKey()})} 입은 옷을 저장했어요`, {undo: go(rows, was, wasGuess), redo: go(was, rows, open)});
  }
  function setDay(id, day) {
    const was = noteDay(id), put = d => { patchNote(id, n => withWear({worn: [d]})({...n, ...(isShotTitle(n.title) ? {title: shotTitle(d)} : {})})); syncMarks(id); };
    const send = d => quickAct({key: `shot:${id}:day`, apply: () => put(d), revert: () => put(was), send: ({latest} = {}) => inLine(id, async () => {
      const row = await saveWardrobeNote(id, now => ({wardrobe: {worn: [d]}, ...(isShotTitle(now.title) ? {title: shotTitle(d)} : {})}), rt); if (!row) throw new Error('missing');
      if (latest?.() !== false && noteDay(id) !== d) put(d); return row; })});
    const move = d => () => { if (!noteOf(id)) return {status: 'conflict'}; void send(d); return true; };
    void send(day); fresh.add(id); month = monthOf(day); recordUndo({label: '입은 날 수정', undo: move(was), redo: move(day)}); redraw();
  }
  // [바꾸기]: 새 사진이 서버에 다 들어간 뒤, 창을 닫을 때 그날의 다른 것을 치운다(기록은 휴지통, 코디는 입은 날만 뺌 — 둘 다 [되돌리기]).
  function finishSwap(id) {
    const job = jobs.get(id); if (!swap.has(id) || W?.id === id || !noteOf(id) || job && (!job.made || job.files.some(f => !f.sent))) return;
    swap.delete(id); fresh.delete(id); const day = noteDay(id), rest = entriesOf(day).filter(n => n.id !== id), old = rest.filter(isShot).map(n => n.id);
    for (const n of rest) if (!isShot(n)) toggleWorn(n.id, day); if (old.length) void drop(old);
  }
  async function drop(ids) {
    const mine = ids.filter(id => jobs.get(id)?.made === false && jobs.get(id).state === 'lost'), rest = ids.filter(id => !mine.includes(id));
    if (mine.length) { for (const id of mine) forget(id); S.notes = S.notes.filter(n => !mine.includes(n.id)); redraw(); } // 서버에 아직 없는 기록
    for (const id of rest) syncMarks(id, {gone: true});
    if (rest.length) { await remove(rest); for (const id of rest) if (noteOf(id)) syncMarks(id); else forget(id); }
  }
  function forget(id) { for (const f of jobs.get(id)?.files || []) URL.revokeObjectURL(f.url); jobs.delete(id); drafts.delete(id); fresh.delete(id); swap.delete(id); }

  // ---------- 그날 창 ----------
  // 사진 | 그림을 나란히 보고, 아래 [옷 바꾸기]에서 자리마다 고른다. 아직 저장 전이면 펼쳐져 있다. 어느 쪽이든 누르거나 두 손가락으로 벌리면 그것만 전체 화면: 사진은 공용 사진 크게 보기(photo-view.js — 확대·넘기기·⋯ [이 사진 빼기]), 코디 그림은 life-wardrobe-full.js.
  const pickHtml = `<div class="lw-pick"><span class="lw-pick-pic">${iconSvg('camera', {size: 28})}</span><span class="lw-pick-acts">${mouseOnly() ? '' : '<button type="button" class="row-act" data-lc-photo="camera">사진 찍기</button>'}<button type="button" class="row-act" data-lc-photo="file">사진 선택</button></span></div>`;
  const inputs = '<input type="file" accept="image/*" capture="environment" hidden data-lc-file="camera"><input type="file" accept="image/*" multiple hidden data-lc-file="file">';
  const headHtml = (left, save) => `<div class="bottom-sheet-head lw-form-head">${left}<button type="button" class="icon-btn" data-lc-close aria-label="닫기">✕</button>${save ? '<button type="button" class="primary" data-lc-save disabled>저장</button>' : ''}</div>`;
  // 그날 사진 한 줄이 놓이는 자리. 읽는 동안·사진이 있을 때·없을 때 높이가 같고, 고르는 단추는 늘 그 아래 한 줄이다.
  const rowHtml = `<div class="lc-day" data-lc-day-row aria-busy="true">${waitInlineHtml()}</div><div class="lc-day-acts">${mouseOnly() ? '' : '<button type="button" class="row-act" data-lc-photo="camera">사진 찍기</button>'}<button type="button" class="row-act" data-lc-photo="file">사진 선택</button></div>`;
  const photosOpen = () => !lock.anyHidden('photos');
  // pick = 이미 적은 날에 그날 사진으로 하나 더 남기기.
  function openDay(day, id = null, trigger = null, {pick = false} = {}) {
    const at = day ? entriesOf(day) : [], first = pick ? null : at.find(n => n.id === id) || at[0] || null, label = day ? `${dateLabel(day, {today: todayKey()})} 입은 옷` : '입은 옷';
    const w = {day, id: first?.id || null, sheet: null, form: null, open: null};
    const html = first ? `<div class="lw-form lc-form">${headHtml(`<span class="lc-date"><input type="date" data-lc-date max="${todayKey()}" aria-label="입은 날"></span>`, true)}<div class="lw-chips" data-lc-tabs role="group" aria-label="이 날 입은 옷" hidden></div>`
      + '<div class="lc-pics" data-lc-pics><button type="button" class="row-act lc-pane" data-lc-wide="photo" aria-label="사진 전체 화면"><span class="lc-face lc-strip" data-lc-photos></span></button><button type="button" class="row-act lc-pane lc-draw" data-lc-wide="draw" aria-label="코디 그림 전체 화면"><span class="lc-face" data-lc-draw></span></button></div>'
      + '<p class="lc-say" data-lc-say role="status"></p><div class="lc-both" data-lc-both hidden><span>이 날 입은 옷이 또 있어요</span><span class="ds-seg" role="group" aria-label="같은 날 입은 옷"><button type="button" class="ds-seg-btn" data-lc-keep="both">둘 다</button><button type="button" class="ds-seg-btn" data-lc-keep="swap">바꾸기</button></span></div>'
      + `<div class="lo-look-name lc-names" data-lc-names></div><div class="lw lc-lw"><div class="lw-acts lc-acts"><button type="button" class="row-act" data-lc-photo="${mouseOnly() ? 'file' : 'camera'}">＋ 사진</button>${mouseOnly() ? '' : '<button type="button" class="row-act" data-lc-photo="file">＋ 앨범</button>'}<button type="button" class="row-act" data-lc-more-day hidden>그날 사진</button><button type="button" class="row-act" data-lc-outfit>코디 열기</button><button type="button" class="row-act" data-lc-unwear>입음 빼기</button><button type="button" class="row-act lc-del" data-lc-delete>삭제</button></div>`
      + `<details class="lw-more-box" data-lc-swap><summary>옷 바꾸기</summary><div class="lo-slots" data-lo-slots></div></details></div>${inputs}</div>`
      : `<div class="lw-form lc-form">${headHtml(`<b>${esc(label)}</b>`, false)}${day ? rowHtml : pickHtml}<p class="lc-say" data-lc-say role="status"></p>${inputs}</div>`;
    const sheet = openBottomSheet({id: 'lifeWornSheet', className: 'lw-sheet', label, html, trigger, dirty: () => !!w.form && writtenKey(w.form.el) !== w.form.start, host: document.querySelector('#appView') || document.body, onClick: (b, e) => tap(b, e), onClose: () => { if (W === w) W = null; for (const one of [...swap]) finishSwap(one); }});
    w.sheet = sheet; W = w; const p = sheet.panel; if (first) { kit.spread(p, '[data-lc-wide="draw"]', showFull); kit.spread(p, '[data-lc-wide="photo"]', b => void showPhoto(b)); }
    for (const input of p.querySelectorAll('[data-lc-file]')) input.addEventListener('change', () => { if (input.files?.length) void add(input.files, {day, trigger}); });
    p.addEventListener('dragover', e => { if ([...e.dataTransfer?.types || []].includes('Files')) e.preventDefault(); });
    p.addEventListener('drop', e => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); e.stopPropagation(); void add(e.dataTransfer.files, {day, trigger}); });
    if (!first) { if (day) void fillDay(w, trigger); return; }
    p.querySelector('[data-lc-date]').addEventListener('change', e => { const next = e.target.value; if (!next || next > todayKey() || !isShot(noteOf(w.id)) || next === w.day) { e.target.value = w.day; return; } w.day = next; setDay(w.id, next); paint(); });
    const slots = p.querySelector('[data-lo-slots]'); slots.addEventListener('scroll', e => { const s = e.target; if (s.matches?.('.lo-strip') && s.isConnected && s.clientWidth) slots.loAt?.set(s.dataset.loStrip || s.closest('[data-lo-slot]').dataset.loSlot, s.scrollLeft); }, true);
    p.querySelector('[data-lc-swap]').addEventListener('toggle', e => { w.open = e.target.open; paint(true); });
    paint(true);
  }
  const photoLabel = (item, i) => { const at = Date.parse(item.taken_at || ''); return `사진 ${i + 1}${Number.isFinite(at) ? ` ${new Date(at + 9 * 3600e3).toISOString().slice(11, 16)}` : ''}${item.look ? ' 추천' : ''}`; };
  async function fillDay(w, trigger) {
    const scope = ownerScope(rt), alive = () => W === w && scope === ownerScope(rt), box = w.sheet.panel.querySelector('[data-lc-day-row]');
    const empty = () => { box.removeAttribute('aria-busy'); box.classList.add('is-empty'); box.innerHTML = iconSvg('camera', {size: 28}); };
    if (!photosOpen()) { empty(); return; }
    let list, faces; try { list = await readDayRow(w.day, rt, {alive}); if (!list) return; faces = await Promise.all(list.map(item => dayPhotoElement(item, rt))); } catch { list = []; }
    if (!alive()) return; if (!list.length) { empty(); return; }
    box.removeAttribute('aria-busy'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', '그날 사진');
    box.replaceChildren(...list.map((item, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'row-act lc-shot'; b.dataset.lcDayShot = item.key; b.setAttribute('aria-label', photoLabel(item, i));
      const pic = document.createElement('span'); pic.className = 'lc-shot-pic'; pic.append(faces[i]); b.append(pic);
      if (item.look) { const tag = document.createElement('span'); tag.className = 'lc-shot-tag'; tag.setAttribute('aria-hidden', 'true'); tag.textContent = '추천'; b.append(tag); }
      b.addEventListener('click', () => void takeDay(w, item, b, trigger)); return b;
    }));
  }
  // 고른 사진 한 장을 그날 기록으로. 가져오는 동안 창을 닫아도 저장은 이어진다.
  async function takeDay(w, item, b, trigger) {
    if (w.taking) return; w.taking = true; b.setAttribute('aria-busy', 'true'); const scope = ownerScope(rt); say('사진 가져오는 중');
    let file; try { file = await dayPhotoFile(item, rt); } catch { file = null; }
    if (scope !== ownerScope(rt)) return; w.taking = false; b.removeAttribute('aria-busy');
    if (!file) { say('사진을 가져오지 못했어요. 다시 눌러 주세요'); return; }
    await add([file], {day: w.day, trigger, item, open: W === w});
  }
  const say = t => { const at = W?.sheet.panel.querySelector('[data-lc-say]'); if (at) { at.textContent = t; at.lcHtml = null; } else if (!/ 중$/.test(t)) notify(t, {error: true, record: false}); };
  const again = label => ` <button type="button" class="row-act" data-lc-again>${label}</button>`;
  function sayHtml(note, d) {
    const job = jobs.get(note.id), state = job?.state;
    if (state === 'save') return '사진 저장 중'; if (state === 'lost') return `사진을 저장하지 못했어요${again('다시 시도')}`;
    if (!imagesOf(note).length) return '사진이 없어요'; if (state === 'read') return `사진 속 옷 ${waitInlineHtml()} 기다리지 않고 선택해도 돼요`;
    if (state === 'fail') return `${job.why === 'limit' ? '오늘 AI 사용 횟수를 다 썼어요. 아래에서 선택해 주세요' : `옷을 읽지 못했어요. 아래에서 선택해 주세요${again('다시 읽기')}`}`;
    if (state === 'none') return '사진에서 옷을 찾지 못했어요. 아래에서 선택해 주세요';
    if (d.open.length) return `선택할 옷 ${d.open.length} · ${[...new Set(d.open.map(g => SLOT_NAMES[g.slot]))].join('·')}`;
    return !d.rows.length && !d.guess.length ? `아직 옷을 선택하지 않았어요${canReadWear(rt) ? again('옷 찾기') : ''}` : '';
  }
  // 그날 코디 그림만 전체 화면. 닫으면 이 창 그대로.
  function showFull(b) { const id = W?.id; if (id) kit.openFull(`shot:${id}`, b, () => { const note = W?.id === id && noteOf(id); return note ? {rows: isShot(note) ? draftOf(note).rows : rowsOf(note), lay: kit.noteLay(note)} : null; }); }
  // 그날 사진 전체 화면. at = 누른 사진(여러 장이면 거기서부터 넘긴다). 막 올린 사진은 이 기기의 것을 그대로 보인다.
  async function showPhoto(b, at = null) {
    const id = W?.id, note = id && noteOf(id); if (!note || !isShot(note)) return; const mine = freshOf(note), files = mine || imagesOf(note); if (!files.length) return;
    const first = Math.max(0, [...b.querySelectorAll('[data-lc-photos] > *')].findIndex(el => el.contains(at))), {openDocumentPhotoView} = await import('./photo-view.js'); if (W?.id !== id || !b.isConnected) return;
    const item = i => { const f = files[i], shown = files.length > 1 ? `입은 옷 사진 ${i + 1}` : '입은 옷 사진'; return {file: {name: shown}, drive: mine ? f.sent : f.drive_file_id, ...(mine ? {getUrl: () => f.url} : {make: () => ({shown, box: photoElement({id}, f, 'large', {rt, label: shown, link: false})})})}; };
    // 한 장뿐이면 [삭제]로 기록째 지운다.
    const actions = x => (x.drive && imagesOf(noteOf(id)).length > 1 && jobs.get(id)?.state !== 'save' ? [{label: '이 사진 빼기', run: () => { dropPhoto(id, x.drive); return true; }}] : []);
    openDocumentPhotoView({...item(first), trigger: b, actions, nav: {count: files.length, index: first, item}});
  }
  // 올리는 중이거나 막 올린 사진(이 기기의 것). 서버에 있는 사진이 더 많으면 null.
  const freshOf = note => { const job = jobs.get(note.id), kept = new Set(imagesOf(note).map(f => f.drive_file_id)), list = (job?.files || []).filter(f => !f.sent || kept.has(f.sent)); return list.length && list.length >= kept.size ? list : null; };
  const setHtml = (el, html) => { if (el.lcHtml === html) return false; el.innerHTML = html; el.lcHtml = html; return true; };
  const photosHtml = note => freshOf(note)?.map((f, i) => `<img alt="입은 옷 사진 ${i + 1}" src="${esc(f.url)}">`).join('') || imagesOf(note).map(f => `<span class="lw-photo" data-lc-pic="${esc(f.drive_file_id)}"></span>`).join('') || iconSvg('camera', {size: 28});
  // go = 고른 옷이 보이게 줄을 굴린다(처음 열 때·읽은 것이 왔을 때).
  function paint(go = false) {
    if (!W?.id) return; const w = W, p = w.sheet.panel, q = s => p.querySelector(s), note = noteOf(w.id); if (!note) { void w.sheet.close({focus: false}); return; }
    const shot = isShot(note), at = entriesOf(w.day), d = shot ? draftOf(note) : {rows: rowsOf(note), open: [], guess: []}, others = at.filter(n => n.id !== w.id).length;
    const date = q('[data-lc-date]'); if (date.value !== w.day) date.value = w.day; date.disabled = !shot;
    const tabs = q('[data-lc-tabs]'); tabs.hidden = at.length < 2; setHtml(tabs, at.map((n, i) => `<button type="button" class="ds-chip" data-lc-tab="${esc(n.id)}" aria-pressed="${n.id === w.id}">${isShot(n) ? `사진 ${i + 1}` : esc(noteLineTitle(n))}</button>`).join(''));
    q('[data-lc-pics]').dataset.wide = shot ? '' : 'draw'; const photos = q('[data-lc-photos]');
    if (shot && setHtml(photos, photosHtml(note))) for (const s of photos.querySelectorAll('[data-lc-pic]')) { const key = `${note.id}:${s.dataset.lcPic}`, file = imagesOf(note).find(f => f.drive_file_id === s.dataset.lcPic); if (!shownPics.has(key) || shownPics.get(key).isConnected) shownPics.set(key, photoElement({id: note.id}, file, 'large', {rt, label: '입은 옷 사진', link: false})); s.replaceChildren(shownPics.get(key)); }
    const draw = q('[data-lc-draw]'), pic = kit.flat(`shot:${note.id}`, d.rows, kit.noteLay(note)); if (draw.firstChild !== pic) draw.replaceChildren(pic);
    setHtml(q('[data-lc-say]'), shot ? sayHtml(note, d) : ''); setHtml(q('[data-lc-names]'), kit.namesHtml(d.rows));
    q('[data-lc-both]').hidden = !(shot && others && fresh.has(note.id)); for (const b of p.querySelectorAll('[data-lc-keep]')) b.setAttribute('aria-pressed', String((b.dataset.lcKeep === 'swap') === swap.has(note.id)));
    for (const s of ['[data-lc-outfit]', '[data-lc-unwear]']) q(s).hidden = shot; for (const s of ['[data-lc-delete]', '[data-lc-swap]', '[data-lc-save]']) q(s).hidden = !shot; q('[data-lc-more-day]').hidden = !photosOpen();
    if (!shot) return;
    q('[data-lc-save]').disabled = !changed(note);
    const fold = q('[data-lc-swap]'), want = w.open ?? !rowsOf(note).length; if (fold.open !== want) fold.open = want; if (!want) return;
    const ask = new Map(d.open.map(g => [g.slot, g.alike.some(slotOf) ? '비슷한 옷이 있어요 · 선택해 주세요' : '내 옷에 없어 보여요 · ＋로 더해요'])), box = q('[data-lo-slots]');
    const lead = slot => { const mine = d.guess.map((g, i) => ({g, i})).filter(x => x.g.slot === slot); return (mine.length ? mine : [{g: null, i: ''}]).map(({g, i}) => `<button type="button" class="row-act lo-pick lc-add" data-lc-add="${slot}" data-lc-guess="${i}" aria-label="${esc(`새 옷으로 더하기 · ${newName(g, slot)}`)}"><span class="lw-pic"${g?.box ? ` data-lc-cut="${i}"` : ''}><b aria-hidden="true">＋</b></span></button>`).join(''); };
    const typing = w.form?.el.contains(document.activeElement) ? document.activeElement : null;
    box.loWho = w.id; kit.syncSlots(box, d.rows, go, {spot: 'shot-', all: true, first: slot => firstIn(d.guess, slot), lead, ask: slot => ask.get(slot) || ''});
    for (const s of box.querySelectorAll('[data-lc-cut]')) void cut(note, d.guess[+s.dataset.lcCut]).then(got => { if (got && s.isConnected && !s.querySelector('img')) { const img = document.createElement('img'); img.alt = ''; img.src = got.url; s.prepend(img); } });
    for (const el of box.querySelectorAll('.lc-new')) if (el !== w.form?.el) el.remove();
    if (w.form) { const line = box.querySelector(`[data-lo-slot="${w.form.slot}"]`); if (line.nextElementSibling !== w.form.el) { line.after(w.form.el); typing?.focus({preventScroll: true}); } }
  }
  // ---------- 새 옷으로 더하기(그 줄 바로 아래) ----------
  function openForm(note, slot, g) {
    const r = root();
    const kinds = kindChoices(r?.id, S.folders), kind = (slot === 'tee' && !/맨투맨|스웨트|후드|후디/.test(newName(g, slot)) && teeKind(kinds, newName(g, slot))) || kindForSlot(kinds, slot, name => { const s = clothKindOf(name, SLOT_NAMES[slot]); return s === 'hanger' ? null : s; }), el = document.createElement('form'); el.className = 'lc-new';
    el.innerHTML = `<span class="lw-pic">${iconSvg('camera')}</span><input type="text" data-lc-name maxlength="200" value="${esc(newName(g, slot))}" aria-label="새 옷 이름" autocomplete="off" enterkeyhint="done"><select data-lc-kind aria-label="종류">${kinds.map((k, i) => `<option value="${i}"${k === kind ? ' selected' : ''}>${esc(k.name)}</option>`).join('')}</select>`
      + `<span data-lc-color-at></span><button type="submit" class="row-act">더하기</button><button type="button" class="icon-btn" data-lc-form-close aria-label="새 옷 닫기">✕</button><p class="lw-form-say" role="status"></p>`;
    const color = colorField({names: colorNames, value: g?.color || ''}); el.querySelector('[data-lc-color-at]').replaceWith(color.line); el.querySelector('.lw-form-say').before(color.list); color.input.placeholder = '색';
    const form = W.form = {slot, el, start: writtenKey(el)}; void cut(note, g).then(got => { if (got) { form.file = got.file; const img = document.createElement('img'); img.alt = '사진 속 그 옷'; img.dataset.auto = ''; img.src = got.url; el.querySelector('.lw-pic').replaceChildren(img); } });
    el.addEventListener('submit', async e => {
      e.preventDefault(); const name = el.querySelector('[data-lc-name]').value.replace(/\s+/g, ' ').trim(), ok = el.querySelector('[type="submit"]'), out = el.querySelector('[role="status"]'); if (!name || ok.disabled) return;
      ok.disabled = true; out.textContent = '';
      try {
        const id = await addCloth({name, kind: kinds[+el.querySelector('[data-lc-kind]').value], color: color.value() || null, file: (await cut(note, g))?.file || null}); if (!id) return;
        const now = noteOf(note.id); if (!now) return; if (W?.form === form) W.form = null; choose(now, slot, id); W?.sheet.panel.querySelector(`[data-lo-pick="${CSS.escape(id)}"]`)?.focus({preventScroll: true});
      } catch (error) { ok.disabled = false; out.textContent = error?.plain ? error.message : '저장하지 못했어요. 다시 눌러 주세요.'; }
    });
    paint(); const input = el.querySelector('[data-lc-name]'); input.focus({preventScroll: true}); input.select(); el.scrollIntoView({block: 'nearest'});
  }
  function tap(b, e) {
    const w = W, d = b.dataset, note = w && noteOf(w.id); if (!w) return;
    if ('lcClose' in d) { void w.sheet.leave(); return; }
    if (d.lcPhoto) { const input = w.sheet.panel.querySelector(`[data-lc-file="${d.lcPhoto}"]`); input.value = ''; input.click(); return; }
    if (!note) return;
    if ('lcMoreDay' in d) { const day = w.day; void w.sheet.close({focus: false}).then(() => openDay(day, null, null, {pick: true})); return; }
    if (d.lcTab) { if (d.lcTab !== w.id) { Object.assign(w, {id: d.lcTab, form: null, open: null}); paint(true); } }
    else if (d.lcWide === 'draw') showFull(b);
    else if (d.lcWide) void showPhoto(b, e?.target);
    else if ('lcSave' in d) void save();
    else if (d.lcKeep) { for (const n of entriesOf(w.day)) swap.delete(n.id); if (d.lcKeep === 'swap') swap.add(note.id); paint(); }
    else if ('lcAgain' in d) void (jobs.get(note.id)?.state === 'lost' ? run(note.id) : read(note.id));
    else if ('lcDelete' in d) void w.sheet.close().then(() => drop([note.id]));
    else if ('lcOutfit' in d) void w.sheet.close({focus: false}).then(() => openOutfit(note.id));
    else if ('lcUnwear' in d) void w.sheet.close().then(() => toggleWorn(note.id, w.day));
    else if ('lcFormClose' in d) { w.form = null; paint(); }
    else if (d.lcAdd) openForm(note, d.lcAdd, d.lcGuess === '' ? null : guessOf(note)[+d.lcGuess]);
    else if (d.loChip) kit.tapChip(b);
    else if (d.loTone === '' || d.loSleeve || d.loForm) { const rows = draftOf(note).rows, next = kit.tapSlot(rows, b); if (next === rows) paint(); else choose(note, b.closest('[data-lo-slot]').dataset.loSlot, null, next); }
    else if ('loPick' in d) choose(note, b.closest('[data-lo-slot]').dataset.loSlot, d.loPick || null, kit.tapSlot(draftOf(note).rows, b));
  }

  // ---------- 달력 ----------
  // 늘 여섯 줄이라 달을 넘겨도 ‹ › 와 아래 목록이 제자리다. 그날 칸에는 올린 사진(없으면 코디 그림), 여럿이면 수를 적는다.
  // 데일리룩 후보가 있는 날(요청 5215번): 보는 달까지 열두 달의 날짜와 장수만. 칸 안에 얹어 그리므로 늦게 와도 자리가 밀리지 않는다.
  const looks = {from: '', to: '', days: new Map(), flight: null, linked: new Set()}, LOOKS_WAIT_MS = 1500;
  const looksKnow = at => { const {from, to} = monthSpan(at); return !!looks.to && looks.from <= from && looks.to >= to; };
  function readMarks(at) {
    const scope = ownerScope(rt), span = lookSpan(at); if (!photosOpen()) { Object.assign(looks, {...span, days: new Map()}); return Promise.resolve(); }
    const flight = looks.flight = readLooks(rt, span).then(({days}) => { if (scope !== ownerScope(rt) || looks.flight !== flight) return; Object.assign(looks, {...span, days}); if (cal.isConnected) syncCal(); }, () => {});
    return Promise.race([flight, new Promise(done => setTimeout(done, LOOKS_WAIT_MS))]);
  }
  // 폰 앱이면 보는 달의 후보를 같은 원드라이브 사진에도 적어 둔다(PC에서 추천이 보이게). 달마다 이번 접속에 한 번.
  function linkMonth(at) { if (looks.linked.has(at) || !photosOpen() || !/KPTUAndroid/i.test(navigator.userAgent || '')) return; looks.linked.add(at); void linkLooks(rt, monthSpan(at), {alive: here}).catch(() => looks.linked.delete(at)); }
  function goMonth(next, step) {
    going = next; const go = () => { if (going !== next) return; going = ''; month = next; syncCal(); linkMonth(next); cal.querySelector(`[data-lc-month="${step}"]:not(:disabled)`)?.focus({preventScroll: true}); };
    if (looksKnow(next)) go(); else void readMarks(next).then(go);
  }
  const cal = document.createElement('section'); cal.className = 'lc'; cal.setAttribute('aria-label', '입은 옷 달력');
  // 칸의 그림(요청 5215번 뒤): 그날 올린 사진이 먼저다 — 옷을 골라도 사진 그대로. 코디 그림은 사진 뒤에 깔아 두고 사진을 못 읽었을 때만 보인다.
  // 사진이 없는 날은 코디 그림. 파일 id를 적어 두어 첫 사진을 빼면 칸을 다시 그린다.
  const hasPhoto = n => isShot(n) && (imagesOf(n).length > 0 || !!jobs.get(n.id)?.files.some(f => !f.sent));
  function dayPicHtml(got) {
    const shot = got.find(hasPhoto), drawing = n => `data-lc-day-pic="${esc(n.id)}"`;
    if (!shot) { const n = got[0]; return isShot(n) && !rowsOf(n).length ? `<span class="lc-pic">${picHtml(n, 'day')}</span>` : `<span class="lc-pic" ${drawing(n)}></span>`; }
    const back = rowsOf(shot).length ? shot : got.find(n => rowsOf(n).length);
    return `<span class="lc-pic" data-lc-day-shot="${esc(imagesOf(shot)[0]?.drive_file_id || '')}">${back ? `<span class="lc-back" ${drawing(back)}></span>` : ''}${picHtml(shot, 'day')}</span>`;
  }
  function calHtml() {
    const today = todayKey(), at = month || monthOf(today), by = days(), nav = (step, label, off) => `<button type="button" class="icon-btn" data-lc-month="${step}" aria-label="${label}"${off ? ' disabled' : ''}>${step < 0 ? '‹' : '›'}</button>`;
    return `<div class="lw-cal-head"><span class="lc-title">입은 옷</span>${nav(-1, '앞 달')}<span class="lw-cal-month">${monthLabel(at)}</span>${nav(1, '다음 달', at >= monthOf(today))}</div><div class="lc-grid" role="group" aria-label="${monthLabel(at)} 입은 옷">${[...'일월화수목금토'].map(w => `<span class="lw-cal-w" aria-hidden="true">${w}</span>`).join('')}`
      + monthCells(at, new Set(), today).map(c => {
        if (!c.inMonth) return '<span></span>'; const got = by.get(c.day) || [], n = got[0], open = got.some(x => isShot(x) && !rowsOf(x).length), look = !n && !c.future && looks.days.has(c.day);
        const pic = !n ? '' : dayPicHtml(got);
        return `<button type="button" class="row-act lc-d${c.today ? ' ds-today ds-today-sm' : ''}" data-lc-day="${c.day}" aria-label="${esc(dateLabel(c.day, {today}))}${got.length ? ` 입은 옷 ${got.length}${open ? ' · 선택할 옷 있음' : ''}` : look ? ' 옷차림 사진 있음' : ''}"${c.future ? ' disabled' : ''}><span class="lc-cell"><span class="lc-n${c.today ? ' ds-today-num' : ''}">${+c.day.slice(8)}</span>${pic}${got.length > 1 ? `<i class="lc-more">${got.length}</i>` : ''}${open ? '<i class="lc-dot"></i>' : ''}${look ? `<i class="lc-look">${iconSvg('camera', {size: 14})}</i>` : ''}</span></button>`;
      }).join('') + '</div>';
  }
  // 목록을 그린 뒤 부른다. 달력 요소는 늘 같은 것이라 다시 그려도 그림이 깜박이지 않는다.
  function place(slot) {
    if (!slot) return; const key = cal.contains(document.activeElement) ? document.activeElement : null, sel = key?.dataset.lcDay ? `[data-lc-day="${key.dataset.lcDay}"]` : key?.dataset.lcMonth ? `[data-lc-month="${key.dataset.lcMonth}"]` : '';
    if (cal.parentNode !== slot) slot.replaceChildren(cal); syncCal(); if (sel) cal.querySelector(sel)?.focus({preventScroll: true});
  }
  // 올리는 중 미리보기 그림은 다시 그려도 같은 요소를 옮겨 쓴다(깜박임 없음). 받은 사진 요소는 fillPhotos가 이미 그렇게 한다.
  const localPics = () => [...cal.querySelectorAll('[data-lc-day-shot] img[src^="blob:"]:not(.diary-photo img)')];
  function syncCal() { const kept = new Map(localPics().map(i => [i.src, i])); if (setHtml(cal, calHtml())) { for (const img of localPics()) if (kept.has(img.src)) img.replaceWith(kept.get(img.src)); fillPhotos(cal); } for (const s of cal.querySelectorAll('[data-lc-day-pic]')) { const n = noteOf(s.dataset.lcDayPic), el = n && kit.flat(`day:${s.closest('[data-lc-day]').dataset.lcDay}`, rowsOf(n), kit.noteLay(n)); if (el && s.firstChild !== el) s.replaceChildren(el); } }
  cal.addEventListener('error', e => { if (e.target.closest?.('[data-lc-day-shot]')) e.target.dataset.lost = ''; }, true); // 미리보기를 못 그리는 파일도 코디 그림으로
  cal.addEventListener('click', e => {
    const b = e.target.closest?.('button'); if (!b) return;
    if (b.dataset.lcMonth) { const next = shiftMonth(going || month || monthOf(todayKey()), +b.dataset.lcMonth); if (next <= monthOf(todayKey())) goMonth(next, b.dataset.lcMonth); }
    else if (b.dataset.lcDay) openDay(b.dataset.lcDay, null, b);
  });
  window.addEventListener('beforeunload', e => { if (saving()) { e.preventDefault(); e.returnValue = ''; } }); // 사진이 서버에 다 들어가기 전에 창을 닫으면 브라우저가 한 번 묻는다

  return {readMarks: () => readMarks(month || monthOf(todayKey())), any: () => shots().length > 0, place, paint: () => paint(), openNew: b => openDay(null, null, b), isOpen: () => !!W,
    open: id => { const day = noteDay(id); if (!day) return; month = monthOf(day); redraw(); openDay(day, id); },
    // 목록을 새로 읽은 뒤: 아직 서버에 없는 이번 기록을 다시 얹고(읽기가 저장보다 먼저 끝난 경우), 옷에 덜 적힌 입은 날을 맞춘다.
    loaded: before => { const back = before.filter(n => jobs.has(n.id) && !noteOf(n.id)); if (back.length) S.notes = [...back, ...S.notes]; for (const n of shots()) syncMarks(n.id); paint(); if (S.tab === 'outfit') linkMonth(month || monthOf(todayKey())); },
    reset: () => { for (const id of [...jobs.keys()]) forget(id); for (const got of cuts.values()) void got.then(x => x && URL.revokeObjectURL(x.url)); cuts.clear(); shownPics.clear(); drafts.clear(); fresh.clear(); swap.clear(); month = ''; going = ''; Object.assign(looks, {from: '', to: '', days: new Map(), flight: null}); looks.linked.clear(); cal.replaceChildren(); cal.lcHtml = ''; }};
}
