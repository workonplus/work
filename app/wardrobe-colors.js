// 옷장의 색 칸과 [색 이름 바꾸기] 창(요청 5215번, 설계 docs/design/wardrobe-looks.md 4절). 옷 한 벌·[＋ 새 옷]·입은 옷 맞추기의 새 옷이 같은 부품을 쓴다.
// 화면 상태와 저장은 부르는 화면이 주인이다. 계산은 wardrobe-color-model.mjs, 서버 길은 life-wardrobe-data.js saveColors. 기기 저장 없음.
import {COLOR_MAX, cleanColor} from './wardrobe-color-model.mjs';
import {colorCss} from './note-wardrobe-model.mjs';
import {openBottomSheet} from './bottom-sheet.js';
import {esc} from './list-edit.mjs';

const dot = name => { const css = colorCss(name); return css ? `<span class="ui-color-dot" style="background:${esc(css)}" aria-hidden="true"></span>` : ''; };
const same = (a, b) => cleanColor(a).replace(/\s/g, '').toLowerCase() === cleanColor(b).replace(/\s/g, '').toLowerCase();

// 색 한 칸: 글을 바로 쓰는 칸 + 있는 색 고르기. {names() 지금 목록, value 처음 값, pick(이름 또는 '') 정했을 때, always(목록을 늘 편다), tidy(누른 단추) [색 이름 바꾸기]}.
// 돌려줌 {line(글 칸), list(고르기 — 줄 아래에 둔다), input, value(), set(이름)}. 목록은 칸을 누르면 펴지고, 고르거나 다른 곳을 누르면 접힌다(그 누름이 끝난 뒤 접어, 누르려던 것이 밀리지 않는다).
export function colorField({names, value = '', pick = () => {}, always = false, tidy = null}) {
  const line = document.createElement('span'), list = document.createElement('div'); let now = value, open = always;
  line.className = 'lw-color'; line.innerHTML = `<span data-lw-hue-dot></span><input type="text" maxlength="${COLOR_MAX}" placeholder="비어 있음" aria-label="색" autocomplete="off" enterkeyhint="done">`;
  list.className = 'lw-chips lp-wrap lw-color-list'; list.setAttribute('role', 'group'); list.setAttribute('aria-label', '색 선택');
  const input = line.querySelector('input'), mark = line.firstChild;
  const paint = () => {
    mark.innerHTML = dot(input.value); list.hidden = !open; if (!open) return;
    const html = names().map(n => `<button type="button" class="ds-chip" data-lw-hue="${esc(n)}" aria-pressed="${same(n, now)}">${dot(n)}${esc(n)}</button>`).join('') + (tidy ? '<button type="button" class="row-act" data-lw-hue-tidy>색 이름 바꾸기</button>' : '');
    if (list.lwHtml !== html) { const at = list.contains(document.activeElement) ? document.activeElement.dataset.lwHue : null; list.innerHTML = html; list.lwHtml = html; if (at) list.querySelector(`[data-lw-hue="${CSS.escape(at)}"]`)?.focus({preventScroll: true}); }
  };
  const away = e => { if (!line.isConnected) { shut(); return; } if (!line.contains(e.target) && !list.contains(e.target)) setTimeout(shut, 0); };
  const shut = () => { if (always || !open) return; open = false; document.removeEventListener('click', away, true); paint(); };
  const show = () => { if (open) return; open = true; document.addEventListener('click', away, true); paint(); };
  const set = name => { now = name || ''; if (input.value !== now) input.value = now; paint(); };
  // 쓴 이름이 목록에 있으면 그 이름으로 맞춘다. 같은 값이면 아무 일도 없다.
  const choose = raw => { const typed = cleanColor(raw), name = names().find(n => same(n, typed)) || typed, was = now; set(name); if (name !== was) pick(name); };
  input.value = now;
  input.addEventListener('focus', show); input.addEventListener('click', show);
  input.addEventListener('input', () => { mark.innerHTML = dot(input.value); });
  input.addEventListener('change', e => { e.stopPropagation(); choose(input.value); });
  input.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); choose(input.value); shut(); }
    else if (e.key === 'Escape' && (open && !always || input.value !== now)) { e.preventDefault(); e.stopPropagation(); set(now); shut(); }
  });
  list.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); }); // 쓰던 글이 누른 색보다 먼저 새 색으로 저장되지 않게 초점을 그대로 둔다
  list.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; e.stopPropagation();
    if ('lwHueTidy' in b.dataset) { input.value = now; tidy(b); return; }
    const name = b.dataset.lwHue; input.value = name; choose(same(name, now) && always ? '' : name); shut(); // 늘 펴 둔 목록은 고른 것을 다시 누르면 비운다
  });
  paint();
  return {line, list, input, value: () => cleanColor(input.value), set, paint};
}

// [색 이름 바꾸기] 창. rows() = [{id, name, n(그 색인 옷 수)}]. save = {add(이름), rename(id, 이름), remove(id, 옮길 색 id 또는 null)} — 모두 Promise, 사람 말 오류는 error.plain.
export function openColorNames({rows, save, trigger = null}) {
  const F = {busy: false, ask: null};
  const html = '<div class="lw-form lw-colors"><div class="bottom-sheet-head lw-form-head"><b>색 이름</b><button type="button" class="icon-btn" data-ln-close aria-label="닫기">✕</button></div>'
    + `<form class="lw-field" data-ln-add><input type="text" maxlength="${COLOR_MAX}" placeholder="새 색" aria-label="새 색" autocomplete="off" enterkeyhint="done"><button type="submit" class="row-act">더하기</button></form><p class="lw-form-say" data-ln-say role="alert"></p><div data-ln-rows></div></div>`;
  const sheet = openBottomSheet({id: 'lifeColorSheet', className: 'lw-sheet', label: '색 이름', html, trigger, dirty: () => !!add.querySelector('input').value.trim(), host: document.querySelector('#appView') || document.body, onClick: b => tap(b)});
  const q = s => sheet.panel.querySelector(s), box = q('[data-ln-rows]'), add = q('[data-ln-add]'), say = t => { q('[data-ln-say]').textContent = t; };
  function paint() {
    const list = rows(), held = box.contains(document.activeElement) ? document.activeElement.dataset : null, sel = held?.lnName ? `[data-ln-name="${held.lnName}"]` : '';
    box.innerHTML = list.map(r => `<div class="lw-field" data-ln-row="${esc(r.id)}">${dot(r.name)}<input type="text" data-ln-name="${esc(r.id)}" maxlength="${COLOR_MAX}" value="${esc(r.name)}" aria-label="${esc(r.name)} 이름" autocomplete="off" enterkeyhint="done">${r.n ? `<span class="lw-color-n">${r.n}벌</span>` : ''}<button type="button" class="row-act" data-ln-del="${esc(r.id)}" aria-label="${esc(r.name)} 삭제">삭제</button></div>`
      + (F.ask === r.id ? `<div class="lw-field lw-color-move"><span>${r.n}벌을 옮길 색</span><select data-ln-to aria-label="옮길 색"><option value="">선택</option>${list.filter(x => x.id !== r.id).map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select><button type="button" class="row-act" data-ln-move="${esc(r.id)}" disabled>옮기고 삭제</button></div>` : '')).join('');
    if (sel) box.querySelector(sel)?.focus({preventScroll: true});
  }
  async function run(job) {
    if (F.busy) return false; F.busy = true; say('');
    try { await job(); return true; } catch (error) { say(error?.plain ? error.message : '저장하지 못했어요. 다시 해 주세요.'); return false; } finally { F.busy = false; if (sheet.panel.isConnected) paint(); }
  }
  function tap(b) {
    if ('lnClose' in b.dataset) { void sheet.leave(); return; }
    const id = b.dataset.lnDel || b.dataset.lnMove; if (!id || F.busy) return;
    if (b.dataset.lnMove) { const to = box.querySelector('[data-ln-to]').value; if (to) void run(async () => { await save.remove(id, to); F.ask = null; }); return; }
    if (rows().find(r => r.id === id)?.n) { F.ask = F.ask === id ? null : id; paint(); box.querySelector('[data-ln-to]')?.focus({preventScroll: true}); return; }
    void run(() => save.remove(id, null));
  }
  box.addEventListener('change', e => {
    const t = e.target; if (t.matches('[data-ln-to]')) { box.querySelector('[data-ln-move]').disabled = !t.value; return; }
    if (t.dataset.lnName) { const id = t.dataset.lnName, name = t.value; void run(() => save.rename(id, name)); }
  });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.target.dataset.lnName) { e.preventDefault(); e.target.blur(); } });
  add.addEventListener('submit', e => { e.preventDefault(); const input = add.querySelector('input'), name = cleanColor(input.value); if (!name) return; void run(() => save.add(name)).then(ok => { if (ok) { input.value = ''; input.focus({preventScroll: true}); } }); });
  paint();
  return {paint};
}
