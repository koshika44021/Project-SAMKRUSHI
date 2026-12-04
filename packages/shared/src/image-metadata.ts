/**
 * Server-side image checks for customer uploads (ADR-0016, decision 44).
 * Identifies JPEG / PNG / WebP by magic bytes and removes metadata segments
 * (EXIF, XMP, comments, text chunks) without decoding pixels, so it runs
 * cheaply in the Edge runtime. Anything that does not parse is rejected.
 */
export type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';

export class ImageFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageFormatError';
  }
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function sniffImageType(bytes: Uint8Array): ImageType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes.length >= 8 && PNG_SIGNATURE.every((b, i) => bytes[i] === b)) return 'image/png';
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

/** Returns a copy without metadata. Throws ImageFormatError on malformed input. */
export function stripImageMetadata(bytes: Uint8Array, type: ImageType): Uint8Array {
  switch (type) {
    case 'image/jpeg':
      return stripJpeg(bytes);
    case 'image/png':
      return stripPng(bytes);
    case 'image/webp':
      return stripWebp(bytes);
  }
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

// JPEG: keep APP0 (JFIF), APP2 (ICC colour profile), APP14 (Adobe colour
// transform); drop every other APPn and COM. Scan data is copied verbatim.
const JPEG_KEEP_APP = new Set([0xe0, 0xe2, 0xee]);

function stripJpeg(bytes: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  let at = 2;
  while (at < bytes.length) {
    if (bytes[at] !== 0xff) throw new ImageFormatError('JPEG segment marker expected');
    const marker = bytes[at + 1];
    if (marker === undefined) throw new ImageFormatError('JPEG truncated');
    if (marker === 0xff) {
      at += 1; // fill byte
      continue;
    }
    if (marker === 0xd9) {
      parts.push(bytes.subarray(at, at + 2));
      return concat(parts);
    }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(bytes.subarray(at, at + 2));
      at += 2;
      continue;
    }
    if (at + 4 > bytes.length) throw new ImageFormatError('JPEG truncated');
    const length = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    if (length < 2 || at + 2 + length > bytes.length)
      throw new ImageFormatError('JPEG segment length');
    const segment = bytes.subarray(at, at + 2 + length);
    if (marker === 0xda) {
      // Start of scan: the rest (entropy-coded data, later markers) is image data.
      parts.push(bytes.subarray(at));
      return concat(parts);
    }
    const isApp = marker >= 0xe0 && marker <= 0xef;
    if (!(isApp && !JPEG_KEEP_APP.has(marker)) && marker !== 0xfe) parts.push(segment);
    at += 2 + length;
  }
  throw new ImageFormatError('JPEG has no image data');
}

// PNG: drop text, EXIF and time chunks. CRCs of kept chunks are unchanged.
const PNG_DROP = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);

function stripPng(bytes: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  let at = 8;
  let sawEnd = false;
  while (at < bytes.length) {
    if (at + 12 > bytes.length) throw new ImageFormatError('PNG truncated');
    const length =
      (((bytes[at] ?? 0) << 24) >>> 0) +
      ((bytes[at + 1] ?? 0) << 16) +
      ((bytes[at + 2] ?? 0) << 8) +
      (bytes[at + 3] ?? 0);
    const end = at + 12 + length;
    if (end > bytes.length) throw new ImageFormatError('PNG chunk length');
    const type = ascii(bytes, at + 4, 4);
    if (!PNG_DROP.has(type)) parts.push(bytes.subarray(at, end));
    at = end;
    if (type === 'IEND') {
      sawEnd = true;
      break;
    }
  }
  if (!sawEnd) throw new ImageFormatError('PNG has no end chunk');
  return concat(parts);
}

// WebP (RIFF): drop EXIF and XMP chunks, clear their VP8X flags, fix the size.
function stripWebp(bytes: Uint8Array): Uint8Array {
  const riffSize = readLe32(bytes, 4);
  if (riffSize + 8 > bytes.length || riffSize < 4) throw new ImageFormatError('WebP size');
  const chunks: Uint8Array[] = [];
  let at = 12;
  const end = 8 + riffSize;
  while (at < end) {
    if (at + 8 > end) throw new ImageFormatError('WebP truncated');
    const fourcc = ascii(bytes, at, 4);
    const size = readLe32(bytes, at + 4);
    const padded = size + (size % 2);
    if (at + 8 + padded > end + 1) throw new ImageFormatError('WebP chunk size');
    const chunk = bytes.slice(at, Math.min(at + 8 + padded, end));
    if (fourcc === 'VP8X' && chunk.length > 8) {
      chunk[8] = (chunk[8] ?? 0) & ~0x0c; // EXIF (0x08) and XMP (0x04) flags
    }
    if (fourcc !== 'EXIF' && fourcc !== 'XMP ') chunks.push(chunk);
    at += 8 + padded;
  }
  const body = concat(chunks);
  const header = new Uint8Array(12);
  header.set(bytes.subarray(0, 4), 0);
  writeLe32(header, 4, body.length + 4);
  header.set(bytes.subarray(8, 12), 8);
  return concat([header, body]);
}

function readLe32(bytes: Uint8Array, at: number): number {
  return (
    ((bytes[at] ?? 0) |
      ((bytes[at + 1] ?? 0) << 8) |
      ((bytes[at + 2] ?? 0) << 16) |
      ((bytes[at + 3] ?? 0) << 24)) >>>
    0
  );
}

function writeLe32(bytes: Uint8Array, at: number, value: number): void {
  bytes[at] = value & 0xff;
  bytes[at + 1] = (value >>> 8) & 0xff;
  bytes[at + 2] = (value >>> 16) & 0xff;
  bytes[at + 3] = (value >>> 24) & 0xff;
}
