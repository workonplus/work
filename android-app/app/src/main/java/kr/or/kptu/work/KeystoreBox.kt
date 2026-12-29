package kr.or.kptu.work

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * 앱 전용 파일 하나를 Android Keystore의 AES-GCM 키(밖으로 꺼낼 수 없음, 이 앱만 사용)로 암호화해 둔다.
 * 쓰는 곳: 위젯 세션 토큰(KeystoreVault), 사람 묶기 사본(PhotoPeopleCopy). 파일·키 이름은 쓰는 곳마다 다르다.
 * 파일 모양: iv 길이 1바이트 + iv + 암호문. 풀 수 없으면(키가 바뀜·손상) 파일과 키를 지우고 null.
 */
class KeystoreBox(private val file: File, private val alias: String) {
    private val lock = Any()

    fun exists(): Boolean = file.isFile

    fun read(): ByteArray? = synchronized(lock) {
        if (!file.isFile) return null
        try {
            val all = file.readBytes()
            val ivLen = all[0].toInt()
            if (ivLen !in 12..16 || all.size <= 1 + ivLen) throw IllegalStateException("file")
            val key = existingKey() ?: throw IllegalStateException("key")
            val cipher = Cipher.getInstance(TRANSFORM)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, all, 1, ivLen))
            cipher.doFinal(all, 1 + ivLen, all.size - 1 - ivLen)
        } catch (_: Exception) {
            clearLocked()
            null
        }
    }

    fun write(value: ByteArray) {
        synchronized(lock) {
            val cipher = Cipher.getInstance(TRANSFORM)
            cipher.init(Cipher.ENCRYPT_MODE, existingKey() ?: newKey())
            val iv = cipher.iv
            val sealed = cipher.doFinal(value)
            val out = ByteArray(1 + iv.size + sealed.size)
            out[0] = iv.size.toByte()
            System.arraycopy(iv, 0, out, 1, iv.size)
            System.arraycopy(sealed, 0, out, 1 + iv.size, sealed.size)
            val tmp = File(file.parentFile, file.name + ".tmp")
            tmp.writeBytes(out)
            if (!tmp.renameTo(file)) {
                tmp.delete()
                throw IllegalStateException("rename")
            }
        }
    }

    fun clear() {
        synchronized(lock) { clearLocked() }
    }

    private fun clearLocked() {
        file.delete()
        File(file.parentFile, file.name + ".tmp").delete()
        try {
            keyStore().deleteEntry(alias)
        } catch (_: Exception) {
        }
    }

    private fun keyStore(): KeyStore = KeyStore.getInstance(STORE).apply { load(null) }

    private fun existingKey(): SecretKey? = keyStore().getKey(alias, null) as? SecretKey

    private fun newKey(): SecretKey {
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE)
        gen.init(
            KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setRandomizedEncryptionRequired(true)
                .build(),
        )
        return gen.generateKey()
    }

    private companion object {
        const val STORE = "AndroidKeyStore"
        const val TRANSFORM = "AES/GCM/NoPadding"
    }
}
