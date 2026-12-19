// 돌아보기 보고서 화면 시험의 서버 답 만들기: 진짜 서버 규칙(supabase/functions/ai-assist/review-report.ts)에 가짜 한 달과 가짜 AI 답을 넣는다.
// Playwright가 .ts를 제 방식으로 바꿔 읽지 않게 따로 띄운 node에서 돈다. 들어오는 글 {body, rich, ai} → 나가는 글 {status, json}.
import {readFileSync} from 'node:fs';
import {reviewLanes, reviewMaterial, parseReviewReport, parseReviewReportRequest} from '../../../supabase/functions/ai-assist/review-report.ts';
import * as F from '../../fixtures/review-month.mjs';

const {body, rich, ai} = JSON.parse(readFileSync(0, 'utf8')), one = '2026-12-03';
const input = parseReviewReportRequest(body);
function answer() {
  if (!input) return {status:400, json:{ok:false, error:'invalid_request'}};
  if (ai === 'down') return {status:503, json:{ok:false, error:'read_unavailable'}};
  const {period, events} = input, today = F.TODAY, records = rich ? F.RECORDS : F.RECORDS.filter(x => x.kind === 'diary' && x.day === one);
  const lanes = reviewLanes(period, records, events, today), material = reviewMaterial(period, records, events, lanes, today), {asks, ...drawn} = lanes;
  const report = ai === 'ok' ? parseReviewReport(JSON.stringify(F.AI), {period, today, lanes, material, diary:new Map(rich ? Object.entries(F.DIARY) : [[one, F.DIARY[one]]])}) : null;
  const base = {ok:true, kind:'review_report', unit:period.unit, from:period.from, to:period.to, today, lanes:drawn, partial:false};
  if (!report) return {status:200, json:{...base, report:null, asks, reason:'monthly_limit', message:'이번 달 AI 한도에 닿았어요.'}};
  const {asks:all, ...text} = report;
  return {status:200, json:{...base, report:text, asks:all}};
}
process.stdout.write(JSON.stringify(answer()));
