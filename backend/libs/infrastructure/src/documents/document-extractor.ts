import { extname } from 'node:path';
import { TextDecoder } from 'node:util';
import { fromBuffer } from 'yauzl';
import { SaxesParser } from 'saxes';
import {
  documentMimeTypes,
  MAX_DOCUMENT_BYTES,
  MAX_DOCUMENT_TEXT_BYTES,
} from '@common/schemas/analysis/document.schema.js';

export class DocumentReadError extends Error {}

type Format = keyof typeof documentMimeTypes;
const wordNamespace =
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

export async function extractDocument(
  buffer: Buffer,
  name: string,
  mime: string,
) {
  const format = extname(name).slice(1).toLowerCase();
  if (!Object.hasOwn(documentMimeTypes, format)) {
    throw new DocumentReadError(
      'Unsupported document format. Use PDF, DOCX or TXT.',
    );
  }
  if (
    mime !== documentMimeTypes[format as Format] &&
    mime !== 'application/octet-stream'
  ) {
    throw new DocumentReadError(
      'Document MIME type does not match the extension.',
    );
  }
  if (!buffer.length || buffer.length > MAX_DOCUMENT_BYTES) {
    throw new DocumentReadError(
      'Document must contain between 1 byte and 10 MiB.',
    );
  }

  try {
    let text: string;
    switch (format) {
      case 'pdf':
        if (!buffer.subarray(0, 5).equals(Buffer.from('%PDF-')))
          throw new Error();
        text = await readPdf(buffer);
        break;
      case 'docx':
        text = await readDocx(buffer);
        break;
      default:
        text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
        if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) throw new Error();
    }

    text = text.trim();
    if (!text)
      throw new DocumentReadError(
        'Document contains no readable text. OCR is unavailable.',
      );
    if (Buffer.byteLength(text) > MAX_DOCUMENT_TEXT_BYTES) {
      throw new DocumentReadError(
        'Extracted text exceeds the analysis limit of 24,000 UTF-8 bytes.',
      );
    }
    return {
      text,
      format: format as Format,
      mimeType: documentMimeTypes[format as Format],
    };
  } catch (error) {
    if (error instanceof DocumentReadError) throw error;
    throw new DocumentReadError(
      'Document content is damaged or does not match the extension.',
    );
  }
}

async function readPdf(buffer: Buffer) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loading = getDocument({
    data: new Uint8Array(buffer),
    stopAtErrors: true,
    disableFontFace: true,
    verbosity: 0,
  });
  try {
    const document = await loading.promise;
    if (document.numPages > 100)
      throw new DocumentReadError('PDF exceeds 100 pages.');
    const pages: string[] = [];
    let bytes = 0;
    for (let number = 1; number <= document.numPages; number++) {
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) =>
          'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '',
        )
        .join('');
      bytes += Buffer.byteLength(text);
      if (bytes > MAX_DOCUMENT_TEXT_BYTES) {
        throw new DocumentReadError(
          'Extracted text exceeds the analysis limit of 24,000 UTF-8 bytes.',
        );
      }
      pages.push(text);
      page.cleanup();
    }
    return pages.join('\n\n');
  } finally {
    await loading.destroy();
  }
}

async function readDocx(buffer: Buffer) {
  const required = new Set(['[Content_Types].xml', 'word/document.xml']);
  const parts = await new Promise<Map<string, Buffer>>((resolve, reject) => {
    fromBuffer(buffer, { lazyEntries: true }, (error, zip) => {
      if (error || !zip) return reject(error);
      const parts = new Map<string, Buffer>();
      const fail = (error: Error) => {
        zip.close();
        reject(error);
      };
      zip.on('error', fail);
      zip.on('end', () => resolve(parts));
      if (zip.entryCount > 2048)
        return fail(new DocumentReadError('DOCX contains too many entries.'));
      zip.on('entry', (entry) => {
        if (!required.has(entry.fileName)) return zip.readEntry();
        if (
          parts.has(entry.fileName) ||
          entry.uncompressedSize > 2 * 1024 * 1024
        ) {
          return fail(
            new DocumentReadError(
              'DOCX XML parts are duplicated or exceed 2 MiB.',
            ),
          );
        }
        zip.openReadStream(entry, (error, stream) => {
          if (error || !stream) return fail(error ?? new Error());
          const chunks: Buffer[] = [];
          stream.on('error', fail);
          stream.on('data', (chunk: Buffer) => chunks.push(chunk));
          stream.on('end', () => {
            parts.set(entry.fileName, Buffer.concat(chunks));
            zip.readEntry();
          });
        });
      });
      zip.readEntry();
    });
  });
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const types = parts.get('[Content_Types].xml');
  const document = parts.get('word/document.xml');
  if (!types || !document) throw new Error();

  let hasDocumentType = false;
  const manifest = new SaxesParser({ xmlns: true });
  manifest.on('doctype', () => {
    throw new Error();
  });
  manifest.on('opentag', ({ local, uri, attributes }) => {
    if (
      uri === 'http://schemas.openxmlformats.org/package/2006/content-types' &&
      local === 'Override' &&
      attributes.PartName?.value === '/word/document.xml' &&
      attributes.ContentType?.value ===
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'
    ) {
      hasDocumentType = true;
    }
  });
  manifest.write(decoder.decode(types)).close();
  if (!hasDocumentType) throw new Error();

  const pieces: string[] = [];
  let depth = 0;
  let inText = false;
  const parser = new SaxesParser({ xmlns: true });
  parser.on('doctype', () => {
    throw new Error();
  });
  parser.on('opentag', ({ uri, local }) => {
    if (++depth === 1 && (uri !== wordNamespace || local !== 'document'))
      throw new Error();
    if (uri !== wordNamespace) return;
    if (local === 't') inText = true;
    if (local === 'tab') pieces.push('\t');
    if (local === 'br') pieces.push('\n');
  });
  parser.on('text', (text) => {
    if (inText) pieces.push(text);
  });
  parser.on('closetag', ({ uri, local }) => {
    depth--;
    if (uri !== wordNamespace) return;
    if (local === 't') inText = false;
    if (local === 'p' || local === 'tr') pieces.push('\n');
    if (local === 'tc') pieces.push('\t');
  });
  parser.write(decoder.decode(document)).close();
  return pieces.join('');
}
