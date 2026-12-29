// MCP-다른AI(설계 docs/design/mcp-other-ai.md 4절, 요청 5427번): 내 프로필 'AI 연결' 장 아래쪽, Claude 말고 등록한 AI 연결(ChatGPT·Gemini 등)의 화면 주인 하나.
// - 연결 표(app_mcp_clients)의 일반 줄(kind 'general', client_key가 claude가 아닌 것)마다 묶음 하나. 줄은 SQL로만 생기고(자동 등록 없음) 꺼진 채로 생긴다.
//   줄이 없으면 이 자리는 비어 있다(숨김이 아니라 그리지 않음). 줄 수·순서는 받은 뒤 한 번에 그리고, 그 뒤에는 줄 안 글과 스위치만 바뀐다.
// - 묶음 안: 연결 켜기 / 이번 달 읽은 횟수 / 읽을 영역 / 쓰기 켜기 + 최근 수정한 것(되돌리기) / 최근 읽은 기록 / 이 연결 끊기.
//   고치는 칸은 그 줄 하나의 enabled·area_*·write_on·revoked_before뿐(주인만·일반 로그인만·칸 단위 권한 — Claude 연결·텔레그램 봇 연결과 같은 겹).
//   어느 AI의 열쇠로도 이 줄들을 못 바꾼다(위임 열쇠는 고치기 정책이 거절).
// - 칸을 그리는 것은 편의다. 실제로 막는 것은 DB 문지기다(연결 줄·스위치·끊은 시각·영역·쓰기 스위치·연결마다 따로 세는 상한).
// - 기록은 그 연결 것만(client_key). 검색어·내용은 기록에 없다. 기기에는 아무것도 남기지 않는다(모두 서버 저장).
import {otherClients, clientRowUrl, logFilter} from './ai-clients-model.mjs';
import {toolLabel, statusLabel, monthStartIso, COUNT_CAP, countText, READ_AREAS, AREA_COLUMNS, READ_AREA_COLUMNS, shownAreas, writeLabel, writeChars, undoError} from './mcp-read-model.mjs';
import {canUndo, confirmUndo, runUndo} from './mcp-write-undo.js';
import {myFeatures} from './my-features.js';
import {formatSeoulTime} from './meeting-time.js';
import {waitHtml, failHtml} from './wait-state.js';
import {askConfirm} from './small-notice.js';
import {esc, groupHtml, switchRow, infoRow, foldRow, actionRow, noteHtml} from './settings-list.mjs';
import {readRows} from './page-reads.mjs';
import {focusKeeper} from './keep-focus.js';

const CLIENTS = '/rest/v1/app_mcp_clients';
const LOG = '/rest/v1/app_mcp_read_log';
const WLOG = '/rest/v1/app_mcp_write_log';
const ROW_FIELDS = 'workspace_id,client_id,client_key,name,redirect_uri,kind,enabled,write_on,revoked_before';
const WFIELDS = 'id,called_at,kind,action,chars_before,chars_after,undone_at,target_id,files,file_bytes';
const RECENT = 10, WRECENT = 20;
const when = at => formatSeoulTime(at, {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'});

/** host 안을 이 함수만 그린다. 다른 AI 연결 줄이 없으면 비어 있다. onClients: 연결 줄이 바뀔 때마다(첫 화면 줄의 켜짐·꺼짐은 Claude 칸이 모아 알린다). */
export function mountAiClientsSettings(host, {rt = window.KPTURuntime, now = () => new Date(), onClients} = {}) {
  let clients = [], features = [], busy = false, loading = null;
  // 저장하는 중인 스위치 {key(연결), field(칸), on}: 저장이 끝날 때까지 누른 모양 그대로 보이고, 실패하면 서버 값으로 돌아간다.
  let pending = null;
  const keep = focusKeeper(host);
  const sw = (c, field, on) => { const mine = pending?.key === c.key && pending.field === field; return {checked: mine ? pending.on : on, disabled: busy && !mine}; };
  // 연결마다: 최근 읽은 기록(null = 읽는 중)·이번 달 횟수·최근 수정한 것·오류 글.
  const logs = new Map();
  const logOf = key => { if (!logs.has(key)) logs.set(key, {recent: null, month: null, failed: false, writes: null, writesFailed: false, error: ''}); return logs.get(key); };
  const canWrite = () => features.includes('mcp_write');
  const find = key => clients.find(c => c.key === key) || null;
  const openNow = name => new Set([...host.querySelectorAll(`[${name}][open]`)].map(el => el.getAttribute(name)));

  function groupFor(c, readOpen, wroteOpen) {
    const l = logOf(c.key), who = c.name;
    let log;
    if (l.failed) log = failHtml({retry: 'data-ac-retry'});
    else if (!l.recent) log = waitHtml({rows: 2});
    else if (!l.recent.length) log = '';
    else log = `<ol class="mr-log">${l.recent.map(r => `<li>${infoRow({label: toolLabel(r.tool), desc: when(r.called_at), sum: `${statusLabel(r.status)}${Number(r.result_count) > 0 ? ` · ${Number(r.result_count).toLocaleString('ko-KR')}건` : ''}`, sumAttrs: {class: `mr-r mr-${r.status}`}})}</li>`).join('')}</ol>`;
    let wlog = '';
    if (canWrite()) {
      if (l.writesFailed) wlog = failHtml({retry: 'data-ac-wretry'});
      else if (!l.writes) wlog = waitHtml({rows: 2});
      else if (l.writes.length) wlog = `<ol class="mr-log">${l.writes.map(r => `<li>${canUndo(r)
        ? actionRow({label: writeLabel(r), desc: [when(r.called_at), writeChars(r)].filter(Boolean).join(' · '), sum: '되돌리기', disabled: busy, attrs: {'data-ac-undo': r.id, 'data-ac-of': c.key}})
        : infoRow({label: writeLabel(r), desc: [when(r.called_at), writeChars(r)].filter(Boolean).join(' · '), sum: r.undone_at ? '되돌림' : ''})}</li>`).join('')}</ol>`;
    }
    return `<section class="ac-client" data-ac-client="${esc(c.key)}">`
      + groupHtml([
        switchRow({label: '연결 켜기', desc: canWrite() ? '내 기록을 읽어요(쓰기는 아래 스위치)' : '내 기록을 읽기만 해요', ...sw(c, 'enabled', c.enabled), attrs: {'data-ac-enabled': c.key}, ariaLabel: `${who} 연결 켜기`}),
        infoRow({label: '이번 달 읽은 횟수', sum: l.month == null ? '' : countText(l.month), sumAttrs: {'data-ac-month': c.key}}),
      ], {title: who})
      + groupHtml(shownAreas(features, c.has).map(a => switchRow({label: a.label, desc: a.desc, ...sw(c, `area_${a.key}`, c.areas[a.key]),
        attrs: {'data-ac-area': a.key, 'data-ac-of': c.key}, ariaLabel: `${who}가 ${a.label} 읽기`})), {title: `${who} · 읽을 영역`})
      + noteHtml(`켠 영역에서 읽은 내용은 ${who}를 만든 회사로 나가요 · 앱 잠금을 건 영역·잠근 폴더는 읽지 않아요`)
      + (canWrite() ? groupHtml([
        switchRow({label: '쓰기 켜기', desc: '내가 대화에서 시킨 것만 써요 · 삭제는 휴지통으로', ...sw(c, 'write_on', c.writeOn), attrs: {'data-ac-write': c.key}, ariaLabel: `${who} 쓰기 켜기`}),
        foldRow({label: '최근 수정한 것', sum: l.writes ? (l.writes.length ? `${l.writes.length}줄` : '없음') : '', body: wlog, attrs: {'data-ac-wlog': c.key}, open: wroteOpen.has(c.key)}),
      ], {title: `${who} · 쓰기`}) : '')
      + `<p class="sl-status sl-error mr-error" role="alert" data-ac-error="${esc(c.key)}"${l.error ? '' : ' hidden'}>${esc(l.error)}</p>`
      + groupHtml([
        foldRow({label: '최근 읽은 기록', sum: l.recent ? (l.recent.length ? `${l.recent.length}줄` : '없음') : '', body: log, attrs: {'data-ac-log': c.key}, open: readOpen.has(c.key)}),
        actionRow({label: '이 연결 끊기', desc: c.revokedBefore ? `마지막으로 끊은 때 ${when(c.revokedBefore)}` : '', danger: true, disabled: busy, attrs: {'data-ac-revoke': c.key}}),
      ])
      + '</section>';
  }

  function render() {
    if (!clients.length) { host.innerHTML = ''; return; }
    const readOpen = openNow('data-ac-log'), wroteOpen = openNow('data-ac-wlog');
    keep(() => { host.innerHTML = clients.map(c => groupFor(c, readOpen, wroteOpen)).join(''); });
  }

  // 그 줄 하나만 고친다. 서버가 돌려준 줄로 화면 값을 맞춘다(돌려준 줄이 하나가 아니면 저장 안 된 것).
  async function patch(c, body) {
    const rows = await rt.api(`${clientRowUrl(c)}&select=${ROW_FIELDS},${areaColumns.join(',')}`, {method: 'PATCH', body, prefer: 'return=representation', singleFlight: false});
    const next = otherClients(rows);
    if (next.length !== 1 || next[0].clientId !== c.clientId) throw new Error('not_saved');
    clients = clients.map(x => (x.clientId === c.clientId ? next[0] : x));
    onClients?.(clients);
  }
  async function save(key, body, failText = '저장하지 못했어요. 잠시 뒤 다시 해 주세요.') {
    const c = find(key);
    if (!c || busy) { render(); return; } // 앞 저장이 끝나기 전에 또 누른 것: 저장하는 모양 그대로 둔다
    const l = logOf(key), [field, on] = Object.entries(body)[0];
    busy = true; pending = typeof on === 'boolean' ? {key, field, on} : null; l.error = ''; render();
    try { await patch(c, body); } catch { l.error = failText; }
    busy = false; pending = null; render();
  }

  host.addEventListener('change', e => {
    const t = e.target;
    const on = t.getAttribute?.('data-ac-enabled'), wr = t.getAttribute?.('data-ac-write');
    if (on) { void save(on, {enabled: t.checked}); return; }
    if (wr) { if (canWrite()) void save(wr, {write_on: t.checked}); return; }
    const el = t.closest?.('[data-ac-area]');
    const area = el?.getAttribute('data-ac-area');
    if (area && READ_AREAS.some(a => a.key === area)) void save(el.getAttribute('data-ac-of'), {[`area_${area}`]: t.checked});
  });
  host.addEventListener('click', async e => {
    const t = e.target;
    const of = t.closest?.('[data-ac-client]')?.getAttribute('data-ac-client');
    if (t.closest?.('[data-ac-retry]')) { if (find(of)) void loadLog(of); return; }
    if (t.closest?.('[data-ac-wretry]')) { if (find(of)) void loadWrites(of); return; }
    const undoBtn = t.closest?.('[data-ac-undo]');
    if (undoBtn) {
      const key = undoBtn.getAttribute('data-ac-of'), c = find(key), l = logOf(key);
      const row = (l.writes || []).find(r => r.id === undoBtn.getAttribute('data-ac-undo'));
      if (busy || !c || !canWrite() || !canUndo(row)) return;
      if (!(await confirmUndo(undoBtn, row, c.name))) return;
      busy = true; l.error = ''; render();
      try { await runUndo(rt, row); } catch (err) { l.error = undoError(err); }
      busy = false;
      await loadWrites(key);
      return;
    }
    const off = t.closest?.('[data-ac-revoke]');
    if (!off || busy) return;
    const c = find(off.getAttribute('data-ac-revoke'));
    if (!c) return;
    if (!(await askConfirm(off, {text: `${c.name} 연결을 끊을까요?`, note: `바로 막혀요. 다른 AI 연결은 그대로예요. 다시 쓰려면 ${c.name}에서 다시 연결해야 해요.`, ok: '끊기', danger: true}))) return;
    await save(c.key, {revoked_before: now().toISOString()}, '끊지 못했어요. 잠시 뒤 다시 해 주세요.');
  });

  async function loadLog(key) {
    const l = logOf(key);
    l.failed = false; l.recent = null; render();
    try {
      const [rows, ids] = await Promise.all([
        rt.api(`${LOG}?select=called_at,tool,status,result_count&${logFilter(key)}&order=called_at.desc&limit=${RECENT}`, {singleFlight: false}),
        readRows(rt, `${LOG}?select=id&${logFilter(key)}&called_at=gte.${encodeURIComponent(monthStartIso(now()))}&order=id.asc`, {options: {singleFlight: false}, max: COUNT_CAP, soft: true}),
      ]);
      l.recent = Array.isArray(rows) ? rows : [];
      l.month = ids.length;
    } catch { l.failed = true; }
    render();
  }
  async function loadWrites(key) {
    const l = logOf(key);
    l.writesFailed = false; l.writes = null; render();
    try {
      const rows = await rt.api(`${WLOG}?select=${WFIELDS}&action=neq.read&${logFilter(key)}&order=called_at.desc&limit=${WRECENT}`, {singleFlight: false});
      l.writes = Array.isArray(rows) ? rows : [];
    } catch { l.writesFailed = true; }
    render();
  }

  const readClients = cols => rt.api(`${CLIENTS}?kind=eq.general&client_key=neq.claude&select=${ROW_FIELDS},${cols.join(',')}&order=created_at.asc&limit=10`, {singleFlight: false});
  // Claude 칸의 [모든 연결 끊기] 뒤: 끊은 때는 서버가 연결 줄마다 옮겨 적으므로 줄만 다시 읽는다(기록·접힘은 그대로). 못 읽으면 전 모양 그대로.
  async function refresh() {
    if (!clients.length) return;
    try {
      const next = otherClients(await readClients(areaColumns)).filter(c => c.workspaceId);
      clients = clients.map(c => next.find(n => n.clientId === c.clientId) || c);
    } catch { return; }
    onClients?.(clients); render();
  }

  // 늦게 생긴 영역 칸(저장한 글)이 연결 표에 아직 없으면 그 칸을 뺀 모양으로 한 번 더 읽는다(그 줄만 안 그림).
  let areaColumns = READ_AREA_COLUMNS;
  async function load() {
    if (loading) return loading;
    loading = (async () => {
      let next = [], list = [], got = true;
      try {
        const [f, rows] = await Promise.all([
          myFeatures(rt).catch(() => []),
          readClients(READ_AREA_COLUMNS).catch(() => { areaColumns = AREA_COLUMNS; return readClients(AREA_COLUMNS); }),
        ]);
        list = Array.isArray(f) ? f : [];
        next = otherClients(rows).filter(c => c.workspaceId);
      } catch { next = []; got = false; } // 표가 없거나 못 읽음 → 이 자리 없음
      clients = next; features = list;
      if (got) onClients?.(clients);
      render();
      await Promise.all(clients.flatMap(c => [loadLog(c.key), canWrite() ? loadWrites(c.key) : null]));
    })().finally(() => { loading = null; });
    return loading;
  }
  return {load, refresh};
}
