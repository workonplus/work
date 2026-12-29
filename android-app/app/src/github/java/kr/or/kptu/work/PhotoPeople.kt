package kr.or.kptu.work

import android.content.Context
import android.os.SystemClock
import android.util.Log
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.google.mlkit.vision.face.FaceDetector
import java.io.File
import java.time.ZoneId
import java.util.UUID
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * PHOTO-사람 ③ 폰 앱 몫(설계 docs/design/photo-people.md 3-2·3-3절, 칸 약속 docs/design/photo-people-screen.md 1절, 규칙은 PhotoPeopleRules — JVM 시험):
 * 폰 사진에서 얼굴을 찾아(ML Kit, 앱에 묶인 모델) 숫자값을 만들고(SFace, 앱에 묶음) 내 작업공간 서버 표에 얼굴 줄을 올린다.
 * - 얼굴 계산은 폰 안에서만 한다. 사진은 한 장씩 줄여 읽고(PhotoFaceReader) 바로 버린다. 원본·줄인 그림은 폰 밖으로 나가지 않는다.
 * - 폰 사진을 다 보면 이어서 원드라이브 사진을 본다(요청 #5404, 규칙·차례는 PhotoPeopleDriveRules): 그림은 Microsoft에서 폰으로 바로 받고, 얼굴은 여기서 찾는다. 받은 그림은 메모리에서만 쓰고 버린다.
 * - 켜고 끄는 스위치는 없다(2026-12-11 사용자 결정). 서버 허용(photo_people)이 켜진 계정에서만 돈다:
 *   실행마다 먼저 서버 기능 목록을 한 번 묻고, 꺼져 있으면 사진을 훑지도 올리지도 않고 한 시간 쉰다. 서버가 쓰기를 거절(403)하면 7일 쉰다. 앱 판이 바뀌면 쉼을 푼다.
 * - 인터넷 연결일 때만. 배터리·데이터는 아끼지 않는다(2026-12-27 사용자 결정): 한 번에 8분씩, 남은 사진이 있으면 바로 이어 한다. 하루 200번·20MB는 고장 때의 안전선(그 가운데 원드라이브 목록·주소는 10MB까지). 잠깐 실패는 3번까지만 다시 한다.
 * - 진행 위치·오늘 쓴 양·쉬는 때·버린 까닭별 개수·못 읽은 사진 번호는 앱 전용 설정 파일에, 원드라이브 작업 위치는 앱 전용 파일 하나에(이 폰의 작업 상태 — 사용자 데이터가 아님).
 *   견줄 얼굴 숫자값은 서버 값의 암호화 사본(PhotoPeopleCopy)에만 둔다. 이 파일이 있으면 실행마다 서버에서 다시 받지 않는다.
 * - 못 읽은 사진(시간 넘음·메모리 넘침 등)은 '본 것'으로 치지 않고 따로 적어, 훑기가 끝난 뒤 한 시간 넘게 띄워 3번까지 다시 본다. 읽다가 앱이 죽은 사진도 같다.
 * - 실행 끝에 서버 정리 함수를 한 번 부른다(PhotoPeopleSmall.trimBody): 넘는 숫자값 비우기·줄 상한 지키기 + 어디까지 봤는지와 버린 까닭별 개수(숫자만).
 * - 실행마다 사진 훑기 앞에 묶기 뒷정리를 한다(PhotoPeopleRules.tidy): 숨긴 지 10분 지난 묶음 비우기, 자리 없는 얼굴 다시 묶기. 사진은 읽지 않는다.
 * - 로그에는 오류 종류 이름과 끝 모양 이름만 남긴다(사진 번호·상자·숫자값·사람 번호 없음).
 * - 플레이 판에는 이 기능이 없다(src/play/java/…/PhotoPeople.kt는 빈 판).
 */
object PhotoPeople {
    private const val WORK = "photo-people"
    private const val MORE_WORK = "photo-people-more"
    private const val PREFS = "photo_people"
    private const val KEY_PROGRESS = "progress"
    private const val KEY_BUDGET = "budget"
    private const val KEY_DRIVE_BUDGET = "drive_budget"
    private const val KEY_REST = "rest_until"
    private const val KEY_REST_VER = "rest_ver"
    private const val KEY_TALLY = "tally"
    private const val KEY_LATER = "later"
    private const val KEY_LATER_AT = "later_at"
    private const val KEY_TRIM = "trim_day"
    private const val KEY_DIRTY = "copy_dirty"
    private const val NOW_PREFS = "photo_people_now"
    private const val KEY_NOW = "id"
    private const val KEY_NOW_DRIVE = "drive"
    const val TAG = "PhotoPeople"

    const val available: Boolean = true

    private fun prefs(context: Context) = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun progress(context: Context): PhotoWordsRules.Progress = PhotoWordsRules.decode(prefs(context).getString(KEY_PROGRESS, null))

    fun saveProgress(context: Context, p: PhotoWordsRules.Progress) {
        prefs(context).edit().putString(KEY_PROGRESS, PhotoWordsRules.encode(p)).apply()
    }

    fun budget(context: Context): PhotoPeopleRules.Budget = PhotoPeopleRules.decodeBudget(prefs(context).getString(KEY_BUDGET, null))

    fun saveBudget(context: Context, b: PhotoPeopleRules.Budget) {
        prefs(context).edit().putString(KEY_BUDGET, PhotoPeopleRules.encodeBudget(b)).apply()
    }

    /** 오늘 원드라이브 목록·주소로 서버에서 받은 양. */
    fun driveBudget(context: Context): PhotoPeopleRules.Budget = PhotoPeopleRules.decodeBudget(prefs(context).getString(KEY_DRIVE_BUDGET, null))

    fun saveDriveBudget(context: Context, b: PhotoPeopleRules.Budget) {
        prefs(context).edit().putString(KEY_DRIVE_BUDGET, PhotoPeopleRules.encodeBudget(b)).apply()
    }

    /** 원드라이브 훑기의 작업 위치 파일. 사람마다 따로(다른 사람이 로그인하면 처음부터). */
    fun driveStore(context: Context, user: String): PhotoPeopleDriveStore = PhotoPeopleDriveStore(File(context.applicationContext.noBackupFilesDir, "photo-people-" + user))

    fun photos(context: Context, fresh: Boolean): List<PhoneMediaRules.Media> = PhoneMedia.all(context, fresh = fresh).filter { !it.video && !it.screenshot }

    /** [사람] 화면의 '사진 n / N장 봄'. 폰 사진을 볼 수 없거나 앱 쪽 로그인이 없으면 '없음'(줄을 그리지 않는다). */
    fun stateMessage(context: Context): String {
        val user = WidgetHub.session(context).userId()
        if (user == null || !BuildConfig.PHONE_GALLERY || PhoneMedia.access(context) == PhoneMediaRules.Access.NONE) return PhotoPeopleDriveRules.NONE_MESSAGE
        val (done, total) = PhotoWordsRules.counted(photos(context, fresh = false).map { it.id }, progress(context))
        val s = driveStore(context, user).read()
        val (d, n) = PhotoPeopleDriveRules.counted(done, total, s)
        return PhotoPeopleDriveRules.stateMessage(d, n)
    }

    fun resting(context: Context): Boolean = prefs(context).let { PhotoPeopleRules.resting(it.getLong(KEY_REST, 0L), System.currentTimeMillis(), it.getInt(KEY_REST_VER, 0), BuildConfig.VERSION_CODE) }

    fun rest(context: Context, ms: Long) {
        if (ms > 0L) prefs(context).edit().putLong(KEY_REST, System.currentTimeMillis() + ms).putInt(KEY_REST_VER, BuildConfig.VERSION_CODE).apply()
    }

    fun tally(context: Context): PhotoPeopleSmall.Tally = PhotoPeopleSmall.decodeTally(prefs(context).getString(KEY_TALLY, null))

    fun later(context: Context): PhotoPeopleSmall.Later = PhotoPeopleSmall.decodeLater(prefs(context).getString(KEY_LATER, null))

    fun saveCounts(context: Context, tally: PhotoPeopleSmall.Tally, later: PhotoPeopleSmall.Later) {
        prefs(context).edit().putString(KEY_TALLY, PhotoPeopleSmall.encodeTally(tally)).putString(KEY_LATER, PhotoPeopleSmall.encodeLater(later)).apply()
    }

    /** 못 읽은 사진을 다시 볼 때가 됐나. 됐으면 지금을 적어 두고 true(다음은 LATER_GAP_MS 뒤). */
    fun laterDue(context: Context): Boolean {
        val now = System.currentTimeMillis()
        if (now - prefs(context).getLong(KEY_LATER_AT, 0L) in 0 until PhotoPeopleSmall.LATER_GAP_MS) return false
        prefs(context).edit().putLong(KEY_LATER_AT, now).apply()
        return true
    }

    fun trimDue(context: Context, today: String): Boolean = prefs(context).getString(KEY_TRIM, null) != today

    fun trimmed(context: Context, today: String) = prefs(context).edit().putString(KEY_TRIM, today).apply()

    /** 지금 읽는 사진 번호(0 = 없음). 앱이 통째로 죽어도 남게 바로 쓴다 — 다음 실행이 이 사진에서 또 죽지 않게 뒤로 미룬다. */
    fun reading(context: Context, id: Long) {
        context.applicationContext.getSharedPreferences(NOW_PREFS, Context.MODE_PRIVATE).edit().putLong(KEY_NOW, id).commit()
    }

    fun wasReading(context: Context): Long = context.applicationContext.getSharedPreferences(NOW_PREFS, Context.MODE_PRIVATE).getLong(KEY_NOW, 0L)

    /** 지금 읽는 원드라이브 사진("번호 찍은날", null = 없음). 폰 사진과 같은 까닭으로 바로 쓴다. */
    fun readingDrive(context: Context, mark: String?) {
        context.applicationContext.getSharedPreferences(NOW_PREFS, Context.MODE_PRIVATE).edit().putString(KEY_NOW_DRIVE, mark).commit()
    }

    fun wasReadingDrive(context: Context): String? = context.applicationContext.getSharedPreferences(NOW_PREFS, Context.MODE_PRIVATE).getString(KEY_NOW_DRIVE, null)

    /** 사본보다 서버가 앞서 있음(마지막으로 사본을 쓴 뒤 얼굴을 올림). 이 채로 앱이 죽으면 사본을 버리고 통째로 다시 받는다. */
    fun dirty(context: Context): Boolean = prefs(context).getBoolean(KEY_DIRTY, false)

    fun markDirty(context: Context, on: Boolean) {
        if (dirty(context) != on) prefs(context).edit().putBoolean(KEY_DIRTY, on).commit()
    }

    private fun constraints(): Constraints = Constraints.Builder()
        .setRequiredNetworkType(NetworkType.CONNECTED)
        .build()

    /** 앱을 열 때: 주기 작업(안전망)을 걸고 한 번 시작한다. 서버 허용이 없는 계정은 작업이 서버에 한 번 묻고 쉰다(사진을 훑지 않는다). */
    fun sync(context: Context) {
        val wm = WorkManager.getInstance(context.applicationContext)
        val req = PeriodicWorkRequest.Builder(PhotoPeopleWorker::class.java, PhotoPeopleRules.PERIOD_HOURS, TimeUnit.HOURS)
            .setConstraints(constraints())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, PhotoPeopleRules.BACKOFF_MIN, TimeUnit.MINUTES)
            .build()
        // UPDATE: 옛 판이 걸어 둔 조건(배터리 부족 아님)이 남지 않게 새 조건으로 바꾼다. 주기는 처음부터 다시 세지 않는다.
        wm.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.UPDATE, req)
        // 쉬는 중이면 바로 시작하는 작업은 걸지 않는다(앱을 열 때마다 헛돌지 않게).
        if (!resting(context)) enqueueMore(context, 0L, ExistingWorkPolicy.KEEP)
    }

    fun continueSoon(context: Context, delayMin: Long) = enqueueMore(context, delayMin, ExistingWorkPolicy.APPEND_OR_REPLACE)

    private fun enqueueMore(context: Context, delayMin: Long, policy: ExistingWorkPolicy) {
        val req = OneTimeWorkRequest.Builder(PhotoPeopleWorker::class.java)
            .setConstraints(constraints())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, PhotoPeopleRules.BACKOFF_MIN, TimeUnit.MINUTES)
            .setInitialDelay(delayMin, TimeUnit.MINUTES)
            .build()
        WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(MORE_WORK, policy, req)
    }
}

class PhotoPeopleWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val ctx = applicationContext
        val end = if (!RUNNING.compareAndSet(false, true)) PhotoPeopleRules.End.Busy else try {
            // 한 번 도는 동안 사람이 바뀌면 거기서 멈춘다(앞 사람의 얼굴 줄이 뒤 사람에게 가지 않게).
            val session = WidgetHub.session(ctx)
            session.only(session.userId()) { run(ctx, session, session.userId() ?: "") }
        } catch (e: Throwable) {
            Log.w(PhotoPeople.TAG, "run " + e.javaClass.simpleName)
            PhotoPeopleRules.End.Crashed
        } finally {
            RUNNING.set(false)
        }
        Log.i(PhotoPeople.TAG, "end " + end.name)
        // 서버 허용이 꺼졌거나 서버가 거절했으면 쉰다 — 그동안은 서버에 묻지도 사진을 훑지도 않는다.
        WidgetGuard.run { PhotoPeople.rest(ctx, PhotoPeopleRules.restAfter(end)) }
        val d = PhotoPeopleRules.decide(end, runAttemptCount)
        if (d.chain) WidgetGuard.run { PhotoPeople.continueSoon(ctx, d.delayMin) }
        return if (d.verdict == PhotoPeopleRules.Verdict.Retry) Result.retry() else Result.success()
    }

    companion object {
        private val RUNNING = AtomicBoolean(false)
        private val SEOUL: ZoneId = ZoneId.of("Asia/Seoul")

        /** 한 실행에 숫자값을 다시 만들 사진 수, 사본을 새로 쓰는 간격(몫 수). */
        private const val NEED_PHOTOS = 20
        private const val COPY_EVERY = 10

        /** 원드라이브 작업 위치와 사본을 적는 간격. */
        private const val SAVE_MS = 60_000L
    }

    private fun today(): String = java.time.LocalDate.now().toString()

    private fun run(ctx: Context, session: WidgetSession, who: String): PhotoPeopleRules.End {
        if (!BuildConfig.PHONE_GALLERY) return PhotoPeopleRules.End.Blocked
        if (PhotoPeople.resting(ctx)) return PhotoPeopleRules.End.Blocked
        if (PhoneMedia.access(ctx) == PhoneMediaRules.Access.NONE) return PhotoPeopleRules.End.Blocked
        if (!BackUpload.signedIn(ctx)) return PhotoPeopleRules.End.Blocked
        if (!PhotoPeople.budget(ctx).canRun(today())) return PhotoPeopleRules.End.Capped
        // 서버 요청은 모두 이 한 곳을 지난다: 오간 크기를 오늘 쓴 양에 더한다.
        val call: (PhotoPeopleRules.Ask) -> PhotoPeopleRules.Reply = { ask ->
            session.people(ask).also { r -> PhotoPeople.saveBudget(ctx, PhotoPeople.budget(ctx).used(today(), r.sent.toLong())) }
        }
        // 1. 서버 허용(photo_people)이 켜져 있나. 꺼져 있으면 아무것도 하지 않는다. 읽지 못했으면 켜진 것으로 치지 않고 다음에 다시.
        val features = call(PhotoPeopleRules.Ask("GET", null) { WidgetRules.FEATURES to null })
        when (PhotoPeopleRules.featureOn(features)) {
            true -> Unit
            false -> return PhotoPeopleRules.End.Off
            null -> return PhotoPeopleRules.endOf(PhotoPeopleRules.sent(features).let { if (it == PhotoPeopleRules.Sent.Ok) PhotoPeopleRules.Sent.Failed("shape") else it })
        }
        // 2. 견줄 얼굴: 폰의 암호화 사본을 쓰고, 화면에서 바꾼 것이 있을 때만 서버에서 받는다. 받지 못하면(서버 함수가 아직 없음 포함) 훑지 않는다.
        val known = arrayOfNulls<PhotoPeopleRules.Known>(1)
        if (!PhotoPeople.dirty(ctx)) known[0] = WidgetGuard.get { PhotoPeopleCopy.read(ctx, who) }
        PhotoPeopleRules.loadKnown(known, call).let { (k, sent) -> if (k == null) return PhotoPeopleRules.endOf(sent) }
        try {
            return work(ctx, session, who, call, known)
        } finally {
            keepCopy(ctx, who, known[0])
        }
    }

    /** 사본을 새로 쓴다. 서버와 어긋났을 수 있는 채(표시 없음)로도 쓴다 — 다음 실행이 사람 쪽을 다시 받아 맞춘다. */
    private fun keepCopy(ctx: Context, who: String, known: PhotoPeopleRules.Known?) {
        if (known != null && WidgetGuard.run { PhotoPeopleCopy.write(ctx, who, known) }) PhotoPeople.markDirty(ctx, false)
    }

    private fun work(
        ctx: Context, session: WidgetSession, who: String, call: (PhotoPeopleRules.Ask) -> PhotoPeopleRules.Reply, known: Array<PhotoPeopleRules.Known?>,
    ): PhotoPeopleRules.End {
        val newId = { UUID.randomUUID().toString() }
        // 3. 묶기 뒷정리(사진을 읽지 않고 서버 줄만): 숨긴 지 10분 지난 묶음 비우기, 자리 없는 얼굴 다시 묶기. 새 사진이 없어도 한다.
        PhotoPeopleRules.tidy(System.currentTimeMillis(), known, newId, call).let { sent ->
            // 잠깐 실패는 적어만 두고 사진 훑기를 이어 간다(정리는 다음 실행이 다시). 로그인 풀림·서버 거절만 여기서 멈춘다.
            if (sent is PhotoPeopleRules.Sent.Failed) {
                Log.w(PhotoPeople.TAG, "tidy " + sent.reason)
                known[0]?.distrust()
            } else if (sent != PhotoPeopleRules.Sent.Ok) {
                return PhotoPeopleRules.endOf(sent)
            }
        }
        val list = WidgetGuard.get { PhotoPeople.photos(ctx, fresh = true) } ?: return PhotoPeopleRules.End.ListFailed
        val until = SystemClock.elapsedRealtime() + PhotoPeopleRules.RUN_MS
        Finder(ctx).use { finder ->
            val end = phone(ctx, who, finder, list, until, known, call)
            // 폰 사진을 다 본 뒤에만 원드라이브로 간다(같은 사진을 건너뛰려면 폰 쪽 얼굴 줄이 먼저 있어야 한다).
            if (end != PhotoPeopleRules.End.Finished) return end
            return drive(ctx, session, who, finder, list, until, known, call)
        }
    }

    /** 폰 사진 훑기 한 몫. 볼 사진이 없으면 모델을 열지 않고 Finished. */
    private fun phone(
        ctx: Context, who: String, finder: Finder, list: List<PhoneMediaRules.Media>, until: Long,
        known: Array<PhotoPeopleRules.Known?>, call: (PhotoPeopleRules.Ask) -> PhotoPeopleRules.Reply,
    ): PhotoPeopleRules.End {
        val newId = { UUID.randomUUID().toString() }
        val byId = list.associateBy { it.id }
        val ids = list.map { it.id }
        var p = PhotoWordsRules.begin(ids, PhotoPeople.progress(ctx), PhotoPeopleRules.SCAN)
        PhotoPeople.saveProgress(ctx, p)
        var tally = PhotoPeople.tally(ctx)
        var later = PhotoPeople.later(ctx).only(byId.keys)
        fun lost(id: Long) {
            val (next, gaveUp) = later.fail(id)
            later = next
            if (gaveUp) tally = tally.copy(lost = tally.lost + 1)
        }
        // 앞 실행이 이 사진을 읽다가 앱째 죽었으면 뒤로 미룬다(같은 사진에서 끝없이 죽지 않게).
        PhotoPeople.wasReading(ctx).let { if (it > 0L) { lost(it); PhotoPeople.reading(ctx, 0L); PhotoPeople.saveCounts(ctx, tally, later) } }

        val need = (known[0]?.need ?: emptyList()).let { n -> n.map { it.photo }.distinct().take(NEED_PHOTOS).toSet().let { few -> n.filter { it.photo in few } } }
        val plan = PhotoWordsRules.plan(ids, p, PhotoPeopleRules.PER_RUN)
        val retry = if (plan.isEmpty() && later.tries.isNotEmpty() && PhotoPeople.laterDue(ctx)) later.tries.keys.toList() else emptyList()
        if (need.isEmpty() && plan.isEmpty() && retry.isEmpty()) {
            if (PhotoPeople.trimDue(ctx, today())) trimPhone(ctx, call, known, ids, p, tally, later) // 새 사진이 없는 날도 하루 한 번은 정리한다
            return PhotoPeopleRules.End.Finished
        }
        if (!finder.open()) return PhotoPeopleRules.End.ModelFailed
        try {
            val over = { isStopped || SystemClock.elapsedRealtime() > until }
            fun look(id: Long): PhotoFaceReader.Read? {
                val m = byId[id] ?: return null
                PhotoPeople.reading(ctx, id)
                return finder.phone(m)
            }
            // 4. 숫자값이 비어 다시 만들어야 할 얼굴(화면이 옮기거나 뺀 얼굴)부터.
            if (need.isNotEmpty()) {
                val got = ArrayList<PhotoPeopleRules.Filled>()
                for ((photo, faces) in need.groupBy { it.photo }) {
                    if (over()) break
                    val read = look(photo)
                    if (read == null && photo in byId) continue // 이번에 못 읽음: 다음 실행이 다시
                    for (n in faces) got += PhotoPeopleRules.Filled(n, read?.faces?.firstOrNull { PhotoPeopleSmall.sameFace(it.box, n.box) }?.vec)
                }
                PhotoPeople.markDirty(ctx, true)
                val sent = PhotoPeopleRules.fill(got, known, newId, call)
                if (sent is PhotoPeopleRules.Sent.Failed) Log.w(PhotoPeople.TAG, "fill " + sent.reason)
                else if (sent != PhotoPeopleRules.Sent.Ok) return PhotoPeopleRules.endOf(sent)
            }
            // 5. 사진 훑기: 새 사진 → 처음 전체의 남은 것. 다 봤으면 못 읽었던 사진.
            for ((n, chunk) in (plan.ifEmpty { retry }).chunked(PhotoPeopleRules.CHUNK).withIndex()) {
                if (over()) break
                if (PhotoPeople.budget(ctx).spent(today())) return PhotoPeopleRules.End.Capped
                // 이미 있는 얼굴 줄(앞 판이 올린 것, 앞선 실행이 올리고 진행 위치를 못 적은 것)의 상자를 받아 같은 얼굴은 두 줄로 올리지 않는다.
                val seenReply = call(PhotoPeopleRules.Ask("GET", null) { PhotoPeopleRules.seenUrl(it, chunk) to null })
                PhotoPeopleRules.sent(seenReply).let { if (it != PhotoPeopleRules.Sent.Ok) return PhotoPeopleRules.endOf(it) }
                val seen = PhotoPeopleRules.seenFaces(seenReply.body) ?: return PhotoPeopleRules.End.SendFailed
                val done = ArrayList<Long>()
                val fresh = ArrayList<PhotoPeopleRules.Fresh>()
                for (id in chunk) {
                    if (over()) break
                    done += id
                    // 전에 못 읽은 사진은 처음 훑을 때 건너뛰고 맨 뒤에 다시 본다.
                    if (plan.isNotEmpty() && id in later.tries) continue
                    val read = look(id)
                    if (read == null) {
                        if (isStopped) { done.removeAt(done.lastIndex); break } // 안드로이드가 멈춘 것: 못 읽은 것으로 세지 않는다
                        lost(id)
                        continue
                    }
                    later = later.done(id)
                    tally = tally.plus(read.found, read.faces.size, read.skips)
                    val day = PhotoWordsRules.day(byId.getValue(id).takenMs, SEOUL)
                    fresh += PhotoPeopleSmall.missing(read.faces.mapIndexed { i, g -> PhotoPeopleRules.Fresh(id, i, g.box, g.quality, g.vec, day) }, seen[id] ?: emptyList())
                }
                if (done.isEmpty()) break
                if (fresh.isNotEmpty()) PhotoPeople.markDirty(ctx, true)
                val sent = PhotoPeopleRules.upload(fresh, known, newId, call)
                if (sent != PhotoPeopleRules.Sent.Ok) {
                    if (sent is PhotoPeopleRules.Sent.Failed) Log.w(PhotoPeople.TAG, "send " + sent.reason)
                    return PhotoPeopleRules.endOf(sent)
                }
                if (plan.isNotEmpty()) {
                    p = PhotoWordsRules.advance(p, done, ids)
                    PhotoPeople.saveProgress(ctx, p)
                }
                PhotoPeople.saveCounts(ctx, tally, later)
                if (n % COPY_EVERY == COPY_EVERY - 1) keepCopy(ctx, who, known[0])
                if (done.size < chunk.size) break
            }
            trimPhone(ctx, call, known, ids, p, tally, later)
        } finally {
            PhotoPeople.reading(ctx, 0L)
        }
        return if (PhotoWordsRules.plan(ids, p, 1).isEmpty()) PhotoPeopleRules.End.Finished else PhotoPeopleRules.End.Leftover
    }

    /** 원드라이브 사진 훑기 한 몫(차례는 PhotoPeopleDriveRules.run). 폰 사진을 일부만 볼 수 있으면 '폰에서 지워짐'을 가리지 않는다. */
    private fun drive(
        ctx: Context, session: WidgetSession, who: String, finder: Finder, list: List<PhoneMediaRules.Media>, until: Long,
        known: Array<PhotoPeopleRules.Known?>, send: (PhotoPeopleRules.Ask) -> PhotoPeopleRules.Reply,
    ): PhotoPeopleRules.End {
        val store = PhotoPeople.driveStore(ctx, who)
        val state = store.read()
        val io = object : PhotoPeopleDriveRules.Io {
            private var savedAt = SystemClock.elapsedRealtime()

            override fun call(ask: PhotoPeopleRules.Ask): PhotoPeopleRules.Reply = send(ask).also { r ->
                if (ask.slow) PhotoPeople.saveDriveBudget(ctx, PhotoPeople.driveBudget(ctx).used(today(), (r.body?.length ?: 0).toLong()))
            }

            override fun thumb(url: String): PhotoPeopleDriveRules.Thumb = session.driveThumb(url)

            override fun ready(): Boolean = finder.open()

            override fun faces(id: String, day: String, bytes: ByteArray): PhotoPeopleDriveRules.Look? = finder.drive(bytes)?.let { r ->
                PhotoPeopleDriveRules.Look(r.found, r.skips, r.faces.mapIndexed { i, g -> PhotoPeopleRules.Fresh(0L, i, g.box, g.quality, g.vec, day, id) })
            }

            override fun reading(mark: String?) = PhotoPeople.readingDrive(ctx, mark)

            override fun wasReading(): String? = PhotoPeople.wasReadingDrive(ctx)

            override fun uploading() = PhotoPeople.markDirty(ctx, true)

            override fun stop(): Boolean = isStopped || SystemClock.elapsedRealtime() > until

            override fun spent(): Boolean = PhotoPeople.budget(ctx).spent(today()) || PhotoPeople.driveBudget(ctx).on(today()).bytes >= PhotoPeopleDriveRules.DAY_BYTES

            override fun save(s: PhotoPeopleDriveRules.State, end: Boolean) {
                val at = SystemClock.elapsedRealtime()
                if (!end && at - savedAt < SAVE_MS) return
                savedAt = at
                store.write(s)
                if (!end) keepCopy(ctx, who, known[0]) // 끝에는 run()이 적는다
            }

            override fun now(): Long = System.currentTimeMillis()

            override fun newId(): String = UUID.randomUUID().toString()
        }
        val before = state.seen.size to state.tally
        val end = PhotoPeopleDriveRules.run(state, list, PhoneMedia.access(ctx) == PhoneMediaRules.Access.FULL, known, io)
        // 이번에 본 것이 있으면 서버 정리(줄 상한·넘는 숫자값)와 훑은 개수. 상한은 폰 사진 얼굴과 함께 센다.
        if (before != state.seen.size to state.tally) {
            trim(ctx, send, known, PhotoPeopleSmall.trimBody(state.tally, minOf(state.seen.size, state.total), state.total, state.later.size, PhotoPeopleDriveRules.SOURCE))
        }
        return end
    }

    /** 얼굴 찾기(ML Kit)와 숫자값 모델. 볼 사진이 있을 때 한 번 열고(그때 오늘 돈 횟수를 센다) 실행이 끝나면 닫는다. */
    private inner class Finder(private val ctx: Context) : AutoCloseable {
        private var detector: FaceDetector? = null
        private var embedder: PhotoFaceProbe.Embedder? = null

        fun open(): Boolean {
            if (embedder != null) return true
            PhotoPeople.saveBudget(ctx, PhotoPeople.budget(ctx).started(today()))
            embedder = PhotoFaceProbe.openEmbedder(ctx) ?: return false
            detector = PhotoFaceReader.detector()
            return true
        }

        override fun close() {
            detector?.let { d -> WidgetGuard.run { d.close() } }
            embedder?.close()
        }

        fun phone(m: PhoneMediaRules.Media): PhotoFaceReader.Read? = PhotoFaceReader.read(ctx, detector!!, embedder, m)

        fun drive(bytes: ByteArray): PhotoFaceReader.Read? = PhotoFaceReader.read(detector!!, embedder, bytes)
    }

    private fun trimPhone(
        ctx: Context, call: (PhotoPeopleRules.Ask) -> PhotoPeopleRules.Reply, known: Array<PhotoPeopleRules.Known?>,
        ids: List<Long>, p: PhotoWordsRules.Progress, tally: PhotoPeopleSmall.Tally, later: PhotoPeopleSmall.Later,
    ) {
        val (seen, total) = PhotoWordsRules.counted(ids, p)
        trim(ctx, call, known, PhotoPeopleSmall.trimBody(tally, seen, total, later.tries.size))
    }

    /** 6. 서버 정리 한 번: 넘는 숫자값 비우기, 줄 상한, 훑은 개수(숫자만). 실패해도 모은 것은 맞다(다음 실행이 다시). */
    private fun trim(
        ctx: Context, call: (PhotoPeopleRules.Ask) -> PhotoPeopleRules.Reply, known: Array<PhotoPeopleRules.Known?>, body: String,
    ) {
        val reply = call(PhotoPeopleRules.Ask("POST", null) { PhotoPeopleSmall.TRIM_URL to body })
        when (val sent = PhotoPeopleRules.sent(reply)) {
            PhotoPeopleRules.Sent.Ok -> PhotoPeople.trimmed(ctx, today())
            is PhotoPeopleRules.Sent.Failed -> Log.w(PhotoPeople.TAG, "trim " + sent.reason)
            else -> Unit
        }
        if (PhotoPeopleSmall.gone(reply.body) > 0) known[0]?.distrust() // 지운 묶음을 사본에서도 뺀다
    }
}
