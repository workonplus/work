package kr.or.kptu.work

/**
 * 앱이 폰 사진첩에 만드는 폴더 이름. 요청 #5424(2026-12-29 사용자 결정 '앱의 옛 이름을 폴더까지 모두 복둥닷컴으로, 연결 끊김 없이'):
 * 새로 만들 때만 새 이름 '복둥닷컴'. 데이터 안전이 먼저: 이미 있는 앱 폴더('Pictures/노조+'·'Pictures/WORK ON+', 'Movies/…')에 사진이 있으면
 * 그 폴더를 계속 쓰고, 폴더를 바꾸거나 사진을 옮기지 않는다(S68-02 11/22 사용자 결정 그대로).
 * 앱 폴더로 알아보는 이름은 [KNOWN] 전부다(앞에 있는 이름의 폴더가 먼저). nojo_words 값은 받기만 한다(옛 부르는 쪽과 모양 맞춤).
 * 안드로이드 API 없이 JVM 단위 시험으로 고정한다(AppFolderRulesTest).
 */
object AppFolderRules {
    const val OLD = "노조+"
    /** 0.5.72까지 새 사용자에게 만들던 이름. 이미 있으면 계속 쓴다. */
    const val WORKON = "WORK ON+"
    const val NEW = "복둥닷컴"
    /** 앱 폴더로 알아보는 이름(이미 있는 폴더를 고르는 차례). */
    val KNOWN: List<String> = listOf(OLD, WORKON, NEW)
    const val NOJO_WORDS = "nojo_words"

    /** existing = 사진이 이미 있는 앱 폴더 이름(없으면 null). 있으면 그 폴더, 없으면 새 이름. */
    @Suppress("UNUSED_PARAMETER")
    fun pick(existing: String?, nojoWords: Boolean?): String = if (existing != null && existing in KNOWN) existing else NEW

    fun pictures(name: String): String = "Pictures/$name/"
    fun movies(name: String): String = "Movies/$name/"

    /** 앱 폴더를 가리키는 상대 경로(알아보는 이름 모두, 사진·동영상)인가. 웹이 원래 폴더를 모를 때 보내는 기본값('Pictures/노조+/')도 여기에 든다. */
    fun isAppDir(dir: String): Boolean = KNOWN.any { dir == pictures(it) || dir == movies(it) }

    /**
     * 저장할 상대 경로. dir == null(편집용 한 장 받기)이면 앱 사진 폴더, 앱 폴더를 가리키면 이 사람의 앱 폴더(사진/동영상은 dir 쪽을 따름),
     * 그 밖(원래 폴더 'DCIM/Camera/' 등)은 그대로.
     */
    fun resolve(dir: String?, home: String): String = when {
        dir == null -> pictures(home)
        !isAppDir(dir) -> dir
        dir.startsWith("Movies/") -> movies(home)
        else -> pictures(home)
    }

    /** 서버 app_my_features 답(글자 목록) → nojo_words가 있나. 목록이 아니면 null(모름). */
    fun nojoWordsOf(status: Int, body: Any?): Boolean? {
        if (status != 200 || body !is List<*>) return null
        return body.any { it == NOJO_WORDS }
    }
}
