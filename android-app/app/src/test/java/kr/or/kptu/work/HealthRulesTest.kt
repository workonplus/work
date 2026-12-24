package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.LocalDate

/** HLTH-걷기(요청 4321번): Health Connect 하루 합계 → 웹2 걷기 카드 다리 글. 읽기 권한 셋만, 폰에 저장하지 않음. */
class HealthRulesTest {
    private val today = LocalDate.parse("2026-12-21")
    private fun day(d: String, steps: Long? = null, m: Double? = null, min: Long? = null) = HealthRules.Day(LocalDate.parse(d), steps, m, min)

    @Test
    fun getRangeIsCheckedStrictly() {
        assertEquals(LocalDate.parse("2026-12-15") to today, HealthRules.parseGet("health:get:2026-12-15:2026-12-21", today))
        assertEquals(today to today, HealthRules.parseGet("health:get:2026-12-21:2026-12-21", today))
        // 30일 전까지, 31일까지.
        assertEquals(LocalDate.parse("2026-11-21") to today, HealthRules.parseGet("health:get:2026-11-21:2026-12-21", today))
        for (bad in listOf(
            null, "", "health:get:", "health:get:2026-12-15", "health:get:2026-12-15:2026-12-21:x",
            "health:get:2026-12-21:2026-12-15", // 거꾸로
            "health:get:2026-12-21:2026-12-22", // 오늘 뒤
            "health:get:2026-11-20:2026-12-01", // 30일 전보다 옛날
            "health:get:2026-12-1x:2026-12-21", "health:get:2026-13-01:2026-12-21", "health:get:2026-02-30:2026-03-01",
            "health:get: 2026-12-15:2026-12-21", "health:get:2026-12-15:2026-12-21\n", "photos:get:2026-12-15:2026-12-21",
        )) assertNull(bad, HealthRules.parseGet(bad, today))
    }

    @Test
    fun cleanKeepsOnlyRangesAndRoundsMeters() {
        assertEquals(day("2026-12-20", 8412, 6120.0, 34), HealthRules.clean(day("2026-12-20", 8412, 6119.6, 34)))
        assertEquals(day("2026-12-20", 0, 0.0, 0), HealthRules.clean(day("2026-12-20", 0, 0.2, 0)))
        // 범위 밖 칸만 버린다.
        assertEquals(day("2026-12-20", null, 300000.0, 1440), HealthRules.clean(day("2026-12-20", 200001, 300000.4, 1440)))
        assertEquals(day("2026-12-20", 200000, null, null), HealthRules.clean(day("2026-12-20", 200000, 300000.6, 1441)))
        assertEquals(day("2026-12-20", 5, null, null), HealthRules.clean(day("2026-12-20", 5, Double.NaN, -1)))
        assertEquals(day("2026-12-20", 5, null, null), HealthRules.clean(day("2026-12-20", 5, Double.POSITIVE_INFINITY, null)))
        // 세 칸 모두 없으면 그 날을 보내지 않는다.
        assertNull(HealthRules.clean(day("2026-12-20", -1, -3.0, 2000)))
        assertNull(HealthRules.clean(day("2026-12-20")))
    }

    @Test
    fun daysMessageShape() {
        val msg = HealthRules.daysMessage(
            listOf(
                day("2026-12-20", 8412, 6119.6, 34),
                day("2026-12-19", 7000, null, null), // 거리·운동 권한 없음 → 칸 없음
                day("2026-12-20", 1, 1.0, 1), // 같은 날짜 둘째는 버림
                day("2026-12-18"), // 숫자 없음 → 날짜 없음
            ),
            " 삼성 헬스 ",
        )
        assertEquals(
            "health:days:{\"app\":\"삼성 헬스\",\"days\":[{\"d\":\"2026-12-19\",\"steps\":7000},{\"d\":\"2026-12-20\",\"steps\":8412,\"m\":6120,\"min\":34}]}",
            msg,
        )
        assertEquals("health:days:{\"days\":[]}", HealthRules.daysMessage(emptyList(), null))
        // 앱 이름은 JSON 안에서만, 이상하면 뺀다.
        assertEquals("health:days:{\"app\":\"a\\\"b\\u003cc\",\"days\":[]}", HealthRules.daysMessage(emptyList(), "a\"b<c"))
        for (bad in listOf("", "   ", "줄\n바꿈", "x".repeat(41))) assertEquals("health:days:{\"days\":[]}", HealthRules.daysMessage(emptyList(), bad))
        assertEquals("x".repeat(40), HealthRules.appName("x".repeat(40)))
    }

    @Test
    fun stateAndNoneMessages() {
        assertEquals("health:state:ready:steps,m,min", HealthRules.stateMessage(HealthRules.State.READY, setOf("min", "steps", "m")))
        assertEquals("health:state:ready:steps", HealthRules.stateMessage(HealthRules.State.READY, setOf("steps", "heart")))
        assertEquals("health:state:ask", HealthRules.stateMessage(HealthRules.State.READY, emptySet()))
        assertEquals("health:state:ask", HealthRules.stateMessage(HealthRules.State.ASK, setOf("steps")))
        assertEquals("health:state:no-app", HealthRules.stateMessage(HealthRules.State.NO_APP))
        assertEquals("health:state:update", HealthRules.stateMessage(HealthRules.State.UPDATE))
        assertEquals("health:state:off", HealthRules.stateMessage(HealthRules.State.OFF))
        assertEquals("health:none:no-permission", HealthRules.noneMessage("no-permission"))
        assertEquals("health:none:failed", HealthRules.noneMessage("<script>"))
        // SDK 상태 번호: 3 = 쓸 수 있음(권한을 본다), 2 = 업데이트 필요, 그 밖 = 없음. 꺼진 판은 늘 off.
        assertNull(HealthRules.sdkState(3, true))
        assertEquals(HealthRules.State.UPDATE, HealthRules.sdkState(2, true))
        assertEquals(HealthRules.State.NO_APP, HealthRules.sdkState(1, true))
        assertEquals(HealthRules.State.OFF, HealthRules.sdkState(3, false))
    }

    private fun run(start: String, minutes: Long, m: Double?, origin: String = "com.sec.android.app.shealth", day: String = "2026-12-20", app: String? = null): HealthRules.Run {
        val at = java.time.LocalDateTime.parse("${day}T$start:00").toInstant(java.time.ZoneOffset.ofHours(9)).toEpochMilli()
        return HealthRules.Run(at, at + minutes * 60_000, LocalDate.parse(day), start, m, origin, app)
    }

    @Test
    fun runsRangeUsesTheSameRulesAsDays() {
        val today = LocalDate.parse("2026-12-24")
        assertEquals(LocalDate.parse("2026-12-18") to today, HealthRules.parseRuns("health:runs:2026-12-18:2026-12-24", today))
        assertEquals(LocalDate.parse("2026-11-25") to LocalDate.parse("2026-12-24"), HealthRules.parseRuns("health:runs:2026-11-25:2026-12-24", today))
        for (bad in listOf("health:runs:2026-12-24:2026-12-18", "health:runs:2026-12-18:2026-12-25", "health:runs:2026-11-23:2026-12-24",
            "health:get:2026-12-18:2026-12-24", "health:runs:2026-12-18:2026-12-24x", "health:runs:", null)) assertNull(bad, HealthRules.parseRuns(bad, today))
        // 걸음 묻기는 달리기 글을 받지 않는다.
        assertNull(HealthRules.parseGet("health:runs:2026-12-18:2026-12-24", today))
    }

    @Test
    fun runsMessageKeepsOneOfOverlappingAndDropsBad() {
        val garmin = run("07:00", 30, 5012.4, HealthRules.GARMIN, app = "Garmin Connect")
        val samsung = run("07:01", 31, 5100.0)
        val evening = run("19:30", 20, 3000.0)
        val zero = run("12:00", 20, 0.0)
        val none = run("13:00", 20, null)
        val tooLong = run("00:00", 25 * 60, 1000.0, day = "2026-12-19")
        // 같은 달리기(절반 이상 겹침)는 가민 것 하나, 거리 0·거리 없음·24시간 넘는 것은 버림, 시작 순서.
        assertEquals(
            "health:runs:{\"runs\":[{\"d\":\"2026-12-20\",\"start\":\"07:00\",\"sec\":1800,\"m\":5012,\"app\":\"Garmin Connect\"}," +
                "{\"d\":\"2026-12-20\",\"start\":\"19:30\",\"sec\":1200,\"m\":3000}]}",
            HealthRules.runsMessage(listOf(evening, zero, samsung, none, garmin, tooLong)),
        )
        // 가민 것이 없으면 거리가 긴 쪽.
        assertEquals(listOf(5100L), HealthRules.pickRuns(listOf(run("07:00", 30, 4000.0, "a"), samsung)).map { it.meters!!.toLong() })
        // 조금만 겹치면(짧은 쪽의 절반 미만) 다른 달리기.
        assertEquals(2, HealthRules.pickRuns(listOf(run("07:00", 30, 5000.0), run("07:20", 30, 5000.0))).size)
        assertEquals("health:runs:{\"runs\":[]}", HealthRules.runsMessage(emptyList()))
        // 가장 최근 것부터 정해진 건수까지만.
        val many = (0 until 70).map { run("%02d:%02d".format(it / 3, it % 3 * 20), 10, 1000.0 + it) }
        assertEquals(HealthRules.MAX_RUNS, HealthRules.runsMessage(many).split("\"d\":").size - 1)
        assertTrue(HealthRules.runsMessage(many).endsWith("\"m\":1069}]}"))
        assertEquals("health:runs:{\"none\":\"no-permission\"}", HealthRules.runsNone("no-permission"))
        assertEquals("health:runs:{\"none\":\"failed\"}", HealthRules.runsNone("\"}x"))
        assertEquals(" KPTUHealth/2", HealthRules.UA)
    }

    @Test
    fun manifestAsksReadOnlyThree() {
        // 읽기 셋만. 쓰기·뒤에서 읽기·옛 기록 읽기·다른 건강 자료 권한은 선언하지 않는다(설계 6절).
        val main = File("src/main/AndroidManifest.xml").readText()
        val health = Regex("""android\.permission\.health\.[A-Z_]+""").findAll(main).map { it.value }.toSet()
        assertEquals(
            setOf("android.permission.health.READ_STEPS", "android.permission.health.READ_DISTANCE", "android.permission.health.READ_EXERCISE"),
            health,
        )
        assertFalse(main.contains("WRITE_STEPS") || main.contains("IN_BACKGROUND") || main.contains("HEALTH_DATA_HISTORY"))
        // 권한 설명 화면 두 입구(13 이하·14 이상)가 같은 화면으로 간다.
        assertTrue(main.contains("androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE"))
        assertTrue(main.contains("android.intent.action.VIEW_PERMISSION_USAGE"))
        assertTrue(main.contains("android.intent.category.HEALTH_PERMISSIONS"))
        assertTrue(main.contains("android:permission=\"android.permission.START_VIEW_PERMISSION_USAGE\""))
        // 앱은 Health Connect 숫자를 폰에 저장하지 않는다: 읽기 파일에 저장소·파일 쓰기 호출이 없다.
        val read = File("src/main/java/kr/or/kptu/work/HealthRead.kt").readText()
        for (w in listOf("SharedPreferences", "getSharedPreferences", "openFileOutput", "FileOutputStream", "insertRecords", "deleteRecords", "updateRecords")) {
            assertFalse(w, read.contains(w))
        }
        assertTrue(HealthRules.PRIVACY_URL.startsWith("https://"))
    }
}
