package kr.or.kptu.work

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Build
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognizerIntent
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.ValueCallback
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceResponse
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.ContextCompat
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.view.inputmethod.InputConnectionCompat
import androidx.core.view.inputmethod.InputContentInfoCompat
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.lifecycleScope
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.ServiceWorkerClientCompat
import androidx.webkit.ServiceWorkerControllerCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import kotlinx.coroutines.launch
import java.time.LocalDate

/**
 * 웹2 폰 앱 껍데기(설계 docs/design/phone-app-v2.md 단계 ①).
 * 화면은 모두 bokdoong.com/work/app/ 웹이다(0.5.17~0.5.72은 workonplus.com, BRAND-복둥닷컴). 앱은 시스템 바 색, 뒤로가기, 로그인 복귀, 바깥 링크, 파일 선택만 맡는다.
 * 단계 ②: 다른 앱의 [공유]로 받은 것을 메모리에 들고 웹 바구니 확인 줄로 넘긴다(ShareIntake, 폰에 저장하지 않음).
 * 앱은 웹 화면의 토큰·업무 데이터를 따로 저장하지 않는다. 로그인은 브라우저 탭에서 하고 기존 handoff로 돌아온다.
 * 단계 ③: 홈 화면 위젯은 따로 로그인한 위젯 세션(WidgetSession)을 쓴다. 위젯 로그인이 연 창에서 돌아온 것(번호로 앎)만 앱이 직접 받고,
 * 그 밖은 지금처럼 웹 화면으로 넘긴다(설계 docs/design/phone-widget-auth.md 3·22절). 위젯 토큰은 WebView에 넘기지 않는다.
 */
class MainActivity : ComponentActivity() {
    /** 지금 여는 웹2 주소(새 주소, 아직 열리지 않았으면 앞 주소). 앱이 켜져 있는 동안 화면을 다시 만들어도 이어진다. */
    private val homeSwitch get() = HOME_SWITCH

    private lateinit var root: LinearLayout
    private lateinit var webView: WebView
    /** APP-당겨서새로고침: 웹 화면을 감싸는 당겨서 새로고침. 웹이 그 손가락에 'pull:on'을 보낸 때만 받는다. */
    private lateinit var refresher: PullRefreshLayout
    @Volatile private var pullOn = false
    private lateinit var updateBar: LinearLayout
    private lateinit var updateText: TextView
    private lateinit var updateGet: TextView
    private lateinit var updateClose: TextView

    private var barColor: Int = 0
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    /** NOTE-유튜브보기: 노트 안 영상(youtube-nocookie 작은 창)의 [전체 화면]이 띄운 화면과 그 닫기 알림. 없으면 null. */
    private var fullView: View? = null
    private var fullCallback: WebChromeClient.CustomViewCallback? = null
    private var backPending = false
    private var updateUrl: String? = null
    private var widgetReply: JavaScriptReplyProxy? = null
    /** 지금 뜬 웹2 화면이 'widget:ready'(로그인됨)를 알렸을 때의 다리. 화면을 새로 열기 시작하면 버린다. */
    private var readyReply: JavaScriptReplyProxy? = null
    /** 위젯 로그인: 웹 화면의 자동 로그인(widget:mint)을 기다리는 중. */
    private var widgetAuto = WidgetLoginFlow.Step.IDLE
    /** S67-38: 지금 자동 로그인이 뒤에서 올리기(up:login)를 위한 것인가. 그러면 실패해도 구글 탭을 열지 않고 다리에 실패만 알린다. */
    private var uploadLogin = false
    /** 요청 5180: 로그아웃 상태에서 누른 웹2 주소(ShellRules.outsideLink가 다시 지은 것)와 시각. 로그인하고 돌아올 때 한 번 쓴다. */
    private var waitingLink: String? = null
    private var waitingLinkAt = 0L
    private val linkGate = ShellRules.LinkGate()
    /** 요청 4992: 지금 자동 로그인이 앱이 미리 갖추는 것인가(알림·답 없이 조용히). 한 사람에 한 번만 해 본다(quietTried). */
    private var quietLogin = false
    private var quietTried = ""
    /** 위젯 로그인 대체 길: 화면이 앞에 나온 뒤(onResume) 구글 로그인 탭을 연다. */
    private var widgetTabWanted = false
    private var resumed = false
    private val ui = Handler(Looper.getMainLooper())
    private val widgetTimeout = Runnable { onWidgetAutoTimeout() }
    @Volatile private var alive = true
    /** WIDGET-여러개 ①: 쓰기 창 다리(app/phone-widget-write.js가 write:hello로 알림). 새 화면을 열기 시작하면 버린다. */
    private var writeReply: JavaScriptReplyProxy? = null
    /**
     * REC-말로남기기(요청 #4213): 받아쓰기 창이 돌려준 글(웹에 보낼 다리 글, VoiceRules). 웹2 화면이 다리를 붙이면(write:hello·voice:listen) 보내고 지운다.
     * 메모리에만 둔다(폰에 저장하지 않음). voiceReply: 홈 [말] 단추가 'voice:listen'을 보낸 다리. voiceFromWidget: 위젯·바로가기로 왔으면 창을 닫을 때 앱을 뒤로 보낸다.
     */
    private var voicePending: String? = null
    private var voiceReply: JavaScriptReplyProxy? = null
    private var voiceFromWidget = false
    private var voiceListening = false
    private val voiceAsk = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        voiceListening = false
        val message = VoiceRules.resultMessage(result.resultCode, result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS))
        if (voiceLive.fromSystem(message)) return@registerForActivityResult
        if (message == null) {
            // 받아쓰기 창을 뒤로가기로 닫음: 위젯·바로가기로 왔으면 앱도 뒤로(홈 화면으로), 앱 안 [말]이면 보던 화면 그대로.
            if (voiceFromWidget) { voiceFromWidget = false; moveTaskToBack(true) }
            return@registerForActivityResult
        }
        voicePending = message
        flushVoice()
    }
    /** 요청 #5457: 앱 안에서 직접 끌 때까지 이어 듣기(github 판, VoiceLive). 듣기는 웹2 창이 시작하고 그 창이 떠 있을 때만 한다. */
    private val voiceLive = VoiceLive(this, { if (::webView.isInitialized) webView else null }, ::postVoice, ::startVoice)
    /** 공부 › 영어 말하기: 웹 화면에 마이크를 빌려 주는 하나뿐인 길(github 판, WebMic). */
    private val webMic = WebMic(this, { if (::webView.isInitialized) webView else null }, { resumed }, { voiceLive.busy })
    /** APP-스스로업데이트: 업데이트 상태가 바뀌면 위쪽 줄을 다시 그린다. */
    private val updateListener: () -> Unit = { ui.post { renderUpdate() } }
    /** [닫기]를 누른 상태(그 상태가 바뀌면 다시 보인다). */
    private var updateClosedFor: UpdateRules.Phase? = null
    /** APP-폰알림 N4: 내 프로필 '폰 알림'(app/phone-push-settings.js)이 push:hello로 연 다리. 새 화면을 열기 시작하면 버린다. */
    private var pushReply: JavaScriptReplyProxy? = null
    private val pushPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted && PushSetup.canPost(this)) pushOn() else postPush(PushRules.STATE_DENIED)
    }

    /**
     * HLTH-걷기(요청 4321번): 꾸준히 '걷기' 카드(웹)가 'health:' 글로 연 다리. Health Connect 권한 화면·설정에서 돌아오면 상태를 다시 알린다.
     * 읽은 숫자는 이 다리 글로만 넘기고 저장하지 않는다(HealthRules·HealthRead).
     */
    private var healthReply: JavaScriptReplyProxy? = null
    private val healthPermission = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { _ ->
        postHealthState()
    }

    /** PHOTO-출처 ①: 사진 메뉴(app/phone-photos.js)가 'photos:hello'로 연 다리. 접근 상태가 바뀌면 여기로 알린다. */
    private var photoReply: JavaScriptReplyProxy? = null
    /** FILES-통합 3단계(S49-51): [파일] '이 폰'(app/phone-files.js)이 'pfiles:hello'로 연 다리. 설정에서 '모든 파일 접근'을 바꾸고 돌아오면 다시 알린다. */
    private var filesReply: JavaScriptReplyProxy? = null
    /**
     * FILES-통합 3-③: '이 폰' 휴지통(시스템 확인 창) 결과. 사진·동영상·음악은 확인 창, 허락하면 그다음 나머지(문서·PDF·한글·색인에 없는 파일)를
     * 앱 휴지통에(PF2, 0.5.50 — 0.5.49까지는 색인 줄 IS_TRASHED). 확인 창에서 그만두면 나머지도 넣지 않는다(사람이 그만둔 것 전체).
     */
    private var filesTrashPlan: PhoneFilesWrite.TrashPlan? = null
    private val filesTrash = registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { result ->
        val plan = filesTrashPlan ?: return@registerForActivityResult
        filesTrashPlan = null
        if (result.resultCode != android.app.Activity.RESULT_OK) {
            postFiles(PhoneFilesRules.trashDone(0, refused = true, missing = plan.missing))
            return@registerForActivityResult
        }
        filesTrashRest(plan, plan.media.size)
    }

    /** 확인 창 뒤(또는 사진·동영상이 없을 때 바로): 나머지를 앱 휴지통에 넣고 한 번에 답한다(넣은 칸 id = 화면 [되돌리기]). */
    private fun filesTrashRest(plan: PhoneFilesWrite.TrashPlan, mediaDone: Int) {
        val app = applicationContext
        PhoneFilesWrite.worker.execute {
            val text = try {
                val (ids, why) = PhoneFilesWrite.trashApp(app, plan.app)
                PhoneFilesRules.trashDone(mediaDone + ids.size, refused = false, missing = plan.missing, failed = why, ids = ids)
            } catch (e: Exception) {
                PhoneFilesWrite.log("trash-app", e)
                PhoneFilesRules.trashDone(mediaDone, refused = false, missing = plan.missing, failed = if (e is PhoneFilesWrite.Failed) e.code else if (e is SecurityException) "permission" else "write")
            }
            ui.post { if (alive) postFiles(text) }
        }
    }
    private val photoPermissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { _ ->
        PhoneMedia.forget()
        postPhotos(PhoneMedia.stateMessage(this))
    }
    /**
     * PHOTOPICK(0.5.53, 요청 #4379 ②): 웹이 'photos:pick'으로 연 사진 선택기. 고른 사진은 사진첩 번호로만 웹에 돌려준다(바이트 안 보냄).
     * 고르는 중이면 그 요청(장수·동영상), 아니면 null.
     */
    private var pickWant: PhotoPickRules.Pick? = null
    private val photoPick = registerForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(PhotoPickRules.PICK_MAX)) { uris ->
        val want = pickWant ?: return@registerForActivityResult
        pickWant = null
        if (uris.isNullOrEmpty()) {
            postPhotos(PhotoPickRules.pickedMessage(true, cancel = true))
            return@registerForActivityResult
        }
        val app = applicationContext
        val list = uris.toList()
        Thread {
            val text = PhoneMedia.pickAnswer(app, list, want.max)
            ui.post { if (alive) postPhotos(text) }
        }.start()
    }
    /** 폰 휴지통으로 보내기: 시스템 확인 창 결과. */
    private var trashCount = 0
    private val photoTrash = registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { result ->
        PhoneMedia.forget()
        val ok = result.resultCode == android.app.Activity.RESULT_OK
        postPhotos(PhoneMediaRules.trashedMessage(ok, if (ok) trashCount else 0, if (ok) "" else "refused"))
        trashCount = 0
    }

    /** PHOTO-폴더스위치: 폰 폴더 바꾸기(쓰기 요청 → 허락하면 relative_path 바꾸기, 지우기는 휴지통 요청). 한 번에 하나. */
    private var folderOp: PhoneMediaRules.FolderOp? = null
    private var folderOpList: List<PhoneMediaRules.Media> = emptyList()
    private val photoWrite = registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { result ->
        val op = folderOp
        val list = folderOpList
        folderOp = null
        folderOpList = emptyList()
        if (op == null) return@registerForActivityResult
        if (result.resultCode != android.app.Activity.RESULT_OK) {
            PhoneMedia.forget()
            postPhotos(PhoneMediaRules.doneMessage(false, 0, "refused"))
            return@registerForActivityResult
        }
        if (op is PhoneMediaRules.FolderOp.TrashFolder) {
            PhoneMedia.forget()
            postPhotos(PhoneMediaRules.doneMessage(true, list.size))
            return@registerForActivityResult
        }
        val app = applicationContext
        Thread {
            val n = try { PhoneMedia.applyMove(app, list, op) } catch (_: Exception) { 0 }
            ui.post { postPhotos(PhoneMediaRules.doneMessage(n > 0, n, if (n > 0) "" else "failed", PhoneMediaRules.opPath(op))) }
        }.start()
    }

    /**
     * S48-60 PHOTO-정보고치기(0.4.15): 찍은 시각·위치 고치기. 읽기 전 '사진 위치 정보' 허락(대화창 없이 사진 권한에 딸림)을 한 번 묻고,
     * 쓰기는 수정 허락 창 한 번(여러 장 묶음) → PhotoMeta.write. 한 번에 하나.
     */
    private var metaRead: List<Long>? = null
    private val metaLocation = registerForActivityResult(ActivityResultContracts.RequestPermission()) { _ ->
        val ids = metaRead
        metaRead = null
        if (ids != null) readMeta(ids)
    }
    /** 사진 장소별 보기(이슈 #5455) [지금 읽기]: 같은 '사진 위치 정보' 허락을 묻고, 허락하면 바로 읽는다. 거절하면 그대로 알리기만 한다. */
    private val placesLocation = registerForActivityResult(ActivityResultContracts.RequestPermission()) { _ -> readPlaces() }
    private var metaChanges: List<PhotoMetaRules.Change>? = null
    private var metaList: List<PhoneMediaRules.Media> = emptyList()
    private val metaWrite = registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { result ->
        val changes = metaChanges
        val list = metaList
        metaChanges = null
        metaList = emptyList()
        if (changes == null) return@registerForActivityResult
        if (result.resultCode != android.app.Activity.RESULT_OK) {
            postPhotos(PhotoMetaRules.doneMessage(false, 0, error = "refused"))
            return@registerForActivityResult
        }
        val app = applicationContext
        Thread {
            val (done, failed) = try { PhotoMeta.write(app, list, changes) } catch (_: Exception) { emptyList<Long>() to changes.map { it.id } }
            ui.post { postPhotos(PhotoMetaRules.doneMessage(done.isNotEmpty(), done.size, failed, if (done.isNotEmpty()) "" else "failed")) }
        }.start()
    }

    /**
     * PHOTO-갤러리편집(0.4.6): 크게 보기 [편집] → 삼성 갤러리 편집기(없으면 고르기 창). 돌아오면 사진첩 세대 번호로 바뀌었는지 알린다
     * (갤러리는 저장해도 결과를 RESULT_OK로 주지 않을 수 있어 번호로 본다). 화면을 다시 열지 않는다(APP-다시열림 규칙).
     */
    // 편집기가 다른 작업 줄에서 열리면 결과가 곧바로(취소로) 올 수 있다. 그래서 결과가 온 뒤 이 화면이 다시 앞에 나올 때(onResume) 알린다.
    private var editGen = EDIT_IDLE
    private var editReturned = false
    private val photoEdit = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { _ ->
        editReturned = true
        editBack()
    }

    private fun editBack() {
        if (editGen == EDIT_IDLE || !editReturned || !resumed) return
        val before = editGen
        editGen = EDIT_IDLE
        editReturned = false
        PhoneMedia.forget()
        postPhotos(PhotoEditRules.editedMessage(true, PhotoEditRules.changed(before, PhoneMedia.generation(this))))
    }
    /** 폰에 없는 사진을 Pictures/노조+에 받는 중인 한 장(한 번에 하나). 쓰기는 한 줄 일꾼에서 차례대로. */
    private var photoSave: PhoneMedia.Save? = null
    private var savedPhoto: Pair<Long, PhoneMedia.Save>? = null
    private val saveWorker = java.util.concurrent.Executors.newSingleThreadExecutor()
    /** PHOTO-폰앱공유(0.4.7): [공유] 다리(out:*). 묶음은 saveWorker에서만 만진다. */
    private var outReply: JavaScriptReplyProxy? = null
    private var outBatch: ShareOut.Batch? = null

    /** APP-뒤에서올리기(설계 16절): 웹 화면이 사진·파일을 넘기는 다리(up:*). 받는 중인 묶음은 saveWorker에서만 만진다. */
    private var upReply: JavaScriptReplyProxy? = null
    private var upIntake: BackUploadRules.Intake? = null
    /** 뒤에서 올리던 묶음이 바뀌면(Worker 스레드) 화면에 그 묶음 상태를 알린다. 묶음 이름·자료 id·까닭 코드만 싣는다. */
    private val upListener: (String) -> Unit = { batch ->
        val message = WidgetGuard.get { BackUpload.myStore(applicationContext).takeIf { it.mine(batch) }?.let { BackUploadRules.jobMessage(it, batch) } }
            ?: WidgetGuard.get { BackUpload.myDownStore(applicationContext).takeIf { it.mine(batch) }?.let { BackDownRules.jobMessage(it, batch) } }
            ?: WidgetGuard.get { BackUpload.myPutStore(applicationContext).takeIf { it.mine(batch) }?.let { BackPutRules.jobMessage(it, batch) } }
        if (message != null) ui.post { if (alive) postUp(message) }
    }

    /** 요청 #4304: 카메라로 찍은 사진을 담을 임시 파일(앱 캐시 capture/). 찍기를 취소하면 지운다. */
    private var captureFile: java.io.File? = null

    private val fileChooser = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val callback = fileCallback ?: return@registerForActivityResult
        fileCallback = null
        val shot = captureFile
        captureFile = null
        val data = result.data
        // 카메라로 찍으면 결과 data가 비어 있고(찍은 곳은 우리가 준 임시 파일), 고르기에서 고르면 data에 주소가 온다.
        val picked = pickedUris(result.resultCode, data)
        if (picked != null) {
            shot?.delete()
            callback.onReceiveValue(picked)
        } else if (shot != null && result.resultCode == android.app.Activity.RESULT_OK && shot.length() > 0) {
            val uri = androidx.core.content.FileProvider.getUriForFile(this, "$packageName.shareout", shot)
            callback.onReceiveValue(arrayOf(uri))
        } else {
            shot?.delete()
            callback.onReceiveValue(null)
        }
    }

    /** 요청 #4304: 사진 칸이면 [카메라 촬영] + [사진·파일 고르기]를 한 창에. 사진이 아닌 칸은 지금 그대로. 카메라 권한 선언이 없어(ACTION_IMAGE_CAPTURE만) 권한 요청도 없다. */
    private fun buildChooserIntent(params: WebChromeClient.FileChooserParams): Intent {
        val pick = params.createIntent().addCategory(Intent.CATEGORY_OPENABLE)
        if (!FileChooserRules.isImageRequest(params.acceptTypes)) return pick
        val camera: Intent = (try {
            val dir = java.io.File(cacheDir, "share-out/capture").apply { mkdirs() }
            // 오래 남은 임시 사진은 새로 찍기 전에 치운다.
            dir.listFiles()?.forEach { if (System.currentTimeMillis() - it.lastModified() > 60 * 60 * 1000L) it.delete() }
            val file = java.io.File(dir, FileChooserRules.captureFileName(System.currentTimeMillis()))
            val uri = androidx.core.content.FileProvider.getUriForFile(this, "$packageName.shareout", file)
            val shoot = Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE)
                .putExtra(android.provider.MediaStore.EXTRA_OUTPUT, uri)
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            if (shoot.resolveActivity(packageManager) == null) null else { captureFile = file; shoot }
        } catch (_: Exception) { null }) ?: return pick
        val first = FileChooserRules.cameraFirst(params.isCaptureEnabled)
        val main = if (first) camera else pick
        val other = if (first) pick else camera
        return Intent.createChooser(main, null).putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(other))
    }

    /**
     * UPLOAD-올리기안됨(0.5.2): 고른 파일 주소들. FileChooserParams.parseResult는 data 하나만 보고 ClipData는 버린다.
     * 사진 고르기(이미지만·여러 장 허용)는 한 장만 골라도 ClipData로만 돌려주는 기기가 있어(갤럭시 사진 고르기) 아무것도 안 들어갔다.
     */
    private fun pickedUris(resultCode: Int, data: Intent?): Array<Uri>? {
        if (resultCode != android.app.Activity.RESULT_OK || data == null) return null
        val clip = data.clipData
        if (clip != null && clip.itemCount > 0) {
            val uris = (0 until clip.itemCount).mapNotNull { clip.getItemAt(it)?.uri }
            if (uris.isNotEmpty()) return uris.toTypedArray()
        }
        return data.data?.let { arrayOf(it) }
            ?: WebChromeClient.FileChooserParams.parseResult(resultCode, data)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        barColor = ContextCompat.getColor(this, R.color.web_bg)
        AppUpdater.listener = updateListener
        BackUpload.listener = upListener
        // S73-132 PHOTO-찾는말 ④: 폰 사진 찾는 말 만들기(기본 켬) 주기 작업을 맞춘다(켜져 있으면 걸고, 꺼져 있으면 지움).
        WidgetGuard.run { PhotoWords.sync(applicationContext) }
        // 사진 장소별 보기(이슈 #5455): 폰 사진 위치 모아 두기(충전 중·화면 꺼짐일 때만, 폰 안에만).
        WidgetGuard.run { PhotoPlaces.sync(applicationContext) }
        // PHOTO-사람 ③: 폰이 얼굴을 찾아 올리는 주기 작업(github 판만, 서버 허용 photo_people이 꺼진 계정은 작업이 스스로 쉰다).
        WidgetGuard.run { PhotoPeople.sync(applicationContext) }
        // 앱 안 녹음 삭제(2026-12-09 사용자 결정): 옛 판이 만든 '녹음' 알림 종류를 폰 설정의 알림 목록에서도 지운다. 녹음 파일은 건드리지 않는다.
        WidgetGuard.run { getSystemService(android.app.NotificationManager::class.java)?.deleteNotificationChannel(OLD_RECORDING_CHANNEL) }

        // targetSdk 35부터 화면 끝까지 그린다. 바 자리는 앱이 비우고 웹 바탕색으로 칠한다.
        WindowCompat.setDecorFitsSystemWindows(window, false)
        @Suppress("DEPRECATION")
        run {
            window.statusBarColor = Color.TRANSPARENT
            window.navigationBarColor = Color.TRANSPARENT
        }
        window.isNavigationBarContrastEnforced = false
        window.isStatusBarContrastEnforced = false

        root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        buildUpdateBar()
        webView = AppWebView(this).also { it.onKeyboardImage = ::takeKeyboardImage } // 요청 3639 ①: 키보드 클립보드 사진 받기
        root.addView(updateBar, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        refresher = PullRefreshLayout(this)
        refresher.addView(webView, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        root.addView(refresher, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
        setUpPullRefresh()
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            // 자판이 열리면 자판 높이만큼 웹 화면을 줄인다(웹 interactive-widget=resizes-content).
            view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
            WindowInsetsCompat.CONSUMED
        }
        setContentView(root)
        applyBarColor(barColor)

        setUpWebView()
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() = handleBack()
        })

        // 앱이 로그인 탭 뒤에서 메모리 부족으로 다시 만들어져도 위젯 로그인 표시(시각만, 비밀 아님)를 잇는다.
        savedInstanceState?.getLong(STATE_WIDGET_LOGIN, 0L)?.takeIf { it > 0L }?.let { WidgetHub.session(this).resumeLogin(it) }
        // APP-다시열림: 이 화면을 왜 새로 여는지 남긴다(종류·시각만, 앱 메모리). 처음 켬·밖에서 꺼졌다 복원·화면만 다시 만듦·엔진 죽음.
        val reopenKind = if (ReopenBook.engineGone) "engine" else ReopenRules.createKind(savedInstanceState != null, ReopenBook.freshProcess)
        ReopenBook.engineGone = false
        ReopenBook.freshProcess = false
        // 요청 5180: 화면을 다시 만들거나 최근 앱 목록에서 다시 열면 안드로이드가 처음 눌렀던 주소를 또 준다. 이미 처리한 주소라 버린다.
        if ((savedInstanceState != null || (intent?.flags ?: 0) and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) && ShellRules.isWebAddress(intent?.dataString)) intent.data = null
        savedInstanceState?.getString(STATE_LINK)?.let { waitingLink = it; waitingLinkAt = savedInstanceState.getLong(STATE_LINK_AT) }
        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) loadFromIntent(intent)
        ReopenBook.log.expect(reopenKind, System.currentTimeMillis())
        if (savedInstanceState == null) checkForUpdate(force = true)
        if (savedInstanceState == null) publishVoiceShortcut()
        // 첫 화면 아이콘이 늘 하나 켜져 있게 맞추고, 최근 앱 목록에도 고른 그림을 보인다.
        Thread { WidgetGuard.run { AppIcon.check(applicationContext) }; showIconInRecents() }.apply { isDaemon = true }.start()
    }

    // 요청 3639 ①: 키보드가 보낸 그림(삼성·구글 키보드 클립보드 사진, 그림 키보드)을 웹 화면 지금 글 칸에 붙여넣기(파일 하나)로 넘긴다 —
    // 웹 편집기가 붙여넣은 사진을 받는 원래 길(글 안 사진, 올리기도 웹의 원래 길). 앱 안 화면일 때만, 크기 상한(KeyboardImageRules.MAX_BYTES) 안에서만.
    // 읽기 허락은 키보드가 준 그 그림 하나에만, 다 읽으면 바로 돌려준다. 그림을 따로 저장하거나 밖으로 보내지 않는다.
    // 이 함수는 화면 스레드가 아니라 WebView의 입력 스레드에서 불린다(크로미움 입력 연결이 자기 스레드를 쓴다). 여기서 webView를 읽으면 안드로이드가
    // 앱을 끝내므로, 여기서는 종류 확인과 읽기 허락만 하고 webView는 runOnUiThread 안에서만 만진다(KeyboardImageRulesTest가 지킨다).
    private fun takeKeyboardImage(info: InputContentInfoCompat, flags: Int): Boolean {
        val desc = info.description
        val mime = KeyboardImageRules.pick((0 until desc.mimeTypeCount).map { desc.getMimeType(it) }) ?: return false
        var asked = false
        if ((flags and InputConnectionCompat.INPUT_CONTENT_GRANT_READ_URI_PERMISSION) != 0) {
            try { info.requestPermission(); asked = true } catch (_: Exception) { return false }
        }
        val giveBack = { if (asked) try { info.releasePermission() } catch (_: Exception) { } }
        val uri = info.contentUri
        runOnUiThread {
            if (isFinishing || isDestroyed || !ShellRules.isInternalApp(webView.url)) { giveBack(); return@runOnUiThread }
            Thread {
                val bytes = try {
                    contentResolver.openInputStream(uri)?.use { KeyboardImageRules.readCapped(it) }
                } catch (_: Exception) {
                    null
                } finally {
                    giveBack()
                }
                runOnUiThread { pasteKeyboardImage(bytes, mime) }
            }.start()
        }
        return true
    }

    private fun pasteKeyboardImage(bytes: ByteArray?, mime: String) {
        if (isFinishing || isDestroyed) return
        if (bytes == null) { Toast.makeText(this, "사진을 붙이지 못했어요.", Toast.LENGTH_SHORT).show(); return }
        if (!ShellRules.isInternalApp(webView.url)) return
        webView.evaluateJavascript(KeyboardImageRules.script(bytes, mime, KeyboardImageRules.fileName(mime, System.currentTimeMillis())), null)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setUpWebView() {
        webView.setBackgroundColor(barColor)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportZoom(false)
            setSupportMultipleWindows(false)
            cacheMode = WebSettings.LOAD_DEFAULT
            // 웹은 이 표시로 앱인지 안다(native-google-return.js, native-back-guard.js, google-tasks.js).
            // REC-말로남기기: 받아쓰기 다리(voice:)가 있는 판은 " KPTUVoice/1"(이어 듣는 판은 /2)을 붙인다 — 웹 홈 [말] 단추는 이 표시가 있을 때만 처음부터 그린다.
            // S62-34: 플레이 판은 뒤에 " WorkOnPlay"를 붙인다(native-google-return.js가 로그인 복귀를 플레이 판으로 돌린다). github 판은 그대로.
            userAgentString = "$userAgentString KPTUAndroid/${BuildConfig.VERSION_NAME}${if (BuildConfig.VOICE_LIVE) VoiceRules.UA_LIVE else VoiceRules.UA}${if (BuildConfig.HEALTH) HealthRules.UA else ""}${if (BuildConfig.WEB_MIC) MicRules.UA else ""}${AppIconRules.UA}${BuildConfig.UA_MARK}"
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        // 웹2 화면(허용 Origin의 최상위 화면)만 바 색을 알려 줄 수 있다. 다른 사이트에는 이 이름이 보이지 않는다.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            // 단계 ②: 같은 다리로 공유 목록을 묻고(share:get), 다 받았음(share:done)·돌아가기(share:back)를 알린다.
            WebViewCompat.addWebMessageListener(webView, BAR_BRIDGE, ShellRules.ALLOWED_ORIGINS) { _, message, sourceOrigin, isMainFrame, reply ->
                if (!isMainFrame || sourceOrigin.toString() !in ShellRules.ALLOWED_ORIGINS) return@addWebMessageListener
                val data = message.data ?: return@addWebMessageListener
                if (data.startsWith("bar:")) ShellRules.parseColor(data.substring(4))?.let(::applyBarColor)
                else if (data.startsWith("share:")) onShareMessage(data, reply)
                else if (data.startsWith(AccountGate.MESSAGE)) { if (sourceOrigin.toString() == homeSwitch.origin) onWebAccount(data.substring(AccountGate.MESSAGE.length), sourceOrigin.host.orEmpty()) }
                else if (data.startsWith("widget:")) onWidgetMessage(data, reply)
                else if (data.startsWith("photos:")) onPhotoMessage(data, reply)
                else if (data.startsWith("pfiles:")) onPhoneFilesMessage(data, reply)
                else if (data.startsWith("out:")) onShareOutMessage(data, reply)
                else if (data.startsWith("up:")) onUploadMessage(data, reply)
                else if (data.startsWith("push:")) onPushMessage(data, reply)
                else if (data == "write:hello") { writeReply = reply; flushVoice(); voiceLive.onWebReady() }
                else if (data.startsWith("voice:")) onVoiceMessage(data, reply)
                else if (data.startsWith(MicRules.PREFIX)) { if (sourceOrigin.toString() == MicRules.ORIGIN) webMic.onMessage(data, reply) }
                else if (data == "pull:on" || data == "pull:off") pullOn = data == "pull:on"
                else if (data.startsWith("reopen:")) onReopenMessage(data, reply)
                else if (data.startsWith("update:")) onUpdateMessage(data, reply)
                else if (data.startsWith("words:")) onPhotoWordsMessage(data, reply)
                else if (data.startsWith("face:")) onFaceProbeMessage(data, reply)
                else if (data == PhotoPeopleDriveRules.STATE) onPeopleMessage(reply)
                else if (data.startsWith(HealthRules.PREFIX)) onHealthMessage(data, reply)
                else if (data.startsWith(GestureRules.PREFIX)) onGestureMessage(data)
                else if (AppIconRules.isMessage(data)) onAppIconMessage(data, reply)
            }
        }

        // 웹 서비스 워커(app/sw.js)를 거친 요청도 __share 가로채기가 받도록 같은 규칙을 건다.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BASIC_USAGE) &&
            WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_SHOULD_INTERCEPT_REQUEST)
        ) {
            ServiceWorkerControllerCompat.getInstance().setServiceWorkerClient(object : ServiceWorkerClientCompat() {
                override fun shouldInterceptRequest(request: WebResourceRequest): WebResourceResponse? =
                    ShareIntake.serve(request.url.toString(), request.method, applicationContext.contentResolver)
                        ?: PhoneFiles.serve(request.url.toString(), request.method, applicationContext)
                        ?: PhoneMedia.serve(request.url.toString(), request.method, applicationContext, PhoneMediaRules.rangeOf(request.requestHeaders))
            })
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                return try {
                    fileChooser.launch(buildChooserIntent(params))
                    true
                } catch (_: Exception) {
                    fileCallback = null
                    captureFile?.delete()
                    captureFile = null
                    callback.onReceiveValue(null)
                    true
                }
            }

            // 마이크는 우리 앱 화면이 소리 하나만 청할 때만 빌려 주고, 카메라·다른 주소·플레이 판은 모두 거절한다(MicRules).
            override fun onPermissionRequest(request: PermissionRequest) = webMic.onRequest(request)
            override fun onPermissionRequestCanceled(request: PermissionRequest) = webMic.onCanceled(request)

            // NOTE-유튜브보기: 화면 안 영상 창의 [전체 화면]. WebView는 이 두 콜백이 없으면 전체 화면 단추가 아무 일도 안 한다.
            // 받은 화면을 창 맨 위에 검은 바탕으로 덮고 상태·이동 바를 숨긴다. 뒤로가기·영상 쪽 [나가기]가 되돌린다.
            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                if (fullView != null) { callback.onCustomViewHidden(); return }
                fullView = view
                fullCallback = callback
                view.setBackgroundColor(Color.BLACK)
                (window.decorView as ViewGroup).addView(view, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
                WindowInsetsControllerCompat(window, window.decorView).apply {
                    systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    hide(WindowInsetsCompat.Type.systemBars())
                }
            }

            override fun onHideCustomView() = leaveFullScreen()

            // 요청 #4221: 영상 첫 장면이 오기 전 WebView가 그리는 기본 그림(회색 원 안 재생 삼각형)을 투명으로.
            // 화면이 주는 poster(사진 칸 미리보기)가 그대로 보이고, 못 받으면 화면이 실패 알림을 띄운다(app/photo-strip.js).
            override fun getDefaultVideoPoster(): android.graphics.Bitmap? =
                android.graphics.Bitmap.createBitmap(1, 1, android.graphics.Bitmap.Config.ARGB_8888)
        }

        webView.webViewClient = object : WebViewClient() {
            override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                super.onPageStarted(view, url, favicon)
                if (view.systemGestureExclusionRects.isNotEmpty()) view.systemGestureExclusionRects = emptyList() // EDGRIP2: 앞 화면의 손잡이 자리를 남기지 않는다
                // APP-다시열림: 웹2 화면을 통째로 다시 열기 시작함 → 까닭 한 줄(종류·시각만).
                if (ShellRules.isInternalApp(url)) ReopenBook.log.started(System.currentTimeMillis(), ShellRules.isLoginPage(url))
                // 새 화면을 열기 시작하면 앞 화면의 '로그인됨'·쓰기 창 다리는 더 쓰지 않는다.
                readyReply = null
                writeReply = null
                voiceReply = null
                voiceLive.onPageGone()
                webMic.onPageGone()
                photoReply = null
                filesReply = null
                pushReply = null
                outReply = null
                upReply = null
                // 당겨서 새로고침으로 다시 여는 중이면 동그란 표시를 거둔다. 새 화면의 손가락 판정은 처음부터.
                if (::refresher.isInitialized) refresher.isRefreshing = false
                pullOn = false
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                // 화면 안 작은 창(iframe)은 그 자리에서 연다. 최상위 이동만 판정한다.
                if (!request.isForMainFrame) return false
                val url = request.url.toString()
                // BRAND-복둥닷컴: 옛 앱 주소(workonplus.com 등)는 안내 화면 대신 같은 경로의 새 주소로 연다.
                homeSwitch.follow(url)?.let { view.loadUrl(it); return true }
                if (!ShellRules.opensOutside(url)) return false
                openOutside(request.url)
                return true
            }

            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                ShareIntake.serve(request.url.toString(), request.method, applicationContext.contentResolver)
                    ?: PhoneFiles.serve(request.url.toString(), request.method, applicationContext)
                    ?: PhoneMedia.serve(request.url.toString(), request.method, applicationContext, PhoneMediaRules.rangeOf(request.requestHeaders))

            override fun onPageFinished(view: WebView, url: String?) {
                super.onPageFinished(view, url)
                if (ShellRules.isInternalApp(url)) syncBarColor()
                leaveNotice(url)
                // 웹2가 로그인 화면으로 보냈다 = 앱(웹 화면)도 로그아웃 상태. 기다리지 않고 구글 로그인 탭으로 간다.
                if (ShellRules.isLoginPage(url)) onWidgetAuto(WidgetLoginFlow.Event.WEB_SIGNED_OUT)
            }

            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, errorResponse: WebResourceResponse) {
                super.onReceivedHttpError(view, request, errorResponse)
                if (!request.isForMainFrame) return
                homeSwitch.missing(request.url.toString(), errorResponse.statusCode, System.currentTimeMillis())?.let { next -> ui.post { if (alive) webView.loadUrl(next) } }
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                // 화면 엔진이 죽으면 이 WebView는 다시 쓸 수 없다. 화면을 새로 만든다.
                if (view === webView) {
                    ReopenBook.engineGone = true
                    recreate()
                }
                return true
            }
        }

        webView.setDownloadListener { url, _, _, _, _ ->
            val uri = Uri.parse(url)
            if (uri.scheme.equals("https", true) || uri.scheme.equals("http", true)) openView(uri)
        }
    }

    private fun loadFromIntent(intent: Intent?) {
        if (ShareIntake.isShare(intent)) {
            deliverShare(intent!!)
            return
        }
        if (intent?.action == WidgetRules.ACTION_WIDGET_LOGIN) {
            startWidgetLogin()
            return
        }
        if (intent?.action == WidgetActions.ACTION_WRITE) {
            // WIDGET-여러개 ①: 홈 위젯 쓰기 칸. 웹이 ?write=를 읽어 상단 [+ 추가]와 같은 창을 연다. 모르는 종류는 첫 화면.
            val kind = WidgetActions.writeKind(intent?.getStringExtra(WidgetActions.EXTRA_KIND))
            load(if (kind == null) ShellRules.HOME else WidgetActions.writeUrl(kind), "widget")
            return
        }
        if (intent?.action == WidgetActions.ACTION_VOICE) {
            // REC-말로남기기: 위젯 [말]·바로가기. 웹2 첫 화면을 여는 동안 받아쓰기 창을 먼저 띄운다(받은 글은 화면이 준비되면 넘김).
            load(ShellRules.HOME, "widget")
            openVoice()
            return
        }
        if (intent?.action == PushRules.ACTION_OPEN) {
            // APP-폰알림: 알림을 누르면 그 자리. 웹2 안쪽 주소(/work/app/…)만, 아니면 첫 화면(PushRules.openUrl).
            load(PushRules.openUrl(intent.getStringExtra(PushRules.EXTRA_OPEN)), "push")
            return
        }
        if (intent?.action == WeekWidget.ACTION_DAY) {
            // WIDGET-여러개 ②: 이번 주 위젯 줄 → 앱 달력의 그 날(날짜가 없거나 이상하면 오늘).
            load(WidgetWeek.dayUrl(widgetDay(intent)), "widget")
            return
        }
        val data = intent?.data?.toString()
        if (ShellRules.isAppReturn(data)) {
            // 위젯 로그인이 연 구글 창에서 돌아온 것(번호 앞말)만 앱이 받는다. 웹 로그인·캘린더 연결(google=) 복귀는 아래에서 웹으로 넘긴다.
            val id = ShellRules.queryValue(data, "reason")
            if (WidgetRules.isLoginId(id)) {
                val session = WidgetHub.session(this)
                // 지금 기다리는 로그인이 아니면(이미 끝났거나 앞에 연 창) 아무것도 하지 않는다. 확인 값은 한 번만 꺼낸다.
                if (session.expectsLogin(id)) finishWidgetTab(ShellRules.queryValue(data, "handoff").orEmpty(), session.takeLogin())
                if (!ShellRules.isInternalApp(webView.url)) load(ShellRules.HOME, "signin")
                return
            }
        }
        when {
            ShellRules.isAppReturn(data) -> load(ShellRules.homeForReturn(data, takeWaitingLink(data)), "signin")
            ShellRules.isWebAddress(data) -> openLink(data!!, false, ::load)
            else -> load(ShellRules.HOME, "start")
        }
    }

    /** APP-다시열림: 웹2를 통째로 연다. 그 전에 까닭(종류)만 표시해 둔다. */
    private fun load(url: String, kind: String) {
        ReopenBook.log.expect(kind, System.currentTimeMillis())
        webView.loadUrl(homeSwitch.open(url))
    }

    /** 새 주소가 아직 열리지 않아(또는 앞 주소가 닫혀) 앱 대신 이전 안내 한 장이 떴으면 다른 쪽 주소로 연다(HomeSwitch). */
    private fun leaveNotice(page: String?) {
        if (ShellRules.appHost(page) == null) return
        webView.evaluateJavascript(HomeSwitch.NOTICE_SCRIPT) { value ->
            val go = MiniJson.str(MiniJson.parse(value))
            if (alive && !go.isNullOrEmpty() && webView.url == page) homeSwitch.notice(page, go, System.currentTimeMillis())?.let { webView.loadUrl(it) }
        }
    }

    /**
     * APP-다시열림: 웹2 화면이 이미 떠 있으면(로그인 화면 아님) 통째로 다시 열지 않고 그 화면 안에서 자리만 옮긴다(app/phone-reopen.js KPTUAppNav.open).
     * 옮길 수 없는 주소이거나 화면이 아직 준비 전이면(false) 지금처럼 통째로 연다.
     */
    private fun openInPlace(url: String, kind: String) {
        val query = ShellRules.inPlaceQuery(url)
        if (query == null || !ShellRules.isInternalApp(webView.url) || ShellRules.isLoginPage(webView.url)) {
            load(url, kind)
            return
        }
        webView.evaluateJavascript(NAV_SCRIPT.replace("%Q%", query)) { value ->
            if (value != "true") load(url, kind)
        }
    }

    /**
     * 요청 5180: 밖에서 누른 웹2 주소(텔레그램 봇 [열기] 등). 받은 글이 아니라 ShellRules.outsideLink가 다시 지은 주소만 연다.
     * open: 앱을 새로 켤 때는 load, 떠 있을 때는 openInPlace(쓰던 글 물음을 거치는 화면 안 이동).
     * running: 화면이 이미 떠 있다 — 맞지 않는 주소면 첫 화면으로 보내지 않고 보던 화면을 그대로 둔다(ShellRules.linkTarget).
     */
    private fun openLink(data: String, running: Boolean, open: (String, String) -> Unit) {
        val now = System.currentTimeMillis()
        val link = ShellRules.outsideLink(data)
        if (link == ShellRules.Link.Browser && linkGate.mayReturn(data, now)) {
            // 구글 연결·브라우저 로그인에서 돌아오던 주소를 앱이 가로챈 것이다. 값을 읽지 않고 브라우저 화면으로 돌려보낸다(거기서 kptuwork 길로 돌아온다).
            openTab(Uri.parse(data))
            if (!ShellRules.isInternalApp(webView.url)) load(ShellRules.HOME, "start")
            return
        }
        if (!linkGate.fresh(data, now)) return
        val target = ShellRules.linkTarget(link, running && ShellRules.isInternalApp(webView.url))
        if (target == null) return
        if (readyReply == null) {
            waitingLink = (link as? ShellRules.Link.Place)?.url
            waitingLinkAt = now
        }
        open(target, "link")
    }

    /** 로그인에서 돌아올 때 열 자리(한 번만, 10분 안). 캘린더 연결 복귀(google=)는 건드리지 않는다. */
    private fun takeWaitingLink(data: String?): String? {
        if (ShellRules.queryValue(data, "handoff").isNullOrEmpty()) return null
        val url = waitingLink
        waitingLink = null
        return url?.takeIf { System.currentTimeMillis() - waitingLinkAt in 0..ShellRules.LINK_WAIT_MS }
    }

    /** APP-다시열림: 웹2(프로필 '다시 연 기록')가 묻는 기록과, 웹2가 스스로 다시 열기 직전에 보내는 까닭. */
    private fun onReopenMessage(data: String, reply: JavaScriptReplyProxy) {
        if (data == ReopenRules.ASK_LIST) {
            try {
                reply.postMessage(ReopenRules.listMessage(ReopenBook.log.snapshot()))
            } catch (_: Exception) {
            }
            return
        }
        ReopenRules.webMark(data)?.let { ReopenBook.log.expect(it, System.currentTimeMillis()) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (ShareIntake.isShare(intent)) {
            deliverShare(intent)
            return
        }
        if (intent.action == WidgetActions.ACTION_WRITE) {
            openWrite(WidgetActions.writeKind(intent.getStringExtra(WidgetActions.EXTRA_KIND)))
            return
        }
        if (intent.action == WidgetActions.ACTION_VOICE) {
            // REC-말로남기기: 떠 있는 화면은 다시 열지 않는다(쓰던 글이 남음). 웹2가 아니면 첫 화면.
            if (!ShellRules.isInternalApp(webView.url)) load(ShellRules.HOME, "widget")
            openVoice()
            return
        }
        if (intent.action == WeekWidget.ACTION_DAY) {
            val day = widgetDay(intent)
            if (!postWrite(WidgetWeek.dayMessage(day))) load(WidgetWeek.dayUrl(day), "widget")
            return
        }
        if (intent.action == PushRules.ACTION_OPEN) {
            // APP-다시열림: 알림을 눌러도 떠 있는 화면은 다시 열지 않고 그 자리로만 옮긴다.
            openInPlace(PushRules.openUrl(intent.getStringExtra(PushRules.EXTRA_OPEN)), "push")
            return
        }
        val data = intent.data?.toString()
        // APP-다시열림: 웹2 링크로 들어오면 떠 있는 화면 안에서 자리만 옮긴다(못 옮기는 주소만 통째로 연다).
        if (ShellRules.isWebAddress(data) && intent.action != WidgetRules.ACTION_WIDGET_LOGIN) {
            openLink(data!!, true, ::openInPlace)
            return
        }
        // 로그인·캘린더 복귀일 때만 화면을 바꾼다. 아이콘으로 다시 열면 보던 화면을 그대로 둔다.
        if (ShellRules.isAppReturn(data) || intent.action == WidgetRules.ACTION_WIDGET_LOGIN) loadFromIntent(intent)
    }

    /**
     * 위젯 [로그인] 줄 → WidgetLoginActivity가 표시를 세운 뒤 여기로 온다. 표시가 없으면(밖에서 보낸 동작) 아무것도 열지 않는다.
     * 1) 웹2 화면이 로그인돼 있으면(widget:ready) 그 화면에 widget:mint:<확인 값의 지문>을 보내 위젯 전용 새 세션의 봉인을 받는다(구글 화면 없음).
     * 2) 웹 화면이 로그아웃이거나(로그인 화면으로 감) 정해진 시간 안에 봉인이 안 오면 구글 로그인 탭을 연다(대체 길).
     */
    private fun startWidgetLogin() {
        if (!WidgetHub.session(this).loginPending()) {
            if (!ShellRules.isInternalApp(webView.url)) webView.loadUrl(homeSwitch.open(ShellRules.HOME))
            return
        }
        if (uploadLogin) endUploadLogin(false)
        ui.removeCallbacks(widgetTimeout)
        widgetTabWanted = false
        widgetAuto = WidgetLoginFlow.Step.WAITING
        if (ShellRules.isLoginPage(webView.url)) {
            onWidgetAuto(WidgetLoginFlow.Event.WEB_SIGNED_OUT)
            return
        }
        if (!ShellRules.isInternalApp(webView.url)) webView.loadUrl(homeSwitch.open(ShellRules.HOME))
        val ready = readyReply
        if (ready != null) askMint(ready)
        if (widgetAuto == WidgetLoginFlow.Step.WAITING) ui.postDelayed(widgetTimeout, READY_WAIT_MS)
    }

    private fun askMint(reply: JavaScriptReplyProxy) {
        if (!onWidgetAuto(WidgetLoginFlow.Event.WEB_READY)) return
        val proof = WidgetHub.session(this).newProof()
        if (proof == null) {
            onWidgetAuto(WidgetLoginFlow.Event.MINT_FAILED)
            return
        }
        try {
            reply.postMessage("widget:mint:" + proof.challenge)
            ui.removeCallbacks(widgetTimeout)
            ui.postDelayed(widgetTimeout, MINT_WAIT_MS)
        } catch (_: Exception) {
            onWidgetAuto(WidgetLoginFlow.Event.MINT_FAILED)
        }
    }

    private fun onWidgetAutoTimeout() {
        onWidgetAuto(WidgetLoginFlow.Event.TIMEOUT)
    }

    /** 자동 로그인 단계를 넘긴다(WidgetLoginFlow, 시험으로 고정). 대체 길이 정해지면 구글 탭을 연다. true면 이 사건을 받아들였다. */
    private fun onWidgetAuto(event: WidgetLoginFlow.Event): Boolean {
        val next = WidgetLoginFlow.next(widgetAuto, event)
        if (next == widgetAuto) return false
        widgetAuto = next
        when (next) {
            WidgetLoginFlow.Step.FALLBACK -> {
                ui.removeCallbacks(widgetTimeout)
                widgetAuto = WidgetLoginFlow.Step.IDLE
                // S67-38: 뒤에서 올리기를 위한 자동 로그인은 구글 탭으로 넘어가지 않는다(표시를 지우고 웹이 지금 길로 올리게 실패만 알림).
                if (uploadLogin) {
                    WidgetHub.session(this).takeLogin()
                    endUploadLogin(false)
                    return true
                }
                openWidgetTab()
            }
            WidgetLoginFlow.Step.IDLE -> ui.removeCallbacks(widgetTimeout)
            else -> Unit
        }
        return true
    }

    /** 대체 길: 표시가 살아 있을 때만, 화면이 앞에 나온 뒤 구글 로그인 탭을 연다(뒤에 있는 화면에서 탭을 열면 막히는 기기 대비). */
    private fun openWidgetTab() {
        if (!WidgetHub.session(this).loginPending()) return
        if (resumed) {
            widgetTabWanted = false
            val proof = WidgetHub.session(this).newProof() ?: return
            Toast.makeText(this, "위젯 로그인: 구글 로그인 창을 엽니다", Toast.LENGTH_SHORT).show()
            openTab(Uri.parse(WidgetRules.loginUrl(proof)))
        } else {
            widgetTabWanted = true
        }
    }

    /**
     * 자동 로그인: 웹 화면이 만든 봉인을 앱이 확인 값과 함께 직접 consume한다(Origin: 웹2 주소 ShellRules.WEB2_HOST).
     * 실패하면 표시를 다시 세우고 구글 로그인 탭(대체 길)으로 간다.
     */
    private fun finishWidgetLogin(handoff: String, verifier: String) =
        finishWidget(fallbackOnFail = true) { it.consume(handoff, verifier) }

    /** 구글 창에서 돌아온 코드를 확인 값과 함께 낸다. 확인 값이 없으면(앱이 그사이 꺼졌다 켜짐) 받지 않고 다시 누르라고 알린다. */
    private fun finishWidgetTab(code: String, verifier: String?) =
        finishWidget(fallbackOnFail = false) {
            if (verifier == null) WidgetSession.Outcome.Failed("no_verifier") else it.exchange(code, verifier)
        }

    /** 위젯 로그인을 뒤 스레드에서 마친다. 결과만 짧게 알리고 토큰은 보이지 않는다. */
    private fun finishWidget(fallbackOnFail: Boolean, login: (WidgetSession) -> WidgetSession.Outcome<Unit>) {
        val app = applicationContext
        Thread {
            val ok = login(WidgetHub.session(app)) is WidgetSession.Outcome.Ok
            HomeWidgets.signedInChanged(app, WidgetHub.session(app).signedIn())
            if (ok) WidgetGuard.run { PhotoPeople.sync(app) }
            runOnUiThread {
                if (!alive) return@runOnUiThread
                if (!ok && fallbackOnFail) {
                    WidgetHub.session(app).beginLogin()
                    openWidgetTab()
                    return@runOnUiThread
                }
                Toast.makeText(this, if (ok) "위젯 로그인 완료" else "위젯 로그인을 마치지 못했어요. 위젯에서 다시 눌러 주세요.", Toast.LENGTH_SHORT).show()
                notifyWidgetStatus()
            }
        }.apply { isDaemon = true }.start()
    }

    /**
     * S67-38(사용자 결정 11/14 ①: 위젯 로그인 없어도 앱 로그인으로 뒤에서 끝까지): 웹이 up:login을 보내면 위젯 자동 로그인(12절)과 같은 길로 세션을 만든다.
     * 앱이 표시(10분·한 번)를 세우고 로그인된 웹 화면에 widget:mint:<지문> → 웹이 자기 접근 토큰으로 widget_seal 봉인만 받아 widget:handoff → 앱이 확인 값과 함께 consume.
     * 다리에는 토큰을 싣지 않는다. 실패·시간 초과면 구글 탭을 열지 않고 up:ack login 실패만 알린다(웹은 지금 길, 화면 안 올리기).
     * 이미 위젯 로그인이 있으면 바로 성공. 다른 위젯 로그인이 진행 중이면 기다리지 않고 실패(busy).
     */
    private fun startUploadLogin() {
        val app = applicationContext
        if (BackUpload.signedIn(app)) {
            // 사용자가 뒤에서 올리기를 썼다 = 직접 만든 로그인과 같게 친다.
            WidgetHub.session(app).gate.signedIn(quiet = false)
            postUp(BackUploadRules.ackMessage(true, "login"))
            return
        }
        // 앱이 미리 갖추던 중이면 그 결과로 답한다.
        if (uploadLogin && quietLogin) {
            quietLogin = false
            return
        }
        if (widgetAuto != WidgetLoginFlow.Step.IDLE || ShellRules.isLoginPage(webView.url)) {
            postUp(BackUploadRules.ackMessage(false, "login", if (uploadLogin || widgetAuto != WidgetLoginFlow.Step.IDLE) "busy" else "off"))
            return
        }
        beginUploadLogin()
    }

    /**
     * 요청 4992: 앱을 쓰는 동안 앱 쪽 로그인을 미리 갖춘다(위 up:login과 같은 길, 화면·알림 없음). 그래야 다른 앱에서 공유할 때 화면을 띄우지 않고 넣는다.
     * 웹에 로그인한 사람과 같을 때만 받고(consume quiet), 사용자가 [위젯 로그아웃]을 누른 사람은 하지 않는다. 안 되면 그 사람은 이번 실행에서 다시 하지 않는다.
     */
    private fun startQuietLogin() {
        val session = WidgetHub.session(this)
        val who = session.gate.quietUser() ?: return
        if (who == quietTried || widgetAuto != WidgetLoginFlow.Step.IDLE || session.loginPending() || session.signedIn()) return
        quietTried = who
        quietLogin = true
        beginUploadLogin()
    }

    /** 웹이 알린 로그인(요청 4992). 문은 바로 닫고, 다른 사람이거나 로그아웃이면 열쇠를 지운다(뒤 스레드, 인터넷 없이도). */
    private fun onWebAccount(value: String, host: String) {
        val app = applicationContext
        val session = WidgetHub.session(app)
        session.gate.web(value, host) { session.userId() }
        if (value == AccountGate.NONE) quietTried = ""
        Thread {
            if (session.settle()) {
                HomeWidgets.signedInChanged(app, session.signedIn())
                runOnUiThread { if (alive) { notifyWidgetStatus(); if (readyReply != null) startQuietLogin() } }
            }
        }.apply { isDaemon = true }.start()
    }

    private fun beginUploadLogin() {
        WidgetHub.session(this).beginLogin()
        uploadLogin = true
        ui.removeCallbacks(widgetTimeout)
        widgetAuto = WidgetLoginFlow.Step.WAITING
        val ready = readyReply
        if (ready != null) askMint(ready)
        if (widgetAuto == WidgetLoginFlow.Step.WAITING) ui.postDelayed(widgetTimeout, READY_WAIT_MS)
    }

    private fun endUploadLogin(ok: Boolean) {
        uploadLogin = false
        if (quietLogin) {
            quietLogin = false
            return
        }
        // 미리 갖추던 중에 up:login이 온 경우: 저절로 만든 것이라는 표시를 지운다.
        if (ok) WidgetHub.session(this).gate.signedIn(quiet = false)
        postUp(BackUploadRules.ackMessage(ok, "login", if (ok) "" else "failed"))
    }

    /** up:login이 받은 봉인을 consume한다(토스트 없음). 되면 멈춰 있던 묶음(로그인 풀림 등)을 다시 건다. */
    private fun finishUploadLogin(handoff: String, verifier: String) {
        val app = applicationContext
        val quiet = quietLogin
        Thread {
            val ok = WidgetHub.session(app).consume(handoff, verifier, quiet) is WidgetSession.Outcome.Ok
            HomeWidgets.signedInChanged(app, WidgetHub.session(app).signedIn())
            if (ok) WidgetGuard.run { BackUpload.resume(app) }
            // 앱을 열 때는 아직 로그인 전이라 건너뛴 얼굴 모으기를 로그인된 뒤 다시 건다(이미 걸려 있으면 그대로).
            if (ok) WidgetGuard.run { PhotoPeople.sync(app) }
            runOnUiThread {
                if (!alive) return@runOnUiThread
                endUploadLogin(ok)
                notifyWidgetStatus()
            }
        }.apply { isDaemon = true }.start()
    }

    /** 웹 프로필의 [위젯 로그아웃] 줄(phone-widget-line.js)과 주고받는다. 허용 Origin 최상위 화면만 이 다리를 본다. */
    private fun onWidgetMessage(data: String, reply: JavaScriptReplyProxy) {
        if (data.startsWith("widget:handoff:")) {
            // 로그인된 웹2 화면이 위젯 전용 새 세션의 봉인을 보냈다. 확인 값(10분·한 번)이 살아 있을 때만 앱이 consume한다.
            val handoff = data.substring("widget:handoff:".length)
            if (widgetAuto == WidgetLoginFlow.Step.MINTING && WidgetRules.isHandoff(handoff)) {
                val verifier = WidgetHub.session(this).takeLogin() ?: return
                onWidgetAuto(WidgetLoginFlow.Event.HANDOFF)
                if (uploadLogin) finishUploadLogin(handoff, verifier) else finishWidgetLogin(handoff, verifier)
            }
            return
        }
        when (data) {
            "widget:ready" -> {
                readyReply = reply
                waitingLink = null // 로그인된 화면이 떴다 = 누른 주소를 이미 열었다
                if (widgetAuto == WidgetLoginFlow.Step.WAITING && WidgetHub.session(this).loginPending()) askMint(reply)
                else startQuietLogin()
                return
            }
            "widget:mint:fail" -> {
                onWidgetAuto(WidgetLoginFlow.Event.MINT_FAILED)
                return
            }
        }
        widgetReply = reply
        when (data) {
            "widget:status" -> notifyWidgetStatus()
            "widget:logout" -> {
                val app = applicationContext
                Thread {
                    WidgetHub.session(app).logout()
                    HomeWidgets.signedInChanged(app, false)
                    runOnUiThread { if (alive) notifyWidgetStatus() }
                }.apply { isDaemon = true }.start()
            }
        }
    }

    /**
     * S73-132: 내 프로필 '폰 사진 찾는 말 만들기' 줄(app/phone-photo-words-line.js)과 주고받는다. 허용 Origin 최상위 화면만 이 다리를 본다.
     * words:state → 상태 글, words:on / words:off → 스위치를 바꾸고 상태 글. 상태 글에는 켬·준비·장수만 있다(사진·낱말 없음).
     */
    private fun onPhotoWordsMessage(data: String, reply: JavaScriptReplyProxy) {
        val on = when (data) {
            "words:state" -> null
            "words:on" -> true
            "words:off" -> false
            else -> return
        }
        val app = applicationContext
        Thread {
            if (on != null && PhotoWords.available) WidgetGuard.run { PhotoWords.setOn(app, on) }
            val text = WidgetGuard.get { PhotoWords.stateMessage(app) } ?: PhotoWordsRules.NONE_MESSAGE
            runOnUiThread {
                if (alive) try {
                    reply.postMessage(text)
                } catch (_: Exception) {
                }
            }
        }.apply { isDaemon = true }.start()
    }

    /** 사진 [사람] 화면이 묻는 '어디까지 훑었나'(요청 #5404). 답에는 장수만 있다(사진·사람·숫자값 없음). */
    private fun onPeopleMessage(reply: JavaScriptReplyProxy) {
        val app = applicationContext
        Thread {
            val text = WidgetGuard.get { PhotoPeople.stateMessage(app) } ?: PhotoPeopleDriveRules.NONE_MESSAGE
            runOnUiThread {
                if (alive) try {
                    reply.postMessage(text)
                } catch (_: Exception) {
                }
            }
        }.apply { isDaemon = true }.start()
    }

    /**
     * EDGRIP2(요청 #4326): 노트 편집기 줄 손잡이 자리(화면 양쪽 끝)를 시스템 뒤로가기 제스처에서 뺀다(View.setSystemGestureExclusionRects, API 29).
     * 웹2 화면이 'gesture:l,t,r,b;…'(CSS px)나 'gesture:clear'를 보낸다. 거르기·시스템 한도(가장자리마다 세로 합 200dp)는 GestureRules.
     */
    private fun onGestureMessage(data: String) {
        val boxes = GestureRules.parse(data, resources.displayMetrics.density, webView.width, webView.height) ?: return
        webView.systemGestureExclusionRects = boxes.map { android.graphics.Rect(it.left, it.top, it.right, it.bottom) }
    }

    /** 폰 첫 화면 아이콘 바꾸기(AppIconRules). 허용 Origin 최상위 화면만 이 다리를 본다. 보던 화면은 그대로 둔다. */
    private fun onAppIconMessage(data: String, reply: JavaScriptReplyProxy) {
        val asked = data == AppIconRules.STATE
        val want = AppIconRules.ask(data)
        val app = applicationContext
        Thread {
            val ok = want != null && WidgetGuard.get { AppIcon.use(app, want) } == true
            if (ok) showIconInRecents()
            val now = if (asked || ok) WidgetGuard.get { AppIcon.now(app) } else null
            runOnUiThread {
                if (!alive) return@runOnUiThread
                // 꾹 눌러 보이는 바로가기는 켜진 아이콘 이름에 붙는다 — 아이콘을 바꾸면 새 이름에 다시 붙인다.
                if (ok) publishVoiceShortcut()
                try {
                    reply.postMessage(if (now != null) AppIconRules.stateMessage(now) else if (asked || want != null) AppIconRules.FAIL else AppIconRules.BAD)
                } catch (_: Exception) {
                }
            }
        }.apply { isDaemon = true }.start()
    }

    /** 최근 앱 목록의 그림(이름은 앱 이름 그대로). 뒤 스레드에서 부른다. */
    private fun showIconInRecents() {
        val icon = WidgetGuard.get { AppIcon.drawable(this) } ?: return
        @Suppress("DEPRECATION")
        runOnUiThread { if (alive) WidgetGuard.run { setTaskDescription(android.app.ActivityManager.TaskDescription(null, icon, 0)) } }
    }

    /**
     * PHOTO-사람 ① 시험판: 내 프로필 '얼굴 묶기 시험' 줄(app/phone-face-probe-line.js)과 주고받는다. 허용 Origin 최상위 화면만 이 다리를 본다.
     * face:state → 상태 글, face:run → 시험 한 번(뒤 스레드, 진행·끝 글을 같은 다리로). 글에는 숫자 요약만 있다(사진·얼굴·숫자값 없음).
     */
    private fun onFaceProbeMessage(data: String, reply: JavaScriptReplyProxy) {
        if (data != "face:state" && data != "face:run") return
        val app = applicationContext
        val tell: (String) -> Unit = { text ->
            runOnUiThread {
                if (alive) try {
                    reply.postMessage(text)
                } catch (_: Exception) {
                }
            }
        }
        Thread {
            if (data == "face:run" && PhotoFaceProbe.available) PhotoFaceProbe.run(app, tell)
            else tell(WidgetGuard.get { PhotoFaceProbe.stateMessage(app) } ?: PhotoFaceRules.NONE_MESSAGE)
        }.apply { isDaemon = true }.start()
    }

    private fun notifyWidgetStatus() {
        val reply = widgetReply ?: return
        val on = WidgetHub.session(this).signedIn()
        try {
            reply.postMessage(if (on) "widget:status:on" else "widget:status:off")
        } catch (_: Exception) {
        }
    }

    /**
     * 공유를 받으면 웹으로 넘긴다. 웹2 화면이 이미 떠 있으면 다시 불러오지 않고 번호만 알리고(arrive — 넣는 곳의 화면으로 옮기는 일은 웹이 한다),
     * 아니면 넣는 곳의 화면 주소(ShellRules.shareHome)로 연다. 로그인 전이면 로그인 뒤 웹이 빈 번호로 다시 묻는다.
     * 뒤로 가기 한 번 = 공유하던 앱: 웹(native-back-guard.js)이 옮겨 온 자리에서 share:back을 보내면 이 앱을 뒤로 보낸다(onShareMessage).
     */
    private fun deliverShare(intent: Intent) {
        val share = ShareIntake.receive(intent, contentResolver, packageName)
        if (share == null) {
            if (!ShellRules.isInternalApp(webView.url)) webView.loadUrl(homeSwitch.open(ShellRules.HOME))
            return
        }
        val target = ShellRules.shareHome(share.id, share.target)
        if (!ShellRules.isInternalApp(webView.url)) {
            load(target, "share")
            return
        }
        webView.evaluateJavascript(ARRIVE_SCRIPT.replace("%ID%", share.id)) { value ->
            if (value != "true") load(target, "share")
        }
    }

    /**
     * APP-폰알림 N4 다리(app/phone-push-settings.js). 허용 Origin 최상위 화면만 이 다리를 본다.
     * push:hello = 지금 상태, push:enable = 이 폰에서 받기(알림 권한 한 번 묻기 + 토큰), push:forget = 이 폰 끊기(토큰 지움).
     * 토큰은 웹 화면에만 넘기고(push:on:<토큰>), 웹 화면이 웹 세션으로 서버에 등록한다. 앱은 서버를 부르지 않는다.
     */
    private fun onPushMessage(data: String, reply: JavaScriptReplyProxy) {
        // APP-알림숫자지우기 ②: 웹2 안에서 알림 자리를 열었다(push:clear:<종류>.<열쇠>) → 그 폰 알림만 지운다. 답은 보내지 않는다.
        PushRules.clearKey(data)?.let {
            PushSetup.clear(this, it)
            return
        }
        val ask = PushRules.ask(data) ?: return
        pushReply = reply
        when (ask) {
            PushRules.Ask.HELLO -> {
                val state = PushSetup.state(this)
                if (state != null) postPush(state) else PushService.token(this) { postPush(PushRules.onMessage(it)) }
            }
            PushRules.Ask.ENABLE -> when {
                !PushSetup.init(this) -> postPush(PushRules.STATE_NONE)
                PushSetup.needsAsk(this) -> try {
                    pushPermission.launch(PushSetup.PERMISSION)
                } catch (_: Exception) {
                    postPush(PushRules.STATE_DENIED)
                }
                !PushSetup.canPost(this) -> postPush(PushRules.STATE_DENIED)
                else -> pushOn()
            }
            PushRules.Ask.FORGET -> {
                PushSetup.setEnabled(this, false)
                PushService.forget(this) { postPush(PushRules.STATE_OFF) }
            }
        }
    }

    private fun pushOn() {
        PushSetup.setEnabled(this, true)
        PushSetup.channels(this)
        PushService.token(this) { postPush(PushRules.onMessage(it)) }
    }

    private fun postPush(message: String) {
        ui.post {
            if (!alive) return@post
            try {
                pushReply?.postMessage(message)
            } catch (_: Exception) {
            }
        }
    }

    /**
     * WIDGET-여러개 ①: 웹2가 떠 있고 쓰기 창 다리가 붙어 있으면 다리로 창만 연다(화면을 다시 불러오지 않아 쓰던 글이 남는다).
     * 아니면 ?write=<종류>로 웹2를 연다. 모르는 종류는 무시한다(보던 화면 그대로, 웹2가 아니면 첫 화면).
     */
    private fun openWrite(kind: WidgetAction?) {
        if (kind == null) {
            if (!ShellRules.isInternalApp(webView.url)) webView.loadUrl(homeSwitch.open(ShellRules.HOME))
            return
        }
        if (!postWrite(WidgetActions.writeMessage(kind))) load(WidgetActions.writeUrl(kind), "widget")
    }

    /**
     * REC-말로남기기: 폰의 받아쓰기 창(안드로이드 음성 인식, 시스템 앱)을 연다. 앱은 소리를 받지 않는다(시스템 창이 듣는다). 이어 듣는 판은 권한 거절·옛 웹일 때만 여기로 온다.
     * 받아쓰기 창이 없는 폰이면 웹에 voice:none을 보내 자판으로 쓰는 같은 창을 열게 한다. 창이 이미 떠 있으면 다시 열지 않는다.
     */
    private fun startVoice(fromWidget: Boolean) {
        if (fromWidget) voiceFromWidget = true
        if (voiceListening) return
        val ask = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, VoiceRules.LANGUAGE)
            .putExtra(RecognizerIntent.EXTRA_PROMPT, VoiceRules.PROMPT)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        try {
            voiceListening = true
            voiceAsk.launch(ask)
        } catch (_: Exception) {
            // 받아쓰기 창이 없는 폰(ActivityNotFoundException) 포함.
            voiceListening = false
            if (voiceLive.fromSystem(VoiceRules.NONE)) return
            voicePending = VoiceRules.NONE
            flushVoice()
        }
    }

    /** 웹2 '말로 남기기' 창(app/voice-write.js)이 보낸 다리 글: 받아쓰기 열기·창 닫음. 다른 값은 무시한다. */
    private fun onVoiceMessage(data: String, reply: JavaScriptReplyProxy) {
        if (BuildConfig.VOICE_LIVE) {
            voiceReply = reply
            // 말로 남기기를 시작하면 말하기 연습이 쥔 마이크를 먼저 놓게 한다.
            if (VoiceRules.listenNumber(data) != null) webMic.onAway()
            if (voiceLive.onMessage(data)) return
        }
        when (data) {
            VoiceRules.LISTEN -> {
                voiceReply = reply
                startVoice(fromWidget = false)
            }
            VoiceRules.DONE -> if (voiceFromWidget) {
                voiceFromWidget = false
                moveTaskToBack(true)
            }
        }
    }

    /** 위젯·바로가기 [말]: 이어 듣는 판은 웹2 창이 듣기를 시작하고(그 창에 상태가 보임), 아니면 시스템 받아쓰기 창. */
    private fun openVoice() {
        voiceFromWidget = true
        if (BuildConfig.VOICE_LIVE) voiceLive.openFromWidget() else startVoice(fromWidget = true)
    }

    /** 받은 글을 웹2 화면에 넘긴다(다리가 아직 없으면 화면이 다리를 붙일 때 다시 부른다). 넘기면 메모리에서 지운다. */
    private fun flushVoice() {
        val message = voicePending ?: return
        if (!VoiceRules.isOutgoing(message)) { voicePending = null; return }
        if (postVoice(message)) voicePending = null
    }

    /** 받아쓰기 다리 글 하나를 웹2 화면(허용 주소, 로그인 화면 아님)에 보낸다. 보냈으면 true. */
    private fun postVoice(message: String): Boolean {
        if (!ShellRules.isInternalApp(webView.url) || ShellRules.isLoginPage(webView.url)) return false
        for (reply in listOfNotNull(voiceReply, writeReply)) {
            try {
                reply.postMessage(message)
                return true
            } catch (_: Exception) {
                if (reply === voiceReply) voiceReply = null else writeReply = null
            }
        }
        return false
    }

    /** REC-말로남기기: 앱 아이콘을 꾹 누르면 보이는 바로가기 '말로 남기기'(위젯 [말]과 같은 길). 실패해도 앱은 그대로 연다. */
    private fun publishVoiceShortcut() {
        try {
            val open = Intent(this, MainActivity::class.java).setAction(WidgetActions.ACTION_VOICE)
            val info = ShortcutInfoCompat.Builder(this, VOICE_SHORTCUT)
                .setShortLabel(VoiceRules.PROMPT)
                .setIcon(IconCompat.createWithResource(this, R.drawable.widget_tile_voice))
                .setIntent(open)
                .build()
            ShortcutManagerCompat.setDynamicShortcuts(this, listOf(info))
        } catch (_: Exception) {
        }
    }

    /** 웹2가 떠 있고 위젯 다리(write:hello)가 붙어 있으면 다리로 보낸다. 보냈으면 true. */
    private fun postWrite(message: String): Boolean {
        val reply = writeReply ?: return false
        if (!ShellRules.isInternalApp(webView.url) || ShellRules.isLoginPage(webView.url)) return false
        return try {
            reply.postMessage(message)
            true
        } catch (_: Exception) {
            writeReply = null
            false
        }
    }

    private fun widgetDay(intent: Intent?): java.time.LocalDate =
        WidgetWeek.parseDay(intent?.getStringExtra(WeekWidget.EXTRA_DAY)) ?: java.time.LocalDate.now(WidgetNow.ZONE)

    /**
     * APP-당겨서새로고침(요청함 10/30 14:07). 손가락을 댈 때마다 끄고(ShellRules.pullOnTouch), 웹2 화면(phone-pull-refresh.js)이
     * 그 손가락에 'pull:on'을 보낼 때만 당기기를 받는다(맨 위·포스트잇 판·열린 창·칸 안 목록·글 쓰는 중은 웹이 끔).
     * 당기면 웹에 KPTUPullRefresh.run()을 묻는다: 저장 안 한 글이 있으면 웹이 먼저 묻고 같은 주소로 다시 연다. 웹2가 아니면 당기기 없음.
     */
    @SuppressLint("ClickableViewAccessibility")
    private fun setUpPullRefresh() {
        refresher.setColorSchemeColors(ContextCompat.getColor(this, R.color.widget_icon))
        refresher.setProgressBackgroundColorSchemeColor(ContextCompat.getColor(this, R.color.widget_tile_bg))
        // APP-다시열림: 맨 위에서 목록을 위로 훑다가 저절로 새로고침되지 않게, 당겨야 하는 거리를 늘린다(기본 약 64dp → PULL_TRIGGER_DP).
        refresher.setDistanceToTriggerSync((PULL_TRIGGER_DP * resources.displayMetrics.density).toInt())
        // NOTE-폴더고른뒤새로고침: 움직이는 순간만 웹 판정으로 막고, 대고 떼는 순간은 늘 받는다(ShellRules.pullBlocked).
        refresher.setOnChildScrollUpCallback { _, _ -> ShellRules.pullBlocked(refresher.moving, pullOn, webView.scrollY, ShellRules.isInternalApp(webView.url)) }
        webView.setOnTouchListener { _, event ->
            if (event.actionMasked == MotionEvent.ACTION_DOWN) pullOn = false
            false
        }
        refresher.setOnRefreshListener {
            if (!ShellRules.isInternalApp(webView.url)) {
                refresher.isRefreshing = false
                return@setOnRefreshListener
            }
            webView.evaluateJavascript(PULL_SCRIPT) { value ->
                refresher.isRefreshing = false
                // 웹 다리가 없는 웹2 화면(옛 판·불러오는 중)은 같은 주소를 그대로 다시 연다. 'cancel'이면(글을 버리지 않음) 그대로 둔다.
                if (value != "\"reload\"" && value != "\"cancel\"") {
                    ReopenBook.log.expect("pull", System.currentTimeMillis())
                    webView.reload()
                }
            }
        }
    }

    /**
     * PHOTO-출처 ①: 사진 메뉴 '폰 사진' 다리. hello = 지금 접근 상태(+열쇠), ask = 처음 한 번 '사진 접근 허용'(14+는 부분 허용 포함),
     * trash:<번호들> = 폰 휴지통으로(안드로이드 11+, 시스템 확인 창). 목록·그림은 __phone 가로채기(PhoneMedia.serve)로만 준다.
     */
    private fun onPhotoMessage(data: String, reply: JavaScriptReplyProxy) {
        // S70-45: 플레이 판은 사진 권한이 없다(PHONE_GALLERY=false). 어떤 photos: 요청에도 '이 판에는 폰 사진 없음' 상태만 답해 웹이 '폰 사진'을 그리지 않게 한다.
        if (!BuildConfig.PHONE_GALLERY) {
            photoReply = reply
            postPhotos(PhoneMedia.stateMessage(this))
            return
        }
        if (data.startsWith("photos:meta:")) {
            photoReply = reply
            onMetaMessage(data)
            return
        }
        if (data.startsWith("photos:edit:") || data.startsWith("photos:save:")) {
            photoReply = reply
            val e = PhotoEditRules.message(data)
            if (e is PhotoEditRules.Message.Edit) startEdit(e.target)
            else if (e != null) onSaveMessage(e)
            else if (data.startsWith("photos:edit:")) postPhotos(PhotoEditRules.editedMessage(false, error = "failed"))
            else {
                saveCancel()
                postPhotos(PhotoEditRules.saveMessage(false, "part", error = "bad"))
            }
            return
        }
        val pick = PhotoPickRules.message(data)
        if (pick != null) {
            photoReply = reply
            startPick(pick)
            return
        }
        if (data == PhotoPlacesRules.READ) {
            photoReply = reply
            startPlaces()
            return
        }
        val text = PhotoTextRules.message(data)
        if (text != null) {
            photoReply = reply
            startText(text)
            return
        }
        val m = PhoneMediaRules.message(data) ?: return
        photoReply = reply
        when (m) {
            PhoneMediaRules.Message.Hello -> postPhotos(PhoneMedia.stateMessage(this))
            PhoneMediaRules.Message.Ask -> try {
                photoPermissions.launch(PhoneMediaRules.permissionsToAsk(Build.VERSION.SDK_INT).toTypedArray())
            } catch (_: Exception) {
                postPhotos(PhoneMedia.stateMessage(this))
            }
            PhoneMediaRules.Message.Manage -> try {
                if (Build.VERSION.SDK_INT >= 31) {
                    startActivity(android.content.Intent(android.provider.Settings.ACTION_REQUEST_MANAGE_MEDIA, android.net.Uri.parse("package:$packageName")))
                }
            } catch (_: Exception) {
                postPhotos(PhoneMedia.stateMessage(this))
            }
            is PhoneMediaRules.Message.Op -> startFolderOp(m.op)
            is PhoneMediaRules.Message.Trash -> {
                if (Build.VERSION.SDK_INT < 30) {
                    postPhotos(PhoneMediaRules.trashedMessage(false, 0, "old"))
                    return
                }
                try {
                    val uris = PhoneMedia.trashUris(this, m.ids)
                    if (uris.isEmpty()) {
                        postPhotos(PhoneMediaRules.trashedMessage(false, 0, "none"))
                        return
                    }
                    trashCount = uris.size
                    val sender = android.provider.MediaStore.createTrashRequest(contentResolver, uris, true).intentSender
                    photoTrash.launch(androidx.activity.result.IntentSenderRequest.Builder(sender).build())
                } catch (_: Exception) {
                    trashCount = 0
                    postPhotos(PhoneMediaRules.trashedMessage(false, 0, "failed"))
                }
            }
        }
    }

    /** PHOTO-더하기 ⑤ 사진 속 글자 꺼내기: 한 번에 한 장(읽는 중이면 busy). 사진·글은 이 폰 안에서만 오가고 로그를 남기지 않는다. */
    private val textBusy = java.util.concurrent.atomic.AtomicBoolean(false)

    private fun startText(m: PhotoTextRules.Message) {
        if (m is PhotoTextRules.Message.Bad) {
            postPhotos(PhotoTextRules.doneMessage(m.n, false, error = m.error))
            return
        }
        if (!PhotoText.AVAILABLE || !textBusy.compareAndSet(false, true)) {
            postPhotos(PhotoTextRules.doneMessage(m.n, false, error = if (PhotoText.AVAILABLE) "busy" else "failed"))
            return
        }
        val app = applicationContext
        Thread {
            val done = try {
                val media = (m as? PhotoTextRules.Message.Id)?.let { PhoneMedia.shareMedia(app, it.id) }
                val bytes = (m as? PhotoTextRules.Message.Data)?.let { PhotoTextRules.bytes(it.base64) }
                when {
                    m is PhotoTextRules.Message.Id && (media == null || media.video) -> PhotoTextRules.doneMessage(m.n, false, error = "none")
                    m is PhotoTextRules.Message.Data && bytes == null -> PhotoTextRules.doneMessage(m.n, false, error = "failed")
                    else -> PhotoTextRules.doneMessage(m.n, true, PhotoText.read(app, media?.let(PhoneMedia::uriOf), bytes))
                }
            } catch (e: Throwable) {
                PhotoTextRules.doneMessage(m.n, false, error = "failed")
            } finally {
                textBusy.set(false)
            }
            ui.post { if (alive) postPhotos(done) }
        }.start()
    }

    /** PHOTOPICK: 사진 선택기 열기. 접근 허용이 없으면 none(웹은 예전 파일 고르기 길로), 고르는 중이면 busy. */
    private fun startPick(m: PhotoPickRules.Message) {
        if (m !is PhotoPickRules.Message.Start) {
            postPhotos(PhotoPickRules.pickedMessage(false, error = "bad"))
            return
        }
        if (pickWant != null) {
            postPhotos(PhotoPickRules.pickedMessage(false, error = "busy"))
            return
        }
        if (PhoneMedia.access(this) == PhoneMediaRules.Access.NONE) {
            postPhotos(PhotoPickRules.pickedMessage(false, error = "none"))
            return
        }
        val type = if (m.pick.video) ActivityResultContracts.PickVisualMedia.ImageAndVideo else ActivityResultContracts.PickVisualMedia.ImageOnly
        try {
            pickWant = m.pick
            photoPick.launch(androidx.activity.result.PickVisualMediaRequest.Builder().setMediaType(type).build())
        } catch (_: Exception) {
            pickWant = null
            postPhotos(PhotoPickRules.pickedMessage(false, error = "failed"))
        }
    }

    /** PHOTO-갤러리편집: 편집할 사진을 찾아(방금 받은 사진이면 그것) 편집기를 연다. 없으면 none(웹이 원본 받기를 묻는다). */
    private fun startEdit(target: PhotoEditRules.Target) {
        if (editGen != EDIT_IDLE) {
            postPhotos(PhotoEditRules.editedMessage(false, error = "busy"))
            return
        }
        val saved = savedPhoto
        if (target is PhotoEditRules.Target.Id && saved != null && saved.first == target.id) {
            launchEdit(saved.second.uri, saved.second.mime)
            return
        }
        val app = applicationContext
        Thread {
            val m = PhoneMedia.editTarget(app, target)
            ui.post {
                if (!alive) return@post
                if (m == null) postPhotos(PhotoEditRules.editedMessage(false, error = "none"))
                else launchEdit(PhoneMedia.uriOf(m), m.mime)
            }
        }.start()
    }

    private fun launchEdit(uri: Uri, mime: String) {
        val type = if (mime.startsWith("image/")) mime else "image/*"
        // 이 사진의 공개 ACTION_EDIT를 받는 앱 패키지(패키지 지정 없이 물어 삼성 편집기·갤러리가 있는지 본다).
        val editPkgs = try {
            packageManager.queryIntentActivities(Intent(PhotoEditRules.ACTION_EDIT).setDataAndType(uri, type), 0)
                .mapNotNull { it.activityInfo?.packageName }.toSet()
        } catch (_: Exception) {
            emptySet()
        }
        val galleryView = try {
            packageManager.queryIntentActivities(Intent(Intent.ACTION_VIEW).setDataAndType(uri, type).setPackage(PhotoEditRules.SAMSUNG_GALLERY), 0).isNotEmpty()
        } catch (_: Exception) {
            false
        }
        val canWrite = checkCallingOrSelfUriPermission(uri, Intent.FLAG_GRANT_WRITE_URI_PERMISSION) == PackageManager.PERMISSION_GRANTED
        fun intentOf(plan: PhotoEditRules.Plan): Intent {
            val edit = Intent(plan.action).setDataAndType(uri, plan.mime).addFlags(plan.flags)
            edit.clipData = android.content.ClipData.newRawUri("", uri)
            plan.pkg?.let { edit.setPackage(it) }
            return if (plan.chooser) Intent.createChooser(edit, "수정할 앱").addFlags(plan.flags) else edit
        }
        editGen = PhoneMedia.generation(this).let { if (it == EDIT_IDLE) -1L else it }
        editReturned = false
        for (write in if (canWrite) listOf(true, false) else listOf(false)) {
            val plan = PhotoEditRules.plan(uri.toString(), type, editPkgs, galleryView, write) ?: break
            try {
                photoEdit.launch(intentOf(plan))
                return
            } catch (_: SecurityException) {
                // 쓰기 허락을 넘길 수 없으면 읽기만으로 한 번 더(갤러리는 제 권한으로 저장).
            } catch (_: ActivityNotFoundException) {
                break
            } catch (_: Exception) {
                break
            }
        }
        editGen = EDIT_IDLE
        postPhotos(PhotoEditRules.editedMessage(false, error = "noapp"))
    }

    /** 폰에 없는 사진 받기(시작·조각·끝·취소). 쓰기는 saveWorker에서 차례대로, 답은 화면 줄에서. 사진 이름·내용은 로그에 쓰지 않는다. */
    private fun onSaveMessage(m: PhotoEditRules.Message) {
        val app = applicationContext
        fun answer(text: String) = ui.post { if (alive) postPhotos(text) }
        when (m) {
            is PhotoEditRules.Message.Begin -> saveWorker.execute {
                photoSave?.let { PhoneMedia.saveDrop(app, it) }
                photoSave = null
                try {
                    photoSave = PhoneMedia.saveBegin(app, m)
                    answer(PhotoEditRules.saveMessage(true, "begin"))
                } catch (e: Exception) {
                    PhoneMedia.logEdit("save-begin", e)
                    answer(PhotoEditRules.saveMessage(false, "begin", error = "failed"))
                }
            }
            is PhotoEditRules.Message.Part -> saveWorker.execute {
                val save = photoSave
                val ok = save != null && try {
                    PhoneMedia.saveWrite(save, java.util.Base64.getDecoder().decode(m.base64))
                } catch (e: Exception) {
                    PhoneMedia.logEdit("save-part", e)
                    false
                }
                if (!ok) {
                    save?.let { PhoneMedia.saveDrop(app, it) }
                    photoSave = null
                }
                answer(PhotoEditRules.saveMessage(ok, "part", save?.rules?.got ?: 0, error = if (ok) "" else "failed"))
            }
            PhotoEditRules.Message.End -> saveWorker.execute {
                val save = photoSave
                photoSave = null
                val id = try {
                    save?.let { PhoneMedia.saveEnd(app, it) }
                } catch (e: Exception) {
                    PhoneMedia.logEdit("save-end", e)
                    save?.let { PhoneMedia.saveDrop(app, it) }
                    null
                }
                if (id != null && save != null) ui.post { savedPhoto = id to save }
                answer(PhotoEditRules.saveMessage(id != null, "end", save?.rules?.got ?: 0, id, if (id != null) "" else "failed"))
            }
            PhotoEditRules.Message.Cancel -> saveCancel()
            is PhotoEditRules.Message.Edit -> Unit
        }
    }

    private fun saveCancel() {
        val app = applicationContext
        try {
            saveWorker.execute {
                photoSave?.let { PhoneMedia.saveDrop(app, it) }
                photoSave = null
            }
        } catch (_: Exception) {
        }
    }

    /** S48-60 PHOTO-정보고치기: 읽기(위치 허락 한 번 묻고) · 쓰기(수정 허락 창 한 번). */
    private fun onMetaMessage(data: String) {
        when (val m = PhotoMetaRules.message(data)) {
            is PhotoMetaRules.Message.Read -> {
                if (PhoneMedia.access(this) == PhoneMediaRules.Access.NONE) {
                    postPhotos(PhotoMetaRules.metaMessage(false, emptyList(), "none"))
                } else if (!PhotoMeta.locationAllowed(this) && metaRead == null) {
                    metaRead = m.ids
                    try {
                        metaLocation.launch(android.Manifest.permission.ACCESS_MEDIA_LOCATION)
                    } catch (_: Exception) {
                        metaRead = null
                        readMeta(m.ids)
                    }
                } else readMeta(m.ids)
            }
            is PhotoMetaRules.Message.Write -> startMetaWrite(m.changes)
            else -> postPhotos(PhotoMetaRules.doneMessage(false, 0, error = "bad"))
        }
    }

    private fun startPlaces() {
        if (!PhotoPlaces.available || PhoneMedia.access(this) == PhoneMediaRules.Access.NONE || PhotoMeta.locationAllowed(this)) return readPlaces()
        try {
            placesLocation.launch(android.Manifest.permission.ACCESS_MEDIA_LOCATION)
        } catch (_: Exception) {
            readPlaces()
        }
    }

    private fun readPlaces() {
        if (!PhotoPlaces.ready(this)) {
            postPhotos(PhotoPlacesRules.sayMessage(PhotoMeta.locationAllowed(this), false, 0, 0))
            return
        }
        val activity = java.lang.ref.WeakReference(this)
        PhotoPlaces.readNow(applicationContext) { text ->
            activity.get()?.let { a -> a.ui.post { if (a.alive) a.postPhotos(text) } }
        }
    }

    private fun readMeta(ids: List<Long>) {
        val app = applicationContext
        Thread {
            val text = try {
                PhotoMetaRules.metaMessage(true, PhotoMeta.read(app, ids))
            } catch (_: Exception) {
                PhotoMetaRules.metaMessage(false, emptyList(), "failed")
            }
            ui.post { if (alive) postPhotos(text) }
        }.start()
    }

    private fun startMetaWrite(changes: List<PhotoMetaRules.Change>) {
        if (Build.VERSION.SDK_INT < 30) {
            postPhotos(PhotoMetaRules.doneMessage(false, 0, error = "old"))
            return
        }
        if (metaChanges != null) {
            postPhotos(PhotoMetaRules.doneMessage(false, 0, error = "busy"))
            return
        }
        try {
            val list = PhotoMeta.targets(this, changes.map { it.id }).filter { PhotoMetaRules.canWrite(it.mime, it.video) }
            if (list.isEmpty()) {
                postPhotos(PhotoMetaRules.doneMessage(false, 0, changes.map { it.id }, "none"))
                return
            }
            val sender = android.provider.MediaStore.createWriteRequest(contentResolver, list.map(PhoneMedia::uriOf)).intentSender
            metaChanges = changes
            metaList = list
            metaWrite.launch(androidx.activity.result.IntentSenderRequest.Builder(sender).build())
        } catch (_: Exception) {
            metaChanges = null
            metaList = emptyList()
            postPhotos(PhotoMetaRules.doneMessage(false, 0, error = "failed"))
        }
    }

    /** PHOTO-폴더스위치: 폴더 바꾸기 시작. 안드로이드 11+만. 바꿀 사진이 없으면 바로 답한다. */
    private fun startFolderOp(op: PhoneMediaRules.FolderOp) {
        if (Build.VERSION.SDK_INT < 30) {
            postPhotos(PhoneMediaRules.doneMessage(false, 0, "old"))
            return
        }
        if (folderOp != null) {
            postPhotos(PhoneMediaRules.doneMessage(false, 0, "busy"))
            return
        }
        try {
            val list = PhoneMedia.opTargets(this, op)
            if (list.isEmpty()) {
                postPhotos(PhoneMediaRules.doneMessage(false, 0, "none"))
                return
            }
            val uris = list.map(PhoneMedia::uriOf)
            val sender = if (op is PhoneMediaRules.FolderOp.TrashFolder) {
                android.provider.MediaStore.createTrashRequest(contentResolver, uris, true).intentSender
            } else {
                android.provider.MediaStore.createWriteRequest(contentResolver, uris).intentSender
            }
            folderOp = op
            folderOpList = list
            photoWrite.launch(androidx.activity.result.IntentSenderRequest.Builder(sender).build())
        } catch (_: Exception) {
            folderOp = null
            folderOpList = emptyList()
            postPhotos(PhoneMediaRules.doneMessage(false, 0, "failed"))
        }
    }

    /**
     * PHOTO-폰앱공유(0.4.7): 웹2 [공유] → 안드로이드 공유 창. 폰 사진은 그 파일 그대로(MediaStore URI), 원드라이브·드라이브는
     * 웹이 받은 그림 바이트를 앱 캐시에 써서 FileProvider URI로. 규칙은 ShareOutRules, 파일은 ShareOut. 이름·내용은 로그에 쓰지 않는다.
     */
    private fun onShareOutMessage(data: String, reply: JavaScriptReplyProxy) {
        outReply = reply
        val m = ShareOutRules.message(data)
        if (m == null) {
            postOut(ShareOutRules.ackMessage(false, "bad", "bad"))
            return
        }
        val app = applicationContext
        fun answer(text: String) = ui.post { if (alive) postOut(text) }
        when (m) {
            ShareOutRules.Message.Hello -> postOut(ShareOutRules.STATE)
            is ShareOutRules.Message.Start -> saveWorker.execute {
                outBatch?.let { ShareOut.drop(it) }
                outBatch = try { ShareOut.start(app, m.count) } catch (_: Exception) { null }
                answer(ShareOutRules.ackMessage(outBatch != null, "start", if (outBatch != null) "" else "failed"))
            }
            is ShareOutRules.Message.Phone -> saveWorker.execute {
                val b = outBatch
                val ok = b != null && ShareOut.addPhone(app, b, m.id)
                answer(ShareOutRules.ackMessage(ok, "phone", if (ok) "" else "none"))
            }
            is ShareOutRules.Message.Begin -> saveWorker.execute {
                val b = outBatch
                val ok = b != null && ShareOut.begin(b, m)
                answer(ShareOutRules.ackMessage(ok, "begin", if (ok) "" else "failed"))
            }
            is ShareOutRules.Message.Part -> saveWorker.execute {
                val b = outBatch
                val ok = b != null && try {
                    ShareOut.part(b, java.util.Base64.getDecoder().decode(m.base64))
                } catch (_: Exception) {
                    false
                }
                if (!ok && b != null) ShareOut.drop(b)
                answer(ShareOutRules.ackMessage(ok, "part", if (ok) "" else "failed"))
            }
            ShareOutRules.Message.End -> saveWorker.execute {
                val b = outBatch
                val ok = b != null && try { ShareOut.end(app, b) } catch (_: Exception) { false }
                answer(ShareOutRules.ackMessage(ok, "end", if (ok) "" else "failed"))
            }
            ShareOutRules.Message.Go -> saveWorker.execute {
                val b = outBatch
                outBatch = null
                val intent = b?.let { try { ShareOut.chooser(it) } catch (_: Exception) { null } }
                ui.post {
                    if (!alive) return@post
                    if (intent == null) {
                        postOut(ShareOutRules.sentMessage(false, "none"))
                        return@post
                    }
                    try {
                        startActivity(intent)
                        postOut(ShareOutRules.sentMessage(true))
                    } catch (_: ActivityNotFoundException) {
                        postOut(ShareOutRules.sentMessage(false, "noapp"))
                    } catch (_: Exception) {
                        postOut(ShareOutRules.sentMessage(false, "failed"))
                    }
                }
            }
            ShareOutRules.Message.Clip -> saveWorker.execute {
                val b = outBatch
                outBatch = null
                val clip = b?.let { try { ShareOut.clip(it, contentResolver) } catch (_: Exception) { null } }
                ui.post {
                    if (!alive) return@post
                    if (clip == null) {
                        postOut(ShareOutRules.sentMessage(false, "none"))
                        return@post
                    }
                    try {
                        (getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager).setPrimaryClip(clip)
                        postOut(ShareOutRules.sentMessage(true))
                    } catch (_: Exception) {
                        postOut(ShareOutRules.sentMessage(false, "failed"))
                    }
                }
            }
            // S73-138: 글자 공유(기사 제목+주소·노트 본문) — 묶음·파일 없이 바로 안드로이드 공유 창(text/plain). 글은 로그에 쓰지 않는다.
            is ShareOutRules.Message.Text -> ui.post {
                if (!alive) return@post
                val send = Intent(ShareOutRules.SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, m.text)
                if (m.title.isNotEmpty()) send.putExtra(Intent.EXTRA_SUBJECT, m.title).putExtra(Intent.EXTRA_TITLE, m.title)
                try {
                    startActivity(Intent.createChooser(send, null))
                    postOut(ShareOutRules.sentMessage(true))
                } catch (_: ActivityNotFoundException) {
                    postOut(ShareOutRules.sentMessage(false, "noapp"))
                } catch (_: Exception) {
                    postOut(ShareOutRules.sentMessage(false, "failed"))
                }
            }
            ShareOutRules.Message.Cancel -> saveWorker.execute {
                outBatch?.let { ShareOut.drop(it) }
                outBatch = null
            }
        }
    }

    private fun postOut(message: String) {
        val reply = outReply ?: return
        try {
            reply.postMessage(message)
        } catch (_: Exception) {
            outReply = null
        }
    }

    /**
     * APP-뒤에서올리기 1단계(설계 docs/design/phone-widget-auth.md 16절): 웹 화면이 고른 사진·파일을 앱에 넘기는 다리(up:*).
     * 조각은 앱 전용·백업 제외 폴더(back-upload/<묶음>)에만 쓰고, up:go에서 묶음을 닫아 BackUploadWorker(WorkManager)에 맡긴다.
     * 넘겨받는 것은 파일 바이트·대상 id·사진 칸뿐이다(토큰·로그인 정보는 받지도 주지도 않는다). 규칙은 BackUploadRules(JVM 시험).
     * 위젯 로그인이 없으면 up:state on:false · up:start 거절(off) → 웹이 지금 길(화면 안 올리기)로 올린다. 이름·내용은 로그에 쓰지 않는다.
     */
    private fun onUploadMessage(data: String, reply: JavaScriptReplyProxy) {
        upReply = reply
        val m = BackUploadRules.message(data)
        if (m == null) {
            postUp(BackUploadRules.ackMessage(false, "bad", "bad"))
            return
        }
        val app = applicationContext
        fun answer(text: String) = ui.post { if (alive) postUp(text) }
        fun dropIntake() {
            upIntake?.let { b -> WidgetGuard.run { BackUpload.store(app).drop(b.batch) } }
            upIntake = null
        }
        when (m) {
            BackUploadRules.Message.Hello -> saveWorker.execute {
                val on = BackUpload.signedIn(app)
                val store = WidgetGuard.get { BackUpload.store(app) }
                // 3일 지난 묶음·받다 만 묶음을 치우고, 멈춰 있던 묶음은 다시 건다(위젯 로그인이 있을 때만).
                WidgetGuard.run { store?.sweep(upIntake?.batch) }
                if (on) WidgetGuard.run { BackUpload.resume(app) }
                answer(BackUploadRules.stateMessage(on, WidgetGuard.get { BackUpload.myStore(app) }, down = WidgetGuard.get { BackUpload.myDownStore(app) }, put = WidgetGuard.get { BackUpload.myPutStore(app) }))
            }
            is BackUploadRules.Message.Start -> saveWorker.execute {
                dropIntake()
                val on = BackUpload.signedIn(app)
                val id = if (!on) null else WidgetGuard.get {
                    val store = BackUpload.store(app)
                    store.sweep(null)
                    store.create()
                }
                if (id != null) upIntake = BackUploadRules.Intake(id, m.target, m.count)
                answer(BackUploadRules.ackMessage(id != null, "start", if (id != null) "" else if (on) "failed" else "off", id))
            }
            is BackUploadRules.Message.Begin -> saveWorker.execute {
                val b = upIntake
                val room = BackUpload.roomFor(app, m.size)
                val ok = b != null && room && WidgetGuard.get {
                    val e = b.begin(m) ?: return@get false
                    BackUpload.store(app).begin(b.batch, e.index)
                    true
                } == true
                if (!ok) dropIntake()
                answer(BackUploadRules.ackMessage(ok, "begin", if (ok) "" else if (b != null && !room) "space" else "failed"))
            }
            is BackUploadRules.Message.Part -> saveWorker.execute {
                val b = upIntake
                val e = b?.current
                val ok = b != null && e != null && WidgetGuard.get {
                    val bytes = java.util.Base64.getDecoder().decode(m.base64)
                    if (!b.part(bytes.size)) return@get false
                    BackUpload.store(app).part(b.batch, e.index, bytes)
                    true
                } == true
                if (!ok) dropIntake()
                answer(BackUploadRules.ackMessage(ok, "part", if (ok) "" else "failed"))
            }
            BackUploadRules.Message.End -> saveWorker.execute {
                val b = upIntake
                val size = b?.currentSize ?: 0L
                val e = b?.end()
                val ok = b != null && e != null && WidgetGuard.get { BackUpload.store(app).end(b.batch, e.index, size) } == true
                if (!ok) dropIntake()
                answer(BackUploadRules.ackMessage(ok, "end", if (ok) "" else "failed"))
            }
            BackUploadRules.Message.Go -> saveWorker.execute {
                val b = upIntake
                val ok = b != null && b.ready && WidgetGuard.run {
                    BackUpload.store(app).seal(b.batch, b.target, b.entries)
                    BackUpload.start(app, b.batch)
                }
                if (ok) upIntake = null else dropIntake()
                answer(BackUploadRules.ackMessage(ok, "go", if (ok) "" else "failed", if (ok) b?.batch else null))
                if (ok && b != null) WidgetGuard.get { BackUploadRules.jobMessage(BackUpload.store(app), b.batch) }?.let(::answer)
            }
            BackUploadRules.Message.Login -> startUploadLogin()
            BackUploadRules.Message.Cancel -> saveWorker.execute { dropIntake() }
            is BackUploadRules.Message.Seen -> saveWorker.execute { WidgetGuard.run { BackUpload.store(app).seen(m.batch) } }
            // APP-뒤에서받기 ①(요청 #4226): 클라우드 → 폰 받기 묶음을 적고 같은 Worker에 맡긴다. 파일 접근 허용·위젯 로그인이 없으면 거절(웹이 지금 길로).
            is BackUploadRules.Message.Down -> saveWorker.execute {
                val on = BackUpload.signedIn(app)
                val id = if (!on || !PhoneFiles.granted()) null else WidgetGuard.get {
                    val store = BackUpload.downStore(app)
                    store.sweep().let { gone -> BackDownFiles.dropTemps(gone) }
                    store.create(m.job).also { BackUpload.start(app, it, BackDownRules.KIND) }
                }
                answer(BackUploadRules.ackMessage(id != null, "down", if (id != null) "" else if (!on) "off" else if (!PhoneFiles.granted()) "permission" else "failed", id))
                if (id != null) WidgetGuard.get { BackDownRules.jobMessage(BackUpload.downStore(app), id) }?.let(::answer)
            }
            is BackUploadRules.Message.DownSeen -> saveWorker.execute { WidgetGuard.run { BackUpload.downStore(app).seen(m.batch) } }
            // APP-뒤에서올리기 ②(요청 #4226 ②): 이 폰 → 클라우드 올리기 묶음을 적고 같은 Worker에 맡긴다. 파일 접근 허용·위젯 로그인이 없으면 거절(웹이 지금 길로).
            is BackUploadRules.Message.Put -> saveWorker.execute {
                val on = BackUpload.signedIn(app)
                val id = if (!on || !PhoneFiles.granted()) null else WidgetGuard.get {
                    val store = BackUpload.putStore(app)
                    store.sweep()
                    store.create(m.job).also { BackUpload.start(app, it, BackPutRules.KIND) }
                }
                answer(BackUploadRules.ackMessage(id != null, "put", if (id != null) "" else if (!on) "off" else if (!PhoneFiles.granted()) "permission" else "failed", id))
                if (id != null) WidgetGuard.get { BackPutRules.jobMessage(BackUpload.putStore(app), id) }?.let(::answer)
            }
            is BackUploadRules.Message.PutSeen -> saveWorker.execute { WidgetGuard.run { BackUpload.putStore(app).seen(m.batch) } }
        }
    }

    private fun postUp(message: String) {
        val reply = upReply ?: return
        try {
            reply.postMessage(message)
        } catch (_: Exception) {
            upReply = null
        }
    }

    /**
     * FILES-통합 3단계(S49-51, 사용자 결정 H-1): [파일] '이 폰' 다리. hello = 지금 상태(켜져 있으면 열쇠), ask = 설정 '모든 파일 접근 허용' 화면.
     * 목록·원본·작은 그림은 __phone/<열쇠>/files/ 가로채기(PhoneFiles.serve)로만 준다. 이 판은 읽기만.
     */
    private fun onPhoneFilesMessage(data: String, reply: JavaScriptReplyProxy) {
        // 3-③ 쓰기(사람이 누른 것만 confirm:true): 새 폴더·이름·휴지통·클라우드 → 폰 받기. 모양이 틀리면 거절 한 줄.
        if (data.startsWith("pfiles:op:") || data.startsWith("pfiles:save:")) {
            filesReply = reply
            val w = PhoneFilesRules.write(data)
            if (w == null) {
                if (data.startsWith("pfiles:save:")) {
                    PhoneFilesWrite.worker.execute { PhoneFilesWrite.drop() }
                    postFiles(PhoneFilesRules.saveMessage(false, "part", error = "bad"))
                } else postFiles(PhoneFilesRules.doneMessage(false, "op", error = "bad"))
                return
            }
            onPhoneFilesWrite(w)
            return
        }
        val m = PhoneFilesRules.message(data) ?: return
        filesReply = reply
        when (m) {
            PhoneFilesRules.Message.Hello -> {
                postFiles(PhoneFiles.stateMessage())
                // PHONE-폴더휴지통: 파일 화면을 열 때 30일 지난 앱 휴지통 칸을 비운다.
                val app = applicationContext
                PhoneFilesWrite.worker.execute { PhoneFilesWrite.sweep(app) }
            }
            PhoneFilesRules.Message.TrashList -> {
                val app = applicationContext
                PhoneFilesWrite.worker.execute {
                    val text = try { PhoneFilesWrite.trashList(app) } catch (e: Exception) {
                        PhoneFilesWrite.log("apptrash-list", e)
                        PhoneAppTrash.listMessage(emptyList(), System.currentTimeMillis())
                    }
                    ui.post { if (alive) postFiles(text) }
                }
            }
            PhoneFilesRules.Message.Ask -> {
                if (!PhoneFiles.can()) {
                    postFiles(PhoneFiles.stateMessage())
                    return
                }
                try {
                    startActivity(Intent(android.provider.Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:$packageName")))
                } catch (_: Exception) {
                    try {
                        startActivity(Intent(android.provider.Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION))
                    } catch (_: Exception) {
                        postFiles(PhoneFiles.stateMessage())
                    }
                }
            }
        }
    }

    private fun onPhoneFilesWrite(w: PhoneFilesRules.Write) {
        val app = applicationContext
        fun answer(text: String) = ui.post { if (alive) postFiles(text) }
        fun code(e: Exception, stage: String): String {
            if (e is PhoneFilesWrite.Failed) return e.code
            PhoneFilesWrite.log(stage, e)
            return if (e is SecurityException) "permission" else "write"
        }
        PhoneFilesWrite.worker.execute {
            when (w) {
                is PhoneFilesRules.Write.Mkdir -> answer(try {
                    PhoneFilesRules.doneMessage(true, "mkdir", PhoneFilesWrite.mkdir(app, w), 1)
                } catch (e: Exception) {
                    PhoneFilesRules.doneMessage(false, "mkdir", error = code(e, "mkdir"))
                })
                is PhoneFilesRules.Write.Rename -> answer(try {
                    PhoneFilesRules.doneMessage(true, "rename", PhoneFilesWrite.rename(app, w), 1)
                } catch (e: Exception) {
                    PhoneFilesRules.doneMessage(false, "rename", error = code(e, "rename"))
                })
                is PhoneFilesRules.Write.Move -> answer(try {
                    PhoneFilesRules.doneMessage(true, "move", PhoneFilesWrite.move(app, w), 1)
                } catch (e: Exception) {
                    PhoneFilesRules.doneMessage(false, "move", error = code(e, "move"))
                })
                is PhoneFilesRules.Write.Rmdir -> answer(try {
                    val (gone, why) = PhoneFilesWrite.rmdir(w)
                    PhoneFilesRules.doneMessage(gone > 0, "rmdir", count = gone, error = if (gone > 0) why else why.ifEmpty { "write" })
                } catch (e: Exception) {
                    PhoneFilesRules.doneMessage(false, "rmdir", error = code(e, "rmdir"))
                })
                is PhoneFilesRules.Write.AppTrash -> answer(try {
                    val (ids, why) = PhoneFilesWrite.appTrash(app, w)
                    PhoneFilesRules.doneMessage(ids.isNotEmpty(), "apptrash", count = ids.size, error = if (ids.isNotEmpty()) why else why.ifEmpty { "write" }, ids = ids)
                } catch (e: Exception) {
                    PhoneFilesRules.doneMessage(false, "apptrash", error = code(e, "apptrash"), ids = emptyList())
                })
                is PhoneFilesRules.Write.Restore -> answer(try {
                    val (paths, why) = PhoneFilesWrite.restore(app, w)
                    PhoneFilesRules.doneMessage(paths.isNotEmpty(), "restore", paths.firstOrNull(), paths.size, if (paths.isNotEmpty()) why else why.ifEmpty { "write" })
                } catch (e: Exception) {
                    PhoneFilesRules.doneMessage(false, "restore", error = code(e, "restore"))
                })
                is PhoneFilesRules.Write.Purge -> answer(try {
                    val (n, why) = PhoneFilesWrite.purge(app, w)
                    PhoneFilesRules.doneMessage(n > 0 || (w.all && why.isEmpty()), "purge", count = n, error = why)
                } catch (e: Exception) {
                    PhoneFilesRules.doneMessage(false, "purge", error = code(e, "purge"))
                })
                is PhoneFilesRules.Write.Trash -> try {
                    if (Build.VERSION.SDK_INT < 30) throw PhoneFilesWrite.Failed("unsupported")
                    val plan = PhoneFilesWrite.trashPlan(app, w)
                    if (plan.media.isEmpty() && plan.app.isEmpty()) throw PhoneFilesWrite.Failed("not_found")
                    ui.post {
                        if (plan.media.isEmpty()) {
                            filesTrashRest(plan, 0)
                            return@post
                        }
                        try {
                            filesTrashPlan = plan
                            val sender = android.provider.MediaStore.createTrashRequest(contentResolver, plan.media, true).intentSender
                            filesTrash.launch(androidx.activity.result.IntentSenderRequest.Builder(sender).build())
                        } catch (e: Exception) {
                            filesTrashPlan = null
                            PhoneFilesWrite.log("trash", e)
                            postFiles(PhoneFilesRules.doneMessage(false, "trash", error = "write"))
                        }
                    }
                } catch (e: Exception) {
                    answer(PhoneFilesRules.doneMessage(false, "trash", error = code(e, "trash")))
                }
                is PhoneFilesRules.Write.Begin -> answer(try {
                    PhoneFilesWrite.begin(w)
                    PhoneFilesRules.saveMessage(true, "begin")
                } catch (e: Exception) {
                    PhoneFilesWrite.drop()
                    PhoneFilesRules.saveMessage(false, "begin", error = code(e, "save-begin"))
                })
                is PhoneFilesRules.Write.Part -> answer(try {
                    PhoneFilesRules.saveMessage(true, "part", PhoneFilesWrite.part(java.util.Base64.getDecoder().decode(w.base64)))
                } catch (e: Exception) {
                    PhoneFilesWrite.drop()
                    PhoneFilesRules.saveMessage(false, "part", error = code(e, "save-part"))
                })
                PhoneFilesRules.Write.End -> answer(try {
                    PhoneFilesRules.saveMessage(true, "end", path = PhoneFilesWrite.end(app))
                } catch (e: Exception) {
                    PhoneFilesWrite.drop()
                    PhoneFilesRules.saveMessage(false, "end", error = code(e, "save-end"))
                })
                PhoneFilesRules.Write.Cancel -> PhoneFilesWrite.drop()
            }
        }
    }

    private fun postFiles(message: String) {
        val reply = filesReply ?: return
        try {
            reply.postMessage(message)
        } catch (_: Exception) {
            filesReply = null
        }
    }

    private fun postPhotos(message: String) {
        val reply = photoReply ?: return
        try {
            reply.postMessage(message)
        } catch (_: Exception) {
            photoReply = null
        }
    }

    private fun onShareMessage(data: String, reply: JavaScriptReplyProxy) {
        when (val m = ShellRules.shareMessage(data)) {
            is ShellRules.ShareMessage.Get -> {
                val p = ShareIntake.get(m.id)
                reply.postMessage(if (p == null) "share:none" else "share:list:" + p.json)
            }
            is ShellRules.ShareMessage.Done -> ShareIntake.done(m.id)
            ShellRules.ShareMessage.Back -> moveTaskToBack(true)
            // 요청 4992: 뒤에서 넣다 끝내 못 넣은 글(웹에 로그인한 사람 것만). 웹이 알리고 다시 넣은 뒤 하나씩 지운다.
            ShellRules.ShareMessage.Failed -> reply.postMessage(ShareSave.failedMessage(applicationContext))
            is ShellRules.ShareMessage.FailedDone -> ShareSave.dropFailed(applicationContext, m.key)
            null -> Unit
        }
    }

    override fun onResume() {
        super.onResume()
        resumed = true
        editBack()
        webMic.onResume()
        if (ShellRules.isInternalApp(webView.url)) syncBarColor()
        if (widgetTabWanted) openWidgetTab()
        // PHOTO-출처 ①: 설정에서 사진 접근을 바꾸고 돌아왔을 수 있다. 목록을 새로 읽게 하고 상태를 다시 알린다.
        if (photoReply != null) {
            PhoneMedia.forget()
            postPhotos(PhoneMedia.stateMessage(this))
        }
        // FILES-통합 3단계: '모든 파일 접근' 설정에서 돌아왔을 수 있다.
        if (filesReply != null) postFiles(PhoneFiles.stateMessage())
        // HLTH-걷기: Health Connect 권한 화면·설정에서 돌아왔을 수 있다. 걷기 카드가 다리를 연 적이 있으면 상태를 다시 알린다(숫자는 웹이 다시 묻는다).
        if (healthReply != null) postHealthState()
        // FIX-위젯: 앱을 열면 위젯도 바로 새로(마지막 갱신에서 5분이 지났을 때만, 같은 이름 작업은 KEEP).
        WidgetGuard.run { WidgetJobs.refreshOnOpen(applicationContext) }
        // APP-알림숫자지우기 ①: 앱이 앞에 나오면 알림창에 남은 웹2 폰 알림을 지운다(아이콘 숫자도 사라짐). 업데이트 알림은 두고, 웹2 안 알림 줄·최근 알림은 서버 기록이 정한다.
        PushSetup.clearAll(this)
        // S68-15: 앱을 닫지 않고 다른 앱에 다녀와도 새 판을 확인한다(마지막 확인에서 10분이 지났고, 확인 중이 아닐 때만).
        checkForUpdate(force = false)
    }

    override fun onPause() {
        resumed = false
        voiceLive.onAway()
        webMic.onAway()
        super.onPause()
    }

    override fun onStart() {
        super.onStart()
        AppUpdater.onForeground(this)
        renderUpdate()
    }

    override fun onStop() {
        super.onStop()
        webMic.onStop()
        AppUpdater.onBackground(this)
        // 앱을 닫거나 뒤로 보낼 때 위젯을 한 번 새로 그린다(같은 이름 작업은 KEEP).
        if (WidgetHub.session(this).signedIn() && HomeWidgets.any(this)) WidgetJobs.refreshNow(this)
    }

    /**
     * APP-다시열림(S52-35): 매니페스트 configChanges에 적은 설정(폴드 접기·펴기, 다크 모드 자동 전환 등)은 화면을 다시 만들지 않고 여기로 온다.
     * 웹2 화면은 그대로 이어진다. 앱이 칠하는 바탕·바 색만 새 설정(values-night 등)에 맞춘다. 웹2가 떠 있으면 웹이 정한 색을 다시 읽는다.
     */
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        if (ShellRules.isInternalApp(webView.url)) syncBarColor()
        else applyBarColor(ContextCompat.getColor(this, R.color.web_bg))
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
        waitingLink?.let { outState.putString(STATE_LINK, it); outState.putLong(STATE_LINK_AT, waitingLinkAt) }
        WidgetHub.session(this).loginStartedAt().takeIf { it > 0L }?.let { outState.putLong(STATE_WIDGET_LOGIN, it) }
    }

    /** 바깥 주소: 웹 주소는 앱 위 브라우저 탭(Custom Tab), 전화·메일 등은 그 앱, 그 밖은 열지 않는다. */
    private fun openOutside(uri: Uri) {
        val scheme = uri.scheme?.lowercase() ?: return
        when {
            scheme == "https" || scheme == "http" -> openTab(uri)
            scheme == "kptuwork" -> if (ShellRules.isAppReturn(uri.toString())) webView.loadUrl(homeSwitch.open(ShellRules.homeForReturn(uri.toString())))
            scheme == "intent" -> openIntentUri(uri.toString())
            scheme in ShellRules.OUTSIDE_SCHEMES -> openView(uri)
        }
    }

    private fun openTab(uri: Uri) {
        val ours = ShellRules.isInternalApp(uri.toString())
        val colors = CustomTabColorSchemeParams.Builder().setToolbarColor(barColor).setNavigationBarColor(barColor).build()
        try {
            val tab = CustomTabsIntent.Builder()
                .setShowTitle(true)
                .setDefaultColorSchemeParams(colors)
                .build()
            if (ours) {
                // 요청 5180: 이 앱이 우리 웹 주소를 받으므로, 우리 주소를 탭으로 열 때는 브라우저를 정해 준다(정하지 않으면 앱이 다시 받는다).
                val browser = CustomTabsClient.getPackageName(this, null)
                if (browser != null) tab.intent.setPackage(browser)
                else tab.intent.selector = Intent(Intent.ACTION_VIEW, Uri.fromParts("https", "", null)).addCategory(Intent.CATEGORY_BROWSABLE)
            }
            tab.launchUrl(this, uri)
        } catch (_: ActivityNotFoundException) {
            if (!ours) openView(uri)
        }
    }

    /**
     * HLTH-걷기(요청 4321번, 설계 docs/design/health-steps.md 3-1절): 걷기 카드의 다리 글. 정해진 글 여섯 가지(달리기 'health:runs:' 포함) 말고는 무시한다.
     * 권한 화면은 사용자가 [허용]을 누를 때(health:ask)만 띄우고 자동으로 되묻지 않는다. 플레이 판(HEALTH=false)은 늘 'off'.
     */
    private fun onHealthMessage(data: String, reply: JavaScriptReplyProxy) {
        healthReply = reply
        when {
            data == HealthRules.STATE -> postHealthState()
            data == HealthRules.ASK -> {
                val blocked = try { HealthRead.sdkState(this) } catch (_: Exception) { HealthRules.State.NO_APP }
                if (blocked != null) postHealth(HealthRules.stateMessage(blocked))
                else try {
                    healthPermission.launch(HealthRead.PERMISSIONS.values.toSet())
                } catch (_: Exception) {
                    postHealthState()
                }
            }
            data == HealthRules.SETTINGS -> if (BuildConfig.HEALTH) {
                try {
                    startActivity(Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS))
                } catch (_: Exception) {
                    openView(Uri.parse(HealthRules.INSTALL_URL))
                }
            }
            data == HealthRules.INSTALL -> if (BuildConfig.HEALTH) openView(Uri.parse(HealthRules.INSTALL_URL))
            data.startsWith("health:get:") -> {
                val range = HealthRules.parseGet(data, LocalDate.now())
                if (range == null) { postHealth(HealthRules.noneMessage("bad-range")); return }
                lifecycleScope.launch {
                    val message = try {
                        HealthRead.daysMessage(applicationContext, range.first, range.second)
                    } catch (_: Exception) {
                        HealthRules.noneMessage("failed")
                    }
                    postHealth(message)
                }
            }
            // HLTH-달리기(설계 docs/design/health-runs.md 3절): 달리기 운동 기록. 답은 늘 'health:runs:' 앞머리 하나.
            data.startsWith(HealthRules.RUNS) -> {
                val range = HealthRules.parseRuns(data, LocalDate.now())
                if (range == null) { postHealth(HealthRules.runsNone("bad-range")); return }
                lifecycleScope.launch {
                    val message = try {
                        HealthRead.runsMessage(applicationContext, range.first, range.second)
                    } catch (_: Exception) {
                        HealthRules.runsNone("failed")
                    }
                    postHealth(message)
                }
            }
        }
    }

    private fun postHealthState() {
        lifecycleScope.launch {
            val message = try {
                HealthRead.stateMessage(applicationContext)
            } catch (_: Exception) {
                HealthRules.noneMessage("failed")
            }
            postHealth(message)
        }
    }

    /** 웹2 화면(앱 안 주소, 로그인 화면 아님)일 때만 넘긴다. 다리가 끊겼으면 버린다. */
    private fun postHealth(message: String) {
        val reply = healthReply ?: return
        if (!ShellRules.isInternalApp(webView.url) || ShellRules.isLoginPage(webView.url)) return
        try {
            reply.postMessage(message)
        } catch (_: Exception) {
            healthReply = null
        }
    }

    private fun openView(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE))
        } catch (_: ActivityNotFoundException) {
        }
    }

    /** intent:// 주소는 지정 부품·선택자·실행 깃발을 지우고 브라우저에서 열 수 있는 앱으로만 연다. */
    private fun openIntentUri(value: String) {
        val parsed = try {
            Intent.parseUri(value, Intent.URI_INTENT_SCHEME)
        } catch (_: Exception) {
            return
        }
        parsed.component = null
        parsed.selector = null
        // 주소에 적힌 실행 깃발은 쓰지 않는다.
        parsed.flags = 0
        parsed.addCategory(Intent.CATEGORY_BROWSABLE)
        try {
            startActivity(parsed)
        } catch (_: ActivityNotFoundException) {
            val fallback = parsed.getStringExtra("browser_fallback_url")
            if (fallback != null && fallback.startsWith("https://")) openTab(Uri.parse(fallback))
        }
    }

    /**
     * 뒤로가기: 웹의 window.KPTUNativeBack.handle()(native-back-guard.js)이 메뉴·창·탭을 차례로 닫는다.
     * 웹이 처리하지 못하면 WebView 기록으로 돌아가고, 그것도 없으면 앱을 끄지 않고 뒤로 보낸다.
     */
    /** NOTE-유튜브보기: 영상 전체 화면을 닫고 바를 되돌린다(영상은 원래 자리 작은 창으로 돌아간다). */
    private fun leaveFullScreen() {
        val view = fullView ?: return
        fullView = null
        (window.decorView as ViewGroup).removeView(view)
        WindowInsetsControllerCompat(window, window.decorView).show(WindowInsetsCompat.Type.systemBars())
        val callback = fullCallback
        fullCallback = null
        callback?.onCustomViewHidden()
    }

    private fun handleBack() {
        // 영상 전체 화면이면 뒤로가기는 전체 화면만 닫는다(웹 화면 이동 없음).
        if (fullView != null) { leaveFullScreen(); return }
        if (backPending) return
        backPending = true
        webView.evaluateJavascript(BACK_SCRIPT) { value ->
            backPending = false
            if (value == "true") return@evaluateJavascript
            if (webView.canGoBack()) webView.goBack() else moveTaskToBack(true)
        }
    }

    /** 웹의 지금 theme-color(계정 테마 바탕)를 읽어 바 색을 맞추고, 바뀌면 알려 주도록 한 번 묶는다. */
    private fun syncBarColor() {
        webView.evaluateJavascript(BAR_SCRIPT) { value ->
            val color = try {
                JSONArray("[$value]").optString(0)
            } catch (_: Exception) {
                null
            }
            ShellRules.parseColor(color)?.let(::applyBarColor)
        }
    }

    private fun applyBarColor(color: Int) {
        barColor = color
        root.setBackgroundColor(color)
        webView.setBackgroundColor(color)
        val light = ShellRules.isLight(color)
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = light
            isAppearanceLightNavigationBars = light
        }
        val ink = if (light) INK_ON_LIGHT else INK_ON_DARK
        updateBar.setBackgroundColor(blend(color, ink, 0.07f))
        updateText.setTextColor(ink)
        updateGet.setTextColor(ink)
        updateClose.setTextColor(blend(ink, color, 0.35f))
    }

    private fun buildUpdateBar() {
        val pad = dp(6)
        updateBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            visibility = View.GONE
            setPadding(dp(12), 0, dp(4), 0)
        }
        updateText = TextView(this).apply { textSize = 12f }
        updateGet = TextView(this).apply {
            text = "받기"
            textSize = 12f
            setPadding(dp(10), pad, dp(10), pad)
            isClickable = true
            isFocusable = true
            minHeight = dp(32)
            gravity = Gravity.CENTER
            setOnClickListener { onUpdateTap() }
        }
        updateClose = TextView(this).apply {
            text = "닫기"
            textSize = 12f
            setPadding(dp(10), pad, dp(10), pad)
            isClickable = true
            isFocusable = true
            minHeight = dp(32)
            gravity = Gravity.CENTER
            setOnClickListener {
                updateClosedFor = AppUpdater.phase
                updateBar.visibility = View.GONE
            }
        }
        updateBar.addView(updateText, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        updateBar.addView(updateGet)
        updateBar.addView(updateClose)
    }

    /**
     * S69-34: 계정 메뉴 '앱 정보' [업데이트 확인](app/app-info.js). 직접 설치판은 아래 새 판 확인을 바로(간격 무시) 부르고 결과를 한 줄로 돌려준다.
     * 플레이 판은 스스로 받지 않고(플레이 정책) 플레이 스토어의 이 앱 페이지를 연다. update:get은 위쪽 줄 단추와 같은 일.
     */
    private fun onUpdateMessage(data: String, reply: JavaScriptReplyProxy) {
        val ask = UpdateRules.ask(data) ?: return
        val say: (String) -> Unit = { text ->
            try {
                reply.postMessage(text)
            } catch (_: Exception) {
            }
        }
        if (!BuildConfig.SELF_UPDATE) {
            openStore()
            say(UpdateRules.SAY_STORE)
            return
        }
        when (ask) {
            UpdateRules.Ask.CHECK -> if (!checkForUpdate(true, say)) say(UpdateRules.SAY_BUSY)
            UpdateRules.Ask.GET -> {
                updateClosedFor = null
                renderUpdate()
                onUpdateTap()
            }
        }
    }

    private fun openStore() {
        val id = BuildConfig.APPLICATION_ID
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(UpdateRules.storeUri(id))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: ActivityNotFoundException) {
            openTab(Uri.parse(UpdateRules.storeWebUrl(id)))
        }
    }

    /**
     * force: 처음 열 때(간격 무시). 아니면 onResume에서 10분 간격. 어느 쪽이든 확인 중이면 다시 시작하지 않는다(UpdateRules.shouldCheck).
     * S69-34: answer가 있으면(계정 메뉴 [업데이트 확인]) 결과 한 줄을 돌려준다. 시작하지 않았으면 false.
     */
    private fun checkForUpdate(force: Boolean, answer: ((String) -> Unit)? = null): Boolean {
        // S62-34: 플레이 판은 플레이가 업데이트한다. GitHub 릴리스를 보지도 받지도 않는다.
        if (!BuildConfig.SELF_UPDATE) return false
        if (!UpdateCheck.begin(System.currentTimeMillis(), force)) return false
        val current = BuildConfig.VERSION_NAME
        Thread {
            val result = try {
                UpdateCheck.ask(current)
            } finally {
                UpdateCheck.end()
            }
            val found = result.release
            answer?.let { tell -> runOnUiThread { if (alive) tell(UpdateRules.answer(result.failed, found, current)) } }
            if (found == null) return@Thread
            runOnUiThread {
                if (!alive) return@runOnUiThread
                if (answer != null) updateClosedFor = null
                updateUrl = found.url
                // 앱 안에서 받아 설치한다(AppUpdater). 어긋나면 FAILED → 예전처럼 [받기](브라우저).
                // 같은 판을 다시 찾으면 AppUpdater.found가 건너뛴다(받는 중·설치 준비됨·실패 그대로, IDLE일 때만 새로 시작).
                AppUpdater.found(this, found)
                renderUpdate()
            }
        }.apply { isDaemon = true }.start()
        return true
    }

    /** 위쪽 새 버전 줄(UpdateRules.barText). */
    private fun renderUpdate() {
        if (!alive) return
        val r = AppUpdater.release ?: return
        updateUrl = r.url
        val phase = AppUpdater.phase
        val bar = UpdateRules.barText(phase, r.version)
        if (bar == null || updateClosedFor == phase) {
            updateBar.visibility = View.GONE
            return
        }
        updateClosedFor = null
        updateText.text = bar.first
        updateGet.text = bar.second ?: ""
        updateGet.visibility = if (bar.second == null) View.GONE else View.VISIBLE
        updateBar.visibility = View.VISIBLE
    }

    private fun onUpdateTap() {
        when (AppUpdater.phase) {
            UpdateRules.Phase.READY -> AppUpdater.installNow(this)
            UpdateRules.Phase.NEED_PERMISSION -> AppUpdater.askPermission(this)
            UpdateRules.Phase.CONFIRM -> if (!AppUpdater.startConfirm(this)) updateUrl?.let { openView(Uri.parse(it)) }
            else -> updateUrl?.let { openView(Uri.parse(it)) }
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density + 0.5f).toInt()

    private fun blend(from: Int, to: Int, ratio: Float): Int {
        fun mix(a: Int, b: Int) = (a + (b - a) * ratio).toInt().coerceIn(0, 255)
        return Color.rgb(
            mix(Color.red(from), Color.red(to)),
            mix(Color.green(from), Color.green(to)),
            mix(Color.blue(from), Color.blue(to)),
        )
    }

    override fun onDestroy() {
        alive = false
        voiceLive.close()
        webMic.onPageGone()
        ui.removeCallbacks(widgetTimeout)
        readyReply = null
        // 앱을 닫으면 공유로 받은 것도 버린다(폰에 보관하지 않음, D6). 화면 다시 만들기(다크 전환 등)에는 유지한다.
        if (isFinishing) ShareIntake.clear()
        fileCallback?.onReceiveValue(null)
        fileCallback = null
        widgetReply = null
        writeReply = null
        photoReply = null
        filesReply = null
        pushReply = null
        outReply = null
        upReply = null
        // 받다 만 사진(Pictures/노조+의 숨긴 칸)은 지운다. '이 폰'으로 받다 만 임시 파일도.
        saveCancel()
        PhoneFilesWrite.worker.execute { PhoneFilesWrite.drop() }
        saveWorker.shutdown()
        if (AppUpdater.listener === updateListener) AppUpdater.listener = null
        if (BackUpload.listener === upListener) BackUpload.listener = null
        webView.stopLoading()
        (webView.parent as? ViewGroup)?.removeView(webView)
        webView.destroy()
        super.onDestroy()
    }

    private companion object {
        const val BAR_BRIDGE = "KPTUAppShell"
        val HOME_SWITCH = HomeSwitch()
        /** PHOTO-갤러리편집: 편집기를 열지 않은 상태. */
        const val EDIT_IDLE = Long.MIN_VALUE
        const val STATE_LINK = "waiting_link"
        const val STATE_LINK_AT = "waiting_link_at"
        const val STATE_WIDGET_LOGIN = "widget_login_since"
        /** 없앤 앱 안 녹음(0.5.40까지)의 알림 종류 이름. 폰 설정에 남지 않게 지울 때만 쓴다. */
        const val OLD_RECORDING_CHANNEL = "recording"
        /** REC-말로남기기: 앱 바로가기 '말로 남기기' 이름(하나만). */
        const val VOICE_SHORTCUT = "voice"
        /** 웹2 화면이 뜨고 로그인을 확인해 widget:ready를 보낼 때까지(앱이 꺼져 있었으면 화면을 처음 여는 시간 포함). */
        const val READY_WAIT_MS = 12_000L
        /** widget:mint 뒤 봉인이 올 때까지. */
        const val MINT_WAIT_MS = 10_000L
        val INK_ON_LIGHT = Color.rgb(0x2b, 0x2a, 0x26)
        val INK_ON_DARK = Color.rgb(0xe8, 0xe6, 0xdf)

        // %ID%는 ShellRules.isShareId를 통과한 값([A-Za-z0-9_-])만 들어간다.
        /** APP-당겨서새로고침: 웹2 화면에 새로고침을 맡긴다(저장 안 한 글 확인 → 같은 주소 다시 열기). 답은 "reload"·"cancel", 다리가 없으면 null. */
        const val PULL_SCRIPT = "(function(){try{var p=window.KPTUPullRefresh;return p&&p.run?p.run():null}catch(e){return null}})()"
        /** APP-다시열림: 떠 있는 웹2 화면 안에서 자리만 옮기기. %Q%는 ShellRules.inPlaceQuery가 고른 글(따옴표 없음). */
        /** APP-다시열림: 당겨서 새로고침이 걸리는 거리(dp). */
        const val PULL_TRIGGER_DP = 140
        const val NAV_SCRIPT =
            "(function(){try{return !!(window.KPTUAppNav&&window.KPTUAppNav.open('%Q%'));}catch(e){return false;}})();"
        const val ARRIVE_SCRIPT =
            "(function(){try{return !!(window.KPTUShareIntake&&window.KPTUShareIntake.arrive('%ID%'));}catch(e){return false;}})();"

        const val BACK_SCRIPT =
            "(function(){try{return !!(window.KPTUNativeBack&&window.KPTUNativeBack.handle&&window.KPTUNativeBack.handle());}catch(e){return false;}})();"

        // theme-color meta는 topbar-actions.js의 syncThemeColor가 계정 테마 바탕으로 맞춘다. 그 값만 읽는다.
        const val BAR_SCRIPT = "(function(){try{" +
            "var read=function(){try{var dark=!!(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches);" +
            "var m=document.querySelector('meta[name=\"theme-color\"][media=\"(prefers-color-scheme: '+(dark?'dark':'light')+')\"]')||document.querySelector('meta[name=\"theme-color\"]');" +
            "return (m&&m.getAttribute('content'))||'';}catch(e){return '';}};" +
            "var post=function(){var c=read();try{if(c&&window.$BAR_BRIDGE&&window.$BAR_BRIDGE.postMessage)window.$BAR_BRIDGE.postMessage('bar:'+c);}catch(e){}return c;};" +
            "if(!window.__KPTU_SHELL_BAR__){window.__KPTU_SHELL_BAR__=true;" +
            "var mo=new MutationObserver(post);document.querySelectorAll('meta[name=\"theme-color\"]').forEach(function(m){mo.observe(m,{attributes:true,attributeFilter:['content']});});" +
            "if(window.matchMedia){var q=matchMedia('(prefers-color-scheme: dark)');if(q.addEventListener)q.addEventListener('change',post);}}" +
            "return read();}catch(e){return '';}})();"
    }
}
