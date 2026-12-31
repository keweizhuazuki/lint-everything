import { limits } from './catalog.mjs';

const decoder = new TextDecoder('utf-8', { fatal: true });
const crcs = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i;
});

export function crc32(bytes) {
  let value = 0xffffffff;
  for (const byte of bytes) value = crcs[(value ^ byte) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

function check(ok) { if (!ok) throw new Error('Unsupported or damaged Office package.'); }

// Read only the requested parts into memory. No paths are written or resolved on disk.
export function archive(bytes, inflate) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = at => view.getUint16(at, true);
  const u32 = at => view.getUint32(at, true);
  let end = bytes.length - 22;
  const min = Math.max(0, end - 65535);
  while (end >= min && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--;
  check(end >= min && !u32(end + 4));
  const count = u16(end + 10);
  let cursor = u32(end + 16);
  check(count <= limits.archiveEntries && count === u16(end + 8) && cursor + u32(end + 12) === end);
  const directory = cursor;
  const files = new Map();
  for (let i = 0; i < count; i++) {
    check(u32(cursor) === 0x02014b50);
    const flags = u16(cursor + 8), method = u16(cursor + 10), crc = u32(cursor + 16);
    const packed = u32(cursor + 20), length = u32(cursor + 24), nameSize = u16(cursor + 28);
    const local = u32(cursor + 42);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameSize));
    check(!(flags & 1) && !files.has(name) && name.length <= 1024 && !name.split('/').includes('..'));
    files.set(name, { packed, length, local, method, crc });
    cursor += 46 + nameSize + u16(cursor + 30) + u16(cursor + 32);
  }
  check(cursor === end && files.has('[Content_Types].xml'));
  let total = 0;
  async function read(name) {
    check(files.has(name));
    const { packed, length, local, method, crc } = files.get(name);
    total += length;
    check(length <= limits.xmlBytes && total <= limits.archiveBytes);
    check(u32(local) === 0x04034b50 && u16(local + 8) === method && !(u16(local + 6) & 1));
    const start = local + 30 + u16(local + 26) + u16(local + 28);
    check(start + packed <= directory && (method === 0 || method === 8));
    check(decoder.decode(bytes.subarray(local + 30, local + 30 + u16(local + 26))) === name);
    const data = bytes.subarray(start, start + packed);
    const raw = method === 0 ? data : await inflate(data, length);
    check(raw.length === length && crc32(raw) === crc);
    return decoder.decode(raw);
  }
  return { names: [...files.keys()], has: name => files.has(name), read };
}

// Browser fallback. Read incrementally so inaccurate ZIP sizes cannot bypass the cap.
export async function browserInflate(bytes, expected) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const out = new Uint8Array(expected);
  let at = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      check(at + value.length <= expected);
      out.set(value, at);
      at += value.length;
    }
    check(at === expected);
    return out;
  } finally {
    await reader.cancel().catch(() => {});
  }
}
