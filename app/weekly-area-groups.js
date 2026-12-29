// WEEKLY-요약표사업관리마감: 요약표 첫 칸(양식 묶음)을 '자기 화면이 한글 파일 상자를 열지 않아도' 알아내는 공용 읽기 하나.
// 주간 보고(journal-hwpx.js)는 그 주 바탕을 연 상자에서 같은 draft.areaGroups 로 묶음을 얻는다. 사업 관리 화면에는 그 상자가 없으므로
// 같은 바탕 찾기(weekly-base.js findBase·openWeekBase)와 같은 묶음 계산(weekly-hwpx/draft.mjs areaGroups)을 이 모듈이 한 번 돌려 준다.
// 쓰는 쪽(team.js)이 묻는 것은 셋뿐이다 — pending(week) 아직 기다려야 하나 / failed(week) 읽지 못했나 / groups(week, names) 묶음 Map 또는 null.
// 요약표 부품(weekly-summary-table.js)은 기다리는 동안 표 구조를 그리지 않고, 오면 처음부터 묶음 모양으로 한 번에 그린다.
// 읽기만 한다 — 어떤 자료도 만들거나 고치지 않는다(임시저장 행도 읽기만). 브라우저 저장소 없음. 글은 로그에 쓰지 않는다.
import {openWeekBase, findBase} from './weekly-base.js';
import {engineForm} from './weekly-engine-form.js';
import {readWeekDraft, readCarriedPlaces} from './weekly-draft-store.js';
import {readExtras} from './weekly-feedback.mjs';
import {reportDay} from './journal-data.js';
import {groupsOfRows, savedRows, confirmedRows, proposedRows} from './weekly-area-group-rows.mjs';

const encode = encodeURIComponent;
const lastWeek = week => new Date(Date.parse(`${week}T00:00:00Z`) - 7 * 86400000).toISOString().slice(0, 10);

// 내 이름(프로필 표시 이름, 없으면 로그인 정보의 이름). 한글 파일 상자(journal-hwpx.js readContext)도 이 한 곳을 쓴다.
export async function readMyName(rt = window.KPTURuntime) {
  const c = rt.context.read(), user = c?.user?.id;
  const rows = user ? await rt.api(`/rest/v1/app_profiles?user_id=eq.${encode(user)}&select=display_name&limit=1`).catch(() => []) : [];
  return String(rows?.[0]?.display_name || c?.user?.user_metadata?.display_name || '').trim();
}

// 한 주의 묶음을 읽는다 → {status:'ready', rows, places}(서버 첫 초안 칸에서) | {status:'ready', team, me, draft, places}(바탕을 열어서)
//   | {status:'none'}(바탕 없음) | {status:'unknown'}(savedOnly 인데 서버 칸으로는 모름) | 던짐(읽지 못함).
// PF2-요약표빠르게: 바탕 파일(드라이브 받기 수백 KB + 한글 파일 풀기)을 열기 전에, 서버에 이미 있는 그 주 첫 초안 칸(draft.proposed — 주간 보고
// 상자가 그 주 바탕을 처음 열 때 저장)을 먼저 본다. 그 칸이 지금 바탕 파일에서 만든 것이면 칸 열쇠(첫 칸›세부 과제)가 곧 양식의 내 줄이라
// 파일을 열지 않고 같은 계산(weekly-area-group-rows.mjs)으로 묶음을 낸다. 서버 읽기 셋(바탕 찾기·그 주 임시저장·이어 쓰는 자리)은 한꺼번에 시작한다.
// 이번 주 칸이 아직 없으면 지난주 칸: 지난주에 Web2가 만든 확정 파일(draft.confirmed.document_id)이 곧 이번 주 바탕이면 그 파일의 내 줄 = 지난주 칸 열쇠.
// 둘 다 아니면(손으로 고친 수정본·다른 사람 확정본이 바탕 등) 예전처럼 바탕을 연다(주간 보고 상자가 그 주를 열면 다음부터는 칸으로).
// onGuess(read): 칸이 지금 바탕에서 만든 것인지는 모르지만 저장된 첫 초안(이번 주, 없으면 지난주)이 있으면, 파일을 열기 전에 그 칸의 묶음을 먼저 준다 —
// 양식 첫 칸은 주마다 거의 그대로라 표를 바로 그리고, 파일을 연 뒤 다를 때만 맞춘다(파일 받기·한글 파일 변환을 기다리지 않게).
async function openWeek(rt, week, loadLib, {savedOnly = false, onGuess = null} = {}) {
  const day = reportDay(week);
  const formP = savedOnly ? null : engineForm(rt);
  formP?.catch(() => {});
  const foundP = findBase(rt, day);
  const savedP = readWeekDraft(week, rt).catch(() => null);
  const carriedP = readCarriedPlaces(week, rt).catch(() => null);
  const prevP = readWeekDraft(lastWeek(week), rt).catch(() => null); // 이번 주 칸이 아직 없을 때(그 주 주간 보고를 아직 안 엶): 지난주 확정 파일 = 이번 주 바탕이면 지난주 칸
  const [found, saved, carried, prev] = await Promise.all([foundP, savedP, carriedP, prevP]);
  if (!found?.doc) return {status:'none'};
  const extras = readExtras(saved?.row?.draft);
  const places = (extras.places ?? carried)?.map ?? null;
  const prevDraft = prev?.row?.draft ?? null;
  const rows = savedRows(extras.proposed, found.doc.id) ?? confirmedRows(prevDraft, readExtras(prevDraft).proposed, found.doc.id);
  if (rows) return {status:'ready', rows, places};
  const old = [extras.proposed, readExtras(prevDraft).proposed].map(proposedRows).find(r => r?.length) ?? null;
  const guess = old ? {status:'ready', rows:old, places} : null;
  if (savedOnly) return {status:'unknown', guess};
  if (guess) onGuess?.(guess);
  const nameP = readMyName(rt);
  nameP.catch(() => {});
  const [form, mods] = await Promise.all([formP, loadLib()]);
  if (form.status === 'readFailed') throw new Error('form');
  let engine = null;
  try {
    const toHwpx = async (bytes, name) => { engine ||= mods.createEngine(); return engine.toHwpx(bytes, name); };
    const base = await openWeekBase({rt, day, mods:{draft:mods.draft, drive:mods.drive}, toHwpx, profile:form.profile ?? undefined, cellsOf:() => new Map(), found:Promise.resolve(found)});
    if (base.status === 'none') return {status:'none'};
    if (base.status !== 'ok') throw new Error(base.status);
    const who = mods.draft.resolveMe(base.team, await nameP);
    return {status:'ready', team:base.team, me:who.me, date:mods.draft.reportDate(day), draft:mods.draft, places};
  } finally { engine?.close(); }
}

// onChange(week): 한 주의 읽기가 끝났을 때(성공이든 실패든) — 쓰는 쪽이 요약표를 다시 불러 그리게 한다.
// forget(): 화면을 떠날 때. 이미 읽은 묶음은 지우지 않고 '묵은 것'으로 표시한다 — 다시 들어오면 그 묶음으로 바로 그리고(기다림 없음),
// 뒤에서 새로 읽어 양식이 바뀌었으면 그때만 표를 다시 맞춘다(읽지 못했던 주는 지워서 다시 시도).
export function createWeekGroupSource({rt = null, onChange = () => {}, load = null, savedOnly = false} = {}) {
  const weeks = new Map(); // 주(월요일 날짜) → {status:'loading'|'ready'|'none'|'failed', read, stale}
  let lib = null;
  const loadLib = () => lib ||= Promise.all([import('./weekly-hwpx/draft.mjs'), import('./hwp-drive.js'), import('./hwp-engine.js')]).then(([draft, drive, eng]) => ({draft, drive, createEngine:eng.createEngine}));
  const same = (a, b) => a?.status === b?.status && (a?.status !== 'ready' || (a.me === b.me && a.date === b.date && JSON.stringify([a.rows, a.team, a.places]) === JSON.stringify([b.rows, b.team, b.places])));
  function start(week, entry) {
    let early; const guessed = new Promise(r => { early = r; });
    // 먼저 쓸 묶음이 왔다(파일은 뒤에서 계속 여는 중): 기다림을 끝내고 그것으로 그린다. 이미 보여 준 묶음이 있으면 쓰지 않는다.
    const onGuess = read => {
      if (weeks.get(week) !== entry || entry.shown) return;
      entry.read = read; entry.shown = read; entry.status = 'ready'; entry.refreshing = true; early();
    };
    const done = (load ? load(week, {onGuess}) : openWeek(rt ?? window.KPTURuntime, week, loadLib, {savedOnly, onGuess}))
      .then(read => {
        if (weeks.get(week) !== entry) return;
        const changed = !entry.shown || !same(entry.shown, read);
        entry.read = read; entry.shown = read; entry.status = read?.status === 'ready' ? 'ready' : read?.status === 'unknown' ? 'unknown' : 'none'; entry.stale = false;
        entry.quiet = !changed;
      }, () => {
        if (weeks.get(week) !== entry) return;
        if (entry.shown) { entry.stale = false; entry.quiet = true; return; } // 새로 읽지 못해도 이미 보여 준 묶음은 그대로 둔다
        entry.status = 'failed'; entry.quiet = false;
      })
      .finally(() => { entry.refreshing = false; if (weeks.get(week) === entry && !entry.quiet) onChange(week); });
    entry.promise = Promise.race([done, guessed]);
    return entry.promise;
  }
  function ensure(week) {
    if (!week) return null;
    const known = weeks.get(week);
    if (known) {
      if (known.stale && !known.refreshing) { known.refreshing = true; void start(week, known); }
      return known.promise;
    }
    const entry = {status:'loading', read:null, shown:null, stale:false, quiet:false, refreshing:false, promise:null};
    weeks.set(week, entry);
    return start(week, entry);
  }
  // 미리 열기(open-ahead.mjs): 서버에 저장된 칸만 읽어(바탕 파일은 열지 않음) 묶음을 알면 '묵은 것'으로 둔다 — 들어오면 그것으로 바로 그리고 ensure가 뒤에서 새로 읽는다.
  // 저장된 칸으로 모르거나 읽지 못했으면 두지 않는다(들어올 때 전처럼 처음부터). 그사이 화면이 읽기 시작했으면 그쪽이 주인이다.
  async function peek(week) {
    if (!week || weeks.has(week)) return;
    const read = await (load ? load(week, {savedOnly:true}) : openWeek(rt ?? window.KPTURuntime, week, loadLib, {savedOnly:true})).catch(() => null);
    const known = read?.status === 'unknown' ? read.guess : read;
    if (!known || weeks.has(week)) return;
    weeks.set(week, {status:known.status === 'ready' ? 'ready' : 'none', read:known, shown:known, stale:true, quiet:false, refreshing:false, promise:Promise.resolve()});
  }
  return {
    ensure, peek,
    // 묻는 순간 읽기를 시작한다(접힌 칸은 묻지 않으므로 읽지 않는다). 처음 읽는 중이면 true — 묵은 묶음이 있으면 기다리지 않는다.
    pending(week) { if (!week) return false; ensure(week); return weeks.get(week)?.status === 'loading'; },
    failed: week => weeks.get(week)?.status === 'failed',
    // savedOnly 로 만든 원천: 서버 칸으로 끝났나 — 'ready'(묶음 앎)·'none'(바탕 없음)·'unknown'(바탕을 열어야 앎)·'loading'·'failed'.
    status: week => weeks.get(week)?.status ?? null,
    places: week => { const e = weeks.get(week), r = e?.status === 'ready' ? e.read : e?.status === 'unknown' ? e.read?.guess : null; return r?.places ?? null; },
    // savedOnly 가 'unknown'일 때 먼저 쓸 묶음(옛 첫 초안 칸) — 없으면 null.
    guess(week, names) { const g = weeks.get(week)?.status === 'unknown' ? weeks.get(week).read?.guess : null; return g ? {groups:Array.isArray(names) && names.length ? groupsOfRows(g.rows, names, {places:g.places}) : null} : null; },
    groups(week, names) {
      const e = weeks.get(week);
      if (e?.status !== 'ready' || !Array.isArray(names) || !names.length) return null;
      const r = e.read;
      if (r.rows) return groupsOfRows(r.rows, names, {places:r.places});
      const base = r.draft.startDraft(r.team, {me:r.me, myOrgs:[], orgList:null, date:r.date});
      return r.draft.areaGroups(base, r.me, names, {places:r.places});
    },
    forget() { for (const [week, e] of [...weeks]) { if (e.status === 'failed' || e.status === 'loading') weeks.delete(week); else e.stale = true; } },
  };
}
