package kr.or.kptu.work

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.IOException
import java.time.Instant
import java.time.YearMonth
import java.util.Locale
import kotlin.math.abs

/**
 * PHOTO-사람 원드라이브(요청 #5404, 설계 docs/design/photo-people-onedrive.md): 폰 사진 훑기가 끝난 뒤 원드라이브에만 있는 사진의 얼굴을 모은다.
 * 안드로이드 없이 시험하는 규칙과 차례(PhotoPeopleDriveTest).
 * - 목록과 받을 주소는 이미 있는 Edge onedrive-photos(photo-months·library·photo-urls, 작업공간 주인만)에 묻고, 작은 그림은 Microsoft에서 폰으로 바로 받는다.
 *   그림은 서버를 거치지 않고, 원드라이브 토큰은 폰에 오지 않는다. 얼굴 계산은 폰 안에서만 한다.
 * - 달마다: 서버가 센 장수가 '다 본 때'의 장수와 다른 달만 최근부터 본다. 한 번 본 사진은 다시 받지 않는다.
 * - 폰에 있는 같은 사진(sameMedia — 웹 photo-sources-model.mjs와 같은 규칙)은 폰 쪽 얼굴 줄이 이미 있으므로 건너뛴다. 그 사진이 폰에서 지워지면 원드라이브 것을 본다.
 * - 이어 찍은 사진도 모두 본다. 한 장만 보는 규칙(sameScene)은 꺼 두었다(BURST_MS = 0): 건너뛴 사진이 그 사람 화면에 나오지 않는 대가가 있어 사용자가 정할 일이다.
 * - 화면에서 사람을 바꾼 뒤 숫자값이 비어 있는 원드라이브 얼굴은 그 사진을 다시 읽어 채운다(refill).
 * - 상한: 하루 받는 양 DAY_BYTES. 얼굴 줄 상한은 폰 사진과 함께 서버 정리(app_photo_people_trim, 작업공간마다 2만 줄)가 지킨다 — 넘으면 멈추지 않고 오래된 임시 줄부터 지운다.
 * - 못 읽은 사진은 '본 것'으로 끝내지 않고 따로 적어 다 본 뒤 3번까지 다시 본다(폰 사진과 같은 규칙, PhotoPeopleSmall.TRIES).
 * - 폰에 남기는 것(State)은 이 폰의 작업 위치뿐이다(본 사진 번호의 지문·달별 장수·폰 사진과의 짝). 얼굴 숫자값·상자·그림·주소·이름은 남기지 않고 로그에도 내지 않는다.
 */
object PhotoPeopleDriveRules {
    const val URL = WidgetRules.SUPABASE + "/functions/v1/onedrive-photos"
    const val SOURCE = "onedrive"

    /** 목록 한 쪽(서버 상한 200)·주소 한 번에 받는 수(서버 PHOTO_URLS_MAX)·그림 크기 이름(서버 SIZES.large = 긴 변 1600 — 사진 화면이 이미 쓰는 크기). 세로 사진이면 폭의 약 7%인 얼굴까지 80화소가 된다. */
    const val PAGE = 100
    const val URLS = 20
    const val SIZE = "large"
    const val THUMB_BYTES = 4L * 1024 * 1024

    /** 이만큼 안에 이어 찍은 사진은 한 장면으로 보고 한 장만 본다(앞서 본 사진과의 차이). 0 = 끔, 모두 본다. */
    const val BURST_MS = 0L

    fun sameScene(last: Long?, at: Long, window: Long = BURST_MS): Boolean = window > 0 && last != null && abs(last - at) <= window

    /** 다시 만들기: 내가 정한 얼굴의 기준이 이만큼 있으면 충분하다(서버 app_photo_people_known과 같은 값). 충분한 사람을 주소에 적는 상한. */
    const val REFILL_KEEP = 5
    const val FULL_MAX = 100

    const val SAME_MS = 2_000L

    /** 서버에서 하루에 받는 양(목록·주소 글). 그림은 Microsoft에서 오므로 세지 않는다. 사람 묶기 전체 안전선(PhotoPeopleRules.DAY_BYTES)의 절반 — 폰 새 사진 몫을 남긴다. */
    const val DAY_BYTES = 10L * 1024 * 1024

    /** 다 본 뒤 달별 장수를 다시 묻는 간격, 연결이 없거나 서버가 모르는 요청일 때 쉬는 시간. */
    const val IDLE_MS = 60L * 60 * 1000
    const val REST_MS = 6L * 60 * 60 * 1000

    /** 한 묶음이 통째로 안 받아지면(잠깐 장애) 이만큼까지 다시 해 보고, 그래도 같으면 못 받는 사진으로 보고 넘어간다. */
    const val TRIES = 3

    private val ID = Regex("^[A-Za-z0-9!_.-]{1,200}$")
    private val MONTH = Regex("^\\d{4}-(0[1-9]|1[0-2])$")
    private val DAY = Regex("^\\d{4}-\\d{2}-\\d{2}$")

    fun isId(id: String?): Boolean = id != null && ID.matches(id)

    // ── 서버 요청 모양(위젯 세션이 이 주소로는 이 세 모양만 보낸다) ──

    const val MONTHS_BODY = "{\"action\":\"photo-months\"}"

    /** before(찍은 시각 글)와 id보다 앞서 찍은 사진부터 limit장, 최근 먼저. sync:false = 서버가 Microsoft를 기다리지 않고 색인으로만 답한다. */
    fun libraryBody(before: String, id: String, limit: Int): String {
        require(isTime(before) && isId(id) && limit in 1..PAGE)
        return "{\"action\":\"library\",\"sync\":false,\"limit\":$limit,\"cursor\":{\"t\":\"$before\",\"id\":\"$id\"}}"
    }

    fun urlsBody(ids: List<String>): String {
        require(ids.size in 1..URLS && ids.all(::isId))
        return "{\"action\":\"photo-urls\",\"size\":\"$SIZE\",\"ids\":[" + ids.joinToString(",") { "\"$it\"" } + "]}"
    }

    fun allowedBody(body: String?): Boolean {
        if (body == MONTHS_BODY) return true
        val o = MiniJson.obj(MiniJson.parse(body)) ?: return false
        return try {
            when (o["action"]) {
                "library" -> {
                    val c = MiniJson.obj(o["cursor"])!!
                    body == libraryBody(MiniJson.str(c["t"])!!, MiniJson.str(c["id"])!!, MiniJson.num(o["limit"])!!.toInt())
                }
                "photo-urls" -> body == urlsBody(MiniJson.list(o["ids"])!!.map { it as String })
                else -> false
            }
        } catch (_: RuntimeException) {
            false
        }
    }

    private fun isTime(s: String): Boolean = s.length <= 40 && msOf(s) != null

    private fun msOf(s: String?): Long? = try { if (s == null) null else Instant.parse(s).toEpochMilli() } catch (_: Exception) { null }

    /** 그 달의 맨 뒤(다음 달 첫 순간, 서울). 이 시각에 찍은 사진은 다음 달 것이라 들지 않는다('!'는 가장 앞선 id). */
    fun monthEnd(month: String): String = YearMonth.parse(month).plusMonths(1).atDay(1).atStartOfDay(PhoneMediaRules.SEOUL).toInstant().toString()

    // ── 답 읽기 ──

    class Item(
        val id: String, val name: String, val takenMs: Long, val approx: Boolean, val day: String,
        val video: Boolean, val shot: Boolean, val size: Long, val width: Int, val height: Int,
    )

    class Page(val items: List<Item>, val nextAt: String?, val nextId: String?)

    /** 달 → 사진 장수(동영상 뺌). 모양이 틀리면 null. */
    fun months(body: String?): Map<String, Int>? {
        val m = MiniJson.obj(MiniJson.obj(MiniJson.parse(body))?.get("months")) ?: return null
        val out = HashMap<String, Int>()
        for ((k, v) in m) {
            val n = MiniJson.num(v)?.toInt() ?: return null
            if (!MONTH.matches(k) || n < 0) return null
            if (n > 0) out[k] = n
        }
        return out
    }

    fun page(body: String?): Page? {
        val o = MiniJson.obj(MiniJson.parse(body)) ?: return null
        val list = MiniJson.list(o["items"]) ?: return null
        val items = ArrayList<Item>(list.size)
        for (x in list) {
            val m = MiniJson.obj(x) ?: return null
            val id = MiniJson.str(m["id"])
            val day = MiniJson.str(m["day"])
            val ms = msOf(MiniJson.str(m["taken_at"]))
            if (!isId(id) || day == null || !DAY.matches(day) || ms == null) return null
            fun n(k: String): Long = MiniJson.num(m[k])?.toLong() ?: 0L
            items += Item(id!!, MiniJson.str(m["name"]) ?: "", ms, m["approx"] == true, day, m["kind"] == "video", m["screenshot"] == true, n("size_bytes"), n("width").toInt(), n("height").toInt())
        }
        val c = MiniJson.obj(o["next_cursor"]) ?: return Page(items, null, null)
        val t = MiniJson.str(c["t"])
        val id = MiniJson.str(c["id"])
        return if (t == null || !isTime(t) || !isId(id)) null else Page(items, t, id)
    }

    /** 주소 답: 받을 수 있는 주소와 그 밖의 까닭. busy = 요청이 많다고 한 사진이 있음, strange = 모르는 곳의 주소(따라가지 않는다). */
    class Urls(val urls: Map<String, String>, val busy: Boolean, val broken: Int, val strange: Int)

    fun urls(body: String?): Urls? {
        val o = MiniJson.obj(MiniJson.parse(body)) ?: return null
        val got = MiniJson.obj(o["urls"]) ?: return null
        val failed = MiniJson.obj(o["failed"]) ?: return null
        val ok = got.mapNotNull { (id, u) -> MiniJson.str(u)?.takeIf(BackDownRules::isDirectUrl)?.let { id to it } }.toMap()
        return Urls(ok, failed.values.any { it == "throttled" }, failed.values.count { it == "unavailable" }, got.size - ok.size)
    }

    /** 숫자값이 빈 원드라이브 얼굴 하나와 그 사진 번호·찍은 날. */
    class Empty(val need: PhotoPeopleSmall.Need, val photo: String, val day: String?)

    /** 빈 얼굴 답. 모양이 틀리면 null, 깨진 줄은 그 줄만 건너뛴다. */
    fun empties(body: String?): List<Empty>? {
        val list = MiniJson.list(MiniJson.parse(body)) ?: return null
        return list.mapNotNull { x ->
            val m = MiniJson.obj(x) ?: return null
            fun uuid(k: String) = MiniJson.str(m[k])?.lowercase(Locale.ROOT)?.takeIf(PhotoPeopleRules::isId)
            val id = uuid("id")
            val photo = MiniJson.str(m["item_key"])
            val box = MiniJson.list(m["box"])?.mapNotNull { MiniJson.num(it)?.toInt() }
            if (id == null || photo == null || !isId(photo) || box?.size != 4) null
            else Empty(PhotoPeopleSmall.Need(id, 0L, box.toIntArray(), uuid("person_id")), photo, MiniJson.str(m["taken_day"])?.takeIf(DAY::matches))
        }
    }

    // ── 폰에 있는 같은 사진(app/photo-sources-model.mjs sameMedia와 같은 규칙) ──

    fun sameMedia(p: PhoneMediaRules.Media, d: Item): Boolean {
        if (p.video != d.video) return false
        val known = p.width > 0 && p.height > 0 && d.width > 0 && d.height > 0
        if (known && !((p.width == d.width && p.height == d.height) || (p.width == d.height && p.height == d.width))) return false
        val close = abs(p.takenMs - d.takenMs) <= SAME_MS
        val size = p.size > 0 && p.size == d.size
        val name = lower(p.name).let { it.isNotEmpty() && it == lower(d.name) }
        return (name && (size || close)) || (size && close)
    }

    private fun lower(s: String): String = s.trim().lowercase(Locale.ROOT)

    /** 폰 사진 찾기표(크기·이름으로 후보만 좁힌다). 얼굴을 이미 훑은 폰 사진 목록으로 만든다. */
    class Phone(list: List<PhoneMediaRules.Media>) {
        private val bySize = list.filter { it.size > 0 }.groupBy { it.size }
        private val byName = list.groupBy { lower(it.name) }
        fun twin(d: Item): Long? = (bySize[d.size].orEmpty() + byName[lower(d.name)].orEmpty()).firstOrNull { sameMedia(it, d) }?.id
    }

    // ── 이 폰의 작업 위치 ──

    class Twin(val phone: Long, val day: String)

    /** 못 읽은 사진: 찍은 날과 못 읽은 횟수. */
    class Miss(val day: String, val tries: Int)

    class State {
        /** 본 사진 번호의 지문. */
        val seen = HashSet<Long>()
        /** 폰 사진과 같아 건너뛴 원드라이브 사진 → 그 폰 사진. */
        val twins = LinkedHashMap<String, Twin>()
        /** 짝이던 폰 사진이 지워져 이제 봐야 하는 원드라이브 사진 → 찍은 날. */
        val again = LinkedHashMap<String, String>()
        /** 다 본 달 → 그때 서버가 센 장수. */
        val months = HashMap<String, Int>()
        /** 보던 달의 자리와, 그 달을 보기 시작할 때의 장수. */
        var month: String? = null
        var monthCount = 0
        var at: String? = null
        var atId: String? = null
        /** 본 것 가운데 화면 갈무리(얼굴을 찾지 않음). */
        var shots = 0
        var total = 0
        var done = false
        var checkedMs = 0L
        var restUntilMs = 0L
        var tries = 0
        /** 못 읽은 원드라이브 사진(다 본 뒤 다시 본다)과 마지막으로 다시 본 때. */
        val later = LinkedHashMap<String, Miss>()
        var laterMs = 0L
        /** 빈 숫자값을 다 채운 때의 서버 표시(화면이 사람을 바꾸면 달라진다). */
        var filledSig: String? = null
        /** 버린 까닭별 개수(숫자만). */
        var tally = PhotoPeopleSmall.Tally()

        /** 못 읽음. 세 번째면 포기하고 센다. */
        fun miss(id: String, day: String) {
            val n = (later[id]?.tries ?: 0) + 1
            if (n >= PhotoPeopleSmall.TRIES || (id !in later && later.size >= PhotoPeopleSmall.LATER_MAX)) {
                later.remove(id)
                tally = tally.copy(lost = tally.lost + 1)
            } else later[id] = Miss(day, n)
        }
    }

    /** 사진 번호의 지문(FNV-1a 64비트). */
    fun print(id: String): Long {
        var h = -3750763034362895579L
        for (c in id) h = (h xor c.code.toLong()) * 1099511628211L
        return h
    }

    private const val FORM = 2

    fun encode(s: State): ByteArray {
        val out = ByteArrayOutputStream(64 + s.seen.size * 8)
        DataOutputStream(out).use { o ->
            fun text(v: String?) = o.writeUTF(v ?: "")
            o.writeInt(FORM)
            o.writeInt(PhotoPeopleRules.SCAN)
            o.writeInt(s.seen.size); for (v in s.seen) o.writeLong(v)
            o.writeInt(s.twins.size); for ((k, v) in s.twins) { text(k); o.writeLong(v.phone); text(v.day) }
            o.writeInt(s.again.size); for ((k, v) in s.again) { text(k); text(v) }
            o.writeInt(s.months.size); for ((k, v) in s.months) { text(k); o.writeInt(v) }
            text(s.month); o.writeInt(s.monthCount); text(s.at); text(s.atId)
            o.writeInt(s.shots); o.writeInt(s.total); o.writeBoolean(s.done); o.writeLong(s.checkedMs); o.writeLong(s.restUntilMs); o.writeInt(s.tries)
            o.writeInt(s.later.size); for ((k, v) in s.later) { text(k); text(v.day); o.writeInt(v.tries) }
            o.writeLong(s.laterMs); text(s.filledSig); text(PhotoPeopleSmall.encodeTally(s.tally))
        }
        return out.toByteArray()
    }

    /** 없거나 깨졌거나 훑기 판이 다르면 처음부터(얼굴 줄이 이미 있는 사진은 서버에 물어 다시 계산하지 않는다). */
    fun decode(bytes: ByteArray?): State {
        if (bytes == null) return State()
        return try {
            DataInputStream(ByteArrayInputStream(bytes)).use { i ->
                if (i.readInt() != FORM || i.readInt() != PhotoPeopleRules.SCAN) return State()
                val s = State()
                fun text(): String? = i.readUTF().ifEmpty { null }
                repeat(i.readInt()) { s.seen += i.readLong() }
                repeat(i.readInt()) { s.twins[i.readUTF()] = Twin(i.readLong(), i.readUTF()) }
                repeat(i.readInt()) { s.again[i.readUTF()] = i.readUTF() }
                repeat(i.readInt()) { s.months[i.readUTF()] = i.readInt() }
                s.month = text(); s.monthCount = i.readInt(); s.at = text(); s.atId = text()
                s.shots = i.readInt(); s.total = i.readInt(); s.done = i.readBoolean(); s.checkedMs = i.readLong(); s.restUntilMs = i.readLong(); s.tries = i.readInt()
                repeat(i.readInt()) { s.later[i.readUTF()] = Miss(i.readUTF(), i.readInt()) }
                s.laterMs = i.readLong(); s.filledSig = text(); s.tally = PhotoPeopleSmall.decodeTally(i.readUTF())
                s
            }
        } catch (_: IOException) {
            State()
        }
    }

    /** 본 사진 / 모든 사진. 폰과 원드라이브에 다 있는 사진은 한 번만 세고, 화면 갈무리는 세지 않는다. */
    fun counted(phoneDone: Int, phoneTotal: Int, s: State): Pair<Int, Int> {
        val seen = minOf(s.seen.size, s.total)
        val out = s.twins.size + s.shots
        val total = phoneTotal + (s.total - out).coerceAtLeast(0)
        return (phoneDone + (seen - out - s.again.size).coerceAtLeast(0)).coerceAtMost(total) to total
    }

    const val STATE = "people:state"
    const val NONE_MESSAGE = "$STATE:none"

    fun stateMessage(done: Int, total: Int): String = "$STATE:{\"done\":$done,\"total\":$total}"

    // ── 한 번 도는 차례 ──

    sealed class Thumb {
        class Got(val bytes: ByteArray) : Thumb()
        /** 그림을 못 줌(지워짐·모르는 형식·너무 큼). */
        object Gone : Thumb()
        object Network : Thumb()
    }

    /** 그림 한 장을 본 결과: 찾은 얼굴 수, 버린 까닭별 개수, 쓸 얼굴들. */
    class Look(val found: Int, val skips: Map<PhotoFaceRules.Skip, Int>, val faces: List<PhotoPeopleRules.Fresh>)

    interface Io {
        /** 얼굴 표 요청(PhotoPeopleRules)과 원드라이브 요청(이 파일)을 보내는 한 길. */
        fun call(ask: PhotoPeopleRules.Ask): PhotoPeopleRules.Reply
        fun thumb(url: String): Thumb
        /** 얼굴 찾기 모델을 열 수 있나. */
        fun ready(): Boolean
        /** 받은 그림의 얼굴들(폰 안에서 계산). 이번에 못 읽었으면(시간·메모리) null. */
        fun faces(id: String, day: String, bytes: ByteArray): Look?
        /** 지금 읽는 사진 적기(null = 없음)와, 앞 실행이 읽다가 앱째 죽은 사진. 같은 사진에서 끝없이 죽지 않게. */
        fun reading(mark: String?)
        fun wasReading(): String?
        /** 얼굴 줄을 올리기 직전(폰의 견주기 사본이 서버보다 뒤처질 수 있음을 적는다). */
        fun uploading()
        /** 이번 몫의 시간이 끝났거나 작업이 멈춤. */
        fun stop(): Boolean
        /** 오늘 받을 양을 다 씀. */
        fun spent(): Boolean
        /** 작업 위치 적기. end = 이번 실행의 끝(중간에는 드문드문 적어도 된다 — 잃은 몫은 다시 볼 뿐이다). */
        fun save(s: State, end: Boolean)
        fun now(): Long
        fun newId(): String
    }

    /** 짝이던 폰 사진이 지워졌으면 원드라이브 사진을 볼 차례에 넣는다. 폰 사진을 다 볼 수 있을 때만(일부만 허용이면 없는 것으로 보일 수 있음). */
    fun untwin(s: State, phoneIds: Set<Long>) {
        if (phoneIds.isEmpty()) return
        val gone = s.twins.filterValues { it.phone !in phoneIds }
        for ((id, t) in gone) { s.twins.remove(id); s.again[id] = t.day }
    }

    fun run(s: State, phone: List<PhoneMediaRules.Media>, allPhone: Boolean, holder: Array<PhotoPeopleRules.Known?>, io: Io): PhotoPeopleRules.End =
        try { Walk(s, Phone(phone), holder, io).run(if (allPhone) phone.mapTo(HashSet()) { it.id } else emptySet()) } finally { io.save(s, true) }

    private class Walk(val s: State, val phone: Phone, val holder: Array<PhotoPeopleRules.Known?>, val io: Io) {
        /** 바로 앞에서 얼굴을 찾아본 사진의 찍은 때(이어 찍은 사진 거르기). */
        private var last: Long? = null

        fun run(phoneIds: Set<Long>): PhotoPeopleRules.End {
            val now = io.now()
            if (s.restUntilMs > now && s.restUntilMs - now <= REST_MS) return PhotoPeopleRules.End.Finished
            untwin(s, phoneIds)
            io.wasReading()?.split(' ')?.let { if (it.size == 2 && isId(it[0]) && DAY.matches(it[1])) s.miss(it[0], it[1]) }
            io.reading(null)
            if (!io.spent()) refill()?.let { return it }
            if (s.done && s.again.isEmpty() && now - s.checkedMs in 0 until IDLE_MS) return PhotoPeopleRules.End.Finished
            if (io.spent()) return PhotoPeopleRules.End.Capped
            while (s.again.isNotEmpty()) {
                pause()?.let { return it }
                val part = s.again.entries.take(URLS).map { it.key to it.value }
                look(part)?.let { return it }
                for ((id, _) in part) s.again.remove(id)
            }
            val (counts, end) = ask(MONTHS_BODY, ::months)
            if (counts == null) return end!!
            s.total = counts.values.sum()
            s.months.keys.retainAll(counts.keys)
            for ((month, count) in counts.entries.filter { s.months[it.key] != it.value }.sortedByDescending { it.key }) {
                one(month, count)?.let { return it }
            }
            s.checkedMs = io.now()
            s.done = counts.all { s.months[it.key] == it.value }
            // 보는 사이 장수가 바뀐 달이 있으면 바로 이어 다시 본다.
            if (!s.done) return PhotoPeopleRules.End.Leftover
            // 다 봤으면 못 읽었던 사진(한 시간 넘게 띄워).
            if (s.later.isNotEmpty() && io.now() - s.laterMs !in 0 until PhotoPeopleSmall.LATER_GAP_MS) {
                s.laterMs = io.now()
                for (part in s.later.map { it.key to it.value.day }.chunked(URLS)) {
                    pause()?.let { return it }
                    look(part, retry = true)?.let { return it }
                }
            }
            return PhotoPeopleRules.End.Finished
        }

        /**
         * 숫자값이 빈 원드라이브 얼굴 채우기: 화면이 뺀 얼굴(자리 없음)과, 내가 정했지만 기준이 모자란 사람의 얼굴. 그 사진을 다시 받아 같은 자리의 얼굴에서 만든다.
         * 화면이 사람을 바꾼 때(서버 표시가 달라짐)만 묻는다. 다시 못 찾은 얼굴은 폰 사진과 같이 끝낸다(PhotoPeopleRules.fill).
         */
        private fun refill(): PhotoPeopleRules.End? {
            val known = holder[0] ?: return null
            val sig = known.sig
            if (sig.isEmpty() || sig == s.filledSig) return null
            val have = HashMap<String, Int>()
            for (id in known.mine) have[id] = known.people[id]?.size ?: 0
            val tried = HashSet<String>()
            while (true) {
                pause()?.let { return it }
                val list = ArrayList<Empty>()
                for (url in listOf<(String) -> String>(
                    { PhotoPeopleRules.looseDriveUrl(it) },
                    { ws -> PhotoPeopleRules.mineDriveUrl(ws, have.filterValues { it >= REFILL_KEEP }.keys.sorted().take(FULL_MAX)) },
                )) {
                    val r = io.call(PhotoPeopleRules.Ask("GET", null) { url(it) to null })
                    PhotoPeopleRules.sent(r).let { if (it != PhotoPeopleRules.Sent.Ok) return PhotoPeopleRules.endOf(it) }
                    list += empties(r.body) ?: return PhotoPeopleRules.End.SendFailed
                }
                val want = HashMap(have)
                val need = list.filter { e ->
                    val p = e.need.person
                    e.need.id !in tried && e.need.id !in known.gaveUp && (p == null || (want[p] ?: 0) < REFILL_KEEP).also { if (it && p != null) want.merge(p, 1, Int::plus) }
                }
                if (need.isEmpty()) { s.filledSig = sig; return null }
                val part = need.groupBy { it.photo }.entries.take(URLS)
                if (!io.ready()) return PhotoPeopleRules.End.ModelFailed
                val (u, end) = ask(urlsBody(part.map { it.key }), ::urls)
                if (u == null) return end!!
                if (u.busy) return PhotoPeopleRules.End.Wait
                if (u.strange > 0 && u.urls.isEmpty()) return rest()
                val got = ArrayList<PhotoPeopleRules.Filled>()
                for ((photo, faces) in part) {
                    if (io.stop()) return PhotoPeopleRules.End.Leftover
                    var look: Look? = null
                    // 읽다가 앱이 죽었거나 못 읽은 사진은 다시 열지 않는다.
                    if (photo !in s.later) when (val t = u.urls[photo]?.let(io::thumb)) {
                        is Thumb.Got -> {
                            val day = faces[0].day
                            if (day != null) io.reading("$photo $day")
                            look = io.faces(photo, day ?: "", t.bytes)
                            io.reading(null)
                            if (look == null && io.stop()) return PhotoPeopleRules.End.Leftover
                        }
                        Thumb.Network -> return PhotoPeopleRules.End.SendFailed
                        else -> Unit
                    }
                    for (e in faces) {
                        val vec = look?.faces?.firstOrNull { PhotoPeopleSmall.sameFace(it.box, e.need.box) }?.vec
                        got += PhotoPeopleRules.Filled(e.need, vec)
                        tried += e.need.id
                        if (vec != null) e.need.person?.let { have.merge(it, 1, Int::plus) }
                    }
                }
                io.uploading()
                val sent = PhotoPeopleRules.fill(got, holder, io::newId, io::call)
                if (sent != PhotoPeopleRules.Sent.Ok) return PhotoPeopleRules.endOf(sent)
            }
        }

        private fun pause(): PhotoPeopleRules.End? = when {
            io.stop() -> PhotoPeopleRules.End.Leftover
            io.spent() -> PhotoPeopleRules.End.Capped
            else -> null
        }

        /** 한 달. 처음 보는 달은 끝까지, 다 봤던 달은 늘어난 만큼 찾을 때까지만(새 사진은 보통 맨 앞에 있다). */
        private fun one(month: String, count: Int): PhotoPeopleRules.End? {
            val before = s.months[month]
            if (s.month != month) { s.month = month; s.monthCount = count; s.at = null; s.atId = null }
            val want = count - (before ?: 0)
            var found = 0
            while (true) {
                pause()?.let { return it }
                val limit = if (before == null) PAGE else (want + 10).coerceIn(20, PAGE)
                val (page, end) = ask(libraryBody(s.at ?: monthEnd(month), s.atId ?: "!", limit), ::page)
                if (page == null) return end!!
                val mine = page.items.takeWhile { it.day >= month }
                val old = mine.any { !it.video && print(it.id) in s.seen }
                val (n, stop) = rows(mine)
                if (stop != null) return stop
                found += n
                if (page.nextAt == null || mine.size < page.items.size || (before != null && old && found >= want)) break
                s.at = page.nextAt; s.atId = page.nextId
            }
            s.months[month] = s.monthCount
            s.month = null; s.at = null; s.atId = null
            return null
        }

        /** 목록 한 쪽: 거를 것은 거르고 남은 사진을 URLS장씩 본다. 본 것으로 적는 것은 그 묶음이 서버에 올라간 뒤다. 답 = 새로 본 사진 수, 멈출 까닭. */
        private fun rows(items: List<Item>): Pair<Int, PhotoPeopleRules.End?> {
            val marks = LinkedHashMap<Long, Pair<Item, Long?>>()
            val part = ArrayList<Pair<String, String>>()
            var n = 0
            fun flush(): PhotoPeopleRules.End? {
                if (part.isNotEmpty()) { pause()?.let { return it }; look(part)?.let { return it } }
                for ((h, v) in marks) {
                    s.seen += h
                    if (v.first.shot) s.shots++ else v.second?.let { s.twins[v.first.id] = Twin(it, v.first.day) }
                }
                n += marks.size
                marks.clear(); part.clear()
                io.save(s, false)
                return null
            }
            for (d in items) {
                val h = print(d.id)
                if (d.video || h in s.seen || h in marks) continue
                val twin = if (d.shot) null else phone.twin(d)
                marks[h] = d to twin
                if (d.shot || twin != null) continue
                if (!d.approx) {
                    if (sameScene(last, d.takenMs)) continue
                    last = d.takenMs
                }
                part += d.id to d.day
                if (part.size == URLS) flush()?.let { return n to it }
            }
            val end = flush()
            return n to end
        }

        /** 사진 URLS장까지: 주소 → 작은 그림(Microsoft에서 바로) → 얼굴(폰 안) → 얼굴 줄 올리기. null = 끝냄. */
        private fun look(part: List<Pair<String, String>>, retry: Boolean = false): PhotoPeopleRules.End? {
            // 얼굴 줄이 이미 있는 사진(앱을 다시 깔아 작업 위치를 잃음)은 다시 받지 않는다.
            val had = io.call(PhotoPeopleRules.Ask("GET", null) { PhotoPeopleRules.seenDriveUrl(it, part.map { p -> p.first }) to null })
            PhotoPeopleRules.sent(had).let { if (it != PhotoPeopleRules.Sent.Ok) return PhotoPeopleRules.endOf(it) }
            val seen = PhotoPeopleRules.seenDriveIds(had.body) ?: return PhotoPeopleRules.End.SendFailed
            for (id in seen) s.later.remove(id)
            // 전에 못 읽은 사진은 처음 훑을 때 건너뛰고 맨 뒤에 다시 본다.
            val left = part.filter { it.first !in seen && (retry || it.first !in s.later) }
            if (left.isEmpty()) return null
            if (!io.ready()) return PhotoPeopleRules.End.ModelFailed
            val (u, end) = ask(urlsBody(left.map { it.first }), ::urls)
            if (u == null) return end!!
            if (u.busy) return PhotoPeopleRules.End.Wait
            // 모르는 곳의 주소만 온다(Microsoft가 배달 주소를 바꿈): 본 것으로 치지 않고 쉰다 — 앱을 고쳐야 한다.
            if (u.strange > 0 && u.urls.isEmpty()) return rest()
            val faces = ArrayList<PhotoPeopleRules.Fresh>()
            var tally = s.tally
            var bad = u.broken
            val opened = HashSet<String>()
            for ((id, day) in left) {
                val url = u.urls[id] ?: continue
                if (io.stop()) return PhotoPeopleRules.End.Leftover
                when (val t = io.thumb(url)) {
                    is Thumb.Got -> {
                        opened += id
                        io.reading("$id $day")
                        val r = io.faces(id, day, t.bytes)
                        io.reading(null)
                        if (r == null) {
                            if (io.stop()) return PhotoPeopleRules.End.Leftover // 작업이 멈춘 것: 못 읽은 것으로 세지 않는다
                            s.miss(id, day)
                            tally = tally.copy(lost = s.tally.lost)
                        } else {
                            s.later.remove(id)
                            faces += r.faces
                            tally = tally.plus(r.found, r.faces.size, r.skips)
                        }
                    }
                    Thumb.Gone -> bad++
                    Thumb.Network -> return PhotoPeopleRules.End.SendFailed
                }
            }
            if (bad == left.size && bad >= 5 && ++s.tries < TRIES) return PhotoPeopleRules.End.Wait
            s.tries = 0
            if (faces.isNotEmpty()) io.uploading()
            val sent = PhotoPeopleRules.upload(faces, holder, io::newId, io::call)
            if (sent != PhotoPeopleRules.Sent.Ok) return PhotoPeopleRules.endOf(sent)
            // 다시 볼 때 그림조차 못 받은 사진(지워짐 등)도 못 읽은 것으로 세어, 끝없이 다시 묻지 않는다.
            if (retry) for ((id, day) in left) if (id !in opened) s.miss(id, day)
            s.tally = tally.copy(lost = s.tally.lost)
            return null
        }

        private fun rest(): PhotoPeopleRules.End { s.restUntilMs = io.now() + REST_MS; return PhotoPeopleRules.End.Finished }

        /** 원드라이브 요청 하나. 실패하면 답 대신 멈출 까닭을 준다. 연결 없음·모르는 요청은 사람 묶기 전체를 멈추지 않고 이 일만 쉰다. */
        private fun <T : Any> ask(body: String, read: (String?) -> T?): Pair<T?, PhotoPeopleRules.End?> {
            val r = io.call(PhotoPeopleRules.Ask("POST", null, slow = true) { URL to body })
            val end = when (r.status) {
                in 200..299 -> read(r.body)?.let { return it to null } ?: PhotoPeopleRules.End.SendFailed
                PhotoPeopleRules.SIGNED_OUT, 401 -> PhotoPeopleRules.End.SignedOut
                409, 429, 503 -> PhotoPeopleRules.End.Wait
                400, 403, 404, 424 -> rest()
                else -> PhotoPeopleRules.End.SendFailed
            }
            return null to end
        }
    }
}

/** 작업 위치 파일(앱 전용·백업에서 빠지는 폴더). 다 쓴 뒤 이름을 바꿔, 쓰다 꺼져도 앞 것이 남는다. */
class PhotoPeopleDriveStore(private val file: File) {
    fun read(): PhotoPeopleDriveRules.State = PhotoPeopleDriveRules.decode(try { if (file.isFile) file.readBytes() else null } catch (_: IOException) { null })

    fun write(s: PhotoPeopleDriveRules.State) {
        val temp = File(file.path + ".tmp")
        temp.writeBytes(PhotoPeopleDriveRules.encode(s))
        if (!temp.renameTo(file)) throw IOException("rename")
    }
}
