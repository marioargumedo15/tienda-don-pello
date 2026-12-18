// scripts/make-icons.mjs
// Genera icon-192.png e icon-512.png para la PWA (manifest.json).
// Dibuja una tiendita simple (toldo + puerta + ventanas) sobre azul oscuro.
// No usa dependencias: codifica el PNG a mano con zlib (incluido en Node).
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

// Tabla CRC32 para el formato PNG.
const crcTable = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgb) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // profundidad de bits
  ihdr[9] = 2; // color RGB
  ihdr[10] = 0; // compresión
  ihdr[11] = 0; // filtro
  ihdr[12] = 0; // entrelazado

  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 3)] = 0; // filtro: ninguno
    rgb.copy(raw, y * (1 + width * 3) + 1, y * width * 3, (y + 1) * width * 3);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Dibuja la tiendita en un búfer RGB.
function drawShop(size) {
  const px = Buffer.alloc(size * size * 3);
  const navy = [11, 42, 74];
  const white = [255, 255, 255];
  const light = [207, 224, 238];

  const set = (x, y, color) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 3;
    px[i] = color[0]; px[i + 1] = color[1]; px[i + 2] = color[2];
  };
  const rect = (x0, y0, x1, y1, color) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) set(x, y, color);
  };

  rect(0, 0, size, size, navy); // fondo azul oscuro

  const m = Math.round(size * 0.14); // margen
  const awningTop = Math.round(size * 0.18);
  const awningBottom = Math.round(size * 0.38);
  const bodyBottom = Math.round(size * 0.84);

  // Toldo: franjas blancas y azules claras.
  const stripes = 7;
  const stripeW = (size - 2 * m) / stripes;
  for (let s = 0; s < stripes; s++) {
    rect(
      Math.round(m + s * stripeW),
      awningTop,
      Math.round(m + (s + 1) * stripeW),
      awningBottom,
      s % 2 === 0 ? white : light,
    );
  }
  // Cuerpo de la tienda (blanco).
  rect(m, awningBottom, size - m, bodyBottom, white);
  // Ventanas y puerta (azul).
  const winW = Math.round(size * 0.14);
  const winH = Math.round(size * 0.2);
  const winY = Math.round(size * 0.48);
  rect(Math.round(size * 0.22), winY, Math.round(size * 0.22) + winW, winY + winH, navy);
  rect(Math.round(size * 0.78) - winW, winY, Math.round(size * 0.78), winY + winH, navy);
  const doorW = Math.round(size * 0.16);
  rect(
    Math.round(size / 2 - doorW / 2),
    Math.round(size * 0.52),
    Math.round(size / 2 + doorW / 2),
    bodyBottom,
    navy,
  );
  // Suelo / base.
  rect(m, bodyBottom, size - m, Math.round(size * 0.88), light);

  return px;
}

for (const size of [192, 512]) {
  const png = encodePng(size, size, drawShop(size));
  const path = join(outDir, `icon-${size}.png`);
  writeFileSync(path, png);
  console.log(`Generado ${path} (${png.length} bytes)`);
}
