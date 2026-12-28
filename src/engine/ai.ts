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

export async function analyze(src: HTMLCanvasElement): Promise<Analysis> {
  const [landmarker, segmenter] = await loadModels()
  const k = Math.min(1, 768 / Math.max(src.width, src.height))
  const w = Math.max(2, Math.round(src.width * k)), h = Math.max(2, Math.round(src.height * k)), n = w * h
  const small = document.createElement('canvas'); small.width = w; small.height = h
  const g = small.getContext('2d', { willReadFrequently: true })!
  g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h)

  const faces = landmarker.detect(src).faceLandmarks as Face[]
  const px = g.getImageData(0, 0, w, h).data
  const res = segmenter.segment(small)
  const conf = res.confidenceMasks!
  let seg: Seg | null = null, hasPerson = false
  if (conf.length >= 5 && conf[0].width === w && conf[0].height === h) {
    const guide = new Float32Array(n)
    for (let i = 0; i < n; i++) guide[i] = luma(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) / 255
    const [bg, hair, body, face, cloth] = conf.map(m => m.getAsFloat32Array())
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
    hasPerson = area > n * .01
    const r = Math.max(3, Math.round(Math.max(w, h) / 110))
    const [P, S, H, C] = [guided(guide, person, w, h, r, 4e-4), guided(guide, skin, w, h, r, 1e-3), guided(guide, hair, w, h, r, 1e-3), guided(guide, cloth, w, h, r, 1e-3)]
    const data = new Uint8Array(n * 4)
    for (let i = 0; i < n; i++) { data[i * 4] = P[i] * 255; data[i * 4 + 1] = S[i] * 255; data[i * 4 + 2] = H[i] * 255; data[i * 4 + 3] = C[i] * 255 }
    seg = { data, w, h }
  }
  res.close()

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
    if (m[j + 1] > 160) { lip[0] += l; lip[1]++ }
    if (seg && seg.data[j + 2] > 180) { hr[0] += l; hr[1]++ }
    if (seg && seg.data[j + 3] > 180) { cl[0] += l; cl[1]++ }
  }
  const avgSkin: [number, number, number] = sum[3] > 5 ? [sum[0] / sum[3] / 255, sum[1] / sum[3] / 255, sum[2] / sum[3] / 255] : [.82, .65, .56]
  return { faces, masks, seg, avgSkin, lipLuma: lip[1] ? lip[0] / lip[1] : .4, hairLuma: hr[1] ? hr[0] / hr[1] : .25, clothLuma: cl[1] ? cl[0] / cl[1] : .4, hasPerson }
}
