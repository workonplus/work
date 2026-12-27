package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException

/**
 * APP-뒤에서받기 ①(요청 #4226): 클라우드 → 폰 받기를 '뒤에서 올리기' 작업(BackUploadWorker)이 한다.
 * - 앱이 멈췄다(시스템이 작업을 멈춤·앱이 닫힘) 다시 걸려도 받은 자리부터 잇는다(임시 파일 길이 = 받은 만큼, Range).
 * - 옮기기는 복사가 다 끝난 뒤에만 원본을 휴지통으로. 하나라도 못 받으면(폴더째) 원본을 모두 둔다. 멈춘 동안에는 원본에 손대지 않는다.
 * - 서버로는 cloud-files media·trash 두 모양만, 다리 글에는 파일 이름·id가 없다.
 * 시험 자료는 모두 지어낸 값이다.
 */
class BackDownTest {
    @get:Rule
    val tmp = TemporaryFolder()

    private val user = "11111111-2222-4333-8444-555555555555"
    private val base = "https://xmlkxfjeagycwttklxjw.supabase.co"
    private val url = "$base/functions/v1/cloud-files"
    private var clock = 1_000_000_000_000L
    private val piece = BackDownRules.PIECE

    private fun root(): File = File(tmp.root, "phone").apply { mkdirs() }
    private fun store(): BackDownStore = BackDownStore(File(tmp.root, "back-down").apply { mkdirs() }) { clock }

    /** 지어낸 클라우드: id → 바이트. */
    private class Cloud {
        val files = HashMap<String, ByteArray>()
        val asked = ArrayList<Triple<String, Long, Long>>()
        val trashed = ArrayList<Pair<String, List<String>>>()
        var failAt: Long = -1
        var failRetry = true
        var stopAfter = Int.MAX_VALUE

        fun fetch(item: BackDownRules.Item, start: Long, end: Long): BackDownRules.Piece {
            asked.add(Triple(item.id, start, end))
            if (start == failAt) return BackDownRules.Piece.Failed(BackDownRules.SERVER, failRetry)
            val b = files[item.id] ?: return BackDownRules.pieceFailed(404)
            return BackDownRules.Piece.Got(b.copyOfRange(start.toInt(), (end + 1).toInt()), b.size.toLong())
        }

        fun trash(source: String, ids: List<String>): BackDownRules.Trashed {
            trashed.add(source to ids)
            return BackDownRules.Trashed.Ok(ids.size, 0)
        }
    }

    private fun bytes(n: Long, seed: Int): ByteArray = ByteArray(n.toInt()) { ((it * 31 + seed) and 0xff).toByte() }

    private fun item(i: Int, id: String, size: Long, dir: String = "Download", name: String = "가짜$i.bin", source: String = "od") =
        BackDownRules.Item(i, source, id, size, dir, name)

    private fun run(s: BackDownStore, batch: String, cloud: Cloud, stops: () -> Boolean = { false }) =
        BackDownRules.run(s, batch, root(), stopped = stops, trash = cloud::trash, fetch = cloud::fetch)

    // ── 다리 글 받기 ──

    @Test
    fun parseTakesOnlyConfirmedWellFormedJobs() {
        val ok = """{"mode":"copy","confirm":true,"items":[{"source":"od","id":"ABC!12","size":3,"dir":"Download","name":"가짜.pdf"},{"source":"gd","id":"x_Y-1","size":0,"dir":"","name":"b.txt"}]}"""
        val job = BackDownRules.parse(ok)
        assertNotNull(job)
        assertEquals("copy", job!!.mode)
        assertFalse(job.whole)
        assertEquals(listOf(0, 1), job.items.map { it.index })
        assertEquals("Download", job.items[0].dir)
        assertTrue(BackUploadRules.message("up:down:$ok") is BackUploadRules.Message.Down)
        assertTrue(BackDownRules.parse(ok.replace("\"mode\":\"copy\"", "\"mode\":\"move\",\"whole\":true"))!!.whole)
        val bad = listOf(
            ok.replace(",\"confirm\":true", ""),
            ok.replace("\"mode\":\"copy\"", "\"mode\":\"delete\""),
            ok.replace("\"source\":\"od\"", "\"source\":\"pc\""),
            ok.replace("ABC!12", "a/b"),
            ok.replace("x_Y-1", "x!y"), // 구글 id에는 ! 없음
            ok.replace("\"dir\":\"Download\"", "\"dir\":\"../x\""),
            ok.replace("\"dir\":\"Download\"", "\"dir\":\"Android/data/x\""),
            ok.replace("\"dir\":\"Download\"", "\"dir\":\".hidden\""),
            ok.replace("가짜.pdf", "a/b.pdf"),
            ok.replace("가짜.pdf", ".숨김"),
            ok.replace("\"size\":3", "\"size\":-1"),
            ok.replace("\"size\":3", "\"size\":1.5"),
            ok.replace("\"size\":3", "\"size\":${BackDownRules.SAVE_MAX + 1}"),
            ok.replace("\"whole\"", "\"x\"").replace("\"mode\":\"copy\"", "\"mode\":\"copy\",\"whole\":1"),
            """{"mode":"copy","confirm":true,"items":[]}""",
            "not json",
        )
        for (b in bad) assertNull(b, BackDownRules.parse(b))
        val many = (0..BackDownRules.MAX_ITEMS).joinToString(",") { """{"source":"od","id":"A$it","size":1,"dir":"","name":"n$it"}""" }
        assertNull(BackDownRules.parse("""{"mode":"copy","confirm":true,"items":[$many]}"""))
        assertNull(BackUploadRules.message("up:down:{}"))
        assertTrue(BackUploadRules.message("up:dseen:abcdefghijklmnop_-012345") is BackUploadRules.Message.DownSeen)
        assertNull(BackUploadRules.message("up:dseen:../x"))
    }

    // ── 서버로 보내는 모양 ──

    @Test
    fun cloudFilesTakesOnlyMediaAndTrashShapes() {
        assertTrue(WidgetRules.allowed("POST", url))
        assertFalse(WidgetRules.allowed("GET", url))
        for (tail in listOf("?action=media", "/", "?")) assertFalse(tail, WidgetRules.allowed("POST", url + tail))
        val media = BackDownRules.mediaBody("od", "ABC!12")
        val trash = BackDownRules.trashBody("gd", listOf("a1", "b2"))
        assertTrue(WidgetRules.allowedParts("POST", url, media, null))
        assertTrue(WidgetRules.allowedParts("POST", url, trash, null))
        val refused = listOf(
            """{"action":"move","source":"od","ids":["a"],"to":"b","confirm":true}""",
            """{"action":"rename","source":"od","id":"a","name":"b","confirm":true}""",
            """{"action":"job_add","source":"od"}""",
            """{"action":"media","source":"od","id":"a","extra":1}""",
            """{"action":"trash","source":"od","ids":["a"]}""",
            """{"action":"trash","source":"od","ids":[],"confirm":true}""",
            """{"action":"media","source":"gd","id":"a!b"}""",
            null,
        )
        for (b in refused) assertFalse(b ?: "null", WidgetRules.allowedParts("POST", url, b, null))
        // multipart는 보내지 않는다.
        assertFalse(WidgetRules.allowedParts("POST", url, null, listOf(WidgetPart("file", file = tmp.newFile(), fileName = "a"))))
        assertTrue(runCatching { BackDownRules.trashBody("od", (0..BackDownRules.TRASH_CHUNK).map { "a$it" }) }.isFailure)
    }

    @Test
    fun sessionSendsRangeAndRetriesOnceOn401() {
        val sent = ArrayList<WidgetRequest>()
        val answers = ArrayDeque<(WidgetRequest) -> WidgetBytes>()
        val http = object : WidgetHttp {
            override fun send(request: WidgetRequest): WidgetResponse {
                sent.add(request)
                return if (request.url.contains("/auth/v1/token")) {
                    WidgetResponse(200, """{"access_token":"a2","refresh_token":"r2","expires_in":3600,"user":{"id":"$user"}}""")
                } else WidgetResponse(200, """{"session":{"access_token":"a1","refresh_token":"r1","expires_in":3600,"user":{"id":"$user"}}}""")
            }
            override fun download(request: WidgetRequest, max: Long): WidgetBytes {
                sent.add(request)
                return answers.removeFirst()(request)
            }
        }
        val vault = object : WidgetVault {
            var v: String? = null
            override fun exists() = v != null
            override fun read() = v
            override fun write(value: String) { v = value }
            override fun clear() { v = null }
        }
        val session = WidgetSession(http, vault) { clock }
        assertTrue(session.consume("abcDEF0123456789_-abcDEF0123456789", "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk") is WidgetSession.Outcome.Ok)
        sent.clear()
        answers.add { WidgetBytes(401, ByteArray(0), null) }
        answers.add { WidgetBytes(206, byteArrayOf(1, 2), "bytes 10-11/40") }
        val p = session.cloudPiece("gd", "ABC_12", 10, 11)
        assertTrue(p is BackDownRules.Piece.Got)
        assertEquals(40L, (p as BackDownRules.Piece.Got).total)
        val media = sent.filter { it.url == url }
        assertEquals(2, media.size)
        assertEquals("bytes=10-11", media[1].headers["Range"])
        assertEquals("Bearer a2", media[1].headers["Authorization"])
        assertEquals(BackDownRules.mediaBody("gd", "ABC_12"), media[1].body)
        answers.add { WidgetBytes(502, ByteArray(0), null) }
        assertEquals(BackDownRules.Piece.Failed(BackDownRules.SERVER, true), session.cloudPiece("gd", "ABC_12", 0, 1))
        answers.add { throw IOException("x") }
        assertEquals(BackDownRules.Piece.Failed(BackDownRules.NETWORK, true), session.cloudPiece("gd", "ABC_12", 0, 1))
        answers.add { WidgetBytes(403, ByteArray(0), null) }
        assertEquals(BackDownRules.Piece.Failed(BackDownRules.FORBIDDEN, false), session.cloudPiece("gd", "ABC_12", 0, 1))
    }

    /** 요청 #4954: 원드라이브는 서버에서 주소만 받고 조각은 그 주소에서(로그인 머리글 없음). 실패해도 media로 돌아가지 않는다. */
    @Test
    fun oneDrivePiecesComeStraightFromOneDrive() {
        val sent = ArrayList<WidgetRequest>()
        val got = ArrayList<Triple<String, Long, Long>>()
        val direct = ArrayDeque<() -> WidgetBytes>()
        val replies = ArrayDeque<WidgetResponse>()
        val http = object : WidgetHttp {
            override fun send(request: WidgetRequest): WidgetResponse {
                sent.add(request)
                return when {
                    request.url == url -> replies.removeFirst()
                    request.url.contains("/auth/v1/token") -> WidgetResponse(200, """{"access_token":"a2","refresh_token":"r2","expires_in":3600,"user":{"id":"$user"}}""")
                    else -> WidgetResponse(200, """{"session":{"access_token":"a1","refresh_token":"r1","expires_in":3600,"user":{"id":"$user"}}}""")
                }
            }
            override fun download(request: WidgetRequest, max: Long): WidgetBytes = throw AssertionError("원드라이브 바이트는 서버로 받지 않는다")
            override fun direct(url: String, start: Long, end: Long): WidgetBytes {
                got.add(Triple(url, start, end))
                return direct.removeFirst()()
            }
        }
        val vault = object : WidgetVault {
            var v: String? = null
            override fun exists() = v != null
            override fun read() = v
            override fun write(value: String) { v = value }
            override fun clear() { v = null }
        }
        val session = WidgetSession(http, vault) { clock }
        assertTrue(session.consume("abcDEF0123456789_-abcDEF0123456789", "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk") is WidgetSession.Outcome.Ok)
        sent.clear()
        fun address(n: Int) = WidgetResponse(200, """{"ok":true,"url":"https://a$n.files.1drv.com/x?tempauth=t$n","expires_in":3000,"size":40}""")
        fun piece() = WidgetBytes(206, byteArrayOf(1, 2), "bytes 10-11/40")
        // 토큰이 끝났으면(401) 한 번 새로 받아 주소를 묻고, 같은 파일의 다음 조각은 그 주소를 다시 쓴다.
        replies.add(WidgetResponse(401, "{}")); replies.add(address(1))
        direct.add { piece() }; direct.add { piece() }
        val p = session.cloudPiece("od", "ABC!12", 10, 11)
        assertTrue(p is BackDownRules.Piece.Got)
        assertEquals(40L, (p as BackDownRules.Piece.Got).total)
        assertTrue(session.cloudPiece("od", "ABC!12", 10, 11) is BackDownRules.Piece.Got)
        val asked = sent.filter { it.url == url }
        assertEquals(2, asked.size)
        assertEquals("Bearer a2", asked[1].headers["Authorization"])
        assertEquals(BackDownRules.directBody("ABC!12"), asked[1].body)
        assertEquals(listOf("https://a1.files.1drv.com/x?tempauth=t1"), got.map { it.first }.distinct())
        // 주소가 끝나면(403) 새 주소로 한 번만 다시.
        direct.add { WidgetBytes(403, ByteArray(0), null) }; direct.add { piece() }
        replies.add(address(2))
        assertTrue(session.cloudPiece("od", "ABC!12", 10, 11) is BackDownRules.Piece.Got)
        assertEquals("https://a2.files.1drv.com/x?tempauth=t2", got.last().first)
        // 그래도 거절되면 까닭을 알린다(서버 중계로 돌아가지 않음 — download가 불리면 시험이 깨진다).
        direct.add { WidgetBytes(403, ByteArray(0), null) }; direct.add { WidgetBytes(403, ByteArray(0), null) }
        replies.add(address(3))
        assertEquals(BackDownRules.Piece.Failed(BackDownRules.SERVER, true), session.cloudPiece("od", "ABC!12", 0, 1))
        replies.add(address(4)); direct.add { throw IOException("x") }
        assertEquals(BackDownRules.Piece.Failed(BackDownRules.NETWORK, true), session.cloudPiece("od", "ABC!12", 0, 1))
        // 다른 파일은 새 주소. 서버가 거절하면(남의 것·색인 밖·옛 서버) 원드라이브로 가지 않는다.
        val before = got.size
        for ((status, code) in listOf(403 to BackDownRules.FORBIDDEN, 404 to BackDownRules.GONE, 400 to BackDownRules.REFUSED)) {
            replies.add(WidgetResponse(status, "{}"))
            assertEquals(BackDownRules.Piece.Failed(code, false), session.cloudPiece("od", "OTHER!$status", 0, 1))
        }
        replies.add(WidgetResponse(200, """{"ok":true,"url":"https://evil.example/x","expires_in":3000}"""))
        assertEquals(BackDownRules.Piece.Failed(BackDownRules.REFUSED, false), session.cloudPiece("od", "OTHER!9", 0, 1))
        assertEquals(before, got.size)
        assertTrue(sent.none { it.body?.contains("\"media\"") == true })
    }

    @Test
    fun directAddressIsOnlyOneDriveDelivery() {
        assertTrue(BackDownRules.isDirectUrl("https://my.microsoftpersonalcontent.com/x?tempauth=a"))
        assertTrue(BackDownRules.isDirectUrl("https://x-my.sharepoint.com/y"))
        for (bad in listOf(null, "", "http://a.1drv.com/x", "https://a.1drv.com.evil.example/x", "https://u:p@a.1drv.com/x", "https://a.1drv.com:8443/x", "https://graph.microsoft.com/x")) {
            assertFalse(bad ?: "null", BackDownRules.isDirectUrl(bad))
        }
        assertTrue(WidgetRules.allowedParts("POST", url, BackDownRules.directBody("ABC!12"), null))
        assertFalse(WidgetRules.allowedParts("POST", url, """{"action":"media-url","source":"gd","id":"abc"}""", null))
        assertFalse(WidgetRules.allowedParts("POST", url, """{"action":"media-url","source":"od","id":"a","workspace_id":"b"}""", null))
        // 수명보다 1분 일찍 다시 묻는다.
        val body = MiniJson.parse("""{"ok":true,"url":"https://a.1drv.com/x","expires_in":3000}""")
        assertEquals(1000L + 2940_000L, BackDownRules.direct("A", body, 1000L)!!.until)
    }

    // ── 받기 ──

    @Test
    fun downloadsInPiecesAndLandsWithNumberedName() {
        val s = store()
        val r = root()
        File(r, "Download").mkdirs()
        File(r, "Download/가짜0.bin").writeText("있던 파일")
        val cloud = Cloud()
        val size = piece * 2 + 10
        cloud.files["F1"] = bytes(size, 1)
        cloud.files["F2"] = bytes(0, 2)
        val batch = s.create(BackDownRules.Job("copy", false, listOf(item(0, "F1", size), item(1, "F2", 0, dir = ""))))
        val run = run(s, batch, cloud)
        assertEquals(BackDownRules.Run.Done(2, 0, 2, null, 0, "copy"), run)
        assertEquals(listOf(0L, piece, piece * 2), cloud.asked.map { it.second })
        // 덮어쓰기 없음: 같은 이름이면 '이름 (2)'.
        assertEquals("있던 파일", File(r, "Download/가짜0.bin").readText())
        assertTrue(File(r, "Download/가짜0 (2).bin").readBytes().contentEquals(cloud.files["F1"]))
        assertEquals(0L, File(r, "가짜1.bin").length())
        assertTrue(File(r, "가짜1.bin").isFile)
        // 숨긴 임시 파일이 남지 않는다.
        assertTrue(File(r, "Download").list()!!.none { it.startsWith(PhoneFilesRules.TEMP_PREFIX) })
        assertTrue(cloud.trashed.isEmpty())
        assertTrue(batch !in s.pending())
        assertTrue(s.seen(batch))
    }

    @Test
    fun resumesFromWhereItStoppedAfterAppIsStoppedAndStartedAgain() {
        val s = store()
        File(root(), "Download").mkdirs()
        val cloud = Cloud()
        val size = piece * 3 + 7
        cloud.files["OD!1"] = bytes(size, 3)
        val batch = s.create(BackDownRules.Job("copy", false, listOf(item(0, "OD!1", size))))
        // 첫 실행: 두 조각을 받은 뒤 시스템이 작업을 멈춤(앱을 나감·앱이 닫힘).
        val first = run(s, batch, cloud) { cloud.asked.size >= 2 }
        assertTrue(first is BackDownRules.Run.Stopped)
        assertTrue((first as BackDownRules.Run.Stopped).retry)
        val temp = File(root(), "Download/" + BackDownRules.tempName(batch, 0))
        assertEquals(piece * 2, temp.length())
        assertTrue(batch in s.pending())
        // 화면 진행 표시: 받은 바이트가 이어 보인다(이름 없이).
        val json = BackDownRules.jobJson(s, batch)!!
        assertTrue(json, json.contains("\"state\":\"run\""))
        assertTrue(json, json.contains("\"got\":${piece * 2}"))
        assertFalse(json.contains("가짜"))
        assertFalse(json.contains("!")) // 클라우드 id(원드라이브 id의 !)를 싣지 않는다 — 묶음 이름에는 ! 가 없다
        // 새 저장소 객체(앱이 다시 시작)로 다시 걸면 받은 자리부터.
        cloud.asked.clear()
        val again = BackDownRules.run(BackDownStore(File(tmp.root, "back-down")) { clock }, batch, root(), trash = cloud::trash, fetch = cloud::fetch)
        assertEquals(BackDownRules.Run.Done(1, 0, 1, null, 0, "copy"), again)
        assertEquals(listOf(piece * 2, piece * 3), cloud.asked.map { it.second })
        assertTrue(File(root(), "Download/가짜0.bin").readBytes().contentEquals(cloud.files["OD!1"]))
        assertFalse(temp.exists())
    }

    @Test
    fun temporaryServerFailureKeepsBytesForRetryAndPermanentFailureMovesOn() {
        val s = store()
        File(root(), "Download").mkdirs()
        val cloud = Cloud()
        val size = piece + 5
        cloud.files["F1"] = bytes(size, 4)
        cloud.files["F2"] = bytes(9, 5)
        val batch = s.create(BackDownRules.Job("copy", false, listOf(item(0, "F1", size), item(1, "F2", 9))))
        cloud.failAt = piece
        val first = run(s, batch, cloud)
        assertEquals(BackDownRules.Run.Stopped(BackDownRules.SERVER, true, 2, 2), first)
        assertTrue(BackDownRules.autoRetry(first as BackDownRules.Run.Stopped, 0))
        assertFalse(BackDownRules.autoRetry(first, 2))
        assertEquals(piece, File(root(), "Download/" + BackDownRules.tempName(batch, 0)).length())
        // 다시 안 될 실패는 그 파일만 실패로 두고 다음 파일을 받는다. 받던 임시 파일은 지운다.
        cloud.failRetry = false
        val second = run(s, batch, cloud)
        assertEquals(BackDownRules.Run.Done(1, 1, 2, BackDownRules.SERVER, 0, "copy"), second)
        assertFalse(File(root(), "Download/" + BackDownRules.tempName(batch, 0)).exists())
        assertTrue(File(root(), "Download/가짜1.bin").isFile)
    }

    @Test
    fun changedCloudFileIsNotMixedIn() {
        val s = store()
        File(root(), "Download").mkdirs()
        val cloud = Cloud()
        cloud.files["F1"] = bytes(20, 6)
        val batch = s.create(BackDownRules.Job("copy", false, listOf(item(0, "F1", 12))))
        assertEquals(BackDownRules.Run.Done(0, 1, 1, BackDownRules.CHANGED, 0, "copy"), run(s, batch, cloud))
        assertTrue(File(root(), "Download").list()!!.isEmpty())
    }

    @Test
    fun missingFolderOrBlockedPathFailsThatFileOnly() {
        val s = store()
        val cloud = Cloud()
        cloud.files["F1"] = bytes(3, 7)
        val batch = s.create(BackDownRules.Job("copy", false, listOf(item(0, "F1", 3, dir = "없는폴더"))))
        assertEquals(BackDownRules.Run.Done(0, 1, 1, BackDownRules.NO_FOLDER, 0, "copy"), run(s, batch, cloud))
        assertTrue(cloud.asked.isEmpty())
    }

    // ── 옮기기: 복사가 다 끝난 뒤에만 원본 휴지통 ──

    @Test
    fun moveTrashesOriginalsOnlyAfterEveryCopyLanded() {
        val s = store()
        File(root(), "Download").mkdirs()
        val cloud = Cloud()
        cloud.files["A1"] = bytes(piece + 1, 8)
        cloud.files["G1"] = bytes(5, 9)
        val batch = s.create(BackDownRules.Job("move", false, listOf(item(0, "A1", piece + 1), item(1, "G1", 5, source = "gd"))))
        // 첫 파일을 받는 도중 멈춤 → 원본에 손대지 않는다.
        val stopped = run(s, batch, cloud) { cloud.asked.size >= 1 }
        assertTrue(stopped is BackDownRules.Run.Stopped)
        assertTrue(cloud.trashed.isEmpty())
        assertTrue(batch in s.pending())
        val done = run(s, batch, cloud)
        assertEquals(BackDownRules.Run.Done(2, 0, 2, null, 0, "move"), done)
        assertEquals(listOf("od" to listOf("A1"), "gd" to listOf("G1")), cloud.trashed)
        // 다시 돌아도 휴지통을 또 보내지 않는다.
        cloud.trashed.clear()
        assertEquals(BackDownRules.Run.Done(2, 0, 2, null, 0, "move"), run(s, batch, cloud))
        assertTrue(cloud.trashed.isEmpty())
        assertTrue(BackDownRules.jobJson(s, batch)!!.contains("\"state\":\"done\""))
    }

    @Test
    fun moveKeepsOriginalsOfFailedFilesAndWholeFolderKeepsAll() {
        val cloud = Cloud()
        cloud.files["A1"] = bytes(4, 1)
        // A2는 클라우드에 없음(404 → 다시 안 될 실패)
        val s1 = store()
        File(root(), "Download").mkdirs()
        val b1 = s1.create(BackDownRules.Job("move", false, listOf(item(0, "A1", 4), item(1, "A2", 4))))
        assertEquals(BackDownRules.Run.Done(1, 1, 2, BackDownRules.GONE, 0, "move"), run(s1, b1, cloud))
        assertEquals(listOf("od" to listOf("A1")), cloud.trashed)
        // 폴더째(whole): 하나라도 못 받았으면 원본을 하나도 휴지통으로 보내지 않는다.
        cloud.trashed.clear()
        val b2 = s1.create(BackDownRules.Job("move", true, listOf(item(0, "A1", 4), item(1, "A2", 4))))
        assertEquals(BackDownRules.Run.Done(1, 1, 2, BackDownRules.GONE, 1, "move"), run(s1, b2, cloud))
        assertTrue(cloud.trashed.isEmpty())
        assertTrue(BackDownRules.doneText(BackDownRules.Run.Done(1, 1, 2, BackDownRules.GONE, 1, "move")).contains("원본 1개는 그대로"))
    }

    @Test
    fun trashResultCountsKeptAndAlreadyGone() {
        assertEquals(BackDownRules.Trashed.Ok(2, 0), BackDownRules.trashResult(404, null, 2))
        assertEquals(BackDownRules.Trashed.Ok(1, 2), BackDownRules.trashResult(200, MiniJson.parse("""{"ok":true,"failed":[{"id":"a"}],"left":["b"]}"""), 3))
        assertEquals(BackDownRules.Trashed.Failed(BackDownRules.SERVER, true), BackDownRules.trashResult(503, null, 1))
        assertEquals(BackDownRules.Trashed.Failed(BackDownRules.UNKNOWN, false), BackDownRules.trashResult(200, MiniJson.parse("{}"), 1))
    }

    // ── 기록·다리 글·알림 ──

    @Test
    fun storeListsPendingNewestFirstAndSweepsOldOnes() {
        val s = store()
        val a = s.create(BackDownRules.Job("copy", false, listOf(item(0, "F1", 1))))
        clock += 1000
        val b = s.create(BackDownRules.Job("copy", false, listOf(item(0, "F2", 1))))
        assertEquals(listOf(b, a), s.batches())
        assertEquals(setOf(a, b), s.pending().toSet())
        assertFalse(s.seen(a))
        clock += QuickPhotoRules.STALE_MS + 5000
        val gone = s.sweep()
        assertEquals(2, gone.size)
        assertTrue(gone.all { it.name.startsWith(PhoneFilesRules.TEMP_PREFIX) })
        assertTrue(s.batches().isEmpty())
        assertTrue(BackUploadRules.stateMessage(true, null, down = s).endsWith("\"downs\":[],\"puts\":[]}"))
    }

    @Test
    fun noteTextsHaveCountsOnly() {
        assertEquals("파일 3/12 · 앱을 나가거나 화면을 꺼도 끝까지 받아요", BackDownRules.progressText(3, 12))
        assertEquals("파일 12개 폰으로 복사 중", BackDownRules.progressTitle(12))
        assertEquals("파일 2개 폰으로 옮기는 중", BackDownRules.progressTitle(2, "move"))
        assertEquals("폰으로 파일 2개를 받았어요", BackDownRules.doneText(BackDownRules.Run.Done(2, 0, 2, null, 0, "copy")))
        assertEquals("폰으로 파일 2개를 옮겼어요", BackDownRules.doneText(BackDownRules.Run.Done(2, 0, 2, null, 0, "move")))
        assertEquals("폰으로 받기가 멈췄어요(3개 남음) · 인터넷이 끊겨 있어요 · 앱을 열면 남은 것부터 이어 받아요",
            BackDownRules.stoppedText(BackDownRules.Run.Stopped(BackDownRules.NETWORK, true, 3, 5)))
    }

    // ── 서버가 계정 전체를 거절(403 feature_off): 남은 파일을 하나씩 물어보지 않는다(이슈 5071) ──

    @Test
    fun accountRefusalIsToldApartFromOneFileRefusal() {
        fun body(code: String) = MiniJson.parse("""{"ok":false,"code":"$code"}""")
        for (code in listOf("feature_off", "feature_required", "forbidden", "FEATURE_OFF")) assertTrue(code, BackUploadRules.accountRefused(403, body(code)))
        // 파일 하나의 까닭(내 것이 아님·지울 수 없음)이나 다른 상태는 계정 거절이 아니다.
        for (code in listOf("not_owner", "cannot_delete", "origin_invalid", "")) assertFalse(code, BackUploadRules.accountRefused(403, body(code)))
        assertFalse(BackUploadRules.accountRefused(500, body("feature_off")))
        assertFalse(BackUploadRules.accountRefused(403, null as Any?))
        assertTrue(BackUploadRules.accountRefused(403, """{"error":"feature_off"}"""))
        assertFalse(BackUploadRules.accountRefused(403, "not json"))
        assertFalse(BackUploadRules.accountRefused(403, "x".repeat(2001)))
        assertFalse(BackUploadRules.accountRefused(403, null as String?))
        assertEquals(BackDownRules.Piece.Failed(BackDownRules.FORBIDDEN, false, whole = true), BackDownRules.pieceFailed(403, refused = true))
        assertEquals(BackDownRules.Piece.Failed(BackDownRules.FORBIDDEN, false), BackDownRules.pieceFailed(403))
        assertEquals(BackDownRules.Trashed.Failed(BackDownRules.FORBIDDEN, false, whole = true), BackDownRules.trashResult(403, body("feature_off"), 2))
        assertEquals(BackDownRules.Trashed.Failed(BackDownRules.FORBIDDEN, false), BackDownRules.trashResult(403, body("cannot_delete"), 2))
    }

    @Test
    fun accountRefusalStopsTheWholeBatchAfterOneAsk() {
        val s = store()
        File(root(), "Download").mkdirs()
        val job = BackDownRules.Job("move", false, (0 until 5).map { item(it, "F$it", 10) })
        val batch = s.create(job)
        var asked = 0
        var trashed = 0
        val out = BackDownRules.run(
            s, batch, root(),
            trash = { _, ids -> trashed++; BackDownRules.Trashed.Ok(ids.size, 0) },
            fetch = { _, _, _ -> asked++; BackDownRules.pieceFailed(403, refused = true) },
        )
        // 한 번 묻고 끝: 다섯 파일 모두 같은 까닭으로 실패, 다시 걸리지 않음(Stopped 아님), 옮기기 원본 휴지통도 묻지 않음.
        assertEquals(1, asked)
        assertEquals(0, trashed)
        assertTrue(out is BackDownRules.Run.Done)
        out as BackDownRules.Run.Done
        assertEquals(0, out.done)
        assertEquals(5, out.failed)
        assertEquals(BackDownRules.FORBIDDEN, out.first)
        assertTrue(s.left(batch).isEmpty())
        // 받다 만 임시 파일이 남지 않는다.
        assertTrue(File(root(), "Download").list().orEmpty().none { it.startsWith(PhoneFilesRules.TEMP_PREFIX) })
    }

    @Test
    fun oneFileRefusalStillMovesOnToTheNextFile() {
        val s = store()
        File(root(), "Download").mkdirs()
        val cloud = Cloud().apply { files["F1"] = bytes(10, 1) }
        val batch = s.create(BackDownRules.Job("copy", false, listOf(item(0, "F0", 10), item(1, "F1", 10))))
        var asked = 0
        val out = BackDownRules.run(s, batch, root(), fetch = { it, a, b -> asked++; if (it.id == "F0") BackDownRules.pieceFailed(403) else cloud.fetch(it, a, b) })
        out as BackDownRules.Run.Done
        assertEquals(1, out.done)
        assertEquals(1, out.failed)
        assertEquals(2, asked)
    }

    @Test
    fun trashRefusalStopsAskingForTheRestOfTheOriginals() {
        val s = store()
        File(root(), "Download").mkdirs()
        val n = BackDownRules.TRASH_CHUNK + 5
        val cloud = Cloud()
        for (i in 0 until n) cloud.files["F$i"] = bytes(4, i)
        val batch = s.create(BackDownRules.Job("move", false, (0 until n).map { item(it, "F$it", 4, name = "가짜$it.bin") }))
        var trashed = 0
        val out = BackDownRules.run(
            s, batch, root(),
            trash = { _, _ -> trashed++; BackDownRules.Trashed.Failed(BackDownRules.FORBIDDEN, false, whole = true) },
            fetch = cloud::fetch,
        )
        out as BackDownRules.Run.Done
        assertEquals(n, out.done)
        // 받기는 다 됐고, 원본 휴지통은 한 번만 묻고 모두 그대로 둔다.
        assertEquals(1, trashed)
        assertEquals(n, out.kept)
    }
}
