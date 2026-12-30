import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPlugin } from './plugin-build.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const testBuild = process.argv.includes('--test-mode');
const { out, packageFiles } = await buildPlugin(path.join(root, 'dist'), testBuild, true);
if (!process.argv.includes('--skip-package')) {
  // Store entries without compression; no additional ZIP dependency is required.
  const files = [
    'index.js',
    'index.css',
    ...packageFiles.keys(),
    ...fs
      .readdirSync(path.join(out, 'images'))
      .sort()
      .map((name) => 'images/' + name),
    ...fs
      .readdirSync(path.join(out, 'assets'))
      .sort()
      .map((name) => 'assets/' + name),
  ];
  let offset = 0;
  const chunks = [],
    central = [];
  for (const name of files) {
    const data = fs.readFileSync(path.join(out, name)),
      filename = Buffer.from(name);
    let crc = 0xffffffff;
    for (const byte of data) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    crc = (crc ^ 0xffffffff) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(filename.length, 26);
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(0x800, 8);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(data.length, 20);
    header.writeUInt32LE(data.length, 24);
    header.writeUInt16LE(filename.length, 28);
    header.writeUInt32LE(offset, 42);
    chunks.push(local, filename, data);
    central.push(header, filename);
    offset += local.length + filename.length + data.length;
  }
  const directory = Buffer.concat(central),
    end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);

  const packageSuffix = process.argv
    .find((arg) => arg.startsWith('--package-suffix='))
    ?.split('=')[1];
  if (packageSuffix && !/^[a-z0-9-]+$/.test(packageSuffix))
    throw new Error('Invalid package suffix');
  const suffix = packageSuffix
    ? `-${packageSuffix}`
    : process.argv.includes('--caret-preview')
      ? '-caret'
      : '';
  fs.writeFileSync(
    path.join(root, 'dist', `package${testBuild ? '-test' : ''}${suffix}.zip`),
    Buffer.concat([...chunks, directory, end]),
  );
  if (!testBuild) await import('./studio/build.js');
}
console.log(`Built ${out}`);
