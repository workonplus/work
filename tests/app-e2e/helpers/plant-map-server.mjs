// 식물 › 장소 그림(요청 #4187)이 쓰는 서버 길: 노트 보드 표 둘(app_note_boards·app_note_board_texts)을 흉내 낸다(시험 메모리, 가짜 자료만).
// 바탕 칸 검사는 운영 DB와 같은 범위(폭 60~600 · 높이 30~1200 · 글 300자)만 받는다. fail('texts:POST') = 그 요청 한 번 거절.
import { plantsServer, plants, garden, PDEF, PL, HOME, OFFICE, GOOD, BAD } from './plants-server.mjs';
import { folder, note, U } from './wardrobe-server.mjs';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
export const BOARD_HOME = 'b1smdzscwdd', BOARD_OFFICE = 'b1smdzscwde';
export const shape = (id, board, extra = {}) => ({ id, board_id: board, body: '', x: 100, y: 100, kind: 'shape', color: 8, shape: 'rect', font: 2, w: 300, h: 200, z: 0, stroke: null, stroke_w: null, dash: false, alpha: null, bold: false, align: null, ink: null, ...extra });
export const pinned = (row, board, x, y) => ({ ...row, metadata: { ...row.metadata, boards: { ...(row.metadata.boards || {}), [board]: { x, y, r: 0, z: 0 } } } });

export function plantMapServer(page, { boards = [], shapes = [], ...rest } = {}) {
  const base = plantsServer(page, rest);
  const m = { boards, shapes, calls: [], fail: new Set(), hold: null, reads: 0 }; let seq = 0;
  const json = (r, data, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  const bad = b => ('w' in b && b.w !== null && !(b.w >= 60 && b.w <= 600)) || ('h' in b && b.h !== null && !(b.h >= 30 && b.h <= 1200)) || ('body' in b && [...b.body].length > 300);
  const install = async () => {
    await base.install();
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_board_folders', r => json(r, []));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_boards', r => {
      const req = r.request(), how = req.method();
      if (how === 'GET') return json(r, m.boards);
      const body = req.postDataJSON(); m.calls.push({ t: 'boards', how, body });
      if (m.fail.delete(`boards:${how}`)) return json(r, { message: 'x' }, 500);
      if (m.boards.some(b => b.id === body.id)) return json(r, { code: '23505', message: 'duplicate key' }, 409);
      const { workspace_id: _, ...row } = body; m.boards.push({ folder_id: null, bg: null, created_at: '2026-10-06T01:00:00Z', ...row }); return json(r, [m.boards.at(-1)], 201);
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_board_texts', async r => {
      const req = r.request(), q = new URL(req.url()).searchParams, how = req.method(), id = (q.get('id') || '').replace(/^eq\./, '');
      if (how === 'GET') { m.reads++; if (m.hold) await m.hold; if (m.fail.delete('texts:GET')) return json(r, { message: 'x' }, 500); const ids = (q.get('board_id') || '').match(/^in\.\((.*)\)$/)?.[1].split(','); return json(r, m.shapes.filter(s => !ids || ids.includes(s.board_id))); }
      const body = how === 'DELETE' ? null : req.postDataJSON(); m.calls.push({ t: 'texts', how, id, body });
      if (m.fail.delete(`texts:${how}`)) return json(r, { message: 'x' }, 500);
      if (body && bad(body)) return json(r, { code: '23514', message: 'check' }, 400);
      if (how === 'POST') { const { workspace_id: _, ...row } = body; const made = shape(`S${++seq}`, row.board_id, row); m.shapes.push(made); return json(r, [made], 201); }
      const hit = m.shapes.find(s => s.id === id); if (!hit) return json(r, []);
      if (how === 'DELETE') { m.shapes.splice(m.shapes.indexOf(hit), 1); return json(r, [{ id }]); }
      Object.assign(hit, body); return json(r, [hit]);
    });
  };
  return { ...base, install, m, pinOnServer: (id, board) => base.s.notes.find(n => n.id === id)?.metadata?.boards?.[board] || null };
}
export { plants, garden, PDEF, PL, HOME, OFFICE, GOOD, BAD, folder, note, U };
