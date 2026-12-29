package kr.or.kptu.work

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.util.Base64
import java.util.Locale
import kotlin.math.abs

/**
 * PHOTO-사람 작은 저장(요청 #5404, 설계 docs/design/photo-people-small.md): 얼굴 숫자값은 일할 때만 쓰고 지운다.
 * 여기는 안드로이드 없이 시험하는 규칙이다(PhotoPeopleSmallTest): 숫자값 작은 모양(128바이트), 숫자값을 남길지, 서버 두 함수의 물음과 답,
 * 다시 훑을 때 이미 있는 얼굴 고르기, 폰에 두는 암호화 사본의 모양, 버린 까닭별 개수, 못 읽은 사진 다시 보기.
 * - 숫자값·상자·사진 번호는 로그·알림·화면 다리 글에 내지 않는다. 서버로 가는 개수(Tally)는 숫자뿐이다.
 */
object PhotoPeopleSmall {
    /** 사람마다·이름 없는 묶음마다 숫자값을 남기는 얼굴 수(서버 app_photo_people_trim과 같은 값). */
    const val PERSON_KEEP = 30
    const val GROUP_KEEP = 6

    /** 30개가 찼어도 그 해의 기준 얼굴이 이만큼이 안 되면 숫자값을 함께 올린다(해가 가며 달라지는 얼굴 — 서버가 해마다 고르게 30개로 다시 줄인다). */
    const val YEAR_KEEP = 3

    /** 폰 사본을 통째로 새로 받는 간격. 그 사이에는 화면에서 바꾼 것이 있을 때 사람 쪽만 받는다. */
    const val FULL_MS = 7L * 24 * 60 * 60 * 1000

    // ── 숫자값 작은 모양: 가장 큰 값을 127로 놓은 정수 한 바이트씩(128개 → 128바이트). 거리 차는 0.002쯤 ──

    const val DIM = 128

    fun small(v: FloatArray): ByteArray {
        val m = v.maxOfOrNull { abs(it) } ?: 0f
        return ByteArray(v.size) { if (m > 0f) Math.round(v[it] / m * 127f).toByte() else 0 }
    }

    /** 작은 모양 → 길이 1인 숫자값. 모두 0이면 null. */
    fun big(b: ByteArray): FloatArray? = PhotoFaceRules.unit(FloatArray(b.size) { b[it].toFloat() })

    // ── 서버 두 함수 ──

    const val KNOWN_URL = WidgetRules.SUPABASE + "/rest/v1/rpc/app_photo_people_known"
    const val TRIM_URL = WidgetRules.SUPABASE + "/rest/v1/rpc/app_photo_people_trim"
    private val SIG = Regex("^[0-9a-f]{32}$")
    private val PREFIX = Regex("^[0-9a-f]{8}$")
    private val KNOWN_BODY = Regex("^\\{\"p_ver\":\"" + Regex.escape(PhotoPeopleRules.MODEL_VER) + "\",\"p_sig\":(null|\"[0-9a-f]{32}\"),\"p_full\":(true|false)\\}$")

    fun knownBody(sig: String, full: Boolean): String =
        "{\"p_ver\":\"${PhotoPeopleRules.MODEL_VER}\",\"p_sig\":" + (if (SIG.matches(sig)) "\"$sig\"" else "null") + ",\"p_full\":$full}"

    /** source = 이 개수가 세어진 사진 자리(폰 사진 또는 원드라이브). */
    fun trimBody(t: Tally, seen: Int, total: Int, waiting: Int, source: String = PhotoPeopleRules.SOURCE): String =
        "{\"p_scan\":{\"source\":\"$source\",\"scan\":${PhotoPeopleRules.SCAN},\"seen\":$seen,\"total\":$total,\"with_face\":${t.withFace},\"kept\":${t.kept}" +
            ",\"small\":${t.small},\"turned\":${t.turned},\"no_eyes\":${t.noEyes},\"low_res\":${t.lowRes},\"over_max\":${t.over},\"failed\":${t.lost + waiting}}}"

    private val TRIM_BODY = Regex(
        "^\\{\"p_scan\":\\{\"source\":\"(phone|onedrive)\"" +
            listOf("scan", "seen", "total", "with_face", "kept", "small", "turned", "no_eyes", "low_res", "over_max", "failed").joinToString("") { ",\"$it\":\\d{1,9}" } + "\\}\\}$",
    )

    /** 이 두 주소의 본문 모양 검사. 다른 주소면 null. */
    fun allowedBody(method: String, url: String, body: String?): Boolean? = when (url) {
        KNOWN_URL -> method == "POST" && body != null && KNOWN_BODY.matches(body)
        TRIM_URL -> method == "POST" && body != null && TRIM_BODY.matches(body)
        else -> null
    }

    /** 숫자값이 비어 폰이 사진에서 다시 만들 얼굴. person = 그 사람의 기준으로 채움, null = 자리 없는 얼굴. */
    class Need(val id: String, val photo: Long, val box: IntArray, val person: String?)

    /**
     * app_photo_people_known 답을 have에 담는다(have = 폰 사본, 없으면 새로). 모양이 틀리면 null.
     * 같음 → 그대로. 사람 → 통째로 바꾼다. 묶음 → 통째 받은 때만 바꾸고, 아니면 서버에 이제 없거나 숨긴 묶음만 뺀다.
     */
    fun merge(have: PhotoPeopleRules.Known?, body: String?): PhotoPeopleRules.Known? {
        val o = MiniJson.obj(MiniJson.parse(body)) ?: return null
        val sig = MiniJson.str(o["sig"])?.takeIf { SIG.matches(it) } ?: return null
        val k = have ?: PhotoPeopleRules.Known()
        if (o["same"] == true) {
            if (have == null || have.sig != sig) return null
            return k.also { it.fresh = true }
        }
        val people = MiniJson.list(o["people"]) ?: return null
        val live = MiniJson.list(o["live"]) ?: return null
        val need = MiniJson.list(o["need"]) ?: return null
        val full = MiniJson.list(o["clusters"])
        if (have == null && full == null) return null
        k.people.clear(); k.years.clear(); k.mine.clear(); k.added.clear()
        for (x in people) {
            val p = MiniJson.obj(x) ?: return null
            val id = id(p["id"]) ?: continue
            val years = MiniJson.list(p["y"]) ?: return null
            val vecs = MiniJson.list(p["v"]) ?: return null
            if (years.size != vecs.size) return null
            for ((i, v) in vecs.withIndex()) {
                k.people.getOrPut(id) { ArrayList() } += vec(v) ?: continue
                k.countYear(id, MiniJson.num(years[i])?.toInt() ?: 0)
            }
            if (p["me"] == true) k.mine += id
        }
        if (full != null) {
            k.clusters.clear()
            for (x in full) {
                val c = MiniJson.obj(x) ?: return null
                val id = id(c["id"]) ?: continue
                for (v in MiniJson.list(c["v"]) ?: return null) k.clusters.getOrPut(id) { ArrayList() } += vec(v) ?: continue
            }
        } else {
            val alive = live.mapNotNull { MiniJson.str(it)?.takeIf { s -> PREFIX.matches(s) } }.toSet()
            k.clusters.keys.removeAll { it.take(8) !in alive }
        }
        k.need = need.mapNotNull { x ->
            val n = MiniJson.obj(x) ?: return null
            val box = MiniJson.list(n["b"])?.mapNotNull { MiniJson.num(it)?.toInt() } ?: return null
            val photo = PhotoPeopleRules.photoId(MiniJson.str(n["k"]))
            val id = id(n["id"])
            if (box.size != 4 || photo == null || id == null || id in k.gaveUp) null else Need(id, photo, box.toIntArray(), id(n["p"]))
        }
        k.sig = sig
        k.fresh = true
        return k
    }

    private fun id(v: Any?): String? = MiniJson.str(v)?.lowercase(Locale.ROOT)?.takeIf { PhotoPeopleRules.isId(it) }

    private fun vec(v: Any?): FloatArray? = try {
        PhotoPeopleRules.vectorOf(Base64.getDecoder().decode(MiniJson.str(v) ?: ""))
    } catch (_: IllegalArgumentException) {
        null
    }

    /** app_photo_people_trim 답에서 지운 임시 줄 수. 모양이 틀리면 0. */
    fun gone(body: String?): Int = MiniJson.num(MiniJson.obj(MiniJson.parse(body))?.get("gone"))?.toInt() ?: 0

    // ── 다시 훑기: 이미 서버에 있는 얼굴은 두 줄이 되지 않게 ──

    /** 서버에 있는 얼굴 하나(한 사진 안 순번과 상자). */
    class Seen(val no: Int, val box: IntArray)

    /** 서버 칸 검사(face_no 0~31). */
    const val NO_MAX = 31

    /** 같은 얼굴인가: 상자가 많이 겹치거나(교집합/합집합 0.3), 서로의 한가운데가 상대 상자 안. */
    fun sameFace(a: IntArray, b: IntArray): Boolean {
        val w = minOf(a[2], b[2]) - maxOf(a[0], b[0])
        val h = minOf(a[3], b[3]) - maxOf(a[1], b[1])
        if (w <= 0 || h <= 0) return false
        val both = w.toDouble() * h
        val all = (a[2] - a[0]).toDouble() * (a[3] - a[1]) + (b[2] - b[0]).toDouble() * (b[3] - b[1]) - both
        fun inside(x: IntArray, y: IntArray) = (x[0] + x[2]) / 2 in y[0]..y[2] && (x[1] + x[3]) / 2 in y[1]..y[3]
        return both / all >= 0.3 || (inside(a, b) && inside(b, a))
    }

    /**
     * 한 사진에서 새로 찾은 얼굴 가운데 서버에 아직 없는 것만, 비어 있는 순번으로. 이미 있는 얼굴(사용자가 정한 것·안 모음 포함)은 건드리지 않는다.
     * 순번이 31까지 다 찼으면 나머지는 버린다.
     */
    fun missing(fresh: List<PhotoPeopleRules.Fresh>, seen: List<Seen>): List<PhotoPeopleRules.Fresh> {
        if (seen.isEmpty()) return fresh
        val left = seen.toMutableList()
        val used = seen.map { it.no }.toHashSet()
        val out = ArrayList<PhotoPeopleRules.Fresh>()
        for (f in fresh) {
            val same = left.firstOrNull { sameFace(it.box, f.box) }
            if (same != null) { left -= same; continue }
            val no = (0..NO_MAX).firstOrNull { it !in used } ?: break
            used += no
            out += PhotoPeopleRules.Fresh(f.id, no, f.box, f.quality, f.vec, f.day, f.drive)
        }
        return out
    }

    // ── 버린 까닭별 개수(이번 훑기 판을 시작한 뒤로) ──

    data class Tally(
        val photos: Int = 0, val withFace: Int = 0, val kept: Int = 0, val small: Int = 0, val turned: Int = 0, val noEyes: Int = 0,
        val lowRes: Int = 0, val over: Int = 0, val lost: Int = 0,
    ) {
        /** 사진 하나를 읽은 결과를 더한다. */
        fun plus(found: Int, kept: Int, skips: Map<PhotoFaceRules.Skip, Int>): Tally = copy(
            photos = photos + 1, withFace = withFace + (if (found > 0) 1 else 0), kept = this.kept + kept,
            small = small + (skips[PhotoFaceRules.Skip.SMALL] ?: 0), turned = turned + (skips[PhotoFaceRules.Skip.TURNED] ?: 0),
            noEyes = noEyes + (skips[PhotoFaceRules.Skip.NO_EYES] ?: 0), lowRes = lowRes + (skips[PhotoFaceRules.Skip.LOW_RES] ?: 0),
            over = over + (skips[PhotoFaceRules.Skip.OVER] ?: 0),
        )
    }

    fun encodeTally(t: Tally): String = listOf(PhotoPeopleRules.SCAN, t.photos, t.withFace, t.kept, t.small, t.turned, t.noEyes, t.lowRes, t.over, t.lost).joinToString(",")

    /** 다른 훑기 판의 개수는 버리고 0부터 센다. */
    fun decodeTally(s: String?): Tally {
        val n = s?.split(",")?.map { it.toIntOrNull()?.takeIf { v -> v >= 0 } ?: return Tally() } ?: return Tally()
        if (n.size != 10 || n[0] != PhotoPeopleRules.SCAN) return Tally()
        return Tally(n[1], n[2], n[3], n[4], n[5], n[6], n[7], n[8], n[9])
    }

    // ── 못 읽은 사진 다시 보기(시간 넘음·메모리 넘침·잠깐 못 엶): '본 것'으로 치지 않고 따로 적어 두었다가 훑기가 끝난 뒤 다시 본다 ──

    const val TRIES = 3
    const val LATER_MAX = 1000
    const val LATER_GAP_MS = 60L * 60 * 1000

    /** 사진 번호 → 못 읽은 횟수. */
    class Later(val tries: Map<Long, Int> = emptyMap()) {
        /** 못 읽음. TRIES번째면 목록에서 빼고(포기) true. 목록이 꽉 찼을 때도 포기로 센다. */
        fun fail(id: Long): Pair<Later, Boolean> {
            val n = (tries[id] ?: 0) + 1
            if (n >= TRIES || (id !in tries && tries.size >= LATER_MAX)) return Later(tries - id) to true
            return Later(tries + (id to n)) to false
        }

        fun done(id: Long): Later = if (id in tries) Later(tries - id) else this
        /** 폰에서 지워진 사진은 뺀다. */
        fun only(ids: Set<Long>): Later = if (tries.keys.all { it in ids }) this else Later(tries.filterKeys { it in ids })
    }

    fun encodeLater(l: Later): String = l.tries.entries.joinToString(";") { "${it.key}:${it.value}" }

    fun decodeLater(s: String?): Later {
        val out = LinkedHashMap<Long, Int>()
        for (part in (s ?: "").split(";")) {
            val p = part.split(":")
            val id = p.getOrNull(0)?.toLongOrNull()?.takeIf { it >= 0 } ?: continue
            out[id] = p.getOrNull(1)?.toIntOrNull()?.takeIf { it in 1 until TRIES } ?: continue
        }
        return Later(out)
    }

    // ── 폰에 두는 사본(암호화는 KeystoreBox): 지워도 서버에서 다시 받는다 ──

    private const val MAGIC = 0x50504332 // 'PPC2'

    /** 사본 글자(암호화 전). who = 이 사본의 로그인한 사람 번호. */
    fun pack(who: String, k: PhotoPeopleRules.Known): ByteArray {
        val bytes = ByteArrayOutputStream()
        DataOutputStream(bytes).use { o ->
            fun vecs(list: List<FloatArray>) {
                o.writeInt(list.size)
                for (v in list) { val b = small(v); o.writeShort(b.size); o.write(b) }
            }
            o.writeInt(MAGIC); o.writeUTF(PhotoPeopleRules.MODEL_VER); o.writeUTF(who); o.writeUTF(k.sig); o.writeLong(k.fullAt)
            val ids = k.people.keys + k.added.keys + k.years.keys
            o.writeInt(ids.size)
            for (id in ids) {
                o.writeUTF(id); o.writeBoolean(id in k.mine)
                // 이번에 더한 얼굴은 사본에서 기준이 된다(내가 정한 얼굴이 있는 사람은 더하지 않았다) — 다음 실행이 서버에서 다시 받은 것과 같게.
                vecs((k.people[id] ?: emptyList<FloatArray>()) + (k.added[id] ?: emptyList()))
                val y = k.years[id] ?: emptyMap()
                o.writeInt(y.size)
                for ((year, n) in y) { o.writeInt(year); o.writeInt(n) }
            }
            o.writeInt(k.clusters.size)
            for ((id, list) in k.clusters) { o.writeUTF(id); vecs(list) }
            o.writeInt(k.need.size)
            for (n in k.need) { o.writeUTF(n.id); o.writeLong(n.photo); for (b in n.box) o.writeInt(b); o.writeUTF(n.person ?: "") }
            o.writeInt(k.gaveUp.size)
            for (id in k.gaveUp) o.writeUTF(id)
        }
        return bytes.toByteArray()
    }

    /** 사본 읽기. 다른 사람의 것·다른 모델 판·깨진 것·FULL_MS가 지난 것은 null(서버에서 통째로 다시 받는다). */
    fun unpack(b: ByteArray?, who: String, nowMs: Long): PhotoPeopleRules.Known? {
        if (b == null) return null
        return try {
            DataInputStream(ByteArrayInputStream(b)).use { i ->
                fun size(): Int = i.readInt().also { require(it in 0..200_000) }
                fun vecs(): MutableList<FloatArray> {
                    val out = ArrayList<FloatArray>()
                    repeat(size()) {
                        val v = ByteArray(i.readUnsignedShort().also { n -> require(n in 1..4096) })
                        i.readFully(v)
                        big(v)?.let { out += it }
                    }
                    return out
                }
                if (i.readInt() != MAGIC || i.readUTF() != PhotoPeopleRules.MODEL_VER || i.readUTF() != who) return null
                val k = PhotoPeopleRules.Known()
                k.sig = i.readUTF()
                k.fullAt = i.readLong()
                if (nowMs - k.fullAt !in 0..FULL_MS) return null
                repeat(size()) {
                    val id = i.readUTF()
                    if (i.readBoolean()) k.mine += id
                    vecs().let { if (it.isNotEmpty()) k.people[id] = it }
                    repeat(size()) { val year = i.readInt(); k.years.getOrPut(id) { HashMap() }[year] = i.readInt() }
                }
                repeat(size()) { val id = i.readUTF(); k.clusters[id] = vecs() }
                k.need = List(size()) { Need(i.readUTF(), i.readLong(), IntArray(4) { i.readInt() }, i.readUTF().ifEmpty { null }) }
                repeat(size()) { k.gaveUp += i.readUTF() }
                k
            }
        } catch (_: Exception) {
            null
        }
    }
}
