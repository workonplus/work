package kr.or.kptu.work

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.ForegroundInfo
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.io.File

/**
 * APP-뒤에서올리기 1단계(설계 docs/design/phone-widget-auth.md 16절): 웹 화면이 넘긴 사진·파일을 뒤에서 올린다. 규칙은 BackUploadRules(JVM 시험).
 * 1) MainActivity의 up: 다리가 조각을 앱 전용·백업 제외 폴더(noBackupFilesDir/back-upload/<묶음>)에 쓴다(BackUploadStore).
 * 2) up:go에서 묶음을 닫고 BackUploadWorker(WorkManager, 인터넷 연결 조건)를 건다. 화면이 살아 있을 필요가 없다.
 * 3) Worker가 위젯 세션으로 지금 서버 입구(library-files)에 한 개씩 올린다. 끝낸 파일은 바로 지우고 결과를 묶음에 적는다.
 * 4) 묶음이 바뀔 때마다 화면이 살아 있으면 알린다(listener → up:job). 다 되면 토스트 한 줄.
 *    일시 오류는 저절로 다시(최대 3번), 그래도 안 되면 한 줄 알리고 남은 파일은 두었다가 앱 화면이 열리면(up:hello) 다시 건다.
 * 위젯 [사진](QuickPhoto)과 폴더·작업 이름·서버 입구가 다르다.
 * 5) S67-38: 올리는 동안 앞쪽 작업 알림('사진 2장 올리는 중 · 1/2', BackUploadNote)을 띄워 앱을 나가도·화면을 꺼도 시스템이 작업을 멈추지 않게 한다
 *    (WorkManager setForeground, 종류 dataSync). 알림을 띄우지 못하는 때(뒤에서 다시 걸린 작업 등)는 알림 없이 그대로 올린다.
 * 서버·DB·Edge 변경 없음. 더한 안드로이드 권한은 앞쪽 작업 종류 FOREGROUND_SERVICE_DATA_SYNC 하나(사용자에게 묻지 않는 권한). 내보내는 부품 없음.
 * 파일 이름·토큰·응답은 로그·알림에 남기지 않는다.
 */
object BackUpload {
    private const val DIR = "back-upload"
    /** APP-뒤에서받기 ①(요청 #4226): 클라우드 → 폰 받기 묶음 기록(BackDownStore). 받는 바이트는 받을 폰 폴더의 숨긴 임시 파일에. */
    private const val DOWN_DIR = "back-down"
    /** APP-뒤에서올리기 ②(요청 #4226 ②): 이 폰 → 클라우드 올리기 묶음 기록(BackPutStore). 바이트는 두지 않고 폰 원본을 그 자리에서 읽는다. */
    private const val PUT_DIR = "back-put"
    const val EXTRA_BATCH = "batch"
    /** 묶음 종류(없으면 올리기). BackDownRules.KIND면 받기. */
    const val EXTRA_KIND = "kind"
    /** 받기 전에 남겨 둘 폰 빈 공간(이보다 모자라면 넘겨받지 않고 웹이 지금 길로 올린다). */
    private const val SPACE_MARGIN = 64L * 1024 * 1024

    /** 화면(MainActivity)이 살아 있을 때 묶음이 바뀌었음을 받는 곳. 묶음 이름만 넘긴다. */
    @Volatile
    var listener: ((String) -> Unit)? = null

    /** 백업에서 빠지는 앱 전용 폴더(다른 앱이 못 읽음). 캐시가 아니어서 올리기 전에 폰이 지우지 않는다. */
    fun store(context: Context): BackUploadStore = BackUploadStore(File(context.noBackupFilesDir, DIR).apply { mkdirs() })

    fun downStore(context: Context): BackDownStore = BackDownStore(File(context.noBackupFilesDir, DOWN_DIR).apply { mkdirs() })

    fun putStore(context: Context): BackPutStore = BackPutStore(File(context.noBackupFilesDir, PUT_DIR).apply { mkdirs() })

    private fun dirOf(context: Context, kind: String?) =
        File(context.noBackupFilesDir, when (kind) { BackDownRules.KIND -> DOWN_DIR; BackPutRules.KIND -> PUT_DIR; else -> DIR })

    /** 요청 4992: 묶음을 맡긴 사람. */
    fun owners(context: Context, kind: String? = null) = BatchOwners(dirOf(context, kind))

    /** 지금 로그인한 사람의 묶음인가(로그인이 없으면 주인이 적힌 묶음은 아니다). */
    private fun mine(context: Context, kind: String?): (String) -> Boolean {
        val who = WidgetGuard.get { WidgetHub.session(context.applicationContext) }?.takeIf { it.signedIn() }?.userId()
        val owners = owners(context, kind)
        return { batch -> owners.mine(batch, who) }
    }

    /** 화면에 보이고 이어 할 묶음 = 지금 로그인한 사람 것만. */
    fun myStore(context: Context): BackUploadStore = store(context).also { it.mine = mine(context, null) }
    fun myDownStore(context: Context): BackDownStore = downStore(context).also { it.mine = mine(context, BackDownRules.KIND) }
    fun myPutStore(context: Context): BackPutStore = putStore(context).also { it.mine = mine(context, BackPutRules.KIND) }

    /** 위젯 로그인이 있는지(뒤에서 올릴 수 있는지). 서버·세션을 직접 만지지 않고 여기를 거친다. */
    fun signedIn(context: Context): Boolean = WidgetGuard.get { WidgetHub.session(context.applicationContext).signedIn() } == true

    /** 이 크기를 받을 빈 공간이 있는지. */
    fun roomFor(context: Context, size: Long): Boolean =
        WidgetGuard.get { context.noBackupFilesDir.usableSpace > size + SPACE_MARGIN } == true

    /** 뒤에서 올리기를 맡긴다(묶음마다 이름 하나, 이미 기다리면 그대로). */
    fun start(context: Context, batch: String, kind: String? = null) {
        require(QuickPhotoRules.isBatch(batch))
        // 요청 4992: 맡긴 사람을 적어 둔다 — 그 뒤 다른 사람으로 바뀌면 보내지 않고 남겨 둔다.
        owners(context, kind).claim(batch, WidgetHub.session(context.applicationContext).userId())
        val data = Data.Builder().putString(EXTRA_BATCH, batch)
        if (kind == BackDownRules.KIND || kind == BackPutRules.KIND) data.putString(EXTRA_KIND, kind)
        val builder = OneTimeWorkRequest.Builder(BackUploadWorker::class.java)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setInputData(data.build())
        if (WidgetRefresh.expedite(Build.VERSION.SDK_INT)) builder.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
        WorkManager.getInstance(context.applicationContext).enqueueUniqueWork("back-upload-$batch", ExistingWorkPolicy.KEEP, builder.build())
    }

    /**
     * 앱 화면이 열릴 때(up:hello): 위젯 로그인이 있으면 멈춰 있던 묶음을 다시 건다. 이미 도는 묶음은 그대로(KEEP).
     * 다시 건 묶음은 멈춘 까닭을 지워 '올리는 중'으로 보인다.
     */
    fun resume(context: Context): Int {
        if (!signedIn(context)) return 0
        val store = myStore(context)
        val pending = store.pending()
        pending.forEach { batch ->
            WidgetGuard.run {
                store.stop(batch, null)
                start(context, batch)
            }
        }
        // 뒤에서 받기 묶음도 같은 때 다시 건다(멈춘 까닭을 지워 '받는 중'으로). 3일 지난 묶음은 받던 임시 파일과 함께 지운다.
        val down = WidgetGuard.get { myDownStore(context) }
        if (down != null) {
            WidgetGuard.get { down.sweep() }?.let { gone -> WidgetGuard.run { BackDownFiles.dropTemps(gone) } }
            val waiting = WidgetGuard.get { down.pending() }.orEmpty()
            waiting.forEach { batch ->
                WidgetGuard.run {
                    down.stop(batch, null)
                    start(context, batch, BackDownRules.KIND)
                }
            }
            return pending.size + waiting.size + resumePut(context)
        }
        return pending.size + resumePut(context)
    }

    /** 뒤에서 올리기 ②(이 폰 → 클라우드) 묶음도 같은 때 다시 건다. 3일 지난 묶음 기록은 지운다(폰 원본·클라우드에는 손대지 않음). */
    private fun resumePut(context: Context): Int {
        val put = WidgetGuard.get { myPutStore(context) } ?: return 0
        WidgetGuard.run { put.sweep() }
        val waiting = WidgetGuard.get { put.pending() }.orEmpty()
        waiting.forEach { batch ->
            WidgetGuard.run {
                put.stop(batch, null)
                start(context, batch, BackPutRules.KIND)
            }
        }
        return waiting.size
    }

    fun changed(batch: String) {
        val l = listener ?: return
        WidgetGuard.run { l(batch) }
    }
}

/** 묶음 하나를 올린다(BackUploadRules.run). 결과는 토스트 한 줄과 화면 알림(up:job)으로만 알린다. */
class BackUploadWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    /** 급한 작업이 안드로이드 11 이하에서 앞쪽 작업으로 돌 때 쓰는 알림(묶음을 읽기 전이라 숫자 없이). */
    override fun getForegroundInfo(): ForegroundInfo = BackUploadNote.info(applicationContext, true, 0, 0)

    override fun doWork(): Result {
        if (inputData.getString(BackUpload.EXTRA_KIND) == BackDownRules.KIND) return down()
        if (inputData.getString(BackUpload.EXTRA_KIND) == BackPutRules.KIND) return put()
        val ctx = applicationContext
        val batch = inputData.getString(BackUpload.EXTRA_BATCH)
        if (!QuickPhotoRules.isBatch(batch)) return Result.success()
        val store = BackUpload.store(ctx)
        if (!store.exists(batch!!) || store.total(batch) <= 0) return Result.success()
        val left = store.items(batch).size
        val total = store.total(batch)
        // 이미 끝난 묶음(같은 작업이 한 번 더 돈 경우)은 다시 알리지 않는다.
        if (left <= 0) return Result.success()
        val failed = { reason: String -> BackUploadRules.Run.Stopped(reason, true, left, total) }
        // S67-38: 올리는 동안 알림을 띄워 앞쪽 작업으로 돈다(앱을 나가도·화면을 꺼도 끝까지). 못 띄우면(뒤에서 다시 걸림 등) 알림 없이 그대로.
        val photos = WidgetGuard.get { store.photosOnly(batch) } ?: true
        // S70-45: 플레이 판은 앞쪽 서비스가 없다(FG_SERVICES=false) → 알림 없는 보통 작업으로 올린다(시스템이 멈추면 WorkManager가 남은 것부터 다시).
        val front = { done: Int -> if (BuildConfig.FG_SERVICES) WidgetGuard.run { setForegroundAsync(BackUploadNote.info(ctx, photos, done, total)).get() } }
        front(total - left)
        // 다시 도는 묶음은 '멈춤' 표시를 지운다(화면에는 '올리는 중').
        WidgetGuard.run { store.stop(batch, null) }
        val session = WidgetGuard.get { WidgetHub.session(ctx) }
        val run = if (session == null) failed(BackUploadRules.INTERNAL) else {
            WidgetGuard.get { session.only(BackUpload.owners(ctx).of(batch)) {
                BackUploadRules.run(store, batch, after = {
                    BackUpload.changed(batch)
                    front(total - (WidgetGuard.get { store.items(batch).size } ?: 0))
                }) { item, target ->
                    // 시스템이 이 작업을 멈췄으면(시간 한도 등) 새 파일을 시작하지 않는다. WorkManager가 다시 걸면 남은 것부터 잇는다.
                    if (isStopped) BackUploadRules.One.Failed(BackUploadRules.INTERNAL, true)
                    else session.uploadLibrary(item.file, item.name, item.type, target, item.fields)
                }
            } } ?: failed(BackUploadRules.INTERNAL)
        }
        when (run) {
            is BackUploadRules.Run.Done -> if (run.total > 0) QuickPhoto.toast(ctx, BackUploadRules.doneText(run))
            is BackUploadRules.Run.Stopped -> {
                // 시스템이 멈춘 작업은 알리지 않는다(WorkManager가 스스로 다시 건다).
                if (isStopped) return Result.retry()
                // 인터넷·서버 일시 오류는 WorkManager가 조금 뒤 저절로 다시(최대 3번). 그래도 안 되면 한 줄 알리고 남은 파일은 둔다.
                if (BackUploadRules.autoRetry(run, runAttemptCount)) return Result.retry()
                WidgetGuard.run { store.stop(batch, run.reason) }
                QuickPhoto.toast(ctx, BackUploadRules.stoppedText(run))
            }
        }
        BackUpload.changed(batch)
        return Result.success()
    }

    /**
     * APP-뒤에서받기 ①(요청 #4226): 클라우드 → 폰 받기 묶음 하나(BackDownRules.run). 같은 앞쪽 작업 알림 자리에 '파일 3/12 받는 중'.
     * 끝나면 알림 한 줄(BackUploadNote.done), 인터넷·서버 일시 오류는 저절로 다시(최대 3번), 그래도 안 되면 남은 개수를 알리고 앱을 열면 이어 받는다.
     */
    private fun down(): Result {
        val ctx = applicationContext
        val batch = inputData.getString(BackUpload.EXTRA_BATCH)
        if (!QuickPhotoRules.isBatch(batch)) return Result.success()
        val store = BackUpload.downStore(ctx)
        val job = store.job(batch!!) ?: return Result.success()
        if (batch !in store.pending()) return Result.success()
        val total = job.items.size
        val front: () -> Unit = { if (BuildConfig.FG_SERVICES) WidgetGuard.run { setForegroundAsync(BackUploadNote.downInfo(ctx, store.results(batch).size, total, job.mode)).get() } }
        front()
        WidgetGuard.run { store.stop(batch, null) }
        BackUpload.changed(batch)
        val root = BackDownFiles.root()
        val session = WidgetGuard.get { WidgetHub.session(ctx) }
        val run: BackDownRules.Run = if (root == null || !PhoneFiles.granted()) {
            BackDownRules.Run.Stopped(BackDownRules.PERMISSION, false, store.left(batch).size, total)
        } else if (session == null) {
            BackDownRules.Run.Stopped(BackDownRules.INTERNAL, true, store.left(batch).size, total)
        } else {
            WidgetGuard.get { session.only(BackUpload.owners(ctx, BackDownRules.KIND).of(batch)) { downRun(store, batch, root, session, front) } } ?: BackDownRules.Run.Stopped(BackDownRules.INTERNAL, true, store.left(batch).size, total)
        }
        when (run) {
            is BackDownRules.Run.Done -> BackUploadNote.done(ctx, BackDownRules.doneText(run))
            is BackDownRules.Run.Stopped -> {
                if (isStopped) return Result.retry()
                if (BackDownRules.autoRetry(run, runAttemptCount)) return Result.retry()
                WidgetGuard.run { store.stop(batch, run.reason) }
                BackUploadNote.done(ctx, BackDownRules.stoppedText(run))
            }
        }
        BackUpload.changed(batch)
        return Result.success()
    }

    /**
     * APP-뒤에서올리기 ②(요청 #4226 ②): 이 폰 → 클라우드 올리기 묶음 하나(BackPutRules.run). 같은 앞쪽 작업 알림 자리에 '파일 3/12 클라우드로 올리는 중'.
     * 끝나면 알림 한 줄, 인터넷·서버 일시 오류는 저절로 다시(최대 3번), 그래도 안 되면 남은 개수를 알리고 앱을 열면 이어 올린다.
     */
    private fun put(): Result {
        val ctx = applicationContext
        val batch = inputData.getString(BackUpload.EXTRA_BATCH)
        if (!QuickPhotoRules.isBatch(batch)) return Result.success()
        val store = BackUpload.putStore(ctx)
        val job = store.job(batch!!) ?: return Result.success()
        if (batch !in store.pending()) return Result.success()
        val total = job.items.size
        val front: () -> Unit = { if (BuildConfig.FG_SERVICES) WidgetGuard.run { setForegroundAsync(BackUploadNote.putInfo(ctx, store.results(batch).size, total, job.mode)).get() } }
        front()
        WidgetGuard.run { store.stop(batch, null) }
        BackUpload.changed(batch)
        val root = BackDownFiles.root()
        val session = WidgetGuard.get { WidgetHub.session(ctx) }
        val run: BackPutRules.Run = if (root == null || !PhoneFiles.granted()) {
            BackPutRules.Run.Stopped(BackPutRules.PERMISSION, false, store.left(batch).size, total)
        } else if (session == null) {
            BackPutRules.Run.Stopped(BackPutRules.INTERNAL, true, store.left(batch).size, total)
        } else {
            var lastDone = -1
            WidgetGuard.get { session.only(BackUpload.owners(ctx, BackPutRules.KIND).of(batch)) {
                BackPutRules.run(
                    store, batch, root,
                    stopped = { isStopped },
                    after = {
                        BackUpload.changed(batch)
                        val n = store.results(batch).size
                        if (n != lastDone) {
                            lastDone = n
                            front()
                        }
                    },
                    call = { body -> session.cloudCall(body) },
                    put = { source, url, file, start, end, size -> session.cloudPut(source, url, file, start, end, size) },
                )
            } } ?: BackPutRules.Run.Stopped(BackPutRules.INTERNAL, true, store.left(batch).size, total)
        }
        when (run) {
            is BackPutRules.Run.Done -> BackUploadNote.done(ctx, BackPutRules.doneText(run))
            is BackPutRules.Run.Stopped -> {
                if (isStopped) return Result.retry()
                if (BackPutRules.autoRetry(run, runAttemptCount)) return Result.retry()
                WidgetGuard.run { store.stop(batch, run.reason) }
                BackUploadNote.done(ctx, BackPutRules.stoppedText(run))
            }
        }
        BackUpload.changed(batch)
        return Result.success()
    }

    private fun downRun(store: BackDownStore, batch: String, root: File, session: WidgetSession, front: () -> Unit): BackDownRules.Run {
        val ctx = applicationContext
        var lastDone = -1
        return BackDownRules.run(
            store, batch, root,
            stopped = { isStopped },
            after = {
                BackUpload.changed(batch)
                val n = store.results(batch).size
                if (n != lastDone) {
                    lastDone = n
                    front()
                }
            },
            scan = { f -> BackDownFiles.scan(ctx, f) },
            trash = { source, ids -> session.cloudTrash(source, ids) },
            fetch = { item, start, end -> session.cloudPiece(item.source, item.id, start, end) },
        )
    }
}

/**
 * S67-38: 뒤에서 올리는 동안의 알림 하나('사진 2장 올리는 중 · 1/2 · 앱을 나가거나 화면을 꺼도 끝까지 올려요').
 * 파일 이름·내용·대상은 싣지 않는다. 누르면 앱을 연다. 소리·진동 없음. 작업이 끝나면 WorkManager가 알림을 내린다.
 */
object BackUploadNote {
    private const val CHANNEL = "back-upload"
    const val NOTE_ID = 4410

    /** 끝·멈춤 알림(앞쪽 작업 알림과 다른 자리, 누르면 앱). 소리 없음. */
    private const val DONE_ID = 4411

    fun info(context: Context, photos: Boolean, done: Int, total: Int): ForegroundInfo {
        // 앱 최소 판(minSdk 29)부터 종류를 붙일 수 있다. 안드로이드 14+는 종류가 매니페스트(SystemForegroundService dataSync)와 같아야 한다.
        return ForegroundInfo(NOTE_ID, build(context, BackUploadRules.progressTitle(photos, total), if (total > 0) BackUploadRules.progressText(done, total) else null, done, total),
            ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    }

    /** APP-뒤에서받기 ①: 받는 동안 같은 알림 자리에 '파일 12개 폰으로 복사 중 · 파일 3/12 · 앱을 나가거나 화면을 꺼도 끝까지 받아요'. */
    fun downInfo(context: Context, done: Int, total: Int, mode: String): ForegroundInfo =
        ForegroundInfo(NOTE_ID, build(context, BackDownRules.progressTitle(total, mode), BackDownRules.progressText(done, total), done, total, down = true),
            ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)

    /** APP-뒤에서올리기 ②: 올리는 동안 같은 알림 자리에 '파일 12개 클라우드로 올리는 중 · 파일 3/12 · 앱을 나가거나 화면을 꺼도 끝까지 올려요'. */
    fun putInfo(context: Context, done: Int, total: Int, mode: String): ForegroundInfo =
        ForegroundInfo(NOTE_ID, build(context, BackPutRules.progressTitle(total, mode), BackPutRules.progressText(done, total), done, total),
            ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)

    /** 끝났거나 멈췄다는 한 줄(알림이 꺼져 있으면 조용히 넘어감 — 화면을 열면 진행 줄에 같은 결과가 보인다). */
    fun done(context: Context, text: String) {
        WidgetGuard.run {
            channel(context)
            val n = NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle(text)
                .setAutoCancel(true)
                .setSilent(true)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            n.setContentIntent(openIntent(context))
            context.getSystemService(NotificationManager::class.java)?.notify(DONE_ID, n.build())
        }
    }

    private fun channel(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java)
        if (nm?.getNotificationChannel(CHANNEL) == null) {
            nm?.createNotificationChannel(NotificationChannel(CHANNEL, "올리기·받기", NotificationManager.IMPORTANCE_LOW).apply {
                description = "사진·자료를 뒤에서 올리거나 받는 동안"
                setShowBadge(false)
            })
        }
    }

    /** 첫 화면 아이콘 이름은 바뀔 수 있어(AppIcon) 화면을 바로 가리킨다 — 알림이 떠 있는 동안 아이콘을 바꿔도 눌린다. */
    private fun openIntent(context: Context): PendingIntent = PendingIntent.getActivity(
        context, NOTE_ID,
        Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun build(context: Context, title: String, text: String?, done: Int, total: Int, down: Boolean = false): Notification {
        channel(context)
        val open = openIntent(context)
        val b = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(if (down) android.R.drawable.stat_sys_download else android.R.drawable.stat_sys_upload)
            .setContentTitle(title)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        b.setContentIntent(open)
        if (total > 0 && text != null) b.setContentText(text).setProgress(total, done.coerceIn(0, total), false)
        else b.setProgress(0, 0, true)
        return b.build()
    }
}
