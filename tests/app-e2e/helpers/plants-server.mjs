// LIFE-L3(요청 #4634·#4187): 생활 › 식물이 쓰는 서버 길을 흉내 내는 가짜 서버(시험 메모리). 가짜 이름·값만. 노트·폴더·사진은 wardrobe-server.mjs를 그대로 쓰고,
// 기록 표(app_note_timeline)만 더한다: 날짜는 서울 오늘(2026-10-06) 뒤 거절, 고치기는 읽은 판(version)이 같을 때만, 지우기는 deleted_at(휴지통)만.
import { wardrobeServer, folder, note, U } from './wardrobe-server.mjs';

import { VIDEO } from './tiny-video.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
export const TODAY = '2026-10-06';
export const PL = { no: 'p_plant000', kind: 'p_plant001', start: 'p_plant002', place: 'p_plant003', state: 'p_plant004', issue: 'p_plant005' };
export const HOME = 'o_place001', OFFICE = 'o_place002', GOOD = 'o_state001', NORMAL = 'o_state002', BAD = 'o_state003';
export const PDEF = [{ id: PL.no, name: '번호', type: 'autonum', prefix: 'P-', digits: 3 }, { id: PL.kind, name: '종류', type: 'text' }, { id: PL.start, name: '심은 때', type: 'date', age: true },
  { id: PL.place, name: '장소', type: 'select', options: [{ id: HOME, name: '집 거실', color: 1 }, { id: OFFICE, name: '회사 자리', color: 2 }] },
  { id: PL.state, name: '상태', type: 'status', options: [{ id: GOOD, name: '좋음', color: 3, group: 'doing' }, { id: NORMAL, name: '보통', color: 8, group: 'doing' }, { id: BAD, name: '나쁨', color: 2, group: 'doing' }, { id: 'o_state004', name: '쉼', color: 5, group: 'todo' }] },
  { id: PL.issue, name: '문제', type: 'text' }];
export const garden = (view = { life: 'plants' }) => [folder(1, '가상 식물', null, { props_def: PDEF, table_view: view }), folder(5, '가상 서랍')];
const photo = id => ({ drive_file_id: id, file_name: `${id}.png`, mime_type: 'image/png', size: 70 });
export const plants = () => [
  note(U(201), '가상 몬스테라', U(1), { props: { [PL.no]: 'P-001', [PL.place]: HOME, [PL.start]: '2026-07-01' }, attachments: [photo('f1'), photo('f2')] }),
  note(U(202), '가상 고무나무', U(1), { props: { [PL.no]: 'P-002', [PL.place]: OFFICE, [PL.start]: TODAY } }),
  note(U(203), '가상 선인장', U(1), { props: { [PL.no]: 'P-003', [PL.place]: HOME, [PL.start]: '2026-01-10' }, attachments: [photo('f3')] }),
  note(U(205), '다른 노트', U(5)),
];
export const row = (n, noteId, day, extra = {}) => ({ id: U(900 + n), note_id: noteId, day, marks: ['water'], nums: {}, memo: null, photo_files: [], pieces: null, source: 'app', version: 1, created_at: `${day}T01:00:0${n % 10}.000Z`, updated_at: `${day}T01:00:00.000Z`, deleted_at: null, ...extra });
export const logs = () => [row(1, U(201), '2026-10-03'), row(2, U(201), '2026-09-20', { marks: ['measure'], nums: { measure: 40 }, memo: '새 잎이 났어요', photo_files: ['f2'] }), row(3, U(203), '2026-10-01')];

// 식물 정보 채우기(Edge plant-info, 요청 4910번): plantInfo = {이름: 칸} 이 있을 때만 답하고, 없으면 503(배포 전과 같음 — 화면은 조용히 넘어간다).
export function plantsServer(page, { folders = garden(), notes = plants(), rows = logs(), noPieces = false, plantInfo = null, ...rest } = {}) {
  const base = wardrobeServer(page, { folders, notes, ...rest }); base.s.video = VIDEO;
  const t = { rows, writes: [], fail: new Set(), missing: false, noPieces, asks: [], askHold: null, late: null, reading: 0 };
  let seq = 0, clock = 0;
  const json = (r, data, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  const install = async () => {
    await base.install();
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/plant-info', async r => {
      const body = r.request().postDataJSON?.() || {}; t.asks.push(body); if (t.askHold) await t.askHold;
      const info = plantInfo?.[body.name];
      return info ? json(r, { ok: true, info, searched: true }) : json(r, { ok: false, error: 'ai_not_configured' }, 503);
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_timeline', async r => {
      const req = r.request(), q = new URL(req.url()).searchParams, m = req.method(), eq = k => (q.get(k) || '').replace(/^eq\./, '');
      if (t.missing) return json(r, { code: 'PGRST205', message: 'Could not find the table app_note_timeline' }, 404);
      // 조각 칸(migration 20261220110000)을 아직 적용하지 않은 서버: 그 칸을 부르면 거절한다.
      if (t.noPieces && ((q.get('select') || '').includes('pieces') || 'pieces' in (req.postDataJSON?.() || {}))) return json(r, { code: '42703', message: 'column app_note_timeline.pieces does not exist' }, 400);
      if (m === 'GET') {
        const raw = q.get('note_id') || '', ids = raw.startsWith('in.(') ? raw.slice(4, -1).split(',') : [raw.replace(/^eq\./, '')];
        if (!raw) return json(r, t.rows.filter(x => !x.deleted_at && x.photo_files.length).sort((a, b) => b.created_at.localeCompare(a.created_at))); // 사진을 넣은 기록만(최근 먼저)
        if (raw.startsWith('in.(') && t.late) { t.reading++; try { await t.late; } finally { t.reading--; } } // 목록 요약(기록 표) 답만 늦게
        return json(r, t.rows.filter(x => ids.includes(x.note_id) && !x.deleted_at).sort((a, b) => b.day.localeCompare(a.day)));
      }
      const body = req.postDataJSON?.() || {};
      t.writes.push({ m, id: eq('id'), body });
      if (t.fail.delete(m)) return json(r, { message: 'x' }, 500);
      // 운영 트리거와 같이 휴지통에 있는 식물의 기록은 더하지도 고치지도 못한다. t.lose(일) = 반영하고 답만 잃는다.
      const owner = m === 'POST' ? body.note_id : t.rows.find(x => x.id === eq('id'))?.note_id; if (base.s.trash.some(n => n.id === owner)) return json(r, { code: '42501', message: 'NOTE_TIMELINE_NOTE' }, 403);
      if (m === 'POST') {
        if (body.day > TODAY) return json(r, { code: '23514', message: 'NOTE_TIMELINE_DAY' }, 400);
        const made = { ...row(++seq + 50, body.note_id, body.day), ...body, id: U(950 + seq), created_at: `${TODAY}T01:00:${String(++clock % 60).padStart(2, '0')}.000Z` }; t.rows.unshift(made); return json(r, [made], 201);
      }
      const hit = t.rows.find(x => x.id === eq('id') && (!q.get('version') || String(x.version) === eq('version')));
      if (!hit) return json(r, []);
      Object.assign(hit, body, { version: hit.version + (Object.keys(body).every(k => k === 'deleted_at') ? 0 : 1) }); return t.lose?.({ m, body }) ? r.abort() : json(r, [hit]);
    });
  };
  return { ...base, install, t, live: id => t.rows.filter(x => x.note_id === id && !x.deleted_at) };
}
