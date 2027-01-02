package kr.or.kptu.work

import android.content.Context
import android.graphics.Bitmap

/**
 * 플레이 판: 폰 사진 보기가 없어(PHONE_GALLERY=false) 사진 찾는 말 만들기 자체가 없다.
 * 사진 뜻 모델·실행기·글자 인식을 넣지 않는다(앱 크기). 같은 이름의 github 판(src/github/java)과 모양만 맞춘 빈 판.
 */
class PhotoClip private constructor(val lock: PhotoClipRules.Lock) : AutoCloseable {
    val dim: Int get() = 0
    val faces: PhotoFaceWordsRules.Table? get() = null

    fun scan(bitmap: Bitmap, mine: List<String> = emptyList(), hasFace: Boolean = false, seen: ((FloatArray) -> Unit)? = null): List<PhotoWordsRules.Word> = emptyList()

    fun look(bitmap: Bitmap): FloatArray = FloatArray(0)

    override fun close() {}

    companion object {
        fun readLock(context: Context): PhotoClipRules.Lock? = null

        fun readFaceVersion(context: Context): Int = 0

        fun open(context: Context): PhotoClip? = null
    }
}
