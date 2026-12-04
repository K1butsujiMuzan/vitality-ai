import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
const [archive, out] = process.argv.slice(2);
const fd = fs.openSync(archive, 'r');
const size = fs.fstatSync(fd).size;
const h = Buffer.alloc(512),
  buf = Buffer.alloc(1024 * 1024);
const str = (b, start, end) =>
  b.subarray(start, end).toString('utf8').replace(/\0.*$/s, '');
const num = (b) =>
  b[0] & 128
    ? Number(b.reduce((a, x, i) => (a << 8n) + BigInt(i ? x : x & 127), 0n))
    : parseInt(b.toString('ascii').replace(/[\0 ]/g, ''), 8) || 0;
let p = 0,
  seq = 0,
  pax = {},
  global = {},
  pendingName,
  dirs = 0;
const file = fs.openSync(out, 'w');
function detect(b, n, ext) {
  if (!n) return 'empty';
  if (b.subarray(0, 1024).includes(Buffer.from('%PDF-'))) return 'pdf';
  if (b.subarray(0, 2).equals(Buffer.from('PK')))
    return ['docx', 'xlsx', 'pptx', 'odt'].includes(ext) ? ext : 'zip';
  if (b.subarray(0, 8).toString('hex') === 'd0cf11e0a1b11ae1')
    return ['doc', 'xls', 'ppt', 'msg'].includes(ext) ? ext : 'ole';
  if (b.subarray(0, 5).toString('ascii') === '{\\rtf') return 'rtf';
  if (b.subarray(0, 3).toString('hex') === 'ffd8ff') return 'jpg';
  if (b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png';
  return ext || 'unknown';
}
while (p + 512 <= size) {
  fs.readSync(fd, h, 0, 512, p);
  if (h.every((x) => x === 0)) break;
  const sum = h.reduce((a, x, i) => a + (i >= 148 && i < 156 ? 32 : x), 0);
  if (sum !== num(h.subarray(148, 156)))
    throw Error('TAR header checksum at ' + p);
  const type = str(h, 156, 157) || '0';
  const baseSize = num(h.subarray(124, 136)),
    offset = p + 512;
  const storedName = [str(h, 345, 500), str(h, 0, 100)]
    .filter(Boolean)
    .join('/');
  let n = baseSize;
  if (['x', 'g', 'L', 'K'].includes(type)) {
    if (n > 1024 * 1024) throw Error('Large TAR metadata');
    const data = Buffer.alloc(n);
    fs.readSync(fd, data, 0, n, offset);
    if (type === 'L') pendingName = str(data, 0, n).replace(/\n$/, '');
    if (type === 'x' || type === 'g') {
      const attrs = {};
      for (let i = 0; i < n;) {
        const space = data.indexOf(32, i);
        if (space < 0) break;
        const len = Number(data.subarray(i, space));
        if (!len || i + len > n) throw Error('Invalid PAX record');
        const record = data.subarray(space + 1, i + len - 1).toString('utf8');
        const sep = record.indexOf('=');
        attrs[record.slice(0, sep)] = record.slice(sep + 1);
        i += len;
      }
      if (type === 'g') Object.assign(global, attrs);
      else pax = attrs;
    }
  } else {
    const name = pax.path ?? pendingName ?? global.path ?? storedName;
    n = Number(pax.size ?? global.size ?? baseSize);
    if (!Number.isSafeInteger(n) || n < 0 || offset + n > size)
      throw Error('Truncated TAR payload at ' + p);
    if (type === '5') dirs++;
    else {
      const ext = path.posix.extname(name).slice(1).toLowerCase();
      const entry = {
        id: 'src-' + String(++seq).padStart(6, '0'),
        path: name,
        offset,
        bytes: n,
        ext,
        tarType: type,
      };
      if (type === '0' || type === '7') {
        const hash = createHash('sha256');
        for (let done = 0; done < n;) {
          const got = fs.readSync(
            fd,
            buf,
            0,
            Math.min(n - done, buf.length),
            offset + done,
          );
          if (got === 0) throw Error('Unexpected EOF');
          if (done === 0) entry.format = detect(buf.subarray(0, got), n, ext);
          hash.update(buf.subarray(0, got));
          done += got;
        }
        entry.format ??= 'empty';
        entry.sha256 = hash.digest('hex');
      } else entry.format = 'tar-special';
      fs.writeSync(file, JSON.stringify(entry) + '\n');
      if (seq % 1000 === 0)
        console.log(
          JSON.stringify({ seq, percent: Math.round((p / size) * 100) }),
        );
    }
    pax = {};
    pendingName = undefined;
  }
  p = offset + Math.ceil(n / 512) * 512;
}
console.log(JSON.stringify({ entries: seq, dirs, end: p, bytes: size }));
fs.closeSync(file);
fs.closeSync(fd);
