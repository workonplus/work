// 돌아보기 확정(요청 4878, 기준 docs/design/approved/review-keep.md)의 화면 없는 계산 한 곳: 확정 칸, 표지에 쓰는 것, 모음의 차례와 앞뒤.
// 저장 = 돌아보기 노트 행의 metadata.review_kept 한 칸 {at, head, sub, hero, themes}(새 표·새 칸 없음). at = 확정한 때, 나머지 = 모음 표지에 쓰는 것
// (모음이 본문을 받지 않고 이 칸만 읽게). metadata.review 안이 아니라 옆에 둔다: review는 저장할 때마다 새로 짜이지만 옆 칸은 어느 저장 길에서나 그대로 옮겨진다.
// 표지에 쓰는 것은 보고서를 저장할 때마다 다시 적는다(review-report-data.js saveReport 한 곳).
import {reviewPeriod} from './my-review-model.mjs';
import {applyEdits, cleanRef, cleanText, dayNo} from './review-report-model.mjs';
import {cleanPos} from './review-photo-pos.mjs';

export const KEPT = 'review_kept';
export const COVER_THEMES = 4, COVER_COLORS = 7;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const time = v => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : '');
function cleanCover(raw) {
  const h = plain(raw?.hero) && cleanRef(raw.hero.ref) && !raw.hero.ref.startsWith('ph:') && DAY.test(raw.hero.day || '') ? raw.hero : null, pos = h && cleanPos(h.pos); // 폰 사진첩 사진은 다른 기기에서 못 그린다
  return {head:cleanText('title', raw?.head ?? ''), sub:cleanText('sub', raw?.sub ?? ''), hero:h ? {ref:h.ref, day:h.day, ...(pos ? {pos} : {})} : null,
    themes:[...new Set((Array.isArray(raw?.themes) ? raw.themes : []).map(t => cleanText('t:title', t).replace(/\n/g, ' ')).filter(Boolean))].slice(0, COVER_THEMES)};
}
// 화면에 보일 보고서(고친 곳을 얹은 것) → 표지에 쓰는 것.
export const coverOf = shown => cleanCover({head:shown.head, sub:shown.sub, hero:shown.hero, themes:shown.themes.map(t => t.title)});
export function cleanKept(raw) { const at = plain(raw) ? time(raw.at) : ''; return at ? {at, ...cleanCover(raw)} : null; }
export const keptOf = note => cleanKept(note?.metadata?.[KEPT]);
export const keptNow = (report, period, at) => cleanKept({at, ...coverOf(applyEdits(report, period))});
// 보고서를 저장할 때 함께 적을 칸: 확정한 노트면 확정한 때는 그대로, 표지에 쓰는 것은 지금 보고서로. 아니면 없음.
export function keptWith(note, report, period) { const had = keptOf(note); return had && report ? {[KEPT]:keptNow(report, period, had.at)} : {}; }

// ---- 표지 글 ----
const NTH = ['', '첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째'];
export const issueName = p => (p.kind === 'month' ? `${p.month}월호` : `${p.month}월 ${NTH[p.nth]} 주`);
export const issueSpan = p => (p.kind === 'month' ? String(p.year) : p.range);
export const periodName = p => (p.kind === 'month' ? `${p.year}년 ${p.month}월` : p.name);
export const coverColor = p => (p.month * 3 + (p.nth || 0)) % COVER_COLORS;
// 제목을 짓지 않았으면 첫 테마 제목, 그것도 없으면 호 이름. 제목으로 쓴 것은 아래 줄에 다시 적지 않는다.
export function coverText(cover, p, {big = false} = {}) {
  const title = cover.head || cover.themes[0] || issueName(p);
  return {title, sub:cover.sub, lines:cover.themes.filter(t => t !== title).slice(0, big || p.kind === 'month' ? 3 : 2)};
}
export const keptLabel = (at, seoulDay) => { const d = seoulDay(at); return `확정함 · ${Number(d.slice(5, 7))}/${dayNo(d)}`; };

// ---- 모음 ----
// 받은 줄 {id, updated_at, kind, start, kept} → 모음의 것. 같은 기간이 둘이면(노트를 복사한 것) 돌아보기가 여는 것과 같은 나중 것 하나.
export function keepItems(rows) {
  const by = new Map();
  for (const row of [...(rows || [])].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))) {
    if (!['week', 'month'].includes(row?.kind) || !DAY.test(row.start || '')) continue;
    let period; try { period = reviewPeriod(row.kind, row.start); } catch { continue; }
    const key = `${row.kind}.${row.start}`;
    if (period.from === row.start && !by.has(key)) by.set(key, {key, id:row.id, kind:row.kind, from:row.start, period, kept:cleanKept(row.kept), place:{metadata:{folder_id:row.folder_id ?? null, folder:row.folder ?? null}}});
  }
  const rank = ({period:p}) => p.year * 10000 + p.month * 100 + (p.kind === 'month' ? 99 : p.nth); // 새것부터, 달은 그 달 주들보다 먼저
  return [...by.values()].sort((a, b) => rank(b) - rank(a));
}
// 잠긴 노트(SEC-기능PIN잠금)의 것: 표지의 글·사진 대신 '잠김'. 자리·기간은 그대로. shut(place) = 지금 가려야 하나(그릴 때마다 묻는다).
export const maskItems = (items, shut) => items && items.map(x => (shut(x.place) ? {...x, locked:true, kept:x.kept && {at:x.kept.at, head:'잠김', sub:'', hero:null, themes:[]}} : x));
export const keptItems = (items, filter = 'all') => items.filter(x => x.kept && (filter === 'all' || filter === x.kind));
export const waitingItems = (items, today) => items.filter(x => !x.kept && today > x.period.to);
// 해 → 달 묶음. [월]만 볼 때는 한 해가 한 묶음(month 0).
export function keepGroups(list, filter = 'all') {
  const out = [];
  for (const x of list) {
    const year = x.period.year, month = filter === 'month' ? 0 : x.period.month, last = out.at(-1);
    if (last?.year === year && last.month === month) last.items.push(x); else out.push({year, month, items:[x]});
  }
  return out;
}
// 앞뒤 확정본. dir 1 = 다음(더 나중), -1 = 지난.
export function keptBeside(list, kind, from, dir) { const i = list.findIndex(x => x.kind === kind && x.from === from); return i < 0 ? null : list[i - dir] || null; }
