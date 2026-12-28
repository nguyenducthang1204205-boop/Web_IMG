import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as RKey, type PointerEvent as RPtr } from 'react'
import { ArrowsIn, Minus, Plus } from '@phosphor-icons/react'
import type { Edit } from '../engine/edit'
import { layout, toSource } from '../engine/geometry'
import { regionAt, type Region } from '../engine/regions'
import { sampleDisplacement } from '../engine/masks'
import { drawTexts, type Box } from '../engine/overlays'
import { beforeCanvas, change, commit, loadTextFonts, paintMask, pickCloth, session, useStore, viewCanvas } from '../store'

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))

const SPOTS: Record<Region, { name: string; go: () => void }> = {
  lip: { name: 'Son môi', go: () => useStore.setState({ tool: 'makeup', makeup: 'lip' }) }, eye: { name: 'Trang điểm mắt', go: () => useStore.setState({ tool: 'makeup', makeup: 'eye' }) }, hair: { name: 'Màu tóc', go: () => useStore.setState({ tool: 'makeup', makeup: 'hair' }) },
  skin: { name: 'Làn da', go: () => useStore.setState({ tool: 'skin' }) }, cloth: { name: 'Màu áo', go: () => useStore.setState({ tool: 'makeup', makeup: 'cloth' }) }, bg: { name: 'Nền', go: () => useStore.setState({ tool: 'bg' }) },
}
export function Stage() {
  const { tool, compare, brush, brushSize, edit, rendered, textSel, maskV, busy, picking } = useStore()
  const host = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDivElement>(null), overlay = useRef<HTMLCanvasElement>(null), tint = useRef<HTMLCanvasElement>(null), cursor = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 1, h: 1, l: 0, t: 0, r: 0, b: 0 }), [view, setView] = useState({ z: 1, x: 0, y: 0 }), [split, setSplit] = useState(50), [texts, setTexts] = useState<Box[]>([])
  const ptrs = useRef(new Map<number, { x: number; y: number }>()), last = useRef<{ x: number; y: number } | null>(null), pinched = useRef(false)

  useLayoutEffect(() => { sheet.current!.prepend(viewCanvas); viewCanvas.className = 'view' }, [])
  // Ảnh nằm giữa phần trống còn lại: các bảng nổi khai báo chỗ chúng chiếm bằng padding của .stage
  useLayoutEffect(() => {
    const el = host.current!, read = () => { const s = getComputedStyle(el), n = parseFloat; setBox({ w: el.clientWidth, h: el.clientHeight, l: n(s.paddingLeft), t: n(s.paddingTop), r: n(s.paddingRight), b: n(s.paddingBottom) }) }
    read(); const o = new ResizeObserver(read); o.observe(el); return () => o.disconnect()
  }, [])
  const cw = viewCanvas.width, ch = viewCanvas.height, ox = (box.l - box.r) / 2, oy = (box.t - box.b) / 2, off = useRef([0, 0]); off.current = [ox, oy]
  const fit = Math.max(1e-3, Math.min((box.w - box.l - box.r) / cw, (box.h - box.t - box.b) / ch)), w = Math.max(1, cw * fit), h = Math.max(1, ch * fit)
  useEffect(() => { setView({ z: 1, x: 0, y: 0 }) }, [tool === 'crop'])

  // Chữ nằm trên canvas 2D riêng, vẽ bằng đúng hàm dùng khi xuất ảnh
  useEffect(() => {
    let live = true
    const paint = () => { const c = overlay.current; if (!live || !c) return; c.width = viewCanvas.width; c.height = viewCanvas.height; const show = tool !== 'crop' && compare !== 'hold'; setTexts(show ? drawTexts(c.getContext('2d')!, c.width, c.height, edit.texts) : []) }
    paint(); if (edit.texts.length) loadTextFonts(edit).then(paint)
    return () => { live = false }
  }, [edit.texts, rendered, tool, compare])
  useLayoutEffect(() => { if (compare !== 'off') { sheet.current!.querySelector('.before')?.append(beforeCanvas) } }, [compare])

  // Lớp đỏ báo vùng sẽ xoá: tra ngược từng điểm trên màn hình về ảnh gốc nên đúng cả khi đã cắt, xoay
  const erasing = tool === 'touch' && brush === 'erase'
  const map = useRef<{ key: unknown; w: number; h: number; ix: Int32Array } | null>(null)
  useEffect(() => {
    const c = tint.current; if (!c || !erasing) return
    const { width: W, height: H } = session.preview, m = session.mask, L = layout(W, H, edit), k = 640 / Math.max(L.outW, L.outH), w = Math.max(1, Math.round(L.outW * k)), h = Math.max(1, Math.round(L.outH * k))
    const key = [edit.crop, edit.rot, edit.flipH, edit.flipV, edit.v, edit.pushes, m.width, m.height, session.renderer!.disp].map(x => x)
    const old = map.current?.key as unknown[] | undefined
    if (!old || key.some((x, i) => x !== old[i])) {
      const ix = new Int32Array(w * h).fill(-1)
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const u = ((x + .5) / k - L.imgX) / L.imgW, v = ((y + .5) / k - L.imgY) / L.imgH; if (u < 0 || v < 0 || u > 1 || v > 1) continue
        const [a, b] = toSource(u, v, W, H, edit), [dx, dy] = sampleDisplacement(session.renderer!.disp, a, b)
        ix[y * w + x] = clamp((b + dy) * m.height | 0, 0, m.height - 1) * m.width + clamp((a + dx) * m.width | 0, 0, m.width - 1)
      }
      map.current = { key, w, h, ix }
    }
    const t = map.current!, src = m.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, m.width, m.height).data
    c.width = t.w; c.height = t.h; const g = c.getContext('2d')!, o = g.createImageData(t.w, t.h)
    for (let i = 0; i < t.ix.length; i++) { const j = t.ix[i]; if (j >= 0 && src[j * 4 + 3] > 60) { o.data[i * 4] = 232; o.data[i * 4 + 1] = 24; o.data[i * 4 + 2] = 90; o.data[i * 4 + 3] = 150 } }
    g.putImageData(o, 0, 0)
  }, [erasing, maskV, rendered])

  const zoomAt = useCallback((f: number, cx?: number, cy?: number) => setView(v => {
    const r = host.current!.getBoundingClientRect(), z = clamp(v.z * f, .5, 12), k = z / v.z
    const [ox, oy] = off.current, px = cx === undefined ? 0 : cx - r.left - r.width / 2 - ox, py = cy === undefined ? 0 : cy - r.top - r.height / 2 - oy
    return z <= 1 && f < 1 ? { z, x: v.x * .6, y: v.y * .6 } : { z, x: px - (px - v.x) * k, y: py - (py - v.y) * k }
  }), [])
  useEffect(() => {
    const el = host.current!, wheel = (e: WheelEvent) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0016)), e.clientX, e.clientY) }
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel)
  }, [zoomAt])

  /** Điểm trên màn hình sang toạ độ ảnh đã nắn (trước khi cắt, xoay). */
  const locate = (x: number, y: number) => {
    const r = viewCanvas.getBoundingClientRect(), { width: W, height: H } = session.preview, e = useStore.getState().edit, L = layout(W, H, e)
    const u = ((x - r.left) / r.width * L.outW - L.imgX) / L.imgW, v = ((y - r.top) / r.height * L.outH - L.imgY) / L.imgH
    if (u < 0 || v < 0 || u > 1 || v > 1) return null
    const [a, b] = toSource(u, v, W, H, e)
    return { u: a, v: b, ar: H / W }
  }
  /** Bán kính cọ theo bề rộng ảnh gốc: cọ giữ nguyên cỡ trên màn hình nên phóng to để sửa kỹ hơn. */
  const brushR = () => { const r = viewCanvas.getBoundingClientRect(), e = useStore.getState().edit, L = layout(session.preview.width, session.preview.height, e); return screenR / r.width * L.outW / session.preview.width }
  const screenR = brushSize * { heal: .5, erase: .9, push: 2.2 }[brush]

  const paintTo = (now: { x: number; y: number }) => {
    const p = locate(last.current!.x, last.current!.y), q = locate(now.x, now.y), d = session.renderer!.disp
    if (p && q) { const a = sampleDisplacement(d, p.u, p.v), b = sampleDisplacement(d, q.u, q.v); paintMask(p.u + a[0], p.v + a[1], q.u + b[0], q.v + b[1], brushR()) }
    last.current = now
  }
  const down = (e: RPtr) => {
    if ((e.target as Element).closest('button, .crop, .split, .text-box')) return
    if (picking) { const p = locate(e.clientX, e.clientY); if (p) { const [dx, dy] = sampleDisplacement(session.renderer!.disp, p.u, p.v); pickCloth(p.u + dx, p.v + dy) } return }
    host.current!.setPointerCapture(e.pointerId); ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (ptrs.current.size === 1) { pinched.current = false; last.current = { x: e.clientX, y: e.clientY } } else pinched.current = true
  }
  const move = (e: RPtr) => {
    if (cursor.current) { const r = host.current!.getBoundingClientRect(); cursor.current.style.transform = `translate(${e.clientX - r.left}px,${e.clientY - r.top}px)` }
    const old = ptrs.current.get(e.pointerId); if (!old) return
    const now = { x: e.clientX, y: e.clientY }
    if (ptrs.current.size === 2) {
      const other = [...ptrs.current].find(([id]) => id !== e.pointerId)![1], a = Math.hypot(old.x - other.x, old.y - other.y), b = Math.hypot(now.x - other.x, now.y - other.y)
      zoomAt(b / Math.max(a, 1), (now.x + other.x) / 2, (now.y + other.y) / 2); setView(v => ({ ...v, x: v.x + (now.x - old.x) / 2, y: v.y + (now.y - old.y) / 2 }))
    } else if (tool === 'touch' && !pinched.current && e.buttons !== 4) {
      if (brush === 'erase' && !busy) paintTo(now)
      if (brush === 'push') {
        const p = locate(last.current!.x, last.current!.y), q = locate(now.x, now.y)
        if (p && q && Math.hypot(now.x - last.current!.x, now.y - last.current!.y) > 2) {
          const r = brushR(), k = useStore.getState().pushPower / 100, dx = (q.u - p.u) * k, dy = (q.v - p.v) * p.ar * k, n = Math.ceil(Math.hypot(dx, dy) / (r * .2))
          change((s: Edit) => ({ pushes: [...s.pushes, ...Array.from({ length: n }, (_, i) => ({ x: p.u + (q.u - p.u) * i / n, y: (p.v + (q.v - p.v) * i / n) * p.ar, dx: dx / n, dy: dy / n, r }))] })); last.current = now
        }
      }
    } else setView(v => ({ ...v, x: v.x + now.x - old.x, y: v.y + now.y - old.y }))
    ptrs.current.set(e.pointerId, now)
  }
  const upH = (e: RPtr) => {
    if (!ptrs.current.delete(e.pointerId)) return
    if (tool === 'touch' && !pinched.current && e.type === 'pointerup') {
      const l = last.current!
      if (brush === 'erase' && !busy) paintTo({ x: e.clientX, y: e.clientY })
      if (brush === 'heal' && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 8) {
        const p = locate(e.clientX, e.clientY)
        if (p) { const [dx, dy] = sampleDisplacement(session.renderer!.disp, p.u, p.v); change(s => ({ heals: [...s.heals, { x: p.u + dx, y: p.v + dy, r: brushR() }] })) }
      }
      commit()
    }
  }

  // Chạm thẳng vào ảnh: môi mở Son, tóc mở Màu tóc, nền mở Nền…
  const chip = useRef<HTMLDivElement>(null), tapT = useRef(0), press = useRef<{ x: number; y: number } | null>(null), direct = !['touch', 'crop', 'text'].includes(tool) && compare === 'off' && !picking
  const spotAt = (x: number, y: number): Region | null => { const p = session.analysis && locate(x, y); if (!p) return null; const [dx, dy] = sampleDisplacement(session.renderer!.disp, p.u, p.v); return regionAt(session.analysis!, p.u + dx, p.v + dy) }
  const hover = (e: RPtr) => {
    const c = chip.current; if (!c) return
    const r = direct && e.pointerType === 'mouse' && !e.buttons && !(e.target as Element).closest('button') ? spotAt(e.clientX, e.clientY) : null
    c.toggleAttribute('data-on', !!r); host.current!.toggleAttribute('data-spot', !!r); if (!r) return
    const b = host.current!.getBoundingClientRect(); c.textContent = SPOTS[r].name; c.style.transform = `translate(${e.clientX - b.left + 16}px,${e.clientY - b.top + 18}px)`
  }
  const tap = (e: RPtr) => {
    const s = press.current; press.current = null; clearTimeout(tapT.current)
    if (!s || !direct || pinched.current || e.type !== 'pointerup' || Math.hypot(e.clientX - s.x, e.clientY - s.y) > 6) return
    const r = spotAt(e.clientX, e.clientY); if (r) tapT.current = window.setTimeout(() => SPOTS[r].go(), 240) // chờ xem có phải chạm đúp để phóng to
  }

  const moveText = (id: string, dx: number, dy: number) => change(s => ({ texts: s.texts.map(t => t.id === id ? { ...t, x: clamp(t.x + dx, 0, 1), y: clamp(t.y + dy, 0, 1) } : t) }))
  const splitAt = (x: number) => { const r = sheet.current!.getBoundingClientRect(); setSplit(clamp((x - r.left) / r.width * 100, 0, 100)) }

  return (
    <div className="stage" ref={host} data-tool={tool} data-picking={picking || undefined} onPointerDown={e => { press.current = (e.target as Element).closest('button') || e.button ? null : { x: e.clientX, y: e.clientY }; clearTimeout(tapT.current); down(e) }} onPointerMove={e => { move(e); hover(e) }} onPointerUp={e => { tap(e); upH(e) }} onPointerCancel={upH} onPointerLeave={() => chip.current?.removeAttribute('data-on')} onDoubleClick={e => { clearTimeout(tapT.current); if (tool !== 'touch' && !(e.target as Element).closest('button,.crop')) view.z > 1.05 ? setView({ z: 1, x: 0, y: 0 }) : zoomAt(2.5, e.clientX, e.clientY) }}>
      <div className="sheet" ref={sheet} style={{ width: w, height: h, transform: `translate(-50%,-50%) translate(${view.x + ox}px,${view.y + oy}px) scale(${view.z})` }}>
        <canvas className="overlay" ref={overlay} aria-hidden="true" />
        {erasing && <canvas className="overlay" ref={tint} aria-hidden="true" />}
        {compare !== 'off' && <div className="before" style={compare === 'split' ? { clipPath: `inset(0 ${100 - split}% 0 0)` } : undefined} />}
        {compare === 'split' && <div className="split" role="slider" tabIndex={0} aria-label="Vạch so sánh trước và sau" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(split)} style={{ left: `${split}%`, '--z': 1 / view.z } as React.CSSProperties}
          onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e => { if (e.buttons) splitAt(e.clientX) }} onKeyDown={e => { if (e.key === 'ArrowLeft') setSplit(s => clamp(s - 2, 0, 100)); if (e.key === 'ArrowRight') setSplit(s => clamp(s + 2, 0, 100)) }}><i /></div>}
        {tool === 'text' && texts.map(b => <div key={b.id} className="text-box" role="button" tabIndex={0} aria-label="Khung chữ, dùng phím mũi tên để dời" data-on={textSel === b.id || undefined} style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }}
          onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); useStore.setState({ textSel: b.id }) }} onPointerMove={e => { if (e.buttons) moveText(b.id, e.movementX / (w * view.z), e.movementY / (h * view.z)) }} onPointerUp={commit}
          onKeyDown={e => { const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key]; if (d) { e.preventDefault(); moveText(b.id, d[0] * .01, d[1] * .01) } }} onKeyUp={commit} />)}
        {tool === 'crop' && <CropBox />}
      </div>
      {tool === 'touch' && <div className="brush" ref={cursor}><i style={{ width: screenR * 2, height: screenR * 2 }} /></div>}
      <div className="spot" ref={chip} aria-hidden="true" />
      {compare === 'split' && <div className="ba"><span>Trước</span><span>Sau</span></div>}
      <div className="zoom">
        <button className="icon" aria-label="Thu nhỏ" onClick={() => zoomAt(1 / 1.35)}><Minus size={17} weight="bold" /></button>
        <output>{Math.round(view.z * 100)}%</output>
        <button className="icon" aria-label="Phóng to" onClick={() => zoomAt(1.35)}><Plus size={17} weight="bold" /></button>
        <button className="icon" aria-label="Vừa màn hình" title="Vừa màn hình" onClick={() => setView({ z: 1, x: 0, y: 0 })}><ArrowsIn size={17} weight="bold" /></button>
      </div>
    </div>
  )
}

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
export function resizeCrop(c: Edit['crop'], handle: string, dx: number, dy: number, k: number | null): Edit['crop'] {
  // k = tỉ lệ rộng/cao tính theo đơn vị chuẩn hoá của khung; null là tự do
  const MIN = .05
  if (handle === 'move') return { ...c, x: clamp(c.x + dx, 0, 1 - c.w), y: clamp(c.y + dy, 0, 1 - c.h) }
  let l = c.x, t = c.y, r = c.x + c.w, b = c.y + c.h
  if (handle.includes('w')) l = clamp(l + dx, 0, r - MIN)
  if (handle.includes('e')) r = clamp(r + dx, l + MIN, 1)
  if (handle.includes('n')) t = clamp(t + dy, 0, b - MIN)
  if (handle.includes('s')) b = clamp(b + dy, t + MIN, 1)
  if (k) {
    let w = r - l, h = b - t
    if (handle === 'n' || handle === 's') w = h * k; else h = w / k
    const right = !handle.includes('w'), below = !handle.includes('n')
    const mw = right ? 1 - l : r, mh = below ? 1 - t : b, f = Math.min(1, mw / w, mh / h); w *= f; h *= f
    if (right) r = l + w; else l = r - w
    if (below) b = t + h; else t = b - h
  }
  return { x: l, y: t, w: r - l, h: b - t }
}
function CropBox() {
  const c = useStore(s => s.edit.crop), ratio = useStore(s => s.ratio), start = useRef<{ x: number; y: number; c: Edit['crop'] } | null>(null)
  const kOf = () => ratio ? ratio / (viewCanvas.width / viewCanvas.height) : null
  const props = (handle: string) => ({
    onPointerDown: (e: RPtr) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); start.current = { x: e.clientX, y: e.clientY, c: useStore.getState().edit.crop } },
    onPointerMove: (e: RPtr) => { if (!start.current) return; e.stopPropagation(); const r = viewCanvas.getBoundingClientRect(), s = start.current; change({ crop: resizeCrop(s.c, handle, (e.clientX - s.x) / r.width, (e.clientY - s.y) / r.height, kOf()) }) },
    onPointerUp: () => { start.current = null; commit() }, onPointerCancel: () => { start.current = null; commit() },
    onKeyDown: (e: RKey) => { const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); change(s => ({ crop: resizeCrop(s.crop, handle, d[0] * .01, d[1] * .01, kOf()) })) } }, onKeyUp: commit,
  })
  return (
    <div className="crop" role="button" tabIndex={0} aria-label="Vùng cắt, dùng phím mũi tên để dời" style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${c.h * 100}%` }} {...props('move')}>
      <i className="third col" /><i className="third rows" />
      {HANDLES.map(h => <span key={h} className={`h ${h}`} role="button" tabIndex={0} aria-label={`Kéo góc cắt ${h}`} {...props(h)} />)}
    </div>
  )
}
