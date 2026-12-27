// تصدير الكتب والفوائد إلى ملف Excel (.xlsx) بأوراق من اليمين لليسار. يُكتب الملف مباشرة (XML داخل ZIP).
import { strToU8, zipSync } from 'fflate';
import { hijriDate } from './hijri';
import { statusLabel, type Book, type NamedItem, type Note } from './models';
import { noteKind, noteSource } from './notes';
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
type Column<T> = { title: string; width: number; value: (row: T) => Cell };

/** Excel يرفض خلية أطول من 32767 حرفاً. */
function cell(ref: string, value: Cell, style = 0): string {
  if (value === undefined || value === '') return '';
  const s = style ? ` s="${style}"` : '';
  if (typeof value === 'number') return `<c r="${ref}"${s}><v>${value}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(value.slice(0, 32_767))}</t></is></c>`;
}

const formatDate = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
};

function sheetXml<T>(columns: Column<T>[], data: T[]): string {
  const row = (r: number, values: Cell[], style = 0) => `<row r="${r}">${values.map((v, i) => cell(`${colName(i)}${r}`, v, style)).join('')}</row>`;
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="${NS}" xmlns:r="${REL_NS}">` +
    `<sheetViews><sheetView rightToLeft="1" workbookViewId="0">` +
    `<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/>` +
    `<cols>${columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join('')}</cols>` +
    `<sheetData>${row(1, columns.map((c) => c.title), 1)}${data.map((d, i) => row(i + 2, columns.map((c) => c.value(d)))).join('')}</sheetData>` +
    `<autoFilter ref="A1:${colName(columns.length - 1)}${data.length + 1}"/>` +
    `</worksheet>`
  );
}

export function buildXlsx(state: LibraryState): Uint8Array {
  const names = (items: NamedItem[]) => {
    const map = new Map<number | undefined, string>(items.map((i) => [i.id, i.name]));
    return (id?: number) => map.get(id);
  };
  const [section, unit, shelf] = [names(state.sections), names(state.bookcases), names(state.shelves)];
  const bookColumns: Column<Book>[] = [
    { title: 'اسم الكتاب', width: 36, value: (b) => b.title },
    { title: 'اسم المؤلف', width: 28, value: (b) => b.author },
    { title: 'القسم', width: 18, value: (b) => section(b.sectionId) },
    { title: 'المحقق', width: 22, value: (b) => b.editor },
    { title: 'دار النشر', width: 22, value: (b) => b.publisher },
    { title: 'رقم الطبعة', width: 12, value: (b) => b.edition },
    { title: 'عدد المجلدات', width: 12, value: (b) => b.volumes },
    { title: 'عدد الصفحات', width: 12, value: (b) => b.pages },
    { title: 'حالة الكتاب', width: 12, value: (b) => statusLabel(b.status) },
    { title: 'الوحدة', width: 14, value: (b) => unit(b.bookcaseId) },
    { title: 'الرف', width: 12, value: (b) => shelf(b.shelfId) },
    { title: 'وصف', width: 40, value: (b) => b.description },
    { title: 'تاريخ الإضافة', width: 14, value: (b) => formatDate(b.createdAt) },
    { title: 'تاريخ إتمام القراءة', width: 18, value: (b) => (b.finishedAt === undefined ? undefined : formatDate(b.finishedAt)) },
    { title: 'التاريخ الهجري للإتمام', width: 22, value: (b) => (b.finishedAt === undefined ? undefined : hijriDate(b.finishedAt)) },
  ];
  const booksById = new Map(state.books.map((b) => [b.id, b]));
  const source = (n: Note) => noteSource(n, booksById.get(n.bookId ?? -1));
  const noteColumns: Column<Note>[] = [
    { title: 'النوع', width: 14, value: (n) => noteKind(n.kind).label },
    { title: 'العنوان', width: 28, value: (n) => n.title },
    { title: 'النص', width: 60, value: (n) => n.text ?? n.verses?.map((v) => v.filter(Boolean).join(' … ')).join('\n') },
    { title: 'الموضوع', width: 18, value: (n) => n.topic },
    { title: 'الكتاب أو المصدر', width: 28, value: (n) => source(n).title },
    { title: 'المؤلف أو الشاعر', width: 24, value: (n) => source(n).writer },
    { title: 'المجلد', width: 10, value: (n) => n.volume },
    { title: 'الصفحة', width: 10, value: (n) => n.page },
    { title: 'التعليق', width: 40, value: (n) => n.comment },
    { title: 'صورة', width: 8, value: (n) => (n.imageId ? 'نعم' : undefined) },
    { title: 'تاريخ الإضافة', width: 14, value: (n) => formatDate(n.createdAt) },
  ];
  const collator = new Intl.Collator('ar');
  const books = [...state.books].sort((a, b) => collator.compare(a.titleNorm, b.titleNorm));
  const notes = [...state.notes].sort((a, b) => a.kind.localeCompare(b.kind) || a.createdAt - b.createdAt);
  const sheets = [
    { name: 'الكتب', xml: sheetXml(bookColumns, books), range: `$A$1:$${colName(bookColumns.length - 1)}$${books.length + 1}` },
    { name: 'الفوائد والمختارات', xml: sheetXml(noteColumns, notes), range: `$A$1:$${colName(noteColumns.length - 1)}$${notes.length + 1}` },
  ];

  const files: Record<string, string> = {
    '[Content_Types].xml':
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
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
      `<sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>` +
      `<definedNames>${sheets.map((s, i) => `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${s.name}'!${s.range}</definedName>`).join('')}</definedNames>` +
      `</workbook>`,
    'xl/_rels/workbook.xml.rels':
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="${PKG_REL}">` +
      sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL_NS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
      `<Relationship Id="rId${sheets.length + 1}" Type="${REL_NS}/styles" Target="styles.xml"/>` +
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
    ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, s.xml])),
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}
