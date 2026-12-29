// CALL-통화메뉴·TG-소식메뉴 4단계: the 조직 연결 box of the 통화 screen (the screen draws the box inside its own
// detail with linkBoxHtml and owns its state; this part only holds the organization picker and the save call).
// 요약 부품 통일 ② (minimal, until the shared summary part lands on main): the summary box starts with the core points
// (feed-model.mjs linkSummaryDefault); [저장] sets the row's organization and adds that summary to the organization's 기록.
import {openAreaOrgPicker, usedKeysNow, orderedOrgGroups} from './area-org-picker.js';
import {linkOrganization, createMyOrganization} from './feed-data.js';
import {similarOrgs} from './org-similar.mjs';
import {linkSummaryDefault} from './feed-model.mjs';
import {word} from './brand/brand.mjs';

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
export const NONE = '__none__';

// A fresh box state for a row.
export const newLinkBox = row => ({rowId:row.id, orgId:row.organization_id || '', summary:linkSummaryDefault(row), busy:false, status:''});

export function orgName(orgs, id) { return (orgs || []).find(o => o.id === id)?.name || ''; }

export function linkBoxHtml(box, orgs, prefix) {
  if (!box) return '';
  const name = box.orgId ? orgName(orgs, box.orgId) || word('선택한 조직') : word('조직 선택');
  return word`<div class="feed-link" data-${prefix}-link data-enter-save="[data-${prefix}-link-save]">
<div class="feed-link-row"><span class="feed-link-label">조직</span><button type="button" class="feed-small" data-${prefix}-link-pick aria-haspopup="dialog" aria-expanded="false"${box.busy ? ' disabled' : ''}>${esc(name)} ▾</button></div>
<label class="feed-link-label" for="${prefix}LinkSummary">조직 기록에 남길 요약 <span class="feed-faint">비우면 연결만</span></label>
<textarea data-autogrow id="${prefix}LinkSummary" class="feed-link-text" data-${prefix}-link-text rows="4" maxlength="2000"${box.busy ? ' disabled' : ''}>${esc(box.summary)}</textarea>
<div class="feed-link-actions"><span class="feed-status" role="status">${esc(box.status)}</span><button type="button" class="feed-small" data-${prefix}-link-cancel${box.busy ? ' disabled' : ''}>취소</button><button type="button" class="feed-small primary" data-${prefix}-link-save data-enter-save-submit${box.busy ? ' disabled' : ''}>저장</button></div>
</div>`;
}

// One organization picker for both screens (ORG-고르기통일): only my organizations (feed-data.js readOrganizations → mine,
// my-organizations.js) in the shared order (organization-order.js). The organization this row is already linked to stays
// shown even when it is not mine, so the current link can be seen and kept; nothing else outside mine is offered.
// S52-01 ③c UI-사업영역조직고르기창: the sheet is the shared picker (area-org-picker.js), one choice: '연결 안 함' first, the groups
// folded (a press opens one), search and the most used. onPick(id | '') as before.
let pick = null;
// FORGET-참고함: 잊지 말기 [조직]만 쓰던 맨 위 한 번에 넣기 줄(top)·창 이름 바꾸기(title)는 그 단추를 없애며 지웠다.
export async function openOrgPicker(trigger, {orgs, mine, selected, onPick}) {
  pick = {orgs, mine, selected, onPick};
  const order = window.KPTUOrganizationOrder, sel = selected || '';
  const offered = (orgs || []).filter(o => (o.active !== false && mine?.has(o.id)) || o.id === sel);
  const list = order?.forPicker ? order.forPicker(offered, sel ? [sel] : []) : offered;
  const groups = order?.groups ? order.groups(list) : [list];
  const used = await usedKeysNow().catch(() => []);
  if (!trigger?.isConnected) return;
  const mineNow = pick;
  // CALL-상대표시정리 ④: 맨 아래 [직접 쓰기](orgWriteInFor). 새로 만들면 그 조직을 이 화면의 조직 목록·내 담당에 더한 뒤 고른 것으로 한다(onPick).
  const create = orgWriteInFor({orgs, mine});
  return openAreaOrgPicker({kind:'org', trigger, used, multi:false, none:'연결 안 함', title:word('연결할 조직'), orgGroups:orderedOrgGroups(groups), selected:sel ? ['o:' + sel] : [], create,
    onCommit:keys => { if (pick !== mineNow) return; const k = [...keys][0] || ''; mineNow.onPick(k.startsWith('o:') ? k.slice(2) : ''); }});
}

// CALL-상대표시정리 ④·S61-52: 조직 고르기 창 [직접 쓰기]의 만들기·비슷한 이름 찾기 — 모든 조직 고르기 창이 이 하나를 쓴다
// (통화·텔레그램 연결, 업데이트 '기록할 곳', 사업 보고 [연결할 곳], 잊지 말기 [연결하기], 할 일 조직 줄, 자료실 일괄 바꾸기).
// orgs: 그 창이 아는 조직 배열(비슷한 이름은 활동 중인 것 전체에서 찾는다 — 중복 방지). 새 조직은 이 배열·mine(Set)에 더한다.
// key(id): 그 창의 값 모양(기본 'o:<id>', 업데이트 '기록할 곳'은 id 그대로). onOrg(org): 새로 만든 조직(창 밖 목록 갱신용).
// 만들기는 feed-data.js createMyOrganization(담당조직 [담당조직 추가]와 같은 표·작업공간 주인 RLS) 한 곳.
export function orgWriteInFor({orgs, mine = null, key = id => 'o:' + id, onOrg = () => {}} = {}) {
  const row = o => ({key:key(o.id), name:o.name || word('이름 없는 조직'), org:o});
  return {
    similar:name => similarOrgs(name, (typeof orgs === 'function' ? orgs() : orgs || []).filter(o => o && o.active !== false)).map(row),
    make:async name => {
      const {org} = await createMyOrganization(name), list = typeof orgs === 'function' ? orgs() : orgs;
      if (Array.isArray(list) && !list.some(o => o.id === org.id)) list.push(org);
      mine?.add?.(org.id); onOrg(org);
      return row(org);
    },
  };
}

export async function saveLinkBox(row, box, rt = window.KPTURuntime) {
  const result = await linkOrganization(row, box.orgId || null, box.orgId ? box.summary : '', rt);
  if (!result.saved) return {saved:null, text:'이 항목이 그사이 사라졌어요. 목록을 다시 불러왔어요.'};
  const name = orgName(pick?.orgs, box.orgId);
  if (!box.orgId) return {saved:result.saved, text:word('조직 연결을 풀었어요.')};
  if (result.recordFailed) return {saved:result.saved, text:word`${name || word('조직')}에 연결했지만 기록을 남기지 못했어요. 조직 화면에서 직접 남겨 주세요.`};
  return {saved:result.saved, text:result.recorded ? `${name || word('조직')}에 연결하고 기록을 남겼어요.` : `${name || word('조직')}에 연결했어요.`};
}
