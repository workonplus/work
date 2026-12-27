// 기록 넣기 06·08(요청 #4980): app/embed-model.mjs — 본문에서 넣은 기록 뽑기, 읽을 곳 정하기, 잠금 지키기, 요청 나누기, 저절로 이을 것 가리기. 이름·id는 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import {embedsOf, embedPlan, trashKind, pickTarget, guardRow, askChunks, localRow, goneText, dayText, recLinkHref, recLinkTarget, mentionsOf, newMentions, embedPlace, tiePlan, PICK_CHIPS, LOOK_ITEMS} from '../app/embed-model.mjs';
import {noteLinkHref} from '../app/note-link-model.mjs';

const U = n => `70000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const em = (kind, n, look) => ({type: 'record_embed', attrs: {kind, id: U(n), ...(look ? {look} : {})}});
const p = (text, href) => ({type: 'paragraph', content: [{type: 'text', text, ...(href ? {marks: [{type: 'link', attrs: {href}}]} : {})}]});
const doc = (...content) => ({v: 'ed1', doc: {type: 'doc', content}});
const BASE = 'https://app.example/app/?view=basket';

test('뽑기: 문서 차례, 접기 안 포함, 모양이 맞는 것만', () => {
  const got = embedsOf(doc(p('가'), em('meeting', 1, 'full'), {type: 'toggle', content: [p('접기'), em('note', 2, 'line')]}, em('org_record', 3), {type: 'record_embed', attrs: {kind: 'note', id: 'x'}}));
  assert.deepEqual(got, [{kind: 'meeting', id: U(1), look: 'full'}, {kind: 'note', id: U(2), look: 'line'}, {kind: 'org_record', id: U(3), look: ''}]);
  assert.deepEqual(embedsOf(null), []);
});

test('읽을 곳: 자기 자신·잠긴 노트는 묻지 않고, 글까지 가진 노트는 화면에서, 그 밖은 서버', () => {
  const notes = [{id: U(1), raw_text: '가상 글'}, {id: U(2), raw_text: '비밀', metadata: {folder_id: 'f'}}, {id: U(3)}];
  const plan = embedPlan([{kind: 'note', id: U(9)}, {kind: 'note', id: U(2)}, {kind: 'note', id: U(1)}, {kind: 'note', id: U(3)}, {kind: 'note', id: U(4)}, {kind: 'meeting', id: U(5)}, {kind: 'telegram', id: U(6)}],
    {selfId: U(9), notes, hidden: n => n.metadata?.folder_id === 'f'});
  assert.deepEqual(plan.map(x => x.from), ['self', 'lock', 'local', 'ask', 'ask', 'ask', 'unknown']);
  assert.equal(plan[1].note, undefined); // 잠긴 노트는 글을 싣지 않는다
});

test('서버 답 지키기: 폴더 칸이 잠근 폴더면 받은 글·제목을 버린다(휴지통 답도)', () => {
  const hidden = n => n.metadata.folder_id === 'f';
  assert.deepEqual(guardRow({state: 'live', title: '비밀 제목', head: '비밀 글', folder_id: 'f'}, hidden), {state: 'lock'});
  assert.deepEqual(guardRow({state: 'trash', title: '비밀 제목', folder_id: 'f'}, hidden), {state: 'lock'});
  assert.equal(guardRow({state: 'live', title: '보이는 글', folder_id: 'g'}, hidden).title, '보이는 글');
  assert.equal(guardRow({state: 'live', title: '조직 기록'}, () => true).title, '조직 기록'); // 폴더 칸이 없는 종류는 노트 잠금과 무관
  assert.deepEqual(guardRow(null), {state: 'gone'});
});

test('휴지통 종류·같은 기록 맞추기·낱말', () => {
  assert.deepEqual(['note', 'meeting', 'org_record', 'reading', 'x'].map(trashKind), ['note', 'report', 'org_record', 'reading', '']);
  assert.deepEqual(pickTarget({kind: 'note', id: U(1), record_kind: 'report', record_ref: U(2)}), {kind: 'meeting', id: U(2)});
  assert.deepEqual(pickTarget({type: 'reading', ref: U(3), note_id: U(4)}), {kind: 'note', id: U(4)});
  assert.deepEqual(pickTarget({type: 'reading', ref: U(3)}), {kind: 'reading', id: U(3)});
  assert.deepEqual(pickTarget({kind: 'note', id: U(1), record_kind: 'org', record_ref: U(2)}), {kind: 'note', id: U(1)});
  assert.equal(pickTarget({type: 'telegram', ref: U(1)}), null);
  assert.equal(goneText('meeting'), '지워진 사업 보고');
  assert.equal(goneText('reading'), '지워진 저장한 글');
  assert.equal(dayText('2026-12-23T16:00:00Z'), '12.24'); // 서울 날짜
});

test('요청 나누기: 50개씩, 전체 글은 한 번에 3개까지', () => {
  const refs = n => Array.from({length: n}, (_, i) => ({kind: 'meeting', id: U(i)}));
  assert.deepEqual(askChunks(refs(3)).map(c => c.length), [3]);
  assert.deepEqual(askChunks(refs(51)).map(c => c.length), [50, 1]);
  assert.deepEqual(askChunks(refs(4).map(r => ({...r, full: true}))).map(c => c.length), [3, 1]);
  assert.deepEqual(askChunks([]), []);
});

test('화면이 가진 노트 → 답 모양: 앞 300자와 더 있음, 전체 글은 서식', () => {
  const row = localRow({id: U(1), title: '', raw_text: '첫 줄\n' + '가'.repeat(400), doc: {v: 'ed1'}, updated_at: '2026-12-24T00:00:00Z'}, {full: true});
  assert.equal(row.state, 'live'); assert.equal(row.title, '첫 줄'); assert.equal(row.head.length, 300); assert.equal(row.more, true); assert.deepEqual(row.doc, {v: 'ed1'});
});

test('이름만 넣은 기록 주소: 만들고 읽기 — 우리 앱 주소일 때만', () => {
  const href = recLinkHref('meeting', U(5), BASE);
  assert.equal(href, `https://app.example/app/?view=basket&rec=meeting.${U(5)}`);
  assert.deepEqual(recLinkTarget(href, BASE), {kind: 'meeting', id: U(5)});
  assert.equal(recLinkTarget(href.replace('app.example', 'evil.example'), BASE), null);
  assert.equal(recLinkTarget(`https://app.example/app/?view=basket&rec=telegram.${U(5)}`, BASE), null);
  assert.equal(recLinkHref('note', U(5), BASE), ''); // 노트는 note= 주소(note-link-model.mjs)
  assert.equal(recLinkHref('meeting', 'x', BASE), '');
});

test('저절로 이을 것: 칸·노트 링크·기록 링크를 합쳐 겹침 없이, 연 때 있던 것은 뺀다', () => {
  const opened = mentionsOf(doc(em('meeting', 1), p('노트', noteLinkHref(U(2), BASE))), BASE);
  assert.deepEqual(opened, [{kind: 'meeting', id: U(1)}, {kind: 'note', id: U(2)}]);
  const now = mentionsOf(doc(em('meeting', 1), em('meeting', 1, 'line'), p('노트', noteLinkHref(U(2), BASE)), p('기록', recLinkHref('org_record', U(3), BASE)), p('같은 기록', recLinkHref('org_record', U(3), BASE)),
    em('reading', 4), p('밖', 'https://example.com/?view=basket&rec=meeting.' + U(8))), BASE);
  assert.deepEqual(now.map(m => m.kind + m.id.slice(-1)), ['meeting1', 'reading4', 'note2', 'org_record3']);
  assert.deepEqual(newMentions(opened, now), [{kind: 'reading', id: U(4)}, {kind: 'org_record', id: U(3)}]);
  assert.deepEqual(newMentions(now, now), []);
});

test('07 넣는 자리: 도구 줄·/는 맨 위 단·접기 안이면 칸, 표 칸·목록·인용 안이면 이름만. [[는 빈 줄에서만 칸', () => {
  assert.equal(embedPlace({via: 'tool', parents: []}), 'block'); // 맨 위 단의 글 있는 줄·빈 줄 모두(줄 아래에 놓인다)
  assert.equal(embedPlace({via: 'tool', parents: ['toggle']}), 'block');
  assert.equal(embedPlace({via: 'tool', parents: ['toggle', 'toggle']}), 'block');
  for (const parents of [['table', 'table_row', 'table_cell'], ['bullet_list', 'list_item'], ['blockquote'], ['toggle', 'bullet_list', 'list_item'], ['columns', 'column']]) assert.equal(embedPlace({via: 'tool', parents}), 'name', parents.join('>'));
  assert.equal(embedPlace({via: 'tool', parents: [], code: true}), 'name');
  assert.equal(embedPlace({via: 'typing', parents: [], lineOnly: true}), 'block');
  assert.equal(embedPlace({via: 'typing', parents: [], lineOnly: false}), 'name'); // 글 중간
  assert.equal(embedPlace({via: 'typing', parents: ['toggle'], lineOnly: true}), 'block');
  assert.equal(embedPlace({via: 'typing', parents: ['blockquote'], lineOnly: true}), 'name');
  assert.deepEqual(PICK_CHIPS.map(c => c[1]), ['전체', '노트', '조직 기록', '사업 보고', '저장한 글']);
  assert.deepEqual(LOOK_ITEMS, [['line', '한 줄'], ['', '앞 몇 줄'], ['full', '전체 글']]);
});

test('08 저장 뒤 이을 것: 넣기 명령으로 넣어 본문에 새로 생긴 것만, 한 번씩', () => {
  const m = (kind, n) => ({kind, id: U(n)});
  // 새로 넣은 조직 기록·저장한 글·사업 보고
  let plan = tiePlan({opened: [m('note', 1)], put: [m('org_record', 2), m('reading', 3), m('meeting', 4), m('org_record', 2)], now: [m('note', 1), m('org_record', 2), m('reading', 3), m('meeting', 4)]});
  assert.deepEqual(plan.want, [m('org_record', 2), m('reading', 3), m('meeting', 4)]);
  assert.deepEqual(plan.opened, [m('note', 1)]);
  // 연 때 이미 있던 칸만 있는 저장 → 0
  assert.deepEqual(tiePlan({opened: [m('meeting', 4)], put: [], now: [m('meeting', 4)]}).want, []);
  // 붙여넣기·복제로 들어온 칸(넣기 명령을 거치지 않음) → 0, 그리고 다음 저장의 기준에 들어가 뒤에도 잇지 않는다
  plan = tiePlan({opened: [], put: [], now: [m('org_record', 5)]});
  assert.deepEqual(plan.want, []); assert.deepEqual(plan.opened, [m('org_record', 5)]);
  // 넣었다가 저장 전에 뺀 것 → 0
  assert.deepEqual(tiePlan({opened: [], put: [m('org_record', 6)], now: []}).want, []);
  // ✕로 끊은 뒤 본문을 조금 고쳐 저장: 이은 뒤에는 opened에 들어 있어 되살리지 않는다
  assert.deepEqual(tiePlan({opened: [m('org_record', 2)], put: [], retry: [], now: [m('org_record', 2)]}).want, []);
  // 잇기 실패 → 다음 저장에서 한 번 더(retry), 그사이 뺐으면 그만
  assert.deepEqual(tiePlan({opened: [], retry: [m('reading', 3)], now: [m('reading', 3)]}).want, [m('reading', 3)]);
  assert.deepEqual(tiePlan({opened: [], retry: [m('reading', 3)], now: []}).want, []);
  // 자기 자신·잠긴 노트는 잇지 않는다(잠금을 푼 뒤 넣은 것은 잇는다)
  plan = tiePlan({opened: [], put: [m('note', 7), m('note', 8), m('note', 9)], now: [m('note', 7), m('note', 8), m('note', 9)], selfId: U(7).toUpperCase(), locked: id => id === U(8)});
  assert.deepEqual(plan.want, [m('note', 9)]);
});
