// CC151-B: '연락 없는 조직'을 이름표·통화·원문을 모두 받아 세던 예전 셈 그대로(견줄 기준). 필요한 것만 읽는 새 길(app/org-quiet.js)과 답이 같아야 한다.
import * as Q from '../../../app/org-quiet-model.mjs';
import {applyCallEdit, telegramLines, addDays} from '../../../app/feed-model.mjs';
import {selectMyOrganizations} from '../../../app/my-organizations.js';
export function quietWhole(t, weeks, today) {
  const from = addDays(today, -Q.LOOKBACK_DAYS), cutoff = addDays(today, -(weeks * 7 - 1));
  const orgs = selectMyOrganizations(t.app_suborganizations, t.app_suborganization_assignees).organizations, mine = new Set(orgs.map(o => o.id));
  const people = t.app_org_key_people.filter(p => mine.has(p.organization_id)), edits = new Map(t.app_call_edits.map(e => [e.call_id, e.vals]));
  const calls = t.app_feed_items.filter(r => r.source === 'call' && r.day >= from).map(r => edits.has(r.id) ? applyCallEdit(r, edits.get(r.id)) : r);
  const direct = Q.directRooms(t.app_feed_rooms), callDays = Q.lastCallDays(calls, people), talks = Q.talkDays({senders: t.app_tg_senders, links: t.app_tg_day_senders}, people, from, direct), orgsOf = Q.orgsOfPeople(people);
  const best = new Map(callDays), tgDays = new Map(), unsure = new Set(), items = new Map();
  for (const r of t.app_feed_items) if (r.source === 'telegram' && !r.hidden_at) { const k = `${r.room_key}\u0000${r.day}`; items.set(k, [...(items.get(k) || []), ...telegramLines(r.raw_text)]); }
  const queue = [...talks.entries()].map(([key, labels]) => ({key, ...Q.splitKey(key), orgs: new Set([...labels.values()].flatMap(w => w.people).flatMap(p => orgsOf.get(p) || []))})).sort((a, b) => b.day.localeCompare(a.day) || a.key.localeCompare(b.key));
  const needed = c => [...c.orgs].some(o => !best.has(o) || best.get(o) < c.day);
  let checked = 0;
  for (let i = 0; i < queue.length;) {
    const batch = []; while (i < queue.length && batch.length < 12) { const c = queue[i++]; if (needed(c)) batch.push(c); }
    if (!batch.length) break;
    if (checked + batch.length > 80) { for (const c of [...batch, ...queue.slice(i)].filter(needed)) { if (c.day >= cutoff) return null; for (const o of c.orgs) if (!best.has(o) || best.get(o) < c.day) unsure.add(o); } break; }
    checked += batch.length;
    for (const c of batch) for (const pid of Q.contactedBy(items.get(c.key) || [], l => talks.get(c.key).get(l) || null, direct.has(c.room_key))) for (const o of orgsOf.get(pid) || []) { if (!best.has(o) || best.get(o) < c.day) best.set(o, c.day); if (!tgDays.has(o) || tgDays.get(o) < c.day) tgDays.set(o, c.day); }
  }
  return Q.quietList({orgs, people, last: Q.mergeLast(callDays, tgDays), unsure, today, weeks});
}
