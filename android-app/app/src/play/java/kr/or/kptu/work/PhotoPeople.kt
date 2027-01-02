package kr.or.kptu.work

import android.content.Context

/**
 * 플레이 판: 폰 사진 보기가 없어(PHONE_GALLERY=false) 사람 묶기도 없다. 얼굴 찾기·숫자값 모델을 넣지 않는다(앱 크기·플레이 생체정보 정책).
 * 같은 이름의 github 판(src/github/java)과 모양만 맞춘 빈 판 — 작업을 걸지 않는다.
 */
object PhotoPeople {
    const val available: Boolean = false

    fun progress(context: Context): PhotoWordsRules.Progress = PhotoWordsRules.Progress()

    fun sync(context: Context) = Unit

    fun stateMessage(context: Context): String = PhotoPeopleDriveRules.NONE_MESSAGE
}
