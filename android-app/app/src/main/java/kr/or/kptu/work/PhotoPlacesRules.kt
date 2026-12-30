package kr.or.kptu.work

import java.util.Locale

/**
 * 사진 장소별 보기(이슈 #5455, 설계 docs/design/photo-more-features.md 4절 ⑤-2 '폰 앱 다리'): 폰 사진 위치 모아 두기의 규칙(안드로이드 없이 시험).
 * - 사진마다 고친 시각·크기·위치를 앱 안 파일 한 줄로 기억하고, 바뀐 사진만 다시 읽는다.
 * - 사진별 좌표는 이 다리로 앱 안 화면까지만 간다. 서버로 보내지 않고 로그에 쓰지 않는다.
 */
object PhotoPlacesRules {
    /** lat·lon이 null이면 위치가 없는 사진. fails > 0이면 파일을 못 읽은 것(FAIL_MAX번까지 다음 실행에서 다시 읽는다). */
    data class Entry(val modSec: Long, val size: Long, val lat: Double?, val lon: Double?, val fails: Int = 0)

    /** 안 바뀐 사진인데 읽기만 실패한 것은 이만큼 해 보고 그만둔다(깨진 파일을 날마다 다시 열지 않게). */
    const val FAIL_MAX = 3
    /** 이만큼 읽을 때마다 파일에 적는다(앱이 꺼져도 읽은 데서 잇는다). */
    const val SAVE_EVERY = 200
    /** 저절로 한 번 돌 때의 시간(WorkManager 한 번 10분 한도 안). */
    const val RUN_MS = 8 * 60 * 1000L
    /** 저절로 읽기: 충전 중일 때만 6시간마다. 화면이 켜져 있으면 쉬고 BACKOFF_MIN 간격으로 다시 본다. */
    const val PERIOD_HOURS = 6L
    const val BACKOFF_MIN = 15L
    /** 알림은 1초에 한 번까지. */
    const val SAY_MS = 1000L

    private const val HEAD = "photo-places 1"

    /** 이 기억을 지금 그 사진에 쓸 수 있나(고친 시각·크기가 같음). */
    fun fresh(e: Entry?, m: PhoneMediaRules.Media): Boolean = e != null && e.modSec == m.modSec && e.size == m.size

    /** 아직 안 읽은 사진인가(기억이 없거나 파일이 바뀜). 읽기만 실패한 것은 화면에는 '읽음, 위치 없음'으로 센다. */
    fun unread(e: Entry?, m: PhoneMediaRules.Media): Boolean = !fresh(e, m)

    /** 이번에 읽을 사진: 안 읽은 것(가장 최근부터) 다음에 전에 못 읽은 것. 동영상은 뺀다. */
    fun plan(list: List<PhoneMediaRules.Media>, known: Map<Long, Entry>): List<PhoneMediaRules.Media> {
        val photos = list.filter { !it.video }.sortedByDescending { it.takenMs }
        return photos.filter { unread(known[it.id], it) } +
            photos.filter { m -> val e = known[m.id]; fresh(e, m) && e!!.fails in 1 until FAIL_MAX }
    }

    /** 읽은 결과 한 장. loc = null이면 위치 없음, ok = false면 파일을 못 읽음. */
    fun entry(m: PhoneMediaRules.Media, loc: DoubleArray?, ok: Boolean, before: Entry?): Entry {
        val has = ok && loc != null && loc.size == 2 && PhotoMetaRules.validLoc(loc[0], loc[1])
        val fails = if (ok) 0 else (if (fresh(before, m)) before!!.fails else 0) + 1
        return Entry(m.modSec, m.size, if (has) loc!![0] else null, if (has) loc!![1] else null, fails)
    }

    /** 폰에서 사라진 사진의 기억을 버린다. 사진 전체를 볼 수 있을 때만(고른 사진만 허락이면 목록이 일부라 버리지 않음). */
    fun prune(known: Map<Long, Entry>, list: List<PhoneMediaRules.Media>, full: Boolean): Map<Long, Entry> {
        if (!full) return known
        val ids = list.mapTo(HashSet()) { it.id }
        return known.filterKeys { it in ids }
    }

    // ── 앱 안 파일(백업에서 빠지는 앱 전용 폴더) ──

    fun encode(known: Map<Long, Entry>): String {
        val sb = StringBuilder(HEAD).append('\n')
        for ((id, e) in known) {
            sb.append(id).append('\t').append(e.modSec).append('\t').append(e.size).append('\t')
                .append(num(e.lat, "")).append('\t').append(num(e.lon, "")).append('\t').append(e.fails).append('\n')
        }
        return sb.toString()
    }

    /** 모양이 틀린 줄은 버린다(그 사진만 다시 읽음). 판이 다르면 모두 버린다. */
    fun decode(text: String?): Map<Long, Entry> {
        if (text == null) return emptyMap()
        val out = LinkedHashMap<Long, Entry>()
        val lines = text.lineSequence().iterator()
        if (!lines.hasNext() || lines.next() != HEAD) return emptyMap()
        for (line in lines) {
            val p = line.split('\t')
            if (p.size != 6) continue
            val id = p[0].toLongOrNull() ?: continue
            val mod = p[1].toLongOrNull() ?: continue
            val size = p[2].toLongOrNull() ?: continue
            val fails = p[5].toIntOrNull()?.takeIf { it >= 0 } ?: continue
            val lat = p[3].toDoubleOrNull()
            val lon = p[4].toDoubleOrNull()
            if (p[3].isNotEmpty() || p[4].isNotEmpty()) {
                if (!PhotoMetaRules.validLoc(lat, lon)) continue
            }
            out[id] = Entry(mod, size, lat, lon, fails)
        }
        return out
    }

    // ── 다리 ──

    const val READ = "photos:places:read"

    /** 읽는 동안·끝났을 때 알림. 좌표·이름 없이 장수만. */
    fun sayMessage(loc: Boolean, run: Boolean, left: Int, total: Int): String =
        "photos:places:{\"loc\":$loc,\"run\":$run,\"left\":$left,\"total\":$total}"

    /** 안 읽은 장수(동영상 뺌). */
    fun left(list: List<PhoneMediaRules.Media>, known: Map<Long, Entry>): Int = list.count { !it.video && unread(known[it.id], it) }

    /**
     * places 읽기의 답. list = 끈 폴더를 뺀 폰 사진. 위치를 이미 읽은 사진만 rows에 넣고(위치 없으면 null), 안 읽은 것은 left로만 센다.
     * 칸 차례는 DB 함수 app_photo_place_points와 같다: 번호·이름·찍은 때(ms)·날(서울)·위도·경도·크기·가로·세로·어림.
     * 사진 위치 허락이 없으면(거둔 뒤 포함) 전에 읽어 둔 좌표도 넘기지 않는다.
     */
    fun placesJson(list: List<PhoneMediaRules.Media>, known: Map<Long, Entry>, loc: Boolean, run: Boolean): String {
        var left = 0
        var none = 0
        val sb = StringBuilder("{\"ok\":true,\"loc\":").append(loc).append(",\"run\":").append(run).append(",\"rows\":[")
        var first = true
        for (m in list) {
            if (m.video) continue
            val e = known[m.id]
            if (!loc || unread(e, m)) {
                left++
                continue
            }
            if (e!!.lat == null) none++
            if (!first) sb.append(',')
            first = false
            sb.append("[\"").append(m.id).append("\",").append(ShellRules.jsonString(m.name.take(255))).append(',').append(m.takenMs)
                .append(",\"").append(PhoneMediaRules.day(m.takenMs)).append("\",")
                .append(num(e.lat, "null")).append(',').append(num(e.lon, "null")).append(',')
                .append(if (m.size >= 0) m.size.toString() else "null").append(',')
                .append(if (m.width > 0) m.width.toString() else "null").append(',')
                .append(if (m.height > 0) m.height.toString() else "null").append(',').append(m.approx).append(']')
        }
        return sb.append("],\"left\":").append(left).append(",\"none\":").append(none).append('}').toString()
    }

    /** 좌표 글: 소수 여섯 자리(약 0.1m), 언어 설정과 상관없이 점. */
    private fun num(v: Double?, none: String): String = if (v == null) none else String.format(Locale.ROOT, "%.6f", v)
}
