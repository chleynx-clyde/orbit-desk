import { readFileSync, statSync } from 'fs'
import { basename, extname } from 'path'
import type { ChatAttachment } from '@shared/types'

const MAX_CHARS = 80_000
const TEXT_EXT = new Set([
  '.txt', '.md', '.markdown', '.json', '.csv', '.tsv', '.log', '.yaml', '.yml', '.xml', '.html', '.htm',
  '.js', '.ts', '.tsx', '.jsx', '.py', '.java', '.go', '.rs', '.c', '.cpp', '.h', '.cs', '.rb', '.php',
  '.swift', '.kt', '.sql', '.sh', '.css', '.scss', '.vue', '.ini', '.toml', '.conf', '.env', '.srt', '.rtf'
])

async function pdfText(file: string): Promise<string> {
  const { extractText, getDocumentProxy } = await import('unpdf')
  const pdf = await getDocumentProxy(new Uint8Array(readFileSync(file)))
  const { text } = await extractText(pdf, { mergePages: true })
  return Array.isArray(text) ? text.join('\n\n') : text
}

async function docxText(file: string): Promise<string> {
  const mammoth = await import('mammoth')
  const r = await (mammoth.default ?? mammoth).extractRawText({ path: file })
  return r.value
}

export async function extractFileText(file: string): Promise<ChatAttachment> {
  const ext = extname(file).toLowerCase()
  const st = statSync(file)
  if (st.size > 50 * 1024 * 1024) throw new Error(`${basename(file)} 太大（>50MB）`)
  let text = ''
  if (ext === '.pdf') text = await pdfText(file)
  else if (ext === '.docx') text = await docxText(file)
  else if (TEXT_EXT.has(ext) || st.size < 2 * 1024 * 1024) {
    const buf = readFileSync(file)
    if (buf.subarray(0, 8000).includes(0)) throw new Error(`${basename(file)} 不是文本文件`)
    text = buf.toString('utf8')
  } else throw new Error(`暂不支持的文件类型：${ext}`)
  const chars = text.length
  if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS) + `\n\n…（已截断，原文共 ${chars} 字符）`
  return { name: basename(file), path: file, chars, text }
}
