// 텔레그램 봇 기능 'life'(생활: 습관·식물). 설계 docs/design/tg-bot-commands.md 2.4절·10절 2·8·12번, 약속 docs/design/tg-bot-build.md 3절.
// - 습관: `근력` `음주 조금` `달리기 5.2 28:30` `식사 점심`(다음 줄부터 영양 표) `습관`(이번 주). 앞에 날짜(`어제 근력`).
//   명령 풀기는 commands.mjs parseHabit, 저장은 DB 도구 tgb_habit_set 하나 — 앱이 적는 표·칸 그대로다(DB 20261226040000).
//   습관은 앱의 습관 설정에서 찾는다: 이름이 명령과 같은 습관, 없으면 그 모양(근력 = 무게, 음주, 달리기 = 거리, 식사)의 습관이 하나일 때만.
//   걷기는 받지 않는다. 같은 날 이미 있으면 [더하기] [바꾸기]를 묻고, 누른 때 판이 그대로일 때만 쓴다.
//   붙여 넣은 영양 표는 앱의 풀기 규칙(life-app-copies.mjs)으로 칸 이름·숫자 범위를 보고, 한 줄이라도 못 읽으면 아무것도 적지 않는다.
// - 식물: 사진 → 동작 'life.plantPhoto'(data.files) → 최근 식물 6개·[다른 식물]·[새 식물]. 고르기 전에는 파일 번호만 들고 있고 받지도 올리지도 않는다.
//   고른 뒤: files.mjs로 그 식물 노트에 붙이고(앱의 첨부 길) 찍은 날 기록(tgb_plant_record_add)에 넣는다. 찍은 날을 모르면 보낸 날로 넣고 알린다.
// - 되돌리기: 방금 새로 만든 것만 record.undo(tgb_undo)로. 이미 있던 값을 더하거나 바꾼 것은 단추 없이 앱에서 고치게 알린다.
// - 생활은 운영자 기능이다. 허용 확인은 DB 도구가 한다(NOT_ALLOWED) — 이 파일은 그 답을 그대로 알린다.
// - 로그를 남기지 않는다(본문·이름·파일 이름 없음). AI를 부르지 않는다.
import { parseHabit } from '../commands.mjs';
import { openPath } from '../open-path.mjs';
import { parseMealPaste, pasteTotalDiff, parseDuration, exifTakenAt, stepsValue } from '../life-app-copies.mjs';

// 시험·합치기 전 자리: files.mjs(7-browse 갈래)가 아직 없으면 식물 사진은 '준비 중'으로 답한다.
export const deps = { loadFiles: () => import('../files.mjs') };

const KST = 9 * 3600000;
const BUTTON_BYTES = 1800; // 단추 자료 상한 2 KB(DB) 안쪽
const PHOTO_BYTES = 8 * 1024 * 1024; // files.mjs 올리기 상한과 같다
const PLANT_BUTTONS = 6, PLANT_MORE = 12, CAPTION_MAX = 300, FILES_MAX = 10;
const SHAPE_OF = { 근력: 'sets', 음주: 'drink', 달리기: 'distance', 식사: 'meal' };
const SLOT_ID = { 아침: 'breakfast', 점심: 'lunch', 저녁: 'dinner', 간식: 'snack', 하루: 'day' };
const SLOT_NAME = { breakfast: '아침', lunch: '점심', dinner: '저녁', snack: '간식', day: '하루' };
const DRINK_NAME = ['', '조금', '적당히', '많이'];
const MODE_WORD = { 더하기: 'add', 바꾸기: 'replace' };
const FAIL = {
  LOCKED: '잠겨 있어요. 앱에서 잠금을 푼 뒤 다시 보내 주세요.',
  NOT_ALLOWED: '이 연결에서는 쓸 수 없는 기능이에요.',
  AREA_OFF: '이 연결에서는 쓸 수 없는 기능이에요.',
  CHANGED: '그사이 기록이 바뀌었어요. 아무것도 적지 않았어요. 다시 보내 주세요.',
  RATE_LIMITED: '잠시 뒤에 다시 보내 주세요.',
  NOT_READY: '아직 준비 중인 기능이에요.',
  NOT_FOUND: '찾지 못했어요. 앱에서 확인해 주세요.',
  BAD_INPUT: '적을 수 없는 값이에요. 아무것도 적지 않았어요.',
  UNKNOWN: '확인 못 했어요. 저장됐는지 앱에서 확인해 주세요.',
};
const failText = code => FAIL[code] || '저장하지 못했어요.';
const out = r => r?.data?.result ?? r?.data ?? {};
const bytes = v => new TextEncoder().encode(JSON.stringify(v)).length;
const seoulDay = ms => new Date(ms + KST).toISOString().slice(0, 10);
const nowMs = ctx => { const n = ctx.now(); return n instanceof Date ? n.getTime() : Number(n); };
const md = day => `${+day.slice(5, 7)}/${+day.slice(8)}`;
const dayText = (day, today) => (day === today ? '오늘' : md(day));
const tidy = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const f1 = v => String(Math.round(v * 10) / 10);
// 끼니를 안 썼을 때: 오늘은 지금 시각(앱 slotByHour와 같은 구간), 지난 날은 '하루'.
const slotByHour = h => (h < 4 ? 'snack' : h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 21 ? 'dinner' : 'snack');

// ---------- 습관 찾기 ----------
// 이름이 같은 습관(빈칸·대소문자 무시) → 없으면 그 모양의 습관. 둘 이상이면 만들지 않는다.
export function pickTrack(tracks, habit) {
  const key = v => tidy(v).replace(/\s+/g, '').toLowerCase();
  const named = (tracks || []).filter(t => key(t.name) === key(habit));
  if (named.length === 1) return { track: named[0] };
  if (named.length > 1) return { many: named };
  const shaped = (tracks || []).filter(t => t.shape === SHAPE_OF[habit]);
  if (shaped.length === 1) return { track: shaped[0] };
  return shaped.length ? { many: shaped } : { none: true };
}

// 붙여 넣은 영양 표 → 기록 줄 items. 표가 아니거나 한 줄이라도 못 읽으면 { error }(아무것도 만들지 않는다).
export function mealItems(body) {
  const got = parseMealPaste(String(body ?? '').slice(0, 8000));
  if (!got) return { error: '영양 표를 읽지 못했어요. 메뉴·칼로리·탄수화물·단백질·지방 칸 이름이 있는 표를 다음 줄에 붙여 주세요. 아무것도 적지 않았어요.' };
  if (got.over) return { error: `음식은 한 번에 15줄까지예요(${got.rows.length + got.over}줄). 아무것도 적지 않았어요.` };
  const bad = got.rows.filter(r => r.bad);
  if (bad.length) return { error: `숫자를 못 읽은 줄이 있어요: ${bad.map(r => r.item.name).join(', ')}. 아무것도 적지 않았어요. 표를 고쳐 다시 보내거나 앱에서 적어 주세요.` };
  const items = got.rows.map(r => ({ name: r.item.name, amount: r.item.amount, kcal: r.item.kcal, carb_g: r.item.carb_g, protein_g: r.item.protein_g, fat_g: r.item.fat_g }));
  return { items, diff: pasteTotalDiff(items, got.total) };
}

// parseHabit 결과 + 습관 → DB 도구 입력의 값 칸. 틀리면 { error }.
function habitValue(p, track, hour) {
  const words = tidy(p.note).split(' ').filter(Boolean);
  let mode = null;
  if (MODE_WORD[words.at(-1)]) mode = MODE_WORD[words.pop()];
  const rest = words.join(' ');
  if (track.shape === 'steps') return { error: '걷기는 폰에서 저절로 들어오는 값이라 여기서 적지 않아요.' };
  if (p.habit === '근력') {
    if (track.shape !== 'sets' && track.shape !== 'check') return { error: `'${track.name}'은(는) 이 명령으로 적을 수 없어요. 앱에서 적어 주세요.` };
    if (rest) return { error: '근력은 `근력` 또는 `어제 근력`처럼만 써 주세요.' };
    return { mode, value: {}, say: '한 날로 표시' };
  }
  if (p.habit === '음주') {
    if (track.shape !== 'drink') return { error: `'${track.name}'은(는) 이 명령으로 적을 수 없어요. 앱에서 적어 주세요.` };
    if (p.error === 'level' || !p.levelNo || rest) return { error: '`음주 조금` · `음주 적당히` · `음주 많이` 가운데 하나로 써 주세요.' };
    return { mode, value: { num: p.levelNo }, say: DRINK_NAME[p.levelNo] };
  }
  if (p.habit === '달리기') {
    if (track.shape !== 'distance') return { error: `'${track.name}'은(는) 이 명령으로 적을 수 없어요. 앱에서 적어 주세요.` };
    if (p.error === 'km' || !(p.km > 0)) return { error: '`달리기 5.2`처럼 거리(km)를 써 주세요.' };
    const m = /^(\d{1,3})\s*분$/.exec(rest), seconds = rest ? (m ? parseDuration(m[1]) : parseDuration(rest)) : null;
    if (rest && !seconds) return { error: '시간은 `28:30`이나 `30분`처럼 써 주세요.' };
    return { mode, value: { distance: p.km, ...(seconds ? { seconds } : {}) }, needTime: !seconds, say: `${f1(p.km)}km` };
  }
  if (p.habit === '식사') {
    if (track.shape !== 'meal') return { error: `'${track.name}'은(는) 이 명령으로 적을 수 없어요. 앱에서 적어 주세요.` };
    let slot = p.meal ? SLOT_ID[p.meal] : null, tail = rest;
    if (!slot && p.error === 'meal') {
      const [first = '', ...more] = tidy(p.note).split(' ').filter(Boolean);
      if (MODE_WORD[more.at(-1)]) mode = MODE_WORD[more.pop()];
      if (SLOT_ID[first]) { slot = SLOT_ID[first]; tail = more.join(' '); }
      else if (!first || MODE_WORD[first]) { if (MODE_WORD[first]) mode = MODE_WORD[first]; slot = p.past ? 'day' : slotByHour(hour); tail = ''; }
      else return { error: '끼니는 아침 · 점심 · 저녁 · 간식 · 하루 가운데 하나로 써 주세요.' };
    }
    if (tail) return { error: '`식사 점심`처럼 쓰고, 영양 표는 다음 줄부터 붙여 주세요.' };
    const meal = mealItems(p.body);
    if (meal.error) return { error: meal.error };
    const kcal = meal.items.reduce((s, it) => s + num(it.kcal), 0);
    const diff = meal.diff.length ? '\n붙여 넣은 합계와 줄을 더한 값이 달라요. 앱에서 확인해 주세요.' : '';
    return { mode, value: { slot, items: meal.items }, say: `${SLOT_NAME[slot]} ${meal.items.length}줄 · ${Math.round(kcal).toLocaleString('ko-KR')}kcal`, extra: diff };
  }
  return { error: '모르는 습관이에요.' };
}

// ---------- 습관 적기 ----------
const habitUrl = ctx => ctx.appUrl(openPath('habit'));

async function writeHabit(ctx, job) {
  // job = { track, name, day, mode, value, say, extra, base?, count? }
  const args = { track_id: job.track, day: job.day, mode: job.mode || 'new', ...job.value };
  if (args.mode !== 'new') { args.base_version = job.base; if (job.count != null) args.base_count = job.count; }
  const r = await ctx.tool('tgb_habit_set', args);
  if (!r.ok) return { text: failText(r.code) };
  const d = out(r), today = seoulDay(nowMs(ctx)), when = dayText(job.day, today);
  if (d.exists) return askExisting(ctx, job, d, when);
  const head = `${job.name} ${job.say} · ${when}`;
  if (d.fresh) {
    return { text: `${head} 적었어요.${job.extra || ''}`,
      record: { kind: 'habit', id: d.id, version: d.version, title: job.name, url: habitUrl(ctx), undo: { tool: 'tgb_undo', args: { kind: 'habit', id: d.id, day: job.day, version: d.version } } } };
  }
  const did = d.action === 'add' ? '더했어요' : '바꿨어요';
  return { text: `${head} ${did}.${job.extra || ''}\n되돌리려면 앱에서 고쳐 주세요.`, buttons: [[{ label: '앱에서 열기', url: habitUrl(ctx) }]] };
}

// 같은 날 이미 있음 → [더하기] [바꾸기](모양마다 뜻이 있는 것만). 단추 자료가 너무 크면 낱말로 다시 보내게 한다.
function askExisting(ctx, job, d, when) {
  const shape = job.shape, v = job.value;
  const modes = [];
  let now = '이미 기록이 있어요';
  if (shape === 'drink') {
    const cur = Math.round(num(d.check?.num)), curName = DRINK_NAME[cur >= 1 && cur <= 3 ? cur : 2];
    if (cur === v.num) return { text: `${job.name} · ${when}은 이미 '${curName}'(으)로 적혀 있어요.` };
    now = `이미 '${curName}'(으)로 적혀 있어요`; modes.push('replace');
  } else if (shape === 'sets' || (shape === 'check' && !Object.keys(v).length)) {
    return { text: `${job.name} · ${when}은 이미 한 날로 표시돼 있어요.` };
  } else if (shape === 'distance') {
    now = `이미 ${num(d.count)}번 적혀 있어요`; modes.push('add', 'replace');
  } else if (shape === 'meal') {
    now = '그날 같은 끼니(또는 하루치)가 이미 적혀 있어요'; modes.push('add', 'replace');
  } else modes.push('replace');
  const wanted = job.asked && modes.includes(job.asked) ? job.asked : null;
  const next = mode => ({ t: job.track, n: job.name, s: shape, d: job.day, m: mode, b: d.version, c: shape === 'distance' || shape === 'meal' ? num(d.count) : null, v, y: job.say });
  if (wanted) return writeHabit(ctx, { ...job, mode: wanted, base: d.version, count: next(wanted).c, asked: null });
  const label = { add: '더하기', replace: '바꾸기' };
  if (modes.some(m => bytes(next(m)) > BUTTON_BYTES)) {
    return { text: `${job.name} · ${when}: ${now}. 내용이 길어 단추를 만들 수 없어요. 첫 줄 끝에 ${modes.map(m => `\`${label[m]}\``).join(' 또는 ')}를 붙여 다시 보내 주세요. 아직 아무것도 적지 않았어요.` };
  }
  return { text: `${job.name} · ${when}: ${now}. 어떻게 할까요? (${job.say})`,
    buttons: [modes.map(m => ({ label: label[m], action: 'life.habitSet', data: next(m) }))] };
}

async function habitCommand(ctx, cmd) {
  const ms = nowMs(ctx), p = parseHabit(cmd, ms);
  if (p.error === 'not_habit') return { text: '모르는 습관 명령이에요.' };
  if (p.error === 'date') return { text: '날짜를 알아듣지 못했어요. `어제 근력`이나 `12/23 근력`처럼 써 주세요. 아무것도 적지 않았어요.' };
  if (p.future) return { text: '앞날에는 적을 수 없어요. 아무것도 적지 않았어요.' };
  const list = await ctx.tool('tgb_habits_week', { from: p.date, to: p.date });
  if (!list.ok) return { text: failText(list.code) };
  const found = pickTrack(out(list).tracks, p.habit);
  if (found.none) return { text: `'${p.habit}' 습관이 없어요. 앱의 생활 › 습관에서 먼저 만들어 주세요.`, buttons: [[{ label: '앱에서 열기', url: habitUrl(ctx) }]] };
  if (found.many) return { text: `'${p.habit}'에 맞는 습관이 여럿이에요(${found.many.map(t => t.name).join(', ')}). 아무것도 적지 않았어요. 앱에서 적어 주세요.` };
  const t = found.track, hour = new Date(ms + KST).getUTCHours(), val = habitValue(p, t, hour);
  if (val.error) return { text: val.error };
  const job = { track: t.id, name: t.name, shape: t.shape, day: p.date, value: val.value, say: val.say, extra: val.extra, asked: val.mode };
  if (val.needTime) {
    return { text: `${t.name} ${val.say} · 걸린 시간을 써 주세요(예: 28:30 또는 30분). 아직 적지 않았어요.`,
      expect: { action: 'life.runTime', data: { t: job.track, n: job.name, d: job.day, km: val.value.distance, a: val.mode } } };
  }
  return writeHabit(ctx, job);
}

// ---------- 이번 주 모습 ----------
export function weekText(d) {
  const days = [];
  for (let ms = Date.parse(`${d.from}T00:00:00Z`); ms <= Date.parse(`${d.to}T00:00:00Z`); ms += 86400000) days.push(new Date(ms).toISOString().slice(0, 10));
  const lines = [`이번 주 습관 (${md(d.from)}~${md(d.to)})`];
  for (const t of d.tracks || []) {
    const checks = new Map((d.checks || []).filter(c => c.track_id === t.id).map(c => [c.day, c]));
    const entries = (d.entries || []).filter(e => e.track_id === t.id);
    // 동그라미와 글이 같은 날을 센다. 기본은 '했음' 줄이 있는 날, 거리·식사·걷기는 앱 카드처럼 기록이 있는 날(아래에서 바꾼다):
    // 앱에서 기록 줄을 지워도 그날 '했음' 줄은 남는다.
    let on = checks;
    let tail = `${checks.size}일`;
    if (t.shape === 'drink') tail = days.filter(day => checks.has(day)).map(day => { const n = Math.round(num(checks.get(day).num)); return `${md(day)} ${DRINK_NAME[n >= 1 && n <= 3 ? n : 2]}`; }).join(', ') || '마신 날 없음';
    else if (t.shape === 'distance') {
      // 등산(sport 'hike')은 거리가 없다: 달리기·수영의 번·km에 섞지 않고 횟수·합친 시간으로 따로 보인다.
      const hikes = entries.filter(e => e.data?.sport === 'hike'), far = entries.filter(e => e.data?.sport !== 'hike');
      // 앱 카드와 같이 기록 줄이 있는 날을 센다(하루 두 번 뛰어도 1).
      const runDays = new Set(far.map(e => e.day)).size;
      on = new Set(entries.map(e => e.day));
      const min = Math.round(hikes.reduce((s, e) => s + num(e.data?.seconds), 0) / 60);
      tail = [far.length || !hikes.length ? `${runDays}번 · ${f1(far.reduce((s, e) => s + num(e.data?.meters), 0) / 1000)}km` : '',
        hikes.length ? `등산 ${hikes.length}번 ${[min >= 60 ? `${Math.floor(min / 60)}시간` : '', min % 60 ? `${min % 60}분` : ''].filter(Boolean).join(' ')}` : ''].filter(Boolean).join(' · ');
    }
    else if (t.shape === 'meal') {
      const by = new Map();
      for (const e of entries) if (e.data?.items?.length) by.set(e.day, (by.get(e.day) || 0) + e.data.items.reduce((s, it) => s + num(it.kcal), 0));
      on = by;
      tail = by.size ? `적은 날 ${by.size}일 · 하루 평균 ${Math.round([...by.values()].reduce((a, b) => a + b, 0) / by.size).toLocaleString('ko-KR')}kcal` : '적은 날 없음';
    } else if (t.shape === 'steps' || t.fields?.number_unit) {
      // 걷기는 날마다 앱의 stepsValue(기록 줄이 먼저, 없으면 손으로 적은 '했음' 숫자). 그 밖의 숫자 습관은 '했음' 줄의 숫자. 0도 앱처럼 적은 값이다.
      const byDay = new Map(entries.map(e => [e.day, e]));
      const has = v => v != null && v !== '' && Number.isFinite(Number(v));
      const value = day => (t.shape === 'steps' ? stepsValue(byDay.get(day), checks.get(day))?.steps : checks.get(day)?.num);
      const known = days.filter(day => has(value(day))), steps = known.map(day => Number(value(day)));
      if (t.shape === 'steps') on = new Set(known);
      tail = steps.length ? `${steps.length}일 · 평균 ${Math.round(steps.reduce((a, b) => a + b, 0) / steps.length).toLocaleString('ko-KR')}${t.fields?.number_unit || '보'}` : '기록 없음';
    }
    lines.push(`${t.name} ${days.map(day => (on.has(day) ? '●' : '○')).join('')} ${tail}`);
  }
  if (lines.length === 1) lines.push('습관이 없어요. 앱의 생활 › 습관에서 만들어 주세요.');
  return lines.join('\n');
}

async function weekCommand(ctx) {
  const r = await ctx.tool('tgb_habits_week', {});
  if (!r.ok) return { text: failText(r.code) };
  return { text: weekText(out(r)), buttons: [[{ label: '앱에서 열기', url: habitUrl(ctx) }]] };
}

// ---------- 식물 ----------
const plantUrl = (ctx, note = null) => ctx.appUrl(openPath('plant', note));
const plantName = p => tidy(p?.title) || '이름 없는 식물';
// 고르기 전에 들고 있는 것: 파일 번호와 종류만(이름·크기·바이트 없음). 설명 글은 코멘트로 쓸 앞부분만.
export function holdFiles(files, caption, at) {
  const list = (Array.isArray(files) ? files : []).filter(f => f && typeof f.fileId === 'string' && f.fileId).map(f => ({ f: f.fileId, k: f.kind === 'document' ? 'd' : 'p' }));
  const hold = { files: list.slice(0, FILES_MAX), memo: [...tidy(caption)].slice(0, CAPTION_MAX).join(''), at: at || null };
  while (hold.files.length > 1 && bytes({ ...hold, note: '00000000-0000-0000-0000-000000000000', v: '2026-01-01T00:00:00.000000+00:00', n: 'x'.repeat(60) }) > BUTTON_BYTES) hold.files.pop();
  return { hold, dropped: list.length - hold.files.length };
}
const pickData = (hold, p) => ({ ...hold, note: p.id, v: p.version, n: [...plantName(p)].slice(0, 40).join('') });

async function plantStart(ctx, files, caption, at) {
  const { hold, dropped } = holdFiles(files, caption, at);
  if (!hold.files.length) return { text: '사진을 보내면 식물 기록에 넣을 수 있어요.' };
  const r = await ctx.tool('tgb_plants_list', { limit: 30 });
  if (!r.ok) return { text: failText(r.code) };
  const d = out(r);
  if (!d.ready) return { text: '식물 폴더가 아직 없어요. 앱의 생활 › 식물에서 식물을 하나 넣은 뒤 다시 보내 주세요. 사진은 저장하지 않았어요.', buttons: [[{ label: '앱에서 열기', url: plantUrl(ctx) }]] };
  const plants = d.plants || [];
  const rows = plants.slice(0, PLANT_BUTTONS).map(p => [{ label: plantName(p), action: 'life.plantPick', data: pickData(hold, p) }]);
  const tail = [];
  if (plants.length > PLANT_BUTTONS) tail.push({ label: '다른 식물', action: 'life.plantMore', data: hold });
  tail.push({ label: '새 식물', action: 'life.plantNew', data: hold });
  rows.push(tail);
  const cut = dropped ? `\n한 번에 ${hold.files.length}장까지 넣어요. 나머지 ${dropped}장은 다시 보내 주세요.` : '';
  return { text: `사진 ${hold.files.length}장을 어느 식물에 넣을까요? 고르기 전에는 저장하지 않아요.${cut}`, buttons: rows };
}

async function plantMore(ctx, data) {
  const r = await ctx.tool('tgb_plants_list', { limit: 30 });
  if (!r.ok) return { text: failText(r.code) };
  const plants = (out(r).plants || []).slice(PLANT_BUTTONS, PLANT_BUTTONS + PLANT_MORE);
  const hold = { files: data.files, memo: data.memo, at: data.at };
  return { text: '식물을 고르거나 이름을 써 주세요.',
    buttons: [...plants.map(p => [{ label: plantName(p), action: 'life.plantPick', data: pickData(hold, p) }]), [{ label: '새 식물', action: 'life.plantNew', data: hold }]],
    expect: { action: 'life.plantFind', data: hold } };
}

async function plantFind(ctx, data) {
  const q = tidy(data.input?.raw).toLowerCase();
  const hold = { files: data.files, memo: data.memo, at: data.at };
  if (!q || data.input?.forwarded) return { text: '식물 이름을 알아듣지 못했어요. 사진은 저장하지 않았어요.' };
  const r = await ctx.tool('tgb_plants_list', { limit: 50 });
  if (!r.ok) return { text: failText(r.code) };
  const plants = out(r).plants || [], key = v => plantName(v).toLowerCase();
  const exact = plants.filter(p => key(p) === q), near = exact.length ? exact : plants.filter(p => key(p).includes(q));
  if (near.length === 1) return plantPick(ctx, pickData(hold, near[0]));
  if (!near.length) return { text: '그 이름의 식물을 찾지 못했어요. 사진은 저장하지 않았어요.', buttons: [[{ label: '새 식물', action: 'life.plantNew', data: hold }]] };
  return { text: '어느 식물인가요?', buttons: near.slice(0, PLANT_BUTTONS).map(p => [{ label: plantName(p), action: 'life.plantPick', data: pickData(hold, p) }]) };
}

// 사진 한 장의 찍은 날(서울 날짜) — '파일로 보내기'(document)만 파일 안 찍은 때가 남는다. 텔레그램 '사진'은 지워져 있어 모름(null).
async function takenDay(ctx, file) {
  if (file.k !== 'd') return null;
  const got = await ctx.file(file.f, PHOTO_BYTES);
  if (!got?.ok || !got.bytes) return null;
  const b = got.bytes instanceof Uint8Array ? got.bytes : new Uint8Array(got.bytes);
  const iso = exifTakenAt(b.buffer.slice(b.byteOffset, b.byteOffset + Math.min(b.byteLength, 256 * 1024)));
  return iso ? seoulDay(Date.parse(iso)) : null;
}

async function plantPick(ctx, data) {
  let api;
  try { api = await deps.loadFiles(); } catch { api = null; }
  if (typeof api?.attachToRecord !== 'function') return { text: `${failText('NOT_READY')} 사진은 저장하지 않았어요.` };
  const today = seoulDay(nowMs(ctx)), sent = data.at && Number.isFinite(Date.parse(data.at)) ? seoulDay(Date.parse(data.at)) : today;
  const sentDay = sent > today ? today : sent;
  let version = data.v, unknown = 0;
  const done = [], fails = [];
  for (const file of data.files || []) {
    const taken = await takenDay(ctx, file);
    const got = await api.attachToRecord(ctx, { kind: 'note', id: data.note, baseVersion: version, file: { fileId: file.f, kind: file.k === 'd' ? 'document' : 'photo' } });
    if (!got?.ok || !got.attachment?.fileId) { fails.push(got?.code || 'UNKNOWN'); if (got?.code === 'UNKNOWN') break; continue; }
    version = got.version || version;
    const day = taken && taken <= today ? taken : sentDay;
    if (!taken || taken > today) unknown++;
    done.push({ id: got.attachment.fileId, day });
  }
  const total = (data.files || []).length;
  if (!done.length) return { text: `사진을 올리지 못했어요(${total}장). ${failLine(fails)}` };
  // 찍은 날마다 기록 하나(최신 날 먼저). 설명 글은 가장 최근 날 기록의 코멘트.
  const groups = [...new Set(done.map(p => p.day))].sort().reverse().map(day => ({ day, photos: done.filter(p => p.day === day).map(p => p.id) }));
  const saved = [], last = { rec: null };
  for (const [i, g] of groups.entries()) {
    const r = await ctx.tool('tgb_plant_record_add', { note_id: data.note, day: g.day, photos: g.photos, ...(i === 0 && data.memo ? { memo: data.memo } : {}) });
    if (!r.ok) { fails.push(r.code); if (r.code === 'UNKNOWN') break; continue; }
    const d = out(r);
    saved.push(`${md(g.day)} ${g.photos.length}장${d.action === 'none' ? '(이미 있음)' : ''}`);
    if (d.action !== 'none') last.rec = d;
  }
  if (!saved.length) return { text: `사진은 식물 노트에 붙였지만 기록에 넣지 못했어요. ${failLine(fails)} 앱에서 확인해 주세요.`, buttons: [[{ label: '앱에서 열기', url: plantUrl(ctx, data.note) }]] };
  const lines = [`식물 기록에 넣었어요 · ${data.n}`, saved.join(' · ')];
  if (unknown) lines.push(`찍은 날을 알 수 없는 ${unknown}장은 보낸 날(${md(sentDay)})로 넣었어요. '파일로 보내기'로 보내면 찍은 날이 남아요.`);
  if (fails.length) lines.push(`${total}장 가운데 ${done.length}장 올림. ${failLine(fails)}`);
  const one = groups.length === 1 && saved.length === 1 && last.rec?.fresh;
  if (!one && last.rec) lines.push('되돌리려면 앱에서 고쳐 주세요.');
  const reply = { text: lines.join('\n') };
  if (one) reply.record = { kind: 'plant_record', id: last.rec.id, version: last.rec.version, title: data.n, url: plantUrl(ctx, data.note), undo: { tool: 'tgb_undo', args: { kind: 'plant_record', id: last.rec.id, version: last.rec.version } } };
  else reply.buttons = [[{ label: '앱에서 열기', url: plantUrl(ctx, data.note) }]];
  return reply;
}
function failLine(codes) {
  const c = [...new Set(codes)];
  if (!c.length) return '';
  if (c.includes('TOO_LARGE')) return '너무 큰 사진이 있어요(8MB까지).';
  if (c.includes('DRIVE_NOT_CONNECTED')) return '드라이브 연결을 앱에서 확인해 주세요.';
  return failText(c[0]);
}

const plantNew = data => ({ text: '어떤 식물인가요?', buttons: [[
  { label: '내 식물', action: 'life.plantKind', data: { files: data.files, memo: data.memo, at: data.at, seen: false } },
  { label: '길에서 본 식물', action: 'life.plantKind', data: { files: data.files, memo: data.memo, at: data.at, seen: true } }]] });
const plantKind = data => ({ text: '식물 이름을 써 주세요. 아직 저장하지 않았어요.', expect: { action: 'life.plantName', data: { files: data.files, memo: data.memo, at: data.at, seen: data.seen === true } } });

async function plantNameGiven(ctx, data) {
  const input = data.input || {};
  const title = tidy(String(input.raw ?? '').split('\n')[0]);
  if (!title || input.forwarded || [...title].length > 60) return { text: '식물 이름을 알아듣지 못했어요(60자까지). 사진은 저장하지 않았어요.' };
  const r = await ctx.tool('tgb_plant_add', { title, ...(data.seen ? { seen: true } : {}) });
  if (!r.ok) return { text: failText(r.code) };
  const d = out(r);
  if (d.reason === 'no_folder') return { text: '식물 폴더가 아직 없어요. 앱의 생활 › 식물에서 먼저 식물을 하나 넣어 주세요. 사진은 저장하지 않았어요.', buttons: [[{ label: '앱에서 열기', url: plantUrl(ctx) }]] };
  if (d.reason === 'no_seen') return { text: "'길에서 본 식물' 칸이 아직 없어요. 앱의 생활 › 식물에서 길에서 본 식물을 한 번 넣은 뒤 다시 보내 주세요. 사진은 저장하지 않았어요.", buttons: [[{ label: '앱에서 열기', url: plantUrl(ctx) }]] };
  if (d.action !== 'create' || !d.id) return { text: failText('UNKNOWN') };
  const made = { text: `새 식물을 만들었어요 · ${title}${data.seen ? ' (길에서 본 식물)' : ''}`,
    record: { kind: 'note', id: d.id, version: d.version, title, url: plantUrl(ctx, d.id), undo: { tool: 'tgb_undo', args: { kind: 'note', id: d.id, version: d.version } } } };
  if (!(data.files || []).length) return made;
  const photo = await plantPick(ctx, { files: data.files, memo: data.memo, at: data.at, note: d.id, v: d.version, n: [...title].slice(0, 40).join('') });
  // 사진까지 넣었으면 새 식물 되돌리기는 붙이지 않는다(사진·기록이 딸려 있어 앱에서 정리한다).
  return [{ text: made.text, buttons: [[{ label: '앱에서 열기', url: plantUrl(ctx, d.id) }]] }, photo];
}

// ---------- 동작 ----------
async function habitSetAction(ctx, data) {
  if (!data || !data.t || !data.d || (data.m !== 'add' && data.m !== 'replace')) return { text: failText('BAD_INPUT') };
  return writeHabit(ctx, { track: data.t, name: data.n, shape: data.s, day: data.d, mode: data.m, base: data.b, count: data.c, value: data.v || {}, say: data.y || '' });
}

async function runTimeAction(ctx, data) {
  const raw = tidy(String(data.input?.raw ?? '').split('\n')[0]);
  const m = /^(\d{1,3})\s*분$/.exec(raw), seconds = data.input?.forwarded ? null : m ? parseDuration(m[1]) : parseDuration(raw);
  if (!seconds) return { text: '시간을 알아듣지 못했어요. `달리기 5.2 28:30`처럼 한 줄로 다시 보내 주세요. 아무것도 적지 않았어요.' };
  return writeHabit(ctx, { track: data.t, name: data.n, shape: 'distance', day: data.d, value: { distance: data.km, seconds }, say: `${f1(data.km)}km`, asked: data.a || null });
}

const habit = help => ({ help, run: habitCommand });

export const feature = Object.freeze({
  id: 'life',
  commands: {
    근력: habit('근력 운동 한 날로 표시 (어제 근력)'),
    음주: habit('음주 적기 (음주 조금 · 적당히 · 많이)'),
    달리기: habit('달리기 적기 (달리기 5.2 28:30)'),
    식사: habit('식사 적기 (식사 점심, 다음 줄에 영양 표)'),
    습관: { help: '이번 주 습관 모습', run: weekCommand },
  },
  actions: {
    'life.habitSet': habitSetAction,
    'life.runTime': runTimeAction,
    'life.plantPhoto': (ctx, data) => plantStart(ctx, data?.files, data?.caption ?? data?.input?.body ?? '', data?.at ?? null),
    'life.plantPick': plantPick,
    'life.plantMore': plantMore,
    'life.plantFind': plantFind,
    'life.plantNew': (ctx, data) => plantNew(data || {}),
    'life.plantKind': (ctx, data) => plantKind(data || {}),
    'life.plantName': plantNameGiven,
  },
});
