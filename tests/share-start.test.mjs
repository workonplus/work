// SHARE-저장하나(요청 4992): 공유로 새로 열릴 때의 첫 화면(share-start.mjs)과, 앱(ShellRules.shareHome)과 같은 표인지.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {startAsk, placedSearch, askShareStart, placeShareStart, SHARE_PLACES, sharePlace} from '../app/share-start.mjs';
import {cleanShareUrl, cleanShareTitle} from '../app/share-intake-model.mjs';
import {sharedReading} from '../app/reading-model.mjs';

const ID = 'ShareStartId_0123456789abc';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

function win(search, answer) {
  const listeners = new Set(), sent = [];
  const w = {location: {search, pathname: '/work/app/', hash: ''}, history: {state: null, replaceState(state, title, url) { w.url = url; }}, sent, listeners,
    KPTUAppShell: {addEventListener: (t, fn) => listeners.add(fn), removeEventListener: (t, fn) => listeners.delete(fn),
      postMessage(m) { sent.push(m); if (answer !== undefined) queueMicrotask(() => [...listeners].forEach(fn => fn({data: answer}))); }}};
  return w;
}
const listed = target => 'share:list:' + JSON.stringify({id: ID, subject: '', text: 'https://example.org/a', items: [], target});

test('옛 앱 주소(?view=basket&share=)만 앱에 묻고, 새 앱 주소·보통 시작은 묻지 않는다', () => {
  assert.deepEqual(startAsk(`?view=basket&share=${ID}`), {id: ID, known: false});
  assert.deepEqual(startAsk(`?view=reading&share=${ID}`), {id: ID, known: true});
  assert.deepEqual(startAsk(`?view=basket&pane=note&share=${ID}`), {id: ID, known: true});
  assert.deepEqual(startAsk('?handoff=x'), {id: '', known: false});
  for (const s of ['', '?view=basket', '?view=basket&share=짧음']) assert.equal(startAsk(s), null);
});

test('옛 앱: 첫 화면을 그리기 전에 주소가 넣는 곳으로 바뀐다(번호는 남김)', async () => {
  for (const [target, want] of [['news', 'view=reading'], ['reading', 'view=reading'], ['basket', 'view=basket&share=' + ID + '&pane=note'], ['note', 'view=basket&share=' + ID + '&pane=note'], ['task', 'view=tasks']]) {
    const w = win(`?view=basket&share=${ID}`, listed(target));
    assert.equal(placeShareStart(w, await askShareStart(w)), true);
    assert.ok(w.url.startsWith('/work/app/?' + want), `${target}: ${w.url}`);
    assert.ok(w.url.includes('share=' + ID));
    assert.deepEqual(w.sent, ['share:get:' + ID]);
    assert.equal(w.listeners.size, 0);
    assert.equal(w.__KPTU_SHARE_START__, true);
  }
});

test('앱이 답하지 않거나 든 것이 없으면 주소를 건드리지 않는다. 새 앱은 묻지 않고 공유로 열린 표시만', async () => {
  for (const answer of [undefined, 'share:none']) {
    const w = win(`?view=basket&share=${ID}`, answer);
    assert.equal(placeShareStart(w, await askShareStart(w, w.location.search, 20)), false);
    assert.equal(w.url, undefined);
  }
  const w = win(`?view=reading&share=${ID}`);
  assert.equal(placeShareStart(w, await askShareStart(w)), true);
  assert.equal(w.url, undefined);
  assert.deepEqual(w.sent, []);
  assert.equal(placedSearch(`?view=basket&pane=todo&share=${ID}`, 'task'), `?view=tasks&share=${ID}`);
});

test('앱의 여는 주소(ShellRules.shareHome)와 웹의 화면 표가 같다', () => {
  const kt = read('android-app/app/src/main/java/kr/or/kptu/work/ShellRules.kt');
  const q = t => { const p = sharePlace(t); return `?view=${p.view}${p.sub ? `&pane=${p.sub}` : ''}`; };
  assert.ok(kt.includes(`"reading" -> "${q('reading')}"`));
  assert.ok(kt.includes(`"task" -> "${q('task')}"`));
  assert.ok(kt.includes(`else -> "${q('basket')}"`));
  assert.equal(SHARE_PLACES.news.view, 'reading');
});

test('폰 앱: 저장 칸은 저장한 글 하나, 글만 받고 새 권한 없음. 옛 저장 길 파일은 없다', () => {
  const xml = read('android-app/app/src/main/AndroidManifest.xml');
  assert.doesNotMatch(xml, /android:name="\.ShareToNews"|android:label="(?:WORK ON\+|복둥닷컴) 저장"/);
  const alias = xml.match(/<activity-alias\s+android:name="\.ShareToReading"[\s\S]*?<\/activity-alias>/)?.[0] || '';
  assert.match(alias, /android:label="복둥닷컴 저장한 글"/);
  assert.match(alias, /android:mimeType="text\/\*"/);
  assert.doesNotMatch(alias, /android:permission=/);
  for (const gone of ['app/share-news.js', 'app/share-news-words.mjs']) assert.equal(existsSync(new URL('../' + gone, import.meta.url)), false);
  const src = read('app/basket-share.js');
  assert.doesNotMatch(src, /save_url|news-feed|share-news/);
  assert.match(src, /list\.target === 'reading' \|\| list\.target === 'news'/);
});

test('주소 다듬기: 시험 자료 하나(폰 앱 시험도 같은 파일)와 서버 규칙의 이름이 같다', () => {
  const rows = read('tests/fixtures/share-url-cases.tsv').split('\n').filter(l => l && !l.startsWith('//')).map(l => l.split('\t'));
  assert.ok(rows.length >= 12);
  for (const [from, want = ''] of rows) assert.equal(sharedReading({text: from}).url, want, from);
  const name = src => src.match(/const TRACKING = (\/.*?\/i);/)[1];
  assert.equal(name(read('app/share-intake-model.mjs')), name(read('supabase/functions/_shared/news-url.ts')));
  assert.equal(cleanShareUrl('https://example.org/a?utm_source=x&id=1#top'), 'https://example.org/a?id=1');
});

test('제목 다듬기: 포털 머리·꼬리만 뗀다', () => {
  assert.equal(cleanShareTitle('[네이버 뉴스] 합성 기사 제목'), '합성 기사 제목');
  assert.equal(cleanShareTitle('합성 기사 제목 : 네이버 뉴스'), '합성 기사 제목');
  assert.equal(cleanShareTitle('합성 - 기사 제목'), '합성 - 기사 제목');
  assert.equal(cleanShareTitle('네이버 뉴스'), '네이버 뉴스');
});

test('제목 고르기: 시험 자료 하나(폰 앱 시험도 같은 파일)', () => {
  const rows = read('tests/fixtures/share-title-cases.tsv').split('\n').filter(l => l && !l.startsWith('//')).map(l => l.split('\t'));
  assert.ok(rows.length >= 8);
  for (const [subject, text, want = ''] of rows) assert.equal(sharedReading({subject, text: text.replaceAll('\\n', '\n')}).title, want, `${subject}|${text}`);
});

test('폰 앱: 저장한 글 칸은 화면 없는 받기 화면이 받고, 앱을 여는 이름은 내보내지 않는다', () => {
  const xml = read('android-app/app/src/main/AndroidManifest.xml');
  const block = (tag, name) => xml.match(new RegExp(`<${tag}\\s+android:name="\\.${name}"[\\s\\S]*?(?:/>|</${tag}>)`))?.[0] || '';
  assert.match(block('activity', 'ShareSaveActivity'), /android:exported="false"[\s\S]*Theme\.NoDisplay/);
  assert.match(block('activity-alias', 'ShareToReading'), /android:targetActivity="\.ShareSaveActivity"[\s\S]*android:exported="true"/);
  assert.match(block('activity-alias', 'ShareToReadingOpen'), /android:targetActivity="\.MainActivity"[\s\S]*android:exported="false"/);
  // 앱도 웹과 같은 추적 값 이름을 뗀다.
  const names = read('app/share-intake-model.mjs').match(/const TRACKING = \/(.*?)\/i;/)[1];
  assert.ok(read('android-app/app/src/main/java/kr/or/kptu/work/ShareUrlRules.kt').includes(`Regex("${names}", RegexOption.IGNORE_CASE)`));
  // 토큰·주소·제목을 로그에 남기지 않는다.
  for (const f of ['ShareSave.kt', 'ShareSaveRules.kt', 'ShareUrlRules.kt']) assert.doesNotMatch(read('android-app/app/src/main/java/kr/or/kptu/work/' + f), /\bLog\.|println|printStackTrace/);
});
