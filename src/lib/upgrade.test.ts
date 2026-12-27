import 'fake-indexeddb/auto';
import { strToU8, zipSync } from 'fflate';
import { openDB } from 'idb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ar, normalizeArabic, parseCount } from './arabic';
import { createBackup, restoreBackup } from './backup';
import { bookPlace, unitLabel } from './library';
import { UserFacingError } from './models';
import { Library } from './store';

const open: Library[] = [];
afterEach(() => open.splice(0).forEach((l) => l.close()));
const openLib = async (name: string) => {
  const lib = await Library.open(name);
  open.push(lib);
  return lib;
};

type Old = { sections?: string[]; bookcases?: string[]; shelves?: string[]; books?: object[] };
const item = (name: string, i: number) => ({ id: i + 1, name, nameNorm: name });
const book = (title: string, extra: object = {}) => ({ title, author: 'مؤلف', sectionId: 1, status: 2, createdAt: 5, updatedAt: 6, ...extra });

/** قاعدة بيانات كما ينشئها الإصدار 1.0.1. */
async function oldDb(name: string, { sections = ['الفقه'], bookcases = [], shelves = [], books = [] }: Old) {
  const db = await openDB(name, 1, {
    upgrade(d) {
      d.createObjectStore('books', { keyPath: 'id', autoIncrement: true });
      d.createObjectStore('images');
      for (const k of ['sections', 'bookcases', 'shelves']) {
        d.createObjectStore(k, { keyPath: 'id', autoIncrement: true }).createIndex('nameNorm', 'nameNorm', { unique: true });
      }
    },
  });
  for (const [k, names] of Object.entries({ sections, bookcases, shelves })) for (const i of names.map(item)) await db.put(k, i);
  for (const b of books) await db.put('books', b);
  await db.put('images', new Blob(['IMG']), 'img1');
  db.close();
}
const places = (lib: Library) => lib.getState().books.map((b) => bookPlace(lib.getState(), b));

describe('ترقية بيانات 1.0.1', () => {
  it('كل كتاب يبقى في مكانه وبياناته، ولكل وحدة رفوفها', async () => {
    await oldDb('up1', {
      bookcases: ['وحدة 1', 'وحدة 2'],
      shelves: ['رف 1', 'رف 2', 'رف 10'],
      books: [
        book('طبعة ٢', { id: 1, bookcaseId: 1, shelfId: 2, imageId: 'img1' }),
        book('ب', { id: 2, bookcaseId: 2, shelfId: 2 }),
        book('ج', { id: 3, bookcaseId: 2 }),
        book('د', { id: 4 }),
      ],
    });
    const lib = await openLib('up1');
    const s = lib.getState();
    expect(places(lib)).toEqual(['وحدة ١، رف ٢', 'وحدة ٢، رف ٢', 'وحدة ٢', undefined]);
    expect(s.books[0].shelfId).not.toBe(s.books[1].shelfId);
    expect(s.shelves).toHaveLength(6);
    expect(s.shelves.filter((x) => x.bookcaseId === 1).map((x) => x.name)).toEqual(['رف 1', 'رف 2', 'رف 10']);
    expect(s.books[0]).toMatchObject({ title: 'طبعة ٢', titleNorm: 'طبعه 2', status: 2, createdAt: 5, updatedAt: 6, imageId: 'img1' });
    expect(await (await lib.getImage('img1'))!.text()).toBe('IMG');
    // إضافة عناصر جديدة بعد الترقية لا تتعارض مع القديمة
    expect(await lib.addUnit('وحدة 3', 2)).toBe(3);
    await lib.saveBook({ title: 'هـ', author: 'x', sectionId: 1, status: 0 });
    expect(lib.getState().books).toHaveLength(5);

    lib.close();
    expect(places(await openLib('up1')).slice(0, 4)).toEqual(['وحدة ١، رف ٢', 'وحدة ٢، رف ٢', 'وحدة ٢', undefined]);
  });

  it('رف بلا وحدة يذهب إلى «غير محددة» ومعه رفوفه المستخدمة فقط', async () => {
    await oldDb('up2', { bookcases: ['وحدة 1'], shelves: ['رف 1', 'رف 2'], books: [book('أ', { id: 1, shelfId: 2 })] });
    const lib = await openLib('up2');
    expect(places(lib)).toEqual(['غير محددة، رف ٢']);
    expect(lib.getState().shelves).toHaveLength(3);
  });

  it('رفوف دون أي وحدة لا تضيع', async () => {
    await oldDb('up3', { shelves: ['رف 1', 'رف 2'] });
    const s = (await openLib('up3')).getState();
    expect(s.bookcases.map((u) => u.name)).toEqual(['وحدة ١']);
    expect(s.shelves).toHaveLength(2);
  });

  it('الأسماء التي تتطابق بعد توحيد الأرقام تبقى كلها', async () => {
    await oldDb('up4', { sections: ['قسم ١', 'قسم 1'], bookcases: ['١', '1'], shelves: ['٢', '2'], books: [book('أ', { id: 1, sectionId: 2, bookcaseId: 2, shelfId: 2 })] });
    const s = (await openLib('up4')).getState();
    expect(s.sections.map((x) => x.name)).toEqual(['قسم ١', 'قسم 1 (2)']);
    expect(s.shelves).toHaveLength(4);
    expect(s.shelves.find((x) => x.id === s.books[0].shelfId)!.name).toBe('2 (2)');
  });

  it('فشل الترقية يُبقي البيانات القديمة كما هي', async () => {
    await oldDb('up5', { bookcases: ['وحدة 1'], shelves: ['رف 1'], books: [{ id: 1, title: 5 }] }); // عنوان تالف يوقف الترقية
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(Library.open('up5')).rejects.toBeTruthy();
    log.mockRestore();
    const db = await openDB('up5');
    expect(db.version).toBe(1);
    expect(await db.getAll('shelves')).toEqual([item('رف 1', 0)]);
    expect(await db.getAll('books')).toEqual([{ id: 1, title: 5 }]);
    db.close();
  });
});

describe('الوحدات والرفوف', () => {
  it('لكل وحدة رفوفها، والحذف ممنوع إن كان فيها كتب', async () => {
    const lib = await openLib('units');
    const sec = await lib.addSection('الفقه');
    const u1 = await lib.addUnit('وحدة ١', 7);
    const u2 = await lib.addUnit('وحدة ٢', 6);
    await expect(lib.addUnit('وحدة 1')).rejects.toBeInstanceOf(UserFacingError);
    await expect(lib.addUnit('1')).rejects.toBeInstanceOf(UserFacingError); // يظهر «وحدة ١» أيضاً
    await expect(lib.addShelf(u2, 'رف 6')).rejects.toBeInstanceOf(UserFacingError);
    const s7 = await lib.addShelf(u2, 'رف 7');
    await lib.renameItem('shelves', s7, 'العلوي');
    expect(lib.getState().shelves.find((s) => s.id === s7)).toMatchObject({ name: 'العلوي', bookcaseId: u2 });

    await lib.saveBook({ title: 'أ', author: 'ب', sectionId: sec, status: 3, bookcaseId: u1, shelfId: s7 }); // رف من وحدة أخرى
    expect(lib.getState().books[0]).toMatchObject({ bookcaseId: u1, shelfId: undefined, status: 3 });
    await expect(lib.deleteItem('bookcases', u1)).rejects.toBeInstanceOf(UserFacingError);
    await lib.deleteItem('bookcases', u2);
    expect(lib.getState().shelves.every((s) => s.bookcaseId === u1)).toBe(true);
    lib.close();
    expect((await openLib('units')).getState().shelves).toHaveLength(7);
  });
});

describe('النسخ الاحتياطية', () => {
  it('نسخة من الإصدار القديم تُستعاد في أماكنها، ومرتين بأمان', async () => {
    const data = {
      format: 'khizana-backup',
      version: 1,
      sections: [{ id: 1, name: 'الفقه' }],
      bookcases: [{ id: 4, name: '1' }, { id: 5, name: '2' }],
      shelves: [{ id: 9, name: '3' }],
      books: [book('أ', { bookcaseId: 5, shelfId: 9 }), book('ب', { shelfId: 9 }), null],
    };
    const zip = new Blob([zipSync({ 'data.json': strToU8(JSON.stringify(data)) }) as Uint8Array<ArrayBuffer>]);
    const lib = await openLib('restore-old');
    expect(await restoreBackup(lib, zip)).toMatchObject({ added: 2, invalid: 1 });
    expect(places(lib)).toEqual(['وحدة ٢، رف ٣', 'غير محددة، رف ٣']);
    expect(await restoreBackup(lib, zip)).toMatchObject({ added: 0, duplicates: 2, invalid: 1, listsCreated: 0 });
  });

  it('استعادة نسخة قديمة تعطي ما تعطيه الترقية، والأسماء المتشابهة لا تندمج', async () => {
    const old = {
      sections: ['قسم ١', 'قسم 1'],
      bookcases: ['1', 'وحدة 1'],
      shelves: ['رف ١', '1'],
      books: [book('أ', { id: 1, bookcaseId: 1, shelfId: 1 }), book('ب', { id: 2, sectionId: 2, bookcaseId: 2, shelfId: 2 })],
    };
    await oldDb('same-up', old);
    const upgraded = await openLib('same-up');
    const list = (names: string[]) => names.map(item).reverse(); // النسخة مرتبة بالاسم لا بالمعرّف
    const data = { ...old, format: 'khizana-backup', version: 1, sections: list(old.sections), bookcases: list(old.bookcases), shelves: list(old.shelves) };
    const zip = new Blob([zipSync({ 'data.json': strToU8(JSON.stringify(data)) }) as Uint8Array<ArrayBuffer>]);
    const restored = await openLib('same-restore');
    await restoreBackup(restored, zip);
    const view = (l: Library) => l.getState().books.map((b) => [b.title, l.getState().sections.find((s) => s.id === b.sectionId)!.name, bookPlace(l.getState(), b)]).sort();
    expect(view(restored)).toEqual(view(upgraded));
    expect(new Set(places(upgraded)).size).toBe(2);
    const { sections, bookcases, shelves } = restored.getState();
    expect([sections, bookcases, shelves].map((x) => x.length)).toEqual([2, 2, 4]);
    expect(await restoreBackup(upgraded, zip)).toMatchObject({ added: 0, listsCreated: 0 });
  });

  it('النسخة الجديدة تحفظ الصفحات والحالة وتميّز رفوف الوحدات', async () => {
    const lib = await openLib('backup-new');
    const sec = await lib.addSection('الفقه');
    await lib.addUnit('وحدة ١', 2);
    const u2 = await lib.addUnit('وحدة ٢', 2);
    const shelfId = lib.getState().shelves.find((s) => s.bookcaseId === u2 && s.name === 'رف ٢')!.id;
    await lib.saveBook({ title: 'أ', author: 'ب', sectionId: sec, status: 3, pages: 320, bookcaseId: u2, shelfId });
    const target = await openLib('backup-new-target');
    await target.addUnit('وحدة 2', 1);
    await restoreBackup(target, await createBackup(lib));
    expect(target.getState().books[0]).toMatchObject({ status: 3, pages: 320 });
    expect(places(target)).toEqual(['وحدة ٢، رف ٢']);
    expect(target.getState().shelves).toHaveLength(4);
  });
});

it('الأرقام العربية', () => {
  expect(['١٢٥', ' 125 ', '', '0', '1.5', 'x', '-3'].map(parseCount)).toEqual([125, 125, undefined, NaN, NaN, NaN, NaN]);
  expect(ar('2026/01')).toBe('٢٠٢٦/٠١');
  expect(normalizeArabic('رف ١٠')).toBe('رف 10');
  expect([unitLabel('1'), unitLabel('وحدة 1'), unitLabel('الصالة')]).toEqual(['وحدة ١', 'وحدة ١', 'الصالة']);
});
