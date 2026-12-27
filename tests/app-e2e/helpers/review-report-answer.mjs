// 돌아보기 보고서 화면 시험의 서버 답 만들기: 진짜 ai-assist handler에 가짜 한 달과 가짜 AI 답을 넣는다(tests/helpers/review-month-server.mjs).
// Playwright가 .ts를 제 방식으로 바꿔 읽지 않게 따로 띄운 node에서 돈다. 들어오는 글 {body, rich, ai} → 나가는 글 {status, json}.
import {readFileSync} from 'node:fs';
import {reviewMonthAnswer} from '../../helpers/review-month-server.mjs';

const {status, json} = await reviewMonthAnswer(JSON.parse(readFileSync(0, 'utf8')));
process.stdout.write(JSON.stringify({status, json}));
