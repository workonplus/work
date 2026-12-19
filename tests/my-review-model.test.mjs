// 돌아보기(요청 #4182)의 기간 계산(주·달)·노트 표시 모양·들어가는 길 연결. 보고서 계산은 review-report-model.test.mjs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as M from '../app/my-review-model.mjs';

test('주: 일요일 시작 · 이름은 토요일이 든 달의 몇째 주 · 연·월 폴더도 토요일', () => {
  const w = M.reviewWeek('2026-12-12');
  assert.deepEqual([w.from, w.to, w.title, w.yearFolder, w.monthFolder], ['2026-12-06', '2026-12-12', '12월 2주 (12/6–12/12)', '2026년', '12월']);
  assert.equal(M.reviewWeek('2026-12-06').from, '2026-12-06');
  assert.equal(M.reviewWeek('2026-12-01').title, '12월 1주 (11/29–12/5)', '달을 걸친 주는 토요일 달');
  assert.equal(M.reviewWeek('2026-11-02').title, '11월 1주 (11/1–11/7)');
  const y = M.reviewWeek('2026-12-31');
  assert.deepEqual([y.title, y.yearFolder, y.monthFolder], ['1월 1주 (12/27–1/2)', '2027년', '1월'], '해를 걸친 주');
  assert.equal(M.lastWeekOf('2026-12-13').from, '2026-12-06');
  assert.equal(M.lastWeekOf('2026-12-14').from, '2026-12-06');
  assert.equal(M.weekOver(w, '2026-12-12'), false);
  assert.equal(M.weekOver(w, '2026-12-13'), true);
  assert.deepEqual(['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-19'].map(M.homeLineDay), [true, true, false, false], '홈 한 줄은 일·월요일만');
  assert.throws(() => M.reviewWeek('2026-02-30'));
});

test('달: 달력 그대로 1일~말일 · 주 묶음은 달 경계에서 자른 날짜 · 해·2월·1일이 일/토요일인 달 · 이동 · 홈 한 줄은 달 첫 사흘', () => {
  const m = M.reviewMonth('2026-12-19');
  assert.deepEqual([m.kind, m.from, m.to, m.name, m.title, m.yearFolder, m.monthFolder, m.days], ['month', '2026-12-01', '2026-12-31', '12월 한 달', '12월 한 달', '2026년', '12월', 31]);
  assert.deepEqual(m.weeks.map(w => w.range), ['12/1–12/5', '12/6–12/12', '12/13–12/19', '12/20–12/26', '12/27–12/31'], '첫·끝 주는 달 경계에서 자름(12/27~31 포함, 11/29~30 제외)');
  assert.deepEqual(m.weeks.map(w => w.week), ['2026-11-29', '2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27'], '칩은 그 날짜가 든 실제 주 노트(일요일 시작)로 간다');
  assert.equal(M.reviewMonth('2026-12-01').from, '2026-12-01'); assert.equal(M.reviewMonth('2026-12-31').to, '2026-12-31');
  assert.equal(M.reviewMonth('2026-12-31').title, '12월 한 달'); assert.equal(M.reviewMonth('2027-01-01').title, '1월 한 달');
  assert.equal(M.reviewMonth('2027-01-01').from, '2027-01-01', '12/31과 1/1은 다른 달');
  assert.equal(M.reviewMonth('2027-01-01').yearFolder, '2027년');
  // 2월(28일·29일), 1일이 일요일(2026-02-01)·토요일(2026-08-01)인 달
  const feb = M.reviewMonth('2026-02-10'); assert.deepEqual([feb.to, feb.days, feb.weeks.length, feb.weeks[0].range, feb.weeks.at(-1).range], ['2026-02-28', 28, 4, '2/1–2/7', '2/22–2/28'], '1일이 일요일이면 첫 주가 온전');
  assert.equal(M.reviewMonth('2028-02-10').days, 29);
  const aug = M.reviewMonth('2026-08-15'); assert.deepEqual([aug.weeks[0].range, aug.weeks[0].week, aug.weeks.at(-1).range], ['8/1', '2026-07-26', '8/30–8/31'], '1일이 토요일이면 첫 주는 하루(날짜 하나)');
  const mar = M.reviewMonth('2027-05-31'); assert.equal(mar.weeks.at(-1).range, '5/30–5/31');
  // 모든 날은 정확히 한 달 · 주 묶음이 달을 빈틈·겹침 없이 덮는다
  for (let d = '2026-01-01', n = 0; n < 400; n++, d = new Date(Date.parse(`${d}T00:00:00+09:00`) + 86400000).toLocaleDateString('sv-SE', {timeZone:'Asia/Seoul'})) {
    const mm = M.reviewMonth(d); assert.ok(d >= mm.from && d <= mm.to && d.slice(0, 7) === mm.from.slice(0, 7), `${d}는 자기 달 안`);
    if (d.slice(8) === '01') { assert.equal(mm.weeks[0].from, d); assert.ok(mm.weeks.every((w, i) => i === 0 || mm.weeks[i - 1].to < w.from)); assert.equal(mm.weeks.at(-1).to, mm.to); }
  }
  assert.equal(M.shiftReviewMonth(m.from, 1).title, '1월 한 달'); assert.equal(M.shiftReviewMonth(m.from, 1).from, '2027-01-01');
  assert.equal(M.shiftReviewMonth(m.from, -1).range, '11/1–11/30');
  assert.equal(M.shiftReviewMonth(M.shiftReviewMonth(m.from, 1).from, -1).from, m.from, '갔다 오면 제자리');
  assert.equal(M.lastMonthOf('2026-12-02').range, '11/1–11/30'); assert.equal(M.lastMonthOf('2027-01-02').range, '12/1–12/31');
  assert.deepEqual(['2026-12-01', '2026-12-03', '2026-12-04', '2027-01-31'].map(M.homeMonthLineDay), [true, true, false, false], '달 첫 사흘만');
  for (const d of ['2026-12-01', '2026-12-02', '2026-12-03', '2027-01-01', '2027-05-01']) assert.ok(M.periodOver(M.lastMonthOf(d), d), `${d}: 지난달은 이미 끝남`);
  assert.equal(M.periodOver(M.reviewMonth('2026-12-10'), '2026-12-31'), false, '말일까지는 지금까지'); assert.equal(M.periodOver(M.reviewMonth('2026-12-10'), '2027-01-01'), true, '다음 달 1일부터 굳힘');
  assert.equal(M.weekForMonth(m, '2026-12-19').from, '2026-12-13', '오늘이 든 주');
  assert.equal(M.weekForMonth(m, '2027-03-01').from, '2026-12-27', '지난 달이면 마지막 날이 든 주');
  assert.equal(M.weekForMonth(m, '2026-11-01').from, '2026-11-29', '앞날이면 첫 날이 든 주');
  assert.equal(M.reviewPeriod('week', '2026-12-19').kind, 'week'); assert.equal(M.shiftReviewPeriod('month', m.from, 1).kind, 'month');
});

test('달 표시 검사: 달은 1일~말일만(보고서 화면이 같은 칸에 저장)', () => {
  assert.equal(M.buildReviewMeta({kind:'month', from:'2026-12-06', to:'2026-12-31'}), null);
  assert.equal(M.buildReviewMeta({kind:'month', from:'2026-11-29', to:'2026-12-26'}), null, '옛 토요일 기준은 거절');
  assert.equal(M.buildReviewMeta({kind:'month', from:'2026-12-01', to:'2026-12-19'}), null);
  assert.equal(M.buildReviewMeta({kind:'month', from:'2026-12-01', to:'2026-12-31'}).kind, 'month');
  assert.equal(M.buildReviewMeta({kind:'month', from:'2026-12-01', to:'2026-12-31', blocks:[['flow', 'abcdef01234567'], ['w:2026-12-06', 'abcdef01234567'], ['rep', 'abcdef01234567'], ['w:x', 'abcdef01234567']]}).blocks.length, 3, '옛 나열 노트의 지문도 읽는다');
});

test('노트 표시 metadata.review: 일요일 시작 주·1일 시작 달만, 모르는 칸과 틀린 지문은 버린다', () => {
  const w = M.buildReviewMeta({kind:'week', from:'2026-12-06', to:'2026-12-12', made_at:'2026-12-13T00:00:00Z', final:true, blocks:[['rep', 'abcdef01234567'], ['d:2026-12-06', 'abcdef01234567'], ['rep', 'zz'], 'x'], evil:1});
  assert.deepEqual(w, {v:1, kind:'week', from:'2026-12-06', to:'2026-12-12', made_at:'2026-12-13T00:00:00.000Z', final:true, blocks:[['rep', 'abcdef01234567'], ['d:2026-12-06', 'abcdef01234567']]});
  for (const bad of [null, {}, {kind:'week', from:'2026-12-07', to:'2026-12-13'}, {kind:'year', from:'2026-01-01', to:'2026-12-31'}]) assert.equal(M.buildReviewMeta(bad), null);
  assert.equal(M.reviewOf({metadata:{review:w}}).kind, 'week'); assert.equal(M.reviewOf({metadata:null}), null);
});

test('화면 연결: 돌아보기 노트·홈 한 줄·하루 기록 [돌아보기]는 모두 보고서 화면으로, 옛 나열 칸은 남아 있지 않다', () => {
  const read = f => readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8');
  const notes = read('basket-notes.js'), journal = read('journal.js'), diary = read('diary.js');
  assert.match(notes, /data-note-review/); assert.match(notes, /if \(openReportOf\(id\)\) return;/); assert.doesNotMatch(notes, /data-note-review-end|mountReview/);
  assert.match(journal, /reviewLineDay\(today\)/); assert.match(journal, /reviewMonthLineDay\(today\)/); assert.match(journal, /openReview\(kind, period\.from, rt\)/);
  assert.match(diary, /data-diary-review/); assert.match(diary, /openReview\('week', reviewWeek\(day\)\.from, rt\)/);
  assert.match(read('home-off.js') + read('home-off-model.mjs'), /review/);
  // 통화·텔레그램·가족·원장은 보고서 재료가 아니다(설계 8절 결정 6·7).
  assert.doesNotMatch(read('review-report-data.js'), /app_feed_items|telegram|app_ledger|family/);
});
