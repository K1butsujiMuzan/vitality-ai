import fs from 'node:fs';
import { getDocument } from '../../node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import { createHash } from 'node:crypto';
const [archive, raw, target, mode] = process.argv.slice(2);
const entries = fs
  .readFileSync(raw, 'utf8')
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l));
const restricted =
  /(?:для\s+служебного\s+пользования|\bДСП\b|совершенно\s+секретно|особой\s+важности|гриф\s+секретности|конфиденциально|ограниченного\s+доступа)/iu;
const personal =
  /(?:паспорт\s+(?:серия|гражданина)|снилс|адрес\s+(?:регистрации|места\s+жительства)|дата\s+рождения|персональные\s+данные|учетн(?:ая|ой)\s+запись|банковск(?:ие|их)\s+реквизит)/iu;
const filenameHold =
  /(?:^|[/_. -])(?:dsp|дсп|secret|секретно|confidential|конфиденциально)(?=$|[/_. -])/iu;
const items = (e) =>
  e.path
    .split('/')
    .at(-1)
    .match(/^[a-z_]+/i)?.[0] ?? 'other';
const groups = Object.groupBy(
  entries.filter((x) => x.format === 'pdf'),
  (x) => items(x) + '_' + (x.path.match(/(?:19|20)\d{2}/)?.[0] ?? '?'),
);
const picks = new Set(
  Object.values(groups).flatMap((g) =>
    [g[0], g[Math.floor(g.length / 2)], g.at(-1)].map((x) => x.id),
  ),
);
for (const e of entries)
  if (/(?:^|_)p264(?:[_\.]|$)/i.test(e.path)) picks.add(e.id);
const existing = fs.existsSync(target)
  ? fs
      .readFileSync(target, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l))
  : [];
const completed = new Map(existing.map((x) => [x.id, x]));
const hashes = new Map(
  existing.filter((x) => x.sha256).map((x) => [x.sha256, x]),
);
const fd = fs.openSync(archive, 'r'),
  out = fs.openSync(target, 'a');
let total = 0;
function classify(name, text) {
  const top = text.slice(0, 2000);
  if (
    /(?:ПРАВИТЕЛЬСТВО|Правительство)\s+КАЛИНИНГРАДСКОЙ\s+ОБЛАСТИ[\s\S]{0,160}?ПОСТАНОВЛЕНИЕ/iu.test(
      top,
    )
  )
    return 'government-resolution';
  if (
    /(?:ПРАВИТЕЛЬСТВО|Правительство)\s+КАЛИНИНГРАДСКОЙ\s+ОБЛАСТИ[\s\S]{0,160}?РАСПОРЯЖЕНИЕ/iu.test(
      top,
    )
  )
    return 'government-order';
  if (
    /ГУБЕРНАТОР[А]?\s+КАЛИНИНГРАДСКОЙ\s+ОБЛАСТИ[\s\S]{0,160}?УКАЗ|УКАЗ\s+ГУБЕРНАТОР[А]?\s+КАЛИНИНГРАДСКОЙ\s+ОБЛАСТИ/iu.test(
      top,
    )
  )
    return 'governor-decree';
  if (
    /ГУБЕРНАТОР[А]?\s+КАЛИНИНГРАДСКОЙ\s+ОБЛАСТИ[\s\S]{0,160}?РАСПОРЯЖЕНИЕ/iu.test(
      top,
    )
  )
    return 'governor-order';
  if (
    /КАЛИНИНГРАДСКОЙ\s+ОБЛАСТИ[\s\S]{0,85}?ЗАКОН|ЗАКОН\s+КАЛИНИНГРАДСКОЙ\s+ОБЛАСТИ/iu.test(
      top,
    )
  )
    return 'regional-law';
  if (/ПРИКАЗ/iu.test(top.slice(0, 450))) return 'department-order-candidate';
  return 'unknown';
}
async function inspect(e) {
  const base = { id: e.id, sha256: e.sha256 };
  if (filenameHold.test(e.path))
    return { ...base, status: 'restricted', flags: ['name-marker'] };
  if (e.format === 'empty') return { ...base, status: 'empty' };
  if (e.format !== 'pdf') return { ...base, status: 'not-parsed' };
  if (e.ext !== 'pdf' || e.bytes > 64 * 1024 * 1024)
    return { ...base, status: 'manual' };
  if (hashes.has(e.sha256))
    return {
      ...hashes.get(e.sha256),
      id: e.id,
      sameContentAs: hashes.get(e.sha256).id,
    };
  let loading;
  const result = { ...base, status: 'parse-error', pagesChecked: 0, flags: [] };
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
    result.eof = Buffer.from(data.subarray(-65536)).includes(
      Buffer.from('%%EOF'),
    );
    loading = getDocument({
      data,
      verbosity: 0,
      stopAtErrors: true,
      disableFontFace: true,
      useSystemFonts: false,
    });
    const pdf = await loading.promise;
    result.pages = pdf.numPages;
    const pages = [];
    let found = 0;
    let unreadable = 0;
    const targetPages =
      mode === 'sample'
        ? [1, 2, 3, 4, 5].filter((n) => n <= pdf.numPages)
        : [1, 2].filter((n) => n <= pdf.numPages);
    for (const n of targetPages) {
      const page = await pdf.getPage(n);
      const c = await page.getTextContent();
      const t = c.items
        .map((x) => ('str' in x ? x.str + (x.hasEOL ? '\n' : ' ') : ''))
        .join('')
        .normalize('NFC');
      result.pagesChecked++;
      if (restricted.test(t) || /(?:^|\n)\s*Д\s*С\s*П\s*(?:\n|$)/u.test(t))
        return {
          ...result,
          status: 'restricted',
          flags: ['text-marker'],
          flagPage: n,
        };
      if (personal.test(t)) {
        result.flags.push('personal-data-indicator');
        result.flagPage ??= n;
      }
      const letters = (t.match(/\p{L}/gu) || []).length;
      if (letters >= 35 && letters > t.length * 0.18) found++;
      else if (t.trim().length > 20) unreadable++;
      pages.push(t);
      page.cleanup();
    }
    result.status = found
      ? found < targetPages.length
        ? 'mixed-sample'
        : 'text-sample'
      : unreadable
        ? 'weak-text-sample'
        : 'ocr-candidate';
    result.type = classify(e.path, pages[0] ?? '');
    if (mode === 'sample' && found && !result.flags.length) {
      // Evidence stays in ignored scratch. No full pages, and no contact or identity fields.
      result.head = (pages[0] ?? '').replace(/\s+/gu, ' ').slice(0, 390);
      result.refs = pages
        .flatMap((p, i) =>
          [
            ...p
              .replace(/\s+/gu, ' ')
              .matchAll(
                /(?:от\s+\d{1,2}\.\d{2}\.\d{4}\s*(?:№|N)\s*[\d\-а-яА-Я]+|Федеральн[а-яА-Я]+ закон[а-яА-Я]*\s+от\s+\d{1,2}\s+[а-я]+\s+\d{4}\s+года\s+№\s+[\dА-Я-]+|(?:внести изменения|признать утратившим силу|согласно приложению|со дня его официального опубликования))/giu,
              ),
          ].map((m) => ({ page: i + 1, text: m[0] })),
        )
        .slice(0, 24);
    }
    return result;
  } catch (error) {
    return {
      ...result,
      status:
        error?.name === 'PasswordException' ? 'restricted' : 'parse-error',
      flags:
        error?.name === 'PasswordException'
          ? ['password-protected']
          : result.flags,
      error: error?.name ?? 'Error',
    };
  } finally {
    if (loading) await loading.destroy().catch(() => {});
  }
}
for (const e of entries) {
  if (
    completed.get(e.id)?.sha256 === e.sha256 ||
    (mode === 'sample' && !picks.has(e.id))
  )
    continue;
  const r = await inspect(e);
  if (e.sha256 && !hashes.has(e.sha256)) hashes.set(e.sha256, r);
  fs.writeSync(out, JSON.stringify(r) + '\n');
  if (++total % 100 === 0) console.log(JSON.stringify({ total, mode }));
}
console.log(
  JSON.stringify({
    done: total,
    picks: picks.size,
    entries: entries.length,
    mode,
  }),
);
fs.closeSync(out);
fs.closeSync(fd);
