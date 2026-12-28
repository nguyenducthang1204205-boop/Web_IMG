/// <reference lib="webworker" />
/** Chạy mạng nơ-ron ngoài luồng giao diện. Ưu tiên card đồ hoạ (WebGPU), không có thì dùng CPU. */
interface Tensor { data: Float32Array; dispose(): void }
interface Sess { inputNames: string[]; outputNames: string[]; run(f: Record<string, unknown>): Promise<Record<string, Tensor>>; release(): Promise<void> }
interface Ort { env: { wasm: { wasmBinary?: ArrayBuffer; numThreads?: number }; logLevel?: string }; Tensor: new (t: 'float32', d: Float32Array, s: number[]) => unknown; InferenceSession: { create(b: ArrayBuffer, o: object): Promise<Sess> } }
export type Job = { base: string; forceCpu?: boolean } & ({ op: 'inpaint'; rgba: Uint8ClampedArray; mask: Uint8Array } | { op: 'upscale'; rgba: Uint8ClampedArray; w: number; h: number })
export type Reply = { type: 'progress'; stage: 'load' | 'run'; value: number } | { type: 'done'; rgba: Uint8ClampedArray } | { type: 'error'; message: string }

const post = (m: Reply, t: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, t)
const PARTS = { gpu: ['ort/gpu.wasm.0', 'ort/gpu.wasm.1'], cpu: ['ort/cpu.wasm'], inpaint: ['models/migan.onnx.0', 'models/migan.onnx.1'], upscale: ['models/realesr.onnx'] }
const SIZE = { gpu: 28.7e6, cpu: 14.8e6, inpaint: 28.1e6, upscale: 4.9e6 }

/** Tải tệp đã chẻ nhỏ rồi ghép lại; lưu vào bộ nhớ đệm để lần sau không tải nữa. */
async function load(base: string, key: keyof typeof PARTS, onBytes: (n: number) => void): Promise<ArrayBuffer> {
  const cache = await caches.open('lua-ai-1').catch(() => null)
  const bufs = await Promise.all(PARTS[key].map(async p => {
    const url = base + p, hit = await cache?.match(url).catch(() => undefined)
    if (hit) { const b = new Uint8Array(await hit.arrayBuffer()); onBytes(b.length); return b }
    const r = await fetch(url)
    if (!r.ok || !r.body || r.headers.get('content-type')?.includes('text/html')) throw new Error('Không tải được bộ AI. Kiểm tra kết nối rồi thử lại.')
    const chunks: Uint8Array[] = [], rd = r.body.getReader(); let n = 0
    for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); n += value.length; onBytes(value.length) }
    const b = new Uint8Array(n); let o = 0; for (const c of chunks) { b.set(c, o); o += c.length }
    await cache?.put(url, new Response(b)).catch(() => {})
    return b
  }))
  const out = new Uint8Array(bufs.reduce((s, b) => s + b.length, 0)); let o = 0
  for (const b of bufs) { out.set(b, o); o += b.length }
  return out.buffer
}

let ort: Ort | null = null, gpu = false
const sessions = new Map<string, Sess>()
async function session(base: string, model: 'inpaint' | 'upscale', forceCpu: boolean) {
  const old = sessions.get(model); if (old) return old
  if (!ort) gpu = !forceCpu && !!(await (navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu?.requestAdapter().catch(() => null))
  const rt = gpu ? 'gpu' as const : 'cpu' as const, total = SIZE[model] + (ort ? 0 : SIZE[rt]); let got = 0, last = 0
  const tick = (n: number) => { got += n; const v = Math.min(1, got / total); if (v - last > .01 || v === 1) { last = v; post({ type: 'progress', stage: 'load', value: v }) } }
  const [weights, wasm] = await Promise.all([load(base, model, tick), ort ? null : load(base, rt, tick)])
  if (!ort) {
    ort = await import(/* @vite-ignore */ `${base}ort/ort.${gpu ? 'webgpu' : 'wasm'}.bundle.min.mjs`) as Ort
    ort.env.logLevel = 'error'; ort.env.wasm.wasmBinary = wasm!
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 2) - 1)) : 1
  }
  const s = await ort.InferenceSession.create(weights, { executionProviders: gpu ? ['webgpu'] : ['wasm'], graphOptimizationLevel: 'all' })
  sessions.set(model, s); return s
}
async function infer(s: Sess, data: Float32Array, dims: number[]) {
  const r = await s.run({ [s.inputNames[0]]: new ort!.Tensor('float32', data, dims) }), t = r[s.outputNames[0]], out = t.data.slice(); t.dispose()
  return out
}

async function inpaint(j: Extract<Job, { op: 'inpaint' }>) {
  const s = await session(j.base, 'inpaint', !!j.forceCpu), N = 512 * 512, x = new Float32Array(N * 4)
  for (let i = 0; i < N; i++) { const known = j.mask[i] ? 0 : 1; x[i] = known - .5; for (let c = 0; c < 3; c++) x[N * (c + 1) + i] = (j.rgba[i * 4 + c] / 127.5 - 1) * known }
  post({ type: 'progress', stage: 'run', value: .2 })
  const y = await infer(s, x, [1, 4, 512, 512]), out = new Uint8ClampedArray(j.rgba)
  for (let i = 0; i < N; i++) if (j.mask[i]) for (let c = 0; c < 3; c++) out[i * 4 + c] = (y[N * c + i] + 1) * 127.5
  return out
}
async function upscale(j: Extract<Job, { op: 'upscale' }>) {
  // Ô 192 điểm có 16 điểm gối đầu mỗi bên để không lộ đường ghép
  const s = await session(j.base, 'upscale', !!j.forceCpu), T = 192, P = 16, C = T - P * 2, { w, h, rgba } = j, W = w * 4, out = new Uint8ClampedArray(W * h * 4 * 4)
  const nx = Math.ceil(w / C), ny = Math.ceil(h / C), x = new Float32Array(T * T * 3), M = T * 4
  for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
    const x0 = tx * C - P, y0 = ty * C - P
    for (let b = 0; b < T; b++) for (let a = 0; a < T; a++) {
      const k = (Math.min(h - 1, Math.max(0, y0 + b)) * w + Math.min(w - 1, Math.max(0, x0 + a))) * 4, i = b * T + a
      x[i] = rgba[k] / 255; x[i + T * T] = rgba[k + 1] / 255; x[i + T * T * 2] = rgba[k + 2] / 255
    }
    const y = await infer(s, x, [1, 3, T, T]), cw = Math.min(C, w - tx * C) * 4, ch = Math.min(C, h - ty * C) * 4
    for (let b = 0; b < ch; b++) for (let a = 0; a < cw; a++) {
      const i = (b + P * 4) * M + a + P * 4, o = ((ty * C * 4 + b) * W + tx * C * 4 + a) * 4
      out[o] = y[i] * 255; out[o + 1] = y[i + M * M] * 255; out[o + 2] = y[i + M * M * 2] * 255; out[o + 3] = 255
    }
    post({ type: 'progress', stage: 'run', value: (ty * nx + tx + 1) / (nx * ny) })
  }
  return out
}
self.onmessage = async (e: MessageEvent<Job>) => {
  try { const rgba = await (e.data.op === 'inpaint' ? inpaint(e.data) : upscale(e.data)); post({ type: 'done', rgba }, [rgba.buffer]) }
  catch (x) { post({ type: 'error', message: (x as Error)?.message || String(x) }) }
}
