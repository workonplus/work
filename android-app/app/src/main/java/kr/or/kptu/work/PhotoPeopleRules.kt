package kr.or.kptu.work

import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlin.math.abs

/**
 * PHOTO-사람 ③ 폰 앱 몫(설계 docs/design/photo-people.md 3-2·3-3·4-3절, 칸 약속 docs/design/photo-people-screen.md 1절):
 * 폰이 폰 안에서 얼굴을 찾아 숫자값을 만들고, 내 작업공간 서버 표(app_photo_faces·app_photo_clusters)에 얼굴 줄을 올린다.
 * 여기는 안드로이드 없이 시험하는 규칙이다(PhotoPeopleTest): 상자·좋은 정도 계산, 숫자값 글 모양, 새 얼굴 자리 정하기(아는 사람·묻기·묶음),
 * 서버 주소·본문 모양과 그 검사, 답 읽기, 하루 상한(실행 수·데이터), 끝 모양과 다음 일.
 * - 원본 사진·작은 그림은 폰 밖으로 나가지 않는다. 서버로 가는 것은 사진 열쇠(ms:<번호>, 원드라이브 사진은 그 번호)·상자·숫자값·좋은 정도·상태·찍은 날뿐이다.
 * - 서버 허용(photo_people)이 없으면 사진을 훑지도 올리지도 않는다. 서버가 거절(403)하면 되풀이하지 않고 쉰다.
 * - 사람 이름은 폰이 읽지도 쓰지도 않는다(사람 번호만). 숫자값·상자·사진 번호는 로그·알림·화면 다리 글에 내지 않는다.
 * - 묶기 뒷정리(칸 약속 1-2절, 맨 아래 tidy): 숨긴 지 10분 지난 묶음의 얼굴은 숫자값을 비워 '안 모음'으로 두고 묶음 줄을 지운다.
 *   화면에서 [아니에요]를 눌렀거나 사람·묶음이 지워져 자리가 없어진 얼굴은 서버에 남은 숫자값으로 다시 견줘 자리를 준다(사진을 다시 읽지 않음).
 *   '아님' 짝은 읽기만 한다 — 아니라고 한 사람은 후보에서 뺀다. 얼굴 줄은 지우지 않고, 사용자가 정한 상태(me)는 건드리지 않는다.
 * - 숫자값은 일할 때만(요청 #5404, 설계 docs/design/photo-people-small.md, 규칙 PhotoPeopleSmall): 사람마다 30개·묶음마다 6개만 서버에 남기고 나머지 얼굴은 숫자값 없이 올린다.
 *   견줄 숫자값은 폰의 암호화 사본에서 쓰고, 화면에서 바꾼 것이 있을 때만 서버에서 다시 받는다. 오래된 임시 줄은 서버 함수(app_photo_people_trim)가 상한 안으로 지운다.
 */
object PhotoPeopleRules {
    const val FEATURE = "photo_people"

    /** 숫자값을 만든 모델 판(서버 model_ver 칸). 모델이나 정렬 방식이 바뀌면 올린다 — 옛 판 얼굴과는 비교하지 않는다. */
    const val MODEL_VER = "sface:1"

    /** 진행 위치의 훑기 판(PhotoWordsRules.Progress.table). MODEL_VER를 올릴 때 같이 올리면 처음부터 다시 훑는다. 2 = 작은 얼굴까지(큰 그림으로 찾기, 요청 #5404). */
    const val SCAN = 2

    // ── 한 번 몫·되풀이 상한(설계 3-3절). 2026-12-27 사용자 결정 "배터리, 데이터 아낄 필요 없어": 남은 사진이 있으면 쉬지 않고 이어 한다 ──

    /** 한 번 돌 때 볼 사진 수·시간, 서버에 한 번 올리기 전에 볼 사진 수. 안드로이드가 뒤 작업 하나를 10분에 끊으므로 시간은 그 안쪽으로 두고, 사진 수는 시간이 먼저 닿게 넉넉히. */
    const val PER_RUN = 3000
    const val RUN_MS = 8L * 60 * 1000
    const val CHUNK = 25

    /** 주기(안전망)·이어 하기 간격·다시 시도 첫 간격(분). */
    const val PERIOD_HOURS = 12L
    const val MORE_DELAY_MIN = 0L
    const val BACKOFF_MIN = 10L
    const val WAIT_MIN = 15L

    /** 잠깐 실패(서버·인터넷·모델)를 저절로 다시 해 보는 횟수. 넘으면 다음 주기를 기다린다. */
    const val AUTO_RETRIES = 3

    /** 하루(폰 날짜)에 도는 횟수와 오가는 데이터 상한. 아끼려는 것이 아니라 고장으로 끝없이 되풀이할 때 서버 사용량을 지키는 안전선이다(종일 이어 돌아도 닿지 않는 횟수).
     * 데이터는 2026-12-29 200MB → 20MB(원드라이브 목록·주소 몫 PhotoPeopleDriveRules.DAY_BYTES 포함): 서버에서 나가는 양을 지키려는 것(이슈 #4954)이고, 폰 데이터를 아끼려는 것이 아니다. */
    const val RUNS_PER_DAY = 200
    const val DAY_BYTES = 20L * 1024 * 1024

    /** 서버 허용이 없을 때·서버가 거절했을 때 쉬는 시간. 쉬는 동안은 서버에 묻지도 않는다. 꺼짐은 짧게 — 서버에서 켠 뒤 앱을 열면 곧 시작하게(하루였을 때는 켜고도 하루를 기다렸다). */
    const val OFF_REST_MS = 60L * 60 * 1000
    const val DENIED_REST_MS = 7L * 24 * 60 * 60 * 1000

    /** 이름 없는 묶음에 넣는 거리 기준(평균 연결) [추정 — 실기기 숫자로 고친다]. */
    const val T_GROUP = 0.50f

    const val SOURCE = "phone"
    private const val REST = WidgetRules.SUPABASE + "/rest/v1/"
    private const val UUID_RE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
    private val UUID = Regex("^$UUID_RE$")
    private val ITEM_KEY = Regex("^ms:\\d{1,18}$")
    private val DAY = Regex("^\\d{4}-\\d{2}-\\d{2}$")
    private val HEX = Regex("^\\\\x([0-9a-f]{2}){64,2048}$")

    // ── 상자·좋은 정도 ──

    /**
     * 얼굴 상자 → {왼쪽, 위, 오른쪽, 아래} 0~1000. 그림은 눈에 바로 선 방향(작은 그림은 사진 정보의 회전이 이미 적용돼 온다).
     * 그림 밖으로 나간 상자는 그림 안으로 자른다. 넓이가 없으면 null.
     */
    fun box(left: Float, top: Float, width: Float, height: Float, imageWidth: Int, imageHeight: Int): IntArray? {
        if (imageWidth <= 0 || imageHeight <= 0) return null
        fun norm(v: Float, side: Int): Int = Math.round(v / side * 1000f).coerceIn(0, 1000)
        val l = norm(left, imageWidth)
        val t = norm(top, imageHeight)
        val r = norm(left + width, imageWidth)
        val b = norm(top + height, imageHeight)
        return if (r <= l || b <= t) null else intArrayOf(l, t, r, b)
    }

    /**
     * 대표 얼굴로 얼마나 좋은지 0~1: 크기(사진 폭의 40%면 만점)·정면(고개 돌림·기울기)·밝기(너무 어둡거나 밝지 않음).
     * luma = 자른 얼굴의 평균 밝기 0~1(모르면 0.5).
     */
    fun quality(f: PhotoFaceRules.Found, imageWidth: Int, luma: Float = 0.5f): Float {
        if (imageWidth <= 0) return 0f
        val size = (f.width / imageWidth / 0.4f).coerceIn(0f, 1f)
        val turned = ((abs(f.yaw) / PhotoFaceRules.MAX_YAW + abs(f.roll) / PhotoFaceRules.MAX_ROLL) / 2f).coerceIn(0f, 1f)
        val bright = (1f - abs(luma.coerceIn(0f, 1f) - 0.5f) * 2f).coerceIn(0f, 1f)
        val q = 0.4f * size + 0.4f * (1f - turned) + 0.2f * bright
        return if (q.isNaN()) 0f else q.coerceIn(0f, 1f)
    }

    /** 112×112 ARGB 화소의 평균 밝기 0~1. */
    fun luma(px: IntArray): Float {
        if (px.isEmpty()) return 0.5f
        var s = 0.0
        for (c in px) s += (0.299 * ((c shr 16) and 0xff) + 0.587 * ((c shr 8) and 0xff) + 0.114 * (c and 0xff)) / 255.0
        return (s / px.size).toFloat()
    }

    // ── 숫자값 글 모양(서버 bytea 칸: '\x' + 16진수, float32 작은 끝) ──

    fun hex(v: FloatArray): String {
        val buf = ByteBuffer.allocate(v.size * 4).order(ByteOrder.LITTLE_ENDIAN)
        for (x in v) buf.putFloat(x)
        val sb = StringBuilder(2 + v.size * 8).append("\\x")
        for (b in buf.array()) {
            val i = b.toInt() and 0xff
            sb.append(DIGITS[i ushr 4]).append(DIGITS[i and 15])
        }
        return sb.toString()
    }

    /** 서버가 준 '\x…' → 숫자값(두 모양 모두). 모양이 틀리거나 길이가 맞지 않거나 숫자가 아닌 값이 있으면 null. */
    fun unhex(s: String?): FloatArray? {
        if (s == null || !HEX.matches(s)) return null
        return vectorOf(ByteArray((s.length - 2) / 2) { ((Character.digit(s[2 + it * 2], 16) shl 4) or Character.digit(s[3 + it * 2], 16)).toByte() })
    }

    /** 서버 칸의 바이트 → 숫자값. 128바이트 = 작은 모양(PhotoPeopleSmall), 그 밖 = 옛 모양(float32). 서버에 두 모양이 섞여 있어도 함께 견준다. */
    fun vectorOf(b: ByteArray): FloatArray? {
        if (b.size == PhotoPeopleSmall.DIM) return PhotoPeopleSmall.big(b)
        if (b.size < 64 || b.size % 4 != 0) return null
        val buf = ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN)
        val out = FloatArray(b.size / 4) { buf.getFloat() }
        return if (out.any { it.isNaN() || it.isInfinite() }) null else out
    }

    /** 서버로 올리는 모양: 작은 모양 128바이트. */
    fun smallHex(v: FloatArray): String {
        val sb = StringBuilder(2 + v.size * 2).append("\\x")
        for (b in PhotoPeopleSmall.small(v)) {
            val i = b.toInt() and 0xff
            sb.append(DIGITS[i ushr 4]).append(DIGITS[i and 15])
        }
        return sb.toString()
    }

    private const val DIGITS = "0123456789abcdef"

    // ── 새 얼굴 자리 정하기 ──

    /** 이번에 찾은 얼굴 하나. id = 사진첩 번호(원드라이브 사진이면 0), faceNo = 한 사진 안 순번(큰 얼굴부터 0), drive = 원드라이브 사진 번호(폰 사진이면 null). */
    class Fresh(val id: Long, val faceNo: Int, val box: IntArray, val quality: Float, val vec: FloatArray, val day: String?, val drive: String? = null) {
        val source: String get() = if (drive == null) SOURCE else PhotoPeopleDriveRules.SOURCE
        val key: String get() = drive ?: "ms:$id"
    }

    /**
     * 비교할 서버 얼굴(메모리에만): 사람 번호 → 그 사람 얼굴 숫자값들, 묶음 번호 → 그 묶음 얼굴 숫자값들.
     * '아님' 짝은 여기 두지 않는다 — 새로 찾은 얼굴에는 아직 '아님'이 없고, 자리 없는 얼굴은 얼굴마다 따로 받는다(Loose.nots).
     * 숨긴 묶음(안 모으기)은 넣지 않는다 → 새 얼굴이 숨긴 묶음에 들어가지 않는다.
     */
    class Known(
        val people: MutableMap<String, MutableList<FloatArray>> = LinkedHashMap(),
        val clusters: MutableMap<String, MutableList<FloatArray>> = LinkedHashMap(),
    ) {
        /** 기준이 '내가 맞다고 한 얼굴'인 사람들: 폰이 넣는 얼굴은 기준이 되지 않으니 숫자값 없이 올린다. */
        val mine: MutableSet<String> = HashSet()
        /** 사람 → 해 → 서버에 숫자값이 있는 얼굴 수(이번에 올린 것 포함). */
        val years: MutableMap<String, MutableMap<Int, Int>> = HashMap()
        /** 이번 실행에 숫자값과 함께 올린 얼굴. 이번 실행의 견주기에는 쓰지 않고(기준을 흐리지 않게) 다음 실행부터 쓴다. */
        val added: MutableMap<String, MutableList<FloatArray>> = HashMap()
        /** 숫자값을 다시 만들어 달라고 서버가 알려 준 얼굴들. */
        var need: List<PhotoPeopleSmall.Need> = emptyList()
        /** 다시 만들지 못한 얼굴(사진이 폰에 없거나 얼굴을 다시 못 찾음): 통째로 새로 받을 때까지 다시 해 보지 않는다. */
        val gaveUp: MutableSet<String> = HashSet()
        /** 서버 표시(화면에서 바꾼 것이 있으면 달라진다)와, 이번 실행에 확인했는지, 통째로 받은 때. */
        var sig: String = ""
        var fresh: Boolean = false
        var fullAt: Long = 0L

        fun countYear(person: String, year: Int) { years.getOrPut(person) { HashMap() }.merge(year, 1, Int::plus) }

        /** 서버와 어긋났을 수 있음: 다음에 쓸 때 사람 쪽과 살아 있는 묶음 번호를 다시 받는다. */
        fun distrust() { sig = ""; fresh = false }

        /** 이 사람에 자동으로 붙는 얼굴의 숫자값을 서버에 남길까(서버의 정리와 같은 상한 — 넘는 것은 처음부터 올리지 않는다). 남기면 센다. */
        fun keepFor(person: String, v: FloatArray, day: String?): Boolean {
            if (person in mine) return false
            val year = day?.take(4)?.toIntOrNull() ?: 0
            val n = (people[person]?.size ?: 0) + (added[person]?.size ?: 0)
            if (n >= PhotoPeopleSmall.PERSON_KEEP && (years[person]?.get(year) ?: 0) >= PhotoPeopleSmall.YEAR_KEEP) return false
            added.getOrPut(person) { ArrayList() } += v
            countYear(person, year)
            return true
        }

        /** 묶음에 얼굴을 더한다. 숫자값을 남기는 것은 묶음마다 GROUP_KEEP개까지. */
        fun join(cluster: String, v: FloatArray): Boolean {
            val list = clusters.getOrPut(cluster) { ArrayList() }
            return (list.size < PhotoPeopleSmall.GROUP_KEEP).also { if (it) list += v }
        }
    }

    /** 얼굴 하나의 자리. state: auto(person) · pending(cand) · cluster(cluster). 폰은 me·ignored를 쓰지 않는다. keep = 숫자값도 서버에 올린다. */
    class Placed(val face: Fresh, val state: String, val person: String?, val cluster: String?, val cand: String?, val keep: Boolean = true)

    class Plan(val newClusters: List<String>, val rows: List<Placed>)

    /**
     * 새 얼굴들의 자리(설계 3-2절 8, 칸 약속 1-2절):
     * 1. 아는 사람과 아주 가깝고 둘째 사람과 차이가 충분 → auto + 그 사람.  2. 헷갈림 → pending + 후보 사람.
     * 3. 모르는 사람 → 이미 있는(숨기지 않은) 묶음과 가까우면 그 묶음, 아니면 이번 얼굴끼리 묶어 새 묶음(혼자여도 하나).
     * 사람과의 거리는 그 사람 얼굴 가운데 가장 가까운 것, 묶음과의 거리는 그 묶음 얼굴과의 평균이다. 길이가 다른 숫자값(다른 모델)은 비교하지 않는다.
     * 새 묶음에 든 얼굴은 known에 더해, 같은 실행의 다음 몫이 그 묶음에 이어 붙게 한다(사람 쪽은 더하지 않는다 — 자동으로 붙은 얼굴이 기준을 흐리지 않게).
     */
    fun place(faces: List<Fresh>, known: Known, newId: () -> String): Plan {
        val rows = ArrayList<Placed>(faces.size)
        val loose = ArrayList<Fresh>()
        for (f in faces) {
            val spot = spot(f.vec, known, emptySet())
            if (spot == null) { loose += f; continue }
            val keep = if (spot.person != null) known.keepFor(spot.person, f.vec, f.day) else spot.keep
            rows += Placed(f, spot.state, spot.person, spot.cluster, spot.cand, keep)
        }
        val created = ArrayList<String>()
        if (loose.isNotEmpty()) {
            val labels = PhotoFaceRules.cluster(loose.map { it.vec }, T_GROUP)
            val ids = HashMap<Int, String>()
            for ((i, f) in loose.withIndex()) {
                val id = ids.getOrPut(labels[i]) { newId().lowercase(Locale.ROOT).also { require(UUID.matches(it)); created += it } }
                rows += Placed(f, "cluster", null, id, null, known.join(id, f.vec))
            }
        }
        return Plan(created, rows)
    }

    private class Spot(val state: String, val person: String?, val cluster: String?, val cand: String?, val keep: Boolean = true)

    /**
     * 얼굴 하나의 자리: 아는 사람(auto) · 묻기(pending + 후보) · 이미 있는 묶음(cluster). 어디에도 가깝지 않으면 null(부른 쪽이 새 묶음으로 모은다).
     * nots = 이 얼굴이 아니라고 한 사람들 — 자동 추가와 묻기 둘 다에서 뺀다(칸 약속 '폰이 지킬 것' 1). null = 모름 → 사람과는 견주지 않는다.
     * 이미 있는 묶음에 넣으면 known에도 더한다(같은 실행의 다음 얼굴이 이어 붙게 — 묶음마다 GROUP_KEEP개까지).
     */
    private fun spot(v: FloatArray, known: Known, nots: Set<String>?): Spot? {
        if (nots != null) {
            val near = known.people.mapNotNull { (id, reps) ->
                if (id in nots) null else reps.filter { it.size == v.size }.minOfOrNull { PhotoFaceRules.dist(v, it) }?.let { id to it }
            }.sortedBy { it.second }
            val best = near.getOrNull(0)
            if (best != null) {
                when (PhotoFaceRules.judge(best.second, near.getOrNull(1)?.second)) {
                    PhotoFaceRules.Judge.SAME -> return Spot("auto", best.first, null, null)
                    PhotoFaceRules.Judge.MAYBE -> return Spot("pending", null, null, best.first)
                    PhotoFaceRules.Judge.NONE -> Unit
                }
            }
        }
        val c = nearestCluster(v, known) ?: return null
        return Spot("cluster", null, c, null, known.join(c, v))
    }

    private fun nearestCluster(v: FloatArray, known: Known): String? {
        var best: String? = null
        var bestD = Float.MAX_VALUE
        for ((id, list) in known.clusters) {
            val same = list.filter { it.size == v.size }
            if (same.isEmpty()) continue
            var s = 0f
            for (o in same) s += PhotoFaceRules.dist(v, o)
            val d = s / same.size
            if (d < bestD) { bestD = d; best = id }
        }
        return if (bestD <= T_GROUP) best else null
    }

    // ── 서버 주소(위젯 세션이 이 모양만 보낸다 — WidgetRules.allowed·allowedParts가 부름) ──

    /** 얼굴 줄 넣기: 같은 사진·순번·모델 판이 이미 있으면 건드리지 않는다(사람이 고친 상태를 덮지 않는다). */
    const val FACES_URL = REST + "app_photo_faces?on_conflict=workspace_id,source,item_key,face_no,model_ver"
    const val CLUSTERS_URL = REST + "app_photo_clusters"
    const val PREFER_IGNORE = "resolution=ignore-duplicates,return=minimal"
    const val PREFER_MINIMAL = "return=minimal"

    private const val FACES_Q = REST + "app_photo_faces?workspace_id=eq."
    private const val VER_Q = "&model_ver=eq.$MODEL_VER"

    /** 이 사진들에 이미 있는 얼굴 줄의 순번과 상자(같은 얼굴을 두 줄로 만들지 않으려고). 숫자값·사람 번호는 받지 않는다. */
    fun seenUrl(workspaceId: String, ids: List<Long>): String {
        require(UUID.matches(workspaceId) && ids.size in 1..CHUNK && ids.all { it >= 0 })
        return FACES_Q + workspaceId + "&source=eq.$SOURCE" + VER_Q + "&select=item_key,face_no,box&item_key=in.(" + ids.joinToString(",") { "ms:$it" } + ")"
    }

    /** 이 원드라이브 사진들 가운데 이미 얼굴 줄이 있는 것. 번호에 '!'·'.'가 있어 따옴표로 싼다. */
    fun seenDriveUrl(workspaceId: String, ids: List<String>): String {
        require(UUID.matches(workspaceId) && ids.size in 1..PhotoPeopleDriveRules.URLS && ids.all(PhotoPeopleDriveRules::isId))
        return FACES_Q + workspaceId + SEEN_DRIVE + ids.joinToString(",") { "%22$it%22" } + ")"
    }

    private const val SEEN_DRIVE = "&source=eq.${PhotoPeopleDriveRules.SOURCE}$VER_Q&select=item_key&item_key=in.("
    private const val DRIVE_ID = "%22[A-Za-z0-9!_.-]{1,200}%22"

    private val SEEN_URL = Regex("^" + Regex.escape(FACES_Q) + UUID_RE + Regex.escape("&source=eq.$SOURCE$VER_Q&select=item_key,face_no,box&item_key=in.(") + "ms:\\d{1,18}(,ms:\\d{1,18}){0,${CHUNK - 1}}\\)$")

    private val SEEN_DRIVE_URL = Regex("^" + Regex.escape(FACES_Q) + UUID_RE + Regex.escape(SEEN_DRIVE) + DRIVE_ID + "(," + DRIVE_ID + "){0,${PhotoPeopleDriveRules.URLS - 1}}\\)$")

    /** 숫자값이 비어 다시 만들 원드라이브 얼굴을 묻는 두 주소(폰 사진 것은 서버 함수가 need로 알려 준다): 자리 없는 얼굴, 내가 정한 얼굴(기준이 충분한 사람 full은 뺀다). */
    fun looseDriveUrl(workspaceId: String): String {
        require(UUID.matches(workspaceId))
        return FACES_Q + workspaceId + EMPTY_DRIVE + LOOSE_Q + "&select=id,item_key,box,taken_day,person_id&order=created_at.asc&limit=${PhotoPeopleDriveRules.URLS}"
    }

    fun mineDriveUrl(workspaceId: String, full: List<String>): String {
        require(UUID.matches(workspaceId) && full.size <= PhotoPeopleDriveRules.FULL_MAX && full.all { UUID.matches(it) })
        return FACES_Q + workspaceId + EMPTY_DRIVE + "&state=eq.me" + (if (full.isEmpty()) "" else "&person_id=not.in.(" + full.joinToString(",") + ")") + MINE_TAIL
    }

    private const val EMPTY_DRIVE = "&source=eq.${PhotoPeopleDriveRules.SOURCE}$VER_Q&embedding=is.null"
    private const val MINE_TAIL = "&select=id,item_key,box,taken_day,person_id&order=quality.desc.nullslast,id&limit=100"
    private val MINE_DRIVE_URL = Regex(
        "^" + Regex.escape(FACES_Q) + UUID_RE + Regex.escape("$EMPTY_DRIVE&state=eq.me") + "(&person_id=not\\.in\\.\\($UUID_RE(,$UUID_RE){0,${PhotoPeopleDriveRules.FULL_MAX - 1}}\\))?" + Regex.escape(MINE_TAIL) + "$",
    )

    private fun isGetUrl(url: String): Boolean {
        if (SEEN_URL.matches(url) || SEEN_DRIVE_URL.matches(url) || MINE_DRIVE_URL.matches(url)) return true
        val ws = if (url.startsWith(FACES_Q)) url.substring(FACES_Q.length).take(36) else return false
        return UUID.matches(ws) && (url == looseUrl(ws) || url == looseDriveUrl(ws))
    }

    fun allowed(method: String, url: String): Boolean = when (method) {
        "GET" -> isGetUrl(url) || STALE_HIDDEN_URL.matches(url) || NOTS_URL.matches(url)
        "POST" -> url == FACES_URL || url == CLUSTERS_URL || url == PhotoPeopleSmall.KNOWN_URL || url == PhotoPeopleSmall.TRIM_URL || url == PhotoPeopleDriveRules.URL
        "PATCH" -> IGNORE_URL.matches(url) || SEAT_URL.matches(url) || FILL_URL.matches(url)
        "DELETE" -> DROP_URL.matches(url)
        else -> false
    }

    /** 본문 모양 검사. 이 기능의 주소가 아니면 null(다른 검사에 맡김). */
    fun allowedBody(method: String, url: String, body: String?): Boolean? = when {
        url == FACES_URL -> method == "POST" && allowedFacesBody(body)
        url == CLUSTERS_URL -> method == "POST" && allowedClustersBody(body)
        // 원드라이브 사진 목록·작은 그림 주소 읽기(PhotoPeopleDriveRules의 세 모양만).
        url == PhotoPeopleDriveRules.URL -> method == "POST" && PhotoPeopleDriveRules.allowedBody(body)
        isGetUrl(url) || STALE_HIDDEN_URL.matches(url) || NOTS_URL.matches(url) -> method == "GET" && body == null
        IGNORE_URL.matches(url) -> method == "PATCH" && body == IGNORE_BODY
        SEAT_URL.matches(url) -> method == "PATCH" && allowedSeatBody(body)
        FILL_URL.matches(url) -> method == "PATCH" && allowedFillBody(body)
        DROP_URL.matches(url) -> method == "DELETE" && body == null
        else -> PhotoPeopleSmall.allowedBody(method, url, body)
    }

    // ── 서버로 보낼 줄 ──

    fun clustersBody(workspaceId: String, ids: List<String>): String {
        require(UUID.matches(workspaceId) && ids.isNotEmpty() && ids.all { UUID.matches(it) })
        return ids.joinToString(",", "[", "]") { "{\"id\":\"$it\",\"workspace_id\":\"$workspaceId\"}" }
    }

    private fun q(s: String?): String = if (s == null) "null" else ShellRules.jsonString(s)

    /** 얼굴 줄 묶음(PostgREST 여러 줄 넣기는 모든 줄의 칸이 같아야 해서 빈 칸도 null로 넣는다). */
    fun facesBody(workspaceId: String, rows: List<Placed>): String {
        require(UUID.matches(workspaceId) && rows.isNotEmpty())
        return rows.joinToString(",", "[", "]") { r ->
            "{\"workspace_id\":\"$workspaceId\",\"source\":\"${r.face.source}\",\"item_key\":\"${r.face.key}\",\"face_no\":${r.face.faceNo}" +
                ",\"box\":[" + r.face.box.joinToString(",") + "],\"embedding\":" + q(if (r.keep) smallHex(r.face.vec) else null) +
                ",\"model_ver\":\"$MODEL_VER\",\"quality\":" + String.format(Locale.ROOT, "%.3f", r.face.quality.coerceIn(0f, 1f)) +
                ",\"state\":\"${r.state}\",\"person_id\":" + q(r.person) + ",\"cluster_id\":" + q(r.cluster) + ",\"cand_person_id\":" + q(r.cand) +
                ",\"taken_day\":" + q(r.face.day) + "}"
        }
    }

    private val CLUSTER_FIELDS = setOf("id", "workspace_id")
    private val FACE_FIELDS = setOf(
        "workspace_id", "source", "item_key", "face_no", "box", "embedding", "model_ver", "quality", "state",
        "person_id", "cluster_id", "cand_person_id", "taken_day",
    )

    /** 한 번에 보낼 수 있는 가장 많은 줄(사진 CHUNK장 × 사진당 얼굴 상한). */
    const val ROWS_MAX = CHUNK * PhotoFaceRules.MAX_FACES

    fun allowedClustersBody(body: String?): Boolean {
        val list = MiniJson.list(MiniJson.parse(body ?: return false)) ?: return false
        if (list.size !in 1..ROWS_MAX) return false
        var ws: String? = null
        for (item in list) {
            val o = MiniJson.obj(item) ?: return false
            if (o.keys != CLUSTER_FIELDS) return false
            val w = MiniJson.str(o["workspace_id"]) ?: return false
            if (!UUID.matches(w) || (ws != null && ws != w)) return false
            ws = w
            if (!UUID.matches(MiniJson.str(o["id"]) ?: return false)) return false
        }
        return true
    }

    /**
     * 얼굴 줄 본문 검사: 같은 작업공간의 폰·원드라이브 사진 얼굴만, 폰이 쓰는 세 상태(auto·pending·cluster)와 그에 맞는 연결 한 칸만.
     * 사용자가 정하는 상태(me)·안 모으기(ignored)·다른 출처·다른 칸은 보내지 않는다(고치기는 화면만 한다).
     */
    fun allowedFacesBody(body: String?): Boolean {
        val list = MiniJson.list(MiniJson.parse(body ?: return false)) ?: return false
        if (list.size !in 1..ROWS_MAX) return false
        var ws: String? = null
        for (item in list) {
            val o = MiniJson.obj(item) ?: return false
            if (o.keys != FACE_FIELDS) return false
            val w = MiniJson.str(o["workspace_id"]) ?: return false
            if (!UUID.matches(w) || (ws != null && ws != w)) return false
            ws = w
            if (o["model_ver"] != MODEL_VER) return false
            val key = MiniJson.str(o["item_key"]) ?: return false
            when (o["source"]) {
                SOURCE -> if (!ITEM_KEY.matches(key)) return false
                PhotoPeopleDriveRules.SOURCE -> if (!PhotoPeopleDriveRules.isId(key)) return false
                else -> return false
            }
            val no = MiniJson.num(o["face_no"]) ?: return false
            if (no != Math.floor(no) || no < 0 || no > PhotoPeopleSmall.NO_MAX) return false
            val box = MiniJson.list(o["box"]) ?: return false
            if (box.size != 4) return false
            val b = box.map { v -> (MiniJson.num(v) ?: return false).also { if (it != Math.floor(it) || it < 0 || it > 1000) return false } }
            if (b[2] <= b[0] || b[3] <= b[1]) return false
            if (o["embedding"] != null && unhex(MiniJson.str(o["embedding"])) == null) return false
            val quality = MiniJson.num(o["quality"]) ?: return false
            if (quality < 0.0 || quality > 1.0) return false
            val links = listOf("person_id", "cluster_id", "cand_person_id").map { k ->
                val v = o[k]
                if (v == null) null else (MiniJson.str(v)?.takeIf { UUID.matches(it) } ?: return false)
            }
            val person = links[0]
            val cluster = links[1]
            val cand = links[2]
            val ok = when (o["state"]) {
                "auto" -> person != null && cluster == null && cand == null
                "pending" -> cand != null && person == null && cluster == null
                "cluster" -> cluster != null && person == null && cand == null
                else -> false
            }
            if (!ok) return false
            val day = o["taken_day"]
            if (day != null && !DAY.matches(MiniJson.str(day) ?: "")) return false
        }
        return true
    }

    // ── 서버 답 ──

    /** 위젯 세션이 돌려주는 답 하나. status가 0보다 작으면 서버에 닿지 못한 까닭이다. */
    class Reply(val status: Int, val body: String?) {
        /** 오간 데이터 크기(하루 상한 셈). */
        var sent: Int = 0
    }

    const val SIGNED_OUT = -1
    const val NETWORK = -2
    const val NO_WORKSPACE = -3

    sealed class Sent {
        object Ok : Sent()
        object SignedOut : Sent()
        /** 서버가 이 계정의 쓰기를 받지 않음(403): 서버 허용이 꺼졌다. 되풀이하지 않고 멈춘다. */
        object Denied : Sent()
        /** 가리킨 사람·묶음이 방금 없어짐(409 + 23503): 목록을 다시 받아 한 번만 다시 자리를 정한다(칸 약속 1-2절 4). */
        object Stale : Sent()
        /** 서버가 이 줄들을 받지 않음(400·그 밖의 409·422): 다시 보내도 같다 → 이 몫은 건너뛴다. */
        object Rejected : Sent()
        data class Failed(val reason: String) : Sent()
    }

    fun sent(r: Reply): Sent = when {
        r.status in 200..299 -> Sent.Ok
        r.status == SIGNED_OUT || r.status == 401 -> Sent.SignedOut
        r.status == NETWORK -> Sent.Failed("network")
        r.status == NO_WORKSPACE -> Sent.Failed("workspace")
        r.status == 403 -> Sent.Denied
        r.status == 409 && MiniJson.str(MiniJson.obj(MiniJson.parse(r.body))?.get("code")) == "23503" -> Sent.Stale
        r.status == 400 || r.status == 409 || r.status == 422 -> Sent.Rejected
        else -> Sent.Failed("http_" + r.status)
    }

    /** app_my_features 답 → photo_people이 켜져 있나. 읽지 못했으면 null(모름 — 켜진 것으로 치지 않는다). */
    fun featureOn(r: Reply): Boolean? {
        if (r.status != 200) return null
        val list = MiniJson.list(MiniJson.parse(r.body)) ?: return null
        return list.any { it == FEATURE }
    }

    /** 사진 번호별로 이미 있는 얼굴들. 모양이 틀리면 null. */
    fun seenFaces(body: String?): Map<Long, List<PhotoPeopleSmall.Seen>>? {
        val list = MiniJson.list(MiniJson.parse(body)) ?: return null
        val out = HashMap<Long, MutableList<PhotoPeopleSmall.Seen>>()
        for (o in list) {
            val m = MiniJson.obj(o) ?: return null
            val id = photoId(MiniJson.str(m["item_key"]) ?: return null) ?: continue
            val no = MiniJson.num(m["face_no"])?.toInt() ?: return null
            val box = MiniJson.list(m["box"])?.map { MiniJson.num(it)?.toInt() ?: return null } ?: return null
            if (box.size != 4) return null
            out.getOrPut(id) { ArrayList() } += PhotoPeopleSmall.Seen(no, box.toIntArray())
        }
        return out
    }

    /** 이미 얼굴 줄이 있는 원드라이브 사진 번호. 모양이 틀리면 null. */
    fun seenDriveIds(body: String?): Set<String>? {
        val list = MiniJson.list(MiniJson.parse(body)) ?: return null
        return list.mapTo(HashSet()) { MiniJson.str(MiniJson.obj(it)?.get("item_key")) ?: return null }
    }

    /** 사진 열쇠 'ms:<번호>' → 번호. 아니면 null. */
    fun photoId(key: String?): Long? = if (key != null && ITEM_KEY.matches(key)) key.substring(3).toLong() else null

    fun isId(s: String): Boolean = UUID.matches(s)

    fun hiddenIds(body: String?): Set<String>? {
        val list = MiniJson.list(MiniJson.parse(body)) ?: return null
        return list.mapNotNull { MiniJson.str(MiniJson.obj(it)?.get("id"))?.lowercase(Locale.ROOT)?.takeIf { id -> UUID.matches(id) } }.toSet()
    }

    // ── 하루 상한 ──

    /** 그날 돈 횟수와 오간 데이터. 이 폰의 작업 상태일 뿐 사용자 데이터가 아니다. */
    data class Budget(val day: String = "", val runs: Int = 0, val bytes: Long = 0L) {
        fun on(today: String): Budget = if (day == today) this else Budget(today, 0, 0L)
        fun canRun(today: String): Boolean = on(today).let { it.runs < RUNS_PER_DAY && it.bytes < DAY_BYTES }
        fun started(today: String): Budget = on(today).let { it.copy(runs = it.runs + 1) }
        fun used(today: String, n: Long): Budget = on(today).let { it.copy(bytes = it.bytes + n.coerceAtLeast(0L)) }
        fun spent(today: String): Boolean = on(today).bytes >= DAY_BYTES
    }

    fun encodeBudget(b: Budget): String = b.day + "," + b.runs + "," + b.bytes

    fun decodeBudget(s: String?): Budget {
        val p = s?.split(",") ?: return Budget()
        if (p.size != 3 || !DAY.matches(p[0])) return Budget()
        val runs = p[1].toIntOrNull()?.takeIf { it >= 0 } ?: return Budget()
        val bytes = p[2].toLongOrNull()?.takeIf { it >= 0 } ?: return Budget()
        return Budget(p[0], runs, bytes)
    }

    /** 쉬는 중인지. until이 너무 먼 미래면(폰 시계가 바뀜) 쉬지 않는다. 앱 판이 바뀌었으면 옛 판이 적은 쉼은 버린다(restVer = 쉼을 적은 판, 옛 판은 적지 않아 0). */
    fun resting(untilMs: Long, nowMs: Long, restVer: Int, appVer: Int): Boolean = restVer == appVer && untilMs > nowMs && untilMs - nowMs <= DENIED_REST_MS

    // ── 끝 모양과 다음 일 ──

    enum class End {
        /** 서버 허용(photo_people)이 꺼져 있음: 아무것도 하지 않고 OFF_REST_MS 쉰다. */
        Off,
        /** 서버에 작은 저장 함수가 아직 없음(404 — DB 적용 전이거나 되돌림): 사진을 훑지 않고 OFF_REST_MS 쉰다. */
        NotReady,
        /** 서버가 쓰기를 거절(403): DENIED_REST_MS 쉰다. */
        Denied,
        /** 사진 접근·로그인 없음, 쉬는 중: 사용자가 앱에서 풀거나 시간이 지나야 한다. */
        Blocked,
        SignedOut,
        /** 오늘 몫(횟수·데이터)을 다 씀. */
        Capped,
        Finished,
        Leftover,
        /** 원드라이브가 바쁨·잠깐 못 받음: WAIT_MIN 뒤에 이어 한다. */
        Wait,
        ListFailed,
        SendFailed,
        ModelFailed,
        Crashed,
        Busy,
    }

    enum class Verdict { Success, Retry }
    data class Decision(val verdict: Verdict, val chain: Boolean, val delayMin: Long = MORE_DELAY_MIN)

    /**
     * 끝 모양 → 다음 일. 남았으면 조금 뒤 이어 하고, 잠깐 실패는 AUTO_RETRIES번까지만 다시 한다(attempts = 0부터, WorkManager runAttemptCount).
     * 꺼짐·거절·막힘·오늘 몫 끝은 다시 시도도 이어 하기도 없다.
     */
    fun decide(end: End, attempts: Int): Decision = when (end) {
        End.Off, End.NotReady, End.Denied, End.Blocked, End.SignedOut, End.Capped, End.Finished, End.Busy -> Decision(Verdict.Success, false)
        End.Leftover -> Decision(Verdict.Success, true)
        End.Wait -> Decision(Verdict.Success, true, WAIT_MIN)
        End.ListFailed, End.SendFailed, End.ModelFailed, End.Crashed ->
            Decision(if (attempts < AUTO_RETRIES - 1) Verdict.Retry else Verdict.Success, false)
    }

    /** 끝난 뒤 쉴 시간(ms). 0 = 쉬지 않음. */
    fun restAfter(end: End): Long = when (end) {
        End.Off, End.NotReady -> OFF_REST_MS
        End.Denied -> DENIED_REST_MS
        else -> 0L
    }

    fun endOf(sent: Sent): End = when (sent) {
        Sent.SignedOut -> End.SignedOut
        Sent.Denied -> End.Denied
        Sent.Failed("http_404") -> End.NotReady
        else -> End.SendFailed
    }

    // ── 한 몫(사진 CHUNK장) 올리기: 서버 요청 순서·다시 하기 규칙(안드로이드 없이 시험) ──

    /** 서버 요청 하나: 주소·본문은 작업공간 번호를 받아 만든다(prefer = Prefer 머리글, 읽기는 null). */
    class Ask(val method: String, val prefer: String?, val slow: Boolean = false, val build: (String) -> Pair<String, String?>)

    /**
     * 견줄 얼굴을 준비한다(holder[0] = 폰 사본에서 읽은 것, 없으면 null). 이번 실행에 이미 확인했으면 아무것도 묻지 않는다.
     * 서버에 표시만 물어 같으면 사본을 그대로 쓰고, 다르면 사람 쪽만, 사본이 없으면 통째로 받는다. 받지 못하면 그 까닭.
     * 내가 맞다고 한 얼굴이 있는 사람은 그것만, 없는 사람은 자동 얼굴을 기준으로 쓴다(서버가 골라 준다). 숨긴 묶음은 오지 않는다.
     */
    fun loadKnown(holder: Array<Known?>, call: (Ask) -> Reply, nowMs: Long = System.currentTimeMillis()): Pair<Known?, Sent> {
        val have = holder[0]
        if (have != null && have.fresh) return have to Sent.Ok
        val r = call(Ask("POST", null) { PhotoPeopleSmall.KNOWN_URL to PhotoPeopleSmall.knownBody(have?.sig ?: "", have == null) })
        sent(r).let { if (it != Sent.Ok) return null to it }
        val known = PhotoPeopleSmall.merge(have, r.body)
        holder[0] = known ?: return null to Sent.Failed("shape").also { holder[0] = null }
        if (have == null) known.fullAt = nowMs
        return known to Sent.Ok
    }

    /**
     * 얼굴 한 몫을 올린다: 자리 정하기 → 새 묶음 줄 → 얼굴 줄. 가리킨 사람·묶음이 방금 없어졌으면(Stale) 목록을 다시 받아 한 번만 더.
     * 서버가 줄을 받지 않으면(Rejected) 이 몫은 건너뛴다(Ok로 돌려줘 진행 위치가 나아간다 — 같은 줄로 끝없이 막히지 않게).
     * known은 실행마다 한 번만 확인해 메모리에 둔다(holder). 서버와 어긋났을 수 있으면(실패·거절) 다음에 쓸 때 다시 확인한다.
     */
    fun upload(faces: List<Fresh>, holder: Array<Known?>, newId: () -> String, call: (Ask) -> Reply): Sent {
        if (faces.isEmpty()) return Sent.Ok
        for (attempt in 0..1) {
            val known = loadKnown(holder, call).let { (k, s) -> k ?: return s }
            val plan = place(faces, known, newId)
            var result: Sent = Sent.Ok
            if (plan.newClusters.isNotEmpty()) {
                result = sent(call(Ask("POST", PREFER_MINIMAL) { CLUSTERS_URL to clustersBody(it, plan.newClusters) }))
            }
            if (result == Sent.Ok) {
                result = sent(call(Ask("POST", PREFER_IGNORE) { FACES_URL to facesBody(it, plan.rows) }))
            }
            when (result) {
                Sent.Stale -> known.distrust() // 다음 바퀴에서 목록을 다시 받는다
                Sent.Rejected -> { known.distrust(); return Sent.Ok }
                else -> { if (result != Sent.Ok) known.distrust(); return result }
            }
        }
        return Sent.Failed("stale")
    }

    // ── 묶기 뒷정리(칸 약속 docs/design/photo-people-screen.md 1-2절: 숨긴 지 10분 지난 묶음 정리 · 자리 없는 얼굴 다시 묶기) ──

    /** [안 모으기]를 되돌릴 수 있는 시간. 이만큼 지난 묶음만 정리한다. 숨긴 때는 화면 기기의 시계라, 폰 시계와 어긋날 몫을 더 기다린다. */
    const val HIDE_UNDO_MS = 10L * 60 * 1000
    const val CLOCK_SLACK_MS = 5L * 60 * 1000

    /** 한 번에 정리할 숨긴 묶음 수·다시 묶을 얼굴 수(남은 것은 다음 실행), '아님' 짝을 한 번에 받는 수. */
    const val TIDY_GROUPS = 20
    const val TIDY_FACES = 100
    const val NOTS_LIMIT = 1000

    private const val CLUSTERS_Q = REST + "app_photo_clusters?workspace_id=eq."
    private const val NOTS_Q = REST + "app_photo_face_nots?workspace_id=eq."

    /** 자리 없는 얼굴 = 세 칸이 모두 비고 '안 모음'이 아닌 줄(화면이 [아니에요]를 눌렀거나, 가리키던 사람·묶음이 지워짐). */
    private const val LOOSE_Q = "&person_id=is.null&cluster_id=is.null&cand_person_id=is.null&state=in.(pending,cluster)"
    private const val STALE_TAIL = "&select=id&order=hidden_at.asc&limit=$TIDY_GROUPS"
    private const val LOOSE_TAIL = "&embedding=not.is.null&select=id,embedding&order=created_at.asc&limit=$TIDY_FACES"
    private const val NOTS_HEAD = "&select=face_id,person_id&limit=$NOTS_LIMIT&face_id=in.("
    private const val STAMP_RE = "\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z"
    private val STAMP = Regex("^$STAMP_RE$")

    private fun idsRe(max: Int): String = "$UUID_RE(,$UUID_RE){0,${max - 1}}"

    private val STALE_HIDDEN_URL = Regex("^" + Regex.escape(CLUSTERS_Q) + UUID_RE + Regex.escape("&hidden_at=lt.") + STAMP_RE + Regex.escape(STALE_TAIL) + "$")
    private val NOTS_URL = Regex("^" + Regex.escape(NOTS_Q) + UUID_RE + Regex.escape(NOTS_HEAD) + idsRe(TIDY_FACES) + "\\)$")
    private val IGNORE_URL = Regex("^" + Regex.escape(FACES_Q) + UUID_RE + Regex.escape("&cluster_id=in.(") + idsRe(TIDY_GROUPS) + "\\)$")
    private val SEAT_URL = Regex("^" + Regex.escape(FACES_Q) + UUID_RE + Regex.escape("$LOOSE_Q&id=in.(") + idsRe(TIDY_FACES) + "\\)$")
    private val DROP_URL = Regex("^" + Regex.escape(CLUSTERS_Q) + UUID_RE + Regex.escape("&hidden_at=not.is.null&id=in.(") + idsRe(TIDY_GROUPS) + "\\)$")

    private fun ids(list: List<String>, max: Int): String {
        require(list.size in 1..max && list.all { UUID.matches(it) })
        return list.joinToString(",")
    }

    /** 이 시각보다 먼저 숨긴 묶음만 정리한다(UTC, 초까지). */
    fun hiddenBefore(nowMs: Long): String = Instant.ofEpochMilli(nowMs - HIDE_UNDO_MS - CLOCK_SLACK_MS).truncatedTo(ChronoUnit.SECONDS).toString()

    /** 정리할 묶음: before보다 먼저 숨긴 것, 오래된 것부터. */
    fun staleHiddenUrl(workspaceId: String, before: String): String {
        require(UUID.matches(workspaceId) && STAMP.matches(before))
        return CLUSTERS_Q + workspaceId + "&hidden_at=lt." + before + STALE_TAIL
    }

    /** 숨긴 묶음의 얼굴을 '안 모음'으로 바꾸며 숫자값을 비운다(얼굴 줄은 남는다 — 같은 사진을 다시 계산해 올리지 않게). */
    fun ignoreUrl(workspaceId: String, clusters: List<String>): String {
        require(UUID.matches(workspaceId))
        return FACES_Q + workspaceId + "&cluster_id=in.(" + ids(clusters, TIDY_GROUPS) + ")"
    }

    const val IGNORE_BODY = "{\"state\":\"ignored\",\"cluster_id\":null,\"embedding\":null}"

    /** 얼굴을 비운 숨긴 묶음 줄 지우기. 그사이 다시 보이게 한(숨긴 때가 빈) 묶음은 지우지 않는다. */
    fun dropUrl(workspaceId: String, clusters: List<String>): String {
        require(UUID.matches(workspaceId))
        return CLUSTERS_Q + workspaceId + "&hidden_at=not.is.null&id=in.(" + ids(clusters, TIDY_GROUPS) + ")"
    }

    /** 자리 없는 얼굴(이 모델 판, 숫자값이 남은 것)의 줄 번호와 숫자값. 상자·사진 열쇠는 받지 않는다. */
    fun looseUrl(workspaceId: String): String {
        require(UUID.matches(workspaceId))
        return FACES_Q + workspaceId + VER_Q + LOOSE_Q + LOOSE_TAIL
    }

    /** 이 얼굴들의 '아님' 짝(얼굴 번호·사람 번호). 읽기만 한다. */
    fun notsUrl(workspaceId: String, faces: List<String>): String {
        require(UUID.matches(workspaceId))
        return NOTS_Q + workspaceId + NOTS_HEAD + ids(faces, TIDY_FACES) + ")"
    }

    /** 자리 없는 얼굴에 자리 주기. 그사이 화면이 자리를 준 얼굴은 건드리지 않는다(세 칸이 아직 비어 있는 줄만 바뀐다). */
    fun seatUrl(workspaceId: String, faces: List<String>): String {
        require(UUID.matches(workspaceId))
        return FACES_Q + workspaceId + LOOSE_Q + "&id=in.(" + ids(faces, TIDY_FACES) + ")"
    }

    fun seatBody(state: String, person: String?, cluster: String?, cand: String?, vec: FloatArray? = null): String =
        "{\"state\":\"$state\",\"person_id\":" + q(person) + ",\"cluster_id\":" + q(cluster) + ",\"cand_person_id\":" + q(cand) +
            (if (vec == null) "" else ",\"embedding\":" + q(smallHex(vec))) + "}"

    /** 비어 있는 숫자값만 채운다(사람이 정해진 얼굴 하나). 상태·사람은 건드리지 않는다. */
    fun fillUrl(workspaceId: String, face: String): String {
        require(UUID.matches(workspaceId) && UUID.matches(face))
        return FACES_Q + workspaceId + FILL_TAIL + face
    }

    private const val FILL_TAIL = "&embedding=is.null&state=in.(auto,me)&id=eq."
    private val FILL_URL = Regex("^" + Regex.escape(FACES_Q) + UUID_RE + Regex.escape(FILL_TAIL) + UUID_RE + "$")

    fun fillBody(vec: FloatArray): String = "{\"embedding\":" + q(smallHex(vec)) + "}"

    private fun allowedFillBody(body: String?): Boolean {
        val o = MiniJson.obj(MiniJson.parse(body ?: return false)) ?: return false
        return o.keys == setOf("embedding") && unhex(MiniJson.str(o["embedding"])) != null
    }

    private val SEAT_FIELDS = setOf("state", "person_id", "cluster_id", "cand_person_id")

    /** 자리 주기 본문 검사: 폰이 쓰는 세 상태와 그에 맞는 연결 한 칸만(다시 만든 숫자값은 함께 갈 수 있다 — 비우기는 안 됨). me·ignored·자리 없는 모양·다른 칸은 보내지 않는다. */
    fun allowedSeatBody(body: String?): Boolean {
        val o = MiniJson.obj(MiniJson.parse(body ?: return false)) ?: return false
        if (o.keys - "embedding" != SEAT_FIELDS || ("embedding" in o.keys && unhex(MiniJson.str(o["embedding"])) == null)) return false
        val links = listOf("person_id", "cluster_id", "cand_person_id").map { k ->
            val v = o[k]
            if (v == null) null else (MiniJson.str(v)?.takeIf { UUID.matches(it) } ?: return false)
        }
        return when (o["state"]) {
            "auto" -> links[0] != null && links[1] == null && links[2] == null
            "pending" -> links[2] != null && links[0] == null && links[1] == null
            "cluster" -> links[1] != null && links[0] == null && links[2] == null
            else -> false
        }
    }

    /** 자리 없는 얼굴 하나(서버 줄 번호·숫자값). nots = 아니라고 한 사람들, null = 모름(사람과 견주지 않고 묶음에만 넣는다). */
    class Loose(val id: String, val vec: FloatArray, val nots: Set<String>?)

    /** 같은 자리로 가는 얼굴들(요청 하나). fresh = 이번에 새로 만드는 묶음으로 간다. */
    class Seat(val state: String, val person: String?, val cluster: String?, val cand: String?, val faces: List<String>, val fresh: Boolean)

    class Reseat(val newClusters: List<String>, val seats: List<Seat>)

    /** 자리 없는 얼굴 답 → 줄 번호와 숫자값. 모양이 틀리면 null, 깨진 줄은 그 줄만 건너뛴다. */
    fun looseFaces(body: String?): List<Pair<String, FloatArray>>? {
        val list = MiniJson.list(MiniJson.parse(body)) ?: return null
        val out = ArrayList<Pair<String, FloatArray>>()
        val seen = HashSet<String>()
        for (o in list) {
            val m = MiniJson.obj(o) ?: return null
            val id = MiniJson.str(m["id"])?.lowercase(Locale.ROOT)?.takeIf { UUID.matches(it) } ?: continue
            val v = unhex(MiniJson.str(m["embedding"])) ?: continue
            if (seen.add(id) && out.size < TIDY_FACES) out += id to v
        }
        return out
    }

    /** '아님' 짝 답 → 얼굴 번호별 사람 번호들. 모양이 틀리면 null. 상한만큼 꽉 찼으면(잘렸을 수 있음) full. */
    class Nots(val byFace: Map<String, Set<String>>, val full: Boolean)

    fun nots(body: String?): Nots? {
        val list = MiniJson.list(MiniJson.parse(body)) ?: return null
        val out = HashMap<String, MutableSet<String>>()
        for (o in list) {
            val m = MiniJson.obj(o) ?: return null
            val face = MiniJson.str(m["face_id"])?.lowercase(Locale.ROOT)?.takeIf { UUID.matches(it) } ?: return null
            val person = MiniJson.str(m["person_id"])?.lowercase(Locale.ROOT)?.takeIf { UUID.matches(it) } ?: return null
            out.getOrPut(face) { HashSet() } += person
        }
        return Nots(out, list.size >= NOTS_LIMIT)
    }

    /**
     * 자리 없는 얼굴들의 새 자리(새 얼굴과 같은 규칙 spot, 다만 얼굴마다 아니라고 한 사람은 뺀다).
     * 어디에도 가깝지 않은 얼굴은 이번 얼굴끼리 묶어 새 묶음에 넣는다(혼자여도 하나) — 그래야 다음 실행이 같은 얼굴을 또 받지 않는다.
     * 같은 자리로 가는 얼굴은 요청 하나로 모은다. 사람·이미 있는 묶음으로 가는 것이 앞, 새 묶음으로 가는 것이 뒤다.
     */
    fun reseat(faces: List<Loose>, known: Known, newId: () -> String): Reseat {
        val groups = LinkedHashMap<String, MutableList<String>>()
        val spots = HashMap<String, Spot>()
        val rest = ArrayList<Loose>()
        for (f in faces) {
            val s = spot(f.vec, known, f.nots)
            if (s == null) { rest += f; continue }
            val key = s.state + ":" + (s.person ?: s.cluster ?: s.cand)
            spots[key] = s
            groups.getOrPut(key) { ArrayList() } += f.id
        }
        val seats = ArrayList<Seat>()
        for ((key, list) in groups) spots.getValue(key).let { seats += Seat(it.state, it.person, it.cluster, it.cand, list, false) }
        val created = ArrayList<String>()
        // 길이가 다른 숫자값(다른 모델)끼리는 묶지 않는다.
        for (same in rest.groupBy { it.vec.size }.values) {
            val labels = PhotoFaceRules.cluster(same.map { it.vec }, T_GROUP)
            val byLabel = LinkedHashMap<Int, MutableList<Loose>>()
            for ((i, f) in same.withIndex()) byLabel.getOrPut(labels[i]) { ArrayList() } += f
            for (members in byLabel.values) {
                val id = newId().lowercase(Locale.ROOT).also { require(UUID.matches(it)) }
                created += id
                seats += Seat("cluster", null, id, null, members.map { it.id }, true)
                for (m in members) known.join(id, m.vec)
            }
        }
        return Reseat(created, seats)
    }

    /**
     * 묶기 뒷정리 한 번(사진을 읽지 않는다 — 서버 줄만 고친다). 실행마다 사진 훑기 앞에 부른다.
     * 1. 숨긴 지 HIDE_UNDO_MS(+시계 여유) 지난 묶음: 얼굴을 '안 모음'으로 바꾸며 숫자값을 비우고 → 묶음 줄을 지운다.
     *    얼굴 고치기가 되지 않으면 묶음 줄을 지우지 않는다(지우면 얼굴이 자리 없는 얼굴이 되어 숨긴 묶음이 다시 나온다).
     * 2. 자리 없는 얼굴: '아님' 짝을 받아 다시 견주고 자리를 준다. 가리킨 사람·묶음이 방금 없어졌으면(Stale) 목록을 다시 받아 남은 얼굴만 한 번 더.
     * 서버가 줄을 받지 않으면(Rejected) 이번 정리는 건너뛴다(Ok — 사진 훑기를 막지 않는다. 다음 실행이 다시 해 본다).
     * 잠깐 실패(Failed)는 그대로 돌려준다 — 부른 쪽(작업)은 적어만 두고 사진 훑기를 이어 간다. 로그인 풀림·서버 거절(403)만 실행을 멈춘다.
     */
    fun tidy(nowMs: Long, holder: Array<Known?>, newId: () -> String, call: (Ask) -> Reply): Sent =
        // 읽기까지 포함해 서버가 요청을 받지 않으면(400 등 — 서버 표가 아직 옛 모양) 정리만 건너뛴다.
        tidyOnce(nowMs, holder, newId, call).let { if (it == Sent.Rejected) Sent.Ok else it }

    private fun tidyOnce(nowMs: Long, holder: Array<Known?>, newId: () -> String, call: (Ask) -> Reply): Sent {
        val h = call(Ask("GET", null) { staleHiddenUrl(it, hiddenBefore(nowMs)) to null })
        sent(h).let { if (it != Sent.Ok) return it }
        val stale = (hiddenIds(h.body) ?: return Sent.Failed("shape")).take(TIDY_GROUPS)
        if (stale.isNotEmpty()) {
            when (val cleared = sent(call(Ask("PATCH", PREFER_MINIMAL) { ignoreUrl(it, stale) to IGNORE_BODY }))) {
                Sent.Ok -> sent(call(Ask("DELETE", PREFER_MINIMAL) { dropUrl(it, stale) to null })).let { if (it != Sent.Ok && it != Sent.Rejected && it != Sent.Stale) return it }
                Sent.Rejected, Sent.Stale -> Unit
                else -> return cleared
            }
        }
        val l = call(Ask("GET", null) { looseUrl(it) to null })
        sent(l).let { if (it != Sent.Ok) return it }
        val found = looseFaces(l.body) ?: return Sent.Failed("shape")
        if (found.isEmpty()) return Sent.Ok
        val n = call(Ask("GET", null) { notsUrl(it, found.map { f -> f.first }) to null })
        sent(n).let { if (it != Sent.Ok) return it }
        val nots = nots(n.body) ?: return Sent.Failed("shape")
        var left = found.map { (id, v) -> Loose(id, v, if (nots.full) null else nots.byFace[id] ?: emptySet()) }
        for (attempt in 0..1) {
            val known = loadKnown(holder, call).let { (k, s) -> k ?: return s }
            val plan = reseat(left, known, newId)
            val done = HashSet<String>()
            var result: Sent = Sent.Ok
            var made = false
            for (seat in plan.seats) {
                if (seat.fresh && !made) {
                    result = sent(call(Ask("POST", PREFER_MINIMAL) { CLUSTERS_URL to clustersBody(it, plan.newClusters) }))
                    if (result != Sent.Ok) break
                    made = true
                }
                result = sent(call(Ask("PATCH", PREFER_MINIMAL) { seatUrl(it, seat.faces) to seatBody(seat.state, seat.person, seat.cluster, seat.cand) }))
                if (result != Sent.Ok) break
                done += seat.faces
            }
            when (result) {
                Sent.Ok -> return Sent.Ok
                Sent.Stale -> { known.distrust(); left = left.filter { it.id !in done } }
                Sent.Rejected -> { known.distrust(); return Sent.Ok }
                else -> { known.distrust(); return result }
            }
            if (left.isEmpty()) return Sent.Ok
        }
        return Sent.Failed("stale")
    }

    // ── 비워진 숫자값 다시 만들기(요청 #5404): 화면이 옮기거나 뺀 얼굴에 숫자값이 없으면 폰이 그 사진을 다시 읽어 채운다 ──

    /** 다시 읽어 본 결과. vec = 만든 숫자값, null = 그 사진이 폰에 없거나 얼굴을 다시 찾지 못함. */
    class Filled(val need: PhotoPeopleSmall.Need, val vec: FloatArray?)

    /**
     * 채운 숫자값을 서버에 적는다. 사람이 정해진 얼굴은 빈 숫자값만 채우고, 자리 없는 얼굴은 '아님' 짝을 빼고 다시 견줘 자리와 함께 적는다.
     * 다시 찾지 못한 자리 없는 얼굴은 혼자 묶음 하나에 넣는다(크게 보기에서 이름을 붙일 수 있게, 다음 실행이 또 읽지 않게).
     */
    fun fill(got: List<Filled>, holder: Array<Known?>, newId: () -> String, call: (Ask) -> Reply): Sent {
        if (got.isEmpty()) return Sent.Ok
        val known = loadKnown(holder, call).let { (k, s) -> k ?: return s }
        var changed = false
        for (f in got) {
            if (f.need.person == null) continue
            val r = if (f.vec == null) Sent.Rejected else sent(call(Ask("PATCH", PREFER_MINIMAL) { fillUrl(it, f.need.id) to fillBody(f.vec) }))
            when (r) {
                Sent.Ok -> changed = true
                Sent.Rejected -> known.gaveUp += f.need.id
                else -> return r.also { known.distrust() }
            }
        }
        val loose = got.filter { it.need.person == null }.take(TIDY_FACES)
        if (loose.isNotEmpty()) {
            val n = call(Ask("GET", null) { notsUrl(it, loose.map { f -> f.need.id }) to null })
            sent(n).let { if (it != Sent.Ok) return it }
            val nots = nots(n.body) ?: return Sent.Failed("shape")
            val vecs = HashMap<String, FloatArray>()
            for (f in loose) f.vec?.let { vecs[f.need.id] = it }
            val plan = reseat(vecs.map { (id, v) -> Loose(id, v, if (nots.full) null else nots.byFace[id] ?: emptySet()) }, known, newId)
            val alone = loose.filter { it.vec == null }.map { Seat("cluster", null, newId().lowercase(Locale.ROOT), null, listOf(it.need.id), true) }
            val made = plan.newClusters + alone.map { it.cluster!! }
            if (made.isNotEmpty()) {
                sent(call(Ask("POST", PREFER_MINIMAL) { CLUSTERS_URL to clustersBody(it, made) })).let { if (it != Sent.Ok) return it.also { known.distrust() } }
            }
            for (seat in plan.seats + alone) for (id in seat.faces) {
                val r = sent(call(Ask("PATCH", PREFER_MINIMAL) { seatUrl(it, listOf(id)) to seatBody(seat.state, seat.person, seat.cluster, seat.cand, vecs[id]) }))
                // 가리킨 사람·묶음이 방금 없어졌으면(Stale) 이 얼굴은 자리 없는 채로 남아 다음에 다시 온다.
                if (r == Sent.Rejected) known.gaveUp += id
                else if (r != Sent.Ok && r != Sent.Stale) return r.also { known.distrust() }
            }
            changed = true
        }
        val tried = got.map { it.need.id }.toSet()
        known.need = known.need.filter { it.id !in tried }
        if (changed) known.distrust() // 채운 얼굴이 기준에 들게 사람 쪽을 다시 받는다(아무것도 바뀌지 않았으면 받지 않는다)
        return Sent.Ok
    }
}
