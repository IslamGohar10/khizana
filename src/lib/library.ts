// منطق البحث والتصفية والتحقق، على البيانات المحمّلة في الذاكرة.
import { ar, normalizeArabic, searchTokens } from './arabic';
import { LIST_INFO, UserFacingError, type Book, type BookFilter, type BookSort, type ListKind, type NamedItem, type Shelf } from './models';

const collator = new Intl.Collator('ar', { numeric: true }); // رف 2 قبل رف 10

export function queryBooks(books: Book[], query: string, filter: BookFilter, sort: BookSort): Book[] {
  const tokens = searchTokens(query);
  const result = books.filter(
    (b) =>
      (filter.sectionId === undefined || b.sectionId === filter.sectionId) &&
      (filter.bookcaseId === undefined || b.bookcaseId === filter.bookcaseId) &&
      (filter.shelfId === undefined || b.shelfId === filter.shelfId) &&
      (filter.status === undefined || b.status === filter.status) &&
      tokens.every(
        (t) => b.titleNorm.includes(t) || b.authorNorm.includes(t) || b.editorNorm.includes(t) || b.publisherNorm.includes(t),
      ),
  );
  const compare: Record<BookSort, (a: Book, b: Book) => number> = {
    newest: (a, b) => b.createdAt - a.createdAt || b.id - a.id,
    title: (a, b) => collator.compare(a.titleNorm, b.titleNorm) || collator.compare(a.authorNorm, b.authorNorm),
    author: (a, b) => collator.compare(a.authorNorm, b.authorNorm) || collator.compare(a.titleNorm, b.titleNorm),
  };
  return result.sort(compare[sort]);
}

export const activeFilterCount = (f: BookFilter) => Object.values(f).filter((v) => v !== undefined).length;

/** نفس العنوان والمؤلف بعد التوحيد. */
export function hasDuplicate(books: Book[], title: string, author: string, excludeId?: number): boolean {
  const t = normalizeArabic(title);
  const a = normalizeArabic(author);
  return books.some((b) => b.id !== excludeId && b.titleNorm === t && b.authorNorm === a);
}

/** يمنع الاسم الفارغ والأسماء المتقاربة مثل "الفقه" و"الفقة". يعيد الاسم بعد التنظيف. */
export function checkName(kind: ListKind, items: NamedItem[], name: string, exceptId?: number): string {
  const n = name.trim();
  if (!n) throw new UserFacingError('الاسم مطلوب');
  const key = nameKey(kind, n);
  const same = items.find((i) => i.id !== exceptId && nameKey(kind, i.name) === key);
  if (same) throw new UserFacingError(`«${same.name}» موجود بالفعل في ${LIST_INFO[kind].plural}`);
  return n;
}

export const usageCount = (books: Book[], kind: ListKind, id: number) =>
  books.filter((b) => b[LIST_INFO[kind].field] === id).length;

export const sortItems = <T extends NamedItem>(items: T[]) => [...items].sort((a, b) => collator.compare(a.nameNorm, b.nameNorm));

/** اسم الوحدة أو الرف للعرض. من سمّاها رقماً فقط يراها «وحدة ١» و«رف ١». */
export const unitLabel = (name: string) => (/^\d+$/.test(normalizeArabic(name)) ? `وحدة ${ar(name)}` : ar(name));
export const shelfLabel = (name: string) => (/^\d+$/.test(normalizeArabic(name)) ? `رف ${ar(name)}` : ar(name));

/** ما تُقارن به الأسماء: «1» و«وحدة ١» يظهران للمستخدم اسماً واحداً، فهما اسم واحد. */
export const nameKey = (kind: ListKind, name: string) =>
  normalizeArabic(kind === 'bookcases' ? unitLabel(name) : kind === 'shelves' ? shelfLabel(name) : name);

/** مكان الكتاب مثل «وحدة ١، رف ٣» (النقطة الوسطى · تشبه الصفر العربي)، أو undefined إن لم يُحدَّد. */
export function bookPlace(s: { bookcases: NamedItem[]; shelves: Shelf[] }, b: { bookcaseId?: number; shelfId?: number }) {
  const unit = s.bookcases.find((u) => u.id === b.bookcaseId);
  const shelf = s.shelves.find((x) => x.id === b.shelfId);
  return unit && [unitLabel(unit.name), shelf && shelfLabel(shelf.name)].filter(Boolean).join('، ');
}

const DAY = 86_400_000;
/** عدد الأيام منذ آخر نسخة احتياطية (أو أول كتاب) إن حان التذكير، وإلا undefined. */
export function backupReminder(books: Pick<Book, 'createdAt'>[], lastBackup?: number, dismissedAt = 0, now = Date.now()): number | undefined {
  if (!books.length || now - dismissedAt < 7 * DAY) return undefined;
  const since = lastBackup ?? books.reduce((min, b) => Math.min(min, b.createdAt), now);
  const days = Math.floor((now - since) / DAY);
  return days > 30 ? days : undefined;
}

export interface Stats {
  books: number;
  volumes: number;
  withCover: number;
  byStatus: number[]; // حسب رقم الحالة
  bySection: { name: string; count: number }[];
  byBookcase: { name: string; count: number }[];
}

/** الكتاب بلا عدد مجلدات يُحسب مجلداً واحداً. */
export function computeStats(books: Book[], sections: NamedItem[], bookcases: NamedItem[]): Stats {
  const group = (items: NamedItem[], key: 'sectionId' | 'bookcaseId', none: string) => {
    const counts = new Map<number | undefined, number>();
    for (const b of books) counts.set(b[key], (counts.get(b[key]) ?? 0) + 1);
    const named = items.map((i) => ({ name: i.name, count: counts.get(i.id) ?? 0 }));
    const missing = counts.get(undefined);
    return [...named, ...(missing ? [{ name: none, count: missing }] : [])]
      .filter((g) => g.count > 0)
      .sort((a, b) => b.count - a.count);
  };
  return {
    books: books.length,
    volumes: books.reduce((n, b) => n + (b.volumes ?? 1), 0),
    withCover: books.filter((b) => b.imageId).length,
    byStatus: [0, 1, 2, 3].map((s) => books.filter((b) => b.status === s).length),
    bySection: group(sections, 'sectionId', 'بلا قسم'),
    byBookcase: group(bookcases, 'bookcaseId', 'بلا وحدة'),
  };
}

/** يحسب الحقول المُوحَّدة المستخدمة في البحث. */
export function withNorms(b: Omit<Book, 'titleNorm' | 'authorNorm' | 'editorNorm' | 'publisherNorm'>): Book {
  return {
    ...b,
    titleNorm: normalizeArabic(b.title),
    authorNorm: normalizeArabic(b.author),
    editorNorm: normalizeArabic(b.editor ?? ''),
    publisherNorm: normalizeArabic(b.publisher ?? ''),
  };
}
