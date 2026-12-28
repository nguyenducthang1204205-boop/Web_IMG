import type { Edit, Push } from './edit'

export type P = { x: number; y: number }
/** 478 điểm của MediaPipe, toạ độ 0..1 theo ảnh gốc. */
export type Face = P[]

const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
export const LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185]
const MOUTH = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191]
export const EYES = [
  { up: [33, 246, 161, 160, 159, 158, 157, 173, 133], low: [133, 155, 154, 153, 145, 144, 163, 7, 33], iris: 468, ring: [469, 470, 471, 472], brow: [70, 63, 105, 66, 107, 55, 65, 52, 53, 46], bag: [226, 31, 228, 229, 230, 231, 232, 233, 244, 112, 26, 22, 23, 24, 110, 25], outer: 33, inner: 133, lidTop: 27, cheek: 50, apple: 205, side: 234 },
  { up: [263, 466, 388, 387, 386, 385, 384, 398, 362], low: [362, 382, 381, 380, 374, 373, 390, 249, 263], iris: 473, ring: [474, 475, 476, 477], brow: [300, 293, 334, 296, 336, 285, 295, 282, 283, 276], bag: [446, 261, 448, 449, 450, 451, 452, 453, 464, 341, 256, 252, 253, 254, 339, 255], outer: 263, inner: 362, lidTop: 257, cheek: 280, apple: 425, side: 454 },
]

const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y)
const mid = (a: P, b: P, t = .5): P => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

function canvas(w: number, h: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, w, h)
  return [c, g] as const
}
const RED = '#f00', GREEN = '#0f0', BLUE = '#00f', NO_RED = '#0ff'

/** Vẽ hình mềm bằng bóng đổ của hình nằm ngoài khung: chạy được cả trên Safari (không có ctx.filter). */
function soft(g: CanvasRenderingContext2D, color: string, blur: number, path: (g: CanvasRenderingContext2D) => void, erase = false, stroke = 0) {
  const OFF = 20000
  g.save()
  g.globalCompositeOperation = erase ? 'multiply' : 'lighter'
  g.shadowColor = color; g.shadowBlur = blur; g.shadowOffsetX = OFF
  g.fillStyle = g.strokeStyle = color
  g.translate(-OFF, 0); g.beginPath(); path(g)
  if (stroke) { g.lineWidth = stroke; g.lineCap = g.lineJoin = 'round'; g.stroke() } else g.fill()
  g.restore()
}
const poly = (pts: P[]) => (g: CanvasRenderingContext2D) => {
  // Bo mềm qua trung điểm để viền môi, mắt không gãy góc
  const n = pts.length, s = mid(pts[n - 1], pts[0]); g.moveTo(s.x, s.y)
  for (let i = 0; i < n; i++) { const m = mid(pts[i], pts[(i + 1) % n]); g.quadraticCurveTo(pts[i].x, pts[i].y, m.x, m.y) }
  g.closePath()
}
const open = (pts: P[]) => (g: CanvasRenderingContext2D) => { g.moveTo(pts[0].x, pts[0].y); for (const p of pts.slice(1)) g.lineTo(p.x, p.y) }
const blob = (c: P, rx: number, ry: number, a: number) => (g: CanvasRenderingContext2D) => g.ellipse(c.x, c.y, rx, ry, a, 0, 7)

export function buildMasks(faces: Face[], w: number, h: number, plain: number[] = []): HTMLCanvasElement[] {
  // Mặt nhỏ trong ảnh nhóm cần mặt nạ mịn hơn, nếu không viền môi sẽ răng cưa
  const tiny = faces.length > 0 && Math.max(...faces.map(f => Math.hypot((f[10].x - f[152].x) * w, (f[10].y - f[152].y) * h))) < Math.max(w, h) * .1
  const k = Math.min(1, (tiny ? 2560 : 1536) / Math.max(w, h)), W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k))
  const [c1, m1] = canvas(W, H), [c2, m2] = canvas(W, H), [c3, m3] = canvas(W, H), [c4, m4] = canvas(W, H)
  /* plain: các khuôn mặt không tô son */
  for (const [n, f] of faces.entries()) {
    const L = f.map(p => ({ x: p.x * W, y: p.y * H })), at = (ids: number[]) => ids.map(i => L[i])
    const fw = dist(L[234], L[454]), fh = dist(L[10], L[152]), size = Math.max(fw, fh * .72)
    const roll = Math.atan2(L[263].y - L[33].y, L[263].x - L[33].x)
    const up = { x: Math.sin(roll), y: -Math.cos(roll) }
    soft(m1, RED, size * .05, poly(at(OVAL)))
    const gap = dist(L[13], L[14])
    if (!plain.includes(n)) soft(m1, GREEN, size * .014, poly(at(LIPS)))
    if (gap > size * .012) {
      soft(m1, '#f0f', size * .008, poly(at(MOUTH)), true)
      soft(m1, BLUE, size * .012, poly(at(MOUTH)))
    }
    for (const [i, e] of EYES.entries()) {
      const eyeW = dist(L[e.outer], L[e.inner]), lid = at([...e.up, ...e.low.slice(1, -1)])
      const dir = i ? 1 : -1
      // Phía mặt bị khuất (mặt nghiêng) thì giảm má hồng, tạo khối
      const vis = Math.min(1, Math.max(.15, dist(L[e.side], L[1]) / (fw * .42)))
      soft(m1, NO_RED, size * .02, poly(lid), true)
      soft(m2, RED, eyeW * .06, poly(lid))
      if (L.length > 470) {
        const r = e.ring.reduce((s, j) => s + dist(L[j], L[e.iris]), 0) / 4
        m2.save(); m2.beginPath(); poly(lid)(m2); m2.clip(); soft(m2, GREEN, r * .22, blob(L[e.iris], r * .97, r * .97, 0)); m2.restore()
      }
      soft(m2, BLUE, eyeW * .22, poly(at(e.bag)))
      const cheek = mid(L[e.apple], L[e.cheek], .6)
      soft(m3, RED, size * .2, blob(cheek, size * .1 * vis, size * .062, roll + dir * -.45))
      const hollow = mid(L[e.side], L[i ? 291 : 61], .36)
      hollow.x -= up.x * size * .015; hollow.y -= up.y * size * .015
      soft(m3, GREEN, size * .11, blob(hollow, size * .15 * vis, size * .028, roll + dir * -.55))
      const top = mid(L[e.cheek], L[e.side], .25)
      soft(m3, BLUE, size * .075, blob({ x: top.x + up.x * size * .035, y: top.y + up.y * size * .035 }, size * .085 * vis, size * .02, roll + dir * -.5))
      // Phấn mắt: từ mí trên lên gần chân mày
      const browLow = at(e.brow), lift = e.up.map(j => {
        const p = L[j]; let b = browLow[0]
        for (const q of browLow) if (dist(q, p) < dist(b, p)) b = q
        return mid(p, b, .52)
      })
      const wing = { x: L[e.outer].x + Math.cos(roll) * dir * eyeW * .2 + up.x * eyeW * .16, y: L[e.outer].y + Math.sin(roll) * dir * eyeW * .2 + up.y * eyeW * .16 }
      soft(m4, RED, eyeW * .2, poly([...at(e.up), ...lift.reverse(), wing]))
      const lash = [wing, ...at(e.up)].map(p => ({ x: p.x + up.x * eyeW * .015, y: p.y + up.y * eyeW * .015 }))
      soft(m4, GREEN, eyeW * .045, open(lash), false, eyeW * .055)
      soft(m4, BLUE, size * .022, poly(at(e.brow)))
    }
    // Tạo khối sống mũi, trán, viền hàm; bắt sáng mũi, nhân trung, cằm
    soft(m3, GREEN, size * .035, open([L[193], L[198]]), false, size * .022)
    soft(m3, GREEN, size * .035, open([L[417], L[420]]), false, size * .022)
    soft(m3, GREEN, size * .1, open(at([58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288])), false, size * .035)
    soft(m3, BLUE, size * .035, open(at([168, 6, 197, 195, 5])), false, size * .022)
    soft(m3, BLUE, size * .035, blob(L[4], size * .02, size * .02, 0))
    soft(m3, BLUE, size * .1, blob(L[151], size * .1, size * .05, roll))
    soft(m3, BLUE, size * .05, blob(mid(L[152], L[17], .4), size * .035, size * .025, roll))
  }
  return [c1, c2, c3, c4]
}

export const GRID = 320
type Warp = { x: number; y: number; r: number; ry?: number; a?: number; tx?: number; ty?: number; sx?: number; sy?: number }

/** Danh sách phép nắn. Đơn vị: bề rộng ảnh (y cũng chia cho bề rộng) để hình không méo theo tỉ lệ khung. */
export function faceWarps(f: Face, ar: number, v: Edit['v']): Warp[] {
  const L = f.map(p => ({ x: p.x, y: p.y * ar })), out: Warp[] = []
  const fw = Math.max(dist(L[234], L[454]), dist(L[10], L[152]) * .72)
  const roll = Math.atan2(L[263].y - L[33].y, L[263].x - L[33].x), ux = Math.cos(roll), uy = Math.sin(roll)
  const axis = L[1]
  const side = (i: number) => { const d = (L[i].x - axis.x) * ux + (L[i].y - axis.y) * uy; return Math.max(-1, Math.min(1, -d / (fw * .35))) }
  const move = (i: number, right: number, down: number, r: number) => {
    out.push({ x: L[i].x, y: L[i].y, r: r * fw, tx: (ux * right - uy * down) * fw, ty: (uy * right + ux * down) * fw })
  }
  const n = (k: keyof Edit['v']) => v[k] / 100
  if (v.slim) for (const i of [132, 361, 58, 288]) move(i, side(i) * n('slim') * .045, 0, .36)
  if (v.jaw) for (const i of [172, 397, 136, 365]) move(i, side(i) * n('jaw') * .04, -n('jaw') * .012, .28)
  if (v.chin) move(152, 0, n('chin') * .06, .32)
  if (v.forehead) move(10, 0, -n('forehead') * .06, .42)
  if (v.smallFace) out.push({ x: L[5].x, y: L[5].y, r: fw * 1.15, ry: fw * 1.35, a: roll, sx: -n('smallFace') * .16, sy: -n('smallFace') * .16 })
  for (const e of EYES) {
    const c = mid(L[e.outer], L[e.inner]), w = dist(L[e.outer], L[e.inner])
    if (v.eyeSize) out.push({ x: c.x, y: c.y, r: w * 1.15, a: roll, sx: n('eyeSize') * .22, sy: n('eyeSize') * .27 })
    if (v.eyeGap) { const s = -Math.sign(side(e.outer)); out.push({ x: c.x, y: c.y, r: w * 1.2, tx: ux * s * n('eyeGap') * .035 * fw, ty: uy * s * n('eyeGap') * .035 * fw }) }
  }
  if (v.noseSlim) out.push({ x: L[4].x, y: L[4].y, r: fw * .24, ry: fw * .3, a: roll, sx: -n('noseSlim') * .3 })
  if (v.noseLift) move(4, 0, -n('noseLift') * .035, .24)
  const mc = mid(L[13], L[14]), mw = dist(L[61], L[291])
  if (v.mouthSize) out.push({ x: mc.x, y: mc.y, r: mw * 1.05, ry: mw * .8, a: roll, sx: n('mouthSize') * .24, sy: n('mouthSize') * .2 })
  if (v.lipPlump) out.push({ x: mc.x, y: mc.y, r: mw * .8, ry: mw * .55, a: roll, sy: n('lipPlump') * .3 })
  if (v.smile) for (const i of [61, 291]) move(i, -side(i) * n('smile') * .025, -n('smile') * .04, .2)
  return out
}

/** Bảng dịch chuyển (u,v): điểm ra p lấy màu tại p + bảng(p). */
export function buildDisplacement(faces: Face[], pushes: Push[], w: number, h: number, v: Edit['v']): Float32Array {
  const G = GRID, ar = h / w, d = new Float32Array(G * G * 2)
  const each = (x: number, y: number, rx: number, ry: number, fn: (i: number, px: number, py: number) => void) => {
    const x0 = Math.max(0, Math.floor((x - rx) * G)), x1 = Math.min(G - 1, Math.ceil((x + rx) * G))
    const y0 = Math.max(0, Math.floor((y - ry) / ar * G)), y1 = Math.min(G - 1, Math.ceil((y + ry) / ar * G))
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) fn((j * G + i) * 2, (i + .5) / G, (j + .5) / G * ar)
  }
  for (const f of faces) for (const q of faceWarps(f, ar, v)) {
    const ry = q.ry ?? q.r, R = Math.max(q.r, ry), ca = Math.cos(q.a ?? 0), sa = Math.sin(q.a ?? 0)
    each(q.x, q.y, R, R, (i, px, py) => {
      const dx = px - q.x, dy = py - q.y, a = dx * ca + dy * sa, b = -dx * sa + dy * ca
      const t = (a / q.r) ** 2 + (b / ry) ** 2
      if (t >= 1) return
      const k = (1 - t) ** 2, ea = a * (q.sx ?? 0) * k, eb = b * (q.sy ?? 0) * k
      d[i] -= (q.tx ?? 0) * k + ea * ca - eb * sa
      d[i + 1] -= ((q.ty ?? 0) * k + ea * sa + eb * ca) / ar
    })
  }
  // Cọ đẩy: hợp với bảng đã có, nên đẩy nhiều lần vẫn mượt
  const read = (x: number, y: number, c: number) => {
    const fx = Math.min(G - 1, Math.max(0, x * G - .5)), fy = Math.min(G - 1, Math.max(0, y / ar * G - .5))
    const i = Math.min(G - 2, fx | 0), j = Math.min(G - 2, fy | 0), a = fx - i, b = fy - j, k = (j * G + i) * 2 + c
    return (d[k] * (1 - a) + d[k + 2] * a) * (1 - b) + (d[k + G * 2] * (1 - a) + d[k + G * 2 + 2] * a) * b
  }
  for (const p of pushes) {
    const next: [number, number, number][] = []
    each(p.x, p.y, p.r, p.r, (i, px, py) => {
      const t = ((px - p.x) ** 2 + (py - p.y) ** 2) / (p.r * p.r)
      if (t >= 1) return
      const k = (1 - t) ** 2, ox = p.dx * k, oy = p.dy * k
      next.push([i, read(px - ox, py - oy, 0) - ox, read(px - ox, py - oy, 1) - oy / ar])
    })
    for (const [i, a, b] of next) { d[i] = a; d[i + 1] = b }
  }
  return d
}

export function sampleDisplacement(d: Float32Array, u: number, v: number): [number, number] {
  const i = Math.min(GRID - 1, Math.max(0, u * GRID | 0)), j = Math.min(GRID - 1, Math.max(0, v * GRID | 0)), k = (j * GRID + i) * 2
  return [d[k], d[k + 1]]
}
