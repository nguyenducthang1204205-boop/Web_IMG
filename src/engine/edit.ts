/** Toàn bộ trạng thái chỉnh sửa. Bất biến: mỗi thay đổi tạo object mới, nhờ vậy hoàn tác chỉ là đổi con trỏ. */
export const HUES = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'pink'] as const
export type Hue = (typeof HUES)[number]

const base = {
  // Da
  smooth: 0, pores: 45, acne: 0, even: 0, whiten: 0, rosy: 0, shine: 0, tone: 0,
  // Mắt, răng
  darkCircle: 0, eyeBright: 0, eyeDetail: 0, teeth: 0,
  // Trang điểm
  lip: 0, lipGloss: 20, blush: 0, shadowEye: 0, liner: 0, brow: 0, contour: 0, highlight: 0, lens: 0, hair: 0, cloth: 0,
  // Dáng mặt
  slim: 0, jaw: 0, chin: 0, forehead: 0, smallFace: 0, eyeSize: 0, eyeGap: 0, noseSlim: 0, noseLift: 0, mouthSize: 0, lipPlump: 0, smile: 0,
  // Ánh sáng, màu
  exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0,
  temp: 0, tint: 0, vibrance: 0, saturation: 0,
  clarity: 0, texture: 0, dehaze: 0, sharpen: 0, denoise: 0,
  gradeShadowHue: 220, gradeShadow: 0, gradeMidHue: 30, gradeMid: 0, gradeHighHue: 45, gradeHigh: 0,
  // Bộ màu, hiệu ứng
  look: 100, glow: 0, grain: 0, vignette: 0, leak: 0, aberration: 0,
  // Nền
  bgBlur: 0, bgDim: 0, bgFeather: 0,
  // Khung hình
  angle: 0, persV: 0, persH: 0, frame: 0, corner: 0,
}
export type NumKey = keyof typeof base
export type Point = [number, number]
export type Curves = { rgb: Point[]; r: Point[]; g: Point[]; b: Point[] }
export type Background =
  | { kind: 'none' }
  | { kind: 'transparent' }
  | { kind: 'color'; a: string; b: string }
  | { kind: 'image'; id: string }
export interface Heal { x: number; y: number; r: number }
/** Mảnh vá do AI vẽ, toạ độ 0..1 theo ảnh gốc; id trỏ tới ảnh trong kho. */
export interface Patch { id: string; x: number; y: number; w: number; h: number }
/** Một nét đẩy: toạ độ theo bề rộng ảnh gốc (trục y cũng chia cho bề rộng). */
export interface Push { x: number; y: number; dx: number; dy: number; r: number }
export interface TextItem {
  id: string; text: string; x: number; y: number; size: number; color: string
  font: string; weight: number; style: 'plain' | 'shadow' | 'outline' | 'box'
}
export interface Edit {
  v: Record<NumKey, number>
  hsl: Record<Hue, [number, number, number]>
  color: { lip: string; blush: string; shadowEye: string; lens: string; hair: string; cloth: string; tone: string; frame: string }
  curves: Curves
  lookId: string
  bg: Background
  rot: 0 | 1 | 2 | 3
  flipH: boolean
  flipV: boolean
  crop: { x: number; y: number; w: number; h: number }
  heals: (Heal | Patch)[]
  /** Ảnh nền đã làm nét; null là ảnh gốc. */
  base: string | null
  /** Màu vải người dùng chạm chọn; null là đổi mọi quần áo. */
  clothPick: [number, number, number] | null
  pushes: Push[]
  texts: TextItem[]
}

export const DEFAULT_V: Record<NumKey, number> = base
const line = (): Point[] => [[0, 0], [1, 1]]
export const FULL_CROP = { x: 0, y: 0, w: 1, h: 1 }

export function defaultEdit(): Edit {
  return {
    v: { ...base },
    hsl: Object.fromEntries(HUES.map(h => [h, [0, 0, 0]])) as unknown as Edit['hsl'],
    color: { lip: '#b3243f', blush: '#f0788c', shadowEye: '#a8655a', lens: '#7a5a3a', hair: '#6b3a24', cloth: '#7d1530', tone: '#f3d3c2', frame: '#ffffff' },
    curves: { rgb: line(), r: line(), g: line(), b: line() },
    lookId: 'none', bg: { kind: 'none' }, rot: 0, flipH: false, flipV: false,
    crop: { ...FULL_CROP }, heals: [], base: null, clothPick: null, pushes: [], texts: [],
  }
}

export function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

/** Nội suy bậc ba đơn điệu (Fritsch–Carlson): đường cong không bao giờ vọt quá điểm neo. */
export function curveSampler(pts: Point[]): (x: number) => number {
  const p = [...pts].sort((a, b) => a[0] - b[0])
  const n = p.length
  if (n === 1) return () => p[0][1]
  const d: number[] = [], m: number[] = []
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / Math.max(1e-5, p[i + 1][0] - p[i][0]))
  m.push(d[0])
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]))
  m.push(d[n - 2])
  return x => {
    if (x <= p[0][0]) return p[0][1]
    if (x >= p[n - 1][0]) return p[n - 1][1]
    let i = 0
    while (x > p[i + 1][0]) i++
    const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, t2 = t * t, t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * h * m[i + 1]
  }
}
