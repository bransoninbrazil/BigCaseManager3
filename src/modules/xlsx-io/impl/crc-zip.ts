/** 自写 zip（无第三方库），移植自旧插件 xlsx-329.ts。 */
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = (CRC_TABLE[(c ^ (data[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

const encoder = new TextEncoder();

export function utf8(s: string): Uint8Array {
  return encoder.encode(s);
}

// 审合时改（A）：去掉 XML 1.0 不允许的控制字符（否则 Excel 打不开），保留 \t \n \r。
export interface CentralEntry {
  name: string;
  method: number;
  compressedSize: number;
  localOffset: number;
}

function readU16(b: Uint8Array, o: number): number {
  return (b[o] ?? 0) | ((b[o + 1] ?? 0) << 8);
}

function readU32(b: Uint8Array, o: number): number {
  return ((b[o] ?? 0) | ((b[o + 1] ?? 0) << 8) | ((b[o + 2] ?? 0) << 16) | ((b[o + 3] ?? 0) << 24)) >>> 0;
}

export function decodeUtf8(b: Uint8Array): string {
  return new TextDecoder("utf-8").decode(b);
}

export function parseCentralDirectory(bytes: Uint8Array): CentralEntry[] {
  let eocd = -1;
  const minPos = Math.max(0, bytes.length - 22 - 65535);
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (readU32(bytes, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("不是有效的 .xlsx 文件");
  const count = readU16(bytes, eocd + 10);
  const cdOffset = readU32(bytes, eocd + 16);
  const entries: CentralEntry[] = [];
  let p = cdOffset;
  for (let i = 0; i < count; i++) {
    if (p + 46 > bytes.length || readU32(bytes, p) !== 0x02014b50) {
      throw new Error("不是有效的 .xlsx 文件");
    }
    const method = readU16(bytes, p + 10);
    const compressedSize = readU32(bytes, p + 20);
    const nameLen = readU16(bytes, p + 28);
    const extraLen = readU16(bytes, p + 30);
    const commentLen = readU16(bytes, p + 32);
    const localOffset = readU32(bytes, p + 42);
    const nameStart = p + 46;
    const name = decodeUtf8(bytes.subarray(nameStart, nameStart + nameLen));
    entries.push({ name, method, compressedSize, localOffset });
    p = nameStart + nameLen + extraLen + commentLen;
  }
  return entries;
}

function extractRaw(bytes: Uint8Array, entry: CentralEntry): Uint8Array {
  const lo = entry.localOffset;
  if (lo + 30 > bytes.length || readU32(bytes, lo) !== 0x04034b50) {
    throw new Error("不是有效的 .xlsx 文件");
  }
  const nameLen = readU16(bytes, lo + 26);
  const extraLen = readU16(bytes, lo + 28);
  const dataStart = lo + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > bytes.length) throw new Error("不是有效的 .xlsx 文件");
  return bytes.subarray(dataStart, dataEnd);
}

// 审合时改（A）：环境不支持解压时给明确报错（readXlsx329 不再吞成「不是有效的 .xlsx 文件」）。
export const NO_INFLATE_MSG = "当前环境不支持解压 .xlsx（缺少 DecompressionStream deflate-raw），请升级 Obsidian 后重试";
export class XlsxEnvError extends Error {}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const DS = (globalThis as unknown as { DecompressionStream?: new (format: string) => unknown }).DecompressionStream;
  if (!DS) throw new XlsxEnvError(NO_INFLATE_MSG);
  let stream: { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> };
  try {
    stream = new DS("deflate-raw") as typeof stream;
  } catch {
    throw new XlsxEnvError(NO_INFLATE_MSG);
  }
  const writer = stream.writable.getWriter();
  const copy = new Uint8Array(data.length);
  copy.set(data);
  const writePromise = writer.write(copy).then(() => writer.close());
  writePromise.catch(() => undefined); // 坏数据时读端会抛，避免写端未处理的 rejection
  const reader = stream.readable.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      parts.push(value);
      total += value.length;
    }
  }
  await writePromise;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

export async function readEntry(bytes: Uint8Array, entry: CentralEntry): Promise<Uint8Array> {
  const raw = extractRaw(bytes, entry);
  if (entry.method === 0) return raw;
  if (entry.method === 8) return inflateRaw(raw);
  throw new Error("不是有效的 .xlsx 文件");
}


interface ZipEntry {
  name: string;
  data: Uint8Array;
  crc: number;
  offset: number;
}

export function buildZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const entries: ZipEntry[] = [];
  const chunks: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = utf8(f.name);
    const crc = crc32(f.data);
    const local = new Uint8Array(30 + nameBytes.length);
    const dv = new DataView(local.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true);
    dv.setUint16(8, 0, true);
    dv.setUint16(10, 0, true);
    dv.setUint16(12, 0, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, f.data.length, true);
    dv.setUint32(22, f.data.length, true);
    dv.setUint16(26, nameBytes.length, true);
    dv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    entries.push({ name: f.name, data: f.data, crc, offset });
    chunks.push(local, f.data);
    offset += local.length + f.data.length;
  }

  const cdStart = offset;
  for (const e of entries) {
    const nameBytes = utf8(e.name);
    const cd = new Uint8Array(46 + nameBytes.length);
    const dv = new DataView(cd.buffer);
    dv.setUint32(0, 0x02014b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 20, true);
    dv.setUint16(8, 0x0800, true);
    dv.setUint16(10, 0, true);
    dv.setUint16(12, 0, true);
    dv.setUint16(14, 0, true);
    dv.setUint32(16, e.crc, true);
    dv.setUint32(20, e.data.length, true);
    dv.setUint32(24, e.data.length, true);
    dv.setUint16(28, nameBytes.length, true);
    dv.setUint16(30, 0, true);
    dv.setUint16(32, 0, true);
    dv.setUint16(34, 0, true);
    dv.setUint16(36, 0, true);
    dv.setUint32(38, 0, true);
    dv.setUint32(42, e.offset, true);
    cd.set(nameBytes, 46);
    chunks.push(cd);
    offset += cd.length;
  }

  const cdSize = offset - cdStart;
  const end = new Uint8Array(22);
  const edv = new DataView(end.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(4, 0, true);
  edv.setUint16(6, 0, true);
  edv.setUint16(8, entries.length, true);
  edv.setUint16(10, entries.length, true);
  edv.setUint32(12, cdSize, true);
  edv.setUint32(16, cdStart, true);
  edv.setUint16(20, 0, true);
  chunks.push(end);

  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

