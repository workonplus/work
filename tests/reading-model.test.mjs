// S68-09 READ-읽을거리함: 읽을 거리 순수 계산(app/reading-model.mjs) + 메뉴·폰 공유 칸·화면 연결 정적 확인.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readingUrl, sharedReading, newRow, lineOf, filterEntries, filterOptions, keepFilter, entriesOf, linkOf, emptyText, LIST_COLS, bodyText, bodyPatch, keepOwn, stateLine, canRetry,
  paragraphs, sourceOf, shortDay, BODY_MAX, FILTERS, needsRefetch, refetchBatches, stopsAuto, copyPatch, REFETCH_SINCE, AUTO_BATCH, readingNote, savedStamp, NOTE_CUT_LINE} from '../app/reading-model.mjs';
import {ITEMS, DEFAULT_REST, withFeatures, defaultLayout} from '../app/menu-model.mjs';
import {cleanSource} from '../app/text-highlights-model.mjs';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const ID = '41000000-0000-4000-8000-000000000001';

test('주소: https만 받아 다듬고(http는 https로), 앞머리 없는 주소는 https로 본다', () => {
  assert.deepEqual(readingUrl('news.example.com/a'), {ok: true, url: 'https://news.example.com/a'});
  assert.deepEqual(readingUrl('http://ex.com/b'), {ok: true, url: 'https://ex.com/b'});
  assert.equal(readingUrl('').ok, false);
  assert.equal(readingUrl('javascript:alert(1)').ok, false);
  assert.equal(readingUrl('https://user:pw@ex.com/').ok, false);
  assert.equal(readingUrl('두 낱말 주소').ok, false);
});

test('폰 공유: 글에서 주소 하나와 제목 한 줄, 주소가 없으면 빈 주소', () => {
  assert.deepEqual(sharedReading({subject: '', text: '오늘 읽을 글\nhttp://ex.com/a?x=1.'}), {url: 'https://ex.com/a?x=1', title: '오늘 읽을 글'});
  assert.equal(sharedReading({subject: '제목만', text: '주소 없음'}).url, '');
  assert.deepEqual(newRow('https://www.ex.com/a', '  긴\n제목 '), {url: 'https://www.ex.com/a', title: '긴 제목', site: 'ex.com'});
});

test('목록 줄: 안 읽음 점·제목(없으면 사이트)·사이트·날짜, 거르기 칩 [전체][안 읽음 n]', () => {
  const rows = [
    {id: 'a', url: 'https://ex.com/1', title: '첫 글', site: 'ex.com', saved_at: '2026-11-21T15:30:00Z', read_at: null, body_state: 'ok'},
    {id: 'b', url: 'https://www.ex.org/2', title: null, site: null, saved_at: '2026-11-20T00:00:00Z', read_at: '2026-11-21T00:00:00Z', body_state: 'weird'},
  ];
  assert.deepEqual(lineOf(rows[0]), {id: 'a', url: 'https://ex.com/1', title: '첫 글', site: 'ex.com', day: '11/22', unread: true, area: null, state: 'ok'});
  assert.equal(lineOf(rows[1]).title, 'ex.org');
  // S69 NEWS-제목늘읽기: 제목이 없으면 주소 경로의 읽을 만한 조각을 먼저(기사 번호뿐이면 사이트).
  assert.equal(lineOf({id: 'c', url: 'https://ex.org/2026/11/24/workers-win-wage-deal', title: null}).title, 'workers win wage deal');
  assert.equal(lineOf({id: 'd', url: 'https://ex.org/news/article/all/20261124/132845001/1', title: null, site: 'ex.org'}).title, 'ex.org');
  assert.equal(lineOf(rows[1]).state, 'pending');
  // 직접 저장한 줄만(News 연결 없음).
  const only = entriesOf(rows);
  assert.deepEqual(filterEntries(only, 'unread').map(e => e.key), ['a']);
  // S68-45: 열어 둔 줄은 읽음이 되어도 닫을 때까지 [안 읽음]에 남는다.
  assert.deepEqual(filterEntries(only, 'unread', 'b').map(e => e.key), ['a', 'b']);
  assert.deepEqual(filterEntries(only, 'all', 'b').map(e => e.key), ['a', 'b']);
  assert.deepEqual(filterEntries(only, 'all').map(e => e.key), ['a', 'b']);
  // MENU125b(2026-12-17 사용자 결정): 칩은 [전체][안 읽음 n]뿐 — [밑줄]·[메모]는 노트 안 [밑줄·메모] 칸이다(옛 값은 모르는 값 → [전체]).
  assert.deepEqual(filterOptions(only).map(o => o.label), ['전체', '안 읽음 1']);
  // S70-40b ④ READ-목록머리: 안 읽은 글이 없으면 숫자 0을 붙이지 않는다.
  assert.deepEqual(filterOptions([]).map(o => o.label), ['전체', '안 읽음']);
  assert.equal(keepFilter('marks'), 'all'); assert.equal(keepFilter('memos'), 'all');
  assert.deepEqual(filterEntries(only, 'marks').map(e => e.key), ['a', 'b'], '옛 [밑줄] 값은 [전체]');
  assert.equal(emptyText('all', 0), '저장한 글이 없어요');
  assert.equal(keepFilter('news'), 'all', 'S68-29: [News] 칩 값은 없다');
  assert.equal(keepFilter('x'), 'all', 'S70-24: 처음·모르는 값은 [전체]');
  assert.deepEqual(FILTERS, ['all', 'unread'], 'S70-24: [전체]가 맨 앞');
  assert.equal(shortDay('없음'), '');
});

const N1 = '41000000-0000-4000-8000-0000000000a1', N2 = '41000000-0000-4000-8000-0000000000a2', R1 = '41000000-0000-4000-8000-0000000000b1', R2 = '41000000-0000-4000-8000-0000000000b2', R3 = '41000000-0000-4000-8000-0000000000b3';
test('한 목록(S68-27·S68-29): 읽을 거리 표 하나 — News에서 보낸 줄도 평범한 줄(따로 거르는 칩 없음), 밑줄만 원래 글 연결 칸으로 안다', () => {
  assert.match(LIST_COLS, /,origin,news_article_id,outside_article_id$/);
  const rows = [
    {id: R1, url: 'https://ex.com/a', title: '같은 글', site: 'ex.com', saved_at: '2026-11-20T00:00:00Z', read_at: null, origin: 'direct', news_article_id: N1},
    {id: R2, url: 'https://ex.org/b', title: '직접 저장', site: 'ex.org', saved_at: '2026-11-22T00:00:00Z', read_at: '2026-11-22T01:00:00Z', origin: 'direct'},
    {id: R3, url: 'https://movement.example/p/1', title: '가상 성명', site: null, saved_at: '2026-11-23T00:00:00Z', read_at: null, origin: 'outside', outside_article_id: N2},
    {url: 'https://x.example/', saved_at: '2026-11-25T00:00:00Z'},
  ];
  const all = entriesOf(rows);
  // 저장 시각순(최근 위), id 없는 줄은 뺀다. 연결 칸이 그 줄의 원래 글.
  assert.deepEqual(all.map(e => e.key), [R3, R2, R1]);
  assert.deepEqual(all.map(e => e.link), [{type: 'outside', id: N2}, null, {type: 'news', id: N1}]);
  assert.equal(linkOf({news_article_id: 'nope'}), null);
  // S68-29(사용자 11/23 02:23): News에서 보낸 줄을 따로 거르는 칩은 없다(MENU125b부터 칩은 [전체][안 읽음]).
  assert.deepEqual(filterOptions(all).map(o => o.label), ['전체', '안 읽음 2']);
  assert.deepEqual(filterEntries(all, 'news').map(e => e.key), filterEntries(all, 'all').map(e => e.key), '옛 칩 값은 처음 칩(전체)으로 — S70-24');
  assert.deepEqual(filterEntries(all, 'unread').map(e => e.key), [R3, R1], '안 읽음은 줄의 읽음 칸 하나로');
  assert.deepEqual(filterEntries(all, 'all').map(e => e.key), [R3, R2, R1]);
  assert.equal(keepFilter('news'), 'all');
  assert.doesNotMatch(emptyText('all', 3), /News/);
  assert.match(emptyText('unread', 0), /^저장한 글이 없어요/); // S68-34: 화면 이름 '저장한 글'
});

test('화면 연결(S68-27·S68-29): 이 표 하나만 읽고, News 길은 기능 키가 있다는 답일 때만 — 열기는 라우터 openFrom, News에서 온 줄 삭제는 dropSaved', () => {
  const src = read('app/reading.js');
  assert.match(src, /Array\.isArray\(features\) && features\.includes\('outside'\)/);
  assert.match(src, /const entriesNow = \(\) => entriesOf\(state\.rows\);/);
  assert.match(src, /const newsLinkOf = id => \(state\.newsOn \? linkOf\(rowOf\(id\)\) : null\);/);
  assert.match(src, /router\.openFrom\('outside', \(\) => window\.KPTUOutside\?\.openItem\?\./);
  assert.match(src, /import\('\.\/now-row-acts\.js'\)/);
  assert.doesNotMatch(src, /now-saved\.js|readSavedRows|mergeEntries|state\.saved/, '두 곳을 읽어 합치는 길은 없앴다');
  assert.doesNotMatch(src, /\/rest\/v1\//, '서버 길은 reading-data.js·now-row-acts.js');
  // S68-29: News에서 온 줄도 직접 넣은 줄과 같은 모양·단추 — 'News' 꼬리표·[News] 칩·'읽을 거리에서 빼기'·'News에서 열기' 없음.
  assert.doesNotMatch(src, /rd-src-tag|rd-row-news|newsTag|News에서 보냄|data-rd-act="release"|data-rd-act="news-open"|읽을 거리에서 빼기|이 읽을 거리를/);
  assert.doesNotMatch(read('app/reading.css'), /rd-src-tag|rd-row-news/);
  assert.match(src, /dropSaved\(link, \{saved: true, text: DEL_TEXT, label: DEL_LABEL/);
  assert.match(src, /const DEL_TEXT = '삭제했어요', DEL_LABEL = '저장한 글 삭제';/);
  const news = read('app/outside-statements.js');
  assert.doesNotMatch(news, /data-now-panel-saved|createNowSaved/);
  assert.doesNotMatch(news, /data-now-go-saved|보관 ↗/, 'S68-28: News 탭 줄의 보관 길은 없앴다');
  assert.match(news, /openItem: async \(item, \{edit = false\} = \{\}\) =>/); // S69: [수정]으로 열 때 edit
});

test('원문 사본: note-import 글자 블록만 글자로(사진·다른 블록 빼고, 제어 문자 빼고), 상태는 표 검사와 같은 이름', () => {
  const blocks = [{t: 'h', text: '소제목'}, {t: 'p', text: '첫 문단\u0001 글'}, {t: 'img', src: 'https://ex.com/a.png'}, {t: 'quote', text: '인용'}, {t: 'p', text: '<script>alert(1)</script>'}];
  assert.equal(bodyText(blocks), '소제목\n\n첫 문단 글\n\n인용\n\n<script>alert(1)</script>');
  assert.equal([...bodyText([{t: 'p', text: '가'.repeat(BODY_MAX + 10)}])].length, BODY_MAX);
  const ok = bodyPatch({ok: true, state: 'ok', title: '원문 제목', site: '예시 신문', blocks}, '2026-11-22T00:00:00.000Z');
  assert.deepEqual(Object.keys(ok).sort(), ['body', 'body_at', 'body_state', 'site', 'title']);
  assert.equal(ok.body_state, 'ok');
  assert.equal(bodyPatch({ok: true, state: 'lead', reason: 'paywall', blocks}).body_state, 'paywall');
  assert.equal(bodyPatch({ok: true, state: 'lead', reason: 'lead_only', blocks}).body_state, 'lead'); // S70-40a: 메타 설명만은 유료가 아니다
  assert.deepEqual(bodyPatch({ok: true, state: 'failed', reason: 'robots'}, 'T'), {body: null, body_state: 'robots', body_at: 'T'});
  assert.equal(bodyPatch({ok: true, state: 'failed', reason: 'redirect'}).body_state, 'blocked');
  assert.equal(bodyPatch({ok: true, state: 'failed', reason: 'timeout'}).body_state, 'failed');
  assert.equal(bodyPatch({ok: true, state: 'ok', blocks: []}).body_state, 'failed');
  assert.equal(bodyPatch(null).body_state, 'failed');
  // 사람이 단 제목은 원문 제목으로 덮지 않는다.
  assert.equal(keepOwn({title: '내 제목', url: 'https://ex.com/a', site: 'ex.com'}, ok).title, undefined);
  assert.equal(keepOwn({title: null, url: 'https://ex.com/a', site: 'ex.com'}, ok).site, '예시 신문');
});

test('상태 한 줄과 [다시]: 받기 전·막힘·앞부분만, 막힌 주소·너무 큰 글은 다시 하지 않는다', () => {
  assert.equal(stateLine({body_state: 'ok'}), '');
  assert.equal(stateLine({body_state: 'pending'}), '원문을 아직 가져오지 않았어요.');
  assert.equal(stateLine({body_state: 'pending'}, {busy: true}), '원문을 가져오는 중…');
  assert.equal(stateLine({body_state: 'paywall', body: '앞'}), '유료 기사라 앞부분만 있어요.');
  assert.match(stateLine({body_state: 'bot_check'}), /읽기를 막아/);
  assert.match(stateLine({body_state: 'robots'}), /다시 시도/); // S68-23: 옛 robots 상태는 다시 하면 읽힐 수 있다
  assert.match(stateLine({body_state: 'too_big'}), /너무 커서/);
  assert.equal(canRetry({body_state: 'failed'}), true);
  assert.equal(canRetry({body_state: 'blocked'}), false);
  assert.equal(canRetry({body_state: 'ok'}), false);
  assert.deepEqual(paragraphs('첫\n줄\n\n\n둘째 '), ['첫\n줄', '둘째']);
});

test('밑줄 출처: 종류 reading, 공용 밑줄 부품이 받는 모양', () => {
  const src = sourceOf({id: ID, url: 'https://ex.com/a', title: '글', site: 'ex.com', saved_at: '2026-11-22T00:00:00Z'});
  assert.deepEqual(cleanSource(src), {type: 'reading', id: ID, title: '글', media: 'ex.com', date: '2026-11-22T00:00:00.000Z', url: 'https://ex.com/a'});
  assert.equal(sourceOf({id: 'x'}), null);
});

test('메뉴: [저장한 글](옛 이름 읽을 거리, S68-34)은 [읽기] 칸 안 하위 줄로 모든 사람(기능 키 없음), 칸 자리는 위 메뉴 맨 앞, 화면·모양·폰 공유 칸이 이어져 있다', () => {
  // NAV-파일·읽기합침(2026-11-28 사용자 결정): 메뉴 칸은 [읽기](id read), 그 안 하위 줄 [읽을 거리][저장한 글][아스날].
  const item = ITEMS.find(i => i.id === 'note'); // MENU125: 옛 [읽기] 칸은 [노트] 안
  const sub = item.sub.find(s => s.view === 'reading');
  assert.equal(sub.label, '저장한 글');
  assert.equal(sub.feature, undefined);
  assert.ok(defaultLayout().bar.includes('note') && !defaultLayout().rest.includes('read'), 'MENU125: [노트]는 하단바 칸이고 [읽기] 칸은 없다');
  const none = withFeatures(defaultLayout(), []);
  assert.ok(none.bar.includes('note') && none.subs.note.includes('reading'), '운영자 기능이 없어도 보인다');
  assert.equal(none.views.note, null, '[노트]를 누르면 노트가 열린다(읽기 줄은 노트 아래 하위 줄)');
  const loader = read('app/view-loader.js');
  assert.match(loader, /async function reading\(\)\{ await screen\('\.\/reading\.js','__KPTU_READING_READY__'\); return \{ok:true\} \}/);
  assert.match(loader, /reading:\['\.\/feed\.css',[^\]]*'\.\/reading\.css'/);
  assert.match(read('app/index.html'), /data-read-bar-item="saved" data-nav-views="reading" href="\.\/\?view=reading">저장한 글</); // RLN1: 왼쪽 줄 = 아래 막대 칸
  const manifest = read('android-app/app/src/main/AndroidManifest.xml');
  const alias = manifest.match(/<activity-alias\s+android:name="\.ShareToReading"[\s\S]*?<\/activity-alias>/)?.[0] || '';
  assert.match(alias, /android:targetActivity="\.ShareSaveActivity"/);
  assert.match(alias, /android:label="복둥닷컴 저장한 글"/);
  assert.match(alias, /android:mimeType="text\/\*"/); // 요청 4992: text/html·charset 붙은 글도
  assert.doesNotMatch(alias, /android:permission=|uses-permission/);
  assert.match(read('android-app/app/src/main/java/kr/or/kptu/work/ShellRules.kt'), /SHARE_TO_READING, SHARE_TO_READING_OPEN -> "reading"/);
  // 원문은 글자로만 그린다(HTML로 넣지 않음). 원문 받기는 기존 note-import 하나.
  const view = read('app/reading.js').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(view, /innerHTML\s*=|insertAdjacentHTML\('beforeend', *(state|row|para|l\.)/);
  assert.match(read('app/reading-data.js'), /const FN = '\/functions\/v1\/note-import';/);
  // 요청 4992: news-feed는 공유로 넣은 줄을 기사에 잇는 save_url 하나만. AI(ai-assist)는 여전히 부르지 않는다.
  assert.deepEqual([...read('app/reading-data.js').matchAll(/\/functions\/v1\/([a-z-]+)(?:\?action=([a-z_]+))?/g)].map(m => [m[1], m[2]]), [['note-import', undefined], ['news-feed', 'save_url']]);
  assert.doesNotMatch(read('app/reading-data.js'), /ai-assist/);
});

// S68-32 READ-보관글원문다시: 다시 가져오기 단추·자동 다시 가져오기(한 줄 한 번, 2개씩)·News 본문 사본.
test('canRetry: 다시 해도 같은 상태(ok·blocked·too_big)만 숨기고 robots·bot_check·paywall·failed·pending은 보인다', () => {
  for (const s of ['robots', 'bot_check', 'paywall', 'failed', 'pending']) assert.equal(canRetry({body_state: s}), true, s);
  for (const s of ['ok', 'blocked', 'too_big']) assert.equal(canRetry({body_state: s}), false, s);
  assert.equal(canRetry({body_state: '이상한 값'}), true); // 모르는 값 = pending
});

test('needsRefetch: 빈 줄·옛 실패·옛 robots만, 고친 뒤 해 본 줄·다시 해도 같은 상태는 아님', () => {
  const r = extra => ({id: ID, url: 'https://ex.com/a', body_state: 'robots', body_at: '2026-11-22T10:00:00Z', ...extra});
  assert.equal(REFETCH_SINCE, '2026-11-23T04:00:00+09:00');
  assert.equal(needsRefetch(r({body_state: 'pending', body_at: null})), true);
  assert.equal(needsRefetch(r({})), true); // 옛 robots
  assert.equal(needsRefetch(r({body_state: 'failed'})), true);
  assert.equal(needsRefetch(r({body_at: '2026-11-23T05:00:00+09:00'})), false); // 자동으로 한 번 해 본 뒤 = body_at이 새 시각
  assert.equal(needsRefetch(r({body_state: 'failed', body_at: '2026-11-22T19:00:01Z'})), false);
  for (const s of ['ok', 'paywall', 'too_big', 'blocked']) assert.equal(needsRefetch(r({body_state: s})), false, s);
  assert.equal(needsRefetch(r({body_state: 'bot_check'})), false); // 직접 넣은 줄의 봇 확인은 다시 해도 같음
  assert.equal(needsRefetch(r({body_state: 'bot_check', news_article_id: ID})), true); // News 줄은 News 본문이 채워졌을 수 있다
  assert.equal(needsRefetch(r({url: ''})), false);
  assert.equal(needsRefetch(r({id: 'x'})), false);
});

test('refetchBatches: 2개씩, 해 본 id·가져오는 중인 id는 빼고 목록 순서대로', () => {
  const ids = [1, 2, 3, 4, 5, 6].map(n => `41000000-0000-4000-8000-00000000010${n}`);
  const rows = ids.map((id, i) => ({id, url: 'https://ex.com/' + i, body_state: i === 4 ? 'ok' : 'pending', body_at: i === 4 ? '2026-11-22T00:00:00Z' : null}));
  assert.equal(AUTO_BATCH, 2);
  const got = refetchBatches(rows, {tried: new Set([ids[1]]), busy: id => id === ids[2]});
  assert.deepEqual(got.map(b => b.map(r => r.id)), [[ids[0], ids[3]], [ids[5]]]);
  assert.deepEqual(refetchBatches(null), []);
  assert.equal(stopsAuto('daily_limit'), true);
  assert.equal(stopsAuto('login'), true);
  assert.equal(stopsAuto('busy'), false);
});

test('copyPatch: News 본문 ok·lead 글자 블록만, lead는 paywall, 옛 사회운동 문장은 빈칸으로, 없으면 null', () => {
  const now = '2026-11-23T00:00:00Z';
  assert.deepEqual(copyPatch({state: 'ok', blocks: [{t: 'p', text: ' 첫 \u0007문단 '}, {t: 'img', src: 'x'}, {t: 'h', text: '소제목'}]}, null, now),
    {body: '첫 문단\n\n소제목', body_state: 'ok', body_at: now});
  assert.equal(copyPatch({state: 'lead', blocks: [{t: 'p', text: '앞부분'}]}, null, now).body_state, 'paywall');
  assert.equal(copyPatch({state: 'failed', blocks: [{t: 'p', text: '안 씀'}]}, null, now), null);
  assert.equal(copyPatch({state: 'ok', blocks: []}, null, now), null);
  assert.equal(copyPatch(null, null, now), null);
  assert.deepEqual(copyPatch(null, [{idx: 0, text: '문장 하나.'}, {idx: 1, text: ' '}, {idx: 2, text: '문장 둘.'}], now), {body: '문장 하나. 문장 둘.', body_state: 'ok', body_at: now});
  assert.equal([...copyPatch({state: 'ok', blocks: [{t: 'p', text: '가'.repeat(BODY_MAX + 5)}]}, null, now).body].length, BODY_MAX);
});

test('화면 연결: 열릴 때 자동 다시 가져오기(기존 startFetch, 2개씩), News 줄은 News 본문 먼저(feed-shared 읽기 길)', () => {
  const view = read('app/reading.js'), data = read('app/reading-data.js');
  assert.match(view, /refetchBatches\(state\.rows, \{tried: autoTried, busy: fetching\}\)/);
  assert.match(view, /batch\.map\(row => startFetch\(row\)/);
  assert.match(view, /if \(state\.loaded && !state\.failed\) void autoRefetch\(\);/);
  assert.match(data, /import\('\.\/feed-shared\.js'\)/);
  assert.match(data, /const copy = await newsCopy\(row\);/);
});

// S69 READ-제목하나(사용자 11/24 "목록에서 이상한 제목이 보임"): News에서 온 줄의 제목 주인은 사람이 고친 기사 제목(손으로 넣은 기사).
test('titleFixes: 손으로 넣은 기사 제목이 사본과 다를 때만 고칠 줄, 수집 기사·빈 제목·같은 제목은 그대로', async () => {
  const {titleFixes, ownTitle} = await import('../app/reading-model.mjs');
  const R = n => `a6900000-0000-4000-8000-00000000000${n}`, A = n => `c6900000-0000-4000-8000-00000000000${n}`;
  const rows = [
    {id: R(1), title: '[제2026-27호] 원래 쪽 제목', news_article_id: A(1)},
    {id: R(2), title: '수집 기사 제목', news_article_id: A(2)},
    {id: R(3), title: '같은 제목', news_article_id: A(3)},
    {id: R(4), title: '직접 넣은 줄', news_article_id: null},
    {id: R(5), title: '빈 제목 기사', news_article_id: A(5)},
  ];
  const arts = [
    {id: A(1).toUpperCase(), title: '  점점 힘들어지는 중소 입사 -> 대기업 이직 테크 ', manual_at: '2026-11-23T00:21:00Z'},
    {id: A(2), title: '다른 수집 제목', manual_at: null},
    {id: A(3), title: '같은 제목', manual_at: '2026-11-23T00:21:00Z'},
    {id: A(5), title: '', manual_at: '2026-11-23T00:21:00Z'},
  ];
  assert.deepEqual(titleFixes(rows, arts), [{id: R(1), title: '점점 힘들어지는 중소 입사 -> 대기업 이직 테크'}]);
  assert.deepEqual(titleFixes(null, arts), []);
  assert.equal(ownTitle('  한 줄\n제목 '), '한 줄 제목');
  assert.equal(ownTitle('   '), null);
});

// V91-TT1(사용자 12/08 "제목 부터 한국어로 번역해서 보여줘야 호기심이 감"): 수집한 외국어 글에 한국어 제목이 나중에 생기면 사본도 한국어로 — 사람이 고친 제목은 그대로.
test('titleFixes V91-TT1: 외국어 기사 한국어 제목이 생기면 원래 제목 그대로인 사본만 한국어로(뉴스·사회운동), 손으로 고친 제목·국내 기사는 그대로', async () => {
  const {titleFixes} = await import('../app/reading-model.mjs');
  const R = n => `a6910000-0000-4000-8000-00000000000${n}`, A = n => `c6910000-0000-4000-8000-00000000000${n}`, O = n => `e6910000-0000-4000-8000-00000000000${n}`;
  const rows = [
    {id: R(1), title: 'Synthetic headline one', news_article_id: A(1)},
    {id: R(2), title: '내가 고친 제목', news_article_id: A(2)},
    {id: R(3), title: '국내 기사 제목', news_article_id: A(3)},
    {id: R(4), title: 'Synthetic headline four', news_article_id: A(4)},
    {id: R(5), title: ' Synthetic  outside five ', news_article_id: null, outside_article_id: O(5)},
  ];
  const arts = [
    {id: A(1), title: 'Synthetic headline one', title_ko: '합성 제목 하나', lang: 'en', manual_at: null},
    {id: A(2), title: 'Synthetic headline two', title_ko: '합성 제목 둘', lang: 'en', manual_at: null},
    {id: A(3), title: '국내 기사 제목', title_ko: '다른 제목', lang: 'ko', manual_at: null},
    {id: A(4), title: 'Synthetic headline four', title_ko: null, lang: 'en', manual_at: null},
  ];
  const outs = [{id: O(5), title: 'Synthetic outside five', title_ko: '합성 바깥 글 다섯', lang: 'en'}];
  assert.deepEqual(titleFixes(rows, arts, outs), [{id: R(1), title: '합성 제목 하나'}, {id: R(5), title: '합성 바깥 글 다섯'}]);
  assert.deepEqual(titleFixes(rows, arts), [{id: R(1), title: '합성 제목 하나'}], '사회운동 표를 안 주면 뉴스만');
});

test('저장한 글 [수정]: ⋯ 맨 앞 [수정](다른 화면과 같은 순서), News 뉴스 기사는 그 글 보기 ⋯ [수정] 창, 직접 넣은 줄은 이 화면 칸 — 새 창 부품 없음', () => {
  const js = readFileSync('app/reading.js', 'utf8'), out = readFileSync('app/outside-statements.js', 'utf8'), nd = readFileSync('app/now-detail.js', 'utf8');
  assert.match(js, /\$\{editKind\(id\) \? '<button type="button" class="row-act" data-rd-act="edit">수정<\/button>' : ''\}\$\{toNews\}\$\{note\}<button type="button" class="row-act" data-rd-act="read">/); // S70-40b: 글 보기 머리 ⋯은 [수정] 다음 [밑줄을 노트로]. S70-58: 두 칸에서 읽을 거리에서 온 줄은 그 사이 [읽을 거리에서 보기]
  assert.match(js, /const toNews = headMenu && split\(\) && newsLinkOf\(id\) \?/);
  assert.match(js, /openNews\(link, \{edit: true\}\)/);
  assert.match(out, /openItem: async \(item, \{edit = false\} = \{\}\) =>/);
  assert.match(out, /if \(edit && detail\.current\(\)\) void detail\.edit\(\);/);
  assert.match(nd, /async function edit\(\) \{[\s\S]*?await openHand\(\);/);
  // 제목 고친 뒤 이어진 저장한 글 줄의 사본도 같은 제목으로.
  assert.match(nd, /m\.syncNewsTitle\(c\.item\.id, row\.title\)/);
});

// S69-98 NOTE-에버노트 ⑤: [노트로 만들기] — 원문 사본 + 출처 주소 + 저장 시각, 원문 정보(metadata.source)는 주소로 가져오기와 같은 모양.
test('readingNote: 원문·출처·저장 시각을 노트 한 장으로, 긴 글은 뒤 문단부터 빼고 한 줄 알림', () => {
  const row = {id: 'a6800000-0000-4000-8000-000000000001', url: 'https://example.com/a', title: '예시 기사', site: 'example.com', saved_at: '2026-11-22T01:00:00Z', body_at: '2026-11-22T01:00:10Z'};
  assert.equal(savedStamp('2026-11-22T01:00:00Z'), '2026-11-22 10:00');
  assert.equal(savedStamp('x'), '');
  const n = readingNote(row, '첫 문단.\n\n둘째 문단.');
  assert.equal(n.title, '예시 기사');
  assert.equal(n.raw_text, '첫 문단.\n\n둘째 문단.\n\n---\n출처: example.com · https://example.com/a\n저장: 2026-11-22 10:00');
  assert.deepEqual(n.source, {url: 'https://example.com/a', state: 'ok', site: 'example.com', fetched_at: '2026-11-22T01:00:10.000Z'});
  assert.equal(n.cut, false);
  // 원문이 없으면 출처·저장 시각만(주소는 늘 남는다).
  assert.equal(readingNote(row, '').raw_text, '---\n출처: example.com · https://example.com/a\n저장: 2026-11-22 10:00');
  // 상한: 뒤 문단부터 빼고 한 줄.
  const long = readingNote(row, 'ㄱ'.repeat(60) + '\n\n' + 'ㄴ'.repeat(60), {max: 150});
  assert.equal(long.cut, true);
  assert.ok(long.raw_text.startsWith('ㄱ'.repeat(60) + '\n\n' + NOTE_CUT_LINE));
  assert.ok(!long.raw_text.includes('ㄴ'));
  assert.ok([...long.raw_text].length <= 150);
  // id·https 주소가 없으면 만들지 않는다.
  assert.equal(readingNote({...row, id: 'x'}, 'a'), null);
  assert.equal(readingNote({...row, url: 'javascript:alert(1)'}, 'a'), null);
});
test('[노트로 만들기]: 글 보기 머리 ⋯ 메뉴 · 기존 노트 만들기 길 · 원문을 받은 뒤에만', () => {
  const src = readFileSync(new URL('../app/reading.js', import.meta.url), 'utf8');
  // S70-40b 글 보기 머리: 테두리 단추 줄이 없어져 [노트로 만들기]도 머리 ⋯(headMenu) 안 — 목록 줄 ⋯에는 없다.
  assert.match(src, /const making = headMenu (&& !isNoteRow\(row\) )?\? `<button type="button" class="row-act" data-rd-act="make"/); // SAVEDWRITE ①: 직접 쓴 글에는 [노트로] 없음
  assert.match(src, /state\.noteBusy === id \|\| state\.bodyFor !== id \? ' disabled' : ''/);
  assert.match(src, /else if \(act === 'make' && state\.open === id\) void makeNote\(id\);/);
  assert.match(src, /createNoteDoc\(\{title: made\.title, raw_text: made\.raw_text, source: made\.source\}/);
});

// SAVEDWRITE ①(요청 #4607): 직접 쓴 글 줄 = 노트를 가리키는 줄(주소 없음). 제목·글자는 끼워 읽은 노트, 두 번째 자리 '직접 씀', 원문 받기·다시 가져오기 없음.
test('직접 쓴 글 줄: 노트 제목(없으면 노트 첫 줄)·직접 씀·원문 받기 대상 아님', async () => {
  const m = await import('../app/reading-model.mjs');
  const base = {id: 'a7800000-0000-4000-8000-000000000009', origin: 'note', note_id: 'c7800000-0000-4000-8000-000000000001', url: null, title: null, site: null,
    saved_at: '2026-12-17T03:00:00Z', read_at: '2026-12-17T03:00:00Z', body_state: 'pending', body_at: null};
  assert.equal(m.isNoteRow(base), true);
  assert.equal(m.isNoteRow({...base, origin: 'direct'}), false);
  assert.equal(m.isNoteRow({...base, note_id: 'x'}), false);
  assert.deepEqual(m.lineOf({...base, note: {title: '가상 제목', raw_text: '가상 본문'}}),
    {id: base.id, url: '', title: '가상 제목', site: m.NOTE_SITE, day: '12/17', unread: false, area: null, state: 'ok'});
  assert.equal(m.lineOf({...base, note: {title: null, raw_text: '\n  첫 줄 글  \n둘째'}}).title, '첫 줄 글');
  assert.equal(m.lineOf({...base, note: null}).title, '제목 없음'); // 노트가 휴지통에 갔으면 끼워 읽기가 비어 온다
  assert.equal(m.noteText({...base, note: {raw_text: '가상 본문'}}), '가상 본문');
  assert.equal(m.noteText({...base, origin: 'direct', note: {raw_text: '가상 본문'}}), '');
  assert.equal(m.stateLine(base), '');
  assert.equal(m.canRetry(base), false);
  assert.equal(m.needsRefetch(base), false);
  assert.deepEqual(m.refetchBatches([base]), []);
  assert.equal(m.NOTE_COLS, 'note_id,note:app_notes(title,raw_text,folder_id:metadata->folder_id,folder:metadata->folder)');
  assert.match(m.NOTE_FULL_COLS, /^note_id,note:app_notes\(id,title,raw_text,doc,attachments,metadata,updated_at\)$/); // 글을 열 때만
  assert.equal(m.oldNoteText('첫 줄\n둘째 줄\n\n[사진]\n\n 끝 '), '첫 줄\n둘째 줄[사진]끝');
});
