// 돌아보기 보고서 시험의 가짜 서버: 진짜 ai-assist handler에 가짜 한 달(tests/fixtures/review-month.mjs)을 DB 줄로 넣고 가짜 AI 답을 준다(요청 #4182).
// 서버 규칙·두 단계 글쓰기·답 검사를 실제로 지나므로, 화면 시험이 이 답을 쓰면 서버와 화면의 모양이 어긋날 때 깨진다. 네트워크·진짜 열쇠 없음.
import {createAiAssistHandler} from '../../supabase/functions/ai-assist/handler.ts';
import {withAiMonth} from '../security/helpers/ai-month-fake.mjs';
import * as F from '../fixtures/review-month.mjs';

const SB = 'https://synthetic.supabase.test', WS = 'a0000000-0000-4000-8000-000000000001', OWNER = 'b0000000-0000-4000-8000-000000000001';
const id = (kind, n) => `c000000${kind}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const respond = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), {status, headers:{'Content-Type':'application/json'}});
const reply = obj => respond({status:'completed', output:[{type:'message', content:[{type:'output_text', text:JSON.stringify(obj)}]}], usage:{input_tokens:8000, output_tokens:1500}});

// ai: 'ok' | 'limit'(한도) | 'down'(기록을 못 읽음) | 'bad'(쓸 수 없는 답). rich:false = 하루 기록 하루뿐인 달. soon = 세 곳이 다음 주 투표를 앞둔 주(F.SOON).
export async function reviewMonthAnswer({body, rich = true, ai = 'ok', soon = false}) {
  const {ORGS, STAGES, NOW} = soon ? F.SOON : F, orgOf = lane => ORGS.findIndex(o => o.aliases[0] === lane);
  const records = soon ? [...F.RECORDS.filter(r => r.kind === 'diary'), ...F.SOON.RECORDS] : rich ? F.RECORDS : F.RECORDS.filter(r => r.kind === 'diary' && r.day === '2026-12-03'), sent = [];
  const kinds = [...new Set(STAGES.map(s => s.name))];
  const db = {
    app_workspace_members:[{workspace_id:WS, user_id:OWNER, role:'owner'}],
    app_notes:records.filter(r => r.kind === 'diary').map(r => ({id:`d4000000-0000-4000-8000-0000000000${r.day.slice(8)}`, workspace_id:WS, kind:'diary', journal_day:r.day, raw_text:r.text})),
    app_suborganizations:rich ? ORGS.map((o, i) => ({id:id(2, i), workspace_id:WS, ...o})) : [],
    app_suborganization_updates:records.filter(r => r.kind === 'org').map((r, i) => ({id:id(3, i), organization_id:id(2, orgOf(r.lane)), occurred_at:`${r.day}T06:00:00Z`, raw_text:r.text, detail_text:null})),
    app_dispute_stages:kinds.map((name, i) => ({id:id(4, i), workspace_id:WS, name, is_ending:STAGES.some(s => s.name === name && s.ending)})),
    app_suborganization_dispute_stages:rich ? STAGES.map((s, i) => ({id:id(5, i), organization_id:id(2, orgOf(s.lane)), stage_id:id(4, kinds.indexOf(s.name)), stage_name:s.name, stage_date:s.day, end_date:null})) : [],
    app_spaces:[], app_project_progress_updates:[], app_meetings:[], app_profiles:[], app_ai_usage_events:[], app_diary_stars:[],
    app_ai_daily_usage:ai === 'limit' ? [{workspace_id:WS, user_id:OWNER, day:F.TODAY, requests:0, input_tokens:0, output_tokens:99_000_000}] : [],
  };
  const cmp = (v, op, want) => (op === 'eq' ? String(v) === want : op === 'in' ? want.slice(1, -1).split(',').includes(String(v)) : op === 'is' ? v == null : op === 'gte' ? String(v) >= want : op === 'lte' ? String(v) <= want : op === 'lt' ? String(v) < want : false);
  const doFetch = async (input, init = {}) => {
    const url = new URL(String(input)), method = init.method || 'GET';
    if (url.origin === 'https://api.openai.com') {
      const ask = JSON.parse(init.body), text = ask.input[1].content; sent.push(ask);
      if (ai === 'bad') return reply({title:'x'});
      if (ask.text.format.name === 'review_facts') return reply(F.AI_FACTS[/이 묶음: (\S+)/.exec(text)[1]] ?? {facts:[], days:[], quotes:[]});
      if (ask.text.format.name === 'review_themes') return reply(F.aiThemes(text));
      if (ask.text.format.name === 'review_rewrite') return reply(F.aiRewrite(text));
      return reply(F.aiWrite(text));
    }
    if (url.pathname === '/auth/v1/user') return respond({id:OWNER});
    const rows = db[url.pathname.replace('/rest/v1/', '')];
    if (!rows) throw new Error(`unexpected ${url.pathname}`);
    if (method === 'POST') return respond('', 201);
    if (ai === 'down' && url.pathname.endsWith('app_suborganizations')) return respond({}, 500);
    return respond(rows.filter(row => [...url.searchParams].every(([k, v]) => ['select', 'limit', 'order'].includes(k) || k.includes('->') ? !k.includes('->') : cmp(k === 'occurred_at' ? Date.parse(row[k]) : row[k], v.slice(0, v.indexOf('.')), k === 'occurred_at' ? String(Date.parse(v.slice(v.indexOf('.') + 1))) : v.slice(v.indexOf('.') + 1)))));
  };
  const vars = {SUPABASE_URL:SB, SUPABASE_ANON_KEY:'synthetic-anon-key', WEB2_OPENAI_API_KEY:'synthetic-web2-openai-key'};
  const handler = createAiAssistHandler(withAiMonth({env:n => vars[n], fetch:doFetch, now:() => Date.parse(NOW), sleep:async () => {}, log:() => {}}));
  const r = await handler(new Request(`${SB}/functions/v1/ai-assist`, {method:'POST', headers:{Authorization:'Bearer owner-token', 'Content-Type':'application/json'}, body:JSON.stringify(body)}));
  return {status:r.status, json:await r.json(), sent};
}
