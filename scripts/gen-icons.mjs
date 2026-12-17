// 生成内置插件图标 / 应用图标 / 托盘图标的 SVG（node scripts/gen-icons.mjs）
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as L from 'lucide-react'
import { writeFileSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const PLUGINS = {
  calc: ['Calculator', '#FF9F0A', '#FF6B00'],
  translate: ['Languages', '#5B8CFF', '#3D5BFF'],
  ocr: ['ScanText', '#2BD39A', '#0E9F6E'],
  cyberchef: ['ChefHat', '#FF6B6B', '#C92A2A'],
  devtools: ['Binary', '#A78BFA', '#7C3AED'],
  files: ['FolderSearch', '#4FB3FF', '#0A84FF'],
  websearch: ['Globe', '#38D0E0', '#0891B2'],
  system: ['Power', '#9CA3AF', '#4B5563'],
  json: ['Braces', '#FBBF24', '#D97706'],
  ai: ['Sparkles', '#E879F9', '#9333EA']
}

function glyph(name, size = 24, color = '#fff', stroke = 2) {
  const C = L[name]
  if (!C) throw new Error('no icon ' + name)
  return renderToStaticMarkup(createElement(C, { size, color, strokeWidth: stroke }))
}

function inner(svg) {
  return svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')
}

function tile(name, c1, c2) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>
    <linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>
  </defs>
  <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#g)"/>
  <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#h)"/>
  <rect x="2.5" y="2.5" width="59" height="59" rx="14.5" fill="none" stroke="#fff" stroke-opacity=".18"/>
  <g transform="translate(16 16) scale(1.3333)" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner(glyph(name))}</g>
</svg>
`
}

for (const [id, [name, c1, c2]] of Object.entries(PLUGINS)) {
  const f = join(root, 'resources/plugins', id, 'icon.svg')
  mkdirSync(dirname(f), { recursive: true })
  writeFileSync(f, tile(name, c1, c2))
}

// 应用图标：macOS 圆角方形 + 轨道球
const appIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2B2B36"/><stop offset="1" stop-color="#0E0E13"/></linearGradient>
    <radialGradient id="core" cx="0.38" cy="0.34" r="0.7"><stop offset="0" stop-color="#ffffff"/><stop offset="0.28" stop-color="#9DB6FF"/><stop offset="0.62" stop-color="#4F7CFF"/><stop offset="1" stop-color="#2440B8"/></radialGradient>
    <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4F7CFF"/><stop offset="0.5" stop-color="#FF7A45"/><stop offset="1" stop-color="#1FB784"/></linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#4F7CFF" stop-opacity=".55"/><stop offset="1" stop-color="#4F7CFF" stop-opacity="0"/></radialGradient>
    <linearGradient id="hl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".14"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></linearGradient>
  </defs>
  <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#bg)"/>
  <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#hl)"/>
  <rect x="101" y="101" width="822" height="822" rx="184" fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="2"/>
  <circle cx="512" cy="512" r="300" fill="url(#glow)"/>
  <ellipse cx="512" cy="512" rx="290" ry="118" fill="none" stroke="url(#ring)" stroke-width="22" transform="rotate(-28 512 512)" stroke-linecap="round"/>
  <circle cx="512" cy="512" r="150" fill="url(#core)"/>
  <ellipse cx="470" cy="452" rx="62" ry="34" fill="#fff" fill-opacity=".35" transform="rotate(-28 470 452)"/>
  <path d="M 256 646 A 290 118 -28 0 0 768 378" fill="none" stroke="url(#ring)" stroke-width="22" transform="rotate(0 512 512)" stroke-linecap="round" opacity="0"/>
  <circle cx="768" cy="376" r="34" fill="#FF7A45"/>
  <circle cx="768" cy="376" r="34" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="4"/>
</svg>
`
mkdirSync(join(root, 'build'), { recursive: true })
writeFileSync(join(root, 'build/icon.svg'), appIcon)

// 托盘模板图标（黑色 + 透明，系统自动反色）
const tray = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36">
  <circle cx="18" cy="18" r="6.2" fill="#000"/>
  <ellipse cx="18" cy="18" rx="14" ry="6" fill="none" stroke="#000" stroke-width="2.4" transform="rotate(-28 18 18)"/>
  <circle cx="29.2" cy="11.6" r="3" fill="#000"/>
</svg>
`
writeFileSync(join(root, 'resources/tray.svg'), tray)
console.log('icons generated')
