// photo-places 순수 규칙(네트워크·DB 없음): 칸(지오해시 7글자, 약 150m) ↔ 가운데 좌표, 역지오코딩 답 → 짧은 장소 이름, 요청 모양 검사.
// 칸 규칙은 화면 app/photo-places-model.mjs의 cellOf와 같다(tests/photo-places-model.test.mjs가 맞춰 본다).
export const CELL_LEN = 7;
export const CELL_RE = /^[0-9b-hjkmnp-z]{7}$/;
export const ASK_MAX = 20;
export const NAME_MAX = 80;
const ALPHA = '0123456789bcdefghjkmnpqrstuvwxyz';

// 칸 가운데 {lat, lon}(소수 다섯째 자리). 사진 한 장의 좌표가 아니라 칸의 가운데만 바깥으로 나간다.
export function cellCenter(cell) {
  if (typeof cell !== 'string' || !CELL_RE.test(cell)) return null;
  const lat = [-90, 90], lon = [-180, 180];
  let even = true;
  for (const ch of cell) {
    const v = ALPHA.indexOf(ch);
    for (let b = 4; b >= 0; b--) {
      const r = even ? lon : lat, mid = (r[0] + r[1]) / 2;
      if ((v >> b) & 1) r[0] = mid; else r[1] = mid;
      even = !even;
    }
  }
  const at = r => Math.round((r[0] + r[1]) / 2 * 1e5) / 1e5;
  return {lat: at(lat), lon: at(lon)};
}

// 몸통 {action:'config'} 또는 {action:'name', cells:[칸 1~20개]}. 다른 열쇠·모양이면 null.
export function placeRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const keys = Object.keys(body);
  if (body.action === 'config') return keys.length === 1 ? {action: 'config'} : null;
  if (body.action !== 'name' || keys.length !== 2 || !Array.isArray(body.cells)) return null;
  const cells = body.cells;
  if (cells.length < 1 || cells.length > ASK_MAX || cells.some(c => typeof c !== 'string' || !CELL_RE.test(c))) return null;
  return {action: 'name', cells: [...new Set(cells)]};
}

const clean = v => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) : '');
// 큰 고장 이름은 짧게('○○특별시' → '○○', '○○도'는 그대로).
const short = v => v.replace(/(특별자치시|특별자치도|특별시|광역시)$/, '') || v;
// 한 단계의 이름 고르기: 답 하나에 결과가 여럿이고 이름마다 쓰인 언어가 다를 수 있어(AddressComponent.languageCode), 한글로 적힌 것을 먼저 쓴다.
// 다른 글자로 된 이름이 둘 이상이면 서로 다른 곳이 섞였을 수 있어 첫 결과를 그대로 둔다. 한글이 없으면 받은 글자 그대로(옮겨 적지 않는다).
const HANGUL = /[가-힣]/;
const pick = list => { if (!list?.length) return ''; const other = new Set(list.filter(v => !HANGUL.test(v))); return other.size > 1 ? list[0] : list.find(v => HANGUL.test(v)) || list[0]; };
// 역지오코딩 답(v4 GeocodeLocation: {results:[{addressComponents:[{longText, types:[]}]}]}) → 이름.
// 나라 안(KR): '시·도 구·시·군 동·읍·면'(길·건물·번지는 넣지 않음). 나라 밖: '도시, 나라'. 아무것도 없으면 ''(이름 없는 곳 — 다시 묻지 않는다). 모양이 틀리면 null(저장하지 않음).
export function placeName(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const results = raw.results === undefined ? [] : raw.results;
  if (!Array.isArray(results)) return null;
  const all = {}, got = {};
  let country = '';
  const KINDS = ['administrative_area_level_1', 'administrative_area_level_2', 'locality', 'sublocality_level_1', 'sublocality_level_2', 'postal_town'];
  for (const r of results.slice(0, 10)) {
    const parts = Array.isArray(r?.addressComponents) ? r.addressComponents : [];
    for (const p of parts) {
      const types = Array.isArray(p?.types) ? p.types : [], text = clean(p?.longText);
      if (!text) continue;
      if (types.includes('country')) { (all.country ||= []).push(text); country ||= clean(p.shortText).toUpperCase(); }
      for (const k of KINDS) if (types.includes(k)) (all[k] ||= []).push(text);
    }
  }
  for (const k of Object.keys(all)) got[k] = pick(all[k]);
  const uniq = list => list.filter((v, i) => v && list.indexOf(v) === i);
  if (country === 'KR') {
    return uniq([short(got.administrative_area_level_1 || ''), short(got.locality || ''), got.administrative_area_level_2, got.sublocality_level_1, got.sublocality_level_2]).slice(-3).join(' ').slice(0, NAME_MAX);
  }
  const city = got.locality || got.postal_town || got.administrative_area_level_2 || got.administrative_area_level_1 || got.sublocality_level_1 || '';
  return uniq([city, got.country]).join(', ').slice(0, NAME_MAX);
}
