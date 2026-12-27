import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FIXED_OUTSIDE, FIXED_NEWS, FAMILIES, SHADES, colorVar, outsideColor, outsideBar, newsColor, newsBar, postTag, newsTag, tagLabel, tagStyle, shadeOf, baseKey} from '../app/news-colors.mjs';
import {rowHtml, dayHtml, daysListHtml, leadText} from '../app/news-row.mjs';
// S51-8 NEWS-전면개편 P4b: News 목록 색·꼬리표는 news-colors.mjs 하나, 값은 theme-tokens.css 토큰(밝은·어두운 화면 둘 다).
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const css = readFileSync(new URL('../app/theme-tokens.css', import.meta.url), 'utf8');

test('매체 색 토큰은 묶음 다섯 × 넷, 꼬리표 넷 × (바탕·글자)가 밝은·어두운 화면에 모두 있다', () => {
  const dark = css.slice(css.indexOf('@media (prefers-color-scheme:dark)'));
  const light = css.slice(0, css.indexOf('@media (prefers-color-scheme:dark)'));
  for (const f of FAMILIES) for (let i = 1; i <= SHADES; i++) for (const part of [light, dark]) assert.match(part, new RegExp(`--ds-news-${f}-${i}:#[0-9a-f]{6};`), `${f}-${i}`);
  for (const t of ['labor', 'politics', 'intl', 'statement']) for (const k of ['soft', 'ink']) for (const part of [light, dark]) assert.match(part, new RegExp(`--ds-news-tag-${t}-${k}:#[0-9a-f]{6};`));
});

test('색 고르기: 표에 없는 키는 같은 묶음 안 순서로 돌아가며, 카탈로그에 없으면 이름으로 늘 같은 칸', () => {
  const cat = [{key: 'x-first', group: 'labor'}, {key: 'x-otherparty', group: 'party'}, {key: 'x-union', group: 'labor'}];
  assert.equal(outsideColor('x-first', cat), 'var(--ds-news-labor-1)');
  assert.equal(outsideColor('x-union', cat), 'var(--ds-news-labor-2)');
  assert.equal(outsideColor('x-otherparty', cat), 'var(--ds-news-party-1)');
  assert.match(outsideColor('unknown', cat), /^var\(--ds-news-movement-[1-4]\)$/);
  assert.equal(newsColor({source_key: 'news-b'}, [{key: 'news-a'}, {key: 'news-b'}]), 'var(--ds-news-press-2)');
  assert.equal(newsColor({publisher: '가상일보'}), newsColor({publisher: '가상일보'}));
  assert.equal(colorVar('nope', 5), 'var(--ds-news-press-2)');
  assert.ok(shadeOf('x') >= 0 && shadeOf('x') < SHADES);
});

test('분류 꼬리표: 성명(성명·논평·보도자료) > 국제(외국 글) > topic 노동·정치, 나머지는 없음', () => {
  for (const kind of ['statement', 'comment', 'press']) assert.equal(postTag({kind, lang: 'ko'}), 'statement');
  assert.equal(postTag({kind: 'article', lang: 'en'}), 'intl');
  assert.equal(postTag({kind: 'article', lang: 'ko'}), '');
  assert.equal(postTag({kind: 'article', lang: 'ko', topic: '노동'}), 'labor');
  assert.equal(newsTag({lang: 'en'}), 'intl');
  assert.equal(newsTag({lang: 'ko'}), '');
  assert.equal(newsTag({lang: 'ko', topic: '정치'}), 'politics');
  assert.equal(newsTag({lang: 'ko', topic: '경제'}), '');
  assert.equal(tagLabel('statement'), '성명');
  assert.equal(tagStyle('intl'), '--nw-tag-bg:var(--ds-news-tag-intl-soft);--nw-tag-ink:var(--ds-news-tag-intl-ink)');
  assert.equal(tagStyle('bogus'), '');
});

test('줄 글자: 바깥 글자는 esc, 읽음·안 읽음·모름, 별표, 색 띠', () => {
  const base = {key: 'news:1', openAttr: 'data-nc-open', openId: '1', title: '<b>제목</b>', src: '가상일보', color: 'var(--ds-news-press-1)', tag: 'intl', time: '09:12', star: true};
  const unread = rowHtml({...base, read: false}, esc);
  assert.match(unread, /class="nw-row now-row is-new"/);
  assert.match(unread, /&lt;b&gt;제목&lt;\/b&gt;/);
  assert.doesNotMatch(unread, /<b>제목/);
  assert.match(unread, /style="--nw-c:var\(--ds-news-press-1\)"/);
  assert.match(unread, /nw-star/);
  assert.match(unread, />국제</);
  assert.match(rowHtml({...base, read: true}, esc), /is-read/);
  assert.doesNotMatch(rowHtml({...base, read: null, star: false, tag: ''}, esc), /is-read|is-new|nw-star|nw-tag/);
  assert.match(rowHtml({...base, badge: '공대위'}, esc), /nw-src">가상일보<\/span><span class="nw-badge">공대위<\/span>/);
  assert.match(rowHtml({...base, hit: '<철도>'}, esc), /<span class="now-hit">&lt;철도&gt;<\/span>/);
  assert.match(dayHtml('오늘', '', 6, esc), /오늘 · 새 글 6/);
  assert.doesNotMatch(dayHtml('어제', '', 0, esc), /새 글/);
});

// S71-27 NEWS-머리한줄: 맨 위 '오늘' 묶음만 머리 없이(새 글 수는 화면 첫 줄), 아래 날짜 묶음 머리는 그대로. 맨 위가 다른 묶음이거나 lead=false면 모두 그대로.
test('daysListHtml: 맨 위 오늘 묶음 머리만 빼고 그 새 글 수를 돌려준다', () => {
  const g = [{label: '오늘', rows: '<i>a</i>', unread: 3}, {label: '어제', rows: '<i>b</i>', unread: 1}];
  const d = daysListHtml(g, esc);
  assert.equal(d.lead, 3);
  assert.doesNotMatch(d.html, /오늘 · 새 글/);
  assert.match(d.html, /^<section class="nw-day nw-day-lead" aria-label="오늘"><div class="nw-card"><i>a<\/i><\/div><\/section>/);
  assert.match(d.html, /<h3 class="nw-day-head">어제 · 새 글 1<\/h3>/);
  // 맨 위가 관심 주제(또는 어제)면 아무 머리도 빼지 않는다.
  const lifted = daysListHtml([{label: '관심 주제', rows: '', unread: 1}, ...g], esc);
  assert.equal(lifted.lead, null);
  assert.match(lifted.html, /오늘 · 새 글 3/);
  assert.equal(daysListHtml([g[1]], esc).lead, null);
  // 목록 맨 위가 아닌 곳(국제 접기 안쪽 등)은 lead=false — 그대로.
  const inner = daysListHtml(g, esc, {lead: false});
  assert.equal(inner.lead, null);
  assert.match(inner.html, /오늘 · 새 글 3/);
  assert.deepEqual(daysListHtml(null, esc), {html: '', lead: null});
  assert.equal(daysListHtml([{label: '오늘', rows: '', unread: 0}], esc).lead, 0);
  assert.equal(leadText(40), '새 글 40');
  assert.equal(leadText(0), '');
  assert.equal(leadText(null), '');
});

// NEWS-정당색 → NEWS-고유색: 키별 고정 색 표(정당 4곳·금속노조·공공운수노조). 이름 글자·막대 토큰 두 개, 나머지 색은 그대로.
const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const darkPart = css.slice(css.indexOf('@media (prefers-color-scheme:dark)'));
const lightPart = css.slice(0, css.indexOf('@media (prefers-color-scheme:dark)'));
const tok = (part, name) => part.match(new RegExp(`--${name}:([^;]+);`))?.[1];

const catalogKeys = file => [...readFileSync(new URL(`../supabase/functions/_shared/${file}`, import.meta.url), 'utf8').matchAll(/^\s*\{?\s*key: "([a-z-]+)"/gm)].map(m => m[1]);

test('고정 색 표: 키마다 이름 글자·막대 토큰, 표에 없는 매체와 돌려쓰기 칸은 그대로', () => {
  assert.deepEqual([...FIXED_OUTSIDE].slice(0, 6), ['justice', 'kgreens', 'laborparty', 'jinboparty', 'kmwu', 'kptu']);
  assert.equal(new Set([...FIXED_OUTSIDE, ...FIXED_NEWS]).size, FIXED_OUTSIDE.length + FIXED_NEWS.length, '키가 겹치지 않음');
  const cat = [{key: 'x-union', group: 'labor'}, {key: 'kptu', group: 'labor'}, {key: 'kmwu', group: 'labor'}, {key: 'x-union2', group: 'labor'}, {key: 'x-party', group: 'party'}, {key: 'justice', group: 'party'}];
  for (const k of FIXED_OUTSIDE) {
    assert.equal(outsideColor(k, cat), `var(--ds-news-id-${k})`);
    assert.equal(outsideBar(k, cat), `var(--ds-news-id-${k}-bar)`);
  }
  for (const k of FIXED_NEWS) {
    assert.equal(newsColor({source_key: k}, []), `var(--ds-news-id-${k})`);
    assert.equal(newsBar({source_key: k}, []), `var(--ds-news-id-${k}-bar)`);
  }
  // 고정 키도 순서 셈에 남아 다른 매체 칸이 밀리지 않는다(x-union2는 노동 묶음 넷째 칸 그대로).
  assert.equal(outsideColor('x-union', cat), 'var(--ds-news-labor-1)');
  assert.equal(outsideColor('x-union2', cat), 'var(--ds-news-labor-4)');
  assert.equal(outsideBar('x-union2', cat), outsideColor('x-union2', cat));
  assert.equal(outsideColor('x-party', cat), 'var(--ds-news-party-1)');
  assert.equal(newsBar({source_key: 'news-b'}, [{key: 'news-a'}, {key: 'news-b'}]), 'var(--ds-news-press-2)');
  // 카탈로그에 없는 매체(옛 키워드 기사의 매체 이름, S59-1에 카탈로그에서 뺀 매체의 글)는 지금 규칙 그대로: 매체 이름으로 칸 고르기.
  for (const key of ['news-google', 'news-busan', null]) {
    assert.equal(newsColor({source_key: key, publisher: '가상일보'}, []), newsColor({publisher: '가상일보'}));
    assert.match(newsColor({source_key: key, publisher: '가상일보'}, []), /^var\(--ds-news-press-[1-4]\)$/);
  }
});

test('고정 색 표의 키는 모두 지금 카탈로그에 있다(이름이 바뀌거나 빠진 키가 표에 남지 않음)', () => {
  const outside = catalogKeys('outside-catalog.ts'), news = catalogKeys('news-catalog.ts');
  assert.ok(outside.length >= 19 && news.length >= 28, `카탈로그 키를 못 읽음 ${outside.length}·${news.length}`);
  for (const k of FIXED_OUTSIDE) assert.ok(outside.includes(k), `단체 카탈로그에 없음: ${k}`);
  for (const k of FIXED_NEWS) assert.ok(news.includes(k), `언론 카탈로그에 없음: ${k}`);
});

// S58-5 반대 방향 전수: 카탈로그에 매체를 더했는데 고유색(FIXED_* 키 + 토큰 두 개)을 빼먹으면 이 시험이 매체 키를 알려 준다. 빠진 키는 묶음 돌려쓰기 칸으로 그려져 다른 매체와 색이 겹쳐 보인다.
// 일부러 표에 없는 키만 아래에 까닭과 함께 적는다. 까닭 없이 키를 여기에 더해 시험을 넘기지 않는다(새 매체는 표·토큰을 더하는 것이 기본).
// S59-1: 구글 뉴스 키워드 찾기 길(news-google)은 카탈로그에서 없앴다(robots 금지) — 지금은 일부러 뺀 언론 키가 없다.
// S69 사설·칼럼 피드 키('news-<신문>-opinion')는 그 신문 고유색을 함께 쓴다(baseKey) — 고유색 표에 있는 신문이면 따로 적지 않는다.
const NO_FIXED_COLOR_NEWS = {'news-segye-opinion': '세계일보는 사설·칼럼만 받는 신문이라 고유색 없이 언론 묶음 돌려쓰기 칸(S69 NEWS-사설칼럼)',
  'news-simonwillison': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-lucumr': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-mitchellh': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-addyosmani': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-harperreed': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-martinfowler': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-arseblog': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-arseblognews': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-spielverlagerung': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-mastermind': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-slownews': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-guardian-opinion': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-noahpinion': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-lpeproject': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-latentspace': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-steipete': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-geeknews': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-analyticsfc': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-opendemocracy': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-phenomenalworld': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-nlr-sidecar': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(NEWS-수집처늘리기 11/28)',
  'news-gqkorea': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-putthison': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-permanentstyle': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-heddels': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-ivystyle': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-dieworkwear': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-dezeen-interiors': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-designmilk': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-guardian-gardens': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-guardian-food': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-bonappetit': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-saveur': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-parisreview': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-lithub': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-electricliterature': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-wwb': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-guardian-books': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-guardian-film': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-guardian-music': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-pitchfork': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-quietus': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-bandcampdaily': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-mubi': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-letterboxd': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-filmcomment': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-khan-culture': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-idology': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-smithsonian-history': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-publicdomainreview': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-jstordaily': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-medievalists': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-ageofrevolutions': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-historyextra': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-chinaheritage': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-historyworkshop': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-sslh': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-madeinchina': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-monthlyreview': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-historicalmaterialism': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-oneusefulthing': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-registerspill': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-guardian-football': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-큐레이션 12/04)',
  'news-vogue-kr': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-한국어매체 12/05)',
  'news-wkorea': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-한국어매체 12/05)',
  'news-allurekorea': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-한국어매체 12/05)',
  'news-maisonkorea': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-한국어매체 12/05)',
  'news-noblesse': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-한국어매체 12/05)',
  'news-readersnews': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-한국어매체 12/05)',
  'news-mhns': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-한국어매체 12/05)',
  'news-chosun-culture': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-한국어매체 12/05)',
  'news-yna-culture': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-한국어매체 12/05)',
  'news-segye-culture': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(READ-한국어매체 12/05)',
  'news-esquire-kr': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(옷장 스타일 12/25)',
  'news-the-edit': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(옷장 스타일 12/25)',
  'news-arena-kr': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(옷장 스타일 12/25)',
  'news-bazaar-kr': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(옷장 스타일 12/25)',
  'news-elle-kr': '개인 블로그·뉴스레터·주제 묶음 매체라 정해진 상징색이 없어 언론 묶음 돌려쓰기 칸(옷장 스타일 12/25)',
};
const NO_FIXED_COLOR_OUTSIDE = {'comeandgo': '개인 블로그라 정해진 상징색이 없어 사회운동 묶음 돌려쓰기 칸(사회운동 블로그 12/05)'};
const missingFixed = (catalog, fixed, skip) => catalog.filter(k => !fixed.includes(baseKey(k)) && !(k in skip));

test('카탈로그의 모든 키는 고정 색 표에 있다 — 고유색을 빼먹은 새 매체를 시험이 알려 준다(일부러 뺀 키는 까닭과 함께)', () => {
  const outside = catalogKeys('outside-catalog.ts'), news = catalogKeys('news-catalog.ts');
  assert.deepEqual(missingFixed(news, FIXED_NEWS, NO_FIXED_COLOR_NEWS), [], '언론 카탈로그에 새로 들어온 키에 고유색이 없음 — app/news-colors.mjs FIXED_NEWS와 app/theme-tokens.css 토큰 두 개(밝은·어두운 화면)와 docs/design/news-identity-colors.md 표 한 줄을 더하세요');
  assert.deepEqual(missingFixed(outside, FIXED_OUTSIDE, NO_FIXED_COLOR_OUTSIDE), [], '단체 카탈로그에 새로 들어온 키에 고유색이 없음 — app/news-colors.mjs FIXED_OUTSIDE와 토큰 두 개와 표 한 줄을 더하세요');
  // 일부러 뺀 키는 까닭이 있고, 카탈로그에 실제로 있으며, 고정 표에는 없다(이름이 바뀌거나 나중에 표에 들어간 키가 면제 목록에 남지 않게).
  for (const [k, why] of Object.entries(NO_FIXED_COLOR_NEWS)) {
    assert.ok(why.length >= 20, `${k} 까닭이 없음`);
    assert.ok(news.includes(k), `${k}는 언론 카탈로그에 없음 — 면제 목록에서 지우세요`);
    assert.ok(!FIXED_NEWS.includes(k), `${k}는 이미 고정 표에 있음 — 면제 목록에서 지우세요`);
  }
  assert.deepEqual(Object.keys(NO_FIXED_COLOR_OUTSIDE).filter(k => !outside.includes(k) || FIXED_OUTSIDE.includes(k)), []);
});

test('빠진 키를 알려 주는 검사 자체가 동작한다: 가짜 카탈로그에 고유색 없는 새 키를 넣으면 그 키가 나온다', () => {
  const skip = {'news-skip': '시험용 면제 키 — 까닭을 적은 키는 빠진 키로 세지 않는다(면제 목록 동작 확인).'};
  assert.deepEqual(missingFixed(['news-a', 'news-b', 'news-skip'], ['news-a'], skip), ['news-b']);
  assert.deepEqual(missingFixed(['news-a', 'news-skip'], ['news-a'], skip), []);
  assert.deepEqual(missingFixed(['news-a', 'news-skip'], ['news-a'], NO_FIXED_COLOR_NEWS), ['news-skip']);
  assert.deepEqual(missingFixed(['x'], [], {}), ['x']);
});

// S58-5 새 매체(NEWS-못넣은곳대안): 각자 고유색. S59-1: 길이 있는 6곳만 남고(자기 RSS), 길이 없어 카탈로그에서 뺀 8곳은 표·토큰에서도 뺐다.
const NEW_NEWS_6 = ['news-worknworld', 'news-newsmin', 'news-redaily', 'news-laborplus', 'news-redian', 'news-mt'];
const ADDED_NEWS_2 = ['news-newscham', 'news-mediatoday'];
// S71-70: news-mediatoday는 분야 목록 쪽으로 다시 넣어 고유색도 되살렸다(아래 ADDED_NEWS_2).
const REMOVED_NEWS_8 = ['news-busan', 'news-newsone', 'news-edaily', 'news-kookje', 'news-kyeonggi', 'news-kyeongin', 'news-yeongnam'];
test('새 언론 6곳: 고정 표 뒤쪽(앞 매체 차례 그대로), 막대는 한 색, 글자·막대 토큰이 밝은·어두운 화면에 있다 — 뺀 8곳은 표·토큰에 없다', () => {
  assert.deepEqual([...FIXED_NEWS].slice(0, 3), ['news-labortoday', 'news-beminor', 'news-pressian']);
  assert.deepEqual([...FIXED_NEWS].slice(19, 22), ['news-psi', 'news-itf', 'news-labourstart']);
  assert.deepEqual([...FIXED_NEWS].slice(22), [...NEW_NEWS_6, ...ADDED_NEWS_2]);
  for (const k of REMOVED_NEWS_8) {
    assert.ok(!FIXED_NEWS.includes(k), k);
    assert.doesNotMatch(css, new RegExp(`--ds-news-id-${k}[:-]`), `${k} 토큰이 남음`);
  }
  for (const k of [...NEW_NEWS_6, ...ADDED_NEWS_2]) {
    assert.equal(newsColor({source_key: k}, []), `var(--ds-news-id-${k})`);
    assert.equal(newsBar({source_key: k}, []), `var(--ds-news-id-${k}-bar)`);
    for (const part of [lightPart, darkPart]) assert.match(tok(part, `ds-news-id-${k}-bar`) || '', /^#[0-9a-f]{6}$/, `${k} 막대는 한 색`);
  }
});

// 새 매체 이름 글자는 분류 꼬리표(노동·정치·국제·성명) 글자색과도 거리 14 이상(#2357 문서 6절 기준, 밝은·어두운 화면 따로).
test('새 언론 6곳의 이름 글자는 분류 꼬리표 글자색과 헷갈리지 않는다(거리 14 이상)', () => {
  for (const [part, label] of [[lightPart, '밝은'], [darkPart, '어두운']]) {
    const tagInks = ['labor', 'politics', 'intl', 'statement'].map(t => tok(part, `ds-news-tag-${t}-ink`));
    for (const k of NEW_NEWS_6) for (const [i, tagInk] of tagInks.entries()) assert.ok(dist(tok(part, `ds-news-id-${k}`), tagInk) >= 14, `${label} 화면 ${k} ↔ 꼬리표 ${i} 너무 비슷함`);
  }
});

test('고정 색 토큰: 밝은·어두운 화면 모두 있고, 이름 글자는 바탕 대비 4.5:1 이상, 막대는 한 색 또는 여러 색 띠', () => {
  for (const k of [...FIXED_OUTSIDE, ...FIXED_NEWS]) {
    for (const [part, bg] of [[lightPart, '#ffffff'], [darkPart, '#1f1f1b']]) {
      const ink = tok(part, `ds-news-id-${k}`);
      const bar = tok(part, `ds-news-id-${k}-bar`);
      assert.match(ink || '', /^#[0-9a-f]{6}$/, `${k} 글자`);
      assert.ok(ratio(ink, bg) >= 4.5, `${k} 글자 대비 ${ratio(ink, bg)} (${bg})`);
      assert.match(bar || '', /^(#[0-9a-f]{6}|linear-gradient\((#[0-9a-f]{6} [0-9. %]+,?)+\))$/, `${k} 막대`);
    }
  }
  // 사용자 지정: 정의당 막대 샛노랑, 공공운수노조 막대 네이비·회색·빨강 3색(이름 글자 네이비), 금속노조 네이비.
  assert.equal(tok(lightPart, 'ds-news-id-justice-bar'), '#ffcc00');
  assert.equal((tok(lightPart, 'ds-news-id-kptu-bar').match(/#[0-9a-f]{6}/g) || []).length, 3);
  assert.equal(tok(lightPart, 'ds-news-id-kptu'), tok(lightPart, 'ds-news-id-kmwu'));
  assert.doesNotMatch(css, /--ds-news-party-(justice|kgreens|laborparty|jinboparty):/);
});

// 서로 너무 비슷한 색 없음: 한 색 막대끼리 밝은 화면에서 CIE Lab 거리 12 이상(어두운 화면 6 이상). 여러 색 띠(공공운수노조·Red Pepper·Socialist Worker)는 띠 색 차례가 서로 달라야 하고,
// 붉은 계열이 겹치는 노동당·Red Pepper·Socialist Worker는 띠 둘째 색으로 가른다(표 docs/design/news-identity-colors.md '비슷한 색').
const labOf = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); const X = (0.4124 * c[0] + 0.3576 * c[1] + 0.1805 * c[2]) / 0.95047, Y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], Z = (0.0193 * c[0] + 0.1192 * c[1] + 0.9505 * c[2]) / 1.08883; const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))]; };
const dist = (a, b) => Math.hypot(...labOf(a).map((v, i) => v - labOf(b)[i]));
test('서로 구분: 한 색 막대끼리 너무 비슷하지 않고, 여러 색 띠는 서로 다르다', () => {
  for (const [part, min, label] of [[lightPart, 12, '밝은'], [darkPart, 6, '어두운']]) {
    const single = [...FIXED_OUTSIDE, ...FIXED_NEWS].map(k => [k, tok(part, `ds-news-id-${k}-bar`)]).filter(([, v]) => /^#[0-9a-f]{6}$/.test(v));
    assert.ok(single.length >= 30, `한 색 막대 ${single.length}개`);
    for (let i = 0; i < single.length; i++) for (let j = i + 1; j < single.length; j++) {
      const d = dist(single[i][1], single[j][1]);
      assert.ok(d >= min, `${label} 화면 ${single[i][0]} ↔ ${single[j][0]} 너무 비슷함(${d.toFixed(1)})`);
    }
  }
  const bands = [...FIXED_OUTSIDE, ...FIXED_NEWS].map(k => [k, tok(lightPart, `ds-news-id-${k}-bar`)]).filter(([, v]) => v.startsWith('linear-gradient'));
  assert.deepEqual(bands.map(([k]) => k).sort(), ['kptu', 'redpepper', 'socialistworker']);
  assert.equal(new Set(bands.map(([, v]) => (v.match(/#[0-9a-f]{6}/g) || []).join())).size, bands.length);
  for (const [, v] of bands) assert.ok((v.match(/#[0-9a-f]{6}/g) || []).length >= 2);
});

test('붉은 계열이 겹치는 노동당·Red Pepper·Socialist Worker·민주노총은 막대 모양(띠 둘째 색 또는 더 진한 빨강)이 서로 다르다', () => {
  const bar = k => tok(lightPart, `ds-news-id-${k}-bar`);
  const reds = ['laborparty', 'kctu', 'redpepper', 'socialistworker'];
  assert.equal(new Set(reds.map(bar)).size, reds.length);
  assert.ok(dist(bar('laborparty'), bar('kctu')) >= 20, '노동당 ↔ 민주노총 빨강');
});

test('줄: 막대 색이 글자 색과 다를 때만 --nw-bar를 따로 쓴다', () => {
  const base = {key: 'outside:1', openAttr: 'data-os-open', openId: '1', title: 't', src: '공공운수노조', time: '09:00'};
  assert.match(rowHtml({...base, color: 'var(--ds-news-id-kptu)', bar: 'var(--ds-news-id-kptu-bar)'}, esc), /style="--nw-c:var\(--ds-news-id-kptu\);--nw-bar:var\(--ds-news-id-kptu-bar\)"/);
  assert.match(rowHtml({...base, color: 'var(--ds-news-labor-1)', bar: 'var(--ds-news-labor-1)'}, esc), /style="--nw-c:var\(--ds-news-labor-1\)"/);
  assert.match(readFileSync(new URL('../app/now.css', import.meta.url), 'utf8'), /\.nw-bar\{[^}]*background:var\(--nw-bar,var\(--nw-c\)\)/);
});

test('S69 사설·칼럼 피드는 같은 신문 고유색(글자·막대), 고유색 없는 신문은 돌려쓰기', () => {
  assert.equal(baseKey('news-khan-opinion'), 'news-khan');
  assert.equal(newsColor({source_key: 'news-khan-opinion'}), newsColor({source_key: 'news-khan'}));
  assert.equal(newsBar({source_key: 'news-hani-opinion'}), newsBar({source_key: 'news-hani'}));
  assert.equal(baseKey('news-segye-opinion'), 'news-segye-opinion');
  assert.match(newsColor({source_key: 'news-segye-opinion'}, [{key: 'news-segye-opinion'}]), /^var\(--ds-news-press-[1-4]\)$/);
});
