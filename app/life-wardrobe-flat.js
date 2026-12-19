// 생활 › 옷장의 펼친 코디(요청 4756번, 설계 docs/design/wardrobe-outfit.md 2절): 옷 그림을 가지런히 펼쳐 그리는 한 곳(오늘 코디 세 벌·내 코디 작은 그림·코디 한 벌이 같이 쓴다).
// 자리 계산은 wardrobe-outfit-model.mjs flatPlaces. 그림은 시트 그림(투명 PNG)·Claude 그림(SVG)·없으면 종류·색 아이콘. 앱은 그림을 만들거나 고치지 않는다.
// 그림마다 여백이 달라, 받은 뒤 투명하지 않은 자리를 재어(기기 안 계산, 저장 없음) 크기를 맞춘다. 다 잰 뒤 한 번에 보이고, 옷을 바꾸면 새 그림이 올 때까지 앞 모양을 남긴다(깜박임 없음).
import {drawingOf, drawingSrc, shapeOf, SHAPE_PATHS} from './note-wardrobe-model.mjs';
import {sheetFile} from './wardrobe-sheet-model.mjs';
import {FLAT, flatPlaces, iconBox, opaqueBox, shownSlots} from './wardrobe-outfit-model.mjs';
import {diaryPhotoUrl, forgetDiaryPhoto} from './diary-data.js';
import {esc} from './list-edit.mjs';

const GRID = 96, SVG_NS = 'xmlns="http://www.w3.org/2000/svg"';
function iconSvg(shape, css) {
  const path = `<path vector-effect="non-scaling-stroke" d="${SHAPE_PATHS[shape]}"/>`;
  return `<svg class="lo-ico" ${SVG_NS} viewBox="0 0 ${shape === 'shoes' ? 48 : 24} 24" preserveAspectRatio="none" aria-hidden="true" focusable="false"${css ? ` style="--nw-fill:${esc(css)}"` : ''}>${shape === 'shoes' ? `<g transform="translate(24 0) scale(-1 1)">${path}</g><g transform="translate(24 0)">${path}</g>` : path}</svg>`;
}

// {rt, about(옷 노트) → {kind, css(아이콘 색)}}
export function createFlats({rt, about}) {
  const ready = new Map(), loading = new Map(), made = new Map(); // 그림 열쇠 → {url, box, alpha} / 아직 오고 있는 그림 / 자리 → {sig, el}(한 자리는 늘 같은 요소)
  const keyOf = note => { const file = sheetFile(note, 'pic'), svg = file ? null : drawingOf(note); return file ? `${note.id}:${file}` : svg ? `${note.id}:svg:${note.updated_at}` : ''; };
  async function load(note, key, tries = 2) {
    const file = sheetFile(note, 'pic'), url = file ? await diaryPhotoUrl(note.id, file, 'small', {rt, via: 'pic'}) : drawingSrc(drawingOf(note));
    const img = new Image(); img.src = url;
    try { await img.decode(); } catch (error) { if (!file || tries < 2) throw error; await forgetDiaryPhoto(note.id, file, 'small', url); return load(note, key, tries - 1); }
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = GRID;
    const ctx = canvas.getContext('2d', {willReadFrequently: true}); ctx.drawImage(img, 0, 0, GRID, GRID);
    const data = ctx.getImageData(0, 0, GRID, GRID).data, alpha = new Uint8Array(GRID * GRID); for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
    return {url, alpha, box: opaqueBox(alpha, GRID, img.naturalWidth / img.naturalHeight || 1)};
  }
  // 그림을 재어 둔다. 못 받으면 null(아이콘으로 보임) — 화면을 다시 그릴 때 또 받아 본다.
  function picture(note) {
    const key = keyOf(note); if (!key || ready.has(key)) return Promise.resolve(ready.get(key) || null);
    if (!loading.has(key)) loading.set(key, load(note, key).then(got => { if (loading.has(key)) ready.set(key, got); return got; }, () => null).finally(() => loading.delete(key)));
    return loading.get(key);
  }
  function fill(el, list) {
    const items = list.map(({slot, note}) => { const a = about(note), pic = ready.get(keyOf(note)) || null, shape = shapeOf(a.kind); return {id: note.id, slot, a, pic, shape, box: pic ? pic.box : iconBox(shape)}; }), by = new Map(items.map(x => [x.id, x]));
    el.replaceChildren(...flatPlaces(items).map(at => {
      const {pic, shape, a, box} = by.get(at.id), g = document.createElement('div'); g.className = 'lo-g'; g.dataset.loG = at.id;
      g.style.cssText = ['left', 'top', 'width', 'height'].map(k => `${k}:${at[k] / FLAT * 100}%`).join(';');
      if (pic) { const img = document.createElement('img'); img.alt = ''; img.decoding = 'sync'; img.draggable = false; img.src = pic.url; g.append(img); } else g.innerHTML = iconSvg(shape, a.css);
      g.loBox = box; g.loAlpha = pic?.alpha || null; return g;
    }));
    el.dataset.state = 'ready';
  }
  // rows(코디 줄) → 그림 요소. place = 이 그림이 놓일 자리 이름. noteOf = 옷 노트 찾기(없거나 잠겼으면 null).
  function flat(place, rows, noteOf, label) {
    const shown = shownSlots(rows.filter(r => noteOf(r.note_id))), list = Object.entries(shown).flatMap(([slot, ids]) => ids.map(id => ({slot, note: noteOf(id)})));
    const sig = JSON.stringify(list.map(({slot, note}) => [slot, note.id, keyOf(note), about(note)]));
    let now = made.get(place);
    if (!now) { const el = document.createElement('div'); el.className = 'lo-flat'; el.setAttribute('role', 'img'); now = {sig: null, el}; made.set(place, now); }
    const {el} = now; el.setAttribute('aria-label', label);
    if (now.sig === sig) return el;
    now.sig = sig; const there = () => list.every(x => !keyOf(x.note) || ready.has(keyOf(x.note)));
    if (there()) fill(el, list);
    else { el.dataset.state = 'loading'; void Promise.all(list.map(x => picture(x.note))).then(() => { if (made.get(place) !== now || now.sig !== sig) return; fill(el, list); if (!there()) now.sig = null; }); }
    return el;
  }
  // 누른 자리의 맨 위 옷(투명한 곳은 지나침). 없으면 null.
  function hit(el, x, y) {
    for (const g of [...el.querySelectorAll('.lo-g')].reverse()) {
      const r = g.getBoundingClientRect(), u = (x - r.left) / r.width, v = (y - r.top) / r.height, b = g.loBox;
      if (u < b.x || v < b.y || u > b.x + b.w || v > b.y + b.h) continue;
      if (!g.loAlpha || g.loAlpha[Math.min(GRID - 1, Math.floor(v * GRID)) * GRID + Math.min(GRID - 1, Math.floor(u * GRID))] > 24) return g.dataset.loG;
    }
    return null;
  }
  return {flat, hit, reset: () => { ready.clear(); loading.clear(); made.clear(); }};
}
