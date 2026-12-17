// 使用 Electron(Chromium) 把 SVG 渲染为 PNG：electron scripts/rasterize.cjs
const { app, BrowserWindow, nativeImage } = require('electron')
const { readFileSync, writeFileSync, mkdirSync, rmSync } = require('fs')
const { join } = require('path')
const { tmpdir } = require('os')
const { execFileSync } = require('child_process')

const root = join(__dirname, '..')
const BASE = 1024
let win

async function renderBase(svgFile) {
  const svg = readFileSync(svgFile, 'utf8')
  const html = `<html><body style="margin:0;background:transparent;overflow:hidden"><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="${BASE}" height="${BASE}" style="display:block"></body></html>`
  const tmp = join(tmpdir(), `orbit-raster-${process.pid}.html`)
  writeFileSync(tmp, html)
  await win.loadFile(tmp)
  await new Promise((r) => setTimeout(r, 300))
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: BASE, height: BASE })
  return nativeImage.createFromBuffer(img.toPNG())
}

const at = (img, size) => img.resize({ width: size, height: size, quality: 'best' }).toPNG()

app.disableHardwareAcceleration()
app.on('window-all-closed', () => {})
app.whenReady().then(async () => {
  try {
    win = new BrowserWindow({ width: BASE, height: BASE, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } })
    const icon = await renderBase(join(root, 'build/icon.svg'))
    writeFileSync(join(root, 'build/icon.png'), at(icon, 1024))
    writeFileSync(join(root, 'resources/icon.png'), at(icon, 512))
    const set = join(root, 'build/icon.iconset')
    rmSync(set, { recursive: true, force: true })
    mkdirSync(set, { recursive: true })
    for (const s of [16, 32, 128, 256, 512]) {
      writeFileSync(join(set, `icon_${s}x${s}.png`), at(icon, s))
      writeFileSync(join(set, `icon_${s}x${s}@2x.png`), at(icon, s * 2))
    }
    execFileSync('iconutil', ['-c', 'icns', set, '-o', join(root, 'build/icon.icns')])
    rmSync(set, { recursive: true, force: true })
    const tray = await renderBase(join(root, 'resources/tray.svg'))
    writeFileSync(join(root, 'resources/trayTemplate.png'), at(tray, 18))
    writeFileSync(join(root, 'resources/trayTemplate@2x.png'), at(tray, 36))
    console.log('rasterized')
  } catch (e) {
    console.error('raster failed', e)
  }
  app.exit(0)
})
