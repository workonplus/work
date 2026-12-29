package kr.or.kptu.work

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.util.Base64
import kotlin.math.abs
import kotlin.random.Random

/**
 * PHOTO-사람 작은 저장·작은 얼굴(요청 #5404, 설계 docs/design/photo-people-small.md). 합성 숫자값·지어낸 번호만 쓴다.
 */
class PhotoPeopleSmallTest {
    private val rnd = Random(41)
    private val ws = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
    private val who = "55555555-0000-4000-8000-000000000001"
    private val personA = "11111111-0000-4000-8000-00000000000a"
    private val personB = "11111111-0000-4000-8000-00000000000b"
    private val clusterC = "22222222-0000-4000-8000-00000000000c"
    private val clusterD = "2222dddd-0000-4000-8000-00000000000d"
    private val faceX = "44444444-0000-4000-8000-00000000000a"
    private val faceY = "44444444-0000-4000-8000-00000000000b"
    private val faceZ = "44444444-0000-4000-8000-00000000000c"
    private val sig1 = "1".repeat(32)
    private val sig2 = "2".repeat(32)
    private var nextId = 0

    private fun newId(): String = "33333333-0000-4000-8000-%012d".format(++nextId)
    private fun center(): FloatArray = PhotoFaceRules.unit(FloatArray(128) { rnd.nextFloat() * 2f - 1f })!!
    private fun near(c: FloatArray, noise: Float = 0.03f): FloatArray = PhotoFaceRules.unit(FloatArray(c.size) { c[it] + (rnd.nextFloat() * 2f - 1f) * noise })!!
    private fun fresh(id: Long, v: FloatArray, no: Int = 0, box: IntArray = intArrayOf(100, 200, 300, 400), day: String? = "2026-12-01") = PhotoPeopleRules.Fresh(id, no, box, 0.5f, v, day)
    private fun b64(v: FloatArray) = Base64.getEncoder().encodeToString(PhotoPeopleSmall.small(v))
    private fun reply(status: Int, body: String? = "") = PhotoPeopleRules.Reply(status, body)

    // ── 작은 얼굴 ──

    private fun face(x: Float, y: Float, w: Float, yaw: Float = 0f) = PhotoFaceRules.Found(
        x, y, w, w, yaw, 0f,
        PhotoFaceRules.Pt(x + w * .7f, y + w * .4f), PhotoFaceRules.Pt(x + w * .3f, y + w * .4f), PhotoFaceRules.Pt(x + w * .5f, y + w * .6f),
        PhotoFaceRules.Pt(x + w * .65f, y + w * .8f), PhotoFaceRules.Pt(x + w * .35f, y + w * .8f),
    )

    @Test
    fun facesInGroupAndFullBodyPhotosAreNoLongerDropped() {
        // 세로 사진 3000×4000에서 폭의 8%인 얼굴(원본 240화소). 앞 판(긴 변 640)에서는 38화소라 버려졌다.
        val (w, h) = PhotoFaceRules.fit(3000, 4000, PhotoFaceRules.FIND)
        assertEquals(1500 to 2000, w to h)
        val f = face(400f, 300f, w * 0.08f)
        assertTrue(PhotoFaceRules.fit(3000, 4000, 640).first * 0.08f < PhotoFaceRules.MIN_CROP)
        val side = PhotoFaceRules.detailSide(listOf(f), w, h, 3000, 4000)
        assertEquals(4000, side)
        assertNull(PhotoFaceRules.skipOf(f, w, side / 2000f))
        // 폭의 5%까지 받고 그 아래는 버린다.
        assertNull(PhotoFaceRules.skipOf(face(0f, 0f, w * 0.051f), w, 2f))
        assertEquals(PhotoFaceRules.Skip.SMALL, PhotoFaceRules.skipOf(face(0f, 0f, w * 0.049f), w, 2f))
        // 숫자값용 얼굴의 최소 화소는 앞 판과 같은 80 — 원본이 작아 80화소가 안 되면 그대로 버린다.
        assertEquals(80, PhotoFaceRules.MIN_CROP)
        assertEquals(PhotoFaceRules.Skip.LOW_RES, PhotoFaceRules.skipOf(face(0f, 0f, 70f), 900))
        // 같은 사람 판정·옆모습 기준은 그대로.
        assertEquals(listOf(0.45f, 0.60f, 0.05f, 0.50f), listOf(PhotoFaceRules.T_SAME, PhotoFaceRules.T_MAYBE, PhotoFaceRules.MARGIN, PhotoPeopleRules.T_GROUP))
        assertEquals(listOf(35f, 45f), listOf(PhotoFaceRules.MAX_YAW, PhotoFaceRules.MAX_ROLL))
    }

    @Test
    fun aSecondBiggerReadHappensOnlyWhenItHelps() {
        val small = listOf(face(0f, 0f, 120f))
        assertEquals(4096, PhotoFaceRules.detailSide(small, 1500, 2000, 9000, 12000)) // 2억 화소 사진도 4096까지만
        assertEquals(0, PhotoFaceRules.detailSide(listOf(face(0f, 0f, 400f)), 1500, 2000, 3000, 4000)) // 큰 얼굴뿐
        assertEquals(0, PhotoFaceRules.detailSide(small, 1500, 2000, 1500, 2000)) // 원본이 더 크지 않음
        assertEquals(0, PhotoFaceRules.detailSide(listOf(face(0f, 0f, 120f, yaw = 60f)), 1500, 2000, 3000, 4000)) // 어차피 버릴 옆모습
        assertEquals(0, PhotoFaceRules.detailSide(emptyList(), 0, 0, 0, 0))
        assertEquals(800 to 600, PhotoFaceRules.fit(800, 600, 2000)) // 키우지 않는다
        assertEquals(2000 to 1, PhotoFaceRules.fit(90000, 3, 2000))
    }

    @Test
    fun unusableFacesDoNotTakeThePlacesOfUsableOnes() {
        val turned = List(12) { face(0f, 0f, 500f + it, yaw = 70f) }
        val good = List(14) { face(0f, 0f, 200f + it) }
        val p = PhotoFaceRules.pick(turned + good, 1500, 1f)
        assertEquals(PhotoFaceRules.MAX_FACES, p.faces.size)
        assertTrue(p.faces.all { it.yaw == 0f })
        assertEquals(213f, p.faces[0].width, 0f)
        assertEquals(mapOf(PhotoFaceRules.Skip.TURNED to 12, PhotoFaceRules.Skip.OVER to 2), p.skips)
    }

    @Test
    fun bigFacesAreShrunkInHalvesAndLandOnTheSamePoints() {
        for (w in listOf(90f, 200f, 900f, 2500f)) {
            val f = face(700f, 500f, w)
            val m = PhotoFaceRules.align(f)!!
            val c = PhotoFaceRules.cut(m, 4096, 3072)!!
            assertTrue(c.left >= 0 && c.top >= 0 && c.left + c.width <= 4096 && c.top + c.height <= 3072)
            val k = (1 shl c.halves).toFloat()
            assertEquals(0, c.width % (1 shl c.halves))
            // 줄인 조각에서의 눈 자리 → 앞과 같은 112 안 자리.
            for (p in listOf(f.eyeA!!, f.eyeB!!, f.nose!!)) {
                val a = PhotoFaceRules.apply(m, p)
                val b = PhotoFaceRules.apply(c.matrix, PhotoFaceRules.Pt((p.x - c.left) / k, (p.y - c.top) / k))
                assertEquals(a.x, b.x, 0.05f)
                assertEquals(a.y, b.y, 0.05f)
            }
            // 마지막 줄이기는 절반보다 덜하다(화소를 건너뛰지 않음).
            assertTrue("$w", c.matrix[0] > 0.5f || c.halves == 6)
        }
        // 그림 귀퉁이에 걸린 얼굴도 그림 안만 자른다. 그림 밖이면 null.
        assertNotNull(PhotoFaceRules.cut(PhotoFaceRules.align(face(-40f, -30f, 300f))!!, 800, 600))
        assertNull(PhotoFaceRules.cut(PhotoFaceRules.align(face(5000f, 5000f, 300f))!!, 800, 600))
    }

    // ── 두 줄이 되지 않게 ──

    @Test
    fun rescanAddsOnlyFacesTheServerDoesNotHave() {
        val v = center()
        val had = listOf(PhotoPeopleSmall.Seen(0, intArrayOf(400, 200, 600, 360)), PhotoPeopleSmall.Seen(1, intArrayOf(100, 200, 260, 330)))
        val found = listOf(
            fresh(7, v, 0, intArrayOf(392, 188, 610, 372)), // 0번과 같은 얼굴(상자가 조금 다름)
            fresh(7, v, 1, intArrayOf(105, 210, 255, 325)), // 1번과 같은 얼굴
            fresh(7, v, 2, intArrayOf(700, 220, 760, 270)), // 새로 찾은 작은 얼굴
            fresh(7, v, 3, intArrayOf(610, 220, 690, 280)), // 바로 옆 사람
        )
        val add = PhotoPeopleSmall.missing(found, had)
        assertEquals(listOf(2, 3), add.map { it.faceNo })
        assertArrayEquals(intArrayOf(700, 220, 760, 270), add[0].box)
        // 올린 뒤 같은 사진을 또 훑어도 더해지지 않는다.
        assertTrue(PhotoPeopleSmall.missing(found, had + add.map { PhotoPeopleSmall.Seen(it.faceNo, it.box) }).isEmpty())
        // 서버에 없으면 그대로, 순번이 다 찼으면 버린다.
        assertEquals(found, PhotoPeopleSmall.missing(found, emptyList()))
        assertTrue(PhotoPeopleSmall.missing(found, List(32) { PhotoPeopleSmall.Seen(it, intArrayOf(0, 0, 1, 1)) }).isEmpty())
        assertFalse(PhotoPeopleSmall.sameFace(intArrayOf(0, 0, 100, 100), intArrayOf(90, 0, 190, 100)))
        assertTrue(PhotoPeopleSmall.sameFace(intArrayOf(0, 0, 200, 200), intArrayOf(60, 60, 140, 140)))
    }

    // ── 숫자값 작은 모양 ──

    @Test
    fun smallVectorsKeepTheDistances() {
        var worst = 0f
        val list = List(60) { center() } + center().let { c -> List(20) { near(c, 0.08f) } }
        val small = list.map { PhotoPeopleSmall.big(PhotoPeopleSmall.small(it))!! }
        for (i in list.indices) for (j in list.indices) worst = maxOf(worst, abs(PhotoFaceRules.dist(list[i], list[j]) - PhotoFaceRules.dist(small[i], small[j])))
        assertTrue("$worst", worst < 0.004f)
        // 다시 줄여도 같다(사본에 되풀이해 써도 흐려지지 않음).
        for (v in small) assertArrayEquals(PhotoPeopleSmall.small(v), PhotoPeopleSmall.small(PhotoPeopleSmall.big(PhotoPeopleSmall.small(v))!!))
        assertEquals(258, PhotoPeopleRules.smallHex(list[0]).length)
        // 서버에 옛 모양(512바이트)이 섞여 있어도 견준다.
        val old = PhotoPeopleRules.unhex(PhotoPeopleRules.hex(list[0]))!!
        assertEquals(0f, PhotoFaceRules.dist(old, PhotoPeopleRules.unhex(PhotoPeopleRules.smallHex(list[0]))!!), 0.001f)
        assertNull(PhotoPeopleRules.unhex("\\x" + "00".repeat(128)))
    }

    @Test
    fun onlyAFewFacesPerPersonAndGroupCarryAVector() {
        val a = center()
        val c = center()
        val k = PhotoPeopleRules.Known()
        k.people[personA] = arrayListOf(near(a))
        k.countYear(personA, 2026)
        var id = 0L
        fun put(v: FloatArray, day: String?) = PhotoPeopleRules.place(listOf(fresh(++id, v, day = day)), k, ::newId).rows[0]
        val same = List(60) { put(near(a), "2026-05-01") }
        assertTrue(same.all { it.state == "auto" && it.person == personA })
        assertEquals(29, same.count { it.keep }) // 이미 하나 + 29 = 30
        assertEquals(1, k.people.getValue(personA).size) // 이번 실행의 견주기 기준은 그대로
        // 찼어도 드문 해의 얼굴은 셋까지 더 남긴다(서버가 해마다 고르게 다시 30개로).
        assertEquals(listOf(true, true, true, false, false), List(5) { put(near(a), "2014-05-01").keep })
        // 묶음은 여섯까지.
        val group = List(20) { put(near(c), "2026-05-01") }
        assertEquals(6, group.count { it.keep })
        assertEquals(1, group.map { it.cluster }.toSet().size)
        assertEquals(6, k.clusters.getValue(group[0].cluster!!).size)
        // 내가 맞다고 한 얼굴이 기준인 사람에게는 폰이 넣는 얼굴의 숫자값을 남기지 않는다.
        k.mine += personA
        assertFalse(put(near(a), "1999-01-01").keep)
        // 묻는 얼굴은 남긴다(아니에요 뒤에 다시 견줘야 한다).
        val mid = center()
        val two = PhotoPeopleRules.Known().also { it.people[personA] = arrayListOf(near(mid, 0.01f)); it.people[personB] = arrayListOf(near(mid, 0.01f)) }
        assertEquals("pending" to true, PhotoPeopleRules.place(listOf(fresh(1, near(mid, 0.01f))), two, ::newId).rows[0].let { it.state to it.keep })
    }

    // ── 폰 사본 ──

    private fun body(sig: String, people: String = "", live: List<String> = emptyList(), clusters: String? = null, need: String = "") =
        """{"sig":"$sig","people":[$people],"live":[${live.joinToString(",") { "\"$it\"" }}],"need":[$need]${if (clusters == null) "" else ",\"clusters\":[$clusters]"}}"""

    @Test
    fun theCopyMakesMostRunsAskForOneLine() {
        val a = center()
        val c = center()
        val asks = ArrayList<String>()
        var answer = body(sig1, """{"id":"$personA","me":false,"y":[2026],"v":["${b64(a)}"]}""", listOf(clusterC.take(8)), """{"id":"$clusterC","v":["${b64(c)}"]}""")
        val call = { ask: PhotoPeopleRules.Ask ->
            val (url, b) = ask.build(ws)
            assertTrue(WidgetRules.allowed(ask.method, url) && WidgetRules.allowedParts(ask.method, url, b, null))
            if (url == PhotoPeopleSmall.KNOWN_URL) asks += b!!
            reply(if (url == PhotoPeopleSmall.KNOWN_URL) 200 else 201, if (url == PhotoPeopleSmall.KNOWN_URL) answer else "")
        }
        // 사본이 없으면 통째로.
        val holder = arrayOfNulls<PhotoPeopleRules.Known>(1)
        assertNotNull(PhotoPeopleRules.loadKnown(holder, call, 1000L).first)
        assertEquals("""{"p_ver":"sface:1","p_sig":null,"p_full":true}""", asks[0])
        // 얼굴을 올리고 사본으로 접었다 편다: 더한 얼굴이 다음 실행의 기준에 들고, 만든 묶음도 있다.
        assertEquals(PhotoPeopleRules.Sent.Ok, PhotoPeopleRules.upload(listOf(fresh(1, near(a)), fresh(2, center())), holder, ::newId, call))
        assertEquals(1, asks.size)
        val packed = PhotoPeopleSmall.pack(who, holder[0]!!)
        val k = PhotoPeopleSmall.unpack(packed, who, 2000L)!!
        assertEquals(2, k.people.getValue(personA).size)
        assertEquals(2, k.years.getValue(personA).getValue(2026))
        assertEquals(2, k.clusters.size)
        assertFalse(k.fresh)
        // 다음 실행: 표시만 보내고 같으면 그대로 쓴다.
        answer = """{"sig":"$sig1","same":true}"""
        val next = arrayOf<PhotoPeopleRules.Known?>(k)
        assertTrue(PhotoPeopleRules.loadKnown(next, call).first === k)
        assertEquals("""{"p_ver":"sface:1","p_sig":"$sig1","p_full":false}""", asks[1])
        PhotoPeopleRules.loadKnown(next, call)
        assertEquals(2, asks.size)
        // 화면이 바꿨으면 사람 쪽만 새로 받고, 서버에서 사라지거나 숨긴 묶음은 뺀다. 폰이 아는 묶음 숫자값은 그대로 쓴다.
        val made = k.clusters.keys.first { it != clusterC }
        k.fresh = false
        answer = body(sig2, """{"id":"$personB","me":true,"y":[0],"v":["${b64(c)}"]}""", listOf(made.take(8), clusterD.take(8)))
        PhotoPeopleRules.loadKnown(next, call)
        assertEquals(setOf(personB), next[0]!!.people.keys)
        assertEquals(setOf(personB), next[0]!!.mine)
        assertEquals(setOf(made), next[0]!!.clusters.keys)
        assertEquals(sig2, next[0]!!.sig)
        // 다른 사람·7일 지난 것·깨진 것·빈 것은 읽지 않는다.
        assertNull(PhotoPeopleSmall.unpack(packed, ws, 2000L))
        assertNull(PhotoPeopleSmall.unpack(packed, who, 1000L + PhotoPeopleSmall.FULL_MS + 1))
        assertNull(PhotoPeopleSmall.unpack(packed, who, 0L))
        assertNull(PhotoPeopleSmall.unpack(packed.copyOf(packed.size / 2), who, 2000L))
        assertNull(PhotoPeopleSmall.unpack(ByteArray(40) { 7 }, who, 2000L))
        assertNull(PhotoPeopleSmall.unpack(null, who, 2000L))
        // 모양이 틀린 답이면 사본도 버린다(반만 바뀐 것을 쓰지 않는다).
        next[0]!!.fresh = false
        answer = """{"sig":"$sig1","people":[{"id":"$personA","y":[],"v":["x"]}],"live":[],"need":[]}"""
        assertEquals(PhotoPeopleRules.Sent.Failed("shape"), PhotoPeopleRules.loadKnown(next, call).second)
        assertNull(next[0])
    }

    @Test
    fun aServerWithoutTheNewFunctionsMeansRestNotScan() {
        val r = PhotoPeopleRules.loadKnown(arrayOfNulls(1), { reply(404, """{"code":"PGRST202"}""") })
        assertNull(r.first)
        val end = PhotoPeopleRules.endOf(r.second)
        assertEquals(PhotoPeopleRules.End.NotReady, end)
        assertEquals(PhotoPeopleRules.OFF_REST_MS, PhotoPeopleRules.restAfter(end))
        assertEquals(PhotoPeopleRules.Decision(PhotoPeopleRules.Verdict.Success, false), PhotoPeopleRules.decide(end, 0))
    }

    @Test
    fun aFullCopyIsAFewMegabytesAtMostAndOneCheckIsTiny() {
        // 사람 40명 × 30, 묶음 6,000개(대부분 혼자)를 다 받아도 서버 답 상한(2MB) 안.
        val v = b64(center())
        val people = (1..40).joinToString(",") { """{"id":"$personA","me":false,"y":[${List(30) { 2026 }.joinToString(",")}],"v":[${List(30) { "\"$v\"" }.joinToString(",")}]}""" }
        val part = body(sig1, people, List(12000) { "22222222" })
        val full = body(sig1, people, List(12000) { "22222222" }, List(6000) { """{"id":"$clusterC","v":["$v"]}""" }.joinToString(","))
        assertTrue("${full.length}", full.length < 2_000_000)
        assertTrue("${part.length}", part.length < 400_000)
        // 하루 안전선도 몇 십 MB가 아니라 20MB.
        assertEquals(20L * 1024 * 1024, PhotoPeopleRules.DAY_BYTES)
    }

    // ── 비워진 숫자값 다시 만들기 ──

    @Test
    fun emptiedFacesAreRefilledAndSeated() {
        val a = center()
        val asks = ArrayList<Triple<String, String, String?>>()
        val vec = b64(near(a))
        val known = body(sig1, """{"id":"$personA","me":true,"y":[2026],"v":["$vec"]}""", emptyList(), "",
            """{"id":"$faceX","k":"ms:5","b":[1,2,30,40],"p":null},{"id":"$faceY","k":"ms:5","b":[50,2,80,40],"p":"$personB"},{"id":"$faceZ","k":"ms:6","b":[1,2,30,40],"p":null},{"id":"x","k":"ms:6","b":[1,2,30,40]}""")
        var fillStatus = 204
        val call = { ask: PhotoPeopleRules.Ask ->
            val (url, b) = ask.build(ws)
            assertTrue(url, WidgetRules.allowed(ask.method, url) && WidgetRules.allowedParts(ask.method, url, b, null))
            asks += Triple(ask.method, url, b)
            when {
                url == PhotoPeopleSmall.KNOWN_URL -> reply(200, known)
                url.contains("app_photo_face_nots") -> reply(200, """[{"face_id":"$faceX","person_id":"$personB"}]""")
                url.contains("&embedding=is.null&state=in.(auto,me)&id=eq.") -> reply(fillStatus)
                else -> reply(204)
            }
        }
        val holder = arrayOfNulls<PhotoPeopleRules.Known>(1)
        val need = PhotoPeopleRules.loadKnown(holder, call).first!!.need
        assertEquals(listOf(faceX, faceY, faceZ), need.map { it.id })
        assertEquals(listOf(5L, 5L, 6L), need.map { it.photo })
        asks.clear()
        val got = listOf(PhotoPeopleRules.Filled(need[0], near(a)), PhotoPeopleRules.Filled(need[1], center()), PhotoPeopleRules.Filled(need[2], null))
        assertEquals(PhotoPeopleRules.Sent.Ok, PhotoPeopleRules.fill(got, holder, ::newId, call))
        val patches = asks.filter { it.first == "PATCH" }
        // Y: 빈 숫자값만 채운다. X: '아님'을 뺀 뒤 A에 자리와 숫자값. Z: 다시 못 찾음 → 혼자 묶음 하나, 숫자값 없음.
        assertTrue(patches[0].second.endsWith("&id=eq.$faceY") && patches[0].third!!.startsWith("{\"embedding\":\"\\\\x"))
        assertTrue(patches[1].second.endsWith("&id=in.($faceX)") && patches[1].third!!.contains("\"person_id\":\"$personA\"") && patches[1].third!!.contains("embedding"))
        assertTrue(patches[2].second.endsWith("&id=in.($faceZ)") && patches[2].third!!.startsWith("{\"state\":\"cluster\"") && !patches[2].third!!.contains("embedding"))
        assertEquals(1, asks.count { it.first == "POST" && it.second == PhotoPeopleRules.CLUSTERS_URL })
        assertTrue(holder[0]!!.need.isEmpty())
        assertFalse(holder[0]!!.fresh) // 채운 얼굴이 기준에 들게 다시 받는다
        // 사진이 폰에 없어 못 만든 얼굴은 되풀이하지 않고, 바뀐 것이 없으면 다시 받지도 않는다.
        PhotoPeopleRules.loadKnown(holder, call)
        val again = holder[0]!!.need.first { it.id == faceY }
        assertEquals(PhotoPeopleRules.Sent.Ok, PhotoPeopleRules.fill(listOf(PhotoPeopleRules.Filled(again, null)), holder, ::newId, call))
        assertTrue(holder[0]!!.fresh)
        holder[0]!!.distrust()
        assertFalse(PhotoPeopleRules.loadKnown(holder, call).first!!.need.any { it.id == faceY })
        assertTrue(faceY in PhotoPeopleSmall.unpack(PhotoPeopleSmall.pack(who, holder[0]!!), who, System.currentTimeMillis())!!.gaveUp)
        // 서버가 거절하면 멈춘다.
        fillStatus = 403
        assertEquals(PhotoPeopleRules.Sent.Denied, PhotoPeopleRules.fill(listOf(PhotoPeopleRules.Filled(again, center())), holder, ::newId, call))
        // 채우기 주소는 빈 숫자값에만, 본문은 숫자값 하나만.
        val url = PhotoPeopleRules.fillUrl(ws, faceY)
        for (bad in listOf("""{"embedding":null}""", """{"embedding":"\\x00","state":"me"}""", """{"state":"me"}""", null)) assertFalse(WidgetRules.allowedParts("PATCH", url, bad, null))
        assertFalse(WidgetRules.allowed("PATCH", url.replace("&embedding=is.null", "")))
        assertFalse(WidgetRules.allowed("DELETE", url))
    }

    // ── 개수·못 읽은 사진 ──

    @Test
    fun onlyNumbersGoToTheServerAboutSkippedFaces() {
        val t = PhotoPeopleSmall.Tally().plus(3, 1, mapOf(PhotoFaceRules.Skip.SMALL to 1, PhotoFaceRules.Skip.LOW_RES to 1)).plus(0, 0, emptyMap())
            .plus(2, 0, mapOf(PhotoFaceRules.Skip.TURNED to 1, PhotoFaceRules.Skip.NO_EYES to 1)).plus(14, 12, mapOf(PhotoFaceRules.Skip.OVER to 2))
        assertEquals(PhotoPeopleSmall.Tally(4, 3, 13, 1, 1, 1, 1, 2, 0), t)
        assertEquals(t, PhotoPeopleSmall.decodeTally(PhotoPeopleSmall.encodeTally(t)))
        for (bad in listOf(null, "", "1,2", "1,0,0,0,0,0,0,0,0,0", "2,-1,0,0,0,0,0,0,0,0", "x")) assertEquals(PhotoPeopleSmall.Tally(), PhotoPeopleSmall.decodeTally(bad))
        val body = PhotoPeopleSmall.trimBody(t.copy(lost = 1), 10, 20, 3)
        assertEquals(
            """{"p_scan":{"source":"phone","scan":2,"seen":10,"total":20,"with_face":3,"kept":13,"small":1,"turned":1,"no_eyes":1,"low_res":1,"over_max":2,"failed":4}}""", body,
        )
        assertTrue(WidgetRules.allowed("POST", PhotoPeopleSmall.TRIM_URL) && WidgetRules.allowedParts("POST", PhotoPeopleSmall.TRIM_URL, body, null))
        for (bad in listOf(body.replace("\"failed\":4", "\"failed\":4,\"item_key\":\"ms:1\""), body.replace("10", "\"가짜사람1\""), "{}", null)) assertFalse(WidgetRules.allowedParts("POST", PhotoPeopleSmall.TRIM_URL, bad, null))
        for (bad in listOf("""{"p_ver":"sface:1","p_sig":"x","p_full":false}""", "{}", null)) assertFalse(WidgetRules.allowedParts("POST", PhotoPeopleSmall.KNOWN_URL, bad, null))
        for (m in listOf("GET", "PATCH", "DELETE")) assertFalse(WidgetRules.allowed(m, PhotoPeopleSmall.TRIM_URL))
        assertEquals(7, PhotoPeopleSmall.gone("""{"rows":1,"emptied":2,"gone":7}"""))
        assertEquals(0, PhotoPeopleSmall.gone(null))
    }

    @Test
    fun unreadPhotosComeBackAFewTimesThenStop() {
        var l = PhotoPeopleSmall.Later()
        val tries = List(3) { val (next, gaveUp) = l.fail(9L); l = next; gaveUp }
        assertEquals(listOf(false, false, true), tries)
        assertTrue(l.tries.isEmpty())
        l = PhotoPeopleSmall.Later().fail(4L).first.fail(5L).first.fail(5L).first
        assertEquals(mapOf(4L to 1, 5L to 2), l.tries)
        assertEquals(l.tries, PhotoPeopleSmall.decodeLater(PhotoPeopleSmall.encodeLater(l)).tries)
        assertEquals(setOf(5L), l.done(4L).tries.keys)
        assertEquals(setOf(4L), l.only(setOf(4L, 6L)).tries.keys)
        assertTrue(PhotoPeopleSmall.decodeLater("x;3;4:9;:1;-2:1").tries.isEmpty())
        val full = PhotoPeopleSmall.Later((1L..PhotoPeopleSmall.LATER_MAX).associateWith { 1 })
        assertTrue(full.fail(99999L).second)
        // 훑기 판을 올려 처음부터 다시 본다.
        assertEquals(2, PhotoPeopleRules.SCAN)
        val p = PhotoWordsRules.begin(listOf(1L, 2L, 3L), PhotoWordsRules.Progress(3L, 0L, true, 1), PhotoPeopleRules.SCAN)
        assertEquals(listOf(3L, 2L, 1L), PhotoWordsRules.plan(listOf(1L, 2L, 3L), p, 10))
    }

    // ── 폰에 두는 자리 ──

    @Test
    fun theCopyIsEncryptedAndGoesAwayOnSignOut() {
        val dir = File("src/main/java/kr/or/kptu/work")
        val copy = File(dir, "PhotoPeopleCopy.kt").readText()
        assertTrue(copy.contains("KeystoreBox(") && copy.contains("noBackupFilesDir"))
        assertTrue(File(dir, "KeystoreVault.kt").readText().substringAfter("override fun clear()").contains("PhotoPeopleCopy.clear("))
        // 세션 파일·키 이름과 모양은 그대로(로그인이 풀리지 않게).
        val vault = File(dir, "KeystoreVault.kt").readText()
        assertTrue(vault.contains("\"kptu_widget_session_v1\"") && vault.contains("\"widget_session.bin\""))
        for (name in listOf("KeystoreBox.kt", "PhotoPeopleCopy.kt", "PhotoPeopleSmall.kt")) {
            val text = File(dir, name).readText()
            for (bad in listOf("Log.", "println(", "getExternal", "openFileOutput")) assertFalse("$name $bad", text.contains(bad))
        }
    }
}
