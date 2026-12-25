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
    private val all = setOf("steps", "m", "min")

    @Test
    fun walkUsesSamsungOnlyAndFillsEmptyDays() {
        val h = 3_600_000L
        // 19일 = 삼성·가민 둘 다, 20일 = 가민만, 21일 = 아무것도 없음.
        val samsung = mapOf(d19 to HealthRules.Sums(8000, 1500.0, h))
        val mixed = mapOf(d19 to HealthRules.Sums(9500, 7000.0, 2 * h), d20 to HealthRules.Sums(4000, 3000.4, h / 2))
        val days = HealthRules.walkDays(d19, today, all, samsung, emptyMap(), mixed)
        assertEquals(day("2026-12-19", 8000, 1500.0, 60), days[0])
        // 가민만 있는 날은 0(다른 앱으로 채우지 않음). 옛 기준 숫자는 was에만.
        assertEquals(day("2026-12-20", 0, 0.0, 0).copy(was = mapOf("steps" to 4000L, "m" to 3000L, "min" to 30L)), days[1])
        // Health Connect가 빼고 준 빈 날도 0으로 채운다(웹의 '7일 내내 0' 안내가 뜨게).
        assertEquals(day("2026-12-21", 0, 0.0, 0), days[2])
        assertEquals(3, days.size)
        assertEquals(
            "health:days:{\"app\":\"삼성 헬스\",\"days\":[{\"d\":\"2026-12-19\",\"steps\":8000,\"m\":1500,\"min\":60}," +
                "{\"d\":\"2026-12-20\",\"steps\":0,\"m\":0,\"min\":0,\"was\":{\"steps\":4000,\"m\":3000,\"min\":30}}," +
                "{\"d\":\"2026-12-21\",\"steps\":0,\"m\":0,\"min\":0}]}",
            HealthRules.daysMessage(days, HealthRules.walkApp(days, null)),
        )
        // 꼬리표: 삼성 숫자가 하나도 없으면 이름도 없다. 폰에 보이는 이름이 있으면 그 이름.
        assertNull(HealthRules.walkApp(days.drop(1), "삼성 헬스"))
        assertEquals("Samsung Health", HealthRules.walkApp(days, "Samsung Health"))
        // 삼성 헬스가 거리를 넣지 않은 날: 걸음만 삼성, 거리는 0 + was.
        val noKm = HealthRules.walkDays(d19, d19, all, mapOf(d19 to HealthRules.Sums(8000)), emptyMap(), mixed)
        assertEquals(listOf(day("2026-12-19", 8000, 0.0, 0).copy(was = mapOf("m" to 7000L, "min" to 120L))), noKm)
        // 허용하지 않은 칸은 값도 was도 없다.
        assertEquals(listOf(day("2026-12-20", 0).copy(was = mapOf("steps" to 4000L))), HealthRules.walkDays(d20, d20, setOf("steps"), samsung, emptyMap(), mixed))
    }

    @Test
    fun walkLeavesOutSamsungRuns() {
        // 삼성 헬스가 달리기로 잡은 몫은 거리·운동 시간에서 빠지고 걸음은 그대로.
        val samsung = mapOf(d20 to HealthRules.Sums(9000, 6200.0, 75 * 60_000L))
        val runs = mapOf(d20 to HealthRules.Sums(meters = 5000.0, ms = 30 * 60_000L))
        assertEquals(listOf(day("2026-12-20", 9000, 1200.0, 45)), HealthRules.walkDays(d20, d20, all, samsung, runs, samsung))
        // 달리기뿐인 날은 0(음수가 되지 않는다). 전에 저장된 몫을 알아보게 was.
        val only = mapOf(d20 to HealthRules.Sums(9000, 5000.0, 30 * 60_000L))
        assertEquals(
            listOf(day("2026-12-20", 9000, 0.0, 0).copy(was = mapOf("m" to 5000L, "min" to 30L))),
            HealthRules.walkDays(d20, d20, all, only, mapOf(d20 to HealthRules.Sums(meters = 5000.2, ms = 31 * 60_000L)), only),
        )
        // 자정을 넘긴 달리기는 날짜마다 나눈다.
        val zone = java.time.ZoneId.of("Asia/Seoul")
        val from = java.time.LocalDateTime.parse("2026-12-19T23:50:00").atZone(zone).toInstant().toEpochMilli()
        val mid = from + 10 * 60_000
        assertEquals(listOf(HealthRules.Slice(d19, from, mid), HealthRules.Slice(d20, mid, mid + 20 * 60_000)), HealthRules.slices(from, mid + 20 * 60_000, zone))
        assertEquals(emptyList<HealthRules.Slice>(), HealthRules.slices(from, from, zone))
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
        assertTrue(HealthRules.PRIVACY_URL.startsWith("https://"))
    }
}
