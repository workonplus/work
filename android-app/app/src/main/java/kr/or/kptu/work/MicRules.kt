package kr.or.kptu.work

import java.net.URI

/**
 * 공부 › 영어 말하기의 답 녹음(웹 app/study/mic.js)에 마이크를 빌려 주는 규칙. 안드로이드 API를 쓰지 않아 JVM 시험 대상이다(MicRulesTest). 실제로 묻고 허락하는 것은 WebMic.
 *
 * 2026-12-09 '녹음은 앱 밖에서만'(업무 녹음)은 그대로다. 앱은 소리를 받거나 저장하지 않고, 웹 화면이 청할 때 한 번씩 허락만 한다.
 * - 허락하는 때: 직접 받는 판 + 우리 앱 주소 하나(ORIGIN, 정확히 비교) + 소리 하나만 청함 + 그 화면이 앞에 떠 있음 + 통화·말로 남기기가 마이크를 쓰지 않음.
 * - 그 밖(카메라, 다른 주소, 여러 가지를 함께 청함, 뒤에 있음, 플레이 판)은 모두 거절한다.
 * - 웹 → 앱: 'mic:hello'(곧 청함), 'mic:done'(다 씀), 'mic:state'(왜 안 됐나), 'mic:settings'(이 앱의 폰 설정 열기)
 * - 앱 → 웹: 'mic:away'(마이크를 놓아라: 뒤로 감·통화·말로 남기기), 'mic:state:on|ask|blocked|busy'
 */
object MicRules {
    /** 웹뷰 사용자 에이전트에 붙이는 표시(마이크를 빌려 주는 판). */
    const val UA = " KPTUMic/1"
    const val PREFIX = "mic:"
    const val HELLO = "mic:hello"
    const val DONE = "mic:done"
    const val STATE = "mic:state"
    const val SETTINGS = "mic:settings"
    const val AWAY = "mic:away"

    /** 마이크를 빌려 주는 하나뿐인 출처. 옛 주소·공유 페이지 주소는 넣지 않는다. */
    const val ORIGIN = "https://${ShellRules.WEB2_HOST}"

    /** android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE와 같은 값. */
    const val AUDIO = "android.webkit.resource.AUDIO_CAPTURE"

    enum class Answer { DENY, GRANT, ASK }

    /** 안드로이드는 출처를 'https://호스트/'로 준다. 앞부분 비교가 아니라 나눠서 하나하나 맞춰 본다. */
    fun isOurOrigin(origin: String?): Boolean {
        val u = try { URI(origin ?: return false) } catch (_: Exception) { return false }
        return u.scheme == "https" && u.host == ShellRules.WEB2_HOST && (u.port == -1 || u.port == 443) &&
            u.rawUserInfo == null && (u.rawPath.isNullOrEmpty() || u.rawPath == "/") && u.rawQuery == null && u.rawFragment == null
    }

    /** 맨 위 화면이 그 출처의 앱 화면(로그인 화면 아님)인가. */
    fun isOurPage(url: String?): Boolean = ShellRules.appHost(url) == ShellRules.WEB2_HOST && !ShellRules.isLoginPage(url)

    fun onlyAudio(resources: List<String>?): Boolean = resources == listOf(AUDIO)

    /** on: 마이크를 빌려 주는 판, page: 맨 위 화면 주소, front: 앱이 앞에 있음, granted: 안드로이드 마이크 권한, busy: 통화·말로 남기기가 씀, waiting: 앞 요청이 권한을 묻는 중. */
    fun decide(
        on: Boolean, origin: String?, resources: List<String>?, page: String?,
        front: Boolean, granted: Boolean, busy: Boolean, waiting: Boolean,
    ): Answer = when {
        !on || !isOurOrigin(origin) || !onlyAudio(resources) || !isOurPage(page) -> Answer.DENY
        !front || busy || waiting -> Answer.DENY
        granted -> Answer.GRANT
        else -> Answer.ASK
    }

    /** blocked: 거절했고 안드로이드가 다시 묻지 않는다 → 웹이 폰 설정으로 가는 길을 보인다. */
    fun stateMessage(granted: Boolean, blocked: Boolean, busy: Boolean): String = "$STATE:" + when {
        busy -> "busy"
        granted -> "on"
        blocked -> "blocked"
        else -> "ask"
    }
}
