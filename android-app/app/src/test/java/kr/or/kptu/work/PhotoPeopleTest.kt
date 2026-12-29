package kr.or.kptu.work

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import kotlin.random.Random

/**
 * PHOTO-사람 ③ 폰 앱 몫(칸 약속 docs/design/photo-people-screen.md 1절): 폰이 얼굴을 찾아 서버에 올리는 규칙.
 * 상자·좋은 정도, 숫자값 글 모양, 새 얼굴 자리 정하기, 서버로 보내는 주소·본문 모양, 답 읽기, 상한, 꺼짐·거절 때 멈춤.
 * 시험 자료는 합성 숫자값·지어낸 번호만 쓴다(실제 얼굴·사진·사람 이름 없음).
 */
class PhotoPeopleTest {
    private val rnd = Random(23)
    private val ws = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
    private val personA = "11111111-0000-4000-8000-00000000000a"
    private val personB = "11111111-0000-4000-8000-00000000000b"
    private val clusterC = "22222222-0000-4000-8000-00000000000c"
    private var nextId = 0

    private fun newId(): String = "33333333-0000-4000-8000-%012d".format(++nextId)

    /** 가짜 사람의 중심 숫자값(길이 1)과 그 둘레의 얼굴. */
    private fun center(dim: Int = 128): FloatArray = PhotoFaceRules.unit(FloatArray(dim) { rnd.nextFloat() * 2f - 1f })!!

    private fun near(c: FloatArray, noise: Float = 0.03f): FloatArray = PhotoFaceRules.unit(FloatArray(c.size) { c[it] + (rnd.nextFloat() * 2f - 1f) * noise })!!

    private fun fresh(id: Long, v: FloatArray, no: Int = 0) = PhotoPeopleRules.Fresh(id, no, intArrayOf(100, 200, 300, 400), 0.5f, v, "2026-12-01")

    private fun found(w: Float = 200f, yaw: Float = 0f, roll: Float = 0f) = PhotoFaceRules.Found(
        100f, 100f, w, w, yaw, roll,
        PhotoFaceRules.Pt(260f, 180f), PhotoFaceRules.Pt(160f, 180f), PhotoFaceRules.Pt(210f, 220f), PhotoFaceRules.Pt(250f, 260f), PhotoFaceRules.Pt(170f, 260f),
    )

    // ── 상자·좋은 정도 ──

    @Test
    fun boxIsLeftTopRightBottomOnAThousandScale() {
        // {왼쪽, 위, 오른쪽, 아래} 0~1000 — 그림 640×480에서 (64,48)부터 폭 128·높이 96.
        assertArrayEquals(intArrayOf(100, 100, 300, 300), PhotoPeopleRules.box(64f, 48f, 128f, 96f, 640, 480))
        // 그림 밖으로 나간 상자는 그림 안으로 자른다.
        assertArrayEquals(intArrayOf(0, 0, 500, 1000), PhotoPeopleRules.box(-20f, -10f, 340f, 600f, 640, 480))
        // 넓이가 없거나 그림 크기를 모르면 올리지 않는다.
        assertNull(PhotoPeopleRules.box(700f, 10f, 50f, 50f, 640, 480))
        assertNull(PhotoPeopleRules.box(1f, 1f, 5f, 5f, 0, 480))
    }

    @Test
    fun qualityPrefersBigFrontalWellLitFaces() {
        val good = PhotoPeopleRules.quality(found(w = 300f), 640, 0.5f)
        val small = PhotoPeopleRules.quality(found(w = 80f), 640, 0.5f)
        val turned = PhotoPeopleRules.quality(found(w = 300f, yaw = 30f, roll = 20f), 640, 0.5f)
        val dark = PhotoPeopleRules.quality(found(w = 300f), 640, 0.05f)
        assertTrue(good > small && good > turned && good > dark)
        for (q in listOf(good, small, turned, dark, PhotoPeopleRules.quality(found(), 0), PhotoPeopleRules.quality(found(w = 9000f, yaw = 90f), 640, 7f))) {
            assertTrue(q in 0f..1f)
        }
        assertEquals(1f, PhotoPeopleRules.luma(IntArray(4) { 0xffffffff.toInt() }), 0.001f)
        assertEquals(0f, PhotoPeopleRules.luma(IntArray(4) { 0xff000000.toInt() }), 0.001f)
    }

    // ── 숫자값 글 모양 ──

    @Test
    fun vectorHexRoundTripsAndRejectsJunk() {
        val v = center()
        val s = PhotoPeopleRules.hex(v)
        assertTrue(s.startsWith("\\x"))
        assertEquals(2 + 128 * 8, s.length)
        assertArrayEquals(v, PhotoPeopleRules.unhex(s), 0f)
        // 서버 칸 길이 검사(64~2048바이트) 안이다.
        assertTrue((s.length - 2) / 2 in 64..2048)
        for (bad in listOf(null, "", "\\x", "\\xzz", s.drop(2), s + "0", s.dropLast(2), s.uppercase(), "\\x" + "00".repeat(63), "\\x" + "0000c07f".repeat(16))) {
            assertNull(bad, PhotoPeopleRules.unhex(bad))
        }
    }

    // ── 새 얼굴 자리 정하기 ──

    @Test
    fun knownPersonGetsAutoAndCloseCallGetsAsked() {
        val a = center()
        val b = center()
        val known = PhotoPeopleRules.Known()
        known.people[personA] = arrayListOf(near(a), near(a))
        known.people[personB] = arrayListOf(near(b))
        val plan = PhotoPeopleRules.place(listOf(fresh(1, near(a))), known, ::newId)
        assertEquals(listOf("auto"), plan.rows.map { it.state })
        assertEquals(personA, plan.rows[0].person)
        assertNull(plan.rows[0].cluster)
        assertNull(plan.rows[0].cand)
        assertTrue(plan.newClusters.isEmpty())
        // 두 사람 사이 한가운데 얼굴: 가장 가까운 사람과 둘째의 차이가 작다 → 자동으로 붙이지 않고 묻는다.
        val both = PhotoPeopleRules.Known()
        val mid = center()
        both.people[personA] = arrayListOf(near(mid, 0.02f))
        both.people[personB] = arrayListOf(near(mid, 0.02f))
        val asked = PhotoPeopleRules.place(listOf(fresh(2, near(mid, 0.02f))), both, ::newId)
        assertEquals("pending", asked.rows[0].state)
        assertNotNull(asked.rows[0].cand)
        assertNull(asked.rows[0].person)
        // 폰은 사용자가 정하는 상태(me)·안 모으기(ignored)를 쓰지 않는다.
        assertTrue((plan.rows + asked.rows).none { it.state == "me" || it.state == "ignored" })
    }

    @Test
    fun strangersJoinAnExistingGroupOrMakeNewOnesAndNeverAHiddenOne() {
        val c = center()
        val x = center()
        val y = center()
        val known = PhotoPeopleRules.Known()
        known.clusters[clusterC] = arrayListOf(near(c), near(c))
        val plan = PhotoPeopleRules.place(listOf(fresh(1, near(c)), fresh(2, near(x)), fresh(3, near(x)), fresh(4, near(y))), known, ::newId)
        assertTrue(plan.rows.all { it.state == "cluster" && it.cluster != null && it.person == null && it.cand == null })
        val by = plan.rows.associate { it.face.id to it.cluster }
        assertEquals(clusterC, by[1L])
        // 같은 모르는 사람 둘은 새 묶음 하나, 다른 모르는 사람은 혼자여도 묶음 하나.
        assertEquals(by[2L], by[3L])
        assertTrue(by[4L] != by[2L] && by[4L] != clusterC)
        assertEquals(setOf(by[2L], by[4L]), plan.newClusters.toSet())
        // 같은 실행의 다음 몫은 방금 만든 묶음에 이어 붙는다.
        val next = PhotoPeopleRules.place(listOf(fresh(5, near(x))), known, ::newId)
        assertEquals(by[2L], next.rows[0].cluster)
        assertTrue(next.newClusters.isEmpty())
        // 숨긴 묶음(안 모으기)은 비교 목록에 들지 않는다 → 그 얼굴과 닮아도 그 묶음에 넣지 않는다.
        val had = PhotoPeopleRules.Known().also { it.clusters[clusterC] = arrayListOf(near(c)); it.sig = "a".repeat(32) }
        val hidden = PhotoPeopleSmall.merge(had, knownBody(live = emptyList()))!!
        assertTrue(hidden.clusters.isEmpty())
        val fresh = PhotoPeopleRules.place(listOf(fresh(6, near(c))), hidden, ::newId)
        assertTrue(fresh.rows[0].cluster != clusterC)
        // 다른 모델의 숫자값(길이가 다름)과는 비교하지 않는다.
        val other = PhotoPeopleRules.Known()
        other.people[personA] = arrayListOf(center(256))
        assertEquals("cluster", PhotoPeopleRules.place(listOf(fresh(7, center())), other, ::newId).rows[0].state)
    }

    // ── 서버로 보내는 모양 ──

    @Test
    fun onlyTheFixedAddressesAndRowShapesAreSent() {
        val seen = PhotoPeopleRules.seenUrl(ws, listOf(3L, 4L))
        val gets = listOf(seen)
        for (u in gets) {
            assertTrue(u, WidgetRules.allowed("GET", u))
            assertTrue(u, WidgetRules.allowedParts("GET", u, null, null))
            assertFalse(u, WidgetRules.allowed("POST", u))
            assertFalse(u, WidgetRules.allowed("DELETE", u))
            assertFalse(u, WidgetRules.allowed("PATCH", u))
            // 이미 있는 얼굴은 순번과 상자만 받는다(이름·숫자값·사람 번호 없음).
            assertTrue(u, u.contains("select=item_key,face_no,box&"))
            assertFalse(u, u.contains("name") || u.contains("select=*") || u.contains("embedding") || u.contains("person_id"))
        }
        assertTrue(WidgetRules.allowed("POST", PhotoPeopleRules.FACES_URL))
        assertTrue(WidgetRules.allowed("POST", PhotoPeopleRules.CLUSTERS_URL))
        val rest = "https://xmlkxfjeagycwttklxjw.supabase.co/rest/v1/"
        for (bad in listOf(
            rest + "app_photo_people", rest + "app_photo_people?select=name", rest + "app_photo_faces", rest + "app_photo_face_nots",
            rest + "app_photo_faces?select=*", seen + "&select=embedding", seen.replace(ws, "x"),
            rest + "app_photo_faces?workspace_id=eq.$ws&state=eq.me&embedding=not.is.null&select=person_id,embedding&limit=300",
        )) {
            assertFalse(bad, WidgetRules.allowed("GET", bad))
            assertFalse(bad, WidgetRules.allowed("POST", bad))
        }
        for (m in listOf("PATCH", "DELETE", "PUT")) {
            assertFalse(WidgetRules.allowed(m, PhotoPeopleRules.FACES_URL))
            assertFalse(WidgetRules.allowed(m, PhotoPeopleRules.CLUSTERS_URL))
        }
        assertTrue(PhotoPeopleRules.FACES_URL.endsWith("on_conflict=workspace_id,source,item_key,face_no,model_ver"))
        assertTrue(PhotoPeopleRules.PREFER_IGNORE.contains("ignore-duplicates"))
        // 모델 판 글자는 서버 칸 검사 모양 안이다.
        assertTrue(Regex("^[a-z0-9]{1,12}(:[a-z0-9._-]{1,20}){0,2}$").matches(PhotoPeopleRules.MODEL_VER))
    }

    @Test
    fun faceRowsCarryOnlyWhatTheScreenContractNames() {
        val v = center()
        val rows = listOf(
            PhotoPeopleRules.Placed(fresh(11, v, 0), "auto", personA, null, null),
            PhotoPeopleRules.Placed(fresh(11, v, 1), "pending", null, null, personB),
            PhotoPeopleRules.Placed(PhotoPeopleRules.Fresh(12, 0, intArrayOf(0, 0, 1000, 1000), 1f, v, null), "cluster", null, clusterC, null),
        )
        val body = PhotoPeopleRules.facesBody(ws, rows)
        assertTrue(PhotoPeopleRules.allowedFacesBody(body))
        assertTrue(WidgetRules.allowedParts("POST", PhotoPeopleRules.FACES_URL, body, null))
        val first = MiniJson.obj(MiniJson.list(MiniJson.parse(body))!![0])!!
        assertEquals("phone", first["source"])
        assertEquals("ms:11", first["item_key"])
        assertEquals(listOf(100.0, 200.0, 300.0, 400.0), MiniJson.list(first["box"]))
        assertEquals(PhotoPeopleRules.MODEL_VER, first["model_ver"])
        assertEquals("2026-12-01", first["taken_day"])
        // 숫자값은 작은 모양(128바이트)으로 가고, 견주기 거리는 거의 같다.
        assertEquals(2 + 128 * 2, MiniJson.str(first["embedding"])!!.length)
        assertEquals(0f, PhotoFaceRules.dist(v, PhotoPeopleRules.unhex(MiniJson.str(first["embedding"]))!!), 0.001f)
        // 숫자값을 남기지 않는 얼굴은 빈칸으로 간다(줄은 그대로).
        val bare = PhotoPeopleRules.facesBody(ws, listOf(PhotoPeopleRules.Placed(fresh(11, v, 0), "auto", personA, null, null, keep = false)))
        assertTrue(bare.contains("\"embedding\":null") && PhotoPeopleRules.allowedFacesBody(bare))
        // 사진·작은 그림·파일 이름·사람 이름 칸이 없다.
        assertEquals(
            setOf("workspace_id", "source", "item_key", "face_no", "box", "embedding", "model_ver", "quality", "state", "person_id", "cluster_id", "cand_person_id", "taken_day"),
            first.keys,
        )
        val one = PhotoPeopleRules.facesBody(ws, rows.take(1))
        val bad = listOf(
            one.replace("\"state\":\"auto\"", "\"state\":\"me\""),
            one.replace("\"state\":\"auto\"", "\"state\":\"ignored\""),
            one.replace("\"state\":\"auto\"", "\"state\":\"cluster\""),
            one.replace("\"source\":\"phone\"", "\"source\":\"gdrive\""),
            one.replace("\"item_key\":\"ms:11\"", "\"item_key\":\"../x\""),
            one.replace("\"face_no\":0", "\"face_no\":32"),
            one.replace("\"face_no\":0", "\"face_no\":-1"),
            one.replace("[100,200,300,400]", "[100,200,300]"),
            one.replace("[100,200,300,400]", "[300,200,100,400]"),
            one.replace("[100,200,300,400]", "[100,200,300,1001]"),
            one.replace("\"model_ver\":\"sface:1\"", "\"model_ver\":\"other:9\""),
            one.replace("\"quality\":0.500", "\"quality\":1.5"),
            one.replace("\"taken_day\":\"2026-12-01\"", "\"taken_day\":\"어제\""),
            one.replace("\"cluster_id\":null", "\"cluster_id\":\"$clusterC\""),
            one.replace("\"person_id\":\"$personA\"", "\"person_id\":\"x\""),
            one.replace("\"embedding\":\"\\\\x", "\"embedding\":\"\\\\y"),
            one.replace("{\"workspace_id\"", "{\"name\":\"가짜사람1\",\"workspace_id\""),
            one.replace("\"taken_day\"", "\"hidden_at\""),
            "[]", "{}", "not json",
        )
        for (b in bad) {
            assertFalse(b.take(120), PhotoPeopleRules.allowedFacesBody(b))
            assertFalse(WidgetRules.allowedParts("POST", PhotoPeopleRules.FACES_URL, b, null))
        }
        assertFalse(PhotoPeopleRules.allowedFacesBody(null))
        // 두 작업공간을 한 번에 보내지 않는다.
        val two = one.dropLast(1) + "," + PhotoPeopleRules.facesBody("bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee", rows.take(1)).drop(1)
        assertFalse(PhotoPeopleRules.allowedFacesBody(two))
        val clusters = PhotoPeopleRules.clustersBody(ws, listOf(clusterC))
        assertTrue(WidgetRules.allowedParts("POST", PhotoPeopleRules.CLUSTERS_URL, clusters, null))
        assertFalse(PhotoPeopleRules.allowedClustersBody(clusters.replace("\"id\"", "\"hidden_at\":null,\"id\"")))
        assertFalse(PhotoPeopleRules.allowedClustersBody("[]"))
    }

    // ── 서버 답 ──

    private fun reply(status: Int, body: String? = "") = PhotoPeopleRules.Reply(status, body)

    @Test
    fun repliesAreSortedIntoStopRetryOrSkip() {
        assertEquals(PhotoPeopleRules.Sent.Ok, PhotoPeopleRules.sent(reply(201)))
        assertEquals(PhotoPeopleRules.Sent.Denied, PhotoPeopleRules.sent(reply(403, """{"code":"42501"}""")))
        assertEquals(PhotoPeopleRules.Sent.Stale, PhotoPeopleRules.sent(reply(409, """{"code":"23503","message":"x"}""")))
        assertEquals(PhotoPeopleRules.Sent.Rejected, PhotoPeopleRules.sent(reply(409, """{"code":"23505"}""")))
        assertEquals(PhotoPeopleRules.Sent.Rejected, PhotoPeopleRules.sent(reply(400)))
        assertEquals(PhotoPeopleRules.Sent.Failed("http_503"), PhotoPeopleRules.sent(reply(503)))
        assertEquals(PhotoPeopleRules.Sent.Failed("network"), PhotoPeopleRules.sent(reply(PhotoPeopleRules.NETWORK, null)))
        assertEquals(PhotoPeopleRules.Sent.SignedOut, PhotoPeopleRules.sent(reply(PhotoPeopleRules.SIGNED_OUT, null)))
        // 서버 기능 목록: 켜짐·꺼짐·모름. 읽지 못하면 켜진 것으로 치지 않는다.
        assertEquals(true, PhotoPeopleRules.featureOn(reply(200, """["calls","photo_people"]""")))
        assertEquals(false, PhotoPeopleRules.featureOn(reply(200, """["calls"]""")))
        assertEquals(false, PhotoPeopleRules.featureOn(reply(200, "[]")))
        assertNull(PhotoPeopleRules.featureOn(reply(200, "{}")))
        assertNull(PhotoPeopleRules.featureOn(reply(500, """["photo_people"]""")))
        assertNull(PhotoPeopleRules.featureOn(reply(PhotoPeopleRules.NETWORK, null)))
        val seen = PhotoPeopleRules.seenFaces("""[{"item_key":"ms:3","face_no":0,"box":[1,2,3,4]},{"item_key":"ms:9","face_no":0,"box":[1,2,3,4]},{"item_key":"ms:3","face_no":2,"box":[5,6,7,8]}]""")!!
        assertEquals(setOf(3L, 9L), seen.keys)
        assertEquals(listOf(0, 2), seen.getValue(3L).map { it.no })
        assertArrayEquals(intArrayOf(5, 6, 7, 8), seen.getValue(3L)[1].box)
        assertTrue(PhotoPeopleRules.seenFaces("[]")!!.isEmpty())
        for (bad in listOf("{}", "[{}]", """[{"item_key":"ms:3","face_no":0}]""", """[{"item_key":"ms:3","face_no":0,"box":[1]}]""")) assertNull(bad, PhotoPeopleRules.seenFaces(bad))
        assertEquals(setOf(clusterC), PhotoPeopleRules.hiddenIds("""[{"id":"$clusterC"},{"id":"x"}]"""))
    }

    /** 가짜 서버: 받은 요청을 적고 정해 둔 답을 준다. */
    private inner class Server {
        val asks = ArrayList<Pair<String, String>>() // 방식, 주소
        val bodies = ArrayList<String?>()
        var faceStatus = ArrayDeque(listOf(201))
        var faceBody = ""
        var known = knownBody()
        var features = """["photo_people"]"""

        fun call(ask: PhotoPeopleRules.Ask): PhotoPeopleRules.Reply {
            val (url, body) = ask.build(ws)
            assertTrue(url, WidgetRules.allowed(ask.method, url))
            assertTrue(url, WidgetRules.allowedParts(ask.method, url, body, null))
            asks += ask.method to url
            bodies += body
            return when {
                url == WidgetRules.FEATURES -> reply(200, features)
                url == PhotoPeopleRules.FACES_URL -> (faceStatus.removeFirstOrNull() ?: 201).let { reply(it, if (it == 409) faceBody else "") }
                url == PhotoPeopleRules.CLUSTERS_URL -> reply(201)
                url == PhotoPeopleSmall.KNOWN_URL -> reply(200, known)
                ask.method == "GET" -> reply(200, "[]")
                else -> reply(400)
            }
        }

        fun posts(url: String) = asks.count { it.first == "POST" && it.second == url }
        fun knowns() = posts(PhotoPeopleSmall.KNOWN_URL)
    }

    /** app_photo_people_known 답(통째). person이 있으면 그 사람의 기준 얼굴 하나. */
    private fun knownBody(person: String? = null, v: FloatArray? = null, me: Boolean = true, live: List<String> = emptyList()): String {
        val vec = v?.let { java.util.Base64.getEncoder().encodeToString(PhotoPeopleSmall.small(it)) }
        val people = if (person == null) "" else """{"id":"$person","me":$me,"y":[2026],"v":["$vec"]}"""
        return """{"sig":"${"b".repeat(32)}","people":[$people],"live":[${live.joinToString(",") { "\"$it\"" }}],"need":[],"clusters":[]}"""
    }

    @Test
    fun uploadLoadsComparisonFacesOnceAndSendsGroupsBeforeFaces() {
        val s = Server()
        val a = center()
        s.known = knownBody(personA, near(a))
        val holder = arrayOfNulls<PhotoPeopleRules.Known>(1)
        assertEquals(PhotoPeopleRules.Sent.Ok, PhotoPeopleRules.upload(listOf(fresh(1, near(a)), fresh(2, center())), holder, ::newId, s::call))
        // 비교 얼굴을 한 번에 받고, 새 묶음 줄 → 얼굴 줄 차례로 넣는다.
        assertEquals(1, s.knowns())
        assertEquals(listOf(PhotoPeopleSmall.KNOWN_URL, PhotoPeopleRules.CLUSTERS_URL, PhotoPeopleRules.FACES_URL), s.asks.filter { it.first == "POST" }.map { it.second })
        val states = MiniJson.list(MiniJson.parse(s.bodies.last()))!!.map { MiniJson.obj(it)!!["state"] }
        assertEquals(listOf("auto", "cluster"), states)
        // 다음 몫은 비교 얼굴을 다시 받지 않는다(데이터 아끼기).
        assertEquals(PhotoPeopleRules.Sent.Ok, PhotoPeopleRules.upload(listOf(fresh(3, near(a))), holder, ::newId, s::call))
        assertEquals(1, s.knowns())
        // 얼굴이 없는 몫은 서버에 아무것도 보내지 않는다.
        val before = s.asks.size
        assertEquals(PhotoPeopleRules.Sent.Ok, PhotoPeopleRules.upload(emptyList(), holder, ::newId, s::call))
        assertEquals(before, s.asks.size)
    }

    @Test
    fun aVanishedPersonOrGroupMeansOneFreshTryThenStop() {
        val s = Server()
        s.faceBody = """{"code":"23503"}"""
        s.faceStatus = ArrayDeque(listOf(409, 201))
        val holder = arrayOfNulls<PhotoPeopleRules.Known>(1)
        assertEquals(PhotoPeopleRules.Sent.Ok, PhotoPeopleRules.upload(listOf(fresh(1, center())), holder, ::newId, s::call))
        // 목록을 다시 받아(1 + 1) 한 번 더 올렸다.
        assertEquals(2, s.knowns())
        assertEquals(2, s.posts(PhotoPeopleRules.FACES_URL))
        // 두 번째도 같으면 더 하지 않고 실패로 끝낸다(끝없이 되풀이하지 않음).
        val t = Server()
        t.faceBody = """{"code":"23503"}"""
        t.faceStatus = ArrayDeque(listOf(409, 409, 409, 409))
        val out = PhotoPeopleRules.upload(listOf(fresh(1, center())), arrayOfNulls(1), ::newId, t::call)
        assertEquals(PhotoPeopleRules.Sent.Failed("stale"), out)
        assertEquals(2, t.posts(PhotoPeopleRules.FACES_URL))
    }

    @Test
    fun serverRefusalStopsWithoutRepeating() {
        val s = Server()
        s.faceStatus = ArrayDeque(listOf(403))
        val out = PhotoPeopleRules.upload(listOf(fresh(1, center())), arrayOfNulls(1), ::newId, s::call)
        assertEquals(PhotoPeopleRules.Sent.Denied, out)
        assertEquals(1, s.posts(PhotoPeopleRules.FACES_URL))
        val end = PhotoPeopleRules.endOf(out)
        assertEquals(PhotoPeopleRules.End.Denied, end)
        // 거절·꺼짐은 다시 시도도 이어 하기도 없고, 쉬는 시간이 있다.
        for (e in listOf(PhotoPeopleRules.End.Denied, PhotoPeopleRules.End.Off)) {
            for (attempt in 0..5) assertEquals(e.name, PhotoPeopleRules.Decision(PhotoPeopleRules.Verdict.Success, false), PhotoPeopleRules.decide(e, attempt))
        }
        assertTrue(PhotoPeopleRules.restAfter(PhotoPeopleRules.End.Denied) >= 24L * 60 * 60 * 1000)
        assertEquals(60L * 60 * 1000, PhotoPeopleRules.restAfter(PhotoPeopleRules.End.Off))
        assertEquals(0L, PhotoPeopleRules.restAfter(PhotoPeopleRules.End.Finished))
        // 서버가 줄을 받지 않으면(400) 그 몫만 건너뛴다 — 같은 줄로 끝없이 막히지 않는다.
        val r = Server()
        r.faceStatus = ArrayDeque(listOf(400))
        assertEquals(PhotoPeopleRules.Sent.Ok, PhotoPeopleRules.upload(listOf(fresh(1, center())), arrayOfNulls(1), ::newId, r::call))
        assertEquals(1, r.posts(PhotoPeopleRules.FACES_URL))
        // 비교 얼굴을 못 받으면 얼굴을 올리지 않는다.
        val n = PhotoPeopleRules.upload(listOf(fresh(1, center())), arrayOfNulls(1), ::newId) { reply(PhotoPeopleRules.NETWORK, null) }
        assertEquals(PhotoPeopleRules.Sent.Failed("network"), n)
    }

    // ── 상한 ──

    @Test
    fun dailyRunAndDataLimitsAndBoundedRetries() {
        var b = PhotoPeopleRules.Budget()
        repeat(PhotoPeopleRules.RUNS_PER_DAY) {
            assertTrue(b.canRun("2026-12-24"))
            b = b.started("2026-12-24")
        }
        assertFalse(b.canRun("2026-12-24"))
        // 날이 바뀌면 다시 센다.
        assertTrue(b.canRun("2026-12-25"))
        val heavy = PhotoPeopleRules.Budget().used("2026-12-24", PhotoPeopleRules.DAY_BYTES)
        assertFalse(heavy.canRun("2026-12-24"))
        assertTrue(heavy.spent("2026-12-24"))
        assertFalse(heavy.spent("2026-12-25"))
        assertEquals(b, PhotoPeopleRules.decodeBudget(PhotoPeopleRules.encodeBudget(b)))
        for (bad in listOf(null, "", "x,1,2", "2026-12-24,-1,0", "2026-12-24,1", "2026-12-24,a,b")) assertEquals(PhotoPeopleRules.Budget(), PhotoPeopleRules.decodeBudget(bad))
        // 2026-12-27 사용자 결정(배터리·데이터 아끼지 않기): 안드로이드의 10분 안쪽으로 돌고 바로 이어 하며, 종일 이어 돌아도 횟수 상한에 닿지 않는다.
        assertTrue(PhotoPeopleRules.RUN_MS in 7L * 60 * 1000..9L * 60 * 1000)
        assertEquals(0L, PhotoPeopleRules.MORE_DELAY_MIN)
        assertTrue(PhotoPeopleRules.PER_RUN >= 3000)
        assertTrue(PhotoPeopleRules.RUNS_PER_DAY * PhotoPeopleRules.RUN_MS >= 24L * 60 * 60 * 1000)
        assertTrue(PhotoPeopleRules.ROWS_MAX >= PhotoPeopleRules.CHUNK * PhotoFaceRules.MAX_FACES)
        // 잠깐 실패는 정해진 횟수까지만 다시 한다.
        for (e in listOf(PhotoPeopleRules.End.SendFailed, PhotoPeopleRules.End.ListFailed, PhotoPeopleRules.End.ModelFailed, PhotoPeopleRules.End.Crashed)) {
            assertEquals(PhotoPeopleRules.Verdict.Retry, PhotoPeopleRules.decide(e, 0).verdict)
            assertEquals(PhotoPeopleRules.Verdict.Success, PhotoPeopleRules.decide(e, PhotoPeopleRules.AUTO_RETRIES - 1).verdict)
            assertFalse(PhotoPeopleRules.decide(e, 0).chain)
        }
        assertEquals(PhotoPeopleRules.Decision(PhotoPeopleRules.Verdict.Success, true), PhotoPeopleRules.decide(PhotoPeopleRules.End.Leftover, 0))
        for (e in listOf(PhotoPeopleRules.End.Capped, PhotoPeopleRules.End.Blocked, PhotoPeopleRules.End.SignedOut, PhotoPeopleRules.End.Finished, PhotoPeopleRules.End.Busy)) {
            assertEquals(e.name, PhotoPeopleRules.Decision(PhotoPeopleRules.Verdict.Success, false), PhotoPeopleRules.decide(e, 0))
        }
        val now = 1_765_000_000_000L
        assertTrue(PhotoPeopleRules.resting(now + 1000, now, 125, 125))
        assertFalse(PhotoPeopleRules.resting(now, now, 125, 125))
        assertFalse(PhotoPeopleRules.resting(0L, now, 125, 125))
        // 폰 시계가 바뀌어 쉬는 끝이 너무 멀면 쉬지 않는다.
        assertFalse(PhotoPeopleRules.resting(now + PhotoPeopleRules.DENIED_REST_MS + 1, now, 125, 125))
        // 새 판을 설치하면 옛 판이 적은 쉼(판 번호 없음 = 0, 또는 앞 판)을 버리고 바로 시작한다.
        for (old in listOf(0, 124)) assertFalse(PhotoPeopleRules.resting(now + 1000, now, old, 125))
    }

    // ── 위젯 세션 ──

    private class MemoryVault : WidgetVault {
        var value: String? = null
        override fun exists() = value != null
        override fun read() = value
        override fun write(value: String) { this.value = value }
        override fun clear() { value = null }
    }

    private class FakeHttp : WidgetHttp {
        val sent = ArrayList<WidgetRequest>()
        var status = 201
        override fun send(request: WidgetRequest): WidgetResponse {
            sent.add(request)
            if (request.url == WidgetRules.HANDOFF) return WidgetResponse(200, """{"session":{"access_token":"a1","refresh_token":"r1","expires_in":3600,"user":{"id":"11111111-2222-4333-8444-555555555555"}}}""")
            if (request.url.contains("app_workspace_members") || request.url.contains("workspace_id&")) return WidgetResponse(200, """[{"workspace_id":"aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"}]""")
            if (request.method == "GET" && !request.url.contains("app_photo_")) return WidgetResponse(200, """[{"workspace_id":"aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"}]""")
            return WidgetResponse(status, if (request.method == "GET") "[]" else "")
        }
    }

    @Test
    fun sessionSendsWithTheSignedInWorkspaceAndReportsRefusal() {
        val http = FakeHttp()
        val session = WidgetSession(http, MemoryVault()) { 1_000_000_000_000L }
        assertTrue(session.consume("abcDEF0123456789_-abcDEF0123456789", "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk") is WidgetSession.Outcome.Ok)
        http.sent.clear()
        val rows = listOf(PhotoPeopleRules.Placed(fresh(1, center()), "cluster", null, clusterC, null))
        val ok = session.people(PhotoPeopleRules.Ask("POST", PhotoPeopleRules.PREFER_IGNORE) { PhotoPeopleRules.FACES_URL to PhotoPeopleRules.facesBody(it, rows) })
        assertEquals(PhotoPeopleRules.Sent.Ok, PhotoPeopleRules.sent(ok))
        assertTrue(ok.sent in 300..1000) // 얼굴 줄 하나: 숫자값까지 1KB 안
        val post = http.sent.last()
        assertEquals(PhotoPeopleRules.FACES_URL, post.url)
        assertEquals(PhotoPeopleRules.PREFER_IGNORE, post.headers["Prefer"])
        assertTrue(post.body!!.contains("\"workspace_id\":\"$ws\""))
        http.status = 403
        val denied = session.people(PhotoPeopleRules.Ask("POST", PhotoPeopleRules.PREFER_IGNORE) { PhotoPeopleRules.FACES_URL to PhotoPeopleRules.facesBody(it, rows) })
        assertEquals(PhotoPeopleRules.Sent.Denied, PhotoPeopleRules.sent(denied))
        // 허용 모양이 아닌 요청은 서버로 나가지 않는다.
        val n = http.sent.size
        val blocked = session.people(PhotoPeopleRules.Ask("POST", null) { PhotoPeopleRules.FACES_URL to "[{\"state\":\"me\"}]" })
        assertEquals(PhotoPeopleRules.NETWORK, blocked.status)
        assertFalse(http.sent.drop(n).any { it.url == PhotoPeopleRules.FACES_URL })
        val signedOut = WidgetSession(FakeHttp(), MemoryVault()) { 1L }
        assertEquals(PhotoPeopleRules.Sent.SignedOut, PhotoPeopleRules.sent(signedOut.people(PhotoPeopleRules.Ask("GET", null) { PhotoPeopleRules.looseUrl(it) to null })))
    }

    // ── 묶기 뒷정리(숨긴 묶음 비우기 · 자리 없는 얼굴 다시 묶기) ──

    private val faceX = "44444444-0000-4000-8000-00000000000a"
    private val faceY = "44444444-0000-4000-8000-00000000000b"
    private val faceZ = "44444444-0000-4000-8000-00000000000c"
    private val hiddenH = "22222222-0000-4000-8000-0000000000aa"
    private val now = 1_800_000_000_000L

    private fun hexJson(v: FloatArray) = PhotoPeopleRules.hex(v).replace("\\", "\\\\")
    private fun looseBody(vararg rows: Pair<String, FloatArray>) = rows.joinToString(",", "[", "]") { (id, v) -> """{"id":"$id","embedding":"${hexJson(v)}"}""" }

    /** 뒷정리용 가짜 서버: 주소 종류별로 정해 둔 답을 주고, 받은 요청(방식·주소·본문)을 차례로 적는다. 허용 모양이 아니면 시험이 떨어진다. */
    private inner class TidyServer {
        val asks = ArrayList<Triple<String, String, String?>>()
        var staleHidden = "[]"
        var loose = "[]"
        var nots = "[]"
        var known = knownBody()
        var ignoreStatus = 204
        var dropStatus = 204
        var seatStatus = ArrayDeque<Int>()
        var clusterStatus = 201

        fun call(ask: PhotoPeopleRules.Ask): PhotoPeopleRules.Reply {
            val (url, body) = ask.build(ws)
            assertTrue(ask.method + " " + url, WidgetRules.allowed(ask.method, url))
            assertTrue(ask.method + " " + url, WidgetRules.allowedParts(ask.method, url, body, null))
            asks += Triple(ask.method, url, body)
            val stale409 = """{"code":"23503","message":"x"}"""
            return when {
                ask.method == "GET" && url.contains("hidden_at=lt.") -> reply(200, staleHidden)
                ask.method == "GET" && url == PhotoPeopleRules.looseUrl(ws) -> reply(200, loose)
                ask.method == "GET" && url.contains("app_photo_face_nots") -> reply(200, nots)
                url == PhotoPeopleSmall.KNOWN_URL -> reply(200, known)
                ask.method == "GET" -> reply(200, "[]")
                ask.method == "PATCH" && url.contains("&cluster_id=in.(") -> reply(ignoreStatus)
                ask.method == "PATCH" -> (seatStatus.removeFirstOrNull() ?: 204).let { reply(it, if (it == 409) stale409 else "") }
                ask.method == "DELETE" -> reply(dropStatus)
                ask.method == "POST" && url == PhotoPeopleRules.CLUSTERS_URL -> reply(clusterStatus)
                else -> reply(400)
            }
        }

        fun kinds() = asks.map { (m, u, _) ->
            when {
                u.contains("hidden_at=lt.") -> "stale"
                u == PhotoPeopleRules.looseUrl(ws) -> "loose"
                u.contains("app_photo_face_nots") -> "nots"
                m == "PATCH" && u.contains("&cluster_id=in.(") -> "ignore"
                m == "PATCH" -> "seat"
                m == "DELETE" -> "drop"
                m == "POST" && u == PhotoPeopleRules.CLUSTERS_URL -> "group"
                u == PhotoPeopleSmall.KNOWN_URL -> "known"
                else -> "$m?"
            }
        }
        fun seats() = asks.filter { it.first == "PATCH" && !it.second.contains("&cluster_id=in.(") }
    }

    private fun tidy(s: TidyServer, holder: Array<PhotoPeopleRules.Known?> = arrayOfNulls(1)) = PhotoPeopleRules.tidy(now, holder, ::newId, s::call)

    @Test
    fun tidyAddressesAndBodiesAreFixed() {
        // 숨긴 때 기준: 10분 + 시계 여유 5분 전, UTC 초까지.
        assertEquals(java.time.Instant.ofEpochMilli(now - 15L * 60 * 1000).toString().substring(0, 19) + "Z", PhotoPeopleRules.hiddenBefore(now))
        val before = PhotoPeopleRules.hiddenBefore(now)
        val stale = PhotoPeopleRules.staleHiddenUrl(ws, before)
        val loose = PhotoPeopleRules.looseUrl(ws)
        val nots = PhotoPeopleRules.notsUrl(ws, listOf(faceX, faceY))
        val ignore = PhotoPeopleRules.ignoreUrl(ws, listOf(hiddenH))
        val drop = PhotoPeopleRules.dropUrl(ws, listOf(hiddenH))
        val seat = PhotoPeopleRules.seatUrl(ws, listOf(faceX, faceY))
        for (u in listOf(stale, loose, nots)) {
            assertTrue(u, WidgetRules.allowed("GET", u))
            assertTrue(u, WidgetRules.allowedParts("GET", u, null, null))
            for (m in listOf("POST", "PATCH", "DELETE", "PUT")) assertFalse("$m $u", WidgetRules.allowed(m, u))
            assertFalse(u, u.contains("name") || u.contains("select=*") || u.contains("item_key") || u.contains("box"))
        }
        // 자리 없는 얼굴만 받는다(세 칸이 모두 빔, '안 모음' 아님, 이 모델 판, 숫자값 있음).
        for (part in listOf("person_id=is.null", "cluster_id=is.null", "cand_person_id=is.null", "state=in.(pending,cluster)", "model_ver=eq.sface:1", "embedding=not.is.null", "limit=100")) assertTrue(part, loose.contains(part))
        // 고치기: 숨긴 묶음의 얼굴을 '안 모음'으로(정해진 본문 하나), 자리 없는 얼굴에 자리 주기(세 칸이 아직 빈 줄만).
        assertTrue(WidgetRules.allowedParts("PATCH", ignore, PhotoPeopleRules.IGNORE_BODY, null))
        assertEquals("""{"state":"ignored","cluster_id":null,"embedding":null}""", PhotoPeopleRules.IGNORE_BODY)
        assertFalse(WidgetRules.allowedParts("PATCH", ignore, PhotoPeopleRules.seatBody("auto", personA, null, null), null))
        assertFalse(WidgetRules.allowedParts("PATCH", ignore, null, null))
        for (part in listOf("person_id=is.null", "cluster_id=is.null", "cand_person_id=is.null", "state=in.(pending,cluster)")) assertTrue(part, seat.contains(part))
        assertTrue(WidgetRules.allowedParts("PATCH", seat, PhotoPeopleRules.seatBody("auto", personA, null, null), null))
        assertTrue(WidgetRules.allowedParts("PATCH", seat, PhotoPeopleRules.seatBody("pending", null, null, personA), null))
        assertTrue(WidgetRules.allowedParts("PATCH", seat, PhotoPeopleRules.seatBody("cluster", null, clusterC, null), null))
        for (bad in listOf(
            PhotoPeopleRules.IGNORE_BODY, // '안 모음'은 숨긴 묶음 주소로만
            PhotoPeopleRules.seatBody("me", personA, null, null), PhotoPeopleRules.seatBody("ignored", null, null, null),
            PhotoPeopleRules.seatBody("pending", null, null, null), PhotoPeopleRules.seatBody("cluster", null, null, null),
            PhotoPeopleRules.seatBody("auto", personA, clusterC, null), PhotoPeopleRules.seatBody("auto", "x", null, null),
            """{"state":"auto","person_id":"$personA","cluster_id":null,"cand_person_id":null,"embedding":null}""",
            """{"state":"auto","person_id":"$personA","cluster_id":null,"cand_person_id":null,"box":[0,0,1,1]}""",
            """{"state":"auto","person_id":"$personA"}""", "[]", "", null,
        )) assertFalse(bad, WidgetRules.allowedParts("PATCH", seat, bad, null))
        // 지우기는 숨긴 채인 묶음 줄만. 얼굴 줄·사람 줄·'아님' 짝은 지우는 길이 없다.
        assertTrue(WidgetRules.allowed("DELETE", drop))
        assertTrue(WidgetRules.allowedParts("DELETE", drop, null, null))
        assertTrue(drop.contains("hidden_at=not.is.null"))
        assertFalse(WidgetRules.allowedParts("DELETE", drop, "{}", null))
        val rest = "https://xmlkxfjeagycwttklxjw.supabase.co/rest/v1/"
        for (bad in listOf(
            ignore, seat, loose, nots, stale, drop.replace("&hidden_at=not.is.null", ""), drop.replace(hiddenH, "x"),
            rest + "app_photo_clusters?workspace_id=eq.$ws", rest + "app_photo_faces?workspace_id=eq.$ws", rest + "app_photo_faces?workspace_id=eq.$ws&id=in.($faceX)",
            rest + "app_photo_people?workspace_id=eq.$ws&id=in.($personA)", rest + "app_photo_face_nots?workspace_id=eq.$ws&face_id=in.($faceX)",
        )) assertFalse(bad, WidgetRules.allowed("DELETE", bad))
        for (bad in listOf(
            seat.replace("&person_id=is.null", ""), seat.replace("&state=in.(pending,cluster)", ""), seat.replace(ws, "x"), seat + "&select=*",
            ignore.replace("cluster_id=in.", "person_id=in."), ignore + "&state=eq.me", rest + "app_photo_faces?workspace_id=eq.$ws", drop, stale, nots,
            rest + "app_photo_clusters?workspace_id=eq.$ws&id=in.($hiddenH)", rest + "app_photo_people?workspace_id=eq.$ws&id=in.($personA)",
        )) assertFalse(bad, WidgetRules.allowed("PATCH", bad))
        for (bad in listOf(stale.replace(before, "2026-12-24"), stale.replace(before, "$before&or=(id.not.is.null)"), stale.replace("limit=20", "limit=9999"), nots.replace("select=face_id,person_id", "select=*"), loose.replace("limit=100", "limit=5000"))) {
            assertFalse(bad, WidgetRules.allowed("GET", bad))
        }
        // 번호가 아닌 글·너무 많은 번호는 주소를 만들지 않는다.
        for (make in listOf<() -> String>(
            { PhotoPeopleRules.ignoreUrl(ws, emptyList()) }, { PhotoPeopleRules.ignoreUrl(ws, listOf("x")) }, { PhotoPeopleRules.dropUrl(ws, List(21) { hiddenH }) },
            { PhotoPeopleRules.seatUrl(ws, listOf("a,b")) }, { PhotoPeopleRules.notsUrl("x", listOf(faceX)) }, { PhotoPeopleRules.staleHiddenUrl(ws, "now()") },
        )) {
            try { make(); assertTrue("거절해야 함", false) } catch (_: IllegalArgumentException) { }
        }
    }

    @Test
    fun aFaceIsNeverSeatedWithAPersonItWasToldItIsNot() {
        val a = center()
        val b = center()
        fun known() = PhotoPeopleRules.Known().also { it.people[personA] = arrayListOf(near(a)); it.people[personB] = arrayListOf(near(b)) }
        // '아님'이 없으면 A에 자동으로 붙는다.
        val plain = PhotoPeopleRules.reseat(listOf(PhotoPeopleRules.Loose(faceX, near(a), emptySet())), known(), ::newId)
        assertEquals(listOf("auto" to personA), plain.seats.map { it.state to it.person })
        assertTrue(plain.newClusters.isEmpty())
        // A가 아니라고 했으면 A에는 붙이지도 묻지도 않는다 → 혼자 새 묶음 하나(다음 실행이 같은 얼굴을 또 받지 않게).
        val told = PhotoPeopleRules.reseat(listOf(PhotoPeopleRules.Loose(faceX, near(a), setOf(personA))), known(), ::newId)
        assertEquals(1, told.newClusters.size)
        assertEquals(listOf(Triple("cluster", told.newClusters[0], true)), told.seats.map { Triple(it.state, it.cluster, it.fresh) })
        assertTrue(told.seats.none { it.person == personA || it.cand == personA })
        // '아님' 짝을 다 받지 못했으면(모름) 사람과는 견주지 않는다.
        val unknown = PhotoPeopleRules.reseat(listOf(PhotoPeopleRules.Loose(faceX, near(a), null)), known(), ::newId)
        assertTrue(unknown.seats.all { it.state == "cluster" })
        // 같은 자리로 가는 얼굴은 요청 하나로, 사람·이미 있는 묶음이 앞이고 새 묶음이 뒤다. 서로 닮은 낯선 얼굴은 한 묶음.
        val c = center()
        val k = known().also { it.clusters[clusterC] = arrayListOf(near(c)) }
        val stranger = center()
        val plan = PhotoPeopleRules.reseat(
            listOf(
                PhotoPeopleRules.Loose(faceX, near(stranger), emptySet()), PhotoPeopleRules.Loose(faceY, near(a), emptySet()),
                PhotoPeopleRules.Loose(faceZ, near(stranger), emptySet()), PhotoPeopleRules.Loose("44444444-0000-4000-8000-00000000000d", near(c), emptySet()),
                PhotoPeopleRules.Loose("44444444-0000-4000-8000-00000000000e", near(a), emptySet()),
            ),
            k, ::newId,
        )
        assertEquals(listOf("auto", "cluster", "cluster"), plan.seats.map { it.state })
        assertEquals(listOf(false, false, true), plan.seats.map { it.fresh })
        assertEquals(listOf(faceY, "44444444-0000-4000-8000-00000000000e"), plan.seats[0].faces)
        assertEquals(clusterC, plan.seats[1].cluster)
        assertEquals(listOf(faceX, faceZ), plan.seats[2].faces)
        assertEquals(listOf(plan.seats[2].cluster), plan.newClusters)
        // 답 읽기: 깨진 줄은 건너뛰고 모양이 틀리면 모름.
        assertEquals(listOf(faceX), PhotoPeopleRules.looseFaces("""[{"id":"$faceX","embedding":"${hexJson(a)}"},{"id":"x","embedding":"${hexJson(a)}"},{"id":"$faceY","embedding":"zz"}]""")!!.map { it.first })
        assertNull(PhotoPeopleRules.looseFaces("{}"))
        val n = PhotoPeopleRules.nots("""[{"face_id":"$faceX","person_id":"$personA"},{"face_id":"$faceX","person_id":"$personB"}]""")!!
        assertEquals(setOf(personA, personB), n.byFace[faceX])
        assertFalse(n.full)
        assertNull(PhotoPeopleRules.nots("""[{"face_id":"$faceX"}]"""))
        assertTrue(PhotoPeopleRules.nots(List(1000) { """{"face_id":"$faceX","person_id":"$personA"}""" }.joinToString(",", "[", "]"))!!.full)
    }

    @Test
    fun tidyEmptiesOldHiddenGroupsFacesFirstThenTheGroupRow() {
        // 정리할 것이 없으면 읽기 두 번뿐(숨긴 묶음·자리 없는 얼굴) — 비교할 얼굴도 받지 않는다.
        val idle = TidyServer()
        assertEquals(PhotoPeopleRules.Sent.Ok, tidy(idle))
        assertEquals(listOf("stale", "loose"), idle.kinds())
        assertTrue(idle.asks[0].second.contains("hidden_at=lt." + PhotoPeopleRules.hiddenBefore(now)))
        // 숨긴 지 오래된 묶음: 얼굴을 먼저 '안 모음'으로(숫자값 비움), 그다음 묶음 줄 지우기.
        val s = TidyServer().also { it.staleHidden = """[{"id":"$hiddenH"}]""" }
        assertEquals(PhotoPeopleRules.Sent.Ok, tidy(s))
        assertEquals(listOf("stale", "ignore", "drop", "loose"), s.kinds())
        assertEquals(PhotoPeopleRules.IGNORE_BODY, s.asks[1].third)
        assertTrue(s.asks[1].second.endsWith("&cluster_id=in.($hiddenH)"))
        assertTrue(s.asks[2].second.endsWith("&hidden_at=not.is.null&id=in.($hiddenH)"))
        // 얼굴 고치기가 안 되면 묶음 줄을 지우지 않는다(지우면 그 얼굴들이 자리 없는 얼굴이 되어 숨긴 묶음이 다시 나온다).
        for (status in listOf(503, 400, 403)) {
            val f = TidyServer().also { it.staleHidden = """[{"id":"$hiddenH"}]"""; it.ignoreStatus = status }
            val r = tidy(f)
            assertFalse("$status", f.kinds().contains("drop"))
            when (status) {
                503 -> assertEquals(PhotoPeopleRules.Sent.Failed("http_503"), r)
                403 -> assertEquals(PhotoPeopleRules.Sent.Denied, r) // 서버가 거절하면 멈춘다(되풀이하지 않음)
                else -> assertEquals(PhotoPeopleRules.Sent.Ok, r) // 서버가 줄을 받지 않으면 이번 정리만 건너뛴다
            }
        }
        // 서버가 읽기부터 받지 않으면(400 — 서버 표가 아직 옛 모양) 정리만 건너뛴다: 사진 훑기를 막지 않는다.
        val old = object { val asks = ArrayList<String>() }
        assertEquals(PhotoPeopleRules.Sent.Ok, PhotoPeopleRules.tidy(now, arrayOfNulls(1), ::newId) { ask -> old.asks += ask.method; reply(400, """{"code":"42703"}""") })
        assertEquals(listOf("GET"), old.asks)
        // 읽지 못하면 아무것도 고치지 않는다.
        val broken = TidyServer().also { it.staleHidden = "{}" }
        assertEquals(PhotoPeopleRules.Sent.Failed("shape"), tidy(broken))
        assertEquals(listOf("stale"), broken.kinds())
    }

    @Test
    fun tidySeatsLooseFacesAndRetriesOnlyWhatIsLeft() {
        val a = center()
        val stranger = center()
        val s = TidyServer().also {
            it.loose = looseBody(faceX to near(a), faceY to near(stranger), faceZ to near(a))
            it.known = knownBody(personA, near(a))
            it.nots = """[{"face_id":"$faceZ","person_id":"$personA"}]"""
        }
        val holder = arrayOfNulls<PhotoPeopleRules.Known>(1)
        assertEquals(PhotoPeopleRules.Sent.Ok, tidy(s, holder))
        // 차례: 숨긴 묶음 → 자리 없는 얼굴 → 그 얼굴들의 '아님' → 비교할 얼굴 → 사람 자리 → 새 묶음 줄 → 새 묶음 자리.
        assertEquals(listOf("stale", "loose", "nots", "known", "seat", "group", "seat", "seat"), s.kinds())
        assertTrue(s.asks[2].second.endsWith("face_id=in.($faceX,$faceY,$faceZ)"))
        val seats = s.seats()
        // X는 A에 자동으로, Y(낯선 얼굴)와 Z(A가 아니라고 한 얼굴)는 저마다 새 묶음으로.
        assertTrue(seats[0].second.endsWith("&id=in.($faceX)"))
        assertEquals(PhotoPeopleRules.seatBody("auto", personA, null, null), seats[0].third)
        assertTrue(seats.drop(1).all { it.third!!.startsWith("""{"state":"cluster","person_id":null,"cluster_id":"33333333-""") })
        assertEquals(setOf(faceY, faceZ), seats.drop(1).map { it.second.substringAfter("&id=in.(").dropLast(1) }.toSet())
        // 받아 둔 비교 얼굴은 뒤따르는 사진 올리기가 그대로 쓴다(새 묶음 둘이 더해짐).
        assertEquals(2, holder[0]!!.clusters.size)

        // 가리킨 사람이 방금 없어졌으면(23503) 목록을 다시 받아, 아직 자리를 못 준 얼굴만 한 번 더 한다.
        val t = TidyServer().also {
            it.loose = looseBody(faceX to near(a), faceY to near(a))
            it.known = knownBody(personA, near(a))
            it.seatStatus = ArrayDeque(listOf(409))
        }
        assertEquals(PhotoPeopleRules.Sent.Ok, tidy(t))
        assertEquals(listOf("stale", "loose", "nots", "known", "seat", "known", "seat"), t.kinds())
        // 두 번 다 없어졌다고 하면 멈춘다(끝없이 돌지 않는다).
        val u = TidyServer().also {
            it.loose = looseBody(faceX to near(a))
            it.known = knownBody(personA, near(a))
            it.seatStatus = ArrayDeque(listOf(409, 409))
        }
        assertEquals(PhotoPeopleRules.Sent.Failed("stale"), tidy(u))
        assertEquals(2, u.seats().size)
        // 서버가 거절(403)하면 멈추고, 줄을 받지 않으면(400) 이번 정리만 건너뛴다. 새 묶음 줄이 안 만들어지면 그 묶음으로는 옮기지 않는다.
        val d = TidyServer().also { it.loose = looseBody(faceX to near(a)); it.known = knownBody(personA, near(a)); it.seatStatus = ArrayDeque(listOf(403)) }
        assertEquals(PhotoPeopleRules.Sent.Denied, tidy(d))
        val r = TidyServer().also { it.loose = looseBody(faceX to near(a)); it.known = knownBody(personA, near(a)); it.seatStatus = ArrayDeque(listOf(400)) }
        assertEquals(PhotoPeopleRules.Sent.Ok, tidy(r))
        val g = TidyServer().also { it.loose = looseBody(faceX to near(stranger)); it.clusterStatus = 503 }
        assertEquals(PhotoPeopleRules.Sent.Failed("http_503"), tidy(g))
        assertTrue(g.seats().isEmpty())
        // '아님' 짝을 읽지 못하면 얼굴을 옮기지 않는다.
        val n = TidyServer().also { it.loose = looseBody(faceX to near(a)); it.nots = "{}" }
        assertEquals(PhotoPeopleRules.Sent.Failed("shape"), tidy(n))
        assertTrue(n.seats().isEmpty())
    }

    // ── 작업 파일이 지키는 것(원본 사진을 보내지 않음, 꺼져 있으면 아무것도 하지 않음, 로그) ──

    @Test
    fun workerChecksTheServerSwitchFirstAndKeepsPhotosOnThePhone() {
        val src = File("src/github/java/kr/or/kptu/work/PhotoPeople.kt").readText()
        val run = src.substring(src.indexOf("private fun run("))
        // 서버 허용을 먼저 묻고, 꺼져 있으면 사진 목록을 읽기 전에 끝낸다.
        val feature = run.indexOf("WidgetRules.FEATURES")
        val off = run.indexOf("false -> return PhotoPeopleRules.End.Off")
        val listing = run.indexOf("PhotoPeople.photos(ctx, fresh = true)")
        val model = run.indexOf("finder.open()")
        assertTrue(feature in 0 until off && off < listing && listing < model)
        // 쉬는 중·오늘 몫 끝은 서버에 묻기 전에 본다.
        assertTrue(run.indexOf("PhotoPeople.resting(ctx)") in 0 until feature)
        assertTrue(run.indexOf("canRun(today())") in 0 until feature)
        // 사진은 PhotoFaceReader 한 곳에서 줄여 읽고 버린다. 두 파일 모두 원본을 바이트로 열거나 파일로 쓰거나 다른 주소로 보내지 않는다. 읽는 곳에는 로그도 없다.
        assertTrue(src.contains("PhotoFaceReader.read("))
        val reader = File("src/github/java/kr/or/kptu/work/PhotoFaceReader.kt").readText()
        assertTrue(reader.contains("setTargetSize(") && reader.contains("OutOfMemoryError"))
        assertFalse(reader.contains("Log."))
        for (bad in listOf("openInputStream", "openFileDescriptor", "FileOutputStream", "writeBytes", "writeText", "OkHttp", "http://", "https://", "session", "compress(")) assertFalse("읽는 파일에 $bad", reader.contains(bad))
        // 읽는 사진 번호를 먼저 적고 읽는다(앱째 죽으면 다음 실행이 그 사진을 뒤로 미룬다).
        assertTrue(src.indexOf("PhotoPeople.reading(ctx, id)") in 0 until src.indexOf("PhotoFaceReader.read("))
        for (bad in listOf("openInputStream", "openFileDescriptor", "FileOutputStream", "writeBytes", "writeText", "OkHttp", "http://", "https://", "WidgetPart", "Notification", "compress(")) {
            assertFalse("작업 파일에 $bad", src.contains(bad))
        }
        // 서버 요청은 위젯 세션의 한 길로만 나간다.
        assertEquals(1, Regex("session\\.people\\(").findAll(src).count())
        // 로그에는 오류 종류·끝 모양 이름·정해진 까닭 글만 남는다.
        Regex("""Log\.\w\(PhotoPeople\.TAG, ([^)]*)\)""").findAll(src).forEach { m ->
            val arg = m.groupValues[1]
            assertTrue(m.value, arg.contains("javaClass.simpleName") || arg.contains("end.name") || arg.contains("sent.reason"))
        }
        // 조건: 배터리 부족 아님 + 인터넷 연결. 거절·꺼짐이면 쉰다.
        assertFalse(src.contains("setRequiresBatteryNotLow"))
        assertTrue(src.contains("ExistingPeriodicWorkPolicy.UPDATE"))
        assertTrue(src.contains("PhotoPeople.rest(ctx, PhotoPeopleRules.restAfter(end))"))
        assertTrue(src.contains("PhotoPeopleRules.decide(end, runAttemptCount)"))
        // 쉼은 적은 앱 판과 함께 남기고, 앱을 열 때·로그인된 뒤 두 곳에서 다시 건다.
        assertTrue(src.contains("putInt(KEY_REST_VER, BuildConfig.VERSION_CODE)"))
        val main = File("src/main/java/kr/or/kptu/work/MainActivity.kt").readText()
        assertEquals(1, Regex("PhotoPeople\\.sync\\(applicationContext\\)").findAll(main).count())
        assertEquals(2, Regex("if \\(ok\\) WidgetGuard\\.run \\{ PhotoPeople\\.sync\\(app\\) }").findAll(main).count())
        // 플레이 판에는 기능이 없다(빈 판).
        val play = File("src/play/java/kr/or/kptu/work/PhotoPeople.kt").readText()
        assertTrue(play.contains("available: Boolean = false"))
        for (bad in listOf("mlkit", "WorkManager", "onnxruntime")) assertFalse(play.contains(bad))
        // 폰은 사람 이름 표를 건드리지 않고, '아님' 짝 표는 읽기만 한다(묶기 뒷정리 — 쓰기·지우기 길이 없다).
        val rules = File("src/main/java/kr/or/kptu/work/PhotoPeopleRules.kt").readText()
        assertFalse(rules.contains("app_photo_people?") || rules.contains("\"app_photo_people\""))
        val notsUrl = PhotoPeopleRules.notsUrl(ws, listOf(faceX))
        assertTrue(WidgetRules.allowed("GET", notsUrl))
        for (m in listOf("POST", "PATCH", "DELETE", "PUT")) assertFalse(m, WidgetRules.allowed(m, notsUrl))
        // 묶기 뒷정리는 사진 목록을 읽기 전에, 서버 허용을 확인한 뒤에 한다.
        val tidy = run.indexOf("PhotoPeopleRules.tidy(")
        assertTrue(off < tidy && tidy < listing)
        // 견줄 얼굴(폰의 암호화 사본 → 서버 확인)은 서버 허용을 확인한 뒤, 사진을 읽기 전에.
        assertTrue(run.indexOf("PhotoPeopleRules.loadKnown(") in off until listing)
    }
}
