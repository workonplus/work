import {finalPolicies} from './helpers/final-policies.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
// COLLAB-조직목록없음직접입력 덧붙임(11/15 21:07): 한 작업공간의 조직(담당조직) 이름이 다른 작업공간 사람의 화면·API 응답에 나오면 안 된다.
// 이 시험은 DB 쪽 길을 지킨다(실제 DB 시험은 tests/auth-handoff/call-context-people·trash-org-report-db, supabase/tests/authz_sole_owner.sql).
// ① app_suborganizations 표의 읽기 정책은 작업공간 주인(owner)만이고, 그 밖의 정책은 좁히기(restrictive)만 한다.
// ② RLS를 건너뛰는 SECURITY DEFINER 함수 중 조직 표를 읽는 것은 검토한 목록뿐이고, 각각 작업공간 주인 확인 또는 서버가 정한 작업공간 조건으로 묶인다.
//    새 DEFINER 함수가 조직 표를 읽으면 이 시험이 실패한다 — 작업공간 조건을 확인한 뒤 목록에 이유와 함께 더한다.
const DIR = 'supabase/migrations';
const migrations = readdirSync(DIR).filter(f => f.endsWith('.sql')).sort().map(f => [f, readFileSync(`${DIR}/${f}`, 'utf8')]);

// 마지막 정의 기준(같은 이름을 다시 만들면 뒤의 것, drop하면 빠짐).
function latestFunctions() {
  const latest = new Map();
  for (const [file, sql] of migrations) {
    const re = /create\s+(?:or\s+replace\s+)?function\s+([\w."]+)\s*\(([\s\S]*?)\$(\w*)\$([\s\S]*?)\$\3\$([^;]*);/gi;
    for (const m of sql.matchAll(re)) latest.set(m[1].replace(/"/g, '').toLowerCase(), {file, head: m[2] + m[5], body: m[4]});
    for (const d of sql.matchAll(/drop\s+function\s+(?:if\s+exists\s+)?([\w."]+)/gi)) latest.delete(d[1].replace(/"/g, '').toLowerCase());
  }
  return latest;
}

// 검토한 DEFINER 함수(조직 표를 읽음): 이름 → 작업공간 조건 모양.
const OWNER = /private\.app_is_workspace_owner\s*\(|private\.app_is_owner_organization\s*\(/i;
const REVIEWED = {
  'private.app_is_owner_organization': /private\.app_is_workspace_owner\s*\(/i, // 참/거짓만 돌려줌
  'public.app_trash_list': OWNER,
  'public.app_trash_restore': OWNER,
  'public.app_trash_purge': OWNER,
  'public.app_call_work_info': OWNER,
  'public.app_call_edit': OWNER,
  'public.app_call_context_people': /workspace_id\s*=\s*p_workspace/i, // service_role만 실행, 작업공간은 서버(운영자 기능 확인)가 정함
  'private.app_trash_org_before_delete': /returns\s+trigger/i, // 트리거: 부른 사람에게 행을 돌려주지 않음
  // S69 STORE-계정삭제 트리거: 조직 이름을 읽어 돌려주지 않고, 부른 사람 owner 작업공간(v_ws, auth.uid()로 서버가 정함)의 조직 줄만 지운다.
  // ORG-기록자료폴더: 조직 이름은 읽지도 돌려주지도 않고 그 조직의 workspace_id만 읽어, 부른 사람이 주인인 폴더 작업공간(ws)과 같을 때만 짝짓는다.
  'public.app_library_folder_set_org': /not private\.app_is_workspace_owner\(ws\)[\s\S]*select o\.workspace_id into org_ws from public\.app_suborganizations o[\s\S]*org_ws is null or org_ws <> ws/i,
  'private.app_account_delete_run': /delete from public\.app_suborganizations t where t\.workspace_id = v_ws;/i,
  // NTR2 기록 노트 거울(20261210100000): 트리거로만 불리고(실행권 없음) 아무것도 돌려주지 않는다(returns void). 조직 행의 workspace_id로
  // 그 작업공간의 노트만 찾고 쓴다 — 조직 이름은 그 조직 주인 작업공간의 노트 제목으로만 간다.
  'private.app_record_note_org_apply': /where n\.workspace_id = o\.workspace_id and n\.record_kind = 'org' and n\.record_ref = o\.id/i,
  // 맞추기 실패 기록: 조직의 workspace_id만 읽어 '다시 맞출 일' 표(API 권한 없음)에 적는다.
  'private.app_record_note_sync': /select s\.workspace_id into v_ws from public\.app_suborganizations s where s\.id = p_ref/i,
  // NTR3 기록 노트 저장(20261210110000): 노트 행 주인 확인 뒤, 그 노트의 조직을 노트 행의 작업공간으로만 찾는다(이름은 읽지 않음, 돌려주는 값은 개수뿐).
  // NTR4 옛 기록 소급(20261210210000): 실행 표 트리거로만 불리고(실행권 없음) 조직 id만 골라 거울 함수에 넘긴다. 모든 작업공간을 돌지만
  // 조직 이름은 읽지 않고, 노트는 거울 함수가 그 조직 행의 작업공간에만 쓴다. 실행 줄에는 건수만 남는다.
  'private.app_record_note_backfill': /select o\.id from public\.app_suborganizations o\s+where o\.deleted_at is null and \(new\.workspace_id is null or o\.workspace_id = new\.workspace_id\)[\s\S]*l\.workspace_id = o\.workspace_id[\s\S]*b\.workspace_id = o\.workspace_id/i,
  'public.app_record_note_save': /not private\.app_is_workspace_owner\(n\.workspace_id\)[\s\S]*from public\.app_suborganizations s\s+where s\.id = n\.record_ref and s\.workspace_id = n\.workspace_id/i,
  // NTR5 사업 영역 이름으로 찾기(20261210230000): 트리거·소급에서만 불리고(실행권 없음) 조직 이름은 그 보고 작업공간(p_ws) 안에서 비교에만 쓴다.
  // 돌려주는 값은 같은 작업공간 사업 영역 id 하나뿐(이름 없음). 연결 줄·보고도 같은 작업공간만.
  // TRASH-30일자동비우기(20261212100000): 예약 전용(어떤 API 역할에도 실행권 없음). 조직 이름은 읽지 않고 휴지통에 30일 넘게 있던 조직 id만 골라
  // 그 행을 지운다(작업공간 구분 없이 날짜로만 — 남의 행을 누구에게도 보여 주지 않는다). 돌려주는 값은 지운 개수 하나.
  'private.app_trash_auto_purge': /for r in select o\.id from public\.app_suborganizations o\s+where o\.deleted_at is not null and o\.deleted_at < v_cut[\s\S]*delete from public\.app_suborganizations o where o\.id = r\.id and o\.deleted_at is not null;[\s\S]*return v_total;/i,
  // ORN1 조직 폴더 번호(20261217150000): 그 작업공간 주인만(p_workspace 주인 확인 뒤), 그 작업공간 조직 행만 번호를 매기고 그 작업공간 폴더·노트만 고친다.
  // 다른 작업공간 조직 id를 보내도 live(같은 작업공간)에 없어 무시된다. 조직 이름은 그 작업공간 폴더 이름에만 쓰고, 돌려주는 값은 숫자뿐.
  'public.app_org_numbers_apply': /not private\.app_is_workspace_owner\(p_workspace\)[\s\S]*where s\.workspace_id = p_workspace and s\.deleted_at is null[\s\S]*where f\.workspace_id = p_workspace and s\.workspace_id = p_workspace[\s\S]*'folders_renamed', v_folders/i,
  // NOTE-기록넣기 DB ①(note_embed_read, 요청 #4980): 넣은 기록이 내 휴지통에 있는지와 그 제목(조직 이름 · 한 줄)만 답한다. authenticated만 실행.
  // 작업공간은 서버가 정한다(부른 사람이 주인인 작업공간). 남의 조직 기록은 없는 것과 같은 답(null)이다.
  'private.app_embed_hidden': /from public\.app_suborganization_updates u join public\.app_suborganizations o on o\.id = u\.organization_id\s+where u\.id = p_id and \(u\.deleted_at is not null or o\.deleted_at is not null\)\s+and o\.workspace_id = any \(array\(select private\.app_my_owner_workspaces\(\)\)\)/i,
  // RLS-주인확인한번 ③(20270101050000): 읽기 정책이 질의마다 한 번 부른다. 조직 id만(이름 없음), 부른 사람이 주인인 작업공간(auth.uid()로 서버가 정함) 것만. authenticated만 실행.
  // 휴지통 조직의 id도 준다 — app_is_owner_organization과 같은 답이어야 딸린 줄이 보이는 범위가 그대로다.
  'private.app_my_owner_organizations': /^\s*select o\.id\s+from public\.app_suborganizations o\s+where o\.workspace_id in \(select private\.app_my_owner_workspaces\(\)\)\s*$/i,
  'private.app_report_area_by_name': /from public\.app_suborganizations so[\s\S]*l\.workspace_id = p_ws[\s\S]*m\.workspace_id = p_ws[\s\S]*where so\.workspace_id = p_ws/i,
};

test('조직 표를 읽는 SECURITY DEFINER 함수는 검토한 목록뿐이고, 모두 작업공간 조건으로 묶인다', () => {
  const found = [];
  for (const [name, {head, body}] of latestFunctions()) {
    if (!/security\s+definer/i.test(head) || !/app_suborganizations/i.test(body)) continue;
    found.push(name);
    assert.ok(REVIEWED[name], `${name}: 검토하지 않은 DEFINER 함수가 조직 표를 읽음`);
    assert.match(name === 'private.app_trash_org_before_delete' ? head : body, REVIEWED[name], `${name}: 작업공간 조건 없음`);
  }
  assert.deepEqual(found.sort(), Object.keys(REVIEWED).sort());
});

test('조직 이름을 돌려주는 DEFINER 함수는 anon·PUBLIC에 실행 권한이 없다', () => {
  for (const name of ['public.app_trash_list', 'public.app_call_context_people', 'public.app_call_work_info']) {
    const short = name.split('.')[1];
    let grantedToAnon = false;
    for (const [, sql] of migrations) {
      for (const g of sql.matchAll(new RegExp(`(grant|revoke)\\s+(?:all|execute)[^;]*?function\\s+public\\.${short}\\b[^;]*?\\b(to|from)\\s+([^;]+);`, 'gi'))) {
        if (/\b(anon|public)\b/i.test(g[4])) grantedToAnon = g[1].toLowerCase() === 'grant';
      }
    }
    assert.equal(grantedToAnon, false, `${name}: anon/PUBLIC 실행 권한`);
  }
});

test('app_suborganizations 정책: 허용(permissive) 정책은 작업공간 주인 확인 하나뿐', () => {
  const permissive = [...finalPolicies().values()].filter(p => p.table === 'app_suborganizations' && p.kind === 'permissive');
  assert.deepEqual(permissive.map(p => p.name), ['task12a_owner_all']);
  assert.equal(permissive[0].roles, 'authenticated');
  // 읽기(USING)는 2026-12-20부터 '질의마다 한 번 묻기'(내가 owner인 작업공간들), 쓰기(WITH CHECK)는 쓰는 줄마다 주인 확인.
  assert.equal(permissive[0].using, 'workspace_id = any (array(select private.app_my_owner_workspaces()))');
  assert.equal(permissive[0].check, 'private.app_is_workspace_owner(workspace_id)');
});
