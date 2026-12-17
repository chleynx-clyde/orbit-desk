import { execFile, spawn, ChildProcessWithoutNullStreams } from 'child_process'
import { existsSync, writeFileSync } from 'fs'
import { join } from 'path'
import { createInterface } from 'readline'
import { isMac, paths } from '../paths'

export function helperAvailable(): boolean {
  return isMac && existsSync(paths.helper)
}

export function runHelper<T = Record<string, unknown>>(
  args: string[],
  opts: { input?: string; timeout?: number } = {}
): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!helperAvailable()) return reject(new Error('原生助手不可用（仅 macOS，需先运行 npm run build:helper）'))
    const child = execFile(
      paths.helper,
      args,
      { timeout: opts.timeout ?? 30000, maxBuffer: 64 * 1024 * 1024 },
      (err, stdout) => {
        const lines = stdout.trim().split('\n').filter(Boolean)
        const last = lines[lines.length - 1]
        try {
          const json = last ? JSON.parse(last) : {}
          if (json.error) return reject(new Error(json.error))
          if (err && !last) return reject(err)
          resolve(json as T)
        } catch (e) {
          reject(err ?? e)
        }
      }
    )
    if (opts.input !== undefined) {
      child.stdin?.write(opts.input)
      child.stdin?.end()
    }
  })
}

export interface OcrResult {
  text: string
  lines: { text: string; confidence: number; x: number; y: number; w: number; h: number }[]
  width: number
  height: number
}

/** image: 文件路径 / dataURL / Buffer */
export async function ocr(image: string | Buffer): Promise<OcrResult> {
  let file: string
  if (Buffer.isBuffer(image)) {
    file = join(paths.temp, `ocr-${Date.now()}.png`)
    writeFileSync(file, image)
  } else if (image.startsWith('data:')) {
    file = join(paths.temp, `ocr-${Date.now()}.png`)
    writeFileSync(file, Buffer.from(image.split(',')[1], 'base64'))
  } else {
    file = image
  }
  return runHelper<OcrResult>(['ocr', file], { timeout: 60000 })
}

export interface FrontApp {
  pid: number
  bundleId: string
  name: string
  path: string
}

let lastFront: FrontApp | null = null

/** 在弹出 Orbit 面板前记录前台应用，关闭面板后可恢复焦点 */
export async function rememberFrontmost(): Promise<void> {
  if (!helperAvailable()) return
  try {
    const f = await runHelper<FrontApp>(['frontmost'], { timeout: 1500 })
    if (f && f.pid && f.pid !== process.pid && !f.bundleId.includes('Electron') && !f.bundleId.includes('orbit')) {
      lastFront = f
    }
  } catch {
    /* ignore */
  }
}

export function getLastFront(): FrontApp | null {
  return lastFront
}

export async function restoreFocus(): Promise<boolean> {
  if (!lastFront || !helperAvailable()) return false
  try {
    const r = await runHelper<{ ok: boolean; matched: boolean }>(['activate', String(lastFront.pid)], {
      timeout: 1500
    })
    if (r.matched) return true
  } catch {
    /* ignore */
  }
  // 兜底：LaunchServices 激活（Finder 无窗口时会新开窗口，跳过）
  if (lastFront.bundleId && lastFront.bundleId !== 'com.apple.finder') {
    await new Promise<void>((res) => execFile('open', ['-b', lastFront!.bundleId], () => res()))
    return true
  }
  return false
}

export async function simulatePaste(): Promise<boolean> {
  try {
    const r = await runHelper<{ ok: boolean; trusted: boolean }>(['paste'], { timeout: 1500 })
    return r.trusted
  } catch {
    return false
  }
}

/** 读取前台应用中当前选中的文本（需要辅助功能权限；读取不到返回空串） */
export async function getSelectedText(): Promise<string> {
  try {
    const r = await runHelper<{ text: string }>(['selection'], { timeout: 2000 })
    return r.text ?? ''
  } catch {
    return ''
  }
}

export async function isAccessibilityTrusted(prompt = false): Promise<boolean> {
  try {
    const r = await runHelper<{ trusted: boolean }>(prompt ? ['trusted', '--prompt'] : ['trusted'])
    return r.trusted
  } catch {
    return false
  }
}

export interface ClipEvent {
  changeCount: number
  types: string[]
  files: string[]
  app: string
  bundleId: string
}

let watcher: ChildProcessWithoutNullStreams | null = null

export function startClipWatch(onChange: (e: ClipEvent) => void): boolean {
  if (!helperAvailable()) return false
  stopClipWatch()
  const child = spawn(paths.helper, ['clipwatch'])
  watcher = child
  const rl = createInterface({ input: child.stdout })
  rl.on('line', (line) => {
    try {
      const e = JSON.parse(line)
      if (e.ready) return
      onChange(e as ClipEvent)
    } catch {
      /* ignore */
    }
  })
  child.on('exit', () => {
    if (watcher === child) {
      watcher = null
      // 意外退出时自动重启
      setTimeout(() => startClipWatch(onChange), 3000)
    }
  })
  return true
}

export function stopClipWatch(): void {
  if (watcher) {
    const w = watcher
    watcher = null
    w.kill()
  }
}

export interface AppInfoLine {
  path: string
  name: string
  englishName: string
  bundleId: string
  icon: boolean
}

export async function appInfo(items: { path: string; iconOut: string | null }[], size = 128): Promise<AppInfoLine[]> {
  return new Promise((resolve, reject) => {
    if (!helperAvailable()) return reject(new Error('helper unavailable'))
    const child = spawn(paths.helper, ['appinfo', String(size)])
    const out: AppInfoLine[] = []
    const rl = createInterface({ input: child.stdout })
    rl.on('line', (l) => {
      try {
        out.push(JSON.parse(l))
      } catch {
        /* ignore */
      }
    })
    child.on('error', reject)
    child.on('close', () => resolve(out))
    child.stdin.write(items.map((i) => `${i.path}\t${i.iconOut ?? '-'}`).join('\n') + '\n')
    child.stdin.end()
  })
}
