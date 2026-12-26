// DAY-생활줄: 읽은 생활 기록 → 그날 줄 재료 [{kind, ref, sub, at, label, title}] (화면 없는 계산). 줄 모양·차례는 day-timeline-model.mjs timelineLines가 정한다.
//   made = [{note, kind:'wardrobe'|'plants'|'habits'}] 그날 만든 생활 노트, worn = 그날 입은 것으로 적힌 옷·코디 노트, logs = 식물 기록 줄(+title), habits = [{id, name, text}]
import {TIMELINE_TEMPLATES} from './note-timeline-model.mjs';
import {wornBy} from './wardrobe-outfit-model.mjs';

export const LIFE_LABEL = Object.freeze({wardrobe:'옷장', plants:'식물', habits:'습관'});
const list = v => (Array.isArray(v) ? v : []), text = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const first = note => text(note.title) || text(String(note.raw_text || '').split('\n').find(l => l.trim())) || '(제목 없음)';
const MARK = new Map(list(TIMELINE_TEMPLATES?.plant?.marks).map(m => [m.key, m.label]));
export function lifeLines(day, {made = [], worn = [], logs = [], habits = []} = {}) {
  const out = [], seen = new Set();
  for (const h of list(habits)) if (h?.name && h.text) out.push({kind:'habit', ref:h.id, sub:day, at:null, label:LIFE_LABEL.habits, title:`${text(h.name)} ${text(h.text)}`});
  // 코디로 적힌 옷(worn_by)은 그 코디 한 줄로 충분하다. 사람이 옷에 바로 적은 것만 옷 줄로.
  for (const n of list(worn)) { if (seen.has(n.id) || wornBy(n.metadata?.wardrobe, day).length) continue; seen.add(n.id); out.push({kind:'note', ref:n.id, sub:'worn', at:null, label:LIFE_LABEL.wardrobe, title:`입은 옷 · ${first(n)}`}); }
  for (const {note, kind} of list(made)) { if (!note || seen.has(note.id)) continue; seen.add(note.id); out.push({kind:'note', ref:note.id, sub:'life', at:note.occurred_at || null, label:LIFE_LABEL[kind] || '생활', title:first(note)}); }
  for (const r of list(logs)) {
    const what = [...list(r.marks).map(k => MARK.get(k) || '').filter(Boolean), text(r.memo), list(r.photo_files).length ? `사진 ${r.photo_files.length}장` : ''].filter(Boolean);
    out.push({kind:'plantlog', ref:r.note_id, sub:r.id, at:r.created_at && sameDay(r.created_at, day) ? r.created_at : null, label:LIFE_LABEL.plants, title:[first(r), ...what].join(' · ')});
  }
  return out;
}
const sameDay = (at, day) => { const ms = Date.parse(at); return Number.isFinite(ms) && new Date(ms + 9 * 3600000).toISOString().slice(0, 10) === day; };
