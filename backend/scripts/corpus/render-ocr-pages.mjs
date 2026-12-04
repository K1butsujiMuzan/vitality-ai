import fs from 'node:fs';
import { getDocument } from '../../node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import { createCanvas } from '../../node_modules/@napi-rs/canvas/index.js';
import { createHash } from 'node:crypto';
const [archive, raw, screen, sample, dir] = process.argv.slice(2);
const read = (n) =>
  fs
    .readFileSync(n, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));
const es = read(raw),
  evidence = read(sample),
  status = new Map(read(screen).map((x) => [x.id, x]));
const selected = new Set(evidence.map((x) => x.id));
const held = new Set(
  [...status.values(), ...evidence]
    .filter((e) => e.status === 'restricted')
    .map((e) => e.sha256),
);
const fd = fs.openSync(archive, 'r');
fs.mkdirSync(dir, { recursive: true });
const limit = Number(process.env.CORPUS_OCR_BATCH ?? '100');
if (!Number.isInteger(limit) || limit < 1 || limit > 1000)
  throw Error('Invalid OCR batch size');
let count = 0;
for (const e of es) {
  if (count >= limit) break;
  if (
    !selected.has(e.id) ||
    held.has(e.sha256) ||
    status.get(e.id)?.status !== 'ocr-candidate' ||
    fs.existsSync(dir + '/' + e.id + '-1.png')
  )
    continue;
  let loading;
  try {
    const data = new Uint8Array(e.bytes);
    let done = 0;
    while (done < data.length) {
      const got = fs.readSync(
        fd,
        data,
        done,
        data.length - done,
        e.offset + done,
      );
      if (!got) throw Error('short');
      done += got;
    }
    if (createHash('sha256').update(data).digest('hex') !== e.sha256)
      throw Error('Archive member mismatch');
    loading = getDocument({
      data,
      verbosity: 0,
      stopAtErrors: true,
      disableFontFace: true,
      wasmUrl: new URL('../../node_modules/pdfjs-dist/wasm/', import.meta.url)
        .href,
      useWorkerFetch: false,
    });
    const pdf = await loading.promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 1.55 });
    const canvas = createCanvas(
      Math.ceil(viewport.width),
      Math.ceil(viewport.height),
    );
    await page.render({
      canvasContext: canvas.getContext('2d'),
      canvas,
      viewport,
    }).promise;
    fs.writeFileSync(dir + '/' + e.id + '-1.sha256', e.sha256);
    fs.writeFileSync(dir + '/' + e.id + '-1.png', canvas.toBuffer('image/png'));
    count++;
  } catch (error) {
    console.log(e.id, error.name);
  } finally {
    if (loading) await loading.destroy().catch(() => {});
  }
}
console.log('Rendered ' + count + ' first pages');
