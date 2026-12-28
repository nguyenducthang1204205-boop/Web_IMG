import { useEffect, useRef, useState } from 'react'
import { Copy, DownloadSimple, ShareNetwork, X } from '@phosphor-icons/react'
import { exportImage, outputSize, toast, useStore, type ExportOpt } from '../store'
import { Range, Tabs } from './controls'

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
export function ExportDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), transparent = useStore(s => s.edit.bg.kind === 'transparent' || s.edit.v.corner > 0), name = useStore(s => s.name)
  const [type, setType] = useState<ExportOpt['type']>(transparent ? 'image/png' : 'image/jpeg'), [q, setQ] = useState(94), [max, setMax] = useState<'0' | '2048' | '1080'>('0'), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  useEffect(() => { ref.current!.showModal() }, [])
  const [w, h] = outputSize(+max)
  const run = async (use: (b: Blob, file: string) => Promise<void> | void, t = type) => {
    setBusy(true); setErr('')
    await new Promise(r => setTimeout(r, 40))
    try { await use(await exportImage({ type: t, quality: q / 100, max: +max }), `${name.replace(/\.[^.]+$/, '') || 'anh'}-lua.${EXT[t]}`) }
    catch (e) { if ((e as Error).name !== 'AbortError') setErr((e as Error).message) }
    setBusy(false)
  }
  const save = () => run((b, file) => {
    const a = document.createElement('a'), url = URL.createObjectURL(b); a.href = url; a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000)
    toast(`Đã lưu ${file} (${(b.size / 1048576).toFixed(1).replace('.', ',')} MB)`); onClose()
  })
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onClick={e => { if (e.target === ref.current) onClose() }} aria-labelledby="ex-t">
      <div className="dialog-in">
        <header><h2 id="ex-t">Lưu ảnh</h2><button className="icon" aria-label="Đóng" onClick={onClose}><X size={20} /></button></header>
        <h3>Định dạng</h3>
        <Tabs label="Định dạng" value={type} onChange={setType} items={[['image/jpeg', 'JPG'], ['image/png', 'PNG'], ['image/webp', 'WebP']]} />
        {transparent && type === 'image/jpeg' && <p className="note">JPG không giữ được phần trong suốt, chỗ đó sẽ thành màu trắng. Chọn PNG hoặc WebP để giữ.</p>}
        <h3>Cỡ ảnh</h3>
        <Tabs label="Cỡ ảnh" value={max} onChange={setMax} items={[['0', 'Đầy đủ'], ['2048', 'Mạng xã hội'], ['1080', 'Gửi nhanh']]} />
        <p className="note">{w} × {h} điểm ảnh</p>
        {type !== 'image/png' && <Range label="Chất lượng" value={q} min={50} max={100} def={94} onChange={setQ} onCommit={() => {}} />}
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn primary big" disabled={busy} onClick={save}><DownloadSimple size={20} weight="bold" />{busy ? 'Đang dựng ảnh…' : 'Lưu về máy'}</button>
        <div className="row">
          {'ClipboardItem' in window && <button className="btn" disabled={busy} onClick={() => run(async b => { await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); toast('Đã chép ảnh, dán vào đâu cũng được'); onClose() }, 'image/png')}><Copy size={18} />Chép ảnh</button>}
          {!!navigator.canShare && <button className="btn" disabled={busy} onClick={() => run((b, f) => navigator.share({ files: [new File([b], f, { type: b.type })] }))}><ShareNetwork size={18} />Chia sẻ</button>}
        </div>
      </div>
    </dialog>
  )
}
