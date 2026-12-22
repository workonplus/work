// 식물 한 그루를 다른 식물에 통째로 합치기(요청 4892 뒤 사용자 요청 '개별 기록 말고 그 식물 전체를 합치는건 안돼?').
// 순서(중간에 끊겨도 잃는 것이 없게): ① 합칠 식물의 사진 연결·빈 칸을 이 식물에 모음(저장) → ② 기록 줄을 이 식물에 복사로 더함(줄의 노트 칸은 서버가 못 바꾸게 막혀 있어 '옮기기' = 복사 + 옛 줄 휴지통)
// → ③ 옛 줄 휴지통 → ④ 합칠 식물 휴지통. 어느 단계에서 실패해도 앞 단계는 더하기뿐이라 아무것도 사라지지 않고, ③ 실패는 복사를 되돌려 겹침을 막는다.
// 서버 길은 기존 것만(노트 칸 수정·기록 줄 더하기·휴지통). 되돌리기 = 합칠 식물 되살리기 + 옛 줄 되살리기(없으면 다시 더하기) + 복사한 줄 휴지통.
import {readNoteDoc, saveNoteProps} from './basket-data.js';
import {listNoteTimeline, addNoteTimeline, trashNoteTimeline, restoreNoteTimeline} from './note-timeline-data.js';
import {trashSubnotes} from './basket-record-delete.js';
import {notify} from './small-notice.js';
import {openBottomSheet} from './bottom-sheet.js';
import {photoElement} from './diary-data.js';
import {plantCover, coverOff} from './note-timeline-model.mjs';
import {noteLineTitle} from './note-tree.mjs';

const empty = v => v == null || v === '' || (Array.isArray(v) && !v.length);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const bodyOf = r => ({day: r.day, marks: r.marks || [], nums: r.nums || {}, memo: r.memo || null, photo_files: r.photo_files || [], pieces: r.pieces || null});

/** 계산만: 이 식물(keep)에 합칠 식물(from)의 사진 연결과 빈 칸을 더한 값. 겹치는 칸은 이 식물 값 그대로, skip = 번호처럼 식물마다 다른 칸. */
export function joinFill(keep, from, skip = []) {
  const have = Array.isArray(keep?.attachments) ? keep.attachments : [], ids = new Set(have.map(f => f?.drive_file_id));
  const add = (Array.isArray(from?.attachments) ? from.attachments : []).filter(f => f?.drive_file_id && !ids.has(f.drive_file_id));
  const props = {...(keep?.props || {})}; let changed = false;
  for (const [k, v] of Object.entries(from?.props || {})) if (!skip.includes(k) && empty(props[k]) && !empty(v)) { props[k] = v; changed = true; }
  // 합칠 식물에서 대표에서 뺀 번호(기록에서 지운 사진)는 따라온다 — 안 그러면 지운 사진이 이 식물 대표로 되살아난다.
  const off = new Set(coverOff(from)), moved = add.map(f => f.drive_file_id).filter(x => off.has(x));
  const metadata = moved.length ? {...(keep?.metadata || {}), plant_cover_off: [...new Set([...coverOff(keep), ...moved])]} : null;
  return {attachments: [...have, ...add], added: add.length, props: changed ? props : null, metadata};
}

async function saveFiles(id, row, files, metadata, rt) {
  const saved = await rt.api(`/rest/v1/app_notes?id=eq.${encodeURIComponent(id)}&updated_at=eq.${encodeURIComponent(row.updated_at)}&select=id,updated_at,attachments,props,metadata`,
    {method: 'PATCH', prefer: 'return=representation', body: {attachments: files, ...(metadata ? {metadata} : {}), updated_at: new Date().toISOString()}, singleFlight: false});
  if (!Array.isArray(saved) || saved.length !== 1) throw Object.assign(new Error('식물이 그사이 바뀌었어요. 다시 열어 주세요.'), {code: 'note_changed'});
  return saved[0];
}

/**
 * @param {{keep: object, from: object, skip?: string[], keepName: string, fromName: string, rt: object, onKeep?: (row:object)=>void, onDone?: ()=>void}} o
 * @returns {Promise<{ok:boolean, moved?:number}>}
 */
export async function joinPlants({keep, from, skip = [], keepName, fromName, rt, onKeep = () => {}, onDone = () => {}}) {
  const fail = message => { notify(message, {error: true, record: false}); return {ok: false}; };
  let rows, nowKeep, nowFrom;
  try { [rows, nowKeep, nowFrom] = await Promise.all([listNoteTimeline(from.id, rt), readNoteDoc(keep.id, rt), readNoteDoc(from.id, rt)]); }
  catch { return fail('식물을 읽지 못했어요. 다시 시도해 주세요.'); }
  if (!nowKeep || !nowFrom || rows === null) return fail('식물을 찾지 못했어요.');
  const plan = joinFill(nowKeep, nowFrom, skip);
  try {
    let row = nowKeep;
    if (plan.added) row = {...row, ...await saveFiles(keep.id, row, plan.attachments, plan.metadata, rt)};
    if (plan.props && !same(plan.props, row.props)) row = {...row, ...await saveNoteProps(keep.id, {props: plan.props, version: row.updated_at}, rt)};
    onKeep(row);
  } catch (e) { return fail(e?.message || '사진과 칸을 모으지 못했어요.'); }
  const copies = [], old = [...rows].sort((a, b) => (a.day === b.day ? String(a.created_at || '').localeCompare(String(b.created_at || '')) : a.day.localeCompare(b.day)));
  const undoCopies = () => Promise.allSettled(copies.map(c => trashNoteTimeline(c.copy.id, rt)));
  try { for (const r of old) copies.push({src: r, copy: await addNoteTimeline(keep.id, bodyOf(r), rt)}); }
  catch (e) { await undoCopies(); return fail(e?.message || '기록을 옮기지 못했어요. 사진과 칸은 모아 두었어요.'); }
  const gone = await Promise.allSettled(copies.map(c => trashNoteTimeline(c.src.id, rt)));
  if (gone.some(g => g.status === 'rejected')) {
    await Promise.allSettled(copies.filter((c, i) => gone[i].status === 'fulfilled').map(c => restoreNoteTimeline(c.src.id, rt))); await undoCopies();
    return fail('기록을 옮기지 못했어요. 사진과 칸은 모아 두었어요.');
  }
  const back = async () => { // 기록 줄 되돌리기: 옛 줄 되살리고(그새 사라졌으면 같은 내용으로 다시 더함), 복사한 줄은 휴지통으로
    for (const c of copies) { try { await restoreNoteTimeline(c.src.id, rt); } catch { await addNoteTimeline(from.id, bodyOf(c.src), rt); } }
    await Promise.allSettled(copies.map(c => trashNoteTimeline(c.copy.id, rt)));
  };
  const result = await trashSubnotes([from.id], {rt, text: () => `${keepName}에 합쳤어요. 기록 ${copies.length}개를 옮기고 합친 식물은 휴지통으로 옮겼어요.`, onRestored: async () => { await back(); onDone(); }}).catch(() => ({status: 'failed'}));
  if (result.status !== 'deleted') { await back(); return fail('합친 식물을 휴지통으로 옮기지 못했어요. 기록은 그대로 두었어요.'); }
  onDone();
  return {ok: true, moved: copies.length};
}

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
/** 합칠 식물 선택하는 판: others = 선택할 수 있는 식물(이 식물·지난 식물·길에서 본 식물 뺀 것), subOf(note) = 줄 아래 글. 고르면 onJoin(그 식물). */
export function openJoinSheet({keepName, others, subOf = () => '', trigger = null, rt, onJoin}) {
  if (!others.length) { notify('합칠 다른 식물이 없어요.', {record: false}); return; }
  let chosen = null, busy = false;
  const html = `<div class="bottom-sheet-head lw-form-head"><b>${esc(keepName)}에 합치기</b><button type="button" class="icon-btn" data-lj-close aria-label="닫기">✕</button><button type="button" class="primary" data-lj-save disabled>합치기</button></div>`
    + '<input type="search" class="lp-join-find" data-lj-find placeholder="식물 찾기" aria-label="식물 찾기" autocomplete="off" enterkeyhint="search">'
    + '<p class="lp-when" data-lj-hint>합칠 식물의 기록·사진을 이 식물로 옮기고, 합칠 식물은 휴지통으로 가요.</p>'
    + `<div class="lp-merge" role="group" aria-label="합칠 식물 선택">${others.map(n => `<div class="lp-merge-item" data-lj-item="${esc(n.id)}"><button type="button" class="row-act lp-merge-row" data-lj-pick="${esc(n.id)}" aria-pressed="false"><span class="lp-merge-pic"></span><span class="lp-merge-text"><b>${esc(noteLineTitle(n))}</b><span>${esc(subOf(n))}</span></span></button></div>`).join('')}</div>`;
  const q = x => sheet.panel.querySelector(x);
  const sheet = openBottomSheet({id: 'lifeJoinSheet', className: 'lw-sheet', label: '식물 합치기', html, trigger, host: document.querySelector('#appView') || document.body, onClick: b => {
    if (b.matches('[data-lj-close]')) void sheet.close();
    else if (b.matches('[data-lj-save]')) { if (!chosen || busy) return; busy = true; q('[data-lj-save]').disabled = true; void sheet.close({focus: false}).then(() => onJoin(chosen)); }
    else if (b.dataset.ljPick && !busy) {
      chosen = chosen === b.dataset.ljPick ? null : b.dataset.ljPick;
      for (const x of sheet.panel.querySelectorAll('[data-lj-pick]')) x.setAttribute('aria-pressed', String(x.dataset.ljPick === chosen));
      q('[data-lj-save]').disabled = !chosen;
    }
  }});
  q('[data-lj-find]').addEventListener('input', e => { const t = e.target.value.trim().toLowerCase(); for (const it of sheet.panel.querySelectorAll('[data-lj-item]')) { const n = others.find(o => o.id === it.dataset.ljItem); it.hidden = !!t && !noteLineTitle(n).toLowerCase().includes(t); } });
  for (const n of others) {
    const file = plantCover(n);
    if (file) q(`[data-lj-pick="${CSS.escape(n.id)}"] .lp-merge-pic`).append(photoElement(n, file, 'small', {label: file.file_name || '사진', rt, link: false, lazy: true}));
  }
}
