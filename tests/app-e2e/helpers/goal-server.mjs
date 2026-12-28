// GOALS-TAB: 생활 › 준비가 쓰는 서버 길(표 app_goals)을 흉내 내는 가짜 서버(시험 메모리). 가짜 이름·값만. openHome의 beforeLoad로 설치한다.
// 서버 규칙(migration 20261226150000)과 같게: 고치기는 '본 판(rev)'이 같을 때만 1줄이고 판은 하나씩만 오른다, 휴지통에 든 줄은 꺼내기만,
// 지우기는 휴지통에 든 줄만, 전체 기능 허용(full)이 없으면 읽기는 빈 목록·쓰기는 거절.
import { OPERATOR_MENU_FEATURES } from './home-entry.mjs';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
export const GOAL_NOW = '2026-12-24T01:00:00Z'; // 10:00 KST — 시안과 같은 '오늘'
export const GOAL_FEATURES = Object.freeze([...OPERATOR_MENU_FEATURES, 'full_app']);
export const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const goalRow = (n, name, template, extra = {}) => ({ id: U(n), name, template, preset: null, status: 'active', body: {}, rev: 1, deleted_at: null, created_at: `2026-12-0${n}T00:00:00Z`, updated_at: `2026-12-0${n}T00:00:00Z`, ...extra });
// 시안(docs/design/prototypes/goals-tab)과 같은 가짜 자료: 자격시험(교육 듣는 중) · 취업 준비(회사 이름은 지어낸 것) · 쉬는 목표 · 끝낸 목표.
export function goalFixture() {
  const check = rows => rows.map(([g, t, s]) => ({ g, t, s }));
  return [
    goalRow(1, '가상 자격시험', 'exam', { preset: 'tree_doctor', body: { start: 'edu',
      now: [{ id: 'n1', t: '이번 주 교육 8시간 듣기' }, { id: 'n2', t: '1차 원서 접수', due: '2027-01-04' }, { id: 'n3', t: '첫 과목 3단원' }],
      check: check([['서류', '응시자격 증빙 서류', 2], ['서류', '증명사진 파일', 0], ['서류', '교육 이수 확인', 1], ['돈', '1차 응시료 20,000원', 0], ['돈', '2차 응시료 47,000원', 0], ['돈', '자격증 발급 17,000원', 0], ['신청', '누리집 회원 가입', 2], ['신청', '1차 원서 접수', 0], ['신청', '2차 원서 접수', 0], ['신청', '자격증 발급 신청', 0]]),
      prog: [{ n: '양성기관 교육', u: '시간', done: 96, total: 150, step: 8, fixed: true }, ...[['수목병리학', 9, 24], ['수목해충학', 7, 22], ['수목생리학', 6, 20], ['산림토양학', 4, 18], ['수목관리학', 5, 24]].map(([n, done, total]) => ({ n, u: '단원', done, total, step: 1 }))],
      plan: { from: '2026-10-05', to: '2027-02-20', base: 0 },
      mocks: [{ d: '2026-12-19', s: [64, 52, 60, 48, 56] }, { d: '2026-12-05', s: [56, 48, 52, 44, 52] }],
      links: [{ k: 'note', id: U(901) }, { k: 'note', id: U(902) }] } }),
    goalRow(2, '가상 취업 준비', 'job', { body: { at: 1,
      now: [{ id: 'j1', t: '자기소개서 2판 다듬기' }, { id: 'j2', t: '가상물산 서류 내기', due: '2026-12-30' }, { id: 'j3', t: '포트폴리오 둘째 꼭지 쓰기' }],
      dates: { 'dir.0': { a: '2026-11-16', b: '2026-11-30' }, 'cv.0': { a: '2026-12-01', b: '2026-12-28' }, 'pf.0': { a: '2026-12-14', b: '2027-01-15' }, 'ap.0': { a: '2026-12-28', b: '2027-02-12' } },
      check: check([['서류', '이력서', 2], ['서류', '자기소개서', 1], ['서류', '경력 증명서', 0], ['서류', '졸업 증명서', 2], ['돈', '증명서 발급 수수료', 0], ['돈', '증명사진', 2], ['신청', '채용 사이트 프로필 정리', 1]]),
      prog: [{ n: '이력서 항목', u: '개', done: 4, total: 5, step: 1 }, { n: '포트폴리오 꼭지', u: '개', done: 1, total: 4, step: 1 }, { n: '면접 예상 질문', u: '개', done: 8, total: 30, step: 1 }],
      plan: { from: '2026-12-01', to: '2027-01-31', base: 0 },
      apps: [{ co: '가상물산', pos: '사무 기획', due: '2026-12-30', stage: 1, next: '자기소개서 2판 다듬기' }, { co: '보기상사', pos: '고객 지원', due: '2027-01-08', stage: 0, next: '모집 글 다시 읽기' }, { co: '예시식품', pos: '매장 운영', due: '2026-12-18', stage: 2, next: '서류 결과 기다리기' }],
      docs: [{ n: '이력서', v: 3, d: '2026-12-20', used: 1 }, { n: '자기소개서', v: 2, d: '2026-12-22', used: 1 }, { n: '경력 기술서', v: 1, d: '2026-12-10', used: 0 }, { n: '포트폴리오', v: 1, d: '2026-12-15', used: 0 }],
      links: [] } }),
    goalRow(3, '가상 말하기 시험', 'blank', { status: 'paused', body: { at: 0, now: [], check: [], prog: [], plan: { from: '2026-12-24', to: '', base: 0 }, links: [], steps: [{ id: 's1', n: '첫 단계', m: '', d: [{ k: '' }] }] } }),
    goalRow(4, '가상 운전면허', 'blank', { status: 'done', body: { at: 0, doneAt: '2026-09-12', now: [], check: [], prog: [], plan: { from: '2026-08-01', to: '', base: 0 }, links: [], steps: [{ id: 's1', n: '첫 단계', m: '', d: [{ k: '' }] }] } }),
  ];
}
// 표 모양(누름 재기 도구 helpers/speed-taps-data.mjs가 쓴다). w = {workspace_id}
export const goalTables = w => ({app_goals: goalFixture().map(g => ({...g, ...w}))});
// full: 전체 기능 허용이 있는 작업공간인가(false = 서버가 거절). hold: 쓰기 답을 붙잡는 약속. fail: 다음 쓰기 한 번을 서버 오류로. tasks: Google 할 일 답.
export function goalServer(page, { rows = goalFixture(), full = true, tasks = [], notes = [[U(901), '가상 요점 정리'], [U(902), '가상 틀린 문제 모음']] } = {}) {
  const s = { rows: structuredClone(rows), writes: [], reads: 0, fail: false, hold: null, tasks, taskReads: 0 };
  let seq = 50, clock = 0;
  const stamp = () => `2026-12-24T01:00:${String(++clock % 60).padStart(2, '0')}Z`;
  const json = (route, data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  const install = async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_goals', async route => {
      const req = route.request(), u = new URL(req.url()), m = req.method(), q = k => u.searchParams.get(k) || '';
      if (m === 'GET') { s.reads++; return json(route, full ? s.rows : []); }
      const body = m === 'DELETE' ? null : req.postDataJSON?.() ?? {};
      s.writes.push({ method: m, query: u.search, body });
      if (s.hold) await s.hold;
      if (s.fail) { s.fail = false; return json(route, { message: 'fake failure' }, 500); }
      if (!full) return json(route, { code: '42501', message: 'new row violates row-level security policy' }, 403);
      if (m === 'POST') {
        if (s.rows.length >= 200) return json(route, { code: '54000', message: 'GOAL_FULL' }, 400);
        const row = { id: U(++seq), name: body.name, template: body.template, preset: body.preset ?? null, status: body.status || 'active', body: body.body || {}, rev: 1, deleted_at: null, created_at: stamp(), updated_at: stamp() };
        s.rows.push(row); return json(route, [row], 201);
      }
      const id = q('id').replace(/^eq\./, ''), row = s.rows.find(r => r.id === id);
      if (m === 'PATCH') {
        const rev = Number(q('rev').replace(/^eq\./, ''));
        if (!row || row.rev !== rev) return json(route, []);
        if (body.rev !== row.rev + 1) return json(route, { code: '40001', message: 'GOAL_STALE' }, 400);
        if (row.deleted_at && (body.deleted_at !== null || 'name' in body || 'status' in body || 'body' in body)) return json(route, { code: '55000', message: 'GOAL_IN_TRASH' }, 400);
        for (const k of ['name', 'status', 'body']) if (k in body) row[k] = body[k];
        if ('deleted_at' in body) row.deleted_at = body.deleted_at ? stamp() : null;
        row.rev = body.rev; row.updated_at = stamp();
        return json(route, [row]);
      }
      if (m === 'DELETE') {
        if (!row || !row.deleted_at) return json(route, []);
        s.rows = s.rows.filter(r => r.id !== id); return json(route, [{ id }]);
      }
      return route.fallback();
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/google-tasks' && u.searchParams.get('pending_scope') === 'all', route => { s.taskReads++; return json(route, { tasks: s.tasks }); });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes' && /^in\./.test(u.searchParams.get('id') || '') && (u.searchParams.get('select') || '') === 'id,title' && u.searchParams.get('kind') === 'eq.note', route => {
      const want = (new URL(route.request().url()).searchParams.get('id') || '').replace(/^in\.\(|\)$/g, '').split(',');
      return json(route, notes.filter(([id]) => want.includes(id)).map(([id, title]) => ({ id, title })));
    });
  };
  const row = n => s.rows.find(r => r.id === U(n));
  return { s, install, row, bodies: () => s.writes.filter(w => w.method !== 'GET') };
}
