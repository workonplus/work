package kr.or.kptu.work

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.SystemClock
import android.util.Log
import android.util.Size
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
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.FaceDetection
import com.google.mlkit.vision.face.FaceDetector
import com.google.mlkit.vision.face.FaceDetectorOptions
import java.io.File
import java.time.ZoneId
import java.util.UUID
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * PHOTO-사람 ③ 폰 앱 몫(설계 docs/design/photo-people.md 3-2·3-3절, 칸 약속 docs/design/photo-people-screen.md 1절, 규칙은 PhotoPeopleRules — JVM 시험):
 * 폰 사진에서 얼굴을 찾아(ML Kit, 앱에 묶인 모델) 숫자값을 만들고(SFace, 앱에 묶음) 내 작업공간 서버 표에 얼굴 줄을 올린다.
 * - 얼굴 계산은 폰 안에서만 한다. 사진은 작은 그림(loadThumbnail)만 읽고, 원본·작은 그림은 폰 밖으로 나가지 않는다.
 * - 폰 사진을 다 보면 이어서 원드라이브 사진을 본다(요청 #5404, 규칙·차례는 PhotoPeopleDriveRules): 작은 그림은 Microsoft에서 폰으로 바로 받고, 얼굴은 여기서 찾는다. 받은 그림은 메모리에서만 쓰고 버린다.
 * - 켜고 끄는 스위치는 없다(2026-12-11 사용자 결정). 서버 허용(photo_people)이 켜진 계정에서만 돈다:
 *   실행마다 먼저 서버 기능 목록을 한 번 묻고, 꺼져 있으면 사진을 훑지도 올리지도 않고 한 시간 쉰다. 서버가 쓰기를 거절(403)하면 7일 쉰다. 앱 판이 바뀌면 쉼을 푼다.
 * - 인터넷 연결일 때만. 배터리·데이터는 아끼지 않는다(2026-12-27 사용자 결정): 한 번에 8분씩, 남은 사진이 있으면 바로 이어 한다. 하루 200번·40MB는 고장 때의 안전선(원드라이브 목록·주소는 따로 15MB). 잠깐 실패는 3번까지만 다시 한다.
 * - 견줄 얼굴 숫자값은 앱이 떠 있는 동안 메모리에 두고 다음 실행이 다시 쓴다(PhotoPeopleRules.reuse — 실행마다 약 1.1MB를 새로 받지 않게).
 * - 진행 위치·오늘 쓴 양·쉬는 때는 앱 전용 설정 파일에(이 폰의 작업 상태 — 사용자 데이터가 아님). 얼굴 숫자값·상자는 폰에 저장하지 않는다.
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
        return PhotoPeopleDriveRules.stateMessage(d, n, s.full)
    }

    fun resting(context: Context): Boolean = prefs(context).let { PhotoPeopleRules.resting(it.getLong(KEY_REST, 0L), System.currentTimeMillis(), it.getInt(KEY_REST_VER, 0), BuildConfig.VERSION_CODE) }

    fun rest(context: Context, ms: Long) {
        if (ms > 0L) prefs(context).edit().putLong(KEY_REST, System.currentTimeMillis() + ms).putInt(KEY_REST_VER, BuildConfig.VERSION_CODE).apply()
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
            session.only(session.userId()) { run(ctx, session) }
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

        /** 앞 실행이 받은 비교 얼굴(이 앱이 떠 있는 동안 메모리에만)과 그 주인·받은 때. RUNNING이 지켜 한 번에 한 실행만 만진다. */
        private val KNOWN = arrayOfNulls<PhotoPeopleRules.Known>(1)
        private var knownUser: String? = null
        private var knownAt = 0L

        private const val SAVE_MS = 60_000L
    }

    private fun today(): String = java.time.LocalDate.now().toString()

    private fun run(ctx: Context, session: WidgetSession): PhotoPeopleRules.End {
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
        // 2. 묶기 뒷정리(사진을 읽지 않고 서버 줄만): 숨긴 지 10분 지난 묶음 비우기, 자리 없는 얼굴 다시 묶기. 새 사진이 없어도 한다.
        val known = KNOWN
        val user = session.userId()
        known[0]?.let { k ->
            if (user != knownUser || SystemClock.elapsedRealtime() - knownAt > PhotoPeopleRules.KNOWN_MS || !PhotoPeopleRules.reuse(k, call)) known[0] = null
        }
        if (known[0] == null) {
            knownUser = user
            knownAt = SystemClock.elapsedRealtime()
        }
        PhotoPeopleRules.tidy(System.currentTimeMillis(), known, { UUID.randomUUID().toString() }, call).let { sent ->
            // 잠깐 실패는 적어만 두고 사진 훑기를 이어 간다(정리는 다음 실행이 다시). 로그인 풀림·서버 거절만 여기서 멈춘다.
            if (sent is PhotoPeopleRules.Sent.Failed) {
                Log.w(PhotoPeople.TAG, "tidy " + sent.reason)
                known[0] = null
            } else if (sent != PhotoPeopleRules.Sent.Ok) {
                return PhotoPeopleRules.endOf(sent)
            }
        }
        val list = WidgetGuard.get { PhotoPeople.photos(ctx, fresh = true) } ?: return PhotoPeopleRules.End.ListFailed
        PhotoPeople.saveBudget(ctx, PhotoPeople.budget(ctx).started(today()))
        val until = SystemClock.elapsedRealtime() + PhotoPeopleRules.RUN_MS
        Finder(ctx).use { finder ->
            val end = phone(ctx, finder, list, until, known, call)
            // 폰 사진을 다 본 뒤에만 원드라이브로 간다(같은 사진을 건너뛰려면 폰 쪽 얼굴 줄이 먼저 있어야 한다).
            if (end != PhotoPeopleRules.End.Finished || user == null) return end
            return drive(ctx, session, user, finder, list, until, known, call)
        }
    }

    /** 폰 사진 훑기 한 몫. 볼 사진이 없으면 모델을 열지 않고 Finished. */
    private fun phone(
        ctx: Context, finder: Finder, list: List<PhoneMediaRules.Media>, until: Long,
        known: Array<PhotoPeopleRules.Known?>, call: (PhotoPeopleRules.Ask) -> PhotoPeopleRules.Reply,
    ): PhotoPeopleRules.End {
        val byId = list.associateBy { it.id }
        val ids = list.map { it.id }
        var p = PhotoWordsRules.begin(ids, PhotoPeople.progress(ctx), PhotoPeopleRules.SCAN)
        PhotoPeople.saveProgress(ctx, p)
        val todo = PhotoWordsRules.plan(ids, p, PhotoPeopleRules.PER_RUN)
        if (todo.isEmpty()) return PhotoPeopleRules.End.Finished
        if (!finder.open()) return PhotoPeopleRules.End.ModelFailed
        for (chunk in todo.chunked(PhotoPeopleRules.CHUNK)) {
            if (isStopped || SystemClock.elapsedRealtime() > until) break
            if (PhotoPeople.budget(ctx).spent(today())) return PhotoPeopleRules.End.Capped
            // 이미 얼굴 줄이 있는 사진(앞선 실행이 올리고 진행 위치를 못 적었거나, 같은 번호를 다른 실행이 올림)은 다시 계산하지 않는다.
            val seenReply = call(PhotoPeopleRules.Ask("GET", null) { PhotoPeopleRules.seenUrl(it, chunk) to null })
            PhotoPeopleRules.sent(seenReply).let { if (it != PhotoPeopleRules.Sent.Ok) return PhotoPeopleRules.endOf(it) }
            val seen = PhotoPeopleRules.seenIds(seenReply.body) ?: return PhotoPeopleRules.End.SendFailed
            val done = ArrayList<Long>()
            val fresh = ArrayList<PhotoPeopleRules.Fresh>()
            for (id in chunk) {
                if (isStopped || SystemClock.elapsedRealtime() > until) break
                val m = byId[id]
                // 읽지 못한 사진(지워짐·깨짐)도 본 것으로 친다(다음에 막히지 않게).
                if (m != null && id !in seen) WidgetGuard.get { finder.phone(m) }?.let { fresh += it }
                done += id
            }
            if (done.isEmpty()) break
            val sent = PhotoPeopleRules.upload(fresh, known, { UUID.randomUUID().toString() }, call)
            if (sent != PhotoPeopleRules.Sent.Ok) {
                if (sent is PhotoPeopleRules.Sent.Failed) Log.w(PhotoPeople.TAG, "send " + sent.reason)
                return PhotoPeopleRules.endOf(sent)
            }
            p = PhotoWordsRules.advance(p, done, ids)
            PhotoPeople.saveProgress(ctx, p)
            if (done.size < chunk.size) break
        }
        return if (PhotoWordsRules.plan(ids, p, 1).isEmpty()) PhotoPeopleRules.End.Finished else PhotoPeopleRules.End.Leftover
    }

    /** 원드라이브 사진 훑기 한 몫(차례는 PhotoPeopleDriveRules.run). 폰 사진을 일부만 볼 수 있으면 '폰에서 지워짐'을 가리지 않는다. */
    private fun drive(
        ctx: Context, session: WidgetSession, user: String, finder: Finder, list: List<PhoneMediaRules.Media>, until: Long,
        known: Array<PhotoPeopleRules.Known?>, send: (PhotoPeopleRules.Ask) -> PhotoPeopleRules.Reply,
    ): PhotoPeopleRules.End {
        val store = PhotoPeople.driveStore(ctx, user)
        val state = store.read()
        val io = object : PhotoPeopleDriveRules.Io {
            private var savedAt = SystemClock.elapsedRealtime()

            override fun call(ask: PhotoPeopleRules.Ask): PhotoPeopleRules.Reply = send(ask).also { r ->
                if (ask.slow) PhotoPeople.saveDriveBudget(ctx, PhotoPeople.driveBudget(ctx).used(today(), (r.body?.length ?: 0).toLong()))
            }

            override fun thumb(url: String): PhotoPeopleDriveRules.Thumb = session.driveThumb(url)

            override fun ready(): Boolean = finder.open()

            override fun faces(id: String, day: String, bytes: ByteArray): List<PhotoPeopleRules.Fresh> = WidgetGuard.get { finder.drive(id, day, bytes) } ?: emptyList()

            override fun stop(): Boolean = isStopped || SystemClock.elapsedRealtime() > until

            override fun spent(): Boolean = PhotoPeople.budget(ctx).spent(today()) || PhotoPeople.driveBudget(ctx).on(today()).bytes >= PhotoPeopleDriveRules.DAY_BYTES

            override fun save(s: PhotoPeopleDriveRules.State, end: Boolean) {
                val at = SystemClock.elapsedRealtime()
                if (!end && at - savedAt < SAVE_MS) return
                savedAt = at
                store.write(s)
            }

            override fun now(): Long = System.currentTimeMillis()

            override fun newId(): String = UUID.randomUUID().toString()
        }
        return PhotoPeopleDriveRules.run(state, list, PhoneMedia.access(ctx) == PhoneMediaRules.Access.FULL, known, io)
    }

    /** 얼굴 찾기(ML Kit)와 숫자값 모델. 처음 쓸 때 한 번 열고 실행이 끝나면 닫는다. */
    private class Finder(private val ctx: Context) : AutoCloseable {
        private var detector: FaceDetector? = null
        private var embedder: PhotoFaceProbe.Embedder? = null

        fun open(): Boolean {
            if (embedder != null) return true
            embedder = PhotoFaceProbe.openEmbedder(ctx) ?: return false
            detector = FaceDetection.getClient(
                FaceDetectorOptions.Builder()
                    .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE)
                    .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL)
                    .setMinFaceSize(PhotoFaceRules.MIN_FACE_RATIO)
                    .build(),
            )
            return true
        }

        override fun close() {
            detector?.let { d -> WidgetGuard.run { d.close() } }
            embedder?.close()
        }

        fun phone(m: PhoneMediaRules.Media): List<PhotoPeopleRules.Fresh> =
            faces(ctx.contentResolver.loadThumbnail(PhoneMedia.uriOf(m), Size(PhotoFaceRules.THUMB, PhotoFaceRules.THUMB), null), m.id, null, PhotoWordsRules.day(m.takenMs, SEOUL))

        /** 받은 작은 그림(긴 변 640, 눈에 바로 선 방향). 모르는 형식이면 빈 목록. */
        fun drive(id: String, day: String, bytes: ByteArray): List<PhotoPeopleRules.Fresh> =
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.let { faces(it, 0L, id, day) } ?: emptyList()

        /** 그림 한 장의 얼굴들(큰 얼굴부터, 숫자값을 만들 수 있는 것만). 그림은 바로 버린다. */
        private fun faces(bmp: Bitmap, id: Long, drive: String?, day: String?): List<PhotoPeopleRules.Fresh> {
            try {
                val found = Tasks.await(detector!!.process(InputImage.fromBitmap(bmp, 0)), 30, TimeUnit.SECONDS)
                if (found.isNullOrEmpty()) return emptyList()
                val out = ArrayList<PhotoPeopleRules.Fresh>()
                for (f in PhotoFaceRules.biggest(found.map(PhotoFaceProbe::toFound))) {
                    if (PhotoFaceRules.skipOf(f, bmp.width) != null) continue
                    val box = PhotoPeopleRules.box(f.left, f.top, f.width, f.height, bmp.width, bmp.height) ?: continue
                    val mtx = PhotoFaceRules.align(f) ?: continue
                    val px = PhotoFaceProbe.crop(bmp, mtx)
                    val v = embedder!!.embed(px) ?: continue
                    out += PhotoPeopleRules.Fresh(id, out.size, box, PhotoPeopleRules.quality(f, bmp.width, PhotoPeopleRules.luma(px)), v, day, drive)
                }
                return out
            } finally {
                bmp.recycle()
            }
        }
    }
}
