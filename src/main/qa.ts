// 开发自检：ORBIT_QA=<steps.json> 时按步骤驱动界面并截取真实屏幕区域（screencapture -R）
import { app, BrowserWindow } from 'electron'
import { execFile } from 'child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { host } from './host'
import { getSearchWindow, showSearch, enterFeature, getActivePlugin } from './windows/search'
import { openLife, openSettings, openStash, allPanels } from './windows/panels'
import { qaExpand, collapse, getBallBounds } from './windows/ball'

type Step = Record<string, any>

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function target(name: string): BrowserWindow | null {
  if (name === 'search') return getSearchWindow()
  if (name === 'ball') return BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith('#ball')) ?? null
  const titles: Record<string, string> = { life: 'Life', settings: 'Orbit 设置' }
  const w = BrowserWindow.getAllWindows().find((x) => x.getTitle() === titles[name] || x.webContents.getURL().includes(`#${name}`))
  return w ?? allPanels().find((p) => p.webContents.getURL().includes(name)) ?? null
}

async function capture(rect: Electron.Rectangle, file: string): Promise<void> {
  const r = `${rect.x},${rect.y},${rect.width},${rect.height}`
  await new Promise<void>((res) => execFile('screencapture', ['-x', '-R', r, file], () => res()))
}

export async function startQa(): Promise<void> {
  const stepsFile = process.env.ORBIT_QA!
  const outDir = process.env.ORBIT_QA_OUT ?? join(app.getPath('temp'), 'orbit-qa')
  mkdirSync(outDir, { recursive: true })
  const log: string[] = []
  let steps: Step[] = []
  try {
    steps = JSON.parse(readFileSync(stepsFile, 'utf8'))
  } catch (e) {
    log.push(`cannot read steps: ${e}`)
  }
  await sleep(2500)
  for (const s of steps) {
    try {
      switch (s.do) {
        case 'wait':
          await sleep(s.ms ?? 500)
          break
        case 'expand':
          qaExpand()
          break
        case 'collapse':
          collapse()
          break
        case 'search':
          await showSearch({ query: s.query ?? '' })
          break
        case 'enter':
          await enterFeature({ pluginId: s.pluginId, code: s.code, payload: s.payload ?? '', type: s.type ?? 'text' })
          break
        case 'life':
          openLife(s.route)
          break
        case 'stash':
          await openStash(s.tab)
          break
        case 'settings':
          openSettings(s.section)
          break
        case 'module':
          host.openModule(s.id)
          break
        case 'eval': {
          const w = target(s.target)
          const r = await w?.webContents.executeJavaScript(s.js)
          log.push(`eval ${s.target}: ${JSON.stringify(r)?.slice(0, 2000)}`)
          break
        }
        case 'eval-plugin': {
          const v = getActivePlugin()?.view
          const r = await v?.webContents.executeJavaScript(s.js)
          log.push(`eval-plugin: ${JSON.stringify(r)?.slice(0, 2000)}`)
          break
        }
        case 'capture-plugin': {
          const view = getActivePlugin()?.view
          if (!view) throw new Error('no active plugin view')
          const image = await view.webContents.capturePage()
          writeFileSync(join(outDir, `${s.name}.png`), image.toPNG())
          log.push(`captured plugin ${s.name} ${image.getSize().width}x${image.getSize().height}`)
          break
        }
        case 'hide': {
          const w = target(s.target)
          w?.hide()
          break
        }
        case 'capture': {
          let rect: Electron.Rectangle | null = null
          if (s.target === 'ball' || s.target === 'menu') {
            const b = getBallBounds()
            if (b) {
              const m = s.margin ?? 150
              rect = { x: b.x - m, y: b.y - m, width: b.width + m * 2, height: b.height + m * 2 }
            }
          } else if (s.rect) {
            rect = s.rect
          } else {
            const w = target(s.target)
            if (w) {
              const b = w.getBounds()
              const m = s.margin ?? 24
              rect = { x: b.x - m, y: b.y - m, width: b.width + m * 2, height: b.height + m * 2 }
            }
          }
          if (rect) {
            await capture(rect, join(outDir, `${s.name}.png`))
            log.push(`captured ${s.name} ${JSON.stringify(rect)}`)
          } else log.push(`no target for ${s.name}`)
          break
        }
        case 'quit':
          writeFileSync(join(outDir, 'qa-log.txt'), log.join('\n'))
          app.quit()
          return
      }
    } catch (e) {
      log.push(`step ${JSON.stringify(s)} failed: ${e}`)
    }
  }
  writeFileSync(join(outDir, 'qa-log.txt'), log.join('\n'))
}
