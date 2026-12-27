// 식물 통째로 합치기(app/life-plants-join.js): 가짜 서버에서 요청마다 '반영 전 끊김'·'반영 뒤 답만 유실'을 하나씩 넣어, 어느 순간에 끊겨도
// 기록과 사진이 적어도 한 식물에 보이는지 본다. 자료는 모두 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = {addEventListener() {}, dispatchEvent() {}};
const {joinPlants, joinMemo, putBack, joinMark, earlierCopies} = await import('../app/life-plants-join.js');
const {DOC_VERSION} = await import('../app/ed-schema.mjs');

const KEEP = 'keep', FROM = 'from', copy = v => structuredClone(v);
const pic = id => ({drive_file_id: id, file_name: `${id}.png`, mime_type: 'image/png'});
const line = (id, day, extra = {}) => ({id, note_id: FROM, day, marks: ['measure'], nums: {measure: 3}, memo: `가상 기록 ${id}`, photo_files: [], pieces: null, version: 1, created_at: `${day}T00:00:00Z`, deleted_at: null, ...extra});

// 운영과 같은 규칙: 휴지통 노트는 안 보이고, 휴지통 노트의 기록은 더하지도 고치지도 못한다(트리거), 고치기는 읽은 판만.
function server({keep = {}, from = {}} = {}) {
  let clock = 0, seq = 0;
  const note = (id, extra) => ({id, title: id, updated_at: `t${id}`, attachments: [], props: {}, metadata: {}, raw_text: '', doc: null, trashed: false, ...extra});
  const db = {notes: [note(KEEP, {attachments: [pic('k1')], ...keep}), note(FROM, {attachments: [pic('f1'), pic('f2')], ...from})],
    rows: [line('a', '2026-10-01', {photo_files: ['f1']}), line('b', '2026-10-02', {photo_files: ['f2']}), line('c', '2026-10-03')]};
  const log = [], cut = new Map(); // 몇 번째 요청 → 'before'(반영 안 됨) | 'after'(반영되고 답만 유실)
  const live = id => db.notes.find(n => n.id === id && !n.trashed);
  const serve = (url, m, body) => {
    const q = url.searchParams, eq = k => (q.get(k) || '').replace(/^eq\./, '');
    if (url.pathname.endsWith('/app_note_timeline')) {
      if (m === 'GET') return db.rows.filter(r => r.note_id === eq('note_id') && !r.deleted_at && live(r.note_id));
      if (m === 'POST') {
        const n = live(body.note_id); if (!n) throw new Error('NOTE_TIMELINE_NOTE');
        for (const f of body.photo_files) if (!n.attachments.some(a => a.drive_file_id === f)) throw new Error('NOTE_TIMELINE_PHOTO');
        const row = {...line(`new${++seq}`, body.day), ...copy(body)}; db.rows.push(row); return [row];
      }
      const row = db.rows.find(r => r.id === eq('id') && (q.get('deleted_at') !== 'is.null' || !r.deleted_at)); if (!row) return [];
      if (!live(row.note_id)) throw new Error('NOTE_TIMELINE_NOTE');
      Object.assign(row, body, {version: row.version + 1}); return [row];
    }
    if (url.pathname.endsWith('/app_notes')) {
      const n = live(eq('id')); if (!n) return [];
      if (m === 'GET') return [n];
      if (m === 'DELETE') { n.trashed = true; return [{id: n.id}]; }
      if (q.get('updated_at') && eq('updated_at') !== n.updated_at) return [];
      Object.assign(n, copy(body), body.updated_at ? {updated_at: `2026-10-06T00:00:${String(++clock).padStart(2, '0')}Z`} : {}); return [n];
    }
    if (url.pathname.endsWith('/app_trash_list')) return db.notes.filter(n => n.trashed).map(n => ({kind: 'note', note_kind: 'note', id: n.id, title: n.title, deleted_at: '2026-10-06T00:00:00Z'}));
    throw new Error(`모르는 길 ${url.pathname}`);
  };
  const rt = {context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w'}})}, session: {epoch: () => 1},
    api: async (path, {method = 'GET', body} = {}) => {
      const n = log.push(`${method} ${path.split('?')[0].split('/').at(-1)}`), how = cut.get(n) || cut.get('all');
      if (how === 'before') throw Object.assign(new Error('raw server text'), {status: 500});
      const out = copy(serve(new URL(path, 'http://x'), method, copy(body)));
      if (how === 'after') throw Object.assign(new Error('raw server text'), {status: 0});
      return out;
    }};
  const seen = id => db.rows.filter(r => r.note_id === id && !r.deleted_at && live(id)).map(r => r.memo);
  return {db, rt, log, cut, live, seen, notes: () => db.notes.filter(n => !n.trashed)};
}
const MEMOS = ['가상 기록 a', '가상 기록 b', '가상 기록 c'];
const run = s => joinPlants({keep: s.db.notes[0], from: s.db.notes[1], keepName: '가상 하나', fromName: '가상 둘', rt: s.rt});
// 기록 셋이 모두 어느 식물엔가 보이고, 그 기록의 사진 연결도 같은 식물에 있다.
function nothingLost(s, at) {
  const all = [...s.seen(KEEP), ...s.seen(FROM)];
  for (const m of MEMOS) assert.ok(all.includes(m), `${at}: '${m}'가 어디에도 안 보임`);
  for (const r of s.db.rows.filter(x => !x.deleted_at && s.live(x.note_id))) for (const f of r.photo_files) assert.ok(s.live(r.note_id).attachments.some(a => a.drive_file_id === f), `${at}: 사진 ${f} 없음`);
  for (const f of ['k1', 'f1', 'f2']) assert.ok(s.notes().some(n => n.attachments.some(a => a.drive_file_id === f)), `${at}: 사진 ${f}가 어디에도 안 보임`);
}

test('합치기: 기록·사진이 이 식물로, 합친 식물은 휴지통', async () => {
  const s = server(); assert.deepEqual(await run(s), {ok: true, moved: 3});
  assert.deepEqual(s.seen(KEEP), MEMOS); assert.equal(s.live(FROM), undefined); nothingLost(s, '끊김 없음');
});

test('합치기: 어느 요청에서 끊겨도(반영 전·반영 뒤 답 유실, 한 번·그 뒤 계속) 기록과 사진이 한 식물에는 보인다', async () => {
  const base = server(); await run(base); const total = base.log.length; assert.ok(total > 10);
  for (const how of ['before', 'after']) for (const rest of [false, true]) for (let n = 1; n <= total; n++) {
    const s = server(), at = `${n}번째 ${base.log[n - 1]} ${how}${rest ? ' 뒤 계속' : ''}`;
    if (rest) for (let i = n; i < n + 200; i++) s.cut.set(i, how); else s.cut.set(n, how);
    const got = await run(s); nothingLost(s, at);
    if (got.ok) { assert.deepEqual(s.seen(KEEP), MEMOS, at); assert.equal(s.live(FROM), undefined, at); }
    else if (!rest && s.live(FROM)) assert.deepEqual([...s.seen(KEEP), ...s.seen(FROM)].sort(), MEMOS, `${at}: 겹치거나 빠짐`); // 한 번만 끊기면 겹침도 없다
  }
});

test('합치기 되돌리기: 되살리는 도중 어느 요청이 끊겨도 기록이 한 식물에는 보인다', async () => {
  const made = async () => {
    const s = server(); await run(s); s.db.notes[1].trashed = false;
    const copies = ['a', 'b', 'c'].map(id => ({src: line(id, s.db.rows.find(r => r.id === id).day, {photo_files: s.db.rows.find(r => r.id === id).photo_files}), copy: s.db.rows.find(r => r.note_id === KEEP && r.memo === `가상 기록 ${id}`)}));
    s.log.length = 0; return {s, copies};
  };
  const base = await made(); assert.equal(await putBack(base.copies, FROM, base.s.rt), 0); assert.deepEqual(base.s.seen(FROM), MEMOS); assert.deepEqual(base.s.seen(KEEP), []);
  for (const how of ['before', 'after']) for (const rest of [false, true]) for (let n = 1; n <= base.s.log.length; n++) {
    const {s, copies} = await made(); for (let i = n; i < (rest ? n + 200 : n + 1); i++) s.cut.set(i, how);
    await putBack(copies, FROM, s.rt); nothingLost(s, `되돌리기 ${n}번째 ${how}${rest ? ' 뒤 계속' : ''}`);
  }
  // 옛 줄이 완전히 사라졌으면 같은 내용으로 다시 더한다
  const gone = await made(); gone.s.db.rows = gone.s.db.rows.filter(r => r.id !== 'b');
  assert.equal(await putBack(gone.copies, FROM, gone.s.rt), 0); assert.deepEqual(gone.s.seen(FROM).sort(), MEMOS);
});

test('합치기: 옮기는 사이 다른 기기가 합칠 식물에 더한 기록은 함께 휴지통으로 보내지 않는다', async () => {
  const s = server(), api = s.rt.api; let added = false;
  s.rt.api = async (path, o) => { if (!added && o?.body?.deleted_at) { added = true; s.db.rows.push(line('late', '2026-10-04')); } return api(path, o); };
  assert.equal((await run(s)).ok, false); assert.ok(s.live(FROM)); assert.deepEqual(s.seen(FROM).sort(), [...MEMOS, '가상 기록 late']); assert.deepEqual(s.seen(KEEP), []);
});

test('합치기: 본문 메모는 이 식물 메모 끝에 잇고, 다시 합쳐도 두 번 잇지 않는다. 정보는 빈 칸만 채운다', async () => {
  const plant = {sci: 'Hoya carnosa', family: '협죽도과', size: '1m', mine: ['size'], q: '가상 둘', at: '2026-10-01T00:00:00Z'};
  const s = server({keep: {raw_text: '이 식물 메모', metadata: {plant: {sci: 'Keep sci', mine: [], q: '가상 하나', at: '2026-10-01T00:00:00Z'}}}, from: {raw_text: '합칠 메모\n둘째 줄', metadata: {plant}}});
  assert.equal((await run(s)).ok, true); const keep = s.live(KEEP);
  assert.equal(keep.raw_text, '이 식물 메모\n\n합칠 메모\n둘째 줄');
  assert.equal(keep.metadata.plant.sci, 'Keep sci'); assert.equal(keep.metadata.plant.family, '협죽도과'); assert.equal(keep.metadata.plant.size, '1m'); assert.deepEqual(keep.metadata.plant.mine, ['size']);
  assert.equal(await joinMemo(keep, {raw_text: '합칠 메모\n둘째 줄'}), null);
  assert.deepEqual(await joinMemo({raw_text: '물주기'}, {raw_text: '물'}), {raw_text: '물주기\n\n물'}); // 일부 글자가 같다고 빠지지 않는다
  assert.equal(await joinMemo({raw_text: '메모'}, {raw_text: ' '}), null);
});

test('합치기: 서식 있는 메모는 서식째 잇는다', async () => {
  const doc = text => ({v: DOC_VERSION, doc: {type: 'doc', content: [{type: 'heading', attrs: {level: 2}, content: [{type: 'text', text}]}]}});
  const a = await joinMemo({raw_text: '보통 글'}, {raw_text: '제목', doc: doc('제목')});
  assert.match(a.raw_text, /^보통 글\n+제목$/); assert.deepEqual(a.doc.doc.content.map(n => n.type), ['paragraph', 'heading']);
  assert.equal(await joinMemo(a, {raw_text: '제목', doc: doc('제목')}), null);
  assert.deepEqual((await joinMemo({raw_text: '제목', doc: doc('제목')}, {raw_text: '보통 글'})).doc.doc.content.map(n => n.type), ['heading', 'paragraph']);
  assert.match((await joinMemo({}, {raw_text: '제목', doc: doc('제목')})).raw_text, /^제목$/);
});

// 요청 4989번 ①: 중간에 끊겨 복사본이 이 식물에 남은 채로 다시 합쳐도 같은 기록이 두 번 보이지 않는다(이어 하기).
test('합치기 이어 하기: 복사 도중 끊겨 복사본이 남은 뒤 다시 합치면 이미 옮긴 줄은 건너뛴다(반영 전 끊김·반영 뒤 답 유실 모두)', async () => {
  const base = server(); await run(base);
  const posts = base.log.map((l, i) => [l, i + 1]).filter(([l]) => l === 'POST app_note_timeline').map(([, n]) => n); assert.equal(posts.length, 3);
  for (const how of ['before', 'after']) for (const at of posts.slice(1)) {
    const s = server(), label = `${at}번째부터 ${how}`;
    for (let i = at; i < at + 300; i++) s.cut.set(i, how);
    assert.equal((await run(s)).ok, false, label); nothingLost(s, label);
    assert.ok(s.seen(KEEP).length >= 1 && s.live(FROM), `${label}: 복사본이 남고 합칠 식물도 그대로인 끊긴 상태`);
    assert.equal(s.live(KEEP).metadata.plant_join.from, FROM, `${label}: 이어 하기 표시가 남아 있다`);
    s.cut.clear(); const before = s.log.length;
    assert.deepEqual(await run(s), {ok: true, moved: 3}, label);
    assert.deepEqual(s.seen(KEEP).sort(), MEMOS, `${label}: 같은 기록이 두 번 보이지 않는다`); assert.equal(s.live(FROM), undefined, label);
    assert.ok(s.log.slice(before).filter(l => l === 'POST app_note_timeline').length < 3, `${label}: 이미 옮긴 줄은 다시 더하지 않는다`);
    assert.equal(s.live(KEEP).metadata.plant_join, undefined, `${label}: 끝나면 표시를 지운다`);
  }
});

test('합치기 이어 하기: 이 식물에 원래 있던 같은 내용의 기록은 복사본으로 보지 않는다. 다른 식물과의 옛 표시는 쓰지 않는다', async () => {
  const own = line('own', '2026-10-01', {note_id: KEEP, memo: '가상 기록 a', photo_files: [], created_at: '2026-09-30T00:00:00Z'});
  const rows = [line('a', '2026-10-01'), line('b', '2026-10-02')];
  assert.deepEqual(joinMark({metadata: {}}, FROM, [own]), {mark: {from: FROM, after: '2026-09-30T00:00:00Z'}, resumed: false});
  assert.equal(joinMark({metadata: {plant_join: {from: 'other', after: ''}}}, FROM, []).resumed, false);
  const mark = {from: FROM, after: '2026-09-30T00:00:00Z'};
  assert.equal(joinMark({metadata: {plant_join: mark}}, FROM, [own]).resumed, true);
  assert.equal(earlierCopies(rows, [own], mark).size, 0, '표시보다 먼저 있던 줄은 원래 기록이다');
  const copyA = {...line('n1', '2026-10-01', {note_id: KEEP, memo: '가상 기록 a'}), created_at: '2026-10-05T00:00:00Z'};
  const got = earlierCopies([...rows, line('a2', '2026-10-01', {memo: '가상 기록 a'})], [own, copyA], mark);
  assert.deepEqual([...got].map(([k, v]) => [k, v.id]), [['a', 'n1']], '복사본 하나는 옛 줄 하나에만 짝짓는다');
  // 통째로: 원래 있던 같은 내용 기록이 있어도 합치면 그 기록과 옮겨 온 기록이 모두 보인다.
  const s = server(); s.db.rows.push({...own, photo_files: []});
  assert.equal((await run(s)).ok, true); assert.deepEqual(s.seen(KEEP).sort(), ['가상 기록 a', ...MEMOS].sort());
});

// 요청 4989번 ⑥: 노트 첨부에서 뺀 사진을 옛 기록이 아직 가리키면 서버가 복사를 막는다 → 기록은 합칠 식물에 그대로 남고 합친 식물도 그대로다.
test('합치기: 기록이 가리키는 사진이 합칠 식물 첨부에 없어 서버가 막으면 아무 기록도 옮기지 않고 두 식물 모두 그대로 둔다', async () => {
  const s = server(); s.db.rows.find(r => r.id === 'b').photo_files = ['gone'];
  assert.equal((await run(s)).ok, false);
  assert.ok(s.live(FROM)); assert.deepEqual(s.seen(FROM).sort(), MEMOS); assert.deepEqual(s.seen(KEEP), []);
});
