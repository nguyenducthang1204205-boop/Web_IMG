import type { Analysis } from './ai'
import { asset } from './asset'
import { buildMasks, type Face } from './masks'

/** Kết quả nhận diện của ảnh mẫu được tính sẵn, nên trang mở đầu chạy ngay mà không phải tải bộ AI. */
let cached: Promise<Analysis> | null = null
export function sampleAnalysis(): Promise<Analysis> {
  cached ??= (async () => {
    const [meta, img] = await Promise.all([
      fetch(asset('samples/portrait.json')).then(r => r.json()) as Promise<Pick<Analysis, 'avgSkin' | 'lipLuma' | 'hairLuma' | 'clothLuma'> & { faces: number[][]; plain?: number[]; w: number; h: number }>,
      fetch(asset('samples/portrait-mask.png')).then(r => r.blob()).then(b => createImageBitmap(b, { colorSpaceConversion: 'none' })),
    ])
    const { w, h, avgSkin, lipLuma, hairLuma, clothLuma } = meta, c = document.createElement('canvas'); c.width = w; c.height = h * 2
    const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0)
    // Nửa trên: người, da, tóc. Nửa dưới: quần áo.
    const d = g.getImageData(0, 0, w, h * 2).data, data = new Uint8Array(w * h * 4)
    for (let i = 0; i < data.length; i += 4) { data[i] = d[i]; data[i + 1] = d[i + 1]; data[i + 2] = d[i + 2]; data[i + 3] = d[data.length + i] }
    const faces: Face[] = meta.faces.map(f => Array.from({ length: f.length / 2 }, (_, i) => ({ x: f[i * 2], y: f[i * 2 + 1] })))
    return { faces, masks: buildMasks(faces, 2400, 2400 * h / w, meta.plain), seg: { data, w, h }, avgSkin, lipLuma, hairLuma, clothLuma, hasPerson: true }
  })()
  cached.catch(() => { cached = null })
  return cached
}
