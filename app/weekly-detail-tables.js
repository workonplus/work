// WEEKLY-세부내용표(2026-11-29 사용자 결정, docs/design/approved/weekly-tidy.md ⑦): [주간 정리] '2. › 2) 세부 내용' 자리 — 하나씩 넣는 회의 결과 표.
// - 맨 위 제안(접기): 이번 주 회의·활동 가운데 아직 넣지 않은 것을 '날짜 제목' 한 줄씩 + 오른쪽 글자 단추 [불러오기][넣기][빼기](모든 줄 같은 자리).
//   [불러오기] = 그 회의에 회의 결과가 있을 때만 켜짐(없으면 흐린 꺼진 글자로 자리만, 누르면 아무 일 없음). 누르면 표 하나 + 모든 칸을 회의 결과에서.
//   [넣기] = 표 하나(제목·일시/장소만). [빼기] = 이번 주 제안에서 뺌(되돌리기 알림). 답은 지금 길(동작 기록 칸 'details' take·drop·none) 그대로.
// - 본문: 넣을 때마다 '(1) 제목', '(2) 제목'… + 바로 밑에 표(칸: 제목·일시/장소·참석자·회의 내용 — 요청 4949, 차기 일정은 회의 내용 끝 한 줄 — 서식 상자 칸 그대로, weekly-detail-tables.mjs).
//   (n) 머리 = 초록((1) 단계 토큰) + ⋮([회의 결과 불러오기](넣은 회의에 결과가 있을 때)·[삭제]). 줄을 끌어 순서를 바꾸면 번호를 다시 매긴다(키보드 Alt+↑↓ — reorder-drag.js).
//   칸은 눌러 바로 쓴다(빈 칸은 흐린 칸 이름 자리표시). 칸을 떠나면 그 칸만 저장. 맨 아래 [+ 표 추가].
// - 요청 4726(2026-12-18): 제안 아래 접힌 '늘 빼는 회의 n' = 늘 빼기 목록(낱말·이름)에 걸리거나 이번 주에 [빼기]한 회의 + 까닭 + [불러오기](결과가 없으면 [넣기]). 제안이 없어도 보인다.
//   그 안 [늘 빼기 목록] = 항목마다 이번 주에 걸린 회의와 [삭제], 맨 아래 [낱말 | 이름] 칸 [추가](서버 칸은 그대로 app_profiles.weekly_hidden_meeting_kinds, journal-meeting-kinds.js).
//   [+ 표 추가] = 작은 고르기창: 빈 표 / 그 주 사업 보고 모두(빠진 것도 까닭과 함께). 그 주 사업 보고가 없으면 바로 빈 표.
// - 저장: 그 주 주간보고 행 draft.hand.tables(weekly-hand.mjs) — 누름 한 번 = changeWeekDocs 한 번(다시 읽고 그 칸만, 동작 기록 picks 를 같은 쓰기에).
// 자리 하나의 그리기 주인은 이 모듈 하나(journal.js 는 자리만 찾아 부른다). 브라우저 저장소에 아무것도 두지 않는다. 글은 로그에 쓰지 않는다.
import {changeWeekDocs, draftHand, withHand, withLinePick, detailPick} from './weekly-draft-store.js';
import {handTables, withHandTables, withDetailDrop} from './weekly-hand.mjs';
import * as T from './weekly-detail-tables.mjs';
import {meetingName} from './journal-data.js';
import {isWordEntry, ruleEntry, ruleText, ruleOf, WORD_MIN} from './journal-meeting-kinds.js';
import {mountReorder} from './reorder-drag.js';
import {rowMore} from './row-more.js';
import {fitAll} from './auto-grow.js';
import {waitHtml} from './wait-state.js';
import {notify, askConfirm} from './small-notice.js';
import {askChoice} from './ask-pick.js';
import {newId} from './weekly-exec-requests.js';
import {word} from './brand/brand.mjs';

export const TEXT = Object.freeze({
  missing:'저장 칸이 아직 준비되지 않았어요(서버 적용 전).',
  failed:'불러오지 못했어요.',
  saveFailed:'저장하지 못했어요. 잠시 뒤 다시 해 주세요.',
  loadFailed:'회의 결과를 불러오지 못했어요. 다시 눌러 주세요.',
  full:`표는 ${T.TABLES_MAX}개까지예요.`,
  ask:'칸에 쓴 글을 회의 결과로 바꿀까요?',
  noResult:'회의 결과 없음',
  skip:'늘 빼는 회의', rules:'늘 빼기 목록', dropped:'이번 주에 뺌', used:'넣음', blank:'빈 표', pick:word('사업 보고에서 선택'),
  ruleBad:`낱말은 ${WORD_MIN}글자 이상, 쉼표와 * 없이 적어 주세요.`, ruleHave:'이미 목록에 있어요.', noRules:'늘 빼는 것이 없어요.',
});
const MEETING_COLS = 'id,title,series_name,round_no,meeting_at,location,attendees,transcript_text,decisions,next_plan,activity_kind';
const enc = encodeURIComponent;
let ui = null, drag = null;
let live = () => {}; // 이 자리를 가장 최근 재료로 다시 그리기 — 5초 [되돌리기]처럼 늦게 눌린 것이 옛 목록으로 그리지 않게
// 앞 칸 저장이 도는 동안 떠난 칸의 글(칸 → 글). 예전에는 저장 중이면 그 칸 저장을 그냥 버리고, 저장 뒤 다시 그릴 때 서버 글로 덮어 쓴 글이 사라졌다.
// 저장이 끝나 새 판을 그린 뒤 하나씩 이어 저장한다(그 사이 그 칸은 서버 글로 덮지 않음). 탭 메모리뿐.
const queued = new Map();
// STAB8: 앞 저장이 도는 동안 누른 단추 하나(단추 종류 → 값). 저장 중에도 단추는 켜진 모양 그대로라(저장 시작 때 다시 그리지 않음 — 쓰던 칸을 지키려고)
// 예전에는 그 누름을 그냥 버려 [+ 표 추가]를 눌러도 아무 일이 없었다. 저장이 끝나 새 판을 그린 뒤, 기다리던 칸 저장 다음에 한 번 이어서 한다(겹쳐 누르면 첫 누름 하나만). 탭 메모리뿐.
const ACTS = Object.freeze(['wdtAdd', 'wdtPut', 'wdtLoad', 'wdtDrop', 'wdtReload', 'wdtDel']);
let waiting = null;
// 접고 편 것과 쓰던 낱말은 저장 뒤 새로 그려도 그대로.
const keepOpen = u => ({ws:u.ws, sugOpen:u.sugOpen, skipOpen:u.skipOpen, rulesOpen:u.rulesOpen, ruleMode:u.ruleMode, ruleDraft:u.ruleDraft});
const why = item => (item.dropped && !item.rule ? TEXT.dropped : item.rule ? `${isWordEntry(item.rule) ? '낱말' : '이름'} ‘${ruleText(item.rule)}’` : '');
const fresh = start => ({start, saving:false, status:'', error:false, sugOpen:true, skipOpen:false, rulesOpen:false, ruleMode:'word', ruleDraft:'', ruleBusy:false, focus:''});
const makeId = () => newId().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || `t${Date.now().toString(36)}`;

// 앞 저장을 기다리던 칸 글이 있는 채 다른 주로 넘어감: 떠난 주 표에 그 칸만 얹어 쓴다(예전에는 버렸다). 화면은 지금 보는 주 그대로.
async function saveLeft(week, cells, rt) {
  try {
    await changeWeekDocs({start:week, change:draft => {
      const hand = draftHand(draft);
      let list = handTables(hand);
      for (const [cell, text] of cells) {
        const [id, key] = cell.split(':'), f = T.FIELDS.find(x => x.key === key);
        if (f && list.some(t => t.id === id)) list = T.withField(list, id, key, T.cleanField(f, text)) ?? list;
      }
      return withHand(draft, withHandTables(hand, list));
    }}, rt);
  } catch { notify(TEXT.saveFailed, {error:true}); }
}

// slot: 자리, model: weeklySummary 결과(hand·meetings), meetings: 그 주 읽은 사업 보고 행(회의 결과가 있는지·이름), start: 그 주 월요일.
export function paintDetailTables(slot, {model, meetings = [], start, rt = window.KPTURuntime, onSaved = () => {}, redraw = () => {}, rules = null, setRule = null}) {
  if (!slot) return;
  const ws = rt?.context?.read?.()?.workspace?.id || '';
  if (!ui || ui.start !== start) {
    if (ui && queued.size && ui.ws === ws) void saveLeft(ui.start, [...queued], rt);
    ui = {...fresh(start), ws}; queued.clear(); waiting = null;
  }
  drag?.destroy(); drag = null; live = redraw;
  const doc = slot.ownerDocument;
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (text, data, cls = 'row-act wdt-act') => { const b = el('button', cls, text); b.type = 'button'; Object.assign(b.dataset, data); return b; };
  const hand = model?.hand, mt = model?.meetings;
  if (!hand || hand.loading) { slot.innerHTML = waitHtml({rows:2}); return; }
  if (hand.missing) { const p = el('p', 'journal-muted', TEXT.missing); p.dataset.wdtMissing = ''; slot.replaceChildren(p); return; }
  if (hand.failed || !hand.editable) { const p = el('p', 'wait-fail journal-failed', TEXT.failed); slot.replaceChildren(p); return; }
  const tables = T.readTables(hand.tables), busy = ui.saving;
  const raw = new Map((Array.isArray(meetings) ? meetings : []).filter(m => m?.id).map(m => [`meeting:${String(m.id).toLowerCase()}`, m]));
  const sugg = mt && !mt.loading ? T.suggestions(mt.items, tables) : [];
  const all = mt && !mt.loading ? mt.all ?? [] : [], skipped = T.skippedMeetings(all, tables), canRule = Array.isArray(rules) && !!setRule;
  const nameText = item => { const m = raw.get(item.ref); return `${item.day ? `${T.dotDay(item.day)} ` : ''}${m ? meetingName(m) : item.text}`; }; // '날짜 제목'(시각 없이)
  // 다시 그리기 전에 쓰던 칸(아직 저장 안 한 글·커서)을 잡아 두었다가 새 칸에 되살린다(저장 뒤 화면 전체가 다시 그려져도 쓰던 글이 사라지지 않게).
  const active = slot.contains(doc.activeElement) && doc.activeElement?.dataset?.wdtCell ? {cell:doc.activeElement.dataset.wdtCell, value:doc.activeElement.value, at:[doc.activeElement.selectionStart, doc.activeElement.selectionEnd]} : null;

  // S73-148(사용자 12/2 '주간보고 내용 수정중 자꾸 맨 위로 올라감'): 칸 하나를 저장한 판처럼 표 묶음·제안·상태 줄이 그대로면 새로 그리지 않고
  // 바뀐 칸만 맞춘다 — 쓰던 칸(초점·커서·한글 조합)과 화면 자리를 건드리지 않게. 초점이 있는 칸은 밖에서 온 글로 덮지 않는다(떠날 때 그 칸만 저장, 위 active 와 같은 규칙).
  const shape = JSON.stringify({busy, status:ui.status || '', error:!!ui.error, n:tables.length >= T.TABLES_MAX,
    sugg:sugg.map(item => { const m = raw.get(item.ref); return [item.ref, item.day ?? '', m ? meetingName(m) : item.text, !!m && T.hasResult(m)]; }),
    skip:skipped.map(i => [i.ref, nameText(i), why(i), !!raw.get(i.ref) && T.hasResult(raw.get(i.ref))]), open:[ui.rulesOpen, ui.ruleMode, ui.ruleBusy], rules:canRule ? rules : null, caught:all.map(i => i.rule ?? ''),
    tables:tables.map(t => t.id)});
  const drawnRoot = slot.firstElementChild;
  if (drawnRoot?.matches?.('[data-wdt]') && drawnRoot.dataset.wdtShape === shape && !ui.focus) { refresh(drawnRoot); return; }

  const parts = [];
  // ---- 제안 ----
  if (sugg.length) {
    const box = el('details', 'wdt-sugg'); box.dataset.wdtSugg = ''; box.open = ui.sugOpen;
    const sum = el('summary', 'wdt-sugg-head', `제안 ${sugg.length}`); box.append(sum);
    const ul = el('ul', 'wdt-sugg-list');
    for (const item of sugg) {
      const m = raw.get(item.ref), can = !!m && T.hasResult(m), text = nameText(item);
      const li = el('li', 'wdt-sugg-row'); li.dataset.wdtSuggRow = item.ref;
      const t = el('span', 'wdt-sugg-text', text); t.title = text;
      const acts = el('span', 'wdt-acts btn-row');
      const load = btn('불러오기', {wdtLoad:item.ref});
      if (!can) { load.classList.add('is-off'); load.setAttribute('aria-disabled', 'true'); load.setAttribute('aria-label', `${TEXT.noResult}: ${item.text}`); }
      else load.setAttribute('aria-label', `회의 결과 불러오기: ${item.text}`);
      const put = btn('넣기', {wdtPut:item.ref}); put.setAttribute('aria-label', `표로 넣기: ${item.text}`);
      const drop = btn('빼기', {wdtDrop:item.ref}); drop.setAttribute('aria-label', `제안에서 빼기: ${item.text}`);
      for (const b of [load, put, drop]) if (busy) b.disabled = true;
      acts.append(load, put, drop); li.append(t, acts); ul.append(li);
    }
    box.append(ul); parts.push(box);
  }
  if (skipped.length || (canRule && (sugg.length || rules.length))) parts.push(skipBox());
  // ---- 표 ----
  const list = el('ol', 'wdt-list'); list.dataset.reorderList = 'wdt'; list.dataset.wdtList = '';
  tables.forEach((t, i) => {
    const li = el('li', 'wdt-item'); li.dataset.reorderId = t.id; li.dataset.wdtTable = t.id;
    const head = makeHead(t, i);
    const table = el('table', 'wdt-box'); const body = el('tbody');
    for (const f of T.FIELDS) {
      const tr = el('tr'), th = el('th', 'wdt-label', f.label); th.scope = 'row';
      const td = el('td', 'wdt-cell'), input = el('textarea', 'wdt-input');
      input.rows = 1; input.dataset.autogrow = ''; input.value = t[f.key] ?? ''; input.placeholder = f.label; input.maxLength = f.max; input.autocomplete = 'off';
      input.dataset.wdtCell = `${t.id}:${f.key}`; input.id = `wdt-${t.id}-${f.key}`; input.setAttribute('aria-label', `(${i + 1}) ${f.label}`);
      td.append(input); tr.append(th, td); body.append(tr);
    }
    table.append(body); li.append(head, table); list.append(li);
  });
  if (tables.length) parts.push(list);
  const add = btn('+ 표 추가', {wdtAdd:''}, 'journal-part-add-button wdt-add'); add.disabled = busy || tables.length >= T.TABLES_MAX;
  const foot = el('div', 'wdt-foot'); foot.append(add); parts.push(foot);
  const say = el('p', 'journal-line-status', ui.status || ''); say.dataset.wdtStatus = ''; say.setAttribute('role', 'status'); say.setAttribute('aria-live', 'polite');
  if (ui.error) say.classList.add('journal-failed');
  parts.push(say);
  const root = el('div', 'wdt'); root.dataset.wdt = ''; root.dataset.wdtSaved = String(hand.row?.saved_at ?? ''); root.dataset.wdtShape = shape; root.append(...parts); // 그린 판(서버 저장 시각)
  slot.replaceChildren(root);
  if (active) {
    const back = root.querySelector(`[data-wdt-cell="${CSS.escape(active.cell)}"]`);
    if (back) { back.value = active.value; back.focus({preventScroll:true}); try { back.setSelectionRange(active.at[0], active.at[1]); } catch { /* 글 칸이 아님 */ } }
  }
  fitAll(root);
  root.querySelector('[data-wdt-sugg]')?.addEventListener('toggle', e => { ui.sugOpen = e.target.open; });
  root.querySelector('[data-wdt-skip]')?.addEventListener('toggle', e => { ui.skipOpen = e.target.open; });
  for (const [cell, value] of queued) { const x = root.querySelector(`[data-wdt-cell="${CSS.escape(cell)}"]`); if (x && x !== doc.activeElement) { x.value = value; fitAll(x); } }
  bind(root);
  if (ui.focus && !active) { root.querySelector(ui.focus)?.focus({preventScroll:false}); ui.focus = ''; }
  flush(root);
  return;

  // 기다리던 칸 하나를 이 판(새 tables) 기준으로 저장한다 — 저장이 끝나 다시 그리면 다음 칸. 칸이 다 끝나면 기다리던 단추 누름 하나(STAB8).
  function flush(box) {
    if (ui.saving || busy) return;
    for (const [cell, text] of queued) {
      queued.delete(cell);
      const [id, key] = cell.split(':'), was = tables.find(x => x.id === id), f = T.FIELDS.find(x => x.key === key);
      if (!was || !f) continue;
      const value = T.cleanField(f, text);
      if (value === (was[key] ?? '')) continue;
      void save(l => T.withField(l, id, key, value), null);
      return;
    }
    if (!waiting) return;
    const w = waiting; waiting = null;
    if (w.run) { w.run(); return; }
    const b = [...box.querySelectorAll('button')].find(x => x.dataset[w.act] === w.value);
    if (b && !b.disabled) act(b);
  }

  // '늘 빼는 회의 n'(접기): 회의마다 까닭과 단추 하나, 맨 아래 [늘 빼기 목록].
  function skipBox() {
    const box = el('details', 'wdt-sugg'); box.dataset.wdtSkip = ''; box.open = ui.skipOpen;
    box.append(el('summary', 'wdt-sugg-head', `${TEXT.skip} ${skipped.length}`));
    const ul = el('ul', 'wdt-sugg-list');
    for (const item of skipped) {
      const m = raw.get(item.ref), can = !!m && T.hasResult(m), text = nameText(item);
      const li = el('li', 'wdt-sugg-row'); li.dataset.wdtSkipRow = item.ref;
      const t = el('span', 'wdt-sugg-text', text); t.title = text; t.append(' ', el('small', 'wdt-why', why(item)));
      const b = btn(can ? '불러오기' : '넣기', can ? {wdtLoad:item.ref} : {wdtPut:item.ref}); b.setAttribute('aria-label', `${can ? '회의 결과 불러오기' : '표로 넣기'}: ${text}`); b.disabled = busy;
      li.append(t, b); ul.append(li);
    }
    if (skipped.length) box.append(ul);
    if (canRule) {
      const open = btn(TEXT.rules, {wdtRules:''}); open.setAttribute('aria-expanded', String(!!ui.rulesOpen));
      const foot = el('div', 'wdt-rules-foot'); foot.append(open); box.append(foot);
      if (ui.rulesOpen) box.append(rulesPart());
    }
    return box;
  }
  function rulesPart() {
    const part = el('div', 'wdt-rules'); part.dataset.wdtRulesPart = '';
    const ul = el('ul', 'wdt-sugg-list');
    for (const entry of rules) {
      const hits = all.filter(i => ruleOf(raw.get(i.ref), [entry])).map(nameText);
      const li = el('li', 'wdt-sugg-row'); li.dataset.wdtRule = entry;
      const t = el('span', 'wdt-rule-text', ruleText(entry)); t.append(' ', el('small', 'wdt-why', [isWordEntry(entry) ? '낱말' : '이름', ...hits].join(' · ')));
      const del = btn('삭제', {wdtRuleDel:entry}, 'row-act wdt-act is-danger'); del.setAttribute('aria-label', `늘 빼기에서 삭제: ${ruleText(entry)}`); del.disabled = busy || ui.ruleBusy;
      li.append(t, del); ul.append(li);
    }
    part.append(rules.length ? ul : el('p', 'journal-muted', TEXT.noRules));
    const form = el('div', 'wdt-rule-form');
    const seg = el('span', 'ds-seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', '늘 빼기 종류');
    for (const [mode, text] of [['word', '낱말'], ['name', '이름']]) { const b = btn(text, {wdtRuleMode:mode}, 'ds-seg-btn'); b.setAttribute('aria-pressed', String(ui.ruleMode === mode)); seg.append(b); }
    const input = el('input', 'wdt-rule-input'); input.type = 'text'; input.value = ui.ruleDraft; input.maxLength = 60; input.autocomplete = 'off'; input.dataset.wdtRuleInput = ''; input.id = 'wdt-rule-input'; input.disabled = ui.ruleBusy;
    input.placeholder = ui.ruleMode === 'word' ? '이름에 든 낱말' : '회의 이름 그대로'; input.setAttribute('aria-label', input.placeholder);
    const add = btn('추가', {wdtRuleAdd:''}); add.disabled = busy || ui.ruleBusy;
    const hint = el('small', 'wdt-why wdt-rule-hint'); hint.dataset.wdtRuleHint = ''; hint.setAttribute('aria-live', 'polite');
    const show = () => { const entry = ruleEntry(ui.ruleMode, ui.ruleDraft), hits = entry ? all.filter(i => ruleOf(raw.get(i.ref), [entry])).map(nameText) : []; hint.textContent = entry ? `이번 주에 걸리는 회의: ${hits.length ? hits.join(' · ') : '없음'}` : ''; };
    input.addEventListener('input', () => { ui.ruleDraft = input.value; show(); });
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); void addRule(); } });
    show(); form.append(seg, input, add); part.append(form, hint);
    return part;
  }
  function askRedraw(focus) { ui.focus = focus; live(); }
  async function addRule() {
    if (ui.ruleBusy) return;
    const entry = ruleEntry(ui.ruleMode, ui.ruleDraft), bad = !entry ? TEXT.ruleBad : rules.includes(entry) ? TEXT.ruleHave : '';
    if (bad) { notify(bad, {error:true}); slot.querySelector('[data-wdt-rule-input]')?.focus(); return; }
    ui.ruleDraft = '';
    if (!(await changeRules(entry, true))) ui.ruleDraft = ruleText(entry);
  }
  async function changeRules(entry, on, undo = true) {
    ui.ruleBusy = true; askRedraw('');
    // 저장되면 journal.js 가 새 목록으로 이 자리를 다시 그린다(done = 그리기 직전). 실패하면 여기서 그대로 다시.
    const done = () => { ui.ruleBusy = false; ui.focus = '[data-wdt-rule-input]'; };
    const ok = await setRule(entry, on, done);
    if (ok && undo) notify(on ? '늘 빼기에 더했어요.' : '늘 빼기에서 삭제했어요.', {deleted:!on, ms:5000, undo:() => { void changeRules(entry, !on, false); }});
    if (!ok) { notify(TEXT.saveFailed, {error:true}); done(); live(); }
    return ok;
  }
  // [+ 표 추가]: 빈 표 / 그 주 사업 보고 모두. 앞 저장이 도는 동안 골랐으면 끝난 뒤 이어서(waiting).
  async function addTable(anchor) {
    const list = T.pickable(all, tables);
    const notes = i => [i.used ? TEXT.used : why(i), raw.get(i.ref) && T.hasResult(raw.get(i.ref)) ? '' : TEXT.noResult].filter(Boolean).join(' · ');
    const picked = list.length ? await askChoice(anchor, {text:TEXT.pick, doc, choices:[{value:'', label:TEXT.blank}, ...list.map(i => ({value:i.ref, label:nameText(i), note:notes(i), disabled:i.used}))]}) : '';
    if (picked == null) return;
    const run = () => { if (picked) { const m = raw.get(picked); void insert(picked, !!m && T.hasResult(m)); } else { const id = makeId(); void save(l => T.withTable(l, {id}), '표를 더했어요.', `[data-wdt-cell="${id}:title"]`); } };
    if (ui.saving) waiting ||= {run}; else run();
  }

  // (n) 머리 줄: 차례 + 제목 + ⋮([회의 결과 불러오기](넣은 회의에 결과가 있을 때)·[삭제]).
  function makeHead(t, i) {
    const head = el('div', 'wdt-head');
    const no = el('span', 'wdt-no', `(${i + 1}) ${t.title ?? ''}`.trim()); no.dataset.wdtNo = String(i + 1);
    const m = t.from ? raw.get(t.from) : null;
    const items = [];
    if (m && T.hasResult(m)) items.push({text:'회의 결과 불러오기', data:{wdtReload:t.id}, aria:`회의 결과 불러오기: (${i + 1}) ${t.title ?? ''}`});
    items.push({text:'삭제', data:{wdtDel:t.id}, danger:true, aria:`표 삭제: (${i + 1}) ${t.title ?? ''}`});
    head.append(no, rowMore(doc, {label:`표 메뉴: (${i + 1}) ${t.title ?? ''}`, data:{wdtMore:t.id}, items}));
    return head;
  }
  // 그린 마디 그대로 새 판에 맞춘다: 머리 줄(제목·메뉴)과 글이 바뀐 칸만. 누르기·끌기는 새 판으로 다시 잇는다.
  function refresh(box) {
    box.dataset.wdtSaved = String(hand.row?.saved_at ?? '');
    const focused = doc.activeElement;
    tables.forEach((t, i) => {
      const li = box.querySelector(`[data-wdt-table="${CSS.escape(t.id)}"]`); if (!li) return;
      const head = li.querySelector(':scope > .wdt-head');
      if (head && !head.contains(focused) && !head.querySelector('details[open]')) head.replaceWith(makeHead(t, i));
      for (const f of T.FIELDS) {
        const input = li.querySelector(`[data-wdt-cell="${CSS.escape(`${t.id}:${f.key}`)}"]`); if (!input) continue;
        const value = t[f.key] ?? '';
        if (input !== focused && !queued.has(input.dataset.wdtCell) && input.value !== value) { input.value = value; fitAll(input); }
      }
    });
    bind(box);
    flush(box);
  }
  function bind(root) {
    root.onclick = onClick; root.onchange = onChange; root.onkeydown = onKey;
    if (!busy && tables.length > 1) drag = mountReorder(root, {listSelector:'[data-reorder-list="wdt"]', itemSelector:'[data-reorder-id]', whole:true, wholeExcept:'.row-more', altStep:true,
      ghost:(_el, id) => { const at = tables.findIndex(x => x.id === id); return at >= 0 ? `(${at + 1}) ${tables[at].title ?? ''}` : ''; },
      onDrop:({id, index}) => save(l => T.movedTable(l, id, index), '순서를 바꿨어요.', `[data-wdt-table="${id}"] [data-wdt-more] > summary`),
      onStep:(id, dir) => { const at = tables.findIndex(x => x.id === id); if (at >= 0) save(l => T.movedTable(l, id, Math.max(0, at + dir)), '순서를 바꿨어요.', `[data-wdt-table="${id}"] [data-wdt-more] > summary`); }});
  }

  function itemOf(ref) { return sugg.find(s => s.ref === ref) ?? (mt?.items ?? []).find(s => s.ref === ref) ?? all.find(s => s.ref === ref) ?? null; }
  function onClick(event) {
    const b = event.target.closest?.('button');
    if (!b || !event.currentTarget.contains(b) || b.disabled) return;
    const menu = b.closest('details.row-more'); if (menu) menu.open = false;
    if ('wdtRules' in b.dataset || b.dataset.wdtRuleMode) { act(b); return; } // 접고 펴는 것은 앞 저장을 기다리지 않는다
    if (ui.saving) { const key = ACTS.find(k => k in b.dataset); if (key && !waiting) waiting = {act:key, value:b.dataset[key]}; return; } // 저장이 끝나면 이어서(flush)
    act(b);
  }
  // 단추 하나의 일(바로 누를 때와 저장 뒤 이어서 할 때 같은 길).
  function act(b) {
    const d = b.dataset, menu = b.closest('details.row-more');
    if ('wdtAdd' in d) { void addTable(b); return; }
    if ('wdtRules' in d) { ui.rulesOpen = !ui.rulesOpen; askRedraw('[data-wdt-rules]'); return; }
    if (d.wdtRuleMode) { ui.ruleMode = d.wdtRuleMode; askRedraw('[data-wdt-rule-input]'); return; }
    if ('wdtRuleAdd' in d) { void addRule(); return; }
    if (d.wdtRuleDel) { void changeRules(d.wdtRuleDel, false); return; }
    if (d.wdtPut) { void insert(d.wdtPut, false); return; }
    if (d.wdtLoad) { if (b.getAttribute('aria-disabled') === 'true') return; void insert(d.wdtLoad, true); return; }
    if (d.wdtDrop) { void dropSugg(d.wdtDrop, true); return; }
    if (d.wdtReload) { void reload(d.wdtReload, menu?.querySelector('summary') || b); return; }
    if (d.wdtDel) {
      const at = tables.findIndex(x => x.id === d.wdtDel), gone = tables[at]; if (!gone) return;
      void save(l => T.withoutTable(l, gone.id), null, '[data-wdt-add]').then(ok => { if (ok) notify('표를 삭제했어요.', {deleted:true, undo:() => { void save(l => { const back = T.withTable(l, gone); return back ? T.movedTable(back, gone.id, at) : null; }, '되돌렸어요.'); }}); });
    }
  }
  function onChange(event) {
    const t = event.target;
    if (!t.matches?.('[data-wdt-cell]')) return;
    const [id, key] = t.dataset.wdtCell.split(':'), was = tables.find(x => x.id === id);
    if (!was) return;
    const f = T.FIELDS.find(x => x.key === key), value = T.cleanField(f, t.value);
    if (ui.saving) { queued.set(t.dataset.wdtCell, t.value); return; } // 앞 저장이 끝나면 이어서(flush)
    queued.delete(t.dataset.wdtCell);
    if (value === (was[key] ?? '')) return;
    void save(l => T.withField(l, id, key, value), null);
  }
  function onKey(event) {
    const t = event.target;
    if (!t.matches?.('[data-wdt-cell]') || event.isComposing) return;
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); t.blur(); }
    else if (event.key === 'Escape') {
      const [id, key] = t.dataset.wdtCell.split(':'), was = tables.find(x => x.id === id);
      event.preventDefault(); event.stopPropagation(); t.value = was?.[key] ?? ''; t.blur();
    }
  }
  // 회의 한 건의 모든 칸(장소·참석 포함)을 읽는다. 칸이 없는 서버(400)는 이 화면이 읽은 행 그대로.
  async function fullMeeting(ref) {
    const base = raw.get(ref), id = T.meetingIdOf(ref), ws = rt?.context?.read?.()?.workspace?.id || '';
    if (!id || !ws) return base ?? null;
    try {
      const rows = await rt.api(`/rest/v1/app_meetings?id=eq.${enc(id)}&workspace_id=eq.${enc(ws)}&deleted_at=is.null&select=${MEETING_COLS}&limit=1`, {singleFlight:false});
      return Array.isArray(rows) && rows[0] ? {...(base ?? {}), ...rows[0]} : base ?? null;
    } catch (e) { if (Number(e?.status) === 400 && base) return base; throw e; }
  }
  async function insert(ref, full) {
    const item = itemOf(ref); if (!item) return;
    ui.saving = true; ui.status = '저장하는 중…'; ui.error = false; redraw();
    let m;
    try { m = full ? await fullMeeting(ref) : raw.get(ref) ?? {id:T.meetingIdOf(ref), title:item.text}; }
    catch { ui.saving = false; ui.status = TEXT.loadFailed; ui.error = true; redraw(); return; }
    ui.saving = false;
    if (!m) { ui.status = TEXT.loadFailed; ui.error = true; redraw(); return; }
    const id = makeId(), row = {id, ...T.tableOf(m, {full, nameOf:meetingName})};
    await save(l => T.withTable(l, row), full ? '회의 결과를 불러왔어요.' : '표를 더했어요.', `[data-wdt-cell="${id}:${full ? 'body' : 'who'}"]`, {cell:'details', ...detailPick('take', item)});
  }
  async function reload(id, anchor) {
    const t = tables.find(x => x.id === id); if (!t?.from) return;
    if (T.hasWritten(t) && !(await askConfirm(anchor, {text:TEXT.ask, ok:'불러오기'}))) return;
    ui.saving = true; ui.status = '저장하는 중…'; ui.error = false; redraw();
    let m;
    try { m = await fullMeeting(t.from); } catch { m = null; }
    ui.saving = false;
    if (!m) { ui.status = TEXT.loadFailed; ui.error = true; redraw(); return; }
    await save(l => T.withTable(l, {...T.tableOf(m, {full:true, nameOf:meetingName}), id}), '회의 결과를 불러왔어요.', `[data-wdt-cell="${id}:body"]`);
  }
  async function dropSugg(ref, on) {
    const item = itemOf(ref) ?? {ref, text:''};
    const ok = await save(null, null, on ? '' : '', item.text ? {cell:'details', ...detailPick(on ? 'drop' : 'none', item)} : null, h => withDetailDrop(h, ref, on));
    if (ok && on) notify('제안에서 뺐어요.', {ms:5000, undo:() => { void dropSugg(ref, false); }});
  }
  // change(tables) → 새 표 목록(null = 넘침). handChange(hand) → 새 hand(제안 빼기). pick = 같은 쓰기에 실을 답(칸 'details').
  async function save(change, done, focus = '', pick = null, handChange = null) {
    if (ui.saving) return false;
    let full = false;
    ui.saving = true; ui.status = '저장하는 중…'; ui.error = false;
    try {
      const r = await changeWeekDocs({start, known:hand.row, change:draft => {
        const h = draftHand(draft);
        let next;
        if (handChange) { next = handChange(h); if (next === false) { full = true; return draft; } }
        else { const l = change(handTables(h)); if (!l) { full = true; return draft; } next = withHandTables(h, l); }
        let out = withHand(draft, next);
        if (pick?.text) out = withLinePick(out, pick);
        return out;
      }}, rt);
      if (ui.start !== start) return !full; // 저장하는 사이 다른 주로 넘어감 — 지금 주의 상태는 건드리지 않는다
      if (r.missing) { ui = {...fresh(start), ...keepOpen(ui), status:TEXT.missing, error:true}; waiting = null; redraw(); return false; }
      ui = {...fresh(start), ...keepOpen(ui), status:full ? TEXT.full : '', error:full, focus};
      if (done && !full) notify(done, {ms:5000});
      onSaved(r.row);
      return !full;
    } catch {
      if (ui.start !== start) { notify(TEXT.saveFailed, {error:true}); return false; }
      ui = {...ui, saving:false, status:TEXT.saveFailed, error:true}; waiting = null; redraw();
      return false;
    }
  }
}
// 한글 파일·사진이 쓰는 그 주 표(journal.js getWeek().detail): 그 주 임시저장 행에서. 읽는 중이면 'loading', 못 읽으면 'error'.
export function detailFile(weekDraft) {
  if (!weekDraft || weekDraft.status === 'loading') return {status:'loading'};
  if (weekDraft.status !== 'ok') return {status:'error'};
  const row = weekDraft.items?.missing ? null : weekDraft.items?.row;
  return {status:'ready', tables:handTables(draftHand(row?.draft))};
}
