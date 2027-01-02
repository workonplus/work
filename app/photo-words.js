// S73-129 PHOTO-찾는말 ③: 사진 '찾는 말' 서버 읽기·쓰기 한 곳(DB 20261130150000 app_photo_words, 찾기 20261130150100 app_photo_find).
// 권한은 서버가 지킨다: 표는 작업공간 주인만(RLS), 찾기 함수는 SECURITY INVOKER라 같은 주인 RLS가 그대로 걸린다.
// 화면이 보내는 작업공간 id는 RLS가 다시 보는 값일 뿐(권한 판단 아님). 기기 저장 없음. 칩 계산은 photo-words-model.mjs.
import {wordTarget} from './photo-words-model.mjs';
import {readRows} from './page-reads.mjs';

const TABLE = '/rest/v1/app_photo_words';
const enc = encodeURIComponent;
function workspace(rt) {
  const id = rt?.context?.read?.()?.workspace?.id;
  if (!id) throw new Error('작업공간을 확인하지 못했어요.');
  return id;
}
// DBSIZE130(요청 3646번): 서버 줄은 (작업공간, 출처, 사진 열쇠, 낱말)로만 가리킨다 — 줄 번호(id) 칸은 읽지도 보내지도 않는다(DB에서 없앤다).
// 화면이 쓰는 row.id는 그 세 값을 묶은 글자로 여기서만 붙인다(칩 찾기용). 이름을 바꾸면(rename) 이 값도 바뀐다.
const COLS = 'source,item_key,word,origin,hidden_at,created_at';
export const wordRowId = r => JSON.stringify([r.source, r.item_key, r.word]);
const withId = r => ({...r, id: wordRowId(r)});
// 요청 5626번: 쓸 자동 말인지는 서버 규칙 한 곳(DB 20270217000000 app_photo_word_shown — 옛 인식기·낮은 점수·빼는 낱말)이 정한다. 화면은 규칙을 따로 갖지 않는다.
// 그 함수가 아직 없거나 되돌린 서버는 이 칸을 400(42703)으로 거절하므로, 그때는 규칙 없이 다시 읽어 전처럼 모두 보인다.
const RULE = 'app_photo_word_shown';
let rule = true;
const noRule = e => Number(e?.status) === 400 && new RegExp(`42703|${RULE}`).test(`${e?.code || ''} ${e?.message || ''}`);
export async function withWordRule(read) {
  if (rule) try { return await read(`&${RULE}=is.true`, `,shown:${RULE}`); } catch (e) { if (!noRule(e)) throw e; rule = false; }
  return read('', '');
}

// 서버 한 번에 찾기. q = photo-find-query.mjs findQueries의 한 물음. 답 {items:[{s,k,d,w}], more}.
export const findPhotoWords = (rt, q) => rt.api('/rest/v1/rpc/app_photo_find', {method: 'POST', body: q, singleFlight: false});

// PHOTOFIND(12/20): 하루(day) 또는 날짜 없는(day=null) 사진의 열쇠를 모두 — app_photo_find가 한 번에 주는 2000장으로 넘어갈 수 없는 자리만 쓴다
// (photo-find-walk.mjs). 걸리는 규칙은 그 함수와 같다: 낱말마다 찾는 말 앞부분 또는 앨범 이름·설명 포함, 모두 걸린 사진만. 주인 RLS가 그대로 걸린다.
const DAY_STEP = 1000;
async function readAllRows(rt, url) {
  const out = [];
  for (;;) {
    const rows = await rt.api(`${url}&limit=${DAY_STEP}&offset=${out.length}`, {singleFlight: false});
    if (!Array.isArray(rows) || !rows.length) return out;
    out.push(...rows);
  }
}
// 그날 설명 글(DB 20270221000000 app_photo_descs)에 이 낱말이 든 사진. 표가 아직 없는 서버(404)는 빈 목록.
async function readDescRows(rt, ws, w, when) {
  try { return await readAllRows(rt, `/rest/v1/app_photo_descs?workspace_id=eq.${ws}&or=(${when})&body=ilike.${enc(`*${w.replace(/[\\%_]/g, c => `\\${c}`)}*`)}&select=source,item_key,taken_day&order=source.asc,item_key.asc`); }
  catch (e) { if (Number(e?.status) === 404) return []; throw e; }
}
export async function readDayKeys(rt, {p_words: list}, day) {
  const ws = enc(workspace(rt)), words = [...new Set((list || []).map(w => String(w).trim().toLowerCase()).filter(Boolean))];
  if (!words.length) return [];
  const when = day ? `or=(taken_day.eq.${day},taken_day.is.null)` : 'taken_day=is.null';
  const hits = new Map();
  const add = (r, w, why) => {
    const id = `${r.source}|${r.item_key}`, h = hits.get(id) || {s: r.source, k: r.item_key, d: null, w: why, words: new Set()};
    h.words.add(w); if (r.taken_day) h.d = r.taken_day; if (why === 'word' || h.w === 'desc') h.w = why;
    hits.set(id, h);
  };
  const day1 = day ? `taken_day.eq.${day},taken_day.is.null` : 'taken_day.is.null';
  const tags = await rt.api(`/rest/v1/app_photo_tags?workspace_id=eq.${ws}&select=id,name&order=id.asc&limit=1000`, {singleFlight: false});
  for (const w of words) {
    const rows = await withWordRule(only => readAllRows(rt, `${TABLE}?workspace_id=eq.${ws}&hidden_at=is.null${only}&word_key=like.${enc(`${w.replace(/[\\%_]/g, c => `\\${c}`)}*`)}&${when}&select=source,item_key,taken_day,word_key&order=source.asc,item_key.asc,word.asc`));
    for (const r of rows) if (String(r.word_key).startsWith(w)) add(r, w, 'word'); // 낱말 속 '*'는 서버가 아무 글자로 보므로 여기서 한 번 더
    for (const r of await readDescRows(rt, ws, w, day1)) add(r, w, 'desc');
    const ids = (Array.isArray(tags) ? tags : []).filter(t => String(t.name ?? '').toLowerCase().includes(w)).map(t => t.id);
    for (let i = 0; i < ids.length; i += 40) {
      const part = await readAllRows(rt, `/rest/v1/app_photo_tag_items?workspace_id=eq.${ws}&tag_id=in.(${ids.slice(i, i + 40).map(enc).join(',')})&${when}&select=source,item_key,taken_day&order=source.asc,item_key.asc,tag_id.asc`);
      for (const r of part) add(r, w, 'album');
    }
  }
  return [...hits.values()].filter(h => h.words.size === words.length && (day ? !!h.d : true)).map(({s, k, d, w}) => ({s, k, d, w}));
}

// 사진 한 장의 찾는 말(숨긴 자동 말과 쓰지 않는 자동 말(shown=false) 포함 — 다시 넣을 때 그 줄을 되살리려고).
export async function readPhotoWords(rt, item) {
  const t = wordTarget(item);
  if (!t) return [];
  const rows = await withWordRule((only, flag) => rt.api(`${TABLE}?workspace_id=eq.${enc(workspace(rt))}&source=eq.${t.source}&item_key=eq.${enc(t.key)}&select=${COLS}${flag}&order=created_at.asc&limit=200`));
  return Array.isArray(rows) ? rows.map(withId) : [];
}

// 한 걸음 하기(photo-words-model.mjs plan* 답). 답: 바뀐 줄(넣기·되살리기·이름 바꾸기) 또는 null(숨김·삭제).
export async function applyWordOp(rt, item, op) {
  const ws = workspace(rt);
  const one = rows => { const row = Array.isArray(rows) ? rows[0] : rows; return row ? withId(row) : null; };
  const byId = id => {
    const [source, key, word] = JSON.parse(id);
    return `${TABLE}?workspace_id=eq.${enc(ws)}&source=eq.${enc(source)}&item_key=eq.${enc(key)}&word=eq.${enc(word)}`;
  };
  const now = new Date().toISOString();
  if (op.op === 'insert') {
    const t = wordTarget(item);
    if (!t) throw new Error('target');
    return one(await rt.api(`${TABLE}?select=${COLS}`, {method: 'POST', prefer: 'return=representation',
      body: {workspace_id: ws, source: t.source, item_key: t.key, word: op.word, origin: 'me', taken_day: t.day}}));
  }
  if (op.op === 'revive') return one(await rt.api(`${byId(op.id)}&select=${COLS}`, {method: 'PATCH', prefer: 'return=representation', body: {hidden_at: null, origin: 'me', updated_at: now}}));
  if (op.op === 'unhide') return one(await rt.api(`${byId(op.id)}&select=${COLS}`, {method: 'PATCH', prefer: 'return=representation', body: {hidden_at: null, updated_at: now}}));
  if (op.op === 'rename') return one(await rt.api(`${byId(op.id)}&select=${COLS}`, {method: 'PATCH', prefer: 'return=representation', body: {word: op.word, updated_at: now}}));
  if (op.op === 'hide') { await rt.api(byId(op.id), {method: 'PATCH', prefer: 'return=minimal', body: {hidden_at: now, updated_at: now}}); return null; }
  if (op.op === 'delete') { await rt.api(byId(op.id), {method: 'DELETE', prefer: 'return=minimal'}); return null; }
  // PHO3 ②: 고친 짝 기록(DB 20261211081000 app_photo_word_learn, 작업공간 주인만). 짝 기록은 덤이라 실패해도(적용 전 등) 고치기를 되돌리지 않는다.
  if (op.op === 'learn') {
    try { await rt.api('/rest/v1/rpc/app_photo_word_learn', {method: 'POST', body: {p_workspace: ws, p_from: op.from, p_to: op.to}, singleFlight: false}); }
    catch { /* 짝 기록 못 함 — 찾는 말 고치기는 이미 저장됨 */ }
    return null;
  }
  return null;
}

// 여러 장에 같은 말 더하기(설계 6절 '모두에 더하기'). 이미 있는 말은 그대로(겹침 무시), 숨긴 자동 말은 되살리지 않는다(한 장씩 하는 일).
// 쓰지 않는 자동 말(규칙)로만 있던 줄은 겹침 무시로 남아 안 보이므로 내 말로 바꾼다.
export async function addWordsToMany(rt, items, words) {
  const ws = workspace(rt);
  const rows = [];
  for (const it of items) {
    const t = wordTarget(it);
    if (!t) continue;
    for (const w of words) rows.push({workspace_id: ws, source: t.source, item_key: t.key, word: w, origin: 'me', taken_day: t.day});
  }
  for (let i = 0; i < rows.length; i += 200) {
    await rt.api(`${TABLE}?on_conflict=workspace_id,source,item_key,word`, {method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: rows.slice(i, i + 200)});
  }
  const bySource = new Map();
  for (const r of rows) bySource.set(r.source, (bySource.get(r.source) || new Set()).add(r.item_key));
  for (const [source, set] of bySource) for (let keys = [...set], i = 0; i < keys.length; i += KEYS_STEP) {
    await withWordRule(only => only && rt.api(`${TABLE}?workspace_id=eq.${enc(ws)}&source=eq.${source}&item_key=in.${enc(inList(keys.slice(i, i + KEYS_STEP)))}&word=in.${enc(inList(words))}&origin=eq.auto&hidden_at=is.null&${RULE}=is.false`,
      {method: 'PATCH', prefer: 'return=minimal', body: {origin: 'me', updated_at: new Date().toISOString()}}));
  }
  return rows.length;
}

// S73-133: 고른 여러 장 모두에 붙은 말(숨김 아닌 것, 큰·작은 글자 같게) — 여러 장 '찾는 말' 칩. 출처별로 열쇠를 묶어 몇 번만 읽는다.
const KEYS_STEP = 40;
const inList = keys => `(${keys.map(k => `"${String(k).replace(/["\\]/g, c => `\\${c}`)}"`).join(',')})`;
export async function readCommonWords(rt, items) {
  const ws = workspace(rt);
  const targets = [], seen = new Set();
  for (const it of items) {
    const t = wordTarget(it);
    if (!t || seen.has(`${t.source}|${t.key}`)) continue;
    seen.add(`${t.source}|${t.key}`);
    targets.push(t);
  }
  if (!targets.length) return [];
  const bySource = new Map();
  for (const t of targets) bySource.set(t.source, [...(bySource.get(t.source) || []), t.key]);
  const rows = [];
  for (const [source, keys] of bySource) {
    for (let i = 0; i < keys.length; i += KEYS_STEP) {
      rows.push(...await withWordRule(only => readRows(rt, `${TABLE}?workspace_id=eq.${enc(ws)}&source=eq.${source}&item_key=in.${enc(inList(keys.slice(i, i + KEYS_STEP)))}&hidden_at=is.null${only}&select=source,item_key,word,created_at&order=created_at.asc,item_key.asc,word.asc`, {soft: true})));
    }
  }
  const hits = new Map();
  for (const r of rows) {
    if (typeof r?.word !== 'string') continue;
    const k = r.word.toLowerCase();
    if (!hits.has(k)) hits.set(k, {word: r.word, on: new Set()});
    hits.get(k).on.add(`${r.source}|${r.item_key}`);
  }
  return [...hits.values()].filter(h => h.on.size === targets.length).map(h => h.word);
}

// 요청 4182: 가리킨 사진들([{source, key}])에 붙은 말을 어디서 왔는지(label)·점수까지 그대로. 숨긴 말은 빼고 {'<출처>|<열쇠>': [{word, origin, label, score}]}로.
// 돌아보기 보고서가 사진 고르기에 쓴다(새로 인식하지 않고 이미 있는 말만). 내 작업공간만 — RLS가 다시 본다.
export async function readWordsOf(rt, targets) {
  const ws = workspace(rt), bySource = new Map(), out = {};
  for (const t of targets) { const ok = wordTarget(t); if (ok) bySource.set(ok.source, new Set([...(bySource.get(ok.source) || []), ok.key])); }
  for (const [source, set] of bySource) {
    const keys = [...set];
    for (let i = 0; i < keys.length; i += KEYS_STEP) {
      const rows = await withWordRule(only => readRows(rt, `${TABLE}?workspace_id=eq.${enc(ws)}&source=eq.${source}&item_key=in.${enc(inList(keys.slice(i, i + KEYS_STEP)))}&hidden_at=is.null${only}&select=source,item_key,word,origin,label,score&order=item_key.asc,word.asc`, {soft: true}));
      for (const r of rows) if (typeof r?.word === 'string') (out[`${r.source}|${r.item_key}`] ||= []).push({word:r.word, origin:r.origin, label:r.label || '', score:Number(r.score) || 0});
    }
  }
  return out;
}

// ---- PHO3 ③: 가까운 사진 추천(계산은 photo-words-model.mjs nearbyOf·suggestWords) ----
// 가까운 사진들의 내 말(숨김 아닌 것) 줄. 출처별로 열쇠를 묶어 몇 번만 읽는다(내 작업공간만 — RLS가 다시 본다).
export async function readNearWords(rt, items) {
  const ws = workspace(rt), bySource = new Map(), seen = new Set();
  for (const it of items) {
    const t = wordTarget(it);
    if (!t || seen.has(`${t.source}|${t.key}`)) continue;
    seen.add(`${t.source}|${t.key}`);
    bySource.set(t.source, [...(bySource.get(t.source) || []), t.key]);
  }
  const rows = [];
  for (const [source, keys] of bySource) {
    for (let i = 0; i < keys.length; i += KEYS_STEP) {
      rows.push(...await readRows(rt, `${TABLE}?workspace_id=eq.${enc(ws)}&source=eq.${source}&item_key=in.${enc(inList(keys.slice(i, i + KEYS_STEP)))}&origin=eq.me&hidden_at=is.null&select=source,item_key,word,origin,hidden_at&order=item_key.asc,word.asc`, {soft: true}));
    }
  }
  return rows;
}
// PHO5 ⑤: 이 사진과 생김새가 닮은 사진 줄(DB 20261211230000 app_photo_alikes, 주인만 — 폰 앱이 적음). 이 사진이 어느 쪽에 있든 읽는다.
// 표가 아직 없거나(적용 전) 못 읽으면 빈 목록(가까운 사진 추천만). 열쇠 고르기는 photo-words-model.mjs alikeTargets.
const ALIKES = '/rest/v1/app_photo_alikes';
const pgValue = v => `"${String(v).replace(/["\\]/g, c => `\\${c}`)}"`;
export async function readAlikes(rt, item) {
  const t = wordTarget(item);
  if (!t) return [];
  const k = pgValue(t.key);
  const or = `(and(source.eq.${t.source},item_key.eq.${k}),and(other_source.eq.${t.source},other_key.eq.${k}))`;
  try {
    const rows = await rt.api(`${ALIKES}?workspace_id=eq.${enc(workspace(rt))}&or=${enc(or)}&select=source,item_key,other_source,other_key,score&order=score.desc&limit=40`);
    return Array.isArray(rows) ? rows : [];
  } catch { return []; }
}
// 이 사진에서 거절(✕)한 추천 말(DB 20261211082000 app_photo_word_skips, 주인만). 표가 아직 없으면(적용 전) 빈 목록.
const SKIPS = '/rest/v1/app_photo_word_skips';
export async function readWordSkips(rt, item) {
  const t = wordTarget(item);
  if (!t) return [];
  try {
    const rows = await rt.api(`${SKIPS}?workspace_id=eq.${enc(workspace(rt))}&source=eq.${t.source}&item_key=eq.${enc(t.key)}&select=word&limit=200`);
    return Array.isArray(rows) ? rows.map(r => r.word).filter(w => typeof w === 'string') : [];
  } catch { return []; }
}
export async function addWordSkip(rt, item, word) {
  const t = wordTarget(item), w = String(word ?? '').trim().toLowerCase();
  if (!t || !w) return;
  await rt.api(`${SKIPS}?on_conflict=workspace_id,source,item_key,word`, {method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal',
    body: {workspace_id: workspace(rt), source: t.source, item_key: t.key, word: w}});
}
