/* global Buffer */
// Packs dist/ into bombernova-crazygames.zip (index.html at the zip root, relative paths) for the CrazyGames upload.
// Run after `vite build` (npm run package does both). No dependencies: a minimal ZIP writer on node:zlib.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DIST = 'dist';
const OUT = 'bombernova-crazygames.zip';

function files(dir, base = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...files(path.join(dir, e.name), rel));
    else out.push(rel);
  }
  return out;
}

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('dist/index.html missing: run the build first (npm run package does)');
  process.exit(1);
}
const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
if (/(src|href)="\/(?!\/)/.test(html)) {
  console.error('dist/index.html uses an absolute path; CrazyGames needs relative paths (vite base: "./")');
  process.exit(1);
}

const list = files(DIST);
const locals = [];
const central = [];
let offset = 0;
// DOS time/date for 2026-01-01 00:00 (fixed, so the zip is reproducible).
const dosTime = 0;
const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
for (const rel of list) {
  const data = fs.readFileSync(path.join(DIST, rel));
  const deflated = zlib.deflateRawSync(data, { level: 9 });
  const useDeflate = deflated.length < data.length;
  const body = useDeflate ? deflated : data;
  const crc = zlib.crc32(data);
  const name = Buffer.from(rel, 'utf8');
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6); // UTF-8 names
  local.writeUInt16LE(useDeflate ? 8 : 0, 8);
  local.writeUInt16LE(dosTime, 10);
  local.writeUInt16LE(dosDate, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(0, 28);
  locals.push(local, name, body);
  const cen = Buffer.alloc(46);
  cen.writeUInt32LE(0x02014b50, 0);
  cen.writeUInt16LE(20, 4);
  cen.writeUInt16LE(20, 6);
  cen.writeUInt16LE(0x0800, 8);
  cen.writeUInt16LE(useDeflate ? 8 : 0, 10);
  cen.writeUInt16LE(dosTime, 12);
  cen.writeUInt16LE(dosDate, 14);
  cen.writeUInt32LE(crc, 16);
  cen.writeUInt32LE(body.length, 20);
  cen.writeUInt32LE(data.length, 24);
  cen.writeUInt16LE(name.length, 28);
  cen.writeUInt32LE(offset, 42);
  central.push(cen, name);
  offset += local.length + name.length + body.length;
}
const centralBuf = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(list.length, 8);
end.writeUInt16LE(list.length, 10);
end.writeUInt32LE(centralBuf.length, 12);
end.writeUInt32LE(offset, 16);
fs.writeFileSync(OUT, Buffer.concat([...locals, centralBuf, end]));
const raw = list.reduce((a, f) => a + fs.statSync(path.join(DIST, f)).size, 0);
console.log(`${OUT}: ${list.length} files, ${(raw / 1024 / 1024).toFixed(2)} MB unpacked, ${(fs.statSync(OUT).size / 1024 / 1024).toFixed(2)} MB zipped`);
