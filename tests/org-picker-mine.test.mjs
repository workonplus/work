// ORG-고르기통일: 조직을 고르는 칸은 앱 전체에서 내 담당조직만(app/my-organizations.js 한 규칙, 활동 끝난 조직 제외,
// organization-order.js 순서). 예외는 내 프로필 › 담당 사업장(담당을 정하는 곳이라 전체 표시) 한 곳.
// 이 시험은 app/ 소스를 읽어, 조직 표(app_suborganizations)를 읽는 모든 파일이 그 규칙을 쓰거나 이유가 적힌 허용 목록에
// 있어야 통과한다. 새 파일이 규칙 없이 조직을 읽으면 실패한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';
import vm from 'node:vm';
import {selectMyOrganizations, myOrganizationIds, pickMyOrganizations} from '../app/my-organizations.js';
import {prefsStub} from './org-order-fixture.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const APP = join(ROOT, 'app');
const READS_ORGS = /\bapp_suborganizations\b/;
// 규칙 이름: my-organizations.js의 함수들과, 정리함의 옛 별칭(selectBasketOrganizations = selectMyOrganizations).
const USES_RULE = /\b(selectMyOrganizations|pickMyOrganizations|myOrganizationIds|selectBasketOrganizations)\b/;

// 규칙을 쓰지 않아도 되는 파일과 그 이유. 고르기 칸이 없는(이름 표시·자동 판정·편집·내보내기) 곳만 둔다.
const ALLOWED = Object.freeze({
  'app/my-organizations.js': '규칙 자체',
  'app/organization-order.js': '순서 규칙(주석에서 표 이름만 언급)',
  'app/org-name-match.mjs': '이름 비교 규칙(주석에서 표 이름만 언급)',
  'app/org-files-folder.js': '고르기 칸 아님 — 내 작업공간 조직인지 확인하고 폴더 이름을 맞추는 데만 읽음(ORG-기록자료폴더)',
  'app/workplace-detail.js': '조직 한 곳의 상세 읽기·수정(고르기 칸 아님)',
  'app/same-file.js': '이미 있는 파일 알림: 찾은 자료에 연결된 조직 id를 위치 줄 이름으로만 바꿈(고르기 칸 없음)',
  'app/team.js': '사업 보고에 이미 연결된 조직 이름 표시',
  'app/basket-data.js': '정리함 기록에 이미 연결된 조직 이름 표시',
  'app/basket-classification.js': '정리함 AI 분류의 조직 이름 대조(다른 작업이 정리함 쪽을 고침)',
  'app/drive-summary.js': 'Drive 요약 내보내기 표 목록(고르기 칸 아님)',
  'app/org-bulk-delete.js': 'S67-53 여러 개 선택해 삭제: 선택은 suborganizations.js 내 담당조직 목록에서 하고, 이 파일은 그 id로 삭제 요청만 보냄(고르기 칸 없음)',
  'app/link-open.js': '연결 줄에서 조직 기록을 열 때 그 기록의 조직 이름만 함께 읽음(고르기 칸 아님)',
  'app/link-store.js': '연결 고르기는 조직이 아니라 조직 기록을 고르며(제목에 조직 이름 표시), 거울 노트 놓인 곳은 이미 아는 조직 id의 이름만 읽음',
  'app/forget-bargain.js': "잊지 말기 '교섭 건에 넣을까요?' 줄: 후보가 가리키는 교섭 건에 이미 연결된 조직 id의 이름만 읽어 줄 글에 보임(고르기 칸 없음)",
  'app/global-search-people.js': '전체 검색에서 찾은 사람이 든 조직의 이름만 읽어 그 줄에 보임(고르기 칸 아님)',
  'app/home-summary.js': '홈 빠른 입력 고르기 시트의 공용 읽기(조직·담당 행)만 한다. 기록할 곳 고르기는 update-places.js가 규칙을 적용한다',
});

// 사람이 조직을 고르는 칸이 있는 파일: 반드시 규칙을 쓴다.
const PICKERS = Object.freeze({
  'app/update-places.js': '기록할 곳 고르기(홈 업데이트·크게 쓰기)',
  'app/google-tasks.js': '할 일 연결',
  'app/feed-data.js': '통화·텔레그램 소식 조직 연결(내 담당 표시)',
  'app/suborganizations.js': '일정 등록·Google 일정 수정의 관련 담당조직 선택',
  'app/library-upload.js': '자료실 일괄 바꾸기 담당조직',
  'app/basket-manual-link.js': '정리함 [연결하기]',
  'app/tg-contacts.js': '텔레그램 주소록 직책의 조직 고르기',
  'app/weekly-discuss-table.js': '주간보고 3) 상집 논의 요청 줄의 관련 조직 고르기',
});

function appFiles(dir = APP) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      // 판 번호가 붙은 외부 라이브러리 폴더는 앱 소스가 아니다.
      if (/-\d+\.\d+/.test(name) || name === 'node_modules') continue;
      out.push(...appFiles(path));
    } else if (/\.(m?js|html)$/.test(name)) out.push(path);
  }
  return out;
}
const rel = path => relative(ROOT, path).split('\\').join('/');
const source = name => readFileSync(join(ROOT, name), 'utf8');

test('조직 표를 읽는 파일은 모두 내 담당조직 규칙을 쓰거나 이유가 적힌 허용 목록에 있다', () => {
  const readers = appFiles().filter(path => READS_ORGS.test(readFileSync(path, 'utf8')));
  assert.ok(readers.length >= 10, `조직 표를 읽는 파일을 찾지 못함: ${readers.length}`);
  const bad = readers.map(rel).filter(name => !USES_RULE.test(source(name)) && !ALLOWED[name]);
  assert.deepEqual(bad, [], `규칙(my-organizations.js) 없이 조직을 읽는 파일: ${bad.join(', ')}\n고르기 칸이면 pickMyOrganizations를 쓰고, 표시 전용이면 ALLOWED에 이유를 적는다.`);
  for (const [name, why] of Object.entries(ALLOWED)) assert.ok(why.trim().length > 3, `${name}: 허용 이유가 비었음`);
});

test('고르기 칸이 있는 파일은 모두 규칙을 쓴다(허용 목록으로 빠질 수 없다)', () => {
  for (const name of Object.keys(PICKERS)) {
    assert.ok(!ALLOWED[name], `${name}은 고르기 칸이라 허용 목록에 둘 수 없음`);
    assert.match(source(name), USES_RULE, `${name}(${PICKERS[name]})이 my-organizations.js 규칙을 쓰지 않음`);
  }
  // 정리함 [연결하기]: 옛 별칭(basket-ai-handoff.js) 또는 my-organizations.js 어느 쪽이든 규칙이면 된다.
  assert.match(source('app/basket-manual-link.js'), /\b(selectBasketOrganizations|selectMyOrganizations|pickMyOrganizations)\(/);
  // 기록할 곳·할 일 연결·일정 체크는 담당이 없을 때 예전처럼 아무것도 보이지 않는다.
  assert.match(source('app/update-places.js'), /pickMyOrganizations\(os, as, \{whenNone: 'none'\}\)/);
  assert.match(source('app/google-tasks.js'), /pickMyOrganizations\(orgs\|\|\[\],assignments\|\|\[\],\{whenNone:'none'\}\)/);
  assert.match(source('app/suborganizations.js'), /import\('\.\/my-organizations\.js'\)/);
  // S52-01 ③b: 체크 목록 대신 한 줄 + 공용 고르기 창. 고를 수 있는 곳은 여전히 pickerOrganizations()(내 담당조직 규칙).
  assert.match(source('app/suborganizations.js'), /const mine=pickerOrganizations\(\),order=window\.KPTUOrganizationOrder,list=order\.forPicker\(mine,pick\.orgs\(\)\)/); // S52-30: 사업영역 줄이 더해져 고른 담당조직은 pick.orgs()에서 온다
  assert.match(source('app/suborganizations.js'), /const mine=pickerOrganizations\(\);soGoogleHiddenOrgIds=/);
  // 자료실 일괄 바꾸기는 내 담당조직만, 묶기(이미 붙은 자료 보여 주기)는 모든 조직 이름.
  assert.match(source('app/library-upload.js'), /organizations:kind==='organization'\?luBulkOrganizations\(cur\):\[\]/);
  assert.match(source('app/library-upload.js'), /luMyOrganizations=sort\(pickMyOrganizations\(/);
});

test('통화·텔레그램 조직 고르기 창은 내 담당조직(과 지금 연결된 조직)만 보이고 "그 외" 묶음이 없다', () => {
  const link = source('app/feed-link.js');
  assert.doesNotMatch(link, /그 외/);
  // S52-01 ③c: 창은 공용 고르기 창이 되었고 고를 수 있는 곳의 규칙은 그대로.
  assert.match(link, /\(o\.active !== false && mine\?\.has\(o\.id\)\) \|\| o\.id === sel/);
  assert.match(source('app/feed-data.js'), /mine:myOrganizationIds\(rows, mine\)/);
});

// S71-35 ORG-조직관리로모으기(2026-11-26 사용자 "관련 대상 현황 이것도 걍 없애"): 내 프로필의 '담당조직 현황' 체크 칸(옛 예외)은 없앴다 — 조직을 읽지 않는다.
test('내 프로필은 조직을 읽지 않는다(담당 추가·보관은 조직 관리)', () => {
  const profile = source('app/profile-settings.js');
  assert.doesNotMatch(profile, USES_RULE);
  assert.doesNotMatch(profile, READS_ORGS);
});

// ---- 규칙 동작 ----
const orgs = [
  {id: 'a', name: '서울교통공사노동조합', active: true},
  {id: 'b', name: '전국철도노동조합', active: true},
  {id: 'c', name: '끝난 조직', active: false},
  {id: 'd', name: '궤도협의회', active: true},
  {id: 'e', name: '가나다 다른 조직'},
];

test('selectMyOrganizations: 담당 행 × 활동 중 조직, 활동 끝난 조직 제외', () => {
  const r = selectMyOrganizations(orgs, [{organization_id: 'a'}, {organization_id: 'c'}, {organization_id: 'e'}, {organization_id: 'x'}]);
  assert.deepEqual(r.organizations.map(o => o.id), ['a', 'e']);
  assert.equal(r.fallback, false);
  assert.deepEqual([...myOrganizationIds(orgs, [{organization_id: 'b'}])], ['b']);
});

test('selectMyOrganizations: 담당이 없거나 담당 조직이 모두 끝났으면 활동 중 전체 + fallback:true', () => {
  for (const assignees of [[], [{organization_id: 'c'}], [{organization_id: 'x'}]]) {
    const r = selectMyOrganizations(orgs, assignees);
    assert.deepEqual(r.organizations.map(o => o.id), ['a', 'b', 'd', 'e']);
    assert.equal(r.fallback, true);
  }
});

test('pickMyOrganizations: 담당이 있으면 내 것만, 없을 때는 whenNone에 따라 전체(기본) 또는 없음', () => {
  const as = [{organization_id: 'b'}, {organization_id: 'c'}];
  assert.deepEqual(pickMyOrganizations(orgs, as).map(o => o.id), ['b']);
  assert.deepEqual(pickMyOrganizations(orgs, as, {whenNone: 'none'}).map(o => o.id), ['b']);
  assert.deepEqual(pickMyOrganizations(orgs, []).map(o => o.id), ['a', 'b', 'd', 'e']);
  assert.deepEqual(pickMyOrganizations(orgs, [], {whenNone: 'none'}), []);
  assert.deepEqual(pickMyOrganizations(null, null), []);
});

test('고르기 칸 순서: 내 담당조직을 organization-order.js 순서로, 고를 수 없는 조직은 빼고', () => {
  const sandbox = {window: {KPTUViewPrefs: prefsStub()}}; // MULTI ②-3: 묶음·뺄 조직은 내 프로필 설정(시험은 운영자 값)
  vm.runInNewContext(source('app/organization-order.js'), sandbox);
  const order = sandbox.window.KPTUOrganizationOrder;
  const mine = pickMyOrganizations(orgs, ['a', 'b', 'd', 'e'].map(organization_id => ({organization_id})));
  const list = order.forPicker(order.sort(mine));
  assert.deepEqual(Array.from(list, o => o.name), ['전국철도노동조합', '서울교통공사노동조합', '가나다 다른 조직']);
});
