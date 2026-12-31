// 붙여 넣은 표의 칸 색 → 칸 음영(요청 5535번). 계산만 하고, 편집기(ed-editor.js)가 밖에서 온 붙여넣기마다 부른다.
// 엑셀·구글 시트·한글에서 복사한 표의 칸 색은 우리 음영 가운데 가까운 이름으로 바꾼다. 그 밖(웹 화면·메일)은 받지 않는다: 어두운 화면이나
// 줄무늬 표를 복사하면 쓴 사람이 고르지 않은 바탕색이 칸마다 따라오기 때문이다.
import {SHADE_HEX} from './ed-text.mjs';

const SHEET = /urn:schemas-microsoft-com:office:excel|content=["']?Excel\.Sheet|google-sheets-html-origin|data-sheets-root|content=["']?(?:Hancom|HWP|Hwp)/i;
export const fromSheet = html => SHEET.test(String(html || ''));
const channels = css => {
  const hex = /#([0-9a-f]{6}|[0-9a-f]{3})\b/i.exec(css), nums = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?/i.exec(css);
  if (hex) { const h = hex[1].length === 3 ? hex[1].replace(/./g, '$&$&') : hex[1]; return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }
  if (nums) return nums[4] === '0' ? null : nums.slice(1, 4).map(Number);
  return /\byellow\b/i.test(css) ? [255, 255, 0] : null; // 엑셀이 이름으로 적는 표준 노랑
};
const hue = ([r, g, b]) => { const hi = Math.max(r, g, b), d = hi - Math.min(r, g, b); return !d ? 0 : 60 * (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4); };
// css 색 → 음영 이름(없으면 null). 흰색에 가까우면 없음, 색기가 없으면 밝기가 가까운 회색, 있으면 색상각이 가까운 파스텔.
export function nearestShade(css) {
  const c = channels(String(css || ''));
  if (!c || Math.min(...c) >= 250) return null;
  const grey = Math.max(...c) - Math.min(...c) < 12;
  const far = name => {
    const s = channels(SHADE_HEX[name]);
    if (grey) return Math.abs(s[0] - c[0]);
    const d = Math.abs(hue(s) - hue(c)); return Math.min(d, 360 - d);
  };
  const list = Object.keys(SHADE_HEX).filter(name => name.startsWith('gray') === grey);
  return list.reduce((best, one) => (far(one) < far(best) ? one : best));
}
// 붙여 넣은 HTML(doc)의 표 칸에 우리 음영 class를 단다. 엑셀은 색을 <style>의 class 규칙(.xl65{background:…})에 두므로 그것도 읽는다.
export function keepSheetShades(doc, html) {
  if (/data-pm-slice/.test(html) || !fromSheet(html)) return;
  const css = [...doc.querySelectorAll('style')].map(el => el.textContent).join('\n').replace(/<!--|-->/g, '');
  const bg = text => /(?:^|[;{\s])background(?:-color)?\s*:\s*([^;}]+)/i.exec(text || '')?.[1] || '';
  const rules = new Map([...css.matchAll(/\.([\w-]+)\s*\{([^}]*)\}/g)].map(m => [m[1], bg(m[2])]));
  for (const cell of doc.querySelectorAll('td,th')) {
    const own = bg(cell.getAttribute('style')) || cell.getAttribute('bgcolor') || [...cell.classList].map(c => rules.get(c)).find(Boolean);
    const name = nearestShade(own);
    if (name) cell.classList.add('ed-sh', `ed-sh-${name}`);
  }
}
