// Zips dist/ for the Chrome Web Store: npm run package
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';

const { version } = JSON.parse(await readFile('dist/manifest.json', 'utf8'));
if (version !== JSON.parse(await readFile('package.json', 'utf8')).version) throw new Error('package.json and manifest.json versions differ');

const entries = await readdir('dist', { recursive: true, withFileTypes: true });
const files = entries.filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort();
const local = [];
const central = [];
let offset = 0;
for (const file of files) {
  const name = Buffer.from(path.relative('dist', file).replaceAll('\\', '/'));
  const content = await readFile(file);
  const packed = deflateRawSync(content, { level: 9 });
  const common = Buffer.alloc(26);
  common.writeUInt16LE(20, 0); // version needed
  common.writeUInt16LE(0x0800, 2); // UTF-8 names
  common.writeUInt16LE(8, 4); // deflate
  common.writeUInt16LE(0x21, 8); // 1980-01-01, so equal input gives an equal zip
  common.writeUInt32LE(crc32(content), 10);
  common.writeUInt32LE(packed.length, 14);
  common.writeUInt32LE(content.length, 18);
  common.writeUInt16LE(name.length, 22);
  local.push(Buffer.from('PK\x03\x04', 'latin1'), common, name, packed);
  const tail = Buffer.alloc(14);
  tail.writeUInt32LE(offset, 10);
  central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, tail, name);
  offset += 30 + name.length + packed.length;
}
const directory = Buffer.concat(central);
const end = Buffer.alloc(22);
end.write('PK\x05\x06', 'latin1');
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(directory.length, 12);
end.writeUInt32LE(offset, 16);
await mkdir('store', { recursive: true });
const out = `store/flight-watcher-extension-${version}.zip`;
await writeFile(out, Buffer.concat([...local, directory, end]));
console.log(`${out} (${files.length} files)`);
