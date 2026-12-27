import 'fake-indexeddb/auto';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { openDB } from 'idb';
import { afterEach, describe, expect, it } from 'vitest';
import { wrapText } from '../app/shareImage';
import { fromDateInput, toDateInput } from '../app/ui';
import { countOf } from './arabic';
import { createBackup, readZip, restoreBackup } from './backup';
import { buildXlsx } from './excel';
import { backupReminder } from './library';
import { UserFacingError, type Session } from './models';
import { noteSource, queryNotes, topicsOf } from './notes';
import { nextStart, pagesRead, progressOf, sessionErrors } from './reading';
import { Library } from './store';

const open: Library[] = [];
afterEach(() => open.splice(0).forEach((l) => l.close()));
const openLib = async (name: string) => {
  const lib = await Library.open(name);
  open.push(lib);
  return lib;
};
const img = (s: string) => ({ kind: 'new' as const, full: new Blob([s]), thumb: new Blob([`${s}-t`]) });
const book = (lib: Library, id: number) => lib.getState().books.find((b) => b.id === id)!;

async function sample(name: string) {
  const lib = await openLib(name);
  const sectionId = await lib.addSection('الحديث');
  const one = await lib.saveBook({ title: 'رياض الصالحين', author: 'النووي', sectionId, status: 0, pages: 320 });
  const many = await lib.saveBook({ title: 'المغني', author: 'ابن قدامة', sectionId, status: 1, volumes: 15, pages: 6000 });
  return { lib, one, many };
}

describe('حساب التقدم', () => {
  it('الصفحة المكررة تُحسب مرة، والمجلدات منفصلة', () => {
    expect(pagesRead([])).toBe(0);
    expect(pagesRead([{ from: 1, to: 20 }, { from: 10, to: 25 }, { from: 30, to: 30 }, { from: 5, to: 6 }])).toBe(26);
    expect(pagesRead([{ volume: 1, from: 1, to: 10 }, { volume: 2, from: 1, to: 10 }, { from: 1, to: 10 }])).toBe(20);
  });
  it('لا تظهر ١٠٠٪ قبل قراءة كل الصفحات', () => {
    expect(progressOf({ pages: 320 }, [{ from: 1, to: 319 }])).toEqual({ read: 319, total: 320, percent: 99, done: false });
    expect(progressOf({ pages: 320 }, [{ from: 1, to: 320 }])).toMatchObject({ percent: 100, done: true });
    expect(progressOf({}, [{ from: 1, to: 5 }])).toEqual({ read: 5, done: false });
  });
  it('الجلسة القادمة تبدأ بعد آخر صفحة في المجلد نفسه', () => {
    const s = (id: number, start: number, from: number, to: number, volume?: number) => ({ id, start, from, to, volume }) as Session;
    const multi = { volumes: 3 } as never;
    expect(nextStart({ pages: 100 } as never, [])).toMatchObject({ from: 1 });
    expect(nextStart({ pages: 100 } as never, [s(1, 5, 1, 20), s(2, 9, 21, 40)])).toMatchObject({ from: 41, last: 40 });
    expect(nextStart({ pages: 100 } as never, [s(1, 5, 90, 100)]).from).toBeUndefined();
    const list = [s(1, 5, 1, 20, 1), s(2, 9, 1, 7, 2)];
    expect(nextStart(multi, list)).toMatchObject({ volume: 2, from: 8 });
    expect(nextStart(multi, list, 1)).toMatchObject({ volume: 1, from: 21 });
    expect(nextStart(multi, list, 3)).toMatchObject({ volume: 3, from: 1 });
  });
  it('التحقق من الجلسة', () => {
    const base = { start: 1, from: 5, to: 9 };
    expect(sessionErrors({ pages: 9 }, base)).toEqual({});
    expect(sessionErrors({ pages: 8 }, base)).toHaveProperty('to');
    expect(sessionErrors({}, { ...base, to: 4 })).toHaveProperty('to');
    expect(sessionErrors({}, { ...base, from: NaN, to: undefined })).toMatchObject({ from: expect.any(String), to: expect.any(String) });
    expect(sessionErrors({ volumes: 2 }, base)).toHaveProperty('volume');
    expect(sessionErrors({ volumes: 2 }, { ...base, volume: 3 })).toHaveProperty('volume');
    expect(sessionErrors({ volumes: 2, pages: 8 }, { ...base, volume: 2 })).toEqual({});
    expect(sessionErrors({}, { ...base, minutes: NaN })).toHaveProperty('minutes');
    expect(sessionErrors({}, { ...base, start: Date.now() + 9e8 })).toHaveProperty('start');
  });
});

describe('الجلسات', () => {
  it('المؤقت يبقى بعد إغلاق التطبيق، وواحد فقط، ويغيّر الحالة', async () => {
    const { lib, one, many } = await sample('timer');
    await lib.startTimer(one, 1000);
    expect(book(lib, one).status).toBe(3);
    await expect(lib.startTimer(many)).rejects.toBeInstanceOf(UserFacingError);
    lib.close();

    const again = await openLib('timer');
    expect(again.getState().timer).toEqual({ bookId: one, start: 1000 });
    expect(book(again, one).status).toBe(3);
    // جلسة غير صحيحة لا تُنهي المؤقت
    await expect(again.saveSession({ bookId: one, start: 1000, from: 1, to: 999 }, true)).rejects.toBeInstanceOf(UserFacingError);
    expect(again.getState().timer).toBeDefined();
    await again.saveSession({ bookId: one, start: 1000, from: 1, to: 20, minutes: 30 }, true);
    expect(again.getState().timer).toBeUndefined();
    again.close();
    expect((await openLib('timer')).getState()).toMatchObject({ timer: undefined, sessions: [{ bookId: one, from: 1, to: 20, minutes: 30 }] });
  });

  it('تعديل وحذف، وكتاب مقروء يبقى مقروءاً', async () => {
    const { lib, one, many } = await sample('edit-session');
    await lib.setStatus(one, 2);
    const id = await lib.saveSession({ bookId: one, start: 1, from: 1, to: 20 });
    expect(book(lib, one).status).toBe(2);
    await lib.saveSession({ id, bookId: one, start: 1, from: 1, to: 25 });
    expect(lib.getState().sessions).toMatchObject([{ id, to: 25 }]);
    await lib.saveSession({ bookId: many, start: 1, volume: 3, from: 1, to: 2 });
    expect(book(lib, many).status).toBe(3);
    await lib.deleteSession(id);
    expect(lib.getState().sessions).toHaveLength(1);
  });

  it('حذف الكتاب يحذف جلساته ومؤقته ويُبقي فوائده باسمه ومؤلفه', async () => {
    const { lib, one, many } = await sample('delete-book');
    await lib.saveSession({ bookId: one, start: 1, from: 1, to: 20 });
    await lib.saveSession({ bookId: many, start: 1, volume: 1, from: 1, to: 2 });
    await lib.startTimer(one);
    const note = await lib.saveNote({ kind: 'benefit', title: 'النية', bookId: one, page: 12 }, img('N'));
    await lib.deleteBook(one);
    lib.close();
    const s = (await openLib('delete-book')).getState();
    expect(s.sessions.map((x) => x.bookId)).toEqual([many]);
    expect(s.timer).toBeUndefined();
    expect(s.notes).toMatchObject([{ id: note, source: 'رياض الصالحين', writer: 'النووي', page: 12 }]);
    expect(s.notes[0].bookId).toBeUndefined();
    expect(queryNotes(s.notes, s.books, 'benefit', 'رياض')).toHaveLength(1);
  });
});

describe('الفوائد والمختارات', () => {
  it('الحقول المطلوبة والبحث والمصدر', async () => {
    const { lib, one } = await sample('notes');
    const bad = [
      { kind: 'benefit', title: 'بلا كتاب', text: 'نص' },
      { kind: 'benefit', title: 'بلا نص', bookId: one },
      { kind: 'prose', title: ' ', text: 'نص' },
      { kind: 'poetry', title: 'شعر', text: 'نص', verses: [] },
    ] as const;
    for (const n of bad) await expect(lib.saveNote(n as never)).rejects.toBeInstanceOf(UserFacingError);

    await lib.saveNote({ kind: 'benefit', title: 'فضل النيّة', text: 'إنما الأعمال', topic: 'الإخلاص', bookId: one, page: 125 });
    await lib.saveNote({ kind: 'poetry', title: 'العزم', verses: [['على قدر أهل العزم', '']], writer: 'المتنبي' });
    const { notes, books } = lib.getState();
    const find = (q: string, topic?: string) => queryNotes(notes, books, 'benefit', q, topic).length;
    expect([find('النيه'), find('الاعمال'), find('رياض'), find('١٢٥'), find('', 'الإخلاص'), find('', 'العلم')]).toEqual([1, 1, 1, 0, 1, 0]);
    expect(queryNotes(notes, books, 'poetry', 'العزم المتنبي')).toHaveLength(1);
    expect(topicsOf(notes)).toEqual(['الإخلاص']);
    expect(noteSource(notes[0], books[0])).toEqual({ title: 'رياض الصالحين', writer: 'النووي', place: 'صفحة ١٢٥' });
  });

  it('استبدال الصورة وحذف الفائدة لا يتركان صوراً', async () => {
    const { lib, one } = await sample('note-images');
    const id = await lib.saveNote({ kind: 'benefit', title: 'أ', bookId: one }, img('1'));
    await lib.saveNote({ id, kind: 'benefit', title: 'أ', bookId: one }, img('2'));
    expect(await lib.imageKeys()).toHaveLength(2);
    expect(await (await lib.getImage(lib.getState().notes[0].imageId!))!.text()).toBe('2');
    await expect(lib.saveNote({ id, kind: 'benefit', title: 'أ', bookId: one }, { kind: 'remove' })).rejects.toBeInstanceOf(UserFacingError);
    await lib.deleteNote(id);
    expect(await lib.imageKeys()).toHaveLength(0);
  });
});

describe('النسخ الاحتياطي للقراءة والفوائد', () => {
  it('ينقل كل شيء، ومرتين دون تكرار، وإلى كتاب موجود', async () => {
    const { lib, one, many } = await sample('full-backup');
    await lib.saveSession({ bookId: one, start: 5, from: 1, to: 20, minutes: 30 });
    await lib.saveSession({ bookId: many, start: 6, volume: 3, from: 1, to: 9 });
    await lib.saveNote({ kind: 'benefit', title: 'النية', bookId: many, volume: 3, page: 4, comment: 'تعليق' }, img('PHOTO'));
    await lib.saveNote({ kind: 'poetry', title: 'العزم', verses: [['صدر', 'عجز'], ['صدر٢', '']], source: 'ديوان' });
    const file = await createBackup(lib);

    const target = await openLib('full-target');
    const sec = await target.addSection('الحديث');
    const mine = await target.saveBook({ title: 'المغنى', author: 'ابن قدامه', sectionId: sec, status: 2 });
    expect(await restoreBackup(target, file)).toMatchObject({ added: 1, duplicates: 1, invalid: 0, sessions: 2, notes: 2 });
    const s = target.getState();
    expect(s.sessions.find((x) => x.volume === 3)).toMatchObject({ bookId: mine, from: 1, to: 9 });
    expect(book(target, mine).status).toBe(2);
    const n = s.notes.find((x) => x.kind === 'benefit')!;
    expect(n).toMatchObject({ bookId: mine, volume: 3, page: 4, comment: 'تعليق', createdAt: lib.getState().notes[0].createdAt });
    expect(await (await target.getImage(n.imageId!, true))!.text()).toBe('PHOTO-t');
    expect(s.notes.find((x) => x.kind === 'poetry')).toMatchObject({ verses: [['صدر', 'عجز'], ['صدر٢', '']], source: 'ديوان' });
    expect(await restoreBackup(target, file)).toEqual({ added: 0, duplicates: 2, invalid: 0, listsCreated: 0, sessions: 0, notes: 0, listed: 0 });
  });

  it('طبعتان بالعنوان نفسه: كل جلسة تعود إلى طبعتها', async () => {
    const lib = await openLib('editions');
    const sectionId = await lib.addSection('ق');
    const b = { title: 'أ', author: 'ب', sectionId, status: 0 as const };
    const [first, second] = [await lib.saveBook(b, undefined, 100), await lib.saveBook(b, undefined, 200)];
    await lib.saveSession({ bookId: second, start: 5, from: 1, to: 20 });
    const file = await createBackup(lib);
    await lib.deleteBook(first);
    await restoreBackup(lib, file);
    const s = lib.getState();
    expect(s.books.map((x) => x.createdAt).sort()).toEqual([100, 200]);
    expect(s.sessions.map((x) => x.bookId)).toEqual([second]);
  });

  it('عناصر تالفة تُتخطى دون إيقاف الاستعادة', async () => {
    const data = {
      format: 'khizana-backup', version: 3, sections: [{ id: 1, name: 'ق' }], bookcases: [], shelves: [],
      books: [{ id: 1, title: 'أ', author: 'ب', sectionId: 1 }, { id: 2, title: 'بلا مؤلف', sectionId: 1 }],
      sessions: [null, { uid: 'a', bookId: 1, start: 1, from: 9, to: 2 }, { uid: 'b', bookId: 7, start: 1, from: 1, to: 2 }, { uid: 'c', bookId: 1, start: 1, from: 1, to: 2 }],
      notes: [null, { uid: 'n1', kind: 'benefit', title: 'ف', text: 'نص', bookId: 2 }, { uid: 'n2', kind: 'poetry', title: 'ش', verses: 'x' }],
    };
    const lib = await openLib('broken');
    const zip = new Blob([zipSync({ 'data.json': strToU8(JSON.stringify(data)) }) as Uint8Array<ArrayBuffer>]);
    expect(await restoreBackup(lib, zip)).toMatchObject({ added: 1, sessions: 1, notes: 1, invalid: 6 });
    expect(lib.getState().notes[0]).toMatchObject({ uid: 'n1', source: 'بلا مؤلف' });
  });
});

it('ترقية قاعدة الإصدار 2 تضيف الجلسات والفوائد وتُبقي الكتب', async () => {
  const db = await openDB('v2', 2, {
    upgrade(d) {
      d.createObjectStore('books', { keyPath: 'id', autoIncrement: true });
      d.createObjectStore('images');
      for (const k of ['sections', 'bookcases', 'shelves']) d.createObjectStore(k, { keyPath: 'id', autoIncrement: true });
    },
  });
  const old = { id: 1, title: 'أ', author: 'ب', sectionId: 1, status: 0, titleNorm: 'ا', authorNorm: 'ب', editorNorm: '', publisherNorm: '', createdAt: 1, updatedAt: 1 };
  await db.put('books', old);
  db.close();
  const lib = await openLib('v2');
  expect(lib.getState()).toMatchObject({ books: [old], sessions: [], notes: [] });
  await lib.startTimer(1);
  expect(lib.getState().timer?.bookId).toBe(1);
});

it('ورقة الفوائد في Excel', async () => {
  const { lib, one } = await sample('excel-notes');
  await lib.saveNote({ kind: 'benefit', title: 'طويل', text: 'س'.repeat(40_000), bookId: one, page: 125 });
  const files = unzipSync(buildXlsx(lib.getState()));
  const xml = strFromU8(files['xl/worksheets/sheet2.xml']);
  expect(xml).toContain('<autoFilter ref="A1:K2"/>');
  expect(xml).toContain('<v>125</v>');
  expect(xml).toContain('رياض الصالحين');
  expect(xml.match(/س+/)![0]).toHaveLength(32_767);
  expect(strFromU8(files['xl/workbook.xml'])).toContain('الفوائد والمختارات');
});

it('العدد والمعدود', () => {
  expect([0, 1, 2, 3, 10, 11, 99, 100, 101, 103].map((n) => countOf(n, 'book'))).toEqual([
    '٠ كتاب', 'كتاب واحد', 'كتابان', '٣ كتب', '١٠ كتب', '١١ كتابًا', '٩٩ كتابًا', '١٠٠ كتاب', '١٠١ كتاب', '١٠٣ كتب',
  ]);
});

it('تذكير النسخ الاحتياطي', () => {
  const day = 86_400_000;
  const now = 1000 * day;
  const books = [{ createdAt: now - 5 * day }, { createdAt: now - 40 * day }];
  expect(backupReminder([], undefined, 0, now)).toBeUndefined();
  expect(backupReminder(books, undefined, 0, now)).toBe(40);
  expect(backupReminder(books, now - 30 * day, 0, now)).toBeUndefined();
  expect(backupReminder(books, now - 31 * day, 0, now)).toBe(31);
  expect(backupReminder(books, now - 31 * day, now - 6 * day, now)).toBeUndefined();
  expect(backupReminder(books, now - 31 * day, now - 7 * day, now)).toBe(31);
});

it('تقسيم نص صورة المشاركة على أسطر', () => {
  const wrap = (t: string) => wrapText(t, 10, (s) => s.length);
  expect(wrap('واحد اثنان ثلاثة')).toEqual(['واحد اثنان', 'ثلاثة']);
  expect(wrap('سطر\n\nآخر')).toEqual(['سطر', '', 'آخر']);
  expect(wrap('كلمةطويلةجدابلامسافات').every((l) => l.length <= 10)).toBe(true);
  expect(wrap('كلمةطويلةجدابلامسافات').join('')).toBe('كلمةطويلةجدابلامسافات');
});

it('جلسة يدوية بتاريخ اليوم تأتي بعد جلسات اليوم السابقة', () => {
  const now = new Date(2026, 11, 20, 20).getTime();
  expect(fromDateInput(toDateInput(now), now)).toBe(now);
  expect(fromDateInput('2026-12-19', now)).toBe(new Date(2026, 11, 19, 12).getTime());
  expect(fromDateInput('', now)).toBeNaN();
});

it('نسخة فيها أكثر من 65,535 ملفاً تُقرأ كاملة (ZIP64)', async () => {
  const files: Record<string, Uint8Array> = {};
  for (let i = 0; i < 65_540; i++) files[`f${i}`] = new Uint8Array([i % 256]);
  const entries = await readZip(new Blob([zipSync(files, { level: 0 }) as Uint8Array<ArrayBuffer>]));
  expect(entries.size).toBe(65_540);
  expect(new Uint8Array(await (await entries.get('f65539')!()).arrayBuffer())).toEqual(new Uint8Array([65_539 % 256]));
});
