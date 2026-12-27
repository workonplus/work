// 식물 정보 카드(요청 4910번, 설계 docs/design/plant-info.md, 확정 시안 docs/design/approved/plant-info.html).
// 한 그루 화면 이름 바로 아래 [data-lp-info] 자리의 유일한 renderer. life-plants.js는 상세를 그릴 때 sync(detail, note)만,
// 목록을 읽은 뒤 queue(notes)만, 새 식물을 넣은 뒤 fresh(id)만 부른다. 계산은 life-plant-info-model.mjs.
// - 저장: 식물 노트 metadata.plant(basket-data.js setNotePlant — 기존 노트 저장 길, 주인만 RLS, 새 칸 없음).
// - AI 채우기: Edge plant-info(이름 + 사람이 적은 학명만 보냄). 한 번에 하나씩 줄을 서고, 실패해도 조용히 넘어간다([다시 채우기]만 알림).
//   저절로: 정보가 비었거나 이름이 바뀐 식물을 열 때 한 번 · 새 식물을 넣었을 때 한 번 · 목록을 읽은 뒤 빈 식물을 하루 10그루까지 차례로.
//   사람이 고친 칸(mine)은 덮지 않는다. 묻기 전에 시도한 때를 그 식물 기록에 먼저 적고(metadata.plant.tried), 못 적으면 묻지 않는다 — 하루 10그루와
//   '실패하면 다음 날 다시'가 새로고침·다른 기기에서도 지켜진다(기기 저장 없음). [다시 채우기]는 사람이 누른 것이라 간격을 보지 않는다.
// - 줄을 누르면 그 자리에서 수정(연 때와 달라진 칸만 저장, Enter·칸 밖으로 나가면 저장, Esc 취소). 화면부터 바꾸고 서버가 거절하면 되돌린다.
import {setNotePlant, readPlantTries} from './basket-data.js';
import {ownerScope} from './diary-data.js';
import {noteLineTitle} from './note-tree.mjs';
import {notify} from './small-notice.js';
import {fitAll} from './auto-grow.js';
import {waitInlineHtml} from './wait-state.js';
import {ROWS, FIELD_LABEL, TEXT_FIELDS, WINTER_PLACES, readInfo, ROOM_RECHECK, roomLeft, hasFacts, canTry, markTry, mergeFill, editInfo, changedValues, rowParts, infoLinks, backlog, nameKey, seoulDayOf} from './life-plant-info-model.mjs';

const FN = '/functions/v1/plant-info';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const today = () => seoulDayOf(new Date().toISOString());
const asNote = (note, plant) => ({...note, metadata: {...(note?.metadata || {}), plant}});

// 서버에 묻기: {info} 또는 던짐.
export async function askPlantInfo({name, sci = ''}, rt = window.KPTURuntime) {
  const got = await rt.api(FN, {method: 'POST', body: sci ? {name, sci} : {name}, singleFlight: false, timeoutMs: 70000});
  if (!got?.ok || !got.info || typeof got.info !== 'object') throw new Error('plant_info_empty');
  return got.info;
}

export function createPlantInfo({rt = window.KPTURuntime, noteOf, put}) {
  const tried = new Set(), waiting = [], busy = new Set();
  let running = false, slot = null;
  const scope = () => ownerScope(rt);

  // ---------- 그리기 ----------
  function valueHtml(info, row, filling) {
    const parts = rowParts(info, row.key);
    if (!parts.length) return filling ? `<span class="lp-info-none" aria-hidden="true">${waitInlineHtml()}</span>` : '<span class="lp-info-none">비어 있음</span>';
    return parts.map(p => (p.sci ? `<i>${esc(p.text)}</i>` : esc(p.text))).join(' · ');
  }
  function cardHtml(note) {
    const info = readInfo(note), name = noteLineTitle(note), filling = busy.has(note.id), story = info?.story || '';
    const rows = ROWS.map(r => `<div class="lp-info-row" data-pi-row="${r.key}"><span class="lp-info-k">${esc(r.label)}</span><button type="button" class="row-act lp-info-v" data-pi-edit="${r.key}" aria-label="${esc(r.label)} 수정">${valueHtml(info, r, filling)}</button></div>`).join('');
    const links = infoLinks(name, info).map(l => `<a href="${esc(l.href)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a>`).join(' · ');
    const storyHtml = story ? `<div class="lp-info-story" data-pi-story-box><button type="button" class="row-act lp-info-story-text" data-pi-edit="story" aria-label="이야기 수정">${esc(story)}</button><button type="button" class="row-act lp-info-more" data-pi-more aria-expanded="false">더 보기</button></div>` : '';
    const say = filling ? waitInlineHtml() : hasFacts(info) && info.at ? '이름으로 찾아 채움 · 줄을 눌러 수정' : '줄을 눌러 수정';
    return `<div class="lp-info-card">${rows}${links ? `<div class="lp-info-row"><span class="lp-info-k">자세히</span><span class="lp-info-links">${links}</span></div>` : ''}${storyHtml}`
      + `<div class="lp-info-foot"><span>${info?.at || filling ? '<span class="lp-info-ai">AI</span> ' : ''}${say}</span><button type="button" class="row-act" data-pi-refill${filling ? ' disabled' : ''}>${info?.at ? '다시 채우기' : '채우기'}</button></div></div>`;
  }
  // 같은 식물·같은 값이면 다시 그리지 않는다(초점·펼침이 남는다). 수정 중이면 건드리지 않는다.
  function paint(note, {force = false} = {}) {
    if (!slot || !note || slot.dataset.id !== note.id) return;
    if (slot.querySelector('[data-pi-editor]') && !force) return;
    const sign = JSON.stringify([note.metadata?.plant ?? null, noteLineTitle(note), busy.has(note.id)]);
    if (!force && slot.dataset.sign === sign) return;
    const open = slot.querySelector('[data-pi-story-box]')?.classList.contains('is-open');
    slot.dataset.sign = sign; slot.innerHTML = cardHtml(note);
    if (open) toggleStory(true);
  }
  function toggleStory(on) {
    const box = slot?.querySelector('[data-pi-story-box]'); if (!box) return;
    const next = on ?? !box.classList.contains('is-open'), b = box.querySelector('[data-pi-more]');
    box.classList.toggle('is-open', next); b.textContent = next ? '접기' : '더 보기'; b.setAttribute('aria-expanded', String(next));
  }

  // 상세를 그릴 때마다. 자리(detailHtml이 미리 둔 [data-lp-info])를 찾아 그리고, 채울 차례면 줄에 세운다.
  function sync(detail, note) {
    const box = detail.querySelector('[data-lp-info]'); if (!box || !note) return;
    if (box !== slot) { slot = box; slot.dataset.id = note.id; delete slot.dataset.sign; bind(box); }
    if (slot.dataset.id !== note.id) { slot.dataset.id = note.id; delete slot.dataset.sign; slot.replaceChildren(); }
    paint(note);
    if (canTry(note, {today: today()})) want(note.id, {front: true});
  }

  // ---------- 채우기 줄 ----------
  const triedKey = note => `${note.id}:${nameKey(note.title)}:${today()}`;
  function want(id, {front = false, manual = false, bg = false} = {}) {
    const note = noteOf(id); if (!note || !nameKey(note.title)) return;
    if (!manual && tried.has(triedKey(note))) return;
    tried.add(triedKey(note));
    const job = {id, manual, bg, scope: scope()};
    const at = waiting.findIndex(j => j.id === id); if (at >= 0) waiting.splice(at, 1);
    if (front) waiting.unshift(job); else waiting.push(job);
    void run();
  }
  async function run() {
    if (running) return; running = true;
    try { while (waiting.length) await fill(waiting.shift()); } finally { running = false; }
  }
  async function fill(job) {
    if (job.scope !== scope()) return;
    if (job.bg && !await takeRoom()) { for (let i = waiting.length - 1; i >= 0; i--) if (waiting[i].bg) waiting.splice(i, 1); return; }
    const note = noteOf(job.id); if (!note || job.scope !== scope()) return;
    const name = noteLineTitle(note); let go = false;
    busy.add(job.id); paint(note);
    try {
      const marked = await setNotePlant(note, cur => { const n = asNote(note, cur); go = job.manual || canTry(n, {today: today()}); return go ? markTry(readInfo(n), {name}) : null; }, rt);
      if (job.scope !== scope()) return;
      put(job.id, marked.metadata);
      if (!go) return; // 다른 기기가 이미 채웠거나 오늘 물어봤다
      const old = readInfo(asNote(note, marked.metadata?.plant)), sci = old?.mine?.includes('sci') ? old.sci : '';
      const got = await askPlantInfo({name, sci}, rt);
      const now = noteOf(job.id); if (!now || job.scope !== scope() || nameKey(now.title) !== nameKey(name)) return; // 그사이 이름이 바뀜 → 새 이름으로 다시 줄을 선다
      const row = await setNotePlant(now, cur => mergeFill(readInfo(asNote(now, cur)), got, {name}), rt);
      if (job.scope === scope()) put(job.id, row.metadata);
    } catch {
      if (job.manual && job.scope === scope()) notify('식물 정보를 찾지 못했어요', {error: true, record: false});
    } finally {
      busy.delete(job.id); const n = noteOf(job.id); if (n) paint(n, {force: !slot?.querySelector('[data-pi-editor]')});
    }
  }
  // 하루 상한은 서버에 적힌 시도로 센다. 확인하지 못하면 저절로 채우지 않는다.
  // 한 그루마다 다시 묻지 않는다(요청 4989번 ④ — 빈 식물이 있는 날 첫 열기 요청이 13 → 53이었다): 한 번 읽어 남은 자리를 세고 쓸 때마다 줄인다.
  // 남은 자리가 ROOM_RECHECK 아래로 줄었을 때만 서버를 다시 읽는다(다른 기기가 함께 채우고 있어도 상한을 크게 넘지 않게). 날짜·계정이 바뀌면 처음부터.
  let room = null; // {key, left}
  async function takeRoom() {
    const key = `${scope()}:${today()}`;
    if (!room || room.key !== key || room.left <= ROOM_RECHECK) {
      try { room = {key, left: roomLeft(await readPlantTries(rt), today())}; } catch { room = null; return false; }
    }
    if (room.left <= 0) return false;
    room.left -= 1;
    return true;
  }
  // 목록을 읽은 뒤: 빈 식물을 하루 10그루까지 차례로(사용자 화면에 단추 없음).
  function queue(notes) {
    const ids = backlog(notes, {today: today(), tried: new Set(notes.filter(n => tried.has(triedKey(n))).map(n => n.id))});
    for (const id of ids) want(id, {bg: true});
  }
  const fresh = id => want(id, {front: true});

  // ---------- 줄 수정 ----------
  function editorHtml(key, info) {
    const fields = key === 'story' ? ['story'] : ROWS.find(r => r.key === key).fields;
    const input = f => {
      const v = info?.[f] ?? '';
      if (f === 'winter') return `<select data-pi-f="winter" aria-label="${FIELD_LABEL.winter}"><option value="">비어 있음</option>${WINTER_PLACES.map(p => `<option${p === v ? ' selected' : ''}>${p}</option>`).join('')}</select>`;
      if (f === 'tmin' || f === 'tmax') return `<input type="text" inputmode="numeric" data-pi-f="${f}" value="${esc(v ?? '')}" placeholder="${FIELD_LABEL[f]}" aria-label="${FIELD_LABEL[f]}" maxlength="4" autocomplete="off">`;
      if (f === 'story') return `<textarea data-pi-f="story" rows="5" data-autogrow maxlength="${TEXT_FIELDS.story}" aria-label="${FIELD_LABEL.story}">${esc(v)}</textarea>`;
      return `<input type="text" data-pi-f="${f}" value="${esc(v)}" placeholder="${FIELD_LABEL[f]}" aria-label="${FIELD_LABEL[f]}" maxlength="${TEXT_FIELDS[f]}" autocomplete="off">`;
    };
    return `<span class="lp-info-edit" data-pi-editor="${key}">${fields.map(input).join('')}</span>`;
  }
  let opened = {}; // 고치는 칸을 열 때 들어 있던 글
  const valuesOf = ed => Object.fromEntries([...ed.querySelectorAll('[data-pi-f]')].map(f => [f.dataset.piF, f.value]));
  function openEditor(btn) {
    const note = noteOf(slot.dataset.id); if (!note) return;
    const key = btn.dataset.piEdit, wrap = document.createElement('span');
    wrap.innerHTML = editorHtml(key, readInfo(note)); const ed = wrap.firstElementChild;
    opened = valuesOf(ed); btn.replaceWith(ed); fitAll(ed);
    ed.querySelector('[data-pi-f]')?.focus();
  }
  function closeEditor(ed, save) {
    if (!ed?.isConnected || ed.dataset.closing) return; ed.dataset.closing = '1';
    const id = slot.dataset.id, note = noteOf(id), values = changedValues(opened, valuesOf(ed));
    ed.remove();
    if (!note) return;
    const before = readInfo(note), next = editInfo(before, values);
    const same = Object.keys(values).every(k => (before?.[k] || before?.[k] === 0 ? before[k] : null) === (next[k] || next[k] === 0 ? next[k] : null));
    if (!save || same) { paint(note, {force: true}); return; }
    const was = note.metadata?.plant ?? null, scoped = scope();
    put(id, {...(note.metadata || {}), plant: next}); paint(noteOf(id), {force: true});
    setNotePlant(note, cur => editInfo(readInfo(asNote(note, cur)), values), rt).then(row => { if (scoped === scope()) put(id, row.metadata); }, () => {
      if (scoped !== scope()) return;
      const n = noteOf(id); if (n?.metadata?.plant === next) put(id, {...n.metadata, plant: was}); // 그사이 서버 값이 새로 왔으면 그대로 둔다
      notify('저장하지 못했어요. 다시 해 주세요.', {error: true, record: false});
    });
  }
  function bind(box) {
    box.addEventListener('click', e => {
      const b = e.target.closest?.('button'); if (!b || !box.contains(b)) return;
      if (b.dataset.piEdit !== undefined) openEditor(b);
      else if (b.matches('[data-pi-more]')) toggleStory();
      else if (b.matches('[data-pi-refill]')) want(box.dataset.id, {front: true, manual: true});
    });
    box.addEventListener('keydown', e => {
      const ed = e.target.closest?.('[data-pi-editor]'); if (!ed) return;
      e.stopPropagation(); // 상세 화면의 Enter = blur 처리와 겹치지 않게
      if (e.key === 'Escape') { e.preventDefault(); closeEditor(ed, false); }
      else if (e.key === 'Enter' && !e.isComposing && !(e.target.tagName === 'TEXTAREA' && !e.ctrlKey && !e.metaKey)) { e.preventDefault(); closeEditor(ed, true); }
    });
    box.addEventListener('focusout', e => {
      const ed = e.target.closest?.('[data-pi-editor]'); if (!ed || ed.contains(e.relatedTarget)) return;
      closeEditor(ed, true);
    });
  }

  return {sync, queue, fresh};
}
