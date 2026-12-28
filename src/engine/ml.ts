import { asset } from './asset'
import type { Job, Reply } from './ml.worker'

type Input = Job extends infer J ? J extends Job ? Omit<J, 'base' | 'forceCpu'> : never : never
export type Progress = (stage: 'load' | 'run', value: number) => void
export class Cancelled extends Error {}

// Mỗi việc một worker: xoá vật chạy CPU (mô hình nhỏ, khởi động nhanh hơn card đồ hoạ), làm nét chạy WebGPU nếu máy có
const workers = new Map<Job['op'], Worker>()
let cancel: (() => void) | null = null, gpuBroken = false
const kill = (op: Job['op']) => { workers.get(op)?.terminate(); workers.delete(op) }
export function cancelMl() { cancel?.() }
let gpuCheck: Promise<boolean> | null = null
export const hasGpu = () => gpuBroken ? Promise.resolve(false) : gpuCheck ??= Promise.resolve((navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu?.requestAdapter()).then(Boolean, () => false)

function once(job: Input, onProgress: Progress): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const w = workers.get(job.op) ?? new Worker(new URL('./ml.worker.ts', import.meta.url), { type: 'module' })
  workers.set(job.op, w)
  return new Promise((ok, no) => {
    cancel = () => { cancel = null; kill(job.op); no(new Cancelled()) }
    w.onmessage = (e: MessageEvent<Reply>) => {
      const m = e.data
      if (m.type === 'progress') onProgress(m.stage, m.value)
      else { cancel = null; if (m.type === 'done') ok(m.rgba as Uint8ClampedArray<ArrayBuffer>); else no(new Error(m.message)) }
    }
    w.onerror = e => { cancel = null; no(new Error(e.message || 'Bộ AI dừng đột ngột.')) }
    w.postMessage({ ...job, base: asset(''), forceCpu: job.op === 'inpaint' || gpuBroken })
  })
}
/** Card đồ hoạ lỗi thì tự chuyển sang CPU và làm lại một lần. */
export async function runMl(job: Input, onProgress: Progress) {
  try { return await once(job, onProgress) } catch (e) {
    if (e instanceof Cancelled) throw e
    kill(job.op)
    if (job.op === 'inpaint' || gpuBroken || /tải được/.test((e as Error).message)) throw e
    console.warn('AI: chuyển sang CPU,', e); gpuBroken = true
    return once(job, onProgress)
  }
}
