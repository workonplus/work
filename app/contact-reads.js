// CC151-B: '누구와 언제 연락했나' 재료 한 곳. 조직 관리 목록 맨 아래 '연락 없는 조직'(org-quiet.js)과 조직 상세 [주요 인물](org-key-people.js)이
// 같은 통화·통화 고침·보낸 사람 이름·방 표를 저마다 처음부터 읽던 것을 한 번 읽어 나눠 쓴다. 이 탭 메모리만(기기 저장 없음), 몇 분 뒤 새로 읽는다.
// 읽기는 모두 로그인 토큰 REST(주인만, RLS 그대로). 실패한 답은 남기지 않는다 — 다음에 다시 묻는다.
import {readFeed, readCallEdits, readFeedRooms, scopeOf} from './feed-data.js';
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
export const dropContactReads = () => kept.clear();
// 업무 통화 최근 180일(손으로 고친 상대·제목 반영). 고침 표가 아직 없으면 고치지 않은 값 그대로.
export const contactCalls = rt => keep('calls', rt, async () => {
  const [rows, edits] = await Promise.all([readFeed('call', rt, kstDay(), {fields:CALL_FIELDS, days:CONTACT_DAYS, size:1000}), contactEdits(rt)]);
  return withEdits(rows, edits);
});
export const contactEdits = rt => keep('edits', rt, () => readCallEdits(rt).catch(error => { if (missingTable(error)) return null; throw error; }));
export const withEdits = (rows, edits) => (rows || []).map(r => edits?.get?.(r.id) ? applyCallEdit(r, edits.get(r.id)) : r);
// 보낸 사람(이름표) 줄. 표가 없으면 던진다.
export const contactSenders = rt => keep('senders', rt, () => readSenderPeople(rt));
// 방 표 Map(방 열쇠 → {room_label, chat_kind, …}). 표가 아직 없으면 빈 Map.
export const contactRooms = rt => keep('rooms', rt, () => readFeedRooms(rt).then(r => r.rooms, error => { if (missingTable(error)) return new Map(); throw error; }));
