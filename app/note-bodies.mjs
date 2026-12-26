// NFT1(요청 4855번): 노트 글(raw_text·doc) 나중에 채우기 한 곳 — 화면(DOM)을 모르는 순서·합치기 규칙만(node --test로 시험).
// 노트 화면은 가벼운 줄(basket-data.js readNoteList)로 폴더 나무를 먼저 최종 모양으로 그리고, 글은 여기서 뒤에 받아 같은 줄에 채운다.
// - 글이 아직 없는 줄 = raw_text 칸 자체가 없는 줄(hasBody). 빈 글('')과 구별되므로 '모름'을 '없음'으로 보이지 않는다.
// - 합치기는 판(updated_at)이 같을 때만: 줄을 받은 뒤 고쳐진 노트는 글만 끼우지 않고 줄 전체를 다시 읽는다(옛 글·옛 판이 섞이지 않게).
// - 먼저 필요한 것(need — 지금 여는 노트·제목을 아직 모르는 줄)은 기다리는 차례와 상관없이 바로 묻고, 뒤 채우기(fill)는 LANES개씩, prefer로 준 것부터.
// - 한 번 실패한 묶음은 한 번 더 묻고, 그래도 안 되면 남겨 둔다(need·fill을 다시 부르면 또 묻는다). 메모리만 쓴다.
export const BODY_CHUNK = 100, BODY_LANES = 4, BODY_LANES_HURRY = 8;
// 이슈 4876번: 줄 제목이 글에서 나오는 노트(제목과 AI 제목이 둘 다 있거나 둘 다 없는 것 — note-title-text.js needsText와 같은 조건)의 글 첫 묶음을 목록과 나란히 받는다.
// 목록을 받은 뒤 어차피 가장 먼저 묻던 바로 그 묶음(최근 고친 차례 100개)이라 받는 양은 늘지 않고, 오가는 횟수만 한 번 준다.
export const TITLE_BODIES = BODY_CHUNK;
export async function readTitleBodies(rt) {
  const blank = 'metadata->>ai_title.is.null', where = `(and(title.neq."",metadata->>ai_title.neq.""),and(title.is.null,${blank}),and(title.eq."",${blank}))`, ws = rt.context.read()?.workspace?.id;
  const rows = ws ? await rt.api(`/rest/v1/app_notes?workspace_id=eq.${encodeURIComponent(ws)}&kind=eq.note&or=${encodeURIComponent(where)}&select=id,updated_at,raw_text,doc&order=updated_at.desc,id.desc&limit=${TITLE_BODIES}`) : [];
  return Array.isArray(rows) ? rows : [];
}
// 글의 판(body_at): 들고 있는 글이 서버의 어느 판(updated_at) 글인지. updated_at과 따로 다닌다 — 고정·폴더 같은 메타 쓰기의 답은
// 서버의 지금 updated_at만 주고 글은 주지 않으므로, 그 답으로 updated_at만 올리면 옛 글이 새 판인 척하게 된다(다른 기기가 고친 글을 덮어쓰던 길).
// 판을 올리는 것은 글을 함께 받은 답(글 묶음·줄 전체·저장한 답)뿐이다. body_at이 없는 줄은 서버가 글과 판을 함께 준 줄이다.
const hasRaw = note => !!note && Object.hasOwn(note, 'raw_text');
export const bodyAt = note => (hasRaw(note) ? (Object.hasOwn(note, 'body_at') ? note.body_at : note.updated_at) : null);
// 쓸 수 있는 글 = 글이 있고 그 판이 줄의 판과 같다. 글을 보이거나 고치는 길은 모두 이것으로 가린다.
export const hasBody = note => hasRaw(note) && bodyAt(note) === note.updated_at;
// 들고 있는 줄에 서버 답(또는 바꿀 칸)을 합치는 한 곳. 답에 글이 있으면 그 답의 판이 글의 판, 없으면 들고 있던 글의 판을 그대로 둔다.
export function mergeNote(held, got) {
  const out = {...held, ...got};
  if (!hasRaw(out)) { delete out.body_at; return out; }
  out.body_at = hasRaw(got) ? bodyAt({updated_at:held?.updated_at, ...got}) : bodyAt(held);
  return out;
}

// 새로 읽은 가벼운 줄에, 앞서 받아 둔 같은 판의 글을 이어 붙인다(바뀌지 않은 노트 글은 다시 받지 않는다). 견주는 것은 글의 판이다.
export function carryBodies(fresh, before) {
  const old = new Map((before || []).filter(hasRaw).map(n => [n.id, n]));
  for (const row of fresh) { const was = old.get(row.id); if (!hasRaw(row) && was && bodyAt(was) === row.updated_at) { row.raw_text = was.raw_text; row.doc = was.doc ?? null; row.body_at = row.updated_at; } }
  return fresh;
}

// rowOf(id) → 지금 화면이 가진 줄. readBodies(ids) → [{id, updated_at, raw_text, doc}], readRows(ids) → 줄 전체. takeRow(줄): 바뀐 노트 줄을 통째로 바꿔 넣기.
// onBodies(ids): 글이 채워짐. owner(): 지금 계정·작업공간. onDone(다 받았나): 뒤 채우기가 끝남(실패로 남은 것이 있으면 false).
export function createNoteBodies({rowOf, readBodies, readRows, takeRow, owner = () => '', onBodies = () => {}, onDone = () => {}}) {
  let run = 0, who = '', missing = new Set(), queue = [], lanes = 0, width = 0, told = true;
  const flights = new Map(), tried = new Set();
  function put(rows) {
    const here = [];
    for (const b of rows || []) { const row = rowOf(b.id); if (row && !hasBody(row) && row.updated_at === b.updated_at) { row.raw_text = b.raw_text ?? ''; row.doc = b.doc ?? null; row.body_at = b.updated_at; here.push(b.id); } }
    for (const id of here) missing.delete(id);
    return here;
  }
  async function load(ids) {
    const mine = run, stale = () => mine !== run || who !== owner(); // 계정·작업공간이 바뀌었으면 앞 계정 답은 버린다
    if (stale()) return;
    const got = await readBodies(ids);
    if (stale()) return;
    const back = new Set(got.map(b => b.id)), here = put(got), late = [];
    for (const id of ids) {
      const row = rowOf(id);
      if (!row || hasBody(row) || !back.has(id)) missing.delete(id); // 목록에서 빠졌거나(지움) 서버에 없는 노트는 더 기다리지 않는다
      else late.push(id);
    }
    if (late.length) {
      const rows = await readRows(late);
      if (stale()) return;
      for (const row of rows) if (rowOf(row.id)) { takeRow(row); here.push(row.id); }
      for (const id of late) missing.delete(id);
    }
    if (here.length) onBodies(here);
  }
  // 목록과 나란히 미리 물은 답(given): 온 글은 채우고, 거기 없던 노트는 여느 묶음처럼 다시 묻는다.
  async function take(ids, given) {
    const mine = run, rows = await given.catch(() => []);
    if (mine !== run || who !== owner()) return;
    const here = put(rows); if (here.length) onBodies(here);
    const left = ids.filter(id => missing.has(id)); if (left.length) await load(left);
  }
  function ask(ids, own = false, given = null) {
    const flight = given ? take(ids, given) : load(ids); flight.own = own; flight.catch(() => {});
    for (const id of ids) flights.set(id, flight);
    const clear = () => { for (const id of ids) if (flights.get(id) === flight) flights.delete(id); };
    flight.then(clear, clear);
    return flight;
  }
  function settle() { if (told || who !== owner() || lanes || queue.length || flights.size) return; told = true; onDone(missing.size === 0); }
  function pump() {
    while (lanes < width && queue.length) {
      const ids = []; while (queue.length && ids.length < BODY_CHUNK) { const id = queue.shift(); if (missing.has(id) && !flights.has(id)) ids.push(id); }
      if (!ids.length) break;
      const mine = run; lanes++;
      ask(ids).catch(() => { if (mine === run) { const again = ids.filter(id => missing.has(id) && !tried.has(id)); for (const id of again) tried.add(id); queue.push(...again); } })
        .then(() => { if (mine !== run) return; lanes--; pump(); });
    }
    settle();
  }
  return {
    put,
    // 이 노트들의 글은 이미 묻고 있다(목록과 나란히 보낸 읽기): fill·need가 또 묻지 않고 그 답을 쓴다.
    join(ids, given) { const want = ids.filter(id => missing.has(id) && !flights.has(id)); if (want.length) { told = false; ask(want, false, given).then(pump, () => { queue.push(...want.filter(id => missing.has(id))); pump(); }); } },
    // 목록을 새로 읽은 뒤: 글 없는 줄을 세어 둔다(받는 중인 것은 그대로 쓴다). 아직 묻지는 않는다.
    track(rows) { missing = new Set((rows || []).filter(n => !hasBody(n)).map(n => n.id)); queue = []; tried.clear(); who = owner(); told = missing.size === 0; return missing.size; },
    // 뒤 채우기 시작(이미 도는 중이면 이어서). hurry: 이 화면이 글을 다 기다리는 중(찾기·보드 …)이면 더 많이 함께.
    fill({first = [], hurry = false} = {}) {
      if (!missing.size) return;
      width = hurry ? BODY_LANES_HURRY : Math.max(width, BODY_LANES); told = false;
      const order = new Set([...first, ...queue, ...missing]); queue = [...order].filter(id => missing.has(id) && !flights.has(id));
      pump();
    },
    prefer(ids) { if (queue.length) queue = [...new Set([...ids.filter(id => missing.has(id)), ...queue])]; },
    // 지금 꼭 필요한 글: 받는 중이면 그 답을, 아니면 바로 묻는다. 모두 갖췄으면 true.
    // own: 지금 누른 노트 — 큰 묶음(100개)에 섞여 오는 중이어도 기다리지 않고 그것만 따로 묻는다.
    async need(ids, {own = false} = {}) {
      const mine = run, want = [...new Set(ids)].filter(id => missing.has(id) || (rowOf(id) && !hasBody(rowOf(id)))), fresh = want.filter(id => !flights.has(id) || (own && !flights.get(id).own));
      for (const id of want) missing.add(id); // 판이 뒤처진 글(메타 쓰기가 판만 올림)도 다시 받을 것으로 센다
      const asked = new Set(want.filter(id => !fresh.includes(id)).map(id => flights.get(id)));
      for (let at = 0; at < fresh.length; at += BODY_CHUNK) asked.add(ask(fresh.slice(at, at + BODY_CHUNK), own));
      const results = await Promise.allSettled([...asked]);
      if (mine === run) settle();
      return mine === run && results.every(r => r.status === 'fulfilled') && ids.every(id => hasBody(rowOf(id)));
    },
    done: () => missing.size === 0,
    idle: () => !lanes && !queue.length && !flights.size,
    reset() { run++; missing = new Set(); queue = []; lanes = 0; width = 0; told = true; flights.clear(); tried.clear(); },
  };
}
