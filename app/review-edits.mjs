// 돌아보기 고치기의 주인 한 곳(요청 4878). 화면(review-report.js)은 그리기만, 서버 길(review-report-data.js)은 읽고 쓰기만 한다.
// - 책(book) = 노트 하나. 서버에 저장돼 있는 보고서(saved) + 가는 중인 고침(jobs, 누른 차례) + 저장하지 못했거나 쓰는 중인 글 칸(cells). 다른 기간에 다녀와도 그대로 있다(화면 메모리만).
// - 고침(job) 하나는 제 책에 묶이고 '가는 중 → 됨/안 됨'을 스스로 든다. 값이 아니라 '그때의 보고서를 보고 고치는 법'(make)이라, 앞 고침이 실패하거나 다른 기기에서 바뀌어도 제 자리만 고친다.
// - 보이는 값 = saved 위에 jobs를 차례로 얹은 것. 실패하면 그 고침만 빠지므로 옛 값으로 되돌려 쓰는 일이 없다.
// - 답도 다시 읽기도 못 받은 저장은 '모름'(doubt)으로 적어 두고, 다음에 서버를 읽을 때 '어디에 무엇을 쓰려 했는지'로 판정한다. 들어가 있으면 그 칸은 그 자리를 고치는 칸이 되고, 더 쓸 것이 없으면 걷는다.
// - 새 문단 칸은 쓴 차례(ord)를 든다. 뒤에 쓴 것이 먼저 저장돼도 화면·서버의 차례는 쓴 순서다.
// - 되돌리기 기록은 누른 순간 올린다(저장이 끝난 뒤가 아니라). 되돌리기도 고침 하나라 같은 줄에 서고, 실패하면 기록이 제 차례로 돌아온다.
import {applyEdits, withEdit, themeKey, PARAS_MAX} from './review-report-model.mjs';

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const GONE = '테마가 빠져 저장하지 못했어요.', CHANGED = '그사이 바뀌어 그대로 두었어요.';
export const newThemeId = () => `u-${Math.random().toString(36).slice(2, 10)}`;
const dropped = report => report.edits?.['t-order']?.drop || [];

// ---- 고치는 법 ----
export const put = (key, value) => ({key, make:() => value});
// 덩어리 하나: work(지금 덩어리) → 새 덩어리(null = 고칠 것이 없음). create = 그 덩어리가 아직 없으면 만든다. back = 이 고침만 거꾸로 하는 법(뒤에 같은 덩어리의 다른 곳을 고쳤을 때).
export function themeEdit(id, work, {create = false, back = null, gone = GONE} = {}) {
  return {key:themeKey(id), theme:id, back, make:(report, shown) => {
    const th = shown.themes.find(t => t.id === id);
    if (!th && (!(create || id.startsWith('u-')) || dropped(report).includes(id))) throw new Error(gone);
    const next = work(th || {id, title:'', body:[]});
    return next ? {title:next.title, body:next.body} : undefined;
  }};
}
export const dropTheme = id => ({key:'t-order', make:(report, shown) => ({order:shown.themes.map(t => t.id).filter(x => x !== id), drop:[...new Set([...dropped(report), id])]})});
export const moveTheme = (id, to) => ({key:'t-order', make:(report, shown) => {
  const ids = shown.themes.map(t => t.id), from = ids.indexOf(id);
  return from < 0 ? undefined : {order:movedTo(ids, from, Math.min(to, ids.length - 1)), drop:dropped(report)};
}});
export const movedTo = (list, from, to) => { const next = [...list], [x] = next.splice(from, 1); next.splice(to, 0, x); return next; };
// 문단은 차례가 아니라 글로 찾는다(at = 먼저 볼 자리). was null = 새 문단, text '' = 빼기. 찾는 문단이 없어졌으면 덮지 않고 그 자리에 더한다.
export const findPara = (body, text, at) => (body[at]?.t === 'text' && body[at].text === text ? at : body.findIndex(x => x.t === 'text' && x.text === text));
export function setPara(body, {was, text, at, to}) {
  const i = was === null ? -1 : findPara(body, was, at);
  if (i >= 0) return text ? body.map((x, k) => (k === i ? {t:'text', text} : x)) : body.filter((_, k) => k !== i);
  if (!text || (was !== null && findPara(body, text, at) >= 0)) return body;
  if (body.filter(x => x.t === 'text').length >= PARAS_MAX) throw new Error(`문단은 ${PARAS_MAX}개까지예요.`);
  const next = [...body]; next.splice(was === null ? (to ? to(body) : body.length) : Math.min(at, body.length), 0, {t:'text', text}); return next;
}
// 글 칸 하나의 고침. spot = {kind:'h'|'b'|그 밖, id, key, at, was, text, create}
export function textEdit(spot) {
  const {kind, id, key, at, create} = spot;
  if (kind === 'h') return themeEdit(id, th => ({...th, title:spot.text}), {create, back:th => (th.title === spot.text ? {...th, title:spot.was} : null)});
  if (kind !== 'b') return put(key, spot.text);
  return themeEdit(id, th => ({...th, body:setPara(th.body, spot)}), {create, back:th => {
    if (spot.text && findPara(th.body, spot.text, at) < 0) return null;
    return {...th, body:spot.text ? setPara(th.body, {was:spot.text, text:spot.was || '', at}) : setPara(th.body, {was:null, text:spot.was, at})};
  }});
}

// ---- 주인 ----
// host = {write(note, key, make), read(note), inLine(work), changed(book, job), healed(book), refuse(job), hold({label, undo}), drop(entry), say(text, {entry, error}), hide(), here()}
export function createEdits(host) {
  const books = new Map();
  let tracks = [], seq = 0; // tracks = 되돌리기 기록에 올라 있는 고침(누른 차례)
  function open(period, note, report) {
    const book = books.get(note.id) || {id:note.id, kind:period.kind, from:period.from, period, note, saved:report, jobs:[], cells:new Set(), doubts:[], fresh:new Map() /* 새 문단: ord → {id, text} */};
    books.set(note.id, book); adopt(book, {note, report}); return book;
  }
  const adopt = (book, now) => { book.note = now.note; book.saved = now.report; resolve(book, now.report); };
  const nextOrd = () => ++seq;
  // 새 문단(ord)이 들어갈 자리: 그 뒤에 쓴 새 문단이 저장돼 있거나 가는 중이면 그 앞, 아니면 맨 뒤.
  function placeOf(book, id, ord, body) {
    const later = [...book.fresh, ...book.jobs.filter(j => j.fresh && !j.undone).map(j => [j.cell.ord, j.cell])].filter(([o, p]) => o > ord && p.id === id);
    return later.reduce((at, [, p]) => { const i = body.findLastIndex(x => x.t === 'text' && x.text === p.text); return i < 0 ? at : Math.min(at, i); }, body.length);
  }
  // 저장됐는지 모르는 고침을 지금 읽은 보고서로 판정한다: 쓰려던 덩어리 그대로이거나, 쓰려던 그 자리에 그 글이 있으면 들어간 것이다(다른 문단의 같은 글은 아니다).
  function resolve(book, report) {
    let healed = false;
    for (const {spot, key, after, index, heir} of book.doubts.splice(0)) {
      const th = spot.kind === 'h' || spot.kind === 'b' ? applied(book, report).themes.find(t => t.id === spot.id) : null;
      const there = same(report.edits[key], after) || (spot.kind === 'h' && th?.title === spot.text) || (spot.kind === 'b' && index >= 0 && th?.body[index]?.text === spot.text);
      if (!there) continue;
      if (spot.kind === 'b' && spot.was === null) book.fresh.set(spot.ord, {id:spot.id, text:spot.text});
      const cell = [...book.cells].find(c => c.ord === heir) || book.jobs.find(j => j.cell?.ord === heir)?.cell;
      if (!cell) continue;
      cell.was = spot.text; if (spot.kind === 'b') cell.at = Math.max(0, index);
      if (book.cells.has(cell) && cell.state === 'unsaved' && (cell.box ? cell.box.value : cell.text).trim() === spot.text) book.cells.delete(cell);
      healed = true;
    }
    if (healed) host.healed?.(book);
  }
  const valueOf = (job, report, shown) => (job.target ? restore(job.target, report, shown) : job.make(report, shown));
  const applied = (book, report) => applyEdits(report, book.period);
  // 가는 중인 고침까지 얹은 보고서(고친 곳만, 그리기 전).
  function made(book) {
    return book.jobs.reduce((report, job) => {
      if (job.undone || job.wait || stored(job, report)) return report;
      try { const v = valueOf(job, report, applied(book, report)); return v === undefined ? report : withEdit(report, job.key, v, book.period); } catch { return report; }
    }, book.saved);
  }
  // 가는 중인 고침이 읽은 것에 벌써 들어 있다(서버는 저장했고 답이 아직 안 왔다): 한 번 더 얹지 않는다.
  const stored = (job, report) => job.sent && !same(job.before, job.after) && same(report.edits[job.key], job.after);
  // 화면에 보일 보고서. 글 칸이 남았는데 그 테마가 없어졌으면(다시 만들기·빼기·저장 못 한 새 테마) 그 글만 든 빈 테마를 뒤에 둔다(loose) — [저장]하면 테마가 된다.
  function shown(book) {
    const report = made(book), out = applied(book, report), names = new Map();
    for (const cell of book.cells) {
      if ((cell.kind !== 'h' && cell.kind !== 'b') || out.themes.some(t => t.id === cell.id)) continue;
      if (dropped(report).includes(cell.id)) { if (!names.has(cell.id)) names.set(cell.id, newThemeId()); cell.id = names.get(cell.id); if (cell.kind === 'h') cell.key = `h:${cell.id}`; } // 뺀 테마의 이름으로 저장하면 뺀 채로 숨는다
      cell.create = true;
      if (!out.themes.some(t => t.id === cell.id)) out.themes.push({id:cell.id, title:'', body:[], done:false, more:'', loose:true});
    }
    return out;
  }

  // ---- 저장 ----
  // edit = 고치는 법, cell = 손으로 쓴 글의 자리(저장에 실패하면 칸으로 남긴다), gate = 알림을 미룰 약속(앞 알림의 단추를 누르는 중), wait = 저장된 뒤에만 보인다
  function submit(book, edit, {label = '', cell = null, undo = true, tell = true, inPlace = false, gate = null, wait = false} = {}) {
    if (cell) cell.ord ||= nextOrd();
    const fresh = cell?.kind === 'b' && cell.was === null && !!cell.text;
    if (fresh) cell.to = body => placeOf(book, cell.id, cell.ord, body);
    const job = {...edit, book, label, cell, fresh, tell, gate, wait, seq:++seq, state:'going', undone:false, entry:null};
    if (tell && !gate) host.hide(); // 앞 일의 알림은 지금 내린다(새 알림은 저장이 끝나야 뜬다)
    if (undo && host.here()) { tracks.push(job); hold(job); }
    return start(job, inPlace);
  }
  function start(job, inPlace = false) {
    job.book.jobs.push(job);
    host.changed(job.book, inPlace ? job : null);
    job.done = host.inLine(() => run(job));
    return job;
  }
  async function run(job) {
    const {book} = job;
    let got = null;
    const make = report => {
      resolve(book, report); // 새로 쓰기 전의 서버 것으로, 앞의 모르는 저장부터 판정한다
      const now = applied(book, report), v = valueOf(job, report, now);
      job.shownBefore = job.theme ? now.themes.find(t => t.id === job.theme) || null : null;
      job.before = report.edits[job.key]; job.after = v === undefined ? job.before : withEdit(report, job.key, v, book.period).edits[job.key]; job.sent = v !== undefined;
      return v;
    };
    try { got = await host.write(book.note, job.key, make); }
    catch (error) {
      // 답을 못 받았어도 서버에는 저장됐을 수 있다: 서버 값을 다시 읽어 맞춘다(못 읽으면 전에 알던 값).
      job.why = error;
      const now = error?.now || await Promise.resolve().then(() => host.read(book.note)).catch(() => null);
      if (now && !error?.now && stored(job, now.report)) got = now;
      else if (now) adopt(book, now);
      job.doubtful = !now && job.sent && !same(job.before, job.after);
    }
    settle(job, got);
    return job.state;
  }
  function settle(job, got) {
    const {book, target} = job;
    book.jobs.splice(book.jobs.indexOf(job), 1);
    job.state = got ? 'saved' : 'failed'; job.skipped = !!got?.skipped;
    if (got) adopt(book, got);
    if (target) { if (!got) target.undone = false; host.changed(book, null); return; }
    const kept = !got && !job.undone && job.cell ? keep(book, job.cell) : null, later = kept?.going;
    if (kept && job.doubtful) {
      const spot = {...job.cell}, base = job.shownBefore?.body || [];
      const index = spot.kind === 'b' ? job.after?.body?.findIndex((x, i) => x.t === 'text' && x.text === spot.text && base[i]?.text !== spot.text) ?? -1 : -1;
      book.doubts.push({spot, key:job.key, after:job.after, index, heir:kept.heir.ord});
    }
    if (got && job.cell?.kind === 'b' && !job.skipped) {
      const {cell} = job;
      if (job.fresh) book.fresh.set(cell.ord, {id:cell.id, text:cell.text});
      else for (const p of book.fresh.values()) if (p.id === cell.id && p.text === cell.was) p.text = cell.text;
    }
    if (!got || job.skipped) forget(job);
    host.changed(book, null);
    if (!job.tell || job.undone || later) return;
    const say = () => {
      if (!got) host.say(job.why?.message || '저장하지 못했어요.', {error:true});
      else if (job.skipped) host.say(CHANGED, {error:true});
      // 저장을 기다리는 사이 다음 고침을 했으면 이 알림은 띄우지 않는다: 방금 한 일의 알림 자리에 앞일의 [되돌리기]가 나타나 엉뚱한 것을 되돌린다(Ctrl+Z 기록에는 그대로 있다).
      else if (!job.undone && ![...books.values()].some(b => b.jobs.some(j => j.tell && !j.undone && j.seq > job.seq))) host.say(job.label, {entry:job.entry});
    };
    if (job.gate) void job.gate.then(say); else say();
  }
  // 저장하지 못한 글을 칸으로 남긴다. 같은 자리에 더 나중에 쓴 것이 있으면 그것이 이 글을 잇는다: 가는 중이면 그대로 가고(going), 열어 둔 칸이면 '저장 안 됨'이 된다. 돌려주는 heir = 이 글을 잇는 칸.
  const sameSpot = (later, spot) => later.kind === spot.kind && (spot.kind === 'b' ? later.id === spot.id && later.was === spot.text : later.key === spot.key);
  function keep(book, spot) {
    const next = book.jobs.find(j => !j.undone && j.cell && sameSpot(j.cell, spot));
    if (next) { next.cell.was = spot.was; return {heir:next.cell, going:true}; }
    const open = [...book.cells].find(c => sameSpot(c, spot));
    if (open) { open.was = spot.was; open.state = 'unsaved'; return {heir:open}; }
    if (!spot.text) return null;
    const cell = {...spot, state:'unsaved'}; book.cells.add(cell); return {heir:cell};
  }

  // ---- 되돌리기 ----
  function hold(job) { job.entry = host.hold({label:job.label, undo:() => undo(job)}); }
  function forget(job) { if (job.entry) host.drop(job.entry); job.entry = null; tracks = tracks.filter(j => j !== job); }
  // 되돌리지 못한 고침을 되돌리기 기록의 제 차례에 다시 넣는다(그 뒤에 한 일이 위에 남게).
  function again(job) {
    if (!host.here()) return false;
    const later = tracks.filter(j => j.seq > job.seq && j.entry);
    for (const j of later) host.drop(j.entry);
    tracks = [...tracks.filter(j => j.seq < job.seq), job, ...later];
    for (const j of [job, ...later]) hold(j);
    return true;
  }
  // 고침 하나를 거둔 값. 그 뒤로 그 자리가 바뀌었으면 이 고침만 거꾸로 하고, 그럴 수 없으면 덮지 않는다(conflict).
  function restore(job, report, now) {
    if (job.state !== 'saved') return undefined; // 아직 가는 중이면 그 고침을 안 얹은 것으로 충분하고, 안 됐으면 되돌릴 것이 없다
    const {key, before, after, theme} = job, cur = report.edits[key];
    if (same(cur, before)) return undefined;
    if (same(cur, after)) {
      // 고치기 전의 만든 덩어리가 그사이 없어졌으면(다시 만들기) 그때 보이던 덩어리를 되살린다
      if (theme && before === undefined && job.shownBefore && !applied(job.book, withEdit(report, key, null, job.book.period)).themes.some(t => t.id === theme)) return {title:job.shownBefore.title, body:job.shownBefore.body};
      return before ?? null;
    }
    const th = job.back && now.themes.find(t => t.id === theme), next = th && job.back(th);
    if (next) return {title:next.title, body:next.body};
    throw Object.assign(new Error('conflict'), {code:'conflict'});
  }
  async function undo(job) {
    forget(job);
    if (job.undone || job.state === 'failed') return {silent:true};
    const no = host.refuse(job);
    if (no) { again(job); host.say(no, {entry:job.entry}); return {silent:true}; }
    job.undone = true;
    const back = start({key:job.key, book:job.book, target:job, seq:++seq, state:'going'});
    if (await back.done === 'saved' || job.state === 'failed') return {status:'done'};
    if (back.why?.code === 'conflict') {
      if (!tracks.some(j => j.seq > job.seq && j.book === job.book && j.key === job.key) || !again(job)) return {status:'conflict'};
      host.say(`그 뒤에 또 수정해서 되돌리지 않았어요: ${job.label}`, {error:true}); return {silent:true};
    }
    if (!again(job)) return false;
    host.say(`되돌리지 못했어요: ${job.label}`, {error:true, entry:job.entry}); return {silent:true};
  }
  // 다른 화면으로 가면 되돌리기 기록이 비워진다(small-notice.js). 가는 중인 저장은 그대로 끝난다.
  function leave() { for (const j of tracks) j.entry = null; tracks = []; }
  return {open, shown, submit, leave, nextOrd, placeOf};
}
