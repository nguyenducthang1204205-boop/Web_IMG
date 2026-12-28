import { useEffect, useRef, useState, type ComponentType, type CSSProperties, type PointerEvent as RPtr } from 'react'
import { ArrowClockwise, ArrowCounterClockwise, Bandaids, Eraser, FlipHorizontal, FlipVertical, HandGrabbing, IdentificationCard, ImageSquare, MagicWand, Plus, Trash } from '@phosphor-icons/react'
import { BG_GRADS, BG_SOLID, BLUSHES, CLOTHES, FONTS, HAIRS, LENSES, LIPS, RECIPES, SHADOWS, TEXT_COLORS, TONES, type Pan } from '../catalog'
import { curveSampler, DEFAULT_V, defaultEdit, FULL_CROP, HUES, type Curves, type Edit, type Hue, type NumKey, type Point, type TextItem } from '../engine/edit'
import { cropForRatio, frameSize } from '../engine/geometry'
import { compileLook, LOOK_GROUPS, LOOKS } from '../engine/looks'
import { cancelMl } from '../engine/ml'
import { addBackground, apply, autoLight, change, clearMask, commit, detectScratches, enhancePhoto, isCropped, removeMasked, restoreColor, resetAll, session, snapshot, toast, useStore, type Tool } from '../store'
import { Histogram } from './Histogram'
import { Pans, Range, Section, Slider, Tabs } from './controls'

const BEAUTY: NumKey[] = ['smooth', 'pores', 'acne', 'even', 'whiten', 'rosy', 'shine', 'tone', 'darkCircle', 'eyeBright', 'eyeDetail', 'teeth', 'lip', 'lipGloss', 'blush', 'shadowEye', 'liner', 'brow', 'contour', 'highlight', 'lens', 'hair', 'slim', 'jaw', 'chin', 'forehead', 'smallFace', 'eyeSize', 'eyeGap', 'noseSlim', 'noseLift', 'mouthSize', 'lipPlump', 'smile']

function NeedFace({ skin }: { skin?: boolean }) {
  const ai = useStore(s => s.ai), person = useStore(s => s.hasPerson)
  if (ai === 'running') return <p className="note">Đang nhận diện khuôn mặt, vài giây nữa thanh trượt sẽ có tác dụng.</p>
  if (ai === 'none') return <p className="note">{skin && person ? 'Không thấy khuôn mặt rõ, nên chỉ phần da nói chung được chỉnh. Mắt, răng cần ảnh thấy rõ mặt.' : 'Không thấy khuôn mặt rõ trong ảnh. Hãy thử ảnh chụp gần hơn, thấy đủ hai mắt.'}</p>
  if (ai === 'error') return <p className="note">Chưa tải được bộ nhận diện. Kiểm tra kết nối rồi bấm Thử lại ở thanh trên.</p>
  return null
}

/** Thẻ làm đẹp một chạm, xem trước ngay trên khuôn mặt trong ảnh. */
function RecipeFace({ id, turn }: { id: string; turn: number }) {
  const cv = useRef<HTMLCanvasElement>(null), ai = useStore(s => s.ai), name = useStore(s => s.name)
  useEffect(() => {
    if (ai === 'running') return
    const r = RECIPES.find(r => r.id === id)!, d = defaultEdit(), t = setTimeout(() => { if (cv.current) { snapshot({ ...d, v: { ...d.v, ...r.v, ...(r.look ? { look: 70 } : {}) }, color: { ...d.color, ...r.color } as Edit['color'], lookId: r.look ?? 'none' }, cv.current); cv.current.dataset.ready = '' } }, 120 + turn * 110)
    return () => clearTimeout(t)
  }, [ai, name])
  return <canvas ref={cv} width={176} height={212} aria-hidden="true" />
}
function Quick() {
  const v = useStore(s => s.edit.v), [strength, setStrength] = useState(100), [on, setOn] = useState<string | null>(null)
  const use = (id: string, s: number, live = false) => {
    const r = RECIPES.find(r => r.id === id)!, base = Object.fromEntries(BEAUTY.map(k => [k, DEFAULT_V[k]]))
    const scaled = Object.fromEntries(Object.entries(r.v).map(([k, x]) => [k, k === 'pores' || k === 'lipGloss' ? x : Math.min(100, Math.round(x! * s / 100))]))
    ;(live ? change : apply)(e => ({ v: { ...e.v, ...base, ...scaled, ...(r.look ? { look: Math.min(100, Math.round(s * .7)) } : {}) }, color: { ...e.color, ...r.color } as Edit['color'], ...(r.look ? { lookId: r.look } : {}) }))
    setOn(id)
  }
  const active = on && v.smooth === Math.min(100, Math.round(RECIPES.find(r => r.id === on)!.v.smooth! * strength / 100)) ? on : null
  return <>
    <Section title="Cân sáng">
      <button className="btn wide-btn" onClick={() => { apply(e => ({ v: { ...e.v, ...autoLight() } })); toast('Đã cân sáng. Tinh chỉnh thêm trong Chỉnh màu.') }}><MagicWand size={20} weight="fill" />Tự động cân sáng và màu</button>
    </Section>
    <Section title="Làm đẹp một chạm">
      <NeedFace skin />
      <div className="recipes">{RECIPES.map((r, i) => <button key={r.id} title={r.note} aria-pressed={active === r.id} onClick={() => use(r.id, strength)}>
<RecipeFace id={r.id} turn={i} /><span>{r.name}</span></button>)}</div>
      {active && <p className="note">{RECIPES.find(r => r.id === active)!.note}</p>}
      {active && <Range label="Độ đậm" value={strength} min={20} max={150} def={100} onChange={s => { setStrength(s); use(active, s, true) }} />}
    </Section>
    <Section title="Làm lại từ đầu"><button className="btn wide-btn" onClick={() => { resetAll(); toast('Đã đưa ảnh về ban đầu. Bấm Hoàn tác nếu đổi ý.') }}><ArrowCounterClockwise size={18} />Bỏ mọi chỉnh sửa</button></Section>
  </>
}

const pickColor = (which: keyof Edit['color'], k?: NumKey, amount = 60) => (hex: string) => apply(e => ({ color: { ...e.color, [which]: hex }, v: k && !e.v[k] ? { ...e.v, [k]: amount } : e.v }))
const togglePan = (which: keyof Edit['color'], k: NumKey, amount: number) => (hex: string) => apply(e => {
  const same = e.color[which] === hex && e.v[k] > 0
  return { color: { ...e.color, [which]: hex }, v: { ...e.v, [k]: same ? 0 : e.v[k] || amount } }
})

function Skin() {
  const { v, color } = useStore(s => s.edit)
  return <>
    <NeedFace skin />
    <Section title="Mịn da" keys={['smooth', 'pores', 'acne', 'even', 'shine']}>
      <Slider k="smooth" label="Mịn da" /><Slider k="pores" label="Giữ kết cấu da" /><Slider k="acne" label="Mờ mụn, thâm" /><Slider k="even" label="Đều màu da" /><Slider k="shine" label="Bớt bóng dầu" />
    </Section>
    <Section title="Trắng da" keys={['whiten', 'rosy', 'tone']}>
      <Slider k="whiten" label="Trắng da" track="linear-gradient(90deg,#b98a6c,#e3bfa6,#fbeee7)" /><Slider k="rosy" label="Hồng hào" track="linear-gradient(90deg,#ecd3c2,#f2a9a6)" />
      <h4>Tông da</h4>
      <Pans label="Tông da" items={TONES} value={v.tone ? color.tone : null} onPick={togglePan('tone', 'tone', 45)} />
      <Slider k="tone" label="Độ đậm tông da" />
    </Section>
    <Section title="Mắt và răng" keys={['darkCircle', 'eyeBright', 'eyeDetail', 'teeth']}>
      <Slider k="darkCircle" label="Mờ quầng thâm" /><Slider k="eyeBright" label="Sáng mắt" /><Slider k="eyeDetail" label="Nét mắt" /><Slider k="teeth" label="Trắng răng" />
    </Section>
  </>
}

function Makeup() {
  const { v, color, clothPick } = useStore(s => s.edit), picking = useStore(s => s.picking)
  useEffect(() => () => useStore.setState({ picking: false }), [])
  const tab = useStore(s => s.makeup), setTab = (makeup: typeof tab) => useStore.setState({ makeup })
  return <>
    {tab !== 'cloth' && <NeedFace />}
    <Tabs label="Vùng trang điểm" value={tab} onChange={setTab} items={[['lip', 'Son'], ['cheek', 'Má'], ['eye', 'Mắt'], ['lens', 'Kính'], ['hair', 'Tóc'], ['cloth', 'Áo']]} />
    {tab === 'lip' && <Section title="Màu son" keys={['lip', 'lipGloss']}><Pans custom label="Màu son" items={LIPS} value={v.lip ? color.lip : null} onPick={togglePan('lip', 'lip', 65)} /><Slider k="lip" label="Độ đậm son" /><Slider k="lipGloss" label="Độ bóng" /></Section>}
    {tab === 'cheek' && <><Section title="Má hồng" keys={['blush']}><Pans custom label="Má hồng" items={BLUSHES} value={v.blush ? color.blush : null} onPick={togglePan('blush', 'blush', 50)} /><Slider k="blush" label="Độ đậm má hồng" /></Section>
      <Section title="Khối mặt" keys={['contour', 'highlight']}><Slider k="contour" label="Tạo khối" /><Slider k="highlight" label="Bắt sáng" /></Section></>}
    {tab === 'eye' && <><Section title="Phấn mắt" keys={['shadowEye']}><Pans custom label="Phấn mắt" items={SHADOWS} value={v.shadowEye ? color.shadowEye : null} onPick={togglePan('shadowEye', 'shadowEye', 55)} /><Slider k="shadowEye" label="Độ đậm phấn mắt" /></Section>
      <Section title="Viền mắt, chân mày" keys={['liner', 'brow']}><Slider k="liner" label="Kẻ mắt" /><Slider k="brow" label="Đậm chân mày" /></Section></>}
    {tab === 'lens' && <Section title="Kính áp tròng" keys={['lens']}><Pans custom label="Màu mắt" items={LENSES} value={v.lens ? color.lens : null} onPick={togglePan('lens', 'lens', 60)} /><Slider k="lens" label="Độ đậm màu mắt" /></Section>}
    {tab === 'hair' && <Section title="Nhuộm tóc" keys={['hair']}><Pans custom label="Màu tóc" items={HAIRS} value={v.hair ? color.hair : null} onPick={togglePan('hair', 'hair', 60)} /><Slider k="hair" label="Độ đậm màu tóc" /></Section>}
    {tab === 'cloth' && <Section title="Đổi màu quần áo" keys={['cloth']}><Pans custom label="Màu quần áo" items={CLOTHES} value={v.cloth ? color.cloth : null} onPick={togglePan('cloth', 'cloth', 85)} /><Slider k="cloth" label="Độ đậm màu vải" /><div className="row"><button className="btn small" aria-pressed={!clothPick && !picking} onClick={() => { useStore.setState({ picking: false }); apply({ clothPick: null }) }}>Mọi quần áo</button><button className="btn small" aria-pressed={!!clothPick || picking} onClick={() => useStore.setState({ picking: true })}>Chỉ một món</button></div><p className="note" role="status">{picking ? 'Giờ chạm vào món đồ trên ảnh.' : clothPick ? 'Đang đổi riêng món bạn đã chạm. Bấm lại Chỉ một món để chọn món khác.' : 'Màu lem ra ngoài, hoặc chỉ muốn đổi áo mà giữ quần? Bấm Chỉ một món.'}</p><p className="note">Giữ nguyên nếp vải. Vải gần đen khó đổi sang màu sáng.</p></Section>}
  </>
}

function Shape() {
  return <>
    <NeedFace />
    <Section title="Gương mặt" keys={['slim', 'jaw', 'chin', 'forehead', 'smallFace']}>
      <Slider k="slim" label="Thon mặt" min={-50} /><Slider k="jaw" label="Hàm V-line" min={-50} /><Slider k="smallFace" label="Mặt nhỏ" min={-50} /><Slider k="chin" label="Độ dài cằm" min={-100} /><Slider k="forehead" label="Độ cao trán" min={-100} />
    </Section>
    <Section title="Mắt" keys={['eyeSize', 'eyeGap']}><Slider k="eyeSize" label="Mắt to" min={-50} /><Slider k="eyeGap" label="Khoảng cách hai mắt" min={-100} /></Section>
    <Section title="Mũi" keys={['noseSlim', 'noseLift']}><Slider k="noseSlim" label="Thon mũi" min={-50} /><Slider k="noseLift" label="Nâng đầu mũi" min={-50} /></Section>
    <Section title="Miệng" keys={['mouthSize', 'lipPlump', 'smile']}><Slider k="mouthSize" label="Cỡ miệng" min={-100} /><Slider k="lipPlump" label="Môi dày" min={-50} /><Slider k="smile" label="Nhếch khoé cười" min={-50} /></Section>
    <p className="note">Muốn chỉnh eo, tay hay chi tiết khác, dùng cọ Đẩy trong Chấm sửa.</p>
  </>
}

function BrushTabs() {
  return <Tabs label="Loại cọ" value={useStore(s => s.brush)} onChange={b => useStore.setState({ brush: b })} items={[['erase', 'Xoá vật'], ['heal', 'Chấm mụn'], ['push', 'Đẩy nắn']]} />
}
function Busy() {
  const busy = useStore(s => s.busy); if (!busy) return null
  return <div className="busy" role="status"><span>{busy.label}… {Math.round(busy.value * 100)}%</span><progress max={1} value={busy.value} aria-label={busy.label} /><button className="text-btn" onClick={cancelMl}>Dừng</button></div>
}
function Erase() {
  const { brushSize, maskMode, hasMask, busy } = useStore()
  return <Section title="Xoá vật thể, người lạ, dây điện">
    <p className="note big-note"><Eraser size={26} />Tô kín thứ cần xoá, cả bóng của nó. AI sẽ vẽ bù phần nền phía sau.</p>
    <Tabs label="Cọ tô" value={maskMode} onChange={m => useStore.setState({ maskMode: m })} items={[['add', 'Tô thêm'], ['cut', 'Tẩy bớt']]} />
    <Range label="Cỡ cọ" value={brushSize} min={8} max={100} def={26} onChange={x => useStore.setState({ brushSize: x })} onCommit={() => {}} />
    <Busy />
    {!busy && <><button className="btn primary wide-btn" disabled={!hasMask} onClick={removeMasked}><Eraser size={20} weight="fill" />Xoá vùng đã tô</button><div className="row"><button className="btn small" disabled={!hasMask} onClick={clearMask}>Bỏ vùng tô</button></div></>}
    <p className="note">Còn sót thì tô lại chỗ đó và xoá lần nữa. Lần đầu cần tải bộ AI khoảng 45 MB, sau đó dùng lại không phải tải.</p>
  </Section>
}
function Restore() {
  const busy = useStore(s => s.busy), base = useStore(s => s.edit.base), big = session.first && Math.max(session.first.width, session.first.height) > 1800
  return <>
    <Section title="Màu phai, ố vàng"><p className="note">Kéo màu về đủ sáng tối, bớt ám vàng.</p><button className="btn wide-btn" onClick={() => { restoreColor(); toast('Đã phục hồi màu. Tinh chỉnh thêm trong Chỉnh màu.') }}><MagicWand size={20} weight="fill" />Phục hồi màu</button></Section>
    <Section title="Vết xước, nếp gấp"><p className="note">Tự tìm vết xước thẳng rồi tô đỏ để bạn xem lại trước khi xoá.</p><button className="btn wide-btn" disabled={!!busy} onClick={() => { if (!detectScratches()) toast('Không thấy vết xước rõ. Bạn có thể tự tô trong Chấm sửa.') }}><Bandaids size={20} />Tìm vết xước</button></Section>
    <Section title="Làm nét và phóng to"><p className="note">AI phóng ảnh tối đa 4 lần, giảm mờ và nhiễu. Nên xoá vết xước trước.{big ? ' Ảnh này đã lớn, chỉ nên dùng khi nó bị mờ.' : ''}</p>
      <Busy />{!busy && <button className="btn primary wide-btn" disabled={!!base} onClick={enhancePhoto}>{base ? 'Đã làm nét' : 'Làm nét ảnh'}</button>}
      <p className="note">Có thể mất từ vài giây đến hơn một phút tuỳ máy. Khuôn mặt quá mờ thì AI chỉ đoán được phần nào.</p></Section>
    <Section title="Hạt, nhiễu" keys={['denoise']}><Slider k="denoise" label="Khử nhiễu" /></Section>
  </>
}
function Touch() {
  const { brush, brushSize, pushPower, edit } = useStore()
  if (brush === 'erase') return <><BrushTabs /><Erase /></>
  return <>
    <BrushTabs />
    <Section title={brush === 'heal' ? 'Xoá mụn, nốt ruồi, vết nhỏ' : 'Đẩy nắn bằng tay'}>
      <p className="note big-note">{brush === 'heal' ? <><Bandaids size={26} />Chạm vào vết cần xoá. Chỉnh cọ chỉ lớn hơn vết một chút.</> : <><HandGrabbing size={26} />Kéo trên ảnh để đẩy vào hoặc ra: eo, tay, tóc, áo. Nhiều nét ngắn đẹp hơn một nét dài.</>}</p>
      <Range label="Cỡ cọ" value={brushSize} min={8} max={100} def={26} onChange={x => useStore.setState({ brushSize: x })} onCommit={() => {}} />
      {brush === 'push' && <Range label="Lực đẩy" value={pushPower} min={10} def={60} onChange={x => useStore.setState({ pushPower: x })} onCommit={() => {}} />}
      <p className="note">Lăn chuột hoặc chụm hai ngón để phóng to. Cọ giữ nguyên cỡ trên màn hình nên phóng càng gần, sửa càng kỹ.</p>
      {brush === 'heal' ? <button className="btn wide-btn" disabled={!edit.heals.length} onClick={() => apply({ heals: [] })}>Bỏ {edit.heals.length || ''} chỗ đã xoá</button> : <button className="btn wide-btn" disabled={!edit.pushes.length} onClick={() => apply({ pushes: [] })}>Bỏ mọi nét đẩy</button>}
    </Section>
  </>
}

function Looks() {
  const id = useStore(s => s.edit.lookId), ai = useStore(s => s.ai), [group, setGroup] = useState<string>(LOOKS.find(l => l.id === id)?.group || LOOK_GROUPS[0]), box = useRef<HTMLDivElement>(null)
  const list = [LOOKS[0], ...LOOKS.filter(l => l.group === group)]
  useEffect(() => {
    // Ảnh nhỏ lấy từ chính ảnh đang mở, căn vào khuôn mặt nếu có
    const s = session.preview, W = 132, H = 160, c = document.createElement('canvas'); c.width = W; c.height = H
    const f = session.analysis?.faces[0], g = c.getContext('2d', { willReadFrequently: true })!
    let sh = Math.min(s.height, s.width * H / W); if (f) sh = Math.min(sh, Math.abs(f[152].y - f[10].y) * s.height * 2)
    const sw = sh * W / H, cx = f ? f[1].x * s.width : s.width / 2, cy = f ? f[1].y * s.height : s.height / 2
    g.imageSmoothingQuality = 'high'; g.drawImage(s, Math.max(0, Math.min(s.width - sw, cx - sw / 2)), Math.max(0, Math.min(s.height - sh, cy - sh / 2)), sw, sh, 0, 0, W, H)
    const src = g.getImageData(0, 0, W, H)
    box.current!.querySelectorAll('canvas').forEach((cv, i) => {
      const k = list[i], out = new ImageData(new Uint8ClampedArray(src.data), W, H)
      if (k.id !== 'none') { const fn = compileLook(k), d = out.data; for (let j = 0; j < d.length; j += 4) { const [r, gg, b] = fn(d[j] / 255, d[j + 1] / 255, d[j + 2] / 255); d[j] = r * 255; d[j + 1] = gg * 255; d[j + 2] = b * 255 } }
      cv.getContext('2d')!.putImageData(out, 0, 0)
    })
  }, [group, ai])
  return <>
    <div className="chips" role="group" aria-label="Nhóm màu">{LOOK_GROUPS.map(g => <button key={g} aria-pressed={g === group} onClick={() => setGroup(g)}>{g}</button>)}</div>
    {id !== 'none' && <Slider k="look" label="Độ đậm bộ màu" />}
    <div className="looks" ref={box}>{list.map(l => <button key={l.id} aria-pressed={id === l.id} onClick={() => apply({ lookId: l.id })}><canvas width={132} height={160} aria-hidden="true" /><span>{l.name}</span></button>)}</div>
  </>
}

const HUE_INFO: Record<Hue, [string, string]> = { red: ['Đỏ', '#d8433f'], orange: ['Cam (da)', '#e58a42'], yellow: ['Vàng', '#e4c443'], green: ['Lục', '#55a156'], aqua: ['Ngọc', '#47b0b0'], blue: ['Lam', '#3f72d0'], purple: ['Tím', '#8457c4'], pink: ['Hồng', '#d6559c'] }
function Hsl() {
  const [h, setH] = useState<Hue>('orange'), val = useStore(s => s.edit.hsl[h]), i = HUES.indexOf(h)
  const set = (k: number) => (x: number) => change(e => ({ hsl: { ...e.hsl, [h]: e.hsl[h].map((o, j) => j === k ? x : o) as Edit['hsl'][Hue] } }))
  const c = HUE_INFO[h][1], a = HUE_INFO[HUES[(i + 7) % 8]][1], b = HUE_INFO[HUES[(i + 1) % 8]][1]
  return <Section title="Từng màu" action={<button className="text-btn" onClick={() => apply({ hsl: defaultEdit().hsl })}>Đặt lại cả 8 màu</button>}>
    <div className="hue-pans" role="group" aria-label="Chọn dải màu">{HUES.map(x => <button key={x} className="pan" aria-pressed={h === x} aria-label={HUE_INFO[x][0]} title={HUE_INFO[x][0]} onClick={() => setH(x)}><span className="powder" style={{ '--c': HUE_INFO[x][1] } as CSSProperties} /></button>)}</div>
    <h4>{HUE_INFO[h][0]}</h4>
    <Range label="Sắc độ" value={val[0]} min={-100} track={`linear-gradient(90deg,${a},${c},${b})`} onChange={set(0)} />
    <Range label="Đậm nhạt" value={val[1]} min={-100} track={`linear-gradient(90deg,#8d8d8f,${c})`} onChange={set(1)} />
    <Range label="Sáng tối" value={val[2]} min={-100} track={`linear-gradient(90deg,#1c1c1e,${c},#fff)`} onChange={set(2)} />
  </Section>
}

const CH: [keyof Curves, string, string][] = [['rgb', 'Sáng', 'var(--ink)'], ['r', 'Đỏ', '#d23b3b'], ['g', 'Lục', '#2f9150'], ['b', 'Lam', '#3568d4']]
function CurveEditor() {
  const curves = useStore(s => s.edit.curves), [ch, setCh] = useState<keyof Curves>('rgb'), drag = useRef(-1), svg = useRef<SVGSVGElement>(null)
  const pts = curves[ch], f = curveSampler(pts), color = CH.find(c => c[0] === ch)![2]
  const setPts = (p: Point[]) => change(e => ({ curves: { ...e.curves, [ch]: p } }))
  const at = (e: RPtr): Point => { const r = svg.current!.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height))] }
  const place = (i: number, x: number, y: number) => { const p = pts.map(q => [...q] as Point), n = p.length; p[i] = [i === 0 ? 0 : i === n - 1 ? 1 : Math.min(p[i + 1][0] - .03, Math.max(p[i - 1][0] + .03, x)), Math.min(1, Math.max(0, y))]; setPts(p) }
  const down = (e: RPtr) => {
    svg.current!.setPointerCapture(e.pointerId); const [x, y] = at(e)
    let i = pts.findIndex(p => Math.hypot(p[0] - x, p[1] - y) < .07)
    if (i < 0 && pts.length < 8 && x > .03 && x < .97) { i = pts.findIndex(p => p[0] > x); if (pts[i][0] - x < .03 || x - pts[i - 1][0] < .03) return; setPts([...pts.slice(0, i), [x, y], ...pts.slice(i)]) }
    drag.current = i
  }
  const d = Array.from({ length: 65 }, (_, i) => `${i ? 'L' : 'M'}${i / 64 * 200} ${200 - Math.min(1, Math.max(0, f(i / 64))) * 200}`).join('')
  const S = (a: number): Point[] => [[0, 0], [.25, .25 - a], [.75, .75 + a], [1, 1]]
  return <Section title="Đường cong" action={<button className="text-btn" onClick={() => apply({ curves: defaultEdit().curves })}>Đặt lại</button>}>
    <Tabs label="Kênh" value={ch} onChange={setCh} items={CH.map(c => [c[0], c[1]])} />
    <svg ref={svg} className="curve" viewBox="0 0 200 200" onPointerDown={down} onPointerMove={e => { if (e.buttons && drag.current >= 0) place(drag.current, ...at(e)) }} onPointerUp={() => { drag.current = -1; commit() }}>
      <path d="M50 0V200M100 0V200M150 0V200M0 50H200M0 100H200M0 150H200" className="grid" /><path d={d} fill="none" stroke={color} strokeWidth="2.2" />
      {pts.map((p, i) => <circle key={i} cx={p[0] * 200} cy={200 - p[1] * 200} r="5.5" fill={color} tabIndex={0} role="slider" aria-label={`Điểm ${i + 1}`} aria-valuenow={Math.round(p[1] * 100)}
        onDoubleClick={() => { if (i && i < pts.length - 1) { setPts(pts.filter((_, j) => j !== i)); commit() } }}
        onKeyDown={e => { const m = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, number[]>)[e.key]; if (m) { e.preventDefault(); place(i, p[0] + m[0] * .01, p[1] + m[1] * .01) } if (e.key === 'Delete' && i && i < pts.length - 1) { setPts(pts.filter((_, j) => j !== i)); commit() } }} onKeyUp={commit} />)}
    </svg>
    <div className="row">{([['Tương phản nhẹ', S(.04)], ['Tương phản mạnh', S(.09)], ['Phim mờ', [[0, .09], [.3, .3], [1, .95]]]] as [string, Point[]][]).map(([n, p]) => <button key={n} className="btn small" onClick={() => apply(e => ({ curves: { ...e.curves, rgb: p } }))}>{n}</button>)}</div>
    <p className="note">Chạm lên đường để thêm điểm, chạm đúp để xoá điểm.</p>
  </Section>
}
const RAINBOW = 'linear-gradient(90deg,#e33,#ee3,#3d3,#3ee,#33e,#e3e,#e33)'

function Adjust() {
  const [tab, setTab] = useState<'light' | 'color' | 'detail' | 'curve'>('light')
  return <>
    <Tabs label="Nhóm chỉnh" value={tab} onChange={setTab} items={[['light', 'Sáng'], ['color', 'Màu'], ['detail', 'Nét'], ['curve', 'Nâng cao']]} />
    {tab !== 'curve' && <Histogram />}
    {tab === 'light' && <Section title="Ánh sáng" keys={['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks']} action={<button className="text-btn" onClick={() => apply(e => ({ v: { ...e.v, ...autoLight() } }))}>Tự động</button>}>
      <Slider k="exposure" label="Độ sáng" min={-100} track="linear-gradient(90deg,#1c1c1e,#8a8a8c,#fff)" /><Slider k="contrast" label="Tương phản" min={-100} /><Slider k="highlights" label="Vùng sáng" min={-100} /><Slider k="shadows" label="Vùng tối" min={-100} /><Slider k="whites" label="Điểm trắng" min={-100} /><Slider k="blacks" label="Điểm đen" min={-100} />
    </Section>}
    {tab === 'color' && <><Section title="Màu chung" keys={['temp', 'tint', 'vibrance', 'saturation']}>
      <Slider k="temp" label="Lạnh, ấm" min={-100} track="linear-gradient(90deg,#4f8fdc,#e6e6e6,#efa83e)" /><Slider k="tint" label="Lục, hồng" min={-100} track="linear-gradient(90deg,#55b06a,#e6e6e6,#d15bb0)" /><Slider k="vibrance" label="Tươi màu" min={-100} track="linear-gradient(90deg,#9a9a9c,#d98a7c,#4f9fd0)" /><Slider k="saturation" label="Bão hoà" min={-100} track="linear-gradient(90deg,#9a9a9c,#e0533d,#2d7fe0)" />
    </Section><Hsl /></>}
    {tab === 'detail' && <Section title="Độ nét" keys={['clarity', 'texture', 'sharpen', 'dehaze', 'denoise']}>
      <Slider k="sharpen" label="Làm nét" /><Slider k="clarity" label="Độ trong" min={-100} /><Slider k="texture" label="Kết cấu" min={-100} /><Slider k="dehaze" label="Khử mù" min={-100} /><Slider k="denoise" label="Khử nhiễu" />
    </Section>}
    {tab === 'curve' && <><CurveEditor /><Section title="Phủ màu theo vùng sáng" keys={['gradeShadow', 'gradeShadowHue', 'gradeMid', 'gradeMidHue', 'gradeHigh', 'gradeHighHue']}>
      {([['Shadow', 'Vùng tối'], ['Mid', 'Vùng giữa'], ['High', 'Vùng sáng']] as const).map(([k, n]) => <div key={k} className="pair"><Slider k={`grade${k}Hue`} label={`${n}: màu`} max={360} unit="°" track={RAINBOW} /><Slider k={`grade${k}`} label={`${n}: độ đậm`} /></div>)}
    </Section></>}
  </>
}

/** Khung ảnh thẻ: khuôn mặt giữa ảnh, từ trán tới cằm chiếm khoảng một nửa chiều cao. */
function idCrop(ratio: number): Edit['crop'] {
  const { width: w, height: h } = session.preview, f = session.analysis?.faces[0], fit = cropForRatio(ratio, w, h, 0)
  if (!f) return fit
  const fh = Math.abs(f[152].y - f[10].y) * h, ch = Math.min(fh / .5, h, w / ratio), cw = ch * ratio, cx = (f[234].x + f[454].x) / 2 * w, cy = (f[10].y + f[152].y) / 2 * h - ch * .02
  return { x: Math.max(0, Math.min(w - cw, cx - cw / 2)) / w, y: Math.max(0, Math.min(h - ch, cy - ch / 2)) / h, w: cw / w, h: ch / h }
}
function Bg() {
  const bg = useStore(s => s.edit.bg), ai = useStore(s => s.ai), person = useStore(s => s.hasPerson), file = useRef<HTMLInputElement>(null), off = !person
  const idPhoto = (hex: string, ratio: number) => { apply(e => ({ bg: { kind: 'color', a: hex, b: hex }, crop: idCrop(ratio), rot: 0, flipH: false, flipV: false, v: { ...e.v, angle: 0, persH: 0, persV: 0, frame: 0, corner: 0 } })); useStore.setState({ ratio }); toast('Đã dựng khung ảnh thẻ. Căn lại trong Cắt xoay nếu cần.') }
  return <>
    {ai === 'running' && <p className="note">Đang tách người khỏi nền…</p>}
    {ai !== 'running' && off && <p className="note">Không thấy người trong ảnh, nên chưa tách nền được. Công cụ này dành cho ảnh có người.</p>}
    <fieldset disabled={off}>
      <Section title="Giữ nền gốc" keys={['bgBlur', 'bgDim']}><Slider k="bgBlur" label="Xoá phông" /><Slider k="bgDim" label="Tối nền" /></Section>
      <Section title="Thay nền" keys={['bgFeather']}>
        <div className="row"><button className="btn small" aria-pressed={bg.kind === 'none'} onClick={() => apply({ bg: { kind: 'none' } })}>Nền gốc</button><button className="btn small" aria-pressed={bg.kind === 'transparent'} onClick={() => apply({ bg: { kind: 'transparent' } })}>Trong suốt</button><button className="btn small" aria-pressed={bg.kind === 'image'} onClick={() => file.current!.click()}><ImageSquare size={18} />Ảnh của bạn</button></div>
        <input ref={file} type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; if (f) addBackground(f); e.target.value = '' }} />
        <Pans custom label="Nền một màu" items={BG_SOLID} value={bg.kind === 'color' && bg.a === bg.b ? bg.a : null} onPick={hex => apply({ bg: { kind: 'color', a: hex, b: hex } })} />
        <h4>Nền chuyển màu</h4>
        <div className="pans">{BG_GRADS.map(g => <button key={g.name} className="pan" title={g.name} aria-pressed={bg.kind === 'color' && bg.a === g.a && bg.b === g.b} onClick={() => apply({ bg: { kind: 'color', a: g.a, b: g.b } })}><span className="powder" style={{ '--c': g.b, background: `linear-gradient(${g.a},${g.b})` } as CSSProperties} /><span className="pan-name">{g.name}</span></button>)}</div>
        <Slider k="bgFeather" label="Mềm viền" />
      </Section>
      <Section title="Ảnh thẻ">
        <div className="row"><button className="btn small" onClick={() => idPhoto('#ffffff', 3 / 4)}><IdentificationCard size={18} />3×4 trắng</button><button className="btn small" onClick={() => idPhoto('#1f78c8', 3 / 4)}><IdentificationCard size={18} />3×4 xanh</button><button className="btn small" onClick={() => idPhoto('#ffffff', 2 / 3)}><IdentificationCard size={18} />4×6 trắng</button><button className="btn small" onClick={() => idPhoto('#1f78c8', 2 / 3)}><IdentificationCard size={18} />4×6 xanh</button></div>
      </Section>
    </fieldset>
  </>
}

const RATIOS: [string, number | null, string][] = [['Tự do', null, ''], ['Gốc', 0, ''], ['1:1', 1, 'Vuông'], ['4:5', .8, 'Instagram'], ['9:16', 9 / 16, 'Story, TikTok'], ['16:9', 16 / 9, 'YouTube'], ['3:4', .75, 'Ảnh thẻ'], ['2:3', 2 / 3, 'In 4×6'], ['3:2', 1.5, 'In ngang'], ['4:3', 4 / 3, 'Ngang'], ['205:78', 205 / 78, 'Bìa Facebook']]
function CropPanel() {
  const ratio = useStore(s => s.ratio), edit = useStore(s => s.edit)
  const dims = () => [session.preview.width, session.preview.height] as const
  const pick = (r: number | null) => {
    if (r === null) { useStore.setState({ ratio: null }); return }
    const [w, h] = dims(), [fw, fh] = frameSize(w, h, edit.rot), q = r || fw / fh
    useStore.setState({ ratio: q }); apply({ crop: cropForRatio(q, w, h, edit.rot) })
  }
  const turn = (d: number) => apply(e => { const rot = ((e.rot + d + 4) % 4) as Edit['rot'], [w, h] = dims(); return { rot, crop: ratio ? cropForRatio(ratio, w, h, rot) : FULL_CROP } })
  const [fw, fh] = frameSize(...dims(), edit.rot)
  return <>
    <Section title="Tỉ lệ" action={isCropped(edit) && <button className="text-btn" onClick={() => { useStore.setState({ ratio: null }); apply({ crop: FULL_CROP }) }}>Bỏ cắt</button>}>
      <div className="ratios">{RATIOS.map(([n, r, note]) => { const q = r || (r === 0 ? fw / fh : 1), on = r === null ? ratio === null : ratio !== null && Math.abs(ratio - q) < .001 && (r !== 0 || !RATIOS.some(x => x[1] && Math.abs(x[1] - q) < .001))
        return <button key={n} aria-pressed={on} onClick={() => pick(r)}><i style={{ width: q >= 1 ? 26 : 26 * q, height: q >= 1 ? 26 / q : 26, borderStyle: r === null ? 'dashed' : 'solid' }} /><b>{n}</b>{note && <small>{note}</small>}</button> })}</div>
    </Section>
    <Section title="Xoay và lật"><div className="row even">
      <button className="btn" aria-label="Xoay trái 90 độ" title="Xoay trái" onClick={() => turn(-1)}><ArrowCounterClockwise size={20} /></button><button className="btn" aria-label="Xoay phải 90 độ" title="Xoay phải" onClick={() => turn(1)}><ArrowClockwise size={20} /></button>
      <button className="btn" aria-label="Lật ngang" title="Lật ngang" onClick={() => apply(e => e.rot % 2 ? { flipV: !e.flipV } : { flipH: !e.flipH })}><FlipHorizontal size={20} /></button><button className="btn" aria-label="Lật dọc" title="Lật dọc" onClick={() => apply(e => e.rot % 2 ? { flipH: !e.flipH } : { flipV: !e.flipV })}><FlipVertical size={20} /></button></div>
    </Section>
    <Section title="Nắn thẳng" keys={['angle', 'persV', 'persH']}><Slider k="angle" label="Góc nghiêng" min={-45} max={45} step={.1} unit="°" /><Slider k="persV" label="Phối cảnh dọc" min={-100} /><Slider k="persH" label="Phối cảnh ngang" min={-100} /></Section>
  </>
}

function Effects() {
  const c = useStore(s => s.edit.color.frame), frame = useStore(s => s.edit.v.frame)
  return <>
    <Section title="Không khí" keys={['glow', 'leak', 'grain', 'vignette', 'aberration']}><Slider k="glow" label="Ánh sáng mơ" /><Slider k="leak" label="Lọt sáng" track="linear-gradient(90deg,#d8d8da,#ff9a4d,#ff5a2a)" /><Slider k="grain" label="Hạt phim" /><Slider k="vignette" label="Tối bốn góc" min={-100} /><Slider k="aberration" label="Lệch màu ống kính" /></Section>
    <Section title="Khung viền" keys={['frame', 'corner']}><Slider k="frame" label="Bề dày viền" /><Slider k="corner" label="Bo góc" />
      <Pans custom label="Màu viền" items={FRAMES} value={frame ? c : null} onPick={pickColor('frame', 'frame', 30)} /></Section>
  </>
}
const FRAMES: Pan[] = [{ name: 'Trắng', hex: '#ffffff' }, { name: 'Đen', hex: '#16161a' }, { name: 'Kem', hex: '#f4ead8' }, { name: 'Hồng phấn', hex: '#f3d0d6' }, { name: 'Xanh rêu', hex: '#4b5a45' }, { name: 'Đỏ Tết', hex: '#b8161f' }]

function TextPanel() {
  const texts = useStore(s => s.edit.texts), sel = useStore(s => s.textSel), t = texts.find(x => x.id === sel) ?? null
  const add = () => { const id = crypto.randomUUID(); apply(e => ({ texts: [...e.texts, { id, text: 'Chữ của bạn', x: .5, y: Math.min(.9, .78 + (e.texts.length % 3) * .06), size: 9, color: '#ffffff', font: FONTS[0].css, weight: FONTS[0].weight, style: 'shadow' }] })); useStore.setState({ textSel: id }) }
  const upd = (p: Partial<TextItem>) => change(e => ({ texts: e.texts.map(x => x.id === sel ? { ...x, ...p } : x) })), done = (p: Partial<TextItem>) => { upd(p); commit() }
  return <>
    <button className="btn wide-btn" onClick={add}><Plus size={18} weight="bold" />Thêm chữ</button>
    {!t && <p className="note">{texts.length ? 'Chạm vào một dòng chữ trên ảnh để sửa, kéo để dời.' : 'Thêm chữ rồi kéo tới chỗ bạn muốn trên ảnh.'}</p>}
    {t && <>
      <Section title="Nội dung" action={<button className="text-btn" onClick={() => { apply(e => ({ texts: e.texts.filter(x => x.id !== sel) })); useStore.setState({ textSel: null }) }}><Trash size={16} />Xoá</button>}>
        <textarea aria-label="Nội dung chữ" rows={2} value={t.text} onChange={e => upd({ text: e.target.value })} onBlur={commit} />
        <Range label="Cỡ chữ" value={t.size} min={2} max={40} def={9} step={.5} onChange={size => upd({ size })} />
      </Section>
      <Section title="Kiểu chữ"><div className="fonts">{FONTS.map(f => <button key={f.name} aria-pressed={t.font === f.css} style={{ fontFamily: f.css, fontWeight: f.weight }} onClick={() => done({ font: f.css, weight: f.weight })}>{f.name}</button>)}</div>
        <Tabs label="Nền chữ" value={t.style} onChange={style => done({ style })} items={[['plain', 'Trơn'], ['shadow', 'Bóng'], ['outline', 'Viền'], ['box', 'Khối']]} /></Section>
      <Section title="Màu chữ"><Pans custom label="Màu chữ" items={TEXT_COLORS} value={t.color} onPick={color => done({ color })} /></Section>
    </>}
  </>
}

export const PANELS: Record<Tool, ComponentType> = { quick: Quick, skin: Skin, makeup: Makeup, shape: Shape, touch: Touch, looks: Looks, adjust: Adjust, bg: Bg, crop: CropPanel, restore: Restore, effects: Effects, text: TextPanel }
