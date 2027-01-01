// 홈 '다시 볼 밑줄'(home-resurface.js)의 후보 읽기와 잠금 판정. 첫 화면 무게에 더하지 않게 그 칸이 늦게 부른다(import()).
// 후보 = 내 밑줄(형광 포함)과 메모에서 지운 원문·가족 노트를 뺀 것. 잠긴 것은 빼지 않고 준다 — 잠금은 도중에 걸리고 풀리므로 그릴 때마다 shut으로 묻는다.
import {loadHighlights, rowMemoText} from './text-highlights.js';
import {loadMemos, memoState, memosNow} from './memo-store.js';
import {existingTargets} from './memo-data.js';
import {MEMO_OPEN, isMemoTarget, memoFeature} from './memo-model.mjs';
import {shortDay, rowColorClass, isUnderline} from './text-highlights-model.mjs';
import {memoColorClass} from './memo-lines.js';
import {itemKey, oneLine} from './resurface-model.mjs';
import {ready, settings} from './feature-lock.js';
import {sourceLocked} from './source-lock.js';
import {askMirrors, mirrorHidden, MIRRORED} from './mirror-lock.js';

const HL_TYPES = new Set(['reading', 'news', 'outside', 'telegram', 'note', 'study']); // 원문 그 자리로 갈 수 있는 밑줄 종류(옛 브리핑 밑줄은 뺀다)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enc = encodeURIComponent;

export const lockKnown = () => !!settings();
export const askLock = ready;
// 지금 가려야 하는 줄인가. 잠금 설정을 모르면(읽는 중·못 읽음) 잠글 수 있는 원문(노트 · 잠그는 기능 · 노트로 비춘 기록)은 가린다.
export const shut = c => (lockKnown() ? sourceLocked(c.type, c.note) || mirrorHidden(c.type, c.id)
  : c.type === 'note' || !!memoFeature({target_type: c.type}) || MIRRORED.includes(c.type));

// 노트 원문: 있고(휴지통은 숨김 정책으로 읽히지 않음) 가족 노트가 아닌 것만. 못 읽으면 노트 줄은 모두 뺀다(가족 기록이 홈에 뜨지 않게).
// 답: 노트 id → 잠금 판정에 쓸 폴더 두 칸({metadata}).
async function plainNotes(ids, rt) {
  const ws = rt?.context?.read?.()?.workspace?.id, ok = new Map();
  if (!ws || !ids.length) return ok;
  try {
    for (let i = 0; i < ids.length; i += 100) {
      const part = ids.slice(i, i + 100).map(enc).join(',');
      const rows = await rt.api(`/rest/v1/app_notes?workspace_id=eq.${enc(ws)}&kind=eq.note&id=in.(${part})&select=id,ai_export_allowed,family_list:metadata->family_list,family_past:metadata->family_past,folder_id:metadata->folder_id,folder:metadata->folder`, {singleFlight: false});
      for (const r of Array.isArray(rows) ? rows : []) if (r?.id && r.ai_export_allowed !== false && r.family_list !== true && r.family_past !== true) ok.set(r.id, {metadata: {folder_id: r.folder_id, folder: r.folder}});
    }
  } catch { return new Map(); }
  return ok;
}

// 후보 모두. stale()이 참이면(그사이 사람·작업공간이 바뀜) null. 잠금 설정을 안 뒤에 답한다 — 화면은 한 번에 그린다.
export async function readCands(rt, stale = () => false) {
  const [hls] = await Promise.all([loadHighlights(), loadMemos(), ready()]);
  if (stale()) return null;
  const items = [];
  for (const h of hls || []) {
    if (!h?.id || !HL_TYPES.has(h.source_type) || !h.source_id) continue;
    const text = oneLine(h.quote);
    if (!text) continue;
    items.push({key: itemKey('h', h.id), source: `${h.source_type}:${h.source_id}`, type: h.source_type, id: h.source_id, text, memo: oneLine(rowMemoText(h)),
      title: oneLine(h.source_title), day: shortDay(h.source_date || h.created_at), color: rowColorClass(h), under: isUnderline(h), hl: h});
  }
  for (const m of memoState().ready ? memosNow() : []) {
    if (!m?.id || !MEMO_OPEN[m.target_type] || !isMemoTarget(m.target_type, m.target_id)) continue;
    const text = oneLine(m.quote || m.body);
    if (!text) continue;
    items.push({key: itemKey('m', m.id), source: `${m.target_type}:${m.target_id}`, type: m.target_type, id: m.target_id, text, memo: m.quote ? oneLine(m.body) : '',
      title: oneLine(m.target_title), day: shortDay(m.created_at), color: memoColorClass(m, hls), memoRow: m});
  }
  // 지운 원문·가족 노트 빼기(원문 종류마다 id만 읽는다 — 내 작업공간·소유자 RLS 그대로). null = 모름(원문 화면이 J3로 처리).
  const byType = new Map();
  for (const it of items) { if (!byType.has(it.type)) byType.set(it.type, new Set()); byType.get(it.type).add(it.id); }
  const live = new Map();
  await Promise.all([askMirrors(items.map(it => ({type: it.type, ref: it.id})), rt), ...[...byType].map(async ([type, ids]) => {
    live.set(type, type === 'note' ? await plainNotes([...ids].filter(id => UUID.test(id)), rt) : MEMO_OPEN[type]?.check ? await existingTargets(type, [...ids], rt) : null);
  })]);
  return items.filter(it => { const got = live.get(it.type); return got ? got.has(it.id) : it.type !== 'note'; })
    .map(it => (it.type === 'note' ? {...it, note: live.get('note').get(it.id)} : it));
}
