// CC151-B: '누구와 언제 연락했나' 재료 한 곳. 조직 상세 [주요 인물](org-key-people.js)이 조직마다 같은 통화·통화 고침·보낸 사람 이름을
// 처음부터 읽지 않게 한 번 읽어 나눠 쓴다. 이 탭 메모리만(기기 저장 없음), 몇 분 뒤 새로 읽는다.
// 읽기는 모두 로그인 토큰 REST(주인만, RLS 그대로). 실패한 답은 남기지 않는다 — 다음에 다시 묻는다.
import {readFeed, readCallEdits, scopeOf, workspaceOf} from './feed-data.js';
import {applyCallEdit, kstDay, missingTable} from './feed-model.mjs';
import {readSenderPeople} from './tg-sender-data.js';

export const CONTACT_DAYS = 180, KEEP_MS = 3 * 60 * 1000;
const CALL_FIELDS = 'id,workspace_id,source,day,occurred_at,title,summary,counterpart,organization_id,hidden_at';
const kept = new Map(); // 이름 → {scope, at, promise}
export function keep(name, rt, read) {
  const scope = scopeOf(rt), had = kept.get(name);
  if (had && had.scope === scope && Date.now() - had.at < KEEP_MS) return had.promise;
  const row = {scope, at:Date.now(), promise:null};
  row.promise = Promise.resolve().then(read).catch(error => { if (kept.get(name) === row) kept.delete(name); throw error; });
  kept.set(name, row);
  return row.promise;
}
// 업무 통화 최근 180일(손으로 고친 상대·제목 반영). 고침 표가 아직 없으면 고치지 않은 값 그대로.
export const contactCalls = rt => keep('calls', rt, async () => {
  const [rows, edits] = await Promise.all([readFeed('call', rt, kstDay(), {fields:CALL_FIELDS, days:CONTACT_DAYS, size:1000}), contactEdits(rt)]);
  return withEdits(rows, edits);
});
export const contactEdits = rt => keep('edits', rt, () => readCallEdits(rt).catch(error => { if (missingTable(error)) return null; throw error; }));
export const withEdits = (rows, edits) => (rows || []).map(r => edits?.get?.(r.id) ? applyCallEdit(r, edits.get(r.id)) : r);
// 보낸 사람(이름표) 줄. 표가 없으면 던진다.
export const contactSenders = rt => keep('senders', rt, () => readSenderPeople(rt));
// 쌓인 텔레그램 기록의 마지막 날(없으면 ''). 업무 방 정리를 끈 뒤로 이름표(방·날)는 계속 쌓이고 기록은 늘지 않으므로, 이날 뒤의 방·날은 찾지 않는다.
export const contactTelegramLast = rt => keep('tgLast', rt, async () => {
  const ws = workspaceOf(rt), rows = await rt.api(`/rest/v1/app_feed_items?workspace_id=eq.${encodeURIComponent(ws)}&source=eq.telegram&hidden_at=is.null&select=day&order=day.desc&limit=1`, {singleFlight:false});
  return Array.isArray(rows) && rows[0]?.day ? String(rows[0].day) : '';
});
