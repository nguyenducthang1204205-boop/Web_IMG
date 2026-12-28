/** Bộ màu: mỗi bộ là vài tham số, được nướng thành bảng LUT 3D để chạy trên GPU. */
import { curveSampler, type Point } from './edit'

export interface Look {
  id: string; name: string; group: string
  exp?: number; con?: number; temp?: number; tint?: number; sat?: number; vib?: number
  fade?: number; bw?: number; crush?: number
  sh?: [number, number, number]; hi?: [number, number, number]
  r?: Point[]; g?: Point[]; b?: Point[]
  /** Dịch riêng từng dải màu: [tâm sắc độ, lệch sắc độ, nhân bão hoà, cộng độ sáng] */
  hue?: [number, number, number, number][]
}

export const LOOK_GROUPS = ['Chân dung', 'Hàn & Nhật', 'Film', 'Điện ảnh', 'Du lịch', 'Đồ ăn', 'Đen trắng'] as const

const S = (a: number, b: number): Point[] => [[0, 0], [0.25, 0.25 - a], [0.75, 0.75 + b], [1, 1]]

export const LOOKS: Look[] = [
  { id: 'none', name: 'Gốc', group: '' },
  { id: 'lua', name: 'Lụa', group: 'Chân dung', exp: .1, con: -.05, vib: .06, fade: .03, hi: [.015, .005, 0], hue: [[25, 2, .92, .03]] },
  { id: 'suong', name: 'Sương mai', group: 'Chân dung', exp: .16, con: -.12, sat: -.08, temp: -.05, fade: .06, hue: [[25, 0, .88, .05]] },
  { id: 'dao', name: 'Hoa đào', group: 'Chân dung', exp: .1, tint: .1, con: -.04, hi: [.03, 0, .015], hue: [[25, -5, .95, .03], [120, 0, .7, 0]] },
  { id: 'su', name: 'Da sứ', group: 'Chân dung', exp: .2, con: .02, sat: -.1, temp: -.09, hue: [[30, -3, .78, .07]] },
  { id: 'matong', name: 'Mật ong', group: 'Chân dung', temp: .16, con: .06, vib: .12, sh: [.02, .005, -.015], hue: [[30, 3, 1.05, .02]] },
  { id: 'studio', name: 'Studio', group: 'Chân dung', con: .14, exp: .05, vib: .05, r: S(.01, .02), b: S(-.005, .005) },

  { id: 'seoul', name: 'Seoul', group: 'Hàn & Nhật', exp: .17, con: -.1, temp: -.07, sat: -.1, fade: .05, sh: [-.005, .005, .02], hue: [[25, -2, .85, .05], [110, 25, .6, .04]] },
  { id: 'jeju', name: 'Jeju', group: 'Hàn & Nhật', exp: .12, temp: -.04, sh: [-.02, .012, .025], vib: .08, fade: .04, hue: [[210, -12, .9, .06]] },
  { id: 'cafe', name: 'Quán quen', group: 'Hàn & Nhật', temp: .1, sat: -.14, con: -.04, fade: .07, sh: [.02, .008, -.01] },
  { id: 'tokyo', name: 'Tokyo', group: 'Hàn & Nhật', exp: .08, temp: -.1, tint: -.04, con: .05, sh: [-.02, .01, .03], sat: -.06 },
  { id: 'kyoto', name: 'Kyoto', group: 'Hàn & Nhật', exp: .1, con: -.08, temp: .05, fade: .08, hue: [[110, 18, .7, 0], [5, 4, 1.08, 0]] },
  { id: 'sakura', name: 'Sakura', group: 'Hàn & Nhật', exp: .18, tint: .13, con: -.13, fade: .06, sat: -.04, hi: [.02, -.005, .02] },

  { id: 'kod400', name: 'Vàng 400', group: 'Film', temp: .09, con: .08, vib: .1, fade: .035, sh: [.005, .012, -.005], hi: [.025, .012, -.02], hue: [[110, -14, .8, -.02], [215, -10, .85, 0]] },
  { id: 'port', name: 'Chân dung 160', group: 'Film', exp: .08, con: -.05, temp: .05, sat: -.07, fade: .04, hi: [.02, .008, -.01], hue: [[25, 2, .92, .03]] },
  { id: 'fuji', name: 'Xanh 200', group: 'Film', temp: -.03, tint: -.06, con: .07, fade: .035, sh: [-.012, .015, .008], hue: [[110, 14, .95, 0]] },
  { id: 'slide', name: 'Phim dương bản', group: 'Film', con: .22, sat: .16, crush: .03, hue: [[210, 5, 1.1, -.05]] },
  { id: 'hethan', name: 'Hết hạn', group: 'Film', con: -.12, fade: .13, sat: -.18, tint: .06, sh: [.03, 0, .035], hi: [.025, .02, -.035] },
  { id: 'polaroid', name: 'Lấy liền', group: 'Film', exp: .08, con: -.05, fade: .1, temp: .06, sh: [-.01, .018, .025], hi: [.02, .015, -.025], sat: -.05 },
  { id: 'nineties', name: 'Thập niên 90', group: 'Film', con: .1, temp: .05, sat: .04, fade: .06, sh: [.015, -.005, .025] },

  { id: 'teal', name: 'Cam và lam', group: 'Điện ảnh', con: .14, sh: [-.045, .008, .045], hi: [.045, .012, -.04], hue: [[25, 3, 1.08, 0], [210, -14, .95, -.03]] },
  { id: 'dem', name: 'Phố đêm', group: 'Điện ảnh', con: .16, temp: -.14, sh: [-.02, 0, .055], hi: [.02, 0, .02], sat: .05, hue: [[320, 0, 1.2, 0]] },
  { id: 'samac', name: 'Sa mạc', group: 'Điện ảnh', temp: .22, con: .1, sat: -.08, sh: [.03, .01, -.02], hue: [[210, -20, .6, 0]] },
  { id: 'matrix', name: 'Lục bảo', group: 'Điện ảnh', con: .14, tint: -.14, sat: -.14, sh: [-.02, .03, .008] },
  { id: 'nhat', name: 'Phai trầm', group: 'Điện ảnh', con: .08, sat: -.32, fade: .05, sh: [-.008, .004, .015] },
  { id: 'hoanghon', name: 'Hoàng hôn', group: 'Điện ảnh', temp: .18, tint: .07, con: .06, vib: .15, sh: [.015, -.01, .035], hi: [.04, .01, -.03] },

  { id: 'bien', name: 'Biển xanh', group: 'Du lịch', exp: .08, vib: .22, con: .07, temp: -.05, hue: [[195, -4, 1.15, .02]] },
  { id: 'rung', name: 'Rừng sâu', group: 'Du lịch', con: .1, sat: -.05, temp: .03, sh: [-.01, .012, .005], hue: [[95, 18, .85, -.05]] },
  { id: 'dalat', name: 'Đà Lạt', group: 'Du lịch', exp: .08, con: -.06, temp: -.06, fade: .07, sh: [0, .008, .025], hue: [[100, 15, .75, .02]] },
  { id: 'hoian', name: 'Hội An', group: 'Du lịch', temp: .15, vib: .2, con: .08, hue: [[45, -4, 1.15, .02], [210, -6, .85, 0]] },
  { id: 'nang', name: 'Nắng hè', group: 'Du lịch', exp: .14, temp: .09, vib: .18, con: .04, hi: [.02, .012, -.015] },
  { id: 'tuyet', name: 'Trời trong', group: 'Du lịch', exp: .1, temp: -.11, con: .1, hue: [[210, 0, 1.15, -.03]] },

  { id: 'ngon', name: 'Ngon mắt', group: 'Đồ ăn', exp: .08, temp: .07, con: .1, vib: .24, hue: [[15, 0, 1.12, .01]] },
  { id: 'tuoi', name: 'Tươi giòn', group: 'Đồ ăn', exp: .12, con: .08, vib: .2, hue: [[110, 4, 1.15, .02]] },
  { id: 'banhmi', name: 'Lò nướng', group: 'Đồ ăn', temp: .17, con: .06, vib: .1, sh: [.02, .005, -.01] },
  { id: 'trasua', name: 'Trà sữa', group: 'Đồ ăn', exp: .12, con: -.08, temp: .08, sat: -.12, fade: .05 },

  { id: 'bw', name: 'Bạc', group: 'Đen trắng', bw: 1, con: .08 },
  { id: 'noir', name: 'Noir', group: 'Đen trắng', bw: 1, con: .34, crush: .04 },
  { id: 'bwsoft', name: 'Tro mềm', group: 'Đen trắng', bw: 1, con: -.08, fade: .09, exp: .08 },
  { id: 'sepia', name: 'Ký ức', group: 'Đen trắng', bw: 1, fade: .06, sh: [.03, .012, -.012], hi: [.035, .015, -.035] },
  { id: 'selen', name: 'Selen', group: 'Đen trắng', bw: 1, con: .12, sh: [.012, -.004, .026] },
]

export const lookById = (id: string) => LOOKS.find(l => l.id === id) ?? LOOKS[0]

const clamp = (x: number) => x < 0 ? 0 : x > 1 ? 1 : x
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }

function rgbHsl(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2
  if (d < 1e-6) return [0, 0, l]
  const s = d / Math.max(1e-6, 1 - Math.abs(2 * l - 1))
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}
function hslRgb(h: number, s: number, l: number): [number, number, number] {
  const f = (n: number) => { const k = (n + h / 30 + 24) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }
  return [f(0), f(8), f(4)]
}

/** Trả về hàm tô màu cho một bộ màu. Dựng sẵn đường cong một lần để chạy nhanh trên hàng vạn điểm. */
export function compileLook(k: Look): (r: number, g: number, b: number) => [number, number, number] {
  const cr = k.r && curveSampler(k.r), cg = k.g && curveSampler(k.g), cb = k.b && curveSampler(k.b)
  const { exp = 0, con = 0, temp = 0, tint = 0, sat = 0, vib = 0, fade = 0, bw = 0, crush = 0 } = k
  const gain = 2 ** exp
  const tone = (x: number) => {
    x = clamp(x)
    // Phơi sáng mềm: kéo sáng trung tính mà vẫn giữ điểm trắng
    x = 1 - (1 - x) ** gain
    x = con >= 0 ? x + (x * x * (3 - 2 * x) - x) * con * 2 : x + (0.5 - x) * -con * 0.6
    x = clamp((x - crush) / (1 - crush))
    return fade + x * (1 - fade * 1.35)
  }
  return (r, g, b) => {
    r *= 1 + temp * .32 + tint * .14; g *= 1 - tint * .2 + temp * .03; b *= 1 - temp * .4 + tint * .14
    r = tone(r); g = tone(g); b = tone(b)
    if (cr) r = cr(r); if (cg) g = cg(g); if (cb) b = cb(b)
    let l = .2126 * r + .7152 * g + .0722 * b
    if (bw) { l = .35 * r + .5 * g + .15 * b; r += (l - r) * bw; g += (l - g) * bw; b += (l - b) * bw }
    else {
      if (k.hue) {
        let [h, s, li] = rgbHsl(clamp(r), clamp(g), clamp(b))
        const h0 = h, sw = smooth(.04, .2, s)
        for (const [c, dh, ms, dl] of k.hue) {
          const d = Math.abs(((h0 - c + 540) % 360) - 180), w = (1 - smooth(18, 50, d)) * sw
          h += dh * w; s *= 1 + (ms - 1) * w; li += dl * w * (1 - li)
        }
        ;[r, g, b] = hslRgb((h + 360) % 360, clamp(s), clamp(li))
        l = .2126 * r + .7152 * g + .0722 * b
      }
      const sNow = Math.max(r, g, b) - Math.min(r, g, b)
      const m = (1 + sat) * (1 + vib * (1 - clamp(sNow * 1.4)))
      r = l + (r - l) * m; g = l + (g - l) * m; b = l + (b - l) * m
    }
    if (k.sh) { const w = 1 - smooth(0, .6, l); r += k.sh[0] * w; g += k.sh[1] * w; b += k.sh[2] * w }
    if (k.hi) { const w = smooth(.35, 1, l); r += k.hi[0] * w; g += k.hi[1] * w; b += k.hi[2] * w }
    return [clamp(r), clamp(g), clamp(b)]
  }
}

export const LUT_N = 33
export function bakeLut(k: Look): Float32Array {
  const f = compileLook(k), n = LUT_N, out = new Float32Array(n * n * n * 4)
  let i = 0
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
    const c = k.id === 'none' ? [r / (n - 1), g / (n - 1), b / (n - 1)] : f(r / (n - 1), g / (n - 1), b / (n - 1))
    out[i++] = c[0]; out[i++] = c[1]; out[i++] = c[2]; out[i++] = 1
  }
  return out
}
