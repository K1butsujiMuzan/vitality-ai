import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { fromBuffer } from 'yauzl';
import { SaxesParser } from 'saxes';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import { MAX_ASSISTANT_OBJECT_BYTES } from '@documents/object-storage.module.js';

export const MAX_TEMPLATE_BYTES = 8 * 1024 * 1024;
const DRAFT =
  '<w:p><w:r><w:t>ПРОЕКТ — для проверки сотрудником</w:t></w:r></w:p>';
const KEY = /^[a-z][a-z0-9_]{0,62}$/;

function inspectZip(bytes: Buffer): Promise<void> {
  if (
    bytes.length > MAX_TEMPLATE_BYTES ||
    bytes.subarray(0, 4).toString('hex') !== '504b0304'
  ) {
    throw new BadRequestException('Expected a valid DOCX of at most 8 MiB');
  }
  return new Promise((resolve, reject) => {
    fromBuffer(bytes, { lazyEntries: true }, (error, zip) => {
      if (error || !zip) return reject(new Error('Invalid ZIP'));
      const names = new Set<string>();
      let total = 0;
      const fail = () => {
        zip.close();
        reject(new Error('Unsafe or damaged DOCX'));
      };
      zip.on('error', fail);
      zip.on('end', () => {
        if (
          !names.has('[Content_Types].xml') ||
          !names.has('word/document.xml')
        )
          return fail();
        resolve();
      });
      if (zip.entryCount > 300) return fail();
      zip.on('entry', (entry) => {
        const name = entry.fileName;
        total += entry.uncompressedSize;
        if (
          names.has(name) ||
          total > 32 * 1024 * 1024 ||
          entry.uncompressedSize > 8 * 1024 * 1024 ||
          /(?:^|\/)(?:embeddings|activex|vbaproject\.bin|altchunk)/i.test(
            name,
          ) ||
          entry.generalPurposeBitFlag & 1
        )
          return fail();
        names.add(name);
        if (name.endsWith('/')) return zip.readEntry();
        zip.openReadStream(entry, (err, stream) => {
          if (err || !stream) return fail();
          const xml = /\.(xml|rels)$/i.test(name);
          const parts: Buffer[] = [];
          stream.on('error', fail);
          stream.on('data', (part: Buffer) => {
            if (xml) parts.push(part);
          });
          stream.on('end', () => {
            try {
              if (xml) {
                const parser = new SaxesParser({ xmlns: true });
                parser.on('doctype', () => {
                  throw new Error();
                });
                let fieldInstruction = false;
                parser.on('opentag', (tag) => {
                  if (
                    ['altChunk', 'object', 'fldSimple', 'instrText'].includes(
                      tag.local,
                    )
                  )
                    fieldInstruction = true;
                  for (const attr of Object.values(tag.attributes)) {
                    if (
                      attr.local === 'TargetMode' &&
                      /^external$/i.test(attr.value)
                    )
                      throw new Error();
                    if (
                      attr.local === 'ContentType' &&
                      /macroEnabled|vbaProject/i.test(attr.value)
                    )
                      throw new Error();
                  }
                });
                parser.write(Buffer.concat(parts).toString('utf8')).close();
                if (fieldInstruction) throw new Error();
              }
              zip.readEntry();
            } catch {
              fail();
            }
          });
        });
      });
      zip.readEntry();
    });
  });
}

@Injectable()
export class DocxFillingService {
  async render(
    bytes: Buffer,
    values: Record<string, unknown>,
    known: ReadonlySet<string>,
    required: ReadonlySet<string> = new Set(),
  ) {
    try {
      await inspectZip(bytes);
      const zip = new PizZip(bytes);
      const document = zip.file('word/document.xml')!.asText();
      if (!/<w:body(?:\s[^>]*)?>/.test(document)) throw new Error();
      zip.file(
        'word/document.xml',
        document.replace(/<w:body(?:\s[^>]*)?>/, '$&' + DRAFT),
      );
      // Check tag syntax across split Word runs. Raw XML, expressions and plugins are forbidden.
      const encountered = new Set<string>();
      for (const part of zip.file(
        /^word\/(?:document|header\d+|footer\d+)\.xml$/,
      )) {
        const visible = part.asText().replace(/<[^>]*>/g, '');
        for (const match of visible.matchAll(/\{([^{}]*)\}/g)) {
          const key = match[1].trim().replace(/^[#\/^]/, '');
          if (!KEY.test(key) || !known.has(key)) throw new Error();
          if (!/^[\/^]/.test(match[1].trim())) encountered.add(key);
        }
      }
      if ([...required].some((key) => !encountered.has(key))) throw new Error();
      const compiled = new Docxtemplater(zip, {
        paragraphLoop: true,
        linebreaks: true,
        errorLogging: false,
        nullGetter: () => '',
        parser: (key) => {
          if (!KEY.test(key) || !known.has(key)) throw new Error();
          return {
            get: (scope: Record<string, unknown>) =>
              Object.hasOwn(scope ?? {}, key) ? scope[key] : undefined,
          };
        },
      });
      compiled.render(values);
      return compiled
        .getZip()
        .generate({ type: 'nodebuffer', compression: 'DEFLATE' });
    } catch {
      throw new BadRequestException(
        'Damaged or unsupported DOCX, external content, or undeclared template field',
      );
    }
  }
}

@Injectable()
export class PdfConversionService {
  async checkAvailable() {
    const binary = process.env.DOCUMENT_SOFFICE_PATH || 'soffice';
    await promisify(execFile)(binary, ['--version'], {
      timeout: 5000,
      windowsHide: true,
    });
  }

  async convert(docx: Buffer, signal?: AbortSignal) {
    const binary = process.env.DOCUMENT_SOFFICE_PATH || 'soffice';
    const directory = await mkdtemp(join(tmpdir(), 'vitality-docx-'));
    try {
      const source = join(directory, 'draft.docx');
      await writeFile(source, docx, { mode: 0o600 });
      await promisify(execFile)(
        binary,
        [
          '-env:UserInstallation=' +
            pathToFileURL(join(directory, 'profile')).href,
          '--headless',
          '--norestore',
          '--nodefault',
          '--convert-to',
          'pdf:writer_pdf_Export',
          '--outdir',
          directory,
          source,
        ],
        {
          cwd: directory,
          windowsHide: true,
          timeout: 55_000,
          maxBuffer: 128_000,
          signal,
          env: {
            PATH: process.env.PATH,
            SystemRoot: process.env.SystemRoot,
            TEMP: directory,
            TMP: directory,
            HOME: directory,
            LANG: 'C.UTF-8',
          },
        },
      );
      const output = join(directory, 'draft.pdf');
      if ((await stat(output)).size > MAX_ASSISTANT_OBJECT_BYTES)
        throw new Error();
      const pdf = await readFile(output);
      if (pdf.subarray(0, 5).toString('ascii') !== '%PDF-') throw new Error();
      return pdf;
    } catch {
      throw new ServiceUnavailableException(
        'PDF conversion failed; verify the Worker LibreOffice installation',
      );
    } finally {
      await rm(directory, {
        recursive: true,
        force: true,
        maxRetries: 3,
        retryDelay: 100,
      });
    }
  }
}
