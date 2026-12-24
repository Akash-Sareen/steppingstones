import { createContext, type ReactNode, useContext, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

/** The app frame. Sheets are drawn into it, above whatever screen opened them. */
export const FrameContext = createContext<HTMLElement | null>(null)

const Svg = ({ w, h, d, sw = 2.4 }: { w: number; h: number; d: string; sw?: number }) => (
  <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
    <path d={d} fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
export const MenuIcon = () => <Svg w={24} h={16} d="M2 3h20M8 13h14" />
export const PlusIcon = () => <Svg w={22} h={22} d="M11 2v18M2 11h18" />
export const MinusIcon = () => <Svg w={22} h={22} d="M2 11h18" />
export const CloseIcon = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2l12 12M14 2L2 14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
)
export const Chevron = () => <Svg w={8} h={14} d="M1 1l6 6-6 6" sw={2} />

export function Sheet({ title, onClose, onBack, clear, children }: {
  title: string; onClose: () => void; onBack?: () => void; clear?: boolean; children: ReactNode
}) {
  const frame = useContext(FrameContext)
  const box = useRef<HTMLElement>(null)
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    box.current?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current() }
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('keydown', key); if (before?.isConnected) before.focus({ preventScroll: true }) }
  }, [frame])

  if (!frame) return null
  return createPortal(
    <>
      <button className={'scrim' + (clear ? ' clear' : '')} aria-label="Close" tabIndex={-1} onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box}>
        <header>
          {onBack && <button className="icon" aria-label="Back to menu" onClick={onBack}><Svg w={10} h={16} d="M8 2L2 8l6 6" /></button>}
          <h2 className={onBack ? 'inner' : ''}>{title}</h2>
          <button className="icon" aria-label="Close" onClick={onClose}><CloseIcon /></button>
        </header>
        {children}
      </section>
    </>,
    frame,
  )
}

export function Switch({ on, set, label, disabled }: { on: boolean; set: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button className="sw" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => set(!on)} />
}

/** Plain text with a small arrow. The real select sits invisibly on top, so phones show their own picker. */
export function Dropdown<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void
}) {
  return (
    <label className="drop">
      <span>{options.find((o) => o.value === value)?.label ?? value}</span>
      <Svg w={10} h={6} d="M1 1l4 4 4-4" sw={2} />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}
