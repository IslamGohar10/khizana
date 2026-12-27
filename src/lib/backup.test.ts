import 'fake-indexeddb/auto';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import { createBackup, restoreBackup } from './backup';
import { buildXlsx } from './excel';
import { computeStats } from './library';
import { UserFacingError } from './models';
import { Library } from './store';

let n = 0;
const open: Library[] = [];
afterEach(() => open.splice(0).forEach((l) => l.close()));
async function newLib() {
  const lib = await Library.open(`backup-test-${++n}`);
  open.push(lib);
  return lib;
}

async function sampleLib() {
  const lib = await newLib();
  const fiqh = await lib.addSection('الفقه');
  const case1 = await lib.addUnit('المكتبة 1');
  const shelf = await lib.addShelf(case1, 'الرف 2');
  await lib.saveBook(
    { title: 'المغني', author: 'ابن قدامة', sectionId: fiqh, bookcaseId: case1, shelfId: shelf, volumes: 15, status: 2, description: 'سطر 1\nسطر <2> & "3"' },
    { kind: 'new', full: new Blob(['FULL-IMAGE']), thumb: new Blob(['THUMB']) },
    Date.UTC(2020, 0, 2),
  );
  await lib.saveBook({ title: 'إحياء علوم الدين', author: 'الغزالي', sectionId: fiqh, status: 0 });
  return lib;
}

describe('backup / restore', () => {
  it('النسخة تُستعاد كاملة في مكتبة فارغة مع الصور والتواريخ والقوائم', async () => {
    const source = await sampleLib();
    const zip = await createBackup(source);

    const target = await newLib();
    const summary = await restoreBackup(target, zip);
    expect(summary).toMatchObject({ added: 2, duplicates: 0, invalid: 0, listsCreated: 3 });

    const s = target.getState();
    const mughni = s.books.find((b) => b.title === 'المغني')!;
    expect(mughni.volumes).toBe(15);
    expect(mughni.status).toBe(2);
    expect(mughni.createdAt).toBe(Date.UTC(2020, 0, 2));
    expect(s.bookcases.find((c) => c.id === mughni.bookcaseId)?.name).toBe('المكتبة 1');
    expect(s.shelves.find((c) => c.id === mughni.shelfId)?.name).toBe('الرف 2');
    expect(await (await target.getImage(mughni.imageId!))!.text()).toBe('FULL-IMAGE');
    expect(await (await target.getImage(mughni.imageId!, true))!.text()).toBe('THUMB');
  });

  it('الدمج: يتخطى المكرر ويطابق القوائم بالاسم، والاستعادة مرتين آمنة', async () => {
    const zip = await createBackup(await sampleLib());
    const target = await newLib();
    const fiqh = await target.addSection('الفقة'); // نفس القسم بإملاء مختلف
    await target.saveBook({ title: 'احياء علوم الدين', author: 'الغزالى', sectionId: fiqh, status: 1 });

    expect(await restoreBackup(target, zip)).toMatchObject({ added: 1, duplicates: 1, invalid: 0, listsCreated: 2 });
    expect(target.getState().sections).toHaveLength(1);
    expect(target.getState().books.find((b) => b.titleNorm === 'احياء علوم الدين')!.status).toBe(1); // لم يتغير

    expect(await restoreBackup(target, zip)).toMatchObject({ added: 0, duplicates: 2, invalid: 0, listsCreated: 0 });
    expect(target.getState().books).toHaveLength(2);
  });

  it('كتابان بنفس العنوان والمؤلف في النسخة يُستعادان معاً، ومرة واحدة فقط', async () => {
    const source = await sampleLib();
    const fiqh = source.getState().sections[0].id;
    await source.saveBook({ title: 'المغني', author: 'ابن قدامة', sectionId: fiqh, edition: '2', status: 0 });
    const zip = await createBackup(source);

    const target = await newLib();
    expect(await restoreBackup(target, zip)).toMatchObject({ added: 3, duplicates: 0 });
    expect(target.getState().books.filter((b) => b.title === 'المغني')).toHaveLength(2);
    expect(await restoreBackup(target, zip)).toMatchObject({ added: 0, duplicates: 3 });

    // استعادة توقفت بعد الطبعة الأولى: الإعادة تضيف الباقي فقط
    const partial = await newLib();
    const sec = await partial.addSection('الفقه');
    await partial.saveBook({ title: 'المغني', author: 'ابن قدامة', sectionId: sec, status: 0 });
    expect(await restoreBackup(partial, zip)).toMatchObject({ added: 2, duplicates: 1 });
    expect(partial.getState().books).toHaveLength(3);
  });

  it('يرفض الملفات غير الصالحة دون تغيير المكتبة', async () => {
    const target = await newLib();
    const bad = [
      new Blob(['not a zip']),
      new Blob([zipSync({ 'other.txt': strToU8('x') }) as Uint8Array<ArrayBuffer>]),
      new Blob([zipSync({ 'data.json': strToU8('{broken') }) as Uint8Array<ArrayBuffer>]),
      new Blob([zipSync({ 'data.json': strToU8('{"format":"other"}') }) as Uint8Array<ArrayBuffer>]),
    ];
    for (const file of bad) await expect(restoreBackup(target, file)).rejects.toBeInstanceOf(UserFacingError);
    expect(target.getState().books).toHaveLength(0);
  });

  it('يتخطى الكتب الناقصة ويقبل ملفات مضغوطة', async () => {
    const data = {
      format: 'khizana-backup',
      version: 1,
      sections: [{ id: 7, name: 'الحديث' }],
      bookcases: [],
      shelves: [],
      books: [
        { title: 'صحيح البخاري', author: 'البخاري', sectionId: 7, status: 9, volumes: -1 },
        { title: '', author: 'x', sectionId: 7 },
        { title: 'بلا قسم', author: 'x', sectionId: 99 },
      ],
    };
    const target = await newLib();
    const zip = new Blob([zipSync({ 'data.json': strToU8(JSON.stringify(data)) }, { level: 6 }) as Uint8Array<ArrayBuffer>]);
    expect(await restoreBackup(target, zip)).toMatchObject({ added: 1, duplicates: 0, invalid: 2, listsCreated: 1 });
    const book = target.getState().books[0];
    expect([book.status, book.volumes]).toEqual([0, undefined]);
  });
});

describe('excel & stats', () => {
  it('ملف Excel من اليمين لليسار وفيه كل الكتب', async () => {
    const lib = await sampleLib();
    const files = unzipSync(buildXlsx(lib.getState()));
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/workbook.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
    ]);
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
    expect(sheet).toContain('rightToLeft="1"');
    expect(sheet).toContain('<autoFilter ref="A1:M3"/>');
    expect(sheet).toContain('<c r="G3"><v>15</v></c>'); // عدد المجلدات رقم؛ المغني بعد إحياء في الترتيب
    expect(sheet).toContain('سطر &lt;2&gt; &amp; &quot;3&quot;');
    expect(sheet).toContain('2020/01/02');
  });

  it('الإحصائيات', async () => {
    const s = (await sampleLib()).getState();
    expect(computeStats(s.books, s.sections, s.bookcases)).toEqual({
      books: 2,
      volumes: 16,
      withCover: 1,
      byStatus: [1, 0, 1, 0],
      bySection: [{ name: 'الفقه', count: 2 }],
      byBookcase: [
        { name: 'المكتبة 1', count: 1 },
        { name: 'بلا وحدة', count: 1 },
      ],
    });
  });
});
