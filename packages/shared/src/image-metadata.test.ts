import { describe, expect, it } from 'vitest';
import { ImageFormatError, sniffImageType, stripImageMetadata } from './image-metadata.ts';

const bytes = (...parts: (number[] | string)[]) =>
  Uint8Array.from(
    parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)),
  );
const has = (haystack: Uint8Array, needle: string) =>
  String.fromCharCode(...haystack).includes(needle);
const be16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const be32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const le32 = (n: number) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];

// SOI, APP0 JFIF, APP1 EXIF with a fake GPS string, COM, DQT, SOS + data, EOI.
const exif = 'Exif\0\0GPS-17.385N';
const jpeg = bytes(
  [0xff, 0xd8],
  [0xff, 0xe0],
  be16(2 + 5),
  'JFIF\0',
  [0xff, 0xe1],
  be16(2 + exif.length),
  exif,
  [0xff, 0xfe],
  be16(2 + 6),
  'secret',
  [0xff, 0xdb],
  be16(2 + 3),
  [1, 2, 3],
  [0xff, 0xda],
  be16(2 + 2),
  [0, 0],
  [0x12, 0x34, 0xff, 0x00, 0x56],
  [0xff, 0xd9],
);

const pngChunk = (type: string, data: string) => [
  ...be32(data.length),
  ...bytes(type, data),
  0,
  0,
  0,
  0,
];
const png = bytes(
  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  pngChunk('IHDR', 'abcdefghijklm'),
  pngChunk('tEXt', 'Author\0Priya'),
  pngChunk('IDAT', 'pixels'),
  pngChunk('IEND', ''),
);

const webpChunk = (fourcc: string, data: string) => {
  const pad = data.length % 2 ? [0] : [];
  return [...bytes(fourcc), ...le32(data.length), ...bytes(data), ...pad];
};
const webpBody = [
  ...webpChunk('VP8X', '\x0c\0\0\0\0\0\0\0\0\0'),
  ...webpChunk('VP8 ', 'image'),
  ...webpChunk('EXIF', 'GPS-17.385N'),
  ...webpChunk('XMP ', '<x:xmp/>'),
];
const webp = bytes('RIFF', le32(webpBody.length + 4), 'WEBP', webpBody);

describe('sniffImageType', () => {
  it('recognises the three allowed formats by their bytes', () => {
    expect(sniffImageType(jpeg)).toBe('image/jpeg');
    expect(sniffImageType(png)).toBe('image/png');
    expect(sniffImageType(webp)).toBe('image/webp');
    expect(sniffImageType(bytes('%PDF-1.7'))).toBeNull();
    expect(sniffImageType(bytes('GIF89a'))).toBeNull();
  });
});

describe('stripImageMetadata', () => {
  it('removes EXIF and comments from JPEG and keeps the image data', () => {
    const out = stripImageMetadata(jpeg, 'image/jpeg');
    expect(has(out, 'GPS')).toBe(false);
    expect(has(out, 'secret')).toBe(false);
    expect(has(out, 'JFIF')).toBe(true);
    expect([...out.slice(-7)]).toEqual([0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd9]);
    expect(sniffImageType(out)).toBe('image/jpeg');
  });

  it('removes text chunks from PNG', () => {
    const out = stripImageMetadata(png, 'image/png');
    expect(has(out, 'Priya')).toBe(false);
    expect(has(out, 'IDAT')).toBe(true);
    expect(has(out, 'IEND')).toBe(true);
  });

  it('removes EXIF/XMP from WebP and fixes the header', () => {
    const out = stripImageMetadata(webp, 'image/webp');
    expect(has(out, 'GPS')).toBe(false);
    expect(has(out, 'xmp')).toBe(false);
    expect(has(out, 'VP8 ')).toBe(true);
    const size =
      (out[4] ?? 0) | ((out[5] ?? 0) << 8) | ((out[6] ?? 0) << 16) | ((out[7] ?? 0) << 24);
    expect(size).toBe(out.length - 8);
    expect((out[20] ?? 0) & 0x0c).toBe(0);
  });

  it('rejects malformed files', () => {
    expect(() => stripImageMetadata(bytes([0xff, 0xd8, 0x00, 0x01]), 'image/jpeg')).toThrow(
      ImageFormatError,
    );
    expect(() => stripImageMetadata(png.slice(0, 30), 'image/png')).toThrow(ImageFormatError);
    expect(() => stripImageMetadata(bytes('RIFF', le32(999), 'WEBP'), 'image/webp')).toThrow(
      ImageFormatError,
    );
  });
});
