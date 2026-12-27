package kr.or.kptu.work

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.security.SecureRandom

/**
 * APP-뒤에서받기 ①(요청 #4226): [파일] 클라우드(원드라이브·구글 드라이브) → 이 폰 받기(복사·옮기기)를 '뒤에서 올리기'(BackUpload) 부품으로 돈다.
 * 전에는 웹 화면이 파일을 통째로 화면 메모리에 받아 앱에 넘겼다(앱을 나가면 안드로이드가 화면을 얼리거나 닫아 받던 파일에서 멈춤).
 * 이제 웹 화면은 '무엇을 어디로'(클라우드 id·이름·크기·받을 폰 폴더)만 넘기고, 같은 BackUploadWorker(WorkManager 앞쪽 작업 dataSync·같은 알림 자리)가
 * 위젯 세션으로 서버 입구(cloud-files media, Range)에서 4MB씩 받아 받을 폴더의 숨긴 임시 파일에 이어 쓴다.
 * - 앱을 나가도·화면을 꺼도·앱이 닫혔다 다시 걸려도 이어 받는다: 임시 파일 길이가 곧 '받은 만큼'이라 그 자리부터 다시(Range).
 * - 다 받고 크기가 맞을 때만 번호 붙인 이름(덮어쓰기 없음, PhoneFilesRules.numbered)으로 바꾼다. 실패하면 임시 파일을 지운다.
 * - 옮기기는 복사가 끝난 뒤에만 원본을 그 클라우드 휴지통으로(cloud-files trash, 화면과 같은 서버 요청). whole이면 하나라도 못 받았을 때 원본을 모두 둔다(폴더째).
 * 안드로이드 API를 쓰지 않아 JVM 시험 대상이다(BackDownTest). 안드로이드 부분은 BackUpload.kt(Worker·알림)·MainActivity(다리).
 *
 * 다리(KPTUAppShell, 허용 Origin 최상위 화면만, 'up:' 앞머리를 같이 쓴다):
 * - up:down:{"mode":"copy|move","whole":false,"confirm":true,"items":[{"source":"od|gd","id","size","dir","name"}…]} → up:ack:{"ok","step":"down","error","id"}
 * - up:dseen:<묶음>                                       끝난 묶음 기록 지움
 * - (앱 → 웹) up:djob:{"id","mode","total","done","failed","left","state","reason","first","kept","got","size","dirs":[…]}
 * - up:hello 답(up:state)의 kinds에 "down", downs:[djob…]
 * 넘기는 것은 클라우드 id·이름·크기·받을 폰 폴더뿐이다. 로그인 정보·토큰은 웹↔앱 어느 쪽으로도 넘기지 않는다.
 * 서버 입구는 지금 것(cloud-files의 media·media-url·trash, 웹 화면이 쓰는 그대로).
 * 요청 #4954: 원드라이브 원본은 서버를 거치지 않는다 — 서버(media-url)는 권한을 보고 짧게 사는 주소만 주고, 조각은 그 주소에서 바로 받는다(로그인 머리글 없음).
 *   주소는 앱 메모리에만 하나 두고(기록·다리 글·알림에 없음), 못 받으면 까닭을 알리고 멈춘다. 서버를 거치는 옛 길로 돌아가지 않는다. 구글 드라이브는 그런 주소가 없어 media 그대로.
 * 로그·다리 글·알림에 파일 이름·id·토큰·응답 원문을 싣지 않는다(다리 글은 개수·바이트·폴더 경로만 — 폴더 경로는 화면이 넘긴 것 그대로 돌려준다).
 */
object BackDownRules {
    const val KIND = "down"
    /** 한 묶음 파일 수. 화면은 넘으면 묶음을 나눈다(폴더째 옮기기는 나누지 않고 지금 길로). */
    const val MAX_ITEMS = 500
    /** 한 번에 받는 조각(Range). 화면 메모리가 아니라 앱 메모리에 잠깐 둔다. */
    const val PIECE = 4L * 1024 * 1024
    const val SAVE_MAX = PhoneFilesRules.SAVE_MAX
    /** 받기 전에 남겨 둘 폰 빈 공간(PhoneFilesWrite.begin과 같다). */
    const val SPACE_MARGIN = 16L * 1024 * 1024
    /** 원본 휴지통 한 번에 보내는 id 수. */
    const val TRASH_CHUNK = 100
    const val RAW_MAX = 690_000
    val SOURCES = setOf("od", "gd")
    private val ID = Regex("^[A-Za-z0-9!_.-]{1,200}$")
    private val GD_ID = Regex("^[A-Za-z0-9_-]{1,200}$")

    data class Item(val index: Int, val source: String, val id: String, val size: Long, val dir: String, val name: String)

    /** mode: copy|move. whole: 하나라도 못 받으면 원본을 모두 둔다(폴더째 옮기기). */
    data class Job(val mode: String, val whole: Boolean, val items: List<Item>)

    fun isId(source: String?, id: String?): Boolean =
        id != null && (if (source == "gd") GD_ID.matches(id) else source == "od" && ID.matches(id))

    /** up:down: 뒤 JSON. 사람이 누른 것만(confirm:true). 모양이 하나라도 틀리면 묶음 전체를 받지 않는다. */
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
        val items = ArrayList<Item>(list.size)
        for ((i, raw1) in list.withIndex()) {
            val e = MiniJson.obj(raw1) ?: return null
            val source = MiniJson.str(e["source"])?.takeIf { s -> s in SOURCES } ?: return null
            val id = MiniJson.str(e["id"])?.takeIf { s -> isId(source, s) } ?: return null
            val size = MiniJson.num(e["size"])?.takeIf { n -> n == Math.floor(n) && n >= 0 && n <= SAVE_MAX }?.toLong() ?: return null
            val dir = MiniJson.str(e["dir"]) ?: return null
            val name = MiniJson.str(e["name"])
            if (!PhoneFilesRules.dirOk(dir) || !PhoneFilesRules.nameOk(name)) return null
            if (PhoneFilesRules.segments(if (dir.isEmpty()) name!! else "$dir/$name") == null) return null
            items.add(Item(i, source, id, size, dir, name!!))
        }
        return Job(mode, whole, items)
    }

    // ── 서버 요청 모양(WidgetRules가 cloud-files에 이 세 모양만 보낸다) ──

    fun mediaBody(source: String, id: String): String {
        require(isId(source, id))
        return "{\"action\":\"media\",\"source\":" + ShellRules.jsonString(source) + ",\"id\":" + ShellRules.jsonString(id) + "}"
    }

    /** 원드라이브 원본을 직접 받을 주소 묻기(요청 #4954). 원드라이브만. */
    fun directBody(id: String): String {
        require(isId("od", id))
        return "{\"action\":\"media-url\",\"source\":\"od\",\"id\":" + ShellRules.jsonString(id) + "}"
    }

    /** 직접 받는 주소는 Microsoft 파일 배달 주소일 때만 따라간다(서버 DIRECT_HOSTS·웹 directUrl과 같은 규칙). 로그인 머리글은 싣지 않는다. */
    private val DIRECT_HOSTS = listOf(".sharepoint.com", ".1drv.com", ".livefilestore.com", ".microsoftpersonalcontent.com", ".svc.ms")

    fun isDirectUrl(url: String?): Boolean {
        if (url == null || url.length > 8000) return false
        val u = try { java.net.URI(url) } catch (_: Exception) { return false }
        if (u.scheme != "https" || u.rawUserInfo != null || u.port != -1) return false
        val h = u.host?.lowercase() ?: return false
        return DIRECT_HOSTS.any { h.endsWith(it) }
    }

    /** 직접 받을 주소 하나(메모리에만). until까지만 쓰고 다시 묻는다. */
    class Direct(val id: String, val url: String, val until: Long)

    /** media-url 답 → 주소. 모양이 다르면 null. 서버가 알린 수명보다 1분 일찍, 길어도 50분까지만 쓴다. */
    fun direct(id: String, body: Any?, now: Long): Direct? {
        val o = MiniJson.obj(body) ?: return null
        val url = MiniJson.str(o["url"])
        if (o["ok"] != true || !isDirectUrl(url)) return null
        val live = (MiniJson.num(o["expires_in"]) ?: 0.0).coerceIn(0.0, 3000.0).toLong() - 60
        return Direct(id, url!!, now + live.coerceAtLeast(0) * 1000)
    }

    fun trashBody(source: String, ids: List<String>): String {
        require(ids.isNotEmpty() && ids.size <= TRASH_CHUNK && ids.all { isId(source, it) })
        return "{\"action\":\"trash\",\"confirm\":true,\"source\":" + ShellRules.jsonString(source) +
            ",\"ids\":[" + ids.joinToString(",") { ShellRules.jsonString(it) } + "]}"
    }

    /** cloud-files에 보내도 되는 본문인지: media(읽기) 하나, media-url(원드라이브 주소 묻기) 하나, 또는 trash(원본 휴지통, confirm) 하나. 그 밖의 action·칸은 거절. */
    fun allowedBody(body: String?): Boolean {
        val o = try { MiniJson.obj(MiniJson.parse(body)) } catch (_: Exception) { null } ?: return false
        val source = MiniJson.str(o["source"])
        if (source !in SOURCES) return false
        return when (MiniJson.str(o["action"])) {
            "media" -> o.keys == setOf("action", "source", "id") && isId(source, MiniJson.str(o["id"]))
            "media-url" -> o.keys == setOf("action", "source", "id") && source == "od" && isId("od", MiniJson.str(o["id"]))
            "trash" -> {
                val ids = MiniJson.list(o["ids"]) ?: return false
                o.keys == setOf("action", "confirm", "source", "ids") && o["confirm"] == true && ids.size in 1..TRASH_CHUNK &&
                    ids.all { isId(source, it as? String) }
            }
            else -> false
        }
    }

    // ── 조각 하나·휴지통 한 번의 결과 ──

    sealed class Piece {
        /** total = 서버가 알려 준 파일 전체 크기(Content-Range 끝, 모르면 null). */
        class Got(val bytes: ByteArray, val total: Long?) : Piece()
        object SignedOut : Piece()
        /** whole = 계정 전체의 거절(403 feature_off 등): 남은 파일도 받지 않고 묶음을 거기서 끝낸다. */
        data class Failed(val code: String, val retry: Boolean, val whole: Boolean = false) : Piece()
    }

    /** 서버 답 상태 → 실패 갈래(200·206이 아닌 것만). 429·5xx는 잠시 뒤 다시(서버 중계 cloud_unavailable 포함). */
    fun pieceFailed(status: Int, refused: Boolean = false): Piece.Failed = when {
        status == 403 -> Piece.Failed(FORBIDDEN, false, whole = refused)
        status == 404 || status == 410 -> Piece.Failed(GONE, false)
        status == 413 || status == 415 -> Piece.Failed(REFUSED, false)
        status == 429 || status in 500..599 || status == 408 -> Piece.Failed(SERVER, true)
        else -> Piece.Failed(REFUSED, false)
    }

    /** Content-Range 'bytes a-b/total' → total. */
    fun rangeTotal(value: String?): Long? = value?.let { Regex("^bytes \\d+-\\d+/(\\d+)$").find(it.trim())?.groupValues?.get(1)?.toLongOrNull() }

    sealed class Trashed {
        /** gone = 휴지통으로 간 것(이미 없던 것 포함), kept = 못 보낸 것(원본 그대로). */
        data class Ok(val gone: Int, val kept: Int) : Trashed()
        object SignedOut : Trashed()
        data class Failed(val code: String, val retry: Boolean, val whole: Boolean = false) : Trashed()
    }

    /** trash 답 → 결과. 404(이미 색인에 없음 = 앞선 실행에서 이미 보냄)는 간 것으로 센다. */
    fun trashResult(status: Int, body: Any?, sent: Int): Trashed {
        if (status == 404) return Trashed.Ok(sent, 0)
        if (status != 200) return pieceFailed(status, BackUploadRules.accountRefused(status, body)).let { Trashed.Failed(it.code, it.retry, it.whole) }
        val map = MiniJson.obj(body)
        if (map?.get("ok") != true) return Trashed.Failed(UNKNOWN, false)
        val failed = MiniJson.list(map["failed"])?.size ?: 0
        val left = MiniJson.list(map["left"])?.size ?: 0
        val kept = (failed + left).coerceAtMost(sent)
        return Trashed.Ok(sent - kept, kept)
    }

    // ── 묶음 한 번 돌리기 ──

    sealed class Run {
        data class Done(val done: Int, val failed: Int, val total: Int, val first: String?, val kept: Int, val mode: String) : Run()
        data class Stopped(val reason: String, val retry: Boolean, val left: Int, val total: Int) : Run()
    }

    /** 받는 동안 숨긴 임시 파일 이름(받을 폴더 안, 점으로 시작 — 목록·갤러리에 안 보임). 묶음·번호로 정해져 다시 걸려도 같은 파일에 잇는다. */
    fun tempName(batch: String, index: Int): String = PhoneFilesRules.TEMP_PREFIX + "bd-" + batch.take(12) + "-" + index

    /**
     * 남은 파일을 차례로 받는다. root = 폰 저장 공간 뿌리(권한은 부른 곳이 확인).
     * fetch(item, start, end) = 그 범위의 바이트. trash(source, ids) = 원본 휴지통 한 번. stopped() = 시스템이 작업을 멈췄나.
     * after = 파일 하나가 끝나거나(받음·실패) 조각 하나를 받을 때마다(진행 알림·화면 알림).
     */
    fun run(
        store: BackDownStore, batch: String, root: File,
        stopped: () -> Boolean = { false },
        after: () -> Unit = {},
        scan: (File) -> Unit = {},
        trash: (String, List<String>) -> Trashed = { _, _ -> Trashed.Failed(INTERNAL, false) },
        fetch: (Item, Long, Long) -> Piece,
    ): Run {
        val job = store.job(batch) ?: return Run.Done(0, 0, 0, null, 0, "copy").also { store.drop(batch) }
        val total = job.items.size
        var left = store.left(batch)
        // 서버가 계정 전체를 거절했나(403 feature_off 등): 남은 파일을 하나씩 물어보지 않고, 옮기기 원본 휴지통도 묻지 않는다.
        var refused = false
        for (item in left) {
            if (stopped()) return Run.Stopped(INTERNAL, true, store.left(batch).size, total)
            when (val r = one(store, batch, root, item, stopped, after, scan, fetch)) {
                null -> {}
                is Piece.Failed -> when {
                    r.retry -> return Run.Stopped(r.code, true, store.left(batch).size, total)
                    r.whole -> {
                        refused = true
                        store.left(batch).forEach { store.finish(batch, it.index, r.code) }
                    }
                    else -> store.finish(batch, item.index, r.code)
                }
                Piece.SignedOut -> return Run.Stopped(SIGNED_OUT, false, store.left(batch).size, total)
                is Piece.Got -> {}
            }
            after()
            if (refused) break
        }
        left = store.left(batch)
        if (left.isNotEmpty()) return Run.Stopped(INTERNAL, true, left.size, total)
        val results = store.results(batch)
        val failed = results.count { it.error != null }
        val first = results.firstOrNull { it.error != null }?.error
        // 옮기기: 복사가 다 끝난 뒤에만 받은 것의 원본을 휴지통으로. whole이면 하나라도 못 받았을 때 모두 둔다. 한 번만(기록 trash).
        var kept = store.kept(batch)
        if (job.mode == "move" && kept == null) {
            val landed = results.filter { it.error == null }.mapNotNull { r -> job.items.getOrNull(r.index) }
            kept = if ((job.whole && failed > 0) || refused) landed.size else {
                var k = 0
                for ((source, group) in landed.groupBy { it.source }) {
                    for (chunk in group.map { it.id }.chunked(TRASH_CHUNK)) {
                        if (stopped()) return Run.Stopped(INTERNAL, true, 0, total)
                        // 앞 묶음에서 계정 전체가 거절됐으면 남은 묶음은 묻지 않고 원본을 그대로 둔다.
                        if (refused) { k += chunk.size; continue }
                        when (val t = trash(source, chunk)) {
                            is Trashed.Ok -> k += t.kept
                            Trashed.SignedOut -> return Run.Stopped(SIGNED_OUT, false, 0, total)
                            is Trashed.Failed -> when {
                                t.retry -> return Run.Stopped(t.code, true, 0, total)
                                else -> { k += chunk.size; if (t.whole) refused = true }
                            }
                        }
                    }
                }
                k
            }
            store.keep(batch, kept)
        }
        store.stop(batch, null)
        return Run.Done(total - failed, failed, total, first, kept ?: 0, job.mode)
    }

    /** 파일 하나. null = 받아서 제 이름으로 둠. Failed(retry=false)는 부른 곳이 실패로 적는다. */
    private fun one(
        store: BackDownStore, batch: String, root: File, item: Item, stopped: () -> Boolean, after: () -> Unit, scan: (File) -> Unit,
        fetch: (Item, Long, Long) -> Piece,
    ): Piece? {
        val dir = PhoneFilesRules.resolve(root, item.dir, dir = true)
        if (dir == null || !dir.isDirectory) return Piece.Failed(NO_FOLDER, false)
        val temp = File(dir, tempName(batch, item.index))
        var off = if (temp.isFile) temp.length() else 0L
        if (off > item.size) {
            temp.delete()
            off = 0L
        }
        val free = dir.usableSpace
        if (free > 0 && free < item.size - off + SPACE_MARGIN) return Piece.Failed(SPACE, false)
        try {
            if (!temp.isFile) FileOutputStream(temp).close()
        } catch (_: IOException) {
            return Piece.Failed(WRITE, false)
        }
        while (off < item.size) {
            if (stopped()) return Piece.Failed(INTERNAL, true)
            val end = minOf(off + PIECE, item.size) - 1
            when (val p = fetch(item, off, end)) {
                is Piece.Got -> {
                    val want = end - off + 1
                    // 서버 파일이 목록과 달라졌으면(크기) 받은 것을 버리고 실패로(다른 파일을 섞지 않는다).
                    if (p.total != null && p.total != item.size) { temp.delete(); return Piece.Failed(CHANGED, false) }
                    if (p.bytes.size.toLong() != want) {
                        // 처음부터 통째로 온 답(Range를 모르는 서버)도 크기가 맞으면 받는다.
                        if (!(off == 0L && p.bytes.size.toLong() == item.size)) { temp.delete(); return Piece.Failed(CHANGED, false) }
                    }
                    try {
                        FileOutputStream(temp, true).use { it.write(p.bytes) }
                    } catch (_: IOException) {
                        val space = dir.usableSpace in 1 until p.bytes.size
                        temp.delete()
                        return Piece.Failed(if (space) SPACE else WRITE, false)
                    }
                    off += p.bytes.size
                    store.progress(batch, item.index, off)
                    after()
                }
                is Piece.Failed -> {
                    if (!p.retry) temp.delete()
                    return p
                }
                Piece.SignedOut -> return p
            }
        }
        if (temp.length() != item.size) { temp.delete(); return Piece.Failed(CHANGED, false) }
        val taken = dir.list()?.filter { !it.startsWith(PhoneFilesRules.TEMP_PREFIX) }.orEmpty()
        val name = PhoneFilesRules.numbered(item.name, taken)
        val to = File(dir, name)
        if (!temp.renameTo(to)) { temp.delete(); return Piece.Failed(WRITE, false) }
        store.finish(batch, item.index, null)
        scan(to)
        return null
    }

    /** WorkManager가 저절로 다시 할지: 다시 될 실패이고 3번 안쪽(뒤에서 올리기와 같음). */
    fun autoRetry(run: Run.Stopped, attempts: Int): Boolean = run.retry && attempts < QuickPhotoRules.AUTO_RETRIES - 1

    // ── 다리 글 ──

    fun jobJson(store: BackDownStore, batch: String): String? {
        val job = store.job(batch) ?: return null
        val total = job.items.size
        val results = store.results(batch)
        val failed = results.count { it.error != null }
        val left = total - results.size
        val stop = store.stopped(batch)
        val state = if (left == 0 && (job.mode != "move" || store.kept(batch) != null)) "done" else if (stop != null) "stopped" else "run"
        val size = job.items.sumOf { it.size }
        val doneIdx = results.map { it.index }.toSet()
        val got = job.items.filter { it.index in doneIdx }.sumOf { it.size } + store.partial(batch).filterKeys { it !in doneIdx }.values.sum()
        val dirs = job.items.map { it.dir }.distinct().take(20)
        return "{\"id\":" + ShellRules.jsonString(batch) + ",\"mode\":\"${job.mode}\",\"total\":$total,\"done\":${results.size - failed}" +
            ",\"failed\":$failed,\"left\":$left,\"state\":\"$state\",\"reason\":" + ShellRules.jsonString(if (state == "stopped") stop ?: "" else "") +
            ",\"first\":" + ShellRules.jsonString(results.firstOrNull { it.error != null }?.error ?: "") +
            ",\"kept\":${store.kept(batch) ?: 0},\"got\":${got.coerceAtMost(size)},\"size\":$size" +
            ",\"dirs\":[" + dirs.joinToString(",") { ShellRules.jsonString(it) } + "]}"
    }

    fun jobMessage(store: BackDownStore, batch: String): String? = jobJson(store, batch)?.let { "up:djob:$it" }

    /** up:state에 붙이는 묶음들(새 것부터 20개). */
    fun jobsJson(store: BackDownStore?): String =
        store?.batches()?.take(BackUploadRules.JOBS_MAX)?.mapNotNull { jobJson(store, it) }.orEmpty().joinToString(",")

    // ── 까닭 코드(BackUploadRules와 같은 것은 같은 값) ──

    const val NETWORK = BackUploadRules.NETWORK
    const val SERVER = BackUploadRules.SERVER
    const val SIGNED_OUT = BackUploadRules.SIGNED_OUT
    const val FORBIDDEN = BackUploadRules.FORBIDDEN
    const val GONE = BackUploadRules.GONE
    const val UNKNOWN = BackUploadRules.UNKNOWN
    const val REFUSED = BackUploadRules.REFUSED
    const val INTERNAL = BackUploadRules.INTERNAL
    const val SPACE = "space"
    const val WRITE = "write"
    const val CHANGED = "changed"
    const val NO_FOLDER = "no_folder"
    const val PERMISSION = "permission"

    fun reasonText(code: String?): String = when (code) {
        NETWORK -> "인터넷이 끊겨 있어요"
        SERVER -> "클라우드가 잠시 답하지 않아요"
        SIGNED_OUT -> "앱 로그인을 확인하지 못했어요"
        FORBIDDEN -> "받을 권한을 확인하지 못했어요"
        GONE -> "클라우드에서 파일을 찾지 못했어요"
        SPACE -> "폰 저장 공간이 모자라요"
        WRITE -> "폰 폴더에 쓰지 못했어요"
        CHANGED -> "그사이 클라우드 파일이 바뀌었어요"
        NO_FOLDER -> "받을 폰 폴더가 없어요"
        PERMISSION -> "파일 접근 허용이 꺼져 있어요"
        INTERNAL -> "앱이 받기를 잇지 못했어요"
        else -> "클라우드가 보내 주지 않았어요"
    }

    // ── 알림 글(파일 이름 없이 개수만) ──

    fun progressTitle(total: Int, mode: String = "copy"): String = "파일 ${total.coerceAtLeast(1)}개 폰으로 " + if (mode == "move") "옮기는 중" else "복사 중"

    fun progressText(done: Int, total: Int): String {
        val t = total.coerceAtLeast(1)
        return "파일 ${done.coerceIn(0, t)}/$t · 앱을 나가거나 화면을 꺼도 끝까지 받아요"
    }

    fun doneText(run: Run.Done): String {
        val verb = if (run.mode == "move") "옮겼어요" else "받았어요"
        val head = when {
            run.failed <= 0 -> "폰으로 파일 ${run.done}개를 $verb"
            run.done <= 0 -> "폰으로 파일 ${run.total}개를 받지 못했어요 · " + reasonText(run.first)
            else -> "폰으로 파일 ${run.total}개 중 ${run.failed}개를 받지 못했어요 · " + reasonText(run.first)
        }
        return if (run.mode == "move" && run.kept > 0) "$head · 원본 ${run.kept}개는 그대로 두었어요" else head
    }

    fun stoppedText(run: Run.Stopped): String {
        val tail = if (run.reason == SIGNED_OUT) "앱을 열면 로그인을 확인하고 이어 받아요" else "앱을 열면 남은 것부터 이어 받아요"
        return "폰으로 받기가 멈췄어요(${run.left}개 남음) · " + reasonText(run.reason) + " · " + tail
    }
}

/**
 * 뒤에서 받기 묶음 기록(앱 전용·백업 제외 폴더 back-down/<묶음>/). 받는 바이트는 여기가 아니라 받을 폰 폴더의 숨긴 임시 파일에 쓴다.
 * job = 모드·대상 목록(v1), done = 끝난 번호(받음·실패 까닭), stop = 멈춘 까닭, trash = 옮기기 원본을 휴지통으로 보낸 뒤 남긴 개수.
 * at = 받는 중인 파일의 받은 바이트(진행 표시용, 실제 이어 받기 자리는 임시 파일 길이). 끝난 묶음은 up:dseen 또는 3일 뒤 지운다.
 * 안드로이드 API 없이 java.io만 써서 JVM 시험 대상이다.
 */
class BackDownStore(private val root: File, private val now: () -> Long = System::currentTimeMillis) {
    /** 목록(batches·pending)에 보일 묶음(기본 모두). 화면·이어 하기는 지금 로그인한 사람 것만(BackUpload.mine). */
    var mine: (String) -> Boolean = { true }

    data class Result(val index: Int, val error: String?)

    private val random = SecureRandom()

    private fun dir(batch: String): File {
        require(QuickPhotoRules.isBatch(batch))
        return File(root, batch)
    }

    /** 새 묶음을 만들고 목록을 쓴다(쓰기가 끝나야 job 파일이 생긴다 — 반쯤 쓴 묶음은 batches에 없다). */
    fun create(job: BackDownRules.Job): String {
        require(job.items.isNotEmpty() && job.items.size <= BackDownRules.MAX_ITEMS)
        val bytes = ByteArray(18).also(random::nextBytes)
        val id = java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
        val d = dir(id)
        if (!d.mkdirs()) throw IOException("mkdir")
        val sb = StringBuilder("v1\n").append(job.mode).append('\t').append(if (job.whole) 1 else 0).append('\t').append(now()).append('\n')
        for (x in job.items) {
            require(BackDownRules.isId(x.source, x.id) && PhoneFilesRules.dirOk(x.dir) && PhoneFilesRules.nameOk(x.name))
            sb.append(x.index).append('\t').append(x.source).append('\t').append(x.id).append('\t').append(x.size)
                .append('\t').append(x.dir).append('\t').append(x.name).append('\n')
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

    fun job(batch: String): BackDownRules.Job? {
        val l = lines(File(dir(batch), JOB))
        if (l.size < 3 || l[0] != "v1") return null
        val h = l[1].split('\t')
        if (h.size != 3 || (h[0] != "copy" && h[0] != "move")) return null
        val items = l.drop(2).mapIndexed { i, line ->
            val p = line.split('\t', limit = 6)
            if (p.size != 6 || p[0].toIntOrNull() != i) return null
            val size = p[3].toLongOrNull() ?: return null
            if (!BackDownRules.isId(p[1], p[2]) || size !in 0..BackDownRules.SAVE_MAX || !PhoneFilesRules.dirOk(p[4]) || !PhoneFilesRules.nameOk(p[5])) return null
            BackDownRules.Item(i, p[1], p[2], size, p[4], p[5])
        }
        return if (items.isEmpty()) null else BackDownRules.Job(h[0], h[1] == "1", items)
    }

    private fun createdAt(batch: String): Long? = lines(File(dir(batch), JOB)).getOrNull(1)?.split('\t')?.getOrNull(2)?.toLongOrNull()

    fun results(batch: String): List<Result> =
        lines(File(dir(batch), DONE)).mapNotNull { line ->
            val p = line.split('\t')
            val i = p.getOrNull(0)?.toIntOrNull()
            if (p.size != 2 || i == null) null else Result(i, p[1].ifEmpty { null }?.let { if (BackUploadRules.isCode(it)) it else BackDownRules.UNKNOWN })
        }.distinctBy { it.index }

    /** 아직 끝내지 않은 파일(번호 순). */
    fun left(batch: String): List<BackDownRules.Item> {
        val done = results(batch).map { it.index }.toSet()
        return job(batch)?.items?.filter { it.index !in done }.orEmpty()
    }

    /** 한 개를 끝낸다(error = null이면 받음). 이미 적은 번호는 다시 적지 않는다. */
    fun finish(batch: String, index: Int, error: String?) {
        require(error == null || BackUploadRules.isCode(error))
        if (results(batch).none { it.index == index }) {
            FileOutputStream(File(dir(batch), DONE), true).use { it.write("$index\t${error ?: ""}\n".toByteArray()) }
        }
        File(dir(batch), AT).delete()
    }

    /** 받는 중인 파일의 받은 바이트(진행 표시용 — 한 줄만, 덮어씀). */
    fun progress(batch: String, index: Int, got: Long) {
        try {
            File(dir(batch), AT).writeText("$index\t$got")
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

    /** 옮기기 원본 휴지통을 끝냈다(남긴 개수). */
    fun keep(batch: String, kept: Int) {
        File(dir(batch), TRASH).writeText(kept.coerceAtLeast(0).toString())
    }

    fun kept(batch: String): Int? = lines(File(dir(batch), TRASH)).firstOrNull()?.trim()?.toIntOrNull()

    fun exists(batch: String): Boolean = dir(batch).isDirectory

    /** 목록을 다 쓴 묶음들(새 것부터). */
    fun batches(): List<String> =
        root.listFiles().orEmpty().filter { it.isDirectory && QuickPhotoRules.isBatch(it.name) && File(it, JOB).isFile && mine(it.name) }
            .sortedByDescending { createdAt(it.name) ?: 0L }.map { it.name }

    /** 아직 끝나지 않은 묶음(받을 것이 남았거나 옮기기 원본 정리가 남음). */
    fun pending(): List<String> = batches().filter { b ->
        val job = job(b) ?: return@filter false
        left(b).isNotEmpty() || (job.mode == "move" && kept(b) == null)
    }

    fun drop(batch: String) {
        dir(batch).deleteRecursively()
    }

    /** 끝난 묶음만 지운다. 받는 중이면 false. */
    fun seen(batch: String): Boolean {
        if (!exists(batch) || batch in pending()) return false
        drop(batch)
        return true
    }

    /** 3일 지난 묶음·목록 없는 묶음·묶음이 아닌 것을 지운다(받는 중이던 임시 파일은 받을 폴더에 남을 수 있어 부른 곳이 temps로 함께 지운다). */
    fun sweep(): List<BackDownRules.Item> {
        val dropped = ArrayList<BackDownRules.Item>()
        for (d in root.listFiles().orEmpty()) {
            val at = if (d.isDirectory && QuickPhotoRules.isBatch(d.name)) createdAt(d.name) else null
            val age = if (at == null) null else now() - at
            if (age == null || age > QuickPhotoRules.STALE_MS || age < -QuickPhotoRules.STALE_MS) {
                if (at != null) left(d.name).forEach { dropped.add(it.copy(name = BackDownRules.tempName(d.name, it.index))) }
                d.deleteRecursively()
            }
        }
        return dropped
    }

    private companion object {
        const val JOB = "job"
        const val DONE = "done"
        const val STOP = "stop"
        const val TRASH = "trash"
        const val AT = "at"
    }
}
