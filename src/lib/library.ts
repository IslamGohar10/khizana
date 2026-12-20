// منطق البحث والتصفية والتحقق، على البيانات المحمّلة في الذاكرة.
import { normalizeArabic, searchTokens } from './arabic';
import { LIST_INFO, UserFacingError, type Book, type BookFilter, type BookSort, type ListKind, type NamedItem } from './models';

const collator = new Intl.Collator('ar');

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
  const norm = normalizeArabic(n);
  const same = items.find((i) => i.id !== exceptId && i.nameNorm === norm);
  if (same) throw new UserFacingError(`«${same.name}» موجود بالفعل في ${LIST_INFO[kind].plural}`);
  return n;
}

export const usageCount = (books: Book[], kind: ListKind, id: number) =>
  books.filter((b) => b[LIST_INFO[kind].field] === id).length;

export const sortItems = (items: NamedItem[]) => [...items].sort((a, b) => collator.compare(a.nameNorm, b.nameNorm));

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
    byStatus: [0, 1, 2].map((s) => books.filter((b) => b.status === s).length),
    bySection: group(sections, 'sectionId', 'بلا قسم'),
    byBookcase: group(bookcases, 'bookcaseId', 'بلا مكتبة'),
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
