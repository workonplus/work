// 돌아보기 고치기의 주인(app/review-edits.mjs): 고침이 어느 노트의 것이고 가는 중·됨·안 됨인지, 되돌리기 기록의 차례. 화면·서버 없이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createEdits, put, themeEdit, textEdit, dropTheme, moveTheme, setPara} from '../app/review-edits.mjs';
import {cleanReport, withEdit, applyEdits} from '../app/review-report-model.mjs';
import {reviewPeriod} from '../app/my-review-model.mjs';

const period = reviewPeriod('month', '2026-12-01'), p = text => ({t:'text', text});
const base = () => cleanReport({v:1, made_at:'2026-12-18T01:00:00.000Z', today:'2026-12-18', titles:['후보'], themes:[{id:'t1', title:'첫 테마', body:[p('가'), p('나')]}, {id:'t2', title:'둘째 테마', body:[p('다')]}],
  days:{}, cover:{}, hero:null, quotes:[], asks:[], edits:{}, low:[], foods:[], games:[]}, period);
// 가짜 서버: 노트마다 보고서 하나. gate = 다음 저장을 붙드는 약속, fail = 'down'(저장 안 됨) | 'lost'(저장됐지만 답을 못 받음)
function setup() {
  const server = {n1:base(), n2:base()}, net = {gate:null, fail:'', reads:true}, stack = [], said = [], refuse = {text:''};
  let line = Promise.resolve();
  const read = async note => { if (!net.reads) throw new Error('끊김'); return {note, report:server[note.id]}; };
  const edits = createEdits({read, inLine:work => { const run = line.then(work, work); line = run.catch(() => {}); return run; }, changed() {}, refuse:() => refuse.text, hide() {}, here:() => true,
    write:async (note, key, make) => {
      const gate = net.gate, fail = net.fail; if (gate) await gate;
      let v; try { v = make(server[note.id]); } catch (error) { throw Object.assign(error, {now:{note, report:server[note.id]}}); }
      if (v === undefined) return {note, report:server[note.id], skipped:true};
      if (fail === 'down') throw new Error('끊김');
      server[note.id] = withEdit(server[note.id], key, v, period);
      if (net.after) await net.after;
      if (fail === 'lost') throw new Error('답 없음');
      return {note, report:server[note.id]};
    },
    hold:entry => { const e = {...entry}; stack.push(e); return e; }, drop:e => { const i = stack.indexOf(e); if (i >= 0) stack.splice(i, 1); }, say:(text, o = {}) => said.push([text, !!o.entry])});
  const [a, b] = ['n1', 'n2'].map(id => edits.open(period, {id}, server[id]));
  const write = (book, spot) => { const cell = {kind:spot.key, key:spot.key, was:'', at:0, ...spot}; return edits.submit(book, textEdit(cell), {label:cell.text, cell}); };
  const ctrlZ = () => stack.at(-1).undo();
  const gate = () => { let open; net.gate = new Promise(r => { open = r; }); return () => { net.gate = null; open(); }; };
  return {server, net, stack, said, refuse, edits, a, b, write, ctrlZ, gate};
}
const title = (book, edits) => edits.shown(book).head;
const paras = (report, id = 't1') => report.themes.find(t => t.id === id)?.body.map(x => x.text);

test('고침은 제 노트에 저장된다: 다른 노트의 고침이 사이에 끼어도', async () => {
  const {server, edits, a, b, write} = setup();
  await Promise.all([write(a, {key:'title', text:'달 제목'}).done, write(b, {key:'title', text:'주 제목'}).done]);
  assert.deepEqual([server.n1.edits, server.n2.edits], [{title:'달 제목'}, {title:'주 제목'}]);
  assert.deepEqual([title(a, edits), title(b, edits)], ['달 제목', '주 제목']);
});

test('저장이 가는 중 되돌리기 = 직전 것(다른 자리·같은 자리)', async () => {
  for (const second of ['sub', 'title']) {
    const {server, edits, a, write, ctrlZ, gate} = setup();
    await write(a, {key:'title', text:'하나'}).done;
    const open = gate(); write(a, {key:second, text:'둘'});
    const undone = ctrlZ();
    assert.equal(edits.shown(a)[second === 'sub' ? 'sub' : 'head'], second === 'sub' ? '' : '하나', '누른 순간 화면도 앞 값');
    open(); assert.deepEqual(await undone, {status:'done'});
    assert.deepEqual(server.n1.edits, {title:'하나'});
    await ctrlZ(); assert.deepEqual(server.n1.edits, {});
  }
});

test('앞 고침의 저장이 늦게 끝나도 그 알림은 뒤 고침의 알림 자리에 뜨지 않는다', async () => {
  const {server, stack, said, edits, a, gate} = setup(), open = gate();
  const first = edits.submit(a, moveTheme('t1', 1), {label:'차례를 바꿨어요.'}), second = edits.submit(a, dropTheme('t2'), {label:'테마를 뺐어요.'});
  open(); await first.done;
  assert.deepEqual(said, [], '뒤 고침이 가는 중이면 앞일의 [되돌리기]를 띄우지 않는다');
  await second.done;
  assert.deepEqual(said, [['테마를 뺐어요.', true]]);
  assert.deepEqual(stack.map(e => e.label), ['차례를 바꿨어요.', '테마를 뺐어요.'], '되돌리기 기록에는 둘 다 있다');
  assert.deepEqual(server.n1.edits['t-order'].drop, ['t2']);
});

test('되돌리기 저장이 실패하면 화면은 서버 값이고, 기록은 제 차례로 돌아온다', async () => {
  const {server, net, stack, said, edits, a, write, ctrlZ, gate} = setup();
  await write(a, {key:'title', text:'하나'}).done; await write(a, {key:'title', text:'둘'}).done;
  net.fail = 'down'; const open = gate(), undone = ctrlZ(); net.fail = 'down';
  await Promise.resolve(); open();
  assert.deepEqual(await undone, {silent:true}); net.fail = '';
  assert.equal(title(a, edits), '둘'); assert.equal(server.n1.edits.title, '둘');
  assert.deepEqual(said.at(-1), ['되돌리지 못했어요: 둘', true]); assert.deepEqual(stack.map(e => e.label), ['하나', '둘']);
  await ctrlZ(); assert.equal(server.n1.edits.title, '하나'); assert.equal(title(a, edits), '하나');
  // 실패를 기다리는 사이 한 일은 그 위에 남는다
  net.fail = 'down'; const free = gate(), again = ctrlZ(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  const later = write(a, {key:'sub', text:'나중'}); free(); await again; net.fail = ''; await later.done;
  assert.equal(stack[0].label, '하나');
});

test('답을 못 받았지만 서버에는 저장된 것은 저장된 것으로 본다', async () => {
  const {net, a, said, write} = setup();
  net.fail = 'lost'; const job = write(a, {key:'title', text:'하나'});
  assert.equal(await job.done, 'saved'); assert.equal(a.cells.size, 0); assert.deepEqual(said.at(-1), ['하나', true]);
});

test('저장 못 한 글은 칸으로 남고, 자리가 없어지면 그 글만 든 테마로 보인다. 저장하면 테마가 된다', async () => {
  const {server, net, edits, a, write} = setup();
  net.fail = 'down'; net.reads = false;
  await write(a, {kind:'h', id:'t1', key:'h:t1', was:'첫 테마', text:'고친 제목'}).done; await write(a, {kind:'b', id:'t1', key:'b:t1:0', was:'가', text:'고친 문단'}).done;
  assert.deepEqual([...a.cells].map(c => [c.state, c.text]), [['unsaved', '고친 제목'], ['unsaved', '고친 문단']]);
  assert.deepEqual(paras(edits.shown(a)), ['가', '나']);
  net.fail = ''; net.reads = true;
  server.n1 = {...server.n1, themes:server.n1.themes.filter(t => t.id !== 't1')}; edits.open(period, {id:'n1'}, server.n1); // 다시 만들어 그 테마가 없다
  const loose = edits.shown(a).themes.at(-1); assert.deepEqual([loose.id, loose.loose, loose.body], ['t1', true, []]);
  const [h, b] = [...a.cells]; a.cells.clear();
  await write(a, {...h, was:''}).done; await write(a, {...b, was:null}).done;
  assert.deepEqual(server.n1.edits['t:t1'], {title:'고친 제목', body:[p('고친 문단')]});
});

test('뺀 테마에 남은 글은 새 이름의 테마로 저장된다(뺀 채로 숨지 않게)', async () => {
  const {server, net, edits, a, write} = setup();
  net.fail = 'down'; await write(a, {kind:'h', id:'t1', key:'h:t1', was:'첫 테마', text:'고친 제목'}).done; net.fail = '';
  await edits.submit(a, dropTheme('t1'), {label:'빼기'}).done;
  const loose = edits.shown(a).themes.at(-1), [cell] = a.cells;
  assert.notEqual(loose.id, 't1'); assert.equal(cell.key, `h:${loose.id}`); a.cells.clear();
  await write(a, {...cell, was:''}).done;
  assert.deepEqual(edits.shown(a).themes.map(t => t.title), ['둘째 테마', '고친 제목']); assert.deepEqual(server.n1.edits['t-order'].drop, ['t1']);
});

test('같은 테마의 앞 고침이 실패해도 뒤 고침은 제 문단만 저장하고, 같은 문단이면 나중 글이 잇는다', async () => {
  const {server, net, a, write, gate} = setup();
  net.fail = 'down'; const open = gate(), first = write(a, {kind:'b', id:'t1', key:'b:t1:0', was:'가', text:'가가'});
  const same = write(a, {kind:'b', id:'t1', key:'b:t1:0', was:'가가', text:'가가가'}), other = write(a, {kind:'b', id:'t1', key:'b:t1:1', at:1, was:'나', text:'나나'});
  await Promise.resolve(); await Promise.resolve(); net.fail = ''; open();
  assert.deepEqual([await first.done, await same.done, await other.done], ['failed', 'saved', 'saved']);
  assert.deepEqual(paras(edits0(server)), ['가가가', '나나']); assert.equal(a.cells.size, 0);
});
const edits0 = server => ({themes:[{id:'t1', ...server.n1.edits['t:t1']}]});

test('앞 알림의 되돌리기는 뒤에 고친 같은 테마의 다른 문단을 지우지 않는다. 같은 글이면 덮지 않고 알린다', async () => {
  const {server, stack, said, edits, a, write} = setup();
  await write(a, {kind:'b', id:'t1', key:'b:t1:0', was:'가', text:'가가'}).done; const first = stack.at(-1);
  await write(a, {kind:'b', id:'t1', key:'b:t1:1', at:1, was:'나', text:'나나'}).done;
  assert.deepEqual(await first.undo(), {status:'done'}); assert.deepEqual(paras(edits.shown(a)), ['가', '나나']);
  await write(a, {key:'title', text:'하나'}).done; const one = stack.at(-1); await write(a, {key:'title', text:'둘'}).done;
  assert.deepEqual(await one.undo(), {silent:true}); assert.match(said.at(-1)[0], /또 수정해서/);
  assert.equal(server.n1.edits.title, '둘'); assert.deepEqual(stack.slice(-2).map(e => e.label), ['하나', '둘']);
});

test('다른 기기에서 바뀐 자리는 되돌리기가 덮지 않는다. 거절된 되돌리기는 기록이 남는다', async () => {
  const {server, stack, refuse, a, write, ctrlZ} = setup();
  await write(a, {key:'title', text:'하나'}).done;
  refuse.text = '다시 쓰는 중'; assert.deepEqual(await ctrlZ(), {silent:true}); assert.equal(stack.length, 1); refuse.text = '';
  server.n1 = withEdit(server.n1, 'title', '다른 기기', period);
  assert.deepEqual(await ctrlZ(), {status:'conflict'}); assert.equal(server.n1.edits.title, '다른 기기');
});

test('문단 고치기: 찾는 문단이 없어졌으면 다른 문단을 덮지 않고 더한다. 가득 차면 까닭을 던진다', () => {
  assert.deepEqual(setPara([p('가'), p('나')], {was:'없는 글', text:'새 글', at:1}), [p('가'), p('새 글'), p('나')]);
  assert.deepEqual(setPara([p('나'), p('가')], {was:'가', text:'가가', at:0}), [p('나'), p('가가')]);
  assert.throws(() => setPara(Array.from({length:8}, (_, i) => p(`${i}`)), {was:null, text:'아홉째', at:0}), /8개까지/);
});

test('테마가 다른 기기에서 빠졌으면 저장하지 않고 글을 칸으로 남긴다', async () => {
  const {server, edits, a, write} = setup();
  server.n1 = withEdit(server.n1, 't-order', {order:['t2'], drop:['t1']}, period);
  assert.equal(await write(a, {kind:'b', id:'t1', key:'b:t1:0', was:'가', text:'가가'}).done, 'failed');
  assert.equal([...a.cells][0].text, '가가'); assert.equal(edits.shown(a).themes.at(-1).loose, true);
  assert.equal(await edits.submit(a, themeEdit('t1', th => th), {label:'x'}).done, 'failed');
  assert.equal(await edits.submit(a, put('sub', '부제'), {label:'x'}).done, 'saved');
});

const stored = report => paras(applyEdits(report, period));
test('답을 잃은 저장: 다음에 서버를 읽으면 그 자리로 판정해 칸을 거둔다', async () => {
  const {server, net, edits, a, write} = setup();
  net.fail = 'lost'; net.reads = false;
  await write(a, {kind:'b', id:'t1', key:'b:t1:new', was:null, at:2, text:'새 글'}).done;
  assert.equal(a.cells.size, 1);
  net.fail = ''; net.reads = true;
  await write(a, {kind:'b', id:'t1', key:'b:t1:new', was:null, at:3, text:'다음 글'}).done;
  assert.equal(a.cells.size, 0);
  assert.deepEqual(stored(server.n1), ['가', '나', '새 글', '다음 글']);
  assert.deepEqual(paras(edits.shown(a)), ['가', '나', '새 글', '다음 글']);
});

test('답을 잃은 문단을 가는 중에 또 고치면: 서버에 들어간 그 문단을 고친다(두 번 안 들어감)', async () => {
  const {server, net, edits, a, write, gate} = setup();
  net.fail = 'lost'; net.reads = false;
  const open = gate(); const first = write(a, {kind:'b', id:'t1', key:'b:t1:0', was:'가', at:0, text:'가1'});
  await Promise.resolve(); await Promise.resolve(); net.gate = null; net.fail = '';
  const second = write(a, {kind:'b', id:'t1', key:'b:t1:0', was:'가1', at:0, text:'가2'});
  open(); await first.done; await second.done;
  assert.deepEqual(stored(server.n1), ['가2', '나']);
  assert.equal(a.cells.size, 0); assert.deepEqual(paras(edits.shown(a)), ['가2', '나']);
});

test('저장이 안 된 것은 같은 글이 다른 문단에 저장돼도 거두지 않는다', async () => {
  const {server, net, a, write} = setup();
  net.fail = 'down'; net.reads = false;
  await write(a, {kind:'b', id:'t1', key:'b:t1:new', was:null, at:2, text:'같은 글'}).done;
  net.fail = ''; net.reads = true;
  await write(a, {kind:'b', id:'t1', key:'b:t1:0', was:'가', at:0, text:'같은 글'}).done;
  assert.equal(a.cells.size, 1);
  assert.deepEqual(stored(server.n1), ['같은 글', '나']);
});

test('가는 중인 새 문단이 읽은 것에 벌써 들어 있으면 두 번 보이지 않는다', async () => {
  const {server, net, edits, a, write} = setup();
  let answer; net.after = new Promise(r => { answer = r; }); // 서버는 저장했고 답은 아직
  const job = write(a, {kind:'b', id:'t1', key:'b:t1:new', was:null, at:2, text:'새 글'});
  await new Promise(r => setImmediate(r));
  edits.open(period, {id:'n1'}, server.n1); // 그사이 다시 읽음
  assert.deepEqual(paras(edits.shown(a)), ['가', '나', '새 글']);
  answer(); await job.done;
});

test('새 문단 둘이 저장 안 되고 뒤의 것부터 저장해도 차례는 쓴 순서', async () => {
  const {server, net, edits, a, write} = setup();
  const one = {kind:'b', id:'t1', key:'b:t1:new', was:null, at:2, ord:1, text:'ㄱ'}, two = {...one, ord:2, text:'ㄴ'};
  net.fail = 'down';
  await write(a, one).done; await write(a, two).done; net.fail = '';
  const cells = [...a.cells];
  for (const cell of [cells[1], cells[0]]) { a.cells.delete(cell); const spot = {...cell}; delete spot.state; await edits.submit(a, textEdit(spot), {label:'x', cell:spot}).done; }
  assert.deepEqual(stored(server.n1), ['가', '나', 'ㄱ', 'ㄴ']);
});
