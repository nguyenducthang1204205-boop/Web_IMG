/** Lọc trung bình hộp bằng tổng trượt, O(n) với mọi bán kính. */
export function box(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    let s = 0, n = 0; const o = y * w
    for (let x = 0; x < Math.min(r, w); x++) { s += src[o + x]; n++ }
    for (let x = 0; x < w; x++) {
      if (x + r < w) { s += src[o + x + r]; n++ }
      if (x - r - 1 >= 0) { s -= src[o + x - r - 1]; n-- }
      tmp[o + x] = s / n
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0, n = 0
    for (let y = 0; y < Math.min(r, h); y++) { s += tmp[y * w + x]; n++ }
    for (let y = 0; y < h; y++) {
      if (y + r < h) { s += tmp[(y + r) * w + x]; n++ }
      if (y - r - 1 >= 0) { s -= tmp[(y - r - 1) * w + x]; n-- }
      out[y * w + x] = s / n
    }
  }
  return out
}

/** Guided filter: bám mặt nạ thô của AI vào cạnh thật của ảnh (tóc, vai, viền mặt). */
export function guided(guide: Float32Array, mask: Float32Array, w: number, h: number, r: number, eps: number): Float32Array {
  const n = w * h, ip = new Float32Array(n), ii = new Float32Array(n)
  for (let i = 0; i < n; i++) { ip[i] = guide[i] * mask[i]; ii[i] = guide[i] * guide[i] }
  const mi = box(guide, w, h, r), mp = box(mask, w, h, r), mip = box(ip, w, h, r), mii = box(ii, w, h, r)
  const a = new Float32Array(n), b = new Float32Array(n)
  for (let i = 0; i < n; i++) { a[i] = (mip[i] - mi[i] * mp[i]) / (mii[i] - mi[i] * mi[i] + eps); b[i] = mp[i] - a[i] * mi[i] }
  const ma = box(a, w, h, r), mb = box(b, w, h, r)
  for (let i = 0; i < n; i++) a[i] = Math.min(1, Math.max(0, ma[i] * guide[i] + mb[i]))
  return a
}
