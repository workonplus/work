package kr.or.kptu.work

/**
 * BRAND-복둥닷컴: 새 주소(bokdoong.com)와 바로 앞 주소(workonplus.com) 가운데 지금 열 쪽. 안드로이드 API 없이 시험한다(HomeSwitchTest).
 * 새 판을 주소 옮기기보다 먼저 깔면 새 주소에는 앱 대신 '주소가 바뀌었어요' 안내 한 장(또는 없는 화면)만 있다. 그때는 앞 주소를 열어 쓰던 대로 쓰게 하고,
 * 앞 주소가 새 주소로 넘기기 시작하면 곧바로 새 주소로 돌아온다. 앱이 켜져 있는 동안만 기억한다 — 다음에 켜면 늘 새 주소부터 연다.
 * 두 주소 밖으로는 절대 보내지 않는다(ShellRules.onHost가 정확한 호스트·앱 경로만 짓는다).
 */
class HomeSwitch {
    /** 앞 주소를 쓰는 중. */
    @Volatile
    var last = false
        private set

    private var turns = 0
    private var since = 0L

    private val host: String get() = if (last) ShellRules.LAST_WEB2_HOST else ShellRules.WEB2_HOST

    /** 지금 여는 웹2 주소의 Origin. */
    val origin: String get() = "https://$host"

    /** 앱이 스스로 여는 주소: 웹2 주소(옛 주소 포함)면 지금 쓰는 쪽 호스트의 같은 자리로(맨 앞 /는 앱 첫 화면 — 새 주소의 /는 블로그다), 그 밖은 그대로. */
    fun open(url: String): String = when {
        ShellRules.appHost(url) == ShellRules.WEB2_HOST || ShellRules.movedToHome(url) != null -> ShellRules.onHost(url, host) ?: url
        else -> url
    }

    /** 화면이 스스로 가려는 주소: 바꿔 열 주소, 그대로 두면 null. */
    fun follow(url: String): String? {
        // 앞 주소가 새 주소로 넘긴다 = 옮기기가 끝났다.
        if (last && ShellRules.appHost(url) == ShellRules.WEB2_HOST) last = false
        return open(url).takeIf { it != url }
    }

    /**
     * 열린 화면(page)이 이전 안내 한 장이고 그 단추가 다른 쪽 웹2 앱 주소(go)를 가리킨다 → 그쪽을 연다. 안내가 아니면 null.
     * 두 주소가 서로를 가리켜도 끝없이 오가지 않게 1분에 두 번까지만.
     */
    fun notice(page: String?, go: String?, now: Long): String? {
        val from = ShellRules.appHost(page) ?: return null
        val to = ShellRules.appHost(go) ?: return null
        val pair = setOf(ShellRules.WEB2_HOST, ShellRules.LAST_WEB2_HOST)
        if (from == to || from !in pair || to !in pair || !turn(now)) return null
        last = to == ShellRules.LAST_WEB2_HOST
        return ShellRules.onHost(go, to)
    }

    /** 새 주소에 앱 화면이 없다(404·410) → 앞 주소의 같은 자리. 로그인 값이 든 주소는 다시 보내지 않고 첫 화면으로. */
    fun missing(page: String?, status: Int, now: Long): String? {
        if (last || (status != 404 && status != 410) || ShellRules.appHost(page) != ShellRules.WEB2_HOST || !turn(now)) return null
        last = true
        return ShellRules.onHost(if (ShellRules.queryValue(page, "handoff") == null) page else ShellRules.HOME, ShellRules.LAST_WEB2_HOST)
    }

    private fun turn(now: Long): Boolean {
        if (now - since !in 0 until MINUTE_MS) {
            since = now
            turns = 0
        }
        return ++turns <= 2
    }

    companion object {
        private const val MINUTE_MS = 60_000L

        /** 이전 안내 한 장(cloudflare/bokdoong-router.mjs movedNoticeHtml)의 단추 주소. 안내가 아니면 빈 글. */
        const val NOTICE_SCRIPT =
            "(function(){try{var a=document.querySelector('body>main>.card>a.go');return a?String(a.href):'';}catch(e){return '';}})();"
    }
}
