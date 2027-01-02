// 사진 장소별 보기의 지도 칸(이슈 5455번, 설계 docs/design/photo-more-features.md 4절). 구글 지도를 만지는 곳은 이 파일 하나다.
// - 지도 스크립트는 여기서만, [지도]를 열 때만 부른다(앱 시작·다른 사진 보기에서는 부르지 않음). 열쇠는 서버(photo-places config)가 준 값이고 기기에 저장하지 않는다.
// - 지도 하나를 만들어 화면을 떠날 때까지 다시 쓴다(지도 만들기 = 사용량 1건). 확대·가운데는 지도가 들고 있어, 뒤로 돌아오면 보던 자리 그대로다.
// - 묶음 점은 저장소에 든 공개 부품(markerclusterer-2.6.2)이 브라우저에서 계산한다. 점 그림(대표 사진 + 장수)은 화면 안 요소라 사진이 밖으로 나가지 않는다.
// - 열쇠 거절·사용량 끝(gm_authFailure)·스크립트를 못 받음 → fail(). 부르는 쪽이 지도 대신 목록을 보인다.
import {badgeText, repOf} from './photo-places-model.mjs';
import {partStyles} from './part-styles.js';
await partStyles('photo-places');

const MAPS_URL = 'https://maps.googleapis.com/maps/api/js';
const LOAD_MS = 20000;
const make = (tag, className = '', text = null) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== null) n.textContent = text; return n; };

let mapsReady = null, clusterReady = null;
const authWatch = new Set();
function script(src, done) {
  return new Promise((ok, no) => {
    const s = document.createElement('script');
    const timer = setTimeout(() => no(new Error('map_timeout')), LOAD_MS);
    const end = f => { clearTimeout(timer); f(); };
    s.src = src; s.async = true;
    s.onerror = () => end(() => { s.remove(); no(new Error('map_script')); });
    done(() => end(ok), s);
    document.head.append(s);
  });
}
function loadMaps(key) {
  if (globalThis.google?.maps?.Map && globalThis.google.maps.marker?.AdvancedMarkerElement) return Promise.resolve();
  if (mapsReady) return mapsReady;
  const q = new URLSearchParams({key, v: 'quarterly', language: 'ko', region: 'KR', libraries: 'marker', loading: 'async', callback: '__kptuMapsReady'});
  globalThis.gm_authFailure = () => { for (const fn of [...authWatch]) fn(); };
  return (mapsReady = script(`${MAPS_URL}?${q}`, ok => { globalThis.__kptuMapsReady = () => { delete globalThis.__kptuMapsReady; ok(); }; })
    .catch(e => { mapsReady = null; delete globalThis.__kptuMapsReady; throw e; }));
}
const loadClusterer = () => (globalThis.markerClusterer ? Promise.resolve() : (clusterReady ||= script(new URL('./markerclusterer-2.6.2/index.min.js', import.meta.url).href, (ok, s) => { s.onload = ok; })
  .catch(e => { clusterReady = null; throw e; })));

/**
 * cx: {key, mapId, dark() → 어두운 테마인가, photo(item, opts) → 작은 그림 요소, isStarred(item), label(place) → 이름, open(place)(장소 점 누름), tap()(빈 곳 누름), fail()(지도를 못 씀)}
 * 답: {el(지도 칸), set(places), focus(place), fit(), names()(이름표 다시), pick(고르기 지도로 빌려 쓰기), stop()}
 */
export async function createPlaceMap(cx) {
  let dead = false;
  const onAuth = () => { if (!dead) cx.fail(); };
  authWatch.add(onAuth);
  try { await Promise.all([loadMaps(cx.key), loadClusterer()]); } catch (e) { authWatch.delete(onAuth); throw e; }
  const g = globalThis.google.maps, {MarkerClusterer} = globalThis.markerClusterer, Marker = g.marker.AdvancedMarkerElement;
  const el = make('div', 'photos-pl-canvas');
  el.dataset.noPull = ''; // 폰 앱 당겨서 새로고침이 지도 끌기를 가로채지 않게
  const map = new g.Map(el, {mapId: cx.mapId, center: {lat: 36.5, lng: 127.8}, zoom: 3, minZoom: 0, maxZoom: 18, gestureHandling: 'greedy', disableDefaultUI: true, clickableIcons: false, keyboardShortcuts: true,
    ...(g.ColorScheme ? {colorScheme: cx.dark() ? g.ColorScheme.DARK : g.ColorScheme.LIGHT} : {})});
  let places = [], fitted = false, picking = null;
  const placeOf = new WeakMap(), markers = new Map();

  // 점 하나: 대표 사진 작은 그림 + 오른쪽 위 장수.
  function dot(rep, n, title) {
    const box = make('div', 'photos-pl-dot'), im = make('span', 'photos-pl-dot-im');
    box.append(im, make('span', 'photos-pl-dot-n', badgeText(n)));
    box.setAttribute('aria-hidden', 'true');
    if (rep) waiting.set(box, () => im.append(cx.photo(rep, {eager: true})));
    return {content: box, title: `${title}, 사진 ${n}장`};
  }
  // 그림은 지도에 올라간 점만 받는다: 묶음에 들어가 안 보이는 장소의 그림까지 한꺼번에 묻지 않고, 떼어진 칸에 그림을 만들어 빈 채로 남지 않게.
  const waiting = new Map();
  const fill = m => { const box = m?.map && m.content, go = box && waiting.get(box); if (go) { waiting.delete(box); go(); } };
  const clusterer = new MarkerClusterer({map, markers: [], algorithmOptions: {maxZoom: 16, radius: 64},
    renderer: {render: ({markers: list, position}) => {
      const own = list.map(m => placeOf.get(m)).filter(Boolean), items = own.map(p => repOf(p.items, cx.isStarred)).sort((a, b) => (a.taken_at < b.taken_at ? 1 : -1)), n = own.reduce((s, p) => s + p.n, 0);
      const m = new Marker({position, zIndex: 1000 + n, gmpClickable: true, ...dot(repOf(items, cx.isStarred), n, `장소 ${own.length}곳`)});
      return m;
    }},
    onClusterClick: (event, cluster) => { event?.stop?.(); spread(cluster.markers.map(m => placeOf.get(m)).filter(Boolean)); }});
  // 묶음 점 = 그 안 장소들이 다 보이게 확대. 이미 다 보이는데도 안 나뉘면 한 단계씩.
  function spread(list) {
    const b = bounds(list), z = map.getZoom() || 3;
    map.fitBounds(b, 56);
    g.event.addListenerOnce(map, 'idle', () => { if ((map.getZoom() || 0) <= z) map.setZoom(Math.min(18, z + 2)); });
  }
  function bounds(list) { const b = new g.LatLngBounds(); for (const p of list) b.extend({lat: p.lat, lng: p.lon}); return b; }
  clusterer.addListener('clusteringend', () => { for (const c of clusterer.clusters) fill(c.marker); });
  map.addListener('click', e => { if (!picking) { cx.tap?.(); return; } const p = e?.latLng; if (p) picking.tap({lat: p.lat(), lon: p.lng()}); });

  function fit() {
    if (!places.length) return;
    if (places.length === 1) { map.setCenter({lat: places[0].lat, lng: places[0].lon}); map.setZoom(14); return; }
    map.fitBounds(bounds(places), 48);
  }
  return {
    el,
    set(next) {
      places = next;
      const keep = new Set();
      clusterer.clearMarkers(true);
      const list = next.map(p => {
        const rep = repOf(p.items, cx.isStarred), sig = `${p.key}|${p.n}|${rep?.id}`;
        let had = markers.get(p.key);
        if (had?.sig !== sig) {
          if (had) had.m.map = null;
          const m = new Marker({position: {lat: p.lat, lng: p.lon}, gmpClickable: true, ...dot(rep, p.n, cx.label(p))});
          m.addListener('gmp-click', () => (picking ? picking.place : cx.open)(placeOf.get(m)));
          had = {m, sig}; markers.set(p.key, had);
        }
        placeOf.set(had.m, p); keep.add(p.key);
        return had.m;
      });
      for (const [k, v] of markers) if (!keep.has(k)) { v.m.map = null; markers.delete(k); }
      clusterer.addMarkers(list);
      if (!fitted) { fitted = true; fit(); }
    },
    names() { for (const p of places) { const had = markers.get(p.key); if (had) had.m.title = `${cx.label(p)}, 사진 ${p.n}장`; } },
    // 목록 줄: 자리가 하나면 그리로, 합친 줄이면 그 자리들이 모두 보이게(low = 아래를 가리는 장소 판 높이).
    focus(p, low = 0) { if (p.spots?.length > 1) { map.fitBounds(bounds(p.spots), {top: 48, left: 48, right: 48, bottom: 48 + Math.min(low, el.clientHeight / 2)}); return; } map.setCenter({lat: p.lat, lng: p.lon}); if ((map.getZoom() || 0) < 15) map.setZoom(15); },
    fit,
    // 위치 고르기 창이 이 지도를 잠깐 쓴다(지도를 새로 만들지 않는다 — 만들기 = 사용량 1건): 빈 곳 누르기 = tap({lat, lon}), 장소 점 = place(장소). end()면 보던 자리로 돌아간다.
    pick({tap, place}) {
      const was = {c: map.getCenter(), z: map.getZoom()}, own = picking = {tap, place};
      let pin = null;
      el.classList.add('is-pick');
      return {
        pin(at) { if (pin) pin.map = null; pin = at ? new Marker({map, position: {lat: at.lat, lng: at.lon}, zIndex: 1e7, content: make('div', 'photos-pl-drop'), title: '선택한 위치'}) : null; },
        go(at) { map.setCenter({lat: at.lat, lng: at.lon}); if ((map.getZoom() || 0) < 14) map.setZoom(14); },
        end() { if (picking !== own) return; picking = null; if (pin) pin.map = null; el.classList.remove('is-pick'); if (was.c) { map.setCenter(was.c); map.setZoom(was.z); } },
      };
    },
    view: () => { const c = map.getCenter(); return c ? {lat: c.lat(), lon: c.lng(), zoom: map.getZoom()} : null; },
    stop() { dead = true; authWatch.delete(onAuth); clusterer.clearMarkers(); clusterer.setMap(null); g.event.clearInstanceListeners(map); el.remove(); },
  };
}
