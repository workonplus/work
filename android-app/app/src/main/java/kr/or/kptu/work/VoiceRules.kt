package kr.or.kptu.work

/**
 * REC-말로남기기(요청 #4213, 설계 docs/design/voice-day-record.md 가안): 폰 받아쓰기 창과 웹2 '말로 남기기' 창 사이의 규칙.
 * 안드로이드 API를 쓰지 않아 JVM 시험 대상이다.
 * - 앱은 녹음하지 않는다(2026-12-09 사용자 결정 '녹음은 앱 밖에서만' — 녹음 파일에 대한 결정). 안드로이드 받아쓰기가 듣고 글만 돌려준다.
 * - 2판(요청 #5457, 2026-12-30 사용자 결정 '직접 끌 때까지'): 앱 안에서 이어 듣는다(VoiceLive·VoiceFlow). 마이크 권한은 이 받아쓰기 하나에만 쓴다.
 *   권한을 거절했거나 플레이 판이면 지금처럼 시스템 받아쓰기 창 한 번이다. 다리 모양의 기준은 설계 문서 11-3절.
 * - 시작 자리: 위젯 [말] 칸·한 칸 위젯 '말'·앱 아이콘 꾹 바로가기(MainActivity ACTION_VOICE), 웹2 홈 [말] 단추(다리 'voice:listen').
 * - 받은 글은 웹2 화면(허용 Origin 최상위 화면)에 다리 글로만 넘긴다. 주소·로그·폰 저장소에 싣지 않는다(메모리에만, 넘기면 지움).
 * - 웹 → 앱: 'voice:listen'(받아쓰기 창 열기), 'voice:done'(창을 닫음 — 위젯에서 왔으면 앱을 뒤로 보냄).
 * - 앱 → 웹: 'voice:text:<JSON 문자열>'(받아 쓴 글), 'voice:miss'(못 알아들음), 'voice:none'(받아쓰기 창이 없는 폰 — 웹은 자판으로 쓰는 같은 창을 연다).
 */
object VoiceRules {
    /** 웹뷰 사용자 에이전트에 붙이는 표시(이 판이 받아쓰기 다리를 가짐). 웹은 이 표시로 홈 [말] 단추를 그릴지 정한다. */
    const val UA = " KPTUVoice/1"
    /** 앱 안에서 이어 듣는 판(github 판)의 표시. 웹은 2 이상이면 'voice:listen:2:<번호>'로 듣기를 부탁한다. */
    const val UA_LIVE = " KPTUVoice/2"
    const val LISTEN = "voice:listen"
    const val DONE = "voice:done"
    const val MISS = "voice:miss"
    const val NONE = "voice:none"
    private const val TEXT = "voice:text:"

    /** 한 번에 넘기는 글 길이 상한(웹 창도 같은 값으로 자른다). 받아쓰기 한 번은 보통 몇 문장이다. */
    const val MAX = 4000

    /** 받아쓰기 창에 넘기는 값: 한국어, 자유 말하기, 결과 하나. 창 위에 뜨는 글은 '말로 남기기' 한 줄. */
    const val LANGUAGE = "ko-KR"
    const val PROMPT = "말로 남기기"

    /** 안드로이드 RecognizerIntent 결과 번호(값만 옮김: RESULT_OK=-1, 취소=0, 못 알아들음=1, 그 밖의 오류 2~5). */
    const val RESULT_OK = -1
    const val RESULT_CANCELED = 0

    /** 글 다듬기: 줄바꿈만 남기고 다른 제어 문자를 빼고, 앞뒤 빈칸을 걷고, MAX 글자까지. */
    fun clean(text: String?): String {
        val s = (text ?: "").replace("\r\n", "\n").replace('\r', '\n')
            .map { c -> if (c == '\n' || !Character.isISOControl(c)) c else ' ' }
            .joinToString("")
            .trim()
        if (s.codePointCount(0, s.length) <= MAX) return s
        return s.substring(0, s.offsetByCodePoints(0, MAX)).trim()
    }

    /** 결과 여러 개 중 처음으로 글이 있는 것(없으면 빈 글). */
    fun pick(results: List<String?>?): String = results.orEmpty().map(::clean).firstOrNull { it.isNotEmpty() } ?: ""

    /**
     * 받아쓰기 창 결과 → 웹에 보낼 다리 글. 취소(뒤로가기로 창을 닫음)는 null(아무것도 보내지 않음).
     * 글이 있으면 voice:text, 글이 없거나 못 알아들음·오류는 voice:miss.
     */
    fun resultMessage(resultCode: Int, results: List<String?>?): String? {
        if (resultCode == RESULT_CANCELED) return null
        val text = if (resultCode == RESULT_OK) pick(results) else ""
        return if (text.isEmpty()) MISS else TEXT + ShellRules.jsonString(text)
    }

    // ── 2판(이어 듣기) ──
    /** 웹이 2판을 안다(write:hello보다 먼저 온다). 이 글이 없으면 옛 웹이라 시스템 창을 쓴다. */
    const val HELLO_LIVE = "voice:hello:2"
    /** 앱 → 웹: 위젯·바로가기로 왔으니 창을 열고 듣기를 시작해 달라. */
    const val OPEN = "voice:open"
    private val LISTEN_LIVE = Regex("""^voice:listen:2:(\d{1,9})$""")
    private val STOP_LIVE = Regex("""^voice:stop:(\d{1,9})$""")

    /** 웹이 준 듣기 번호(모양이 다르면 null). */
    fun listenNumber(data: String): Int? = LISTEN_LIVE.find(data)?.groupValues?.get(1)?.toIntOrNull()
    fun stopNumber(data: String): Int? = STOP_LIVE.find(data)?.groupValues?.get(1)?.toIntOrNull()

    fun onMessage(n: Int) = "voice:on:$n"
    fun partMessage(n: Int, text: String) = "voice:part:$n:" + ShellRules.jsonString(clean(text))
    fun finalMessage(n: Int, text: String) = "voice:final:$n:" + ShellRules.jsonString(clean(text))
    fun offMessage(n: Int, why: Off) = "voice:off:$n:${why.word}"

    /** 듣기가 끝난 까닭(웹 voice-hear.mjs OFF_TEXT와 같은 낱말). */
    enum class Off(val word: String) {
        STOP("stop"), CANCEL("cancel"), MISS("miss"), NONE("none"), DENY("deny"), NET("net"), AWAY("away"), ERROR("error")
    }

    /** 이어 듣기를 부탁받았지만 시스템 받아쓰기 창으로 받은 결과(resultMessage) → 2판 글. null(창을 닫음)은 취소. */
    fun fromSystem(n: Int, message: String?): List<String> = when {
        message == null -> listOf(offMessage(n, Off.CANCEL))
        message == NONE -> listOf(offMessage(n, Off.NONE))
        message.startsWith(TEXT) -> listOf("voice:final:$n:" + message.substring(TEXT.length), offMessage(n, Off.STOP))
        else -> listOf(offMessage(n, Off.MISS))
    }

    /** 웹에 보낼 글인지(앱이 만든 모양만). */
    fun isOutgoing(message: String?): Boolean = message == MISS || message == NONE || (message?.startsWith(TEXT) == true)
}
