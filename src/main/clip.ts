// Electron 45 起 clipboard 改为异步 W3C 风格 API，这里统一封装
import { clipboard, ClipboardItem, nativeImage } from 'electron'

const RAW = (fmt: string): string => `electron application/osclipboard;format="${fmt}"`

export async function readText(): Promise<string> {
  try {
    return await clipboard.readText()
  } catch {
    return ''
  }
}

export async function writeText(text: string): Promise<void> {
  await clipboard.writeText(String(text))
}

async function blobToBuffer(b: unknown): Promise<Buffer | null> {
  if (b && typeof (b as Blob).arrayBuffer === 'function') return Buffer.from(await (b as Blob).arrayBuffer())
  if (typeof b === 'string') return Buffer.from(b, 'binary')
  return null
}

/** 读取剪贴板中的图片，统一转为 PNG */
export async function readImagePng(): Promise<Buffer | null> {
  try {
    const items = await clipboard.read()
    for (const item of items) {
      for (const t of ['image/png', 'image/jpeg', RAW('public.png'), RAW('public.tiff'), RAW('public.jpeg')]) {
        if (!item.types.includes(t)) continue
        const buf = await blobToBuffer(await item.getType(t))
        if (!buf?.length) continue
        if (t === 'image/png' || t === RAW('public.png')) return buf
        const img = nativeImage.createFromBuffer(buf)
        if (!img.isEmpty()) return img.toPNG()
      }
    }
  } catch {
    /* ignore */
  }
  return null
}

export async function writeImagePng(png: Buffer): Promise<void> {
  await clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }) })])
}

export async function writeImageFile(file: string): Promise<void> {
  const img = nativeImage.createFromPath(file)
  if (img.isEmpty()) throw new Error('无法读取图片')
  await writeImagePng(img.toPNG())
}

export async function writeImageDataUrl(dataUrl: string): Promise<void> {
  const img = nativeImage.createFromDataURL(dataUrl)
  await writeImagePng(img.toPNG())
}

export async function readImageDataUrl(): Promise<string | null> {
  const png = await readImagePng()
  return png ? `data:image/png;base64,${png.toString('base64')}` : null
}

/** 剪贴板中复制的文件（Finder 复制） */
export async function readFiles(): Promise<string[]> {
  try {
    const items = await clipboard.read()
    const out: string[] = []
    for (const item of items) {
      const t = RAW('public.file-url')
      if (!item.types.includes(t)) continue
      const buf = await blobToBuffer(await item.getType(t))
      const url = buf?.toString('utf8').replace(/\0/g, '').trim()
      if (url?.startsWith('file://')) out.push(decodeURIComponent(new URL(url).pathname))
    }
    return out
  } catch {
    return []
  }
}
