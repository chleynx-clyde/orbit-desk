import { useState, type ReactNode } from 'react'
import { ImagePlus } from 'lucide-react'
import { Icon } from '../../components/Icon'
import { Button, Input, cn } from '../../components/ui'
import { invoke } from '../../lib/ipc'

export function Section({ title, desc, children, extra }: { title: string; desc?: ReactNode; children: ReactNode; extra?: ReactNode }) {
  return (
    <section className="mb-7">
      <div className="mb-2 flex items-end justify-between gap-4 px-1">
        <div>
          <div className="text-[13px] font-semibold text-fg">{title}</div>
          {desc && <div className="mt-0.5 text-[12px] text-fg-3">{desc}</div>}
        </div>
        {extra}
      </div>
      {children}
    </section>
  )
}

export function Rows({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-line rounded-[12px] bg-card px-4 hairline shadow-[0_1px_2px_rgba(0,0,0,.03)] dark:bg-white/[.035]">{children}</div>
}

export function Row({ label, desc, children }: { label: ReactNode; desc?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-[48px] items-center justify-between gap-6 py-2.5">
      <div className="min-w-0">
        <div className="text-[13px] text-fg">{label}</div>
        {desc && <div className="mt-0.5 text-[11.5px] leading-relaxed text-fg-3">{desc}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  )
}

const LUCIDE_CHOICES = [
  'Search', 'Sparkles', 'Zap', 'Command', 'Rocket', 'Compass', 'Sun', 'Moon', 'Leaf', 'Sprout', 'Feather', 'BookOpen', 'NotebookPen', 'Brain',
  'Heart', 'Coffee', 'Briefcase', 'Layers', 'Inbox', 'Archive', 'ClipboardList', 'Package', 'Box', 'Star', 'Flame', 'Gem', 'Music', 'Camera',
  'Terminal', 'Code', 'Wand2', 'Bot', 'MessageCircle', 'Calendar', 'Clock', 'Target', 'Flag', 'Globe', 'Puzzle', 'Palette'
]
const EMOJI_CHOICES = ['🔍', '✨', '⚡️', '🚀', '🌱', '📔', '💼', '🧠', '☕️', '📦', '📋', '🗂️', '🎯', '🔥', '🌙', '🌈', '🍀', '🐱', '🦊', '🪐']

export function IconPicker({ value, onChange, color }: { value: string; onChange: (v: string) => void; color?: string }) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'lucide' | 'emoji'>(value.startsWith('emoji:') ? 'emoji' : 'lucide')
  const [custom, setCustom] = useState('')
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex h-9 w-9 items-center justify-center rounded-[9px] bg-field hairline hover:bg-sel"
        style={{ color }}
        title="更换图标"
      >
        <Icon spec={value} size={18} strokeWidth={2} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-11 z-30 w-[300px] rounded-[12px] bg-pop p-2.5 pop-shadow anim-scale">
            <div className="mb-2 flex gap-1">
              {(['lucide', 'emoji'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={cn('h-6 rounded-[6px] px-2 text-[12px] font-medium', tab === t ? 'bg-sel text-fg' : 'text-fg-3 hover:bg-hover')}
                >
                  {t === 'lucide' ? '线性图标' : 'Emoji'}
                </button>
              ))}
              <div className="flex-1" />
              <Button
                size="sm"
                variant="ghost"
                icon={<ImagePlus size={13} />}
                onClick={async () => {
                  const p = await invoke<string | null>('settings:choose-image')
                  if (p) {
                    onChange(`img:${p}`)
                    setOpen(false)
                  }
                }}
              >
                图片
              </Button>
            </div>
            <div className="grid grid-cols-8 gap-1">
              {(tab === 'lucide' ? LUCIDE_CHOICES.map((n) => `lucide:${n}`) : EMOJI_CHOICES.map((e) => `emoji:${e}`)).map((spec) => (
                <button
                  key={spec}
                  onClick={() => (onChange(spec), setOpen(false))}
                  className={cn('flex h-8 w-8 items-center justify-center rounded-[7px] hover:bg-hover', value === spec && 'bg-accent-soft')}
                  style={tab === 'lucide' ? { color } : undefined}
                >
                  <Icon spec={spec} size={17} strokeWidth={2} />
                </button>
              ))}
            </div>
            <div className="mt-2 flex gap-1.5">
              <Input
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                placeholder={tab === 'lucide' ? 'lucide 图标名，如 Cat' : '任意 Emoji'}
                className="h-7 flex-1 text-[12px]"
              />
              <Button
                size="sm"
                disabled={!custom.trim()}
                onClick={() => {
                  onChange(`${tab}:${custom.trim()}`)
                  setCustom('')
                  setOpen(false)
                }}
              >
                使用
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
