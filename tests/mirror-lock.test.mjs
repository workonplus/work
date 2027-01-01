// 거울 노트 잠금: 사업 보고·조직 기록의 노트가 잠근 폴더에 있으면 넣은 기록·고르기 목록에서 글과 제목이 나오지 않는다. 모르면 가린다. 값은 모두 합성.
import test from 'node:test';
import assert from 'node:assert/strict';

const events = new EventTarget(), L = {hidden: true, folders: ['locked'], settings: {has_pin: true}};
globalThis.window = {KPTURuntime: null, addEventListener: (...a) => events.addEventListener(...a), dispatchEvent: e => events.dispatchEvent(e),
  KPTUFeatureLock: {notesHidden: () => L.hidden, noteFolderLocks: () => L.folders, settings: () => L.settings, readFailed: () => false, ready: async () => { L.settings = {has_pin: true}; }, noteHidden: n => L.hidden && hidden(n)}};
const hidden = n => n?.metadata?.folder_id === 'locked';
const {readEmbeds, clearEmbeds, pickRecords} = await import('../app/embed-read.js');
const {askMirrors, mirrorHidden} = await import('../app/mirror-lock.js');
const U = n => `51000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SECRET_REPORT = U(1), OPEN_REPORT = U(2), SECRET_RECORD = U(3), OPEN_RECORD = U(4), NO_MIRROR = U(5), SECRET_ORG = U(8), OPEN_ORG = U(9), LINKED = U(6);
function server({down = false, state = 'live'} = {}) {
  const reads = [], flags = {down};
  const rt = {context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w'}})}, api: async (path, {body} = {}) => {
    if (path.endsWith('app_embed_read')) return {rows: body.p_refs.map(r => ({type: r.type, ref: r.ref, state, title: '비밀 제목', head: '비밀 글', ...(r.full ? {doc: {v: 'ed1', doc: {type: 'doc', content: [{type: 'paragraph', content: [{type: 'text', text: '비밀 글'}]}]}}} : {})}))};
    if (path.endsWith('app_embed_pick')) return {rows: [SECRET_REPORT, OPEN_REPORT].map(ref => ({type: 'meeting', ref, title: '비밀 제목'})).concat({type: 'org_record', ref: SECRET_RECORD, title: '비밀 제목'})};
    reads.push(path);
    if (flags.down) throw new Error('down');
    const has = id => path.includes(id);
    if (path.includes('app_suborganization_updates') || path.includes('app_record_links')) return [[SECRET_RECORD, SECRET_ORG], [OPEN_RECORD, OPEN_ORG], [LINKED, SECRET_ORG]].filter(([id]) => has(id)).map(([id, organization_id]) => ({id, organization_id}));
    const rows = path.includes('record_kind=eq.org') ? [[SECRET_ORG, 'locked'], [OPEN_ORG, 'open']] : [[SECRET_REPORT, 'locked'], [OPEN_REPORT, 'open']];
    return rows.filter(([id]) => has(id)).map(([record_ref, folder_id]) => ({record_ref, folder_id, folder: null}));
  }};
  return {rt, reads, flags};
}
const ref = (kind, id, over = {}) => ({kind, id, ...over});
const fresh = () => { clearEmbeds(); events.dispatchEvent(new Event('kptu:session-changed')); Object.assign(L, {hidden: true, folders: ['locked'], settings: {has_pin: true}}); };

test('잠근 폴더에 거울 노트가 있는 보고·조직 기록은 세 모양 모두 잠김, 다른 것은 그대로', async () => {
  for (const look of [{}, {full: true}, {head: false}]) {
    fresh(); const {rt} = server();
    const got = await readEmbeds([ref('meeting', SECRET_REPORT, look), ref('org_record', SECRET_RECORD, look)], {rt, hidden});
    assert.deepEqual([...got.values()], [{state: 'lock'}, {state: 'lock'}]);
    const open = await readEmbeds([ref('meeting', OPEN_REPORT, look), ref('org_record', OPEN_RECORD, look), ref('meeting', NO_MIRROR, look)], {rt, hidden});
    assert.deepEqual([...open.values()].map(r => r.state), ['live', 'live', 'live']);
  }
});

test('PIN을 푼 동안은 보이고, 받아 둔 답도 다시 잠기면 나오지 않는다', async () => {
  fresh(); const {rt} = server(), refs = [ref('meeting', SECRET_REPORT), ref('org_record', SECRET_RECORD)];
  L.hidden = false;
  assert.deepEqual([...(await readEmbeds(refs, {rt, hidden})).values()].map(r => r.title), ['비밀 제목', '비밀 제목']);
  L.hidden = true;
  assert.deepEqual([...(await readEmbeds(refs, {rt, hidden})).values()], [{state: 'lock'}, {state: 'lock'}]);
});

test('거울 노트를 못 읽으면 열지 않고 실패(다시 읽을 수 있음), 잠금 설정을 모르면 안 뒤에 판정', async () => {
  fresh(); const {rt, flags} = server({down: true});
  assert.deepEqual((await readEmbeds([ref('meeting', OPEN_REPORT)], {rt, hidden})).get(`meeting.${OPEN_REPORT}`), {state: 'fail'});
  flags.down = false;
  assert.equal((await readEmbeds([ref('meeting', OPEN_REPORT)], {rt, hidden})).get(`meeting.${OPEN_REPORT}`).state, 'live');
  L.settings = null;
  assert.equal((await readEmbeds([ref('meeting', SECRET_REPORT)], {rt, hidden})).get(`meeting.${SECRET_REPORT}`).state, 'lock');
  assert.ok(L.settings);
  assert.equal(mirrorHidden('meeting', U(77)), true, '한 번도 묻지 않은 기록은 가린다');
});

test('휴지통의 보고·기록도 잠긴 동안 제목이 나오지 않는다', async () => {
  fresh(); const {rt} = server({state: 'trash'});
  const got = await readEmbeds([ref('meeting', NO_MIRROR), ref('org_record', U(33))], {rt, hidden});
  assert.ok(!JSON.stringify([...got]).includes('비밀'));
});

test('고르기 목록에서도 빠지고, 잠근 폴더가 없으면 거울을 묻지 않는다', async () => {
  fresh(); const s = server();
  assert.deepEqual((await pickRecords('', '', {rt: s.rt, hidden})).map(r => r.ref), [OPEN_REPORT]);
  fresh(); L.folders = []; L.hidden = false; const none = server();
  await readEmbeds([ref('meeting', SECRET_REPORT), ref('org_record', SECRET_RECORD)], {rt: none.rt, hidden});
  assert.equal(none.reads.length, 0);
});

test('조직에 연결한 기록(record_link)도 그 조직 노트를 따른다', async () => {
  fresh(); const {rt} = server();
  await askMirrors([{type: 'record_link', ref: LINKED}, {type: 'org_record', ref: OPEN_RECORD}], rt);
  assert.equal(mirrorHidden('record_link', LINKED), true); assert.equal(mirrorHidden('org_record', OPEN_RECORD), false);
});

// 줄이 가리키는 노트(note_id): 공유 페이지의 제목 사본, 저장한 글의 '직접 쓴 글'.
test('공유 페이지·직접 쓴 글은 가리키는 노트의 폴더로 판정하고, 노트 없는 줄은 그대로, 휴지통 노트와 못 읽은 것은 가린다', async () => {
  fresh();
  const P = {locked: U(41), open: U(42), plain: U(43), gone: U(44)}, N = {locked: U(51), open: U(52), gone: U(54)};
  const flags = {down: false}, reads = [];
  const rt = {context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w'}})}, api: async path => {
    reads.push(path); if (flags.down) throw new Error('down');
    if (path.includes('/app_notes?')) return [[N.locked, 'locked'], [N.open, 'open']].filter(([id]) => path.includes(id)).map(([id, folder_id]) => ({id, folder_id, folder: null}));
    const pairs = [[P.locked, N.locked], [P.open, N.open], [P.gone, N.gone]].map(([ref, note_id]) => ({ref, note_id}));
    return path.includes('/app_reading_items?') ? [...pairs, {ref: P.plain, note_id: null}] : pairs; // 게시한 노트가 없는 페이지는 이 표에 줄이 없다
  }};
  for (const type of ['share_page', 'reading']) {
    assert.equal(mirrorHidden(type, P.open), true, '묻기 전에는 가린다');
    await askMirrors(Object.values(P).map(ref => ({type, ref})), rt);
    assert.deepEqual(Object.values(P).map(ref => mirrorHidden(type, ref)), [true, false, false, true], type);
    L.hidden = false; assert.equal(mirrorHidden(type, P.locked), false); L.hidden = true;
  }
  flags.down = true; await askMirrors([{type: 'share_page', ref: P.open}], rt);
  assert.equal(mirrorHidden('share_page', P.open), true);
  L.folders = []; L.hidden = false; reads.length = 0;
  await askMirrors([{type: 'share_page', ref: P.locked}], rt);
  assert.equal(reads.length, 0, '잠근 폴더가 없으면 묻지 않는다');
});

test('주간 재료의 공유 페이지: 잠근 노트를 게시한 페이지는 제목 사본 대신 \'잠김\'', async () => {
  fresh();
  const {weeklySummary} = await import('../app/journal-weekly.js'), {readWeekSharePages} = await import('../app/journal-data.js');
  const pages = [{id: U(61), title: '비밀 제목', status: 'published', updated_at: '2026-10-06T01:00:00Z'}, {id: U(62), title: '가상 안내', status: 'published', updated_at: '2026-10-06T02:00:00Z'}];
  const rt = {context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w'}})}, api: async path => path.includes('/app_share_pages?') ? pages
    : path.includes('/app_note_share_pages?') ? [{ref: U(61), note_id: U(71)}] : [{id: U(71), folder_id: 'locked', folder: null}]};
  const items = await readWeekSharePages('2026-10-05', rt), lines = () => weeklySummary({start: '2026-10-05', materials: {sharePages: {status: 'ok', items}}}).notes.shares.items.map(i => i.text);
  assert.deepEqual(lines(), ['잠김', '가상 안내 · 게시']);
  L.hidden = false; assert.deepEqual(lines(), ['비밀 제목 · 게시', '가상 안내 · 게시']);
});
