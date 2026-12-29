package kr.or.kptu.work

import android.content.Context
import java.io.File

/**
 * PHOTO-사람 견주기 사본(설계 docs/design/photo-people.md 4-1절·photo-people-small.md 2절): 서버의 기준 얼굴 숫자값을 실행마다 다시 받지 않게
 * Android Keystore로 암호화해 앱 전용 noBackup 공간에 둔다(백업·기기 옮기기에서 빠짐). 원본이 아니다 — 지워도 서버에서 다시 받는다.
 * 로그아웃하면 지우고, 다른 사람·7일이 지난 것·깨진 것은 읽지 않는다(PhotoPeopleSmall.unpack).
 */
object PhotoPeopleCopy {
    private const val FILE = "photo_people_copy.bin"
    private const val ALIAS = "kptu_photo_people_copy_v1"

    private fun box(context: Context) = KeystoreBox(File(context.applicationContext.noBackupFilesDir, FILE), ALIAS)

    fun read(context: Context, who: String): PhotoPeopleRules.Known? = PhotoPeopleSmall.unpack(box(context).read(), who, System.currentTimeMillis())

    fun write(context: Context, who: String, known: PhotoPeopleRules.Known) = box(context).write(PhotoPeopleSmall.pack(who, known))

    fun clear(context: Context) = box(context).clear()
}
