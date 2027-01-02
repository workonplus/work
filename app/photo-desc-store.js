// 이슈 5643번 '모든 사진에 설명': 사진 설명을 읽고 쓰는 한 곳. 설계 docs/design/photo-desc-all.md.
// 저장 자리는 둘이지만 화면은 모른다: 구글 드라이브 사진 = 그 드라이브 파일의 '설명' 칸(gdrive-photos), 원드라이브·폰 사진 = 서버 표 app_photo_descs(작업공간 주인만, RLS).
// 같은 사진이 여러 곳에 있으면 글은 하나: 열쇠(보이는 칸 + 합쳐져 숨은 사본)나 같은 파일 지문(이름·크기)이 맞는 줄을 쓴다 — 폰만 보이거나 PC만 쓸 때도, 폰 사진 번호가 바뀌어도 이어진다.
// 표에 글이 없고 합쳐진 구글 드라이브 사본에 설명이 있으면 그것을 보이고, 고치면 그 자리에 저장한다(글이 있는 자리를 고친다).
// 기기 저장 없음(화면 메모리만). 설명 글은 로그·오류 글에 싣지 않는다.
import {gdDescGet, gdDescSet, gdDescWords} from './gdrive-photos.js';
import {DESC_MAX, tidyDesc, descLength, appendDesc, mergeDescs, commonWords, matchRows, rowKey} from './photo-desc-model.mjs';
import {readPages} from './page-reads.mjs';

const TABLE = '/rest/v1/app_photo_descs', SAVE = '/rest/v1/rpc/app_photo_desc_save', enc = encodeURIComponent;
const PART = 50, PAGE = 1000, WORDS = 12;
export const FRESH_MS = 5 * 60 * 1000;
const inTable = it => (it?.source === 'onedrive' || it?.source === 'phone') && !!it.key && String(it.key).length <= 300;
const chunks = list => Array.from({length: Math.ceil(list.length / PART)}, (_, i) => list.slice(i * PART, (i + 1) * PART));

/** 같은 파일의 지문(작업공간·이름·크기의 SHA-256 앞 32자). 이름은 서버로 보내지 않는다. 셈은 DB private.app_photo_desc_drive와 같다. 모르면 ''. */
export async function photoSig(workspace, item) {
  const name = String(item?.name || '').normalize('NFC').replace(/^ +| +$/g, '').replace(/[A-Z]/g, c => c.toLowerCase());
  if (!workspace || !name || !(item.size_bytes > 0)) return '';
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${workspace}|${name}|${item.size_bytes}`));
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

export function createDescStore({rt = window.KPTURuntime, gdUsable = () => true, copies = () => [], clock = () => Date.now()} = {}) {
  const ws = () => rt?.context?.read?.()?.workspace?.id || '';
  let state = '', rows = [], byKey = new Map(), at = 0, loading = null, run = 0; // state: '' 아직 · ok · off(표가 아직 없는 서버) · failed
  const sigs = new Map(), gd = new Map(), gdAsk = new Map(); // 사진 칸 id → 지문, 드라이브 파일 id → 글
  const setRows = list => { rows = list; byKey = new Map(list.map(r => [rowKey(r), r])); };
  async function load({force = false} = {}) {
    if (loading) return loading;
    if (!ws() || state === 'off' || (state === 'ok' && !force && clock() - at < FRESH_MS)) return state;
    const my = run;
    loading = (async () => {
      try {
        const got = await readPages(offset => rt.api(`${TABLE}?workspace_id=eq.${enc(ws())}&select=source,item_key,body,photo_sigs,taken_day,updated_at&order=source.asc,item_key.asc&limit=${PAGE}&offset=${offset}`), {size: PAGE});
        if (my === run) { setRows(got); state = 'ok'; at = clock(); }
      } catch (error) { if (my === run && state !== 'ok') state = Number(error?.status) === 404 || /PGRST205|42P01/.test(String(error?.code || '')) ? 'off' : 'failed'; }
      finally { if (my === run) loading = null; }
      return state;
    })();
    return loading;
  }
  const family = item => [item, ...copies(item)];
  const gdOf = item => (item?.kind === 'gdrive' ? item : copies(item).find(c => c?.kind === 'gdrive' && c.gdId)) || null;
  const meOf = item => ({keys: family(item).filter(inTable).map(x => `${x.source}|${x.key}`), sigs: [...new Set(family(item).map(x => sigs.get(x.id)).filter(Boolean))], day: item?.day || null});
  const rowsOf = item => (rows.length ? matchRows(rows, meOf(item)) : []);
  const needSig = item => family(item).some(x => !sigs.has(x.id));
  // 지문 셈(폰·PC 안에서만). 사진 수십 장은 한 그림 안에 끝난다.
  async function prime(items) {
    const id = ws();
    await Promise.all([...new Set(items.filter(Boolean).flatMap(family))].filter(x => !sigs.has(x.id)).map(async x => { sigs.set(x.id, await photoSig(id, x).catch(() => '')); }));
  }
  function readGd(item) {
    const id = item.gdId;
    if (!gdAsk.has(id)) {
      const my = run;
      gdAsk.set(id, gdDescGet(rt, id).then(d => { if (my === run) gd.set(id, String(d?.description ?? '')); }, error => { if (my === run) gdAsk.delete(id); throw error; }));
    }
    return gdAsk.get(id);
  }
  // 글이 있는 자리: {gd: 드라이브 사진} 또는 {rows: 표 줄들}. null = 적을 곳이 없음, undefined = 아직 모름.
  function home(item) {
    const own = item?.kind === 'gdrive', g = gdUsable() ? gdOf(item) : null, mine = state === 'ok' ? rowsOf(item) : [];
    const known = g ? gd.get(g.gdId) : '';
    if (own) {
      if (!g) return null;
      if (known === undefined) return undefined;
      return known || !mine.length ? {gd: g} : {rows: mine};
    }
    if (!inTable(item)) return null;
    if (mine.length) return {rows: mine};
    if (known === undefined || (!state && !known)) return undefined;
    if (known) return {gd: g};
    return state === 'ok' ? {rows: []} : null;
  }
  const textAt = h => (h.gd ? gd.get(h.gd.gdId) || '' : mergeDescs(h.rows.map(r => r.body)));
  /** 지금 아는 글(묻지 않는다). 모르면 ''. */
  const peek = item => { const h = home(item); return h ? textAt(h) : ''; };
  const waiting = item => home(item) === undefined || (rows.length > 0 && needSig(item));
  /** 글을 읽어 온다: 표 한 번 + 지문 + (필요하면) 드라이브 설명. 답 = 글, 적을 곳이 없으면 null. */
  async function read(item) {
    await Promise.all([load(), prime([item])]);
    if (home(item) === undefined) { const g = gdOf(item); if (g) await readGd(g); }
    const h = home(item);
    return h ? textAt(h) : null;
  }
  const fail = code => Object.assign(new Error(code), {desc: code});
  // 표에 쓰기: list = [{item, text, keys?}](keys = 되돌릴 때 그 글이 있던 자리). 화면이 본 줄 수·때를 함께 보내, 그사이 다른 기기에서 바뀌었으면 서버가 아무것도 쓰지 않는다.
  async function writeTable(list) {
    const jobs = list.map(({item, text, keys: was = []}) => {
      const me = meOf(item), mine = rowsOf(item);
      const keys = [...new Set([...(inTable(item) ? me.keys : mine.map(rowKey)), ...mine.map(rowKey), ...was])].slice(0, 20);
      return {item, me, mine, body: {keys, sigs: me.sigs.slice(0, 8), d: me.day, t: text, n: mine.length, at: mine.at(-1)?.updated_at ?? null}};
    });
    const got = await rt.api(SAVE, {method: 'POST', body: {p_items: jobs.map(j => j.body)}, singleFlight: false});
    if (got?.changed) throw fail('changed');
    if (got?.items?.length !== jobs.length) throw fail('answer');
    const gone = new Set(jobs.flatMap(j => j.mine)), next = new Map(rows.filter(r => !gone.has(r)).map(r => [rowKey(r), r]));
    jobs.forEach((j, i) => {
      if (!j.body.t) return;
      const cut = j.body.keys[0].indexOf('|'), row = {source: j.body.keys[0].slice(0, cut), item_key: j.body.keys[0].slice(cut + 1), body: j.body.t, photo_sigs: got.items[i].sigs, taken_day: j.body.d || j.mine.find(r => r.taken_day)?.taken_day || null, updated_at: got.items[i].at};
      next.set(rowKey(row), row);
    });
    setRows([...next.values()]);
  }
  async function writeGd(list, text, mode) {
    const d = await gdDescSet(rt, list.map(x => x.gdId), text, mode);
    for (const x of d?.done || []) { gd.set(x.id, String(x.description ?? '')); gdAsk.set(x.id, Promise.resolve()); }
    return {done: (d?.done || []).map(x => x.id), failed: d?.failed || []};
  }
  /** 저장. mode 'set' = 한 장 글 바꾸기('' = 지우기), 'add' = 고른 사진마다 있던 글 뒤에 붙이기. 답 {done: 장수, failed: [까닭], undo: 함수|null}. 하나도 못 쓰면 던진다. */
  async function save(items, raw, mode) {
    const text = tidyDesc(raw);
    if (descLength(text) > DESC_MAX) throw fail('text_invalid');
    await Promise.all([load(), prime(items)]);
    const list = items.filter(can), now = part => part.map(item => ({item, text: peek(item), keys: rowsOf(item).map(rowKey)}));
    if (mode === 'set') for (const it of list) if (home(it) === undefined) await read(it);
    const out = {done: 0, failed: [], undo: null}, undo = [];
    let bad = null;
    const toGd = [], toTable = [];
    // 붙이기에서 드라이브 글을 아직 모르는 사진은 드라이브로(서버가 있던 글을 읽어 그 뒤에 붙인다).
    for (const it of list) { const h = home(it); if (h === null) out.failed.push('missing'); else if (h?.rows && (h.rows.length || inTable(it))) toTable.push(it); else toGd.push(it); }
    for (const part of chunks(toGd)) {
      const before = mode === 'set' ? peek(part[0]) : null;
      try {
        const r = await writeGd(part.map(gdOf), text, mode);
        out.done += r.done.length; out.failed.push(...r.failed.map(x => x?.why || 'unavailable'));
        if (r.done.length) undo.push(mode === 'set' ? () => writeGd([gdOf(part[0])], tidyDesc(before), 'set').then(x => { if (!x.done.length) throw fail('undo'); }) : null);
      } catch (error) { bad ||= error; out.failed.push(...part.map(() => 'unavailable')); }
    }
    const pairs = part => part.flatMap(item => { const t = mode === 'add' ? appendDesc(peek(item), text) : text; return descLength(t) > DESC_MAX ? [] : [{item, text: t}]; });
    for (const part of chunks(toTable)) {
      let before = now(part);
      try {
        let list2 = pairs(part);
        if (list2.length) await writeTable(list2).catch(async error => {
          if (error.desc !== 'changed') throw error;
          at = 0; await load({force: true});
          if (mode === 'set') throw error;
          before = now(part); list2 = pairs(part); // 붙이기는 새로 받은 글 뒤에 한 번 더
          if (list2.length) await writeTable(list2);
        });
        const wrote = new Set(list2.map(x => x.item)), old = before.filter(x => wrote.has(x.item));
        out.done += list2.length; out.failed.push(...part.filter(x => !wrote.has(x)).map(() => 'too_long'));
        // 따로 쓴 두 글을 이어 500자가 넘은 것은 그대로 되돌릴 수 없다.
        if (old.length) undo.push(old.every(x => descLength(x.text) <= DESC_MAX) ? () => writeTable(old) : null);
      } catch (error) { bad ||= error; out.failed.push(...part.map(() => 'unavailable')); }
    }
    if (bad && !out.done) throw bad;
    if (undo.length && undo.every(Boolean)) out.undo = async () => { for (const f of undo) await f(); };
    return out;
  }
  const can = item => (item?.kind === 'gdrive' ? !!item.gdId && gdUsable() : inTable(item) && state === 'ok');
  return {
    /** 메뉴에 '설명'을 둘지: 표를 아직 못 읽었어도 둔다(읽은 뒤 단추가 새로 생기지 않게). 표가 없는 서버에서만 뺀다. */
    offers: item => can(item) || (inTable(item) && state !== 'off'),
    load, read, save, can, peek, waiting, prime,
    state: () => state,
    /** 자주 쓴 낱말: 표의 설명에서 + 드라이브 설명에서(서버 desc-words). */
    async words() {
      const mine = commonWords(rows.map(r => r.body), WORDS);
      const more = gdUsable() ? await gdDescWords(rt).then(d => (Array.isArray(d?.words) ? d.words : []), () => []) : [];
      return [...new Set([...mine, ...more.filter(w => typeof w === 'string' && w)])].slice(0, WORDS);
    },
    reset() { run++; state = ''; at = 0; loading = null; setRows([]); sigs.clear(); gd.clear(); gdAsk.clear(); },
  };
}

// ---- 알림·오류 글 한 곳(창과 정보 칸이 함께 쓴다) ----
const WHY = {too_long: `설명이 ${DESC_MAX}자를 넘어 붙이지 못했어요`, missing: '사진을 찾지 못했어요', forbidden: '이 사진은 수정할 권한이 없어요', unavailable: '서버가 답하지 않았어요'};
export const whyText = why => WHY[why] || WHY.unavailable;
export function descErrorText(error) {
  const code = String(error?.desc || error?.message || error?.code || '');
  if (code === 'changed') return '다른 곳에서 바뀌었어요. 다시 저장하면 이 글로 바뀌어요.';
  if (code === 'scope_missing' || code === 'drive_auth_expired' || code === 'drive_not_connected') return '구글 드라이브를 다시 연결해 주세요.';
  if (code === 'photo_not_in_index') return '사진 목록에 없는 사진이에요. 목록을 새로 읽어 주세요.';
  if (code === 'text_invalid') return `설명을 확인해 주세요(${DESC_MAX}자까지).`;
  return '잠시 뒤 다시 해 주세요.';
}
export function savedText(r, mode, text) {
  if (r.failed.length) return `설명을 ${r.done}장에 저장했어요(${r.failed.length}장은 ${whyText(r.failed[0])})`;
  return mode === 'add' ? `설명을 ${r.done}장에 붙였어요` : text ? '설명을 저장했어요' : '설명을 삭제했어요';
}
