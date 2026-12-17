import { globalShortcut } from 'electron'
import { getSettings, settingsEvents } from './settings'
import { host } from './host'
import { broadcast } from './paths'
import { getPlugin } from './plugins/manager'
import { getSelectedText, rememberFrontmost } from './native/helper'
import { suppressClipboard } from './stash'

export interface ShortcutStatus {
  key: string
  accelerator: string
  ok: boolean
}

let status: ShortcutStatus[] = []
let lastSig = ''

function signature(): string {
  const s = getSettings()
  return JSON.stringify([s.modules.map((m) => [m.id, m.enabled, m.shortcut]), s.shortcuts, s.featureHotkeys])
}

function reg(key: string, acc: string, fn: () => void): void {
  if (!acc) return
  let ok = false
  try {
    ok = globalShortcut.register(acc, fn)
  } catch {
    ok = false
  }
  status.push({ key, accelerator: acc, ok })
}

export function registerShortcuts(force = false): ShortcutStatus[] {
  const sig = signature()
  if (!force && sig === lastSig) return status
  lastSig = sig
  globalShortcut.unregisterAll()
  status = []
  const s = getSettings()
  for (const m of s.modules) {
    if (m.enabled) reg(`module:${m.id}`, m.shortcut, () => host.openModule(m.id))
  }
  reg('toggleBall', s.shortcuts.toggleBall, () => host.toggleBall())
  for (const h of s.featureHotkeys) {
    reg(`feature:${h.pluginId}/${h.code}`, h.shortcut, () => void runFeatureHotkey(h.pluginId, h.code))
  }
  broadcast('shortcuts:status', status)
  return status
}

export function getShortcutStatus(): ShortcutStatus[] {
  return status
}

/** 录制快捷键时临时释放，避免被自己拦截 */
export function suspendShortcuts(on: boolean): void {
  if (on) {
    globalShortcut.unregisterAll()
    lastSig = ''
  } else {
    registerShortcuts(true)
  }
}

export function initShortcuts(): void {
  registerShortcuts(true)
  settingsEvents.on('change', () => registerShortcuts())
}

/** 功能快捷键：若该功能接受文本输入，则先读取当前选中的文本作为 payload（划词翻译等） */
async function runFeatureHotkey(pluginId: string, code: string): Promise<void> {
  const f = getPlugin(pluginId)?.manifest.features.find((x) => x.code === code)
  const wantsText = !!f?.cmds.some((c) => typeof c === 'object' && (c.type === 'over' || c.type === 'regex'))
  let text = ''
  if (wantsText) {
    await rememberFrontmost().catch(() => undefined)
    // 等用户松开快捷键的修饰键，避免与模拟的 ⌘C 冲突
    await new Promise((r) => setTimeout(r, 120))
    suppressClipboard(1500)
    text = (await getSelectedText()).trim()
  }
  await host.enterFeature({ pluginId, code, payload: text, type: text ? 'text' : 'hotkey' })
}

