// SEG-칸채움(이슈 #5215): 붙은 칸 묶음(⑤ .ds-seg)마다 고른 바탕이 칸 상자를 꽉 채우는지, 보이는 높이·글자 넘침·대비를 잰다.
// gap = 묶음의 보이는 상자(테두리나 바탕이 있을 때) 안쪽과 고른 칸 사이의 빈틈(위·아래). 상자가 없으면(공용 모양) 0.
export const segFill = locator => locator.evaluateAll(els => els.map(el => {
  const rgb = s => { const m = (s.match(/[\d.]+/g) || []).map(Number); return m.length > 3 ? m : [...m, 1]; };
  const lum = c => { const f = c.slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const cs = getComputedStyle(el), r = el.getBoundingClientRect(), bw = parseFloat(cs.borderTopWidth) || 0, boxed = bw > 0 || rgb(cs.backgroundColor)[3] > 0;
  const cells = [...el.querySelectorAll('button')], on = cells.find(b => ['aria-pressed', 'aria-selected', 'aria-checked'].some(a => b.getAttribute(a) === 'true'));
  const o = on.getBoundingClientRect(), s = getComputedStyle(on), a = lum(rgb(s.color)), b = lum(rgb(s.backgroundColor)), row = el.closest('.gl-ln')?.getBoundingClientRect();
  return { on: on.textContent.trim(), gap: boxed ? Math.max(o.top - r.top - bw, r.bottom - bw - o.bottom) : 0, height: boxed ? r.height : o.height, heights: [...new Set(cells.map(c => c.getBoundingClientRect().height))],
    fill: rgb(s.backgroundColor)[3], cut: cells.some(c => c.scrollWidth > c.clientWidth + 1), over: el.scrollWidth - el.clientWidth, right: r.right, contrast: (Math.max(a, b) + .05) / (Math.min(a, b) + .05), out: row ? Math.max(row.top - o.top, o.bottom - row.bottom) : 0, rowH: row ? row.height : 0 };
}));
