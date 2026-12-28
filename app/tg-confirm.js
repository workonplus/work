// TGSEND2 PR4(요청 4636, 설계 docs/design/tg-send-2.md 2.5절): 내 프로필 '텔레그램 보내기' 장 맨 위 '보낼 글 확인' 칸의 화면 주인 하나.
// - Claude가 만든 초안을 사람이 보고 [보내기]·[안 보냄]을 누르는 자리. 확인 등급·만료(10분)·한 번만·내용 해시는 서버가 지킨다(이 화면은 낮추지 않음).
// - 초안 자료(받는 사람·글·첨부)를 다 받은 뒤 한 번에 그린다. 그림 자리는 미리 잡고 그림만 나중에 채운다.
// - 같은 초안이면 다시 그리지 않는다(펼친 글·그림·누르는 중인 단추를 빼앗지 않게).
// - 단체방 초안(TGSEND2 PR5): 제목·받는 곳 줄·단추에 단체방임과 지금 인원수를 밝힌다. 방·인원수를 서버가 확인하지 못한 초안은 [보내기]가 열리지 않는다.
// - 누른 뒤의 말은 늘 서버 기록(readJob)으로 한다. 답을 못 받아도 '안 갔다'고 하지 않고 기록을 보고 말한다.
// - 글 고치기(2026-12-28 사용자 요청, 설계 2.7절): 글이나 [수정]을 누르면 그 자리가 고치는 칸이 되고 단추 줄은 [취소]·[저장]으로 바뀐다. 고치는 동안에는 [보내기]가 없다 —
//   보내는 글은 늘 서버가 돌려준 '지금 보이는 글'과 그 해시뿐이다. 저장하지 못하면 쓴 글을 칸에 두고, 보낼 수 없게 된 글(시간 지남·새 글)은 [복사]할 수 있게 남긴다.
import {refreshWaiting, onWaiting, waitingNow, sendDraft, cancelDraft, editDraft, readJob, photoUrl} from './tg-confirm-data.js';
import {confirmError, outcome, plainText, textProblem, editCode, editError} from './tg-confirm-model.mjs';
import {createInlineEditBack} from './edit-back-inline.js';
import {fitHeight} from './auto-grow.js';
import {askMine} from './save-guard.mjs';
import {copyText} from './copy-text.js';
import {notify} from './small-notice.js';
import {formatSeoulTime} from './meeting-time.js';
import {waitHtml, failHtml} from './wait-state.js';
import {esc, groupHtml, infoRow, noteHtml} from './settings-list.mjs';

const clock = at => formatSeoulTime(at, {hour: '2-digit', minute: '2-digit'});
const RENEW_MS = 45000; // 고치는 중이면 끝나기 이만큼 전에 기한을 새로 받는다(만든 때부터 60분까지 — 서버가 정함)
const FOLLOW_MS = [2000, 3000, 5000, 8000, 12000, 20000, 30000]; // [보내기] 뒤 아직 보내는 중일 때만, 끝나면 멈춤

/** host 안을 이 함수만 그린다. onSettled: 보냈거나 안 보내기로 한 뒤(보낸 글 목록을 다시 읽게). */
export function mountTgConfirm(host, {rt = window.KPTURuntime, onSettled} = {}) {
  let shown = null, drawn = '', busy = false, urls = [], expiry = 0, follow = 0;
  let full = false;   // 긴 글을 펼쳐 두었나
  let editing = null; // 고치는 중: {start, saving, over, tried} — over = 보낼 수 없게 된 일의 말(칸과 쓴 글은 남는다), tried = 답을 못 받은 저장들
  const gone = new Set(); // 이 화면에서 끝낸 초안: 먼저 떠난 읽기가 늦게 와도 다시 세우지 않는다
  const title = (end, group = false) => `<div class="sl-group-title tgc-title"><span>보낼 글 확인${group ? ' · 단체방' : ''}</span>${end ? `<span>${esc(end)}</span>` : ''}</div>`;
  const sendWord = d => (d?.group ? `단체방에 보내기${d.members !== null ? ` · ${d.members}명` : ''}` : '보내기');

  const keyOf = d => `${d.id}:${d.hash}:${d.ready}:${d.canEdit}`;
  const field = () => host.querySelector('[data-tgc-input]');
  const dirty = () => !!editing && plainText(field()?.value) !== plainText(shown?.text);
  const until = d => `${clock(d.until)}까지`;

  function clear() {
    for (const url of urls) URL.revokeObjectURL(url);
    urls = []; clearTimeout(expiry); clearTimeout(follow);
  }
  function drawDraft(d, error = '') {
    clear(); if (shown?.id !== d.id) full = false;
    shown = d; drawn = keyOf(d); editing = null;
    const images = d.files.filter(f => f.image), rest = d.files.filter(f => !f.image);
    const label = f => [f.name, f.size, f.image && !f.photo ? '파일로 보냄' : ''].filter(Boolean).join(' · ');
    const body = [
      '<div class="tgc-write" data-tgc-write></div>',
      d.ready && images.length ? `<ul class="tgc-photos">${images.map(f => `<li><span class="tgc-photo" data-tgc-photo="${f.index}"></span><span class="tgc-file">${esc(label(f))}</span></li>`).join('')}</ul>` : '',
      d.ready ? rest.map(f => `<p class="tgc-file">${esc(label(f))}</p>`).join('')
        : `<p class="tgc-file">${d.group && d.members === null ? '방 인원수를 확인하지 못했어요.' : '첨부 파일 확인이 아직 안 끝났어요.'} <button type="button" class="row-act" data-tgc-again>다시</button></p>`,
    ].join('');
    host.innerHTML = `<section class="tgc" data-tgc="${esc(d.id)}"${d.group ? ' data-tgc-group' : ''} aria-label="보낼 글 확인${d.group ? ' · 단체방' : ''}">${title(until(d), d.group)}`
      + groupHtml([...d.people.map(p => infoRow({label: p.name, desc: p.desc, attrs: p.group ? {'data-tgc-room': true} : undefined})), `<div class="tgc-body">${body}</div>`])
      + (d.left > 0 ? noteHtml(`10분 안에 같은 글을 받은 ${d.left}명은 빼고 보내요`) : '')
      + `<p class="sl-status sl-error" role="alert" data-tgc-error>${esc(error)}</p>`
      + '<div class="btn-row tgc-actions"></div>'
      + (d.isNew && !waitingNow()?.always ? noteHtml('주소록에 넣고 24시간이 지난 사람은 Claude 대화의 "예"로 보내요') : '') + '</section>';
    drawWrite();
    if (d.ready) for (const f of images) void drawPhoto(d, f);
    arm(d); editBack.sync();
  }
  // 글 자리와 단추 줄만 다시 그린다(받는 사람·그림은 그대로): 보는 글 ↔ 고치는 칸.
  function drawWrite() {
    const d = shown, box = host.querySelector('[data-tgc-write]'), acts = host.querySelector('.tgc-actions'), card = host.querySelector('[data-tgc]');
    card.toggleAttribute('data-enter-save', !!editing);
    if (editing) {
      box.innerHTML = '<textarea class="tgc-input" data-tgc-input data-autogrow rows="1" aria-label="보낼 글"></textarea>';
      field().value = d.text;
      acts.innerHTML = '<button type="button" class="secondary" data-tgc-edit-cancel>취소</button><button type="button" class="primary" data-tgc-edit-save data-enter-save-submit>저장</button>';
      return;
    }
    box.innerHTML = !d.text && !d.canEdit ? '' : (d.text ? `<p class="tgc-text${full ? ' tgc-open' : ''}" data-tgc-text>${esc(d.text)}</p>` : '')
      + `<div class="tgc-acts"${d.canEdit ? '' : ' hidden'}><button type="button" class="row-act tgc-more" data-tgc-more aria-expanded="${full}" hidden>${full ? '접기' : '전체'}</button>${d.canEdit ? '<button type="button" class="row-act" data-tgc-edit aria-label="보낼 글 수정">수정</button>' : ''}</div>`;
    acts.innerHTML = `<button type="button" class="secondary" data-tgc-cancel>안 보냄</button><button type="button" class="primary" data-tgc-send${d.ready ? '' : ' disabled'}>${esc(sendWord(d))}</button>`;
    const text = box.querySelector('[data-tgc-text]'), more = box.querySelector('[data-tgc-more]');
    // [전체]는 세 줄을 넘을 때만. 장이 나중에 보여도(폭이 생길 때) 그리기 전에 맞춘다.
    if (text) new ResizeObserver(() => {
      more.hidden = text.scrollHeight <= parseFloat(getComputedStyle(text).lineHeight) * 3 + 1;
      more.parentElement.hidden = more.hidden && !d.canEdit;
    }).observe(text);
  }
  // 같은 초안의 글·기한이 바뀜: 그 자리만 바꾼다.
  function renew(d) {
    shown = d; drawn = keyOf(d);
    const end = host.querySelector('.tgc-title span + span');
    if (end) end.textContent = until(d);
    arm(d);
  }
  const say = text => { const el = host.querySelector('[data-tgc-error]'); if (el) el.textContent = text; };

  // ── 글 고치기 ──
  const editBack = createInlineEditBack({editing: () => !!editing && !!field()?.isConnected, dirty, busy: () => !!editing?.saving, end: () => endEdit(),
    text: () => '수정하던 글을 저장하지 않고 닫을까요?'});
  function startEdit() {
    if (busy || editing || !shown?.canEdit) return;
    editing = {saving: false, over: null, tried: []}; say(''); drawWrite();
    const input = field(); fitHeight(input);
    input.focus({preventScroll: true}); input.setSelectionRange(input.value.length, input.value.length);
    keepClear(); editBack.sync(); arm(shown);
  }
  // 고치기를 끝낸다: 보이는 것은 서버에 있는 글. 보낼 수 없게 된 글이면 어떻게 됐는지 한 줄로, 그사이 새 글이 와 있으면 그 글로.
  function endEdit({focus = false} = {}) {
    const over = editing?.over; editing = null; say('');
    if (over) { drawOutcome(over); editBack.sync(); if (over.going) followUp(over.id); else onSettled?.(); paint(waitingNow()); return; }
    drawWrite(); editBack.sync(); arm(shown);
    if (focus) host.querySelector('[data-tgc-edit]')?.focus({preventScroll: true});
  }
  // 고치던 초안이 더는 기다리지 않는다(시간 지남·새 글·다른 기기에서 보냄): 고친 것이 없으면 그대로 끝내고, 있으면 칸을 남기고 [복사]를 준다.
  function loseDraft(id, out) {
    gone.add(id); editing.saving = false; editing.over = {...out, id};
    const kept = dirty();
    clearTimeout(expiry);
    if (!kept) { endEdit(); return; }
    say(`${out.text} 수정한 글은 여기 남아 있어요.`);
    const input = field(); input.readOnly = false;
    host.querySelector('.tgc-actions').innerHTML = '<button type="button" class="secondary" data-tgc-edit-cancel>닫기</button><button type="button" class="primary" data-tgc-copy>복사</button>';
  }
  // 쓰는 칸의 아래 끝이 단추 줄·자판에 가리지 않게(커서가 있을 때만). 단추 줄은 늘 자판·하단바 바로 위에 붙어 있다.
  function keepClear() {
    const input = field(), acts = host.querySelector('.tgc-actions');
    if (!input || document.activeElement !== input) return;
    const over = input.getBoundingClientRect().bottom + 4 - acts.getBoundingClientRect().top;
    if (over > 0) window.scrollBy(0, Math.ceil(over));
  }
  host.addEventListener('kptu:autogrow', keepClear);
  document.addEventListener('kptu:keyboard', () => { const input = field(); if (!input) return; fitHeight(input); requestAnimationFrame(keepClear); });
  window.addEventListener('kptu:before-reload', e => { if (e?.detail && dirty()) e.detail.otherDraft = true; });
  function setSaving(on) {
    busy = on; if (!editing) return;
    editing.saving = on;
    const input = field(), save = host.querySelector('[data-tgc-edit-save]');
    if (input) input.readOnly = on;
    host.querySelectorAll('.tgc-actions button').forEach(b => { b.disabled = on; });
    save?.toggleAttribute('aria-busy', on); if (save) save.textContent = on ? '저장 중…' : '저장';
  }
  async function saveEdit(button) {
    if (busy || !editing || editing.over) return;
    const mine = plainText(field().value), id = shown.id;
    if (!dirty()) { endEdit({focus: true}); return; }
    const problem = textProblem(mine, shown.files.length > 0);
    if (problem) { say(problem); field().focus({preventScroll: true}); return; }
    say(''); setSaving(true);
    let done = null, code = '', lost = null, base = shown;
    // 서버 글이 그사이 바뀌었으면 다시 읽어 견준다: 내가 보낸 글이면(답을 못 받았던 저장) 그 위에, 남이 바꾼 글이면 물어보고 그 위에.
    for (let turn = 0; turn < 3 && !done; turn++) {
      try { done = await editDraft(rt, base, mine); break; } catch (e) { code = editCode(e); }
      if (!code) editing.tried.push(mine);
      if (code && !/^(CHANGED|DRAFT_|NOT_FOUND)/.test(code)) break;
      const got = await job(id), out = got && outcome(got.job, got.items);
      if (out) { lost = out; break; }
      const fresh = got && (await refreshWaiting(rt).catch(() => null))?.drafts.find(x => x.id === id);
      if (!fresh) break;
      if (plainText(fresh.text) === mine) { done = fresh; break; }
      if (fresh.hash === base.hash) break;
      if (!editing.tried.includes(plainText(fresh.text))) {
        setSaving(false); renew(fresh);
        if (!(await askMine(button)) || !editing || editing.over || shown?.id !== id) return;
        setSaving(true);
      }
      base = fresh;
    }
    setSaving(false);
    if (!editing || shown?.id !== id) return; // 그사이 로그인한 사람이 바뀜
    if (done) { full = true; renew(done); endEdit({focus: true}); void refreshWaiting(rt).catch(() => {}); return; }
    if (lost) { loseDraft(id, lost); return; }
    say(editError(code)); arm(shown);
  }
  // 고치는 중 기한이 다 되어 가면 저장된 글 그대로 기한만 새로 받는다(화면을 보고 있을 때만).
  async function renewTime() {
    const d = shown;
    if (!editing || editing.over || busy || document.visibilityState === 'hidden' || !host.getClientRects().length) return;
    try {
      const next = await editDraft(rt, d, d.text);
      if (shown?.id === next.id && shown.hash === d.hash && !busy) renew(next);
    } catch { /* 못 받으면 기한이 지날 때 말한다(쓴 글은 남는다) */ }
  }
  // 10분이 지나면 한 번 다시 읽어 '지나서 보내지 않았다'고 바꾼다.
  function arm(d) {
    clearTimeout(expiry);
    const left = Date.parse(d.until) - Date.now();
    if (left <= 0) return;
    // 고치는 중이면 끝나기 조금 전에 기한부터 새로 받는다. 더 못 받으면(60분) 남은 시간이 그대로라 끝날 때 말한다.
    if (editing && !editing.over && editing.asked !== d.until) { expiry = setTimeout(() => { editing && (editing.asked = d.until); void renewTime().finally(() => { if (shown?.until === d.until) arm(shown); }); }, Math.max(0, left - RENEW_MS)); return; }
    expiry = setTimeout(() => { void load(); }, left + 500);
  }
  async function drawPhoto(d, f) {
    const slot = host.querySelector(`[data-tgc-photo="${f.index}"]`);
    try {
      const url = await photoUrl(rt, d.id, f.index);
      if (!slot?.isConnected) { URL.revokeObjectURL(url); return; }
      urls.push(url);
      const img = new Image(); img.alt = f.name; img.src = url; slot.replaceChildren(img);
    } catch { if (slot) slot.textContent = '그림을 못 불러왔어요'; }
  }
  // 끝난(또는 보내는 중인) 일 한 줄. at: 언제 일인지(들어왔을 때 이미 끝나 있던 글만).
  function drawOutcome(out, at = '') {
    clear(); shown = null; drawn = ''; editing = null;
    host.innerHTML = `<section class="tgc" data-tgc-result role="status">${title(at ? clock(at) : '')}${groupHtml([infoRow({label: out.text, desc: out.rest.map(p => `${p.name} ${p.result}`).join(' · '), attrs: {'data-tgc-outcome': out.going ? 'going' : 'end', class: 'tgc-outcome'}})])}</section>`;
  }
  function setBusy(on, button) {
    busy = on;
    host.querySelectorAll('.tgc-actions button').forEach(b => { b.disabled = on || (b.hasAttribute('data-tgc-send') && !shown?.ready); });
    if (button) { button.toggleAttribute('aria-busy', on); button.textContent = on ? '보내는 중…' : sendWord(shown); }
  }
  const job = id => readJob(rt, id).catch(() => null);
  function followUp(id, n = 0) {
    if (n >= FOLLOW_MS.length) return;
    follow = setTimeout(async () => {
      const got = await job(id), out = got && outcome(got.job, got.items);
      if (!gone.has(id) || shown || !host.querySelector('[data-tgc-outcome="going"]')) return;
      if (out) drawOutcome(out);
      if (!out || out.going) followUp(id, n + 1); else onSettled?.();
    }, FOLLOW_MS[n]);
  }
  // 누른 뒤: 서버 기록이 말하는 대로. 아직 초안이면 칸을 그대로 두고 까닭만 보인다.
  async function settle(d, error) {
    const got = await job(d.id), out = got && outcome(got.job, got.items);
    if (out) {
      gone.add(d.id); drawOutcome(out);
      if (out.going) followUp(d.id); else onSettled?.();
      void refreshWaiting(rt).catch(() => {});
      return;
    }
    gone.delete(d.id);
    const text = got ? confirmError(error) : '보냈는지 확인하지 못했어요. 인터넷을 확인하고 이 장을 다시 열어 주세요.';
    if (error?.serverCode === 'CHANGED') {
      const next = (await refreshWaiting(rt).catch(() => null))?.drafts?.[0];
      if (next) { drawDraft(next, text); return; }
    }
    if (!host.querySelector(`[data-tgc="${d.id}"]`)) drawDraft(d, text);
    else { host.querySelector('[data-tgc-error]').textContent = text; arm(d); }
  }
  async function send(button) {
    const d = shown;
    if (editing) return; // 고치는 동안에는 [보내기]가 없다
    if (busy || !d?.ready) return;
    host.querySelector('[data-tgc-error]').textContent = '';
    clearTimeout(expiry); setBusy(true, button);
    let error = null;
    try { await sendDraft(rt, d); } catch (e) { error = e; }
    await settle(d, error);
    setBusy(false, host.querySelector('[data-tgc-send]'));
  }
  async function cancel() {
    const d = shown;
    if (busy || editing || !d) return;
    busy = true; gone.add(d.id); drawOutcome({text: '보내지 않았어요.', going: false, rest: []});
    try { await cancelDraft(rt, d.id); void refreshWaiting(rt).catch(() => {}); } catch (e) { await settle(d, e); }
    busy = false;
  }
  host.addEventListener('click', e => {
    const t = e.target;
    const button = t.closest?.('[data-tgc-send]');
    if (button) { void send(button); return; }
    if (t.closest?.('[data-tgc-cancel]')) { void cancel(); return; }
    if (t.closest?.('[data-tgc-again],[data-tgc-retry]')) { void load(); return; }
    const more = t.closest?.('[data-tgc-more]');
    if (more) {
      const open = full = more.getAttribute('aria-expanded') !== 'true';
      more.setAttribute('aria-expanded', String(open)); more.textContent = open ? '접기' : '전체';
      host.querySelector('[data-tgc-text]').classList.toggle('tgc-open', open);
      return;
    }
    const save = t.closest?.('[data-tgc-edit-save]');
    if (save) { void saveEdit(save); return; }
    if (t.closest?.('[data-tgc-edit-cancel]')) { if (!busy) endEdit({focus: true}); return; }
    if (t.closest?.('[data-tgc-copy]')) { void copyText(field()?.value || '').then(ok => notify(ok ? '복사했어요' : '복사하지 못했어요', {error: !ok, record: false})); return; }
    // 글을 누르면 바로 고친다(글자를 끌어 고르는 중이면 그대로 둔다).
    if (t.closest?.('[data-tgc-edit]') || (t.closest?.('[data-tgc-text]') && window.getSelection()?.isCollapsed !== false)) startEdit();
  });

  // 새 초안이면 그리고, 같은 초안이면 그대로, 보던 초안이 사라졌으면 서버 기록으로 어떻게 됐는지 말한다.
  function paint(next) {
    if (!next) { clear(); shown = null; drawn = ''; editing = null; host.replaceChildren(); editBack.sync(); return; }
    if (busy) return;
    if (editing) {
      if (editing.over) return; // 보낼 수 없게 된 글을 옮겨 적는 중: [닫기]를 누르면 새 글을 보인다
      const same = next.drafts.find(x => x.id === shown.id);
      if (!same) { void tellGone(shown.id); return; }
      if (same.hash === shown.hash) { if (same.until !== shown.until) renew(same); return; }
      if (dirty()) return; // 다른 기기에서 바뀜: 쓰던 글을 두고, 저장할 때 물어본다
    }
    const d = next.drafts.find(x => !gone.has(x.id));
    if (d) { if (drawn !== keyOf(d)) drawDraft(d); return; }
    if (shown) void tellGone(shown.id);
  }
  async function tellGone(id) {
    const got = await job(id), out = got && outcome(got.job, got.items);
    if (busy || shown?.id !== id) return;
    if (out && editing) { if (!editing.over) loseDraft(id, out); return; }
    if (out) { gone.add(id); drawOutcome(out); if (out.going) followUp(id); else onSettled?.(); }
  }
  onWaiting(paint);

  /** 자료를 다 받아 그린 뒤 끝난다. 기다리는 글이 없으면 한 시간 안 마지막 글이 어떻게 됐는지 한 줄(늦게 누른 알림도 사실대로). */
  async function load() {
    if (!host.firstChild) host.innerHTML = waitHtml({rows: 3});
    let next;
    try { next = await refreshWaiting(rt); } catch {
      if (!shown) host.innerHTML = failHtml({retry: 'data-tgc-retry'});
      return null;
    }
    if (next.allowed && !shown && !busy && !host.querySelector('[data-tgc-result]')) {
      const got = await job(''), out = got && outcome(got.job, got.items);
      if (shown || busy) return next;
      if (out) { drawOutcome(out, got.job.drafted_at); if (out.going) { gone.add(got.job.id); followUp(got.job.id); } } else host.replaceChildren();
    } else if (!next.allowed) paint(null);
    editBack.sync(); // 고치던 채 다른 화면에 다녀왔으면 뒤로가기 한 겹을 다시 건다
    return next;
  }
  return {load, wait: () => { if (!host.firstChild) host.innerHTML = waitHtml({rows: 3}); }, clear: () => paint(null)};
}
