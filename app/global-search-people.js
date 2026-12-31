// 전체 검색의 사람 찾기(사용 점검 6번): 검색어가 담당조직 '주요 인물'이나 텔레그램 주소록 사람의 이름이면 그 사람을 결과 맨 위에 둔다. 처음 글자를 칠 때 한 번 불러온다(import()).
// 읽기만, 로그인한 본인 권한(소유자 RLS) 그대로. 이 탭 메모리에만 두고 로그인이 바뀌면 버린다. 주소록은 그 기능(tg_send)을 쓰는 작업공간만 묻는다(막는 것은 서버).
import {mergePeople} from './global-search-top-model.mjs';
import {hasFeature} from './my-features.js';
import {openOnScreen} from './source-open.js';

const KEEP_MS = 5 * 60 * 1000, RETRY_MS = 60 * 1000; // 못 읽은 것이 있으면 1분 뒤에 다시 읽는다(글자마다 다시 묻지 않게)
const enc = encodeURIComponent;
let kept = null; // {ws, until, flight}
window.addEventListener('kptu:session-changed', () => { kept = null; });

const rowsOf = async (rt, path) => { const rows = await rt.api(path); return Array.isArray(rows) ? rows : []; };
async function read(rt, ws, onMiss) {
  const miss = () => { onMiss(); return []; };
  const [people, contacts, orgs] = await Promise.all([
    rowsOf(rt, `/rest/v1/app_org_key_people?workspace_id=eq.${enc(ws)}&select=id,organization_id,name,match_names&order=sort_order.asc,id.asc&limit=1000`).catch(miss),
    hasFeature(rt, 'tg_send').then(on => (on ? rowsOf(rt, `/rest/v1/app_tg_contacts?workspace_id=eq.${enc(ws)}&deleted_at=is.null&select=id,kind,name,aliases,roles&order=name.asc&limit=1000`) : [])).catch(miss),
    rowsOf(rt, `/rest/v1/app_suborganizations?workspace_id=eq.${enc(ws)}&select=id,name&limit=1000`).catch(miss),
  ]);
  return mergePeople({people, contacts, orgs});
}
export function loadPeople(rt = window.KPTURuntime, now = Date.now()) {
  const ws = rt?.context?.read?.()?.workspace?.id || '';
  if (!ws) return Promise.resolve([]);
  if (!kept || kept.ws !== ws || now > kept.until) {
    const mine = kept = {ws, until: now + KEEP_MS, flight: null};
    mine.flight = read(rt, ws, () => { mine.until = now + RETRY_MS; }).catch(() => []);
  }
  return kept.flight;
}

// 조직이 있으면 그 조직 상세의 [주요 인물] 탭(그 사람 칩), 없으면 주소록이 있는 '텔레그램 보내기' 설정.
export async function openPerson(p) {
  if (!p.orgId) return openOnScreen('settings', null, {sub: 'tgsend'});
  return openOnScreen('team', async () => {
    if (!window.KPTUWorkplace?.open) await window.KPTUWorkplace?.load?.();
    await window.KPTUWorkplace?.open?.(p.orgId);
    if (!p.keyId) return;
    const chip = () => document.querySelector(`#wdModal [data-okp-pick="${CSS.escape(p.keyId)}"]`);
    for (let i = 0; i < 80 && !chip(); i++) await new Promise(r => setTimeout(r, 50));
    if (!chip() || window.KPTURouter?.current !== 'team') return;
    document.querySelector('#wdModal [data-wd-tab="people"]')?.click();
    chip().click();
    chip()?.scrollIntoView({block: 'center'});
  });
}
