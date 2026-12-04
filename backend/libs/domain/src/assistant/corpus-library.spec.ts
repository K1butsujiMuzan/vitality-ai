import fs from 'node:fs/promises';
import { join } from 'node:path';
import PizZip from 'pizzip';
import { expect, it } from 'vitest';
import { DocxFillingService, PdfConversionService } from './docx.service.js';
import { validateRenderFields } from './render-fields.js';

const library = process.env.VITALITY_CORPUS_LIBRARY;
const json = async (path: string) =>
  JSON.parse(await fs.readFile(path, 'utf8'));

it.runIf(Boolean(library))(
  'renders quarantined corpus candidates with observed and synthetic values',
  async () => {
    const { candidates } = await json(join(library!, 'report.json'));
    expect(candidates.length).toBeGreaterThan(0);
    for (const { key } of candidates) {
      const folder = join(library!, key);
      const { fields } = await json(join(folder, 'manifest.json'));
      const template = await fs.readFile(join(folder, 'candidate.docx'));
      const known = new Set<string>(
        fields.flatMap(
          (field: { key: string; members?: { key: string }[] }) => [
            field.key,
            ...(field.members ?? []).map((member) => member.key),
          ],
        ),
      );
      const synthetic: Record<string, unknown> = {
        subject: 'Тест библиотеки',
        body: 'Тестовый блок',
      };
      if (known.has('clauses')) {
        delete synthetic.body;
        synthetic.clauses = [
          { clause_text: 'Первый тестовый пункт' },
          { clause_text: 'Второй тестовый пункт' },
        ];
      }
      for (const input of [
        await json(join(folder, 'example-values.json')),
        synthetic,
      ]) {
        const fieldDefinitions = fields.map(
          (field: Record<string, unknown>) => ({
            ...field,
            validationRules: { members: field.members },
          }),
        );
        const values = Object.fromEntries(
          Object.entries(validateRenderFields(fieldDefinitions, input)).map(
            ([name, value]) => [name, value.value],
          ),
        );
        const docx = await new DocxFillingService().render(
          template,
          values,
          known,
          known,
        );
        const xml = new PizZip(docx).file('word/document.xml')!.asText();
        expect(xml).toContain(input.subject);
        expect(xml).toContain('ПРОЕКТ');
        if (input.clauses) expect(xml).toContain('Второй тестовый пункт');
        const pdf = await new PdfConversionService().convert(docx);
        expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
        const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
        const loading = getDocument({
          data: new Uint8Array(pdf),
          useSystemFonts: true,
        });
        try {
          const page = await (await loading.promise).getPage(1);
          const text = (await page.getTextContent()).items
            .flatMap((item) => ('str' in item ? [item.str] : []))
            .join(' ');
          expect(text).toContain('ПРОЕКТ — для проверки сотрудником');
        } finally {
          await loading.destroy();
        }
      }
    }
  },
  300000,
);
