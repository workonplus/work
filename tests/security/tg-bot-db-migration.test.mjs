// 정적 시험(DB 없음): TGBOT-2-db(20261226000000_tg_bot_db, 설계 docs/design/tg-bot-db.md).
// 지킬 것: 다시 만든 문지기·목록 여덟은 앞 판 줄을 하나도 빼지 않고 정해진 줄만 바꿈, 기존 묶음 도구 열셋의 갈래 그대로, 봇 도구는 모두 고정 case·자리 함수는 NOT_READY,
// 봇 쓰기 목록에 원장 쓰기·통화 고치기·텔레그램 보내기 없음, 서버 키 함수는 기록 표를 만지지 않음, 암호문을 돌려주는 함수는 하나, 되돌리기 파일이 앞 판 원문 그대로, 문서와 함수 이름이 같음.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const stem='20261226000000_tg_bot_db';
const migration=read('supabase/migrations/'+stem+'.sql'),rollback=read('docs/'+stem+'.rollback.sql'),doc=read('docs/design/tg-bot-db.md');
const clients=read('supabase/migrations/20261217180000_mcp_clients.sql'),tg2=read('supabase/migrations/20261217140000_tg_send_2_db.sql');
const body=(src,fname)=>{const re=new RegExp('create (or replace )?function '+fname.replace('.','\\.')+'\\(','g');const all=[...src.matchAll(re)];
 assert.ok(all.length,'missing '+fname);const i=all.at(-1).index,a=src.indexOf('$$',i),b=src.indexOf('$$',a+2);return src.slice(a+2,b);};
const code=migration.replace(/--[^\n]*/g,'');
const list=fname=>[...body(migration,fname).matchAll(/'([a-z0-9_]+)'/g)].map(m=>m[1]);
const READ=list('private.app_mcp_tgb_read_tools'),BOT_WRITE=list('private.app_mcp_bot_write_tools'),EXT=list('private.app_mcp_write_ext_tools');
const PREV=[[clients,'private.app_mcp_gate'],[clients,'private.app_mcp_write_check'],[clients,'private.app_mcp_write_gate'],[clients,'private.app_mcp_w_area_open'],
 [clients,'public.app_mcp_attach_commit'],[clients,'public.app_mcp_write_tools'],[tg2,'private.app_mcp_write_ext_tools'],[tg2,'private.app_mcp_write_ext']];

test('replaced gates keep every line of the previous edition except the lines this change names', () => {
  // 앞 판에서 바뀌어도 되는 줄(연결 종류 general → general·bot, 읽기 상한 숫자, 도구 목록 끝, 목록 답 끝 줄, 묶음 목록 배열).
  const mayChange=[/v_c\.kind <> 'general'/,/c\.kind = 'general'/,/>= 20$/,/>= 300 then$/,/'web2_bargaining_case_get'\) then$/,/사진 전용 연결\(kind photo\)은 읽기 도구를 못 쓴다\.$/,
    /-- 5\. 상한\(이 연결만 센다\)/,/-- 일반 연결만·운영자 기능/,/'photo', coalesce\(\(v_c ->> 'photo'\)::boolean, false\)\);$/,/'tg_send', v_ok and coalesce\(/,/^\s*(select array\[)?'web2_/,/\]::text\[\]$/];
  for (const [src,fname] of PREV) {
    const now=new Set(body(migration,fname).split('\n').map(l=>l.trim()));
    const lost=body(src,fname).split('\n').map(l=>l.trim()).filter(l=>l&&!now.has(l)&&!mayChange.some(re=>re.test(l)));
    assert.deepEqual(lost,[],fname);
    // 되돌리기 파일은 앞 판 본문을 글자 그대로 되살린다.
    assert.ok(rollback.includes('$$'+body(src,fname)+'$$;'),'rollback restores '+fname);
  }
  // 사전 조건은 여덟 함수의 앞 판 해시를 본다.
  assert.equal((migration.slice(0,migration.indexOf('-- ① 연결 표')).match(/md5\(p\.prosrc\) = '[0-9a-f]{32}'/g)||[]).length,8);
});

test('tool lists: old thirteen bundle tools unchanged, every bot tool is a fixed case, bot write list excludes ledger writes, call edit and Telegram send', () => {
  const old=[...body(tg2,'private.app_mcp_write_ext_tools').matchAll(/'([a-z0-9_]+)'/g)].map(m=>m[1]);
  assert.deepEqual(EXT.slice(0,13),old);
  const tgb=EXT.slice(13);assert.equal(tgb.length,26);assert.ok(tgb.every(n=>/^tgb_[a-z_]+$/.test(n)));assert.equal(new Set(tgb).size,26);
  const ext=body(migration,'private.app_mcp_write_ext');
  for (const n of tgb) assert.ok(ext.includes(`elsif p_tool = '${n}' then\n    return private.app_mcp_w_${n}(p_args);`),n);
  for (const line of body(tg2,'private.app_mcp_write_ext').split('\n').filter(l=>/return private\./.test(l))) assert.ok(ext.includes(line),line.trim());
  assert.doesNotMatch(ext,/execute|format\(/i);                                         // 동적 SQL 없음
  // 읽기 봇 도구는 갈래에 있는 이름 + 구글 읽기 기록 이름 하나.
  assert.deepEqual(READ.filter(n=>!tgb.includes(n)),['tgb_google_read']);
  const writeTgb=tgb.filter(n=>!READ.includes(n));
  assert.deepEqual(BOT_WRITE.filter(n=>n.startsWith('tgb_')).sort(),writeTgb.slice().sort());
  assert.deepEqual(BOT_WRITE.filter(n=>!n.startsWith('tgb_')),['web2_record_get','web2_note_create','web2_note_edit','web2_update_create','web2_update_edit','web2_trash',
    'web2_work_line_add','web2_org_record_add','web2_org_record_edit','web2_business_record_add','web2_business_record_edit','web2_attach_file','web2_attach_drive_file','web2_family_line_set']);
  for (const n of ['web2_ledger_add','web2_ledger_supersede','web2_call_edit',...old.filter(x=>x.startsWith('web2_tg_'))]) assert.ok(!BOT_WRITE.includes(n),n);
  // 호출 기록 표가 모든 봇 도구 이름과 기능 갈래가 쓰는 종류·동작을 받는다.
  const chk=name=>code.slice(code.indexOf(`add constraint ${name} check`)).split(';')[0];
  for (const n of tgb) assert.ok(chk('app_mcp_write_log_tool_check').includes(`'${n}'`),n);
  for (const n of READ) assert.ok(chk('app_mcp_read_log_tool_check').includes(`'${n}'`),n);
  for (const k of ['document','reading','habit','plant_record','report','alert','commitment','google','note','org_record']) assert.ok(chk('app_mcp_write_log_kind_check').includes(`'${k}'`),k);
  for (const a of ['create','edit','append','read','set','mark','close','add','undo']) assert.ok(chk('app_mcp_write_log_action_check').includes(`'${a}'`),a);
});

test('placeholders: one invoker function per bot tool, gate first, NOT_READY for the 22 not built here', () => {
  const tgb=EXT.slice(13),mine=['tgb_names_find','tgb_recent_targets','tgb_undo','tgb_google_gate'];
  for (const n of tgb) {
    const i=code.indexOf(`create function private.app_mcp_w_${n}(p_args jsonb)`);assert.ok(i>0,n);
    const head=code.slice(i,code.indexOf('$$',i));assert.match(head,/returns jsonb\s+language plpgsql\s+security invoker\s+set search_path = ''/,n);
    assert.ok(code.includes(`revoke all on function private.app_mcp_w_${n}(jsonb) from public, anon, service_role;\ngrant execute on function private.app_mcp_w_${n}(jsonb) to authenticated;`),n);
    if (mine.includes(n)) continue;
    const b=body(migration,`private.app_mcp_w_${n}`).trim();
    assert.equal(b,`begin\n  perform private.app_mcp_${READ.includes(n)?'tgb_read_gate':'write_gate'}('${n}');\n  raise exception using errcode = 'PT503', message = 'NOT_READY';\nend`,n);
  }
  assert.equal(tgb.filter(n=>!mine.includes(n)).length,22);
});

test('server-key functions: service role only, never touch record tables, ciphertext leaves through key_take only', () => {
  const svc=[...code.matchAll(/^create function (public\.app_tg_bot_[a-z_]+)\(([^)]*)\)/gm)].map(m=>m[1]);
  const appFns=['public.app_tg_bot_status','public.app_tg_bot_code_start','public.app_tg_bot_unlink'];
  assert.equal(svc.length,25);
  for (const f of svc) {
    const b=body(migration,f);
    assert.doesNotMatch(b,/public\.app_(notes|note_folders|suborganization|spaces|business_records|meetings|ledger|mcp_write_log|mcp_read_log|family|calls|feed|documents|library)/,f);
    const grants=[...code.matchAll(new RegExp('^grant execute on function '+f.replace('.','\\.')+'\\([^)]*\\) to ([a-z_]+);','gm'))].map(m=>m[1]);
    assert.deepEqual(grants,[appFns.includes(f)?'authenticated':'service_role'],f);
    // 화면 쪽 함수는 위임 열쇠를 거절한다.
    if (appFns.includes(f)) assert.match(b,/coalesce\(\(select auth\.jwt\(\)\) ->> 'client_id', ''\) <> '' then\s+raise exception using errcode = 'PT403', message = 'NOT_ALLOWED'/,f);
    // 암호문을 답에 싣는 함수는 key_take 하나.
    assert.equal(/'refresh_ct'/.test(b),f==='public.app_tg_bot_key_take',f);
    // 문서에 이름이 있다.
    assert.ok(doc.includes('`'+f.replace('public.','')+'(')||doc.includes('`'+f+'('),f+' in docs/design/tg-bot-db.md');
  }
  // 봇 표 아홉: RLS 켬, 모든 API 역할에서 권한을 걷고 읽기 권한 둘만 준다. 열쇠 표에는 권한·정책이 없다.
  const tables=[...code.matchAll(/^create table public\.(app_tg_bot_[a-z]+) \(/gm)].map(m=>m[1]);assert.equal(tables.length,9);
  for (const tbl of tables) {
    assert.ok(code.includes(`alter table public.${tbl} enable row level security;`),tbl);
    assert.ok(code.includes(`revoke all on table public.${tbl} from public, anon, authenticated, service_role;`),tbl);
  }
  const tableGrants=[...code.matchAll(/^grant [^;]* on table public\.(app_tg_bot_[a-z]+) to ([a-z_]+);/gm)].map(m=>m[0].replace(/\s+/g,' '));
  assert.deepEqual(tableGrants,['grant select (workspace_id, enabled, linked_at, paired_at, disconnected_at, broken_at, last_direct_at, locked_at, updated_at) on table public.app_tg_bot_links to authenticated;',
    'grant select on table public.app_tg_bot_updates to authenticated;']);
  assert.deepEqual([...code.matchAll(/^create policy ([a-z_]+) on public\.(app_tg_bot_[a-z]+) for ([a-z]+) to ([a-z]+)/gm)].map(m=>m.slice(1).join(' ')),
    ['app_tg_bot_links_owner_select app_tg_bot_links select authenticated','app_tg_bot_updates_owner_select app_tg_bot_updates select authenticated']);
  // 이 파일은 봇 연결 줄·기능 줄을 넣지 않고 봇 줄 스위치를 켜지 않는다(SQL로만, 운영에서).
  assert.doesNotMatch(code,/insert into public\.(app_mcp_clients|app_operator_features)|set enabled = true, write_on = true|write_on = true/);
  assert.doesNotMatch(code,/\bto (anon|public)\b|disable row level|net\.http|vault\.|rtw_/i);
});
