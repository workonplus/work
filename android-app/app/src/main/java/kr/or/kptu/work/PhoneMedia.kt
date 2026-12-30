package kr.or.kptu.work

import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.MediaStore
import android.util.Base64
import android.util.Log
import android.util.Size
import android.webkit.WebResourceResponse
import androidx.core.content.ContextCompat
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.security.SecureRandom

/**
 * PHOTO-출처 ①: 사진 메뉴 '폰 사진'(규칙은 PhoneMediaRules). 웹이 __phone/<열쇠>/… 를 fetch하면 여기서 폰 사진첩(MediaStore)을 읽어 답한다.
 * - 서버로 나가지 않는다. 사진·목록을 저장하지 않는다(목록은 메모리에 30초만, 그림은 요청마다 만든다).
 * - 접근은 사용자가 허락한 만큼만(안드로이드 14 부분 허용이면 고른 사진만 MediaStore가 돌려준다).
 * - 사진 이름·내용은 로그에 쓰지 않는다(실패는 종류·단계·예외 클래스 이름만).
 */
object PhoneMedia {
    private val random = SecureRandom()

    /** 이번 앱 프로세스의 열쇠. 허용 Origin 최상위 화면 다리(photos:hello)에만 준다. */
    val key: String by lazy {
        val bytes = ByteArray(24)
        random.nextBytes(bytes)
        Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
    }

    private const val CACHE_MS = 30_000L
    @Volatile private var cache: List<PhoneMediaRules.Media>? = null
    @Volatile private var cacheAt = 0L

    /** PHOTO-파일시각읽기: 사진별 EXIF 시각 기억(앱 실행 동안). 처음 한 번만 파일을 읽고, 고친 시각·크기가 바뀐 사진만 다시 읽는다. */
    private val exifMemo = java.util.concurrent.ConcurrentHashMap<Long, PhoneMediaRules.ExifEntry>()

    /** 파일 앞부분(EXIF)에서 찍은 시각을 읽는다. 읽을 수 없으면 null. 사진 이름·시각은 로그에 쓰지 않는다. */
    private fun readExifMs(context: Context, id: Long): Long? = try {
        val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
        context.contentResolver.openInputStream(uri)?.use { s ->
            val e = androidx.exifinterface.media.ExifInterface(s)
            PhoneMediaRules.exifTakenMs(
                e.getAttribute(androidx.exifinterface.media.ExifInterface.TAG_DATETIME_ORIGINAL)
                    ?: e.getAttribute(androidx.exifinterface.media.ExifInterface.TAG_DATETIME_DIGITIZED),
                e.getAttribute(androidx.exifinterface.media.ExifInterface.TAG_OFFSET_TIME_ORIGINAL)
                    ?: e.getAttribute(androidx.exifinterface.media.ExifInterface.TAG_OFFSET_TIME_DIGITIZED),
                e.getAttribute(androidx.exifinterface.media.ExifInterface.TAG_SUBSEC_TIME_ORIGINAL),
            )
        }
    } catch (e: Exception) {
        logEdit("exif-read", e)
        null
    }

    /**
     * PHOTO-폰불러오기느림(S53-3): 예전에는 목록 읽기 한 번이 아직 기억이 없는 사진 파일을 모두 열어 EXIF를 읽었다
     * (앱을 켠 뒤 첫 읽기 = 사진 수만큼 파일 열기). 그동안 all()이 잠겨 쪽·폴더·미리보기 읽기가 모두 기다려 첫 화면이 수십 초 늦었다.
     * 이제 목록 읽기 안에서는 EXIF_INLINE_MS 동안만 읽고(바뀐 파일 몇 장은 바로 맞게), 나머지는 사진첩 값으로 먼저 답한 뒤
     * 뒤에서(한 줄 일꾼) 읽어 기억에 넣고 목록 기억을 비운다(다음 읽기부터 EXIF 시각). 시각·이름은 로그에 쓰지 않는다.
     */
    private fun exifMs(context: Context, id: Long, modifiedSec: Long, size: Long, until: Long, later: MutableMap<Long, PhoneMediaRules.ExifEntry>): Long? {
        val memo = exifMemo[id]
        if (!PhoneMediaRules.exifStale(memo, modifiedSec, size)) return memo!!.exifMs
        if (SystemClock.elapsedRealtime() >= until) {
            later[id] = PhoneMediaRules.ExifEntry(modifiedSec, size, null)
            return null
        }
        val ms = readExifMs(context, id)
        exifMemo[id] = PhoneMediaRules.ExifEntry(modifiedSec, size, ms)
        return ms
    }

    private const val EXIF_INLINE_MS = 300L
    private val exifTodo = java.util.concurrent.ConcurrentHashMap<Long, PhoneMediaRules.ExifEntry>()
    private val exifBusy = java.util.concurrent.atomic.AtomicBoolean(false)
    private val exifWorker = java.util.concurrent.Executors.newSingleThreadExecutor { r -> Thread(r, "phone-exif").apply { isDaemon = true; priority = Thread.MIN_PRIORITY } }

    /** 뒤에서 EXIF 읽기(목록 잠금 밖). 다 읽으면 목록 기억을 비워 다음 읽기가 새 시각을 쓴다. */
    private fun exifLater(context: Context, todo: Map<Long, PhoneMediaRules.ExifEntry>) {
        if (todo.isEmpty()) return
        exifTodo.putAll(todo)
        exifKick(context.applicationContext)
    }

    private fun exifKick(app: Context) {
        if (!exifBusy.compareAndSet(false, true)) return
        exifWorker.execute {
            var changed = false
            try {
                while (true) {
                    val id = exifTodo.keys.firstOrNull() ?: break
                    val e = exifTodo.remove(id) ?: continue
                    if (!PhoneMediaRules.exifStale(exifMemo[id], e.modifiedSec, e.size)) continue
                    exifMemo[id] = PhoneMediaRules.ExifEntry(e.modifiedSec, e.size, readExifMs(app, id))
                    changed = true
                }
            } finally {
                if (changed) forget()
                exifBusy.set(false)
                if (exifTodo.isNotEmpty()) exifKick(app)
            }
        }
    }

    fun forget() {
        cache = null
        cacheAt = 0L
    }

    fun access(context: Context): PhoneMediaRules.Access {
        val granted = PhoneMediaRules.permissionsToAsk(Build.VERSION.SDK_INT)
            .filter { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED }.toSet()
        return PhoneMediaRules.access(Build.VERSION.SDK_INT, granted)
    }

    // S70-45: 플레이 판(PHONE_GALLERY=false)은 어디서 부르든 '폰 사진 없음'만 알린다(설정에서 돌아올 때 onResume 포함).
    fun stateMessage(context: Context): String = if (!BuildConfig.PHONE_GALLERY) PhoneMediaRules.OFF_MESSAGE else PhoneMediaRules.stateMessage(access(context), key, Build.VERSION.SDK_INT, canManage(context), PhotoText.AVAILABLE, PhotoPlaces.available)

    /** PHOTO-폴더스위치: '미디어 관리 허용'(안드로이드 12+)이 켜져 있나. 켜져 있으면 바꾸기·휴지통 요청에 시스템이 묻지 않는다. */
    fun canManage(context: Context): Boolean = try {
        Build.VERSION.SDK_INT >= 31 && MediaStore.canManageMedia(context)
    } catch (_: Exception) {
        false
    }

    /** 목록 읽기 실패(종류·예외 클래스 이름만). */
    private class ListFailed(val fail: PhoneMediaRules.Fail, val detail: String) : Exception()

    /**
     * WebView 요청 가로채기. __phone 주소가 아니면 null.
     * PHOTO-폰사진못읽음: 실패를 빈 404 하나로 뭉개지 않고 종류(PhoneMediaRules.Fail)와 예외 클래스 이름을 JSON으로 돌려준다.
     */
    fun serve(url: String?, method: String?, context: Context, rangeHeader: String? = null): WebResourceResponse? {
        val req = PhoneMediaRules.request(url, method, key) ?: return null
        if (req is PhoneMediaRules.Request.Bad) return fail(PhoneMediaRules.Fail.BAD_REQUEST, "", "request")
        if (req is PhoneMediaRules.Request.WrongKey) return fail(PhoneMediaRules.Fail.KEY, "", "request")
        if (access(context) == PhoneMediaRules.Access.NONE) return fail(PhoneMediaRules.Fail.PERMISSION, "none", "access")
        val stage = PhoneMediaRules.stageOf(req)
        return try {
            when (req) {
                is PhoneMediaRules.Request.Page -> json(PhoneMediaRules.pageJson(PhoneMediaRules.page(PhoneMediaRules.visible(all(context), req.hide), req)))
                is PhoneMediaRules.Request.Ids -> json(PhoneMediaRules.idsJson(PhoneMediaRules.visible(all(context), req.hide), req.ids))
                PhoneMediaRules.Request.Folders -> json(PhoneMediaRules.foldersJson(all(context)))
                is PhoneMediaRules.Request.Places -> json(PhotoPlaces.json(context, PhoneMediaRules.visible(all(context), req.hide)))
                is PhoneMediaRules.Request.Months -> json(PhoneMediaRules.monthsJson(PhoneMediaRules.filter(PhoneMediaRules.visible(all(context), req.hide), req.filter)))
                is PhoneMediaRules.Request.Days -> json(PhoneMediaRules.daysJson(PhoneMediaRules.filter(PhoneMediaRules.visible(all(context), req.hide), req.filter), req.month, req.prefer))
                is PhoneMediaRules.Request.Thumb -> thumb(context, req)
                is PhoneMediaRules.Request.Original -> original(context, req.id, rangeHeader)
                PhoneMediaRules.Request.Bad, PhoneMediaRules.Request.WrongKey -> fail(PhoneMediaRules.Fail.BAD_REQUEST, "", "request")
            }
        } catch (e: ListFailed) {
            fail(e.fail, e.detail, "list")
        } catch (e: Exception) {
            fail(PhoneMediaRules.classify(e, stage), PhoneMediaRules.detailOf(e), stage.name.lowercase())
        }
    }

    fun uriOf(m: PhoneMediaRules.Media): Uri = ContentUris.withAppendedId(
        if (m.video) MediaStore.Video.Media.EXTERNAL_CONTENT_URI else MediaStore.Images.Media.EXTERNAL_CONTENT_URI, m.id,
    )

    /**
     * 사진·동영상 목록(허락된 것만). 30초 안이면 메모리의 것을 다시 쓴다.
     * PHOTO-폰사진못읽음: 예전에는 MediaStore.Files(모든 파일 모음)를 MEDIA_TYPE으로 걸렀다. 안드로이드 13+ 사진·동영상 권한은
     * 모음별(Images·Video)이라, 문서가 권하는 대로 두 모음을 따로 읽어 합친다. 한쪽만 실패하면 다른 쪽은 보이고, 둘 다 실패하면 첫 실패를 돌려준다.
     */
    @Synchronized
    fun all(context: Context, fresh: Boolean = false): List<PhoneMediaRules.Media> {
        val now = SystemClock.elapsedRealtime()
        cache?.let { if (!fresh && now - cacheAt < CACHE_MS) return it }
        var first: ListFailed? = null
        fun read(video: Boolean): List<PhoneMediaRules.Media>? = try {
            query(context, video)
        } catch (e: Exception) {
            val f = ListFailed(PhoneMediaRules.classify(e, PhoneMediaRules.Stage.LIST), PhoneMediaRules.detailOf(e))
            log(f.fail, f.detail, if (video) "list-video" else "list-image")
            if (first == null) first = f
            null
        }
        val out = PhoneMediaRules.combine(read(false), read(true)) ?: throw (first ?: ListFailed(PhoneMediaRules.Fail.QUERY, ""))
        cache = out
        cacheAt = now
        return out
    }

    /** 한 모음(사진 또는 동영상) 읽기. 열 이름은 그 모음의 MediaStore 상수만 쓴다. */
    private fun query(context: Context, video: Boolean): List<PhoneMediaRules.Media> {
        val uri = if (video) MediaStore.Video.Media.EXTERNAL_CONTENT_URI else MediaStore.Images.Media.EXTERNAL_CONTENT_URI
        val base = arrayOf(
            MediaStore.MediaColumns._ID, MediaStore.MediaColumns.DISPLAY_NAME, MediaStore.MediaColumns.SIZE, MediaStore.MediaColumns.DATE_TAKEN,
            MediaStore.MediaColumns.DATE_MODIFIED, MediaStore.MediaColumns.DATE_ADDED, MediaStore.MediaColumns.MIME_TYPE,
            MediaStore.MediaColumns.WIDTH, MediaStore.MediaColumns.HEIGHT, MediaStore.MediaColumns.RELATIVE_PATH,
        )
        val cols = if (video) base + MediaStore.Video.VideoColumns.DURATION else base
        val out = ArrayList<PhoneMediaRules.Media>()
        val cursor = context.contentResolver.query(uri, cols, null, null, null) ?: throw IllegalStateException("cursor")
        val until = SystemClock.elapsedRealtime() + EXIF_INLINE_MS
        val later = HashMap<Long, PhoneMediaRules.ExifEntry>()
        cursor.use { c ->
            val iId = c.getColumnIndexOrThrow(MediaStore.MediaColumns._ID)
            val iName = c.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME)
            val iSize = c.getColumnIndex(MediaStore.MediaColumns.SIZE)
            val iTaken = c.getColumnIndex(MediaStore.MediaColumns.DATE_TAKEN)
            val iMod = c.getColumnIndex(MediaStore.MediaColumns.DATE_MODIFIED)
            val iAdd = c.getColumnIndex(MediaStore.MediaColumns.DATE_ADDED)
            val iMime = c.getColumnIndex(MediaStore.MediaColumns.MIME_TYPE)
            val iW = c.getColumnIndex(MediaStore.MediaColumns.WIDTH)
            val iH = c.getColumnIndex(MediaStore.MediaColumns.HEIGHT)
            val iDur = if (video) c.getColumnIndex(MediaStore.Video.VideoColumns.DURATION) else -1
            val iPath = c.getColumnIndex(MediaStore.MediaColumns.RELATIVE_PATH)
            fun long(i: Int): Long? = if (i >= 0 && !c.isNull(i)) c.getLong(i) else null
            fun str(i: Int): String? = if (i >= 0 && !c.isNull(i)) c.getString(i) else null
            while (c.moveToNext()) {
                val name = str(iName) ?: ""
                val id = c.getLong(iId)
                // 사진(동영상 아님)은 파일 EXIF 시각을 먼저. 고친 시각·크기가 같으면 기억한 값을 쓴다(목록 읽기가 느려지지 않게).
                val exif = if (video) null else exifMs(context, id, long(iMod) ?: 0L, long(iSize) ?: -1L, until, later)
                val (takenMs, approx) = PhoneMediaRules.takenWithExif(exif, long(iTaken), long(iMod), long(iAdd))
                out.add(
                    PhoneMediaRules.Media(
                        id = id, name = name, size = long(iSize) ?: -1L, takenMs = takenMs, approx = approx,
                        addedMs = (long(iAdd) ?: 0L) * 1000, mime = str(iMime) ?: if (video) "video/mp4" else "image/jpeg",
                        width = (long(iW) ?: 0L).toInt(), height = (long(iH) ?: 0L).toInt(), durationMs = long(iDur) ?: 0L,
                        video = video, screenshot = PhoneMediaRules.isScreenshot(str(iPath), name), folder = str(iPath) ?: "",
                        modSec = long(iMod) ?: 0L,
                    ),
                )
            }
        }
        exifLater(context, later)
        return out
    }

    private fun find(context: Context, id: Long): PhoneMediaRules.Media? =
        all(context).firstOrNull { it.id == id } ?: all(context, fresh = true).firstOrNull { it.id == id }

    private fun thumb(context: Context, req: PhoneMediaRules.Request.Thumb): WebResourceResponse {
        val m = find(context, req.id) ?: return fail(PhoneMediaRules.Fail.NOT_FOUND, "", "thumb")
        val side = PhoneMediaRules.thumbSide(req.large)
        val bitmap = context.contentResolver.loadThumbnail(uriOf(m), Size(side, side), null)
        val bytes = ByteArrayOutputStream().use { out ->
            bitmap.compress(Bitmap.CompressFormat.JPEG, if (req.large) 88 else 78, out)
            bitmap.recycle()
            out.toByteArray()
        }
        return WebResourceResponse("image/jpeg", null, 200, "OK", headers(), ByteArrayInputStream(bytes))
    }

    /**
     * PHOTO-폰사진선명빨리(S73-139): 원본 파일 바이트를 그대로 흘려 보낸다(줄이기·다시 압축 없음). 크게 보기·확대·동영상 재생이 쓴다.
     * 범위 요청(Range)은 한 구간만(PhoneMediaRules.range). 시작 위치 건너뛰기는 WebView가 한다(PhoneMediaRules.forWebView, 요청 #4221). 사진첩 번호로만 찾으므로 허락 밖 파일·다른 경로는 읽지 않는다.
     */
    private fun original(context: Context, id: Long, rangeHeader: String?): WebResourceResponse {
        val m = find(context, id) ?: return fail(PhoneMediaRules.Fail.NOT_FOUND, "", "original")
        val r = PhoneMediaRules.range(rangeHeader, m.size)
        val status = PhoneMediaRules.mediaStatus(r)
        val head = PhoneMediaRules.mediaHeaders(m.size, r)
        if (r is PhoneMediaRules.Range.Unsatisfiable) return WebResourceResponse("application/json", "utf-8", status, PhoneMediaRules.reasonOf(status), head, ByteArrayInputStream(ByteArray(0)))
        val raw = context.contentResolver.openInputStream(uriOf(m)) ?: return fail(PhoneMediaRules.Fail.NOT_FOUND, "", "original")
        val stream = PhoneMediaRules.forWebView(raw, r)
        return WebResourceResponse(PhoneMediaRules.safeMime(m.mime), null, status, PhoneMediaRules.reasonOf(status), head, stream)
    }

    private fun headers() = mapOf("Cache-Control" to "no-store", "X-Content-Type-Options" to "nosniff")

    private fun json(text: String): WebResourceResponse =
        WebResourceResponse("application/json", "utf-8", 200, "OK", headers(), ByteArrayInputStream(text.toByteArray(Charsets.UTF_8)))

    /** 실패 답: 상태 코드 + {"error":종류,"detail":예외 클래스 이름}. 로그에도 종류·단계·클래스 이름만(사진 이름·경로·예외 글 없음). */
    private fun fail(f: PhoneMediaRules.Fail, detail: String, stage: String): WebResourceResponse {
        log(f, detail, stage)
        val body = PhoneMediaRules.failJson(f, detail).toByteArray(Charsets.UTF_8)
        return WebResourceResponse("application/json", "utf-8", f.status, PhoneMediaRules.reasonPhrase(f.status), headers(), ByteArrayInputStream(body))
    }

    private fun log(f: PhoneMediaRules.Fail, detail: String, stage: String) {
        try {
            Log.w(TAG, "fail stage=$stage kind=${f.code} cls=${PhoneMediaRules.safeDetail(detail)}")
        } catch (_: Exception) {
        }
    }

    private const val TAG = "KPTUPhoneMedia"

    /** PHOTO-폴더스위치: 폴더 바꾸기에 드는 사진(새 목록에서). */
    fun opTargets(context: Context, op: PhoneMediaRules.FolderOp): List<PhoneMediaRules.Media> =
        PhoneMediaRules.targets(all(context, fresh = true), op).take(PhoneMediaRules.OP_MAX)

    /**
     * 허락(쓰기 요청)을 받은 뒤 relative_path를 바꾼다(안드로이드가 파일을 그 폴더로 옮긴다). 바꾼 장수.
     * 한 장이 실패해도 나머지는 계속한다. 사진 이름·경로는 로그에 쓰지 않는다.
     */
    fun applyMove(context: Context, list: List<PhoneMediaRules.Media>, op: PhoneMediaRules.FolderOp): Int {
        var done = 0
        for (m in list) {
            val to = PhoneMediaRules.newPath(m, op) ?: continue
            try {
                val v = android.content.ContentValues().apply { put(MediaStore.MediaColumns.RELATIVE_PATH, to) }
                if (context.contentResolver.update(uriOf(m), v, null, null) > 0) done++
            } catch (e: Exception) {
                log(PhoneMediaRules.Fail.QUERY, PhoneMediaRules.detailOf(e), "folder-op")
            }
        }
        forget()
        return done
    }

    /** 폰 휴지통으로 보내기 요청(안드로이드 11+, 시스템이 확인 창을 띄움). 지금 목록에 있는 것만. */
    fun trashUris(context: Context, ids: List<Long>): List<Uri> {
        val byId = all(context, fresh = true).associateBy { it.id }
        return ids.mapNotNull { byId[it] }.map(::uriOf)
    }

    /** PHOTO-폰앱공유(0.4.7): 공유 창에 넘길 폰 사진·동영상 하나. 접근 허용이 없거나 지금 목록에 없으면 null. */
    fun shareMedia(context: Context, id: Long): PhoneMediaRules.Media? {
        if (access(context) == PhoneMediaRules.Access.NONE) return null
        return try {
            all(context).firstOrNull { it.id == id } ?: all(context, fresh = true).firstOrNull { it.id == id }
        } catch (e: Exception) {
            log(PhoneMediaRules.classify(e, PhoneMediaRules.Stage.LIST), PhoneMediaRules.detailOf(e), "share-find")
            null
        }
    }

    // ── PHOTO-갤러리편집(0.4.6) ──

    /** 사진첩 세대 번호(안드로이드 11+). 편집기에서 돌아온 뒤 바뀌었는지 본다. 못 읽으면 -1. */
    fun generation(context: Context): Long = try {
        if (Build.VERSION.SDK_INT >= 30) MediaStore.getGeneration(context, MediaStore.VOLUME_EXTERNAL_PRIMARY) else -1L
    } catch (_: Exception) {
        -1L
    }

    /** 편집할 폰 사진(번호 또는 같은 사진 찾기). 접근 허용이 없으면 찾지 않는다(null → 웹이 원본 받기를 묻는다). */
    fun editTarget(context: Context, target: PhotoEditRules.Target): PhoneMediaRules.Media? {
        if (access(context) == PhoneMediaRules.Access.NONE) return null
        return try {
            PhotoEditRules.pick(all(context, fresh = true), target)
        } catch (e: Exception) {
            log(PhoneMediaRules.classify(e, PhoneMediaRules.Stage.LIST), PhoneMediaRules.detailOf(e), "edit-find")
            null
        }
    }

    /** 폰에 없는 사진 한 장 저장 시작: Pictures/노조+에 숨긴 칸(IS_PENDING)을 만들고 쓰기 통로를 연다. */
    class Save(val uri: Uri, val out: java.io.OutputStream, val rules: PhotoEditRules.Saving, val mime: String, val takenMs: Long = 0L)

    fun saveBegin(context: Context, begin: PhotoEditRules.Message.Begin): Save {
        // S48-17 되돌리기(dir 있음): 원래 폴더·찍은 시각, 동영상은 Video 모음. 아니면 예전처럼 Pictures/노조+ 사진.
        val values = android.content.ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, begin.name)
            put(MediaStore.MediaColumns.MIME_TYPE, begin.mime)
            // S68-02: 앱 폴더(Pictures/노조+ 등)는 이 사람의 앱 폴더로(이미 있는 노조+ 폴더는 그대로), 원래 폴더는 그대로.
            put(MediaStore.MediaColumns.RELATIVE_PATH, AppFolderRules.resolve(begin.dir, AppFolders.home(context)))
            put(MediaStore.MediaColumns.IS_PENDING, 1)
            if (begin.takenMs > 0) put(MediaStore.MediaColumns.DATE_TAKEN, begin.takenMs)
        }
        val resolver = context.contentResolver
        val collection = if (begin.video) MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
            else MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        val uri = resolver.insert(collection, values) ?: throw IllegalStateException("insert")
        val out = try {
            resolver.openOutputStream(uri, "w") ?: throw IllegalStateException("open")
        } catch (e: Exception) {
            try { resolver.delete(uri, null, null) } catch (_: Exception) {}
            throw e
        }
        return Save(uri, out, PhotoEditRules.Saving(begin.size), begin.mime, begin.takenMs)
    }

    /** 조각 하나 쓰기. 선언한 크기를 넘으면 false. */
    fun saveWrite(save: Save, bytes: ByteArray): Boolean {
        if (!save.rules.add(bytes.size)) return false
        save.out.write(bytes)
        return true
    }

    /** 다 받았으면 보이게(IS_PENDING 0) 하고 번호를 돌려준다. 크기가 다르면 지우고 null. */
    fun saveEnd(context: Context, save: Save): Long? {
        try { save.out.close() } catch (_: Exception) {}
        if (!save.rules.complete) {
            saveDrop(context, save)
            return null
        }
        val values = android.content.ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
        context.contentResolver.update(save.uri, values, null, null)
        // S48-17: 보이게 할 때 사진첩이 파일을 다시 읽어 찍은 시각을 바꿀 수 있어(동영상은 파일에 없을 수 있음) 한 번 더 적는다.
        if (save.takenMs > 0) {
            try {
                val t = android.content.ContentValues().apply { put(MediaStore.MediaColumns.DATE_TAKEN, save.takenMs) }
                context.contentResolver.update(save.uri, t, null, null)
            } catch (e: Exception) {
                logEdit("save-taken", e)
            }
        }
        forget()
        return ContentUris.parseId(save.uri)
    }

    fun saveDrop(context: Context, save: Save) {
        try { save.out.close() } catch (_: Exception) {}
        try { context.contentResolver.delete(save.uri, null, null) } catch (_: Exception) {}
    }

    fun logEdit(stage: String, e: Exception) = log(PhoneMediaRules.Fail.DECODE, PhoneMediaRules.detailOf(e), stage)

    /**
     * PHOTOPICK(0.5.53): 사진 선택기가 돌려준 주소들 → 사진첩 속 같은 사진을 찾아 'photos:picked:' 답 글.
     * 주소로는 이름·크기·찍은 시각만 읽는다(바이트를 열지 않음). 사진 이름은 로그에 쓰지 않는다.
     */
    fun pickAnswer(context: Context, uris: List<Uri>, max: Int): String {
        if (access(context) == PhoneMediaRules.Access.NONE) return PhotoPickRules.pickedMessage(false, missing = uris.size, error = "none")
        return try {
            val picked = uris.take(max.coerceIn(1, PhotoPickRules.PICK_MAX)).map { pickedOf(context, it) }
            PhotoPickRules.answer(all(context, fresh = true), picked, max)
        } catch (e: Exception) {
            log(PhoneMediaRules.classify(e, PhoneMediaRules.Stage.LIST), PhoneMediaRules.detailOf(e), "pick")
            PhotoPickRules.pickedMessage(false, error = "failed")
        }
    }

    private fun pickedOf(context: Context, uri: Uri): PhotoPickRules.Picked {
        var name = ""
        var size = -1L
        var taken = 0L
        try {
            // 선택기 주소가 아는 열만 나오므로 열 이름을 정하지 않고 묻고, 있는 열만 읽는다.
            context.contentResolver.query(uri, null, null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val iName = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME)
                    val iSize = c.getColumnIndex(android.provider.OpenableColumns.SIZE)
                    val iTaken = c.getColumnIndex(MediaStore.MediaColumns.DATE_TAKEN)
                    if (iName >= 0 && !c.isNull(iName)) name = c.getString(iName) ?: ""
                    if (iSize >= 0 && !c.isNull(iSize)) size = c.getLong(iSize)
                    if (iTaken >= 0 && !c.isNull(iTaken)) taken = c.getLong(iTaken)
                }
            }
        } catch (e: Exception) {
            log(PhoneMediaRules.classify(e, PhoneMediaRules.Stage.LIST), PhoneMediaRules.detailOf(e), "pick-read")
        }
        return PhotoPickRules.Picked(uri.toString(), name, size, taken)
    }
}
