package kr.or.kptu.work

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.graphics.Paint
import android.os.SystemClock
import android.util.Size
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.Face
import com.google.mlkit.vision.face.FaceDetection
import com.google.mlkit.vision.face.FaceDetector
import com.google.mlkit.vision.face.FaceDetectorOptions
import com.google.mlkit.vision.face.FaceLandmark
import java.nio.ByteBuffer
import java.util.concurrent.TimeUnit

/**
 * 사진 한 장 → 쓸 수 있는 얼굴들(상자·숫자값)과 버린 까닭(요청 #5404, 설계 docs/design/photo-people-small.md 1절, 크기 규칙은 PhotoFaceRules — JVM 시험).
 * 1. 원본을 긴 변 2000으로 줄여 읽어 얼굴을 찾는다(사진 정보의 회전은 ImageDecoder가 적용한다 — 상자는 눈에 보이는 방향 기준).
 * 2. 작은 얼굴이 있고 원본이 더 크면 긴 변 4096까지 한 번 더 읽어 그 얼굴만 자른다. 메모리가 모자라면 앞 그림으로 한다(그러면 작은 얼굴은 '흐림'으로 버린다).
 * 3. 원본을 읽지 못하면 사진첩 작은 그림으로 한 번 더 해 본다. 그것도 안 되거나 도중에 메모리가 넘치면 null(부른 쪽이 '못 읽음'으로 적는다).
 * 그림은 한 번에 하나만 들고(줄인 뒤 약 12MB, 크게 읽을 때 약 50MB) 바로 버린다. 파일로 쓰거나 밖으로 보내지 않는다. 로그 없음.
 */
internal object PhotoFaceReader {
    class Got(val box: IntArray, val quality: Float, val vec: FloatArray, val px: IntArray)

    class Read(val found: Int, val skips: Map<PhotoFaceRules.Skip, Int>, val faces: List<Got>, val msDetect: Long, val msEmbed: Long)

    fun detector(): FaceDetector = FaceDetection.getClient(
        FaceDetectorOptions.Builder()
            .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE)
            .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL)
            .setMinFaceSize(PhotoFaceRules.MIN_FACE_RATIO)
            .build(),
    )

    private class Picture(val bitmap: Bitmap, val originalWidth: Int, val originalHeight: Int)

    private fun open(source: ImageDecoder.Source, side: Int): Picture {
        var ow = 0
        var oh = 0
        val b = ImageDecoder.decodeBitmap(source) { d, info, _ ->
            ow = info.size.width
            oh = info.size.height
            d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            d.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
            val (w, h) = PhotoFaceRules.fit(ow, oh, side)
            d.setTargetSize(w, h)
        }
        return Picture(plain(b), ow, oh)
    }

    /** 얼굴 찾기가 받는 모양(ARGB_8888)으로. */
    private fun plain(b: Bitmap): Bitmap {
        if (b.config == Bitmap.Config.ARGB_8888) return b
        try {
            return b.copy(Bitmap.Config.ARGB_8888, false) ?: throw IllegalStateException("copy")
        } finally {
            b.recycle()
        }
    }

    /** 메모리 넘침도 '못 읽음'으로 바꾼다(작업 전체가 죽지 않게). */
    private fun <T> safe(block: () -> T): T? = try {
        WidgetGuard.get(block)
    } catch (_: OutOfMemoryError) {
        null
    }

    /** 읽지 못했으면 null. */
    fun read(ctx: Context, detector: FaceDetector, embedder: PhotoFaceProbe.Embedder?, m: PhoneMediaRules.Media): Read? = safe {
        look(
            detector, embedder,
            { ImageDecoder.createSource(ctx.contentResolver, PhoneMedia.uriOf(m)) },
            { ctx.contentResolver.loadThumbnail(PhoneMedia.uriOf(m), Size(PhotoFaceRules.THUMB, PhotoFaceRules.THUMB), null) },
        )
    }

    /** 받은 그림(원드라이브, 메모리에만 있음)의 얼굴들. 읽지 못했으면 null. */
    fun read(detector: FaceDetector, embedder: PhotoFaceProbe.Embedder?, bytes: ByteArray): Read? =
        safe { look(detector, embedder, { ImageDecoder.createSource(ByteBuffer.wrap(bytes)) }, null) }

    private fun look(detector: FaceDetector, embedder: PhotoFaceProbe.Embedder?, source: () -> ImageDecoder.Source, small: (() -> Bitmap)?): Read {
        val first = safe { open(source(), PhotoFaceRules.FIND) }
            ?: small?.let { s -> safe { plain(s()).let { Picture(it, it.width, it.height) } } }
            ?: throw IllegalStateException("picture")
        var held: Bitmap = first.bitmap
        try {
            val width = held.width
            val height = held.height
            val a = SystemClock.elapsedRealtime()
            val found = Tasks.await(detector.process(InputImage.fromBitmap(held, 0)), 30, TimeUnit.SECONDS).map(::toFound)
            val msDetect = SystemClock.elapsedRealtime() - a
            if (found.isEmpty()) return Read(0, emptyMap(), emptyList(), msDetect, 0L)
            var zoom = 1f
            val side = PhotoFaceRules.detailSide(found, width, height, first.originalWidth, first.originalHeight)
            if (side > 0) {
                safe { open(source(), side) }?.let {
                    held.recycle()
                    held = it.bitmap
                    zoom = held.width.toFloat() / width
                }
            }
            val picked = PhotoFaceRules.pick(found, width, zoom)
            val out = ArrayList<Got>()
            var msEmbed = 0L
            for (f in picked.faces) {
                val box = PhotoPeopleRules.box(f.left, f.top, f.width, f.height, width, height) ?: continue
                val px = crop(held, PhotoFaceRules.align(PhotoFaceRules.scaled(f, zoom)) ?: continue) ?: continue
                val b = SystemClock.elapsedRealtime()
                val v = embedder?.embed(px)
                msEmbed += SystemClock.elapsedRealtime() - b
                if (v != null) out += Got(box, PhotoPeopleRules.quality(f, width, PhotoPeopleRules.luma(px)), v, px)
            }
            return Read(found.size, picked.skips, out, msDetect, msEmbed)
        } finally {
            held.recycle()
        }
    }

    private fun toFound(f: Face): PhotoFaceRules.Found {
        fun p(type: Int) = f.getLandmark(type)?.position?.let { PhotoFaceRules.Pt(it.x, it.y) }
        val b = f.boundingBox
        return PhotoFaceRules.Found(
            b.left.toFloat(), b.top.toFloat(), b.width().toFloat(), b.height().toFloat(),
            f.headEulerAngleY, f.headEulerAngleZ,
            p(FaceLandmark.LEFT_EYE), p(FaceLandmark.RIGHT_EYE), p(FaceLandmark.NOSE_BASE), p(FaceLandmark.MOUTH_LEFT), p(FaceLandmark.MOUTH_RIGHT),
        )
    }

    /** 정렬 변환으로 112×112 얼굴 화소를 만든다. 큰 얼굴은 둘레만 떼어 절반씩 줄인 뒤 마지막만 변환한다(PhotoFaceRules.cut). */
    private fun crop(src: Bitmap, m: FloatArray): IntArray? {
        val c = PhotoFaceRules.cut(m, src.width, src.height) ?: return null
        var piece = Bitmap.createBitmap(src, c.left, c.top, c.width, c.height)
        val s = PhotoFaceRules.SIDE
        val out = Bitmap.createBitmap(s, s, Bitmap.Config.ARGB_8888)
        try {
            repeat(c.halves) {
                val half = Bitmap.createScaledBitmap(piece, piece.width / 2, piece.height / 2, true)
                if (piece !== src && piece !== half) piece.recycle()
                piece = half
            }
            val mx = Matrix().apply { setValues(floatArrayOf(c.matrix[0], c.matrix[1], c.matrix[2], c.matrix[3], c.matrix[4], c.matrix[5], 0f, 0f, 1f)) }
            Canvas(out).drawBitmap(piece, mx, Paint(Paint.FILTER_BITMAP_FLAG))
            val px = IntArray(s * s)
            out.getPixels(px, 0, s, 0, 0, s, s)
            return px
        } finally {
            if (piece !== src) piece.recycle()
            out.recycle()
        }
    }
}
