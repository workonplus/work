// DAYFIX3(DAY-합치기 ② 뒤): 말로 남기기의 [일기에 넣기]는 홈 '오늘 한 일' 줄 더하기와 같은 한 길(journal-data.js changeWorkDay →
// day-lines-model.mjs)로 일기 글 끝에 '· 시각 글' 한 줄을 더하고, 되돌리기는 그 줄 하나만 뺀다. 새 일기는 다른 기록처럼 AI 재료다.
import {test} from 'node:test';
import assert from 'node:assert/strict';

const mod = import('../app/voice-put.js');
const NOW = new Date('2026-10-06T01:00:00Z'); // 서울 10:00
function runtime(rows = []) {
  const calls = [];
  const rt = {calls, rows, context:{read:() => ({user:{id:'u'}, workspace:{id:'w'}})}, api:async (path, o = {}) => {
    calls.push({path, ...o});
    const q = new URL(path, 'https://x.invalid').searchParams;
    if (!o.method) return rows.filter(r => `eq.${r.journal_day}` === q.get('journal_day'));
    if (o.method === 'POST') { const row = {id:'d1', attachments:[], doc:null, updated_at:'u1', ...o.body}; rows.push(row); return [row]; }
    const at = rows.findIndex(r => `eq.${r.id}` === q.get('id') && `eq.${r.updated_at}` === q.get('updated_at'));
    if (at < 0) return [];
    if (o.method === 'DELETE') return rows.splice(at, 1);
    Object.assign(rows[at], o.body, {updated_at:'u' + calls.length});
    return [rows[at]];
  }};
  return rt;
}

test('일기가 없는 날: 일기 행 하나(kind=diary, AI 재료)를 만들고, 되돌리면 그 행이 지워진다', async () => {
  const {putVoice} = await mod;
  const rt = runtime();
  const undo = await putVoice('diary', '저녁 운동 30분 걷기 함', {rt, now:NOW});
  const post = rt.calls.find(c => c.method === 'POST');
  assert.deepEqual(post.body, {workspace_id:'w', kind:'diary', journal_day:'2026-10-06', raw_text:'· 10:00 저녁 운동 30분 걷기 함', ai_export_allowed:true});
  assert.deepEqual(await undo(), {status:'ok'});
  assert.equal(rt.calls.at(-1).method, 'DELETE');
  assert.equal(rt.rows.length, 0);
});

test('있던 일기: 다른 줄·빈 줄은 그대로 끝에 한 줄, 되돌리면 그 줄만 빠진다(그사이 더한 줄은 남음)', async () => {
  const {putVoice} = await mod;
  const rt = runtime([{id:'d0', kind:'diary', journal_day:'2026-10-06', raw_text:'아침에 쓴 글\n\n둘째 문단', doc:null, attachments:[], updated_at:'u0'}]);
  const undo = await putVoice('diary', '점심 약속 확인', {rt, now:NOW});
  assert.equal(rt.rows[0].raw_text, '아침에 쓴 글\n\n둘째 문단\n· 10:00 점심 약속 확인');
  rt.rows[0].raw_text += '\n그 뒤 홈에서 더한 줄';
  assert.deepEqual(await undo(), {status:'ok'});
  assert.equal(rt.rows[0].raw_text, '아침에 쓴 글\n\n둘째 문단\n그 뒤 홈에서 더한 줄');
});

test('300자 넘는 긴 말도 한 줄로 들어간다(줄 하나 300자는 홈 입력칸 규칙)', async () => {
  const {putVoice} = await mod;
  const rt = runtime();
  await putVoice('diary', '가'.repeat(900), {rt, now:NOW});
  assert.equal([...rt.rows[0].raw_text].length, 900 + '· 10:00 '.length);
});

test('되돌리기: 그사이 그 줄이 바뀌었으면 덮어쓰지 않는다(conflict)', async () => {
  const {putVoice} = await mod;
  const rt = runtime([{id:'d0', kind:'diary', journal_day:'2026-10-06', raw_text:'아침', doc:null, attachments:[], updated_at:'u0'}]);
  const undo = await putVoice('diary', '점심', {rt, now:NOW});
  rt.rows[0].raw_text = '아침\n· 10:00 점심 고침';
  assert.deepEqual(await undo(), {status:'conflict'});
  assert.equal(rt.rows[0].raw_text, '아침\n· 10:00 점심 고침');
});

test('요청 5457: 문단을 나눈 글은 일기에 문단마다 한 줄로 한 번에 들어가고, 되돌리면 그 줄들만 빠진다', async () => {
  const {putVoice} = await mod;
  const rt = runtime([{id:'d0', kind:'diary', journal_day:'2026-10-06', raw_text:'아침에 쓴 글\n\n둘째 문단', doc:null, attachments:[], updated_at:'u0'}]);
  const undo = await putVoice('diary', '가상 회의를 했다.\n\n저녁은 국수.', {rt, now:NOW});
  assert.equal(rt.calls.filter(c => c.method).length, 1, '저장은 한 번');
  assert.equal(rt.rows[0].raw_text, '아침에 쓴 글\n\n둘째 문단\n· 10:00 가상 회의를 했다.\n저녁은 국수.');
  rt.rows[0].raw_text = '맨 앞에 더한 줄\n' + rt.rows[0].raw_text + '\n그 뒤 더한 줄';
  assert.deepEqual(await undo(), {status:'ok'});
  assert.equal(rt.rows[0].raw_text, '맨 앞에 더한 줄\n아침에 쓴 글\n\n둘째 문단\n그 뒤 더한 줄');
  const fresh = runtime();
  const undoNew = await putVoice('diary', '하나\n\n둘', {rt:fresh, now:NOW});
  assert.equal(fresh.rows[0].raw_text, '· 10:00 하나\n둘');
  assert.deepEqual(await undoNew(), {status:'ok'});
  assert.equal(fresh.rows.length, 0);
});

test('요청 5457: 넣은 문단 가운데 하나라도 바뀌었거나 사이에 줄이 끼면 되돌리기가 아무것도 빼지 않는다', async () => {
  const {putVoice} = await mod;
  for (const now of ['아침\n· 10:00 하나\n둘 고침', '아침\n· 10:00 하나\n낀 줄\n둘', '아침\n· 10:00 하나']) {
    const rt = runtime([{id:'d0', kind:'diary', journal_day:'2026-10-06', raw_text:'아침', doc:null, attachments:[], updated_at:'u0'}]);
    const undo = await putVoice('diary', '하나\n둘', {rt, now:NOW});
    rt.rows[0].raw_text = now;
    assert.deepEqual(await undo(), {status:'conflict'});
    assert.equal(rt.rows[0].raw_text, now);
  }
});

// 요청 5457: 가족노트·업무노트는 있는 길(family-note-send.js addLine·undoDone)로 그 노트 맨 위 한 줄. 노트가 아직 없으면 창 없이 만든다.
function notesRuntime({folders = [], notes = []} = {}) {
  globalThis.window ??= Object.assign(new EventTarget(), {});
  const calls = [], rt = {calls, notes, folders, context:{read:() => ({user:{id:'u'}, workspace:{id:'w'}})}, api:async (path, o = {}) => {
    calls.push({path, ...o});
    const url = new URL(path, 'https://x.invalid'), q = url.searchParams;
    if (/app_note_folders/.test(url.pathname)) {
      if (o.method === 'POST') { const f = {id:'f' + (folders.length + 1), parent_id:null, sort_order:0, ...(Array.isArray(o.body) ? o.body[0] : o.body)}; folders.push(f); return [f]; }
      return folders;
    }
    if (!/app_notes/.test(url.pathname)) return [];
    if (o.method === 'POST') { const row = {id:'n' + (notes.length + 1), updated_at:'2026-10-06T01:00:00.000Z', ...o.body}; notes.push(row); return [row]; }
    const hit = notes.filter(n => (!q.get('id') || q.get('id') === `eq.${n.id}`)
      && (!q.has('metadata->>family_list') || n.metadata?.family_list === true) && (!q.has('metadata->>work_list') || n.metadata?.work_list === true));
    if (o.method === 'PATCH') { for (const n of hit) Object.assign(n, o.body, {updated_at:new Date(Date.UTC(2026, 9, 6, 2, 0, calls.length)).toISOString()}); return hit; }
    return hit;
  }};
  return rt;
}
const FAMILY = {id:'n1', kind:'note', title:'잊지 말기', raw_text:'☐ 있던 줄', doc:null, metadata:{family_list:true}, ai_export_allowed:false, updated_at:'2026-10-06T00:00:00.000Z'};

test('가족노트: 있던 가족 노트 맨 위에 한 줄, 되돌리면 그 줄만 빠진다', async () => {
  const {putVoice} = await mod;
  const rt = notesRuntime({notes:[{...FAMILY}]});
  const undo = await putVoice('family', '가상 저녁\n일곱 시', {rt, now:NOW});
  assert.equal(rt.notes[0].raw_text, '☐ 가상 저녁 일곱 시\n\n☐ 있던 줄');
  assert.equal(rt.notes[0].ai_export_allowed, false);
  assert.deepEqual(await undo(), {status:'ok'});
  assert.equal(rt.notes[0].raw_text, '☐ 있던 줄');
});

test('가족노트가 아직 없으면 묻지 않고 만든다(가족 목록 노트), 업무노트도 같다', async () => {
  const {putVoice} = await mod;
  const rt = notesRuntime();
  await putVoice('family', '가상 우산 챙기기', {rt, now:NOW});
  const post = rt.calls.find(c => c.method === 'POST' && /app_notes/.test(c.path));
  assert.equal(post.body.raw_text, '☐ 가상 우산 챙기기');
  assert.equal(post.body.metadata.family_list, true);
  assert.equal(post.body.ai_export_allowed, false);
  const rw = notesRuntime();
  await putVoice('work', '가상 자료 두 부', {rt:rw, now:NOW});
  assert.equal(rw.notes[0].metadata.work_list, true);
  assert.equal(rw.notes[0].raw_text, '☐ 가상 자료 두 부');
});

test('길게 한 말(300자 넘음)도 자르지 않고 한 줄로 넣고, 되돌리기도 그 줄을 찾는다', async () => {
  const {putVoice} = await mod;
  const long = '가나다 '.repeat(900).trim();
  for (const kind of ['family', 'work']) {
    const meta = kind === 'family' ? {} : {metadata:{work_list:true}, title:'업무 노트', ai_export_allowed:true};
    const rt = notesRuntime({notes:[{...FAMILY, ...meta}]});
    const undo = await putVoice(kind, long, {rt, now:NOW});
    assert.equal(rt.notes[0].raw_text, `☐ ${long}\n\n☐ 있던 줄`, kind);
    await undo();
    assert.equal(rt.notes[0].raw_text, '☐ 있던 줄', kind);
  }
});
