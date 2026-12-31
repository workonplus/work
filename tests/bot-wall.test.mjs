// 저장한 글 봇 확인 쪽: 원 사이트가 글 대신 준 '사람인지 확인 중'·자바스크립트·동의 안내 쪽을 알아보는 공용 판정(app/bot-wall.mjs)과,
// 이미 그렇게 저장된 글이 화면에서 '못 가져온 글'로 보이는지(지우지 않음). 진짜 기사는 막지 않는다. 네트워크 없음 — 글·주소는 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pageWall, savedWall, blocksWall, headerWall, isWallTitle, seenBody} from '../app/bot-wall.mjs';
import {seenRow, lineOf, stateLine, canRetry, bodyPatch, keepOwn, copyPatch, titleFixes, betterBody} from '../app/reading-model.mjs';
import {resultOutcome} from '../app/note-import-model.mjs';
import {bodyView, canRefetch, BODY_REASONS} from '../app/now-model.mjs';
import {itemView} from '../app/news-clipping-model.mjs';
import {postView} from '../app/outside-statements-model.mjs';
import {WALLS, ANUBIS_TEXT, ARTICLES, SHORT_REAL} from './fixtures/bot-wall-pages.mjs';

test('앱 파일과 서버 사본(_shared)은 바이트까지 같다', () => {
  const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
  for (const f of ['bot-wall.mjs', 'url-title.mjs']) assert.equal(read('../supabase/functions/_shared/' + f), read('../app/' + f), f);
});

for (const [name, {html, url, kind}] of Object.entries(WALLS)) test(`안내 쪽: ${name} → ${kind}`, () => assert.equal(pageWall(html, url), kind));
for (const [name, html] of Object.entries(ARTICLES)) test(`진짜 글은 막지 않는다: ${name}`, () => assert.equal(pageWall(html, 'https://news.example.org/a/1'), null));

test('피드·빈 값·긴 쪽은 안내 쪽이 아니다', () => {
  assert.equal(pageWall('<?xml version="1.0"?><rss><channel><title>Just a moment...</title></channel></rss>'), null);
  for (const v of ['', null, undefined, 3]) assert.equal(pageWall(v), null);
  assert.equal(pageWall(`<html><head><title>글</title></head><body><script>window._cf_chl_opt={}</script><p>${'지어낸 긴 글이다. '.repeat(400)}</p></body></html>`), null);
});

test('진짜 짧은 글: 자바스크립트·DDoS·보안을 말하는 한국어·영어 글은 저장된 글로도, 새로 가져온 쪽으로도 하나도 막히지 않는다', () => {
  assert.ok(SHORT_REAL.length >= 20);
  for (const text of SHORT_REAL) {
    assert.equal(savedWall({title: '지어낸 글', body: text}), null, text);
    assert.equal(savedWall({body: text}), null, text);
    const p = text.split('\n').map(t => `<p>${t}</p>`).join('');
    for (const html of [`<html><head><title>지어낸 글</title></head><body><article>${p}</article></body></html>`, `<html><body><nav>처음 소식 자료</nav>${p}</body></html>`,
      `<html><head><title>${text.split('\n')[0]} - 지어낸 누리집</title></head><body><noscript>자바스크립트를 켜 주세요.</noscript><main>${p}</main></body></html>`]) assert.equal(pageWall(html), null, html);
  }
});

test('응답 머리말: 사이트가 스스로 확인 화면이라고 밝힌 것만', () => {
  assert.equal(headerWall(new Headers({'cf-mitigated': 'challenge'})), true);
  assert.equal(headerWall(new Headers({'x-amzn-waf-action': 'captcha'})), true);
  for (const h of [new Headers({server: 'cloudflare', 'cf-ray': 'x'}), new Headers(), null]) assert.equal(headerWall(h), false);
});

test('저장된 글자만으로: 안내 글이면 bot, 그 안내를 인용한 진짜 기사·짧은 글이면 null', () => {
  assert.equal(savedWall({title: "Making sure you're not a bot!", body: ANUBIS_TEXT}), 'bot');
  assert.equal(savedWall({title: '공유 창이 준 진짜 제목', body: ANUBIS_TEXT}), 'bot', '제목이 멀쩡해도 본문으로 알아본다');
  assert.equal(savedWall({title: 'Just a moment...', body: 'example.org needs to review the security of your connection before proceeding.\n\nPerformance & security by Cloudflare'}), 'bot');
  assert.equal(savedWall({body: "JavaScript is not available.\nWe've detected that JavaScript is disabled in this browser. Please enable JavaScript or switch to a supported browser to continue."}), null, '자바스크립트 문장만으로는 판정하지 않는다');
  const quoted = `요즘 웹사이트를 열면 낯선 화면이 뜬다. "Making sure you're not a bot!" 이라는 글이다.\n\nAnubis라는 도구를 단 사이트가 늘어난 까닭이다. 지어낸 개발자는 수집 프로그램이 서버를 멈추게 한다고 말했다.\n\n"Anubis uses a Proof-of-Work scheme"이라는 설명도 붙는다. 이용자는 몇 초 기다리면 글을 볼 수 있다.`;
  assert.equal(savedWall({title: "'Making sure you're not a bot!' 화면이 뜨는 까닭", body: quoted}), null);
  assert.equal(savedWall({title: '짧은 공지', body: '내일 회의는 두 시에 시작한다.'}), null);
  assert.equal(savedWall({title: "Making sure you're not a bot!", body: '사람이 직접 붙여 넣은 진짜 글이다. 안내 문장은 없다.'}), null, '제목만 남은 줄에 사람이 본문을 넣었으면 그 글이 보인다');
  assert.equal(savedWall({}), null);
  assert.equal(isWallTitle('Making sure you’re not a bot!'), true);
  assert.equal(isWallTitle('Just a moment… 이라는 화면은 왜 뜰까'), false);
  assert.equal(blocksWall([{t: 'img', src: 'https://x.example/a.png'}, {t: 'p', text: ANUBIS_TEXT}]), 'bot');
});

const ID = 'a6800000-0000-4000-8000-000000000001', ART = 'c6800000-0000-4000-8000-000000000001';
const saved = {id: ID, url: 'https://docs.example.org/posts/spring-schedule-guide', title: "Making sure you're not a bot!", site: 'docs.example.org', body_state: 'ok', body_at: '2026-12-30T00:00:00Z', body: ANUBIS_TEXT};

test('이미 저장된 글: 열면 못 가져온 글과 같은 모양 + 다시 가져오기, 새로 받은 제목이 안내 제목을 바꾼다', () => {
  const row = seenRow(saved);
  assert.equal(row.body, null); assert.equal(row.body_state, 'bot_check');
  assert.match(stateLine(row), /가져오지 못했어요/); assert.equal(canRetry(row), true);
  assert.equal(saved.body, ANUBIS_TEXT, '원래 줄은 그대로');
  assert.doesNotMatch(lineOf(saved).title, /not a bot/i);
  assert.equal(keepOwn(saved, {title: '진짜 글 제목', body: '글', body_state: 'ok'}).title, '진짜 글 제목');
  assert.equal(seenRow({...saved, url: null}).body, ANUBIS_TEXT, '주소가 없는 글은 판정하지 않는다');
  assert.equal(seenRow({...saved, origin: 'note', note_id: ID}).body, ANUBIS_TEXT, '직접 쓴 글은 판정하지 않는다');
  const real = {...saved, title: '진짜 글', body: '진짜 본문이다.'};
  assert.equal(seenRow(real), real);
});

test('새로 받을 때: 옛 서버가 안내 글을 본문으로 돌려줘도 넣지 않는다(저장한 글·노트 주소로 가져오기 같은 길)', () => {
  const got = {ok: true, state: 'ok', reason: null, title: "Making sure you're not a bot!", site: null, blocks: [{t: 'p', text: ANUBIS_TEXT}]};
  assert.deepEqual(resultOutcome(got), {state: 'failed', reason: 'bot_check'});
  assert.deepEqual(bodyPatch(got, 'T'), {body: null, body_state: 'bot_check', body_at: 'T'});
  assert.equal(copyPatch({state: 'ok', blocks: got.blocks}, null), null);
  assert.equal(copyPatch(null, ANUBIS_TEXT.split('\n').map(text => ({text}))), null);
  assert.equal(titleFixes([{id: ID, news_article_id: ART, title: got.title}], [{id: ART, title: got.title, title_ko: '봇이 아닌지 확인하는 중!', lang: 'en'}]).length, 0);
});

test('읽을 거리: 저장된 안내 본문은 못 읽은 글(까닭 + 다시 가져오기), 손으로 넣은 본문·진짜 글은 그대로', () => {
  const row = {state: 'ok', reason: null, rule: 'open@1', blocks: [{t: 'p', text: ANUBIS_TEXT}]}, now = seenBody(row);
  assert.deepEqual([now.state, now.reason, now.blocks.length], ['failed', 'bot_check', 0]);
  assert.equal(bodyView(now).reason, BODY_REASONS.bot_check); assert.equal(canRefetch(now), true);
  const hand = {...row, rule: 'manual@1'}, real = {...row, blocks: [{t: 'p', text: '진짜 글이다.'}]};
  assert.equal(seenBody(hand), hand); assert.equal(seenBody(real), real); assert.equal(seenBody(null), null);
  const v = itemView({title: "Making sure you're not a bot!", title_ko: '봇이 아닌지 확인하는 중!', lang: 'en', state: 'ok', url: 'https://docs.example.org/'});
  assert.doesNotMatch(v.title + v.origTitle, /not a bot|봇이 아닌지/);
  const p = postView({title: "Making sure you're not a bot!", title_ko: '봇이 아닌지 확인하는 중!', lang: 'en', url: 'https://docs.example.org/posts/spring-schedule-guide'});
  assert.deepEqual([p.title, p.origTitle], ['spring schedule guide', '']);
});

test('본문 지킴(견주기): 새로 받은 것이 저장된 것보다 나을 때만 바꾼다', () => {
  const was = (body, body_state) => ({body, body_state}), long = '앞부분 세 문단이다. '.repeat(5);
  for (const w of [was(null, 'pending'), was(null, 'failed')]) for (const p of [was(null, 'bot_check'), was('소개 한 줄', 'lead'), was('글', 'ok')]) assert.equal(betterBody(w, p), true);
  for (const s of ['ok', 'paywall', 'lead']) {
    assert.equal(betterBody(was(long, s), was(null, 'bot_check')), false, s);
    assert.equal(betterBody(was(long, s), was('소개 한 줄', 'lead')), false, s);
    assert.equal(betterBody(was(long, s), was(long, 'paywall')), false, s);
    assert.equal(betterBody(was(long, s), was('새 전문', 'ok')), true, s);
    assert.equal(betterBody(was(long, s), was(long + '더 있다.', 'paywall')), s !== 'ok', s);
  }
});
