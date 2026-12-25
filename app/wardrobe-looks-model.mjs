// 옷장 코디 달력의 데일리룩(요청 #5215, 설계 docs/design/wardrobe-looks.md 1~3절) — 화면·네트워크 없는 계산 한 곳.
// 어떤 사진이 후보인지는 서버 함수 app_day_looks 한 곳이 정한다(이미 있는 사진 낱말로 — AI·얼굴 자료 안 씀). 여기는 그 답을 그날 사진에 맞추고 줄 세우기만 한다.
import {rankDayPhotos} from './home-day-photos-model.mjs';
import {strictPairs, twinRows} from './photo-twin-words-model.mjs';
import {phoneIdOfKey} from './photo-sources-model.mjs';
import {shiftMonth} from './repeat-model.mjs';

export const LOOK_WORD = '데일리룩', LINK_DAYS = 31, SPAN_MONTHS = 12;
const DAY = /^\d{4}-\d{2}-\d{2}$/, SOURCES = ['phone', 'onedrive', 'gdrive'];
export const lookKey = (source, key) => `${source}:${key}`;
const lastDay = month => { const [y, m] = month.split('-').map(Number); return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`; };
export const monthSpan = month => ({from: `${month}-01`, to: lastDay(month)});
// 달력이 한 번에 읽는 범위: 그 달까지 열두 달(서버 답은 날짜와 장수뿐이라 작다).
export const lookSpan = month => ({from: `${shiftMonth(month, 1 - SPAN_MONTHS)}-01`, to: lastDay(month)});

// 서버 답 → {days: Map(날 → 장수), photos: [{s, k, d, r, l}]}. 모양이 맞는 것만 받는다.
export function cleanLooks(got) {
  const days = new Map(Object.entries(got?.days && typeof got.days === 'object' ? got.days : {}).filter(([d, n]) => DAY.test(d) && Number.isInteger(n) && n > 0));
  const photos = (Array.isArray(got?.photos) ? got.photos : []).filter(p => p && SOURCES.includes(p.s) && typeof p.k === 'string' && p.k && DAY.test(p.d || '') && p.r > 0).map(p => ({s: p.s, k: p.k, d: p.d, r: p.r, l: p.l === true}));
  return {days, photos};
}
// 폰 사진(낱말이 붙은 쪽) → 같은 원드라이브 사진. phones = 폰에서 번호로 읽은 사진들. 돌려줌 [{phone, od}](이름과 찍은 때가 같은 것만, 애매하면 잇지 않는다).
export const lookPairs = (phones, ods) => strictPairs(phones, ods.map(p => ({...p, video: false})));
// 짝 → 원드라이브 사진에 적을 '데일리룩' 한 줄(사진마다 하나).
export const lookRows = (workspaceId, pairs) => twinRows(workspaceId, pairs, pairs.map(p => ({id: p.phone.phoneId, words: [{word: LOOK_WORD, score: null}]})));
export const phoneIds = photos => [...new Set(photos.filter(p => p.s === 'phone').map(p => phoneIdOfKey(p.k)).filter(Boolean))];

// 그날 사진 → 고르는 줄: 추천(확실한 것부터) → 나머지(홈 '오늘 사진' 순서). 고르는 화면이라 연속 촬영도 모두 둔다. ranks = Map('출처:열쇠' → 1~3).
export function pickRow(items, {starred = new Set(), ranks = new Map()} = {}) {
  const rank = item => ranks.get(lookKey(item.source, item.key)) || 0, list = rankDayPhotos(items, {starred: item => starred.has(lookKey(item.source, item.key)), burstMs: -1});
  const looks = list.filter(rank).sort((a, b) => rank(b) - rank(a));
  return [...looks.map(item => ({...item, look: true})), ...list.filter(item => !rank(item))];
}
