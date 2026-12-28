import type { FaceLandmarker, ImageSegmenter } from '@mediapipe/tasks-vision'
import { asset } from './asset'
import { buildMasks, type Face } from './masks'
import { box, guided } from './guided'

export interface Seg { data: Uint8Array; w: number; h: number }
export interface Analysis {
  faces: Face[]; masks: HTMLCanvasElement[]; seg: Seg | null
  avgSkin: [number, number, number]; lipLuma: number; hairLuma: number; clothLuma: number; hasPerson: boolean
}

let models: Promise<[FaceLandmarker, ImageSegmenter]> | null = null
export function loadModels() {
  models ??= (async () => {
    const { FilesetResolver, FaceLandmarker, ImageSegmenter } = await import('@mediapipe/tasks-vision')
    const files = await FilesetResolver.forVisionTasks(asset('wasm'))
    // CPU: tránh lỗi lẫn nhãn vùng của mô hình này trên GPU iOS Safari
    return Promise.all([
      FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: asset('models/face_landmarker.task'), delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 6, minFaceDetectionConfidence: .4 }),
      ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetPath: asset('models/selfie_multiclass.tflite'), delegate: 'CPU' }, runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true }),
    ])
  })()
  models.catch(() => { models = null })
  return models
}

/** Đánh dấu vùng nền bị người bao kín (không nối ra mép ảnh). */
function enclosed(person: Float32Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h), stack: number[] = []
  for (let i = 0; i < out.length; i++) out[i] = person[i] < .85 ? 1 : 0
  const visit = (i: number) => { if (out[i] && person[i] < .5) { out[i] = 0; stack.push(i) } }
  for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1) }
  while (stack.length) { const i = stack.pop()!, x = i % w; if (x) visit(i - 1); if (x < w - 1) visit(i + 1); if (i >= w) visit(i - w); if (i < w * (h - 1)) visit(i + w) }
  return out
}

const luma = (r: number, g: number, b: number) => .2126 * r + .7152 * g + .0722 * b

interface Rect { x: number; y: number; w: number; h: number }
const crop = (src: HTMLCanvasElement, r: Rect, w: number, h: number) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, w, h); return c
}
/** Các ô vuông gối nhau một nửa, phủ kín vùng b. */
function tiles(b: Rect, side: number, W: number, H: number): Rect[] {
  const s = Math.min(side, W, H), line = (from: number, len: number, max: number) => {
    const count = Math.max(1, Math.ceil((len - s) / (s / 2)) + 1), a = Math.max(0, Math.min(max - s, len < s ? from + (len - s) / 2 : from)), z = Math.max(a, Math.min(max - s, from + len - s))
    return Array.from({ length: count }, (_, i) => count === 1 ? a : a + (z - a) * i / (count - 1))
  }
  return line(b.y, b.h, H).flatMap(y => line(b.x, b.w, W).map(x => ({ x, y, w: s, h: s })))
}
/** Người đứng xa, ảnh nhóm: mặt quá nhỏ so với khung nên AI bỏ sót. Phóng vào từng ô quanh vùng có người rồi ghép lại. */
async function lookCloser(landmarker: FaceLandmarker, segmenter: ImageSegmenter, src: HTMLCanvasElement, rough: Float32Array[], w: number, h: number) {
  const W = src.width, H = src.height, bg = rough[0]; let x0 = w, y0 = h, x1 = -1, y1 = -1, area = 0
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (bg[i] < .5) { area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (area < w * h * .003 || area > w * h * .75) return null
  const pad = (y1 - y0) * .08, b: Rect = { x: Math.max(0, (x0 - pad) * W / w), y: Math.max(0, (y0 - pad) * H / h), w: 0, h: 0 }
  b.w = Math.min(W, (x1 + pad) * W / w) - b.x; b.h = Math.min(H, (y1 + pad) * H / h) - b.y
  let side = Math.max(160, Math.min(b.h, Math.max(b.w, b.h * .5)) * .56); while (tiles(b, side, W, H).length > 24) side *= 1.2
  const faces: Face[] = []
  // Nghỉ một nhịp giữa các ô để trang không đứng hình
  const breathe = () => new Promise(ok => setTimeout(ok))
  for (const t of tiles(b, side, W, H)) { await breathe(); for (const f of landmarker.detect(crop(src, t, 640, 640)).faceLandmarks) {
    const F = f.map(p => ({ x: (t.x + p.x * t.w) / W, y: (t.y + p.y * t.h) / H })), size = Math.hypot((F[10].x - F[152].x) * W, (F[10].y - F[152].y) * H), c = F[1]
    const seen = faces.some(o => Math.hypot((o[1].x - c.x) * W, (o[1].y - c.y) * H) < size * .6), i = Math.min(h - 1, c.y * h | 0) * w + Math.min(w - 1, c.x * w | 0)
    if (!seen && size < side * .8 && bg[i] < .7) faces.push(F)
  } }
  if (!faces.length) return null
  // Mặt nạ mịn hơn: trung bình có trọng số của hai cỡ ô, mép ô mờ dần để không lộ đường ghép
  const k = Math.min(1, 1280 / Math.max(W, H)), fw = Math.round(W * k), fh = Math.round(H * k), sum = rough.map(() => new Float32Array(fw * fh)), wt = new Float32Array(fw * fh), N = 384
  for (const t of [...tiles(b, side, W, H), ...tiles(b, side * 1.7, W, H)]) {
    await breathe(); const res = segmenter.segment(crop(src, t, N, N)), m = res.confidenceMasks!.map(c => c.getAsFloat32Array()), q = t.w * k / N
    for (let y = Math.ceil(t.y * k); y < Math.min(fh, (t.y + t.h) * k); y++) for (let x = Math.ceil(t.x * k); x < Math.min(fw, (t.x + t.w) * k); x++) {
      const u = Math.min(N - 1.01, Math.max(0, (x + .5 - t.x * k) / q - .5)), v = Math.min(N - 1.01, Math.max(0, (y + .5 - t.y * k) / q - .5)), a = u | 0, c = v | 0, du = u - a, dv = v - c, j = c * N + a, i = y * fw + x
      // Mép ô trùng mép ảnh thì không cần mờ
      const edge = Math.min(t.x < 1 ? N : u, t.y < 1 ? N : v, t.x + t.w > W - 1 ? N : N - u, t.y + t.h > H - 1 ? N : N - v), e = Math.min(1, edge / (N * .22)) ** 2 + 1e-4
      for (let z = 0; z < sum.length; z++) { const M = m[z]; sum[z][i] += e * ((M[j] * (1 - du) + M[j + 1] * du) * (1 - dv) + (M[j + N] * (1 - du) + M[j + N + 1] * du) * dv) }
      wt[i] += e
    }
    res.close()
  }
  for (let y = 0, i = 0; y < fh; y++) for (let x = 0; x < fw; x++, i++) if (wt[i]) for (const s of sum) s[i] /= wt[i]; else sum[0][i] = 1
  return { faces, conf: sum, w: fw, h: fh }
}

export async function analyze(src: HTMLCanvasElement): Promise<Analysis> {
  const [landmarker, segmenter] = await loadModels()
  const k = Math.min(1, 768 / Math.max(src.width, src.height))
  let w = Math.max(2, Math.round(src.width * k)), h = Math.max(2, Math.round(src.height * k))
  const all = { x: 0, y: 0, w: src.width, h: src.height }; let small = crop(src, all, w, h)

  let faces = landmarker.detect(src).faceLandmarks as Face[]
  const res = segmenter.segment(small)
  const fits = res.confidenceMasks!.length >= 5 && res.confidenceMasks![0].width === w && res.confidenceMasks![0].height === h
  let conf = fits ? res.confidenceMasks!.map(m => m.getAsFloat32Array()) : []; res.close()
  const near = fits && !faces.some(f => Math.hypot((f[10].x - f[152].x) * src.width, (f[10].y - f[152].y) * src.height) > src.height * .16) ? await lookCloser(landmarker, segmenter, src, conf, w, h) : null
  if (near && near.faces.length >= faces.length && near.faces.length) { ({ faces, conf, w, h } = near); small = crop(src, all, w, h) }
  const n = w * h, px = small.getContext('2d')!.getImageData(0, 0, w, h).data
  let seg: Seg | null = null, hasPerson = false
  if (fits) {
    const guide = new Float32Array(n)
    for (let i = 0; i < n; i++) guide[i] = luma(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) / 255
    const [bg, hair, body, face, cloth] = conf
    const person = new Float32Array(n), skin = new Float32Array(n)
    let area = 0
    for (let i = 0; i < n; i++) { person[i] = 1 - bg[i]; skin[i] = Math.min(1, body[i] + face[i]); if (person[i] > .5) area++ }
    // Vá lốm đốm: điểm AI phân vân giữa da và áo, nằm cạnh vùng da và cùng sắc da thì tính là da
    let cr = 0, cb = 0, cn = 0
    const chroma = (i: number) => { const j = i * 4, s = px[j] + px[j + 1] + px[j + 2] + 1; return [px[j] / s, px[j + 2] / s] as const }
    for (let i = 0; i < n; i++) if (skin[i] > .85) { const [a, b] = chroma(i); cr += a; cb += b; cn++ }
    if (cn > 50) {
      cr /= cn; cb /= cn
      const near = box(skin, w, h, Math.round(Math.max(w, h) / 24))
      // Màu da cục bộ: nền bị kẹp giữa vùng da mà giống hệt da quanh nó thì là da bị AI bỏ sót
      const R = Math.round(Math.max(w, h) / 24), ws = box(skin, w, h, R)
      const local = [0, 1, 2].map(c => { const t = new Float32Array(n); for (let i = 0; i < n; i++) t[i] = px[i * 4 + c] / 255 * skin[i]; return box(t, w, h, R) })
      const hole = enclosed(person, w, h)
      for (let i = 0; i < n; i++) if (skin[i] < .85 && (cloth[i] > .1 || hole[i]) && near[i] > .25) {
        const [a, b] = chroma(i)
        const like = hole[i] ? Math.exp(-local.reduce((s, m, c) => s + (px[i * 4 + c] / 255 - m[i] / ws[i]) ** 2, 0) / .05) : Math.exp(-((a - cr) ** 2 + (b - cb) ** 2) / 4e-4)
        skin[i] = Math.max(skin[i], (skin[i] + (hole[i] ? 1 - skin[i] : cloth[i])) * like * Math.min(1, (near[i] - .25) * 4))
        if (hole[i]) person[i] = Math.max(person[i], skin[i])
      }
    }
    hasPerson = area > n * .01 || faces.length > 0
    const r = Math.max(3, Math.round(Math.max(w, h) / 110))
    const [P, S, H, C] = [guided(guide, person, w, h, r, 4e-4), guided(guide, skin, w, h, r, 1e-3), guided(guide, hair, w, h, r, 1e-3), guided(guide, cloth, w, h, r, 1e-3)]
    // Trung bình nhiều ô làm phần lõi hơi non; kéo lại cho đặc
    if (near && conf === near.conf) for (let i = 0; i < n; i++) P[i] = Math.min(1, Math.max(0, (P[i] - .1) / .72))
    const data = new Uint8Array(n * 4)
    for (let i = 0; i < n; i++) { data[i * 4] = P[i] * 255; data[i * 4 + 1] = S[i] * 255; data[i * 4 + 2] = H[i] * 255; data[i * 4 + 3] = C[i] * 255 }
    seg = { data, w, h }
  }

  const masks = buildMasks(faces, src.width, src.height)
  // Màu da, môi, tóc trung bình làm mốc cho các phép làm đẹp
  const mc = document.createElement('canvas'); mc.width = w; mc.height = h
  const mg = mc.getContext('2d', { willReadFrequently: true })!; mg.drawImage(masks[0], 0, 0, w, h)
  const m = mg.getImageData(0, 0, w, h).data
  const sum = [0, 0, 0, 0], lip = [0, 0], hr = [0, 0], cl = [0, 0]
  for (let i = 0; i < n; i++) {
    const j = i * 4, l = luma(px[j], px[j + 1], px[j + 2]) / 255
    const s = faces.length ? m[j] / 255 * (seg ? seg.data[j + 1] / 255 : 1) : seg ? seg.data[j + 1] / 255 : 0
    // Bỏ vùng quá tối (bóng đổ) để mốc phản ánh da thật
    if (s > .6 && l > .16) { const t = s * l; sum[0] += px[j] * t; sum[1] += px[j + 1] * t; sum[2] += px[j + 2] * t; sum[3] += t }
    if (m[j + 1] > 110) { lip[0] += l; lip[1]++ }
    if (seg && seg.data[j + 2] > 180) { hr[0] += l; hr[1]++ }
    if (seg && seg.data[j + 3] > 180) { cl[0] += l; cl[1]++ }
  }
  const avgSkin: [number, number, number] = sum[3] > 5 ? [sum[0] / sum[3] / 255, sum[1] / sum[3] / 255, sum[2] / sum[3] / 255] : [.82, .65, .56]
  return { faces, masks, seg, avgSkin, lipLuma: lip[1] ? lip[0] / lip[1] : .4, hairLuma: hr[1] ? hr[0] / hr[1] : .25, clothLuma: cl[1] ? cl[0] / cl[1] : .4, hasPerson }
}
