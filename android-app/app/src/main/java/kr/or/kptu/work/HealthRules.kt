package kr.or.kptu.work

import java.time.LocalDate
import java.time.format.DateTimeParseException

/**
 * HLTH-걷기(요청 4321번, 설계 docs/design/health-steps.md 2·3·6절): 웹2 꾸준히 '걷기' 카드와 폰 앱 사이의 다리 글 규칙.
 * 안드로이드 API를 쓰지 않아 JVM 시험 대상이다(HealthRulesTest). 실제 읽기는 HealthRead.kt.
 *
 * - 앱은 Health Connect(안드로이드 공용 건강 자료함)에서 **읽기만** 한다: 걸음·거리·운동 기록 세 권한, 쓰기·뒤에서 읽기·옛 기록 권한 없음.
 * - 읽은 숫자는 폰에 저장하지 않고 다리 글로 넘긴 뒤 버린다. 앱은 토큰을 보지 않고, 서버 저장은 웹의 로그인 세션이 한다.
 * - 웹 → 앱(허용 Origin 최상위 화면만, MainActivity 다리):
 *     'health:state'                 지금 상태 묻기
 *     'health:ask'                   Health Connect 권한 화면 띄우기(사용자가 [허용]을 누를 때만 — 자동으로 되묻지 않음)
 *     'health:get:<시작일>:<끝일>'    날짜별 합계(YYYY-MM-DD, 최대 31일, 오늘까지, 30일 전보다 옛날은 받지 않음)
 *     'health:settings'              Health Connect 설정(우리 앱 권한 끄고 켜기)
 *     'health:install'               Health Connect 설치 페이지(안드로이드 13 이하에서 없을 때)
 * - 앱 → 웹:
 *     'health:state:<상태>[:<허용 칸>]'  상태 = ready·ask·no-app·update·off, 허용 칸 = steps·m·min 쉼표 목록(ready일 때만)
 *     'health:days:<JSON>'            {"app":"앱 이름"?, "days":[{"d":"YYYY-MM-DD","steps":n?,"m":n?,"min":n?}, …]}
 *     'health:none:<이유>'            no-app·no-permission·unsupported·failed·bad-range
 */
object HealthRules {
    const val PREFIX = "health:"
    const val STATE = "health:state"
    const val ASK = "health:ask"
    const val SETTINGS = "health:settings"
    const val INSTALL = "health:install"
    private const val GET = "health:get:"
    private val DATE = Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}")

    /** 웹뷰 사용자 에이전트 표시(이 판이 걷기 다리를 가짐). 플레이 판은 붙이지 않는다(권한이 없음). */
    const val UA = " KPTUHealth/1"

    /** 한 번에 묻는 최대 날짜 수와 거슬러 올라가는 한도(권한을 준 날 기준 30일 전까지만 읽힌다 — 옛 기록 권한은 쓰지 않음). */
    const val MAX_DAYS = 31L
    const val BACK_DAYS = 30L

    /** 칸 이름(웹·DB와 같은 낱말). */
    const val STEPS = "steps"
    const val METERS = "m"
    const val MINUTES = "min"
    val FIELDS = listOf(STEPS, METERS, MINUTES)

    /** 숫자 범위(DB 검사 private.app_repeat_data_ok의 steps 갈래와 같다). 넘으면 그 칸을 버린다. */
    const val MAX_STEPS = 200_000L
    const val MAX_METERS = 300_000L
    const val MAX_MINUTES = 1_440L

    /** Health Connect 공급자 패키지(안드로이드 13 이하의 설치 앱, 14 이상은 OS 안). 설치 페이지에만 쓴다. */
    const val PROVIDER = "com.google.android.apps.healthdata"
    const val INSTALL_URL = "https://play.google.com/store/apps/details?id=$PROVIDER"

    /** 권한 설명 화면이 여는 개인정보 처리방침(건강 숫자 절). */
    const val PRIVACY_URL = "https://workonplus.com/work/about/privacy/#health"

    enum class State(val word: String) { READY("ready"), ASK("ask"), NO_APP("no-app"), UPDATE("update"), OFF("off") }

    /** 날짜 하나의 합계. 값이 없거나 권한이 없는 칸은 null. */
    data class Day(val date: LocalDate, val steps: Long?, val meters: Double?, val minutes: Long?)

    /** 'health:get:<시작일>:<끝일>' → 날짜 범위. 모양이 다르거나·거꾸로거나·31일 넘거나·오늘 뒤거나·30일 전보다 옛날이면 null. */
    fun parseGet(data: String?, today: LocalDate): Pair<LocalDate, LocalDate>? {
        if (data == null || !data.startsWith(GET) || data.length != GET.length + 21) return null
        val parts = data.substring(GET.length).split(':')
        if (parts.size != 2 || parts.any { !DATE.matches(it) }) return null
        val start: LocalDate
        val end: LocalDate
        try {
            start = LocalDate.parse(parts[0])
            end = LocalDate.parse(parts[1])
        } catch (_: DateTimeParseException) {
            return null
        }
        if (end.isBefore(start) || end.isAfter(today) || start.isBefore(today.minusDays(BACK_DAYS))) return null
        if (java.time.temporal.ChronoUnit.DAYS.between(start, end) + 1 > MAX_DAYS) return null
        return start to end
    }

    /** 칸마다 범위 안의 정수로(거리는 m 반올림). 범위 밖·음수·숫자 아님은 그 칸만 버린다. 세 칸 모두 없으면 null(그 날을 보내지 않음). */
    fun clean(day: Day): Day? {
        val steps = day.steps?.takeIf { it in 0..MAX_STEPS }
        val meters = day.meters?.takeIf { !it.isNaN() && !it.isInfinite() }?.let { Math.round(it) }?.takeIf { it in 0..MAX_METERS }?.toDouble()
        val minutes = day.minutes?.takeIf { it in 0..MAX_MINUTES }
        if (steps == null && meters == null && minutes == null) return null
        return Day(day.date, steps, meters, minutes)
    }

    /** 가져온 앱 이름: 앞뒤 빈칸을 걷고 제어 문자가 있거나 1~40자가 아니면 null(웹·DB가 같은 규칙으로 다시 본다). */
    fun appName(label: String?): String? {
        val s = label?.trim() ?: return null
        if (s.isEmpty() || s.codePointCount(0, s.length) > 40 || s.any { Character.isISOControl(it) }) return null
        return s
    }

    /** 앱 → 웹 'health:days:' 글. 날짜 순, 같은 날짜는 앞의 것 하나, 범위 밖 칸은 버림. */
    fun daysMessage(days: List<Day>, app: String?): String {
        val sb = StringBuilder(PREFIX).append("days:{")
        val name = appName(app)
        if (name != null) sb.append("\"app\":").append(ShellRules.jsonString(name)).append(',')
        sb.append("\"days\":[")
        var first = true
        for (d in days.mapNotNull(::clean).distinctBy { it.date }.sortedBy { it.date }) {
            if (!first) sb.append(',')
            first = false
            sb.append("{\"d\":\"").append(d.date).append('"')
            d.steps?.let { sb.append(",\"steps\":").append(it) }
            d.meters?.let { sb.append(",\"m\":").append(it.toLong()) }
            d.minutes?.let { sb.append(",\"min\":").append(it) }
            sb.append('}')
        }
        return sb.append("]}").toString()
    }

    /** 앱 → 웹 상태 글. 허용 칸은 ready일 때만, 정해진 낱말만 정해진 순서로. */
    fun stateMessage(state: State, granted: Set<String> = emptySet()): String {
        val base = "$STATE:${state.word}"
        if (state != State.READY) return base
        val fields = FIELDS.filter { it in granted }
        return if (fields.isEmpty()) "$STATE:${State.ASK.word}" else base + ":" + fields.joinToString(",")
    }

    fun noneMessage(reason: String): String = PREFIX + "none:" + (reason.takeIf { it in NONE_REASONS } ?: "failed")

    private val NONE_REASONS = setOf("no-app", "no-permission", "unsupported", "failed", "bad-range")

    /** Health Connect SDK 상태 번호(값만 옮김: SDK_UNAVAILABLE=1, SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED=2, SDK_AVAILABLE=3) → 권한을 보기 전 상태. */
    fun sdkState(status: Int, enabled: Boolean): State? = when {
        !enabled -> State.OFF
        status == 3 -> null
        status == 2 -> State.UPDATE
        else -> State.NO_APP
    }
}
