// 돌아보기 '그날 돌아보기'(요청 4878·4182, 웹진 ②, AI 없음): 날짜 하나의 하루 기록·업데이트·조직 기록·사업 보고·노트·회의·일정·사진을
// 읽어 한 묶음으로 돌려준다. 새 표·새 RPC·새 저장 없음. 모두 로그인한 사람의 권한(소유자 RLS)과 지금 있는 읽기 길:
//   일정·회의 = '그날 맥락'·업무일지와 같은 readWeekEvents·readWeekMeetings를 그날 하루만(기억해 두지 않아 펼칠 때마다 새 값),
//   조직 기록 readOrgUpdates, 사업 기록 readWeekRecords, 사진 readReportPhotos, 하루 기록 readDiaryDay.
//   업데이트·노트만 그날 것으로 좁힌 app_notes 읽기(있던 읽기는 전체를 받는다).
// 잠금(하루 기록·사진·노트 폴더)은 지금 화면과 같은 판단(KPTUFeatureLock)을 따른다. 못 읽은 갈래는 failed에 이름을 남기고 나머지는 보인다.
import {checkDay, todayKey, weekStart, readWeekEvents, readWeekMeetings, readOrgUpdates, eventsOn, meetingsOn, meetingName, activityTag, firstLine, memoLine} from './journal-data.js';
import {readDiaryDay} from './diary-data.js';
import {readStars} from './diary-onedrive.js';
import {readWeekRecords} from './business-now-data.js';
import {readReportPhotos} from './review-report-data.js';
import {diaryPhotoItems} from './review-photo-model.mjs';
import {composeReviewDay, dayRecords, reviewDaySize} from './review-day-model.mjs';
import {seoulDateKey, addSeoulDays} from './meeting-time.js';

const enc = encodeURIComponent;
const ws = rt => { const id = rt.context.read()?.workspace?.id; if (!id) throw new Error('작업공간을 확인하지 못했어요.'); return id; };
const lock = () => globalThis.window?.KPTUFeatureLock;
const hidden = feature => !!lock()?.anyHidden?.(feature);
const rowsOf = async (rt, path) => { const rows = await rt.api(path); if (!Array.isArray(rows)) throw new Error('read'); return rows; };
const dayRows = (rt, day, kind, fields, extra = '') => {
  const from = new Date(`${day}T00:00:00+09:00`).toISOString(), to = new Date(`${seoulDateKey(addSeoulDays(day, 1))}T00:00:00+09:00`).toISOString();
  return rowsOf(rt, `/rest/v1/app_notes?workspace_id=eq.${enc(ws(rt))}&kind=eq.${kind}${extra}&occurred_at=gte.${enc(from)}&occurred_at=lt.${enc(to)}&select=${fields}&order=occurred_at.asc,id.asc&limit=60`);
};

const readMeetings = async (day, rt) => meetingsOn(await readWeekMeetings(day, rt, {days:1}), day).map(m => ({...m,
  name:meetingName(m).slice(activityTag(m).length), summary:firstLine(m.link_summaries?.[0]) || firstLine(m.transcript_text) || firstLine(m.decisions)}));
// '날짜 없음' 조직 기록은 그날 일이 아니다. 그 칸을 못 읽으면 그대로 둔다.
async function readOrgs(day, rt) {
  const rows = await readOrgUpdates(day, rt, {days:1});
  if (!rows.length) return rows;
  const none = await rowsOf(rt, `/rest/v1/app_suborganization_updates?id=in.(${rows.map(r => enc(r.id)).join(',')})&day_none=is.true&select=id`).catch(() => []);
  const skip = new Set(none.map(r => r.id));
  return rows.filter(r => !skip.has(r.id));
}
async function readNotes(day, rt) {
  const rows = await dayRows(rt, day, 'note', 'id,title,raw_text,occurred_at,metadata', '&record_kind=is.null'); // 기록을 비추는 노트는 뺀다
  return rows.filter(n => !lock()?.noteHidden?.(n));
}
async function readUpdates(day, rt) {
  const rows = await dayRows(rt, day, 'basket', 'id,raw_text,occurred_at,attachments,metadata');
  return rows.filter(n => !lock()?.noteHidden?.(n)).map(n => ({...n, line:memoLine(n)}));
}
async function photoCount(day, diary, rt, today) {
  if (hidden('photos') || day > today) return 0;
  const stars = await readStars(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, rt).catch(() => []);
  return (diary ? diaryPhotoItems(diary).length : 0) + stars.filter(s => s.source === 'onedrive' && s.taken_day === day).length;
}

// 펼칠 때 한 번 부른다. {size, full} 두 약속:
//   size = {diaryLines, records, photos} — full보다 늘 먼저 온다. 글 읽기만 끝나면 사진 낱말 등 사진 읽기를 기다리지 않는다(화면이 자리를 먼저 잡는다).
//   full = {day, diary:{id, lines}|null, photos:[readReportPhotos 모양], records:[timelineLines 모양], failed:[갈래 이름]}
export function openReviewDay(day, rt = window.KPTURuntime, {today = todayKey()} = {}) {
  checkDay(day);
  const failed = [], read = (name, work, empty) => Promise.resolve().then(work).catch(() => { failed.push(name); return empty; });
  const ready = Promise.resolve().then(() => lock()?.ready?.()).catch(() => {});
  const after = (name, work, empty) => read(name, () => ready.then(work), empty);
  const text = Promise.all([
    after('diary', () => (hidden('diary') ? null : readDiaryDay(day, rt)), null),
    after('events', async () => eventsOn(await readWeekEvents(day, rt, {days:1}), day), []),
    after('meetings', () => readMeetings(day, rt), []),
    after('orgs', () => readOrgs(day, rt), []),
    after('business', async () => (await readWeekRecords(rt, weekStart(day), ws(rt))).items, []),
    after('notes', () => readNotes(day, rt), []),
    after('updates', () => readUpdates(day, rt), []),
  ]).then(([diary, events, meetings, orgs, business, notes, updates]) => ({diary, events, meetings, orgs, business, notes, updates}));
  const photos = after('photos', () => readReportPhotos({from:day, to:day}, rt, today), []);
  const size = text.then(async got => reviewDaySize({diary:got.diary, records:dayRecords(day, got), photos:await photoCount(day, got.diary, rt, today)}));
  const full = Promise.all([text, photos, size]).then(([got, pictures]) => composeReviewDay(day, {...got, photos:pictures, failed})); // size가 늘 먼저
  return {size, full};
}
