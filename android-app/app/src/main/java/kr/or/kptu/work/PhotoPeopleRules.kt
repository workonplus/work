package kr.or.kptu.work

import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Locale
import kotlin.math.abs

/**
 * PHOTO-사람 ③ 폰 앱 몫(설계 docs/design/photo-people.md 3-2·3-3·4-3절, 칸 약속 docs/design/photo-people-screen.md 1절):
 * 폰이 폰 안에서 얼굴을 찾아 숫자값을 만들고, 내 작업공간 서버 표(app_photo_faces·app_photo_clusters)에 얼굴 줄을 올린다.
 * 여기는 안드로이드 없이 시험하는 규칙이다(PhotoPeopleTest): 상자·좋은 정도 계산, 숫자값 글 모양, 새 얼굴 자리 정하기(아는 사람·묻기·묶음),
 * 서버 주소·본문 모양과 그 검사, 답 읽기, 하루 상한(실행 수·데이터), 끝 모양과 다음 일.
 * - 원본 사진·작은 그림은 폰 밖으로 나가지 않는다. 서버로 가는 것은 사진 열쇠(ms:<번호>)·상자·숫자값·좋은 정도·상태·찍은 날뿐이다.
 * - 서버 허용(photo_people)이 없으면 사진을 훑지도 올리지도 않는다. 서버가 거절(403)하면 되풀이하지 않고 쉰다.
 * - 사람 이름은 폰이 읽지도 쓰지도 않는다(사람 번호만). 숫자값·상자·사진 번호는 로그·알림·화면 다리 글에 내지 않는다.
 */
object PhotoPeopleRules {
    const val FEATURE = "photo_people"

    /** 숫자값을 만든 모델 판(서버 model_ver 칸). 모델이나 정렬 방식이 바뀌면 올린다 — 옛 판 얼굴과는 비교하지 않는다. */
    const val MODEL_VER = "sface:1"

    /** 진행 위치의 훑기 판(PhotoWordsRules.Progress.table). MODEL_VER를 올릴 때 같이 올리면 처음부터 다시 훑는다. */
    const val SCAN = 1

    // ── 배터리·데이터·되풀이 상한(설계 3-3절: 찾는 말보다 무거워 한 번 몫을 낮춘다) ──

    /** 한 번 돌 때 볼 사진 수·시간, 서버에 한 번 올리기 전에 볼 사진 수. */
    const val PER_RUN = 150
    const val RUN_MS = 6L * 60 * 1000
    const val CHUNK = 25

    /** 주기(안전망)·이어 하기 간격·다시 시도 첫 간격(분). */
    const val PERIOD_HOURS = 12L
    const val MORE_DELAY_MIN = 5L
    const val BACKOFF_MIN = 10L

    /** 잠깐 실패(서버·인터넷·모델)를 저절로 다시 해 보는 횟수. 넘으면 다음 주기를 기다린다. */
    const val AUTO_RETRIES = 3

    /** 하루(폰 날짜)에 도는 횟수와 오가는 데이터 상한. 넘으면 그날은 더 하지 않는다. */
    const val RUNS_PER_DAY = 8
    const val DAY_BYTES = 20L * 1024 * 1024

    /** 서버 허용이 없을 때·서버가 거절했을 때 쉬는 시간. 쉬는 동안은 서버에 묻지도 않는다. */
    const val OFF_REST_MS = 24L * 60 * 60 * 1000
    const val DENIED_REST_MS = 7L * 24 * 60 * 60 * 1000

    /** 비교하려고 서버에서 받는 얼굴 수 상한(내가 맞다고 한 얼굴·자동으로 붙은 얼굴·이름 없는 묶음 얼굴). */
    const val REPS_ME = 300
    const val REPS_AUTO = 300
    const val REPS_CLUSTER = 400
    const val HIDDEN_LIMIT = 1000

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

    /** 서버가 준 '\x…' → 숫자값. 모양이 틀리거나 길이가 4의 배수가 아니거나 숫자가 아닌 값이 있으면 null. */
    fun unhex(s: String?): FloatArray? {
        if (s == null || !HEX.matches(s)) return null
        val n = (s.length - 2) / 2
        if (n % 4 != 0) return null
        val bytes = ByteArray(n) { ((Character.digit(s[2 + it * 2], 16) shl 4) or Character.digit(s[3 + it * 2], 16)).toByte() }
        val buf = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        val out = FloatArray(n / 4) { buf.getFloat() }
        return if (out.any { it.isNaN() || it.isInfinite() }) null else out
    }

    private const val DIGITS = "0123456789abcdef"

    // ── 새 얼굴 자리 정하기 ──

    /** 이번에 찾은 얼굴 하나. id = 사진첩 번호, faceNo = 한 사진 안 순번(큰 얼굴부터 0). */
    class Fresh(val id: Long, val faceNo: Int, val box: IntArray, val quality: Float, val vec: FloatArray, val day: String?)

    /**
     * 비교할 서버 얼굴(메모리에만): 사람 번호 → 그 사람 얼굴 숫자값들, 묶음 번호 → 그 묶음 얼굴 숫자값들.
     * '아님' 짝은 여기 필요 없다 — 새로 찾은 얼굴에는 아직 '아님'이 없다(자리 없는 얼굴 다시 묶기는 다음 일).
     * 숨긴 묶음(안 모으기)은 넣지 않는다 → 새 얼굴이 숨긴 묶음에 들어가지 않는다.
     */
    class Known(
        val people: MutableMap<String, MutableList<FloatArray>> = LinkedHashMap(),
        val clusters: MutableMap<String, MutableList<FloatArray>> = LinkedHashMap(),
    )

    /** 얼굴 하나의 자리. state: auto(person) · pending(cand) · cluster(cluster). 폰은 me·ignored를 쓰지 않는다. */
    class Placed(val face: Fresh, val state: String, val person: String?, val cluster: String?, val cand: String?)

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
            val near = known.people.mapNotNull { (id, reps) ->
                reps.filter { it.size == f.vec.size }.minOfOrNull { PhotoFaceRules.dist(f.vec, it) }?.let { id to it }
            }.sortedBy { it.second }
            val best = near.getOrNull(0)
            val verdict = if (best == null) PhotoFaceRules.Judge.NONE else PhotoFaceRules.judge(best.second, near.getOrNull(1)?.second)
            when (verdict) {
                PhotoFaceRules.Judge.SAME -> rows += Placed(f, "auto", best!!.first, null, null)
                PhotoFaceRules.Judge.MAYBE -> rows += Placed(f, "pending", null, null, best!!.first)
                PhotoFaceRules.Judge.NONE -> {
                    val c = nearestCluster(f.vec, known)
                    if (c != null) {
                        rows += Placed(f, "cluster", null, c, null)
                        known.clusters.getValue(c) += f.vec
                    } else {
                        loose += f
                    }
                }
            }
        }
        val created = ArrayList<String>()
        if (loose.isNotEmpty()) {
            val labels = PhotoFaceRules.cluster(loose.map { it.vec }, T_GROUP)
            val ids = HashMap<Int, String>()
            for ((i, f) in loose.withIndex()) {
                val id = ids.getOrPut(labels[i]) { newId().lowercase(Locale.ROOT).also { require(UUID.matches(it)); created += it } }
                rows += Placed(f, "cluster", null, id, null)
                known.clusters.getOrPut(id) { ArrayList() } += f.vec
            }
        }
        return Plan(created, rows)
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

    /** 이 사진들 가운데 이미 얼굴 줄이 있는 것(다시 올리지 않으려고). 사진 열쇠만 받는다. */
    fun seenUrl(workspaceId: String, ids: List<Long>): String {
        require(UUID.matches(workspaceId) && ids.size in 1..CHUNK && ids.all { it >= 0 })
        return FACES_Q + workspaceId + "&source=eq.$SOURCE" + VER_Q + "&select=item_key&item_key=in.(" + ids.joinToString(",") { "ms:$it" } + ")"
    }

    enum class Reps(val state: String, val key: String, val tail: String) {
        ME("me", "person_id", "&order=quality.desc.nullslast&limit=$REPS_ME"),
        AUTO("auto", "person_id", "&order=quality.desc.nullslast&limit=$REPS_AUTO"),
        CLUSTER("cluster", "cluster_id", "&cluster_id=not.is.null&order=created_at.desc&limit=$REPS_CLUSTER"),
    }

    /** 비교할 얼굴 받기: 사람(또는 묶음) 번호와 숫자값만. 이름·상자·사진 열쇠는 받지 않는다. */
    fun repsUrl(workspaceId: String, kind: Reps): String {
        require(UUID.matches(workspaceId))
        return FACES_Q + workspaceId + VER_Q + "&state=eq." + kind.state + "&embedding=not.is.null&select=" + kind.key + ",embedding" + kind.tail
    }

    /** 숨긴 묶음(안 모으기) 번호. */
    fun hiddenUrl(workspaceId: String): String {
        require(UUID.matches(workspaceId))
        return REST + "app_photo_clusters?workspace_id=eq." + workspaceId + "&hidden_at=not.is.null&select=id&limit=$HIDDEN_LIMIT"
    }

    private val SEEN_URL = Regex("^" + Regex.escape(FACES_Q) + UUID_RE + Regex.escape("&source=eq.$SOURCE$VER_Q&select=item_key&item_key=in.(") + "ms:\\d{1,18}(,ms:\\d{1,18}){0,${CHUNK - 1}}\\)$")

    private fun isGetUrl(url: String): Boolean {
        if (SEEN_URL.matches(url)) return true
        val ws = when {
            url.startsWith(FACES_Q) -> url.substring(FACES_Q.length).take(36)
            url.startsWith(REST + "app_photo_clusters?workspace_id=eq.") -> url.substring((REST + "app_photo_clusters?workspace_id=eq.").length).take(36)
            else -> return false
        }
        if (!UUID.matches(ws)) return false
        return url == hiddenUrl(ws) || Reps.entries.any { url == repsUrl(ws, it) }
    }

    fun allowed(method: String, url: String): Boolean = when (method) {
        "GET" -> isGetUrl(url)
        "POST" -> url == FACES_URL || url == CLUSTERS_URL
        else -> false
    }

    /** 본문 모양 검사. 이 기능의 주소가 아니면 null(다른 검사에 맡김). */
    fun allowedBody(method: String, url: String, body: String?): Boolean? = when {
        url == FACES_URL -> method == "POST" && allowedFacesBody(body)
        url == CLUSTERS_URL -> method == "POST" && allowedClustersBody(body)
        isGetUrl(url) -> method == "GET" && body == null
        else -> null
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
            "{\"workspace_id\":\"$workspaceId\",\"source\":\"$SOURCE\",\"item_key\":\"ms:${r.face.id}\",\"face_no\":${r.face.faceNo}" +
                ",\"box\":[" + r.face.box.joinToString(",") + "],\"embedding\":" + q(hex(r.face.vec)) +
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
     * 얼굴 줄 본문 검사: 같은 작업공간의 폰 사진 얼굴만, 폰이 쓰는 세 상태(auto·pending·cluster)와 그에 맞는 연결 한 칸만.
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
            if (o["source"] != SOURCE || o["model_ver"] != MODEL_VER) return false
            if (!ITEM_KEY.matches(MiniJson.str(o["item_key"]) ?: "")) return false
            val no = MiniJson.num(o["face_no"]) ?: return false
            if (no != Math.floor(no) || no < 0 || no >= PhotoFaceRules.MAX_FACES) return false
            val box = MiniJson.list(o["box"]) ?: return false
            if (box.size != 4) return false
            val b = box.map { v -> (MiniJson.num(v) ?: return false).also { if (it != Math.floor(it) || it < 0 || it > 1000) return false } }
            if (b[2] <= b[0] || b[3] <= b[1]) return false
            if (unhex(MiniJson.str(o["embedding"])) == null) return false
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

    /** 이미 얼굴 줄이 있는 사진 번호. 모양이 틀리면 null. */
    fun seenIds(body: String?): Set<Long>? {
        val list = MiniJson.list(MiniJson.parse(body)) ?: return null
        val out = HashSet<Long>()
        for (o in list) {
            val k = MiniJson.str(MiniJson.obj(o)?.get("item_key")) ?: return null
            if (!ITEM_KEY.matches(k)) continue
            out += k.substring(3).toLong()
        }
        return out
    }

    /** 비교할 얼굴 답을 known에 더한다(숨긴 묶음은 뺀다). 모양이 틀리면 false. 깨진 줄은 그 줄만 건너뛴다. */
    fun addReps(known: Known, kind: Reps, body: String?, hidden: Set<String> = emptySet()): Boolean {
        val list = MiniJson.list(MiniJson.parse(body)) ?: return false
        val into = if (kind == Reps.CLUSTER) known.clusters else known.people
        for (o in list) {
            val m = MiniJson.obj(o) ?: return false
            val id = MiniJson.str(m[kind.key])?.lowercase(Locale.ROOT)?.takeIf { UUID.matches(it) } ?: continue
            if (kind == Reps.CLUSTER && id in hidden) continue
            val v = unhex(MiniJson.str(m["embedding"])) ?: continue
            into.getOrPut(id) { ArrayList() } += v
        }
        return true
    }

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

    /** 쉬는 중인지. until이 너무 먼 미래면(폰 시계가 바뀜) 쉬지 않는다. */
    fun resting(untilMs: Long, nowMs: Long): Boolean = untilMs > nowMs && untilMs - nowMs <= DENIED_REST_MS

    // ── 끝 모양과 다음 일 ──

    enum class End {
        /** 서버 허용(photo_people)이 꺼져 있음: 아무것도 하지 않고 OFF_REST_MS 쉰다. */
        Off,
        /** 서버가 쓰기를 거절(403): DENIED_REST_MS 쉰다. */
        Denied,
        /** 사진 접근·로그인 없음, 쉬는 중: 사용자가 앱에서 풀거나 시간이 지나야 한다. */
        Blocked,
        SignedOut,
        /** 오늘 몫(횟수·데이터)을 다 씀. */
        Capped,
        Finished,
        Leftover,
        ListFailed,
        SendFailed,
        ModelFailed,
        Crashed,
        Busy,
    }

    enum class Verdict { Success, Retry }
    data class Decision(val verdict: Verdict, val chain: Boolean)

    /**
     * 끝 모양 → 다음 일. 남았으면 조금 뒤 이어 하고, 잠깐 실패는 AUTO_RETRIES번까지만 다시 한다(attempts = 0부터, WorkManager runAttemptCount).
     * 꺼짐·거절·막힘·오늘 몫 끝은 다시 시도도 이어 하기도 없다.
     */
    fun decide(end: End, attempts: Int): Decision = when (end) {
        End.Off, End.Denied, End.Blocked, End.SignedOut, End.Capped, End.Finished, End.Busy -> Decision(Verdict.Success, false)
        End.Leftover -> Decision(Verdict.Success, true)
        End.ListFailed, End.SendFailed, End.ModelFailed, End.Crashed ->
            Decision(if (attempts < AUTO_RETRIES - 1) Verdict.Retry else Verdict.Success, false)
    }

    /** 끝난 뒤 쉴 시간(ms). 0 = 쉬지 않음. */
    fun restAfter(end: End): Long = when (end) {
        End.Off -> OFF_REST_MS
        End.Denied -> DENIED_REST_MS
        else -> 0L
    }

    fun endOf(sent: Sent): End = when (sent) {
        Sent.SignedOut -> End.SignedOut
        Sent.Denied -> End.Denied
        else -> End.SendFailed
    }

    // ── 한 몫(사진 CHUNK장) 올리기: 서버 요청 순서·다시 하기 규칙(안드로이드 없이 시험) ──

    /** 서버 요청 하나: 주소·본문은 작업공간 번호를 받아 만든다(prefer = Prefer 머리글, 읽기는 null). */
    class Ask(val method: String, val prefer: String?, val build: (String) -> Pair<String, String?>)

    /**
     * 비교할 얼굴을 서버에서 받는다(숨긴 묶음 → 내가 맞다고 한 얼굴 → 자동 얼굴 → 묶음 얼굴). 받지 못하면 그 까닭.
     * 자동 얼굴은 내가 맞다고 한 얼굴이 없는 사람에게만 기준으로 쓴다.
     */
    fun loadKnown(call: (Ask) -> Reply): Pair<Known?, Sent> {
        val h = call(Ask("GET", null) { hiddenUrl(it) to null })
        sent(h).let { if (it != Sent.Ok) return null to it }
        val hidden = hiddenIds(h.body) ?: return null to Sent.Failed("shape")
        val known = Known()
        val auto = Known()
        for (kind in Reps.entries) {
            val r = call(Ask("GET", null) { repsUrl(it, kind) to null })
            sent(r).let { if (it != Sent.Ok) return null to it }
            if (!addReps(if (kind == Reps.AUTO) auto else known, kind, r.body, hidden)) return null to Sent.Failed("shape")
        }
        for ((id, list) in auto.people) if (id !in known.people) known.people[id] = list
        return known to Sent.Ok
    }

    /**
     * 얼굴 한 몫을 올린다: 자리 정하기 → 새 묶음 줄 → 얼굴 줄. 가리킨 사람·묶음이 방금 없어졌으면(Stale) 목록을 다시 받아 한 번만 더.
     * 서버가 줄을 받지 않으면(Rejected) 이 몫은 건너뛴다(Ok로 돌려줘 진행 위치가 나아간다 — 같은 줄로 끝없이 막히지 않게).
     * known은 처음 얼굴이 나올 때 한 번만 받아 실행 동안 메모리에 둔다(holder).
     */
    fun upload(faces: List<Fresh>, holder: Array<Known?>, newId: () -> String, call: (Ask) -> Reply): Sent {
        if (faces.isEmpty()) return Sent.Ok
        for (attempt in 0..1) {
            val known = holder[0] ?: loadKnown(call).let { (k, s) -> k ?: return s }.also { holder[0] = it }
            val plan = place(faces, known, newId)
            var result: Sent = Sent.Ok
            if (plan.newClusters.isNotEmpty()) {
                result = sent(call(Ask("POST", PREFER_MINIMAL) { CLUSTERS_URL to clustersBody(it, plan.newClusters) }))
            }
            if (result == Sent.Ok) {
                result = sent(call(Ask("POST", PREFER_IGNORE) { FACES_URL to facesBody(it, plan.rows) }))
            }
            when (result) {
                Sent.Stale -> holder[0] = null // 다음 바퀴에서 목록을 다시 받는다
                Sent.Rejected -> { holder[0] = null; return Sent.Ok }
                else -> { if (result != Sent.Ok) holder[0] = null; return result }
            }
        }
        return Sent.Failed("stale")
    }
}
