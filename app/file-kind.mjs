// 앱 점검 06(이슈 #4488): 파일 종류 판정(순수 함수). files-model.mjs에서 옮겼다 —
// 홈 사슬(photo-fold-model.mjs)이 종류 판정 둘(kindOf·KIND) 때문에 [파일] 계산 묶음 전체를 첫 화면 전에 받지 않게.
// [파일]·사진 접기·자료 줄이 모두 이 판정 하나를 쓴다(files-model.mjs가 같은 이름으로 다시 내보낸다).
export const ext = name => { const m = /\.([A-Za-z0-9]{1,8})$/.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; };
const KIND_BY_EXT = {
  jpg: 'image', jpeg: 'image', png: 'image', gif: 'image', webp: 'image', heic: 'image', heif: 'image', bmp: 'image',
  mp4: 'video', mov: 'video', m4v: 'video', webm: 'video', avi: 'video', mkv: 'video',
  mp3: 'audio', m4a: 'audio', wav: 'audio', aac: 'audio', ogg: 'audio', flac: 'audio', amr: 'audio',
  pdf: 'pdf', hwp: 'hwp', hwpx: 'hwp',
  doc: 'word', docx: 'word', dot: 'word', dotx: 'word', dotm: 'word', odt: 'word', rtf: 'word',
  xls: 'excel', xlsx: 'excel', xlsm: 'excel', ods: 'excel', csv: 'excel',
  ppt: 'slide', pptx: 'slide', pps: 'slide', ppsx: 'slide', odp: 'slide',
  txt: 'text', md: 'text', log: 'text', json: 'text', xml: 'text',
  html: 'web', htm: 'web',
  zip: 'zip', '7z': 'zip', rar: 'zip', gz: 'zip', alz: 'zip', egg: 'zip',
};
export const KIND = Object.freeze({
  // S51-25: 그림 문자(📁📄)·기기마다 그림이 되는 기호(▶♪)는 글자 대신 공용 SVG(tree-icons.js, svg = 그림 이름). 나머지는 짧은 글자.
  folder: {label: '폴더', icon: '', svg: 'folder'}, image: {label: '사진', icon: '▣'}, video: {label: '동영상', icon: '', svg: 'play'},
  audio: {label: '소리', icon: '', svg: 'note'}, pdf: {label: 'PDF', icon: 'P'}, hwp: {label: '한글', icon: '한'},
  word: {label: '워드', icon: 'W'}, excel: {label: '표', icon: '표'}, slide: {label: '발표', icon: '슬'},
  text: {label: '글', icon: '글'}, web: {label: '웹', icon: '<>'}, zip: {label: '압축', icon: '압'},
  gdoc: {label: '구글 문서', icon: 'G'}, file: {label: '파일', icon: '', svg: 'doc'},
});
// 종류: 폴더 → 구글 문서류(mime) → 확장자 → mime 앞부분 → 파일.
export function kindOf(row) {
  if (!row) return 'file';
  if (row.is_folder) return 'folder';
  const mime = String(row.mime || '').toLowerCase();
  if (mime.startsWith('application/vnd.google-apps.')) return 'gdoc';
  const byExt = KIND_BY_EXT[ext(row.name)];
  if (byExt) return byExt;
  if (mime === 'application/pdf') return 'pdf';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('text/')) return 'text';
  return 'file';
}
