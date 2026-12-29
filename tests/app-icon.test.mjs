import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

// 앱 기본 아이콘(2026-12-29 사용자 결정 BRAND-복둥닷컴: 강아지 그림 00 + 먹색 바탕, 얼굴은 칸 폭의 86%, 32px 이하는 조금 크게):
// PNG 크기·바탕색·얼굴 폭·maskable 안전 영역·SVG·같은 그림을 쓰는 자리를 확인한다. 그림은 scripts/app-icon/build-app-icons.py가 만든다.
const icon = name => readFileSync(new URL(`../app/${name}`, import.meta.url));
const INK = [0x2b, 0x2f, 0x36], FUR = [250, 244, 232];
const repo = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

function decode(buf) {
  assert.equal(buf.subarray(1, 4).toString(), 'PNG');
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), depth = buf[24], type = buf[25], interlace = buf[28];
  assert.equal(depth, 8); assert.ok(type === 2 || type === 6, 'RGB 또는 RGBA'); assert.equal(interlace, 0);
  const bpp = type === 6 ? 4 : 3;
  const chunks = [];
  for (let p = 8; p < buf.length;) {
    const len = buf.readUInt32BE(p), name = buf.subarray(p + 4, p + 8).toString();
    if (name === 'IDAT') chunks.push(buf.subarray(p + 8, p + 8 + len));
    p += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(chunks)), stride = w * bpp, out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? out[y * stride + i - bpp] : 0, b = y ? out[(y - 1) * stride + i] : 0, c = i >= bpp && y ? out[(y - 1) * stride + i - bpp] : 0;
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
      out[y * stride + i] = (row[i] + pred) & 255;
    }
  }
  return { w, h, alpha: type === 6, px: (x, y) => [...out.subarray(y * stride + x * bpp, y * stride + x * bpp + bpp)] };
}
const near = (p, c, tol = 6) => c.every((v, i) => Math.abs(p[i] - v) <= tol);

test('PNG 크기와 종류: 16·32·48·180·192·512·maskable 192·512', () => {
  for (const [name, size] of [['16', 16], ['32', 32], ['48', 48], ['180', 180], ['192', 192], ['512', 512], ['maskable-192', 192], ['maskable-512', 512]]) {
    const img = decode(icon(`icons/app-icon-${name}.png`));
    assert.deepEqual([img.w, img.h], [size, size], name);
  }
});
// 바탕(먹색)이 아닌 불투명한 점들의 네모와 가운데에서 가장 먼 거리. 눈·코도 어둡지만 얼굴 안쪽이라 네모에 영향이 없다.
function faceBox(img) {
  let x0 = img.w, x1 = 0, far = 0, bright = 0;
  const c = (img.w - 1) / 2;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    const p = img.px(x, y);
    if (p.length === 4 && p[3] < 200) continue;
    if (p[0] < 120) continue; // 바탕과 털 사이 섞인 점은 뺀다
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); far = Math.max(far, Math.hypot(x - c, y - c));
    if (near(p, FUR, 30)) bright++;
  }
  return { width: (x1 - x0 + 1) / img.w, centre: (x0 + x1) / 2 - c, far: far / img.w, bright: bright / (img.w * img.w) };
}
test('둥근 모양은 모서리가 비어 있고, 180과 maskable은 모서리까지 먹색 바탕으로 꽉 찬다', () => {
  for (const s of [16, 32, 48, 192, 512]) {
    const img = decode(icon(`icons/app-icon-${s}.png`));
    assert.equal(img.px(0, 0)[3], 0, `${s} 모서리 투명`);
    assert.ok(near(img.px(s / 2, Math.floor(s * 0.03)).slice(0, 3), INK), `${s} 위 가운데 먹색 바탕`);
  }
  for (const n of ['180', 'maskable-192', 'maskable-512']) {
    const img = decode(icon(`icons/app-icon-${n}.png`));
    for (const [x, y] of [[0, 0], [img.w - 1, 0], [0, img.h - 1], [img.w - 1, img.h - 1]]) assert.ok(near(img.px(x, y), INK, 1), `${n} 모서리 먹색 바탕`);
  }
});
test('강아지 얼굴은 가운데에 칸 폭의 86%쯤, 16·32px은 더 크게', () => {
  for (const s of [48, 180, 192, 512]) {
    const f = faceBox(decode(icon(`icons/app-icon-${s}.png`)));
    assert.ok(f.width > 0.82 && f.width < 0.89, `${s} 폭 ${f.width}`);
    assert.ok(Math.abs(f.centre) <= Math.max(1, s * 0.01), `${s} 가운데 ${f.centre}`);
    assert.ok(f.bright > 0.2, `${s} 밝은 털`);
  }
  for (const s of [16, 32]) assert.ok(faceBox(decode(icon(`icons/app-icon-${s}.png`))).width > 0.9, `${s}`);
});
test('maskable: 얼굴이 전부 가운데 80% 원(반지름 0.4) 안에 있다', () => {
  for (const n of ['192', '512']) {
    const f = faceBox(decode(icon(`icons/app-icon-maskable-${n}.png`)));
    assert.ok(f.far <= 0.402, `${n} 가장 먼 점 ${f.far}`);
    assert.ok(f.width > 0.74, `${n} 폭 ${f.width}`);
  }
});
test('SVG: 먹색 바탕 + 색 면으로 옮긴 얼굴, 32px 이하에서 얼굴만 커지고, 가볍고 외부 자원이 없다', () => {
  const svg = icon('app-icon.svg').toString('utf8');
  assert.ok(svg.includes('aria-label="복둥닷컴"'));
  assert.ok(svg.includes('<rect width="64" height="64" rx="14" fill="#2b2f36"/>'), '바탕과 모서리 비율은 앞 아이콘과 같음');
  assert.match(svg, /@media \(max-width:32px\)\{\.face\{transform:translate\(32px,32px\) scale\(1\.1\d\d\)/);
  assert.equal((svg.match(/<path /g) || []).length, 6);
  assert.ok(Buffer.byteLength(svg) < 9 * 1024, `첫 화면에 받는 그림이라 가볍게: ${Buffer.byteLength(svg)}바이트`);
  assert.ok(!/prefers-color-scheme|currentColor|<image|href=|data:|<text|font-family/.test(svg), '색은 화면 테마를 따르지 않고 외부 자원·글꼴 없음');
});
test('고르는 작은 그림 일곱: 128px, 02만 바탕까지 그려져 있고 나머지는 모서리가 투명', () => {
  for (const n of ['00', '01', '02', '03', '04', '05', '06']) {
    const buf = icon(`icons/faces/${n}-128.png`);
    assert.deepEqual([buf.readUInt32BE(16), buf.readUInt32BE(20)], [128, 128], n);
    assert.equal(buf.includes('tRNS'), n !== '02', `${n} 투명 칸`);
    assert.ok(buf.length < 14 * 1024, `${n} ${buf.length}바이트`);
  }
});
test('같은 그림: 공유 페이지 파비콘, 공개 소개 로고(02 그림 고정)', () => {
  const svg = icon('app-icon.svg').toString('utf8');
  assert.equal(repo('favicon.svg'), svg, '저장소 맨 위 favicon.svg(공유 페이지)는 앱 아이콘과 같다');
  const logo = decode(readFileSync(new URL('../about/logo-120.png', import.meta.url)));
  assert.deepEqual([logo.w, logo.h], [120, 120]);
  assert.ok(near(logo.px(3, 3).slice(0, 3), [254, 242, 224]) && near(logo.px(116, 116).slice(0, 3), [254, 242, 224]), '공개 페이지·구글 로그인 로고는 크림 바탕 강아지 선 그림(2026-12-29 사용자 결정, 앱 아이콘과 다름)');
});
// 폰 앱 그림은 폰 앱 새 판에서 따로 바꾼다(BRAND-복둥닷컴 ④, android-app). 그때까지는 지금 그림이 깨지지 않았는지만 본다.
test('안드로이드 적응형 아이콘·알림 작은 그림', () => {
  const adaptive = repo('android-app/app/src/main/res/drawable-anydpi/app_icon.xml');
  assert.ok(adaptive.includes('<adaptive-icon') && adaptive.includes('@color/app_icon_bg') && adaptive.includes('<monochrome>'));
  assert.ok(adaptive.includes('android:pathData="M19 27l6 15 7-12 7 12 6-15"') && adaptive.includes('android:fillColor="#F3F1EA"'), '안드로이드 앞 그림: 밝은 원 + W 선');
  assert.equal((adaptive.match(/android:pathData="M47\.6 11\.1v10\.6M42\.3 16\.4h10\.6"/g) || []).length, 2, '안드로이드 앞 그림: + 두 번(밝게, 원 안 어둡게)');
  assert.match(adaptive, /<clip-path android:pathData="M10,32 a22,22 0 1,0 44,0 a22,22 0 1,0 -44,0 Z"\/>\s*<path android:strokeColor="#22262B"/, '원 안 + 는 원 clip-path 안에서 어둡게');
  assert.ok(adaptive.includes('android:fillType="evenOdd"'), '테마 아이콘(한 색)은 원에서 W를 비움');
  assert.match(repo('android-app/app/src/main/res/values/colors.xml'), /<color name="app_icon_bg">#22262B<\/color>/);
  assert.match(repo('android-app/app/src/main/AndroidManifest.xml'), /android:icon="@drawable\/app_icon"/);
  const push = repo('android-app/app/src/main/res/drawable/ic_push.xml');
  assert.ok(push.includes('android:fillType="evenOdd"') && push.includes('#FFFFFFFF') && !/fillColor="#(?!FFFFFFFF)/.test(push), '알림 작은 그림: 흰 한 색 원 + W 비움');
  assert.ok(existsSync(new URL('../scripts/app-icon/nojoplus-j10.svg', import.meta.url)), '옛 노동조합+ 아이콘(J10)은 나중 노조+ 앱을 위해 남김');
});
test('manifest 이름은 복둥닷컴이고 아이콘 주소에 새 판 번호가 붙는다', () => {
  const m = JSON.parse(icon('windows-manifest.json').toString('utf8'));
  assert.equal(m.name, '복둥닷컴'); assert.equal(m.short_name, '복둥닷컴');
  for (const i of m.icons) assert.ok(i.src.includes('?v=20261229-bokdoong'), i.src);
});
