// READ-밑줄다시보기(요청 4214, 설계 docs/design/highlight-resurface.md, 사용자 결정 2026-12-12 — 이슈 4214 마지막 댓글):
// 홈 [하루] 맨 아래 '다시 볼 밑줄 5 ⌃' 한 줄 + 5줄. 홈을 열면 처음부터 펼친 채(요청 4294), 머리 줄을 누르면 접는다 — 접은 것은 이 접속(메모리) 동안만(창 없음, 결정 6 A). 이 파일이 이 줄의 하나뿐인 renderer다.
// - 보이는 날: 오늘(매일 — 결정 1). 다른 날을 고르거나 [주간 보고] 쪽이면 칸째 없다. 칸 끄기(view_prefs.home_off 'resurface')면 그리지도 읽지도 않는다.
// - 후보: 내 밑줄(형광 포함)과 메모(결정 2 가). 빼는 것(결정 3 가): 지난 14일 안에 본 것 · 가족 노트(노트가 AI 재료에서 빠졌거나 가족 줄 모으는 노트·과거 기록) ·
//   '다시 안 보기' · 지운 원문(휴지통 포함 — 서버 읽기에 없는 원문). 잠긴 운영자 기능(텔레그램)의 줄도 뺀다.
// - 고르기: 무작위 5줄(resurface-model.mjs PICK_COUNT), 같은 날은 같은 5줄(resurface-model.mjs — 계산은 family-remind-model 그대로).
// - 줄 누르기 = 원문 그 밑줄 자리(standard-interactions 16절 J — 저장한 글·뉴스·텔레그램·노트는 revealMark, 메모는 openMemoSource).
//   화면 이동은 라우터 openFrom 한 길(source-open.js openOnScreen)이라 뒤로가기 한 번 = 홈 그 자리(펼친 채 — 펼침은 이 모듈 메모리).
// - 줄 메뉴(우클릭·꾹 누르기·Shift+F10, 공용 row-menu.js): [원문에서 보기] [다시 안 보기]. [↻ 다른 것] = 지금 5줄 빼고 다음 5줄.
// - 본 기록: 펼쳐서(기본) 줄이 보였을 때 오늘 본 것으로 서버 화면 기억 view_prefs.resurface에 적는다(기기 저장 없음). 서버가 칸을 아직 모르면(DB 적용 전)
//   이번 접속 메모리만 — 같은 날 같은 5줄은 날짜 씨앗이라 그대로다.
// - 자리: 홈 [하루] 맨 아래 '잊지 말기' 입구 바로 위(입구는 홈 맨 아래 그대로 — NAV-잊지말기홈맨아래).
// - 처음 그리기: 오늘이고 칸을 끄지 않았으면 [하루]를 그릴 때부터 펼친 모양의 머리 줄 + 줄 5칸 자리(빈 칸, 눌러지지 않음)를 잡고, 후보를 받은 뒤 같은 자리에 줄을 채운다(접힌 모양을 먼저 그렸다 펼치지 않음).
//   이 접속에서 후보가 0이라고 한 번 알았으면 다음부터는 자리를 잡지 않는다(빈 줄이 생겼다 빠지는 일을 한 번으로). AI 없음.
import {itemKey, readResurface, savedResurface, pickResurface, markSeen, addSkip, oneLine, PICK_COUNT} from './resurface-model.mjs';
import {viewPrefs} from './view-prefs.js';
import {featureLocked} from './source-lock.js';
import {openRowMenu, bindRowMenuInput} from './row-menu.js';
import {notify} from './small-notice.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'}[c]));
const HL_TYPES = new Set(['reading', 'news', 'outside', 'telegram', 'note', 'study']); // 원문 그 자리로 갈 수 있는 밑줄 종류(옛 브리핑 밑줄은 뺀다)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enc = encodeURIComponent;
const locked = featureLocked;

// 노트 원문: 있고(휴지통은 숨김 정책으로 읽히지 않음) 가족 노트가 아닌 것만. 못 읽으면 노트 줄은 모두 뺀다(가족 기록이 홈에 뜨지 않게).
async function plainNotes(ids, rt) {
  const ws = rt?.context?.read?.()?.workspace?.id, ok = new Set();
  if (!ws || !ids.length) return ok;
  try {
    for (let i = 0; i < ids.length; i += 100) {
      const part = ids.slice(i, i + 100).map(enc).join(',');
      const rows = await rt.api(`/rest/v1/app_notes?workspace_id=eq.${enc(ws)}&kind=eq.note&id=in.(${part})&select=id,ai_export_allowed,family_list:metadata->family_list,family_past:metadata->family_past`, {singleFlight: false});
      for (const r of Array.isArray(rows) ? rows : []) if (r?.id && r.ai_export_allowed !== false && r.family_list !== true && r.family_past !== true) ok.add(r.id);
    }
  } catch { return new Set(); }
  return ok;
}

export function mountHomeResurface({host, rt, today, scope, isOff}) {
  const S = {status: 'idle', key: '', loadingKey: '', cands: [], open: true, day: '', seq: 0};
  let local = null, localKey = ''; // 서버가 칸을 거절했을 때 이번 접속만 쓰는 본 기록(기기 저장 없음)
  let refused = false;
  window.addEventListener('kptu:view-prefs-rejected', e => { if ((e.detail?.paths || []).includes('resurface')) refused = true; });
  const rec = () => (local && localKey === scope() ? local : readResurface(viewPrefs.getResurface?.()));
  function save(next) {
    if (!next) return;
    local = next; localKey = scope();
    if (!refused) viewPrefs.setResurface?.(savedResurface(next));
  }

  async function load() {
    const key = scope(), seq = ++S.seq;
    S.status = 'loading'; S.loadingKey = key;
    // 받는 사이 로그인한 사람·작업공간이 정해지거나 바뀌었으면(첫 화면 준비 중) 그 사람 것으로 다시 받는다 — '받는 중'에 멈추지 않게.
    const stale = () => { if (seq !== S.seq) return true; if (key !== scope()) { void load(); return true; } return false; };
    try {
      const [th, store, data, model, thModel, memoLines] = await Promise.all([import('./text-highlights.js'), import('./memo-store.js'), import('./memo-data.js'), import('./memo-model.mjs'), import('./text-highlights-model.mjs'), import('./memo-lines.js')]);
      const [hls] = await Promise.all([th.loadHighlights(), store.loadMemos()]);
      if (stale()) return;
      const memos = store.memoState().ready ? store.memosNow() : [];
      const items = [];
      for (const h of hls || []) {
        if (!h?.id || !HL_TYPES.has(h.source_type) || !h.source_id || (h.source_type === 'telegram' && locked('telegram'))) continue;
        const text = oneLine(h.quote);
        if (!text) continue;
        items.push({key: itemKey('h', h.id), source: `${h.source_type}:${h.source_id}`, type: h.source_type, id: h.source_id, text, memo: oneLine(th.rowMemoText(h)),
          title: oneLine(h.source_title), day: thModel.shortDay(h.source_date || h.created_at), color: thModel.rowColorClass(h), under: thModel.isUnderline(h), hl: h});
      }
      for (const m of memos) {
        if (!m?.id || !model.MEMO_OPEN[m.target_type] || !model.isMemoTarget(m.target_type, m.target_id) || locked(model.memoFeature(m))) continue;
        const text = oneLine(m.quote || m.body);
        if (!text) continue;
        items.push({key: itemKey('m', m.id), source: `${m.target_type}:${m.target_id}`, type: m.target_type, id: m.target_id, text, memo: m.quote ? oneLine(m.body) : '',
          title: oneLine(m.target_title), day: thModel.shortDay(m.created_at), color: memoLines.memoColorClass(m, hls), memoRow: m});
      }
      // 지운 원문·가족 노트 빼기(원문 종류마다 id만 읽는다 — 내 작업공간·소유자 RLS 그대로).
      const byType = new Map();
      for (const it of items) { if (!byType.has(it.type)) byType.set(it.type, new Set()); byType.get(it.type).add(it.id); }
      const live = new Map();
      await Promise.all([...byType].map(async ([type, ids]) => {
        const list = [...ids];
        if (type === 'note') { live.set(type, await plainNotes(list.filter(id => UUID.test(id)), rt)); return; }
        live.set(type, model.MEMO_OPEN[type]?.check ? await data.existingTargets(type, list, rt) : null); // null = 모름(원문 화면이 J3로 처리)
      }));
      if (stale()) return;
      S.cands = items.filter(it => { const got = live.get(it.type); return got === null || got === undefined ? it.type !== 'note' : got.has(it.id); });
      S.key = key; S.status = 'ok';
    } catch {
      if (seq !== S.seq) return;
      S.status = 'error';
    }
    draw();
  }

  function render(day, {hidden = false} = {}) {
    S.day = day;
    if (hidden || isOff() || day !== today()) { host.hidden = true; host.replaceChildren(); return; }
    if (S.status === 'loading' ? S.loadingKey !== scope() : S.key !== scope()) { S.status = 'idle'; S.open = true; }
    if (S.status === 'idle') void load();
    draw();
  }

  const picksNow = (opts) => pickResurface(S.cands, rec(), today(), opts);
  function rowHtml(c) {
    const meta = [c.title, c.day].filter(Boolean).map(esc).join(' · ');
    return `<li class="hrs-row${c.color ? ` ${c.color}` : ''}" data-resurface-row="${c.key}"><button type="button" class="ghost hrs-open" data-resurface-open="${c.key}">`
      + `<span class="hrs-q${c.under ? ' hl-ul-text' : ''}">${esc(c.text)}</span>${meta ? `<span class="hrs-meta">${meta}</span>` : ''}${c.memo ? `<span class="hrs-memo"><span aria-hidden="true">✎ </span>${esc(c.memo)}</span>` : ''}</button></li>`;
  }
  function draw() {
    if (isOff() || S.day !== today()) { host.hidden = true; host.replaceChildren(); return; }
    if (S.status === 'error') { host.hidden = true; host.replaceChildren(); return; }
    const head = n => `<span class="hrs-head">다시 볼 밑줄</span><span class="hrs-count" data-resurface-count>${n}</span>`;
    if (S.status !== 'ok' && S.emptyKey === scope()) { host.hidden = true; host.replaceChildren(); return; } // 이 접속에서 후보 0을 이미 앎 — 빈 자리를 다시 잡지 않음
    if (S.status !== 'ok') {
      host.hidden = false;
      // 펼친 모양 그대로 머리 줄 + 줄 자리 PICK_COUNT칸(빈 칸) — 받은 뒤 같은 자리에 줄만 채워 접힌 모양→펼침 깜박임이 없다.
      host.innerHTML = `<div class="hrs-line hrs-wait" aria-busy="true">${head('')}<span class="hrs-go" aria-hidden="true">⌃</span></div>`
        + `<ul class="hrs-list" aria-hidden="true">${'<li class="hrs-row"><span class="hrs-open"></span></li>'.repeat(PICK_COUNT)}</ul>`;
      return;
    }
    const got = picksNow();
    S.emptyKey = got.picks.length ? '' : scope();
    if (!got.picks.length) { host.hidden = true; host.replaceChildren(); return; }
    host.hidden = false;
    const focus = document.activeElement && host.contains(document.activeElement) ? (document.activeElement.dataset.resurfaceOpen ? `[data-resurface-open="${document.activeElement.dataset.resurfaceOpen}"]` : document.activeElement.matches('[data-resurface-other]') ? '[data-resurface-other]' : '[data-resurface-toggle]') : '';
    const list = S.open ? `<ul class="hrs-list" id="hrsList" data-resurface-list>${got.picks.map(rowHtml).join('')}</ul>${got.more ? '<div class="hrs-foot"><button type="button" class="icon-btn hrs-other" data-resurface-other aria-label="다른 것" title="다른 것"><span aria-hidden="true">↻</span></button></div>' : ''}` : '';
    host.innerHTML = `<button type="button" class="ghost hrs-line" data-resurface-toggle aria-expanded="${S.open}"${S.open ? ' aria-controls="hrsList"' : ''}>${head(got.picks.length)}<span class="hrs-go" aria-hidden="true">${S.open ? '⌃' : '›'}</span></button>${list}`;
    if (focus) host.querySelector(focus)?.focus({preventScroll: true});
    // 펼쳐서 보인 줄 = 오늘 본 것(다음 날부터 14일 동안 빠진다).
    if (S.open) save(markSeen(rec(), today(), got.picks.map(c => c.key)));
  }

  const itemOf = key => S.cands.find(c => c.key === key) || null;
  async function openItem(c) {
    if (!c) return;
    const fail = () => notify('원래 글을 찾지 못했어요 · 밑줄은 그대로 있어요', {record: false});
    try {
      const {openNote, openOnScreen, openTelegramItem} = await import('./source-open.js');
      if (c.memoRow) {
        const {openMemoSource} = await import('./memo-open.js');
        if (!openMemoSource(c.memoRow)) fail();
        return;
      }
      const h = c.hl;
      if (h.source_type === 'reading') { window.KPTUReadingOpen = {id: h.source_id, highlight: h.id}; await openOnScreen('reading'); return; }
      if (h.source_type === 'note') { await openNote(h.source_id, {mark: h.id}); return; }
      if (h.source_type === 'study') { window.KPTUStudyOpen = {id: h.source_id, highlight: h.id}; await openOnScreen('study'); return; }
      if (h.source_type === 'telegram') { if (!(await openTelegramItem(h.source_id, {highlight: h.id}))) fail(); return; }
      const {requestNewsOpen} = await import('./news-request.mjs');
      if (requestNewsOpen({type: h.source_type, id: h.source_id, highlight: h.id})) await openOnScreen('outside'); else fail();
    } catch { notify('원래 글을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false}); }
  }
  function skip(c) {
    const before = rec(), next = addSkip(before, c.key);
    if (!next) return;
    save(next); draw();
    notify('이 줄은 다시 보이지 않아요', {record: false, actions: [{label: '되돌리기', run: ({close}) => { close(); save({...rec(), skip: rec().skip.filter(k => k !== c.key)}); draw(); }}]});
  }
  function menu(row, at = null) {
    const c = itemOf(row?.dataset.resurfaceRow);
    if (!c) return;
    openRowMenu(row.querySelector('[data-resurface-open]') || row, {key: `resurface:${c.key}`, label: c.text.slice(0, 40), at, row,
      items: [{id: 'open', label: '원문에서 보기'}, {id: 'skip', label: '다시 안 보기', icon: 'M2 8s2.3-4 6-4 6 4 6 4-2.3 4-6 4-6-4-6-4zM8 6.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3zM3 13l10-10'}],
      run: id => { if (id === 'open') void openItem(c); else if (id === 'skip') skip(c); }});
  }

  host.addEventListener('click', e => {
    const b = e.target.closest?.('button');
    if (!b || !host.contains(b)) return;
    if (b.matches('[data-resurface-toggle]')) { S.open = !S.open; draw(); return; }
    if (b.matches('[data-resurface-other]')) {
      const got = picksNow({other: true});
      save(markSeen(rec(), today(), got.picks.map(c => c.key)));
      draw(); return;
    }
    if (b.dataset.resurfaceOpen) void openItem(itemOf(b.dataset.resurfaceOpen));
  });
  bindRowMenuInput(host, {item: '[data-resurface-row]', open: (row, at) => menu(row, at)});
  return {render, reload: () => { S.status = 'idle'; render(S.day); }};
}
