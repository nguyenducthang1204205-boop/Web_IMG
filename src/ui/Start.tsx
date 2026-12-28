import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { FolderOpen, ShieldCheck } from '@phosphor-icons/react'
import { asset } from '../engine/asset'
import { LIPS } from '../catalog'
import { clearDraft, loadDraft, type Draft } from '../storage'
import { apply, openImage, openUrl, useStore } from '../store'
import { Logo } from './Logo'

export function Start() {
  const { loading, error } = useStore(), input = useRef<HTMLInputElement>(null), [draft, setDraft] = useState<Draft>(), [over, setOver] = useState(false)
  useEffect(() => { loadDraft().then(setDraft).catch(() => {}) }, [])
  const tryLip = async (hex: string) => {
    await openUrl(asset('samples/portrait.jpg'), 'chan-dung-mau.jpg')
    if (!useStore.getState().open) return
    apply(e => ({ v: { ...e.v, lip: 80, smooth: 45 }, color: { ...e.color, lip: hex } })); useStore.setState({ tool: 'makeup' })
  }
  return (
    <main className="start" data-over={over || undefined} onDragEnter={() => setOver(true)} onDragLeave={e => { if (!e.relatedTarget) setOver(false) }} onDrop={() => setOver(false)}>
      <header className="start-bar"><Logo /></header>
      <div className="start-copy">
        <h1>Ảnh đẹp lên,<br />vẫn là bạn.</h1>
        <p>Mịn da, trắng da, trang điểm, chỉnh dáng mặt, lên màu film và đổi nền. Kéo thanh trượt là thấy ngay.</p>
        <button className="btn primary big" disabled={loading} onClick={() => input.current!.click()}><FolderOpen size={22} weight="fill" />{loading ? 'Đang mở ảnh…' : 'Chọn ảnh'}</button>
        <p className="hint">Hoặc thả ảnh vào đây, hoặc dán bằng Ctrl+V.</p>
        {error && <p className="error" role="alert">{error}</p>}
        {draft && <div className="draft"><span>Đang làm dở: <b>{draft.name}</b></span><button className="btn" disabled={loading} onClick={() => openImage(draft.blob, draft.name, draft)}>Làm tiếp</button><button className="text-btn" onClick={() => { clearDraft().catch(() => {}); setDraft(undefined) }}>Bỏ</button></div>}
        <p className="privacy"><ShieldCheck size={20} weight="fill" />Ảnh được xử lý ngay trên máy bạn, không tải lên máy chủ nào.</p>
        <input ref={input} type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; if (f) openImage(f, f.name); e.target.value = '' }} />
      </div>
      <div className="compact">
        <div className="mirror"><img src={asset('samples/portrait.jpg')} alt="Chân dung mẫu: một phụ nữ tóc xoăn nâu, môi đỏ" width={1600} height={2400} /></div>
        <div className="tray">
          <h2>Chạm một màu son để thử trên ảnh mẫu</h2>
          <div className="tray-pans">{LIPS.slice(0, 12).map(p => <button key={p.hex} className="pan" disabled={loading} onClick={() => tryLip(p.hex)}><span className="powder" style={{ '--c': p.hex } as CSSProperties} /><span className="pan-name">{p.name}</span></button>)}</div>
          <button className="text-btn" disabled={loading} onClick={() => openUrl(asset('samples/landscape.jpg'), 'phong-canh-mau.jpg')}>Thử với ảnh phong cảnh</button>
        </div>
      </div>
      <footer className="credit">Ảnh mẫu từ Unsplash: Roksolana Zasiadko (chân dung), Alexey Topolyanskiy (phong cảnh)</footer>
    </main>
  )
}
