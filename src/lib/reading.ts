// حساب التقدم في القراءة والتحقق من الجلسات.
import type { Book, Session, SessionInput } from './models';

const isMulti = (book: Pick<Book, 'volumes'>) => (book.volumes ?? 1) > 1;
const byTime = (a: Session, b: Session) => b.start - a.start || b.id - a.id;

export const newestFirst = (sessions: Session[]) => [...sessions].sort(byTime);

export function groupByBook(sessions: Session[]): Map<number, Session[]> {
  const map = new Map<number, Session[]>();
  for (const s of newestFirst(sessions)) {
    const list = map.get(s.bookId);
    if (list) list.push(s);
    else map.set(s.bookId, [s]);
  }
  return map;
}

/** عدد الصفحات المختلفة المقروءة: الصفحة المقروءة مرتين تُحسب مرة، وصفحة ٥ في مجلدين صفحتان. */
export function pagesRead(sessions: Pick<Session, 'volume' | 'from' | 'to'>[]): number {
  let count = 0;
  const volumes = new Map<number, [number, number][]>();
  for (const s of sessions) volumes.set(s.volume ?? 1, [...(volumes.get(s.volume ?? 1) ?? []), [s.from, s.to]]);
  for (const ranges of volumes.values()) {
    let end = 0;
    for (const [from, to] of ranges.sort((a, b) => a[0] - b[0])) {
      count += Math.max(0, to - Math.max(from - 1, end));
      end = Math.max(end, to);
    }
  }
  return count;
}

export interface Progress {
  read: number;
  total?: number;
  /** لا تصل إلى 100 إلا إذا قُرئت كل الصفحات. */
  percent?: number;
  done: boolean;
}

export function progressOf(book: Pick<Book, 'pages'>, sessions: Pick<Session, 'volume' | 'from' | 'to'>[]): Progress {
  const read = pagesRead(sessions);
  if (!book.pages) return { read, done: false };
  return { read: Math.min(read, book.pages), total: book.pages, percent: Math.min(100, Math.floor((read / book.pages) * 100)), done: read >= book.pages };
}

/** من أين تبدأ الجلسة القادمة: بعد آخر صفحة في المجلد [volume]، أو في آخر مجلد قُرئ منه إن لم يُحدَّد. */
export function nextStart(book: Book, sessions: Session[], volume?: number): { volume?: number; from?: number; last?: number } {
  const sorted = newestFirst(sessions);
  const v = isMulti(book) ? (volume ?? sorted[0]?.volume ?? 1) : undefined;
  const last = sorted.find((s) => (s.volume ?? 1) === (v ?? 1))?.to;
  const finished = v === undefined && last !== undefined && last === book.pages;
  return { volume: v, from: finished ? undefined : (last ?? 0) + 1, last };
}

export type SessionErrors = Partial<Record<'from' | 'to' | 'volume' | 'minutes' | 'start', string>>;
const isCount = (n: unknown) => Number.isInteger(n) && (n as number) > 0;

export function sessionErrors(book: Pick<Book, 'pages' | 'volumes'>, s: Partial<SessionInput>, now = Date.now()): SessionErrors {
  const e: SessionErrors = {};
  if (!isCount(s.from)) e.from = 'أدخل رقم الصفحة';
  if (!isCount(s.to)) e.to = 'أدخل رقم الصفحة';
  else if (!e.from && s.to! < s.from!) e.to = 'أصغر من صفحة البداية';
  else if (!isMulti(book) && book.pages && s.to! > book.pages) e.to = 'أكبر من عدد صفحات الكتاب';
  if (isMulti(book) && !(isCount(s.volume) && s.volume! <= book.volumes!)) e.volume = 'المجلد غير موجود';
  if (s.minutes !== undefined && !isCount(s.minutes)) e.minutes = 'رقم غير صحيح';
  if (!Number.isFinite(s.start)) e.start = 'أدخل التاريخ';
  else if (s.start! > now + 86_400_000) e.start = 'التاريخ في المستقبل';
  return e;
}

/** مجموع آخر ٧ أيام، واليوم منها. */
export function recentTotals(sessions: Session[], now = Date.now()) {
  const since = new Date(now);
  since.setHours(0, 0, 0, 0);
  since.setDate(since.getDate() - 6);
  const recent = sessions.filter((s) => s.start >= since.getTime());
  return { pages: recent.reduce((n, s) => n + s.to - s.from + 1, 0), minutes: recent.reduce((n, s) => n + (s.minutes ?? 0), 0) };
}
