import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { openImage, redo, renderNow, session, undo, useStore } from '../store'
import { Editor } from './Editor'
import { calm } from './motion'
import { Start } from './Start'

export function App() {
  const open = useStore(s => s.open), toast = useStore(s => s.toast), [shown, setShown] = useState(open)
  // Từ trang mở đầu sang bàn chỉnh, tấm chân dung trượt thẳng vào chỗ mới thay vì chớp trang
  useEffect(() => {
    if (open === shown) return
    const go = () => { flushSync(() => setShown(open)); if (open) flushSync(renderNow) }
    if (open && session.analysis && document.startViewTransition && !calm()) document.startViewTransition(go).finished.catch(() => {}); else setShown(open)
  }, [open])
  useEffect(() => {
    const paste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].find(f => f.type.startsWith('image/')); if (f) { e.preventDefault(); openImage(f, f.name || 'anh-dan') } }
    const over = (e: DragEvent) => e.preventDefault()
    const drop = (e: DragEvent) => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f) openImage(f, f.name) }
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.matches('textarea, input:not([type=range]):not([type=color])') || !useStore.getState().open || document.querySelector('dialog[open]')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo() }
      else if (e.key === '\\' && !e.repeat) useStore.setState({ compare: 'hold' })
    }
    const up = (e: KeyboardEvent) => { if (e.key === '\\' && useStore.getState().compare === 'hold') useStore.setState({ compare: 'off' }) }
    addEventListener('paste', paste); addEventListener('dragover', over); addEventListener('drop', drop); addEventListener('keydown', key); addEventListener('keyup', up)
    return () => { removeEventListener('paste', paste); removeEventListener('dragover', over); removeEventListener('drop', drop); removeEventListener('keydown', key); removeEventListener('keyup', up) }
  }, [])
  return <>{shown ? <Editor /> : <Start />}<div className="toast" role="status" data-show={toast ? '' : undefined}>{toast}</div></>
}
