import { useEffect, useRef, useState } from 'react'
import { ArrowUUpLeft, ArrowUUpRight, ClockCounterClockwise, Crop, DownloadSimple, Drop, Eye, FilmStrip, Images, MagicWand, Moon, PaintBrush, SlidersHorizontal, SmileyWink, Sparkle, SplitHorizontal, Sun, TextT, UserFocus, HandPointing } from '@phosphor-icons/react'
import { closeImage, redo, runAi, undo, useStore, type Tool } from '../store'
import { ExportDialog } from './ExportDialog'
import { Logo } from './Logo'
import { PANELS } from './panels'
import { Stage } from './Stage'

const TOOLS: [Tool, string, typeof Crop][] = [
  ['quick', 'Nhanh', MagicWand], ['skin', 'Làn da', Drop], ['makeup', 'Trang điểm', PaintBrush], ['shape', 'Dáng mặt', SmileyWink],
  ['touch', 'Chấm sửa', HandPointing], ['looks', 'Bộ màu', FilmStrip], ['adjust', 'Chỉnh màu', SlidersHorizontal], ['bg', 'Nền', UserFocus],
  ['crop', 'Cắt xoay', Crop], ['restore', 'Ảnh cũ', ClockCounterClockwise], ['effects', 'Hiệu ứng', Sparkle], ['text', 'Chữ', TextT],
]

function useTheme() {
  const [dark, set] = useState(() => (localStorage.getItem('theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark')
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; localStorage.setItem('theme', dark ? 'dark' : 'light') }, [dark])
  return [dark, () => set(d => !d)] as const
}

export function Editor() {
  const { tool, past, future, edit, committed, compare, ai, faces, error } = useStore()
  const [dark, toggle] = useTheme(), [exporting, setExporting] = useState(false), rail = useRef<HTMLElement>(null)
  const Panel = PANELS[tool], name = TOOLS.find(t => t[0] === tool)![1]
  useEffect(() => { rail.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [tool])
  return (
    <div className="editor">
      <header className="topbar">
        <Logo />
        <button className="btn quiet" onClick={() => { if (!past.length || confirm('Mở ảnh khác? Các chỉnh sửa chưa lưu của ảnh này sẽ mất.')) closeImage() }}><Images size={20} /><span className="wide">Ảnh khác</span></button>
        <div className="group">
          <button className="icon" aria-label="Hoàn tác" title="Hoàn tác (Ctrl+Z)" disabled={!past.length && edit === committed} onClick={undo}><ArrowUUpLeft size={20} /></button>
          <button className="icon" aria-label="Làm lại" title="Làm lại (Ctrl+Shift+Z)" disabled={!future.length} onClick={redo}><ArrowUUpRight size={20} /></button>
        </div>
        <span className="ai" role="status" data-state={ai}>
          {ai === 'running' && 'Đang nhận diện khuôn mặt…'}
          {ai === 'ready' && `Đã nhận ${faces} khuôn mặt`}
          {ai === 'none' && 'Không thấy khuôn mặt rõ'}
          {ai === 'error' && <>Chưa tải được bộ nhận diện <button className="text-btn" onClick={() => runAi()}>Thử lại</button></>}
        </span>
        <div className="group">
          <button className="icon" aria-label="Giữ để xem ảnh gốc" title="Giữ để xem ảnh gốc (phím \)" aria-pressed={compare === 'hold'}
            onPointerDown={() => useStore.setState({ compare: 'hold' })} onPointerUp={() => useStore.setState({ compare: 'off' })} onPointerLeave={() => compare === 'hold' && useStore.setState({ compare: 'off' })}
            onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); useStore.setState({ compare: 'hold' }) } }} onKeyUp={() => useStore.setState({ compare: 'off' })} onContextMenu={e => e.preventDefault()}><Eye size={20} /></button>
          <button className="icon" aria-label="So sánh trước và sau" title="So sánh trước và sau" aria-pressed={compare === 'split'} onClick={() => useStore.setState({ compare: compare === 'split' ? 'off' : 'split' })}><SplitHorizontal size={20} /></button>
          <button className="icon theme" aria-label={dark ? 'Giao diện sáng' : 'Giao diện tối'} title={dark ? 'Giao diện sáng' : 'Giao diện tối'} onClick={toggle}>{dark ? <Sun size={20} /> : <Moon size={20} />}</button>
        </div>
        <button className="btn primary" onClick={() => setExporting(true)}><DownloadSimple size={20} weight="bold" />Lưu ảnh</button>
      </header>
      <nav className="rail" ref={rail} aria-label="Công cụ">
        {TOOLS.map(([id, label, Icon]) => <button key={id} aria-pressed={tool === id} onClick={() => useStore.setState({ tool: id })}><Icon size={23} weight={tool === id ? 'fill' : 'regular'} /><span>{label}</span></button>)}
      </nav>
      <aside className="panel" aria-label={name} key={tool}><h2>{name}</h2><Panel /></aside>
      <Stage />
      {error && <p className="error floating" role="alert">{error}</p>}
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
    </div>
  )
}
