package kr.or.kptu.work

import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions
import java.nio.ByteBuffer
import java.util.concurrent.TimeUnit

/**
 * 사진 속 글자 꺼내기(규칙은 PhotoTextRules): 사진 한 장을 폰 안에서 읽어 글로 돌려준다. 사람이 누를 때 한 장만, 뒤에서 도는 일은 없다.
 * 모델은 찾는 말 만들기(PhotoClip)와 같은 ML Kit 한국어 글자 인식(앱에 묶임, 네트워크 안 씀). 사진·글은 폰 밖으로 나가지 않고 로그에도 남기지 않는다.
 */
object PhotoText {
    const val AVAILABLE = true

    /** 폰 사진 원본(uri) 또는 화면이 넘긴 그림(bytes)에서 글을 읽는다. 화면 실에서 부르지 않는다. 못 읽으면 던진다. */
    fun read(context: Context, uri: Uri?, bytes: ByteArray?): String {
        val source = if (uri != null) ImageDecoder.createSource(context.contentResolver, uri)
        else ImageDecoder.createSource(ByteBuffer.wrap(requireNotNull(bytes)))
        // 찍은 방향(EXIF)은 ImageDecoder가 맞춰 준다. 글자 인식은 메모리에 있는 그림(SOFTWARE)만 받는다.
        val bitmap = ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
            val (w, h) = PhotoTextRules.fit(info.size.width, info.size.height)
            decoder.setTargetSize(w, h)
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        }
        try {
            return TextRecognition.getClient(KoreanTextRecognizerOptions.Builder().build()).use { reader ->
                Tasks.await(reader.process(InputImage.fromBitmap(argb(bitmap), 0)), PhotoTextRules.WAIT_SECONDS, TimeUnit.SECONDS).text
            }
        } finally {
            bitmap.recycle()
        }
    }

    // 10비트 색 사진 등은 8비트 색으로 바꿔 넘긴다.
    private fun argb(bitmap: Bitmap): Bitmap = if (bitmap.config == Bitmap.Config.ARGB_8888) bitmap else bitmap.copy(Bitmap.Config.ARGB_8888, false)
}
