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
