package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * PHO5 ⑤(요청 #4092 ④, 설계 docs/design/photo-similar-words.md, DB 20261211230000_photo_looks): 생김새가 닮은 폰 사진 찾기 규칙.
 * - 숫자 묶음 → 8비트 사본(폰), 닮은 사진 고르기(문턱·상위 10·자기 자신 빼기), 사본 파일, 이번에 볼 사진.
 * - 위젯 세션이 보내도 되는 주소·줄 모양만(남의 표·다른 출처·다른 칸·고치기는 막힘).
 * 시험 자료는 합성 숫자 묶음·가짜 사진 번호만 쓴다. 실제 사진·사용자 자료 없음.
 */
class PhotoLooksTest {
    private val ws = "11111111-2222-4333-8444-555555555555"
    private val other = "99999999-2222-4333-8444-555555555555"
    private val ver = PhotoLooksRules.modelVer(7)

    /** 합성 숫자 묶음: 차원 dim, 씨앗 seed에서 나온 고른 값. */
    private fun vec(seed: Int, dim: Int = 16): FloatArray {
        var x = seed * 2654435761L + 12345L
        return FloatArray(dim) {
            x = (x * 6364136223846793005L + 1442695040888963407L)
            ((x ushr 33).toInt() % 2000 - 1000) / 1000f
        }
    }

    /** a에 작은 흔들림을 더한 '닮은' 숫자 묶음. */
    private fun near(a: FloatArray, seed: Int, amount: Float = 0.05f): FloatArray {
        val n = vec(seed, a.size)
        return FloatArray(a.size) { a[it] + n[it] * amount }
    }

    private fun cos(a: FloatArray, b: FloatArray): Float {
        val ua = PhotoLooksRules.unit(a)!!
        val ub = PhotoLooksRules.unit(b)!!
        return ua.indices.sumOf { (ua[it] * ub[it]).toDouble() }.toFloat()
    }

    // ── 닮은 사진 고르기 ──

    @Test
    fun topPicksSimilarPhotosAboveThresholdWithoutItself() {
        val dim = 64
        val s = PhotoLooksRules.Store(ver, dim)
        val a = vec(10, dim)
        s.put(1L, PhotoLooksRules.quantize(a)!!)
        s.put(2L, PhotoLooksRules.quantize(near(a, 11))!!)
        s.put(3L, PhotoLooksRules.quantize(near(a, 12, 0.3f))!!)
        s.put(4L, PhotoLooksRules.quantize(vec(13, dim))!!)
        s.put(5L, ByteArray(dim)) // 읽지 못한 사진(0 숫자 묶음)은 닮은 사진이 되지 않는다.
        val q = PhotoLooksRules.quantize(a)!!
        val top = s.top(q, self = 1L)
        assertEquals(listOf(2L, 3L), top.map { it.id })
        assertTrue(top[0].score > top[1].score && top.all { it.score in PhotoLooksRules.THRESHOLD..1f })
        assertEquals(listOf(2L), s.top(q, self = 1L, max = 1).map { it.id })
        assertTrue(s.top(q, self = 1L, max = 0).isEmpty())
        // 문턱을 높이면 아주 닮은 것만.
        assertEquals(listOf(2L), s.top(q, self = 1L, threshold = 0.995f).map { it.id })
    }

    @Test
    fun topKeepsAtMostTenBestInOrder() {
        val dim = 32
        val s = PhotoLooksRules.Store(ver, dim)
        val a = vec(20, dim)
        for (i in 1..15) s.put(i.toLong(), PhotoLooksRules.quantize(near(a, 100 + i, 0.01f * i))!!)
        val top = s.top(PhotoLooksRules.quantize(a)!!, self = 99L)
        assertEquals(PhotoLooksRules.MAX_ALIKES, top.size)
        assertEquals(top.sortedByDescending { it.score }, top)
        assertFalse(top.any { it.id > 12L })
    }

    // ── 폰 사본 ──

    @Test
    fun storeFileRoundTripsAndRejectsBrokenFiles() {
        val dim = 8
        val s = PhotoLooksRules.Store(ver, dim)
        for (i in 1..5) s.put(i * 10L, PhotoLooksRules.quantize(vec(i, dim))!!)
        s.put(30L, PhotoLooksRules.quantize(vec(99, dim))!!) // 같은 사진은 한 줄(바꿔 씀)
        assertEquals(5, s.size)
        val back = PhotoLooksRules.Store.decode(s.encode())!!
        assertEquals(ver, back.ver)
        assertEquals(dim, back.dim)
        assertEquals(5, back.size)
        assertEquals(s.vector(30L)!!.toList(), back.vector(30L)!!.toList())
        val bytes = s.encode()
        assertNull(PhotoLooksRules.Store.decode(bytes.copyOf(bytes.size - 1)))
        assertNull(PhotoLooksRules.Store.decode(byteArrayOf(1, 2, 3)))
        assertNull(PhotoLooksRules.Store.decode(null))
        assertNull(PhotoLooksRules.Store.decode(bytes.copyOf().also { it[0] = 'X'.code.toByte() }))
        // 지워진 사진 빼기·받지 못한 묶음 빼기.
        assertEquals(2, back.retain(setOf(10L, 20L, 30L)))
        assertEquals(listOf(true, true, true, false, false), listOf(10L, 20L, 30L, 40L, 50L).map { back.has(it) })
        assertEquals(1, back.drop(listOf(20L, 77L)))
        assertFalse(back.has(20L))
        assertTrue(back.has(10L) && back.has(30L))
        assertEquals(s.vector(30L)!!.toList(), back.vector(30L)!!.toList())
    }

    @Test
    fun planTakesPhotosWithoutVectorsNewestFirst() {
        val s = PhotoLooksRules.Store(ver, 4)
        s.put(3L, ByteArray(4))
        s.put(5L, ByteArray(4))
        assertEquals(listOf(9L, 7L, 4L, 1L), PhotoLooksRules.plan(listOf(1L, 3L, 4L, 5L, 7L, 9L), s))
        assertEquals(listOf(9L, 7L), PhotoLooksRules.plan(listOf(1L, 3L, 4L, 5L, 7L, 9L), s, 2))
        assertTrue(PhotoLooksRules.plan(listOf(3L, 5L), s).isEmpty())
    }

    @Test
    fun endShapesCombineFailuresFirstThenLeftovers() {
        assertEquals(PhotoWordsRules.End.Finished, PhotoLooksRules.combine(PhotoWordsRules.End.Finished, PhotoWordsRules.End.Finished))
        assertEquals(PhotoWordsRules.End.Leftover, PhotoLooksRules.combine(PhotoWordsRules.End.Finished, PhotoWordsRules.End.Leftover))
        assertEquals(PhotoWordsRules.End.Leftover, PhotoLooksRules.combine(PhotoWordsRules.End.Leftover, PhotoWordsRules.End.Finished))
        assertEquals(PhotoWordsRules.End.SendFailed, PhotoLooksRules.combine(PhotoWordsRules.End.Leftover, PhotoWordsRules.End.SendFailed))
        assertEquals(PhotoWordsRules.End.SignedOut, PhotoLooksRules.combine(PhotoWordsRules.End.Finished, PhotoWordsRules.End.SignedOut))
        assertTrue(PhotoWordsRules.decide(PhotoLooksRules.combine(PhotoWordsRules.End.Finished, PhotoWordsRules.End.Leftover)).chain)
    }

    // ── 서버 주소·줄 모양(위젯 세션이 보내도 되는 것만) ──

    @Test
    fun onlyOwnPhoneLookUrlsAreAllowed() {
        // 숫자 묶음은 DB에 넣지도 읽지도 지우지도 않는다(요청 #3646, 0.5.60).
        val looks = WidgetRules.SUPABASE + "/rest/v1/app_photo_looks"
        for (q in listOf("", "?on_conflict=workspace_id,source,item_key,model_ver", "?workspace_id=eq.$ws&source=eq.phone&model_ver=neq.$ver"))
            for (m in listOf("GET", "POST", "PATCH", "DELETE")) assertFalse("$m $q", WidgetRules.allowed(m, looks + q))

        val clear = PhotoLooksRules.clearUrl(ws, listOf(1L, 22L, 333L))
        assertTrue(clear.endsWith("&kind=eq.look&item_key=in.(ms:1,ms:22,ms:333)"))
        assertTrue(WidgetRules.allowed("DELETE", clear))
        assertTrue(WidgetRules.allowedParts("DELETE", clear, null, null))
        assertFalse(WidgetRules.allowedParts("DELETE", clear, "[]", null))
        assertFalse(WidgetRules.allowed("DELETE", clear.replace("&kind=eq.look", "")))
        assertFalse(WidgetRules.allowed("DELETE", clear.replace("kind=eq.look", "kind=eq.face")))
        assertFalse(WidgetRules.allowed("DELETE", clear.replace("item_key=in.(ms:1,ms:22,ms:333)", "item_key=like.*")))
        assertFalse(WidgetRules.allowed("DELETE", WidgetRules.SUPABASE + "/rest/v1/app_photo_alikes?workspace_id=eq.$ws"))
        assertFalse(WidgetRules.allowed("DELETE", WidgetRules.SUPABASE + "/rest/v1/app_photo_words?workspace_id=eq.$ws&source=eq.phone"))
        val tooMany = (1L..(PhotoLooksRules.BATCH + 1L)).toList()
        assertTrue(runCatching { PhotoLooksRules.clearUrl(ws, tooMany) }.isFailure)

        assertFalse(WidgetRules.allowed("DELETE", PhotoWordsRules.URL))
    }

    @Test
    fun alikeRowsKeepTheirShape() {
        val rows = mapOf(
            1L to listOf(PhotoLooksRules.Alike(2L, 0.97f), PhotoLooksRules.Alike(3L, 0.9f)),
            2L to listOf(PhotoLooksRules.Alike(1L, 0.97f)),
        )
        val body = PhotoLooksRules.alikesBody(ws, ver, rows)
        assertTrue(PhotoLooksRules.allowedAlikesBody(body))
        assertTrue(WidgetRules.allowedParts("POST", PhotoLooksRules.ALIKES_URL, body, null))
        val list = MiniJson.list(MiniJson.parse(body))!!
        assertEquals(3, list.size)
        val one = MiniJson.obj(list[0])!!
        assertEquals(setOf("workspace_id", "source", "item_key", "kind", "other_source", "other_key", "score", "model_ver"), one.keys)
        assertEquals("look", one["kind"])
        assertEquals("ms:2", one["other_key"])
        for (bad in listOf(
            body.replaceFirst("\"other_key\":\"ms:2\"", "\"other_key\":\"ms:1\""),
            body.replaceFirst("\"kind\":\"look\"", "\"kind\":\"face\""),
            body.replaceFirst("\"score\":0.9700", "\"score\":1.5"),
            body.replaceFirst("\"other_source\":\"phone\"", "\"other_source\":\"onedrive\""),
            body.replaceFirst(ws, other),
        )) assertFalse(bad.take(120), PhotoLooksRules.allowedAlikesBody(bad))
        // 한 사진에 열한 장은 받지 않는다(만들 때도 열 장만).
        val eleven = mapOf(1L to (2L..12L).map { PhotoLooksRules.Alike(it, 0.9f) })
        assertEquals(PhotoLooksRules.MAX_ALIKES, MiniJson.list(MiniJson.parse(PhotoLooksRules.alikesBody(ws, ver, eleven)))!!.size)
        val forced = PhotoLooksRules.alikesBody(ws, ver, eleven).let { b ->
            b.dropLast(1) + "," + b.substring(1, b.indexOf('}') + 1).replace("\"ms:2\"", "\"ms:99\"") + "]"
        }
        assertFalse(PhotoLooksRules.allowedAlikesBody(forced))
    }

    // ── DBSIZE125 PR-B: 드라이브 조각(Edge photo-looks-drive) ──

    /** 서버가 돌려주는 조각 답 모양({"b","data"}) — 넣을 때 보낸 data를 그대로 돌려준다(서버는 내용을 바꾸지 않음). */
    private fun serverAnswer(putBody: String): String {
        val o = MiniJson.obj(MiniJson.parse(putBody))!!
        return "{\"b\":" + MiniJson.num(o["b"])!!.toLong() + ",\"data\":\"" + MiniJson.str(o["data"]) + "\"}"
    }

    @Test
    fun drivePartsRestoreTheSameSimilarPhotos() {
        val dim = 32
        val s = PhotoLooksRules.Store(ver, dim)
        val a = vec(40, dim)
        // 세 구간(0·1·5)에 걸친 사진. 닮은 무리와 다른 사진이 섞임.
        val ids = listOf(3L, 700L, 2047L, 2048L, 2100L, 4000L, 5 * 2048L + 9, 5 * 2048L + 2000)
        ids.forEachIndexed { i, id -> s.put(id, PhotoLooksRules.quantize(if (i % 3 == 2) vec(500 + i, dim) else near(a, 300 + i, 0.02f * (i + 1)))!!) }
        assertEquals(setOf(0L, 1L, 5L), s.buckets())
        val plan = PhotoLooksRules.drivePlan(s, emptyMap(), limit = 100)
        assertEquals(listOf(5L, 1L, 0L), plan.map { it.first }) // 새 사진(큰 번호) 조각부터
        val back = PhotoLooksRules.Store(ver, dim)
        val sent = HashMap<Long, String>()
        for ((b, part) in plan) {
            val body = PhotoLooksRules.drivePutBody(ver, b, part)
            assertTrue(PhotoLooksRules.allowedDrivePutBody(body))
            val (got, digest) = PhotoLooksRules.readDrivePart(serverAnswer(body), ver, dim, b)!!
            back.addAll(got)
            sent[b] = digest
        }
        assertEquals(s.size, back.size)
        // 옮긴 뒤에도 사진마다 닮은 사진·점수가 같다(사진 찾기가 같게 동작).
        for (id in ids) {
            val q = s.vector(id)!!
            assertTrue(q.contentEquals(back.vector(id)!!))
            assertEquals(s.top(q, id), back.top(q, id))
        }
        // 받은 그대로면 다시 올릴 것이 없다.
        assertTrue(PhotoLooksRules.drivePlan(back, sent).isEmpty())
        // 이 폰에 없는 사진은 받을 때 버린다.
        val kept = PhotoLooksRules.Store(ver, dim)
        for ((b, part) in plan) kept.addAll(PhotoLooksRules.readDrivePart(serverAnswer(PhotoLooksRules.drivePutBody(ver, b, part)), ver, dim, b)!!.first, keep = setOf(3L, 2100L))
        assertEquals(2, kept.size)
    }

    @Test
    fun drivePlanSendsOnlyChangedPartsAndEmptiesGoneOnes() {
        val dim = 8
        val s = PhotoLooksRules.Store(ver, dim)
        for (id in listOf(1L, 2L, 2049L, 3 * 2048L)) s.put(id, PhotoLooksRules.quantize(vec(id.toInt(), dim))!!)
        val sent = PhotoLooksRules.drivePlan(s, emptyMap(), limit = 100).associate { (b, p) -> b to PhotoLooksRules.digest(p.encode()) }
        assertTrue(PhotoLooksRules.drivePlan(s, sent).isEmpty())
        s.put(3 * 2048L + 1, PhotoLooksRules.quantize(vec(77, dim))!!)
        assertEquals(listOf(3L), PhotoLooksRules.drivePlan(s, sent).map { it.first })
        // 구간 1의 사진이 모두 지워지면 빈 조각을 올린다(드라이브의 옛 숫자가 되살아나지 않게).
        s.retain(setOf(1L, 2L, 3 * 2048L, 3 * 2048L + 1))
        val plan = PhotoLooksRules.drivePlan(s, sent)
        assertEquals(listOf(3L, 1L), plan.map { it.first })
        assertEquals(0, plan.first { it.first == 1L }.second.size)
        assertTrue(PhotoLooksRules.allowedDrivePutBody(PhotoLooksRules.drivePutBody(ver, 1L, plan.first { it.first == 1L }.second)))
        // 한 번에 limit개까지.
        val many = PhotoLooksRules.Store(ver, dim)
        for (b in 0L until 20L) many.put(b * 2048L, PhotoLooksRules.quantize(vec(b.toInt() + 1, dim))!!)
        assertEquals(PhotoLooksRules.DRIVE_PER_RUN, PhotoLooksRules.drivePlan(many, emptyMap()).size)
        assertEquals(19L, PhotoLooksRules.drivePlan(many, emptyMap()).first().first)
    }

    @Test
    fun driveRequestsAreNarrow() {
        val dim = 4
        val part = PhotoLooksRules.Store(ver, dim).apply { put(2048L + 5, PhotoLooksRules.quantize(vec(1, dim))!!) }
        val body = PhotoLooksRules.drivePutBody(ver, 1L, part)
        assertTrue(WidgetRules.allowed("POST", PhotoLooksRules.DRIVE_PUT_URL))
        assertTrue(WidgetRules.allowedParts("POST", PhotoLooksRules.DRIVE_PUT_URL, body, null))
        assertTrue(WidgetRules.allowed("GET", PhotoLooksRules.driveListUrl(ver)))
        assertTrue(WidgetRules.allowed("GET", PhotoLooksRules.driveGetUrl(ver, 12L)))
        assertTrue(WidgetRules.allowedParts("GET", PhotoLooksRules.driveGetUrl(ver, 12L), null, null))
        assertFalse(WidgetRules.allowedParts("GET", PhotoLooksRules.driveGetUrl(ver, 12L), "{}", null))
        assertFalse(WidgetRules.allowed("DELETE", PhotoLooksRules.DRIVE_PUT_URL))
        assertFalse(WidgetRules.allowed("GET", PhotoLooksRules.DRIVE_URL + "?action=get&ver=clip%3A7&b=007"))
        assertFalse(WidgetRules.allowed("GET", PhotoLooksRules.DRIVE_URL + "?action=list&ver=clip%3A7&workspace_id=$ws"))
        assertFalse(WidgetRules.allowed("POST", PhotoLooksRules.DRIVE_URL + "?action=delete"))
        // 몸통: 다른 구간 사진·다른 판·칸 더하기·깨진 base64는 보내지 않는다.
        val data = MiniJson.str(MiniJson.obj(MiniJson.parse(body))!!["data"])!!
        for (bad in listOf(
            body.replace("\"b\":1", "\"b\":2"),
            body.replace("\"ver\":\"$ver\"", "\"ver\":\"clip:8\""),
            body.dropLast(1) + ",\"workspace_id\":\"$ws\"}",
            body.replace(data, data.dropLast(4)),
            body.replace("\"b\":1", "\"b\":1.5"),
        )) assertFalse(bad.take(80), PhotoLooksRules.allowedDrivePutBody(bad))
        assertFalse(WidgetRules.allowedParts("POST", PhotoLooksRules.DRIVE_PUT_URL, body.replace("\"b\":1", "\"b\":2"), null))
        // 답: 다른 조각 번호·다른 차원·구간 밖 사진은 받지 않는다.
        val ans = serverAnswer(body)
        assertTrue(PhotoLooksRules.readDrivePart(ans, ver, dim, 1L) != null)
        assertNull(PhotoLooksRules.readDrivePart(ans, ver, dim, 2L))
        assertNull(PhotoLooksRules.readDrivePart(ans, ver, dim + 1, 1L))
        assertNull(PhotoLooksRules.readDrivePart(ans.replace("\"b\":1", "\"b\":0"), ver, dim, 0L))
        assertNull(PhotoLooksRules.readDrivePart("{\"b\":1,\"data\":\"!!\"}", ver, dim, 1L))
    }

    @Test
    fun shortDriveFailuresNeverCountAsEmpty() {
        val failed = { r: String -> PhotoWordsRules.Sent.Failed(r) }
        assertEquals(PhotoLooksRules.DriveAnswer.Ok, PhotoLooksRules.driveListAnswer(PhotoWordsRules.Sent.Ok))
        assertEquals(PhotoLooksRules.DriveAnswer.Empty, PhotoLooksRules.driveListAnswer(failed("http_409")))
        for (r in listOf("http_502", "http_500", "http_404", "network", "workspace"))
            assertEquals(r, PhotoLooksRules.DriveAnswer.Retry, PhotoLooksRules.driveListAnswer(failed(r)))
        assertEquals(PhotoLooksRules.DriveAnswer.Retry, PhotoLooksRules.driveListAnswer(PhotoWordsRules.Sent.SignedOut))
        assertEquals(PhotoLooksRules.DriveAnswer.Ok, PhotoLooksRules.drivePartAnswer(PhotoWordsRules.Sent.Ok))
        for (r in listOf("http_404", "http_422")) assertEquals(r, PhotoLooksRules.DriveAnswer.Empty, PhotoLooksRules.drivePartAnswer(failed(r)))
        for (r in listOf("http_409", "http_502", "network")) assertEquals(r, PhotoLooksRules.DriveAnswer.Retry, PhotoLooksRules.drivePartAnswer(failed(r)))
    }

    /** 새 사진이 없어도 조각이 모두 올라갈 때까지 올릴 것이 남아 있다고 본다(옛 판은 새 사진이 생길 때만 8개씩 올라가 멈춰 있었음). */
    @Test
    fun driveUploadContinuesUntilEveryPartIsSent() {
        val s = PhotoLooksRules.Store(ver, 4)
        for (b in 0L until 20L) s.put(b * 2048L, PhotoLooksRules.quantize(vec(b.toInt() + 1, 4))!!)
        val sent = HashMap<Long, String>()
        var runs = 0
        while (PhotoLooksRules.drivePlan(s, sent, 1).isNotEmpty()) {
            for ((b, part) in PhotoLooksRules.drivePlan(s, sent)) sent[b] = PhotoLooksRules.digest(part.encode())
            runs += 1
            assertTrue(runs <= 3)
        }
        assertEquals(3, runs)
        assertEquals(20, sent.size)
    }

    @Test
    fun driveListAndSentRecordShapes() {
        assertEquals(listOf(0L, 3L, 9L), PhotoLooksRules.readDriveList("{\"parts\":[{\"b\":9,\"size\":20},{\"b\":0,\"size\":20},{\"b\":3,\"size\":20}]}"))
        assertEquals(emptyList<Long>(), PhotoLooksRules.readDriveList("{\"parts\":[]}"))
        assertNull(PhotoLooksRules.readDriveList("[]"))
        assertNull(PhotoLooksRules.readDriveList("{\"parts\":[{\"b\":-1}]}"))
        assertNull(PhotoLooksRules.readDriveList("{\"parts\":[{\"b\":1.5}]}"))
        val d = "a".repeat(64)
        val text = PhotoLooksRules.sentEncode(ver, mapOf(5L to d, 1L to d))
        assertEquals("$ver\n1 $d\n5 $d\n", text)
        assertEquals(mapOf(1L to d, 5L to d), PhotoLooksRules.sentDecode(text, ver))
        assertTrue(PhotoLooksRules.sentDecode(text, "clip:8").isEmpty())
        assertTrue(PhotoLooksRules.sentDecode("$ver\nx y\n", ver).isEmpty())
        assertTrue(PhotoLooksRules.sentDecode(null, ver).isEmpty())
    }
}
