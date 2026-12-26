// NFT1(요청 4855번 2): 노트가 많은 사람의 노트 화면 흉내 서버. 노트·폴더 읽기는 PostgREST처럼 select·kind·id·limit·offset을 지킨다(글을 안 물으면 글을 주지 않음).
// wait: 응답마다 기다림(ms). hold(요청) → Promise면 그 요청만 붙들어 둔다. 글·이름은 모두 지어낸 것.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const hex = n => String(n).padStart(12, '0');
export const FID = n => `fa000000-0000-4000-8000-${hex(n)}`;
export const NID = n => `fb000000-0000-4000-8000-${hex(n)}`;
const WORDS = ['바다', '산책', '나무', '별빛', '소금', '자전거', '호수', '연필', '종이', '지도'];
const day = i => new Date(Date.UTC(2026, 9, 5) - i * 3600_000).toISOString().replace('Z', '+00:00');

export function manyNotes({notes = 1500, folders = 100, tops = 20, lines = 40, aiEvery = 9, bareEvery = 23} = {}) {
  const folderRows = Array.from({length: folders}, (_, i) => ({id: FID(i), workspace_id: 'w', parent_id: i < tops ? null : FID((i - tops) % tops), name: `가상 폴더 ${i + 1}`, sort_order: (i + 1) * 1024, created_at: '2026-01-01T00:00:00+00:00',
    record_role: null, record_ref: null, color: null, note_sort: null, props_def: null, table_view: null}));
  const noteRows = Array.from({length: notes}, (_, i) => {
    const first = `가상 노트 ${i + 1} ${WORDS[i % 10]}`, text = [first, ...Array.from({length: lines}, (_, k) => `${k + 1}번째 줄 ${WORDS[(i + k) % 10]} 이야기를 적는다. `.repeat(2).trim())];
    if (i === notes - 7) text.push('깊이묻은낱말');
    const ai = i % aiEvery === 1, bare = i % bareEvery === 3;
    return {id: NID(i), workspace_id: 'w', kind: 'note', title: bare ? '' : first, raw_text: text.join('\n'), occurred_at: day(i), created_at: day(i), updated_at: day(i), archived_at: null, ai_export_allowed: true, attachments: [],
      metadata: {...(i % 11 ? {folder_id: FID(i % folders)} : {}), ...(ai ? {ai_title: `요약 제목 ${i + 1}`} : {})}, tags: i % 5 ? [] : ['가상'], props: {}, parent_note_id: i % 40 === 39 ? NID(i - 1) : null, record_kind: null, record_ref: null,
      doc: {v: 'ed1', doc: {type: 'doc', content: text.map(t => ({type: 'paragraph', content: [{type: 'text', text: t}]}))}}};
  });
  return {noteRows, folderRows};
}

// 이슈 4876번: 제목이 글에서 나오는 노트만 묻는 조건(or=(and(title…,metadata->>ai_title…)…)). 다른 or는 그대로 둔다.
const titleless = (n, or) => !or?.includes('metadata->>ai_title') || !!n.title === !!n.metadata?.ai_title;

export async function routeManyNotes(page, {wait = 0, hold = null, data = manyNotes()} = {}) {
  const state = {...data, wait, hold, reads: [], saves: [], fail: null, at: 0};
  const later = async req => { if (state.wait) await new Promise(r => setTimeout(r, state.wait)); await state.hold?.(req); };
  const pickCols = (row, select) => { if (!select || select === '*') return structuredClone(row); const out = {}; for (const c of select.split(',')) if (c in row) out[c] = row[c]; return structuredClone(out); };
  const idsOf = q => { const v = q.get('id'); return !v ? null : v.startsWith('in.') ? new Set(v.slice(4, -1).split(',')) : new Set([v.replace(/^eq\./, '')]); };
  // 다른 요청도 똑같이 늦게(답은 앞서 건 흉내 서버가 한다)
  await page.route(u => u.origin === SB && (u.pathname.startsWith('/rest/') || u.pathname.startsWith('/functions/')), async r => { await later({path: new URL(r.request().url()).pathname, select: '', ids: null}).catch(() => {}); return r.fallback(); });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', async r => {
    if (r.request().method() !== 'GET') return r.fulfill({status: 500, json: {}});
    await later({path: 'folders', select: '', ids: null}); return r.fulfill({json: state.folderRows});
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_record_links' && u.searchParams.has('note_id'), async r => { await later({path: 'links', select: '', ids: null}); return r.fulfill({json: []}); });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams, ids = idsOf(q), select = q.get('select') || '', method = req.method();
    const rows = () => state.noteRows.filter(n => (!q.get('kind') || q.get('kind') === 'eq.' + n.kind) && (!ids || ids.has(n.id)) && titleless(n, q.get('or')) && (!q.get('updated_at') || Date.parse(q.get('updated_at').slice(3)) === Date.parse(n.updated_at)));
    if (q.get('metadata') || q.get('kind') === 'eq.diary' || [...q.keys()].some(k => k.startsWith('metadata->'))&&method==='GET') return r.fulfill({json: []});
    if (method === 'PATCH') {
      const body = req.postDataJSON(), hit = rows()[0]; state.saves.push({id: [...(ids || [])][0], body});
      if (!hit) return r.fulfill({json: []});
      Object.assign(hit, body); return r.fulfill({json: [pickCols(hit, select)]});
    }
    if (method !== 'GET') return r.fulfill({status: 500, json: {}});
    const from = Number(q.get('offset') || 0), size = Math.min(1000, Number(q.get('limit') || 1000)), what = {path: q.get('kind') === 'eq.note' ? 'notes' : 'updates', select, ids, from};
    if (q.get('or')?.includes('metadata->>ai_title')) { what.titles = true; what.ids = new Set(rows().slice(from, from + size).map(n => n.id)); } // 조건으로 물은 글 읽기도 받은 노트를 센다
    state.reads.push(what);
    await later(what);
    if (state.fail?.(what)) return r.fulfill({status: 500, json: {message: '가상 실패'}});
    return r.fulfill({json: rows().slice(from, from + size).map(n => pickCols(n, select))});
  });
  return state;
}
