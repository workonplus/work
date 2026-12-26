package kr.or.kptu.work

import android.content.Context
import android.net.Uri

/**
 * 플레이 판: 폰 사진 보기가 없어(PHONE_GALLERY=false) 사진 속 글자 꺼내기도 없다. 글자 인식을 넣지 않는다(앱 크기).
 * 같은 이름의 github 판(src/github/java)과 모양만 맞춘 빈 판.
 */
object PhotoText {
    const val AVAILABLE = false

    fun read(context: Context, uri: Uri?, bytes: ByteArray?): String = throw UnsupportedOperationException()
}
