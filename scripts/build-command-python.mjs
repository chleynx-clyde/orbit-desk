#!/usr/bin/env node
// Rebuild the bundled Python 3.15 reference from the official text archive.
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const archive = resolve(process.argv[2] ?? '/tmp/orbit-command-sources/python-docs.zip');
const expectedHash = '3646b2dcd42e4acd00123dbc4ba805d9be16c92e6c7f4857a72796eca0e354d2';
const actualHash = createHash('sha256').update(readFileSync(archive)).digest('hex');
if (actualHash !== expectedHash) {
  throw new Error(`Python documentation archive SHA256 mismatch: ${actualHash}`);
}

const prefix = 'python-3.15-docs-text/';
const zip = new AdmZip(archive);
const extract = (entry) => {
  const file = zip.getEntry(entry);
  if (!file) throw new Error(`Missing Python documentation page: ${entry}`);
  return new TextDecoder('utf-8', { fatal: true }).decode(file.getData());
};
const entries = zip.getEntries().map((entry) => entry.entryName)
  .filter((entry) => /^python-3\.15-docs-text\/(library|tutorial|howto)\/[^/]+\.txt$/.test(entry))
  .sort();

const documents = entries.map((entry) => {
  const relative = entry.slice(prefix.length).replace(/\.txt$/, '');
  const [section, basename] = relative.split('/');
  const body = extract(entry);
  const lines = body.split(/\r?\n/);
  // The plaintext export places an underline of =, -, *, or ~ below each heading.
  const headings = lines.flatMap((line, index) => {
    const next = lines[index + 1]?.trim() ?? '';
    const text = line.trim();
    return text && /^(\*{3,}|={3,}|-{3,}|~{3,})$/.test(next) && next.length >= text.length
      ? [text] : [];
  });
  const summary = headings[0] ?? lines.find((line) => line.trim() && !/^[*=~\- ]+$/.test(line))?.trim() ?? basename;
  return {
    id: `py/${relative}`,
    group: 'Python',
    name: basename === 'index' ? `${section}/index` : basename,
    summary,
    body,
    source: 'Python 官方文档 3.15',
    url: `https://docs.python.org/3.15/${relative}.html`,
    keywords: [...new Set([basename, section, ...headings])],
  };
});

const dataPath = resolve(root, 'resources/plugins/command-reference/data/python.json');
const licensePath = resolve(root, 'resources/plugins/command-reference/PYTHON_LICENSE.txt');
mkdirSync(dirname(dataPath), { recursive: true });
writeFileSync(dataPath, `${JSON.stringify(documents)}\n`);
writeFileSync(licensePath, extract(`${prefix}license.txt`));
console.log(`Python: ${documents.length} documents, ${readFileSync(dataPath).byteLength} JSON bytes, ${readFileSync(licensePath).byteLength} license bytes`);
