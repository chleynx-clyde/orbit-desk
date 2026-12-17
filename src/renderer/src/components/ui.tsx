import { forwardRef, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, X } from 'lucide-react'
import { prettyShortcut } from '@shared/utils'
import { invoke, isMac } from '../lib/ipc'

export function cn(...xs: (string | false | null | undefined)[]): string {
  return xs.filter(Boolean).join(' ')
}

// ---------------- Button ----------------

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle'

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md'; loading?: boolean; icon?: ReactNode }
>(function Button({ variant = 'secondary', size = 'md', loading, icon, className, children, disabled, ...rest }, ref) {
  const base = 'inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-medium transition-[background,box-shadow,opacity,transform] duration-150 active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none select-none'
  const sizes = { sm: 'h-7 px-2.5 text-[12px] rounded-[7px]', md: 'h-8 px-3.5 text-[13px] rounded-[8px]' }
  const variants: Record<BtnVariant, string> = {
    primary: 'bg-accent text-white shadow-[inset_0_0.5px_0_rgba(255,255,255,.25),0_1px_2px_rgba(0,0,0,.12)] hover:brightness-[1.06]',
    secondary: 'bg-card text-fg hairline shadow-[0_1px_1.5px_rgba(0,0,0,.05)] hover:bg-hover dark:bg-white/[.07] dark:hover:bg-white/[.11]',
    ghost: 'text-fg-2 hover:bg-hover hover:text-fg',
    subtle: 'bg-field text-fg hover:bg-sel',
    danger: 'text-danger hover:bg-danger/10'
  }
  return (
    <button ref={ref} className={cn(base, sizes[size], variants[variant], className)} disabled={disabled || loading} {...rest}>
      {loading ? <Loader2 size={14} className="animate-spin" /> : icon}
      {children}
    </button>
  )
})

export function IconButton({
  children,
  title,
  active,
  className,
  size = 28,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; size?: number }) {
  return (
    <button
      title={title}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[7px] text-fg-3 transition-colors duration-150 hover:bg-hover hover:text-fg disabled:opacity-40',
        active && 'bg-sel text-fg',
        className
      )}
      style={{ width: size, height: size }}
      {...rest}
    >
      {children}
    </button>
  )
}

// ---------------- Inputs ----------------

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { icon?: ReactNode }>(function Input(
  { className, icon, ...rest },
  ref
) {
  return (
    <div className={cn('relative flex items-center', className)}>
      {icon && <span className="pointer-events-none absolute left-2.5 text-fg-3">{icon}</span>}
      <input
        ref={ref}
        spellCheck={false}
        className={cn(
          'h-8 w-full rounded-[8px] bg-field px-2.5 text-[13px] text-fg outline-none transition-shadow placeholder:text-fg-4 focus:shadow-[0_0_0_3px_var(--accent-soft),inset_0_0_0_1px_var(--accent)]',
          'hairline',
          icon ? 'pl-8' : ''
        )}
        {...rest}
      />
    </div>
  )
})

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      spellCheck={false}
      className={cn(
        'w-full resize-none rounded-[9px] bg-field px-3 py-2 text-[13px] leading-relaxed text-fg outline-none hairline transition-shadow placeholder:text-fg-4 focus:shadow-[0_0_0_3px_var(--accent-soft),inset_0_0_0_1px_var(--accent)]',
        className
      )}
      {...rest}
    />
  )
})

export function Select<T extends string>({
  value,
  onChange,
  options,
  className
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
  className?: string
}) {
  // 当前值不在选项中时（例如旧配置），追加一项以如实显示
  const opts = options.some((o) => o.value === value) ? options : [...options, { value, label: String(value) }]
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className={cn(
        'h-8 appearance-none rounded-[8px] bg-field bg-[length:10px] bg-[right_10px_center] bg-no-repeat pl-2.5 pr-7 text-[13px] text-fg outline-none hairline focus:shadow-[0_0_0_3px_var(--accent-soft)]',
        className
      )}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%23888' stroke-width='1.5' stroke-linecap='round'/%3E%3C/svg%3E\")"
      }}
    >
      {opts.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Switch({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-[20px] w-[34px] shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-40',
        checked ? 'bg-accent' : 'bg-black/15 dark:bg-white/18'
      )}
    >
      <span
        className="absolute h-[16px] w-[16px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,.25)] transition-transform duration-200"
        style={{ transform: `translateX(${checked ? 16 : 2}px)` }}
      />
    </button>
  )
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = 'md'
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode }[]
  size?: 'sm' | 'md'
}) {
  return (
    <div className={cn('inline-flex rounded-[9px] bg-field p-[2px] hairline', size === 'sm' ? 'h-7' : 'h-8')}>
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex items-center gap-1 rounded-[7px] px-2.5 text-[12.5px] font-medium transition-all duration-150',
            value === o.value ? 'bg-card text-fg shadow-[0_1px_2px_rgba(0,0,0,.1),0_0_0_0.5px_rgba(0,0,0,.06)] dark:bg-white/15' : 'text-fg-3 hover:text-fg'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Slider({ value, min, max, step = 1, onChange, format }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; format?: (v: number) => string }) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 w-40 cursor-pointer appearance-none rounded-full [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[0_1px_3px_rgba(0,0,0,.3),0_0_0_0.5px_rgba(0,0,0,.1)]"
        style={{ background: `linear-gradient(90deg, var(--accent) ${pct}%, var(--line-2) ${pct}%)` }}
      />
      <span className="w-12 font-mono text-[12px] text-fg-2">{format ? format(value) : value}</span>
    </div>
  )
}

// ---------------- Kbd ----------------

export function Kbd({ keys, className }: { keys: string | string[]; className?: string }) {
  const list = Array.isArray(keys) ? keys : prettyShortcut(keys, isMac)
  return (
    <span className={cn('inline-flex items-center gap-[3px]', className)}>
      {list.map((k, i) => (
        <kbd key={i} className="kbd">
          {k}
        </kbd>
      ))}
    </span>
  )
}

// ---------------- Shortcut recorder ----------------

const CODE_MAP: Record<string, string> = {
  Space: 'Space',
  Enter: 'Enter',
  Tab: 'Tab',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Delete: 'Delete',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown'
}

function keyFromCode(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit\d$/.test(code)) return code.slice(5)
  if (/^F\d{1,2}$/.test(code)) return code
  if (/^Numpad\d$/.test(code)) return `num${code.slice(6)}`
  return CODE_MAP[code] ?? null
}

export function ShortcutInput({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: boolean }) {
  const [recording, setRecording] = useState(false)
  const [preview, setPreview] = useState<string[]>([])
  const ref = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!recording) return
    void invoke('shortcuts:suspend', true)
    const onKey = (e: KeyboardEvent): void => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') {
        setRecording(false)
        return
      }
      if ((e.key === 'Backspace' || e.key === 'Delete') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        onChange('')
        setRecording(false)
        return
      }
      const mods: string[] = []
      if (e.metaKey) mods.push(isMac ? 'Command' : 'Super')
      if (e.ctrlKey) mods.push('Control')
      if (e.altKey) mods.push('Alt')
      if (e.shiftKey) mods.push('Shift')
      const key = keyFromCode(e.code)
      setPreview(prettyShortcut([...mods, key ?? ''].filter(Boolean).join('+'), isMac))
      if (!key) return
      if (!mods.length && !/^F\d/.test(key)) return
      onChange([...mods, key].join('+'))
      setRecording(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      void invoke('shortcuts:suspend', false)
      setPreview([])
    }
  }, [recording])

  return (
    <button
      ref={ref}
      onClick={() => setRecording((r) => !r)}
      onBlur={() => setRecording(false)}
      className={cn(
        'inline-flex h-8 min-w-[132px] items-center justify-between gap-2 rounded-[8px] bg-field px-2.5 text-[12.5px] hairline transition-shadow',
        recording && 'shadow-[0_0_0_3px_var(--accent-soft),inset_0_0_0_1px_var(--accent)]',
        error && !recording && 'shadow-[inset_0_0_0_1px_var(--color-danger)]'
      )}
    >
      {recording ? (
        preview.length ? (
          <Kbd keys={preview} />
        ) : (
          <span className="text-accent">按下快捷键…</span>
        )
      ) : value ? (
        <Kbd keys={value} />
      ) : (
        <span className="text-fg-4">点击录制</span>
      )}
      {!recording && value && (
        <span
          className="rounded p-0.5 text-fg-4 hover:bg-hover hover:text-fg"
          onClick={(e) => {
            e.stopPropagation()
            onChange('')
          }}
        >
          <X size={12} />
        </span>
      )}
    </button>
  )
}

// ---------------- Modal ----------------

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  width = 520,
  bare
}: {
  open: boolean
  onClose: () => void
  title?: ReactNode
  children: ReactNode
  footer?: ReactNode
  width?: number
  bare?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const f = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', f, true)
    return () => window.removeEventListener('keydown', f, true)
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-6 backdrop-blur-[2px] anim-fade dark:bg-black/45" onMouseDown={onClose}>
      <div
        className="flex max-h-full flex-col overflow-hidden rounded-[14px] bg-pop pop-shadow anim-scale"
        style={{ width }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {title && (
          <div className="flex h-12 shrink-0 items-center justify-between px-5 text-[14px] font-semibold">
            <div className="min-w-0 truncate">{title}</div>
            <IconButton onClick={onClose} title="关闭">
              <X size={15} />
            </IconButton>
          </div>
        )}
        {bare ? children : <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>}
        {footer && <div className="flex shrink-0 items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body
  )
}

export function confirmDialog(message: string): boolean {
  return window.confirm(message)
}

// ---------------- Misc ----------------

export function Empty({ icon, title, desc, action }: { icon?: ReactNode; title: string; desc?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center anim-fade">
      {icon && <div className="mb-3 text-fg-4">{icon}</div>}
      <div className="text-[13.5px] font-medium text-fg-2">{title}</div>
      {desc && <div className="mt-1 max-w-[340px] text-[12.5px] leading-relaxed text-fg-3">{desc}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Spinner({ size = 14 }: { size?: number }) {
  return <Loader2 size={size} className="animate-spin text-fg-3" />
}

export function Dots() {
  return (
    <span className="inline-flex items-center gap-[3px]">
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-[5px] w-[5px] rounded-full bg-fg-3" style={{ animation: `pulse-dot 1.2s ${i * 0.16}s infinite` }} />
      ))}
    </span>
  )
}

export function Tag({ children, color, onRemove, className }: { children: ReactNode; color?: string; onRemove?: () => void; className?: string }) {
  return (
    <span
      className={cn('inline-flex h-[20px] items-center gap-1 rounded-[6px] px-1.5 text-[11.5px] font-medium', className)}
      style={color ? { color, background: `color-mix(in srgb, ${color} 13%, transparent)` } : { color: 'var(--fg-2)', background: 'var(--field)' }}
    >
      {children}
      {onRemove && (
        <X size={11} className="cursor-pointer opacity-60 hover:opacity-100" onClick={onRemove} />
      )}
    </span>
  )
}

/** 轻量 Toast */
let toastFn: ((m: string, kind?: 'ok' | 'err') => void) | null = null
export function toast(m: string, kind: 'ok' | 'err' = 'ok'): void {
  toastFn?.(m, kind)
}
export function ToastHost() {
  const [items, setItems] = useState<{ id: number; m: string; kind: 'ok' | 'err' }[]>([])
  useEffect(() => {
    toastFn = (m, kind = 'ok') => {
      const id = Date.now() + Math.random()
      setItems((x) => [...x, { id, m, kind }])
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 2600)
    }
    return () => {
      toastFn = null
    }
  }, [])
  return createPortal(
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2">
      {items.map((i) => (
        <div
          key={i.id}
          className={cn(
            'anim-scale rounded-full px-4 py-2 text-[12.5px] font-medium shadow-[0_8px_24px_rgba(0,0,0,.18)] backdrop-blur-md',
            i.kind === 'err' ? 'bg-danger text-white' : 'bg-[#1d1d1f]/90 text-white dark:bg-white/90 dark:text-[#1d1d1f]'
          )}
        >
          {i.m}
        </div>
      ))}
    </div>,
    document.body
  )
}

export function Field({ label, desc, children, className }: { label: ReactNode; desc?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-center justify-between gap-6 py-3', className)}>
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-fg">{label}</div>
        {desc && <div className="mt-0.5 text-[12px] leading-snug text-fg-3">{desc}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  )
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-[12px] bg-card px-4 hairline shadow-[0_1px_2px_rgba(0,0,0,.03)] dark:bg-white/[.035]', className)}>{children}</div>
}

export function Divider() {
  return <div className="h-px bg-line" />
}
