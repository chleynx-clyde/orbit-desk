import { useEffect, useState } from 'react'
import type { ModuleConfig } from '@shared/types'
import { prettyShortcut } from '@shared/utils'
import { Icon } from '../../components/Icon'
import { orbit, useIpc, useTheme, isMac } from '../../lib/ipc'

interface Layout {
  expanded: boolean
  cx: number
  cy: number
  angle: number
  radius: number
  bubble: number
  ballSize: number
  docked: 'left' | 'right' | null
  modules: ModuleConfig[]
  showLabels: boolean
}

const STEP = 0.98 // 相邻气泡夹角（弧度）

export function OrbitMenu() {
  const dark = useTheme()
  const [layout, setLayout] = useState<Layout | null>(null)
  const [open, setOpen] = useState(false)
  const [hoverId, setHoverId] = useState<string | null>(null)

  useEffect(() => {
    document.body.style.background = 'transparent'
  }, [])

  useIpc('menu:layout', (l: Partial<Layout>) => {
    if (l.expanded) {
      setLayout(l as Layout)
      setOpen(false)
      requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)))
    } else {
      setOpen(false)
      setHoverId(null)
    }
  })

  if (!layout) return null
  const { cx, cy, radius: R, bubble: B, modules, angle } = layout
  const n = modules.length

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      {/* 轨道环 */}
      <div
        className="pointer-events-none absolute rounded-full"
        style={{
          left: cx - R,
          top: cy - R,
          width: R * 2,
          height: R * 2,
          border: `1px dashed ${dark ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.16)'}`,
          opacity: open ? 1 : 0,
          transform: `scale(${open ? 1 : 0.5}) rotate(${open ? 0 : -40}deg)`,
          transition: 'opacity .22s ease-out, transform .32s cubic-bezier(.34,1.56,.64,1)'
        }}
      />
      {modules.map((m, i) => {
        const a = angle + (i - (n - 1) / 2) * STEP
        const x = cx + Math.cos(a) * R
        const y = cy + Math.sin(a) * R
        const hovered = hoverId === m.id
        const delay = i * 34
        const cos = Math.cos(a)
        const sin = Math.sin(a)
        const lx = x + cos * (B / 2 + 8)
        const ly = y + sin * (B / 2 + 8)
        const align = cos > 0.38 ? 'left' : cos < -0.38 ? 'right' : 'center'
        const keys = prettyShortcut(m.shortcut, isMac)
        return (
          <div key={m.id}>
            <button
              className="absolute flex items-center justify-center rounded-full outline-none"
              style={{
                width: B,
                height: B,
                left: (open ? x : cx) - B / 2,
                top: (open ? y : cy) - B / 2,
                opacity: open ? 1 : 0,
                transform: `scale(${open ? (hovered ? 1.12 : 1) : 0.3})`,
                transition: `left .34s cubic-bezier(.34,1.56,.64,1) ${delay}ms, top .34s cubic-bezier(.34,1.56,.64,1) ${delay}ms, opacity .18s ${delay}ms, transform .22s cubic-bezier(.34,1.56,.64,1), box-shadow .2s`,
                background: dark
                  ? `linear-gradient(160deg, #34343c 0%, #22222a 100%)`
                  : `linear-gradient(160deg, #ffffff 0%, #f1f1f4 100%)`,
                boxShadow: hovered
                  ? `0 0 0 2px ${m.color}, 0 8px 20px color-mix(in srgb, ${m.color} 45%, transparent)`
                  : `0 0 0 0.5px ${dark ? 'rgba(255,255,255,.14)' : 'rgba(0,0,0,.08)'}, 0 6px 16px rgba(0,0,0,${dark ? 0.45 : 0.18})`
              }}
              onMouseEnter={() => setHoverId(m.id)}
              onMouseLeave={() => setHoverId(null)}
              onClick={() => orbit.send('menu:open', m.id)}
            >
              <Icon spec={m.icon} size={m.icon.startsWith('lucide:') ? 21 : 26} color={m.color} strokeWidth={2.1} rounded={B / 2} />
            </button>
            {layout.showLabels && (
              <div
                className="pointer-events-none absolute whitespace-nowrap"
                style={{
                  left: lx,
                  top: ly,
                  transform: `translate(${align === 'left' ? '0' : align === 'right' ? '-100%' : '-50%'}, ${align === 'center' ? (sin > 0 ? '0' : '-100%') : '-50%'})`,
                  opacity: open ? 1 : 0,
                  transition: `opacity .2s ${delay + 120}ms`
                }}
              >
                <div
                  className="flex items-center gap-1.5 rounded-[8px] px-2 py-[3px] text-[12px] font-semibold"
                  style={{
                    color: dark ? '#f4f4f6' : '#1d1d1f',
                    background: dark ? 'rgba(30,30,36,.88)' : 'rgba(255,255,255,.92)',
                    boxShadow: `0 0 0 0.5px ${dark ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.08)'}, 0 4px 12px rgba(0,0,0,${dark ? 0.4 : 0.12})`,
                    outline: hovered ? `1.5px solid ${m.color}` : 'none'
                  }}
                >
                  <span>{m.name}</span>
                  {keys.length > 0 && (
                    <span className="font-mono text-[10.5px] font-medium" style={{ color: dark ? 'rgba(255,255,255,.5)' : 'rgba(0,0,0,.4)' }}>
                      {keys.join('')}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
