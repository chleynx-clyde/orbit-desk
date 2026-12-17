import { useEffect, useRef, useState } from 'react'
import { orbit, useIpc, useSettings, imgSrc } from '../../lib/ipc'

const PAD = 14

/** 唱片与中心封面一起旋转；高光保持静止，形成黑胶反光。 */
export function RecordDisc({ size, image, colors }: { size: number; image: string | null; colors: string[] }) {
  const [c1, c2, c3] = colors
  return (
    <div className="pointer-events-none relative h-full w-full rounded-full">
      <div
        className="record-spin absolute inset-0 rounded-full"
        style={{
          background: 'repeating-radial-gradient(circle, #15171b 0px, #34363b 1px, #0c0e12 2px, #202227 3px)',
          boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.35), inset 0 0 0 3px #090b0e, inset 0 0 0 4px rgba(255,255,255,.12)'
        }}
      >
        <div
          className="absolute inset-[15%] overflow-hidden rounded-full"
          style={{ boxShadow: '0 0 0 1px rgba(255,255,255,.4), 0 0 0 3px #090b0e' }}
        >
          {image ? (
            <img src={imgSrc(image)} draggable={false} className="h-full w-full object-cover" alt="悬浮球封面" />
          ) : (
            <div
              className="flex h-full w-full items-center justify-center rounded-full font-semibold text-white"
              style={{ fontSize: Math.max(13, size * 0.28), background: `conic-gradient(from 45deg, ${c1}, ${c2}, ${c3}, ${c1})`, textShadow: '0 1px 3px rgba(0,0,0,.45)' }}
            >
              O
            </div>
          )}
        </div>
        <div
          className="absolute left-1/2 top-1/2 h-[6%] w-[6%] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ background: 'radial-gradient(circle at 35% 30%, #f5f5f5, #a4a8ae 50%, #202227 85%)', boxShadow: '0 0 0 1px #202227, 0 1px 2px rgba(0,0,0,.6)' }}
        />
      </div>
      <div
        className="absolute inset-0 rounded-full"
        style={{
          background: 'conic-gradient(from 15deg, transparent 0 14%, rgba(255,255,255,.24) 20%, transparent 30% 53%, rgba(255,255,255,.12) 61%, transparent 70%)',
          WebkitMask: 'radial-gradient(circle, transparent 0 37%, #000 42% 85%, transparent 100%)',
          mask: 'radial-gradient(circle, transparent 0 37%, #000 42% 85%, transparent 100%)'
        }}
      />
    </div>
  )
}

export function Ball() {
  const [settings] = useSettings()
  const [state, setState] = useState({ expanded: false, docked: null as null | 'left' | 'right', dragging: false })
  const [hover, setHover] = useState(false)
  const [dropping, setDropping] = useState(false)
  const [flash, setFlash] = useState<number | null>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean; id: number } | null>(null)

  useIpc('ball:state', (s) => setState(s))
  useIpc('ball:flash', (n: number) => {
    setFlash(n)
    setTimeout(() => setFlash(null), 1400)
  })

  useEffect(() => {
    document.body.style.background = 'transparent'
  }, [])

  if (!settings) return null
  const b = settings.ball
  const size = b.size
  const colors = settings.modules.map((m) => m.color)
  const active = hover || state.expanded || state.dragging || dropping

  const opacity = active ? 1 : state.docked ? b.idleOpacity * 0.85 : b.idleOpacity

  const onPointerDown = (e: React.PointerEvent): void => {
    if (e.button !== 0) return
    ;(e.target as Element).setPointerCapture(e.pointerId)
    drag.current = { x: e.screenX, y: e.screenY, moved: false, id: e.pointerId }
    orbit.send('ball:drag-start', e.screenX, e.screenY)
  }
  const onPointerMove = (e: React.PointerEvent): void => {
    const d = drag.current
    if (!d) return
    if (!d.moved && Math.hypot(e.screenX - d.x, e.screenY - d.y) < 4) return
    d.moved = true
    orbit.send('ball:drag-move', e.screenX, e.screenY)
  }
  const onPointerUp = (e: React.PointerEvent): void => {
    const d = drag.current
    drag.current = null
    if (!d) return
    try {
      ;(e.target as Element).releasePointerCapture(d.id)
    } catch {
      /* ignore */
    }
    if (d.moved) orbit.send('ball:drag-end')
    else {
      orbit.send('ball:drag-end')
      orbit.send('ball:click')
    }
  }

  return (
    <div
      className="flex h-screen w-screen items-center justify-center"
      style={{ padding: PAD }}
      onDragEnter={(e) => {
        e.preventDefault()
        setDropping(true)
      }}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
      }}
      onDragLeave={() => setDropping(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDropping(false)
        const files = [...e.dataTransfer.files].map((f) => orbit.pathForFile(f)).filter(Boolean)
        if (files.length) orbit.send('ball:drop-files', files)
      }}
    >
      <div
        className="relative"
        style={{
          width: size,
          height: size,
          opacity,
          transform: `scale(${state.dragging ? 0.94 : hover || state.expanded ? 1.06 : 1})`,
          transition: 'transform .22s cubic-bezier(.34,1.56,.64,1), opacity .25s, filter .2s',
          filter: `drop-shadow(0 ${active ? 6 : 4}px ${active ? 12 : 8}px rgba(0,0,0,${active ? 0.32 : 0.24}))`,
          cursor: state.dragging ? 'grabbing' : 'pointer'
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onMouseEnter={() => {
          setHover(true)
          orbit.send('ball:hover', true)
        }}
        onMouseLeave={() => {
          setHover(false)
          orbit.send('ball:hover', false)
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          orbit.send('ball:context-menu')
        }}
      >
        <RecordDisc size={size} image={b.image} colors={colors} />
        {dropping && (
          <div
            className="pointer-events-none absolute inset-[-4px] anim-scale"
            style={{ borderRadius: '50%', boxShadow: `0 0 0 2.5px ${colors[2]}, 0 0 16px ${colors[2]}` }}
          />
        )}
        {flash !== null && (
          <div
            className="pointer-events-none absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10.5px] font-bold text-white anim-scale"
            style={{ background: colors[2], boxShadow: '0 2px 6px rgba(0,0,0,.25)' }}
          >
            +{flash}
          </div>
        )}
      </div>
    </div>
  )
}
