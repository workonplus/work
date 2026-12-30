package kr.or.kptu.work

import java.io.File
import java.nio.file.Files

/**
 * PF2(요청 #4196, 0.5.50): 색인에 사진·동영상·음악으로 없는 파일도 같은 휴지통에 한 칸씩(파일째) 들어간다.
 * PHONE-폴더휴지통(사용자 결정 2026-11-30 "폴더째로 휴지통에 넣고 폴더째로 복구" → 추천안 "ㄱ"): [파일] › 이 폰 폴더 [삭제] = 폴더째 앱 휴지통.
 * 안드로이드 휴지통은 파일만 그 폴더 안에 숨겨(.trashed-…) 폴더가 30일 남는다. 그래서 폴더는 앱 전용 휴지통 폴더로 '이름 바꾸기 한 번'(renameTo)으로 옮긴다.
 *
 * - 자리: 내부 저장소 뿌리의 숨은 폴더 하나 [DIR_NAME](이름은 서버 _shared/brand-folders.mjs photo_trash.now와 같은 규칙 '.복둥닷컴 휴지통').
 *   요청 #5424: 0.5.72까지 만든 '.WORK ON+ 휴지통'([OLD_DIR_NAMES])이 있으면 그 폴더가 같은 휴지통이다([home]). 휴지통에 넣을 때([ensure]) 폴더 이름만
 *   새 이름으로 한 번 바꿔 보고(renameTo 한 번 — 칸·안 파일은 그대로), 안 되면 옛 이름 폴더를 그대로 쓴다. 휴지통을 하나 더 만들지 않는다.
 *   점으로 시작해 다리 목록·경로에서 막히고(PhoneFilesRules.segments), '.nomedia'로 갤러리·미디어 색인에서 빠진다.
 * - 칸 하나 = <id>/ (id = 지운 시각 ms 13자리 + '-' + 무작위 16진 8자리). 그 안에 옮긴 폴더(원래 이름 그대로)와 기록 '.where'(원래 자리·이름·지운 시각·개수).
 *   기록은 휴지통 칸 안에 함께 있어 실제 휴지통과 어긋나지 않는다: 목록은 늘 실제 칸을 읽고, 기록이 없거나 깨졌으면 칸에서 다시 센다(원래 자리 모름 = 맨 위).
 * - 옮기기·복구는 renameTo 한 번(같은 저장 공간, 안 파일 수와 무관 — 0.5.33 move와 같은 방식). 복구 자리에 같은 이름이 있으면 '이름 (2)'.
 * - 영구 삭제는 휴지통 칸(id)만: 경로를 받지 않고 id만 받으며, 실제 위치가 휴지통 바로 아래가 아니면 거절. 바로 가기(심볼릭 링크)는 따라가지 않고 링크만 지운다.
 * - 30일 지난 칸은 화면이 열릴 때(pfiles:hello·pfiles:trash) 비운다(사용자 결정 '30일 뒤 자동 비움').
 * - 안드로이드 API 없이 java.io만 써 JVM 시험으로 고정한다(PhoneAppTrashTest). 색인 다시 맞추기는 PhoneFilesWrite가 한다.
 */
object PhoneAppTrash {
    const val DIR_NAME = ".복둥닷컴 휴지통"
    /** 예전 판이 만든 휴지통 폴더 이름. 이미 있으면 같은 휴지통으로 쓴다. */
    val OLD_DIR_NAMES: List<String> = listOf(".WORK ON+ 휴지통")
    const val INFO = ".where"
    const val NOMEDIA = ".nomedia"
    const val KEEP_DAYS = 30
    const val DAY_MS = 24L * 60 * 60 * 1000
    /** 한 번에 받는 칸 수(다리 글 한도와 같음). */
    const val MAX = 50

    private val ID = Regex("^[0-9]{13}-[0-9a-f]{8}$")

    fun isId(value: String?): Boolean = value != null && ID.matches(value)

    class Failed(val code: String) : Exception()

    /** 휴지통 한 칸. from = 원래 부모 폴더(뿌리 기준 상대 경로, 빈 글 = 맨 위), count = 안 파일 수. */
    data class Item(val id: String, val name: String, val from: String, val at: Long, val count: Int)

    /** 휴지통 폴더: 옛 이름 폴더가 이미 있으면 그것(안의 칸이 이어진다), 없으면 지금 이름. */
    fun home(root: File): File {
        val base = root.canonicalFile
        return OLD_DIR_NAMES.map { File(base, it) }.firstOrNull { it.isDirectory } ?: File(base, DIR_NAME)
    }

    /** 휴지통 폴더와 '.nomedia'를 만든다(이미 있으면 그대로). */
    fun ensure(root: File): File {
        var h = home(root)
        if (Files.isSymbolicLink(h.toPath())) throw Failed("blocked")
        // 옛 이름 폴더면 이름만 지금 이름으로(같은 자리 renameTo 한 번). 지금 이름이 이미 있거나 실패하면 옛 폴더를 그대로 쓴다.
        if (h.name != DIR_NAME) {
            val now = File(h.parentFile, DIR_NAME)
            val renamed = try { !now.exists() && !Files.isSymbolicLink(now.toPath()) && h.renameTo(now) } catch (_: Exception) { false }
            if (renamed) h = now
        }
        if (!h.isDirectory && !h.mkdirs()) throw Failed("write")
        val n = File(h, NOMEDIA)
        if (!n.exists()) try { n.createNewFile() } catch (_: Exception) { throw Failed("write") }
        return h
    }

    /** 새 칸 이름. now = 지운 시각, tag = 무작위 16진 8자리. */
    fun newId(now: Long, tag: String): String = now.toString().padStart(13, '0') + "-" + tag

    /** 폴더 안 파일 수(바로 가기는 따라가지 않음). */
    fun countFiles(dir: File): Int {
        var n = 0
        val kids = dir.listFiles() ?: return 0
        for (k in kids) {
            if (Files.isSymbolicLink(k.toPath())) { n++; continue }
            if (k.isDirectory) n += countFiles(k) else n++
        }
        return n
    }

    /**
     * 폴더나 파일 하나를 휴지통으로(renameTo 한 번). target = 뿌리 안 실제 폴더·파일(PhoneFilesRules.resolve로 찾은 것).
     * 파일(PF2, 0.5.50): 폰 색인에 사진·동영상·음악으로 없는 파일(문서·PDF·한글, 색인에 없는 파일)이 여기로 온다 — 색인에 기대지 않는다.
     * mover는 시험에서 세려고 받는다(기본 File.renameTo).
     */
    fun put(root: File, target: File, now: Long, tag: String, mover: (File, File) -> Boolean = { a, b -> a.renameTo(b) }): Item {
        val base = root.canonicalFile
        if (Files.isSymbolicLink(target.toPath())) throw Failed("blocked")
        val f = target.canonicalFile
        if (!f.isDirectory && !f.isFile) throw Failed("not_found")
        val rel = PhoneFilesRules.relOf(base, f) ?: throw Failed("blocked")
        if (rel.isEmpty() || rel.split('/').any { it.startsWith(".") }) throw Failed("blocked")
        if (f.isDirectory && PhoneFilesRules.keepDir(rel)) throw Failed("keep")
        val h = ensure(base)
        val id = newId(now, tag)
        val entry = File(h, id)
        if (entry.exists() || !entry.mkdir()) throw Failed("write")
        val item = Item(id, f.name, rel.substringBeforeLast('/', ""), now, if (f.isDirectory) countFiles(f) else 1)
        try {
            File(entry, INFO).writeText(infoJson(item))
        } catch (_: Exception) {
            entry.delete()
            throw Failed("write")
        }
        if (!mover(f, File(entry, f.name))) {
            File(entry, INFO).delete()
            entry.delete()
            throw Failed("write")
        }
        return item
    }

    fun infoJson(i: Item): String =
        "{\"name\":" + ShellRules.jsonString(i.name) + ",\"from\":" + ShellRules.jsonString(i.from) + ",\"at\":" + i.at + ",\"count\":" + i.count + "}"

    /** 칸 하나 → 실제 폴더. id 모양이 아니거나, 휴지통 바로 아래가 아니거나(바로 가기 포함) 없으면 null. */
    fun entryOf(root: File, id: String): File? {
        if (!isId(id)) return null
        val h = home(root)
        if (!h.isDirectory || Files.isSymbolicLink(h.toPath())) return null
        val e = File(h, id)
        if (Files.isSymbolicLink(e.toPath()) || !e.isDirectory) return null
        val real = try { e.canonicalFile } catch (_: Exception) { return null }
        if (real.parentFile?.path != h.canonicalFile.path) return null
        return real
    }

    /** 칸 안의 옮긴 항목(점으로 시작하지 않는 첫 칸). */
    private fun payload(entry: File): File? = entry.listFiles()?.filter { !it.name.startsWith(".") }?.minByOrNull { it.name }

    /** 칸 → 기록. 기록이 없거나 깨졌으면 실제 칸에서 다시 만든다(이름·개수는 실제, 지운 시각은 id, 원래 자리는 맨 위). */
    fun read(root: File, id: String): Item? {
        val e = entryOf(root, id) ?: return null
        val p = payload(e) ?: return null
        val atFromId = id.substring(0, 13).toLongOrNull() ?: 0L
        val o = try { MiniJson.obj(MiniJson.parse(File(e, INFO).readText())) } catch (_: Exception) { null }
        val from = MiniJson.str(o?.get("from"))?.takeIf { PhoneFilesRules.dirOk(it) } ?: ""
        val at = MiniJson.num(o?.get("at"))?.toLong()?.takeIf { it > 0 } ?: atFromId
        val count = MiniJson.num(o?.get("count"))?.toInt()?.takeIf { it >= 0 && MiniJson.str(o?.get("name")) == p.name }
            ?: (if (p.isDirectory) countFiles(p) else 1)
        return Item(id, p.name, from, at, count)
    }

    /** 휴지통 전체(새것부터). 옮긴 항목이 없는 빈 칸은 치운다. */
    fun list(root: File): List<Item> {
        val h = home(root)
        if (!h.isDirectory || Files.isSymbolicLink(h.toPath())) return emptyList()
        val out = ArrayList<Item>()
        for (name in h.list() ?: emptyArray()) {
            if (!isId(name)) continue
            val item = read(root, name)
            if (item == null) {
                entryOf(root, name)?.let { e -> if (payload(e) == null) deleteTree(e) }
                continue
            }
            out.add(item)
        }
        return out.sortedWith(compareByDescending<Item> { it.at }.thenBy { it.id })
    }

    /**
     * 원래 자리로 복구(renameTo 한 번). 원래 부모 폴더가 없어졌으면 그 자리를 다시 만들고, 만들 수 없는 자리면 맨 위로.
     * 같은 이름이 있으면 '이름 (2)'. 답 = 복구한 상대 경로.
     */
    fun restore(root: File, id: String, mover: (File, File) -> Boolean = { a, b -> a.renameTo(b) }): String {
        val base = root.canonicalFile
        val e = entryOf(base, id) ?: throw Failed("not_found")
        val item = read(base, id) ?: throw Failed("not_found")
        val p = payload(e) ?: throw Failed("not_found")
        var dir = if (item.from.isEmpty()) base else PhoneFilesRules.resolve(base, item.from, dir = true)
        if (dir == null) dir = base
        if (!dir.isDirectory) {
            if (dir.exists() || !dir.mkdirs()) dir = base
        }
        val name = PhoneFilesRules.numbered(p.name, dir.list()?.toList() ?: emptyList())
        val dest = File(dir, name)
        if (dest.exists() || !mover(p, dest)) throw Failed("write")
        File(e, INFO).delete()
        deleteTree(e)
        return PhoneFilesRules.relOf(base, dest.canonicalFile) ?: ""
    }

    /** 영구 삭제: 휴지통 칸 하나만. 답 = 지운 파일 경로들(색인에서 빼려고). */
    fun purge(root: File, id: String): List<String> {
        val e = entryOf(root, id) ?: throw Failed("not_found")
        val paths = ArrayList<String>()
        collect(e, paths)
        if (!deleteTree(e)) throw Failed("write")
        return paths
    }

    /** 지운 지 30일이 지난 칸. */
    fun expired(items: List<Item>, now: Long): List<Item> = items.filter { now - it.at >= KEEP_DAYS * DAY_MS }

    /** 남은 날(올림, 0~30). */
    fun daysLeft(at: Long, now: Long): Int {
        val left = at + KEEP_DAYS * DAY_MS - now
        if (left <= 0) return 0
        return minOf(KEEP_DAYS.toLong(), (left + DAY_MS - 1) / DAY_MS).toInt()
    }

    /** 30일 지난 칸 비우기. 답 = 지운 파일 경로들. */
    fun sweep(root: File, now: Long): List<String> {
        val out = ArrayList<String>()
        for (i in expired(list(root), now)) {
            try { out.addAll(purge(root, i.id)) } catch (_: Failed) {}
        }
        return out
    }

    private fun collect(f: File, out: MutableList<String>) {
        if (Files.isSymbolicLink(f.toPath())) return
        if (f.isDirectory) f.listFiles()?.forEach { collect(it, out) } else if (!f.name.startsWith(".")) out.add(f.path)
    }

    /** 바로 가기는 따라가지 않고 링크만 지운다. 다 지웠으면 true. */
    fun deleteTree(f: File): Boolean {
        val path = f.toPath()
        if (Files.isSymbolicLink(path)) return try { Files.delete(path); true } catch (_: Exception) { false }
        var ok = true
        if (f.isDirectory) f.listFiles()?.forEach { if (!deleteTree(it)) ok = false }
        if (!f.delete() && f.exists()) ok = false
        return ok
    }

    fun listMessage(items: List<Item>, now: Long): String = buildString {
        append("pfiles:trash:{\"days\":").append(KEEP_DAYS).append(",\"items\":[")
        items.forEachIndexed { i, it ->
            if (i > 0) append(',')
            append("{\"id\":").append(ShellRules.jsonString(it.id))
            append(",\"n\":").append(ShellRules.jsonString(it.name))
            append(",\"from\":").append(ShellRules.jsonString(it.from))
            append(",\"at\":").append(it.at)
            append(",\"c\":").append(it.count)
            append(",\"left\":").append(daysLeft(it.at, now))
            append('}')
        }
        append("]}")
    }
}
