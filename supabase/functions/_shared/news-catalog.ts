// 뉴스 클리핑 카탈로그(NEWS-클리핑 B, 설계 docs/design/news-clipping.md 3절 + S47-44 결정).
// 서버(news-feed)가 '자동'으로 읽는 주소는 이 목록뿐이다. 화면·요청 몸통은 주소를 보낼 수 없고 매체 키만 고른다(SSRF 차단).
// 모양은 바깥 성명 카탈로그(OutsideSource)와 같아서 RSS 해석·주소 검사(parseFeed·allowedUrl)를 그대로 함께 쓴다.
// 키는 app_outside_sources에 'news-' 앞머리로 들어간다(사회운동 Now 단체 키와 섞이지 않음).
// 넣은 것: 설계 3절에서 RSS 주소가 [사실]로 확인된 곳만 자기 RSS로 받는다. robots.txt는 수집기가 실행 때마다 직접 읽고 막혀 있으면 건너뛴다(우회 없음).
// 뺀 것(결정): 네이버 검색 API(약관상 AI 요약·자동 수집 금지 — 쓰지 않음), Equal Times(발행 중단), AP·Reuters·NHK·共同通信(노동 분야 공개 피드 확인 못 함, N10),
//   정책브리핑(RSS 중단 — 공식 API 서비스 키가 생기면 별도 PR, N9).
//   구글 뉴스 검색 RSS(키워드 찾기·매체 단위 site: 줄, S57-13): 구글 뉴스 robots.txt가 검색 RSS(/rss/search)를 금지한다(S58-9 #2393, docs/design/news-google-site-robots.md).
//   11/11 사용자 결정(S59-1): 그 길은 버린다 — 길이 있는 매체는 자기 RSS로 옮기고(5차), 길이 없는 8곳은 카탈로그에서 뺐다(이데일리·미디어오늘·경기일보·경인일보·뉴스1·
//   부산일보·국제신문·영남일보). 그 매체의 이미 받은 글·켬 설정 줄(app_outside_sources)은 지우지 않는다 — 카탈로그 밖 키는 수집기·화면이 건너뛴다.
//   키워드는 밖에서 새로 찾지 않고 이미 받은 글에서 글자를 맞춘다(news-feed runKeywords, matchedKeywords).
// 새 매체는 여기 한 줄 더하는 작은 PR로만 넣는다(Edge 재배포 정지 지점).
// S71-70(사용자 2026-11-26 "한겨레도 같이좀 수집해봐 … 프레시안 이런데들도" / "지금 니가 언급한 곳들 다 가져와"): 매일노동뉴스·프레시안을 기본 켬으로,
//   참세상(자기 피드)·미디어오늘(피드는 robots 금지 그대로 — 허용된 분야 목록 쪽, mode "html")을 더했다. 한겨레는 이미 기본 켬(사회·경제·정치 + 사설·칼럼).
//   확인은 원문 점검(article-extract-live-check, GitHub 러너, 운영과 같은 robots 판정)의 '새 수집처 후보' 줄 [사실, 11/26].
import type { OutsideSource } from "./outside-catalog.ts";

// take: 'all'(그 매체 글을 키워드 상관없이 전부 받음) / 'keywords'(키워드 목록에 글자가 맞는 글만 — 종합지·방송사, NEWS-매체늘리기).
// 없으면 'all'. 11/09 14:22 사용자 결정(NEWS-다받기): "구독한 언론사들은 최대한 들여오고" — 지금 카탈로그의 국내 매체는 모두 'all'이다.
//   'keywords' 길(matchedKeywords)은 지우지 않고 남긴다(받은 뒤 줄일 방안을 찾을 때 다시 쓸 수 있게, 사용자 같은 말).
// on: true = 기본 켬(S53-6, 설계 3.1c). 그 작업공간에 이 매체 줄(app_outside_sources)이 아직 없으면 켠 것으로 본다 — 끄면 enabled=false 줄이 남아 그대로 꺼진다.
//   기본 켬은 뉴스를 쓰는 작업공간(키워드가 있거나 news- 매체 줄이 하나라도 있는 곳)에만 적용하고, 처음 읽을 때 서버가 켬 줄을 만들어 읽은 시각·실패를 남긴다.
// 채널 기사(열린 주소 규칙, 매체가 정해져 있지 않음) 본문 규칙. 규칙 이름 `open@판`.
// @2(S51-9): 흔한 유료벽 검사를 좁힘(문구는 본문 칸 안만, class는 정확히 `paywall`) + 본문 칸 고르기(빈 <article> 건너뛰기·폼 안 본문).
export const OPEN_ARTICLE_RULE = Object.freeze({ version: 2 });
export const OPEN_ARTICLE_KEY = "open";
// linkOut: 피드 글 링크가 남의 매체로 가는 피드(LabourStart). 글 줄은 남기되(제목·날짜·링크) 그 링크는 저장만 하고 읽지 않는다
//   — 링크는 열린 주소 규칙(https 공개 호스트, openArticleUrl)을 통과한 것만, 수집기가 읽는 주소는 여전히 hosts뿐이다(S57-13 전수).
// httpsLinks: 피드는 https로 열리는데 글 링크만 http로 적는 매체(노동과세계, S59-1). 그 매체 hosts의 글 링크만 https로 바꿔 받는다.
//   수집기는 http 주소를 요청하지 않는다(https 원칙 그대로) — 바꾼 주소도 주소 검사(allowedUrl)를 그대로 받고, 사이트가 http로 넘기면 따라가지 않는다.
// beat: "labor" = 노동 전문지·해외 노동 매체 — 거르지 않고 전부 받는다(등급 1, S63-10 news-rank.ts).
// sections: lists와 같은 차례로 그 피드의 섹션(society·politics·economy·mixed). 없으면 섞인 피드. mixedAs: 섞인 피드에서 섹션을 못 알아볼 때 볼 섹션(없으면 society).
//   종합지·방송사·통신사의 거르기·등급 규칙은 news-rank.ts 한 곳(S63-10 NEWS-언론거르기, 11/16 사용자 결정).
// region "opinion"(S69 NEWS-사설칼럼, 사용자 11/24 "주요 신문 사설 칼럼도 추가해줘요"): 신문의 사설·칼럼(오피니언) 피드. 화면 매체 고르기에서 '사설·칼럼' 묶음 하나로 모인다.
//   켬·끔은 다른 매체처럼 사람마다(app_outside_sources), 기본 켬(on). 새 저장 구조 없음.
// region "life"(취미·생활)·"culture"(책·문화)·"history"(역사, 운동사 포함)(READ-큐레이션, 사용자 2026-12-04): 취미·문화·역사 읽을 거리 묶음. beat는 모두 "leisure" —
//   거르지 않고 받되 등급 3·분야 칸 비움(news-rank.ts). 추천 재료는 업무 글과 따로 읽는다(read-rank.ts READS_LEISURE_KEYS).
// region "tech"·"football"(NEWS-수집처늘리기, 사용자 2026-11-28): 주제 묶음 'AI 코딩'·'축구'. 화면 매체 고르기에서 묶음 하나씩(국내·외국어 함께).
//   beat도 같은 이름 — 거르지 않고 받되 등급 3·분야 칸 비움(news-rank.ts). daily = 그 매체에서 하루(서울 날짜)에 새로 받는 글 수 상한(news-feed runMedia).
export type NewsRegion = "domestic" | "foreign" | "opinion" | "tech" | "football" | "life" | "culture" | "history";
export const NEWS_REGIONS: readonly NewsRegion[] = Object.freeze(["domestic", "opinion", "tech", "football", "life", "culture", "history", "foreign"] as NewsRegion[]);
// RC1(요청 #3680, 2026-12-09): '주제 묶음'(읽을 거리 카테고리 — AI 코딩·축구·취미·생활·책·문화·역사 …)을 정하는 곳은 여기 한 곳이다.
//   언론 묶음(국내·사설·칼럼·해외) 셋이 아니면 모두 주제 묶음이다 — 새 카테고리(region)를 더하면 소급 수집(scripts/ops/news-backfill.mjs topic-all)·
//   주제 매체 35일 보관 목록 검사(tests/news-topic-*.test.mjs)에 저절로 들어간다. 다른 파일에 region 이름 목록을 다시 적지 않는다.
export const NEWS_PRESS_REGIONS: readonly string[] = Object.freeze(["domestic", "opinion", "foreign"]);
export const isNewsTopicRegion = (region: unknown): boolean => typeof region === "string" && region !== "" && !NEWS_PRESS_REGIONS.includes(region);
export const NEWS_TOPIC_REGIONS: readonly NewsRegion[] = Object.freeze(NEWS_REGIONS.filter(isNewsTopicRegion));
// style(옷장 스타일, 설계 docs/design/wardrobe-style.md 3절): 옷차림 글이 나오는 매체 — 옷장 스타일 재료로 읽는다. only: "style" = 옷차림 글(style-read.ts)만 받는다.
//   brief = 본문을 두지 않는 매체: 제목·주소·날과 피드 소개 앞 BRIEF_SUMMARY_CHARS자까지만 저장한다(news-feed runMedia).
export type NewsSource = OutsideSource & { style?: true; only?: "style"; brief?: true; region: NewsRegion; paid?: boolean; take?: "all" | "keywords"; on?: true; linkOut?: true; httpsLinks?: true;
  beat?: "labor" | "tech" | "football" | "leisure"; daily?: number; sections?: readonly ("society" | "politics" | "economy" | "mixed" | "opinion")[]; mixedAs?: "society" | "politics" | "economy";
  // S70-17b NEWS-제목꼭얻기: 같은 기사 알아보기(공유·모바일·amp 주소처럼 모양이 달라도 기사 번호가 같으면 같은 기사). _shared/same-article.ts가 쓴다.
  // site = 그 매체 주소의 도메인(그 도메인과 하위 도메인만 본다), ref = 주소 → 기사 번호(모르면 null).
  sameArticle?: { site: string; ref: (u: URL) => string | null } };

const article = () => "article" as const;

export const NEWS_CATALOG: readonly NewsSource[] = Object.freeze([
  { key: "news-labortoday", name: "매일노동뉴스", group: "movement", region: "domestic", lang: "ko", mode: "rss", beat: "labor", take: "all", on: true,
    // 본문 칸: 엔디소프트 기사 쪽 `#article-view-content-div`(못 찾으면 흔한 본문 칸·<article> 순서). 유료 기사는 page.ts가 앞부분만(유료벽 넘지 않음).
    // @2(S51-9): 흔한 유료벽 검사를 좁힘(page.ts) — 이 매체는 유료벽 검사를 그대로 받는다(유료 기사 있음 [추정]).
    // @3(S51-15): 공용 추출기 고침(닫는 꼬리표가 없는 빼는 칸이 뒤 본문을 모두 지우던 것, 본문 앞 공유 줄) — lead/no_body 3건을 다시 뽑기(P2c)로 다시 본다.
    extract: { version: 3, drop: /^(article-copy|view-copyright|view-editors|tag-group|article-sns|share-btns|relation|ad-template)$/ },
    bodyClass: /^article-view-content-div$/,
    lists: ["https://www.labortoday.co.kr/rss/allArticle.xml"], hosts: ["www.labortoday.co.kr", "labortoday.co.kr"], kindOf: article },
  { key: "news-beminor", name: "비마이너", group: "movement", region: "domestic", lang: "ko", mode: "rss", beat: "labor", take: "all",
    // @2(S51-9): 11/06 probe에서 lead/paywall(블록 1·글자 300)로 잘못 들어감 — 비마이너는 유료벽이 없다(CC 확인) → free(흔한 유료벽 검사 안 함).
    extract: { version: 2, free: true, drop: /^(article-copy|view-copyright|view-editors|tag-group|article-sns|share-btns|relation|ad-template)$/ },
    bodyClass: /^article-view-content-div$/,
    lists: ["https://www.beminor.com/rss/allArticle.xml"], hosts: ["www.beminor.com", "beminor.com"], kindOf: article },
  { key: "news-pressian", name: "프레시안", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", mixedAs: "society", on: true,
    // @2(S51-9): 11/06 probe에서 lead/paywall(블록 1·글자 14)로 잘못 들어감 — 프레시안은 유료벽이 없다(CC 확인) → free.
    // 본문 칸 `div.article_body`를 단체 본문 칸으로 고정 [추정 — 실측 못 함, 없으면 예전처럼 <article>·흔한 본문 칸 순서].
    // @3(S51-15): @2 배포 뒤 30건이 모두 lead/no_body(사이트는 열림) — 본문 칸 `article_body`에서 본문을 못 뽑음 [사실: CC 운영 확인 / 까닭은 추정].
    //   실제 글 쪽 화면 줄 차례(WebFetch로 확인 [사실], HTML class는 못 봄): 제목 → 공유 아이콘 → 제목 → 부제 → 기자·기사입력 → 공유(페이스북·트위터·밴드)
    //   → 'URL복사' → 본문 문단·사진·캡션(…ⓒ매체) → '구글에서 프레시안을 더 자주 만나기' → 기자 이름·메일 → '최근글보기' → 제보·후원 → 댓글 → 관련기사.
    //   그래서 본문 칸에서 못 뽑으면 페이지 전체에서 'URL복사' 줄 다음부터 '구글에서 프레시안…'·'프레시안에 제보하기'·'최근글보기' 줄 앞까지 뽑는다(start·end).
    //   공용 추출기 고침(닫는 꼬리표 없는 빼는 칸이 뒤를 지우던 것)도 이 판에 든다. probe의 scope(own·page_rule)·cut 코드로 어느 길이었는지 확인한다.
    extract: { version: 3, free: true, drop: /^(article_ad|box_ad|article_bottom|byline|share)$/,
      start: /^URL\s*복사$/, end: /^(구글에서 프레시안을 더 자주 만나기|프레시안에 제보하기|최근글보기)$/ },
    bodyClass: /^article_body$/,
    // https://www.pressian.com/rss 는 RSS 안내 HTML 쪽이라 0건이었다(11/04). 실제 피드는 /api/v3/site/rss/news(요청함은 http로 확인).
    // 카탈로그는 https만 허용(tests/security/news-feed.test.mjs)이라 https로 둔다 — 배포 전 CC가 이 주소가 열리는지 확인하고, 안 열리면 배포하지 말고 사용자에게 보고(http 허용은 보안 시험을 바꾸는 결정).
    lists: ["https://www.pressian.com/api/v3/site/rss/news"], hosts: ["www.pressian.com", "pressian.com"], kindOf: article },
  // ---- 종합지·통신사·방송사(S53-6, NEWS-매체늘리기). 설계 3.1b: 매체 공식 'RSS 안내' 쪽에 [사실]로 나온 피드 주소만 넣었다(안내 쪽 주소·날짜는 설계 12절).
  //   take: 'all'(11/09 NEWS-다받기, 그 전엔 'keywords') — 사회·경제·정치 섹션 피드 글을 키워드 상관없이 모두 받는다. 수집 때 AI는 쓰지 않는다(국내 글이라 제목 번역도 없음).
  //   extract: false — 글 쪽(본문)은 수집 때 읽지 않는다(피드의 제목·소개·주소만, 설계 5절 ③ 매체 경계). 사람이 [본문]을 누를 때 열기는 다른 매체와 같다. 안내 쪽 이용 조건이 '개인 구독'이라 공개로 다시 내보내는 길은 없다.
  //   robots.txt는 수집기가 실행 때마다 읽고 막혀 있으면 건너뛴다. 피드가 실제로 열리는지는 이 세션 도구로 열지 못해 배포 뒤 probe로 확인한다(PR 본문).
  { key: "news-khan", name: "경향신문", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", on: true, sections: ["society", "economy", "politics"],
    // 안내 쪽 khan.co.kr/help/help_rss.html [사실]. 같은 경로의 영문 피드는 RSS 2.0·dc:date·요약 description으로 열림 [사실, 11/08].
    extract: false,
    lists: ["https://www.khan.co.kr/rss/rssdata/society_news.xml", "https://www.khan.co.kr/rss/rssdata/economy_news.xml", "https://www.khan.co.kr/rss/rssdata/politic_news.xml"],
    hosts: ["www.khan.co.kr", "khan.co.kr"], kindOf: article },
  { key: "news-ohmynews", name: "오마이뉴스", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", on: true, sections: ["society", "economy", "politics"],
    // 안내 쪽 m.ohmynews.com/NWS_Web/Help/srv/h_help_rss.aspx [사실]: '개인적 이용에 한정, 재배포·재RSS 금지'.
    extract: false,
    lists: ["https://rss.ohmynews.com/rss/society.xml", "https://rss.ohmynews.com/rss/economy.xml", "https://rss.ohmynews.com/rss/politics.xml"],
    hosts: ["rss.ohmynews.com", "www.ohmynews.com", "m.ohmynews.com", "ohmynews.com"], kindOf: article },
  { key: "news-hankyung", name: "한국경제", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", on: true, sections: ["society", "economy", "politics"],
    // 안내 쪽 hankyung.com/feed [사실]. 경영계 시각 균형용(설계 3.1b).
    extract: false,
    lists: ["https://www.hankyung.com/feed/society", "https://www.hankyung.com/feed/economy", "https://www.hankyung.com/feed/politics"],
    hosts: ["www.hankyung.com", "hankyung.com"], kindOf: article },
  // ---- 2차(S54-02, 11/08 CC가 크롬으로 직접 열어 확인). 안내 쪽·피드에 AI 금지 문구가 없는 곳만 넣었다(설계 3.1b 2차 표).
  //   hosts의 기사 주소 호스트는 이 세션에서 피드를 열지 못해 [추정]이다 — 배포 뒤 probe에서 글이 0건이면 링크 호스트·https 여부부터 본다(PR 본문).
  { key: "news-mk", name: "매일경제", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", on: true, sections: ["society", "economy", "politics"],
    // 안내 쪽 www.mk.co.kr/rss [사실, 11/08 CC 크롬 확인]: AI 금지 문구 없음. 사회 피드 열림(application/xml·item 50·description 있음, copyright 'Copyright 2026 MK').
    extract: false,
    lists: ["https://www.mk.co.kr/rss/50400012/", "https://www.mk.co.kr/rss/30100041/", "https://www.mk.co.kr/rss/30200030/"],
    hosts: ["www.mk.co.kr", "mk.co.kr"], kindOf: article },
  { key: "news-sisain", name: "시사IN", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", mixedAs: "society", on: true,
    // 홈 머리 공식 RSS 링크(cdn.sisain.co.kr/rss/…) [사실, 11/08 CC 크롬 확인]: 전체 피드 열림(item 50·description 있음), AI 문구 없음.
    extract: false,
    // S69-06(실측 GitHub 러너): 엔디소프트 기사 쪽. 본문 칸 `#article-view-content-div`를 고정하지 않으면 앞의 짧은 <article>(머리)에서 멈춰 앞부분만 남았다.
    bodyClass: /^article-view-content-div$/,
    lists: ["https://cdn.sisain.co.kr/rss/gns_allArticle.xml"],
    hosts: ["cdn.sisain.co.kr", "www.sisain.co.kr", "sisain.co.kr"], kindOf: article },
  { key: "news-newstapa", name: "뉴스타파", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", mixedAs: "society", on: true,
    // 홈 공식 링크 /rss [사실, 11/08 CC 크롬 확인]: 피드 열림(text/xml·item 20·description 있음), AI 문구 없음.
    extract: false,
    lists: ["https://newstapa.org/rss"],
    hosts: ["newstapa.org", "www.newstapa.org"], kindOf: article },
  // ---- 3차(S54-03, 11/08 19:50 CC가 사용자 크롬으로 피드를 직접 받아 확인: 모두 HTTP 200·item·description 있음 [사실]).
  //   'AI 학습·활용 금지' 문구가 있는 매체도 넣는다 — 11/08 19:46 사용자 결정 "AI 문구 매체도 넣어, 어차피 개인 용도"(설계 3.1b 3차).
  //   take·extract: false(글 쪽은 수집 때 읽지 않음)는 1·2차와 같다. hosts에는 피드 호스트와 기사 호스트를 모두 넣는다.
  //   주소에 쿼리(?sectionId·?outputType)가 있어도 allowedUrl은 호스트·https·포트·계정만 보므로 그대로 통과한다(규칙을 넓히지 않음).
  { key: "news-hani", name: "한겨레", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", on: true, sections: ["society", "economy", "politics"],
    // 피드 www.hani.co.kr/rss/ [사실, 11/08 CC 크롬 확인: 섹션마다 item 30, 기사 링크 www.hani.co.kr]. AI 문구 있음(피드 copyright 'AI 학습 및 활용 금지'), 사용자 결정으로 넣음(개인 용도).
    extract: false,
    lists: ["https://www.hani.co.kr/rss/society/", "https://www.hani.co.kr/rss/economy/", "https://www.hani.co.kr/rss/politics/"],
    hosts: ["www.hani.co.kr", "hani.co.kr"], kindOf: article },
  { key: "news-yna", name: "연합뉴스", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", on: true, sections: ["society", "economy", "politics"],
    // 안내 쪽 www.yna.co.kr/rss/index(비상업·개인) [사실, 11/08 CC 크롬 확인: 섹션마다 item 120]. 기사 호스트 www.yna.co.kr는 [추정] — 이 세션은 피드를 열지 못함, 배포 뒤 probe로 확인.
    // AI 문구 있음(피드 copyright 'AI 학습 및 활용 금지'), 사용자 결정으로 넣음(개인 용도).
    extract: false,
    // S69-06(실측): 기사 본문 칸 `div.story-news`(앞의 <article>은 머리·사진 칸이라 앞부분만 남았다).
    bodyClass: /^story-news$/,
    lists: ["https://www.yna.co.kr/rss/society.xml", "https://www.yna.co.kr/rss/economy.xml", "https://www.yna.co.kr/rss/politics.xml"],
    hosts: ["www.yna.co.kr", "yna.co.kr", "m.yna.co.kr"], kindOf: article },
  { key: "news-donga", name: "동아일보", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", on: true, sections: ["society", "economy", "politics"],
    // 안내 쪽 rss.donga.com(개인 비상업) [사실, 11/08 CC 크롬 확인: 섹션마다 item 50, 기사 링크 www.donga.com]. AI 문구 있음(하단 'AI학습 이용 금지'), 사용자 결정으로 넣음(개인 용도).
    extract: false,
    lists: ["https://rss.donga.com/national.xml", "https://rss.donga.com/economy.xml", "https://rss.donga.com/politics.xml"],
    hosts: ["rss.donga.com", "www.donga.com", "donga.com"], kindOf: article,
    // 기사 주소 꼴: /news/<분류>/article/all/<날짜 8자리>/<기사 번호>/<쪽>, 분류 없는 공유 주소 /news/article/all/…, amp /news/amp/all/…, 모바일 m.donga.com 같은 꼴.
    sameArticle: { site: "donga.com", ref: (u) => /\/(?:article|amp)\/all\/\d{8}\/(\d{5,12})(?:\/\d{1,3})?\/?$/.exec(u.pathname)?.[1] ?? null } },
  { key: "news-jtbc", name: "JTBC", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", on: true, sections: ["society", "economy", "politics"],
    // 안내 쪽 news.jtbc.co.kr/rss [사실, 11/08 CC 크롬 확인: item 사회 11·경제 4·정치 14, 기사 링크 news.jtbc.co.kr]. AI 문구 있음(하단 'AI 학습 등 금함'), 사용자 결정으로 넣음(개인 용도).
    extract: false,
    lists: ["https://news-ex.jtbc.co.kr/v1/get/rss/section/society", "https://news-ex.jtbc.co.kr/v1/get/rss/section/economy", "https://news-ex.jtbc.co.kr/v1/get/rss/section/politics"],
    hosts: ["news-ex.jtbc.co.kr", "news.jtbc.co.kr"], kindOf: article },
  { key: "news-sbs", name: "SBS", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", on: true, sections: ["society", "economy", "politics"],
    // 안내 쪽 news.sbs.co.kr/news/rss.do [사실, 11/08 CC 크롬 확인: 섹션마다 item 29]. 기사 호스트 news.sbs.co.kr는 [추정] — 배포 뒤 probe로 확인.
    // AI 문구 있음('AI학습 이용 금지'), 사용자 결정으로 넣음(개인 용도). sectionId 03 사회·02 경제·01 정치.
    extract: false,
    lists: ["https://news.sbs.co.kr/news/SectionRssFeed.do?sectionId=03&plink=RSSREADER", "https://news.sbs.co.kr/news/SectionRssFeed.do?sectionId=02&plink=RSSREADER", "https://news.sbs.co.kr/news/SectionRssFeed.do?sectionId=01&plink=RSSREADER"],
    hosts: ["news.sbs.co.kr", "mnews.sbs.co.kr"], kindOf: article },
  { key: "news-nocut", name: "노컷뉴스", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", on: true, sections: ["society", "economy", "politics"],
    // 안내 쪽 nocutnews.co.kr/rss/ [사실, 11/08 CC 크롬 확인: 섹션마다 item 50, 기사 링크 www.nocutnews.co.kr]. AI 문구 있음('AI 학습 및 활용 금지'), 사용자 결정으로 넣음(개인 용도).
    extract: false,
    lists: ["https://rss.nocutnews.co.kr/category/society.xml", "https://rss.nocutnews.co.kr/category/economy.xml", "https://rss.nocutnews.co.kr/category/politics.xml"],
    hosts: ["rss.nocutnews.co.kr", "www.nocutnews.co.kr", "nocutnews.co.kr"], kindOf: article },
  { key: "news-chosun", name: "조선일보", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", on: true, sections: ["society", "economy", "politics"],
    // 공식 안내 쪽 없음 — 사이트 자체 주소(arc outboundfeeds) [사실, 11/08 CC 크롬 확인: 섹션마다 item 100, 기사 링크 www.chosun.com]. AI 문구 없음. 사용자 결정으로 넣음(개인 용도).
    extract: false,
    lists: ["https://www.chosun.com/arc/outboundfeeds/rss/category/national/?outputType=xml", "https://www.chosun.com/arc/outboundfeeds/rss/category/economy/?outputType=xml", "https://www.chosun.com/arc/outboundfeeds/rss/category/politics/?outputType=xml"],
    hosts: ["www.chosun.com", "chosun.com"], kindOf: article },
  // ---- 4차(S56-54, 11/10 NEWS-다받기-새언론사). 같은 규칙: 매체 공식 'RSS 안내' 쪽에 [사실]로 나온 피드 주소만, take 'all'·기본 켬·extract:false.
  //   이 웹 세션은 WebSearch 결과로 나온 안내 쪽을 WebFetch로 열어 확인했다(설계 3.1f 표). 피드 실물은 뉴시스·서울경제 사회 피드만 열림 [사실],
  //   매일신문은 안내 쪽만 [사실]이고 피드·기사 호스트는 배포 뒤 probe(raw·listed)로 CC가 확인했다(11/11 운영: 뉴시스 271·서울경제 146·매일신문 254건 [사실]).
  //   미디어오늘은 같이 넣었으나 그쪽 robots.txt가 `*` 묶음에 `Disallow:/rss/`를 두어(수집 결과 'robots', 0건 [사실: 11/11 CC 운영·크롬 확인]) 카탈로그에서 뺐다(S59-1).
  //   'AI 학습 금지' 문구가 있는 서울경제도 넣는다 — 11/08 사용자 결정(개인 용도)과 같은 기준.
  { key: "news-newsis", name: "뉴시스", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", on: true, sections: ["society", "economy", "politics"],
    // 안내 쪽 www.newsis.com/RSS/ [사실, 11/10]. 사회 피드 열림(RSS 2.0·description 있음·기사 링크 https://www.newsis.com/view/…) [사실].
    // 조건: 하단 '무단 전재·복사·배포 금지', 피드 안 저작권 고지 줄 [사실]. 전체 피드는 없고 속보(sokbo)는 양이 많아 사회·경제·정치만.
    extract: false,
    lists: ["https://www.newsis.com/RSS/society.xml", "https://www.newsis.com/RSS/economy.xml", "https://www.newsis.com/RSS/politics.xml"],
    hosts: ["www.newsis.com", "newsis.com"], kindOf: article },
  { key: "news-sedaily", name: "서울경제", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", on: true, sections: ["society", "economy", "politics"],
    // 안내 쪽 www.sedaily.com/rss [사실, 11/10]: '개인 이용자의 비상업적 사용에만 허용', AI 학습 금지 [사실] → 사용자 결정(11/08, 개인 용도)으로 넣음.
    // 사회 피드 열림(RSS 2.0·item 50·description 없음·기사 링크 https://www.sedaily.com/article/…) [사실].
    extract: false,
    // S69-06(실측): 기사 본문 칸 `#article-body`(흔한 본문 칸 `article-content`는 머리·요약 줄을 먼저 담아 앞부분만 남았다).
    bodyClass: /^article-body$/,
    lists: ["https://www.sedaily.com/rss/society", "https://www.sedaily.com/rss/economy", "https://www.sedaily.com/rss/politics"],
    hosts: ["www.sedaily.com", "sedaily.com"], kindOf: article },
  { key: "news-imaeil", name: "매일신문", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", on: true, sections: ["society", "economy", "politics"],
    // 대구 지역지. 안내 쪽 www.imaeil.com/rss_service [사실, 11/10]: 이용 조건 문구 없음(저작권 표기만) [사실]. 피드는 ?cate= 쿼리(allowedUrl은 호스트만 봄).
    // 기사 호스트 www.imaeil.com(/page/view/…)은 검색 결과로 본 주소 [사실], 피드 안 링크는 배포 뒤 probe로 확인.
    extract: false,
    lists: ["https://www.imaeil.com/rss?cate=society", "https://www.imaeil.com/rss?cate=economy", "https://www.imaeil.com/rss?cate=politics"],
    hosts: ["www.imaeil.com", "imaeil.com"], kindOf: article },
  { key: "news-psi", name: "PSI", group: "foreign", region: "foreign", lang: "en", mode: "rss", beat: "labor",
    extract: { version: 1 },
    lists: ["https://publicservices.international/feed.xml"], hosts: ["publicservices.international"], kindOf: article },
  { key: "news-itf", name: "ITF", group: "foreign", region: "foreign", lang: "en", mode: "rss", beat: "labor",
    extract: { version: 1 },
    lists: ["https://www.itfglobal.org/en/rss/feed"], hosts: ["www.itfglobal.org", "itfglobal.org"], kindOf: article },
  { key: "news-labourstart", name: "LabourStart(아시아)", group: "foreign", region: "foreign", lang: "en", mode: "rss", beat: "labor",
    // 링크가 남의 매체라 허용 호스트 밖 — 본문은 읽지 않고 failed/off_host(4.3절). 규칙은 판 번호만.
    // S51-9: 피드 글 링크가 모두 허용 호스트 밖이면 parseFeed가 다 빼서 기사 줄 자체가 0건이었다(probe는 off_host로 보고).
    // S57-13(11/11 사용자 '제목만이라도'): linkOut — 기사 줄은 남긴다(제목·날짜·링크). 남의 매체 글 쪽은 지금처럼 읽지 않는다.
    linkOut: true,
    extract: { version: 1 },
    lists: ["https://www.labourstart.org/rdf/labourstart.asia.rss"], hosts: ["www.labourstart.org", "labourstart.org"], kindOf: article },
  // ---- 5차(S59-1, 11/11 NEWS-못넣은곳대안 뒤처리). 11/11 15:25~15:40 CC가 크롬으로 robots.txt(`User-agent: *` 묶음)와 피드를 직접 열어 확인한 6곳 [사실].
  //   S57-13에서 구글 뉴스 매체 단위 줄로 넣었던 매체를 자기 RSS 줄로 바꿨다(구글 뉴스 길은 robots 금지 — 위 머리 주석). 키와 자리(순서)는 그대로 — 켬·끔 설정과 색이 그대로다.
  //   규칙은 4차와 같다: take 'all'·기본 켬·extract:false(수집 때 글 쪽은 읽지 않음 — 제목·소개·날짜·링크만, 11/11 '제목만이라도').
  //   매체가 'RSS 안내' 쪽을 두지 않은 피드(레디앙·철도경제신문·머니투데이)도 확인 뒤 넣는다 — 11/11 사용자 결정("ㅇㅇ").
  { key: "news-worknworld", name: "노동과세계", group: "movement", region: "domestic", lang: "ko", mode: "rss", beat: "labor", take: "all", on: true,
    // robots `/admin/`만 금지 [사실]. 피드는 https로 열림(50건) [사실], 글 링크는 http://worknworld.kctu.org/… [사실] → httpsLinks로 같은 호스트 링크만 https로 받는다.
    extract: false, httpsLinks: true,
    lists: ["https://worknworld.kctu.org/rss/allArticle.xml"], hosts: ["worknworld.kctu.org"], kindOf: article },
  { key: "news-newsmin", name: "뉴스민", group: "movement", region: "domestic", lang: "ko", mode: "rss", beat: "labor", take: "all", on: true,
    // robots `*` Allow: / [사실]. 워드프레스 피드가 쿠키 없이 열림(12건, 글 링크 https://www.newsmin.co.kr/news/숫자/) [사실: 크롬].
    // 기사 쪽은 봇 확인(쿠키 확인 뒤 넘기는 빈 쪽)이 있었다 [기록] — 서버에서 피드도 그 확인에 걸리는지는 배포 뒤 probe(raw)로 본다. 봇 확인은 풀지 않는다.
    extract: false,
    lists: ["https://www.newsmin.co.kr/news/feed/"], hosts: ["www.newsmin.co.kr", "newsmin.co.kr"], kindOf: article },
  { key: "news-redaily", name: "철도경제신문", group: "movement", region: "domestic", lang: "ko", mode: "rss", beat: "labor", take: "all", on: true,
    // robots `/admin/`만(GPTBot만 전체 금지 — 우리 이름은 `*` 묶음) [사실]. 피드 50건·글 링크 https [사실]. 유료 기사도 제목·링크는 받는다.
    extract: false,
    lists: ["https://www.redaily.co.kr/rss/allArticle.xml"], hosts: ["www.redaily.co.kr", "redaily.co.kr"], kindOf: article },
  { key: "news-laborplus", name: "참여와혁신", group: "movement", region: "domestic", lang: "ko", mode: "rss", beat: "labor", take: "all", on: true,
    // 홈 하단 공식 RSS 링크(rssIndex.html) [사실]. robots `/admin/`만 [사실]. 전체 피드 50건·글 링크 https://www.laborplus.co.kr/… [사실].
    extract: false,
    // S69-06(실측 GitHub 러너): 엔디소프트 기사 쪽. 본문 칸 `#article-view-content-div`를 고정하지 않으면 앞의 짧은 <article>(머리)에서 멈춰 앞부분만 남았다.
    bodyClass: /^article-view-content-div$/,
    lists: ["https://www.laborplus.co.kr/rss/allArticle.xml"], hosts: ["www.laborplus.co.kr", "laborplus.co.kr"], kindOf: article },
  { key: "news-redian", name: "레디앙", group: "movement", region: "domestic", lang: "ko", mode: "rss", beat: "labor", take: "all", on: true,
    // robots `/admin/`만 [사실]. 전체 피드 50건·글 링크 https [사실].
    extract: false,
    // S69-06(실측 GitHub 러너): 엔디소프트 기사 쪽. 본문 칸 `#article-view-content-div`를 고정하지 않으면 앞의 짧은 <article>(머리)에서 멈춰 앞부분만 남았다.
    bodyClass: /^article-view-content-div$/,
    lists: ["https://www.redian.org/rss/allArticle.xml"], hosts: ["www.redian.org", "redian.org"], kindOf: article },
  { key: "news-mt", name: "머니투데이", group: "movement", region: "domestic", lang: "ko", mode: "rss", take: "all", mixedAs: "economy", on: true,
    // 피드 https://rss.mt.co.kr/mt_news.xml 살아 있음, 글 링크 https://www.mt.co.kr/… [사실]. rss.mt.co.kr/robots.txt는 www.mt.co.kr의 없는 쪽(404)으로 넘긴다 [사실]:
    // 수집기는 허용 호스트(https) 안의 넘김만 따라가고, 따라간 끝이 404면 robots.txt가 없는 것(전부 허용)으로 본다(feed-fetch readRobots, 표준 RFC 9309). 하루 글이 많다(약 560건).
    extract: false,
    lists: ["https://rss.mt.co.kr/mt_news.xml"], hosts: ["rss.mt.co.kr", "www.mt.co.kr", "mt.co.kr"], kindOf: article },
  // ---- 6차(S71-70 NEWS-수집처더하기·분야, 11/26). 맨 끝 앞에 둔다(앞선 매체 키 순서·돌려쓰기 색 칸 그대로).
  { key: "news-newscham", name: "참세상", group: "movement", region: "domestic", lang: "ko", mode: "rss", beat: "labor", take: "all", on: true,
    // 민중언론(노동·사회운동 전문) → 노동 전문지처럼 거르지 않고 전부(beat labor), '언론' 탭.
    // 홈 머리 공식 피드 링크 https://newscham.net/feed/ [사실: 원문 점검 11/26 — 워드프레스 피드, application/rss+xml·글 10건·글 링크 newscham.net].
    // robots `*` 묶음은 /wp/wp-admin/만 금지 [사실]. www.newscham.net 은 러너에서 robots를 못 읽음(robots_unreachable) — 주소는 www 없는 쪽만.
    extract: false,
    lists: ["https://newscham.net/feed/"], hosts: ["newscham.net"], kindOf: article },
  { key: "news-mediatoday", name: "미디어오늘", group: "movement", region: "domestic", lang: "ko", mode: "html", take: "all", on: true,
    sections: ["politics", "economy", "society", "opinion"],
    // 피드(/rss/)는 그쪽 robots.txt가 막는다 [사실: 11/11·11/26 원문 점검 'robots'] — 우회하지 않는다. 분야 목록 쪽(/news/articleList.html)은 robots가 허용 [사실: 11/26].
    // 매체가 보이는 분야 코드 [사실: 목록 쪽 메뉴]: S1N2 정치 · S1N3 경제 · S1N4 사회(노동·언론·인권 등 하위 분야 포함) · S1N8 오피니언(사설·연재). 문화·IT/과학·세계는 읽지 않는다.
    // 목록 쪽에는 소개 글·피드 날짜가 없어 제목·주소만 받는다(받은 날로 정렬). 글 쪽은 수집 때 읽지 않는다(extract:false, 다른 종합지와 같음).
    extract: false,
    // 기사 쪽은 엔디소프트(목록 쪽 주소 꼴 articleList·articleView [사실]) — 같은 회사 쪽의 본문 칸 `#article-view-content-div`를 고정한다(S69-06 시사IN·레디앙과 같은 까닭: 앞 짧은 <article> 머리에서 멈추지 않게) [추정 — 글 쪽 칸 이름은 배포 뒤 원문 점검으로 확인].
    bodyClass: /^article-view-content-div$/,
    lists: ["https://www.mediatoday.co.kr/news/articleList.html?sc_section_code=S1N2&view_type=sm", "https://www.mediatoday.co.kr/news/articleList.html?sc_section_code=S1N3&view_type=sm",
      "https://www.mediatoday.co.kr/news/articleList.html?sc_section_code=S1N4&view_type=sm", "https://www.mediatoday.co.kr/news/articleList.html?sc_section_code=S1N8&view_type=sm"],
    hosts: ["www.mediatoday.co.kr", "mediatoday.co.kr"],
    item: /^https:\/\/(www\.)?mediatoday\.co\.kr\/news\/articleView\.html\?idxno=\d{1,9}$/,
    canon: (u) => `https://www.mediatoday.co.kr/news/articleView.html?idxno=${u.searchParams.get("idxno")}`,
    kindOf: article },
  // ---- 사설·칼럼(S69 NEWS-사설칼럼 — 맨 끝에 둔다: 앞선 매체의 키 순서·돌려쓰기 색 칸이 그대로, 사용자 11/24 "주요 신문 사설 칼럼도 추가해줘요"). region "opinion" — 화면 '사설·칼럼' 묶음.
  //   규칙은 종합지와 같다: take 'all'·기본 켬·extract:false(수집 때 글 쪽은 읽지 않음 — 제목·소개·날짜·링크만, 사람이 열 때 읽기는 다른 매체와 같다).
  //   거르기(news-rank.ts): 섹션 "opinion"은 사회 섹션과 같은 등급 2(노동 낱말이 있으면 1, 부고·운세 같은 꼬리표는 그대로 뺀다).
  //   주소는 매체 공식 RSS 안내 쪽 또는 지금 카탈로그의 같은 매체 피드 꼴에서 찾았고, 실제로 열리는지는 실측 점검(article-extract-live-check, GitHub 러너,
  //   11/24 [사실])으로 확인한 것만 남겼다: 경향·한겨레·조선·세계·한국경제 — 피드 ok, 글 3건씩 전문.
  //   뺀 것(같은 점검): 중앙(rss.joins.com)·한국일보(rss.hankooki.com) 옛 주소는 접속 안 됨, 국민일보(kmibColRss.xml)·매일경제(/rss/30500041/)는 빈 응답(0건),
  //   동아(rss.donga.com/editorials.xml)는 러너에서 확인 불가(지금 쓰는 동아 피드도 같은 러너에서 시간 초과 — 사이트가 러너 접속을 막는 것으로 보임 [추정]).
  //   서울신문·문화일보는 공식 사설 피드 주소를 찾지 못함. 새 주소를 찾으면 한 줄 더하는 작은 PR로.
  //   키는 '신문 키-opinion' — 화면 색은 같은 신문 고유색을 함께 쓴다(app/news-colors.mjs baseKey).
  { key: "news-khan-opinion", name: "경향신문 사설·칼럼", group: "movement", region: "opinion", lang: "ko", mode: "rss", take: "all", on: true, sections: ["opinion"],
    // 안내 쪽 khan.co.kr/help/help_rss.html '오피니언' [사실, 11/24 웹 확인].
    extract: false,
    lists: ["https://www.khan.co.kr/rss/rssdata/opinion_news.xml"], hosts: ["www.khan.co.kr", "khan.co.kr"], kindOf: article },
  { key: "news-hani-opinion", name: "한겨레 사설·칼럼", group: "movement", region: "opinion", lang: "ko", mode: "rss", take: "all", on: true, sections: ["opinion"],
    // 같은 매체 피드 꼴 www.hani.co.kr/rss/<섹션>/ 의 '사설·칼럼'(opinion).
    extract: false,
    lists: ["https://www.hani.co.kr/rss/opinion/"], hosts: ["www.hani.co.kr", "hani.co.kr"], kindOf: article },
  { key: "news-chosun-opinion", name: "조선일보 사설·칼럼", group: "movement", region: "opinion", lang: "ko", mode: "rss", take: "all", on: true, sections: ["opinion"],
    // 같은 매체 피드 꼴(arc outboundfeeds category)의 opinion.
    extract: false,
    lists: ["https://www.chosun.com/arc/outboundfeeds/rss/category/opinion/?outputType=xml"], hosts: ["www.chosun.com", "chosun.com"], kindOf: article },
  { key: "news-segye-opinion", name: "세계일보 사설·칼럼", group: "movement", region: "opinion", lang: "ko", mode: "rss", take: "all", on: true, sections: ["opinion"],
    // 안내 쪽 segye.com/rssInfo '오피니언' [사실, 11/24 웹 확인].
    extract: false,
    lists: ["https://www.segye.com/Articles/RSSList/segye_opinion.xml"], hosts: ["www.segye.com", "segye.com"], kindOf: article },
  { key: "news-hankyung-opinion", name: "한국경제 사설·칼럼", group: "movement", region: "opinion", lang: "ko", mode: "rss", take: "all", on: true, sections: ["opinion"],
    // 같은 매체 피드 꼴 hankyung.com/feed/<섹션>의 opinion.
    extract: false,
    lists: ["https://www.hankyung.com/feed/opinion"], hosts: ["www.hankyung.com", "hankyung.com"], kindOf: article },
  // ---- 주제 묶음·양질 블로그(NEWS-수집처늘리기, 사용자 요청 2026-11-28: AI 코딩·축구 전술·사회·정치 양질 글, 언론사가 아닌 블로그·뉴스레터도). 맨 끝에 둔다(앞선 매체 키 순서·돌려쓰기 색 칸 그대로).
  //   넣은 기준: 자기 RSS/Atom이 있고, 운영과 같은 robots 판정으로 허용되고, 무료로 읽히는 곳만 — 원문 점검(article-extract-live-check '새 수집처 후보', GitHub 러너, 11/28 [사실]).
  //   뺀 곳·까닭(robots 금지·접속 거절·피드 없음·유료)은 PR #3285 본문 표와 설계 news-clipping.md 3.4절.
  //   규칙은 사설·칼럼과 같다: take 'all'·기본 켬·extract:false(수집 때 글 쪽은 읽지 않음 — 피드의 제목·소개·날짜·링크, 피드에 전문이 있으면 그것만).
  //   외국어 글은 지금처럼 제목·소개만 한국어로(제목 번역 묶음, 하루 상한 그대로), 전문 번역은 사람이 [번역]을 누를 때만.
  //   daily: 하루(서울 날짜)에 새로 받는 글 수 상한(news-feed runMedia dailyRoom) — 양 많은 피드가 하루 목록·제목 번역 몫을 덮지 않게.
  // AI 코딩(region·beat "tech") — 거르지 않고 받되 등급 3(노동·사회 기사 뒤), 분야 칸 비움(news-rank.ts).
  { key: "news-simonwillison", name: "Simon Willison", group: "foreign", region: "tech", beat: "tech", lang: "en", mode: "rss", take: "all", on: true, daily: 6,
    // Atom(글·링크·인용 모두) [사실, 11/28 점검: 30건·최근 3일 6건, 링크 simonwillison.net]. robots 허용 [사실].
    extract: false, lists: ["https://simonwillison.net/atom/everything/"], hosts: ["simonwillison.net"], kindOf: article },
  { key: "news-lucumr", name: "Armin Ronacher", group: "foreign", region: "tech", beat: "tech", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 개인 블로그(에이전트 코딩 글) Atom [사실, 11/28: 10건·전문, 최근 30일 3건].
    extract: false, lists: ["https://lucumr.pocoo.org/feed.atom"], hosts: ["lucumr.pocoo.org"], kindOf: article },
  { key: "news-mitchellh", name: "Mitchell Hashimoto", group: "foreign", region: "tech", beat: "tech", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 개인 블로그 RSS [사실, 11/28: 55건(받는 것 50)·최근 30일 1건].
    extract: false, lists: ["https://mitchellh.com/feed.xml"], hosts: ["mitchellh.com"], kindOf: article },
  { key: "news-addyosmani", name: "Addy Osmani", group: "foreign", region: "tech", beat: "tech", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 개인 블로그 RSS [사실, 11/28: 10건, 에이전트 코딩 글]. 피드 날짜를 못 읽어 최근 글 수는 0으로 나옴 — 날짜 없는 글은 받은 날로 정렬된다.
    //   Substack(addyo.substack.com)은 robots 금지 [사실] — 넣지 않음.
    extract: false, lists: ["https://addyosmani.com/rss.xml"], hosts: ["addyosmani.com"], kindOf: article },
  { key: "news-harperreed", name: "Harper Reed", group: "foreign", region: "tech", beat: "tech", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 개인 블로그 RSS [사실, 11/28: 20건, 최근 30일 0건 — 글이 드묾].
    extract: false, lists: ["https://harper.blog/index.xml"], hosts: ["harper.blog"], kindOf: article },
  { key: "news-martinfowler", name: "Martin Fowler", group: "foreign", region: "tech", beat: "tech", lang: "en", mode: "rss", take: "all", on: true, daily: 4,
    // 사이트 Atom(생성형 AI·코딩 글 연재 포함) [사실, 11/28: 30건·전문 29, 최근 30일 10건].
    extract: false, lists: ["https://martinfowler.com/feed.atom"], hosts: ["martinfowler.com"], kindOf: article },
  { key: "news-latentspace", name: "Latent Space", group: "foreign", region: "tech", beat: "tech", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // AI 엔지니어 뉴스레터(Substack 자기 도메인 latent.space) [사실, 11/28 2차: 20건·전문, 최근 3일 4건]. www.latent.space는 러너에서 robots를 못 읽음 — www 없는 주소만.
    extract: false, lists: ["https://latent.space/feed"], hosts: ["latent.space"], kindOf: article },
  { key: "news-steipete", name: "Peter Steinberger", group: "foreign", region: "tech", beat: "tech", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 개인 블로그(에이전트 코딩 글) RSS [사실, 11/28 2차: 107건(받는 것 50)]. 피드 날짜를 못 읽어 최근 글 수 0 — 받은 날로 정렬.
    extract: false, lists: ["https://steipete.me/rss.xml"], hosts: ["steipete.me"], kindOf: article },
  { key: "news-geeknews", name: "GeekNews", group: "movement", region: "tech", beat: "tech", lang: "ko", mode: "rss", take: "all", on: true, daily: 6,
    // 한국어 개발 소식 모음. news.hada.io/rss/news는 피드버너로 넘긴다(러너 결과 redirect_outside) [사실] → 넘긴 끝 주소를 바로 읽는다(2차: 20건, 글 링크 news.hada.io).
    //   한국어라 제목 번역 없음. 양이 많아 하루 6건.
    extract: false, lists: ["https://feeds.feedburner.com/geeknews-feed"], hosts: ["feeds.feedburner.com", "news.hada.io"], kindOf: article },
  // 축구 전술·아스날(region·beat "football") — 종합지의 '스포츠·축구 빼기'는 이 묶음에 쓰지 않는다(news-rank.ts).
  { key: "news-arseblog", name: "Arseblog", group: "foreign", region: "football", beat: "football", lang: "en", mode: "rss", take: "all", on: true, daily: 4,
    // 아스날 블로그 RSS [사실, 11/28: 20건·전문, 최근 3일 5건].
    extract: false, lists: ["https://arseblog.com/feed/"], hosts: ["arseblog.com"], kindOf: article },
  { key: "news-arseblognews", name: "Arseblog News", group: "foreign", region: "football", beat: "football", lang: "en", mode: "rss", take: "all", on: true, daily: 5,
    // 아스날 소식·경기 평 RSS [사실, 11/28: 20건·전문, 최근 3일 9건].
    extract: false, lists: ["https://arseblog.news/feed/"], hosts: ["arseblog.news"], kindOf: article },
  { key: "news-spielverlagerung", name: "Spielverlagerung", group: "foreign", region: "football", beat: "football", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 전술 분석 RSS [사실, 11/28: 25건·전문]. 최근 30일 글 0건(드물게 올림) — 글이 올라오면 받는다.
    extract: false, lists: ["https://spielverlagerung.com/feed/"], hosts: ["spielverlagerung.com"], kindOf: article },
  { key: "news-mastermind", name: "The Mastermind", group: "foreign", region: "football", beat: "football", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 전술 분석 RSS [사실, 11/28: 8건, 최근 30일 8건].
    extract: false, lists: ["https://themastermindsite.com/feed/"], hosts: ["themastermindsite.com"], kindOf: article },
  { key: "news-analyticsfc", name: "Analytics FC", group: "foreign", region: "football", beat: "football", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 축구 데이터 분석 블로그 RSS [사실, 11/28 2차: 10건·전문, 최근 30일 1건].
    extract: false, lists: ["https://analyticsfc.co.uk/feed/"], hosts: ["analyticsfc.co.uk"], kindOf: article },
  // 사회·정치·경제 양질 글 — 국내는 '사설·칼럼' 묶음(region opinion), 외국은 '언론 국제'(region foreign). 둘 다 섹션 opinion(등급 2, 분야 칼럼·사설).
  { key: "news-slownews", name: "슬로우뉴스", group: "movement", region: "opinion", lang: "ko", mode: "rss", take: "all", on: true, sections: ["opinion"], daily: 8,
    // 워드프레스 피드 [사실, 11/28: 20건·전문, 최근 3일 11건]. robots 허용 [사실].
    extract: false, lists: ["https://slownews.kr/feed"], hosts: ["slownews.kr"], kindOf: article },
  { key: "news-guardian-opinion", name: "The Guardian 칼럼", group: "foreign", region: "foreign", lang: "en", mode: "rss", take: "all", on: true, sections: ["opinion"], daily: 6,
    // 의견(commentisfree) 섹션 RSS [사실, 11/28: 32건·최근 3일 21건 — 많아서 하루 6건]. 무료.
    extract: false, lists: ["https://www.theguardian.com/uk/commentisfree/rss"], hosts: ["www.theguardian.com", "theguardian.com"], kindOf: article },
  { key: "news-noahpinion", name: "Noahpinion", group: "foreign", region: "foreign", lang: "en", mode: "rss", take: "all", on: true, sections: ["opinion"], daily: 3,
    // 경제 뉴스레터(Substack 자기 도메인) [사실, 11/28: 20건·최근 30일 18건]. 대부분 무료, 일부 유료 글은 피드에 앞부분만 [추정] — 유료벽은 넘지 않는다.
    extract: false, lists: ["https://www.noahpinion.blog/feed"], hosts: ["www.noahpinion.blog", "noahpinion.blog"], kindOf: article },
  { key: "news-lpeproject", name: "LPE Project", group: "foreign", region: "foreign", lang: "en", mode: "rss", take: "all", on: true, sections: ["opinion"], daily: 3,
    // 법·정치경제 블로그 RSS [사실, 11/28: 10건·전문, 최근 30일 10건].
    extract: false, lists: ["https://lpeproject.org/feed/"], hosts: ["lpeproject.org"], kindOf: article },
  { key: "news-opendemocracy", name: "openDemocracy", group: "foreign", region: "foreign", lang: "en", mode: "rss", take: "all", on: true, sections: ["opinion"], daily: 4,
    // 홈 머리 피드 링크 /rss/ [사실, 11/28 2차: 15건·전문, 최근 3일 6건].
    extract: false, lists: ["https://www.opendemocracy.net/rss/"], hosts: ["www.opendemocracy.net", "opendemocracy.net"], kindOf: article },
  { key: "news-phenomenalworld", name: "Phenomenal World", group: "foreign", region: "foreign", lang: "en", mode: "rss", take: "all", on: true, sections: ["opinion"], daily: 3,
    // 정치경제 분석 RSS [사실, 11/28 2차: 24건·전문, 최근 30일 8건]. www 주소는 러너에서 robots를 못 읽음 — www 없는 주소만.
    extract: false, lists: ["https://phenomenalworld.org/feed/"], hosts: ["phenomenalworld.org"], kindOf: article },
  { key: "news-nlr-sidecar", name: "NLR Sidecar", group: "foreign", region: "foreign", lang: "en", mode: "rss", take: "all", on: true, sections: ["opinion"], daily: 3,
    // New Left Review의 무료 블로그(Sidecar) 피드 [사실, 11/28 2차: 30건, 최근 30일 13건, 글 주소 /sidecar/posts/…]. 본지 피드(/feed)는 유료 호 글이라 넣지 않음.
    extract: false, lists: ["https://newleftreview.org/sidecar/feed"], hosts: ["newleftreview.org"], kindOf: article },
  // ---- 읽을 거리 큐레이션(READ-큐레이션, 사용자 2026-12-04: 취미·문화·역사·운동사 글). 맨 끝에 둔다(앞선 매체 키 순서·돌려쓰기 색 칸 그대로).
  //   확인: 원문 점검(article-extract-live-check '새 수집처 후보', GitHub 러너, 운영과 같은 robots 판정, 12/04 1·2차) — 열리고 robots가 허용하고 무료로 읽히고 최근 글이 있는 곳만. 뺀 곳·까닭은 PR 본문 표.
  //   규칙은 앞 주제 묶음과 같다: take 'all'·기본 켬·extract:false(글 쪽은 수집 때 읽지 않음), 외국어는 제목·소개만 한국어로, daily = 하루 새로 받는 글 수 상한.
  //   region life·culture·history는 beat "leisure"(거르지 않고 받음·등급 3·분야 칸 비움). 추천 재료는 업무 묶음과 따로 읽는다(read-rank.ts READS_LEISURE_KEYS).
  // 취미·생활(식물·요리·인테리어·남성 패션) — region "life"
  { key: "news-gqkorea", style: true, name: "GQ 코리아", group: "movement", region: "life", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 4,
    // 남성 패션·라이프스타일 매거진 RSS [사실, 12/04: 10건·전문 9, 최근 3일 10건].
    extract: false, lists: ["https://www.gqkorea.co.kr/feed/"], hosts: ["www.gqkorea.co.kr", "gqkorea.co.kr"], kindOf: article },
  { key: "news-putthison", style: true, name: "Put This On", group: "foreign", region: "life", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 클래식 남성복 블로그 RSS [사실, 12/04: 10건·전문, 최근 30일 9건].
    extract: false, lists: ["https://www.putthison.com/rss"], hosts: ["www.putthison.com", "putthison.com"], kindOf: article },
  { key: "news-permanentstyle", style: true, name: "Permanent Style", group: "foreign", region: "life", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 남성 스타일·테일러링 RSS [사실, 12/04: 10건·전문, 최근 30일 10건].
    extract: false, lists: ["https://www.permanentstyle.com/feed"], hosts: ["www.permanentstyle.com", "permanentstyle.com"], kindOf: article },
  { key: "news-heddels", style: true, name: "Heddels", group: "foreign", region: "life", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 데님·워크웨어 매체 RSS [사실, 12/04: 10건, 최근 30일 10건].
    extract: false, lists: ["https://www.heddels.com/feed/"], hosts: ["www.heddels.com", "heddels.com"], kindOf: article },
  { key: "news-ivystyle", style: true, name: "Ivy Style", group: "foreign", region: "life", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 아이비·프레피 스타일 블로그 RSS [사실, 12/04: 8건, 최근 30일 6건].
    extract: false, lists: ["https://www.ivy-style.com/feed"], hosts: ["www.ivy-style.com", "ivy-style.com"], kindOf: article },
  { key: "news-dieworkwear", style: true, name: "Die, Workwear!", group: "foreign", region: "life", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 남성복·워크웨어 블로그 RSS [사실, 12/04: 10건, 최근 30일 2건 — 글이 드묾]. 글 링크 호스트 하나가 다른 주소(oxs…myftpupload.com)로 적힌 줄은 허용 호스트 밖이라 받지 않는다..
    extract: false, lists: ["https://dieworkwear.com/feed/"], hosts: ["dieworkwear.com"], kindOf: article },
  { key: "news-dezeen-interiors", name: "Dezeen 인테리어", group: "foreign", region: "life", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 인테리어 섹션 RSS [사실, 12/04: 50건·전문, 최근 30일 28건].
    extract: false, lists: ["https://www.dezeen.com/interiors/feed/"], hosts: ["www.dezeen.com", "dezeen.com"], kindOf: article },
  { key: "news-designmilk", name: "Design Milk", group: "foreign", region: "life", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 디자인·인테리어 RSS [사실, 12/04: 12건·전문, 최근 30일 12건].
    extract: false, lists: ["https://design-milk.com/feed/"], hosts: ["design-milk.com"], kindOf: article },
  { key: "news-guardian-gardens", name: "The Guardian 정원", group: "foreign", region: "life", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 식물·원예(정원) 섹션 RSS [사실, 12/04: 20건, 최근 30일 17건]. 무료..
    extract: false, lists: ["https://www.theguardian.com/lifeandstyle/gardens/rss"], hosts: ["www.theguardian.com", "theguardian.com"], kindOf: article },
  { key: "news-guardian-food", name: "The Guardian 음식", group: "foreign", region: "life", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 요리·음식 섹션 RSS [사실, 12/04: 29건, 최근 30일 21건]. 무료..
    extract: false, lists: ["https://www.theguardian.com/food/rss"], hosts: ["www.theguardian.com", "theguardian.com"], kindOf: article },
  { key: "news-bonappetit", name: "Bon Appétit", group: "foreign", region: "life", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 요리 매거진 RSS [사실, 12/04: 30건, 최근 3일 27건 — 많아서 하루 3건]. 일부 유료 글은 앞부분만 [추정] — 유료벽은 넘지 않는다..
    extract: false, lists: ["https://www.bonappetit.com/feed/rss"], hosts: ["www.bonappetit.com", "bonappetit.com"], kindOf: article },
  { key: "news-saveur", name: "Saveur", group: "foreign", region: "life", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 요리·음식 문화 RSS [사실, 12/04: 11건·전문, 최근 30일 9건].
    extract: false, lists: ["https://www.saveur.com/feed/"], hosts: ["www.saveur.com", "saveur.com"], kindOf: article },
  // 책·문화(서평·문학·영화·음악 비평) — region "culture"
  { key: "news-parisreview", name: "The Paris Review Daily", group: "foreign", region: "culture", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 문학 계간지의 블로그(에세이·서평) RSS [사실, 12/04: 10건·전문, 최근 30일 10건].
    extract: false, lists: ["https://www.theparisreview.org/blog/feed/"], hosts: ["www.theparisreview.org", "theparisreview.org"], kindOf: article },
  { key: "news-lithub", name: "Literary Hub", group: "foreign", region: "culture", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 4,
    // 책·문학 에세이·서평 모음 RSS [사실, 12/04: 10건·전문, 최근 3일 10건].
    extract: false, lists: ["https://lithub.com/feed/"], hosts: ["lithub.com"], kindOf: article },
  { key: "news-electricliterature", name: "Electric Literature", group: "foreign", region: "culture", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 문학 비평·에세이 RSS [사실, 12/04: 10건·전문, 최근 30일 10건].
    extract: false, lists: ["https://electricliterature.com/feed/"], hosts: ["electricliterature.com"], kindOf: article },
  { key: "news-wwb", name: "Words Without Borders", group: "foreign", region: "culture", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 번역 문학·세계 문학 소개 RSS [사실, 12/04: 10건·전문, 최근 30일 10건].
    extract: false, lists: ["https://wordswithoutborders.org/feed"], hosts: ["wordswithoutborders.org"], kindOf: article },
  { key: "news-guardian-books", name: "The Guardian 책", group: "foreign", region: "culture", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 책·서평 섹션 RSS [사실, 12/04: 28건, 최근 30일 23건]. 무료..
    extract: false, lists: ["https://www.theguardian.com/books/rss"], hosts: ["www.theguardian.com", "theguardian.com"], kindOf: article },
  { key: "news-guardian-film", name: "The Guardian 영화", group: "foreign", region: "culture", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 영화 평론·기사 섹션 RSS [사실, 12/04: 29건, 최근 30일 27건]. 무료..
    extract: false, lists: ["https://www.theguardian.com/film/rss"], hosts: ["www.theguardian.com", "theguardian.com"], kindOf: article },
  { key: "news-guardian-music", name: "The Guardian 음악", group: "foreign", region: "culture", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 음악 평론·기사 섹션 RSS [사실, 12/04: 26건, 최근 30일 25건]. 무료..
    extract: false, lists: ["https://www.theguardian.com/music/rss"], hosts: ["www.theguardian.com", "theguardian.com"], kindOf: article },
  { key: "news-pitchfork", name: "Pitchfork 앨범 리뷰", group: "foreign", region: "culture", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 앨범 리뷰 RSS [사실, 12/04: 29건, 최근 30일 29건 — 많아서 하루 3건].
    extract: false, lists: ["https://pitchfork.com/feed/feed-album-reviews/rss"], hosts: ["pitchfork.com"], kindOf: article },
  { key: "news-quietus", name: "The Quietus", group: "foreign", region: "culture", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 음악 평론·에세이 RSS [사실, 12/04: 32건, 최근 30일 32건].
    extract: false, lists: ["https://thequietus.com/feed"], hosts: ["thequietus.com"], kindOf: article },
  { key: "news-bandcampdaily", name: "Bandcamp Daily", group: "foreign", region: "culture", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 음악 기사·리뷰 RSS [사실, 12/04: 38건, 최근 30일 38건].
    extract: false, lists: ["https://daily.bandcamp.com/feed"], hosts: ["daily.bandcamp.com"], kindOf: article },
  { key: "news-mubi", name: "MUBI Notebook", group: "foreign", region: "culture", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 영화 비평 블로그 Atom [사실, 12/04: 24건·전문, 최근 30일 24건].
    extract: false, lists: ["https://mubi.com/notebook/posts.atom"], hosts: ["mubi.com"], kindOf: article },
  { key: "news-letterboxd", name: "Letterboxd Journal", group: "foreign", region: "culture", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 영화 기사·인터뷰·목록 RSS [사실, 12/04: 50건, 최근 30일 20건].
    extract: false, lists: ["https://letterboxd.com/journal/rss/"], hosts: ["letterboxd.com"], kindOf: article },
  { key: "news-filmcomment", name: "Film Comment", group: "foreign", region: "culture", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 영화 비평 잡지 RSS [사실, 12/04: 100건(받는 것 50), 최근 30일 3건 — 글이 드묾].
    extract: false, lists: ["https://www.filmcomment.com/feed/"], hosts: ["www.filmcomment.com", "filmcomment.com"], kindOf: article },
  { key: "news-khan-culture", name: "경향신문 문화", group: "movement", region: "culture", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 4,
    // 문화 섹션(책·영화·공연·미술 포함) RSS [사실, 12/04: 50건, 분류 '책' 12건 포함, 최근 3일 50건]. 한국어라 제목 번역 없음..
    extract: false, lists: ["https://www.khan.co.kr/rss/rssdata/culture_news.xml"], hosts: ["www.khan.co.kr", "khan.co.kr"], kindOf: article },
  { key: "news-idology", name: "아이돌로지", group: "movement", region: "culture", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 2,
    // 대중음악 평론 웹진 RSS [사실, 12/04: 10건, 최근 30일 6건]. 한국어..
    extract: false, lists: ["https://idology.kr/feed"], hosts: ["idology.kr"], kindOf: article },
  // 역사(한국 밖 세계사·동아시아사·노동·사회주의 운동사 포함) — region "history"
  { key: "news-smithsonian-history", name: "Smithsonian Magazine 역사", group: "foreign", region: "history", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 세계사·미국사 RSS [사실, 12/04: 21건, 최근 30일 13건].
    extract: false, lists: ["https://www.smithsonianmag.com/rss/history/"], hosts: ["www.smithsonianmag.com", "smithsonianmag.com"], kindOf: article },
  { key: "news-publicdomainreview", name: "The Public Domain Review", group: "foreign", region: "history", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 역사·문화사 에세이와 자료 RSS [사실, 12/04: 100건(받는 것 50), 최근 30일 10건].
    extract: false, lists: ["https://publicdomainreview.org/rss.xml"], hosts: ["publicdomainreview.org"], kindOf: article },
  { key: "news-jstordaily", name: "JSTOR Daily", group: "foreign", region: "history", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 학술 연구에 기댄 인문·역사 기사 RSS [사실, 12/04: 10건·전문, 최근 30일 10건].
    extract: false, lists: ["https://daily.jstor.org/feed/"], hosts: ["daily.jstor.org"], kindOf: article },
  { key: "news-medievalists", name: "Medievalists.net", group: "foreign", region: "history", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 유럽 중세사 RSS [사실, 12/04: 10건, 최근 30일 10건].
    extract: false, lists: ["https://www.medievalists.net/feed/"], hosts: ["www.medievalists.net", "medievalists.net"], kindOf: article },
  { key: "news-ageofrevolutions", name: "Age of Revolutions", group: "foreign", region: "history", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 혁명기(18~19세기 대서양 세계) 학술 블로그 RSS [사실, 12/04: 10건·전문, 최근 30일 6건].
    extract: false, lists: ["https://ageofrevolutions.com/feed/"], hosts: ["ageofrevolutions.com"], kindOf: article },
  { key: "news-historyextra", name: "History Extra", group: "foreign", region: "history", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 3,
    // 역사 잡지(영국 BBC History) RSS [사실, 12/04: 10건, 최근 3일 10건]. 일부 유료 글은 앞부분만 [추정]..
    extract: false, lists: ["https://www.historyextra.com/feed/"], hosts: ["www.historyextra.com", "historyextra.com"], kindOf: article },
  { key: "news-chinaheritage", name: "China Heritage", group: "foreign", region: "history", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 중국 근현대사·사상사 저널 RSS [사실, 12/04: 6건, 최근 30일 6건].
    extract: false, lists: ["https://chinaheritage.net/feed/"], hosts: ["chinaheritage.net"], kindOf: article },
  { key: "news-historyworkshop", name: "History Workshop", group: "foreign", region: "history", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 사회사·노동사 학술 블로그 RSS [사실, 12/04: 5건, 최근 30일 5건].
    extract: false, lists: ["https://www.historyworkshop.org.uk/feed/"], hosts: ["www.historyworkshop.org.uk", "historyworkshop.org.uk"], kindOf: article },
  { key: "news-sslh", name: "Society for the Study of Labour History", group: "foreign", region: "history", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 영국 노동사 학회 RSS [사실, 12/04: 5건, 최근 30일 5건].
    extract: false, lists: ["https://sslh.org.uk/feed/"], hosts: ["sslh.org.uk"], kindOf: article },
  { key: "news-madeinchina", name: "Made in China Journal", group: "foreign", region: "history", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 중국 노동·사회운동 연구 RSS [사실, 12/04: 10건·전문, 최근 30일 5건].
    extract: false, lists: ["https://madeinchinajournal.com/feed/"], hosts: ["madeinchinajournal.com"], kindOf: article },
  { key: "news-monthlyreview", name: "Monthly Review", group: "foreign", region: "history", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 마르크스주의 학술지·사회주의 운동사 논의 RSS [사실, 12/04: 10건·전문, 최근 30일 5건].
    extract: false, lists: ["https://monthlyreview.org/feed/"], hosts: ["monthlyreview.org"], kindOf: article },
  { key: "news-historicalmaterialism", name: "Historical Materialism", group: "foreign", region: "history", beat: "leisure", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 사회주의·마르크스주의 학술지 블로그·서평 RSS [사실, 12/04: 12건·전문, 최근 30일 3건].
    extract: false, lists: ["https://www.historicalmaterialism.org/feed/"], hosts: ["www.historicalmaterialism.org", "historicalmaterialism.org"], kindOf: article },
  // AI 코딩(비개발자 개발·바이브 코딩) — region "tech"
  { key: "news-oneusefulthing", name: "One Useful Thing", group: "foreign", region: "tech", beat: "tech", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // AI를 일에 쓰는 법(비개발자 대상) 뉴스레터 RSS [사실, 12/04: 20건·전문, 최근 30일 2건].
    extract: false, lists: ["https://www.oneusefulthing.org/feed"], hosts: ["www.oneusefulthing.org", "oneusefulthing.org"], kindOf: article },
  { key: "news-registerspill", name: "Register Spill", group: "foreign", region: "tech", beat: "tech", lang: "en", mode: "rss", take: "all", on: true, daily: 2,
    // 에이전트 코딩 에세이 뉴스레터 RSS [사실, 12/04: 20건·전문, 최근 30일 3건].
    extract: false, lists: ["https://registerspill.thorstenball.com/feed"], hosts: ["registerspill.thorstenball.com"], kindOf: article },
  // 축구 — region "football"
  { key: "news-guardian-football", name: "The Guardian 축구", group: "foreign", region: "football", beat: "football", lang: "en", mode: "rss", take: "all", on: true, daily: 4,
    // 축구 섹션 RSS [사실, 12/04: 62건(받는 것 50), 최근 3일 24건 — 많아서 하루 4건]. 무료..
    extract: false, lists: ["https://www.theguardian.com/football/rss"], hosts: ["www.theguardian.com", "theguardian.com"], kindOf: article },
  // ---- 한국어 매체 더하기(READ-한국어매체, 사용자 2026-12-05 "한국어 매체도 좀 더 찾아봐"). 확인: 원문 점검(12/05 1~3차, 운영과 같은 robots 판정) — 열리고 robots 허용·최근 글 있는 곳만. 뺀 곳·까닭은 docs/design/news-clipping.md 3.6절.
  //   규칙은 앞 큐레이션 묶음과 같다(beat leisure·take all·기본 켬·extract:false). 한국어라 제목·소개 번역을 부르지 않는다(lang ko).
  // 취미·생활 — region "life"
  { key: "news-vogue-kr", style: true, name: "보그 코리아", group: "movement", region: "life", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 3,
    // 패션·뷰티·라이프스타일 매거진 RSS [사실, 12/05 러너 확인: 10건·전문 10, 최근 3일 10건]. 한국어라 제목 번역 없음.
    extract: false, lists: ["https://www.vogue.co.kr/feed/"], hosts: ["www.vogue.co.kr", "vogue.co.kr"], kindOf: article },
  { key: "news-wkorea", style: true, name: "W 코리아", group: "movement", region: "life", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 3,
    // 패션·문화·인테리어 매거진 RSS [사실, 12/05 러너 확인: 10건·전문 10, 최근 3일 10건]. 한국어라 제목 번역 없음.
    extract: false, lists: ["https://www.wkorea.com/feed/"], hosts: ["www.wkorea.com", "wkorea.com"], kindOf: article },
  { key: "news-allurekorea", style: true, name: "얼루어 코리아", group: "movement", region: "life", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 2,
    // 뷰티·라이프스타일 매거진 RSS [사실, 12/05 러너 확인: 10건·전문 10, 최근 3일 10건]. 한국어라 제목 번역 없음.
    extract: false, lists: ["https://www.allurekorea.com/feed/"], hosts: ["www.allurekorea.com", "allurekorea.com"], kindOf: article },
  { key: "news-maisonkorea", name: "메종 코리아", group: "movement", region: "life", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 3,
    // 인테리어·미술·디자인 매거진 RSS [사실, 12/05 러너 확인: 12건·전문 12, 최근 3일 4건, 경로 인테리어·미술디자인·스타일]. 한국어라 제목 번역 없음.
    extract: false, lists: ["https://www.maisonkorea.com/feed/"], hosts: ["www.maisonkorea.com", "maisonkorea.com"], kindOf: article },
  { key: "news-noblesse", style: true, name: "노블레스", group: "movement", region: "life", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 2,
    // 라이프스타일·시계·미식·여행 매거진 RSS [사실, 12/05 러너 확인: 10건·전문 10, 최근 3일 9건]. 한국어라 제목 번역 없음.
    extract: false, lists: ["https://noblesse.com/feed/"], hosts: ["noblesse.com", "www.noblesse.com"], kindOf: article },
  // 책·문화 — region "culture"
  { key: "news-readersnews", name: "독서신문", group: "movement", region: "culture", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 3,
    // 책·출판 전문지 RSS [사실, 12/05 러너 확인: 50건, 최근 30일 50건·3일 10건, 소개만(전문 아님)]. 한국어라 제목 번역 없음.
    extract: false, lists: ["https://www.readersnews.com/rss/allArticle.xml"], hosts: ["www.readersnews.com", "readersnews.com"], kindOf: article },
  { key: "news-mhns", name: "문화뉴스", group: "movement", region: "culture", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 3,
    // 공연·전시·영화·책 문화 전문지 RSS [사실, 12/05 러너 확인: 50건·전문 50, 최근 3일 50건 — 많아서 하루 3건]. 한국어라 제목 번역 없음.
    extract: false, lists: ["https://www.mhns.co.kr/rss/allArticle.xml"], hosts: ["www.mhns.co.kr", "mhns.co.kr"], kindOf: article },
  { key: "news-chosun-culture", name: "조선일보 문화·생활", group: "movement", region: "culture", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 3,
    // 문화·생활 섹션 RSS [사실, 12/05 러너 확인: 100건(받는 것 50), 경로 책 19·문화 19·공연 3, 최근 3일 43건 — 많아서 하루 3건]. 한국어라 제목 번역 없음. 주소의 쿼리는 기존 조선일보 줄과 같다.
    extract: false, lists: ["https://www.chosun.com/arc/outboundfeeds/rss/category/culture-life/?outputType=xml"], hosts: ["www.chosun.com", "chosun.com"], kindOf: article },
  { key: "news-yna-culture", name: "연합뉴스 문화", group: "movement", region: "culture", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 3,
    // 문화 섹션 통신 RSS [사실, 12/05 러너 확인: 120건(받는 것 50), 최근 3일 50건 — 많아서 하루 3건]. 한국어라 제목 번역 없음.
    extract: false, lists: ["https://www.yna.co.kr/rss/culture.xml"], hosts: ["www.yna.co.kr", "yna.co.kr", "m.yna.co.kr"], kindOf: article },
  { key: "news-segye-culture", name: "세계일보 문화", group: "movement", region: "culture", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 2,
    // 문화 섹션 RSS [사실, 12/05 러너 확인: 20건, 최근 3일 20건]. 한국어라 제목 번역 없음.
    extract: false, lists: ["https://www.segye.com/Articles/RSSList/segye_culture.xml"], hosts: ["www.segye.com", "segye.com"], kindOf: article },
  // ---- 옷차림 글(옷장 스타일, 설계 docs/design/wardrobe-style.md 3절 — 매체마다 robots·이용 조건·주기 표). 피드가 열리는 것은 2026-12-25 웹 읽기 도구로 확인 [사실],
  //   운영 수집기에서 열리는지는 배포 뒤 probe로 본다. 옷차림 글만 받고(only) 본문은 두지 않는다(brief). 묶음은 '취미·생활' 그대로(새 묶음 없음).
  { key: "news-esquire-kr", name: "에스콰이어 코리아", group: "movement", region: "life", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 2, style: true, only: "style", brief: true,
    // 남성 잡지, 주 65개 가운데 패션 18개쯤. RSS 안내: 개인 구독 이용.
    extract: false, lists: ["https://www.esquirekorea.co.kr/rss?days=7"], hosts: ["www.esquirekorea.co.kr", "esquirekorea.co.kr"], kindOf: article },
  { key: "news-the-edit", name: "디에디트", group: "movement", region: "life", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 1, style: true, only: "style", brief: true,
    // 생활 매거진, 주 4~5개.
    extract: false, lists: ["https://the-edit.co.kr/feed"], hosts: ["the-edit.co.kr", "www.the-edit.co.kr"], kindOf: article },
  { key: "news-arena-kr", name: "아레나 코리아", group: "movement", region: "life", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 1, style: true, only: "style", brief: true,
    // 남성 잡지, 주 25개쯤(화보 제목이 많음).
    extract: false, lists: ["https://www.arenakorea.com/rss/allArticle.xml"], hosts: ["www.arenakorea.com", "arenakorea.com"], kindOf: article },
  { key: "news-bazaar-kr", name: "하퍼스 바자 코리아", group: "movement", region: "life", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 2, style: true, only: "style", brief: true,
    // 패션 잡지, 주 72개쯤. RSS 안내: 개인 구독 이용.
    extract: false, lists: ["https://www.harpersbazaar.co.kr/rss?days=7"], hosts: ["www.harpersbazaar.co.kr", "harpersbazaar.co.kr"], kindOf: article },
  { key: "news-elle-kr", name: "엘르 코리아", group: "movement", region: "life", beat: "leisure", lang: "ko", mode: "rss", take: "all", on: true, daily: 2, style: true, only: "style", brief: true,
    // 패션 잡지, 주 62개쯤. 글 링크가 절대 주소인지는 못 봄 [추정] — 0건이면 probe의 raw·listed부터 본다.
    extract: false, lists: ["https://www.elle.co.kr/rss?days=7"], hosts: ["www.elle.co.kr", "elle.co.kr"], kindOf: article },
] as NewsSource[]);

export const NEWS_SOURCE_KEYS: readonly string[] = Object.freeze(NEWS_CATALOG.map((s) => s.key));
// 옷장 스타일 재료로 읽는 매체 키.
export const STYLE_SOURCE_KEYS: readonly string[] = Object.freeze(NEWS_CATALOG.filter((s) => s.style === true).map((s) => s.key));
export const BRIEF_SUMMARY_CHARS = 200;
// 주제 묶음 매체 키(카탈로그 차례, 중복 없음). catalog를 넘기면 그 목록에서 같은 규칙으로 고른다(시험·소급 스크립트).
export function newsTopicKeys(catalog: readonly { key: string; region: string }[] = NEWS_CATALOG): string[] {
  return [...new Set(catalog.filter((s) => isNewsTopicRegion(s.region)).map((s) => s.key))];
}
export function newsSourceByKey(key: unknown): NewsSource | null {
  return typeof key === "string" ? NEWS_CATALOG.find((s) => s.key === key) ?? null : null;
}
export function publicNewsCatalog() {
  return NEWS_CATALOG.map((s) => ({ key: s.key, name: s.name, region: s.region, lang: s.lang, on: s.on === true }));
}

// 키워드 글자 맞추기(AI 없이 글자 일치, 대소문자·앞뒤 공백 무시): 제목+소개에 키워드 낱말이 글자 그대로 들어 있으면 그 낱말.
// 쓰는 곳: take=keywords 매체의 글 거르기, 받은 글의 키워드 표시(news-feed runMedia·runKeywords, S59-1 — 키워드 찾기는 이것뿐이다).
export function matchedKeywords(text: string, words: readonly string[]): string[] {
  const hay = text.toLowerCase();
  const out: string[] = [];
  for (const w of words) {
    const k = w.trim().toLowerCase();
    if (k && hay.includes(k) && !out.includes(w)) out.push(w);
  }
  return out;
}
