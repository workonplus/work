// ORG-기록하나로 O-4(설계 docs/design/record-one.md 2-5~2-9·4절): 조직보고 '창' 공용 부품 하나 — 읽기·쓰기·한 조직 칸 그리기. (설계의 'record-window.js'는 이미 있는 큰 창 고치기 부품 이름이라 이 이름으로 둔다.)
// 담당조직 [전체 표] '이번 주 조직보고'(org-overview.js)가 쓰고, 홈 [주간 정리] 4.도 이 부품을 붙인다(상태 주인 하나).
// - 조직 칸 = 지난 3주~앞 2주 창의 조직 기록 줄 + 그 조직과 연결된 구글 캘린더 일정 줄(작은 '일정', 읽어서 보여 주기만, 저장 안 함).
//   규칙은 record-window-model.mjs. 조직당 7줄, 넘친 지난 줄은 '지난 기록 n'에서 [넣기], 뺀 줄은 '뺀 줄 n'에서 [되돌리기].
// - 쓰는 곳은 조직 기록 하나: [+ 쓰기] = app_suborganization_updates에 한 줄(기존 owner RLS 길 quick-save.js, source_kind user).
//   보고에만 다른 것(보고용 글·빼기·넣기)은 app_report_line_marks에 '그 주부터 × 그 줄' 한 행(이어짐 규칙은 모델). 원래 기록·일정은 바꾸지 않는다.
// - 확정 사진(app_report_snapshots)이 있는 주는 사진 줄 그대로(고칠 수 없음) + 흐린 '확정 뒤 추가'. 전환 주 앞은 옛 주별 조직보고 표 읽기 전용.
// - 표를 먼저 그리고 일정은 뒤에 같은 주인이 한 번 다시 그린다. 일정 읽기는 이 화면 세션 메모리에 5분(브라우저 저장소 없음).
// - ORG-줄순서: 표 [⋯] 맨 위 '줄 순서'(오래된 것 위로 ✓ / 최신 위로) = 서버 화면 설정 org_row_order(view-prefs.js). 칸 안 줄·펼친 '지난 기록'·'뺀 줄'이 모두 같은 순서를 따르고,
//   복사·한글 파일 글(lineTexts)은 주간보고 원칙대로 늘 날짜 오름차순이다.
// - ORG-뺀줄지난줄메뉴: 보이는 줄·'지난 기록'·'뺀 줄' 모두 줄 끝 작은 ⋯ 하나. 지난 기록·뺀 줄은 메뉴 맨 위가 [넣기]·[되돌리기], 그 아래는 보이는 줄 메뉴와 같다.
// - RECORD-수정한상자(사용자 결정 2026-11-29 06:54·07:16, docs/design/approved/weekly-tidy.md ⑥): 줄 ⋯ = [수정][보고에서 빼기][기록 열기][기록 삭제].
//   [수정](날짜를 눌러도 같은 상자, 초점만 날짜) = 그 줄 자리 한 상자: [하루|기간|없음] + 날짜(조직 기록 줄만) / 보고용 글 / 흐린 안내 + [원래 글로] [취소] [저장].
//   [저장] 한 번에 날짜(원래 조직 기록)·보고용 글(그 주 표시)을 함께 — 둘 중 하나가 실패하면 앞서 고친 날짜를 원래대로 되돌려 둘 다 그대로 둔다(saveLine).
//   [날짜 수정]·[원문 보기] 메뉴는 없다. 원문은 줄 글을 누르면 그 자리에서 펼친다(rw-expand).
//   조직 기록 줄 ⋯ 맨 아래 [기록 삭제](빨강) = 조직 창과 같은 서버 길(org-row-delete.js) — 휴지통으로 옮기고 되돌리기 알림(묻지 않음), 표·조직 창 둘 다에서 사라진다. 일정 줄은 삭제 없이 [일정 열기].
//   PC 우클릭은 공용 context-menu.js가 그 줄의 ⋯를 연다(줄마다 ⋯가 하나라 따로 붙일 것 없음).
// - [요약 | 원문](요청 4728): 표 위 오른쪽 전환 = 그 주 전체, 조직 기록 줄 ⋯ [원문으로]·[요약으로] = 그 줄만. 그 주 임시저장 org_text 에 표시만 저장(글은 복사해 두지 않음 — 기록을 고치면 따라감,
//   그 주부터 이어짐). 어느 글로 보일지는 record-window-model.mjs 한 곳이라 화면·복사·한글 파일·확정 사진·3. 투쟁 사업장이 같은 글. 직접 쓴 보고용 글은 그대로.
// - 다른 화면과는 같은 탭 이벤트 kptu:record-window-changed, 다른 기기와는 화면이 다시 보일 때 다시 읽는다.
import {missingTable} from './feed-model.mjs';
import {seoulDateKey} from './meeting-time.js';
import {chevHtml} from './fold-chevron.mjs';
import {windowSaveKey} from './enter-save.js';
import {watchLeave} from './leave-save.js';
import {createInlineEditBack} from './edit-back-inline.js';
import {rowMore} from './row-more.js';
import {fitAll} from './auto-grow.js';
import {waitHtml, waitInlineHtml, emptyHtml, failHtml} from './wait-state.js';
import {readChoice} from './calendar-ref-data.js';
import {deleteOrgRowToTrash} from './org-row-delete.js';
import {viewPrefs} from './view-prefs.js';
import * as M from './record-window-model.mjs';
import * as DE from './record-day-edit.js';
import {word} from './brand/brand.mjs';
import {partStyles} from './part-styles.js';
// S67-41: 이 부품의 모양 파일(part-styles.js 표)을 부품이 열리기 전에 붙인다 — 화면 모양 목록에 없어도 꾸밈 없이 그려지지 않게.
await partStyles('record-window-view');

const UPD = '/rest/v1/app_suborganization_updates';
const MARKS = '/rest/v1/app_report_line_marks';
const SNAPS = '/rest/v1/app_report_snapshots';
const UPD_COLS = 'id,organization_id,raw_text,occurred_at,end_day,source_kind,created_at';

const MARK_COLS = 'id,week_start,section,ref_kind,ref_key,report_body,choice,detail,updated_at';
const EVENT = 'kptu:record-window-changed';
const ORDER_EVENT = 'kptu:record-row-order';
const EVENT_TTL = 5 * 60 * 1000, EVENT_CAP = 250;
const enc = encodeURIComponent;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const dayIso = day => new Date(`${day}T00:00:00+09:00`).toISOString();
export const TEXT = {
  failed: word('조직보고를 불러오지 못했어요.'), saveFailed: '저장하지 못했어요. 다시 눌러 주세요.', noBody: '내용을 적어 주세요.', tooLong: `보고용 글은 ${M.BODY_MAX}자까지예요.`, badDay: '날짜를 다시 선택해 주세요.',
  badEnd: '끝나는 날은 시작일과 같거나 뒤여야 해요.', noChange: '바뀐 것이 없어요.', gone: '그 줄을 찾지 못했어요. 다시 열어 주세요.', saved: '저장했어요.', daySaved: '날짜를 바꿨어요.', added: '기록을 남겼어요.', out: '이번 주부터 보고에서 뺐어요.', back: '보고에 다시 넣었어요.',
  whole: '원문으로 바꿨어요.', short: '요약으로 바꿨어요.',
  filled: word('저장하고 조직 기록에도 남겼어요.'), fillFailed: word('저장했어요. 조직 기록에는 남기지 못했어요.'),
  placed: '보고에 넣었어요.', orig: '원래 글로 되돌렸어요.', delFailed: '기록을 삭제하지 못했어요. 다시 눌러 주세요.', evFailed: '일정을 못 읽었어요', evPartial: '일정 일부만',
};
export const thisWeek = () => M.mondayOf(seoulDateKey(Date.now()));
export {lineText, lineTexts} from './record-window-model.mjs';

// ---- 일정 읽기(기존 google-calendar 로그인 사용자 길, 읽기만). 같은 범위는 5분 동안 다시 쓴다. ----
const evCache = new Map();
const userOf = rt => rt?.context?.read?.()?.user?.id || '';
function readEvents(rt, from, to, cal = '') {
  const key = `${userOf(rt)}|${from}|${to}|${cal}`, hit = evCache.get(key);
  if (hit && Date.now() - hit.at < EVENT_TTL) return hit.flight;
  const flight = rt.api(`/functions/v1/google-calendar?action=events${cal ? `&onlyCalendarId=${enc(cal)}` : ''}&timeMin=${enc(dayIso(from))}&timeMax=${enc(dayIso(to))}`).then(data => {
    if (data?.connected === false || data?.needs_reconnect) return {off: true, events: [], partial: false};
    if (!Array.isArray(data?.events) || data?.authorized === false) throw new Error('calendar');
    const counts = new Map();
    for (const e of data.events) counts.set(e?.calendarId, (counts.get(e?.calendarId) || 0) + 1);
    return {events: data.events, partial: [...counts.values()].some(n => n >= EVENT_CAP)};
  });
  evCache.set(key, {at: Date.now(), flight});
  flight.catch(() => { if (evCache.get(key)?.flight === flight) evCache.delete(key); });
  return flight;
}
// 화면이 이미 읽어 둔 일정(그 범위 전체)을 넘겨주면 같은 범위를 다시 읽지 않는다.
export function seedEvents(rt, from, to, events) {
  if (!Array.isArray(events) || !from || !to) return;
  evCache.set(`${userOf(rt)}|${from}|${to}|`, {at: Date.now(), flight: Promise.resolve({events, partial: false})});
}

let seq = 0;
// host = 칸들이 들어 있는 상자(클릭·키를 여기서 받음), repaint = 그 화면 다시 그리기, say(text, error) = 상태 한 줄.
// openSource({org, record}, trigger) = [기록 열기](그 조직 상세를 열고 그 기록을 밝힘 — 화면 쪽).
// section = 'org'(4. 1) 조직보고, 기본) | 'site'(3. 2) 투쟁 사업장 칸 — 같은 조직 기록, 표시는 section 'site'로 따로, 3~7줄, 일정 줄은 M.SITE_EVENTS일 때만).
export function createRecordWindow({rt, workspaceId, week = thisWeek(), repaint: paintHost = () => {}, say = () => {}, openSource = null, withEvents = true, section = 'org', getOrder = () => viewPrefs.getOrgRowOrder(), onDraft = null} = {}) {
  if (section !== 'org') { section = 'site'; withEvents = withEvents && M.SITE_EVENTS; }
  const ctl = {
    id: `rw${++seq}`, rt, workspaceId, week, openSource, section, status: 'idle', orgs: [], orgIds: [], records: [], marks: [], marksOn: true, orgText: null, textOn: false, snaps: new Map(), legacy: new Map(),
    ev: {status: 'idle', items: [], partial: false, run: 0}, foldOpen: new Set(), outOpen: new Set(), expanded: new Set(), editing: null, draft: null, invalid: '', busy: false, run: 0, host: null, focus: '', cols: {},
  };
  // WEEKLY-줄눌러고치기: 줄을 눌러 바로 고치는 중에는 일정이 늦게 오는 등 어떤 이유로 칸이 다시 그려져도 쓰던 글 칸의 초점·커서를 그대로 둔다
  // (줄을 누르기 쉬워져, 일정 읽기와 겹치는 일이 잦아졌다). 다시 그린 뒤 afterPaint 가 되살린다.
  const repaint = () => {
    const f = document.activeElement;
    if (ctl.editing && !ctl.focus && f?.matches?.('[data-rw-field]') && ctl.host?.contains(f)) {
      const form = f.closest('[data-rw-form]');
      if (form) { ctl.focus = `[data-rw-form="${CSS.escape(form.dataset.rwForm)}"] [data-rw-field="${f.dataset.rwField}"]`; ctl.focusSel = f.selectionStart == null ? null : [f.selectionStart, f.selectionEnd]; }
    }
    paintHost();
  };
  const c = () => ({rt: ctl.rt, ws: ctl.workspaceId});
  const announce = () => window.dispatchEvent(new CustomEvent(EVENT, {detail: {source: ctl.id, week: ctl.week}}));
  const old = () => M.isOldWeek(ctl.week);
  const snap = () => ctl.snaps.get(ctl.week) || null;
  // S67-30 B: 확정한 주(사진 주)도 줄 고치기·더하기·빼기를 한다(확정 뒤 바꾼 것은 사진 위에 보이고, 새 판으로 확정하면 새 사진). 옛 주만 읽기 전용.
  ctl.readOnly = () => ctl.status !== 'ready' || old();
  ctl.disabled = () => ctl.busy || !!ctl.editing;

  // ---- 읽기 ----
  async function readRecords(ids, range) {
    const out = [];
    for (let i = 0; i < ids.length; i += 50) {
      const path = cols => `${UPD}?organization_id=in.(${ids.slice(i, i + 50).map(enc).join(',')})&occurred_at=gte.${enc(dayIso(range.from))}&occurred_at=lt.${enc(dayIso(range.to))}&select=${cols}&order=occurred_at.asc,id.asc&limit=3000`;
      // day_none·one_line은 DB 적용 뒤 생기는 칸 — 적용 전이면 그 칸 없이 다시 읽는다('없음'만 감추고, 한 줄은 임시 한 줄).
      const rows = await DE.readOptional(cols => ctl.rt.api(path(cols), {singleFlight: false}), UPD_COLS, ctl.cols);
      if (!Array.isArray(rows)) throw new Error('records');
      for (const r of rows) { const item = M.recordItem(r); if (item && ids.includes(item.org)) out.push(item); }
    }
    return out;
  }
  async function readMarks() {
    try {
      const rows = await ctl.rt.api(`${MARKS}?workspace_id=eq.${enc(ctl.workspaceId)}&section=eq.${ctl.section}&week_start=lte.${enc(ctl.week)}&select=${MARK_COLS}&order=week_start.asc&limit=5000`, {singleFlight: false});
      return {rows: Array.isArray(rows) ? rows : [], on: true};
    } catch (e) { if (missingTable(e)) return {rows: [], on: false}; throw e; }
  }
  const draftStore = () => import('./weekly-draft-store.js');
  // [요약|원문] 고르기: 그 주에 없으면 앞 주에서 이어 쓴 값. 표·칸이 아직 없으면 전환을 두지 않는다(지금처럼 요약).
  const readText = async () => (await draftStore()).readOrgTextFor(ctl.week, ctl.rt);
  async function readSnaps() {
    const weeks = [ctl.week, M.shiftWeek(ctl.week, -1)].filter(w => !M.isOldWeek(w));
    if (!weeks.length) return new Map();
    try {
      const rows = await ctl.rt.api(`${SNAPS}?workspace_id=eq.${enc(ctl.workspaceId)}&week_start=in.(${weeks.join(',')})&select=week_start,confirmed_at,rows&limit=2`, {singleFlight: false});
      return new Map((Array.isArray(rows) ? rows : []).map(r => [r.week_start, r]));
    } catch { return new Map(); } // 사진을 못 읽으면 창 규칙으로 보인다(작은 '사진 없음' 대신 그대로)
  }
  async function readLegacy() {
    const {readWeekLines} = await import('./weekly-org-lines.js');
    const r = await readWeekLines({rt: ctl.rt, workspaceId: ctl.workspaceId, week: ctl.week, orgIds: ctl.orgIds});
    ctl.legacyMissing = !!r.missing; // 옛 표가 아직 없는(DB 적용 전) 곳: 화면이 그 주 임시저장 칸을 대신 그린다(journal.js)
    const out = new Map();
    for (const id of ctl.orgIds) out.set(id, (r.rows?.get(id) || []).filter(l => l.state === 'in').map(l => ({id: `old:${l.id}`, kind: 'old', key: l.id, day: l.day || '', end_day: l.end_day || null, text: M.dropLineDay(M.reportLine(l.body), {day: l.day, end_day: l.end_day}), full: String(l.body ?? '')})).sort((a, b) => (a.day || '9').localeCompare(b.day || '9')));
    return out;
  }
  // orgs = [{id, name, aliases}] 화면 순서. quiet = 이미 보이는 표를 지우지 않고 다시 읽기.
  // 읽는 중(조용히 다시 읽기·일정 포함)인 것이 다 끝나면 이어지는 약속 — 한글 파일은 이것을 기다렸다가 만든다(방금 바꾼 것이 다른 칸에 아직 안 온 채 나가지 않게).
  let flight = Promise.resolve(), evFlight = Promise.resolve();
  ctl.whenRead = async () => { for (let now; now !== flight;) { now = flight; await now; } };
  ctl.load = (orgs, opts) => (flight = readAll(orgs, opts).then(() => evFlight));
  const readAll = async (orgs = ctl.orgs, {quiet = false} = {}) => {
    ctl.orgs = [...orgs]; ctl.orgIds = ctl.orgs.map(o => o.id);
    const run = ++ctl.run;
    if (!quiet || ctl.status !== 'ready') { ctl.status = 'loading'; repaint(); }
    try {
      if (old()) {
        const legacy = await readLegacy();
        if (run !== ctl.run) return;
        ctl.legacy = legacy; ctl.status = 'ready'; repaint(); return;
      }
      const [records, marks, snaps, text] = await Promise.all([ctl.orgIds.length ? readRecords(ctl.orgIds, M.readRange(ctl.week)) : [], readMarks(), readSnaps(), readText()]);
      if (run !== ctl.run) return;
      ctl.records = records; ctl.marks = marks.rows; ctl.marksOn = marks.on; ctl.orgText = text.orgText; ctl.textOn = !text.missing; ctl.snaps = snaps; ctl.status = 'ready';
    } catch (e) { if (run !== ctl.run) return; console.warn('record window read failed', e?.message || e); ctl.status = 'error'; }
    repaint();
    if (ctl.status === 'ready' && withEvents) evFlight = loadEvents(run);
  };
  // 일정은 표를 그린 뒤에. 창 두 범위 + 조직 참고 캘린더(골랐을 때만). 실패해도 기록 줄은 그대로.
  async function loadEvents(run) {
    const evRun = ++ctl.ev.run, week = ctl.week;
    if (ctl.ev.week !== week) { ctl.ev.items = []; ctl.ev.partial = false; }
    ctl.ev.status = 'loading'; repaint();
    try {
      const ranges = M.eventRanges(week), win = M.orgWindow(week);
      const [choice, ...parts] = await Promise.all([readChoice(ctl.rt).catch(() => ({choice: {}})), ...ranges.map(r => readEvents(ctl.rt, r.from, r.to))]);
      const ref = choice?.choice?.calendar && choice?.choice?.org ? choice.choice : null;
      if (parts.every(p => p.off)) { if (evRun === ctl.ev.run && run === ctl.run) { ctl.ev = {...ctl.ev, status: 'off', items: [], week}; repaint(); } return; }
      const extra = ref ? await readEvents(ctl.rt, win.from, win.to, ref.calendar).catch(() => ({events: []})) : {events: []};
      if (evRun !== ctl.ev.run || run !== ctl.run) return;
      const all = [...parts.flatMap(p => p.events), ...extra.events.map(e => ({...e, calendarId: e.calendarId ?? ref.calendar}))];
      ctl.ev = {...ctl.ev, status: 'ready', items: M.eventItems(all, ctl.orgs, ref), partial: parts.some(p => p.partial) || !!extra.partial, week};
    } catch { if (evRun !== ctl.ev.run || run !== ctl.run) return; ctl.ev = {...ctl.ev, status: 'error', week}; }
    // 쓰는 중에 일정이 와서 다시 그려도 입력 칸 초점은 그대로(글은 draft에 있음).
    const f = document.activeElement;
    if (!ctl.focus && f?.matches?.('[data-rw-field]') && ctl.host?.contains(f)) ctl.focus = `[data-rw-field="${f.dataset.rwField}"]`;
    repaint(); ctl.afterPaint();
  }
  ctl.setWeek = week => { if (!week || week === ctl.week) return; ctl.week = week; ctl.editing = null; ctl.draft = null; ctl.foldOpen.clear(); ctl.outOpen.clear(); editBack.sync(); void ctl.load(ctl.orgs); };

  // ---- 칸 계산 ----
  const events = () => (ctl.ev.week === ctl.week ? ctl.ev.items : []);
  ctl.order = () => M.rowOrderOf(getOrder());
  ctl.cell = (orgId, order = ctl.order()) => {
    if (old()) return {mode: 'old', lines: M.orderLines(ctl.legacy.get(orgId) || [], order)};
    const base = {org: orgId, week: ctl.week, records: ctl.records, events: events(), marks: ctl.marks, order, orgText: ctl.orgText};
    const s = snap();
    if (s) { const v = M.snapshotView({...base, snapshot: s, section: ctl.section}); return {mode: 'snapshot', lines: v.lines, after: v.after, out: v.out}; }
    if (ctl.section === 'site') return {mode: 'window', ...M.siteCell(base)};
    const prevWeek = M.shiftWeek(ctl.week, -1);
    const prevIds = M.isOldWeek(prevWeek) ? new Set() : M.shownIds({...base, week: prevWeek, snapshot: ctl.snaps.get(prevWeek) || null});
    return {mode: 'window', ...M.orgCell({...base, prevIds})};
  };
  // 보고 줄 글('- 11.2. 글') — 복사·한글 파일. 사진 주는 사진 줄, 옛 주는 옛 넣은 줄.
  // 복사·한글 글은 고른 순서와 상관없이 늘 날짜 오름차순(주간보고 원칙).
  ctl.lineTexts = orgId => { const x = ctl.cell(orgId, 'asc'); return (x.mode === 'window' ? x.shown : x.lines).flatMap(M.lineTexts); };
  // ORG-기록하나로 O-6(설계 2-8): 한글 파일·확정 사진 줄 = 화면에 보이는 그대로(날짜 오름차순). 일정은 다 읽은 뒤에만 '준비됨'(읽는 중이면 파일에 일정 줄이 빠지므로).
  ctl.fileReady = () => ctl.status === 'ready' && (old() || !withEvents || (['ready', 'error', 'off'].includes(ctl.ev.status) && ctl.ev.week === ctl.week));
  ctl.fileLines = orgId => M.fileLines(ctl.cell(orgId, 'asc'));
  ctl.snapshotRows = () => ctl.orgs.map(o => M.snapshotRow({section: ctl.section, org: o.id, label: o.name, lines: ctl.fileLines(o.id), seen: ctl.section === 'org' ? M.seenEvents({org: o.id, week: ctl.week, events: events()}) : []}));
  const findLine = id => { for (const o of ctl.orgIds) { const x = ctl.cell(o); for (const l of [...(x.shown || []), ...(x.folded || []), ...(x.out || []), ...(x.lines || []), ...(x.after || [])]) if (l.id === id) return {org: o, line: l}; } return null; };

  // ---- 그리기 ----
  const moreSlot = spec => `<span class="wl-more-slot" data-wl-more="${esc(JSON.stringify(spec))}"></span>`;
  const tags = l => `${l.kind === 'event' ? '<span class="rw-tag">일정</span>' : ''}${l.last ? '<span class="rw-last">지난주</span>' : ''}`;
  // 표 [⋯](ORG-줄순서): 맨 위 '줄 순서'. 누르면 바로 바뀌고 서버 화면 설정에 남는다(폰·PC 같음).
  // text = 이 메뉴에 [원문으로]·[요약으로](그 주 전체)도 둔다 — 전환 단추를 따로 두지 않는 담당조직 [전체 표].
  ctl.orderMenuHtml = ({text = false} = {}) => {
    const cur = ctl.order();
    return moreSlot({label: '표 메뉴', data: {rwTable: '1'}, items: [
      {text: `${cur === 'asc' ? '✓ ' : ''}오래된 것 위로`, data: {rwOrder: 'asc'}, aria: `줄 순서 오래된 것 위로${cur === 'asc' ? ', 선택됨' : ''}`},
      {text: `${cur === 'desc' ? '✓ ' : ''}최신 위로`, data: {rwOrder: 'desc'}, aria: `줄 순서 최신 위로${cur === 'desc' ? ', 선택됨' : ''}`},
      ...(text && canText() ? [ctl.orgText?.all ? {text: '모두 요약으로', data: {rwText: 'short'}} : {text: '모두 원문으로', data: {rwText: 'full'}}] : [])]});
  };
  const canText = () => ctl.textOn && ctl.status === 'ready' && !old();
  // [요약 | 원문](그 주 전체) — 공용 ⑤ 보기 바꾸기. 줄마다 다르게 고른 것이 있어도 누르면 모든 줄이 그쪽으로.
  ctl.textSegHtml = () => {
    if (!canText()) return '';
    const all = ctl.orgText?.all === true, dis = ctl.disabled() ? ' disabled' : '';
    return `<span class="ds-seg rw-text-seg" role="group" aria-label="${word('조직 보고 글')}">${[['short', '요약', !all], ['full', '원문', all]].map(([v, t, on]) => `<button type="button" class="ds-seg-btn" data-rw-text="${v}" aria-pressed="${on}"${dis}>${t}</button>`).join('')}</span>`;
  };
  // where: 'shown'(보이는 줄) | 'folded'(지난 기록, 맨 위 [넣기]) | 'out'(뺀 줄, 맨 위 [되돌리기]). 그 아래 항목은 셋 다 같다(이미 보고에 없는 줄에는 [보고에서 빼기]만 없다).
  const nameOf = l => (l.whole ? String(l.text).split('\n')[0] : l.text); // 읽는 이름은 원문 줄이면 첫 줄만
  const lineMore = (l, where = 'shown') => {
    const items = [];
    if (where === 'folded') items.push({text: '넣기', data: {rwIn: l.id}, aria: `보고에 넣기: ${nameOf(l)}`});
    if (where === 'out') items.push({text: '되돌리기', data: {rwBack: l.id}, aria: `보고에 되돌리기: ${nameOf(l)}`});
    // RECORD-수정한상자: [수정] = 날짜(조직 기록 줄)와 보고용 글 한 상자. [원래 글로]는 상자 안, [날짜 수정]·[원문 보기]는 없음(원문은 줄 글 펼침).
    if (ctl.marksOn || l.kind === 'org_update') items.push({text: '수정', data: {rwEdit: l.id}, aria: `수정: ${l.text}`});
    if (l.canWhole && canText()) items.push(l.whole ? {text: '요약으로', data: {rwShort: l.id}, aria: `요약으로: ${nameOf(l)}`} : {text: '원문으로', data: {rwWhole: l.id}, aria: `원문으로: ${nameOf(l)}`});
    if (ctl.marksOn && where === 'shown') items.push({text: '빼기', data: {rwOut: l.id}, danger: true, aria: `보고에서 빼기: ${nameOf(l)}`});
    if (l.kind === 'event') { items.push({text: '기록으로 남기기', data: {rwKeep: l.id}}); items.push({text: '일정 열기', data: {rwEvent: l.id}}); } // 일정 줄 = 삭제 없음(원래 주인은 달력)
    else {
      if (typeof ctl.openSource === 'function') items.push({text: '기록 열기', data: {rwOpen: l.id}});
      if (l.kind === 'org_update') items.push({text: '기록 삭제', data: {rwDel: l.id}, danger: true, aria: `기록 삭제: ${nameOf(l)}`}); // 조직 창 [삭제]와 같은 서버 길 + 한 번 묻기
    }
    return items.length ? moreSlot({label: `줄 메뉴: ${nameOf(l)}`, data: {rwMore: l.id}, items}) : '';
  };
  // S67-30 B → RECORD-수정한상자: 줄 글이 원문과 다르면(한 줄로 줄인 '…'·AI 한 줄·보고용 글) 글을 누르면 그 자리에서 원문 전체로 펼친다(다시 누르면 접음, 화면 세션 메모리만).
  // [원문 보기] 메뉴가 없으므로 원문에 닿는 길은 이것 하나 — 원문 줄은 자르지 않고 줄바꿈 그대로(표시 기호만 걷음).
  const fullLines = l => M.plainLines(l.full);
  const cut = l => {
    if (!l.full || l.whole) return false;
    const joined = fullLines(l).join(' '), text = String(l.text);
    return !!joined && joined !== text && M.dropLineDay(joined, l) !== text;
  };
  // WEEKLY-줄눌러고치기(이슈 3818): 고칠 수 있는 줄은 글을 누르면 그 자리에서 바로 고친다(줄 ⋯ [수정]과 같은 상자·같은 저장 길). 한 줄로 줄인 '…' 줄·AI 한 줄(원문이 따로 있고 아직 고치지 않은 줄)은 글 누르기 = 원문 펼침 그대로(S67-30 B) — 그 줄은 날짜를 누르거나 ⋯ [수정]으로 고치고, 한 번 고친 줄부터는 글 누르기 = 고치기.
  const editable = l => !(ctl.readOnly() || ctl.disabled()) && (ctl.marksOn || l.kind === 'org_update');
  const textHtml = l => {
    if (editable(l) && (!cut(l) || l.edited)) return `<button type="button" class="row-act wl-text rw-text-edit${l.whole ? ' is-whole' : ''}" data-rw-edit="${esc(l.id)}" aria-label="${esc(`수정: ${l.text}`)}">${esc(l.text)}</button>`;
    if (!cut(l)) return `<span class="wl-text${l.whole ? ' is-whole' : ''}">${esc(l.text)}</span>`;
    const open = ctl.expanded.has(l.id);
    return `<button type="button" class="row-act wl-text rw-expand${open ? ' is-open' : ''}" data-rw-expand="${esc(l.id)}" aria-expanded="${open}" aria-label="${esc(`${open ? '접기' : '원문 펼쳐 보기'}: ${l.text}`)}">${esc(open ? fullLines(l).join('\n') : l.text)}</button>`;
  };
  const lineHtml = (orgId, l, where = 'shown') => {
    if (ctl.editing?.id === l.id) return editBox(l);
    const faint = where !== 'shown' ? ' is-last' : '';
    const ro = ctl.readOnly() || ctl.disabled();
    // 날짜: 조직 기록 줄은 누르면 [수정] 상자를 날짜에 초점 두고 연다(RECORD-수정한상자). 일정·읽기 전용·다른 칸 쓰는 중이면 글자만.
    const dayLabel = `- ${M.lineDay(l)}`.trimEnd();
    const dayHtml = l.kind === 'org_update' && where !== 'after' && !ro
      ? `<button type="button" class="row-act wl-day rw-day-btn" data-rw-day="${esc(l.id)}" aria-label="날짜 수정: ${esc(M.lineDay(l) || '날짜 없음')}">${esc(dayLabel)}</button>`
      : `<span class="wl-day">${esc(dayLabel)}</span>`;
    const act = where === 'shown' || where === 'folded' || where === 'out' ? (ro ? '' : lineMore(l, where))
      : where === 'after' ? `<span class="rw-after-tag">확정 뒤 추가</span>${ro ? '' : lineMore(l, 'shown')}` : '';
    return `<div class="wl-line rw-line${faint}${where === 'after' ? ' rw-after' : ''}" data-rw-line="${esc(l.id)}" data-rw-kind="${esc(l.kind)}">${dayHtml}<span class="wl-body">${textHtml(l)}${where === 'shown' || where === 'after' ? tags(l) : l.kind === 'event' ? '<span class="rw-tag">일정</span>' : ''}</span>${act}</div>`;
  };
  // RECORD-수정한상자(시안 weekly-tidy.md ⑥): 그 줄 자리 한 상자. 1줄 [하루|기간|없음] + 달력(record-day-edit.js dayFormHtml bare — 조직 기록 줄만, 없음은 서버 칸이 있을 때만),
  // 2줄 보고용 글(그 주 표시가 있을 때만), 3줄 흐린 안내 + [원래 글로](고친 적 있을 때만) [취소](둘 다 공용 ① 줄 글자 단추 row-act, 테두리 없음) [저장]. 일정 줄은 날짜 칸 없음(일정 원본은 달력).
  const dated = l => l.kind === 'org_update';
  const editDraft = l => ({body: M.editBase(l), ...(dated(l) ? M.dayDraft(l) : {})});
  const EDIT_HINT = '원래 기록은 그대로 · 보고용 글만 바뀜';
  const editBox = l => {
    const dis = ctl.busy ? ' disabled' : '', d = ctl.draft || editDraft(l);
    const day = dated(l) ? DE.dayFormHtml(d, {prefix: 'rw', id: `${l.id}:day`, noneOn: ctl.cols.day_none === true, busy: ctl.busy, invalid: ['day', 'end_day'].includes(ctl.invalid) ? ctl.invalid : '', bare: true}) : '';
    const body = ctl.marksOn ? `<textarea rows="1" class="wl-f-body" data-rw-field="body" data-autogrow data-enter-field="break" aria-label="보고용 글" placeholder="보고용 글" maxlength="${M.BODY_MAX}" autocomplete="off"${ctl.invalid === 'body' ? ' aria-invalid="true"' : ''}${dis}>${esc(d.body ?? M.editBase(l))}</textarea>` : '';
    const orig = ctl.marksOn && l.edited && !d.fromOrig ? `<button type="button" class="row-act rw-orig" data-rw-orig="${esc(l.id)}"${dis}>원래 글로</button>` : '';
    return `<div class="wl-form rw-edit-box row-edit-box" data-rw-form="${esc(l.id)}" data-rw-edit-box data-rw-line="${esc(l.id)}" data-rw-kind="${esc(l.kind)}">${day}${body}`
      + `<span class="rw-edit-foot"><span class="rw-edit-hint">${EDIT_HINT}</span><span class="row-act wl-btns btn-row">${orig}<button type="button" class="row-act" data-rw-cancel${dis}>취소</button><button type="button" class="row-act wl-btn is-main" data-rw-save${dis}>저장</button></span></span></div>`;
  };
  // ORG-기록입력날짜(11/14): 날짜는 글 아래 버튼 줄 왼쪽 작은 [오늘 ▾] 칩 — 누르면 수정 칸과 같은 [하루|기간|없음] + 달력 칸(record-day-edit.js)이 그 아래에.
  const newDay = () => ({mode: 'day', ...(ctl.draft || {})});
  const recordForm = orgId => {
    const d = newDay(), dis = ctl.busy ? ' disabled' : '', inv = f => (ctl.invalid === f ? ' aria-invalid="true"' : '');
    const pick = ctl.dayPick ? DE.dayFormHtml(d, {prefix: 'rw', id: 'new-day', noneOn: ctl.cols.day_none === true, busy: ctl.busy, invalid: ['day', 'end_day'].includes(ctl.invalid) ? ctl.invalid : '', pick: true}) : '';
    return `<div class="wl-form" data-rw-form="new" data-rw-org="${esc(orgId)}">`
      + word`<textarea rows="1" class="wl-f-body" data-rw-field="body" data-autogrow data-enter-field="break" aria-label="조직 기록" maxlength="${M.RECORD_MAX}" autocomplete="off"${inv('body')}${dis}>${esc(d.body || '')}</textarea>`
      + DE.dayChipHtml(d, {prefix: 'rw', open: !!ctl.dayPick, today: seoulDateKey(Date.now()), busy: ctl.busy})
      + `<span class="row-act wl-btns btn-row"><button type="button" class="row-act wl-btn" data-rw-cancel${dis}>취소</button><button type="button" class="row-act wl-btn is-main" data-rw-save${dis}>저장</button></span></div>${pick}`;
  };
  const fold = (orgId, kind, list, label) => {
    if (!list.length) return {btn: '', box: ''};
    const set = kind === 'out' ? ctl.outOpen : ctl.foldOpen, open = set.has(orgId);
    return {btn: `<button type="button" class="row-act wl-more" data-rw-fold="${kind}" data-rw-org="${esc(orgId)}" aria-expanded="${open}">${label} ${list.length} ${chevHtml(open)}</button>`,
      box: open ? `<div class="rw-fold" data-rw-fold-box="${kind}">${list.map(l => lineHtml(orgId, l, kind)).join('')}</div>` : ''};
  };
  ctl.cellHtml = orgId => {
    let x = ctl.cell(orgId); const adding = ctl.editing?.id === 'new' && ctl.editing.orgId === orgId;
    let html = '';
    if (x.mode === 'old') {
      html += x.lines.map(l => `<div class="wl-line rw-line" data-rw-line="${esc(l.id)}"><span class="wl-day">${esc(`- ${M.lineDay(l)}`.trimEnd())}</span><span class="wl-body"><span class="wl-text">${esc(l.text)}</span></span></div>`).join('');
      if (!html) html = '<span class="wl-empty">—</span>';
      return `<div class="wl-cell" data-wl-cell="${esc(orgId)}">${html}</div>`;
    }
    // 확정한 주: 사진 줄(보이는 줄과 같은 ⋯·날짜 수정) + 흐린 '확정 뒤 추가' 줄, 아래 [뺀 줄 n]·[+ 쓰기]는 창과 같다(지난 기록 접힘은 사진 주에 없음).
    if (x.mode === 'snapshot') x = {...x, shown: [...x.lines, ...x.after.map(l => ({...l, after: true}))], folded: [], out: x.out || []};
    html += x.shown.map(l => lineHtml(orgId, l, l.after ? 'after' : 'shown')).join('');
    if (!x.shown.length && !adding) html += '<span class="wl-empty">—</span>';
    if (adding) html += recordForm(orgId);
    // 칸 아래 한 줄: [지난 기록 n] [뺀 줄 n] [+ 쓰기] — 펼친 줄은 그 아래.
    const f1 = fold(orgId, 'folded', x.folded, '지난 기록'), f2 = fold(orgId, 'out', x.out, '뺀 줄');
    const add = adding ? '' : `<button type="button" class="row-act wl-add" data-rw-add="${esc(orgId)}"${ctl.disabled() ? ' disabled' : ''}>+ 쓰기</button>`;
    if (f1.btn || f2.btn || add) html += `<div class="rw-foot btn-row">${f1.btn}${f2.btn}${add}</div>`;
    html += f1.box + f2.box;
    return `<div class="wl-cell" data-wl-cell="${esc(orgId)}">${html}</div>`;
  };
  // 표 위 작은 한 줄: 옛 보고·개인 확정본 날짜·일정 읽기 상태.
  ctl.noteHtml = () => {
    if (ctl.status !== 'ready') return '';
    const bits = [];
    if (old()) bits.push(esc('옛 보고'));
    const s = snap();
    if (s) { const at = seoulDateKey(s.confirmed_at); bits.push(esc(`개인 확정본 ${M.dayText(at)}`)); }
    if (!old() && !s) {
      if (ctl.ev.status === 'loading') bits.push(`일정 ${waitInlineHtml()}`); // 일정 읽기 기다림(공용 부품)
      else if (ctl.ev.status === 'error') bits.push(esc(TEXT.evFailed));
      else if (ctl.ev.status === 'ready' && ctl.ev.partial) bits.push(esc(TEXT.evPartial));
    }
    return bits.length ? `<p class="wl-note rw-note" data-rw-note>${bits.join(' · ')}</p>` : '';
  };
  ctl.afterPaint = () => {
    for (const slot of ctl.host?.querySelectorAll('[data-wl-more]') ?? []) {
      let spec = null; try { spec = JSON.parse(slot.dataset.wlMore); } catch { /* 깨진 자리표는 ⋯ 없이 */ }
      if (spec) slot.replaceWith(rowMore(document, spec)); else slot.remove();
    }
    fitAll(ctl.host);
    // WEEKLY-줄눌러고치기: 고치는 중에 화면 쪽 다른 다시 그리기가 글 칸을 갈아 끼워 초점이 사라졌으면(사용자는 아무 데도 누르지 않음) 쓰던 글 칸으로 돌려놓는다.
    if (ctl.host && !ctl.focus && ctl.editing && ctl.lastField && (!document.activeElement || document.activeElement === document.body)) ctl.focus = ctl.lastField;
    if (!ctl.host || !ctl.focus) return;
    const el = ctl.host.querySelector(ctl.focus);
    el?.focus({preventScroll: true});
    if (el && ctl.focusSel) { try { el.setSelectionRange(ctl.focusSel[0], ctl.focusSel[1]); } catch { /* 글 칸이 아님 */ } }
    ctl.focusSel = null;
    if (el?.matches('input, textarea')) el.scrollIntoView({block: 'nearest'});
    ctl.focus = '';
  };
  // 줄 수정·[+ 쓰기] 칸이 열려 있으면 뒤로가기는 그 칸만 닫는다(이슈 4877번). 칸을 여닫는 길은 모두 redraw를 지난다.
  const editNow = () => { const d = ctl.draft || {}; return JSON.stringify([d.mode, d.day, d.end_day, d.body].map(v => v ?? '')); };
  const editBack = createInlineEditBack({editing: () => !!ctl.editing && !!ctl.host?.isConnected, busy: () => ctl.busy,
    dirty: () => editNow() !== ctl.draftBase, end: () => ctl.cancel(), text: () => ctl.editing?.id === 'new' ? '쓰던 내용을 저장하지 않고 닫을까요?' : '수정하던 내용을 저장하지 않고 닫을까요?'});
  const redraw = () => { repaint(); ctl.afterPaint(); editBack.sync(); };
  // 줄 순서: 서버 화면 설정에 저장(적용 전 서버가 거절하면 view-prefs가 되돌리고 알린다 — 표도 되돌아간 순서로 다시 그린다). 같은 탭의 다른 표도 같이 다시 그린다.
  ctl.setOrder = value => {
    const next = M.rowOrderOf(value);
    if (next === ctl.order()) return;
    viewPrefs.setOrgRowOrder(next);
    window.dispatchEvent(new CustomEvent(ORDER_EVENT));
  };
  const orderRedraw = () => { if (ctl.status === 'ready' && ctl.host?.isConnected) redraw(); };
  window.addEventListener(ORDER_EVENT, orderRedraw);
  window.addEventListener('kptu:view-prefs-rejected', e => { if ((e.detail?.paths || []).includes('org_row_order')) orderRedraw(); });

  // ---- 쓰기 ----
  // [요약|원문] 바꾸기 — 화면은 서버가 받은 값으로. onDraft(주, 행) = 이 화면이 들고 있는 그 주 임시저장을 새 판으로.
  const setText = (change, done) => work(async () => {
    const week = ctl.week, r = await (await draftStore()).changeOrgText({start: week, carried: ctl.orgText, change}, ctl.rt);
    if (r.missing) throw new Error('org text');
    if (week === ctl.week) ctl.orgText = r.orgText;
    onDraft?.(week, r.row);
  }, done);
  const work = async (fn, done, failed = TEXT.saveFailed) => {
    if (ctl.busy) return false;
    ctl.busy = true; say('저장하는 중…'); repaint();
    let ok = true;
    try { await fn(); } catch (e) { ok = false; console.warn('record window write failed', e?.message || e); }
    ctl.busy = false;
    if (ok) { ctl.editing = null; ctl.lastField = ''; ctl.draft = null; ctl.invalid = ''; }
    say(ok ? done : failed, !ok);
    redraw();
    if (ok) announce();
    return ok;
  };
  // 그 주 표시 바꾸기(모델 nextMark가 넣기·고치기·지우기 중 하나를 정함).
  const mark = (l, change, done) => work(() => writeMark(l, change), done);
  async function writeMark(l, change) {
    const p = M.nextMark(ctl.marks, {section: ctl.section, kind: l.kind, key: l.key, week: ctl.week}, change);
    if (p.op === 'insert') {
      const rows = await ctl.rt.api(`${MARKS}?select=${MARK_COLS}`, {method: 'POST', prefer: 'return=representation', singleFlight: false, body: {workspace_id: ctl.workspaceId, ...p.row}});
      if (!Array.isArray(rows) || !rows[0]) throw new Error('mark');
      ctl.marks = [...ctl.marks, rows[0]];
    } else if (p.op === 'update') {
      const rows = await ctl.rt.api(`${MARKS}?id=eq.${enc(p.id)}&workspace_id=eq.${enc(ctl.workspaceId)}&select=${MARK_COLS}`, {method: 'PATCH', prefer: 'return=representation', singleFlight: false, body: p.row});
      if (!Array.isArray(rows) || !rows[0]) throw new Error('mark');
      ctl.marks = ctl.marks.map(m => (m.id === p.id ? rows[0] : m));
    } else if (p.op === 'delete') {
      await ctl.rt.api(`${MARKS}?id=eq.${enc(p.id)}&workspace_id=eq.${enc(ctl.workspaceId)}`, {method: 'DELETE', singleFlight: false});
      ctl.marks = ctl.marks.filter(m => m.id !== p.id);
    }
  }
  ctl.save = async (opts = {}) => {
    const e = ctl.editing; if (!e || ctl.busy) return;
    if (e.id === 'new') {
      const v = M.checkRecord(newDay(), {noneOn: ctl.cols.day_none === true, today: seoulDateKey(Date.now())});
      if (!v.ok) {
        const field = v.field === 'mode' ? 'day' : v.field;
        if (field !== 'body') ctl.dayPick = true;
        ctl.invalid = field; say(field === 'body' ? TEXT.noBody : field === 'end_day' ? TEXT.badEnd : TEXT.badDay, true); ctl.focus = field === 'body' ? '[data-rw-field="body"]' : `[data-rw-form="new-day"] [data-rw-field="${field}"]`; redraw(); return;
      }
      const user = userOf(ctl.rt);
      await work(async () => {
        const {saveOrganizationUpdate} = await import('./quick-save.js');
        const rows = await saveOrganizationUpdate({organization_id: e.orgId, raw_text: v.value.body, created_by: user, ...M.newRecordFields(v.value), source_kind: 'user'}, ctl.rt);
        const item = Array.isArray(rows) ? M.recordItem({created_at: new Date().toISOString(), ...rows[0]}) : null;
        if (item) ctl.records = [...ctl.records, item];
      }, TEXT.added);
      return;
    }
    const hit = findLine(e.id);
    if (!hit) { ctl.cancel(); say(TEXT.gone, true); return; } // 줄이 다시 읽기로 바뀌어 없어졌다: 조용히 넘기지 않고 알린다
    await saveLine(hit.line, opts);
  };
  // RECORD-수정한상자 [저장]: 날짜(원래 조직 기록 occurred_at(서울 시각 그대로 날짜만)·end_day·day_none — 기존 owner RLS 길 DE.patchRecordDay, 글은 그대로)와
  // 보고용 글(그 주 표시 app_report_line_marks — 기존 writeMark 길)을 한 번에. 서버 길이 둘이라 순서를 정해 반쪽 저장을 막는다:
  // ① 날짜 PATCH → ② 보고용 글 쓰기. ②가 실패하면 ①을 원래 값(그 기록의 처음 occurred_at·end_day·day_none)으로 다시 PATCH해 되돌리고 실패로 알린다.
  // 되돌리기마저 실패하면(드묾) 서버 그대로 다시 읽어 화면을 서버와 맞춘다. 화면 기록 목록은 둘 다 된 뒤에만 바꾼다. 바뀐 것이 없으면 그냥 닫는다.
  async function saveLine(l, {leave = false} = {}) {
    const draft = ctl.draft || editDraft(l), noneOn = ctl.cols.day_none === true;
    let day = null;
    if (dated(l)) {
      const v = M.checkDayEdit(l, draft, {noneOn, today: seoulDateKey(Date.now())});
      if (!v.ok) { const f = v.field === 'mode' ? 'day' : v.field; ctl.invalid = f; say(f === 'end_day' ? TEXT.badEnd : TEXT.badDay, true); ctl.focus = `[data-rw-form="${CSS.escape(l.id)}"] [data-rw-field="${f}"]`; redraw(); return; }
      day = v.value;
    }
    let body = {changed: false, value: null};
    if (ctl.marksOn) {
      const v = M.reportChange(draft.fromOrig ? {...l, report: null, edited: false} : l, draft.body);
      if (!v.ok) { ctl.invalid = 'body'; say([...String(draft.body ?? '').trim()].length > M.BODY_MAX ? TEXT.tooLong : TEXT.noBody, true); ctl.focus = '[data-rw-field="body"]'; redraw(); return; }
      body = {changed: (v.value ?? null) !== (l.report ?? null), value: v.value};
    }
    if (!day && !body.changed) { ctl.cancel(leave); say(leave ? '' : TEXT.noChange); return; } // 바뀐 것이 없으면 닫고 한 줄로 알린다(저장된 줄로 오해하지 않게)
    let resync = false, fill = 'none';
    const saved = await work(async () => {
      const cols = DE.colsOf(UPD_COLS, ctl.cols);
      let row = null;
      if (day) row = await DE.patchRecordDay(ctl.rt, {id: l.key, org: l.org, value: day, cols});
      if (body.changed) {
        try { await writeMark(l, {report_body: body.value}); } catch (err) {
          if (row) {
            const back = {occurred_at: l.at, end_day: l.none ? null : l.end_day || null};
            if (noneOn) back.day_none = !!l.none;
            try { await DE.patchRecordDay(ctl.rt, {id: l.key, org: l.org, value: back, cols}); } catch { resync = true; }
          }
          throw err;
        }
      }
      if (row) { const item = M.recordItem(row); ctl.records = ctl.records.filter(r => !(r.kind === 'org_update' && r.key === l.key)).concat(item ? [item] : []); }
      if (body.changed) fill = await fillRecord(l, body.value);
    }, day && !body.changed ? TEXT.daySaved : TEXT.saved);
    // 상자 밖을 눌러 저장하다 실패하면 줄은 그대로(쓰던 글은 상자에 남음) + 알림, 초점을 글 칸에 돌려 다시 나가면 다시 시도한다.
    if (!saved && leave) { ctl.focus = ctl.marksOn ? `[data-rw-form="${CSS.escape(l.id)}"] [data-rw-field="body"]` : `[data-rw-form="${CSS.escape(l.id)}"] [aria-pressed="true"]`; redraw(); }
    if (fill === 'done') say(TEXT.filled); else if (fill === 'failed') say(TEXT.fillFailed, true);
    if (resync) void ctl.load(ctl.orgs, {quiet: true});
  }
  // CC-V84 주간보고 → 조직 기록 채우기(규칙 M.fillPlan): 조직 기록이 아닌 줄(일정 줄)에 쓴 보고용 글이 그 조직 기록에 없으면 기록 한 줄로 남긴다.
  // 보고용 글 저장이 끝난 뒤에만 부르고, 실패해도 보고용 글 저장은 그대로(돌려주는 값 'none'|'done'|'failed' — 화면 알림만 다름).
  // 기존 owner RLS 길(quick-save.js saveOrganizationUpdate, source_kind user)이라 다른 작업공간 조직은 서버가 거절한다. 채운 기록은 뒤에 빼거나 고쳐도 지우지 않는다.
  async function fillRecord(l, report) {
    const plan = M.fillPlan({line: l, report, records: ctl.records, orgIds: ctl.orgIds});
    if (!plan) return 'none';
    try {
      const {saveOrganizationUpdate} = await import('./quick-save.js');
      const rows = await saveOrganizationUpdate({organization_id: plan.organization_id, raw_text: plan.raw_text, created_by: userOf(ctl.rt), ...M.newRecordFields(plan), source_kind: 'user'}, ctl.rt);
      const item = Array.isArray(rows) ? M.recordItem({created_at: new Date().toISOString(), ...rows[0]}) : null;
      if (!item) return 'failed';
      ctl.records = [...ctl.records, item];
      // [넣기]로 꺼낸 일정 줄이었으면 새 기록 줄도 그 주 보고에 넣어 둔다(일정 줄이 기록 줄로 바뀌며 다시 접히지 않게).
      if (l.choice === 'in') { try { await writeMark(item, {choice: 'in'}); } catch { /* 넣기 표시만 못 함 — 기록은 남음 */ } }
      return 'done';
    } catch (e) { console.warn('record window fill failed', e?.message || e); return 'failed'; }
  }
  // 조직 기록 줄 삭제(조직 창과 같은 서버 길, org-row-delete.js — TRASH-조직기록 ②): 그 조직의 그 기록 한 행을 휴지통으로(서버 삭제 가로채기).
  // 휴지통에서 확인되면 표에서 빼고 '기록을 휴지통으로 옮겼어요 · [되돌리기]'. 되돌리기 알림이 있으므로 묻지 않는다(K1). 다른 화면(조직 창 등)과
  // 되돌린 뒤의 이 표는 'kptu:org-records-changed'로 다시 읽는다. 보고용 표시(app_report_line_marks)는 줄 열쇠만 붙어 있어 기록이 숨으면 저절로 쓰이지 않는다.
  async function deleteLine({org, line: l}, anchor) {
    if (ctl.busy || ctl.editing || !findLine(l.id)) return;
    ctl.busy = true; repaint();
    let r;
    // 요청 3885(UI-바로반영): 표에서 곧바로 빼고 서버 일은 뒤에서 — 서버가 거절하면 그 줄을 다시 넣는다.
    const isLine = x => x.kind === 'org_update' && x.key === l.key, keep = ctl.records.find(isLine);
    const hide = () => { ctl.records = ctl.records.filter(x => !isLine(x)); ctl.focus = `[data-rw-add="${CSS.escape(org)}"]`; ctl.busy = false; say(''); redraw(); announce(); };
    const show = () => { if (keep && !ctl.records.some(isLine)) { ctl.records = [...ctl.records, keep]; redraw(); } };
    try { r = await deleteOrgRowToTrash({kind: 'update', id: l.key, orgId: org, rt: ctl.rt, anchor, notify: text => say(text, true), hide, show}); }
    catch (e) { r = {status: 'failed', error: e}; }
    finally { ctl.busy = false; }
    if (r.status === 'moved') return; // 줄은 hide가 이미 뺐다(초점은 그 칸의 [+ 쓰기]로)
    if (r.status === 'failed') { console.warn('record window delete failed', r.error?.message || r.error); say(TEXT.delFailed, true); }
    redraw();
  }
  // [수정]·날짜 누름 → 같은 상자. from 'day'면 초점은 날짜 종류(고른 것), 아니면 보고용 글(없으면 날짜).
  const openEdit = (orgId, l, from = 'menu') => {
    ctl.editing = {orgId, id: l.id, from}; ctl.lastField = ''; ctl.draft = editDraft(l); ctl.draftBase = editNow(); ctl.invalid = ''; say('');
    const box = `[data-rw-form="${CSS.escape(l.id)}"]`;
    ctl.focus = from === 'day' || !ctl.marksOn ? `${box} [aria-pressed="true"]` : `${box} [data-rw-field="body"]`;
    redraw();
  };
  ctl.cancel = (quiet = false) => { const e = ctl.editing; ctl.editing = null; ctl.lastField = ''; ctl.draft = null; ctl.invalid = ''; ctl.focus = e && !quiet ? (e.id === 'new' ? `[data-rw-add="${e.orgId}"]` : e.from === 'day' ? `[data-rw-day="${CSS.escape(e.id)}"]` : '') : ''; say(''); redraw(); };
  const openAdd = (orgId, d = null) => {
    const today = seoulDateKey(Date.now());
    ctl.editing = {orgId, id: 'new'}; ctl.draft = {...DE.newDayDraft(today), body: ''}; ctl.draftBase = editNow(); if (d) ctl.draft = d; ctl.dayPick = false; ctl.invalid = ''; ctl.focus = '[data-rw-field="body"]'; say(''); redraw();
  };

  // ---- 입력 받기(화면 상자 하나에 한 번) ----
  ctl.bind = host => {
    if (ctl.host === host) return;
    ctl.host = host;
    host.addEventListener('input', e => { const t = e.target; if (!t.matches?.('[data-rw-field]')) return; ctl.draft = {...(ctl.draft || {}), [t.dataset.rwField]: t.value}; if (ctl.invalid === t.dataset.rwField) { ctl.invalid = ''; t.removeAttribute('aria-invalid'); } });
    host.addEventListener('change', e => { const t = e.target; if (!t.matches?.('[data-rw-field]')) return; ctl.draft = {...(ctl.draft || {}), [t.dataset.rwField]: t.value}; if (t.dataset.rwField === 'day') t.closest('.wl-form')?.querySelector('[data-rw-field="end_day"]')?.setAttribute('min', t.value);
      // 새 기록 날짜 칸: 칩 글자만 바로 바꾼다(칸을 다시 그리지 않아 달력 초점이 그대로).
      if (ctl.editing?.id === 'new' && t.dataset.rwField !== 'body') { const chip = host.querySelector('[data-rw-day-chip]'); if (chip) chip.outerHTML = DE.dayChipHtml(newDay(), {prefix: 'rw', open: !!ctl.dayPick, today: seoulDateKey(Date.now()), busy: ctl.busy}); } });
    // WEEKLY-줄눌러고치기: 고치는 줄 상자 밖을 누르면 [저장]과 같은 길로 저장한다(leave-save.js). 상자 안(날짜·종류·[원래 글로]·[취소])은 저장하지 않는다.
    host.addEventListener('focusin', e => {
      const t = e.target, form = t.closest?.('[data-rw-form]');
      if (ctl.editing && t.matches?.('[data-rw-field]') && form) ctl.lastField = `[data-rw-form="${CSS.escape(form.dataset.rwForm)}"] [data-rw-field="${t.dataset.rwField}"]`;
    });
    watchLeave(`rw:${ctl.id}`, {box: () => (ctl.editing && ctl.editing.id !== 'new' ? host.querySelector('[data-rw-edit-box]') : null), onLeave: () => { if (!ctl.busy) void ctl.save({leave: true}); }});
    host.addEventListener('keydown', e => {
      if (!e.target.matches?.('[data-rw-field]')) return;
      if (windowSaveKey(e)) { e.preventDefault(); void ctl.save(); }
      else if (e.key === 'Escape' && ctl.editing?.id === 'new' && e.target.closest('[data-rw-form="new-day"]')) { e.preventDefault(); ctl.dayPick = false; ctl.focus = '[data-rw-day-chip]'; redraw(); }
      else if (e.key === 'Escape' && ctl.editing) { e.preventDefault(); ctl.cancel(); }
    });
    host.addEventListener('click', e => {
      const b = e.target.closest?.('button'); if (!b || b.disabled || !host.contains(b)) return;
      const d = b.dataset;
      if ('rwReload' in d) { void ctl.load(); return; }
      if (d.rwOrder) { ctl.setOrder(d.rwOrder); return; }
      if (d.rwText) { if (!ctl.disabled()) { const all = d.rwText === 'full', seg = !!b.closest('.rw-text-seg'); if (seg) ctl.focus = `[data-rw-text="${d.rwText}"]`; void setText({all}, all ? TEXT.whole : TEXT.short); } return; }
      if (d.rwExpand) { const id = d.rwExpand; if (ctl.expanded.has(id)) ctl.expanded.delete(id); else ctl.expanded.add(id); ctl.focus = `[data-rw-expand="${CSS.escape(id)}"]`; redraw(); return; }
      if (d.rwAdd) { if (!ctl.disabled() && !ctl.readOnly()) openAdd(d.rwAdd); return; }
      if ('rwCancel' in d) { ctl.cancel(); return; }
      if ('rwSave' in d) { void ctl.save(); return; }
      if ('rwDayChip' in d && ctl.editing?.id === 'new') { ctl.dayPick = !ctl.dayPick; ctl.focus = ctl.dayPick ? '[data-rw-form="new-day"] [aria-pressed="true"]' : '[data-rw-day-chip]'; redraw(); return; }
      if ('rwDayClose' in d && ctl.editing?.id === 'new') { ctl.dayPick = false; if (['day', 'end_day'].includes(ctl.invalid)) ctl.invalid = ''; ctl.focus = '[data-rw-day-chip]'; redraw(); return; }
      if (d.rwMode && ctl.editing?.id === 'new') { ctl.draft = DE.withMode(newDay(), d.rwMode); ctl.invalid = ''; ctl.focus = `[data-rw-form="new-day"] [data-rw-mode="${d.rwMode}"]`; redraw(); return; }
      if (d.rwMode && ctl.editing && ctl.editing.id !== 'new') { const hit = findLine(ctl.editing.id); ctl.draft = DE.withMode(ctl.draft || (hit ? editDraft(hit.line) : {}), d.rwMode); ctl.invalid = ''; ctl.focus = `[data-rw-form="${CSS.escape(ctl.editing.id)}"] [data-rw-mode="${d.rwMode}"]`; redraw(); return; }
      // [원래 글로](상자 안): 글 칸을 원래 글로 채운다 — 저장은 [저장] 한 번(날짜와 함께), 보고용 글 표시를 지운다.
      if (d.rwOrig && ctl.editing?.id === d.rwOrig) { const hit = findLine(d.rwOrig); if (!hit) return; ctl.draft = {...(ctl.draft || editDraft(hit.line)), body: M.editBase({...hit.line, report: null}), fromOrig: true}; ctl.invalid = ''; ctl.focus = `[data-rw-form="${CSS.escape(d.rwOrig)}"] [data-rw-field="body"]`; redraw(); return; }
      if (d.rwFold) { const set = d.rwFold === 'out' ? ctl.outOpen : ctl.foldOpen, org = d.rwOrg; if (set.has(org)) set.delete(org); else set.add(org); ctl.focus = `[data-rw-fold="${d.rwFold}"][data-rw-org="${CSS.escape(org)}"]`; redraw(); return; }
      const id = d.rwEdit || d.rwOut || d.rwIn || d.rwBack || d.rwOpen || d.rwKeep || d.rwEvent || d.rwDay || d.rwDel || d.rwWhole || d.rwShort;
      if (!id || ctl.disabled()) return;
      const hit = findLine(id); if (!hit) return;
      const l = hit.line;
      const box = b.closest('details'); if (box) box.open = false; // 줄 메뉴는 여기서 닫는다
      // [기록 열기]: 메뉴 항목 누름(작은 메뉴 겹 닫기 → 다시 누름, details-menu-back.js) 처리가 다 끝난 다음 차례에 연다.
      // 같은 누름 안에서 열면 폰에서 막 연 조직 상세가 그 누름의 뒷정리와 겹쳐 열리지 않는다(E2E 412px로 확인).
      if (d.rwOpen) { if (typeof ctl.openSource === 'function' && l.kind === 'org_update') setTimeout(() => ctl.openSource({org: hit.org, record: `up:${l.key}`}, b), 0); return; }
      if (d.rwEvent) { void import('./event-open.js').then(m => m.openGoogleEvent(l.key, l.cal)).catch(() => say('일정을 열지 못했어요.', true)); return; }
      if (ctl.readOnly()) return;
      if (d.rwDel) { if (l.kind === 'org_update') void deleteLine(hit, box?.querySelector('summary') || b); return; }
      if (d.rwWhole || d.rwShort) { void setText({key: l.key, whole: !!d.rwWhole}, d.rwWhole ? TEXT.whole : TEXT.short); return; }
      if (d.rwKeep) { openAdd(hit.org, {mode: l.end_day ? 'range' : 'day', day: l.day, end_day: l.end_day || '', body: l.full || l.orig || l.text}); return; }
      if (d.rwDay) { if (dated(l)) openEdit(hit.org, l, 'day'); return; }
      if (d.rwEdit) { openEdit(hit.org, l); return; }
      if (d.rwOut) void mark(l, {choice: 'out'}, TEXT.out);
      else if (d.rwIn) void mark(l, {choice: 'in'}, TEXT.placed);
      else if (d.rwBack) void mark(l, {choice: null}, TEXT.back);
    });
  };
  // 다른 화면(같은 탭)이 바꾸면 다시 읽기, 화면이 다시 보이면 다시 읽기(캐시 지우기가 아니라 다시 읽기).
  const quiet = () => { if (ctl.status === 'ready' && !ctl.busy && !ctl.editing && ctl.host?.isConnected) void ctl.load(ctl.orgs, {quiet: true}); };
  window.addEventListener(EVENT, e => { if (e.detail?.source !== ctl.id) quiet(); });
  window.addEventListener('kptu:api-saved', e => { if (!ctl.busy && String(e.detail?.path || '').includes('/app_suborganization_updates')) quiet(); });
  window.addEventListener('kptu:org-records-changed', quiet); // 조직 기록 휴지통으로 옮김·되돌리기·휴지통에서 되살리기(TRASH-조직기록 ②)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') quiet(); });
  return ctl;
}
export const RECORD_WINDOW_EVENT = EVENT;

// 조직보고 표(조직 | 조직현황) — 담당조직 [전체 표]·홈 [주간 정리] 4.·업무일지가 이 함수 하나로 그린다.
// orgs = [{id, name}] 보고 순서. orgHtml(o) 조직 칸 안쪽, stageOf(o) 조직 이름 밑 작은 글(쟁의 단계).
// orderMenu = 표 위 오른쪽 [⋯](줄 순서)를 이 함수가 그릴지(false면 화면이 ctl.orderMenuHtml()을 자기 위쪽 줄에 둔다).
// cellHtml(o) = 그 조직 칸을 화면이 따로 그릴 때(예: 홈 [주간 정리] 4.의 '투쟁 사업장 보고 참고' 한 줄), null이면 창 칸.
export function windowTableHtml(ctl, orgs, {msg = '', error = false, orgHtml = null, stageOf = null, headOrg = word('조직'), headRows = word('조직현황'), tableClass = '', cellHtml = null, orderMenu = true} = {}) {
  if (ctl.status === 'error') return failHtml({text: TEXT.failed, retry: 'data-rw-reload'});
  if (ctl.status !== 'ready') return waitHtml({rows: 2});
  if (!orgs.length) return emptyHtml(word('담당조직 없음'));
  const rows = orgs.map(o => { const stage = stageOf ? stageOf(o) : ''; return `<tr data-wl-org-row="${esc(o.id)}"><th scope="row" class="wl-c-org"><div class="wl-org-line">${orgHtml ? orgHtml(o) : `<span class="wl-org" title="${esc(o.name)}">${esc(o.name)}</span>`}</div>${stage ? `<span class="wl-stage">${esc(stage)}</span>` : ''}</th><td class="wl-c-rows">${(cellHtml && cellHtml(o)) || ctl.cellHtml(o.id)}</td></tr>`; }).join('');
  const tools = orderMenu ? `<div class="wl-tools">${ctl.textSegHtml()}${ctl.orderMenuHtml()}</div>` : '';
  return `${tools}${ctl.noteHtml()}<table class="wl-table${tableClass ? ` ${tableClass}` : ''}" data-wl-table data-rw-table><thead><tr><th scope="col" class="wl-c-org">${headOrg}</th><th scope="col">${esc(headRows)}</th></tr></thead><tbody>${rows}</tbody></table>`
    + `<p class="wl-status${error ? ' is-error' : ''}" role="status" aria-live="polite" data-wl-status>${esc(msg)}</p>`;
}
