package kr.or.kptu.work

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.os.BatteryManager
import android.os.SystemClock
import android.util.Log
import android.util.Size
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.Face
import com.google.mlkit.vision.face.FaceDetection
import com.google.mlkit.vision.face.FaceDetector
import com.google.mlkit.vision.face.FaceDetectorOptions
import com.google.mlkit.vision.face.FaceLandmark
import java.io.File
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.FloatBuffer
import java.nio.channels.FileChannel
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.random.Random

/**
 * PHOTO-사람 ① 시험판(설계 docs/design/photo-people.md 6절 ①): 저장 없이 앱 메모리에서만 얼굴 찾기(ML Kit, 앱에 묶인 모델) →
 * 112×112 정렬 → 얼굴 숫자값(SFace ONNX, 앱에 묶음 — 있을 때만) → 묶기 계산을 최신 사진 PROBE_PHOTOS장에 돌려 본다.
 * - 숫자값·얼굴 상자·사진 번호는 이 객체 메모리에만 있고 끝나면 버린다. 서버·파일·로그·알림에 내지 않는다. 화면에는 숫자 요약 글만(PhotoFaceRules.stateMessage).
 * - 인식에 네트워크를 쓰지 않는다. 사진은 작은 그림(loadThumbnail)만 읽는다.
 * - 플레이 판에는 이 기능이 없다(src/play/java/…/PhotoFaceProbe.kt는 빈 판).
 */
object PhotoFaceProbe {
    private const val TAG = "PhotoFaceProbe"
    private const val THREADS = 4
    private const val FLIP_FACES = 30
    private const val OTHER_PAIRS = 2000

    const val available: Boolean = true

    private val running = AtomicBoolean(false)

    @Volatile
    private var last: String? = null

    @Volatile
    private var progress: Pair<Int, Int> = 0 to 0

    /** 지금 상태 글(뒤 스레드에서 부른다). */
    fun stateMessage(context: Context): String {
        if (PhoneMedia.access(context) == PhoneMediaRules.Access.NONE) return PhotoFaceRules.stateMessage("access", 0, 0, null)
        if (running.get()) return PhotoFaceRules.stateMessage("running", progress.first, progress.second, null)
        return last ?: PhotoFaceRules.stateMessage("ready", 0, 0, null)
    }

    /** 시험 한 번(뒤 스레드). 이미 도는 중이면 'busy'만 알린다. tell = 진행·끝 글을 화면에 보낼 곳. */
    fun run(context: Context, tell: (String) -> Unit) {
        if (PhoneMedia.access(context) == PhoneMediaRules.Access.NONE) {
            tell(PhotoFaceRules.stateMessage("access", 0, 0, null))
            return
        }
        if (!running.compareAndSet(false, true)) {
            tell(PhotoFaceRules.stateMessage("busy", progress.first, progress.second, null))
            return
        }
        try {
            val r = probe(context.applicationContext) { done, total ->
                progress = done to total
                tell(PhotoFaceRules.stateMessage("running", done, total, null))
            }
            val msg = PhotoFaceRules.stateMessage("done", r.photos, r.total, r)
            last = msg
            tell(msg)
        } catch (e: Throwable) {
            Log.w(TAG, "run " + e.javaClass.simpleName)
            tell(PhotoFaceRules.stateMessage("ready", 0, 0, null))
        } finally {
            running.set(false)
            progress = 0 to 0
        }
    }

    internal class Embedder(val input: PhotoFaceRules.Input, val env: OrtEnvironment, val session: OrtSession, val bytes: Long) : AutoCloseable {
        // 모델에 따라 가중치가 입력 목록에 함께 보일 수 있어(SFace) manifest의 입력 이름을 쓴다.
        private val name = input.name.ifEmpty { session.inputNames.first() }

        fun embed(px: IntArray): FloatArray? {
            val shape = if (input.layout == "NCHW") longArrayOf(1, 3, 112, 112) else longArrayOf(1, 112, 112, 3)
            OnnxTensor.createTensor(env, FloatBuffer.wrap(PhotoFaceRules.pixels(px, input)), shape).use { t ->
                session.run(mapOf(name to t)).use { r ->
                    val v = r.get(0).value
                    val flat = when (v) {
                        is Array<*> -> v[0] as? FloatArray
                        is FloatArray -> v
                        else -> null
                    } ?: return null
                    return PhotoFaceRules.unit(flat)
                }
            }
        }

        override fun close() {
            WidgetGuard.run { session.close() }
        }
    }

    internal fun openEmbedder(context: Context): Embedder? = try {
        val input = PhotoFaceRules.manifest(context.assets.open(PhotoFaceRules.MANIFEST_ASSET).use { it.readBytes().toString(Charsets.UTF_8) })
        val model = map(context, PhotoFaceRules.MODEL_ASSET)
        val bytes = model.remaining().toLong()
        val env = OrtEnvironment.getEnvironment()
        val session = OrtSession.SessionOptions().apply { setIntraOpNumThreads(THREADS) }.use { env.createSession(model, it) }
        Embedder(input, env, session, bytes)
    } catch (e: Throwable) {
        Log.w(TAG, "model " + e.javaClass.simpleName)
        null
    }

    private fun map(context: Context, name: String): ByteBuffer =
        context.assets.openFd(name).use { fd ->
            FileInputStream(fd.fileDescriptor).use { input ->
                input.channel.map(FileChannel.MapMode.READ_ONLY, fd.startOffset, fd.declaredLength)
            }
        }

    private fun probe(ctx: Context, step: (Int, Int) -> Unit): PhotoFaceRules.Report {
        val battery = ctx.getSystemService(BatteryManager::class.java)
        val pct0 = battery?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
        val uah0 = battery?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER) ?: Int.MIN_VALUE
        val list = PhoneMedia.all(ctx, fresh = true).filter { !it.video && !it.screenshot }
            .sortedByDescending { it.takenMs }.take(PhotoFaceRules.PROBE_PHOTOS)
        val detector: FaceDetector = FaceDetection.getClient(
            FaceDetectorOptions.Builder()
                .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE)
                .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL)
                .setMinFaceSize(PhotoFaceRules.MIN_FACE_RATIO)
                .build(),
        )
        val embedder = openEmbedder(ctx)
        val vecs = ArrayList<FloatArray>()
        val photoOf = ArrayList<Int>()
        val skipped = HashMap<PhotoFaceRules.Skip, Int>()
        var flipSum = 0.0
        var flipN = 0
        var photos = 0
        var withFace = 0
        var faces = 0
        var msDetect = 0L
        var msEmbed = 0L
        var stop = "all"
        val t0 = SystemClock.elapsedRealtime()
        try {
            for ((index, m) in list.withIndex()) {
                if (SystemClock.elapsedRealtime() - t0 > PhotoFaceRules.PROBE_MAX_MS) { stop = "time"; break }
                val bmp = WidgetGuard.get { ctx.contentResolver.loadThumbnail(PhoneMedia.uriOf(m), Size(PhotoFaceRules.THUMB, PhotoFaceRules.THUMB), null) }
                if (bmp == null) continue
                try {
                    val a = SystemClock.elapsedRealtime()
                    val found = WidgetGuard.get { Tasks.await(detector.process(InputImage.fromBitmap(bmp, 0)), 30, TimeUnit.SECONDS) }
                    msDetect += SystemClock.elapsedRealtime() - a
                    photos++
                    if (found.isNullOrEmpty()) continue
                    withFace++
                    faces += found.size
                    for (f in PhotoFaceRules.biggest(found.map(::toFound))) {
                        val skip = PhotoFaceRules.skipOf(f, bmp.width)
                        if (skip != null) { skipped[skip] = (skipped[skip] ?: 0) + 1; continue }
                        val e = embedder ?: continue
                        val mtx = PhotoFaceRules.align(f) ?: continue
                        val b = SystemClock.elapsedRealtime()
                        val px = crop(bmp, mtx)
                        val v = WidgetGuard.get { e.embed(px) }
                        msEmbed += SystemClock.elapsedRealtime() - b
                        if (v == null) continue
                        if (flipN < FLIP_FACES) {
                            WidgetGuard.get { e.embed(PhotoFaceRules.mirror(px)) }?.let { flipSum += PhotoFaceRules.dist(v, it); flipN++ }
                        }
                        vecs += v
                        photoOf += index
                    }
                } finally {
                    bmp.recycle()
                }
                if (photos % 10 == 0) step(photos, list.size)
            }
            if (stop == "all" && list.size >= PhotoFaceRules.PROBE_PHOTOS) stop = "limit"
        } finally {
            WidgetGuard.run { detector.close() }
            embedder?.close()
        }
        val msTotal = SystemClock.elapsedRealtime() - t0
        val other = otherMean(vecs, photoOf)
        val photoArr = photoOf.toIntArray()
        val groups = PhotoFaceRules.THRESHOLDS.map { t -> PhotoFaceRules.summarize(PhotoFaceRules.cluster(vecs, t), photoArr, t) }
        val pct1 = battery?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
        val uah1 = battery?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER) ?: Int.MIN_VALUE
        val mah = if (uah0 > 0 && uah1 > 0) (uah0 - uah1) / 1000 else -1
        val apk = WidgetGuard.get { File(ctx.applicationInfo.sourceDir).length() } ?: 0L
        val report = PhotoFaceRules.Report(
            model = embedder != null, photos = photos, total = list.size, withFace = withFace, faces = faces, kept = vecs.size,
            skipped = skipped, msDetect = msDetect, msEmbed = msEmbed, msTotal = msTotal,
            batteryStart = pct0, batteryEnd = pct1, chargeUsedMah = mah, modelBytes = embedder?.bytes ?: 0L, apkBytes = apk,
            flip = if (flipN > 0) (flipSum / flipN).toFloat() else Float.NaN, other = other, groups = groups, stop = stop,
        )
        vecs.clear()
        return report
    }

    /** 다른 사진 얼굴끼리 거리 평균(무작위 짝 OTHER_PAIRS개). */
    private fun otherMean(vecs: List<FloatArray>, photoOf: List<Int>): Float {
        if (vecs.size < 2) return Float.NaN
        val rnd = Random(7)
        var s = 0.0
        var n = 0
        repeat(OTHER_PAIRS) {
            val i = rnd.nextInt(vecs.size)
            val j = rnd.nextInt(vecs.size)
            if (i != j && photoOf[i] != photoOf[j]) { s += PhotoFaceRules.dist(vecs[i], vecs[j]); n++ }
        }
        return if (n > 0) (s / n).toFloat() else Float.NaN
    }

    internal fun toFound(f: Face): PhotoFaceRules.Found {
        fun p(type: Int) = f.getLandmark(type)?.position?.let { PhotoFaceRules.Pt(it.x, it.y) }
        val b = f.boundingBox
        return PhotoFaceRules.Found(
            b.left.toFloat(), b.top.toFloat(), b.width().toFloat(), b.height().toFloat(),
            f.headEulerAngleY, f.headEulerAngleZ,
            p(FaceLandmark.LEFT_EYE), p(FaceLandmark.RIGHT_EYE), p(FaceLandmark.NOSE_BASE), p(FaceLandmark.MOUTH_LEFT), p(FaceLandmark.MOUTH_RIGHT),
        )
    }

    /** 정렬 변환으로 112×112 얼굴 화소를 만든다(그림은 메모리에서 바로 버림). */
    internal fun crop(src: Bitmap, m: FloatArray): IntArray {
        val s = PhotoFaceRules.SIDE
        val out = Bitmap.createBitmap(s, s, Bitmap.Config.ARGB_8888)
        try {
            val mx = Matrix().apply { setValues(floatArrayOf(m[0], m[1], m[2], m[3], m[4], m[5], 0f, 0f, 1f)) }
            Canvas(out).drawBitmap(src, mx, Paint(Paint.FILTER_BITMAP_FLAG))
            val px = IntArray(s * s)
            out.getPixels(px, 0, s, 0, 0, s, s)
            return px
        } finally {
            out.recycle()
        }
    }
}
