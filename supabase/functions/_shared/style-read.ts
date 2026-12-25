// 옷차림 글 거르기 한 곳(설계 docs/design/wardrobe-style.md 3절). 글자만 본다(AI·네트워크 없음).
// - 수집(news-rank.ts): 카탈로그에 only: "style"인 매체는 이 규칙을 지난 글만 받는다.
// - 옷장 스타일 재료(ai-assist): 앞에서 다 받던 패션 매체(style: true)도 재료로 고를 때 같은 규칙을 쓴다.
// 받는 글 = 입는 법을 말하는 글(HOW) 또는 옷 이름 + 고르기·색·길이·관리 이야기(GARMENT + ABOUT). 할인·상품 소식·화장품 글은 옷 이름이 있어도 받지 않는다.

const HOW = /입는\s*(법|방법|요령)|입기(?![가-힣])|(이렇게|어떻게|제대로|멋지게|따뜻하게|다르게|잘)\s*입|스타일링|코디(?!네이터|얼)|레이어드|레이어링|겹쳐\s*입|껴입|매치하|매칭|옷차림|옷\s*잘|드레스\s*코드|접어\s*입|넣어\s*입|워드로브|\b(how to (wear|style|dress|layer|match|cuff|tie|tuck)|styling|outfits?|layering|ways to wear|(what|excited)\b.{0,40}\bwear(ing)?|dress(ing)? (well|better|for|code)|wardrobe|tuck(ed|ing)?|cuff(ed|ing)?)\b/i;
const GARMENT = /니트|스웨터|[가카]디건|코트|패딩|재킷|자켓|블레이저|셔츠|티셔츠|맨투맨|후드|청바지|데님|슬랙스|치노|코듀로이|바지|팬츠|부츠|로퍼|스니커즈|운동화|구두|머플러|목도리|비니|벨트|\b(knit(wear|s)?|sweaters?|cardigans?|coats?|jackets?|blazers?|suits?|shirts?|jeans|denim|trousers|chinos?|corduroy|boots?|loafers?|sneakers?|scar(f|ves)|belts?)\b/i;
const ABOUT = /트렌드|유행|색\s*조합|배색|컬러\s*(조합|매치)|어울리|고르는\s*(법|방법)|고르기|길이|밑단|소매|단추|핏(?![가-힣])|관리|보관|세탁|손질|보풀|오래\s*입|\b(trends?|fits?|lengths?|hems?|sleeves?|buttons?|colou?rs?|care|wash(ing)?|storing|wear (in|out)|versatile|guide to|choos(e|ing)|pair(ing)?)\b/i;
// 파는 글·소식·화장품: 하나라도 있으면 받지 않는다.
const SELL = /할인|세일(?![가-힣])|특가|쿠폰|최저가|증정|경품|프로모션|협찬|광고|유료\s*광고|구매\s*링크|선물|기프트|블랙\s*프라이데이|쇼핑\s*(리스트|가이드|찬스)|신상|출시|론칭|런칭|발매|드롭|완판|품절|팝업|콜라보|협업|\b(sales?|deals?|discounts?|coupons?|promo(tion)?s?|sponsored|giveaways?|gifts?|gift guide|black friday|cyber monday|auctions?|for less|launch(es|ed)?|drops?|collab(oration)?|shopping|where to buy|best .{0,30}(brands|under))\b|\d+\s?%\s*off/i;
const BEAUTY = /메이크업|화장|뷰티|네일|향수|립스틱|틴트|스킨케어|피부|헤어|염색|다이어트|\b(makeup|beauty|skincare|fragrance|perfume|hair(cut|style)?|nails?)\b/i;

export type StyleText = { title?: unknown; summary?: unknown; category?: unknown };
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

export function isStyleRead(r: StyleText): boolean {
  const title = text(r.title), lead = [...text(r.summary)].slice(0, 200).join("");
  if (!title || SELL.test(title) || BEAUTY.test(title) || BEAUTY.test(text(r.category))) return false;
  // 소개 글에 '광고' 표시나 할인율이 있으면 파는 글로 본다(제목보다 좁게 — 소개에 '선물' 한 낱말이 스친 글까지 버리지 않게).
  if (/유료\s*광고|협찬|구매\s*링크|쿠폰|할인|sponsored|coupon|\d+\s?%\s*off/i.test(lead)) return false;
  if (HOW.test(title) || (GARMENT.test(title) && ABOUT.test(title))) return true;
  return GARMENT.test(title) && HOW.test(lead);
}
