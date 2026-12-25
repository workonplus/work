package kr.or.kptu.work

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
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
 *     'health:runs:<시작일>:<끝일>'   달리기 운동 기록(HLTH-달리기, 설계 docs/design/health-runs.md 3절. 날짜 규칙은 get과 같다)
 * - 앱 → 웹:
 *     'health:state:<상태>[:<허용 칸>]'  상태 = ready·ask·no-app·update·off, 허용 칸 = steps·m·min 쉼표 목록(ready일 때만)
 *     'health:days:<JSON>'            {"app":"앱 이름"?, "days":[{"d":"YYYY-MM-DD","steps":n?,"m":n?,"min":n?,"was":{"steps":n?,"m":n?,"min":n?}?}, …]}
 *                                     숫자는 삼성 헬스가 넣은 것만(2026-12-26 사용자 결정). was = 삼성 것이 0인 칸의 옛 기준(모든 앱) 숫자 —
 *                                     웹이 전에 저장한 숫자가 다른 앱 것인지 가릴 때만 쓰고 저장·표시하지 않는다. 옛 웹은 읽지 않고 지나간다.
 *     'health:none:<이유>'            no-app·no-permission·unsupported·failed·bad-range
 *     'health:runs:<JSON>'            {"runs":[{"d":"YYYY-MM-DD","start":"HH:MM","sec":n,"m":n,"app":"앱 이름"?}, …]} 또는 {"none":"<이유>"}
 *                                     (달리기 답은 늘 이 앞머리 하나 — 걸음 답 'health:none:'과 섞이지 않게)
 */
object HealthRules {
    const val PREFIX = "health:"
    const val STATE = "health:state"
    const val ASK = "health:ask"
    const val SETTINGS = "health:settings"
    const val INSTALL = "health:install"
    private const val GET = "health:get:"
    const val RUNS = "health:runs:"
    private val DATE = Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}")

    /** 웹뷰 사용자 에이전트 표시(1 = 걷기 다리, 2 = 달리기 다리 'health:runs:'도 가짐, 3 = 걷기는 삼성 헬스 것만·달리기는 가민 것만). 플레이 판은 붙이지 않는다(권한이 없음). */
    const val UA = " KPTUHealth/3"

    /** 걷기(걸음·거리·운동 시간)를 받는 하나뿐인 앱: 삼성 헬스(2026-12-26 사용자 결정). 다른 앱으로 채우지 않는다. */
    const val SAMSUNG = "com.sec.android.app.shealth"
    const val SAMSUNG_NAME = "삼성 헬스"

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

    /** 날짜 하나의 합계. 값이 없거나 권한이 없는 칸은 null. was = 이 값이 0인데 옛 기준(모든 앱)으로는 있던 칸의 옛 숫자. */
    data class Day(val date: LocalDate, val steps: Long?, val meters: Double?, val minutes: Long?, val was: Map<String, Long> = emptyMap())

    /** 하루 합계 원본(ms = 운동 기록 길이, 밀리초). */
    data class Sums(val steps: Long = 0, val meters: Double = 0.0, val ms: Long = 0)

    /** 달리기 운동 기록 하나를 폰 시간대의 날짜마다 나눈 토막 [fromMs, toMs). */
    data class Slice(val date: LocalDate, val fromMs: Long, val toMs: Long)

    fun slices(startMs: Long, endMs: Long, zone: ZoneId): List<Slice> {
        val out = mutableListOf<Slice>()
        var from = startMs
        while (from < endMs && out.size < 3) {
            val date = Instant.ofEpochMilli(from).atZone(zone).toLocalDate()
            val to = minOf(endMs, date.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli())
            out += Slice(date, from, to)
            from = to
        }
        return out
    }

    /**
     * 걷기 하루 값(2026-12-26 사용자 결정: 걷기는 삼성 헬스 것만, 달리기는 가민 것만).
     * - samsung = 삼성 헬스만 거른 합계, runs = 그 가운데 삼성 헬스가 달리기로 넣은 운동의 거리·길이 → 거리·운동 시간에서 뺀다
     *   (달리기는 가민 것만 쓴다. 걸음은 하루 전체 걸음이라 빼지 않는다).
     * - 자료가 없는 날도 0으로 채워 모두 돌려준다: Health Connect는 빈 날을 빼고 주는데, 그대로 두면 웹이 '7일 내내 0' 안내를 못 띄운다.
     * - mixed = 앱을 가리지 않은 합계(옛 기준). 삼성 것이 0인 칸에만 was로 붙인다. 걷기 값으로는 쓰지 않는다.
     */
    fun walkDays(start: LocalDate, end: LocalDate, fields: Set<String>, samsung: Map<LocalDate, Sums>, runs: Map<LocalDate, Sums>, mixed: Map<LocalDate, Sums>): List<Day> {
        val out = mutableListOf<Day>()
        var d = start
        while (!d.isAfter(end)) {
            val s = samsung[d] ?: Sums()
            val r = runs[d] ?: Sums()
            val all = mixed[d] ?: Sums()
            val now = mapOf(STEPS to s.steps, METERS to Math.round(maxOf(0.0, s.meters - r.meters)), MINUTES to maxOf(0L, s.ms - r.ms) / 60_000)
            val old = mapOf(STEPS to all.steps, METERS to Math.round(all.meters), MINUTES to all.ms / 60_000)
            out += Day(
                date = d,
                steps = now.getValue(STEPS).takeIf { STEPS in fields },
                meters = now.getValue(METERS).takeIf { METERS in fields }?.toDouble(),
                minutes = now.getValue(MINUTES).takeIf { MINUTES in fields },
                was = FIELDS.filter { it in fields && now.getValue(it) == 0L && old.getValue(it) > 0L }.associateWith { old.getValue(it) },
            )
            d = d.plusDays(1)
        }
        return out
    }

    /** 걷기 꼬리표에 보일 앱 이름: 삼성 헬스 숫자가 하나라도 있을 때만(폰에 보이는 이름, 못 찾으면 정해진 이름). */
    fun walkApp(days: List<Day>, label: String?): String? =
        if (days.any { (it.steps ?: 0) > 0 || (it.meters ?: 0.0) > 0 || (it.minutes ?: 0) > 0 }) appName(label) ?: SAMSUNG_NAME else null

    /** 'health:get:<시작일>:<끝일>' → 날짜 범위. 모양이 다르거나·거꾸로거나·31일 넘거나·오늘 뒤거나·30일 전보다 옛날이면 null. */
    fun parseGet(data: String?, today: LocalDate): Pair<LocalDate, LocalDate>? = parseRange(data, GET, today)

    /** 'health:runs:<시작일>:<끝일>' → 날짜 범위. 규칙은 parseGet과 같다. */
    fun parseRuns(data: String?, today: LocalDate): Pair<LocalDate, LocalDate>? = parseRange(data, RUNS, today)

    private fun parseRange(data: String?, head: String, today: LocalDate): Pair<LocalDate, LocalDate>? {
        if (data == null || !data.startsWith(head) || data.length != head.length + 21) return null
        val parts = data.substring(head.length).split(':')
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
        return Day(day.date, steps, meters, minutes, day.was)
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
            if (d.was.isNotEmpty()) sb.append(FIELDS.filter { it in d.was }.joinToString(",", ",\"was\":{", "}") { "\"$it\":${d.was[it]}" })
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

    // ---- HLTH-달리기(요청 4321번, 설계 docs/design/health-runs.md 3·4절) ----

    /** 달리기를 받는 하나뿐인 앱: 가민 커넥트(2026-12-26 사용자 결정). 삼성 헬스가 저절로 잡은 달리기 등 다른 앱 것은 넘기지 않는다. */
    const val GARMIN = "com.garmin.android.apps.connectmobile"

    /** 달리기 한 건의 범위(DB 검사 private.app_repeat_data_ok의 distance 갈래와 같다)와 한 번에 넘기는 최대 건수. */
    const val MAX_RUN_SECONDS = 86_400L
    const val MAX_RUN_METERS = 200_000L
    const val MAX_RUNS = 60

    /**
     * 달리기 운동 기록 한 건. startMs·endMs = 시작·끝(UTC 밀리초), date·start = 폰 시간대의 날짜와 'HH:MM',
     * meters = 그 시간대에 그 앱이 넣은 거리 합(없으면 null), origin = 넣은 앱 패키지, app = 앱 이름(못 찾으면 null).
     */
    data class Run(val startMs: Long, val endMs: Long, val date: LocalDate, val start: String, val meters: Double?, val origin: String, val app: String?)

    private val CLOCK = Regex("([01][0-9]|2[0-3]):[0-5][0-9]")

    /** 넘길 수 있는 달리기인가: 길이 1초~24시간, 거리 1m~200km(반올림), 시작 시각 모양. 아니면 null(거리 0은 넘기지 않는다 — 서버가 1m 이상만 받음). */
    fun cleanRun(run: Run): Run? {
        val sec = (run.endMs - run.startMs) / 1000
        if (sec !in 1..MAX_RUN_SECONDS || !CLOCK.matches(run.start)) return null
        val m = run.meters?.takeIf { !it.isNaN() && !it.isInfinite() }?.let { Math.round(it) }?.takeIf { it in 1..MAX_RUN_METERS } ?: return null
        return run.copy(meters = m.toDouble())
    }

    /** 두 운동이 같은 달리기인가: 겹친 시간이 짧은 쪽 길이의 절반 이상. */
    fun sameRun(a: Run, b: Run): Boolean {
        val overlap = minOf(a.endMs, b.endMs) - maxOf(a.startMs, b.startMs)
        val shorter = minOf(a.endMs - a.startMs, b.endMs - b.startMs)
        return shorter > 0 && overlap * 2 >= shorter
    }

    /** 같은 달리기 둘 가운데 남길 것: 거리가 긴 것, 그다음 먼저 시작한 것. */
    private fun better(a: Run, b: Run): Run {
        val ma = a.meters ?: 0.0
        val mb = b.meters ?: 0.0
        if (ma != mb) return if (ma > mb) a else b
        return if (a.startMs <= b.startMs) a else b
    }

    /** 넘길 달리기 목록: 가민이 넣은 것만, 범위 밖을 버리고, 겹쳐 들어온 같은 달리기는 하나만. 시작 순서. */
    fun pickRuns(runs: List<Run>): List<Run> {
        val kept = mutableListOf<Run>()
        for (r in runs.filter { it.origin == GARMIN }.mapNotNull(::cleanRun).sortedBy { it.startMs }) {
            val i = kept.indexOfFirst { sameRun(it, r) }
            if (i < 0) kept += r else kept[i] = better(kept[i], r)
        }
        return kept.sortedBy { it.startMs }
    }

    /** 앱 → 웹 'health:runs:' 글. 가장 최근 MAX_RUNS건까지. */
    fun runsMessage(runs: List<Run>): String {
        val sb = StringBuilder(RUNS).append("{\"runs\":[")
        var first = true
        for (r in pickRuns(runs).takeLast(MAX_RUNS)) {
            if (!first) sb.append(',')
            first = false
            sb.append("{\"d\":\"").append(r.date).append("\",\"start\":\"").append(r.start).append('"')
            sb.append(",\"sec\":").append((r.endMs - r.startMs) / 1000)
            sb.append(",\"m\":").append((r.meters ?: 0.0).toLong())
            appName(r.app)?.let { sb.append(",\"app\":").append(ShellRules.jsonString(it)) }
            sb.append('}')
        }
        return sb.append("]}").toString()
    }

    /** 달리기를 못 읽었을 때의 답(이유는 걸음과 같은 낱말). */
    fun runsNone(reason: String): String = RUNS + "{\"none\":\"" + (reason.takeIf { it in NONE_REASONS } ?: "failed") + "\"}"

    private val NONE_REASONS = setOf("no-app", "no-permission", "unsupported", "failed", "bad-range")

    /** Health Connect SDK 상태 번호(값만 옮김: SDK_UNAVAILABLE=1, SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED=2, SDK_AVAILABLE=3) → 권한을 보기 전 상태. */
    fun sdkState(status: Int, enabled: Boolean): State? = when {
        !enabled -> State.OFF
        status == 3 -> null
        status == 2 -> State.UPDATE
        else -> State.NO_APP
    }
}
