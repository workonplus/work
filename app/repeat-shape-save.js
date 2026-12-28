// 습관의 기록 방식(모양)을 바꿔 저장한다(요청 4270). home-repeat.js가 그때만 불러온다 — 첫 화면에 싣지 않는다. S·sheet()는 그 화면의 상태다.
import {shapeOf} from './repeat-model.mjs';
import {reshapeTrack} from './repeat-data.js';
import {notify, askConfirm} from './small-notice.js';

// 모양 바꾸기: 서버에 한 번 묻고(바뀌지 않음), 다른 모양 기록 줄이 있으면 확인 한 번 → 그 수를 실어 다시 부른다.
// 취소면 아무것도 바뀌지 않는다(고치기 칸은 열린 그대로). 바뀌면 그 줄은 화면에서도 빼고, 알림 [되돌리기] = 옛 값 + 그 줄 되살리기.
export async function saveShape({S, rt, sheet, render, draw, paintSheet, closeField}, was, shape, value, anchor) {
  const err = () => sheet()?.panel.querySelector('[data-repeat-form-err]');
  const call = (trash, restoreAt = null, base = was, to = shape, v = value) => reshapeTrack(base.id, {updatedAt: base.updated_at, shape: to, value: v, trash, restoreAt}, rt);
  let r = await call(null);
  if (r.status === 'confirm') {
    const ok = await askConfirm(anchor, {text: `'${was.name}' 기록 ${r.count}줄은 새 기록 방식과 맞지 않아요. 휴지통으로 보내고 바꿀까요?`, note: '알림의 [되돌리기]로 바로 되살릴 수 있어요.', ok: '휴지통으로 보내고 바꾸기', danger: true});
    if (!ok) return false;
    r = await call(r.count);
  }
  if (r.status !== 'ok') {
    const e = err(); if (e) e.textContent = r.status === 'stale' ? '다른 곳에서 먼저 바뀌었어요. 다시 불러왔어요.' : '그 사이 기록이 늘었어요. 다시 눌러 주세요.';
    if (r.status === 'stale') { if (sheet()) sheet().form = null; S.status = 'idle'; render(S.day); }
    return false;
  }
  const row = r.track, trashedAt = r.trashed_at || null;
  S.tracks = S.tracks.map(t => (t.id === row.id ? row : t));
  if (r.trashed) S.entries = S.entries.filter(e => e.track_id !== row.id || e.kind === row.shape);
  if (S.field === row.id) closeField();
  const back = {name: was.name, cadence: was.cadence, per_week: was.per_week ?? null, weekdays: was.weekdays ?? null, fields: was.fields || {}};
  notify(`'${row.name}' 기록 방식을 ${shapeOf(row.shape).name}(으)로 바꿨어요.${r.trashed ? ` 기록 ${r.trashed}줄은 휴지통으로 보냈어요.` : ''}`, {
    label: `'${row.name}' 기록 방식 바꾸기`,
    undo: async () => {
      const now = S.tracks.find(t => t.id === row.id) || row;
      const u = await call(null, trashedAt, now, was.shape, back);
      if (u.status !== 'ok') throw new Error('되돌리지 못했어요.');
      S.tracks = S.tracks.map(t => (t.id === row.id ? u.track : t));
      if (u.restored) { S.status = 'idle'; render(S.day); } else { draw(); paintSheet(); }
      return {silent: true};
    }});
  return true;
}
