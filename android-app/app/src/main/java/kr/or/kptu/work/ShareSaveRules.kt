package kr.or.kptu.work

import java.io.File
import java.security.MessageDigest

/**
 * 화면을 띄우지 않고 저장한 글에 넣기(요청 4992)의 규칙. 안드로이드 API 없이 시험한다(ShareSaveTest).
 * 보내는 요청은 저장한 글 표에 한 줄 넣기(웹 reading-data.js addItem과 같은 표·같은 칸) 하나뿐이고, 권한은 서버의 소유자 규칙(RLS)이 정한다.
 */
object ShareSaveRules {
    const val URL = WidgetRules.SUPABASE + "/rest/v1/app_reading_items"
    const val PREFER = "return=minimal"

    data class Item(val url: String, val title: String, val tried: Boolean = false)

    /** 서버 답 하나. */
    enum class Got { SAVED, EXISTS, SIGNED_OUT, OFFLINE, BUSY, REFUSED }

    /** 그다음 할 일. WAIT = 인터넷이 연결되면 한 번 더(다른 작업), AGAIN = 조금 뒤 저절로 다시, FAILED = 폰 알림. */
    enum class Next { SAVED, EXISTS, WAIT, AGAIN, FAILED }

    const val SAVED = "저장한 글에 넣었어요"
    const val EXISTS = "이미 저장한 글에 있어요"
    const val WAITING = "인터넷이 연결되면 저장한 글에 넣을게요"
    const val FAILED = "저장한 글에 넣지 못했어요"
    const val FAILED_TAP = "누르면 앱에서 다시 넣어요"
    const val BUSY_MAX = 3
    const val OFFLINE_MAX = 8

    /** 같은 주소는 같은 열쇠(작업 이름) — 두 번 눌러도 한 번만. 주소를 작업 이름·기록에 그대로 적지 않는다. */
    fun key(url: String): String =
        MessageDigest.getInstance("SHA-256").digest(url.toByteArray(Charsets.UTF_8)).take(16).joinToString("") { "%02x".format(it) }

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
class ShareSaveStore(private val dir: File) {
    private fun file(key: String): File {
        require(ShareSaveRules.isKey(key))
        return File(dir, key)
    }

    @Synchronized
    fun put(item: ShareSaveRules.Item): String {
        val key = ShareSaveRules.key(item.url)
        dir.mkdirs()
        val tmp = File(dir, "$key.tmp")
        tmp.writeText((if (item.tried) "1" else "0") + "\n" + item.url + "\n" + item.title.replace('\n', ' '))
        if (!tmp.renameTo(file(key))) throw java.io.IOException("rename")
        return key
    }

    @Synchronized
    fun get(key: String): ShareSaveRules.Item? {
        val lines = try { file(key).readText().split('\n') } catch (_: java.io.IOException) { return null }
        if (lines.size != 3 || ShareUrlRules.normalize(lines[1]) != lines[1]) return null
        return ShareSaveRules.Item(lines[1], lines[2], lines[0] == "1")
    }

    @Synchronized
    fun drop(key: String) {
        file(key).delete()
    }
}
