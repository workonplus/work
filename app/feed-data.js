// CALL-개인통화함 3단계 (docs/design/call-personal.md): this file is also the ONLY place of the app that names the personal call
// table app_call_personal (personal and 애매 calls; owner RLS, select + hidden_at / raw_text clear / updated_at only) and the move
// function app_call_move. The work reads above (readFeed, readDays, readRaw, patchItem) never touch that table.
// CALL-통화메뉴 4단계: reads and owner writes of app_feed_items / app_feed_days (migration 20261024140000_call_tg_feed)
// for the 통화 screen (call-feed.js). The stored telegram rows are read only (org-key-people.js, tg-source-window.js; docs/design/tg-ai-off.md). Plain owner-RLS REST with the signed-in token, no RPC and
// no Edge: the table's one policy (private.app_is_workspace_owner) and its column grants decide. The signed-in owner may only
// change pinned_at, hidden_at, raw_text (clear only — the guard trigger refuses any other value), organization_id, project_id
// and updated_at; there is no insert or delete. Rows come in through collector-feed only.
import {readRecordPages, LIGHT_PAGE} from './basket-link-records.js';
import {readPages} from './page-reads.mjs';
import {myOrganizationIds} from './my-organizations.js';
import {addDays, kstDay} from './feed-model.mjs';
import {callAiAssist} from './basket-ai-summary.js';
import {word} from './brand/brand.mjs';

const encode = encodeURIComponent;
const ctx = rt => rt?.context?.read?.() || {};
export const workspaceOf = rt => { const id = ctx(rt)?.workspace?.id; if (!id) throw Error('업무 공간을 확인할 수 없어요.'); return id; };
export const scopeOf = rt => { const c = ctx(rt); return `${c?.user?.id || ''}:${c?.workspace?.id || ''}`; };

// raw_text is read only for the one row shown (it may be up to 200 KB).
export const ITEM_FIELDS = 'id,workspace_id,source,day,occurred_at,room_key,room_label,title,summary,points,counterpart,counterpart_basis,speaker_split,raw_count,organization_id,project_id,drive_url,pinned_at,hidden_at,created_at,updated_at';
// The list keeps the last 120 days, read to the end in pages of PAGE rows; older ones stay in the table and in Drive.
export const LIST_DAYS = 120;
const PAGE = 500;
// 주요 인물 '지난 기록'에 쓰는 텔레그램 줄: 글이 많은 표라 필요한 칸만, 최근 TELEGRAM_MAX줄까지 읽는다(넘으면 화면이 어느 날부터 봤는지 알린다).
export const TELEGRAM_MAX = 4000;
export const TELEGRAM_FIELDS = 'id,workspace_id,source,day,occurred_at,room_key,room_label,title,summary,hidden_at';

// size: 가벼운 칸만 읽을 때 한 쪽의 줄 수(서버가 한 번에 주는 최대는 1000).
export async function readFeed(source, rt = window.KPTURuntime, today = kstDay(), {fields = ITEM_FIELDS, max = Infinity, days = LIST_DAYS, size = PAGE} = {}) {
  const ws = workspaceOf(rt), from = addDays(today, -days);
  const rows = await readPages(offset => rt.api(`/rest/v1/app_feed_items?workspace_id=eq.${encode(ws)}&source=eq.${encode(source)}&hidden_at=is.null&day=gte.${from}&select=${fields}&order=day.desc,occurred_at.desc,id.desc&limit=${size}&offset=${offset}`), {size, max, key:`feed:${source}:${size}:${days}`});
  return rows.filter(r => r?.id && r.workspace_id === ws && r.source === source);
}
export async function readDays(source, rt = window.KPTURuntime, today = kstDay()) {
  const ws = workspaceOf(rt);
  return readRecordPages(`/rest/v1/app_feed_days?workspace_id=eq.${encode(ws)}&source=eq.${encode(source)}&day=gte.${addDays(today, -6)}&select=day,source,total_count,kept_count,room_count,personal_count,unsure_count,failed_count&order=day.desc`, rt);
}
// The stored copy of one row: {raw_text, speaker_split, drive_url} or null when the row is gone.
export async function readRaw(id, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt);
  const rows = await rt.api(`/rest/v1/app_feed_items?id=eq.${encode(id)}&workspace_id=eq.${encode(ws)}&select=id,raw_text,speaker_split,drive_url&limit=1`);
  return Array.isArray(rows) && rows[0]?.id === id ? rows[0] : null;
}
// One owner change (only the columns the grant allows). Returns the saved row, or null when it is gone.
const ALLOWED = new Set(['pinned_at', 'hidden_at', 'raw_text', 'organization_id', 'project_id']);
export async function patchItem(id, changes, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt), body = {};
  for (const [k, v] of Object.entries(changes || {})) { if (!ALLOWED.has(k)) throw Error('바꿀 수 없는 칸이에요.'); body[k] = v; }
  if (Object.hasOwn(body, 'raw_text') && body.raw_text !== null) throw Error('전문은 비우기만 할 수 있어요.');
  body.updated_at = new Date().toISOString();
  const rows = await rt.api(`/rest/v1/app_feed_items?id=eq.${encode(id)}&workspace_id=eq.${encode(ws)}&select=${ITEM_FIELDS}`, {method:'PATCH', prefer:'return=representation', body});
  return Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
}
export const setPinned = (id, on, rt) => patchItem(id, {pinned_at:on ? new Date().toISOString() : null}, rt);
export const setHidden = (id, on, rt) => patchItem(id, {hidden_at:on ? new Date().toISOString() : null}, rt);

export async function readOrganizations(rt = window.KPTURuntime) {
  const c = ctx(rt), ws = workspaceOf(rt);
  const [orgs, mine] = await Promise.all([
    readRecordPages(`/rest/v1/app_suborganizations?workspace_id=eq.${encode(ws)}&select=id,name,aliases,active&order=id.asc`, rt),
    readRecordPages(`/rest/v1/app_suborganization_assignees?user_id=eq.${encode(c.user?.id || '')}&select=organization_id&order=organization_id.asc`, rt).catch(() => []),
  ]);
  const rows = orgs.filter(o => o?.id);
  return {orgs:rows, mine:myOrganizationIds(rows, mine)};
}
// CALL-상대표시정리 ④ [직접 쓰기]: 쓴 이름으로 담당조직 한 곳을 새로 만든다. 담당조직 화면의 [담당조직 추가](suborganizations.js saveOrg)와
// 같은 표·같은 칸(app_suborganizations, 작업공간 주인 RLS)이다. 내가 담당을 정해 둔 사람이면(담당 행이 하나라도 있으면) 새 조직도 내 담당에
// 더해(내 프로필 담당 사업장과 같은 app_suborganization_assignees 행) 다음 고르기에도 보이게 한다. 담당을 안 정했으면 모든 조직이 내 것이라 더하지 않는다.
export async function createMyOrganization(name, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt), user = ctx(rt).user?.id || '', text = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!text) throw Error(word('조직 이름을 써 주세요.'));
  if (!user) throw Error('로그인을 확인할 수 없어요.');
  const rows = await rt.api('/rest/v1/app_suborganizations?select=id,name,aliases,active', {method:'POST', prefer:'return=representation',
    body:{workspace_id:ws, name:text, aliases:[], organization_type:'미분류', description:null, created_by:user, active:true, updated_at:new Date().toISOString()}});
  const org = Array.isArray(rows) ? rows[0] : null;
  if (!org?.id) throw Error(word('조직을 만들지 못했어요.'));
  let assigned = false;
  try {
    const had = await rt.api(`/rest/v1/app_suborganization_assignees?user_id=eq.${encode(user)}&select=organization_id&limit=1`);
    if (Array.isArray(had) && had.length) { await rt.api('/rest/v1/app_suborganization_assignees', {method:'POST', body:{organization_id:org.id, user_id:user, assigned_by:user}}); assigned = true; }
  } catch { /* 조직은 만들어졌다. 담당 더하기만 못 했으면 이번 연결은 그대로 되고, 내 프로필 › 담당 사업장에서 더할 수 있다. */ }
  try { window.dispatchEvent(new Event('kptu:suborganization-updated')); } catch {}
  return {org:{id:org.id, name:org.name || text, aliases:Array.isArray(org.aliases) ? org.aliases : [], active:org.active !== false}, assigned};
}

// 조직 연결 (요약 부품 통일 ②, minimal): the row's organization is set, and the summary (default: the core points) is added to that
// organization's 기록 through the existing organization-record path (quick-save.js, app_suborganization_updates owner RLS).
export async function linkOrganization(row, organizationId, summary, rt = window.KPTURuntime) {
  const saved = await patchItem(row.id, {organization_id:organizationId || null}, rt);
  if (!saved) return {saved:null, recorded:false, recordFailed:false};
  const text = String(summary || '').trim();
  if (!organizationId || !text) return {saved, recorded:false, recordFailed:false};
  try {
    const {saveOrganizationUpdate} = await import('./quick-save.js');
    await saveOrganizationUpdate({organization_id:organizationId, raw_text:text, created_by:ctx(rt).user?.id, source_kind:'feed', source_id:row.id}, rt); // ORG-기록하나로 O-4: 원래 통화·텔레그램 줄
    return {saved, recorded:true, recordFailed:false};
  } catch { return {saved, recorded:false, recordFailed:true}; }
}

// ---------- CALL-개인통화함 3단계: 개인 통화함(app_call_personal). 업무 읽기(위)와 섞이지 않게 이 아래에만 둔다.
export const PERSONAL_FIELDS = 'id,workspace_id,kind,day,occurred_at,title,summary,points,counterpart,counterpart_basis,speaker_split,drive_url,hidden_at,moved_at,updated_at';
// personal (개인 통화) and unsure (애매, 정하기 전) rows of the last LIST_DAYS days, newest first; raw_text is not in the list.
export async function readPersonal(rt = window.KPTURuntime, today = kstDay(), {fields = PERSONAL_FIELDS, size = PAGE} = {}) {
  const ws = workspaceOf(rt), from = addDays(today, -LIST_DAYS);
  const rows = await readPages(offset => rt.api(`/rest/v1/app_call_personal?workspace_id=eq.${encode(ws)}&kind=in.(personal,unsure)&hidden_at=is.null&day=gte.${from}&select=${fields}&order=day.desc,occurred_at.desc,id.desc&limit=${size}&offset=${offset}`), {size, key:`feed:personal:${size}`});
  return rows.filter(r => r?.id && r.workspace_id === ws && (r.kind === 'personal' || r.kind === 'unsure')).map(r => ({...r, box:'personal'}));
}
export async function readPersonalRaw(id, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt);
  const rows = await rt.api(`/rest/v1/app_call_personal?id=eq.${encode(id)}&workspace_id=eq.${encode(ws)}&select=id,raw_text,speaker_split,drive_url&limit=1`);
  return Array.isArray(rows) && rows[0]?.id === id ? rows[0] : null;
}
// 지우기(목록에서만)·되돌리기: hidden_at and updated_at are the only columns the owner may change on this table.
export async function setPersonalHidden(id, on, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt), body = {hidden_at:on ? new Date().toISOString() : null, updated_at:new Date().toISOString()};
  const rows = await rt.api(`/rest/v1/app_call_personal?id=eq.${encode(id)}&workspace_id=eq.${encode(ws)}&select=${PERSONAL_FIELDS}`, {method:'PATCH', prefer:'return=representation', body});
  return Array.isArray(rows) && rows.length === 1 ? {...rows[0], box:'personal'} : null;
}
// 옮기기: one DB function (one transaction) moves the call between the two boxes. to = 'work' | 'personal'.
// {ok:true, changed, needsRefill} or {ok:false, error: GONE | DUPLICATE | UNAVAILABLE | REFUSED | UNKNOWN}.
export async function moveCall(id, to, rt = window.KPTURuntime) {
  if (to !== 'work' && to !== 'personal') return {ok:false, error:'REFUSED'};
  let data;
  try { data = await rt.api('/rest/v1/rpc/app_call_move', {method:'POST', body:{p_id:id, p_to:to}, singleFlight:false}); }
  catch (error) {
    const status = Number(error?.status) || 0, text = String(error?.message || '');
    if (/CALL_NOT_FOUND/.test(text)) return {ok:false, error:'GONE'};
    if (status === 409 || /23505|CALL_REF_IN/.test(text)) return {ok:false, error:'DUPLICATE'};
    if (status === 404 || /PGRST202|Could not find the function/i.test(text)) return {ok:false, error:'UNAVAILABLE'};
    return {ok:false, error:status >= 400 && status < 500 ? 'REFUSED' : 'UNKNOWN'};
  }
  if (data && typeof data === 'object' && data.ok === true) return {ok:true, changed:data.changed === true, needsRefill:data.needs_refill === true};
  return {ok:false, error:'UNKNOWN'};
}
// CALL-개인통화함 4단계: 업무로 옮긴 직후 그 한 건만 서버 AI(ai-assist call_refill)가 제목·조직·상대·직함을 다시 채운다.
// 화면은 통화 ID만 보낸다. 저장은 서버가 DB 함수로 하므로 여기서는 쓰지 않는다. Never throws.
// {ok:true, skipped} or {ok:false, code}. An undeployed server answers with a known code and the old values stay.
export async function refillCall(id, rt = window.KPTURuntime, options = {}) {
  const r = await callAiAssist({kind:'call_refill', id}, {rt, ...options});
  return r.ok ? {ok:true, skipped:r.data.skipped === true} : {ok:false, code:r.code};
}
// 업무→개인 안내: has this work call already been read into the ledger? (원장 처리 표 app_ledger_auto_sources, owner RLS.)
// true / false, or null when it cannot be told (the table is not there or the read failed).
export async function readLedgerSeen(id, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt);
  try {
    const rows = await rt.api(`/rest/v1/app_ledger_auto_sources?workspace_id=eq.${encode(ws)}&source_kind=eq.call&source_id=eq.${encode(id)}&select=source_id&limit=1`);
    return Array.isArray(rows) ? rows.length > 0 : null;
  } catch { return null; }
}

// ---------- CALL-손고치기 (docs/design/call-user-edit.md): 통화의 제목·조직·상대 이름·핵심내용을 손으로 고친 값.
// 고친 값은 app_call_edits(소유자 읽기 전용)에 따로 있고 AI가 채운 칸은 그대로다. 쓰기는 DB 함수 app_call_edit 하나로만 한다.
// Map(통화 ID → 사용자 값). 표가 아직 없으면(DB 적용 전) 위로 던져서 화면이 missingTable로 알아본다.
export async function readCallEdits(rt = window.KPTURuntime) {
  const ws = workspaceOf(rt);
  const rows = await readRecordPages(`/rest/v1/app_call_edits?workspace_id=eq.${encode(ws)}&select=call_id,vals&order=call_id.asc`, rt, {size:LIGHT_PAGE});
  return new Map(rows.filter(r => r?.call_id && r.vals && typeof r.vals === 'object').map(r => [r.call_id, r.vals]));
}
// patch 키: title · counterpart · organization_id (업무 통화만) · points · reset(고쳤던 칸 이름 배열 = AI 값으로).
// {ok:true, changed, vals} 또는 {ok:false, error: GONE | INVALID | UNAVAILABLE | REFUSED | UNKNOWN}.
export async function editCall(id, patch, rt = window.KPTURuntime) {
  let data;
  try { data = await rt.api('/rest/v1/rpc/app_call_edit', {method:'POST', body:{p_id:id, p_patch:patch}, singleFlight:false}); }
  catch (error) {
    const status = Number(error?.status) || 0, text = String(error?.message || '');
    if (/CALL_NOT_FOUND/.test(text)) return {ok:false, error:'GONE'};
    if (/CALL_EDIT_|FEED_LINK_SCOPE/.test(text)) return {ok:false, error:'INVALID'};
    if (status === 404 || /PGRST202|Could not find the function/i.test(text)) return {ok:false, error:'UNAVAILABLE'};
    return {ok:false, error:status >= 400 && status < 500 ? 'REFUSED' : 'UNKNOWN'};
  }
  if (data && typeof data === 'object' && data.ok === true && data.vals && typeof data.vals === 'object') return {ok:true, changed:data.changed === true, vals:data.vals};
  return {ok:false, error:'UNKNOWN'};
}
