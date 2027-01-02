// 습관 › 근력 운동의 그날 내용(사용자 요청 12/25, 원장 HAB-운동내용, 설계 docs/design/habit-note.md).
// 저장 자리 = 노트 한 장(app_notes kind 'note', metadata.habit = {track, day}, 노트 날짜 = 그날). 새 표·칸 없음 — 노트의 글·서식·사진·휴지통·백업·전체 찾기를 그대로 쓴다.
// 노트 목록·보드·고르기에는 섞이지 않는다(life-folders.mjs splitLife가 '생활' 것으로 가름). 전체 찾기·노트 찾기에서는 찾아지고, 누르면 습관 화면이 이 창을 연다(requestLifeOpen).
// 쓰는 창 = 노트의 큰 쓰기 창 그대로(ed-window.js openEdWindow, 쓰는 대로 저장 auto). 편집기를 새로 만들지 않는다.
// - 한 습관의 하루에 한 장: 노트 번호를 (작업공간·습관·날짜)에서 정해, 두 기기가 함께 처음 적어도 둘이 생기지 않는다(서버가 409로 거절 → 있던 것을 읽음).
//   휴지통에 간 장의 번호는 서버가 계속 쥐고 있어 다음 번호로 넘어간다. 되살려 같은 날에 두 장이 되면 두 줄로 보인다(아무것도 지우지 않음).
// - 다 지운 글은 저장하지 않는다. 다 지운 채 닫으면 그 장을 휴지통으로 — [되돌리기]가 지우기 전 글을 되살린다.
// - 창은 바로 닫히고 하던 저장(글·사진·넣는 중인 운동)은 뒤에서 끝난다(closing). 그사이 같은 날을 다시 열면 끝난 뒤에 연다.
// - 홈 습관 줄의 근력 칩은 같은 것을 칩 아래 칸에서 연다(open의 place, habit-day-box.js) — 읽기·쓰기·휴지통 길은 이 파일 하나.
// - [운동 넣기](habit-sets.js): 글 안의 운동 한 줄 = 기록 줄(sets) 하나. 내용을 휴지통으로 보내면 그 줄들도 함께 가고, 되돌리면 함께 돌아온다.
// 이 파일은 습관 화면(home-repeat.js)이 시트·화면을 열 때만 불러온다. 그리기는 home-repeat.js·habit-view.mjs가 맡는다. 기기 저장 없음.
import {createNoteDoc, readNoteDoc, saveNoteDoc} from './basket-data.js';
import {sameValue, askMine} from './save-guard.mjs';
import {isDuplicate, trashEntry, restoreEntry} from './repeat-data.js';
import {oldSetsLine, noteLineHtml} from './habit-view.mjs';
import {isDay} from './repeat-model.mjs';
import {isHabitNote} from './life-folders.mjs';
import {deleteNoteOriginal} from './basket-record-delete.js';
import {notify} from './small-notice.js';
import {freshRead} from './quick-act.js';
import {keepMine, dropMine} from './kept-mine.js';
import {createWorkouts, workoutIds, workoutText, WORKOUT} from './habit-sets.js';
import {readRows} from './page-reads.mjs';
import {noteShut, lockReady, askNoteLock} from './source-lock.js';

const enc = encodeURIComponent;
const wsOf = rt => rt.context.read()?.workspace?.id || '';
const LIST_FIELDS = 'id,created_at,raw_text,metadata', LINE_MAX = 120, IDS_MAX = 20;
export const firstLine = text => [...(String(text ?? '').split(/\r?\n/).map(v => v.trim()).find(Boolean) || '')].slice(0, LINE_MAX).join('');
const rowOf = n => ({id: n.id, track: n.metadata.habit.track, day: n.metadata.habit.day, line: firstLine(n.raw_text), at: n.created_at || '', place: {metadata: {folder_id: n.metadata.folder_id ?? null, folder: n.metadata.folder ?? null}}});
const order = (a, b) => b.day.localeCompare(a.day) || a.at.localeCompare(b.at) || a.id.localeCompare(b.id);

// 이 작업공간의 내용 줄 전부(최신 날짜 먼저). 서식은 받지 않는다.
export async function readHabitNotes(rt) {
  const rows = await readRows(rt, `/rest/v1/app_notes?workspace_id=eq.${enc(wsOf(rt))}&kind=eq.note&metadata->habit=not.is.null&select=${LIST_FIELDS}&order=occurred_at.desc,id.desc`, {options: {singleFlight: false}});
  return rows.filter(n => isHabitNote(n) && isDay(n.metadata.habit.day)).map(rowOf).sort(order);
}
// (작업공간·습관·날짜·차례) → 노트 번호(uuid 모양).
export async function habitNoteId(ws, track, day, n = 0) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`habit-note|${ws}|${track}|${day}|${n}`))).slice(0, 16);
  hash[6] = (hash[6] & 0x0f) | 0x50; hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = [...hash].map(b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
// 글자도 없고 사진·표 같은 것도 없는 글.
const WORDS = new Set(['doc', 'paragraph', 'heading', 'text', 'hard_break', 'bullet_list', 'ordered_list', 'list_item', 'blockquote']);
const onlyWords = node => !node || typeof node !== 'object' || (WORDS.has(node.type) && (node.content || []).every(onlyWords));
export const isBlank = (value, text) => !String(text ?? '').trim() && onlyWords(value?.doc);
const dayTitle = day => `${+day.slice(5, 7)}월 ${+day.slice(8)}일`;

// 근력 운동 내용 줄: 보는 달에 한 날·내용이 있는 날(최신 먼저, 이 달이면 오늘은 늘), 그 아래 앞 달들의 내용. 내용이 없는 날은 id ''.
export const NOTES_MORE = 20;
export function noteLines(H, month, today) {
  const by = new Map(); for (const n of H.notes || []) { if (!by.has(n.day)) by.set(n.day, []); by.get(n.day).push(n); }
  const inM = d => d.slice(0, 7) === month && d <= today;
  const days = [...new Set([...H.done, ...Object.keys(H.old), ...by.keys(), ...(inM(today) ? [today] : [])])].filter(inM).sort().reverse();
  const before = [...by.keys()].filter(d => d.slice(0, 7) < month).sort().reverse();
  return [...days, ...before].flatMap(day => by.get(day) || [{id: '', day, line: ''}]);
}
export function noteListHtml(H, month, today, id, more = 0) {
  const rows = noteLines(H, month, today), cut = Math.max(NOTES_MORE * (more + 1), rows.filter(n => n.day.slice(0, 7) === month).length);
  return `${rows.slice(0, cut).map(n => noteLineHtml(H, n, today, id)).join('')}${rows.length > cut ? '<button type="button" class="row-act" data-hv-notes-more>더 보기</button>' : ''}`;
}

// ctx(home-repeat.js가 준다): {rt, scope(), S(습관·기록 상태 — 여기서는 운동 줄만 얹고 뺀다), today(), days: Map(습관 → 카드 줄의 날), checkOf(id, day), paint(id, day, on): 칠하기 표시만, send(id, day): 칠하기 저장,
//   saveFail(what, retry), changed(): 다시 그리기, leave() → Promise<돌아오기 함수>}
export function createHabitNotes(ctx) {
  const {rt, S} = ctx, trackOf = id => S.tracks.find(t => t.id === id);
  let rows = null, failed = false, owner = '', run = 0, opening = false;
  const closing = new Map(), kept = new Map(), keyOf = (id, day) => `habit-note:${id}:${day}`; // closing: 닫은 창의 남은 저장, kept: 저장하지 못한 창의 다시 저장(알림 줄과 짝)
  const put = note => { if (!rows || !isHabitNote(note)) return; rows = [...rows.filter(r => r.id !== note.id), rowOf(note)].sort(order); };
  const drop = id => { rows = rows?.filter(r => r.id !== id) || null; };

  // 겹쳐 읽으면 가장 나중 읽기만 쓴다. 앞 읽기를 기다리던 곳도 그 나중 읽기까지 기다린다(옛 목록으로 열어 있는 내용을 빈칸으로 보이지 않게).
  let latest = null;
  const load = () => latest = read(++run);
  async function read(mine) {
    const who = ctx.scope();
    if (owner !== who) { rows = null; owner = who; }
    await lockReady();
    let got = null; try { got = await freshRead(() => readHabitNotes(rt), {on: /\/app_(notes|trash_restore)$/}); } catch { /* 아래에서 실패로 */ }
    if (mine !== run) return latest;
    if (who !== ctx.scope()) return;
    failed = !got; if (got) rows = got;
    ctx.changed();
  }
  // 한 습관의 내용 줄. 아직 모르면 null. SEC-기능PIN잠금: 잠근 노트 폴더에 있는 내용은 줄을 빼지 않고(빈 날로 보여 또 만들지 않게) '잠김'으로 준다. 그릴 때마다 묻는다.
  const of = id => (owner === ctx.scope() && rows ? rows.filter(r => r.track === id).map(r => (noteShut(r.place) ? {...r, line: '잠김', locked: true} : r)) : null);
  // 열어 둔 내용이 잠기면 닫는다(쓰던 글은 닫으며 저장한다). 줄은 다시 그린다.
  let shown = null; // {handle, w, place}
  window.addEventListener('kptu:feature-lock-changed', () => {
    if (shown?.handle && !shown.handle.closed && shown.w.note && noteShut(shown.w.note)) { if (shown.place) shown.place.leave(); else shown.handle.close(); }
    ctx.changed();
  });

  // 내용을 적은 날은 저절로 한 날이 된다. 못 넣으면 표시를 되돌리고 [다시 시도].
  async function ensurePainted(id, day) {
    if (ctx.checkOf(id, day) || !trackOf(id)) return;
    ctx.paint(id, day, true);
    const {ok, last} = await ctx.send(id, day);
    if (ok || !last) return;
    ctx.paint(id, day, false);
    ctx.saveFail('한 날 칠하기를', () => void ensurePainted(id, day));
  }
  const putEntry = row => { S.entries = [...S.entries.filter(e => e.id !== row.id), row]; };
  const dropEntry = id => { S.entries = S.entries.filter(e => e.id !== id); };

  // 그날의 노트 한 장을 쓰고 고치는 길(창 하나에 하나). 저장은 창(ed-window auto)이 차례로 부른다.
  function writer(track, day, first, textOf = (value, text) => text) {
    let cur = first, blank = false, stopped = false; // stopped: 다른 곳에서 바뀐 글을 덮지 않기로 했다 — 사람이 [저장]을 누를 때만 다시 묻는다
    const title = `${track.name} ${+day.slice(5, 7)}.${+day.slice(8)}`;
    async function create(value, text) {
      for (let n = 0; n < IDS_MAX; n++) {
        const id = await habitNoteId(wsOf(rt), track.id, day, n);
        try { return {row: await createNoteDoc({id, title, raw_text: text, doc: value, day, habit: {track: track.id, day}}, rt)}; }
        catch (error) {
          // 답만 끊겼거나 이미 있는 번호: 서버의 그 장을 본다. 안 보이면(휴지통) 다음 번호, 아예 저장이 안 된 것이면 그 오류.
          const there = await readNoteDoc(id, rt);
          if (there) return {row: there, met: !sameValue(there.raw_text, text) || !sameValue(there.doc?.doc, value?.doc)};
          if (!isDuplicate(error)) throw error;
        }
      }
      throw new Error('내용을 저장하지 못했어요.');
    }
    const update = (value, text) => saveNoteDoc(cur.id, {title: cur.title || title, raw_text: text, doc: value, version: cur.updated_at}, rt);
    async function write(value, text, {ask}) {
      if (!cur) {
        const got = await create(value, text);
        cur = got.row;
        if (!got.met) return;
        if (!(await ask())) throw Object.assign(new Error('다른 곳에서 먼저 적은 내용이 있어 저장하지 않았어요.'), {code: 'note_changed'});
      }
      for (let turn = 0; ; turn++) {
        try { cur = {...cur, ...(await update(value, text))}; return; }
        catch (error) {
          if (error?.code !== 'note_changed' || turn > 4) throw error;
          const now = await readNoteDoc(cur.id, rt);
          if (!now) throw Object.assign(new Error('이미 삭제한 내용이에요.'), {code: 'note_missing'});
          // 글은 그대로인데 판만 옮겨졌으면(사진이 올라감) 그 판으로 이어 저장한다. 글이 바뀌었으면 묻는다.
          const same = sameValue(now.doc, cur.doc) && sameValue(now.raw_text, cur.raw_text);
          if (!same && !(await ask())) throw Object.assign(new Error('다른 곳에서 바뀌어 저장하지 않았어요.'), {code: 'note_changed'});
          cur = {...cur, ...now};
        }
      }
    }
    // 글 저장과 사진 자리 만들기는 한 줄로 선다(둘이 함께 첫 장을 만들지 않게).
    let line = Promise.resolve();
    const turnOf = work => { const mine = line.then(work); line = mine.catch(() => {}); return mine; };
    return {
      get note() { return cur; }, set note(v) { cur = v; }, get blank() { return blank; },
      async save(value, text, {ask, force = false} = {}) {
        blank = isBlank(value, text);
        text = textOf(value, text);
        if (blank) return {ok: true, message: ''}; // 다 지운 글은 쓰지 않는다(위 머리말)
        if (stopped && !force) return {ok: false, message: '다른 곳에서 바뀌어 저장하지 않았어요. [저장]을 누르면 내 글로 저장할지 물어요.'};
        try {
          await turnOf(() => write(value, text, {ask: ask || (async () => false)}));
          stopped = false; put(cur); void ensurePainted(track.id, day);
          return {ok: true, message: '저장했어요'};
        } catch (error) {
          stopped = error?.code === 'note_changed';
          return {ok: false, code: error?.code, message: stopped || error?.code === 'note_missing' ? error.message : '저장하지 못했어요. 이어 쓰면 다시 저장해요.'};
        }
      },
      // 사진·파일을 넣으려면 노트가 먼저 있어야 한다.
      ensure: (value, text) => turnOf(async () => { if (!cur) { cur = (await create(value, textOf(value, text))).row; put(cur); void ensurePainted(track.id, day); } return cur; }),
    };
  }

  // 그날 내용 창을 연다. id를 모르면(처음 적는 날) 서버에 그날 것이 있는지 한 번 보고 연다.
  // place(홈 칸): {alive(): 칸이 아직 열려 있나, open(창에 줄 것) → 창과 같은 모양의 handle}. 열 때마다 목록을 다시 읽는다(다른 화면·기기에서 적은 것이 빈칸으로 보이지 않게).
  async function open(trackId, day, id = '', opener = null, place = null) {
    const track = trackOf(trackId) || (id ? {id: trackId, name: '삭제한 습관'} : null), key = keyOf(trackId, day); if (!track || opening) return false; // 지운 습관의 내용도 전체 찾기에서 열린다
    if (closing.has(key)) {
      const at = window.KPTURouter?.current; opener?.setAttribute?.('aria-busy', 'true');
      await closing.get(key); opener?.removeAttribute?.('aria-busy');
      if (opening || at !== window.KPTURouter?.current || place?.alive() === false) return false; // 기다리는 사이 다른 창을 열었거나 다른 화면으로 갔다
      id ||= of(trackId)?.find(r => r.day === day)?.id || '';
    }
    opening = true; opener?.setAttribute?.('aria-busy', 'true');
    let back = null;
    try {
      const listed = place ? load() : null;
      const [body, win, upl, links, schema, {toPlain}] = await Promise.all([import('./note-body.js'), import('./ed-window.js'), import('./basket-upload.js'), import('./note-links.js'), import('./ed-schema.mjs'), import('./ed-text.mjs')]);
      if (kept.has(key) && await kept.get(key)(false)) dropMine(key); // 못 넣고 남은 글: 이제 저장되면 그 글로 연다. 아직 안 되면 알림 줄이 그대로 남는다
      await listed; if (place && failed) throw new Error('내용을 불러오지 못했어요.');
      const known = id || of(trackId)?.find(r => r.day === day)?.id || (of(trackId) ? '' : (await readHabitNotes(rt)).find(r => r.track === trackId && r.day === day)?.id) || '';
      const note = known ? await readNoteDoc(known, rt) : null;
      if (known && !note) { drop(known); ctx.changed(); notify('그 내용은 이미 삭제됐어요.', {error: true, record: false}); return false; }
      if (note) { await lockReady(); if (noteShut(note)) { ctx.changed(); if (place?.alive() !== false) askNoteLock(opener); return false; } }
      let handle = null;
      const sets = createWorkouts({rt, track, day, put: putEntry, drop: dropEntry, changed: () => void handle?.saveNow?.(), handle: () => handle});
      const setsKnown = await sets.load().then(() => true, () => false);
      if (place?.alive() === false) return false;
      const value = note ? await body.startValue(note) : schema.emptyDoc(), w = writer(track, day, note, (v, text) => workoutText(v, text, sets.dataOf)), name = `${track.name} ${dayTitle(day)}`;
      const letters = () => handle?.editor?.getText?.() || '';
      const upload = async (files, {more = false} = {}) => {
        const cur = await w.ensure(handle.editor.getValue(), letters());
        const batch = upl.createUploadBatch(cur.id, cur.attachments || []);
        batch.entries = [...files].map(file => ({file, kind: 'pending', label: '대기'}));
        const sent = await upl.uploadNoteFiles(cur.id, batch, {rt, photoText: more ? 'hold' : 'later'});
        const now = await readNoteDoc(cur.id, rt);
        if (now) w.note = {...w.note, attachments: now.attachments};
        const added = Array.isArray(sent?.added) ? sent.added : null;
        return added ? {attachments: w.note.attachments || [], added} : (w.note.attachments || []);
      };
      // 사진 부품은 노트 번호가 있어야 받는다: 아직 한 장이 없으면 먼저 만든다.
      const media = {getNote: () => w.note || {id: 'new', attachments: []}, upload, rt};
      const inText = workoutIds(value), old = sets.dayRows().filter(e => !inText.includes(e.id)).map(e => oldSetsLine(e.data)); // 글 안에 없는 옛 기록은 아래에 읽기로
      let foot = null;
      if (old.length) { foot = document.createElement('div'); foot.className = 'ed-window-old'; foot.dataset.habitOld = ''; for (const line of old) { const p = document.createElement('p'); p.textContent = line; foot.append(p); } }
      back = place ? () => {} : await ctx.leave();
      const ask = () => (handle && !handle.closed ? askMine(handle.element.querySelector('[data-edw-save]')) : Promise.resolve(false));
      handle = (place?.open || win.openEdWindow)({title: name, label: `${name} 내용`, doc: value, auto: true, limit: 100000, placeholder: '내용을 쓰세요', shortcuts: true, head: setsKnown ? sets.host : null, foot, remove: note ? {aria: `${name} 내용 삭제`} : null,
        photos: body.notePhotos(media), files: body.noteFiles(media), noteLinks: {...links.windowNoteLinks({rt, self: () => w.note?.id || ''}), own: {[WORKOUT]: sets.nodeView}},
        save: {aria: '내용 저장', run: ({value: next, text, last}) => w.save(next, text, {ask, force: last && !!handle && !handle.closed})},
        finish: sets.finish, kept: () => ({has: !!w.note, blank: w.blank}),
        onClose: result => { const home = result.leaving || result.silent ? null : afterBack(back), rest = closed(result, w, {key, name, home, sets, inText, toPlain}).catch(() => {}).finally(() => closing.delete(key)); closing.set(key, rest); }});
      if (!handle) { back(); return false; }
      shown = {handle, w, place};
      handle.ready.catch(() => {});
      return true;
    } catch { if (place?.alive() === false) return false; back?.(); notify('내용을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false}); return false; }
    finally { opening = false; opener?.removeAttribute?.('aria-busy'); }
  }
  // 창이 닫힌 뒤: 마지막 저장을 기다려 줄을 맞춘다. 다 지웠으면 휴지통, 저장하지 못했으면 쓴 글을 알림 줄로 남긴다.
  async function closed(result, w, {key, name, home, sets, inText, toPlain}) {
    const [end] = await Promise.all([result.done, home]); // 보던 습관 판이 돌아온 뒤에 알린다(알림이 판 아래로 깔리지 않게)
    if (sets.cut) notify('다 적지 않은 운동은 저장하지 않았어요.', {error: true, record: false});
    if (w.note && (result.removed || (w.blank && !sets.unsent.length))) { await remove(w.note.id, [...sets.made]); return; }
    ctx.changed();
    if (result.removed) return void await sets.trash([...sets.made]);
    if (!end.value) return; // 글이 뜨기 전에 닫았다: 바뀐 것이 없다
    let {ok, value} = end;
    // 글에서 뺀 운동은 기록 줄도 휴지통으로. 글을 저장하지 못했으면 그대로 둔다(서버의 글이 아직 가리킨다).
    const tidy = async () => { const now = new Set(workoutIds(value)); await sets.trash([...new Set([...inText, ...sets.made])].filter(id => !now.has(id))); ctx.changed(); };
    // 남은 것을 다시 저장한다. mine: 사람이 [내 글로 저장]을 눌렀다. 돌려줌: 모두 저장됐나.
    const again = async mine => {
      const {ids, edited} = await sets.resend(mine);
      if (ids.length) value = {...value, doc: {...value.doc, content: [...value.doc.content, ...ids.map(id => ({type: 'record_embed', attrs: {kind: WORKOUT, id}}))]}};
      if (ids.length || edited) ok = false; // 글에도 적어야 한다
      if (!ok) { ok = (await w.save(value, toPlain(value), {ask: async () => mine, force: mine})).ok; if (ok) await tidy(); }
      ctx.changed();
      if (ok && !sets.unsent.length) { kept.delete(key); return true; }
      keep(); return false;
    };
    // [버리기]: 저장된 글이 가리키지 않는 이번 운동 줄도 함께 치운다.
    const gone = () => { kept.delete(key); const there = new Set(workoutIds(w.note?.doc)); void sets.trash([...sets.made].filter(id => !there.has(id)), {quiet: true}).then(() => ctx.changed()); };
    const keep = () => { kept.set(key, again); keepMine(key, name, () => { void again(true); return true; }, {why: '저장이 안 돼', gone}); };
    if (ok) await tidy();
    if (!ok || sets.unsent.length) keep();
  }
  // 휴지통으로(묻지 않음, 알림 [되돌리기]). 칠한 날은 그대로 둔다.
  const together = new Map(); // 휴지통으로 보낸 내용 → 함께 보낸 운동 줄(되돌리면 함께 되살린다)
  async function remove(id, made = []) { // made: 이번 창에서 넣은 줄(글에 못 적혔어도 함께)
    const sets = [...new Set([...workoutIds((await readNoteDoc(id, rt).catch(() => null))?.doc), ...made])];
    const was = rows, gone = rows?.find(r => r.id === id);
    drop(id); ctx.changed();
    const r = await deleteNoteOriginal(id, {rt, trash: true, confirmed: true, movedText: gone ? `${dayTitle(gone.day)} 내용을 휴지통으로 옮겼어요.` : ''}).catch(() => null);
    if (r?.status === 'deleted' || r?.status === 'missing') {
      drop(id); ctx.changed(); // 삭제를 보내기 직전에 다시 읽은 목록에서도 뺀다
      const sent = [];
      for (const e of sets) await trashEntry(e, rt).then(() => { dropEntry(e); sent.push(e); }, () => {});
      if (sent.length) { together.set(id, sent); ctx.changed(); }
      return true;
    }
    if (rows && was) { rows = was; ctx.changed(); }
    notify(r?.message || '삭제하지 못했어요.', {error: true, record: false});
    return false;
  }
  // 누른 자리(달력 칸·내용 줄)에서: 그 칸의 날짜와 노트.
  const dayOfCell = el => el.dataset.hvNote || el.dataset.hvPaint || '';
  const noteOfCell = el => el.dataset.hvNoteId || of(el.dataset.repeatTrack)?.find(n => n.day === dayOfCell(el))?.id || '';
  async function openCell(el) {
    const day = dayOfCell(el); if (!day || day > ctx.today()) return;
    ctx.days.set(el.dataset.repeatTrack, day);
    await open(el.dataset.repeatTrack, day, noteOfCell(el), el);
  }
  // 전체 찾기·노트 찾기에서 온 한 장.
  async function openId(id) {
    const find = () => rows?.find(r => r.id === id);
    if (!find()) await load();
    const at = find();
    if (!at) { notify('그 내용을 찾지 못했어요. 휴지통에 있을 수 있어요.', {error: true, record: false}); return; }
    ctx.days.set(at.track, at.day);
    await open(at.track, at.day, id);
  }
  // 꾹 누르기·우클릭 메뉴. [노트로]는 그날 기록이 있을 때만(지금 그대로).
  const menuHtml = (el, note) => { const had = noteOfCell(el), locked = !!of(el.dataset.repeatTrack)?.find(n => n.id === had)?.locked, item = (key, word) => `<button type="button" class="row-act" data-repeat-menu-${key}>${word}</button>`;
    // 내용이 있는 날은 칸을 누르면 내용이 열리므로(HV8), 했음을 풀고 다시 남기는 것은 여기서 한다.
    return item('text', had ? '내용 열기' : '내용 적기') + note + (had ? item('paint', ctx.checkOf(el.dataset.repeatTrack, dayOfCell(el)) ? '했음 풀기' : '했음') + (locked ? '' : item('drop', '내용 삭제')) : ''); };
  // 닫은 창의 저장이 아직 가는 중이면 앱을 다시 열지 않고(최신화), 브라우저를 닫을 때는 한 번 묻는다.
  window.addEventListener('kptu:before-reload', e => { if (closing.size) e.preventDefault(); });
  window.addEventListener('beforeunload', e => { if (closing.size) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('kptu:basket-notes-restored', async () => {
    if (!rows) return;
    await load();
    for (const [id, sent] of together) {
      if (!rows?.some(r => r.id === id)) continue;
      together.delete(id);
      for (const e of sent) await restoreEntry(e, rt).then(putEntry, () => notify('운동 기록을 되살리지 못했어요. 내용을 열어 [되살리기]를 눌러 주세요.', {error: true, record: false}));
      ctx.changed();
    }
  });
  return {load, of, listHtml: noteListHtml, open, openCell, openId, removeCell: async el => { await closing.get(keyOf(el.dataset.repeatTrack, dayOfCell(el))); return remove(noteOfCell(el)); }, menuHtml, failed: () => failed, ready: () => owner === ctx.scope() && !!rows};
}
// 창이 제 뒤로가기 칸을 다 돌려준 다음에 부른다(그 전에 새 판을 열면 늦은 뒤로가기가 그 판을 닫는다).
function afterBack(fn) {
  return new Promise(done => {
    // 운동 폼이 펴진 채 닫으면 뒤로가기가 둘(폼·창) 온다: 창의 것이 올 때까지.
    const go = () => setTimeout(() => { if (window.KPTUMobileModalHistory?.leaving?.()) wait(); else { fn(); done(); } }, 0), wait = () => window.addEventListener('popstate', go, {once: true});
    if (history.state?.kptuOverlay === 'edWindow') wait(); else go();
  });
}
