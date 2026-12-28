import { useId, useRef, useState, type CSSProperties, type PointerEvent as RPtr, type ReactNode } from 'react'
import { ArrowCounterClockwise, Check } from '@phosphor-icons/react'
import { DEFAULT_V, type NumKey } from '../engine/edit'
import { commit, resetKeys, setV, useStore } from '../store'
import type { Pan } from '../catalog'

interface RangeProps { label: string; value: number; min?: number; max?: number; def?: number; step?: number; track?: string; unit?: string; onChange: (v: number) => void; onCommit?: () => void; disabled?: boolean }
/** Dải lụa: cả hàng là thanh trượt. Chuột bấm đâu tới đó; ngón tay kéo ngang mới đổi, nên cuộn bảng không làm lệch số. */
export function Range({ label, value, min = 0, max = 100, def = 0, step = 1, track, unit = '', onChange, onCommit = commit, disabled }: RangeProps) {
  const id = useId(), [draft, setDraft] = useState<string | null>(null), input = useRef<HTMLInputElement>(null), drag = useRef<{ x: number; v: number; on: boolean } | null>(null)
  const pos = (x: number) => (x - min) / (max - min) * 100, zero = min < 0 ? pos(0) : 0, p = Math.min(100, Math.max(0, pos(value)))
  const put = (v: number) => { const n = Math.min(max, Math.max(min, +(Math.round(v / step) * step).toFixed(3))); if (n !== value) onChange(n) }
  const finish = () => {
    if (draft !== null) { const n = parseFloat(draft.replace(',', '.')); if (!Number.isNaN(n)) { onChange(Math.min(max, Math.max(min, n))); onCommit() } setDraft(null) }
  }
  const down = (e: RPtr<HTMLDivElement>) => {
    if (disabled || e.button) return
    e.preventDefault(); input.current!.focus({ preventScroll: true }); const mouse = e.pointerType === 'mouse', r = e.currentTarget.getBoundingClientRect(), v = min + (e.clientX - r.left) / r.width * (max - min)
    drag.current = { x: e.clientX, v: mouse ? v : value, on: mouse }; e.currentTarget.setPointerCapture(e.pointerId); if (mouse) put(v)
  }
  const move = (e: RPtr<HTMLDivElement>) => {
    const d = drag.current; if (!d) return
    if (!d.on) { if (Math.abs(e.clientX - d.x) < 7) return; d.on = true; d.x = e.clientX }
    const v = d.v + (e.clientX - d.x) / e.currentTarget.clientWidth * (max - min)
    put(Math.abs(v - def) < (max - min) * .012 ? def : v)
  }
  const up = () => { if (drag.current) { drag.current = null; onCommit() } }
  return (
    <div className="range" data-changed={value !== def || undefined} data-track={track ? '' : undefined} data-off={disabled || undefined} style={{ '--a': Math.min(zero, p) / 100, '--b': Math.max(zero, p) / 100, '--p': `${p}%`, '--track': track } as CSSProperties}>
      <div className="range-pull" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={() => { onChange(def); onCommit() }}><i className="range-fill" />{min < 0 && <i className="range-zero" style={{ left: `${zero}%` }} />}<i className="range-knob" /></div>
      <label htmlFor={id}>{label}</label>
      {value !== def && <button className="range-reset" aria-label={`Đặt lại ${label}`} title="Đặt lại" disabled={disabled} onClick={() => { onChange(def); onCommit() }}><ArrowCounterClockwise size={14} weight="bold" /></button>}
      <input className="range-num" inputMode="decimal" aria-label={`${label}, nhập số`} disabled={disabled} value={draft ?? `${value}${unit}`}
        onFocus={e => { setDraft(String(value)); const t = e.currentTarget; requestAnimationFrame(() => t.select()) }} onChange={e => setDraft(e.target.value)} onBlur={finish}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      <input ref={input} id={id} className="range-key" type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={e => onChange(+e.target.value)} onKeyUp={onCommit} onBlur={onCommit} />
    </div>
  )
}

export function Slider({ k, label, min = 0, max = 100, track, unit, step, disabled }: { k: NumKey; label: string; min?: number; max?: number; track?: string; unit?: string; step?: number; disabled?: boolean }) {
  const v = useStore(s => s.edit.v[k])
  return <Range label={label} value={v} min={min} max={max} step={step} unit={unit} track={track} def={DEFAULT_V[k]} disabled={disabled} onChange={x => setV({ [k]: x })} />
}

/** Hộp phấn: mỗi màu là một khay phấn nén, chạm để dùng. */
export function Pans({ items, value, onPick, label, custom }: { items: Pan[]; value: string | null; onPick: (hex: string) => void; label: string; custom?: boolean }) {
  const known = items.some(p => p.hex === value)
  return (
    <div className="pans" role="group" aria-label={label}>
      {items.map(p => (
        <button key={p.hex} className="pan" aria-pressed={value === p.hex} title={p.name} onClick={() => onPick(p.hex)}>
          <span className="powder" style={{ '--c': p.hex } as CSSProperties}>{value === p.hex && <Check size={16} weight="bold" />}</span>
          <span className="pan-name">{p.name}</span>
        </button>
      ))}
      {custom && (
        <label className="pan" data-on={(value && !known) || undefined} title="Tự chọn màu">
          <span className="powder powder-any" style={value && !known ? { '--c': value, background: value } as CSSProperties : undefined} />
          <span className="pan-name">Tự chọn</span>
          <input type="color" value={value ?? '#b3164f'} onChange={e => onPick(e.target.value)} />
        </label>
      )}
    </div>
  )
}

export function Section({ title, children, keys, action }: { title: string; children: ReactNode; keys?: NumKey[]; action?: ReactNode }) {
  const dirty = useStore(s => !!keys?.some(k => s.edit.v[k] !== DEFAULT_V[k]))
  return (
    <section className="section">
      <header><h3>{title}</h3>{action}{dirty && <button className="text-btn" onClick={() => resetKeys(keys!)}>Đặt lại</button>}</header>
      {children}
    </section>
  )
}
export function Tabs<T extends string>({ items, value, onChange, label }: { items: [T, string][]; value: T; onChange: (v: T) => void; label: string }) {
  return <div className="tabs" role="group" aria-label={label}>{items.map(([id, name]) => <button key={id} aria-pressed={id === value} onClick={() => onChange(id)}>{name}</button>)}</div>
}
