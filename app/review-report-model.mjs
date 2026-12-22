// 돌아보기 보고서(요청 4182, 2026-12-19 확정, 기준 docs/design/approved/review-report.md·review-report.html)의 화면 없는 계산 한 곳.
// 저장 = 돌아보기 노트 행의 metadata.review.report(서버, 새 표·새 칸 없음). 노트 본문(doc·raw_text)은 같은 글을 찾기·내보내기에 쓰이게 담고,
// 사용자가 노트에 덧붙인 글은 만든 글의 지문(review.blocks)에 없는 마디로 가려 그대로 지킨다(my-review-model.mjs nodeSig와 같은 지문).
// 날짜·상태·찬성률은 서버 규칙이 준 것을 그대로 그린다. 이 파일은 자리 계산만 한다.
import {reviewPeriod, reviewOf, nodeSig, nodeText, docContent, textContent, dayLabel, REVIEW_MINE} from './my-review-model.mjs';
import {seoulParts} from './meeting-time.js';
import {laneCover} from './review-cover.mjs';
import {cleanPos} from './review-photo-pos.mjs';

export const REPORT_V = 1;
export const LANES_MAX = 12, LOW_MAX = 80; // LANES_MAX = 서버 review-lanes.ts와 같은 값
export const FOOD_MAX = 4, GAME_MAX = 8, WEEK_PHOTOS = 2, WEEK_PARAS = 2;
// 웹진(v:2, 요청 4878, docs/design/review-week-days.md): 제목 후보·주제 덩어리. 문단·사진·덩어리 수와 서버에 보내는 것의 상한은 서버 review-webzine-request.ts와 같은 값.
export const TITLES_MAX = 5, THEMES_MAX = 24, PARAS_MAX = 8, THEME_PHOTOS_MAX = 12, KEEP_MAX = 12, AI_PHOTOS_MAX = 80, ABOUT_MAX = 80, ASK_MAX = 80;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const arr = v => (Array.isArray(v) ? v : []);
const str = (v, max) => (typeof v === 'string' ? [...v.replace(/\s+/g, ' ').trim()].slice(0, max).join('') : '');
// 사람이 고친 글(요청 4844번): 넣은 줄바꿈은 살린다. 줄 안의 겹친 빈칸은 하나로, 줄 앞뒤 빈칸·맨 앞뒤 빈 줄은 없애고, 잇단 빈 줄은 한 줄까지.
// 제목은 빈 줄 없이 네 줄까지(넘친 줄은 넷째 줄에 잇는다), 하루 한 낱말은 한 줄. AI가 만든 글의 손질(str, 한 줄로)은 그대로다.
export const TITLE_LINES = 4;
const isTitleKey = k => k === 'title' || k.endsWith(':title');
export function cleanText(key, value) {
  const max = textMax(key); if (typeof value !== 'string' || key.endsWith(':w')) return str(value, max);
  let lines = value.split(/\r\n?|[\n\u2028\u2029]/).map(l => l.replace(/\s+/g, ' ').trim());
  if (isTitleKey(key)) { lines = lines.filter(Boolean); if (lines.length > TITLE_LINES) lines = [...lines.slice(0, TITLE_LINES - 1), lines.slice(TITLE_LINES - 1).join(' ')]; }
  return [...lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()].slice(0, max).join('').trim();
}
export const dayNo = day => Number(day.slice(8, 10));
const monthNo = day => Number(day.slice(5, 7));
const ms = day => Date.parse(`${day}T00:00:00Z`);
const DAY_MS = 86400000;
const NATIVE = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
export const native = n => NATIVE[n] || String(n);

// ---- 사진 가리키기: 'att:<노트 id>:<파일 id>'(하루 기록 첨부) · 'od:<id>'(원드라이브) · 'ph:<번호>'(폰 사진첩, 폰 앱에서만 그림) ----
const REF_RE = /^(att:[0-9a-f-]{36}:[A-Za-z0-9_-]{1,255}|od:[^\s\u0000-\u001f]{1,300}|ph:\d{1,18})$/i;
export const cleanRef = v => (typeof v === 'string' && REF_RE.test(v) ? v : '');
export function refParts(ref) {
  if (!cleanRef(ref)) return null;
  const i = ref.indexOf(':'), src = ref.slice(0, i), rest = ref.slice(i + 1);
  if (src !== 'att') return {src, id:rest};
  return {src, note:rest.slice(0, 36), file:rest.slice(37)};
}

// ---- 사용자가 고친 곳 ----
// edits = {자리: 값}. 글 자리 값은 글(빈 글 = 그 자리를 뺌), 사진 자리 값은 {ref, day, cap, pos?}(빈 글 = 그 사진을 뺌). pos = 칸에서 보이는 자리(review-photo-pos.mjs, 테마 사진은 덩어리 안 photo.pos).
// 표지는 AI가 고른 사진의 자리만 맞추면 {ref, pos}(날 없음): 그 사진이 표지일 때만 얹는다(사진을 붙박지 않음). 만든 값은 건드리지 않고 따로 적어,
// 다시 만들어도 고친 곳이 그대로 남는다. 자리: title(사람만 짓는 제목) · sub(부제) · t:<덩어리 id>(덩어리 통째 {title, body}, 있으면 '마무리') ·
// t-order({order:[id], drop:[id]}) · d:<날>:w|t · p:hero · p:d:<날> · p:f:<날> · a:<물음>(답). 옛 보고서의 lead · w:<주 시작>:title|0|1 · p:w:<주 시작>:0|1도 읽는다.
const D = '\\d{4}-\\d{2}-\\d{2}';
const TEXT_KEY = new RegExp(`^(title|sub|lead|w:${D}:(title|0|1)|d:${D}:(w|t))$`), PHOTO_KEY = new RegExp(`^p:(hero|w:${D}:(0|1)|d:${D}|f:${D})$`);
export const isTextKey = k => TEXT_KEY.test(k), isPhotoKey = k => PHOTO_KEY.test(k);
// 진행 그림에서 뺀 것: x:<줄 이름>(줄 통째) · x:<줄 이름>|<종류>|<시작>|<끝>(표시 하나). 값은 늘 ''. 원본 기록은 그대로이고 다시 만들 때 서버에도 알려 글 재료에서 뺀다.
const LANE_KEY = new RegExp(`^x:[^|\\n]{1,40}(\\|(ok|no|vote|done)\\|${D}\\|${D})?$`);
export const laneKey = (name, m = null) => `x:${name}${m ? `|${m.kind}|${m.from}|${m.to}` : ''}`;
export const hiddenOf = edits => Object.keys(edits || {}).filter(k => LANE_KEY.test(k)).map(k => k.slice(2));
// 뺀 줄·표시를 지운 그림. 줄에 표시가 하나도 안 남으면 줄도 뺀다. 함께 합의한 날·찬성률도 남은 줄로 다시 센다.
export function lanesWithout(lanes, edits) {
  if (!lanes) return lanes;
  const e = edits || {}, out = lanes.lanes.filter(l => !(laneKey(l.name) in e)).map(l => ({...l, marks:l.marks.filter(m => !(laneKey(l.name, m) in e))})).filter(l => l.marks.length);
  const t = lanes.together, n = t ? out.filter(l => l.marks.some(m => m.kind === 'ok' && !m.plan && m.from <= t.day && m.to >= t.day)).length : 0, names = new Set(out.map(l => l.name));
  return {...lanes, lanes:out, together:n >= 2 ? {...t, n} : null, votes:lanes.votes.filter(v => names.has(v.name))};
}
const THEME_ID = /^[A-Za-z0-9_-]{1,40}$/;
export const themeKey = id => `t:${id}`;
export const textMax = k => (k === 'title' || k === 'sub' ? 80 : k.endsWith(':title') ? 60 : k.endsWith(':w') ? 12 : k.endsWith(':t') ? 400 : 1200);
export const ASK_KEY_MAX = 82, ANSWER_MAX = 250;
export function cleanEdits(raw, period) {
  const out = {}, inside = k => { const d = /\d{4}-\d{2}-\d{2}/.exec(k)?.[0]; return !d || within(d, period.from, period.to); };
  for (const [k, v] of Object.entries(plain(raw) ? raw : {}).slice(0, 400)) {
    if (k.startsWith('t:') && THEME_ID.test(k.slice(2))) { const th = cleanTheme(v, period); if (th) out[k] = th; }
    else if (k === 't-order' && plain(v)) { const ids = x => [...new Set(arr(x).filter(i => typeof i === 'string' && THEME_ID.test(i)))].slice(0, THEMES_MAX * 2); out[k] = {order:ids(v.order), drop:ids(v.drop)}; }
    else if (TEXT_KEY.test(k) && inside(k) && typeof v === 'string') out[k] = cleanText(k, v);
    else if (PHOTO_KEY.test(k) && inside(k)) { if (v === '') out[k] = ''; else if (plain(v) && cleanRef(v.ref) && within(v.day, period.from, period.to)) out[k] = shotOf(v); else if (k === 'p:hero' && plain(v) && v.day === undefined && cleanRef(v.ref) && cleanPos(v.pos)) out[k] = {ref:v.ref, pos:cleanPos(v.pos)}; }
    else if (/^a:./.test(k) && k.length <= ASK_KEY_MAX && typeof v === 'string' && str(v, ANSWER_MAX)) out[k] = str(v, ANSWER_MAX);
    else if (LANE_KEY.test(k) && v === '') out[k] = ''; // 진행 그림에서 뺀 줄·표시(요청 4878)
  }
  return out;
}
const shotOf = p => { const pos = cleanPos(p.pos); return {ref:p.ref, day:p.day, cap:str(p.cap, 60), ...(pos ? {pos} : {})}; }; // 사진 자리 값 하나
// 덩어리 하나: 제목 + 내용(문단·사진이 놓인 차례). 문단의 빈 글·기간 밖 사진은 버린다.
export function cleanTheme(v, period) {
  if (!plain(v)) return null;
  const body = [];
  let paras = 0, pics = 0;
  for (const b of arr(v.body)) {
    if (b?.t === 'text') { const text = cleanText('lead', b.text); if (text && paras < PARAS_MAX) { paras++; body.push({t:'text', text}); } }
    else if (b?.t === 'photo') { const p = b.photo; if (pics < THEME_PHOTOS_MAX && plain(p) && cleanRef(p.ref) && within(p.day, period.from, period.to)) { pics++; body.push({t:'photo', photo:shotOf(p)}); } }
  }
  return {title:cleanText('t:title', v.title), body};
}
// 화면에 보일 덩어리 [{id, title, body, done, more}]. 새 보고서는 서버가 쓴 덩어리, 옛 보고서(lead·weeks)는 여는 글과 주 이야기를 덩어리 하나씩으로 바꿔 보인다.
// 고친 덩어리(t:<id>)가 그 위를 덮고 '마무리'가 된다. 사람이 더한 덩어리와, 다시 만들어 서버 초안에 없는 마무리 덩어리도 여기서 나온다. 차례·뺀 것은 t-order.
function themesOf(report, edits, shown) {
  const map = new Map();
  if (report.themes) for (const th of report.themes) map.set(th.id, {...th, done:false, more:''});
  else {
    if (shown.lead) map.set('old-lead', {id:'old-lead', title:'', body:[{t:'text', text:shown.lead}], done:'lead' in edits, more:''});
    for (const w of shown.weeks) {
      const id = `w-${w.from}`, touched = Object.keys(edits).some(k => k.startsWith(`w:${w.from}:`) || k.startsWith(`p:w:${w.from}:`));
      map.set(id, {id, title:w.title, body:[...w.photos.map(p => ({t:'photo', photo:{ref:p.ref, day:p.day, cap:p.cap}})), ...w.text.map(x => ({t:'text', text:x.t}))], done:touched, more:w.more});
    }
  }
  for (const [k, v] of Object.entries(edits)) if (k.startsWith('t:')) map.set(k.slice(2), {...v, id:k.slice(2), done:true, more:''});
  const order = edits['t-order']?.order || [], drop = new Set(edits['t-order']?.drop || []);
  const at = id => { const i = order.indexOf(id); return i < 0 ? order.length : i; };
  return [...map.values()].filter(th => !drop.has(th.id)).sort((a, b) => at(a.id) - at(b.id)); // 차례에 없는 것은 원래 차례로 뒤에
}
export const weekSlots = period => (period.kind === 'month' ? period.weeks.map(w => ({from:w.from, to:w.to})) : [{from:period.from, to:period.to}]);
// 만든 보고서 + 고친 곳 → 화면에 보일 보고서. 새로 만든 글에 그 주·그날이 빠져도 고친 글은 제자리에 남는다.
// 주별 글·사진에는 자리 번호(at)를 남긴다: 앞 문단을 빼도 다음 문단의 고친 글이 제자리를 찾는다.
export function applyEdits(report, period) {
  if (!report) return report;
  const e = report.edits || {}, text = (k, v) => (k in e ? e[k] : v);
  const pic = (k, v) => { if (!(k in e)) return v; const x = e[k]; if (!x) return null; return x.day ? {...x} : v?.ref === x.ref ? {...v, pos:x.pos} : v; };
  const days = {...report.days}, cover = {...report.cover}, weeks = new Map(report.weeks.map(w => [w.from, w]));
  for (const k of Object.keys(e)) {
    const d = /^d:(.{10}):/.exec(k)?.[1], w = /^(?:p:)?w:(.{10}):/.exec(k)?.[1], c = /^p:d:(.{10})$/.exec(k)?.[1];
    if (d && !days[d]) days[d] = {w:'', t:'', m:''};
    if (w && !weeks.has(w)) { const slot = weekSlots(period).find(x => x.from === w); if (slot) weeks.set(w, {...slot, to:slot.to < report.today ? slot.to : report.today, title:'', text:[], photos:[]}); }
    if (c) { if (e[k]) cover[c] = e[k].ref; else delete cover[c]; }
  }
  for (const d of Object.keys(days)) { days[d] = {...days[d], w:text(`d:${d}:w`, days[d].w), t:text(`d:${d}:t`, days[d].t)}; if (!days[d].w && !days[d].t && !days[d].c) delete days[d]; }
  const lanes = lanesWithout(report.lanes, e);
  // 표지가 그날 자동 대표 사진 그대로면, 그날 대표를 바꿨을 때 표지도 따라간다(표지를 따로 고른 것이 있으면 그대로).
  const rep = report.hero && e[`p:d:${report.hero.day}`], own = e['p:hero'];
  const follow = rep?.ref && report.cover[report.hero.day] === report.hero.ref && (own === undefined || (own && !own.day && own.ref === rep.ref));
  const made = follow ? {day:report.hero.day, ref:rep.ref, cap:rep.cap, ...(rep.pos ? {pos:rep.pos} : {})} : report.hero;
  const out = {...report, title:text('title', report.title), lead:text('lead', report.lead), days, cover, hero:pic('p:hero', made), lanes,
    weeks:[...weeks.values()].sort((a, b) => a.from.localeCompare(b.from)).map(w => {
      const title = text(`w:${w.from}:title`, w.title), shown = [0, 1].map(at => ({at, t:text(`w:${w.from}:${at}`, w.text[at] || '')})).filter(x => x.t);
      // 같은 때 그림 줄을 이야기가 빠뜨렸으면 규칙 문장 하나(이야기 글이 남은 주만. 고치는 글이 아니라 그림에서 나온 글 — 그림에서 빼면 같이 빠진다)
      const more = lanes && shown.length ? laneCover({from:w.from, to:w.to}, lanes, [title, ...shown.map(x => x.t)].join(' ')) : '';
      return {...w, title, text:shown, more, photos:[0, 1].map(at => { const p = pic(`p:w:${w.from}:${at}`, w.photos[at] || null); return p && {...p, at}; }).filter(Boolean)};
    }).filter(w => w.text.length || w.photos.length),
    foods:report.foods.map(f => { const x = pic(`p:f:${f.day}`, f); return x && {day:f.day, ref:x.ref, name:x.cap || (x.ref === f.ref ? f.name : '')}; }).filter(Boolean),
    asks:report.asks.map(a => ({...a, answer:e[`a:${a.title}`] || ''}))};
  // 표지 제목은 사람이 짓는다(head). AI 제목은 후보(titles)일 뿐 — 옛 보고서의 AI 제목도 후보로.
  return {...out, head:e.title || '', sub:e.sub || '', titles:report.themes ? report.titles : [report.title].filter(Boolean), themes:themesOf(report, e, out)};
}
// 만든 글(고치기 전).
export function madeText(report, key) {
  if (key === 'title' || key === 'sub') return '';
  if (key === 'lead') return report[key] || '';
  const [kind, at, part] = key.split(':');
  if (kind === 'd') return report.days[at]?.[part] || '';
  const w = report.weeks.find(x => x.from === at); return (part === 'title' ? w?.title : w?.text[Number(part)]) || '';
}
// 자리 하나를 고친 새 보고서. value null = 고친 것을 거두고 만든 값으로. 만든 글과 같은 글도 거둔다.
export function withEdit(report, key, value, period) {
  const edits = {...report.edits};
  if (value === null || value === undefined || (TEXT_KEY.test(key) && cleanText(key, value) === madeText(report, key))) delete edits[key]; else edits[key] = value;
  return {...report, edits:cleanEdits(edits, period)};
}

// ---- 저장 모양 검사(읽을 때·쓸 때 같은 길) ----
const MARKS = new Set(['ok', 'no', 'vote', 'done']);
const within = (day, from, to) => typeof day === 'string' && DAY_RE.test(day) && day >= from && day <= to;
export function cleanLanes(raw, period) {
  if (!plain(raw) || !DAY_RE.test(raw.from || '') || !DAY_RE.test(raw.to || '') || raw.to < raw.from) return null;
  const lanes = arr(raw.lanes).filter(plain).slice(0, LANES_MAX).map(l => ({name:str(l.name, 40), status:str(l.status, 40),
    marks:arr(l.marks).filter(m => plain(m) && MARKS.has(m.kind) && DAY_RE.test(m.from || '') && DAY_RE.test(m.to || '') && m.to >= m.from && m.to >= raw.from && m.from <= raw.to)
      .slice(0, 20).map(m => ({kind:m.kind, from:m.from, to:m.to, plan:m.plan === true}))})).filter(l => l.name && l.marks.length);
  if (!lanes.length) return null;
  const t = plain(raw.together) && within(raw.together.day, period.from, period.to) && Number(raw.together.n) >= 2 ? {day:raw.together.day, n:Number(raw.together.n)} : null;
  return {from:raw.from, to:raw.to, ...(typeof raw.now === 'string' ? {now:within(raw.now, raw.from, raw.to) ? raw.now : ''} : {}), headline:str(raw.headline, 80), lanes, together:t,
    votes:arr(raw.votes).filter(v => plain(v) && str(v.name, 40) && Number(v.rate) >= 0 && Number(v.rate) <= 100).slice(0, 6).map(v => ({name:str(v.name, 40), rate:Number(v.rate)}))};
}
export function cleanReport(raw, period) {
  if (!plain(raw) || raw.v !== REPORT_V) return null;
  const {from, to} = period, inside = d => within(d, from, to);
  const days = {};
  for (const [d, v] of Object.entries(plain(raw.days) ? raw.days : {})) {
    if (!inside(d) || !plain(v)) continue;
    const w = str(v.w, 12), t = str(v.t, 400);
    if (w || t || v.c) days[d] = {w, t, m:v.m === 'good' || v.m === 'hard' ? v.m : '', ...(v.c ? {c:1} : {})}; // c = 앞날부터 이어지는 여러 날 일정
  }
  const cover = {};
  for (const [d, r] of Object.entries(plain(raw.cover) ? raw.cover : {})) if (inside(d) && cleanRef(r)) cover[d] = r;
  const shot = v => (plain(v) && inside(v.day) && cleanRef(v.ref) ? {day:v.day, ref:v.ref, cap:str(v.cap, 60)} : null);
  const weeks = arr(raw.weeks).filter(w => plain(w) && inside(w.from) && inside(w.to) && w.to >= w.from).slice(0, 6)
    .map(w => ({from:w.from, to:w.to, title:str(w.title, 60), text:arr(w.text).map(t => str(t, 1200)).filter(Boolean).slice(0, WEEK_PARAS), photos:arr(w.photos).map(shot).filter(Boolean).slice(0, WEEK_PHOTOS)}))
    .filter(w => w.text.length || w.photos.length);
  const titles = [...new Set(arr(raw.titles).map(t => str(t, 40)).filter(Boolean))].slice(0, TITLES_MAX);
  const themes = Array.isArray(raw.themes) ? raw.themes.filter(t => plain(t) && THEME_ID.test(t.id || '')).map(t => ({id:t.id, ...cleanTheme(t, period)})).filter(t => t.body.length).slice(0, THEMES_MAX) : null;
  return {
    ...(themes ? {themes, titles} : {}),
    v:REPORT_V, made_at:typeof raw.made_at === 'string' && Number.isFinite(Date.parse(raw.made_at)) ? raw.made_at : '', today:inside(raw.today) ? raw.today : to,
    reason:str(raw.reason, 40), message:str(raw.message, 200), title:str(raw.title, 80), lead:str(raw.lead, 1200), weeks, days, cover, hero:shot(raw.hero),
    quotes:arr(raw.quotes).filter(q => plain(q) && inside(q.day) && str(q.text, 120)).slice(0, 6).map(q => ({day:q.day, text:str(q.text, 120), note:str(q.note, 40)})),
    asks:arr(raw.asks).filter(a => plain(a) && str(a.title, 80)).slice(0, 3).map(a => ({title:str(a.title, 80), why:str(a.why, 200), day:inside(a.day) ? a.day : ''})),
    lanes:cleanLanes(raw.lanes, period), edits:cleanEdits(raw.edits, period),
    low:arr(raw.low).filter(cleanRef).slice(0, LOW_MAX), // 영수증·갈무리처럼 보여 고르는 목록에서 뒤로 보낼 사진
    foods:arr(raw.foods).filter(f => plain(f) && inside(f.day) && cleanRef(f.ref)).slice(0, FOOD_MAX).map(f => ({day:f.day, ref:f.ref, name:str(f.name, 40)})),
    games:arr(raw.games).filter(g => plain(g) && inside(g.day) && /^\d{1,2}:\d{1,2}$/.test(g.score || '') && ['win', 'draw', 'loss'].includes(g.res)).slice(0, GAME_MAX).map(g => ({day:g.day, score:g.score, vs:str(g.vs, 30), res:g.res})),
  };
}

// ---- 사진 고르기 ----
// items: [{day, ref, starred, cap(사진 설명), shot(화면 갈무리 이름), words(사진에서 읽은 글자 수), paper(그림을 보고 종이·갈무리 같음), unsure(아직 글자도 낱말도 읽지 않았거나 그림을 못 봄), meal(식사 사진), kind(review-photo-model.mjs subjectOf), food(음식 이름)}]
// — 하루 기록 사진(글 안 사진 + 첨부)이 먼저, 그날 사진이 없을 때만 별표한 사진.
// 큰 자리(표지)에는 글자 사진·화면 갈무리·영수증·포스터처럼 보이는 것을 쓰지 않는다. 달력 칸도 그런 것만 있는 날은 사진 대신 짧은 말로 둔다.
// 차례: 사람·반려동물·풍경 → 무엇인지 모르는 사진 → 음식. 음식은 다른 것이 없을 때만 큰 자리에 쓴다. 같은 종류에서는 아직 읽지 않은 사진(unsure)이 읽은 사진 뒤다 — 모자라면 쓴다.
export const WORDS_MAX = 40;
export const bigOk = p => !!p && !p.shot && !p.paper && p.kind !== 'paper' && !(Number(p.words) > WORDS_MAX);
const isFood = p => !!p.meal || p.kind === 'food';
const rank = p => (isFood(p) ? 2 : p.kind === 'life' || p.kind === 'view' ? 0 : 1) + (p.unsure ? 0.5 : 0);
// 작은 그림에서 점을 골라(섞지 않고 — 글자의 검은 점이 옅어지지 않게) 센 값: white = 밝고 색 없는 점 비율, flips = 이웃 점과 흰 바탕 ↔ 검은 글자로 바뀌는 비율,
// flat = 옆 점과 거의 같은 비율, tall = 세로/가로. 영수증·문서·글자 그림 = 흰 바탕이 많고 글자로 자주 바뀐다(눈 덮인 풍경은 잘 바뀌지 않음).
// 폰 화면 갈무리 = 폰 화면처럼 길쭉하고 평평한 면이 대부분.
// 잘라 낸 화면(달력·표·목록, 요청 4844번) = 한 가지 바탕색이 넓고(base) 대부분 평평하며(calm) 가로세로로 곧은 긴 선이 여럿(ruled). 사진의 창틀·타일·수평선은 빛과 잡티 때문에 셋을 함께 채우지 못한다.
export function looksPaper({white = 0, flips = 0, flat = 0, tall = 1, base = 0, calm = 0, ruled = 0} = {}) {
  if (white >= 0.45 && flips >= 0.03) return true;
  if (base >= 0.55 && calm >= 0.5 && ruled >= 5) return true;
  return tall >= 1.9 && tall <= 2.4 && flat >= 0.6;
}
export function pixelStats(data, w, h, natural = null) {
  const n = w * h, kind = new Uint8Array(n);
  let white = 0, flips = 0, flat = 0;
  for (let i = 0; i < n; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], max = Math.max(r, g, b), min = Math.min(r, g, b);
    kind[i] = max - min >= 32 ? 0 : min > 195 ? 1 : max < 120 ? 2 : 0;
    if (kind[i] === 1) white++;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, right = x + 1 < w ? i + 1 : i, down = y + 1 < h ? i + w : i;
    if (kind[i] && ((kind[right] && kind[right] !== kind[i]) || (kind[down] && kind[down] !== kind[i]))) flips++;
    if (Math.abs(data[i * 4] - data[right * 4]) + Math.abs(data[i * 4 + 1] - data[right * 4 + 1]) + Math.abs(data[i * 4 + 2] - data[right * 4 + 2]) < 10) flat++;
  }
  return {white:white / n, flips:flips / n, flat:flat / n, tall:natural ? natural.h / natural.w : h / w};
}
// 화면 선 세기: 점을 건너뛰지 않은 그림에서 잰다(가는 선이 빠지지 않게). base = 색 없는 점 가운데 가장 넓은 한 바탕색(밝기 6단계 폭 — 화면은 한 색으로 고르고, 사진 속 흰 벽·타일은 빛 때문에 퍼진다)의 비율,
// calm = 오른쪽·아래 점과 거의 같은 점의 비율, ruled = 폭(높이)의 40% 넘게 한 줄로 이어 바뀌는 가로선·세로선 수(가까운 줄은 하나로).
export function lineStats(data, w, h) {
  const n = w * h, tones = new Array(256).fill(0), rows = new Uint32Array(h), cols = new Uint32Array(w);
  let calm = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    if (Math.max(r, g, b) - Math.min(r, g, b) < 12) tones[Math.round((r + g + b) / 3)]++;
    const gap = j => Math.abs(r - data[j]) + Math.abs(g - data[j + 1]) + Math.abs(b - data[j + 2]);
    const right = x + 1 < w ? gap(i + 4) : 0, down = y + 1 < h ? gap(i + w * 4) : 0;
    if (right < 10 && down < 10) calm++;
    if (right >= 15) cols[x]++;
    if (down >= 15) rows[y]++;
  }
  let base = 0; for (let i = 0; i + 6 <= 256; i++) base = Math.max(base, tones.slice(i, i + 6).reduce((a, c) => a + c, 0));
  const count = (list, full) => { let lines = 0, last = -9; list.forEach((c, i) => { if (c < full * 0.4) return; if (i - last > 3) lines++; last = i; }); return lines; };
  return {base:base / n, calm:calm / n, ruled:count(rows, w) + count(cols, h)};
}
const score = (p, moods) => (p.starred ? 4 : 0) + (p.cap ? 2 : 0) + (moods[p.day] === 'good' ? 2 : 0);
export function pickPhotos({items, moods = {}}) {
  const by = new Map();
  for (const p of arr(items)) if (cleanRef(p?.ref)) { if (!by.has(p.day)) by.set(p.day, []); by.get(p.day).push(p); }
  const best = list => list.map((p, i) => ({p, i, s:score(p, moods)})).filter(x => bigOk(x.p)).sort((a, b) => Number(!!a.p.extra) - Number(!!b.p.extra) || rank(a.p) - rank(b.p) || b.s - a.s || a.i - b.i)[0]?.p || null;
  const daily = [...by].map(([day, list]) => ({day, p:best(list)})).filter(x => x.p);
  // 표지: 무엇을 찍었는지 → 별표·설명·좋은 날, 같으면 나중 날.
  const top = daily.slice().sort((a, b) => rank(a.p) - rank(b.p) || score(b.p, moods) - score(a.p, moods) || b.day.localeCompare(a.day))[0]?.p || null;
  return {hero:top ? {day:top.day, ref:top.ref, cap:str(top.cap, 60)} : null, cover:Object.fromEntries(daily.map(({day, p}) => [day, p.ref]))};
}
// 먹은 것: 식사 기록의 사진과 하루 기록의 음식 사진에서 서로 다른 날·서로 다른 음식으로 넷까지, 날짜 차례. 이름을 모르는 음식 사진은 날짜만.
export function pickFoods(meals, {today, from, to, used = new Set()}) {
  const out = [], days = new Set(), names = new Set();
  const rows = arr(meals).filter(m => within(m?.day, from, to) && m.day <= today && cleanRef(m.ref)).sort((a, b) => Number(used.has(a.ref)) - Number(used.has(b.ref)) || Number(!str(a.name, 40)) - Number(!str(b.name, 40)));
  for (const pass of [0, 1]) for (const m of rows) {
    if (out.length >= FOOD_MAX || out.some(o => o.ref === m.ref)) continue;
    if (pass === 0 && days.has(m.day)) continue;
    if (m.name && names.has(m.name)) continue;
    out.push({day:m.day, ref:m.ref, name:str(m.name, 40)}); days.add(m.day); names.add(m.name);
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}
// 경기: 아스날 화면 자료(끝난 경기만) → 우리 점수 먼저. 끝난 줄의 date는 경기가 열린 곳의 날짜라 새벽 경기는 한국보다 하루 이르다.
// 한국 날짜는 ① 다른 경기 줄의 '다음에 볼 것'에 적힌 글('12월 7일 새벽(한국 시간) 토트넘 원정') ② 없으면 평일 저녁 경기(한국은 이튿날 새벽)만 하루 뒤로. 늘 같은 날이거나 이튿날이다.
const US = '아스날';
export function kstDay(m, all = []) {
  if (!DAY_RE.test(m?.date || '') || m.upcoming === true) return m?.date || ''; // 예정 줄의 date는 이미 한국 날짜
  const next = new Date(ms(m.date) + DAY_MS).toISOString().slice(0, 10), vs = String((m.home === US ? m.away : m.home) || '').split(' ')[0];
  if (vs.length >= 2) for (const x of all) for (const line of arr(x?.nextWatch)) for (const hit of String(line).matchAll(/(\d{1,2})월 (\d{1,2})일[^월,.]{0,6}\(한국 시간\) ?([^,.]{0,24})/g)) {
    const day = [m.date, next].find(d => monthNo(d) === Number(hit[1]) && dayNo(d) === Number(hit[2]));
    if (day && hit[3].startsWith(vs)) return day;
  }
  const wd = new Date(ms(m.date)).getUTCDay();
  return wd >= 1 && wd <= 5 ? next : m.date;
}
export function pickGames(matches, {from, to, today}) {
  return arr(matches).map(m => ({m, day:kstDay(m, arr(matches))})).filter(({m, day}) => within(day, from, to) && day <= today && m.upcoming !== true && Number.isInteger(m.homeScore) && Number.isInteger(m.awayScore) && (m.home === US || m.away === US))
    .sort((a, b) => a.day.localeCompare(b.day)).slice(-GAME_MAX).map(({m, day}) => {
      const home = m.home === US, us = home ? m.homeScore : m.awayScore, them = home ? m.awayScore : m.homeScore;
      return {day, score:`${us}:${them}`, vs:str(home ? m.away : m.home, 30), res:us > them ? 'win' : us < them ? 'loss' : 'draw'};
    });
}
export function gamesTitle(games) {
  const n = r => games.filter(g => g.res === r).length;
  return `${US} ${[['win', '승'], ['draw', '무'], ['loss', '패']].map(([r, w]) => (n(r) ? `${n(r)}${w}` : '')).filter(Boolean).join(' ')}`;
}

// 그림을 살펴볼 차례: 날마다 첫 장을 모두 본 뒤 둘째 장… — 사진이 많은 달에도 뒤쪽 날이 살펴보지 못한 채 남지 않는다.
export function lookOrder(photos, {perDay, max}) {
  const count = {};
  return arr(photos).map((p, i) => ({p, i, n:(count[p.day] = (count[p.day] || 0) + 1)})).filter(x => x.n <= perDay).sort((a, b) => a.n - b.n || a.i - b.i).slice(0, max).map(x => x.p);
}

// ---- 서버 답(v:2) + 사진 → 저장할 보고서 ----
export function buildReport({period, answer, photos = [], meals = [], matches = [], edits = {}, now = new Date()}) {
  const r = plain(answer?.report) ? answer.report : {}, today = answer?.today && answer.today < period.to ? answer.today : period.to;
  const moods = plain(r.moods) ? r.moods : {}, cont = new Set(arr(r.cont));
  const month = period.kind === 'month'; // 먹은 것·경기는 달 보고서에만(주는 짧은 모양)
  const eaten = new Set(arr(meals).map(m => m.ref)), items = photos.map(p => ({...p, meal:p.meal || eaten.has(p.ref)}));
  const pics = pickPhotos({items, moods});
  const dishes = items.filter(p => p.kind === 'food' && bigOk(p) && !eaten.has(p.ref)).map(p => ({day:p.day, ref:p.ref, name:p.food || ''}));
  const caps = new Map(items.map(p => [p.ref, p.cap || ''])); // 사진 설명은 그 사진에 붙은 말만 쓴다(AI가 짓지 않음)
  const themes = arr(r.themes).map(th => ({...th, body:arr(th?.body).map(x => (x?.t === 'photo' && x.photo ? {t:'photo', photo:{...x.photo, cap:caps.get(x.photo.ref) || ''}} : x))}));
  const big = new Set([pics.hero?.ref, ...themes.flatMap(t => t.body.map(x => x.photo?.ref))].filter(Boolean));
  const foods = month ? pickFoods([...arr(meals), ...dishes], {today, from:period.from, to:period.to, used:big}) : [];
  // 글을 못 받아도 규칙으로 채운 달력 칸(fill)은 그대로 쓴다.
  const days = Object.fromEntries(Object.entries(plain(r.days) ? r.days : {}).map(([d, w]) => [d, {w, m:moods[d]}]));
  for (const d of cont) days[d] = {...days[d], c:true};
  for (const d of Object.keys(moods)) days[d] = {...days[d], m:moods[d]};
  for (const d of arr(answer?.fill).filter(plain)) days[d.day] = {w:d.word, t:d.text, m:d.mood, c:d.cont === true};
  return cleanReport({v:REPORT_V, made_at:now.toISOString(), today, reason:answer?.reason || '', message:answer?.message || '', titles:r.titles, themes, weeks:[],
    days, asks:answer?.asks, lanes:answer?.lanes, hero:pics.hero, cover:pics.cover, foods, low:items.filter(p => !bigOk(p)).map(p => p.ref),
    games:month ? pickGames(matches, {from:period.from, to:period.to, today}) : [], edits}, period);
}

// ---- 서버에 보낼 것과 받은 것 ----
const KIND_ABOUT = {life:'사람·반려동물', view:'풍경', food:'음식'};
const points = (v, max) => [...String(v || '').replace(/\s+/g, ' ').trim()].slice(0, max).join('');
// AI가 덩어리에 넣을 사진 후보(하루 기록 첨부·원드라이브만, 영수증·갈무리 제외). 넘치면 날마다 돌아가며 고른다. first = 꼭 넣을 것(지금 덩어리의 사진), skip = 뺄 것.
export function aiPhotos(photos, {skip = new Set(), first = []} = {}) {
  const must = new Set(first), rows = arr(photos).filter(p => /^(att|od):/.test(p.ref) && !skip.has(p.ref) && (must.has(p.ref) || bigOk(p))), by = new Map(), out = [], seen = new Set();
  const take = p => { if (p && !seen.has(p.ref) && out.length < AI_PHOTOS_MAX) { seen.add(p.ref); out.push({ref:p.ref, day:p.day, about:points(p.cap || p.food || KIND_ABOUT[p.kind] || '', ABOUT_MAX)}); } };
  for (const ref of must) take(rows.find(p => p.ref === ref));
  for (const p of rows) { if (!by.has(p.day)) by.set(p.day, []); by.get(p.day).push(p); }
  for (let i = 0; out.length < AI_PHOTOS_MAX && [...by.values()].some(l => l.length > i); i++) for (const l of by.values()) take(l[i]);
  return out;
}
// 다시 만들기: 마무리한 덩어리는 그대로 고친 곳에 담아 앞에 두고, 서버에는 keep으로 알려 다시 쓰지 않게 한다. 나머지 덩어리의 고친 곳·차례·뺀 것은 버린다.
export function keepThemes(report, period) {
  const edits = {...report?.edits};
  if (!report) return {edits, keep:[], refs:new Set()};
  const done = applyEdits(report, period).themes.filter(t => t.done);
  for (const k of Object.keys(edits)) if (k.startsWith('t:') || k === 't-order') delete edits[k];
  for (const t of done) edits[themeKey(t.id)] = {title:t.title, body:t.body};
  if (done.length) edits['t-order'] = {order:done.map(t => t.id), drop:[]};
  return {edits, keep:done.slice(0, KEEP_MAX).map(t => ({id:t.id, title:points(t.title, 60)})), refs:new Set(done.flatMap(t => t.body.map(x => x.photo?.ref).filter(Boolean)))};
}
// 덩어리 하나 다시 쓰기 요청의 rewrite 칸. part = 문단 차례(문단만 센다).
export function rewriteAsk(theme, {ask, part = null}, photos) {
  const sent = new Set(photos.map(p => p.ref));
  return {id:theme.id, ask:points(ask, ASK_MAX), title:points(theme.title, 60), text:theme.body.filter(x => x.t === 'text').map(x => x.text).slice(0, PARAS_MAX),
    refs:theme.body.filter(x => x.t === 'photo' && sent.has(x.photo.ref)).map(x => x.photo.ref).slice(0, THEME_PHOTOS_MAX), ...(part === null ? {} : {part})};
}
// 받은 답 → 새 덩어리. 서버에 보내지 않은 사진(폰 사진첩 등)은 AI 답에 없으니 뒤에 그대로 둔다.
export function applyRewrite(theme, got, asked) {
  if (got.part !== undefined) {
    // 문단 하나만: 그 문단만 바꾼다. 그사이 자리가 밀렸으면 보낸 글로 찾고, 그 글이 없어졌으면(고쳤거나 뺌) 덮지 않는다.
    const texts = theme.body.filter(x => x.t === 'text').map(x => x.text), was = asked.text?.[got.part];
    const at = was === undefined || texts[got.part] === was ? got.part : texts.indexOf(was);
    if (at < 0) throw new Error('그 문단이 그사이 바뀌어 다시 쓴 글을 넣지 않았어요.');
    let n = -1;
    return {title:theme.title, body:theme.body.map(x => (x.t === 'text' && ++n === at ? {t:'text', text:got.text} : x))};
  }
  const had = new Map(theme.body.filter(x => x.t === 'photo').map(x => [x.photo.ref, x.photo])), sent = new Set(asked.refs);
  const body = arr(got.body).map(x => { if (x?.t !== 'photo' || !x.photo) return x; const old = had.get(x.photo.ref); return {t:'photo', photo:{...x.photo, cap:old?.cap || '', ...(old?.pos ? {pos:old.pos} : {})}}; }); // 같은 사진은 맞춘 자리도 그대로
  const used = new Set(body.map(x => x.photo?.ref));
  return {title:got.title, body:[...body, ...theme.body.filter(x => x.t === 'photo' && !sent.has(x.photo.ref) && !used.has(x.photo.ref))]};
}
// [다른 사진] 목록: 영수증·화면 갈무리·글자 사진은 뒤로. 차례는 그대로.
export const sortPick = (items, low = []) => { const back = new Set(low), bad = p => back.has(p.ref) || !bigOk(p); return [...items.filter(p => !bad(p)), ...items.filter(bad)]; };

// ---- 그림 자리 계산 ----
export const spanDays = (from, to) => Math.round((ms(to) - ms(from)) / DAY_MS) + 1;
export const xOf = (day, lanes) => (Math.round((ms(day) - ms(lanes.from)) / DAY_MS) + 0.5) / spanDays(lanes.from, lanes.to) * 100;
export function markBox(m, lanes) {
  const from = m.from < lanes.from ? lanes.from : m.from, to = m.to > lanes.to ? lanes.to : m.to;
  return {left:(xOf(from, lanes) + xOf(to, lanes)) / 2, width:spanDays(from, to) / spanDays(lanes.from, lanes.to) * 100};
}
// 같은 줄에서 표시가 서로 덮지 않게 옆으로 미는 폭(px). 폰 폭(하루 약 8px)에서 표시(15px) 사이가 벌어지게 재고, 무리의 가운데는 제 날에 둔다.
// 같은 날 둘이면 -8·+8, 하루 차이면 -4·+4. 범위(투표 며칠)는 폭이 있어 그대로 둔다.
const DAY_PX = 8, MARK_PX = 16;
export function markShift(marks) {
  const out = marks.map(() => 0), list = marks.map((m, i) => ({i, x:((ms(m.from) + ms(m.to)) / 2 / DAY_MS) * DAY_PX, half:Math.max(MARK_PX, spanDays(m.from, m.to) * DAY_PX) / 2})).sort((a, b) => a.x - b.x || a.i - b.i);
  for (let a = 0; a < list.length;) {
    let b = a; const at = [0];
    while (b + 1 < list.length) { const need = at.at(-1) + list[b].half + list[b + 1].half, real = list[b + 1].x - list[a].x; if (real >= need) break; at.push(need); b++; }
    if (b > a) { const own = list.slice(a, b + 1), mid = own.reduce((n, o, k) => n + (o.x - own[0].x - at[k]), 0) / own.length; own.forEach((o, k) => { out[o.i] = Math.round(at[k] + mid - (o.x - own[0].x)); }); }
    a = b + 1;
  }
  return out;
}
export function markLabel(m, month) {
  const head = monthNo(m.from) === month ? '' : `${monthNo(m.from)}/`;
  return `${head}${dayNo(m.from)}${m.to > m.from ? `–${monthNo(m.to) === monthNo(m.from) ? '' : monthNo(m.to) + '/'}${dayNo(m.to)}` : ''}`;
}
export const MARK_NAME = Object.freeze({ok:'합의', no:'결렬', vote:'투표', done:'체결·종료'});
const full = day => `${monthNo(day)}월 ${dayNo(day)}일`;
// 그림 속 오늘(점선). 서버가 준 날을 쓰고, 그 칸이 없는 옛 보고서는 만든 날(today)로 본다.
export const laneNow = (lanes, today) => lanes.now ?? (today >= lanes.from && today < lanes.to ? today : '');
// 기간은 보고서의 기간 그대로 쓰고(요청 4878: 주가 8일처럼 읽히던 것), 그림이 그보다 넓으면 괄호로 따로 적는다.
export function lanesNote(lanes, today, period = null) {
  const wider = period && (lanes.from < period.from || lanes.to > period.to);
  const out = [period ? `${full(period.from)}부터 ${full(period.to)}까지${wider ? `(그림은 ${full(lanes.from)}~${full(lanes.to)})` : ''}` : `${full(lanes.from)}부터 ${full(lanes.to)}까지`], bits = [];
  if (lanes.together) bits.push(`초록 세로줄이 ${native(lanes.together.n)} 곳이 합의한 날`);
  if (laneNow(lanes, today)) bits.push('세로 점선이 오늘');
  if (bits.length) out.push(bits.join(', '));
  return out.join(' · ');
}
// 달력: 앞 빈 칸 수 + 날마다. 앞날은 흐리게.
export function calendarCells(period, report, today) {
  const count = spanDays(period.from, period.to);
  return {lead:seoulParts(period.from).weekday, days:Array.from({length:count}, (_, i) => new Date(ms(period.from) + i * DAY_MS).toISOString().slice(0, 10))
    .map(day => ({day, n:dayNo(day), word:report?.days[day]?.w || '', ref:day <= today ? report?.cover[day] || '' : '', mood:day <= today ? report?.days[day]?.m || '' : '', future:day > today, cont:!!report?.days[day]?.c}))};
}
export function heroLabel(period, today) {
  const p = seoulParts(period.from), name = period.kind === 'month' ? `${p.year}년 ${p.month + 1}월` : `${period.name} · ${period.range}`;
  if (period.kind === 'week') return name;
  return today >= period.from && today < period.to ? `${name} · ${dayNo(today)}일까지` : name;
}
export const dayName = dayLabel;

// ---- 노트 본문(찾기·내보내기에 쓰이는 같은 글) + 사람이 덧붙인 글 지키기 ----
const t = (text, marks) => ({type:'text', text, ...(marks ? {marks} : {})});
// 글 속 줄바꿈은 편집기의 줄바꿈 마디(hard_break)로 담는다 — 글자 안의 줄바꿈 문자는 노트가 지운다(ed-schema.mjs).
const para = (text, strong = false) => ({type:'paragraph', attrs:{style:'body2'}, ...(text ? {content:text.split('\n').flatMap((line, i) => [...(i ? [{type:'hard_break'}] : []), ...(line ? [t(line, strong ? [{type:'strong'}] : null)] : [])])} : {})});
export function reportNodes(made, period) {
  if (!made) return [];
  const report = applyEdits(made, period);
  const out = [];
  if (report.head) out.push(para(report.head, true));
  if (report.sub) out.push(para(report.sub));
  for (const l of report.lanes?.lanes || []) out.push(para(`${l.name}: ${l.status}`));
  for (const th of report.themes) { if (th.title) out.push(para(th.title, true)); for (const x of th.body) if (x.t === 'text') out.push(para(x.text)); if (th.more) out.push(para(th.more)); }
  for (const [d, v] of Object.entries(report.days).sort(([a], [b]) => a.localeCompare(b))) if (v.t) out.push(para(`${dayLabel(d)} ${v.t}`));
  for (const a of report.asks) if (a.answer) out.push(para(`${a.title} ${a.answer}`));
  for (const q of report.quotes) out.push(para(`${dayLabel(q.day)} “${q.text}”`));
  return out;
}
// 지금 노트 본문에서 사람이 쓴 마디만(만든 것의 지문과 맞는 마디·빈 줄·'내가 덧붙인 것' 머리를 뺌).
export function humanNodes(note) {
  const content = docContent(note?.doc) ?? textContent(note?.raw_text), queue = new Map();
  for (const [, sig] of reviewOf(note)?.blocks || []) queue.set(sig, (queue.get(sig) || 0) + 1);
  const out = [];
  for (const n of content || []) {
    if (!plain(n)) continue;
    const sig = nodeSig(n), left = queue.get(sig) || 0;
    if (left > 0) { queue.set(sig, left - 1); continue; }
    if (!nodeText(n).trim() && !/image|photo|file|video|table|hr|rule/i.test(n.type || '') && !JSON.stringify(n).includes('"image"')) continue;
    if (nodeText(n).trim() === REVIEW_MINE) continue;
    out.push(n);
  }
  return out;
}
export function reportDoc(report, human = [], period = null) {
  const made = [...reportNodes(report, period), para(REVIEW_MINE, true)], tail = human.length ? [] : [para('')];
  return {doc:{v:'ed1', doc:{type:'doc', content:[...made, ...human, ...tail]}}, blocks:[...made, ...tail].map(n => ['rep', nodeSig(n)])};
}
export const reportOf = note => { const meta = reviewOf(note); return meta ? cleanReport(note.metadata.review.report, reviewPeriod(meta.kind, meta.from)) : null; };
// 하루 횟수 표시(서버가 오늘 합계로 센다, ai-assist review_report): 만들기 전에 하나 올린다.
export function nextRuns(raw, today) {
  const n = plain(raw) && raw.day === today && Number.isInteger(raw.n) && raw.n > 0 ? raw.n : 0;
  return {day:today, n:n + 1};
}
