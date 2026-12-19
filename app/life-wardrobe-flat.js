// 생활 › 옷장의 코디 그림(요청 4756번, 설계 docs/design/wardrobe-worn.md·wardrobe-outfit.md 2절): 입은 모습과 펼친 코디를 그리는 한 곳(오늘 코디 세 벌·내 코디 작은 그림·코디 한 벌이 같이 쓴다).
// - 입은 모습: 기준 몸 위에 입은 그림을 그대로 겹친다. 모든 옷에 입은 그림이 있고 몸과 맞을 때만, 아니면 펼친 코디. 판정은 wardrobe-worn-model.mjs.
// - 펼친 코디: 자리 계산은 wardrobe-outfit-model.mjs flatPlaces. 그림은 시트 그림(투명 PNG)·Claude 그림(SVG)·없으면 종류·색 아이콘. 앱은 그림을 만들거나 고치지 않는다.
// 그림마다 여백이 달라, 받은 뒤 투명하지 않은 자리를 재어(기기 안 계산, 저장 없음) 크기를 맞춘다. 다 잰 뒤 한 번에 보이고, 옷을 바꾸면 새 그림이 올 때까지 앞 모양을 남긴다(깜박임 없음).
import {drawingOf, drawingSrc, shapeOf, SHAPE_PATHS} from './note-wardrobe-model.mjs';
import {sheetFile} from './wardrobe-sheet-model.mjs';
import {FLAT, flatPlaces, iconBox, opaqueBox, shownSlots} from './wardrobe-outfit-model.mjs';
import {WORN, bodyFits, canWear, wornBox, wornFits, wornOrder, wornView} from './wardrobe-worn-model.mjs';
import {diaryPhotoUrl, forgetDiaryPhoto} from './diary-data.js';
import {esc} from './list-edit.mjs';

const GRID = 96, COLS = 200, ROWS = 300, SVG_NS = 'xmlns="http://www.w3.org/2000/svg"';
function iconSvg(shape, css) {
  const path = `<path vector-effect="non-scaling-stroke" d="${SHAPE_PATHS[shape]}"/>`;
  return `<svg class="lo-ico" ${SVG_NS} viewBox="0 0 ${shape === 'shoes' ? 48 : 24} 24" preserveAspectRatio="none" aria-hidden="true" focusable="false"${css ? ` style="--nw-fill:${esc(css)}"` : ''}>${shape === 'shoes' ? `<g transform="translate(24 0) scale(-1 1)">${path}</g><g transform="translate(24 0)">${path}</g>` : path}</svg>`;
}

// {rt, about(옷 노트) → {kind, css(아이콘 색)}, shown(자리) = 늦게 온 그림을 다 그렸을 때}
export function createFlats({rt, about, shown = () => {}}) {
  const ready = new Map(), loading = new Map(), made = new Map(); // 그림 열쇠 → 잰 그림 / 아직 오고 있는 그림 / 자리 → {sig, el, both}(한 자리는 늘 같은 요소)
  const keyOf = note => { const file = sheetFile(note, 'pic'), svg = file ? null : drawingOf(note); return file ? `${note.id}:${file}` : svg ? `${note.id}:svg:${note.updated_at}` : ''; };
  const wearKey = note => `${note.id}:${sheetFile(note, 'wear')}`, bodyKey = note => `body:${sheetFile(note, 'body')}`;
  // 그림 한 장을 받아 cols × rows칸 알파로 잰다. file = 드라이브 그림, 없으면 Claude 그림(SVG).
  async function measure(note, file, via, cols, rows, tries = 2) {
    const url = file ? await diaryPhotoUrl(note.id, file, 'small', {rt, via}) : drawingSrc(drawingOf(note));
    const img = new Image(); img.src = url;
    try { await img.decode(); } catch (error) { if (!file || tries < 2) throw error; await forgetDiaryPhoto(note.id, file, 'small', url); return measure(note, file, via, cols, rows, tries - 1); }
    const canvas = document.createElement('canvas'); canvas.width = cols; canvas.height = rows;
    const ctx = canvas.getContext('2d', {willReadFrequently: true}); ctx.drawImage(img, 0, 0, cols, rows);
    const data = ctx.getImageData(0, 0, cols, rows).data, alpha = new Uint8Array(cols * rows); for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
    return {url, alpha, cols, rows, ratio: img.naturalWidth / img.naturalHeight || 1};
  }
  // 그림을 재어 둔다. 못 받으면 null — 화면을 다시 그릴 때 또 받아 본다.
  function once(key, job) {
    if (!key || ready.has(key)) return Promise.resolve(ready.get(key) || null);
    if (!loading.has(key)) loading.set(key, job().then(got => { if (loading.has(key)) ready.set(key, got); return got; }, () => null).finally(() => loading.delete(key)));
    return loading.get(key);
  }
  const picture = note => once(keyOf(note), async () => { const got = await measure(note, sheetFile(note, 'pic'), 'pic', GRID, GRID); return {...got, box: opaqueBox(got.alpha, GRID, got.ratio)}; });
  const worn = (key, note, via) => once(key, async () => { const got = await measure(note, sheetFile(note, via), via, COLS, ROWS); return {...got, box: wornBox(got.alpha, COLS, ROWS)}; });
  const wornAll = list => Promise.all([worn(bodyKey(list[0].note), list[0].note, 'body'), ...list.map(x => worn(wearKey(x.note), x.note, 'wear'))]);
  // 이 코디를 입은 모습으로 그릴 수 있나. null = 아직 그림을 다 재지 못함.
  function verdict(list) {
    if (!canWear(list.map(({slot, note}) => ({slot, wear: !!sheetFile(note, 'wear') && !!sheetFile(note, 'body')})))) return false;
    const body = ready.get(bodyKey(list[0].note)), pics = list.map(x => ready.get(wearKey(x.note)));
    if ((body && !bodyFits(body)) || (body && list.some((x, i) => pics[i] && !wornFits(x.slot, pics[i], body)))) return false;
    return body && pics.every(Boolean) ? true : null;
  }
  const picImg = pic => { const img = document.createElement('img'); img.alt = ''; img.decoding = 'sync'; img.draggable = false; img.src = pic.url; return img; };
  const piece = (at, pic, box, id) => {
    const g = document.createElement('div'); g.className = id ? 'lo-g' : 'lo-g-body'; if (id) g.dataset.loG = id;
    g.style.cssText = ['left', 'top', 'width', 'height'].map(k => `${k}:${at[k] * 100}%`).join(';'); g.loBox = box; g.loPic = pic; if (pic) g.append(picImg(pic)); return g;
  };
  const frame = (el, look, pieces, style = '') => { const box = document.createElement('div'); box.className = look === 'worn' ? 'lo-on' : 'lo-laid'; box.style.cssText = style; box.append(...pieces); el.replaceChildren(box); el.dataset.look = look; el.dataset.state = 'ready'; };
  function fillWorn(el, list) {
    const body = ready.get(bodyKey(list[0].note)), rows = wornOrder(list).map(x => ({id: x.note.id, pic: ready.get(wearKey(x.note))})), v = wornView(body.box, rows.map(x => x.pic.box));
    const at = {left: -v.x / v.w, top: -v.y / v.h, width: WORN.w / v.w, height: WORN.h / v.h}, part = b => ({x: b.x0 / WORN.w, y: b.y0 / WORN.h, w: (b.x1 - b.x0) / WORN.w, h: (b.y1 - b.y0) / WORN.h});
    frame(el, 'worn', [piece(at, body, part(body.box), ''), ...rows.map(x => piece(at, x.pic, part(x.pic.box), x.id))], `aspect-ratio:${v.w}/${v.h}`);
  }
  function fillFlat(el, list) {
    const items = list.map(({slot, note}) => { const a = about(note), pic = ready.get(keyOf(note)) || null, shape = shapeOf(a.kind); return {id: note.id, slot, a, pic, shape, box: pic ? pic.box : iconBox(shape)}; }), by = new Map(items.map(x => [x.id, x]));
    frame(el, 'flat', flatPlaces(items).map(at => {
      const {pic, shape, a, box} = by.get(at.id), g = piece({left: at.left / FLAT, top: at.top / FLAT, width: at.width / FLAT, height: at.height / FLAT}, pic, box, at.id); if (!pic) g.innerHTML = iconSvg(shape, a.css); return g;
    }));
  }
  // rows(코디 줄) → 그림 요소. place = 이 그림이 놓일 자리 이름. noteOf = 옷 노트 찾기(없거나 잠겼으면 null). on = [입은 모습]을 켰나.
  function flat(place, rows, noteOf, label, on = true) {
    const slots = shownSlots(rows.filter(r => noteOf(r.note_id))), list = Object.entries(slots).flatMap(([slot, ids]) => ids.map(id => ({slot, note: noteOf(id)})));
    const sig = JSON.stringify([on, list.map(({slot, note}) => [slot, note.id, keyOf(note), wearKey(note), bodyKey(note), about(note)])]);
    let now = made.get(place);
    if (!now) { const el = document.createElement('div'); el.className = 'lo-flat'; el.setAttribute('role', 'img'); now = {sig: null, el, both: false}; made.set(place, now); }
    const {el} = now; el.setAttribute('aria-label', label);
    if (now.sig === sig) return el;
    now.sig = sig; const mine = () => made.get(place) === now && now.sig === sig, laid = () => list.every(x => !keyOf(x.note) || ready.has(keyOf(x.note)));
    // 입은 그림과 옷 그림 가운데 실제로 그릴 것만 다 온 뒤 한 번에 그린다.
    const put = () => { const ok = verdict(list); now.both = ok === true; if (on && ok) fillWorn(el, list); else { fillFlat(el, list); if (!laid() || (on && ok === null)) now.sig = null; } };
    const first = verdict(list);
    if (on && first ? true : (!on || first === false) && laid()) put();
    else {
      el.dataset.state = 'loading';
      void (async () => { if (on && first !== false) await wornAll(list); if (!on || verdict(list) !== true) await Promise.all(list.map(x => picture(x.note))); if (mine()) { put(); shown(place); } })();
    }
    // 펼친 코디로 보는 중이면 [입은 모습]을 누를 수 있는지 뒤에서 재어 둔다(작은 그림 카드는 단추가 없어 받지 않음).
    if (!on && first === null && !place.startsWith('card:')) void wornAll(list).then(() => { if (!mine()) return; now.both = verdict(list) === true; shown(place); });
    return el;
  }
  // 누른 자리의 맨 위 옷 {id, at(그 옷이 보이는 자리, 화면 기준)}. 입은 모습은 투명한 곳을 지나치고, 펼친 코디는 옷끼리 겹치지 않아 옷 자리 안이면 된다. 없으면 null.
  function hit(el, x, y) {
    for (const g of [...el.querySelectorAll('.lo-g')].reverse()) {
      const r = g.getBoundingClientRect(), u = (x - r.left) / r.width, v = (y - r.top) / r.height, b = g.loBox, p = g.loPic;
      if (u < b.x || v < b.y || u > b.x + b.w || v > b.y + b.h) continue;
      if (el.dataset.look === 'worn' && p && p.alpha[Math.min(p.rows - 1, Math.floor(v * p.rows)) * p.cols + Math.min(p.cols - 1, Math.floor(u * p.cols))] <= 24) continue;
      return {id: g.dataset.loG, at: {left: r.left + b.x * r.width, right: r.left + (b.x + b.w) * r.width, top: r.top + b.y * r.height, bottom: r.top + (b.y + b.h) * r.height}};
    }
    return null;
  }
  return {flat, hit, both: place => made.get(place)?.both === true, reset: () => { ready.clear(); loading.clear(); made.clear(); }};
}
