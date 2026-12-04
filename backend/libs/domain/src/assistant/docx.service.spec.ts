import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';
import { DocxFillingService } from './docx.service.js';

function fixture(text: string, extra?: string) {
  const zip = new PizZip();
  zip.file(
    '[Content_Types].xml',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    'word/document.xml',
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>' +
      text +
      '</w:t></w:r></w:p></w:body></w:document>',
  );
  if (extra) zip.file('word/_rels/document.xml.rels', extra);
  return zip.generate({ type: 'nodebuffer' });
}

describe('DocxFillingService', () => {
  const service = new DocxFillingService();

  it('fills a field split across Word runs, escapes text and marks the draft', async () => {
    const bytes = fixture('{tit</w:t></w:r><w:r><w:t>le}');
    const values = { title: 'Парк <Северный> & река' };
    const generated = await service.render(bytes, values, new Set(['title']));
    const xml = new PizZip(generated).file('word/document.xml')!.asText();
    expect(xml).toContain('ПРОЕКТ');
    expect(xml).toContain('Парк &lt;Северный&gt; &amp; река');
    expect(xml).not.toContain('{tit');
  });

  it('rejects unknown and raw-XML tags', async () => {
    for (const tag of ['{unknown}', '{@title}']) {
      await expect(
        service.render(fixture(tag), {}, new Set(['title'])),
      ).rejects.toThrow('unsupported DOCX');
    }
  });

  it('rejects an approved manifest candidate whose required field is absent from the source', async () => {
    await expect(
      service.render(
        fixture('{title}'),
        {},
        new Set(['title', 'amount']),
        new Set(['amount']),
      ),
    ).rejects.toThrow('unsupported DOCX');
  });

  it('renders repeating groups from supplied rows', async () => {
    const bytes = fixture('{#items}{name}; {/items}');
    const generated = await service.render(
      bytes,
      { items: [{ name: 'Парк' }, { name: 'Сквер' }] },
      new Set(['items', 'name']),
      new Set(['items', 'name']),
    );
    const xml = new PizZip(generated).file('word/document.xml')!.asText();
    expect(xml).toContain('Парк; Сквер;');
  });

  it('rejects external relationships, including those unrelated to placeholders', async () => {
    const external =
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="https://example.test" TargetMode="External"/></Relationships>';
    await expect(
      service.render(fixture('{title}', external), {}, new Set(['title'])),
    ).rejects.toThrow('unsupported DOCX');
  });
});
