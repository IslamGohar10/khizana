// تصدير الكتب إلى ملف Excel (.xlsx) بورقة من اليمين لليسار. يُكتب الملف مباشرة (XML داخل ZIP).
import { strToU8, zipSync } from 'fflate';
import { statusLabel, type Book, type NamedItem } from './models';
import type { LibraryState } from './store';

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';

const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;
const esc = (s: string) =>
  s.replace(INVALID_XML, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A, B, …, Z, AA, … */
const colName = (i: number): string => (i < 26 ? '' : colName(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));

type Cell = string | number | undefined;

function cell(ref: string, value: Cell, style = 0): string {
  if (value === undefined || value === '') return '';
  const s = style ? ` s="${style}"` : '';
  if (typeof value === 'number') return `<c r="${ref}"${s}><v>${value}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
}

const formatDate = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
};

const COLUMNS: { title: string; width: number; value: (b: Book, name: (items: NamedItem[], id?: number) => string | undefined, s: LibraryState) => Cell }[] = [
  { title: 'اسم الكتاب', width: 36, value: (b) => b.title },
  { title: 'اسم المؤلف', width: 28, value: (b) => b.author },
  { title: 'القسم', width: 18, value: (b, n, s) => n(s.sections, b.sectionId) },
  { title: 'المحقق', width: 22, value: (b) => b.editor },
  { title: 'دار النشر', width: 22, value: (b) => b.publisher },
  { title: 'رقم الطبعة', width: 12, value: (b) => b.edition },
  { title: 'عدد المجلدات', width: 12, value: (b) => b.volumes },
  { title: 'عدد الصفحات', width: 12, value: (b) => b.pages },
  { title: 'حالة الكتاب', width: 12, value: (b) => statusLabel(b.status) },
  { title: 'الوحدة', width: 14, value: (b, n, s) => n(s.bookcases, b.bookcaseId) },
  { title: 'الرف', width: 12, value: (b, n, s) => n(s.shelves, b.shelfId) },
  { title: 'وصف', width: 40, value: (b) => b.description },
  { title: 'تاريخ الإضافة', width: 14, value: (b) => formatDate(b.createdAt) },
];

export function buildXlsx(state: LibraryState): Uint8Array {
  const maps = new Map<NamedItem[], Map<number, string>>();
  const name = (items: NamedItem[], id?: number) => {
    if (id === undefined) return undefined;
    if (!maps.has(items)) maps.set(items, new Map(items.map((i) => [i.id, i.name])));
    return maps.get(items)!.get(id);
  };
  const collator = new Intl.Collator('ar');
  const books = [...state.books].sort((a, b) => collator.compare(a.titleNorm, b.titleNorm));
  const last = colName(COLUMNS.length - 1);

  const rows = [
    `<row r="1">${COLUMNS.map((c, i) => cell(`${colName(i)}1`, c.title, 1)).join('')}</row>`,
    ...books.map((b, r) => `<row r="${r + 2}">${COLUMNS.map((c, i) => cell(`${colName(i)}${r + 2}`, c.value(b, name, state))).join('')}</row>`),
  ];

  const sheet =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="${NS}" xmlns:r="${REL_NS}">` +
    `<sheetViews><sheetView rightToLeft="1" workbookViewId="0">` +
    `<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/>` +
    `<cols>${COLUMNS.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join('')}</cols>` +
    `<sheetData>${rows.join('')}</sheetData>` +
    `<autoFilter ref="A1:${last}${books.length + 1}"/>` +
    `</worksheet>`;

  const files: Record<string, string> = {
    '[Content_Types].xml':
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      `</Types>`,
    '_rels/.rels':
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="${PKG_REL}">` +
      `<Relationship Id="rId1" Type="${REL_NS}/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`,
    'xl/workbook.xml':
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="${NS}" xmlns:r="${REL_NS}">` +
      `<sheets><sheet name="الكتب" sheetId="1" r:id="rId1"/></sheets>` +
      `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'الكتب'!$A$1:$${last}$${books.length + 1}</definedName></definedNames>` +
      `</workbook>`,
    'xl/_rels/workbook.xml.rels':
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="${PKG_REL}">` +
      `<Relationship Id="rId1" Type="${REL_NS}/worksheet" Target="worksheets/sheet1.xml"/>` +
      `<Relationship Id="rId2" Type="${REL_NS}/styles" Target="styles.xml"/>` +
      `</Relationships>`,
    'xl/styles.xml':
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<styleSheet xmlns="${NS}">` +
      `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>` +
      `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FF263B33"/><bgColor indexed="64"/></patternFill></fill></fills>` +
      `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
      `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>` +
      `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
      `</styleSheet>`,
    'xl/worksheets/sheet1.xml': sheet,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}
