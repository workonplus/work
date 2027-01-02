// 장소 이름 맞추기와 같은 이름 합치기(이슈 5627번, docs/design/photo-more-features.md 4절 ⑤-3). 순수 규칙, DOM·네트워크 없음. [지도]를 열 때만 읽는다(사진 화면 첫 무게에 넣지 않는다).
import {placeName, newer, bigger, NO_NAME} from './photo-places-model.mjs';
import {distanceM} from './time-photos-model.mjs';

// 구글은 한글로 물어도 같은 도시를 칸에 따라 영어·현지 글자로 줄 때가 있다. 이미 받아 둔 이름을 다시 묻지 않고 널리 알려진 도시만 여기서 한글로 맞춘다.
// '도시, 나라'에서 나라까지 같을 때만 바꾼다(같은 이름의 다른 나라 도시는 그대로). 표에 없는 작은 마을은 받은 글자 그대로 둔다 — 소리 나는 대로 지어 적지 않는다.
// 한 줄 = '나라(다른 이름/…): 한글=다른 표기/다른 표기, …'. 악센트·대소문자는 가리지 않는다. 한글 쪽 다른 표기(비엔나 등)도 한 이름으로 모은다.
const TABLE = `
독일: 베를린=Berlin, 뮌헨=Munich/München, 함부르크=Hamburg, 프랑크푸르트=Frankfurt/Frankfurt am Main, 쾰른=Cologne/Köln, 드레스덴=Dresden, 라이프치히=Leipzig, 슈투트가르트=Stuttgart, 뒤셀도르프=Düsseldorf, 뉘른베르크=Nuremberg/Nürnberg, 하이델베르크=Heidelberg, 포츠담=Potsdam, 브레멘=Bremen, 하노버=Hanover/Hannover
오스트리아: 빈=Vienna/Wien/비엔나, 잘츠부르크=Salzburg, 인스브루크=Innsbruck, 그라츠=Graz
스위스: 취리히=Zurich/Zürich, 제네바=Geneva/Genève, 바젤=Basel, 베른=Bern, 루체른=Lucerne/Luzern, 로잔=Lausanne
체코/체키아: 프라하=Prague/Praha, 브르노=Brno
폴란드: 바르샤바=Warsaw/Warszawa, 크라쿠프=Krakow/Kraków, 그단스크=Gdansk/Gdańsk, 브로츠와프=Wroclaw/Wrocław
헝가리: 부다페스트=Budapest
크로아티아: 자그레브=Zagreb, 두브로브니크=Dubrovnik, 스플리트=Split
프랑스: 파리=Paris, 리옹=Lyon/Lyons, 마르세유=Marseille, 니스=Nice, 스트라스부르=Strasbourg, 보르도=Bordeaux, 툴루즈=Toulouse
영국: 런던=London, 맨체스터=Manchester, 리버풀=Liverpool, 에든버러=Edinburgh, 글래스고=Glasgow, 버밍엄=Birmingham, 옥스퍼드=Oxford, 케임브리지=Cambridge, 브라이턴=Brighton
아일랜드: 더블린=Dublin
네덜란드: 암스테르담=Amsterdam, 로테르담=Rotterdam, 헤이그=The Hague/Den Haag, 위트레흐트=Utrecht
벨기에: 브뤼셀=Brussels/Bruxelles/Brussel, 브뤼헤=Bruges/Brugge, 안트베르펜=Antwerp/Antwerpen, 겐트=Ghent/Gent
이탈리아: 로마=Rome/Roma, 밀라노=Milan/Milano, 피렌체=Florence/Firenze, 베네치아=Venice/Venezia/베니스, 나폴리=Naples/Napoli, 토리노=Turin/Torino, 볼로냐=Bologna, 피사=Pisa
스페인: 마드리드=Madrid, 바르셀로나=Barcelona, 세비야=Seville/Sevilla, 발렌시아=Valencia, 그라나다=Granada, 빌바오=Bilbao, 톨레도=Toledo
포르투갈: 리스본=Lisbon/Lisboa, 포르투=Porto/Oporto
그리스: 아테네=Athens/Athina
튀르키예/터키: 이스탄불=Istanbul/İstanbul, 앙카라=Ankara
덴마크: 코펜하겐=Copenhagen/København
스웨덴: 스톡홀름=Stockholm, 예테보리=Gothenburg/Göteborg, 말뫼=Malmo/Malmö
노르웨이: 오슬로=Oslo, 베르겐=Bergen
핀란드: 헬싱키=Helsinki
아이슬란드: 레이캬비크=Reykjavik/Reykjavík
러시아: 모스크바=Moscow/Moskva, 상트페테르부르크=Saint Petersburg/St Petersburg, 블라디보스토크=Vladivostok
미국: 뉴욕=New York/New York City, 로스앤젤레스=Los Angeles, 샌프란시스코=San Francisco, 시카고=Chicago, 시애틀=Seattle, 보스턴=Boston, 워싱턴 D.C.=Washington/Washington D.C./Washington DC, 라스베이거스=Las Vegas, 호놀룰루=Honolulu, 샌디에이고=San Diego, 마이애미=Miami, 필라델피아=Philadelphia, 뉴올리언스=New Orleans, 애틀랜타=Atlanta, 디트로이트=Detroit, 덴버=Denver
캐나다: 토론토=Toronto, 밴쿠버=Vancouver, 몬트리올=Montreal/Montréal, 오타와=Ottawa, 퀘벡=Quebec City/Québec, 캘거리=Calgary
멕시코: 멕시코시티=Mexico City/Ciudad de México, 칸쿤=Cancun/Cancún
브라질: 상파울루=Sao Paulo/São Paulo, 리우데자네이루=Rio de Janeiro
아르헨티나: 부에노스아이레스=Buenos Aires
호주/오스트레일리아: 시드니=Sydney, 멜버른=Melbourne, 브리즈번=Brisbane, 퍼스=Perth, 애들레이드=Adelaide, 케언스=Cairns
뉴질랜드: 오클랜드=Auckland, 웰링턴=Wellington, 퀸스타운=Queenstown, 크라이스트처치=Christchurch
일본: 도쿄=Tokyo/東京, 오사카시=Osaka/大阪市/오사카, 교토시=Kyoto/京都市/교토, 후쿠오카시=Fukuoka/福岡市/후쿠오카, 삿포로시=Sapporo/札幌市/삿포로, 나고야시=Nagoya/名古屋市/나고야, 고베시=Kobe/神戸市/고베, 요코하마시=Yokohama/横浜市/요코하마, 나하시=Naha/那覇市/나하, 히로시마시=Hiroshima/広島市/히로시마, 나라시=Nara/奈良市/나라
중국: 베이징=Beijing/北京市/베이징시, 상하이=Shanghai/上海市/상하이시, 광저우=Guangzhou/广州市/광저우시, 선전=Shenzhen/深圳市/선전시, 칭다오=Qingdao/青岛市/칭다오시, 다롄=Dalian/大连市/다롄시, 시안=Xi'an/Xian/西安市/시안시
대만/타이완: 타이베이=Taipei/Taipei City/台北市/타이베이시, 가오슝=Kaohsiung/Kaohsiung City/高雄市/가오슝시, 타이중=Taichung/Taichung City/台中市/타이중시, 타이난=Tainan/Tainan City/台南市/타이난시
태국: 방콕=Bangkok/Krung Thep Maha Nakhon, 치앙마이=Chiang Mai, 푸껫=Phuket/푸켓, 파타야=Pattaya/Pattaya City
베트남: 하노이=Hanoi/Hà Nội/Ha Noi, 호찌민=Ho Chi Minh City/Thành phố Hồ Chí Minh/Ho Chi Minh/호치민/호찌민시/호치민시, 다낭=Da Nang/Đà Nẵng, 호이안=Hoi An/Hội An, 나트랑=Nha Trang/냐짱, 후에=Hue/Huế
필리핀: 마닐라=Manila, 세부=Cebu/Cebu City
인도네시아: 자카르타=Jakarta
말레이시아: 쿠알라룸푸르=Kuala Lumpur, 코타키나발루=Kota Kinabalu
캄보디아: 프놈펜=Phnom Penh, 시엠레아프=Siem Reap/Krong Siem Reap/씨엠립/시엠립
라오스: 비엔티안=Vientiane, 루앙프라방=Luang Prabang
몽골: 울란바토르=Ulaanbaatar/Ulan Bator
인도: 뉴델리=New Delhi, 뭄바이=Mumbai
네팔: 카트만두=Kathmandu
아랍에미리트: 두바이=Dubai, 아부다비=Abu Dhabi
이집트: 카이로=Cairo
모로코: 마라케시=Marrakesh/Marrakech, 카사블랑카=Casablanca
남아프리카공화국: 케이프타운=Cape Town, 요하네스버그=Johannesburg
`;
const fold = v => v.normalize('NFKD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').replace(/ł/gi, 'l').replace(/ø/gi, 'o').replace(/[.'’]/g, '').toLowerCase().normalize('NFC');
const cities = new Map();
for (const line of TABLE.trim().split('\n')) {
  const cut = line.indexOf(': '), lands = line.slice(0, cut).split('/');
  for (const one of line.slice(cut + 2).split(', ')) { const [ko, others] = one.split('='); for (const o of others.split('/')) for (const land of lands) cities.set(`${fold(o)}|${land}`, ko); }
}
/** '도시, 나라' → 도시를 한글로(표에 있고 나라가 같을 때만). 그 밖에는 받은 글자 그대로. */
export function koPlace(text) {
  const cut = text.lastIndexOf(', '); if (cut < 0) return text;
  const land = text.slice(cut + 2), ko = cities.get(`${fold(text.slice(0, cut))}|${land}`);
  return ko ? `${ko}, ${land}` : text;
}

// 이름이 같아도 이보다 멀면 다른 곳이다(한 나라 안의 같은 이름 도시). 큰 도시 하나는 들어가는 거리.
export const SAME_M = 50000;
/** 자리(groupPlaces) + 아는 이름 → 보일 장소들. 같은 이름이고 SAME_M 안이면 한 줄(열쇠·좌표 = 사진이 가장 많은 자리). 이름을 모르거나 이름 없는 자리는 합치지 않는다. spots = 합친 자리들. */
export function mergePlaces(spots, names) {
  const by = new Map(), groups = [];
  for (const s of spots) {
    const n = placeName(s, names), same = n.known && n.text !== NO_NAME ? by.get(n.text) || by.set(n.text, []).get(n.text) : null;
    const g = same?.find(x => distanceM(x[0], s) <= SAME_M);
    if (g) { g.push(s); continue; }
    const own = [s]; groups.push(own); same?.push(own);
  }
  return groups.map(g => {
    if (g.length === 1) return {...g[0], spots: g};
    const items = g.flatMap(s => s.items).sort(newer);
    return {...g[0], spots: g, cells: g.flatMap(s => s.cells), items, n: items.length, to: items[0].day, from: g.reduce((d, s) => (s.from < d ? s.from : d), g[0].from)};
  }).sort(bigger);
}
