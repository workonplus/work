// 생활의 '지난 것'으로 보내는 판과 칸 값 한꺼번에 바꾸기(지난 식물 요청 4187번 · 지난 옷 요청 4851번이 같이 씀).
// 화면 상태와 그리기는 부르는 화면(life-plants.js·life-wardrobe.js)이 주인이다. 계산은 life-past-model.mjs, 칸 갖추기는 life-past-data.js. 기기 저장 없음.
import {REASON_MAX, reasonName, sentInput} from './life-past-model.mjs';
import {TEXT_MAX, setValue} from './note-props-model.mjs';
import {parsePrice, priceText} from './note-wardrobe-model.mjs';
import {saveNoteProps, readNoteDoc} from './basket-data.js';
import {ownerScope} from './diary-data.js';
import {openBottomSheet} from './bottom-sheet.js';
import {notify} from './small-notice.js';
import {esc} from './list-edit.mjs';

// 사유(칩 하나 또는 직접 쓰기)·보낸 날·(판 값)·한마디를 한 판에서. [이름 바꾸기]는 그 자리에서 칩을 글 칸으로 바꾼다(사람마다 서버에 저장되는 '보낸 사유' 칸의 항목 이름).
// {title, saveLabel, names(사유 이름들), now: {reason, day, memo, price}, today, price(판 값 칸이 있나), dayNeeded, trigger, rt,
//  rename(pairs, same) → 새 사유 이름들, save(input, same) → 바꿀 칸 값, done(칸 값)}. same() = 아직 같은 사람인가. rename·save가 빈 값이면 아무 일도 하지 않는다.
export function openPastSheet({title, saveLabel, names, now = {}, today, price = false, dayNeeded = true, trigger = null, rt, rename, save, done}) {
  const F = {names, on: now.reason || '', edit: false, busy: false}, field = (label, inner, attr = '') => `<label class="lw-field"${attr}><span class="lw-label">${label}</span>${inner}</label>`;
  const html = `<form class="lw-form" data-lt-form novalidate><div class="bottom-sheet-head lw-form-head"><b>${esc(title)}</b><button type="button" class="icon-btn" data-lt-close aria-label="닫기">✕</button><button type="submit" class="primary" data-lt-save>${esc(saveLabel)}</button></div>`
    + '<div class="lp-pickbar"><span class="lw-label">사유</span><button type="button" class="row-act" data-lt-edit aria-pressed="false">이름 바꾸기</button></div><div class="lp-reasons" data-lt-reasons role="group" aria-label="사유"></div>'
    + field('직접 쓰기', `<input type="text" data-lt-own maxlength="${REASON_MAX}" placeholder="새 사유" autocomplete="off" enterkeyhint="done">`, ' data-lt-own-row')
    + field('날짜', `<input type="date" data-lt-day value="${esc(now.day || '')}" max="${today}" aria-label="보낸 날">`)
    + (price ? field('판 값', `<input type="text" inputmode="numeric" data-lt-price value="${esc(priceText(now.price))}" placeholder="비어 있음" aria-label="판 값(원)" autocomplete="off" enterkeyhint="done">`) : '')
    + `${field('한마디', `<input type="text" data-lt-memo maxlength="${TEXT_MAX}" value="${esc(now.memo || '')}" placeholder="비어 있음" autocomplete="off" enterkeyhint="done">`)}<p class="lw-form-say" data-lt-say role="alert"></p></form>`;
  const sheet = openBottomSheet({id: 'lifePastSheet', className: 'lw-sheet', label: title, html, trigger, dirty: () => look() !== start || F.edit && [...box.querySelectorAll('[data-lt-name]')].some((i, n) => i.value !== F.names[n]), host: document.querySelector('#appView') || document.body, onClick: b => click(b)});
  const q = s => sheet.panel.querySelector(s), box = q('[data-lt-reasons]'), own = q('[data-lt-own]'), say = t => { q('[data-lt-say]').textContent = t; };
  if (F.on && !F.names.includes(F.on)) { own.value = [...F.on].slice(0, REASON_MAX).join(''); F.on = ''; }
  // 쓴 것 = 고른 사유(이름을 고쳐 저장해도 같은 자리)·직접 쓰기·날짜·판 값·한마디. [이름 바꾸기]를 눌러 칸만 편 것은 쓴 것이 아니다.
  const look = () => JSON.stringify([F.names.indexOf(F.on), ...['own', 'day', 'price', 'memo'].map(k => q(`[data-lt-${k}]`)?.value)]), start = look();
  const ready = () => { q('[data-lt-save]').disabled = F.busy || F.edit || !(F.on || own.value.trim()); };
  const paint = () => {
    box.classList.toggle('is-edit', F.edit); q('[data-lt-own-row]').hidden = F.edit;
    const edit = q('[data-lt-edit]'); edit.textContent = F.edit ? '이름 저장' : '이름 바꾸기'; edit.setAttribute('aria-pressed', String(F.edit));
    box.innerHTML = F.names.map((name, i) => F.edit ? `<input type="text" data-lt-name="${i}" maxlength="${REASON_MAX}" value="${esc(name)}" aria-label="${esc(name)} 이름" autocomplete="off" enterkeyhint="done">`
      : `<button type="button" class="ds-chip" data-lt-reason="${i}" aria-pressed="${name === F.on}">${esc(name)}</button>`).join('');
    ready();
  };
  const run = async job => { F.busy = true; ready(); say(''); const scope = ownerScope(rt); try { return await job(() => scope === ownerScope(rt)); } catch (error) { say(error?.plain ? error.message : '저장하지 못했어요. 다시 눌러 주세요.'); return null; } finally { F.busy = false; ready(); } };
  // 고친 이름을 먼저 저장한다(칩에 바로 보이고, 이미 보낸 것의 사유 이름도 함께 바뀐다).
  async function saveNames() {
    let next; try { next = [...box.querySelectorAll('[data-lt-name]')].map(i => reasonName(i.value)); } catch (error) { say(error.message); return; }
    if (new Set(next).size !== next.length) { say('같은 이름의 사유가 있어요.'); return; }
    const pairs = F.names.map((name, i) => [name, next[i]]).filter(([a, b]) => a !== b);
    if (pairs.length) { const got = await run(same => rename(pairs, same)); if (!got) return; F.on = next[F.names.indexOf(F.on)] || ''; F.names = got; }
    F.edit = false; say(''); paint(); q('[data-lt-edit]').focus({preventScroll: true});
  }
  function click(b) {
    if (b.matches('[data-lt-close]')) { void sheet.leave(); return; }
    if (F.busy) return;
    if (b.matches('[data-lt-edit]')) { if (F.edit) void saveNames(); else { F.edit = true; paint(); box.querySelector('input')?.focus({preventScroll: true}); } return; }
    if (b.dataset.ltReason) { const name = F.names[+b.dataset.ltReason]; F.on = F.on === name ? '' : name; own.value = ''; say(''); paint(); box.querySelector(`[data-lt-reason="${b.dataset.ltReason}"]`)?.focus({preventScroll: true}); }
  }
  own.addEventListener('input', () => { if (own.value.trim() && F.on) { F.on = ''; paint(); } else ready(); });
  q('[data-lt-form]').addEventListener('submit', async e => {
    e.preventDefault(); if (F.busy) return;
    if (F.edit) { void saveNames(); return; }
    const cost = price ? parsePrice(q('[data-lt-price]').value) : null; if (cost === undefined) { say('판 값은 숫자로 써 주세요.'); q('[data-lt-price]').focus(); return; }
    const day = q('[data-lt-day]'); if (day.validity.badInput) { say('보낸 날을 확인해 주세요.'); return; }
    let input; try { input = sentInput({reason: own.value.trim() || F.on, day: day.value, memo: q('[data-lt-memo]').value, ...(price ? {price: cost} : {})}, today, {dayNeeded}); } catch (error) { say(error.message); return; }
    const patch = await run(same => save(input, same)); if (!patch) return;
    await sheet.close({focus: false}); await done(patch);
  });
  paint();
}

// 여러 노트의 칸 값을 한 번에 바꾼다(id → {칸: 값}). 화면부터, 서버는 네 줄로 나눠 보내고 저장하지 못한 것만 앞 값으로 되돌린다.
// putMany → 못 옮긴 id들. move = 되돌리기 알림이 붙은 putMany(되돌리기 = 바꾸기 전 값 그대로).
export function createPastMover({S, rt, noteOf, inLine, merge, redraw}) {
  const patched = (props, patch) => Object.entries(patch).reduce((p, [k, v]) => setValue(p, k, v), props);
  const valuesNow = plan => new Map([...plan].map(([id, patch]) => [id, Object.fromEntries(Object.keys(patch).map(k => [k, noteOf(id)?.props?.[k] ?? null]))]));
  async function putMany(plan) {
    const before = valuesNow(plan), put = values => { S.notes = S.notes.map(n => values.has(n.id) ? {...n, props: patched(n.props, values.get(n.id))} : n); redraw(); };
    const left = [], queue = [...plan]; put(plan);
    const save = (id, patch) => inLine(id, async () => {
      const send = row => saveNoteProps(id, {props: patched(row.props, patch), version: row.updated_at}, rt);
      let row; try { row = await send(noteOf(id)); } catch (error) { if (error?.code !== 'note_changed') throw error; const fresh = await readNoteDoc(id, rt); if (!fresh) throw error; row = await send(fresh); }
      merge(id, row);
    });
    await Promise.all([0, 1, 2, 3].map(async () => { while (queue.length) { const [id, patch] = queue.shift(); try { await save(id, patch); } catch { left.push(id); } } }));
    if (left.length) { put(new Map(left.map(id => [id, before.get(id)]))); notify(`${left.length}개를 옮기지 못했어요.`, {error: true, record: false}); }
    return left;
  }
  async function move(plan, say, label, actions = []) {
    const old = valuesNow(plan), left = await putMany(plan), done = [...plan.keys()].filter(id => !left.includes(id));
    if (done.length) notify(say(done), {label, actions, undo: async () => !(await putMany(new Map(done.filter(noteOf).map(id => [id, old.get(id)])))).length});
  }
  return {putMany, move};
}
