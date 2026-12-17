import * as Lucide from 'lucide-react'
import type { CSSProperties } from 'react'
import { imgSrc } from '../lib/ipc'

type LucideComp = React.ComponentType<{ size?: number; strokeWidth?: number; className?: string; style?: CSSProperties; color?: string }>

export function lucideByName(name: string): LucideComp | null {
  const c = (Lucide as unknown as Record<string, LucideComp>)[name]
  return c && (typeof c === 'function' || typeof c === 'object') ? c : null
}

export function Icon({
  spec,
  size = 18,
  className = '',
  strokeWidth = 1.8,
  color,
  rounded = 6,
  style
}: {
  spec?: string | null
  size?: number
  className?: string
  strokeWidth?: number
  color?: string
  rounded?: number
  style?: CSSProperties
}) {
  const s = spec || 'lucide:Circle'
  if (s.startsWith('lucide:')) {
    const C = lucideByName(s.slice(7)) ?? Lucide.CircleHelp
    return <C size={size} strokeWidth={strokeWidth} className={className} color={color} style={style} />
  }
  // 纯 emoji（插件列表项常直接返回 '😀'）
  const bareEmoji = !/[/:.\\]/.test(s) && [...s].length <= 4
  if (s.startsWith('emoji:') || bareEmoji) {
    return (
      <span className={`inline-flex items-center justify-center leading-none ${className}`} style={{ width: size, height: size, fontSize: size * 0.86, ...style }}>
        {bareEmoji ? s : s.slice(6)}
      </span>
    )
  }
  const src = s.startsWith('url:') ? s.slice(4) : s.startsWith('img:') ? imgSrc(s.slice(4)) : imgSrc(s)
  return (
    <img
      src={src}
      draggable={false}
      className={`object-contain ${className}`}
      style={{ width: size, height: size, borderRadius: rounded, ...style }}
      onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')}
    />
  )
}

/** 带底色的方形图标（用于列表/卡片） */
export function IconTile({ spec, color, size = 28, iconSize }: { spec?: string; color?: string; size?: number; iconSize?: number }) {
  const isGlyph = !spec || spec.startsWith('lucide:')
  if (!isGlyph) return <Icon spec={spec} size={size} rounded={size * 0.22} />
  const c = color ?? 'var(--accent)'
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        background: `linear-gradient(180deg, color-mix(in srgb, ${c} 92%, white) 0%, ${c} 100%)`,
        boxShadow: `inset 0 0 0 0.5px rgba(255,255,255,.25), 0 1px 2px color-mix(in srgb, ${c} 40%, transparent)`
      }}
    >
      <Icon spec={spec} size={iconSize ?? Math.round(size * 0.56)} color="#fff" strokeWidth={2} />
    </span>
  )
}
