package kr.or.kptu.work

import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.core.app.NotificationCompat
import androidx.work.BackoffPolicy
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
import java.util.concurrent.TimeUnit

/**
 * 공유 창 '복둥닷컴 저장한 글'을 받는 보이지 않는 화면(요청 4992, 2026-12-23 사용자 결정: 보던 브라우저에 그대로 머물고 작은 알림만).
 * 주소·제목만 읽어 뒤에서 넣기를 맡기고 그리기 전에 닫는다. 아래면 지금까지처럼 앱을 열어 웹이 넣는다(ShareToReadingOpen → MainActivity):
 * 앱 쪽 로그인(위젯과 같은 것)이 없거나 앱 화면에 로그인한 사람과 같은지 모름 · 주소가 없음(사진·글만) · 여기서 다듬지 않는 주소 · 맡기기 실패.
 * 다른 앱이 보낸 값은 믿지 않는다: SEND의 글·제목 글자만 읽고, http·https 주소 하나만 쓴다. 로그에 아무것도 남기지 않는다.
 */
class ShareSaveActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val from = intent
        if (savedInstanceState == null && from?.action == Intent.ACTION_SEND) {
            if (WidgetGuard.get { save(from) } != true) WidgetGuard.run { openApp(from) }
        }
        finish()
    }

    private fun save(from: Intent): Boolean {
        val pick = ShareUrlRules.pick(
            from.getCharSequenceExtra(Intent.EXTRA_SUBJECT)?.toString(),
            from.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString(),
        ) as? ShareUrlRules.Pick.Found ?: return false
        val session = WidgetHub.session(applicationContext)
        if (!session.sameAccount()) return false
        ShareSave.start(applicationContext, ShareSaveRules.Item(pick.url, pick.title, owner = session.userId() ?: return false))
        return true
    }

    /** 받은 글·파일만 새 의도에 옮겨 앱을 연다(보낸 앱이 적은 다른 값은 넘기지 않음). */
    private fun openApp(from: Intent) {
        val to = ShareSave.openIntent(this, from.getCharSequenceExtra(Intent.EXTRA_TEXT), from.getCharSequenceExtra(Intent.EXTRA_SUBJECT))
        to.type = from.type ?: "text/plain"
        val uri = androidx.core.content.IntentCompat.getParcelableExtra(from, Intent.EXTRA_STREAM, android.net.Uri::class.java)
        if (uri != null && uri.scheme == "content") {
            to.putExtra(Intent.EXTRA_STREAM, uri)
            to.clipData = ClipData.newRawUri(null, uri)
            to.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        startActivity(to)
    }
}

/** 뒤에서 넣기: 먼저 바로 한 번, 인터넷이 없으면 연결된 뒤 이어서. 결과는 토스트 한 줄, 끝내 안 되면 폰 알림 하나. */
object ShareSave {
    const val KEY = "key"
    const val WAITED = "waited"
    const val LINK = "link"
    private const val DIR = "share-save"
    private const val CHANNEL = "share_save"

    fun store(context: Context) = ShareSaveStore(File(context.noBackupFilesDir, DIR))

    fun start(context: Context, item: ShareSaveRules.Item) = enqueue(context, store(context).put(item), waited = false)

    /** 같은 주소·같은 단계는 하나만(KEEP) — 공유 창에서 두 번 눌러도 한 번만 보낸다. */
    fun enqueue(context: Context, key: String, waited: Boolean) {
        val builder = OneTimeWorkRequest.Builder(ShareSaveWorker::class.java)
            .setInputData(Data.Builder().putString(KEY, key).putBoolean(WAITED, waited).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
        if (waited) builder.setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
        else if (WidgetRefresh.expedite(Build.VERSION.SDK_INT)) builder.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
        WorkManager.getInstance(context).enqueueUniqueWork("share-save-${if (waited) "wait-" else ""}$key", ExistingWorkPolicy.KEEP, builder.build())
    }

    /** 넣은 줄을 읽을 거리 기사에 잇기(요약·시사점·번역). 저장·알림과 따로 뒤에서, 인터넷이 있을 때. */
    fun enqueueLink(context: Context, key: String) {
        val req = OneTimeWorkRequest.Builder(ShareSaveWorker::class.java)
            .setInputData(Data.Builder().putString(KEY, key).putBoolean(LINK, true).build())
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork("share-save-link-$key", ExistingWorkPolicy.KEEP, req)
    }

    /** 앱을 열어 웹이 넣는 길. 내보내지 않는 이름(ShareToReadingOpen)이라 다른 앱은 부를 수 없다. */
    fun openIntent(context: Context, text: CharSequence?, subject: CharSequence?): Intent =
        Intent(Intent.ACTION_SEND)
            .setClassName(context.packageName, "kr.or.kptu.work." + ShellRules.SHARE_TO_READING_OPEN)
            .setType("text/plain")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra(Intent.EXTRA_TEXT, text)
            .putExtra(Intent.EXTRA_SUBJECT, subject)

    /** 웹 화면에 로그인한 사람의 못 넣은 글. 누구인지 모르면 빈 목록. */
    fun failedMessage(context: Context): String {
        val who = WidgetHub.session(context.applicationContext).gate.state.user
        return ShareSaveRules.failedMessage(if (who.isEmpty()) emptyList() else WidgetGuard.get { store(context).failed(who) }.orEmpty())
    }

    /** 웹이 다시 넣었거나 사용자가 지웠다. 지금 화면에 로그인한 사람 것만 지운다. */
    fun dropFailed(context: Context, key: String) {
        val who = WidgetHub.session(context.applicationContext).gate.state.user
        WidgetGuard.run {
            val store = store(context)
            if (store.get(key)?.let { it.failed && it.owner.equals(who, ignoreCase = true) } == true) store.drop(key)
            context.getSystemService(NotificationManager::class.java)?.cancel(CHANNEL, key.hashCode())
        }
    }

    /** 폰 알림 하나(주소·제목은 적지 않음), 누르면 앱이 열리고 화면이 다시 넣기를 묻는다. 알림을 꺼 둔 폰은 토스트 — 글은 남아 있어 다음에 앱을 열 때 알린다. */
    fun failed(context: Context, key: String, title: String, text: String) {
        val app = context.applicationContext
        val nm = app.getSystemService(NotificationManager::class.java)
        // 첫 화면 아이콘 이름은 바뀔 수 있어(AppIcon) 화면을 바로 가리킨다 — 알림이 떠 있는 동안 아이콘을 바꿔도 눌린다.
        val open = Intent(app, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (nm == null || !PushSetup.canPost(app)) {
            QuickPhoto.toast(app, title)
            return
        }
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "공유 저장", NotificationManager.IMPORTANCE_DEFAULT))
        val id = key.hashCode()
        val tap = PendingIntent.getActivity(app, id, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val note = NotificationCompat.Builder(app, CHANNEL)
            .setSmallIcon(R.drawable.ic_push)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(tap)
            .setAutoCancel(true)
            .build()
        try {
            nm.notify(CHANNEL, id, note)
        } catch (_: SecurityException) {
            QuickPhoto.toast(app, title)
        }
    }
}

class ShareSaveWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val ctx = applicationContext
        val key = inputData.getString(ShareSave.KEY)
        if (!ShareSaveRules.isKey(key)) return Result.success()
        val store = ShareSave.store(ctx)
        val item = WidgetGuard.get { store.get(key!!) } ?: return Result.success() // 이미 끝난 것
        if (item.failed) return Result.success() // 앱 화면이 다시 넣는다
        val session = WidgetHub.session(ctx)
        if (inputData.getBoolean(ShareSave.LINK, false)) {
            if (item.row.isEmpty()) return Result.success() // 그사이 같은 글을 다시 공유함 — 그 넣기가 이어서 잇는다
            val linked = WidgetGuard.get { session.only(item.owner) { session.linkReading(item) } } ?: ShareSaveRules.Got.BUSY
            if (ShareSaveRules.linkAgain(linked, runAttemptCount)) return Result.retry()
            store.drop(key!!)
            return Result.success()
        }
        val waited = inputData.getBoolean(ShareSave.WAITED, false)
        val saved = WidgetGuard.get { session.only(item.owner) { session.saveReading(item) } } ?: ShareSaveRules.Saved(ShareSaveRules.Got.BUSY)
        val got = saved.got
        when (val next = ShareSaveRules.next(got, runAttemptCount, waited, item.tried)) {
            ShareSaveRules.Next.SAVED, ShareSaveRules.Next.EXISTS -> {
                if (saved.row.isEmpty()) store.drop(key!!) else {
                    store.put(item.copy(row = saved.row))
                    ShareSave.enqueueLink(ctx, key!!)
                }
                QuickPhoto.toast(ctx, if (next == ShareSaveRules.Next.SAVED) ShareSaveRules.SAVED else ShareSaveRules.EXISTS)
            }
            ShareSaveRules.Next.WAIT -> {
                store.put(item.copy(tried = true))
                ShareSave.enqueue(ctx, key!!, waited = true)
                QuickPhoto.toast(ctx, ShareSaveRules.WAITING)
            }
            ShareSaveRules.Next.AGAIN -> {
                if (got == ShareSaveRules.Got.OFFLINE) store.put(item.copy(tried = true))
                return Result.retry()
            }
            ShareSaveRules.Next.FAILED -> {
                // 지우지 않는다: 그 사람이 앱을 열면 화면이 알리고 다시 넣는다(알림을 꺼 둔 폰도).
                store.put(item.copy(failed = true))
                val other = got == ShareSaveRules.Got.SIGNED_OUT && session.signedIn() && !item.owner.equals(session.userId(), ignoreCase = true)
                ShareSave.failed(ctx, key!!, if (other) ShareSaveRules.OTHER else ShareSaveRules.FAILED, if (other) ShareSaveRules.OTHER_TAP else ShareSaveRules.FAILED_TAP)
            }
        }
        return Result.success()
    }
}
