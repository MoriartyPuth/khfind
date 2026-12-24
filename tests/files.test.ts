// @vitest-environment jsdom
/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
import { beforeAll, describe, expect, it } from 'vitest';
// @ts-ignore -- node types are not installed
import { createHash } from 'node:crypto';
// @ts-ignore
import { readFileSync } from 'node:fs';
// @ts-ignore -- the demo is plain JavaScript
import { readFile, readHtml, readingText } from '../demo/readers.js';
import { searchDocument } from '../src/index.js';

/* The demo's file loaders, on small files made here. Each holds the parts that are easy to get wrong. */

interface Doc { pages: string[]; kind: string; rich?: HTMLElement | HTMLElement[]; names?: string[] | null; unit?: string | null; hidden?: string; title?: string }

const VENDOR = {
  'jszip.min.js': 'acc7e41455a80765b5fd9c7ee1b8078a6d160bbbca455aeae854de65c947d59e',
  'readability.js': '34dcab3d0832d0019f02990eed6b6124e029e8c32b9f0c6f2550544ff8dff174',
};
const read = (path: string): string => readFileSync(path, 'utf8');
/** Runs one of the helper scripts the way `require` would. */
function load(name: string): any {
  const module = { exports: {} as any };
  new Function('module', 'exports', 'require', read(`demo/vendor/${name}`))(module, module.exports, () => ({}));
  return module.exports;
}
let JSZip: any;
beforeAll(() => {
  JSZip = load('jszip.min.js');
  Object.assign(window, { JSZip, Readability: load('readability.js') });
});

const file = (name: string, data: Uint8Array | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  return { name, type: '', text: async () => new TextDecoder().decode(bytes), arrayBuffer: async () => bytes };
};
const open = (name: string, data: Uint8Array | string): Promise<Doc> => readFile(file(name, data));
async function zipped(name: string, files: Record<string, string>): Promise<Doc> {
  const zip = new JSZip();
  for (const [path, text] of Object.entries(files)) zip.file(path, text);
  const doc = await open(name, await zip.generateAsync({ type: 'uint8array' }));
  expectSearchable(doc);
  return doc;
}
/** What is searched must be exactly what is shown, or matches would be marked in the wrong place. */
function expectSearchable(doc: Doc): void {
  const shown = [doc.rich ?? []].flat();
  expect(doc.pages).toHaveLength(shown.length);
  shown.forEach((el, i) => expect(readingText(el).text.trimEnd()).toBe(doc.pages[i]!.trimEnd()));
}
const html = (doc: Doc, i = 0): string => [doc.rich!].flat()[i]!.innerHTML;
const RELS = 'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"';
const R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const rel = (id: string, type: string, target: string, more = ''): string => `<Relationship Id="${id}" Type="http://x/${type}" Target="${target}" ${more}/>`;
const rels = (...all: string[]): string => `<Relationships ${RELS}>${all.join('')}</Relationships>`;

describe('Word files', () => {
  const W = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ${R} xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"`;
  const r = (text: string, look = ''): string => `<w:r><w:rPr>${look}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
  const p = (content: string, look = ''): string => `<w:p><w:pPr>${look}</w:pPr>${content}</w:p>`;
  const style = (id: string): string => `<w:pStyle w:val="${id}"/>`;
  const num = (id: number, level: number): string => `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr>`;
  const tc = (text: string, look = ''): string => `<w:tc><w:tcPr>${look}</w:tcPr>${p(r(text))}</w:tc>`;
  const lvl = (i: number, kind: string, text: string, more = ''): string => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${kind}"/>${more}<w:lvlText w:val="${text}"/></w:lvl>`;
  const word = (body: string): Promise<Doc> => zipped('a.docx', {
    '_rels/.rels': rels(rel('a', 'officeDocument', 'word/document.xml')),
    'word/_rels/document.xml.rels': rels(rel('s', 'styles', 'styles.xml'), rel('n', 'numbering', 'numbering.xml'), rel('f', 'footnotes', 'footnotes.xml'),
      rel('ok', 'hyperlink', 'https://example.com/a', 'TargetMode="External"'), rel('bad', 'hyperlink', 'javascript:alert(1)', 'TargetMode="External"')),
    'word/document.xml': `<w:document ${W}><w:body>${body}</w:body></w:document>`,
    'word/footnotes.xml': `<w:footnotes ${W}><w:footnote w:id="2">${p(r('កំណត់ចំណាំ'))}</w:footnote></w:footnotes>`,
    'word/styles.xml': `<w:styles ${W}>
      <w:style w:type="paragraph" w:default="1" w:styleId="N"><w:name w:val="Normal"/></w:style>
      <w:style w:type="paragraph" w:styleId="Titre"><w:name w:val="Title"/><w:pPr><w:jc w:val="center"/></w:pPr></w:style>
      <w:style w:type="paragraph" w:styleId="H1"><w:name w:val="heading 1"/><w:basedOn w:val="N"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>
      <w:style w:type="paragraph" w:styleId="H2"><w:name w:val="heading 2"/><w:basedOn w:val="H1"/></w:style>
      <w:style w:type="table" w:styleId="Grid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single"/></w:tblBorders></w:tblPr></w:style></w:styles>`,
    'word/numbering.xml': `<w:numbering ${W}>
      <w:abstractNum w:abstractNumId="0">${lvl(0, 'upperRoman', '%1.', '<w:pStyle w:val="H1"/>')}${lvl(1, 'decimal', '%1.%2', '<w:isLgl/><w:pStyle w:val="H2"/>')}</w:abstractNum>
      <w:abstractNum w:abstractNumId="1">${lvl(0, 'decimal', '%1.')}${lvl(1, 'lowerLetter', '%2)')}</w:abstractNum>
      <w:abstractNum w:abstractNumId="2">${lvl(0, 'bullet', '•')}</w:abstractNum>
      <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="4"><w:abstractNumId w:val="2"/></w:num></w:numbering>`,
  });

  it('keeps titles, headings and their numbers', async () => {
    const doc = await word(p(r('ចំណងជើង'), style('Titre')) + p(r('ជំពូក'), style('H1')) + p(r('ក'), style('H2')) + p(r('ខ'), style('H2')));
    expect(html(doc)).toBe('<h1 style="text-align: center;">ចំណងជើង</h1><h2 data-n="I.">ជំពូក</h2><h3 data-n="1.1">ក</h3><h3 data-n="1.2">ខ</h3>');
  });

  it('nests lists, and counts on after a paragraph in between', async () => {
    const doc = await word(p(r('one'), num(2, 0)) + p(r('sub'), num(2, 1)) + p(r('between')) + p(r('two'), num(2, 0)) + p(r('dot'), num(4, 0)));
    const el = [doc.rich!].flat()[0]!;
    expect(el.textContent).toBe('onesubbetweentwodot');
    expect(el.querySelector('ol > li > ol > li')?.textContent).toBe('sub');
    expect([...el.children].map((c) => c.nodeName)).toEqual(['OL', 'P', 'OL', 'UL']);
  });

  it('joins words cut into pieces, and leaves out hidden and deleted text', async () => {
    const doc = await word(p(`${r('ភ្នំ', '<w:bCs/>')}${r('ពេញ', '<w:bCs/>')}<w:del>${r('deleted')}</w:del><w:moveFrom>${r('moved')}</w:moveFrom><w:ins>${r(' added')}</w:ins>${r('hidden', '<w:vanish/>')}`));
    expect(html(doc)).toBe('<p><b>ភ្នំពេញ</b> added</p>');
    expect(searchDocument(doc.pages, 'phnom penh')).toHaveLength(1);
  });

  it('keeps safe links only', async () => {
    const doc = await word(p(`<w:hyperlink r:id="ok">${r('good')}</w:hyperlink><w:hyperlink r:id="bad">${r('bad')}</w:hyperlink>`) + p(r('&lt;img src=x onerror=alert(1)&gt;')));
    const el = [doc.rich!].flat()[0]!;
    expect([...el.querySelectorAll('a')].map((a) => a.href)).toEqual(['https://example.com/a']);
    expect(el.querySelector('img')).toBeNull();
    expect(doc.pages[0]).toContain('goodbad');
  });

  it('keeps merged cells, and lines only where the table has them', async () => {
    const rows = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${tc('head', '<w:gridSpan w:val="2"/>')}</w:tr><w:tr>${tc('tall', '<w:vMerge w:val="restart"/>')}${tc('1')}</w:tr><w:tr>${tc('', '<w:vMerge/>')}${tc('2')}</w:tr>`;
    const doc = await word(`<w:tbl><w:tblPr><w:tblStyle w:val="Grid"/></w:tblPr>${rows}</w:tbl><w:tbl><w:tblPr/>${rows}</w:tbl>`);
    const [lined, plain] = [doc.rich!].flat()[0]!.querySelectorAll('table');
    expect(lined!.innerHTML).toBe('<tr><th colspan="2">head</th></tr><tr><td rowspan="2">tall</td><td>1</td></tr><tr><td>2</td></tr>');
    expect([lined!.className, plain!.className]).toEqual(['', 'noline']);
  });

  it('puts footnotes at the end and shows text boxes once', async () => {
    const box = (text: string): string => `<w:txbxContent>${p(r(text))}</w:txbxContent>`;
    const doc = await word(p(`${r('text')}<w:r><w:footnoteReference w:id="2"/></w:r><w:r><mc:AlternateContent><mc:Choice>${box('box')}</mc:Choice><mc:Fallback>${box('box')}</mc:Fallback></mc:AlternateContent></w:r>`));
    expect(html(doc)).toBe('<p>text<sup data-n="1"></sup></p><div><p>box</p></div><h4>Notes</h4><p data-n="1" class="rnote">កំណត់ចំណាំ</p>');
  });

  it('splits pages at page breaks, and has no page numbers without them', async () => {
    const two = await word(p(r('one')) + p(`<w:r><w:br w:type="page"/></w:r>${r('two')}`));
    expect([two.pages, two.names]).toEqual([['one', 'two'], ['Page 1', 'Page 2']]);
    const one = await word(p(r('one')));
    expect([one.pages, one.unit]).toEqual([['one'], null]);
  });

  it('opens a file made by Word', async () => {
    const doc = await open('sample-khmer.docx', new Uint8Array(readFileSync('tests/fixtures/sample-khmer.docx')));
    expectSearchable(doc);
    expect(searchDocument(doc.pages, 'phnom penh').length).toBeGreaterThan(0);
  });
});

describe('PowerPoint files', () => {
  const P = `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ${R}`;
  const para = (text: string, look = ''): string => `<a:p>${look}<a:r><a:t>${text}</a:t></a:r></a:p>`;
  const shape = (paras: string, { ph = '', x = 0, y = 0 } = {}): string => `<p:sp><p:nvSpPr><p:cNvPr id="1" name="s"/><p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="100" cy="100"/></a:xfrm></p:spPr><p:txBody>${paras}</p:txBody></p:sp>`;
  const slide = (shapes: string, more = ''): string => `<p:sld ${P} ${more}><p:cSld><p:spTree>${shapes}</p:spTree></p:cSld></p:sld>`;

  it('reads slides in show order, shapes in reading order, and counts hidden slides', async () => {
    const doc = await zipped('a.pptx', {
      '_rels/.rels': rels(rel('a', 'officeDocument', 'ppt/presentation.xml')),
      'ppt/presentation.xml': `<p:presentation ${P}><p:sldIdLst><p:sldId id="1" r:id="two"/><p:sldId id="2" r:id="hid"/><p:sldId id="3" r:id="one"/></p:sldIdLst></p:presentation>`,
      'ppt/_rels/presentation.xml.rels': rels(rel('one', 'slide', 'slides/slide1.xml'), rel('two', 'slide', 'slides/slide2.xml'), rel('hid', 'slide', 'slides/slide3.xml')),
      'ppt/slides/slide1.xml': slide(shape(para('last'))),
      'ppt/slides/slide2.xml': slide(shape(para('below'), { y: 900 }) + shape(para('a', '<a:pPr><a:buChar char="•"/></a:pPr>') + para('b', '<a:pPr lvl="1"><a:buChar char="•"/></a:pPr>'), { y: 400 }) + shape(para('ចំណងជើង'), { ph: '<p:ph type="title"/>', y: 2000 })),
      'ppt/slides/slide3.xml': slide(shape(para('secret')), 'show="0"'),
    });
    expect(doc.names).toEqual(['Slide 1', 'Slide 3']);
    expect(html(doc)).toBe('<h2>ចំណងជើង</h2><ul><li>a<ul><li>b</li></ul></li></ul><p>below</p>');
    expect(doc.pages[1]).toBe('last');
    expect(doc.hidden).toBe('1 hidden slide left out');
  });
});

describe('Excel files', () => {
  const X = `xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ${R}`;
  const book = (sheet: string, more: Record<string, string> = {}, sheets = '<sheet name="តម្លៃ" sheetId="1" r:id="r1"/>'): Promise<Doc> => zipped('a.xlsx', {
    '_rels/.rels': rels(rel('a', 'officeDocument', 'xl/workbook.xml')),
    'xl/workbook.xml': `<workbook ${X}><sheets>${sheets}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': rels(rel('r1', 'worksheet', 'worksheets/sheet1.xml'), rel('r2', 'worksheet', 'worksheets/sheet2.xml'), rel('s', 'sharedStrings', 'sharedStrings.xml'), rel('t', 'styles', 'styles.xml')),
    'xl/sharedStrings.xml': `<sst ${X}><si><t>ភ្នំពេញ</t></si><si><r><t>two </t></r><r><t>parts</t></r><rPh><t>guide</t></rPh></si></sst>`,
    'xl/styles.xml': `<styleSheet ${X}><numFmts><numFmt numFmtId="170" formatCode="#,##0&quot;៛&quot;"/></numFmts><fonts><font/><font><b/></font></fonts><cellXfs><xf numFmtId="0" fontId="0"/><xf numFmtId="170" fontId="0"/><xf numFmtId="14" fontId="0"/><xf numFmtId="9" fontId="1"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': `<worksheet ${X}>${sheet}</worksheet>`,
    ...more,
  });
  const c = (ref: string, value: string | number, more = ''): string => `<c r="${ref}" ${more}><v>${value}</v></c>`;

  it('shows numbers and dates the way Excel does, and drops empty rows and columns', async () => {
    const doc = await book(`<sheetData><row r="5">${c('C5', 0, 't="s"')}${c('F5', 12500, 's="1"')}</row><row r="9">${c('C9', 1, 't="s"')}${c('F9', 45658, 's="2"')}</row><row r="10">${c('C10', 0.25, 's="3"')}${c('F10', 1, 't="b"')}</row></sheetData>`);
    expect(doc.pages[0]).toBe('តម្លៃ\n\nភ្នំពេញ\t12,500៛\ntwo parts\t2025-01-01\n25%\tTRUE');
    expect(html(doc)).toContain('<b>25%</b>');
  });

  it('keeps merged cells and leaves out what is hidden', async () => {
    const doc = await book(
      `<cols><col min="3" max="3" hidden="1"/></cols><sheetData><row r="1">${c('A1', 0, 't="s"')}${c('C1', 5)}</row><row r="2">${c('A2', 1)}${c('B2', 2)}</row><row r="3" hidden="1">${c('A3', 9)}</row></sheetData><mergeCells><mergeCell ref="A1:B1"/></mergeCells>`,
      { 'xl/worksheets/sheet2.xml': `<worksheet ${X}><sheetData><row r="1">${c('A1', 777)}</row></sheetData></worksheet>` },
      '<sheet name="s" sheetId="1" r:id="r1"/><sheet name="h" sheetId="2" state="hidden" r:id="r2"/>',
    );
    expect(html(doc)).toBe('<h2>s</h2><table><tr><td rowspan="1" colspan="2">ភ្នំពេញ</td></tr><tr><td class="num">1</td><td class="num">2</td></tr></table>');
    expect(doc.pages).toHaveLength(1);
    expect(doc.hidden).toBe('1 hidden sheet, 1 hidden row and 1 hidden column left out');
  });

  it('cuts a very long sheet into parts without losing a row or splitting a merged cell', async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => `<row r="${i + 1}">${c(`A${i + 1}`, i + 1)}</row>`).join('');
    const doc = await book(`<sheetData>${rows}</sheetData><mergeCells><mergeCell ref="A95:A130"/></mergeCells>`);
    const parts = [doc.rich!].flat()[0]!.querySelectorAll('.rlong > div');
    expect(parts.length).toBeGreaterThan(5);
    expect(parts[0]!.querySelectorAll('tr')).toHaveLength(130);
    // The rows inside the merged cell have no text of their own to show.
    expect(doc.pages[0]!.match(/\d+/g)!.map(Number)).toEqual(Array.from({ length: 1000 }, (_, i) => i + 1).filter((n) => n <= 95 || n > 130));
  });
});

describe('LibreOffice files', () => {
  const NS = ['office', 'text', 'table', 'style', 'draw', 'presentation'].map((n) => `xmlns:${n}="urn:oasis:names:tc:opendocument:xmlns:${n}:1.0"`).join(' ')
    + ' xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"';
  const odf = (name: string, body: string, auto = '', more: Record<string, string> = {}): Promise<Doc> => zipped(name, {
    'content.xml': `<office:document-content ${NS}><office:automatic-styles>${auto}</office:automatic-styles><office:body>${body}</office:body></office:document-content>`,
    'styles.xml': `<office:document-styles ${NS}><office:styles><style:style style:name="Title" style:family="paragraph"/></office:styles></office:document-styles>`,
    ...more,
  });

  it('reads text documents: headings, lists, spaces, links, notes and tables', async () => {
    const doc = await odf('a.odt', `<office:text>
      <text:tracked-changes><text:changed-region><text:p>deleted</text:p></text:changed-region></text:tracked-changes>
      <text:p text:style-name="Title">ចំណងជើង</text:p><text:h text:outline-level="1">ជំពូក</text:h>
      <text:p>ក<text:s text:c="2"/>ខ <text:span text:style-name="B">ភ្នំ</text:span><text:span text:style-name="B">ពេញ</text:span><text:note><text:note-citation>1</text:note-citation><text:note-body><text:p>note</text:p></text:note-body></text:note><office:annotation><text:p>comment</text:p></office:annotation> <text:a xlink:href="https://example.com/">link</text:a><text:a xlink:href="javascript:alert(1)">bad</text:a></text:p>
      <text:list text:style-name="L"><text:list-item><text:p>one</text:p><text:list><text:list-item><text:p>sub</text:p></text:list-item></text:list></text:list-item></text:list>
      <table:table><table:table-header-rows><table:table-row><table:table-cell table:number-columns-spanned="2"><text:p>head</text:p></table:table-cell><table:covered-table-cell/></table:table-row></table:table-header-rows><table:table-row><table:table-cell><text:p>1</text:p></table:table-cell><table:table-cell><text:p>2</text:p></table:table-cell></table:table-row></table:table>
      </office:text>`,
    '<style:style style:name="B" style:family="text"><style:text-properties style:font-weight-complex="bold"/></style:style><text:list-style style:name="L"><text:list-level-style-number text:level="1" style:num-format="1" style:num-suffix="."/><text:list-level-style-bullet text:level="2" text:bullet-char="•"/></text:list-style>');
    expect(html(doc).replace(/ style="[^"]*"/g, '')).toBe('<h1>ចំណងជើង</h1><h2>ជំពូក</h2>'
      + '<p>ក  ខ <b>ភ្នំពេញ</b><sup data-n="1"></sup> <a href="https://example.com/" target="_blank" rel="noopener noreferrer">link</a>bad</p>'
      + '<ol><li>one<ul><li>sub</li></ul></li></ol>'
      + '<table class="noline"><tr><th colspan="2">head</th></tr><tr><td>1</td><td>2</td></tr></table>'
      + '<h4>Notes</h4><p data-n="1" class="rnote">note</p>');
  });

  it('reads sheets: repeated cells, hidden parts, and no comments', async () => {
    const cell = (text: string, more = ''): string => `<table:table-cell ${more}><text:p>${text}</text:p></table:table-cell>`;
    const doc = await odf('a.ods', `<office:spreadsheet>
      <table:table table:name="s"><table:table-column table:number-columns-repeated="3"/><table:table-column table:visibility="collapse"/>
        <table:table-row>${cell('ភ្នំពេញ')}${cell('5', 'office:value-type="float" table:number-columns-repeated="2"')}${cell('lost')}<table:table-cell table:number-columns-repeated="16000"/></table:table-row>
        <table:table-row table:number-rows-repeated="1048000"><table:table-cell table:number-columns-repeated="16384"/></table:table-row>
        <table:table-row><table:table-cell><office:annotation><text:p>comment</text:p></office:annotation><text:p>x</text:p></table:table-cell></table:table-row>
        <table:table-row table:visibility="filter">${cell('filtered')}</table:table-row></table:table>
      <table:table table:name="h" table:style-name="H"><table:table-row>${cell('secret')}</table:table-row></table:table></office:spreadsheet>`,
    '<style:style style:name="H" style:family="table"><style:table-properties table:display="false"/></style:style>');
    expect(doc.pages).toEqual(['s\n\nភ្នំពេញ\t5\t5\nx']);
    expect(doc.hidden).toBe('1 hidden sheet, 1 hidden row and 1 hidden column left out');
  });

  it('reads slides: title first, then top to bottom, then notes', async () => {
    const frame = (text: string, y: number, role = ''): string => `<draw:frame svg:x="1cm" svg:y="${y}cm" svg:width="5cm" svg:height="1cm" ${role && `presentation:class="${role}"`}><draw:text-box><text:p>${text}</text:p></draw:text-box></draw:frame>`;
    const doc = await odf('a.odp', `<office:presentation><draw:page>${frame('low', 9)}${frame('high', 3)}${frame('ចំណងជើង', 12, 'title')}${frame('7', 14, 'page-number')}<presentation:notes>${frame('say this', 1, 'notes')}</presentation:notes></draw:page></office:presentation>`);
    expect(html(doc)).toBe('<h2>ចំណងជើង</h2><p>high</p><p>low</p><blockquote><h4>Speaker notes</h4><p>say this</p></blockquote>');
  });

  it('says so when a file is locked with a password', async () => {
    await expect(odf('a.odt', '<office:text/>', '', { 'META-INF/manifest.xml': '<m:manifest xmlns:m="urn:x"><m:file-entry><m:encryption-data/></m:file-entry></m:manifest>' })).rejects.toThrow('locked with a password');
  });
});

describe('RTF files', () => {
  const rtf = async (body: string): Promise<Doc> => {
    const doc = await open('a.rtf', `{\\rtf1\\ansi\\ansicpg1252{\\fonttbl{\\f0 Khmer OS;}{\\f1\\fcharset128 MS Mincho;}{\\f2\\fcharset2 Symbol;}}{\\colortbl;\\red0\\green0\\blue0;}{\\stylesheet{\\s0 Normal;}{\\s1\\sbasedon0 heading 1;}}{\\*\\generator Word;}{\\info{\\title secret}}${body}}`);
    expectSearchable(doc);
    return doc;
  };
  const u = (text: string): string => [...text].map((ch) => `\\u${ch.charCodeAt(0)}?`).join('');

  it('reads Khmer, and never shows fonts, settings or pictures', async () => {
    const doc = await rtf(`${u('ភ្នំពេញ')}\\par{\\pict\\pngblip 89504e47}{\\header top}caf\\'e9 \\{x\\} {\\v hidden}{\\*\\unknown thing}end\\par`);
    expect(doc.pages[0]).toBe('ភ្នំពេញ\n\ncafé {x} end');
    expect(searchDocument(doc.pages, 'phnom penh')).toHaveLength(1);
  });

  it('keeps headings, bold, lists, links, notes and tables', async () => {
    const doc = await rtf(`{\\pard\\s1 ${u('ជំពូក')}\\par}\\pard plain {\\b bold}{\\b  more}{\\super 2}{\\footnote\\pard note}\\par
{\\listtext 1.\\tab}\\ilvl0 one\\par{\\listtext a)\\tab}\\ilvl1 sub\\par\\pard {\\listtext\\f2\\'b7\\tab}dot\\par
\\pard{\\field{\\*\\fldinst HYPERLINK "https://example.com/"}{\\fldrslt link}}\\par
\\trowd\\clvmgf\\clbrdrt\\brdrs\\cellx100\\cellx200\\pard\\intbl tall\\cell 1\\cell\\row\\trowd\\clvmrg\\cellx100\\cellx200\\pard\\intbl\\cell 2\\cell\\row\\pard after\\par`);
    expect(html(doc).replace(/ style="[^"]*"/g, '')).toBe('<h2>ជំពូក</h2><p>plain <b>bold more</b><sup>2</sup><sup data-n="1"></sup></p>'
      + '<ol><li>one<ol><li>sub</li></ol></li></ol><ul><li>dot</li></ul>'
      + '<p><a href="https://example.com/" target="_blank" rel="noopener noreferrer">link</a></p>'
      + '<table class=""><tr><td rowspan="2">tall</td><td>1</td></tr><tr><td>2</td></tr></table><p>after</p><h4>Notes</h4><p data-n="1" class="rnote">note</p>');
  });

  it('reads letters in the character set of their font', async () => {
    expect((await rtf("{\\f1\\'82\\'a0\\'83A}\\par")).pages[0]).toBe('あア');
  });

  it('refuses a file that only has the name', async () => {
    await expect(open('a.rtf', 'hello')).rejects.toThrow('not a real .rtf');
  });
});

describe('EPUB books', () => {
  const page = (body: string): string => `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title/></head><body>${body}</body></html>`;
  const epub = (more: Record<string, string> = {}): Promise<Doc> => zipped('a.epub', {
    'META-INF/container.xml': '<container xmlns="urn:c"><rootfiles><rootfile full-path="OEBPS/b.opf"/></rootfiles></container>',
    'OEBPS/b.opf': '<package xmlns="http://www.idpf.org/2007/opf"><manifest><item id="n" href="nav.xhtml" properties="nav"/><item id="p" href="t/pic.xhtml"/><item id="a" href="t/ch%201.xhtml"/><item id="b" href="t/ch2.xhtml"/></manifest><spine><itemref idref="p"/><itemref idref="b"/><itemref idref="a"/></spine></package>',
    'OEBPS/nav.xhtml': page('<nav><a href="t/ch%201.xhtml#top">ជំពូកទី១</a></nav>'),
    'OEBPS/t/pic.xhtml': page('<img src="c.jpg"/>'),
    'OEBPS/t/ch 1.xhtml': page('<h1>ជំពូកទី១</h1><p onclick="x()">រាជធានី<b>ភ្នំពេញ</b></p><script>window.hacked = 1</script>'),
    'OEBPS/t/ch2.xhtml': page('<p>not strict&nbsp;XML<br></p>'),
    ...more,
  });

  it('follows the reading order, names chapters, and skips pages with only a picture', async () => {
    const doc = await epub();
    expect(doc.names).toEqual(['Chapter 1', 'ជំពូកទី១']);
    expect(doc.pages[0]).toMatch(/^not strict\sXML$/);
    expect(html(doc, 1)).toBe('<h1>ជំពូកទី១</h1><p>រាជធានី<b>ភ្នំពេញ</b></p>');
  });

  it('says so when a book is copy-protected, but not when only its fonts are', async () => {
    const lock = (what: string) => ({ 'META-INF/encryption.xml': `<e xmlns="urn:e"><CipherReference URI="${what}"/></e>` });
    await expect(epub(lock('OEBPS/t/ch2.xhtml'))).rejects.toThrow('copy-protected');
    expect((await epub(lock('OEBPS/font.otf'))).pages).toHaveLength(2);
  });
});

describe('web pages, subtitles, emails and plain text', () => {
  it('never lets a web page bring its own code', async () => {
    const text = 'ភ្នំពេញជារាជធានីនៃព្រះរាជាណាចក្រកម្ពុជា។ '.repeat(20);
    const doc: Doc = await readHtml(`<title>News</title><nav>menu</nav><article><h1>News</h1><p style="position:fixed" onclick="x()">${text}<a href="javascript:x()">bad</a> <a href="/a">good</a></p><img src=x onerror="x()"><iframe src="//evil"></iframe><svg><script>x()</script></svg><script>x()</script><form><input></form></article>`, 'https://news.com/1');
    const el = doc.rich as HTMLElement;
    expect(el.querySelectorAll('script, iframe, img, svg, form, input, style')).toHaveLength(0);
    const names = new Set([...el.querySelectorAll('*')].flatMap((x) => [...x.attributes].map((a) => a.name)));
    expect([...names].sort()).toEqual(['href', 'rel', 'target']);
    expect([...el.querySelectorAll('a')].map((a) => a.getAttribute('href')).filter(Boolean)).toEqual(['https://news.com/a']);
    expect(doc.pages[0]).toBe(readingText(el).text);
    expect(doc.pages[0]).not.toContain('menu');
  });

  it('reads the words of subtitles', async () => {
    expect((await open('a.srt', '1\r\n00:00:01,000 --> 00:00:02,000\r\n<i>ភ្នំពេញ</i>\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nhello\r\n')).pages).toEqual(['ភ្នំពេញ\nhello']);
  });

  it('reads an email once, with its subject, and without attachments', async () => {
    const b64 = (s: string): string => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
    const mail = [`Subject: =?UTF-8?B?${b64('ភ្នំពេញ')}?=`, 'Content-Type: multipart/mixed; boundary="x"', '', '--x', 'Content-Type: multipart/alternative; boundary="y"', '',
      '--y', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64('សៀមរាប'), '--y', 'Content-Type: text/html', '', '<p>again</p>', '--y--',
      '--x', 'Content-Type: text/plain', 'Content-Disposition: attachment', '', 'attached', '--x--', ''].join('\r\n');
    const doc = await open('a.eml', mail);
    expect([doc.title, doc.pages[0]]).toEqual(['ភ្នំពេញ', 'ភ្នំពេញ\n\nសៀមរាប']);
  });

  it('reads plain text as it is', async () => {
    expect((await open('a.txt', 'ក\nខ')).pages).toEqual(['ក\nខ']);
  });

  it.each([['a.pdf', "PDFs aren't supported"], ['a.jpg', "Photos and screenshots aren't supported"], ['a.doc', 'Save it as .docx first'], ['a.xls', 'Save it as .xlsx first']])('explains why it can\'t open %s', async (name, message) => {
    await expect(open(name, 'x')).rejects.toThrow(message);
  });

  it.each(['a.docx', 'a.pptx', 'a.xlsx', 'a.odt', 'a.epub'])('refuses a damaged %s', async (name) => {
    await expect(open(name, 'not a zip')).rejects.toThrow();
  });
});

describe('helper scripts', () => {
  it.each(Object.entries(VENDOR))('%s is the official release, unchanged', (name, sum) => {
    expect(createHash('sha256').update(readFileSync(`demo/vendor/${name}`)).digest('hex')).toBe(sum);
  });

  it('and the font come from this site only', () => {
    const page = read('demo/index.html');
    expect(page.match(/<script[^>]+src=/g)).toBeNull();
    expect(page.match(/<link[^>]+href="https?:/g)).toBeNull();
    expect(read('demo/fonts/kantumruy-pro.css')).not.toMatch(/https?:/);
    for (const code of [page, read('demo/readers.js')]) expect(code).not.toMatch(/jsdelivr|unpkg|cdnjs|import\s*\(?\s*['"]https?:/);
  });
});
