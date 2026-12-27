// 기본 소품의 그림(설계 docs/design/wardrobe-worn.md 3-4절) — 볼캡·비니·둥근 안경·네모 안경·목도리를 앱이 코드로 그려 색만 입힌다. AI·바깥 그림·상표 없음, 저장하지 않는다.
// - 입은 그림: 기준 몸의 알파에서 머리(wardrobe-worn-clip.mjs headMarks)와 목(wardrobe-plain-art.mjs bodyMarks)을 재어 그 자리에 그린다(1000 × 1500, 다른 입은 그림과 같은 자리).
// - 펼친 그림: 보통 몸의 값으로 그린 같은 그림을 정사각형으로 잘라 쓴다.
// - 사용자가 그림 폴더에 넣은 그림(PLAIN-C01-w.png 등)이 있으면 그것을 쓴다(life-wardrobe-flat.js).
import {WORN} from './wardrobe-worn-model.mjs';
import {headMarks} from './wardrobe-worn-clip.mjs';
import {bodyMarks, flatTee, shades} from './wardrobe-plain-art.mjs';

const n1 = v => Math.round(v * 10) / 10, INK = '#1c1917', LINE = 2.8;
// 길: 글 속 {x,y}를 점으로 바꾼다. at(x, y) = 그림의 단위 → 1000 × 1500 칸.
const pathBy = at => (parts, ...points) => parts.reduce((d, part, i) => d + part + (i < points.length ? at(...points[i]).map(n1).join(' ') : ''), '');
const stroke = (d, w, color, a = 1, extra = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n1(w)}" stroke-opacity="${n1(a * 100) / 100}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
const fill = (d, color, a = 1) => `<path d="${d}" fill="${color}"${a < 1 ? ` fill-opacity="${n1(a * 100) / 100}"` : ''}/>`;
// 천 한 조각: 바탕색 + 안에만 그리는 것(그늘·주름) + 윤곽선.
let clips = 0;
const cloth = (d, css, inside = '') => { const id = `k${++clips}`; return `<clipPath id="${id}"><path d="${d}"/></clipPath>${fill(d, css)}<g clip-path="url(#${id})">${inside}</g>${stroke(d, LINE, INK, .88)}`; };

// ---------- 모자 ----------
// 머리통을 덮는 둥근 지붕: 아래 줄 low까지의 머리카락을 모두 감싸는 가장 둥근 모양. at(t, 쪽) = 옆선의 점(t 0 꼭대기 ~ 1 아래).
function domeOf(m, low, lift, room) {
  let a = 0; for (let y = m.top; y <= low; y += 4) a = Math.max(a, m.half(y)); a = Math.max(40, a) + room;
  const top = m.top - lift, h = low - top; let n = 2; for (; n < 3.6; n += .1) { let ok = true; for (let y = m.top; ok && y <= low; y += 4) ok = m.half(y) + room * .6 <= a * (1 - Math.min(1, (low - y) / h) ** n) ** (1 / n) + .5; if (ok) break; }
  const side = Array.from({length: 13}, (_, i) => { const r = i / 12 * Math.PI / 2; return [a * Math.sin(r) ** (2 / n), low - h * Math.cos(r) ** (2 / n)]; }); // 꼭대기 → 오른쪽 아래
  return {a, top, h, line: [...side.slice(1).reverse().map(([x, y]) => [m.mid - x, y]), ...side.map(([x, y]) => [m.mid + x, y])]};
}
const through = points => points.map((p, i) => { if (!i) return `M${p.map(n1).join(' ')}`; const [p0, p1, p2, p3] = [points[i - 2] || points[i - 1], points[i - 1], p, points[i + 1] || p]; return `C${n1(p1[0] + (p2[0] - p0[0]) / 6)} ${n1(p1[1] + (p2[1] - p0[1]) / 6)} ${n1(p2[0] - (p3[0] - p1[0]) / 6)} ${n1(p2[1] - (p3[1] - p1[1]) / 6)} ${n1(p2[0])} ${n1(p2[1])}`; }).join('');
function cap(m, css, flat) {
  const c = shades(css), tall = m.jaw - m.top, low = m.top + tall * .37, d = domeOf(m, low, tall * .06, 3), {a} = d, p = pathBy((x, y) => [m.mid + x * a, low + y * tall]);
  const dome = `${through(d.line)}${p`C${[.99, .05]} ${[.95, .09]} ${[.88, .1]}Q${[0, .02]} ${[-.88, .1]}C${[-.95, .09]} ${[-.99, .05]} ${[-1, 0]}`}Z`, seam = x => stroke(p`M${[x * .1, -.43]}Q${[x * 1.02, -.3]} ${[x, .08]}`, 1.8, '#000', c.seam * 1.3);
  // 챙: 이마 위에서 앞으로 나와 아래로 둥글게 휜다. 눈썹까지만 내려온다.
  const brim = p`M${[-.97, .135]}C${[-.8, -.01]} ${[-.4, -.085]} ${[0, -.085]}C${[.4, -.085]} ${[.8, -.01]} ${[.97, .135]}C${[1, .165]} ${[.95, .175]} ${[.9, .165]}Q${[.45, .1]} ${[0, .1]}Q${[-.45, .1]} ${[-.9, .165]}C${[-.95, .175]} ${[-1, .165]} ${[-.97, .135]}Z`;
  return (flat ? '' : fill(p`M${[-.78, .12]}Q${[0, .06]} ${[.78, .12]}L${[.74, .19]}Q${[0, .13]} ${[-.74, .19]}Z`, '#000', .15))
    + cloth(dome, css, fill(p`M${[-1.1, .1]}L${[-1.1, -.4]}L${[-.8, -.4]}Q${[-.92, -.12]} ${[-.74, .1]}Z`, '#000', c.side * .5) + fill(p`M${[.62, .1]}Q${[.86, -.18]} ${[.5, -.5]}L${[1.1, -.5]}L${[1.1, .1]}Z`, '#000', c.side)
      + seam(-.5) + seam(.5) + stroke(p`M${[0, -.45]}L${[0, .05]}`, 1.8, '#000', c.seam) + stroke(p`M${[-.3, -.33]}Q${[-.42, -.22]} ${[-.42, -.1]}`, 5, '#fff', c.light * .55))
    + `<ellipse cx="${n1(m.mid)}" cy="${n1(d.top + 1)}" rx="${n1(a * .09)}" ry="${n1(tall * .018)}" fill="${css}" stroke="${INK}" stroke-width="2" stroke-opacity=".88"/>`
    + [-.28, .28].map(x => `<circle cx="${n1(m.mid + x * a)}" cy="${n1(low - tall * .23)}" r="2.4" fill="#000" fill-opacity="${n1(Math.min(.6, c.seam * 1.6) * 100) / 100}"/>`).join('')
    + cloth(brim, css, fill(p`M${[-1, .25]}L${[-1, .13]}Q${[0, .03]} ${[1, .13]}L${[1, .25]}Z`, '#000', c.side * .7) + [.018, .048, .078].map(y => stroke(p`M${[-.93, y + .125]}C${[-.7, y + .02]} ${[-.35, y - .075]} ${[0, y - .075]}C${[.35, y - .075]} ${[.7, y + .02]} ${[.93, y + .125]}`, 1.3, '#000', c.seam * .7)).join('') + stroke(p`M${[-.5, -.012]}Q${[-.25, -.048]} ${[.06, -.05]}`, 4, '#fff', c.light * .5));
}
function beanie(m, css) {
  const c = shades(css), tall = m.jaw - m.top, low = m.top + tall * .43, d = domeOf(m, low, tall * .1, 6), {a} = d, p = pathBy((x, y) => [m.mid + x * a, low + y * tall]);
  const dome = `${through(d.line)}${p`Q${[0, .06]} ${[-1, 0]}`}Z`, cuff = p`M${[-1, -.2]}Q${[0, -.13]} ${[1, -.2]}C${[1.08, -.13]} ${[1.07, -.05]} ${[1, .015]}Q${[0, .075]} ${[-1, .015]}C${[-1.07, -.05]} ${[-1.08, -.13]} ${[-1, -.2]}Z`;
  const ribs = [-.86, -.66, -.44, -.22, 0, .22, .44, .66, .86], rib = (d, w = 2) => stroke(d, w, '#000', c.fold * .8);
  return cloth(dome, css, fill(p`M${[.55, .1]}Q${[.95, -.25]} ${[.35, -.62]}L${[1.2, -.62]}L${[1.2, .1]}Z`, '#000', c.side) + ribs.map(x => rib(p`M${[x * .22, -.5]}Q${[x * 1.05, -.4]} ${[x, -.1]}`)).join('') + stroke(p`M${[-.34, -.4]}Q${[-.56, -.32]} ${[-.56, -.22]}`, 5, '#fff', c.light * .5))
    + cloth(cuff, css, fill(p`M${[-1.1, -.2]}Q${[0, -.13]} ${[1.1, -.2]}L${[1.1, -.165]}Q${[0, -.095]} ${[-1.1, -.165]}Z`, '#fff', c.light * .35) + [-.92, -.79, -.66, -.52, -.38, -.23, -.08, .08, .23, .38, .52, .66, .79, .92].map(x => rib(p`M${[x, -.17]}L${[x, .07]}`, 2.4)).join('') + fill(p`M${[.7, -.25]}L${[1.2, -.25]}L${[1.2, .1]}L${[.62, .1]}Z`, '#000', c.side));
}

// ---------- 안경 ----------
// 얇은 테와 거의 투명한 알(눈이 보인다). 다리는 귀 쪽으로 조금만.
function glasses(m, css, square) {
  const w = Math.max(48, Math.min(m.half(m.eye), (m.jaw - m.top) * .43)), cy = m.eye + w * .03, gap = w * .38, r = w * .295, rx = square ? w * .32 : r, ry = square ? w * .235 : r, corner = square ? w * .1 : r, frame = Math.max(2.4, w * .037);
  const lens = k => { const x = m.mid + k * gap, box = `x="${n1(x - rx)}" y="${n1(cy - ry)}" width="${n1(rx * 2)}" height="${n1(ry * 2)}" rx="${n1(corner)}"`; return `<rect ${box} fill="#eaf4fb" fill-opacity=".12"/>${stroke(`M${n1(x + rx * .42)} ${n1(cy - ry * .62)}L${n1(x + rx * .68)} ${n1(cy - ry * .2)}`, w * .035, '#fff', .75)}<rect ${box} fill="none" stroke="${css}" stroke-width="${n1(frame)}"/>`; };
  const p = pathBy((x, y) => [m.mid + x, cy + y]), arm = k => stroke(p`M${[k * (gap + rx + frame * .2), -ry * .32]}L${[k * w * .86, -ry * .5]}`, frame * .95, css);
  return arm(-1) + arm(1) + lens(-1) + lens(1) + stroke(p`M${[-(gap - rx), -ry * .18]}Q${[0, -ry * .52]} ${[gap - rx, -ry * .18]}`, frame, css);
}

// ---------- 목도리 ----------
// 목을 한 바퀴 감은 두 겹과 앞으로 내려온 한 자락. 위 끝은 턱 바로 아래, 옆은 겉옷 깃을 덮는 폭.
function muffler(m, neck, css) {
  const c = shades(css), u = Math.max(.75, Math.min(1.35, (neck.r - neck.l) / 90)), mid = (neck.l + neck.r) / 2, y0 = m.jaw + (m.jaw - m.top) * .17, p = pathBy((x, y) => [mid + x * u, y0 + y * u]);
  const tail = p`M${[2, 60]}C${[6, 130]} ${[8, 200]} ${[4, 292]}L${[70, 288]}C${[76, 200]} ${[72, 130]} ${[62, 52]}Z`, fringe = Array.from({length: 9}, (_, i) => p`M${[8 + i * 7.3, 290 - i * .4]}q`.slice(0, -1) + `l${n1((i % 2 ? 1.5 : -1) * u)} ${n1(20 * u)}`);
  const fold = (d, w = 7, k = 1) => stroke(d, w * u, '#000', c.fold * .75 * k), glow = (d, w = 5) => stroke(d, w * u, '#fff', c.light * .5);
  const back = p`M${[-88, 16]}C${[-90, -14]} ${[-62, -30]} ${[-42, -22]}Q${[0, 26]} ${[42, -22]}C${[62, -30]} ${[90, -14]} ${[88, 16]}Q${[60, 62]} ${[0, 60]}Q${[-60, 62]} ${[-88, 16]}Z`;
  const front = p`M${[-91, 12]}C${[-60, 40]} ${[10, 50]} ${[86, 6]}C${[100, 26]} ${[92, 58]} ${[66, 76]}C${[30, 100]} ${[-34, 98]} ${[-68, 72]}C${[-92, 54]} ${[-98, 32]} ${[-91, 12]}Z`;
  return fringe.map(d => stroke(d, 4.4 * u, INK, .88) + stroke(d, 2.4 * u, css)).join('')
    + cloth(tail, css, fill(p`M${[0, 56]}L${[80, 50]}L${[80, 104]}Q${[40, 112]} ${[0, 104]}Z`, '#000', c.side) + fold(p`M${[24, 96]}Q${[30, 180]} ${[24, 284]}`, 6) + fold(p`M${[52, 90]}Q${[56, 170]} ${[52, 250]}`, 5, .7) + glow(p`M${[14, 120]}Q${[18, 190]} ${[14, 262]}`))
    + cloth(back, css, fill(p`M${[-44, -26]}Q${[0, 34]} ${[44, -26]}L${[52, -16]}Q${[0, 50]} ${[-52, -16]}Z`, '#000', c.side * 1.1) + fold(p`M${[-78, 0]}Q${[-40, 32]} ${[4, 34]}`) + fold(p`M${[76, -4]}Q${[52, 22]} ${[20, 28]}`))
    + cloth(front, css, fill(p`M${[-100, 60]}Q${[0, 112]} ${[100, 50]}L${[100, 110]}L${[-100, 110]}Z`, '#000', c.side) + fold(p`M${[-84, 34]}Q${[-20, 74]} ${[58, 44]}`) + fold(p`M${[-58, 66]}Q${[-10, 84]} ${[34, 72]}`, 6, .8) + glow(p`M${[-66, 34]}Q${[-14, 58]} ${[44, 38]}`));
}

const svg = (inside, box, width, height) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${box}">${inside}</svg>`;
function drawn(plain, m, neck, flat = false) { clips = 0; return plain.prop === 'cap' ? cap(m, plain.css, flat) : plain.prop === 'beanie' ? beanie(m, plain.css) : plain.prop === 'muffler' ? muffler(m, neck, plain.css) : glasses(m, plain.css, plain.prop === 'square'); }
export function wornProp(plain, alpha, cols, rows) { return svg(drawn(plain, headMarks(alpha, cols, rows), bodyMarks(alpha, cols, rows).neck), `0 0 ${WORN.w} ${WORN.h}`, WORN.w, WORN.h); }
// 펼친 그림의 정사각형 칸(보통 몸의 값에서).
const CROPS = {cap: '395 40 210 210', beanie: '390 35 220 220', round: '420 140 160 160', square: '420 140 160 160', muffler: '320 275 370 370'}, NONE = new Uint8Array(200 * 300);
const flatProp = plain => svg(drawn(plain, headMarks(NONE, 200, 300), {y: 320, l: 455, r: 545}, true), CROPS[plain.prop], 480, 480);
// 등록하지 않은 옷(기본 무지티·기본 소품)의 펼친 그림.
export const flatBasic = plain => (plain.prop ? flatProp(plain) : flatTee(plain.sleeve, plain.css));
