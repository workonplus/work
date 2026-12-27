// MIND-한장(결정 docs/design/approved/mind-onepage.md): 하루 기록이 보이는 그날 마음 — 읽기·받아 두기·원본 열기.
// 원본은 마음챙김 하나다. 하루 기록 글에 복사하지 않고 그날 것만 읽어 줄로 보인다(diary.js '이날 마음', diary-day-lines.js '그날 줄'의 종류 '마음').
// - 전체 기능 작업공간에서만 부른다(부르는 쪽이 하루 기록 [그날 줄] 탭과 같은 조건으로 막고, 서버(RLS)도 주인·기능을 다시 본다). 받은 말·답 글은 읽지 않는다.
// - 하루 기록 잠금·앱 전체 잠금이 걸린 동안(잠금 설정을 아직 모를 때도)은 읽지 않고, 받아 둔 것도 버린다. 판정은 feature-lock.js 한 곳.
// - 받아 둔 그날 것은 이 접속 동안 메모리에만. 마음챙김에서 무엇이든 저장·삭제하면(kptu:mind-rows) 버리고, 다시 들어온 날은 뒤에서 한 번 더 확인한다. 기기 저장 없음.
import {readMindDay} from './mind-data.js';
import {dayMindLines} from './mind-model.mjs';

const FRESH_MS = 30 * 1000, KEEP = 40;
const kept = new Map(); // 사람:작업공간|날 → {p, at, lines, failed}
const scopeOf = rt => { const c = rt?.context?.read?.() || {}; return `${c.user?.id || ''}:${c.workspace?.id || ''}`; };
export const mindShut = () => { const lock = window.KPTUFeatureLock; return !!lock && (lock.appLocked?.() === true || lock.hides?.('diary') === true); };

/** 받아 둔 그날 줄(아직이면 null). */
export const heldLines = (day, rt = window.KPTURuntime) => (mindShut() ? [] : kept.get(`${scopeOf(rt)}|${day}`)?.lines ?? null);
/** 그날 줄을 읽는다. 받아 둔 것이 새것이면 그대로. 돌려줌 {lines, failed} — 못 읽으면 lines는 받아 둔 것(없으면 빈 목록). */
export function readLines(day, rt = window.KPTURuntime) {
  if (mindShut()) { kept.clear(); return Promise.resolve({lines: [], failed: false}); }
  const key = `${scopeOf(rt)}|${day}`, had = kept.get(key);
  if (had && (!had.lines || Date.now() - had.at < FRESH_MS)) return had.p;
  const read = {at: Date.now(), lines: had?.lines ?? null, p: null};
  read.p = readMindDay(day, rt).then(got => { read.lines = dayMindLines(got); return {lines: read.lines, failed: false}; })
    .catch(error => { console.error('mind day', error?.name || 'Error'); if (kept.get(key) === read) kept.delete(key); return {lines: read.lines || [], failed: true}; })
    .then(got => (mindShut() ? {lines: [], failed: false} : got));
  kept.delete(key); kept.set(key, read);
  while (kept.size > KEEP) kept.delete(kept.keys().next().value);
  return read.p;
}
export const forgetLines = () => kept.clear();
/** 마음챙김의 그 기록을 펼친다. 뒤로가기 한 번이면 떠난 자리(라우터 openFrom). */
export async function openMindRecord(kind, ref) {
  const router = window.KPTURouter;
  if (!ref || !router?.openFrom) return false;
  return router.openFrom('mind', async () => (await import('./mind.js')).openRecord(kind, ref));
}
window.addEventListener('kptu:mind-rows', forgetLines);
window.addEventListener('kptu:feature-lock-changed', () => { if (mindShut()) forgetLines(); });
