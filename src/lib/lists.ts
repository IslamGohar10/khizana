// قوائم القراءة: كتب من المكتبة، وكتب لم تُقتنَ بعد.
import { normalizeArabic } from './arabic';
import type { Book, ListEntry, ReadingList, Session } from './models';

/** القوائم التي تبدأ بها المكتبة. */
export const DEFAULT_LISTS = ['التفسير', 'الحديث', 'العقيدة', 'الفقه', 'السيرة', 'اللغة'];

const wishKey = (title: string, author = '') => `${normalizeArabic(title)}\u0000${normalizeArabic(author)}`;
export const entryKey = (e: ListEntry) => (e.bookId === undefined ? wishKey(e.title!, e.author) : e.bookId);

/** يحذف المكرر ويُبقي الترتيب. */
export function uniqueEntries(entries: ListEntry[]): ListEntry[] {
  const seen = new Set<string | number>();
  return entries.filter((e) => !seen.has(entryKey(e)) && seen.add(entryKey(e)));
}

/** يغيّر عناصر القوائم، ويعيد القوائم كلها وما تغيّر منها فقط. */
export function mapEntries(lists: ReadingList[], change: (e: ListEntry) => ListEntry) {
  const changed: ReadingList[] = [];
  const all = lists.map((l) => {
    const entries = l.entries.map(change);
    if (entries.every((e, i) => e === l.entries[i])) return l;
    const list = { ...l, entries: uniqueEntries(entries) };
    changed.push(list);
    return list;
  });
  return { all, changed };
}

/** كتاب أُضيف إلى المكتبة وكان في القوائم «ليس في مكتبتي». [wish] ما كان مكتوباً في القائمة قبل أن يعدّله المستخدم. */
export const linkBook = (lists: ReadingList[], book: Pick<Book, 'id' | 'title' | 'author'>, wish?: ListEntry) => {
  const keys = new Set<string | number>([wishKey(book.title, book.author)]);
  if (wish) keys.add(entryKey(wish));
  return mapEntries(lists, (e) => (keys.has(entryKey(e)) ? { bookId: book.id } : e));
};

const YEAR_1900 = new Date(1900, 0, 1).getTime();
/** وقت خارج المعقول (من ملف تالف) يوقف عرض التواريخ الهجرية والتطبيق معها. */
export const saneTime = (ms: number) => ms >= YEAR_1900 && ms <= Date.now() + 86_400_000;

/** كتاب مقروء بلا تاريخ إتمام: آخر جلسة فيه أقرب تاريخ معروف. */
export const lastSessionStart = (sessions: Pick<Session, 'bookId' | 'start'>[]) => {
  const last = new Map<number, number>();
  for (const s of sessions) if (saneTime(s.start)) last.set(s.bookId, Math.max(s.start, last.get(s.bookId) ?? -Infinity));
  return last;
};
