// 요청 #5420 업무 텔레그램 AI 정리 끄기(화면 쪽, docs/design/tg-ai-off.md): 화면·경로·메뉴·'연락 없는 조직'이 코드째 없고, 쌓인 기록은 창 하나로 읽는다.
// 서버 쪽은 tests/security/collector-feed-tg-ai-off.test.mjs. 이름·방은 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, existsSync} from 'node:fs';
import {PROFILE_VIEWS, ITEMS} from '../app/menu-model.mjs';
import {collectRecords} from '../app/org-key-people-model.mjs';

const APP = new URL('../app/', import.meta.url), read = f => readFileSync(new URL(f, APP), 'utf8');
const code = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
const scripts = readdirSync(APP).filter(f => /\.(m?js|html|css)$/.test(f));

test('텔레그램 소식 화면과 연락 없는 조직의 파일이 없고, 부르는 곳도 없다', () => {
  for (const f of ['telegram-feed.js', 'tg-day-model.mjs', 'tg-mark-model.mjs', 'tg-room-view-model.mjs', 'tg-sender-store.js', 'org-quiet.js', 'org-quiet-model.mjs']) assert.equal(existsSync(new URL(f, APP)), false, f);
  for (const f of scripts) assert.doesNotMatch(code(read(f)), /KPTUTelegramFeed|#telegramView|telegram-feed\.js|org-quiet|연락 없는 조직|텔레그램 소식/, f);
  assert.doesNotMatch(read('suborganizations.css'), /so-quiet/);
});

test('옛 주소 ?view=telegram은 홈: 라우터·화면 불러오기가 같은 값, 그 화면의 자리 칸은 주소에서 지운다', () => {
  const router = read('app-router.js'), loader = read('view-loader.js');
  for (const src of [router, loader]) assert.match(src, /VIEW_ALIAS=\{[^}]*telegram:'home'[^}]*\}/);
  assert.doesNotMatch(loader, /loaders=\{[^}]*telegram/); assert.doesNotMatch(loader, /VIEW_FEATURES=\{[^}]*telegram/);
  assert.match(router, /RETIRED_PLACE_KEYS=\['mode','by','room','rday'\]/);
  assert.equal(PROFILE_VIEWS.some(v => v.view === 'telegram'), false); assert.equal(ITEMS.some(i => i.id === 'telegram'), false);
});

test('쌓인 기록은 읽기만: 창은 app_feed_items를 고치지 않고, 원문은 펼친 줄 하나씩 받으며, 여는 길은 source-open.js 하나다', () => {
  const win = read('tg-source-window.js');
  assert.doesNotMatch(win, /method:|\/rpc\//); assert.doesNotMatch(win, /select=[^`]*raw_text/);
  assert.deepEqual(scripts.filter(f => f !== 'tg-source-window.js' && read(f).includes("tg-source-window.js'")), ['source-open.js']);
  assert.match(read('source-open.js'), /if \(lock\?\.hides\?\.\('telegram'\)\) \{ lock\.askHere/);
  assert.match(win, /hidden_at=is\.null/);
});

test('주요 인물 지난 기록: 이름표만 있고 남은 기록이 없는 방·날은 줄이 되지 않는다(정리를 끈 뒤로 이름표만 계속 쌓임)', () => {
  const people = [{id: 'p1', name: '가상갑', aliases: []}], senders = {senders: [{id: 's1', name: '가상갑', auto_name: null, is_self: false}], links: [{room_key: 'r1', day: '2026-12-28', label: 'A', sender_id: 's1'}, {room_key: 'r1', day: '2026-12-30', label: 'A', sender_id: 's1'}]};
  const telegram = [{id: 't1', room_key: 'r1', room_label: '가상 방', day: '2026-12-28', occurred_at: '2026-12-28T01:00:00Z', title: '가상 일'}];
  assert.deepEqual(collectRecords({people, telegram, senders}).map(r => r.key), ['telegram:r1|2026-12-28']);
});
