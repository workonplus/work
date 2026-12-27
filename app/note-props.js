// NTP 노트 속성 화면(요청 3640번, 설계 docs/design/note-properties.md 2-3·5절, 시안 docs/design/approved/note-properties.html).
// ① 노트 열기 속성 줄: 정보 줄 바로 아래 한 덩어리. PC는 이름 | 값 두 칸, 폰은 '이름 값' 짝을 가로로 이어 붙임(CSS). 값은 그 자리에서 고치고 바로 저장
//    (따로 [저장] 없음) — 날짜는 공용 날짜 칸(input date), 고르기·상태는 작은 색 꼬리표 위에 겹친 기본 고르기 칸(누르면 기기 고르기 창), 체크는 작은 네모,
//    숫자·글은 한 줄 칸(Enter 저장·Esc 되돌림). 6개를 넘으면 처음 4개만 보이고 [속성 n개 더](이 노트를 연 동안만, 저장 없음).
// ② 폴더 ⋯ [속성 칸…] 창: 폰·폴드 = 아래에서 올라오는 판(bottom-sheet.js), PC = 작은 떠 있는 창. 칸 줄(⠿ 끌어 차례·이름·종류·지우기) + [+ 속성],
//    고르기·상태는 항목(색 점·이름·상태 묶음·빼기) + [+ 항목], 맨 아래 '지운 칸 n'에서 되살림. 고칠 때마다 서버 함수로 바로 저장(실패하면 앞 칸 세트 그대로).
//    위 폴더에서 물려받은 칸은 흐린 줄로 보이기만 한다(고치기는 그 폴더에서).
//    NPSHEET ①안(요청 4327번, 사용자 결정 2026-12-13, 설계 docs/design/note-props-sheet.md 5·6절): 저장되면 그 줄에 '저장됨 ✓' 1.5초, 실패하면 앞 칸 세트로
//    되돌리고 그 줄에 빨간 선 + '저장 못 함' + 사유 한 줄(다음 저장이 성공하면 지움), 머리 줄 [완료] = 끝내고 닫기(고치던 칸은 저장부터).
//    [+ 속성]·[+ 항목]으로 새로 생긴 이름 칸은 기본 이름이 통째로 골라진 채 열린다(fresh-name.js).
//    NTP-내틀(요청 4332번, 설계 docs/design/note-prop-templates.md): 부르는 쪽이 templates(내 틀 목록·저장 길)를 주면 [내 틀로 저장], [틀로 시작 ▾]의 내 틀,
//    맨 아래 '내 틀 n'(이름 바꾸기·삭제)을 그린다. 틀은 복사해서 쓰므로 틀을 바꾸거나 지워도 이미 만든 폴더 칸은 그대로다. templates가 없으면(운영자 작업공간이
//    아니거나 서버에 표가 아직 없음) 이 단추·줄을 만들지 않는다.
// PLT-틀(요청 4187번, 설계 docs/design/plants.md 2-1·3-2): 종류 '번호'(자동 — 새 노트에 부르는 쪽이 다음 번호를 채움, 고칠 수 있고 같은 번호는 막음)와
//    날짜 칸 '나이 표시'(값 옆에 '· 1년 3개월'). 칸이 없는 폴더의 창에는 [틀로 시작 ▾](식물 등 PROP_TEMPLATES).
// 계산은 note-props-model.mjs 한 곳. 기기 저장 없음.
import {PROP_TYPES, PROP_TYPE_NAMES, PROP_FOLD_AT, PROP_FOLD_SHOW, STATUS_GROUPS, NAME_MAX, UNIT_MAX, TEXT_MAX, effectiveProps, ownProps, removedProps, validateDef,
  addProp, renameProp, setUnit, removeProp, restoreProp, moveProp, placeProp, addOption, renameOption, colorOption, groupOption, removeOption, setValue, parseInput, optionOf,
  PREFIX_MAX, setPrefix, setAge, propAge, seoulToday, PROP_TEMPLATES, templateDef, propsDef, templateProps, checkMyTemplateName, MY_TEMPLATE_MAX, MY_TEMPLATE_NAME_MAX} from './note-props-model.mjs';
import {askText, askConfirm} from './small-notice.js';
import {openBottomSheet, sheetWide} from './bottom-sheet.js';
import {placeAnchored, clearAnchored} from './anchored-popup.js';
import {createDragGhost} from './drag-ghost.js';
import {emptyHtml} from './wait-state.js';
import {markFreshName} from './fresh-name.js'; // 새로 생긴 이름 칸: 기본 이름이 통째로 골라진 채 열림(공용 한 곳)
import {swatchHtml} from './color-swatch.mjs'; // 색 칸은 공용 부품 // 빈 칸 글은 공용 부품 // D1 끄는 동안 따라오는 반투명 칩

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const GROUP_NAMES = {todo:'할 일', doing:'진행', done:'끝'};
const numberText = value => (typeof value === 'number' ? value.toLocaleString('ko-KR', {maximumFractionDigits:10}) : '');

// ① 노트 열기 속성 줄 ------------------------------------------------------------------------------------------
const ageHtml = (prop, value, today) => (prop.type === 'date' && prop.age === true ? `<span class="np-age" data-np-age>${esc(propAge(prop, value, today))}</span>` : '');
function controlHtml(prop, value, today = seoulToday()) {
  const id = esc(prop.id), label = esc(prop.name);
  if (prop.type === 'date') return `<input type="date" class="np-in np-date" data-np-in="${id}" value="${esc(typeof value === 'string' ? value : '')}" aria-label="${label}">${ageHtml(prop, value, today)}`;
  if (prop.type === 'autonum') return `<input type="text" class="np-in np-text np-autonum" data-np-in="${id}" value="${esc(typeof value === 'string' ? value : '')}" maxlength="${TEXT_MAX}" aria-label="${label}" autocomplete="off" spellcheck="false">`;
  if (prop.type === 'check') return `<input type="checkbox" class="np-check" data-np-in="${id}"${value === true ? ' checked' : ''} aria-label="${label}">`;
  if (prop.type === 'number') return `<input type="text" inputmode="decimal" class="np-in np-num" data-np-in="${id}" value="${esc(numberText(value))}" aria-label="${label}" autocomplete="off">${prop.unit ? `<span class="np-unit">${esc(prop.unit)}</span>` : ''}`;
  if (prop.type === 'text') return `<input type="text" class="np-in np-text" data-np-in="${id}" value="${esc(typeof value === 'string' ? value : '')}" maxlength="${TEXT_MAX}" aria-label="${label}" autocomplete="off">`;
  const opt = optionOf(prop, value);
  const options = (prop.options || []).map(o => `<option value="${esc(o.id)}"${o.id === opt?.id ? ' selected' : ''}>${esc(o.name)}</option>`).join('');
  return `<span class="np-pick"><span class="np-tag${opt ? '' : ' is-empty'}"${opt?.color ? ` data-fc="${opt.color}"` : ''} data-np-tag>${esc(opt?.name || '비움')}</span><select class="np-select" data-np-in="${id}" aria-label="${label}"><option value=""${opt ? '' : ' selected'}>비움</option>${options}</select></span>`;
}
// entries: [{prop, value}] (note-props-model noteProps). 빈 배열이면 ''(속성 줄 없음).
export function notePropsHtml(entries, {more = false} = {}) {
  if (!entries.length) return '';
  const fold = entries.length > PROP_FOLD_AT && !more, shown = fold ? entries.slice(0, PROP_FOLD_SHOW) : entries, today = seoulToday();
  const rows = shown.map(({prop, value}) => `<div class="np-row" data-np="${esc(prop.id)}" data-np-type="${prop.type}"><span class="np-name">${esc(prop.name)}</span><span class="np-val">${controlHtml(prop, value, today)}</span></div>`).join('');
  return `${rows}${fold ? `<button type="button" class="row-act np-more" data-np-more>속성 ${entries.length - PROP_FOLD_SHOW}개 더</button>` : ''}`;
}
// 속성 줄 한 덩어리를 그리고 고침을 받는다. 같은 상자에 다시 불러도 듣기는 한 번(on* 칸에 둔다).
// opts: {entries, note, save(props) → Promise(저장 성공이면 끝, 실패면 throw), more, onMore(), taken(prop, value) → 참이면 '이미 있는 번호'(번호 칸만)}
// 저장 중에 다른 칸을 또 고치면(빠른 연속 고침) 버리지 않고 줄 세운다: 앞 저장이 끝나면 그때의 노트(부르는 쪽이 다시 그리며 넘긴 note — 새 판·앞 값 포함)
// 위에 이어서 저장한다. 줄 선 값은 다시 그려도 칸에 그대로 보인다. 상태는 box 한 곳(다시 그려도 같은 box)에 둔다.
// 앞 저장이 실패하면(그사이 바뀜 등) 줄 선 값도 버린다 — 부르는 쪽이 알리고 저장된 값으로 다시 그린다.
export function paintNoteProps(box, {entries, note, save, more = false, onMore = () => {}, taken = () => false}) {
  if (!box) return;
  const html = notePropsHtml(entries, {more});
  box.innerHTML = html; box.hidden = !html;
  const st = box._np || (box._np = {saving: false, queue: new Map(), inflight: new Map()});
  st.note = note; st.save = save; st.entries = entries; st.taken = taken;
  if (!html) { st.queue.clear(); return; }
  const propOf = id => st.entries.find(e => e.prop.id === id)?.prop || null;
  const showTag = (input, prop, value) => {
    if (prop.type !== 'select' && prop.type !== 'status') return; // 꼬리표를 먼저 바꿔 보인다(실패하면 다시 그림)
    const tag = input.closest('.np-pick')?.querySelector('[data-np-tag]'), opt = optionOf(prop, value);
    if (tag) { tag.textContent = opt?.name || '비움'; tag.classList.toggle('is-empty', !opt); if (opt?.color) tag.dataset.fc = String(opt.color); else delete tag.dataset.fc; }
  };
  // 줄 선 값은 다시 그린 칸에도 보이게(저장 전이라 서버 값으로 되돌아가 보이지 않게).
  for (const [id, value] of st.queue) {
    const input = box.querySelector(`[data-np-in="${CSS.escape(id)}"]`), prop = propOf(id); if (!input || !prop) continue;
    if (prop.type === 'check') input.checked = value === true;
    else if (prop.type === 'select' || prop.type === 'status') input.value = value || '';
    else input.value = prop.type === 'number' ? numberText(value) : (value ?? '');
    showTag(input, prop, value);
  }
  const run = async changes => {
    st.saving = true; st.inflight = new Map(changes); box.setAttribute('aria-busy', 'true');
    let ok = false;
    try { let props = st.note.props; for (const [id, value] of changes) props = setValue(props, id, value); await st.save(props); ok = true; }
    catch { st.queue.clear(); /* 부르는 쪽이 알리고 다시 그린다 */ }
    finally { st.saving = false; st.inflight = new Map(); box.removeAttribute('aria-busy'); }
    if (ok && st.queue.size) { const next = [...st.queue]; st.queue.clear(); await run(next); }
  };
  const commit = async input => {
    const prop = propOf(input.dataset.npIn); if (!prop) return;
    let value;
    if (prop.type === 'check') value = input.checked ? true : null;
    else if (prop.type === 'select' || prop.type === 'status') value = input.value || null;
    else { const r = parseInput(prop, input.value); if (!r.ok) { input.setCustomValidity(r.message); input.reportValidity(); return; } input.setCustomValidity(''); value = r.value; }
    if (prop.type === 'autonum' && value !== null && st.taken(prop, value)) { input.setCustomValidity('이미 있는 번호예요.'); input.reportValidity(); return; }
    if (prop.type === 'date' && prop.age === true) { const age = input.parentElement?.querySelector('[data-np-age]'); if (age) age.textContent = propAge(prop, value, seoulToday()); }
    // 비교 기준: 줄 선 값 → 지금 저장 중인 값 → 노트 값(같은 값 change가 두 번 와도 두 번 저장하지 않게).
    const before = st.queue.has(prop.id) ? st.queue.get(prop.id) : st.inflight.has(prop.id) ? st.inflight.get(prop.id) : st.note.props?.[prop.id] ?? null;
    if (before === value || (before === null && value === null)) { if (prop.type === 'number') input.value = numberText(before); return; }
    showTag(input, prop, value);
    if (st.saving) { st.queue.set(prop.id, value); return; }
    await run([[prop.id, value]]);
  };
  box.onchange = event => { const input = event.target.closest?.('[data-np-in]'); if (input) void commit(input); };
  box.onkeydown = event => {
    const input = event.target.closest?.('input.np-in:not([type="date"])'); if (!input || event.isComposing) return;
    if (event.key === 'Enter') { event.preventDefault(); input.blur(); }
    else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); input.value = input.defaultValue; input.setCustomValidity(''); input.blur(); }
  };
  box.onclick = event => { if (event.target.closest?.('[data-np-more]')) onMore(); };
}

// ② 폴더 ⋯ [속성 칸…] 창 -----------------------------------------------------------------------------------
function editorHtml(folder, folders, mine = null) {
  const inherited = effectiveProps(folder.id, folders).filter(p => p.inherited);
  const own = ownProps(folder), gone = removedProps(folder);
  const parentName = id => esc(folders.find(f => f.id === id)?.name || '위 폴더');
  const optRows = p => (p.options || []).map(o => {
    const key = esc(`${p.id}:${o.id}`);
    const group = p.type === 'status' ? `<select class="np-ed-group" data-np-ed-group="${key}" aria-label="${esc(o.name)} 묶음">${STATUS_GROUPS.map(g => `<option value="${g}"${o.group === g ? ' selected' : ''}>${GROUP_NAMES[g]}</option>`).join('')}</select>` : '';
    return `<div class="np-ed-opt" data-np-ed-opt="${key}">${swatchHtml({color:`var(--ds-folder-${o.color || 1}-tag)`, label:`${o.name} 색 바꾸기`, shape:'round', attrs:{'data-np-ed-color':`${p.id}:${o.id}`, title:'색 바꾸기'}})}<input class="np-ed-in" data-np-ed-opt-name="${key}" value="${esc(o.name)}" maxlength="${NAME_MAX}" aria-label="항목 이름" autocomplete="off">${group}<button type="button" class="icon-btn np-ed-x" data-np-ed-opt-remove="${key}" aria-label="${esc(o.name)} 빼기" title="빼기">✕</button></div>`;
  }).join('');
  const extra = p => p.type === 'number' ? `<input class="np-ed-in np-ed-unit" data-np-ed-unit="${esc(p.id)}" value="${esc(p.unit || '')}" maxlength="${UNIT_MAX}" placeholder="단위" aria-label="단위" autocomplete="off">`
    : p.type === 'autonum' ? `<input class="np-ed-in np-ed-unit" data-np-ed-prefix="${esc(p.id)}" value="${esc(p.prefix || '')}" maxlength="${PREFIX_MAX}" placeholder="앞글자" aria-label="번호 앞글자" autocomplete="off" spellcheck="false">`
    : p.type === 'date' ? `<label class="np-ed-age"><input type="checkbox" class="np-check" data-np-ed-age="${esc(p.id)}"${p.age === true ? ' checked' : ''}>나이</label>` : '';
  const ownRows = own.map(p => `<div class="np-ed-row" data-np-ed-row="${esc(p.id)}"><div class="np-ed-line"><span class="np-ed-grip" data-np-ed-grip="${esc(p.id)}" title="끌어서 차례 바꾸기 (Alt+↑↓)" aria-hidden="true">⠿</span><input class="np-ed-in np-ed-name" data-np-ed-name="${esc(p.id)}" value="${esc(p.name)}" maxlength="${NAME_MAX}" aria-label="속성 이름 (Alt+↑↓로 차례)" autocomplete="off"><span class="np-ed-type">${PROP_TYPE_NAMES[p.type]}</span>${extra(p)}<button type="button" class="icon-btn np-ed-x" data-np-ed-remove="${esc(p.id)}" aria-label="${esc(p.name)} 삭제" title="삭제">✕</button></div>${p.type === 'select' || p.type === 'status' ? `<div class="np-ed-opts">${optRows(p)}<button type="button" class="row-act" data-np-ed-opt-add="${esc(p.id)}">+ 항목</button></div>` : ''}</div>`).join('');
  const inhRows = inherited.map(p => `<div class="np-ed-row is-inherited" data-np-ed-inherited="${esc(p.id)}"><div class="np-ed-line"><span class="np-ed-name-text">${esc(p.name)}</span><span class="np-ed-type">${PROP_TYPE_NAMES[p.type]} · ${parentName(p.from)}에서</span></div></div>`).join('');
  const tplOptions = PROP_TEMPLATES.map(t => `<option value="${esc(t.key)}">${esc(t.name)}</option>`).join('');
  const builtIn = mine?.length ? `<optgroup label="미리 넣은 틀">${tplOptions}</optgroup>` : tplOptions;
  const myRows = (mine || []).map(t => `<div class="np-ed-opt np-ed-my" data-np-ed-my="${esc(t.id)}"><input class="np-ed-in" data-np-ed-my-name="${esc(t.id)}" value="${esc(t.name)}" maxlength="${MY_TEMPLATE_NAME_MAX}" aria-label="내 틀 이름" autocomplete="off"><span class="np-ed-type">칸 ${t.props.length}</span><button type="button" class="icon-btn np-ed-x" data-np-ed-my-remove="${esc(t.id)}" aria-label="${esc(t.name)} 틀 삭제" title="삭제">✕</button></div>`).join('');
  const goneRows = gone.map(p => `<div class="np-ed-row is-gone"><div class="np-ed-line"><span class="np-ed-name-text">${esc(p.name)}</span><span class="np-ed-type">${PROP_TYPE_NAMES[p.type]}</span><button type="button" class="row-act" data-np-ed-restore="${esc(p.id)}">되살리기</button></div></div>`).join('');
  const head = `<div class="np-ed-head bottom-sheet-head"><span class="np-ed-title">속성 칸 · ${esc(folder.name)}</span><span class="head-btns"><button type="button" class="primary" data-np-ed-done>완료</button></span></div>`;
  return `<div class="np-ed" data-np-ed>${head}${inhRows}<div class="np-ed-list" data-np-ed-list>${ownRows}</div>${!own.length && !inherited.length ? emptyHtml('속성 칸 없음') : ''}<div class="np-ed-add" role="group" aria-label="속성 더하기"><span class="np-ed-add-label">+ 속성</span>${PROP_TYPES.map(t => `<button type="button" class="ds-chip" data-np-ed-add="${t}">${PROP_TYPE_NAMES[t]}</button>`).join('')}</div>${own.length ? '' : `<select class="np-ed-tpl" data-np-ed-tpl aria-label="틀로 시작"><option value="" selected>틀로 시작</option>${builtIn}${mine?.length ? `<optgroup label="내 틀">${mine.map(t => `<option value="my:${esc(t.id)}">${esc(t.name)}</option>`).join('')}</optgroup>` : ''}</select>`}${mine && own.length ? '<button type="button" class="row-act np-ed-tpl-save" data-np-ed-tpl-save>내 틀로 저장</button>' : ''}${gone.length ? `<details class="np-ed-gone"><summary>삭제한 칸 ${gone.length}</summary>${goneRows}</details>` : ''}${mine?.length ? `<details class="np-ed-mine" data-np-ed-mine><summary>내 틀 ${mine.length}</summary>${myRows}</details>` : ''}</div>`;
}
// 줄을 지운 뒤 초점 자리: 다음 줄 → 없으면 이전 줄 → 없으면 '더하기' 단추(칸은 [+ 속성] 첫 칩, 항목은 그 칸 [+ 항목]).
const neighbor = (ids, id) => { const i = ids.indexOf(id); return i < 0 ? null : (ids[i + 1] ?? ids[i - 1] ?? null); };
const firstSpot = box => box.querySelector('[data-np-ed-name]') || box.querySelector('[data-np-ed-add]');
let editor = null;
export const propsEditorOpen = () => !!editor;
export function closePropsEditor() { editor?.close(); }
const SAVED_MS = 1500;
const rowSel = id => `[data-np-ed-row="${id}"]`, optSel = (id, oid) => `[data-np-ed-opt="${id}:${oid}"]`;
// folder: 지금 폴더 줄(props_def 포함), folders(): 지금 폴더 목록(물려받는 칸 계산), save(def) → Promise(저장한 칸 세트),
// onError(message): 줄에 붙일 수 없는 실패만(그 줄이 없을 때), onNotice(message, {undo}?): 줄이 사라지는 고침(칸 삭제·내 틀 삭제) 알림 한 줄.
// templates(없으면 내 틀 없음): {rows:[{id, name, props}], add({name, props}), replace(id, props), rename(id, name), remove(id)} — 답은 note-prop-templates-data.js 모양.
export function openPropsEditor({folder, folders, trigger = null, save, onError = () => {}, onNotice = () => {}, templates = null}) {
  closePropsEditor();
  let def = Array.isArray(folder.props_def) ? folder.props_def : [], busy = false, focusKey = null;
  // 줄 표시 하나(mark): {sel, ok, message}. 다시 그려도 남게 여기 두고 paint가 붙인다. fresh: 기본 이름이 든 새 칸(처음 글을 칠 때까지).
  let mark = null, markTimer = 0, failSeq = 0, doneFrom = null, last = Promise.resolve(true);
  const fresh = new Set();
  let mine = templates ? [...(templates.rows || [])] : null, mineOpen = false;
  const mySel = id => `[data-np-ed-my="${id}"]`;
  const sortMine = () => { mine.sort((a, b) => a.name.localeCompare(b.name, 'ko')); };
  const say = text => { const el = state.panel?.querySelector('[data-np-ed-live]'); if (el) el.textContent = text; };
  const setMark = next => {
    clearTimeout(markTimer); mark = next;
    if (next?.ok) markTimer = setTimeout(() => { if (mark === next) { mark = null; body()?.querySelector('.np-ed-saved')?.remove(); } }, SAVED_MS);
  };
  const failAt = (sel, message) => { failSeq += 1; if (sel) setMark({sel, ok:false, message}); else { setMark(null); onError(message); } say(message); };
  const showMark = box => {
    if (!mark) return;
    const row = box.querySelector(mark.sel);
    if (!row) { const m = mark; setMark(null); if (!m.ok) onError(m.message); return; } // 붙일 줄이 없으면(더하기 실패 등) 알림으로
    const line = row.matches('[data-np-ed-row]') ? row.querySelector('.np-ed-line') : row;
    const tag = document.createElement('span'); tag.className = 'np-ed-saved' + (mark.ok ? '' : ' is-bad'); tag.setAttribute('aria-hidden', 'true');
    tag.textContent = mark.ok ? '저장됨 ✓' : '저장 못 함'; line.append(tag);
    if (mark.ok) return;
    row.classList.add('is-failed');
    const why = document.createElement('p'); why.className = 'np-ed-why'; why.textContent = mark.message; row.append(why);
    row.scrollIntoView?.({block:'nearest'});
  };
  const current = () => ({...folder, props_def:def});
  const state = {panel:null, close:() => {}};
  const body = () => state.panel?.querySelector('[data-np-ed-body]') || state.panel;
  const paint = () => {
    const box = body(); if (!box) return;
    const open = !!box.querySelector('.np-ed-gone[open]'), had = box.contains(document.activeElement);
    if (box.querySelector('[data-np-ed-mine]')) mineOpen = !!box.querySelector('[data-np-ed-mine][open]') || mineOpen;
    box.innerHTML = editorHtml(current(), folders(), mine);
    if (open) box.querySelector('.np-ed-gone')?.setAttribute('open', '');
    if (mineOpen) box.querySelector('[data-np-ed-mine]')?.setAttribute('open', '');
    for (const sel of [...fresh]) { const input = box.querySelector(sel); if (input) markFreshName(input); else fresh.delete(sel); }
    showMark(box);
    // 다시 그리면 눌렀던 단추·칸이 사라진다. 정한 자리(focusKey)가 없거나 그 자리가 없어졌어도 초점은 창 안에 남긴다 —
    // 떠 있는 창(PC)은 dialog.show()라 Esc를 창 안 초점으로만 받는다(초점이 문서 바탕으로 빠지면 Esc로 안 닫혔다).
    const target = (focusKey && box.querySelector(focusKey)) || (had ? firstSpot(box) : null);
    focusKey = null;
    if (target && !box.contains(document.activeElement)) target.focus({preventScroll:false});
  };
  // where: 표시를 붙일 줄(칸 줄·항목 줄 선택자, 없으면 표시 없음). opts.fresh: 새로 생긴 이름 칸, opts.notice: 줄이 사라지는 고침의 알림 글.
  function apply(next, focus = null, where = null, opts = {}) {
    if (busy) return Promise.resolve(false);
    const run = (async () => {
      try { validateDef(next); } catch (error) { failAt(where, error.message); paint(); return false; }
      busy = true; body()?.setAttribute('aria-busy', 'true');
      try {
        const saved = await save(next); def = Array.isArray(saved) ? saved : next; focusKey = focus;
        if (opts.fresh) fresh.add(opts.fresh);
        setMark(where ? {sel:where, ok:true} : null); say(opts.notice || '저장했어요');
        if (opts.notice) onNotice(opts.notice);
        return true;
      } catch (error) { const m = String(error?.message || ''); failAt(where, /[가-힣]/.test(m) ? m : '속성 칸을 저장하지 못했어요.'); return false; } // 서버 코드 글자는 그대로 보이지 않는다
      finally { busy = false; body()?.removeAttribute('aria-busy'); paint(); }
    })();
    last = run; return run;
  }
  const step = (fn, where = null) => { try { return fn(); } catch (error) { failAt(where, error.message); paint(); return null; } };
  // 내 틀 일(칸 세트를 바꾸지 않는 서버 저장): 표시는 내 틀 줄에. fn은 실패하면 알림 글을 throw한다.
  function side(where, fn) {
    if (busy) return Promise.resolve(false);
    const run = (async () => {
      busy = true; body()?.setAttribute('aria-busy', 'true');
      try { const sel = await fn(); setMark(sel || where ? {sel:sel || where, ok:true} : null); say('저장했어요'); return true; }
      catch (error) { const m = String(error?.message || ''); failAt(where, /[가-힣]/.test(m) ? m : '내 틀을 저장하지 못했어요.'); return false; }
      finally { busy = false; body()?.removeAttribute('aria-busy'); paint(); }
    })();
    last = run; return run;
  }
  const must = result => { if (!result?.ok) throw new Error(result?.message || ''); return result; };
  // [내 틀로 저장]: 이름을 묻고(기본값 = 폴더 이름) 지금 칸 세트의 모양을 복사해 저장한다. 같은 이름이 있으면 한 번 묻고 그 틀을 바꾼다.
  async function saveAsMine(button) {
    const props = templateProps(def);
    if (!props.length || busy) return;
    const typed = await askText(button, {text:'내 틀 이름', value:[...String(folder.name || '')].slice(0, MY_TEMPLATE_NAME_MAX).join('').trim(), ok:'저장', max:MY_TEMPLATE_NAME_MAX, placeholder:'예: 가상 산행'});
    if (typed == null || !state.panel?.isConnected) return;
    const name = String(typed).trim(), bad = checkMyTemplateName(name);
    if (bad) { failAt(null, bad); return; }
    const same = mine.find(t => t.name === name);
    if (same && !(await askConfirm(button, {text:`'${name}' 틀이 이미 있어요. 지금 칸으로 바꿀까요?`, ok:'바꾸기'}))) return;
    if (!same && mine.length >= MY_TEMPLATE_MAX) { failAt(null, `내 틀은 ${MY_TEMPLATE_MAX}개까지예요. 쓰지 않는 틀을 삭제해 주세요.`); return; }
    void side(null, async () => {
      if (same) { same.props = must(await templates.replace(same.id, props)).props; mineOpen = true; return mySel(same.id); }
      const got = await templates.add({name, props});
      if (got?.conflict) throw new Error('같은 이름의 틀이 있어요. 다른 이름으로 저장해 주세요.');
      mine.push(must(got).row); sortMine(); mineOpen = true; return mySel(got.row.id);
    });
  }
  function removeMine(id) {
    const row = mine.find(t => t.id === id); if (!row) return;
    void side(mySel(id), async () => {
      must(await templates.remove(id));
      mine = mine.filter(t => t.id !== id); focusKey = '[data-np-ed-my-name], [data-np-ed-tpl-save], [data-np-ed-add]';
      // 되돌리기: 같은 이름·같은 칸으로 다시 넣는다(창이 아직 열려 있으면 목록에도).
      onNotice('내 틀을 삭제했어요', {undo: async () => {
        const back = await templates.add({name:row.name, props:row.props}); if (!back?.ok) return false;
        if (editor === state) { mine.push(back.row); sortMine(); paint(); }
        return true;
      }});
      return null;
    });
  }
  function renameMine(el) {
    const id = el.dataset.npEdMyName, row = mine.find(t => t.id === id); if (!row) return;
    const name = String(el.value).trim();
    if (name === row.name) { el.value = row.name; return; }
    const bad = checkMyTemplateName(name);
    if (bad) { failAt(mySel(id), bad); paint(); return; }
    void side(mySel(id), async () => { must(await templates.rename(id, name)); row.name = name; sortMine(); return mySel(id); });
  }
  // [완료]: 고치던 칸에 친 글이 있으면 그 값부터 저장하고(칸을 떠나며 저장) 닫는다. 그 저장이 실패하면 닫지 않는다(그 줄에 빨간 표시가 보이게).
  const done = async () => {
    const from = doneFrom ?? failSeq; doneFrom = null;
    const active = document.activeElement;
    if (active && state.panel?.contains(active) && active.matches('input,select')) active.blur();
    await last;
    if (failSeq === from) state.close();
  };
  const onClick = button => {
    const d = button.dataset;
    if ('npEdDone' in d) { void done(); return; }
    if ('npEdTplSave' in d) { if (mine) void saveAsMine(button); return; }
    if (d.npEdMyRemove) { if (mine) removeMine(d.npEdMyRemove); return; }
    if (d.npEdAdd) { const r = step(() => addProp(def, d.npEdAdd)); if (r) { const name = `[data-np-ed-name="${r.prop.id}"]`; void apply(r.def, name, rowSel(r.prop.id), {fresh:name}); } return; }
    if (d.npEdRemove) {
      const next = neighbor(ownProps(current()).map(p => p.id), d.npEdRemove);
      void apply(removeProp(def, d.npEdRemove), next ? `[data-np-ed-name="${next}"]` : '[data-np-ed-add]', null, {notice:'칸을 삭제했어요'}); return;
    }
    if (d.npEdRestore) { const next = step(() => restoreProp(def, d.npEdRestore)); if (next) void apply(next, `[data-np-ed-name="${d.npEdRestore}"]`, rowSel(d.npEdRestore)); return; }
    if (d.npEdOptAdd) { const p = def.find(x => x.id === d.npEdOptAdd); const next = step(() => addOption(def, d.npEdOptAdd, `항목 ${(p?.options?.length || 0) + 1}`), rowSel(d.npEdOptAdd)); if (next) { const o = next.find(x => x.id === d.npEdOptAdd).options.at(-1), name = `[data-np-ed-opt-name="${d.npEdOptAdd}:${o.id}"]`; void apply(next, name, optSel(d.npEdOptAdd, o.id), {fresh:name}); } return; }
    if (d.npEdColor) { const [id, oid] = d.npEdColor.split(':'); void apply(colorOption(def, id, oid), null, optSel(id, oid)); return; }
    if (d.npEdOptRemove) {
      const [id, oid] = d.npEdOptRemove.split(':'), next = neighbor((def.find(p => p.id === id)?.options || []).map(o => o.id), oid);
      void apply(removeOption(def, id, oid), next ? `[data-np-ed-opt-name="${id}:${next}"]` : `[data-np-ed-opt-add="${id}"]`, rowSel(id));
    }
  };
  const onChange = el => {
    const d = el.dataset;
    if (d.npEdName) { const at = rowSel(d.npEdName), next = step(() => renameProp(def, d.npEdName, el.value), at); if (next) void apply(next, null, at); return; }
    if (d.npEdUnit) { const at = rowSel(d.npEdUnit), next = step(() => setUnit(def, d.npEdUnit, el.value), at); if (next) void apply(next, null, at); return; }
    if (d.npEdPrefix) { const at = rowSel(d.npEdPrefix), next = step(() => setPrefix(def, d.npEdPrefix, el.value), at); if (next) void apply(next, null, at); return; }
    if (d.npEdAge) { void apply(setAge(def, d.npEdAge, el.checked), `[data-np-ed-age="${d.npEdAge}"]`, rowSel(d.npEdAge)); return; }
    if (d.npEdMyName) { if (mine) renameMine(el); return; }
    if ('npEdTpl' in d) {
      const key = el.value; el.value = ''; if (!key) return;
      // 내 틀(my:id)은 저장해 둔 칸 모양을 복사해 새 칸 id로 넣는다(틀과 이어지지 않음). 미리 넣은 틀은 전과 같다.
      const my = key.startsWith('my:') ? mine?.find(t => 'my:' + t.id === key) : null;
      const next = step(() => { if (key.startsWith('my:')) { if (!my) throw new Error('틀을 찾지 못했어요.'); return propsDef(def, my.props); } return templateDef(def, key); });
      if (next) void apply(next, '[data-np-ed-name]'); return;
    }
    if (d.npEdOptName) { const [id, oid] = d.npEdOptName.split(':'), at = optSel(id, oid); const next = step(() => renameOption(def, id, oid, el.value), at); if (next) void apply(next, null, at); return; }
    if (d.npEdGroup) { const [id, oid] = d.npEdGroup.split(':'); void apply(groupOption(def, id, oid, el.value), null, optSel(id, oid)); }
  };
  const onKey = event => {
    const el = event.target; if (drag) return;
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown') && el.dataset?.npEdName) { // 차례: Alt+↑↓(UI-순서는끌기로)
      event.preventDefault(); const id = el.dataset.npEdName;
      void apply(moveProp(def, id, event.key === 'ArrowUp' ? -1 : 1), `[data-np-ed-name="${id}"]`, rowSel(id)); return;
    }
    if (event.key === 'Enter' && el.matches?.('input.np-ed-in') && !event.isComposing) { event.preventDefault(); el.blur(); }
  };
  // 끌어 차례 바꾸기: ⠿ 손잡이를 잡고 다른 칸 줄 위·아래 절반에 놓는다(마우스·손가락 같음). 끄는 동안 칸 이름 칩이 따라오고(D1),
  // 놓을 자리는 줄 위·아래 선(D2), Esc = 취소(D4).
  let drag = null; const ghost = createDragGhost();
  const rowAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('[data-np-ed-row]') || null;
  const onDown = event => {
    const grip = event.target.closest?.('[data-np-ed-grip]'); if (!grip || busy) return;
    event.preventDefault(); grip.setPointerCapture?.(event.pointerId);
    drag = {id:grip.dataset.npEdGrip, pointer:event.pointerId, target:null, where:'before'};
    grip.closest('[data-np-ed-row]')?.classList.add('is-dragging');
    ghost.show(def.find(p => p.id === drag.id)?.name || '', event.clientX, event.clientY);
    document.addEventListener('keydown', escDrag, true); // 초점이 어디 있든 끄는 동안 Esc = 취소(창은 닫지 않음)
  };
  const clearMarks = () => body()?.querySelectorAll('.np-drop-before,.np-drop-after').forEach(el => el.classList.remove('np-drop-before', 'np-drop-after'));
  const onMove = event => {
    if (!drag || event.pointerId !== drag.pointer) return;
    ghost.move(event.clientX, event.clientY);
    const row = rowAt(event.clientX, event.clientY); clearMarks();
    if (!row || row.dataset.npEdRow === drag.id) { drag.target = null; return; }
    const r = row.getBoundingClientRect(); drag.where = event.clientY < r.top + r.height / 2 ? 'before' : 'after'; drag.target = row.dataset.npEdRow;
    row.classList.add(drag.where === 'before' ? 'np-drop-before' : 'np-drop-after');
  };
  const escDrag = e => { if (drag && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); endDrag(); } };
  const endDrag = () => { document.removeEventListener('keydown', escDrag, true); drag = null; ghost.hide(); clearMarks(); body()?.querySelector('.is-dragging')?.classList.remove('is-dragging'); };
  const onUp = event => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const {id, target, where} = drag; endDrag();
    if (target) void apply(placeProp(def, id, target, where), null, rowSel(id));
  };
  const listen = panel => {
    panel.addEventListener('change', e => { const el = e.target.closest?.('[data-np-ed-name],[data-np-ed-unit],[data-np-ed-prefix],[data-np-ed-age],[data-np-ed-tpl],[data-np-ed-opt-name],[data-np-ed-group],[data-np-ed-my-name]'); if (el) onChange(el); });
    panel.addEventListener('keydown', onKey);
    // 새 칸에 글을 치기 시작하면 '기본 이름 칸' 목록에서 뺀다(다시 그려도 보통 칸). [완료]를 누르기 시작한 때의 실패 수를 적어 둔다(누름이 칸을 떠나게 해 저장이 먼저 시작된다).
    panel.addEventListener('input', e => { for (const sel of [...fresh]) if (e.target.matches?.(sel)) fresh.delete(sel); });
    panel.addEventListener('pointerdown', e => { if (e.target.closest?.('[data-np-ed-done]')) doneFrom = failSeq; }, true);
    panel.addEventListener('pointerdown', onDown); panel.addEventListener('pointermove', onMove);
    panel.addEventListener('pointerup', onUp); panel.addEventListener('pointercancel', endDrag);
  };
  const label = `${folder.name} 속성 칸`;
  if (!sheetWide()) {
    const sheet = openBottomSheet({id:'notePropsSheet', className:'np-sheet', label, html:'<div data-np-ed-body></div><span class="a11y-only" role="status" data-np-ed-live></span>', trigger, onClick:b => onClick(b), onClose:() => { clearTimeout(markTimer); ghost.hide(); if (editor === state) editor = null; }});
    state.panel = sheet.panel; state.close = () => sheet.close(); listen(sheet.panel);
  } else {
    // PC: 폴더 줄 옆 작은 떠 있는 창(폭 360). 바깥 누르기·Esc = 닫기(저장은 이미 됨).
    const panel = document.createElement('dialog');
    panel.id = 'notePropsPanel'; panel.className = 'np-panel'; panel.setAttribute('aria-label', label);
    panel.innerHTML = '<div data-np-ed-body></div><span class="a11y-only" role="status" data-np-ed-live></span>';
    document.body.append(panel); panel.show();
    const outside = e => { if (!panel.contains(e.target) && !e.target.closest?.('#kptuNotice,.kptu-notice')) state.close(); };
    state.panel = panel;
    state.close = () => { clearTimeout(markTimer); ghost.hide(); document.removeEventListener('pointerdown', outside, true); clearAnchored(panel); panel.remove(); if (editor === state) editor = null; if (trigger?.isConnected) trigger.focus({preventScroll:true}); };
    panel.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.isComposing && !e.target.matches?.('select')) { e.preventDefault(); e.stopPropagation(); state.close(); } });
    panel.addEventListener('click', e => { const b = e.target.closest?.('button'); if (b) onClick(b); });
    listen(panel);
    document.addEventListener('pointerdown', outside, true); // 여는 누름(메뉴 줄 click)은 이미 끝났다
    if (trigger) placeAnchored(panel, trigger, {maxWidth:360, maxHeight:window.innerHeight});
  }
  editor = state;
  paint();
  (body()?.querySelector('[data-np-ed-name]') || body()?.querySelector('[data-np-ed-add]'))?.focus({preventScroll:true});
  return state;
}
