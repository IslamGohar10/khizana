import 'fake-indexeddb/auto';
import { strToU8, zipSync } from 'fflate';
import { openDB } from 'idb';
import { afterEach, describe, expect, it } from 'vitest';
import { createBackup, restoreBackup } from './backup';
import { finishStats, hijriDate, hijriMonth, hijriToday, HIJRI_MONTHS } from './hijri';
import { DEFAULT_LISTS } from './lists';
import { UserFacingError } from './models';
import { Library } from './store';

const open: Library[] = [];
afterEach(() => open.splice(0).forEach((l) => l.close()));
const openLib = async (name: string) => {
  const lib = await Library.open(name);
  open.push(lib);
  return lib;
};
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime();
const read = (finishedAt?: number) => ({ status: 2 as const, finishedAt });
const book = (lib: Library, id: number) => lib.getState().books.find((b) => b.id === id)!;
const list = (lib: Library, name: string) => lib.getState().readingLists.find((l) => l.name === name)!;

describe('التاريخ الهجري', () => {
  it('أم القرى، وأسماء الشهور تطابق ما يعرضه المتصفح', () => {
    expect(hijriToday(day(2026, 12, 27))).toBe('الأحد، ١٨ رجب ١٤٤٨ هـ');
    expect(hijriMonth(day(2025, 6, 26))).toEqual({ year: 1447, month: 1 }); // رأس السنة
    expect(hijriMonth(day(2025, 6, 25))).toEqual({ year: 1446, month: 12 });
    for (let d = 0; d < 355; d += 29) {
      const ms = day(2026, 6, 20 + d);
      expect(hijriDate(ms)).toContain(` ${HIJRI_MONTHS[hijriMonth(ms).month - 1]} `);
    }
  });

  it('الكتاب يُحسب في شهره وسنته، وما لا تاريخ له لا يُحسب', () => {
    const s = finishStats(
      [
        read(day(2026, 12, 11)), // ٢ رجب
        read(day(2026, 12, 9)), // جمادى الآخرة، والشهر الميلادي نفسه
        read(day(2026, 6, 20)), // محرم ١٤٤٨
        read(day(2026, 6, 1)), // ١٤٤٧، والسنة الميلادية نفسها
        read(),
        { status: 3, finishedAt: undefined },
      ],
      day(2026, 12, 27),
    );
    expect(s).toMatchObject({ now: { year: 1448, month: 7 }, month: 1, year: 3, gregorianMonth: 2, gregorianYear: 4, undated: 1 });
    expect(s.years.map((y) => [y.year, y.total])).toEqual([[1448, 3], [1447, 1]]);
  });
});

it('تاريخ الإتمام: يُسجَّل مرة، ويُحذف إن لم يعد مقروءاً', async () => {
  const lib = await openLib('finish');
  const sectionId = await lib.addSection('الحديث');
  const id = await lib.saveBook({ title: 'أ', author: 'ب', sectionId, status: 2 });
  expect(book(lib, id).finishedAt).toBeUndefined(); // أُضيف وهو مقروء: لا يُعرف متى
  await lib.setStatus(id, 3);
  await lib.setStatus(id, 2, 1000);
  await lib.setStatus(id, 2, 2000);
  expect(book(lib, id).finishedAt).toBe(1000);
  await lib.setStatus(id, 0);
  expect(book(lib, id).finishedAt).toBeUndefined();
});

describe('قوائم القراءة', () => {
  it('ست قوائم في البداية، والاسم لا يتكرر، والكتاب مرة واحدة', async () => {
    const lib = await openLib('lists');
    expect(lib.getState().readingLists.map((l) => l.name)).toEqual(DEFAULT_LISTS);
    await expect(lib.addReadingList('الفقة')).rejects.toBeInstanceOf(UserFacingError);
    const id = await lib.addReadingList('الأدب', [{ title: 'البيان والتبيين' }, { title: 'البَيان والتبيين' }]);
    expect(list(lib, 'الأدب').entries).toHaveLength(1);
    await lib.deleteReadingList(id);
    expect(lib.getState().readingLists).toHaveLength(6);
  });

  it('تغييرات سريعة متتالية لا يُلغي بعضها بعضاً', async () => {
    const lib = await openLib('fast');
    const { id } = list(lib, 'الفقه');
    await Promise.all(['أ', 'ب', 'ج'].map((title) => lib.updateReadingList(id, { entries: (now) => [...now, { title }] })));
    expect(list(lib, 'الفقه').entries.map((e) => e.title)).toEqual(['أ', 'ب', 'ج']);
  });

  it('كتاب ليس في المكتبة يُربط بها عند إضافته، ويبقى اسمه عند حذفه', async () => {
    const lib = await openLib('wish');
    const sectionId = await lib.addSection('الحديث');
    const wish = { title: 'فتح الباري' };
    await lib.updateReadingList(list(lib, 'الحديث').id, { entries: () => [{ title: 'أ' }, wish, { title: 'ب' }] });
    await lib.updateReadingList(list(lib, 'الفقه').id, { entries: () => [{ title: 'فتح الباري شرح صحيح البخاري', author: 'ابن حجر' }] });
    // المستخدم أكمل العنوان في النموذج
    const id = await lib.saveBook({ title: 'فتح الباري شرح صحيح البخاري', author: 'ابن حجر', sectionId, status: 0 }, undefined, undefined, wish);
    expect(list(lib, 'الحديث').entries).toEqual([{ title: 'أ' }, { bookId: id }, { title: 'ب' }]);
    expect(list(lib, 'الفقه').entries).toEqual([{ bookId: id }]);
    expect(lib.resolveEntries([{ title: 'فتح الباري شرح صحيح البخاري' }])).toEqual([{ bookId: id }]);
    await lib.deleteBook(id);
    lib.close();
    const again = await openLib('wish');
    expect(list(again, 'الفقه').entries).toEqual([{ title: 'فتح الباري شرح صحيح البخاري', author: 'ابن حجر' }]);
  });

  it('النسخة الاحتياطية تنقل القوائم والتواريخ والهدف، ومرتين دون تكرار', async () => {
    const lib = await openLib('list-src');
    const sectionId = await lib.addSection('الحديث');
    await lib.saveBook({ title: 'حشو', author: 'س', sectionId, status: 0 }); // حتى تختلف المعرّفات
    const id = await lib.saveBook({ title: 'أ', author: 'ب', sectionId, status: 2, finishedAt: day(1965, 5, 1) });
    await lib.updateReadingList(list(lib, 'اللغة').id, { name: 'النحو', entries: () => [{ title: 'الكتاب', author: 'سيبويه' }, { bookId: id }] });
    await lib.setGoal(20);
    const file = await createBackup(lib);

    const target = await openLib('list-dst');
    const s2 = await target.addSection('الحديث');
    const same = await target.saveBook({ title: 'أ', author: 'ب', sectionId: s2, status: 0 });
    expect(await restoreBackup(target, file)).toMatchObject({ listed: 2, invalid: 0 });
    expect(list(target, 'النحو').entries).toEqual([{ title: 'الكتاب', author: 'سيبويه' }, { bookId: same }]);
    expect(target.getState().goal).toBe(20);
    expect(await restoreBackup(target, file)).toMatchObject({ listed: 0 });

    const fresh = await openLib('list-fresh');
    await restoreBackup(fresh, file);
    expect(fresh.getState().readingLists.map((l) => l.name)).toEqual([...DEFAULT_LISTS.slice(0, 5), 'النحو']); // «اللغة» لا تعود
    expect(fresh.getState().books.find((b) => b.title === 'أ')!.finishedAt).toBe(day(1965, 5, 1));
  });

  it('نسخة قديمة: التاريخ من آخر جلسة، والتواريخ والعناصر التالفة تُتجاهل', async () => {
    const zip = (data: object) => new Blob([zipSync({ 'data.json': strToU8(JSON.stringify({ format: 'khizana-backup', sections: [{ id: 1, name: 'س' }], bookcases: [], shelves: [], ...data })) }) as Uint8Array<ArrayBuffer>]);
    const b = (id: number, extra: object = {}) => ({ id, title: `ك${id}`, author: 'م', sectionId: 1, status: 2, ...extra });
    const lib = await openLib('old-backup');
    const sessions = [{ uid: 'a', bookId: 1, start: 100, from: 1, to: 2 }, { uid: 'b', bookId: 1, start: 900, from: 3, to: 4 }];
    await restoreBackup(lib, zip({ version: 3, books: [b(1), b(2)], sessions, notes: [] }));
    expect(lib.getState().books.map((x) => x.finishedAt)).toEqual([900, undefined]);

    const bad = await openLib('bad-backup');
    await restoreBackup(bad, zip({ version: 4, books: [b(1, { finishedAt: 1e18 }), b(2, { finishedAt: 'x' })], readingLists: [null, { name: 'ق', entries: [null, {}, { bookId: 99 }, { title: 'ت' }] }], goal: -3 }));
    expect(bad.getState().books.map((x) => x.finishedAt)).toEqual([undefined, undefined]);
    expect(list(bad, 'ق').entries).toEqual([{ title: 'ت' }]);
    expect(bad.getState().goal).toBeUndefined();
  });
});

it('ترقية قاعدة الإصدار 3 (1.4.0) تضيف القوائم والتواريخ وتُبقي كل شيء', async () => {
  const db = await openDB('v3', 3, {
    upgrade(d) {
      for (const k of ['books', 'sections', 'bookcases', 'shelves', 'sessions', 'notes']) d.createObjectStore(k, { keyPath: 'id', autoIncrement: true });
      d.createObjectStore('images');
      d.createObjectStore('meta');
    },
  });
  const books = [1, 2, 3].map((id) => ({ id, title: `ك${id}`, author: 'م', sectionId: 1, status: id === 3 ? 3 : 2, updatedAt: 7 }));
  for (const b of books) await db.put('books', b);
  for (const [bookId, start] of [[1, 500], [1, 300], [3, 800], [2, 1e18]]) await db.put('sessions', { uid: `${start}`, bookId, start, from: 1, to: 2 });
  await db.put('meta', { bookId: 3, start: 9 }, 'timer');
  db.close();
  const s = (await openLib('v3')).getState();
  expect(s.books).toEqual([{ ...books[0], finishedAt: 500 }, books[1], books[2]]);
  expect(s.sessions).toHaveLength(4);
  expect(s.timer).toEqual({ bookId: 3, start: 9 });
  expect(s.readingLists.map((l) => l.name)).toEqual(DEFAULT_LISTS);
});
