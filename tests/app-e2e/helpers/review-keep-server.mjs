// 돌아보기 확정·모음 화면 시험의 가짜 자료(요청 4878): review-report-server.mjs의 서버에 저장된 돌아보기 여럿을 얹고, 모음이 묻는 칸만 돌려준다.
import {openReviewHome, SB} from './review-report-server.mjs';

export {SB};
const D = '-0000-4000-8000-0000000000';
const ref = (day, file) => `att:d4000000${D}${day.slice(8)}:${file}`;
const TEXT = '한 정거장 먼저 내려 강을 따라 걸었다. 적어 온 것을 그날 안에 옮겼다. '.repeat(4).trim();
let seq = 0;
// kept = 확정한 때(없으면 확정 전), photo = 표지·기사 사진 이름(없으면 사진 없는 주)
export function reviewNote(kind, from, to, {title = '', sub = '', photo = '', themes = ['첫 기사', '둘째 기사', '셋째 기사'], kept = '', edits = {}} = {}) {
  const days = Array.from({length:4}, (_, i) => new Date(Date.parse(from) + (i + 1) * 86400000).toISOString().slice(0, 10)), hero = photo ? {day:days[0], ref:ref(days[0], photo), cap:''} : null;
  const report = {v:1, made_at:`${to}T14:00:00.000Z`, today:to, reason:'', message:'', titles:['AI가 지은 제목'], title:'', lead:'', weeks:[], hero, cover:hero ? {[days[0]]:hero.ref} : {},
    days:Object.fromEntries(days.map((d, i) => [d, {w:['산책', '긴 통화', '교육', '늦잠'][i], t:`${i + 1}번째 날 이야기다.`, m:''}])),
    themes:themes.map((t, i) => ({id:`t${i}`, title:t, body:[{t:'text', text:TEXT}, ...(photo && !i ? [{t:'photo', photo:{ref:ref(days[1], photo.replace(/\d+$/, '9')), day:days[1], cap:'강가'}}] : []), {t:'text', text:TEXT}]})),
    quotes:[{day:days[0], text:'표가 한 장으로 줄었다.', note:''}], asks:[{title:'빠진 일', why:'뒤 기록이 없다', day:days[2]}], lanes:null, edits:{...(title ? {title} : {}), ...(sub ? {sub} : {}), ...edits}, low:[], foods:[], games:[]};
  const id = `c5000000${D}${String(++seq).padStart(2, '0')}`;
  return {id, kind:'note', title:`${kind} ${from}`, raw_text:'', doc:null, occurred_at:`${to}T03:00:00Z`, created_at:`${to}T03:00:00Z`, updated_at:`${to}T03:00:00.000Z`, ai_export_allowed:true, attachments:[],
    metadata:{review:{v:1, kind, from, to, made_at:report.made_at, final:true, blocks:[], report}, ...(kept ? {review_kept:{at:kept, head:title, sub, hero:hero && {ref:hero.ref, day:hero.day}, themes}} : {})}};
}
// 확정한 것 여섯(사진 없는 주 하나), 확정 안 한 것 둘(12월 2주·11월 2주), 아직 끝나지 않은 이번 주 하나.
export const sample = () => [
  reviewNote('week', '2026-12-13', '2026-12-19', {title:'이번 주 제목', photo:'red_1'}),
  reviewNote('week', '2026-12-06', '2026-12-12', {title:'첫눈 오는 날, 이름을 적었다', sub:'석 달 만의 서명', photo:'hill_1'}),
  reviewNote('week', '2026-11-29', '2026-12-05', {title:'배추 이백 포기', photo:'flower_1', kept:'2026-12-07T01:00:00.000Z', themes:['김장은 결국 사람 일', '현장에서 들은 것']}),
  reviewNote('month', '2026-11-01', '2026-11-30', {title:'늦가을을 걸어서 건넜다', sub:'회의는 길었고 해는 짧았다', photo:'train_1', kept:'2026-12-02T01:00:00.000Z', themes:['걷는 날이 늘었다', '현장에서 들은 것', '질문이 많은 교육']}),
  reviewNote('week', '2026-11-22', '2026-11-28', {title:'네 사람의 새벽', photo:'night_1', kept:'2026-11-30T01:00:00.000Z'}),
  reviewNote('week', '2026-11-15', '2026-11-21', {title:'질문을 받는 쪽이 되었다', kept:'2026-11-23T01:00:00.000Z', themes:['질문이 많은 교육', '걷는 날이 늘었다']}),
  reviewNote('week', '2026-11-08', '2026-11-14', {photo:'green_1'}),
  reviewNote('week', '2026-10-25', '2026-10-31', {title:'화분을 옮긴 주', photo:'green_2', kept:'2026-11-02T01:00:00.000Z'}),
  reviewNote('month', '2025-12-01', '2025-12-31', {title:'한 해를 접는 방법', kept:'2026-01-04T01:00:00.000Z', themes:['협약서에 이름을 적기까지', '집에 있는 저녁']}),
];
// 돌려줌: {seen, state, lists(모음이 물은 칸들), of(kind, from) = 서버의 노트}. state.refuse = 'text'면 저장을 모두 거절한다.
export async function openKeep(page, {query = '?view=review&rv=list', notes = sample(), install = null, ...rest} = {}) {
  const lists = [], opts = {refuse:false};
  const got = await openReviewHome(page, {query, notes, ...rest, beforeLoad:async state => {
    await install?.();
    await page.route(`${SB}/rest/v1/app_notes**`, async r => {
      const req = r.request(), q = new URL(req.url()).searchParams;
      if (req.method() === 'PATCH' && opts.refuse) return r.fulfill({status:500, json:{message:'x'}});
      if (req.method() !== 'GET' || !q.has('metadata->review->report')) return r.fallback();
      const ids = q.get('id')?.slice(4, -1).split(','), select = q.get('select'); lists.push(select);
      const rows = state.notes.filter(n => n.metadata?.review?.report && (!ids || ids.includes(n.id)));
      return r.fulfill({json:rows.map(n => ({id:n.id, updated_at:n.updated_at, ...(select === 'id,updated_at' ? {} : {kind:n.metadata.review.kind, start:n.metadata.review.from, folder_id:n.metadata.folder_id ?? null, folder:n.metadata.folder ?? null, kept:n.metadata.review_kept ?? null})}))});
    });
  }});
  return {...got, lists, opts, of:(kind, from) => got.state.notes.find(n => n.metadata.review.kind === kind && n.metadata.review.from === from)};
}
