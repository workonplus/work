// TGSEND2 PR5(요청 #4636, 설계 docs/design/tg-send-2.md 4절) 전수 정적 검사: 텔레그램으로 글이 나가는 길은 하나뿐이고,
// 단체방은 사람이 방 이름·인원수를 보고 WORK ON+ [보내기]를 누른 뒤에만 나간다 — 화면·서버·AI 연결·폰 앱·수집 어디에도 그 단계를 건너뛰는 길이 없다.
// 네트워크·DB 없음. 저장소의 실행 코드(시험·문서·DB 변경 파일 제외)를 모두 읽는다. 동작은 tg-send-2.test.mjs·tests/auth-handoff/tg-group-add-db.test.mjs가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DIRS = ['app', 'supabase/functions', 'android-app', 'basket-pc', 'cloudflare', 'personal', 'scripts', 'share', 'blog', 'about', '.github/workflows'];
const CODE = /\.(m?js|ts|tsx|html|py|kt|kts|java|ya?ml|sh|json|xml)$/;
function walk(dir, out = []) {
  let names = [];
  try { names = readdirSync(dir); } catch { return out; }
  for (const name of names) {
    if (name === 'node_modules' || name === '.git' || name === 'build') continue;
    const path = join(dir, name), st = statSync(path);
    if (st.isDirectory()) walk(path, out);
    else if (CODE.test(name) && st.size < 2_000_000) out.push(path);
  }
  return out;
}
const files = DIRS.flatMap(d => walk(join(ROOT, d))).map(p => ({name: relative(ROOT, p).split('\\').join('/'), text: readFileSync(p, 'utf8')}));
const having = re => files.filter(f => re.test(f.text)).map(f => f.name).sort();
const read = name => readFileSync(join(ROOT, name), 'utf8');

test('전수: 내 이름으로 글·파일을 내보내는 코드는 tg-send/telegram.ts 한 파일뿐이고, 봇(tg-bot/core.mjs)은 연결한 본인에게만 답한다', () => {
  assert.ok(files.length > 3000, `실행 코드를 빠짐없이 읽었는지: ${files.length}`);
  assert.deepEqual(having(/api\.telegram\.org|messages\.(SendMessage|SendMedia|SendMultiMedia|ForwardMessages|SendInlineBotResult|SendScheduledMessages)\b|\bsend_message\(|\bsend_file\(|\bforward_messages\(|\bsendMessage\b/), ['supabase/functions/_shared/tg-bot/core.mjs', 'supabase/functions/tg-send/telegram.ts']);
  assert.deepEqual(having(/api\.telegram\.org/), ['supabase/functions/_shared/tg-bot/core.mjs']);
  const tg = read('supabase/functions/tg-send/telegram.ts');
  // 그 파일 안에서도 보내는 호출은 send·sendMedia 두 함수 안 세 곳(글 한 통·첨부 한 통·첨부 묶음)뿐이다. 전달·예약·봇 결과 보내기는 없다.
  assert.equal(tg.match(/new Api\.messages\.Send\w+\(/g).length, 3);
  assert.doesNotMatch(tg, /ForwardMessages|scheduleDate|SendInlineBotResult/);
});

// 봇은 남에게 보내는 길이 아니다: 받는 방 번호는 늘 '1:1 방이고 방 번호 = 보낸 사람 번호'를 지난 본인이거나 DB에 묶인 본인이다. 사용자 계정으로 보내지도, 전달하지도 않는다.
test('봇: 답은 연결한 본인의 1:1 방으로만 나가고, 단체방·다른 사람·전달·내 계정으로 보내기는 없다', () => {
  const bot = read('supabase/functions/_shared/tg-bot/core.mjs');
  const person = bot.slice(bot.indexOf('function personOf('), bot.indexOf('return { userId: from.id, chatId: chat.id };'));
  assert.ok(person.length > 0);
  assert.match(person, /chat\.type !== 'private'[^\n]*return null;/); assert.match(person, /from\.id !== chat\.id\) return null;/);
  // 받는 방 번호를 적는 자리 전부: 받은 1:1 방 또는 DB에 묶인 방. 글 내용이나 기록에서 온 번호는 없다.
  const to = [...bot.matchAll(/\bchat_id(?:: |', String\()([\w.[\]]+)/g)].filter(m => !/tg_$/.test(bot.slice(Math.max(0, m.index - 3), m.index))).map(m => m[1]);
  assert.ok(to.length >= 8);
  for (const v of to) assert.ok(['target.chatId', 'person.chatId', 'chatId', 'mine[0].tg_chat_id'].includes(v), v);
  const targets = [...bot.matchAll(/\bchatId: ([\w.]+)/g)].map(m => m[1]);
  assert.deepEqual([...new Set(targets)].sort(), ['chat.id', 'link.tg_chat_id']);
  for (const m of bot.matchAll(/const chatId = ([^;]+);/g)) assert.match(m[1], /^(query\.)?message\.chat\.id$/);
  const all = files.filter(f => /^supabase\/functions\/(_shared\/)?tg-bot\//.test(f.name)).map(f => f.text).join('\n');
  assert.doesNotMatch(all, /forwardMessage|copyMessage|api\.telegram\.org\/bot[^`]*sendMessage|new Api\.|StringSession|from ['"][^'"]*tg-send\//);
  // DB도 묶을 때 방 번호가 본인 번호와 다르면 거절한다.
  const sql = read('supabase/migrations/20261226000000_tg_bot_db.sql'), pair = sql.slice(sql.indexOf('create function public.app_tg_bot_pair_claim'));
  assert.match(pair.slice(0, 1200), /p_tg_chat_id is distinct from p_tg_user_id then\s*raise exception/);
});

test('전수: 확인된 일 잡기·화면 확인 함수를 부르는 곳은 tg-send 한 곳, 화면 확인 요청을 보내는 곳은 확인 칸 자료 파일 한 곳', () => {
  assert.deepEqual(having(/app_tg_send_claim|app_tg_send_app_confirm|app_tg_send_group_base/), ['supabase/functions/tg-send/handler.ts']);
  assert.deepEqual(having(/action=app-confirm|["']app-confirm["']/), ['app/tg-confirm-data.js', 'supabase/functions/tg-send/handler.ts']);
  // AI 연결(mcp-read)은 화면 확인 길을 모른다 — 대화 확인(mcp-confirm) 하나만 넘기고, 그 길은 DB가 엄격 등급(단체방은 늘 엄격)을 거절한다.
  const mcp = files.filter(f => f.name.startsWith('supabase/functions/mcp-read/')).map(f => f.text).join('\n');
  assert.doesNotMatch(mcp, /app-confirm|app_tg_send_app_confirm|app_tg_send_claim|app_tg_contact_app_add_group|app-find-groups/);
  // 폰 앱·PC 도우미·Worker·수집·예약 작업은 보내기·확인 길을 부르지 않는다(알림은 확인 화면을 열기만 한다).
  for (const f of files.filter(f => !f.name.startsWith('app/') && !f.name.startsWith('supabase/functions/tg-send/') && !f.name.startsWith('supabase/functions/mcp-read/')))
    assert.doesNotMatch(f.text, /functions\/v1\/tg-send|web2_tg_send_(prepare|confirm)|app_tg_send_(app_confirm|claim|queue)|mcp-confirm/, f.name);
});

test('화면: [보내기] 요청은 확인 칸의 사람이 누른 단추에서만 나간다(저절로 누르는 코드 없음, 인원수를 못 읽은 단체방 초안은 단추가 닫힘)', () => {
  const callers = files.filter(f => f.name.startsWith('app/') && /\bsendDraft\b/.test(f.text)).map(f => f.name).sort();
  assert.deepEqual(callers, ['app/tg-confirm-data.js', 'app/tg-confirm.js']);
  const src = read('app/tg-confirm.js');
  assert.equal(src.match(/\bsendDraft\(/g).length, 1);
  // sendDraft는 send() 안에서만, send()는 [data-tgc-send] 누름 처리 한 곳에서만 불린다. 준비 안 된 초안(ready=false)은 send()가 바로 돌아간다.
  const send = src.slice(src.indexOf('async function send(button)'), src.indexOf('async function cancel()'));
  assert.match(send, /if \(busy \|\| !d\?\.ready\) return;[\s\S]*await sendDraft\(rt, d\)/);
  assert.equal(src.match(/\bsend\(button\)/g).length, 2); // 정의 + 누름 처리
  assert.match(src, /const button = t\.closest\?\.\('\[data-tgc-send\]'\);\s*if \(button\) \{ void send\(button\); return; \}/);
  // 단추를 코드로 누르거나 누름 이벤트를 지어내는 곳이 없다.
  for (const f of files.filter(f => f.name.startsWith('app/') && /data-tgc-send|tgc-actions/.test(f.text)))
    assert.doesNotMatch(f.text, /\.click\(\)|dispatchEvent\(|requestSubmit\(/, f.name);
  const model = read('app/tg-confirm-model.mjs');
  assert.match(model, /ready: !list\.some\(f => f\?\.pending\) && \(!group \|\| members !== null\)/);
});

test('서버: 단체방 일은 사람이 앱에서 확인한 일만 견줄 인원수를 받고, 못 받으면 텔레그램에 연결하지 않는다', () => {
  const sql = read('supabase/migrations/20261227140000_tg_group_add.sql').replace(/--[^\n]*/g, '');
  const base = sql.slice(sql.indexOf('create function public.app_tg_send_group_base'), sql.indexOf('revoke all on function public.app_tg_send_group_base'));
  assert.match(base, /s\.status = 'sending' and s\.confirm_level = 'strict' and s\.confirm_via = 'app' and i\.peer_kind <> 'user'/);
  // 화면에서 단체방을 주소록에 넣는 함수는 위임 열쇠(AI 연결)를 거절한다.
  const add = sql.slice(sql.indexOf('create function public.app_tg_contact_app_add_group'), sql.indexOf('revoke all on function public.app_tg_contact_app_add_group'));
  assert.match(add, /auth\.uid\(\)\) is null or coalesce\(\(select auth\.jwt\(\)\) ->> 'client_id', ''\) <> ''/);
  const h = read('supabase/functions/tg-send/handler.ts');
  const at = h.indexOf('const isGroup = (it: Item)'), keyAt = h.indexOf('const key = await sessionKeyOf(env.sessionKey)', at);
  assert.ok(at > 0 && keyAt > at);
  const job = h.slice(at, keyAt);
  // 견줄 값이 없는 줄이 하나라도 있으면 멈춘다 — 이 검사는 세션 풀기·연결보다 앞에 있다.
  assert.match(job, /if \(!items\.every\(\(it\) => base\.has\(it\.item_id\)\)\) \{\s*await stop\("ERROR"\);\s*return;/);
  // 보내기 직전: 인원수를 못 읽으면(null) 보내지 않는다.
  assert.match(h, /if \(!g \|\| g\.members == null \|\| g\.members < 1\) reason = "GONE";/);
});

test('글 고치기: 부르는 곳은 확인 칸 자료 파일 한 곳(서버·AI 연결·폰 앱에는 없음), 고치는 동안 [보내기]가 없고 보내는 해시는 서버가 돌려준 것뿐', () => {
  assert.deepEqual(having(/app_tg_send_app_edit|app_tg_send_edit_core/), ['app/tg-confirm-data.js']);
  assert.deepEqual(files.filter(f => f.name.startsWith('app/') && /\beditDraft\(rt,/.test(f.text)).map(f => f.name).sort(), ['app/tg-confirm-data.js', 'app/tg-confirm.js']);
  const data = read('app/tg-confirm-data.js'), src = read('app/tg-confirm.js');
  // 보내는 것은 초안·지금 해시·글뿐이고, 화면 값은 서버 답(글·해시 한 쌍)으로만 바뀐다.
  assert.match(data, /body: \{p_job: d\.id, p_hash: d\.hash, p_text: text\}/);
  assert.match(data, /const next = \{\.\.\.d, text: out\.text, hash: String\(out\.content_hash\)/);
  const send = src.slice(src.indexOf('async function send(button)'), src.indexOf('async function cancel()'));
  assert.match(send, /const d = shown;\s*if \(editing\) return;/);
  assert.equal(src.match(/data-tgc-send\$\{/g).length, 1); // [보내기]를 그리는 자리는 보는 글일 때 한 곳
  const sql = read('supabase/migrations/20270104000000_tg_send_app_edit.sql').replace(/--[^\n]*/g, '');
  for (const name of ['private.app_tg_send_edit_core', 'public.app_tg_send_app_edit']) {
    const fn = sql.slice(sql.indexOf(`create function ${name}(`), sql.indexOf(`revoke all on function ${name}(`));
    assert.match(fn, /auth\.uid\(\)\) is null or coalesce\(\(select auth\.jwt\(\)\) ->> 'client_id', ''\) <> ''/, name);
  }
});
