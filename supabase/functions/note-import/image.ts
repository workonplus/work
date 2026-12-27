// note-import 사진 받기(노트에 사진 주소를 붙여 넣으면 사진으로 복사해 넣는다 — 사용자 결정 2026-12-03 B안).
// 하는 일: 주소가 가리키는 사진 파일 하나를 안전하게 받아 바이트(base64)로 돌려준다. 저장은 하지 않는다 —
//   화면이 받은 사진을 기존 노트 사진 저장 길(비공개 저장, 서버가 그 노트의 주인인지 확인)로 올린다. 그래서 위치 정보(EXIF) 처리도 그 길과 같다.
// 받는 사진: 파일 앞 바이트가 JPEG·PNG·GIF·WEBP인 것만(SVG·HTML·그 밖의 형식은 받지 않는다 — 응답의 Content-Type은 믿지 않고 바이트로 판정).
// 상한: 사진 IMAGE_MAX_BYTES. 주소 규칙·이름 풀이 확인·리다이렉트 재검사·시간은 글 가져오기와 같은 길(handler.ts)을 지난다.
export const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const ACCEPT_IMAGE = "image/jpeg,image/png,image/gif,image/webp;q=0.9,*/*;q=0.1";

export type ImageMime = "image/jpeg" | "image/png" | "image/gif" | "image/webp";

// 앞 12바이트로 사진 형식을 판정한다. 모르면 null(SVG 포함).
export function sniffImage(b: Uint8Array): ImageMime | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x);
  const text = (i: number, n: number) => String.fromCharCode(...b.slice(i, i + n));
  if (b.length < 12) return null;
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (text(0, 4) === "GIF8") return "image/gif";
  if (text(0, 4) === "RIFF" && text(8, 4) === "WEBP") return "image/webp";
  return null;
}

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
