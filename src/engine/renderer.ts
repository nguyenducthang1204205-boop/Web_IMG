import { HUES, curveSampler, hexRgb, type Edit, type NumKey } from './edit'
import { coverScale, frameSize, layout } from './geometry'
import { bakeLut, lookById, LUT_N } from './looks'
import { buildDisplacement, GRID } from './masks'
import type { Analysis } from './ai'
import * as SH from './shaders'

interface Tex { t: WebGLTexture; f: WebGLFramebuffer; w: number; h: number }
type Uniform = number | number[] | WebGLTexture
const BEAUTY_KEYS: NumKey[] = ['pores', 'acne', 'even', 'whiten', 'rosy', 'shine', 'tone', 'darkCircle', 'eyeBright', 'eyeDetail', 'teeth', 'lip', 'lipGloss', 'blush', 'shadowEye', 'liner', 'brow', 'contour', 'highlight', 'lens', 'hair', 'cloth']
const COLOR_KEYS: NumKey[] = ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'temp', 'tint', 'vibrance', 'saturation', 'clarity', 'dehaze', 'sharpen', 'denoise', 'look']
const WARP_KEYS: NumKey[] = ['slim', 'jaw', 'chin', 'forehead', 'smallFace', 'eyeSize', 'eyeGap', 'noseSlim', 'noseLift', 'mouthSize', 'lipPlump', 'smile']

const hueRgb = (deg: number, amt: number) => {
  const f = (n: number) => { const k = (n + deg / 30) % 12; return .5 - .5 * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }
  const c = [f(0), f(8), f(4)], l = .2126 * c[0] + .7152 * c[1] + .0722 * c[2]
  return c.map(x => (x - l) * amt / 100)
}

/** Dây chuyền WebGL2. Mỗi chặng nhớ khoá đầu vào và chỉ chạy lại khi khoá đổi. */
export class Renderer {
  readonly gl: WebGL2RenderingContext
  disp = new Float32Array(GRID * GRID * 2)
  private progs = new Map<string, { p: WebGLProgram; u: Map<string, WebGLUniformLocation | null> }>()
  private targets = new Map<string, Tex>()
  private keys = new Map<string, string>()
  private src: WebGLTexture; private orig: WebGLTexture; private seg: WebGLTexture; private dispT: WebGLTexture; private curveT: WebGLTexture; private lutT: WebGLTexture; private bgT: WebGLTexture
  private masks: WebGLTexture[]
  private w = 1; private h = 1; private version = 0; private an: Analysis | null = null
  private bgAspect = 1; private bgId = ''
  private images: Map<string, ImageBitmap>

  constructor(readonly canvas: HTMLCanvasElement, images: Map<string, ImageBitmap>) {
    this.images = images
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, powerPreference: 'high-performance' })
    if (!gl) throw new Error('Trình duyệt này chưa bật WebGL2. Hãy cập nhật Chrome, Edge, Safari hoặc Firefox bản mới.')
    this.gl = gl
    // Kết xuất nửa-dấu-phẩy-động giúp các chặng làm mờ không bị vằn
    this.half = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float')
    gl.bindVertexArray(gl.createVertexArray())
    const t = () => { const x = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, x); this.params(gl.TEXTURE_2D); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return x }
    this.src = t(); this.orig = t(); this.seg = t(); this.dispT = t(); this.curveT = t(); this.bgT = t(); this.masks = [t(), t(), t(), t()]
    this.lutT = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_3D, this.lutT); this.params(gl.TEXTURE_3D); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE)
  }
  private half: boolean

  private params(target: number) {
    const gl = this.gl
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }
  private upload(t: WebGLTexture, s: TexImageSource) {
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s)
  }
  setSource(c: HTMLCanvasElement) { this.upload(this.src, c); this.w = c.width; this.h = c.height; this.version++ }
  setOriginal(c: HTMLCanvasElement) { this.upload(this.orig, c) }
  setAnalysis(a: Analysis | null) {
    this.an = a; this.version++
    if (!a) return
    a.masks.forEach((m, i) => this.upload(this.masks[i], m))
    if (a.seg) { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.seg); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, a.seg.w, a.seg.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, a.seg.data) }
  }

  private prog(name: string, fs: string) {
    let e = this.progs.get(name)
    if (e) return e
    const gl = this.gl, p = gl.createProgram()!
    for (const [type, code] of [[gl.VERTEX_SHADER, SH.VS], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!; gl.shaderSource(s, code); gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`Shader ${name}: ${gl.getShaderInfoLog(s)}`)
      gl.attachShader(p, s)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Shader ${name}: ${gl.getProgramInfoLog(p)}`)
    e = { p, u: new Map() }; this.progs.set(name, e)
    return e
  }
  private target(name: string, w: number, h: number, float = false): Tex {
    const gl = this.gl; w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h))
    const old = this.targets.get(name)
    if (old && old.w === w && old.h === h) return old
    if (old) { gl.deleteTexture(old.t); gl.deleteFramebuffer(old.f) }
    const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); this.params(gl.TEXTURE_2D)
    float &&= this.half
    gl.texStorage2D(gl.TEXTURE_2D, 1, float ? gl.RGBA16F : gl.RGBA8, w, h)
    const f = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
    const n = { t, f, w, h }; this.targets.set(name, n)
    return n
  }
  private draw(name: string, fs: string, out: Tex | null, u: Record<string, Uniform>) {
    const gl = this.gl, { p, u: loc } = this.prog(name, fs)
    gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, out?.f ?? null)
    gl.viewport(0, 0, out?.w ?? this.canvas.width, out?.h ?? this.canvas.height)
    let unit = 0
    for (const [k, v] of Object.entries(u)) {
      if (!loc.has(k)) loc.set(k, gl.getUniformLocation(p, k))
      const l = loc.get(k)!
      if (l === null) continue
      if (typeof v === 'number') gl.uniform1f(l, v)
      else if (Array.isArray(v)) v.length === 2 ? gl.uniform2fv(l, v) : v.length === 4 ? gl.uniform4fv(l, v) : gl.uniform3fv(l, v)
      else { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(v === this.lutT ? gl.TEXTURE_3D : gl.TEXTURE_2D, v); gl.uniform1i(l, unit++) }
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE0)
  }
  private stale(stage: string, key: string) { if (this.keys.get(stage) === key) return false; this.keys.set(stage, key); return true }
  private gauss(name: string, src: WebGLTexture, w: number, h: number, radius: number, float = true) {
    const a = this.target(name + 'A', w, h, float), b = this.target(name, w, h, float)
    this.draw('gauss', SH.GAUSS, a, { src, dir: [radius / 9 / this.w, 0] })
    this.draw('gauss', SH.GAUSS, b, { src: a.t, dir: [0, radius / 9 / this.h] })
    return b.t
  }

  render(e: Edit, opt: { ignoreCrop?: boolean; original?: boolean } = {}) {
    const gl = this.gl, { w, h, an } = this
    if (gl.isContextLost()) return
    const L = layout(w, h, e, opt.ignoreCrop)
    if (this.canvas.width !== L.outW || this.canvas.height !== L.outH) { this.canvas.width = L.outW; this.canvas.height = L.outH }
    let out = opt.original ? this.orig : this.src, glowT = out
    if (!opt.original) {
      const n = (k: NumKey) => e.v[k] / 100
      // 1. Nắn hình
      const kWarp = JSON.stringify([this.version, WARP_KEYS.map(k => e.v[k]), e.pushes])
      const warped = this.target('warp', w, h)
      if (this.stale('warp', kWarp)) {
        this.disp = buildDisplacement(an?.faces ?? [], e.pushes, w, h, e.v) as Float32Array<ArrayBuffer>
        gl.bindTexture(gl.TEXTURE_2D, this.dispT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, GRID, GRID, 0, gl.RG, gl.FLOAT, this.disp)
        this.draw('warp', SH.WARP, warped, { src: this.src, disp: this.dispT })
      }
      out = warped.t; let key = kWarp
      // 2. Làm đẹp
      const active = an && (e.v.smooth || BEAUTY_KEYS.some(k => k !== 'pores' && k !== 'lipGloss' && e.v[k]))
      if (active) {
        const k = Math.min(1, 1200 / Math.max(w, h)), sw = w * k, sh = h * k
        const f = an.faces[0]
        const face = f ? Math.max(...an.faces.map(f => Math.hypot((f[454].x - f[234].x) * w, (f[454].y - f[234].y) * h))) : Math.min(w, h) * .3
        if (this.stale('smooth', key)) {
          const R = Math.max(4 / k, face * .05), sq = this.target('gfSq', sw, sh, true), ab = this.target('gfAb', sw, sh, true)
          this.draw('gfSq', SH.GF_SQ, sq, { src: warped.t })
          this.draw('gfAb', SH.GF_AB, ab, { src: this.gauss('gfMean', sq.t, sw, sh, R), eps: .0032 })
          this.draw('gfOut', SH.GF_OUT, this.target('soft', sw, sh, true), { src: warped.t, ab: this.gauss('gfAbS', ab.t, sw, sh, R) })
          this.gauss('fine', warped.t, sw, sh, Math.max(1.6 / k, face * .011))
        }
        const c = e.color, kB = key + JSON.stringify([e.v.smooth, BEAUTY_KEYS.map(k => e.v[k]), c, e.clothPick])
        const t = this.target('beauty', w, h)
        if (this.stale('beauty', kB)) {
          const u: Record<string, Uniform> = Object.fromEntries(BEAUTY_KEYS.map(k => [k, n(k)]))
          this.draw('beauty', SH.BEAUTY, t, {
            ...u, smooth_: n('smooth'), src: warped.t, disp: this.dispT, smoothT: this.targets.get('soft')!.t, fineT: this.targets.get('fine')!.t,
            seg: this.seg, m1: this.masks[0], m2: this.masks[1], m3: this.masks[2], m4: this.masks[3], hasSeg: an.seg ? 1 : 0,
            lipLuma: an.lipLuma, hairLuma: an.hairLuma, clothLuma: e.clothPick ? .2126 * e.clothPick[0] + .7152 * e.clothPick[1] + .0722 * e.clothPick[2] : an.clothLuma, usePick: e.clothPick ? 1 : 0, clothPick: e.clothPick ?? [0, 0, 0], avgSkin: an.avgSkin,
            cLip: hexRgb(c.lip), cBlush: hexRgb(c.blush), cShadow: hexRgb(c.shadowEye), cLens: hexRgb(c.lens), cHair: hexRgb(c.hair), cCloth: hexRgb(c.cloth), cTone: hexRgb(c.tone),
          })
        }
        out = t.t; key = kB
      }
      // 3. Nền
      if (an?.seg && an.hasPerson && (e.bg.kind !== 'none' || e.v.bgBlur || e.v.bgDim)) {
        const kG = key + JSON.stringify([e.bg, e.v.bgBlur, e.v.bgDim, e.v.bgFeather]), t = this.target('bg', w, h)
        if (this.stale('bg', kG)) {
          const q = Math.min(1, 900 / Math.max(w, h)), pre = this.target('bgPre', w * q, h * q, true), b1 = this.target('bk1', w * q, h * q, true), b2 = this.target('bk2', w * q, h * q, true)
          if (e.bg.kind === 'none' && e.v.bgBlur) {
            const R = n('bgBlur') * .045 * Math.max(w, h)
            this.draw('bgpre', SH.BG_PRE, pre, { src: out, seg: this.seg, disp: this.dispT })
            this.draw('bokeh', SH.BOKEH, b1, { src: pre.t, rad: [R / w, R / h] })
            this.draw('bokeh', SH.BOKEH, b2, { src: b1.t, rad: [R * .32 / w, R * .32 / h] })
          }
          const bg = e.bg, img = bg.kind === 'image' ? this.images.get(bg.id) : undefined
          if (bg.kind === 'image' && img && this.bgId !== bg.id) { this.upload(this.bgT, img); this.bgAspect = img.width / img.height; this.bgId = bg.id }
          const mode = bg.kind === 'transparent' ? 1 : bg.kind === 'color' ? 2 : img ? 3 : 0
          const fq = q * .4, edge = this.target('fgPre', w * fq, h * fq, true); if (mode) this.draw('fgpre', SH.FG_PRE, edge, { src: out, seg: this.seg, disp: this.dispT })
          const fgT = mode ? this.gauss('fg', edge.t, w * fq, h * fq, Math.max(w, h) * .012) : edge.t
          this.draw('bg', SH.BG, t, { fgT, src: out, seg: this.seg, disp: this.dispT, blurT: b2.t, img: this.bgT, mode, blur: mode ? 0 : n('bgBlur'), dim: n('bgDim'), feather: n('bgFeather'), imgAspect: this.bgAspect, aspect: w / h, a: bg.kind === 'color' ? hexRgb(bg.a) : [0, 0, 0], b: bg.kind === 'color' ? hexRgb(bg.b) : [0, 0, 0] })
        }
        out = t.t; key = kG
      }
      // 4. Màu
      const long = Math.max(w, h), bk = Math.min(1, 480 / long)
      if (this.stale('local', key)) this.gauss('local', out, w * bk, h * bk, long * .03)
      if (this.stale('curve', JSON.stringify(e.curves))) {
        const m = curveSampler(e.curves.rgb), ch = [e.curves.r, e.curves.g, e.curves.b].map(curveSampler), d = new Uint8Array(1024)
        for (let i = 0; i < 256; i++) { for (let c = 0; c < 3; c++) d[i * 4 + c] = Math.round(Math.min(1, Math.max(0, ch[c](m(i / 255)))) * 255); d[i * 4 + 3] = 255 }
        gl.bindTexture(gl.TEXTURE_2D, this.curveT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, d)
      }
      if (this.stale('lut', e.lookId)) {
        gl.bindTexture(gl.TEXTURE_3D, this.lutT); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, LUT_N, LUT_N, LUT_N, 0, gl.RGBA, gl.FLOAT, bakeLut(lookById(e.lookId)))
      }
      const g = ['Shadow', 'Mid', 'High'].map(k => hueRgb(e.v[`grade${k}Hue` as NumKey], e.v[`grade${k}` as NumKey]))
      const kC = key + JSON.stringify([COLOR_KEYS.map(k => e.v[k]), e.v.texture, e.hsl, g, e.curves, e.lookId]), t = this.target('color', w, h)
      if (this.stale('color', kC)) {
        const u: Record<string, Uniform> = Object.fromEntries(COLOR_KEYS.map(k => [k, n(k)])), hs = HUES.flatMap(k => e.hsl[k].map(x => x / 100))
        HUES.forEach((_, i) => { u[`hsl[${i}]`] = hs.slice(i * 3, i * 3 + 3) })
        this.draw('color', SH.COLOR, t, { ...u, texture_: n('texture'), src: out, blurT: this.targets.get('local')!.t, curve: this.curveT, lut: this.lutT, px: [Math.max(1, long / 2400) / w, Math.max(1, long / 2400) / h], useHsl: hs.some(Boolean) ? 1 : 0, gS: g[0], gM: g[1], gH: g[2] })
      }
      out = t.t
      if (e.v.glow && this.stale('glow', kC)) this.gauss('glow', out, w * bk, h * bk, long * .045)
      glowT = this.targets.get('glow')?.t ?? out
    }
    // 5. Khung hình và hiệu ứng
    const [fw, fh] = frameSize(w, h, e.rot), c = opt.ignoreCrop ? { x: 0, y: 0, w: 1, h: 1 } : e.crop, fx = opt.original ? 0 : .01
    this.draw('final', SH.FINAL, null, {
      src: out, blurT: glowT, frame: [fw, fh], outSize: [L.outW, L.outH], rect: [L.imgX, L.imgY, L.imgW, L.imgH], crop: [c.x, c.y, c.w, c.h],
      frameColor: hexRgb(e.color.frame), rot: e.rot, angle: e.v.angle * Math.PI / 180, scale: coverScale(fw, fh, e.v.angle), flip: [e.flipH ? -1 : 1, e.flipV ? -1 : 1],
      pers: [e.v.persH * .0035, e.v.persV * .0035], corner: opt.ignoreCrop ? 0 : e.v.corner / 100 * Math.min(L.imgW, L.imgH) * .5,
      glow: e.v.glow * fx, grain: e.v.grain * fx, vignette: e.v.vignette * fx, leak: e.v.leak * fx, aberration: e.v.aberration * fx, grainScale: Math.max(1, Math.max(L.imgW, L.imgH) / 1100),
    })
  }
  dispose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext() }
}
