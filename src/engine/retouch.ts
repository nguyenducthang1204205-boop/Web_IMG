import { hasGpu, runMl, type Progress } from './ml'

export interface Rect { x: number; y: number; w: number; h: number }
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; return [c, g] as const }

/** Các mảng rời của mặt nạ, kèm số điểm ảnh. Nối 8 hướng. */
export function components(m: Uint8Array, w: number, h: number): (Rect & { n: number; ids: number[] })[] {
  const seen = new Uint8Array(m.length), out: (Rect & { n: number; ids: number[] })[] = []
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue
    const ids = [s]; seen[s] = 1; let x0 = w, x1 = 0, y0 = h, y1 = 0
    for (let q = 0; q < ids.length; q++) {
      const i = ids[q], x = i % w, y = i / w | 0
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
      for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) { const j = b * w + a; if (m[j] && !seen[j]) { seen[j] = 1; ids.push(j) } }
    }
    out.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, n: ids.length, ids })
  }
  return out
}

/** Chia mặt nạ thành các cửa sổ cho AI: vật gọn thì một cửa sổ rộng gấp đôi để AI thấy bối cảnh, vết dài mảnh thì trượt từng ô nét căng. Đơn vị: điểm ảnh gốc. */
export function planWindows(m: Uint8Array, mw: number, mh: number, W: number, H: number): Rect[] {
  const k = W / mw, wins: Rect[] = []
  const fit = (cx: number, cy: number, side: number): Rect => { const w = Math.min(W, side), h = Math.min(H, side); return { x: Math.round(Math.max(0, Math.min(W - w, cx - w / 2))), y: Math.round(Math.max(0, Math.min(H - h, cy - h / 2))), w: Math.round(w), h: Math.round(h) } }
  const inside = (r: Rect) => wins.some(q => r.x >= q.x + q.w * .1 && r.y >= q.y + q.h * .1 && r.x + r.w <= q.x + q.w * .9 && r.y + r.h <= q.y + q.h * .9)
  for (const c of components(m, mw, mh).sort((a, b) => b.w * b.h - a.w * a.h)) {
    const r = { x: c.x * k, y: c.y * k, w: c.w * k, h: c.h * k }, long = Math.max(r.w, r.h)
    if (inside(r)) continue
    if (long > 420 && c.n / (c.w * c.h) < .14) {
      const S = 512, step = 340
      for (let y = r.y; y < r.y + r.h; y += step) for (let x = r.x; x < r.x + r.w; x += step) {
        const hit = c.ids.some(i => { const px = (i % mw) * k, py = (i / mw | 0) * k; return px >= x && px < x + step && py >= y && py < y + step })
        if (hit) wins.push(fit(x + step / 2, y + step / 2, S))
      }
    } else wins.push(fit(r.x + r.w / 2, r.y + r.h / 2, Math.max(512, long * 2)))
  }
  return wins
}

/** Xoá vùng được tô. Trả về mảnh vá trong suốt ngoài vùng tô, đặt tại rect (điểm ảnh gốc). */
export async function removeArea(src: HTMLCanvasElement, mask: HTMLCanvasElement, onProgress: Progress): Promise<{ patch: HTMLCanvasElement; rect: Rect } | null> {
  const W = src.width, H = src.height, mw = mask.width, mh = mask.height
  // Nới vùng tô một chút để nuốt cả viền và bóng sát vật
  const [grown, gg] = canvas(mw, mh), grow = Math.max(1.5, Math.max(mw, mh) * .004)
  for (let a = 0; a < 16; a++) gg.drawImage(mask, Math.cos(a * Math.PI / 8) * grow, Math.sin(a * Math.PI / 8) * grow)
  gg.drawImage(mask, 0, 0)
  const md = gg.getImageData(0, 0, mw, mh).data, bin = new Uint8Array(mw * mh)
  for (let i = 0; i < bin.length; i++) bin[i] = md[i * 4 + 3] > 100 ? 1 : 0
  const wins = planWindows(bin, mw, mh, W, H); if (!wins.length) return null
  const [work, g] = canvas(W, H); g.drawImage(src, 0, 0)
  const [soft, sg] = canvas(W, H)
  sg.drawImage(grown, 0, 0, W, H)
  for (const [i, r] of wins.entries()) {
    const step: Progress = (s, v) => s === 'load' ? onProgress(s, v) : onProgress('run', (i + v) / wins.length)
    const [a, ag] = canvas(512, 512); ag.drawImage(work, r.x, r.y, r.w, r.h, 0, 0, 512, 512)
    const [b, bg] = canvas(512, 512); bg.drawImage(soft, r.x, r.y, r.w, r.h, 0, 0, 512, 512)
    const px = ag.getImageData(0, 0, 512, 512), mx = bg.getImageData(0, 0, 512, 512).data, m = new Uint8Array(512 * 512); let any = 0
    for (let j = 0; j < m.length; j++) any |= m[j] = mx[j * 4 + 3] > 20 ? 1 : 0
    if (!any) continue
    const res = await runMl({ op: 'inpaint', rgba: px.data, mask: m }, step)
    ag.putImageData(new ImageData(res, 512, 512), 0, 0)
    let fill: HTMLCanvasElement = a
    // Vùng lớn hơn khung AI: phóng nét bằng Real-ESRGAN để mảng vá không mờ hơn xung quanh
    if (Math.max(r.w, r.h) > 1500 && await hasGpu()) { const up = await runMl({ op: 'upscale', rgba: res, w: 512, h: 512 }, step), [c, cg] = canvas(2048, 2048); cg.putImageData(new ImageData(up, 2048, 2048), 0, 0); fill = c }
    const [t, tg] = canvas(r.w, r.h); tg.drawImage(fill, 0, 0, r.w, r.h); tg.globalCompositeOperation = 'destination-in'; tg.drawImage(b, 0, 0, r.w, r.h)
    g.drawImage(t, r.x, r.y)
  }
  const cs = components(bin, mw, mh), k = W / mw, pad = 4
  const x = Math.max(0, Math.floor(Math.min(...cs.map(c => c.x)) * k) - pad), y = Math.max(0, Math.floor(Math.min(...cs.map(c => c.y)) * k) - pad)
  const x1 = Math.min(W, Math.ceil(Math.max(...cs.map(c => c.x + c.w)) * k) + pad), y1 = Math.min(H, Math.ceil(Math.max(...cs.map(c => c.y + c.h)) * k) + pad)
  const rect = { x, y, w: x1 - x, h: y1 - y }, [patch, pg] = canvas(rect.w, rect.h)
  pg.drawImage(work, -x, -y); pg.globalCompositeOperation = 'destination-in'; pg.drawImage(soft, -x, -y)
  return { patch, rect }
}

/** Làm nét và phóng to. Pha lại một phần ảnh gốc để da, vải không bị "nhựa". */
export async function enhance(src: HTMLCanvasElement, onProgress: Progress): Promise<HTMLCanvasElement> {
  const long = Math.max(src.width, src.height), k = Math.min(1, 1024 / long), w = Math.round(src.width * k), h = Math.round(src.height * k)
  const [, g] = canvas(w, h); const c = g.canvas; g.drawImage(src, 0, 0, w, h)
  const up = await runMl({ op: 'upscale', rgba: g.getImageData(0, 0, w, h).data, w, h }, onProgress), [big, bg] = canvas(w * 4, h * 4)
  bg.putImageData(new ImageData(up, w * 4, h * 4), 0, 0)
  const s = Math.min(1, 4096 / (long * k * 4)), [out, og] = canvas(Math.round(src.width * k * 4 * s), Math.round(src.height * k * 4 * s))
  og.drawImage(k < 1 ? src : c, 0, 0, out.width, out.height); og.globalAlpha = .86; og.drawImage(big, 0, 0, out.width, out.height)
  return out
}

function extreme(a: Float32Array, w: number, h: number, r: number, max: boolean) {
  const t = new Float32Array(a.length), o = new Float32Array(a.length), f = max ? Math.max : Math.min
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = a[y * w + x]; for (let d = -r; d <= r; d++) v = f(v, a[y * w + Math.min(w - 1, Math.max(0, x + d))]); t[y * w + x] = v }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = t[y * w + x]; for (let d = -r; d <= r; d++) v = f(v, t[Math.min(h - 1, Math.max(0, y + d)) * w + x]); o[y * w + x] = v }
  return o
}
/** Tìm vết xước: nét mảnh, dài, sáng hoặc tối hẳn so với hai bên. Kết quả để người dùng xem lại, không xoá ngay. */
export function findScratches(luma: Float32Array, w: number, h: number): Uint8Array {
  const r = Math.max(2, Math.round(Math.max(w, h) / 420)), op = extreme(extreme(luma, w, h, r, false), w, h, r, true), cl = extreme(extreme(luma, w, h, r, true), w, h, r, false)
  const out = new Uint8Array(w * h), minLen = Math.max(w, h) * .07
  for (const d of [luma.map((v, i) => v - op[i]), luma.map((v, i) => cl[i] - v)]) {
    const hit = new Uint8Array(w * h); for (let i = 0; i < hit.length; i++) hit[i] = d[i] > .07 ? 1 : 0
    const near = new Uint8Array(w * h) // dung sai 1 điểm ảnh vì góc dò là rời rạc
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (hit[y * w + x]) for (const o of [0, 1, -1, w, -w]) near[y * w + x + o] = 1
    // Điểm thuộc vết xước nếu có một hướng mà cả đoạn thẳng qua nó gần như toàn điểm trúng.
    // Dò theo hướng nên các vết cắt nhau vẫn tách được, còn tóc xoăn, viền áo cong thì bị loại.
    const half = Math.max(16, Math.round(minLen / 2)), dirs = Math.ceil(Math.PI * half / .8), miss = Math.floor(half * 2 * .14), keep = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!hit[y * w + x]) continue
      const full = half * 2
      scan: for (let a = 0; a < dirs; a++) {
        const cx = Math.cos(a * Math.PI / dirs), cy = Math.sin(a * Math.PI / dirs)
        // Đoạn thẳng nằm giữa điểm, hoặc lệch hẳn một phía để bắt được đầu mút của vết
        for (const from of [-half, 0, -full]) {
          let m = 0
          for (let t = from; t <= from + full && m <= miss; t++) {
            const px = Math.round(x + cx * t), py = Math.round(y + cy * t)
            if (px >= 0 && py >= 0 && px < w && py < h && !near[py * w + px]) m++
          }
          if (m <= miss) { keep[y * w + x] = 1; break scan }
        }
      }
    }
    for (const c of components(keep, w, h)) if (Math.hypot(c.w, c.h) >= minLen * .7) for (const i of c.ids) out[i] = 1
  }
  return out
}
