package kr.or.kptu.work

import java.io.File
import java.security.MessageDigest

/**
 * 화면을 띄우지 않고 저장한 글에 넣기(요청 4992)의 규칙. 안드로이드 API 없이 시험한다(ShareSaveTest).
 * 보내는 요청은 셋뿐이고 권한은 서버가 정한다(소유자 RLS·기능 목록):
 * ① 저장한 글 표에 한 줄 넣기(웹 reading-data.js addItem과 같은 표·같은 칸, 돌려받는 것은 줄 id) ② 이미 있으면 그 줄 id 찾기
 * ③ 그 줄을 읽을 거리 기사에 잇기(웹 linkShared와 같은 서버 길 — 요약·시사점·번역이 열린다. 하루 한도·원문 읽기는 서버, AI는 부르지 않음).
 */
object ShareSaveRules {
    private const val TABLE = WidgetRules.SUPABASE + "/rest/v1/app_reading_items"
    const val URL = "$TABLE?select=id"
    const val PREFER = "return=representation"
    const val LINK = WidgetRules.SUPABASE + "/functions/v1/news-feed?action=save_url"

    /**
     * row: 넣은 줄 id('' = 아직 넣기 전). 있으면 남은 일은 잇기뿐이다. owner: 공유할 때 로그인한 사람 — 이 사람의 로그인으로만 보낸다.
     * failed: 끝내 못 넣음 — 지우지 않고 두었다가 그 사람이 앱을 열면 화면이 알리고 다시 넣는다.
     */
    data class Item(val url: String, val title: String, val tried: Boolean = false, val row: String = "", val owner: String = "", val failed: Boolean = false)

    /** 넣기 답: 결과 + 그 줄 id(모르면 ''). */
    data class Saved(val got: Got, val row: String = "")

    fun findUrl(workspace: String, url: String): String {
        require(WidgetRules.isUserId(workspace) && ShareUrlRules.normalize(url) == url)
        return "$TABLE?workspace_id=eq.$workspace&url=eq." + java.net.URLEncoder.encode(url, "UTF-8") + "&select=id&limit=1"
    }

    fun isFindUrl(value: String): Boolean {
        val m = FIND.matchEntire(value) ?: return false
        val url = try { java.net.URLDecoder.decode(m.groupValues[2], "UTF-8") } catch (_: IllegalArgumentException) { return false }
        return WidgetRules.isUserId(m.groupValues[1]) && ShareUrlRules.normalize(url) == url && findUrl(m.groupValues[1], url) == value
    }

    private val FIND = Regex("^" + Regex.escape(TABLE) + "\\?workspace_id=eq\\.([0-9A-Fa-f-]{36})&url=eq\\.([^&]+)&select=id&limit=1$")

    /** 답 한 줄의 id. */
    fun rowId(body: String): String =
        MiniJson.str(MiniJson.obj(MiniJson.list(MiniJson.parse(body))?.firstOrNull())?.get("id"))?.takeIf { WidgetRules.isUserId(it) } ?: ""

    fun linkBody(item: Item): String =
        "{\"url\":${ShellRules.jsonString(item.url)},\"reading\":${ShellRules.jsonString(item.row)}" +
            (if (item.title.isEmpty()) "" else ",\"title\":${ShellRules.jsonString(item.title)}") + "}"

    fun allowedLink(body: String?): Boolean {
        val m = MiniJson.obj(MiniJson.parse(body)) ?: return false
        if (m.keys != setOf("url", "reading") && m.keys != setOf("url", "reading", "title")) return false
        val url = MiniJson.str(m["url"]) ?: return false
        return ShareUrlRules.normalize(url) == url && WidgetRules.isUserId(MiniJson.str(m["reading"])) && (!m.containsKey("title") || m["title"] is String)
    }

    /** 잇기는 덤이다: 일시 오류만 몇 번 다시 하고, 거절(기능 없음·하루 한도 등)이면 알리지 않고 그만둔다. */
    fun linkAgain(got: Got, attempt: Int): Boolean = (got == Got.OFFLINE || got == Got.BUSY) && attempt < BUSY_MAX
    fun linkGot(status: Int): Got = when {
        status == 200 -> Got.SAVED
        status == 429 -> Got.REFUSED // 하루 한도
        else -> got(status, "")
    }

    /** 서버 답 하나. */
    enum class Got { SAVED, EXISTS, SIGNED_OUT, OFFLINE, BUSY, REFUSED }

    /** 그다음 할 일. WAIT = 인터넷이 연결되면 한 번 더(다른 작업), AGAIN = 조금 뒤 저절로 다시, FAILED = 폰 알림. */
    enum class Next { SAVED, EXISTS, WAIT, AGAIN, FAILED }

    const val SAVED = "저장한 글에 넣었어요"
    const val EXISTS = "이미 저장한 글에 있어요"
    const val WAITING = "인터넷이 연결되면 저장한 글에 넣을게요"
    const val FAILED = "저장한 글에 넣지 못했어요"
    const val FAILED_TAP = "앱을 열면 다시 넣을 수 있어요"
    const val OTHER = "로그인 계정이 바뀌어 저장한 글에 넣지 않았어요"
    const val OTHER_TAP = "공유할 때의 계정으로 앱을 열면 다시 넣을 수 있어요"
    /** 못 넣은 글을 두는 날(그 뒤 지움). */
    const val KEEP_MS = 30L * 24 * 60 * 60 * 1000
    const val FAILED_MAX = 50
    const val BUSY_MAX = 3
    const val OFFLINE_MAX = 8

    /** 같은 사람의 같은 주소는 같은 열쇠(작업 이름) — 두 번 눌러도 한 번만. 주소를 작업 이름·기록에 그대로 적지 않는다. */
    fun key(item: Item): String =
        MessageDigest.getInstance("SHA-256").digest((item.owner.lowercase() + "\n" + item.url).toByteArray(Charsets.UTF_8)).take(16).joinToString("") { "%02x".format(it) }

    /** 웹에 알리는 못 넣은 글 목록(주소·제목·열쇠만, 이 화면에 로그인한 사람 것만). */
    fun failedMessage(list: List<Item>): String = "share:failed:[" + list.take(FAILED_MAX).joinToString(",") {
        "{\"key\":${ShellRules.jsonString(key(it))},\"url\":${ShellRules.jsonString(it.url)},\"title\":${ShellRules.jsonString(it.title)}}"
    } + "]"

    fun isKey(value: String?): Boolean = value != null && Regex("^[0-9a-f]{32}$").matches(value)

    fun body(workspace: String, item: Item): String =
        "{\"workspace_id\":${ShellRules.jsonString(workspace)},\"url\":${ShellRules.jsonString(item.url)}," +
            "\"title\":${if (item.title.isEmpty()) "null" else ShellRules.jsonString(item.title)},\"site\":${ShellRules.jsonString(ShareUrlRules.site(item.url))}}"

    /** 이 주소로 나가는 본문은 위 네 칸, https 주소 하나만. */
    fun allowedBody(body: String?): Boolean {
        val m = MiniJson.obj(MiniJson.parse(body)) ?: return false
        if (m.keys != setOf("workspace_id", "url", "title", "site")) return false
        val url = MiniJson.str(m["url"]) ?: return false
        return WidgetRules.isUserId(MiniJson.str(m["workspace_id"])) && ShareUrlRules.normalize(url) == url &&
            (m["title"] == null || m["title"] is String) && m["site"] is String
    }

    fun got(status: Int, body: String): Got = when {
        status == 201 || status == 200 || status == 204 -> Got.SAVED
        // 고유 제약(작업공간·주소) — 이미 있는 글.
        status == 409 && MiniJson.str(MiniJson.obj(MiniJson.parse(body))?.get("code")) == "23505" -> Got.EXISTS
        status == 408 || status == 429 || status >= 500 -> Got.BUSY
        else -> Got.REFUSED
    }

    /**
     * attempt: 이 작업이 저절로 다시 돈 횟수(0부터). waited: 인터넷 연결을 기다리는 작업인가.
     * tried: 앞서 보내다 답을 못 받은 적이 있나 — 그때의 '이미 있음'은 우리가 방금 넣은 것이다.
     */
    fun next(got: Got, attempt: Int, waited: Boolean, tried: Boolean): Next = when (got) {
        Got.SAVED -> Next.SAVED
        Got.EXISTS -> if (tried) Next.SAVED else Next.EXISTS
        Got.OFFLINE -> if (!waited) Next.WAIT else if (attempt < OFFLINE_MAX) Next.AGAIN else Next.FAILED
        Got.BUSY -> if (attempt < BUSY_MAX) Next.AGAIN else Next.FAILED
        Got.SIGNED_OUT, Got.REFUSED -> Next.FAILED
    }
}

/**
 * 넣기를 기다리는 주소·제목(백업에서 빠지는 앱 전용 폴더, 다른 앱이 못 읽음). 끝나면 바로 지운다.
 * 인터넷이 없거나 폰이 앱을 끝내도 이어서 넣으려고 둔다. 토큰은 없다.
 */
class ShareSaveStore(private val dir: File, private val now: () -> Long = System::currentTimeMillis) {
    private fun file(key: String): File {
        require(ShareSaveRules.isKey(key))
        return File(dir, key)
    }

    @Synchronized
    fun put(item: ShareSaveRules.Item): String {
        val key = ShareSaveRules.key(item)
        dir.mkdirs()
        val tmp = File(dir, "$key.tmp")
        tmp.writeText(listOf(if (item.tried) "1" else "0", item.url, item.title.replace('\n', ' '), item.row, item.owner, if (item.failed) "1" else "0").joinToString("\n"))
        if (!tmp.renameTo(file(key))) throw java.io.IOException("rename")
        return key
    }

    @Synchronized
    fun get(key: String): ShareSaveRules.Item? {
        val lines = try { file(key).readText().split('\n') } catch (_: java.io.IOException) { return null }
        if (lines.size != 6 || ShareUrlRules.normalize(lines[1]) != lines[1] || !WidgetRules.isUserId(lines[4])) return null
        return ShareSaveRules.Item(lines[1], lines[2], lines[0] == "1", lines[3], lines[4], lines[5] == "1")
    }

    @Synchronized
    fun drop(key: String) {
        file(key).delete()
    }

    /** 이 사람이 못 넣은 글(오래된 것부터). 30일 지난 것은 누구 것이든 지운다. */
    @Synchronized
    fun failed(owner: String): List<ShareSaveRules.Item> {
        val files = dir.listFiles().orEmpty().filter { ShareSaveRules.isKey(it.name) }
        files.filter { now() - it.lastModified() > ShareSaveRules.KEEP_MS }.forEach { it.delete() }
        return files.filter { it.isFile }.sortedBy { it.lastModified() }.mapNotNull { get(it.name) }.filter { it.failed && it.owner.equals(owner, ignoreCase = true) }
    }
}
