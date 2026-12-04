import PizZip from 'pizzip';
import { describe, it, expect } from 'vitest';
import { DocxFillingService, PdfConversionService } from './docx.service.js';

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const office =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRel =
  'http://schemas.openxmlformats.org/package/2006/relationships';
function fixture() {
  const zip = new PizZip();
  const parts = ['document', 'header1', 'footer1'];
  const types = ['document.main', 'header', 'footer'];
  zip.file(
    '[Content_Types].xml',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      parts
        .map(
          (part, index) =>
            '<Override PartName="/word/' +
            part +
            '.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.' +
            types[index] +
            '+xml"/>',
        )
        .join('') +
      '</Types>',
  );
  zip.file(
    '_rels/.rels',
    '<Relationships xmlns="' +
      packageRel +
      '"><Relationship Id="rId1" Type="' +
      office +
      '/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    'word/_rels/document.xml.rels',
    '<Relationships xmlns="' +
      packageRel +
      '">' +
      '<Relationship Id="rId2" Type="' +
      office +
      '/header" Target="header1.xml"/>' +
      '<Relationship Id="rId3" Type="' +
      office +
      '/footer" Target="footer1.xml"/></Relationships>',
  );
  zip.file(
    'word/document.xml',
    '<w:document xmlns:w="' +
      word +
      '" xmlns:r="' +
      office +
      '"><w:body>' +
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>{title}</w:t></w:r></w:p>' +
      '<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>' +
      '<w:p><w:r><w:t>{#items}{name}{/items}</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
      '<w:sectPr><w:headerReference w:type="default" r:id="rId2"/><w:footerReference w:type="default" r:id="rId3"/></w:sectPr>' +
      '</w:body></w:document>',
  );
  zip.file(
    'word/header1.xml',
    '<w:hdr xmlns:w="' +
      word +
      '"><w:p><w:r><w:t>{heading}</w:t></w:r></w:p></w:hdr>',
  );
  zip.file(
    'word/footer1.xml',
    '<w:ftr xmlns:w="' +
      word +
      '"><w:p><w:r><w:t>{ending}</w:t></w:r></w:p></w:ftr>',
  );
  return zip.generate({ type: 'nodebuffer' });
}

const keys = new Set(['title', 'heading', 'ending', 'items', 'name']);
const values = {
  title: 'Парк',
  heading: 'Администрация',
  ending: 'Проверка',
  items: [{ name: 'Аллея' }, { name: 'Сквер' }],
};
const filler = new DocxFillingService();

describe('draft layout', () => {
  it('keeps styled text, table contents and headers/footers', async () => {
    const zip = new PizZip(await filler.render(fixture(), values, keys, keys));
    const document = zip.file('word/document.xml')!.asText();
    expect(document).toContain('<w:b/>');
    expect(document).toContain('<w:tbl>');
    expect(document).toContain('Аллея');
    expect(document).toContain('Сквер');
    expect(zip.file('word/header1.xml')!.asText()).toContain('Администрация');
    expect(zip.file('word/footer1.xml')!.asText()).toContain('Проверка');
  });

  it.runIf(process.env.VITALITY_REAL_PDF === 'true')(
    'converts real Cyrillic DOCX and extracts the draft warning from a real PDF',
    async () => {
      const docx = await filler.render(fixture(), values, keys, keys);
      const pdf = await new PdfConversionService().convert(docx);
      const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const loading = getDocument({
        data: new Uint8Array(pdf),
        useSystemFonts: true,
      });
      try {
        const loaded = await loading.promise;
        const text = await (await loaded.getPage(1)).getTextContent();
        const content = text.items
          .flatMap((item) => ('str' in item ? [item.str] : []))
          .join(' ');
        expect(content).toContain('ПРОЕКТ — для проверки сотрудником');
        for (const phrase of [
          'Парк',
          'Аллея',
          'Сквер',
          'Администрация',
          'Проверка',
        ])
          expect(content).toContain(phrase);
      } finally {
        await loading.destroy();
      }
    },
    65000,
  );
});
