// NTK1(요청 4081번, docs/design/report-kind-group.md 2·4절): 사업 보고 종류 읽기·바꾸기. 기존 owner-RLS REST 길(rt.api)만 쓴다(새 권한 없음).
// 종류는 DB가 저장할 때 저절로 정한다(migration 20261211070000). 화면이 쓰는 것은 사람이 [종류 바꾸기]로 고른 값(report_group_by = 'user')과
// [자동으로 되돌리기](둘 다 null — DB가 규칙으로 다시 정함)뿐이다. 기기 저장 없음.
import { isReportGroup } from './report-group-model.mjs';
import {aiOn} from './ai-on.mjs';
import {readStamps} from './list-sync.mjs';

const ws = rt => { const id = rt.context.read()?.workspace?.id; if (!id) throw new Error('작업공간을 확인하지 못했어요.'); return encodeURIComponent(id); };
const FIELDS = 'id,meeting_at,report_group,report_group_by,report_group_why,report_group_also';
const PAGE = 1000;
// 노트 화면을 열 때마다 표를 통째로 다시 받지 않는다(요청 #4954, docs/design/list-sync.md): 보고 목록의 '판'만 묻고, 같으면 가진 것을 쓴다.
// 판을 먼저 묻고 줄을 나중에 받는다 — 그 사이 바뀌었으면 옛 판이 남아 다음에 다시 받는다. 탭 메모리만 쓰고, 사람·작업공간이 바뀌면 버린다. 판을 모르는 서버면 예전처럼 매번 받는다.
let held = null; // {owner, stamp, rows: Map}
const ownerOf = rt => { const c = rt.context.read(); return `${c?.user?.id || ''}:${c?.workspace?.id || ''}`; };
// 칸이 아직 없으면(DB 적용 전, 400·42703) 빈 표 — 노트 목록은 지금처럼 묶음 없이 보인다. 그 밖의 실패도 목록을 막지 않는다.
export async function readReportGroups(rt = window.KPTURuntime) {
  const out = new Map(); let whole = false; // 끝까지 다 받았을 때만 들고 있는다
  try {
    const owner = ownerOf(rt), stamp = (await readStamps(['meetings'], {rt}).catch(() => null))?.meetings || '';
    if (stamp && held?.owner === owner && held.stamp === stamp) return {ready: true, meetings: new Map(held.rows)};
    for (let from = 0; from < 20 * PAGE; from += PAGE) {
      const rows = await rt.api(`/rest/v1/app_meetings?workspace_id=eq.${ws(rt)}&deleted_at=is.null&select=${FIELDS}&order=id.asc&offset=${from}&limit=${PAGE}`);
      if (!Array.isArray(rows)) break;
      for (const r of rows) if (r?.id) out.set(String(r.id).toLowerCase(), r);
      if (rows.length < PAGE) { whole = true; break; }
    }
    held = whole && stamp && ownerOf(rt) === owner ? {owner, stamp, rows: new Map(out)} : null;
    return {ready: true, meetings: out};
  } catch {
    return {ready: false, meetings: out};
  }
}

// 보고 여러 개(묶음 노트면 그 회차 모두)의 종류를 사람 값으로. group = null이면 [자동으로 되돌리기].
export async function setReportGroup(ids, group, rt = window.KPTURuntime) {
  const list = [...new Set((Array.isArray(ids) ? ids : [ids]).map(id => String(id || '').toLowerCase()).filter(id => /^[0-9a-f-]{36}$/.test(id)))];
  if (!list.length || list.length > 500) throw new Error('보고를 확인하지 못했어요.');
  if (group !== null && !isReportGroup(group)) throw new Error('종류를 확인하지 못했어요.');
  const body = group === null ? {report_group: null, report_group_by: null} : {report_group: group, report_group_by: 'user'};
  const rows = await rt.api(`/rest/v1/app_meetings?workspace_id=eq.${ws(rt)}&id=in.(${list.join(',')})&select=${FIELDS}`, {method: 'PATCH', prefer: 'return=representation', body, singleFlight: false});
  if (!Array.isArray(rows) || rows.length !== list.length) throw new Error('종류를 저장하지 못했어요.');
  return rows;
}

// 규칙(DB 트리거)으로 못 정한 보고(report_group_by 비어 있음)가 있으면 서버 AI(ai-assist kind=report_group)에 한 번 맡긴다(버튼 없음, 기다리지 않음).
// 이번 접속에서 한 번만. 화면은 kind만 보낸다 — 고를 보고·글은 서버가 내 로그인으로 읽고, 고른 값은 다음에 노트를 열 때 보인다(지금 화면을 덮어 그리지 않음).
// 실패(AI 꺼짐·한도)는 조용히 넘긴다: 그 보고는 기타 묶음에 그대로 있고 ⋯ [종류 바꾸기…]로 고를 수 있다.
let asked = false;
export function askReportGroupAi(meetings, rt = window.KPTURuntime) {
  // 종류 칸을 실제로 받은 보고 중 아직 못 정한 것(report_group_by가 null로 온 것)이 있을 때만. 칸이 없는 답(적용 전·다른 모양)으로는 부르지 않는다.
  if (asked || !aiOn(rt) || !(meetings instanceof Map) || ![...meetings.values()].some(m => m && Object.hasOwn(m, 'report_group_by') && m.report_group_by === null)) return false;
  asked = true;
  void Promise.resolve().then(() => rt.api('/functions/v1/ai-assist', {method: 'POST', body: {kind: 'report_group'}, singleFlight: false})).catch(() => {});
  return true;
}
