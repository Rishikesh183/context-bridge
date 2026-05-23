// Generates minimal valid 1x1 purple PNG files for 16, 48, 128
// Real icons: open generate-icons.html in browser and save canvases
const fs = require("fs");
const path = require("path");

// Minimal PNG: solid purple (#5b4cdb) at given size
// We encode a real small PNG with the actual size in IHDR but only 1 row of pixels
// For simplicity: generate a proper NxN PNG using raw bytes

function crc32(buf) {
  let crc = 0xffffffff;
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function uint32BE(n) {
  return Buffer.from([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);
}

function chunk(type, data) {
  const t = Buffer.from(type, "ascii");
  const len = uint32BE(data.length);
  const crcBuf = Buffer.concat([t, data]);
  return Buffer.concat([len, t, data, uint32BE(crc32(crcBuf))]);
}

// zlib deflate (uncompressed blocks) — no dependency needed
function deflateStore(data) {
  // zlib header: CMF=0x78, FLG that makes CMF*256+FLG divisible by 31
  // 0x78 * 256 = 30720, need 31-mod = 30720 % 31 = 15, so FLG = 31-15=16 → 0x01
  const BFINAL = 1, BTYPE = 0; // stored
  const len = data.length;
  const nlen = (~len) & 0xffff;
  const block = Buffer.alloc(5 + len);
  block[0] = (BFINAL | (BTYPE << 1));
  block[1] = len & 0xff;
  block[2] = (len >>> 8) & 0xff;
  block[3] = nlen & 0xff;
  block[4] = (nlen >>> 8) & 0xff;
  data.copy(block, 5);

  // Adler-32
  let s1 = 1, s2 = 0;
  for (let i = 0; i < data.length; i++) {
    s1 = (s1 + data[i]) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  const adler = (s2 << 16) | s1;

  return Buffer.concat([
    Buffer.from([0x78, 0x01]),
    block,
    uint32BE(adler),
  ]);
}

function makePNG(size, r, g, b) {
  // IHDR
  const ihdrData = Buffer.concat([
    uint32BE(size), uint32BE(size),
    Buffer.from([8, 2, 0, 0, 0]), // 8-bit RGB
  ]);

  // Image data: each row = filter byte (0) + RGB * size
  const rowSize = 1 + size * 3;
  const rawData = Buffer.alloc(rowSize * size);
  for (let y = 0; y < size; y++) {
    const base = y * rowSize;
    rawData[base] = 0; // filter type None
    for (let x = 0; x < size; x++) {
      rawData[base + 1 + x * 3] = r;
      rawData[base + 1 + x * 3 + 1] = g;
      rawData[base + 1 + x * 3 + 2] = b;
    }
  }

  const idat = deflateStore(rawData);
  const iend = Buffer.alloc(0);

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdrData),
    chunk("IDAT", idat),
    chunk("IEND", iend),
  ]);
}

for (const size of [16, 48, 128]) {
  const png = makePNG(size, 0x5b, 0x4c, 0xdb); // #5b4cdb
  const out = path.join(__dirname, `icon${size}.png`);
  fs.writeFileSync(out, png);
  console.log(`Written ${out} (${png.length} bytes)`);
}
