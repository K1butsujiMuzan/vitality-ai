import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import PizZip from 'pizzip';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { fromBuffer } from 'yauzl';
import { SaxesParser } from 'saxes';

const [archivePath, inventoryPath, scanPath, ocrPath, output] =
  process.argv.slice(2);
if (!output)
  throw Error('Usage: build-library.mjs ARCHIVE INVENTORY SCAN OCR OUTPUT');
const readRows = async (file) =>
  (await fs.readFile(file, 'utf8'))
    .split(/\r?\n/)
    .filter(Boolean)
    .map(JSON.parse);
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const normalize = (text) => text.normalize('NFC').replace(/\s+/gu, ' ').trim();
const [inventory, scanned, ocr] = await Promise.all(
  [inventoryPath, scanPath, ocrPath].map(readRows),
);
const screenById = new Map(scanned.map((item) => [item.id, item]));
const ocrById = new Map(
  ocr
    .filter((item) => item.key.endsWith('-1'))
    .map((item) => [item.key.slice(0, -2), item]),
);
const archive = await fs.open(archivePath, 'r');
const seen = new Set();
const documents = [];
const groups = new Map();
const algorithm = 'structural-consensus-v1';
const purpose = [
  ['amend', /о внесении изменени/iu, 'внесение изменений'],
  ['approve', /об утверждении/iu, 'утверждение'],
  [
    'funding',
    /о выделении|о распределении/iu,
    'распределение или выделение средств',
  ],
  ['repeal', /о признании утративш/iu, 'прекращение действия'],
  [
    'appoint',
    /о назначении|о составе|о создании/iu,
    'назначение или формирование состава',
  ],
];
const headings = [
  [
    'government-resolution',
    /\bПРАВИТЕЛЬСТВО\s+КАЛИНИНГРАДСКОЙ\s+ОБЛАСТИ.{0,60}?ПОСТАНОВЛЕНИЕ/iu,
    'ПОСТАНОВЛЕНИЕ',
  ],
  [
    'government-order',
    /\bПРАВИТЕЛЬСТВО\s+КАЛИНИНГРАДСКОЙ\s+ОБЛАСТИ.{0,60}?РАСПОРЯЖЕНИЕ/iu,
    'РАСПОРЯЖЕНИЕ',
  ],
  [
    'governor-decree',
    /ГУБЕРНАТОР\s+КАЛИНИНГРАДСКОЙ\s+ОБЛАСТИ.{0,60}?УКАЗ/iu,
    'УКАЗ',
  ],
  [
    'governor-order',
    /ГУБЕРНАТОР\s+КАЛИНИНГРАДСКОЙ\s+ОБЛАСТИ.{0,60}?РАСПОРЯЖЕНИЕ/iu,
    'РАСПОРЯЖЕНИЕ',
  ],
];
// Headings are recognized from text, not from filenames. Strip Unicode-incompatible ASCII word boundaries.
for (const item of headings)
  item[1] = new RegExp(item[1].source.replace('\\b', ''), item[1].flags);
const hold =
  /для\s+служебного\s+пользования|совершенно\s+секретно|(?:^|\W)ДСП(?:\W|$)|паспорт\s+(?:серия|гражданина)|снилс|адрес\s+(?:регистрации|места\s+жительства)|дата\s+рождения|персональные\s+данные/iu;
const number = /[№N]\s*[\d]+(?:[-–][\d\p{L}]+)?/iu;
const date = /\b\d{1,2}(?:\.\d{2}\.\d{4}|\s+[а-яё]+\s+\d{4})/iu;
const numbered = /(?:^|[\s;])\d{1,2}\.\s+[А-ЯЁ]/u;

async function verifiedBytes(item) {
  const data = Buffer.alloc(item.bytes);
  const { bytesRead } = await archive.read(data, 0, data.length, item.offset);
  if (bytesRead !== data.length || hash(data) !== item.sha256)
    throw Error('Archive member mismatch');
  return data;
}

async function nativePdf(item) {
  const loading = getDocument({
    data: new Uint8Array(await verifiedBytes(item)),
    verbosity: 0,
    stopAtErrors: true,
  });
  try {
    const pdf = await loading.promise;
    const page = await pdf.getPage(1);
    const text = await page.getTextContent();
    return text.items
      .map((chunk) => ('str' in chunk ? chunk.str : ''))
      .join(' ');
  } finally {
    await loading.destroy();
  }
}

function wordText(data) {
  return new Promise((resolve, reject) => {
    fromBuffer(data, { lazyEntries: true }, (error, zip) => {
      if (error || !zip) return reject(error);
      zip.on('error', reject);
      zip.on('end', () => resolve(null));
      zip.on('entry', (entry) => {
        if (entry.fileName !== 'word/document.xml') return zip.readEntry();
        if (entry.uncompressedSize > 4 * 1024 * 1024) {
          zip.close();
          return reject(Error('DOCX XML limit'));
        }
        zip.openReadStream(entry, (err, stream) => {
          if (err || !stream) {
            zip.close();
            return reject(err);
          }
          const chunks = [];
          stream.on('error', reject);
          stream.on('data', (chunk) => chunks.push(chunk));
          stream.on('end', () => {
            try {
              const parser = new SaxesParser({ xmlns: true });
              let result = '';
              let tables = 0;
              parser.on('doctype', () => {
                throw Error('DOCX DTD');
              });
              parser.on('text', (value) => {
                result += value;
              });
              parser.on('opentag', ({ local }) => {
                if (local === 'tbl') tables++;
              });
              parser.on('closetag', ({ local }) => {
                if (local === 'p') result += ' ';
              });
              parser.write(Buffer.concat(chunks).toString('utf8')).close();
              resolve({ result, tables });
            } catch (failure) {
              reject(failure);
            } finally {
              zip.close();
            }
          });
        });
      });
      zip.readEntry();
    });
  });
}

try {
  for (const item of inventory) {
    const scan = screenById.get(item.id);
    const sample = scan?.sha256 === item.sha256 ? scan : undefined;
    const ocrRecord = ocrById.get(item.id);
    const recognition =
      ocrRecord?.sha256 === item.sha256 || (!ocrRecord?.sha256 && sample)
        ? ocrRecord
        : undefined;
    const row = {
      id: item.id,
      path: item.path,
      sha256: item.sha256,
      format: item.format,
      status: 'unprocessed',
    };
    documents.push(row);
    if (!item.sha256 || seen.has(item.sha256)) {
      row.status = item.sha256 ? 'duplicate' : 'unsupported';
      continue;
    }
    seen.add(item.sha256);
    if (
      sample?.flags?.includes('personal-data-indicator') ||
      sample?.status === 'restricted' ||
      ['restricted', 'personal-review'].includes(recognition?.status)
    ) {
      row.status = 'access_review';
      continue;
    }
    let text;
    try {
      if (item.format === 'zip' || item.format === 'docx') {
        const word =
          item.bytes <= 8 * 1024 * 1024 &&
          (await wordText(await verifiedBytes(item)));
        if (!word) {
          row.status = 'unsupported';
          continue;
        }
        row.format = 'docx';
        row.tables = word.tables;
        text = word.result;
        row.method = 'docx';
      } else if (recognition?.status === 'reviewed' && recognition.text) {
        await verifiedBytes(item);
        text = recognition.text;
        row.method = 'ocr_first_page';
      } else if (['text-sample', 'mixed-sample'].includes(sample?.status)) {
        text = await nativePdf(item);
        row.method = 'pdf_first_page';
      } else {
        row.status =
          sample?.status === 'manual'
            ? 'size_limit'
            : sample?.status === 'parse-error'
              ? 'parse_error'
              : ['ocr-candidate', 'weak-text-sample'].includes(sample?.status)
                ? 'ocr_required'
                : 'unsupported';
        continue;
      }
    } catch {
      row.status = 'parse_error';
      continue;
    }
    text = normalize(text);
    if (hold.test(text)) {
      row.status = 'access_review';
      continue;
    }
    row.status = 'extracted';
    const heading = headings.find(([, pattern]) =>
      pattern.test(text.slice(0, 360)),
    );
    const intent = purpose.find(([, pattern]) =>
      pattern.test(text.slice(0, 420)),
    );
    row.documentType = heading?.[0] ?? null;
    row.purpose = intent?.[2] ?? null;
    if (!heading || !intent) continue;
    const key = heading[0] + '-' + intent[0];
    const group = groups.get(key) ?? {
      key,
      kind: heading[0],
      heading: heading[2],
      purpose: intent[2],
      examples: [],
    };
    group.examples.push({
      ...row,
      hasDate: date.test(text),
      hasNumber: number.test(text),
      hasNumbered: numbered.test(text),
      observedDate: text.match(date)?.[0],
      observedNumber: text.match(number)?.[0],
      observedSubject: text.slice(0, 420).match(intent[1])?.[0],
    });
    groups.set(key, group);
  }
} finally {
  await archive.close();
}

const registerPart =
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
const typesPart =
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
const candidates = [];
await fs.mkdir(output, { recursive: true });
for (const group of groups.values()) {
  if (group.examples.length < 2) continue;
  const { key, kind, heading, examples } = group;
  const supported = (property) =>
    examples.filter((item) => item[property]).length >= 2 &&
    examples.filter((item) => item[property]).length / examples.length >= 0.6;
  const fields = [
    {
      key: 'subject',
      label: 'Предмет документа',
      type: 'STRING',
      required: true,
    },
  ];
  if (supported('hasDate'))
    fields.push({
      key: 'document_date',
      label: 'Дата документа',
      type: 'STRING',
      required: false,
    });
  if (supported('hasNumber'))
    fields.push({
      key: 'document_number',
      label: 'Номер документа',
      type: 'STRING',
      required: false,
    });
  if (supported('hasNumbered')) {
    fields.push({
      key: 'clauses',
      label: 'Нумерованные пункты',
      type: 'GROUP',
      required: false,
      members: [
        {
          key: 'clause_text',
          label: 'Текст пункта',
          type: 'STRING',
          required: true,
        },
      ],
    });
  } else
    fields.push({
      key: 'body',
      label: 'Содержание проекта',
      type: 'STRING',
      required: false,
    });
  const provenance = {
    key,
    algorithm,
    formedAt: new Date().toISOString(),
    exampleCount: examples.length,
    sources: examples.slice(0, 50).map(({ id, sha256 }) => ({ id, sha256 })),
    notes:
      'Структурный кандидат по тексту первой страницы. Проверить обязательность полей, исходные реквизиты, приложения и оформление. Дата сохраняется строкой для неоднородных форматов.',
  };
  const manifest = {
    sourceType: 'EMPTY_TEMPLATE',
    fields,
    candidate: provenance,
  };
  const paragraph = (label) => '<w:p><w:r><w:t>' + label + '</w:t></w:r></w:p>';
  const content = [
    paragraph(heading),
    ...fields.flatMap((field) =>
      field.type === 'GROUP'
        ? [
            paragraph('{#clauses}'),
            paragraph('{clause_text}'),
            paragraph('{/clauses}'),
          ]
        : [paragraph('{' + field.key + '}')],
    ),
  ].join('');
  const docx = new PizZip();
  const zipOptions = {
    date: new Date('2000-01-01T00:00:00Z'),
    createFolders: false,
  };
  docx.file('[Content_Types].xml', typesPart, zipOptions);
  docx.file('_rels/.rels', registerPart, zipOptions);
  docx.file(
    'word/document.xml',
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      content +
      '</w:body></w:document>',
    zipOptions,
  );
  const folder = path.join(output, key);
  await fs.mkdir(folder, { recursive: true });
  try {
    const prior = JSON.parse(
      await fs.readFile(path.join(folder, 'manifest.json'), 'utf8'),
    );
    if (
      prior.candidate?.algorithm === algorithm &&
      JSON.stringify(prior.candidate.sources) ===
        JSON.stringify(provenance.sources) &&
      prior.candidate.exampleCount === provenance.exampleCount
    )
      provenance.formedAt = prior.candidate.formedAt;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await fs.writeFile(
    path.join(folder, 'candidate.docx'),
    docx.generate({ type: 'nodebuffer' }),
  );
  await fs.writeFile(
    path.join(folder, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
  );
  const keySet = new Set(fields.map((field) => field.key));
  const source = examples[0];
  const exampleValues = { subject: source.observedSubject };
  if (keySet.has('document_date') && source.observedDate)
    exampleValues.document_date = source.observedDate;
  if (keySet.has('document_number') && source.observedNumber)
    exampleValues.document_number = source.observedNumber;
  await fs.writeFile(
    path.join(folder, 'example-values.json'),
    JSON.stringify(exampleValues, null, 2),
  );
  candidates.push({
    key,
    kind,
    title: heading + ' — ' + group.purpose,
    status: 'CANDIDATE',
    sources: examples.map(({ id, path: originalPath, sha256 }) => ({
      id,
      path: originalPath,
      sha256,
    })),
    exampleCount: examples.length,
  });
}
const count = (rows, key) =>
  Object.fromEntries(
    [...Map.groupBy(rows, (row) => row[key])].map(([key, rows]) => [
      key,
      rows.length,
    ]),
  );
const report = {
  algorithm,
  total: documents.length,
  formats: count(documents, 'format'),
  statuses: count(documents, 'status'),
  groupCount: groups.size,
  groups: [...groups.values()].map(({ key, kind, purpose, examples }) => ({
    key,
    kind,
    purpose,
    exampleCount: examples.length,
    sourceIds: examples.map(({ id }) => id),
  })),
  candidates,
  documents,
};
await fs.writeFile(
  path.join(output, 'report.json'),
  JSON.stringify(report, null, 2),
);
console.log(
  JSON.stringify({
    total: report.total,
    formats: report.formats,
    statuses: report.statuses,
    groups: report.groupCount,
    candidates: candidates.map(({ key, exampleCount }) => ({
      key,
      exampleCount,
    })),
  }),
);
