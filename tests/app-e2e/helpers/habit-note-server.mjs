// 습관 근력 운동의 그날 내용 = 노트 한 장(app_notes, metadata.habit)을 흉내 내는 가짜 서버(시험 쪽 메모리). 가짜 이름·글만 쓴다.
// 실제 서버와 같은 규칙: 고치기는 판(updated_at)이 맞을 때만, 지우기는 휴지통(번호는 계속 쥐고 있음 → 같은 번호로 넣으면 409), 휴지통 줄은 읽히지 않음.
import { noteTrash } from './note-trash.mjs';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
export const habitDoc = text => ({ v: 'ed1', doc: { type: 'doc', content: String(text).split('\n').map(t => ({ type: 'paragraph', attrs: { style: 'body2' }, ...(t ? { content: [{ type: 'text', text: t }] } : {}) })) } });
export const habitNote = (id, track, day, text, extra = {}) => ({ id, workspace_id: 'w', kind: 'note', title: `가상 근력 ${+day.slice(5, 7)}.${+day.slice(8)}`, raw_text: text, doc: habitDoc(text), occurred_at: `${day}T03:00:00.000Z`,
  created_at: `${day}T03:00:00.000Z`, updated_at: `${day}T03:00:00.000Z`, archived_at: null, ai_export_allowed: true, attachments: [], tags: [], props: {}, parent_note_id: null, record_kind: null, record_ref: null, metadata: { habit: { track, day } }, ...extra });
export function habitNoteServer(page, rows = []) {
  const state = { rows: rows.map(r => ({ ...r })), calls: [], fail: false, wait: null, trash: null, uploads: 0 };
  let tick = Date.parse('2026-10-06T02:00:00.000Z');
  const now = () => new Date(tick += 1000).toISOString();
  state.edit = (id, text) => Object.assign(state.rows.find(r => r.id === id), { raw_text: text, doc: habitDoc(text), updated_at: now() }); // 다른 기기에서 고침
  state.install = async () => {
    state.trash = await noteTrash(page, SB);
    state.trash.onRestore = note => state.rows.push(Object.fromEntries(Object.entries(note).filter(([k]) => !['link_count', 'deleted_at'].includes(k))));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', async route => {
      const req = route.request(), u = new URL(req.url());
      if (req.method() === 'GET') return route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64') });
      const id = /name="note_id"\r\n\r\n([0-9a-f-]+)/.exec(req.postDataBuffer().toString('latin1'))?.[1], row = state.rows.find(r => r.id === id);
      if (!row) return route.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"no note"}' });
      if (state.uploadWait) await state.uploadWait;
      const file = `drv_${++state.uploads}`;
      Object.assign(row, { attachments: [...row.attachments, { drive_file_id: file, file_name: 'gym.png', mime_type: 'image/png', size: 10 }], updated_at: now() });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, note_id: row.id, attachments: row.attachments, added: [file] }) });
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async route => {
      const req = route.request(), q = new URL(req.url()).searchParams, m = req.method(), body = m === 'GET' ? null : req.postDataJSON?.() ?? null;
      const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
      const id = (q.get('id') || '').replace(/^eq\./, ''), known = state.rows.find(r => r.id === id) || state.trash.trash.find(r => r.id === id && r.metadata?.habit);
      if (m === 'GET') {
        if (q.get('metadata->habit') === 'not.is.null') { state.calls.push({ m: 'LIST' }); if (state.listFail) return ok({ message: 'fail' }, 500); return ok(state.rows); }
        if (id && known) return ok(state.rows.filter(r => r.id === id));
        if (id && state.calls.some(c => c.m === 'POST' && c.id === id)) return ok(state.rows.filter(r => r.id === id));
        return route.fallback();
      }
      if (m === 'POST' ? !body?.metadata?.habit : !known) return route.fallback();
      state.calls.push({ m, id: id || body?.id, text: body?.raw_text });
      if (state.wait) await state.wait;
      if (state.fail) return ok({ message: 'synthetic failure' }, 500);
      if (m === 'POST') {
        if (state.rows.some(r => r.id === body.id) || state.trash.trash.some(r => r.id === body.id)) return ok({ code: '23505', message: 'duplicate key value' }, 409);
        const row = { ...habitNote(body.id, body.metadata.habit.track, body.metadata.habit.day, ''), ...body, updated_at: now() };
        state.rows.push(row); return ok([row], 201);
      }
      const row = state.rows.find(r => r.id === id);
      if (m === 'DELETE') { if (!row) return ok([]); state.rows = state.rows.filter(r => r !== row); state.trash.take(row); return ok([]); }
      if (!row || (q.get('updated_at') && q.get('updated_at') !== `eq.${row.updated_at}`)) return ok([]);
      Object.assign(row, body, { updated_at: now() }); return ok([row]);
    });
  };
  return state;
}
