import type { Heal } from './edit'

/** Xoá một vết: tìm mảng da lân cận khớp viền nhất rồi ghép vào, bù sáng tối theo từng hướng để không lộ vết. */
export function healSpot(g: CanvasRenderingContext2D, spot: Heal) {
  const W = g.canvas.width, H = g.canvas.height, r = Math.max(2, spot.r * W), cx = spot.x * W, cy = spot.y * H
  const R = Math.ceil(r * 5.2), x0 = Math.max(0, Math.floor(cx - R)), y0 = Math.max(0, Math.floor(cy - R))
  const w = Math.min(W, Math.ceil(cx + R)) - x0, h = Math.min(H, Math.ceil(cy + R)) - y0
  if (w < 4 || h < 4) return
  const img = g.getImageData(x0, y0, w, h), s = img.data, src = new Uint8ClampedArray(s)
  const X = cx - x0, Y = cy - y0, N = 28, ring = r * 1.18
  const at = (x: number, y: number, c: number) => src[(Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))) * 4 + c]
  const rx = Array.from({ length: N }, (_, i) => Math.cos(i / N * Math.PI * 2) * ring), ry = Array.from({ length: N }, (_, i) => Math.sin(i / N * Math.PI * 2) * ring)
  let best = Infinity, bx = 0, by = 0
  for (const dist of [2.4, 3, 3.7]) for (let a = 0; a < 20; a++) {
    const ox = Math.cos(a / 20 * Math.PI * 2) * r * dist, oy = Math.sin(a / 20 * Math.PI * 2) * r * dist
    if (X + ox - ring < 0 || Y + oy - ring < 0 || X + ox + ring >= w || Y + oy + ring >= h) continue
    let e = 0, mean = 0, sq = 0
    for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) { const d = at(X + rx[i], Y + ry[i], c) - at(X + ox + rx[i], Y + oy + ry[i], c); e += d * d }
    // Phạt mảng có chi tiết lạ bên trong (mụn khác, cạnh môi, tóc)
    for (let i = 0; i < N; i++) { const q = at(X + ox + rx[i] * .5, Y + oy + ry[i] * .5, 1); mean += q; sq += q * q }
    e += (sq / N - (mean / N) ** 2) * N * 2 + dist * 4
    if (e < best) { best = e; bx = ox; by = oy }
  }
  if (best === Infinity) return
  const diff = rx.map((x, i) => [0, 1, 2].map(c => at(X + x, Y + ry[i], c) - at(X + bx + x, Y + by + ry[i], c)))
  for (let y = Math.max(0, Math.floor(Y - ring)); y < Math.min(h, Y + ring); y++) for (let x = Math.max(0, Math.floor(X - ring)); x < Math.min(w, X + ring); x++) {
    const dx = x - X, dy = y - Y, d = Math.hypot(dx, dy)
    if (d >= ring) continue
    const t = Math.min(1, (ring - d) / (r * .4)), k = t * t * (3 - 2 * t)
    let sw = 0; const a = [0, 0, 0]
    for (let i = 0; i < N; i++) { const q = 1 / ((dx - rx[i]) ** 2 + (dy - ry[i]) ** 2 + 1); sw += q; a[0] += diff[i][0] * q; a[1] += diff[i][1] * q; a[2] += diff[i][2] * q }
    const o = (y * w + x) * 4
    for (let c = 0; c < 3; c++) s[o + c] = src[o + c] * (1 - k) + (at(x + bx, y + by, c) + a[c] / sw) * k
  }
  g.putImageData(img, x0, y0)
}
