import type { TextItem } from './edit'
export interface Box { id: string; x: number; y: number; w: number; h: number }

/** Vẽ chữ lên ngữ cảnh 2D cỡ w×h. Dùng chung cho xem trước và xuất ảnh nên kết quả luôn khớp. */
export function drawTexts(g: CanvasRenderingContext2D, w: number, h: number, texts: TextItem[]): Box[] {
  return texts.map(t => {
    const px = t.size / 100 * Math.min(w, h), lines = t.text.split('\n'), lh = px * 1.24
    g.save()
    g.font = `${t.weight} ${px}px ${t.font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'
    const tw = Math.max(px * .5, ...lines.map(l => g.measureText(l).width)), th = lh * lines.length, cx = t.x * w, cy = t.y * h
    const dark = parseInt(t.color.slice(1, 3), 16) * .3 + parseInt(t.color.slice(3, 5), 16) * .6 + parseInt(t.color.slice(5, 7), 16) * .1 < 140
    if (t.style === 'box') { g.fillStyle = t.color; g.beginPath(); g.roundRect(cx - tw / 2 - px * .4, cy - th / 2 - px * .14, tw + px * .8, th + px * .28, px * .28); g.fill() }
    if (t.style === 'shadow') { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = px * .3; g.shadowOffsetY = px * .05 }
    lines.forEach((l, i) => {
      const y = cy + (i - (lines.length - 1) / 2) * lh
      if (t.style === 'outline') { g.strokeStyle = dark ? '#fff' : '#16161a'; g.lineWidth = px * .15; g.strokeText(l, cx, y) }
      g.fillStyle = t.style === 'box' ? (dark ? '#fff' : '#16161a') : t.color
      g.fillText(l, cx, y)
    })
    g.restore()
    return { id: t.id, x: (cx - tw / 2) / w, y: (cy - th / 2) / h, w: tw / w, h: th / h }
  })
}
