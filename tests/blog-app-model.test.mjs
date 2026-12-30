import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanName, nextSort, joinPosts, boardCounts, livePosts, postOfNote, shortDate, noteChanged, blogBlocks, keyedPhotos, blogMenu, postUrl, boardUrl, BLOCKS_MAX_BYTES} from '../app/blog-app-model.mjs';

const U1 = '61000000-0000-4000-8000-000000000001', K = 'a'.repeat(64);
const note = {id: 'n1', title: '제목', raw_text: '첫 줄\n\n둘째 줄', updated_at: '2026-12-05T10:00:00Z', attachments: [{drive_file_id: 'D1'}],
  doc: {v: 'ed1', doc: {type: 'doc', content: [
    {type: 'paragraph', content: [{type: 'text', text: '본문', marks: [{type: 'link', attrs: {href: 'https://example.com/'}}]}]},
    {type: 'image', attrs: {src: 'drive:D1', alt: '사진'}},
    {type: 'image', attrs: {src: 'drive:OTHER'}},
    {type: 'file', attrs: {name: '첨부.pdf', size: 12, src: 'drive:SECRETFILE'}}]}}};

test('cleanName: 1~max자, 제어 글자·겹 공백 정리, 빈 글자는 거절', () => {
  assert.equal(cleanName('  일기   모음 '), '일기 모음');
  assert.equal(cleanName('a\u0000b'), 'a b');
  assert.equal(cleanName(''), null);
  assert.equal(cleanName('   '), null);
  assert.equal(cleanName('가'.repeat(40)), '가'.repeat(40));
  assert.equal(cleanName('가'.repeat(41)), null);
  assert.equal(cleanName('가'.repeat(60), 60)?.length, 60);
});
test('nextSort: 빈 목록 0, 그다음은 가장 큰 줄 번호 + 1', () => {
  assert.equal(nextSort([]), 0);
  assert.equal(nextSort([{sort: 0}, {sort: 4}]), 5);
  assert.equal(nextSort(null), 0);
});
test('blogBlocks: 사진은 이 글 페이지 사진만, Drive 번호·첨부 번호는 어디에도 없음', () => {
  const blocks = blogBlocks(note, new Map([['drive:D1', {id: U1, key: K}]]));
  const text = JSON.stringify(blocks);
  assert.equal(blocks.length, 1);
  assert.deepEqual(blocks[0].doc.doc.content[1], {type: 'image', attrs: {src: `share:${U1}`, key: K, alt: '사진'}});
  assert.deepEqual(blocks[0].doc.doc.content[2], {type: 'image', attrs: {}}, '올리지 못한 사진은 자리만');
  assert.deepEqual(blocks[0].doc.doc.content[3], {type: 'file', attrs: {name: '첨부.pdf', size: 12}});
  for (const bad of ['drive:', 'D1', 'OTHER', 'SECRETFILE']) assert.ok(!text.includes(bad), bad);
});
test('blogBlocks: 서버 링크 길(noteBlocks)과 같은 사본(우리 쪽 key 칸만 더 있음)', async () => {
  const {noteBlocks} = await import('../supabase/functions/share-page-read/handler.ts');
  const mine = blogBlocks(note, new Map([['drive:D1', {id: U1, key: K}]]));
  const theirs = noteBlocks(note, new Map([['drive:D1', U1]]));
  const dropKey = v => JSON.parse(JSON.stringify(v, (k, x) => (k === 'key' ? undefined : x)));
  assert.deepEqual(dropKey(mine), dropKey(theirs));
  const plain = {raw_text: '가\n\n나', doc: null};
  assert.deepEqual(blogBlocks(plain), noteBlocks(plain));
});
test('blogBlocks: 서식 없는 옛 노트는 줄마다 문단, 너무 긴 글은 거절(code too_big)', () => {
  const b = blogBlocks({raw_text: '가\n\n나'});
  assert.deepEqual(b[0].doc.doc.content.map(n => n.content?.[0]?.text ?? null), ['가', null, '나']);
  assert.throws(() => blogBlocks({raw_text: ('가'.repeat(99) + '\n').repeat(Math.ceil(BLOCKS_MAX_BYTES / 100) + 50)}), e => e.code === 'too_big');
});
test('keyedPhotos: 사본 안 사진 줄에서 지문 → 사진 id (다시 올릴 때 같은 사진을 또 올리지 않음)', () => {
  const m = keyedPhotos(blogBlocks(note, new Map([['drive:D1', {id: U1, key: K}]])));
  assert.deepEqual([...m], [[K, U1]]);
  assert.equal(keyedPhotos([]).size, 0);
  assert.equal(keyedPhotos(null).size, 0);
});
test('joinPosts·boardCounts·livePosts: 휴지통 페이지·모양 틀린 줄은 빠지고, 내려간(draft) 글은 세지 않음', () => {
  const posts = [
    {id: 'p1', board_id: 'b1', page_id: 'g1', note_id: 'n1', public_key: '0123456789', published_at: '2026-12-01T00:00:00Z', republished_at: null},
    {id: 'p2', board_id: 'b1', page_id: 'g2', note_id: 'n2', public_key: 'abcdef0123', published_at: '2026-12-03T00:00:00Z', republished_at: null},
    {id: 'p3', board_id: 'b2', page_id: 'gX', note_id: 'n3', public_key: 'abcdef0124', published_at: '2026-12-03T00:00:00Z', republished_at: null},
    {id: 'p4', board_id: 'b2', page_id: 'g4', note_id: 'n4', public_key: 'BAD', published_at: '2026-12-03T00:00:00Z', republished_at: null},
    {id: 'p5', board_id: 'b2', page_id: 'g5', note_id: 'n5', public_key: 'abcdef0125', published_at: '2026-12-02T00:00:00Z', republished_at: null}];
  const pages = [{id: 'g1', title: '하나', status: 'published'}, {id: 'g2', title: '둘', status: 'published'}, {id: 'g4', title: '넷', status: 'published'}, {id: 'g5', title: '다섯', status: 'draft'}];
  const j = joinPosts(posts, pages);
  assert.deepEqual(j.map(p => p.id), ['p2', 'p5', 'p1'], '게시일 최신순, 휴지통(g3 없음)·틀린 key 제외');
  assert.deepEqual(livePosts(j).map(p => p.id), ['p2', 'p1']);
  assert.deepEqual(boardCounts([{id: 'b1'}, {id: 'b2'}], j).map(b => b.count), [2, 0]);
  assert.equal(postOfNote(j, 'n5').live, false);
  assert.equal(postOfNote(j, 'zz'), null);
});
test('blogMenu: 올라간 글은 [다시 게시][공개 끄기], 안 올린 글은 [블로그에 게시], 잠근 폴더는 새로 올리지 않음', () => {
  assert.deepEqual(blogMenu(null), ['make']);
  assert.deepEqual(blogMenu({live: false}), ['make']);
  assert.deepEqual(blogMenu({live: true}), ['again', 'off']);
  assert.deepEqual(blogMenu(null, {locked: true}), []);
  assert.deepEqual(blogMenu({live: true}, {locked: true}), ['off']);
  assert.deepEqual(blogMenu(null, {ready: false}), []);
});
test('주소·날짜·노트 바뀜', () => {
  assert.equal(postUrl('0123456789'), 'https://blog.bokdoong.com/post/0123456789');
  assert.equal(boardUrl('0123456789'), 'https://blog.bokdoong.com/board/0123456789');
  assert.equal(postUrl('x'), null);
  assert.equal(shortDate('2026-11-25T16:00:00Z', new Date('2026-12-05T00:00:00Z')), '11.26', '서울 날짜');
  assert.equal(shortDate('2025-11-25T01:00:00Z', new Date('2026-12-05T00:00:00Z')), '2025.11.25');
  assert.equal(shortDate('x'), '');
  assert.equal(noteChanged({publishedAt: '2026-12-01T00:00:00Z'}, {updated_at: '2026-12-02T00:00:00Z'}), true);
  assert.equal(noteChanged({publishedAt: '2026-12-02T00:00:00Z'}, {updated_at: '2026-12-02T00:00:00Z'}), false);
});

// V91-BL1 ①(#3785): 노트에서 정한 사진 크기·정렬·놓는 방법이 블로그 사본에 그대로 남아야 밖 화면이 노트와 같은 크기·자리로 그린다.
// 편집기(app/ed-editor.js 사진 칸)가 실제로 저장하는 값 모양: 크기 손잡이 width, 정렬 align, 글 옆 wrap, 글 폭 넘게 wide,
// 보이는 부분 posx·posy, 전체 보이기 whole, 칸에 맞춰 자르기 배율 zoom(#3663), 위아래 묶음 줄 row + 묶음 칸 크기 tile. 올리는 중 표(wait)·사진 주소는 남지 않는다.
const U2 = '61000000-0000-4000-8000-000000000002', U3 = '61000000-0000-4000-8000-000000000003', U4 = '61000000-0000-4000-8000-000000000004';
const looks = {v: 'ed1', doc: {type: 'doc', content: [
  {type: 'paragraph', attrs: {style: 'body2', align: null, indent: 0}, content: [{type: 'text', text: '가짜 글'}]},
  {type: 'image', attrs: {src: 'drive:D1', alt: '', align: 'left', width: 150, wrap: null, row: null, wait: null, wide: null, posx: null, posy: null, whole: null}},
  {type: 'image', attrs: {src: 'drive:D2', alt: '', align: 'right', width: 240, wrap: null, row: null, wait: null, wide: true, posx: 20, posy: 80, whole: 1500}},
  {type: 'image', attrs: {src: 'drive:D3', alt: '', align: null, width: null, wrap: 'left', row: null, wait: null, wide: null, posx: null, posy: null, whole: null}},
  {type: 'photo_row', attrs: {tile: 120, wide: null}, content: [
    {type: 'image', attrs: {src: 'drive:D4', alt: '', align: null, width: null, wrap: null, row: 0, wait: null, wide: null, posx: 10, posy: null, whole: null, zoom: 250}},
    {type: 'image', attrs: {src: 'drive:D1', alt: '', align: null, width: null, wrap: null, row: 1, wait: 'WAIT123', wide: null, posx: null, posy: null, whole: null}}]}]}};
const lookPhotos = new Map([['drive:D1', {id: U1, key: K}], ['drive:D2', {id: U2, key: K}], ['drive:D3', {id: U3, key: K}], ['drive:D4', {id: U4, key: K}]]);
test('blogBlocks: 사진 크기·정렬·글 옆·글 폭 넘게·보이는 부분·전체 보이기·묶음 줄은 사본에 남는다(#3785)', () => {
  const c = blogBlocks({doc: looks}, lookPhotos)[0].doc.doc.content;
  assert.deepEqual(c[1].attrs, {src: `share:${U1}`, key: K, alt: '', align: 'left', width: 150});
  assert.deepEqual(c[2].attrs, {src: `share:${U2}`, key: K, alt: '', align: 'right', width: 240, wide: true, posx: 20, posy: 80, whole: 1500});
  assert.deepEqual(c[3].attrs, {src: `share:${U3}`, key: K, alt: '', wrap: 'left'});
  assert.deepEqual(c[4].attrs, {tile: 120, wide: null});
  assert.deepEqual(c[4].content.map(n => n.attrs), [{src: `share:${U4}`, key: K, alt: '', row: 0, posx: 10, zoom: 250}, {src: `share:${U1}`, key: K, alt: '', row: 1}]);
  assert.ok(!JSON.stringify(c).includes('WAIT123'), '올리는 중 표는 남지 않음');
});
test('blogBlocks: 사진 모양 값은 편집기 문서 거르기와 같은 범위만(틀린 값은 버림)', () => {
  const bad = {src: 'drive:D1', width: '150', align: 'justify', wrap: 'up', row: -1, wide: 'yes', posx: 101, posy: 2.5, whole: 50};
  const c = blogBlocks({doc: {v: 'ed1', doc: {type: 'doc', content: [{type: 'image', attrs: bad},
    {type: 'image', attrs: {src: 'drive:D1', width: 47}}, {type: 'image', attrs: {src: 'drive:D1', width: 2001, whole: 10001, row: 61}},
    {type: 'image', attrs: {src: 'drive:D1', wrap: 'right', width: 300, wide: true}}]}}}, lookPhotos)[0].doc.doc.content;
  const base = {src: `share:${U1}`, key: K};
  assert.deepEqual(c.map(n => n.attrs), [base, base, base, {...base, wrap: 'right'}], '글 옆 사진은 칸이 크기를 정해 저장 폭·글 폭 넘게를 버림(ed-schema와 같음)');
});
test('blogBlocks: 사진 모양 값도 서버 링크 길(noteBlocks)과 같은 사본(#3785)', async () => {
  const {noteBlocks} = await import('../supabase/functions/share-page-read/handler.ts');
  const ids = new Map([...lookPhotos].map(([src, v]) => [src, v.id]));
  const dropKey = v => JSON.parse(JSON.stringify(v, (k, x) => (k === 'key' ? undefined : x)));
  assert.deepEqual(dropKey(blogBlocks({doc: looks}, lookPhotos)), dropKey(noteBlocks({doc: looks}, ids)));
});
test('blogBlocks: 사본의 사진 모양 값은 읽기 그리기(cleanDoc)를 지나도 그대로', async () => {
  const {cleanDoc} = await import('../app/ed-schema.mjs');
  const doc = blogBlocks({doc: looks}, lookPhotos)[0].doc;
  const clean = cleanDoc(doc).doc.content;
  assert.deepEqual(clean[1].attrs, {src: `share:${U1}`, alt: '', align: 'left', width: 150});
  assert.deepEqual(clean[2].attrs, {src: `share:${U2}`, alt: '', align: 'right', width: 240, wide: true, posx: 20, posy: 80, whole: 1500});
  assert.deepEqual(clean[3].attrs, {src: `share:${U3}`, alt: '', wrap: 'left'});
  assert.deepEqual(clean[4].attrs, {tile: 120});
  assert.deepEqual(clean[4].content.map(n => n.attrs.row), [0, 1]);
  assert.equal(clean[4].content[0].attrs.zoom, 250); // 칸에 맞춰 자른 배율(#3663)도 공유 페이지·블로그 읽기까지
});
// 기록 넣기 01(요청 #4980): 넣은 기록은 비공개 기록이다. 공개 사본에도, 옛 판이 만든 사본을 읽는 서버 답에도 블록과 id가 없다.
const EMB = 'e5000000-0000-4000-8000-000000000001', REC = `https://work.example.org/app/?view=basket&rec=org_record.${EMB}`;
const embedNote = {raw_text: '이름', doc: {v: 'ed1', g: 2, doc: {type: 'doc', content: [
  {type: 'paragraph', content: [{type: 'text', text: '이름', marks: [{type: 'link', attrs: {href: REC}}]}, {type: 'text', text: '밖', marks: [{type: 'link', attrs: {href: 'https://example.com/'}}]}]},
  {type: 'record_embed', attrs: {kind: 'org_record', id: EMB}}, {type: 'toggle', content: [{type: 'paragraph'}, {type: 'record_embed', attrs: {kind: 'note', id: EMB}}]}]}}};
test('blogBlocks: 넣은 기록 블록과 id는 사본에 없고, 기록 링크는 글자만 남는다(서버 링크 길과 같은 사본)', async () => {
  const out = blogBlocks(embedNote);
  assert.doesNotMatch(JSON.stringify(out), /record_embed|e5000000|rec=/);
  assert.deepEqual(out, [{type: 'doc', doc: {v: 'ed1', doc: {type: 'doc', content: [
    {type: 'paragraph', content: [{type: 'text', text: '이름'}, {type: 'text', text: '밖', marks: [{type: 'link', attrs: {href: 'https://example.com/'}}]}]},
    {type: 'toggle', content: [{type: 'paragraph'}]}]}}}]);
  const {noteBlocks} = await import('../supabase/functions/share-page-read/handler.ts');
  assert.deepEqual(noteBlocks(embedNote), out);
  const letters = {raw_text: `주소 ${REC}`, doc: null};
  assert.deepEqual(blogBlocks(letters), noteBlocks(letters));
  assert.doesNotMatch(JSON.stringify(blogBlocks(letters)), /e5000000/);
});
test('블로그 읽기 서버: 옛 판이 만든 사본에 넣은 기록이 남아 있어도 글·미리보기 답에 없다', async () => {
  const {store, reader, KEYS, IDS, URL_, ORIGIN} = await import('./security/blog-read-harness.mjs');
  const {createShareReadHandler} = await import('../supabase/functions/share-page-read/handler.ts');
  const s = store();
  s.pages.find(p => p.id === IDS.pageA).blocks = [{type: 'doc', doc: embedNote.doc}];
  const handler = createShareReadHandler(reader(s), {log: () => {}});
  for (const extra of [{}, {preview: true}]) {
    const r = await handler(new Request(URL_, {method: 'POST', headers: {Origin: ORIGIN, 'Content-Type': 'application/json'}, body: JSON.stringify({blog: 'post', post: KEYS.postA, ...extra})}));
    assert.equal(r.status, 200);
    const text = await r.text();
    assert.match(text, /이름/); assert.doesNotMatch(text, /record_embed|e5000000|rec=/);
  }
});

// 노트 달력 블록 ②(요청 #4349): 블로그 공개 사본에도 달력 자리와 보기 종류만 싣는다(서버 링크 길과 같은 사본).
test('blogBlocks: 달력 블록은 보기 종류만 남고 기준 날짜·캘린더 키는 사본에 없다', async () => {
  const note = {raw_text: '', doc: {v: 'ed1', doc: {type: 'doc', content: [
    {type: 'calendar', attrs: {view: 'week', anchor: '2031-02-03', cals: ['c0ffee123456'], weekShape: 'list', open: true, snap: {events: ['비밀 일정']}}}]}}};
  const out = blogBlocks(note);
  assert.deepEqual(out, [{type: 'doc', doc: {v: 'ed1', doc: {type: 'doc', content: [{type: 'calendar', attrs: {view: 'week'}}]}}}]);
  const {noteBlocks} = await import('../supabase/functions/share-page-read/handler.ts');
  assert.deepEqual(noteBlocks(note), out);
  const marked = {raw_text: '', doc: {v: 'ed1', doc: {type: 'doc', content: [{type: 'paragraph', content: [{type: 'text', text: '글', marks: [note.doc.doc.content[0], {type: 'strong'}]}]}]}}};
  assert.deepEqual(blogBlocks(marked)[0].doc.doc.content, [{type: 'paragraph', content: [{type: 'text', text: '글', marks: [{type: 'strong'}]}]}]);
  assert.deepEqual(noteBlocks(marked), blogBlocks(marked));
  const letters = {raw_text: '[달력: 한 달 · 2031년 2월(오늘 따라감)]\n- [달력: 한 주 · 2031년 2월 3일~9일] | 옆 칸', doc: null};
  assert.deepEqual(blogBlocks(letters)[0].doc.doc.content.map(p => p.content[0].text), ['[달력]', '- [달력] | 옆 칸']);
  assert.deepEqual(blogBlocks(letters), noteBlocks(letters));
  assert.doesNotMatch(JSON.stringify(blogBlocks(letters)), /2031/);
});
test('블로그 읽기 서버: 옛 판이 만든 사본에 달력 설정이 남아 있어도 글·미리보기 답에는 보기 종류만 있다', async () => {
  const {store, reader, KEYS, IDS, URL_, ORIGIN} = await import('./security/blog-read-harness.mjs');
  const {createShareReadHandler} = await import('../supabase/functions/share-page-read/handler.ts');
  const s = store();
  s.pages.find(p => p.id === IDS.pageA).blocks = [{type: 'doc', doc: {v: 'ed1', doc: {type: 'doc', content: [{type: 'paragraph', content: [{type: 'text', text: '앞글'}]},
    {type: 'calendar', attrs: {view: 'week', anchor: '2031-02-03', cals: ['c0ffee123456'], weekShape: 'list', open: true}}]}}}];
  const handler = createShareReadHandler(reader(s), {log: () => {}});
  for (const extra of [{}, {preview: true}]) {
    const r = await handler(new Request(URL_, {method: 'POST', headers: {Origin: ORIGIN, 'Content-Type': 'application/json'}, body: JSON.stringify({blog: 'post', post: KEYS.postA, ...extra})}));
    assert.equal(r.status, 200);
    const text = await r.text();
    assert.match(text, /앞글/); assert.doesNotMatch(text, /2031|c0ffee|anchor|cals|weekShape/);
    if (!extra.preview) assert.match(text, /"type":"calendar","attrs":\{"view":"week"\}/);
  }
});
