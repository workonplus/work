// S52-09 UI-요청상자통일(요청함 11/07 10:52, 시안 docs/design/mockups/home-asks-box.html): 홈 '나한테 온 요청'·'잊지 말기'와 정리함 '나한테 온 요청'은
// 공용 부품 하나(app/notice-box.mjs)로 그린다 — 같은 상자·머리 줄·줄·버튼, 색만 다르다. 지어낸 글만 쓴다(DOM 없음).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.window ??= {KPTURuntime: null, addEventListener() {}, dispatchEvent() {}};
const nb = await import('../app/notice-box.mjs');
const {forgetOpenCount} = await import('../app/inbox-count.js');
const read = rel => readFileSync(new URL('../app/' + rel, import.meta.url), 'utf8');

test('줄: 내용 한 줄 + 아래 작은 줄(왼쪽 글, 오른쪽 [이미 함][참고함][무시]), 글은 글자로만', () => {
  const html = nb.rowHtml({id: 'r1', body: '<b>가짜</b> 요청', meta: 'A방 · 10/6'});
  assert.match(html, /^<li class="nbx-item" data-nbx-row="r1"><p class="nbx-body">&lt;b&gt;가짜&lt;\/b&gt; 요청<\/p><div class="nbx-row2"><span class="nbx-meta">A방 · 10\/6<\/span>/);
  const acts = [...html.matchAll(/data-nbx-act="([a-z]+)"[^>]*>([^<]*)</g)].map(m => [m[1], m[2]]);
  assert.deepEqual(acts, [['done', '이미 함'], ['noted', '참고함'], ['dismissed', '무시']]);
  // 버튼은 UI-버튼6가지 부품만: 줄 안 동작은 ③ 글자 버튼(× 아이콘 없음 — FORGET-줄단추정리).
  assert.equal([...html.matchAll(/class="row-act nbx-act"/g)].length, 3);
  assert.doesNotMatch(html, /nbx-x|nbx-fold/);
  assert.equal([...nb.rowHtml({id: 'r', body: 'x', busy: true}).matchAll(/ disabled/g)].length, 3);
});

test('머리 줄: 제목 · 개수(있을 때) · 흐린 글 · [열기 ›], 없으면 한 줄', () => {
  assert.equal(nb.headHtml({title: '나한테 온 요청', count: 2, faint: '· 텔레그램 ·', countAttr: 'data-asks-count', open: {attr: 'data-goto="basket"', label: '정리함 열기 ›'}}),
    '<div class="nbx-head"><span class="nbx-title">나한테 온 요청</span><span class="nbx-n" data-asks-count>2</span><span class="nbx-faint">· 텔레그램 ·</span><button type="button" class="row-act nbx-open" data-goto="basket">정리함 열기 ›</button></div>');
  assert.equal(nb.headHtml({title: '잊지 말기', count: 0, faint: '· 새 제안 없음 ·'}), '<div class="nbx-head is-one"><span class="nbx-title">잊지 말기</span><span class="nbx-faint">· 새 제안 없음 ·</span></div>');
  assert.match(nb.boxHtml({head: '', rows: [], status: '삭제했어요', undo: true}), /<p class="nbx-status" role="status" aria-live="polite">삭제했어요 <button type="button" class="row-act nbx-undo" data-nbx-undo>되돌리기<\/button><\/p>/);
  assert.equal(nb.NB_UNDO_MS, 5000);
});

test('같은 부품 하나: 정리함 한 목록의 줄은 notice-box.mjs로 그리고, 따로 줄·버튼을 만들지 않는다', () => {
  // S52-20 ②: 옛 홈 두 상자(asks-box.js·home-family.js)는 삭제했다.
  for (const f of ['home-family.js', 'asks-box.js']) assert.throws(() => read(f), /ENOENT/, f);
  // S52-20: 정리함 안은 상자 없이 한 목록(forget-list.js)이고, 그 줄도 같은 부품(rowHtml) — 따로 줄·버튼 HTML 없음.
  assert.doesNotMatch(read('inbox-todos.js'), /mountAsksBox|asksHost/);
  const fl = read('forget-list.js');
  assert.match(fl, /from '\.\/notice-box\.mjs'/); assert.doesNotMatch(fl, /rowHtml\(\{id: `(c|n):/, 'FORGETWORK: 업무 제안 줄(c·n)은 그리지 않는다'); assert.match(fl, /rowHtml\(\{id: `f:/); assert.match(fl, /rowHtml\(\{id: `u:/);
  assert.doesNotMatch(fl, /<li class=|class="[^"]*nbx-(act|x|head|item)/, 'forget-list.js: 줄·버튼 HTML은 공용 부품만');
  assert.match(read('basket.js'), /<section class="nbx forget-list" data-nbx-tone="list" data-forget-section[^>]*><ul class="nbx-list"(?: role="list")? data-basket-rows id="basketRows"><\/ul>/); // V90-HM5: 두 묶음이 그려지면 목록(ul)이 내용만 내므로(display:contents) 목록 뜻(role="list")을 분명히 단다
  // QUICK-입력정리(2026-11-28): 홈의 잊지 말기 칩은 입력 막대째 지웠다 — home-summary.js는 숫자만 센다(그리는 것 없음).
  const hs = read('home-summary.js');
  assert.doesNotMatch(hs, /forgetChipHtml|innerHTML|headHtml|markBox|mountAsksBox|<li |class="[^"]*nbx-(act|x|head|item)/);
  // 모양은 ui-standard.css 한 곳(화면 id 없음), 색만 tone으로. 옛 화면별 규칙·날짜 밑 요약 줄 규칙은 없다.
  const ui = read('ui-standard.css');
  const block = ui.slice(ui.indexOf('/* ===== UI-요청상자통일'), ui.indexOf('/* ===== UI-버튼6가지'));
  assert.match(block, /\.nbx\{ --nbx-ink:var\(--kptu-info\); --nbx-bg:var\(--kptu-info-soft\);/);
  assert.match(block, /\.nbx\[data-nbx-tone="forget"\]\{ --nbx-ink:var\(--kptu-warning\); --nbx-bg:var\(--kptu-warning-soft\); \}/);
  assert.doesNotMatch(block.slice(block.indexOf('*/')), /#\w|button\.[a-z-]+\{[^}]*(height|border|background)/, '화면 id·버튼 모양 선언 없음');
  for (const css of ['journal.css', 'basket.css']) assert.doesNotMatch(read(css), /\.home-family-|\.home-summary|\.nbx-/, css);
});

// S52-20 HOME-잊지말기한목록 ② → S53-13 HOME-잊지말기칩 → QUICK-입력정리(2026-11-28 사용자 결정 '홈 막대 통째로 없앰'): 홈에는 잊지 말기 띠 줄도
// 칩도 없다(입력 막대째 지움). 처리 안 한 수는 메뉴 '홈' 표시(home-asks.js)만 쓰고, 잊지 말기는 메뉴의 [잊지 말기]로 연다.
test('홈: 잊지 말기 띠 줄·칩 없음(입력 막대째 지움). 숫자 = 미분류 업데이트 + 가족 제안 → 메뉴 홈 표시(FORGETWORK: 처리 전 후보는 세지 않음)', () => {
  const j = read('journal.js'), quick = read('home-quick.js'), hs = read('home-summary.js');
  assert.doesNotMatch(j, /class="home-summary"|data-home-family|home-family\.js|data-home-summary|class="home-forget"|home-quick-placeholder/, '자리 자체가 없다(숨김 아님)');
  assert.doesNotMatch(quick, /home-quick-head|home-forget-slot|data-home-summary|잊지 말기 전체 보기|home-basket-link/);
  assert.doesNotMatch(hs, /forgetChipHtml|home-forget-chip|data-home-forget-open/);
  assert.match(hs, /setHomeAsks\(count\)/);
  assert.equal(forgetOpenCount({updates: ['', ''], family: [{}]}), 3);
  assert.equal(forgetOpenCount({updates: []}), 0);
  assert.equal(forgetOpenCount({updates: null}), null);
  assert.equal(forgetOpenCount({updates: [''], family: null}), 1, '가족 기능 없음·못 읽음은 0');
  assert.match(nb.headHtml({title: 'x', badge: 120}), /<span class="nbx-badge" data-nbx-badge>99\+<\/span>/);
  // LEDGER-화면에서빼기(2026-11-25): '내일 약속 n ›'(원장으로) 없음.
  assert.doesNotMatch(hs, /data-goto="ledger"|home-forget-promises|tomorrowCommitmentsPath/);
  // 칩 색 규칙(forget 톤)도 부르는 곳이 없어 지웠다.
  assert.doesNotMatch(read('ui-standard.css'), /data-chip-tone="forget"/);
  // 빨간 바탕 흰 글자(토큰만).
  assert.match(read('ui-standard.css'), /\.nbx-badge\{[^}]*background:var\(--kptu-danger\); color:var\(--kptu-on-primary\);/);
  assert.match(read('my-features.js'), /\/rest\/v1\/rpc\/app_my_features/);
  assert.match(read('family-notes-data.js'), /hasFeature\(rt, 'family'\)/);
});

// FORGETWORK(2026-12-14 사용자 결정, 요청 4411): 업무 제안 줄(요청·챙길 것·소식)은 잊지 말기 목록에서 뺐다 — 그 줄 글 만들기(candidateMeta·candidateDraft)도 없다.
test('FORGETWORK: 잊지 말기 목록은 업무 제안(후보·소식)을 읽지도 그리지도 않는다', async () => {
  const fl = await import('../app/forget-list.js'), src = read('forget-list.js').replace(/\/\/.*$/gm, '');
  for (const k of ['candidateMeta', 'candidateDraft', 'candidateSource', 'PROMISE_NEWS_ACTS', 'promiseNewsLedger']) assert.equal(fl[k], undefined, k);
  assert.doesNotMatch(src, /readInboxCandidates|forget-news-data|pickTodayNews|journal_memorable|app_todo_candidates|data-forget-src="(news|promise|telegram|todo)"/);
  assert.deepEqual(Object.keys(fl.SOURCE_TAG).sort(), ['family', 'update']);
});

// S52-20 HOME-잊지말기한목록(시안 docs/design/mockups/forget-one-list.html): 출처가 달라도 같은 줄. 다른 점은 출처 꼬리표뿐.
// FORGET-참고함(2026-11-29 사용자 결정 "참고함은 무시와 구분하기 위한 개념 … 조직 사업 삭제 잘 안 씀"): [이미 함] 옆 [참고함], [조직][사업] 없음.
test('한 목록 줄: 출처 꼬리표 · 버튼 [이미 함][참고함][무시] · [조직][사업] 없음 · 처리한 줄의 상태 글 · 누르면 기록을 여는 내용', () => {
  const html = nb.rowHtml({id: 'u:1', body: '<i>가짜</i> 업데이트', meta: '11/7 09:00', src: '업데이트',
    open: {attrs: 'data-basket-row="1"', label: '<i>가짜</i> 업데이트'}, attrs: 'data-basket-row-item="1"', tail: '<button type="button" class="icon-btn">⋯</button>', below: '<div class="nbx-below"></div>'});
  assert.match(html, /^<li class="nbx-item" data-nbx-row="u:1" data-basket-row-item="1"><p class="nbx-body"><button type="button" class="row-act nbx-body-btn" data-basket-row="1">&lt;i&gt;가짜&lt;\/i&gt; 업데이트<\/button><\/p>/);
  // FORGET-원문열기·뒤로가기: 원문이 있는 줄은 출처 꼬리표 줄 끝에 작은 ›, 그 줄을 눌러도 내용 버튼과 같이 열린다(탭 순서·읽기에서는 뺌).
  assert.match(html, /<button type="button" class="row-act nbx-meta nbx-meta-open" data-nbx-open tabindex="-1" aria-hidden="true"><span class="nbx-src">업데이트<\/span>11\/7 09:00<span class="nbx-open-mark">›<\/span><\/button>/);
  assert.match(nb.rowHtml({id: 'f:1', body: '가족', meta: '11/7', src: '가족'}), /<span class="nbx-meta"><span class="nbx-src">가족<\/span>11\/7<\/span>/, '원문 없는 줄은 › 없음');
  const acts = [...html.matchAll(/data-nbx-act="([a-z]+)"[^>]*>([^<]*)</g)].map(m => [m[1], m[2]]);
  assert.deepEqual(acts, [['done', '이미 함'], ['noted', '참고함'], ['dismissed', '무시']]);
  assert.equal(nb.NB_REPORT_ACTS, undefined, '옛 [조직][사업] 버튼 목록은 없다');
  assert.doesNotMatch(html, /data-nbx-act="(org|area)"/);
  // 어느 줄이든(가족 줄 포함) 같은 버튼.
  assert.deepEqual([...nb.rowHtml({id: 'f:1', body: 'x'}).matchAll(/data-nbx-act="([a-z]+)"/g)].map(m => m[1]), ['done', 'noted', 'dismissed']);
  assert.equal([...html.matchAll(/class="row-act nbx-act"/g)].length, 3);
  assert.doesNotMatch(html, /nbx-lead|nbx-hint|nbx-why/);
  assert.match(html, />무시<\/button><button type="button" class="icon-btn">⋯<\/button><\/span><\/div><div class="nbx-below"><\/div><\/li>$/);
  // AI가 고른 맞는 버튼 하나만 굵게(누르는 건 사람), 내용 아래 이유 한 줄(글자로만).
  // 고른 버튼이 ⋯ 안이면 ⋯에 그 이름(data-nbx-menu-hint)을 적고, 메뉴를 그리는 쪽이 그 항목을 굵게(menuHtml hint).
  const hinted = nb.rowHtml({id: 'n:1', body: '가짜 소식', hint: 'event', why: '일정 · <가상> 회의', more: 'data-x'});
  assert.match(hinted, /<button type="button" class="icon-btn nbx-more" data-x data-nbx-menu-hint="event"/);
  assert.doesNotMatch(hinted, /data-nbx-hint/);
  assert.match(nb.rowHtml({id: 'n:2', body: 'x', hint: 'noted', more: 'data-x'}), /class="row-act nbx-act nbx-hint" data-nbx-act="noted" data-nbx-hint>참고함</);
  // MU2-2: [일정으로]는 [보낼 곳…] 하위 창 안 — 메뉴에서는 [보낼 곳…]이 굵고, 창 안에서는 [일정으로]가 굵다.
  const hm = nb.forgetMenu({notes: [nb.NB_NOTE_ACTS.work]});
  assert.match(nb.menuHtml(hm, {hint: 'event'}), /class="row-act nbx-hint" data-nbx-menu-act="send" aria-haspopup="dialog">보낼 곳…</);
  assert.match(nb.sendHtml(hm.send, 'event'), /class="home-choice-row nbx-hint"[^>]*data-sheet-value="event"[^>]*><span class="home-choice-name">일정으로</);
  assert.match(nb.menuHtml(hm, {hint: 'task'}), /class="row-act nbx-hint" data-nbx-menu-act="send"/, '[할 일로]도 창 안 — 메뉴에서는 [보낼 곳…]이 굵다');
  assert.match(nb.sendHtml(hm.send, 'task'), /class="home-choice-row nbx-hint"[^>]*data-sheet-value="task"[^>]*><span class="home-choice-name">할 일로</, '창 안에서는 [할 일로]가 굵다');
  assert.match(hinted, /<\/p><p class="nbx-why">일정 · &lt;가상&gt; 회의<\/p><div class="nbx-row2">/);
  // 처리한 줄: 버튼 없이 상태 글.
  const done = nb.rowHtml({id: 'c:2', body: '가짜 요청', src: '텔레그램', done: '할 일로 보냄 · 11.7'});
  assert.doesNotMatch(done, /data-nbx-act/);
  assert.match(done, /<span class="nbx-done">할 일로 보냄 · 11\.7<\/span><\/div><\/li>$/);
  assert.ok(nb.NB_TONES.includes('list'));
});

// FORGET-줄단추정리(2026-11-29 사용자 결정 20:27 — 옛 UI-잊지말기줄단추의 폭별 접기를 대체): 모든 폭 같은 규칙.
// 줄에 [이미 함][참고함][무시] ⋯, ⋯ 맨 위 [할 일로][업무 노트에][가족 노트에] · 가는 줄 · [일정으로][다른 노트에] …, [참고함]·[무시]는 ⋯ 안에 없음.
test('줄 단추 정리: 줄 [이미 함][참고함][무시] ⋯ · ⋯ [할 일로][보낼 곳…] · 겹치는 항목 없음 · 모양 규칙 한 곳', () => {
  const html = nb.rowHtml({id: 'c:1', body: '가짜 요청', more: 'data-forget-more="c:1"', notes: [nb.NB_NOTE_ACTS.work, nb.NB_NOTE_ACTS.family]});
  assert.deepEqual([...html.matchAll(/data-nbx-act="([a-z-]+)"/g)].map(m => m[1]), ['done', 'noted', 'dismissed'], '줄 버튼은 세 개, 이 순서');
  assert.match(html, />무시<\/button><button type="button" class="icon-btn nbx-more" data-forget-more="c:1" aria-label="메뉴: 가짜 요청" aria-haspopup="true" aria-expanded="false"><span class="more-dots" aria-hidden="true">⋯<\/span><\/button><\/span>/, '⋯는 세 버튼 오른쪽');
  assert.doesNotMatch(html, /nbx-fold|nbx-x|data-nbx-act="(task|note-work|note-family|event|note)"/);
  // 줄이 제 ⋯(tail, 업데이트 줄)를 가지면 ⋯는 하나만. 처리한 줄·상대 약속 줄에는 ⋯ 메뉴를 새로 만들지 않는다.
  assert.equal([...nb.rowHtml({id: 'u:1', body: 'x', more: 'data-x', tail: '<button type="button" class="icon-btn nbx-more">⋯</button>'}).matchAll(/nbx-more/g)].length, 1);
  assert.doesNotMatch(nb.rowHtml({id: 'c:2', body: 'x', more: 'data-x', done: '이미 함'}), /nbx-more/);
  assert.doesNotMatch(nb.rowHtml({id: 'p:0', body: 'x', more: 'data-x', acts: [['ledger', '원장으로']]}), /nbx-more|data-nbx-act="(done|noted|dismissed)"/);
  // ⋯ 메뉴(forgetMenu 한 표, MU2-2): [할 일로][보낼 곳…], 챙길 것 줄만 가는 줄 뒤 [내 일 아님]. [참고함]·[무시]·[이미 함]은 없다.
  const both = nb.forgetMenu({notes: [nb.NB_NOTE_ACTS.family, nb.NB_NOTE_ACTS.work], notMine: true});
  assert.deepEqual(both.items.map(it => it.act), ['send', 'not-mine']);
  assert.deepEqual(both.send.map(it => [it.act, it.label]), [['note-family', '가족 노트에'], ['note-work', '업무 노트에'], ['event', '일정으로'], ['task', '할 일로'], ['note', '다른 노트에']]);
  assert.deepEqual(nb.forgetMenu({notes: [nb.NB_NOTE_ACTS.family]}).send.map(it => it.act), ['note-family', 'event', 'task', 'note'], '가족 줄은 [가족 노트에]만(업무 노트 칸 없음)');
  const menu = nb.menuHtml(both);
  assert.deepEqual([...menu.matchAll(/data-nbx-menu-act="([a-z-]+)"|(nbx-menu-sep)/g)].map(m => m[1] || m[2]), ['send', 'nbx-menu-sep', 'not-mine']);
  assert.doesNotMatch(menu, /"(noted|dismissed|done)"/);
  const ui = read('ui-standard.css');
  assert.match(ui, /\.nbx-row2\{ display:flex; flex-wrap:nowrap;/);
  assert.match(ui, /\.nbx-meta\{ flex:1 1 0; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;/, '모자라면 출처·날짜 글이 먼저 …');
  assert.doesNotMatch(ui, /nbx-fold|\.nbx-item \.nbx-acts\{ opacity:0; \}/, '폭별 접기·PC 마우스 올린 줄만 보이기 없음');
  const fl = read('forget-list.js');
  assert.match(fl, /forgetMenu\(\{notes: noteActsFor\(rowKind\(key\), fOn\)\}\)/); // FORGETWORK: [내 일 아님](챙길 것 줄만)은 그 줄이 없어 쓰지 않는다
  assert.match(fl, /render: key => menuHtml\(rowMenu\(key\), \{hint: rowHint\(key\)\}\)/);
  assert.match(fl, /rowAct\(key, act, active\.trigger\)/, '메뉴 항목은 줄 버튼과 같은 길');
  assert.match(fl, /openForgetSend\(trigger, \{send: rowMenu\(key\)\.send, hint: rowHint\(key\), onPick: a => rowAct\(key, a,/, '하위 창 항목도 같은 길');
  // 업데이트 줄 ⋯(basket.js): 같은 표(forgetMenu)에 update 재료만 더한다 — 따로 항목 목록을 쓰지 않는다. [참고함]·[보류로] 없음.
  const bk = read('basket.js');
  assert.match(bk, /const rowMenuOf=note=>forgetMenu\(\{notes:forget\?\.noteActs\?\.\('u'\)\|\|\[\],update:\{/);
  assert.doesNotMatch(bk, /function rowMenuItems|withDiaryItem|ROW_MENU_SEP/, '옛 두 번째 정의 없음');
  assert.doesNotMatch(bk, /\['noted','참고함'\]/);
  assert.doesNotMatch(bk, /\['org',word\('조직'\)\]|\['area','사업'\]|act === 'org' \|\| act === 'area'/);
  assert.doesNotMatch(bk, /'할 일 만들기'\]|'노트로 옮기기'\]/, '줄 ⋯ 메뉴에 옛 이름 없음');
});

// PCM2: 넓은 화면(dots:false)은 줄 ⋯ 없이 메뉴 주인 표시(more·메뉴 굵게)를 줄(li)에 단다. 처리 중 줄은 달지 않는다.
test('PCM2 rowHtml dots:false — ⋯ 없음, 줄이 메뉴 주인', async () => {
  const {rowHtml} = await import('../app/notice-box.mjs');
  const on = rowHtml({id: 'c:1', body: '가상 요청', more: 'data-forget-more="c:1"'});
  assert.match(on, /class="icon-btn nbx-more" data-forget-more="c:1"/);
  const off = rowHtml({id: 'c:1', body: '가상 요청', more: 'data-forget-more="c:1"', hint: 'task', dots: false});
  assert.doesNotMatch(off, /nbx-more/);
  assert.match(off, /<li class="nbx-item" data-nbx-row="c:1" data-forget-more="c:1" data-nbx-menu-hint="task">/);
  assert.doesNotMatch(rowHtml({id: 'c:1', body: 'x', more: 'data-forget-more="c:1"', dots: false, busy: true}), /data-forget-more/);
});

// FORGET-보낼곳바깥단추(2026-12-18 사용자 결정 "바깥으로 빼는 방법도 좋겠는데. 어차피 하나만 더 나오는 거잖아"):
// 메뉴 항목이 하나뿐인 줄은 ⋯ 대신 그 항목 단추, 둘 이상이면 ⋯ 그대로.
test('항목 하나뿐인 줄은 ⋯ 없이 [보낼 곳] 단추(모든 폭), 둘 이상은 ⋯ 그대로', () => {
  const one = nb.soloItem(nb.forgetMenu({notes: [nb.NB_NOTE_ACTS.family]}));
  assert.deepEqual([one.act, one.label], ['send', '보낼 곳']);
  assert.equal(nb.soloItem(nb.forgetMenu({notes: [nb.NB_NOTE_ACTS.family], notMine: true})), null);
  assert.equal(nb.soloItem(nb.forgetMenu({notes: [], update: {copy: false, link: false, journal: '', report: 'x'}})), null);
  assert.equal(nb.soloItem({items: []}), null);
  const more = 'data-forget-more="f:1"', btn = /무시<\/button><button type="button" class="row-act nbx-act" data-nbx-act="send" data-forget-more="f:1" aria-haspopup="dialog">보낼 곳<\/button><\/span>/;
  for (const dots of [true, false]) {
    const html = nb.rowHtml({id: 'f:1', body: '가상 약속', more, dots, solo: one});
    assert.match(html, btn, `dots ${dots}`);
    assert.doesNotMatch(html, /nbx-more/);
  }
  assert.match(nb.rowHtml({id: 'f:1', body: 'x', more, solo: one, busy: true}), /data-nbx-act="send"[^>]* disabled>/);
  assert.doesNotMatch(nb.rowHtml({id: 'f:1', body: 'x', more, solo: one, done: '이미 함'}), /data-nbx-act/);
  const two = nb.rowHtml({id: 'f:1', body: 'x', more, solo: null});
  assert.match(two, /nbx-more/);
  assert.doesNotMatch(two, /data-nbx-act="send"/);
  assert.match(read('forget-list.js'), /solo: soloItem\(rowMenu\(/, '목록은 항목 수로 정한다(줄 종류를 따로 적지 않음)');
});

// MU2-2 FORGET-보낼곳(2026-12-08 사용자 결정 결정 2 "'할 일로'는 맨 위에 두고 나머지 보낼 곳을 하위 창으로", 조사 docs/qa/menu-audit-20261208.md 가-2):
// 잊지 말기 줄 ⋯ 한 표(forgetMenu)가 메뉴 규칙 MN1~MN4(menu-words.mjs menuRuleIssues)를 지킨다. 업데이트 줄 13 → 7, AI 제안·소식 줄 6 → 3 안쪽.
test('MU2-2 잊지 말기 ⋯ 한 표: [할 일로]는 창 안 · [보낼 곳…] 하위 창 · MN1~MN4 위반 없음', async () => {
  const {menuRuleIssues} = await import('../app/menu-words.mjs');
  const SEND = new Set(['note-work', 'note-family', 'event', 'task', 'note', 'to-note', 'to-diary', 'to-report']);
  const group = it => SEND.has(it.act) ? '보낼 곳' : '';
  const both = [nb.NB_NOTE_ACTS.family, nb.NB_NOTE_ACTS.work];
  const full = nb.forgetMenu({notes: both, update: {copy: true, link: true, journal: 'journal', report: '사업 보고로 옮기기'}});
  assert.deepEqual(full.items.map(it => it.label), ['보낼 곳…', '복사', '수정', '연결하기', '업무일지에 남기기', '삭제']);
  assert.deepEqual(full.send.map(it => it.label), ['가족 노트에', '업무 노트에', '일정으로', '할 일로', '노트로', '하루 기록으로', '사업 보고로 옮기기']);
  assert.equal(full.items.find(it => it.act === 'copy').sep, true, '보낼 곳 다음 가는 줄');
  assert.equal(full.items.at(-1).danger, true, '삭제는 맨 끝 빨강');
  assert.equal(nb.forgetMenu({notes: [], update: {copy: false, link: false, journal: 'unjournal', report: 'x'}}).items.map(it => it.label).join(), '보낼 곳…,수정,업무일지에서 빼기,삭제');
  const menus = [full, nb.forgetMenu({notes: both, notMine: true}), nb.forgetMenu({notes: [nb.NB_NOTE_ACTS.family]}), nb.forgetMenu({notes: [nb.NB_NOTE_ACTS.work]})];
  for (const m of menus) {
    assert.ok(m.items.every(it => it.act !== 'task'), '[할 일로]는 ⋯ 맨 위가 아니라 창 안(두 곳에 두지 않는다)');
    assert.deepEqual(m.items[0], {act: nb.NB_SEND_ACT, label: '보낼 곳…', popup: true});
    // 항목이 [보낼 곳…] 하나뿐인 줄은 ⋯ 메뉴를 두지 않고 [보낼 곳] 단추를 줄에 둔다(soloItem → rowHtml solo, MN3 — 아래 시험).
    assert.deepEqual(menuRuleIssues(m.items, {group}).filter(x => !(m.items.length === 1 && x.startsWith('MN3'))), [], m.items.map(it => it.label).join());
    assert.ok(m.items.every(it => !SEND.has(it.act)), '보낼 곳 갈래는 메뉴에 남지 않는다');
  }
  // FORGET-보낼곳순서: 창 안 순서 [가족 노트에][업무 노트에][일정으로][할 일로] 그 뒤 나머지. 가족 줄은 업무 노트 칸 없음, 가족 기능이 꺼지면 가족 노트 칸 없음.
  const {noteActsFor} = await import('../app/forget-list.js').catch(() => ({}));
  if (noteActsFor) {
    assert.deepEqual(nb.forgetMenu({notes: noteActsFor('u', true)}).send.map(it => it.label), ['가족 노트에', '업무 노트에', '일정으로', '할 일로', '다른 노트에']);
    assert.deepEqual(nb.forgetMenu({notes: noteActsFor('f', true)}).send.map(it => it.label), ['가족 노트에', '일정으로', '할 일로', '다른 노트에']);
    assert.deepEqual(nb.forgetMenu({notes: noteActsFor('u', false)}).send.map(it => it.label), ['업무 노트에', '일정으로', '할 일로', '다른 노트에']);
  }
  assert.match(read('forget-list.js'), /noteActsFor = \(kind, familyOn\) => kind === 'f' \? \[NB_NOTE_ACTS\.family\] : familyOn \? \[NB_NOTE_ACTS\.family, NB_NOTE_ACTS\.work\]/, '노트 갈래 순서 한 곳');
  // 옛 모양(보낼 곳을 메뉴에 펼침)은 규칙 위반이었다 — 검사기가 그 경우를 잡는다.
  assert.ok(menuRuleIssues([...full.items, ...full.send], {group}).some(x => x.startsWith('MN1')));
  assert.ok(menuRuleIssues([...full.items, ...full.send], {group}).some(x => x.startsWith('MN2')));
  // 하위 창 안 줄은 공용 고르기 창 줄(값 = act), 글자는 글자로만.
  assert.match(nb.sendHtml([{act: 'event', label: '<일정>'}]), /^<button type="button" class="home-choice-row" style="--home-choice-depth:0" data-depth="0" data-sheet-value="event" data-nbx-send="event"><span class="home-choice-name">&lt;일정&gt;<\/span><\/button>$/);
  // 하위 창은 새 부품이 아니라 공용 고르기 창(choice-sheet.js) — 처리 전 줄과 업데이트 줄이 같은 함수 하나를 쓴다.
  const fl = read('forget-list.js'), bk = read('basket.js');
  assert.match(fl, /import \{createChoiceSheet\} from '\.\/choice-sheet\.js';/);
  assert.match(fl, /export function openForgetSend\(/);
  assert.match(bk, /import \{ mountForgetList, openForgetSend \} from '\.\/forget-list\.js';/);
  assert.match(bk, /openForgetSend\(at, \{send: rowMenuOf\(note\)\.send, onPick: a => runRowAct\(a, from\.noteId, at\)\}\)/);
});
