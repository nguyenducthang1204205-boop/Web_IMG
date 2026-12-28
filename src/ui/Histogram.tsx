import { useEffect, useRef } from 'react'
import { useStore, viewCanvas } from '../store'

/** Biểu đồ sáng của ba kênh màu, tính lại từ chính ảnh đang hiện. */
export function Histogram() {
  const cv = useRef<HTMLCanvasElement>(null), small = useRef<HTMLCanvasElement | null>(null), rendered = useStore(s => s.rendered)
  useEffect(() => {
    const t = setTimeout(() => {
      const s = small.current ??= Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), g = s.getContext('2d', { willReadFrequently: true })!; g.clearRect(0, 0, 128, 128); g.drawImage(viewCanvas, 0, 0, 128, 128)
      const d = g.getImageData(0, 0, 128, 128).data, N = 64, bins = [0, 1, 2].map(() => new Float32Array(N)); for (let i = 0; i < d.length; i += 4) if (d[i + 3]) for (let c = 0; c < 3; c++) bins[c][d[i + c] >> 2]++
      const c = cv.current; if (!c) return
      const o = c.getContext('2d')!, W = c.width, H = c.height, top = Math.max(1, [...bins.flatMap(b => [...b.slice(1, 63)])].sort((a, b) => b - a)[4]); o.clearRect(0, 0, W, H); o.globalCompositeOperation = document.documentElement.dataset.theme === 'dark' ? 'screen' : 'multiply'
      const ink = o.globalCompositeOperation === 'screen' ? ['#d6453f', '#3aa35a', '#3d74dd'] : ['#f08f8a', '#8fd3a3', '#92b4f3']
      bins.forEach((b, k) => { o.fillStyle = ink[k]; o.beginPath(); o.moveTo(0, H); b.forEach((_, i) => { const v = ((b[i - 1] ?? b[i]) + b[i] * 2 + (b[i + 1] ?? b[i])) / 4; o.lineTo(i / (N - 1) * W, H - Math.min(1, v / top) * H * .96) }); o.lineTo(W, H); o.fill() })
    }, 60)
    return () => clearTimeout(t)
  }, [rendered])
  return <canvas ref={cv} className="histogram" width={600} height={128} role="img" aria-label="Biểu đồ sáng: bên trái là vùng tối, bên phải là vùng sáng" />
}
