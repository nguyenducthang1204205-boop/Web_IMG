import { useEffect, useRef, useState, type CSSProperties } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { ArrowsHorizontal, ImageSquare, ShieldCheck } from '@phosphor-icons/react'
import { asset } from '../engine/asset'
import type { Edit } from '../engine/edit'
import { sampleAnalysis } from '../engine/sample'
import { clearDraft, loadDraft, type Draft } from '../storage'
import { openImage, openUrl, useStore } from '../store'
import { CHAMPAGNE } from '../catalog'
import { Film } from './Film'
import { calm } from './motion'
import { Rub } from './Rub'
import { createSilk, type Silk } from './silk'

gsap.registerPlugin(useGSAP)

function Compare({ name, before, after, w, h, at, alt }: { name: string; before: string; after: string; w: number; h: number; at: number; alt: string }) {
  const [x, setX] = useState(at)
  return (
    <div className="compare" style={{ '--x': `${x}%`, aspectRatio: `${w}/${h}` } as CSSProperties}>
      <img src={asset(`samples/${after}`)} width={w} height={h} alt={alt} loading="lazy" />
      <img className="compare-old" src={asset(`samples/${before}`)} width={w} height={h} alt="" loading="lazy" />
      <span className="compare-line" aria-hidden="true"><i><ArrowsHorizontal size={20} weight="bold" /></i></span>
      <input type="range" min={0} max={100} value={x} aria-label={`Vạch so sánh trước và sau: ${name}`} onChange={e => setX(+e.target.value)} />
      <span className="compare-tag" data-hide={x < 14 || undefined}>Trước</span><span className="compare-tag after" data-hide={x > 86 || undefined}>Sau</span>
    </div>
  )
}

export function Start() {
  const loading = useStore(s => s.loading), error = useStore(s => s.error)
  const input = useRef<HTMLInputElement>(null), root = useRef<HTMLElement>(null), cloth = useRef<HTMLCanvasElement>(null), silk = useRef<Silk | null>(null)
  const [draft, setDraft] = useState<Draft>(), [over, setOver] = useState(false), [shade, setShade] = useState(CHAMPAGNE)
  useEffect(() => { loadDraft().then(setDraft).catch(() => {}) }, [])
  useEffect(() => { const s = silk.current = createSilk(cloth.current!, CHAMPAGNE, calm()); return () => { s?.destroy(); silk.current = null } }, [])
  // Một nhịp mở màn duy nhất: tiêu đề trồi lên phía sau, nhân vật bước vào phía trước
  const { contextSafe } = useGSAP(() => {
    if (calm()) return
    gsap.timeline({ defaults: { ease: 'expo.out' } })
      .from('.film-title>span>span', { yPercent: 110, duration: 1.4, stagger: .12 })
      .from('.film-cam>*', { scale: 1.06, duration: 2, clearProps: 'transform' }, 0)
      .from('.act-hero>*', { autoAlpha: 0, duration: .8, ease: 'none', stagger: .12, clearProps: 'all' }, .8)
  }, { scope: root })
  const wave = useRef<gsap.core.Tween | null>(null)
  const dye = contextSafe((hex: string, x: number, y: number) => {
    const s = silk.current; setShade(hex); if (!s) return
    wave.current?.kill(); s.dye(hex); const k = { t: 0 }
    if (calm()) { s.set(1, x, y); s.draw() } else { s.set(0, x, y); wave.current = gsap.to(k, { t: 1, duration: 1.5, ease: 'power2.out', onUpdate: () => s.set(k.t, x, y) }) }
  })
  const carryOn = async (e: Edit) => {
    useStore.setState({ loading: true, error: '' })
    try { const [a, r] = await Promise.all([sampleAnalysis(), fetch(asset('samples/portrait.jpg'))]); if (!r.ok) throw 0; await openImage(await r.blob(), 'chan-dung-mau.jpg', undefined, { analysis: a, edit: e, tool: 'makeup' }); useStore.setState({ makeup: 'cloth' }) }
    catch { useStore.setState({ loading: false, error: 'Không tải được ảnh mẫu. Kiểm tra kết nối rồi thử lại.' }) }
  }
  const choose = () => input.current!.click()
  const cta = <button className="cta" disabled={loading} onClick={choose}><ImageSquare size={24} weight="fill" />{loading ? 'Đang mở ảnh…' : 'Chọn ảnh'}</button>
  return (
    <main className="start" ref={root} style={{ '--shade': shade } as CSSProperties} data-over={over || undefined} onDragEnter={() => setOver(true)} onDragLeave={e => { if (!e.relatedTarget) setOver(false) }} onDrop={() => setOver(false)}>
      <div className="silk-fix" aria-hidden="true"><canvas className="silk" ref={cloth} /></div>
      <Film root={root} onDye={dye} onContinue={carryOn} busy={loading} extra={['Xoá vật', 'Ảnh cũ']} intro={<div className="act-open">
        <p className="lead">Mịn da, đổi màu áo, màu tóc, thay nền. Kéo một thanh là xong.</p>
        <div className="act-row">{cta}<p className="safe"><ShieldCheck size={20} weight="fill" />Ảnh ở lại trên máy bạn.<span><br />Thả hoặc dán ảnh vào đây cũng được.</span></p></div>
        {error && <p className="hero-error" role="alert">{error}</p>}
        {draft && <div className="draft"><span>Đang làm dở <b>{draft.name}</b></span><button className="ghost" disabled={loading} onClick={() => openImage(draft.blob, draft.name, draft)}>Làm tiếp</button><button className="plain" onClick={() => { clearDraft().catch(() => {}); setDraft(undefined) }}>Bỏ</button></div>}
      </div>} />
      <input ref={input} type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; if (f) openImage(f, f.name); e.target.value = '' }} />

      <section className="beyond vanish">
        <header><h2>Xoá người lạ khỏi ảnh</h2><p>Quệt lên người trên thuyền để thử. Trong Lụa, bạn tô lên thứ muốn bỏ, AI vẽ bù phần nền phía sau.</p></header>
        <Rub />
      </section>

      <section className="beyond again">
        <div><h2>Ảnh xưa trong trẻo lại</h2><p>Tìm và xoá vết xước, kéo màu ố vàng về tự nhiên, rồi làm nét và phóng to. Tấm này được làm cũ có chủ đích để minh hoạ.</p></div>
        <Compare name="phục hồi ảnh cũ" before="old-before.jpg" after="old-after.jpg" w={1200} h={1000} at={50} alt="Ảnh chàng trai bên biển đã hết vết xước và trở lại màu tự nhiên" />
      </section>

      <section className="finale">
        <h2>Giờ tới ảnh của bạn</h2>
        <p>Không máy chủ, không tài khoản. Mọi phép chỉnh, kể cả AI, chạy trên chính điện thoại hoặc máy tính của bạn.</p>
        <div className="act-row">{cta}<button className="ghost" disabled={loading} onClick={() => openUrl(asset('samples/landscape.jpg'), 'phong-canh-mau.jpg')}>Thử với ảnh phong cảnh</button></div>
        <footer>Ảnh thuyền của Alexey Topolyanskiy và ảnh phong cảnh của Roberto Nickson (Unsplash).</footer>
      </section>
    </main>
  )
}
