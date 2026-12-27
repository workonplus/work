// 생활 › 옷장의 코디 그림(요청 4756번, 설계 docs/design/wardrobe-worn.md·wardrobe-outfit.md 2절): 입은 모습과 펼친 코디를 그리는 한 곳(오늘 코디 세 벌·내 코디 작은 그림·코디 한 벌이 같이 쓴다).
// - 입은 모습: 기준 몸 위에 입은 그림을 그대로 겹친다. 모든 옷에 입은 그림이 있고 몸과 맞을 때만, 아니면 펼친 코디. 윗옷이 기본 무지티뿐인 코디(bare)는 그릴 수 있는 옷만 입은 모습으로 그린다(하의가 없거나, 입은 그림이 없는 바지·신발은 빼고). 판정은 wardrobe-worn-model.mjs, 겉옷 밖으로 나온 안의 옷을 자르고 셔츠를 넣어 입는 것은 life-wardrobe-worn.js(요청 4862번).
// - 펼친 코디: 자리 계산은 wardrobe-lay-model.mjs(무작위로 살짝 겹침, 사람이 옮긴 자리). 그림은 시트 그림(투명 PNG)·Claude 그림(SVG)·없으면 종류·색 아이콘. 앱은 그림을 만들거나 고치지 않는다.
// - 기본 무지티(note.plain, wardrobe-plain-model.mjs)는 노트가 아니다: 사용자가 그림 폴더에 넣은 그 색·소매의 그림(plainPic)을 쓰고, 없거나 몸과 안 맞거나 못 받으면 앱이 그린 그림(wardrobe-plain-art.mjs — 펼친 그림은 하나, 입은 그림은 그 코디의 기준 몸에 맞춰)을 쓴다. 입은 그림과 펼친 그림은 따로 정한다. 그 뒤로는 다른 옷과 같은 길.
// - 기본 소품(note.plain.prop, wardrobe-prop-model.mjs — 볼캡·비니·안경·목도리)도 같은 길이다. 그림만 wardrobe-prop-art.mjs가 그리고, 목선 맞추기와 '윗옷이 무지티뿐' 판정에는 들지 않는다.
// 그림마다 여백이 달라, 받은 뒤 투명하지 않은 자리를 재어(기기 안 계산, 저장 없음) 크기를 맞춘다. 다 잰 뒤 한 번에 보이고, 옷을 바꾸면 새 그림이 올 때까지 앞 모양을 남긴다(깜박임 없음).
import {drawingOf, drawingSrc, shapeOf, SHAPE_PATHS} from './note-wardrobe-model.mjs';
import {sheetFile, sheetOf} from './wardrobe-sheet-model.mjs';
import {iconBox, opaqueBox, shownSlots} from './wardrobe-outfit-model.mjs';
import {LAY, isSmall, keepIn, layPlaces, shapeOfAlpha, turn} from './wardrobe-lay-model.mjs';
import {WORN, plyOf, wornBlock, wornBox, wornFault, wornOrder, wornView} from './wardrobe-worn-model.mjs';
import {tuckable} from './wardrobe-worn-clip.mjs';
import {createWornArt} from './life-wardrobe-worn.js';
import {neckRim, raiseNeck, wornTee} from './wardrobe-plain-art.mjs';
import {flatBasic, wornProp} from './wardrobe-prop-art.mjs';
import {diaryPhotoUrl, forgetDiaryPhoto, isLoosePhoto} from './diary-data.js';
import {whenNear} from './photo-queue.mjs';
import {esc} from './list-edit.mjs';

// 시트 그림 한 장의 이름표: '파일 id' 또는 '파일 id.내용 지문'. 파일이 바뀌거나 같은 파일의 내용이 바뀌면 달라진다(요청 4857번). 화면은 이것으로 새로 받을지 안다.
export const picTag = (note, which) => { const id = sheetFile(note, which); return (id && sheetOf(note)?.ver?.[which]) || ''; };
export const picMark = (note, which) => { const id = sheetFile(note, which), tag = picTag(note, which); return id ? id + (tag && `.${tag}`) : ''; };

const GRID = 96, COLS = 200, ROWS = 300, SVG_NS = 'xmlns="http://www.w3.org/2000/svg"';
function iconSvg(shape, css) {
  const path = `<path vector-effect="non-scaling-stroke" d="${SHAPE_PATHS[shape]}"/>`;
  return `<svg class="lo-ico" ${SVG_NS} viewBox="0 0 ${shape === 'shoes' ? 48 : 24} 24" preserveAspectRatio="none" aria-hidden="true" focusable="false"${css ? ` style="--nw-fill:${esc(css)}"` : ''}>${shape === 'shoes' ? `<g transform="translate(24 0) scale(-1 1)">${path}</g><g transform="translate(24 0)">${path}</g>` : path}</svg>`;
}

// {rt, bodied() = 옷장의 기준 몸이 적힌 옷(없으면 null), plainPic(무지티, 'on'|'flat') = 넣은 그림 {note, id, v}(없으면 null), about(옷 노트) → {kind, css(아이콘 색), neck(이름으로 아는 깃), part(겹의 갈래)}, shown(자리) = 늦게 온 그림을 다 그렸을 때}
export function createFlats({rt, about, bodied = () => null, plainPic = () => null, shown = () => {}}) {
  const art = createWornArt(), last = new Map(), fine = new Map(), ready = new Map(), loading = new Map(), made = new Map(); // 옷 id → 마지막으로 잰 옷 그림(새 그림을 못 받은 동안 보임) / 그림 열쇠 → 잰 그림 / 아직 오고 있는 그림 / 자리 → {sig, el, both, why}(한 자리는 늘 같은 요소)
  const teeMark = (note, which) => { const f = plainPic(note.plain, which); return f ? `${f.id}.${f.v}` : ''; };
  const keyOf = note => { if (note.plain) return `plain:${note.id}:${teeMark(note, 'flat')}`; const file = picMark(note, 'pic'), svg = file ? null : drawingOf(note); return file ? `${note.id}:${file}` : svg ? `${note.id}:svg:${note.updated_at}` : ''; };
  // 기본 무지티 바로 위에 입은 둥근 목 옷(긴팔·맨투맨·니트). 셔츠가 사이에 있으면 없음 — 무지티의 목선을 이 옷 안으로 맞춘다.
  const rimOf = list => { const over = wornOrder(list.map(x => ({note: x.note, slot: plyOf(x.slot, about(x.note).part)}))).find(x => !x.note.plain && ['long', 'shirt', 'sweat', 'knit'].includes(x.slot)); return over && over.slot !== 'shirt' && hasWear(over.note) ? over.note : null; };
  const TOP_SLOTS = ['outer', 'knit', 'shirt', 'tee'], isTee = note => !!note.plain && !note.plain.prop, bare = list => list.some(x => isTee(x.note)) && !list.some(x => !x.note.plain && TOP_SLOTS.includes(x.slot)); // 윗옷이 기본 무지티뿐인가
  // 몸은 코디의 등록한 옷에 적힌 것 하나를 같이 쓴다(기본 무지티에는 몸이 없다). 윗옷이 무지티뿐이면 옷장의 몸.
  const bodyKey = note => `body:${picMark(note, 'body') || null}`, bodyOf = list => (bare(list) && bodied()) || (list.find(x => !x.note.plain) || list[0]).note, wearKey = (note, list) => `${note.id}:${note.plain ? `${teeMark(note, 'on')}:${bodyKey(bodyOf(list))}:${isTee(note) && rimOf(list) ? wearKey(rimOf(list)) : ''}` : picMark(note, 'wear') || null}`, hasWear = note => !!note.plain || !!sheetFile(note, 'wear');
  // 그림 한 장을 받아 cols × rows칸 알파로 잰다. file = 드라이브 그림, 없으면 Claude 그림(SVG).
  async function measure(note, file, via, cols, rows, ver = file ? picTag(note, via) : '', tries = 2) {
    const url = file ? await diaryPhotoUrl(note.id, file, 'small', {rt, via, ver}) : drawingSrc(drawingOf(note));
    const img = new Image(); img.src = url;
    try { await img.decode(); } catch (error) { if (!file || tries < 2) throw error; await forgetDiaryPhoto(note.id, file, 'small', url, ver); return measure(note, file, via, cols, rows, ver, tries - 1); }
    return {url, img, loose: !!file && isLoosePhoto(note.id, file, 'small', ver), ...alphaOf(img, cols, rows), ratio: img.naturalWidth / img.naturalHeight || 1};
  }
  function alphaOf(img, cols, rows) {
    const canvas = document.createElement('canvas'); canvas.width = cols; canvas.height = rows;
    const ctx = canvas.getContext('2d', {willReadFrequently: true}); ctx.drawImage(img, 0, 0, cols, rows);
    const data = ctx.getImageData(0, 0, cols, rows).data, alpha = new Uint8Array(cols * rows); for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
    return {alpha, cols, rows};
  }
  // 앱이 그린 그림(SVG 글)을 한 번 칠해 둔 그림으로: 겹치기가 줄마다 다시 읽어도 빠르다. loose = 넣은 그림을 못 받아 대신 그린 것(다음 확인 때 다시 받는다).
  const canvasOf = img => { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d', {willReadFrequently: true}).drawImage(img, 0, 0); return c; };
  const fromCanvas = (c, cols, rows, loose) => ({url: c.toDataURL(), img: c, loose, ...alphaOf(c, cols, rows), ratio: c.width / c.height});
  async function painted(svg, cols, rows, loose = false) { const img = new Image(); img.src = drawingSrc(svg); await img.decode(); return fromCanvas(canvasOf(img), cols, rows, loose); }
  // 넣은 무지티 그림 한 장(목선을 안 올린 것, 여러 코디가 같이 쓴다). 못 받으면 null.
  const teePic = (note, which, cols, rows) => { const f = plainPic(note.plain, which); return f ? once(`tee:${which}:${f.id}.${f.v}`, () => measure({id: f.note}, f.id, which === 'on' ? 'plain-wear' : 'plain-pic', cols, rows, f.v)) : null; };
  // 받쳐 입은 그림의 목선을 바로 위 옷의 목선 안으로(wardrobe-plain-art.mjs raiseNeck). 올릴 것이 없으면 그림 그대로.
  function raised(pic, rim) {
    const c = canvasOf(pic.img), ctx = c.getContext('2d'), got = raiseNeck(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height, rim); if (!got) return pic;
    ctx.putImageData(new ImageData(got, c.width, c.height), 0, 0); return fromCanvas(c, pic.cols, pic.rows, pic.loose);
  }
  // 그림을 재어 둔다. 못 받으면 null — 화면을 다시 그릴 때 또 받아 본다.
  function once(key, job) {
    if (!key || ready.has(key)) return Promise.resolve(ready.get(key) || null);
    if (!loading.has(key)) loading.set(key, job().then(got => { if (loading.has(key)) ready.set(key, got); return got; }, () => null).finally(() => loading.delete(key)));
    return loading.get(key);
  }
  const picture = note => once(keyOf(note), async () => { const tee = note.plain && teePic(note, 'flat', GRID, GRID), got = note.plain ? await tee || await painted(flatBasic(note.plain), GRID, GRID, !!tee) : await measure(note, sheetFile(note, 'pic'), 'pic', GRID, GRID); const box = opaqueBox(got.alpha, GRID, got.ratio); const pic = {...got, box, shape: shapeOfAlpha(got.alpha, GRID, box)}; last.set(note.id, pic); return pic; });
  const worn = (key, note, via) => once(key, async () => { const got = await measure(note, sheetFile(note, via), via, COLS, ROWS); return {...got, box: wornBox(got.alpha, COLS, ROWS)}; });
  const wornPlain = (note, list) => once(wearKey(note, list), async () => { const at = bodyOf(list), body = await worn(bodyKey(at), at, 'body'), {prop, slot = 'tee'} = note.plain, over = prop ? null : rimOf(list), [top, tee] = await Promise.all([over && worn(wearKey(over), over, 'wear'), teePic(note, 'on', COLS, ROWS)]), rim = top ? neckRim(top.alpha, top.cols, top.rows) : null, boxed = pic => ({...pic, box: wornBox(pic.alpha, COLS, ROWS)});
    if (tee && !wornFault(slot, boxed(tee), body)) return boxed(rim === null ? tee : raised(tee, rim)); // 몸과 안 맞는 그림은 쓰지 않는다
    return boxed(await painted(prop ? wornProp(note.plain, body.alpha, body.cols, body.rows) : wornTee(note.plain.sleeve, note.plain.css, body.alpha, body.cols, body.rows, rim), COLS, ROWS, !tee && !!teeMark(note, 'on')));
  });
  const wornAll = list => Promise.all([worn(bodyKey(bodyOf(list)), bodyOf(list), 'body'), ...onBody(list).map(x => x.note.plain ? wornPlain(x.note, list) : worn(wearKey(x.note), x.note, 'wear'))]);
  // 입은 모습에 그릴 옷들: 보통은 모두. 윗옷이 무지티뿐이면 입은 그림이 없거나 (재어 보니) 몸과 안 맞는 옷은 뺀다. body = 잰 기준 몸.
  const onBody = (list, body = null) => { if (!bare(list)) return list; const misfit = x => { const pic = body && ready.get(wearKey(x.note)); return !!pic && !!wornFault(x.slot, pic, body); }; return list.filter(x => x.note.plain || (hasWear(x.note) && !misfit(x))); };
  // 이 코디를 입은 모습으로 그릴 수 있나: {ok, block(못 하는 까닭)}. ok가 null이면 아직 그림을 다 재지 못함.
  function verdict(list) {
    if (!list.length) return {ok: false, block: null};
    const at = bodyOf(list), alone = bare(list), body = ready.get(bodyKey(at)), rows = onBody(list, body).map(({slot, note}) => ({id: note.id, slot, wear: hasWear(note), body: !!sheetFile(alone || note.plain ? at : note, 'body'), pic: ready.get(wearKey(note, list))})), block = wornBlock(rows, body, alone);
    return {ok: block ? false : body && rows.every(x => x.pic) ? true : null, block};
  }
  // 이 자리의 [입은 모습]: 둘 다 볼 수 있나(both), 못 하면 까닭(why). tried = 그림을 다 받아 본 뒤인가(그래도 없으면 못 받은 것).
  const judge = (now, {ok, block}, tried) => { now.both = ok === true; now.why = block || (ok === null && tried ? {why: 'fail'} : null); };
  const picImg = pic => { const img = document.createElement('img'); img.alt = ''; img.decoding = 'sync'; img.draggable = false; img.src = pic.url; return img; };
  const piece = (at, pic, box, id, art = null) => {
    const g = document.createElement('div'); g.className = id ? 'lo-g' : 'lo-g-body'; if (id) g.dataset.loG = id;
    g.style.cssText = ['left', 'top', 'width', 'height'].map(k => `${k}:${at[k] * 100}%`).join(';'); g.loBox = box; g.loPic = pic; if (pic) g.append(art || picImg(pic)); return g;
  };
  const frame = (el, look, pieces, style = '') => { const box = document.createElement('div'); box.className = look === 'worn' ? 'lo-on' : 'lo-laid'; box.style.cssText = style; box.append(...pieces); el.replaceChildren(box); el.dataset.look = look; el.dataset.state = 'ready'; };
  // 셔츠를 넣어 입을 수 있는 코디면 그 셔츠 id(wardrobe-worn-clip.mjs). 셔츠인지는 자리(셔츠 줄)가 말한다.
  const shirtOf = list => tuckable(list.map(({slot, note}) => ({id: note.id, slot})));
  const wornRows = (list, body, picOf) => wornOrder(onBody(list, body).map(({slot, note}) => { const a = about(note); return {id: note.id, slot: plyOf(slot, a.part), neck: a.neck, pic: picOf(wearKey(note, list))}; }));
  const cutAhead = (list, lay, go) => { const picOf = key => ready.get(key), body = picOf(bodyKey(bodyOf(list))); return art.prepare(wornRows(list, body, picOf), body, lay.tuck ? shirtOf(list) : null, breathe, go); }; // 그리기 전에 자를 자리를 조각내어 재어 둔다
  function fillWorn(el, list, lay, picOf = key => ready.get(key)) {
    const body = picOf(bodyKey(bodyOf(list))), rows = wornRows(list, body, picOf), on = art.dress(rows, body, lay.tuck ? shirtOf(list) : null), v = wornView(body.box, on.rows.map(x => x.pic.box)); // 보일 자리는 줄인 뒤의 자리로
    const at = {left: -v.x / v.w, top: -v.y / v.h, width: WORN.w / v.w, height: WORN.h / v.h}, part = b => ({x: b.x0 / WORN.w, y: b.y0 / WORN.h, w: (b.x1 - b.x0) / WORN.w, h: (b.y1 - b.y0) / WORN.h});
    // 몸을 고친 조각(목 빈틈 메움 — 몸 바로 위·옷 아래, 바짓단 안쪽 — 신발 바로 아래, 얼굴·손 — 옷 위·모자와 소품 아래)은 누르지 않는 따로 칸(lo-g-lift).
    const lift = art => { const g = piece(at, body, part(body.box), '', art); g.className = 'lo-g-lift'; g.style.position = 'absolute'; g.style.pointerEvents = 'none'; return g; };
    const clothes = on.rows.map(x => piece(at, x.pic, part(x.pic.box), x.id, x.art)); if (on.front) clothes.splice(on.at, 0, lift(on.front)); if (on.under) clothes.splice(on.under.at, 0, lift(on.under.art)); // 신발은 늘 얼굴·손보다 아래라 자리가 안 밀린다
    frame(el, 'worn', [piece(at, body, part(body.box), '', on.body), ...(on.gap ? [lift(on.gap)] : []), ...clothes], `aspect-ratio:${v.w}/${v.h};--lo-ratio:${v.w / v.h}`);
  }
  // 옷 한 벌을 놓인 자리({x, y, r, w, h} — 옷이 있는 자리 기준)에. 그림 여백이 달라도 옷 가운데가 x·y이고 그 점을 중심으로 돈다.
  const layAt = (g, p) => { const b = g.loBox, w = p.w / b.w, h = p.h / b.h; g.style.cssText = `left:${(p.x - p.w / 2 - b.x * w) / LAY.w * 100}%;top:${(p.y - p.h / 2 - b.y * h) / LAY.h * 100}%;width:${w / LAY.w * 100}%;height:${h / LAY.h * 100}%;transform-origin:${(b.x + b.w / 2) * 100}% ${(b.y + b.h / 2) * 100}%;transform:rotate(${p.r}deg)`; };
  function fillFlat(el, list, lay) {
    const items = list.map(({slot, note}) => { const a = about(note), pic = ready.get(keyOf(note)) || (keyOf(note) && last.get(note.id)) || null, shape = shapeOf(a.kind), box = pic ? pic.box : iconBox(shape); return {id: note.id, slot, a, pic, icon: shape, box, ratio: box.w * (box.ratio || 1) / box.h, shape: pic?.shape}; }), by = new Map(items.map(x => [x.id, x]));
    const rows = layPlaces(items, lay), old = new Map([...el.querySelectorAll('.lo-laid > .lo-g')].map(g => [g.dataset.loG, g]));
    frame(el, 'flat', rows.map(p => {
      const {pic, icon, a, box} = by.get(p.id), was = old.get(p.id), g = was && pic && was.loPic === pic ? was : piece({left: 0, top: 0, width: 1, height: 1}, pic, box, p.id); if (!pic) g.innerHTML = iconSvg(icon, a.css); g.classList.toggle('is-chosen', !!was?.classList.contains('is-chosen')); layAt(g, p); return g;
    }));
    el.loRows = rows;
  }
  // 크게 보는 그림(life-wardrobe-zoom.js)은 줄인 그림(긴 변 480·640)으로는 뿌옇다 — 그 한 벌만 원본을 받아 같은 자리에 바꿔 끼운다. 못 받으면 보던 그림 그대로.
  async function sharpen(now) {
    const {el, list, lay, sig} = now, look = el.dataset.look; if (!sig || !list || now.fine === sig || el.dataset.state !== 'ready') return; now.fine = sig;
    const at = look === 'worn' && bodyOf(list), wants = at ? [[bodyKey(at), at, 'body'], ...onBody(list, ready.get(bodyKey(at))).map(x => [wearKey(x.note, list), x.note, 'wear'])] : list.map(x => [keyOf(x.note), x.note, 'pic']), keys = new Set(wants.map(w => w[0])); for (const key of fine.keys()) if (!keys.has(key)) fine.delete(key); // 원본은 보는 한 벌 것만 들고 있는다
    await Promise.all(wants.map(async ([key, note, via]) => {
      const pic = ready.get(key), file = !note.plain && sheetFile(note, via); if (!pic || pic.loose || !file || fine.has(key)) return;
      try { const url = await diaryPhotoUrl(note.id, file, 'large', {rt, via, ver: picTag(note, via)}), img = new Image(); img.src = url; await img.decode(); if (img.naturalWidth > pic.img.naturalWidth) fine.set(key, {...pic, img, url}); } catch { /* 보던 그림 그대로 */ }
    }));
    if (!now.sharp || now.sig !== sig || el.loHeld || el.dataset.look !== look) { if (now.fine === sig) now.fine = null; return; }
    if (!wants.some(([key]) => fine.has(key))) return;
    if (at) fillWorn(el, list, lay, key => fine.get(key) || ready.get(key));
    else for (const {note} of list) { const big = fine.get(keyOf(note)), img = big && [...el.querySelectorAll('.lo-g')].find(g => g.dataset.loG === note.id)?.querySelector('img'); if (img) img.src = big.url; }
  }
  // 크게 보기 시작(on)·끝. 크게 보는 동안 옷을 바꾸면 새 옷도 원본으로(put).
  function sharp(el, on) { const now = [...made.values()].find(x => x.el === el); if (!now) return; now.sharp = on; if (on) void sharpen(now); }
  // 손으로 옮기거나 돌리는 동안 그 옷만 바로 고친다. 저장은 손을 뗀 뒤(부르는 쪽이 el.loRows를 읽음). 실제로 놓인 자리를 돌려준다.
  function set(el, id, {x, y, r}) { const row = el.loRows.find(p => p.id === id), g = [...el.querySelectorAll('.lo-g')].find(x => x.dataset.loG === id); row.r = turn(r); [row.x, row.y] = keepIn(x, y, row); layAt(g, row); return {x: row.x, y: row.y, r: row.r}; }
  // 카드가 많아도 화면이 멈추지 않게, 자리 계산과 입은 모습 자르기는 한 번에 한 벌씩 쉬어 가며 한다.
  let queue = Promise.resolve(); const breathe = () => (queue = queue.then(() => new Promise(done => setTimeout(done))));
  // rows(코디 줄) → 그림 요소. place = 이 그림이 놓일 자리 이름. noteOf = 옷 노트 찾기(없거나 잠겼으면 null). on = [입은 모습]을 켰나. lay = 펼친 코디의 씨앗·옮긴 자리(wardrobe-lay-model.mjs cleanLay).
  function flat(place, rows, noteOf, label, on = true, lay = {seed: 0}) {
    const slots = shownSlots(rows.filter(r => noteOf(r.note_id))), list = Object.entries(slots).flatMap(([slot, ids]) => ids.map(id => ({slot, note: noteOf(id)})));
    const sig = JSON.stringify([on, lay, list.map(({slot, note}) => [slot, note.id, keyOf(note), wearKey(note, list), bodyKey(note), about(note)])]);
    let now = made.get(place);
    if (!now) { const el = document.createElement('div'); el.className = 'lo-flat'; el.setAttribute('role', 'img'); now = {sig: null, el, both: false, why: null}; made.set(place, now); }
    const {el} = now; el.setAttribute('aria-label', label);
    if (now.sig === sig || el.loHeld) return el; // 손으로 옮기는 중에는 다시 그리지 않는다(떼면 저장하며 다시 그림)
    now.sig = sig; now.list = list; now.lay = lay; now.fine = null; now.shirt = !!shirtOf(list); const mine = () => made.get(place) === now && now.sig === sig, laid = () => list.every(x => !keyOf(x.note) || ready.has(keyOf(x.note)));
    // 입은 그림과 옷 그림 가운데 실제로 그릴 것만 다 온 뒤 한 번에 그린다.
    const put = () => { if (el.loHeld) { now.sig = null; return; } const got = verdict(list), {ok} = got; judge(now, got, on); if (on && ok) fillWorn(el, list, lay); else { fillFlat(el, list, lay); if (!laid() || (on && ok === null)) now.sig = null; } if (now.sig && now.sharp) void sharpen(now); };
    const first = verdict(list).ok, drawn = on && first ? true : (!on || first === false) && laid();
    // 펼친 코디로 보는 중이면 [입은 모습]을 누를 수 있는지 뒤에서 재어 둔다(작은 그림 카드·달력 칸·입은 옷 창은 단추가 없어 받지 않음).
    const both = !on && first === null && !/^(card|day|shot):/.test(place);
    if (drawn) put(); else el.dataset.state = 'loading';
    if (drawn && !both) return el;
    const receive = () => {
      if (!mine()) return;
      if (!drawn) void (async () => { if (on && first !== false) await wornAll(list); if (!on || verdict(list).ok !== true) await Promise.all(list.map(x => picture(x.note))); await breathe(); if (mine() && on && verdict(list).ok) await cutAhead(list, lay, mine); if (mine()) { put(); shown(place); } })();
      if (both) void wornAll(list).then(() => { if (!mine()) return; judge(now, verdict(list), true); shown(place); });
    };
    // 화면 아래의 내 코디는 가까이 올 때 받는다(사진 칸과 같은 규칙 photo-queue.mjs). 연 코디 한 벌과 오늘 코디 세 벌은 바로 — 폰에서 옆 벌은 넘기기 전까지 안 보이지만, 넘길 때는 그려져 있어야 한다.
    if (/^(board|shot|look):/.test(place)) receive(); else whenNear(el, receive);
    return el;
  }
  // (x, y)(화면 기준)를 그 옷의 자리에서 잰 값: u·v = 옷 칸 안 0~1.
  const inPiece = (el, p, x, y) => { const r = el.querySelector('.lo-laid').getBoundingClientRect(), k = r.width / LAY.w, a = p.r * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), dx = (x - r.left) / k - p.x, dy = (y - r.top) / k - p.y; return {u: (dx * ca + dy * sa) / p.w + .5, v: (dy * ca - dx * sa) / p.h + .5}; };
  // 그 옷의 칸 위인가. beside = 칸 둘레로 이만큼(그림 칸 가로 100 기준)까지는 그 옷으로 본다.
  function near(el, p, x, y, beside = 0) { const {u, v} = inPiece(el, p, x, y), a = beside / p.w, b = beside / p.h; return u >= -a && v >= -b && u <= 1 + a && v <= 1 + b; }
  // 누른 자리의 맨 위 옷 {id, at(그 옷이 보이는 자리, 화면 기준), row(펼친 코디의 놓인 자리)}. 투명한 곳은 지나친다. 없으면 null.
  // 펼친 코디에서 loose = 옷 바로 옆의 투명한 곳도 그 옷으로(누르기용, 정확히 맞은 옷이 먼저). 신발·모자처럼 작은 것은 늘 넉넉하게.
  function hit(el, x, y, loose = true) {
    const solid = (p, u, v) => !p || p.alpha[Math.min(p.rows - 1, Math.max(0, Math.floor(v * p.rows))) * p.cols + Math.min(p.cols - 1, Math.max(0, Math.floor(u * p.cols)))] > 24, all = [...el.querySelectorAll('.lo-g')].reverse();
    if (el.dataset.look === 'flat') {
      const r = el.querySelector('.lo-laid').getBoundingClientRect(), k = r.width / LAY.w; let beside = null;
      for (const g of all) {
        const p = el.loRows.find(row => row.id === g.dataset.loG), a = p.r * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), {u, v} = inPiece(el, p, x, y), b = g.loBox;
        if (u < 0 || v < 0 || u > 1 || v > 1) continue;
        const hw = (Math.abs(p.w * ca) + Math.abs(p.h * sa)) / 2, hh = (Math.abs(p.h * ca) + Math.abs(p.w * sa)) / 2, got = {id: p.id, row: p, at: {left: r.left + (p.x - hw) * k, right: r.left + (p.x + hw) * k, top: r.top + (p.y - hh) * k, bottom: r.top + (p.y + hh) * k}};
        if (solid(g.loPic, b.x + u * b.w, b.y + v * b.h)) return got;
        if (loose || isSmall(p.slot)) beside ||= got;
      }
      return beside;
    }
    for (const g of all) {
      const r = g.getBoundingClientRect(), u = (x - r.left) / r.width, v = (y - r.top) / r.height, b = g.loBox;
      if (u < b.x || v < b.y || u > b.x + b.w || v > b.y + b.h || !solid(g.loPic, u, v)) continue;
      return {id: g.dataset.loG, at: {left: r.left + b.x * r.width, right: r.left + (b.x + b.w) * r.width, top: r.top + b.y * r.height, bottom: r.top + (b.y + b.h) * r.height}};
    }
    return null;
  }
  // 못 받았거나 확인하지 못한 그림이 있는 자리가 화면에 있나. 확인하지 못한 것은 여기서 잊는다(다시 그리면 새로 받음).
  function lost() {
    const loose = [...ready].filter(([, got]) => got?.loose).map(([key]) => key); for (const key of loose) ready.delete(key);
    if (loose.length) for (const now of made.values()) now.sig = null;
    return [...made.values()].some(now => now.sig === null && now.el.isConnected && !now.el.loHeld);
  }
  return {flat, sharp, lost, hit, near, set, shirt: place => made.get(place)?.shirt === true, both: place => made.get(place)?.both === true, why: place => made.get(place)?.why || null, reset: () => { art.reset(); last.clear(); fine.clear(); ready.clear(); loading.clear(); made.clear(); }};
}
