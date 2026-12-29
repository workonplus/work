package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files
import java.time.Instant
import java.util.Random
import kr.or.kptu.work.PhotoPeopleDriveRules as D
import kr.or.kptu.work.PhotoPeopleRules as P

/** PHOTO-사람 원드라이브(요청 #5404): 무엇을 보고 무엇을 건너뛰나, 어디서 멈추나, 무엇이 폰 밖으로 나가나. 사진·얼굴은 모두 가짜다. */
class PhotoPeopleDriveTest {
    private val ws = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
    private val seoul = PhoneMediaRules.SEOUL

    /** 가짜 원드라이브 사진 하나. t = 서울 시각. */
    private class Pic(val id: String, val at: Instant, val name: String = "$id.jpg", val size: Long = 1000, val approx: Boolean = false, val kind: String = "photo", val shot: Boolean = false) {
        val day: String get() = at.atZone(PhoneMediaRules.SEOUL).toLocalDate().toString()
        val month: String get() = day.take(7)
    }

    private fun at(day: String, time: String = "12:00:00"): Instant = java.time.LocalDateTime.parse("${day}T$time").atZone(seoul).toInstant()
    private fun phone(id: Long, name: String, size: Long, t: Instant) = PhoneMediaRules.Media(id, name, size, t.toEpochMilli(), false, 0, "image/jpeg", 0, 0, 0, false, false)

    /** 가짜 서버 + 폰: 목록·주소·얼굴 표를 흉내 내고 오간 것을 적는다. */
    private inner class World(vararg pics: Pic) : D.Io {
        val pics = pics.toMutableList()
        val looked = ArrayList<String>()
        val rows = LinkedHashSet<String>()
        val edge = ArrayList<String>()
        var reads = 0
        var status = 200
        var busy = false
        var broken = false
        var strange = false
        var full = false
        var stopAfter = Int.MAX_VALUE
        var over = false
        var clock = 1_800_000_000_000L
        val s get() = saved
        var saved = D.State()
        val holder = arrayOfNulls<P.Known>(1)
        private var n = 0
        private val rnd = Random(3)

        override fun call(ask: P.Ask): P.Reply {
            val (url, body) = ask.build(ws)
            assertTrue(url, WidgetRules.allowed(ask.method, url) && WidgetRules.allowedParts(ask.method, url, body, null))
            if (url == D.URL) return edge(body!!)
            if (url == D.fullUrl(ws)) return P.Reply(200, if (full) """[{"id":"x"}]""" else "[]")
            if (ask.method == "GET" && url.contains("select=item_key")) {
                return P.Reply(200, rows.filter { url.contains("%22$it%22") }.joinToString(",", "[", "]") { """{"item_key":"$it"}""" })
            }
            if (ask.method == "GET") { reads++; return P.Reply(200, "[]") }
            if (url == P.FACES_URL) for (o in MiniJson.list(MiniJson.parse(body))!!) {
                val m = MiniJson.obj(o)!!
                assertEquals("onedrive", m["source"])
                rows += m["item_key"] as String
            }
            return P.Reply(201, "")
        }

        private fun edge(body: String): P.Reply {
            edge += body
            if (status != 200) return P.Reply(status, "{}")
            val o = MiniJson.obj(MiniJson.parse(body))!!
            return P.Reply(200, when (o["action"]) {
                "photo-months" -> pics.filter { it.kind == "photo" }.groupingBy { it.month }.eachCount().entries.joinToString(",", "{\"months\":{", "},\"total\":1}") { "\"${it.key}\":${it.value}" }
                "library" -> {
                    val c = MiniJson.obj(o["cursor"])!!
                    val t = Instant.parse(c["t"] as String)
                    val left = pics.filter { it.at < t || (it.at == t && it.id < c["id"] as String) }.sortedWith(compareByDescending<Pic> { it.at }.thenByDescending { it.id })
                    val limit = (o["limit"] as Double).toInt()
                    val page = left.take(limit)
                    val next = if (left.size > limit) """{"t":"${page.last().at}","id":"${page.last().id}"}""" else "null"
                    page.joinToString(",", "{\"items\":[", "],\"next_cursor\":$next}") {
                        """{"id":"${it.id}","name":"${it.name}","taken_at":"${it.at}","approx":${it.approx},"day":"${it.day}","kind":"${it.kind}","screenshot":${it.shot},"size_bytes":${it.size},"width":null,"height":null}"""
                    }
                }
                else -> {
                    val ids = MiniJson.list(o["ids"])!!.map { it as String }
                    val host = if (strange) "x.example.com" else "x.svc.ms"
                    if (busy) """{"urls":{},"failed":{"${ids[0]}":"throttled"},"retry_after":9}"""
                    else if (broken) "{\"urls\":{},\"failed\":{" + ids.joinToString(",") { "\"$it\":\"unavailable\"" } + "}}"
                    else "{\"urls\":{" + ids.joinToString(",") { "\"$it\":\"https://$host/$it\"" } + "},\"failed\":{}}"
                }
            })
        }

        override fun thumb(url: String): D.Thumb = D.Thumb.Got(url.substringAfterLast('/').toByteArray())
        override fun ready() = true
        override fun faces(id: String, day: String, bytes: ByteArray): List<P.Fresh> {
            assertEquals(id, String(bytes))
            looked += id
            return listOf(P.Fresh(0, 0, intArrayOf(1, 2, 3, 4), 0.5f, PhotoFaceRules.unit(FloatArray(128) { rnd.nextFloat() - 0.5f })!!, day, id))
        }
        override fun stop() = looked.size >= stopAfter
        override fun spent() = over
        override fun save(s: D.State, end: Boolean) { if (end) saved = D.decode(D.encode(s)) }
        override fun now() = clock
        override fun newId() = "33333333-0000-4000-8000-%012d".format(++n)

        fun go(vararg phone: PhoneMediaRules.Media, all: Boolean = true): P.End = D.run(D.decode(D.encode(saved)), phone.toList(), all, holder, this)
        fun later() { clock += D.IDLE_MS }
        fun lists() = edge.count { it.contains("\"library\"") }
    }

    @Test
    fun onlyThreeReadRequestsGoToTheDriveFunction() {
        val good = listOf(D.MONTHS_BODY, D.libraryBody("2026-12-31T15:00:00Z", "!", 100), D.urlsBody(listOf("AB!s1.x_-", "C")))
        for (b in good) assertTrue(b, WidgetRules.allowed("POST", D.URL) && WidgetRules.allowedParts("POST", D.URL, b, null))
        val bad = listOf(
            null, "", "[]", "{\"action\":\"photo-delete\",\"id\":\"A\",\"confirm\":true}", "{\"action\":\"disconnect\"}", "{\"action\":\"media-url\",\"id\":\"A\"}",
            good[1].replace("\"sync\":false", "\"sync\":true"), good[1].replace("100", "101"), good[2].replace("face", "large"), good[2].dropLast(1) + ",\"x\":1}",
            "{\"action\":\"photo-urls\",\"size\":\"face\",\"ids\":[]}", "{\"action\":\"photo-urls\",\"size\":\"face\",\"ids\":[1]}",
        )
        for (b in bad) assertFalse("$b", WidgetRules.allowedParts("POST", D.URL, b, null))
        assertFalse(WidgetRules.allowed("GET", D.URL))
        assertFalse(WidgetRules.allowed("POST", D.URL + "?x=1"))
        assertFalse(WidgetRules.allowed("GET", P.seenDriveUrl(ws, listOf("A")).replace("%22A%22", "A),id=in.(B")))
        // 달의 끝은 서울 시각 다음 달 첫 순간.
        assertEquals("2026-12-31T15:00:00Z", D.monthEnd("2026-12"))
    }

    @Test
    fun faceRowsKeepTheRightKeyForEachSource() {
        val v = PhotoFaceRules.unit(FloatArray(128) { it + 1f })!!
        fun row(f: P.Fresh) = P.facesBody(ws, listOf(P.Placed(f, "cluster", null, "33333333-0000-4000-8000-000000000001", null)))
        val drive = row(P.Fresh(0, 0, intArrayOf(1, 2, 3, 4), 0.5f, v, null, "AB!s1"))
        assertTrue(drive.contains("\"source\":\"onedrive\",\"item_key\":\"AB!s1\"") && P.allowedFacesBody(drive))
        val phone = row(P.Fresh(7, 0, intArrayOf(1, 2, 3, 4), 0.5f, v, null))
        assertTrue(phone.contains("\"source\":\"phone\",\"item_key\":\"ms:7\"") && P.allowedFacesBody(phone))
        for (bad in listOf(drive.replace("onedrive", "phone"), phone.replace("\"phone\"", "\"onedrive\""), drive.replace("onedrive", "gdrive"), drive.replace("AB!s1", "A B"))) assertFalse(bad, P.allowedFacesBody(bad))
    }

    @Test
    fun looksAtEveryMonthOnceAndSkipsWhatThePhoneAlreadyHas() {
        val w = World(
            Pic("a", at("2026-12-20")), Pic("b", at("2026-12-01", "00:00:00")), Pic("c", at("2026-11-30", "23:59:49")), Pic("d", at("2012-03-01")),
            Pic("same", at("2026-12-10"), "IMG_1.JPG", 777), Pic("v", at("2026-12-11"), kind = "video"), Pic("shot", at("2026-12-12"), shot = true),
        )
        val mine = phone(5, "img_1.jpg", 777, at("2020-01-01")) // 이름·크기가 같으면 시각이 달라도 같은 사진(웹과 같은 규칙)
        assertEquals(P.End.Finished, w.go(mine))
        assertEquals(listOf("a", "b", "c", "d"), w.looked)
        assertEquals(setOf("a", "b", "c", "d"), w.rows)
        // 폰 1장(같은 사진) + 원드라이브에만 있는 4장. 동영상·화면 갈무리는 세지 않는다.
        assertEquals(5 to 5, D.counted(1, 1, w.s))
        // 다 본 뒤 한 시간 안에는 묻지도 않고, 그 뒤에는 달별 장수만 묻는다.
        val asked = w.edge.size
        w.go(mine)
        assertEquals(asked, w.edge.size)
        w.later(); w.go(mine)
        assertEquals(listOf(D.MONTHS_BODY), w.edge.drop(asked))
        assertEquals(4, w.looked.size)
    }

    @Test
    fun picksUpNewPhotosWithoutReadingTheWholeMonthAgain() {
        val w = World(*Array(300) { Pic("p%03d".format(it), at("2026-12-01").plusSeconds(it * 600L)) })
        assertEquals(P.End.Finished, w.go())
        assertEquals(300, w.looked.size)
        w.pics += Pic("new", at("2026-12-28"))
        w.later()
        val lists = w.lists()
        assertEquals(P.End.Finished, w.go())
        assertEquals(301, w.looked.size)
        assertEquals("한 쪽만", 1, w.lists() - lists)
        // 늦게 올라온 옛 사진은 찾을 때까지 내려간다.
        w.pics += Pic("late", at("2026-12-01", "12:03:00"))
        w.later(); w.go()
        assertEquals("late", w.looked.last())
        assertEquals(302, w.looked.size)
        // 지워진 사진만 있으면 첫 쪽만 보고 끝난다.
        w.pics.removeAll { it.id == "p150" }
        w.later()
        val before = w.lists()
        assertEquals(P.End.Finished, w.go())
        assertEquals(1, w.lists() - before)
    }

    @Test
    fun aBurstIsLookedAtOnceEveryTenSecondsButGuessedTimesAreNotABurst() {
        val w = World(*Array(31) { Pic("b%02d".format(it), at("2026-12-01").plusSeconds(it.toLong())) }, *Array(5) { Pic("u$it", at("2026-11-01"), approx = true) })
        w.go()
        // 0~30초에 31장 → 늦은 것부터 11초마다 하나(30, 19, 8). 올린 때로 어림한 다섯 장은 시각이 같아도 모두 본다.
        assertEquals(listOf("b30", "b19", "b08"), w.looked.filter { it.startsWith("b") })
        assertEquals(5, w.looked.count { it.startsWith("u") })
        assertEquals(36 to 36, D.counted(0, 0, w.s))
    }

    @Test
    fun stopsAndGoesOnWhereItLeftOffWithoutLosingAPhoto() {
        val w = World(*Array(250) { Pic("p%03d".format(it), at("2026-12-01").plusSeconds(it * 60L)) }, Pic("z", at("2025-01-01")))
        w.stopAfter = 130
        assertEquals(P.End.Leftover, w.go())
        assertTrue(w.s.seen.size in 100..130)
        assertEquals("2026-12", w.s.month)
        // 보는 동안 맨 앞에 새 사진이 들어왔다.
        w.pics += Pic("fresh", at("2026-12-28"))
        w.stopAfter = Int.MAX_VALUE
        assertEquals(P.End.Leftover, w.go()) // 장수가 바뀐 달이 있어 바로 이어서
        assertEquals(P.End.Finished, w.go())
        assertEquals(w.pics.map { it.id }.toSet(), w.rows)
    }

    @Test
    fun aPhotoDeletedFromThePhoneIsLookedUpInTheDriveInstead() {
        val w = World(Pic("a", at("2026-12-20"), "x.jpg", 5), Pic("b", at("2026-12-10")))
        val mine = phone(9, "x.jpg", 5, at("2026-12-20"))
        val other = phone(10, "y.jpg", 6, at("2026-12-19"))
        w.go(mine, other)
        assertEquals(listOf("b"), w.looked)
        // 일부 사진만 허용한 폰에서는 안 보이는 것이 지워진 것인지 모른다 → 그대로.
        w.go(other, all = false)
        assertEquals(1, w.looked.size)
        // 한 시간을 기다리지 않고, 목록도 다시 받지 않는다.
        val lists = w.lists()
        assertEquals(P.End.Finished, w.go(other))
        assertEquals(listOf("b", "a"), w.looked)
        assertEquals(lists, w.lists())
        assertEquals(3 to 3, D.counted(1, 1, w.s))
    }

    @Test
    fun aReinstalledAppDoesNotComputeKnownPhotosAgain() {
        val w = World(Pic("a", at("2026-12-20")), Pic("b", at("2026-12-10")))
        w.go()
        w.saved = D.State()
        w.go()
        assertEquals(listOf("a", "b"), w.looked)
        assertEquals(1, w.edge.count { it.contains("photo-urls") })
    }

    @Test
    fun rowLimitAndDailyDataLimitStopTheWork() {
        val w = World(Pic("a", at("2026-12-20")))
        w.full = true
        assertEquals(P.End.Finished, w.go())
        assertTrue(w.s.full && w.edge.isEmpty())
        w.full = false; w.over = true
        assertEquals(P.End.Capped, w.go())
        assertTrue(w.edge.isEmpty())
        w.over = false
        assertEquals(P.End.Finished, w.go())
        assertFalse(w.s.full)
        // 상한 어림: 2만 줄 × (줄+색인 1,194바이트 + 혼자인 묶음 줄 약 170) ≤ 28MB → 422MB + 28MB < 460MB.
        assertTrue(D.FACES_MAX * 1364L <= 28L * 1024 * 1024)
        assertTrue(D.DAY_BYTES < P.DAY_BYTES && P.DAY_BYTES <= 40L * 1024 * 1024)
    }

    @Test
    fun aBusyOrUnconnectedDriveNeverMarksPhotosAsSeen() {
        val w = World(*Array(8) { Pic("p$it", at("2026-12-01").plusSeconds(it * 60L)) })
        w.busy = true
        assertEquals(P.End.Wait, w.go())
        assertEquals(0, w.s.seen.size)
        assertEquals(P.Decision(P.Verdict.Success, true, P.WAIT_MIN), P.decide(P.End.Wait, 0))
        w.busy = false; w.status = 429
        assertEquals(P.End.Wait, w.go())
        w.status = 500
        assertEquals(P.End.SendFailed, w.go())
        // 연결이 없거나(424) 서버가 아직 모르는 크기(400)면 이 일만 쉰다. 사람 묶기 전체를 7일 멈추지 않는다.
        for (code in listOf(424, 400, 403)) {
            w.status = code
            assertEquals(P.End.Finished, w.go())
            val n = w.edge.size
            w.go()
            assertEquals("쉬는 동안 묻지 않는다", n, w.edge.size)
            w.clock += D.REST_MS + 1
        }
        w.status = 200; w.strange = true
        assertEquals(P.End.Finished, w.go())
        assertEquals(0, w.s.seen.size)
        w.clock += D.REST_MS + 1; w.strange = false; w.broken = true
        // 통째로 못 받는 묶음은 두 번 더 해 보고, 그래도 같으면 넘어간다(끝없이 막히지 않게).
        assertEquals(listOf(P.End.Wait, P.End.Wait, P.End.Finished), List(3) { w.go() })
        assertEquals(8, w.s.seen.size)
        assertTrue(w.looked.isEmpty())
    }

    @Test
    fun comparisonFacesAreReadOnceAndReusedByTheNextRun() {
        val w = World(Pic("a", at("2026-12-20")))
        w.go()
        assertEquals(4, w.reads)
        w.pics += Pic("b", at("2026-12-21")); w.later(); w.go()
        assertEquals("다음 실행은 새로 받지 않는다", 4, w.reads)
        // 숨긴 묶음이 그대로면 다시 쓰고, 바뀌었거나 못 물으면 다시 받는다.
        val known = P.Known(hidden = setOf("22222222-0000-4000-8000-000000000001"))
        assertTrue(P.reuse(known) { P.Reply(200, """[{"id":"22222222-0000-4000-8000-000000000001"}]""") })
        assertFalse(P.reuse(known) { P.Reply(200, "[]") })
        assertFalse(P.reuse(known) { P.Reply(P.NETWORK, null) })
    }

    @Test
    fun samePhotoRuleMatchesTheScreen() {
        val t = at("2026-12-20")
        fun item(name: String, size: Long, ms: Long, w: Int = 0, h: Int = 0) = D.Item("x", name, ms, false, "2026-12-20", false, false, size, w, h)
        val p = PhoneMediaRules.Media(1, "A.jpg", 10, t.toEpochMilli(), false, 0, "image/jpeg", 400, 300, 0, false, false)
        val ms = t.toEpochMilli()
        assertTrue(D.sameMedia(p, item("a.JPG", 10, 0)))
        assertTrue(D.sameMedia(p, item("a.jpg", 11, ms + 2000)))
        assertTrue(D.sameMedia(p, item("b.jpg", 10, ms - 2000)))
        assertTrue("돌린 사진", D.sameMedia(p, item("a.jpg", 10, ms, 300, 400)))
        assertFalse(D.sameMedia(p, item("a.jpg", 11, ms + 2001)))
        assertFalse(D.sameMedia(p, item("b.jpg", 11, ms)))
        assertFalse(D.sameMedia(p, item("a.jpg", 10, ms, 400, 299)))
    }

    @Test
    fun progressFileSurvivesAndBrokenFilesStartOver() {
        val dir = Files.createTempDirectory("people").toFile()
        val store = PhotoPeopleDriveStore(File(dir, "s"))
        assertEquals(0, store.read().seen.size)
        val s = D.State().apply { seen += D.print("a"); twins["a"] = D.Twin(3, "2026-12-01"); again["b"] = "2026-12-02"; months["2026-12"] = 4; month = "2026-11"; at = "2026-11-02T00:00:00Z"; atId = "c"; total = 9; full = true }
        store.write(s)
        val r = store.read()
        assertEquals(s.seen, r.seen)
        assertEquals(listOf(3L, "2026-12-02", 4, "2026-11", "c", 9, true), listOf(r.twins["a"]!!.phone, r.again["b"], r.months["2026-12"], r.month, r.atId, r.total, r.full))
        val bytes = D.encode(s)
        assertEquals(0, D.decode(bytes.copyOf(bytes.size - 3)).seen.size)
        assertEquals(0, D.decode(byteArrayOf(1, 2, 3)).seen.size)
        // 폰에 남는 것에 사진 이름·주소·얼굴 숫자값이 없다(번호·날짜·장수뿐).
        val src = File("src/main/java/kr/or/kptu/work/PhotoPeopleDrive.kt").readText()
        val kept = src.substring(src.indexOf("fun encode(s: State)"), src.indexOf("fun decode("))
        for (bad in listOf("name", "url", "vec", "box", "embedding")) assertFalse(bad, kept.contains(bad))
        assertFalse(src.contains("Log."))
        dir.deleteRecursively()
    }

    @Test
    fun theScreenLineCarriesOnlyCounts() {
        assertEquals("people:state:{\"done\":12400,\"total\":34000,\"full\":false}", D.stateMessage(12400, 34000, false))
        assertEquals("처음 묻기 전에는 폰 사진만", 3 to 10, D.counted(3, 10, D.State()))
        assertNull(D.months("{\"months\":{\"2026-13\":1}}"))
        assertNull(D.page("{\"items\":[{\"id\":\"a b\"}]}"))
    }
}
