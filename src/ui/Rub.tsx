import { useEffect, useRef, useState, type PointerEvent as RPtr } from 'react'
import { Eraser } from '@phosphor-icons/react'
import { asset } from '../engine/asset'

/** Quệt để xoá: lớp trên là ảnh gốc, lớp dưới là kết quả Lụa đã dựng thật từ chính tấm ảnh này. */
export function Rub() {
  const cv = useRef<HTMLCanvasElement>(null), img = useRef<HTMLImageElement | null>(null), last = useRef<[number, number] | null>(null), dot = useRef<HTMLElement>(null), [gone, setGone] = useState(false), [ready, setReady] = useState(false)
  const fill = () => { const c = cv.current, i = img.current; if (!c || !i) return; const g = c.getContext('2d', { willReadFrequently: true })!; g.globalCompositeOperation = 'source-over'; g.drawImage(i, 0, 0, c.width, c.height) }
  useEffect(() => {
    const io = new IntersectionObserver(async ([e]) => { if (!e.isIntersecting) return; io.disconnect(); const i = new Image(); i.src = asset('samples/boat-before.jpg'); try { await i.decode() } catch { return } img.current = i; fill(); setReady(true) }, { rootMargin: '600px' })
    io.observe(cv.current!); return () => io.disconnect()
  }, [])
  const at = (e: RPtr): [number, number] => { const c = cv.current!, r = c.getBoundingClientRect(), k = Math.max(r.width / c.width, r.height / c.height); return [(e.clientX - r.left - r.width / 2) / k + c.width / 2, (e.clientY - r.top - r.height / 2) / k + c.height / 2] }
  const move = (e: RPtr) => {
    const r = cv.current!.getBoundingClientRect(); dot.current!.style.transform = `translate(${e.clientX - r.left}px,${e.clientY - r.top}px)`
    if (!last.current || gone) return
    const g = cv.current!.getContext('2d', { willReadFrequently: true })!, p = at(e), k = Math.max(r.width / 1400, r.height / 933); g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round'; g.lineWidth = 92 / k; g.beginPath(); g.moveTo(...last.current); g.lineTo(p[0] + .01, p[1]); g.stroke(); last.current = p
  }
  const end = () => {
    if (!last.current) return; last.current = null
    const x = 560, y = 290, w = 460, h = 490, d = cv.current!.getContext('2d', { willReadFrequently: true })!.getImageData(x, y, w, h).data; let n = 0
    for (let i = 3; i < d.length; i += 64) if (d[i] < 128) n++
    if (n / (d.length / 64) > .34) setGone(true)
  }
  return (
    <div className="rub" data-gone={gone || undefined}>
      <img src={asset('samples/boat-after.jpg')} width={1500} height={1000} alt={gone ? 'Mũi thuyền trên hồ xanh, người trên thuyền đã biến mất' : 'Một người ngồi ở mũi thuyền giữa hồ xanh'} loading="lazy" />
      <canvas ref={cv} width={1400} height={933} data-ready={ready || undefined} aria-hidden="true" onPointerDown={e => { if (gone) return; last.current = at(e); e.currentTarget.setPointerCapture(e.pointerId); move(e) }} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
      <i className="rub-dot" ref={dot} aria-hidden="true" />
      <button className="cta" onClick={() => { if (gone) fill(); setGone(!gone) }}><Eraser size={22} weight="fill" />{gone ? 'Trả lại như cũ' : 'Xoá giúp tôi'}</button>
    </div>
  )
}
