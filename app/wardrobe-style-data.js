// 생활 › 옷장 [스타일]의 서버 읽기·부탁·쓰기(설계 docs/design/wardrobe-style.md 4·5절). 기기 저장 없음.
// - 주마다 한 묶음은 app_home_day_picks의 그 주 월요일 줄 style 칸(주인만), 평가·[이미 있음]·[필요 없음]은 공용 의견 표 app_ai_feedback(곳 'wardrobe', 주인만).
// - 만들기는 서버 함수 ai-assist wardrobe_style 하나(생활 기능·하루·월 상한은 서버가 본다). 그 주 묶음이 이미 있으면 화면이 부르지 않고, 불러도 서버가 저장된 것을 돌려준다.
import {callAiAssist} from './basket-ai-summary.js';
import {aiOn, AI_OFF_CODE} from './ai-on.mjs';
import {cleanStyle, weekOf, weeksOf, WEEKS_MAX} from './wardrobe-style-model.mjs';

const q = encodeURIComponent, PLACE = 'wardrobe';
const wsOf = rt => { const id = rt?.context?.read?.()?.workspace?.id; if (!id) throw new Error('no_workspace'); return id; };
export const MAKE_TIMEOUT_MS = 90000;

// 저장된 주들(새 주부터)과 누른 것들. 칸이 아직 없는 서버(적용 전)면 {able: false} — 고장이 아니라 '아직 없음'이다.
export async function readStyle(rt = window.KPTURuntime) {
  const ws = q(wsOf(rt));
  try {
    const [rows, marks] = await Promise.all([
      rt.api(`/rest/v1/app_home_day_picks?workspace_id=eq.${ws}&style_at=not.is.null&select=day,style&order=day.desc&limit=${WEEKS_MAX}`, {singleFlight: false}),
      rt.api(`/rest/v1/app_ai_feedback?workspace_id=eq.${ws}&place=eq.${PLACE}&kind=eq.rate&select=target_key,rating&order=created_at.desc&limit=1000`, {singleFlight: false}),
    ]);
    if (!Array.isArray(rows) || !Array.isArray(marks)) throw new Error('bad_rows');
    return {able: true, weeks: weeksOf(rows), marks: new Map(marks.filter(m => typeof m?.target_key === 'string' && (m.rating === 1 || m.rating === -1)).map(m => [m.target_key, m.rating]))};
  } catch (error) { if (error?.status === 400 || error?.status === 404) return {able: false, weeks: [], marks: new Map()}; throw error; }
}
// 이번 주 묶음을 부탁한다 → {week}(만든 것 또는 이미 있던 것) | {code}(까닭).
export async function makeStyle(today, {rt = window.KPTURuntime, call = callAiAssist} = {}) {
  if (!aiOn(rt)) return {code: AI_OFF_CODE};
  const got = await call({kind: 'wardrobe_style', day: today}, {rt, timeoutMs: MAKE_TIMEOUT_MS}).catch(() => null);
  // 이번 주 것을 못 만들었으면 서버가 앞 주 것을 대신 준다(made = 그 묶음의 월요일). 앞 주는 이미 읽어 두었으니 까닭만 쓴다.
  const week = weekOf(today), style = got?.ok && got.data.made === week ? cleanStyle(got.data.style) : null;
  return style ? {week: {week, ...style}} : {code: got?.code || (typeof got?.data?.skipped === 'string' ? got.data.skipped : 'none')};
}
// 누른 것 하나를 value로(0 = 없앰). 값은 고칠 수 없는 칸이라 지우고 다시 넣는다. 여러 번 보내도 같은 모양이 된다.
export async function saveMark(key, value, rt = window.KPTURuntime) {
  const ws = wsOf(rt);
  await rt.api(`/rest/v1/app_ai_feedback?workspace_id=eq.${q(ws)}&place=eq.${PLACE}&kind=eq.rate&target_key=eq.${q(key)}`, {method: 'DELETE', prefer: 'return=minimal', singleFlight: false});
  if (value) await rt.api('/rest/v1/app_ai_feedback', {method: 'POST', prefer: 'return=minimal', singleFlight: false, body: {workspace_id: ws, place: PLACE, kind: 'rate', target_key: key, rating: value}});
}
