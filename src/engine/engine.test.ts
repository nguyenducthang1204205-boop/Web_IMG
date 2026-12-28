import { describe, expect, it } from 'vitest'
import { curveSampler, defaultEdit } from './edit'
import { coverScale, cropForRatio, layout, toSource } from './geometry'
import { box, guided } from './guided'
import { bakeLut, compileLook, LOOKS } from './looks'
import { components, findScratches, planWindows } from './retouch'
import { buildDisplacement, GRID } from './masks'

const geo = (p: object = {}) => ({ ...defaultEdit(), ...p })
describe('geometry', () => {
  it('mặc định là phép đồng nhất', () => { const [x, y] = toSource(.2, .7, 800, 600, geo()); expect(x).toBeCloseTo(.2); expect(y).toBeCloseTo(.7) })
  it('xoay phải 90°: góc trên trái lấy từ góc dưới trái', () => { const [x, y] = toSource(0, 0, 800, 600, geo({ rot: 1 })); expect(x).toBeCloseTo(0); expect(y).toBeCloseTo(1) })
  it('mọi góc nghiêng, phối cảnh đều không hở mép ảnh', () => {
    for (const rot of [0, 1, 2, 3] as const) for (const angle of [-45, -10, 0, 7, 45]) for (const persV of [-100, 0, 100]) for (const persH of [-100, 60]) {
      const e = geo({ rot }); e.v = { ...e.v, angle, persV, persH }
      for (const u of [0, .5, 1]) for (const v of [0, .5, 1]) for (const c of toSource(u, v, 1200, 700, e)) { expect(c).toBeGreaterThan(-1e-6); expect(c).toBeLessThan(1 + 1e-6) }
    }
  })
  it('không phóng khi không nghiêng', () => expect(coverScale(4, 3, 0)).toBe(1))
  it('khung cắt đúng tỉ lệ, kể cả khi đã xoay', () => { for (const rot of [0, 1]) for (const r of [1, 9 / 16, 205 / 78]) { const c = cropForRatio(r, 1000, 1500, rot), L = layout(1000, 1500, geo({ rot, crop: c }) as ReturnType<typeof defaultEdit>); expect(L.imgW / L.imgH).toBeCloseTo(r, 2) } })
})
describe('màu', () => {
  it('bộ Gốc không đổi màu', () => { const l = bakeLut(LOOKS[0]); expect([l[4], l[5], l[6]]).toEqual([Math.fround(1 / 32), 0, 0]) })
  it('mã bộ màu không trùng, kết quả luôn trong 0..1 và sáng dần', () => {
    expect(new Set(LOOKS.map(l => l.id)).size).toBe(LOOKS.length)
    for (const k of LOOKS.slice(1)) { const f = compileLook(k); let p = -1; for (let i = 0; i <= 20; i++) { const c = f(i / 20, i / 20, i / 20); for (const x of c) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1) } const l = .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; expect(l, k.name).toBeGreaterThanOrEqual(p - .004); p = l } }
  })
  it('đường cong đi qua điểm neo, không vọt', () => { const f = curveSampler([[0, 0], [.3, .6], [.6, .6], [1, 1]]); expect(f(.3)).toBeCloseTo(.6); for (let x = .3; x <= .6; x += .02) expect(f(x)).toBeCloseTo(.6) })
})
describe('mặt nạ và nắn', () => {
  it('trung bình hộp giữ nguyên ảnh phẳng', () => box(new Float32Array(200).fill(.4), 20, 10, 3).forEach(x => expect(x).toBeCloseTo(.4)))
  it('guided filter kéo biên mặt nạ về đúng cạnh ảnh', () => {
    const w = 60, h = 20, g = new Float32Array(w * h), m = new Float32Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { g[y * w + x] = x < 30 ? .1 : .9; m[y * w + x] = Math.min(1, Math.max(0, (x - 24) / 12)) }
    const o = guided(g, m, w, h, 6, 1e-4), at = (x: number) => o[10 * w + x]
    expect(at(31) - at(28)).toBeGreaterThan(.4)
  })
  it('cọ đẩy sang phải thì lấy màu từ bên trái, ngoài cọ không đổi', () => {
    const d = buildDisplacement([], [{ x: .5, y: .5, dx: .03, dy: 0, r: .1 }], 100, 100, defaultEdit().v), i = (GRID / 2 * GRID + GRID / 2) * 2
    expect(d[i]).toBeLessThan(-.025); expect(d[0]).toBe(0)
  })
})
describe('xoá vật và vết xước', () => {
  const blank = (w: number, h: number, on: (x: number, y: number) => boolean) => Uint8Array.from({ length: w * h }, (_, i) => +on(i % w, i / w | 0))
  it('tách đúng các mảng rời', () => { const c = components(blank(20, 10, (x, y) => (x < 3 && y < 3) || (x > 15 && y > 6)), 20, 10); expect(c.map(r => [r.x, r.y, r.w, r.h, r.n])).toEqual([[0, 0, 3, 3, 9], [16, 7, 4, 3, 12]]) })
  it('cửa sổ phủ hết vùng tô và nằm trong ảnh, cả vật gọn lẫn vết dài', () => {
    for (const on of [(x: number, y: number) => x > 700 && y > 400, (x: number, y: number) => Math.abs(x - y) < 2]) {
      const m = blank(900, 600, on), W = 3000, H = 2000, wins = planWindows(m, 900, 600, W, H), k = W / 900
      for (const r of wins) { expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0); expect(r.x + r.w).toBeLessThanOrEqual(W); expect(r.y + r.h).toBeLessThanOrEqual(H) }
      let miss = 0
      m.forEach((v, i) => { if (v) { const x = (i % 900) * k, y = (i / 900 | 0) * k; if (!wins.some(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)) miss++ } })
      expect(miss).toBe(0)
    }
  })
  it('bắt được các vết xước cắt nhau, bỏ qua vòng cong', () => {
    const w = 400, h = 300, l = new Float32Array(w * h).fill(.4), on = (x: number, y: number) => { l[y * w + x] = .9; l[y * w + x + 1] = .9 }
    for (let y = 10; y < 290; y++) on(60 + Math.round(y * .2), y)
    for (let x = 5; x < 390; x++) { const y = 150 + Math.round(x * .05); l[y * w + x] = .9; l[(y + 1) * w + x] = .9 }
    for (let a = 0; a < 700; a++) on(Math.round(300 + 25 * Math.cos(a / 100)), Math.round(60 + 25 * Math.sin(a / 100)))
    const s = findScratches(l, w, h); expect(s[80 * w + 76]).toBe(1); expect(s[12 * w + 62], 'đầu mút').toBe(1); expect(s[160 * w + 200]).toBe(1); expect(s[60 * w + 325]).toBe(0)
  })
  it('bắt vết xước thẳng, bỏ qua cạnh lớn', () => {
    const w = 300, h = 200, l = Float32Array.from({ length: w * h }, (_, i) => { const x = i % w, y = i / w | 0; return x === 100 ? .95 : x > 200 ? .8 : .4 + y * 0 })
    const s = findScratches(l, w, h); expect(s[50 * w + 100]).toBe(1); expect(s[50 * w + 201]).toBe(0); expect(s[50 * w + 20]).toBe(0)
  })
})
