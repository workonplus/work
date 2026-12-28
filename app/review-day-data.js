// 돌아보기 '그날 돌아보기'(요청 4878·4182, 웹진 ②, AI 없음): 날짜 하나의 일기·업데이트·조직 기록·사업 보고·노트·회의·일정·사진을
// 읽어 한 묶음으로 돌려준다. 새 표·새 RPC·새 저장 없음. 모두 로그인한 사람의 권한(소유자 RLS)과 지금 있는 읽기 길:
//   일정·회의 = '그날 맥락'·업무일지와 같은 readWeekEvents·readWeekMeetings를 그날 하루만(기억해 두지 않아 펼칠 때마다 새 값),
//   조직 기록 readOrgUpdates, 사업 기록 readWeekRecords, 사진 readReportPhotos, 일기 readDiaryDay.
//   그날 찍은 원드라이브·폰 사진은 홈 '오늘 사진'과 같은 길(home-day-fill.js readDayPhotos: 달 목록 기억·폰 사진첩). 홈과 달리 '모두 나오게'(요청 4878)라
//   이 기기 사진 출처 켜고 끄기(폰 앱 기본은 원드라이브 끔)는 따르지 않는다. 겹친 사진은 하나로.
//   업데이트·노트만 그날 것으로 좁힌 app_notes 읽기(있던 읽기는 전체를 받는다).
// 잠금(일기·사진·노트 폴더)은 지금 화면과 같은 판단(KPTUFeatureLock)을 따른다. 못 읽은 갈래는 failed에 이름을 남기고 나머지는 보인다.
import {checkDay, todayKey, weekStart, readWeekEvents, readCalendarNames, readWeekMeetings, readOrgUpdates, eventsOn, meetingsOn, meetingName, activityTag, firstLine, memoLine} from './journal-data.js';
import {readDiaryDay} from './diary-data.js';
import {readStars} from './diary-onedrive.js';
import {readWeekRecords} from './business-now-data.js';
import {readReportPhotos} from './review-report-data.js';
import {diaryPhotoItems} from './review-photo-model.mjs';
import {composeReviewDay, dayRecords, reviewDaySize, dayPhotoList} from './review-day-model.mjs';
import {seoulDateKey, addSeoulDays} from './meeting-time.js';
import {reportCalendarName} from './report-calendar.mjs';
import {readNoteFolders} from './note-folders-data.js';
import {lifeFolderMap, splitLife} from './life-folders.mjs';

const enc = encodeURIComponent;
const ws = rt => { const id = rt.context.read()?.workspace?.id; if (!id) throw new Error('작업공간을 확인하지 못했어요.'); return id; };
const lock = () => globalThis.window?.KPTUFeatureLock;
const hidden = feature => !!lock()?.anyHidden?.(feature);
const rowsOf = async (rt, path) => { const rows = await rt.api(path); if (!Array.isArray(rows)) throw new Error('read'); return rows; };
const dayRows = (rt, day, kind, fields, extra = '') => {
  const from = new Date(`${day}T00:00:00+09:00`).toISOString(), to = new Date(`${seoulDateKey(addSeoulDays(day, 1))}T00:00:00+09:00`).toISOString();
  return rowsOf(rt, `/rest/v1/app_notes?workspace_id=eq.${enc(ws(rt))}&kind=eq.${kind}${extra}&occurred_at=gte.${enc(from)}&occurred_at=lt.${enc(to)}&select=${fields}&order=occurred_at.asc,id.asc&limit=60`);
};

// 업무 캘린더를 정해 둔 사람만 캘린더 이름을 읽어 붙인다(일정에는 캘린더 번호만 있다). 이름을 못 읽으면 주간보고처럼 일정 읽기 실패 — 업무가 아닌 것이 섞이지 않게.
async function readEvents(day, rt, workCalendar) {
  const [events, names] = await Promise.all([readWeekEvents(day, rt, {days:1}), workCalendar ? readCalendarNames(rt) : null]);
  return eventsOn(events, day).map(e => (names ? {...e, calendarName:names.get(e.calendarId) ?? ''} : e));
}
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
// 생활이 관리하는 노트(옷·식물)는 그날 업무 기록이 아니다: 노트 화면과 같은 판단(life-folders.mjs)으로 뺀다.
// 옷이 많은 날에도 업무 노트가 60줄 상한에 밀리지 않게 서버 조건으로 먼저 거르고, 같은 판단으로 한 번 더 본다.
// 폴더 목록을 못 읽으면 가릴 수 없으므로 노트 갈래 전체를 실패로 둔다('일부를 불러오지 못했어요' + [다시]) — 옷을 섞지도, 업무 노트를 말없이 없애지도 않는다.
const quoted = name => `"${String(name).replace(/[\\"]/g, '\\$&')}"`;
function notLife(folders) {
  const map = lifeFolderMap(folders), life = folders.filter(f => map.has(f.id)); if (!life.length) return '';
  const names = life.filter(f => !f.parent_id).map(f => quoted(f.name)); // 폴더 id 없이 이름만 적힌 옛 노트
  const byName = names.length ? `and(metadata->>folder_id.is.null,or(metadata->>folder.is.null,metadata->>folder.not.in.(${names.join(',')})))` : 'metadata->>folder_id.is.null';
  return `&or=${enc(`(metadata->>folder_id.not.in.(${life.map(f => f.id).join(',')}),${byName})`)}`;
}
async function readNotes(day, rt) {
  const got = await readNoteFolders(rt);
  if (!got.ready && !got.missing) throw new Error('folders'); // missing = 폴더 표가 없는 서버: 생활 폴더도 없다
  const rows = await dayRows(rt, day, 'note', 'id,title,raw_text,occurred_at,metadata', `&record_kind=is.null${notLife(got.folders)}`); // 기록을 비추는 노트는 뺀다
  return splitLife(rows, got.folders).notes.filter(n => !lock()?.noteHidden?.(n));
}
async function readUpdates(day, rt) {
  const rows = await dayRows(rt, day, 'basket', 'id,raw_text,occurred_at,attachments,metadata');
  return rows.filter(n => !lock()?.noteHidden?.(n)).map(n => ({...n, line:memoLine(n)}));
}
// 통화·메시지 요약 줄: 일기 [이 날 기록]과 같은 읽기 함수(잠금·허용은 서버가 거름). 원장 줄은 묻지 않는다(원장이 보이는 자리는 정해져 있다, docs/rules/ledger.md).
async function fullApp(rt) {
  const {featuresNow, myFeaturesOrNull} = await import('./my-features.js'), got = featuresNow(rt) || await myFeaturesOrNull(rt);
  return Array.isArray(got) && got.includes('full_app');
}
async function readTalk(day, rt) {
  if (!await fullApp(rt)) return [];
  const out = await rt.api('/rest/v1/rpc/app_day_lines', {method:'POST', singleFlight:false, body:{p_day:day, p_kinds:['call', 'telegram']}});
  if (!Array.isArray(out?.lines)) throw new Error('day_lines');
  return out.lines.filter(l => l.kind === 'call' || l.kind === 'telegram');
}
async function photoCount(day, diary, rt, today) {
  if (hidden('photos') || day > today) return 0;
  const stars = await readStars(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, rt).catch(() => []);
  return (diary ? diaryPhotoItems(diary).length : 0) + stars.filter(s => s.source === 'onedrive' && s.taken_day === day).length;
}

// 갈래마다 따로 읽고, 못 읽은 갈래는 failed에 이름만 남긴다. 잠금 설정을 읽은 뒤에 시작한다.
function dayReader(failed) {
  const read = (name, work, empty) => Promise.resolve().then(work).catch(() => { failed.push(name); return empty; });
  const ready = Promise.resolve().then(() => lock()?.ready?.()).catch(() => {});
  return {ready, after:(name, work, empty) => read(name, () => ready.then(work), empty)};
}
// 그날의 글(사진 빼고): 일기 행과 업무 기록·일정·생활·통화 줄의 재료. 돌아보기 '그날'과 전체 검색의 날짜 찾기(global-search-day.js)가 같이 쓴다.
export function readDayText(day, rt = window.KPTURuntime, {today = todayKey(), failed = []} = {}) {
  checkDay(day);
  const {after} = dayReader(failed);
  const workCalendar = reportCalendarName(); // 주간보고 '주요 일정'이 쓰는 그 설정
  return Promise.all([
    after('diary', () => (hidden('diary') ? null : readDiaryDay(day, rt)), null),
    after('events', () => readEvents(day, rt, workCalendar), []),
    after('meetings', () => readMeetings(day, rt), []),
    after('orgs', () => readOrgs(day, rt), []),
    after('business', async () => (await readWeekRecords(rt, weekStart(day), ws(rt))).items, []),
    after('notes', () => readNotes(day, rt), []),
    after('updates', () => readUpdates(day, rt), []),
    after('mind', async () => { if (!await fullApp(rt)) return []; const got = await (await import('./mind-day.js')).readLines(day, rt); if (got.failed) throw new Error('mind'); return got.lines; }, []),
    after('life', async () => { const got = await (await import('./day-life-lines.js')).readLifeLines(day, rt, {today}); if (got.failed.length) failed.push('life'); return got.lines; }, []),
    after('talk', () => readTalk(day, rt), []),
  ]).then(([diary, events, meetings, orgs, business, notes, updates, mind, life, talk]) => ({diary, events, meetings, orgs, business, notes, updates, workCalendar, mind, life, talk}));
}

// 펼칠 때 한 번 부른다. {size, full} 두 약속:
//   size = {diaryLines, records, photos} — full보다 늘 먼저 온다. 글 읽기만 끝나면 사진 낱말 등 사진 읽기를 기다리지 않는다(화면이 자리를 먼저 잡는다).
//   full = {day, diary:{id, lines}|null, photos:[{day, ref, cap, …}], records:[timelineLines 모양], failed:[갈래 이름], pending, odState}
// full은 원드라이브·폰 사진을 기다리지 않는다(pending). 그것이 오면 onPhotos(새 full)로 알린다(먼저 온 것 → 끝, 끝은 pending:false).
// alive() = 이 칸을 아직 보고 있는가(거짓이면 사진 읽기를 멈춘다), ask = [다시]라서 원드라이브를 다시 묻는다.
export function openReviewDay(day, rt = window.KPTURuntime, {today = todayKey(), alive = () => true, ask = false, onPhotos = () => {}} = {}) {
  const failed = [], {after, ready} = dayReader(failed);
  const text = readDayText(day, rt, {today, failed});
  const photos = after('photos', () => readReportPhotos({from:day, to:day}, rt, today), []);
  const size = text.then(async got => reviewDaySize({diary:got.diary, records:dayRecords(day, got), photos:await photoCount(day, got.diary, rt, today)}));
  const base = Promise.all([text, photos, size]).then(([got, pictures]) => ({row:got.diary, full:composeReviewDay(day, {...got, photos:pictures, failed})})); // size가 늘 먼저
  let more = null; // 원드라이브·폰에서 지금까지 온 것
  const merged = ({row, full}, want) => ({...full, photos:dayPhotoList(day, {base:full.photos, row, items:more?.items, starred:more?.starred}), pending:want && (more?.pending ?? true), odState:more?.odState || ''});
  const got = out => { more = out; void base.then(b => onPhotos(merged(b, true))); };
  const extra = ready.then(async () => {
    if (hidden('photos') || day > today) return false;
    const {readDayPhotos} = await import('./home-day-fill.js');
    void readDayPhotos(day, rt, {alive, ask, wait:true, diary:false, allSources:true, onPart:out => got({...out, pending:true})})
      .then(out => out && got({...out, pending:false}))
      .catch(() => got({items:[], starred:new Set(), pending:false, odState:'failed'}));
    return true;
  }).catch(() => false);
  const full = Promise.all([base, extra]).then(([b, want]) => merged(b, want));
  return {size, full};
}
