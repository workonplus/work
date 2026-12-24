// TGSEND2 PR4(요청 4636, 설계 docs/design/tg-send-2.md 2.5절): 내 프로필 '텔레그램 보내기' 장 맨 위 '보낼 글 확인' 칸의 화면 주인 하나.
// - Claude가 만든 초안을 사람이 보고 [보내기]·[안 보냄]을 누르는 자리. 확인 등급·만료(10분)·한 번만·내용 해시는 서버가 지킨다(이 화면은 낮추지 않음).
// - 초안 자료(받는 사람·글·첨부)를 다 받은 뒤 한 번에 그린다. 그림 자리는 미리 잡고 그림만 나중에 채운다.
// - 같은 초안이면 다시 그리지 않는다(펼친 글·그림·누르는 중인 단추를 빼앗지 않게).
// - 단체방 초안(TGSEND2 PR5): 제목·받는 곳 줄·단추에 단체방임과 지금 인원수를 밝힌다. 방·인원수를 서버가 확인하지 못한 초안은 [보내기]가 열리지 않는다.
// - 누른 뒤의 말은 늘 서버 기록(readJob)으로 한다. 답을 못 받아도 '안 갔다'고 하지 않고 기록을 보고 말한다.
import {refreshWaiting, onWaiting, waitingNow, sendDraft, cancelDraft, readJob, photoUrl} from './tg-confirm-data.js';
import {confirmError, outcome} from './tg-confirm-model.mjs';
import {formatSeoulTime} from './meeting-time.js';
import {waitHtml, failHtml} from './wait-state.js';
import {esc, groupHtml, infoRow, noteHtml} from './settings-list.mjs';

const clock = at => formatSeoulTime(at, {hour: '2-digit', minute: '2-digit'});
const FOLLOW_MS = [2000, 3000, 5000, 8000, 12000, 20000, 30000]; // [보내기] 뒤 아직 보내는 중일 때만, 끝나면 멈춤

/** host 안을 이 함수만 그린다. onSettled: 보냈거나 안 보내기로 한 뒤(보낸 글 목록을 다시 읽게). */
export function mountTgConfirm(host, {rt = window.KPTURuntime, onSettled} = {}) {
  let shown = null, drawn = '', busy = false, urls = [], expiry = 0, follow = 0;
  const gone = new Set(); // 이 화면에서 끝낸 초안: 먼저 떠난 읽기가 늦게 와도 다시 세우지 않는다
  const title = (end, group = false) => `<div class="sl-group-title tgc-title"><span>보낼 글 확인${group ? ' · 단체방' : ''}</span>${end ? `<span>${esc(end)}</span>` : ''}</div>`;
  const sendWord = d => (d?.group ? `단체방에 보내기${d.members !== null ? ` · ${d.members}명` : ''}` : '보내기');

  function clear() {
    for (const url of urls) URL.revokeObjectURL(url);
    urls = []; clearTimeout(expiry); clearTimeout(follow);
  }
  function drawDraft(d, error = '') {
    clear(); shown = d; drawn = `${d.id}:${d.hash}:${d.ready}`;
    const images = d.files.filter(f => f.image), rest = d.files.filter(f => !f.image);
    const label = f => [f.name, f.size, f.image && !f.photo ? '파일로 보냄' : ''].filter(Boolean).join(' · ');
    const body = [
      d.text ? `<p class="tgc-text" data-tgc-text>${esc(d.text)}</p><button type="button" class="row-act tgc-more" data-tgc-more aria-expanded="false" hidden>전체</button>` : '',
      d.ready && images.length ? `<ul class="tgc-photos">${images.map(f => `<li><span class="tgc-photo" data-tgc-photo="${f.index}"></span><span class="tgc-file">${esc(label(f))}</span></li>`).join('')}</ul>` : '',
      d.ready ? rest.map(f => `<p class="tgc-file">${esc(label(f))}</p>`).join('')
        : `<p class="tgc-file">${d.group && d.members === null ? '방 인원수를 확인하지 못했어요.' : '첨부 파일 확인이 아직 안 끝났어요.'} <button type="button" class="row-act" data-tgc-again>다시</button></p>`,
    ].join('');
    host.innerHTML = `<section class="tgc" data-tgc="${esc(d.id)}"${d.group ? ' data-tgc-group' : ''} aria-label="보낼 글 확인${d.group ? ' · 단체방' : ''}">${title(`${clock(d.until)}까지`, d.group)}`
      + groupHtml([...d.people.map(p => infoRow({label: p.name, desc: p.desc, attrs: p.group ? {'data-tgc-room': true} : undefined})), `<div class="tgc-body">${body}</div>`])
      + (d.left > 0 ? noteHtml(`10분 안에 같은 글을 받은 ${d.left}명은 빼고 보내요`) : '')
      + `<p class="sl-status sl-error" role="alert" data-tgc-error>${esc(error)}</p>`
      + `<div class="btn-row tgc-actions"><button type="button" class="secondary" data-tgc-cancel>안 보냄</button><button type="button" class="primary" data-tgc-send${d.ready ? '' : ' disabled'}>${esc(sendWord(d))}</button></div>`
      + (d.isNew && !waitingNow()?.always ? noteHtml('주소록에 넣고 24시간이 지난 사람은 Claude 대화의 "예"로 보내요') : '') + '</section>';
    const text = host.querySelector('[data-tgc-text]'), more = host.querySelector('[data-tgc-more]');
    // [전체]는 세 줄을 넘을 때만. 장이 나중에 보여도(폭이 생길 때) 그리기 전에 맞춘다.
    if (text) new ResizeObserver(() => { if (more.getAttribute('aria-expanded') === 'false') more.hidden = text.scrollHeight <= text.clientHeight + 1; }).observe(text);
    if (d.ready) for (const f of images) void drawPhoto(d, f);
    arm(d);
  }
  // 10분이 지나면 한 번 다시 읽어 '지나서 보내지 않았다'고 바꾼다.
  function arm(d) {
    clearTimeout(expiry);
    const left = Date.parse(d.until) - Date.now();
    if (left > 0) expiry = setTimeout(() => { void load(); }, left + 500);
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
    clear(); shown = null; drawn = '';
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
    if (busy || !d) return;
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
      const open = more.getAttribute('aria-expanded') !== 'true';
      more.setAttribute('aria-expanded', String(open)); more.textContent = open ? '접기' : '전체';
      host.querySelector('[data-tgc-text]').classList.toggle('tgc-open', open);
    }
  });

  // 새 초안이면 그리고, 같은 초안이면 그대로, 보던 초안이 사라졌으면 서버 기록으로 어떻게 됐는지 말한다.
  function paint(next) {
    if (busy) return;
    if (!next) { clear(); shown = null; drawn = ''; host.replaceChildren(); return; }
    const d = next.drafts.find(x => !gone.has(x.id));
    if (d) { if (drawn !== `${d.id}:${d.hash}:${d.ready}`) drawDraft(d); return; }
    if (shown) void tellGone(shown.id);
  }
  async function tellGone(id) {
    const got = await job(id), out = got && outcome(got.job, got.items);
    if (busy || shown?.id !== id) return;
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
    return next;
  }
  return {load, wait: () => { if (!host.firstChild) host.innerHTML = waitHtml({rows: 3}); }, clear: () => paint(null)};
}
