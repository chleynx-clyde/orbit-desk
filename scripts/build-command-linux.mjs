#!/usr/bin/env node
// Rebuild the bundled English tldr pages from the pinned upstream archive.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';

const archive = process.argv[2] ?? '/tmp/orbit-command-sources/tldr-pinned.zip';
const expectedHash = 'cb12a83d9e62702d46b4510745c36b1d663dbf570c8766701449f2ecee1a2054';
const commit = '2dfc10d53e480521cb686c3ef467c4ff6f3f13d1';
const prefix = `tldr-${commit}/`;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'resources/plugins/command-reference');
const ctfTools = new Set('binwalk exiftool tshark tcpdump gdb readelf objdump checksec nmap hashcat john steghide zsteg foremost xxd strings file jq wireshark radare2 openssl yara volatility pwndbg socat nc curl hexdump 7z unzip sqlite3 python pwn sha256sum'.split(' '));

const digest = createHash('sha256').update(readFileSync(archive)).digest('hex');
if (digest !== expectedHash) throw new Error(`tldr archive SHA256 mismatch: ${digest}; expected ${expectedHash}`);
const zip = new AdmZip(archive);
const pages = zip.getEntries().map((entry) => entry.entryName)
  .filter((member) => member.startsWith(prefix) && /^pages\/(common|linux)\/[^/]+\.md$/.test(member.slice(prefix.length))).sort();
const names = new Map();
for (const member of pages) {
  const name = member.slice(member.lastIndexOf('/') + 1, -3);
  names.set(name, (names.get(name) ?? 0) + 1);
}
const records = pages.map((member) => {
  const relative = member.slice(prefix.length);
  const [, platform, filename] = /^pages\/(common|linux)\/([^/]+\.md)$/.exec(relative);
  const command = filename.slice(0, -3);
  const body = zip.getEntry(member).getData().toString('utf8');
  const lines = body.split(/\r?\n/);
  const heading = lines.findIndex((line) => line.startsWith('# '));
  const descriptions = [];
  for (let index = heading + 1; index < lines.length; index++) {
    const line = lines[index].trim();
    if (line.startsWith('> ')) descriptions.push(line.slice(2));
    else if (line && descriptions.length) break;
    else if (line && heading >= 0) break;
  }
  const summary = descriptions.filter((line) => !/^More information:/i.test(line)).join(' ');
  if (!body.trim() || !summary) throw new Error(`Missing body or summary in ${member}`);
  return {
    id: `tldr/${platform}/${command}`,
    group: ctfTools.has(command) ? 'CTF' : 'Linux',
    name: names.get(command) > 1 ? `${command} (${platform})` : command,
    summary,
    body,
    source: 'tldr-pages',
    url: `https://github.com/tldr-pages/tldr/blob/${commit}/${relative}`,
    keywords: [command, platform, 'tldr'],
  };
});
if (new Set(records.map(({ id }) => id)).size !== records.length || records.length < 4000) {
  throw new Error(`Expected at least 4000 distinct English pages; got ${records.length}`);
}
mkdirSync(resolve(output, 'data'), { recursive: true });
writeFileSync(resolve(output, 'data/linux.json'), `${JSON.stringify(records)}\n`);
writeFileSync(resolve(output, 'TLDR_LICENSE.md'), zip.getEntry(`${prefix}LICENSE.md`).getData());
console.log(`Bundled ${records.length} tldr pages: ${records.filter(({ group }) => group === 'Linux').length} Linux, ${records.filter(({ group }) => group === 'CTF').length} CTF`);
