// Purpose: Draws abstract posters for the screenshots' sample media: a gradient, a soft circle and a band, in
//          colours picked from a seed. The same seed always gives the same PNG, so screenshots don't change between
//          runs, and nothing is anyone else's artwork (the previews stay CC BY with the themes).
// Public APIs: posterPng(seed, width?, height?) → Buffer (PNG)
// Notes: Plain Node (zlib for PNG's deflate); no image library.
import { deflateSync } from "node:zlib";

/** A small seeded random number generator (mulberry32) from a string. */
function random(seed) {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** HSL (0–360, 0–1, 0–1) to RGB bytes. */
function hsl(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return [f(0), f(8), f(4)];
}

const mix = (a, b, t) => a.map((value, index) => value + (b[index] - value) * t);

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

export function posterPng(seed, width = 240, height = 360) {
  const next = random(seed);
  const hue = next() * 360;
  const top = hsl(hue, 0.55 + next() * 0.3, 0.42 + next() * 0.15);
  const bottom = hsl((hue + 40 + next() * 80) % 360, 0.5 + next() * 0.3, 0.12 + next() * 0.1);
  const glow = hsl((hue + 180 + next() * 60) % 360, 0.7, 0.62);
  const band = hsl((hue + 300) % 360, 0.45, 0.85);
  const cx = width * (0.25 + next() * 0.5);
  const cy = height * (0.25 + next() * 0.35);
  const radius = width * (0.22 + next() * 0.2);
  const slope = 0.4 + next() * 0.8;
  const offset = height * (0.55 + next() * 0.25);
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1);
    rows[row] = 0; // no filter
    for (let x = 0; x < width; x += 1) {
      let colour = mix(top, bottom, y / height);
      const distance = Math.hypot(x - cx, y - cy);
      const inCircle = Math.max(0, Math.min(1, (radius - distance) / 6));
      colour = mix(colour, glow, inCircle * 0.85);
      const fromBand = Math.abs(y - (offset - slope * x));
      if (fromBand < 9) colour = mix(colour, band, (1 - fromBand / 9) * 0.35);
      const at = row + 1 + x * 3;
      rows[at] = colour[0];
      rows[at + 1] = colour[1];
      rows[at + 2] = colour[2];
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
