// MIND-TAB: 생활 › 마음챙김 칸의 서버 길(표 app_mind_pauses·controls·moods·texts, migration 20261226130000).
// 전체 기능('full_app') 작업공간의 주인만 읽고 쓴다 — 서버(RLS)가 거절한다. 화면은 여기 한 곳으로만 표를 부른다(tests/security/mind-tab-isolation.test.mjs).
// 모든 저장은 서버. 기기 저장 없음. 하루 기록의 '이날 마음'(mind-day.js)이 그날 것만 읽고, 그 밖의 화면·보고·찾기·공유는 이 표를 읽지 않는다.
// 저장이 끝날 때마다 'kptu:mind-rows'를 알린다 — 하루 기록이 받아 둔 그날 것을 버리고 다시 읽는다.
const T = name => `/rest/v1/app_mind_${name}`, enc = encodeURIComponent;
// 표가 아직 없음(DB 적용 전) 또는 허용이 없어 거절됨 → 칸을 그리지 않는다.
export const mindMissing = error => /\b(404|PGRST205|42P01)\b/.test(`${error?.status || ''} ${error?.code || ''} ${error?.message || ''}`);
const wsId = rt => rt?.context?.read?.()?.workspace?.id || '';
const one = rows => { if (!Array.isArray(rows) || rows.length !== 1) throw new Error('저장하지 못했어요.'); return rows[0]; };
async function write(rt, path, method, body) {
  const got = await rt.api(path, {method, prefer: 'return=representation', body, singleFlight: false});
  globalThis.window?.dispatchEvent?.(new CustomEvent('kptu:mind-rows'));
  return got;
}

// 한 번에 읽는 줄 수 상한(표마다).
const READ_CAP = Object.freeze({pauses: 1000, controls: 300, moods: 400, texts: 700});
// 모두 읽기. 표가 아직 없으면 null. 돌려줌 {pauses, controls, moods, texts}(새 것이 위).
export async function readMind(rt = window.KPTURuntime) {
  const ws = wsId(rt);
  if (!ws) return null;
  const q = `workspace_id=eq.${enc(ws)}`;
  try {
    const [pauses, controls, moods, texts] = await Promise.all([
      rt.api(`${T('pauses')}?${q}&select=id,said,place,first,fact,took,other,unfair,reply,final,review_at,outcome,helped,created_at&order=created_at.desc&limit=${READ_CAP.pauses}`),
      rt.api(`${T('controls')}?${q}&select=id,day,what,did,next,outside,created_at&order=day.desc,created_at.desc&limit=${READ_CAP.controls}`),
      rt.api(`${T('moods')}?${q}&select=day,words,line&order=day.desc&limit=${READ_CAP.moods}`),
      rt.api(`${T('texts')}?${q}&select=id,kind,tag,slot,line_id,body,source,created_at&order=created_at.desc&limit=${READ_CAP.texts}`),
    ]);
    if (![pauses, controls, moods, texts].every(Array.isArray)) throw new Error('불러오지 못했어요.');
    return {pauses, controls, moods, texts};
  } catch (error) { if (mindMissing(error)) return null; throw error; }
}
// 그날 하루 것만(하루 기록 '이날 마음'·'그날 줄'). 줄에 보일 칸만 읽는다 — 받은 말·답·고친 답·받아들인 뜻은 여기서 읽지 않는다.
// 표가 아직 없거나 거절되면 null. day = 'YYYY-MM-DD'(서울 날짜).
export async function readMindDay(day, rt = window.KPTURuntime) {
  const ws = wsId(rt);
  if (!ws) return null;
  const q = `workspace_id=eq.${enc(ws)}`, from = new Date(`${day}T00:00:00+09:00`), to = new Date(from.getTime() + 86400000);
  const get = path => rt.api(path, {singleFlight: false});
  try {
    const [pauses, controls, moods] = await Promise.all([
      get(`${T('pauses')}?${q}&created_at=gte.${enc(from.toISOString())}&created_at=lt.${enc(to.toISOString())}&select=id,place,outcome,created_at&order=created_at.asc&limit=100`),
      get(`${T('controls')}?${q}&day=eq.${enc(day)}&select=id,did,created_at&order=created_at.asc&limit=100`),
      get(`${T('moods')}?${q}&day=eq.${enc(day)}&select=day,words,line&limit=1`),
    ]);
    if (![pauses, controls, moods].every(Array.isArray)) throw new Error('불러오지 못했어요.');
    return {pauses, controls, mood: moods[0] || null};
  } catch (error) { if (mindMissing(error)) return null; throw error; }
}
export const addRow = async (name, row, rt = window.KPTURuntime) => one(await write(rt, T(name), 'POST', {...row, workspace_id: wsId(rt)}));
export const editRow = async (name, id, patch, rt = window.KPTURuntime) => one(await write(rt, `${T(name)}?id=eq.${enc(id)}&workspace_id=eq.${enc(wsId(rt))}`, 'PATCH', patch));
// 되돌리기 전용(예시 숨긴 줄): 아직 글이 빈 줄일 때만 전 글로 돌리거나(body) 그 줄을 뺀다(body 없음). 그사이 바뀌었거나 없어졌으면 서버 줄을 건드리지 않고 null.
export async function unhideRow(id, body = null, rt = window.KPTURuntime) {
  const at = `${T('texts')}?id=eq.${enc(id)}&workspace_id=eq.${enc(wsId(rt))}&body=is.null`;
  const got = await (body == null ? write(rt, at, 'DELETE') : write(rt, at, 'PATCH', {body}));
  return Array.isArray(got) && got.length === 1 ? got[0] : null;
}
// 넣으려는 줄이 서버에 이미 있음(다른 기기에서 먼저 씀).
export const mindExists = error => Number(error?.status) === 409 || /23505|duplicate key/i.test(`${error?.code || ''} ${error?.message || ''}`);
export async function dropRow(name, id, rt = window.KPTURuntime) { one(await write(rt, `${T(name)}?id=eq.${enc(id)}&workspace_id=eq.${enc(wsId(rt))}`, 'DELETE')); }
// 오늘 마음: 하루 한 줄. 있으면 고치고 없으면 넣는다(서버가 작업공간·날짜 칸 고치기를 막아 합쳐 넣기를 쓰지 않는다).
export async function saveMood(row, rt = window.KPTURuntime) {
  const at = `${T('moods')}?workspace_id=eq.${enc(wsId(rt))}&day=eq.${enc(row.day)}`;
  const got = await write(rt, at, 'PATCH', {words: row.words, line: row.line, updated_at: new Date().toISOString()});
  if (Array.isArray(got) && got.length === 1) return got[0];
  return addMood(row, rt);
}
// 지난 날 되돌리기: 넣기만 한다. 그날 줄이 이미 있으면 서버가 거절한다(mindExists) — 덮지 않는다.
export const addMood = async (row, rt = window.KPTURuntime) => one(await write(rt, T('moods'), 'POST', {...row, workspace_id: wsId(rt)}));
// 적은 날 하나 지우기(이 표는 날짜가 열쇠다).
export async function dropMood(day, rt = window.KPTURuntime) { one(await write(rt, `${T('moods')}?workspace_id=eq.${enc(wsId(rt))}&day=eq.${enc(day)}`, 'DELETE')); }
// 알림 켬(설정 한 줄, 기본 꺼짐). 표가 아직 없으면 null. 줄이 없으면 false.
export async function readRemind(rt = window.KPTURuntime) {
  const ws = wsId(rt);
  if (!ws) return false;
  try { const rows = await rt.api(`${T('prefs')}?workspace_id=eq.${enc(ws)}&select=remind&limit=1`); return Array.isArray(rows) && rows[0]?.remind === true; }
  catch (error) { if (mindMissing(error)) return null; throw error; }
}
export async function saveRemind(on, rt = window.KPTURuntime) {
  const at = `${T('prefs')}?workspace_id=eq.${enc(wsId(rt))}`, body = {remind: !!on, updated_at: new Date().toISOString()};
  const got = await write(rt, at, 'PATCH', body);
  if (Array.isArray(got) && got.length === 1) return got[0].remind === true;
  return one(await write(rt, T('prefs'), 'POST', {...body, workspace_id: wsId(rt)})).remind === true;
}
// 아직 다시 보지 않은 글의 id와 다시 볼 때만(받은 말·답은 읽지 않는다). 표가 없으면 null.
export async function readWaitTimes(rt = window.KPTURuntime) {
  const ws = wsId(rt);
  if (!ws) return [];
  try { const rows = await rt.api(`${T('pauses')}?workspace_id=eq.${enc(ws)}&outcome=is.null&select=id,review_at&order=review_at.asc&limit=200`, {singleFlight: false}); return Array.isArray(rows) ? rows : []; }
  catch (error) { if (mindMissing(error)) return null; throw error; }
}
