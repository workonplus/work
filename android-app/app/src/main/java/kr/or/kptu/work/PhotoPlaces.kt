package kr.or.kptu.work

import android.content.Context
import android.os.PowerManager
import android.os.SystemClock
import android.util.AtomicFile
import androidx.exifinterface.media.ExifInterface
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * 사진 장소별 보기(이슈 #5455): 폰 사진 위치를 폰 안에 모아 둔다(규칙은 PhotoPlacesRules, 약속은 docs/design/photo-more-features.md 4절 ⑤-2).
 * - 저절로: 앱을 열 때 주기 작업을 건다. 충전 중 + 화면 꺼짐일 때만, 바뀐 사진만 읽는다. 사람이 [지금 읽기]를 누르면 바로 읽는다.
 * - '사진 위치 정보' 허락이 없으면 읽지 않는다(가려진 위치를 '위치 없음'으로 잘못 적지 않게).
 * - 좌표는 앱 전용 폴더의 파일 하나에만(백업에서 빠짐). 서버로 보내지 않고 로그에도 쓰지 않는다(예외 클래스 이름만).
 */
object PhotoPlaces {
    private const val WORK = "photo-places"
    private const val FILE = "photo-places.tsv"

    /** 이 판에 기능이 있는지(플레이 판은 폰 사진 보기·사진 위치 허락이 없다). */
    val available: Boolean get() = BuildConfig.PHONE_GALLERY

    private val lock = Any()
    @Volatile private var known: Map<Long, PhotoPlacesRules.Entry>? = null
    private val fileLock = Any()
    /** 사람이 눌러 읽는 중(기다리는 동안 포함): 저절로 읽던 것은 자리를 내준다. */
    @Volatile private var asked = false
    /** 알림을 받을 곳. 화면이 다시 만들어진 뒤 또 누르면 새 화면으로 바뀐다. */
    @Volatile private var listener: ((String) -> Unit)? = null
    private val worker by lazy { Executors.newSingleThreadExecutor { r -> Thread(r, "phone-places").apply { isDaemon = true; priority = Thread.MIN_PRIORITY } } }

    fun ready(context: Context): Boolean =
        available && PhoneMedia.access(context) != PhoneMediaRules.Access.NONE && PhotoMeta.locationAllowed(context)

    /** 앱을 열 때: 충전 중일 때만 도는 주기 작업을 건다(화면이 켜져 있으면 작업이 스스로 쉰다). */
    fun sync(context: Context) {
        val wm = WorkManager.getInstance(context.applicationContext)
        if (!available) {
            wm.cancelUniqueWork(WORK)
            return
        }
        val req = PeriodicWorkRequest.Builder(PhotoPlacesWorker::class.java, PhotoPlacesRules.PERIOD_HOURS, TimeUnit.HOURS)
            .setConstraints(Constraints.Builder().setRequiresCharging(true).build())
            .setBackoffCriteria(BackoffPolicy.LINEAR, PhotoPlacesRules.BACKOFF_MIN, TimeUnit.MINUTES)
            .build()
        wm.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, req)
    }

    fun screenOn(context: Context): Boolean =
        (context.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isInteractive ?: true

    /** places 읽기의 답(뒤 스레드 — WebView 요청 가로채기에서 부른다). list = 끈 폴더를 뺀 폰 사진. */
    fun json(context: Context, list: List<PhoneMediaRules.Media>): String =
        PhotoPlacesRules.placesJson(list, load(context), PhotoMeta.locationAllowed(context), asked)

    /** 사람이 누른 [지금 읽기]: 조건 없이 바로, 남은 것을 모두. say = 다리로 보낼 알림 글(뒤 스레드에서 부른다). */
    fun readNow(context: Context, say: (String) -> Unit) {
        val app = context.applicationContext
        listener = say
        if (asked) return
        asked = true
        worker.execute {
            try {
                pass(app, { listener?.invoke(it) }) { false }
            } catch (e: Exception) {
                PhoneMedia.logEdit("places-read", e)
            } finally {
                asked = false
                listener?.invoke(stateNow(app))
            }
        }
    }

    /** 저절로 읽기. 다 읽었으면 true, 화면이 켜졌거나 시간이 다 되어 남았으면 false. */
    fun readQuiet(context: Context, stopped: () -> Boolean): Boolean {
        val until = SystemClock.elapsedRealtime() + PhotoPlacesRules.RUN_MS
        return pass(context.applicationContext, null) { asked || stopped() || screenOn(context) || SystemClock.elapsedRealtime() > until }
    }

    private fun stateNow(context: Context): String {
        val list = try { PhoneMedia.all(context) } catch (_: Exception) { emptyList() }
        return PhotoPlacesRules.sayMessage(PhotoMeta.locationAllowed(context), false, PhotoPlacesRules.left(list, load(context)), list.count { !it.video })
    }

    private fun pass(context: Context, say: ((String) -> Unit)?, stop: () -> Boolean): Boolean = synchronized(lock) {
        if (!ready(context)) return true
        val list = PhoneMedia.all(context, fresh = true)
        val total = list.count { !it.video }
        val before = load(context)
        val map = LinkedHashMap(PhotoPlacesRules.prune(before, list, PhoneMedia.access(context) == PhoneMediaRules.Access.FULL))
        val todo = PhotoPlacesRules.plan(list, map)
        var left = PhotoPlacesRules.left(list, map)
        var dirty = if (map.size != before.size) 1 else 0
        var saidAt = 0L
        var done = true
        try {
            for (m in todo) {
                // 읽는 사이 허락을 거두면 가려진 위치를 '없음'으로 적게 되므로 장마다 다시 본다.
                if (stop() || !PhotoMeta.locationAllowed(context)) {
                    done = false
                    break
                }
                if (PhotoPlacesRules.unread(map[m.id], m)) left--
                map[m.id] = read(context, m, map[m.id])
                if (++dirty >= PhotoPlacesRules.SAVE_EVERY) {
                    save(context, map)
                    dirty = 0
                }
                val now = SystemClock.elapsedRealtime()
                if (say != null && now - saidAt >= PhotoPlacesRules.SAY_MS) {
                    saidAt = now
                    say(PhotoPlacesRules.sayMessage(true, true, left, total))
                }
            }
        } finally {
            if (dirty > 0) save(context, map)
        }
        done
    }

    private fun read(context: Context, m: PhoneMediaRules.Media, before: PhotoPlacesRules.Entry?): PhotoPlacesRules.Entry {
        var loc: DoubleArray? = null
        val ok = try {
            context.contentResolver.openInputStream(PhotoMeta.original(context, PhoneMedia.uriOf(m)))?.use { s ->
                loc = ExifInterface(s).latLong
                true
            } ?: false
        } catch (e: Exception) {
            PhoneMedia.logEdit("places-file", e)
            false
        }
        return PhotoPlacesRules.entry(m, loc, ok, before)
    }

    private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, FILE))

    private fun load(context: Context): Map<Long, PhotoPlacesRules.Entry> = known ?: synchronized(fileLock) {
        known ?: (try {
            PhotoPlacesRules.decode(String(file(context).readFully(), Charsets.UTF_8))
        } catch (_: Exception) {
            emptyMap()
        }).also { known = it }
    }

    private fun save(context: Context, map: Map<Long, PhotoPlacesRules.Entry>) = synchronized(fileLock) {
        val copy = LinkedHashMap(map)
        known = copy
        val f = file(context)
        var out: java.io.FileOutputStream? = null
        try {
            out = f.startWrite()
            out.write(PhotoPlacesRules.encode(copy).toByteArray(Charsets.UTF_8))
            f.finishWrite(out)
        } catch (e: Exception) {
            if (out != null) f.failWrite(out)
            PhoneMedia.logEdit("places-save", e)
        }
        Unit
    }
}

/** 충전 중에 도는 주기 작업. 화면이 켜져 있거나 덜 읽었으면 조금 뒤 다시 본다. 허락이 없으면 조용히 끝난다. */
class PhotoPlacesWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val ctx = applicationContext
        if (!PhotoPlaces.ready(ctx)) return Result.success()
        if (PhotoPlaces.screenOn(ctx)) return Result.retry()
        return try {
            if (PhotoPlaces.readQuiet(ctx) { isStopped }) Result.success() else Result.retry()
        } catch (e: Exception) {
            PhoneMedia.logEdit("places-work", e)
            Result.retry()
        }
    }
}
