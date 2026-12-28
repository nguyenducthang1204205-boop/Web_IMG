import type { Edit } from './edit'

type Geo = Pick<Edit, 'rot' | 'flipH' | 'flipV' | 'crop' | 'v'>

export function frameSize(w: number, h: number, rot: number): [number, number] {
  return rot % 2 ? [h, w] : [w, h]
}

/** Độ phóng vừa đủ để ảnh xoay luôn phủ kín khung, không hở góc. */
export function coverScale(fw: number, fh: number, deg: number): number {
  const a = Math.abs(deg) * Math.PI / 180
  return Math.max(Math.cos(a) + (fh / fw) * Math.sin(a), Math.cos(a) + (fw / fh) * Math.sin(a))
}

export interface Layout { outW: number; outH: number; imgX: number; imgY: number; imgW: number; imgH: number }

/** Kích thước ảnh ra (px) và vị trí phần ảnh bên trong viền khung. */
export function layout(w: number, h: number, e: Geo, ignoreCrop = false): Layout {
  const [fw, fh] = frameSize(w, h, e.rot)
  const c = ignoreCrop ? { w: 1, h: 1 } : e.crop
  const imgW = Math.max(1, Math.round(fw * c.w)), imgH = Math.max(1, Math.round(fh * c.h))
  const pad = ignoreCrop ? 0 : Math.round(Math.min(imgW, imgH) * e.v.frame / 100 * 0.2)
  return { outW: imgW + pad * 2, outH: imgH + pad * 2, imgX: pad, imgY: pad, imgW, imgH }
}

/** Toạ độ trong phần ảnh đã cắt (0..1) sang toạ độ ảnh gốc (0..1). Phải khớp với hàm toSrc trong shader cuối. */
export function toSource(u: number, v: number, w: number, h: number, e: Geo, ignoreCrop = false): [number, number] {
  const [fw, fh] = frameSize(w, h, e.rot)
  const c = ignoreCrop ? { x: 0, y: 0, w: 1, h: 1 } : e.crop
  let x = (c.x + u * c.w) * 2 - 1, y = (c.y + v * c.h) * 2 - 1
  const kv = e.v.persV / 100 * 0.35, kh = e.v.persH / 100 * 0.35
  const z = 1 + Math.abs(kv) + Math.abs(kh) + kv * y + kh * x
  x /= z; y /= z
  const a = -e.v.angle * Math.PI / 180, s = coverScale(fw, fh, e.v.angle)
  const px = x * fw / s, py = y * fh / s
  x = (px * Math.cos(a) - py * Math.sin(a)) / fw
  y = (px * Math.sin(a) + py * Math.cos(a)) / fh
  for (let i = 0; i < e.rot; i++) [x, y] = [y, -x]
  if (e.flipH) x = -x
  if (e.flipV) y = -y
  return [x * 0.5 + 0.5, y * 0.5 + 0.5]
}

/** Khung cắt lớn nhất có tỉ lệ cho trước, đặt giữa ảnh. */
export function cropForRatio(ratio: number, w: number, h: number, rot: number) {
  const [fw, fh] = frameSize(w, h, rot)
  const k = ratio / (fw / fh)
  const cw = Math.min(1, k), ch = Math.min(1, 1 / k)
  return { x: (1 - cw) / 2, y: (1 - ch) / 2, w: cw, h: ch }
}
