// 요청 #5020 시험용 서버 흉내: app_input_draft_save·drop·take·list(migration 20261223190000_input_drafts)와 같은 답.
// 줄은 시험(Node) 메모리에 있어 화면을 다시 열거나 다른 탭에서 열어도 이어진다. state.fail = true면 모든 부름이 500, absent = true면 함수가 없는 서버(404).
export async function installDraftServer(target, state = {}) {
  Object.assign(state, {rows: state.rows || new Map(), log: state.log || [], fail: !!state.fail, absent: !!state.absent, began: state.began || Date.now(), tick: state.tick || 0});
  // 서버 시각은 실제로 흐른 만큼 간다(방금 고친 글인지 화면이 이 시각으로 본다). 부를 때마다 1ms씩 더해 같은 때가 없다.
  const now = () => new Date(Date.UTC(2026, 9, 6, 1) + Date.now() - state.began + ++state.tick).toISOString();
  state.live = () => [...state.rows].filter(([, r]) => r.body).map(([id, r]) => ({id, ...r}));
  state.seed = (id, kind, body, more = {}) => state.rows.set(id, {seq: 1, kind, target: null, base: null, body, updated_at: now(), ...more});
  const fn = {
    save(p) {
      const r = state.rows.get(p.p_id);
      if (r) { if (!r.body) return 'closed'; if (r.kind !== p.p_kind || r.target !== p.p_target) return null; if (p.p_seq <= r.seq) return 'stale'; Object.assign(r, {seq: p.p_seq, base: p.p_base, body: p.p_body, updated_at: now()}); return 'saved'; }
      if (p.p_target && state.live().some(x => x.kind === p.p_kind && x.target === p.p_target)) return 'other';
      if (state.live().length >= 50) return 'full';
      state.rows.set(p.p_id, {seq: p.p_seq, kind: p.p_kind, target: p.p_target, base: p.p_base, body: p.p_body, updated_at: now()});
      return 'saved';
    },
    drop(p) { state.rows.set(p.p_id, {body: null}); return 'dropped'; },
    take(p) {
      const r = state.rows.get(p.p_id), n = state.rows.get(p.p_new_id);
      if (r?.body && !n) { state.rows.set(p.p_new_id, {...r, seq: 0, updated_at: now()}); state.rows.set(p.p_id, {body: null}); }
      else if (!(r && !r.body && n?.body)) return {result: 'gone'};
      const {seq, ...rest} = state.rows.get(p.p_new_id);
      return {result: 'taken', ...rest};
    },
    list: () => ({now: now(), rows: state.live().sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map(({id, kind, target, base, body, updated_at}) => ({id, kind, target, base, label: body.label?.slice(0, 80) ?? null, updated_at}))}),
  };
  // 다른 기기가 그 글을 또 저장함
  state.edit = (id, body) => Object.assign(state.rows.get(id), {seq: state.rows.get(id).seq + 1, body, updated_at: now()});
  await target.route('**/rest/v1/rpc/app_input_draft_*', async route => {
    const name = new URL(route.request().url()).pathname.split('app_input_draft_')[1], params = route.request().postDataJSON() || {};
    state.log.push({name, params});
    const json = (status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
    if (state.absent) return json(404, {code: 'PGRST202', message: 'Could not find the function'});
    if (state.fail || state.failing?.includes(name)) return json(500, {message: 'synthetic'});
    const answer = fn[name](params);
    return answer === null ? json(400, {code: '22023', message: 'DRAFT_BAD_INPUT'}) : json(200, answer);
  });
  return state;
}
