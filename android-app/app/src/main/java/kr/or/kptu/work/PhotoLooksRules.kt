package kr.or.kptu.work

import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Locale

/**
 * PHO5 ⑤(요청 #4092 ④, 설계 docs/design/photo-similar-words.md, DB 20261211230000_photo_looks): 생김새가 닮은 폰 사진 찾기 규칙.
 * 안드로이드 없이 시험하는 부분만 둔다: 사진 뜻 숫자 묶음 → 폰 사본(8비트), 닮은 사진 고르기(코사인·문턱·상위 N),
 * 이번에 볼 사진, 서버 주소·보낼 줄 모양·허용 검사, 폰 사본 파일 모양.
 * - 숫자 묶음은 자동 찾는 말을 고를 때 이미 만드는 SigLIP 2 사진 숫자 묶음 그대로다(새 모델·새 비용 없음 — 결정 1 (가)).
 * - 서버 DB에는 닮은 사진 줄(app_photo_alikes)만 간다. 숫자 묶음은 폰 사본과 본인 드라이브 조각에만 둔다(요청 #3646, 0.5.60부터 DB에 안 넣음). 사진은 폰 밖으로 안 나간다.
 * - 닮음 계산은 폰에서만(서버는 계산하지 않음 — 확장 없음). 로그에 숫자 묶음·열쇠를 남기지 않는다.
 */
object PhotoLooksRules {
    /** 사진마다 적는 닮은 사진 수(설계 4절: 최대 10장). */
    const val MAX_ALIKES = 10
    /** 닮음 점수 문턱(코사인). 설계 5절: 처음은 높게(0.85 안팎) — 사용자가 ✕를 많이 누르면 올린다 [추정, 실기기로 다시 정함]. */
    const val THRESHOLD = 0.85f
    /** 한 번 돌 때 숫자 묶음을 새로 만들 사진 수(찾는 말 훑기와 같은 몫). */
    const val PER_RUN = 300
    /** 닮은 사진 줄을 서버에 한 번 보내는 사진 수. */
    const val BATCH = 50
    const val DIM_MAX = 4096
    const val KIND = "look"

    private const val REST = WidgetRules.SUPABASE + "/rest/v1/"
    /** 닮은 사진 넣기(다시 계산하면 그 사진들의 줄을 먼저 지운다 — 고치기 권한 없음). */
    const val ALIKES_URL = REST + "app_photo_alikes"
    const val PREFER_MINIMAL = "return=minimal"

    private val VER = Regex("^clip:\\d{1,4}$")
    private val ITEM_KEY = Regex("^ms:\\d{1,18}$")
    private val UUID = Regex("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
    private val UUID_PART = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
    private val CLEAR = Regex(
        "^" + Regex.escape(REST) + "app_photo_alikes\\?workspace_id=eq\\.$UUID_PART&source=eq\\.phone&kind=eq\\.look" +
            "&item_key=in\\.\\(ms:\\d{1,18}(?:,ms:\\d{1,18}){0,${BATCH - 1}}\\)$",
    )

    /** 숫자 묶음의 판(lock.json look_version). */
    fun modelVer(lookVersion: Int): String {
        require(lookVersion in 1..9999)
        return "clip:$lookVersion"
    }

    fun itemKey(id: Long): String = PhotoWordsRules.itemKey(id)

    private fun idOf(key: String?): Long? = if (key != null && ITEM_KEY.matches(key)) key.substring(3).toLongOrNull() else null

    // ── 숫자 묶음 → 폰 사본 ──

    /** 길이 1로 맞춘 사본. 길이가 0이거나 숫자가 아니면 null. */
    fun unit(v: FloatArray): FloatArray? {
        if (v.isEmpty() || v.size > DIM_MAX) return null
        var s = 0.0
        for (x in v) {
            if (!x.isFinite()) return null
            s += x.toDouble() * x
        }
        val n = kotlin.math.sqrt(s).toFloat()
        if (!(n > 0f) || !n.isFinite()) return null
        return FloatArray(v.size) { v[it] / n }
    }

    /** 폰 사본(비교용): 길이 1 숫자 묶음 × 127을 8비트로. */
    fun quantize(v: FloatArray): ByteArray? {
        val u = unit(v) ?: return null
        return ByteArray(u.size) { kotlin.math.round(u[it] * 127f).coerceIn(-127f, 127f).toInt().toByte() }
    }

    // ── 폰 사본(이 폰 사진 번호 → 8비트 숫자 묶음) ──

    data class Alike(val id: Long, val score: Float)

    /**
     * 폰 사본. 같은 모델 판(ver)·같은 차원만 담는다. 비교는 8비트 곱의 합 ÷ 127²(≈ 코사인).
     * 서버 값의 사본일 뿐이라(지워도 서버에서 다시 받거나 다시 만든다) 앱 전용 저장소(백업 제외)에 둔다.
     */
    class Store(val ver: String, val dim: Int) {
        private var ids = LongArray(64)
        private var data = ByteArray(64 * dim)
        private val at = HashMap<Long, Int>()
        var size = 0
            private set

        init {
            require(VER.matches(ver) && dim in 1..DIM_MAX)
        }

        fun has(id: Long) = id in at

        fun put(id: Long, q: ByteArray) {
            require(q.size == dim)
            val i = at[id] ?: run {
                if (size == ids.size) {
                    ids = ids.copyOf(size * 2)
                    data = data.copyOf(size * 2 * dim)
                }
                at[id] = size
                ids[size] = id
                size++
                size - 1
            }
            System.arraycopy(q, 0, data, i * dim, dim)
        }

        /** 폰에 없는 사진(지워짐)을 뺀다. 뺀 수. */
        fun retain(keep: Set<Long>): Int {
            var w = 0
            var dropped = 0
            for (r in 0 until size) {
                val id = ids[r]
                if (id !in keep) {
                    dropped++
                    continue
                }
                if (w != r) {
                    ids[w] = id
                    System.arraycopy(data, r * dim, data, w * dim, dim)
                }
                w++
            }
            if (dropped > 0) {
                size = w
                at.clear()
                for (i in 0 until size) at[ids[i]] = i
            }
            return dropped
        }

        /** 서버가 받지 않은 묶음을 뺀다(다음에 다시 만든다). */
        fun drop(gone: Collection<Long>): Int {
            if (gone.isEmpty()) return 0
            val g = gone.toHashSet()
            val keep = HashSet<Long>(size)
            for (i in 0 until size) if (ids[i] !in g) keep += ids[i]
            return retain(keep)
        }

        fun vector(id: Long): ByteArray? = at[id]?.let { data.copyOfRange(it * dim, it * dim + dim) }

        /** DBSIZE125: 드라이브 조각 — 번호 구간 b(번호 ÷ SPAN)의 사진만 담은 작은 사본(같은 판·차원, 넣은 순서 그대로). */
        fun part(b: Long): Store {
            val s = Store(ver, dim)
            for (i in 0 until size) if (bucketOf(ids[i]) == b) s.put(ids[i], data.copyOfRange(i * dim, i * dim + dim))
            return s
        }

        /** 사진이 있는 조각 번호들. */
        fun buckets(): Set<Long> {
            val out = HashSet<Long>()
            for (i in 0 until size) out += bucketOf(ids[i])
            return out
        }

        /** 다른 사본(같은 판·차원)의 사진을 더한다. keep이 있으면 그 사진만. 더한 수. */
        fun addAll(o: Store, keep: Set<Long>? = null): Int {
            require(o.ver == ver && o.dim == dim)
            var n = 0
            for (i in 0 until o.size) {
                val id = o.ids[i]
                if (keep != null && id !in keep) continue
                put(id, o.data.copyOfRange(i * dim, i * dim + dim))
                n++
            }
            return n
        }

        /** 모든 사진 번호가 조각 b 구간 안인지(드라이브 조각 검사). */
        fun allIn(b: Long): Boolean = (0 until size).all { bucketOf(ids[it]) == b }

        /** q와 가장 닮은 사진(자기 자신 빼고), 문턱 이상, 점수 높은 순 max장. */
        fun top(q: ByteArray, self: Long, max: Int = MAX_ALIKES, threshold: Float = THRESHOLD): List<Alike> {
            require(q.size == dim)
            if (max <= 0) return emptyList()
            val best = ArrayList<Alike>(max + 1)
            for (r in 0 until size) {
                val id = ids[r]
                if (id == self) continue
                var dot = 0
                val off = r * dim
                for (k in 0 until dim) dot += q[k] * data[off + k]
                val score = (dot / (127f * 127f)).coerceIn(0f, 1f)
                if (score < threshold) continue
                if (best.size == max && score <= best[max - 1].score) continue
                var i = best.size
                while (i > 0 && best[i - 1].score < score) i--
                best.add(i, Alike(id, score))
                if (best.size > max) best.removeAt(max)
            }
            return best
        }

        /** 파일 모양: "PLK1" · 판 길이(1바이트) · 판 · 차원(int) · 수(int) · [번호(long) · 8비트 dim개]… (큰 끝 먼저). */
        fun encode(): ByteArray {
            val v = ver.toByteArray(Charsets.US_ASCII)
            val b = ByteBuffer.allocate(4 + 1 + v.size + 8 + size * (8 + dim)).order(ByteOrder.BIG_ENDIAN)
            b.put(MAGIC).put(v.size.toByte()).put(v).putInt(dim).putInt(size)
            for (i in 0 until size) {
                b.putLong(ids[i])
                b.put(data, i * dim, dim)
            }
            return b.array()
        }

        companion object {
            private val MAGIC = "PLK1".toByteArray(Charsets.US_ASCII)

            /** 파일 → 사본. 모양이 틀리면 null(그때는 서버에서 다시 받는다). */
            fun decode(bytes: ByteArray?): Store? {
                if (bytes == null || bytes.size < 13) return null
                return try {
                    val b = ByteBuffer.wrap(bytes).order(ByteOrder.BIG_ENDIAN)
                    val m = ByteArray(4).also { b.get(it) }
                    if (!m.contentEquals(MAGIC)) return null
                    val vl = b.get().toInt() and 0xff
                    if (vl !in 1..20) return null
                    val ver = String(ByteArray(vl).also { b.get(it) }, Charsets.US_ASCII)
                    val dim = b.int
                    val n = b.int
                    if (!VER.matches(ver) || dim !in 1..DIM_MAX || n < 0 || b.remaining().toLong() != n.toLong() * (8 + dim)) return null
                    val s = Store(ver, dim)
                    val q = ByteArray(dim)
                    repeat(n) {
                        val id = b.long
                        b.get(q)
                        if (id >= 0) s.put(id, q)
                    }
                    s
                } catch (_: RuntimeException) {
                    null
                }
            }
        }
    }

    /** 이번에 숫자 묶음을 만들 사진: 사본에 없는 사진, 새 사진(큰 번호)부터 limit장. */
    fun plan(ids: List<Long>, store: Store, limit: Int = PER_RUN): List<Long> =
        ids.filter { !store.has(it) }.sortedDescending().take(limit.coerceAtLeast(0))

    // ── 서버 주소·줄 ──

    /** 다시 계산한 사진들의 닮은 사진 줄 지우기(내 작업공간·폰 사진·look 종류·그 사진들만, 최대 BATCH장). */
    fun clearUrl(workspaceId: String, ids: List<Long>): String {
        require(UUID.matches(workspaceId) && ids.size in 1..BATCH && ids.all { it >= 0 })
        return REST + "app_photo_alikes?workspace_id=eq.$workspaceId&source=eq.phone&kind=eq.look&item_key=in.(" + ids.joinToString(",") { itemKey(it) } + ")"
    }

    fun isClearUrl(url: String) = CLEAR.matches(url)

    fun alikesBody(workspaceId: String, ver: String, rows: Map<Long, List<Alike>>): String {
        require(UUID.matches(workspaceId) && VER.matches(ver))
        val flat = rows.flatMap { (id, list) -> list.take(MAX_ALIKES).filter { it.id != id }.map { id to it } }
        require(flat.size in 1..BATCH * MAX_ALIKES)
        return flat.joinToString(",", "[", "]") { (id, a) ->
            "{\"workspace_id\":" + ShellRules.jsonString(workspaceId) + ",\"source\":\"phone\",\"item_key\":" + ShellRules.jsonString(itemKey(id)) +
                ",\"kind\":\"$KIND\",\"other_source\":\"phone\",\"other_key\":" + ShellRules.jsonString(itemKey(a.id)) +
                ",\"score\":" + String.format(Locale.ROOT, "%.4f", a.score.coerceIn(0f, 1f)) + ",\"model_ver\":" + ShellRules.jsonString(ver) + "}"
        }
    }

    private val ALIKE_FIELDS = setOf("workspace_id", "source", "item_key", "kind", "other_source", "other_key", "score", "model_ver")

    /** 닮은 사진 줄 모양 검사: 한 작업공간, 폰 사진끼리, look 종류, 자기 자신 아님, 점수 0~1, 사진마다 MAX_ALIKES장까지. */
    fun allowedAlikesBody(body: String?): Boolean {
        val list = MiniJson.list(MiniJson.parse(body ?: return false)) ?: return false
        if (list.size !in 1..BATCH * MAX_ALIKES) return false
        var ws: String? = null
        val per = HashMap<String, Int>()
        for (item in list) {
            val o = MiniJson.obj(item) ?: return false
            if (o.keys != ALIKE_FIELDS) return false
            val w = MiniJson.str(o["workspace_id"])
            if (w == null || !UUID.matches(w) || (ws != null && ws != w)) return false
            ws = w
            if (o["source"] != "phone" || o["other_source"] != "phone" || o["kind"] != KIND) return false
            val key = MiniJson.str(o["item_key"])
            val other = MiniJson.str(o["other_key"])
            if (idOf(key) == null || idOf(other) == null || key == other) return false
            val score = MiniJson.num(o["score"]) ?: return false
            if (!(score >= 0.0 && score <= 1.0)) return false
            if (!VER.matches(MiniJson.str(o["model_ver"]) ?: "")) return false
            val n = (per[key!!] ?: 0) + 1
            if (n > MAX_ALIKES) return false
            per[key] = n
        }
        return per.size <= BATCH
    }

    /** 다시 깔았을 때 드라이브 답을 어떻게 볼지. Empty = 드라이브에 둔 것이 없음(처음부터 계산), Retry = 잠깐 안 됨(계산하지 말고 다음에 다시). */
    enum class DriveAnswer { Ok, Empty, Retry }

    /**
     * 조각 목록 답. 드라이브 연결 없음·풀림(409)은 기다려도 안 되니 Empty.
     * 서버·인터넷 실패는 Retry — 빈 것으로 보면 모든 사진을 다시 계산하고 드라이브의 온전한 조각을 덜 찬 조각으로 덮어쓴다.
     */
    fun driveListAnswer(sent: PhotoWordsRules.Sent): DriveAnswer = when {
        sent == PhotoWordsRules.Sent.Ok -> DriveAnswer.Ok
        sent is PhotoWordsRules.Sent.Failed && sent.reason == "http_409" -> DriveAnswer.Empty
        else -> DriveAnswer.Retry
    }

    /** 조각 하나 답. 없음(404)·사람이 고쳐 깨짐(422)은 그 구간만 다시 계산(Empty), 그 밖의 실패는 Retry(까닭은 위와 같음). */
    fun drivePartAnswer(sent: PhotoWordsRules.Sent): DriveAnswer = when {
        sent == PhotoWordsRules.Sent.Ok -> DriveAnswer.Ok
        sent is PhotoWordsRules.Sent.Failed && (sent.reason == "http_404" || sent.reason == "http_422") -> DriveAnswer.Empty
        else -> DriveAnswer.Retry
    }

    /** 한 번 돈 끝 모양 합치기(찾는 말 → 닮은 사진 순서로 돔): 서버 실패·로그인 풀림이 먼저, 어느 쪽이든 남았으면 이어 하기. */
    fun combine(words: PhotoWordsRules.End, looks: PhotoWordsRules.End): PhotoWordsRules.End = when {
        looks == PhotoWordsRules.End.SignedOut || words == PhotoWordsRules.End.SignedOut -> PhotoWordsRules.End.SignedOut
        // 서버가 이 계정의 쓰기를 받지 않음(403): 남은 것이 있어도 이어 하지 않는다.
        looks == PhotoWordsRules.End.Denied || words == PhotoWordsRules.End.Denied -> PhotoWordsRules.End.Denied
        looks == PhotoWordsRules.End.SendFailed || words == PhotoWordsRules.End.SendFailed -> PhotoWordsRules.End.SendFailed
        words == PhotoWordsRules.End.Leftover || looks == PhotoWordsRules.End.Leftover -> PhotoWordsRules.End.Leftover
        else -> PhotoWordsRules.End.Finished
    }

    // ── DBSIZE125 PR-B(요청 #3646, 조사 docs/qa/db-size-20261217.md 8절 A, 사용자 결정 12/17 '보이는 앱 폴더'):
    // 숫자 묶음을 그 사람 본인 구글 드라이브 '사진 뜻 숫자' 폴더에 둔다(Edge photo-looks-drive, 새 권한 없음).
    // 조각 = 번호 구간(SPAN개)마다 폰 사본 모양 그대로(Store.encode). 다시 깔면 드라이브에서 받고, 없으면 다시 계산한다.
    // 2단계(0.5.60): DB(app_photo_looks)에는 더 넣지도 읽지도 않는다. 바뀐 조각만, 한 번에 DRIVE_PER_RUN개까지 올린다.

    /** 조각 하나의 번호 구간 크기: 2048장 × (8 + 768바이트) ≈ 1.6MB — 서버 상한 3MB 안. */
    const val SPAN = 2048L
    /** 한 번 돌 때 드라이브에 올리는 조각 수 상한. */
    const val DRIVE_PER_RUN = 8
    /** 드라이브에서 받아 오는 조각 수 상한(서버 목록 상한과 같음). */
    const val DRIVE_MAX_PARTS = 2000
    const val DRIVE_URL = WidgetRules.SUPABASE + "/functions/v1/photo-looks-drive"
    const val DRIVE_PUT_URL = "$DRIVE_URL?action=put"
    private val DRIVE_LIST = Regex("^" + Regex.escape(DRIVE_URL) + "\\?action=list&ver=clip%3A\\d{1,4}$")
    private val DRIVE_GET = Regex("^" + Regex.escape(DRIVE_URL) + "\\?action=get&ver=clip%3A\\d{1,4}&b=(?:0|[1-9]\\d{0,12})$")
    private const val BUCKET_MAX = 1L shl 40

    fun bucketOf(id: Long): Long = id / SPAN

    fun driveListUrl(ver: String): String {
        require(VER.matches(ver))
        return "$DRIVE_URL?action=list&ver=" + ver.replace(":", "%3A")
    }

    fun driveGetUrl(ver: String, b: Long): String {
        require(VER.matches(ver) && b in 0 until BUCKET_MAX)
        return "$DRIVE_URL?action=get&ver=" + ver.replace(":", "%3A") + "&b=" + b
    }

    fun isDriveListUrl(url: String) = DRIVE_LIST.matches(url)
    fun isDriveGetUrl(url: String) = DRIVE_GET.matches(url)

    /** 조각 넣기 몸통: {"ver","b","data"(base64 Store.encode)}. 조각의 사진은 모두 b 구간이어야 한다. */
    fun drivePutBody(ver: String, b: Long, part: Store): String {
        require(VER.matches(ver) && part.ver == ver && b in 0 until BUCKET_MAX && part.allIn(b) && part.size <= SPAN)
        return "{\"ver\":" + ShellRules.jsonString(ver) + ",\"b\":" + b + ",\"data\":" +
            ShellRules.jsonString(java.util.Base64.getEncoder().encodeToString(part.encode())) + "}"
    }

    private val PUT_FIELDS = setOf("ver", "b", "data")

    /** 조각 넣기 몸통 검사(위젯 세션이 보내도 되는 것만): 정해진 칸, 판 모양, 조각 번호, 사본 모양, 사진 번호가 그 구간. */
    fun allowedDrivePutBody(body: String?): Boolean {
        val o = MiniJson.obj(MiniJson.parse(body ?: return false)) ?: return false
        if (o.keys != PUT_FIELDS) return false
        val ver = MiniJson.str(o["ver"]) ?: return false
        val bd = MiniJson.num(o["b"]) ?: return false
        if (!VER.matches(ver) || bd < 0 || bd >= BUCKET_MAX.toDouble() || bd != Math.floor(bd)) return false
        val b = bd.toLong()
        val bytes = try { java.util.Base64.getDecoder().decode(MiniJson.str(o["data"]) ?: return false) } catch (_: IllegalArgumentException) { return false }
        val part = Store.decode(bytes) ?: return false
        return part.ver == ver && part.size <= SPAN && part.allIn(b) && part.encode().contentEquals(bytes)
    }

    /** 조각 목록 답 {"parts":[{"b","size"}]} → 조각 번호(작은 것부터). 모양이 틀리면 null. */
    fun readDriveList(body: String?): List<Long>? {
        val o = MiniJson.obj(MiniJson.parse(body)) ?: return null
        val list = MiniJson.list(o["parts"]) ?: return null
        if (list.size > DRIVE_MAX_PARTS) return null
        val out = ArrayList<Long>(list.size)
        for (item in list) {
            val bd = MiniJson.num(MiniJson.obj(item)?.get("b")) ?: return null
            if (bd < 0 || bd >= BUCKET_MAX.toDouble() || bd != Math.floor(bd)) return null
            out += bd.toLong()
        }
        return out.distinct().sorted()
    }

    /** 조각 하나 답 {"b","data"} → 사본(같은 판·차원, 사진이 모두 b 구간일 때만)과 받은 바이트의 지문. 틀리면 null. */
    fun readDrivePart(body: String?, ver: String, dim: Int, b: Long): Pair<Store, String>? {
        val o = MiniJson.obj(MiniJson.parse(body)) ?: return null
        if (MiniJson.num(o["b"]) != b.toDouble()) return null
        val bytes = try { java.util.Base64.getDecoder().decode(MiniJson.str(o["data"]) ?: return null) } catch (_: IllegalArgumentException) { return null }
        val part = Store.decode(bytes) ?: return null
        if (part.ver != ver || part.dim != dim || !part.allIn(b) || part.size > SPAN) return null
        return part to digest(bytes)
    }

    fun digest(bytes: ByteArray): String =
        java.security.MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { String.format(Locale.ROOT, "%02x", it) }

    /**
     * 이번에 드라이브에 올릴 조각: 사본의 조각과 이미 올린 조각(sent: 번호 → 지문) 중 내용이 달라진 것.
     * 사진이 모두 지워진 조각은 빈 조각으로 올린다(드라이브의 옛 숫자가 남아 되살아나지 않게). 새 사진(큰 번호) 조각부터 limit개.
     */
    fun drivePlan(store: Store, sent: Map<Long, String>, limit: Int = DRIVE_PER_RUN): List<Pair<Long, Store>> {
        val out = ArrayList<Pair<Long, Store>>()
        for (b in (store.buckets() + sent.keys).sortedDescending()) {
            if (out.size >= limit) break
            val part = store.part(b)
            if (sent[b] != digest(part.encode())) out += b to part
        }
        return out
    }

    /** 올린 조각 기록 파일 모양: 첫 줄 판, 다음 줄마다 "조각번호 지문". 판이 다르거나 모양이 틀리면 빈 기록. */
    fun sentEncode(ver: String, sent: Map<Long, String>): String =
        ver + "\n" + sent.entries.sortedBy { it.key }.joinToString("") { "${it.key} ${it.value}\n" }

    fun sentDecode(text: String?, ver: String): MutableMap<Long, String> {
        val out = HashMap<Long, String>()
        val lines = text?.split("\n") ?: return out
        if (lines.firstOrNull() != ver) return out
        for (line in lines.drop(1)) {
            if (line.isEmpty()) continue
            val (b, d) = line.split(" ").takeIf { it.size == 2 } ?: return HashMap()
            val n = b.toLongOrNull() ?: return HashMap()
            if (n !in 0 until BUCKET_MAX || !Regex("^[0-9a-f]{64}$").matches(d)) return HashMap()
            out[n] = d
        }
        return out
    }

    /** 위젯 세션이 이 기능으로 보내도 되는 요청인지(WidgetRules.allowed가 부름). */
    fun allowed(method: String, url: String): Boolean = when (method) {
        "GET" -> isDriveListUrl(url) || isDriveGetUrl(url)
        "POST" -> url == ALIKES_URL || url == DRIVE_PUT_URL
        "DELETE" -> isClearUrl(url)
        else -> false
    }

    /** 본문 모양 검사(WidgetRules.allowedParts가 부름). 이 기능의 주소가 아니면 null(다른 검사에 맡김). */
    fun allowedBody(method: String, url: String, body: String?): Boolean? = when {
        url == ALIKES_URL -> method == "POST" && allowedAlikesBody(body)
        url == DRIVE_PUT_URL -> method == "POST" && allowedDrivePutBody(body)
        isDriveListUrl(url) || isDriveGetUrl(url) -> method == "GET" && body == null
        isClearUrl(url) -> method == "DELETE" && body == null
        else -> null
    }
}
