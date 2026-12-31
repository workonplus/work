// 공유 링크 미리보기 준비(app/share-warm.js): 링크를 만들거나 복사할 때 share-page-read를 한 번 깨운다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {warmShareRead} from '../app/share-warm.js';
import {createNotePublish} from '../app/note-publish.js';

const TOKEN = 'ab'.repeat(32), PAGE = 'page-1', NOTE = 'note-1', WS = 'ws-1', BASE = 'https://x.supabase.co';

test('빈 OPTIONS 한 번만 보내고 링크 값·로그인·본문이 없다', () => {
  const sent = [];
  warmShareRead({rt:{config:{url:BASE, key:'k'}}, fetcher:async (url, init) => { sent.push({url, init}); return new Response(null, {status:204}); }});
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, BASE + '/functions/v1/share-page-read');
  assert.deepEqual(sent[0].init, {method:'OPTIONS', credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store'});
});

test('못 보내도 조용하고 다시 하지 않는다', async () => {
  let n = 0;
  warmShareRead({rt:{config:{url:BASE}}, fetcher:async () => { n++; throw new TypeError('offline'); }});
  warmShareRead({rt:{config:{url:BASE}}, fetcher:() => { n++; throw new TypeError('sync'); }});
  warmShareRead({rt:null, fetcher:() => { n++; }});
  await new Promise(r => setImmediate(r));
  assert.equal(n, 2);
});

test('노트 링크를 읽을 때 한 번 깨우고, 답이 끝나지 않아도 링크를 바로 준다. 값은 깨우기에 실리지 않는다', async t => {
  const sent = [], old = globalThis.fetch;
  t.after(() => { globalThis.fetch = old; });
  globalThis.fetch = (url, init) => { sent.push(JSON.stringify([url, init])); return new Promise(() => {}); };
  const rt = {config:{url:BASE, key:'k'}, context:{read:() => ({workspace:{id:WS}})}, api:async path => {
    if (path.includes('app_note_share_pages')) return [{page_id:PAGE, note_id:NOTE}];
    if (path.includes('app_share_pages?')) return [{id:PAGE, status:'published'}];
    return path.endsWith('select=token') ? [{token:TOKEN}] : [{id:'l1', expires_at:null, disabled_at:null, created_at:'2026-01-01T00:00:00Z'}];
  }};
  const pub = createNotePublish({rt});
  await pub.load();
  assert.equal(await pub.link({id:NOTE}), 'https://share.bokdoong.com/work/share/?t=' + TOKEN);
  assert.equal(sent.length, 1);
  assert.ok(!sent[0].includes(TOKEN) && !sent[0].includes(NOTE) && !sent[0].includes(PAGE));
});
