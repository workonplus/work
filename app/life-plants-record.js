// 생활 › 식물 [＋ 기록]·[수정] 판(요청 4187 12/20, 설계 docs/design/plants.md '기록 조각' 절). life-plants.js가 연다(화면 상태의 주인은 그쪽, 이 파일은 판 하나의 주인).
// 기록 하나 = 글·사진·영상 조각을 차례로 쌓은 것: [＋ 글][＋ 사진][＋ 영상]으로 원하는 것만 더하고, 끌어서(폰은 꾹 눌러)·Alt+↑↓로 차례를 바꾸고, ✕로 하나씩 뺀다.
// - 설명 없는 사진을 이어 더하면 한 묶음(note-timeline-pieces.mjs pieceBlocks — 기록 목록과 같은 묶기). 묶음 아래 설명 칸은 선택한 사진(처음에는 마지막 사진)의 것이다.
// - 날짜·표시·숫자는 기록 전체에 하나. 찍은 날 규칙은 photoTaken·photoDays(PLANTDATE) 그대로, 사진·영상에 같게 쓴다.
// - 뒤로가기·바깥 누르기로 닫혀도 쓰던 내용은 이번 접속 메모리에 남아, 다시 열면 이어 쓴다. 기기 저장 없음.
import {PLANT_MARKS, PLANT_DEF, photoDayText} from './life-plants-model.mjs';
import {attachPlantPhoto, attachPlantVideo, saveDayEntries} from './life-plants-data.js';
import {addNoteTimeline, editNoteTimeline, timelinePieces} from './note-timeline-data.js';
import {entryBody, notePhotoFiles, noteVideoFiles, livePhotoFiles, photoDays, MARKS_MAX} from './note-timeline-model.mjs';
import {piecesOf, pieceBlocks, movePiece, splitPieces, cleanPieces, isMedia} from './note-timeline-pieces.mjs';
import {isVideoFile, videoPicture, videoTime, VIDEO_MAX_BYTES, VIDEO_TOO_BIG} from './note-video.js';
import {photoTaken} from './photo-taken-model.mjs';
import {markIconHtml} from './note-timeline-icons.mjs';
import {readNoteDoc} from './basket-data.js';
import {photoElement} from './diary-data.js';
import {attachThumbPhotoMenu} from './photo-thumb-menu.js';
import {openBottomSheet} from './bottom-sheet.js';
import {mountReorder, dropIndexGrid} from './reorder-drag.js';
import {notify} from './small-notice.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const isImage = f => !!f && /^image\//.test(f.type || '');
const NAME = {text: '글', photo: '사진', video: '영상'};
const drafts = new Map(); // '식물 id:기록 id | new' → 닫힌 판의 쓰던 내용(F)
export const clearPlantDrafts = () => drafts.clear();

// ctx: {id, row(고칠 기록 | null), trigger, rt, today(), noteOf(id), inLine(id, job), merge(id, 노트 줄), setLog(id, fn), loadLog(id), logs()(살아 있는 기록들), isCurrent(), host}
export function openPlantRecord(ctx) {
  const {id, row = null, trigger = null, rt, today, noteOf, inLine, merge, setLog, loadLog, logs = () => undefined, isCurrent, host} = ctx;
  const note = noteOf(id); if (!note) return;
  const key = `${id}:${row?.id || 'new'}`, kept = drafts.get(key), draft = kept && (!row || kept.version === row.version) ? kept : null; drafts.delete(key);
  let seq = draft?.seq || 0; const keyed = p => ({...p, k: `p${++seq}`});
  // 판의 값 전부: 조각(list)·선택한 사진(at)·날짜·표시·숫자. picked = 사람이 날짜를 직접 골랐다(수정 판은 처음부터).
  const fresh = () => ({list: row ? piecesOf(row).map(keyed) : [keyed({t: 'text', text: ''})], at: null, day: row?.day || today(), picked: !!row, on: new Set(row?.marks || []), nums: Object.fromEntries(Object.entries(row?.nums || {}).map(([k, v]) => [k, String(v)])), version: row?.version});
  let F = draft || fresh(), busy = false, failed = [], done = false;
  const look = f => JSON.stringify([cleanPieces(f.list), f.picked && f.day, [...f.on], Object.entries(f.nums).filter(([k, v]) => v && f.on.has(k))]), start = look(fresh());
  const had = new Set(piecesOf(row).filter(isMedia).map(p => p.id)), marks = PLANT_MARKS.filter(m => !m.hidden), taken = new Map();

  const html = `<form class="lw-form" data-lr-form novalidate><div class="bottom-sheet-head lw-form-head"><b>${row ? '기록 수정' : '기록'}</b><button type="button" class="icon-btn" data-lr-close aria-label="닫기">✕</button><button type="submit" class="primary" data-lr-save>저장</button></div>`
    + '<p class="lp-when" data-lr-kept hidden>쓰던 내용을 이어 써요 <button type="button" class="row-act" data-lr-fresh>새로 쓰기</button></p>'
    + `<label class="lw-field"><span class="lw-label">날짜</span><input type="date" data-lr-day max="${today()}" min="2000-01-01" aria-label="날짜"></label>`
    + `<div class="lw-field"><span class="lw-label">표시</span><span class="lw-value lw-chips lp-wrap" role="group" aria-label="표시">${marks.map(m => `<button type="button" class="ds-chip${m.warn ? ' is-warn' : ''}" data-lr-mark="${esc(m.key)}">${markIconHtml(m.icon, 'lw-act-ico')}${esc(m.label)}</button>`).join('')}</span></div>`
    + marks.filter(m => m.num).map(m => `<label class="lw-field" data-lr-num-row="${esc(m.key)}"><span class="lw-label">${esc(m.label)}</span><span class="lw-unit"><input type="text" inputmode="decimal" data-lr-num="${esc(m.key)}" aria-label="${esc(m.label)}(${esc(m.unit || '')})" autocomplete="off"><em>${esc(m.unit || '')}</em></span></label>`).join('')
    + '<div class="lp-pieces" role="group" aria-label="글·사진·영상" data-lr-pieces></div>'
    + `<div class="lp-adds" role="group" aria-label="더하기"><button type="button" class="row-act" data-lr-add-text>＋ 글</button><button type="button" class="row-act" data-lr-add>＋ 사진</button>${timelinePieces() ? '<button type="button" class="row-act" data-lr-add-video>＋ 영상</button>' : ''}</div>`
    + '<details class="lw-more-box lp-had" data-lr-had><summary></summary><div class="lp-picks" role="group" aria-label="이 식물 사진 선택" data-lr-picks></div></details>'
    + '<input type="file" accept="image/*" multiple hidden data-lr-file><input type="file" accept="video/*" multiple hidden data-lr-video><p class="lp-when" data-lr-when role="status"></p><p class="lw-form-say" data-lr-say role="alert"></p><button type="button" class="row-act" data-lr-again hidden>다시 시도</button></form>';
  const sheet = openBottomSheet({id: 'lifeRecSheet', className: 'lw-sheet', label: row ? '기록 수정' : '기록', html, trigger, host, onClick: b => click(b), onClose: () => { reorder.destroy(); if (!done && isCurrent() && (busy || look(F) !== start)) drafts.set(key, Object.assign(F, {seq})); }});
  const p = sheet.panel; attachThumbPhotoMenu(p); const q = s => p.querySelector(s), box = q('[data-lr-pieces]'), dayIn = q('[data-lr-day]'), say = q('[data-lr-say]');
  const now = () => noteOf(id) || note, find = k => F.list.findIndex(x => x.k === k);

  // ---------- 그리기 ----------
  const xHtml = (x, name) => `<button type="button" class="icon-btn lp-x" data-lr-x="${x.k}" aria-label="${name} 빼기">✕</button>`;
  function paintPieces(focus = '') {
    const files = new Map([...notePhotoFiles(now()), ...noteVideoFiles(now())].map(f => [f.drive_file_id, f])), count = {};
    const label = x => `${NAME[x.t]} ${count[x.t] = (count[x.t] || 0) + 1}`;
    box.innerHTML = pieceBlocks(F.list).map(b => {
      if (b.t === 'text') { const x = b.items[0], name = label(x); return `<div class="lp-piece" data-reorder-id="${x.k}" data-lr-piece="text"><button type="button" class="icon-btn lp-grip" data-reorder-handle aria-label="${name} 옮기기, Alt와 위아래 화살표">⠿</button><textarea data-autogrow data-lr-text="${x.k}"${b.at === F.list.findIndex(y => y.t === 'text') ? ' data-lr-memo' : ''} rows="1" maxlength="1000" aria-label="${name}" placeholder="글">${esc(x.text)}</textarea>${xHtml(x, name)}</div>`; }
      const on = b.items.find(x => x.k === F.at) || b.items.at(-1);
      return `<div class="lp-group" data-lr-group="${b.t}"><div class="lp-tiles">${b.items.map(x => { const name = label(x), time = x.t === 'video' ? videoTime(x.ms) : ''; return `<span class="lp-tile" data-reorder-id="${x.k}" data-lr-piece="${x.t}"><button type="button" class="row-act lp-tile-btn" data-lr-tile="${x.k}" aria-label="${name}${time ? ` ${time}` : ''}, 누르면 설명, Alt와 위아래 화살표로 옮기기"${b.items.length > 1 ? ` aria-pressed="${x === on}"` : ''}></button>${x.t === 'video' ? `<span class="lp-tile-time" aria-hidden="true">▶${time ? ` ${time}` : ''}</span>` : ''}${xHtml(x, name)}</span>`; }).join('')}</div>`
        + `<textarea class="lp-cap-in" data-lr-cap="${on.k}" data-autogrow rows="1" maxlength="1000" aria-label="이 ${NAME[b.t]} 설명" placeholder="이 ${NAME[b.t]} 설명">${esc(on.memo || '')}</textarea></div>`;
    }).join('');
    for (const b of box.querySelectorAll('[data-lr-tile]')) {
      const x = F.list[find(b.dataset.lrTile)], file = files.get(x.id);
      if (!file) b.textContent = '없음'; else b.append(x.t === 'video' ? videoPicture(now(), x.id, {rt}) : photoElement(now(), file, 'small', {label: file.file_name || '사진', rt, link: false, retry: false}));
    }
    if (focus) box.querySelector(focus)?.focus({preventScroll: true});
  }
  function paintPicks() {
    const files = livePhotoFiles(now(), logs(), F.list.filter(x => x.t === 'photo').map(x => x.id)), on = new Set(F.list.map(x => x.id)), shown = q('[data-lr-picks]');
    q('[data-lr-had]').hidden = !files.length; q('[data-lr-had] summary').textContent = `이 식물 사진 ${files.length}장에서 선택`;
    const have = new Map([...shown.children].map(b => [b.dataset.lrPick, b]));
    shown.replaceChildren(...files.map(file => {
      let b = have.get(file.drive_file_id);
      if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'lp-pick'; b.dataset.lrPick = file.drive_file_id; b.setAttribute('aria-label', file.file_name || '사진'); b.append(photoElement(now(), file, 'small', {label: file.file_name || '사진', rt, link: false, retry: false})); }
      b.setAttribute('aria-pressed', String(on.has(file.drive_file_id))); return b;
    }));
  }
  function paintHead() {
    dayIn.value = F.day;
    // 표시는 서버 한도(MARKS_MAX)까지만: 옛 물·비료처럼 더는 못 고르는 표시도 그 기록에 남아 있으면 한도에 센다. 한도에 닿으면 안 고른 칩은 흐리게 눌리지 않는다.
    const old = (row?.marks || []).filter(k => !marks.some(m => m.key === k)).length, full = [...F.on].filter(k => marks.some(m => m.key === k)).length + old >= MARKS_MAX;
    for (const b of p.querySelectorAll('[data-lr-mark]')) { const on = F.on.has(b.dataset.lrMark); b.setAttribute('aria-pressed', String(on)); b.disabled = full && !on; }
    for (const r of p.querySelectorAll('[data-lr-num-row]')) { r.hidden = !F.on.has(r.dataset.lrNumRow); r.querySelector('input').value = F.nums[r.dataset.lrNumRow] || ''; }
  }
  const paint = focus => { paintPieces(focus); paintPicks(); void followPhotos(); };

  // ---------- 찍은 날 ----------
  const learn = files => Promise.all(files.filter(f => !taken.has(f.drive_file_id)).map(async f => { taken.set(f.drive_file_id, (await photoTaken(f)).day); }));
  const shots = () => F.list.filter(isMedia).map(x => ({id: x.id, day: taken.get(x.id) || null}));
  async function followPhotos() {
    await learn([...notePhotoFiles(now()), ...noteVideoFiles(now())]);
    const list = shots().filter(x => !had.has(x.id)), plan = photoDays(list, {today: today(), picked: F.picked ? F.day : null});
    if (!F.picked) dayIn.value = F.day = plan.day;
    q('[data-lr-when]').textContent = photoDayText(plan, list.map(x => x.day), F.picked ? F.day : null, {clips: F.list.filter(x => x.t === 'video' && !had.has(x.id)).length});
  }
  dayIn.addEventListener('input', () => { F.picked = true; F.day = dayIn.value; void followPhotos(); });

  // ---------- 조각 바꾸기 ----------
  // 사진·영상을 더하면 아직 아무것도 안 쓴 빈 글 칸은 치운다(사진만·영상만 기록에 빈 칸이 남지 않게).
  const addMedia = piece => { F.list = [...F.list.filter(x => x.t !== 'text' || x.text.trim()), keyed(piece)]; F.at = null; };
  function removePiece(k) {
    const at = find(k); if (at < 0) return;
    F.list = F.list.filter(x => x.k !== k); const next = F.list[at] || F.list[at - 1];
    paint(next ? (next.t === 'text' ? `[data-lr-text="${next.k}"]` : `[data-lr-tile="${next.k}"]`) : ''); if (!next) q('[data-lr-add-text]').focus({preventScroll: true});
  }
  function move(k, to) {
    const from = find(k); if (from < 0 || to < 0 || to >= F.list.length || from === to) return;
    F.list = movePiece(F.list, from, to); paintPieces(F.list[to].t === 'text' ? `[data-reorder-id="${k}"] .lp-grip` : `[data-lr-tile="${k}"]`);
  }
  box.dataset.reorderList = 'pieces';
  const reorder = mountReorder(p.querySelector('[data-lr-form]'), {whole: true, altStep: true, escape: true, wholeExcept: '.lp-x', scroller: () => p,
    ghost: (el, k) => { const x = F.list[find(k)]; return x?.t === 'text' ? x.text.trim().split('\n')[0].slice(0, 20) || '글' : NAME[x?.t]; },
    resolve: (x, y, dragEl) => {
      const items = [...box.querySelectorAll('[data-reorder-id]')].filter(el => el !== dragEl); if (!items.length) return null;
      const rects = items.map(el => { const r = el.getBoundingClientRect(); return {left: r.left, top: r.top, right: r.right, bottom: r.bottom, wide: el.dataset.lrPiece === 'text'}; });
      const index = dropIndexGrid(rects, x, y); return {listId: 'pieces', index, before: items[index], after: items.at(-1)};
    },
    onDrop: ({id: k, index}) => move(k, index), onStep: (k, dir) => move(k, find(k) + dir)});
  // 조각을 끄는 손짓이 '아래로 밀어 판 닫기'로 넘어가지 않게 하고(누름은 reorder 부품이 받은 뒤), 사진의 브라우저 기본 끌기를 막는다.
  const form = q('[data-lr-form]');
  for (const type of ['pointerdown', 'touchstart']) form.addEventListener(type, e => { if (e.target.closest?.('[data-reorder-id]') && !e.target.closest('textarea')) e.stopPropagation(); }, {passive: true});
  box.addEventListener('dragstart', e => e.preventDefault());
  box.addEventListener('input', e => {
    const t = e.target, x = F.list[find(t.dataset.lrText || t.dataset.lrCap)]; if (!x) return;
    if (t.dataset.lrText) x.text = t.value; else x.memo = t.value;
  });
  // 묶음 가운데 사진에 설명을 쓰면 거기서 묶음이 나뉜다. 쓰는 동안에는 그대로 두고 칸을 떠날 때 다시 그린다(누른 단추가 사라지지 않게 그 누름이 끝난 뒤).
  box.addEventListener('focusout', e => { if (!e.target.dataset.lrCap) return; setTimeout(() => { if (p.isConnected && box.querySelectorAll('[data-lr-group]').length !== pieceBlocks(F.list).filter(b => b.t !== 'text').length) { const a = document.activeElement, k = a?.dataset?.lrTile; paintPieces(k ? `[data-lr-tile="${k}"]` : ''); } }, 250); });

  // ---------- 올리기 ----------
  // 고른 파일을 이 식물 노트에 올린 뒤(기록은 노트에 붙은 것만 가리킴) 고른 차례대로 조각으로 더한다. 못 올린 것은 남겨 [다시 시도]로 이어 올린다.
  async function addFiles(files) {
    const good = files.filter(f => isImage(f) || (isVideoFile(f) && timelinePieces())), big = good.filter(f => isVideoFile(f) && f.size > VIDEO_MAX_BYTES), go = good.filter(f => !big.includes(f));
    if (!good.length) { say.textContent = timelinePieces() ? '사진이나 영상 파일만 넣을 수 있어요.' : '사진 파일만 넣을 수 있어요.'; return; }
    if (!go.length) { say.textContent = VIDEO_TOO_BIG; return; }
    if (busy) return;
    busy = true; failed = []; q('[data-lr-again]').hidden = true; q('[data-lr-save]').disabled = true;
    for (const [i, file] of go.entries()) {
      const clip = isVideoFile(file); say.textContent = `${clip ? '영상을' : '사진을'} 올리는 중이에요…${go.length > 1 ? ` ${i + 1}/${go.length}` : ''}`;
      try {
        const sent = await inLine(id, async () => { const got = await (clip ? attachPlantVideo : attachPlantPhoto)(id, file, {rt, isCurrent}); merge(id, got.row); merge(id, await readNoteDoc(id, rt)); return got; });
        taken.set(sent.fileId, sent.taken.day); if (!F.list.some(x => x.id === sent.fileId)) addMedia({t: clip ? 'video' : 'photo', id: sent.fileId, ...(sent.ms ? {ms: sent.ms} : {})});
        if (p.isConnected) { paintPieces(); paintPicks(); await followPhotos(); }
      } catch { failed.push(file); }
    }
    busy = false; q('[data-lr-save]').disabled = false; q('[data-lr-again]').hidden = !failed.length;
    const what = failed.every(isVideoFile) ? '영상' : failed.some(isVideoFile) ? '사진·영상' : '사진';
    say.textContent = failed.length ? `${what}${go.length > 1 ? ` ${failed.length}개` : ''}을 올리지 못했어요. 다시 시도해 주세요.` : big.length ? VIDEO_TOO_BIG : '';
  }
  for (const s of ['[data-lr-file]', '[data-lr-video]']) q(s).addEventListener('change', e => { const files = [...e.target.files || []]; if (files.length) void addFiles(files); });
  p.addEventListener('dragover', e => { if ([...e.dataTransfer?.types || []].includes('Files')) e.preventDefault(); });
  p.addEventListener('drop', e => { const files = [...e.dataTransfer?.files || []]; if (!files.length) return; e.preventDefault(); e.stopPropagation(); void addFiles(files); });

  // ---------- 누르기 ----------
  const openFile = s => { const input = q(s); input.value = ''; input.click(); };
  function click(b) {
    const d = b.dataset;
    if (b.matches('[data-lr-close]')) void sheet.close();
    else if (b.matches('[data-lr-fresh]')) { if (busy) return; F = fresh(); q('[data-lr-kept]').hidden = true; paintHead(); paint('[data-lr-memo]'); }
    else if (b.matches('[data-lr-add]')) openFile('[data-lr-file]');
    else if (b.matches('[data-lr-add-video]')) openFile('[data-lr-video]');
    else if (b.matches('[data-lr-again]')) void addFiles(failed);
    else if (b.matches('[data-lr-add-text]')) { const x = keyed({t: 'text', text: ''}); F.list = [...F.list, x]; paintPieces(`[data-lr-text="${x.k}"]`); }
    else if (d.lrX) removePiece(d.lrX);
    else if (d.lrTile) { F.at = d.lrTile; paintPieces(`[data-lr-cap="${d.lrTile}"]`); }
    else if (d.lrMark) { const on = !F.on.delete(d.lrMark); if (on) F.on.add(d.lrMark); paintHead(); if (on) q(`[data-lr-num="${d.lrMark}"]`)?.focus({preventScroll: true}); }
    else if (d.lrPick) { const x = F.list.find(y => y.id === d.lrPick); if (x) F.list = F.list.filter(y => y !== x); else addMedia({t: 'photo', id: d.lrPick}); paint(); }
  }
  p.addEventListener('input', e => { if (e.target.dataset.lrNum) F.nums[e.target.dataset.lrNum] = e.target.value; });
  p.addEventListener('keydown', e => { const k = e.target.dataset?.lrTile; if (k && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); removePiece(k); } });

  // ---------- 저장 ----------
  q('[data-lr-form]').addEventListener('submit', async e => {
    e.preventDefault(); if (busy) return;
    busy = true; await followPhotos(); busy = false;
    const pieces = cleanPieces(F.list), input = {day: F.day, marks: [...marks.map(m => m.key).filter(k => F.on.has(k)), ...(row?.marks || []).filter(k => !marks.some(m => m.key === k))], nums: F.nums}; // 옛 표시(물·비료 등 더는 못 고르는 것)는 고쳐도 그대로 남긴다
    // 찍은 날이 다른 사진·영상은 날짜마다 기록 하나로 나눈다. 표시·숫자·글은 날짜 칸의 날 기록에만, 설명은 그 사진을 따라간다.
    const rest = F.picked ? [] : photoDays(shots(), {today: today()}).groups.filter(g => g.day !== F.day), {stay, days} = splitPieces(pieces, rest);
    const ctx2 = {today: today(), def: PLANT_DEF, photoIds: notePhotoFiles(now()).map(f => f.drive_file_id), videoIds: noteVideoFiles(now()).map(f => f.drive_file_id)};
    let bodies; try { bodies = [{...input, pieces: stay}, ...days].map(x => entryBody(x, ctx2)); } catch (error) { say.textContent = error.message; return; }
    busy = true; q('[data-lr-save]').disabled = true; say.textContent = '';
    try {
      if (!row && pieces.some(isMedia)) {
        const {rows, saved} = await inLine(id, () => saveDayEntries(id, bodies, rt)); if (rows) setLog(id, () => rows);
        if (!saved) { busy = false; q('[data-lr-save]').disabled = false; say.textContent = `그 날짜 기록에 이미 있는 ${pieces.some(x => x.t === 'photo') ? '사진' : '영상'}이에요.`; return; }
      } else {
        const saved = row ? await editNoteTimeline(row, bodies[0], rt) : await addNoteTimeline(id, bodies[0], rt);
        setLog(id, rows => row ? rows.map(r => r.id === saved.id ? saved : r) : [saved, ...rows]);
      }
      done = true; drafts.delete(key);
      await sheet.close({focus: false}); notify(row ? '기록을 수정했어요.' : bodies.length > 1 ? `${bodies.length}일로 나눠 넣었어요.` : '기록을 더했어요.', {record: false});
    } catch (error) {
      busy = false; q('[data-lr-save]').disabled = false; say.textContent = error?.message || '기록을 저장하지 못했어요.';
      if (error?.code === 'timeline_changed' || bodies.length > 1) void loadLog(id); // 나눠 넣다 멈췄으면 이미 들어간 날을 보인다
    }
  });

  q('[data-lr-kept]').hidden = !draft;
  paintHead(); paint();
  (q('[data-lr-memo]') || q('[data-lr-tile]'))?.focus({preventScroll: true});
}
