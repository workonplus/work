package kr.or.kptu.work

import android.content.Context
import android.os.SystemClock
import android.util.Log
import android.util.Size
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * S73-132 PHOTO-찾는말 ④ → ② PV2: 폰 사진 찾는 말 만들기(규칙은 PhotoWordsRules·PhotoClipRules, JVM 시험).
 * - 폰 앱 설정 줄 '폰 사진 찾는 말 만들기'(기본 켬, 사용자 결정 2026-11-30). 켜져 있고 폰 사진 보기가 있는 판(github)이면 WorkManager 주기 작업을 건다.
 * - 작업은 배터리 부족 아님·인터넷 연결일 때 돈다(충전·기기 쉼 조건 없음, 사용자 결정 2026-12-02). 6시간 주기(안전망) + 사진이 남으면 1분 뒤 바로 이어 하는 한 번짜리 작업, 한 번에 사진 300장 또는 8분.
 * - 서버 저장·사진 목록 읽기 실패·모델 못 엶·뜻밖의 오류는 Result.retry()(지수 간격)로 이어 한다. 로그인 풀림·사진 접근 없음은 앱을 열 때 다시 건다.
 * - 서버가 거절한 줄(400)은 그 줄만 버리고 나머지를 저장한다. 주기·이어 하기 작업은 한 번에 하나만 돈다. 마지막 실행의 끝 모양·시각을 설정 줄에 보인다(요청 #3653).
 * - 사진마다 작은 그림(loadThumbnail, 원본 안 읽음)을 앱에 묶인 사진 뜻 모델(PhotoClip — 인식에 네트워크 안 씀)로 보고 한국어 낱말 사전
 *   (assets ko-dict.tsv = 저장소 app/photo-labels/ko-dict.tsv)에서 잘 맞는 낱말을, 글이 있을 법한 사진은 사진 속 글자 낱말도 골라 위젯 세션으로 서버 표에 넣는다.
 * - 옛 ML Kit 자동 말은 그대로 두고 새 모델로 처음부터 다시 훑어 더한다(겹치는 말은 서버가 하나로, 사람이 지운 말은 숨긴 채로 — 사용자 결정 2026-12-08).
 * - 위젯 로그인이 없으면 조용히 멈춘다(설정 줄이 '위젯 로그인 필요'를 보임, 사용자 결정 2026-12-08).
 * - 진행 위치는 앱 전용 설정 파일에(이 폰 사진 번호 기준 작업 위치 — 서버에 둘 사용자 데이터가 아님). 앱 저장 공간은 백업에서 빠진다.
 * - 사진·작은 그림·인식 결과는 로그에 남기지 않는다.
 */
object PhotoWords {
    private const val WORK = "photo-words"
    private const val PREFS = "photo_words"
    private const val KEY_ON = "on"
    /** 진행 위치. 옛 ML Kit 훑기의 'progress'와 따로 둔다 → 새 모델은 처음부터 전체를 다시 훑는다. */
    private const val KEY_PROGRESS = "progress_clip"
    /** 멈춤 기록(요청 #3653): 마지막으로 한 번 돈 끝 모양·시각. 이 폰의 작업 상태일 뿐 사용자 데이터가 아니다. */
    private const val KEY_LAST = "last_run"
    /** 서버가 이 계정의 쓰기를 거절(403)한 시각. 이 폰의 작업 상태일 뿐 사용자 데이터가 아니다(PhotoWordsRules.resting). */
    private const val KEY_DENIED = "denied_at"
    const val TAG = "PhotoWords"

    /** 이 판에 기능이 있는지(플레이 판은 폰 사진 보기가 없어 사진 권한도 없다). */
    val available: Boolean get() = BuildConfig.PHONE_GALLERY

    private fun prefs(context: Context) = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** 스위치(기본 켬). */
    fun isOn(context: Context): Boolean = available && prefs(context).getBoolean(KEY_ON, true)

    /**
     * 요청 4992: 앱이 저절로 갖춘 로그인(AccountGate quiet)뿐이고 스위치를 직접 만진 적이 없으면 아직 '로그인 전'으로 친다 —
     * 공유 저장을 위해 로그인을 미리 갖춘다고 사진 낱말이 새로 나가기 시작하지 않게. 직접 켜거나 위젯 로그인·뒤에서 올리기를 쓰면 지금까지처럼 돈다.
     */
    private fun onlyQuiet(context: Context): Boolean =
        !prefs(context).contains(KEY_ON) && WidgetHub.session(context.applicationContext).gate.state.quiet

    fun setOn(context: Context, on: Boolean) {
        // 스위치를 직접 만지면 거절 뒤 쉬는 것을 푼다(다시 한 번 해 본다).
        prefs(context).edit().putBoolean(KEY_ON, on).remove(KEY_DENIED).apply()
        sync(context)
    }

    fun progress(context: Context): PhotoWordsRules.Progress = PhotoWordsRules.decode(prefs(context).getString(KEY_PROGRESS, null))

    fun saveProgress(context: Context, p: PhotoWordsRules.Progress) {
        prefs(context).edit().putString(KEY_PROGRESS, PhotoWordsRules.encode(p)).apply()
    }

    fun last(context: Context): PhotoWordsRules.Last? = PhotoWordsRules.decodeLast(prefs(context).getString(KEY_LAST, null))

    fun saveLast(context: Context, end: PhotoWordsRules.End) {
        if (end == PhotoWordsRules.End.Busy) return
        prefs(context).edit().putString(KEY_LAST, PhotoWordsRules.encodeLast(PhotoWordsRules.Last(end, System.currentTimeMillis()))).apply()
    }

    /** 서버 거절(403) 뒤 쉬는 중인지. 쉬는 동안은 사진을 훑지도 보내지도 않는다. */
    fun resting(context: Context): Boolean = PhotoWordsRules.resting(prefs(context).getLong(KEY_DENIED, 0L), System.currentTimeMillis())

    fun markDenied(context: Context) {
        prefs(context).edit().putLong(KEY_DENIED, System.currentTimeMillis()).apply()
    }

    private fun constraints(): Constraints {
        val c = PhotoWordsRules.CONDITIONS
        return Constraints.Builder()
            .setRequiresBatteryNotLow(c.batteryNotLow)
            .setRequiredNetworkType(if (c.network) NetworkType.CONNECTED else NetworkType.NOT_REQUIRED)
            .build()
    }

    /** 앱을 열 때와 스위치를 바꿀 때: 켜져 있으면 주기 작업(안전망)을 걸고(이미 있으면 조건만 새 값으로, 다음 실행 때는 그대로) 바로 한 번 시작하며, 꺼져 있으면 둘 다 지운다. 이미 올린 말은 그대로. */
    fun sync(context: Context) {
        val wm = WorkManager.getInstance(context.applicationContext)
        if (!isOn(context)) {
            wm.cancelUniqueWork(WORK)
            wm.cancelUniqueWork(PhotoWordsRules.MORE_WORK)
            return
        }
        val c = PhotoWordsRules.CONDITIONS
        val req = PeriodicWorkRequest.Builder(PhotoWordsWorker::class.java, c.periodHours, TimeUnit.HOURS)
            .setConstraints(constraints())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, PhotoWordsRules.BACKOFF_MIN, TimeUnit.MINUTES)
            .build()
        wm.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.UPDATE, req)
        enqueueMore(context, 0L, ExistingWorkPolicy.KEEP)
    }

    /** 이번 몫을 마치고 사진이 남았을 때: 조금 뒤 바로 이어 한다(6시간 주기를 기다리지 않는다). 이미 걸려 있으면 그대로 둔다. */
    fun continueSoon(context: Context) = enqueueMore(context, PhotoWordsRules.MORE_DELAY_MIN, ExistingWorkPolicy.APPEND_OR_REPLACE)

    private fun enqueueMore(context: Context, delayMin: Long, policy: ExistingWorkPolicy) {
        val req = OneTimeWorkRequest.Builder(PhotoWordsWorker::class.java)
            .setConstraints(constraints())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, PhotoWordsRules.BACKOFF_MIN, TimeUnit.MINUTES)
            .setInitialDelay(delayMin, TimeUnit.MINUTES)
            .build()
        // 앱 열 때(KEEP)는 이미 걸린 것을 건드리지 않고, 도는 작업 안(APPEND_OR_REPLACE)에서는 자기 뒤에 새 한 건이 이어지게 한다(KEEP이면 도는 자기 이름에 막혀 이어짐이 사라진다).
        WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(PhotoWordsRules.MORE_WORK, policy, req)
    }

    /** 폰 사진 번호(사진만, 동영상 빼고). 못 읽으면 null. */
    fun photoIds(context: Context): List<PhoneMediaRules.Media>? = try {
        PhoneMedia.all(context, fresh = true).filter { !it.video }
    } catch (_: Exception) {
        null
    }

    fun ready(context: Context): String = when {
        PhoneMedia.access(context) == PhoneMediaRules.Access.NONE -> "access"
        !BackUpload.signedIn(context) || onlyQuiet(context) -> "signin"
        else -> "ok"
    }

    /** 설정 줄에 보낼 상태 글(뒤 스레드에서 부른다 — 사진 목록 읽기). */
    fun stateMessage(context: Context): String {
        if (!available) return PhotoWordsRules.NONE_MESSAGE
        val ready = WidgetGuard.get { ready(context) } ?: "access"
        val list = if (ready == "access") emptyList() else photoIds(context).orEmpty()
        val ids = list.map { it.id }
        val p = progress(context)
        val (done, total) = PhotoWordsRules.counted(ids, p)
        return PhotoWordsRules.stateMessage(isOn(context), ready, done, total, last(context))
    }

}

/** 한 번 돌기: 새 사진 먼저, 그다음 처음 전체의 남은 것. CHUNK장마다 서버에 보내고 받은 만큼 진행 위치를 옮긴다. 끝나면 남았는지·실패인지에 따라 이어 하기·다시 시도를 정한다(PhotoWordsRules.decide). */
class PhotoWordsWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val ctx = applicationContext
        // 6시간 주기 작업과 이어 하기 작업이 겹치면 하나만 돈다(요청 #3653: 모델을 두 번 올려 메모리가 모자라거나 진행 위치를 서로 덮어쓰던 길).
        val end = if (!RUNNING.compareAndSet(false, true)) PhotoWordsRules.End.Busy else try {
            // 한 번 도는 동안 사람이 바뀌면 거기서 멈춘다(앞 사람의 찾는 말이 뒤 사람에게 가지 않게).
            val session = WidgetHub.session(ctx)
            session.only(session.userId()) { run(ctx) }
        } catch (e: Throwable) {
            // 메모리 부족(OutOfMemoryError) 같은 오류도 '실패'로 끝내지 않는다 — 실패로 끝나면 이어 하기·다시 시도가 둘 다 끊긴다(요청 #3653).
            Log.w(PhotoWords.TAG, "run " + e.javaClass.simpleName)
            PhotoWordsRules.End.Crashed
        } finally {
            RUNNING.set(false)
        }
        WidgetGuard.run { PhotoWords.saveLast(ctx, end) }
        // 서버가 거절(403)했으면 그 시각을 적어 두고 쉰다 — 다시 시도·이어 하기 없이 끝난다(decide).
        if (end == PhotoWordsRules.End.Denied) WidgetGuard.run { PhotoWords.markDenied(ctx) }
        val d = PhotoWordsRules.decide(end)
        if (d.chain) WidgetGuard.run { PhotoWords.continueSoon(ctx) }
        return if (d.verdict == PhotoWordsRules.Verdict.Retry) Result.retry() else Result.success()
    }

    companion object {
        private val RUNNING = AtomicBoolean(false)
    }

    private fun run(ctx: Context): PhotoWordsRules.End {
        if (!PhotoWords.isOn(ctx)) return PhotoWordsRules.End.Blocked
        if (PhotoWords.ready(ctx) != "ok") return PhotoWordsRules.End.Blocked
        if (PhotoWords.resting(ctx)) return PhotoWordsRules.End.Blocked
        val list = PhotoWords.photoIds(ctx) ?: return PhotoWordsRules.End.ListFailed
        val byId = list.associateBy { it.id }
        val ids = list.map { it.id }
        // 훑기 판(지문표 scan_version)이 바뀌면 처음부터 다시 훑어 더한다. 볼 사진이 없으면 큰 모델을 열지 않는다.
        val lock = PhotoClip.readLock(ctx) ?: return PhotoWordsRules.End.Blocked
        var p = PhotoWordsRules.begin(ids, PhotoWords.progress(ctx), lock.scanVersion)
        PhotoWords.saveProgress(ctx, p)
        val todo = PhotoWordsRules.plan(ids, p)
        // PHO5 ⑤: 찾는 말을 다 만들었어도 생김새 숫자 묶음(닮은 사진)이 남았으면 모델을 연다.
        val ver = PhotoLooksRules.modelVer(lock.lookVersion)
        val photosDone = todo.isEmpty() && !PhotoLooks.pending(ctx, ids, ver) && !PhotoFaceWords.pending(ctx, ids, PhotoClip.readFaceVersion(ctx))
        if (photosDone && !PhotoLooks.driveLeft(ctx, ver)) return PhotoWordsRules.End.Finished
        val session = WidgetGuard.get { WidgetHub.session(ctx) } ?: return PhotoWordsRules.End.SignedOut
        // 볼 사진은 없고 드라이브에 올릴 조각만 남음: 큰 모델을 열지 않고 올리기만 한다.
        if (photosDone) return PhotoLooks.uploadRest(ctx, session, ver, SystemClock.elapsedRealtime() + PhotoWordsRules.RUN_MS) { isStopped }
        // 모델은 앱에 묶여 있다(인식에 네트워크를 쓰지 않음). 못 열면(모양 틀림·메모리) 아무것도 하지 않는다.
        val clip = PhotoClip.open(ctx) ?: return PhotoWordsRules.End.ModelFailed
        // PHO3 ④: 내가 단 찾는 말(사진 속 글자에 들어 있으면 붙임). 못 읽으면 맞추기 없이 지금처럼.
        val mine = WidgetGuard.get { session.myPhotoWords() }.orEmpty()
        // PHO5 ⑤: 찾는 말을 만들며 나온 사진 숫자 묶음(같은 실행 안에서만, 메모리) — 닮은 사진 찾기가 다시 계산하지 않게.
        val looks = HashMap<Long, FloatArray>()
        // 얼굴 자리(사람 묶기가 이미 찾은 것) — 못 읽으면 사진 전체만 보는 지금 그대로.
        val boxes = PhotoFaceWords.Boxes(session)
        val people = PhotoPeople.progress(ctx)
        clip.use {
            val until = SystemClock.elapsedRealtime() + PhotoWordsRules.RUN_MS
            for (chunk in todo.chunked(PhotoWordsRules.CHUNK)) {
                val done = ArrayList<Long>()
                val rows = ArrayList<PhotoWordsRules.Row>()
                if (clip.faces != null) boxes.load(chunk.filter { PhotoFaceWordsRules.seen(it, people) })
                for (id in chunk) {
                    if (isStopped || SystemClock.elapsedRealtime() > until) break
                    val m = byId[id] ?: continue
                    val words = scanOrNull(ctx, clip, m, mine, boxes.of(id).isNotEmpty()) { looks[id] = it }
                    // 읽지 못한 사진(지워짐·깨짐)도 본 것으로 친다(다음에 막히지 않게). 다시 보내도 겹침 무시.
                    if (words != null) rows += PhotoWordsRules.rows(id, PhotoWordsRules.day(m.takenMs), words)
                    done += id
                }
                if (done.isEmpty()) break
                // 거절된 줄만 버리고 나머지는 저장한다(한 장의 낱말이 전체를 막지 않게 — 요청 #3653).
                val (sent, dropped) = PhotoWordsRules.sendTolerant(rows) { session.sendPhotoWords(it) }
                if (dropped > 0) Log.w(PhotoWords.TAG, "rejected " + dropped)
                if (sent == PhotoWordsRules.Sent.Ok) {
                    p = PhotoWordsRules.advance(p, done, ids)
                    PhotoWords.saveProgress(ctx, p)
                } else {
                    // 로그인이 풀렸거나 서버·인터넷이 안 되면 멈춘다(진행 위치는 받은 데까지). 실패는 다시 시도, 로그인 풀림은 사용자가 풀어야 한다.
                    if (sent is PhotoWordsRules.Sent.Failed) Log.w(PhotoWords.TAG, "send " + sent.reason)
                    return PhotoWordsRules.endOf(sent, ids, p)
                }
                if (done.size < chunk.size) break
            }
            // 얼굴 자리 낱말(안경·모자 등): 같은 모델·같은 로그인·같은 시간 안에서.
            val facesEnd = PhotoFaceWords.pass(ctx, clip, session, list, boxes, until) { isStopped }
            val wordsEnd = PhotoLooksRules.combine(PhotoWordsRules.endOf(null, ids, p), facesEnd)
            // PHO5 ⑤: 남은 시간에 생김새 숫자 묶음·닮은 사진(같은 모델·같은 로그인). 실패는 다음에 다시(찾는 말 진행은 이미 저장됨).
            val looksEnd = PhotoLooks.pass(ctx, clip, session, list, looks, until) { isStopped }
            return PhotoLooksRules.combine(wordsEnd, looksEnd)
        }
    }

    /**
     * 사진 한 장 보기. 읽지 못하면(지워짐·깨짐) null — 그 사진만 건너뛴다.
     * 메모리 부족(OutOfMemoryError) 같은 Error는 건너뛰지 않고 이번 실행을 끝내 다시 시도한다(doWork가 Crashed로 받음) — 잠깐 모자란 메모리 때문에 사진을 '본 것'으로 치지 않게.
     */
    private fun scanOrNull(ctx: Context, clip: PhotoClip, m: PhoneMediaRules.Media, mine: List<String>, hasFace: Boolean, seen: (FloatArray) -> Unit): List<PhotoWordsRules.Word>? =
        WidgetGuard.get { scan(ctx, clip, m, mine, hasFace, seen) }

    private fun scan(ctx: Context, clip: PhotoClip, m: PhoneMediaRules.Media, mine: List<String>, hasFace: Boolean, seen: (FloatArray) -> Unit): List<PhotoWordsRules.Word> {
        val side = PhotoWordsRules.THUMB
        val bitmap = ctx.contentResolver.loadThumbnail(PhoneMedia.uriOf(m), Size(side, side), null)
        try {
            return clip.scan(bitmap, mine, hasFace, seen)
        } finally {
            bitmap.recycle()
        }
    }
}
