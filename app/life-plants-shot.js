// 생활 › 식물 기록 줄의 사진 한 장 [삭제](요청 4942번): 여러 장 중 그 한 장만 이 기록에서 뺀다. 원드라이브 원본·공용 사진 파일·노트 첨부는 지우지 않는다(여러 기능이 같은 원본을 씀).
// 길은 하나(remove): 공용 사진 메뉴(우클릭·꾹 누르기), 사진에 초점 둔 Delete 키, 크게 보기 ⋯·Delete 키. 묻지 않고 지우고 알림 [되돌리기](기준표 K1).
// 글·표시·영상이 남으면 기록 줄은 그대로, 아무것도 안 남으면 그 기록을 휴지통으로. 뺀 사진이 대표 사진이면 남은 기록의 가장 최근 사진이 대표, 남은 것이 없으면 대표 없음(metadata.plant_cover_off) — 되돌리면 함께 돌아온다.
// 화면 상태의 주인은 life-plants.js — 여기는 서버 쓰기와 그 결과를 넘기는 일만 한다. 기기 저장 없음.
import {editNoteTimeline, trashNoteTimeline, restoreNoteTimeline} from './note-timeline-data.js';
import {notePhotoFiles, groupByDay, plantCover, coverOff} from './note-timeline-model.mjs';
import {piecesOf, packPieces, dropPhoto, putPhotoBack} from './note-timeline-pieces.mjs';
import {moveFirst, setCoverOff} from './life-plants-data.js';
import {notify} from './small-notice.js';

const rowBody = (row, list) => ({day: row.day, marks: row.marks || [], nums: row.nums || {}, ...packPieces(list)});

// ctx: {rt, box(상세 칸), noteOf(id), openId(), logs(id), inLine(id, job), setLog(id, fn), loadLog(id), moved(id, 노트 줄)(대표 사진을 옮긴 뒤)}
export function createPlantShots({rt, box, noteOf, openId, logs, inLine, setLog, loadLog, moved}) {
  const rowOf = (id, rowId) => logs(id).find(r => r.id === rowId);
  // 노트에서 이미 빠진 사진 번호는 빼고 쓴다(서버가 첨부에 없는 번호를 거절한다).
  const listOf = (id, row) => { const on = new Set(notePhotoFiles(noteOf(id)).map(f => f.drive_file_id)); return piecesOf(row).filter(p => p.t !== 'photo' || on.has(p.id)); };
  const put = (id, saved) => setLog(id, rows => rows.map(r => r.id === saved.id ? saved : r));
  async function cover(id, job) {
    try { moved(id, await job()); return true; }
    catch { notify('대표 사진은 바꾸지 못했어요.', {error: true, record: false}); return false; }
  }
  // 삭제한 사진이 대표였으면: 남은 기록 중 가장 최근 사진이 대표, 남은 기록 사진이 없으면 대표 없음. 돌려줌 = 되돌릴 일(바꾼 게 없으면 null).
  async function changeCover(id, fileId) {
    const note = noteOf(id);
    if (plantCover(note)?.drive_file_id !== fileId || logs(id).some(r => (r.photo_files || []).includes(fileId))) return null;
    const on = notePhotoFiles(note).map(f => f.drive_file_id);
    const next = groupByDay(logs(id)).flatMap(g => g.rows).flatMap(r => r.photo_files || []).find(f => on.includes(f));
    if (next) return await cover(id, () => moveFirst(id, next, rt)) ? () => cover(id, () => moveFirst(id, fileId, rt)) : null;
    const add = on.filter(f => !coverOff(note).includes(f));
    return await cover(id, () => setCoverOff(id, {add}, rt)) ? () => cover(id, () => setCoverOff(id, {remove: add}, rt)) : null;
  }
  // 그 사이 다른 곳에서 바뀌었으면 한 번 다시 읽고 다시 한다.
  async function retry(id, job) {
    try { return await job(); } catch (error) { if (error?.code !== 'timeline_changed') throw error; await loadLog(id); return job(); }
  }
  async function drop(id, rowId, fileId) {
    const done = await retry(id, async () => {
      const row = rowOf(id, rowId); if (!row) return null;
      const before = listOf(id, row), after = dropPhoto(before, fileId); if (!after) return null;
      if (!after.length && !row.marks?.length) { await trashNoteTimeline(rowId, rt); setLog(id, rows => rows.filter(r => r.id !== rowId)); return {before, after, trashed: true}; }
      put(id, await editNoteTimeline(row, rowBody(row, after), rt)); return {before, after, trashed: false};
    });
    if (!done) return false;
    const uncover = await changeCover(id, fileId);
    const undo = () => inLine(id, async () => {
      if (done.trashed) { const back = await restoreNoteTimeline(rowId, rt); setLog(id, rows => [back, ...rows.filter(r => r.id !== back.id)]); }
      else await retry(id, async () => {
        const now = rowOf(id, rowId); if (!now) throw new Error('기록을 찾지 못했어요.');
        put(id, await editNoteTimeline(now, rowBody(now, putPhotoBack(listOf(id, now), done.before, done.after, fileId)), rt));
      });
      await uncover?.();
    });
    notify('사진 1장을 삭제했어요.', {deleted: true, label: '사진 삭제', undo});
    return true;
  }
  // 지운 뒤 초점이 사라졌으면 그 줄의 다음 사진(없으면 줄)으로 — 키보드로 이어서 볼 수 있게.
  function refocus(rowId, at) {
    if (document.activeElement && document.activeElement !== document.body) return;
    const row = box.querySelector(`[data-lp-item="${CSS.escape(rowId)}"]`), pics = row?.querySelectorAll('[data-lp-photo]') || [];
    (pics[Math.min(at, pics.length - 1)] || row)?.focus({preventScroll: true});
  }
  function remove(rowId, fileId, at = 0) {
    const id = openId(); if (!id) return Promise.resolve(false);
    return inLine(id, () => drop(id, rowId, fileId)).then(ok => { if (ok && openId() === id) refocus(rowId, at); return ok; },
      error => { notify(error?.message || '사진을 삭제하지 못했어요.', {error: true, record: false}); return false; });
  }
  const placeOf = button => {
    const item = button.closest('[data-lp-item]'), at = [...item.querySelectorAll('[data-lp-photo]')].indexOf(button);
    return {rowId: item.dataset.lpItem, fileId: button.dataset.lpPhoto, at};
  };
  const removeAt = button => { const p = placeOf(button); return remove(p.rowId, p.fileId, p.at); };

  // 공용 사진 메뉴(photo-thumb-menu.js)의 [삭제]: 기록 줄 사진일 때만 함수를 준다.
  function removeOf(el) {
    const button = el.closest('[data-lp-photo]'); if (!button?.closest('[data-lp-item]')) return null;
    const p = placeOf(button); return () => void remove(p.rowId, p.fileId, p.at);
  }
  box.addEventListener('keydown', e => {
    const button = e.key === 'Delete' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.target.closest?.('[data-lp-photo]');
    if (button) { e.preventDefault(); void removeAt(button); }
  });

  // 크게 보기 ⋯: 누른 사진의 기록 줄에서, 넘겨 본 사진은 그 사진이 든 기록 줄에서 뺀다.
  function viewActions(button) {
    const id = openId(), from = placeOf(button);
    return file => {
      const fileId = file.drive_file_id, has = r => (r.photo_files || []).includes(fileId);
      const row = fileId === from.fileId ? rowOf(id, from.rowId) : logs(id).find(has);
      return row && has(row) ? [{label: '삭제', deleteKey: true, run: () => remove(row.id, fileId)}] : [];
    };
  }
  return {removeOf, viewActions};
}
