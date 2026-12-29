package kr.or.kptu.work

import android.content.Context
import java.io.File

/**
 * 위젯 세션의 새로고침 토큰 보관(설계 5절).
 * Android Keystore에 만든 AES-GCM 키로 암호화해(KeystoreBox) 앱 전용 noBackup 공간 파일 하나에 둔다.
 * 백업·기기 옮기기는 앱 저장 공간 전체가 이미 빠져 있다(allowBackup=false, data_extraction_rules.xml).
 * 위젯은 폰이 잠긴 동안에도 갱신해야 하므로 '잠금 해제 때만' 조건은 걸지 않는다.
 * EncryptedSharedPreferences(security-crypto)는 사용 중단 예고로 쓰지 않는다.
 * 세션을 지울 때(로그아웃) 사람 묶기 사본도 함께 지운다(PhotoPeopleCopy — 다음 로그인 때 서버에서 다시 받는다).
 */
class KeystoreVault(context: Context) : WidgetVault {
    private val app = context.applicationContext
    private val box = KeystoreBox(File(app.noBackupFilesDir, FILE), ALIAS)

    override fun exists(): Boolean = box.exists()

    // 풀 수 없는 파일(키가 바뀜·손상)은 상자가 지운다: 다시 로그인 받는다.
    override fun read(): String? = box.read()?.toString(Charsets.UTF_8)

    override fun write(value: String) = box.write(value.toByteArray(Charsets.UTF_8))

    override fun clear() {
        box.clear()
        WidgetGuard.run { PhotoPeopleCopy.clear(app) }
    }

    private companion object {
        const val ALIAS = "kptu_widget_session_v1"
        const val FILE = "widget_session.bin"
    }
}
