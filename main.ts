// Meme Sprint 3: AI Agent Goes Rogue
// Writes the entry image to $MAKEFUN_OUTPUT_DIR (default /output) as entry.png.
// Node 22, standard library only. Deterministic: same input bytes, same output bytes.

import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)));
const ART_PATH = join(repoRoot, 'art', 'entry.png');
const OUT_NAME = 'entry.png';

const MAX_BYTES = 1_048_576; // the gate's cap
const EXPECTED_W = 1024;
const EXPECTED_H = 1024;

function fail(msg) {
  console.error(`entry invalid: ${msg}`);
  process.exit(1);
}

// --- PNG structural gate: signature, chunk walk, CRC32, IEND, IHDR geometry ---
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function validatePng(bytes) {
  if (bytes.length > MAX_BYTES) fail(`${bytes.length} bytes exceeds the ${MAX_BYTES} cap`);
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!bytes.subarray(0, 8).equals(sig)) fail('not a whole PNG (bad signature)');

  let off = 8;
  let sawIHDR = false;
  let sawIEND = false;
  let width = 0;
  let height = 0;
  while (off + 8 <= bytes.length) {
    const len = bytes.readUInt32BE(off);
    const type = bytes.toString('ascii', off + 4, off + 8);
    const dataStart = off + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > bytes.length) fail(`chunk ${type} runs past end of file`);
    const crcStored = bytes.readUInt32BE(dataEnd);
    if (crc32(bytes.subarray(off + 4, dataEnd)) !== crcStored) fail(`chunk ${type} fails its CRC`);
    if (type === 'IHDR') {
      if (sawIHDR) fail('duplicate IHDR');
      sawIHDR = true;
      width = bytes.readUInt32BE(dataStart);
      height = bytes.readUInt32BE(dataStart + 4);
    }
    if (type === 'IEND') {
      sawIEND = true;
      if (dataEnd + 4 !== bytes.length) fail('IEND is not the last chunk');
      break;
    }
    off = dataEnd + 4;
  }
  if (!sawIHDR) fail('no IHDR');
  if (!sawIEND) fail('no IEND: PNG is truncated');
  if (width !== EXPECTED_W || height !== EXPECTED_H) fail(`${width}x${height}, gate wants ${EXPECTED_W}x${EXPECTED_H}`);
}

// --- copy the artwork to the output dir, then verify what landed ---
let art;
try {
  art = readFileSync(ART_PATH);
} catch {
  fail(`cannot read the artwork at ${ART_PATH}: ship art/entry.png beside main.ts`);
}
validatePng(art);

const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
mkdirSync(outDir, { recursive: true });
const outPath = join(outDir, OUT_NAME);
writeFileSync(outPath, art);

const written = readFileSync(outPath);
if (!Buffer.from(art).equals(written)) fail('bytes on disk differ from what was written');
if (statSync(outPath).size !== art.length) fail('written size differs');

console.log(`entry.png: ${art.length} bytes, ${EXPECTED_W}x${EXPECTED_H}, PNG chunks verified -> ${outPath}`);
