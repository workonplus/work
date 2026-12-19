// 돌아보기 노트 행(app_notes kind note, 소유자 RLS) 찾기와 '돌아보기 › 연 › 월' 폴더. 만들기·저장은 review-report-data.js.
import {readNoteFolders, createNoteFolder} from './note-folders-data.js';
import {REVIEW_ROOT, reviewOf} from './my-review-model.mjs';

const ws = rt => { const id = rt.context.read()?.workspace?.id; if (!id) throw new Error('작업공간을 확인하지 못했어요.'); return id; };
const enc = encodeURIComponent;
const FIELDS = 'id,title,raw_text,doc,metadata,updated_at,occurred_at';

// 이 주·이 달의 돌아보기 노트(휴지통에 간 것은 서버가 숨김). 가장 최근에 고친 것 하나, 없으면 null. 달 노트는 첫 주와 시작일이 같아 종류(kind)도 함께 본다.
export async function findReviewNote(kind, from, rt = window.KPTURuntime) {
  const rows = await rt.api(`/rest/v1/app_notes?workspace_id=eq.${enc(ws(rt))}&kind=eq.note&metadata->review->>kind=eq.${kind}&metadata->review->>from=eq.${enc(from)}&select=${FIELDS}&order=updated_at.desc&limit=1`, {singleFlight:false});
  const note = Array.isArray(rows) ? rows[0] : null;
  return note && reviewOf(note)?.kind === kind ? note : null;
}

// '돌아보기' › 'YYYY년' › 'M월' 폴더(이름으로 찾고 없으면 만든다). 새 연·월 폴더는 최근 것이 위(순서 값 = 음수 연·월).
// 폴더 표를 못 읽으면 null(노트는 폴더 없이 만든다).
const byName = (list, parent, name) => list.filter(f => (f.parent_id || null) === parent && String(f.name || '').trim() === name)
  .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) || String(a.created_at || '').localeCompare(String(b.created_at || '')))[0] || null;
export async function ensureReviewFolder(week, rt = window.KPTURuntime) {
  const read = await readNoteFolders(rt);
  if (!read.ready) return null;
  const list = [...read.folders];
  const need = async (parent, name, order) => {
    const have = byName(list, parent, name);
    if (have) return have;
    const row = await createNoteFolder({name, parent_id:parent, sort_order:order}, rt);
    list.push(row);
    return row;
  };
  const tops = list.filter(f => !f.parent_id).map(f => Number(f.sort_order) || 0);
  const root = await need(null, REVIEW_ROOT, tops.length ? Math.max(...tops) + 1 : 0);
  const year = await need(root.id, week.yearFolder, -week.year);
  const month = await need(year.id, week.monthFolder, -week.month);
  return {id:month.id, name:week.monthFolder};
}
