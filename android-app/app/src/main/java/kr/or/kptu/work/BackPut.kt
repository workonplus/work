package kr.or.kptu.work

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.URI
import java.security.SecureRandom

/**
 * APP-뒤에서올리기 ②(요청 #4226 ②): [파일] 이 폰 → 클라우드(원드라이브·구글 드라이브) 올리기(복사·옮기기)를 '뒤에서 올리기'(BackUpload) 부품으로 돈다.
 * 전에는 웹 화면이 폰 파일을 화면 메모리로 읽어 클라우드에 5MB씩 직접 보냈고, 화면을 숨기면 일부러 멈췄다(앱을 나가면 멈춤·앱이 닫히면 그 줄은 버려짐).
 * 이제 웹 화면은 '무엇을 어디로'(이 폰 파일 경로·크기·받을 클라우드 폴더 id)만 넘기고, 같은 BackUploadWorker(WorkManager 앞쪽 작업 dataSync·같은 알림 자리)가
 * 위젯 세션으로 서버 입구(cloud-files upload_open·upload_resume·upload_progress·upload_done — 웹 화면이 쓰는 그대로)를 부르고,
 * 서버가 열어 준 그 클라우드의 이어 올리기 주소(토큰 없이 조각을 받는 주소)에 파일 구간을 조각(서버가 정한 5MB)으로 직접 보낸다.
 * - 앱을 나가도·화면을 꺼도·앱이 닫혔다 다시 걸려도 이어 올린다: 다시 걸리면 upload_resume이 '클라우드가 어디까지 받았나'를 물어 그 자리부터.
 * - 서버가 클라우드에 직접 물어 맞춘 뒤(upload_done)에만 '올림'으로 센다. 같은 이름은 서버가 번호를 붙여 둘 다 둔다(덮어쓰기 없음).
 * - 옮기기: 폰 원본 휴지통은 앱이 혼자 하지 않는다(사진·동영상은 안드로이드 확인 창이 떠야 한다). 다 올린 뒤 묶음 상태에 올린 파일 경로(moved)를 싣고,
 *   [파일] 화면이 보일 때 지금 길(phone.op trash — 사람이 누른 옮기기의 끝)로 원본을 휴지통으로 보낸 뒤 up:pseen으로 묶음을 지운다.
 * 안드로이드 API를 쓰지 않아 JVM 시험 대상이다(BackPutTest). 안드로이드 부분은 BackUpload.kt(Worker·알림)·WidgetAuth(요청)·MainActivity(다리).
 *
 * 다리(KPTUAppShell, 허용 Origin 최상위 화면만, 'up:' 앞머리를 같이 쓴다):
 * - up:put:{"mode":"copy|move","whole":false,"confirm":true,"items":[{"path","size","source":"od|gd","to","big"?}…]} → up:ack:{"ok","step":"put","error","id"}
 *   whole = 폴더째 옮기기(하나라도 못 올리면 폰 원본을 모두 둔다 — moved를 비운다). 파일마다 to가 다를 수 있다(화면이 먼저 만든 클라우드 하위 폴더).
 * - up:pseen:<묶음>                                       끝난 묶음 기록 지움(옮기기면 원본 휴지통을 화면이 끝낸 뒤)
 * - (앱 → 웹) up:pjob:{"id","mode","whole","total","done","failed","left","state","reason","first","sent","size","sids":[…],"moved":[…],"dirs":[…]}
 * - up:hello 답(up:state)의 kinds에 "put", puts:[pjob…]
 * 넘기는 것은 이 폰 파일 경로·크기·받을 클라우드 폴더 id뿐이다. 로그인 정보·토큰·이어 올리기 주소는 웹↔앱 어느 쪽으로도 넘기지 않는다.
 * 이어 올리기 주소에는 로그인 머리글을 싣지 않는다(서버 safeUploadUrl과 같은 주소 규칙만 따라감, isUploadUrl).
 * 서버·DB·Edge 변경 없음. 로그·알림에 파일 이름·id·토큰·응답 원문을 싣지 않는다.
 */
object BackPutRules {
    const val KIND = "put"
    /** 한 묶음 파일 수(웹 UPLOAD_MAX와 같다). */
    const val MAX_ITEMS = 200
    /** 이보다 크면 사람이 [그래도 업로드]를 누른 것(big)만. 서버 BIG_BYTES·BIG_MAX_BYTES와 같다. */
    const val BIG = 200L * 1024 * 1024
    const val BIG_MAX = 2L * 1024 * 1024 * 1024
    /** 조각 크기는 서버가 준다(5MiB). 모양이 이상하면 이 범위로 자른다. */
    const val CHUNK = 5L * 1024 * 1024
    const val CHUNK_MIN = 256L * 1024
    const val CHUNK_MAX = 16L * 1024 * 1024
    const val RAW_MAX = 600_000
    /** 파일 하나에서 '이어 올리기 자리 다시 받기'를 이만큼까지(자리가 끝남·멈춤에서 다시 이음). 넘으면 잠시 뒤 다시(작업 다시 걸기). */
    const val REOPEN_MAX = 4
    val SOURCES = BackDownRules.SOURCES
    private val UUID = Regex("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
    private val ITEM = Regex("^[A-Za-z0-9!_.-]{1,200}$")
    private val ITEM_KEYS = setOf("path", "size", "source", "to", "big")

    /** to = 받을 클라우드 폴더 id(빈 글 = 맨 위). name은 경로 끝 칸(서버가 이름 규칙을 다시 본다). */
    data class Item(val index: Int, val path: String, val size: Long, val source: String, val to: String, val big: Boolean) {
        val name: String get() = path.substringAfterLast('/')
        val dir: String get() = if (path.contains('/')) path.substringBeforeLast('/') else ""
    }

    /** whole = 폴더째 옮기기(하나라도 못 올리면 폰 원본을 모두 둔다). */
    data class Job(val mode: String, val items: List<Item>, val whole: Boolean = false)

    fun isJobId(value: String?): Boolean = value != null && UUID.matches(value)

    /** up:put: 뒤 JSON. 사람이 누른 것만(confirm:true). 모양이 하나라도 틀리면 묶음 전체를 받지 않는다. */
    fun parse(raw: String?): Job? {
        if (raw == null || raw.length > RAW_MAX) return null
        val o = try { MiniJson.obj(MiniJson.parse(raw)) } catch (_: Exception) { null } ?: return null
        if (o["confirm"] != true) return null
        val mode = MiniJson.str(o["mode"])?.takeIf { it == "copy" || it == "move" } ?: return null
        val whole = when (val w = o["whole"]) {
            null -> false
            is Boolean -> w
            else -> return null
        }
        val list = MiniJson.list(o["items"]) ?: return null
        if (list.isEmpty() || list.size > MAX_ITEMS) return null
        val seen = HashSet<String>()
        val items = ArrayList<Item>(list.size)
        for ((i, raw1) in list.withIndex()) {
            val e = MiniJson.obj(raw1) ?: return null
            if (!ITEM_KEYS.containsAll(e.keys)) return null
            val path = MiniJson.str(e["path"])?.takeIf { p -> PhoneFilesRules.segments(p) != null } ?: return null
            if (!seen.add(path)) return null
            val size = MiniJson.num(e["size"])?.takeIf { n -> n == Math.floor(n) && n >= 0 && n <= BIG_MAX }?.toLong() ?: return null
            val source = MiniJson.str(e["source"])?.takeIf { s -> s in SOURCES } ?: return null
            val to = when (val t = e["to"]) {
                null -> ""
                is String -> t.takeIf { it.isEmpty() || BackDownRules.isId(source, it) } ?: return null
                else -> return null
            }
            val big = when (val b = e["big"]) {
                null -> false
                is Boolean -> b
                else -> return null
            }
            if (size > BIG && !big) return null
            items.add(Item(i, path, size, source, to, big))
        }
        return Job(mode, items, whole)
    }

    // ── 서버 요청 모양(WidgetRules가 cloud-files에 이 네 모양만 더 보낸다 — 웹 화면 openUploads·upPump·upSendPieces와 같은 칸) ──

    private fun q(s: String) = ShellRules.jsonString(s)

    fun openBody(item: Item, mime: String): String {
        require(item.source in SOURCES && (item.to.isEmpty() || BackDownRules.isId(item.source, item.to)) && item.size in 0..BIG_MAX)
        val sb = StringBuilder("{\"action\":\"upload_open\",\"confirm\":true,\"to_source\":").append(q(item.source))
        if (item.to.isNotEmpty()) sb.append(",\"to\":").append(q(item.to))
        sb.append(",\"name\":").append(q(item.name)).append(",\"size\":").append(item.size)
        if (mime.isNotEmpty()) sb.append(",\"mime\":").append(q(mime))
        if (item.size > BIG) sb.append(",\"big\":true")
        return sb.append('}').toString()
    }

    fun resumeBody(job: String, name: String, size: Long): String {
        require(isJobId(job) && size >= 0)
        return "{\"action\":\"upload_resume\",\"confirm\":true,\"id\":" + q(job) + ",\"name\":" + q(name) + ",\"size\":$size}"
    }

    fun progressBody(job: String, sent: Long): String {
        require(isJobId(job) && sent >= 0)
        return "{\"action\":\"upload_progress\",\"confirm\":true,\"id\":" + q(job) + ",\"sent\":$sent}"
    }

    /** 서버 DEVICE_ERRORS 중 하나만. */
    fun failBody(job: String, error: String): String {
        require(isJobId(job) && error in ERRORS)
        return "{\"action\":\"upload_progress\",\"confirm\":true,\"id\":" + q(job) + ",\"error\":" + q(error) + "}"
    }

    fun doneBody(job: String, item: String?): String {
        require(isJobId(job) && (item == null || ITEM.matches(item)))
        return "{\"action\":\"upload_done\",\"confirm\":true,\"id\":" + q(job) + (if (item != null) ",\"item_id\":" + q(item) else "") + "}"
    }

    val ERRORS = setOf("upload_failed", "session_expired", "no_space", "cloud_throttled")

    private fun whole(n: Any?, min: Double = 0.0, max: Double = BIG_MAX.toDouble()): Boolean = n is Double && n == Math.floor(n) && n >= min && n <= max

    /** cloud-files에 보내도 되는 본문인지(올리기 네 모양). 그 밖의 action·칸은 거절(받기 두 모양은 BackDownRules.allowedBody). */
    fun allowedBody(body: String?): Boolean {
        val o = try { MiniJson.obj(MiniJson.parse(body)) } catch (_: Exception) { null } ?: return false
        if (o["confirm"] != true) return false
        return when (MiniJson.str(o["action"])) {
            "upload_open" -> {
                val source = MiniJson.str(o["to_source"])
                val keys = setOf("action", "confirm", "to_source", "to", "name", "size", "mime", "big")
                source in SOURCES && keys.containsAll(o.keys) && o.keys.containsAll(setOf("action", "confirm", "to_source", "name", "size")) &&
                    (o["to"] == null || BackDownRules.isId(source, MiniJson.str(o["to"]))) && MiniJson.str(o["name"]).let { it != null && it.isNotEmpty() && it.length <= 400 } &&
                    whole(o["size"]) && (o["mime"] == null || o["mime"] is String) && (o["big"] == null || o["big"] == true)
            }
            "upload_resume" -> o.keys == setOf("action", "confirm", "id", "name", "size") && isJobId(MiniJson.str(o["id"])) &&
                MiniJson.str(o["name"]).let { it != null && it.length <= 400 } && whole(o["size"])
            "upload_progress" -> isJobId(MiniJson.str(o["id"])) && (
                (o.keys == setOf("action", "confirm", "id", "sent") && whole(o["sent"])) ||
                    (o.keys == setOf("action", "confirm", "id", "error") && MiniJson.str(o["error"]) in ERRORS))
            "upload_done" -> isJobId(MiniJson.str(o["id"])) && (o.keys == setOf("action", "confirm", "id") ||
                (o.keys == setOf("action", "confirm", "id", "item_id") && MiniJson.str(o["item_id"]).let { it != null && ITEM.matches(it) }))
            else -> false
        }
    }

    /** 이어 올리기 주소는 그 클라우드 올리기 주소일 때만 따라간다(서버 safeUploadUrl과 같은 규칙). 로그인 머리글은 싣지 않는다. */
    fun isUploadUrl(source: String, url: String?): Boolean {
        if (url == null || url.length > 4000) return false
        val u = try { URI(url) } catch (_: Exception) { return false }
        if (u.scheme != "https" || u.rawUserInfo != null || u.port != -1) return false
        val h = u.host?.lowercase() ?: return false
        return if (source == "gd") h == "www.googleapis.com" && (u.rawPath ?: "").startsWith("/upload/drive/v3/files")
        else source == "od" && (h == "graph.microsoft.com" || h == "api.onedrive.com" || h.endsWith(".onedrive.com") || h.endsWith(".1drv.com") || h.endsWith(".sharepoint.com") ||
            h.endsWith(".microsoftpersonalcontent.com"))
    }

    // ── 서버 답 ──

    sealed class Reply {
        /** job = 작업표 줄 id, status = 그 줄 상태, url = 이어 올리기 주소(없으면 이미 끝남 — 0바이트·이미 다 받음), offset = 클라우드가 받은 데까지. */
        data class Ok(val job: String?, val status: String?, val url: String?, val offset: Long, val chunk: Long) : Reply()
        object SignedOut : Reply()
        /** whole = 계정 전체의 거절(403 feature_off 등): 남은 파일도 올리지 않고 묶음을 거기서 끝낸다. */
        data class Failed(val code: String, val retry: Boolean, val whole: Boolean = false) : Reply()
    }

    /** 서버 상태 → 실패 갈래. 409(이미 끝났거나 취소된 줄·파일이 다름)는 CONFLICT로 나눠 부른 곳이 끝났는지 다시 묻는다. */
    fun failed(status: Int, refused: Boolean = false): Reply.Failed = when {
        status == 409 -> Reply.Failed(CONFLICT, false)
        status == 403 -> Reply.Failed(FORBIDDEN, false, whole = refused)
        status == 404 || status == 410 -> Reply.Failed(GONE, false)
        status == 413 -> Reply.Failed(TOO_BIG, false)
        status == 429 || status == 408 || status in 500..599 -> Reply.Failed(SERVER, true)
        else -> Reply.Failed(REFUSED, false)
    }

    fun reply(status: Int, body: Any?): Reply {
        if (status != 200) return failed(status, BackUploadRules.accountRefused(status, body))
        val map = MiniJson.obj(body) ?: return Reply.Failed(UNKNOWN, false)
        if (map["ok"] != true) return Reply.Failed(UNKNOWN, false)
        val job = MiniJson.obj(map["job"])
        val id = MiniJson.str(job?.get("id"))?.lowercase()?.takeIf { isJobId(it) }
        val st = MiniJson.str(job?.get("status"))
        val up = MiniJson.obj(map["upload"])
        val url = MiniJson.str(up?.get("url"))
        val off = MiniJson.num(up?.get("offset"))?.takeIf { whole(it) }?.toLong() ?: 0L
        val chunk = MiniJson.num(up?.get("chunk"))?.takeIf { whole(it) }?.toLong()?.coerceIn(CHUNK_MIN, CHUNK_MAX) ?: CHUNK
        return Reply.Ok(id, st, url, off, chunk)
    }

    /** 조각 하나를 보낸 결과. */
    sealed class Sent {
        /** 더 보내야 함(구글 308·원드라이브 202). */
        object Next : Sent()
        /** 마지막 조각을 받음(200·201). item = 클라우드가 알려 준 새 파일 id(모양이 다르면 null — 서버가 이름으로 찾음). */
        data class Finished(val item: String?) : Sent()
        /** 자리가 끝났거나 받은 곳이 어긋남(404·410·416): upload_resume으로 다시 묻는다(서버가 새 자리를 열거나 받은 곳을 알려 줌). */
        object Expired : Sent()
        data class Failed(val code: String, val retry: Boolean) : Sent()
    }

    fun sent(status: Int, body: String?): Sent = when {
        status == 308 || status == 202 -> Sent.Next
        status == 200 || status == 201 -> Sent.Finished(
            (try { MiniJson.str(MiniJson.obj(MiniJson.parse(body))?.get("id")) } catch (_: Exception) { null })?.takeIf { ITEM.matches(it) },
        )
        status == 404 || status == 410 || status == 416 -> Sent.Expired
        status == 429 || status == 408 || status in 500..599 -> Sent.Failed(SERVER, true)
        else -> Sent.Failed(REFUSED, false)
    }

    // ── 묶음 한 번 돌리기 ──

    sealed class Run {
        data class Done(val done: Int, val failed: Int, val total: Int, val first: String?, val mode: String, val whole: Boolean = false) : Run()
        data class Stopped(val reason: String, val retry: Boolean, val left: Int, val total: Int) : Run()
    }

    /** 파일 하나의 결과: null = 올림(서버가 맞춤). */
    private sealed class One {
        data class Failed(val code: String, val retry: Boolean, val whole: Boolean = false) : One()
        object SignedOut : One()
    }

    /**
     * 남은 파일을 차례로 올린다. root = 폰 저장 공간 뿌리(권한은 부른 곳이 확인).
     * call(body) = cloud-files 요청 한 번(본문은 위 네 모양). put(source, url, file, start, end, total) = 그 클라우드 이어 올리기 주소에 [start, end) 구간 한 조각.
     * stopped() = 시스템이 작업을 멈췄나. after = 조각 하나·파일 하나가 끝날 때마다(진행 알림·화면 알림).
     */
    fun run(
        store: BackPutStore, batch: String, root: File,
        stopped: () -> Boolean = { false },
        after: () -> Unit = {},
        call: (String) -> Reply,
        put: (String, String, File, Long, Long, Long) -> Sent,
    ): Run {
        val job = store.job(batch) ?: return Run.Done(0, 0, 0, null, "copy").also { store.drop(batch) }
        val total = job.items.size
        var refused = false
        for (item in store.left(batch)) {
            if (stopped()) return Run.Stopped(INTERNAL, true, store.left(batch).size, total)
            when (val r = one(store, batch, root, item, stopped, after, call, put)) {
                null -> store.finish(batch, item.index, null)
                is One.Failed -> when {
                    r.retry -> return Run.Stopped(r.code, true, store.left(batch).size, total)
                    // 계정 전체의 거절: 남은 파일을 하나씩 물어보지 않고 모두 같은 까닭으로 끝낸다(폰 원본은 그대로).
                    r.whole -> {
                        refused = true
                        store.left(batch).forEach { store.finish(batch, it.index, r.code) }
                    }
                    else -> store.finish(batch, item.index, r.code)
                }
                One.SignedOut -> return Run.Stopped(SIGNED_OUT, false, store.left(batch).size, total)
            }
            after()
            if (refused) break
        }
        val left = store.left(batch)
        if (left.isNotEmpty()) return Run.Stopped(INTERNAL, true, left.size, total)
        val results = store.results(batch)
        val failed = results.count { it.error != null }
        store.stop(batch, null)
        return Run.Done(total - failed, failed, total, results.firstOrNull { it.error != null }?.error, job.mode, job.whole)
    }

    private fun asOne(r: Reply): One = when (r) {
        Reply.SignedOut -> One.SignedOut
        is Reply.Failed -> One.Failed(r.code, r.retry, r.whole)
        is Reply.Ok -> One.Failed(UNKNOWN, false)
    }

    private fun one(
        store: BackPutStore, batch: String, root: File, item: Item, stopped: () -> Boolean, after: () -> Unit,
        call: (String) -> Reply, put: (String, String, File, Long, Long, Long) -> Sent,
    ): One? {
        val file = PhoneFilesRules.resolve(root, item.path)
        if (file == null || !file.isFile) return One.Failed(MISSING, false)
        // 화면이 본 크기와 다르면(그사이 바뀜) 올리지 않는다 — 서버 줄의 크기와 어긋나 다른 파일을 섞게 된다.
        if (file.length() != item.size) return One.Failed(CHANGED, false)
        var job = store.serverJob(batch, item.index)
        if (job == null) {
            when (val r = call(openBody(item, PhoneFilesRules.mimeOf(item.name).takeIf { it != "application/octet-stream" } ?: ""))) {
                is Reply.Ok -> {
                    job = r.job ?: return One.Failed(UNKNOWN, false)
                    store.setServerJob(batch, item.index, job)
                    // 0바이트는 서버가 바로 만든다(자리 없음).
                    if (r.url == null) return if (r.status == "done") null else One.Failed(UNKNOWN, false)
                }
                else -> return asOne(r)
            }
        }
        var reopen = 0
        while (true) {
            if (stopped()) return One.Failed(INTERNAL, true)
            if (++reopen > REOPEN_MAX) return One.Failed(SERVER, true)
            // 차례가 오면 '보내는 중'으로 바꾸며 자리·클라우드가 받은 곳을 받는다(처음이면 0, 다시 걸린 것이면 받은 데부터).
            val slot = when (val r = call(resumeBody(job!!, item.name, item.size))) {
                is Reply.Ok -> r
                is Reply.Failed -> {
                    if (r.code != CONFLICT) return asOne(r)
                    // 이미 끝났거나(다른 실행이 마침) 취소된 줄: 끝났는지 서버에 묻고, 아니면 취소로 센다.
                    return when (val d = call(doneBody(job, null))) {
                        is Reply.Ok -> if (d.status == "done") null else One.Failed(CANCELLED, false)
                        is Reply.Failed -> if (d.retry) One.Failed(d.code, true) else if (d.whole) asOne(d) else One.Failed(CANCELLED, false)
                        Reply.SignedOut -> One.SignedOut
                    }
                }
                Reply.SignedOut -> return One.SignedOut
            }
            if (slot.url == null) return if (slot.status == "done") null else One.Failed(UNKNOWN, false)
            if (!isUploadUrl(item.source, slot.url)) return One.Failed(REFUSED, false)
            var off = slot.offset.coerceIn(0, item.size)
            store.progress(batch, item.index, off)
            var again = false
            while (!again) {
                if (stopped()) return One.Failed(INTERNAL, true)
                if (off >= item.size) { again = true; break } // 다 보냈는데 끝 답을 못 받음: 다시 물으면 서버가 끝을 맞춘다
                val end = minOf(off + slot.chunk, item.size)
                when (val s = put(item.source, slot.url, file, off, end, item.size)) {
                    Sent.Next -> {
                        off = end
                        store.progress(batch, item.index, off)
                        after()
                        when (val p = call(progressBody(job, off))) {
                            is Reply.Ok -> when (p.status) {
                                "cancelled" -> return One.Failed(CANCELLED, false)
                                // 오래 소식이 없어 서버가 멈춤으로 바꿨으면 다시 '보내는 중'으로 바꾸고 받은 곳부터.
                                "paused", "failed", "queued" -> again = true
                            }
                            Reply.SignedOut -> return One.SignedOut
                            // 진행 알림은 덧붙임: 다음 조각 때 다시. 계정 전체의 거절만 여기서 멈춘다(조각을 더 보내지 않는다).
                            is Reply.Failed -> if (p.whole) return asOne(p)
                        }
                    }
                    is Sent.Finished -> return when (val d = call(doneBody(job, s.item))) {
                        is Reply.Ok -> null
                        Reply.SignedOut -> One.SignedOut
                        // 서버가 아직 못 맞춤: 다시 걸리면 upload_resume이 클라우드에 물어 끝낸다.
                        is Reply.Failed -> if (d.retry) One.Failed(d.code, true) else if (d.whole) asOne(d) else One.Failed(UNKNOWN, false)
                    }
                    Sent.Expired -> again = true
                    is Sent.Failed -> {
                        if (s.retry) return One.Failed(s.code, true)
                        call(failBody(job, "upload_failed"))
                        return One.Failed(s.code, false)
                    }
                }
            }
        }
    }

    /** WorkManager가 저절로 다시 할지: 다시 될 실패이고 3번 안쪽(뒤에서 올리기와 같음). */
    fun autoRetry(run: Run.Stopped, attempts: Int): Boolean = run.retry && attempts < QuickPhotoRules.AUTO_RETRIES - 1

    // ── 다리 글 ──

    fun jobJson(store: BackPutStore, batch: String): String? {
        val job = store.job(batch) ?: return null
        val total = job.items.size
        val results = store.results(batch)
        val failed = results.count { it.error != null }
        val left = total - results.size
        val stop = store.stopped(batch)
        val state = if (left == 0) "done" else if (stop != null) "stopped" else "run"
        val size = job.items.sumOf { it.size }
        val doneIdx = results.map { it.index }.toSet()
        val sent = job.items.filter { it.index in doneIdx }.sumOf { it.size } + store.partial(batch).filterKeys { it !in doneIdx }.values.sum()
        val ok = results.filter { it.error == null }.map { it.index }.toSet()
        val sids = store.serverJobs(batch).filterKeys { it !in doneIdx }.values.take(MAX_ITEMS)
        // 옮기기: 다 끝난 묶음만 올린 파일 경로를 싣는다(화면이 원본을 휴지통으로 보낸 뒤 up:pseen). 폴더째(whole)는 하나라도 못 올렸으면 모두 둔다.
        val keepAll = job.whole && failed > 0
        val moved = if (job.mode == "move" && state == "done" && !keepAll) job.items.filter { it.index in ok }.map { it.path } else emptyList()
        val dirs = job.items.map { it.dir }.distinct().take(20)
        fun arr(l: List<String>) = l.joinToString(",", "[", "]") { q(it) }
        return "{\"id\":" + q(batch) + ",\"mode\":\"${job.mode}\",\"whole\":${job.whole},\"total\":$total,\"done\":${results.size - failed}" +
            ",\"failed\":$failed,\"left\":$left,\"state\":\"$state\",\"reason\":" + q(if (state == "stopped") stop ?: "" else "") +
            ",\"first\":" + q(results.firstOrNull { it.error != null }?.error ?: "") +
            ",\"sent\":${sent.coerceAtMost(size)},\"size\":$size,\"sids\":" + arr(sids) + ",\"moved\":" + arr(moved) + ",\"dirs\":" + arr(dirs) + "}"
    }

    fun jobMessage(store: BackPutStore, batch: String): String? = jobJson(store, batch)?.let { "up:pjob:$it" }

    /** up:state에 붙이는 묶음들(새 것부터 20개). */
    fun jobsJson(store: BackPutStore?): String =
        store?.batches()?.take(BackUploadRules.JOBS_MAX)?.mapNotNull { jobJson(store, it) }.orEmpty().joinToString(",")

    // ── 까닭 코드(BackUploadRules·BackDownRules와 같은 것은 같은 값) ──

    const val NETWORK = BackUploadRules.NETWORK
    const val SERVER = BackUploadRules.SERVER
    const val SIGNED_OUT = BackUploadRules.SIGNED_OUT
    const val FORBIDDEN = BackUploadRules.FORBIDDEN
    const val GONE = BackUploadRules.GONE
    const val UNKNOWN = BackUploadRules.UNKNOWN
    const val REFUSED = BackUploadRules.REFUSED
    const val INTERNAL = BackUploadRules.INTERNAL
    const val MISSING = BackUploadRules.MISSING
    const val TOO_BIG = "too_large"
    const val CHANGED = BackDownRules.CHANGED
    const val PERMISSION = BackDownRules.PERMISSION
    const val CONFLICT = "conflict"
    const val CANCELLED = "cancelled"

    fun reasonText(code: String?): String = when (code) {
        NETWORK -> "인터넷이 끊겨 있어요"
        SERVER -> "클라우드가 잠시 답하지 않아요"
        SIGNED_OUT -> "앱 로그인을 확인하지 못했어요"
        FORBIDDEN -> "올릴 권한을 확인하지 못했어요"
        GONE -> "받을 클라우드 폴더를 찾지 못했어요"
        MISSING -> "폰에서 파일을 찾지 못했어요"
        CHANGED -> "그사이 폰 파일이 바뀌었어요"
        TOO_BIG -> "파일이 너무 커요(2GB까지)"
        PERMISSION -> "파일 접근 허용이 꺼져 있어요"
        CANCELLED -> "다른 곳에서 멈췄어요"
        UNKNOWN -> "올렸는지 확인하지 못했어요"
        INTERNAL -> "앱이 업로드를 잇지 못했어요"
        else -> "클라우드가 받지 않았어요"
    }

    // ── 알림 글(파일 이름 없이 개수만) ──

    fun progressTitle(total: Int, mode: String = "copy"): String = "파일 ${total.coerceAtLeast(1)}개 클라우드로 " + if (mode == "move") "옮기는 중" else "올리는 중"

    fun progressText(done: Int, total: Int): String {
        val t = total.coerceAtLeast(1)
        return "파일 ${done.coerceIn(0, t)}/$t · 앱을 나가거나 화면을 꺼도 끝까지 올려요"
    }

    fun doneText(run: Run.Done): String {
        val head = when {
            run.failed <= 0 -> "클라우드로 파일 ${run.done}개를 올렸어요"
            run.done <= 0 -> "클라우드로 파일 ${run.total}개를 올리지 못했어요 · " + reasonText(run.first)
            else -> "클라우드로 파일 ${run.total}개 중 ${run.failed}개를 올리지 못했어요 · " + reasonText(run.first)
        }
        return when {
            run.mode != "move" || run.done <= 0 -> head
            run.whole && run.failed > 0 -> "$head · 폰 원본은 모두 그대로 두었어요"
            else -> "$head · 폰 원본은 [파일]을 열면 휴지통으로 보내요"
        }
    }

    fun stoppedText(run: Run.Stopped): String {
        val tail = if (run.reason == SIGNED_OUT) "앱을 열면 로그인을 확인하고 이어 올려요" else "앱을 열면 남은 것부터 이어 올려요"
        return "클라우드로 업로드가 멈췄어요(${run.left}개 남음) · " + reasonText(run.reason) + " · " + tail
    }
}

/**
 * 뒤에서 올리기(이 폰 → 클라우드) 묶음 기록(앱 전용·백업 제외 폴더 back-put/<묶음>/). 파일 바이트는 두지 않는다(폰 원본을 그 자리에서 읽는다).
 * job = 모드·대상 목록(v1), sjob = 파일마다 서버 작업표 줄 id(이어 올리기에 씀), done = 끝난 번호(올림·실패 까닭), stop = 멈춘 까닭,
 * at = 올리는 중인 파일의 보낸 바이트(진행 표시용, 실제 이어 갈 곳은 서버가 클라우드에 물어 정한다). 끝난 묶음은 up:pseen 또는 3일 뒤 지운다.
 * 안드로이드 API 없이 java.io만 써서 JVM 시험 대상이다.
 */
class BackPutStore(private val root: File, private val now: () -> Long = System::currentTimeMillis) {
    /** 목록(batches·pending)에 보일 묶음(기본 모두). 화면·이어 하기는 지금 로그인한 사람 것만(BackUpload.mine). */
    var mine: (String) -> Boolean = { true }

    data class Result(val index: Int, val error: String?)

    private val random = SecureRandom()

    private fun dir(batch: String): File {
        require(QuickPhotoRules.isBatch(batch))
        return File(root, batch)
    }

    /** 새 묶음을 만들고 목록을 쓴다(쓰기가 끝나야 job 파일이 생긴다 — 반쯤 쓴 묶음은 batches에 없다). */
    fun create(job: BackPutRules.Job): String {
        require(job.items.isNotEmpty() && job.items.size <= BackPutRules.MAX_ITEMS)
        val bytes = ByteArray(18).also(random::nextBytes)
        val id = java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
        val d = dir(id)
        if (!d.mkdirs()) throw IOException("mkdir")
        val sb = StringBuilder("v1\n").append(job.mode).append('\t').append(if (job.whole) 1 else 0).append('\t').append(now()).append('\n')
        for (x in job.items) {
            require(PhoneFilesRules.segments(x.path) != null && x.source in BackPutRules.SOURCES && (x.to.isEmpty() || BackDownRules.isId(x.source, x.to)))
            sb.append(x.index).append('\t').append(x.size).append('\t').append(x.source).append('\t').append(x.to)
                .append('\t').append(if (x.big) 1 else 0).append('\t').append(x.path).append('\n')
        }
        val tmp = File(d, "$JOB.tmp")
        tmp.writeText(sb.toString())
        if (!tmp.renameTo(File(d, JOB))) throw IOException("seal")
        return id
    }

    private fun lines(f: File): List<String> = try {
        if (f.isFile) f.readLines() else emptyList()
    } catch (_: IOException) {
        emptyList()
    }

    fun job(batch: String): BackPutRules.Job? {
        val l = lines(File(dir(batch), JOB))
        if (l.size < 3 || l[0] != "v1") return null
        val h = l[1].split('\t')
        if (h.size != 3 || (h[0] != "copy" && h[0] != "move")) return null
        val items = l.drop(2).mapIndexed { i, line ->
            val p = line.split('\t', limit = 6)
            if (p.size != 6 || p[0].toIntOrNull() != i) return null
            val size = p[1].toLongOrNull() ?: return null
            if (size !in 0..BackPutRules.BIG_MAX || p[2] !in BackPutRules.SOURCES || (p[3].isNotEmpty() && !BackDownRules.isId(p[2], p[3])) ||
                PhoneFilesRules.segments(p[5]) == null) return null
            BackPutRules.Item(i, p[5], size, p[2], p[3], p[4] == "1")
        }
        return if (items.isEmpty()) null else BackPutRules.Job(h[0], items, h[1] == "1")
    }

    private fun createdAt(batch: String): Long? = lines(File(dir(batch), JOB)).getOrNull(1)?.split('\t')?.getOrNull(2)?.toLongOrNull()

    fun results(batch: String): List<Result> =
        lines(File(dir(batch), DONE)).mapNotNull { line ->
            val p = line.split('\t')
            val i = p.getOrNull(0)?.toIntOrNull()
            if (p.size != 2 || i == null) null else Result(i, p[1].ifEmpty { null }?.let { if (BackUploadRules.isCode(it)) it else BackPutRules.UNKNOWN })
        }.distinctBy { it.index }

    /** 아직 끝내지 않은 파일(번호 순). */
    fun left(batch: String): List<BackPutRules.Item> {
        val done = results(batch).map { it.index }.toSet()
        return job(batch)?.items?.filter { it.index !in done }.orEmpty()
    }

    fun finish(batch: String, index: Int, error: String?) {
        require(error == null || BackUploadRules.isCode(error))
        if (results(batch).none { it.index == index }) {
            FileOutputStream(File(dir(batch), DONE), true).use { it.write("$index\t${error ?: ""}\n".toByteArray()) }
        }
        File(dir(batch), AT).delete()
    }

    /** 파일마다 서버 작업표 줄 id(처음 연 것 하나 — 다시 걸리면 이 줄로 잇는다). */
    fun serverJobs(batch: String): Map<Int, String> {
        val m = LinkedHashMap<Int, String>()
        for (line in lines(File(dir(batch), SJOB))) {
            val p = line.split('\t')
            val i = p.getOrNull(0)?.toIntOrNull() ?: continue
            val id = p.getOrNull(1)?.takeIf { p.size == 2 && BackPutRules.isJobId(it) } ?: continue
            m.putIfAbsent(i, id)
        }
        return m
    }

    fun serverJob(batch: String, index: Int): String? = serverJobs(batch)[index]

    fun setServerJob(batch: String, index: Int, id: String) {
        require(BackPutRules.isJobId(id))
        if (serverJob(batch, index) == null) FileOutputStream(File(dir(batch), SJOB), true).use { it.write("$index\t$id\n".toByteArray()) }
    }

    fun progress(batch: String, index: Int, sent: Long) {
        try {
            File(dir(batch), AT).writeText("$index\t$sent")
        } catch (_: IOException) {
        }
    }

    fun partial(batch: String): Map<Int, Long> {
        val p = lines(File(dir(batch), AT)).firstOrNull()?.split('\t') ?: return emptyMap()
        val i = p.getOrNull(0)?.toIntOrNull() ?: return emptyMap()
        val n = p.getOrNull(1)?.toLongOrNull() ?: return emptyMap()
        return mapOf(i to n)
    }

    fun stop(batch: String, reason: String?) {
        val f = File(dir(batch), STOP)
        if (reason == null) f.delete() else {
            require(BackUploadRules.isCode(reason))
            f.writeText(reason)
        }
    }

    fun stopped(batch: String): String? = lines(File(dir(batch), STOP)).firstOrNull()?.trim()?.takeIf { BackUploadRules.isCode(it) }

    fun exists(batch: String): Boolean = dir(batch).isDirectory

    fun batches(): List<String> =
        root.listFiles().orEmpty().filter { it.isDirectory && QuickPhotoRules.isBatch(it.name) && File(it, JOB).isFile && mine(it.name) }
            .sortedByDescending { createdAt(it.name) ?: 0L }.map { it.name }

    /** 아직 올릴 것이 남은 묶음. */
    fun pending(): List<String> = batches().filter { b -> job(b) != null && left(b).isNotEmpty() }

    fun drop(batch: String) {
        dir(batch).deleteRecursively()
    }

    /** 끝난 묶음만 지운다. 올리는 중이면 false. */
    fun seen(batch: String): Boolean {
        if (!exists(batch) || batch in pending()) return false
        drop(batch)
        return true
    }

    /** 3일 지난 묶음·목록 없는 묶음·묶음이 아닌 것을 지운다(폰 원본·클라우드에는 손대지 않음). */
    fun sweep(): Int {
        var n = 0
        for (d in root.listFiles().orEmpty()) {
            val at = if (d.isDirectory && QuickPhotoRules.isBatch(d.name)) createdAt(d.name) else null
            val age = if (at == null) null else now() - at
            if (age == null || age > QuickPhotoRules.STALE_MS || age < -QuickPhotoRules.STALE_MS) {
                d.deleteRecursively()
                n++
            }
        }
        return n
    }

    private companion object {
        const val JOB = "job"
        const val SJOB = "sjob"
        const val DONE = "done"
        const val STOP = "stop"
        const val AT = "at"
    }
}
