// C1(요청 3646, docs/design/news-for-all.md 15절): 화면·폰 앱·Edge는 작업공간별 옛 뉴스·사회운동 표를 읽지도 쓰지도 않는다.
// 주석은 빼고 코드만 본다. 되돌아오면(같은 글을 두 벌 저장) 여기서 멈춘다. 지도 표(옛 id → 공용 id)는 DB 지도 함수만 읽는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
const root = new URL('../', import.meta.url).pathname;
// app_outside_posts는 화면 안 객체 칸 이름으로도 쓰이므로 주소 모양(뒤에 ? 또는 따옴표)일 때만 본다.
const OLD = /\b(app_news_items|app_outside_sentences|app_outside_marks|app_feed_bodies|app_feed_reads|app_now_details|app_now_signals|app_news_id_map|app_outside_id_map|app_news_refs_sync)\b|app_outside_posts\?|['"`]app_outside_posts['"`]/;
const strip = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
function* files(dir) {
  for (const name of readdirSync(join(root, dir))) {
    const path = join(dir, name);
    if (statSync(join(root, path)).isDirectory()) { if (!['node_modules', 'build', 'vendor', 'release-notes'].includes(name)) yield* files(path); }
    else if (/\.(js|mjs|ts|kt|java)$/.test(name)) yield path;
  }
}
test('화면·폰 앱·Edge 코드에 옛 표 이름이 없다', () => {
  const hits = [];
  for (const dir of ['app', 'supabase/functions', 'android-app/app/src/main']) for (const f of files(dir)) {
    const m = OLD.exec(strip(readFileSync(join(root, f), 'utf8')));
    if (m) hits.push(`${f}: ${m[0]}`);
  }
  assert.deepEqual(hits, []);
});
