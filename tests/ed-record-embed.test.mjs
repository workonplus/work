// 기록 넣기 01(요청 #4980, docs/design/note-record-embed.md 2절): 본문에 넣은 기록 블록(record_embed)을 알아보고 지킨다.
// 브라우저 없이: 정리(cleanDoc)·Edge 사본·글자·마크다운·읽기 그리기·링크 무늬·공개 글 거르기·저장 표시(g). 합성 자료만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {cleanDoc, isEmptyDoc, embedOf, recLinkRef, publicValue, publicText, DOC_GEN, EMBED_KINDS, TOGGLE_DEPTH_MAX} from '../app/ed-schema.mjs';
import {toPlain, toTelegram, toHangul} from '../app/ed-text.mjs';
import {docToMarkdown} from '../app/ed-markdown-out.mjs';
import {createNoteDoc, saveNoteDoc, saveImportedNote} from '../app/basket-data.js';

const id = n => `e5000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const p = text => ({type: 'paragraph', attrs: {style: 'body2'}, ...(text ? {content: [{type: 'text', text}]} : {})});
const ed1 = (...content) => ({v: 'ed1', doc: {type: 'doc', content}});
const em = (n, kind = 'meeting', extra = {}) => ({type: 'record_embed', attrs: {kind, id: id(n), ...extra}});
const content = (...list) => cleanDoc(ed1(...list)).doc.content;
const cell = (...list) => ({type: 'table', content: [{type: 'table_row', content: [{type: 'table_cell', attrs: {colspan: 1, rowspan: 1}, content: list}]}]});

test('정리: 맨 위 단·접기 안의 넣은 기록은 그 자리에 그대로', () => {
  const toggle = {type: 'toggle', content: [p('접기'), em(2, 'note', {look: 'full'}), p('뒤')]};
  assert.deepEqual(content(p('앞'), em(1), toggle, p('끝')), [p('앞'), em(1), toggle, p('끝')]);
  assert.deepEqual(content(em(1)), [em(1)], '칸만 있는 글도 그대로');
  assert.equal(isEmptyDoc(ed1(em(1))), false);
  assert.deepEqual(content(em(1), em(1)), [em(1), em(1)], '맨 위에 둘이면 둘 다 그 자리에');
});
test('정리: look은 아는 값만, id는 소문자로, 모르는 칸은 버림, 모르는 종류(낱말 모양)는 지킴', () => {
  assert.deepEqual(content(em(1, 'meeting', {look: 'line'}), em(2, 'meeting', {look: 'huge', title: '제목'}), em(3, 'record_link')),
    [em(1, 'meeting', {look: 'line'}), em(2), em(3, 'record_link')]);
  assert.deepEqual(embedOf({type: 'record_embed', attrs: {kind: 'note', id: id(1).toUpperCase()}}), em(1, 'note'));
  assert.deepEqual(EMBED_KINDS, ['note', 'org_record', 'meeting', 'reading']);
});
test('정리: 종류·id 모양이 틀리면 버리고, 안에 든 글자도 남기지 않는다', () => {
  for (const attrs of [{kind: 'Meeting', id: id(1)}, {kind: 'a'.repeat(41), id: id(1)}, {kind: '', id: id(1)}, {id: id(1)}, {kind: 'note', id: 'x'}, {kind: 'note'}, null]) {
    assert.deepEqual(content(p('글'), {type: 'record_embed', attrs, content: [{type: 'text', text: '속글자'}]}), [p('글')], JSON.stringify(attrs));
  }
});
test('정리: 표 칸·목록·인용·좌우 칸·문단·모르는 블록 안에 있던 것은 본문 끝으로, 같은 기록은 한 번만', () => {
  const list = {type: 'bullet_list', content: [{type: 'list_item', content: [p('줄'), em(2)]}]};
  const quote = {type: 'blockquote', content: [p('인용'), em(3), em(2)]};
  const cols = {type: 'columns', content: [{type: 'column', content: [p('왼'), em(4)]}, {type: 'column', content: [p('오')]}]};
  const inline = {type: 'paragraph', content: [{type: 'text', text: '글'}, em(5)]};
  const unknown = {type: 'mystery', content: [em(6), {type: 'text', text: '모름'}]};
  const out = content(em(1), cell(p('칸'), em(1), em(7)), list, quote, cols, inline, unknown);
  assert.deepEqual(out.map(n => n.type), ['record_embed', 'table', 'bullet_list', 'blockquote', 'columns', 'paragraph', 'paragraph', ...Array(6).fill('record_embed')]);
  assert.deepEqual(out.slice(7).map(n => n.attrs.id), [7, 2, 3, 4, 5, 6].map(id), '문서 차례대로, 이미 맨 위에 있는 1은 붙이지 않음');
  assert.doesNotMatch(JSON.stringify(out.slice(1, 7)), /record_embed/);
});
test('정리: 상한보다 깊은 접기·글 길이 한도로 잘린 뒤쪽에 있던 것도 잃지 않는다', () => {
  let deep = {type: 'toggle', content: [p('속'), em(1)]};
  for (let i = 0; i < TOGGLE_DEPTH_MAX + 1; i++) deep = {type: 'toggle', content: [p('겉' + i), deep]};
  assert.equal(JSON.stringify(content(deep)).split(id(1)).length, 2);
  let far = {type: 'blockquote', content: [em(2)]};
  for (let i = 0; i < 60; i++) far = {type: 'blockquote', content: [far]};
  assert.deepEqual(content(far).at(-1), em(2));
  assert.deepEqual(content(...Array.from({length: 20001}, () => p('')), em(3)).at(-1), em(3));
});
test('정리: 두 번 해도 같은 결과이고 받은 값은 고치지 않는다', () => {
  const raw = ed1(p('앞'), cell(p('칸'), em(2)), em(1), {type: 'toggle', content: [em(3)]});
  const before = JSON.stringify(raw), once = cleanDoc(raw);
  assert.deepEqual(cleanDoc(once), once);
  assert.equal(JSON.stringify(raw), before);
  assert.deepEqual(cleanDoc({...raw, g: DOC_GEN}), once, '읽을 때 세대 표시는 떨어진다');
});
test('Edge 사본(_shared/ed-schema.mjs)의 머리말 아래가 앱 파일과 같다', () => {
  const app = readFileSync('app/ed-schema.mjs', 'utf8'), edge = readFileSync('supabase/functions/_shared/ed-schema.mjs', 'utf8');
  assert.equal(edge.split('\n').slice(2).join('\n'), app);
});

test('글자: toPlain은 늘 [넣은 기록] 한 줄(종류·제목·id 없음), 칸만 있는 글도 빈 글이 아님', () => {
  assert.equal(toPlain(ed1(p('앞'), em(1), p('뒤'))), '앞\n\n[넣은 기록]\n\n뒤');
  assert.equal(toPlain(ed1(em(1))), '[넣은 기록]');
  assert.equal(toPlain(ed1(em(1)), () => '새는 제목'), '[넣은 기록]');
});
test('글자: 제목 풀이를 주면 텔레그램·한글 복사가 [종류 이름] 제목, 모르면 [넣은 기록]', () => {
  const asked = [], titleOf = ref => { asked.push(ref); return ref.id === id(9) ? '' : '가상 <제목>\n둘째'; };
  assert.equal(toTelegram(ed1(em(1)), titleOf), '[사업 보고] 가상 <제목> 둘째');
  assert.deepEqual(asked, [{kind: 'meeting', id: id(1)}]);
  assert.equal(toTelegram(ed1(em(1, 'reading')), titleOf), '[저장한 글] 가상 <제목> 둘째');
  assert.equal(toTelegram(ed1({type: 'toggle', content: [p('접기'), em(1, 'note')]}), titleOf), '접기\n\n[노트] 가상 <제목> 둘째');
  assert.equal(toTelegram(ed1(em(9)), titleOf), '[넣은 기록]');
  assert.equal(toTelegram(ed1(em(1, 'record_link')), titleOf), '[넣은 기록]', '모르는 종류');
  assert.equal(toTelegram(ed1(em(1))), '[넣은 기록]');
  for (const extra of [[], [cell(p('칸'))]]) {
    const got = toHangul(ed1(em(1), ...extra), titleOf);
    assert.match(got.text, /^\[사업 보고\] 가상 <제목> 둘째/);
    assert.match(got.html, /\[사업 보고\] 가상 &lt;제목&gt; 둘째/);
  }
  assert.match(toHangul(ed1(em(1))).html, /\[넣은 기록\]/);
});
test('마크다운 내보내기는 넣은 기록을 건너뛴다', () => {
  const head = {type: 'heading', attrs: {level: 2}, content: [{type: 'text', text: '제목'}]};
  assert.equal(docToMarkdown(ed1(head, p('글'), em(1), p('뒤'))), docToMarkdown(ed1(head, p('글'), p('뒤'))));
});

// 읽기 그리기(ed-render.mjs)가 쓰는 만큼만 흉내 낸 문서.
class El {
  constructor(tag) { this.tag = tag; this.nodeType = 1; this.attrs = {}; this.childNodes = []; this.className = ''; this.style = {setProperty() {}}; this.classList = {add: c => { this.className += ' ' + c; }}; }
  get children() { return this.childNodes; } get firstChild() { return this.childNodes[0] || null; }
  setAttribute(k, v) { this.attrs[k] = v; } appendChild(n) { this.childNodes.push(n); return n; } insertBefore(n) { this.childNodes.unshift(n); return n; }
  get tagName() { return this.tag; } getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; } querySelectorAll() { return []; }
}
test('읽기 그리기: 옵션이 없으면 아무 요소도 없고, embed를 주면 빈 틀 하나', async t => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'document'), hadFilter = globalThis.NodeFilter;
  globalThis.NodeFilter = {SHOW_TEXT: 4};
  globalThis.document = {createElement: tag => new El(tag), createTextNode: text => ({nodeType: 3, text}), createTreeWalker: () => ({nextNode: () => null})};
  t.after(() => { if (had) Object.defineProperty(globalThis, 'document', had); else delete globalThis.document; globalThis.NodeFilter = hadFilter; });
  const {renderDoc} = await import('../app/ed-render.mjs');
  assert.equal(renderDoc(ed1(em(1))).childNodes.length, 0);
  assert.equal(renderDoc(ed1(em(1)), null, {subnote: () => null, videos: false}).childNodes.length, 0);
  const box = renderDoc(ed1(em(1, 'meeting', {look: 'full'})), null, {embed: true});
  assert.equal(box.childNodes.length, 1);
  const slot = box.childNodes[0];
  assert.deepEqual([slot.tag, slot.className, slot.attrs, slot.childNodes.length], ['div', 'ed-embed', {'data-embed-kind': 'meeting', 'data-embed-id': id(1), 'data-embed-look': 'full'}, 0]);
  assert.equal(renderDoc(ed1(em(1))).childNodes.length, 0, '앞 화면의 옵션이 남지 않는다');
});

const rec = (kind, n, base = 'https://work.example.org/app/') => `${base}?view=basket&rec=${kind}.${typeof n === 'number' ? id(n) : n}`;
test('recLinkRef: 무늬가 맞는 주소만', () => {
  assert.deepEqual(recLinkRef(rec('meeting', 1)), {kind: 'meeting', id: id(1)});
  assert.deepEqual(recLinkRef(rec('org_record', id(2).toUpperCase())), {kind: 'org_record', id: id(2)});
  for (const bad of [rec('Meeting', 1), rec('', 1), rec('meeting', 'x'), rec('meeting', id(1) + '0'), rec('meeting', 1, 'https://work.example.org/other/'), rec('meeting', 1).replace('basket', 'home'),
    'https://work.example.org/app/?view=basket&note=' + id(1), 'https://work.example.org/app/?view=basket&rec=' + id(1), 'javascript:alert(1)', '', null, 3]) assert.equal(recLinkRef(bad), null, String(bad));
});
test('공개 글 거르기: 블록은 빼고, 기록 링크는 글자만, 글자로 적힌 기록 주소도 가린다. 다른 값은 그대로', () => {
  const link = {type: 'link', attrs: {href: rec('meeting', 1)}}, plain = {type: 'link', attrs: {href: 'https://example.com/'}};
  const raw = [{type: 'doc', doc: ed1({type: 'paragraph', content: [{type: 'text', text: '이름', marks: [link, {type: 'strong'}]}, {type: 'text', text: '둘', marks: [link]}, {type: 'text', text: '밖', marks: [plain]}]},
    em(2), {type: 'toggle', content: [p('접기'), em(3)]}, p(`주소 (${rec('note', 4)}).`))}];
  const before = JSON.stringify(raw), out = publicValue(raw);
  assert.equal(JSON.stringify(raw), before);
  assert.doesNotMatch(JSON.stringify(out), /record_embed|e5000000|rec=/);
  assert.deepEqual(out[0].doc.doc.content[0].content, [{type: 'text', text: '이름', marks: [{type: 'strong'}]}, {type: 'text', text: '둘'}, {type: 'text', text: '밖', marks: [plain]}]);
  assert.deepEqual(out[0].doc.doc.content.slice(1), [{type: 'toggle', content: [p('접기')]}, p('주소 ([넣은 기록]).')]);
  const same = [{type: 'summary', text: '옛 블록', list: [1, null, {a: true}]}, {type: 'doc', doc: ed1(p('글'))}];
  assert.deepEqual(publicValue(same), same);
  assert.equal(publicText('https://example.com/?rec=1 그대로'), 'https://example.com/?rec=1 그대로');
});

const runtime = api => ({context: {read: () => ({workspace: {id: 'w'}, user: {id: 'u'}})}, api});
test('저장 표시: saveNoteDoc·saveImportedNote·createNoteDoc이 보내는 본문에 g:2, 나머지 값은 그대로', async () => {
  assert.equal(DOC_GEN, 2);
  const doc = ed1(p('글'), em(1)), before = JSON.stringify(doc), sent = [];
  const rt = runtime(async (path, options = {}) => { if (options.body) { sent.push(options.body.doc); return [{id: 'n', ...options.body}]; } return [{id: 'n', updated_at: '2026-12-23T00:00:00Z', raw_text: 'x', title: 't', doc: null, metadata: {}}]; });
  await saveNoteDoc('n', {title: '제목', raw_text: '글', doc, version: '2026-12-23T00:00:00Z'}, rt);
  await createNoteDoc({title: '제목', raw_text: '글', doc}, rt);
  await saveImportedNote('n', {title: '제목', raw_text: '글', doc, source: {url: 'https://example.com/'}}, rt);
  await saveImportedNote('n', {source: {url: 'https://example.com/'}, build: () => ({title: '제목', raw_text: '글', doc})}, rt);
  assert.deepEqual(sent, Array(4).fill({...doc, g: 2}));
  assert.equal(JSON.stringify(doc), before);
  await saveNoteDoc('n', {title: '제목', raw_text: '글'}, rt); await createNoteDoc({title: '제목', raw_text: '글'}, rt);
  assert.deepEqual(sent.slice(4), [undefined, undefined], '본문을 보내지 않는 저장에는 표시도 없다');
});
test('소스 검사: 노트 본문(app_notes.doc)을 PATCH하는 곳은 아는 파일뿐이고, 모두 표시를 찍는다', () => {
  // 예외: 하루 기록(kind=diary) 줄의 본문. 넣은 기록은 보통 노트(kind=note)에만 있어 표시가 필요 없다.
  const DIARY = ['diary-data.js', 'journal-data.js'];
  // 받은 body를 그대로 펼쳐 보내는 길(#4980 댓글 1번): 돌아보기 노트(write), 식물 합치기(saveKeep). 본문이 들었으면 표시를 찍어 보낸다.
  const SPREAD = ['review-report-data.js', 'life-plants-join.js'];
  const files = readdirSync('app', {recursive: true}).map(f => String(f).replaceAll('\\', '/')).filter(f => /\.m?js$/.test(f) && !/(^|\/)(editor-lib|markdown-lib|hwp-lab)\//.test(f));
  const code = f => readFileSync('app/' + f, 'utf8').replace(/^\s*\/\/.*$/gm, '');
  // app_notes를 PATCH하는 파일 가운데 ① 보내는 body 안에 doc 칸이 있거나(doc, · doc: · body.doc =) ② 받은 값을 펼쳐 보내고(body:{...이름) 그 파일 어딘가에서 doc 칸을 만드는 파일.
  const patches = src => /app_notes\b/.test(src) && /method:\s*['"]PATCH['"]/.test(src);
  const direct = src => /method:\s*['"]PATCH['"][^;]*?body:\s*\{(?:[^;]*?[{,\s])?doc\s*[,:}]/.test(src) || /\bbody\.doc\s*=|\bbody\s*=\s*\{[^;]*?[{,\s]doc\s*[,:}]/.test(src);
  const spread = src => /app_notes\?[^;]*?method:\s*['"]PATCH['"][^;]*?body:\s*\{\s*\.\.\.\w+/.test(src) && /[{,\s]doc\s*[,:}](?!\s*null)/.test(src.replace(/select=[^'"`&]*/g, '').replace(/doc:\s*stampDoc\([^)]*\)/g, ''));
  const writes = f => { const src = code(f); return patches(src) && (direct(src) || spread(src)); };
  const found = files.filter(writes).filter(f => f !== 'basket-data.js' && !DIARY.includes(f));
  assert.deepEqual(found.sort(), [...SPREAD].sort());
  assert.ok(files.includes('basket-data.js') && writes('basket-data.js'), '검사 무늬가 살아 있다');
  for (const f of DIARY) assert.match(code(f), /kind[=:]\s*(eq\.)?'?diary/, f);
  // 펼쳐 보내는 두 길은 PATCH body에서 본문이 있으면 표시를 찍는다(표시 함수는 note-doc.mjs 한 곳).
  for (const f of SPREAD) assert.match(code(f), /method:\s*'PATCH'[^;]*?body:\s*\{\s*\.\.\.body,\s*\.\.\.\(body\.doc \? \{doc:\s*stampDoc\(body\.doc\)\} : \{\}\)/, f);
  assert.match(readFileSync('app/note-doc.mjs', 'utf8'), /export const stampDoc = doc => \(doc && typeof doc === 'object' && !Array\.isArray\(doc\) \? \{\.\.\.doc, g: DOC_GEN\} : doc\);/);
  // basket-data.js 안: 본문을 보내는 함수는 표시를 찍거나, 업데이트(kind basket) 길이다(이름으로 예외. createNote는 kind를 보내지 않는 새 업데이트).
  const src = code('basket-data.js'), fns = src.split(/^(?=export (?:async )?function )/m);
  const BASKET = ['attachNoteDoc', 'createNote', 'saveUpdateDoc'], seen = [];
  for (const fn of fns) {
    const name = /^export (?:async )?function (\w+)/.exec(fn)?.[1];
    if (!name || !/method:'(PATCH|POST)'/.test(fn) || !/(\bbody:\{(?:[^;]*?[{,])?\s*doc\s*[,:}]|\{doc:(?!null))/.test(fn)) continue;
    seen.push(name);
    if (name === 'createNote') assert.doesNotMatch(fn.split('\n}')[0], /kind:/, name);
    else if (BASKET.includes(name)) assert.match(fn, /kind=eq\.basket/, name);
    else assert.match(fn, /doc:stampDoc\(/, name);
  }
  assert.deepEqual(seen.sort(), [...BASKET, 'createNoteDoc', 'saveImportedNote', 'saveNoteDoc'].sort());
});

test('공개 글 거르기: 손으로 만든 기록 주소 꼴의 링크도 주소를 뗀다(글자 무늬와 같은 넓이)', () => {
  const id = '70000000-0000-4000-8000-000000000001';
  const link = href => ({type: 'paragraph', content: [{type: 'text', text: '가상 기록', marks: [{type: 'link', attrs: {href}}, {type: 'bold'}]}]});
  const marksOf = href => publicValue({v: 'ed1', doc: {type: 'doc', content: [link(href)]}}).doc.content[0].content[0].marks.map(m => m.type);
  for (const href of [`https://app.example/app/?view=basket&rec=meeting.${id}`, `https://app.example/other/path?rec=meeting.${id}`, `https://app.example/app/?view=home&x=1&rec=org_record%2e${id}`,
    `http://evil.example/?rec=note.${id.toUpperCase()}`, ` https://app.example/app/index.html?view=basket&rec=reading.${id}#top`]) assert.deepEqual(marksOf(href), ['bold'], href);
  for (const href of [`https://app.example/app/?view=basket&note=${id}`, 'https://example.com/?rec=1', `https://example.com/?record=meeting.${id}`]) assert.deepEqual(marksOf(href), ['link', 'bold'], href);
});
