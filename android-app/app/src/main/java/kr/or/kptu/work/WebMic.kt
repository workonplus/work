package kr.or.kptu.work

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.webkit.PermissionRequest
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.webkit.JavaScriptReplyProxy

/**
 * 공부 › 영어 말하기: 웹 화면이 마이크를 청하면 MicRules에 맞을 때만 빌려 준다. 웹에 마이크를 넘기는 곳은 이 파일 하나다.
 * - 이 앱은 소리를 받지 않는다. 녹음은 웹 화면(app/study/mic.js)이 문제 하나의 답(1분 안쪽)씩 하고 저장하지 않는다.
 * - 안드로이드 권한은 웹이 청했을 때(사용자가 시작을 누름) 없으면 묻는다. 묻는 창이 떠 있는 동안은 앱이 멈춘 상태라, 허락하면 앱이 앞에 돌아온 뒤 다시 따져 보고 넘긴다.
 * - 앱이 뒤로 가거나, 전화를 받거나, 말로 남기기가 시작되면 웹에 'mic:away'를 보내 바로 놓게 한다(뒤로 간 앱의 마이크는 안드로이드도 막는다).
 * - 쓰는 동안만 화면이 저절로 꺼지지 않게 한다(준비·답변 시간에는 화면을 누르지 않는다).
 * 모두 메인 스레드에서 부른다.
 */
class WebMic(
    private val activity: ComponentActivity,
    private val screen: () -> WebView?,
    private val front: () -> Boolean,
    /** 말로 남기기(VoiceLive)가 듣거나 묻는 중. */
    private val voiceBusy: () -> Boolean,
) {
    private var reply: JavaScriptReplyProxy? = null
    /** 안드로이드 권한 답을 기다리는 웹 요청. */
    private var waiting: PermissionRequest? = null
    /** 안드로이드 권한 창이 떠 있다. 기다리던 요청이 취소돼도 창이 닫힐 때까지 그대로다. */
    private var asking = false
    private var blocked = false
    /** 웹이 마이크를 쥐고 있다(허락한 뒤 'mic:done'까지). */
    private var using = false
    private var unwatch: (() -> Unit)? = null

    private val micAsk = activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        asking = false
        blocked = !granted && !activity.shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)
        if (!granted) drop() else if (front()) settle()
    }

    private fun granted(): Boolean = activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    private fun audio(): AudioManager = activity.getSystemService(AudioManager::class.java)

    private fun busy(): Boolean = voiceBusy() || audio().mode.let { it == AudioManager.MODE_IN_CALL || it == AudioManager.MODE_RINGTONE }

    private fun decide(request: PermissionRequest, waits: Boolean): MicRules.Answer = MicRules.decide(
        on = BuildConfig.WEB_MIC, origin = request.origin?.toString(), resources = request.resources?.toList(), page = screen()?.url,
        front = front(), granted = granted(), busy = busy(), waiting = waits,
    )

    fun onRequest(request: PermissionRequest) {
        when (decide(request, asking || waiting != null)) {
            MicRules.Answer.DENY -> deny(request)
            MicRules.Answer.GRANT -> grant(request)
            MicRules.Answer.ASK -> {
                waiting = request
                asking = true
                try {
                    micAsk.launch(Manifest.permission.RECORD_AUDIO)
                } catch (_: Exception) {
                    asking = false
                    drop()
                }
            }
        }
    }

    /** 웹이 기다리던 요청을 거둠(화면이 바뀜 등). 거둔 요청에는 답하지 않는다. */
    fun onCanceled(request: PermissionRequest) { if (waiting == request) waiting = null }

    /** 권한 창에서 허락하고 앱이 앞에 돌아온 뒤: 처음부터 다시 따져 본다(그사이 화면·통화가 바뀌었을 수 있다). */
    fun onResume() = settle()

    /** 앱이 앞에서 물러남(onPause). 권한 창이 떠도 불리지만 그때는 아직 쥐고 있지 않다. */
    fun onAway() {
        if (!using) return
        release()
        say(MicRules.AWAY)
    }

    /** 앱이 화면에서 사라짐(onStop): 묻던 것도 거절로 끝낸다. */
    fun onStop() = drop()

    /** 웹2 화면을 새로 열기 시작함(또는 앱을 닫음). */
    fun onPageGone() {
        reply = null
        drop()
        release()
    }

    /** 마이크를 빌려 주는 출처(MicRules.ORIGIN)의 맨 위 화면이 보낸 글만 온다. */
    fun onMessage(data: String, from: JavaScriptReplyProxy) {
        if (!BuildConfig.WEB_MIC) return
        when (data) {
            MicRules.HELLO -> reply = from
            MicRules.DONE -> release()
            MicRules.STATE -> {
                reply = from
                say(MicRules.stateMessage(granted(), blocked, busy()))
            }
            MicRules.SETTINGS -> try {
                activity.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", activity.packageName, null)))
            } catch (_: Exception) {
            }
        }
    }

    private fun settle() {
        if (asking) return
        val request = waiting ?: return
        waiting = null
        if (decide(request, false) == MicRules.Answer.GRANT) grant(request) else deny(request)
    }

    private fun drop() {
        val request = waiting ?: return
        waiting = null
        deny(request)
    }

    private fun deny(request: PermissionRequest) { try { request.deny() } catch (_: Exception) { } }

    private fun grant(request: PermissionRequest) {
        try {
            // 청한 것을 그대로 돌려주지 않고 소리 하나만 적어 준다.
            request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
        } catch (_: Exception) {
            return
        }
        blocked = false
        release()
        using = true
        screen()?.keepScreenOn = true
        watchCalls()
    }

    private fun release() {
        if (!using) return
        using = false
        unwatch?.invoke()
        unwatch = null
        screen()?.keepScreenOn = false
    }

    /** 앱이 앞에 있는 채로 전화를 받으면(안드로이드 12+) 놓게 한다. 그 아래 판은 통화 화면이 앱을 덮을 때(onPause) 놓는다. */
    private fun watchCalls() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        val sound = audio()
        val listener = AudioManager.OnModeChangedListener { mode -> if (mode == AudioManager.MODE_IN_CALL) onAway() }
        try {
            sound.addOnModeChangedListener(activity.mainExecutor, listener)
            unwatch = { sound.removeOnModeChangedListener(listener) }
        } catch (_: Exception) {
        }
    }

    private fun say(message: String) {
        if (!MicRules.isOurPage(screen()?.url)) return
        try {
            reply?.postMessage(message)
        } catch (_: Exception) {
            reply = null
        }
    }
}
