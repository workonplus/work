package kr.or.kptu.work

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import android.graphics.Bitmap
import android.util.Log
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.FloatBuffer
import java.nio.channels.FileChannel
import java.util.concurrent.TimeUnit

/**
 * PHOTO-찾는말 ② PV2(설계 docs/design/photo-clip-words.md): 앱에 묶인 사진 뜻 모델(SigLIP 2 B/16 사진 쪽, float16 ONNX)과
 * 한국어 낱말 사전으로 사진 한 장의 찾는 말을 고른다. 글이 있을 법한 사진이면 기기 안 한국어 글자 인식(ML Kit, 앱에 묶인 모델)으로 낱말을 더한다.
 * 모델·낱말 숫자 묶음은 APK 안에 압축 없이 들어 있어(build.gradle noCompress) 복사 없이 메모리 지도로 연다.
 * 인식에 네트워크를 쓰지 않는다. 사진·사진 숫자 묶음·인식 글은 폰 밖으로 나가지 않고 로그에도 남기지 않는다. 규칙은 PhotoClipRules(JVM 시험).
 */
class PhotoClip private constructor(
    val lock: PhotoClipRules.Lock,
    private val manifest: PhotoClipRules.Manifest,
    private val dict: List<PhotoClipRules.Entry>,
    private val off: Set<Int>,
    private val words: FloatArray,
    private val env: OrtEnvironment,
    private val session: OrtSession,
    private val text: TextRecognizer?,
    /** 얼굴 자리 낱말 표(PhotoFaceWords). */
    val faces: PhotoFaceWordsRules.Table?,
) : AutoCloseable {

    /** 사진 숫자 묶음 차원(PHO5 닮은 사진 찾기 — 판이 같아야 비교한다). */
    val dim: Int get() = manifest.dim

    /** 작은 그림(긴 변 480 안) 한 장 → 찾는 말. hasFace = 얼굴 자리가 있는 사진(얼굴 자리 낱말은 PhotoFaceWords가 맡으니 사진 전체로는 붙이지 않는다). seen = 사진 숫자 묶음을 받을 곳(PHO5, 닮은 사진 찾기에 다시 씀). */
    fun scan(bitmap: Bitmap, mine: List<String> = emptyList(), hasFace: Boolean = false, seen: ((FloatArray) -> Unit)? = null): List<PhotoWordsRules.Word> =
        PhotoClipRules.scan(input(bitmap), ::encode, { readText(bitmap) }, words, dict, lock, manifest, mine, if (hasFace && faces != null) off + faces.owns else off, seen)

    /** PHO5: 작은 그림 한 장 → 사진 숫자 묶음만(찾는 말은 이미 만든 사진). 글자 인식은 하지 않는다. */
    fun look(bitmap: Bitmap): FloatArray = encode(input(bitmap))

    private fun input(bitmap: Bitmap): FloatArray {
        val s = manifest.size
        // build.py prep와 같이: 가운데 자르기 없이 정사각형으로 늘려 맞춤(양선형).
        val scaled = Bitmap.createScaledBitmap(bitmap, s, s, true)
        val px = IntArray(s * s)
        try {
            scaled.getPixels(px, 0, s, 0, 0, s, s)
        } finally {
            if (scaled !== bitmap) scaled.recycle()
        }
        return PhotoClipRules.pixels(px, s, manifest)
    }

    private fun encode(input: FloatArray): FloatArray {
        val s = manifest.size.toLong()
        OnnxTensor.createTensor(env, FloatBuffer.wrap(input), longArrayOf(1, 3, s, s)).use { t ->
            session.run(mapOf(INPUT to t)).use { r ->
                @Suppress("UNCHECKED_CAST")
                val out = r.get(0).value as Array<FloatArray>
                return out[0]
            }
        }
    }

    private fun readText(bitmap: Bitmap): String? {
        val t = text ?: return null
        return Tasks.await(t.process(InputImage.fromBitmap(bitmap, 0)), 30, TimeUnit.SECONDS).text
    }

    override fun close() {
        WidgetGuard.run { session.close() }
        WidgetGuard.run { text?.close() }
    }

    companion object {
        private const val TAG = "PhotoClip"
        private const val INPUT = "pixel_values"
        private const val THREADS = 4

        /** 지문표만 읽는다(작은 파일 — 훑기 판 확인용). 없거나 틀리면 null. */
        fun readLock(context: Context): PhotoClipRules.Lock? = try {
            PhotoClipRules.lock(context.assets.open(PhotoClipRules.LOCK_ASSET).use { it.readBytes().toString(Charsets.UTF_8) })
        } catch (e: Exception) {
            Log.w(TAG, "lock " + e.javaClass.simpleName)
            null
        }

        /** 얼굴 자리 낱말 표의 판만 읽는다(큰 모델을 열기 전 — 남은 것이 있는지). 없거나 틀리면 0. */
        fun readFaceVersion(context: Context): Int = try {
            MiniJson.num(MiniJson.obj(MiniJson.parse(context.assets.open(PhotoFaceWordsRules.ASSET).use { it.readBytes() }.toString(Charsets.UTF_8)))?.get("version"))?.toInt() ?: 0
        } catch (e: Exception) {
            Log.w(TAG, "faces " + e.javaClass.simpleName)
            0
        }

        /** 앱에 든 모델·사전을 연다. 이 판에 모델이 없거나(플레이 판) 모양이 틀리면 null(그때는 아무것도 하지 않는다). */
        fun open(context: Context): PhotoClip? = try {
            val assets = context.assets
            val lock = PhotoClipRules.lock(assets.open(PhotoClipRules.LOCK_ASSET).use { it.readBytes().toString(Charsets.UTF_8) })
            val manifest = PhotoClipRules.manifest(assets.open(PhotoClipRules.MANIFEST_ASSET).use { it.readBytes().toString(Charsets.UTF_8) }, lock)
            val dictBytes = assets.open(PhotoClipRules.DICT_ASSET).use { it.readBytes() }
            // 사전 줄 순서 = 낱말 숫자 묶음 줄 순서. 모델을 만든 사전과 다르면 쓰지 않는다.
            require(PhotoClipRules.sha256Hex(dictBytes) == lock.dictSha256) { "dict" }
            val dict = PhotoClipRules.dict(dictBytes.toString(Charsets.UTF_8))
            require(dict.size == lock.dictCount) { "dict count" }
            val off = PhotoClipRules.off(assets.open(PhotoClipRules.OFF_ASSET).use { it.readBytes() }.toString(Charsets.UTF_8), dict)
            val words = PhotoClipRules.wordVectors(map(context, lock.wordsAsset), dict.size, manifest.dim)
            val model = map(context, lock.modelAsset)
            require(model.remaining().toLong() == lock.files[lock.modelAsset.removePrefix(PhotoClipRules.DIR + "/")]) { "model size" }
            val env = OrtEnvironment.getEnvironment()
            val options = OrtSession.SessionOptions().apply { setIntraOpNumThreads(THREADS) }
            val session = options.use { env.createSession(model, it) }
            val text = if (lock.ocrMax > 0) TextRecognition.getClient(KoreanTextRecognizerOptions.Builder().build()) else null
            val faces = PhotoFaceWordsRules.table(assets.open(PhotoFaceWordsRules.ASSET).use { it.readBytes() }.toString(Charsets.UTF_8), dict, manifest.dim)
            PhotoClip(lock, manifest, dict, off, words, env, session, text, faces)
        } catch (e: Throwable) {
            Log.w(TAG, "open " + e.javaClass.simpleName)
            null
        }

        /** APK 안 압축 없는 파일을 복사 없이 메모리 지도로(읽기만). */
        private fun map(context: Context, name: String): ByteBuffer =
            context.assets.openFd(name).use { fd ->
                FileInputStream(fd.fileDescriptor).use { input ->
                    input.channel.map(FileChannel.MapMode.READ_ONLY, fd.startOffset, fd.declaredLength)
                }
            }
    }
}
