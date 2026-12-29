// CC151-B: 조직 화면을 '운영만큼 무겁게' 여는 가짜 자료. 모두 지어낸 이름·글이다.
// 텔레그램 이름표 6,480줄·소식 4,320줄·통화 900건·주요 인물 20명 — 전부 읽으면 요청이 백 번쯤 나가는 양이다. 오늘(한국 날짜)을 받아 만든다.
const DAY = 86400000;
const pad = (n, w = 3) => String(n).padStart(w, '0');
const uid = (kind, n) => `${kind}0000000-0000-4000-8000-${pad(n, 12)}`;
const range = (n, make) => Array.from({length: n}, (_, i) => make(i));
export const ORG_READS = {orgs: 24, rooms: 36, days: 120, people: 20, calls: 900, personal: 300, senders: 90};
export const person = i => `합성인물 ${pad(i)}`;
export const room = i => `room-${pad(i, 2)}`;
export function orgReadTables({ws, user, today}) {
  const w = {workspace_id: ws}, C = ORG_READS, base = Date.parse(today + 'T00:00:00Z');
  const back = n => new Date(base - n * DAY).toISOString().slice(0, 10);
  const at = (n, h = 3) => new Date(base - n * DAY + h * 3600000).toISOString();
  const orgs = range(C.orgs, i => ({...w, id: uid('a', i), name: `가상지부 ${pad(i, 2)}`, active: true, aliases: [], description: '', organization_type: '지부', representative_name: null, contact: null, member_count: 100 + i, recent_month_summary: null, year_summary: null, default_assignee_name: null, created_by: user, sort_order: i, created_at: at(200), updated_at: at(3)}));
  // 주요 인물: 앞 열 조직에 두 명씩. 보낸 사람 1~20번이 그 사람이다(이름표). 0번은 '나'.
  const people = range(C.people, i => ({...w, id: uid('1', i), organization_id: orgs[i >> 1].id, name: person(i + 1), match_names: [person(i + 1), `별칭 ${pad(i + 1)}`], sort_order: i % 2, created_at: at(100)}));
  const senders = range(C.senders, i => ({...w, id: uid('5', i), name: i % 7 === 3 ? person(i) : null, auto_name: i % 11 === 5 ? `별칭 ${pad(i)}` : i ? person(i) : '나 자신', is_self: i === 0, sender_key: i % 3 ? `k${i}` : null}));
  const links = [], items = [];
  // 방마다 날마다 한 소식. A = 그 방의 단골(방 번호로 정함), B = 두 날에 한 번 '나'.
  for (let d = 0; d < C.days; d++) for (let r = 0; r < C.rooms; r++) {
    const n = d * C.rooms + r, day = back(d), who = 1 + (r * 5 + (d % 9 === 0 ? d : 0)) % (C.senders - 1);
    links.push({...w, room_key: room(r), day, label: 'A', sender_id: senders[who].id});
    if (n % 2) links.push({...w, room_key: room(r), day, label: 'B', sender_id: senders[0].id});
    const named = n % 97 === 0 ? person(1 + n % 20) : n % 131 === 0 ? person(2 + n % 18).replace(' ', '') : '';
    items.push({...w, id: uid('4', n), source: 'telegram', day, occurred_at: at(d, 1 + r % 9), room_key: room(r), room_label: `가상 방 ${pad(r, 2)}`, title: named ? `${named} 이야기 ${n}` : `가상 소식 ${n}`, summary: `지어낸 요약 ${n}`, points: [], counterpart: null, counterpart_basis: null, speaker_split: false, raw_count: 2, organization_id: null, project_id: null, drive_url: null, pinned_at: null, hidden_at: n % 211 === 5 ? at(0) : null, created_at: at(d), updated_at: at(d),
      raw_text: d % 4 ? '09:00 B: 확인했습니다\n09:10 A: 네 알겠습니다' : '09:00 B: 언제 할까요?\n09:10 A: 다음 주에 합시다'});
  }
  const call = (i, source) => ({...w, id: uid(source === 'call' ? '2' : '3', i), source, day: back(Math.floor(i / 5)), occurred_at: at(Math.floor(i / 5), i % 9), room_key: null, room_label: null, title: `가상 통화 ${i}`, summary: `지어낸 통화 요약 ${i}`, points: ['가'], counterpart: i % 23 === 7 ? person(1 + i % 20) : `다른 사람 ${i % 40}`, counterpart_basis: null, speaker_split: false, raw_count: 1, organization_id: null, project_id: null, drive_url: null, pinned_at: null, hidden_at: null, moved_at: null, created_at: at(1), updated_at: at(1)});
  const calls = range(C.calls, i => call(i, 'call'));
  const update = i => ({...w, id: uid('9', i), organization_id: orgs[i % 20].id, occurred_at: at(i % 200, 3), end_day: null, raw_text: `가상 기록 ${i}`, detail_text: null, doc: null, source_kind: null, source_id: null, created_at: at(i % 200), updated_at: at(i % 200), created_by: user, day_none: false, one_line: null});
  const stages = ['평시', '교섭', '투쟁'].map((name, i) => ({...w, id: uid('7', i), name, sort_order: i, is_struggle: i === 2, is_ending: false, is_default: i === 0, created_at: at(200)}));
  const note = i => ({...w, id: uid('c', i), kind: 'basket', title: null, raw_text: `연결한 글 ${i}`, occurred_at: at(i, 2), updated_at: at(i), metadata: {}, attachments: []});
  return {
    app_suborganizations: orgs,
    app_suborganization_assignees: orgs.slice(0, 18).map(o => ({organization_id: o.id, user_id: user, assigned_by: user, created_at: at(100)})),
    app_suborganization_updates: range(1200, update),
    app_suborganization_status_items: range(20, i => ({...w, id: uid('d', 900 + i), organization_id: orgs[i % 10].id, kind: 'issue', title: `가상 상태 ${i}`, body: '', status: 'open', due_date: null, created_at: at(i), updated_at: at(i)})),
    app_suborganization_timeline: range(20, i => ({...w, id: uid('e', 900 + i), organization_id: orgs[i % 10].id, event_year: 2020 + i % 6, event_date: null, category: '교섭', title: `가상 연혁 ${i}`, summary: '', occurrence_count: 1, sort_order: i})),
    app_org_affiliation_tags: [{...w, id: uid('b', 1), name: '가상본부', kind: '상급', created_by: user, active: true}],
    app_suborganization_affiliations: orgs.map(o => ({...w, organization_id: o.id, tag_id: uid('b', 1), created_at: at(50)})),
    app_dispute_stages: stages,
    app_suborganization_dispute_stages: range(30, i => ({...w, id: uid('8', i), organization_id: orgs[i % 15].id, stage_id: stages[i % 3].id, stage_name: stages[i % 3].name, stage_date: back(i * 3), created_at: at(i * 3), end_date: null})),
    app_suborganization_weekly_reports: [],
    app_record_links: range(60, i => ({...w, id: uid('6', i), note_id: uid('c', i), organization_id: orgs[i % 12].id, project_id: null, bundle_id: null, task_id: null, source_meeting_id: null, status: 'confirmed', summary: `연결 요약 ${i}`, origin: null, created_at: at(i), note: note(i)})),
    app_documents: range(40, i => ({...w, id: uid('d', i), organization_id: orgs[i % 10].id, project_id: null, meeting_id: null, title: `가상 자료 ${i}`, file_name: `가상 자료 ${i}.pdf`, mime_type: 'application/pdf', file_id: `f${i}`, category: null, document_date: null, drive_url: null, created_at: at(i)})),
    app_org_key_people: people,
    app_org_key_people_briefs: orgs.slice(0, 10).map(o => ({...w, organization_id: o.id, day: today, brief: '지어낸 요즘 한 문장', detail: null, people_ids: people.filter(p => p.organization_id === o.id).map(p => p.id), updated_at: at(0), now_text: null, now_parts: null, now_evidence: null, now_key: null, now_at: null, now_day: null, now_count: 0, now_edited: null, now_edited_at: null, now_edited_seen: null})),
    app_ledger_organizations: orgs.slice(0, 10).map((o, i) => ({...w, id: uid('f', i), suborganization_id: o.id, status: 'active'})),
    app_ledger_links: range(30, i => ({...w, record_id: uid('b', 900 + i), target_organization_id: uid('f', i % 10)})),
    app_ledger_records: range(30, i => ({...w, id: uid('b', 900 + i), ledger_id: `L${i}`, kind: 'commitment', commitment_status: 'waiting', validity: 'current', title: `가상 약속 ${i}`, summary: '', counterparty: null, follow_up_on: back(-20 - i), updated_at: at(i)})),
    app_meetings: range(120, i => ({...w, id: uid('e', i), title: `가상 회의 ${i}`, series_name: null, round_no: i, meeting_at: at(i * 2, 5), notes: i % 9 ? '지어낸 회의 글' : `${person(1 + i % 20)} 참석`, activity_kind: 'meeting', deleted_at: null, created_by: user, created_at: at(i), updated_at: at(i)})),
    app_todo_candidates: range(30, i => ({...w, id: uid('7', 900 + i), status: 'open', source_kind: i % 2 ? 'telegram' : 'call', source_id: uid('4', i), summary: i % 5 ? `가상 할 일 ${i}` : `${person(1 + i % 20)}에게 답하기`, evidence: '지어낸 근거', due: null, created_at: at(i), ask_me: false})),
    app_feed_items: [...calls, ...items],
    app_call_personal: range(C.personal, i => ({...call(i, 'personal'), kind: i % 6 ? 'personal' : 'unsure'})),
    app_call_edits: range(160, i => ({...w, call_id: calls[i * 5].id, vals: i % 8 ? {title: `고친 제목 ${i}`} : {counterpart: person(1 + i % 20)}})),
    app_feed_rooms: range(C.rooms, i => ({...w, room_key: room(i), room_label: `가상 방 ${pad(i, 2)}`, folder_id: null, archived_at: null, pinned_at: null, chat_kind: i % 6 === 1 ? 'user' : 'group', news_at: null})),
    app_tg_senders: senders,
    app_tg_day_senders: links,
  };
}
