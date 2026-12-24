// NTP-내틀(요청 4332번, 설계 docs/design/note-prop-templates.md): 노트 속성 칸 '내 틀' 읽기·저장·이름 바꾸기·지우기.
// 서버 표 app_note_prop_templates(migration 20261226120000) — 주인이면서 운영자 기능 full_app 작업공간만 읽고 쓴다(서버 정책이 거절, 이슈 5071번).
// 화면도 기능 답에 full_app이 있을 때만 이 파일을 부른다(myTemplatesAllowed). 기기 저장 없음.
// 표가 아직 없는 서버(DB 적용 전)는 읽기가 {state:'none'}으로 답한다 — 부르는 쪽은 내 틀 단추·줄을 그리지 않고 지금처럼 돈다(오류 창 없음).
import {myFeatures} from './my-features.js';
import {cleanTemplateProps, checkMyTemplateName, MY_TEMPLATE_MAX} from './note-props-model.mjs';

const TABLE = '/rest/v1/app_note_prop_templates';
const FEATURE = 'full_app';
function ws(rt) { const id = rt.context.read()?.workspace?.id; if (!id) throw new Error('업무 공간을 확인할 수 없어요.'); return id; }
const one = (id, rt) => `${TABLE}?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${encodeURIComponent(ws(rt))}`;
const conflict = e => e?.status === 409 || /23505|duplicate/.test(String(e?.code || e?.message || ''));
// 표 없음: PostgREST 404(PGRST205 — 표를 모름) 또는 42P01.
const missing = e => e?.status === 404 || /PGRST205|42P01/.test(String(e?.code || e?.message || ''));
const full = e => /NOTE_PROP_TEMPLATES_FULL/.test(String(e?.message || ''));

// 운영자 작업공간인가(기능 답에 full_app). 답을 모르거나 못 읽으면 아니다(단추를 만들지 않는다).
export async function myTemplatesAllowed(rt = window.KPTURuntime) {
  try { return (await myFeatures(rt)).includes(FEATURE); } catch { return false; }
}
// {state:'ok', rows:[{id, name, props}]} | {state:'none'}(표 없음) | {state:'fail'}. 쓸 수 없는 모양의 줄은 뺀다.
export async function listMyTemplates(rt = window.KPTURuntime) {
  try {
    const rows = await rt.api(`${TABLE}?workspace_id=eq.${encodeURIComponent(ws(rt))}&select=id,name,props&order=name.asc&limit=${MY_TEMPLATE_MAX}`);
    if (!Array.isArray(rows)) return {state: 'fail'};
    return {state: 'ok', rows: rows.map(r => ({id: r?.id, name: r?.name, props: cleanTemplateProps(r?.props)})).filter(r => r.id && typeof r.name === 'string' && r.props)};
  } catch (e) { return {state: missing(e) ? 'none' : 'fail'}; }
}
// 새 틀. 답 {ok:true, row} | {ok:false, conflict:true}(같은 이름) | {ok:false, message}.
export async function addMyTemplate({name, props}, rt = window.KPTURuntime) {
  const bad = checkMyTemplateName(name); if (bad) return {ok: false, message: bad};
  const clean = cleanTemplateProps(props); if (!clean) return {ok: false, message: '저장할 속성 칸이 없어요.'};
  try {
    const rows = await rt.api(`${TABLE}?select=id,name,props`, {method: 'POST', prefer: 'return=representation', body: {workspace_id: ws(rt), name, props: clean}});
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row?.id) return {ok: false, message: '내 틀을 저장하지 못했어요. 다시 해 주세요.'};
    return {ok: true, row: {id: row.id, name: row.name, props: clean}};
  } catch (e) {
    if (conflict(e)) return {ok: false, conflict: true};
    return {ok: false, message: full(e) ? `내 틀은 ${MY_TEMPLATE_MAX}개까지예요. 쓰지 않는 틀을 삭제해 주세요.` : '내 틀을 저장하지 못했어요. 다시 해 주세요.'};
  }
}
// 같은 이름의 틀을 지금 칸으로 바꾼다.
export async function replaceMyTemplate(id, props, rt = window.KPTURuntime) {
  const clean = cleanTemplateProps(props); if (!clean) return {ok: false, message: '저장할 속성 칸이 없어요.'};
  try { await rt.api(one(id, rt), {method: 'PATCH', prefer: 'return=minimal', body: {props: clean}}); return {ok: true, props: clean}; }
  catch { return {ok: false, message: '내 틀을 저장하지 못했어요. 다시 해 주세요.'}; }
}
export async function renameMyTemplate(id, name, rt = window.KPTURuntime) {
  const bad = checkMyTemplateName(name); if (bad) return {ok: false, message: bad};
  try { await rt.api(one(id, rt), {method: 'PATCH', prefer: 'return=minimal', body: {name}}); return {ok: true}; }
  catch (e) { return {ok: false, message: conflict(e) ? '같은 이름의 틀이 있어요.' : '이름을 바꾸지 못했어요. 다시 해 주세요.'}; }
}
export async function removeMyTemplate(id, rt = window.KPTURuntime) {
  try { await rt.api(one(id, rt), {method: 'DELETE', prefer: 'return=minimal'}); return {ok: true}; }
  catch { return {ok: false, message: '내 틀을 삭제하지 못했어요. 다시 해 주세요.'}; }
}
