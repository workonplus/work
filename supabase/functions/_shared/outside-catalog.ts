// 바깥 성명 카탈로그(OUTSIDE-바깥성명 ③, 설계 docs/design/outside-statements.md 1·3.2절, 8절 결정).
// 서버(outside-feed)가 읽는 주소는 이 목록뿐이다. 화면·요청 몸통은 주소를 보낼 수 없고, 키(source_key)만 고른다(SSRF 차단).
// - hosts: 이 단체에서 요청해도 되는 호스트(목록·글·robots.txt·리다이렉트 모두 이 안에서만).
// - httpHosts: http 주소를 허용하는 호스트(Q4 결정: socialist.kr 하나만 — 텔레그램 글 안 원문 링크용). 나머지 호스트는 https만.
// - item: 목록 HTML에서 글 주소로 볼 링크(절대 주소 기준). canon: 같은 글의 주소를 하나로(쪽 번호 같은 군더더기 빼기).
// - kindOf: 제목·주소로 종류(statement|comment|press|article)를 정한다. null이면 성명 게시판의 다른 글(공지·취재요청 등)이라 넣지 않는다.
// 빠진 것(결정): 정의당 홈페이지(Q1, robots.txt가 막음 — 자동 수집 안 함, 대신 공개 텔레그램 채널을 읽음 S48-23), NLR(Q5, 유료), In These Times·The Nation·Tribune·Spectre(Q5).
// 새 단체는 여기에 한 줄 더하는 작은 PR로만 넣는다(Edge 재배포 정지 지점).

// 본문 블록 추출 규칙(공용 추출기 _shared/feed-extract.ts가 쓴다). 이 파일에 두는 까닭: 카탈로그만 쓰는 함수(ai-assist 등)가 추출기를 끌어오지 않게.
export type ExtractRule = {
  version: number;     // 규칙 판(규칙을 고치면 올린다 — rule 칸 `키@판`으로 다시 뽑을 글을 고름)
  drop?: RegExp;       // 빼는 칸(class 이름 또는 id): 공유·관련 기사·광고·기자 소개
  caption?: RegExp;    // 캡션 칸(class 이름). figcaption은 늘 캡션
  skipImage?: RegExp;  // 빼는 사진 주소(경로) — 기본 규칙(아이콘·로고·1px 등)에 더함
  lead?: RegExp;       // 유료벽 표시(맞으면 앞부분만, state='lead'·reason='paywall')
  // 유료벽 없음 확인(S51-9): 뉴스 글 쪽의 흔한 유료벽 검사(news-feed/page.ts PAYWALL)를 하지 않는다.
  // 유료벽이 없는 매체가 흔한 문구(댓글 칸 '로그인 후 이용' 등)로 lead/paywall로 잘못 들어가는 것(11/06 probe: 비마이너·프레시안)을 막는다. lead와 함께 쓰지 않는다(시험이 고정).
  free?: true;
  // 본문 시작·끝 줄(S51-15): 본문 칸 class를 실측하지 못한 사이트에서 화면 글자 줄로 자른다(그 사이트의 단추·안내 글자, 기사 글자가 아님).
  // start: 이 줄 **다음**부터 본문(제목 뒤 처음 맞는 줄). end: 이 줄 **앞**에서 본문 끝(흔한 끝 표시 '목록·댓글·ⓒ' 등에 더함).
  // 단체 본문 칸(bodyClass)에서 본문을 못 뽑으면(no_body) 페이지 전체(메뉴·꼬리·옆 칸·폼 뺌)에서 start 줄을 찾아 한 번 더 뽑는다 — start 줄이 없으면 하지 않음.
  start?: RegExp;
  end?: RegExp;
  // 덧줄(S62-42): 본문 줄로 넣지 않는 그 사이트의 짧은 덧줄(첨부 칸 글자 등 — 줄 하나 전체가 맞을 때). 파일 이름 줄이면 첨부 이름으로만 남는다(그림뿐인 글).
  skip?: RegExp;
};

export type Kind = "statement" | "comment" | "press" | "article";
// 묶음 칩(11/02 00:19 사용자 요청): [노동] [정당] [사회운동] [외국]. 민주노총·공공운수노조는 [노동] 안 단체 칩.
export type Group = "labor" | "party" | "movement" | "foreign";
export type OutsideSource = {
  key: string;
  name: string;
  group: Group;
  lang: "ko" | "en";
  mode: "rss" | "html" | "telegram";
  lists: string[];
  hosts: string[];
  httpHosts?: string[];
  // mode=telegram: 공개 채널 웹 미리보기(t.me/s/<채널>)의 채널 이름. 글마다 t.me/<채널>/<번호>, 본문 안에 단체 사이트 글 주소가 있으면 그 주소를 원문으로.
  telegram?: string;
  item?: RegExp;
  canon?: (url: URL) => string;
  // 목록이 글을 `javascript:` 링크로 여는 단체: 그 링크를 글 주소로 바꾼다(못 바꾸면 null). 바꾼 주소도 item·hosts 검사를 그대로 받는다.
  listHref?: (href: string, base: URL) => string | null;
  // 목록 링크 안에 제목 칸이 따로 있는 단체: 이 class 이름을 가진 칸의 글자만 제목으로(좋아요 수·요약 같은 덧글자 빼기).
  titleClass?: RegExp;
  // 목록 링크 안 분류 칸(class 이름, 예: 사회진보연대 `<span class="category-board">성명</span>`). 그 칸 글자는 제목에서 빼고 kindOf의 세 번째 값으로 준다.
  categoryClass?: RegExp;
  // 목록 링크 안 title="…" 값을 제목으로(카드 제목 칸은 줄임표로 잘려 있고 그림 title에 제목 전체가 있는 단체).
  titleAttr?: boolean;
  // 지난 쪽 목록(S52-37): 첫 쪽(lists)만 읽으면 그보다 오래된 글은 영영 안 들어온다. 예약 실행마다 이 배열에서 OLDER_PER_RUN개를 차례로 더 읽는다
  // (handler.ts olderPick: 8시간 칸 번호로 돌림 — 상태 저장 없음, 한 바퀴 돌면 다시 처음부터라 빠진 글도 다시 줍는다). 바로 읽기(read_now)는 첫 쪽만.
  // 새 글 상한(MAX_NEW_PER_RUN)은 첫 쪽 글이 먼저 쓰고 남은 자리만 지난 글이 쓴다. 범위를 넘은 쪽은 빈 목록이라 요청 한 번으로 끝난다.
  older?: readonly string[];
  // 같은 게시판만(S52-37): 목록 쪽 옆 칸에 다른 게시판 최신 글이 붙는 단체. 목록 주소와 글 주소의 이 쿼리 값(예: board)이 같은 글만 받는다
  // (옆 칸 글은 제 게시판 목록에서 날짜와 함께 읽는다 — 다른 쪽 옆 칸에서 날짜 없이·다른 호스트 주소로 두 번 들어오지 않게).
  sameBoard?: string;
  // 목록 링크 안 날짜 칸(class 이름) — 글 쪽 머리의 '최종편집' 같은 다른 날짜를 게시일로 잘못 읽지 않게.
  dateClass?: RegExp;
  // 글 쪽 본문 칸(class 이름 또는 id). 맞는 칸의 안쪽만 본문으로 읽는다(없거나 비면 흔한 본문 칸·<article>·페이지 전체 순서).
  bodyClass?: RegExp;
  // 본문·사진 블록 추출 규칙(NEWS-전면개편 P2b, 설계 docs/design/news-overhaul.md 4.2절). 출처마다 반드시 적는다(시험이 고정).
  // false: 본문 블록을 저장하지 않음(사용자 확인 M3 — 외국 매체를 예전처럼 요약만 두고 싶을 때 이 한 칸으로 끔). 본문 칸은 위 bodyClass를 그대로 쓴다.
  extract: ExtractRule | false;
  // robots.txt 예외(사용자 결정 기록). 이 칸만으로는 효과가 없고, outside-feed handler의 ROBOTS_EXEMPT_KEYS에도 같은 키가 있어야 한다(둘 다 kptu·laborparty 두 곳뿐 — 시험이 고정).
  robotsException?: string;
  kindOf: (title: string, url: string, category?: string | null) => Kind | null;
};

// 제목 머리말([성명]·<논평>·【보도자료】 등)로 종류를 정한다. 머리말이 없으면 fallback.
const PREFIX = /^\s*[\[<(【〈「]\s*([^\]>)】〉」]{1,20}?)\s*[\]>)】〉」]/;
export function prefixOf(title: string): string {
  const m = PREFIX.exec(title);
  return m ? m[1].replace(/\s+/g, "") : "";
}
// 머리말이 없어도 제목만 보면 성명이 아닌 안내 글(주간 홍보 일정·취재요청서 양식 등, 2026-11-01 목록 확인)은 넣지 않는다.
const NOTICE_TITLE = /^\s*■|주간\s*홍보\s*일정|취재\s*요청서?\s*양식/;
function byPrefix(fallback: Kind | null, skip: RegExp | null = /취재요청|취재\s*요청|공지|안내|모집|초대|일정|부고|알림|홍보/) {
  return (title: string): Kind | null => {
    const p = prefixOf(title);
    if (skip && p && skip.test(p)) return null;
    if (skip && NOTICE_TITLE.test(title)) return null;
    if (/성명|입장/.test(p)) return "statement";
    if (/논평|브리핑|발언/.test(p)) return "comment";
    if (/보도자료|기자회견/.test(p)) return "press";
    return fallback;
  };
}
// 노동자연대: 괄호 없는 머리말('노동자연대 성명:', '노동자연대 학생그룹 성명 —').
const WS_BARE_STATEMENT = /^\s*노동자\s?연대(\s?학생그룹)?\s?성명\s*[:：\-–—|]/;
// 학비노조: 머리말 없이 올라오는 기자회견 알림 글('… 기자회견 개최 알림', '… 기자회견 안내').
const HAKBI_NOTICE = /기자회견\s*(개최\s*)?(알림|안내)\s*$|취재\s*요청/;
// 쿼리 값 몇 개만 남긴 주소(같은 글이 쪽 번호만 달라 두 번 들어오지 않게).
function keepQuery(keys: string[]) {
  return (u: URL) => {
    const q = new URLSearchParams();
    for (const k of keys) {
      const v = u.searchParams.get(k);
      if (v !== null) q.set(k, v);
    }
    const s = q.toString();
    return `${u.protocol}//${u.host}${u.pathname}${s ? `?${s}` : ""}`;
  };
}
const plain = (u: URL) => `${u.protocol}//${u.host}${u.pathname}`;
// 지난 쪽 목록 주소를 깊이(쪽 번호) 차례로 섞는다: 2쪽을 게시판마다 먼저, 그다음 3쪽 … (최근 글부터 게시판 고르게 채움).
function interleave(groups: readonly (readonly string[])[]): readonly string[] {
  const out: string[] = [];
  for (let d = 0; d < Math.max(0, ...groups.map((g) => g.length)); d++) for (const g of groups) if (d < g.length) out.push(g[d]);
  return Object.freeze(out);
}
const pagesOf = (url: (n: number) => string, last: number) => Array.from({ length: Math.max(0, last - 1) }, (_, i) => url(i + 2));
// 사회진보연대 글 게시판(S52-37, 2026-11-07 사이트 메뉴 확인 — 사회운동포커스·자료실(공지·성명·보고서·소책자 및 도서·자료실)·계간 사회진보연대).
// 쪽 수(10개씩): 공지·성명 총 1367건 → 137쪽, 자료실 217건 → 22쪽, 보고서 12쪽, 소책자 3쪽, 사회운동포커스는 총 건수 표시가 없어 80쪽까지(넘은 쪽은 빈 목록).
// 유튜브 게시판은 영상이라 넣지 않는다. 옛 '성명' 게시판(board=statement, 2019년에 멈춤)도 넣지 않는다(S50-32).
const PSSP_LIST = "https://pssp.org/bbs/list.php?board=";
const PSSP_BOARDS = ["notice", "focus", "j2021", "report", "pamphlet", "document"] as const;
// 계간 사회진보연대(기관지, board=j2021): 목록 첫 쪽은 최신 호. 지난 호는 호 번호(category1)마다 1·2쪽(사이트 '계간 사회진보연대' 쪽의 호 목록, 2019 여름호~).
const PSSP_ISSUES = [432, 431, 430, 429, 427, 426, 425, 424, 423, 422, 421, 420, 419, 418, 417, 416, 415, 414, 412, 411, 410, 409, 407, 406, 405, 404, 403, 402, 401];
const PSSP_OLDER = interleave([
  pagesOf((n) => `${PSSP_LIST}notice&page=${n}`, 137),
  pagesOf((n) => `${PSSP_LIST}focus&page=${n}`, 80),
  [`${PSSP_LIST}j2021&page=2`, ...PSSP_ISSUES.flatMap((i) => [`${PSSP_LIST}j2021&category1=${i}`, `${PSSP_LIST}j2021&page=2&category1=${i}`])],
  pagesOf((n) => `${PSSP_LIST}document&page=${n}`, 22),
  pagesOf((n) => `${PSSP_LIST}report&page=${n}`, 12),
  pagesOf((n) => `${PSSP_LIST}pamphlet&page=${n}`, 3),
]);
// 전국결집(S52-37): 공지사항 말고 '소식지'(전국결집통신·이슈페이퍼 등) 게시판에도 글이 올라온다(2026-11-07 확인: 6쪽). 둘 다 8쪽까지.
const LEFTALL_LIST = "https://leftall.com/bbs/board.php?bo_table=";
const LEFTALL_OLDER = interleave([
  pagesOf((n) => `${LEFTALL_LIST}notice&page=${n}`, 8),
  pagesOf((n) => `${LEFTALL_LIST}newsletter&page=${n}`, 8),
]);
// 진보당 목록의 `javascript:js_board_view('번호')`(사이트 board.js: 목록 폼에 bn=번호·m=read를 넣어 GET으로 다시 보냄)
// → 같은 게시판의 글 주소 `/pages/?p=..&b=..&bn=번호&m=read`. p·b는 목록 주소의 값을 쓴다.
function jinboView(href: string, base: URL): string | null {
  const m = /^javascript:\s*js_board_view\(\s*['"]?(\d{1,10})['"]?\s*\)\s*;?\s*$/i.exec(href.trim());
  const p = base.searchParams.get("p"), b = base.searchParams.get("b");
  if (!m || !p || !b || !/^\d{1,6}$/.test(p) || !/^b_\d{1,4}_\d{1,4}$/.test(b)) return null;
  return `${base.protocol}//${base.host}/pages/?p=${p}&b=${b}&bn=${m[1]}&m=read`;
}

export const OUTSIDE_CATALOG: readonly OutsideSource[] = Object.freeze([
  {
    key: "kctu", name: "민주노총", group: "labor", lang: "ko", mode: "html",
    extract: { version: 1 },
    lists: ["https://nodong.org/statement"], hosts: ["nodong.org", "www.nodong.org"],
    item: /^https:\/\/(www\.)?nodong\.org\/statement\/\d+\/?$/, canon: plain,
    kindOf: byPrefix("statement"),
  },
  {
    // robots.txt가 모든 자동 읽기를 막지만(`User-agent: *` `Disallow: /`) 사용자 결정 11/01 16:49로 이 단체만 읽는다:
    // 사용자가 소속된 노조의 공개 성명 게시판. 하루 3번 예약 때 목록 한 쪽 + 새 글만(바로 읽기 없음), 요청 머리(User-Agent)는 그대로.
    // 다른 단체의 robots 규칙은 그대로 지킨다. 2026-11-01 확인: 글 본문은 `div.publishList_write` 안(ASP.NET form 안쪽).
    key: "kptu", name: "공공운수노조", group: "labor", lang: "ko", mode: "html",
    // 판 2(S61-44): 한글 문서 붙여넣기 글의 '&middot'·'13 일' 깨짐을 고친 글자 규칙(S61-37 #2538) — 옛 글을 다시 뽑기(refill)로 한 번 고친다.
    extract: { version: 2 },
    robotsException: "사용자 결정 11/01 16:49",
    lists: ["https://www.kptu.net/board/list.aspx?mid=F686C1F3"], hosts: ["www.kptu.net", "kptu.net"],
    bodyClass: /^publishList_write$/,
    item: /^https:\/\/(www\.)?kptu\.net\/board\/detail\.aspx\?(?=[^#]*\bmid=F686C1F3\b)(?=[^#]*\bidx=\d+\b)/i,
    canon: keepQuery(["mid", "idx"]),
    kindOf: byPrefix("statement"),
  },
  // [노동] 2단계(사용자 결정 11/02 16:26 L1, docs/design/outside-labor-catalog.md 3절): 금속노조·서비스연맹·학비노조. 교육공무직본부는 S62-42(사용자 요청 11/16).
  // robots 예외 없음 — 다른 단체처럼 실행마다 robots.txt를 먼저 읽고 막힌 경로는 읽지 않는다(last_error='robots'·'robots_denied').
  // 전국공무원노조·전교조·건설노조(L2)는 robots 원문을 확인하지 못했고 앞 조사에서 읽기 도구가 robots에 막혀 넣지 않았다.
  {
    // 그누보드 보도자료/성명 게시판(ce_B12). 맨 위 고정 공지도 같은 주소 모양이라 머리말(공지·안내 등)로 거른다.
    key: "kmwu", name: "금속노조", group: "labor", lang: "ko", mode: "html",
    // @2(S51-15): 공용 추출기 고침(닫는 꼬리표 없는 빼는 칸·본문 앞 공유 줄) — failed/no_body 1건을 다시 뽑기(P2c)로 다시 본다(첨부·그림뿐인 글이면 그대로일 수 있음 [추정]).
    // @3(S67-19, 11/20 사용자 캡처 '본문 칸을 찾지 못함'): 단체 본문 칸이 없어 글 쪽 첫 <article>(그누보드 #bo_v — 제목·작성자·첨부·'목록' 단추·본문·댓글이 한 칸)을
    //   본문 칸으로 골랐고, 본문 앞 '목록' 단추 줄에서 끊겨 0줄이었다 [추정: 그누보드 기본 글 쪽 모양 기준, 실측 못 함 — 세션 네트워크가 kmwu.kr에 막힘].
    //   → 그누보드 본문 칸 `#bo_v_con`을 단체 본문 칸으로 고정 + 공용 본문 줄 자르기(parse.ts bodyRange)가 본문 앞 게시판 단추 줄을 건너뜀. 판을 올려 옛 글을 다시 뽑기로 한 번 다시 읽는다.
    extract: { version: 3, drop: /^(bo_v_sns|bo_v_share|bo_v_file|bo_v_link|bo_vc|bo_v_nb)$/ },
    bodyClass: /^bo_v_con$/,
    lists: ["https://kmwu.kr/bbs/board.php?bo_table=ce_B12"], hosts: ["kmwu.kr", "www.kmwu.kr"],
    item: /^https:\/\/(www\.)?kmwu\.kr\/bbs\/board\.php\?(?=[^#]*\bbo_table=ce_B12\b)(?=[^#]*\bwr_id=\d+\b)/,
    canon: keepQuery(["bo_table", "wr_id"]),
    kindOf: byPrefix("statement"),
  },
  {
    // 워드프레스 + KBoard 성명·보도자료 쪽(/성명-보도자료/). 글 주소는 같은 쪽 + ?mod=document&uid=번호(노동당과 같은 모양).
    key: "kfsu", name: "서비스연맹", group: "labor", lang: "ko", mode: "html",
    // @2(S51-9): 11/06 probe 블록 3·글자 93(본문 칸 일부만) → KBoard 본문 칸 `kboard-content`를 단체 본문 칸으로 고정 [추정 — 실측 못 함]
    // + 공용 본문 칸 고르기가 빈 <article>을 건너뜀(parse.ts bodyScopeHtml).
    extract: { version: 2, drop: /^(kboard-document-action|kboard-control|kboard-comments-area)$/ },
    bodyClass: /^kboard-content$/,
    lists: ["https://kfsu.kr/%EC%84%B1%EB%AA%85-%EB%B3%B4%EB%8F%84%EC%9E%90%EB%A3%8C/"], hosts: ["kfsu.kr", "www.kfsu.kr"],
    item: /^https:\/\/(www\.)?kfsu\.kr\/%EC%84%B1%EB%AA%85-%EB%B3%B4%EB%8F%84%EC%9E%90%EB%A3%8C\/?\?(?=[^#]*\bmod=document\b)(?=[^#]*\buid=\d+\b)/i,
    canon: keepQuery(["mod", "uid"]),
    kindOf: byPrefix("statement"),
  },
  {
    // 성명·보도자료 게시판에 기자회견 알림 글이 섞여 있다: '[알림]'·'[취재요청]' 머리말과 머리말 없는 '… 기자회견 (개최) 알림·안내'는 넣지 않는다.
    key: "hakbi", name: "학비노조", group: "labor", lang: "ko", mode: "html",
    // @2(S51-9): 11/06 probe failed/no_body(블록 0) → 공용 본문 칸 고르기를 고침(parse.ts bodyScopeHtml: 빈 <article> 건너뛰기, 게시판 쪽 전체가 <form> 안이면 폼 꼬리표만 벗김).
    // 원인은 [추정](실측 못 함) — 배포 뒤 probe의 scope 값(article·common·body·*_form)으로 확인한다.
    // @3(S51-15): @2 배포 뒤에도 블록 0 — 실제 글 쪽 화면 줄 차례(WebFetch로 확인 [사실]): 제목 → '학비노조'·조회 수·날짜 → **'공유하기'** → 트위터·카카오·페이스북·URL
    //   → 사진·본문 → '목록보기'. 본문 끝 표시('공유하기')가 본문 **앞**에 있어 거기서 끊겨 0줄이었다 [추정: 코드상 이 줄 차례면 0줄].
    //   공용 본문 줄 자르기(parse.ts bodyRange)가 본문 글자·사진이 나오기 전의 공유 줄은 건너뛴다.
    extract: { version: 3 },
    lists: ["https://www.hakbi.org/board/media_reports"], hosts: ["www.hakbi.org", "hakbi.org"],
    item: /^https:\/\/(www\.)?hakbi\.org\/board\/media_reports\/read\/\d+\/?$/, canon: plain,
    kindOf: (title) => (HAKBI_NOTICE.test(title) ? null : byPrefix("statement")(title)),
  },
  {
    // 공공운수노조 전국교육공무직본부(S62-42, 사용자 요청 11/16 08:53 'News에 학비노조만 있으면 안돼 교육공무직본부도 추가해줘').
    // 누리집 주소는 한글 도메인 '교육공무직.com'(punycode xn--ob0btg349a4slcgd.com) [사실: 2026-11-16 공개 웹 읽기 도구로 첫 화면·목록·글 쪽 확인].
    // 성명·보도자료·논평·브리핑·취재요청은 모두 '노동조합 소식 > 브리핑룸'(sub02_02.php, boardid=briefing) 한 게시판에 머리말로 섞여 있다 [사실].
    // 글 주소 모양: sub02_02.php?boardid=briefing&mode=view&idx=번호&sk=&sw=&offset=&category= [사실] → boardid·mode·idx만 남긴다.
    // '[취재요청서]'는 공용 머리말 거르기(취재요청)로 넣지 않는다. '[공동보도자료]'는 보도자료, '[브리핑]'은 논평 종류.
    // robots 예외 없음 — 다른 단체처럼 실행마다 robots.txt를 먼저 읽는다(이 세션은 robots.txt 원문을 읽지 못함 — PR 본문 참고).
    // 글 쪽 줄 차례 [사실]: 제목 → '전국교육공무직본부 날짜 조회수 N' → (있으면) '첨부파일(N)'·파일 이름 → 본문(사진만인 글이 많음) → '목록' → 다음글·이전글.
    // 본문 칸 class는 실측하지 못해 [추정] 공용 추출기(본문 칸 고르기·본문 줄 자르기)에 맡긴다.
    key: "edubonbu", name: "교육공무직본부", group: "labor", lang: "ko", mode: "html",
    // start: 글 머리 '… 날짜 조회수 N' 줄 다음부터 본문. skip: 첨부 칸 '첨부파일(N)'·'파일이름.hwp (214.5 KB)' 줄(크기 꼬리가 붙어 공용 첨부 이름 줄로 안 잡힘).
    extract: {
      version: 1,
      start: /(^|\s)조회\s*수?\s*[:：]?\s*[\d,]+$/,
      skip: /^첨부\s*파일\s*\(\s*\d+\s*\)$|\.(hwpx?|pdf|docx?|xlsx?|pptx?|jpe?g|png|gif|zip)\s*\(\s*[\d.,]+\s*[KMG]?B\s*\)$/i,
    },
    lists: ["https://xn--ob0btg349a4slcgd.com/sub/sub02_02.php"], hosts: ["xn--ob0btg349a4slcgd.com", "www.xn--ob0btg349a4slcgd.com"],
    item: /^https:\/\/(www\.)?xn--ob0btg349a4slcgd\.com\/sub\/sub02_02\.php\?(?=[^#]*\bboardid=briefing\b)(?=[^#]*\bmode=view\b)(?=[^#]*\bidx=\d+\b)/,
    canon: keepQuery(["boardid", "mode", "idx"]),
    kindOf: byPrefix("statement"),
  },
  {
    // robots.txt 요청을 사이트가 거절해(401·403 → robots_denied, 2026-11-01 20:3x 운영 실행) 사용자 결정 11/01 21:08로 이 단체도 읽는다:
    // 공공운수노조 예외와 똑같이 하루 3번 예약 때 목록 한 쪽 + 새 글만(바로 읽기 없음), 요청 머리(User-Agent)는 그대로.
    // 다른 단체의 robots 규칙은 그대로 지킨다.
    key: "laborparty", name: "노동당", group: "party", lang: "ko", mode: "html",
    extract: { version: 1, drop: /^(kboard-document-action|kboard-control|kboard-comments-area)$/ },
    robotsException: "사용자 결정 11/01 21:08",
    lists: ["https://laborparty.kr/?page_id=13642"], hosts: ["laborparty.kr", "www.laborparty.kr"],
    item: /^https:\/\/(www\.)?laborparty\.kr\/\?(?=[^#]*\bmod=document\b)(?=[^#]*\bpage_id=13642\b)(?=[^#]*\buid=\d+\b)/,
    canon: keepQuery(["mod", "page_id", "uid"]),
    kindOf: byPrefix("comment"),
  },
  {
    key: "kgreens", name: "녹색당", group: "party", lang: "ko", mode: "html",
    extract: { version: 1 },
    lists: ["https://kgreens.org/statement", "https://kgreens.org/press"], hosts: ["kgreens.org", "www.kgreens.org"],
    item: /^https:\/\/(www\.)?kgreens\.org\/(statement|press)\/?\?(?=[^#]*\bbmode=view\b)(?=[^#]*\bidx=\d+\b)/,
    canon: keepQuery(["bmode", "idx"]),
    kindOf: (title, url) => byPrefix(/\/press\/?\?/.test(url) ? "press" : "comment")(title),
  },
  {
    key: "jinboparty", name: "진보당", group: "party", lang: "ko", mode: "html",
    extract: { version: 1 },
    lists: ["https://jinboparty.com/pages/?p=15&b=b_1_2", "https://jinboparty.com/pages/?p=286&b=b_1_111"],
    hosts: ["jinboparty.com", "www.jinboparty.com"],
    // 2026-11-01 목록 확인: 글 링크가 `javascript:js_board_view('번호')`라 주소로 바꿔 읽는다(listHref). 제목은 링크 안 제목 칸만
    // (논평 `p.title`, 보도자료 `h4._tit`) — 같은 링크 안의 '좋아요 n'·요약 글자를 빼려고. 글 주소에는 m=read가 있어야 글이 열린다.
    item: /^https:\/\/(www\.)?jinboparty\.com\/pages\/(index\.php)?\?(?=[^#]*\bb=b_1_(2|111)\b)(?=[^#]*\b(bn|idx|no)=\d+\b)/,
    canon: keepQuery(["p", "b", "bn", "m", "idx", "no"]),
    listHref: jinboView,
    titleClass: /^(title|_tit)$/,
    // 2026-11-01 글 쪽 확인: 본문은 `div.content_box` 안(앞 머리 칸에는 작성자·등록일·좋아요만 있다).
    bodyClass: /^content_box$/,
    kindOf: (title, url) => byPrefix(/\bb=b_1_111\b/.test(url) ? "press" : "comment")(title),
  },
  {
    // 정의당(10/31 12:45 Q1 '다른 길은 나중에 따로' → S48-23): 홈페이지(www.justice21.org·m.justice21.org)는 robots.txt가 자동 읽기를 막아
    // 읽지 않는다(예외 없음 — 사이트 주소는 hosts에 넣지 않아 목록·글·robots 어느 요청도 가지 않는다).
    // 대신 당의 공개 텔레그램 채널 '정의당 뉴스채널'(@justicekr, 글 안 원문 링크가 www.justice21.org/<번호>)의 웹 미리보기를 읽는다
    // (사회주의자와 같은 방식, 2026-11-02 확인). t.me는 이 채널 경로만(목록 t.me/s/justicekr, 글 t.me/justicekr/<번호>), t.me의 robots.txt는 그대로 지킨다.
    // 채널에는 생중계·행사 안내·카드뉴스 글도 섞여 있어 머리말([성명]·[논평]·[브리핑]·[보도자료] 등)이 있는 글만 넣는다.
    // 원문 링크는 채널 글 주소(본문 안 justice21.org 주소는 허용 호스트가 아니라 원문으로 쓰지 않는다 — 요청도 하지 않는다).
    key: "justice", name: "정의당", group: "party", lang: "ko", mode: "telegram", telegram: "justicekr",
    extract: { version: 1 },
    lists: ["https://t.me/s/justicekr"], hosts: ["t.me"], canon: plain,
    kindOf: byPrefix(null),
  },
  {
    // S50-32(11/05 확인): '성명' 게시판(board=statement)은 첫 쪽 최신 글이 2019-04-15에서 멈춤. 사이트 메뉴 '자료실 › 공지·성명'은
    // board=notice이고 요즘 성명·기자회견은 여기에 올라온다(목록 줄: 링크 안 `<span class="category-board">공지|성명</span>` + 제목, 날짜 칸 2026.10.14).
    // 분류 '성명'은 성명(머리말이 있으면 그대로), 분류 '공지'는 머리말([기자회견]·[성명]·[논평] 등)이 있는 글만
    // (공연·모집·추모행사 안내 같은 머리말 없는 공지는 넣지 않음). 옛 성명 게시판에서 이미 들어간 글은 지우지 않는다(날짜순이라 아래로 내려감).
    // S52-37(11/07 확인): 공지·성명 게시판 최신 글은 2026.10.14 한 건이고, 단체의 글 대부분은 다른 게시판에 올라온다
    // (사회운동포커스 2026-09-23, 계간 사회진보연대 2026.09.12, 자료실 2026.05.21 …). 글 게시판을 모두 읽고(PSSP_BOARDS), 지난 쪽도 차례로 읽는다(older).
    // 공지·성명 밖 게시판 글은 종류 칸 '기사'(article — 머리말이 [성명]·[논평]이면 그 종류).
    key: "pssp", name: "사회진보연대", group: "movement", lang: "ko", mode: "html",
    // @2(S69-06 실측): 글 본문 칸 `#post-content-board`. 문단이 <p>가 아닌 글은 흔한 본문 칸에서 앞 몇 줄만 남았다.
    extract: { version: 2 },
    bodyClass: /^post-content-board$/,
    lists: PSSP_BOARDS.map((b) => `${PSSP_LIST}${b}`), hosts: ["pssp.org", "www.pssp.org"],
    older: PSSP_OLDER,
    sameBoard: "board",
    // 글 번호는 nid(`./view.php?board=notice&nid=번호&page=1`). 옛 모양(id·no·idx)도 받는다.
    item: /^https:\/\/(www\.)?pssp\.org\/bbs\/view\.php\?(?=[^#]*\bboard=(notice|focus|j2021|report|pamphlet|document)(&|$))(?=[^#]*\b(nid|id|no|idx)=\d+\b)/,
    canon: keepQuery(["board", "nid", "id", "no", "idx"]),
    categoryClass: /^category-board$/,
    kindOf: (title, url, category) => {
      if (/[?&]board=(?!notice(&|$))/.test(url)) return byPrefix("article")(title); // 공지·성명 밖 게시판
      const c = (category ?? "").replace(/\s+/g, "");
      if (c === "성명") return byPrefix("statement")(title);
      return byPrefix(null)(title);
    },
  },
  {
    // 신문 기사와 성명이 한 피드에 섞여 있다. 사용자 결정(11/01 22:30): 성명뿐 아니라 기사도 받는다.
    // 제목 머리말에 '성명'이 있으면([노동자연대 성명]·[성명]·[노동자연대 학생그룹 성명], 괄호 없는 '노동자연대 성명: …') 성명,
    // 나머지는 기사(article: 종류 칸 비움). 공지·안내·모집 등 머리말 글은 다른 단체처럼 뺀다(byPrefix).
    // 하루 수십 건이어도 한 번 실행에 단체마다 새 글 MAX_NEW_PER_RUN(8)건, 나머지는 다음 실행으로 넘긴다(handler.ts).
    key: "ws", name: "노동자연대", group: "movement", lang: "ko", mode: "rss",
    // @2(S69-06 실측): 글 쪽 전부가 봇 확인으로 잘못 걸러졌다(Cloudflare 측정 스크립트 — parse.ts looksLikeBotCheck 고침). 구조화 본문(JSON-LD articleBody)도 공용 판정으로 읽는다.
    extract: { version: 2, drop: /^(sharedaddy|sd-sharing-enabled|jp-relatedposts|addtoany_share_save_container|post-tags|author-box|wp-block-buttons)$/, caption: /^(wp-caption-text|wp-element-caption)$/ },
    lists: ["https://ws.or.kr/feed"], hosts: ["ws.or.kr", "www.ws.or.kr"],
    canon: plain,
    kindOf: (title) => (WS_BARE_STATEMENT.test(title) ? "statement" : byPrefix("article")(title)),
  },
  {
    // 2026-11-01 확인: RSS·사이트맵이 없고, 글 목록(/readings)은 모든 글을 한 쪽에 실어 3.4MB라 2MB 상한에 걸렸다(too_large).
    // 상한은 그대로 두고 더 작은 첫 화면(약 0.8MB, 최근 글 30개 카드)을 목록으로 읽는다. 카드 제목은 `h2.PostCard-module__…__title`.
    key: "platformc", name: "플랫폼C", group: "movement", lang: "ko", mode: "html",
    extract: { version: 1 },
    lists: ["https://platformc.kr/"], hosts: ["platformc.kr", "www.platformc.kr"],
    item: /^https:\/\/(www\.)?platformc\.kr\/\d{4}\/\d{2}\/[^/?#]+\/?$/, canon: plain,
    titleClass: /(^|__)title$/,
    kindOf: byPrefix("article"),
  },
  {
    // 성명 게시판이 없고 공지사항에 [입장] 머리말로 올라온다(Q3). 공지사항은 [입장]만 성명으로 넣는다(공지·토론회 안내는 거름).
    // S52-37: 소식지 게시판(전국결집통신·이슈페이퍼 등) 글도 읽는다 — 종류 칸 '기사'(머리말이 [입장]·[성명]이면 성명).
    key: "leftall", name: "전국결집", group: "movement", lang: "ko", mode: "html",
    // @2(S67-19, 같은 종류 전수 검사): 금속노조와 같은 그누보드 글 쪽 — 본문 칸 `#bo_v_con`을 단체 본문 칸으로(없으면 예전 순서 그대로).
    extract: { version: 2, drop: /^(bo_v_sns|bo_v_share|bo_v_file|bo_v_link|bo_vc|bo_v_nb)$/ },
    bodyClass: /^bo_v_con$/,
    lists: [`${LEFTALL_LIST}notice`, `${LEFTALL_LIST}newsletter`], hosts: ["leftall.com", "www.leftall.com"],
    older: LEFTALL_OLDER,
    item: /^https:\/\/(www\.)?leftall\.com\/((notice|newsletter)\/\d+\/?$|bbs\/board\.php\?(?=[^#]*\bbo_table=(notice|newsletter)(&|$))(?=[^#]*\bwr_id=\d+\b))/,
    canon: (u) => {
      const board = u.searchParams.get("bo_table") ?? /^\/(notice|newsletter)\//.exec(u.pathname)?.[1] ?? "notice";
      const id = u.searchParams.get("wr_id") ?? /\/(?:notice|newsletter)\/(\d+)/.exec(u.pathname)?.[1] ?? "";
      return `https://leftall.com/${board}/${id}`;
    },
    kindOf: (title, url) => {
      if (/입장/.test(prefixOf(title))) return "statement";
      return /\/newsletter\//.test(url) ? byPrefix("article")(title) : null;
    },
  },
  {
    key: "socialism", name: "사회주의를향한전진", group: "movement", lang: "ko", mode: "html",
    extract: { version: 1, drop: /^(bo_v_sns|bo_v_share|bo_v_file|bo_v_link|bo_vc|bo_v_nb)$/ },
    lists: ["https://socialism.jinbo.net/bbs/board.php?bo_table=news&me_id=11&me_code=20"], hosts: ["socialism.jinbo.net"],
    // 2026-11-01 확인('건너뜀 8'의 까닭): 글 쪽 첫 <article>은 공유 단추 칸이라 본문을 0자로 읽었다 → 본문 칸 `#body_content`만 읽는다.
    // 목록 쪽에는 메뉴(기본강령·대중투쟁강령)·옆 칸(다른 게시판 글) 링크도 같은 주소 모양이라, 성명/논평 게시판 링크(me_code=20)만 받는다.
    // 카드 제목 칸은 줄임표로 잘려 있어 그림 title(제목 전체)을 쓰고, 날짜는 카드의 `li.date`(글 쪽 머리의 '최종편집' 날짜가 아님).
    item: /^https:\/\/socialism\.jinbo\.net\/bbs\/board\.php\?(?=[^#]*\bbo_table=news\b)(?=[^#]*\bwr_id=\d+\b)(?=[^#]*\bme_code=20\b)/,
    canon: keepQuery(["bo_table", "wr_id"]),
    titleAttr: true,
    dateClass: /^date$/,
    bodyClass: /^body_content$/,
    // 옆 칸 '최신 기사'도 같은 게시판 주소(me_code=20)로 붙어 있어, 머리말([성명]·[논평]·[…입장…] 등)이 있는 글만 넣는다([번역]·[후기]·머리말 없는 기사는 뺌).
    kindOf: byPrefix(null),
  },
  {
    // 사이트(http://socialist.kr/feed)는 로봇 확인 화면(bot_check, 2026-11-01 운영 실행)이라 읽지 않는다 — 그 화면은 절대 우회하지 않는다.
    // 사용자 결정 11/01 21:13: 이 단체의 공개 텔레그램 채널(@ksocialist) 웹 미리보기(로그인 없이 열리는 공개 페이지)를 읽기 경로로 쓴다.
    // t.me는 이 단체의 이 경로(목록 t.me/s/ksocialist, 글 t.me/ksocialist/<번호>)만 허용한다. robots.txt는 그대로 지킨다(예외 아님).
    // 글 쪽은 읽지 않는다: 본문은 채널 글 자체, 원문 링크는 본문 안 socialist.kr 글 주소(있으면, 요청하지 않고 링크로만) 아니면 채널 글 주소.
    key: "socialist", name: "사회주의자", group: "movement", lang: "ko", mode: "telegram", telegram: "ksocialist",
    extract: { version: 1 },
    lists: ["https://t.me/s/ksocialist"], hosts: ["t.me", "socialist.kr", "www.socialist.kr"], httpHosts: ["socialist.kr", "www.socialist.kr"],
    // WordPress 짧은 주소(?p=번호)는 번호를 남긴다(빼면 모든 글이 첫 화면 주소 하나로 겹친다).
    canon: (u) => { const p = u.searchParams.get("p"); return p && /^\d{1,9}$/.test(p) ? `${plain(u)}?p=${p}` : plain(u); },
    kindOf: byPrefix("article"),
  },
  // 외국 매체(Q5): 제목·링크·한국어 요약·핵심 문장 3개. NEWS-전면개편 D1(가)·M3로 원문(영어) 본문 블록도 작업공간 소유자 비공개로 저장한다
  // (전문 번역 저장은 여전히 없음 — 설계 news-overhaul 4.6절). 요약만 두려면 그 단체 extract를 false로.
  {
    // 피드에 본문이 없고 소개 글만 있다. 글 쪽 본문은 `div.po-bo__content`(여러 칸으로 나뉨) — 첫 <article> 안에 다른 글 카드가 겹쳐 있어 그 칸만 읽는다(2026-11-01 확인).
    key: "jacobin", name: "Jacobin", group: "foreign", lang: "en", mode: "rss",
    extract: { version: 1, drop: /^(po-bo__share|po-bo__newsletter|po-bo__related)$/ },
    lists: ["https://jacobin.com/rss"], hosts: ["jacobin.com", "www.jacobin.com"], canon: plain, kindOf: () => "article",
    bodyClass: /^po-bo__content$/,
  },
  {
    key: "labornotes", name: "Labor Notes", group: "foreign", lang: "en", mode: "rss",
    // @2(S69-06 실측): 글 쪽 본문 칸은 Drupal `field-name-body`. 예전에는 흔한 본문 칸에서 앞 몇 줄(400자 안팎)만 남아 [원문 다시 가져오기]가 피드 본문보다 짧았다.
    extract: { version: 2, caption: /^(caption|image-caption|field-name-field-caption)$/ },
    bodyClass: /^field-name-body$/,
    lists: ["https://labornotes.org/feed"], hosts: ["labornotes.org", "www.labornotes.org"], canon: plain, kindOf: () => "article",
  },
  {
    key: "redpepper", name: "Red Pepper", group: "foreign", lang: "en", mode: "rss",
    extract: { version: 1, drop: /^(sharedaddy|sd-sharing-enabled|jp-relatedposts|addtoany_share_save_container|post-tags|author-box|wp-block-buttons)$/, caption: /^(wp-caption-text|wp-element-caption)$/ },
    lists: ["https://www.redpepper.org.uk/feed/"], hosts: ["www.redpepper.org.uk", "redpepper.org.uk"], canon: plain, kindOf: () => "article",
  },
  {
    key: "socialistworker", name: "Socialist Worker", group: "foreign", lang: "en", mode: "rss",
    extract: { version: 1, drop: /^(sharedaddy|sd-sharing-enabled|jp-relatedposts|addtoany_share_save_container|post-tags|author-box|wp-block-buttons)$/, caption: /^(wp-caption-text|wp-element-caption)$/ },
    lists: ["https://socialistworker.co.uk/feed/"], hosts: ["socialistworker.co.uk", "www.socialistworker.co.uk"], canon: plain, kindOf: () => "article",
  },
  {
    // 맨 끝에 둔다(앞선 단체 키 순서·돌려쓰기 색 칸 그대로).
    // 개인 워드프레스 블로그(사회운동 글: 번역·깊이보기·맥락잡기·서평). 사용자 12/05 "https://comeandgoansan.wordpress.com/ — 여기 글 사회운동 주제로 추가".
    // 공식 피드 https://comeandgoansan.wordpress.com/feed/ [사실: 요청자 확인 — 최근 글 12/01·11/30·11/18, 요약+전문(content:encoded) 함께, 한국어]. 매체 이름은 블로그 화면 이름 [추정: 검색 결과 제목, 피드 title 직접 확인은 이 세션 접속 막힘 — 배포 뒤 원문 점검으로 확인].
    // 말머리([번역]·[깊이보기]·[맥락잡기]·[서평])는 제목에 그대로 둔다(가공 안 함). 모두 기사(종류 칸 비움). 한국어라 번역을 부르지 않는다(lang ko).
    key: "comeandgo", name: "책방 들락날락", group: "movement", lang: "ko", mode: "rss",
    extract: { version: 1, drop: /^(sharedaddy|sd-sharing-enabled|jp-relatedposts|addtoany_share_save_container|post-tags|author-box|wp-block-buttons)$/, caption: /^(wp-caption-text|wp-element-caption)$/ },
    lists: ["https://comeandgoansan.wordpress.com/feed/"], hosts: ["comeandgoansan.wordpress.com"], canon: plain, kindOf: () => "article",
  },
] as OutsideSource[]);

export const OUTSIDE_SOURCE_KEYS = OUTSIDE_CATALOG.map((s) => s.key);
export function sourceByKey(key: unknown): OutsideSource | null {
  return typeof key === "string" ? OUTSIDE_CATALOG.find((s) => s.key === key) ?? null : null;
}

// 이 단체가 요청해도 되는 주소인지: 카탈로그 호스트 + https(또는 이 단체만 http) + 기본 포트 + 사용자 정보 없음.
export function allowedUrl(source: OutsideSource, raw: string): URL | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== "https:" && !(u.protocol === "http:" && (source.httpHosts ?? []).includes(host))) return null;
  if (u.username || u.password || u.port) return null;
  if (!source.hosts.includes(host)) return null;
  // t.me는 단체 채널 경로만(다른 채널·로그인·앱 주소 금지): /s/<채널> 목록, /<채널>/<번호> 글.
  if (host === "t.me") {
    const ch = source.telegram;
    if (!ch) return null;
    const p = u.pathname;
    if (!(p === `/s/${ch}` || new RegExp(`^/${ch}/\\d{1,9}$`).test(p))) return null;
  }
  return u;
}

// 화면에 돌려주는 모양(주소·규칙은 싣지 않음).
export function publicCatalog() {
  return OUTSIDE_CATALOG.map(({ key, name, group, lang }) => ({ key, name, group, lang }));
}
