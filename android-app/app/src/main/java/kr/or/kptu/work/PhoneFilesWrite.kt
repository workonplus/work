package kr.or.kptu.work

import android.content.Context
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import android.util.Log
import java.io.File
import java.io.FileOutputStream
import java.security.SecureRandom
import java.util.concurrent.Executors

/**
 * FILES-통합 3-③(S49-51, 사용자 결정 H-1·H-3): [파일] '이 폰' 쓰기(규칙은 PhoneFilesRules 쓰기 절). 화면이 사람이 누른 것만 confirm:true로 보낸다.
 * - 새 폴더·이름 바꾸기: 뿌리 안·막힌 곳 밖만. 같은 이름이 있으면 하지 않는다(exists).
 * - 폴더 [삭제](PHONE-폴더휴지통, 0.5.35): 폴더째 앱 휴지통(PhoneAppTrash, renameTo 한 번)·복구·영구 삭제(휴지통 칸만)·30일 뒤 비움.
 * - 휴지통: 파일만. 색인에 사진·동영상·음악으로 있으면 그 모음 주소로 MediaStore.createTrashRequest(시스템 확인 창, '미디어 관리 허용'이면 바로 — 안드로이드 휴지통),
 *   문서·PDF·한글과 색인에 없는 파일은 경로로 앱 휴지통(PF2 0.5.50, 0.5.49까지는 색인 줄 IS_TRASHED=1이라 색인에 없으면 못 넣었다). 영구 삭제는 없다.
 * - 클라우드 → 폰 받기: 받을 폴더의 숨긴 임시 파일에 쓰고, 크기가 맞으면 번호 붙인 이름(덮어쓰기 없음)으로 바꾼다. 실패·그만두기 = 임시 파일 지움.
 * - 로그에는 단계·예외 클래스 이름만(파일 이름·경로 없음). 서버로 보내지 않는다.
 */
object PhoneFilesWrite {
    private val random = SecureRandom()
    /** 쓰기는 한 줄로 차례대로(화면 실행 흐름을 막지 않게). */
    val worker = Executors.newSingleThreadExecutor()

    class Failed(val code: String) : Exception()

    @Suppress("DEPRECATION")
    private fun root(): File = Environment.getExternalStorageDirectory()

    private fun need() {
        if (!PhoneFiles.granted()) throw Failed("permission")
    }

    private fun folder(dir: String): File {
        val f = PhoneFilesRules.resolve(root(), dir, dir = true) ?: throw Failed("blocked")
        if (!f.isDirectory) throw Failed("not_found")
        return f
    }

    private fun names(dir: File): List<String> = dir.list()?.toList() ?: emptyList()

    private fun rel(f: File): String = PhoneFilesRules.relOf(root().canonicalFile, f.canonicalFile) ?: throw Failed("blocked")

    private fun scan(context: Context, vararg files: File) {
        try {
            MediaScannerConnection.scanFile(context.applicationContext, files.map { it.path }.toTypedArray(), null, null)
        } catch (_: Exception) {
        }
    }

    fun mkdir(context: Context, op: PhoneFilesRules.Write.Mkdir): String {
        need()
        val parent = folder(op.dir)
        if (names(parent).any { it.equals(op.name, ignoreCase = true) }) throw Failed("exists")
        val f = File(parent, op.name)
        if (!f.mkdir()) throw Failed("write")
        return rel(f)
    }

    fun rename(context: Context, op: PhoneFilesRules.Write.Rename): String {
        need()
        val f = PhoneFilesRules.resolve(root(), op.path) ?: throw Failed("blocked")
        if (!f.exists()) throw Failed("not_found")
        val parent = f.parentFile ?: throw Failed("blocked")
        if (op.name == f.name) return rel(f)
        // 대소문자만 바꾸는 것은 받는다(같은 파일). 다른 파일이 그 이름이면 하지 않는다.
        if (names(parent).any { it.equals(op.name, ignoreCase = true) && !it.equals(f.name, ignoreCase = true) }) throw Failed("exists")
        val to = File(parent, op.name)
        if (!f.renameTo(to)) throw Failed("write")
        scan(context, f, to)
        return rel(to)
    }

    /**
     * 폰 안 옮기기(FILES-옮기기한도없앰, 0.5.33): 같은 저장 공간 안이라 이름 바꾸기(renameTo) 한 번 — 폴더도 폴더째, 안의 개수와 관계없다.
     * 받을 폴더에 같은 이름이 있으면 numbered일 때만 '이름 (2)', 아니면 exists. 자기 안으로는 into_self. 옮긴 뒤 색인을 다시 맞춘다(갤러리가 새 자리로 보게).
     */
    fun move(context: Context, op: PhoneFilesRules.Write.Move): String {
        need()
        val f = PhoneFilesRules.resolve(root(), op.path) ?: throw Failed("blocked")
        if (!f.exists()) throw Failed("not_found")
        val to = folder(op.dir)
        val from = f.canonicalFile
        val into = to.canonicalFile
        if (into.path == from.path || into.path.startsWith(from.path + File.separator)) throw Failed("into_self")
        if (from.parentFile?.path == into.path) return rel(from)
        val taken = names(into)
        val name = when {
            taken.none { it.equals(from.name, ignoreCase = true) } -> from.name
            op.numbered -> PhoneFilesRules.numbered(from.name, taken)
            else -> throw Failed("exists")
        }
        val dest = File(into, name)
        if (dest.exists() || !from.renameTo(dest)) throw Failed("write")
        rescan(context, from, dest)
        return rel(dest)
    }

    /** 옮긴 파일(폴더면 안의 파일들)의 옛 경로·새 경로를 색인에 다시 알린다. 옛 경로는 없으니 색인에서 빠지고, 새 경로가 들어간다. */
    private fun rescan(context: Context, from: File, dest: File) {
        val paths = ArrayList<String>()
        if (dest.isDirectory) {
            dest.walkTopDown().onEnter { !java.nio.file.Files.isSymbolicLink(it.toPath()) }.filter { it.isFile }.forEach {
                val sub = it.path.removePrefix(dest.path)
                paths.add(it.path); paths.add(from.path + sub)
            }
        } else { paths.add(dest.path); paths.add(from.path) }
        for (part in paths.chunked(500)) {
            try {
                MediaScannerConnection.scanFile(context.applicationContext, part.toTypedArray(), null, null)
            } catch (_: Exception) {
            }
        }
    }

    /** 빈 폴더 지우기(0.5.33): 고른 폴더마다 PhoneFilesRules.removeEmpty. 파일은 지우지 않는다. 답 = (사라진 폴더 수, 남은 까닭). */
    fun rmdir(op: PhoneFilesRules.Write.Rmdir): Pair<Int, String> {
        need()
        var gone = 0
        var why = ""
        for (p in op.paths) {
            val f = PhoneFilesRules.resolve(root(), p)
            if (f == null || !f.isDirectory) { if (why.isEmpty()) why = "not_found"; continue }
            val r = PhoneFilesRules.removeEmpty(f)
            if (r.gone) gone++ else if (why.isEmpty()) why = r.why
        }
        return gone to why
    }

    // ── 앱 휴지통(PHONE-폴더휴지통, 0.5.35): 폴더째 옮기기·복구·영구 삭제. 규칙은 PhoneAppTrash(JVM 시험). ──

    private fun tag(): String = ByteArray(4).also(random::nextBytes).joinToString("") { "%02x".format(it) }

    /** 고른 폴더마다 폴더째 앱 휴지통으로(renameTo 한 번). 답 = 옮긴 칸 id들, 못 한 까닭(첫 하나). */
    fun appTrash(context: Context, op: PhoneFilesRules.Write.AppTrash): Pair<List<String>, String> {
        need()
        val ids = ArrayList<String>()
        var why = ""
        for (p in op.paths) {
            try {
                val f = PhoneFilesRules.resolve(root(), p) ?: throw PhoneAppTrash.Failed("blocked")
                if (!f.isDirectory) throw PhoneAppTrash.Failed(if (f.exists()) "not_dir" else "not_found")
                ids.add(putApp(context, f))
            } catch (e: PhoneAppTrash.Failed) {
                if (why.isEmpty()) why = e.code
            }
        }
        return ids to why
    }

    /** 앱 휴지통 칸을 원래 자리로. 답 = 복구한 경로들, 못 한 까닭(첫 하나). */
    fun restore(context: Context, op: PhoneFilesRules.Write.Restore): Pair<List<String>, String> {
        need()
        val done = ArrayList<String>()
        var why = ""
        for (id in op.ids) {
            try {
                val e = PhoneAppTrash.entryOf(root(), id) ?: throw PhoneAppTrash.Failed("not_found")
                val before = PhoneAppTrash.read(root(), id) ?: throw PhoneAppTrash.Failed("not_found")
                val from = File(e, before.name)
                val rel = PhoneAppTrash.restore(root(), id)
                done.add(rel)
                rescan(context, from, File(root().canonicalFile, rel))
            } catch (e: PhoneAppTrash.Failed) {
                if (why.isEmpty()) why = e.code
            }
        }
        return done to why
    }

    /** 영구 삭제(휴지통 칸만, 사람이 확인한 것만). all = 모두 비우기. 답 = 지운 칸 수, 못 한 까닭. */
    fun purge(context: Context, op: PhoneFilesRules.Write.Purge): Pair<Int, String> {
        need()
        val ids = if (op.all) PhoneAppTrash.list(root()).map { it.id } else op.ids
        var n = 0
        var why = ""
        val gone = ArrayList<String>()
        for (id in ids) {
            try {
                gone.addAll(PhoneAppTrash.purge(root(), id))
                n++
            } catch (e: PhoneAppTrash.Failed) {
                if (why.isEmpty()) why = e.code
            }
        }
        scanPaths(context, gone)
        return n to why
    }

    /** 휴지통 목록. 먼저 30일 지난 칸을 비운다(사용자 결정 '30일 뒤 자동 비움'). 권한이 없으면 빈 목록. */
    fun trashList(context: Context): String {
        val now = System.currentTimeMillis()
        if (!PhoneFiles.granted()) return PhoneAppTrash.listMessage(emptyList(), now)
        scanPaths(context, PhoneAppTrash.sweep(root(), now))
        return PhoneAppTrash.listMessage(PhoneAppTrash.list(root()), now)
    }

    /** 앱이 켜질 때·파일 화면을 열 때: 30일 지난 칸만 비운다(답 없음). */
    fun sweep(context: Context) {
        if (!PhoneFiles.granted()) return
        try {
            scanPaths(context, PhoneAppTrash.sweep(root(), System.currentTimeMillis()))
        } catch (e: Exception) {
            log("apptrash-sweep", e)
        }
    }

    private fun scanPaths(context: Context, paths: List<String>) {
        for (part in paths.chunked(500)) {
            try {
                MediaScannerConnection.scanFile(context.applicationContext, part.toTypedArray(), null, null)
            } catch (_: Exception) {
            }
        }
    }

    /**
     * 휴지통 계획(S53-7 0.5.4 → PF2 0.5.50, 길은 PhoneFilesRules.trashWayOf 한 곳):
     * 색인에 사진·동영상·음악으로 있는 파일 → 그 모음 주소(확인 창 createTrashRequest가 받는 주소). 나머지(문서·PDF·한글, 색인에 없는 파일) → 경로 그대로 앱 휴지통.
     * 사진·동영상·음악 이름인데 색인에 아직 없으면(방금 받은 파일 등) 한 번 색인을 시키고(최대 5초) 다시 찾는다 — 그래도 없으면 앱 휴지통.
     * 찾는 조건(맨 위 파일·한글 이름 두 꼴·전체 경로)은 find → PhoneFilesRules.indexKey 한 곳(PF1, 0.5.43). missing = 그 경로에 파일이 없음.
     */
    class TrashPlan(val media: List<Uri>, val app: List<File>, val missing: Int)

    fun trashPlan(context: Context, op: PhoneFilesRules.Write.Trash): TrashPlan {
        need()
        val media = ArrayList<Uri>()
        val app = ArrayList<File>()
        var missing = 0
        for (p in op.paths) {
            val f = PhoneFilesRules.resolve(root(), p)
            if (f == null || !f.isFile) { missing++; continue }
            val r = rel(f)
            var row = find(context, r, f)
            if (row == null && PhoneFilesRules.mediaByName(f.name)) { scanNow(context, f); row = find(context, r, f) }
            val base = when (PhoneFilesRules.trashWayOf(row)) {
                PhoneFilesRules.TrashWay.IMAGE -> MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                PhoneFilesRules.TrashWay.VIDEO -> MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                PhoneFilesRules.TrashWay.AUDIO -> MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                PhoneFilesRules.TrashWay.APP -> null
            }
            if (base == null || row == null) app.add(f) else media.add(android.content.ContentUris.withAppendedId(base, row.first))
        }
        return TrashPlan(media, app, missing)
    }

    /** 문서·PDF·한글·색인에 없는 파일: 경로로 앱 휴지통에(파일째, 이름 바꾸기 한 번). 답 = 넣은 칸 id들, 못 한 첫 까닭. 쓰기 줄(worker) 안에서만 부른다. */
    fun trashApp(context: Context, files: List<File>): Pair<List<String>, String> {
        if (files.isEmpty()) return emptyList<String>() to ""
        need()
        val ids = ArrayList<String>()
        var why = ""
        for (f in files) {
            try {
                ids.add(putApp(context, f))
            } catch (e: PhoneAppTrash.Failed) {
                if (why.isEmpty()) why = e.code
            } catch (e: Exception) {
                log("trash-app", e)
                if (why.isEmpty()) why = "write"
            }
        }
        return ids to why
    }

    /** 폴더·파일 하나를 앱 휴지통으로 옮기고 색인을 다시 맞춘다(옛 경로는 빠지고, 휴지통은 .nomedia라 갤러리에 안 보임). 답 = 칸 id. */
    private fun putApp(context: Context, f: File): String {
        val item = PhoneAppTrash.put(root(), f, System.currentTimeMillis(), tag())
        rescan(context, f, File(File(PhoneAppTrash.home(root()), item.id), item.name))
        return item.id
    }

    private fun files(): Uri = MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)

    /**
     * 색인 줄(_ID, MEDIA_TYPE). 없으면 null. 찾는 조건은 PhoneFilesRules.indexKey 한 곳이 정한다(PF1: 맨 위 파일 relative_path "/"·한글 이름 두 꼴·전체 경로).
     * 같은 조건에 줄이 여럿이면 전체 경로가 이 파일 자리와 맞는 줄만 고른다(indexRowOk — 다른 폴더의 같은 이름 파일을 휴지통에 넣지 않게).
     */
    @Suppress("DEPRECATION")
    private fun find(context: Context, rel: String, f: File): Pair<Long, Int?>? {
        val key = PhoneFilesRules.indexKey(rel, f.path) ?: return null
        return try {
            context.contentResolver.query(
                files(), arrayOf(MediaStore.MediaColumns._ID, MediaStore.Files.FileColumns.MEDIA_TYPE, MediaStore.MediaColumns.DATA),
                key.selection(), key.args(), null,
            )?.use { c ->
                var hit: Pair<Long, Int?>? = null
                while (hit == null && c.moveToNext()) {
                    if (PhoneFilesRules.indexRowOk(if (c.isNull(2)) null else c.getString(2), rel, root().canonicalPath)) hit = c.getLong(0) to (if (c.isNull(1)) null else c.getInt(1))
                }
                hit
            }
        } catch (e: Exception) {
            log("trash-find", e)
            null
        }
    }

    /** 이 파일 하나를 색인에 넣고 끝날 때까지(최대 5초) 기다린다. 쓰기 줄(worker) 안에서만 부른다. */
    private fun scanNow(context: Context, f: File) {
        val done = java.util.concurrent.CountDownLatch(1)
        try {
            MediaScannerConnection.scanFile(context.applicationContext, arrayOf(f.path), null) { _, _ -> done.countDown() }
            done.await(5, java.util.concurrent.TimeUnit.SECONDS)
        } catch (e: Exception) {
            log("trash-scan", e)
        }
    }

    // ── 받기 ──

    class Save(val dir: File, val name: String, val temp: File, val out: FileOutputStream, val rules: PhoneFilesRules.Saving)

    @Volatile var current: Save? = null
        private set

    fun begin(op: PhoneFilesRules.Write.Begin) {
        need()
        drop()
        val dir = folder(op.dir)
        // 남은 공간을 모르면(0) 막지 않고, 알면 받을 크기 + 16MB가 있어야 시작한다.
        val free = dir.usableSpace
        if (free > 0 && free < op.size + 16L * 1024 * 1024) throw Failed("space")
        val bytes = ByteArray(9).also(random::nextBytes)
        val tag = bytes.joinToString("") { "%02x".format(it) }
        val temp = File(dir, PhoneFilesRules.TEMP_PREFIX + tag)
        val out = FileOutputStream(temp)
        current = Save(dir, op.name, temp, out, PhoneFilesRules.Saving(op.size))
    }

    fun part(bytes: ByteArray): Long {
        val s = current ?: throw Failed("state")
        if (!s.rules.add(bytes.size)) { drop(); throw Failed("size") }
        try {
            s.out.write(bytes)
        } catch (e: Exception) {
            drop()
            throw Failed(if (s.dir.usableSpace < bytes.size) "space" else "write")
        }
        return s.rules.got
    }

    /** 다 받았으면 번호 붙인 이름으로 바꾸고 상대 경로를 돌려준다. */
    fun end(context: Context): String {
        val s = current ?: throw Failed("state")
        current = null
        try { s.out.close() } catch (_: Exception) {}
        if (!s.rules.complete) { s.temp.delete(); throw Failed("size") }
        val name = PhoneFilesRules.numbered(s.name, names(s.dir))
        val to = File(s.dir, name)
        if (!s.temp.renameTo(to)) { s.temp.delete(); throw Failed("write") }
        scan(context, to)
        return rel(to)
    }

    fun drop() {
        val s = current ?: return
        current = null
        try { s.out.close() } catch (_: Exception) {}
        try { s.temp.delete() } catch (_: Exception) {}
    }

    fun log(stage: String, e: Exception) {
        try {
            Log.w(TAG, "fail stage=$stage cls=${PhoneMediaRules.detailOf(e)}")
        } catch (_: Exception) {
        }
    }

    private const val TAG = "KPTUPhoneFilesWrite"
}

/** APP-뒤에서받기 ①(요청 4226): 뒤에서 받기(BackUploadWorker)의 폰 저장 공간 쪽 작은 도움 — 올리기 임시 파일(BackUpload.kt, 앱 전용 폴더)과 나눠 여기 둔다(폰 저장 공간 뿌리·갤러리 색인·남은 임시 파일 지우기). 로그에 경로·이름을 싣지 않는다. */
object BackDownFiles {
    @Suppress("DEPRECATION")
    fun root(): File? = WidgetGuard.get { android.os.Environment.getExternalStorageDirectory() }

    fun scan(context: Context, f: File) {
        WidgetGuard.run { android.media.MediaScannerConnection.scanFile(context.applicationContext, arrayOf(f.path), null, null) }
    }

    /** 3일 지나 지운 묶음이 받다 만 임시 파일(받을 폴더 안 숨긴 파일)을 지운다. name = 임시 파일 이름. */
    fun dropTemps(items: List<BackDownRules.Item>) {
        val base = root() ?: return
        if (!PhoneFiles.granted()) return
        for (x in items) {
            val dir = PhoneFilesRules.resolve(base, x.dir, dir = true) ?: continue
            WidgetGuard.run { File(dir, x.name).takeIf { f -> f.isFile && f.name.startsWith(PhoneFilesRules.TEMP_PREFIX) }?.delete() }
        }
    }
}
