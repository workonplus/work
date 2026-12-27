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
 * APP-뒤에서올리기 ②(요청 #4226 ②): 이 폰 → 클라우드 올리기를 '뒤에서 올리기' 작업(BackUploadWorker)이 한다.
 * - 앱이 멈췄다(시스템이 작업을 멈춤·앱이 닫힘) 다시 걸려도 같은 서버 줄로, 클라우드가 받은 자리부터 잇는다(upload_resume).
 * - 서버가 맞춘 뒤(upload_done)에만 '올림'. 폰 원본은 앱이 지우지 않는다(옮기기면 다 끝난 묶음 상태에 경로만 — 화면이 휴지통으로).
 * - 서버로는 cloud-files 올리기 네 모양만, 이어 올리기 주소는 그 클라우드 주소만, 로그인 머리글은 이어 올리기 주소에 싣지 않는다.
 * 시험 자료는 모두 지어낸 값이다.
 */
class BackPutTest {
    @get:Rule
    val tmp = TemporaryFolder()

    private val user = "11111111-2222-4333-8444-555555555555"
    private val base = "https://xmlkxfjeagycwttklxjw.supabase.co"
    private val url = "$base/functions/v1/cloud-files"
    private var clock = 1_000_000_000_000L
    private val chunk = BackPutRules.CHUNK_MIN

    private fun root(): File = File(tmp.root, "phone").apply { mkdirs() }
    private fun store(): BackPutStore = BackPutStore(File(tmp.root, "back-put").apply { mkdirs() }) { clock }

    private fun bytes(n: Long, seed: Int): ByteArray = ByteArray(n.toInt()) { ((it * 31 + seed) and 0xff).toByte() }

    private fun phoneFile(path: String, size: Long, seed: Int = 1): File =
        File(root(), path).apply { parentFile!!.mkdirs(); writeBytes(bytes(size, seed)) }

    private fun item(i: Int, path: String, size: Long, source: String = "od", to: String = "FOLDER!1", big: Boolean = false) =
        BackPutRules.Item(i, path, size, source, to, big)

    /** 지어낸 서버(cloud-files)와 클라우드(이어 올리기 자리). */
    private inner class Cloud {
        var next = 0
        val jobs = LinkedHashMap<String, String>() // 줄 id → 상태
        val got = HashMap<String, java.io.ByteArrayOutputStream>()
        val sizes = HashMap<String, Long>()
        val bodies = ArrayList<String>()
        val puts = ArrayList<Triple<String, Long, Long>>()
        var failPutAt: Long = -1
        var failRetry = true
        var expireAt: Long = -1
        var pauseOnProgress = false
        var finishedId: String? = "NEWID!1"

        private fun jobId(): String = "aaaaaaaa-bbbb-4ccc-8ddd-%012d".format(++next)
        private fun slot(id: String) = "https://api.onedrive.com/up/$id"

        fun call(body: String): BackPutRules.Reply {
            assertTrue(body, BackPutRules.allowedBody(body))
            bodies.add(body)
            val o = MiniJson.obj(MiniJson.parse(body))!!
            val id = MiniJson.str(o["id"])
            fun ok(st: String, up: String?, off: Long = 0) = BackPutRules.reply(200, MiniJson.parse(
                """{"ok":true,"job":{"id":"${id ?: ""}","status":"$st"},"upload":""" + (if (up == null) "null" else """{"url":"$up","offset":$off,"chunk":$chunk}""") + "}"))
            return when (MiniJson.str(o["action"])) {
                "upload_open" -> {
                    val j = jobId()
                    val size = MiniJson.num(o["size"])!!.toLong()
                    sizes[j] = size
                    got[j] = java.io.ByteArrayOutputStream()
                    jobs[j] = if (size == 0L) "done" else "queued"
                    BackPutRules.reply(200, MiniJson.parse(
                        """{"ok":true,"job":{"id":"$j","status":"${jobs[j]}"},"upload":""" + (if (size == 0L) "null" else """{"url":"${slot(j)}","offset":0,"chunk":$chunk}""") + "}"))
                }
                "upload_resume" -> {
                    val st = jobs[id] ?: return BackPutRules.failed(404)
                    if (st == "done" || st == "cancelled") return BackPutRules.failed(409)
                    jobs[id!!] = "running"
                    val have = got[id]!!.size().toLong()
                    if (have == sizes[id]) { jobs[id] = "done"; return ok("done", null) }
                    ok("running", slot(id), have)
                }
                "upload_progress" -> {
                    if (o["error"] != null) { jobs[id!!] = "failed"; return ok("failed", null) }
                    if (pauseOnProgress) { pauseOnProgress = false; jobs[id!!] = "paused" }
                    ok(jobs[id]!!, null)
                }
                "upload_done" -> {
                    val st = jobs[id] ?: return BackPutRules.failed(404)
                    if (st == "cancelled") return BackPutRules.failed(409)
                    if (got[id]!!.size().toLong() != sizes[id]) return BackPutRules.failed(409)
                    jobs[id!!] = "done"
                    ok("done", null)
                }
                else -> BackPutRules.failed(400)
            }
        }

        fun put(source: String, u: String, file: File, start: Long, end: Long, total: Long): BackPutRules.Sent {
            assertTrue(BackPutRules.isUploadUrl(source, u))
            val id = u.substringAfterLast('/')
            puts.add(Triple(id, start, end))
            if (start == failPutAt) return BackPutRules.Sent.Failed(BackPutRules.SERVER, failRetry)
            if (start == expireAt) { expireAt = -1; return BackPutRules.sent(404, "") }
            val out = got[id]!!
            assertEquals(out.size().toLong(), start) // 받은 곳부터만 보낸다
            val b = file.readBytes().copyOfRange(start.toInt(), end.toInt())
            out.write(b)
            return if (end == total) BackPutRules.sent(201, """{"id":${if (finishedId == null) "null" else "\"$finishedId\""}}""") else BackPutRules.sent(308, "")
        }
    }

    private fun run(s: BackPutStore, batch: String, c: Cloud, stops: () -> Boolean = { false }) =
        BackPutRules.run(s, batch, root(), stopped = stops, call = c::call, put = c::put)

    // ── 다리 글 받기 ──

    @Test
    fun parseTakesOnlyConfirmedWellFormedJobs() {
        val ok = """{"mode":"copy","confirm":true,"items":[{"path":"DCIM/Camera/가짜1.jpg","size":3,"source":"od","to":"ABC!12"},{"path":"Download/b.txt","size":0,"source":"gd"}]}"""
        val job = BackPutRules.parse(ok)
        assertNotNull(job)
        assertEquals("copy", job!!.mode)
        assertEquals(listOf(0, 1), job.items.map { it.index })
        assertEquals("가짜1.jpg", job.items[0].name)
        assertEquals("DCIM/Camera", job.items[0].dir)
        assertEquals("", job.items[1].to)
        assertTrue(BackUploadRules.message("up:put:$ok") is BackUploadRules.Message.Put)
        assertTrue(BackUploadRules.message("up:pseen:abcdefghijklmnop_-012345") is BackUploadRules.Message.PutSeen)
        assertNull(BackUploadRules.message("up:pseen:짧음"))
        val big = 300L * 1024 * 1024
        assertTrue(BackPutRules.parse(ok.replace("\"size\":3,", "\"size\":$big,\"big\":true,"))!!.items[0].big)
        val bad = listOf(
            ok.replace(",\"confirm\":true", ""),
            ok.replace("\"mode\":\"copy\"", "\"mode\":\"delete\""),
            ok.replace("\"source\":\"od\"", "\"source\":\"pc\""),
            ok.replace("DCIM/Camera/가짜1.jpg", "../secret"),
            ok.replace("DCIM/Camera/가짜1.jpg", "Android/data/x/y"),
            ok.replace("DCIM/Camera/가짜1.jpg", "/abs/a.jpg"),
            ok.replace("DCIM/Camera/가짜1.jpg", ".hidden/a.jpg"),
            ok.replace("Download/b.txt", "DCIM/Camera/가짜1.jpg"), // 같은 파일 두 번
            ok.replace("\"size\":3,", "\"size\":-1,"),
            ok.replace("\"size\":3,", "\"size\":1.5,"),
            ok.replace("\"size\":3,", "\"size\":$big,"), // 200MB 넘는데 사람이 고르지 않음
            ok.replace("\"to\":\"ABC!12\"", "\"to\":\"a b\""),
            ok.replace("\"to\":\"ABC!12\"", "\"to\":3"),
            ok.replace("\"source\":\"gd\"}", "\"source\":\"gd\",\"to\":\"a!b\"}"), // 구글 id 모양 아님
            ok.replace("\"source\":\"gd\"}", "\"source\":\"gd\",\"url\":\"https://x\"}"), // 모르는 칸
            """{"mode":"copy","confirm":true,"items":[]}""",
            "not json",
        )
        for (b in bad) assertNull(b, BackPutRules.parse(b))
        val many = (0..BackPutRules.MAX_ITEMS).joinToString(",") { """{"path":"D/f$it","size":1,"source":"od"}""" }
        assertNull(BackPutRules.parse("""{"mode":"copy","confirm":true,"items":[$many]}"""))
    }

    // ── 서버로 보내는 모양 ──

    @Test
    fun onlyFourUploadShapesGoToCloudFiles() {
        val j = "aaaaaaaa-bbbb-4ccc-8ddd-000000000001"
        val shapes = listOf(
            BackPutRules.openBody(item(0, "DCIM/가짜.jpg", 3), "image/jpeg"),
            BackPutRules.openBody(item(0, "DCIM/가짜.jpg", 3, to = ""), ""),
            BackPutRules.openBody(item(0, "DCIM/큰.mp4", 300L * 1024 * 1024, big = true), "video/mp4"),
            BackPutRules.resumeBody(j, "가짜.jpg", 3),
            BackPutRules.progressBody(j, 3),
            BackPutRules.failBody(j, "upload_failed"),
            BackPutRules.doneBody(j, null),
            BackPutRules.doneBody(j, "NEW!1"),
        )
        for (b in shapes) {
            assertTrue(b, BackPutRules.allowedBody(b))
            assertTrue(b, WidgetRules.allowedParts("POST", url, b, null))
        }
        assertTrue(BackPutRules.openBody(item(0, "DCIM/큰.mp4", 300L * 1024 * 1024, big = true), "").contains("\"big\":true"))
        assertFalse(BackPutRules.openBody(item(0, "DCIM/가짜.jpg", 3, to = ""), "").contains("\"to\""))
        val refused = listOf(
            """{"action":"upload_open","to_source":"od","name":"a","size":1}""", // confirm 없음
            """{"action":"upload_open","confirm":true,"to_source":"pc","name":"a","size":1}""",
            """{"action":"upload_open","confirm":true,"to_source":"od","name":"a","size":1,"workspace_id":"x"}""",
            """{"action":"upload_resume","confirm":true,"id":"not-a-uuid","name":"a","size":1}""",
            """{"action":"upload_progress","confirm":true,"id":"$j","error":"anything"}""",
            """{"action":"upload_progress","confirm":true,"id":"$j","sent":1,"error":"upload_failed"}""",
            """{"action":"upload_done","confirm":true,"id":"$j","item_id":"a b"}""",
            """{"action":"job_cancel","confirm":true,"ids":["$j"]}""",
            """{"action":"delete","confirm":true,"source":"od","ids":["a"]}""",
        )
        for (b in refused) {
            assertFalse(b, BackPutRules.allowedBody(b))
            assertFalse(b, WidgetRules.allowedParts("POST", url, b, null))
        }
        assertTrue(runCatching { BackPutRules.failBody(j, "no_such") }.isFailure)
        // 받기 두 모양은 그대로 받는다.
        assertTrue(WidgetRules.allowedParts("POST", url, BackDownRules.mediaBody("od", "ABC!12"), null))
    }

    @Test
    fun uploadUrlFollowsOnlyThatCloud() {
        assertTrue(BackPutRules.isUploadUrl("gd", "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=x"))
        assertTrue(BackPutRules.isUploadUrl("od", "https://api.onedrive.com/rup/abc"))
        assertTrue(BackPutRules.isUploadUrl("od", "https://my-x.sharepoint.com/personal/up?x=1"))
        assertTrue(BackPutRules.isUploadUrl("od", "https://graph.microsoft.com/v1.0/x"))
        assertTrue(BackPutRules.isUploadUrl("od", "https://my.microsoftpersonalcontent.com/personal/up?tempauth=x"))
        val bad = listOf(
            "gd" to "https://api.onedrive.com/rup/abc",
            "od" to "https://www.googleapis.com/upload/drive/v3/files",
            "gd" to "https://www.googleapis.com/drive/v3/files",
            "gd" to "http://www.googleapis.com/upload/drive/v3/files",
            "od" to "https://evil.com/.onedrive.com/x",
            "od" to "https://onedrive.com.evil.com/x",
            "od" to "https://user@api.onedrive.com/x",
            "od" to "https://api.onedrive.com:8443/x",
            "gd" to "https://my.microsoftpersonalcontent.com/up",
            "od" to "https://evil-microsoftpersonalcontent.com/up",
            "od" to "https://microsoftpersonalcontent.com.evil.test/up",
            "od" to "http://my.microsoftpersonalcontent.com/up",
            "od" to "https://my.microsoftpersonalcontent.com:8443/up",
            "od" to "https://u:p@my.microsoftpersonalcontent.com/up",
            "od" to "https://xmlkxfjeagycwttklxjw.supabase.co/functions/v1/cloud-files",
            "od" to "",
        )
        for ((s, u) in bad) assertFalse("$s $u", BackPutRules.isUploadUrl(s, u))
    }

    @Test
    fun serverAndCloudAnswersSortIntoKnownCodes() {
        assertEquals(BackPutRules.Reply.Failed(BackPutRules.CONFLICT, false), BackPutRules.reply(409, null))
        assertEquals(BackPutRules.Reply.Failed(BackPutRules.SERVER, true), BackPutRules.reply(503, null))
        assertEquals(BackPutRules.Reply.Failed(BackPutRules.GONE, false), BackPutRules.reply(404, null))
        assertEquals(BackPutRules.Reply.Failed(BackPutRules.TOO_BIG, false), BackPutRules.reply(413, null))
        assertEquals(BackPutRules.Reply.Failed(BackPutRules.UNKNOWN, false), BackPutRules.reply(200, MiniJson.parse("""{"ok":false}""")))
        val r = BackPutRules.reply(200, MiniJson.parse("""{"ok":true,"job":{"id":"AAAAAAAA-BBBB-4CCC-8DDD-000000000001","status":"running"},"upload":{"url":"https://api.onedrive.com/x","offset":10,"chunk":999999999}}""")) as BackPutRules.Reply.Ok
        assertEquals("aaaaaaaa-bbbb-4ccc-8ddd-000000000001", r.job)
        assertEquals(10L, r.offset)
        assertEquals(BackPutRules.CHUNK_MAX, r.chunk)
        assertEquals(BackPutRules.Sent.Next, BackPutRules.sent(308, ""))
        assertEquals(BackPutRules.Sent.Next, BackPutRules.sent(202, "{}"))
        assertEquals(BackPutRules.Sent.Finished("X!1"), BackPutRules.sent(201, """{"id":"X!1"}"""))
        assertEquals(BackPutRules.Sent.Finished(null), BackPutRules.sent(200, """{"id":"a b"}"""))
        assertEquals(BackPutRules.Sent.Expired, BackPutRules.sent(404, ""))
        assertEquals(BackPutRules.Sent.Failed(BackPutRules.SERVER, true), BackPutRules.sent(429, ""))
        assertEquals(BackPutRules.Sent.Failed(BackPutRules.REFUSED, false), BackPutRules.sent(400, ""))
        for (c in listOf(BackPutRules.CONFLICT, BackPutRules.CANCELLED, BackPutRules.TOO_BIG, BackPutRules.MISSING, BackPutRules.CHANGED)) {
            assertTrue(c, BackUploadRules.isCode(c))
        }
    }

    // ── 올리기 ──

    @Test
    fun uploadsInPiecesAndCountsOnlyAfterServerMatches() {
        val s = store()
        val size = chunk * 2 + 7
        phoneFile("DCIM/Camera/가짜1.jpg", size)
        phoneFile("Download/빈.txt", 0)
        val batch = s.create(BackPutRules.Job("copy", listOf(item(0, "DCIM/Camera/가짜1.jpg", size), item(1, "Download/빈.txt", 0, source = "gd", to = ""))))
        val c = Cloud()
        val r = run(s, batch, c)
        assertEquals(BackPutRules.Run.Done(2, 0, 2, null, "copy"), r)
        val first = c.jobs.keys.first()
        assertEquals(listOf(Triple(first, 0L, chunk), Triple(first, chunk, chunk * 2), Triple(first, chunk * 2, size)), c.puts)
        assertTrue(c.got[first]!!.toByteArray().contentEquals(File(root(), "DCIM/Camera/가짜1.jpg").readBytes()))
        assertEquals("done", c.jobs[first])
        assertTrue(c.bodies.any { it.contains("\"upload_done\"") && it.contains("NEWID!1") })
        // 0바이트는 서버가 바로 만든다(조각 없음, 끝 요청도 없음).
        assertEquals(3, c.puts.size)
        val json = BackPutRules.jobJson(s, batch)!!
        assertTrue(json, json.contains("\"state\":\"done\""))
        assertTrue(json, json.contains("\"moved\":[]")) // 복사는 원본 경로를 싣지 않는다
        assertFalse(json, json.contains("가짜1")) // 복사 묶음 상태에 파일 이름 없음
        assertTrue(s.seen(batch))
        assertFalse(s.exists(batch))
    }

    @Test
    fun stoppedRunResumesWhereCloudLeftOffWithSameServerJob() {
        val s = store()
        val size = chunk * 3
        phoneFile("DCIM/a.jpg", size)
        val batch = s.create(BackPutRules.Job("copy", listOf(item(0, "DCIM/a.jpg", size))))
        val c = Cloud()
        var n = 0
        // 조각 둘을 보낸 뒤 시스템이 작업을 멈춤.
        val r1 = run(s, batch, c) { c.puts.size >= 2 && n++ >= 0 }
        assertTrue(r1 is BackPutRules.Run.Stopped)
        assertTrue((r1 as BackPutRules.Run.Stopped).retry)
        val j = s.serverJob(batch, 0)!!
        assertTrue(BackPutRules.jobJson(s, batch)!!.contains("\"sids\":[\"$j\"]")) // 화면이 이 줄을 '앱이 올리는 중'으로 안다
        val r2 = run(s, batch, c)
        assertEquals(BackPutRules.Run.Done(1, 0, 1, null, "copy"), r2)
        assertEquals(1, c.jobs.size) // 줄을 새로 열지 않는다
        assertEquals(listOf(0L, chunk, chunk * 2), c.puts.map { it.second }) // 받은 곳부터
        assertTrue(BackPutRules.jobJson(s, batch)!!.contains("\"sids\":[]"))
    }

    @Test
    fun expiredSlotAndServerPauseAreResumedNotRestarted() {
        val s = store()
        val size = chunk * 3
        phoneFile("D/a.bin", size)
        val batch = s.create(BackPutRules.Job("copy", listOf(item(0, "D/a.bin", size))))
        val c = Cloud()
        c.expireAt = chunk
        c.pauseOnProgress = true
        assertEquals(BackPutRules.Run.Done(1, 0, 1, null, "copy"), run(s, batch, c))
        assertEquals(1, c.jobs.size)
        assertTrue(c.got.values.first().toByteArray().contentEquals(File(root(), "D/a.bin").readBytes()))
        assertTrue(c.bodies.count { it.contains("upload_resume") } >= 2)
    }

    @Test
    fun failuresAreCountedAndPhoneFilesAreNeverTouched() {
        val s = store()
        phoneFile("D/a.bin", 10)
        phoneFile("D/b.bin", 10)
        val batch = s.create(BackPutRules.Job("move", listOf(item(0, "D/a.bin", 10), item(1, "D/없음.bin", 5), item(2, "D/b.bin", 9))))
        val c = Cloud()
        val r = run(s, batch, c)
        assertEquals(BackPutRules.Run.Done(1, 2, 3, BackPutRules.MISSING, "move"), r)
        // 폰 원본은 그대로(앱은 지우지 않는다).
        assertTrue(File(root(), "D/a.bin").isFile)
        // 다 끝난 옮기기 묶음만 올린 파일 경로를 싣는다(화면이 휴지통으로).
        val json = BackPutRules.jobJson(s, batch)!!
        assertTrue(json, json.contains("\"moved\":[\"D/a.bin\"]"))
        assertTrue(json, json.contains("\"dirs\":[\"D\"]"))
        assertTrue(BackPutRules.doneText(r as BackPutRules.Run.Done).contains("[파일]을 열면 휴지통"))
        // 다시 될 수 없는 조각 실패는 서버 줄을 '실패'로 알린다.
        val s2 = store()
        phoneFile("D/c.bin", chunk * 2)
        val b2 = s2.create(BackPutRules.Job("copy", listOf(item(0, "D/c.bin", chunk * 2))))
        val c2 = Cloud()
        c2.failPutAt = chunk
        c2.failRetry = false
        assertEquals(BackPutRules.Run.Done(0, 1, 1, BackPutRules.SERVER, "copy"), run(s2, b2, c2))
        assertTrue(c2.bodies.any { it.contains("\"error\":\"upload_failed\"") })
        // 다시 될 실패는 멈춤(남은 것부터 다시).
        val s3 = store()
        phoneFile("D/d.bin", chunk * 2)
        val b3 = s3.create(BackPutRules.Job("copy", listOf(item(0, "D/d.bin", chunk * 2))))
        val c3 = Cloud()
        c3.failPutAt = chunk
        val r3 = run(s3, b3, c3) as BackPutRules.Run.Stopped
        assertEquals(BackPutRules.SERVER, r3.reason)
        assertTrue(BackPutRules.autoRetry(r3, 0))
        assertFalse(BackPutRules.autoRetry(r3, QuickPhotoRules.AUTO_RETRIES))
        assertTrue(BackPutRules.jobJson(s3, b3)!!.contains("\"state\":\"run\""))
        s3.stop(b3, r3.reason) // Worker가 저절로 다시 하기를 다 쓴 뒤 적는다
        assertTrue(BackPutRules.jobJson(s3, b3)!!.contains("\"state\":\"stopped\""))
        assertFalse(s3.seen(b3)) // 남은 것이 있으면 지우지 않는다
    }

    @Test
    fun wholeFolderMoveKeepsAllOriginalsWhenOneFails() {
        val ok = """{"mode":"move","whole":true,"confirm":true,"items":[{"path":"D/a.bin","size":10,"source":"od","to":"SUB!1"},{"path":"D/sub/b.bin","size":5,"source":"od","to":"SUB!2"}]}"""
        val job = BackPutRules.parse(ok)!!
        assertTrue(job.whole)
        assertEquals(listOf("SUB!1", "SUB!2"), job.items.map { it.to }) // 파일마다 받을 하위 폴더가 다르다
        assertNull(BackPutRules.parse(ok.replace("\"whole\":true", "\"whole\":1")))
        val s = store()
        phoneFile("D/a.bin", 10)
        val batch = s.create(job)
        assertEquals(job, s.job(batch)) // 기록에 whole이 남는다
        val r = run(s, batch, Cloud()) as BackPutRules.Run.Done
        assertEquals(1, r.failed) // D/sub/b.bin 없음
        val json = BackPutRules.jobJson(s, batch)!!
        assertTrue(json, json.contains("\"whole\":true"))
        assertTrue(json, json.contains("\"moved\":[]")) // 하나라도 못 올렸으면 원본 모두 둔다
        assertTrue(BackPutRules.doneText(r).contains("모두 그대로"))
        // 다 올렸으면 경로를 싣는다.
        val s2 = store()
        phoneFile("D/sub/b.bin", 5)
        val b2 = s2.create(job)
        run(s2, b2, Cloud())
        assertTrue(BackPutRules.jobJson(s2, b2)!!.contains("\"moved\":[\"D/a.bin\",\"D/sub/b.bin\"]"))
    }

    @Test
    fun cancelledElsewhereIsNotUploadedAgain() {
        val s = store()
        phoneFile("D/a.bin", chunk * 2)
        val batch = s.create(BackPutRules.Job("copy", listOf(item(0, "D/a.bin", chunk * 2))))
        val c = Cloud()
        val r1 = run(s, batch, c) { c.puts.size >= 1 }
        assertTrue(r1 is BackPutRules.Run.Stopped)
        c.jobs[s.serverJob(batch, 0)!!] = "cancelled"
        assertEquals(BackPutRules.Run.Done(0, 1, 1, BackPutRules.CANCELLED, "copy"), run(s, batch, c))
        assertEquals(1, c.puts.size)
    }

    @Test
    fun changedPhoneFileIsRefused() {
        val s = store()
        phoneFile("D/a.bin", 11)
        val batch = s.create(BackPutRules.Job("copy", listOf(item(0, "D/a.bin", 10))))
        val c = Cloud()
        assertEquals(BackPutRules.Run.Done(0, 1, 1, BackPutRules.CHANGED, "copy"), run(s, batch, c))
        assertTrue(c.bodies.isEmpty())
    }

    @Test
    fun storeKeepsOnlyWellFormedBatchesAndSweepsOld() {
        val s = store()
        val batch = s.create(BackPutRules.Job("copy", listOf(item(0, "D/a.bin", 1))))
        assertEquals(listOf(batch), s.batches())
        assertEquals(listOf(batch), s.pending())
        s.setServerJob(batch, 0, "aaaaaaaa-bbbb-4ccc-8ddd-000000000009")
        s.setServerJob(batch, 0, "aaaaaaaa-bbbb-4ccc-8ddd-000000000010") // 처음 것 하나만
        assertEquals("aaaaaaaa-bbbb-4ccc-8ddd-000000000009", s.serverJob(batch, 0))
        assertTrue(runCatching { s.setServerJob(batch, 0, "x") }.isFailure)
        File(tmp.root, "back-put/not-a-batch").mkdirs()
        clock += QuickPhotoRules.STALE_MS + 1
        assertEquals(2, s.sweep())
        assertTrue(s.batches().isEmpty())
    }

    @Test
    fun stateAndTextsCarryNoNamesOrSecrets() {
        val s = store()
        val batch = s.create(BackPutRules.Job("copy", listOf(item(0, "D/비밀 이름.jpg", 1))))
        val text = BackUploadRules.stateMessage(true, null, put = s)
        assertTrue(text, text.contains("\"kinds\":[\"meeting\",\"down\",\"put\"]"))
        assertTrue(text, text.contains("\"puts\":[{\"id\":\"$batch\""))
        assertFalse(text.contains("비밀"))
        assertFalse(text.contains("FOLDER"))
        assertEquals("up:pjob:" + BackPutRules.jobJson(s, batch), BackPutRules.jobMessage(s, batch))
        val r = BackPutRules.Run.Stopped(BackPutRules.NETWORK, true, 2, 3)
        assertTrue(BackPutRules.stoppedText(r).contains("2개 남음"))
        assertEquals("파일 3개 클라우드로 옮기는 중", BackPutRules.progressTitle(3, "move"))
        assertEquals("파일 1/3 · 앱을 나가거나 화면을 꺼도 끝까지 올려요", BackPutRules.progressText(1, 3))
    }

    @Test
    fun sessionSendsJsonWithLoginAndPutsPiecesWithoutIt() {
        val sent = ArrayList<WidgetRequest>()
        val putUrls = ArrayList<String>()
        val answers = ArrayDeque<WidgetResponse>()
        val http = object : WidgetHttp {
            override fun send(request: WidgetRequest): WidgetResponse {
                sent.add(request)
                return when {
                    request.url.contains("/auth/v1/token") -> WidgetResponse(200, """{"access_token":"a2","refresh_token":"r2","expires_in":3600,"user":{"id":"$user"}}""")
                    request.url == url -> answers.removeFirst()
                    else -> WidgetResponse(200, """{"session":{"access_token":"a1","refresh_token":"r1","expires_in":3600,"user":{"id":"$user"}}}""")
                }
            }
            override fun put(url: String, file: File, start: Long, end: Long, total: Long): WidgetResponse {
                putUrls.add(url)
                if (start == 99L) throw IOException("x")
                return WidgetResponse(308, "")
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
        val j = "aaaaaaaa-bbbb-4ccc-8ddd-000000000001"
        answers.add(WidgetResponse(401, ""))
        answers.add(WidgetResponse(200, """{"ok":true,"job":{"id":"$j","status":"running"},"upload":{"url":"https://api.onedrive.com/up/1","offset":0,"chunk":5242880}}"""))
        val r = session.cloudCall(BackPutRules.resumeBody(j, "a.bin", 3))
        assertEquals(BackPutRules.Reply.Ok(j, "running", "https://api.onedrive.com/up/1", 0, 5242880), r)
        val calls = sent.filter { it.url == url }
        assertEquals(2, calls.size)
        assertEquals("Bearer a2", calls[1].headers["Authorization"])
        // 모르는 모양은 보내지 않는다.
        assertEquals(BackPutRules.Reply.Failed(BackPutRules.INTERNAL, false), session.cloudCall("""{"action":"job_cancel","confirm":true}"""))
        answers.add(WidgetResponse(503, ""))
        assertEquals(BackPutRules.Reply.Failed(BackPutRules.SERVER, true), session.cloudCall(BackPutRules.progressBody(j, 1)))
        // 이어 올리기 주소: 그 클라우드 주소만, 로그인 머리글은 도구에 넘기지도 않는다(put에는 머리글 칸이 없다).
        val f = tmp.newFile()
        f.writeBytes(ByteArray(200))
        assertEquals(BackPutRules.Sent.Next, session.cloudPut("od", "https://api.onedrive.com/up/1", f, 0, 3, 200))
        assertEquals(BackPutRules.Sent.Failed(BackPutRules.REFUSED, false), session.cloudPut("od", "https://evil.example/up", f, 0, 3, 200))
        assertEquals(BackPutRules.Sent.Failed(BackPutRules.REFUSED, false), session.cloudPut("gd", "https://api.onedrive.com/up/1", f, 0, 3, 200))
        assertEquals(BackPutRules.Sent.Failed(BackPutRules.NETWORK, true), session.cloudPut("od", "https://api.onedrive.com/up/1", f, 99, 100, 200))
        assertEquals(listOf("https://api.onedrive.com/up/1", "https://api.onedrive.com/up/1"), putUrls)
    }

    // ── 서버가 계정 전체를 거절(403 feature_off): 남은 파일을 하나씩 물어보지 않는다(이슈 5071) ──

    @Test
    fun accountRefusalStopsTheWholeBatchAfterOneAsk() {
        val refusal = MiniJson.parse("""{"ok":false,"code":"feature_off"}""")
        assertEquals(BackPutRules.Reply.Failed(BackPutRules.FORBIDDEN, false, whole = true), BackPutRules.reply(403, refusal))
        // 까닭이 다른 403은 그 파일만의 실패다.
        assertEquals(BackPutRules.Reply.Failed(BackPutRules.FORBIDDEN, false), BackPutRules.reply(403, MiniJson.parse("""{"ok":false,"code":"not_owner"}""")))
        assertEquals(BackPutRules.Reply.Failed(BackPutRules.FORBIDDEN, false), BackPutRules.reply(403, null))
        val s = store()
        val items = (0 until 4).map { phoneFile("Download/f$it.bin", 20, it); item(it, "Download/f$it.bin", 20) }
        val batch = s.create(BackPutRules.Job("move", items))
        var calls = 0
        var puts = 0
        val out = BackPutRules.run(
            s, batch, root(),
            call = { calls++; BackPutRules.reply(403, refusal) },
            put = { _, _, _, _, _, _ -> puts++; BackPutRules.Sent.Next },
        )
        assertEquals(1, calls)
        assertEquals(0, puts)
        assertTrue(out is BackPutRules.Run.Done)
        out as BackPutRules.Run.Done
        assertEquals(0, out.done)
        assertEquals(4, out.failed)
        assertEquals(BackPutRules.FORBIDDEN, out.first)
        assertTrue(s.left(batch).isEmpty())
        // 옮기기라도 폰 원본은 그대로다(올린 것이 없다).
        for (i in 0 until 4) assertTrue(File(root(), "Download/f$i.bin").isFile)
    }

    @Test
    fun oneFileRefusalStillMovesOnToTheNextFile() {
        val s = store()
        val c = Cloud()
        phoneFile("Download/a.bin", 20, 1)
        phoneFile("Download/b.bin", 20, 2)
        val batch = s.create(BackPutRules.Job("copy", listOf(item(0, "Download/a.bin", 20), item(1, "Download/b.bin", 20))))
        var first = true
        val out = BackPutRules.run(s, batch, root(), call = { if (first) { first = false; BackPutRules.failed(403) } else c.call(it) }, put = c::put)
        out as BackPutRules.Run.Done
        assertEquals(1, out.done)
        assertEquals(1, out.failed)
    }
}
