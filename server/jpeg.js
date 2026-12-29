// JPEG helpers: magic-byte check and removal of EXIF/XMP/comment segments (GPS location lives in APP1).
export const isJpeg = (b) => b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

export function stripMetadata(buf) {
  if (!isJpeg(buf)) throw new Error('not a jpeg');
  const out = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) throw new Error('bad jpeg');
    const marker = buf[i + 1];
    if (marker === 0xd9) break;
    if (marker === 0xda) { out.push(buf.subarray(i)); i = buf.length; break; } // scan data to the end
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) throw new Error('bad jpeg');
    const drop = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe; // APP1..APP15, COM
    if (!drop) out.push(buf.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return Buffer.concat(out);
}
