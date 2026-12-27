package kr.or.kptu.work

import android.content.Context
import android.os.SystemClock
import android.util.Log
import android.util.Size
import java.io.File

/**
 * PHO5 ⑤(요청 #4092 ④, 설계 docs/design/photo-similar-words.md): 생김새가 닮은 폰 사진 찾기. 규칙은 PhotoLooksRules(JVM 시험).
 * - 찾는 말 만들기(PhotoWordsWorker)와 같은 작업·같은 스위치·같은 사진 뜻 모델로 돈다. 찾는 말을 만들며 나온 사진 숫자 묶음은 그대로 쓰고,
 *   이미 찾는 말을 만든 사진은 작은 그림(loadThumbnail, 원본 안 읽음)으로 숫자 묶음만 다시 만든다(글자 인식 안 함).
 * - 숫자 묶음은 폰 사본(8비트, 앱 전용·백업 제외)에 두고, 닮은 사진을 골라 서버(app_photo_alikes)에 적는다. DB에는 숫자 묶음을 넣지 않는다(0.5.60, 요청 #3646).
 * - 사본은 본인 구글 드라이브 '사진 뜻 숫자' 폴더에도 조각으로 둔다(Edge photo-looks-drive). 바뀐 조각만 한 번에 DRIVE_PER_RUN개까지 올리고,
 *   새 사진이 없어도 남은 조각은 이어서 올린다(uploadRest — 모델을 열지 않음). 드라이브가 안 돼도 이 기능은 그대로 돈다(조용히 건너뜀).
 * - 폰 사본이 없으면(앱을 다시 깔았거나 데이터를 지움) 드라이브에서 받는다. 잠깐 안 되면 다시 계산하지 않고 다음에 다시 받는다.
 * - 사진·숫자 묶음·열쇠는 로그에 남기지 않는다.
 */
object PhotoLooks {
    private const val FILE = "photo-looks.bin"
    /** 드라이브에 올린 조각 기록(판 · 조각 번호 → 지문). 앱 전용·백업 제외. */
    private const val SENT_FILE = "photo-looks-drive.txt"
    private const val TAG = "PhotoLooks"

    private fun file(ctx: Context) = File(ctx.noBackupFilesDir, FILE)

    fun load(ctx: Context): PhotoLooksRules.Store? = try {
        val f = file(ctx)
        if (f.isFile) PhotoLooksRules.Store.decode(f.readBytes()) else null
    } catch (e: Exception) {
        Log.w(TAG, "load " + e.javaClass.simpleName)
        null
    }

    /** 사본 쓰기(임시 파일 → 이름 바꾸기, 반쯤 쓴 파일이 남지 않게). */
    fun save(ctx: Context, store: PhotoLooksRules.Store) {
        val f = file(ctx)
        val tmp = File(f.parentFile, "$FILE.tmp")
        tmp.writeBytes(store.encode())
        if (!tmp.renameTo(f)) {
            f.delete()
            tmp.renameTo(f)
        }
    }

    private fun sentFile(ctx: Context) = File(ctx.noBackupFilesDir, SENT_FILE)

    private fun loadSent(ctx: Context, ver: String): MutableMap<Long, String> = try {
        val f = sentFile(ctx)
        PhotoLooksRules.sentDecode(if (f.isFile) f.readText() else null, ver)
    } catch (e: Exception) {
        Log.w(TAG, "sent " + e.javaClass.simpleName)
        HashMap()
    }

    private fun saveSent(ctx: Context, ver: String, sent: Map<Long, String>) {
        val f = sentFile(ctx)
        val tmp = File(f.parentFile, "$SENT_FILE.tmp")
        tmp.writeText(PhotoLooksRules.sentEncode(ver, sent))
        if (!tmp.renameTo(f)) {
            f.delete()
            tmp.renameTo(f)
        }
    }

    /** 숫자 묶음을 더 만들 사진이 있는지(또는 아직 사본이 없는지). 큰 모델을 열기 전에 본다. */
    fun pending(ctx: Context, ids: List<Long>, ver: String): Boolean {
        val s = load(ctx) ?: return true
        if (s.ver != ver) return true
        return PhotoLooksRules.plan(ids, s, 1).isNotEmpty()
    }

    /** 드라이브에 아직 안 올린 조각이 있는지. 새 사진이 없을 때도 남은 조각을 마저 올리려고 본다. */
    fun driveLeft(ctx: Context, ver: String): Boolean {
        val s = load(ctx) ?: return false
        return s.ver == ver && PhotoLooksRules.drivePlan(s, loadSent(ctx, ver), 1).isNotEmpty()
    }

    /** 사진은 다 봤고 올릴 조각만 남았을 때(모델을 열지 않음). 올리다 실패하면 이번엔 끝(드라이브 연결 없음 등 — 다시 시도로 몰지 않음). */
    fun uploadRest(ctx: Context, session: WidgetSession, ver: String, until: Long, stopped: () -> Boolean): PhotoWordsRules.End {
        val store = load(ctx)?.takeIf { it.ver == ver } ?: return PhotoWordsRules.End.Finished
        var denied = false
        val ok = WidgetGuard.get { uploadDrive(ctx, session, store, until, stopped) { denied = true } } ?: false
        if (denied) return PhotoWordsRules.End.Denied
        return if (ok && driveLeft(ctx, ver)) PhotoWordsRules.End.Leftover else PhotoWordsRules.End.Finished
    }

    /**
     * 한 번 돌기(남은 시간까지). cache = 이번에 찾는 말을 만들며 나온 사진 숫자 묶음.
     * 끝 모양: 다 함(Finished)·남음(Leftover)·서버 실패(SendFailed)·로그인 풀림(SignedOut).
     * 닮은 사진을 서버가 받은 묶음만 사본에 남긴다(받지 못한 묶음은 다음에 다시 만든다).
     */
    fun pass(
        ctx: Context,
        clip: PhotoClip,
        session: WidgetSession,
        list: List<PhoneMediaRules.Media>,
        cache: Map<Long, FloatArray>,
        until: Long,
        stopped: () -> Boolean,
    ): PhotoWordsRules.End {
        val dim = clip.dim
        if (dim !in 1..PhotoLooksRules.DIM_MAX) return PhotoWordsRules.End.Finished
        val ver = PhotoLooksRules.modelVer(clip.lock.scanVersion)
        val ids = list.map { it.id }
        val byId = list.associateBy { it.id }
        val keep = ids.toHashSet()
        // 서버가 이 계정을 거절(403)하면 다시 시도로 몰지 않고 Denied로 끝낸다(이슈 5071).
        var denied = false
        val store: PhotoLooksRules.Store = load(ctx)?.takeIf { it.ver == ver && it.dim == dim } ?: run {
            // 드라이브 조각이 있으면 받는다(받은 조각은 이미 올린 것으로 기록 — 다시 올리지 않게). 없으면 처음부터 계산한다.
            val (got, parts) = WidgetGuard.get { restoreDrive(session, ver, dim, keep) { denied = true } }
                ?: return if (denied) PhotoWordsRules.End.Denied else PhotoWordsRules.End.SendFailed
            WidgetGuard.run { saveSent(ctx, ver, parts) }
            save(ctx, got)
            got
        }
        var changed = store.retain(keep) > 0
        try {
            for (chunk in PhotoLooksRules.plan(ids, store).chunked(PhotoLooksRules.BATCH)) {
                val rows = ArrayList<Long>()
                val made = LinkedHashMap<Long, ByteArray>()
                for (id in chunk) {
                    if (stopped() || SystemClock.elapsedRealtime() > until) break
                    val m = byId[id] ?: continue
                    val v = cache[id] ?: lookOrNull(ctx, clip, m)
                    val q = v?.let(PhotoLooksRules::quantize)
                    if (q == null) {
                        // 읽지 못한 사진(지워짐·깨짐)은 0 숫자 묶음으로 사본에만 둔다(닮은 사진이 되지 않고, 다음에 다시 막히지 않게).
                        made[id] = ByteArray(dim)
                        continue
                    }
                    if (q.size != dim) continue
                    rows += id
                    made[id] = q
                }
                if (made.isEmpty()) break
                for ((id, q) in made) store.put(id, q)
                val alikes = LinkedHashMap<Long, List<PhotoLooksRules.Alike>>()
                for (id in rows) alikes[id] = store.top(made.getValue(id), id)
                val sentAlikes = session.sendPhotoAlikes(ver, alikes)
                if (sentAlikes != PhotoWordsRules.Sent.Ok) {
                    // 닮은 사진을 못 적었으면 이 묶음을 사본에서 빼 다음에 다시.
                    store.drop(made.keys)
                    return endOf(sentAlikes)
                }
                changed = true
                if (made.size < chunk.size) break
            }
        } finally {
            if (changed) WidgetGuard.run { save(ctx, store) }
        }
        val ok = if (!stopped() && SystemClock.elapsedRealtime() < until) WidgetGuard.get { uploadDrive(ctx, session, store, until, stopped) { denied = true } } ?: false else true
        if (denied) return PhotoWordsRules.End.Denied
        return if (PhotoLooksRules.plan(ids, store, 1).isNotEmpty() || (ok && driveLeft(ctx, ver))) PhotoWordsRules.End.Leftover else PhotoWordsRules.End.Finished
    }

    private fun endOf(sent: PhotoWordsRules.Sent): PhotoWordsRules.End = when (sent) {
        PhotoWordsRules.Sent.SignedOut -> PhotoWordsRules.End.SignedOut
        PhotoWordsRules.Sent.Denied -> PhotoWordsRules.End.Denied
        else -> PhotoWordsRules.End.SendFailed
    }

    /**
     * 드라이브 조각을 모두 받아 사본으로(이 폰에 없는 사진은 버림). 조각이 없거나 드라이브 연결이 없으면 빈 사본(처음부터 계산).
     * 조각 하나가 없거나 깨졌으면 그 구간만 빼고(다시 계산·다시 올림) 이어 간다. 서버·인터넷이 잠깐 안 되면 null — 다음에 처음부터 다시 받는다.
     */
    private fun restoreDrive(session: WidgetSession, ver: String, dim: Int, keep: Set<Long>, denied: () -> Unit): Pair<PhotoLooksRules.Store, MutableMap<Long, String>>? {
        val store = PhotoLooksRules.Store(ver, dim)
        val got = HashMap<Long, String>()
        val (sent, body) = session.listPhotoLookParts(ver)
        if (sent == PhotoWordsRules.Sent.Denied) { denied(); return null }
        when (PhotoLooksRules.driveListAnswer(sent)) {
            PhotoLooksRules.DriveAnswer.Empty -> return store to got
            PhotoLooksRules.DriveAnswer.Retry -> return null
            PhotoLooksRules.DriveAnswer.Ok -> Unit
        }
        for (b in PhotoLooksRules.readDriveList(body) ?: return null) {
            val (s, partBody) = session.getPhotoLookPart(ver, b)
            if (s == PhotoWordsRules.Sent.Denied) { denied(); return null }
            when (PhotoLooksRules.drivePartAnswer(s)) {
                PhotoLooksRules.DriveAnswer.Empty -> continue
                PhotoLooksRules.DriveAnswer.Retry -> return null
                PhotoLooksRules.DriveAnswer.Ok -> Unit
            }
            val (part, digest) = PhotoLooksRules.readDrivePart(partBody, ver, dim, b) ?: continue
            store.addAll(part, keep)
            // 받은 그대로면 다시 올리지 않는다. 이 폰에 없는 사진이 빠졌으면 지문이 달라져 다음에 고쳐 올린다.
            got[b] = digest
        }
        return store to got
    }

    /** 바뀐 조각만 드라이브에 올린다(한 번에 DRIVE_PER_RUN개까지). 하나라도 실패하면 이번엔 멈추고 false(드라이브 연결 없음 등 — 조용히). */
    private fun uploadDrive(ctx: Context, session: WidgetSession, store: PhotoLooksRules.Store, until: Long, stopped: () -> Boolean, denied: () -> Unit): Boolean {
        val sent = loadSent(ctx, store.ver)
        val plan = PhotoLooksRules.drivePlan(store, sent)
        if (plan.isEmpty()) return true
        var changed = false
        try {
            for ((b, part) in plan) {
                if (stopped() || SystemClock.elapsedRealtime() > until) break
                val put = session.putPhotoLookPart(store.ver, b, part)
                if (put == PhotoWordsRules.Sent.Denied) denied()
                if (put != PhotoWordsRules.Sent.Ok) return false
                val d = PhotoLooksRules.digest(part.encode())
                // 빈 조각을 올렸으면 기록에서 뺀다(다음부터 볼 필요 없음 — 드라이브엔 빈 조각만 남음).
                if (part.size == 0) sent.remove(b) else sent[b] = d
                changed = true
            }
        } finally {
            if (changed) saveSent(ctx, store.ver, sent)
        }
        return true
    }

    private fun lookOrNull(ctx: Context, clip: PhotoClip, m: PhoneMediaRules.Media): FloatArray? = WidgetGuard.get {
        val side = PhotoWordsRules.THUMB
        val bitmap = ctx.contentResolver.loadThumbnail(PhoneMedia.uriOf(m), Size(side, side), null)
        try {
            clip.look(bitmap)
        } finally {
            bitmap.recycle()
        }
    }
}
