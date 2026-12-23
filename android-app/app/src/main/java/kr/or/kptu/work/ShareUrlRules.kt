package kr.or.kptu.work

/**
 * 공유한 글 → 저장할 기사 주소 하나와 제목(요청 4992, 화면을 띄우지 않고 저장). 안드로이드 API 없이 시험한다.
 * 웹 app/share-intake-model.mjs(shareArticleUrl·cleanShareUrl·shareArticleTitle·cleanShareTitle)·reading-model.mjs(sharedReading)와 같은 규칙이고,
 * 시험 자료 둘(저장소 tests/fixtures/share-url-cases.tsv·share-title-cases.tsv)을 두 쪽 시험이 함께 읽는다. 한쪽만 고치면 시험이 깨진다.
 * 브라우저 주소 규칙과 다르게 다듬을 수 있는 드문 주소는 스스로 다듬지 않고 Open — 앱을 열어 웹이 저장한다(같은 글이 두 줄 되지 않게).
 */
object ShareUrlRules {
    sealed class Pick {
        data class Found(val url: String, val title: String) : Pick()
        /** 앱을 열어 웹이 처리: 주소가 없음(사진·글만) 또는 여기서 다듬지 않는 주소. */
        object Open : Pick()
    }

    const val URL_MAX = 2000
    const val TITLE_MAX = 500
    private const val TITLE_SEND_MAX = 1000

    // 자바스크립트 \s와 같은 빈칸(JVM의 \s는 ASCII만이라 적어 둔다).
    private const val WS = "\\s\\u000b\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff"
    private val LINK = Regex("https?://[^$WS<>\"'`]+", RegexOption.IGNORE_CASE)
    private const val TAIL = ".,;:!?…)]}>'\"”’」』）"
    private const val SHORT_HOSTS = "bit\\.ly|han\\.gl|me2\\.do|url\\.kr|buly\\.kr|vo\\.la|naver\\.me|kko\\.to|lrl\\.kr|tinyurl\\.com|t\\.ly|c11\\.kr|zrr\\.kr|abit\\.ly|goo\\.gl"
    private val SHORT_ALL = Regex("(?:$SHORT_HOSTS)/[A-Za-z0-9_\\-]{2,64}", RegexOption.IGNORE_CASE)
    private val TRACKING = Regex("^(utm_[a-z]+|fbclid|gclid|dclid|msclkid|igshid|mc_cid|mc_eid|ref|ref_src|cmpid|from)$", RegexOption.IGNORE_CASE)
    private val PARTS = Regex("^(https?)://([^/?#]*)([^?#]*)(\\?[^#]*)?(#.*)?$", RegexOption.IGNORE_CASE)
    private val HOST = Regex("^[a-z0-9]([a-z0-9_-]*[a-z0-9])?(\\.[a-z0-9]([a-z0-9_-]*[a-z0-9])?)+$")

    fun pick(subject: String?, text: String?): Pick {
        val sub = clean(subject, 1000).trim()
        val body = clean(text, ShellRules.SHARE_MAX_TEXT)
        // 앞머리 없는 단축 주소(bit.ly/…)만 있는 글은 웹에 맡긴다(앞 글자 규칙이 그림 글자 표를 쓴다).
        val raw = firstLink(body) ?: firstLink(sub) ?: return Pick.Open
        val url = normalize(raw) ?: return Pick.Open
        return Pick.Found(url, title(sub, body))
    }

    private fun clean(value: String?, max: Int): String =
        (value ?: "").replace("\r\n", "\n").replace('\r', '\n').filterNot { (it < ' ' && it != '\t' && it != '\n') || it == '\u007f' }.take(max)

    private fun firstLink(src: String): String? {
        for (m in LINK.findAll(src)) {
            var url = m.value
            while (url.isNotEmpty() && url.last() in TAIL) {
                if (url.endsWith(')') && url.count { it == '(' } >= url.count { it == ')' }) break
                url = url.dropLast(1)
            }
            if (url.length > URL_MAX) continue
            val host = PARTS.matchEntire(url)?.groupValues?.get(2) ?: continue
            if (host.substringAfterLast('@').substringBefore(':').contains('.')) return url
        }
        return null
    }

    /** 브라우저(new URL)와 같은 글자로 다듬고 추적 값·조각을 뗀다. 확실하지 않으면 null. */
    fun normalize(raw: String): String? {
        val m = PARTS.matchEntire(raw) ?: return null
        val (scheme, authority, path, query, hash) = m.destructured
        if (raw.any { it in "\\{}|^" } || Regex("%(?![0-9A-Fa-f]{2})").containsMatchIn(raw)) return null
        var host = authority.lowercase()
        // http는 https로 바꿔 받는다. 그 규약의 기본 포트만 떼고, 다른 포트·아이디가 든 주소는 웹이 판단한다.
        host = host.removeSuffix(if (scheme.equals("https", true)) ":443" else ":80")
        // 숫자로 끝나는 이름(IP 꼴)·한글 도메인·끝 점은 브라우저가 다르게 바꾼다.
        if (!HOST.matches(host) || host.substringAfterLast('.').first().isDigit()) return null
        if (path.split('/').any { val p = it.replace("%2e", ".", ignoreCase = true); p == "." || p == ".." }) return null
        val kept = query.removePrefix("?").split('&').filter { it.isNotEmpty() && !TRACKING.matches(it.substringBefore('=')) }.joinToString("&")
        val route = if (hash.startsWith("#/") || hash.startsWith("#!")) hash else ""
        val out = "https://" + host + escape(path.ifEmpty { "/" }) + (if (kept.isEmpty()) "" else "?" + escape(kept)) + escape(route)
        return out.takeIf { it.length <= URL_MAX }
    }

    /** ASCII 밖 글자만 UTF-8 %XX로(이미 %XX인 것은 그대로). */
    private fun escape(s: String): String {
        if (s.all { it.code < 0x80 }) return s
        val sb = StringBuilder()
        for (b in s.toByteArray(Charsets.UTF_8)) {
            val v = b.toInt() and 0xff
            if (v < 0x80) sb.append(v.toChar()) else sb.append(String.format(java.util.Locale.ROOT, "%%%02X", v))
        }
        return sb.toString()
    }

    fun site(url: String): String = url.removePrefix("https://").substringBefore('/').removePrefix("www.").take(120)

    // ── 제목 ──

    private val WRAP = Regex("^[\"“'‘「『](.+)[\"”'’」』]$")
    private const val PORTAL = "(?:네이버[$WS]*(?:뉴스|연예|엔터|스포츠)?|naver(?:[$WS]*(?:news|entertain|sports))?|다음[$WS]*(?:뉴스|연예|스포츠)?|daum(?:[$WS]*news)?|네이트[$WS]*(?:뉴스)?|nate(?:[$WS]*news)?|msn|google[$WS]*news|구글[$WS]*뉴스)"
    private val PORTAL_TAIL = Regex("[$WS]*[:|\\-–—][$WS]*$PORTAL[$WS]*$", RegexOption.IGNORE_CASE)
    private val PORTAL_HEAD = Regex("^[$WS]*[\\[(【][$WS]*$PORTAL[$WS]*[\\])】][$WS]*", RegexOption.IGNORE_CASE)

    private fun title(subject: String, text: String): String {
        val got = line(subject).ifEmpty { text.split('\n').map(::line).firstOrNull { it.isNotEmpty() } ?: "" }
        val cut = points(got, TITLE_SEND_MAX).trim()
        return points(cut.replace(PORTAL_HEAD, "").replace(PORTAL_TAIL, "").trim().ifEmpty { cut }, TITLE_MAX).trim()
    }

    private fun line(v: String): String {
        val sb = StringBuilder()
        val s = v.replace(LINK, " ").replace(SHORT_ALL, " ")
        var i = 0
        while (i < s.length) {
            val cp = s.codePointAt(i)
            i += Character.charCount(cp)
            if (isPicture(cp) || cp < 0x20 || cp == 0x7f) sb.append(' ') else sb.appendCodePoint(cp)
        }
        var t = sb.toString().replace(Regex("[$WS]+"), " ").trim()
        WRAP.matchEntire(t)?.groupValues?.get(1)?.let { inner -> if (inner.none { it in "\"“”「」『』" }) t = inner.trim() }
        return if (t.codePoints().anyMatch { Character.isLetterOrDigit(it) }) t else ""
    }

    /** 그림 글자(웹의 Extended_Pictographic 등에서 기사 제목에 실제로 오는 칸). */
    private fun isPicture(cp: Int): Boolean =
        cp in 0x1F000..0x1FAFF || cp in 0x2600..0x27BF || cp in 0x2B00..0x2BFF || cp in 0x2300..0x23FF ||
            cp == 0xFE0F || cp == 0x200D || cp == 0x20E3 || cp == 0x00A9 || cp == 0x00AE || cp == 0x203C || cp == 0x2049 || cp == 0x2122

    private fun points(s: String, max: Int): String = if (s.codePointCount(0, s.length) <= max) s else s.substring(0, s.offsetByCodePoints(0, max))
}
