import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUUpLeft, ArrowUUpRight, ClockCounterClockwise, Crop, DownloadSimple, Drop, Eye, FilmStrip, MagicWand, MagnifyingGlass, Moon, PaintBrush, SlidersHorizontal, SmileyWink, Sparkle, SplitHorizontal, Sun, TextT, UserFocus, HandPointing, X } from '@phosphor-icons/react'
import { closeImage, redo, runAi, undo, useStore, type Tool } from '../store'
import { Slider } from './controls'
import { ExportDialog } from './ExportDialog'
import { DIALS, score, TOOL_WORDS } from './find'
import { Logo } from './Logo'
import { PANELS } from './panels'
import { Stage } from './Stage'

const TOOLS: [Tool, string, typeof Crop][] = [
  ['quick', 'Nhanh', MagicWand], ['skin', 'Làn da', Drop], ['makeup', 'Trang điểm', PaintBrush], ['shape', 'Dáng mặt', SmileyWink],
  ['touch', 'Chấm sửa', HandPointing], ['looks', 'Bộ màu', FilmStrip], ['adjust', 'Chỉnh màu', SlidersHorizontal], ['bg', 'Nền', UserFocus],
  ['crop', 'Cắt xoay', Crop], ['restore', 'Ảnh cũ', ClockCounterClockwise], ['effects', 'Hiệu ứng', Sparkle], ['text', 'Chữ', TextT],
]

/** Ô tìm ở đầu bảng: gõ là ra thanh trượt, kéo được ngay tại chỗ nên không phải nhớ nó nằm ở công cụ nào. */
function Finder({ children }: { children: ReactNode }) {
  const [q, setQ] = useState(''), box = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) { e.preventDefault(); box.current!.focus(); box.current!.select() } }
    addEventListener('keydown', key); return () => removeEventListener('keydown', key)
  }, [])
  const dials = q.trim() ? DIALS.map(d => [score(q, d[1], d[3]), d] as const).filter(x => x[0]).sort((a, b) => b[0] - a[0]).slice(0, 7).map(x => x[1]) : []
  const tools = q.trim() ? TOOLS.filter(t => score(q, t[1], TOOL_WORDS[t[0]])).slice(0, 4) : []
  return <>
    <label className="find"><MagnifyingGlass size={18} aria-hidden="true" /><input ref={box} type="text" value={q} placeholder="Tìm: trắng răng, thon mặt…" aria-label="Tìm công cụ hoặc thanh trượt" onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { setQ(''); e.currentTarget.blur() } }} />
      {q ? <button className="icon" aria-label="Xoá ô tìm" onClick={e => { e.preventDefault(); setQ(''); box.current!.focus() }}><X size={16} weight="bold" /></button> : <kbd aria-hidden="true">Ctrl K</kbd>}</label>
    {q.trim() ? <div className="found">
      {dials.map(([k, label, min]) => <Slider key={k} k={k} label={label} min={min} max={k === 'angle' ? 45 : 100} step={k === 'angle' ? .1 : 1} unit={k === 'angle' ? '°' : ''} />)}
      {tools.map(([id, label, Icon]) => <button key={id} className="btn wide-btn" onClick={() => { useStore.setState({ tool: id }); setQ('') }}><Icon size={20} />Mở {label}</button>)}
      {!dials.length && !tools.length && <p className="note" role="status">Không có gì tên “{q.trim()}”. Thử từ ngắn hơn như “môi”, “sáng”, “nền”.</p>}
    </div> : children}
  </>
}

function useTheme() {
  const [dark, set] = useState(() => document.documentElement.dataset.theme === 'dark')
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; localStorage.setItem('theme', dark ? 'dark' : 'light') }, [dark])
  return [dark, () => set(d => !d)] as const
}

export function Editor() {
  const { tool, past, future, edit, committed, compare, ai, faces, error } = useStore()
  const [dark, toggle] = useTheme(), [exporting, setExporting] = useState(false), rail = useRef<HTMLElement>(null)
  const Panel = PANELS[tool], name = TOOLS.find(t => t[0] === tool)![1]
  useEffect(() => { rail.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [tool])
  const leave = () => { if (!past.length || confirm('Mở ảnh khác? Các chỉnh sửa chưa lưu của ảnh này sẽ mất.')) closeImage() }
  return (
    <div className="editor">
      <Stage />
      <header className="topbar">
        <div className="group">
          <button className="home" title="Mở ảnh khác" onClick={leave}><Logo /><span className="wide">Ảnh khác</span></button>
        </div>
        <div className="group">
          <button className="icon" aria-label="Hoàn tác" title="Hoàn tác (Ctrl+Z)" disabled={!past.length && edit === committed} onClick={undo}><ArrowUUpLeft size={20} /></button>
          <button className="icon" aria-label="Làm lại" title="Làm lại (Ctrl+Shift+Z)" disabled={!future.length} onClick={redo}><ArrowUUpRight size={20} /></button>
        </div>
        <span className="ai" role="status" data-state={ai}><span>
          {ai === 'running' && 'Đang nhận diện khuôn mặt…'}
          {ai === 'ready' && `Đã nhận ${faces} khuôn mặt. Chạm môi, tóc, da trên ảnh để chỉnh đúng chỗ`}
          {ai === 'none' && 'Không thấy khuôn mặt rõ'}
          {ai === 'error' && <>Chưa tải được bộ nhận diện <button className="text-btn" onClick={() => runAi()}>Thử lại</button></>}
        </span></span>
        <div className="group">
          <button className="icon" aria-label="Giữ để xem ảnh gốc" title="Giữ để xem ảnh gốc (phím \\)" aria-pressed={compare === 'hold'}
            onPointerDown={() => useStore.setState({ compare: 'hold' })} onPointerUp={() => useStore.setState({ compare: 'off' })} onPointerLeave={() => compare === 'hold' && useStore.setState({ compare: 'off' })}
            onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); useStore.setState({ compare: 'hold' }) } }} onKeyUp={() => useStore.setState({ compare: 'off' })} onContextMenu={e => e.preventDefault()}><Eye size={20} /></button>
          <button className="icon" aria-label="So sánh trước và sau" title="So sánh trước và sau" aria-pressed={compare === 'split'} onClick={() => useStore.setState({ compare: compare === 'split' ? 'off' : 'split' })}><SplitHorizontal size={20} /></button>
          <button className="icon theme" aria-label={dark ? 'Giao diện sáng' : 'Giao diện tối'} title={dark ? 'Giao diện sáng' : 'Giao diện tối'} onClick={toggle}>{dark ? <Sun size={20} /> : <Moon size={20} />}</button>
        </div>
        <button className="btn primary save" onClick={() => setExporting(true)}><DownloadSimple size={20} weight="bold" />Lưu ảnh</button>
      </header>
      <nav className="rail" ref={rail} aria-label="Công cụ">
        {TOOLS.map(([id, label, Icon]) => <button key={id} aria-pressed={tool === id} onClick={() => useStore.setState({ tool: id })}><Icon size={22} weight={tool === id ? 'fill' : 'regular'} /><span>{label}</span></button>)}
      </nav>
      <aside className="panel" aria-label={name} key={tool}><h2>{name}</h2><Finder>{<Panel />}</Finder></aside>
      {error && <p className="error floating" role="alert">{error}</p>}
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
    </div>
  )
}
