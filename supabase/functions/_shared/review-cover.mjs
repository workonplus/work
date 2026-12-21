// 돌아보기 보고서(요청 4878)의 '같은 때 그림 줄 채우기' 한 곳. 이야기 글이 같은 기간의 진행 그림 줄(투표·합의 등)을 빠뜨리면 규칙 문장 하나를 더한다.
// 같은 종류·같은 처지(한 일/앞둔 일)는 한 문장으로 묶고, 이미 이름이 나온 줄은 다시 쓰지 않는다. 날짜는 그림의 날짜 그대로다.
// 화면이 그릴 때 쓴다(사용자가 그림에서 뺀 줄은 바로 빠지게). 서버 시험도 같은 것을 부른다.
// app/review-cover.mjs와 supabase/functions/_shared/review-cover.mjs 두 벌의 글자가 같아야 한다(tests/review-report-model.test.mjs).
const DID = {ok:'합의했다', no:'협의가 결렬됐다', vote:'투표했다', done:'마무리됐다'};
const AHEAD = {ok:'합의를 앞두고 있다', no:'', vote:'투표를 앞두고 있다', done:'체결을 앞두고 있다'};
const ORDER = ['dno', 'dok', 'dvote', 'ddone', 'pok', 'pvote', 'pdone'];
const squeeze = s => String(s || '').replace(/\s+/g, '').toLowerCase();
const mon = d => Number(d.slice(5, 7)), num = d => Number(d.slice(8, 10));
const span = (m, month) => {
  const head = mon(m.from) === month ? '' : `${mon(m.from)}월 `;
  return m.to > m.from ? `${head}${num(m.from)}~${mon(m.to) === mon(m.from) ? '' : mon(m.to) + '월 '}${num(m.to)}일` : `${head}${num(m.from)}일`;
};
const josa = (word, closed, open) => { const code = word.charCodeAt(word.length - 1) - 0xac00; return code >= 0 && code < 11172 && code % 28 ? closed : open; };
// slot = {from, to}, lanes = {lanes:[{name, marks:[{kind, from, to, plan}]}]}, have = 이미 쓴 글.
export function laneCover(slot, lanes, have) {
  const said = squeeze(have), month = mon(slot.from), groups = new Map();
  for (const l of lanes?.lanes || []) {
    if (said.includes(squeeze(l.name))) continue;
    for (const m of l.marks || []) {
      if (!(m.from <= slot.to && m.to >= slot.from) || (m.plan && !AHEAD[m.kind]) || !DID[m.kind]) continue;
      const key = `${m.plan ? 'p' : 'd'}${m.kind}`;
      if (!groups.has(key)) groups.set(key, {kind:m.kind, plan:m.plan, rows:[]});
      const g = groups.get(key);
      if (!g.rows.some(r => r.name === l.name)) g.rows.push({name:l.name, m});
    }
  }
  return [...groups].sort(([a], [b]) => ORDER.indexOf(a) - ORDER.indexOf(b)).map(([, g]) => {
    const spans = g.rows.map(r => span(r.m, month)), same = spans.every(x => x === spans[0]), last = g.rows[g.rows.length - 1].name;
    const who = g.rows.map((r, i) => (same ? r.name : `${r.name}(${spans[i]})`)).join('·');
    return `${who}${same ? josa(last, '은', '는') : '는'} ${same ? spans[0] + (g.plan ? ' ' : '에 ') : ''}${g.plan ? AHEAD[g.kind] : DID[g.kind]}.`;
  }).join(' ');
}
