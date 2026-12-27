// النسخ الاحتياطي: ملف ZIP فيه data.json والصور في images/.
// الملفات مخزنة بلا ضغط (الصور JPEG مضغوطة أصلاً)، فتُقرأ كل صورة مباشرة من الملف عند الاستعادة دون تحميل النسخة كلها في الذاكرة.
import { inflateSync, strFromU8, strToU8, Zip, ZipPassThrough } from 'fflate';
import { normalizeArabic } from './arabic';
import { STATUSES, UserFacingError, type Book, type ListEntry, type NamedItem, type Note, type NoteInput, type ReadingList, type Session, type Shelf } from './models';
import { NOTE_KINDS, noteErrors } from './notes';
import type { ImageChange, Library } from './store';
import { nameKey } from './library';
import { DEFAULT_LISTS, lastSessionStart, saneTime } from './lists';
import { convertShelves, renorm } from './upgrade';

export const BACKUP_FORMAT = 'khizana-backup';
const DATA_FILE = 'data.json';
const imagePath = (key: string) => `images/${key}.jpg`;

export interface BackupData {
  format: typeof BACKUP_FORMAT;
  /** 1: الرفوف قائمة واحدة مشتركة. 2: لكل وحدة رفوفها. 3: الجلسات والفوائد. 4: قوائم القراءة وتاريخ الإتمام والهدف. */
  version: 4;
  exportedAt: number;
  sections: NamedItem[];
  bookcases: NamedItem[];
  shelves: Shelf[];
  books: Book[];
  sessions: Session[];
  notes: Note[];
  readingLists: ReadingList[];
  goal?: number;
}

// ---------- الإنشاء ----------

export async function createBackup(lib: Library): Promise<Blob> {
  const state = lib.getState();
  const data: BackupData = {
    format: BACKUP_FORMAT,
    version: 4,
    exportedAt: Date.now(),
    sections: state.sections,
    bookcases: state.bookcases,
    shelves: state.shelves,
    books: state.books,
    sessions: state.sessions,
    notes: state.notes,
    readingLists: state.readingLists,
    goal: state.goal,
  };

  const parts: Blob[] = [];
  let finish!: () => void;
  let fail!: (e: unknown) => void;
  const finished = new Promise<void>((res, rej) => ((finish = res), (fail = rej)));
  const zip = new Zip((err, chunk, final) => {
    if (err) return fail(err);
    parts.push(new Blob([chunk as Uint8Array<ArrayBuffer>])); // قطع صغيرة: المتصفح لا يحتاج كل النسخة في الذاكرة دفعة واحدة
    if (final) finish();
  });
  const add = (name: string, bytes: Uint8Array) => {
    const file = new ZipPassThrough(name);
    zip.add(file);
    file.push(bytes, true);
  };

  add(DATA_FILE, strToU8(JSON.stringify(data)));
  for (const b of [...state.books, ...state.notes]) {
    if (!b.imageId) continue;
    for (const thumb of [false, true]) {
      const blob = await lib.getImage(b.imageId, thumb);
      if (blob) add(imagePath(thumb ? `${b.imageId}-t` : b.imageId), new Uint8Array(await blob.arrayBuffer()));
    }
  }
  zip.end();
  await finished;
  return new Blob(parts, { type: 'application/zip' });
}

// ---------- قراءة ملف ZIP ----------

const MAX32 = 0xffffffff;
type EntryReader = () => Promise<Blob>;

/** يقرأ فهرس ملف ZIP ويعيد قارئاً لكل ملف فيه. */
export async function readZip(file: Blob): Promise<Map<string, EntryReader>> {
  const bytes = async (start: number, end: number) => new DataView(await file.slice(start, end).arrayBuffer());
  const invalid = () => new UserFacingError('الملف ليس نسخة احتياطية صالحة');

  // نهاية الفهرس (EOCD) في آخر 64KB من الملف
  const tailStart = Math.max(0, file.size - 65_557);
  const tail = await bytes(tailStart, file.size);
  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw invalid();
  let count = tail.getUint16(eocd + 10, true);
  let cdSize = tail.getUint32(eocd + 12, true);
  let cdOffset = tail.getUint32(eocd + 16, true);
  const u64 = (v: DataView, at: number) => Number(v.getBigUint64(at, true));
  // ZIP64: نسخة أكبر من 4GB أو فيها أكثر من 65,535 ملفاً، وأرقامها الحقيقية في سجل يسبق النهاية
  if ((count === 0xffff || cdOffset === MAX32) && eocd >= 20 && tail.getUint32(eocd - 20, true) === 0x07064b50) {
    const at = u64(tail, eocd - 12);
    const end = await bytes(at, at + 56);
    if (end.byteLength < 56 || end.getUint32(0, true) !== 0x06064b50) throw invalid();
    count = u64(end, 32);
    cdSize = u64(end, 40);
    cdOffset = u64(end, 48);
  }
  if (cdOffset + cdSize > file.size) throw invalid();

  const cd = await bytes(cdOffset, cdOffset + cdSize);
  const decoder = new TextDecoder();
  const entries = new Map<string, EntryReader>();
  let p = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > cd.byteLength || cd.getUint32(p, true) !== 0x02014b50) throw invalid();
    const method = cd.getUint16(p + 10, true);
    let compSize = cd.getUint32(p + 20, true);
    const nameLen = cd.getUint16(p + 28, true);
    const extraLen = cd.getUint16(p + 30, true);
    const commentLen = cd.getUint16(p + 32, true);
    let localOffset = cd.getUint32(p + 42, true);
    const name = decoder.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));
    // ZIP64: القيم التي لا تسعها 32 بت مكتوبة بالترتيب في الحقل الإضافي رقم 1
    const extraEnd = Math.min(p + 46 + nameLen + extraLen, cd.byteLength);
    for (let x = p + 46 + nameLen; x + 4 <= extraEnd; x += 4 + cd.getUint16(x + 2, true)) {
      if (cd.getUint16(x, true) !== 1) continue;
      let at = x + 4;
      const next = () => {
        if (at + 8 > extraEnd) throw invalid();
        return u64(cd, (at += 8) - 8);
      };
      if (cd.getUint32(p + 24, true) === MAX32) next(); // الحجم الأصلي، لا نحتاج إليه
      if (compSize === MAX32) compSize = next();
      if (localOffset === MAX32) localOffset = next();
      break;
    }
    p += 46 + nameLen + extraLen + commentLen;

    entries.set(name, async () => {
      const local = await bytes(localOffset, localOffset + 30);
      if (local.getUint32(0, true) !== 0x04034b50) throw invalid();
      const start = localOffset + 30 + local.getUint16(26, true) + local.getUint16(28, true);
      const data = file.slice(start, start + compSize);
      if (method === 0) return data;
      if (method === 8) return new Blob([inflateSync(new Uint8Array(await data.arrayBuffer())) as Uint8Array<ArrayBuffer>]);
      throw invalid();
    });
  }
  return entries;
}

// ---------- التحقق من البيانات (الملف من خارج التطبيق) ----------

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : undefined);
const positive = (v: unknown) => ((int(v) ?? 0) > 0 ? int(v) : undefined);
type RawBook = Record<string, unknown> & { bookcaseId?: number; shelfId?: number };

function parseItems(v: unknown): { id: number; name: string; bookcaseId?: number }[] {
  if (!Array.isArray(v)) throw new UserFacingError('الملف ليس نسخة احتياطية صالحة');
  return v.flatMap((i) => {
    const id = int(i?.id);
    const name = str(i?.name);
    return id !== undefined && name ? [{ id, name, bookcaseId: int(i.bookcaseId) }] : [];
  });
}

export interface ImportSummary {
  added: number;
  duplicates: number;
  invalid: number;
  listsCreated: number;
  sessions: number;
  notes: number;
  /** كتب أُضيفت إلى قوائم القراءة. */
  listed: number;
}

/** يدمج النسخة الاحتياطية في المكتبة الحالية. الكتب المكررة (نفس العنوان والمؤلف) تُتخطى،
 *  وتُضاف جلساتها وفوائدها الناقصة إلى الكتاب الموجود.
 *  إعادة الاستعادة بعد انقطاعها آمنة: ما أُضيف سابقاً يُعدّ مكرراً. */
export async function restoreBackup(lib: Library, file: Blob): Promise<ImportSummary> {
  const zip = await readZip(file);
  const readData = zip.get(DATA_FILE);
  if (!readData) throw new UserFacingError('الملف ليس نسخة احتياطية صالحة');
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(strFromU8(new Uint8Array(await (await readData()).arrayBuffer())));
  } catch {
    throw new UserFacingError('الملف ليس نسخة احتياطية صالحة');
  }
  if (raw?.format !== BACKUP_FORMAT) throw new UserFacingError('الملف ليس نسخة احتياطية من الخزانة الجوهرية');
  if (![1, 2, 3, 4].includes(raw.version as number)) throw new UserFacingError('هذه النسخة الاحتياطية من إصدار أحدث من التطبيق');
  if (!Array.isArray(raw.books)) throw new UserFacingError('الملف ليس نسخة احتياطية صالحة');

  const summary: ImportSummary = { added: 0, duplicates: 0, invalid: 0, listsCreated: 0, sessions: 0, notes: 0, listed: 0 };
  const wasEmpty = !lib.getState().books.length;

  let sections = parseItems(raw.sections);
  let bookcases = parseItems(raw.bookcases);
  let shelves = parseItems(raw.shelves);
  let books = (raw.books as (Record<string, unknown> | null)[]).map((b) => ({ ...b, bookcaseId: int(b?.bookcaseId), shelfId: int(b?.shelfId) }) as RawBook);
  if (raw.version === 1) {
    sections = renorm('sections', sections);
    ({ bookcases, shelves, books } = convertShelves(renorm('bookcases', bookcases), renorm('shelves', shelves), books));
  }

  // القوائم: تُطابق بالاسم بعد التوحيد، وما لا يوجد يُضاف
  const mapItems = async (items: typeof sections, find: (i: (typeof sections)[0]) => NamedItem | undefined, add: (i: (typeof sections)[0]) => Promise<number>) => {
    const ids = new Map<number | undefined, number>();
    for (const item of items) {
      const existing = find(item);
      if (!existing) summary.listsCreated++;
      ids.set(item.id, existing ? existing.id : await add(item));
    }
    return ids;
  };
  const sectionIds = await mapItems(sections, (i) => lib.getState().sections.find((s) => nameKey('sections', s.name) === nameKey('sections', i.name)), (i) => lib.addSection(i.name));
  const unitIds = await mapItems(bookcases, (i) => lib.getState().bookcases.find((u) => nameKey('bookcases', u.name) === nameKey('bookcases', i.name)), (i) => lib.addUnit(i.name));
  const shelfIds = await mapItems(
    shelves.filter((s) => unitIds.has(s.bookcaseId)),
    (i) => lib.getState().shelves.find((s) => nameKey('shelves', s.name) === nameKey('shelves', i.name) && s.bookcaseId === unitIds.get(i.bookcaseId)),
    (i) => lib.addShelf(unitIds.get(i.bookcaseId)!, i.name),
  );

  const readImage = async (imageId?: string): Promise<ImageChange> => {
    const full = imageId && zip.get(imagePath(imageId));
    const thumb = imageId && zip.get(imagePath(`${imageId}-t`));
    return full && thumb ? { kind: 'new', full: await full(), thumb: await thumb() } : { kind: 'keep' };
  };

  // كل كتاب في النسخة يقابل كتاباً موجوداً واحداً على الأكثر، فتبقى الطبعات المتعددة المحفوظة عمداً
  // وتكون إعادة الاستعادة بعد انقطاعها آمنة. تاريخ الإضافة يحدد أي الطبعات هي نفسها.
  const bookKey = (title: string, author: string) => `${normalizeArabic(title)}\u0000${normalizeArabic(author)}`;
  const existing = new Map<string, Book[]>();
  for (const b of lib.getState().books) {
    const k = bookKey(b.title, b.author);
    existing.set(k, [...(existing.get(k) ?? []), b]);
  }
  const matches = new Map<RawBook, number>();
  for (const exact of [true, false]) {
    for (const b of books) {
      const same = matches.has(b) ? undefined : existing.get(bookKey(str(b.title) ?? '', str(b.author) ?? ''));
      const i = same?.findIndex((x) => !exact || x.createdAt === b.createdAt) ?? -1;
      if (i >= 0) matches.set(b, same!.splice(i, 1)[0].id);
    }
  }

  const list = (v: unknown) => (Array.isArray(v) ? v : []) as (Record<string, unknown> | null)[];
  const time = (v: unknown) => (saneTime(int(v) ?? NaN) ? int(v) : undefined);
  // قبل الإصدار 4 لا يوجد تاريخ إتمام، فتُستخدم آخر جلسة كما في ترقية البيانات
  const lastSession = lastSessionStart((raw.version as number) < 4 ? list(raw.sessions).flatMap((s) => (int(s?.bookId) !== undefined && int(s?.start) !== undefined ? [{ bookId: int(s!.bookId)!, start: int(s!.start)! }] : [])) : []);

  const bookIds = new Map<number | undefined, number>();
  for (const b of books) {
    const title = str(b.title);
    const author = str(b.author);
    const sectionId = sectionIds.get(int(b.sectionId));
    const match = matches.get(b);
    if (match !== undefined) {
      bookIds.set(int(b.id), match);
      summary.duplicates++;
      continue;
    }
    if (!title || !author || sectionId === undefined) {
      summary.invalid++;
      continue;
    }
    const status = int(b.status);
    const id = await lib.saveBook(
      {
        title,
        author,
        sectionId,
        editor: str(b.editor),
        publisher: str(b.publisher),
        edition: str(b.edition),
        volumes: positive(b.volumes),
        pages: positive(b.pages),
        status: STATUSES.find((s) => s.value === status)?.value ?? 0,
        finishedAt: time(b.finishedAt) ?? lastSession.get(int(b.id) ?? NaN),
        bookcaseId: unitIds.get(b.bookcaseId),
        shelfId: shelfIds.get(b.shelfId),
        description: str(b.description),
      },
      await readImage(str(b.imageId)),
      int(b.createdAt),
    );
    bookIds.set(int(b.id), id);
    summary.added++;
  }
  bookIds.delete(undefined); // كتاب بلا معرّف لا ترتبط به جلسات

  // الجلسات والفوائد تُعرف بمعرّفها الثابت، فلا تتكرر عند الاستعادة مرتين
  const seen = new Set([...lib.getState().sessions, ...lib.getState().notes].map((x) => x.uid));
  const isNew = (uid: string) => !seen.has(uid) && !!seen.add(uid);

  const sessions: Omit<Session, 'id'>[] = [];
  for (const s of list(raw.sessions)) {
    const uid = str(s?.uid);
    const bookId = bookIds.get(int(s?.bookId));
    const [start, from, to] = [time(s?.start), positive(s?.from), positive(s?.to)];
    if (!uid || bookId === undefined || start === undefined || !from || !to || to < from) summary.invalid++;
    else if (isNew(uid)) sessions.push({ uid, bookId, start, from, to, volume: positive(s!.volume), minutes: positive(s!.minutes) });
  }
  await lib.importSessions(sessions);
  summary.sessions = sessions.length;

  for (const n of list(raw.notes)) {
    const uid = str(n?.uid);
    const bookId = bookIds.get(int(n?.bookId));
    const lost = bookId === undefined ? books.find((b) => b.id !== undefined && b.id === n?.bookId) : undefined; // كتابها بياناته ناقصة
    const verses = list(n?.verses).flatMap((v): [string, string][] => {
      const [a, b] = Array.isArray(v) ? [str(v[0]) ?? '', str(v[1]) ?? ''] : ['', ''];
      return a || b ? [[a, b]] : [];
    });
    const note: NoteInput = {
      kind: NOTE_KINDS.find((k) => k.value === n?.kind)?.value ?? 'benefit',
      title: str(n?.title) ?? '',
      text: str(n?.text),
      verses: verses.length ? verses : undefined,
      topic: str(n?.topic),
      bookId,
      source: str(n?.source) ?? str(lost?.title),
      writer: str(n?.writer) ?? str(lost?.author),
      volume: positive(n?.volume),
      page: positive(n?.page),
      comment: str(n?.comment),
    };
    if (uid && seen.has(uid)) continue;
    const image = await readImage(str(n?.imageId));
    if (!uid || Object.keys(noteErrors(note, image.kind === 'new')).length) {
      summary.invalid++;
      continue;
    }
    seen.add(uid);
    await lib.saveNote(note, image, { uid, createdAt: int(n!.createdAt) ?? Date.now() });
    summary.notes++;
  }

  // قوائم القراءة: تُطابق بالاسم، ويُضاف إلى آخرها ما ليس فيها
  const readingLists = list(raw.readingLists).flatMap((l) => {
    const name = str(l?.name);
    const entries = list(l?.entries).flatMap((e): ListEntry[] => {
      const bookId = bookIds.get(int(e?.bookId));
      if (bookId !== undefined) return [{ bookId }];
      const from = int(e?.bookId) === undefined ? e : books.find((b) => b.id === e!.bookId); // كتاب بياناته ناقصة
      const title = str(from?.title);
      return title ? [{ title, author: str(from!.author) }] : [];
    });
    return name ? [{ name, nameNorm: normalizeArabic(name), entries }] : [];
  });
  for (const l of readingLists) {
    const now = lib.getState().readingLists.find((x) => x.nameNorm === l.nameNorm);
    if (now) await lib.updateReadingList(now.id, { entries: (old) => [...old, ...lib.resolveEntries(l.entries)] });
    else await lib.addReadingList(l.name, lib.resolveEntries(l.entries));
    summary.listed += lib.getState().readingLists.find((x) => x.nameNorm === l.nameNorm)!.entries.length - (now?.entries.length ?? 0);
  }
  // جهاز جديد: القوائم الابتدائية التي حذفها المستخدم أو أعاد تسميتها لا تعود
  if (wasEmpty && readingLists.length) {
    for (const l of lib.getState().readingLists) {
      if (!l.entries.length && DEFAULT_LISTS.includes(l.name) && !readingLists.some((x) => x.nameNorm === l.nameNorm)) await lib.deleteReadingList(l.id);
    }
  }
  const goal = positive(raw.goal);
  if (goal && lib.getState().goal === undefined) await lib.setGoal(goal);
  return summary;
}
