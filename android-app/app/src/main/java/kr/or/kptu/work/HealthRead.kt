package kr.or.kptu.work

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.time.TimeRangeFilter
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.Period
import java.time.ZoneId

/**
 * HLTH-걷기(요청 4321번, 설계 docs/design/health-steps.md 2-1·2-2절): Health Connect에서 하루별 걸음·거리·운동 시간 합계를 **읽기만** 한다.
 * HLTH-달리기(설계 docs/design/health-runs.md)는 아래 runsMessage — 같은 권한으로 달리기 운동 기록만 읽는다.
 * - 권한은 읽기 셋뿐(READ_STEPS·READ_DISTANCE·READ_EXERCISE). 쓰기·뒤에서 읽기·옛 기록 권한은 선언하지 않는다.
 * - 여러 앱(삼성 헬스·워치·다른 걸음 앱)이 겹쳐 넣은 기록을 두 번 세지 않도록 기록을 직접 더하지 않고 합계 묻기(aggregateGroupByPeriod)만 쓴다.
 * - 운동 시간 = 운동 기록 길이의 합(결정 D2 가안, 이름 '운동 시간'). 삼성 헬스의 '활동 시간'과 같은 자료형은 Health Connect에 없다.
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
        val groups = client.aggregateGroupByPeriod(
            AggregateGroupByPeriodRequest(
                metrics = metrics,
                timeRangeFilter = TimeRangeFilter.between(start.atStartOfDay(), end.plusDays(1).atStartOfDay()),
                timeRangeSlicer = Period.ofDays(1),
            ),
        )
        val origins = mutableMapOf<String, Int>()
        val days = groups.map { g ->
            val r = g.result
            for (o in r.dataOrigins) if (o.packageName != context.packageName) origins[o.packageName] = (origins[o.packageName] ?: 0) + 1
            HealthRules.Day(
                date = g.startTime.toLocalDate(),
                steps = if (HealthRules.STEPS in fields) r[StepsRecord.COUNT_TOTAL] ?: 0L else null,
                meters = if (HealthRules.METERS in fields) r[DistanceRecord.DISTANCE_TOTAL]?.inMeters ?: 0.0 else null,
                minutes = if (HealthRules.MINUTES in fields) (r[ExerciseSessionRecord.EXERCISE_DURATION_TOTAL]?.toMinutes() ?: 0L) else null,
            )
        }
        // 꼬리표에 보일 앱 이름: 가장 많은 날에 숫자를 넣은 앱 하나(폰에 깔린 앱 이름, 못 찾으면 없음).
        val top = origins.maxByOrNull { it.value }?.key
        return HealthRules.daysMessage(days, top?.let { label(context, it) })
    }

    /**
     * HLTH-달리기(요청 4321번, 설계 docs/design/health-runs.md 3절): 날짜 범위의 달리기·러닝머신 운동 기록 → 다리 글.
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
        val sessions = mutableListOf<ExerciseSessionRecord>()
        var token: String? = null
        var pages = 0
        do {
            val page = client.readRecords(
                ReadRecordsRequest(
                    recordType = ExerciseSessionRecord::class,
                    timeRangeFilter = TimeRangeFilter.between(start.atStartOfDay(), end.plusDays(1).atStartOfDay()),
                    pageToken = token,
                ),
            )
            for (s in page.records) {
                if (s.exerciseType == ExerciseSessionRecord.EXERCISE_TYPE_RUNNING || s.exerciseType == ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL) sessions += s
            }
            token = page.pageToken
            pages++
        } while (!token.isNullOrEmpty() && pages < 5)
        val names = mutableMapOf<String, String?>()
        val runs = mutableListOf<HealthRules.Run>()
        for (s in sessions) {
            if (!s.endTime.isAfter(s.startTime)) continue
            val origin = s.metadata.dataOrigin
            if (origin.packageName == context.packageName) continue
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
