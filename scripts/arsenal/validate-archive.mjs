import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

// 주소 개편 ② E1: 자료는 Web2 아스날 화면 옆(app/arsenal/matches.js)에 있다.
export const ARCHIVE_FILE = 'app/arsenal/matches.js';
// 옮기기 전 커밋(기준 커밋이 옮기기 PR보다 앞일 때)은 옛 자리에서 읽는다.
const OLD_ARCHIVE_FILE = 'personal/arsenal-match-archive/matches.js';
const archivePath = new URL('../../app/arsenal/matches.js', import.meta.url);
const premierRounds = new Set(Array.from({ length: 38 }, (_, i) => `${i + 1}R`));
const uclRounds = new Set([
  ...Array.from({ length: 8 }, (_, i) => `League Phase MD${i + 1}`),
  'Round of 16 1st Leg', 'Round of 16 2nd Leg',
  'Quarter-final 1st Leg', 'Quarter-final 2nd Leg',
  'Semi-final 1st Leg', 'Semi-final 2nd Leg', 'Final'
]);
// Exact factual corrections to the pre-existing Ipswich review; all other 2026-27 text remains guarded.
const ipswichAssistCorrections = new Map([
  ['16분 마두에케 골(메리노 도움)', '16분 마두에케 골(메리노 패스·공식 도움 배정 없음)'],
  ['58분 메리노 골(다우먼 도움)', '58분 메리노 골(다우먼 연결·공식 도움 배정 없음)'],
  [
    '브루노-메리노 중원이 경기 초반 세컨드볼과 전진 패스를 장악해 입스위치가 압박을 지속하지 못하게 했고, 메리노는 1골 1도움으로 공격 마무리까지 담당했음.',
    '브루노-메리노 중원이 경기 초반 세컨드볼과 전진 패스를 장악해 입스위치가 압박을 지속하지 못하게 했고, 메리노는 1골과 16분 추가골의 마지막 패스로 공격 마무리까지 관여했음. 공식 이벤트에서는 해당 패스에 도움을 배정하지 않았음.'
  ]
]);

// S46-26 예정 경기 줄: 이 키만 둘 수 있다(점수·결과·득점자·통계·리뷰 글 없음).
const upcomingKeys = new Set(['id', 'upcoming', 'date', 'kickoff', 'season', 'competition', 'round', 'venue', 'home', 'away', 'broadcast', 'sources']);
const upcomingCompetitions = new Set(['Premier League', 'UEFA Champions League', 'Carabao Cup', 'FA Cup']);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
// 한국 날짜(YYYY-MM-DD). 예정 줄의 date·kickoff는 한국 시간이다.
export const kstToday = (now = new Date()) => new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);

const validDate = value => typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

const isHttps = value => {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname);
  } catch {
    return false;
  }
};

export function loadArchive(sourceText) {
  const window = {};
  runInNewContext(sourceText, { window }, { timeout: 1000 });
  if (!Array.isArray(window.ARSENAL_MATCHES)) {
    throw new Error('matches.js must assign an array to window.ARSENAL_MATCHES');
  }
  return JSON.parse(JSON.stringify(window.ARSENAL_MATCHES));
}

function auditUpcoming(match, name, today, errors) {
  for (const key of Object.keys(match)) {
    if (!upcomingKeys.has(key)) errors.push(`${name}: upcoming record must not have ${key}`);
  }
  if (validDate(match.date) && match.date < today) errors.push(`${name}: upcoming date is in the past (${match.date} < ${today})`);
  if (!HHMM.test(match.kickoff ?? '')) errors.push(`${name}: upcoming kickoff must be HH:MM (KST)`);
  if (match.season === '2025-26' || typeof match.season !== 'string' || !/^\d{4}-\d{2}$/.test(match.season)) errors.push(`${name}: invalid upcoming season`);
  if (!upcomingCompetitions.has(match.competition)) errors.push(`${name}: invalid upcoming competition`);
  for (const field of ['round', 'home', 'away']) {
    if (typeof match[field] !== 'string' || !match[field].trim()) errors.push(`${name}: missing ${field}`);
  }
  if (match.venue !== undefined && (typeof match.venue !== 'string' || !match.venue.trim())) errors.push(`${name}: invalid venue`);
  if ((match.home === '아스날') === (match.away === '아스날')) errors.push(`${name}: Arsenal must be exactly one side`);
  // S47-63 선택 칸: 국내 중계 이름(글자, 40자까지, 주소·줄바꿈 없음). 찾지 못하면 칸을 넣지 않는다(빈 글자 금지).
  if (match.broadcast !== undefined && (typeof match.broadcast !== 'string' || !match.broadcast.trim() ||
      match.broadcast.length > 40 || /[\r\n<>]|https?:/i.test(match.broadcast))) {
    errors.push(`${name}: invalid broadcast`);
  }
  if (match.sources !== undefined && (!Array.isArray(match.sources) ||
      new Set(match.sources.map(source => source?.url)).size !== match.sources.length ||
      match.sources.some(source => !source || typeof source.label !== 'string' || !source.label.trim() || !isHttps(source.url)))) {
    errors.push(`${name}: invalid or duplicate source URL`);
  }
}

export const MAX_PHOTOS_PER_MATCH = 16;
function auditPhotos(photos, name, errors) {
  if (!Array.isArray(photos)) { errors.push(`${name}: photos must be an array`); return; }
  if (photos.length > MAX_PHOTOS_PER_MATCH) errors.push(`${name}: too many photos (${photos.length}/${MAX_PHOTOS_PER_MATCH})`);
  if (new Set(photos.map(photo => photo?.url)).size !== photos.length) errors.push(`${name}: duplicate photo URL`);
  for (const photo of photos) {
    const bad = !photo || typeof photo !== 'object' || !isHttps(photo.url) || !isHttps(photo.link) ||
      ['label', 'credit'].some(key => typeof photo[key] !== 'string' || !photo[key].trim());
    if (bad) errors.push(`${name}: invalid photo (https url·label·credit·link required)`);
  }
}

// 요청 #3942(사용자 2026-12-10): 결과 줄에는 경기 분위기 사진(photos) 1장 이상과 하이라이트 영상 링크
// (media 중 label에 '하이라이트 영상'이 든 https 링크) 1개 이상이 있어야 한다. 자동 업데이트를 누가(어느 계정·예약) 돌리든
// 이 검사가 PR에서 막는다(설계 docs/superpowers/specs/2026-09-20-arsenal-2025-26-archive-design.md '사진·영상 필수').
// 기준선 2026-12-01: 이 규칙을 만들기 전 줄(사진·영상이 빠진 옛 경기 포함)은 지금 상태 그대로 둔다 — 옛 경기 자료를
// 한꺼번에 다시 찾으라는 요구가 아니라, 12월 경기부터 연속으로 빠진 것을 막는 것이 목적이다.
export const MEDIA_RULE_SINCE = '2026-12-01';
// 하이라이트 영상은 경기 뒤 늦게 올라오므로 '경기 날짜 + 2일'(한국 날짜)까지는 영상만 비어도 경고, 그 뒤로는 실패. 사진은 바로 필수.
export const VIDEO_GRACE_DAYS = 2;
export const HIGHLIGHT_LABEL = '하이라이트 영상';
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const hasHighlightVideo = match => Array.isArray(match?.media) &&
  match.media.some(item => item && typeof item.label === 'string' && item.label.includes(HIGHLIGHT_LABEL) && isHttps(item.url));
// 규칙을 넣은 PR(요청 #3942)에서 이 세션이 사진·영상을 직접 열어 확인하지 못해 채우지 못한 기존 줄(지어내지 않음).
// BACKFILL_UNTIL(한국 날짜)까지만 경고로 두고, 그 뒤로는 다른 줄과 똑같이 실패한다 — 다음 자동 업데이트가 반드시 채우게.
// 채우면 이 목록에서 id를 지운다. 새 id를 더하지 않는다(유예는 이번 한 번뿐).
export const BACKFILL_UNTIL = '2026-12-12';
export const BACKFILL_IDS = Object.freeze(['2026-12-02-brentford-away', '2026-12-06-tottenham-away', '2026-12-09-real-madrid-home-ucl']);
function auditMediaRule(match, name, today, errors, warnings) {
  if (!validDate(match.date) || match.date < MEDIA_RULE_SINCE) return;
  const backfill = BACKFILL_IDS.includes(match.id) && today <= BACKFILL_UNTIL;
  const fail = message => (backfill ? warnings : errors).push(backfill ? `${message} — backfill until ${BACKFILL_UNTIL}` : message);
  if (!Array.isArray(match.photos) || match.photos.length < 1) fail(`${name}: photos required (1+) for results since ${MEDIA_RULE_SINCE}`);
  if (hasHighlightVideo(match)) return;
  const due = addDays(match.date, VIDEO_GRACE_DAYS);
  if (today > due) fail(`${name}: highlight video required (media label with "${HIGHLIGHT_LABEL}", due ${due})`);
  else warnings.push(`${name}: highlight video missing (allowed until ${due})`);
}

export function auditArchive(matches, { complete = true, baselineMatches, today = kstToday() } = {}) {
  const errors = [];
  const warnings = [];
  if (!Array.isArray(matches)) {
    return { counts: { premierLeague: 0, championsLeague: 0, total: 0 }, errors: ['matches must be an array'], warnings };
  }

  const ids = new Set();
  const identities = new Set();
  const premierSeen = new Set();
  const uclSeen = new Set();
  const seasonMatches = [];

  for (const [index, match] of matches.entries()) {
    if (!match || typeof match !== 'object') {
      errors.push(`record ${index}: invalid match object`);
      continue;
    }
    const name = match.id || `record ${index}`;
    if (typeof match.id !== 'string' || !match.id.trim()) errors.push(`${name}: missing id`);
    else if (ids.has(match.id)) errors.push(`${name}: duplicate id`);
    else ids.add(match.id);
    if (!validDate(match.date)) errors.push(`${name}: invalid date`);
    if (match.upcoming !== undefined && match.upcoming !== true) errors.push(`${name}: upcoming must be true when present`);
    if (match.upcoming === true) {
      auditUpcoming(match, name, today, errors);
      continue;
    }
    // 끝난 경기는 시즌과 관계없이 점수가 있어야 한다(점수 없는 줄은 예정 표시가 있어야 함).
    for (const field of ['homeScore', 'awayScore']) {
      if (!Number.isInteger(match[field]) || match[field] < 0) errors.push(`${name}: invalid ${field}`);
    }
    for (const field of ['goalsSource', 'goalsTimeSource']) {
      if (match[field] !== undefined && !isHttps(match[field])) {
        errors.push(`${name}: invalid scoring source URL (${field})`);
      }
    }

    // 경기 분위기 사진(사용자 12/04 결정: 저작권 무관·나만 봄). 시즌과 관계없이 모양만 본다.
    if (match.photos !== undefined) auditPhotos(match.photos, name, errors);
    auditMediaRule(match, name, today, errors, warnings);

    if (match.season !== '2025-26') continue;
    seasonMatches.push(match);
    if (match.competition !== 'Premier League' && match.competition !== 'UEFA Champions League') {
      errors.push(`${name}: invalid competition`);
      continue;
    }
    const permitted = match.competition === 'Premier League' ? premierRounds : uclRounds;
    const seen = match.competition === 'Premier League' ? premierSeen : uclSeen;
    if (!permitted.has(match.round)) errors.push(`${name}: invalid round`);
    else if (seen.has(match.round)) errors.push(`${name}: duplicate round`);
    else seen.add(match.round);
    const identity = [match.season, match.competition, match.round].join('|');
    if (identities.has(identity)) errors.push(`${name}: duplicate match identity`);
    else identities.add(identity);

    for (const field of ['venue', 'home', 'away', 'result', 'title', 'subtitle', 'verdict']) {
      if (typeof match[field] !== 'string' || !match[field].trim()) errors.push(`${name}: missing ${field}`);
    }
    if (match.home !== '아스날' && match.away !== '아스날') errors.push(`${name}: Arsenal is neither home nor away`);
    if (!['승', '무', '패'].includes(match.result)) errors.push(`${name}: invalid result`);
    for (const field of ['summary', 'decisive', 'arteta', 'nextWatch']) {
      if (!Array.isArray(match[field]) || match[field].length < 3 || match[field].some(x => typeof x !== 'string' || !x.trim())) {
        errors.push(`${name}: invalid ${field}`);
      }
    }
    for (const field of ['stats', 'opponentStats']) {
      if (!match[field] || typeof match[field] !== 'object' ||
          ['possession', 'shots', 'xg', 'bigChances'].some(key => typeof match[field][key] !== 'string' || !match[field][key].trim())) {
        errors.push(`${name}: invalid ${field}`);
      }
    }
    if (!Array.isArray(match.sources) || match.sources.length < 2 ||
        new Set(match.sources.map(source => source?.url)).size !== match.sources.length ||
        match.sources.some(source => !source || typeof source.label !== 'string' || !source.label.trim() || !isHttps(source.url))) {
      errors.push(`${name}: invalid or duplicate source URL`);
    }
    if (match.media !== undefined && (!Array.isArray(match.media) ||
        match.media.some(item => !item || typeof item.label !== 'string' || !item.label.trim() || !isHttps(item.url)))) {
      errors.push(`${name}: invalid media URL`);
    }
  }

  const counts = {
    premierLeague: seasonMatches.filter(match => match.competition === 'Premier League').length,
    championsLeague: seasonMatches.filter(match => match.competition === 'UEFA Champions League').length,
    total: seasonMatches.length
  };
  const targets = { premierLeague: 38, championsLeague: 15, total: 53 };
  for (const [key, target] of Object.entries(targets)) {
    if (complete ? counts[key] !== target : counts[key] > target) {
      errors.push(`${key}: ${counts[key]}/${target}`);
    }
  }
  if (baselineMatches) {
    // 예정 줄은 지켜야 할 기록이 아니다(시각이 바뀌거나, 끝나면 같은 id의 결과 줄로 바뀌거나, 빠질 수 있음).
    const recent = list => list.filter(match => match?.season === '2026-27' && match?.upcoming !== true);
    const baselineRecent = recent(baselineMatches);
    const currentById = new Map(recent(matches).map(match => [match.id, match]));
    const scoringFields = new Set(['goals', 'goalsSource', 'goalsTimeSource', 'photos']);
    const comparableRecent = baselineRecent.map((baseline) => {
      const match = currentById.get(baseline.id);
      if (!match) return null;
      const comparable = Object.fromEntries(Object.entries(match).filter(([key]) =>
        !scoringFields.has(key) || Object.hasOwn(baseline, key)));
      // 하이라이트 영상은 경기 뒤 늦게 올라오므로, 기존 media 항목을 그대로(같은 순서로) 두고
      // 유튜브 영상 링크(https://www.youtube.com/watch?v=<11자>)만 더한 경우는 기준과 같은 것으로 본다.
      if (Array.isArray(comparable.media) && Array.isArray(baseline.media) && mediaOnlyAddsVideos(baseline.media, comparable.media)) {
        comparable.media = baseline.media;
      } else if (Array.isArray(comparable.media) && baseline.media === undefined &&
        mediaOnlyAddsVideos([], comparable.media)) {
        delete comparable.media;
      }
      if (match.id === '2026-09-15-ipswich-away-carabao') {
        for (const field of ['events', 'decisive']) {
          if (!Array.isArray(comparable[field])) continue;
          comparable[field] = comparable[field].map((text, position) => {
            const oldText = baseline[field]?.[position];
            return ipswichAssistCorrections.get(oldText) === text ? oldText : text;
          });
        }
      }
      return comparable;
    });
    if (JSON.stringify(comparableRecent) !== JSON.stringify(baselineRecent)) {
      errors.push('2026-27 records differ from baseline');
    }
  }
  return { counts, errors, warnings };
}

const youtubeWatchUrl = /^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/;

// 기존 media 항목이 모두 같은 순서로 남아 있고, 더한 항목은 유튜브 영상 링크(라벨 있음)뿐인지.
export function mediaOnlyAddsVideos(baselineMedia, currentMedia) {
  let next = 0;
  for (const item of currentMedia) {
    if (next < baselineMedia.length && JSON.stringify(item) === JSON.stringify(baselineMedia[next])) {
      next += 1;
      continue;
    }
    if (!item || typeof item.label !== 'string' || !item.label.trim() || !youtubeWatchUrl.test(item.url ?? '')) return false;
    if (baselineMedia.some(old => old?.url === item.url)) return false;
  }
  return next === baselineMedia.length;
}

// 기준 커밋의 자료: 새 자리에 있으면 그것, 없으면(옮기기 전 커밋) 옛 자리.
export function baselineText(ref) {
  const show = file => execFileSync('git', ['show', `${ref}:${file}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try { return show(ARCHIVE_FILE); } catch { return show(OLD_ARCHIVE_FILE); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const partial = args.includes('--partial');
  const baselineAt = args.indexOf('--baseline-ref');
  if (baselineAt >= 0 && !args[baselineAt + 1]) throw new Error('--baseline-ref requires a git ref');
  const baselineMatches = baselineAt < 0 ? undefined : loadArchive(baselineText(args[baselineAt + 1]));
  const result = auditArchive(loadArchive(readFileSync(archivePath, 'utf8')), {
    complete: !partial,
    baselineMatches
  });
  console.log(`EPL ${result.counts.premierLeague}/38, UCL ${result.counts.championsLeague}/15, total ${result.counts.total}/53`);
  for (const warning of result.warnings) console.warn(`warning: ${warning}`);
  for (const error of result.errors) console.error(error);
  if (result.errors.length) process.exitCode = 1;
}
