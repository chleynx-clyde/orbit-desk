import { app, net, protocol } from 'electron'
import { existsSync } from 'fs'
import { extname, join, normalize } from 'path'
import { pathToFileURL } from 'url'
import { paths } from './paths'

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.ico', '.avif'])

export function registerSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'orbit',
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
    }
  ])
}

const fileIconCache = new Map<string, Buffer>()

export function handleProtocol(): void {
  protocol.handle('orbit', async (req) => {
    const url = new URL(req.url)
    const host = url.hostname
    const rest = decodeURIComponent(url.pathname.slice(1))
    try {
      if (host === 'icon') {
        const file = join(paths.iconCache, normalize(rest).replace(/^(\.\.[/\\])+/, ''))
        if (existsSync(file)) return net.fetch(pathToFileURL(file).toString())
        return new Response('not found', { status: 404 })
      }
      if (host === 'file') {
        if (!IMAGE_EXT.has(extname(rest).toLowerCase())) return new Response('forbidden', { status: 403 })
        if (!existsSync(rest)) return new Response('not found', { status: 404 })
        return net.fetch(pathToFileURL(rest).toString())
      }
      if (host === 'fileicon') {
        let buf = fileIconCache.get(rest)
        if (!buf) {
          const img = await app.getFileIcon(rest, { size: 'normal' })
          buf = img.toPNG()
          if (fileIconCache.size > 500) fileIconCache.clear()
          fileIconCache.set(rest, buf)
        }
        return new Response(new Uint8Array(buf), { headers: { 'content-type': 'image/png' } })
      }
    } catch (e) {
      return new Response(String(e), { status: 500 })
    }
    return new Response('bad request', { status: 400 })
  })
}

export function fileUrl(p: string): string {
  return `orbit://file/${encodeURIComponent(p)}`
}
