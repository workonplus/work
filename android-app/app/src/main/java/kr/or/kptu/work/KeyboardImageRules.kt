package kr.or.kptu.work

import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.util.Base64

/**
 * 요청 3639 ①(폰 앱 노트에 키보드 클립보드 사진 붙이기): 삼성·구글 키보드의 클립보드 사진·그림 넣기(이미지 키보드, commitContent)는 앱이
 * '그림을 받는 입력칸'이라고 밝혀야(EditorInfo contentMimeTypes) 키보드가 보내 준다. 앱 웹 화면(WebView)은 이것을 밝히지 않아 폰 앱에서만
 * 키보드 클립보드 사진이 붙지 않았다(웹 브라우저는 붙여넣기로 이미 받음). 받은 그림은 웹 화면의 지금 글 칸에 '붙여넣기'(paste, 파일 하나)로 넘긴다 —
 * 웹 편집기가 이미 받는 길(붙여넣은 사진 = 글 안 사진)과 같다. 안드로이드 없이 시험하는 부분만 여기 둔다.
 * 그림은 폰 밖으로 따로 나가지 않는다: 웹 화면(앱 안 Origin, ShellRules.isInternalApp)에만 넘기고, 올리기는 웹 편집기의 원래 올리기 길이 한다.
 */
object KeyboardImageRules {
    /** 키보드에 밝히는 받는 그림 종류(웹 편집기가 붙여넣기로 받는 사진 종류와 같음). */
    val MIME_TYPES: Array<String> = arrayOf("image/png", "image/jpeg", "image/gif", "image/webp")

    /** 한 번에 받는 그림 크기 상한(웹 화면으로 넘기는 글자 크기를 묶는다). 넘으면 받지 않는다. */
    const val MAX_BYTES = 20 * 1024 * 1024

    /** 키보드가 알려 준 종류 가운데 받는 것 하나(처음 맞는 것). 없으면 null. */
    fun pick(mimes: List<String>?): String? {
        if (mimes.isNullOrEmpty()) return null
        for (m in mimes) {
            val t = m.trim().lowercase()
            if (t in MIME_TYPES) return t
            if (t == "image/jpg") return "image/jpeg"
        }
        return null
    }

    /** 붙이는 파일 이름(웹 편집기가 이름 글자를 글로 넣지 않는다 — 사진 종류만 맞으면 된다). */
    fun fileName(mime: String, nowMillis: Long): String {
        val ext = when (mime) { "image/jpeg" -> "jpg"; "image/gif" -> "gif"; "image/webp" -> "webp"; else -> "png" }
        return "keyboard-$nowMillis.$ext"
    }

    /**
     * 웹 화면에서 돌릴 글: 지금 초점이 있는 글 칸(contenteditable — 노트·일기 편집기)에 그 그림 파일 하나를 붙여넣기로 보낸다.
     * 글 칸이 아니면(제목 칸·초점 없음) 아무 일도 하지 않고 "none". 돌려주는 값: "ok" | "none" | "error". 값은 모두 따옴표 안 글자로만 넣는다.
     */
    fun script(bytes: ByteArray, mime: String, name: String): String {
        val b64 = Base64.getEncoder().encodeToString(bytes)
        return "(function(){try{" +
            "var t=document.activeElement,ed=t&&t.closest?t.closest('[contenteditable=\"true\"]'):null;if(!ed)return 'none';" +
            "var s=atob('" + b64 + "'),u=new Uint8Array(s.length);for(var i=0;i<s.length;i++)u[i]=s.charCodeAt(i);" +
            "var f=new File([u],'" + safe(name) + "',{type:'" + safe(mime) + "'});var d=new DataTransfer();d.items.add(f);" +
            "ed.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}));return 'ok';" +
            "}catch(e){return 'error';}})()"
    }

    /** 그림 바이트를 상한까지 읽는다. 상한을 넘으면 null(받지 않음). */
    fun readCapped(input: InputStream, max: Int = MAX_BYTES): ByteArray? {
        val out = ByteArrayOutputStream()
        val buf = ByteArray(64 * 1024)
        var total = 0
        while (true) {
            val n = input.read(buf)
            if (n < 0) break
            total += n
            if (total > max) return null
            out.write(buf, 0, n)
        }
        return out.toByteArray()
    }

    /** 따옴표 안에 넣는 글자: 영문·숫자·.-/ 만 남긴다(이름·종류는 위에서 만든 값이라 이것으로 충분). */
    private fun safe(text: String): String = text.filter { it.isLetterOrDigit() && it.code < 128 || it == '.' || it == '-' || it == '/' }
}
