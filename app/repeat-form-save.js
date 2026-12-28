// 습관 만들기·설정의 [저장]과 [휴지통으로](home-repeat.js에서 그대로 떼어 냄, 동작 같음 — 첫 화면 용량을 지키려고 2026-12-28). 습관 창·화면을 열 때 불러온다.
// 상태 주인과 그리기는 home-repeat.js 그대로다. ctx: {S(습관·기록 상태), rt, sheet(): 열린 창, active(), draw·paintSheet·render, closeField, reloadTrash, saveShape(기록 방식 바꾸기), walkMade(): 걷기를 새로 만듦}
import {trackDraft} from './repeat-model.mjs';
import {createTrack, updateTrack, trashTrack, REPEAT_TRASH_KIND} from './repeat-data.js';
import {isWalk} from './repeat-steps-model.mjs';
import {notify} from './small-notice.js';

const SAVE_FAIL = '저장하지 못했어요.';
export function createFormSave({S, rt, sheet, active, draw, paintSheet, render, closeField, reloadTrash, saveShape, walkMade}) {
  // 설정 화면 [저장]: 이름·주 n회·자주·하루 목표만 바꾼다(모양은 그대로, 표 고치기 한 번). 검사는 repeat-model trackDraft(서버 검사와 같은 범위).
  async function saveEdit() {
    const form = sheet()?.form; if (form?.mode !== 'edit') return;
    const t = S.tracks.find(x => x.id === form.id); if (!t) return;
    const got = trackDraft(form.view.editValue(t, form.draft));
    if (got.error) { form.error = got.error; paintSheet(); return; }
    const save = sheet().panel.querySelector('[data-hv-ed-save]'); if (save) save.disabled = true;
    try {
      const row = await updateTrack(t.id, got.value, rt);
      S.tracks = S.tracks.map(x => (x.id === row.id ? row : x));
      if (sheet()?.form === form) sheet().form = null;
      draw(); paintSheet();
      sheet()?.panel.querySelector(`[data-repeat-edit="${CSS.escape(t.id)}"]`)?.focus({preventScroll: true});
    } catch {
      if (sheet()?.form === form) { form.error = SAVE_FAIL + ' 다시 눌러 주세요.'; paintSheet(); }
    }
  }
  async function saveForm() {
    const form = sheet()?.form; if (!form) return;
    const d = form.draft, err = sheet().panel.querySelector('[data-repeat-form-err]');
    const fields = Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, k === 'number_unit' ? (v || true) : v]));
    const got = trackDraft({...d, fields});
    if (got.error) { if (err) err.textContent = got.error; return; }
    if (d.shape === 'steps' && active().some(isWalk)) { if (err) err.textContent = '걸음 수 습관은 하나만 만들 수 있어요.'; return; }
    const save = sheet().panel.querySelector('[data-repeat-form-save]'); if (save) save.disabled = true;
    let made = false;
    try {
      const was = form.mode === 'edit' ? S.tracks.find(t => t.id === form.id) : null;
      if (was && was.shape !== d.shape) {
        const done = await saveShape(was, d.shape, got.value, save);
        if (!done) { if (save?.isConnected) save.disabled = false; return; }
      } else if (was) {
        const row = await updateTrack(form.id, got.value, rt);
        S.tracks = S.tracks.map(t => (t.id === row.id ? row : t));
      } else {
        const sort = S.tracks.reduce((m, t) => Math.max(m, t.sort || 0), 0) + 1;
        const row = await createTrack({...got.value, shape: d.shape, sort}, rt);
        S.tracks = [...S.tracks, row];
        made = isWalk(row);
      }
      if (sheet()) sheet().form = null;
      draw(); paintSheet();
      if (made) walkMade();
      if (sheet()?.page && form.mode === 'new') [...sheet().panel.querySelectorAll('[data-repeat-card-item]')].at(-1)?.scrollIntoView({block: 'nearest'});
    } catch {
      if (save?.isConnected) save.disabled = false;
      if (err?.isConnected) err.textContent = SAVE_FAIL + ' 다시 눌러 주세요.';
    }
  }
  // [삭제]: 묻지 않고 휴지통으로(되살릴 수 있으므로 — trash-standard 3-4), 알림 [되돌리기] = 공용 되살리기 길(app_trash_restore 'repeat_track').
  // 화면에서 먼저 빼고 서버는 뒤에서(RC7-01) — 실패하면 그 항목·했음·기록 줄을 제자리로 되돌리고 알린다.
  async function trashOne(id) {
    const t = S.tracks.find(x => x.id === id); if (!t) return;
    const was = {tracks: S.tracks, checks: S.checks.get(id), entries: S.entries};
    S.tracks = S.tracks.filter(x => x.id !== id);
    S.checks.delete(id);
    S.entries = S.entries.filter(e => e.track_id !== id);
    if (S.field === id) closeField();
    if (sheet()) sheet().form = null;
    draw(); paintSheet();
    try {
      await trashTrack(id, rt);
    } catch {
      if (!S.tracks.some(x => x.id === id)) { S.tracks = was.tracks; if (was.checks) S.checks.set(id, was.checks); S.entries = was.entries; draw(); paintSheet(); }
      notify('습관을 삭제하지 못했어요.', {error: true});
      return;
    }
    void reloadTrash();
    notify(`'${t.name}'과(와) 기록을 휴지통으로 옮겼어요.`, {deleted: true, label: `'${t.name}' 삭제`, undo: async () => {
      const {restoreFromTrashKind} = await import('./trash-rpc.js');
      const r = await restoreFromTrashKind(REPEAT_TRASH_KIND, id, rt);
      if (!r.ok) throw new Error(r.message);
      S.status = 'idle'; render(S.day);
      void reloadTrash();
      return {silent: true};
    }});
  }
  return {saveEdit, saveForm, trashOne};
}
