// DAY-합치기 ②(요청 #4273): 홈 '오늘 한 일' 줄 = 그날 일기 글의 줄. 한 줄 더하기·고치기·지우기·되살리기가 일기 글에
// 정확히 그 줄만 바꾸는지(옛 글의 빈 줄·다른 줄, 새 편집기 글의 다른 문단·서식은 그대로), 서식 있는 줄은 고치지 않는지,
// 저장 길(journal-data.js changeWorkDay)이 일기 행(kind=diary)에 doc까지 함께 쓰는지 본다. 모든 글은 가짜다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {dayLines, applyDayLines, lineDiff} from '../app/day-lines-model.mjs';
import {toPlain} from '../app/ed-text.mjs';

const mod = import('../app/journal-data.js');
const P = text => ({type:'paragraph', attrs:{style:'body2'}, content:[{type:'text', text}]});
const docRow = (...blocks) => { const doc = {v:'ed1', doc:{type:'doc', content:blocks}}; return {id:'d1', raw_text:toPlain(doc), doc, updated_at:'u1', attachments:[]}; };

test('dayLines: non-empty trimmed lines; a photo-only day (one space) has none', () => {
  assert.deepEqual(dayLines({raw_text:'가짜 하나\n\n  가짜 둘  \n'}), ['가짜 하나', '가짜 둘']);
  assert.deepEqual(dayLines({raw_text:' '}), []);
  assert.deepEqual(dayLines(null), []);
});

test('lineDiff: one insert, remove or replace, or a run added at the end or taken out; any other change is refused', () => {
  assert.deepEqual(lineDiff(['a', 'b'], ['a', 'b', 'c']), {kind:'insert', at:2, text:'c'});
  assert.deepEqual(lineDiff(['a', 'b', 'c'], ['a', 'c']), {kind:'remove', at:1});
  assert.deepEqual(lineDiff(['a', 'b'], ['a', 'x']), {kind:'replace', at:1, text:'x'});
  assert.deepEqual(lineDiff(['a'], ['a']), {kind:'none', at:1});
  assert.deepEqual(lineDiff(['a'], ['a', 'b', 'c']), {kind:'insert', at:1, texts:['b', 'c']});
  assert.deepEqual(lineDiff(['a', 'b', 'c', 'd'], ['a', 'd']), {kind:'remove', at:1, count:2});
  assert.throws(() => lineDiff(['a', 'd'], ['a', 'b', 'c', 'd']), e => e.code === 'line_missing', '가운데에 여러 줄 넣기는 받지 않는다');
  assert.throws(() => lineDiff(['a', 'b'], ['x', 'y']), e => e.code === 'line_missing');
});

test('old text (no doc): only that line changes, blank lines between paragraphs stay', () => {
  const row = {raw_text:'가짜 일기 첫 문단\n\n가짜 둘째 문단\n가짜 한 줄'};
  const before = dayLines(row);
  assert.equal(applyDayLines(row, before, [...before, '새 가짜 줄']).raw_text, '가짜 일기 첫 문단\n\n가짜 둘째 문단\n가짜 한 줄\n새 가짜 줄');
  assert.equal(applyDayLines(row, before, ['가짜 일기 첫 문단', '고친 가짜', '가짜 한 줄']).raw_text, '가짜 일기 첫 문단\n\n고친 가짜\n가짜 한 줄');
  assert.equal(applyDayLines(row, before, ['가짜 일기 첫 문단', '가짜 한 줄']).raw_text, '가짜 일기 첫 문단\n\n가짜 한 줄');
  assert.equal(applyDayLines(row, before, ['되살린 줄', ...before]).raw_text, '되살린 줄\n가짜 일기 첫 문단\n\n가짜 둘째 문단\n가짜 한 줄');
  assert.equal(applyDayLines({raw_text:'하나'}, ['하나'], []).raw_text, '');
  // A photo-only day: the first line becomes its text.
  assert.equal(applyDayLines({raw_text:' '}, [], ['첫 가짜 줄']).raw_text, '첫 가짜 줄');
});

test('new editor text (doc): a line is a plain paragraph; other paragraphs and formats stay; raw text follows the doc', () => {
  const bold = {type:'paragraph', attrs:{style:'body2'}, content:[{type:'text', text:'굵은 가짜', marks:[{type:'strong'}]}]};
  const row = docRow(P('가짜 문단'), bold, P('가짜 끝'));
  const before = dayLines(row);
  assert.deepEqual(before, ['가짜 문단', '굵은 가짜', '가짜 끝']);
  const added = applyDayLines(row, before, [...before, '더한 가짜']);
  assert.deepEqual(added.doc.doc.content.map(b => b.content[0].text), ['가짜 문단', '굵은 가짜', '가짜 끝', '더한 가짜']);
  assert.deepEqual(added.doc.doc.content[1].content[0].marks, [{type:'strong'}]);
  assert.equal(added.raw_text, toPlain(added.doc));
  const edited = applyDayLines(row, before, ['고친 가짜 문단', '굵은 가짜', '가짜 끝']);
  assert.equal(edited.doc.doc.content[0].content[0].text, '고친 가짜 문단');
  const removed = applyDayLines(row, before, ['가짜 문단', '굵은 가짜']);
  assert.equal(removed.doc.doc.content.length, 2);
  // A line with a format is not edited here (the screen tells to edit it in the diary).
  assert.throws(() => applyDayLines(row, before, ['가짜 문단', '고친 굵은', '가짜 끝']), e => e.code === 'line_formatted');
  // A paragraph with line breaks: each piece is a line.
  const br = docRow({type:'paragraph', attrs:{style:'body2'}, content:[{type:'text', text:'윗 가짜'}, {type:'hard_break'}, {type:'text', text:'아랫 가짜'}]});
  const two = applyDayLines(br, ['윗 가짜', '아랫 가짜'], ['윗 가짜']);
  assert.deepEqual(dayLines(two), ['윗 가짜']);
  // The last line gone: no letters, no doc.
  const last = applyDayLines(docRow(P('하나')), ['하나'], []);
  assert.deepEqual([last.raw_text, last.doc], ['', null]);
});

const runtime = handler => {
  const calls = [];
  return {calls, context:{read:() => ({workspace:{id:'w'}, user:{id:'u'}})}, api:async (path, o = {}) => { calls.push({path, ...o}); return handler(path, o); }};
};

test('save path: the day\'s diary row gets the new line (with its doc); a photo day keeps its row when its last line goes', async () => {
  const m = await mod;
  const row = docRow(P('가짜 문단'));
  let rt = runtime((path, o) => [{...row, ...o.body}]);
  const saved = await m.changeWorkDay({day:'2026-10-06', row, change:m.addLine('홈에서 쓴 가짜')}, rt);
  assert.equal(rt.calls[0].method, 'PATCH'); assert.match(rt.calls[0].path, /kind=eq\.diary/); assert.match(rt.calls[0].path, /updated_at=eq\.u1/);
  assert.deepEqual(dayLines(saved.row), ['가짜 문단', '홈에서 쓴 가짜']);
  assert.deepEqual(rt.calls[0].body.doc.doc.content.map(b => b.content[0].text), ['가짜 문단', '홈에서 쓴 가짜']);
  // Last line removed on a day that still has photos: PATCH (letters empty), not DELETE.
  const photoDay = {id:'d2', raw_text:'하나', doc:null, updated_at:'u2', attachments:[{drive_file_id:'f', mime_type:'image/jpeg'}]};
  rt = runtime((path, o) => [{...photoDay, ...o.body}]);
  const kept = await m.changeWorkDay({day:'2026-10-06', row:photoDay, change:m.removeLine(0, '하나')}, rt);
  assert.equal(rt.calls[0].method, 'PATCH'); assert.equal(rt.calls[0].body.raw_text, ''); assert.ok(kept.row);
  // A formatted line is refused before any write.
  const bold = docRow({type:'paragraph', attrs:{style:'body2'}, content:[{type:'text', text:'굵게', marks:[{type:'strong'}]}]});
  rt = runtime(() => []);
  await assert.rejects(m.changeWorkDay({day:'2026-10-06', row:bold, change:m.editLine(0, '굵게', '고침')}, rt), e => e.code === 'line_formatted');
  assert.equal(rt.calls.length, 0);
});

// 요청 #4965: 맨 끝에 한 줄 더하기는 사진·서식 줄이 있어도 되고, 있던 블록과 글자는 하나도 바뀌지 않는다.
const photo = {type:'image', attrs:{src:'drive:FAKE_photo_1', alt:'가짜 사진', width:240}};
const rich = () => [P('가짜 첫 줄'), photo,
  {type:'photo_row', content:[{type:'image', attrs:{src:'drive:FAKE_photo_2'}}, {type:'image', attrs:{src:'drive:FAKE_photo_3'}}]},
  {type:'heading', attrs:{level:2}, content:[{type:'text', text:'가짜 제목'}]},
  {type:'paragraph', attrs:{style:'body2'}, content:[{type:'text', text:'굵은 가짜', marks:[{type:'strong'}]}]},
  {type:'bullet_list', content:[{type:'list_item', content:[P('가짜 항목')]}]}];
const append = (row, text) => { const before = dayLines(row); return applyDayLines(row, before, [...before, text]); };

test('append at the end keeps every block and letter: photos and formats, raw text with or without the photo lines', () => {
  const whole = docRow(...rich());
  // 저장된 글자가 doc에서 뽑은 것과 같은 날, 사진 줄이 글자에 없는 날, 글자 줄이 더 적은 날.
  for (const raw_text of [whole.raw_text, '가짜 첫 줄\n\n가짜 제목\n\n굵은 가짜\n\n- 가짜 항목', '가짜 첫 줄', ' ']) {
    const row = {...whole, raw_text};
    const frozen = JSON.stringify(row.doc);
    const out = append(row, '더한 가짜');
    assert.equal(JSON.stringify(row.doc), frozen, '받은 행은 그대로');
    assert.equal(JSON.stringify(out.doc.doc.content.slice(0, -1)), JSON.stringify(row.doc.doc.content), '있던 블록은 글자 하나 안 바뀜');
    assert.deepEqual(out.doc.doc.content.at(-1), P('더한 가짜'));
    assert.equal(out.doc.v, 'ed1');
    assert.equal(out.raw_text, raw_text.trim() ? `${raw_text}\n\n더한 가짜` : '더한 가짜');
  }
  assert.equal(append(whole, '더한 가짜').raw_text, toPlain(append(whole, '더한 가짜').doc), '평소에는 글자와 doc이 같은 모양');
});

test('editing or removing an existing line is still refused when the lines of a formatted day cannot be matched', () => {
  const row = {...docRow(...rich()), raw_text:'가짜 첫 줄\n가짜 제목'}, before = dayLines(row);
  assert.throws(() => applyDayLines(row, before, ['고친 첫 줄', '가짜 제목']), e => e.code === 'line_formatted');
  assert.throws(() => applyDayLines(row, before, ['가짜 첫 줄']), e => e.code === 'line_formatted');
  const full = docRow(...rich()), lines = dayLines(full);
  assert.throws(() => applyDayLines(full, lines, lines.map(l => (l === '굵은 가짜' ? '고친 가짜' : l))), e => e.code === 'line_formatted');
});

test('the line just appended can be taken back without touching the photos', () => {
  const row = docRow(...rich()), added = append(row, '더한 가짜');
  const next = {...row, ...added}, lines = dayLines(next);
  const back = applyDayLines(next, lines, lines.slice(0, -1));
  assert.equal(back.raw_text, row.raw_text);
  assert.deepEqual(back.doc.doc.content.filter(b => b.type === 'image' || b.type === 'photo_row').length, 2);
});

test('요청 5457: 끝에 여러 줄 더하기·그 줄들만 빼기 — 옛 글의 빈 줄, 편집기 글의 서식·사진 블록은 그대로', () => {
  const old = {raw_text:'가짜 아침\n\n가짜 점심\n', doc:null};
  const added = applyDayLines(old, ['가짜 아침', '가짜 점심'], ['가짜 아침', '가짜 점심', '· 10:00 하나', '둘', '셋']);
  assert.equal(added.raw_text, '가짜 아침\n\n가짜 점심\n· 10:00 하나\n둘\n셋');
  assert.equal(applyDayLines(added, dayLines(added), ['가짜 아침', '가짜 점심']).raw_text, '가짜 아침\n\n가짜 점심');
  const doc = {type:'doc', content:[
    {type:'paragraph', attrs:{style:'body2'}, content:[{type:'text', text:'굵은 가짜', marks:[{type:'strong'}]}]},
    {type:'paragraph', attrs:{style:'body2'}, content:[{type:'text', text:'가짜 보통'}]},
  ]};
  const row = {raw_text:'굵은 가짜\n\n가짜 보통', doc};
  const more = applyDayLines(row, dayLines(row), [...dayLines(row), '· 10:00 하나', '둘']);
  assert.equal(more.raw_text, '굵은 가짜\n\n가짜 보통\n\n· 10:00 하나\n\n둘');
  assert.deepEqual((more.doc.doc || more.doc).content.slice(0, 2), doc.content);
  const back = applyDayLines(more, dayLines(more), dayLines(row));
  assert.deepEqual(dayLines(back), dayLines(row));
  assert.deepEqual((back.doc.doc || back.doc).content[0].content, doc.content[0].content, '서식 있는 문단은 그대로');
  assert.throws(() => applyDayLines(row, dayLines(row), []), e => e.code === 'line_formatted', '서식 있는 줄은 빼지 않는다');
});
