// 화면 기억 day_plan의 모양 검사 한 곳. 앱 바탕(view-prefs.js)이 켤 때 받으므로 계산(day-plan-model.mjs)과 나눠 작게 둔다.
// 저장 값의 뜻은 day-plan-model.mjs 머리말에 있다.
export const PICKS_MAX = 3, MOVED_MAX = 20;
export const KEY_RE = /^[0-9a-z]{8}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/, AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const onlyKeys = (v, keys) => Object.keys(v).every(k => keys.includes(k));
const keyList = (v, min, max) => Array.isArray(v) && v.length >= min && v.length <= max && v.every(k => typeof k === 'string' && KEY_RE.test(k));

// DB 검사와 같은 규칙(view-prefs.js changeOk·tests/day-plan-model.test.mjs가 DB 시험과 같은 표로 본다).
export function dayPlanOk(value) {
  if (!isObj(value) || !Object.keys(value).length || !onlyKeys(value, ['open', 'close'])) return false;
  if ('open' in value) {
    const o = value.open;
    if (!isObj(o) || !onlyKeys(o, ['day', 'picks']) || typeof o.day !== 'string' || !DAY_RE.test(o.day)) return false;
    if ('picks' in o && !keyList(o.picks, 0, PICKS_MAX)) return false;
  }
  if ('close' in value) {
    const c = value.close;
    if (!isObj(c) || !onlyKeys(c, ['day', 'at', 'first', 'moved']) || typeof c.day !== 'string' || !DAY_RE.test(c.day)) return false;
    if ('at' in c && !(typeof c.at === 'string' && AT_RE.test(c.at))) return false;
    if ('first' in c && !(typeof c.first === 'string' && KEY_RE.test(c.first))) return false;
    if ('moved' in c && !keyList(c.moved, 1, MOVED_MAX)) return false;
  }
  return true;
}
