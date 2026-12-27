package kr.or.kptu.work

import java.io.File
import java.nio.file.Files
import java.net.URI
import java.net.URLDecoder
import java.security.MessageDigest
import java.text.Normalizer

/**
 * FILES-통합 3단계(S49-51, 설계 docs/design/files-unified-plan.md J절 H-1): [파일]의 '이 폰' 저장 공간 다리 규칙. 안드로이드 API 없이 JVM 시험으로 고정한다.
 * - 사용자 결정 H-1: 폰 전체 저장 공간('모든 파일 접근', MANAGE_EXTERNAL_STORAGE)을 쓴다. 대신 다리 안전장치를 두껍게:
 *   ① 사진 다리(PhoneMediaRules)와 같은 열쇠·Origin·https·허용 호스트·GET 검사(열쇠는 이 다리 몫으로 따로), ② 쓰기는 사람이 누른 것만(이 판은 읽기만),
 *   ③ Android/data·Android/obb·숨김(점으로 시작) 칸은 다리에서 막는다(목록에서도 빠짐), 경로는 '내부 저장소 뿌리' 안만(../·빈 칸·역슬래시·제어 글자 거절,
 *   바로 가기(심볼릭 링크)로 뿌리 밖이나 막힌 곳을 가리키면 거절), ④ 로그에 파일 이름·경로·목록을 남기지 않고 서버로 보내지 않는다.
 * - 웹(app/phone-files.js)은 다리(KPTUAppShell)에 'pfiles:hello'를 보내 {all, key}를 받고, 목록·원본·작은 그림은
 *   https://<허용 호스트>/work/app/__phone/<열쇠>/files/{list|recent|raw|thumb}?… 를 fetch한다. 앱이 가로채 폰 안에서 답한다.
 * - 'pfiles:ask' = 안드로이드 설정 '모든 파일 접근 허용' 화면(사용자가 한 번 켬). 돌아오면 상태를 다시 알린다.
 */
object PhoneFilesRules {
    /** 경로 한 칸·전체 길이 한도. */
    const val SEG_MAX = 255
    const val PATH_MAX = 1024
    const val DEPTH_MAX = 40
    /**
     * 한 번에 주는 목록 줄 한도(성능). FILES-폰목록전부: 넘는 폴더도 끝이 아니다 — 답에 전체 개수(total·folders·files·images)와
     * 다음 자리(next)를 함께 주고, 화면이 offset·limit로 나머지 쪽을 이어 받는다(사진 메뉴 PhoneMediaRules.page와 같은 방식).
     * offset·limit를 안 보내는 옛 화면은 지금처럼 앞 LIST_MAX줄 + more=true.
     */
    const val LIST_MAX = 3000
    /** 목록 정렬 기준(화면 files-model SORTS 중 다리가 같은 차례로 줄 수 있는 것). 폴더 먼저는 늘 같다. */
    val LIST_SORTS = setOf("name", "modified", "size")
    /** [최근] 줄 한도. */
    const val RECENT_MAX = 300
    const val RECENT_DEFAULT = 200
    const val THUMB_SMALL = 320
    const val THUMB_LARGE = 1600

    sealed class Request {
        /** dir = 뿌리에서의 상대 경로(빈 글 = 뿌리). */
        data class List(val dir: String, val offset: Int = 0, val limit: Int = LIST_MAX, val sort: String = "name", val desc: Boolean = false) : Request()
        data class Recent(val limit: Int) : Request()
        data class Raw(val path: String) : Request()
        data class Thumb(val path: String, val large: Boolean) : Request()
        object Bad : Request()
        object WrongKey : Request()
    }

    enum class Fail(val code: String, val status: Int) {
        PERMISSION("permission", 403),
        KEY("key", 403),
        BAD_REQUEST("bad_request", 400),
        BLOCKED("blocked", 403),
        NOT_FOUND("not_found", 404),
        READ("read", 500),
    }

    private val PATH = Regex("^(?:/work/app)?/__phone/([A-Za-z0-9_-]{22,64})/files/(list|recent|raw|thumb)$")
    private val KEY = Regex("^[A-Za-z0-9_-]{22,64}$")

    fun isKey(value: String?): Boolean = value != null && KEY.matches(value)

    /**
     * 가로챌 주소인가. __phone/…/files/ 주소가 아니면 null(사진 다리·평소 길로), 모양이 틀리면 Bad, 열쇠가 틀리면 WrongKey.
     * https·허용 호스트·기본 포트·사용자 정보 없음·조각(#) 없음·GET만. 사진 다리와 같은 문.
     */
    fun request(url: String?, method: String?, key: String): Request? {
        val u = try {
            if (url == null) null else URI(url)
        } catch (_: Exception) {
            null
        } ?: return null
        val path = u.rawPath ?: return null
        if (!path.contains("/__phone/") || !path.contains("/files/")) return null
        if (!Regex("/__phone/[^/]+/files/").containsMatchIn(path)) return null
        if (!"https".equals(u.scheme, ignoreCase = true) || u.rawUserInfo != null) return Request.Bad
        if (u.port != -1 && u.port != 443) return Request.Bad
        if ((u.host?.lowercase() ?: "") !in ShellRules.INTERNAL_HOSTS) return Request.Bad
        if (!"GET".equals(method, ignoreCase = true) || u.rawFragment != null) return Request.Bad
        val m = PATH.matchEntire(path) ?: return Request.Bad
        if (!isKey(key) || !sameKey(m.groupValues[1], key)) return Request.WrongKey
        val q = query(u.rawQuery) ?: return Request.Bad
        return when (m.groupValues[2]) {
            "list" -> {
                if (q.keys.any { it !in setOf("dir", "offset", "limit", "sort", "order") }) return Request.Bad
                val dir = q["dir"] ?: ""
                if (dir.isNotEmpty() && segments(dir) == null) return Request.Bad
                val num = { k: String, d: Int -> q[k]?.let { if (Regex("^[0-9]{1,7}$").matches(it)) it.toInt() else -1 } ?: d }
                val offset = num("offset", 0)
                val limit = num("limit", LIST_MAX)
                val sort = q["sort"] ?: "name"
                val order = q["order"] ?: "asc"
                if (offset < 0 || limit !in 1..LIST_MAX || sort !in LIST_SORTS || (order != "asc" && order != "desc")) return Request.Bad
                Request.List(dir, offset, limit, sort, order == "desc")
            }
            "recent" -> {
                if (q.keys.any { it != "limit" }) return Request.Bad
                val limit = q["limit"]?.let { if (Regex("^[0-9]{1,4}$").matches(it)) it.toInt() else return Request.Bad } ?: RECENT_DEFAULT
                if (limit !in 1..RECENT_MAX) return Request.Bad
                Request.Recent(limit)
            }
            "raw" -> {
                if (q.keys.any { it != "path" }) return Request.Bad
                val p = q["path"] ?: return Request.Bad
                if (segments(p) == null) return Request.Bad
                Request.Raw(p)
            }
            else -> {
                if (q.keys.any { it != "path" && it != "s" }) return Request.Bad
                val p = q["path"] ?: return Request.Bad
                val s = q["s"] ?: "small"
                if (segments(p) == null || (s != "small" && s != "large")) return Request.Bad
                Request.Thumb(p, s == "large")
            }
        }
    }

    /**
     * 상대 경로 → 칸 목록. 빈 칸·'.'·'..'·역슬래시·제어 글자·NUL, 칸 255자·전체 1024자·40단계 넘음, 맨 앞·뒤 '/'는 null.
     * 숨김 칸(점으로 시작)과 막힌 곳(Android/data·Android/obb)도 null — 다리로는 닿지 않는다.
     */
    fun segments(rel: String): kotlin.collections.List<String>? {
        if (rel.isEmpty() || rel.length > PATH_MAX) return null
        if (rel.startsWith("/") || rel.endsWith("/")) return null
        val segs = rel.split('/')
        if (segs.size > DEPTH_MAX) return null
        for (s in segs) {
            if (!segmentOk(s)) return null
        }
        if (blocked(segs)) return null
        return segs
    }

    fun segmentOk(s: String): Boolean =
        s.isNotEmpty() && s.length <= SEG_MAX && s != "." && s != ".." && !s.startsWith(".") &&
            s.none { it == '\\' || it == '\u0000' || it.isISOControl() }

    /** Android/data·Android/obb(와 그 안)는 막는다. 대소문자 구분 없이. */
    fun blocked(segs: kotlin.collections.List<String>): Boolean =
        segs.size >= 2 && segs[0].equals("Android", ignoreCase = true) && (segs[1].equals("data", ignoreCase = true) || segs[1].equals("obb", ignoreCase = true))

    /** 목록에 보일 한 칸인가: 숨김·막힌 곳 빼기. parent = 그 폴더의 칸 목록(뿌리면 빈 목록). */
    fun visibleChild(parent: kotlin.collections.List<String>, name: String): Boolean = segmentOk(name) && !blocked(parent + name)

    /**
     * 상대 경로 → 실제 파일. 뿌리(root) 안이고 막힌 곳이 아닐 때만. 바로 가기를 따라간 실제 위치(canonical)도 다시 본다.
     * dir=true면 빈 글(뿌리)도 받는다.
     */
    fun resolve(root: File, rel: String, dir: Boolean = false): File? {
        val base = try { root.canonicalFile } catch (_: Exception) { return null }
        if (rel.isEmpty()) return if (dir) base else null
        val segs = segments(rel) ?: return null
        val f = try { File(base, segs.joinToString(File.separator)).canonicalFile } catch (_: Exception) { return null }
        val real = relOf(base, f) ?: return null
        if (real.isEmpty()) return if (dir) f else null
        val realSegs = real.split('/')
        if (blocked(realSegs) || realSegs.any { it.startsWith(".") }) return null
        return f
    }

    /** 뿌리(canonical) 기준 상대 경로. 뿌리 밖이면 null, 뿌리 자체면 빈 글. */
    fun relOf(base: File, f: File): String? {
        val b = base.path.trimEnd(File.separatorChar)
        val p = f.path
        if (p == b) return ""
        if (!p.startsWith(b + File.separator)) return null
        return p.substring(b.length + 1).replace(File.separatorChar, '/')
    }

    /** 확장자 → 종류(화면 미리보기·받는 쪽 Content-Type). 모르는 것은 application/octet-stream. */
    fun mimeOf(name: String): String {
        val ext = name.substringAfterLast('.', "").lowercase()
        return MIMES[ext] ?: "application/octet-stream"
    }

    private val MIMES = mapOf(
        "jpg" to "image/jpeg", "jpeg" to "image/jpeg", "png" to "image/png", "gif" to "image/gif", "webp" to "image/webp",
        "heic" to "image/heic", "heif" to "image/heif", "bmp" to "image/bmp",
        "mp4" to "video/mp4", "mov" to "video/quicktime", "3gp" to "video/3gpp", "webm" to "video/webm", "mkv" to "video/x-matroska",
        "mp3" to "audio/mpeg", "m4a" to "audio/mp4", "wav" to "audio/wav", "ogg" to "audio/ogg", "amr" to "audio/amr",
        "pdf" to "application/pdf", "txt" to "text/plain", "md" to "text/markdown", "csv" to "text/csv", "json" to "application/json",
        "hwp" to "application/x-hwp", "hwpx" to "application/hwp+zip",
        "doc" to "application/msword", "docx" to "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "xls" to "application/vnd.ms-excel", "xlsx" to "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "ppt" to "application/vnd.ms-powerpoint", "pptx" to "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "zip" to "application/zip",
    )

    fun isImage(mime: String) = mime.startsWith("image/")
    fun isVideo(mime: String) = mime.startsWith("video/")

    /** 목록 한 줄. path = 뿌리 기준 상대 경로(폴더 안 목록에서는 이름만으로도 되지만 [최근]과 모양을 같게). */
    data class Entry(val path: String, val name: String, val dir: Boolean, val size: Long, val modifiedMs: Long, val mime: String)

    /**
     * 폴더 먼저, 그다음 기준(이름·바뀐 날·크기) 순. 화면(files-model sortRows)과 같은 차례여야 쪽을 이어 붙여도 줄이 섞이지 않는다:
     * 이름은 숫자 덩어리를 수로 비교·대소문자 무시(화면 Intl.Collator numeric), 같으면 이름 그대로·경로. 바뀐 날·크기가 같으면 이름 순.
     * desc는 기준만 뒤집는다(폴더 먼저는 그대로, 화면과 같음).
     */
    fun sortEntries(list: kotlin.collections.List<Entry>, sort: String = "name", desc: Boolean = false): kotlin.collections.List<Entry> {
        val sign = if (desc) -1 else 1
        val byName = Comparator<Entry> { a, b -> naturalCompare(a.name, b.name).let { if (it != 0) it else a.path.compareTo(b.path) } }
        return list.sortedWith { a, b ->
            if (a.dir != b.dir) return@sortedWith if (a.dir) -1 else 1
            when (sort) {
                "modified" -> maxOf(0L, a.modifiedMs).compareTo(maxOf(0L, b.modifiedMs)).let { if (it != 0) sign * it else byName.compare(a, b) }
                "size" -> (if (a.dir || a.size < 0) -1L else a.size).compareTo(if (b.dir || b.size < 0) -1L else b.size).let { if (it != 0) sign * it else byName.compare(a, b) }
                else -> sign * byName.compare(a, b)
            }
        }
    }

    /** 숫자 덩어리는 수로(앞 0 무시), 글자는 대소문자 무시로 비교. */
    fun naturalCompare(a: String, b: String): Int {
        var i = 0
        var j = 0
        while (i < a.length && j < b.length) {
            val ca = a[i]
            val cb = b[j]
            if (ca.isDigit() && cb.isDigit()) {
                var ie = i
                while (ie < a.length && a[ie].isDigit()) ie++
                var je = j
                while (je < b.length && b[je].isDigit()) je++
                val na = a.substring(i, ie).trimStart('0')
                val nb = b.substring(j, je).trimStart('0')
                if (na.length != nb.length) return na.length.compareTo(nb.length)
                val c = na.compareTo(nb)
                if (c != 0) return c
                i = ie
                j = je
            } else {
                val c = ca.lowercaseChar().compareTo(cb.lowercaseChar())
                if (c != 0) return c
                i++
                j++
            }
        }
        return (a.length - i).compareTo(b.length - j)
    }

    fun entryJson(e: Entry): String = buildString {
        append("{\"p\":").append(ShellRules.jsonString(e.path))
        append(",\"n\":").append(ShellRules.jsonString(e.name))
        append(",\"d\":").append(e.dir)
        append(",\"s\":").append(if (e.dir) 0 else maxOf(0L, e.size))
        append(",\"m\":").append(maxOf(0L, e.modifiedMs))
        if (!e.dir) append(",\"t\":").append(ShellRules.jsonString(e.mime))
        append('}')
    }

    /**
     * 한 쪽: offset부터 limit줄. next = 다음 쪽 offset(끝이면 null), more = 뒤가 더 있음(옛 화면용, next와 같은 뜻).
     * total·folders·files·images = 그 폴더 전체 개수(받은 줄 수가 아님 — 화면 머리 숫자는 이 값). images = 사진(image 종류) 파일 수.
     */
    fun listJson(dir: String, entries: kotlin.collections.List<Entry>, offset: Int = 0, limit: Int = LIST_MAX, sort: String = "name", desc: Boolean = false): String {
        val sorted = sortEntries(entries, sort, desc)
        val from = offset.coerceIn(0, sorted.size)
        val to = minOf(sorted.size, from + limit.coerceIn(1, LIST_MAX))
        val shown = sorted.subList(from, to)
        val folders = sorted.count { it.dir }
        val images = sorted.count { !it.dir && isImage(it.mime) }
        val next = if (to < sorted.size) to.toString() else "null"
        return "{\"dir\":" + ShellRules.jsonString(dir) + ",\"items\":[" + shown.joinToString(",", transform = ::entryJson) + "],\"more\":" + (to < sorted.size) +
            ",\"next\":" + next + ",\"total\":" + sorted.size + ",\"folders\":" + folders + ",\"files\":" + (sorted.size - folders) + ",\"images\":" + images + "}"
    }

    /** [최근]: 파일만, 바뀐 시각 새것부터, 숨김·막힌 곳 빼고 limit까지. */
    fun recentJson(entries: kotlin.collections.List<Entry>, limit: Int): String {
        val list = entries.filter { !it.dir && segments(it.path) != null }
            .sortedWith(compareByDescending<Entry> { it.modifiedMs }.thenBy { it.path })
            .take(limit)
        return "{\"items\":[" + list.joinToString(",", transform = ::entryJson) + "]}"
    }

    /** MediaStore relative_path('Download/' 등) + 이름 → 상대 경로. 모양이 이상하면 null. */
    fun joinRel(relativePath: String?, name: String?): String? {
        val n = name ?: return null
        val dir = (relativePath ?: "").trim('/')
        val p = if (dir.isEmpty()) n else "$dir/$n"
        return if (segments(p) != null) p else null
    }

    fun failJson(f: Fail): String = "{\"error\":\"" + f.code + "\"}"

    fun reasonPhrase(status: Int): String = when (status) {
        400 -> "Bad Request"
        403 -> "Forbidden"
        404 -> "Not Found"
        else -> "Internal Server Error"
    }

    // ── 다리 글 ──

    sealed class Message {
        object Hello : Message()
        object Ask : Message()
        /** PHONE-폴더휴지통: 앱 휴지통 목록(읽기, 30일 지난 칸은 이때 비운다) → pfiles:trash:{days,items}. */
        object TrashList : Message()
    }

    fun message(data: String?): Message? = when (data) {
        "pfiles:hello" -> Message.Hello
        "pfiles:ask" -> Message.Ask
        "pfiles:trash" -> Message.TrashList
        else -> null
    }

    /**
     * 지금 상태. all = '모든 파일 접근'이 켜짐(안드로이드 11+). can = 이 폰에서 켤 수 있음(11+).
     * 열쇠는 켜져 있을 때만 준다. v = 다리 판(화면이 아는 것만 쓰게).
     */
    fun stateMessage(all: Boolean, can: Boolean, key: String): String {
        // v2(3-③): write = 받기·새 폴더·이름·휴지통(pfiles:op·pfiles:save)을 안다.
        // del(S53-7, 0.5.4): 휴지통이 문서·PDF까지 되고, 못 한 이유(refused·direct·missing)를 답에 붙인다.
        // mv·rmdir(FILES-옮기기한도없앰, 0.5.33): 폰 안 옮기기 = 이름 바꾸기 한 번(폴더째, 개수 한도 없음), 빈 폴더 지우기(빈 것만 — 파일은 지우지 않음).
        // page(FILES-폰목록전부, 0.5.34): 폴더 목록 쪽 나눔(offset·limit·sort·order)과 전체 개수(total·folders·files·images)를 안다.
        // filetrash(PF2, 0.5.50): 파일 휴지통 = 사진·동영상·음악(색인에 있는 것)은 안드로이드 휴지통, 나머지(문서·색인에 없는 파일)는 앱 휴지통(답에 ids).
        // apptrash(PHONE-폴더휴지통, 0.5.35): 폴더 [삭제] = 폴더째 앱 휴지통(apptrash), 복구(restore)·영구 삭제(purge), 목록(pfiles:trash), 30일 뒤 비움.
        val sb = StringBuilder("pfiles:state:{\"v\":2,\"write\":true,\"del\":true,\"mv\":true,\"rmdir\":true,\"page\":true,\"apptrash\":true,\"filetrash\":true,\"can\":").append(can).append(",\"all\":").append(all && can)
        if (all && can) sb.append(",\"key\":").append(ShellRules.jsonString(key))
        return sb.append('}').toString()
    }

    // ── 쓰기(3-③, S49-51): 사람이 누른 것만(웹이 confirm:true를 붙인 것만 받는다). 덮어쓰기 없음(같은 이름은 '이름 (2)'). ──
    // - pfiles:op:{"op":"mkdir","dir":"Download","name":"새 폴더","confirm":true} / {"op":"rename","path":"Download/a.txt","name":"b.txt",…}
    //   / {"op":"trash","paths":["Download/a.txt"],…}(파일만, 안드로이드 휴지통 — 시스템 확인 창) → pfiles:done:{ok,op,path?,count?,error?}
    // - 클라우드 → 폰 받기: pfiles:save:begin:{"dir","name","size","confirm":true} → pfiles:save:part:<base64>… → pfiles:save:end → pfiles:save:{ok,step,got,path?,error?}
    //   받는 동안은 그 폴더의 숨긴 임시 파일(점으로 시작, 목록에 안 보임)에 쓰고, 다 받고 크기가 맞을 때만 번호 붙인 이름으로 바꾼다. 그만두면 임시 파일을 지운다.

    const val SAVE_MAX = 1024L * 1024 * 1024
    /** 한 조각(base64 글자 수). 웹은 384KB 바이트씩 보낸다(base64 512KB). */
    const val PART_MAX = 700_000
    const val TRASH_MAX = 50
    const val NAME_MAX = 255
    const val TEMP_PREFIX = ".web2-part-"

    sealed class Write {
        data class Mkdir(val dir: String, val name: String) : Write()
        data class Rename(val path: String, val name: String) : Write()
        data class Trash(val paths: kotlin.collections.List<String>) : Write()
        /** 폰 안 옮기기(FILES-옮기기한도없앰): path를 dir 폴더 안으로. numbered = 같은 이름이면 '이름 (2)'(아니면 exists). */
        data class Move(val path: String, val dir: String, val numbered: Boolean) : Write()
        /** 빈 폴더 지우기: 각 폴더 안의 빈 하위 폴더부터 지우고, 그 폴더도 비었을 때만 지운다. 파일은 하나도 지우지 않는다. */
        data class Rmdir(val paths: kotlin.collections.List<String>) : Write()
        /** PHONE-폴더휴지통: 폴더째 앱 휴지통(폴더만, 맨 위 표준 폴더는 안 됨). */
        data class AppTrash(val paths: kotlin.collections.List<String>) : Write()
        /** 앱 휴지통 칸(id)을 원래 자리로. */
        data class Restore(val ids: kotlin.collections.List<String>) : Write()
        /** 앱 휴지통 칸(id) 영구 삭제. all = 모두 비우기(ids는 비어 있음). 경로는 받지 않는다. */
        data class Purge(val ids: kotlin.collections.List<String>, val all: Boolean) : Write()
        data class Begin(val dir: String, val name: String, val size: Long) : Write()
        data class Part(val base64: String) : Write()
        object End : Write()
        object Cancel : Write()
    }

    private val BAD_NAME = Regex("[/\\\\:*?\"<>|]")
    private val B64 = Regex("^[A-Za-z0-9+/]*={0,2}$")

    /** 새 이름 하나: 경로 칸 규칙 + 윈도·SD 카드가 못 받는 글자 없음 + 앞뒤 빈칸·끝 점 없음. */
    fun nameOk(name: String?): Boolean =
        name != null && segmentOk(name) && name.length <= NAME_MAX && !BAD_NAME.containsMatchIn(name) && name.trim() == name && !name.endsWith(".")

    /** 폴더 값: 빈 글(맨 위) 또는 막히지 않은 상대 경로. */
    fun dirOk(dir: String?): Boolean = dir != null && (dir.isEmpty() || segments(dir) != null)

    fun write(data: String?): Write? {
        if (data == null || data.length > PART_MAX + 40) return null
        return when {
            data.startsWith("pfiles:op:") -> op(data.substring("pfiles:op:".length))
            data.startsWith("pfiles:save:begin:") -> begin(data.substring("pfiles:save:begin:".length))
            data.startsWith("pfiles:save:part:") -> data.substring("pfiles:save:part:".length)
                .takeIf { it.isNotEmpty() && it.length <= PART_MAX && it.length % 4 == 0 && B64.matches(it) }?.let { Write.Part(it) }
            data == "pfiles:save:end" -> Write.End
            data == "pfiles:save:cancel" -> Write.Cancel
            else -> null
        }
    }

    private fun obj(raw: String): Map<String, Any?>? {
        if (raw.length > 40_000) return null
        val o = try { MiniJson.obj(MiniJson.parse(raw)) } catch (_: Exception) { null } ?: return null
        return if (o["confirm"] == true) o else null
    }

    private fun op(raw: String): Write? {
        val o = obj(raw) ?: return null
        return when (MiniJson.str(o["op"])) {
            "mkdir" -> {
                val dir = MiniJson.str(o["dir"]) ?: ""
                val name = MiniJson.str(o["name"])
                if (!dirOk(dir) || !nameOk(name) || segments(if (dir.isEmpty()) name!! else "$dir/$name") == null) null else Write.Mkdir(dir, name!!)
            }
            "rename" -> {
                val path = MiniJson.str(o["path"]) ?: return null
                val name = MiniJson.str(o["name"])
                if (segments(path) == null || !nameOk(name)) return null
                val parent = path.substringBeforeLast('/', "")
                if (segments(if (parent.isEmpty()) name!! else "$parent/$name") == null) null else Write.Rename(path, name!!)
            }
            "trash" -> {
                val list = MiniJson.list(o["paths"]) ?: return null
                if (list.isEmpty() || list.size > TRASH_MAX) return null
                val paths = list.map { (it as? String)?.takeIf { p -> segments(p) != null } ?: return null }.distinct()
                Write.Trash(paths)
            }
            "move" -> {
                val path = MiniJson.str(o["path"]) ?: return null
                val dir = MiniJson.str(o["dir"]) ?: ""
                if (segments(path) == null || !dirOk(dir)) return null
                // 자기 안으로는 옮기지 않는다(앱이 실제 위치로 다시 본다).
                if (dir == path || dir.startsWith("$path/")) return null
                Write.Move(path, dir, o["numbered"] == true)
            }
            "rmdir" -> {
                val list = MiniJson.list(o["paths"]) ?: return null
                if (list.isEmpty() || list.size > TRASH_MAX) return null
                val paths = list.map { (it as? String)?.takeIf { p -> segments(p) != null && !keepDir(p) } ?: return null }.distinct()
                Write.Rmdir(paths)
            }
            "apptrash" -> {
                val list = MiniJson.list(o["paths"]) ?: return null
                if (list.isEmpty() || list.size > PhoneAppTrash.MAX) return null
                val paths = list.map { (it as? String)?.takeIf { p -> segments(p) != null && !keepDir(p) } ?: return null }.distinct()
                Write.AppTrash(paths)
            }
            "restore" -> ids(o["ids"])?.let { Write.Restore(it) }
            "purge" -> when {
                o["all"] == true -> if (o["ids"] == null) Write.Purge(emptyList(), true) else null
                else -> ids(o["ids"])?.let { Write.Purge(it, false) }
            }
            else -> null
        }
    }

    /** 앱 휴지통 칸 목록: 1~50개, 모양이 맞는 id만(경로는 받지 않는다). */
    private fun ids(raw: Any?): kotlin.collections.List<String>? {
        val list = MiniJson.list(raw) ?: return null
        if (list.isEmpty() || list.size > PhoneAppTrash.MAX) return null
        return list.map { (it as? String)?.takeIf { s -> PhoneAppTrash.isId(s) } ?: return null }.distinct()
    }

    private fun begin(raw: String): Write.Begin? {
        val o = obj(raw) ?: return null
        val dir = MiniJson.str(o["dir"]) ?: ""
        val name = MiniJson.str(o["name"])
        val size = MiniJson.num(o["size"])?.takeIf { it == Math.floor(it) && it >= 0 && it <= SAVE_MAX }?.toLong() ?: return null
        if (!dirOk(dir) || !nameOk(name)) return null
        if (segments(if (dir.isEmpty()) name!! else "$dir/$name") == null) return null
        return Write.Begin(dir, name!!, size)
    }

    /** 받은 크기 세기: 선언한 크기를 넘으면 거절, 같아야 끝. */
    class Saving(val size: Long) {
        var got = 0L
            private set
        fun add(n: Int): Boolean {
            if (n <= 0 || got + n > size) return false
            got += n
            return true
        }
        val complete: Boolean get() = got == size
    }

    private val EXT = Regex("\\.([A-Za-z0-9]{1,10})$")
    private val NUMBERED = Regex("^(.*\\S) \\((\\d{1,4})\\)$")

    /**
     * 같은 이름이면 '이름 (2).확장자'처럼 번호(웹 app/file-rename-name.mjs numberedName과 같은 규칙, 대소문자 무시).
     * taken = 그 폴더에 이미 있는 이름들.
     */
    fun numbered(name: String, taken: Collection<String>): String {
        val lower = taken.map { it.lowercase() }.toSet()
        if (name.lowercase() !in lower) return name
        val m = EXT.find(name)
        val (full, ext) = if (m == null || m.range.first == 0) name to "" else name.substring(0, m.range.first) to name.substring(m.range.first)
        val n = NUMBERED.matchEntire(full)
        val base = n?.groupValues?.get(1) ?: full
        var i = n?.groupValues?.get(2)?.toInt()?.plus(1) ?: 2
        while (i < 10000) {
            val c = "$base ($i)$ext"
            if (c.lowercase() !in lower) return c
            i++
        }
        return "$base (${System.currentTimeMillis()})$ext"
    }

    // ── 빈 폴더 지우기(FILES-옮기기한도없앰, 0.5.33) ──
    // 사용자 결정 2026-11-29 "삭제가 내 의도": 이 폰 폴더 [삭제] = 안 파일은 안드로이드 휴지통(영구 삭제 없음, H-3), 그 뒤 빈 폴더는 폴더 자체를 지운다.
    // 파일은 하나도 지우지 않는다: 빈 디렉터리만 File.delete(운영체제가 비어 있지 않으면 거절 — 지우는 사이 새 파일이 생겨도 잃지 않음).
    // 바로 가기(심볼릭 링크)는 따라가지도 지우지도 않는다. 안드로이드 휴지통에 든 파일(.trashed-…)은 30일 동안 그 폴더에 숨어 있으므로 폴더는 남는다(trashed).

    /** 맨 위 표준 폴더(DCIM·Download 등)는 비어도 지우지 않는다(앱·시스템이 쓰는 자리). */
    private val KEEP_TOP = setOf("android", "dcim", "download", "documents", "pictures", "movies", "music", "alarms", "notifications",
        "podcasts", "ringtones", "audiobooks", "recordings")
    fun keepDir(rel: String): Boolean = !rel.contains('/') && rel.lowercase() in KEEP_TOP

    class Removed(val gone: Boolean, val folders: Int, val why: String)

    /** dir 안의 빈 하위 폴더부터 지우고, dir도 비면 지운다. gone = dir이 사라졌나, folders = 지운 폴더 수(dir 포함), why = 남은 까닭(not_empty·trashed·write). */
    fun removeEmpty(dir: File): Removed {
        if (Files.isSymbolicLink(dir.toPath()) || !dir.isDirectory) return Removed(false, 0, "not_empty")
        var folders = 0
        var why = ""
        val kids = dir.listFiles() ?: return Removed(false, 0, "write")
        for (k in kids) {
            if (k.isDirectory && !Files.isSymbolicLink(k.toPath())) {
                val r = removeEmpty(k)
                folders += r.folders
                if (!r.gone && why.isEmpty()) why = r.why
            }
        }
        val left = dir.list() ?: return Removed(false, folders, "write")
        if (left.isNotEmpty()) {
            val trashedOnly = left.all { it.startsWith(".trashed-") }
            return Removed(false, folders, if (why.isNotEmpty()) why else if (trashedOnly) "trashed" else "not_empty")
        }
        if (!dir.delete()) return Removed(false, folders, if (dir.exists() && (dir.list()?.isNotEmpty() == true)) "not_empty" else "write")
        return Removed(true, folders + 1, why)
    }

    fun doneMessage(ok: Boolean, op: String, path: String? = null, count: Int = 0, error: String = "", ids: kotlin.collections.List<String>? = null): String {
        val sb = StringBuilder("pfiles:done:{\"ok\":").append(ok).append(",\"op\":").append(ShellRules.jsonString(op))
        if (path != null) sb.append(",\"path\":").append(ShellRules.jsonString(path))
        sb.append(",\"count\":").append(count)
        if (ids != null) sb.append(",\"ids\":[").append(ids.joinToString(",") { ShellRules.jsonString(it) }).append(']')
        if (error.isNotEmpty()) sb.append(",\"error\":").append(ShellRules.jsonString(error))
        return sb.append('}').toString()
    }

    // ── 휴지통 길 고르기(S53-7 FILES-이폰지우기 0.5.4 → PF2 0.5.50) ──
    // 안드로이드 휴지통 확인 창(MediaStore.createTrashRequest)은 사진·동영상·음악 모음 주소만 받는다. MediaStore.Files 주소를 넘기면
    // IllegalArgumentException("All requested items must be Media items")으로 창이 뜨지 않는다 — 0.5.3까지 '이 폰' 휴지통이 모두 '폰에 쓰지 못했어요'였던 까닭.
    // PF2(요청 #4196, 0.5.50): '이 폰' 목록은 파일 경로로 읽는데, 0.5.49까지 휴지통은 폰 색인(MediaStore) 줄로만 넣었다(문서는 IS_TRASHED=1).
    // 그래서 색인에 없는 파일(.nomedia 폴더 안, 색인이 건너뛴 파일 등)은 목록에 보여도 늘 missing('폰이 아직 모르는 파일이라… 잠시 뒤 다시')이었고,
    // 다시 해도 같았다. 이제 길은 둘이다.
    //  - 색인에 사진·동영상·음악으로 있는 파일 → 그 모음 주소로 안드로이드 휴지통(확인 창, 갤러리 휴지통에서 30일 안에 복구).
    //  - 나머지(문서·PDF·한글, 색인에 없는 파일 모두) → 경로로 앱 휴지통(PhoneAppTrash, 이름 바꾸기 한 번 — 폴더와 같은 곳).
    //    [파일] › 이 폰 › 휴지통에서 30일 안에 복구·30일 뒤 비움. 색인에 기대지 않아 목록에 보이는 파일이면 늘 간다.
    // 영구 삭제(File.delete)는 쓰지 않는다(H-3).

    enum class TrashWay { IMAGE, VIDEO, AUDIO, APP }

    // ── 폰 색인(MediaStore.Files) 줄 찾기(PF1, 0.5.43) ──
    // 휴지통(IS_TRASHED·확인 창)은 파일 경로가 아니라 색인 줄 번호로 한다. 그래서 '이 폰' 경로 → 색인 줄을 찾는 조건이 어긋나면 파일이 있어도 missing
    // ('폰이 아직 모르는 파일이라…')이 되고, 색인을 다시 시켜도 같다. 0.5.42까지 어긋나던 세 경우를 이 한 곳에서 맞춘다.
    // ① 맨 위(뿌리) 파일: 안드로이드 색인(MediaProvider)은 relative_path를 빈 글이 아니라 "/"로 둔다 — 0.5.42까지 ""로만 찾아 늘 못 찾음(사용자 증상).
    //    읽기 쪽 joinRel은 앞뒤 '/'를 떼어 이미 맞았다.
    // ② 한글 이름: 다른 기기·앱에서 온 파일은 이름이 풀어 쓴 꼴(NFD)일 수 있다. 폴더·이름 모두 모은 꼴(NFC)·풀어 쓴 꼴 둘 다로 찾는다.
    // ③ relative_path가 비었거나 기기마다 모양이 다른 줄: 전체 경로(_data)가 같으면 그 줄이다('모든 파일 접근'이라 _data로 찾을 수 있다).
    // 여러 줄이 걸리면 indexRowOk가 전체 경로를 이 파일 자리와 다시 맞춘다(다른 폴더의 같은 이름 파일을 넣지 않게).
    // 열 이름은 MediaStore 상수 값 그대로(relative_path·_display_name·_data) — 안드로이드 없이 JVM 시험으로 고정하려고 글자로 둔다.

    /** 모은 꼴·풀어 쓴 꼴(겹치면 하나). */
    private fun forms(s: String): kotlin.collections.List<String> =
        listOf(s, Normalizer.normalize(s, Normalizer.Form.NFC), Normalizer.normalize(s, Normalizer.Form.NFD)).distinct()

    private fun nfc(s: String): String = Normalizer.normalize(s, Normalizer.Form.NFC)

    class IndexKey(val relPaths: kotlin.collections.List<String>, val names: kotlin.collections.List<String>, val datas: kotlin.collections.List<String>) {
        private fun marks(n: Int) = List(n) { "?" }.joinToString(",")
        fun selection(): String =
            "(relative_path IN (" + marks(relPaths.size) + ") AND _display_name IN (" + marks(names.size) + ")) OR _data IN (" + marks(datas.size) + ")"
        fun args(): Array<String> = (relPaths + names + datas).toTypedArray()
        /** selection()과 같은 판정(시험용·설명용). */
        fun matches(relativePath: String?, displayName: String?, data: String?): Boolean =
            (relativePath != null && displayName != null && relativePath in relPaths && displayName in names) || (data != null && data in datas)
    }

    /** '이 폰' 상대 경로 + 그 파일의 실제 전체 경로 → 색인 줄 찾는 조건. 경로가 규칙 밖이면 null. */
    fun indexKey(rel: String, absPath: String): IndexKey? {
        val segs = segments(rel) ?: return null
        val dir = segs.dropLast(1).joinToString("/")
        val relPaths = if (dir.isEmpty()) listOf("/", "") else forms(dir).map { "$it/" }
        return IndexKey(relPaths, forms(segs.last()), forms(absPath))
    }

    /** 내부 저장소 뿌리가 색인에 적히는 여러 이름(같은 곳). */
    private val PRIMARY_ROOT = Regex("^(/storage/emulated/[0-9]+|/sdcard|/storage/self/primary)$", RegexOption.IGNORE_CASE)

    /**
     * 고른 색인 줄의 전체 경로(_data)가 바로 이 파일(뿌리 root + rel)인가. 경로를 모르면(null) 조건으로만 판단한다.
     * 한글 꼴·대소문자 차이(내부 저장소는 대소문자를 가리지 않음)는 같은 파일로 보고, 뿌리는 같은 곳의 다른 이름도 받는다.
     */
    fun indexRowOk(data: String?, rel: String, root: String): Boolean {
        if (data == null) return true
        val d = nfc(data)
        val tail = "/" + nfc(rel)
        if (!d.endsWith(tail, ignoreCase = true)) return false
        val head = d.substring(0, d.length - tail.length)
        return head.equals(nfc(root).trimEnd('/'), ignoreCase = true) || PRIMARY_ROOT.matches(head)
    }

    /** MediaStore.Files.FileColumns.MEDIA_TYPE 값(1 사진·2 음악·3 동영상) → 휴지통 길. 값이 없거나 다른 종류(0 없음·4 재생목록·5 자막·6 문서)는 APP(앱 휴지통). */
    fun trashWay(mediaType: Int?): TrashWay = when (mediaType) {
        1 -> TrashWay.IMAGE
        2 -> TrashWay.AUDIO
        3 -> TrashWay.VIDEO
        else -> TrashWay.APP
    }

    /** 색인 줄(없으면 null) → 휴지통 길. 색인에 없는 파일은 경로로 앱 휴지통(PF2). */
    fun trashWayOf(row: Pair<Long, Int?>?): TrashWay = if (row == null) TrashWay.APP else trashWay(row.second)

    /** 색인에 아직 없을 때 색인을 한 번 시켜 볼 파일인가(이름으로 사진·동영상·음악). 나머지는 기다리지 않고 바로 앱 휴지통. */
    fun mediaByName(name: String): Boolean = mimeOf(name).let { isImage(it) || isVideo(it) || it.startsWith("audio/") }

    /**
     * 휴지통 한 번의 답. trashed = 휴지통(안드로이드·앱)으로 간 개수, refused = 확인 창에서 그만둠, missing = 그 경로에 파일이 없던 개수(이미 옮겨졌거나 지워짐),
     * failed = 앱 휴지통에 넣지 못한 첫 까닭(blocked·write 등), ids = 앱 휴지통에 들어간 칸(화면 [되돌리기]·휴지통 목록).
     * 하나라도 갔으면 ok(못 간 것의 이유를 error로), 하나도 못 갔으면 그 이유.
     */
    fun trashDone(trashed: Int, refused: Boolean, missing: Int, failed: String = "", ids: kotlin.collections.List<String> = emptyList()): String {
        val why = when {
            refused -> "refused"
            failed.isNotEmpty() -> failed
            missing > 0 -> "not_found"
            else -> ""
        }
        val list = ids.ifEmpty { null }
        return if (trashed > 0) doneMessage(true, "trash", count = trashed, error = why, ids = list)
        else doneMessage(false, "trash", error = why.ifEmpty { "write" }, ids = list)
    }

    fun saveMessage(ok: Boolean, step: String, got: Long = 0, path: String? = null, error: String = ""): String {
        val sb = StringBuilder("pfiles:save:{\"ok\":").append(ok).append(",\"step\":").append(ShellRules.jsonString(step)).append(",\"got\":").append(got)
        if (path != null) sb.append(",\"path\":").append(ShellRules.jsonString(path))
        if (error.isNotEmpty()) sb.append(",\"error\":").append(ShellRules.jsonString(error))
        return sb.append('}').toString()
    }

    private fun sameKey(a: String, b: String): Boolean = MessageDigest.isEqual(a.toByteArray(), b.toByteArray())

    // FILES-폰목록전부: 목록 쪽 나눔 offset·sort·order도 받는다(값은 request()가 다시 본다 — 숫자·정해진 낱말만).
    private fun query(raw: String?): Map<String, String>? {
        if (raw.isNullOrEmpty()) return emptyMap()
        val out = LinkedHashMap<String, String>()
        for (part in raw.split('&')) {
            if (part.isEmpty()) continue
            val i = part.indexOf('=')
            val k = if (i < 0) part else part.substring(0, i)
            val v = if (i < 0) "" else part.substring(i + 1)
            val key = try { URLDecoder.decode(k, "UTF-8") } catch (_: Exception) { return null }
            val value = try { URLDecoder.decode(v, "UTF-8") } catch (_: Exception) { return null }
            if (key !in setOf("dir", "path", "limit", "s", "offset", "sort", "order") || out.containsKey(key)) return null
            out[key] = value
        }
        return out
    }
}
