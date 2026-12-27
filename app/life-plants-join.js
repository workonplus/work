// 식물 한 그루를 다른 식물에 통째로 합치기(요청 4892 뒤 사용자 요청 '개별 기록 말고 그 식물 전체를 합치는건 안돼?').
// 지키는 것: 기록과 사진은 어느 순간에 끊겨도 적어도 한 식물에 보인다. 요청의 답이 아니라 서버를 다시 읽은 상태로 판단한다(반영되고 답만 못 받는 일이 있다).
// ① 합칠 식물의 사진 연결·메모·빈 칸·빈 정보를 이 식물에 더함 → ② 기록 줄을 이 식물에 복사(줄의 노트 칸은 서버가 못 바꾸게 막혀 있어 '옮기기' = 복사 + 옛 줄 휴지통)
// → ③ 옛 줄 휴지통, 합칠 식물에 남은 줄이 없는지 다시 읽음 → ④ 합칠 식물 휴지통. ①②는 더하기뿐이다.
// 되돌리기·실패는 모두 putBack 하나: 옛 줄을 되살린 뒤 다시 읽어 '합칠 식물에 보이는 것이 확인된 줄'의 복사본만 치운다. 확인하지 못한 줄은 복사본을 남긴다(겹칠 수는 있어도 사라지지 않음).
// 이어 하기(요청 4989번 ①): 복사를 시작하기 전에 이 식물에 표시(metadata.plant_join = {from, after})를 적어 둔다. after = 그때 이 식물에 있던 기록 줄 가운데 가장 늦게 만든 때(서버 시각).
// 창이 닫히거나 끊겨서 복사본이 이 식물에 남은 채로 같은 식물을 다시 합치면, 표시 뒤에 생긴 줄 가운데 내용이 같은 것을 '이미 옮긴 줄'로 보고 다시 더하지 않는다(같은 기록이 두 번 보이지 않게).
// 표시는 합치기가 끝나면 지운다. 되돌리지 못해 복사본이 남은 동안에는 남겨 둔다(다음에 이어 하게).
// 서버 길은 기존 것만(노트 칸 수정·기록 줄 더하기·휴지통).
import {readNoteDoc, saveNoteProps, setNotePlant} from './basket-data.js';
import {stampDoc} from './note-doc.mjs';
import {listNoteTimeline, addNoteTimeline, trashNoteTimeline, restoreNoteTimeline} from './note-timeline-data.js';
import {trashSubnotes} from './basket-record-delete.js';
import {notify} from './small-notice.js';
import {openBottomSheet} from './bottom-sheet.js';
import {photoElement} from './diary-data.js';
import {plantCover, coverOff} from './note-timeline-model.mjs';
import {noteLineTitle} from './note-tree.mjs';
import {readInfo, joinInfo} from './life-plant-info-model.mjs';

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

/** 합칠 식물의 본문 메모를 이 식물 메모 끝에 이은 값({raw_text, doc?}), 이을 것이 없거나 이미 이어져 있으면 null. 서식 있는 글이 한쪽이라도 있으면 서식째 잇는다. */
export async function joinMemo(keep, from) {
  const own = String(keep?.raw_text || ''), add = String(from?.raw_text || '').trim();
  if (!keep?.doc && !from?.doc) {
    if (!add || `\n${own}\n`.includes(`\n${add}\n`)) return null;
    return {raw_text: own.trim() ? `${own.trimEnd()}\n\n${add}` : add};
  }
  const [{appendDoc, listDocOf}, {toPlain}] = await Promise.all([import('./family-note-send.mjs'), import('./ed-text.mjs')]);
  const mine = listDocOf(keep), more = appendDoc(null, listDocOf(from)); if (!more) return null;
  if (JSON.stringify(mine?.doc?.content || []).includes(JSON.stringify(more.doc.content).slice(1, -1))) return null;
  const doc = appendDoc(mine, more);
  return {doc, raw_text: toPlain(doc)};
}

// 이어 하기 표시. mark = 이번에 적을 표시, 이미 같은 식물로 적힌 표시가 있으면 그것(앞서 끊긴 합치기)을 그대로 쓴다.
const JOIN_MARK = 'plant_join';
const stamp = r => String(r?.created_at || '');
export function joinMark(keep, fromId, had) {
  const old = keep?.metadata?.[JOIN_MARK];
  if (old && typeof old === 'object' && old.from === fromId && typeof old.after === 'string') return {mark: old, resumed: true};
  return {mark: {from: fromId, after: (had || []).map(stamp).sort().at(-1) || ''}, resumed: false};
}
/** 앞서 끊긴 합치기가 이 식물에 남긴 복사본 찾기: 표시 뒤에 생긴 줄 가운데 합칠 식물의 줄과 내용이 같은 것을 하나씩 짝짓는다. 돌려줌 = Map(옛 줄 id → 이 식물의 줄). */
export function earlierCopies(rows, had, mark) {
  const free = (had || []).filter(x => stamp(x) > mark.after), out = new Map();
  for (const r of rows) {
    const at = free.findIndex(x => same(bodyOf(x), bodyOf(r)));
    if (at >= 0) out.set(r.id, free.splice(at, 1)[0]);
  }
  return out;
}

// 사진 연결·메모를 읽은 판 그대로일 때만 한 번에 저장한다.
async function saveKeep(row, body, rt) {
  const saved = await rt.api(`/rest/v1/app_notes?id=eq.${encodeURIComponent(row.id)}&updated_at=eq.${encodeURIComponent(row.updated_at)}&select=id,updated_at,attachments,props,metadata`,
    {method: 'PATCH', prefer: 'return=representation', body: {...body, ...(body.doc ? {doc: stampDoc(body.doc)} : {}), updated_at: new Date().toISOString()}, singleFlight: false}); // 본문을 보낼 때는 블록 세대 표시
  if (!Array.isArray(saved) || saved.length !== 1) throw Object.assign(new Error('note_changed'), {code: 'note_changed'});
  return saved[0];
}

// 그 식물에 지금 보이는 기록 줄. 읽지 못했으면 null(모름).
const liveRows = async (id, rt) => { try { return await listNoteTimeline(id, rt); } catch { return null; } };

/** 옛 줄을 합칠 식물(fromId)에 되돌린다. copies = [{src: 옛 줄, copy: 이 식물의 복사본}]. 돌려줌 = 되돌아온 것을 확인하지 못해 복사본을 이 식물에 남긴 줄 수. */
export async function putBack(copies, fromId, rt) {
  if (!copies.length) return 0;
  await Promise.allSettled(copies.map(c => restoreNoteTimeline(c.src.id, rt)));
  const rows = await liveRows(fromId, rt); if (!rows) return copies.length;
  const live = new Set(rows.map(r => r.id)), safe = [];
  for (const c of copies) {
    if (live.has(c.src.id)) { safe.push(c); continue; }
    try { await addNoteTimeline(fromId, bodyOf(c.src), rt); safe.push(c); } catch { /* 되돌리지 못한 줄: 복사본을 남긴다 */ } // 옛 줄이 이미 사라졌으면 같은 내용으로 다시 더한다
  }
  await Promise.allSettled(safe.map(c => trashNoteTimeline(c.copy.id, rt)));
  return copies.length - safe.length;
}

/**
 * @param {{keep: object, from: object, skip?: string[], keepName: string, fromName: string, rt: object, onKeep?: (row:object)=>void, onDone?: ()=>void}} o
 * @returns {Promise<{ok:boolean, moved?:number}>}
 */
export async function joinPlants({keep, from, skip = [], keepName, fromName, rt, onKeep = () => {}, onDone = () => {}}) {
  const fail = message => { notify(message, {error: true, record: false}); return {ok: false}; };
  const stopped = left => { onDone(); return fail(left ? `합치지 못했어요. 기록 ${left}개는 ${keepName}에 남아 있어요.` : '기록을 옮기지 못했어요. 사진과 칸은 모아 두었어요.'); };
  let rows, had, nowKeep, nowFrom;
  try { [rows, had, nowKeep, nowFrom] = await Promise.all([listNoteTimeline(from.id, rt), listNoteTimeline(keep.id, rt), readNoteDoc(keep.id, rt), readNoteDoc(from.id, rt)]); }
  catch { return fail('식물을 읽지 못했어요. 다시 시도해 주세요.'); }
  if (!nowKeep || !nowFrom || rows === null || had === null) return fail('식물을 찾지 못했어요.');
  // ① 모으기(더하기만) + 이어 하기 표시. gathered = 되돌려도 이 식물에 남는 것(되돌릴 때 알린다).
  const plan = joinFill(nowKeep, nowFrom, skip), {mark, resumed} = joinMark(nowKeep, from.id, had), gathered = [];
  let row = nowKeep;
  try {
    const memo = await joinMemo(nowKeep, nowFrom);
    const metadata = {...(nowKeep.metadata || {}), ...(plan.metadata || {}), [JOIN_MARK]: mark};
    if (plan.added || memo || !resumed) { row = {...row, ...await saveKeep(row, {...(plan.added ? {attachments: plan.attachments} : {}), metadata, ...(memo || {})}, rt)}; onKeep(row); }
    if (plan.added) gathered.push('사진 연결'); if (memo) gathered.push('메모');
    if (plan.props && !same(plan.props, row.props)) { row = {...row, ...await saveNoteProps(keep.id, {props: plan.props, version: row.updated_at}, rt)}; onKeep(row); gathered.push('채운 칸'); }
    if (joinInfo(readInfo(nowKeep), readInfo(nowFrom))) { row = {...row, metadata: (await setNotePlant(nowKeep, cur => joinInfo(readInfo({metadata: {plant: cur}}), readInfo(nowFrom)), rt)).metadata}; onKeep(row); gathered.push('채운 정보'); }
  } catch (e) { return fail(e?.code === 'note_changed' ? '식물이 그사이 바뀌었어요. 다시 열어 주세요.' : '사진과 칸을 모으지 못했어요. 다시 시도해 주세요.'); }
  // ② 복사
  const copies = [], old = [...rows].sort((a, b) => (a.day === b.day ? String(a.created_at || '').localeCompare(String(b.created_at || '')) : a.day.localeCompare(b.day)));
  const earlier = resumed ? earlierCopies(old, had, mark) : new Map(); // 앞서 끊긴 합치기가 이미 옮겨 둔 줄은 다시 더하지 않는다
  for (const r of old) {
    if (earlier.has(r.id)) { copies.push({src: r, copy: earlier.get(r.id)}); continue; }
    try { copies.push({src: r, copy: await addNoteTimeline(keep.id, bodyOf(r), rt)}); }
    catch { // 더해졌는데 답만 못 받은 줄이 있으면 그것도 함께 치운다(옛 줄은 아직 그대로다)
      const known = new Set([...had, ...copies.map(c => c.copy)].map(x => x.id)), stray = (await liveRows(keep.id, rt) || []).find(x => !known.has(x.id) && same(bodyOf(x), bodyOf(r)));
      return stopped(await putBack(stray ? [...copies, {src: r, copy: stray}] : copies, from.id, rt));
    }
  }
  // ③ 옛 줄 휴지통 → 합칠 식물에 보이는 줄이 하나도 없을 때만 다음으로(그사이 다른 기기가 더한 줄도 여기서 걸린다)
  await Promise.allSettled(copies.map(c => trashNoteTimeline(c.src.id, rt)));
  const left = await liveRows(from.id, rt);
  if (!left || left.length) return stopped(await putBack(copies, from.id, rt));
  // ④ 합칠 식물 휴지통
  const isLive = async () => { try { return !!await readNoteDoc(from.id, rt); } catch { return null; } }; // null = 모름
  const done = `${keepName}에 합쳤어요. 기록 ${copies.length}개를 옮기고 합친 식물은 휴지통으로 옮겼어요.`;
  // 되돌리기: 합친 식물이 정말 되살아났을 때만 기록을 돌려보낸다(휴지통에 있는 식물로 보내면 안 보인다).
  // 되돌려도 이 식물에 모아 둔 사진 연결·메모·채운 칸은 그대로다(더하기만 했고, 어느 것이 합친 식물에서 왔는지 따로 적어 두지 않는다) → 한 줄로 알린다(요청 4989번 ②).
  const stays = gathered.join('·');
  const undo = async () => {
    const kept = await isLive() ? await putBack(copies, from.id, rt) : copies.length; onDone();
    const text = [kept ? `기록 ${kept}개는 ${keepName}에 남아 있어요.` : '', stays ? `${keepName}에 모아 둔 것(${stays})은 그대로 있어요.` : ''].filter(Boolean).join(' ');
    if (text) notify(text, {error: !!kept, record: false});
  };
  // 이어 하기 표시 지우기(끝났을 때만). 못 지워도 합치기는 끝난 것이다 — 남은 표시는 같은 식물을 다시 합칠 때만 읽힌다.
  const unmark = async () => { try { const now = await readNoteDoc(keep.id, rt); if (now?.metadata?.[JOIN_MARK]) { const {[JOIN_MARK]: _, ...rest} = now.metadata; onKeep({...now, ...await saveKeep(now, {metadata: rest}, rt)}); } } catch { /* 그대로 둔다 */ } };
  const result = await trashSubnotes([from.id], {rt, text: () => done, onRestored: undo}).catch(() => ({status: 'failed'}));
  if (result.status === 'stale') return {ok: false}; // 로그인이 바뀜: 기록은 이 식물에 그대로
  if (result.status !== 'deleted') {
    const live = await isLive();
    if (live === false) { await unmark(); notify(done, {record: false}); } // 휴지통으로 갔는데 답만 못 받음
    else if (live) { const kept = await putBack(copies, from.id, rt); onDone(); return fail(kept ? `합치지 못했어요. 기록 ${kept}개는 ${keepName}에 남아 있어요.` : '합친 식물을 휴지통으로 옮기지 못했어요. 기록은 그대로 두었어요.'); }
    else { onDone(); return fail(`${fromName} 상태를 확인하지 못했어요. 기록은 모두 ${keepName}에 있어요.`); }
  }
  if (result.status === 'deleted') await unmark();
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
    + '<p class="lp-when" data-lj-hint>합칠 식물의 기록·사진·메모를 이 식물로 옮기고, 정보는 빈 칸만 채워요. 합칠 식물은 휴지통으로 가요.</p>'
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
