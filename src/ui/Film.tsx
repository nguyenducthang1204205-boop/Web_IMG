import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { HandPalm } from '@phosphor-icons/react'
import { CHAMPAGNE, CLOTHES, HAIRS, type Pan } from '../catalog'
import { asset } from '../engine/asset'
import { defaultEdit, hexRgb, type Edit } from '../engine/edit'
import { compileLook, lookById } from '../engine/looks'
import { Renderer } from '../engine/renderer'
import { sampleAnalysis } from '../engine/sample'
import { Range } from './controls'
import { Logo } from './Logo'
import { calm } from './motion'

/* Một cảnh quay liền: cuộn trang là kéo thanh trượt. Mọi thay đổi trên khuôn mặt do chính bộ máy của Lụa dựng ngay lúc đó. */
const FILMS = ['lua', 'sakura', 'port', 'kod400', 'fuji', 'teal', 'hoanghon', 'bw'].map(lookById)
const SHIRTS = CLOTHES.slice(0, 14)
const SEA = 'sea', GROUNDS: Pan[] = [{ name: 'Ngọc sẫm', hex: '#1d6b72' }, { name: 'Lam đêm', hex: '#2b4a8c' }, { name: 'Rêu', hex: '#5c6b34' }, { name: 'Đất nung', hex: '#b5532e' }, { name: 'Tím khói', hex: '#6d4a86' }, { name: 'Xám đá', hex: '#777a80' }]
const hex = (c: number[]) => '#' + c.map(x => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0')).join('')
const filmDye = (id: string) => { const f = compileLook(lookById(id)), a = f(.62, .3, .3), b = f(.25, .3, .42), l = (a[0] + a[1] + a[2]) / 3; return hex(a.map((x, i) => x * .6 + b[i] * .4 + (x - l) * .5)) }
const R = (a: number, b: number, x: number) => Math.min(1, Math.max(0, (x - a) / (b - a))), ease = (t: number) => t * t * (3 - 2 * t)
/** Chương c chạy xong ngay trước khi chữ của nó nằm giữa màn hình. */
const T = (c: number, p: number) => R(c - .42, c - .02, p)

export const CHAPTERS = ['Da', 'Áo', 'Tóc', 'Nền', 'Màu film'], STEP = 1.15
// Máy quay: phóng s lần, đưa điểm (fx, fy) của ảnh tới vị trí (vx, vy) của màn hình
const AR = 16 / 9
type Cam = [s: number, fx: number, fy: number, vx: number, vy: number]
const WIDE: Cam[] = [[1, .5, .5, .5, .5], [2.3, .66, .32, .7, .44], [1.08, .665, 1, .7, 1], [2.6, .66, .27, .7, .42], [1.06, .665, 1, .72, 1], [1, .5, .5, .5, .5]]
const TALL: Cam[] = [[1, .66, 1, .5, 1], [1.9, .66, .32, .5, .32], [1.6, .66, .5, .5, .34], [2.1, .66, .27, .5, .3], [1.05, .66, .6, .5, .42], [1, .66, 1, .5, .64]]

interface Choice { cloth: string; hair: string; ground: string; film: string | null }
interface Vals { wall: number; smooth: number; cloth: number; hair: number; look: number; lc: number[]; hc: number[] }
export interface FilmProps { root: RefObject<HTMLElement | null>; onDye: (hex: string, x: number, y: number) => void; onContinue: (e: Edit) => void; busy: boolean; intro: ReactNode; extra: string[] }

export function Film({ root, onDye, onContinue, busy, intro, extra }: FilmProps) {
  const stage = useRef<HTMLDivElement>(null), cam = useRef<HTMLDivElement>(null), back = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), img = useRef<HTMLImageElement>(null), wall = useRef<HTMLDivElement>(null), title = useRef<HTMLHeadingElement>(null)
  const [choice, setChoice] = useState<Choice>({ cloth: SHIRTS[7].hex, hair: HAIRS[3].hex, ground: SEA, film: null }), [own, setOwn] = useState<Record<number, number>>({})
  const [ch, setCh] = useState(0), [dial, setDial] = useState(0), [ready, setReady] = useState(false), [raw, setRaw] = useState(false), [filmId, setFilmId] = useState(FILMS[0].id)
  const st = useRef({ choice, own, raw }); st.current = { choice, own, raw }
  const eng = useRef<Renderer | null>(null), cur = useRef<Vals>({ wall: 0, smooth: 34, cloth: 0, hair: 0, look: 0, lc: hexRgb(SHIRTS[7].hex), hc: hexRgb(HAIRS[3].hex) }), last = useRef<Edit>(defaultEdit()), wake = useRef(() => {})

  useEffect(() => {
    let dead = false
    ;(async () => {
      const a = sampleAnalysis(), i = img.current!; await i.decode(); const an = await a; if (dead) return
      const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d')!.drawImage(i, 0, 0)
      const r = new Renderer(canvas.current!, new Map()); r.setSource(c); r.setOriginal(c); r.setAnalysis(an); eng.current = r; setReady(true); wake.current()
    })().catch(e => { console.warn('Không dựng được chân dung sống', e); if (!dead) stage.current?.setAttribute('data-plain', '') })
    return () => { dead = true; eng.current?.dispose(); eng.current = null }
  }, [])

  useEffect(() => {
    const scroller = root.current!, el = stage.current!, still = calm(); let raf = 0, p = -1, key = '', drawn = 0, film = FILMS[0].id, chap = 0, W = 0, H = 0, bw = 0, tall = false
    const size = () => {
      W = el.clientWidth; H = el.clientHeight; tall = W < H * 1.02 && W <= 900
      bw = tall ? Math.min(W * 2.75, H * 1.39) : Math.max(W, H * AR); cam.current!.style.width = back.current!.style.width = bw + 'px'; key = ''; go()
    }
    const frame = () => {
      raf = 0
      const { choice, own, raw } = st.current, goal = Math.min(5.3, scroller.scrollTop / (H * STEP)), P = still ? Math.min(5, Math.round(goal)) : goal
      p = p < 0 || still ? P : p + (P - p) * .16; if (Math.abs(P - p) < .0008) p = P
      const c = Math.min(5, Math.round(p)), out = scroller.scrollTop > H * STEP * 5.32 ? 6 : c; let busy = p !== P
      // Máy quay
      const shots = tall ? TALL : WIDE, i = Math.min(4, Math.floor(p)), f = ease(R(.12, .88, p - i)), a = shots[i], b = shots[i + 1] ?? a, bh = bw / AR
      // Ảnh luôn phủ kín khung; riêng màn hình dọc, hai chương cuối nhấc ảnh lên khỏi tấm điều khiển
      const spot = ([s, fx, fy, vx, vy]: Cam, n: number) => { const x = Math.min(0, Math.max(vx * W - fx * bw * s, W - bw * s)), y = vy * H - fy * bh * s; return [s, x, tall ? (n > 3 ? y : Math.max(y, H - bh * s)) : Math.min(0, Math.max(y, H - bh * s))] }
      const A = spot(a, i), B = spot(b, i + 1), m = A.map((v, k) => v + (B[k] - v) * f)
      cam.current!.style.transform = back.current!.style.transform = `translate3d(${m[1].toFixed(1)}px,${m[2].toFixed(1)}px,0) scale(${m[0].toFixed(4)})`
      title.current!.style.opacity = String(1 - R(.1, .5, p)); title.current!.style.transform = `translate3d(${(-p * 22).toFixed(2)}%,0,0)`; title.current!.style.visibility = p > .55 ? 'hidden' : ''
      el.querySelectorAll<HTMLElement>('[data-ch]').forEach(n => { const d = +n.dataset.ch! - p, o = 1 - R(.26, .46, Math.abs(d)); n.style.opacity = String(o); n.style.transform = `translate3d(0,${(d * 90).toFixed(1)}px,0)`; n.inert = o < .5; n.style.visibility = o ? '' : 'hidden' })
      // Nét chỉnh
      const rest = 1 - R(.06, .5, p), step = FILMS[Math.min(FILMS.length - 1, Math.floor(R(4.62, 5.28, p) * FILMS.length))].id, id = p > 4.6 ? choice.film ?? step : 'none'
      const want: Vals = { wall: raw || p > 4.2 || (p > 3.55 && choice.ground === SEA) ? 1 : 0, smooth: p < .55 ? 34 * rest : own[1] ?? 60 * T(1, p), cloth: p < 1.5 ? 0 : own[2] ?? 88 * T(2, p), hair: p < 2.5 ? 0 : own[3] ?? 74 * T(3, p), look: id === 'none' ? 0 : 100, lc: hexRgb(choice.cloth), hc: hexRgb(choice.hair) }
      if (id !== 'none' && id !== film) { film = id; cur.current.look = 35; setFilmId(id); if (chap === 5) onDye(filmDye(id), tall ? .5 : .75, .5) }
      const v = cur.current, near = (x: number, y: number) => { const n = x + (y - x) * (still ? 1 : .24); if (Math.abs(y - n) < .004 * Math.max(1, Math.abs(y))) return y; busy = true; return n }
      cur.current = { wall: raw ? 1 : near(v.wall, want.wall), smooth: near(v.smooth, want.smooth), cloth: near(v.cloth, want.cloth), hair: near(v.hair, want.hair), look: near(v.look, want.look), lc: v.lc.map((x, k) => near(x, want.lc[k])), hc: v.hc.map((x, k) => near(x, want.hc[k])) }
      // Người luôn đứng trước lụa; cảnh biển chỉ trải ra ở chương Nền, chương màu và lúc xem ảnh gốc
      const show = cur.current.wall, w = wall.current!.style; w.clipPath = show === 1 ? 'none' : `inset(-100% 0 0 ${((1 - show) * 100).toFixed(1)}%)`; w.visibility = show ? 'visible' : 'hidden'
      const n = cur.current, e = defaultEdit(), q = (x: number) => Math.round(x * 2) / 2
      const edit: Edit = { ...e, bg: { kind: p > 4.58 ? 'none' : 'transparent' }, lookId: film, color: { ...e.color, cloth: hex(n.lc), hair: hex(n.hc) }, v: { ...e.v, smooth: q(n.smooth), pores: 60, even: q(n.smooth * .6), whiten: q(n.smooth * .2), eyeBright: q(n.smooth * .3), acne: q(n.smooth * .5), cloth: q(n.cloth), hair: q(n.hair), look: q(n.look) } }
      const k = JSON.stringify([edit.v, edit.color, edit.lookId, edit.bg]); if (eng.current && k !== key) {
        // Máy quay chạy theo từng khung hình; nét chỉnh chỉ cần khoảng 30 lần mỗi giây nên cuộn không khựng
        const now = performance.now(); if (busy && now - drawn < 32) go(); else { key = k; drawn = now; eng.current.render(edit) }
      }
      last.current = edit
      setDial(Math.round(c === 1 ? want.smooth : c === 2 ? want.cloth : c === 3 ? want.hair : 0))
      if (out !== chap) { chap = out; setCh(c); setOwn({}); const s = st.current.choice; onDye(out === 6 || c === 0 ? CHAMPAGNE : c === 2 ? s.cloth : c === 1 ? '#a9604f' : c === 3 ? s.hair : c === 4 ? (s.ground === SEA ? GROUNDS[0].hex : s.ground) : filmDye(film), tall ? .5 : .75, .5) }
      if (busy) go()
    }
    const go = () => { if (!raf) raf = requestAnimationFrame(frame) }
    wake.current = go; const o = new ResizeObserver(size); o.observe(el); scroller.addEventListener('scroll', go, { passive: true }); size()
    return () => { cancelAnimationFrame(raf); raf = 1; o.disconnect(); scroller.removeEventListener('scroll', go) }
  }, [])
  useEffect(() => wake.current(), [choice, own, raw])

  const dyeAt = (c: string, el: Element) => { const r = el.getBoundingClientRect(), b = stage.current!.getBoundingClientRect(); onDye(c, (r.left + r.width / 2 - b.left) / b.width, 1 - (r.top + r.height / 2 - b.top) / b.height) }
  const row = (items: Pan[], on: string, k: 'cloth' | 'hair' | 'ground', label: string) => <div className="tray" role="group" aria-label={label}>{items.map(i => <button key={i.hex} className="pan" aria-label={i.name} title={i.name} aria-pressed={on === i.hex} onClick={e => { setChoice(c => ({ ...c, [k]: i.hex })); dyeAt(i.hex, e.currentTarget) }}><span className="powder" style={{ '--c': i.hex } as CSSProperties} /></button>)}</div>
  const name = (items: Pan[], h: string) => items.find(i => i.hex === h)!.name
  const jump = (n: number) => { const s = root.current!, behavior = calm() ? 'auto' as const : 'smooth' as const; n <= 5 ? s.scrollTo({ top: n * STEP * stage.current!.clientHeight, behavior }) : s.querySelectorAll('.beyond')[n - 6].scrollIntoView({ behavior }) }
  const hold = (on: boolean) => () => setRaw(on)
  const dialOf = (n: number, label: string) => <Range label={label} value={dial} def={-1} onChange={x => { setDial(x); setOwn({ [n]: x }) }} onCommit={() => {}} />
  const carry = () => { const e = last.current; onContinue({ ...e, bg: { kind: 'none' }, lookId: e.v.look ? e.lookId : 'none', v: { ...e.v, look: 100 } }) }
  return (
    <section className="film" style={{ height: `calc(${5 * STEP + 1.4} * 100svh)` }}>
      <div className="film-stage" ref={stage} data-raw={raw || undefined}>
        <div className="film-cam film-back" ref={back}><img className="film-shade" src={asset('samples/portrait-shade.webp')} width={400} height={225} alt="" /><div className="film-wall" ref={wall}><img ref={img} src={asset('samples/portrait.jpg')} width={2400} height={1350} alt="Ảnh mẫu: chàng trai đeo kính râm, mặc áo polo xám, đứng cười trước biển" fetchPriority="high" />{ready && <img className="film-raw" src={asset('samples/portrait-raw.jpg')} width={1600} height={900} alt="" />}</div></div>
        <h1 className="film-title" ref={title}><span><span>Chạm nhẹ,</span></span> <span><span>đẹp ngay.</span></span></h1>
        <div className="film-cam" ref={cam} data-ready={ready || undefined}>
          {!ready && <img src={asset('samples/portrait-cut.webp')} width={1600} height={900} alt="" fetchPriority="high" />}<canvas ref={canvas} aria-hidden="true" />
        </div>
        <header className="film-bar"><Logo />
          <nav aria-label="Xem từng phần">{[...CHAPTERS, ...extra].map((n, i) => <button key={n} aria-current={ch === i + 1 || undefined} onClick={() => jump(i + 1)}>{n}</button>)}</nav>
        </header>
        <div className="act act-hero" data-ch={0}>{intro}</div>
        <div className="act" data-ch={1}><h2>Mịn da, vẫn là bạn</h2><p>Da đều màu và dịu nắng hơn, nét mặt giữ nguyên. Kéo tới đâu thấy ngay tới đó.</p>{dialOf(1, 'Mịn da')}</div>
        <div className="act" data-ch={2}><h2>Một chiếc áo, mười bốn màu</h2><p>Nếp gấp và vệt nắng trên vải còn nguyên, chỉ màu thay đổi.</p>{row(SHIRTS, choice.cloth, 'cloth', 'Màu áo')}{dialOf(2, name(SHIRTS, choice.cloth))}</div>
        <div className="act" data-ch={3}><h2>Hôm nay tóc màu gì?</h2><p>Mười ba màu nhuộm, từng lọn vẫn giữ sáng tối. Thử ở đây trước, ra tiệm sau.</p>{row(HAIRS, choice.hair, 'hair', 'Màu tóc')}{dialOf(3, name(HAIRS, choice.hair))}</div>
        <div className="act" data-ch={4}><h2>Đổi cảnh sau lưng</h2><p>Vừa đứng trước lụa, giờ đã ra biển. Đặt người lên màu trơn, ảnh khác, hoặc để trong suốt.</p><button className="sea" aria-pressed={choice.ground === SEA} onClick={() => setChoice(c => ({ ...c, ground: SEA }))}><img src={asset('samples/portrait-raw.jpg')} alt="" loading="lazy" />Cảnh biển</button>{row(GROUNDS, choice.ground, 'ground', 'Màu nền')}</div>
        <div className="act" data-ch={5}><h2 aria-live="polite">{lookById(filmId).name}</h2><p>Một trong bốn mươi bộ màu có sẵn. Chạm một lần, cả tấm ảnh đổi không khí.</p>
          <div className="reel" role="group" aria-label="Bộ màu">{FILMS.map(l => <button key={l.id} aria-pressed={filmId === l.id} onClick={() => setChoice(c => ({ ...c, film: l.id }))}>{l.name}</button>)}</div>
          <button className="ghost" disabled={busy} onClick={carry}>Chỉnh tiếp ảnh này</button></div>
        <button className="film-hold" aria-pressed={raw} disabled={!ready} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setRaw(true) }} onPointerUp={hold(false)} onPointerLeave={hold(false)} onPointerCancel={hold(false)} onContextMenu={e => e.preventDefault()}
          onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setRaw(true) } }} onKeyUp={hold(false)} onBlur={hold(false)}><HandPalm size={18} weight="fill" />{raw ? 'Đây là ảnh gốc' : 'Giữ để xem ảnh gốc'}</button>
      </div>
    </section>
  )
}
