import type { Analysis } from './ai'
import { EYES, LIPS, type P } from './masks'

export type Region = 'lip' | 'eye' | 'hair' | 'skin' | 'cloth' | 'bg'
const inside = (x: number, y: number, poly: P[]) => {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i].y > y) !== (poly[j].y > y) && x < (poly[j].x - poly[i].x) * (y - poly[i].y) / (poly[j].y - poly[i].y) + poly[i].x) hit = !hit
  return hit
}
const swell = (poly: P[], k: number) => { const c = poly.reduce((s, p) => ({ x: s.x + p.x / poly.length, y: s.y + p.y / poly.length }), { x: 0, y: 0 }); return poly.map(p => ({ x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k })) }
/** Người dùng đang trỏ vào phần nào của ảnh? Toạ độ 0..1 theo ảnh gốc. */
export function regionAt(a: Analysis, u: number, v: number): Region | null {
  for (const f of a.faces) {
    if (inside(u, v, swell(LIPS.map(i => f[i]), 1.12))) return 'lip'
    for (const e of EYES) if (inside(u, v, swell([...e.up, ...e.low.slice(1, -1)].map(i => f[i]), 1.4))) return 'eye'
  }
  if (!a.seg || !a.hasPerson) return null
  const { data, w, h } = a.seg, i = (Math.min(h - 1, Math.max(0, v * h | 0)) * w + Math.min(w - 1, Math.max(0, u * w | 0))) * 4
  if (data[i] < 110) return 'bg'
  const best = Math.max(data[i + 1], data[i + 2], data[i + 3]); if (best < 90) return null
  return best === data[i + 1] ? 'skin' : best === data[i + 2] ? 'hair' : 'cloth'
}
