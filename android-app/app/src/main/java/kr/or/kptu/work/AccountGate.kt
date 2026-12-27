package kr.or.kptu.work

import java.io.File
import java.io.IOException

/**
 * 웹 화면(WORK ON+ 화면)에 지금 로그인한 사람과 앱 쪽 로그인(위젯 세션)이 같은 사람인지 지키는 문(요청 4992).
 * 웹이 화면을 열 때와 로그인이 바뀔 때마다 'widget:user:<사용자 id>'·'widget:user:none'을 알린다(app/runtime-client.js).
 * - 웹이 다른 사람이면 앱 쪽 로그인은 그 순간부터 쓰지 않는다(위젯·뒤에서 올리기·받기·공유 저장·찾는 말 모두 WidgetSession 한 곳에서 막힘).
 * - 웹에서 로그아웃하면 앱 쪽 로그인도 끊는다(CUT → 열쇠를 지우면 OUT). 인터넷이 없어도 폰의 열쇠는 바로 지운다.
 * - 웹이 처음부터 로그아웃이면(OUT) 위젯에서만 로그인한 사람을 건드리지 않는다.
 * 사용자 id만 둔다(토큰·이름·메일 없음, 백업에서 빠지는 앱 전용 폴더). 안드로이드 API 없이 시험한다(AccountGateTest).
 */
class AccountGate(private val file: File? = null) {
    enum class Web { UNKNOWN, OUT, CUT, USER }

    /** user: 웹에 로그인한 사람(USER일 때만). off: 위젯 로그아웃을 직접 누른 사람(저절로 다시 만들지 않음). quiet: 지금 앱 쪽 로그인을 앱이 저절로 만들었나. */
    data class State(val web: Web = Web.UNKNOWN, val user: String = "", val off: String = "", val quiet: Boolean = false)

    @Volatile
    private var now: State = load()

    val state: State get() = now

    private fun load(): State {
        val l = try {
            if (file?.isFile == true) file.readLines() else return State()
        } catch (_: IOException) {
            return State()
        }
        val web = Web.entries.firstOrNull { it.name == l.getOrNull(1) }
        if (l.size != 5 || l[0] != "v1" || web == null || (web == Web.USER) != WidgetRules.isUserId(l[2])) return State()
        return State(web, l[2], l[3], l[4] == "1")
    }

    /** 메모리를 먼저 바꾼다 — 파일을 못 써도 지금 켜진 앱에서는 바로 막힌다. */
    private fun set(next: State) {
        if (next == now) return
        now = next
        val f = file ?: return
        try {
            f.parentFile?.mkdirs()
            val tmp = File(f.parentFile, f.name + ".tmp")
            tmp.writeText("v1\n${next.web.name}\n${next.user}\n${next.off}\n${if (next.quiet) "1" else "0"}\n")
            if (!tmp.renameTo(f)) f.delete()
        } catch (_: IOException) {
            f.delete() // 옛 사람을 가리키는 기록을 남기지 않는다(모름 = 공유 저장은 앱 화면으로).
        }
    }

    /** 웹이 알린 로그인. 모양이 다른 값은 무시한다. */
    @Synchronized
    fun web(value: String) {
        val s = now
        when {
            value == NONE -> if (s.web == Web.USER || s.web == Web.UNKNOWN) set(s.copy(web = Web.CUT, user = ""))
            WidgetRules.isUserId(value) -> set(s.copy(web = Web.USER, user = value.lowercase()))
        }
    }

    /** 이 사람의 앱 쪽 로그인을 쓰면 안 되는가. */
    fun blocks(user: String): Boolean = now.let { it.web == Web.CUT || (it.web == Web.USER && !it.user.equals(user, ignoreCase = true)) }

    /** 웹에 로그인한 사람이 이 사람임이 분명한가(모르면 아니다). */
    fun same(user: String): Boolean = now.let { it.web == Web.USER && it.user.equals(user, ignoreCase = true) }

    /** 끊기를 마쳤다. */
    @Synchronized
    fun settled() {
        if (now.web == Web.CUT) set(now.copy(web = Web.OUT))
    }

    /** 앱 쪽 로그인을 새로 받았다. 저절로 만든 것이 아니면 '직접 로그아웃' 표시를 지운다. */
    @Synchronized
    fun signedIn(quiet: Boolean) {
        val s = now
        set(s.copy(web = if (s.web == Web.CUT) Web.OUT else s.web, off = if (quiet) s.off else "", quiet = quiet))
    }

    /** 사용자가 [위젯 로그아웃]을 직접 눌렀다. */
    @Synchronized
    fun turnOff(user: String) = set(now.copy(off = user.lowercase(), quiet = false))

    /** 앱 쪽 로그인을 저절로 만들어도 되는 사람(웹에 로그인했고, 직접 로그아웃하지 않음). 없으면 null. */
    fun quietUser(): String? = now.let { s -> s.user.takeIf { s.web == Web.USER && it != s.off } }

    companion object {
        const val MESSAGE = "widget:user:"
        const val NONE = "none"
    }
}

/** 뒤에서 하는 일(묶음 폴더)마다 맡긴 사람을 적어 둔다. 다른 사람으로 바뀌면 보내지도 보이지도 않는다(요청 4992). */
class BatchOwners(private val root: File) {
    private fun file(batch: String): File {
        require(QuickPhotoRules.isBatch(batch))
        return File(File(root, batch), "owner")
    }

    fun of(batch: String): String? = try {
        file(batch).takeIf { it.isFile }?.readText()?.trim()?.takeIf { WidgetRules.isUserId(it) }
    } catch (_: IOException) {
        null
    }

    /** 처음 맡길 때 한 번만 적는다(옛 판이 남긴 묶음은 처음 이어 할 때의 사람). */
    fun claim(batch: String, user: String?) {
        if (user != null && WidgetRules.isUserId(user) && of(batch) == null) file(batch).writeText(user)
    }

    fun mine(batch: String, user: String?): Boolean = of(batch).let { it == null || it.equals(user, ignoreCase = true) }
}
