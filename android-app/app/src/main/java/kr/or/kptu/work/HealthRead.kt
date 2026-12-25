package kr.or.kptu.work

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.metadata.DataOrigin
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.aggregate.AggregationResult
import androidx.health.connect.client.time.TimeRangeFilter
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.Period
import java.time.ZoneId

/**
 * HLTH-걷기(요청 4321번, 설계 docs/design/health-steps.md 2-1·2-2절): Health Connect에서 하루별 걸음·거리·운동 시간 합계를 **읽기만** 한다.
 * HLTH-달리기(설계 docs/design/health-runs.md)는 아래 runsMessage — 같은 권한으로 달리기 운동 기록만 읽는다.
 * - 권한은 읽기 셋뿐(READ_STEPS·READ_DISTANCE·READ_EXERCISE). 쓰기·뒤에서 읽기·옛 기록 권한은 선언하지 않는다.
 * - 걷기는 삼성 헬스가 넣은 것만, 달리기는 가민이 넣은 것만 쓴다(2026-12-26 사용자 결정). 앱 거르기·빼기 규칙은 HealthRules.
 * - 기록을 직접 더하지 않고 합계 묻기(aggregateGroupByPeriod)만 쓴다. 앱을 가리지 않은 합계도 한 번 묻지만, 전에 저장한 숫자를 새 기준으로 맞출 때만 쓴다(was).
 * - 운동 시간 = 삼성 헬스 운동 기록 길이의 합에서 달리기를 뺀 것(이름 '운동 시간'). 삼성 헬스의 '활동 시간'과 같은 자료형은 Health Connect에 없다.
 * - 하루 = 폰 시간대의 0시~24시. 허용하지 않은 칸은 묻지 않는다(묻으면 권한 오류가 난다).
 * - 결과는 메모리에서 다리 글(HealthRules.daysMessage)로만 넘기고 저장하지 않는다.
 */
object HealthRead {
    val PERMISSIONS: Map<String, String> = mapOf(
        HealthRules.STEPS to HealthPermission.getReadPermission(StepsRecord::class),
        HealthRules.METERS to HealthPermission.getReadPermission(DistanceRecord::class),
        HealthRules.MINUTES to HealthPermission.getReadPermission(ExerciseSessionRecord::class),
    )

    /** 권한을 보기 전 상태(꺼진 판·없음·업데이트 필요). 쓸 수 있으면 null. */
    fun sdkState(context: Context): HealthRules.State? =
        HealthRules.sdkState(if (BuildConfig.HEALTH) HealthConnectClient.getSdkStatus(context) else 0, BuildConfig.HEALTH)

    /** 지금 허용된 칸(steps·m·min). */
    suspend fun granted(context: Context): Set<String> {
        val have = HealthConnectClient.getOrCreate(context).permissionController.getGrantedPermissions()
        return PERMISSIONS.filterValues { it in have }.keys
    }

    /** 상태 글 하나. 실패하면 no-app으로 알리지 않고 failed 사유로(웹은 숫자 없이 둔다). */
    suspend fun stateMessage(context: Context): String {
        sdkState(context)?.let { return HealthRules.stateMessage(it) }
        val fields = granted(context)
        return HealthRules.stateMessage(if (fields.isEmpty()) HealthRules.State.ASK else HealthRules.State.READY, fields)
    }

    /** 날짜 범위의 하루별 합계 → 다리 글. 허용 칸이 없으면 no-permission. */
    suspend fun daysMessage(context: Context, start: LocalDate, end: LocalDate): String {
        sdkState(context)?.let { return HealthRules.noneMessage(if (it == HealthRules.State.OFF) "unsupported" else "no-app") }
        val client = HealthConnectClient.getOrCreate(context)
        val fields = granted(context)
        if (fields.isEmpty()) return HealthRules.noneMessage("no-permission")
        val metrics = mutableSetOf<AggregateMetric<*>>()
        if (HealthRules.STEPS in fields) metrics += StepsRecord.COUNT_TOTAL
        if (HealthRules.METERS in fields) metrics += DistanceRecord.DISTANCE_TOTAL
        if (HealthRules.MINUTES in fields) metrics += ExerciseSessionRecord.EXERCISE_DURATION_TOTAL
        val samsung = setOf(DataOrigin(HealthRules.SAMSUNG))
        val mine = sums(client, metrics, start, end, samsung)
        val runs = if (HealthRules.MINUTES in fields) samsungRuns(client, metrics - StepsRecord.COUNT_TOTAL, start, end, samsung) else emptyMap()
        val days = HealthRules.walkDays(start, end, fields, mine, runs, sums(client, metrics, start, end, emptySet()))
        return HealthRules.daysMessage(days, HealthRules.walkApp(days, label(context, HealthRules.SAMSUNG)))
    }

    /** 하루별 합계. origins가 비면 앱을 가리지 않는다. */
    private suspend fun sums(client: HealthConnectClient, metrics: Set<AggregateMetric<*>>, start: LocalDate, end: LocalDate, origins: Set<DataOrigin>): Map<LocalDate, HealthRules.Sums> =
        client.aggregateGroupByPeriod(
            AggregateGroupByPeriodRequest(
                metrics = metrics,
                timeRangeFilter = TimeRangeFilter.between(start.atStartOfDay(), end.plusDays(1).atStartOfDay()),
                timeRangeSlicer = Period.ofDays(1),
                dataOriginFilter = origins,
            ),
        ).associate { it.startTime.toLocalDate() to sumsOf(it.result) }

    private fun sumsOf(r: AggregationResult) = HealthRules.Sums(
        steps = r[StepsRecord.COUNT_TOTAL] ?: 0L,
        meters = r[DistanceRecord.DISTANCE_TOTAL]?.inMeters ?: 0.0,
        ms = r[ExerciseSessionRecord.EXERCISE_DURATION_TOTAL]?.toMillis() ?: 0L,
    )

    /** 삼성 헬스가 달리기로 넣은 운동의 날짜별 거리·길이(걷기에서 뺄 몫). 길이도 하루 합계와 같은 합계 묻기로 잰다(멈춘 시간 셈이 어긋나지 않게). */
    private suspend fun samsungRuns(client: HealthConnectClient, metrics: Set<AggregateMetric<*>>, start: LocalDate, end: LocalDate, samsung: Set<DataOrigin>): Map<LocalDate, HealthRules.Sums> {
        val out = mutableMapOf<LocalDate, HealthRules.Sums>()
        val zone = ZoneId.systemDefault()
        for (s in runSessions(client, start, end, samsung)) for (p in HealthRules.slices(s.startTime.toEpochMilli(), s.endTime.toEpochMilli(), zone)) {
            val got = sumsOf(
                client.aggregate(
                    AggregateRequest(
                        metrics = metrics,
                        timeRangeFilter = TimeRangeFilter.between(Instant.ofEpochMilli(p.fromMs), Instant.ofEpochMilli(p.toMs)),
                        dataOriginFilter = samsung,
                    ),
                ),
            )
            val was = out[p.date] ?: HealthRules.Sums()
            out[p.date] = HealthRules.Sums(meters = was.meters + got.meters, ms = was.ms + got.ms)
        }
        return out
    }

    /** 그 앱이 넣은 달리기·러닝머신 운동 기록. */
    private suspend fun runSessions(client: HealthConnectClient, start: LocalDate, end: LocalDate, origins: Set<DataOrigin>): List<ExerciseSessionRecord> {
        val sessions = mutableListOf<ExerciseSessionRecord>()
        var token: String? = null
        var pages = 0
        do {
            val page = client.readRecords(
                ReadRecordsRequest(
                    recordType = ExerciseSessionRecord::class,
                    timeRangeFilter = TimeRangeFilter.between(start.atStartOfDay(), end.plusDays(1).atStartOfDay()),
                    dataOriginFilter = origins,
                    pageToken = token,
                ),
            )
            for (s in page.records) {
                if (s.exerciseType == ExerciseSessionRecord.EXERCISE_TYPE_RUNNING || s.exerciseType == ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL) sessions += s
            }
            token = page.pageToken
            pages++
        } while (!token.isNullOrEmpty() && pages < 5)
        return sessions
    }

    /**
     * HLTH-달리기(요청 4321번, 설계 docs/design/health-runs.md 3절): 날짜 범위에 가민이 넣은 달리기·러닝머신 운동 기록 → 다리 글.
     * - 새 권한 없음: 운동(READ_EXERCISE)·거리(READ_DISTANCE) 둘 다 허용돼 있어야 한다. 하나라도 없으면 no-permission.
     * - 거리는 운동 한 건마다 그 시간대 + 그 운동을 넣은 앱으로 좁혀 합계를 묻는다(다른 앱이 같은 시간에 넣은 거리가 섞이지 않게).
     * - 걷기·자전거·근력 등 다른 운동은 넘기지 않는다. 심박·경로·속도는 읽지 않는다.
     * - 결과는 메모리에서 다리 글로만 넘기고 저장하지 않는다.
     */
    suspend fun runsMessage(context: Context, start: LocalDate, end: LocalDate): String {
        sdkState(context)?.let { return HealthRules.runsNone(if (it == HealthRules.State.OFF) "unsupported" else "no-app") }
        val client = HealthConnectClient.getOrCreate(context)
        val fields = granted(context)
        if (HealthRules.MINUTES !in fields || HealthRules.METERS !in fields) return HealthRules.runsNone("no-permission")
        val zone = ZoneId.systemDefault()
        val names = mutableMapOf<String, String?>()
        val runs = mutableListOf<HealthRules.Run>()
        for (s in runSessions(client, start, end, setOf(DataOrigin(HealthRules.GARMIN)))) {
            if (!s.endTime.isAfter(s.startTime)) continue
            val origin = s.metadata.dataOrigin
            val at = s.startZoneOffset?.let { LocalDateTime.ofInstant(s.startTime, it) } ?: LocalDateTime.ofInstant(s.startTime, zone)
            val day = at.toLocalDate()
            if (day.isBefore(start) || day.isAfter(end)) continue
            val meters = client.aggregate(
                AggregateRequest(
                    metrics = setOf(DistanceRecord.DISTANCE_TOTAL),
                    timeRangeFilter = TimeRangeFilter.between(s.startTime, s.endTime),
                    dataOriginFilter = setOf(origin),
                ),
            )[DistanceRecord.DISTANCE_TOTAL]?.inMeters
            val app = names.getOrPut(origin.packageName) { label(context, origin.packageName) }
            runs += HealthRules.Run(
                startMs = s.startTime.toEpochMilli(),
                endMs = s.endTime.toEpochMilli(),
                date = day,
                start = "%02d:%02d".format(at.hour, at.minute),
                meters = meters,
                origin = origin.packageName,
                app = app,
            )
        }
        return HealthRules.runsMessage(runs)
    }

    /** 다른 앱 이름은 매니페스트 <queries>에 적은 앱(삼성 헬스)만 보인다(안드로이드 11+ 앱 보기 제한). 못 찾으면 null. */
    @Suppress("DEPRECATION")
    private fun label(context: Context, pkg: String): String? = try {
        val pm = context.packageManager
        pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    } catch (_: Exception) {
        null
    }
}
