// PHOTO-더하기 P7 사진에서 업무 기록에 넣기(요청 4180번 ①-7, 설계 docs/design/photo-more-features.md 7절): 넣을 곳 고르는 판 하나와 넣기.
// 사진 크게 보기 [더보기]·고르기 아래 줄 [메뉴]·사진 메뉴(우클릭·⋯)가 같은 openRecordPick을 부른다. 계산·글은 photo-to-record-model.mjs.
// 새 저장 길은 없다 — 네 가지 모두 이미 있는 주인 길 그대로:
//  - 기존 사업 보고: 보고 결과 창의 사진 올리기와 같은 들머리(library-upload.js KPTULibrary.sendForMeeting, 공용 뒤 줄 — 진행·[다시 올리기]는 하단바 위 한 줄).
//  - 새 사업 보고: 보고 쓰기 창(team.js KPTUReportEntry.open)을 사진이 붙은 채 열고 [저장] 때 올린다.
//  - 기존 조직 기록: 기록 수정 칸 [📎 첨부]와 같은 길(update-places.js addFilesToRecord). 파일을 붙일 수 있는 기록(업데이트 원본이 있는 줄)만 목록에 나온다.
//  - 새 조직 기록: 조직 기록 입력칸과 같은 길(update-places.js saveUpdateFilesBehind, fileRecord).
// 목록은 자기 작업공간 기록만(RLS 그대로), 조직은 내 담당조직만(기록할 곳 창과 같은 규칙). 공유로 보이는 남의 기록은 넣지 않는다.
// 사진 원본은 그대로 두고 사본을 붙인다. 위치·사진 이름·기록 제목은 로그에 찍지 않는다. 기기에 아무것도 저장하지 않는다(마지막 고른 쪽은 이 접속 동안 메모리).
import {openBottomSheet, closeBottomSheet} from './bottom-sheet.js';
import {notify} from './small-notice.js';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {readWeekMeetings, ownerScope} from './journal-data.js';
import {readLinkRecords, readRecordPages, noteExcerpt, recordLocked} from './basket-link-records.js';
import {pickMyOrganizations} from './my-organizations.js';
import {seoulClock, seoulDateKey, seoulInputValue, addSeoulDays} from './meeting-time.js';
import {reportKindOf} from './report-kinds.mjs';
import {anyMouse} from './input-kind.mjs';
import {word} from './brand/brand.mjs';
import {RECORD_SIDES, RECORD_WORD, RECORD_FIND_MAX, sideName, newText, headText, photoDays, photoTaken, meetingRows, orgRows, nearFirst, recentFirst, rowText, findWord, nameHit,
  askText, takeText, queuedText, failText, missText} from './photo-to-record-model.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const enc = encodeURIComponent;
const dayIso = day => new Date(`${day}T00:00:00+09:00`).toISOString();
const nextDay = day => seoulDateKey(addSeoulDays(day, 1));
const workspaceOf = rt => rt?.context?.read?.()?.workspace?.id || '';
const userOf = rt => rt?.context?.read?.()?.user?.id || '';
const FIND_BACK_DAYS = 180, FIND_WAIT_MS = 250;
const MEETING_FIND_FIELDS = 'id,title,series_name,meeting_at,activity_kind,project_id';
let lastSide = 'meeting', lastSideFor = ''; // 마지막에 고른 쪽 — 이 접속·이 사람 동안만(메모리)

// ---------- 읽기 ----------
// 내 담당조직(id → 이름). 기록할 곳 창과 같은 규칙: 담당을 정하지 않았으면 고를 조직이 없다.
async function readMyOrgs(rt) {
  const [orgs, mine] = await Promise.all([
    readRecordPages(`/rest/v1/app_suborganizations?workspace_id=eq.${enc(workspaceOf(rt))}&active=eq.true&select=id,name,active&order=id.asc`, rt),
    readRecordPages(`/rest/v1/app_suborganization_assignees?user_id=eq.${enc(userOf(rt))}&select=organization_id&order=organization_id.asc`, rt),
  ]);
  return pickMyOrganizations(orgs, mine, {whenNone: 'none'}).filter(o => o?.id).map(o => ({id: String(o.id), name: String(o.name || '').trim() || word('이름 없는 조직')}))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}
const shownLinks = rows => rows.filter(r => !recordLocked(r));
const rowOpts = {clock: seoulClock, dayOf: v => (v ? seoulDateKey(v) : ''), kindOf: reportKindOf, excerpt: noteExcerpt};
// 그 무렵(고른 사진을 찍은 날들)의 사업 보고·조직 기록.
async function readNear(days, orgs, rt) {
  const names = new Map(orgs.map(o => [o.id, o.name])), ids = orgs.map(o => o.id);
  const per = await Promise.all(days.map(day => Promise.all([
    readWeekMeetings(day, rt, {days: 1}),
    ids.length ? readLinkRecords({kind: 'organization', targetIds: ids, weekStart: dayIso(day), weekEnd: dayIso(nextDay(day)), withFiles: true}, rt) : [],
  ])));
  return {meeting: meetingRows(per.flatMap(p => p[0]), rowOpts), org: orgRows(shownLinks(per.flatMap(p => p[1])), names, rowOpts)};
}
// 다른 날 기록 찾기: 사업 보고는 이름으로, 조직 기록은 조직 이름으로(최근 FIND_BACK_DAYS일). 자기 작업공간만.
async function findRecords(side, q, orgs, rt) {
  if (side === 'meeting') {
    const like = enc(`*${q}*`);
    const rows = await rt.api(`/rest/v1/app_meetings?workspace_id=eq.${enc(workspaceOf(rt))}&or=(title.ilike.${like},series_name.ilike.${like})&select=${MEETING_FIND_FIELDS}&order=meeting_at.desc,id.desc&limit=${RECORD_FIND_MAX}`);
    return meetingRows(Array.isArray(rows) ? rows : [], rowOpts);
  }
  const hit = orgs.filter(o => nameHit(o.name, q)).slice(0, 10);
  if (!hit.length) return [];
  const from = dayIso(seoulDateKey(addSeoulDays(seoulDateKey(new Date()), -FIND_BACK_DAYS)));
  const links = await readLinkRecords({kind: 'organization', targetIds: hit.map(o => o.id), weekStart: from, withFiles: true}, rt);
  return recentFirst(orgRows(shownLinks(links), new Map(hit.map(o => [o.id, o.name])), rowOpts)).slice(0, RECORD_FIND_MAX);
}

// ---------- 넣기 ----------
// 사진을 파일로(한 장씩 받기). 못 받은 장은 failed로 돌려준다.
async function takeFiles(items, fileOf) {
  const got = await Promise.all(items.map(item => Promise.resolve().then(() => fileOf(item)).catch(() => null)));
  return {files: got.filter(Boolean), okItems: items.filter((_, i) => got[i]), failed: items.filter((_, i) => !got[i])};
}
async function libraryReady() {
  const loader = window.KPTUViewLoader;
  if (loader?.load && !loader.isLoaded?.('library')) await loader.load('library');
  if (!(await window.__KPTU_LIBRARY_UPLOAD_READY__) || typeof window.KPTULibrary?.sendForMeeting !== 'function') throw new Error('업무 자료 업로드를 불러오지 못했어요.');
}
const uploadBatchOf = (m, noteId, attachments, files) => { const batch = m.createUploadBatch(noteId, attachments); batch.entries = files.map(file => ({file, kind: 'pending', label: '대기'})); return batch; };
let busy = false;
// job: {kind:'meeting'|'org'|'new-org', row?, org?, text?} — 판이 닫힌 뒤 뒤에서 돈다. 사진 화면은 보던 자리 그대로.
async function put(job, ctx) {
  const {items, rt, fileOf, done, leave} = ctx, side = job.kind === 'meeting' ? 'meeting' : 'org';
  const scope = ownerScope(rt), still = () => scope === ownerScope(rt);
  let after = null; // 새 조직 기록이 이미 생긴 뒤의 [다시] — 또 새 기록을 만들지 않고 그 기록에 더한다
  const again = list => ({label: RECORD_WORD.retry, run: ({close}) => { close(); if (after) void after(list); else void put(job, {...ctx, items: list}); }});
  if (busy) { notify('앞에서 넣는 중이에요. 잠시 뒤 다시 눌러 주세요.'); return; }
  busy = true;
  let wait = null;
  try {
    wait = notify(takeText(items.length), {ms: 30000, record: false});
    const took = await takeFiles(items, fileOf);
    if (!still()) return;
    if (!took.files.length) { notify(missText(items.length), {error: true, actions: [again(items)]}); return; }
    let look = null;
    if (job.kind === 'meeting') {
      await libraryReady();
      if (!still()) return;
      // 보고 결과 창의 사진 올리기와 같은 들머리. 올리는 진행·끝·못 올린 것 [다시 올리기]는 하단바 위 한 줄이 맡는다 — 여기서 같은 사진을 또 올리지 않는다.
      window.KPTULibrary.sendForMeeting(job.row.target, took.files);
      look = () => import('./report-open.js').then(m => m.openReport(job.row.id));
    } else {
      const [upload, places] = await Promise.all([import('./basket-upload.js'), import('./update-places.js')]);
      if (!still()) return;
      const org = job.kind === 'org' ? {id: job.row.orgId, name: job.row.title} : job.org, where = `${org.name} 기록`, place = [{kind: 'organization', id: org.id}];
      // 올리기는 그 기록의 뒤 줄에서 한 장씩(화면을 옮겨도 끝까지, 진행·끝·[다시 올리기]는 하단바 위 한 줄). 여기서는 줄에 세우는 데까지만 기다린다.
      if (job.kind === 'org') void places.addFilesToRecord({noteId: job.row.id, places: place, batch: uploadBatchOf(upload, job.row.id, [...job.row.attachments], took.files), where}, rt);
      else {
        const batch = uploadBatchOf(upload, null, [], took.files);
        let sent = false, first; const sending = new Promise(ok => { first = ok; });
        const saved = await places.saveUpdateFilesBehind({places: place, text: job.text || '', batch, fileRecord: true, where, done: () => { sent = true; first(); }}, rt);
        if (saved?.stale || !still()) return;
        // 못 받은 사진의 [다시]: 앞 사진이 다 올라간 뒤(글이 없으면 그때 기록이 생긴다) 그 기록의 첨부 길로.
        after = async list => {
          if (!sent) notify('앞 사진을 다 올린 뒤 이어서 넣을게요.', {record: false});
          await sending;
          if (!still()) return;
          if (!batch.note_id) { notify('앞 사진이 올라가지 않아 이어 넣지 못했어요. 앞 사진을 먼저 다시 올려 주세요.', {error: true, record: false, actions: [again(list)]}); return; }
          await put({kind: 'org', row: {id: batch.note_id, orgId: org.id, title: org.name, attachments: batch.attachments || []}}, {...ctx, items: list});
        };
        // 글은 저장됐지만 조직에 잇지 못했으면(잊지 말기에 남음) 넣었다고 말하지 않는다 — 조직 기록 입력칸과 같은 한 줄.
        if (saved?.linkError) { wait?.close?.(); notify(places.linkFailText, {error: true, record: false, ms: 8000}); return; }
      }
      if (!still()) return;
      look = () => import('./place-open.js').then(m => m.openPlace('organization', org.id));
    }
    if (!took.failed.length) done();
    const actions = [{label: RECORD_WORD.look, run: ({close}) => { close(); leave(); void look().catch(() => {}); }}, ...(took.failed.length ? [again(took.failed)] : [])];
    notify(queuedText(side, took.files.length), {ms: took.failed.length ? 8000 : 5000, record: false, actions, ...(took.failed.length ? {note: missText(took.failed.length)} : {})});
  } catch (error) {
    wait?.close?.();
    if (still()) notify(failText(side), {error: true, record: false, note: error?.code || error?.status ? '' : String(error?.message || '').slice(0, 120), actions: [again(items)]});
  } finally { busy = false; if (!still()) wait?.close?.(); }
}
// 새 사업 보고: 보고 쓰기 창을 사진이 붙은 채 연다(저장은 그 창의 [저장]). 저장했을 때만 고르기를 푼다.
async function newReport(ctx) {
  const {items, rt, fileOf, done, leave} = ctx, scope = ownerScope(rt);
  if (busy) { notify('앞에서 넣는 중이에요. 잠시 뒤 다시 눌러 주세요.'); return; }
  busy = true;
  try {
    notify(takeText(items.length), {ms: 30000, record: false});
    const took = await takeFiles(items, fileOf);
    if (scope !== ownerScope(rt)) return;
    if (!took.files.length) { notify(missText(items.length), {error: true}); return; }
    await window.KPTUViewLoader?.prepare?.('meetings');
    if (!window.KPTUReportEntry?.open) throw new Error('missing');
    if (scope !== ownerScope(rt)) return;
    leave();
    const taken = photoTaken(items), opened = await window.KPTUReportEntry.open({at: taken ? seoulInputValue(taken) : '', files: took.files, trigger: document.body, onSaved: () => { if (!took.failed.length) done(); }}); // 못 받은 사진이 있으면 고른 채로 둔다
    if (opened && took.failed.length) notify(missText(took.failed.length), {error: true, record: false}); // 붙은 사진은 쓰기 창의 사진 칸에 보인다
  } catch { notify(`${sideName('meeting')} 쓰기 창을 열지 못했어요. 잠시 뒤 다시 해 주세요.`, {error: true, record: false}); }
  finally { busy = false; }
}

// ---------- 넣을 곳 고르는 판 ----------
let openedAt = '';
// opts: {items(사진, 동영상 뺀 것), rt, fileOf(item) → File, done()(다 들어감 — 고르기 풀기), leave()(사진 화면을 떠나기 전 크게 보기 닫기), over(20장 넘게 골랐음)}
export function openRecordPick(trigger, {items, rt = window.KPTURuntime, fileOf, done = () => {}, leave = () => {}, over = false} = {}) {
  openedAt = window.KPTURouter?.current || '';
  const scope = ownerScope(rt), ctx = {items, rt, fileOf, done, leave};
  if (lastSideFor !== scope) { lastSideFor = scope; lastSide = 'meeting'; }
  // step: list(그 무렵·찾기) · ask(이 기록에 넣을까요?) · orgs(새 조직 기록 — 조직 고르기) · write(글 한 칸)
  const P = {side: RECORD_SIDES.includes(lastSide) ? lastSide : 'meeting', step: 'list', near: null, orgs: null, failed: false, q: '', found: null, finding: 0, row: null, org: null};
  const seg = RECORD_SIDES.map(s => `<button type="button" class="ds-seg-btn" data-ptr-side="${s}" aria-pressed="false">${esc(sideName(s))}</button>`).join('');
  const html = `<div class="bottom-sheet-head ptr-head"><b>${esc(headText(items.length, over))}</b><button type="button" class="icon-btn" data-ptr-close aria-label="닫기">✕</button></div>`
    + `<div class="ptr-sides"><span class="ds-seg" role="group" aria-label="넣을 곳">${seg}</span></div><div class="ptr-body" data-ptr-body></div>`;
  const sheet = openBottomSheet({id: 'photoRecordSheet', className: 'ptr-sheet', label: '업무 기록에 넣기', html, trigger, dirty: () => !!q('[data-ptr-text]')?.value.trim(), host: document.querySelector('#appView') || document.body, onClick: click});
  const q = s => sheet.panel.querySelector(s), body = q('[data-ptr-body]'), live = () => sheet.panel.isConnected && scope === ownerScope(rt);
  const go = job => { void sheet.close({focus: false}).then(() => (job === 'new-report' ? newReport(ctx) : put(job, ctx))); };
  const rowsNow = () => (P.q ? P.found : nearFirst(P.near?.[P.side], photoTaken(items))) || [];
  const rowHtml = (r, dated) => `<button type="button" class="row-act ptr-row" data-ptr-row="${esc(r.key)}"><span class="ptr-row-text"><b>${esc(rowText(r, {dated}))}</b>${r.sub ? `<span>${esc(r.sub)}</span>` : ''}</span></button>`;
  const orgHtml = o => `<button type="button" class="row-act ptr-row" data-ptr-org="${esc(o.id)}"><span class="ptr-row-text"><b>${esc(o.name)}</b></span></button>`;
  function paintSides() { for (const b of sheet.panel.querySelectorAll('[data-ptr-side]')) b.setAttribute('aria-pressed', String(b.dataset.ptrSide === P.side)); q('.ptr-sides').hidden = P.step !== 'list'; }
  // 목록 칸만 다시 그린다(찾기 칸은 그대로 — 쓰던 글·초점이 남는다).
  function paintList() {
    const host = q('[data-ptr-list]'); if (!host) return;
    if (P.failed) { host.innerHTML = failHtml({retry: 'data-ptr-retry'}); return; }
    if (!P.near || (P.q && P.finding)) { host.innerHTML = waitHtml({rows: 3, h: 40}); return; }
    const rows = rowsNow();
    if (P.q) host.innerHTML = rows.length ? rows.map(r => rowHtml(r, true)).join('') : emptyHtml('찾는 기록 없음');
    else host.innerHTML = rows.length ? `<h4 class="ptr-sec">${esc(RECORD_WORD.near)}</h4>${rows.map(r => rowHtml(r, photoDays(items).length > 1)).join('')}` : '';
  }
  function paint() {
    paintSides();
    if (P.step === 'ask') {
      body.innerHTML = `<p class="ptr-ask">${esc(askText(P.row, items.length))}</p><p class="ptr-ask-row"><b>${esc(rowText(P.row, {dated: true}))}</b>${P.row.sub ? `<span>${esc(P.row.sub)}</span>` : ''}</p>`
        + `<div class="ptr-foot"><button type="button" class="secondary" data-ptr-back>${RECORD_WORD.cancel}</button><button type="button" class="primary" data-ptr-put>${RECORD_WORD.add}</button></div>`;
      q('[data-ptr-put]').focus({preventScroll: true});
    } else if (P.step === 'orgs') {
      body.innerHTML = `<h4 class="ptr-sec">${esc(newText('org').replace(/^＋\s*/, ''))} · ${esc(word('조직 선택'))}</h4><div class="ptr-list">${P.orgs?.length ? P.orgs.map(orgHtml).join('') : emptyHtml(word('기록할 담당조직이 없어요'))}</div>`
        + `<div class="ptr-foot"><button type="button" class="secondary" data-ptr-back>${RECORD_WORD.cancel}</button></div>`;
    } else if (P.step === 'write') {
      body.innerHTML = `<p class="ptr-ask">${esc(P.org.name)} · 사진 ${items.length}장</p><textarea class="ptr-text" data-ptr-text data-autogrow="6" rows="3" maxlength="2000" placeholder="${esc(RECORD_WORD.text)}" aria-label="${esc(RECORD_WORD.text)}"></textarea>`
        + `<div class="ptr-foot"><button type="button" class="secondary" data-ptr-back>${RECORD_WORD.cancel}</button><button type="button" class="primary" data-ptr-put>${RECORD_WORD.add}</button></div>`;
      if (anyMouse()) q('[data-ptr-text]').focus({preventScroll: true});
    } else {
      // ＋ 새로 쓰기 줄은 맨 위 고정 — 그 무렵 목록이 늦게 와도 밀리지 않는다(목록 칸 높이는 미리 잡아 둔다).
      body.innerHTML = `<div class="ptr-new"><button type="button" class="row-act" data-ptr-new>${esc(newText(P.side))}</button></div>`
        + `<input type="search" class="ptr-find" data-ptr-find placeholder="${esc(RECORD_WORD.find)}" aria-label="${esc(RECORD_WORD.find)}" autocomplete="off" enterkeyhint="search" value="${esc(q('[data-ptr-find]')?.value || '')}">`
        + '<div class="ptr-list" data-ptr-list></div>';
      q('[data-ptr-find]').addEventListener('input', onFind);
      paintList();
    }
  }
  let findTimer = 0;
  function onFind(event) {
    const asked = findWord(event.target.value), side = P.side;
    clearTimeout(findTimer);
    if (asked === P.q) return;
    P.q = asked; P.found = null;
    if (!asked) { P.finding = 0; paintList(); return; }
    const run = ++P.finding; paintList();
    findTimer = setTimeout(async () => {
      let rows = [];
      try { rows = await findRecords(side, asked, P.orgs || [], rt); } catch { rows = []; }
      if (!live() || run !== P.finding || side !== P.side || asked !== P.q) return;
      P.found = rows; P.finding = 0; paintList();
    }, FIND_WAIT_MS);
  }
  function click(b) {
    if (b.matches('[data-ptr-close]')) void sheet.leave();
    else if (b.matches('[data-ptr-retry]')) void load();
    else if (b.dataset.ptrSide) { if (b.dataset.ptrSide === P.side) return; P.side = lastSide = b.dataset.ptrSide; P.q = ''; P.found = null; P.finding++; const f = q('[data-ptr-find]'); if (f) f.value = ''; paint(); }
    else if (b.matches('[data-ptr-new]')) { if (P.side === 'meeting') go('new-report'); else if (P.orgs) { P.step = 'orgs'; paint(); } }
    else if (b.dataset.ptrRow) { const row = rowsNow().find(r => r.key === b.dataset.ptrRow); if (row) { P.row = row; P.step = 'ask'; paint(); } }
    else if (b.dataset.ptrOrg) { const org = (P.orgs || []).find(o => o.id === b.dataset.ptrOrg); if (org) { P.org = org; P.step = 'write'; paint(); } }
    else if (b.matches('[data-ptr-back]')) { P.step = P.step === 'write' ? 'orgs' : 'list'; P.row = null; paint(); }
    else if (b.matches('[data-ptr-put]')) {
      if (P.step === 'ask' && P.row) go({kind: P.row.side, row: P.row});
      else if (P.step === 'write' && P.org) go({kind: 'new-org', org: P.org, text: q('[data-ptr-text]')?.value.trim() || ''});
    }
  }
  async function load() {
    P.failed = false; P.near = null; paint();
    try {
      const orgs = await readMyOrgs(rt), near = await readNear(photoDays(items), orgs, rt);
      if (!live()) return;
      P.orgs = orgs; P.near = near;
    } catch { if (!live()) return; P.failed = true; }
    if (P.step === 'list') paintList();
  }
  void load();
  return sheet;
}
// 다른 화면으로 옮기면 판을 닫는다(식물에 넣기 판과 같은 규칙).
window.addEventListener('kptu:view-changed', e => {
  const view = e.detail?.view;
  if (!document.querySelector('#photoRecordSheet')) return;
  if (!openedAt) openedAt = view; else if (view !== openedAt) void closeBottomSheet({focus: false});
});
