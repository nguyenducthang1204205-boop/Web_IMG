import { create } from 'zustand'
import { analyze, type Analysis } from './engine/ai'
import { DEFAULT_V, defaultEdit, FULL_CROP, type Edit, type NumKey } from './engine/edit'
import { layout } from './engine/geometry'
import { healSpot } from './engine/heal'
import { Cancelled, cancelMl } from './engine/ml'
import { enhance, findScratches, removeArea } from './engine/retouch'
import { drawTexts } from './engine/overlays'
import { Renderer } from './engine/renderer'
import { clearDraft, saveDraft, type Draft } from './storage'

export type Tool = 'quick' | 'skin' | 'makeup' | 'shape' | 'looks' | 'adjust' | 'bg' | 'crop' | 'touch' | 'effects' | 'text' | 'restore'
type AiState = 'idle' | 'running' | 'ready' | 'none' | 'error'

interface State {
  open: boolean; loading: boolean; error: string; name: string
  edit: Edit; committed: Edit; past: Edit[]; future: Edit[]
  tool: Tool; ai: AiState; faces: number; hasPerson: boolean
  compare: 'off' | 'hold' | 'split'
  brush: 'erase' | 'heal' | 'push'; maskMode: 'add' | 'cut'; maskV: number; hasMask: boolean
  picking: boolean
  makeup: 'lip' | 'cheek' | 'eye' | 'lens' | 'hair' | 'cloth'
  busy: { label: string; value: number } | null
 ; brushSize: number; pushPower: number
  ratio: number | null; textSel: string | null; rendered: number
  toast: string
}
export const useStore = create<State>(() => ({
  open: false, loading: false, error: '', name: '',
  edit: defaultEdit(), committed: defaultEdit(), past: [], future: [],
  tool: 'quick', ai: 'idle', faces: 0, hasPerson: false,
  compare: 'off', brush: 'erase', maskMode: 'add', maskV: 0, hasMask: false, picking: false, makeup: 'lip', busy: null, brushSize: 26, pushPower: 60, ratio: null, textSel: null, rendered: 0, toast: '',
}))
const { getState: get, setState: set } = useStore

const MAX_SIDE = 4096, PREVIEW = 1600
export const images = new Map<string, ImageBitmap>()
const imageBlobs = new Map<string, Blob>()
export const viewCanvas = document.createElement('canvas')
export const beforeCanvas = document.createElement('canvas')

/** Dữ liệu nặng nằm ngoài store để React không phải so sánh. */
export const session = {
  first: null as HTMLCanvasElement | null, baseId: null as string | null, mask: document.createElement('canvas'),
  original: null as HTMLCanvasElement | null, healed: null as HTMLCanvasElement | null, preview: document.createElement('canvas'),
  applied: [] as Edit['heals'], renderer: null as Renderer | null, analysis: null as Analysis | null, blob: null as Blob | null, id: 0,
}

const canvasOf = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
const copy = (src: CanvasImageSource, w: number, h: number) => {
  const c = canvasOf(w, h), g = c.getContext('2d', { willReadFrequently: true })!
  g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h)
  return c
}

const previewOf = (c: HTMLCanvasElement) => { const p = Math.min(1, PREVIEW / Math.max(c.width, c.height)); return copy(c, Math.max(1, Math.round(c.width * p)), Math.max(1, Math.round(c.height * p))) }

let toastTimer = 0
export function toast(msg: string) { set({ toast: msg }); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => set({ toast: '' }), 3200) }

// ───────── Mở ảnh
/** sample: ảnh mẫu đã có sẵn kết quả nhận diện nên không cần chạy AI. */
export async function openImage(blob: Blob, name: string, draft?: Draft, sample?: { analysis: Analysis; edit: Edit; tool: Tool }) {
  cancelMl(); set({ loading: true, error: '', busy: null })
  try {
    let bmp: ImageBitmap
    try { bmp = await createImageBitmap(blob) } catch {
      throw new Error(/hei[cf]/i.test(blob.type + name) ? 'Trình duyệt này chưa đọc được ảnh HEIC. Hãy đổi ảnh sang JPG, hoặc mở trang bằng Safari.' : 'Không đọc được tệp này. Hãy chọn ảnh JPG, PNG, WebP hoặc AVIF.')
    }
    session.renderer ??= new Renderer(viewCanvas, images)
    const gl = session.renderer.gl, max = Math.min(MAX_SIDE, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number)
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k))
    images.forEach(i => i.close()); images.clear(); imageBlobs.clear()
    for (const [id, b] of draft?.images ?? []) { images.set(id, await createImageBitmap(b)); imageBlobs.set(id, b) }
    session.original = session.first = copy(bmp, w, h); session.baseId = null; bmp.close()
    session.healed = session.original; session.applied = []; session.analysis = null; session.blob = blob; const id = ++session.id
    session.preview = previewOf(session.original); clearMask()
    session.renderer.setOriginal(session.preview); session.renderer.setSource(session.preview); session.analysis = sample?.analysis ?? null; session.renderer.setAnalysis(session.analysis)
    const d = defaultEdit(), edit: Edit = draft ? { ...d, ...draft.edit, v: { ...d.v, ...draft.edit.v }, color: { ...d.color, ...draft.edit.color } } : d
    set({ open: true, loading: false, name, edit, committed: edit, past: [], future: [], ai: sample ? 'ready' : 'running', faces: sample?.analysis.faces.length ?? 0, hasPerson: !!sample, tool: sample?.tool ?? 'quick', compare: 'off', textSel: null, ratio: null })
    schedule()
    if (sample) { apply(sample.edit); return }
    // Nhường một nhịp để ảnh hiện lên trước khi AI chạy
    await new Promise(r => setTimeout(r, 60))
    await runAi(id)
  } catch (e) { set({ loading: false, error: (e as Error).message }) }
}
export async function runAi(id = session.id) {
  set({ ai: 'running' })
  try {
    const a = await analyze(session.preview)
    if (id !== session.id) return
    session.analysis = a; session.renderer!.setAnalysis(a)
    set({ ai: a.faces.length ? 'ready' : 'none', faces: a.faces.length, hasPerson: a.hasPerson })
    schedule()
  } catch (e) { console.error(e); if (id === session.id) set({ ai: 'error' }) }
}
export async function openUrl(url: string, name: string) {
  set({ loading: true, error: '' })
  try { const r = await fetch(url); if (!r.ok) throw 0; await openImage(await r.blob(), name) }
  catch { set({ loading: false, error: 'Không tải được ảnh mẫu. Kiểm tra kết nối rồi thử lại.' }) }
}
export function closeImage() { session.id++; clearDraft().catch(() => {}); set({ open: false, error: '' }) }

// ───────── Chỉnh sửa và lịch sử
export function change(p: Partial<Edit> | ((e: Edit) => Partial<Edit>)) { const e = get().edit; set({ edit: { ...e, ...(typeof p === 'function' ? p(e) : p) } }) }
export function commit() {
  const s = get(); if (s.edit === s.committed) return
  if (JSON.stringify(s.edit) === JSON.stringify(s.committed)) { set({ committed: s.edit }); return }
  set({ past: [...s.past.slice(-99), s.committed], future: [], committed: s.edit }); autosave()
}
export const apply = (p: Parameters<typeof change>[0]) => { commit(); change(p); commit() }
export const setV = (v: Partial<Record<NumKey, number>>) => change(e => ({ v: { ...e.v, ...v } }))
export function undo() { commit(); const s = get(), p = s.past.at(-1); if (!p) return; set({ edit: p, committed: p, past: s.past.slice(0, -1), future: [s.committed, ...s.future] }); autosave() }
export function redo() { const s = get(), f = s.future[0]; if (!f) return; set({ edit: f, committed: f, past: [...s.past, s.committed], future: s.future.slice(1) }); autosave() }
export const resetKeys = (keys: NumKey[]) => apply(e => ({ v: { ...e.v, ...Object.fromEntries(keys.map(k => [k, DEFAULT_V[k]])) } }))
export function resetAll() { apply(defaultEdit()); set({ ratio: null, textSel: null }) }

let saveTimer = 0
function autosave() {
  clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    const s = get(); if (!s.open || !session.blob) return
    saveDraft({ name: s.name, blob: session.blob, edit: s.committed, images: [...imageBlobs], at: Date.now() }).catch(() => {})
  }, 800)
}
export async function addBackground(file: Blob) {
  try {
    const b = await createImageBitmap(file, { resizeQuality: 'high' }), k = Math.min(1, 2400 / Math.max(b.width, b.height)), id = crypto.randomUUID()
    images.set(id, k < 1 ? await createImageBitmap(b, { resizeWidth: Math.round(b.width * k), resizeHeight: Math.round(b.height * k), resizeQuality: 'high' }) : b)
    imageBlobs.set(id, file); apply({ bg: { kind: 'image', id } })
  } catch { toast('Không đọc được ảnh nền. Hãy chọn tệp JPG hoặc PNG.') }
}

// ───────── Vùng tô để xoá (theo toạ độ ảnh gốc, cỡ gọn 900 điểm)
export function clearMask() {
  const p = session.preview, k = 900 / Math.max(p.width, p.height), m = session.mask
  m.width = Math.max(1, Math.round(p.width * k)); m.height = Math.max(1, Math.round(p.height * k)); set({ maskV: get().maskV + 1, hasMask: false })
}
/** Tô một đoạn; toạ độ 0..1, r theo bề rộng ảnh. */
export function paintMask(x0: number, y0: number, x1: number, y1: number, r: number) {
  const m = session.mask, g = m.getContext('2d', { willReadFrequently: true })!, cut = get().maskMode === 'cut'
  g.globalCompositeOperation = cut ? 'destination-out' : 'source-over'; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineWidth = r * 2 * m.width
  g.beginPath(); g.moveTo(x0 * m.width, y0 * m.height); g.lineTo(x1 * m.width + .01, y1 * m.height); g.stroke(); set({ maskV: get().maskV + 1, hasMask: cut ? get().hasMask : true })
}

// ───────── Việc nặng bằng AI, chạy trong worker
async function heavy<T>(label: string, job: (p: (s: 'load' | 'run', v: number) => void) => Promise<T>): Promise<T | undefined> {
  if (get().busy) return
  const id = session.id; set({ busy: { label, value: 0 } })
  try { const r = await job((s, value) => { if (id === session.id) set({ busy: { label: s === 'load' ? 'Đang tải bộ AI (chỉ lần đầu)' : label, value } }) }); return id === session.id ? r : undefined }
  catch (e) { if (!(e instanceof Cancelled)) { console.error(e); toast(/tải được/.test((e as Error).message) ? (e as Error).message : 'Máy không đủ bộ nhớ hoặc bộ AI bị lỗi. Đóng bớt thẻ khác rồi thử lại.') } }
  finally { if (id === session.id) set({ busy: null }) }
}
async function keep(c: HTMLCanvasElement, type: string): Promise<string> {
  const blob = await new Promise<Blob>((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('Không lưu được ảnh tạm')), type, .95)), id = crypto.randomUUID()
  images.set(id, await createImageBitmap(c)); imageBlobs.set(id, blob); return id
}
/** Lấy màu vải tại điểm chạm (0..1 theo ảnh gốc). */
export function pickCloth(x: number, y: number) {
  const p = session.preview, d = p.getContext('2d', { willReadFrequently: true })!.getImageData(Math.max(0, Math.min(p.width - 9, x * p.width - 4 | 0)), Math.max(0, Math.min(p.height - 9, y * p.height - 4 | 0)), 9, 9).data, s = [0, 0, 0]
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) s[c] += d[i + c] / 81 / 255
  set({ picking: false }); apply(e => ({ clothPick: s as [number, number, number], v: { ...e.v, cloth: e.v.cloth || 85 } }))
}
export async function removeMasked() {
  commit(); syncBase(get().edit)
  await heavy('Đang vẽ bù phần nền', async p => {
    const sid = session.id, src = session.healed!, r = await removeArea(src, session.mask, p)
    if (!r) { toast('Hãy tô lên thứ cần xoá trước.'); return }
    if (sid !== session.id) return
    const id = await keep(r.patch, 'image/png')
    apply(e => ({ heals: [...e.heals, { id, x: r.rect.x / src.width, y: r.rect.y / src.height, w: r.rect.w / src.width, h: r.rect.h / src.height }] })); clearMask()
  })
}
export async function enhancePhoto() {
  commit(); syncBase(get().edit)
  await heavy('Đang làm nét', async p => {
    const sid = session.id, out = await enhance(session.healed!, p); if (sid !== session.id) return
    const id = await keep(out, 'image/jpeg'); apply({ base: id, heals: [] }); toast(`Xong. Ảnh giờ có cỡ ${out.width} × ${out.height}.`)
  })
}
export function detectScratches(): boolean {
  commit(); syncBase(get().edit); clearMask()
  const k = Math.min(1, 1400 / Math.max(session.healed!.width, session.healed!.height)), c = copy(session.healed!, Math.round(session.healed!.width * k), Math.round(session.healed!.height * k)), w = c.width, h = c.height
  const d = c.getContext('2d')!.getImageData(0, 0, w, h), l = new Float32Array(w * h)
  for (let i = 0; i < l.length; i++) l[i] = (.2126 * d.data[i * 4] + .7152 * d.data[i * 4 + 1] + .0722 * d.data[i * 4 + 2]) / 255
  const s = findScratches(l, w, h); let n = 0
  for (let i = 0; i < s.length; i++) { n += s[i]; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = 255; d.data[i * 4 + 3] = s[i] * 255 }
  if (!n) return false
  c.getContext('2d')!.putImageData(d, 0, 0)
  const g = session.mask.getContext('2d', { willReadFrequently: true })!, o = 1.6; g.globalCompositeOperation = 'source-over'
  for (const [x, y] of [[0, 0], [o, 0], [-o, 0], [0, o], [0, -o]]) g.drawImage(c, x, y, session.mask.width, session.mask.height)
  set({ hasMask: true, maskV: get().maskV + 1, tool: 'touch', brush: 'erase', maskMode: 'add' }); return true
}
/** Màu phai, ố vàng: kéo từng kênh màu về đủ dải bằng đường cong, người dùng chỉnh tiếp được. */
export function restoreColor() {
  const d = copy(session.preview, 200, 200).getContext('2d')!.getImageData(0, 0, 200, 200).data, n = d.length / 4
  const ends = [0, 1, 2].map(c => { const h = new Uint32Array(256); for (let i = c; i < d.length; i += 4) h[d[i]]++; let lo = 0, hi = 255, s = 0; for (; lo < 255 && (s += h[lo]) < n * .006; lo++); s = 0; for (; hi > 0 && (s += h[hi]) < n * .006; hi--); return [lo / 255 * .92, 1 - (1 - hi / 255) * .92] })
  const line = ([lo, hi]: number[]): [number, number][] => hi - lo < .15 ? [[0, 0], [1, 1]] : [[lo, 0], [hi, 1]]
  apply(e => ({ curves: { ...e.curves, r: line(ends[0]), g: line(ends[1]), b: line(ends[2]) }, v: { ...e.v, vibrance: Math.max(e.v.vibrance, 14), contrast: Math.max(e.v.contrast, 6) } }))
}

// ───────── Kết xuất
let raf = 0
export function schedule() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderNow() }) }
let aiTimer = 0
/** Nội dung ảnh đổi (xoá vật, hoàn tác) thì nhận diện lại người và khuôn mặt. */
function reanalyze() { clearTimeout(aiTimer); const id = session.id; aiTimer = window.setTimeout(() => { if (id === session.id && get().open && get().ai !== 'running') runAi(id) }, 350) }
const patchIds = (h: Edit['heals']) => h.map(x => 'id' in x ? x.id : '').join()
function syncBase({ base, heals }: Edit) {
  if (session.baseId !== base) {
    const b = base ? images.get(base) : null
    session.original = b ? copy(b, b.width, b.height) : session.first; session.baseId = base; session.healed = session.original; session.applied = []
    if (!heals.length) { session.preview = previewOf(session.original!); session.renderer!.setSource(session.preview) }
  }
  syncHeals(heals)
}
function syncHeals(heals: Edit['heals']) {
  if (heals === session.applied || (!heals.length && !session.applied.length)) return
  const { original, applied } = session; if (!original) return
  if (patchIds(applied) !== patchIds(heals)) reanalyze()
  const extend = applied.every((h, i) => h === heals[i]) && applied.length > 0
  if (!heals.length) session.healed = original
  else {
    if (!extend) session.healed = copy(original, original.width, original.height)
    const g = session.healed!.getContext('2d', { willReadFrequently: true })!
    for (const h of heals.slice(extend ? applied.length : 0)) {
      if (!('id' in h)) healSpot(g, h)
      else { const b = images.get(h.id), c = g.canvas; if (b) g.drawImage(b, h.x * c.width, h.y * c.height, h.w * c.width, h.h * c.height) }
    }
  }
  session.applied = heals
  session.preview = previewOf(session.healed!)
  session.renderer!.setSource(session.preview)
}
/** Ảnh nhỏ của nhiều phương án, dựng bằng chính dây chuyền đang mở rồi trả màn hình về như cũ trong cùng một nhịp. */
export function snapshot(edit: Edit, out: HTMLCanvasElement) {
  const s = get(), r = session.renderer, p = session.preview; if (!s.open || !r) return
  const { heals, base } = s.edit, W = out.width, H = out.height, f = session.analysis?.faces[0]; syncBase(s.edit); r.render({ ...edit, heals, base }, { ignoreCrop: true })
  let sh = Math.min(p.height, p.width * H / W); if (f) sh = Math.min(sh, Math.abs(f[152].y - f[10].y) * p.height * 1.75)
  const sw = sh * W / H, cx = f ? (f[234].x + f[454].x) / 2 * p.width : p.width / 2, cy = f ? (f[10].y + f[152].y) / 2 * p.height : p.height / 2, g = out.getContext('2d')!
  g.imageSmoothingQuality = 'high'; g.drawImage(viewCanvas, Math.max(0, Math.min(p.width - sw, cx - sw / 2)), Math.max(0, Math.min(p.height - sh, cy - sh / 2)), sw, sh, 0, 0, W, H)
  r.render(s.edit, { ignoreCrop: s.tool === 'crop' })
}
export function renderNow() {
  const s = get(), r = session.renderer; if (!s.open || !r) return
  try {
    syncBase(s.edit)
    const ignoreCrop = s.tool === 'crop'
    if (s.compare !== 'off') {
      r.render(s.edit, { ignoreCrop, original: true })
      beforeCanvas.width = viewCanvas.width; beforeCanvas.height = viewCanvas.height
      beforeCanvas.getContext('2d')!.drawImage(viewCanvas, 0, 0)
    }
    r.render(s.edit, { ignoreCrop }); set({ rendered: s.rendered + 1 })
  } catch (e) { console.error(e); set({ error: (e as Error).message }) }
}
useStore.subscribe((s, p) => { if (s.edit !== p.edit || s.compare !== p.compare || s.tool !== p.tool) schedule() })
viewCanvas.addEventListener('webglcontextlost', e => { if (session.renderer) { e.preventDefault(); set({ error: 'Card đồ hoạ vừa khởi động lại. Tải lại trang để tiếp tục, bản đang làm đã được lưu.' }) } })

// ───────── Tự động cân sáng: đọc biểu đồ sáng của ảnh rồi đặt thanh trượt, người dùng chỉnh tiếp được
export function autoLight(): Partial<Record<NumKey, number>> {
  const c = copy(session.preview, 160, 160), d = c.getContext('2d')!.getImageData(0, 0, 160, 160).data, hist = new Float64Array(256), n = 25600
  let r = 0, g = 0, b = 0, k = 0, chroma = 0
  for (let i = 0; i < d.length; i += 4) {
    const l = .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2], ch = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])
    hist[Math.round(l)]++; chroma += ch
    if (ch < 50 && l > 40 && l < 235) { r += d[i]; g += d[i + 1]; b += d[i + 2]; k++ }
  }
  const pct = (q: number) => { let s = 0; for (let i = 0; i < 256; i++) { s += hist[i]; if (s >= q * n) return i / 255 } return 1 }
  const lo = pct(.01), hi = pct(.99), md = pct(.5), cl = (x: number, m: number) => Math.round(Math.max(-m, Math.min(m, x)))
  const warm = k > n * .08 ? (r - b) / k / 255 : 0
  return {
    exposure: cl((.46 - md) * 62, 24), contrast: cl((.78 - (hi - lo)) * 45, 22), shadows: cl((.3 - pct(.25)) * 90, 34), highlights: hi > .94 ? cl(-(pct(.9) - .7) * 90, 38) : 0,
    blacks: cl(-lo * 120, 30), whites: cl((.95 - hi) * 90, 30), temp: cl(-warm * 45, 14), vibrance: cl(24 - chroma / n * .25, 22), clarity: 8,
  }
}

// ───────── Xuất ảnh: dựng lại toàn bộ ở độ phân giải gốc, không phóng từ bản xem trước
export interface ExportOpt { type: 'image/jpeg' | 'image/png' | 'image/webp'; quality: number; max: number }
export function outputSize(max: number): [number, number] {
  const o = session.original; if (!o) return [0, 0]
  const L = layout(o.width, o.height, get().edit), k = max ? Math.min(1, max / Math.max(L.outW, L.outH)) : 1
  return [Math.round(L.outW * k), Math.round(L.outH * k)]
}
export async function exportImage(opt: ExportOpt): Promise<Blob> {
  const { edit } = get(), cv = document.createElement('canvas'), r = new Renderer(cv, images)
  try {
    syncBase(edit)
    r.setSource(session.healed!); r.setAnalysis(session.analysis); r.render(edit)
    const [w, h] = outputSize(opt.max), out = canvasOf(w, h), g = out.getContext('2d')!
    if (opt.type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h) }
    g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, w, h)
    await loadTextFonts(edit); drawTexts(g, w, h, edit.texts)
    const blob = await new Promise<Blob | null>(ok => out.toBlob(ok, opt.type, opt.quality))
    if (!blob) throw new Error('Trình duyệt không tạo được tệp. Hãy chọn cỡ nhỏ hơn rồi lưu lại.')
    return blob
  } finally { r.dispose() }
}
export const loadTextFonts = (e: Edit) => Promise.all(e.texts.map(t => document.fonts.load(`${t.weight} 40px ${t.font}`, t.text))).catch(() => {})
export const isCropped = (e: Edit) => JSON.stringify(e.crop) !== JSON.stringify(FULL_CROP)

if (import.meta.env.DEV) Object.assign(window, { lua: { store: useStore, session, viewCanvas, openUrl, apply, setV, commit, exportImage } })
