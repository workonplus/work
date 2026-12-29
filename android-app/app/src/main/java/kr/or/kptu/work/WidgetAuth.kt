package kr.or.kptu.work

import java.io.File
import java.io.IOException
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/** 위젯 세션의 새로고침 토큰을 두는 곳. 기기에서는 KeystoreVault(Android Keystore 암호화), 시험에서는 메모리. */
interface WidgetVault {
    fun exists(): Boolean
    fun read(): String?
    @Throws(Exception::class)
    fun write(value: String)
    fun clear()
}

/**
 * 위젯이 부를 수 있는 주소와 로그인 주소(설계 docs/design/phone-widget-auth.md 3·4·6절).
 * 위젯 코드가 만드는 요청은 여기 적은 것뿐이다(WidgetAuthTest·WidgetWeekTest·WidgetRefreshTest가 고정).
 */
object WidgetRules {
    const val SUPABASE = "https://xmlkxfjeagycwttklxjw.supabase.co"
    /** 공개용(publishable) 키. 웹 runtime-client.js와 같은 값이고 비밀이 아니다. 권한은 로그인 토큰과 서버 규칙이 정한다. */
    const val PUBLIC_KEY = "sb_publishable_X-0lXJztIQUriUidBZ1PLQ_QemTRSpA"
    /** auth-handoff 허용 Origin 중 하나. 앱은 웹2 화면(ShellRules.WEB2_HOST, 0.5.17부터 workonplus.com)의 일부로서 이 값을 밝힌다(설계 4절 A안, 서버 변경 없음). */
    const val ORIGIN = "https://" + ShellRules.WEB2_HOST
    /** WidgetLoginActivity(내보내지 않음)가 MainActivity를 열 때 쓰는 동작. 표시가 살아 있을 때만 로그인 탭을 연다. */
    const val ACTION_WIDGET_LOGIN = "kr.or.kptu.work.action.WIDGET_LOGIN"

    const val HANDOFF = "$SUPABASE/functions/v1/auth-handoff"
    const val TOKEN = "$SUPABASE/auth/v1/token?grant_type=refresh_token"
    /** 구글 창에서 돌아온 코드를 앱이 만든 확인 값과 함께 내는 곳(웹 로그인 runtime-client.js와 같은 주소). */
    const val TOKEN_CODE = "$SUPABASE/auth/v1/token?grant_type=pkce"
    const val LOGOUT = "$SUPABASE/auth/v1/logout?scope=local"
    const val CALENDAR_PREFIX = "$SUPABASE/functions/v1/google-calendar?action=events&timeMin="
    const val TASKS = "$SUPABASE/functions/v1/google-tasks?action=overview"
    /**
     * APP-위젯빠른쓰기(설계 13절): '새 글 넣기' 두 가지만(노트·할 일). app_notes는 물음표 없는 정확한 주소 하나(필터를 붙인 일괄 요청 불가),
     * 할 일은 google-tasks create 하나. 작업공간 확인은 위젯 세션 사용자 id로 읽는 한 줄(기존 소유자 RLS).
     */
    const val NOTES = "$SUPABASE/rest/v1/app_notes"
    /**
     * S68-02: 내 서버 기능 목록(app_my_features, 인자 없는 stable 함수라 GET). 화면 바탕 낱말(nojo_words)인지 알아
     * '이번 주' 위젯 보고일 이름과 앱 사진 폴더 이름을 고른다(AppFolderRules). 서버가 로그인 토큰으로 내 작업공간 것만 준다. 기록 내용 없음.
     */
    const val FEATURES = "$SUPABASE/rest/v1/rpc/app_my_features"
    const val TASK_CREATE = "$SUPABASE/functions/v1/google-tasks?action=create"
    private const val WORKSPACE_PREFIX = "$SUPABASE/rest/v1/app_workspace_members?user_id=eq."
    private const val WORKSPACE_SUFFIX = "&select=workspace_id&limit=1"

    /**
     * APP-위젯빠른쓰기 [사진] 뒤에서 올리기: 정리함 첨부 올리기(웹 basket-upload.js uploadBatch와 같은 길). 물음표 없는 정확한 주소에
     * multipart(파일 하나 + 이어 붙일 때 note_id)만 보낸다. 같은 주소의 JSON(글자 읽기)·action(지우기·사진 보기·정리)은 보내지 않는다.
     */
    const val BASKET_FILES = "$SUPABASE/functions/v1/basket-files"

    /**
     * APP-뒤에서올리기(설계 16절): 사업 보고 사진·회의자료 올리기(웹 library-upload.js luUploadFileForMeeting과 같은 길). 물음표 없는 정확한 주소에
     * multipart(파일 하나 + meeting_id + 선택 project_id·title·category·document_date)만 보낸다(BackUploadRules.allowedParts).
     * 같은 주소의 JSON(action)·다른 칸(mode·replace_document_id 등)은 보내지 않는다.
     */
    const val LIBRARY_FILES = "$SUPABASE/functions/v1/library-files"

    /**
     * APP-뒤에서받기 ①(요청 #4226, BackDown.kt): [파일] 클라우드 → 이 폰 받기. 물음표 없는 정확한 주소에 JSON 세 모양만 보낸다(BackDownRules.allowedBody):
     * media(원본 읽기, Range) 하나, media-url(원드라이브 직접 받기 주소, 요청 #4954) 하나, 또는 trash(옮기기 원본 휴지통, confirm) 하나. 웹 화면이 쓰는 같은 서버 요청이다. 그 밖의 action·multipart는 보내지 않는다.
     * APP-뒤에서올리기 ②(요청 #4226 ②, BackPut.kt): 이 폰 → 클라우드 올리기의 upload_open·upload_resume·upload_progress·upload_done 네 모양(BackPutRules.allowedBody)도.
     */
    const val CLOUD_FILES = "$SUPABASE/functions/v1/cloud-files"

    /**
     * multipart 모양 검사: 본문 글 없이 POST로, 주소마다 정해진 칸만.
     * - basket-files: 'file' 파일 칸 정확히 하나 + 선택 'note_id'(uuid) 하나.
     * - library-files: BackUploadRules.allowedParts(파일 하나 + meeting_id + 정해진 선택 칸).
     * 그 밖의 칸·다른 주소의 multipart·두 주소의 JSON 본문은 모두 거절한다.
     */
    fun allowedParts(method: String, url: String, body: String?, parts: List<WidgetPart>?): Boolean {
        // S73-132: 사진 찾는 말 넣기는 정해진 줄 모양(폰 사진 자동 말)만(PhotoWordsRules.allowedBody).
        if (url == PhotoWordsRules.URL) return parts == null && method == "POST" && PhotoWordsRules.allowedBody(body)
        // 요청 4992: 저장한 글 한 줄 넣기는 정해진 네 칸만(ShareSaveRules.allowedBody).
        if (url == ShareSaveRules.URL) return parts == null && method == "POST" && ShareSaveRules.allowedBody(body)
        // 그 줄을 읽을 거리 기사에 잇기(주소·줄 id·제목만).
        if (url == ShareSaveRules.LINK) return parts == null && method == "POST" && ShareSaveRules.allowedLink(body)
        // PHO5 ⑤: 사진 생김새 숫자 묶음·닮은 사진은 정해진 줄 모양·주소만(PhotoLooksRules.allowedBody).
        PhotoLooksRules.allowedBody(method, url, body)?.let { return parts == null && it }
        // PHOTO-사람 ③: 얼굴 줄·묶음 줄 넣기와 비교할 얼굴 읽기는 정해진 주소·줄 모양만(PhotoPeopleRules.allowedBody).
        PhotoPeopleRules.allowedBody(method, url, body)?.let { return parts == null && it }
        // APP-뒤에서올리기 ②(요청 #4226 ②): 이 폰 → 클라우드 올리기 네 모양(BackPutRules.allowedBody)도 같은 주소에.
        if (url == CLOUD_FILES) return parts == null && method == "POST" && (BackDownRules.allowedBody(body) || BackPutRules.allowedBody(body))
        if (parts == null) return url != BASKET_FILES && url != LIBRARY_FILES
        if (method != "POST" || body != null) return false
        if (url == LIBRARY_FILES) return BackUploadRules.allowedParts(parts)
        if (url != BASKET_FILES) return false
        val files = parts.filter { it.name == "file" }
        val notes = parts.filter { it.name == "note_id" }
        if (files.size != 1 || notes.size > 1 || files.size + notes.size != parts.size) return false
        val f = files[0]
        if (f.file == null || f.value != null || f.fileName.isNullOrEmpty()) return false
        return notes.all { it.file == null && isUserId(it.value) }
    }

    fun workspaceUrl(userId: String): String {
        require(isUserId(userId))
        return WORKSPACE_PREFIX + userId + WORKSPACE_SUFFIX
    }

    private fun isWorkspaceUrl(url: String): Boolean =
        url.startsWith(WORKSPACE_PREFIX) && url.endsWith(WORKSPACE_SUFFIX) &&
            isUserId(url.substring(WORKSPACE_PREFIX.length, url.length - WORKSPACE_SUFFIX.length))

    /**
     * 구글 로그인 창 주소. 앱 안 웹 로그인(auth-service.js googleStart)과 같은 모양이다: 돌아올 화면이 같고(Supabase 허용 주소를 늘리지 않음),
     * 주소에는 번호(lr)와 확인 값의 지문만 싣는다. 확인 값 자체는 싣지 않는다.
     */
    fun loginUrl(proof: LoginProof): String =
        "$SUPABASE/auth/v1/authorize?provider=google&redirect_to=" +
            URLEncoder.encode(ShellRules.HOME + "native-callback.html?native=" + BuildConfig.LOGIN_RETURN + "&lr=" + proof.id, "UTF-8") +
            "&code_challenge=" + proof.challenge + "&code_challenge_method=s256"

    /** 위젯 로그인이 연 구글 창에서 돌아온 번호인가. 웹 로그인의 번호와 섞이지 않게 앞말을 붙인다. */
    fun isLoginId(value: String?): Boolean = value != null && LOGIN_ID.matches(value)

    /** 구글 창에서 돌아온 로그인 코드 모양(native-auth-bridge.js·runtime-client.js와 같음). */
    fun isLoginCode(value: String?): Boolean = value != null && LOGIN_CODE.matches(value)

    fun isVerifier(value: String?): Boolean = value != null && VERIFIER.matches(value)

    const val LOGIN_ID_PREFIX = "widget-"
    private val LOGIN_ID = Regex("^widget-[A-Za-z0-9_-]{22}$")
    private val LOGIN_CODE = Regex("^[A-Za-z0-9-]{16,128}$")
    private val VERIFIER = Regex("^[A-Za-z0-9_-]{43}$")
    private val HANDOFF_VALUE = Regex("^[A-Za-z0-9_-]{16,32768}$")
    private val UUID = Regex("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", RegexOption.IGNORE_CASE)
    private val ISO = Regex("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$")

    fun isHandoff(value: String?): Boolean = value != null && HANDOFF_VALUE.matches(value)

    fun isUserId(value: String?): Boolean = value != null && UUID.matches(value)

    fun calendarUrl(timeMin: String, timeMax: String): String {
        require(ISO.matches(timeMin) && ISO.matches(timeMax))
        return CALENDAR_PREFIX + URLEncoder.encode(timeMin, "UTF-8") + "&timeMax=" + URLEncoder.encode(timeMax, "UTF-8")
    }

    /** 위젯이 보내도 되는 요청인지. 이 밖의 주소·방식은 보내지 않는다. */
    fun allowed(method: String, url: String): Boolean = PhotoLooksRules.allowed(method, url) || PhotoPeopleRules.allowed(method, url) || when (method) {
        "POST" -> url == HANDOFF || url == TOKEN || url == TOKEN_CODE || url == LOGOUT || url == NOTES || url == TASK_CREATE || url == BASKET_FILES || url == LIBRARY_FILES ||
            url == PhotoWordsRules.URL || url == CLOUD_FILES || url == ShareSaveRules.URL || url == ShareSaveRules.LINK
        "GET" -> url == TASKS || url == FEATURES || isCalendarUrl(url) || isWorkspaceUrl(url) || PhotoWordsRules.isMineUrl(url) || ShareSaveRules.isFindUrl(url)
        else -> false
    }

    private fun isCalendarUrl(url: String): Boolean {
        if (!url.startsWith(CALENDAR_PREFIX)) return false
        val rest = url.substring(CALENDAR_PREFIX.length).split("&timeMax=")
        if (rest.size != 2) return false
        val a = java.net.URLDecoder.decode(rest[0], "UTF-8")
        val b = java.net.URLDecoder.decode(rest[1], "UTF-8")
        return ISO.matches(a) && ISO.matches(b) && URLEncoder.encode(a, "UTF-8") == rest[0] && URLEncoder.encode(b, "UTF-8") == rest[1]
    }
}

/**
 * 위젯 로그인 줄을 눌렀을 때의 단계(설계 docs/design/phone-widget-auth.md 12절). 안드로이드 API 없이 시험한다.
 * WAITING: 웹2 화면의 'widget:ready'(로그인됨)를 기다림 → MINTING: 'widget:mint'를 보내고 봉인을 기다림 → 봉인이 오면 IDLE.
 * 웹 화면이 로그아웃(로그인 화면)·실패·시간 초과면 FALLBACK(구글 로그인 탭). FALLBACK은 곧바로 IDLE로 돌린다.
 */
object WidgetLoginFlow {
    enum class Step { IDLE, WAITING, MINTING, FALLBACK }
    enum class Event { WEB_READY, WEB_SIGNED_OUT, MINT_FAILED, TIMEOUT, HANDOFF }

    fun next(step: Step, event: Event): Step = when (step) {
        Step.WAITING -> when (event) {
            Event.WEB_READY -> Step.MINTING
            Event.HANDOFF -> Step.WAITING
            else -> Step.FALLBACK
        }
        Step.MINTING -> when (event) {
            Event.HANDOFF -> Step.IDLE
            Event.WEB_READY -> Step.MINTING
            else -> Step.FALLBACK
        }
        Step.IDLE, Step.FALLBACK -> step
    }
}

/**
 * 앱이 만든 확인 값에서 밖으로 나가도 되는 것: 번호(구글 창에서 돌아온 것을 알아봄)와 지문(SHA-256 base64url 43자).
 * 확인 값 자체는 WidgetSession 메모리에만 있고 봉인·코드를 열 때 한 번 낸다.
 */
class LoginProof(val id: String, val challenge: String)

/**
 * 위젯 전용 로그인 세션(같은 사용자의 두 번째 세션, 설계 2·3·5절).
 * - 새로고침 토큰: vault(암호화)에만. 접근 토큰: 메모리에만. 로그인 표시·확인 값: 메모리에만, 10분·한 번.
 * - 토큰 갱신은 잠금 하나로 묶고, 새 토큰을 먼저 저장한 뒤 쓴다.
 * - 토큰·응답 본문은 어디에도 출력하지 않는다.
 */
class WidgetSession(
    private val http: WidgetHttp,
    private val vault: WidgetVault,
    /** 웹 화면의 로그인과 같은 사람인지 지키는 문(요청 4992). 다른 사람이면 이 세션은 없는 것과 같다. */
    val gate: AccountGate = AccountGate(),
    private val now: () -> Long = System::currentTimeMillis,
) {
    sealed class Outcome<out T> {
        data class Ok<T>(val value: T) : Outcome<T>()
        /** 위젯 로그인이 없거나 끊김. 위젯은 "로그인" 줄로 돌아간다. */
        object SignedOut : Outcome<Nothing>()
        /** 네트워크·서버 일시 오류. 토큰은 지우지 않고 다음 갱신을 기다린다. */
        data class Failed(val reason: String) : Outcome<Nothing>()
    }

    /** 읽기 한 건의 답(상태·JSON). */
    data class Reply(val status: Int, val body: Any?)

    private val lock = Any()
    private var access: String? = null
    private var accessUntil = 0L
    private var loginSince = 0L
    private var loginId = ""
    private var loginVerifier: String? = null
    /** 앱이 꺼졌다 다시 떠서 시각만 이은 로그인(확인 값은 사라짐). */
    private var loginResumed = false

    // ── 로그인 표시(설계 3절 1·3) ──

    fun beginLogin() {
        synchronized(lock) {
            dropProof()
            loginSince = now()
        }
    }

    /**
     * 봉인을 부탁하거나 구글 창을 열기 직전에 새 확인 값을 만든다. 표시가 살아 있을 때만(아니면 null). 앞의 확인 값은 버려져 그것으로 시작한 로그인은 열리지 않는다.
     */
    fun newProof(): LoginProof? = synchronized(lock) {
        if (!fresh(loginSince)) return null
        val verifier = randomText(32)
        loginResumed = false
        loginVerifier = verifier
        loginId = WidgetRules.LOGIN_ID_PREFIX + randomText(16)
        LoginProof(loginId, fingerprint(verifier))
    }

    fun loginPending(): Boolean = synchronized(lock) { fresh(loginSince) }

    /** 표시를 세운 시각(없으면 0). 화면 상태 저장(savedInstanceState)에 시각만 넣는다(비밀 아님, 폰 저장소에 쓰지 않음). */
    fun loginStartedAt(): Long = synchronized(lock) { if (fresh(loginSince)) loginSince else 0L }

    /** 화면이 다시 만들어질 때 저장해 둔 시각을 잇는다. 10분이 지났거나 미래 시각이면 무시한다. 확인 값은 저장하지 않으므로 잇지 않는다. */
    fun resumeLogin(since: Long) {
        synchronized(lock) {
            if (loginSince <= 0L && fresh(since)) {
                loginSince = since
                loginResumed = true
            }
        }
    }

    /** 표시와 확인 값을 지우고, 표시가 살아 있었으면 확인 값을 돌려준다(한 번만). 확인 값이 없으면 null — 그 로그인은 받지 않는다. */
    fun takeLogin(): String? = synchronized(lock) {
        val verifier = if (fresh(loginSince)) loginVerifier else null
        loginSince = 0L
        dropProof()
        verifier
    }

    /** 구글 창에서 돌아온 번호가 지금 기다리는 로그인의 것인가. 앱이 다시 떠서 확인 값이 없는 때도 참이다(그 로그인을 끝내고 알리려고). */
    fun expectsLogin(id: String?): Boolean = synchronized(lock) {
        WidgetRules.isLoginId(id) && fresh(loginSince) && (loginResumed || id == loginId)
    }

    private fun dropProof() {
        loginId = ""
        loginVerifier = null
        loginResumed = false
    }

    private fun fresh(since: Long): Boolean {
        if (since <= 0L) return false
        val age = now() - since
        return age in 0..LOGIN_WINDOW_MS
    }

    /** 앱 쪽 로그인이 있고 써도 되는가(웹이 다른 사람이거나 로그아웃했으면 없는 것과 같다). */
    fun signedIn(): Boolean {
        if (!vault.exists()) return false
        return when (gate.state.web) {
            AccountGate.Web.CUT -> false
            AccountGate.Web.USER -> userId()?.let { !gate.blocks(it) } == true
            else -> true
        }
    }

    @Volatile
    private var who: String? = null

    /** 이 세션의 사람(없으면 null). 열쇠는 처음 한 번만 푼다. */
    fun userId(): String? = if (!vault.exists()) null else who ?: stored()?.first?.also { who = it }

    /** 웹 화면에 로그인한 사람과 같은 것이 분명한 앱 쪽 로그인인가(모르면 아니다 — 공유 저장은 앱 화면으로). */
    fun sameAccount(): Boolean = signedIn() && userId()?.let { gate.same(it) } == true

    private val owner = ThreadLocal<String?>()

    /** 이 사람의 일만 한다: 그사이 앱 쪽 로그인이 다른 사람이면 안에서 보내는 것은 모두 '로그인 없음'으로 끝난다(열쇠는 지우지 않음). null이면 가리지 않는다. */
    fun <T> only(user: String?, block: () -> T): T {
        val before = owner.get()
        owner.set(user)
        try {
            return block()
        } finally {
            owner.set(before)
        }
    }

    private fun barred(): Boolean {
        val mine = userId() ?: return false
        return gate.blocks(mine) || owner.get()?.equals(mine, ignoreCase = true) == false
    }

    // ── handoff 받기(설계 3절 3·4) ──

    /** quiet: 앱이 저절로 만든 로그인(요청 4992) — 웹에 로그인한 사람과 같을 때만 받는다. */
    fun consume(handoff: String, verifier: String, quiet: Boolean = false): Outcome<Unit> = synchronized(lock) {
        if (!WidgetRules.isHandoff(handoff) || !WidgetRules.isVerifier(verifier)) return Outcome.Failed("invalid_handoff")
        val web = gate.state
        val res = try {
            send(
                WidgetRequest(
                    "POST", WidgetRules.HANDOFF,
                    mapOf("Content-Type" to "application/json", "Origin" to WidgetRules.ORIGIN),
                    "{\"action\":\"consume\",\"token\":" + ShellRules.jsonString(handoff) + ",\"verifier\":" + ShellRules.jsonString(verifier) + "}",
                ),
            )
        } catch (_: IOException) {
            // 봉인은 이미 쓰였을 수 있다(서버가 되돌리지 않음). 다시 시도하지 않고 새 로그인을 받는다.
            return Outcome.Failed("network")
        }
        if (res.status != 200) return Outcome.Failed("handoff_" + res.status)
        val session = MiniJson.obj(MiniJson.obj(MiniJson.parse(res.body))?.get("session"))
        return accept(session, web, quiet)
    }

    /** 구글 창에서 돌아온 코드를 확인 값과 함께 한 번 낸다. 짝이 맞지 않으면 서버(Auth)가 거절한다. 봉인은 쓰지 않는다. */
    fun exchange(code: String, verifier: String): Outcome<Unit> = synchronized(lock) {
        if (!WidgetRules.isLoginCode(code) || !WidgetRules.isVerifier(verifier)) return Outcome.Failed("invalid_code")
        val web = gate.state
        val res = try {
            send(
                WidgetRequest(
                    "POST", WidgetRules.TOKEN_CODE,
                    mapOf("apikey" to WidgetRules.PUBLIC_KEY, "Content-Type" to "application/json"),
                    "{\"auth_code\":" + ShellRules.jsonString(code) + ",\"code_verifier\":" + ShellRules.jsonString(verifier) + "}",
                ),
            )
        } catch (_: IOException) {
            // 코드는 이미 쓰였을 수 있다. 다시 시도하지 않는다.
            return Outcome.Failed("network")
        }
        if (res.status != 200) return Outcome.Failed("code_" + res.status)
        return accept(MiniJson.obj(MiniJson.parse(res.body)), web, quiet = false)
    }

    /** 서버가 준 새 세션을 받는다(두 길 공통). web: 요청을 보내기 전의 웹 로그인. */
    private fun accept(session: Map<String, Any?>?, web: AccountGate.State, quiet: Boolean): Outcome<Unit> {
        return when (val s = session?.let { readSession(it, null) }) {
            null -> Outcome.Failed("handoff_body")
            else -> {
                // 받는 사이 웹 로그인이 바뀌었거나 웹과 다른 사람이면 쓰지 않고 그 세션을 끝낸다.
                val after = gate.state
                val other = after.web != web.web || after.user != web.user || (after.web == AccountGate.Web.USER && !gate.same(s.userId)) || (quiet && !gate.same(s.userId))
                if (other) {
                    endRemote(s.access)
                    Outcome.Failed("account")
                } else if (keep(s)) {
                    gate.signedIn(quiet)
                    Outcome.Ok(Unit)
                } else Outcome.Failed("save")
            }
        }
    }

    private data class Session(val access: String, val refresh: String, val userId: String, val expiresIn: Long)

    private fun readSession(map: Map<String, Any?>, expectUser: String?): Session? {
        val a = MiniJson.str(map["access_token"]) ?: return null
        val r = MiniJson.str(map["refresh_token"]) ?: return null
        val u = MiniJson.str(MiniJson.obj(map["user"])?.get("id")) ?: return null
        if (a.isEmpty() || r.isEmpty() || r.length > 16384 || !WidgetRules.isUserId(u)) return null
        if (expectUser != null && !expectUser.equals(u, ignoreCase = true)) return null
        val e = MiniJson.num(map["expires_in"])?.toLong()?.takeIf { it in 60..86_400 } ?: 3600L
        return Session(a, r, u, e)
    }

    /** 새 새로고침 토큰을 먼저 저장하고, 성공했을 때만 접근 토큰을 쓴다. */
    private fun keep(s: Session): Boolean {
        try {
            vault.write(VAULT_PREFIX + s.userId + "\n" + s.refresh)
        } catch (_: Exception) {
            forget()
            return false
        }
        who = s.userId
        access = s.access
        accessUntil = now() + (s.expiresIn - 60) * 1000
        return true
    }

    private fun stored(): Pair<String, String>? {
        val v = vault.read() ?: return null
        if (!v.startsWith(VAULT_PREFIX)) return null
        val rest = v.substring(VAULT_PREFIX.length)
        val nl = rest.indexOf('\n')
        if (nl <= 0) return null
        val user = rest.substring(0, nl)
        val rt = rest.substring(nl + 1)
        if (!WidgetRules.isUserId(user) || rt.isEmpty()) return null
        return user to rt
    }

    private fun forget() {
        who = null
        workspace = null
        access = null
        accessUntil = 0L
        direct = null
        vault.clear()
    }

    // ── 접근 토큰(설계 3절 5·6) ──

    fun accessToken(): Outcome<String> = synchronized(lock) { tokenLocked() }

    private fun tokenLocked(): Outcome<String> {
        if (barred()) return Outcome.SignedOut
        val a = access
        if (a != null && now() < accessUntil) return Outcome.Ok(a)
        access = null
        val (user, rt) = stored() ?: run {
            if (vault.exists()) forget()
            return Outcome.SignedOut
        }
        val res = try {
            send(
                WidgetRequest(
                    "POST", WidgetRules.TOKEN,
                    mapOf("apikey" to WidgetRules.PUBLIC_KEY, "Content-Type" to "application/json"),
                    "{\"refresh_token\":" + ShellRules.jsonString(rt) + "}",
                ),
            )
        } catch (_: IOException) {
            return Outcome.Failed("network")
        }
        if (res.status == 400 || res.status == 401 || res.status == 403) {
            // invalid_grant·refresh_token_not_found·session_not_found 등: 세션이 끝났다(웹 로그아웃 포함).
            forget()
            return Outcome.SignedOut
        }
        if (res.status != 200) return Outcome.Failed("token_" + res.status)
        val s = MiniJson.obj(MiniJson.parse(res.body))?.let { readSession(it, user) } ?: run {
            forget()
            return Outcome.SignedOut
        }
        return if (keep(s)) Outcome.Ok(s.access) else Outcome.SignedOut
    }

    // ── 위젯 읽기(설계 6절) ──

    /**
     * 허용 주소(WidgetRules.allowed)만 차례로 GET. 접근 토큰이 서버에서 먼저 끝났으면(401) 버리고 한 번만 새로 받아 다시 읽는다.
     * WIDGET-여러개 ②: 갱신 작업 한 번에 필요한 주소를 같이 읽는다(S68-13부터 '이번 주' 위젯 하나).
     */
    fun readList(urls: List<String>): Outcome<List<Reply>> = synchronized(lock) {
        readOnce(urls) ?: run {
            access = null
            accessUntil = 0L
            readOnce(urls) ?: Outcome.Failed("unauthorized")
        }
    }

    /** 한 번 읽기. 401이 하나라도 있으면 null. */
    private fun readOnce(urls: List<String>): Outcome<List<Reply>>? {
        val token = when (val t = tokenLocked()) {
            is Outcome.Ok -> t.value
            is Outcome.SignedOut -> return Outcome.SignedOut
            is Outcome.Failed -> return t
        }
        val headers = mapOf("Authorization" to "Bearer $token", "apikey" to WidgetRules.PUBLIC_KEY)
        val got = ArrayList<WidgetResponse>()
        try {
            for (url in urls) got.add(send(WidgetRequest("GET", url, headers)))
        } catch (_: IOException) {
            return Outcome.Failed("network")
        }
        if (got.any { it.status == 401 }) return null
        return Outcome.Ok(got.map { Reply(it.status, MiniJson.parse(it.body)) })
    }

    // ── 빠른 쓰기(설계 13절, APP-위젯빠른쓰기) ──

    /** 이 위젯 세션 사용자의 작업공간 id(메모리에만, 사용자와 함께). */
    private var workspace: Pair<String, String>? = null

    /** 쓰기 결과: 성공, 로그인 풀림(웹2 쓰기 창으로 넘김), 실패(이유 한 줄, 글은 창에 남김). */
    sealed class Write {
        object Saved : Write()
        object SignedOut : Write()
        data class Failed(val reason: String) : Write()
    }

    /**
     * 새 글 하나를 넣는다(할 일·노트). 읽기와 같은 잠금·같은 '401이면 한 번만 새로 받기'.
     * 보내는 요청은 QuickWriteRules.request가 만든 것과 작업공간 확인 GET뿐이고, 둘 다 WidgetRules.allowed를 거친다.
     */
    fun write(kind: WidgetAction, text: String): Write = synchronized(lock) {
        when (val c = QuickWriteRules.check(kind, text)) {
            is QuickWriteRules.Check.Bad -> return@synchronized Write.Failed(c.reason)
            QuickWriteRules.Check.Ok -> Unit
        }
        writeOnce(kind, text) ?: run {
            access = null
            accessUntil = 0L
            writeOnce(kind, text) ?: Write.Failed(QuickWriteRules.SIGNED_OUT)
        }
    }

    /** 한 번 쓰기. 401이면 null(접근 토큰을 새로 받아 한 번 더). */
    private fun writeOnce(kind: WidgetAction, text: String): Write? {
        val token = when (val t = tokenLocked()) {
            is Outcome.Ok -> t.value
            is Outcome.SignedOut -> return Write.SignedOut
            is Outcome.Failed -> return Write.Failed(QuickWriteRules.NETWORK)
        }
        val user = stored()?.first ?: return Write.SignedOut
        val headers = mapOf("Authorization" to "Bearer $token", "apikey" to WidgetRules.PUBLIC_KEY)
        try {
            val ws = when (val w = workspaceLocked(user, headers)) {
                is Ws.Id -> w.id
                Ws.Unauthorized -> return null
                Ws.Missing -> return Write.Failed(QuickWriteRules.NO_WORKSPACE)
            }
            val req = QuickWriteRules.request(kind, text, ws)
            val h = HashMap(headers)
            h["Content-Type"] = "application/json"
            req.prefer?.let { h["Prefer"] = it }
            val r = send(WidgetRequest("POST", req.url, h, req.body))
            if (r.status == 401) return null
            val body = MiniJson.parse(r.body)
            return if (QuickWriteRules.success(kind, r.status, body)) Write.Saved else Write.Failed(QuickWriteRules.reason(kind, r.status, body))
        } catch (_: IOException) {
            return Write.Failed(QuickWriteRules.NETWORK)
        }
    }

    private sealed class Ws {
        data class Id(val id: String) : Ws()
        object Unauthorized : Ws()
        object Missing : Ws()
    }

    /** 위젯 세션 사용자의 작업공간 id(기존 소유자 RLS로 한 줄 읽기, 메모리에만). 잠금 안에서 부른다. */
    private fun workspaceLocked(user: String, headers: Map<String, String>): Ws {
        workspace?.takeIf { it.first == user }?.second?.let { return Ws.Id(it) }
        val r = send(WidgetRequest("GET", WidgetRules.workspaceUrl(user), headers))
        if (r.status == 401) return Ws.Unauthorized
        if (r.status != 200) return Ws.Missing
        val id = MiniJson.str(MiniJson.obj(MiniJson.list(MiniJson.parse(r.body))?.firstOrNull())?.get("workspace_id"))
        if (!WidgetRules.isUserId(id)) return Ws.Missing
        workspace = user to id!!
        return Ws.Id(id)
    }

    // ── 저장한 글에 넣기(요청 4992, ShareSave.kt) ──

    /**
     * 공유한 글 주소 하나를 내 저장한 글에 넣는다(웹 addItem과 같은 표, 소유자 RLS 그대로). 작업공간은 이 세션 사용자의 것만.
     * 401이면 접근 토큰을 버리고 한 번만 다시. 같은 주소가 이미 있으면 서버의 고유 제약이 막아 두 줄이 되지 않는다.
     */
    fun saveReading(item: ShareSaveRules.Item): ShareSaveRules.Saved = synchronized(lock) {
        saveReadingOnce(item) ?: run {
            access = null
            accessUntil = 0L
            saveReadingOnce(item) ?: ShareSaveRules.Saved(ShareSaveRules.Got.SIGNED_OUT)
        }
    }

    private fun saveReadingOnce(item: ShareSaveRules.Item): ShareSaveRules.Saved? {
        val token = when (val t = tokenLocked()) {
            is Outcome.Ok -> t.value
            is Outcome.SignedOut -> return ShareSaveRules.Saved(ShareSaveRules.Got.SIGNED_OUT)
            is Outcome.Failed -> return ShareSaveRules.Saved(if (t.reason == "network") ShareSaveRules.Got.OFFLINE else ShareSaveRules.Got.BUSY)
        }
        val user = stored()?.first ?: return ShareSaveRules.Saved(ShareSaveRules.Got.SIGNED_OUT)
        val headers = mapOf("Authorization" to "Bearer $token", "apikey" to WidgetRules.PUBLIC_KEY)
        return try {
            val ws = when (val w = workspaceLocked(user, headers)) {
                is Ws.Id -> w.id
                Ws.Unauthorized -> return null
                Ws.Missing -> return ShareSaveRules.Saved(ShareSaveRules.Got.BUSY)
            }
            val r = send(WidgetRequest("POST", ShareSaveRules.URL, json(headers, ShareSaveRules.PREFER), ShareSaveRules.body(ws, item)))
            if (r.status == 401) return null
            when (val got = ShareSaveRules.got(r.status, r.body)) {
                ShareSaveRules.Got.SAVED -> ShareSaveRules.Saved(got, ShareSaveRules.rowId(r.body))
                // 이미 있는 글: 저장은 끝난 것이라, 줄 id를 못 찾아도 결과는 그대로다(잇기만 건너뜀).
                ShareSaveRules.Got.EXISTS -> ShareSaveRules.Saved(got, findReading(ws, item.url, headers))
                else -> ShareSaveRules.Saved(got)
            }
        } catch (_: IOException) {
            ShareSaveRules.Saved(ShareSaveRules.Got.OFFLINE)
        }
    }

    private fun findReading(ws: String, url: String, headers: Map<String, String>): String = try {
        val r = send(WidgetRequest("GET", ShareSaveRules.findUrl(ws, url), headers))
        if (r.status == 200) ShareSaveRules.rowId(r.body) else ""
    } catch (_: IOException) {
        ""
    }

    /** 넣은 줄을 읽을 거리 기사에 잇는다(서버가 원문을 읽는 동안 기다리므로 잠금 밖에서). 401이면 토큰을 버리고 한 번만 다시. */
    fun linkReading(item: ShareSaveRules.Item): ShareSaveRules.Got {
        for (attempt in 0..1) {
            val token = when (val t = accessToken()) {
                is Outcome.Ok -> t.value
                is Outcome.SignedOut -> return ShareSaveRules.Got.SIGNED_OUT
                is Outcome.Failed -> return if (t.reason == "network") ShareSaveRules.Got.OFFLINE else ShareSaveRules.Got.BUSY
            }
            val headers = mapOf("Authorization" to "Bearer $token", "apikey" to WidgetRules.PUBLIC_KEY, "Content-Type" to "application/json")
            val res = try {
                send(WidgetRequest("POST", ShareSaveRules.LINK, headers, ShareSaveRules.linkBody(item), slow = true))
            } catch (_: IOException) {
                return ShareSaveRules.Got.OFFLINE
            }
            if (res.status != 401) return ShareSaveRules.linkGot(res.status)
            synchronized(lock) {
                if (access == token) {
                    access = null
                    accessUntil = 0L
                }
            }
        }
        return ShareSaveRules.Got.SIGNED_OUT
    }

    // ── 사진 찾는 말(S73-132 PHOTO-찾는말 ④) ──

    /**
     * PHO3 ④(요청 #4092): 내가 단 찾는 말 목록(사진 속 글자 맞추기용). 못 읽으면 null(맞추기 없이 지금처럼).
     * 401이면 접근 토큰을 버리고 한 번만 다시. 작업공간은 위젯 세션 사용자의 것만(소유자 RLS가 다시 확인).
     */
    fun myPhotoWords(): List<String>? = synchronized(lock) {
        myPhotoWordsOnce() ?: run {
            access = null
            accessUntil = 0L
            myPhotoWordsOnce()
        }
    }

    private fun myPhotoWordsOnce(): List<String>? {
        val token = (tokenLocked() as? Outcome.Ok)?.value ?: return null
        val user = stored()?.first ?: return null
        val headers = mapOf("Authorization" to "Bearer $token", "apikey" to WidgetRules.PUBLIC_KEY)
        return try {
            val ws = (workspaceLocked(user, headers) as? Ws.Id)?.id ?: return null
            val r = send(WidgetRequest("GET", PhotoWordsRules.mineUrl(ws), headers))
            if (r.status != 200) null else PhotoWordsRules.mineWords(r.body)
        } catch (_: IOException) {
            null
        }
    }

    /**
     * 폰 안에서 만든 자동 찾는 말을 내 작업공간 표(app_photo_words)에 겹침 무시로 넣는다(BATCH줄씩).
     * 이미 있는 줄(사람이 지운 자동 말 = 숨긴 줄 포함)은 서버가 건드리지 않는다. 작업공간은 위젯 세션 사용자의 것만(소유자 RLS가 다시 확인).
     * 401이면 접근 토큰을 버리고 처음부터 한 번만 다시(이미 들어간 줄은 겹침 무시).
     */
    fun sendPhotoWords(rows: List<PhotoWordsRules.Row>): PhotoWordsRules.Sent = synchronized(lock) {
        if (rows.isEmpty()) return@synchronized PhotoWordsRules.Sent.Ok
        photoWordsOnce(rows) ?: run {
            access = null
            accessUntil = 0L
            photoWordsOnce(rows) ?: PhotoWordsRules.Sent.SignedOut
        }
    }

    private fun photoWordsOnce(rows: List<PhotoWordsRules.Row>): PhotoWordsRules.Sent? {
        val token = when (val t = tokenLocked()) {
            is Outcome.Ok -> t.value
            is Outcome.SignedOut -> return PhotoWordsRules.Sent.SignedOut
            is Outcome.Failed -> return PhotoWordsRules.Sent.Failed(t.reason)
        }
        val user = stored()?.first ?: return PhotoWordsRules.Sent.SignedOut
        val headers = mapOf("Authorization" to "Bearer $token", "apikey" to WidgetRules.PUBLIC_KEY)
        try {
            val ws = when (val w = workspaceLocked(user, headers)) {
                is Ws.Id -> w.id
                Ws.Unauthorized -> return null
                Ws.Missing -> return PhotoWordsRules.Sent.Failed("workspace")
            }
            val h = HashMap(headers)
            h["Content-Type"] = "application/json"
            h["Prefer"] = PhotoWordsRules.PREFER
            for (chunk in rows.chunked(PhotoWordsRules.BATCH)) {
                val r = send(WidgetRequest("POST", PhotoWordsRules.URL, h, PhotoWordsRules.body(ws, chunk)))
                if (r.status == 401) return null
                // 400 = 서버가 이 줄들을 받지 않음(낱말 검사 등). 다시 보내도 같으니 다시 시도 대신 거절로 알린다(요청 #3653).
                if (r.status == 400) return PhotoWordsRules.Sent.Rejected
                // 403 = 서버가 이 계정의 사진 찾는 말 쓰기를 받지 않음(기능 줄임): 다시 보내도 같다 → 되풀이하지 않고 멈춘다.
                if (r.status == 403) return PhotoWordsRules.Sent.Denied
                if (r.status !in 200..299) return PhotoWordsRules.Sent.Failed("http_" + r.status)
            }
            return PhotoWordsRules.Sent.Ok
        } catch (_: IOException) {
            return PhotoWordsRules.Sent.Failed("network")
        }
    }

    // ── PHO5 ⑤: 사진 생김새 숫자 묶음·닮은 사진(PhotoLooksRules, DB 20261211230000_photo_looks) ──

    /** 닮은 사진 다시 적기: 사진들(BATCH장까지)의 옛 줄을 지우고, 닮은 사진이 있는 것만 넣는다. */
    fun sendPhotoAlikes(ver: String, rows: Map<Long, List<PhotoLooksRules.Alike>>): PhotoWordsRules.Sent {
        if (rows.isEmpty()) return PhotoWordsRules.Sent.Ok
        return photoCall { ws, h ->
            for (chunk in rows.keys.toList().chunked(PhotoLooksRules.BATCH)) {
                val d = send(WidgetRequest("DELETE", PhotoLooksRules.clearUrl(ws, chunk), json(h, PhotoLooksRules.PREFER_MINIMAL)))
                photoStatus(d.status)?.let { return@photoCall it }
                val part = chunk.associateWith { rows[it].orEmpty() }.filterValues { it.isNotEmpty() }
                if (part.isEmpty()) continue
                val r = send(WidgetRequest("POST", PhotoLooksRules.ALIKES_URL, json(h, PhotoLooksRules.PREFER_MINIMAL), PhotoLooksRules.alikesBody(ws, ver, part)))
                photoStatus(r.status)?.let { return@photoCall it }
            }
            PhotoWordsRules.Sent.Ok
        }
    }

    // ── DBSIZE125 PR-B: 숫자 묶음 드라이브 조각(Edge photo-looks-drive — 서버가 작업공간·드라이브 연결을 정함, 요청에 작업공간 id 없음) ──

    /** 드라이브 조각 목록(같은 판). 결과와 답 글(받았을 때만). 드라이브 연결 없음은 Failed("http_409"). */
    fun listPhotoLookParts(ver: String): Pair<PhotoWordsRules.Sent, String?> = photoGet(PhotoLooksRules.driveListUrl(ver))

    /** 드라이브 조각 하나 받기. 없음은 Failed("http_404"), 사람이 고쳐 깨진 조각은 Failed("http_422"). */
    fun getPhotoLookPart(ver: String, b: Long): Pair<PhotoWordsRules.Sent, String?> = photoGet(PhotoLooksRules.driveGetUrl(ver, b))

    /** 드라이브 조각 하나 넣기(있으면 바꿔 쓰기). */
    fun putPhotoLookPart(ver: String, b: Long, part: PhotoLooksRules.Store): PhotoWordsRules.Sent = photoCall { _, h ->
        val r = send(WidgetRequest("POST", PhotoLooksRules.DRIVE_PUT_URL, HashMap(h).apply { put("Content-Type", "application/json") }, PhotoLooksRules.drivePutBody(ver, b, part)))
        photoStatus(r.status) ?: PhotoWordsRules.Sent.Ok
    }

    private fun photoGet(url: String): Pair<PhotoWordsRules.Sent, String?> {
        var out: String? = null
        val sent = photoCall { _, h ->
            val r = send(WidgetRequest("GET", url, h))
            when (r.status) {
                401 -> null
                200 -> { out = r.body; PhotoWordsRules.Sent.Ok }
                403 -> PhotoWordsRules.Sent.Denied
                else -> PhotoWordsRules.Sent.Failed("http_" + r.status)
            }
        }
        return sent to out
    }

    private fun json(headers: Map<String, String>, prefer: String): Map<String, String> =
        HashMap(headers).apply {
            put("Content-Type", "application/json")
            put("Prefer", prefer)
        }

    /** 답 → 멈출 까닭(null = 계속). 401은 photoCall이 토큰을 버리고 한 번 다시 하도록 PhotoUnauthorized로 알린다. */
    private fun photoStatus(status: Int): PhotoWordsRules.Sent? = when {
        status == 401 -> throw PhotoUnauthorized()
        status == 400 -> PhotoWordsRules.Sent.Rejected
        status == 403 -> PhotoWordsRules.Sent.Denied
        status !in 200..299 -> PhotoWordsRules.Sent.Failed("http_" + status)
        else -> null
    }

    private class PhotoUnauthorized : RuntimeException()

    /**
     * 위젯 세션으로 사진 생김새 요청 하기(sendPhotoWords와 같은 틀): 작업공간은 위젯 세션 사용자의 것만(소유자 RLS가 다시 확인),
     * 401이면 접근 토큰을 버리고 처음부터 한 번만 다시(넣기는 겹침 무시·지우기는 같은 결과라 다시 해도 해가 없다).
     */
    private fun photoCall(block: (String, Map<String, String>) -> PhotoWordsRules.Sent?): PhotoWordsRules.Sent = synchronized(lock) {
        photoOnce(block) ?: run {
            access = null
            accessUntil = 0L
            photoOnce(block) ?: PhotoWordsRules.Sent.SignedOut
        }
    }

    private fun photoOnce(block: (String, Map<String, String>) -> PhotoWordsRules.Sent?): PhotoWordsRules.Sent? {
        val token = when (val t = tokenLocked()) {
            is Outcome.Ok -> t.value
            is Outcome.SignedOut -> return PhotoWordsRules.Sent.SignedOut
            is Outcome.Failed -> return PhotoWordsRules.Sent.Failed(t.reason)
        }
        val user = stored()?.first ?: return PhotoWordsRules.Sent.SignedOut
        val headers = mapOf("Authorization" to "Bearer $token", "apikey" to WidgetRules.PUBLIC_KEY)
        return try {
            val ws = when (val w = workspaceLocked(user, headers)) {
                is Ws.Id -> w.id
                Ws.Unauthorized -> return null
                Ws.Missing -> return PhotoWordsRules.Sent.Failed("workspace")
            }
            block(ws, headers)
        } catch (_: PhotoUnauthorized) {
            null
        } catch (_: IOException) {
            PhotoWordsRules.Sent.Failed("network")
        }
    }

    // ── PHOTO-사람 ③: 얼굴 줄 올리기·비교할 얼굴 읽기(PhotoPeopleRules, DB 20261212040000_photo_people) ──

    /**
     * 위젯 세션으로 사람 묶기 요청 하나. 주소·본문은 ask가 내 작업공간 번호로 만들고(PhotoPeopleRules), send가 허용 모양인지 다시 본다.
     * 작업공간은 위젯 세션 사용자의 것만(소유자 RLS와 서버 허용 photo_people이 다시 확인). 401이면 접근 토큰을 버리고 한 번만 다시
     * (넣기는 겹침 무시라 다시 해도 해가 없다). 답 글은 부른 쪽 메모리에만 있고 기록하지 않는다.
     */
    fun people(ask: PhotoPeopleRules.Ask): PhotoPeopleRules.Reply = synchronized(lock) {
        peopleOnce(ask) ?: run {
            access = null
            accessUntil = 0L
            peopleOnce(ask) ?: PhotoPeopleRules.Reply(PhotoPeopleRules.SIGNED_OUT, null)
        }
    }

    private fun peopleOnce(ask: PhotoPeopleRules.Ask): PhotoPeopleRules.Reply? {
        val token = when (val t = tokenLocked()) {
            is Outcome.Ok -> t.value
            is Outcome.SignedOut -> return PhotoPeopleRules.Reply(PhotoPeopleRules.SIGNED_OUT, null)
            is Outcome.Failed -> return PhotoPeopleRules.Reply(PhotoPeopleRules.NETWORK, null)
        }
        val user = stored()?.first ?: return PhotoPeopleRules.Reply(PhotoPeopleRules.SIGNED_OUT, null)
        val headers = HashMap(mapOf("Authorization" to "Bearer $token", "apikey" to WidgetRules.PUBLIC_KEY))
        return try {
            val ws = when (val w = workspaceLocked(user, headers)) {
                is Ws.Id -> w.id
                Ws.Unauthorized -> return null
                Ws.Missing -> return PhotoPeopleRules.Reply(PhotoPeopleRules.NO_WORKSPACE, null)
            }
            val (url, body) = ask.build(ws)
            if (body != null) headers["Content-Type"] = "application/json"
            ask.prefer?.let { headers["Prefer"] = it }
            val r = send(WidgetRequest(ask.method, url, headers, body, slow = ask.slow))
            if (r.status == 401) return null
            PhotoPeopleRules.Reply(r.status, r.body).also { it.sent = url.length + (body?.length ?: 0) + r.body.length }
        } catch (_: IOException) {
            PhotoPeopleRules.Reply(PhotoPeopleRules.NETWORK, null)
        }
    }

    /**
     * 원드라이브 사진의 작은 그림 하나를 Microsoft에서 바로 받는다(요청 #5404). 주소는 photo-urls가 준 짧게 사는 것이고, 로그인 머리글은 싣지 않는다.
     * 그림은 부른 쪽 메모리에만 있다.
     */
    fun driveThumb(url: String): PhotoPeopleDriveRules.Thumb {
        if (!BackDownRules.isDirectUrl(url)) return PhotoPeopleDriveRules.Thumb.Gone
        return try {
            val r = http.direct(url, 0, PhotoPeopleDriveRules.THUMB_BYTES - 1)
            if ((r.status == 200 || r.status == 206) && r.bytes.isNotEmpty()) PhotoPeopleDriveRules.Thumb.Got(r.bytes) else PhotoPeopleDriveRules.Thumb.Gone
        } catch (e: IOException) {
            if (e.message == "too_long") PhotoPeopleDriveRules.Thumb.Gone else PhotoPeopleDriveRules.Thumb.Network
        }
    }

    // ── [사진] 뒤에서 올리기(APP-위젯빠른쓰기 남은 일 1) ──

    /** 사진 한 장 올리기 결과: 저장됨(정리함 글 번호), 로그인 풀림, 실패(이유 한 줄·다시 시도 가능 여부·이어 붙일 글이 사라졌는지). */
    sealed class Photo {
        data class Saved(val noteId: String) : Photo()
        object SignedOut : Photo()
        data class Failed(val reason: String, val retry: Boolean, val forgetNote: Boolean = false) : Photo()
    }

    /**
     * 사진 한 장을 정리함에 올린다(basket-files multipart). noteId가 있으면 그 정리함 글에 이어 붙인다(여러 장을 한 업데이트로).
     * 접근 토큰은 잠금 안에서 받고, 올리기(몇 초)는 잠금 밖에서 해 위젯 갱신을 막지 않는다. 401이면 토큰을 버리고 한 번만 다시.
     * 서버가 소유자·작업공간을 스스로 정한다(요청에 작업공간 id 없음).
     */
    fun uploadPhoto(file: File, name: String, type: String, noteId: String?): Photo {
        val parts = QuickPhotoRules.parts(file, name, type, noteId)
        for (attempt in 0..1) {
            val token = when (val t = accessToken()) {
                is Outcome.Ok -> t.value
                is Outcome.SignedOut -> return Photo.SignedOut
                is Outcome.Failed -> return Photo.Failed(QuickPhotoRules.NETWORK, true)
            }
            val headers = mapOf("Authorization" to "Bearer $token", "apikey" to WidgetRules.PUBLIC_KEY)
            // 녹음 중복 정리(S69): 다 보낸 뒤 답을 못 받으면 서버가 이미 사진을 붙였을 수 있다. 다시 보내면 드라이브·정리함에 같은 사진이 또 생기므로
            // '결과 모름'으로 멈춘다(뒤에서 올리기 uploadLibrary와 같은 규칙). once: HTTP 도구가 같은 본문을 저절로 다시 보내지 않게.
            val res = try {
                send(WidgetRequest("POST", WidgetRules.BASKET_FILES, headers, null, parts, once = true))
            } catch (_: WidgetSentException) {
                return Photo.Failed(QuickPhotoRules.UNKNOWN, false)
            } catch (_: IOException) {
                return Photo.Failed(QuickPhotoRules.NETWORK, true)
            }
            if (res.status == 401) {
                synchronized(lock) {
                    if (access == token) {
                        access = null
                        accessUntil = 0L
                    }
                }
                if (attempt == 0) continue
                return Photo.Failed(QuickPhotoRules.SIGNED_OUT, true)
            }
            return QuickPhotoRules.result(res.status, MiniJson.parse(res.body), noteId)
        }
        return Photo.Failed(QuickPhotoRules.SIGNED_OUT, true)
    }

    // ── 뒤에서 올리기(APP-뒤에서올리기, 설계 16절) ──

    /**
     * 파일 하나를 사업 보고에 올린다(library-files multipart, 웹 luUploadFileForMeeting과 같은 칸).
     * 접근 토큰은 잠금 안에서 받고, 올리기는 잠금 밖에서 해 위젯 갱신을 막지 않는다. 401이면 토큰을 버리고 한 번만 다시.
     * 작업공간·권한은 서버가 로그인 사용자로 확인한다(요청에 작업공간 id 없음).
     * 다 보낸 뒤 답을 못 받으면(WidgetSentException) 자료가 생겼을 수 있어 다시 보내지 않는다(결과 모름).
     */
    fun uploadLibrary(file: File, name: String, type: String, target: BackUploadRules.Target, fields: BackUploadRules.Fields): BackUploadRules.One {
        val parts = BackUploadRules.parts(file, name, type, target, fields)
        for (attempt in 0..1) {
            val token = when (val t = accessToken()) {
                is Outcome.Ok -> t.value
                is Outcome.SignedOut -> return BackUploadRules.One.SignedOut
                is Outcome.Failed -> return BackUploadRules.One.Failed(if (t.reason == "network") BackUploadRules.NETWORK else BackUploadRules.SERVER, true)
            }
            val headers = mapOf("Authorization" to "Bearer $token", "apikey" to WidgetRules.PUBLIC_KEY)
            val res = try {
                send(WidgetRequest("POST", WidgetRules.LIBRARY_FILES, headers, null, parts, once = true))
            } catch (_: WidgetSentException) {
                return BackUploadRules.One.Failed(BackUploadRules.UNKNOWN, false)
            } catch (_: IOException) {
                return BackUploadRules.One.Failed(BackUploadRules.NETWORK, true)
            }
            if (res.status == 401) {
                synchronized(lock) {
                    if (access == token) {
                        access = null
                        accessUntil = 0L
                    }
                }
                if (attempt == 0) continue
                return BackUploadRules.One.SignedOut
            }
            return BackUploadRules.result(res.status, MiniJson.parse(res.body))
        }
        return BackUploadRules.One.SignedOut
    }

    // ── 뒤에서 받기(APP-뒤에서받기 ①, 요청 #4226, BackDown.kt) ──

    /**
     * 클라우드 파일의 [start, end] 바이트(구글 드라이브 = cloud-files media, Range · 원드라이브 = 직접, 아래 directPiece). 앱 메모리에만 잠깐(한 조각 4MB). 401이면 토큰을 버리고 한 번만 다시.
     * 읽기라 다시 보내도 겹치지 않는다. 작업공간·색인 확인은 서버가 로그인 사용자로 한다(요청에 작업공간 id 없음).
     */
    fun cloudPiece(source: String, id: String, start: Long, end: Long): BackDownRules.Piece {
        require(start in 0..end && end - start < BackDownRules.PIECE)
        if (source == "od") return directPiece(id, start, end)
        val body = BackDownRules.mediaBody(source, id)
        for (attempt in 0..1) {
            val token = when (val t = accessToken()) {
                is Outcome.Ok -> t.value
                is Outcome.SignedOut -> return BackDownRules.Piece.SignedOut
                is Outcome.Failed -> return BackDownRules.Piece.Failed(if (t.reason == "network") BackDownRules.NETWORK else BackDownRules.SERVER, true)
            }
            val headers = mapOf("Authorization" to "Bearer $token", "apikey" to WidgetRules.PUBLIC_KEY, "Content-Type" to "application/json",
                "Range" to "bytes=$start-$end")
            val req = WidgetRequest("POST", WidgetRules.CLOUD_FILES, headers, body)
            if (!WidgetRules.allowed(req.method, req.url) || !WidgetRules.allowedParts(req.method, req.url, req.body, req.parts)) {
                return BackDownRules.Piece.Failed(BackDownRules.INTERNAL, false)
            }
            val res = try {
                http.download(req, end - start + 1)
            } catch (_: IOException) {
                return BackDownRules.Piece.Failed(BackDownRules.NETWORK, true)
            }
            if (res.status == 401) {
                synchronized(lock) {
                    if (access == token) {
                        access = null
                        accessUntil = 0L
                    }
                }
                if (attempt == 0) continue
                return BackDownRules.Piece.SignedOut
            }
            if (res.status != 200 && res.status != 206) {
                // 403은 까닭을 읽어 '계정 전체의 거절'(feature_off 등)이면 남은 파일도 묻지 않게 알린다. 까닭 글은 기록하지 않는다.
                val text = if (res.status == 403 && res.bytes.size <= 2000) res.bytes.toString(Charsets.UTF_8) else null
                return BackDownRules.pieceFailed(res.status, BackUploadRules.accountRefused(res.status, text))
            }
            return BackDownRules.Piece.Got(res.bytes, if (res.status == 206) BackDownRules.rangeTotal(res.contentRange) else null)
        }
        return BackDownRules.Piece.SignedOut
    }

    /** 지금 받는 원드라이브 파일의 직접 받기 주소 하나(메모리에만, 로그·기록에 없음). */
    @Volatile
    private var direct: BackDownRules.Direct? = null

    /**
     * 요청 #4954: 원드라이브 파일의 [start, end]를 원드라이브에서 바로(서버는 주소만). 주소가 끝났거나 거절되면 새 주소로 한 번만 다시,
     * 그래도 안 되면 까닭을 돌려준다 — 서버를 거치는 media로 돌아가지 않는다.
     */
    private fun directPiece(id: String, start: Long, end: Long): BackDownRules.Piece {
        for (attempt in 0..1) {
            val had = direct?.takeIf { it.id == id && now() < it.until }
            val at = had ?: when (val a = askDirect(id)) {
                is Ask.Ok -> a.value.also { direct = it }
                is Ask.No -> return a.piece
            }
            val res = try {
                http.direct(at.url, start, end)
            } catch (_: IOException) {
                return BackDownRules.Piece.Failed(BackDownRules.NETWORK, true)
            }
            if (res.status == 200 || res.status == 206) {
                return BackDownRules.Piece.Got(res.bytes, if (res.status == 206) BackDownRules.rangeTotal(res.contentRange) else null)
            }
            direct = null
            if (res.status == 429 || res.status >= 500) break
        }
        return BackDownRules.Piece.Failed(BackDownRules.SERVER, true)
    }

    private sealed class Ask {
        class Ok(val value: BackDownRules.Direct) : Ask()
        class No(val piece: BackDownRules.Piece) : Ask()
    }

    /** 직접 받을 주소 묻기(cloud-files media-url). 로그인·작업공간 주인·색인 확인은 서버가 한다. 401이면 토큰을 버리고 한 번만 다시. */
    private fun askDirect(id: String): Ask {
        for (attempt in 0..1) {
            val token = when (val t = accessToken()) {
                is Outcome.Ok -> t.value
                is Outcome.SignedOut -> return Ask.No(BackDownRules.Piece.SignedOut)
                is Outcome.Failed -> return Ask.No(BackDownRules.Piece.Failed(if (t.reason == "network") BackDownRules.NETWORK else BackDownRules.SERVER, true))
            }
            val headers = mapOf("Authorization" to "Bearer $token", "apikey" to WidgetRules.PUBLIC_KEY, "Content-Type" to "application/json")
            val res = try {
                send(WidgetRequest("POST", WidgetRules.CLOUD_FILES, headers, BackDownRules.directBody(id)))
            } catch (_: IOException) {
                return Ask.No(BackDownRules.Piece.Failed(BackDownRules.NETWORK, true))
            }
            if (res.status == 401) {
                synchronized(lock) {
                    if (access == token) {
                        access = null
                        accessUntil = 0L
                    }
                }
                if (attempt == 0) continue
                return Ask.No(BackDownRules.Piece.SignedOut)
            }
            if (res.status != 200) return Ask.No(BackDownRules.pieceFailed(res.status, BackUploadRules.accountRefused(res.status, res.body)))
            val body = try { MiniJson.parse(res.body) } catch (_: Exception) { null }
            val got = BackDownRules.direct(id, body, now()) ?: return Ask.No(BackDownRules.Piece.Failed(BackDownRules.REFUSED, false))
            return Ask.Ok(got)
        }
        return Ask.No(BackDownRules.Piece.SignedOut)
    }

    /** 옮기기: 다 받은 원본을 그 클라우드 휴지통으로(cloud-files trash, 화면과 같은 요청). 이미 없는 것(404)은 간 것으로 센다. */
    fun cloudTrash(source: String, ids: List<String>): BackDownRules.Trashed {
        val body = BackDownRules.trashBody(source, ids)
        for (attempt in 0..1) {
            val token = when (val t = accessToken()) {
                is Outcome.Ok -> t.value
                is Outcome.SignedOut -> return BackDownRules.Trashed.SignedOut
                is Outcome.Failed -> return BackDownRules.Trashed.Failed(if (t.reason == "network") BackDownRules.NETWORK else BackDownRules.SERVER, true)
            }
            val headers = mapOf("Authorization" to "Bearer $token", "apikey" to WidgetRules.PUBLIC_KEY, "Content-Type" to "application/json")
            val res = try {
                send(WidgetRequest("POST", WidgetRules.CLOUD_FILES, headers, body))
            } catch (_: IOException) {
                // 휴지통은 다시 보내도 겹치지 않는다(이미 간 것은 404로 센다).
                return BackDownRules.Trashed.Failed(BackDownRules.NETWORK, true)
            }
            if (res.status == 401) {
                synchronized(lock) {
                    if (access == token) {
                        access = null
                        accessUntil = 0L
                    }
                }
                if (attempt == 0) continue
                return BackDownRules.Trashed.SignedOut
            }
            return BackDownRules.trashResult(res.status, MiniJson.parse(res.body), ids.size)
        }
        return BackDownRules.Trashed.SignedOut
    }

    // ── 뒤에서 올리기 ②: 이 폰 → 클라우드(APP-뒤에서올리기 ②, 요청 #4226 ②, BackPut.kt) ──

    /**
     * cloud-files 올리기 요청 한 번(본문은 BackPutRules의 네 모양만 — send가 다시 본다). 401이면 토큰을 버리고 한 번만 다시.
     * 작업공간·받을 폴더 색인 확인은 서버가 로그인 사용자로 한다(요청에 작업공간 id 없음).
     */
    fun cloudCall(body: String): BackPutRules.Reply {
        if (!BackPutRules.allowedBody(body)) return BackPutRules.Reply.Failed(BackPutRules.INTERNAL, false)
        for (attempt in 0..1) {
            val token = when (val t = accessToken()) {
                is Outcome.Ok -> t.value
                is Outcome.SignedOut -> return BackPutRules.Reply.SignedOut
                is Outcome.Failed -> return BackPutRules.Reply.Failed(if (t.reason == "network") BackPutRules.NETWORK else BackPutRules.SERVER, true)
            }
            val headers = mapOf("Authorization" to "Bearer $token", "apikey" to WidgetRules.PUBLIC_KEY, "Content-Type" to "application/json")
            val res = try {
                send(WidgetRequest("POST", WidgetRules.CLOUD_FILES, headers, body))
            } catch (_: IOException) {
                // 같은 요청을 다시 보내도 겹치지 않는다(열기는 다시 걸리면 이미 연 줄 id로 잇고, 진행·끝은 같은 줄을 다시 맞춘다).
                return BackPutRules.Reply.Failed(BackPutRules.NETWORK, true)
            }
            if (res.status == 401) {
                synchronized(lock) {
                    if (access == token) {
                        access = null
                        accessUntil = 0L
                    }
                }
                if (attempt == 0) continue
                return BackPutRules.Reply.SignedOut
            }
            val parsed = try { MiniJson.parse(res.body) } catch (_: Exception) { null }
            return BackPutRules.reply(res.status, parsed)
        }
        return BackPutRules.Reply.SignedOut
    }

    /** 이어 올리기 주소에 조각 하나(로그인 머리글 없이). 주소가 그 클라우드 올리기 주소가 아니면 보내지 않는다. */
    fun cloudPut(source: String, url: String, file: File, start: Long, end: Long, total: Long): BackPutRules.Sent {
        if (!BackPutRules.isUploadUrl(source, url)) return BackPutRules.Sent.Failed(BackPutRules.REFUSED, false)
        val res = try {
            http.put(url, file, start, end, total)
        } catch (_: IOException) {
            return BackPutRules.Sent.Failed(BackPutRules.NETWORK, true)
        }
        return BackPutRules.sent(res.status, res.body)
    }

    // ── 위젯 로그아웃(설계 5절 폐기 1) ──

    /** 사용자가 누른 위젯 로그아웃: 폰의 열쇠를 먼저 지우고 이 세션만 서버에서 끝낸다(scope=local). 저절로 다시 만들지 않는다. */
    fun logout() {
        val last = synchronized(lock) {
            userId()?.let(gate::turnOff)
            loginSince = 0L
            dropProof()
            takeKeys()
        }
        endRemote(last)
    }

    /**
     * 웹이 로그아웃했거나 다른 사람으로 바뀌었으면 앱 쪽 로그인을 끊는다. 열쇠는 인터넷이 없어도 바로 지우고, 서버 쪽 끝내기는 그다음에 해 본다.
     * 끊었으면 true. 같은 사람이면 아무것도 하지 않는다.
     */
    fun settle(): Boolean {
        val last = synchronized(lock) {
            val mine = userId()
            if (vault.exists() && mine != null && !gate.blocks(mine)) return false
            val had = vault.exists()
            val keys = takeKeys()
            gate.settled()
            if (!had) return false
            keys
        }
        endRemote(last)
        return true
    }

    /** 폰의 열쇠를 지우고, 서버 쪽을 끝낼 때 한 번 쓸 것(아직 살아 있는 접근 토큰, 없으면 새로고침 토큰)만 돌려준다. */
    private fun takeKeys(): Pair<String?, String?> {
        val a = access?.takeIf { now() < accessUntil }
        val r = if (a == null) stored()?.second else null
        forget()
        return a to r
    }

    private fun endRemote(keys: Pair<String?, String?>) {
        val token = keys.first ?: keys.second?.let { rt ->
            try {
                val r = send(WidgetRequest("POST", WidgetRules.TOKEN, mapOf("apikey" to WidgetRules.PUBLIC_KEY, "Content-Type" to "application/json"),
                    "{\"refresh_token\":" + ShellRules.jsonString(rt) + "}"))
                if (r.status == 200) MiniJson.str(MiniJson.obj(MiniJson.parse(r.body))?.get("access_token")) else null
            } catch (_: IOException) {
                null
            }
        }
        if (!token.isNullOrEmpty()) endRemote(token)
    }

    private fun endRemote(token: String) {
        try {
            send(
                WidgetRequest(
                    "POST", WidgetRules.LOGOUT,
                    mapOf("apikey" to WidgetRules.PUBLIC_KEY, "Authorization" to "Bearer $token", "Content-Type" to "application/json"),
                    "{}",
                ),
            )
        } catch (_: IOException) {
        }
    }

    private fun send(request: WidgetRequest): WidgetResponse {
        if (!WidgetRules.allowed(request.method, request.url)) throw IOException("blocked")
        if (!WidgetRules.allowedParts(request.method, request.url, request.body, request.parts)) throw IOException("blocked")
        return http.send(request)
    }

    companion object {
        const val LOGIN_WINDOW_MS = 10 * 60 * 1000L
        private const val VAULT_PREFIX = "v1\n"
        private val random = SecureRandom()

        private fun base64url(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

        private fun randomText(size: Int): String = base64url(ByteArray(size).also(random::nextBytes))

        /** 확인 값의 지문: 서버(auth-handoff)와 Supabase Auth(s256)가 같은 셈을 한다. */
        fun fingerprint(verifier: String): String =
            base64url(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII)))
    }
}
