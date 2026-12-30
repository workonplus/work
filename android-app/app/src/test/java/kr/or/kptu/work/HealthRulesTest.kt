package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.LocalDate

/** HLTH-걷기(요청 4321번): Health Connect 하루 걸음 → 웹2 걷기 카드 다리 글. 걷기는 걸음 수만. 읽기 권한 셋만, 폰에 저장하지 않음. */
class HealthRulesTest {
    private val today = LocalDate.parse("2026-12-21")
    private fun day(d: String, steps: Long, was: Long? = null) = HealthRules.Day(LocalDate.parse(d), steps, was)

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
    fun daysMessageShape() {
        val msg = HealthRules.daysMessage(
            listOf(
                day("2026-12-20", 8412),
                day("2026-12-19", 200_000),
                day("2026-12-20", 1), // 같은 날짜 둘째는 버림
                day("2026-12-18", 200_001), // 범위 밖 → 날짜 없음
                day("2026-12-17", -1),
                day("2026-12-16", 0, 900),
            ),
            " 삼성 헬스 ",
        )
        // 걸음 수만 보낸다(거리·운동 시간 없음).
        assertEquals(
            "health:days:{\"app\":\"삼성 헬스\",\"days\":[{\"d\":\"2026-12-16\",\"steps\":0,\"was\":{\"steps\":900}},{\"d\":\"2026-12-19\",\"steps\":200000},{\"d\":\"2026-12-20\",\"steps\":8412}]}",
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

    private fun run(start: String, minutes: Long, m: Double?, origin: String = HealthRules.GARMIN, day: String = "2026-12-20", app: String? = null): HealthRules.Run {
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

    private val d19 = LocalDate.parse("2026-12-19")
    private val d20 = LocalDate.parse("2026-12-20")

    @Test
    fun walkUsesSamsungStepsOnlyAndFillsEmptyDays() {
        // 19일 = 삼성·가민 둘 다, 20일 = 가민만, 21일 = 아무것도 없음.
        val days = HealthRules.walkDays(d19, today, mapOf(d19 to 8000L), mapOf(d19 to 9500L, d20 to 4000L, today to 0L))
        // 가민만 있는 날은 0(다른 앱으로 채우지 않음), 옛 기준 걸음은 was에만. Health Connect가 빼고 준 빈 날도 0으로 채운다(웹의 '7일 내내 0' 안내가 뜨게).
        assertEquals(listOf(day("2026-12-19", 8000), day("2026-12-20", 0, 4000), day("2026-12-21", 0)), days)
        assertEquals(
            "health:days:{\"app\":\"삼성 헬스\",\"days\":[{\"d\":\"2026-12-19\",\"steps\":8000}," +
                "{\"d\":\"2026-12-20\",\"steps\":0,\"was\":{\"steps\":4000}},{\"d\":\"2026-12-21\",\"steps\":0}]}",
            HealthRules.daysMessage(days, HealthRules.walkApp(days, null)),
        )
        // 꼬리표: 삼성 걸음이 하나도 없으면 이름도 없다. 폰에 보이는 이름이 있으면 그 이름.
        assertNull(HealthRules.walkApp(days.drop(1), "삼성 헬스"))
        assertEquals("Samsung Health", HealthRules.walkApp(days, "Samsung Health"))
    }

    @Test
    fun walkReadsStepsOnlyAndKeepsPermissionSet() {
        // 걷기 읽기에는 거리·운동 기록이 없다(달리기만 쓴다). 권한 묶음은 그대로라 이미 허용한 폰에 다시 묻지 않는다.
        val read = File("src/main/java/kr/or/kptu/work/HealthRead.kt").readText()
        val walk = read.substringAfter("suspend fun daysMessage").substringBefore("suspend fun runSessions")
        assertTrue(walk.contains("StepsRecord.COUNT_TOTAL"))
        for (w in listOf("DistanceRecord", "ExerciseSessionRecord", "METERS", "MINUTES")) assertFalse(w, walk.contains(w))
        assertEquals(listOf("steps", "m", "min"), HealthRules.FIELDS)
        for (r in listOf("StepsRecord::class", "DistanceRecord::class", "ExerciseSessionRecord::class")) assertTrue(r, read.contains("getReadPermission($r)"))
    }

    @Test
    fun runsMessageTakesGarminOnly() {
        val garmin = run("07:00", 30, 5012.4, app = "Garmin Connect")
        val samsung = run("07:01", 31, 5100.0, HealthRules.SAMSUNG)
        val samsungAlone = run("21:00", 25, 4000.0, HealthRules.SAMSUNG)
        val other = run("22:00", 25, 4000.0, "a.b.c")
        val evening = run("19:30", 20, 3000.0)
        val zero = run("12:00", 20, 0.0)
        val none = run("13:00", 20, null)
        val tooLong = run("00:00", 25 * 60, 1000.0, day = "2026-12-19")
        // 가민 것만. 삼성 헬스·다른 앱 달리기는 겹치든 아니든 넣지 않는다. 거리 0·거리 없음·24시간 넘는 것은 버림, 시작 순서.
        assertEquals(
            "health:runs:{\"runs\":[{\"d\":\"2026-12-20\",\"start\":\"07:00\",\"sec\":1800,\"m\":5012,\"app\":\"Garmin Connect\"}," +
                "{\"d\":\"2026-12-20\",\"start\":\"19:30\",\"sec\":1200,\"m\":3000}]}",
            HealthRules.runsMessage(listOf(evening, zero, samsung, samsungAlone, other, none, garmin, tooLong)),
        )
        assertEquals("health:runs:{\"runs\":[]}", HealthRules.runsMessage(listOf(samsung, samsungAlone, other)))
        // 같은 가민 달리기 둘이 겹치면 거리가 긴 쪽.
        assertEquals(listOf(5100L), HealthRules.pickRuns(listOf(run("07:00", 30, 4000.0), run("07:01", 31, 5100.0))).map { it.meters!!.toLong() })
        // 조금만 겹치면(짧은 쪽의 절반 미만) 다른 달리기.
        assertEquals(2, HealthRules.pickRuns(listOf(run("07:00", 30, 5000.0), run("07:20", 30, 5000.0))).size)
        assertEquals("health:runs:{\"runs\":[]}", HealthRules.runsMessage(emptyList()))
        // 가장 최근 것부터 정해진 건수까지만.
        val many = (0 until 70).map { run("%02d:%02d".format(it / 3, it % 3 * 20), 10, 1000.0 + it) }
        assertEquals(HealthRules.MAX_RUNS, HealthRules.runsMessage(many).split("\"d\":").size - 1)
        assertTrue(HealthRules.runsMessage(many).endsWith("\"m\":1069}]}"))
        assertEquals("health:runs:{\"none\":\"no-permission\"}", HealthRules.runsNone("no-permission"))
        assertEquals("health:runs:{\"none\":\"failed\"}", HealthRules.runsNone("\"}x"))
        assertEquals(" KPTUHealth/3", HealthRules.UA)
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
        assertTrue(HealthRules.PRIVACY_URL.startsWith("https://bokdoong.com/work/about/privacy/"))
    }
}
