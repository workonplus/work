// 생활 › 옷장의 시트 가져오기(요청 4756번, 설계 docs/design/wardrobe-sheet.md): [시트 연결]·[시트 다시 읽기]·[이을 옷 선택]와 열 때 저절로 읽기.
// 화면 상태(S)와 그리기는 life-wardrobe.js가 주인이다. 여기서는 읽고 저장한 뒤 결과를 onRows로 한 번에 넘긴다(옷마다 다시 그리지 않음).
// 탭 '코디'의 줄은 옷을 다 이은 다음 코디 노트로 반영한다(코드 → 옷 노트).
// 계산은 wardrobe-sheet-model.mjs·wardrobe-outfit-model.mjs, 서버 길은 life-wardrobe-data.js. 시트 글은 글자로만 그린다(esc). 기기 저장 없음.
import {pastCloth, wardrobeItems} from './note-wardrobe-model.mjs';
import {REASON} from './life-past-model.mjs';
import {KIND, NAME, clothNow, codeKey, planItems, sheetOf, sourceOf} from './wardrobe-sheet-model.mjs';
import {outfitSheet, planOutfits} from './wardrobe-outfit-model.mjs';
import {plainArt, plainCodes, plainJobs} from './wardrobe-plain-model.mjs';
import {propCodes} from './wardrobe-prop-model.mjs';
import {applyOutfits, applySheet, goneOutfits, pickFiles, readSheet, savePlain, saveSource} from './life-wardrobe-data.js';
import {noteLineTitle} from './note-tree.mjs';
import {ownerScope} from './diary-data.js';
import {openBottomSheet} from './bottom-sheet.js';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {notify} from './small-notice.js';
import {esc} from './list-edit.mjs';

const TEXT = {DRIVE_NOT_CONNECTED: '구글 드라이브가 연결되어 있지 않아요', DRIVE_AUTH_EXPIRED: '구글 드라이브를 다시 연결해 주세요', SHEET_NOT_FOUND: '연결한 시트를 찾지 못했어요', FOLDER_NOT_FOUND: '연결한 그림 폴더를 찾지 못했어요',
  SHEET_TAB_MISSING: "시트에 '전체목록' 탭이 없어요", SHEET_TOO_LARGE: '시트가 너무 커서 읽지 못했어요', NO_CODE: "시트에서 '코드' 칸을 찾지 못했어요"};
export const BACK_MS = 60 * 1000; // 앱으로 돌아왔을 때 다시 보는 간격([파일]의 SYNC_BACK_MS와 같은 1분)
const say = (text, opts = {}) => notify(text, {record: false, ...opts});

// {rt, S(life-wardrobe.js 상태), root, folderOf, kindFolderOf, propsOf, hidden, inLine, takeFolders, onRows(결과), onPlain(저장된 옷 노트들)}
export function createWardrobeSheet({rt, S, root, folderOf, kindFolderOf, propsOf, hidden, inLine, takeFolders, onRows, onPlain}) {
  let busy = null, seen = null, asks = [], told = '', tried = 0, done = '';
  const source = () => sourceOf(root());
  const listed = outfit => { const r = root(); return r ? wardrobeItems({rootId: r.id, folders: S.folders, notes: S.notes, folderOf, outfit, title: noteLineTitle}).map(x => x.note) : []; };
  const clothes = () => listed(false);
  const plan = () => planItems(seen?.items || [], clothes().map(n => ({id: n.id, code: sheetOf(n)?.code || null, past: !!pastCloth(n, propsOf(n)), now: clothNow({title: noteLineTitle(n), props: n.props}, propsOf(n), kindFolderOf(n)?.name)})), source()?.gone);
  const fail = (error, quiet) => {
    const code = String(error?.message || ''), known = TEXT[code];
    if (quiet && (!known || told === code)) return; // 저절로 읽기: 까닭이 분명한 것만 이번 접속에 한 번
    told = code; say(known || '시트를 읽지 못했어요', {error: true});
  };
  // 한 번에 하나만 돈다. 도는 중에 또 부르면 그 일이 끝나기를 기다린다.
  function only(job) { busy ||= job().finally(() => { busy = null; }); return busy; }
  // 연결 설정 저장. 화면 폴더 목록에는 새로 생긴 폴더와 옷장의 보기 설정만 받는다(그사이 바뀐 다른 폴더는 그대로).
  async function store(value) {
    const scope = ownerScope(rt), before = new Set(S.folders), next = await saveSource(S.folders, value, rt); if (scope !== ownerScope(rt)) return false;
    takeFolders(next.filter(f => !before.has(f))); const id = root()?.id, view = next.find(f => f.id === id)?.table_view;
    S.folders = S.folders.map(f => f.id === id ? {...f, table_view: view} : f); return true;
  }
  async function keep(change) { const now = source(); if (now) await store({...now, ...change}); }
  // fresh = 옷 목록을 방금 읽었나(화면을 열 때). 아니면 저장 전에 판을 견준다(life-wardrobe-data.js).
  async function apply(jobs, scope, fresh = false) {
    const before = S.folders, titles = new Map(S.notes.map(n => [n.id, n.title])), held = id => S.notes.find(n => n.id === id);
    const out = await applySheet(before, jobs, {line: inLine, isCurrent: () => scope === ownerScope(rt), news: seen.news, held, fresh}, rt);
    if (scope !== ownerScope(rt)) return null;
    const ids = new Map([...plainCodes(codeKey), ...propCodes(codeKey)]), all = [...clothes(), ...out.rows.map(r => r.row)]; for (const n of all) { const s = sheetOf(n); if (s) ids.set(codeKey(s.code), n.id); }
    const worn = await applyOutfits(out.folders, planOutfits(seen.outfits || [], listed(true), noteLineTitle), ids, {gone: source()?.gone, line: inLine, isCurrent: () => scope === ownerScope(rt), clothes: all, held, fresh}, rt)
      .catch(() => ({folders: out.folders, rows: [], failed: 1, gone: [], skipped: 0})); // 코디를 못 넣어도 옷은 들어간 대로 보인다
    if (scope !== ownerScope(rt)) return null;
    const old = new Set(before); takeFolders(worn.folders.filter(f => !old.has(f))); // 이 일이 더한 폴더와 칸만
    onRows([...out.rows, ...worn.rows], titles);
    return {...out, worn, plain: await keepPlain(seen.plain, scope), gone: [...out.gone, ...worn.gone]};
  }
  // 넣은 무지티 그림은 시트에 줄이 없다 → 옷 한 벌에 파일 id를 적어 둔다. 못 적었으면 판을 적지 않아 다음에 열 때 다시 한다.
  async function keepPlain(want, scope, notes = S.notes) {
    const jobs = plainJobs(notes, want, clothes().filter(n => !hidden(n)).map(n => n.id)); if (!jobs.length) return true;
    try { const rows = await savePlain(jobs, inLine, rt); if (scope === ownerScope(rt)) onPlain(rows); return true; } catch { return false; }
  }
  // 끝까지 반영했을 때만 판(stamp)을 적는다 — 고를 옷이 남았거나 저장에 실패했으면 다음에 열 때 다시 읽는다.
  async function settle(out) {
    const now = source(), done = !asks.length && !out.failed && !out.worn.failed && out.plain, gone = out.gone.length ? [...now.gone, ...out.gone] : null;
    if ((done && seen.stamp !== now.stamp) || gone) await keep({...(done ? {stamp: seen.stamp} : {}), ...(gone ? {gone} : {})});
  }
  function report(out, {manual, extra = 0}) {
    const made = out.rows.filter(r => r.made).length, changed = out.rows.filter(r => r.changed && !r.made).length;
    const wornMade = out.worn.rows.filter(r => r.made).length, wornChanged = out.worn.rows.filter(r => r.changed && !r.made).length, lost = extra + out.worn.skipped;
    if (out.failed || out.worn.failed) { say(`${[out.failed && `옷 ${out.failed}벌`, out.worn.failed && `코디 ${out.worn.failed}벌`].filter(Boolean).join('·')}을 저장하지 못했어요`, {error: true}); return; }
    if (!manual && !made && !changed && !wornMade && !wornChanged) return;
    const line = [made || changed || (!asks.length && !wornMade && !wornChanged) ? `새 옷 ${made} · 바뀐 옷 ${changed}` : '', wornMade ? `새 코디 ${wornMade}` : '', wornChanged ? `바뀐 코디 ${wornChanged}` : '', asks.length ? `이을 옷 ${asks.length}` : '', lost ? `못 읽은 줄 ${lost}` : ''].filter(Boolean).join(' · ');
    say(line, asks.length ? {actions: [{label: '선택', run: ({close}) => { close(); openAsk(null); }}]} : {});
  }
  // 돌려줌: 읽기를 했으면 true(실패해도), 건너뛰었으면 false.
  // back = 앱으로 돌아와서(1분에 한 번까지). 이을 옷이 남아 판을 못 적은 시트는 이번 접속에 반영한 판(done)으로 견주어, 그대로면 다시 받지 않는다.
  function read({manual = false, back = false, fresh = false} = {}) {
    if (S.phase !== 'ready' || !source() || (back && Date.now() - tried < BACK_MS)) return Promise.resolve(false);
    tried = Date.now();
    return only(async () => {
      const scope = ownerScope(rt);
      try {
        const got = await readSheet(back && done ? {...source(), stamp: done} : source(), {force: manual, notes: S.notes}, rt);
        if (scope !== ownerScope(rt) || S.phase !== 'ready' || !source()) return;
        if (got.same) return;
        if (!got.ready) throw new Error('NO_CODE');
        seen = got; const p = plan(); asks = p.ask;
        const out = await apply([...p.linked, ...p.fresh.map(item => ({item, id: null}))], scope, fresh); if (!out) return;
        done = out.failed || out.worn.failed || !out.plain ? '' : got.stamp;
        report(out, {manual, extra: got.noCode + got.twice});
        await settle(out).catch(() => {}); // 판을 못 적으면 다음에 열 때 한 번 더 읽을 뿐이다
      } catch (error) { if (scope === ownerScope(rt)) fail(error, !manual); }
    }).then(() => true);
  }

  // ---------- [시트 연결] 판 ----------
  function openConnect(trigger) {
    const now = source(), F = {sheet: now?.sheet || '', folder: now?.folder || '', busy: false}, kinds = [['sheet', '시트'], ['folder', '그림 폴더']];
    const html = `<form class="lw-form" data-lh-form><div class="bottom-sheet-head lw-form-head"><b>시트 연결</b><button type="button" class="icon-btn" data-lh-close aria-label="닫기">✕</button><button type="submit" class="primary" data-lh-save disabled>연결</button></div>`
      + kinds.map(([k, label]) => `<label class="lw-field"><span class="lw-label">${label}</span><input type="text" data-lh-q="${k}" maxlength="100" placeholder="이름으로 찾기" autocomplete="off" enterkeyhint="search"></label><div class="lw-src" data-lh-list="${k}" role="group" aria-label="${label}"></div>`).join('')
      + '<p class="lw-form-say" data-lh-say role="status"></p></form>';
    const panel = openBottomSheet({id: 'lifeSheetSheet', className: 'lw-sheet', label: '시트 연결', html, trigger, host: document.querySelector('#appView') || document.body, onClick: b => click(b)}), p = panel.panel, q = s => p.querySelector(s);
    const turn = {sheet: 0, folder: 0}, ready = () => { q('[data-lh-save]').disabled = F.busy || !F.sheet; };
    async function fill(kind) {
      const box = q(`[data-lh-list="${kind}"]`), mine = ++turn[kind]; box.innerHTML = waitHtml({rows: 3});
      try {
        const files = await pickFiles(kind, {q: q(`[data-lh-q="${kind}"]`).value.trim(), id: F[kind]}, rt); if (mine !== turn[kind]) return;
        box.innerHTML = files.length ? files.map(f => `<button type="button" class="row-act" data-lh-pick="${kind}" data-id="${esc(f.id)}" aria-pressed="${f.id === F[kind]}">${esc(f.name || '이름 없음')}</button>`).join('') : emptyHtml('없음');
      } catch (error) { if (mine === turn[kind]) box.innerHTML = failHtml({retry: `data-lh-again-${kind}`, text: TEXT[String(error?.message || '')]}); }
    }
    function click(b) {
      if (b.matches('[data-lh-close]')) { void panel.close(); return; }
      for (const [k] of kinds) if (b.hasAttribute(`data-lh-again-${k}`)) { void fill(k); return; }
      const kind = b.dataset.lhPick; if (!kind) return;
      F[kind] = kind === 'folder' && F.folder === b.dataset.id ? '' : b.dataset.id;
      for (const x of p.querySelectorAll(`[data-lh-pick="${kind}"]`)) x.setAttribute('aria-pressed', String(x.dataset.id === F[kind]));
      ready();
    }
    let typing = 0;
    p.addEventListener('input', e => { const kind = e.target.dataset?.lhQ; if (!kind) return; clearTimeout(typing); typing = setTimeout(() => { if (p.isConnected) void fill(kind); }, 300); });
    q('[data-lh-form]').addEventListener('submit', async e => {
      e.preventDefault(); if (document.activeElement?.matches?.('[data-lh-q]')) { void fill(document.activeElement.dataset.lhQ); return; } // 찾기 칸의 Enter는 찾기
      if (F.busy || !F.sheet) return;
      F.busy = true; ready(); q('[data-lh-say]').textContent = '';
      try {
        if (!await store({sheet: F.sheet, folder: F.folder || null, gone: now?.sheet === F.sheet ? now.gone : []})) return;
        asks = []; seen = null; done = ''; await panel.close(); await busy; void read({manual: true});
      } catch { F.busy = false; ready(); q('[data-lh-say]').textContent = '연결을 저장하지 못했어요. 다시 눌러 주세요.'; }
    });
    for (const [k] of kinds) void fill(k);
    ready();
  }

  // ---------- [이을 옷 선택] 판: 줄마다 지금 옷 하나 또는 새 옷 ----------
  function openAsk(trigger) {
    if (!seen) { void read({manual: true}); return; }
    asks = plan().ask; if (!asks.length) return;
    const free = clothes().filter(n => !sheetOf(n)), rows = asks, label = n => {
      if (hidden(n)) return '잠김';
      const v = clothNow({title: noteLineTitle(n), props: n.props}, propsOf(n), kindFolderOf(n)?.name); return [v[NAME], v['브랜드'], v['색'], v['사이즈']].filter(Boolean).join(' · ');
    };
    const line = ({item}) => [item.values[NAME], item.values['브랜드'], item.values['색'], item.values['사이즈'], item.values[KIND]].filter(Boolean).join(' · ');
    const options = ({ids, item}) => { const first = ids.map(id => free.find(n => n.id === id)).filter(Boolean); return [...first, ...free.filter(n => !ids.includes(n.id) && (!pastCloth(n, propsOf(n)) || item.values[REASON]))].map(n => `<option value="${esc(n.id)}">${esc(label(n))}</option>`).join(''); };
    const html = `<form class="lw-form" data-la-form><div class="bottom-sheet-head lw-form-head"><b>이을 옷 선택</b><button type="button" class="icon-btn" data-la-close aria-label="닫기">✕</button><button type="submit" class="primary" data-la-save disabled>저장</button></div>`
      + rows.map((r, i) => `<label class="lw-ask"><span class="lw-ask-t">${esc(r.item.code)} · ${esc(line(r))}</span><select data-la-row="${i}" aria-label="${esc(r.item.code)} 이을 옷"><option value="">선택</option><option value="+">새 옷</option>${options(r)}</select></label>`).join('')
      + '<p class="lw-form-say" data-la-say role="status"></p></form>';
    const panel = openBottomSheet({id: 'lifeAskSheet', className: 'lw-sheet', label: '이을 옷 선택', html, trigger, host: document.querySelector('#appView') || document.body, onClick: b => { if (b.matches('[data-la-close]')) void panel.close(); }}), p = panel.panel, q = s => p.querySelector(s);
    const picks = () => [...p.querySelectorAll('[data-la-row]')].filter(s => s.value).map(s => ({item: rows[+s.dataset.laRow].item, id: s.value === '+' ? null : s.value}));
    p.addEventListener('change', () => { q('[data-la-save]').disabled = !picks().length; q('[data-la-say]').textContent = ''; });
    q('[data-la-form]').addEventListener('submit', async e => {
      e.preventDefault(); const jobs = picks(), ids = jobs.map(j => j.id).filter(Boolean); if (!jobs.length) return;
      if (new Set(ids).size !== ids.length) { q('[data-la-say]').textContent = '같은 옷을 두 번 선택했어요.'; return; }
      await panel.close(); await busy;
      void only(async () => {
        const scope = ownerScope(rt);
        try { const out = await apply(jobs, scope); if (!out) return; asks = plan().ask; report(out, {manual: true}); await settle(out).catch(() => {}); }
        catch { say('이은 옷을 저장하지 못했어요', {error: true}); }
      });
    });
  }

  // 앱에서 삭제한 옷의 코드와 코디: 시트에 줄이 남아 있어도 다시 만들지 않는다(되살린 것은 그대로 이어진다).
  async function dropped(notes) {
    const art = notes.map(plainArt).find(Boolean); if (art) void keepPlain(art, ownerScope(rt)); // 무지티 그림이 적힌 옷이면 다른 옷에 옮겨 적는다
    const codes = notes.map(n => sheetOf(n)?.code).filter(Boolean), keys = notes.map(n => outfitSheet(n)?.outfit).filter(Boolean), r = root(); if (!r || !source() || !(codes.length || keys.length)) return;
    try { const more = await goneOutfits(r, keys, rt), now = source(); if (now) await keep({gone: [...now.gone, ...codes, ...more]}); }
    catch { say('삭제한 표시를 저장하지 못했어요. 시트를 다시 읽으면 다시 생길 수 있어요', {error: true}); }
  }
  return {read, openConnect, openAsk, dropped, connected: () => !!source(), askCount: () => asks.length, reset: () => { seen = null; asks = []; told = ''; tried = 0; done = ''; }};
}
