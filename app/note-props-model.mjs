// NTP 노트 속성(요청 3640번, 설계 docs/design/note-properties.md 2절, 사용자 결정 2026-12-11 '추천안 그대로') — 화면 없는 계산 한 곳.
// 칸 세트(폴더 app_note_folders.props_def): [{id 'p_'+8, name 1~20자, type, options?[{id 'o_'+8, name, color? 1~8, group?}], unit?, removed?}]
// 값(노트 app_notes.props): {"p_xxxxxxxx": 글|숫자|참거짓}. 값은 고르기 항목 id로 둔다(이름·색을 바꿔도 노트를 다시 쓰지 않음).
// 하위 폴더는 위 폴더 칸을 물려받고 자기 칸을 더한다(effectiveProps). 노트를 다른 폴더로 옮겨도 값은 지우지 않는다 — 새 폴더에 그 칸이 없으면
// 보이지 않는 '숨은 값'으로 남고, 돌아오면 다시 보인다. 칸을 지우면(removed) 칸 세트에서만 빠지고 노트 값은 남아 되살리면 다시 보인다.
// 서버 검사(supabase/migrations/20261211080000_note_properties.sql)와 같은 숫자를 쓴다.
// PLT-틀(요청 4187번, 설계 docs/design/plants.md 3-2, migration 20261212223000_note_props_autonum_age): 종류 '번호'(autonum — 앞글자 prefix 0~5자·
//   자릿수 digits 1~6, 값은 'P-012' 같은 글)와 날짜 칸 '나이 표시'(age — 그날부터 오늘까지 '1년 3개월'을 화면이 계산, 저장하지 않음).
export const PROP_TYPES = ['date', 'select', 'status', 'check', 'number', 'text', 'autonum'];
export const PROP_TYPE_NAMES = {date:'날짜', select:'선택', status:'상태', check:'체크', number:'숫자', text:'글', autonum:'번호'};
export const PREFIX_MAX = 5, DIGITS_MIN = 1, DIGITS_MAX = 6, DIGITS_DEFAULT = 3;
const PREFIX_BAD = /[\s\p{Cc}]/u;
export const PROP_LIMIT = 20, PROP_ALL_LIMIT = 40, OPTION_LIMIT = 30, NAME_MAX = 20, UNIT_MAX = 10, TEXT_MAX = 200, PROPS_BYTES = 16384;
export const STATUS_GROUPS = ['todo', 'doing', 'done'];
export const PROP_FOLD_AT = 6, PROP_FOLD_SHOW = 4; // 속성이 6개를 넘으면 처음 4개만 보이고 [속성 n개 더](설계 2-3)
const ID_RE = /^p_[A-Za-z0-9]{8}$/, OPT_RE = /^o_[A-Za-z0-9]{8}$/, DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
function randomId(prefix, used = new Set(), rand = globalThis.crypto) {
  for (;;) {
    const bytes = new Uint8Array(8); rand.getRandomValues(bytes);
    const id = prefix + [...bytes].map(b => ALNUM[b % ALNUM.length]).join('');
    if (!used.has(id)) return id;
  }
}
export const newPropId = (def = [], rand) => randomId('p_', new Set((def || []).map(p => p.id)), rand);
export const newOptionId = (options = [], rand) => randomId('o_', new Set((options || []).map(o => o.id)), rand);
export const cleanName = name => String(name ?? '').replace(/\s+/g, ' ').trim();
const nameOk = name => typeof name === 'string' && [...name].length <= NAME_MAX && cleanName(name).length >= 1;
const live = def => (Array.isArray(def) ? def : []).filter(p => p && !p.removed);

// 그 폴더에서 보이는 칸: 맨 위 폴더 칸부터 아래로, 각 폴더의 지우지 않은 칸. 같은 id는 한 번만. from = 그 칸을 만든 폴더.
export function effectiveProps(folderId, folders = []) {
  const byId = new Map((folders || []).map(f => [f.id, f]));
  const chain = [];
  for (let id = folderId, guard = 0; id && byId.has(id) && guard < 200; guard++) { const f = byId.get(id); chain.unshift(f); id = f.parent_id; }
  const seen = new Set(), out = [];
  for (const f of chain) for (const p of live(f.props_def)) if (!seen.has(p.id)) { seen.add(p.id); out.push({...p, from:f.id, inherited:f.id !== folderId}); }
  return out;
}
export const ownProps = folder => live(folder?.props_def);
export const removedProps = folder => (Array.isArray(folder?.props_def) ? folder.props_def : []).filter(p => p && p.removed);

// 칸 세트 검사(서버 app_note_folder_set_props_def와 같은 규칙). 틀리면 사람 말 하나를 던진다.
export function validateDef(def) {
  if (def === null) return def;
  const fail = () => { throw new Error('속성 칸을 확인해 주세요.'); };
  if (!Array.isArray(def) || def.length > PROP_ALL_LIMIT || live(def).length > PROP_LIMIT) fail();
  if (new TextEncoder().encode(JSON.stringify(def)).length > PROPS_BYTES) fail();
  const ids = new Set();
  for (const p of def) {
    if (!p || typeof p !== 'object' || Array.isArray(p) || !ID_RE.test(p.id) || ids.has(p.id) || !nameOk(p.name) || !PROP_TYPES.includes(p.type)) fail();
    if (Object.keys(p).some(k => !['id', 'name', 'type', 'options', 'unit', 'removed', 'prefix', 'digits', 'age'].includes(k))) fail();
    if ('removed' in p && typeof p.removed !== 'boolean') fail();
    if ('prefix' in p && (p.type !== 'autonum' || typeof p.prefix !== 'string' || [...p.prefix].length > PREFIX_MAX || PREFIX_BAD.test(p.prefix))) fail();
    if ('digits' in p && (p.type !== 'autonum' || !Number.isInteger(p.digits) || p.digits < DIGITS_MIN || p.digits > DIGITS_MAX)) fail();
    if ('age' in p && (p.type !== 'date' || typeof p.age !== 'boolean')) fail();
    if ('unit' in p && (p.type !== 'number' || typeof p.unit !== 'string' || [...p.unit].length > UNIT_MAX)) fail();
    if ('options' in p) {
      if (!['select', 'status'].includes(p.type) || !Array.isArray(p.options) || p.options.length > OPTION_LIMIT) fail();
      const oids = new Set();
      for (const o of p.options) {
        if (!o || typeof o !== 'object' || !OPT_RE.test(o.id) || oids.has(o.id) || !nameOk(o.name)) fail();
        if (Object.keys(o).some(k => !['id', 'name', 'color', 'group'].includes(k))) fail();
        if (o.color != null && !(Number.isInteger(o.color) && o.color >= 1 && o.color <= 8)) fail();
        if (o.group != null && (p.type !== 'status' || !STATUS_GROUPS.includes(o.group))) fail();
        oids.add(o.id);
      }
    }
    ids.add(p.id);
  }
  return def;
}

// 칸 세트 고치기(새 배열을 돌려준다 — 저장은 부르는 쪽, 실패하면 앞 배열 그대로).
export function addProp(def, type, rand) {
  if (!PROP_TYPES.includes(type)) throw new Error('속성 종류를 확인해 주세요.');
  const list = Array.isArray(def) ? def : [];
  if (live(list).length >= PROP_LIMIT) throw new Error(`속성 칸은 ${PROP_LIMIT}개까지예요.`);
  if (list.length >= PROP_ALL_LIMIT) throw new Error('삭제한 칸을 정리한 뒤 더해 주세요.');
  const p = {id:newPropId(list, rand), name:PROP_TYPE_NAMES[type], type};
  // '상태'는 처음 만들 때 세 묶음 항목 하나씩(설계 2-1 — 고르기와 같은 코드, 틀 하나 제공).
  if (type === 'status') p.options = [['할 일', 'todo', 1], ['진행', 'doing', 3], ['끝', 'done', 5]].reduce((opts, [name, group, color]) => [...opts, {id:newOptionId(opts, rand), name, color, group}], []);
  if (type === 'select') p.options = [];
  if (type === 'autonum') p.digits = DIGITS_DEFAULT;
  return {def:[...list, p], prop:p};
}
const patch = (def, id, fn) => (Array.isArray(def) ? def : []).map(p => (p.id === id ? fn(p) : p));
export function renameProp(def, id, name) {
  const n = cleanName(name); if (!nameOk(n)) throw new Error(`속성 이름은 1~${NAME_MAX}자로 써 주세요.`);
  return patch(def, id, p => ({...p, name:n}));
}
export function setUnit(def, id, unit) {
  const u = cleanName(unit); if ([...u].length > UNIT_MAX) throw new Error(`단위는 ${UNIT_MAX}자까지예요.`);
  return patch(def, id, p => { const {unit:_, ...rest} = p; return u ? {...rest, unit:u} : rest; });
}
export const removeProp = (def, id) => patch(def, id, p => ({...p, removed:true}));
// 번호 앞글자(빈 글이면 숫자만), 날짜 나이 표시 켜기·끄기.
export function setPrefix(def, id, prefix) {
  const v = String(prefix ?? '').trim();
  if ([...v].length > PREFIX_MAX || PREFIX_BAD.test(v)) throw new Error(`앞글자는 띄어쓰기 없이 ${PREFIX_MAX}자까지예요.`);
  return patch(def, id, p => { const {prefix:_, ...rest} = p; return v ? {...rest, prefix:v} : rest; });
}
export const setAge = (def, id, on) => patch(def, id, p => { const {age:_, ...rest} = p; return on ? {...rest, age:true} : rest; });
export function restoreProp(def, id) {
  if (live(def).length >= PROP_LIMIT) throw new Error(`속성 칸은 ${PROP_LIMIT}개까지예요.`);
  return patch(def, id, p => { const {removed:_, ...rest} = p; return rest; });
}
// 차례: 지우지 않은 칸 사이에서 한 칸 위·아래(키보드 Alt+↑↓) 또는 다른 칸 자리로(끌기). 지운 칸은 제자리.
export function moveProp(def, id, step) {
  const list = Array.isArray(def) ? [...def] : [], vis = list.filter(p => !p.removed), i = vis.findIndex(p => p.id === id), j = i + step;
  if (i < 0 || j < 0 || j >= vis.length) return list;
  return placeProp(list, id, vis[j].id, step > 0 ? 'after' : 'before');
}
export function placeProp(def, id, targetId, where = 'before') {
  const list = Array.isArray(def) ? [...def] : [], from = list.findIndex(p => p.id === id);
  if (from < 0 || id === targetId) return list;
  const [item] = list.splice(from, 1);
  let to = list.findIndex(p => p.id === targetId); if (to < 0) return def;
  if (where === 'after') to += 1;
  list.splice(to, 0, item);
  return list;
}
export function addOption(def, id, name, rand) {
  const n = cleanName(name); if (!nameOk(n)) throw new Error(`항목 이름은 1~${NAME_MAX}자로 써 주세요.`);
  return patch(def, id, p => {
    const opts = Array.isArray(p.options) ? p.options : [];
    if (opts.length >= OPTION_LIMIT) throw new Error(`항목은 ${OPTION_LIMIT}개까지예요.`);
    const o = {id:newOptionId(opts, rand), name:n, color:(opts.length % 8) + 1};
    if (p.type === 'status') o.group = 'todo';
    return {...p, options:[...opts, o]};
  });
}
const patchOption = (def, id, oid, fn) => patch(def, id, p => ({...p, options:(p.options || []).map(o => (o.id === oid ? fn(o) : o))}));
export function renameOption(def, id, oid, name) {
  const n = cleanName(name); if (!nameOk(n)) throw new Error(`항목 이름은 1~${NAME_MAX}자로 써 주세요.`);
  return patchOption(def, id, oid, o => ({...o, name:n}));
}
export const colorOption = (def, id, oid, color) => patchOption(def, id, oid, o => ({...o, color:Number.isInteger(color) && color >= 1 && color <= 8 ? color : (o.color || 1) % 8 + 1}));
export const groupOption = (def, id, oid, group) => patchOption(def, id, oid, o => ({...o, group:STATUS_GROUPS.includes(group) ? group : 'todo'}));
export const removeOption = (def, id, oid) => patch(def, id, p => ({...p, options:(p.options || []).filter(o => o.id !== oid)}));

// 값 하나 바꾸기: 빈 값(null·''·체크 끔은 false로 남김)이면 그 칸 키를 뺀다. 다른 칸(숨은 값 포함)은 그대로.
export function setValue(props, id, value) {
  const out = {...(props && typeof props === 'object' && !Array.isArray(props) ? props : {})};
  if (value === null || value === undefined || value === '') delete out[id]; else out[id] = value;
  return Object.keys(out).length ? out : null;
}
export function validateProps(props) {
  if (props === null) return null;
  const fail = () => { throw new Error('속성 값을 확인해 주세요.'); };
  if (!props || typeof props !== 'object' || Array.isArray(props)) fail();
  for (const [k, v] of Object.entries(props)) {
    if (!ID_RE.test(k)) fail();
    if (!(v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && [...v].length <= TEXT_MAX))) fail();
  }
  if (new TextEncoder().encode(JSON.stringify(props)).length > PROPS_BYTES) fail();
  return props;
}
// 입력 글 → 저장 값. 숫자는 쉼표를 빼고 읽는다. 틀리면 {ok:false, message}.
export function parseInput(prop, raw) {
  const text = String(raw ?? '').trim();
  if (!text) return {ok:true, value:null};
  if (prop.type === 'number') {
    const n = Number(text.replace(/,/g, ''));
    return Number.isFinite(n) ? {ok:true, value:n} : {ok:false, message:'숫자로 써 주세요.'};
  }
  if (prop.type === 'date') {
    const m = DAY_RE.exec(text); const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
    return d && d.toISOString().slice(0, 10) === text ? {ok:true, value:text} : {ok:false, message:'날짜를 확인해 주세요.'};
  }
  if (prop.type === 'text' || prop.type === 'autonum') return [...text].length <= TEXT_MAX ? {ok:true, value:text} : {ok:false, message:`글은 ${TEXT_MAX}자까지예요.`};
  return {ok:true, value:text};
}
// PLT-틀 번호(자동): 같은 칸(id)을 가진 노트 값들에서 '앞글자 + 숫자'만 보고 가장 큰 숫자 + 1을 자릿수에 맞춰 돌려준다(P-012).
//   다른 앞글자·손으로 쓴 글은 세지 않는다. 휴지통에 든 노트는 목록에 없으니 그 번호는 다시 나올 수 있다(설계 3-2 — 서버 채우기는 MCP-내것1).
const reEsc = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function nextNumber(prop, values = []) {
  const prefix = prop?.prefix || '', digits = Number.isInteger(prop?.digits) ? prop.digits : DIGITS_DEFAULT;
  const re = new RegExp(`^${reEsc(prefix)}(\\d+)$`);
  let max = 0;
  for (const v of values) { const m = typeof v === 'string' ? re.exec(v.trim()) : null; if (m) max = Math.max(max, Number(m[1])); }
  return prefix + String(max + 1).padStart(digits, '0');
}
// 같은 번호가 이미 있나(앞뒤 띄어쓰기 무시). values = 그 칸의 다른 노트 값들.
export const numberTaken = (value, values = []) => { const v = String(value ?? '').trim(); return !!v && values.some(x => typeof x === 'string' && x.trim() === v); };
// PLT-틀 나이: 날짜(YYYY-MM-DD)부터 오늘(YYYY-MM-DD, 서울)까지. 1년 넘으면 '1년 3개월'·'2년', 1달 넘으면 '5개월', 그 안은 '12일'·'오늘'. 앞날·빈 값 = ''.
export function ageText(day, today) {
  const a = DAY_RE.exec(String(day || '')), b = DAY_RE.exec(String(today || ''));
  if (!a || !b || day > today) return '';
  let months = (+b[1] - +a[1]) * 12 + (+b[2] - +a[2]);
  if (+b[3] < +a[3]) months -= 1;
  if (months >= 12) { const y = Math.floor(months / 12), m = months % 12; return m ? `${y}년 ${m}개월` : `${y}년`; }
  if (months >= 1) return `${months}개월`;
  const days = Math.round((Date.UTC(+b[1], +b[2] - 1, +b[3]) - Date.UTC(+a[1], +a[2] - 1, +a[3])) / 86400000);
  return days > 0 ? `${days}일` : '오늘';
}
// 오늘(서울) YYYY-MM-DD — 나이 계산 기준.
export const seoulToday = (now = new Date()) => new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);

// PLT-틀 칸 세트 틀(설계 1-1·2-1): 폴더 [속성 칸…] 창에서 칸이 없을 때 [틀로 시작 ▾]. 옷장 틀은 생활 › 옷장을 처음 만들 때 칸이 없을 때 함께 쓴다.
// 고르기 항목 이름·색은 일반 낱말만(실제 장소 이름은 사람이 앱에서 더함). 상태 묶음: 떠나보냄 = 끝(done, 기본 거르기에서 빠짐), 쉼 = 할 일 묶음.
export const PROP_TEMPLATES = [
  {key:'plant', name:'식물', props:[
    {name:'번호', type:'autonum', prefix:'P-', digits:3},
    {name:'종류', type:'text'},
    {name:'심은 때', type:'date', age:true},
    {name:'장소', type:'select', options:[]},
    {name:'상태', type:'status', options:[['좋음', 3, 'doing'], ['보통', 8, 'doing'], ['나쁨', 2, 'doing'], ['쉼', 5, 'todo'], ['떠나보냄', 7, 'done']]},
    {name:'문제', type:'text'},
  ]},
  // 옷장 틀(설계 docs/design/wardrobe.md 2-1·4-4(4) 결정 28): 칸 19개. 실측 숫자 칸(결정 15)은 핏 셈과 함께 [내 몸] PR(X1-2c)이 더한다.
  {key:'wardrobe', name:'옷장', props:[
    {name:'브랜드', type:'text'},
    {name:'사이즈', type:'text'},
    {name:'가격', type:'number', unit:'원'},
    {name:'산 날', type:'date'},
    {name:'색', type:'select', options:[['흰색', 8], ['검정', 8], ['회색', 8], ['남색', 1], ['파랑', 1], ['하늘', 1], ['초록', 2], ['올리브', 2], ['카키', 6], ['베이지', 6], ['갈색', 6], ['빨강', 4], ['분홍', 4]]},
    {name:'재질', type:'text'},
    {name:'봄', type:'check'},
    {name:'여름', type:'check'},
    {name:'가을', type:'check'},
    {name:'겨울', type:'check'},
    {name:'두께', type:'select', options:[['얇음', 1], ['중간', 2], ['두꺼움', 3], ['아주 두꺼움', 4]]},
    {name:'방수', type:'check'},
    {name:'상태', type:'status', options:[['입음', 2, 'doing'], ['보관', 8, 'todo'], ['정리 예정', 7, 'done']]},
    {name:'관리법', type:'text'},
    {name:'마지막 입은 날', type:'date'},
    // [자세히] 보기(요청 4749번)가 쓰는 칸 넷 — 예전 옷장에는 처음 누를 때 저절로 더한다(note-wardrobe-model.mjs DETAIL_PROPS).
    {name:'옷 상태', type:'select', options:[['좋음', 3], ['보통', 8], ['수선 필요', 4]]},
    {name:'애착템', type:'check'},
    {name:'특이사항', type:'text'},
    {name:'실측', type:'text'},
  ]},
];
// 틀 하나로 새 칸 세트(지금 칸 세트 뒤에 이어 붙임 — 지운 칸은 그대로, id는 새로). 모르는 틀이면 throw.
// only = 그 이름의 칸만(옷장 [자세히] 칸 더하기).
export function templateDef(def, key, rand, only = null) {
  const found = PROP_TEMPLATES.find(x => x.key === key); if (!found) throw new Error('틀을 찾지 못했어요.');
  return propsDef(def, only ? found.props.filter(p => only.includes(p.name)) : found.props, rand);
}
// 칸 모양 목록(틀의 props와 같은 모양)을 지금 칸 세트 뒤에 더한다. 자리가 모자라면 throw.
export function propsDef(def, props, rand) {
  let list = Array.isArray(def) ? [...def] : [];
  if (live(list).length + props.length > PROP_LIMIT || list.length + props.length > PROP_ALL_LIMIT) throw new Error(`속성 칸은 ${PROP_LIMIT}개까지예요.`);
  for (const src of props) {
    const p = {id:newPropId(list, rand), name:src.name, type:src.type};
    if (src.prefix) p.prefix = src.prefix;
    if (src.digits) p.digits = src.digits;
    if (src.unit) p.unit = src.unit;
    if (src.age) p.age = true;
    if (src.options) p.options = src.options.reduce((opts, [name, color, group]) => [...opts, {id:newOptionId(opts, rand), name, color, ...(src.type === 'status' ? {group} : {})}], []);
    list = [...list, p];
  }
  return validateDef(list);
}
// NTP-내틀(요청 4332번, 설계 docs/design/note-prop-templates.md): 폴더 칸 세트를 이름을 붙여 '내 틀'로 저장해 두고 다른 폴더에서 다시 쓴다.
//   틀의 칸 모양 = 미리 넣은 틀(PROP_TEMPLATES)의 props와 같은 모양(칸 id 없음). 쓸 때 propsDef가 새 id를 붙여 복사하므로 틀과 폴더는 이어져 있지 않다.
//   서버 표 app_note_prop_templates와 같은 숫자(이름 20자, 작업공간마다 30개, 칸 20개·16,384바이트).
export const MY_TEMPLATE_MAX = 30, MY_TEMPLATE_NAME_MAX = 20;
// 지금 칸 세트 → 틀의 칸 모양(지운 칸은 뺌). 칸이 없으면 빈 배열.
export function templateProps(def) {
  return live(def).map(p => {
    const out = {name:p.name, type:p.type};
    if (p.prefix) out.prefix = p.prefix;
    if (p.digits) out.digits = p.digits;
    if (p.unit) out.unit = p.unit;
    if (p.age === true) out.age = true;
    if (Array.isArray(p.options)) out.options = p.options.map((o, i) => (p.type === 'status' ? [o.name, o.color ?? (i % 8) + 1, o.group] : [o.name, o.color ?? (i % 8) + 1]));
    return out;
  });
}
// 서버에서 읽은 틀의 칸 모양을 거른다: 빈 칸 세트에 넣어 보아 그대로 쓸 수 있는 것만(아니면 null — 그 틀은 목록에 보이지 않는다).
export function cleanTemplateProps(props, rand) {
  if (!Array.isArray(props) || !props.length || props.length > PROP_LIMIT) return null;
  try {
    const safe = props.map(src => {
      if (!src || typeof src !== 'object' || Array.isArray(src)) throw new Error('bad');
      const out = {name:src.name, type:src.type};
      for (const k of ['prefix', 'digits', 'unit']) if (src[k] !== undefined && src[k] !== null) out[k] = src[k];
      if (src.age === true) out.age = true;
      if (src.options !== undefined && src.options !== null) {
        if (!Array.isArray(src.options) || src.options.some(o => !Array.isArray(o))) throw new Error('bad');
        out.options = src.options.map(([name, color, group], i) => (src.type === 'status' ? [name, color ?? (i % 8) + 1, group] : [name, color ?? (i % 8) + 1]));
      }
      return out;
    });
    propsDef([], safe, rand);
    if (new TextEncoder().encode(JSON.stringify(safe)).length > PROPS_BYTES) return null;
    return safe;
  } catch { return null; }
}
// 틀 이름 검사: 문제가 없으면 '', 있으면 알림 글.
export function checkMyTemplateName(name) {
  const n = String(name ?? '');
  if (!n.trim()) return '틀 이름을 써 주세요.';
  if (n !== n.trim() || /[\u0000-\u001f\u007f]/.test(n)) return '틀 이름을 확인해 주세요.';
  if ([...n].length > MY_TEMPLATE_NAME_MAX) return `틀 이름은 ${MY_TEMPLATE_NAME_MAX}자까지예요.`;
  return '';
}
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
// 화면 글자(칸 안·폰 작은 줄 같은 글): 날짜 12.18 (목) · 숫자 1,200,000원 · 체크 ✓ · 고르기 항목 이름. 빈 값·지운 항목 = ''.
export function formatValue(prop, value) {
  if (value === null || value === undefined || value === '') return '';
  if (prop.type === 'date') {
    const m = DAY_RE.exec(String(value)); if (!m) return '';
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return `${m[2]}.${m[3]} (${WEEK[d.getUTCDay()]})`;
  }
  if (prop.type === 'number') return typeof value === 'number' ? value.toLocaleString('ko-KR', {maximumFractionDigits:10}) + (prop.unit || '') : '';
  if (prop.type === 'check') return value === true ? '✓' : '';
  if (prop.type === 'select' || prop.type === 'status') return optionOf(prop, value)?.name || '';
  return String(value);
}
// 날짜 칸 나이 표시: 나이 글('1년 3개월') 또는 ''(나이 표시가 꺼졌거나 날짜가 없거나 앞날).
export const propAge = (prop, value, today) => (prop?.type === 'date' && prop.age === true ? ageText(value, today) : '');
export const optionOf = (prop, value) => (prop.options || []).find(o => o.id === value) || null;
// 노트에 보일 속성 줄: 지금 폴더의 칸과 그 값(숨은 값은 빠짐).
export const noteProps = (note, folderId, folders) => effectiveProps(folderId, folders).map(prop => ({prop, value:note?.props?.[prop.id] ?? null}));

// NTP-표(요청 3640번 ③, 설계 3-1): [목록]에서 폴더를 고르면 그 폴더 속성이 칸이 된다. 표 설정은 폴더 table_view({cols, sort, filters, widths, cal_key}).
//   cols = 보일 속성 칸 id(차례는 칸 세트 차례, 없으면 모두), sort = {key, dir}(key = 공통 칸 정렬 열쇠 또는 'p:' + 속성 id). 화면 없는 계산.
export const propColKey = id => 'p:' + id;
export const propColId = key => (typeof key === 'string' && /^p:p_[A-Za-z0-9]{8}$/.test(key) ? key.slice(2) : null);
export const PROP_COL_WIDTH = {date:84, select:96, status:84, check:48, number:96, text:140, autonum:72};
// 나이를 함께 보이는 날짜 칸은 조금 넓게(날짜 + 나이 한 줄).
export const propColWidth = prop => (prop?.type === 'date' && prop.age === true ? 136 : PROP_COL_WIDTH[prop?.type] || 96);
export function tableProps(folderId, folders, view) {
  const all = effectiveProps(folderId, folders), cols = Array.isArray(view?.cols) ? view.cols : null;
  return cols ? all.filter(p => cols.includes(p.id)) : all;
}
// 보일 칸 켜기·끄기: 지금 보이는 칸에서 그 칸을 더하거나 빼 새 cols(칸 세트 차례)를 돌려준다. 모두 켜지면 null(= 모두, 새 칸도 보임).
export function toggleTableCol(folderId, folders, view, id) {
  const all = effectiveProps(folderId, folders).map(p => p.id), on = new Set(tableProps(folderId, folders, view).map(p => p.id));
  if (on.has(id)) on.delete(id); else on.add(id);
  const next = all.filter(x => on.has(x));
  return next.length === all.length ? null : next;
}
// 속성 칸 너비(설계 3-1 '칸 경계를 끌어 너비', 요청 3640번): 폴더 table_view.widths = {속성 id[_f|_p]: px}(화면 종류 꼬리는 col-widths-model과 같다).
//   tableWidths: 저장 값 → 칸 열쇠('p:' + id) 꼴(col-resize가 읽는 꼴). withTableWidth: 한 칸만 바꾼 새 widths(모두 비면 null). 이상한 값은 버린다.
const WIDTH_KEY_RE = /^p_[A-Za-z0-9]{8}(_[fp])?$/;
export const PROP_WIDTH_MIN = 40, PROP_WIDTH_MAX = 800; // col-resize 범위(view-prefs COL_WIDTH_MIN·MAX)와 같다
const okWidth = v => typeof v === 'number' && Number.isFinite(v) && v >= PROP_WIDTH_MIN && v <= PROP_WIDTH_MAX;
export function tableWidths(view) {
  const w = view?.widths, out = {};
  if (!w || typeof w !== 'object' || Array.isArray(w)) return out;
  for (const [k, v] of Object.entries(w)) if (WIDTH_KEY_RE.test(k) && okWidth(v)) out['p:' + k] = Math.round(v);
  return out;
}
export function withTableWidth(view, key, device, w) {
  const id = propColId(key); if (!id) return tableWidthsRaw(view);
  const next = tableWidthsRaw(view), slot = device ? `${id}_${device}` : id;
  if (w === null || w === undefined || !okWidth(w)) delete next[slot]; else next[slot] = Math.round(w);
  return Object.keys(next).length ? next : null;
}
function tableWidthsRaw(view) { return Object.fromEntries(Object.entries(tableWidths(view)).map(([k, v]) => [k.slice(2), v])); }
// 표 설정 한 칸 바꾸기(다른 칸은 그대로, 모르는 키는 버림 — 서버가 받는 키만). 모두 비면 null.
export function patchTableView(view, patch) {
  const base = view && typeof view === 'object' && !Array.isArray(view) ? view : {};
  const out = {};
  // wardrobe = 옷장 설정(note-wardrobe-model.mjs), life = 생활에서 관리하는 폴더 표시(life-folders.mjs) — 표 설정을 고쳐도 지우지 않는다.
  for (const k of ['cols', 'sort', 'filters', 'widths', 'cal_key', 'wardrobe', 'life']) if (k in base) out[k] = base[k];
  for (const [k, v] of Object.entries(patch)) { if (v === null || v === undefined) delete out[k]; else out[k] = v; }
  return Object.keys(out).length ? out : null;
}
// 속성 칸 정렬 값: 빈 값은 null(방향과 상관없이 맨 아래). 고르기·상태는 칸 세트 항목 차례, 체크는 켬이 위(오름차순일 때).
export function propSortValue(prop, value) {
  if (value === null || value === undefined || value === '') return null;
  if (prop.type === 'number') return typeof value === 'number' && Number.isFinite(value) ? value : null;
  if (prop.type === 'check') return value === true ? 0 : null;
  if (prop.type === 'date') return typeof value === 'string' && DAY_RE.test(value) ? value : null;
  if (prop.type === 'select' || prop.type === 'status') { const i = (prop.options || []).findIndex(o => o.id === value); return i < 0 ? null : i; }
  return String(value);
}
export function compareProp(prop, a, b, dir = 'asc') {
  const x = propSortValue(prop, a), y = propSortValue(prop, b);
  if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
  const c = typeof x === 'string' && typeof y === 'string' ? x.localeCompare(y, 'ko', {numeric:true}) : x - y;
  return dir === 'desc' ? -c : c;
}

// NTP-표 ③-나(요청 3640번, 설계 3-1 거르기): 폴더 표 설정 filters = [{id: 속성 id, op, v?}]. 종류마다 받는 조건:
//   고르기·상태 'in'(v = 항목 id 배열, 하나라도 맞으면) · 상태 'notdone'(끝 묶음 빼기) · 체크 'on'|'off' · 날짜 'week'|'month'|'past'|'next'|'none'(오늘 기준, 서울 날짜)
//   · 숫자 'gte'|'lte'(v = 숫자, 이상·이하) · 글 'has'(v = 글 1~50자, 들어 있으면 — 글자 크기 무시).
// 지금 보이는 속성에 없는 칸·틀린 조건은 버린다(칸을 지우거나 폴더를 바꿔도 안전). 거르기는 화면에서만 한다(서버 질의 변경 없음).
export const FILTER_TYPES = ['select', 'status', 'check', 'date', 'number', 'text'];
export const FILTER_TEXT_MAX = 50;
const DATE_OPS = ['week', 'month', 'past', 'next', 'none'];
export const DATE_OP_NAMES = {week:'이번 주', month:'이번 달', past:'지난 날', next:'다가올 날', none:'날짜 비어 있음'};
export function cleanFilters(filters, props) {
  const byId = new Map((props || []).map(p => [p.id, p])), out = [], seen = new Set();
  for (const f of Array.isArray(filters) ? filters : []) {
    const p = f && byId.get(f.id); if (!p || seen.has(p.id + ':' + f.op)) continue;
    if ((p.type === 'select' || p.type === 'status') && f.op === 'in') { const ids = (Array.isArray(f.v) ? f.v : []).filter(v => (p.options || []).some(o => o.id === v)); if (ids.length) out.push({id:p.id, op:'in', v:ids}); }
    else if (p.type === 'status' && f.op === 'notdone') out.push({id:p.id, op:'notdone'});
    else if (p.type === 'check' && (f.op === 'on' || f.op === 'off')) out.push({id:p.id, op:f.op});
    else if (p.type === 'date' && DATE_OPS.includes(f.op)) out.push({id:p.id, op:f.op});
    else if (p.type === 'number' && (f.op === 'gte' || f.op === 'lte') && typeof f.v === 'number' && Number.isFinite(f.v)) out.push({id:p.id, op:f.op, v:f.v});
    else if (p.type === 'text' && f.op === 'has' && typeof f.v === 'string' && f.v.trim() && [...f.v].length <= FILTER_TEXT_MAX) out.push({id:p.id, op:'has', v:f.v.trim()});
    else continue;
    seen.add(p.id + ':' + f.op);
  }
  return out;
}
// today: 'YYYY-MM-DD'(서울). 이번 주 = 월요일~일요일.
function weekRange(today) {
  const [y, m, d] = today.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d)), dow = (t.getUTCDay() + 6) % 7;
  const start = new Date(t.getTime() - dow * 864e5), end = new Date(start.getTime() + 6 * 864e5);
  return [start.toISOString().slice(0, 10), end.toISOString().slice(0, 10)];
}
export function matchFilter(prop, value, f, today) {
  if (f.op === 'in') return typeof value === 'string' && f.v.includes(value);
  if (f.op === 'notdone') return optionOf(prop, value)?.group !== 'done';
  if (f.op === 'on') return value === true;
  if (f.op === 'off') return value !== true;
  if (f.op === 'gte') return typeof value === 'number' && value >= f.v;
  if (f.op === 'lte') return typeof value === 'number' && value <= f.v;
  if (f.op === 'has') return typeof value === 'string' && value.toLowerCase().includes(String(f.v).toLowerCase());
  const day = typeof value === 'string' && DAY_RE.test(value) ? value : '';
  if (f.op === 'none') return !day;
  if (!day) return false;
  if (f.op === 'past') return day < today;
  if (f.op === 'next') return day >= today;
  if (f.op === 'month') return day.slice(0, 7) === today.slice(0, 7);
  if (f.op === 'week') { const [a, b] = weekRange(today); return day >= a && day <= b; }
  return true;
}
// 노트 하나가 모든 거르기에 맞는지(조건끼리는 '그리고').
export function matchFilters(note, filters, props, today) {
  if (!filters.length) return true;
  const byId = new Map((props || []).map(p => [p.id, p]));
  return filters.every(f => { const p = byId.get(f.id); return !p || matchFilter(p, note?.props?.[p.id] ?? null, f, today); });
}
// 거르기 칩 글자: '상태: 진행·끝' · '상태: 끝난 것 빼기' · '완료: 켬' · '회의일: 이번 주'.
export function filterLabel(prop, f) {
  if (f.op === 'in') return `${prop.name}: ${f.v.map(id => optionOf(prop, id)?.name || '').filter(Boolean).join('·')}`;
  if (f.op === 'notdone') return `${prop.name}: 끝난 것 빼기`;
  if (f.op === 'on' || f.op === 'off') return `${prop.name}: ${f.op === 'on' ? '켬' : '끔'}`;
  if (f.op === 'gte' || f.op === 'lte') return `${prop.name}: ${formatValue(prop, f.v)} ${f.op === 'gte' ? '이상' : '이하'}`;
  if (f.op === 'has') return `${prop.name}: '${f.v}' 포함`;
  return `${prop.name}: ${DATE_OP_NAMES[f.op] || ''}`;
}
// 한 속성의 거르기 바꾸기: 그 속성의 조건을 next(배열)로 갈아 끼운다(빈 배열 = 그 속성 거르기 끔).
export function setPropFilters(filters, id, next) {
  return [...(Array.isArray(filters) ? filters : []).filter(f => f && f.id !== id), ...next];
}
